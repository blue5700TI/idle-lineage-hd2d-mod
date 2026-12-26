import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readRpgSceneBundleSource } from './_rpg-scene-source.mjs';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const BOSS_HALL = require('../../rpg/rpg-boss-hall.js');
const COMBAT = require('../../rpg/rpg-combat.js');

// ---- 共用工具 ----

/** 於沙盒載入原版 DB 與 MOB_DROPS（真實資料，不用手抄假表） */
const ORIGINAL = (() => {
    const ctx = { console: { log() {}, warn() {}, error() {} }, setTimeout() {}, setInterval() {} };
    ctx.window = ctx;
    ctx.document = { getElementById: () => null, querySelector: () => null, addEventListener() {} };
    ctx.localStorage = { getItem: () => null, setItem() {} };
    vm.createContext(ctx);
    for (const f of ['js/00-data.js', 'js/01-drops-config.js']) vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f });
    return JSON.parse(vm.runInContext('JSON.stringify({ DB: { items: DB.items, mobs: DB.mobs }, MOB_DROPS })', ctx));
})();

function withOriginalLoot(fn, overrides) {
    globalThis.DB = ORIGINAL.DB;
    globalThis.MOB_DROPS = Object.assign({}, ORIGINAL.MOB_DROPS, overrides || {});
    try { return fn(); } finally { delete globalThis.DB; delete globalThis.MOB_DROPS; }
}

function hallEngine(bossId, difficulty, opts = {}) {
    const engine = COMBAT.createCombatEngine({
        map: MAPS.createBossHallArena(bossId, 4100),
        iso: ISO,
        runtime: null,
        seed: opts.seed || 4101,
        autoCombat: !!opts.autoCombat,
        bossHallConfig: { bossId, difficulty, formalMode: false },
        bossLootOpts: opts.bossLootOpts,
        playerStats: Object.assign({ cls: 'royal', lv: 60, mhp: 50000, mmp: 9000, meleeDmg: 50, meleeHit: 200, wpnDmgS: 20, wpnDmgL: 20 }, opts.stats)
    });
    if (opts.companions) engine.setCompanions(opts.companions);
    engine.spawnMobs();
    const boss = engine.state.mobs[0];
    engine.player.u = boss.u;
    engine.player.v = boss.v + (opts.dist || 1.4);
    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
    return { engine, boss };
}

const startCast = (engine, boss) => {
    boss.castState = { skn: '測試大招', castU: boss.u, castV: boss.v, radius: 6, zones: [{ u: boss.u, v: boss.v, radius: 6 }], colorKind: 'fire', elapsed: 0, duration: 1.35 };
};

/** 讓王對玩家腳下放一次紅圈並回傳命中事件 */
function takeOneCast(engine, boss) {
    startCast(engine, boss);
    boss.castState.elapsed = 1.34;
    engine.drainEvents();
    engine.advance(50);
    const evs = engine.drainEvents();
    return { evs, hit: evs.find((e) => e.type === 'boss_cast_hit') };
}

const avg = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const useSkill = (engine, slot) => {
    engine.player.skillCds = {};
    engine.player.mp = engine.player.mmp;
    return engine.dispatchCommand({ type: 'use_hotbar', slot });
};

// ---- 1. 操作手感 ----

test('v4.1 走位保留鎖定；自動戰鬥只暫停 0.55 秒，放手後續追原目標', () => {
    const { engine, boss } = hallEngine('baphomet', 'practice', { autoCombat: true });
    const res = engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 1 });
    assert.equal(res.autoCombatDisabled, false);
    assert.equal(engine.state.autoCombat, true);
    assert.equal(engine.state.targetMobUid, boss.uid);
    assert.ok(Math.abs(engine.player.manualMovePauseUntil - (engine.state.simTimeSec + 0.55)) < 1e-9);

    const dist = () => Math.hypot(engine.player.u - boss.u, engine.player.v - boss.v);
    boss.stunUntil = 999; // 王不動，單看玩家走位
    for (let i = 0; i < 20; i++) engine.advance(50);
    const away = dist();
    assert.ok(away > 3.5, '按住 1 秒應持續走開，不被鎖定目標拉回：' + away);
    assert.equal(engine.state.targetMobUid, boss.uid);

    engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });
    for (let i = 0; i < 9; i++) engine.advance(50); // 0.45 秒：仍在暫停
    assert.ok(Math.abs(dist() - away) < 1e-6, '放手後 0.55 秒內不追擊');
    engine.drainEvents();
    for (let i = 0; i < 40; i++) engine.advance(50);
    assert.ok(dist() <= engine.player.attackRange + 0.05, '暫停結束後自動走回射程');
    assert.ok(engine.drainEvents().some((e) => e.type === 'player_attack' && e.mobUid === boss.uid), '自動續打原目標');
});

