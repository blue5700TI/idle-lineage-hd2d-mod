import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const BOSS_HALL = require('../../rpg/rpg-boss-hall.js');
const COMBAT = require('../../rpg/rpg-combat.js');

const G = COMBAT.GILTAS_MECHANICS;
const SPEC = BOSS_HALL.BOSS_CATALOG.giltas;
const { DOWNED } = COMBAT.COMPANION_STATES;

// 原版資料表（掉寶與 DB 數值核對用）
const ORIGINAL = (() => {
    const ctx = { console: { log() {}, warn() {}, error() {} }, setTimeout() {}, setInterval() {} };
    ctx.window = ctx;
    ctx.document = { getElementById: () => null, querySelector: () => null, addEventListener() {} };
    ctx.localStorage = { getItem: () => null, setItem() {} };
    vm.createContext(ctx);
    for (const f of ['js/00-data.js', 'js/01-drops-config.js']) {
        vm.runInContext(readFileSync(new URL('../../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
    }
    return JSON.parse(vm.runInContext('JSON.stringify({ DB: { items: DB.items, mobs: DB.mobs }, MOB_DROPS })', ctx));
})();

const STURDY = { cls: 'royal', lv: 75, mhp: 100000, mmp: 9000, meleeDmg: 50, meleeHit: 200, wpnDmgS: 20, wpnDmgL: 20 };

function hall(difficulty, opts = {}) {
    const map = MAPS.createBossHallArena('giltas', 6060);
    const engine = COMBAT.createCombatEngine({
        map,
        iso: ISO,
        runtime: null,
        seed: opts.seed || 6161,
        autoCombat: !!opts.autoCombat,
        mobDb: { sanct_giltas: ORIGINAL.DB.mobs.sanct_giltas },
        bossHallConfig: Object.assign({ bossId: 'giltas', difficulty, formalMode: false }, opts.hall),
        bossLootOpts: opts.bossLootOpts,
        playerStats: Object.assign({}, STURDY, opts.stats)
    });
    if (opts.companions) engine.setCompanions(opts.companions);
    engine.spawnMobs();
    const boss = engine.state.mobs[0];
    engine.player.u = boss.u;
    engine.player.v = boss.v + (opts.dist || 3.3);
    boss.state = 'ATTACK';
    boss.targetType = 'player';
    boss.attackCd = 1e9; // 預設關掉普攻，只看指定機制
    boss.castCd = 1e9;
    return { engine, boss, player: engine.player, map };
}

function run(engine, sec, each) {
    const evs = [];
    for (let i = 0; i < Math.round(sec / 0.05); i++) {
        engine.advance(50);
        evs.push(...engine.drainEvents());
        if (each) each();
    }
    return evs;
}

const ofType = (evs, type) => evs.filter((e) => e.type === type);

/** 指定下一招並推進到它開始詠唱 */
function cast(engine, boss, kind) {
    const enraged = boss.hp <= boss.maxHp * 0.5;
    boss.castCycle = (enraged ? G.cycleEnraged : G.cycle).indexOf(kind);
    boss.castCd = 0;
    boss.reflectWallReadyAt = 0;
    for (let i = 0; i < 10; i++) {
        engine.advance(50);
        const start = engine.drainEvents().find((e) => e.type === 'boss_cast_start');
        if (start) { boss.castCd = 1e9; return start; }
    }
    return assert.fail('沒有開始詠唱 ' + kind);
}

function openWall(engine, boss, kind) {
    boss.reflectWall = { kind, until: engine.state.simTimeSec + G.wallSec, duration: G.wallSec };
}

// ---- 1. 規格 ----

test('吉爾塔斯三檔數值、冷卻、門票與 8 件焦點大寶', () => {
    assert.deepEqual(BOSS_HALL.BOSS_ORDER.slice(0, 6), ['blackelder', 'baphomet', 'dk', 'elder', 'kurt', 'giltas']);
    assert.ok(BOSS_HALL.BOSS_ORDER.length >= 6);
    assert.equal(BOSS_HALL.getBossSpec('吉爾塔斯').id, 'giltas');
    assert.equal(BOSS_HALL.getBossSpec('sanct_giltas').id, 'giltas');
    assert.equal(SPEC.cooldownSec, 1800);
    assert.equal(SPEC.ticketGold, 50000);

    const db = ORIGINAL.DB.mobs.sanct_giltas;
    const prof = (d) => BOSS_HALL.resolveBossCombatProfile('giltas', d, db);
    assert.equal(prof('practice').hp, 3200);
    assert.equal(prof('authentic').hp, 58000);
    assert.equal(prof('heroic').hp, 62000);
    const auth = prof('authentic');
    assert.deepEqual([auth.lv, auth.ac, auth.mr, auth.db, auth.hit], [db.lv, db.ac, db.mr, db.db, db.hit]);
    assert.deepEqual([...auth.dmg], [...db.dmg]);
    assert.equal(auth.castBaseDmg, 520);

    for (const [d, hp] of [['practice', 3200], ['authentic', 58000], ['heroic', 62000]]) {
        assert.equal(hall(d).boss.maxHp, hp, d);
    }

    assert.equal(SPEC.featuredDrops.length, 8);
    const drops = new Map(ORIGINAL.MOB_DROPS['吉爾塔斯']);
    for (const id of SPEC.featuredDrops) {
        assert.ok(ORIGINAL.DB.items[id], id + ' 要存在於 DB.items');
        assert.ok(drops.has(id), id + ' 要在吉爾塔斯掉落表');
    }
    assert.equal(drops.get('bk_heal_energy_storm'), 1);
});

test('掉寶：生命之流、魔劍、魔杖都擲得出來；保底必出大寶', () => {
    globalThis.DB = ORIGINAL.DB;
    globalThis.MOB_DROPS = ORIGINAL.MOB_DROPS;
    try {
        const kill = (seed, bossLootOpts) => {
            const { engine, boss } = hall('heroic', { seed, bossLootOpts });
            return engine.settleMobKill(boss).drops;
        };
        // 倍率 8 時 0.1% 的武器每場約 0.8%，固定種子跑 1200 場
        const seen = new Set();
        const pityIds = new Set();
        for (let s = 1; s <= 1200; s++) kill(s, { partyDropMult: 8 }).forEach((d) => seen.add(d.id));
        for (const id of ['wpn_giltas_sword', 'wpn_giltas_wand', 'bk_heal_energy_storm', 'item_giltas_seal']) {
            assert.ok(seen.has(id), id + ' 要擲得出來');
        }
        for (let s = 1; s <= 300; s++) {
            kill(s, { partyDropMult: 0.0001, pityTriggered: true }).filter((d) => d.isPity).forEach((d) => pityIds.add(d.id));
        }
        assert.ok(pityIds.has('wpn_giltas_sword') || pityIds.has('wpn_giltas_wand'), '保底池要含魔劍／魔杖：' + [...pityIds]);
    } finally {
        delete globalThis.DB;
        delete globalThis.MOB_DROPS;
    }
});

test('舊帳本只有五王時，吉爾塔斯補上空紀錄、原紀錄不動', () => {
    const mem = new Map();
    const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
    storage.setItem('mod_boss_hall_ledger_v1', JSON.stringify({ version: 2, bosses: { kurt: { formalClears: 7, heroicPity: 3 } }, history: [] }));
    const ledger = BOSS_HALL.createBossHallLedger(storage);
    const st = ledger.getState();
    assert.equal(st.bosses.kurt.formalClears, 7);
    assert.equal(st.bosses.giltas.formalClears, 0);
});

// ---- 2. 地圖 ----

test('受詛咒聖地：入口在安全區、可雙向走到祭壇、王標記為固定不動', () => {
    const arena = MAPS.createBossHallArena('giltas', 1);
    assert.equal(arena.arenaTheme, 'cursed_sanctuary');
    assert.equal(arena.backdrop.key, 'arena_bg_giltas');
    assert.deepEqual(arena.altarCenter, { u: 14, v: 13.5 });
    assert.equal(arena.monsterSpawns.length, 1);
    assert.equal(arena.monsterSpawns[0].mobId, 'sanct_giltas');
    assert.equal(arena.monsterSpawns[0].stationaryBoss, true);
    assert.equal(arena.coverPillars.length, 6);

    const s = arena.spawnPoint;
    const a = arena.altarCenter;
    const there = ISO.findPath(arena, s.u, s.v, a.u, a.v);
    const back = ISO.findPath(arena, a.u, a.v, s.u, s.v);
    assert.ok(there.found && back.found);

    const { engine, boss } = hall('authentic');
    engine.player.u = s.u;
    engine.player.v = s.v;
    boss.state = 'CHASE';
    boss.attackCd = 0;
    boss.castCd = 0;
    const evs = run(engine, 6);
    assert.equal(engine.player.hp, engine.player.mhp, '入口平台不會被打');
    assert.equal(ofType(evs, 'boss_cast_hit').length, 0);
});

// ---- 3. 固定不動 ----

test('王全程不移動；近戰站在 3.6 格內就打得到，超過就打不到', () => {
    const comps = [{ uid: 'k', kind: 'merc', name: '騎士', attackKind: 'melee', lv: 75, hp: 90000, mhp: 90000, meleeHit: 200 }];
    const { engine, boss, player } = hall('authentic', { companions: comps });
    const home = [boss.u, boss.v];
    assert.deepEqual(home, [14, 13.5]);
    assert.equal(boss.stationaryBoss, true);
    assert.equal(boss.attackRange, 4.8);
    assert.equal(boss.hitboxRadius, 3.6);
    boss.attackCd = 0;
    boss.castCd = 0;
    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
    const evs = run(engine, 20, () => assert.deepEqual([boss.u, boss.v], home));
    const from = (uid) => ofType(evs, 'damage_number').filter((e) => e.target === 'mob' && e.sourceUid === uid && e.dmg > 0).length;
    assert.ok(from('player') > 5, '玩家打得到');
    assert.ok(from('k') > 5, '近戰傭兵打得到');
    assert.ok(player.hp < player.mhp, '王也會還手');

    // 玩家從場邊追過來，停在體型邊緣而不是擠進王的身體
    const far = hall('authentic', { dist: 6 });
    far.engine.dispatchCommand({ type: 'select_mob', mobUid: far.boss.uid });
    run(far.engine, 4);
    const d = Math.hypot(far.player.u - far.boss.u, far.player.v - far.boss.v);
    assert.ok(d <= 3.6 && d > 2.8, '停在邊緣：' + d);
    assert.ok(far.boss.hp < far.boss.maxHp);
});

test('一般體型的王不受影響：近戰仍要貼到原本距離', () => {
    const engine = COMBAT.createCombatEngine({
        map: MAPS.createBossHallArena('kurt', 1), iso: ISO, runtime: null, seed: 3,
        bossHallConfig: { bossId: 'kurt', difficulty: 'authentic' }, playerStats: STURDY
    });
    engine.spawnMobs();
    const kurt = engine.state.mobs[0];
    assert.equal(kurt.stationaryBoss, false);
    assert.equal(kurt.hitboxRadius, 0);
    kurt.stunUntil = 1e9;
    engine.player.u = kurt.u;
    engine.player.v = kurt.v + 3.3;
    engine.state.holdChase = true;
    engine.state.targetMobUid = kurt.uid;
    engine.advance(50);
    assert.equal(kurt.hp, kurt.maxHp);
});

test('拉脫戰後血量是慢慢補回，不會踩一下安全區就瞬間滿血', () => {
    const { engine, boss, player, map } = hall('authentic');
    boss.hp = Math.floor(boss.maxHp * 0.3);
    openWall(engine, boss, 'melee');
    player.u = map.spawnPoint.u;
    player.v = map.spawnPoint.v;
    const evs = run(engine, 0.5);
    assert.ok(boss.hp < boss.maxHp * 0.6, '半秒內不可滿血：' + boss.hp);
    assert.equal(ofType(evs, 'boss_reflect_wall_end')[0].reason, 'reset');
    run(engine, 8);
    assert.equal(boss.hp, boss.maxHp);
});

// ---- 4. 血壁空間 ----

test('血壁詠唱 1.6 秒內被斷：不展開，進入 3 秒 1.5 倍破綻', () => {
    const { engine, boss, player } = hall('authentic');
    const start = cast(engine, boss, 'reflect_wall');
    assert.equal(start.castKind, 'reflect_wall');
    assert.equal(start.colorKind, 'blood_wall');
    assert.equal(start.duration, 1.6);
    assert.equal(boss.castState.castKind, 'reflect_wall');
    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 6 }).interrupted, true);
    assert.equal(player.dead, false);
    const cut = ofType(engine.drainEvents(), 'boss_cast_interrupted')[0];
    assert.equal(cut.castKind, 'reflect_wall');
    assert.equal(cut.staggerSec, 3);
    const hp0 = boss.hp;
    engine.damageMob(boss, 100, { melee: true });
    assert.equal(hp0 - boss.hp, 150);
    const evs = run(engine, 3);
    assert.equal(ofType(evs, 'boss_reflect_wall_start').length, 0);
    assert.equal(boss.reflectWall, null);
});

