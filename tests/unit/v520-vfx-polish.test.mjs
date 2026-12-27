import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dataMod = require('../../rpg/rpg-scene-data.js');
const vfxMod = require('../../rpg/rpg-scene-vfx.js');
const ISO = require('../../rpg/iso-math.js');

function createRecordingGfx() {
    const ops = [];
    return {
        ops,
        clear() { ops.length = 0; },
        fillStyle(color, alpha) { ops.push({ op: 'fillStyle', color, alpha }); },
        lineStyle(width, color, alpha) { ops.push({ op: 'lineStyle', width, color, alpha }); },
        fillEllipse(x, y, w, h) { ops.push({ op: 'fillEllipse', x, y, w, h }); },
        strokeEllipse(x, y, w, h) { ops.push({ op: 'strokeEllipse', x, y, w, h }); },
        fillRect(x, y, w, h) { ops.push({ op: 'fillRect', x, y, w, h }); },
        fillCircle(x, y, r) { ops.push({ op: 'fillCircle', x, y, r }); },
        fillTriangle(x1, y1, x2, y2, x3, y3) { ops.push({ op: 'fillTriangle', x1, y1, x2, y2, x3, y3 }); },
        fillPoints(pts, close) { ops.push({ op: 'fillPoints', pts, close }); },
        strokePoints(pts, close) { ops.push({ op: 'strokePoints', pts, close }); },
        lineBetween(x1, y1, x2, y2) { ops.push({ op: 'lineBetween', x1, y1, x2, y2 }); },
        beginPath() { ops.push({ op: 'beginPath' }); },
        moveTo(x, y) { ops.push({ op: 'moveTo', x, y }); },
        lineTo(x, y) { ops.push({ op: 'lineTo', x, y }); },
        arc(x, y, r, s, e, ccw) { ops.push({ op: 'arc', x, y, r, s, e, ccw }); },
        strokePath() { ops.push({ op: 'strokePath' }); }
    };
}