test('v4.1 點地走位：近身也走得開且走完整段；cancelAuto 仍會關閉自動戰鬥', () => {
    const { engine, boss } = hallEngine('baphomet', 'practice', { autoCombat: true });
    boss.stunUntil = 999;
    const goal = { u: engine.player.u, v: engine.player.v + 4 };
    const mv = engine.dispatchCommand({ type: 'move_tile', u: Math.floor(goal.u), v: Math.floor(goal.v), exactU: goal.u, exactV: goal.v });
    assert.equal(mv.pathResult.found, true);
    assert.equal(engine.state.autoCombat, true);
    assert.equal(engine.state.targetMobUid, boss.uid);
    let closest = Infinity;
    for (let i = 0; i < 25; i++) {
        engine.advance(50);
        closest = Math.min(closest, Math.hypot(engine.player.u - goal.u, engine.player.v - goal.v));
    }
    assert.ok(closest < 0.15, '應走到點擊處，而不是被射程判定中斷：' + closest);

    const off = engine.dispatchCommand({ type: 'move_tile', u: Math.floor(goal.u), v: Math.floor(goal.v), cancelAuto: true });
    assert.equal(off.autoCombatDisabled, true);
    assert.equal(engine.state.autoCombat, false);
    assert.equal(engine.state.targetMobUid, boss.uid, '鎖定仍保留');
    const u0 = engine.player.u, v0 = engine.player.v;
    for (let i = 0; i < 60; i++) engine.advance(50);
    assert.ok(Math.hypot(engine.player.u - boss.u, engine.player.v - boss.v) > engine.player.attackRange, '純手操走開後不自己跑回去');
    assert.ok(Math.hypot(engine.player.u - u0, engine.player.v - v0) < 1.5);
    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
    for (let i = 0; i < 40; i++) engine.advance(50);
    assert.ok(Math.hypot(engine.player.u - boss.u, engine.player.v - boss.v) <= engine.player.attackRange + 0.05, '重新點王就會再接敵');

    engine.dispatchCommand({ type: 'use_hotbar', slot: 10 });
    assert.equal(engine.state.autoCombat, true, '熱鍵開關照常');
    engine.dispatchCommand({ type: 'use_hotbar', slot: 10 });
    assert.equal(engine.state.autoCombat, false);
});

// ---- 2. 職業大招與法術 ----

test('v4.1 高攻速騎士／王族大招勝過 1 秒平砍，並真的吃武器強化倍率', () => {
    for (const cls of ['knight', 'royal']) {
        const itv = 0.3;
        const mk = (extra) => hallEngine('baphomet', 'practice', { stats: Object.assign({ cls, attackIntervalSec: itv, meleeDmg: 60 }, extra) });
        const { engine, boss } = mk();
        const skill = [], basic = [];
        for (let i = 0; i < 300; i++) {
            boss.hp = boss.maxHp; boss.castState = null;
            skill.push(useSkill(engine, 6).dmg);
            const r = COMBAT.computePhysicalHit(Math.random, engine.player, boss);
            basic.push(r.dmg);
        }
        const oneSecBasic = avg(basic) / itv;
        assert.ok(avg(skill) > oneSecBasic * 1.1, `${cls} 大招 ${avg(skill).toFixed(0)} 應大於 1 秒平砍 ${oneSecBasic.toFixed(0)}`);

        const strong = mk({ wpnEnMult: 2 });
        const skill2 = [];
        for (let i = 0; i < 300; i++) { strong.boss.hp = strong.boss.maxHp; skill2.push(useSkill(strong.engine, 6).dmg); }
        assert.ok(avg(skill2) > avg(skill) * 1.7, '武器強化倍率要反映在大招上');
    }
});

