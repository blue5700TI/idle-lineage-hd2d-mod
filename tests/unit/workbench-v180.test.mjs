import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MOD_ANALYTICS = require('../../mod/mod-analytics.js');
const MOD_BAG_CORE = require('../../mod/mod-bag-core.js');

test('v1.8.0 MOD-03 fixed event stream computes combat/total EXP/h, realized netGold & excludes unrealized estimate', () => {
    let now = 1_700_000_000_000;
    const tracker = MOD_ANALYTICS.createEfficiencyTracker({ nowFn: () => now });

    tracker.recordTick({
        roleName: '亞丁王族', mapId: 'ti_outskirts', mapName: '說話之島村外',
        ruleMode: 'normal', sourceMode: 'idle', equipSig: 'wpn_1+6',
        combatSec: 1800, totalSec: 3600, deaths: 1
    });
    tracker.recordEvent({
        eventId: 'k_1',
        roleName: '亞丁王族', mapId: 'ti_outskirts', mapName: '說話之島村外',
        ruleMode: 'normal', sourceMode: 'idle', equipSig: 'wpn_1+6',
        exp: 18000, kills: 120, goldDrop: 4500, goldSold: 2500, supplyCost: 1000,
        unrealizedEstGold: 999999,
        drops: [{ id: 'scroll_weapon', name: '對武器施法的卷軸', count: 2, rare: true }]
    });

    const sum = tracker.summarize({ windowKey: '24h', nowMs: now });
    assert.equal(sum.rows.length, 1);
    const row = sum.rows[0];
    assert.equal(row.exp, 18000);
    assert.equal(row.expPerHrTotal, 18000);
    assert.equal(row.expPerHrCombat, 36000);
    assert.equal(row.netGold, 6000); // 4500 + 2500 - 1000，絕不混入 999999
    assert.equal(row.unrealizedEstGold, 999999);
    assert.equal(row.kills, 120);
    assert.equal(row.deaths, 1);
    assert.equal(row.lowSample, false);
    assert.equal(row.drops[0].cnt, 2);
});

test('v1.8.0 MOD-03 deduplicates eventId on replay, guards division by zero & exports valid CSV', () => {
    let now = 1_700_000_000_000;
    const tracker = MOD_ANALYTICS.createEfficiencyTracker({ nowFn: () => now });

    const r1 = tracker.recordEvent({
        eventId: 'rpg_kill_42', roleName: '測試騎士', mapId: 'boss_hall', mapName: 'BOSS 殿堂',
        sourceMode: 'rpg', exp: 2500, goldDrop: 500, kills: 1,
        drops: [{ id: 'acc_mr', name: '抗魔,項鍊"珍藏"', count: 1, rare: true }]
    });
    const r2 = tracker.recordEvent({
        eventId: 'rpg_kill_42', roleName: '測試騎士', mapId: 'boss_hall', mapName: 'BOSS 殿堂',
        sourceMode: 'rpg', exp: 2500, goldDrop: 500, kills: 1
    });
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, 'duplicate_event');

    // totalSec = 0 時不得產生 Infinity 或 NaN，且標註 lowSample
    const sum = tracker.summarize({ windowKey: '1h', nowMs: now });
    const row = sum.rows[0];
    assert.equal(row.exp, 2500);
    assert.equal(row.expPerHrTotal, 0);
    assert.equal(row.expPerHrCombat, 0);
    assert.equal(row.netGoldPerHr, 0);
    assert.equal(row.killsPerHr, 0);
    assert.equal(row.lowSample, true);

    const csv = MOD_ANALYTICS.exportCsv(sum.rows);
    assert.ok(csv.startsWith('\uFEFF角色,地圖,規則'));
    assert.ok(csv.includes('"抗魔,項鍊""珍藏""x1"'));

    // 時間視窗過濾驗證：推進 2 小時後 1h 視窗應空、24h 仍在
    const sum1hLater = tracker.summarize({ windowKey: '1h', nowMs: now + 2 * 3600 * 1000 });
    assert.equal(sum1hLater.rows.length, 0);
    const sum24hLater = tracker.summarize({ windowKey: '24h', nowMs: now + 2 * 3600 * 1000 });
    assert.equal(sum24hLater.rows.length, 1);
});

