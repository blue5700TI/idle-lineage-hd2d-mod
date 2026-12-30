import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const modeCtrlMod = require('../../core/mode-controller.js');
const sandboxMod = require('../../mod/mod-sandbox-rules.js');
const assetsMod = require('../../rpg/rpg-scene-assets.js');
const saveBridgeMod = require('../../rpg/rpg-save-bridge.js');
const bossHallMod = require('../../rpg/rpg-boss-hall.js');
const assistantMod = require('../../mod/mod-assistant.js');

function makeMemStorage(init = {}) {
    const m = new Map(Object.entries(init));
    return {
        get length() { return m.size; },
        key: (i) => Array.from(m.keys())[i] ?? null,
        getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
        setItem: (k, v) => { m.set(String(k), String(v)); },
        removeItem: (k) => { m.delete(String(k)); },
        clear: () => { m.clear(); },
        _map: m
    };
}

test('v6.0.3 P0-1：mode-controller 方案 C 可補時間口徑（10 分鐘／25 小時封頂／正式戰 180s＋停 600s／練習 30 分鐘／未掛機與沙盒排除）', async () => {
    let fakeNow = 1_700_000_000_000;
    let stamps = [];
    let timersStarted = 0;
    let timersStopped = 0;
    let idleRunning = true;
    let sandboxOn = false;
    let playerDead = false;

    const mc = modeCtrlMod.createModeController({
        now: () => fakeNow,
        isIdleRunning: () => idleRunning,
        isSandboxActive: () => sandboxOn,
        getPlayerSnapshot: () => ({ slot: 3, dead: playerDead, name: '騎士', cls: 'knight' }),
        stopTimers: () => { timersStopped++; return true; },
        startTimers: () => { timersStarted++; return true; },
        stampOffline: () => { stamps.push(fakeNow - mc.getRpgPendingMs(fakeNow)); return true; }
    });

    // 1. 選王頁停留 10 分鐘 → 可補 600,000ms
    await mc.enterRpg({});
    assert.equal(timersStopped, 1);
    fakeNow += 10 * 60 * 1000;
    assert.equal(mc.getRpgPendingMs(fakeNow), 600_000);
    // 2. 正式戰鬥推進 180 秒（3,600 步 × 50ms），再看戰報 600 秒 → 只扣 180s
    mc.recordFormalCombatMs(180 * 1000);
    fakeNow += 180 * 1000;
    assert.equal(mc.getRpgPendingMs(fakeNow), 600_000, '正式戰鬥 180 秒不補，原 600 秒停留仍完整保留');
    // 3. 停留 25 小時 → 封頂 24 小時
    fakeNow += 25 * 3600 * 1000;
    assert.equal(mc.getRpgPendingMs(fakeNow), 24 * 3600 * 1000, '超過 24 小時必須封頂 24 小時');
    const frozen = mc.freezeRpgReturn(fakeNow);
    assert.equal(frozen.eligible, true);
    assert.equal(frozen.pendingMs, 24 * 3600 * 1000);
    await mc.exitRpg({ idleWasRunning: true, deferTimerStart: true });
    assert.equal(timersStarted, 0, 'deferTimerStart=true 時應交由離線引擎恢復唯一計時器');
    assert.equal(mc.getRpgPendingMs(fakeNow), 24 * 3600 * 1000, '離場移交結算前不可提前清零待補時間');
    mc.clearRpgPending(frozen.sessionId);
    assert.equal(mc.getRpgPendingMs(fakeNow), 0);

    // 4. 練習 30 分鐘（不呼叫 recordFormalCombatMs）→ 全補 30 分鐘
    await mc.enterRpg({});
    fakeNow += 30 * 60 * 1000;
    assert.equal(mc.getRpgPendingMs(fakeNow), 30 * 60 * 1000);
    await mc.exitRpg({ idleWasRunning: true });
    assert.equal(timersStarted, 1);

    // 5. 進場前沒掛機／沙盒啟動／角色死亡 → eligible=false、pending=0
    for (const [label, setup] of [
        ['未掛機', () => { idleRunning = false; sandboxOn = false; playerDead = false; }],
        ['沙盒', () => { idleRunning = true; sandboxOn = true; playerDead = false; }],
        ['已死亡', () => { idleRunning = true; sandboxOn = false; playerDead = true; }]
    ]) {
        setup();
        await mc.enterRpg({});
        fakeNow += 600_000;
        assert.equal(mc.getRpgPendingMs(fakeNow), 0, `${label} 情境不可累計可補時間`);
        const fz = mc.freezeRpgReturn(fakeNow);
        assert.equal(fz.eligible, false, `${label} 應標記 eligible=false`);
        await mc.exitRpg({ idleWasRunning: idleRunning });
    }
});

