import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RPG_SCENE_JS_FILES, RPG_SCENE_ALL_FILES } from './_rpg-scene-source.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('v4.1.2 模組化邊界：rpg-scene.js 精簡為協調器且 index.html 腳本總數維持 <= 75', () => {
    const mainLines = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8').split(/\r?\n/).length;
    assert.ok(mainLines <= 1400, `rpg/rpg-scene.js 應瘦身至 <= 1400 行（目前 ${mainLines} 行）`);

    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const scripts = [...html.matchAll(/<script\b[^>]*src="([^"]+)"/g)];
    assert.ok(scripts.length <= 75, `index.html <script> 數不可超過 75 支（目前 ${scripts.length} 支）`);
    assert.match(html, /href="styles\/rpg-scene\.css\?v=[0-9a-f]{10}"/, 'index.html 須掛載版本化 styles/rpg-scene.css');
});

test('v4.1.2 模組化版本與快取守門：5 支子模組皆帶 10 碼 SHA-1、納入 getKeepUrls 且受 sw.js 保護', () => {
    const mainSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    const expectedSubs = [
        'rpg/rpg-scene-data.js',
        'rpg/rpg-scene-hud.js',
        'rpg/rpg-scene-assets.js',
        'rpg/rpg-scene-renderer.js',
        'rpg/rpg-scene-entities.js'
    ];
    for (const sub of expectedSubs) {
        const re = new RegExp(sub.replace(/\./g, '\\.') + '\\?v=[0-9a-f]{10}');
        assert.match(mainSrc, re, `rpg/rpg-scene.js 內的 ${sub} 須具 10 碼 SHA-1 ?v=`);
    }
    const swSrc = readFileSync(join(ROOT, 'sw.js'), 'utf8');
    assert.match(swSrc, /hasRpgSubmodulesInKeep/, 'sw.js reconcileCode 須保護動態載入的 rpg-scene-* 子模組');

    // 執行 rpg-scene.js 確認 getKeepUrls 與 getSubmoduleUrls 完整回傳 5 支子模組
    require('../../rpg/rpg-scene.js');
    const keepUrls = globalThis.MOD_RPG.getKeepUrls();
    const subUrls = globalThis.MOD_RPG.getSubmoduleUrls();
    assert.equal(subUrls.length, 5);
    for (const u of subUrls) {
        assert.ok(keepUrls.includes(u), `getKeepUrls 缺少子模組 ${u}`);
    }
});

test('v4.1.2 全 6 支 JS ＋ 1 支 CSS 維持零 Emoji 且各子模組皆具正確匯出介面', () => {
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
    assert.equal(typeof assetsMod.createMethods, 'function');
    assert.equal(typeof rendererMod.createMethods, 'function');
    assert.equal(typeof entitiesMod.createMethods, 'function');

    // 確認三個混入工廠於最小 stub ctx 下可乾淨產出完整方法表
    const stubCtx = {
        D: dataMod, BUNDLES: {}, iso: {}, maps: {}, combatApi: {},
        originX: 0, originY: 120, W: 64, H: 32,
        PhaserLib: {}, engine: {}, saveBridge: null, ui: {},
        embeddedClient: false, hud: {}
    };
    const aMethods = assetsMod.createMethods(stubCtx);
    const rMethods = rendererMod.createMethods(stubCtx);
    const eMethods = entitiesMod.createMethods(stubCtx);
    assert.equal(typeof aMethods.preload, 'function');
    assert.equal(typeof aMethods.getWalkSeqOriginFast, 'function');
    assert.equal(typeof rMethods.centerCameraSafely, 'function');
    assert.equal(typeof rMethods.bakeHdGroundLayer, 'function');
    assert.equal(typeof eMethods.consumeCombatEvents, 'function');
    assert.equal(typeof eMethods.syncCompanionVisuals, 'function');
    assert.equal(typeof eMethods.update, 'function');
    assert.equal(RPG_SCENE_JS_FILES.length, 6);
});

test('v4.1.2 審查守門：子模組內部禁止宣告同名 ctx 遮蔽參數，且 bakeClassicGroundLayer 可直接執行無 TypeError', () => {
    const subFiles = [
        'rpg/rpg-scene-hud.js',
        'rpg/rpg-scene-assets.js',
        'rpg/rpg-scene-renderer.js',
        'rpg/rpg-scene-entities.js'
    ];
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
