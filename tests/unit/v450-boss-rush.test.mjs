import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const HALL = require('../../rpg/rpg-boss-hall.js');
const COMBAT = require('../../rpg/rpg-combat.js');
const { createSaveBridge } = require('../../rpg/rpg-save-bridge.js');
const { createRuntime, MODES } = require('../../mod/mod-writer-lock.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}：${a} 應約為 ${b}`);
const ofType = (evs, type) => evs.filter((e) => e.type === type);

const NEUTRAL = {
    staggerBonusSec: 0, staggerMultBonus: 0, partDmgMult: 1, lifestealPct: 0, lifestealCap: 0, mpRegenBonus: 0,
    skillCdMult: 1, tacCdMult: 1, dmgTakenMult: 1, critBonus: 0, finalDmgMult: 1, allyDmgMult: 1, stageHealBonusPct: 0, extraPotions: 0
};

// ---- 1. 目錄、抽卡與彙整 ----

test('連戰目錄與九張祝福凍結值', () => {
    assert.deepEqual(HALL.BOSS_RUSH_ORDER, ['trio', 'hexad', 'dragons']);
    assert.deepEqual(HALL.BOSS_RUSH_CATALOG, {
        trio: {
            id: 'trio', name: '三王初試煉', shortName: '三王連戰', bosses: ['blackelder', 'baphomet', 'kurt'],
            cooldownSec: 1800, ticketGold: 50000, clearBonusPerBoss: 2, summary: '黑長者 → 巴風特 → 克特｜每關結束 3 選 1 天堂祝福，全通各王印記 +2'
        },
        hexad: {
            id: 'hexad', name: '六王終極連戰', shortName: '六王連戰', bosses: ['elder', 'blackelder', 'baphomet', 'kurt', 'dk', 'giltas'],
            cooldownSec: 3600, ticketGold: 150000, clearBonusPerBoss: 3, summary: '長老 → 黑長者 → 巴風特 → 克特 → 死騎 → 吉爾塔斯｜全通六王印記各 +3'
        },
        dragons: {
            id: 'dragons', name: '亞丁四大龍終極連戰', shortName: '四龍連戰', bosses: ['antaras', 'fafurion', 'lindvior', 'valakas'],
            cooldownSec: 3600, ticketGold: 200000, clearBonusPerBoss: 3, summary: '地龍安塔瑞斯 → 水龍法利昂 → 風龍林德拜爾 → 火龍巴拉卡斯｜全通四龍印記各 +3'
        }
    });
    assert.deepEqual([...HALL.BOSS_RUSH_CATALOG.hexad.bosses].sort(), [...HALL.BOSS_ORDER.slice(0, 6)].sort());

    const expected = {
        bless_stagger_ext: ['破綻延時卷軸', '破綻', '斷招破綻延長 +1.5 秒、破綻增傷提升至 1.75×', '#facc15', { staggerBonusSec: 1.5, staggerMultBonus: 0.25 }],
        bless_part_breaker: ['破甲重擊卷軸', '破壞', '破綻期間對部位破壞傷害 +65%', '#fb923c', { partDmgMult: 1.65 }],
        bless_vamp_strike: ['嗜血吸血卷軸', '續航', '主角攻擊造成傷害 5% 轉為生命回復（單次上限 90）', '#f43f5e', { lifestealPct: 0.05, lifestealCap: 90 }],
        bless_mana_spring: ['魔力湧泉卷軸', '技能', '每秒額外回魔 +14 MP、技能冷卻縮短 18%', '#38bdf8', { mpRegenBonus: 14, skillCdMult: 0.82 }],
        bless_tactical_haste: ['瞬步號令卷軸', '戰術', '[Q] 瞬移、[E] 護盾、[V] 散開冷卻縮短 30%', '#a855f7', { tacCdMult: 0.7 }],
        bless_holy_aegis: ['神聖庇護卷軸', '防禦', '主角與全體同行夥伴承受傷害降低 18%', '#fde047', { dmgTakenMult: 0.82 }],
        bless_berserk_fury: ['狂戰血氣卷軸', '爆發', '主角暴擊率 +15%、最終傷害 +20%', '#ef4444', { critBonus: 15, finalDmgMult: 1.2 }],
        bless_ally_rally: ['血盟誓師卷軸', '團隊', '同行傭兵／寵物／召喚獸傷害 +35%、過關額外回血 +20%', '#4ade80', { allyDmgMult: 1.35, stageHealBonusPct: 0.2 }],
        bless_elixir_refill: ['白水補給卷軸', '補給', '立即回復 60% 生命與魔力、斷水誓約限飲上限 +3 瓶', '#60a5fa', { instantHealPct: 0.6, extraPotions: 3 }]
    };
    const maxStacks = { bless_vamp_strike: 2, bless_tactical_haste: 2, bless_holy_aegis: 2 }; // 其餘 1 層
    assert.deepEqual(HALL.RUSH_BLESSING_ORDER, Object.keys(expected));
    assert.deepEqual(Object.keys(HALL.RUSH_BLESSING_CATALOG), Object.keys(expected));
    for (const [id, [name, tag, shortDesc, color, effect]] of Object.entries(expected)) {
        const b = HALL.RUSH_BLESSING_CATALOG[id];
        assert.deepEqual(b, { id, name, tag, maxStacks: maxStacks[id] || 1, shortDesc, color, effect });
        assert.ok(Object.isFrozen(b) && Object.isFrozen(b.effect), id);
    }
    for (const o of [HALL.BOSS_RUSH_ORDER, HALL.BOSS_RUSH_CATALOG, HALL.BOSS_RUSH_CATALOG.trio, HALL.BOSS_RUSH_CATALOG.trio.bosses, HALL.RUSH_BLESSING_ORDER, HALL.RUSH_BLESSING_CATALOG]) {
        assert.ok(Object.isFrozen(o));
    }
});

test('兩支核心檔維持零 Emoji', () => {
    for (const f of ['rpg-boss-hall.js', 'rpg-combat.js']) {
        const src = readFileSync(new URL('../../rpg/' + f, import.meta.url), 'utf8');
        assert.equal((src.match(/\p{Emoji_Presentation}|\uFE0F/gu) || []).length, 0, f);
    }
});

test('抽祝福：不重複、優先未持有、不夠才補已持有、不改動傳入陣列', () => {
    const all = HALL.RUSH_BLESSING_ORDER;
    const rng = COMBAT.createRng(77);
    const seen = new Set();
    for (let i = 0; i < 300; i++) {
        const owned = all.filter((_, k) => k < i % 10);
        const before = [...owned];
        const ids = HALL.rollRushBlessingChoices(owned, rng).map((b) => b.id);
        assert.equal(ids.length, 3);
        assert.equal(new Set(ids).size, 3);
        assert.equal(ids.filter((id) => !owned.includes(id)).length, Math.min(3, 9 - owned.length), `已持有 ${owned.length} 張`);
        assert.deepEqual(owned, before);
        if (!owned.length) ids.forEach((id) => seen.add(id));
    }
    assert.equal(seen.size, 9, '每一張都抽得到');
    for (const r of [() => 0, () => 0.999999, () => 1]) {
        const got = HALL.rollRushBlessingChoices([], r, 9);
        assert.equal(new Set(got.map((b) => b.id)).size, 9);
        assert.ok(got.every((b) => b === HALL.RUSH_BLESSING_CATALOG[b.id]));
    }
    assert.equal(HALL.rollRushBlessingChoices(null).length, 3);
    assert.equal(HALL.rollRushBlessingChoices([], rng, 2).length, 2);
    assert.equal(HALL.rollRushBlessingChoices([], rng, 99).length, 9);
});

test('彙整祝福：空陣列為中性值、單張等於目錄效果、疊加有上限、不認得的略過', () => {
    for (const x of [[], null, undefined, ['nope', 'toString']]) assert.deepEqual(HALL.aggregateRushBlessings(x), NEUTRAL);
    for (const id of HALL.RUSH_BLESSING_ORDER) {
        const { instantHealPct, ...eff } = HALL.RUSH_BLESSING_CATALOG[id].effect;
        assert.deepEqual(HALL.aggregateRushBlessings([id]), { ...NEUTRAL, ...eff }, id);
    }
    const two = HALL.aggregateRushBlessings(['bless_holy_aegis', 'bless_holy_aegis', 'bless_berserk_fury', 'bless_berserk_fury']);
    assert.deepEqual([two.dmgTakenMult, two.critBonus, two.finalDmgMult], [0.6724, 15, 1.2]);
    const many = HALL.aggregateRushBlessings(HALL.RUSH_BLESSING_ORDER.flatMap((id) => Array(20).fill(id)));
    assert.deepEqual(many, {
        staggerBonusSec: 1.5, staggerMultBonus: 0.25, partDmgMult: 1.65, lifestealPct: 0.1, lifestealCap: 180, mpRegenBonus: 14,
        skillCdMult: 0.82, tacCdMult: 0.49, dmgTakenMult: 0.6724, critBonus: 15, finalDmgMult: 1.2, allyDmgMult: 1.35, stageHealBonusPct: 0.2, extraPotions: 3
    });
});

test('彙整祝福：硬塞 3 層同一張也只算到 maxStacks', () => {
    const agg = (id, n) => HALL.aggregateRushBlessings(Array(n).fill(id));
    assert.equal(agg('bless_tactical_haste', 3).tacCdMult, 0.49, '瞬步號令封頂 2 層');
    assert.equal(agg('bless_holy_aegis', 3).dmgTakenMult, 0.6724, '神聖庇護封頂 2 層');
    for (const id of HALL.RUSH_BLESSING_ORDER) {
        const cap = HALL.RUSH_BLESSING_CATALOG[id].maxStacks;
        assert.deepEqual(agg(id, cap + 1), agg(id, cap), id);
        if (cap === 2) assert.notDeepEqual(agg(id, 2), agg(id, 1), id);
    }
    // 引擎端直接塞也一樣
    assert.equal(hall('dk', Array(3).fill('bless_holy_aegis')).engine.state.bossHall.rushMods.dmgTakenMult, 0.6724);
});

test('全通加發印記：只有正式真身／英雄才有', () => {
    assert.deepEqual(HALL.computeRushClearBonusMap('trio', 'authentic', true), { blackelder: 2, baphomet: 2, kurt: 2 });
    assert.deepEqual(HALL.computeRushClearBonusMap('hexad', 'heroic', true), { elder: 3, blackelder: 3, baphomet: 3, kurt: 3, dk: 3, giltas: 3 });
    for (const a of [['trio', 'practice', true], ['trio', 'heroic', false], ['nope', 'heroic', true], ['trio', 'nope', true]]) {
        assert.deepEqual(HALL.computeRushClearBonusMap(...a), {}, a.join());
    }
});

// ---- 2. 連戰帳本 ----

function memStorage(init = {}) {
    const m = new Map(Object.entries(init));
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => m.delete(k) };
}
const EMPTY_RUSH = { lastFormalClearAt: 0, formalClears: 0, practiceClears: 0, dailyRushCount: 0, dailyRushDate: '', bestClearSec: {} };
const T0 = Date.UTC(2026, 11, 26, 4, 0, 0); // 台北 12:00