test('v4.1 龍騎屠宰者真的打 3 段，每段各自跳傷害', () => {
    const { engine, boss } = hallEngine('baphomet', 'practice', { stats: { cls: 'dragon' } });
    engine.drainEvents();
    const hp0 = boss.hp;
    const res = useSkill(engine, 6);
    assert.equal(res.hits, 3);
    const evs = engine.drainEvents();
    assert.equal(evs.find((e) => e.type === 'skill_cast').hits, 3);
    const nums = evs.filter((e) => e.type === 'damage_number' && e.skillId === 'sk_dragon_slaughter');
    assert.deepEqual(nums.map((e) => e.hitIndex), [0, 1, 2]);
    assert.ok(nums.every((e) => e.hits === 3 && e.dmg > 0));
    assert.equal(hp0 - boss.hp, nums.reduce((s, e) => s + e.dmg, 0));
});

test('v4.1 法師玩家法術吃魔攻、魔爆與目標魔防', () => {
    const run = (stats, mr) => {
        const { engine, boss } = hallEngine('baphomet', 'practice', { stats: Object.assign({ cls: 'mage', int: 25 }, stats) });
        boss.mr = mr;
        const list = [];
        for (let i = 0; i < 300; i++) { boss.hp = boss.maxHp; list.push(useSkill(engine, 2).dmg); }
        return avg(list);
    };
    const base = run({}, 0);
    assert.ok(run({ magicDmg: 20 }, 0) > base * 1.5, '魔攻');
    const ratio = run({}, 100) / base;
    assert.ok(ratio > 0.4 && ratio < 0.6, 'MR 100 應約減半：' + ratio);
    const critRatio = run({ magicCrit: 100, magicCritDmg: 100 }, 0) / base;
    assert.ok(critRatio > 1.8 && critRatio < 2.2, '魔爆 100%／+100% 應約 2 倍：' + critRatio);

    // 範圍法術同樣吃魔攻
    const aoe = (magicDmg) => {
        const { engine, boss } = hallEngine('baphomet', 'practice', { stats: { cls: 'mage', int: 25, magicDmg } });
        const list = [];
        for (let i = 0; i < 200; i++) { const h = boss.hp = boss.maxHp; useSkill(engine, 3); list.push(h - boss.hp); }
        return avg(list);
    };
    assert.ok(aoe(20) > aoe(0) * 1.5);
});

test('v4.1 克特架勢反彈近戰大招；弓箭手的大招不反彈', () => {
    const run = (stats, dist) => {
        const { engine, boss } = hallEngine('kurt', 'authentic', { stats, dist });
        boss.guardUntil = engine.state.simTimeSec + 3;
        engine.drainEvents();
        const hp0 = engine.player.hp;
        assert.equal(useSkill(engine, 6).ok, true);
        return { reflects: engine.drainEvents().filter((e) => e.type === 'boss_stance_reflect').length, lost: hp0 - engine.player.hp };
    };
    const knight = run({ cls: 'knight' });
    assert.equal(knight.reflects, 1);
    assert.ok(knight.lost > 0);
    assert.equal(run({ cls: 'dragon' }).reflects, 3, '三段技每段都會被反彈');
    assert.equal(run({ cls: 'royal', isRanged: true }).reflects, 0);
});

// ---- 3. 斷招與破綻 ----

test('v4.1 五王 × 各職業斷招技：詠唱中才斷得掉，破綻 3 秒全隊 1.5 倍', () => {
    const slots = { royal: 6, knight: 6, elf: 6, mage: 3, dark: 6, dragon: 6, warrior: 6, illusion: 2 };
    for (const [cls, slot] of Object.entries(slots)) {
        for (const bossId of cls === 'royal' ? BOSS_HALL.BOSS_ORDER : ['baphomet']) {
            const tag = cls + '/' + bossId;
            const { engine, boss } = hallEngine(bossId, 'authentic', { stats: { cls, meleeDmg: 5 } });
            boss.hp = boss.maxHp = 1e6;
            if (boss.partBreak) boss.partBreak.maxHp = 1e9;

            // 沒在詠唱：照樣造成傷害，但不白暈
            assert.equal(boss.castState, null);
            const idle = useSkill(engine, slot);
            assert.equal(idle.ok, true, tag);
            assert.equal(idle.interrupted, false, tag);
            assert.equal(boss.stunUntil, 0, tag + ' 非詠唱期間不可白暈王');
            assert.equal(boss.staggerUntil, 0, tag);
            assert.ok(boss.hp < boss.maxHp, tag + ' 仍造成技能傷害');

            startCast(engine, boss);
            engine.drainEvents();
            assert.equal(useSkill(engine, slot).interrupted, true, tag);
            const ev = engine.drainEvents().find((e) => e.type === 'boss_cast_interrupted');
            assert.equal(ev.staggerSec, 3, tag);
            assert.equal(ev.staggerMult, 1.5, tag);
            assert.equal(boss.castState, null);
            assert.ok(boss.stunUntil > engine.state.simTimeSec);
            assert.ok(Math.abs(engine.getSnapshot().mobs[0].staggerLeftSec - 3) < 1e-6, tag);
            assert.equal(engine.getSnapshot().combatPerf.interrupts, 1);

            // 破綻對隊友同樣生效，時間到就恢復
            let h = boss.hp;
            engine.damageMob(boss, 100, { sourceUid: 'ally' });
            assert.equal(h - boss.hp, 150, tag);
            for (let i = 0; i < 61; i++) engine.advance(50);
            assert.equal(engine.getSnapshot().mobs[0].staggerLeftSec, 0);
            boss.guardUntil = 0;
            h = boss.hp;
            engine.damageMob(boss, 100, { sourceUid: 'ally' });
            assert.equal(h - boss.hp, 100, tag);
        }
        const intr = COMBAT.getInterruptSlotForClass(COMBAT.buildHotbarForClass(cls, ''));
        assert.equal(intr && intr.slot, slot, cls + ' 斷招提示鍵位');
    }
});

