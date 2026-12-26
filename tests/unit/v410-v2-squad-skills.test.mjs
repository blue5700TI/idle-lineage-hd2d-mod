import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const BOSS_HALL = require('../../rpg/rpg-boss-hall.js');
const COMBAT = require('../../rpg/rpg-combat.js');
const { DOWNED } = COMBAT.COMPANION_STATES;

// ---- 共用工具 ----

const EXTRA_TABLES = ['DARK_WEAPON_DROPS', 'DARK_CRYSTAL_DROPS', 'DRAGON_DROPS', 'MEM_DROPS'];
const ORIGINAL = (() => {
    const ctx = { console: { log() {}, warn() {}, error() {} }, setTimeout() {}, setInterval() {} };
    ctx.window = ctx;
    ctx.document = { getElementById: () => null, querySelector: () => null, addEventListener() {} };
    ctx.localStorage = { getItem: () => null, setItem() {} };
    vm.createContext(ctx);
    for (const f of ['js/00-data.js', 'js/01-drops-config.js']) vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f });
    return JSON.parse(vm.runInContext(`JSON.stringify({ DB: { items: DB.items, mobs: DB.mobs }, MOB_DROPS, ${EXTRA_TABLES.join(', ')} })`, ctx));
})();

function withGlobals(vars, fn) {
    Object.assign(globalThis, vars);
    try { return fn(); } finally { for (const k of Object.keys(vars)) delete globalThis[k]; }
}

const dist = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);
const ofType = (evs, type) => evs.filter((e) => e.type === type);
function run(engine, sec, each) {
    const evs = [];
    for (let i = 0; i < Math.round(sec / 0.05); i++) {
        engine.advance(50);
        evs.push(...engine.drainEvents());
        if (each) each(i);
    }
    return evs;
}

const KINDS = ['melee', 'melee', 'melee', 'ranged', 'ranged', 'mage', 'mage'];
const mercs = (n, extra) => Array.from({ length: n }, (_, i) => Object.assign({
    uid: 'm' + i, kind: 'merc', name: '傭兵' + (i + 1), attackKind: KINDS[i % 7], lv: 70, hp: 1500, mhp: 1500, dr: 20, mr: 60, speed: 4.3
}, extra));
const fullParty = () => [
    ...mercs(7),
    ...[0, 1].map((i) => ({ uid: 'p' + i, kind: 'pet', name: '寵物' + i, attackKind: 'melee', hp: 900, mhp: 900 })),
    ...[0, 1, 2].map((i) => ({ uid: 's' + i, kind: 'summon', name: '召喚' + i, attackKind: 'melee', hp: 900, mhp: 900 }))
];

function hall(bossId, difficulty, opts = {}) {
    const engine = COMBAT.createCombatEngine({
        map: MAPS.createBossHallArena(bossId, 4100),
        iso: ISO,
        runtime: null,
        seed: opts.seed || 4101,
        autoCombat: !!opts.autoCombat,
        liveSyncMode: !!opts.live,
        bossHallConfig: Object.assign({ bossId, difficulty }, opts.hall),
        bossLootOpts: opts.bossLootOpts,
        playerStats: Object.assign({ cls: 'royal', lv: 60, mhp: 50000, mmp: 9000, meleeDmg: 50, meleeHit: 200, wpnDmgS: 20, wpnDmgL: 20, dr: 1e-9, mr: 1e-9 }, opts.stats)
    });
    engine.spawnMobs();
    const boss = engine.state.mobs[0];
    if (opts.companions) engine.setCompanions(opts.companions);
    engine.player.u = boss.u;
    engine.player.v = boss.v + 1.4;
    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
    return { engine, boss, player: engine.player };
}

/** 讓王開始詠唱一個圈（預設罩住王與玩家） */
function startCast(boss, extra) {
    const z = Object.assign({ u: boss.u, v: boss.v, radius: 3.4 }, extra);
    boss.castState = { skn: '測試大招', castU: z.u, castV: z.v, radius: z.radius, zones: [{ u: z.u, v: z.v, radius: z.radius }], colorKind: 'fire', elapsed: 0, duration: z.duration || 1.35 };
    return boss.castState;
}

/** 紅圈立即引爆 */
function blast(engine, boss, extra) {
    startCast(boss, extra).elapsed = 1.34;
    boss.attackCd = 9; // 只看紅圈
    engine.drainEvents();
    engine.advance(50);
    return engine.drainEvents();
}

const minGap = (list) => {
    let min = Infinity;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) min = Math.min(min, dist(list[i], list[j]));
    return min;
};

// ---- 1. 滿編 12 名 ----

