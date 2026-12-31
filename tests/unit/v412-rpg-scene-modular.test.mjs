import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { RPG_SCENE_JS_FILES, RPG_SCENE_ALL_FILES } from './_rpg-scene-source.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('v4.5.1 模組化邊界：協調器與 HUD 行數守門，index.html 腳本總數維持 <= 75', () => {
    const mainLines = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8').split(/\r?\n/).length;
    assert.ok(mainLines <= 1400, `rpg/rpg-scene.js 應瘦身至 <= 1400 行（目前 ${mainLines} 行）`);
    const hudLines = readFileSync(join(ROOT, 'rpg/rpg-scene-hud.js'), 'utf8').split(/\r?\n/).length;
    assert.ok(hudLines <= 2200, `rpg/rpg-scene-hud.js 應瘦身至 <= 2200 行（目前 ${hudLines} 行）`);

    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const scripts = [...html.matchAll(/<script\b[^>]*src="([^"]+)"/g)];
    assert.ok(scripts.length <= 75, `index.html <script> 數不可超過 75 支（目前 ${scripts.length} 支）`);
    assert.match(html, /href="styles\/rpg-scene\.css\?v=[0-9a-f]{10}"/, 'index.html 須掛載版本化 styles/rpg-scene.css');
});

test('v4.10.0 模組化版本與快取守門：14 支按需子模組皆帶 10 碼 SHA-1、納入 getKeepUrls 且受 sw.js 保護', () => {
    const mainSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    const expectedSubs = [
        'rpg/map-prototype.js',
        'rpg/rpg-boss-ai.js',
        'rpg/rpg-companion-ai.js',
        'rpg/rpg-combat.js',
        'rpg/dev-console.js',
        ...RPG_SCENE_JS_FILES.slice(1, 7),
        'rpg/rpg-toi.js',
        'rpg/rpg-siege-defense.js',
        'rpg/rpg-siege-assault.js',
        'rpg/rpg-siege-hud.js',
        ...RPG_SCENE_JS_FILES.slice(7)
    ];
    for (const sub of expectedSubs) {
        const re = new RegExp(sub.replace(/\./g, '\\.') + '\\?v=[0-9a-f]{10}');
        assert.match(mainSrc, re, `rpg/rpg-scene.js 內的 ${sub} 須具 10 碼 SHA-1 ?v=`);
    }
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.equal(html.includes('rpg/rpg-combat.js'), false, 'index.html 首頁不應預先載入 rpg-combat.js（改由 SUBMODULE_DEFS 按需載入）');
    assert.equal(html.includes('rpg/map-prototype.js'), false, 'index.html 首頁不應預先載入 map-prototype.js');
    assert.equal(html.includes('rpg/dev-console.js'), false, 'index.html 首頁不應預先載入 dev-console.js');
    const swSrc = readFileSync(join(ROOT, 'sw.js'), 'utf8');
    assert.match(swSrc, /hasRpgSubmodulesInKeep/, 'sw.js reconcileCode 須保護動態載入的 RPG 子模組');

    // 執行協調器，核對實際載入與快取保留清單。
    require('../../rpg/rpg-scene.js');
    const keepUrls = globalThis.MOD_RPG.getKeepUrls();
    const subUrls = globalThis.MOD_RPG.getSubmoduleUrls();
    assert.equal(subUrls.length, 19);
    assert.deepEqual(subUrls.map(url => url.split('?')[0]), expectedSubs);
    for (const u of subUrls) {
        assert.ok(keepUrls.includes(u), `getKeepUrls 缺少子模組 ${u}`);
    }
});

