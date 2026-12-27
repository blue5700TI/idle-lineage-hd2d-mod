import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const toi = require('../../rpg/rpg-toi.js');

function loadClanContext(storageMap) {
    const store = storageMap || new Map();
    const noop = () => {};
    const ctx = {
        console,
        Math, Date, Object, Array, Set, Map, JSON, Number, String, Boolean, RegExp, Error,
        setInterval: () => 0,
        setTimeout: () => 0,
        clearInterval: noop,
        clearTimeout: noop,
        window: {},
        document: { getElementById: () => null, documentElement: { classList: { contains: () => false } } },
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => { store.set(String(k), String(v)); },
            removeItem: (k) => { store.delete(String(k)); }
        },
        TROLL_CLASS_BY_AVATAR: { '男戰士': 'warrior', '王子': 'royal', '公主': 'royal', '男騎士': 'knight' },
        player: { cls: 'royal', name: '測試王族', enSeed: 'seed-test-royal', classicMode: false }
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    const src = fs.readFileSync(path.join(ROOT, 'js/25-clan-system.js'), 'utf8');
    vm.runInContext(
        src + '\n;globalThis.__CLAN_EXPORTS = { NPC_CLAN_MEMBERSHIPS_MAX, NPC_CLAN_WORLD_COUNT, _npcClanPruneMemberships, _npcClanNormalizeWorld, _clanNormalizeState, _npcClanEnsureWorldData, npcClanAssignOpponent, _clanReadState, _clanWriteState };',
        ctx,
        { filename: 'js/25-clan-system.js' }
    );
    return { ctx, api: ctx.__CLAN_EXPORTS, store };
}

function loadSaveSignerFromCore() {
    const src = fs.readFileSync(path.join(ROOT, 'js/00-data.js'), 'utf8');
    const hashStart = src.indexOf('function _seedHash(');
    const unwrapEnd = src.indexOf('const EXP_T =');
    const ctx = vm.createContext({ _FS: null, Math, String, Number, RegExp, Error });
    vm.runInContext(src.slice(hashStart, unwrapEnd), ctx);
    return ctx;
}

function loadPandoraMarketEnv() {
    const store = new Map();
    const noop = () => {};
    const ctx = {
        console: { log: noop, warn: noop, error: noop },
        Math, Date, Object, Array, Set, Map, JSON, Number, String, Boolean, RegExp, Error, parseInt, parseFloat, isFinite,
        setInterval: () => 0,
        setTimeout: () => 0,
        clearInterval: noop,
        clearTimeout: noop,
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => { store.set(String(k), String(v)); },
            removeItem: (k) => { store.delete(String(k)); }
        },
        document: {
            getElementById: () => null,
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener: noop
        },
        window: {},
        addEventListener: noop,
        logSys: noop,
        logWorld: noop,
        saveGame: () => true,
        updateUI: noop,
        mapState: { current: 'town_giran' },
        state: { ff: false },
        player: { cls: 'royal', name: '收購測試者', lv: 85, gold: 100000, inv: [], eq: {} }
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.createContext(ctx);

    const src00 = fs.readFileSync(path.join(ROOT, 'js/00-data.js'), 'utf8');
    const src13 = fs.readFileSync(path.join(ROOT, 'js/13-shop-save.js'), 'utf8');
    const src24 = fs.readFileSync(path.join(ROOT, 'js/24-pandora-relic-market.js'), 'utf8');

    vm.runInContext(src00 + '\n;globalThis.DB = DB;', ctx, { filename: 'js/00-data.js' });
    const shopMatch = src13.match(/const SHOP_LISTS = \{[\s\S]*?\n\};/);
    assert.ok(shopMatch, '應能讀取 SHOP_LISTS');
    vm.runInContext(shopMatch[0] + '\n;globalThis.SHOP_LISTS = SHOP_LISTS;', ctx, { filename: 'js/13-shop-save.js' });

    // 依遊戲正式規則初始化 gachaWeight（對應 js/14-craft-pandora.js initGachaWeights）
    const shopSet = new Set();
    for (const k of Object.keys(ctx.SHOP_LISTS)) {
        for (const id of ctx.SHOP_LISTS[k] || []) shopSet.add(id);
    }
    for (const [id, item] of Object.entries(ctx.DB.items)) {
        if (!item) continue;
        if (item.gachaWeight === undefined) {
            if (shopSet.has(id)) {
                if (!item.p || item.p <= 1 || (item.n && (item.n.includes('鑰匙') || item.n.includes('地圖')))) {
                    item.gachaWeight = 0;
                } else if (item.p > 100000) item.gachaWeight = 1;
                else if (item.p > 30000) item.gachaWeight = 10;
                else if (item.p > 10000) item.gachaWeight = 20;
                else if (item.p > 1000) item.gachaWeight = 50;
                else item.gachaWeight = 100;
            } else {
                item.gachaWeight = 0;
            }
        }
        if (item.relic) item.gachaWeight = 0;
    }

    // 補上共用存檔讀寫輔助函式（模擬 00-data / 13-shop-save 執行期環境）
    ctx._lsGet = (k) => ctx.localStorage.getItem(k);
    ctx._lsSet = (k, v) => { ctx.localStorage.setItem(k, v); return true; };
    ctx._lsRemove = (k) => ctx.localStorage.removeItem(k);
    ctx._lzGet = (k) => ctx.localStorage.getItem(k);
    ctx._lzSet = (k, v) => { ctx.localStorage.setItem(k, v); return true; };
    ctx._saveWrap = (s) => s;
    ctx._saveUnwrap = (s) => ({ ok: true, signed: false, payload: s });
    ctx._seededFloat = (str) => {
        let h = 2166136261;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
        return ((h >>> 0) % 1000000) / 1000000;
    };

    vm.runInContext(src24, ctx, { filename: 'js/24-pandora-relic-market.js' });
    return { ctx, shopSet, store };
}