test('v6.0.3 P0-1：core/offline-engine.js 單點 stamp 扣抵、settleRpgReturn 不免費補滿血魔、防重發與存檔失敗保護', async () => {
    const ls = makeMemStorage();
    let fakeNow = 1_700_000_000_000;
    let saveResult = true;
    let saveCalls = 0;
    let startTimerCalls = 0;
    let gotoCalls = [];
    let asMerc = false;
    let rpgPendingMs = 0;
    let clearedSids = [];
    let tickCount = 0;

    const fakeGameScreen = { classList: { contains: () => false } };
    const doc = {
        visibilityState: 'visible',
        getElementById: (id) => (id === 'game-screen' ? fakeGameScreen : null),
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => ({ style: {}, classList: { add: () => {}, remove: () => {} }, appendChild: () => {}, addEventListener: () => {} }),
        addEventListener: () => {},
        removeEventListener: () => {},
        body: { appendChild: () => {}, removeChild: () => {} }
    };
    const sandbox = {
        console: { log: () => {}, info: () => {}, warn: () => {}, error: () => {} },
        Math, JSON, Object, Array, Number, String, Boolean, RegExp, Map, Set, Error, Promise, parseInt, parseFloat, isNaN, isFinite,
        Date: Object.assign(function (...a) { return a.length ? new Date(...a) : new Date(fakeNow); }, { now: () => fakeNow }),
        performance: { now: () => fakeNow },
        setTimeout: (fn) => { fn(); return 1; },
        clearTimeout: () => {},
        setInterval: () => 1,
        clearInterval: () => {},
        requestAnimationFrame: (fn) => { fn(); return 1; },
        localStorage: ls,
        document: doc,
        addEventListener: () => {},
        removeEventListener: () => {},
        TICK_MS: 100,
        currentSlot: 3,
        state: { running: true, ff: false, inTick: false, ticks: 0, prideClimb: false, prideRanked: false, prideFloor: 0, oblivion: null },
        player: { cls: 'knight', name: '騎士', lv: 84, hp: 420, mhp: 2000, mp: 110, mmp: 500, exp: 1000, gold: 5000, dead: false, inv: [] },
        mapState: { current: 'zone_33', mobs: [], spawnAt: [] },
        DB: { maps: { zone_33: { n: '龍之谷', mobs: [] }, town_ti: { n: '說話之島村莊' } }, items: {} },
        L1_MODE_CTRL: {
            getRpgPendingMs: () => rpgPendingMs,
            clearRpgPending: (sid) => { clearedSids.push(sid); rpgPendingMs = 0; }
        },
        MOD_RUNTIME: { canWriteNow: () => ({ ok: true }) },
        currentRoleIsMercenary: () => asMerc,
        saveGame: () => { saveCalls++; return saveResult; },
        loadGame: () => true,
        changeMap: (m) => { sandbox.mapState.current = m; gotoCalls.push(m); },
        gotoMap: (m) => { sandbox.mapState.current = m; gotoCalls.push(m); },
        homeTown: () => 'town_ti',
        startGameTimers: () => { startTimerCalls++; },
        settleDeadMobs: () => {},
        tick: () => {
            tickCount++;
            sandbox.state.ticks++;
            sandbox.player.exp += 10;
            sandbox.player.gold += 5;
        },
        logSys: () => {},
        updateUI: () => {}
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(readFileSync(join(ROOT, 'core/offline-engine.js'), 'utf8'), sandbox);

    // 1. 2D 停留期間 stamp() 必須自動扣抵 rpgPendingMs（寫入 now - pending）
    rpgPendingMs = 600_000;
    sandbox.__afk.stamp();
    assert.equal(sandbox.__afk.readTs(), fakeNow - 600_000, 'stamp() 必須寫入 now - pendingMs，確保中途關頁離線結算不丟失');

    // 2. 殘血 (420/2000) 離場結算 10 秒 (100 ticks)：有實際收益、同圖不無故 gotoMap、絕不免費補滿血魔
    const res1 = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_1', slot: 3, eligible: true, pendingMs: 10_000 });
    assert.equal(res1.ok, true);
    assert.equal(res1.settled, true);
    assert.equal(res1.ticks, 100);
    assert.equal(tickCount, 100);
    assert.equal(sandbox.player.exp, 2000);
    assert.equal(sandbox.player.hp, 420, 'rpg-return 存活收尾嚴禁免費補滿 HP');
    assert.equal(sandbox.player.mp, 110, 'rpg-return 存活收尾嚴禁免費補滿 MP');
    assert.equal(gotoCalls.length, 0, '同地圖離場結算不可無故重新 gotoMap 重生怪物');
    assert.ok(clearedSids.includes('sess_1'));
    assert.ok(sandbox.player._rpgReturnSettledIds.includes('sess_1'));

    // 3. 同一 sessionId 重複呼叫必須被拒（不重複發放）
    const resDup = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_1', slot: 3, eligible: true, pendingMs: 10_000 });
    assert.equal(resDup.settled, false);
    assert.equal(resDup.reason, 'already_settled');
    assert.equal(tickCount, 100);

    // 4. 存檔失敗時不可寫死 sessionId 也不可清零 pending
    saveResult = false;
    rpgPendingMs = 5_000;
    const clearedBefore = clearedSids.length;
    const resFail = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_fail', slot: 3, eligible: true, pendingMs: 5_000 });
    assert.equal(resFail.ok, false);
    assert.equal(resFail.saved, false);
    assert.equal(sandbox.player._rpgReturnSettledIds.includes('sess_fail'), false, '存檔失敗須撤銷 sessionId 以便重試');
    assert.equal(clearedSids.length, clearedBefore, '存檔失敗不可清除 pending');
    saveResult = true;

    // 5. 村莊／受僱傭兵／傲慢排名／rift_battle 不誤發收益
    sandbox.mapState.current = 'town_ti';
    const resTown = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_town', slot: 3, eligible: true, pendingMs: 60_000 });
    assert.equal(resTown.settled, false);
    assert.equal(resTown.reason, 'in_town');

    sandbox.mapState.current = 'zone_33';
    asMerc = true;
    const resMerc = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_merc', slot: 3, eligible: true, pendingMs: 60_000 });
    assert.equal(resMerc.settled, false);
    assert.equal(resMerc.reason, 'mercenary');
    asMerc = false;

    sandbox.state.prideClimb = true;
    sandbox.state.prideRanked = true;
    const resRank = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_rank', slot: 3, eligible: true, pendingMs: 60_000 });
    assert.equal(resRank.settled, false);
    assert.equal(resRank.reason, 'pride_ranked');
    sandbox.state.prideClimb = false;
    sandbox.state.prideRanked = false;

    sandbox.mapState.current = 'rift_battle';
    const resRift = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_rift', slot: 3, eligible: true, pendingMs: 60_000 });
    assert.equal(resRift.settled, false);
    assert.equal(resRift.reason, 'ineligible_map');
});

test('v6.0.3 P1-1：Phaser 追蹤建構與銷毀精準拆除本實例監聽器、推進 pendingDestroy 並清空靜態 TargetCamera', () => {
    const docListeners = new Set();
    const winListeners = new Set();
    const otherFn = () => {};
    docListeners.add(otherFn);
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    globalThis.document = {
        addEventListener: (_t, fn) => docListeners.add(fn),
        removeEventListener: (_t, fn) => docListeners.delete(fn)
    };
    globalThis.window = {
        addEventListener: (_t, fn) => winListeners.add(fn),
        removeEventListener: (_t, fn) => winListeners.delete(fn)
    };
    try {
        let stepForced = false;
        const fakePhaser = {
            GameObjects: { Graphics: { TargetCamera: { scene: { id: 'old_scene' }, sceneManager: { id: 'old_sm' }, scaleManager: { id: 'old_sc' } } } },
            Game: function FakeGame() {
                this.pendingDestroy = false;
                globalThis.document.addEventListener('visibilitychange', () => {});
                globalThis.window.addEventListener('blur', () => {});
                this.destroy = () => { this.pendingDestroy = true; };
                this.step = () => { stepForced = true; this.pendingDestroy = false; };
            }
        };
        const handle = assetsMod.createPhaserTracked(fakePhaser, {});
        assert.equal(docListeners.size, 2);
        assert.equal(winListeners.size, 1);
        assetsMod.destroyPhaserClean(handle);
        assert.equal(stepForced, true, 'pendingDestroy 時須同步推進完成銷毀');
        assert.equal(docListeners.size, 1, 'Phaser 監聽器應已移除且保留其他模組監聽器');
        assert.equal(docListeners.has(otherFn), true, '絕不可誤刪其他模組的監聽器');
        assert.equal(winListeners.size, 0);
        assert.ok(fakePhaser.GameObjects.Graphics.TargetCamera, 'TargetCamera 單例本體須保留供下次 setScene 使用');
        assert.equal(fakePhaser.GameObjects.Graphics.TargetCamera.scene, null, 'TargetCamera.scene 必須解除指向舊場景');
        assert.equal(fakePhaser.GameObjects.Graphics.TargetCamera.sceneManager, null, 'TargetCamera.sceneManager 必須解除指向舊管理器');
    } finally {
        globalThis.document = prevDoc;
        globalThis.window = prevWin;
    }
});

test('v6.0.3 P1-2：沙盒預設隔離所有 mod_* 進度鍵（守城／傲慢之塔／連戰待領／未來未知鍵），保留寫入鎖與介面偏好全域共用', () => {
    const isolated = [
        'mod_kent_siege_ledger_v1__s3_騎士',
        'mod_toi_expedition_v1',
        'mod_boss_hall_ledger_v2__s3_騎士',
        'mod_pending_rush_bonus_v1__s3_騎士',
        'mod_smart_afk_cfg_v1',
        'mod_squad_cmd_v1',
        'mod_future_windwood_siege_v1',
        'afk_ts_3',
        'lineage_idle_save_3'
    ];
    for (const k of isolated) {
        assert.equal(sandboxMod.isGameStateKey(k), true, `${k} 必須被沙盒隔離`);
    }
    const shared = [
        'mod_private_write_epoch_v1',
        'mod_private_mode_meta_v1',
        'mod_sandbox_v1_state',
        'mod_sandbox_v1_rules',
        'mod_sandbox_v1__foo',
        'fb5_sfx',
        'fb5_bgm',
        'mod_wb_last_tab_v1',
        'afk_toggles'
    ];
    for (const k of shared) {
        assert.equal(sandboxMod.isGameStateKey(k), false, `${k} 必須維持全域共用不隔離`);
    }

    // 端對端驗證：在沙盒中寫入守城帳本與傲慢之塔帳本，退出後正式帳本零污染
    const st = makeMemStorage({
        lineage_idle_save_1: '{"lv":80}',
        mod_kent_siege_ledger_v1__s1: '{"practiceWins":0}',
        mod_toi_expedition_v1: '{"bestFloor":2}',
        mod_private_write_epoch_v1: 'epoch_42'
    });
    const enter = sandboxMod.enterSandbox(st, 1, 1000);
    assert.equal(enter.ok, true);
    assert.equal(st.getItem('mod_sandbox_v1__mod_kent_siege_ledger_v1__s1'), '{"practiceWins":0}');
    assert.equal(st.getItem('mod_sandbox_v1__mod_toi_expedition_v1'), '{"bestFloor":2}');
    assert.equal(st.getItem('mod_sandbox_v1__mod_private_write_epoch_v1'), null, '跨分頁寫入鎖不可被複製進沙盒');
    // 模擬沙盒期間寫入到沙盒空間
    st.setItem('mod_sandbox_v1__mod_kent_siege_ledger_v1__s1', '{"practiceWins":99}');
    sandboxMod.exitSandbox(st);
    assert.equal(st.getItem('mod_kent_siege_ledger_v1__s1'), '{"practiceWins":0}', '退出沙盒後正式守城帳本必須 0% 污染');
    assert.equal(st.getItem('mod_toi_expedition_v1'), '{"bestFloor":2}', '退出沙盒後正式傲慢之塔帳本必須 0% 污染');
});

test('v6.0.3 P1-3：連戰待領印記持久化去重（跨重載不重發、存檔失敗回滾可重領）與 syncBeforeExit 誠實回報 saved', async () => {
    let allowSave = true;
    const livePlayer = { cls: 'knight', name: '騎士', lv: 84, hp: 1000, mhp: 2000, mp: 200, mmp: 500, gold: 10000, inv: [] };
    const mkBridge = () => saveBridgeMod.createSaveBridge({
        bossHallApi: bossHallMod,
        getLivePlayer: () => livePlayer,
        saveGame: () => allowSave,
        updateUI: () => {},
        stampOffline: () => {}
    });

    const b1 = mkBridge();
    await b1.enableLiveSync({ skipSnapshot: true });
    // 存檔失敗時整筆回滾（包含 committedRushIds），之後仍可重領
    allowSave = false;
    const failRes = b1.grantRushBonusSigils('rush_run_999', { blackelder: 2 });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.reason, 'save_failed');
    assert.equal(livePlayer.modBossSigils, undefined, '存檔失敗必須完整回滾 modBossSigils');

    // syncBeforeExit 存檔失敗時 ok 必須為 false（不可誤報 ok:true）
    const exitFail = b1.syncBeforeExit({ hp: 500, mhp: 2000, mp: 100, mmp: 500 });
    assert.equal(exitFail.ok, false);
    assert.equal(exitFail.saved, false);

    // 存檔成功後落盤 committedRushIds
    allowSave = true;
    const okRes = b1.grantRushBonusSigils('rush_run_999', { blackelder: 2 });
    assert.equal(okRes.ok, true);
    assert.equal(livePlayer.modBossSigils.counts.blackelder, 2);
    assert.ok(livePlayer.modBossSigils.committedRushIds.includes('rush_run_999'));

    // 模擬瀏覽器重新整理（全新 bridge 實例、空記憶體 Set），同 runId 必被持久化去重擋下
    const b2 = mkBridge();
    await b2.enableLiveSync({ skipSnapshot: true });
    const dupRes = b2.grantRushBonusSigils('rush_run_999', { blackelder: 2 });
    assert.equal(dupRes.ok, false);
    assert.equal(dupRes.reason, 'already_committed');
    assert.equal(livePlayer.modBossSigils.counts.blackelder, 2, '跨重載不可重複發放印記');
});

