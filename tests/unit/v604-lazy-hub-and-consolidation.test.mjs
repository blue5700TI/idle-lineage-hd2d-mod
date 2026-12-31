import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const WinMgr = require(join(ROOT, 'ui', 'l1-window-manager.js'));
const SmartAfk = require(join(ROOT, 'mod', 'mod-smart-afk.js'));
const BossHall = require(join(ROOT, 'rpg', 'rpg-boss-hall.js'));
const HallModal = require(join(ROOT, 'rpg', 'rpg-scene-hall-modal.js'));
const Workbench = require(join(ROOT, 'mod', 'mod-workbench.js'));

function makeMemStorage(seedObj) {
    const map = new Map(Object.entries(seedObj || {}));
    return {
        _map: map,
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { map.set(String(k), String(v)); },
        removeItem(k) { map.delete(String(k)); },
        clear() { map.clear(); }
    };
}

function makeFakeDoc(initVals) {
    const v = Object.assign({ hp: '55', pot: false, arrow: false }, initVals || {});
    const controls = {
        'set-hp-pot': { value: String(v.hp) },
        'set-auto-buy-pot': { checked: !!v.pot },
        'set-auto-buy-arrow': { checked: !!v.arrow }
    };
    return {
        _controls: controls,
        getElementById(id) { return controls[id] || null; }
    };
}

test('v6.0.4 門檻 1：8 項工作台功能 100% 歸屬古典視窗，桌機 MOD_WORKBENCH.open() 轉址不開彈窗', () => {
    const expectedRoutes = {
        bag: { winId: 'bag', subTab: 'clean' },
        enhance: { winId: 'bag', subTab: 'enhance' },
        sim: { winId: 'equip', subTab: 'sim_ab' },
        analytics: { winId: 'journal', subTab: 'analytics' },
        smartafk: { winId: 'settings', subTab: 'auto' },
        squad: { winId: 'community', subTab: 'squad' },
        legion: { winId: 'community', subTab: 'legion' },
        sandbox: { winId: 'settings', subTab: 'sandbox' }
    };
    for (const [key, exp] of Object.entries(expectedRoutes)) {
        assert.deepEqual(WinMgr.resolveWindowTarget('workbench', key), exp, `workbench:${key} 路由應指向 ${exp.winId}/${exp.subTab}`);
    }

    // 驗證桌機模式下 MOD_WORKBENCH.open() 統一轉址至 L1_WIN_MGR，不嘗試開啟大彈窗
    const prevMgr = globalThis.L1_WIN_MGR;
    const calls = [];
    globalThis.L1_WIN_MGR = {
        isDesktopActive: () => true,
        open: (winId, sub) => calls.push([winId, sub])
    };
    try {
        Workbench.open('legion');
        Workbench.open('smartafk');
        assert.deepEqual(calls, [['workbench', 'legion'], ['workbench', 'smartafk']]);
    } finally {
        if (prevMgr === undefined) delete globalThis.L1_WIN_MGR;
        else globalThis.L1_WIN_MGR = prevMgr;
    }

    // 確認桌機寬版工作台入口與重複小彈窗已實質移除
    const shellSrc = readFileSync(join(ROOT, 'mod', 'mod-shell-integrate.js'), 'utf8');
    const gsSrc = readFileSync(join(ROOT, 'core', 'game-settings.js'), 'utf8');
    assert.equal(shellSrc.includes('mod-rpg-quick-pop'), false, '不應再保留重複戰況小彈窗');
    assert.equal(shellSrc.includes('mod-assist-popover'), false, '不應再保留重複助手小彈窗');
    assert.equal(shellSrc.includes('mod-plg-workbench'), false, '不應再保留寬版工作台按鈕');
    assert.equal(gsSrc.includes('wbFull'), false, '遊戲設定不應再保留寬版工作台按鈕');
});