test('血壁詠唱完成：展開 6.5 秒後自動結束，三系都會出現且不連續同系', () => {
    const { engine, boss } = hall('authentic');
    const kinds = [];
    for (let i = 0; i < 24; i++) {
        cast(engine, boss, 'reflect_wall');
        const evs = run(engine, 1.7);
        const start = ofType(evs, 'boss_reflect_wall_start')[0];
        assert.ok(start);
        assert.equal(start.duration, 6.5);
        assert.equal(start.kindLabel, { melee: '近距離', ranged: '遠距離', magic: '魔法' }[start.kind]);
        const snap = engine.getSnapshot().bossReflectWall;
        assert.equal(snap.kind, start.kind);
        assert.equal(snap.duration, 6.5);
        assert.ok(snap.remainingSec > 6 && snap.remainingSec <= 6.5);
        assert.deepEqual(engine.getTacticalState().bossReflectWall, snap);
        kinds.push(start.kind);
        const end = ofType(run(engine, 6.6), 'boss_reflect_wall_end')[0];
        assert.equal(end.kind, start.kind);
        assert.equal(end.reason, 'expired');
        assert.equal(engine.getSnapshot().bossReflectWall, null);
    }
    assert.equal(new Set(kinds).size, 3);
    kinds.slice(1).forEach((k, i) => assert.notEqual(k, kinds[i]));
});

