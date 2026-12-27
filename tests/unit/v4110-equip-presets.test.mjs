import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const EP = require('../../mod/mod-equip-presets.js');

function makeDb() {
    return {
        sword_farm: { id: 'sword_farm', n: '瑟魯基之劍', type: 'wpn', slot: 'wpn', min: 16, max: 18, hit: 4, mdmg: 4 },
        greatsword: { id: 'greatsword', n: '雙手巨劍', type: 'wpn', slot: 'wpn', w2h: true, min: 22, max: 26, hit: 2, mdmg: 6 },
        shield_norm: { id: 'shield_norm', n: '精靈盾牌', type: 'arm', slot: 'shield', ac: -3, mr: 5 },
        armguard_earth: { id: 'armguard_earth', n: '地靈臂甲', type: 'arm', slot: 'shield', armguard: true, ac: -2, resEarth: 25 },
        armor_farm: { id: 'armor_farm', n: '死亡騎士盔甲', type: 'arm', slot: 'armor', ac: -10, mdmg: 2 },
        armor_earth: { id: 'armor_earth', n: '安塔瑞斯的鎧甲', type: 'arm', slot: 'armor', ac: -9, resEarth: 50 },
        armor_fire: { id: 'armor_fire', n: '巴拉卡斯的鎧甲', type: 'arm', slot: 'armor', ac: -9, resFire: 50 },
        cloak_mr: { id: 'cloak_mr', n: '抗魔法斗篷', type: 'arm', slot: 'cloak', ac: -2, mr: 25 },
        cloak_wind: { id: 'cloak_wind', n: '林德拜爾斗篷', type: 'arm', slot: 'cloak', ac: -3, resWind: 35 },
        ring_earth: { id: 'ring_earth', n: '地靈戒指', type: 'acc', slot: 'ring', resEarth: 30 },
        ring_fire: { id: 'ring_fire', n: '火靈戒指', type: 'acc', slot: 'ring', resFire: 30 },
        ring_water: { id: 'ring_water', n: '水靈戒指', type: 'acc', slot: 'ring', resWater: 30 },
        ring_unique: { id: 'ring_unique', n: '魔王戒指', type: 'acc', slot: 'ring', unique: true, mr: 20, mdmg: 3 },
        ear_a: { id: 'ear_a', n: '英雄耳環', type: 'acc', slot: 'ear', mr: 12 },
        ear_b: { id: 'ear_b', n: '賢者耳環', type: 'acc', slot: 'ear', mr: 15 },
        wpn_shaha_arrow: { id: 'wpn_shaha_arrow', n: '沙哈之箭', type: 'arrow', slot: 'arrow' }
    };
}

function makePlayer() {
    return {
        name: '測試王族',
        cls: 'royal',
        lv: 84,
        eq: {
            wpn: { id: 'sword_farm', en: 9, uid: 'u1' },
            shield: { id: 'shield_norm', en: 7, uid: 'u2' },
            armor: { id: 'armor_farm', en: 8, uid: 'u3' },
            cloak: { id: 'cloak_mr', en: 7, uid: 'u4' },
            ring1: { id: 'ring_fire', en: 3, uid: 'u5' },
            ring2: { id: 'ring_water', en: 2, uid: 'u6' },
            ear1: { id: 'ear_a', en: 5, uid: 'u7' },
            arrow: { id: 'wpn_shaha_arrow', en: 0, cnt: 1 }
        },
        inv: [
            { id: 'greatsword', en: 10, uid: 'i1' },
            { id: 'armguard_earth', en: 6, uid: 'i2' },
            { id: 'armor_earth', en: 7, uid: 'i3' },
            { id: 'armor_fire', en: 7, uid: 'i4' },
            { id: 'cloak_wind', en: 7, uid: 'i5' },
            { id: 'ring_earth', en: 3, uid: 'i6' },
            { id: 'ring_earth', en: 2, uid: 'i7' },
            { id: 'ring_earth', en: 1, uid: 'i8' },
            { id: 'ring_unique', en: 4, uid: 'i9' },
            { id: 'ring_unique', en: 2, uid: 'i10' },
            { id: 'ear_a', en: 4, uid: 'i11' },
            { id: 'ear_b', en: 6, uid: 'i12' }
        ]
    };
}