test('v4.1 一般小怪維持原行為：騎士衝暈仍可暈，妖精三重矢不會變成無條件控場', () => {
    for (const [cls, stunned] of [['knight', true], ['elf', false]]) {
        const engine = COMBAT.createCombatEngine({ map: MAPS.createTalkingIslandOutskirts(1), iso: ISO, runtime: null, seed: 5, playerStats: { cls, lv: 40, mmp: 200, meleeDmg: 1 } });
        engine.spawnMobs(4);
        const mob = engine.state.mobs[0];
        mob.hp = mob.maxHp = 1e5;
        engine.player.u = mob.u - 1; engine.player.v = mob.v;
        engine.dispatchCommand({ type: 'select_mob', mobUid: mob.uid });
        assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 6 }).ok, true);
        assert.equal(mob.stunUntil > 0, stunned, cls);
    }
});

// ---- 4. 紅圈 ----

test('v4.1 紅圈讀 DB 招式傷害、DR 全額扣減；未傳 castBaseDmg 時依 mobId 兜底', () => {
    const sample = (stats, tweak) => {
        const { engine, boss } = hallEngine('baphomet', 'authentic', { stats: Object.assign({ mr: 1e-9, dr: 1e-9 }, stats) });
        if (tweak) tweak(boss);
        const list = [];
        for (let i = 0; i < 200; i++) {
            engine.player.hp = engine.player.mhp;
            list.push(takeOneCast(engine, boss).hit.dmg);
        }
        return list;
    };
    const plain = sample({});
    assert.ok(Math.min(...plain) >= Math.floor(461 * 0.85) - 1 && Math.max(...plain) <= Math.ceil(461 * 1.15), `${Math.min(...plain)}~${Math.max(...plain)}`);
    const withDr = sample({ dr: 60 }); // 同種子 → 逐發只差 DR
    assert.ok(plain.every((d, i) => Math.abs(d - withDr[i] - 60) <= 1), 'DR 60 應全額扣 60');
    const fallback = sample({}, (b) => { b.castBaseDmg = 0; });
    assert.deepEqual(fallback, plain, '兜底值與殿堂規格一致');

    // 體驗版維持低傷害區間
    const { engine, boss } = hallEngine('baphomet', 'practice', { stats: { mr: 1e-9, dr: 1e-9 } });
    assert.ok(takeOneCast(engine, boss).hit.dmg <= 58);
});