test('只反射對應的那一系：40%、單次上限為最大生命 35%', () => {
    const metas = { melee: { melee: true }, ranged: { ranged: true }, magic: { magic: true } };
    for (const wall of G.wallKinds) {
        for (const hit of G.wallKinds) {
            const { engine, boss, player } = hall('authentic', { stats: { mhp: 1000 } });
            openWall(engine, boss, wall);
            const bossHp = boss.hp;
            engine.damageMob(boss, 200, metas[hit]);
            assert.equal(bossHp - boss.hp, 200, '血壁不減傷');
            const evs = ofType(engine.drainEvents(), 'boss_reflect_wall_hit');
            if (wall !== hit) {
                assert.equal(player.hp, 1000, `${wall} 壁不反 ${hit}`);
                assert.equal(evs.length, 0);
                continue;
            }
            assert.equal(player.hp, 920);
            assert.equal(evs.length, 1, '反傷不遞迴');
            assert.deepEqual([evs[0].sourceUid, evs[0].kind, evs[0].dmg], ['player', wall, 80]);
            engine.damageMob(boss, 5000, metas[hit]);
            assert.equal(player.hp, 570, '單次最多 35%');
        }
    }
});

test('實際出手的系別判定：玩家三種普攻、三重矢、法術與三種傭兵', () => {
    const firstWallHit = (kind, stats, act, companions) => {
        const { engine, boss } = hall('authentic', { stats, companions, dist: 3 });
        openWall(engine, boss, kind);
        engine.state.targetMobUid = boss.uid;
        if (act) act(engine);
        else run(engine, 0.1);
        return engine;
    };
    const kindsHit = (stats, act) => G.wallKinds.filter((k) => {
        const e = firstWallHit(k, Object.assign({ meleeHit: 400, rangedHit: 400 }, stats), act);
        return e.player.hp < e.player.mhp;
    });
    const attackRun = (e) => run(e, 3);
    const slot = (n) => (e) => { e.state.holdChase = true; e.player.attackCd = 1e9; assert.equal(e.dispatchCommand({ type: 'use_hotbar', slot: n }).ok, true); };
    assert.deepEqual(kindsHit({ cls: 'knight' }, attackRun), ['melee']);
    assert.deepEqual(kindsHit({ cls: 'elf', isRanged: true }, attackRun), ['ranged']);
    assert.deepEqual(kindsHit({ cls: 'mage' }, attackRun), ['magic']);
    assert.deepEqual(kindsHit({ cls: 'royal' }, slot(6)), ['melee']);
    assert.deepEqual(kindsHit({ cls: 'royal' }, slot(2)), ['magic']);
    assert.deepEqual(kindsHit({ cls: 'elf', isRanged: true }, slot(6)), ['ranged']);

    for (const [attackKind, expected] of [['melee', 'melee'], ['ranged', 'ranged'], ['mage', 'magic']]) {
        const hitBy = G.wallKinds.filter((k) => {
            const { engine, boss, player } = hall('authentic', { companions: [{ uid: 'c', kind: 'merc', name: '傭', attackKind, lv: 75, hp: 50000, mhp: 50000, meleeHit: 400, rangedHit: 400 }] });
            engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
            player.attackCd = 1e9;
            openWall(engine, boss, k);
            const evs = ofType(run(engine, 5), 'boss_reflect_wall_hit');
            assert.ok(evs.every((e) => e.sourceUid === 'c'));
            return evs.length > 0 && engine.getCompanions()[0].hp < 50000;
        });
        assert.deepEqual(hitBy, [expected], attackKind);
    }
});

