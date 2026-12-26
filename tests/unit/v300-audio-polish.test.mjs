import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { readRpgSceneBundleSource } from './_rpg-scene-source.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const require = createRequire(import.meta.url);

test('v3.0-Audio: mod-audio-fx UMD dual-mount, script pairing, default-mute safety & WebAudio cue dispatch', () => {
    const src = readFileSync(join(ROOT, 'mod/mod-audio-fx.js'), 'utf8');
    assert.ok(src.includes('module.exports'), 'mod-audio-fx must export for CommonJS');
    assert.ok(src.includes('root.MOD_AUDIO_FX = api'), 'mod-audio-fx must unconditionally mount window.MOD_AUDIO_FX');
    assert.ok(src.includes('try {') && src.includes('catch (e)'), 'mod-audio-fx must guard init with try/catch');

    // 成對同步檢查：index.html 與 scripts/afk-plugin-block.html 皆須掛載 mod-audio-fx.js
    const idxHtml = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const blkHtml = readFileSync(join(ROOT, 'scripts/afk-plugin-block.html'), 'utf8');
    assert.ok(idxHtml.includes('mod/mod-audio-fx.js'), 'index.html must include mod/mod-audio-fx.js');
    assert.ok(blkHtml.includes('mod/mod-audio-fx.js'), 'scripts/afk-plugin-block.html must include mod/mod-audio-fx.js');

    // 載入模組並驗證預設靜音安全（未開音效時絕不出聲）
    const AUDIO = require('../../mod/mod-audio-fx.js');
    assert.equal(AUDIO.TOGGLE_ID, 'mod_audio_fx');
    assert.ok(AUDIO.CUE_NAMES.length >= 16, 'Should define full classical cue set');
    assert.equal(AUDIO.playCue('ui_click'), false, 'Default muted state must not play audio');

    // 模擬開啟音效與 mock AudioContext：驗證可成功合成且節流生效
    let oscStarts = 0;
    const makeParam = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
    globalThis.AudioContext = function MockAudioContext() {
        this.currentTime = 0;
        this.sampleRate = 22050;
        this.state = 'running';
        this.destination = {};
        this.createOscillator = () => ({
            type: 'sine',
            frequency: makeParam(),
            connect() {},
            start() { oscStarts++; },
            stop() {}
        });
        this.createGain = () => ({ gain: makeParam(), connect() {} });
        this.createBiquadFilter = () => ({ type: 'lowpass', frequency: makeParam(), Q: makeParam(), connect() {} });
        this.createBuffer = (ch, len) => ({ sampleRate: 22050, getChannelData: () => new Float32Array(len) });
        this.createBufferSource = () => ({ buffer: null, connect() {}, start() {}, stop() {} });
    };
    globalThis._sfxCfg = { on: true, vol: 60 };
    globalThis._bgmCfg = { on: false, vol: 35 };

    try {
        assert.equal(AUDIO.playCue('enhance_ok'), true, 'Enabled SFX should play enhance_ok');
        assert.ok(oscStarts >= 3, 'enhance_ok should synthesize multi-note chord');
        assert.equal(AUDIO.playCue('enhance_ok'), false, 'Immediate duplicate enhance_ok should be throttled');
        assert.equal(AUDIO.playCue('boss_warn'), true, 'Independent boss_warn cue should play immediately');
        assert.equal(AUDIO.playCue('victory_fanfare'), true, 'victory_fanfare should play');
        assert.equal(AUDIO.playCue('defeat_toll'), true, 'defeat_toll should play');

        // 離線加速補算期間必須靜音
        globalThis.catchupActive = () => true;
        assert.equal(AUDIO.playCue('loot_rare'), false, 'Must stay silent during catchupActive');
        globalThis.catchupActive = () => false;
        assert.equal(AUDIO.playCue('loot_rare'), true, 'Should play loot_rare outside catchup');
    } finally {
        delete globalThis.AudioContext;
        delete globalThis._sfxCfg;
        delete globalThis._bgmCfg;
        delete globalThis.catchupActive;
    }
});