test('舊帳本自動補齊連戰欄位，原有單王紀錄一筆不動', () => {
    const old = { version: 2, bosses: { dk: { lastFormalClearAt: T0, formalClears: 7, practiceClears: 3, heroicClears: 5, heroicPity: 4, dailyRushCount: 2, dailyRushDate: '2026-12-26', bestClearSec: { heroic: 41.2 }, bestGrade: { heroic: 'SSS' } } }, history: [{ bossId: 'dk', at: T0 }] };
    const store = memStorage({ mod_boss_hall_ledger_v1: JSON.stringify(old) });
    for (const scope of ['s1_舊角色', undefined]) { // 先測分角帳本繼承，再測共用帳本
        const led = HALL.createBossHallLedger(store, scope);
        assert.deepEqual(led.getState().rush, { trio: EMPTY_RUSH, hexad: EMPTY_RUSH, dragons: EMPTY_RUSH });
        assert.equal(led.canEnterRushFormal('trio', 'heroic', T0, 0).ok, true);
        led.recordRushVictory('trio', 'heroic', 200, T0, true);
        assert.deepEqual(led.getBossRecord('dk'), old.bosses.dk);
        assert.deepEqual(led.getState().history, old.history);
    }
    // 單王通關與急襲寫檔時也不能把連戰紀錄洗掉
    const led = HALL.createBossHallLedger(store);
    led.recordVictory('dk', 'heroic', { elapsedSec: 30 }, T0, true);
    led.consumeRushTicket('dk', T0);
    assert.equal(led.getRushRecord('trio').formalClears, 1);
    for (const bad of [null, 5, { trio: null, hexad: 'x' }]) {
        const l = HALL.createBossHallLedger(memStorage({ mod_boss_hall_ledger_v1: JSON.stringify({ ...old, rush: bad }) }));
        assert.deepEqual(l.getRushRecord('trio'), EMPTY_RUSH);
        assert.equal(l.getBossRecord('dk').formalClears, 7);
    }
});

test('連戰冷卻各自獨立、與單王冷卻無關；時鐘回調不卡死', () => {
    const led = HALL.createBossHallLedger(memStorage());
    led.recordRushVictory('trio', 'authentic', 300, T0, true);
    assert.equal(led.getRushCooldownLeftSec('trio', T0), 1800);
    assert.equal(led.getRushCooldownLeftSec('trio', T0 + 1799500), 1);
    assert.equal(led.getRushCooldownLeftSec('trio', T0 + 1800000), 0);
    assert.equal(led.getRushCooldownLeftSec('hexad', T0), 0);
    HALL.BOSS_ORDER.forEach((id) => assert.equal(led.getCooldownLeftSec(id, T0), 0));
    assert.equal(led.getRushCooldownLeftSec('trio', T0 - 4000), 1800, '5 秒內的小誤差照算冷卻');
    assert.equal(led.getRushCooldownLeftSec('trio', T0 - 60000), 0, '時鐘被往回調');

    led.recordVictory('blackelder', 'heroic', { elapsedSec: 20 }, T0, true);
    assert.equal(led.getRushCooldownLeftSec('hexad', T0), 0);
    led.recordRushVictory('hexad', 'heroic', 900, T0, true);
    assert.equal(led.getRushCooldownLeftSec('hexad', T0), 3600);
    // 練習不進冷卻
    const p = HALL.createBossHallLedger(memStorage());
    p.recordRushVictory('trio', 'practice', 100, T0, true);
    p.recordRushVictory('trio', 'heroic', 100, T0, false);
    assert.deepEqual([p.getRushCooldownLeftSec('trio', T0), p.getRushRecord('trio').practiceClears, p.getRushRecord('trio').formalClears], [0, 2, 0]);
});

test('連戰進場閘門與每日遞增急襲門票', () => {
    const led = HALL.createBossHallLedger(memStorage());
    assert.deepEqual(led.canEnterRushFormal('trio', 'heroic', T0, 60000), { ok: true, reason: 'ready', cooldownLeftSec: 0, ticketGold: 50000, rushTicketGold: 50000, dailyRushCount: 0, canPayTicket: true });
    led.recordRushVictory('trio', 'heroic', 300, T0, true);
    assert.deepEqual(led.canEnterRushFormal('trio', 'heroic', T0, 49999), { ok: false, reason: 'cooldown_active', cooldownLeftSec: 1800, ticketGold: 50000, rushTicketGold: 50000, dailyRushCount: 0, canPayTicket: false });
    assert.deepEqual(led.consumeRushModeTicket('trio', T0), { ok: true, persisted: true, dailyRushCount: 1, nextCost: 100000 });
    assert.deepEqual(led.consumeRushModeTicket('trio', T0), { ok: true, persisted: true, dailyRushCount: 2, nextCost: 200000 });
    const g = led.canEnterRushFormal('trio', 'heroic', T0, 200000);
    assert.deepEqual([g.rushTicketGold, g.dailyRushCount, g.canPayTicket], [200000, 2, true]);
    assert.equal(led.canEnterRushFormal('hexad', 'heroic', T0, 0).rushTicketGold, 150000, '兩種連戰分開算');
    assert.equal(led.getRushTicketCost('blackelder', T0), 10000, '不影響單王急襲');

    const beforeMidnight = Date.UTC(2026, 11, 26, 15, 59, 59);
    assert.equal(led.canEnterRushFormal('trio', 'heroic', beforeMidnight, 0).rushTicketGold, 200000);
    assert.equal(led.canEnterRushFormal('trio', 'heroic', beforeMidnight + 1000, 0).rushTicketGold, 50000, '台北時間換日歸零');
    assert.equal(led.consumeRushModeTicket('trio', beforeMidnight + 1000).dailyRushCount, 1);
    for (let i = 0; i < 12; i++) led.consumeRushModeTicket('hexad', T0);
    assert.equal(led.canEnterRushFormal('hexad', 'heroic', T0, 0).rushTicketGold, 150000 * 256, '倍數封頂');

    const pr = led.canEnterRushFormal('trio', 'practice', T0, 1e9);
    assert.deepEqual([pr.ok, pr.reason, pr.cooldownLeftSec, pr.canPayTicket], [false, 'practice_tier_no_formal_loot', 0, false]);
    const un = led.canEnterRushFormal('nope', 'heroic', T0, 1e9);
    assert.deepEqual([un.ok, un.reason, un.canPayTicket], [false, 'unknown_rush', false]);
    for (const bad of ['oops', '', null, undefined, 'toString', 'Heroic']) {
        const r = led.canEnterRushFormal('hexad', bad, T0, 1e9);
        assert.deepEqual([r.ok, r.reason, r.canPayTicket], [false, 'invalid_difficulty', false], String(bad));
    }
    assert.equal(led.canEnterRushFormal('hexad', 'authentic', T0, 0).ok, true);
    const snap = JSON.stringify(led.getState());
    assert.equal(led.consumeRushModeTicket('nope', T0).ok, false);
    assert.equal(led.recordRushVictory('nope', 'heroic', 10, T0, true).ok, false);
    assert.deepEqual(led.recordRushStageClaim('nope', T0), { ok: false, persisted: false, reason: 'unknown_rush' });
    assert.equal(JSON.stringify(led.getState()), snap, '不認得的連戰不可寫帳');
});