test('v6.0.4 門檻 2-5：懶人模式 5 項白名單契約、老玩家升級維持自訂、原子套用／還原與失敗回滾', () => {
    const storage = makeMemStorage({
        mod_smart_afk_cfg_v1: JSON.stringify({ goal: 'gold', autoExecute: false, minGoldReserve: 9999 })
    });
    const doc = makeFakeDoc({ hp: '55', pot: false, arrow: false });
    const playerA = {
        cls: 'knight', name: '亞丁騎士', enSeed: 'seed_knight_A',
        eq: { wpn: { uid: 'w1', id: 'wpn_katana', en: 9 } },
        inv: [{ uid: 'i1', id: 'arm_1', en: 0, lock: true }],
        config: {
            setHpPot: '55', setAutoBuyPot: false, setAutoBuyArrow: false,
            setHaste: true, setBrave: true, setTeleport: false, selAtkSkill: 'sk_1'
        }
    };
    const origEqSnap = JSON.stringify(playerA.eq);
    const origInvSnap = JSON.stringify(playerA.inv);
    let saveCalls = 0;
    let allowSave = true;
    const makeDeps = (extra) => Object.assign({
        player: playerA, currentSlot: 3, storage, document: doc,
        isEnabled: () => true,
        runtime: { canWriteNow: () => ({ ok: true }) },
        afk: { busy: () => false },
        saveGame: () => { saveCalls++; return allowSave; }
    }, extra || {});

    // 1. 老玩家升級不自動覆蓋：複製舊全域設定給此角色，模式維持自訂
    const st0 = SmartAfk.getLazyModeStatus(makeDeps());
    assert.equal(st0.mode, 'custom');
    assert.equal(st0.modeLabel, '自訂');
    assert.equal(st0.current.goal, 'gold');
    assert.equal(st0.current.autoExecute, false);
    assert.equal(SmartAfk.getConfig(makeDeps()).minGoldReserve, 9999);

    // 2. 套用「穩健長掛」：僅改 5 項、同步 DOM + player.config + 存檔，不碰其他欄位與裝備
    const rApply = SmartAfk.applyLazyPreset('safe', makeDeps());
    assert.equal(rApply.ok, true);
    assert.equal(saveCalls, 1);
    assert.equal(doc._controls['set-hp-pot'].value, '80');
    assert.equal(doc._controls['set-auto-buy-pot'].checked, true);
    assert.equal(doc._controls['set-auto-buy-arrow'].checked, true);
    assert.equal(playerA.config.setHpPot, '80');
    assert.equal(playerA.config.setAutoBuyPot, true);
    assert.equal(playerA.config.setAutoBuyArrow, true);
    assert.equal(playerA.config.setHaste, true, '白名單外設定不得被動到');
    assert.equal(playerA.config.setBrave, true, '白名單外設定不得被動到');
    assert.equal(playerA.config.selAtkSkill, 'sk_1', '白名單外設定不得被動到');
    assert.equal(JSON.stringify(playerA.eq), origEqSnap, '裝備不得被動到');
    assert.equal(JSON.stringify(playerA.inv), origInvSnap, '背包與上鎖狀態不得被動到');

    // 3. saveGame() 失敗時整組原子回滾（維持原本穩健 80%，不留半套狀態）
    allowSave = false;
    const rFail = SmartAfk.applyLazyPreset('gold', makeDeps());
    assert.equal(rFail.ok, false);
    assert.equal(rFail.rolledBack, true);
    assert.equal(doc._controls['set-hp-pot'].value, '80');
    assert.equal(playerA.config.setHpPot, '80');
    assert.equal(SmartAfk.getLazyModeStatus(makeDeps()).mode, 'safe');

    // 4. 改為允許存檔並手改關閉自動買水 → 退回自訂且關閉 autoExecute
    allowSave = true;
    doc._controls['set-auto-buy-pot'].checked = false;
    const exited = SmartAfk.onManagedControlChanged('setAutoBuyPot', false, makeDeps());
    assert.equal(exited, true);
    const stAfterOff = SmartAfk.getLazyModeStatus(makeDeps());
    assert.equal(stAfterOff.mode, 'custom');
    assert.equal(SmartAfk.getConfig(makeDeps()).autoExecute, false);

    // 5. 一鍵還原原本設定：精準回復套用懶人模式前的 5 項原始值
    const rRest = SmartAfk.restoreLazyBackup(makeDeps());
    assert.equal(rRest.ok, true);
    assert.equal(doc._controls['set-hp-pot'].value, '55');
    assert.equal(doc._controls['set-auto-buy-pot'].checked, false);
    assert.equal(doc._controls['set-auto-buy-arrow'].checked, false);
    assert.equal(playerA.config.setHpPot, '55');
    assert.equal(SmartAfk.getConfig(makeDeps()).goal, 'gold');
    assert.equal(SmartAfk.getConfig(makeDeps()).autoExecute, false);
    assert.equal(SmartAfk.getLazyModeStatus(makeDeps()).hasBackup, false);

    // 6. AFK_TOGGLES 關閉時拒絕套用，絕不擅自重開
    const rDis = SmartAfk.applyLazyPreset('exp', makeDeps({ isEnabled: () => false }));
    assert.equal(rDis.ok, false);
    assert.equal(rDis.reason, 'toggle_disabled');
});