// === 硬傷 1：NPC 血盟名冊瘦身（上限 1,500 + 安全 LRU 淘汰 + 真實 SIG1 存檔驗證）===

test('v5.0.4 硬傷 1: NPC 血盟名冊超限 1,500 優先淘汰最舊無盟路人且 100% 保留活躍血盟盟主', () => {
    const { api } = loadClanContext();
    assert.equal(api.NPC_CLAN_MEMBERSHIPS_MAX, 1500);

    // 情境 A：20 位盟主（刻意設最舊 assignedAt=1）+ 800 名有盟成員 + 1,380 名無盟路人 + 10 名已解散孤兒
    const clans = [];
    const memberships = {};
    for (let i = 0; i < 20; i++) {
        const cid = 'clan_' + i;
        const lname = '盟主_' + i;
        clans.push({ id: cid, name: '測試盟' + i, morale: 500, hatred: 0, leader: { n: lname, avatar: '王子', alignmentValue: 0, levelOffset: 0 }, createdAt: 100 });
        memberships[lname] = { clanId: cid, leader: true, avatar: '王子', alignmentValue: 0, levelOffset: 0, assignedAt: 1 };
    }
    for (let i = 0; i < 800; i++) {
        memberships['盟員_' + i] = { clanId: 'clan_' + (i % 20), leader: false, avatar: '男戰士', alignmentValue: 0, levelOffset: 0, assignedAt: 1000 + i };
    }
    for (let i = 0; i < 1380; i++) {
        memberships['路人_' + i] = { clanId: null, leader: false, avatar: '男戰士', alignmentValue: 0, levelOffset: 0, assignedAt: 2000 + i };
    }
    for (let i = 0; i < 10; i++) {
        memberships['孤兒_' + i] = { clanId: 'dead_clan_' + i, leader: false, avatar: '男戰士', alignmentValue: 0, levelOffset: 0, assignedAt: 999999 };
    }

    const norm = api._npcClanNormalizeWorld({ v: 2, clans, memberships, castleOwners: { kent: 'clan_0', windwood: null, heine: null } });
    const keys = Object.keys(norm.memberships);
    assert.equal(keys.length, 1500, '總數應精準縮減為 1,500');
    assert.equal(norm.castleOwners.kent, 'clan_0', '城主資料不可受損');

    // 全部 20 位盟主必保留（即使時間戳最舊）
    for (let i = 0; i < 20; i++) {
        assert.ok(norm.memberships['盟主_' + i], `活躍盟主 盟主_${i} 絕不可被淘汰`);
        assert.equal(norm.memberships['盟主_' + i].leader, true);
    }
    // 全部 800 名有盟成員必保留（因為光清最舊路人就足夠壓到 1,500）
    for (let i = 0; i < 800; i++) {
        assert.ok(norm.memberships['盟員_' + i], `有盟成員 盟員_${i} 在尚有無盟路人可淘汰時應保留`);
    }
    // 全部已解散孤兒清除；路人僅留最新 680 位（編號 700..1379）
    for (let i = 0; i < 10; i++) assert.equal(norm.memberships['孤兒_' + i], undefined);
    assert.equal(norm.memberships['路人_0'], undefined, '最舊無盟路人應優先淘汰');
    assert.equal(norm.memberships['路人_699'], undefined, '前 700 名最舊無盟路人應淘汰');
    assert.ok(norm.memberships['路人_700'], '較新無盟路人應保留');
    assert.ok(norm.memberships['路人_1379'], '最新無盟路人應保留');

    // 情境 B：無路人，僅 20 位盟主 + 1,800 名有盟非盟主 → 淘汰最舊 320 名非盟主，20 位盟主全保
    const memOnly = {};
    for (let i = 0; i < 20; i++) {
        memOnly['盟主_' + i] = { clanId: 'clan_' + i, leader: true, avatar: '王子', alignmentValue: 0, levelOffset: 0, assignedAt: 1 };
    }
    for (let i = 0; i < 1800; i++) {
        memOnly['老盟員_' + i] = { clanId: 'clan_' + (i % 20), leader: false, avatar: '男戰士', alignmentValue: 0, levelOffset: 0, assignedAt: 5000 + i };
    }
    const normB = api._npcClanNormalizeWorld({ v: 2, clans, memberships: memOnly });
    assert.equal(Object.keys(normB.memberships).length, 1500);
    for (let i = 0; i < 20; i++) assert.ok(normB.memberships['盟主_' + i], '無路人可清時仍絕不可刪除活躍盟主');
    assert.equal(normB.memberships['老盟員_0'], undefined, '最舊非盟主應優先修剪');
    assert.equal(normB.memberships['老盟員_319'], undefined);
    assert.ok(normB.memberships['老盟員_320'], '較新非盟主應保留');
    assert.ok(normB.memberships['老盟員_1799']);

    // 情境 C：透過 npcClanAssignOpponent 新增第 1,501 筆成員時自動淘汰最舊路人，並保留新成員與全部盟主
    const storeC = new Map();
    const { api: apiC } = loadClanContext(storeC);
    const seedWorld = { v: 2, clans: JSON.parse(JSON.stringify(clans)), memberships: {}, castleOwners: { kent: null, windwood: null, heine: null }, retiredNames: [], lastHateDecayAt: Date.now(), createdAt: 100 };
    for (let i = 0; i < 20; i++) {
        seedWorld.memberships['盟主_' + i] = { clanId: 'clan_' + i, leader: true, avatar: '王子', alignmentValue: 0, levelOffset: 0, assignedAt: 1 };
    }
    for (let i = 0; i < 1480; i++) {
        seedWorld.memberships['舊路人_' + i] = { clanId: null, leader: false, avatar: '男戰士', alignmentValue: 0, levelOffset: 0, assignedAt: 100 + i };
    }
    apiC._clanWriteState({ v: 2, xp: 0, modes: { normal: null, classic: null }, members: {}, npcWorlds: { normal: seedWorld, classic: null } });
    const assigned = apiC.npcClanAssignOpponent({ n: '新進場玩家', avatar: '男騎士', alignmentValue: 0, levelOffset: 0 }, { noLeader: true });
    assert.equal(assigned.n, '新進場玩家');
    const afterState = apiC._clanReadState();
    const afterMem = afterState.npcWorlds.normal.memberships;
    assert.equal(Object.keys(afterMem).length, 1500, '新增成員後總數仍須壓於 1,500 以內');
    assert.ok(afterMem['新進場玩家'], '本次新指派成員必保留');
    assert.equal(afterMem['舊路人_0'], undefined, '最舊無盟路人應被即時淘汰');
    for (let i = 0; i < 20; i++) assert.ok(afterMem['盟主_' + i], '全部 20 名活躍盟主必保留');
});