test('絕對屏障免疫反傷；反擊與最後一擊不觸發反傷；反傷可致死', () => {
    const { engine, boss, player } = hall('authentic', { stats: { cls: 'mage', mhp: 1000 } });
    openWall(engine, boss, 'magic');
    const shield = engine.dispatchCommand({ type: 'cast_tactical_shield' });
    assert.equal(shield.ok, true);
    engine.drainEvents();
    engine.damageMob(boss, 500, { magic: true });
    const evs = engine.drainEvents();
    assert.equal(player.hp, 1000);
    assert.equal(ofType(evs, 'player_shield_absorb').length, 1);
    assert.equal(ofType(evs, 'boss_reflect_wall_hit').length, 0);

    const b = hall('authentic', { stats: { mhp: 1000 } });
    openWall(b.engine, b.boss, 'melee');
    b.engine.damageMob(b.boss, 500, { melee: true, counter: true });
    assert.equal(b.player.hp, 1000);
    b.boss.hp = 100;
    b.engine.damageMob(b.boss, 500, { melee: true });
    assert.equal(b.boss.state, 'DEAD');
    assert.equal(b.player.hp, 1000);
    assert.equal(ofType(b.engine.drainEvents(), 'boss_reflect_wall_end')[0].reason, 'death');

    const c = hall('authentic', { stats: { mhp: 1000 } });
    openWall(c.engine, c.boss, 'melee');
    c.player.hp = 50;
    c.engine.damageMob(c.boss, 1000, { melee: true });
    assert.equal(c.player.dead, true);
});