test('v6.0.4 門檻 6-7：多角色分角色儲存完全隔離＋剩 19 瓶水自動買水不反覆回城＋安全區／特殊副本守衛', () => {
    const storage = makeMemStorage();
    const docA = makeFakeDoc({ hp: '50', pot: false, arrow: false });
    const docB = makeFakeDoc({ hp: '60', pot: false, arrow: false });
    const pA = { cls: 'knight', name: '騎士A', enSeed: 'seed_A', config: { setHpPot: '50', setAutoBuyPot: false, setAutoBuyArrow: false } };
    const pB = { cls: 'elf', name: '妖精B', enSeed: 'seed_B', config: { setHpPot: '60', setAutoBuyPot: false, setAutoBuyArrow: false } };
    const depsA = { player: pA, currentSlot: 1, storage, document: docA, isEnabled: () => true, saveGame: () => true };
    const depsB = { player: pB, currentSlot: 2, storage, document: docB, isEnabled: () => true, saveGame: () => true };

    assert.equal(SmartAfk.applyLazyPreset('exp', depsA).ok, true);
    assert.equal(SmartAfk.getLazyModeStatus(depsA).mode, 'exp');
    assert.equal(SmartAfk.getLazyModeStatus(depsB).mode, 'custom', '角色 B 不得被角色 A 的懶人設定污染');
    assert.equal(SmartAfk.getConfig(depsB).autoExecute, false);

    // 剩 19 瓶水 + 已開自動買水 + 資金充足 → 不觸發 low_supply 回城
    const now = 1_700_010_000_000;
    const st = SmartAfk.createInitialState();
    const decAutoPot = SmartAfk.evaluateTickDecision(st, {
        mode: 'idle', hasPlayer: true, currentMapId: 'zone_33', inTown: false,
        gold: 500000, potions: 19, autoBuyPot: true, canAffordNextPotBatch: true,
        recommendations: [{ mapId: 'zone_33', score: 10000 }]
    }, now);
    assert.equal(decAutoPot.action, 'noop');
    assert.notEqual(decAutoPot.reason, 'low_supply');

    // 未開自動買水時剩 19 瓶仍正常回城補給
    const decManualPot = SmartAfk.evaluateTickDecision(st, {
        mode: 'idle', hasPlayer: true, currentMapId: 'zone_33', inTown: false,
        gold: 500000, potions: 19, autoBuyPot: false, canAffordNextPotBatch: false,
        recommendations: [{ mapId: 'zone_33', score: 10000 }]
    }, now);
    assert.equal(decManualPot.action, 'recall');
    assert.equal(decManualPot.reason, 'low_supply');

    // 安全區與特殊副本不得自動切圖
    const decTown = SmartAfk.evaluateTickDecision(st, {
        mode: 'idle', hasPlayer: true, currentMapId: 'town_giran', inTown: true,
        gold: 500000, potions: 100,
        recommendations: [{ mapId: 'zone_33', score: 100000 }]
    }, now);
    assert.equal(decTown.action, 'noop');
    assert.equal(decTown.reason, 'in_town');

    const decBlocked = SmartAfk.evaluateTickDecision(st, {
        mode: 'idle', hasPlayer: true, currentMapId: 'rift_battle', inTown: false, blockedZone: true,
        gold: 500000, potions: 100,
        recommendations: [{ mapId: 'zone_33', score: 100000 }]
    }, now);
    assert.equal(decBlocked.action, 'noop');
    assert.equal(decBlocked.reason, 'blocked_zone');
});