test('v4.1 V2 滿編 7 傭＋2 寵＋3 召不截斷，雙層弧形站位不重疊；掉寶倍率只算存活傭兵並封頂 ×8', () => {
    for (const bossId of BOSS_HALL.BOSS_ORDER) {
        const { engine, boss, player } = hall(bossId, 'authentic');
        assert.equal(engine.setCompanions(fullParty().concat(fullParty())).length, 12, '上限 12');
        const comps = engine.setCompanions(fullParty());
        assert.equal(comps.length, 12);
        assert.deepEqual(engine.getSnapshot().companions.map((c) => c.uid), fullParty().map((c) => c.uid));

        // 跟隨：王不醒，全隊跟著玩家到開闊處
        boss.state = 'IDLE'; boss.stunUntil = 1e9; boss.aggroRange = 0;
        engine.dispatchCommand({ type: 'set_tactic', mode: 'hold', manual: true });
        engine.dispatchCommand({ type: 'cancel' });
        run(engine, 5);
        assert.ok(minGap(engine.getCompanions()) >= 0.55, `${bossId} 跟隨最小間距 ${minGap(engine.getCompanions())}`);

        // 圍攻：同樣不疊人，而且近戰全員打得到
        engine.dispatchCommand({ type: 'set_tactic', mode: 'assist', manual: true });
        boss.hp = boss.maxHp = 1e8;
        engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
        run(engine, 4);
        const hitters = new Set(ofType(run(engine, 3), 'companion_attack').map((e) => e.compUid));
        assert.equal(hitters.size, 12, bossId + ' 12 名都要打得到王：' + [...hitters]);
        assert.ok(minGap(engine.getCompanions()) >= 0.5, `${bossId} 圍攻最小間距 ${minGap(engine.getCompanions())}`);
        assert.ok(player.hp > 0);
    }

    // 雙層：開闊地上近戰在前排內弧，遠程與法師在後排外弧
    const open = COMBAT.createCombatEngine({ map: null, iso: ISO, runtime: null, seed: 1 });
    open.player.dir8 = 4; // 面向 +u
    const placed = open.setCompanions(mercs(7));
    for (const c of placed) {
        const r = dist(c, open.player);
        if (c.attackKind === 'melee') {
            assert.equal(c.formationRow, 'front');
            assert.ok(r < 1.5, '前排內弧 ' + r);
        } else {
            assert.equal(c.formationRow, 'back');
            assert.ok(r > 2 && c.u < open.player.u, '後排外弧要在身後 ' + r);
        }
    }

    const rate = (list) => {
        const { engine, boss } = hall('dk', 'authentic', { companions: list });
        let n = 0;
        for (let i = 0; i < 4000; i++) {
            if (engine.settleMobKill(boss, 'k' + i).drops.some((d) => d.id === 'scroll_weapon')) n++;
            if (i % 200 === 0) engine.drainEvents();
        }
        return n / 4000;
    };
    withGlobals({ DB: ORIGINAL.DB, MOB_DROPS: { 死亡騎士: [['scroll_weapon', 5]] } }, () => {
        const near = (v, want, msg) => assert.ok(Math.abs(v - want) < want * 0.12, `${msg}：${v} vs ${want}`);
        near(rate(fullParty()), 0.4, '12 名同行仍是 ×8');
        near(rate(fullParty().map((c, i) => (i < 3 ? Object.assign(c, { downed: true }) : c))), 0.25, '倒地 3 名傭兵 → ×5');
    });
});

// ---- 2. 散開躲圈 ----

test('v4.1 V2 squad_scatter：五王場地滿編都能在紅圈落下前撤到半徑＋1.8 格外，時間到自動歸位', () => {
    for (const bossId of BOSS_HALL.BOSS_ORDER) {
        const map = MAPS.createBossHallArena(bossId, 4100);
        const { engine, boss, player } = hall(bossId, 'authentic', { companions: fullParty() });
        boss.hp = boss.maxHp = 1e8;
        boss.castCd = 999;
        run(engine, 3); // 先讓全隊圍上去
        const cast = startCast(boss, { duration: 1.6 });
        const inside = engine.getCompanions().filter((c) => dist(c, boss) <= cast.radius).length;
        assert.ok(inside >= 7, `${bossId} 按之前多數人應在圈內：${inside}`);

        engine.drainEvents();
        const res = engine.dispatchCommand({ type: 'squad_scatter' });
        assert.deepEqual([res.ok, res.active], [true, true]);
        const start = ofType(engine.drainEvents(), 'squad_scatter')[0];
        assert.deepEqual([start.active, start.durationSec, start.cdSec], [true, 3.5, 4.5]);
        const snap = engine.getSnapshot().squadScatter;
        assert.ok(snap.active && Math.abs(snap.remainingSec - 3.5) < 1e-6 && Math.abs(snap.cdSec - 4.5) < 1e-6);

        const evs = run(engine, 1.65, () => {
            for (const c of engine.getCompanions()) assert.ok(map.isWalkable(Math.floor(c.u), Math.floor(c.v)), '不可跑進牆裡');
        });
        assert.equal(boss.castState, null);
        const hurt = ofType(evs, 'companion_hurt');
        assert.equal(hurt.filter((e) => e.dmg > 0 && !ofType(evs, 'mob_attack').some((a) => a.targetUid === e.compUid)).length, 0, bossId + ' 沒人該吃到紅圈');
        assert.equal(ofType(evs, 'companion_attack').length, 0, '散開期間停火');
        for (const c of engine.getCompanions()) assert.ok(dist(c, cast.zones[0]) > cast.radius + 1.2, `${bossId} ${c.uid} 距圓心 ${dist(c, cast.zones[0])}`);

        const after = run(engine, 2.5);
        const end = ofType(after, 'squad_scatter')[0];
        assert.deepEqual([end.active, end.reason], [false, 'expired']);
        run(engine, 3);
        assert.equal(engine.getSnapshot().squadScatter.active, false);
        const hitters = new Set(ofType(run(engine, 3), 'companion_attack').map((e) => e.compUid));
        assert.equal(hitters.size, 12, bossId + ' 結束後全員歸位續打');
        assert.ok(player.hp > 0);
    }
});

