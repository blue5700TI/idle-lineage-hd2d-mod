import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const HALL = require('../../rpg/rpg-boss-hall.js');
const CHRON = require('../../rpg/rpg-scene-chronicle.js');

const ROOT = new URL('../../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, ROOT), 'utf8');
const SRC = read('rpg/rpg-scene-chronicle.js');

/** 真實原版 DB.items 與 SIG1 拆封函式，不用手抄假表 */
const CORE = (() => {
    const ctx = { console: { log() {}, warn() {}, error() {} }, setTimeout() {}, setInterval() {} };
    ctx.window = ctx;
    ctx.document = { getElementById: () => null, querySelector: () => null, addEventListener() {} };
    ctx.localStorage = { getItem: () => null, setItem() {} };
    vm.createContext(ctx);
    vm.runInContext(read('js/00-data.js'), ctx, { filename: 'js/00-data.js' });
    return { items: JSON.parse(vm.runInContext('JSON.stringify(DB.items)', ctx)), unwrap: ctx._saveUnwrap };
})();
const ITEMS = CORE.items;

const ORDER = [...HALL.BOSS_ORDER];
const FOCUS_IDS = [...new Set(ORDER.flatMap((id) => Object.keys(HALL.SIGIL_EXCHANGE_COSTS[id])))];

function memoryStorage(seed = {}) {
    const disk = new Map(Object.entries(seed));
    return {
        disk,
        writes: 0,
        getItem: (k) => (disk.has(k) ? disk.get(k) : null),
        setItem(k, v) { this.writes++; disk.set(k, String(v)); },
        removeItem(k) { this.writes++; disk.delete(k); }
    };
}

const snap = (over = {}) => CHRON.buildChronicleSnapshot({ bossHallApi: HALL, dbItems: ITEMS, ...over });
const medal = (s, id) => s.medals.find((m) => m.id === id);
const unlockedIds = (s) => s.medals.filter((m) => m.unlocked).map((m) => m.id);
const clears = (ids, rec) => ({ bosses: Object.fromEntries(ids.map((id) => [id, rec])) });
const bag = (ids) => ({ cls: 'royal', inv: ids.map((id) => ({ id })) });

/** 測試期間掛上假的 localStorage，結束後還原 */
function withLocalStorage(storage, fn) {
    const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
    try { return fn(); } finally {
        if (old) Object.defineProperty(globalThis, 'localStorage', old);
        else delete globalThis.localStorage;
    }
}

// ---- 1. 模組規範 ----

test('模組：零 Emoji、UMD 雙寫、無 ctx 遮蔽、不含任何寫入儲存空間的呼叫', () => {
    assert.equal(/\p{Extended_Pictographic}/u.test(SRC), false);
    assert.equal(/\b(?:var|let|const)\s+ctx\b/.test(SRC), false);
    assert.equal(/setItem|removeItem|sessionStorage|indexedDB|saveGame|saveWarehouse/.test(SRC), false);
    assert.equal(globalThis.MOD_RPG_CHRONICLE, CHRON);

    const browser = {};
    vm.runInNewContext(SRC, browser);
    assert.deepEqual(Object.keys(browser.MOD_RPG_CHRONICLE).sort(), Object.keys(CHRON).sort());
});

test('11 枚勳章與 6 階稱號：規格一致且整份凍結', () => {
    assert.deepEqual(CHRON.CHRONICLE_MEDALS.map((m) => [m.id, m.name, m.tier]), [
        ['first_blood', '初試鋒芒', 'bronze'],
        ['six_boss_clear', '亞丁全王制霸', 'silver'],
        ['sss_master', '完美無瑕', 'silver'],
        ['six_heroic', '英雄破曉', 'gold'],
        ['speed_slayer', '極速斬首', 'gold'],
        ['trio_rush', '三王連戰制霸', 'silver'],
        ['hexad_rush', '亞丁終極傳奇', 'mythic'],
        ['dragons_rush', '四龍獵手', 'mythic'],
        ['veteran_30', '百戰老將', 'gold'],
        ['collector_half', '神裝收藏家', 'silver'],
        ['collector_all', '亞丁大滿貫', 'mythic']
    ]);
    assert.equal(CHRON.CHRONICLE_MEDALS.find((m) => m.id === 'six_boss_clear').desc, '殿堂全部首領各完成至少 1 場正式討伐');
    assert.equal(CHRON.CHRONICLE_MEDALS.find((m) => m.id === 'six_heroic').desc, '殿堂全部首領各完成至少 1 場英雄難度正式討伐');
    assert.deepEqual(CHRON.CHRONICLE_TITLES.map((t) => [t.name, t.tier, t.minMedals]), [
        ['亞丁旅者', 'common', 0], ['討伐新銳', 'bronze', 1], ['破陣先鋒', 'silver', 3],
        ['殿堂征服者', 'gold', 5], ['亞丁英靈', 'epic', 8], ['不朽傳奇', 'mythic', 10]
    ]);
    for (const list of [CHRON.CHRONICLE_MEDALS, CHRON.CHRONICLE_TITLES]) {
        assert.ok(Object.isFrozen(list) && list.every((x) => Object.isFrozen(x)));
    }
});

// ---- 2. 空輸入與髒資料 ----

test('空輸入：回傳完整零值與亞丁旅者，未傳 bossHallApi 時讀全域', () => {
    for (const s of [CHRON.buildChronicleSnapshot(), CHRON.buildChronicleSnapshot(null), CHRON.buildChronicleSnapshot({}), snap()]) {
        assert.deepEqual(s.summary, {
            title: '亞丁旅者', titleTier: 'common',
            totalFormalClears: 0, totalPracticeClears: 0, totalHeroicClears: 0, totalRushFormalClears: 0,
            bossesConquered: 0, bossTotal: 10, heroicBossesConquered: 0, bestOverallGrade: '',
            medalsUnlocked: 0, medalsTotal: 11,
            collectionOwned: 0, collectionTotal: 52, collectionPct: 0,
            hasLiveRole: false, roleName: '', roleLv: 0, totalSigils: 0, totalIntel: 0
        });
        assert.deepEqual(s.bosses.map((b) => b.id), ORDER);
        assert.deepEqual(s.rushes.map((r) => r.id), [...HALL.BOSS_RUSH_ORDER]);
    }
});

test('殿堂模組缺席：不拋例外，也不會誤發收藏類勳章', () => {
    const s = CHRON.buildChronicleSnapshot({ bossHallApi: {}, player: bag(FOCUS_IDS), dbItems: ITEMS });
    assert.deepEqual([s.bosses, s.rushes, s.collection.items], [[], [], []]);
    assert.equal(s.collection.pct, 0);
    assert.deepEqual(unlockedIds(s), []);
    assert.equal(medal(s, 'six_boss_clear').target, 10);
});

test('髒帳本、髒角色、髒倉庫：不拋例外且數值合理', () => {
    const junk = [null, undefined, 0, 1, '', 'x', true, NaN, [], {}, [null, undefined, 1, 'x', {}, { id: null }, { id: 5 }]];
    for (const j of junk) {
        const badBoss = { formalClears: j, practiceClears: j, heroicClears: j, bestClearSec: j, bestGrade: j };
        const ledgers = [
            j, { bosses: j, rush: j }, { getState: () => j }, { getState() { throw new Error('壞掉'); } },
            { bosses: { dk: j, elder: badBoss }, rush: { trio: j, hexad: badBoss } }
        ];
        const players = [
            j,
            { cls: 'mage', eq: j, inv: j, skills: j, learnedSkills: j, modBossSigils: j, modBossIntel: j },
            { cls: 'mage', modBossSigils: { counts: j, exchanged: j } },
            { cls: 'mage', modBossSigils: { counts: { dk: j }, exchanged: { dk: j } }, modBossIntel: { dk: j } }
        ];
        for (const ledger of ledgers) {
            for (const player of players) {
                const s = snap({ ledger, player, warehouseItems: j, dbItems: j });
                assert.ok(s.collection.pct >= 0 && s.collection.pct <= 100);
                assert.ok(Number.isInteger(s.summary.totalFormalClears) && s.summary.totalFormalClears >= 0);
                assert.equal(s.medals.length, 11);
            }
        }
    }
    const neg = snap({ ledger: clears(ORDER, { formalClears: -5, heroicClears: 'abc', bestClearSec: { heroic: -3 }, bestGrade: { heroic: 'ZZZ' } }) });
    assert.deepEqual(unlockedIds(neg), []);
    assert.equal(neg.bosses[0].bestHeroicSec, 0);
    assert.equal(neg.bosses[0].bestGrade, '');
});

test('背包壞掉時仍照常判定倉庫與技能', () => {
    const s = snap({ player: { cls: 'mage', inv: 'broken', skills: ['sk_meteor'] }, warehouseItems: [null, { id: 'arm_84' }] });
    assert.deepEqual(s.collection.items.filter((i) => i.owned).map((i) => i.id).sort(), ['arm_84', 'bk_meteor']);
});

// ---- 3. 嚴格唯讀 ----

function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
    return o;
}