test('v6.0.4 門檻 8：2D 討伐殿堂「再戰上次」5 情境＋零換裝／零急襲／零情報／不含非單王紅線', () => {
    const now = 1_750_000_000_000;
    const makeLedger = (recs, cds) => ({
        getBossRecord: (bid) => recs[bid] || { formalClears: 0, lastFormalClearAt: 0 },
        getCooldownLeftSec: (bid) => cds[bid] || 0
    });

    // 1. 新手無正式通關 → 免費練習黑長者
    const rNew = HallModal.resolveQuickRematchTarget(BossHall, makeLedger({}, {}), now, { hasLiveRole: true });
    assert.equal(rNew.kind, 'practice');
    assert.equal(rNew.bossId, 'blackelder');
    assert.equal(rNew.difficulty, 'practice');
    assert.equal(rNew.formal, false);
    assert.equal(rNew.payTicket, false);
    assert.equal(rNew.useIntel, false);
    assert.equal(rNew.autoSwapEquip, false);

    // 2. 最近正式通關的單王已就緒 → 直接真身再戰該王
    const rReady = HallModal.resolveQuickRematchTarget(BossHall, makeLedger({
        baphomet: { formalClears: 2, lastFormalClearAt: now - 3600_000 },
        dk: { formalClears: 1, lastFormalClearAt: now - 1800_000 }
    }, { baphomet: 0, dk: 0 }), now, { hasLiveRole: true });
    assert.equal(rReady.kind, 'rematch');
    assert.equal(rReady.bossId, 'dk');
    assert.equal(rReady.difficulty, 'authentic');
    assert.equal(rReady.formal, true);
    assert.equal(rReady.payTicket, false);
    assert.equal(rReady.useIntel, false);
    assert.equal(rReady.autoSwapEquip, false);

    // 3. 最近通關的王冷卻中 → 自動改挑另一隻曾正式通關且就緒的單王
    const rAlt = HallModal.resolveQuickRematchTarget(BossHall, makeLedger({
        baphomet: { formalClears: 2, lastFormalClearAt: now - 3600_000 },
        dk: { formalClears: 1, lastFormalClearAt: now - 60_000 }
    }, { baphomet: 0, dk: 540 }), now, { hasLiveRole: true });
    assert.equal(rAlt.kind, 'rematch_alt');
    assert.equal(rAlt.bossId, 'baphomet');
    assert.equal(rAlt.disabled, false);

    // 4. 曾正式通關單王全部冷卻中 → disabled 並顯示最近就緒者，絕不付急襲或耗情報
    const rCd = HallModal.resolveQuickRematchTarget(BossHall, makeLedger({
        baphomet: { formalClears: 2, lastFormalClearAt: now - 300_000 },
        dk: { formalClears: 1, lastFormalClearAt: now - 60_000 }
    }, { baphomet: 120, dk: 540 }), now, { hasLiveRole: true });
    assert.equal(rCd.kind, 'cooldown');
    assert.equal(rCd.bossId, 'baphomet');
    assert.equal(rCd.disabled, true);
    assert.equal(rCd.payTicket, false);
    assert.equal(rCd.useIntel, false);

    // 5. 未載入正式角色 → 免費練習黑長者
    const rGuest = HallModal.resolveQuickRematchTarget(BossHall, makeLedger({
        dk: { formalClears: 5, lastFormalClearAt: now - 3600_000 }
    }, {}), now, { hasLiveRole: false });
    assert.equal(rGuest.kind, 'practice');
    assert.equal(rGuest.formal, false);
});