test('v4.1 英雄紅圈 16% 最大生命保底＋8 秒藥水霜化（補血減半）', () => {
    // 高 DR 高 MR 的滿裝角色也至少吃 16%
    const { engine, boss } = hallEngine('baphomet', 'heroic', { stats: { mhp: 10000, dr: 9999, mr: 900, potHealAmount: 1000 } });
    const { evs, hit } = takeOneCast(engine, boss);
    assert.equal(hit.dmg, 1600);
    const st = evs.find((e) => e.type === 'player_status_applied');
    assert.equal(st.status, 'pot_frost');
    assert.equal(st.durSec, 8);
    assert.ok(Math.abs(engine.getSnapshot().player.potFrostLeftSec - 8) < 1e-6);
    assert.equal(engine.getSnapshot().combatPerf.castHitsTaken, 1);

    boss.stunUntil = 999;
    engine.player.hp = 5000;
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', skillId: 'item_red_pot' }).heal, 500);
    // 自動喝水同樣減半
    engine.player.autoPotPct = 90;
    engine.player.skillCds = {};
    engine.drainEvents();
    engine.advance(50);
    assert.equal(engine.drainEvents().find((e) => e.type === 'player_heal').amount, 500);
    engine.player.autoPotPct = 0;

    for (let i = 0; i < 162; i++) engine.advance(50);
    assert.equal(engine.getSnapshot().player.potFrostLeftSec, 0);
    engine.player.hp = 5000;
    engine.player.skillCds = {};
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', skillId: 'item_red_pot' }).heal, 1000);

    // 原版真身：沒有保底也沒有霜化
    const auth = hallEngine('baphomet', 'authentic', { stats: { mhp: 10000, dr: 9999, mr: 900 } });
    const r = takeOneCast(auth.engine, auth.boss);
    assert.ok(r.hit.dmg < 100);
    assert.equal(r.evs.some((e) => e.type === 'player_status_applied'), false);
});

// ---- 5. 掉寶 ----

function collect(engine, boss, kills, prep) {
    const all = [];
    for (let i = 0; i < kills; i++) {
        if (prep) prep(i);
        const r = engine.settleMobKill(boss, 'loot:' + i);
        all.push(r);
        if (i % 200 === 0) engine.drainEvents();
    }
    engine.drainEvents();
    return all;
}

test('v4.1 完整 MOB_DROPS 全數開放：死騎第 30／31 項不再被截斷，每一項都掉得出來', () => withOriginalLoot(() => {
    const names = ORIGINAL.MOB_DROPS['死亡騎士'].map((e) => e[0]);
    assert.equal(names[30], 'wpn_dk_flameblade');
    assert.equal(names[31], 'bk_counter_barrier');
    const { engine, boss } = hallEngine('dk', 'authentic', { bossLootOpts: { partyDropMult: 1 } });
    const res = collect(engine, boss, 6000);
    const cnt = {};
    res.forEach((r) => r.drops.forEach((d) => { cnt[d.id] = (cnt[d.id] || 0) + 1; }));
    assert.ok(cnt.wpn_dk_flameblade > 0 && cnt.bk_counter_barrier > 0);
    for (const [id, pct] of ORIGINAL.MOB_DROPS['死亡騎士']) if (pct >= 0.5) assert.ok(cnt[id] > 0, id + ' 應掉得出來');
    const scroll = cnt.scroll_armor / 6000;
    assert.ok(scroll > 0.18 && scroll < 0.22, '原版 20% 掉率不變：' + scroll);
    const sample = {};
    res.forEach((r) => r.drops.forEach((d) => { if (!d.blessed) sample[d.id] = d.rarity; }));
    assert.equal(sample.wpn_dk_flameblade, 'legendary');
    assert.equal(sample.acc_128, 'epic');       // 0.5%
    assert.equal(sample.wpn_katana, 'rare');    // 5%
    assert.equal(sample.scroll_armor, 'uncommon');
}));

test('v4.1 同行倍率：正式殿堂依存活人數、練習為 1、可由 bossLootOpts 指定並封頂 8；遺物倍率', () => withOriginalLoot(() => {
    const comps = [1, 2, 3].map((i) => ({ uid: 'c' + i, kind: 'merc', name: '傭兵' + i, attackKind: 'melee', hp: 500, mhp: 500 }));
    const rate = (difficulty, bossLootOpts, companions, id = 'probe') => {
        const { engine, boss } = hallEngine('dk', difficulty, { bossLootOpts, companions });
        return collect(engine, boss, 3000).filter((r) => r.drops.some((d) => d.id === id && !d.isHeroicBonus)).length / 3000;
    };
    const near = (v, want, msg) => assert.ok(Math.abs(v - want) < want * 0.15, `${msg}：${v} vs ${want}`);
    const down = comps.map((c, i) => (i === 0 ? Object.assign({}, c, { downed: true }) : c));
    near(rate('authentic', undefined, comps, 'scroll_weapon'), 0.4, '3 名存活同伴 → ×4');
    near(rate('authentic', undefined, down, 'scroll_weapon'), 0.3, '倒地同伴不計');
    near(rate('practice', undefined, comps, 'scroll_weapon'), 0.1, '練習為 1');
    near(rate('practice', { partyDropMult: 8 }, comps, 'scroll_weapon'), 0.1, '練習即使有帶倍率也是 1');
    near(rate('authentic', { partyDropMult: 2 }, comps, 'scroll_weapon'), 0.2, '指定值優先');
    near(rate('authentic', { partyDropMult: 50 }, comps, 'scroll_weapon'), 0.8, '封頂 8');
    near(rate('authentic', { partyDropMult: 1, relicDropX2: true }, [], 'relic_flame_dk_sword'), 0.4, '遺物 ×2');
    near(rate('authentic', { partyDropMult: 1, relicDropX2: true }, [], 'scroll_weapon'), 0.1, '非遺物不受影響');
}, { '死亡騎士': [['scroll_weapon', 10], ['relic_flame_dk_sword', 20]] }));