test('v1.8.0 MOD-04 canonicalItemSig separates variants & gw wishes, and clampEnSymmetric clamps gear only', () => {
    const db = {
        wpn_sword: { n: '長劍', type: 'wpn', safe: 6 },
        acc_ring: { n: '抗魔戒指', type: 'acc', safe: 0 },
        etc_gem: { n: '魔法寶石', type: 'etc' }
    };

    const sNorm = MOD_BAG_CORE.canonicalItemSig({ id: 'wpn_sword', en: 6 }, db.wpn_sword);
    const sBless = MOD_BAG_CORE.canonicalItemSig({ id: 'wpn_sword', en: 6, bless: true }, db.wpn_sword);
    const sAnc = MOD_BAG_CORE.canonicalItemSig({ id: 'wpn_sword', en: 6, anc: true }, db.wpn_sword);
    const sAttr = MOD_BAG_CORE.canonicalItemSig({ id: 'wpn_sword', en: 6, attr: 'fire3', attrMagic: '地裂', attrMagicStar: 2 }, db.wpn_sword);
    const sGw1 = MOD_BAG_CORE.canonicalItemSig({ id: 'acc_ring', uid: 'u1', gw: { wish: 'exp' } }, db.acc_ring);
    const sGw2 = MOD_BAG_CORE.canonicalItemSig({ id: 'acc_ring', uid: 'u2', gw: { wish: 'gold' } }, db.acc_ring);

    assert.equal(new Set([sNorm, sBless, sAnc, sAttr]).size, 4);
    assert.notEqual(sGw1, sGw2);

    assert.equal(MOD_BAG_CORE.clampEnSymmetric({ id: 'wpn_sword', en: 20 }, db.wpn_sword), 15);
    assert.equal(MOD_BAG_CORE.clampEnSymmetric({ id: 'acc_ring', en: 9 }, db.acc_ring), 5);
    assert.equal(MOD_BAG_CORE.clampEnSymmetric({ id: 'etc_gem', en: 99 }, db.etc_gem), 99);
});

test('v1.8.0 MOD-04 filterItems filters by category, quality, minEn, lockState, keyword & wearableOnly', () => {
    const db = {
        wpn_1: { n: '瑟魯基之劍', type: 'wpn', slot: 'wpn' },
        arm_1: { n: '古老的盔甲', type: 'arm', slot: 'armor', anc: true },
        rel_1: { n: '僵屍的小腿骨', type: 'wpn', relic: true, c: 'c-relic' },
        pet_1: { n: '鋼鐵寵爪', type: 'arm', slot: 'petarm' }
    };
    const items = [
        { uid: '1', id: 'wpn_1', en: 9, bless: true, lock: true, cnt: 1 },
        { uid: '2', id: 'arm_1', en: 4, anc: true, lock: false, cnt: 1 },
        { uid: '3', id: 'rel_1', en: 0, lock: false, cnt: 1 },
        { uid: '4', id: 'pet_1', en: 3, lock: false, cnt: 1 }
    ];

    const deps = {
        itemsDb: db,
        checkCanEquip: (it) => it.id === 'wpn_1'
    };

    assert.equal(MOD_BAG_CORE.filterItems(items, { category: 'relic' }, deps).length, 1);
    assert.equal(MOD_BAG_CORE.filterItems(items, { quality: 'bless', lockState: 'locked', minEn: 8 }, deps).length, 1);
    assert.equal(MOD_BAG_CORE.filterItems(items, { search: '瑟魯基' }, deps)[0].uid, '1');
    // wearableOnly 僅擋不可穿之玩家裝（arm_1），保留寵物裝 pet_1 與可穿 wpn_1
    const wearable = MOD_BAG_CORE.filterItems(items, { wearableOnly: true }, deps).map((x) => x.uid);
    assert.deepEqual(wearable, ['1', '4']);
});

test('v1.8.0 MOD-04 evaluateDisposition is read-only & enforces strict protection priority', () => {
    const db = {
        wpn_dk: { n: '大馬士革刀', type: 'wpn', p: 1000 },
        wpn_rel: { n: '遺物武器', type: 'wpn', relic: true, p: 50000 },
        etc_mat: { n: '魔法結晶體', type: 'etc', p: 20 }
    };
    const inv = [
        { uid: 'eq_1', id: 'wpn_dk', en: 0, cnt: 1 },
        { uid: 'lock_1', id: 'wpn_dk', en: 0, lock: true, cnt: 1 },
        { uid: 'bless_1', id: 'wpn_dk', en: 0, bless: true, cnt: 1 },
        { uid: 'en_1', id: 'wpn_dk', en: 3, cnt: 1 },
        { uid: 'rel_1', id: 'wpn_rel', en: 0, cnt: 1 },
        { uid: 'mat_1', id: 'etc_mat', en: 0, cnt: 5 },
        { uid: 'norm_stack', id: 'wpn_dk', en: 0, cnt: 3 }
    ];
    const eq = { wpn: { uid: 'eq_1', id: 'wpn_dk', en: 0 } };
    const snapBefore = JSON.stringify(inv);

    const res = MOD_BAG_CORE.evaluateDisposition(inv, eq, {
        targetTypes: ['wpn', 'arm', 'acc'],
        maxEn: 0,
        keepPerId: 1
    }, {
        itemsDb: db,
        isCollected: () => true
    });

    // 原陣列零修改
    assert.equal(JSON.stringify(inv), snapBefore);
    // eq_1, lock_1, bless_1, en_1, rel_1, mat_1 全保護；norm_stack (cnt=3) 保留 1 件，待售 2 件
    assert.equal(res.summary.totalDisposeStacks, 1);
    assert.equal(res.summary.totalDisposeItems, 2);
    assert.equal(res.summary.estGold, 1000);
    assert.equal(res.dispose[0].item.uid, 'norm_stack');
    assert.equal(res.dispose[0].disposeQty, 2);
});