test('唯讀：角色、倉庫、帳本前後完全一致，深層凍結的輸入也能跑', () => {
    const storage = memoryStorage();
    const ledger = HALL.createBossHallLedger(storage, 's1_test');
    ledger.recordVictory('dk', 'heroic', { elapsedSec: 55, grade: { rank: 'SSS' } }, 1000, true);
    ledger.recordRushVictory('trio', 'authentic', 300, 2000, true);
    const player = {
        cls: 'royal', name: '測試王族', lv: 84,
        eq: { wpn: { id: 'wpn_kurt_sword', uid: 'a' }, helm: null }, inv: [{ id: 'arm_84', cnt: 1 }], skills: ['sk_thunder'],
        modBossSigils: { counts: { dk: 7 }, exchanged: { dk: ['hlm_dk'] }, migrated: true }, modBossIntel: { dk: 1 }
    };
    const warehouseItems = [{ id: 'arm_96' }];
    const dump = () => JSON.stringify([player, warehouseItems, ledger.getState(), [...storage.disk]]);
    const before = dump();
    const writes = storage.writes;
    const s = snap({ ledger, player, warehouseItems });
    assert.equal(dump(), before);
    assert.equal(storage.writes, writes);
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s, '快照須為可序列化的純資料');

    // 改動快照不可回頭影響角色
    s.bosses[2].focusItems.length = 0;
    CHRON.collectOwnedCatalog(player, null, ITEMS).exchangedByBoss.dk.push('x');
    assert.equal(dump(), before);

    deepFreeze(player);
    deepFreeze(warehouseItems);
    const state = deepFreeze(ledger.getState());
    assert.deepEqual(snap({ ledger: state, player, warehouseItems }).summary, s.summary);
});