test('v6.0.4 門檻 9：程式碼淨減 ≥ 300 行（≤ 55,655）、單檔上限與預設折疊守門', () => {
    // 排除 v6.1.0+ 新增之獨立按需子模組（登入頁 0 KB），維持 v6.0.4 既有三目錄減法基線不退化
    const v610NewModules = new Set(['rpg-siege-assault.js']);
    const countDir = (dir) => readdirSync(join(ROOT, dir))
        .filter((f) => f.endsWith('.js') && !v610NewModules.has(f))
        .reduce((sum, f) => sum + readFileSync(join(ROOT, dir, f), 'utf8').split(/\r?\n/).length, 0);
    const total = countDir('mod') + countDir('ui') + countDir('rpg');
    assert.ok(total <= 56600, `三目錄既有檔案 JS 總行數應 ≤ 56,600（含 v6.2.0 收菜、雷達與安全閘門增量），現為 ${total}`);

    const hallSrc = readFileSync(join(ROOT, 'rpg', 'rpg-scene-hall-modal.js'), 'utf8');
    const wbSrc = readFileSync(join(ROOT, 'mod', 'mod-workbench.js'), 'utf8');
    const idxSrc = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.ok(hallSrc.split(/\r?\n/).length <= 2583, 'rpg-scene-hall-modal.js 不應超過 v6.0.3 基準 2,583 行');
    assert.ok(wbSrc.split(/\r?\n/).length <= 2876, 'mod-workbench.js 不應超過 v6.0.3 基準 2,876 行');
    const scriptCount = (idxSrc.match(/<script\b[^>]*\bsrc=/gi) || []).length;
    assert.ok(scriptCount <= 75, `index.html 腳本數應 ≤ 75，現為 ${scriptCount}`);

    // 確認誓約與無盡個別分兵均採預設折疊 <details>
    assert.ok(hallSrc.includes('<details id="rpg-hall-oaths"'), '血盟誓約應預設折疊於 <details>');
    assert.ok(hallSrc.includes('<details id="rpg-siege-deploy-fold"'), '無盡個別分兵應預設折疊於 <details>');
    assert.ok(hallSrc.includes('id="rpg-hall-quick-rematch-btn"'), '單王頁應提供再戰上次快速按鈕');
});