test('v4.1 V2 squad_scatter：重按提前集合、冷卻 4.5 秒、無紅圈退到王 4.5 格外、倒地與暈眩不動', () => {
    const { engine, boss } = hall('baphomet', 'authentic', { companions: mercs(5) });
    boss.hp = boss.maxHp = 1e8;
    boss.castCd = 999;
    run(engine, 2);
    const [a, b] = engine.getCompanions();
    a.state = DOWNED; a.hp = 0; a.downedTimer = 99;
    b.stunUntil = 1e9;
    const posA = { u: a.u, v: a.v }, posB = { u: b.u, v: b.v };
    engine.dispatchCommand({ type: 'squad_scatter' });
    const anchor = { u: boss.u, v: boss.v };
    run(engine, 1.5);
    for (const c of engine.getCompanions().slice(2)) assert.ok(dist(c, anchor) >= 4.3, c.uid + ' ' + dist(c, anchor));
    assert.deepEqual([{ u: a.u, v: a.v }, { u: b.u, v: b.v }], [posA, posB]);

    const early = engine.dispatchCommand({ type: 'squad_scatter' });
    assert.deepEqual([early.ok, early.active, early.cancelled], [true, false, true]);
    assert.equal(ofType(engine.drainEvents(), 'squad_scatter').at(-1).active, false);
    const cd = engine.dispatchCommand({ type: 'squad_scatter' });
    assert.equal(cd.reason, 'cooldown');
    assert.ok(cd.cdLeft > 2.8 && cd.cdLeft <= 3.05, String(cd.cdLeft));
    run(engine, 3.1);
    assert.equal(engine.dispatchCommand({ type: 'squad_scatter' }).ok, true);
    assert.equal(engine.dispatchCommand({ type: 'squad_regroup' }).ok, true);
    assert.equal(engine.getSnapshot().squadScatter.active, false);

    engine.setCompanions([]);
    assert.equal(engine.dispatchCommand({ type: 'squad_scatter' }).reason, 'no_companions');
});

// ---- 3. 瞬間移動卷軸 ----

test('v4.1 V2 瞬移卷軸：取最遠可走點不穿牆、保留鎖定與自動戰鬥、冷卻 4 秒、撞牆不消耗', () => {
    for (const bossId of BOSS_HALL.BOSS_ORDER) {
        const map = MAPS.createBossHallArena(bossId, 4100);
        const { engine, boss, player } = hall(bossId, 'practice', { autoCombat: true, live: true, stats: { teleportScrolls: 999 } });
        const from = { u: player.u, v: player.v };
        for (let k = 0; k < 24; k++) {
            const dir = { u: Math.cos(k * Math.PI / 12), v: Math.sin(k * Math.PI / 12) };
            Object.assign(player, from, { skillCds: {} });
            const left = player.teleportScrolls;
            const r = engine.dispatchCommand({ type: 'use_teleport_scroll', dirU: dir.u * 7, dirV: dir.v * 7 });
            // 獨立推算沿途第一個走不過去的點（含斜鑽兩牆夾角）
            const tile = (d) => [Math.floor(from.u + dir.u * d), Math.floor(from.v + dir.v * d)];
            const passable = (d0, d1) => {
                const [u0, v0] = tile(d0), [u1, v1] = tile(d1);
                return map.isWalkable(u1, v1) && (u0 === u1 || v0 === v1 || map.isWalkable(u1, v0) || map.isWalkable(u0, v1));
            };
            let far = 0;
            for (const d of [...Array.from({ length: 10 }, (_, i) => (i + 1) * 0.35), 3.6]) {
                if (!passable(far, d)) break;
                far = d;
            }
            if (!r.ok) {
                assert.equal(r.reason, 'blocked');
                assert.equal(far, 0);
                assert.equal(player.teleportScrolls, left, '撞牆不扣卷軸');
                continue;
            }
            assert.ok(map.isWalkable(Math.floor(player.u), Math.floor(player.v)));
            const moved = dist(player, from);
            assert.ok(Math.abs(moved - far) < 1e-6, `${bossId} 應停在牆前最遠可走點：${moved} vs ${far}`);
            assert.ok(((player.u - from.u) * dir.u + (player.v - from.v) * dir.v) / moved > 0.999, '沿指定方向');
        }
        assert.equal(engine.state.targetMobUid, boss.uid);
        assert.equal(engine.state.autoCombat, true);
    }

    const { engine, player } = hall('baphomet', 'practice', { autoCombat: true });
    assert.equal(engine.dispatchCommand({ type: 'use_teleport_scroll', dirU: 0, dirV: 1 }).ok, true);
    assert.ok(Math.abs(player.manualMovePauseUntil - engine.state.simTimeSec - 0.35) < 1e-9, '暫停 0.35 秒');
    const again = engine.dispatchCommand({ type: 'use_teleport_scroll' });
    assert.equal(again.reason, 'cooldown');
    assert.equal(again.cdLeft, 4);
    player.skillCds = {};
    player.stunUntil = 1e9;
    assert.equal(engine.dispatchCommand({ type: 'use_teleport_scroll' }).reason, 'stunned');
});