test('唯讀：舊版共用帳本尚未搬移時，開名冊讀得到紀錄但不觸發搬移寫檔', () => {
    const storage = memoryStorage({
        [HALL.LEDGER_STORAGE_KEY]: JSON.stringify({ bosses: { dk: { formalClears: 4, heroicClears: 1 } } })
    });
    withLocalStorage(storage, () => {
        const ledger = HALL.createBossHallLedger(undefined, 's4_測試王族');
        const before = JSON.stringify([...storage.disk]);
        const s = snap({ ledger });
        assert.equal(s.summary.totalFormalClears, 4);
        assert.equal(storage.writes, 0);
        assert.equal(JSON.stringify([...storage.disk]), before);

        // 對照組：直接呼叫 getState 確實會寫檔，且兩者讀到的紀錄相同
        assert.deepEqual(snap({ ledger: ledger.getState() }), s);
        assert.ok(storage.writes > 0);
        const writes = storage.writes;
        assert.deepEqual(snap({ ledger }), s, '搬移後改讀分角帳本，結果不變');
        assert.equal(storage.writes, writes);
    });
});

test('帳本使用其他儲存空間時，讀該帳本而非 localStorage', () => {
    const ledger = HALL.createBossHallLedger(memoryStorage(), 's1_a');
    ledger.recordVictory('dk', 'authentic', { elapsedSec: 90 }, 1000, true);
    assert.equal(withLocalStorage(memoryStorage(), () => snap({ ledger })).summary.totalFormalClears, 1);
    const locked = { get getItem() { throw new Error('SecurityError'); } };
    assert.equal(withLocalStorage(locked, () => snap({ ledger })).summary.totalFormalClears, 1);
});

// ---- 4. 勳章邊界 ----

test('初試鋒芒：單王或連戰任一場正式即解鎖，練習不算', () => {
    const on = (ledger) => medal(snap({ ledger }), 'first_blood').unlocked;
    assert.equal(on(clears(['dk'], { practiceClears: 99 })), false);
    assert.equal(on({ rush: { trio: { practiceClears: 99 } } }), false);
    assert.equal(on(clears(['dk'], { formalClears: 1 })), true);
    assert.equal(on({ rush: { hexad: { formalClears: 1 } } }), true);
});