test('v4.6.0 全 9 支 JS ＋ 1 支 CSS 維持零 Emoji 且各子模組皆具正確匯出介面', () => {
    for (const rel of RPG_SCENE_ALL_FILES) {
        const src = readFileSync(join(ROOT, rel), 'utf8');
        assert.equal(/\p{Extended_Pictographic}/u.test(src), false, `${rel} 不可包含 Emoji`);
    }

    const dataMod = require('../../rpg/rpg-scene-data.js');
    assert.equal(typeof dataMod.readSandboxPlayerPreset, 'function');
    assert.equal(typeof dataMod.buildPresetCompanions, 'function');
    assert.equal(typeof dataMod.readCompanionsFromPlayer, 'function');
    assert.equal(typeof dataMod.resolveMorphDirSpec, 'function');
    assert.ok(Array.isArray(dataMod.MORPH_PRESETS) && dataMod.MORPH_PRESETS.includes('死亡騎士'));

    const hudMod = require('../../rpg/rpg-scene-hud.js');
    assert.equal(typeof hudMod.buildHudHtml, 'function');
    assert.equal(typeof hudMod.createHudController, 'function');
    const hallMod = require('../../rpg/rpg-scene-hall-modal.js');
    const reportMod = require('../../rpg/rpg-scene-report.js');
    const chronicleMod = require('../../rpg/rpg-scene-chronicle.js');
    assert.equal(hallMod, globalThis.MOD_RPG_SCENE_HALL_MODAL);
    assert.equal(reportMod, globalThis.MOD_RPG_SCENE_REPORT);
    assert.equal(chronicleMod, globalThis.MOD_RPG_CHRONICLE);
    assert.equal(typeof hallMod.createHallModalController, 'function');
    assert.equal(typeof reportMod.createReportController, 'function');
    assert.equal(typeof chronicleMod.buildChronicleSnapshot, 'function');
    const htmlStr = hudMod.buildHudHtml({
        embeddedClient: false,
        mapData: { title: '測試殿堂', isBossHall: true },
        initialQuality: 'hd2d',
        QUALITY_LABELS: dataMod.QUALITY_LABELS
    });
    assert.ok(htmlStr.includes('id="rpg-boss-hall-modal"') && htmlStr.includes('id="rpg-battle-report-modal"'));
    assert.equal(htmlStr.includes('<style'), false, 'HUD 模板不應再內嵌 <style>（已抽離至 styles/rpg-scene.css）');

    const assetsMod = require('../../rpg/rpg-scene-assets.js');
    const rendererMod = require('../../rpg/rpg-scene-renderer.js');
    const entitiesMod = require('../../rpg/rpg-scene-entities.js');
    const vfxMod = require('../../rpg/rpg-scene-vfx.js');
    const bossAiMod = require('../../rpg/rpg-boss-ai.js');
    const compAiMod = require('../../rpg/rpg-companion-ai.js');
    assert.equal(typeof assetsMod.createMethods, 'function');
    assert.equal(typeof rendererMod.createMethods, 'function');
    assert.equal(typeof entitiesMod.createMethods, 'function');
    assert.equal(typeof vfxMod.createMethods, 'function');
    assert.equal(typeof bossAiMod.createBossAi, 'function');
    assert.equal(typeof compAiMod.tryCastClassTacticSkill, 'function');

    // 確認四個混入工廠於最小 stub ctx 下可乾淨產出完整方法表
    const stubCtx = {
        D: dataMod, BUNDLES: {}, iso: {}, maps: {}, combatApi: {},
        originX: 0, originY: 120, W: 64, H: 32,
        PhaserLib: {}, engine: {}, saveBridge: null, ui: {},
        embeddedClient: false, hud: {}
    };
    const aMethods = assetsMod.createMethods(stubCtx);
    const rMethods = rendererMod.createMethods(stubCtx);
    const eMethods = entitiesMod.createMethods(stubCtx);
    const vMethods = vfxMod.createMethods(stubCtx);
    assert.equal(typeof aMethods.preload, 'function');
    assert.equal(typeof aMethods.getWalkSeqOriginFast, 'function');
    assert.equal(typeof rMethods.centerCameraSafely, 'function');
    assert.equal(typeof rMethods.bakeHdGroundLayer, 'function');
    assert.equal(typeof eMethods.syncCompanionVisuals, 'function');
    assert.equal(typeof eMethods.update, 'function');
    assert.equal(typeof vMethods.consumeCombatEvents, 'function');
    assert.equal(typeof vMethods.renderOverlaysAndVfx, 'function');
    assert.equal(typeof vMethods.spawnFloatingText, 'function');
    assert.equal(RPG_SCENE_JS_FILES.length, 11);
    const entLines = readFileSync(join(ROOT, 'rpg/rpg-scene-entities.js'), 'utf8').split(/\r?\n/).length;
    assert.ok(entLines <= 1450, `rpg/rpg-scene-entities.js 抽離 VFX 後應瘦身至 <= 1450 行（目前 ${entLines} 行）`);
    assert.equal(/\p{Extended_Pictographic}/u.test(readFileSync(join(ROOT, 'rpg/rpg-boss-ai.js'), 'utf8')), false, 'rpg/rpg-boss-ai.js 不可包含 Emoji');
    // 靜態防漏解構守門：確保 entities / vfx 引用的每一個 D.* 常數都有在 createMethods 檔頭宣告
    const dKeys = Object.keys(dataMod).filter((k) => /^[A-Z][A-Z0-9_]{3,}$/.test(k));
    for (const rel of ['rpg/rpg-scene-entities.js', 'rpg/rpg-scene-vfx.js']) {
        const raw = readFileSync(join(ROOT, rel), 'utf8');
        const splitAt = raw.indexOf('return {');
        const hdr = raw.slice(0, splitAt);
        const body = raw.slice(splitAt);
        for (const k of dKeys) {
            const re = new RegExp('\\b' + k + '\\b');
            if (re.test(body)) {
                assert.ok(re.test(hdr), `${rel} 使用了 ${k} 但未在 createMethods 檔頭解構`);
            }
        }
    }
});