// ---- 5. 沉默、灼燒、劇毒 ----

test('沙塵暴命中沉默 3.5 秒：耗魔技能被擋，普攻、喝水、瞬移、散開照常', () => {
    const { engine, boss, player } = hall('authentic');
    const start = cast(engine, boss, 'sandstorm');
    assert.deepEqual([start.skn, start.colorKind, start.zones[0].fxKey, start.radius, start.duration], ['沙塵暴', 'sand', 'fx_tornado', 3.4, 1.5]);
    const evs = run(engine, 1.55);
    const st = ofType(evs, 'player_status_applied').find((e) => e.status === 'silence');
    assert.equal(st.durSec, 3.5);
    assert.ok(engine.getSnapshot().player.silenceSec > 3);
    assert.ok(engine.getTacticalState().player.silenceSec > 3);

    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
    const mp0 = player.mp;
    for (const slot of [2, 4, 5, 6, 7]) {
        assert.deepEqual(engine.dispatchCommand({ type: 'use_hotbar', slot }), { ok: false, reason: 'silenced' });
    }
    assert.equal(player.mp, mp0);
    assert.equal(engine.dispatchCommand({ type: 'cast_tactical_shield' }).reason, 'silenced');
    player.hp = 50000;
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 8 }).ok, true, '喝水');
    const hp0 = boss.hp;
    run(engine, 1.5);
    assert.ok(boss.hp < hp0, '普攻');
    const u0 = player.u, v0 = player.v;
    assert.equal(engine.dispatchCommand({ type: 'use_teleport_scroll' }).ok, true, '瞬移');
    assert.ok(player.u !== u0 || player.v !== v0);
    assert.notEqual(engine.dispatchCommand({ type: 'squad_scatter' }).reason, 'silenced');

    const later = run(engine, 2.2);
    assert.ok(ofType(later, 'player_status_expired').some((e) => e.status === 'silence'));
    assert.equal(engine.getSnapshot().player.silenceSec, 0);
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 7 }).ok, true, '沉默結束可再施法');
});