test('全王制霸與英雄破曉：9 位不解鎖、10 位解鎖', () => {
    for (const [id, rec] of [['six_boss_clear', { formalClears: 1 }], ['six_heroic', { formalClears: 1, heroicClears: 1 }]]) {
        const nine = medal(snap({ ledger: clears(ORDER.slice(0, 9), rec) }), id);
        assert.deepEqual([nine.unlocked, nine.current, nine.target, nine.progressText], [false, 9, 10, '9 / 10 位']);
        assert.equal(medal(snap({ ledger: clears(ORDER, rec) }), id).unlocked, true);
    }
    assert.equal(medal(snap({ ledger: clears(ORDER, { formalClears: 9 }) }), 'six_heroic').unlocked, false);
});

test('完美無瑕：只有 SSS 解鎖，最高評級跨難度取最佳', () => {
    const run = (bestGrade) => snap({ ledger: clears(['elder'], { bestGrade }) });
    const s = run({ practice: 'A', authentic: 'S', heroic: 'B' });
    assert.equal(s.summary.bestOverallGrade, 'S');
    assert.equal(medal(s, 'sss_master').unlocked, false);
    assert.equal(medal(s, 'sss_master').progressText, '最高評級 S');
    assert.equal(medal(run({ heroic: 'SSS' }), 'sss_master').unlocked, true);
});

test('極速斬首：60 秒整解鎖、60.1 秒不解鎖，只看英雄難度', () => {
    const on = (bestClearSec) => medal(snap({ ledger: clears(['kurt'], { bestClearSec }) }), 'speed_slayer');
    assert.equal(on({ heroic: 60 }).unlocked, true);
    assert.equal(on({ heroic: 60.1 }).unlocked, false);
    assert.equal(on({ heroic: 60.1 }).progressText, '最快 60.1 秒');
    assert.equal(on({ heroic: 0 }).unlocked, false);
    assert.equal(on({ authentic: 10, practice: 5 }).unlocked, false);
    const two = snap({ ledger: { bosses: { dk: { bestClearSec: { heroic: 90 } }, giltas: { bestClearSec: { heroic: 59.9 } } } } });
    assert.equal(medal(two, 'speed_slayer').progressText, '最快 59.9 秒');
});

test('兩條連戰勳章各自獨立，只認正式全通', () => {
    const on = (rush) => unlockedIds(snap({ ledger: { rush } })).filter((id) => /_rush$/.test(id));
    assert.deepEqual(on({ trio: { practiceClears: 3 }, hexad: { practiceClears: 3 } }), []);
    assert.deepEqual(on({ trio: { formalClears: 1 } }), ['trio_rush']);
    assert.deepEqual(on({ hexad: { formalClears: 1 } }), ['hexad_rush']);
});

test('百戰老將：單王加連戰合計 29 場不解鎖、30 場解鎖', () => {
    const run = (single, rush) => snap({ ledger: { bosses: { dk: { formalClears: single } }, rush: { trio: { formalClears: rush } } } });
    const s29 = run(25, 4);
    assert.deepEqual([medal(s29, 'veteran_30').unlocked, medal(s29, 'veteran_30').progressText], [false, '29 / 30 場']);
    const s30 = run(25, 5);
    assert.equal(medal(s30, 'veteran_30').unlocked, true);
    assert.equal(s30.summary.totalFormalClears, 30);
    assert.equal(s30.summary.totalRushFormalClears, 5);
    assert.equal(medal(run(500, 5), 'veteran_30').current, 30, '進度不超過目標');
});

test('收藏勳章：25/52 不解鎖、26/52 解鎖半數、51/52 不顯示 100%、52/52 大滿貫', () => {
    const run = (n) => snap({ player: bag(FOCUS_IDS.slice(0, n)) });
    const state = (n) => { const s = run(n); return [s.collection.pct, medal(s, 'collector_half').unlocked, medal(s, 'collector_all').unlocked]; };
    assert.deepEqual(state(25), [48, false, false]);
    assert.deepEqual(state(26), [50, true, false]);
    assert.deepEqual(state(51), [98, true, false]);
    assert.deepEqual(state(52), [100, true, true]);
});