test('v5.0.4 硬傷 1: 真實 .testdata/ 7 份 SIG1 存檔記憶體瘦身與完整核心欄位往復相容', (t) => {
    const files = Array.from({ length: 7 }, (_, i) => path.join(ROOT, '.testdata', `fable5_save_${i + 1}_slot${i + 1}.json`));
    if (!files.some((f) => fs.existsSync(f))) return t.skip('未安裝本機私有存檔');

    const signer = loadSaveSignerFromCore();
    const { api } = loadClanContext();

    for (const file of files) {
        if (!fs.existsSync(file)) continue;
        const raw = fs.readFileSync(file, 'utf8');
        const unwrapped = signer._saveUnwrap(raw);
        assert.equal(unwrapped.signed, true);
        assert.equal(unwrapped.ok, true);

        const data = JSON.parse(unwrapped.payload);
        const origClan = data.clanState;
        assert.ok(origClan && origClan.npcWorlds && origClan.npcWorlds.normal);
        const origCount = Object.keys(origClan.npcWorlds.normal.memberships || {}).length;
        const origClanBytes = JSON.stringify(origClan).length;

        // 於記憶體中執行正規化瘦身（絕不改寫 .testdata 磁碟原檔）
        const cleanClan = api._clanNormalizeState(origClan);
        const newWorld = cleanClan.npcWorlds.normal;
        const newCount = Object.keys(newWorld.memberships).length;
        const newClanBytes = JSON.stringify(cleanClan).length;

        assert.ok(origCount > 1500, `舊存檔原應超過 1,500 筆（實測 ${origCount}）`);
        assert.equal(newCount, 1500, '瘦身後應精準壓至 1,500 筆');
        assert.ok(origClanBytes > 600 * 1024, `原 clanState 應超過 600 KB（實測 ${(origClanBytes / 1024).toFixed(1)} KB）`);
        assert.ok(newClanBytes < 260 * 1024, `瘦身後 clanState 應小於 260 KB（實測 ${(newClanBytes / 1024).toFixed(1)} KB）`);
        assert.ok(newClanBytes / origClanBytes < 0.40, '血盟資料體積應減少 60% 以上');

        // 驗證 20 個活躍血盟、全部盟主、玩家血盟模式與經驗值 100% 完整
        assert.equal(newWorld.clans.length, origClan.npcWorlds.normal.clans.length);
        for (const c of newWorld.clans) {
            assert.ok(c.leader && c.leader.n);
            assert.ok(newWorld.memberships[c.leader.n], `真實存檔活躍盟主 ${c.leader.n} 必保留`);
            assert.equal(newWorld.memberships[c.leader.n].clanId, c.id);
        }
        assert.equal(cleanClan.xp, origClan.xp);
        assert.deepEqual(cleanClan.modes, api._clanNormalizeState({ modes: origClan.modes }).modes);

        // 重組完整存檔以 SIG1 簽章往復驗證 100% 通過
        const slimSave = Object.assign({}, data, { clanState: cleanClan });
        const rewrapped = signer._saveWrapPortable(JSON.stringify(slimSave));
        const verify = signer._saveUnwrap(rewrapped);
        assert.equal(verify.signed, true);
        assert.equal(verify.ok, true);
        const restored = JSON.parse(verify.payload);
        assert.equal(restored.p.cls, data.p.cls);
        assert.equal(restored.p.gold, data.p.gold);
        assert.equal(restored.wh.items.length, data.wh.items.length);
        assert.equal(Object.keys(restored.clanState.npcWorlds.normal.memberships).length, 1500);
    }
});