function createHarness(opts = {}) {
    const eventsQueue = [];
    const logs = [];
    const spriteFxCalls = [];
    const lightCalls = [];
    const sparkCalls = [];
    const shakeCalls = [];
    const textCreates = [];
    const tweenCalls = [];
    const texSet = new Set(opts.textures || []);

    const ui = {
        quality: opts.quality || 'hd2d',
        debugFlags: { showPath: false, showGrid: false, showCollision: false, showAnchors: false },
        hoverTile: null,
        hoverMobUid: null
    };

    const player = Object.assign({
        cls: 'knight',
        u: 10,
        v: 10,
        wpnEle: '',
        wpnEn: 0,
        wpnEnMult: 1
    }, opts.player || {});

    const mobs = opts.mobs || [];

    const engine = {
        player,
        state: { mobs, path: [], companions: [] },
        drainEvents() {
            const copy = eventsQueue.slice();
            eventsQueue.length = 0;
            return copy;
        },
        dispatchCommand() {}
    };

    const noopSfx = {
        playAttack() {}, playMobAttack() {}, playSpell() {}, playCue() {},
        playPlayerHurt() {}, playMobHurt() {}, playMobKill() {}, playLevelUp() {}, playBossHitByFx() {}
    };

    const ctx = {
        D: dataMod,
        iso: ISO,
        combatApi: { MOB_STATES: { DEAD: 'DEAD', IDLE: 'IDLE', CHASE: 'CHASE' } },
        bossHallLedger: null,
        originX: 0,
        originY: 120,
        W: ISO.TILE_W,
        H: ISO.TILE_H,
        PhaserLib: {},
        engine,
        saveBridge: null,
        ui,
        mapData: Object.assign({
            width: 20,
            height: 20,
            isWalkable: () => true,
            atmosphere: { bossAuraColor: 0x38bdf8 }
        }, opts.mapData || {}),
        hud: {
            rpgSfx: noopSfx,
            appendLog(msg, col) { logs.push({ msg, col }); },
            showToast() {},
            syncHud() {},
            deathMsgEl: { textContent: '' }
        }
    };

    const methods = vfxMod.createMethods(ctx);
    const scene = Object.assign({
        activeVfx: [],
        vfxEffects: [],
        spriteFxList: [],
        physicsSparks: [],
        activeFloatingTexts: [],
        mobVisuals: new Map(),
        companionVisuals: new Map(),
        overlayGfx: createRecordingGfx(),
        vfxGfx: createRecordingGfx(),
        debugGfx: createRecordingGfx(),
        cameras: {
            main: {
                shake(dur, intensity) { shakeCalls.push({ dur, intensity }); },
                flash() {}
            }
        },
        hasTex(key) { return texSet.has(key); },
        spawnSpriteFx(prefix, count, x, y, fxOpts) {
            spriteFxCalls.push({ prefix, count, x, y, opts: fxOpts || {} });
        },
        spawnDynamicLight(wx, wy, color, radius, duration, lOpts) {
            lightCalls.push({ wx, wy, color, radius, duration, opts: lOpts || {} });
        },
        spawnPhysicsSparks(wx, wy, color, count, sOpts) {
            sparkCalls.push({ wx, wy, color, count, opts: sOpts || {} });
        },
        spawnGroundDecal() {},
        add: {
            text(x, y, str, style) {
                const obj = {
                    x, y, text: str, style,
                    scaleHistory: [],
                    active: true,
                    destroyed: false,
                    setOrigin() { return this; },
                    setDepth(d) { this.depth = d; return this; },
                    setScale(sx, sy) { this.scaleHistory.push([sx, sy == null ? sx : sy]); return this; },
                    destroy() { this.destroyed = true; this.active = false; }
                };
                textCreates.push(obj);
                return obj;
            }
        },
        tweens: {
            add(cfg) {
                tweenCalls.push(cfg);
                return cfg;
            },
            killTweensOf() {}
        }
    }, methods);

    return {
        scene, ctx, ui, engine, eventsQueue,
        spriteFxCalls, lightCalls, sparkCalls, shakeCalls, textCreates, tweenCalls, logs
    };
}

test('v5.2.0 法師遠程魔力彈（magic+ranged）改播 magic_bolt／fx_lightarrow 而非 slash', () => {
    // 1. 無 fx_lightarrow 貼圖時：走核心 magic_bolt + hit_spark + 點光源，不畫 slash
    const hNoTex = createHarness({ player: { cls: 'mage' } });
    hNoTex.eventsQueue.push({
        type: 'player_attack', u: 8, v: 8, tu: 12, tv: 8,
        hit: true, crit: false, magic: true, ranged: true
    });
    hNoTex.scene.consumeCombatEvents();
    assert.equal(hNoTex.scene.activeVfx.some((f) => f.kind === 'slash'), false, '法師遠程普攻不可觸發近戰 slash');
    const boltNoTex = hNoTex.scene.activeVfx.find((f) => f.kind === 'magic_bolt');
    assert.ok(boltNoTex, '應建立 magic_bolt 特效');
    assert.equal(boltNoTex.withCore, true, '無貼圖時 magic_bolt 應繪製完整雙層奧術核心');
    assert.ok(hNoTex.scene.activeVfx.some((f) => f.kind === 'hit_spark'), '應同步推入命中星芒 hit_spark');
    assert.equal(hNoTex.lightCalls.length, 1, '應施放起點至落點動態點光源');
    hNoTex.scene.renderOverlaysAndVfx(0.05);
    assert.ok(hNoTex.scene.vfxGfx.ops.some((o) => o.op === 'fillCircle'), 'magic_bolt 應於 vfxGfx 繪製奧術光核');

    // 2. 有 fx_lightarrow_0 貼圖時：優先複用 fx_lightarrow 並保留拖尾 magic_bolt
    const hWithTex = createHarness({ player: { cls: 'mage' }, textures: ['fx_lightarrow_0'] });
    hWithTex.eventsQueue.push({
        type: 'player_attack', u: 8, v: 8, tu: 12, tv: 8,
        hit: true, crit: true, magic: true, ranged: true
    });
    hWithTex.scene.consumeCombatEvents();
    assert.equal(hWithTex.scene.activeVfx.some((f) => f.kind === 'slash'), false);
    assert.equal(hWithTex.spriteFxCalls.length, 1);
    assert.equal(hWithTex.spriteFxCalls[0].prefix, 'fx_lightarrow');
    const boltWithTex = hWithTex.scene.activeVfx.find((f) => f.kind === 'magic_bolt');
    assert.ok(boltWithTex && boltWithTex.withCore === false, '有 fx_lightarrow 時 magic_bolt 僅繪製拖尾');
    assert.equal(hWithTex.shakeCalls.length, 1, 'hd2d 爆擊應觸發輕微鏡頭微震');
    assert.deepEqual(hWithTex.shakeCalls[0], { dur: 45, intensity: 0.0014 });
});