test('v4.1 V2 瞬移卷軸：站在圈心也會自動往圈外閃；沒有無敵幀', () => {
    for (const bossId of BOSS_HALL.BOSS_ORDER) {
        const { engine, boss, player } = hall(bossId, 'practice');
        const cast = startCast(boss, { u: player.u, v: player.v, radius: 2.4 }); // 圈心就在腳下
        assert.equal(engine.dispatchCommand({ type: 'use_teleport_scroll' }).ok, true);
        assert.ok(dist(player, cast.zones[0]) > 2.4, bossId + ' 應閃出圈外：' + dist(player, cast.zones[0]));
        const ev = ofType(engine.drainEvents(), 'player_teleport')[0];
        assert.deepEqual([ev.toU, ev.toV], [player.u, player.v]);

        // 瞬移當下的下一步若仍在圈內，照吃傷害
        player.skillCds = {};
        startCast(boss, { radius: 30 }).elapsed = 1.34;
        engine.dispatchCommand({ type: 'use_teleport_scroll', dirU: 0, dirV: -1 });
        engine.drainEvents();
        const hp = player.hp;
        engine.advance(50);
        assert.ok(ofType(engine.drainEvents(), 'boss_cast_hit')[0].dmg > 0);
        assert.ok(player.hp < hp);
    }
});

test('v4.1 V2 瞬移卷軸：自動戰鬥從紅圈閃出後，等圈落下才追回去續打', () => {
    for (const bossId of BOSS_HALL.BOSS_ORDER) {
        const { engine, boss, player } = hall(bossId, 'practice', { autoCombat: true });
        startCast(boss, { u: player.u, v: player.v, radius: 2.4 });
        assert.equal(engine.dispatchCommand({ type: 'use_teleport_scroll' }).ok, true);
        boss.castCd = 1e9;
        const evs = run(engine, 1.4);
        assert.equal(boss.castState, null);
        assert.equal(ofType(evs, 'boss_cast_hit').length, 0, bossId);
        assert.ok(ofType(run(engine, 3), 'player_attack').length > 0, bossId + ' 之後自動追回去續打');
    }
});

test('v4.1 V2 瞬移卷軸：正式模式逐張扣、0 張拒絕並提示；練習免費', () => {
    const { engine, player } = hall('baphomet', 'authentic', { live: true });
    engine.applyPlayerProfile({ teleportScrolls: 2 });
    assert.deepEqual(engine.getSnapshot().teleportScroll, { count: 2, cdSec: 0, unlimited: false });
    for (const left of [1, 0]) {
        player.skillCds = {};
        assert.equal(engine.dispatchCommand({ type: 'use_teleport_scroll', dirU: 0, dirV: left ? 1 : -1 }).ok, true);
        assert.deepEqual(ofType(engine.drainEvents(), 'consume_teleport_scroll').map((e) => e.remaining), [left]);
    }
    player.skillCds = {};
    const pos = [player.u, player.v];
    assert.deepEqual(engine.dispatchCommand({ type: 'use_teleport_scroll', dirU: 0, dirV: 1 }), { ok: false, reason: 'no_teleport_scroll' });
    const evs = engine.drainEvents();
    assert.equal(ofType(evs, 'toast').length, 1);
    assert.equal(ofType(evs, 'consume_teleport_scroll').length + ofType(evs, 'player_teleport').length, 0);
    assert.deepEqual([player.u, player.v], pos);

    const free = hall('baphomet', 'practice');
    assert.equal(free.engine.dispatchCommand({ type: 'use_teleport_scroll' }).ok, true);
    assert.equal(ofType(free.engine.drainEvents(), 'consume_teleport_scroll').length, 0);
    assert.equal(free.engine.getSnapshot().teleportScroll.unlimited, true);
});

// ---- 4. 限時護盾 ----

test('v4.1 V2 護盾選擇：依職業與已學技能；正式模式沒學回 no_shield_skill', () => {
    const pick = (cls, learnedSkills, live = true, extra) => {
        const { engine } = hall('baphomet', 'authentic', { live, stats: { cls } });
        engine.applyPlayerProfile(Object.assign({ learnedSkills }, extra));
        const id = engine.getSnapshot().tacticalShield.id;
        const r = engine.dispatchCommand({ type: 'cast_tactical_shield' });
        assert.equal(r.ok ? r.id : r.reason, id || 'no_shield_skill');
        return id;
    };
    assert.equal(pick('knight', ['sk_counter_barrier', 'sk_holy_barrier']), 'sk_counter_barrier');
    assert.equal(pick('mage', ['sk_holy_barrier', 'sk_abs_barrier']), 'sk_abs_barrier');
    assert.equal(pick('mage', { sk_holy_barrier: 1, sk_abs_barrier: 0 }), 'sk_holy_barrier', '物件格式只認真值');
    assert.equal(pick('elf', ['sk_holy_barrier']), 'sk_holy_barrier');
    assert.equal(pick('royal', ['sk_lightarrow']), null);
    assert.equal(pick('royal', []), null);
    assert.equal(pick('royal', [], false), 'sk_holy_barrier', '練習沒學也能試');
    assert.equal(pick('knight', undefined, false), 'sk_counter_barrier');
    assert.equal(pick('mage', ['sk_holy_barrier', 'sk_abs_barrier'], true, { tacticalShieldId: 'sk_holy_barrier' }), 'sk_holy_barrier', '可指定');
    assert.equal(pick('royal', [], true, { tacticalShieldId: 'sk_abs_barrier' }), null, '正式模式不能指定沒學的');
});