test('v4.1 頭目萬能藥 1% 與裝備 10% 祝福；召喚護衛與野外小怪不適用', () => withOriginalLoot(() => {
    const { engine, boss } = hallEngine('dk', 'authentic', { bossLootOpts: { partyDropMult: 1 } });
    const res = collect(engine, boss, 8000);
    const drops = res.flatMap((r) => r.drops);
    const pan = drops.filter((d) => d.isPanacea);
    assert.ok(pan.length > 50 && pan.length < 115, '約 80 次，實得 ' + pan.length);
    assert.equal(new Set(pan.map((d) => d.id)).size, 6);
    assert.ok(pan.every((d) => d.rarity === 'legendary' && ORIGINAL.DB.items[d.id].n === d.name));
    const isGear = (d) => ['wpn', 'arm', 'acc'].includes(ORIGINAL.DB.items[d.id].type) && !ORIGINAL.DB.items[d.id].relic;
    const gear = drops.filter(isGear);
    const blessPct = gear.filter((d) => d.blessed).length / gear.length;
    assert.ok(blessPct > 0.08 && blessPct < 0.12, String(blessPct));
    assert.ok(drops.filter((d) => d.blessed).every((d) => isGear(d) && ['rare', 'epic', 'legendary'].includes(d.rarity)));
    // P0-1：普通裝備祝福升格至 rare，不算真大寶也不會吃掉保底；僅萬能藥／史詩／傳說才算 hasMajorLoot
    for (const r of res) assert.equal(r.hasMajorLoot, r.drops.some((d) => d.isPanacea || d.rarity === 'epic' || d.rarity === 'legendary'));

    boss.noLoot = true;
    assert.deepEqual(engine.settleMobKill(boss, 'noloot').drops, []);

    const wild = COMBAT.createCombatEngine({ map: MAPS.createTalkingIslandOutskirts(1), iso: ISO, runtime: null, seed: 9 });
    wild.spawnMobs(12);
    const golem = wild.state.mobs.find((m) => m.mobId === 'stone_golem');
    assert.equal(golem.hard, true);
    const wd = collect(wild, golem, 3000).flatMap((r) => r.drops);
    assert.ok(wd.length > 0);
    assert.equal(wd.some((d) => d.isPanacea || d.blessed), false);
}));