test('最快通關依難度分開記；不合理的時間不列入紀錄', () => {
    const led = HALL.createBossHallLedger(memStorage());
    assert.deepEqual(led.recordRushVictory('trio', 'heroic', 300.128, T0, true), { ok: true, persisted: true, isNewRecord: true, bestClearSec: 300.13, formalClears: 1, practiceClears: 0 });
    assert.deepEqual(led.recordRushVictory('trio', 'heroic', 310, T0, true), { ok: true, persisted: true, isNewRecord: false, bestClearSec: 300.13, formalClears: 2, practiceClears: 0 });
    assert.deepEqual(led.recordRushVictory('trio', 'heroic', 250, T0, true), { ok: true, persisted: true, isNewRecord: true, bestClearSec: 250, formalClears: 3, practiceClears: 0 });
    assert.deepEqual(led.recordRushVictory('trio', 'practice', 90, T0, false), { ok: true, persisted: true, isNewRecord: true, bestClearSec: 90, formalClears: 3, practiceClears: 1 });
    assert.deepEqual(led.getRushRecord('trio').bestClearSec, { heroic: 250, practice: 90 });
    assert.deepEqual(led.getRushRecord('hexad'), EMPTY_RUSH);
    for (const bad of [0, -5, NaN, undefined, 'x']) {
        const r = led.recordRushVictory('hexad', 'heroic', bad, T0, true);
        assert.deepEqual([r.isNewRecord, r.bestClearSec], [false, null]);
    }
});

test('領到第 1 關獎勵就起算冷卻：不影響單王與另一條連戰，也不算通關次數', () => {
    const led = HALL.createBossHallLedger(memStorage());
    const r = led.recordRushStageClaim('trio', T0);
    assert.deepEqual(r, { ok: true, persisted: true, record: { ...EMPTY_RUSH, lastFormalClearAt: T0 } });
    r.record.lastFormalClearAt = 0; // 回傳的是複本
    assert.equal(led.getRushCooldownLeftSec('trio', T0), 1800);
    assert.equal(led.canEnterRushFormal('trio', 'authentic', T0 + 1000, 0).reason, 'cooldown_active');
    assert.equal(led.getRushCooldownLeftSec('hexad', T0), 0);
    HALL.BOSS_ORDER.forEach((id) => assert.equal(led.getCooldownLeftSec(id, T0), 0, id));
    assert.equal(led.recordRushStageClaim('hexad', T0).ok, true);
    assert.equal(led.getRushCooldownLeftSec('hexad', T0), 3600);
    // 後面的關卡與全通會往後推，通關次數只在全通時加 1
    led.recordRushStageClaim('trio', T0 + 60000);
    assert.equal(led.getRushCooldownLeftSec('trio', T0 + 60000), 1800);
    assert.equal(led.recordRushVictory('trio', 'heroic', 200, T0 + 90000, true).formalClears, 1);
    // 壞掉的時間不可變成沒有冷卻
    led.recordRushStageClaim('trio', NaN);
    assert.ok(led.getRushCooldownLeftSec('trio') > 1790);
});

test('連戰帳本寫檔失敗：三種寫入都整筆還原並回報未寫入', () => {
    const store = memStorage();
    const led = HALL.createBossHallLedger(store);
    led.recordRushVictory('trio', 'heroic', 300, T0, true);
    led.consumeRushModeTicket('trio', T0);
    const before = led.getState();
    const write = store.setItem;
    store.setItem = () => { throw new Error('quota'); };
    const later = T0 + 3600000;
    const failed = { ok: false, persisted: false, reason: 'ledger_save_failed' };
    for (const act of [() => led.recordRushStageClaim('trio', later), () => led.consumeRushModeTicket('trio', later), () => led.recordRushVictory('trio', 'heroic', 10, later, true)]) {
        assert.deepEqual(act(), failed);
        assert.deepEqual(led.getState(), before);
    }
    assert.equal(led.getRushCooldownLeftSec('trio', later), 0, '沒寫成功就不可顯示冷卻中');
    store.setItem = write;
    assert.equal(led.recordRushStageClaim('trio', later).persisted, true);
    assert.deepEqual(HALL.createBossHallLedger(null).recordRushStageClaim('trio', T0), failed, '沒有儲存空間');
});

// ---- 3. 全通印記入帳 ----

const hero = (extra) => Object.assign({ cls: 'knight', name: '測試', lv: 60, exp: 5, gold: 9, hp: 100, mhp: 100, mp: 1, mmp: 1, dead: false, eq: {}, inv: [{ id: 'a', cnt: 1 }] }, extra);

async function rig(player, over = {}, live = true) {
    const runtime = createRuntime({ storage: memStorage(), locks: null, BroadcastChannel: null, now: () => 1000 });
    await runtime.acquireWriterLock();
    await runtime.switchMode(MODES.RPG);
    const log = { saved: [] };
    const deps = Object.assign({
        runtime, snapshots: null, getLivePlayer: () => player,
        saveGame: () => { log.saved.push(JSON.stringify(player)); return true; },
        checkLevelUp() {}, updateUI() {}, stampOffline() {}, now: () => 1000
    }, over);
    const bridge = createSaveBridge(deps);
    if (live) assert.equal((await bridge.enableLiveSync({ skipSnapshot: true })).ok, true);
    return { bridge, log, runtime: deps.runtime, deps, player };
}
const TRIO = HALL.computeRushClearBonusMap('trio', 'heroic', true);

test('正式全通：三王印記累加並立即落盤，同一場重複領取拒發', async () => {
    const { bridge, log, player, deps } = await rig(hero({ modBossSigils: { counts: { kurt: 5, dk: 1 }, exchanged: { dk: ['bot_dk'] }, migrated: true } }));
    const other = JSON.stringify({ ...player, modBossSigils: 0 });
    const r = bridge.grantRushBonusSigils('run1', TRIO);
    assert.equal(typeof r.then, 'undefined', '同步方法');
    const counts = { kurt: 7, dk: 1, blackelder: 2, baphomet: 2 };
    assert.deepEqual(r, { ok: true, runId: 'run1', totalGranted: 6, grants: { blackelder: 2, baphomet: 2, kurt: 2 }, counts });
    assert.equal(log.saved.length, 1);
    assert.deepEqual(JSON.parse(log.saved[0]).modBossSigils, { counts, exchanged: { dk: ['bot_dk'] }, migrated: true, committedRushIds: ['run1'] });
    assert.equal(JSON.stringify({ ...player, modBossSigils: 0 }), other, '角色其他欄位不動');

    const dup = { ok: false, reason: 'already_committed' };
    assert.deepEqual(bridge.grantRushBonusSigils('run1', TRIO), dup);
    // 重新進場會換一個橋接，執行環境那道去重仍要擋下
    const again = createSaveBridge(deps);
    await again.enableLiveSync({ skipSnapshot: true });
    assert.deepEqual(again.grantRushBonusSigils('run1', TRIO), dup);
    assert.deepEqual(player.modBossSigils.counts, counts);
    assert.equal(log.saved.length, 1);
    assert.equal(again.grantRushBonusSigils('run2', { giltas: 3 }).counts.giltas, 3);

    // 沒有執行環境時，橋接自己那道去重也要單獨擋得住
    const solo = await rig(hero(), { runtime: null });
    assert.equal(solo.bridge.grantRushBonusSigils('run1', TRIO).ok, true);
    assert.deepEqual(solo.bridge.grantRushBonusSigils('run1', TRIO), dup);
    assert.equal(solo.player.modBossSigils.counts.kurt, 2);
});

test('發放內容過濾：只收六王的正整數；全無合法項目不佔用領取資格', async () => {
    const { bridge, log, player } = await rig(hero());
    for (const bad of [{}, null, undefined, 'x', { nope: 3 }, { dk: 0 }, { dk: -2 }, { dk: 1.5 }, { dk: '3' }, { dk: Infinity }, { sanct_giltas: 2 }, Object.create({ dk: 3 })]) {
        assert.deepEqual(bridge.grantRushBonusSigils('r', bad), { ok: false, reason: 'no_bonus' });
    }
    for (const id of ['', null, undefined, '  ']) assert.equal(bridge.grantRushBonusSigils(id, TRIO).reason, 'missing_run_id');
    assert.equal('modBossSigils' in player, false);
    assert.equal(log.saved.length, 0);
    const r = bridge.grantRushBonusSigils('r', { dk: 3, nope: 9, elder: -1 });
    assert.deepEqual([r.ok, r.totalGranted, r.grants], [true, 3, { dk: 3 }]);
});