test('v4.1 V2 聖結界：紅圈與普攻都減傷 35%，8 秒結束、冷卻 22 秒、耗魔 25', () => {
    const cast = (shield) => {
        const { engine, boss, player } = hall('baphomet', 'heroic', { stats: { tacticalShieldId: 'sk_holy_barrier' } });
        const mp = player.mp;
        if (shield) {
            assert.equal(engine.dispatchCommand({ type: 'cast_tactical_shield' }).ok, true);
            assert.equal(mp - player.mp, 25);
        }
        const hp = player.hp;
        const hit = ofType(blast(engine, boss), 'boss_cast_hit')[0];
        assert.equal(hp - player.hp, hit.dmg, '事件數字與實際扣血一致');
        return hit.dmg;
    };
    assert.equal(cast(true), Math.floor(cast(false) * 0.65), '16% 生命保底之後仍再乘 0.65');

    const melee = (shield) => {
        const { engine, boss, player } = hall('baphomet', 'authentic', { stats: { tacticalShieldId: 'sk_holy_barrier', mhp: 1e6 } });
        boss.castCd = 1e9;
        if (shield) engine.dispatchCommand({ type: 'cast_tactical_shield' });
        const hp = player.hp;
        const evs = ofType(run(engine, 7.9), 'mob_attack').filter((e) => e.hit);
        assert.ok(evs.length > 3);
        return evs.map((e) => e.dmg);
    };
    const plain = melee(false), guarded = melee(true);
    assert.deepEqual(guarded, plain.map((d) => Math.max(1, Math.floor(d * 0.65))));

    const { engine, boss, player } = hall('baphomet', 'practice', { stats: { tacticalShieldId: 'sk_holy_barrier' } });
    boss.stunUntil = 1e9;
    engine.dispatchCommand({ type: 'cast_tactical_shield' });
    const on = ofType(engine.drainEvents(), 'player_shield')[0];
    assert.deepEqual([on.id, on.name, on.active, on.durationSec], ['sk_holy_barrier', '聖結界', true, 8]);
    let snap = engine.getSnapshot().tacticalShield;
    assert.deepEqual([snap.active, snap.mpCost, snap.cdSec], [true, 25, 22]);
    assert.equal(engine.dispatchCommand({ type: 'cast_tactical_shield' }).reason, 'cooldown');
    const off = ofType(run(engine, 8.1), 'player_shield');
    assert.deepEqual(off.map((e) => [e.active, e.reason]), [[false, 'expired']]);
    snap = engine.getSnapshot().tacticalShield;
    assert.ok(!snap.active && snap.remainingSec === 0 && snap.cdSec > 13);
    player.skillCds = {};
    player.mp = 24;
    assert.equal(engine.dispatchCommand({ type: 'cast_tactical_shield' }).reason, 'no_mp');
});

test('v4.1 V2 反擊屏障：減傷並對普攻與紅圈各還一刀；克特架勢不會把反擊彈回來', () => {
    const { engine, boss, player } = hall('baphomet', 'authentic', { stats: { cls: 'knight', mhp: 1e6 } });
    boss.castCd = 1e9;
    boss.hp = boss.maxHp = 1e7;
    engine.state.autoAttack = false;
    assert.equal(engine.dispatchCommand({ type: 'cast_tactical_shield' }).id, 'sk_counter_barrier');
    engine.drainEvents();
    const hp0 = boss.hp;
    const evs = run(engine, 4);
    const taken = ofType(evs, 'mob_attack').filter((e) => e.hit).length;
    const counters = ofType(evs, 'player_counter');
    assert.ok(taken > 1);
    assert.equal(counters.length, taken, '每次被打中就還一刀');
    assert.ok(counters.every((e) => e.trigger === 'attack' && e.dmg >= 40 && e.mobUid === boss.uid));
    assert.equal(hp0 - boss.hp, counters.reduce((s, e) => s + e.dmg, 0));
    assert.equal(ofType(evs, 'damage_number').filter((e) => e.counter && e.sourceUid === 'player').length, taken);

    const cast = blast(engine, boss);
    assert.deepEqual(ofType(cast, 'player_counter').map((e) => e.trigger), ['cast']);
    run(engine, 2.5);
    assert.equal(ofType(blast(engine, boss), 'player_counter').length, 0, '結束後不再反擊');

    const k = hall('kurt', 'authentic', { stats: { cls: 'knight' } });
    k.engine.state.autoAttack = false;
    k.engine.dispatchCommand({ type: 'cast_tactical_shield' });
    k.boss.guardUntil = 1e9;
    const kEvs = blast(k.engine, k.boss);
    assert.equal(ofType(kEvs, 'player_counter').length, 1);
    assert.equal(ofType(kEvs, 'boss_stance_reflect').length, 0);
    assert.ok(player.hp > 0);
});