test('稱號晉升：逐枚解鎖 0 到 11 枚勳章，六階門檻正確', () => {
    // 依序累加，每一步剛好多解鎖一枚
    const ledger = { bosses: Object.fromEntries(ORDER.map((id) => [id, { bestClearSec: {}, bestGrade: {} }])), rush: { trio: {}, hexad: {}, dragons: {} } };
    let owned = 0;
    const steps = [
        () => {},
        () => { ledger.bosses.dk.formalClears = 1; },
        () => { ledger.bosses.dk.bestGrade.heroic = 'SSS'; },
        () => { ledger.bosses.dk.bestClearSec.heroic = 45; },
        () => { ledger.rush.trio.formalClears = 1; },
        () => { ledger.rush.hexad.formalClears = 1; },
        () => { ledger.rush.dragons.formalClears = 1; },
        () => { owned = 26; },
        () => { ORDER.forEach((id) => { ledger.bosses[id].formalClears = 1; }); },
        () => { ledger.bosses.dk.formalClears = 30; },
        () => { ORDER.forEach((id) => { ledger.bosses[id].heroicClears = 1; }); },
        () => { owned = 52; }
    ];
    const titles = steps.map((step, n) => {
        step();
        const s = snap({ ledger, player: bag(FOCUS_IDS.slice(0, owned)) });
        assert.equal(s.summary.medalsUnlocked, n);
        return s.summary.title + '/' + s.summary.titleTier;
    });
    assert.deepEqual(titles, [
        '亞丁旅者/common', '討伐新銳/bronze', '討伐新銳/bronze', '破陣先鋒/silver', '破陣先鋒/silver',
        '殿堂征服者/gold', '殿堂征服者/gold', '殿堂征服者/gold', '亞丁英靈/epic', '亞丁英靈/epic', '不朽傳奇/mythic', '不朽傳奇/mythic'
    ]);
});

// ---- 5. 去重與持有判定 ----

test('跨王去重：65 筆可兌換品項去重為 52 件，極道落雷與精神腰帶記錄多王與各自價格', () => {
    const s = snap({ player: bag(FOCUS_IDS), warehouseItems: FOCUS_IDS.map((id) => ({ id })) });
    assert.equal(s.bosses.reduce((n, b) => n + b.totalCount, 0), 65);
    assert.equal(s.collection.totalCount, 52);
    assert.equal(new Set(s.collection.items.map((i) => i.id)).size, 52);
    assert.deepEqual([s.collection.ownedCount, s.collection.pct], [52, 100]);
    const dupes = s.collection.items.filter((i) => i.bossIds.length > 1);
    assert.ok(dupes.length >= 2);
    assert.deepEqual(dupes.find((i) => i.id === 'bk_thunder'), {
        id: 'bk_thunder', name: '魔法書(極道落雷)', rarity: 'epic', cost: 24, costByBoss: { blackelder: 24, elder: 60 },
        bossIds: ['blackelder', 'elder'], bossNames: ['黑長者', '長老'], owned: true, exchanged: false
    });
    assert.deepEqual(dupes.find((i) => i.id === 'acc_130'), {
        id: 'acc_130', name: '精神腰帶', rarity: 'epic', cost: 24, costByBoss: { blackelder: 60, valakas: 24 },
        bossIds: ['blackelder', 'valakas'], bossNames: ['黑長者', '巴拉卡斯'], owned: true, exchanged: false
    });
    for (const it of s.collection.items) assert.ok(ITEMS[it.id] && it.name === ITEMS[it.id].n && it.cost > 0, it.id);
});

test('四路持有判定：裝備欄（物件或陣列）、背包、倉庫、已學技能', () => {
    const owned = (player, warehouseItems, dbItems = ITEMS) => snap({ player, warehouseItems, dbItems }).collection.items.filter((i) => i.owned).map((i) => i.id);
    assert.deepEqual(owned({ eq: { wpn: { id: 'wpn_kurt_sword' }, helm: null } }), ['wpn_kurt_sword']);
    assert.deepEqual(owned({ eq: [null, { id: 'hlm_dk' }] }), ['hlm_dk']);
    assert.deepEqual(owned({ inv: [{ id: 'arm_84' }] }), ['arm_84']);
    assert.deepEqual(owned(null, [{ id: 'arm_96' }]), ['arm_96']);
    assert.deepEqual(owned({ inv: [{ id: 'bk_meteor' }] }), ['bk_meteor']);
    for (const skills of [['sk_meteor'], { sk_meteor: 1, sk_heal2: 0 }]) {
        assert.deepEqual(owned({ skills }), ['bk_meteor']);
        assert.deepEqual(owned({ learnedSkills: skills }), ['bk_meteor']);
        assert.deepEqual(owned({ skills }, null, null), ['bk_meteor'], '沒有資料表時改用命名規則');
    }
    // 資料表有登記時以 sk 欄位為準，不靠命名猜測
    const renamed = { ...ITEMS, bk_meteor: { ...ITEMS.bk_meteor, sk: 'sk_other' } };
    assert.deepEqual(owned({ skills: ['sk_meteor'] }, null, renamed), []);
    assert.deepEqual(owned({ skills: ['sk_other'] }, null, renamed), ['bk_meteor']);
});