test('沙塵暴可斷招', () => {
    const { engine, boss } = hall('authentic');
    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
    cast(engine, boss, 'sandstorm');
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 6 }).interrupted, true);
    run(engine, 2);
    assert.equal(engine.player.silenceUntil, 0);
});

test('岩漿流星雨 3 區（半血 5 區）附加灼燒：每 1.5 秒跳一次、共 4 跳、到期清除', () => {
    const { engine, boss, player } = hall('authentic', { stats: { hpRegen: 0 } });
    const start = cast(engine, boss, 'meteor');
    assert.deepEqual([start.skn, start.zones.length, start.zones[0].radius, start.duration, start.colorKind, start.zones[0].fxKey], ['岩漿流星雨', 3, 2.2, 1.45, 'fire', 'fx_meteor']);
    const all = run(engine, 1.5).concat(run(engine, 7));
    const st = ofType(all, 'player_status_applied').filter((e) => e.status === 'burn');
    assert.equal(st.length, 1);
    assert.equal(st[0].durSec, 6);
    const ticks = ofType(all, 'damage_number').filter((e) => e.dotKind === 'burn');
    assert.equal(ticks.length, 4);
    assert.ok(ticks.every((t) => t.dmg > 0));
    assert.ok(ofType(all, 'player_status_expired').some((e) => e.status === 'burn'));
    assert.equal(player.burnUntil, 0);
    assert.equal(engine.getSnapshot().player.burnSec, 0);

    boss.hp = Math.floor(boss.maxHp * 0.5);
    assert.equal(cast(engine, boss, 'meteor').zones.length, 5);
});

test('灼燒受火抗與減傷影響；再次命中只刷新不疊加', () => {
    const tickOf = (stats) => {
        const { engine, boss } = hall('authentic', { stats });
        cast(engine, boss, 'meteor');
        const evs = run(engine, 3.2);
        return ofType(evs, 'damage_number').find((e) => e.dotKind === 'burn').dmg;
    };
    const plain = tickOf({});
    assert.ok(tickOf({ resFire: 60 }) < plain);
    assert.ok(tickOf({ dr: 30 }) < plain);

    const { engine, boss } = hall('authentic');
    cast(engine, boss, 'meteor');
    run(engine, 3.0);
    cast(engine, boss, 'meteor');
    const evs = run(engine, 9);
    const ticks = ofType(evs, 'damage_number').filter((e) => e.dotKind === 'burn');
    assert.ok(ticks.length >= 4 && ticks.length <= 5, '跳傷次數 ' + ticks.length);
});

