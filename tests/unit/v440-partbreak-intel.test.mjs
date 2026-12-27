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
const G = COMBAT.GILTAS_MECHANICS;
const K = COMBAT.KURT_MECHANICS;

/** 載入真正的原版核心（js/00～18），擊殺、存檔與讀檔都走遊戲實際會跑的程式 */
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
    const ctx = {
        console: { log() {}, warn() {}, error() {} }, performance, location: {},
        localStorage: {
            getItem: (k) => (disk.has(k) ? disk.get(k) : null),
            setItem: (k, v) => { disk.set(k, String(v)); },
            removeItem: (k) => disk.delete(k),
            key: (i) => [...disk.keys()][i],
            get length() { return disk.size; }
        },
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
    return { ctx, disk, run: (code) => vm.runInContext(code, ctx) };
}

const CORE = loadCore();
const MOBS = JSON.parse(CORE.run('JSON.stringify(DB.mobs)'));

function hall(bossId, opts = {}) {
    const map = MAPS.createBossHallArena(bossId, 777);
    const engine = COMBAT.createCombatEngine({
        map, iso: ISO, runtime: null, seed: opts.seed || 4242,
        liveSyncMode: opts.live !== false,
        mobDb: MOBS,
        playerStats: Object.assign({ cls: 'royal', lv: 75, mhp: 1e6, mmp: 9000, dr: 0, mr: 0, meleeDmg: 1, meleeHit: 200, potions: 50 }, opts.stats)
    });
    if (opts.companions) engine.setCompanions(opts.companions);
    engine.setMap(map, 1, { bossId, difficulty: opts.difficulty || 'heroic', formalMode: opts.formal !== false, oaths: opts.oaths || [] });
    const boss = engine.state.mobs[0];
    engine.player.u = boss.u;
    engine.player.v = boss.v + (opts.dist || 1.6);
    engine.state.autoAttack = false;
    boss.state = 'ATTACK';
    boss.targetType = 'player';
    boss.attackCd = 1e9; // 預設關掉普攻與施法，只看指定機制
    boss.castCd = 1e9;
    return { engine, boss, player: engine.player };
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

const ofType = (evs, type) => evs.filter((e) => e.type === type);
const openStagger = (engine, boss, sec = 3) => { boss.staggerUntil = engine.state.simTimeSec + sec; };

/** 開破綻把部位打爆，再關掉破綻並補滿血，之後只看削弱效果 */
function breakPart({ engine, boss }) {
    openStagger(engine, boss);
    engine.damageMob(boss, boss.partBreak.maxHp);
    const evs = ofType(engine.drainEvents(), 'boss_part_broken');
    assert.equal(evs.length, 1);
    boss.staggerUntil = 0;
    boss.hp = boss.maxHp;
    return evs[0];
}

/** 指定循環位置放下一招，回傳開始詠唱事件與這次詠唱完的所有事件 */
function castOnce({ engine, boss, player }, { cycle = 0, hpPct = 1, sec = 5 } = {}) {
    boss.hp = Math.round(boss.maxHp * hpPct);
    boss.castCycle = cycle;
    boss.castCd = 0;
    boss.summonedAdds = true;
    boss.massCancelReadyAt = 1e9;
    player.hp = player.mhp;
    const evs = run(engine, sec, () => { if (boss.castState) boss.castCd = 1e9; });
    return { start: evs.find((e) => e.type === 'boss_cast_start' && !e.isAdd), evs };
}

/** 同種子比較完好與破壞：兩邊唯一的差別是部位狀態 */
function pair(bossId, opts, measure) {
    const whole = hall(bossId, opts);
    const broken = hall(bossId, opts);
    broken.boss.partBreak.broken = true;
    return [measure(whole), measure(broken)];
}

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}：${a} 應約為 ${b}`);

// ---- 1. 部位規格與累積規則 ----

test('六王部位規格凍結值；野外頭目與召喚物沒有部位', () => {
    const expected = {
        blackelder: ['staff_thunder', '雷鳴法杖', '擊碎雷鳴法杖', '雷霆風暴減為 2 波、大招傷害 -15%'],
        baphomet: ['demon_horns', '惡魔雙角', '折斷惡魔雙角', '地裂與震裂半徑 -25%、大招傷害 -15%'],
        dk: ['flame_greatsword', '烈焰重劍', '斬斷烈焰重劍', '熾焰地裂斬半徑 -28%、普攻傷害 -15%'],
        elder: ['mana_scepter', '魔力權杖', '擊碎魔力權杖', '雷電能量蓄力 +0.8s、大招傷害 -15%'],
        kurt: ['iron_greatshield', '黑鐵巨盾', '擊碎黑鐵巨盾', '停止盾擊暈眩、架勢反彈減半'],
        giltas: ['abyss_scepter', '異界魔杖', '破壞異界魔杖', '血壁反傷減半（40%→20%）、持續縮短至 4.5s'],
        antaras: ['earth_armor', '地龍岩甲', '震碎地龍岩甲', '大地怒吼外環縮減（8.4→6.8 格）、全體大招傷害降 15%'],
        fafurion: ['water_core', '水龍冰心', '擊碎水龍冰心', '寒冰噴吐扇角縮窄（84°→54°）、全體大招傷害降 15%'],
        lindvior: ['wind_wing', '風龍雷翼', '撕裂風龍雷翼', '閃電風暴縮減為 3 區、全體大招傷害降 15%'],
        valakas: ['dragon_scale', '炎龍逆鱗', '擊碎炎龍逆鱗', '火焰噴吐扇角縮窄（86°→56°）、全體大招傷害降 15%']
    };
    assert.deepEqual(Object.keys(expected), [...HALL.BOSS_ORDER]);
    for (const [bossId, [id, name, actionLabel, effectDesc]] of Object.entries(expected)) {
        const part = HALL.BOSS_CATALOG[bossId].breakablePart;
        assert.deepEqual(part, { id, name, actionLabel, effectDesc, thresholdRatio: 0.08 });
        assert.ok(Object.isFrozen(part));
        for (const difficulty of ['practice', 'authentic', 'heroic']) {
            const { engine, boss } = hall(bossId, { difficulty });
            const maxHp = Math.max(220, Math.round(boss.maxHp * 0.08));
            assert.deepEqual(boss.partBreak, { id, name, actionLabel, effectDesc, maxHp, dmg: 0, broken: false });
            const view = { mobUid: boss.uid, bossId, id, name, actionLabel, effectDesc, dmg: 0, maxHp, pct: 0, broken: false };
            assert.deepEqual(engine.getSnapshot().bossPartBreak, view);
            assert.deepEqual(engine.getTacticalState().bossPartBreak, view);
        }
    }

    const field = COMBAT.createCombatEngine({ map: MAPS.createTalkingIslandOutskirts(1), iso: ISO, runtime: null, seed: 1, mobDb: MOBS });
    field.spawnMobs();
    assert.ok(field.state.mobs.every((m) => m.partBreak === null));
    assert.equal(field.getSnapshot().bossPartBreak, null);

    const { engine, boss } = hall('dk');
    boss.hp = Math.round(boss.maxHp * 0.4);
    run(engine, 0.2);
    const adds = engine.state.mobs.filter((m) => m.isSummonAdd);
    assert.ok(adds.length > 0 && adds.every((m) => m.partBreak === null));
});

test('門檻跟著傭兵放大後的英雄血池', () => {
    const merc = (i) => ({ uid: 'm' + i, kind: 'merc', name: '傭兵' + i, cls: 'knight', lv: 70, mhp: 3000, mmp: 100 });
    const { boss } = hall('baphomet', { companions: [0, 1, 2].map(merc) });
    assert.equal(boss.maxHp, Math.round(30000 * 1.66));
    assert.equal(boss.partBreak.maxHp, Math.round(boss.maxHp * 0.08));
});

test('非破綻期間絕不累積；破綻期間以實際扣血累積，打滿觸發一次', () => {
    for (const bossId of HALL.BOSS_ORDER) {
        const { engine, boss } = hall(bossId);
        const pb = boss.partBreak;
        engine.damageMob(boss, Math.round(pb.maxHp * 1.2));
        assert.equal(pb.dmg, 0, bossId + ' 沒有破綻');
        boss.staggerUntil = engine.state.simTimeSec;
        engine.damageMob(boss, 100);
        assert.equal(pb.dmg, 0, bossId + ' 破綻剛好結束');

        openStagger(engine, boss, 1);
        const hp = boss.hp;
        engine.damageMob(boss, 100);
        assert.equal(hp - boss.hp, 150);
        assert.equal(pb.dmg, 150, bossId + ' 累積的是破綻加成後的實際傷害');
        engine.damageMob(boss, 0, { hit: false });
        assert.equal(pb.dmg, 150);
        assert.equal(engine.getSnapshot().bossPartBreak.pct, Math.floor(150 / pb.maxHp * 100));
        assert.equal(ofType(engine.drainEvents(), 'boss_part_broken').length, 0);

        engine.damageMob(boss, pb.maxHp);
        engine.damageMob(boss, pb.maxHp);
        const evs = ofType(engine.drainEvents(), 'boss_part_broken');
        assert.equal(evs.length, 1, bossId + ' 只觸發一次');
        const { simTimeSec, ...ev } = evs[0];
        assert.deepEqual(ev, {
            type: 'boss_part_broken', mobUid: boss.uid, mobName: boss.name, bossId, partId: pb.id, partName: pb.name,
            actionLabel: pb.actionLabel, effectDesc: pb.effectDesc, u: boss.u, v: boss.v, bonusSigil: 1
        });
        assert.deepEqual([pb.dmg, pb.broken, engine.getSnapshot().bossPartBreak.pct], [pb.maxHp, true, 100]);
        near(boss.staggerUntil - engine.state.simTimeSec, 1.5, 1e-9, bossId + ' 破壞後至少 1.5 秒破綻');
    }
    // 剩餘破綻比 1.5 秒長時不可被縮短
    const h = hall('dk');
    openStagger(h.engine, h.boss, 3);
    h.engine.damageMob(h.boss, h.boss.partBreak.maxHp);
    near(h.boss.staggerUntil - h.engine.state.simTimeSec, 3, 1e-9, '原破綻時間保留');
});

test('真的用斷招技開破綻，王族以普攻打到部位破壞', () => {
    const { engine, boss, player } = hall('dk', { dist: 1.2, stats: { meleeDmg: 900 } });
    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
    boss.castCd = 0;
    run(engine, 0.2);
    assert.ok(boss.castState);
    const slot = COMBAT.getInterruptSlotForClass(engine.getHotbarSkills()).slot;
    player.v = boss.v + 1.2;
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot }).ok, true);
    assert.ok(boss.staggerUntil > engine.state.simTimeSec);
    engine.state.autoAttack = true;
    boss.castCd = 1e9;
    const evs = run(engine, 2.9);
    assert.equal(ofType(evs, 'boss_part_broken').length, 1);
});

test('脫戰補滿血重新開打時，部位一併復原', () => {
    const { engine, boss } = hall('dk');
    breakPart({ engine, boss });
    boss.state = 'LEASH';
    run(engine, 1);
    assert.equal(boss.hp, boss.maxHp);
    assert.deepEqual([boss.partBreak.dmg, boss.partBreak.broken], [0, false]);
});

// ---- 2. 六王削弱逐王驗證 ----

test('吉爾塔斯：進行中的血壁立即減半；新血壁反傷 20%、持續 4.5 秒', () => {
    const h = hall('giltas', { dist: 3.3 });
    const { engine, boss, player } = h;
    const wall = () => castOnce(h, { cycle: G.cycle.indexOf('reflect_wall'), sec: 2 }).evs.find((e) => e.type === 'boss_reflect_wall_start');
    const reflected = () => {
        player.hp = player.mhp;
        boss.reflectWall.kind = 'melee';
        engine.damageMob(boss, 1000, { melee: true });
        return ofType(engine.drainEvents(), 'boss_reflect_wall_hit')[0].dmg;
    };
    assert.equal(wall().duration, 6.5);
    assert.deepEqual([boss.reflectWall.ratio, reflected()], [0.4, 400]);
    breakPart(h);
    assert.deepEqual([boss.reflectWall.ratio, reflected()], [0.2, 200], '破壞當下已展開的血壁');

    boss.reflectWall = null;
    boss.reflectWallReadyAt = 0;
    assert.equal(wall().duration, 4.5);
    assert.deepEqual([boss.reflectWall.ratio, boss.reflectWall.duration, reflected()], [0.2, 4.5, 200]);
    const left = engine.getSnapshot().bossReflectWall.remainingSec;
    assert.equal(ofType(run(engine, left - 0.1), 'boss_reflect_wall_end').length, 0);
    assert.equal(ofType(run(engine, 0.2), 'boss_reflect_wall_end').length, 1);
});

test('克特：碎盾後同一輪改為不暈眩的重擊，架勢反彈 25% → 12.5%', () => {
    const [a, b] = pair('kurt', {}, (h) => {
        const { start, evs } = castOnce(h, { cycle: 0, sec: 2 });
        h.boss.guardUntil = h.engine.state.simTimeSec + 3;
        h.engine.damageMob(h.boss, 1000, { melee: true });
        return {
            skn: start.skn, radius: start.radius,
            hit: ofType(evs, 'boss_cast_hit').length, stunned: ofType(evs, 'party_stunned').length,
            reflect: ofType(h.engine.drainEvents(), 'boss_stance_reflect')[0].dmg
        };
    });
    assert.deepEqual(a, { skn: '盾擊', radius: K.bashRadius, hit: 1, stunned: 1, reflect: 250 });
    assert.deepEqual(b, { skn: '重擊', radius: K.bashRadius, hit: 1, stunned: 0, reflect: 125 });

    // 盾擊詠唱到一半被碎盾：打得中，但不再暈
    const h = hall('kurt');
    h.boss.castCycle = 0;
    h.boss.castCd = 0;
    run(h.engine, 0.2);
    assert.equal(h.boss.castState.skn, '盾擊');
    breakPart(h);
    const evs = run(h.engine, 1.2);
    assert.deepEqual([ofType(evs, 'boss_cast_hit').length, ofType(evs, 'party_stunned').length], [1, 0]);

    // 審判落雷的麻痺不屬於盾，照舊
    const j = hall('kurt');
    j.boss.partBreak.broken = true;
    const judged = castOnce(j, { cycle: 1, hpPct: 0.4, sec: 4 });
    assert.equal(judged.start.skn, '審判落雷');
    assert.equal(ofType(judged.evs, 'party_stunned').length, 1);
});

test('死亡騎士：熾焰地裂斬半徑 ×0.72、普攻 ×0.85，吸血鬼之吻不變', () => {
    const [a, b] = pair('dk', {}, (h) => ({
        quake: castOnce(h, { cycle: 0 }).start.radius,
        kiss: castOnce(h, { cycle: 1 }).start.radius,
        atk: ofType(run(h.engine, 60, () => { h.boss.attackCd = Math.min(h.boss.attackCd, 0.6); h.boss.castCd = 1e9; h.player.hp = h.player.mhp; }), 'mob_attack').filter((e) => e.hit).map((e) => e.dmg)
    }));
    assert.deepEqual([a.quake, a.kiss, b.kiss], [3, 2.2, 2.2]);
    near(b.quake, 2.16, 1e-9, '熾焰地裂斬半徑');
    assert.ok(a.atk.length > 20 && a.atk.length === b.atk.length, `普攻樣本 ${a.atk.length}／${b.atk.length}`);
    a.atk.forEach((dmg, i) => assert.equal(b.atk[i], Math.round(dmg * 0.85)));
});

/** 完整紅圈命中傷害；真身看原始傷害，英雄高血量看最大生命保底 */
function castDamage(bossId, opts, castOpts) {
    return pair(bossId, opts, (h) => ofType(castOnce(h, castOpts).evs, 'boss_cast_hit')[0].dmg);
}

test('巴風特：地裂與震裂半徑 ×0.75、大招傷害 ×0.85', () => {
    for (const [hpPct, skn, radius] of [[1, '地裂術', 2.4], [0.4, '震裂術', 3.4]]) {
        const [a, b] = pair('baphomet', {}, (h) => castOnce(h, { hpPct }).start);
        assert.deepEqual([a.skn, b.skn, a.radius], [skn, skn, radius]);
        near(b.radius, radius * 0.75, 1e-9, skn + '半徑');
        assert.equal(b.zones[0].radius, b.radius);
    }
    const [a, b] = castDamage('baphomet', { difficulty: 'authentic' });
    near(b / a, 0.85, 0.01, '真身大招');
    assert.deepEqual(castDamage('baphomet', {}), [160000, 136000], '英雄的最大生命保底也要一起降，否則高血量角色感受不到');
});

test('黑長者：雷霆風暴 3 波 → 2 波、大招傷害 ×0.85', () => {
    const waves = (h) => ofType(castOnce(h, { hpPct: 0.4, sec: 12 }).evs, 'boss_cast_start').filter((e) => e.skn === '雷霆風暴').length;
    assert.deepEqual(pair('blackelder', {}, waves), [3, 2]);
    const [a, b] = castDamage('blackelder', { difficulty: 'authentic' });
    near(b / a, 0.85, 0.01, '真身大招');
    assert.deepEqual(castDamage('blackelder', {}), [160000, 136000]);

    // 風暴進行中才破壞：不論打到第幾波，總數都是 2
    for (const breakAt of [1, 2]) {
        const h = hall('blackelder');
        h.seen = 0;
        run(h.engine, 12, () => {
            if (h.seen === 0) { h.boss.hp = Math.round(h.boss.maxHp * 0.4); h.boss.castCycle = 0; h.boss.castCd = 0; h.boss.massCancelReadyAt = 1e9; }
            if (h.boss.castState && h.boss.castState !== h.last) { h.last = h.boss.castState; h.seen += 1; h.boss.castCd = 1e9; }
            if (h.seen === breakAt && !h.boss.partBreak.broken) { breakPart(h); h.boss.hp = Math.round(h.boss.maxHp * 0.4); }
            h.player.hp = h.player.mhp;
        });
        assert.equal(h.seen, 2, `第 ${breakAt} 波時破壞`);
    }
});

test('長老：雷電能量蓄力 +0.8 秒（疾詠誓約下也是整整 0.8）、大招傷害 ×0.85', () => {
    for (const [difficulty, oaths, sec] of [['heroic', [], 2], ['authentic', [], 2.4], ['heroic', ['oath_haste_cast'], 1.76]]) {
        const [a, b] = pair('elder', { difficulty, oaths }, (h) => castOnce(h, { cycle: 2 }).start);
        assert.deepEqual([a.skn, b.skn], ['雷電能量', '雷電能量']);
        near(a.duration, sec, 1e-9, '原蓄力');
        near(b.duration, sec + 0.8, 1e-9, '破壞後蓄力');
    }
    const [n1, n2] = pair('elder', {}, (h) => castOnce(h, { cycle: 0 }).start.duration);
    assert.equal(n1, n2, '極道落雷不變慢');
    const [a, b] = castDamage('elder', { difficulty: 'authentic' });
    near(b / a, 0.85, 0.02, '真身大招');
    assert.deepEqual(castDamage('elder', {}), [160000, 136000]);
});

// ---- 3. 印記加成 ----

test('computeSigilReward：破壞 +1 只給正式的真身／英雄，沒破壞時維持原形狀', () => {
    const r = (o) => HALL.computeSigilReward(Object.assign({ bossId: 'sanct_giltas', formalMode: true, difficulty: 'heroic', gradeRank: 'SSS', oathIds: [...HALL.OATH_ORDER], partBroken: true }, o));
    assert.deepEqual(r(), { bossId: 'giltas', base: 3, oathBonus: 3, partBreakBonus: 1, count: 7 });
    assert.deepEqual(r({ difficulty: 'authentic' }), { bossId: 'giltas', base: 1, oathBonus: 0, partBreakBonus: 1, count: 2 });
    for (const o of [{ difficulty: 'practice' }, { formalMode: false }]) {
        const x = r(o);
        assert.deepEqual([x.partBreakBonus, x.count], [0, 0]);
    }
    for (const partBroken of [false, undefined]) {
        const x = r({ partBroken });
        assert.deepEqual([x.partBreakBonus, x.count], [0, 6]);
    }
});

test('擊殺結算：mob_killed 與戰報印記一致，戰報帶部位明細', () => {
    const kill = (bossId, opts, broke) => {
        const h = hall(bossId, opts);
        const bonus = broke ? breakPart(h).bonusSigil : null;
        h.engine.settleMobKill(h.boss);
        const evs = h.engine.drainEvents();
        assert.equal(h.engine.getSnapshot().bossPartBreak, null, '王倒下後不再顯示部位');
        return { bonus, boss: h.boss, killed: evs.find((e) => e.type === 'mob_killed'), report: evs.find((e) => e.type === 'boss_hall_cleared').report };
    };
    for (const bossId of HALL.BOSS_ORDER) {
        const base = kill(bossId, { oaths: ['oath_wrath'] }, false);
        const r = kill(bossId, { oaths: ['oath_wrath'] }, true);
        assert.equal(r.report.sigilReward.count, base.report.sigilReward.count + 1, bossId);
        assert.deepEqual([r.bonus, r.report.sigilReward.partBreakBonus, base.report.sigilReward.partBreakBonus], [1, 1, 0]);
        for (const x of [base, r]) assert.deepEqual(x.killed.sigilGrant, { bossId, count: x.report.sigilReward.count });
        const { id, name, actionLabel, effectDesc, maxHp } = r.boss.partBreak;
        assert.deepEqual(r.report.partBreak, { broken: true, partId: id, partName: name, actionLabel, effectDesc, dmg: maxHp, maxHp });
        assert.deepEqual([base.report.partBreak.broken, base.report.partBreak.dmg], [false, 0]);
    }
    assert.equal(kill('dk', { difficulty: 'authentic' }, true).killed.sigilGrant.count, 2);
    for (const opts of [{ difficulty: 'practice' }, { formal: false }, { live: false }]) {
        const r = kill('dk', opts, true);
        assert.deepEqual([r.bonus, r.killed.sigilGrant, r.report.sigilReward.count, r.report.partBreak.broken], [0, null, 0, true], JSON.stringify(opts));
    }
});

test('最後一擊同時打爆部位：先破壞再擊殺，加成算得到', () => {
    const { engine, boss } = hall('dk');
    openStagger(engine, boss);
    boss.partBreak.dmg = boss.partBreak.maxHp - 10;
    boss.hp = 50;
    engine.damageMob(boss, 9999);
    const evs = engine.drainEvents();
    const types = evs.map((e) => e.type);
    assert.ok(types.indexOf('boss_part_broken') >= 0 && types.indexOf('boss_part_broken') < types.indexOf('mob_killed'));
    assert.equal(evs.find((e) => e.type === 'boss_hall_cleared').report.sigilReward.partBreakBonus, 1);

    // 溢傷不算進部位
    const h = hall('dk');
    openStagger(h.engine, h.boss);
    h.boss.hp = 50;
    h.engine.damageMob(h.boss, 99999);
    assert.deepEqual([h.boss.partBreak.dmg, h.boss.partBreak.broken], [50, false]);
});

// ---- 4. 王蹤情報：比對 ----

test('matchIdleBossId：掃過原版全部怪物，只有六王本尊命中', () => {
    const hits = Object.entries(MOBS).map(([key, m]) => [key, HALL.matchIdleBossId(m)]).filter(([, id]) => id);
    assert.deepEqual(Object.fromEntries(hits), { blackelder: 'blackelder', baphomet: 'baphomet', dk: 'dk', elder: 'elder', kurt: 'kurt', sanct_giltas: 'giltas', antaras: 'antaras', fafurion: 'fafurion', lindvior: 'lindvior', valakas: 'valakas' });
    for (const id of ['blackelder', 'baphomet', 'dk', 'elder', 'kurt']) assert.equal(HALL.matchIdleBossId({ id }), id);
    assert.equal(HALL.matchIdleBossId({ id: 'sanct_giltas' }), 'giltas');
    for (const n of ['象牙塔黑長者', '炎魔的巴風特', '死亡的司祭(巴風特)', '火焰之影親衛隊(巴風特)', '長老幻影', '長老隨從', '海克特', '', undefined]) {
        assert.equal(HALL.matchIdleBossId({ n }), null, String(n));
    }
    assert.equal(HALL.matchIdleBossId(null), null);
});

// ---- 5. 王蹤情報：發放與扣除 ----

const hero = (extra) => Object.assign({ cls: 'knight', name: '測試', lv: 60, dead: false }, extra);
const WRITER = { canWriteNow: () => ({ ok: true, reason: '' }), getStatus: () => ({ isWriter: true, epochCurrent: true }) };
const LOCKED = { canWriteNow: () => ({ ok: false, reason: 'not_active_writer' }) };
const SANDBOX = { isActive: () => true };
const NONE = { blackelder: 0, baphomet: 0, dk: 0, elder: 0, kurt: 0, giltas: 0, antaras: 0, fafurion: 0, lindvior: 0, valakas: 0 };

test('getBossIntelState 唯讀且耐髒資料', () => {
    assert.deepEqual(HALL.getBossIntelState(null), { counts: NONE, has: undefined, total: 0 });
    const p = hero({ modBossIntel: { dk: 1, kurt: 9, elder: -1, giltas: 'x', nobody: 1 } });
    const before = JSON.stringify(p);
    const st = HALL.getBossIntelState(p, 'dk');
    assert.deepEqual(st, { counts: { ...NONE, dk: 1, kurt: 1 }, has: true, total: 2 });
    st.counts.dk = 5;
    assert.equal(JSON.stringify(p), before);
    assert.equal(HALL.getBossIntelState(p, 'elder').has, false);
    assert.equal(HALL.getBossIntelState(p, 'nobody').has, false);
    for (const bad of ['x', 3, [], null]) assert.equal(HALL.getBossIntelState(hero({ modBossIntel: bad })).total, 0);
});

test('grantIdleBossIntel：每王上限 1 份；非頭目的長老主動落盤', () => {
    const p = hero();
    const log = [];
    let saves = 0;
    const opts = { logSys: (s) => log.push(s), saveGame: () => { saves++; return true; }, runtime: WRITER };
    assert.deepEqual(HALL.grantIdleBossIntel(p, MOBS.dk, opts), { ok: true, granted: true, bossId: 'dk', displayName: '死亡騎士王' });
    assert.equal(saves, 0, '頭目由核心下一行存檔');
    assert.deepEqual(log, ['<span class="font-bold" style="color:#7dd3fc">【王蹤情報】已掌握《死亡騎士王》行蹤，下次討伐殿堂可免費跳過冷卻 1 次！</span>']);
    assert.deepEqual(HALL.grantIdleBossIntel(p, MOBS.dk, opts), { ok: true, granted: false, bossId: 'dk', reason: 'already_full' });
    assert.equal(!!MOBS.elder.boss, false);
    assert.equal(HALL.grantIdleBossIntel(p, MOBS.elder, opts).granted, true);
    assert.equal(saves, 1);
    HALL.grantIdleBossIntel(p, MOBS.elder, opts);
    assert.deepEqual([saves, log.length], [1, 2], '已滿就不再提示、不再存檔');
    assert.equal(HALL.grantIdleBossIntel(p, MOBS.sanct_giltas, opts).bossId, 'giltas');
    assert.deepEqual(p.modBossIntel, { dk: 1, elder: 1, giltas: 1 });
    assert.deepEqual(HALL.grantIdleBossIntel(p, { n: '長老隨從' }, opts), { ok: true, granted: false, reason: 'not_target_boss' });
});

test('grantIdleBossIntel：離線補跑、沙盒、唯讀、陣亡、無角色一律不發且零變動', () => {
    const cases = [
        [hero(), { isOfflineSim: true }, 'offline_skipped'],
        [hero(), { sandboxRules: SANDBOX }, 'sandbox_active'],
        [hero(), { runtime: LOCKED }, 'not_active_writer'],
        [hero({ dead: true }), {}, 'no_player'],
        [hero({ cls: null }), {}, 'no_player'],
        [null, {}, 'no_player']
    ];
    for (const [p, over, reason] of cases) {
        const before = JSON.stringify(p);
        const boom = () => assert.fail('不可提示或存檔');
        assert.deepEqual(HALL.grantIdleBossIntel(p, MOBS.elder, Object.assign({ logSys: boom, saveGame: boom }, over)), { ok: false, granted: false, reason });
        assert.equal(JSON.stringify(p), before);
    }
    globalThis.window = { __afkKillTally: {} };
    try {
        assert.equal(HALL.grantIdleBossIntel(hero(), MOBS.dk).reason, 'offline_skipped');
        assert.equal(HALL.grantIdleBossIntel(hero(), MOBS.dk, { isOfflineSim: false }).granted, true);
        globalThis.window.__afkKillTally = null;
        assert.equal(HALL.grantIdleBossIntel(hero(), MOBS.dk).granted, true);
    } finally {
        delete globalThis.window;
    }
});

function resetCore() {
    const { ctx, disk, run: exec } = CORE;
    disk.clear();
    ctx.MOD_BOSS_HALL = HALL;
    ctx.__afkKillTally = null;
    exec(`player = freshPlayerState(); player.cls = 'knight'; player.name = '實測'; player.enSeed = 'es-test';
        currentSlot = 1; _uiConfigReady = false; player.inv = []; state.inTick = true; mapState.current = 'zone_01'; mapState.mobs = [null, null, null, null, null];`);
    assert.equal(exec('saveGame()'), true);
    const kill = (key) => exec(`mapState.mobs[0] = { ...DB.mobs[${JSON.stringify(key)}], curHp: 0, uid: 'u' + Math.random(), st: newMobStatus(), _magCd: {} }; killMob(0);`);
    const saved = () => JSON.parse(exec(`_saveUnwrap(_lzGet('lineage_idle_save_1')).payload`)).p.modBossIntel;
    const live = () => JSON.parse(exec('JSON.stringify(player.modBossIntel || null)'));
    return { ctx, exec, kill, saved, live };
}

test('原版 killMob 實跑：線上擊殺六王即入帳並寫進存檔；離線、變體、模組缺席都不發', () => {
    const { ctx, kill, saved, live } = resetCore();
    ctx.__afkKillTally = {};
    kill('dk');
    kill('elder');
    assert.equal(live(), null, '離線補跑不發');
    ctx.__afkKillTally = null;

    kill('elder');
    assert.deepEqual([live(), saved()], [{ elder: 1 }, { elder: 1 }], '長老不是頭目，仍要落盤');
    for (const key of ['blackelder', 'baphomet', 'dk', 'kurt', 'sanct_giltas', 'dk']) kill(key);
    const all = { elder: 1, blackelder: 1, baphomet: 1, dk: 1, kurt: 1, giltas: 1 };
    assert.deepEqual([live(), saved()], [all, all]);

    const fresh = resetCore();
    for (const [key, m] of Object.entries(MOBS)) {
        if (/(黑長者|巴風特|長老)/.test(m.n) && !HALL.matchIdleBossId(m)) fresh.kill(key);
    }
    assert.equal(fresh.live(), null);
    ctx.MOD_BOSS_HALL = undefined;
    fresh.kill('dk');
    assert.equal(fresh.live(), null);
    ctx.MOD_BOSS_HALL = { grantIdleBossIntel() { throw new Error('x'); } };
    fresh.kill('dk');
    assert.equal(fresh.exec('mapState.mobs[0]._dead'), true, '情報模組出錯不可影響擊殺結算');
});

function rig(player, over = {}) {
    const log = { saves: 0, stamps: 0, ui: 0 };
    const bridge = createSaveBridge(Object.assign({
        runtime: null, snapshots: null, getLivePlayer: () => player,
        saveGame: () => { log.saves++; return true; },
        updateUI: () => { log.ui++; }, stampOffline: () => { log.stamps++; }
    }, over));
    return { bridge, log };
}

test('consumeBossIntel：扣為 0 並立即落盤，不需開啟正式互通', () => {
    const p = hero({ modBossIntel: { dk: 1, kurt: 1, giltas: 1 } });
    const { bridge, log } = rig(p, { runtime: WRITER });
    assert.equal(bridge.getStats().liveSyncEnabled, false);
    assert.deepEqual(bridge.consumeBossIntel('dk'), { ok: true, bossId: 'dk', remaining: 0 });
    assert.deepEqual([p.modBossIntel, log], [{ dk: 0, kurt: 1, giltas: 1 }, { saves: 1, stamps: 1, ui: 1 }]);
    assert.deepEqual(bridge.consumeBossIntel('dk'), { ok: false, reason: 'no_boss_intel' });
    assert.deepEqual(bridge.consumeBossIntel('sanct_giltas'), { ok: true, bossId: 'giltas', remaining: 0 });
    assert.equal(HALL.grantIdleBossIntel(p, MOBS.dk, {}).granted, true, '用掉後可再取得');
});

test('consumeBossIntel：拒扣與存檔失敗回滾', () => {
    const has = (extra) => hero(Object.assign({ modBossIntel: { baphomet: 1 } }, extra));
    const stale = { canWriteNow: () => ({ ok: false, reason: 'stale_tab_reload' }) };
    const cases = [
        ['沒有情報', hero(), {}, 'baphomet', 'no_boss_intel'],
        ['別王的情報', has(), {}, 'dk', 'no_boss_intel'],
        ['查無此王不可扣到巴風特', has(), {}, 'nobody', 'no_boss_intel'],
        ['沙盒', has(), { sandboxRules: SANDBOX }, 'baphomet', 'sandbox_active'],
        ['唯讀分頁', has(), { runtime: LOCKED }, 'baphomet', 'not_active_writer'],
        ['陳舊分頁', has(), { runtime: stale }, 'baphomet', 'stale_tab_reload'],
        ['沒有角色', has({ cls: null }), {}, 'baphomet', 'no_loaded_character'],
        ['陣亡', has({ dead: true }), {}, 'baphomet', 'live_player_dead'],
        ['存檔失敗', has(), { saveGame: () => false }, 'baphomet', 'save_failed'],
        ['存檔拋錯', has(), { saveGame: () => { throw new Error('x'); } }, 'baphomet', 'save_failed']
    ];
    for (const [label, p, over, bossId, reason] of cases) {
        const before = JSON.stringify(p);
        const { bridge, log } = rig(p, over);
        assert.deepEqual(bridge.consumeBossIntel(bossId), { ok: false, reason }, label);
        assert.equal(JSON.stringify(p), before, label);
        assert.equal(log.saves, 0, label);
    }
});

// ---- 6. 真實存檔 ----

test('真實存檔：王蹤情報經原版讀檔、存檔與 SIG1 匯出匯入後完整保留', (t) => {
    const files = Array.from({ length: 7 }, (_, i) => `.testdata/fable5_save_${i + 1}_slot${i + 1}.json`).filter((f) => existsSync(new URL(f, ROOT)));
    if (!files.length) return t.skip('未安裝本機私有存檔');
    const { ctx, disk, run: exec } = CORE;
    const mark = { blackelder: 1, baphomet: 0, dk: 1, elder: 1, kurt: 0, giltas: 1 };
    for (const f of files) {
        const src = ctx._saveUnwrap(read(f));
        assert.ok(src.signed && src.ok, f);
        const data = JSON.parse(src.payload);
        data.p.modBossIntel = mark;
        ctx._validatePortableSave(JSON.parse(JSON.stringify(data)));
        const back = ctx._saveUnwrap(ctx._saveWrapPortable(JSON.stringify(data)));
        assert.ok(back.signed && back.ok, f);
        assert.deepEqual(JSON.parse(back.payload), data, f);

        disk.clear();
        disk.set('lineage_idle_save_1', ctx._saveWrap(back.payload));
        exec('currentSlot = 1; player = freshPlayerState(); loadGame();');
        assert.equal(exec('player.cls'), data.p.cls, f);
        assert.equal(exec('_uiConfigReady = false; saveGame()'), true, f);
        const again = JSON.parse(exec(`_saveUnwrap(_lzGet('lineage_idle_save_1')).payload`)).p;
        assert.deepEqual(again.modBossIntel, mark, f);
        assert.deepEqual([again.name, again.lv, again.gold], [data.p.name, data.p.lv, data.p.gold], f);
    }
    t.diagnostic(`實測 ${files.length} 份存檔`);
});

test('三支模組維持零 Emoji', () => {
    for (const f of ['rpg/rpg-boss-hall.js', 'rpg/rpg-combat.js', 'rpg/rpg-save-bridge.js']) {
        assert.equal(/\p{Extended_Pictographic}/u.test(read(f)), false, f);
    }
});