test('v4.5.1 HUD 保留原有介面，選王、戰報與敗退守衛共用即時狀態', async () => {
    const elements = new Map();
    function createElement() {
        return {
            style: {}, classList: { toggle() {} }, childNodes: [], listeners: {},
            getContext: () => null, querySelectorAll: () => [], setAttribute() {}, blur() {},
            appendChild(child) { this.childNodes.push(child); },
            addEventListener(name, fn) { this.listeners[name] = fn; },
            querySelector(id) {
                if (!elements.has(id)) elements.set(id, createElement());
                return elements.get(id);
            }
        };
    }
    const root = { document: { createElement }, setTimeout() {}, clearTimeout() {}, Date: { now: () => 10000 } };
    // 先載入 HUD，確認動態載入的先後順序不會影響建立控制器。
    for (const name of ['hud', 'report', 'hall-modal']) {
        const file = `rpg/rpg-scene-${name}.js`;
        runInNewContext(readFileSync(join(ROOT, file), 'utf8'), root, { filename: file });
    }
    const calls = [];
    const scene = {
        D: require('../../rpg/rpg-scene-data.js'), hudLayer: createElement(), options: {},
        combatApi: { HOTBAR_SKILLS: [] }, engine: { player: { dead: true } },
        hallState: {}, bossHallApi: require('../../rpg/rpg-boss-hall.js'),
        saveBridge: {
            getStats: () => ({ liveSyncEnabled: false }),
            canEnterLive() { calls.push('驗權'); return { ok: true }; },
            async enableLiveSync() { calls.push('啟用'); return { ok: true }; },
            canWriteLive() { calls.push('複驗'); return { ok: false, reason: 'not_active_writer' }; },
            disableLiveSync() { calls.push('還原'); }
        }
    };
    const hud = root.MOD_RPG_SCENE_HUD.createHudController(scene);
    const fields = ['ui', 'rpgSfx', 'rpgBgm', 'bossHallModalEl', 'battleReportModalEl', 'deathMsgEl', 'exitModalEl'];
    const methods = [
        'showToast', 'appendLog', 'translateSyncError', 'triggerHotbarFKey', 'switchHotbarPage',
        'triggerRecallHome', 'triggerTeleportScrollAction', 'triggerTacticalShieldAction', 'triggerSquadScatterAction',
        'triggerHotbarSlot', 'rebuildHotbarButtons', 'applyPlayerStatsObj', 'applySandboxPowerTier', 'renderMinimap',
        'resolveOpeningZoom', 'computeOpeningCamFocus', 'applyQuality', 'setAppearance', 'applyCompanionPreset',
        'switchMap', 'enterBossHall', 'startBossRush', 'handleBossHallCleared', 'handleBossHallFailed',
        'openBossHallModal', 'isDeadInBossHall', 'reshowDefeatReportIfDead', 'showBattleReportModal',
        'syncHud', 'openExitModal', 'closeExitModal', 'cycleZoom', 'bindOverlayChromeEvents', 'cleanupHud'
    ];
    for (const key of fields) assert.ok(hud[key], key);
    for (const key of methods) assert.equal(typeof hud[key], 'function', key);
    assert.equal(hud.ui, scene.ui);
    assert.equal(hud.isDeadInBossHall(), false);
    scene.mapData = { isBossHall: true };
    assert.equal(hud.isDeadInBossHall(), true);
    const defeat = { outcome: 'defeat', bossName: '測試首領', difficulty: 'practice', mvp: {} };
    hud.handleBossHallFailed(defeat);
    assert.equal(scene.hallState.lastReport, defeat);
    elements.get('#rpg-report-close').listeners.click();
    assert.equal(hud.battleReportModalEl.style.display, 'flex');
    hud.openBossHallModal();
    assert.equal(hud.battleReportModalEl.style.display, 'none');
    assert.equal(hud.bossHallModalEl.style.display, 'flex');
    elements.get('#rpg-hall-close').listeners.click();
    assert.equal(hud.battleReportModalEl.style.display, 'flex');
    const entries = [[hud.enterBossHall, 'blackelder'], [hud.startBossRush, 'trio']];
    for (const formal of [false, true]) {
        for (const [enter, id] of entries) {
            hud.battleReportModalEl.style.display = 'none';
            const result = await enter(id, 'invalid', formal, false);
            assert.equal(result.reason, 'invalid_difficulty');
            assert.equal(hud.battleReportModalEl.style.display, 'flex');
        }
    }
    assert.deepEqual(calls, []);
    for (const [enter, id] of entries) {
        const result = await enter(id, 'heroic', true, true);
        assert.equal(result.reason, 'not_active_writer');
        assert.deepEqual(calls.splice(0), ['驗權', '啟用', '複驗', '還原']);
    }
    assert.equal((await hud.enterBossHall('blackelder', 'heroic', true, true)).reason, 'entering_in_progress');
    assert.deepEqual(calls, []);
    const stale = { rush: { rushId: 'trio', runId: 'expired', stageIndex: 0 } };
    hud.handleBossHallCleared(stale);
    hud.handleBossHallFailed(stale);
    assert.equal(scene.hallState.lastReport, defeat);
    hud.cleanupHud();
});