function makeDeps(player, opts = {}) {
    const dbItems = makeDb();
    let saveCalls = 0;
    let recomputeCalls = 0;
    const deps = {
        player,
        dbItems,
        isEnabled: () => opts.enabled !== false,
        canWriteNow: () => opts.canWrite || { ok: true },
        saveGame: () => {
            saveCalls++;
            if (opts.throwOnSave) throw new Error('QuotaExceededError');
            return opts.saveResult !== undefined ? opts.saveResult : true;
        },
        recomputeStats: () => { recomputeCalls++; },
        updateUI: () => {},
        runItemTransaction: async (_label, action) => {
            const snapEq = JSON.parse(JSON.stringify(player.eq));
            const snapInv = JSON.parse(JSON.stringify(player.inv));
            const snapPre = player.modEquipPresets ? JSON.parse(JSON.stringify(player.modEquipPresets)) : undefined;
            try {
                const res = await action();
                if (res === false) throw new Error('tx_abort');
                return true;
            } catch (e) {
                player.eq = snapEq;
                player.inv = snapInv;
                if (snapPre === undefined) delete player.modEquipPresets;
                else player.modEquipPresets = snapPre;
                return false;
            }
        },
        getSaveCalls: () => saveCalls,
        getRecomputeCalls: () => recomputeCalls
    };
    return deps;
}

test('v4.11.0: 6 套預設方案清單與四大龍對應抗性推薦正確', () => {
    const list = EP.listPresets(null);
    assert.equal(list.length, 6);
    assert.deepEqual(list.map((x) => x.id), ['farm', 'earth', 'water', 'wind', 'fire', 'mr']);
    assert.equal(EP.getRecommendedPresetIdForBoss('antaras'), 'earth');
    assert.equal(EP.getRecommendedPresetIdForBoss('fafurion'), 'water');
    assert.equal(EP.getRecommendedPresetIdForBoss('lindvior'), 'wind');
    assert.equal(EP.getRecommendedPresetIdForBoss('valakas'), 'fire');
    assert.equal(EP.getRecommendedPresetIdForBoss('giltas'), 'mr');
});

test('v4.11.0: 儲存目前穿戴至 player.modEquipPresets 且相容 JSON 序列化', async () => {
    const p = makePlayer();
    const deps = makeDeps(p);
    const res = await EP.saveCurrentAsPreset('farm', null, deps);
    assert.equal(res.ok, true);
    assert.equal(res.savedCount, 7); // 不含虛擬箭矢
    assert.equal(deps.getSaveCalls(), 1);
    const serialized = JSON.stringify(p.modEquipPresets);
    assert.ok(serialized.length < 1500, '方案資料應極輕量');
    const list = EP.listPresets(p);
    const farm = list.find((x) => x.id === 'farm');
    assert.equal(farm.savedCount, 7);
});

test('v4.11.0: 原子換裝處理雙手武與盾牌互斥、前後件數 100% 守恆', async () => {
    const p = makePlayer();
    const deps = makeDeps(p);
    const beforeTotal = EP.countTotalNonVirtualItems(p);

    // 先把目前單手劍＋盾牌存成 farm
    const sRes = await EP.saveCurrentAsPreset('farm', null, deps);
    assert.equal(sRes.ok, true);

    // 換穿雙手巨劍＋地靈臂甲＋安塔瑞斯鎧甲
    const targetSlots = {
        wpn: { id: 'greatsword', name: '+10 雙手巨劍' },
        shield: { id: 'armguard_earth', name: '+6 地靈臂甲' },
        armor: { id: 'armor_earth', name: '+7 安塔瑞斯的鎧甲' }
    };
    const aRes = await EP.applySlotMapAtomic(targetSlots, { presetId: 'earth', alsoSaveAsPreset: true }, deps);
    assert.equal(aRes.ok, true);
    assert.equal(p.eq.wpn.id, 'greatsword');
    assert.equal(p.eq.shield.id, 'armguard_earth');
    assert.equal(p.eq.armor.id, 'armor_earth');
    assert.equal(EP.countTotalNonVirtualItems(p), beforeTotal, '換裝後總件數必須嚴格守恆');

    // 再一鍵換回 farm（單手劍＋精靈盾牌＋死騎鎧甲）
    const backRes = await EP.applyPreset('farm', deps);
    assert.equal(backRes.ok, true);
    assert.equal(p.eq.wpn.id, 'sword_farm');
    assert.equal(p.eq.shield.id, 'shield_norm');
    assert.equal(p.eq.armor.id, 'armor_farm');
    assert.equal(EP.countTotalNonVirtualItems(p), beforeTotal, '來回切換後總件數仍嚴格守恆');
});

