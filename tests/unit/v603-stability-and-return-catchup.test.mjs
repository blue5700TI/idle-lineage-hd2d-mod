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

    // 4. v6.0.5 P0-1：存檔失敗時立刻清掉 rpgSession（防存檔恢復後無限重領），失敗保護交由既有 _anchorHold 守住舊 afk_ts
    saveResult = false;
    rpgPendingMs = 3_600_000;
    sandbox.__afk.stamp(); // 寫入 60 分鐘前錨點
    const anchorBeforeFail = sandbox.__afk.readTs();
    assert.equal(anchorBeforeFail, fakeNow - 3_600_000);
    const clearedBefore = clearedSids.length;
    const resFail = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_fail', slot: 3, eligible: true, pendingMs: 3_600_000, entryMap: 'zone_33' });
    assert.equal(resFail.ok, false);
    assert.equal(resFail.saved, false);
    assert.equal(sandbox.player._rpgReturnSettledIds.includes('sess_fail'), false, '存檔失敗須撤銷 sessionId 以便必要時重試');
    assert.equal(clearedSids.length, clearedBefore + 1, '進入補跑前必須立即清除 rpgSession，防止恢復後重複倒扣錨點');
    assert.equal(rpgPendingMs, 0);
    assert.equal(sandbox.__afk.readTs(), anchorBeforeFail, '存檔失敗當下 _anchorHold 須保留原磁碟錨點不被蓋掉');

    // 存檔恢復成功後下一次 saveGame() 解除 _anchorHold 並把錨點推回 fakeNow（不再倒扣 60 分鐘），重登 3 次皆為 +0
    saveResult = true;
    assert.equal(sandbox.saveGame(), true);
    assert.equal(sandbox.__afk.readTs(), fakeNow, '存檔恢復後錨點須推進至當前時間，不可殘留 60 分鐘前');
    assert.equal(fakeNow - sandbox.__afk.readTs(), 0, '重登時離線差值必為 0（零重領）');

    // 5. v6.0.5 P2-1：cannot_write / slot_mismatch 提早返回時須恢復 startGameTimers，不可掛機凍結
    const stBeforeGuard = startTimerCalls;
    sandbox.MOD_RUNTIME.canWriteNow = () => ({ ok: false, reason: 'read_only' });
    const resRo = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_ro', slot: 3, eligible: true, pendingMs: 60_000, entryMap: 'zone_33' });
    assert.equal(resRo.reason, 'cannot_write');
    assert.equal(startTimerCalls, stBeforeGuard + 1, 'cannot_write 提早返回必須恢復掛機計時器');
    sandbox.MOD_RUNTIME.canWriteNow = () => ({ ok: true });
    const resSlot = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_slot', slot: 9, eligible: true, pendingMs: 60_000, entryMap: 'zone_33' });
    assert.equal(resSlot.reason, 'slot_mismatch');
    assert.equal(startTimerCalls, stBeforeGuard + 2, 'slot_mismatch 提早返回必須恢復掛機計時器');

    // 6. v6.0.6 P1/P2-10：雙向換圖與城鎮起點配攀登一律拒絕，絕不誤結算
    sandbox.mapState.current = 'zone_33';
    const resEntryTown = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_entry_town', slot: 3, eligible: true, pendingMs: 60_000, entryMap: 'town_ti' });
    assert.equal(resEntryTown.settled, false);
    assert.equal(resEntryTown.reason, 'in_town');

    // 野外進場 → 城鎮離場（反向換圖）：絕不可覆蓋成 zone_33 誤結算
    sandbox.mapState.current = 'town_ti';
    const resExitTown = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_exit_town', slot: 3, eligible: true, pendingMs: 60_000, entryMap: 'zone_33' });
    assert.equal(resExitTown.settled, false);
    assert.equal(resExitTown.reason, 'in_town');

    // 城鎮起點搭配離場傲慢攀登狀態：城鎮起點仍必被拒絕
    sandbox.mapState.current = 'zone_33';
    sandbox.state.prideClimb = true;
    sandbox.state.prideRanked = false;
    const resTownClimb = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_town_climb', slot: 3, eligible: true, pendingMs: 60_000, entryMap: 'town_ti' });
    assert.equal(resTownClimb.settled, false);
    assert.equal(resTownClimb.reason, 'in_town');

    // v6.0.7：攻城區起點（kent_outer）搭配非排名傲慢攀登仍必回 siege_area、0 ticks
    sandbox.isSiegeArea = (m) => m === 'kent_outer';
    const resSiegeClimb = await sandbox.__afk.settleRpgReturn({ sessionId: 'sess_siege_climb', slot: 3, eligible: true, pendingMs: 10_000, entryMap: 'kent_outer' });
    assert.equal(resSiegeClimb.settled, false);
    assert.equal(resSiegeClimb.reason, 'siege_area');
    sandbox.state.prideClimb = false;
    delete sandbox.isSiegeArea;

    // 7. 村莊／受僱傭兵／傲慢排名／rift_battle 不誤發收益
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