test('v4.5.1 連戰戰報寫入多筆待領印記，殿堂補領僅移除指定場次並還原互通', async () => {
    const storage = new Map();
    const sStorage = new Map();
    const root = {
        localStorage: {
            getItem: key => storage.get(key),
            setItem: (key, value) => storage.set(key, value),
            removeItem: key => storage.delete(key)
        },
        sessionStorage: {
            getItem: key => sStorage.get(key),
            setItem: (key, value) => sStorage.set(key, value),
            removeItem: key => sStorage.delete(key)
        }
    };
    for (const name of ['hall-modal', 'report']) {
        runInNewContext(readFileSync(join(ROOT, `rpg/rpg-scene-${name}.js`), 'utf8'), root);
    }
    let live = false;
    const scene = {
        D: {}, hallState: {}, lastFormalCommitOk: true, resolveLedgerScopeKey: () => 'test',
        bossHallApi: { computeRushClearBonusMap: () => ({ blackelder: 1 }) },
        saveBridge: {
            getStats: () => ({ liveSyncEnabled: live }),
            canEnterLive: () => ({ ok: true }),
            async enableLiveSync(options) {
                assert.equal(options.skipSnapshot, true);
                live = true;
                return { ok: true };
            },
            disableLiveSync() { live = false; },
            grantRushBonusSigils: () => live ? { ok: true, totalGranted: 1 } : { ok: false, reason: 'save_failed' }
        }
    };
    const hall = root.MOD_RPG_SCENE_HALL_MODAL.createHallModalController({ scene });
    const report = root.MOD_RPG_SCENE_REPORT.createReportController({
        scene, hall, appendLog() {}, translateSyncError: reason => reason
    });
    for (const runId of ['a', 'b']) {
        const rush = { rushId: 'trio', runId, stageIndex: 2 };
        scene.hallState.activeRush = {
            ...rush, stageTotal: 3, stagesCleared: 2, totalElapsedSec: 10, difficulty: 'heroic',
            formalMode: true, blessings: [], oaths: []
        };
        report.handleBossHallCleared({ rush, formalMode: true, elapsedSec: 5 });
    }
    const readPending = () => JSON.parse(storage.get('mod_pending_rush_bonus_v1__test'));
    assert.deepEqual(readPending().map(item => item.runId), ['a', 'b']);
    assert.equal((await hall.claimPendingRushBonusByRunId(readPending()[0])).ok, true);
    assert.equal(live, false);
    assert.deepEqual(readPending().map(item => item.runId), ['b']);
});