test('毒氣風暴半血才解鎖：雙環、劇毒 8 秒；玩家與傭兵都會中，死亡後清除', () => {
    assert.ok(!G.cycle.includes('poison_storm'));
    const comps = [{ uid: 'c', kind: 'merc', name: '傭', attackKind: 'melee', lv: 75, hp: 50000, mhp: 50000 }];
    const { engine, boss, player } = hall('authentic', { companions: comps });
    boss.hp = Math.floor(boss.maxHp * 0.5);
    const start = cast(engine, boss, 'poison_storm');
    assert.deepEqual([start.skn, start.zones.length, start.zones[0].radius, start.colorKind, start.zones[0].fxKey], ['毒氣風暴', 2, 2.5, 'poison', 'fx_poison_storm']);
    const c = engine.getCompanions()[0];
    const evs = run(engine, 1.55, () => { c.u = player.u + 0.6; c.v = player.v; });
    assert.equal(ofType(evs, 'player_status_applied').find((e) => e.status === 'poison').durSec, 8);
    assert.ok(ofType(evs, 'companion_status_applied').some((e) => e.compUid === 'c' && e.status === 'poison'));
    assert.ok(engine.getSnapshot().player.poisonSec > 7);
    const hpC = c.hp;
    const ticks = ofType(run(engine, 8.2), 'damage_number').filter((e) => e.dotKind === 'poison');
    assert.equal(ticks.length, 4);
    assert.ok(engine.getCompanions()[0].hp < hpC);
    assert.equal(player.poisonUntil, 0);

    // 毒發身亡：狀態跟著清掉，復活後不再跳傷
    cast(engine, boss, 'poison_storm');
    run(engine, 1.55);
    player.hp = 1;
    run(engine, 2.1);
    assert.equal(player.dead, true);
    assert.equal(engine.getSnapshot().player.poisonSec, 0);
});

test('回安全區立即清除沉默、灼燒與劇毒', () => {
    const { engine, player, map } = hall('authentic');
    const now = engine.state.simTimeSec;
    Object.assign(player, { silenceUntil: now + 9, burnUntil: now + 9, burnTickDmg: 5, burnNextAt: now + 1, poisonUntil: now + 9, poisonTickDmg: 5, poisonNextAt: now + 1 });
    player.u = map.spawnPoint.u;
    player.v = map.spawnPoint.v;
    engine.advance(50);
    const p = engine.getSnapshot().player;
    assert.deepEqual([p.silenceSec, p.burnSec, p.poisonSec], [0, 0, 0]);
});

test('英雄難度：55% 血以下會詠唱集體相消術，56% 不會；紅圈命中附帶藥水霜化', () => {
    const cancelAt = (pct) => {
        const { engine, boss, player } = hall('heroic', { stats: { mhp: 1000000 } });
        player.buffs.sk_royal_shield = { until: 1e9, remaining: 1e9 };
        boss.hp = Math.floor(boss.maxHp * pct);
        boss.castCd = 0;
        const evs = run(engine, 3, () => { boss.hp = Math.floor(boss.maxHp * pct); });
        return ofType(evs, 'boss_cast_start').some((e) => e.castKind === 'mass_cancel');
    };
    assert.equal(G.massCancelHpPct, 0.55);
    assert.equal(cancelAt(0.56), false);
    assert.equal(cancelAt(0.54), true);

    const { engine, boss, player } = hall('heroic', { stats: { mhp: 10000 } });
    cast(engine, boss, 'meteor');
    const hit = ofType(run(engine, 1.5), 'boss_cast_hit')[0];
    assert.ok(hit.dmg >= 1600, '英雄保底 16%');
    assert.ok(player.potFrostUntil > engine.state.simTimeSec);
});