test('v6.0.5 P0-1/P2-2/P2-3/P2-9：跨角 slot 嚴格比對、offlineBusy 擋進 2D、連續進場保留待補與 Phaser 極速離場延遲銷毀', async () => {
    // 1. P0-1 路徑 B ＋ P2-9：slot 不符回 0、offlineBusy 擋進 2D、同槽未結清重進保留待補、skipStamp 不蓋錨點
    let fakeNow = 1_710_000_000_000;
    let curSlot = 3;
    let offlineBusy = true;
    let stamps = 0;
    const mc = modeCtrlMod.createModeController({
        now: () => fakeNow,
        isIdleRunning: () => true,
        isSandboxActive: () => false,
        isOfflineBusy: () => offlineBusy,
        getPlayerSnapshot: () => ({ slot: curSlot, dead: false, name: '角色' + curSlot, cls: 'knight', mapId: 'zone_33' }),
        stopTimers: () => true,
        startTimers: () => true,
        stampOffline: () => { stamps++; return true; }
    });

    // P2-9：離線補算進行中拒進 2D
    const rBusy = await mc.enterRpg({});
    assert.equal(rBusy.ok, false);
    assert.equal(rBusy.reason, 'offline_catchup_busy');
    offlineBusy = false;

    // 槽 3 進 2D 停 60 分鐘
    assert.equal((await mc.enterRpg({})).ok, true);
    fakeNow += 3_600_000;
    assert.equal(mc.getRpgPendingMs(fakeNow, 3), 3_600_000);
    assert.equal(mc.getRpgPendingMs(fakeNow, 4), 0, '槽 4 查詢槽 3 的 2D 會話必回 0，絕不跨角污染');
    curSlot = 4;
    assert.equal(mc.getRpgPendingMs(fakeNow), 0, '已切至槽 4 時未傳 slotOverride 也必回 0');
    curSlot = 3;

    // exitRpg({ skipStamp: true }) 不應覆寫離線錨點
    const stampsBeforeExit = stamps;
    await mc.exitRpg({ idleWasRunning: true, keepPending: true, skipStamp: true });
    assert.equal(stamps, stampsBeforeExit, 'skipStamp=true 離場不可覆蓋磁碟舊錨點');

    // 同槽未結清時再次進入 2D：必須保留先前累計 3,600,000ms，不可被清空蒸發
    assert.equal((await mc.enterRpg({})).ok, true);
    fakeNow += 600_000;
    assert.equal(mc.getRpgPendingMs(fakeNow, 3), 4_200_000, '同槽再次進 2D 須保留未結清待補並接續累計');
    const fz = mc.freezeRpgReturn(fakeNow);
    assert.equal(fz.entryMap, 'zone_33', 'freezeRpgReturn 須附帶進場地圖供防換圖領獎檢核');

    // 2. P2-3：0～60ms 尚未 boot 完成（isBooted===false）立即銷毀須延後至 ready 事件，零報錯零殘留
    let readyCb = null;
    let destroyCalled = 0;
    let loopStopped = 0;
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    const docL = new Set();
    globalThis.document = {
        addEventListener: (_t, fn) => docL.add(fn),
        removeEventListener: (_t, fn) => docL.delete(fn)
    };
    globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} };
    try {
        const fakePhaser = {
            GameObjects: { Graphics: { TargetCamera: { scene: { id: 'early' }, sceneManager: {}, scaleManager: {} } } },
            Game: function EarlyGame() {
                this.isBooted = false;
                this.pendingDestroy = false;
                this.loop = { stop: () => { loopStopped++; } };
                this.events = {
                    once: (ev, cb) => { if (ev === 'ready') readyCb = cb; },
                    removeAllListeners: () => {}
                };
                this.destroy = () => { destroyCalled++; this.pendingDestroy = true; };
                this.step = () => { this.pendingDestroy = false; };
                globalThis.document.addEventListener('visibilitychange', () => {});
            }
        };
        const h = assetsMod.createPhaserTracked(fakePhaser, {});
        assetsMod.destroyPhaserClean(h);
        assert.equal(loopStopped, 1, '尚未 boot 完成時應先停止 loop');
        assert.equal(destroyCalled, 0, 'isBooted===false 時不可提前同步 destroy 導致 sys 拋錯');
        assert.equal(typeof readyCb, 'function', '須掛上 ready 事件延遲銷毀');
        readyCb();
        assert.equal(destroyCalled, 1, 'ready 觸發後應立即完成銷毀');
        assert.equal(docL.size, 0, '延遲銷毀後應拆除所有追蹤之監聽器');
        assert.equal(fakePhaser.GameObjects.Graphics.TargetCamera.scene, null, 'TargetCamera 須清空參照');
    } finally {
        globalThis.document = prevDoc;
        globalThis.window = prevWin;
    }
});