test('兌換紀錄只標記該王，已不在身上的物品不算持有', () => {
    const player = { cls: 'mage', modBossSigils: { counts: { elder: 3, dk: 2.9, kurt: -1 }, exchanged: { elder: ['bk_thunder'], dk: null } }, modBossIntel: { dk: 1, elder: 5 } };
    const cat = CHRON.collectOwnedCatalog(player, null, ITEMS);
    assert.ok(cat.ownedItemIds instanceof Set && cat.learnedSkillIds instanceof Set);
    assert.deepEqual(cat.exchangedByBoss, { elder: ['bk_thunder'] });
    const s = snap({ player });
    const at = (bossId) => s.bosses.find((b) => b.id === bossId).focusItems.find((i) => i.id === 'bk_thunder');
    assert.deepEqual([at('elder').exchanged, at('blackelder').exchanged, at('elder').owned], [true, false, false]);
    assert.deepEqual([at('elder').cost, at('blackelder').cost], [60, 24]);
    assert.equal(s.collection.items.find((i) => i.id === 'bk_thunder').exchanged, true);
    assert.deepEqual([s.collection.ownedCount, s.summary.totalSigils, s.summary.totalIntel], [0, 5, 2]);
});

test('首領與連戰列：欄位與真實帳本紀錄一致', () => {
    const ledger = HALL.createBossHallLedger(memoryStorage(), 's1_x');
    ledger.recordVictory('blackelder', 'authentic', { elapsedSec: 88.5, grade: { rank: 'S' } }, 1, true);
    ledger.recordVictory('blackelder', 'heroic', { elapsedSec: 72.25, grade: { rank: 'A' } }, 2, true);
    ledger.recordVictory('blackelder', 'practice', { elapsedSec: 20 }, 3, false);
    ledger.recordRushVictory('hexad', 'heroic', 700, 4, false);
    ledger.recordRushVictory('trio', 'heroic', 400, 5, true);
    const s = snap({ ledger, player: { cls: 'royal', name: '王族', lv: 84 } });
    const { focusItems, ...boss } = s.bosses[0];
    assert.equal(focusItems.length, 6);
    assert.deepEqual(boss, {
        id: 'blackelder', name: '黑長者', displayName: '雷霆 黑長者', arenaName: '黑長者雷霆祭壇',
        formalClears: 2, practiceClears: 1, heroicClears: 1, bestAuthenticSec: 88.5, bestHeroicSec: 72.25, bestGrade: 'S',
        sigilCount: 0, hasIntel: false, conquered: true, heroicConquered: true, ownedCount: 0, totalCount: 6
    });
    assert.deepEqual(s.rushes, [{
        id: 'trio', name: '三王初試煉', shortName: '三王連戰', stageTotal: 3, formalClears: 1, practiceClears: 0,
        bestAuthenticSec: 0, bestHeroicSec: 400, conquered: true, heroicConquered: true, clearBonusPerBoss: 2
    }, {
        id: 'hexad', name: '六王終極連戰', shortName: '六王連戰', stageTotal: 6, formalClears: 0, practiceClears: 1,
        bestAuthenticSec: 0, bestHeroicSec: 700, conquered: false, heroicConquered: false, clearBonusPerBoss: 3
    }, {
        id: 'dragons', name: '亞丁四大龍終極連戰', shortName: '四龍連戰', stageTotal: 4, formalClears: 0, practiceClears: 0,
        bestAuthenticSec: 0, bestHeroicSec: 0, conquered: false, heroicConquered: false, clearBonusPerBoss: 3
    }]);
    assert.deepEqual([s.summary.totalFormalClears, s.summary.totalPracticeClears, s.summary.totalHeroicClears], [3, 2, 1]);
    assert.deepEqual([s.summary.hasLiveRole, s.summary.roleName, s.summary.roleLv], [true, '王族', 84]);
});