test('v1.8.0 MOD-04 verifyTransferConservation handles +20 warehouse withdraw clamped to +15 symmetrically', () => {
    const db = {
        wpn_1: { n: '大馬士革刀', type: 'wpn' },
        etc_1: { n: '寶石', type: 'etc' }
    };
    const beforeInv = [{ uid: 'i1', id: 'etc_1', cnt: 3 }];
    const beforeWh = [{ uid: 'w1', id: 'wpn_1', en: 20, cnt: 1 }];
    const afterInv = [{ uid: 'i1', id: 'etc_1', cnt: 3 }, { uid: 'w1_out', id: 'wpn_1', en: 15, cnt: 1 }];
    const afterWh = [];

    const okRes = MOD_BAG_CORE.verifyTransferConservation(beforeInv, beforeWh, afterInv, afterWh, db);
    assert.equal(okRes.ok, true);

    const badRes = MOD_BAG_CORE.verifyTransferConservation(beforeInv, beforeWh, [{ uid: 'i1', id: 'etc_1', cnt: 2 }], afterWh, db);
    assert.equal(badRes.ok, false);
    assert.ok(badRes.diffs.length >= 1);
});

test('v1.8.0 MOD-04 computeStatBreakdown decomposes base, equip, buff & residual cleanly matching player.d', () => {
    const db = {
        items: {
            wpn_k: { n: '瑟魯基之劍', type: 'wpn', dmgBonus: 5, hit: 4 },
            arm_k: { n: '鋼鐵盔甲', type: 'arm', ac: 7, dr: 2 }
        },
        skills: {
            sk_str: { n: '體魄強健術', d: { str: 5 } },
            sk_shield: { n: '保護罩', d: { ac: 2 } }
        }
    };
    const fakePlayer = {
        base: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 11 },
        alloc: { str: 4, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
        panacea: { str: 2 },
        eq: {
            wpn: { id: 'wpn_k', en: 6 },
            armor: { id: 'arm_k', en: 4 }
        },
        buffs: { sk_str: 100, sk_shield: 100 },
        d: { str: 28, ac: -10, meleeDmg: 18, dr: 5 }
    };

    const bd = MOD_BAG_CORE.computeStatBreakdown(fakePlayer, db);
    assert.equal(bd.str.base, 22);
    assert.equal(bd.str.buff, 5);
    assert.equal(bd.str.other, 1);
    assert.equal(bd.str.base + bd.str.equip + bd.str.buff + bd.str.other, bd.str.total);

    assert.equal(bd.ac.base, 10);
    assert.equal(bd.ac.equip, -11); // -(7+4)
    assert.equal(bd.ac.buff, -2);
    assert.equal(bd.ac.base + bd.ac.equip + bd.ac.buff + bd.ac.other, bd.ac.total);

    assert.equal(bd.meleeDmg.equip, 11); // dmgBonus 5 + en 6
    assert.equal(bd.dr.equip, 2);
});

test('v1.8.0 MOD-03 exportState & importState round-trips buckets and seenIds cleanly', () => {
    const MOD_ANALYTICS = require('../../mod/mod-analytics.js');
    MOD_ANALYTICS.reset();
    const t0 = Date.now() - 120000;
    const r = MOD_ANALYTICS.recordEvent({
        eventId: 'wb_rt_1',
        roleName: '測試員',
        mapId: 'talking_island',
        mapName: '說話之島周邊',
        sourceMode: 'idle',
        totalSec: 600,
        combatSec: 590,
        kills: 20,
        exp: 12000,
        goldDrop: 3000,
        ts: t0
    });
    assert.equal(r.ok, true);
    const snap = MOD_ANALYTICS.exportState();
    assert.ok(Array.isArray(snap.buckets) && snap.buckets.length === 1);

    MOD_ANALYTICS.reset();
    assert.equal(MOD_ANALYTICS.summarize({ windowKey: 'all' }).rows.length, 0);

    const ok = MOD_ANALYTICS.importState(snap);
    assert.equal(ok, true);
    const sum = MOD_ANALYTICS.summarize({ windowKey: 'all' });
    assert.equal(sum.rows.length, 1);
    assert.equal(sum.rows[0].kills, 20);
    // 重播同 eventId 仍被去重
    assert.equal(MOD_ANALYTICS.recordEvent({ eventId: 'wb_rt_1', roleName: '測試員', mapId: 'talking_island', sourceMode: 'idle', kills: 5, ts: t0 }).reason, 'duplicate_event');
    MOD_ANALYTICS.reset();
});