// === 硬傷 2：傲慢之塔每日 2^n 門票遞增與撤離博弈重校 ===

test('v5.0.4 硬傷 2: 傲慢之塔每日 2^n 急襲門票遞增（15萬→960萬封頂）、跨日歸零、0寫入與失敗回滾不推高票價', () => {
    assert.equal(toi.TOI_CONFIG.ticketGold, 150000);
    assert.equal(toi.TOI_CONFIG.ticketMaxExponent, 6);
    assert.equal(toi.TOI_CONFIG.summitClearGoldBonus, 120000);
    assert.equal(toi.TOI_CONFIG.defeatGuaranteeRatio, 0.30);

    const store = new Map();
    let setCalls = 0;
    let failWrites = false;
    const fakeStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => {
            if (failWrites) throw new Error('quota_exceeded');
            setCalls++;
            store.set(k, String(v));
        }
    };
    const led = toi.createToiLedger({ scopeKey: 'slot4', storage: fakeStorage });
    const day1 = Date.parse('2026-05-04T08:00:00Z');
    const day2 = Date.parse('2026-05-05T00:01:00Z');

    // 純唯讀 getTicketCost 嚴格 0 寫入
    assert.equal(led.getTicketCost(day1), 150000);
    assert.equal(setCalls, 0, 'getTicketCost 與 peekState 皆須嚴格 0 寫入');

    // 同日連續急襲門票遞增：15萬 → 30萬 → 60萬 → 120萬 → 240萬 → 480萬 → 960萬 → 960萬（封頂）
    const expectedCosts = [150000, 300000, 600000, 1200000, 2400000, 4800000, 9600000, 9600000, 9600000];
    for (let i = 0; i < expectedCosts.length; i++) {
        assert.equal(led.getTicketCost(day1 + i * 1000), expectedCosts[i], `第 ${i + 1} 次急襲票價應為 ${expectedCosts[i]}`);
        assert.equal(toi.computeToiTicketCost(led.peekState(), day1 + i * 1000), expectedCosts[i]);
        const mk = led.markFormalEntry(day1 + i * 1000, true);
        assert.equal(mk.ok, true);
    }

    // 跨日歸零回 150,000
    assert.equal(led.getTicketCost(day2), 150000, '跨日後急襲門票應重置為基礎 150,000');

    // 帳本寫入失敗不推高票價
    const led2 = toi.createToiLedger({ scopeKey: 'slot_rb', storage: fakeStorage });
    const prevCost = led2.getTicketCost(day1);
    failWrites = true;
    const failedMk = led2.markFormalEntry(day1, true);
    assert.equal(failedMk.ok, false);
    failWrites = false;
    assert.equal(led2.getTicketCost(day1), prevCost, '帳本寫入失敗不得推高票價');

    // 模擬扣款失敗後執行 restoreSnapshot，票價須完整回滾
    const mkOk = led2.markFormalEntry(day1, true);
    assert.equal(mkOk.ok, true);
    assert.equal(led2.getTicketCost(day1), 300000);
    led2.restoreSnapshot(mkOk.prevSnapshot);
    assert.equal(led2.getTicketCost(day1), 150000, '回滾快照後急襲票價須恢復 150,000');
});