test('v4.1 英雄雙骰、手操評級加權與 mob_killed 附帶資訊', () => withOriginalLoot(() => {
    const cases = [
        [{ castHitsTaken: 0, interrupts: 2, dodges: 1 }, 1.75],
        [{ castHitsTaken: 0, interrupts: 0, dodges: 3 }, 1.35],
        [{ castHitsTaken: 2, interrupts: 1, dodges: 0 }, 1.35],
        [{ castHitsTaken: 1, interrupts: 0, dodges: 0 }, 1.0]
    ];
    for (const [perf, mult] of cases) {
        const { engine, boss } = hallEngine('baphomet', 'heroic', { bossLootOpts: { partyDropMult: 1 } });
        engine.state.bossPerf = Object.assign({}, perf);
        engine.drainEvents();
        const r = engine.settleMobKill(boss);
        const ev = engine.drainEvents().find((e) => e.type === 'mob_killed');
        for (const o of [r, ev]) {
            assert.equal(o.heroicRareMult, mult);
            assert.deepEqual(o.bossPerf, perf);
            assert.equal(typeof o.hasMajorLoot, 'boolean');
        }
        assert.deepEqual(ev.combatPerf, perf);
        assert.deepEqual(ev.drops, r.drops);
    }

    const bonusRate = (perf) => {
        const { engine, boss } = hallEngine('baphomet', 'heroic', { bossLootOpts: { partyDropMult: 1 } });
        const res = collect(engine, boss, 6000, () => { engine.state.bossPerf = Object.assign({}, perf); });
        const n = (id, bonus) => res.filter((r) => r.drops.some((d) => d.id === id && !!d.isHeroicBonus === bonus)).length / 6000;
        return { rareMain: n('amr_plate', false), rareBonus: n('amr_plate', true), common: n('scroll_armor', true) };
    };
    const pro = bonusRate(cases[0][0]);
    const poor = bonusRate(cases[3][0]);
    assert.ok(Math.abs(pro.rareMain - 0.05) < 0.012 && Math.abs(poor.rareMain - 0.05) < 0.012, '主骰不受評級影響');
    assert.ok(Math.abs(pro.rareBonus - 0.0875) < 0.015, '完美 ×1.75：' + pro.rareBonus);
    assert.ok(Math.abs(poor.rareBonus - 0.05) < 0.012, '無加權：' + poor.rareBonus);
    assert.ok(Math.abs(pro.common - 0.2) < 0.02, '一般掉落不加權');

    const auth = hallEngine('baphomet', 'authentic');
    assert.equal(collect(auth.engine, auth.boss, 500).flatMap((r) => r.drops).some((d) => d.isHeroicBonus), false, '真身沒有加碼骰');
}));

test('v4.1 非酋保底：雙骰都沒出史詩／傳說大寶時必補 1 件真大寶', () => withOriginalLoot(() => {
    const run = (bossId, pityTriggered, difficulty = 'heroic') => {
        const { engine, boss } = hallEngine(bossId, difficulty, { bossLootOpts: { partyDropMult: 1, pityTriggered } });
        return collect(engine, boss, 2000);
    };
    const isMajor = (d) => !!(d.isPity || d.isPanacea || d.isMajor || d.rarity === 'epic' || d.rarity === 'legendary');
    const isGearOrBookId = (id) => {
        const def = ORIGINAL.DB.items[id];
        return !!(def && (def.type === 'wpn' || def.type === 'arm' || def.type === 'acc')) || /^bk_/.test(id);
    };
    let pityHits = 0;
    for (const bossId of BOSS_HALL.BOSS_ORDER) {
        const res = run(bossId, true);
        const table = ORIGINAL.MOB_DROPS[BOSS_HALL.getBossSpec(bossId).name];
        for (const r of res) {
            assert.ok(r.drops.some(isMajor), bossId + ' 保底場必有史詩／傳說以上大寶');
            const pity = r.drops.filter((d) => d.isPity);
            assert.ok(pity.length <= 1);
            if (pity.length) {
                pityHits += 1;
                assert.equal(r.drops.filter((d) => isMajor(d) && !d.isPity).length, 0, '已有大寶就不再補');
                assert.ok(table.some((e) => e[0] === pity[0].id));
                assert.ok(isGearOrBookId(pity[0].id), `${bossId} 保底不可抽出材料或卷軸（抽到 ${pity[0].id}）`);
                assert.equal(r.hasMajorLoot, true);
            }
        }
    }
    assert.ok(pityHits > 500, '長老等低掉率王應常觸發：' + pityHits);
    assert.equal(run('elder', false).flatMap((r) => r.drops).some((d) => d.isPity), false);
    assert.equal(run('elder', true, 'authentic').flatMap((r) => r.drops).some((d) => d.isPity), false, '只有英雄難度有保底');
}));

test('v4.1 換王可更新掉寶設定，離開殿堂回野外即清除；評級逐場重算', () => {
    const { engine } = hallEngine('elder', 'heroic', { bossLootOpts: { partyDropMult: 1 } });
    engine.state.bossPerf.interrupts = 3;
    engine.setMap(MAPS.createBossHallArena('elder', 2), undefined, { bossId: 'elder', difficulty: 'heroic', lootOpts: { pityTriggered: true, partyDropMult: 0.0001 } });
    assert.deepEqual(engine.getSnapshot().combatPerf, { castHitsTaken: 0, interrupts: 0, dodges: 0 });
    assert.ok(engine.settleMobKill(engine.state.mobs[0], 'p1').drops.some((d) => d.isPity));
    engine.setMap(MAPS.createTalkingIslandOutskirts(1), 4);
    engine.setMap(MAPS.createBossHallArena('elder', 3), undefined, { bossId: 'elder', difficulty: 'heroic' });
    for (let i = 0; i < 50; i++) assert.equal(engine.settleMobKill(engine.state.mobs[0], 'q' + i).drops.some((d) => d.isPity), false);
});