// ---- 6. 真實存檔 ----

test('真實存檔：收藏判定與殿堂「已持有」逐件一致，且存檔內容零變動', (t) => {
    const files = Array.from({ length: 7 }, (_, i) => `.testdata/fable5_save_${i + 1}_slot${i + 1}.json`).filter((f) => existsSync(new URL(f, ROOT)));
    if (!files.length) return t.skip('未安裝本機私有存檔');
    let royal84 = false;
    for (const f of files) {
        const src = CORE.unwrap(read(f));
        assert.ok(src.signed && src.ok, f);
        const data = JSON.parse(src.payload);
        const before = JSON.stringify(data);
        const ledger = HALL.createBossHallLedger(memoryStorage(), 's1_real');
        const s = snap({ ledger, player: data.p, warehouseItems: data.wh.items });
        assert.equal(JSON.stringify(data), before, f);

        for (const b of s.bosses) {
            const hall = HALL.getBossSigilCatalog(b.id, ITEMS, data.p, data.wh.items);
            assert.deepEqual(b.focusItems.map((i) => [i.id, i.owned, i.exchanged]), hall.map((i) => [i.id, i.owned, i.exchanged]), f + ' ' + b.id);
        }
        assert.equal(s.collection.totalCount, 52);
        assert.ok(s.collection.ownedCount > 0 && s.collection.ownedCount <= 52, f);
        assert.deepEqual([s.summary.hasLiveRole, s.summary.roleLv, s.summary.totalFormalClears], [true, data.p.lv, 0]);
        if (data.p.cls === 'royal' && data.p.lv === 84) royal84 = true;
        t.diagnostic(`存檔 ${f.match(/slot\d/)[0]} ${data.p.cls} Lv.${data.p.lv}：焦點大寶 ${s.collection.ownedCount}/52（${s.collection.pct}%）${s.summary.title}`);
    }
    if (files.length === 7) assert.ok(royal84, '應包含 Lv.84 王族存檔');
});

// ---- 7. 交叉審查回歸守門（P0 零寫入／P1 損毀帳本防呆與 HTML 逃逸） ----

test('P0-3：急襲票券還原失敗後空間恢復且帳本鍵不存在時，buildChronicleSnapshot 零寫入', () => {
    let writes = 0;
    let fail = false;
    const mem = new Map();
    const store = {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => { if (fail) throw new Error('quota'); writes++; mem.set(k, v); },
        removeItem: (k) => mem.delete(k)
    };
    const ledger = HALL.createBossHallLedger(store, 's1_comp');
    const tk = ledger.consumeRushModeTicket('trio', 1700000000000);
    fail = true;
    assert.equal(ledger.restoreRushModeTicket('trio', tk.prevSnapshot), false);
    mem.clear();
    fail = false;
    const beforeWrites = writes;
    const s = snap({ ledger });
    assert.equal(writes, beforeWrites, 'buildChronicleSnapshot 不可觸發補償落盤或遷移寫入');
    assert.equal(s.summary.totalFormalClears, 0);
});