test('v5.0.4 硬傷 2: 100F 登頂加碼 12 萬、中途陣亡 30% 保底＋1 件保底掉落、UI 接線與零 Emoji 守門', () => {
    // 1. 陣亡保底 30% 金幣與經驗 + 保留 1 件保底掉落
    const sDef = toi.createToiExpeditionSession({ difficulty: 'authentic', formalMode: true });
    sDef.recordFloorClear({ gold: 5000, exp: 4000, drops: [{ id: 'drop_1' }, { id: 'drop_2' }], elapsedSec: 10 });
    const rawGold = 5000 + toi.TOI_FLOORS.toi_phantom.clearGoldBonus;
    const rawExp = 4000 + toi.TOI_FLOORS.toi_phantom.clearExpBonus;
    const defPay = sDef.buildDefeatGuaranteePayout();
    assert.equal(defPay.gold, Math.floor(rawGold * 0.30));
    assert.equal(defPay.exp, Math.floor(rawExp * 0.30));
    assert.equal(defPay.drops.length, 1, '中途陣亡仍須保留 1 件保底掉落');
    assert.equal(defPay.drops[0].id, 'drop_1');

    // 2. 100F 登頂加碼精準為 120,000
    const sSum = toi.createToiExpeditionSession({ difficulty: 'authentic', formalMode: true });
    let floorBonusSum = 0;
    for (let f = 0; f < 7; f++) {
        const sp = toi.getToiFloorSpec(f);
        floorBonusSum += sp.clearGoldBonus;
        sSum.recordFloorClear({ gold: 0, exp: 0, drops: [], elapsedSec: 10 });
        if (f < 6) sSum.advanceToNextFloor('bless_blade');
    }
    const sumPay = sSum.buildExtractionPayout();
    assert.equal(sumPay.mode, 'summit_clear');
    assert.equal(sumPay.gold, floorBonusSum + 120000, '100F 登頂加碼應為 120,000 金幣');

    // 3. 檢查 rpg-scene-hall-modal.js 皆改讀 toiLedger.getTicketCost 且無舊 50% 文案
    const modalSrc = fs.readFileSync(path.join(ROOT, 'rpg/rpg-scene-hall-modal.js'), 'utf8');
    assert.ok(modalSrc.includes('toiLedger.getTicketCost(toiNowMs)'), 'UI 應讀取 toiLedger.getTicketCost 顯示遞增門票');
    assert.ok(modalSrc.includes('toiLedger.getTicketCost(toiNow)'), '開戰扣款應讀取 toiLedger.getTicketCost');
    assert.equal(modalSrc.includes('僅保 50% 基礎收益'), false, '不應殘留舊 50% 陣亡保底文案');
    assert.ok(modalSrc.includes('僅保 30% 基礎收益'), '文案應同步更新為 30% 基礎收益');
});