test('v4.1 V2 絕對屏障：完全無傷、不霜化不暈眩、禁攻禁施法禁瞬移，再按一次提前解除', () => {
    const { engine, boss, player } = hall('baphomet', 'heroic', { autoCombat: true, stats: { cls: 'mage' } });
    assert.equal(engine.dispatchCommand({ type: 'cast_tactical_shield' }).id, 'sk_abs_barrier');
    const hp = player.hp = player.mhp - 5000;
    const cs = startCast(boss);
    cs.elapsed = 1.34; cs.stunOnHit = 2; cs.stunKind = 'stun';
    engine.drainEvents();
    engine.advance(50);
    let evs = engine.drainEvents();
    assert.equal(ofType(evs, 'boss_cast_hit').length, 0);
    assert.equal(ofType(evs, 'player_shield_absorb').length, 1);
    assert.equal(player.potFrostUntil, 0);
    assert.equal(player.stunUntil, 0);
    assert.equal(engine.state.bossPerf.castHitsTaken, 0);

    boss.castCd = 1e9;
    evs = run(engine, 3);
    assert.ok(ofType(evs, 'mob_attack').some((e) => e.targetType === 'player'));
    assert.ok(player.hp >= hp, '普攻也無傷');
    assert.equal(ofType(evs, 'player_attack').length, 0, '不能普攻');
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 2 }).reason, 'abs_barrier');
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 4 }).reason, 'abs_barrier');
    assert.equal(engine.dispatchCommand({ type: 'use_teleport_scroll' }).reason, 'abs_barrier');

    const off = engine.dispatchCommand({ type: 'cast_tactical_shield' });
    assert.deepEqual([off.ok, off.active, off.cancelled], [true, false, true]);
    assert.equal(ofType(engine.drainEvents(), 'player_shield')[0].reason, 'cancelled');
    assert.ok(engine.getSnapshot().tacticalShield.cdSec > 20, '提前解除不退冷卻');
    assert.ok(ofType(run(engine, 2), 'player_attack').length > 0, '解除後立刻能打');
    assert.ok(ofType(blast(engine, boss), 'boss_cast_hit')[0].dmg > 0);
});

// ---- 5. 集體相消術 ----

/** 把王壓到指定血量並等到開始詠唱集體相消術 */
function untilMassCancel(bossId, difficulty, hpPct, opts) {
    const h = hall(bossId, difficulty, opts);
    h.engine.state.autoAttack = false;
    h.boss.hp = Math.floor(h.boss.maxHp * hpPct);
    for (let i = 0; i < 400; i++) {
        h.engine.advance(50);
        h.start = ofType(h.engine.drainEvents(), 'boss_cast_start').find((e) => e.castKind === 'mass_cancel');
        if (h.start) break;
    }
    return h;
}
const useBuffs = (engine) => {
    engine.player.skillCds = {};
    for (const slot of [7, 9]) assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot }).ok, true);
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', skillId: 'sk_shield' }).ok, true);
};

test('v4.1 V2 集體相消術：僅英雄黑長者／巴風特／死騎 60% 血以下會放，間隔至少 22 秒', () => {
    for (const bossId of BOSS_HALL.BOSS_ORDER) {
        const has = ['blackelder', 'baphomet', 'dk'].includes(bossId);
        const h = untilMassCancel(bossId, 'heroic', 0.58, { stats: { mhp: 1e7 } });
        assert.equal(!!h.start, has, bossId);
        if (has) {
            assert.deepEqual([h.start.castName, h.start.radius, h.start.duration], ['集體相消術', 5.2, 1.8]);
            const times = [h.engine.state.simTimeSec];
            for (let i = 0; i < 1600; i++) {
                h.player.hp = h.player.mhp;
                h.boss.hp = Math.floor(h.boss.maxHp * 0.55); // 抵銷死騎吸血，維持在門檻下
                h.engine.advance(50);
                if (h.engine.drainEvents().some((e) => e.type === 'boss_cast_start' && e.castKind === 'mass_cancel')) times.push(h.engine.state.simTimeSec);
            }
            assert.ok(times.length >= 3, bossId + ' 80 秒內應再放至少 2 次');
            for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 22, times.join());
        }
        assert.equal(!!untilMassCancel(bossId, 'authentic', 0.3, { stats: { mhp: 1e7 } }).start, false, bossId + ' 真身不放');
    }
    assert.equal(!!untilMassCancel('baphomet', 'heroic', 0.7, { stats: { mhp: 1e7 } }).start, false, '血量高於 60% 不放');
});

test('v4.1 V2 集體相消術：斷招有破綻；沒斷就驅散加速／光環／限時護盾，穿不過絕對屏障與圈外', () => {
    const cut = untilMassCancel('baphomet', 'heroic', 0.6);
    useBuffs(cut.engine);
    const r = cut.engine.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(r.interrupted, true);
    const iv = ofType(cut.engine.drainEvents(), 'boss_cast_interrupted')[0];
    assert.deepEqual([iv.castKind, iv.staggerSec, iv.staggerMult], ['mass_cancel', 3, 1.5]);
    assert.equal(ofType(run(cut.engine, 2.5), 'boss_mass_cancel').length, 0);
    assert.ok(cut.player.buffs.item_speed_pot && cut.player.buffs.sk_royal_burnweapon);

    const hit = untilMassCancel('dk', 'heroic', 0.6, { stats: { tacticalShieldId: 'sk_holy_barrier' } });
    hit.boss.attackCd = 99;
    useBuffs(hit.engine);
    hit.engine.dispatchCommand({ type: 'cast_tactical_shield' });
    const hp = hit.player.hp;
    const evs = run(hit.engine, 1.85);
    const mc = ofType(evs, 'boss_mass_cancel')[0];
    assert.equal(mc.message, '你全身上下感到涼意。');
    assert.deepEqual(mc.dispelledIds.slice().sort(), ['item_speed_pot', 'sk_holy_barrier', 'sk_royal_burnweapon']);
    assert.equal(mc.dispelled.length, 3);
    assert.ok(mc.dispelled.includes('聖結界'));
    assert.deepEqual(Object.keys(hit.player.buffs), ['sk_shield'], '一般自身增益不受影響');
    assert.equal(hit.engine.getPlayerBuffBonuses().speedMult, 1);
    assert.equal(hit.engine.getSnapshot().tacticalShield.active, false);
    assert.ok(ofType(evs, 'player_shield').some((e) => e.reason === 'dispelled'));
    assert.ok(hit.player.hp >= hp, '相消術本身不造成傷害');

    const abs = untilMassCancel('blackelder', 'heroic', 0.6, { stats: { tacticalShieldId: 'sk_abs_barrier' } });
    useBuffs(abs.engine);
    abs.engine.dispatchCommand({ type: 'cast_tactical_shield' });
    const absEvs = run(abs.engine, 1.85);
    assert.equal(ofType(absEvs, 'boss_mass_cancel').length, 0);
    assert.equal(ofType(absEvs, 'player_shield_absorb').length, 1);
    assert.equal(Object.keys(abs.player.buffs).length, 3);
    assert.equal(abs.engine.getSnapshot().tacticalShield.active, true);

    const out = untilMassCancel('baphomet', 'heroic', 0.6);
    useBuffs(out.engine);
    out.engine.dispatchCommand({ type: 'cancel' });
    out.player.v = out.boss.v + 5.6;
    const outEvs = run(out.engine, 1.85);
    assert.equal(ofType(outEvs, 'boss_mass_cancel').length, 0);
    assert.ok(ofType(outEvs, 'boss_cast_dodged').some((e) => e.castKind === 'mass_cancel'));
    assert.equal(Object.keys(out.player.buffs).length, 3);
});