// ---- 6. 實戰數值對比 ----

/** 用英雄巴風特完整打一場；smart＝斷招好了就斷、不然跑出紅圈，否則站著平砍 */
function fightHeroicBaphomet(smart, seed) {
    const { engine, boss } = hallEngine('baphomet', 'heroic', {
        seed, autoCombat: true,
        stats: Object.assign(BOSS_HALL.buildSandboxHeroPreset('lv75'), { potHealAmount: 120, autoPotPct: 60 })
    });
    let taken = 0;
    let killed = false;
    let t = 0;
    for (; t < 240 && !killed && !engine.player.dead; t += 0.05) {
        if (smart) {
            const cs = boss.castState;
            let run = false;
            if (cs) {
                const r = engine.dispatchCommand({ type: 'use_hotbar', slot: 6 });
                const z = cs.zones[0];
                run = !r.interrupted && Math.hypot(engine.player.u - z.u, engine.player.v - z.v) <= z.radius + 0.3;
            }
            engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: run ? 1 : 0 });
        }
        engine.advance(50);
        for (const e of engine.drainEvents()) {
            if (e.type === 'damage_number' && e.target === 'player') taken += e.dmg;
            if (e.type === 'mob_killed' && e.mobUid === boss.uid) killed = true;
        }
    }
    return { killed, dead: engine.player.dead, sec: t, taken, dealt: boss.maxHp - boss.hp, perf: Object.assign({}, engine.state.bossPerf), pots: 99 - engine.player.potions };
}

test('v4.1 英雄巴風特實戰：閃圈＋斷招優於站樁平砍', () => {
    const seeds = [11, 22, 33, 44, 55, 66];
    const stand = seeds.map((s) => fightHeroicBaphomet(false, s));
    const smart = seeds.map((s) => fightHeroicBaphomet(true, s));
    const dps = (rs) => rs.reduce((a, r) => a + r.dealt, 0) / rs.reduce((a, r) => a + r.sec, 0);
    const tps = (rs) => rs.reduce((a, r) => a + r.taken, 0) / rs.reduce((a, r) => a + r.sec, 0);
    if (process.env.V410_REPORT) console.log(JSON.stringify({ stand, smart, dps: [dps(stand), dps(smart)], tps: [tps(stand), tps(smart)] }, null, 1));
    assert.ok(smart.every((r) => r.killed), '會手操的一方應全勝');
    assert.ok(tps(smart) < tps(stand) * 0.5, `每秒承傷 ${tps(smart).toFixed(1)} 應低於站樁 ${tps(stand).toFixed(1)} 的一半`);
    assert.ok(dps(smart) > dps(stand), `每秒輸出 ${dps(smart).toFixed(0)} 應高於站樁 ${dps(stand).toFixed(0)}`);
    assert.ok(smart.every((r) => r.perf.interrupts >= 1 && COMBAT.computeHeroicRareMult(r.perf) >= 1.35));
    assert.ok(stand.every((r) => COMBAT.computeHeroicRareMult(r.perf) === 1));
});

test('v4.1 實機回歸守門：2D 殿堂開啟時攔截放置端 Tab 快捷鍵、手機選王彈窗禁止橫向溢位', () => {
    const worldMapSrc = readFileSync(new URL('../../js/11-world-map.js', import.meta.url), 'utf8');
    assert.match(worldMapSrc, /window\.MOD_RPG\s*&&\s*typeof window\.MOD_RPG\.isOpen === 'function'\s*&&\s*window\.MOD_RPG\.isOpen\(\)/, 'js/11-world-map.js 須於 2D 殿堂開啟時放行 Tab 給 2D 切怪');
    const sceneSrc = readRpgSceneBundleSource();
    assert.match(sceneSrc, /#rpg-hall-body\{[^}]*overflow-x:hidden/, '手機選王彈窗須鎖定 overflow-x:hidden 避免橫向溢位裁切');
    assert.match(sceneSrc, /\.rpg-hall-diffs\{flex:1 1 100%;display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/, '手機選王三難度鈕須改為 3 欄自適應防撐寬');
});