test('P0-1 / P0-2 / P1-1 / P1-2：選王控制器開啟名冊零遷移零存檔、損毀字串不崩潰且 HTML 100% 逃逸', () => {
    let setItemCalls = 0;
    let saveCalls = 0;
    const mem = new Map([[HALL.LEDGER_STORAGE_KEY, JSON.stringify({
        bosses: { blackelder: { formalClears: 2, heroicClears: 1, bestClearSec: { authentic: '12' }, bestGrade: { authentic: 'S' } } },
        rush: { trio: { formalClears: 1, bestClearSec: { authentic: '45' } } }
    })]]);
    const store = {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => { setItemCalls++; mem.set(k, v); },
        removeItem: (k) => mem.delete(k)
    };
    const ledger = HALL.createBossHallLedger(store, 's4_mig');
    const ssMap = new Map();
    const bodyEl = { innerHTML: '', scrollTop: 0, querySelector: () => null, querySelectorAll: () => [] };
    const modalEl = { style: {} };
    const xssPlayer = { cls: 'royal', name: '<img src=x onerror=1>"\'', lv: 84, gold: 99999, eq: {}, inv: [] };
    const playerBefore = JSON.stringify(xssPlayer);
    const sandbox = {
        localStorage: store,
        sessionStorage: {
            getItem: (k) => (ssMap.has(k) ? ssMap.get(k) : null),
            setItem: (k, v) => ssMap.set(k, v),
            removeItem: (k) => ssMap.delete(k)
        },
        player: xssPlayer,
        DB: { items: ITEMS, mobs: {} },
        loadWarehouse: () => ({ items: [] }),
        MOD_RPG_CHRONICLE: CHRON,
        Date, Math, Number, String, Array, Object, JSON, Set, Map, RegExp, Error, Promise, parseInt, parseFloat, isNaN, isFinite,
        setTimeout: () => {}, clearTimeout: () => {}
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.runInNewContext(read('rpg/rpg-scene-hall-modal.js'), sandbox, { filename: 'rpg/rpg-scene-hall-modal.js' });

    const hallState = { hallMode: 'chronicle', selectedDifficulty: 'authentic', selectedBossId: 'blackelder', chronicleSubTab: 'records' };
    const sceneStub = {
        mapData: { mapId: 'talking_island_outskirts' },
        D: {
            readSandboxPlayerPreset: () => ({ lv: 84, name: xssPlayer.name, ac: -90, mr: 70 }),
            buildPresetCompanions: () => [],
            readCompanionsFromPlayer: () => []
        },
        combatApi: { COMPANION_STATES: { DOWNED: 'DOWNED', FOLLOW: 'FOLLOW' }, HOTBAR_SKILLS: [] },
        engine: { player: { lv: 84, ac: -90, mr: 70, hp: 1000, mhp: 1000, mp: 300, mmp: 300, dead: false }, state: { companions: [], mobs: [] } },
        saveBridge: {
            getStats: () => ({ liveSyncEnabled: false }),
            backfillLegacySigils: () => { saveCalls++; return { ok: true, total: 1 }; }
        },
        bossHallApi: HALL,
        bossHallLedger: ledger,
        hallState,
        embeddedClient: false,
        resolveLedgerScopeKey: () => 's4_mig'
    };
    const ctrl = sandbox.MOD_RPG_SCENE_HALL_MODAL.createHallModalController({
        scene: sceneStub,
        ui: { appearance: {} },
        bossHallModalEl: modalEl,
        bossHallBodyEl: bodyEl,
        battleReportModalEl: { style: {} },
        rpgSfx: { playCue: () => {} },
        showToast: () => {}, appendLog: () => {}, translateSyncError: (r) => r,
        syncHud: () => {}, syncModalOpenClass: () => {}, switchMap: () => {},
        reshowDefeatReportIfDead: () => {}, resetHallTactics: () => {}, syncBossHallTactics: () => {}
    });

    // 寫入含 XSS 的待補領橫幅（v6.0.3 起存於 localStorage，故先記基準次數再驗開啟名冊本身 0 寫入）
    ctrl.savePendingRushBonus({ runId: 'r" onclick="x', name: '<img src=x onerror=2>', rushId: 'trio', grantsMap: { kurt: 2 } });
    const setItemBeforeOpen = setItemCalls;

    // 開啟名冊＋切換 3 子頁：嚴格 0 次帳本遷移寫入、0 次 saveGame、player 零變動
    ctrl.openBossHallModal();
    assert.equal(setItemCalls, setItemBeforeOpen, '開啟名冊不應觸發帳本遷移寫入');
    assert.equal(saveCalls, 0, '開啟名冊不應觸發舊印記補發存檔');
    assert.equal(JSON.stringify(xssPlayer), playerBefore, 'player 不可被修改');
    assert.equal(bodyEl.innerHTML.includes('<img src=x'), false, '名冊與待補領橫幅不可含未逃逸 HTML');
    assert.equal(bodyEl.innerHTML.includes('onclick="x'), false, '待補領 runId 不可注入屬性');

    // 切到單王與連戰：損毀字串 bestClearSec="12" 不應拋 TypeError，且角色名須安全逃逸
    hallState.hallMode = 'single';
    assert.doesNotThrow(() => ctrl.openBossHallModal());
    assert.equal(bodyEl.innerHTML.includes('12.0s'), true, '字串秒數應安全轉為 12.0s');
    assert.equal(bodyEl.innerHTML.includes('<img src=x'), false, '單王本尊角色名不可含未逃逸 HTML');

    hallState.hallMode = 'rush';
    assert.doesNotThrow(() => ctrl.openBossHallModal());
    assert.equal(bodyEl.innerHTML.includes('45.0s'), true, '連戰字串秒數應安全轉為 45.0s');
});