// ---- 6. 多表掉寶 ----

test('v4.1 V2 多表掉寶：巴風特／死騎／克特的水晶、書板與記憶水晶進得了掉落表也掉得出來', () => {
    const want = {
        baphomet: { bk_dark_armorbreak: '破壞盔甲', bk_dragon_reaper: '驚悚死神', mem_panic: '恐慌' },
        dk: { bk_dark_fang: '暗影之牙', bk_dark_armorbreak: '破壞盔甲' },
        kurt: { bk_dragon_lavabolt: '岩漿之箭' }
    };
    const tables = Object.fromEntries(EXTRA_TABLES.map((k) => [k, ORIGINAL[k]]));
    const sample = (bossId, globals, kills = 6000) => withGlobals(Object.assign({ DB: ORIGINAL.DB, MOB_DROPS: ORIGINAL.MOB_DROPS }, globals), () => {
        const { engine, boss } = hall(bossId, 'authentic', { bossLootOpts: { partyDropMult: 1 } });
        const out = {};
        for (let i = 0; i < kills; i++) {
            for (const d of engine.settleMobKill(boss, 'k' + i).drops) (out[d.id] = out[d.id] || Object.assign({ n: 0 }, d)).n++;
            if (i % 200 === 0) engine.drainEvents();
        }
        return out;
    });
    for (const [bossId, ids] of Object.entries(want)) {
        const got = sample(bossId, tables, 12000);
        for (const [id, name] of Object.entries(ids)) {
            assert.ok(got[id], `${bossId} 應掉得出 ${name}`);
            assert.ok(got[id].name.includes(name));
            const pct = EXTRA_TABLES.map((t) => ORIGINAL[t][BOSS_HALL.getBossSpec(bossId).name] || []).flat().find((e) => e[0] === id)[1];
            assert.equal(got[id].ratePct, pct);
            assert.equal(got[id].rarity, pct <= 0.2 ? 'legendary' : (pct <= 1 ? 'epic' : 'rare'), id);
            if (pct >= 1) assert.ok(Math.abs(got[id].n / 12000 - pct / 100) < pct / 100 * 0.35, `${id} 掉率 ${got[id].n / 12000}`);
        }
        const base = sample(bossId, {}, 3000); // 其他表不存在時安全略過
        assert.equal(Object.keys(ids).some((id) => base[id]), false);
    }

    // 試煉封鎖與不存在的物品照原版略過
    const blocked = sample('dk', {
        DARK_WEAPON_DROPS: { 死亡騎士: [['no_such_item', 100]] },
        DARK_CRYSTAL_DROPS: { 死亡騎士: [['bk_dark_fang', 100], ['bk_dark_armorbreak', 100]] },
        trialDropBlocked: (id) => id === 'bk_dark_fang'
    }, 50);
    assert.equal(blocked.bk_dark_armorbreak.n, 50);
    assert.ok(!blocked.bk_dark_fang && !blocked.no_such_item);
});

// ---- 7. 英雄同行血池 ----