test('沙盒、非互通、唯讀、非 RPG 模式、陣亡、未載入角色一律不發', async () => {
    const lockLost = { canWriteNow: () => ({ ok: false, reason: 'read_only_tab' }), getStatus: () => ({ isWriter: false }), isEpochCurrent: () => false, claimEventOnce: () => assert.fail('不應登記') };
    const cases = [
        ['sandbox_active', (d) => { d.sandboxRules = { isActive: () => d.on }; }],
        ['read_only_tab', (d) => { d.runtime = lockLost; }],
        ['mode_not_rpg', (d) => { d.runtime = { ...lockLost, canWriteNow: () => ({ ok: true }), getStatus: () => ({ isWriter: true, epochCurrent: true, mode: 'IDLE' }), isEpochCurrent: () => true }; }],
        ['live_player_dead', (d, p) => { p.dead = true; }],
        ['no_loaded_character', (d, p) => { p.cls = null; }]
    ];
    for (const [reason, setup] of cases) {
        const { deps, player, log } = await rig(hero());
        // 先正常開互通，再讓環境變成不可寫
        const box = { ...deps, runtime: { canWriteNow: () => ({ ok: true }), getStatus: () => ({ isWriter: true, epochCurrent: true, mode: 'RPG' }), isEpochCurrent: () => true, claimEventOnce: () => true } };
        const gate = { ...box, on: false };
        setup(gate, { });
        const proxyRt = new Proxy({}, { get: (_, k) => (gate.on && gate.runtime ? gate.runtime : box.runtime)[k] });
        const bridge = createSaveBridge({ ...box, runtime: proxyRt, sandboxRules: { isActive: () => !!(gate.on && gate.sandboxRules) } });
        assert.equal((await bridge.enableLiveSync({ skipSnapshot: true })).ok, true);
        gate.on = true;
        setup({}, player);
        assert.deepEqual(bridge.grantRushBonusSigils('r', TRIO), { ok: false, reason }, reason);
        assert.equal('modBossSigils' in player, false, reason);
        assert.equal(log.saved.length, 0, reason);
    }
    const off = await rig(hero(), {}, false);
    assert.deepEqual(off.bridge.grantRushBonusSigils('r', TRIO), { ok: false, reason: 'sandbox_mode' });
    assert.equal('modBossSigils' in off.player, false);
});

test('存檔失敗整筆還原、不算領過，之後同一場可以再領且只領一次', async () => {
    for (const fail of [() => false, () => { throw new Error('quota'); }]) {
        for (const start of [undefined, { counts: { dk: 4 }, exchanged: {}, migrated: true }]) {
            const player = hero(start ? { modBossSigils: structuredClone(start) } : {});
            let ok = false;
            const { bridge } = await rig(player, { saveGame: () => (ok ? true : fail()) });
            for (let i = 0; i < 2; i++) {
                assert.deepEqual(bridge.grantRushBonusSigils('r', TRIO), { ok: false, reason: 'save_failed' });
                assert.deepEqual(player.modBossSigils, start);
            }
            ok = true;
            assert.equal(bridge.grantRushBonusSigils('r', TRIO).totalGranted, 6);
            assert.equal(bridge.grantRushBonusSigils('r', TRIO).reason, 'already_committed');
            assert.equal(player.modBossSigils.counts.kurt, 2);
        }
    }
});

test('存檔失敗後以相同執行環境重建橋接，同一場仍可補領一次且只有一次', async () => {
    let mode = 'false';
    const player = hero();
    const { bridge, deps, runtime } = await rig(player, { saveGame: () => { if (mode === 'throw') throw new Error('quota'); return mode === 'ok'; } });
    const claimed = () => runtime.getStatus().settledEventsCount;
    const start = claimed();
    const rebuild = async () => {
        const b = createSaveBridge(deps);
        await b.enableLiveSync({ skipSnapshot: true });
        return b;
    };
    assert.equal(bridge.grantRushBonusSigils('r', TRIO).reason, 'save_failed');
    mode = 'throw';
    const second = await rebuild();
    assert.equal(second.grantRushBonusSigils('r', TRIO).reason, 'save_failed');
    assert.equal(claimed(), start, '失敗的場次不可留在去重紀錄');
    assert.equal('modBossSigils' in player, false);
    mode = 'ok';
    const third = await rebuild();
    assert.equal(third.grantRushBonusSigils('r', TRIO).totalGranted, 6);
    assert.equal(claimed(), start + 1);
    for (const b of [third, second, bridge, await rebuild()]) {
        assert.deepEqual(b.grantRushBonusSigils('r', TRIO), { ok: false, reason: 'already_committed' });
    }
    assert.equal(player.modBossSigils.counts.kurt, 2);
    // 換一個執行環境（重新開頁）不共用紀錄
    const other = await rig(hero());
    assert.equal(other.bridge.grantRushBonusSigils('r', TRIO).ok, true);
});

test('急襲門票：存檔失敗整筆退回金幣，成功才扣', async () => {
    for (const fail of [() => false, () => { throw new Error('quota'); }]) {
        let ok = false;
        const player = hero({ gold: 80000 });
        const { bridge } = await rig(player, { saveGame: () => (ok ? true : fail()) });
        assert.deepEqual(bridge.deductGoldForTicket(50000, 'boss_rush_trio'), { ok: false, reason: 'save_failed' });
        assert.equal(player.gold, 80000);
        assert.equal(bridge.flushToDisk(true), false);
        assert.equal(bridge.getStats().dirty, false);
        ok = true;
        assert.equal(bridge.flushToDisk(true), true);
        assert.deepEqual(bridge.deductGoldForTicket(50000, 'boss_rush_trio'), { ok: true, spent: 50000, goldLeft: 30000, reason: 'boss_rush_trio' });
        assert.equal(player.gold, 30000);
    }
});

// ---- 4. 九種祝福在戰鬥引擎內的效果 ----

const merc = (i, extra) => Object.assign({ uid: 'm' + i, kind: 'merc', name: '傭兵' + i, cls: 'knight', lv: 70, mhp: 1e6, mmp: 100, meleeHit: 200, meleeDmg: 60, dr: 0, mr: 0 }, extra);

function rushCfg(blessings, extra) {
    return Object.assign({ runId: 'run_t', rushId: 'trio', stageIndex: 1, stageTotal: 3, blessings, carryVitals: null }, extra);
}

function hall(bossId, blessings, opts = {}) {
    const map = MAPS.createBossHallArena(bossId, 777);
    const engine = COMBAT.createCombatEngine({
        map, iso: ISO, runtime: null, seed: 4242, liveSyncMode: opts.live !== false,
        playerStats: Object.assign({ cls: 'royal', lv: 75, mhp: 1e6, mmp: 9000, dr: 0, mr: 0, meleeDmg: 1, meleeHit: 200, potions: 50, learnedSkills: ['sk_holy_barrier'], teleportScrolls: 9 }, opts.stats)
    });
    if (opts.companions) engine.setCompanions(opts.companions);
    engine.setMap(map, 1, Object.assign({ bossId, difficulty: opts.difficulty || 'heroic', formalMode: true, oaths: opts.oaths || [] }, blessings ? { rush: rushCfg(blessings, opts.rush) } : {}));
    return stage(engine, opts.dist);
}

/** 主角貼到王旁邊，預設關掉王的普攻與施法、主角的自動攻擊，只看指定機制 */
function stage(engine, dist = 1.6) {
    const boss = engine.state.mobs[0];
    engine.player.u = boss.u;
    engine.player.v = boss.v + dist;
    engine.state.autoAttack = false;
    boss.state = 'ATTACK';
    boss.attackCd = 1e9;
    boss.castCd = 1e9;
    engine.drainEvents();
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

/** 同種子比較：唯一差別是有沒有這張祝福 */
const pair = (bossId, blessing, opts, measure) => [measure(hall(bossId, [], opts)), measure(hall(bossId, [blessing], opts))];

const hit = ({ engine, boss }, dmg, meta) => {
    const hp = boss.hp;
    engine.damageMob(boss, dmg, meta);
    return hp - boss.hp;
};

test('祝福鍵值與引擎中性值同源；快照與戰術狀態帶連戰資訊', () => {
    const h = hall('kurt', null);
    assert.deepEqual(h.engine.state.bossHall.rushMods, HALL.aggregateRushBlessings([]));
    assert.deepEqual([h.engine.getSnapshot().rush, h.engine.getTacticalState().rush], [null, null]);
    const ids = ['bless_holy_aegis', 'bless_vamp_strike'];
    const r = hall('kurt', ids).engine;
    const view = { runId: 'run_t', rushId: 'trio', stageIndex: 1, stageTotal: 3, blessings: ids };
    assert.deepEqual(r.getSnapshot().rush, view);
    assert.deepEqual(r.getTacticalState().rush, view);
    r.getSnapshot().rush.blessings.push('x');
    assert.deepEqual(r.getSnapshot().rush.blessings, ids, '外部改快照不影響引擎');
});

test('破綻延時：真實斷招開出 4.5 秒破綻、傷害 1.75 倍', () => {
    const probe = ({ engine, boss, player }) => {
        boss.castCd = 0;
        run(engine, 0.2);
        assert.ok(boss.castState);
        boss.castCd = 1e9;
        player.v = boss.v + 1.2;
        const slot = COMBAT.getInterruptSlotForClass(engine.getHotbarSkills()).slot;
        assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot }).ok, true);
        const ev = ofType(engine.drainEvents(), 'boss_cast_interrupted')[0];
        const left = boss.staggerUntil - engine.state.simTimeSec;
        const dmg = hit({ engine, boss }, 1000);
        run(engine, ev.staggerSec - 0.1);
        const late = hit({ engine, boss }, 1000);
        run(engine, 0.2);
        return [ev.staggerSec, ev.staggerMult, +left.toFixed(3), dmg, late, hit({ engine, boss }, 1000)];
    };
    const [a, b] = pair('dk', 'bless_stagger_ext', { dist: 1.2 }, probe);
    assert.deepEqual(a, [3, 1.5, 3, 1500, 1500, 1000]);
    assert.deepEqual(b, [4.5, 1.75, 4.5, 1750, 1750, 1000]);
});