test('v4.1.2 審查守門：子模組內部禁止宣告同名 ctx 遮蔽參數，且 bakeClassicGroundLayer 可直接執行無 TypeError', () => {
    const subFiles = RPG_SCENE_JS_FILES.slice(1);
    for (const rel of subFiles) {
        const src = readFileSync(join(ROOT, rel), 'utf8');
        const shadows = src.match(/\b(?:var|let|const)\s+ctx\b/g) || [];
        assert.equal(shadows.length, 0, `${rel} 不可在內部宣告區域變數 ctx 遮蔽共享參數 ctx`);
    }

    // 實際執行 bakeClassicGroundLayer 驗證不再拋出 Cannot read properties of undefined (reading 'mapData')
    const dataMod = require('../../rpg/rpg-scene-data.js');
    const rendererMod = require('../../rpg/rpg-scene-renderer.js');
    const ISO = require('../../rpg/iso-math.js');
    const MAPS = require('../../rpg/map-prototype.js');
    const mapData = MAPS.createMapById('boss_hall', 20261226, { bossId: 'blackelder', difficulty: 'practice' });
    const drawOps = [];
    const fakeGctx = {
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        closePath: () => {},
        fill: () => drawOps.push('fill'),
        stroke: () => drawOps.push('stroke')
    };
    const fakeScene = {
        groundImgClassic: null,
        _lastClassicGroundKey: null,
        textures: {
            exists: () => false,
            remove: () => {},
            createCanvas: () => ({ getContext: () => fakeGctx, refresh: () => {} })
        },
        add: {
            image: () => ({ setOrigin: function () { return this; }, setDepth: function () { return this; } })
        }
    };
    const methods = rendererMod.createMethods({
        D: dataMod, BUNDLES: {}, embeddedClient: false,
        iso: ISO, maps: MAPS, originX: 0, originY: 120, W: ISO.TILE_W, H: ISO.TILE_H,
        PhaserLib: {}, engine: {}, ui: { quality: 'classic' },
        mapData, hud: {}
    });
    methods.bakeClassicGroundLayer.call(fakeScene);
    assert.ok(drawOps.length > 0, 'bakeClassicGroundLayer 須成功完成地表磚繪製');
    assert.ok(fakeScene.groundImgClassic, 'bakeClassicGroundLayer 須建立 groundImgClassic 物件');
});

test('v4.1.2 審查守門：openRpgScene 具防重入鎖與模式切換後統一異常回滾', () => {
    const mainSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    assert.match(mainSrc, /var openingPromise = null;/, 'rpg-scene.js 須有 openingPromise 防連按重入');
    assert.match(mainSrc, /async function rollbackOpen\(\)/, 'rpg-scene.js 須有統一 rollbackOpen 清理與退回放置模式');
    assert.match(mainSrc, /catch \(initErr\)[\s\S]{0,120}await rollbackOpen\(\)/, '模式切換後任何初始化例外須自動回滾');

    const stampSrc = readFileSync(join(ROOT, 'scripts/stamp-code-versions.mjs'), 'utf8');
    assert.match(stampSrc, /missingSubs\.length/, 'stamp-code-versions.mjs 須對缺失的 RPG 子模組直接失敗');
});