test('v5.2.0 幻術奇古獸魔攻普攻（magic+melee）觸發 qigu_wave、紫金點光源與火星', () => {
    const h = createHarness({ player: { cls: 'illusion' } });
    h.eventsQueue.push({
        type: 'player_attack', u: 10, v: 10, tu: 11, tv: 10,
        hit: true, crit: false, magic: true, melee: true
    });
    h.scene.consumeCombatEvents();
    assert.equal(h.scene.activeVfx.some((f) => f.kind === 'slash'), false, '奇古獸普攻不應落入一般物理 slash');
    const qigu = h.scene.activeVfx.find((f) => f.kind === 'qigu_wave');
    assert.ok(qigu, '應建立 qigu_wave 靈能震波弧');
    assert.equal(qigu.color, 0xa855f7);
    assert.equal(qigu.accentColor, 0xfde047);
    assert.equal(h.lightCalls.length, 1);
    assert.equal(h.lightCalls[0].color, 0xa855f7);
    assert.equal(h.sparkCalls.length, 1);
    h.scene.renderOverlaysAndVfx(0.05);
    assert.ok(h.scene.vfxGfx.ops.some((o) => o.op === 'arc'), 'qigu_wave 應繪製多層弧線');
});

test('v5.2.0 物理武器元素屬性與高強化（wpnEn >= 7）劍氣與火星分流', () => {
    const cases = [
        ['fire', 0xf97316],
        ['water', 0x38bdf8],
        ['wind', 0x34d399],
        ['earth', 0xd97706]
    ];
    for (const [ele, expectedHex] of cases) {
        const h = createHarness({ player: { cls: 'knight', wpnEle: ele, wpnEn: 9 } });
        h.eventsQueue.push({ type: 'player_attack', u: 10, v: 10, tu: 11, tv: 10, hit: true, crit: false });
        h.scene.consumeCombatEvents();
        const sl = h.scene.activeVfx.find((f) => f.kind === 'slash');
        assert.ok(sl, `${ele} 屬性應建立 slash`);
        assert.equal(sl.color, expectedHex, `${ele} 屬性劍氣色應為 ${expectedHex.toString(16)}`);
        assert.equal(sl.highEnchant, true, '+9 武器應啟用 highEnchant');
        assert.equal(h.sparkCalls.length, 1, '高強化斬擊應觸發物理火星濺射');
        assert.ok(h.sparkCalls[0].count >= 4 && h.sparkCalls[0].count <= 6);
        h.scene.renderOverlaysAndVfx(0.04);
        const arcCount = h.scene.vfxGfx.ops.filter((o) => o.op === 'arc').length;
        assert.equal(arcCount, 3, '高強化 slash 應額外繪製第 3 道外層殘光弧');
    }

    // 爆擊於 classic 畫質不觸發微震，powersave 零特效
    const hClassic = createHarness({ quality: 'classic', player: { cls: 'knight', wpnEn: 3 } });
    hClassic.eventsQueue.push({ type: 'player_attack', u: 10, v: 10, tu: 11, tv: 10, hit: true, crit: true });
    hClassic.scene.consumeCombatEvents();
    assert.equal(hClassic.shakeCalls.length, 0, 'classic 畫質不應觸發 hd2d 爆擊微震');
    assert.equal(hClassic.sparkCalls.length, 0, '+3 武器不應觸發高強化濺射火星');

    const hEco = createHarness({ quality: 'powersave', player: { cls: 'knight', wpnEn: 10 } });
    hEco.eventsQueue.push({ type: 'player_attack', u: 10, v: 10, tu: 11, tv: 10, hit: true, crit: true });
    hEco.scene.consumeCombatEvents();
    assert.equal(hEco.scene.activeVfx.length, 0, 'powersave 畫質下普攻應零重型特效');
});