test('破甲重擊：部位累積 1.65 倍，王實際扣血不變，非破綻期間仍不累積', () => {
    const [a, b] = pair('dk', 'bless_part_breaker', {}, (h) => {
        hit(h, 1000);
        const idle = h.boss.partBreak.dmg;
        h.boss.staggerUntil = h.engine.state.simTimeSec + 3;
        return [idle, hit(h, 1000), h.boss.partBreak.dmg];
    });
    assert.deepEqual(a, [0, 1500, 1500]);
    assert.deepEqual(b, [0, 1500, 2475]);
});

test('嗜血吸血：依實際傷害 5% 回血、單次上限 90、滿血與同伴攻擊不觸發、不動藥水冷卻', () => {
    const heal = (h, dmg, meta, hp = 1000) => {
        h.player.hp = hp;
        h.engine.damageMob(h.boss, dmg, meta);
        return h.player.hp - hp;
    };
    const h = hall('dk', ['bless_vamp_strike']);
    assert.deepEqual([heal(h, 1000), heal(h, 1790), heal(h, 5000), heal(h, 19)], [50, 89, 90, 0]);
    const evs = h.engine.drainEvents();
    assert.deepEqual(ofType(evs, 'player_lifesteal').map((e) => e.amount), [50, 89, 90]);
    assert.equal(ofType(evs, 'player_heal').length, 0, '不可借用補血事件，否則每下都播治癒術');
    assert.equal(heal(h, 1000, null, h.player.mhp), 0);
    assert.equal(heal(h, 1000, null, h.player.mhp - 7), 7, '不超過滿血');
    assert.equal(heal(h, 1000, { sourceUid: 'm0' }), 0);
    assert.ok(!(h.player.skillCds.item_red_pot > 0));
    h.boss.hp = 200;
    assert.equal(heal(h, 99999), 10, '溢傷不算');
    const [a, b] = pair('dk', 'bless_vamp_strike', { stats: { meleeDmg: 400, hpRegen: 0 }, dist: 1.2 }, (x) => {
        x.engine.dispatchCommand({ type: 'select_mob', mobUid: x.boss.uid });
        x.engine.state.autoAttack = true;
        x.player.hp = 1000;
        const evs2 = run(x.engine, 3);
        assert.ok(ofType(evs2, 'player_attack').length > 2);
        return [x.player.hp, ofType(evs2, 'player_lifesteal').reduce((s, e) => s + e.amount, 0)];
    });
    assert.equal(a[1], 0);
    assert.ok(b[1] > 0 && b[0] - a[0] === b[1], '真實普攻也會回血');
    const dead = hall('dk', ['bless_vamp_strike']);
    dead.player.dead = true;
    dead.player.hp = 0;
    dead.engine.damageMob(dead.boss, 1000);
    assert.equal(dead.player.hp, 0, '陣亡不回血');
});

test('魔力湧泉：每秒多回 14 MP；技能冷卻 ×0.82，藥水與卷軸冷卻不變', () => {
    const [a, b] = pair('dk', 'bless_mana_spring', {}, (h) => {
        h.player.mp = 100;
        run(h.engine, 5);
        return h.player.mp;
    });
    near(b - a, 70, 1e-6, '五秒多回的魔力');
    const cds = (h) => {
        h.player.mp = 9000;
        h.engine.dispatchCommand({ type: 'select_mob', mobUid: h.boss.uid });
        const out = {};
        for (const id of ['sk_heal1', 'sk_shield', 'sk_royal_callally', 'sk_royal_precise', 'sk_lightarrow', 'item_red_pot', 'item_speed_pot']) {
            const slot = h.engine.getHotbarSkills().find((s) => s.id === id);
            const r = h.engine.dispatchCommand({ type: 'use_hotbar', skillId: id });
            if (!r.ok) { assert.ok(!slot && !COMBAT.SKILL_DEFS[id], `${id} ${r.reason}`); continue; }
            out[id] = h.player.skillCds[id];
        }
        h.engine.dispatchCommand({ type: 'recall' });
        out.recall = h.player.skillCds.item_home_scroll;
        return out;
    };
    const [c, d] = pair('dk', 'bless_mana_spring', { dist: 1.2 }, cds);
    assert.deepEqual([c.sk_heal1, c.sk_shield, c.sk_royal_callally, c.item_red_pot, c.recall], [1.5, 1, 5.5, 0.5, 2]);
    assert.ok(Object.keys(c).length >= 6);
    for (const id of Object.keys(c)) near(d[id], c[id] * (id.startsWith('sk_') ? 0.82 : 1), 1e-9, id);
});

test('瞬步號令：瞬移、護盾、散開冷卻 ×0.7，事件與戰術狀態一致', () => {
    const [a, b] = pair('dk', 'bless_tactical_haste', { companions: [merc(0)] }, ({ engine, player }) => {
        assert.equal(engine.dispatchCommand({ type: 'cast_tactical_shield' }).ok, true);
        const sc = engine.dispatchCommand({ type: 'squad_scatter' });
        assert.equal(engine.dispatchCommand({ type: 'use_teleport_scroll', dirU: 0, dirV: 1 }).ok, true);
        const evs = engine.drainEvents();
        const tac = engine.getTacticalState();
        assert.equal(ofType(evs, 'player_shield')[0].cdSec, player.skillCds.tactical_shield);
        assert.equal(ofType(evs, 'squad_scatter')[0].cdSec, sc.cdSec);
        near(tac.squadScatter.cdSec, sc.cdSec, 1e-9, '散開');
        return [tac.teleportScroll.cdSec, tac.tacticalShield.cdSec, sc.cdSec];
    });
    assert.deepEqual(a, [4, 22, 4.5]);
    [2.8, 15.4, 3.15].forEach((v, i) => near(b[i], v, 1e-9, '冷卻'));
});

test('神聖庇護：普攻、紅圈、英雄保底、持續傷害全部 ×0.82，同伴同樣受惠', () => {
    const cut = (x) => Math.max(1, Math.round(x * 0.82));
    const same = (a, b, msg) => {
        assert.ok(a.length > 0 && a.length === b.length, `${msg} 樣本 ${a.length}／${b.length}`);
        a.forEach((v, i) => assert.equal(b[i], cut(v), msg));
    };
    // 普攻：事件顯示與實際扣血要一致
    const atk = (h) => {
        const evs = run(h.engine, 30, () => { h.boss.attackCd = Math.min(h.boss.attackCd, 0.6); h.boss.castCd = 1e9; });
        const shown = ofType(evs, 'mob_attack').filter((e) => e.hit).map((e) => e.dmg);
        assert.deepEqual(evs.filter((e) => e.type === 'damage_number' && e.target !== 'mob').map((e) => e.dmg), shown);
        return shown;
    };
    same(...pair('dk', 'bless_holy_aegis', {}, atk), '主角普攻');
    same(...pair('dk', 'bless_holy_aegis', { companions: [merc(0, { aggroWeight: 1e6 })] }, (h) => {
        const evs = run(h.engine, 20, () => { h.boss.attackCd = Math.min(h.boss.attackCd, 0.6); h.boss.castCd = 1e9; });
        return ofType(evs, 'mob_attack').filter((e) => e.hit && e.targetType === 'companion').map((e) => e.dmg);
    }), '同伴普攻');

    const cast = (h, target, cycle = 0) => {
        h.boss.castCycle = cycle;
        h.boss.castCd = 0;
        h.boss.massCancelReadyAt = 1e9;
        const evs = run(h.engine, 6, () => { if (h.boss.castState) h.boss.castCd = 1e9; });
        return target === 'cast' ? ofType(evs, 'boss_cast_hit').map((e) => e.dmg) : evs.filter((e) => e.type === 'damage_number' && e.target === target).map((e) => e.dmg);
    };
    same(...pair('dk', 'bless_holy_aegis', { difficulty: 'authentic' }, (h) => cast(h, 'cast')), '真身紅圈');
    assert.deepEqual(pair('dk', 'bless_holy_aegis', {}, (h) => cast(h, 'cast')), [[160000], [131200]], '英雄最大生命保底');
    same(...pair('dk', 'bless_holy_aegis', { companions: [merc(0)] }, (h) => {
        const c = h.engine.getCompanions()[0];
        c.u = h.player.u; c.v = h.player.v;
        return cast(h, 'companion');
    }), '同伴紅圈');
    // 岩漿流星雨＋灼燒
    const [m, n] = pair('giltas', 'bless_holy_aegis', { dist: 3.3 }, (h) => cast(h, 'player'));
    assert.ok(m.length > 1, '有持續傷害');
    same(m, n, '灼燒');
    // 最低 1
    const weak = hall('dk', ['bless_holy_aegis'], { stats: { dr: 99999, dmgReduceMult: 0.0001 }, difficulty: 'authentic' });
    assert.ok(cast(weak, 'cast').every((d) => d >= 1));
    // 反彈傷害
    const wall = (h) => {
        h.boss.guardUntil = h.engine.state.simTimeSec + 3;
        h.engine.damageMob(h.boss, 1000, { melee: true });
        const [e] = ofType(h.engine.drainEvents(), 'boss_stance_reflect');
        assert.equal(h.player.mhp - h.player.hp, e.dmg);
        return e.dmg;
    };
    assert.deepEqual(pair('kurt', 'bless_holy_aegis', {}, wall), [250, 205]);
});