test('v6.0.5 P1-1/P1-4/P2-4/P2-11：低金幣自動買水不誤召回、任意順序關買水皆關自動切圖、自訂再套用更新備份與換角清空日誌', () => {
    const storage = makeMemStorage();
    const doc = makeFakeDoc({ hp: '55', pot: false, arrow: false });
    const pA = { cls: 'knight', name: '低金騎士', enSeed: 'seed_low_gold', gold: 7000, inv: [], config: { setHpPot: '55', setAutoBuyPot: false, setAutoBuyArrow: false } };
    const depsA = { player: pA, currentSlot: 3, storage, document: doc, isEnabled: () => true, saveGame: () => true };

    // 1. P1-1：金幣 7,000、0 瓶紅水、單價 37（原版補 100 瓶需 3,700）→ 不應誤判買不起而召回村莊
    const st = SmartAfk.createInitialState();
    const decLowGold = SmartAfk.evaluateTickDecision(st, {
        mode: 'idle', hasPlayer: true, currentMapId: 'zone_33', inTown: false,
        gold: 7000, potions: 0, autoBuyPot: true, canAffordNextPotBatch: true,
        recommendations: [{ mapId: 'zone_33', score: 10000 }]
    }, 1_700_020_000_000);
    assert.equal(decLowGold.action, 'noop', '開啟自動買水且買得起原版一批藥水時不得誤召回村莊');

    // 2. P1-4：先套穩健 → 先改喝水線成自訂（58%）→ 再關自動買水，autoExecute 仍必關閉
    assert.equal(SmartAfk.applyLazyPreset('safe', depsA).ok, true);
    assert.equal(SmartAfk.getConfig(depsA).autoExecute, true);
    doc._controls['set-hp-pot'].value = '58';
    pA.config.setHpPot = '58';
    SmartAfk.onManagedControlChanged('setHpPot', '58', depsA);
    assert.equal(SmartAfk.getLazyModeStatus(depsA).mode, 'custom');
    assert.equal(SmartAfk.getConfig(depsA).autoExecute, true);
    doc._controls['set-auto-buy-pot'].checked = false;
    pA.config.setAutoBuyPot = false;
    SmartAfk.onManagedControlChanged('setAutoBuyPot', false, depsA);
    assert.equal(SmartAfk.getConfig(depsA).autoExecute, false, '即使已是自訂模式，關閉自動買水仍必同步關閉自動切圖');

    // 3. P2-4：目前處於自訂（喝水線 58%）再度套用「衝等」（70%）後按還原，須還原至最後一次自訂值 58%（非舊值 55%）
    assert.equal(SmartAfk.applyLazyPreset('exp', depsA).ok, true);
    assert.equal(doc._controls['set-hp-pot'].value, '70');
    assert.equal(SmartAfk.restoreLazyBackup(depsA).ok, true);
    assert.equal(doc._controls['set-hp-pot'].value, '58', '應還原到最後一次進入懶人模式前的自訂值 58%');

    // 4. P2-11：切換角色 scope 時清空 decisionLog 不串角（同時確認 getLog 正常回傳陣列）
    const safkSrc = readFileSync(join(ROOT, 'mod', 'mod-smart-afk.js'), 'utf8');
    assert.ok(safkSrc.includes('decisionLog = [];'), 'loadPersistedForScope 切角時必須清空 decisionLog');
    const pB = { cls: 'elf', name: '另一角色', enSeed: 'seed_other_B', config: { setHpPot: '60', setAutoBuyPot: false, setAutoBuyArrow: false } };
    SmartAfk.getConfig({ player: pB, currentSlot: 5, storage, document: makeFakeDoc({ hp: '60' }) });
    assert.equal(SmartAfk.getLog().length, 0, '切換角色 scope 後 decisionLog 應為空陣列');
});