test('v4.1 V2 英雄同行血池：只計傭兵、只套英雄、不疊乘；真身與體驗版血量不變', () => {
    const f = COMBAT.computeHeroicPartyHpMult;
    assert.deepEqual([0, 3, 6, 7, 99, -2, 'x'].map(f), [1, 1.66, 2.32, 2.54, 2.54, 1, 1]);
    for (let n = 0; n <= 8; n++) assert.equal(f(n), BOSS_HALL.computeHeroicPartyHpMult(n), '與選王介面顯示同一公式');

    for (const bossId of BOSS_HALL.BOSS_ORDER) {
        const base = BOSS_HALL.getBossSpec(bossId).heroicHpTarget;
        const { engine, boss } = hall(bossId, 'heroic', { companions: fullParty() });
        assert.deepEqual([boss.maxHp, boss.hp], [Math.round(base * 2.54), Math.round(base * 2.54)]);
        engine.setCompanions(fullParty());
        engine.configureBossHall({});
        assert.equal(boss.maxHp, Math.round(base * 2.54), '重複套用不疊乘');
        engine.setCompanions(mercs(3));
        assert.equal(boss.maxHp, Math.round(base * 1.66));
        engine.setCompanions([]);
        assert.equal(boss.maxHp, base);
        boss.hp -= 1;
        engine.setCompanions(mercs(7));
        assert.deepEqual([boss.maxHp, boss.hp], [base, base - 1], '開打後不再變動');

        engine.setMap(MAPS.createBossHallArena(bossId, 2), undefined, { bossId, difficulty: 'heroic' });
        assert.equal(engine.state.mobs[0].maxHp, Math.round(base * 2.54), '再戰一場以目前隊伍計');
        engine.setMap(MAPS.createBossHallArena(bossId, 2), undefined, { bossId, difficulty: 'heroic', partyHpScale: false });
        assert.equal(engine.state.mobs[0].maxHp, base, '可關閉');

        for (const diff of ['authentic', 'practice']) {
            const solo = hall(bossId, diff).boss;
            const squad = hall(bossId, diff, { companions: fullParty() }).boss;
            assert.deepEqual([squad.maxHp, squad.hp], [solo.maxHp, solo.maxHp], bossId + ' ' + diff);
        }
    }
});

test('v4.1 V2 紅圈對同伴：英雄帶滿 3 名傭兵係數 0.78，其餘維持 0.55', () => {
    const dmg = (difficulty, companions) => {
        const { engine, boss } = hall('baphomet', difficulty, { companions: companions.map((c) => Object.assign(c, { hp: 1e6, mhp: 1e6, dr: 0, mr: 1e-9 })) });
        run(engine, 0.05);
        const c = engine.getCompanions()[0];
        Object.assign(c, { u: boss.u, v: boss.v + 1, stunUntil: 1e9 });
        const list = [];
        for (let i = 0; i < 200; i++) {
            list.push(ofType(blast(engine, boss), 'companion_hurt').find((e) => e.compUid === c.uid).dmg);
        }
        return list.reduce((a, b) => a + b, 0) / list.length;
    };
    const pets = fullParty().slice(7);
    const base = 461 * 1.25;
    const near = (v, k, msg) => assert.ok(Math.abs(v / k - 1) < 0.04, `${msg}：${v} vs ${k}`);
    near(dmg('heroic', mercs(3)), base * 0.78, '3 傭');
    near(dmg('heroic', mercs(2).concat(pets)), base * 0.55, '2 傭＋寵召');
    near(dmg('authentic', mercs(7)), 461 * 0.55, '真身');
});

/** 英雄王 × 7 傭實戰 60 秒；scatter＝王一開始詠唱就按 V（冷卻中則照樣硬吃） */
function squadFight(bossId, scatter, seed) {
    const { engine, boss, player } = hall(bossId, 'heroic', {
        seed, autoCombat: true, companions: mercs(7), stats: BOSS_HALL.buildSandboxHeroPreset('lv75')
    });
    const out = { castDmg: 0, downs: 0, casts: 0, covered: 0, coveredHits: 0 };
    let cast = null, covered = false;
    for (let i = 0; i < 1200 && boss.hp > 0; i++) {
        player.hp = player.mhp; // 只比較隊伍，玩家不倒
        const cs = boss.castState;
        if (cs && cs !== cast) {
            cast = cs;
            out.casts++;
            covered = scatter && engine.dispatchCommand({ type: 'squad_scatter' }).ok;
            if (covered) out.covered++;
        }
        const resolving = cs && cs.elapsed + 0.05 >= cs.duration - 1e-9;
        if (resolving) boss.attackCd = Math.max(boss.attackCd, 0.1); // 落圈那一步不混入普攻
        engine.advance(50);
        for (const e of engine.drainEvents()) {
            if (e.type === 'companion_hurt' && resolving) {
                out.castDmg += e.dmg;
                if (covered) out.coveredHits++;
            }
            if (e.type === 'companion_downed') out.downs++;
        }
    }
    return out;
}

test('v4.1 V2 實戰對照：7 傭打英雄王，準時按 V 的紅圈零命中，整場承傷與倒地顯著降低', () => {
    const seeds = [1, 2, 3, 4, 5, 6];
    const sum = (rs, k) => rs.reduce((a, r) => a + r[k], 0);
    for (const bossId of ['baphomet', 'dk']) {
        const stand = seeds.map((s) => squadFight(bossId, false, s));
        const dodge = seeds.map((s) => squadFight(bossId, true, s));
        if (process.env.V410_REPORT) console.log(bossId, JSON.stringify({ stand, dodge }));
        assert.ok(sum(stand, 'downs') >= seeds.length * 6, bossId + ' 不散開應被打殘：倒地 ' + sum(stand, 'downs'));
        assert.ok(sum(dodge, 'covered') >= seeds.length * 5);
        assert.equal(sum(dodge, 'coveredHits'), 0, bossId + ' 準時散開的紅圈不該打到任何人');
        assert.ok(sum(dodge, 'castDmg') < sum(stand, 'castDmg') * 0.75, `${bossId} 紅圈承傷 ${sum(dodge, 'castDmg')} vs ${sum(stand, 'castDmg')}`);
        assert.ok(sum(dodge, 'downs') < sum(stand, 'downs') * 0.7, `${bossId} 倒地 ${sum(dodge, 'downs')} vs ${sum(stand, 'downs')}`);
    }
});