test('狂戰血氣：暴擊率 +15、最終傷害 ×1.2，只作用於主角且不寫回角色數值', () => {
    assert.deepEqual(pair('dk', 'bless_berserk_fury', {}, (h) => [hit(h, 1000), hit(h, 1000, { sourceUid: 'm0' })]), [[1000, 1000], [1200, 1000]]);
    const crits = (skillId) => (h) => {
        const before = [h.player.meleeCrit, h.player.rangedCrit, h.player.magicCrit, h.player.finalDmgMult];
        h.engine.dispatchCommand({ type: 'select_mob', mobUid: h.boss.uid });
        h.engine.state.autoAttack = !skillId;
        const evs = run(h.engine, 20, () => {
            h.boss.hp = h.boss.maxHp;
            h.player.mp = 9000;
            if (skillId) { h.player.skillCds[skillId] = 0; assert.equal(h.engine.dispatchCommand({ type: 'use_hotbar', skillId }).ok, true); }
        });
        assert.deepEqual([h.player.meleeCrit, h.player.rangedCrit, h.player.magicCrit, h.player.finalDmgMult], before);
        const hits = evs.filter((e) => e.type === 'damage_number' && e.target === 'mob' && e.hit && !e.graze);
        assert.ok(hits.length > 15);
        return hits.filter((e) => e.crit).length / hits.length;
    };
    // 85% + 15% = 必暴，不靠統計猜測
    const cases = [
        ['普攻', null, { meleeCrit: 85 }],
        ['遠程普攻', null, { cls: 'elf', isRanged: true, rangedCrit: 85, meleeCrit: 0 }],
        ['大招', 'sk_shock_stun', { meleeCrit: 85 }],
        ['多段箭', 'sk_elf_triple', { cls: 'elf', isRanged: true, rangedCrit: 85 }],
        ['法術', 'sk_lightarrow', { cls: 'mage', magicCrit: 85, int: 18 }]
    ];
    for (const [label, skillId, stats] of cases) {
        const [a, b] = pair('dk', 'bless_berserk_fury', { dist: 1.2, stats }, crits(skillId));
        assert.ok(a < 0.95 && a > 0.7, `${label} 原暴擊率 ${a}`);
        // 多段箭的落空與擦傷沒有標記（天生約 5% 不會暴擊），其餘必須全暴
        if (skillId === 'sk_elf_triple') assert.ok(b > 0.92 && b - a > 0.1, `${label} ${a} → ${b}`);
        else assert.equal(b, 1, label);
    }
});

test('血盟誓師：同伴傷害 ×1.35，主角傷害不變', () => {
    const comps = [merc(0), merc(1, { attackKind: 'mage' }), merc(2, { kind: 'pet' })];
    const [a, b] = pair('dk', 'bless_ally_rally', { companions: comps }, (h) => {
        h.engine.getCompanions().forEach((c, i) => { c.u = h.boss.u + i - 1; c.v = h.boss.v + 1.2; });
        h.engine.dispatchCommand({ type: 'select_mob', mobUid: h.boss.uid });
        const evs = run(h.engine, 10, () => { h.boss.hp = h.boss.maxHp; });
        const strikes = ofType(evs, 'companion_attack').filter((e) => e.hit);
        assert.deepEqual(evs.filter((e) => e.type === 'damage_number' && e.target === 'mob' && e.hit).map((e) => e.dmg), strikes.map((e) => e.dmg));
        return { strikes, own: hit(h, 1000) };
    });
    assert.equal(new Set(a.strikes.map((e) => e.compUid)).size, 3);
    assert.equal(a.strikes.length, b.strikes.length);
    a.strikes.forEach((e, i) => assert.equal(b.strikes[i].dmg, Math.round(e.dmg * 1.35)));
    assert.deepEqual([a.own, b.own], [1000, 1000]);
});

test('白水補給：斷水誓約限飲 5 → 8 瓶；沒立誓維持不限', () => {
    const drink = ({ engine, player }) => {
        let n = 0;
        for (; n < 20; n++) {
            player.skillCds.item_red_pot = 0;
            player.hp = 1000;
            const r = engine.dispatchCommand({ type: 'use_hotbar', skillId: 'item_red_pot' });
            if (!r.ok) { assert.equal(r.reason, 'oath_potion_limit'); break; }
        }
        return n;
    };
    const oaths = ['oath_frost_flask'];
    assert.deepEqual(pair('dk', 'bless_elixir_refill', { oaths }, (h) => [h.engine.getSnapshot().oathPotionLimit, h.engine.getSnapshot().oathPotionLeft, drink(h)]), [[5, 5, 5], [8, 8, 8]]);
    assert.deepEqual(pair('dk', 'bless_elixir_refill', {}, (h) => [h.engine.getSnapshot().oathPotionLimit, drink(h)]), [[0, 20], [0, 20]]);
});

test('離開連戰後祝福全部歸零，數值與從沒打過連戰的引擎相同', () => {
    const probe = (h) => {
        h.player.hp = 1000;
        h.player.mp = 9000;
        h.player.skillCds = {};
        h.boss.staggerUntil = h.engine.state.simTimeSec + 1;
        const dealt = hit(h, 1000);
        const part = h.boss.partBreak.dmg;
        h.boss.staggerUntil = 0;
        h.engine.dispatchCommand({ type: 'cast_tactical_shield' });
        h.engine.dispatchCommand({ type: 'use_hotbar', skillId: 'sk_shield' });
        return [dealt, part, h.player.hp, h.player.skillCds.tactical_shield, h.player.skillCds.sk_shield, h.engine.getSnapshot().oathPotionLimit];
    };
    const map = MAPS.createBossHallArena('dk', 777);
    const base = { bossId: 'dk', difficulty: 'heroic', formalMode: true, oaths: ['oath_frost_flask'] };
    const clean = probe(hall('dk', null, { oaths: base.oaths }));
    assert.deepEqual(clean, [1500, 1500, 1000, 22, 1, 5]);
    for (const next of [base, { ...base, rush: null }, { ...base, rush: rushCfg(HALL.RUSH_BLESSING_ORDER, { rushId: 'nope' }) }]) {
        const { engine } = hall('kurt', [...HALL.RUSH_BLESSING_ORDER], { oaths: base.oaths });
        assert.equal(engine.state.bossHall.rushMods.finalDmgMult, 1.2);
        engine.setMap(map, 1, next);
        assert.equal(engine.state.bossHall.rush, null);
        assert.deepEqual(engine.state.bossHall.rushMods, NEUTRAL);
        assert.deepEqual(probe(stage(engine)), clean);
        engine.settleMobKill(engine.state.mobs[0]);
        assert.equal(ofType(engine.drainEvents(), 'boss_hall_cleared')[0].report.rush, null);
    }
    // 不帶設定重進殿堂、或回到野外
    for (const m of [map, MAPS.createTalkingIslandOutskirts(1)]) {
        const { engine } = hall('kurt', [...HALL.RUSH_BLESSING_ORDER]);
        engine.setMap(m, 1);
        assert.deepEqual([engine.state.bossHall.rushMods, engine.getSnapshot().rush], [NEUTRAL, null]);
    }
    const { engine } = hall('kurt', []);
    engine.setMap(MAPS.createTalkingIslandOutskirts(1), 1, { rush: rushCfg(['bless_berserk_fury'], { carryVitals: { hp: 5 } }) });
    assert.equal(engine.getSnapshot().rush, null, '野外不成立連戰');
    assert.equal(engine.player.hp, engine.player.mhp, '野外不套用跨關血量');
});

// ---- 5. 跨關流程 ----

