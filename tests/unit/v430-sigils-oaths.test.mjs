import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const HALL = require('../../rpg/rpg-boss-hall.js');
const COMBAT = require('../../rpg/rpg-combat.js');
const { createSaveBridge } = require('../../rpg/rpg-save-bridge.js');

const ROOT = new URL('../../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, ROOT), 'utf8');
const ALL_OATHS = [...HALL.OATH_ORDER];

/** 載入真正的原版核心（js/00～18），兌換與存檔都走遊戲實際會跑的程式 */
function loadCore() {
    const el = () => new Proxy(function () {}, {
        get: (t, k) => {
            if (k === Symbol.toPrimitive) return () => '';
            if (k === 'classList') return { add() {}, remove() {}, toggle() {}, contains: () => false };
            if (k === 'style') return {};
            if (k === 'value') return '';
            if (k === 'checked') return false;
            if (k === 'length') return 0;
            if (k === 'children') return [];
            if (k === 'firstChild' || k === 'lastChild') return null;
            if (k === 'querySelectorAll') return () => [];
            if (k === 'forEach') return () => {};
            if (k === Symbol.iterator) return function* () {};
            return el();
        },
        set: () => true,
        apply: () => el()
    });
    const disk = new Map();
    const storage = {
        quotaFull: false,
        getItem: (k) => (disk.has(k) ? disk.get(k) : null),
        setItem(k, v) {
            if (this.quotaFull) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
            disk.set(k, String(v));
        },
        removeItem: (k) => disk.delete(k),
        key: (i) => [...disk.keys()][i],
        get length() { return disk.size; }
    };
    const ctx = {
        console: { log() {}, warn() {}, error() {} }, performance, localStorage: storage, location: {},
        setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame() {}, getComputedStyle: () => el(),
        addEventListener() {}, alert() {}, Image: function () {}, Audio: function () { return el(); },
        navigator: { locks: { request: async (name, o, cb) => cb({ name }) } }
    };
    ctx.window = ctx;
    ctx.document = el();
    vm.createContext(ctx);
    for (const f of readdirSync(new URL('js/', ROOT)).filter((n) => /^(0\d|1[0-8])-.*\.js$/.test(n)).sort()) {
        vm.runInContext(read('js/' + f), ctx, { filename: f });
    }
    return { ctx, disk, storage, run: (code) => vm.runInContext(code, ctx) };
}

const CORE = loadCore();
const TABLES = JSON.parse(CORE.run('JSON.stringify({ DB: { items: DB.items, mobs: DB.mobs }, drops: [MOB_DROPS, DARK_WEAPON_DROPS, DARK_CRYSTAL_DROPS, DRAGON_DROPS, MEM_DROPS] })'));
const ITEMS = TABLES.DB.items;

/** 某王某物的表定掉率（0～1），多張表取最高 */
function tableRate(bossId, itemId) {
    const mobName = TABLES.DB.mobs[HALL.BOSS_CATALOG[bossId].mobId].n;
    const pcts = TABLES.drops.flatMap((t) => t[mobName] || []).filter((e) => e[0] === itemId).map((e) => e[1]);
    return pcts.length ? Math.max(...pcts) / 100 : 0;
}

const hero = (extra) => Object.assign({ cls: 'knight', name: '測試', lv: 60, exp: 0, gold: 0, hp: 100, mhp: 100, mp: 1, mmp: 1, dead: false, eq: {}, inv: [], skills: [] }, extra);
const sigils = (counts, extra) => ({ modBossSigils: Object.assign({ counts, exchanged: {}, migrated: true }, extra) });
const LOCKED = { canWriteNow: () => ({ ok: false, reason: 'not_active_writer' }) };

/** 橋接＋簡易角色；gainItem 只負責進背包，save 結果可指定 */
function rig(player, over = {}) {
    const log = { gains: [], saves: 0, stamps: 0, ui: 0 };
    const bridge = createSaveBridge(Object.assign({
        runtime: null,
        snapshots: null,
        getLivePlayer: () => player,
        gainItem: (id, cnt, silent, blessRate) => {
            log.gains.push({ id, cnt, silent, blessRate });
            const it = { id, cnt, bless: false };
            player.inv.push(it);
            return it;
        },
        checkLevelUp() {},
        saveGame: () => { log.saves++; return true; },
        updateUI: () => { log.ui++; },
        stampOffline: () => { log.stamps++; },
        loadWarehouse: () => ({ items: [] }),
        now: () => 1000
    }, over));
    return { bridge, log, player };
}

// ---- 1. 兌換價目表 ----

test('SIGIL_EXCHANGE_COSTS 與實際六王掉落表完全一致', () => {
    assert.deepEqual(Object.keys(HALL.SIGIL_EXCHANGE_COSTS), [...HALL.BOSS_ORDER]);
    let n24 = 0, n60 = 0;
    const excluded = [];
    for (const bossId of HALL.BOSS_ORDER) {
        const expected = {};
        for (const id of HALL.BOSS_CATALOG[bossId].featuredDrops) {
            const rate = tableRate(bossId, id);
            assert.ok(rate > 0, `${bossId}/${id} 必須在掉落表`);
            if (rate >= 0.01 && rate < 1) { expected[id] = 24; n24++; }
            else if (rate >= 0.001 && rate < 0.01) { expected[id] = 60; n60++; }
            else excluded.push(bossId + '/' + id);
        }
        assert.deepEqual({ ...HALL.SIGIL_EXCHANGE_COSTS[bossId] }, expected, bossId);
    }
    assert.deepEqual([n24, n60], [39, 26]);
    assert.deepEqual(excluded, ['baphomet/bk_elf_flamesoul', 'elder/acc_125', 'elder/item_olin_diary', 'giltas/item_giltas_seal']);
});

test('兌換目錄只列可兌換品項，狀態與報價一致；唯讀查詢不動角色資料', () => {
    const p = hero(Object.assign({ eq: { helm: { id: 'hlm_dk' } }, inv: [{ id: 'amr_dk', cnt: 1 }], skills: ['sk_counter_barrier'] },
        sigils({ dk: 30 }, { exchanged: { dk: ['bot_dk'] } })));
    const before = JSON.stringify(p);
    const cat = HALL.getBossSigilCatalog('dk', ITEMS, p, [{ id: 'glv_dk' }]);
    assert.deepEqual(cat.map((x) => [x.id, x.cost, x.reason]), [
        ['wpn_dk_flameblade', 60, 'insufficient_sigils'],
        ['bk_counter_barrier', 60, 'already_owned'],
        ['hlm_dk', 24, 'already_owned'],
        ['amr_dk', 24, 'already_owned'],
        ['glv_dk', 24, 'already_owned'],
        ['bot_dk', 24, 'already_exchanged']
    ]);
    assert.ok(cat.every((x) => x.canExchange === false && x.name === ITEMS[x.id].n));
    assert.equal(HALL.getBossSigilCatalog('giltas', ITEMS, p, []).some((x) => x.id === 'item_giltas_seal'), false);

    const rich = hero(sigils({ dk: 30 }));
    assert.deepEqual(HALL.quoteExchange('dk', 'hlm_dk', rich, ITEMS, []),
        { ok: true, bossId: 'dk', itemId: 'hlm_dk', name: '死亡騎士頭盔', cost: 24, have: 30, after: 6, reason: 'ok' });
    assert.equal(HALL.quoteExchange('dk', 'hlm_dk', null, ITEMS, []).reason, 'no_player');
    assert.equal(HALL.quoteExchange('giltas', 'item_giltas_seal', rich, ITEMS, []).reason, 'not_exchangeable');
    // 查不到的王不可退回巴風特
    assert.equal(HALL.quoteExchange('nobody', 'amr_baphomet', hero(sigils({ baphomet: 99 })), ITEMS, []).reason, 'not_exchangeable');
    assert.equal(HALL.quoteExchange('dk', 'constructor', rich, ITEMS, []).reason, 'not_exchangeable');

    const st = HALL.getSigilState(p, 'dk');
    st.exchanged.dk.push('x');
    st.counts.dk = 999;
    assert.equal(JSON.stringify(p), before);
    assert.deepEqual([st.count, st.migrated], [30, true]);
    assert.deepEqual(HALL.getSigilState(null).counts, { blackelder: 0, baphomet: 0, dk: 0, elder: 0, kurt: 0, giltas: 0, antaras: 0, fafurion: 0, lindvior: 0, valakas: 0 });
    assert.equal(HALL.getSigilState(hero(sigils({ dk: NaN, kurt: -3, elder: '7' }))).counts.elder, 7);
});

// ---- 2. 印記產量 ----

test('印記產量：體驗 0、真身 1、英雄 2／SSS 3、每條誓約 +1 最高 6', () => {
    const count = (difficulty, gradeRank, oathIds, formalMode = true) =>
        HALL.computeSigilReward({ bossId: 'sanct_giltas', difficulty, gradeRank, formalMode, oathIds });
    assert.deepEqual(count('practice', 'SSS', ALL_OATHS), { bossId: 'giltas', base: 0, oathBonus: 0, count: 0 });
    assert.deepEqual(count('heroic', 'SSS', ALL_OATHS, false), { bossId: 'giltas', base: 0, oathBonus: 0, count: 0 });
    assert.deepEqual(count('authentic', 'SSS', ALL_OATHS), { bossId: 'giltas', base: 1, oathBonus: 0, count: 1 });
    for (const r of ['S', 'A', 'B', null]) assert.equal(count('heroic', r, []).count, 2);
    assert.equal(count('heroic', 'SSS', []).count, 3);
    assert.deepEqual([1, 2, 3].map((n) => count('heroic', 'A', ALL_OATHS.slice(0, n)).count), [3, 4, 5]);
    assert.equal(count('heroic', 'SSS', [...ALL_OATHS, ...ALL_OATHS, 'fake']).count, 6);
});

test('誓約：去重、排序、只限英雄；套用是純函式', () => {
    assert.equal(HALL.OATHS, HALL.OATH_CATALOG);
    assert.deepEqual(HALL.normalizeOathIds(['oath_wrath', 'x', 'oath_frost_flask', 'oath_wrath'], 'heroic'), ['oath_frost_flask', 'oath_wrath']);
    for (const d of ['practice', 'authentic', undefined]) assert.deepEqual(HALL.normalizeOathIds(ALL_OATHS, d), []);
    assert.deepEqual(HALL.normalizeOathIds(null, 'heroic'), []);

    for (const id of HALL.BOSS_ORDER) {
        const base = HALL.resolveBossCombatProfile(id, 'heroic', TABLES.DB.mobs[HALL.BOSS_CATALOG[id].mobId]);
        const frozen = JSON.stringify(base);
        const out = HALL.applyOathsToBossProfile(base, ALL_OATHS);
        assert.equal(JSON.stringify(base), frozen, '不可改到傳入的 profile');
        assert.equal(out.cdMult, 0.585);
        assert.equal(out.oathCastTimeScale, 0.88);
        assert.equal(out.castDmgScale, Number((base.castDmgScale * 1.35).toFixed(4)));
        assert.deepEqual(out.activeOaths, ALL_OATHS);
        // 骰子期望值要真的是 1.35 倍
        const ev = (p) => p.dmg[0] * (p.dmg[1] + 1) / 2 + p.db;
        assert.ok(Math.abs(ev(out) / ev(base) - 1.35) < 0.02, `${id} 普攻期望 ×${(ev(out) / ev(base)).toFixed(3)}`);
        assert.equal(out.hp, base.hp);
    }
    const auth = HALL.resolveBossCombatProfile('dk', 'authentic', TABLES.DB.mobs.dk);
    assert.deepEqual(HALL.applyOathsToBossProfile(auth, ALL_OATHS), Object.assign({}, auth, { activeOaths: [] }));
});

// ---- 3. 誓約實戰 ----

function hall(bossId, oaths, opts = {}) {
    const map = MAPS.createBossHallArena(bossId, 777);
    const engine = COMBAT.createCombatEngine({
        map, iso: ISO, runtime: null, seed: opts.seed || 4242,
        liveSyncMode: opts.live !== false,
        mobDb: TABLES.DB.mobs,
        bossLootOpts: opts.lootOpts,
        playerStats: Object.assign({ cls: 'royal', lv: 75, mhp: 100000, mmp: 9000, dr: 0, mr: 0, meleeDmg: 50, meleeHit: 200, potions: 50, potHealAmount: 200 }, opts.stats)
    });
    engine.setMap(map, 1, { bossId, difficulty: opts.difficulty || 'heroic', formalMode: opts.formal !== false, oaths });
    const boss = engine.state.mobs[0];
    engine.player.u = boss.u;
    engine.player.v = boss.v + (opts.dist || 1.6);
    boss.state = 'ATTACK';
    boss.targetType = 'player';
    boss.attackCd = 1e9;
    boss.castCd = 1e9;
    return { engine, boss, player: engine.player, map };
}

function run(engine, sec, each) {
    const evs = [];
    for (let i = 0; i < Math.round(sec / 0.05); i++) {
        if (each) each();
        engine.advance(50);
        evs.push(...engine.drainEvents());
    }
    return evs;
}

const drink = (engine) => engine.dispatchCommand({ type: 'use_hotbar', skillId: 'item_red_pot' });

test('斷水霜蝕：補血減半、限飲 5 瓶、第 6 瓶拒喝；換場重置、沒立誓不受限', () => {
    const { engine, player, map } = hall('dk', ['oath_frost_flask']);
    assert.deepEqual([engine.getSnapshot().oathPotionLimit, engine.getSnapshot().oathPotionLeft, engine.getSnapshot().oathPermaFrost], [5, 5, true]);
    player.hp = 1000;
    player.potFrostUntil = 1e9; // 又中了一般霜化也只減半一次
    for (let i = 1; i <= 5; i++) {
        const r = drink(engine);
        assert.deepEqual([r.ok, r.heal], [true, 100], `第 ${i} 瓶`);
        assert.equal(engine.getTacticalState().oathPotionLeft, 5 - i);
        if (i < 5) run(engine, 0.6);
    }
    const potions = player.potions;
    assert.deepEqual(drink(engine), { ok: false, reason: 'oath_potion_limit' }, '冷卻中也要直接說明是誓約上限');
    run(engine, 1);
    assert.deepEqual(drink(engine), { ok: false, reason: 'oath_potion_limit' });
    assert.equal(player.potions, potions, '拒喝不可扣藥水');

    // 自動喝水同樣受限
    player.autoPotPct = 90;
    assert.equal(run(engine, 3).some((e) => e.type === 'player_potion_used'), false);

    engine.setMap(map, 1, { bossId: 'dk', difficulty: 'heroic', formalMode: true, oaths: ['oath_frost_flask'] });
    assert.equal(engine.getSnapshot().oathPotionLeft, 5);
    engine.setMap(map, 1, { bossId: 'dk', difficulty: 'heroic', formalMode: true });
    const free = engine.getSnapshot();
    assert.deepEqual([free.oaths, free.oathPotionLimit, free.oathPotionLeft, free.oathPermaFrost], [[], 0, null, false], '沒帶誓約就不沿用上一場');
    player.autoPotPct = 0;
    player.hp = 1000;
    player.skillCds = {};
    assert.equal(drink(engine).heal, 200);
});

test('斷水霜蝕：自動喝水也計入 5 瓶', () => {
    const { engine, player } = hall('dk', ['oath_frost_flask'], { stats: { autoPotPct: 90 } });
    const evs = run(engine, 8, () => { player.hp = 1000; });
    const heals = evs.filter((e) => e.type === 'player_heal');
    assert.equal(evs.filter((e) => e.type === 'player_potion_used').length, 5);
    assert.ok(heals.every((e) => e.amount === 100 && e.frosted === true));
});

test('非英雄難度帶入誓約完全無效', () => {
    for (const difficulty of ['practice', 'authentic']) {
        const { engine, boss } = hall('dk', ALL_OATHS, { difficulty });
        const plain = hall('dk', [], { difficulty }).boss;
        assert.deepEqual(engine.getSnapshot().oaths, []);
        assert.deepEqual([boss.cdMult, boss.dmg, boss.db, boss.castDmgScale], [plain.cdMult, plain.dmg, plain.db, plain.castDmgScale]);
    }
});

/** 收集每一招的詠唱秒數與施放間隔 */
function castTimeline(bossId, oaths, hpPct) {
    const { engine, boss, player } = hall(bossId, oaths);
    boss.castCd = 0;
    const starts = run(engine, 90, () => {
        boss.hp = Math.round(boss.maxHp * hpPct);
        boss.attackCd = 1e9;
        player.hp = player.mhp;
        player.stunUntil = 0;
        player.u = boss.u;
        player.v = boss.v + 1.6;
    }).filter((e) => e.type === 'boss_cast_start' && !e.isAdd);
    const sec = {};
    starts.forEach((e) => { sec[e.skn] = e.duration; });
    return { count: starts.length, sec };
}

test('疾詠壓迫：六王施法更密、每招詠唱 ×0.88 且不低於 1.1 秒', (t) => {
    for (const bossId of HALL.BOSS_ORDER) {
        for (const hpPct of [0.9, 0.4]) {
            const a = castTimeline(bossId, [], hpPct);
            const b = castTimeline(bossId, ['oath_haste_cast'], hpPct);
            t.diagnostic(`${bossId} HP${hpPct * 100}% 90 秒施法 ${a.count} → ${b.count}`);
            assert.ok(b.count > a.count * 1.1, `${bossId} 施法次數 ${a.count} → ${b.count}`);
            for (const skn of Object.keys(a.sec)) {
                if (b.sec[skn] === undefined) continue;
                const want = Math.min(a.sec[skn], Math.max(1.1, a.sec[skn] * 0.88));
                assert.ok(Math.abs(b.sec[skn] - want) < 1e-9, `${bossId}【${skn}】${a.sec[skn]} → ${b.sec[skn]}`);
            }
        }
    }
    const { boss } = hall('dk', ['oath_haste_cast']);
    assert.equal(boss.cdMult, 0.585);
});

test('疾詠壓迫：審判落雷仍保留 0.5 秒定圈逃生時間', () => {
    const { engine, boss, player } = hall('kurt', ['oath_haste_cast'], { dist: 4 });
    boss.hp = Math.round(boss.maxHp * 0.4);
    boss.castCycle = 1;
    boss.castCd = 0;
    let cs = null;
    run(engine, 1, () => { cs = cs || (boss.castState && boss.castState.skn === '審判落雷' ? boss.castState : null); player.hp = player.mhp; });
    assert.ok(cs);
    assert.ok(Math.abs(cs.duration - 2.64) < 1e-9);
    assert.ok(Math.abs(cs.duration - cs.followLockAt - 0.5) < 1e-9);
});

test('狂怒重創：普攻與紅圈實測約 1.35 倍，最大生命保底 16% → 21%', (t) => {
    const taken = (oaths) => {
        const { engine, boss, player } = hall('baphomet', oaths, { stats: { mhp: 1e7 } });
        const hits = run(engine, 400, () => { boss.castCd = 1e9; boss.attackCd = Math.min(boss.attackCd, 1); player.hp = player.mhp; boss.hp = boss.maxHp; })
            .filter((e) => e.type === 'damage_number' && e.target === 'player' && e.dmg > 0);
        return hits.reduce((s, e) => s + e.dmg, 0) / hits.length;
    };
    const basic = taken(['oath_wrath']) / taken([]);
    t.diagnostic(`普攻實測 ×${basic.toFixed(3)}`);
    assert.ok(basic > 1.30 && basic < 1.40, `普攻 ×${basic.toFixed(3)}`);

    const castHit = (oaths, stats) => {
        const { engine, boss, player } = hall('baphomet', oaths, { stats });
        boss.castCd = 0;
        const hit = run(engine, 3, () => { player.u = boss.u; player.v = boss.v + 1.6; }).find((e) => e.type === 'boss_cast_hit');
        return hit.dmg;
    };
    // 血量低時吃原始傷害（同種子同骰），血量高時吃最大生命保底
    const cast = castHit(['oath_wrath'], { mhp: 2000, meleeDmg: 1 }) / castHit([], { mhp: 2000, meleeDmg: 1 });
    t.diagnostic(`紅圈實測 ×${cast.toFixed(3)}`);
    assert.ok(cast > 1.33 && cast < 1.37, `紅圈 ×${cast.toFixed(3)}`);
    assert.equal(castHit([], { mhp: 100000 }), 16000);
    assert.equal(castHit(['oath_wrath'], { mhp: 100000 }), 21000);
});

test('誓約不改變掉寶與祝福：同種子 6 王 × 150 場逐筆相同', () => {
    globalThis.DB = TABLES.DB;
    globalThis.MOB_DROPS = TABLES.drops[0];
    try {
        let drops = 0, blessed = 0;
        for (const bossId of HALL.BOSS_ORDER) {
            for (let seed = 1; seed <= 150; seed++) {
                const kill = (oaths) => {
                    const { engine, boss } = hall(bossId, oaths, { seed, lootOpts: { partyDropMult: 8 } });
                    const r = engine.settleMobKill(boss);
                    return { drops: r.drops, gold: r.gold, exp: r.exp, mult: r.heroicRareMult };
                };
                const plain = kill([]);
                assert.deepEqual(kill(ALL_OATHS), plain, `${bossId} seed ${seed}`);
                drops += plain.drops.length;
                blessed += plain.drops.filter((d) => d.blessed).length;
            }
        }
        assert.ok(drops > 500 && blessed > 0, `樣本要有掉落與祝福（${drops}／${blessed}）`);
    } finally {
        delete globalThis.DB;
        delete globalThis.MOB_DROPS;
    }
});

test('擊殺結算：mob_killed.sigilGrant 與戰報一致；護衛、體驗、非正式不發', () => {
    const kill = (opts, oaths, perf) => {
        const { engine, boss } = hall('dk', oaths, opts);
        engine.drainEvents();
        if (perf === 'SSS') {
            boss.castCd = 0;
            run(engine, 0.2);
            assert.ok(boss.castState);
            engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
            const slot = COMBAT.getInterruptSlotForClass(engine.getHotbarSkills()).slot;
            engine.player.v = boss.v + 1.2;
            assert.ok(engine.dispatchCommand({ type: 'use_hotbar', slot }).ok);
        }
        engine.settleMobKill(boss);
        const evs = engine.drainEvents();
        return { killed: evs.find((e) => e.type === 'mob_killed'), report: evs.find((e) => e.type === 'boss_hall_cleared').report };
    };
    const s = kill({}, ['oath_wrath', 'oath_haste_cast']);
    assert.equal(s.report.grade.rank, 'S');
    assert.deepEqual(s.killed.sigilGrant, { bossId: 'dk', count: 4 });
    assert.deepEqual(s.report.sigilReward, { bossId: 'dk', base: 2, oathBonus: 2, count: 4 });
    assert.deepEqual(s.report.oaths, ['oath_haste_cast', 'oath_wrath']);

    const sss = kill({}, ALL_OATHS, 'SSS');
    assert.equal(sss.report.grade.rank, 'SSS');
    assert.deepEqual(sss.killed.sigilGrant, { bossId: 'dk', count: 6 });

    assert.deepEqual(kill({ difficulty: 'authentic' }, ALL_OATHS).killed.sigilGrant, { bossId: 'dk', count: 1 });
    for (const opts of [{ difficulty: 'practice' }, { formal: false }, { live: false }]) {
        const r = kill(opts, ALL_OATHS);
        assert.equal(r.killed.sigilGrant, null, JSON.stringify(opts));
        assert.equal(r.report.sigilReward.count, 0);
    }

    const { engine, boss } = hall('dk', ALL_OATHS);
    boss.hp = Math.round(boss.maxHp * 0.4);
    run(engine, 0.2);
    const guard = engine.state.mobs.find((m) => m.isSummonAdd);
    engine.drainEvents();
    engine.settleMobKill(guard);
    assert.equal(engine.drainEvents().find((e) => e.type === 'mob_killed').sigilGrant, null);
});

// ---- 4. 擊殺入帳 ----

test('commitKillEvent：同一擊殺只給一次印記，且不等 15 秒立即落盤', async () => {
    const { bridge, log, player } = rig(hero());
    await bridge.enableLiveSync({ skipSnapshot: true });
    const mob = (id, extra) => Object.assign({ killEventId: id, mobName: 'x', exp: 1, gold: 1, drops: [] }, extra);
    bridge.commitKillEvent(mob('warm')); // 吃掉第一次的例行落盤
    const base = log.saves;
    bridge.commitKillEvent(mob('normal'));
    assert.equal(log.saves, base, '一般怪在 15 秒內不落盤');

    const ev = mob('boss1', { boss: true, sigilGrant: { bossId: 'dk', count: 5 } });
    const r = bridge.commitKillEvent(ev);
    assert.deepEqual([r.ok, r.sigilsGranted, r.sigilBossId, r.sigilTotal], [true, 5, 'dk', 5]);
    assert.equal(log.saves, base + 1);
    assert.equal(bridge.commitKillEvent(ev).reason, 'already_committed');
    assert.equal(player.modBossSigils.counts.dk, 5);
    assert.equal(player.modBossSigils.migrated, false, '擊殺入帳不可吃掉舊通關補發資格');
    assert.equal(bridge.commitKillEvent(mob('boss2', { isBoss: true, sigilGrant: { bossId: 'dk', count: 3 } })).sigilTotal, 8);

    const bad = [
        { sigilGrant: { bossId: 'dk', count: 9 } },
        { boss: true, noLoot: true, sigilGrant: { bossId: 'dk', count: 9 } },
        { boss: true, sigilGrant: { bossId: 'dk', count: 0 } },
        { boss: true, sigilGrant: { bossId: 'dk', count: -4 } },
        { boss: true, sigilGrant: { bossId: 'dk', count: NaN } },
        { boss: true, sigilGrant: { bossId: 'nobody', count: 9 } },
        { boss: true, sigilGrant: null }
    ];
    bad.forEach((b, i) => assert.equal(bridge.commitKillEvent(mob('bad' + i, b)).sigilsGranted, 0));
    assert.deepEqual(player.modBossSigils.counts, { dk: 8 });
});

// ---- 5. 兌換 ----

test('兌換成功：扣印記、給 1 件無祝福、記錄已兌換、落盤；不需開啟正式互通', async () => {
    const { bridge, log, player } = rig(hero(sigils({ dk: 30, kurt: 5 })));
    assert.equal(bridge.getStats().liveSyncEnabled, false);
    const p = bridge.exchangeSigil('dk', 'hlm_dk');
    assert.equal(typeof p.then, 'function', '一律非同步，呼叫端要 await');
    const r = await p;
    assert.deepEqual([r.ok, r.bossId, r.itemId, r.cost, r.remainingSigils], [true, 'dk', 'hlm_dk', 24, 6]);
    assert.deepEqual(log.gains, [{ id: 'hlm_dk', cnt: 1, silent: false, blessRate: 0 }]);
    assert.deepEqual(player.modBossSigils, { counts: { dk: 6, kurt: 5 }, exchanged: { dk: ['hlm_dk'] }, migrated: true });
    assert.deepEqual([log.saves, log.stamps, log.ui], [1, 1, 1]);

    assert.equal((await bridge.exchangeSigil('dk', 'hlm_dk')).reason, 'already_owned');
    player.inv = [];
    player.modBossSigils.counts.dk = 99;
    assert.equal((await bridge.exchangeSigil('dk', 'hlm_dk')).reason, 'already_exchanged', '賣掉後也不能再換');
    assert.equal(log.gains.length, 1);
});

test('兌換防呆：已持有、不足、不可兌換、沙盒、唯讀、死亡、無角色、倉庫讀不到、連點全拒且零變動', async () => {
    const rich = (extra) => hero(Object.assign(sigils({ dk: 99, giltas: 999 }), extra));
    const cases = [
        ['裝備中', rich({ eq: { helm: { id: 'hlm_dk' } } }), {}, 'dk', 'hlm_dk', undefined, 'already_owned'],
        ['背包', rich({ inv: [{ id: 'hlm_dk', cnt: 1 }] }), {}, 'dk', 'hlm_dk', undefined, 'already_owned'],
        ['倉庫（自動讀取）', rich(), { loadWarehouse: () => ({ items: [{ id: 'hlm_dk' }] }) }, 'dk', 'hlm_dk', undefined, 'already_owned'],
        ['倉庫（傳入）', rich(), {}, 'dk', 'hlm_dk', { warehouseItems: [{ id: 'hlm_dk' }] }, 'already_owned'],
        ['已學技能', rich({ skills: ['sk_counter_barrier'] }), {}, 'dk', 'bk_counter_barrier', undefined, 'already_owned'],
        ['印記不足', hero(sigils({ dk: 23, kurt: 999 })), {}, 'dk', 'hlm_dk', undefined, 'insufficient_sigils'],
        ['必掉品', rich(), {}, 'giltas', 'item_giltas_seal', undefined, 'not_exchangeable'],
        ['別王的品項', rich(), {}, 'dk', 'hlm_kurt', undefined, 'not_exchangeable'],
        ['沙盒', rich(), { sandboxRules: { isActive: () => true } }, 'dk', 'hlm_dk', undefined, 'sandbox_active'],
        ['唯讀分頁', rich(), { runtime: LOCKED }, 'dk', 'hlm_dk', undefined, 'not_active_writer'],
        ['死亡', rich({ dead: true }), {}, 'dk', 'hlm_dk', undefined, 'live_player_dead'],
        ['沒有角色', rich({ cls: null }), {}, 'dk', 'hlm_dk', undefined, 'no_loaded_character'],
        ['倉庫讀取失敗', rich(), { loadWarehouse: () => { throw new Error('x'); } }, 'dk', 'hlm_dk', undefined, 'warehouse_unreadable']
    ];
    for (const [label, player, over, bossId, itemId, opts, reason] of cases) {
        // 名稱查詢需要 DB（sk_ 對照），其餘情況也一併帶上
        globalThis.DB = TABLES.DB;
        try {
            const { bridge, log } = rig(player, over);
            const before = JSON.stringify(player);
            const r = await bridge.exchangeSigil(bossId, itemId, opts);
            assert.deepEqual([r.ok, r.reason], [false, reason], label);
            assert.equal(JSON.stringify(player), before, label);
            assert.deepEqual([log.gains.length, log.saves], [0, 0], label);
        } finally {
            delete globalThis.DB;
        }
    }

    const dbl = rig(rich());
    const [a, b] = await Promise.all([dbl.bridge.exchangeSigil('dk', 'hlm_dk'), dbl.bridge.exchangeSigil('dk', 'amr_dk')]);
    assert.deepEqual([a.ok, b.ok, b.reason], [true, false, 'exchange_in_progress']);
    assert.equal(dbl.player.modBossSigils.counts.dk, 75);
});

test('兌換回滾：gainItem 失敗／拋錯、saveGame 失敗、交易提交失敗，印記與物品都還原', async () => {
    const fails = {
        gain_false: [{ gainItem: () => null }, 'gain_item_failed'],
        gain_throw: [{ gainItem: () => { throw new Error('x'); } }, 'gain_item_failed'],
        save_false: [{ saveGame: () => false }, 'save_failed'],
        save_throw: [{ saveGame: () => { throw new Error('x'); } }, 'save_failed'],
        tx_commit: [{ runItemTransaction: async (l, act) => { act(); return false; } }, 'save_failed'],
        tx_no_lock: [{ runItemTransaction: async () => false }, 'transaction_failed']
    };
    for (const [label, [over, reason]] of Object.entries(fails)) {
        const player = hero(Object.assign(sigils({ dk: 30 }, { exchanged: { dk: ['bot_dk'] } }), { inv: [{ id: 'potion_heal', cnt: 3 }] }));
        const before = JSON.stringify(player);
        const { bridge } = rig(player, over);
        const r = await bridge.exchangeSigil('dk', 'hlm_dk');
        assert.deepEqual([r.ok, r.reason], [false, reason], label);
        assert.equal(JSON.stringify(player), before, label);
    }

    // 等交易鎖期間換了角色：不可扣到新角色
    let cur = hero(sigils({ dk: 30 }));
    const other = hero(sigils({ dk: 30 }));
    const { bridge } = rig(cur, { getLivePlayer: () => cur, runItemTransaction: async (l, act) => { cur = other; return act(); } });
    assert.equal((await bridge.exchangeSigil('dk', 'hlm_dk')).ok, false);
    assert.equal(other.modBossSigils.counts.dk, 30);
});

/** 讓橋接直接呼叫 vm 內真正的原版函式 */
function realRig() {
    const { ctx, disk, storage, run } = CORE;
    storage.quotaFull = false;
    disk.clear();
    run(`player = freshPlayerState(); player.cls = 'knight'; player.name = '實測'; player.enSeed = 'es-test';
        currentSlot = 1; _uiConfigReady = false; player.inv = []; player.modBossSigils = { counts: { dk: 60 }, exchanged: {}, migrated: true };`);
    assert.equal(run('saveGame()'), true);
    const bridge = createSaveBridge({
        runtime: null, snapshots: null,
        getLivePlayer: () => run('player'),
        gainItem: (id, cnt, silent, bless) => ctx.gainItem(id, cnt, silent, false, false, false, null, bless),
        saveGame: () => run('saveGame()'),
        updateUI() {}, stampOffline() {},
        loadWarehouse: () => run('loadWarehouse()'),
        runItemTransaction: (l, act) => ctx.runItemTransaction(l, act)
    });
    const saved = () => JSON.parse(run(`_saveUnwrap(_lzGet('lineage_idle_save_1')).payload`)).p;
    return { bridge, storage, saved, live: () => JSON.parse(run('JSON.stringify(player)')) };
}

test('兌換走真正的原版物品交易：磁碟與記憶體一致、無祝福；空間不足整筆還原', async () => {
    const { bridge, storage, saved, live } = realRig();
    const r = await bridge.exchangeSigil('dk', 'hlm_dk');
    assert.equal(r.ok, true, r.reason);
    for (const p of [live(), saved()]) {
        assert.deepEqual(p.modBossSigils, { counts: { dk: 36 }, exchanged: { dk: ['hlm_dk'] }, migrated: true });
        assert.deepEqual(p.inv.map((i) => [i.id, i.cnt, i.bless]), [['hlm_dk', 1, false]]);
    }

    const before = [live(), saved()];
    storage.quotaFull = true;
    const f = await bridge.exchangeSigil('dk', 'amr_dk');
    storage.quotaFull = false;
    assert.deepEqual([f.ok, f.reason], [false, 'save_failed']);
    assert.deepEqual([live(), saved()], before);

    const ok2 = await bridge.exchangeSigil('dk', 'amr_dk');
    assert.deepEqual([ok2.ok, ok2.remainingSigils], [true, 12], '排除空間問題後仍可兌換');
    assert.equal((await bridge.exchangeSigil('dk', 'glv_dk')).reason, 'insufficient_sigils');
});

// ---- 6. 舊玩家補發 ----

test('舊英雄通關一次性補發：每場 2 枚、重複呼叫不重發、失敗可重試', () => {
    const mem = new Map();
    const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
    storage.setItem(HALL.LEDGER_STORAGE_KEY, JSON.stringify({ version: 2, bosses: { dk: { heroicClears: 7 }, kurt: { heroicClears: 1 }, elder: { formalClears: 9 } }, history: [] }));
    const ledger = HALL.createBossHallLedger(storage);
    const ledgerBefore = JSON.stringify([...mem]);

    let saveOk = false;
    const { bridge, log, player } = rig(hero(), { saveGame: () => { log.saves++; return saveOk; } });
    assert.equal(bridge.backfillLegacySigils(ledger).reason, 'save_failed');
    assert.equal('modBossSigils' in player, false, '存檔失敗不可留下已補發標記');
    saveOk = true;
    assert.deepEqual(bridge.backfillLegacySigils(ledger), { ok: true, total: 16, grants: { dk: 14, kurt: 2 }, alreadyMigrated: false });
    assert.deepEqual(player.modBossSigils, { counts: { dk: 14, kurt: 2 }, exchanged: {}, migrated: true });
    const saves = log.saves;
    assert.deepEqual(bridge.backfillLegacySigils(ledger), { ok: true, total: 0, grants: {}, alreadyMigrated: true });
    assert.equal(log.saves, saves);
    assert.equal(player.modBossSigils.counts.dk, 14);
    assert.equal(JSON.stringify([...mem]), ledgerBefore, '帳本只讀');

    // 已先拿到印記但尚未補發：累加而非覆蓋；也接受直接傳帳本狀態
    const early = rig(hero({ modBossSigils: { counts: { dk: 3 }, exchanged: {}, migrated: false } }));
    assert.equal(early.bridge.backfillLegacySigils(ledger.getState()).total, 16);
    assert.equal(early.player.modBossSigils.counts.dk, 17);

    // 沒有通關紀錄也要標記，之後的英雄通關才不會被當成舊紀錄重複補發
    const fresh = rig(hero());
    assert.equal(fresh.bridge.backfillLegacySigils(HALL.createBossHallLedger(null)).total, 0);
    assert.deepEqual([fresh.player.modBossSigils.migrated, fresh.log.saves], [true, 1]);

    for (const [over, p, reason, led] of [
        [{ sandboxRules: { isActive: () => true } }, hero(), 'sandbox_active', ledger],
        [{ runtime: LOCKED }, hero(), 'not_active_writer', ledger],
        [{}, hero({ cls: null }), 'no_loaded_character', ledger],
        [{}, hero(), 'no_ledger', null]
    ]) {
        const g = rig(p, over);
        assert.equal(g.bridge.backfillLegacySigils(led).reason, reason);
        assert.equal('modBossSigils' in p, false);
    }
});

// ---- 7. 真實存檔 ----

test('七份真實存檔：印記經原版讀檔、存檔與 SIG1 匯出匯入後完整保留', (t) => {
    const files = Array.from({ length: 7 }, (_, i) => `.testdata/fable5_save_${i + 1}_slot${i + 1}.json`).filter((f) => existsSync(new URL(f, ROOT)));
    if (!files.length) return t.skip('未安裝本機私有存檔');
    const { ctx, disk, run } = CORE;
    const mark = { counts: { blackelder: 1, baphomet: 2, dk: 3, elder: 4, kurt: 5, giltas: 60 }, exchanged: { dk: ['hlm_dk'], giltas: ['bk_meteor'] }, migrated: true };
    for (const f of files) {
        const src = ctx._saveUnwrap(read(f));
        assert.ok(src.signed && src.ok, f);
        const data = JSON.parse(src.payload);
        data.p.modBossSigils = mark;

        // SIG1 匯出 → 匯入
        ctx._validatePortableSave(JSON.parse(JSON.stringify(data)));
        const back = ctx._saveUnwrap(ctx._saveWrapPortable(JSON.stringify(data)));
        assert.ok(back.signed && back.ok, f);
        assert.deepEqual(JSON.parse(back.payload), data, f);

        // 原版讀檔 → 存檔
        disk.clear();
        disk.set('lineage_idle_save_1', ctx._saveWrap(back.payload));
        run('currentSlot = 1; player = freshPlayerState(); loadGame();');
        assert.equal(run('player.cls'), data.p.cls, f);
        assert.equal(run('_uiConfigReady = false; saveGame()'), true, f);
        const again = JSON.parse(run(`_saveUnwrap(_lzGet('lineage_idle_save_1')).payload`)).p;
        assert.deepEqual(again.modBossSigils, mark, f);
        assert.deepEqual([again.name, again.lv, again.gold], [data.p.name, data.p.lv, data.p.gold], f);
    }
    t.diagnostic(`實測 ${files.length} 份存檔`);
});

test('三支模組維持零 Emoji', () => {
    for (const f of ['rpg/rpg-boss-hall.js', 'rpg/rpg-combat.js', 'rpg/rpg-save-bridge.js']) {
        assert.equal(/\p{Extended_Pictographic}/u.test(read(f)), false, f);
    }
});