test('通關報告記錄血壁展開、斷招、反傷總量與沉默次數', () => {
    const { engine, boss } = hall('authentic');
    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
    engine.player.attackCd = 1e9;
    cast(engine, boss, 'reflect_wall');
    engine.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    run(engine, 3.2);
    cast(engine, boss, 'reflect_wall');
    run(engine, 1.65);
    boss.reflectWall.kind = 'melee';
    engine.damageMob(boss, 200, { melee: true });
    cast(engine, boss, 'sandstorm');
    run(engine, 1.6);
    engine.settleMobKill(boss);
    const m = ofType(engine.drainEvents(), 'boss_hall_cleared')[0].report.mechanics;
    assert.deepEqual([m.reflectWalls, m.reflectWallInterrupts, m.reflectWallDmg, m.silenceHits], [1, 1, 80, 1]);
});

// ---- 6. 平衡模擬 ----

// 假設的畢業裝，不是現有存檔的實測值：命中推滿，強化倍率取在 50 至 110 秒目標所需的輸出帶
const TOP = { cls: 'knight', lv: 99, mhp: 4500, mmp: 800, ac: -170, dr: 45, mr: 180, resFire: 50, resNone: 40, meleeDmg: 140, meleeHit: 115, extraHit: 40, extraDmg: 45, meleeCrit: 45, meleeCritDmg: 100, wpnDmgS: 40, wpnDmgL: 40, wpnEnMult: 1.5, attackIntervalSec: 0.18, potions: 9999, potHealAmount: 350, autoPotPct: 60 };
const TOP_MERCS = ['melee', 'melee', 'melee', 'ranged', 'ranged', 'mage'].map((attackKind, i) => ({
    uid: 'm' + i, kind: 'merc', name: '傭' + i, attackKind, lv: 95, hp: 3600, mhp: 3600, ac: -140, dr: 40, mr: 150, meleeDmg: 110, meleeHit: 110, rangedDmg: 110, rangedHit: 110, extraDmg: 35, meleeCrit: 35, meleeCritDmg: 80, wpnDmgS: 32, wpnDmgL: 32, wpnEnMult: 1.2, atkSpd: 0.3, int: 60, itemSp: 30, magicDmg: 40, canHeal: attackKind === 'mage'
}));

/** 會打的玩家：斷血壁與沙塵暴、近戰反射時停手、其餘照自動戰鬥 */
function fight(seed, companions) {
    const { engine, boss, player } = hall('heroic', { seed, companions, stats: TOP, autoCombat: true });
    boss.attackCd = 0;
    boss.castCd = 2;
    let t = 0;
    let seen = null;
    let seenAt = 0;
    while (t < 200 && !player.dead && boss.state !== 'DEAD') {
        engine.advance(50);
        engine.drainEvents();
        t += 0.05;
        const cs = boss.castState;
        if (cs !== seen) { seen = cs; seenAt = t; }
        if (cs && t - seenAt >= 0.35 && (cs.castKind === 'reflect_wall' || cs.castKind === 'sandstorm')) {
            engine.dispatchCommand({ type: 'use_hotbar', slot: 6 });
        }
        if (boss.reflectWall && boss.reflectWall.kind === 'melee') player.attackCd = 0.2;
    }
    return { win: boss.state === 'DEAD', t, hp: boss.maxHp };
}

test('英雄吉爾塔斯平衡：頂裝單人與帶 6 傭皆具高勝率且耗時落在合理終局區間', () => {
    for (const comps of [null, TOP_MERCS]) {
        const runs = Array.from({ length: 10 }, (_, i) => fight(7000 + i * 13, comps));
        const wins = runs.filter((r) => r.win);
        assert.equal(runs[0].hp, comps ? 143840 : 62000);
        assert.ok(wins.length >= 7, `勝場 ${wins.length}/10`);
        for (const r of wins) assert.ok(r.t >= 20 && r.t <= 110, '耗時 ' + r.t.toFixed(1));
    }
});