test('v5.2.0 八職 [R] 終極奧義（synergy_ultimate_cast）專屬差異化演出與渲染零報錯', () => {
    const classes = ['royal', 'knight', 'elf', 'mage', 'dark', 'dragon', 'illusion', 'warrior'];
    const signatures = {};

    for (const cls of classes) {
        const h = createHarness({
            player: { cls },
            textures: ['fx_arrow_0', 'fx_arrow_1', 'fx_arrow_2', 'fx_arrow_3', 'fx_arrow_4', 'fx_arrow_5', 'fx_arrow_6', 'fx_arrow_7']
        });
        h.eventsQueue.push({
            type: 'synergy_ultimate_cast',
            cls,
            ultName: `${cls}奧義`,
            color: '#fde047',
            hex: 0xfde047,
            totalPlayerDmg: 12000,
            allyCount: 1,
            totalAllyDmg: 4500,
            allyOrigins: [{ u: 9, v: 11 }],
            u: 8, v: 8, tu: 12, tv: 10
        });
        h.scene.consumeCombatEvents();

        const kinds = h.scene.activeVfx.map((f) => f.kind);
        signatures[cls] = {
            kinds,
            sparks: h.sparkCalls.reduce((sum, s) => sum + s.count, 0),
            lights: h.lightCalls.length,
            sprites: h.spriteFxCalls.length
        };

        // 確認每一職皆可順利完成一幀繪製且零例外
        assert.doesNotThrow(() => h.scene.renderOverlaysAndVfx(0.05), `${cls} 奧義渲染不可拋出例外`);
        assert.ok(h.scene.vfxGfx.ops.length > 0, `${cls} 奧義應產生繪圖指令`);
    }

    assert.ok(signatures.royal.kinds.filter((k) => k === 'synergy_ring').length >= 4, '王族應疊加雙層黃金血盟光陣');
    assert.equal(signatures.royal.sparks, 16, '王族應噴發 16 顆金火星');

    assert.ok(signatures.knight.kinds.includes('cross_slash'), '騎士應觸發霸王銀藍巨型十字斬');
    assert.ok(signatures.knight.kinds.includes('shock_ring'), '騎士應觸發震地環');

    assert.equal(signatures.elf.kinds.filter((k) => k === 'arrow_trail').length, 5, '妖精應齊射 5 條翡翠光矢');
    assert.equal(signatures.elf.sprites, 5, '妖精有箭矢貼圖時應同步生成 5 支實箭');

    assert.ok(signatures.mage.kinds.filter((k) => k === 'pillar').length >= 3, '法師應疊加雙層熾白金光柱');
    assert.equal(signatures.mage.sparks, 22, '法師應噴發 22 顆上升火星');

    assert.equal(signatures.dark.kinds.filter((k) => k === 'cross_slash').length, 3, '黑妖應觸發暗紫三段高速交錯影斬');
    assert.ok(signatures.dark.lights >= 1, '黑妖應施放紫黑點光源');

    assert.ok(signatures.dragon.kinds.filter((k) => k === 'pillar').length >= 2, '龍騎士應疊加緋紅龍血雷柱');
    assert.equal(signatures.dragon.sparks, 18, '龍騎士應噴發 18 顆火星');

    assert.equal(signatures.illusion.kinds.filter((k) => k === 'diamond_pulse').length, 2, '幻術師應觸發雙重菱形心靈粉碎波');
    assert.ok(signatures.illusion.kinds.includes('lens_flare'), '幻術師應附帶紫白星芒');

    assert.equal(signatures.warrior.kinds.filter((k) => k === 'shock_ring').length, 3, '戰士應觸發三層遞進赤金震波');
    assert.equal(signatures.warrior.sparks, 24, '戰士應噴發 24 顆高初速碎石火星');
});