test('v6.0.3 P2-1～P2-4：角色數早停快取（60 秒 0 次多餘解壓）、助手帳本不串角、文案清理與行數守門', async () => {
    // 1. P2-1：ui/l1-window-manager.js countSavedRoles 快取與早停
    let summaryCalls = 0;
    const wmVm = {
        console: { log: () => {}, warn: (...a) => console.warn(...a), error: (...a) => console.error(...a) },
        Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Map, Set, Error,
        setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {},
        localStorage: makeMemStorage(),
        matchMedia: () => ({ matches: false, addEventListener: () => {} }),
        innerWidth: 1280, innerHeight: 800,
        document: {
            documentElement: { classList: { contains: () => false, add: () => {}, remove: () => {} } },
            body: { classList: { contains: () => false, add: () => {}, remove: () => {} }, appendChild: () => {} },
            head: { appendChild: () => {} },
            getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
            createElement: () => ({ style: {}, classList: { add: () => {}, remove: () => {} }, appendChild: () => {}, addEventListener: () => {}, setAttribute: () => {} }),
            addEventListener: () => {}
        },
        currentSlot: 3,
        slotSummary: (s) => { summaryCalls++; return (s === 1 || s === 3 || s === 4) ? { lv: 84 } : null; },
        loadGame: () => true,
        addEventListener: () => {},
        window: null, globalThis: null
    };
    wmVm.window = wmVm;
    wmVm.globalThis = wmVm;
    vm.createContext(wmVm);
    vm.runInContext(readFileSync(join(ROOT, 'ui/l1-window-manager.js'), 'utf8'), wmVm);

    // 連續模擬 60 秒 × 每 260ms 呼叫一次（230 次）
    for (let i = 0; i < 230; i++) {
        const c = wmVm.L1_WIN_MGR.countSavedRoles();
        assert.equal(c, 2, '找到第 2 名有效角色即早停回傳 2');
    }
    assert.equal(summaryCalls, 3, '首次掃到槽 1 與槽 3 即早停（3 次呼叫），後續 229 次輪詢必須為 0 次額外 slotSummary()');
    // 觸發 loadGame 失效快取後才重新掃描
    wmVm.loadGame(3);
    wmVm.L1_WIN_MGR.countSavedRoles();
    assert.equal(summaryCalls, 6, '事件失效後才重新計算');

    // 2. P2-2：mod-assistant.js 讀討伐殿堂帳本必須帶角色範圍，避免串角
    const assistSrc = readFileSync(join(ROOT, 'mod/mod-assistant.js'), 'utf8');
    assert.ok(assistSrc.includes('createBossHallLedger(undefined, scopeKey)'), 'mod-assistant.js 必須帶入角色帳本範圍 scopeKey');

    // 3. P2-3 & P2-4：文案清理＋後備圖集收斂＋檔案行數守門
    const hallSrc = readFileSync(join(ROOT, 'rpg/rpg-scene-hall-modal.js'), 'utf8');
    assert.equal(hallSrc.includes('（v6.0）'), false, '玩家可見按鈕不可含（v6.0）版本註記');
    assert.equal(hallSrc.includes('localStorage.setItem(k, JSON.stringify(list))'), true, '連戰待領應改存 localStorage');
    const gsSrc = readFileSync(join(ROOT, 'core/game-settings.js'), 'utf8');
    assert.ok(gsSrc.includes('智慧掛機分析與風險提示'), '設定項標題應區分分析啟用與自動切圖');
    const wbSrc = readFileSync(join(ROOT, 'mod/mod-workbench.js'), 'utf8');
    assert.equal(wbSrc.includes('兩段式安全倉庫調度'), false, '應移除工程語彙');

    const sceneLines = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8').split(/\r?\n/).length;
    const hudLines = readFileSync(join(ROOT, 'rpg/rpg-scene-hud.js'), 'utf8').split(/\r?\n/).length;
    const entLines = readFileSync(join(ROOT, 'rpg/rpg-scene-entities.js'), 'utf8').split(/\r?\n/).length;
    assert.ok(sceneLines <= 1400, `rpg-scene.js 超限 (${sceneLines}/1400)`);
    assert.ok(hudLines <= 2200, `rpg-scene-hud.js 超限 (${hudLines}/2200)`);
    assert.ok(entLines <= 1450, `rpg-scene-entities.js 超限 (${entLines}/1450)`);
});