// === 硬傷 3：封堵安全區金幣收購 NPC 商店白裝套利與價格上限 ===

test('v5.0.4 硬傷 3: 金幣收購 NPC 排除全部常駐商店商品（0 件重疊）且價格受倍率與 500 萬封頂保護', () => {
    const { ctx, shopSet } = loadPandoraMarketEnv();
    const rules = ctx.window.pandoraGetGoldBuyerRules();
    assert.ok(rules, '應提供 pandoraGetGoldBuyerRules 唯讀介面');

    const goldPool = rules.getGoldItemPool();
    const diamondPool = rules.getDiamondItemPool();
    assert.ok(goldPool.length > 100, `金幣收購池排除商店貨後仍應有充足非商店道具（實測 ${goldPool.length}）`);
    assert.ok(diamondPool.length > 0, '龍之鑽石收購池不受影響');

    // 驗證金幣收購池與 SHOP_LISTS 交集為 0
    const overlaps = goldPool.filter((id) => shopSet.has(id));
    assert.equal(overlaps.length, 0, `金幣收購池不可含常駐商店商品，發現重疊：${overlaps.join(', ')}`);

    // 驗證常見原漏洞裝備（金屬盔甲等商店常駐裝）均已排除
    const sampleShopItems = Array.from(shopSet).filter((id) => {
        const d = ctx.DB.items[id];
        return d && !d.relic && d.gachaWeight >= 1 && d.gachaWeight <= 80;
    });
    assert.ok(sampleShopItems.length >= 20, '原資料庫確實存在商店常駐裝（基準 30 件）');
    for (const id of sampleShopItems) {
        assert.equal(goldPool.includes(id), false, `商店常駐商品 ${id} 不得進入金幣收購池`);
    }

    // 驗證價格安全上限：非超安定 12x、超安定 +3 封頂 20x、絕對封頂 5,000,000
    const normalArmorId = goldPool.find((id) => {
        const d = ctx.DB.items[id];
        return d && d.type === 'arm' && !d.noEnhance && d.p >= 1000 && d.p <= 50000 && Number.isFinite(Number(d.safe));
    });
    assert.ok(normalArmorId, '應能找到一般非商店防具作為測試樣本');
    const armDef = ctx.DB.items[normalArmorId];
    assert.equal(rules.computePriceCap(normalArmorId, armDef.safe), Math.min(armDef.p * 12, 5000000), '非超安定上限應為 min(basePrice*12, 500萬)');
    assert.equal(rules.computePriceCap(normalArmorId, armDef.safe + 3), Math.min(armDef.p * 20, 5000000), '超安定 +3 上限應為 min(basePrice*20, 500萬)');

    // 驗證高價傳說裝（如吉爾塔斯之劍 p=990,000）單筆絕對封頂 5,000,000
    const highPriceId = Object.keys(ctx.DB.items).find((id) => ctx.DB.items[id] && (ctx.DB.items[id].p || 0) >= 500000);
    assert.ok(highPriceId);
    assert.equal(rules.computePriceCap(highPriceId, 0), 5000000);
    assert.equal(rules.computePriceCap(highPriceId, 12), 5000000);

    // 模擬更新前殘留在存檔中的 99,000,000 金幣舊收購單，clampBuyerPrice 必壓回 <= 5,000,000
    const legacyExploitBuyer = { currency: 'gold', itemId: highPriceId, en: 9, price: 99000000 };
    assert.equal(rules.clampBuyerPrice(legacyExploitBuyer), 5000000);

    // 端對端驗證 performWanderingBuyerTrade：舊存檔殘留 99,000,000 金幣收購單實際成交僅發放 <= 5,000,000
    const futureExp = Date.now() + 3600000;
    const legacyState = {
        v: 3, seed: 'legacy-cap-test', seq: 1, lastCheckBucket: 999999, diamonds: 0,
        wanderers: [{
            id: 'legacy-gold-1', townId: 'town_giran', name: '舊版大盤商', avatar: '男騎士',
            alignmentValue: 0, currency: 'gold', itemId: highPriceId, en: 0, weight: 1,
            price: 99000000, spawnedAt: Date.now() - 1000, expiresAt: futureExp,
            broadcastStopped: false, quietAt: 0, dismissed: false, dismissedAt: 0
        }],
        boards: [{ contract: null, cooldownUntil: 0 }, { contract: null, cooldownUntil: 0 }, { contract: null, cooldownUntil: 0 }],
        nameHistory: [], updatedAt: Date.now()
    };
    ctx.localStorage.setItem('fb5_pandora_relic_market_v1', JSON.stringify(legacyState));
    ctx.player.gold = 100000;
    ctx.player.inv = [{ id: highPriceId, en: 0, cnt: 1, uid: 'u_high_1' }];
    ctx.window.performWanderingBuyerTrade('legacy-gold-1');
    assert.equal(ctx.player.gold, 100000 + 5000000, '舊存檔超高價收購單實際成交金幣須受 500 萬絕對上限保護');
    assert.equal(ctx.player.inv.length, 0, '成交後應正常消耗交付物品');

    // 壓力抽樣：執行 50 次時間桶推進觸發 wanderingBuyerSystemTick，檢驗所有實際生成之金幣收購 NPC
    const origNow = Date.now;
    let fakeNow = Date.parse('2026-05-04T00:00:00Z');
    ctx.Date = class extends Date {
        static now() { return fakeNow; }
    };
    let generatedGoldBuyers = 0;
    try {
        for (let step = 0; step < 50; step++) {
            fakeNow += 15 * 60 * 1000;
            ctx.window.wanderingBuyerSystemTick();
            for (const townId of Object.keys(ctx.DB.towns || {})) {
                const buyers = ctx.window.getWanderingBuyersForTown(townId) || [];
                for (const b of buyers) {
                    if (b.currency !== 'gold') continue;
                    generatedGoldBuyers++;
                    assert.equal(shopSet.has(b.itemId), false, `實戰生成之金幣收購 NPC 不可收購商店貨 ${b.itemId}`);
                    const cap = rules.computePriceCap(b.itemId, b.en);
                    assert.ok(b.price >= 1 && b.price <= cap, `報價 ${b.price} 不可超過安全上限 ${cap}`);
                    assert.ok(b.price <= 5000000, '單筆報價不可超過 500 萬金幣');
                }
            }
        }
    } finally {
        ctx.Date = Date;
        Date.now = origNow;
    }
    assert.ok(generatedGoldBuyers >= 10, `應成功生成足量金幣收購 NPC 樣本（實測 ${generatedGoldBuyers}）`);
});