test('三連戰：殘血殘魔藥水跨關保留、祝福逐關累積、最後一關標記、全通入帳', async () => {
    const spec = HALL.BOSS_RUSH_CATALOG.trio;
    const live = hero();
    const { bridge } = await rig(live);
    const { engine } = hall('blackelder', null, { stats: { mhp: 5000, mmp: 800 } });
    const { player } = engine;
    const blessings = [];
    let carry = null;
    spec.bosses.forEach((bossId, i) => {
        engine.setMap(MAPS.createBossHallArena(bossId, 777), 1, {
            bossId, difficulty: 'heroic', formalMode: true, oaths: [],
            rush: { runId: 'run_full', rushId: 'trio', stageIndex: i, stageTotal: 3, blessings: [...blessings], carryVitals: carry }
        });
        if (carry) assert.deepEqual([player.hp, player.mp, player.potions], [1234 + i, 56 + i, 7 - i], `第 ${i + 1} 關`);
        const boss = engine.state.mobs[0];
        assert.equal(boss.bossId, bossId);
        player.lv = 100; // 避免升級補滿血干擾跨關數值
        engine.drainEvents();
        engine.damageMob(boss, 1e9);
        const evs = engine.drainEvents();
        assert.equal(bridge.commitKillEvent(ofType(evs, 'mob_killed')[0]).ok, true);
        assert.deepEqual(ofType(evs, 'boss_hall_cleared')[0].report.rush, {
            runId: 'run_full', rushId: 'trio', stageIndex: i, stageTotal: 3, isFinalStage: i === 2, blessings: [...blessings]
        });
        blessings.push(['bless_holy_aegis', 'bless_ally_rally', ''][i]);
        carry = { hp: 1234 + i + 1 + 0.6, mp: 56 + i + 1 + 0.6, potions: 7 - i - 1 };
    });
    const before = { ...live.modBossSigils.counts };
    const res = bridge.grantRushBonusSigils('run_full', HALL.computeRushClearBonusMap('trio', 'heroic', true));
    assert.equal(res.totalGranted, 6);
    for (const id of spec.bosses) assert.equal(live.modBossSigils.counts[id], before[id] + 2);
    assert.equal(JSON.stringify(live).includes('bless_'), false, '祝福不進角色存檔');
});

test('跨關數值夾在合理範圍；缺欄位維持原狀', () => {
    const enter = (carryVitals, blessings = []) => {
        const { player } = hall('dk', blessings, { stats: { mhp: 500, mmp: 100, potions: 9 }, rush: { carryVitals } });
        return [player.hp, player.mp, player.potions];
    };
    assert.deepEqual(enter(null), [500, 100, 9]);
    assert.deepEqual(enter({ hp: 0, mp: -5, potions: 0 }), [1, 0, 0]);
    assert.deepEqual(enter({ hp: 9999, mp: 9999, potions: null }), [500, 100, 9]);
    assert.deepEqual(enter({ hp: undefined, mp: NaN }), [500, 100, 9]);
    assert.deepEqual(enter({ hp: 120.9, mp: 33.9 }), [120, 33, 9]);
});

test('中途陣亡：失敗戰報帶正確關次', () => {
    const { engine, player, boss } = hall('baphomet', ['bless_holy_aegis'], { stats: { mhp: 300 } });
    player.hp = 1;
    boss.attackCd = 0;
    const evs = run(engine, 20, () => { boss.castCd = 1e9; });
    const [fail] = ofType(evs, 'boss_hall_failed');
    assert.deepEqual(fail.report.rush, { runId: 'run_t', rushId: 'trio', stageIndex: 1, stageTotal: 3, isFinalStage: false, blessings: ['bless_holy_aegis'] });
    assert.equal(ofType(evs, 'boss_hall_cleared').length, 0);
    const solo = hall('baphomet', null, { stats: { mhp: 300 } });
    solo.player.hp = 1;
    solo.boss.attackCd = 0;
    assert.equal(ofType(run(solo.engine, 20), 'boss_hall_failed')[0].report.rush, null);
});

test('克特架勢同歸於盡：主角 1 HP、克特 5 HP，整場只結算一次', () => {
    const duel = (rush, bossHp, bossDmg) => {
        const h = hall('kurt', rush);
        h.player.hp = 1;
        h.boss.hp = bossHp;
        h.boss.guardUntil = h.engine.state.simTimeSec + 3;
        h.engine.damageMob(h.boss, bossDmg, { melee: true });
        return { ...h, evs: h.engine.drainEvents() };
    };
    const count = (evs, ...types) => types.map((t) => ofType(evs, t).length);
    const all = ['player_death', 'boss_hall_failed', 'mob_killed', 'boss_hall_cleared'];
    for (const rush of [[], null]) {
        const win = duel(rush, 5, 1000);
        assert.deepEqual(count(win.evs, ...all), [0, 0, 1, 1], '最後一擊打死克特：不反彈、算過關');
        assert.deepEqual([win.player.dead, win.player.hp, win.engine.state.bossHall.settled], [false, 1, true]);
        // 架勢減傷 75%：16 只剩 4，差 1 滴打不死
        const lose = duel(rush, 5, 16);
        assert.deepEqual(count(lose.evs, ...all), [1, 1, 0, 0], '沒打死：反彈致死、算敗退');
        assert.equal(lose.boss.hp, 1);
        // 敗退後同伴補掉克特：王倒地，但不翻盤、不給收益
        lose.engine.damageMob(lose.boss, 1000, { sourceUid: 'm0' });
        const after = lose.engine.drainEvents();
        assert.deepEqual(count(after, ...all), [0, 0, 1, 0]);
        const [k] = ofType(after, 'mob_killed');
        assert.deepEqual([k.noLoot, k.exp, k.gold, k.drops.length, k.sigilGrant], [true, 0, 0, 0, null]);
        assert.equal(lose.boss.state, COMBAT.MOB_STATES.DEAD);
        // 重新進場就是新的一場
        lose.engine.setMap(MAPS.createBossHallArena('kurt', 777), 1, { bossId: 'kurt', difficulty: 'heroic', formalMode: true });
        assert.deepEqual([lose.engine.state.bossHall.settled, lose.engine.state.bossHall.defeated], [false, false]);
        lose.player.dead = false;
        lose.engine.drainEvents();
        lose.engine.damageMob(lose.engine.state.mobs[0], 1e9);
        const again = lose.engine.drainEvents();
        assert.deepEqual(count(again, 'mob_killed', 'boss_hall_cleared'), [1, 1]);
        assert.equal(ofType(again, 'mob_killed')[0].noLoot, false);
    }
});

test('失鎖或擊殺編號被其他引擎登記過：王照樣倒地結算，寫入由橋接擋下', async () => {
    const player = hero();
    const { bridge, runtime } = await rig(player);
    // 寫入鎖還在手上、但輪次已被另一個分頁推進
    const stale = { ...runtime, getStatus: () => ({ ...runtime.getStatus(), isWriter: true, epochCurrent: false }), claimEventOnce: () => false };
    const map = MAPS.createBossHallArena('kurt', 777);
    const mk = (rt) => {
        const engine = COMBAT.createCombatEngine({ map, iso: ISO, runtime: rt, seed: 9, liveSyncMode: true, sessionTag: 'same', playerStats: { cls: 'royal', lv: 75 } });
        engine.setMap(map, 1, { bossId: 'kurt', difficulty: 'heroic', formalMode: true });
        engine.drainEvents();
        engine.damageMob(engine.state.mobs[0], 1e9, { sourceUid: 'm0' });
        assert.deepEqual([engine.state.mobs[0].hp, engine.state.mobs[0].state], [0, COMBAT.MOB_STATES.DEAD]);
        const evs = engine.drainEvents();
        assert.equal(ofType(evs, 'boss_hall_cleared').length, 1);
        return ofType(evs, 'mob_killed')[0];
    };
    mk(stale);
    // 兩個引擎共用同一個執行環境、擊殺編號相同：正式收益只入帳一次
    const [a, b] = [mk(runtime), mk(runtime)];
    assert.equal(a.killEventId, b.killEventId);
    assert.equal(bridge.commitKillEvent(a).ok, true);
    const gold = player.gold;
    assert.equal(bridge.commitKillEvent(b).ok, false);
    assert.equal(player.gold, gold);
});

test('敗退戰報帶本場誓約（複本）與連戰資訊', () => {
    const oaths = ['oath_frost_flask'];
    for (const rush of [['bless_holy_aegis'], null]) {
        const { engine, player, boss } = hall('kurt', rush, { oaths });
        player.hp = 1;
        boss.guardUntil = engine.state.simTimeSec + 3;
        engine.damageMob(boss, 1000, { melee: true });
        const [fail] = ofType(engine.drainEvents(), 'boss_hall_failed');
        assert.deepEqual(fail.report.oaths, oaths);
        assert.equal(!!fail.report.rush, !!rush);
        fail.report.oaths.push('x');
        assert.deepEqual(engine.state.bossHall.oaths, oaths);
    }
});