test('v5.2.0 傷害浮字層次（crit/ult/skill/heal/normal）與 MAX_FLOAT_TEXTS=28 上限回收', () => {
    const h = createHarness();

    // 1. 經典襯線字體＋濃黑陰影＋各樣式彈跳
    h.scene.spawnFloatingText(100, 200, '123', '#f8f4e8', 14);
    h.scene.spawnFloatingText(100, 200, '456', '#38bdf8', 16, { style: 'skill' });
    h.scene.spawnFloatingText(100, 200, '爆擊 999', '#ff453a', 19, { style: 'crit' });
    h.scene.spawnFloatingText(100, 200, '奧義 5555', '#fde047', 21, { style: 'ult' });
    h.scene.spawnFloatingText(100, 200, '+320', '#4ade80', 16, { style: 'heal' });

    assert.equal(h.textCreates.length, 5);
    for (const t of h.textCreates) {
        assert.ok(t.style.font.includes('L1Pixel'), '浮字應採用 L1_PIXEL_FONT_STACK');
        assert.ok(t.style.shadow && t.style.shadow.color === '#000000', '浮字應帶濃黑陰影');
    }
    assert.deepEqual(h.textCreates[2].scaleHistory[0], [0.62, 0.62], 'crit 浮字應從 0.62x 起手 pop-in');
    assert.deepEqual(h.textCreates[3].scaleHistory[0], [0.62, 0.62], 'ult 浮字應從 0.62x 起手 pop-in');

    const popTweens = h.tweenCalls.filter((tw) => tw.scaleX === 1.28 && tw.scaleY === 1.28);
    assert.equal(popTweens.length, 2, 'crit 與 ult 皆須建立彈至 1.28x 的 pop-in tween');
    // 觸發 onComplete 確認會回落至 1.0x
    const beforeFall = h.tweenCalls.length;
    popTweens[0].onComplete();
    const fallTween = h.tweenCalls[beforeFall];
    assert.ok(fallTween && fallTween.scaleX === 1.0 && fallTween.scaleY === 1.0, 'pop-in 完成後須回落至 1.0x');

    // 2. damage_number 消費自動對應分層色盤與前綴
    h.eventsQueue.push(
        { type: 'damage_number', target: 'mob', mobUid: 'm1', u: 10, v: 10, hit: true, dmg: 120, dmgCat: 'basic', ele: 'normal' },
        { type: 'damage_number', target: 'mob', mobUid: 'm1', u: 10, v: 10, hit: true, dmg: 340, dmgCat: 'skill', ele: 'magic' },
        { type: 'damage_number', target: 'mob', mobUid: 'm1', u: 10, v: 10, hit: true, dmg: 780, dmgCat: 'basic', crit: true, ele: 'normal' },
        { type: 'damage_number', target: 'mob', mobUid: 'm1', u: 10, v: 10, hit: true, dmg: 4200, dmgCat: 'ult', crit: false, ele: 'holy' }
    );
    h.scene.consumeCombatEvents();
    const lastFour = h.textCreates.slice(-4);
    assert.equal(lastFour[0].style.color, '#f8f4e8', '普攻浮字應為暖白色');
    assert.equal(lastFour[1].style.color, '#38bdf8', '法術技能浮字應為亮青色');
    assert.equal(lastFour[2].style.color, '#ff453a', '爆擊浮字應為熾橘紅色');
    assert.equal(lastFour[3].style.color, '#fde047', '奧義浮字應為亮金色');
    assert.ok(lastFour[3].text.includes('奧義 4200'));

    // 3. MAX_FLOAT_TEXTS = 28 上限回收
    for (let i = 0; i < 35; i++) {
        h.scene.spawnFloatingText(100, 200, String(i), '#ffffff', 14);
    }
    assert.equal(h.scene.activeFloatingTexts.length, 28, 'activeFloatingTexts 必須嚴格維持 <= 28 上限');
    assert.equal(h.textCreates[0].destroyed, true, '超出上限時最舊浮字應已 destroy 回收');
});