test('v4.11.0: 詛咒裝備不可卸除、缺裝略過且件數守恆', async () => {
    const p = makePlayer();
    p.eq.armor.bless = 'cursed';
    const deps = makeDeps(p);
    const beforeTotal = EP.countTotalNonVirtualItems(p);

    const res = await EP.applySlotMapAtomic({
        armor: { id: 'armor_earth', name: '安塔瑞斯的鎧甲' },
        boots: { id: 'non_exist_boots', name: '不存在的長靴' },
        cloak: { id: 'cloak_wind', name: '林德拜爾斗篷' }
    }, {}, deps);

    assert.equal(res.ok, true);
    assert.equal(p.eq.armor.id, 'armor_farm', '詛咒裝備必須維持不動');
    assert.equal(p.eq.cloak.id, 'cloak_wind', '其餘合法槽位照常換穿');
    assert.equal(res.summary.skippedCursed.length, 1);
    assert.equal(res.summary.missing.length, 1);
    assert.equal(EP.countTotalNonVirtualItems(p), beforeTotal);
});

test('v4.11.0: 戒指跨槽互換與同款最多 2 顆限制', async () => {
    const p = makePlayer();
    const deps = makeDeps(p);
    const beforeTotal = EP.countTotalNonVirtualItems(p);

    // 嘗試把 3 顆地靈戒指塞進 ring1..3，第 3 顆應被規則擋下且總件數不變
    const res = await EP.applySlotMapAtomic({
        ring1: { id: 'ring_earth', name: '地靈戒指' },
        ring2: { id: 'ring_earth', name: '地靈戒指' },
        ring3: { id: 'ring_earth', name: '地靈戒指' }
    }, {}, deps);
    assert.equal(res.ok, true);
    const wornEarthRings = ['ring1', 'ring2', 'ring3', 'ring4'].filter((s) => p.eq[s] && p.eq[s].id === 'ring_earth').length;
    assert.equal(wornEarthRings, 2);
    assert.equal(res.summary.skippedRule.some((x) => x.reason === 'ring_limit_2'), true);
    assert.equal(EP.countTotalNonVirtualItems(p), beforeTotal);
});

test('v4.11.0: saveGame 失敗或拋錯時整筆原子回滾，0 丟裝 0 變動', async () => {
    const p = makePlayer();
    const beforeSnap = JSON.stringify({ eq: p.eq, inv: p.inv });
    const depsFail = makeDeps(p, { saveResult: false });

    const r1 = await EP.applySlotMapAtomic({ armor: { id: 'armor_earth' } }, {}, depsFail);
    assert.equal(r1.ok, false);
    assert.equal(JSON.stringify({ eq: p.eq, inv: p.inv }), beforeSnap);

    const depsThrow = makeDeps(p, { throwOnSave: true });
    const r2 = await EP.applySlotMapAtomic({ armor: { id: 'armor_earth' } }, {}, depsThrow);
    assert.equal(r2.ok, false);
    assert.equal(JSON.stringify({ eq: p.eq, inv: p.inv }), beforeSnap);
});

test('v4.11.0: 唯讀分頁與外掛開關停用皆強制拒寫', async () => {
    const p = makePlayer();
    const depsRo = makeDeps(p, { canWrite: { ok: false, reason: 'not_active_writer' } });
    const r1 = await EP.saveCurrentAsPreset('farm', null, depsRo);
    assert.equal(r1.ok, false);
    assert.equal(r1.reason, 'not_active_writer');

    const depsOff = makeDeps(p, { enabled: false });
    const r2 = await EP.saveCurrentAsPreset('farm', null, depsOff);
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, 'disabled');
});

test('v4.11.0: 純唯讀 recommendPresetLoadout 正確挑出地抗裝且零修改 player', async () => {
    const p = makePlayer();
    const snapBefore = JSON.stringify(p);
    const deps = makeDeps(p);

    const rec = EP.recommendPresetLoadout('earth', p, deps);
    assert.equal(rec.ok, true);
    assert.equal(JSON.stringify(p), snapBefore, '推薦函式必須 100% 唯讀');
    assert.equal(rec.slots.armor.id, 'armor_earth');
    assert.equal(rec.slots.shield.id, 'armguard_earth');
    const recRings = ['ring1', 'ring2', 'ring3', 'ring4'].filter((s) => rec.slots[s] && rec.slots[s].id === 'ring_earth').length;
    assert.equal(recRings, 2, '地靈戒指最多挑 2 顆');
    assert.ok(rec.gearResistSum.resEarth >= 135, '地抗總和應達 50+25+30+30=135');

    // 一條龍自動套用並存成 earth 方案
    const totalBefore = EP.countTotalNonVirtualItems(p);
    const applyRes = await EP.applyRecommendedLoadout('earth', true, deps);
    assert.equal(applyRes.ok, true);
    assert.equal(p.eq.armor.id, 'armor_earth');
    assert.equal(p.eq.shield.id, 'armguard_earth');
    assert.equal(EP.countTotalNonVirtualItems(p), totalBefore);
    assert.ok(p.modEquipPresets && p.modEquipPresets.presets && p.modEquipPresets.presets.earth, '應同步存入 earth 方案');
});