test('v6.0.6 GPT 終審清零：closeRpgScene 同步失敗保待補、5 專案目錄監聽器存活、逾時拋錯後 ready 重試銷毀', async () => {
    // 1. P0-1：驗證 rpg-scene.js closeRpgScene 於 syncOk===false 時必帶 keepPending:true（同槽重進累計 60+10=70 分鐘不蒸發）
    const sceneSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    assert.ok(sceneSrc.includes('var keepPendingOnExit = !!(wantSettle || (!syncOk && frozen && frozen.eligible && frozen.pendingMs > 0));'), 'closeRpgScene 於 syncOk=false 時須設 keepPendingOnExit=true');
    assert.ok(sceneSrc.includes('keepPending: keepPendingOnExit, skipStamp: !syncOk'), 'closeRpgScene 須把 keepPendingOnExit 傳給 exitRpg');

    let fakeNow = 1_720_000_000_000;
    const mc = modeCtrlMod.createModeController({
        now: () => fakeNow,
        isIdleRunning: () => true,
        isSandboxActive: () => false,
        getPlayerSnapshot: () => ({ slot: 3, dead: false, name: '騎士', cls: 'knight', mapId: 'zone_33' }),
        stopTimers: () => true,
        startTimers: () => true,
        stampOffline: () => true
    });
    await mc.enterRpg({});
    fakeNow += 60 * 60_000;
    const frozen = mc.freezeRpgReturn(fakeNow);
    const syncOk = false;
    const wantSettle = false;
    const keepPendingOnExit = !!(wantSettle || (!syncOk && frozen && frozen.eligible && frozen.pendingMs > 0));
    await mc.exitRpg({ idleWasRunning: true, deferTimerStart: wantSettle, keepPending: keepPendingOnExit, skipStamp: !syncOk });
    assert.equal(mc.getRpgPendingMs(fakeNow, 3), 60 * 60_000, '同步失敗離場後原槽 60 分鐘待補須完整保留');
    assert.equal(mc.getRpgPendingMs(fakeNow, 4), 0, '未結清待補絕不跨槽給槽 4');
    await mc.enterRpg({});
    fakeNow += 10 * 60_000;
    assert.equal(mc.getRpgPendingMs(fakeNow, 3), 70 * 60_000, '同槽重進再停 10 分鐘應累計為 70 分鐘');

    // 2. P2-2：5 個專案目錄（mod/ui/core/js/styles）註冊的監聽器不被誤拆，Phaser 自身監聽器確實拆除
    const docSet = new Set();
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    globalThis.document = {
        addEventListener: (_t, fn) => docSet.add(fn),
        removeEventListener: (_t, fn) => docSet.delete(fn)
    };
    globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} };
    try {
        const fakePhaser = {
            GameObjects: { Graphics: { TargetCamera: { scene: {} } } },
            Game: function FakeG() {
                this.destroy = () => {};
            }
        };
        const h = assetsMod.createPhaserTracked(fakePhaser, {});
        const projFns = [];
        for (const dir of ['mod', 'ui', 'core', 'js', 'styles']) {
            const fn = vm.runInNewContext(
                `(function(){ const cb = () => '${dir}'; document.addEventListener('keydown', cb); return cb; })()`,
                { document: globalThis.document },
                { filename: `C:/lineage-hd2d/${dir}/sample.js` }
            );
            projFns.push(fn);
        }
        const phaserFn = vm.runInNewContext(
            `(function(){ const cb = () => 'phaser'; document.addEventListener('visibilitychange', cb); return cb; })()`,
            { document: globalThis.document },
            { filename: 'C:/lineage-hd2d/rpg/vendor/phaser.min.js' }
        );
        assert.equal(docSet.size, 6);
        assetsMod.destroyPhaserClean(h);
        assert.equal(docSet.has(phaserFn), false, 'Phaser 監聽器應被徹底拆除');
        assert.equal(docSet.size, 5, '五個專案目錄監聽器應全數存活不被誤拆');
        for (const fn of projFns) assert.equal(docSet.has(fn), true);
    } finally {
        globalThis.document = prevDoc;
        globalThis.window = prevWin;
    }

    // 3. P2-3：逾時提前觸發 destroy() 拋錯時不得鎖死 done，後續 ready 仍可成功重試銷毀
    let readyCb = null;
    let timeoutCb = null;
    let destroyAttempts = 0;
    let destroySucceeded = 0;
    const prevSetTimeout = globalThis.setTimeout;
    const prevClearTimeout = globalThis.clearTimeout;
    globalThis.setTimeout = (fn, ms) => { if (ms === 450) timeoutCb = fn; return 99; };
    globalThis.clearTimeout = () => {};
    try {
        const g = {
            isBooted: false,
            loop: { stop: () => {} },
            events: { once: (ev, cb) => { if (ev === 'ready') readyCb = cb; }, removeAllListeners: () => {} },
            destroy: () => {
                destroyAttempts++;
                if (!g.isBooted) throw new Error('sys_not_ready');
                destroySucceeded++;
            }
        };
        const fakeLib = { GameObjects: { Graphics: { TargetCamera: { scene: { id: 'x' } } } } };
        assetsMod.destroyPhaserClean({ game: g, tracked: [], PhaserLib: fakeLib, restoreAddListeners: () => {} });
        assert.equal(typeof timeoutCb, 'function');
        assert.equal(typeof readyCb, 'function');
        // 模擬 450ms 逾時但尚未 boot 完成 → destroy 拋錯被接住且不鎖死
        timeoutCb();
        assert.equal(destroyAttempts, 1);
        assert.equal(destroySucceeded, 0);
        // 之後 boot 完成觸發 ready → 必須成功重試完成銷毀
        g.isBooted = true;
        readyCb();
        assert.equal(destroyAttempts, 2);
        assert.equal(destroySucceeded, 1, '逾時失敗後 ready 觸發須能重試並成功銷毀');
        assert.equal(fakeLib.GameObjects.Graphics.TargetCamera.scene, null);
    } finally {
        globalThis.setTimeout = prevSetTimeout;
        globalThis.clearTimeout = prevClearTimeout;
    }
});