test('過關後殘留的灼燒不會再把主角燒死', () => {
    for (const rush of [[], null]) {
        const { engine, player, boss } = hall('giltas', rush);
        Object.assign(player, { hp: 5, burnUntil: engine.state.simTimeSec + 5, burnTickDmg: 999, burnNextAt: engine.state.simTimeSec, burnSource: boss.name });
        engine.damageMob(boss, 1e9);
        const evs = [...engine.drainEvents(), ...run(engine, 6)];
        assert.equal(ofType(evs, 'boss_hall_cleared').length, 1);
        assert.equal(ofType(evs, 'boss_hall_failed').length, 0);
        assert.equal(player.dead, false);
    }
});

test('橋接匯出 canEnterLive / canWriteLive 並於失鎖或沙盒正確攔截', async () => {
    let sandboxOn = false;
    const { bridge, runtime } = await rig(hero({ lv: 80, gold: 100000 }), { sandboxRules: { isActive: () => sandboxOn } }, false);
    assert.equal(typeof bridge.canEnterLive, 'function');
    assert.equal(typeof bridge.canWriteLive, 'function');
    assert.equal(bridge.canEnterLive().ok, true);
    assert.equal(bridge.canWriteLive().reason, 'sandbox_mode');

    await bridge.enableLiveSync({ skipSnapshot: true });
    assert.equal(bridge.canWriteLive().ok, true);

    sandboxOn = true;
    assert.equal(bridge.canEnterLive().reason, 'sandbox_active');
    assert.equal(bridge.canWriteLive().reason, 'sandbox_active');

    sandboxOn = false;
    runtime.releaseWriterLock();
    assert.equal(bridge.canEnterLive().ok, false);
    assert.equal(bridge.canWriteLive().ok, false);
});

test('commitKillEvent 頭目／印記強制落盤失敗時完整回滾不誤報成功', async () => {
    const livePlayer = hero({ lv: 80, gold: 5000, exp: 100, inv: [{ id: 'pot_red', cnt: 10 }] });
    let allowSave = false;
    const { bridge } = await rig(livePlayer, {
        gainItem: (id, cnt) => { livePlayer.inv.push({ id, cnt }); return { id, cnt }; },
        saveGame: () => allowSave
    }, true);

    const rFail = bridge.commitKillEvent({
        killEventId: 'k_fail_1',
        mobName: '黑長者',
        mobLv: 50,
        boss: true,
        exp: 2500,
        gold: 1000,
        drops: [{ id: 'w_sword', count: 1 }],
        sigilGrant: { bossId: 'blackelder', count: 2 }
    });
    assert.equal(rFail.ok, false);
    assert.equal(rFail.reason, 'save_failed');
    assert.equal(livePlayer.exp, 100);
    assert.equal(livePlayer.gold, 5000);
    assert.equal(livePlayer.inv.length, 1);
    assert.equal(livePlayer.modBossSigils?.counts?.blackelder, undefined);

    allowSave = true;
    const rOk = bridge.commitKillEvent({
        killEventId: 'k_ok_2',
        mobName: '黑長者',
        mobLv: 50,
        boss: true,
        exp: 2500,
        gold: 1000,
        drops: [{ id: 'w_sword', count: 1 }],
        sigilGrant: { bossId: 'blackelder', count: 2 }
    });
    assert.equal(rOk.ok, true);
    assert.equal(livePlayer.modBossSigils.counts.blackelder, 2);
});

test('帳本 restoreRushStageClaim / restoreRushModeTicket / restoreRushTicket 雙向對稱還原', () => {
    const mem = new Map();
    const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
    const ledger = HALL.createBossHallLedger(storage);
    const t0 = Date.UTC(2026, 11, 26, 12, 0, 0);

    const cRes = ledger.recordRushStageClaim('trio', t0);
    assert.equal(cRes.ok, true);
    assert.equal(cRes.prevLastFormalClearAt, 0);
    assert.ok(ledger.getRushCooldownLeftSec('trio', t0 + 1000) > 1700);
    assert.equal(ledger.restoreRushStageClaim('trio', cRes.prevLastFormalClearAt), true);
    assert.equal(ledger.getRushCooldownLeftSec('trio', t0 + 1000), 0);

    const tk = ledger.consumeRushModeTicket('trio', t0);
    assert.equal(tk.ok, true);
    assert.equal(tk.dailyRushCount, 1);
    assert.equal(ledger.restoreRushModeTicket('trio', tk.prevSnapshot), true);
    assert.equal(ledger.getRushRecord('trio').dailyRushCount, 0);

    const stk = ledger.consumeRushTicket('blackelder', t0);
    assert.equal(stk.ok, true);
    assert.equal(stk.dailyRushCount, 1);
    assert.equal(ledger.restoreRushTicket('blackelder', stk.prevSnapshot), true);
    assert.equal(ledger.getBossRecord('blackelder').dailyRushCount, 0);
});

test('P0-A：頭目跨級擊殺落盤失敗時完整還原 statPts、hp/mhp、mp/mmp 等所有升級副作用', async () => {
    const livePlayer = hero({ lv: 84, statPts: 2, hp: 500, mhp: 1963, mp: 10, mmp: 306, exp: 999, gold: 5000 });
    const { bridge } = await rig(livePlayer, {
        checkLevelUp: () => {
            livePlayer.lv = 85;
            livePlayer.statPts += 1;
            livePlayer.mhp = 1986.5;
            livePlayer.hp = 1986.5;
            livePlayer.mmp = 309;
            livePlayer.mp = 309;
        },
        saveGame: () => false
    }, true);

    const res = bridge.commitKillEvent({
        killEventId: 'k_lvup_fail',
        mobName: '黑長者',
        mobLv: 50,
        boss: true,
        exp: 2500,
        gold: 1000,
        drops: [],
        sigilGrant: { bossId: 'blackelder', count: 2 }
    });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'save_failed');
    assert.equal(livePlayer.lv, 84);
    assert.equal(livePlayer.statPts, 2);
    assert.equal(livePlayer.hp, 500);
    assert.equal(livePlayer.mhp, 1963);
    assert.equal(livePlayer.mp, 10);
    assert.equal(livePlayer.mmp, 306);
    assert.equal(livePlayer.modBossSigils, undefined);
});

test('P0-B：帳本還原二次寫檔失敗時透過記憶體補償不空鎖冷卻、不多算急襲次數，恢復後自動落盤', () => {
    const mem = new Map();
    let failWrite = false;
    const storage = {
        getItem: (k) => mem.get(k) ?? null,
        setItem: (k, v) => { if (failWrite) throw new Error('QuotaExceededError'); mem.set(k, v); },
        removeItem: (k) => mem.delete(k)
    };
    const ledger = HALL.createBossHallLedger(storage);
    const t0 = Date.UTC(2026, 11, 26, 12, 0, 0);

    const cRes = ledger.recordRushStageClaim('trio', t0);
    const tkRes = ledger.consumeRushModeTicket('trio', t0);
    const sTkRes = ledger.consumeRushTicket('blackelder', t0);
    assert.equal(cRes.ok && tkRes.ok && sTkRes.ok, true);

    // 模擬還原寫回時磁碟剛好也滿（雙重故障）
    failWrite = true;
    assert.equal(ledger.restoreRushStageClaim('trio', cRes.prevLastFormalClearAt), false);
    assert.equal(ledger.restoreRushModeTicket('trio', tkRes.prevSnapshot), false);
    assert.equal(ledger.restoreRushTicket('blackelder', sTkRes.prevSnapshot), false);

    // 當下讀取仍保證不空鎖冷卻、不多算次數
    assert.equal(ledger.getRushCooldownLeftSec('trio', t0 + 1000), 0);
    assert.equal(ledger.getRushRecord('trio').dailyRushCount, 0);
    assert.equal(ledger.getBossRecord('blackelder').dailyRushCount, 0);

    // 儲存空間恢復後再讀，自動把補償落盤到磁碟
    failWrite = false;
    assert.equal(ledger.getRushCooldownLeftSec('trio', t0 + 1000), 0);
    const freshLedger = HALL.createBossHallLedger(storage);
    assert.equal(freshLedger.getRushCooldownLeftSec('trio', t0 + 1000), 0);
    assert.equal(freshLedger.getRushRecord('trio').dailyRushCount, 0);
    assert.equal(freshLedger.getBossRecord('blackelder').dailyRushCount, 0);
});

test('P1-A：enableLiveSync 等待非同步快照期間失鎖時拒絕開啟正式互通', async () => {
    let releaseSnap;
    const snapPromise = new Promise((resolve) => { releaseSnap = resolve; });
    const { bridge, runtime } = await rig(hero({ lv: 80 }), {
        snapshots: { createSnapshot: () => snapPromise }
    }, false);

    const pendingEnable = bridge.enableLiveSync();
    runtime.releaseWriterLock();
    releaseSnap({ ok: true, id: 'snap_1' });
    const res = await pendingEnable;
    assert.equal(res.ok, false);
    assert.equal(bridge.getStats().liveSyncEnabled, false);
});