// === 規範守門：台灣在地用語零禁用詞 & RPG 模組零 Emoji ===

test('v5.0.4 規範守門: 改動檔案台灣在地禁用詞 0 命中且 rpg 檔案零 Emoji', () => {
    // 以 Unicode 碼點建構禁用詞清單，避免測試檔自身觸發靜態字面掃描
    const banned = [
        '\u576f\u5b50', '\u55ae\u62bd', '\u88f8\u885d', '\u6982\u7387',
        '\u9ed8\u8a8d', '\u8a5e\u689d', '\u62c9\u6eff', '\u4fe1\u606f', '\u754c\u9762'
    ];
    const changedFiles = [
        'rpg/rpg-toi.js',
        'rpg/rpg-scene-hall-modal.js',
        'js/24-pandora-relic-market.js',
        'js/25-clan-system.js',
        'tests/unit/v504-economy-safety.test.mjs'
    ];
    for (const rel of changedFiles) {
        const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        for (const word of banned) {
            assert.equal(txt.includes(word), false, `${rel} 不可出現禁用詞`);
        }
    }
    const emojiRe = /\p{Extended_Pictographic}/u;
    assert.equal(emojiRe.test(fs.readFileSync(path.join(ROOT, 'rpg/rpg-toi.js'), 'utf8')), false);
    assert.equal(emojiRe.test(fs.readFileSync(path.join(ROOT, 'rpg/rpg-scene-hall-modal.js'), 'utf8')), false);
});