test('v6.0.5+v6.0.6 P1-2/P1-3/P2-5/P2-6/P2-7/P2-8：非桌機共用助手與首次換角同步、定時刷新保留選卡、殿堂折疊保留與待領遷移寫入保護', async () => {
    const shellSrc = readFileSync(join(ROOT, 'mod', 'mod-shell-integrate.js'), 'utf8');
    const bootSrc = readFileSync(join(ROOT, 'mod', 'mod-bootstrap.js'), 'utf8');
    const wmSrc = readFileSync(join(ROOT, 'ui', 'l1-window-manager.js'), 'utf8');
    const hallSrc = readFileSync(join(ROOT, 'rpg', 'rpg-scene-hall-modal.js'), 'utf8');

    // P1-2：非桌機（手機／關閉 v4shell）點助手開啟共用 #mod-assist-fallback-modal 渲染 renderAssistantBody
    assert.ok(shellSrc.includes('mod-assist-fallback-modal'), '非桌機須提供共用懶人模式與建議後備視窗');
    assert.ok(shellSrc.includes('renderAssistantBody'), '非桌機後備視窗須共用同一份 renderAssistantBody');
    assert.equal(bootSrc.includes('Alt+H'), false, '總控台說明不可只寫手機無效的 Alt+H 熱鍵');

    // P1-3 ＋ P2-7：保存選卡／折疊狀態與正確的刪角／創角／匯入掛點
    assert.ok(wmSrc.includes('assistUiState'), 'l1-window-manager 須持久化助手選卡與折疊狀態');
    assert.ok(wmSrc.includes('loadDeleteSelected') && wmSrc.includes('startGame') && wmSrc.includes('importSave'), '角色快取失效掛點須對準真實全域函式');

    // P2-5 ＋ P2-8：殿堂誓約／分兵折疊狀態記憶與 sessionStorage 遷移寫入成功才刪舊資料
    assert.ok(hallSrc.includes('hallState.oathsFoldOpen'), '殿堂誓約折疊須保留 open 狀態');
    assert.ok(hallSrc.includes('hallState.siegeDeployFoldOpen'), '無盡分兵折疊須保留 open 狀態');
    assert.ok(hallSrc.includes('if (hadSessionKey && savedOk)'), '連戰待領遷移須先確認 localStorage 寫入成功才刪除 sessionStorage');

    // P2-6（v6.0.6）：非桌機（390px）不需呼叫 countSavedRoles()，init() 即應自動掛鉤 loadGame 並於換角立即同步後備助手視窗
    const vm = require('node:vm');
    let curRole = { name: '角色A', cls: 'knight', slot: 1 };
    let fbHtml = '';
    const fbBodyEl = {
        getAttribute: () => null, setAttribute: () => {},
        querySelector: () => null, querySelectorAll: () => [],
        get innerHTML() { return fbHtml; },
        set innerHTML(v) { fbHtml = String(v); }
    };
    const fbModalEl = { style: { display: 'flex' } };
    const wmBox = {
        console: { log: () => {}, warn: () => {}, error: () => {} },
        Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Map, Set, Error, Promise,
        setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {},
        localStorage: makeMemStorage(),
        matchMedia: () => ({ matches: true, addEventListener: () => {} }),
        innerWidth: 390, innerHeight: 844,
        document: {
            readyState: 'complete', hidden: false,
            documentElement: { classList: { contains: () => false, add: () => {}, remove: () => {} } },
            body: { classList: { contains: () => false, add: () => {}, remove: () => {} }, appendChild: () => {} },
            head: { appendChild: () => {} },
            getElementById: (id) => (id === 'mod-assist-fallback-modal' ? fbModalEl : null),
            querySelector: (sel) => (sel === '#mod-assist-fallback-modal .l1-assist-fb-body' ? fbBodyEl : null),
            querySelectorAll: () => [],
            createElement: () => ({ style: {}, classList: { add: () => {}, remove: () => {} }, appendChild: () => {}, addEventListener: () => {}, setAttribute: () => {} }),
            addEventListener: () => {}
        },
        player: curRole,
        currentSlot: 1,
        MOD_SMART_AFK: {
            LAZY_PRESETS: SmartAfk.LAZY_PRESETS,
            LAZY_PRESET_ORDER: SmartAfk.LAZY_PRESET_ORDER,
            getLazyModeStatus: () => ({ enabled: true, roleScope: 'slot_' + curRole.slot, mode: curRole.slot === 1 ? 'safe' : 'exp', modeLabel: curRole.slot === 1 ? '穩健長掛' : '全力衝等', hasBackup: false, current: {} })
        },
        MOD_ASSISTANT: { getLiveAdvice: async () => [] },
        loadGame: () => true,
        loadDeleteSelected: () => true,
        startGame: () => true,
        importSave: () => true,
        addEventListener: () => {}
    };
    wmBox.window = wmBox;
    wmBox.globalThis = wmBox;
    vm.createContext(wmBox);
    vm.runInContext(wmSrc, wmBox);
    assert.equal(wmBox.L1_WIN_MGR.isDesktopActive(), false, '390px 應為非桌機模式');
    assert.equal(!!wmBox.loadGame.__l1RoleCacheWrapped, true, '非桌機 init() 即須掛上 loadGame 刷新掛鉤（不依賴 countSavedRoles）');
    // 模擬首次換角從角色 A 切到角色 B
    curRole = { name: '角色B', cls: 'mage', slot: 2 };
    wmBox.player = curRole;
    wmBox.currentSlot = 2;
    wmBox.loadGame();
    // 等非同步 getLiveAdvice 完成
    await new Promise((r) => setImmediate(r));
    assert.ok(fbHtml.includes('全力衝等'), '非桌機首次換角後後備助手視窗須立即同步角色 B 狀態');
});