test('v5.2.0 首領半血狂暴（<= 50% HP）地面威壓脈衝：透明度 <= 0.34 且 powersave 停用', () => {
    const bossHealthy = { uid: 'b1', name: '黑長者', role: 'boss', state: 'CHASE', u: 10, v: 10, hp: 600, maxHp: 1000 };
    const hHealthy = createHarness({ mobs: [bossHealthy] });
    hHealthy.scene.renderOverlaysAndVfx(0.016);
    assert.equal(hHealthy.scene.vfxGfx.ops.length, 0, '首領血量 > 50% 不應繪製半血狂暴光環');

    const bossEnraged = { uid: 'b1', name: '黑長者', role: 'boss', state: 'CHASE', u: 10, v: 10, hp: 450, maxHp: 1000 };
    const hEnraged = createHarness({ mobs: [bossEnraged] });
    hEnraged.scene.renderOverlaysAndVfx(0.016);
    const strokeEllipses = hEnraged.scene.vfxGfx.ops.filter((o) => o.op === 'strokeEllipse');
    const styleAlphas = hEnraged.scene.vfxGfx.ops
        .filter((o) => o.op === 'fillStyle' || o.op === 'lineStyle')
        .map((o) => o.alpha);
    assert.equal(strokeEllipses.length, 2, '首領半血應繪製雙層威壓橢圓光環');
    assert.ok(styleAlphas.length >= 3);
    for (const a of styleAlphas) {
        assert.ok(a > 0 && a <= 0.34, `首領半血狂暴光環透明度須嚴格 <= 0.34（實測 ${a}）`);
    }

    const hEco = createHarness({ quality: 'powersave', mobs: [bossEnraged] });
    hEco.scene.renderOverlaysAndVfx(0.016);
    assert.equal(hEco.scene.vfxGfx.ops.length, 0, 'powersave 畫質必須停用首領半血狂暴光環');
});

test('v5.2.0 靜態規範守門：rpg/rpg-scene-vfx.js 零 Emoji、零台灣禁用詞、無未解構 D.* 常數', () => {
    const src = readFileSync(join(ROOT, 'rpg/rpg-scene-vfx.js'), 'utf8');

    assert.equal(/\p{Extended_Pictographic}/u.test(src), false, 'rpg/rpg-scene-vfx.js 不可包含 Emoji');

    const bannedTerms = ['坯子', '單抽', '裸衝', '概率', '默認', '詞條', '拉滿', '信息', '界面']; // lint-allow-forbidden
    for (const term of bannedTerms) {
        assert.equal(src.includes(term), false, `rpg/rpg-scene-vfx.js 不可包含台灣在地禁用詞「${term}」`);
    }

    const dKeys = Object.keys(dataMod).filter((k) => /^[A-Z][A-Z0-9_]{3,}$/.test(k));
    const splitAt = src.indexOf('return {');
    assert.ok(splitAt > 0);
    const hdr = src.slice(0, splitAt);
    const body = src.slice(splitAt);
    for (const k of dKeys) {
        const re = new RegExp('\\b' + k + '\\b');
        if (re.test(body)) {
            assert.ok(re.test(hdr), `rpg/rpg-scene-vfx.js 使用了 ${k} 但未在 createMethods 檔頭解構`);
        }
    }
});
