import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const iso = require('../../rpg/iso-math.js');
const maps = require('../../rpg/map-prototype.js');
const rendererMod = require('../../rpg/rpg-scene-renderer.js');

function makeMockImage() {
    return {
        x: 0, y: 0, alpha: 1, visible: true, angle: 0, depth: 0,
        setOrigin() { return this; },
        setDisplaySize() { return this; },
        setAngle(a) { this.angle = a; return this; },
        setTint() { return this; },
        setAlpha(a) { this.alpha = a; return this; },
        setDepth(d) { this.depth = d; return this; },
        setBlendMode() { return this; },
        setVisible(v) { this.visible = v; return this; },
        setPosition(x, y) { this.x = x; this.y = y; return this; },
        setScale() { return this; },
        destroy() { this.destroyed = true; }
    };
}

function makeRendererHarness(bossId, quality = 'hd2d', bossState = {}) {
    const mapData = maps.createBossHallArena(bossId, 20260415);
    const ops = [];
    const ag = {
        clear() { ops.length = 0; },
        fillStyle(c, a) { ops.push({ op: 'fillStyle', c, a }); },
        lineStyle(w, c, a) { ops.push({ op: 'lineStyle', w, c, a }); },
        fillEllipse(x, y, w, h) { ops.push({ op: 'fillEllipse', x, y, w, h }); },
        strokeEllipse(x, y, w, h) { ops.push({ op: 'strokeEllipse', x, y, w, h }); },
        fillCircle(x, y, r) { ops.push({ op: 'fillCircle', x, y, r }); },
        strokeCircle(x, y, r) { ops.push({ op: 'strokeCircle', x, y, r }); },
        lineBetween(x1, y1, x2, y2) { ops.push({ op: 'lineBetween', x1, y1, x2, y2 }); }
    };
    const createdTex = new Set(['fx_soft_glow']);
    const fakeCanvasCtx = {
        clearRect() {}, save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
        closePath() {}, fill() {}, fillRect() {}, arc() {},
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; }
    };
    const ctx = {
        D: { drawDiamond() {}, L1_PIXEL_FONT_STACK: 'serif' },
        BUNDLES: {},
        iso,
        maps,
        combatApi: { MOB_STATES: { DEAD: 'DEAD' } },
        mapData,
        originX: 0,
        originY: 0,
        W: 64,
        H: 32,
        PhaserLib: { BlendModes: { ADD: 1, NORMAL: 0 } },
        engine: {
            player: { u: mapData.spawnPoint.u, v: mapData.spawnPoint.v },
            state: {
                mobs: [Object.assign({ role: 'boss', state: 'CHASE', hp: 3000, maxHp: 3000, castState: null }, bossState)]
            }
        },
        ui: { quality }
    };
    const methods = rendererMod.createMethods(ctx);
    const scene = Object.assign({
        atmosphereGfx: ag,
        groundDecalGfx: { clear() {} },
        vignetteImg: makeMockImage(),
        skyFlashRect: Object.assign(makeMockImage(), { setFillStyle() { return this; } }),
        _nextSkyFlashAt: 1,
        _skyFlashTtl: 0,
        _nextArcAt: 1,
        arenaEnvParticles: Array.from({ length: 28 }, (_, i) => ({ active: false, life: 0, maxLife: 2, x: 0, y: 0, vx: 0, vy: 0, size: 2, color: 0xffffff, phase: i })),
        textures: {
            exists(k) { return createdTex.has(k); },
            createCanvas(k) { createdTex.add(k); return { getContext() { return fakeCanvasCtx; }, refresh() {} }; }
        },
        add: { image() { return makeMockImage(); } }
    }, methods);
    scene.rebuildArenaAtmosphereLights();
    return { scene, ops, createdTex, ctx };
}

test('v5.4.0: 體積光束、貼地流霧與前景散景貼圖建立完整，水龍不再畫空心氣泡圈', () => {
    const { scene, ops, createdTex } = makeRendererHarness('fafurion', 'hd2d');
    assert.equal(createdTex.has('fx_cinema_godray'), true);
    assert.equal(createdTex.has('fx_cinema_fog'), true);
    assert.equal(createdTex.has('fx_cinema_bokeh'), true);
    assert.ok(scene.arenaCinema.rays.length >= 3, '水龍神殿應建立體積光束');
    assert.ok(scene.arenaCinema.fogs.length >= 4, '水龍神殿應建立貼地流霧');
    assert.equal(scene.arenaCinema.bokehs.length, 5, '應建立 5 顆前景散景');
    assert.equal(scene.arenaCinema.sourceAnchors.length, 4, '水龍應鎖定四角靈泉池為源頭錨點');

    scene.renderArenaAtmosphere(1000, 0.05);
    assert.equal(ops.filter((o) => o.op === 'strokeCircle').length, 0, '水龍神殿禁止再畫空心圓圈氣泡');
    assert.ok(ops.some((o) => o.op === 'strokeEllipse'), '水龍靈泉池應改繪 2:1 斜角焦散波紋');
});

test('v5.4.0: 首領蓄力與半血狂暴聯動壓暗暗角並提亮光束，省電模式全數隱藏', () => {
    const calm = makeRendererHarness('toi_phantom', 'hd2d', { hp: 2200, maxHp: 2200, castState: null });
    calm.scene.renderArenaAtmosphere(2000, 0.05);
    const calmVig = calm.scene.vignetteImg.alpha;

    const casting = makeRendererHarness('toi_phantom', 'hd2d', {
        hp: 1000, maxHp: 2200,
        castState: { elapsed: 1.6, duration: 2.0, colorKind: 'fire' }
    });
    casting.scene.renderArenaAtmosphere(2000, 0.05);
    assert.ok(casting.scene.vignetteImg.alpha > calmVig, '首領蓄力期間暗角應加深聚焦戰場');
    assert.ok(casting.scene.skyFlashRect.alpha > 0, '火系蓄力期間邊緣環境反光應點亮');

    casting.ctx.ui.quality = 'powersave';
    casting.scene.renderArenaAtmosphere(2100, 0.05);
    assert.equal(casting.scene.skyFlashRect.alpha, 0, '省電模式必須關閉閃光與環境反光');
    assert.equal(casting.scene.arenaCinema.rays.every((r) => r.sp.visible === false), true, '省電模式必須隱藏全部體積光束');
    assert.equal(casting.scene.arenaCinema.fogs.every((f) => f.sp.visible === false), true, '省電模式必須隱藏全部流霧');
});

test('v5.4.0 衛生守門：rpg/rpg-scene-renderer.js 零 Emoji 與零禁用詞', () => {
    const FORBIDDEN = ['坯子', '單抽', '裸衝', '概率', '默認', '詞條', '拉滿', '信息', '界面']; // lint-allow-forbidden
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const src = fs.readFileSync('rpg/rpg-scene-renderer.js', 'utf8');
    for (const w of FORBIDDEN) assert.equal(src.includes(w), false, `含禁用詞 ${w}`);
    assert.equal(emojiRe.test(src), false, '不可含 Emoji');
});