test('v3.0-Audio: quickbar mount/toggle & core hook wrap/unwrap restore cleanly', () => {
    const AUDIO = require('../../mod/mod-audio-fx.js');

    let sfxState = false;
    let bgmState = false;
    globalThis._sfxCfg = { on: false, vol: 50 };
    globalThis._bgmCfg = { on: false, vol: 35 };
    globalThis.setSfxOn = (v) => { sfxState = !!v; globalThis._sfxCfg.on = !!v; };
    globalThis.setBgmOn = (v) => { bgmState = !!v; globalThis._bgmCfg.on = !!v; };

    const origBuy = () => 'buy_ok';
    const origSell = () => 'sell_ok';
    const origEnh = () => 'enh_ok';
    globalThis.buyItem = origBuy;
    globalThis.sellItem = origSell;
    globalThis.executeEnhance = origEnh;

    const btnMap = {};
    const makeEl = (id) => {
        const cls = new Set();
        const attrs = {};
        const listeners = {};
        return {
            id,
            style: {},
            title: '',
            children: [],
            parentNode: null,
            classList: {
                toggle(k, f) { if (f) cls.add(k); else cls.delete(k); },
                contains(k) { return cls.has(k); }
            },
            setAttribute(k, v) { attrs[k] = String(v); },
            getAttribute(k) { return attrs[k] ?? null; },
            addEventListener(ev, fn) { listeners[ev] = fn; },
            removeEventListener() {},
            querySelector(sel) { return btnMap[sel.replace('#', '')] || null; },
            blur() {}
        };
    };

    const headChildren = [];
    const headerChildren = [];
    const fakeHeader = {
        querySelector: () => null,
        appendChild(el) { el.parentNode = fakeHeader; headerChildren.push(el); btnMap[el.id] = el; },
        removeChild(el) { const i = headerChildren.indexOf(el); if (i >= 0) headerChildren.splice(i, 1); delete btnMap[el.id]; }
    };
    const qSfx = makeEl('mod-q-sfx');
    const qBgm = makeEl('mod-q-bgm');
    btnMap['mod-q-sfx'] = qSfx;
    btnMap['mod-q-bgm'] = qBgm;

    const fakeDoc = {
        head: {
            appendChild(el) { el.parentNode = fakeDoc.head; headChildren.push(el); btnMap[el.id] = el; },
            removeChild(el) { const i = headChildren.indexOf(el); if (i >= 0) headChildren.splice(i, 1); delete btnMap[el.id]; }
        },
        createElement(tag) {
            const el = makeEl(tag);
            Object.defineProperty(el, 'innerHTML', { set() {}, get() { return ''; } });
            return el;
        },
        getElementById(id) { return btnMap[id] || null; },
        querySelector(sel) { return sel === '#status-panel > .panel-header' ? fakeHeader : null; },
        addEventListener() {},
        removeEventListener() {}
    };

    try {
        assert.equal(AUDIO.install(fakeDoc), true);
        assert.equal(headerChildren.length, 1, 'Quickbar must mount in status header');
        assert.notEqual(globalThis.buyItem, origBuy, 'buyItem should be wrapped');
        assert.notEqual(globalThis.executeEnhance, origEnh, 'executeEnhance should be wrapped');

        assert.equal(AUDIO.toggleSfx(), true);
        assert.equal(sfxState, true);
        assert.equal(AUDIO.toggleBgm(), true);
        assert.equal(bgmState, true);

        assert.equal(AUDIO.uninstall(fakeDoc), true);
        assert.equal(headerChildren.length, 0, 'Quickbar must unmount cleanly');
        assert.equal(globalThis.buyItem, origBuy, 'buyItem must restore original function');
        assert.equal(globalThis.sellItem, origSell, 'sellItem must restore original function');
        assert.equal(globalThis.executeEnhance, origEnh, 'executeEnhance must restore original function');
    } finally {
        delete globalThis._sfxCfg;
        delete globalThis._bgmCfg;
        delete globalThis.setSfxOn;
        delete globalThis.setBgmOn;
        delete globalThis.buyItem;
        delete globalThis.sellItem;
        delete globalThis.executeEnhance;
    }
});

test('v3.0-Audio-RPG: 2D Boss Hall BGM files exist, BOSS cues & classical battle report are wired with zero emoji', () => {
    const bgmTracks = ['music153.mp3', 'boss.mp3', 'music162.mp3', 'music125.mp3', 'town_talking.mp3'];
    for (const f of bgmTracks) {
        assert.equal(existsSync(join(ROOT, 'assets/bgm', f)), true, `Missing authentic BGM file: assets/bgm/${f}`);
    }

    const sceneSrc = readRpgSceneBundleSource();
    assert.equal(/\p{Extended_Pictographic}/u.test(sceneSrc), false, 'rpg-scene.js must remain strictly zero-emoji');

    for (const marker of [
        'id="rpg-btn-bgm"',
        'var BOSS_HALL_BGM_MAP',
        'var rpgBgm =',
        'rpgBgm.playForMap(ctx.mapData)',
        'rpgBgm.stop()',
        "rpgSfx.playCue('boss_warn')",
        "rpgSfx.playCue('boss_stance')",
        "rpgSfx.playCue('boss_stun')",
        "rpgSfx.playCue('boss_break')",
        "rpgSfx.playCue('boss_dodge')",
        "rpgSfx.playCue('potion_drink')",
        "rpgSfx.playCue('victory_fanfare')",
        "rpgSfx.playCue('defeat_toll')",
        'rpg-rep-banner',
        'rpg-rep-bar-track',
        'rpg-rep-loot'
    ]) {
        assert.ok(sceneSrc.includes(marker), `rpg-scene.js missing v3.0 audio/report marker: ${marker}`);
    }
});
