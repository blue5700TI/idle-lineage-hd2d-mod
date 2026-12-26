/**
 * mod/mod-audio-fx.js — v3.0 雙模式混合音景強化與快捷音控開關
 *
 * - 遵守 AFK_TOGGLES 開關逃生門契約（mod_audio_fx，關閉即卸載掛鉤與快捷鈕）
 * - 嚴守「首次開頁預設靜音防突襲」：不覆寫 mod-bootstrap.js 的預設靜音狀態，
 *   僅在玩家手動開啟音效／音樂後才建立 AudioContext 並記憶偏好
 * - 結合既有 assets/sfx（502 支）與零外部檔 Web Audio 古典質感合成器，補齊：
 *   1. 放置端與工作台 UI 點擊、開關視窗、強化成敗／爆裝、交易金幣、喝藥、稀有掉寶音效
 *   2. 2D 討伐殿堂 BOSS 蓄力預警、斷招破綻、盾架勢、暈眩麻痺、閃避、通關凱旋與敗退鐘聲
 *   3. 放置主畫面狀態列一鍵【音效／音樂】雙開關（與設定分頁、2D 殿堂雙向同步）
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_AUDIO_FX = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-audio-fx] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOGGLE_ID = 'mod_audio_fx';
    var QUICKBAR_ID = 'mod-audio-quickbar';
    var STYLE_ID = 'mod-audio-fx-base-css';

    if (typeof window !== 'undefined' && root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
        root.AFK_TOGGLES.register({
            id: TOGGLE_ID,
            name: '雙模式音效強化與快捷音控',
            desc: '補齊介面點擊、強化成敗、交易、喝藥、稀有掉寶與 2D 討伐殿堂 BOSS 機制音效，並於角色狀態標題列新增一鍵音效／音樂開關',
            group: '遊戲介面',
            def: true
        });
    }

    function isEnabled() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    // 支援事件清單與節流門檻（ms）
    var CUE_SPECS = {
        ui_click:        { throttle: 45,  gain: 0.24 },
        ui_open:         { throttle: 80,  gain: 0.22 },
        ui_close:        { throttle: 80,  gain: 0.20 },
        enhance_ok:      { throttle: 90,  gain: 0.42 },
        enhance_stay:    { throttle: 90,  gain: 0.34 },
        enhance_break:   { throttle: 120, gain: 0.46 },
        loot_rare:       { throttle: 180, gain: 0.38 },
        coin_trade:      { throttle: 90,  gain: 0.34 },
        potion_drink:    { throttle: 110, gain: 0.32 },
        boss_warn:       { throttle: 240, gain: 0.44 },
        boss_break:      { throttle: 140, gain: 0.48 },
        boss_stance:     { throttle: 160, gain: 0.42 },
        boss_stun:       { throttle: 160, gain: 0.44 },
        boss_dodge:      { throttle: 140, gain: 0.30 },
        companion_down:  { throttle: 220, gain: 0.34 },
        victory_fanfare: { throttle: 500, gain: 0.46 },
        defeat_toll:     { throttle: 500, gain: 0.46 }
    };

    var ctx = null;
    var noiseBuffer = null;
    var lastPlayedAt = {};
    var installed = false;
    var origFns = {};
    var clickDelegator = null;
    var settingListeners = [];
    var quickSyncTimer = null;

    function nowMs() {
        return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    }

    function readStoredAudio(key, defOn, defVol) {
        try {
            if (typeof localStorage !== 'undefined') {
                var raw = localStorage.getItem(key);
                if (raw) {
                    var parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === 'object') {
                        return {
                            on: parsed.on === true,
                            vol: typeof parsed.vol === 'number' ? Math.max(0, Math.min(100, parsed.vol)) : defVol
                        };
                    }
                }
            }
        } catch (e) {}
        return { on: defOn, vol: defVol };
    }

    function getSfxState() {
        try {
            if (typeof _sfxCfg !== 'undefined' && _sfxCfg && typeof _sfxCfg === 'object') {
                return {
                    on: !!_sfxCfg.on,
                    vol: typeof _sfxCfg.vol === 'number' ? Math.max(0, Math.min(100, _sfxCfg.vol)) : 50
                };
            }
        } catch (e) {}
        return readStoredAudio('fb5_sfx', false, 50);
    }

    function getBgmState() {
        try {
            if (typeof _bgmCfg !== 'undefined' && _bgmCfg && typeof _bgmCfg === 'object') {
                return {
                    on: !!_bgmCfg.on,
                    vol: typeof _bgmCfg.vol === 'number' ? Math.max(0, Math.min(100, _bgmCfg.vol)) : 35
                };
            }
        } catch (e) {}
        return readStoredAudio('fb5_bgm', false, 35);
    }

    function isCatchupRunning() {
        try {
            if (typeof catchupActive === 'function' && catchupActive()) return true;
            if (typeof state !== 'undefined' && state && state.ff) return true;
        } catch (e) {}
        return false;
    }

    function ensureContext() {
        if (ctx) {
            try { if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume(); } catch (e) {}
            return ctx;
        }
        var Ctor = (typeof AudioContext !== 'undefined' && AudioContext)
            || (typeof webkitAudioContext !== 'undefined' && webkitAudioContext)
            || (root && (root.AudioContext || root.webkitAudioContext));
        if (typeof Ctor !== 'function') return null;
        try {
            ctx = new Ctor();
            if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume();
        } catch (e) {
            ctx = null;
        }
        return ctx;
    }

    function getNoiseBuffer(ac) {
        if (noiseBuffer && noiseBuffer.sampleRate === ac.sampleRate) return noiseBuffer;
        var len = Math.max(1, Math.floor(ac.sampleRate * 0.4));
        var buf = ac.createBuffer(1, len, ac.sampleRate);
        var data = buf.getChannelData(0);
        for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        noiseBuffer = buf;
        return buf;
    }

    function tone(ac, opts) {
        var t0 = ac.currentTime + (opts.delay || 0);
        var dur = Math.max(0.015, opts.dur || 0.12);
        var osc = ac.createOscillator();
        var gain = ac.createGain();
        var outNode = gain;

        osc.type = opts.type || 'triangle';
        osc.frequency.setValueAtTime(opts.freq || 440, t0);
        if (opts.freqEnd && opts.freqEnd > 0) {
            osc.frequency.exponentialRampToValueAtTime(opts.freqEnd, t0 + dur);
        }

        if (opts.filterFreq) {
            var flt = ac.createBiquadFilter();
            flt.type = opts.filterType || 'lowpass';
            flt.frequency.setValueAtTime(opts.filterFreq, t0);
            if (opts.filterQ) flt.Q.setValueAtTime(opts.filterQ, t0);
            osc.connect(flt);
            flt.connect(gain);
        } else {
            osc.connect(gain);
        }

        var atk = Math.min(dur * 0.45, opts.attack != null ? opts.attack : 0.008);
        var peak = Math.max(0.0002, opts.vol || 0.2);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + atk);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

        outNode.connect(ac.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
    }

    function burstNoise(ac, opts) {
        var t0 = ac.currentTime + (opts.delay || 0);
        var dur = Math.max(0.015, opts.dur || 0.08);
        var src = ac.createBufferSource();
        src.buffer = getNoiseBuffer(ac);
        var flt = ac.createBiquadFilter();
        flt.type = opts.filterType || 'bandpass';
        flt.frequency.setValueAtTime(opts.freq || 1200, t0);
        if (opts.freqEnd && opts.freqEnd > 0) {
            flt.frequency.exponentialRampToValueAtTime(opts.freqEnd, t0 + dur);
        }
        flt.Q.setValueAtTime(opts.q || 1.8, t0);
        var gain = ac.createGain();
        var peak = Math.max(0.0002, opts.vol || 0.14);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.006, dur * 0.3));
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(flt);
        flt.connect(gain);
        gain.connect(ac.destination);
        src.start(t0);
        src.stop(t0 + dur + 0.02);
    }

    function synthCue(ac, cue, v) {
        switch (cue) {
            case 'ui_click':
                burstNoise(ac, { dur: 0.024, freq: 1850, freqEnd: 950, q: 2.2, vol: v * 0.55 });
                tone(ac, { type: 'triangle', freq: 760, freqEnd: 460, dur: 0.032, attack: 0.003, vol: v * 0.65, filterFreq: 1900 });
                break;
            case 'ui_open':
                burstNoise(ac, { dur: 0.09, freq: 650, freqEnd: 1550, q: 1.4, vol: v * 0.45 });
                tone(ac, { type: 'sine', freq: 310, freqEnd: 465, dur: 0.10, attack: 0.012, vol: v * 0.55 });
                break;
            case 'ui_close':
                burstNoise(ac, { dur: 0.07, freq: 1250, freqEnd: 520, q: 1.5, vol: v * 0.40 });
                tone(ac, { type: 'sine', freq: 410, freqEnd: 260, dur: 0.08, attack: 0.008, vol: v * 0.50 });
                break;
            case 'enhance_ok':
                // 鐵砧金屬泛音＋升階聖光四音
                tone(ac, { type: 'triangle', freq: 1175, freqEnd: 1120, dur: 0.14, attack: 0.004, vol: v * 0.55, filterFreq: 3200 });
                tone(ac, { type: 'triangle', freq: 587.3, dur: 0.24, delay: 0.02, vol: v * 0.65, filterFreq: 2400 });
                tone(ac, { type: 'triangle', freq: 740.0, dur: 0.26, delay: 0.08, vol: v * 0.65, filterFreq: 2600 });
                tone(ac, { type: 'sine',     freq: 880.0, dur: 0.34, delay: 0.14, vol: v * 0.72 });
                tone(ac, { type: 'sine',     freq: 1174.7, dur: 0.44, delay: 0.20, vol: v * 0.62 });
                break;
            case 'enhance_stay':
                tone(ac, { type: 'triangle', freq: 260, freqEnd: 190, dur: 0.16, attack: 0.006, vol: v * 0.75, filterFreq: 900 });
                tone(ac, { type: 'sine',     freq: 195, freqEnd: 155, dur: 0.18, delay: 0.05, vol: v * 0.55 });
                break;
            case 'enhance_break':
                burstNoise(ac, { dur: 0.18, freq: 2400, freqEnd: 420, q: 1.1, vol: v * 0.78 });
                tone(ac, { type: 'sawtooth', freq: 340, freqEnd: 92, dur: 0.34, attack: 0.005, vol: v * 0.65, filterFreq: 1100 });
                tone(ac, { type: 'triangle', freq: 215, freqEnd: 74, dur: 0.42, delay: 0.06, vol: v * 0.55, filterFreq: 750 });
                break;
            case 'loot_rare':
                tone(ac, { type: 'sine',     freq: 1046.5, dur: 0.22, attack: 0.005, vol: v * 0.65 });
                tone(ac, { type: 'triangle', freq: 1568.0, dur: 0.32, delay: 0.065, attack: 0.005, vol: v * 0.62, filterFreq: 3800 });
                tone(ac, { type: 'sine',     freq: 2093.0, dur: 0.38, delay: 0.13, attack: 0.006, vol: v * 0.48 });
                break;
            case 'coin_trade':
                tone(ac, { type: 'sine', freq: 2180, freqEnd: 2320, dur: 0.09, attack: 0.003, vol: v * 0.50 });
                tone(ac, { type: 'sine', freq: 2740, freqEnd: 2640, dur: 0.13, delay: 0.055, attack: 0.003, vol: v * 0.55 });
                burstNoise(ac, { dur: 0.03, delay: 0.05, freq: 3600, q: 3.0, vol: v * 0.25 });
                break;
            case 'potion_drink':
                tone(ac, { type: 'sine', freq: 280, freqEnd: 520, dur: 0.085, attack: 0.008, vol: v * 0.65 });
                tone(ac, { type: 'sine', freq: 360, freqEnd: 660, dur: 0.095, delay: 0.075, attack: 0.008, vol: v * 0.62 });
                break;
            case 'boss_warn':
                tone(ac, { type: 'sawtooth', freq: 110, freqEnd: 98, dur: 0.46, attack: 0.055, vol: v * 0.62, filterFreq: 420 });
                tone(ac, { type: 'triangle', freq: 164.8, freqEnd: 146.8, dur: 0.44, delay: 0.03, attack: 0.05, vol: v * 0.52, filterFreq: 680 });
                break;
            case 'boss_break':
                burstNoise(ac, { dur: 0.11, freq: 2600, freqEnd: 900, q: 1.6, vol: v * 0.65 });
                tone(ac, { type: 'triangle', freq: 880, freqEnd: 1320, dur: 0.16, attack: 0.004, vol: v * 0.72, filterFreq: 3200 });
                tone(ac, { type: 'sine',     freq: 1760, dur: 0.26, delay: 0.06, vol: v * 0.52 });
                break;
            case 'boss_stance':
                burstNoise(ac, { dur: 0.07, freq: 1400, freqEnd: 650, q: 2.0, vol: v * 0.55 });
                tone(ac, { type: 'triangle', freq: 310, freqEnd: 245, dur: 0.28, attack: 0.004, vol: v * 0.75, filterFreq: 1350 });
                tone(ac, { type: 'sine',     freq: 785, freqEnd: 740, dur: 0.24, delay: 0.01, vol: v * 0.42 });
                break;
            case 'boss_stun':
                tone(ac, { type: 'sine',     freq: 108, freqEnd: 46, dur: 0.26, attack: 0.004, vol: v * 0.85 });
                tone(ac, { type: 'sine',     freq: 1840, freqEnd: 1720, dur: 0.34, delay: 0.03, attack: 0.02, vol: v * 0.22 });
                break;
            case 'boss_dodge':
                burstNoise(ac, { dur: 0.12, filterType: 'highpass', freq: 900, freqEnd: 2600, q: 1.2, vol: v * 0.45 });
                tone(ac, { type: 'sine', freq: 520, freqEnd: 780, dur: 0.09, attack: 0.01, vol: v * 0.42 });
                break;
            case 'companion_down':
                tone(ac, { type: 'triangle', freq: 277, freqEnd: 196, dur: 0.28, attack: 0.01, vol: v * 0.62, filterFreq: 950 });
                break;
            case 'victory_fanfare':
                tone(ac, { type: 'triangle', freq: 261.6, dur: 0.36, delay: 0.00, attack: 0.02, vol: v * 0.55, filterFreq: 1600 });
                tone(ac, { type: 'triangle', freq: 392.0, dur: 0.38, delay: 0.11, attack: 0.02, vol: v * 0.60, filterFreq: 1900 });
                tone(ac, { type: 'triangle', freq: 523.3, dur: 0.56, delay: 0.22, attack: 0.02, vol: v * 0.68, filterFreq: 2200 });
                tone(ac, { type: 'sine',     freq: 659.3, dur: 0.62, delay: 0.28, attack: 0.03, vol: v * 0.52 });
                break;
            case 'defeat_toll':
                tone(ac, { type: 'triangle', freq: 130.8, freqEnd: 123.5, dur: 0.72, attack: 0.012, vol: v * 0.72, filterFreq: 640 });
                tone(ac, { type: 'sine',     freq: 196.0, freqEnd: 185.0, dur: 0.68, delay: 0.04, attack: 0.015, vol: v * 0.48 });
                break;
            default:
                break;
        }
    }

    function playCue(name, opts) {
        if (!isEnabled()) return false;
        if (isCatchupRunning()) return false;
        var spec = CUE_SPECS[name];
        if (!spec) return false;
        var force = opts && opts.force === true;
        var st = getSfxState();
        if (!force && !st.on) return false;
        var volMul = Math.max(0, Math.min(1, (st.vol || 50) / 100));
        if (volMul <= 0) return false;

        var now = nowMs();
        if (spec.throttle && lastPlayedAt[name] && (now - lastPlayedAt[name]) < spec.throttle) {
            return false;
        }
        lastPlayedAt[name] = now;

        var ac = ensureContext();
        if (!ac) return false;
        try {
            synthCue(ac, name, spec.gain * volMul);
            return true;
        } catch (e) {
            return false;
        }
    }

    function playOriginalSpellFallback(spellName) {
        if (!isEnabled() || isCatchupRunning()) return false;
        var st = getSfxState();
        if (!st.on) return false;
        try {
            if (typeof playSpellCast === 'function') {
                playSpellCast(spellName);
                return true;
            }
        } catch (e) {}
        return false;
    }

    // 狀態同步廣播（供 2D 討伐殿堂、共用底座、放置快捷列、設定分頁同步對齊）
    function broadcastState() {
        syncQuickBar();
        try {
            if (root.L1_AUDIO && typeof root.L1_AUDIO.notifyChanged === 'function') {
                root.L1_AUDIO.notifyChanged();
            } else if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
                window.dispatchEvent(new CustomEvent('mod-audio-state-changed', {
                    detail: { sfx: getSfxState(), bgm: getBgmState() }
                }));
            }
        } catch (e) {}
    }

    function toggleSfx() {
        var next = !getSfxState().on;
        try {
            if (typeof setSfxOn === 'function') setSfxOn(next);
            else if (typeof localStorage !== 'undefined') {
                var st = getSfxState();
                localStorage.setItem('fb5_sfx', JSON.stringify({ on: next, vol: st.vol }));
            }
            var c = typeof document !== 'undefined' ? document.getElementById('set-sfx-on') : null;
            if (c) c.checked = next;
        } catch (e) {}
        if (next) playCue('ui_click', { force: true });
        broadcastState();
        return next;
    }

    function toggleBgm() {
        var next = !getBgmState().on;
        try {
            if (typeof setBgmOn === 'function') setBgmOn(next);
            else if (typeof localStorage !== 'undefined') {
                var st = getBgmState();
                localStorage.setItem('fb5_bgm', JSON.stringify({ on: next, vol: st.vol }));
            }
            var c = typeof document !== 'undefined' ? document.getElementById('set-bgm-on') : null;
            if (c) c.checked = next;
        } catch (e) {}
        if (getSfxState().on) playCue('ui_click');
        broadcastState();
        return next;
    }

    // 放置主畫面頂欄一鍵【音效／音樂】快捷開關
    function injectBaseStyle(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !d.head || d.getElementById(STYLE_ID)) return;
        var st = d.createElement('style');
        st.id = STYLE_ID;
        st.textContent = [
            '#' + QUICKBAR_ID + ' { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; margin-right: 4px; flex-shrink: 0; }',
            '#' + QUICKBAR_ID + ' .mod-aq-btn {',
            '  display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; font-size: 11px; font-weight: 700; line-height: 1.3;',
            '  border-radius: 3px; border: 1px solid #475569; background: #1e293b; color: #94a3b8; cursor: pointer; white-space: nowrap;',
            '  transition: filter .12s ease, border-color .12s ease, color .12s ease;',
            '}',
            '#' + QUICKBAR_ID + ' .mod-aq-btn .mod-aq-dot { width: 5px; height: 5px; border-radius: 50%; background: #64748b; display: inline-block; }',
            '#' + QUICKBAR_ID + ' .mod-aq-btn.is-on { border-color: #eab308; color: #fef08a; background: #3b2a10; }',
            '#' + QUICKBAR_ID + ' .mod-aq-btn.is-on .mod-aq-dot { background: #facc15; box-shadow: 0 0 5px rgba(250,204,21,0.8); }',
            '#' + QUICKBAR_ID + ' .mod-aq-btn:hover { filter: brightness(1.15); }',
            '#' + QUICKBAR_ID + ' .mod-aq-btn {',
            '  border-radius: 1px !important; border: 1px solid #6b6254 !important;',
            '  background: linear-gradient(180deg, #2a2723 0%, #171513 100%) !important; color: #9d9484 !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,244,216,0.08), 0 1px 3px rgba(0,0,0,0.85) !important;',
            '  text-shadow: 1px 1px 0 #000 !important;',
            '}',
            '#' + QUICKBAR_ID + ' .mod-aq-btn.is-on {',
            '  border-color: #d4b06a !important; color: #fff1cc !important;',
            '  background: linear-gradient(180deg, #4b391e 0%, #2a1e0e 100%) !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,244,216,0.2), 0 0 6px rgba(212,176,106,0.28) !important;',
            '}',
            '#' + QUICKBAR_ID + ' .mod-aq-btn .mod-aq-dot { border-radius: 0 !important; transform: rotate(45deg); background: #6d6558; }',
            '#' + QUICKBAR_ID + ' .mod-aq-btn.is-on .mod-aq-dot { background: #f4cf7a; box-shadow: 0 0 5px rgba(244,207,122,0.82); }'
        ].join('\n');
        d.head.appendChild(st);
    }

    function mountQuickBar(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !isEnabled()) return false;
        injectBaseStyle(d);
        if (d.getElementById(QUICKBAR_ID)) {
            syncQuickBar(d);
            return true;
        }
        var header = d.querySelector('#status-panel > .panel-header');
        if (!header) return false;

        var bar = d.createElement('span');
        bar.id = QUICKBAR_ID;
        bar.setAttribute('role', 'group');
        bar.setAttribute('aria-label', '快捷音訊開關');
        bar.innerHTML = [
            '<button type="button" id="mod-q-sfx" class="mod-aq-btn" aria-pressed="false" title="切換戰鬥與介面音效"><span class="mod-aq-dot"></span><span>音效</span></button>',
            '<button type="button" id="mod-q-bgm" class="mod-aq-btn" aria-pressed="false" title="切換背景音樂"><span class="mod-aq-dot"></span><span>音樂</span></button>'
        ].join('');

        var assistBadge = header.querySelector('#mod-assist-badge');
        if (assistBadge && assistBadge.parentNode === header) {
            header.insertBefore(bar, assistBadge);
        } else {
            header.appendChild(bar);
        }

        var btnSfx = bar.querySelector('#mod-q-sfx');
        var btnBgm = bar.querySelector('#mod-q-bgm');
        if (btnSfx) btnSfx.addEventListener('click', function () { this.blur(); toggleSfx(); });
        if (btnBgm) btnBgm.addEventListener('click', function () { this.blur(); toggleBgm(); });

        syncQuickBar(d);
        return true;
    }

    function syncQuickBar(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d) return;
        var sfx = getSfxState();
        var bgm = getBgmState();
        var btnSfx = d.getElementById('mod-q-sfx');
        var btnBgm = d.getElementById('mod-q-bgm');
        if (btnSfx) {
            btnSfx.classList.toggle('is-on', !!sfx.on);
            btnSfx.setAttribute('aria-pressed', sfx.on ? 'true' : 'false');
            btnSfx.title = sfx.on ? ('戰鬥與介面音效：已開啟（音量 ' + sfx.vol + '%，點擊靜音）') : '戰鬥與介面音效：靜音（點擊開啟）';
        }
        if (btnBgm) {
            btnBgm.classList.toggle('is-on', !!bgm.on);
            btnBgm.setAttribute('aria-pressed', bgm.on ? 'true' : 'false');
            btnBgm.title = bgm.on ? ('背景音樂：已開啟（音量 ' + bgm.vol + '%，點擊靜音）') : '背景音樂：靜音（點擊開啟）';
        }
    }

    // 工具：尋找指定 uid 裝備（裝備欄或背包）
    function findGearByUid(uid, isEq) {
        try {
            if (typeof player === 'undefined' || !player) return null;
            if (isEq && player.eq) {
                var keys = Object.keys(player.eq);
                for (var i = 0; i < keys.length; i++) {
                    var e = player.eq[keys[i]];
                    if (e && e.uid === uid) return e;
                }
            }
            if (Array.isArray(player.inv)) {
                for (var j = 0; j < player.inv.length; j++) {
                    if (player.inv[j] && player.inv[j].uid === uid) return player.inv[j];
                }
            }
        } catch (e) {}
        return null;
    }

    function countScrolls() {
        var total = 0;
        try {
            if (typeof player !== 'undefined' && player && Array.isArray(player.inv)) {
                for (var i = 0; i < player.inv.length; i++) {
                    var it = player.inv[i];
                    if (it && String(it.id || '').indexOf('scroll_') === 0) total += (Number(it.cnt) || 1);
                }
            }
        } catch (e) {}
        return total;
    }

    // 非侵入式外層包覆放置端核心操作
    function wrapCoreHooks() {
        if (typeof root !== 'object' || !root) return;

        // 1. 單次強化 executeEnhance(scrollUid, targetUid, isEq)
        if (typeof root.executeEnhance === 'function' && !origFns.executeEnhance) {
            origFns.executeEnhance = root.executeEnhance;
            root.executeEnhance = function (scrollUid, targetUid, isEq) {
                var beforeGear = findGearByUid(targetUid, isEq);
                var beforeEn = beforeGear ? (Number(beforeGear.en) || 0) : null;
                var beforeCnt = beforeGear ? (Number(beforeGear.cnt) || 1) : 0;
                var beforeScrolls = countScrolls();
                var res = origFns.executeEnhance.apply(this, arguments);
                try {
                    if (isEnabled() && beforeGear != null) {
                        var afterScrolls = countScrolls();
                        if (afterScrolls < beforeScrolls) {
                            var afterGear = findGearByUid(targetUid, isEq);
                            if (!afterGear || (beforeCnt > 1 && (Number(afterGear.cnt) || 0) < beforeCnt && !findGearByUid(targetUid, isEq))) {
                                playCue('enhance_break');
                            } else if ((Number(afterGear.en) || 0) > beforeEn) {
                                playCue('enhance_ok');
                            } else {
                                // 若堆疊拆件強化，在背包末尾檢查新物件
                                var inv = (typeof player !== 'undefined' && player && Array.isArray(player.inv)) ? player.inv : [];
                                var tail = inv.length ? inv[inv.length - 1] : null;
                                if (beforeCnt > 1 && tail && tail.id === beforeGear.id && (Number(tail.en) || 0) > beforeEn) {
                                    playCue('enhance_ok');
                                } else {
                                    playCue('enhance_stay');
                                }
                            }
                        }
                    }
                } catch (e) {}
                return res;
            };
        }

        // 2. 自動安全強化 executeAutoSafeEnhance(targetUid, isEq, scrollId, goal)
        if (typeof root.executeAutoSafeEnhance === 'function' && !origFns.executeAutoSafeEnhance) {
            origFns.executeAutoSafeEnhance = root.executeAutoSafeEnhance;
            root.executeAutoSafeEnhance = function (targetUid, isEq) {
                var beforeGear = findGearByUid(targetUid, isEq);
                var beforeEn = beforeGear ? (Number(beforeGear.en) || 0) : null;
                var res = origFns.executeAutoSafeEnhance.apply(this, arguments);
                try {
                    if (isEnabled() && beforeGear != null) {
                        var afterGear = findGearByUid(targetUid, isEq);
                        if (!afterGear) playCue('enhance_break');
                        else if ((Number(afterGear.en) || 0) > beforeEn) playCue('enhance_ok');
                    }
                } catch (e) {}
                return res;
            };
        }

        // 3. 買入／賣出交易音效
        if (typeof root.buyItem === 'function' && !origFns.buyItem) {
            origFns.buyItem = root.buyItem;
            root.buyItem = function () {
                var g0 = (typeof player !== 'undefined' && player) ? Number(player.gold) || 0 : 0;
                var res = origFns.buyItem.apply(this, arguments);
                try {
                    var g1 = (typeof player !== 'undefined' && player) ? Number(player.gold) || 0 : 0;
                    if (isEnabled() && g1 < g0) playCue('coin_trade');
                } catch (e) {}
                return res;
            };
        }
        if (typeof root.sellItem === 'function' && !origFns.sellItem) {
            origFns.sellItem = root.sellItem;
            root.sellItem = function () {
                var g0 = (typeof player !== 'undefined' && player) ? Number(player.gold) || 0 : 0;
                var res = origFns.sellItem.apply(this, arguments);
                try {
                    var g1 = (typeof player !== 'undefined' && player) ? Number(player.gold) || 0 : 0;
                    if (isEnabled() && g1 > g0) playCue('coin_trade');
                } catch (e) {}
                return res;
            };
        }

        // 4. 使用道具（藥水／加速水／傳送捲軸）
        if (typeof root.useItem === 'function' && !origFns.useItem) {
            origFns.useItem = root.useItem;
            root.useItem = function (u, silent) {
                var item = null;
                var beforeCnt = 0;
                try {
                    if (!silent && typeof player !== 'undefined' && player && Array.isArray(player.inv)) {
                        for (var i = 0; i < player.inv.length; i++) {
                            if (player.inv[i] && player.inv[i].uid === u) {
                                item = player.inv[i];
                                beforeCnt = Number(item.cnt) || 1;
                                break;
                            }
                        }
                    }
                } catch (e) {}
                var res = origFns.useItem.apply(this, arguments);
                try {
                    if (isEnabled() && item && !silent) {
                        var still = null;
                        if (typeof player !== 'undefined' && player && Array.isArray(player.inv)) {
                            for (var j = 0; j < player.inv.length; j++) {
                                if (player.inv[j] && player.inv[j].uid === u) { still = player.inv[j]; break; }
                            }
                        }
                        var consumed = !still || (Number(still.cnt) || 0) < beforeCnt;
                        if (consumed) {
                            var id = String(item.id || '');
                            if (/^potion_/.test(id) || /hp|heal|mana|mp/i.test(id)) {
                                playCue('potion_drink');
                            } else if (/haste|brave|speed|wafer|green/i.test(id)) {
                                if (!playOriginalSpellFallback('加速術')) playCue('potion_drink');
                            } else if (/scroll_tele|scroll_home|scroll_return/i.test(id)) {
                                if (!playOriginalSpellFallback('傳送術')) playCue('ui_open');
                            }
                        }
                    }
                } catch (e) {}
                return res;
            };
        }

        // 5. 稀有掉寶提示音（嚴格排除離線快速結算與靜默入包）
        if (typeof root.gainItem === 'function' && !origFns.gainItem) {
            origFns.gainItem = root.gainItem;
            root.gainItem = function (id, cnt, silent) {
                var beforeLen = (typeof player !== 'undefined' && player && Array.isArray(player.inv)) ? player.inv.length : 0;
                var res = origFns.gainItem.apply(this, arguments);
                try {
                    if (isEnabled() && !silent && !isCatchupRunning()) {
                        var idStr = String(id || '');
                        var def = (typeof DB !== 'undefined' && DB && DB.items) ? DB.items[idStr] : null;
                        var isRare = /_b$/.test(idStr)
                            || (def && (def.relic || def.q === 'legend' || def.q === 'epic' || def.rare));
                        if (!isRare && typeof player !== 'undefined' && player && Array.isArray(player.inv) && player.inv.length > beforeLen) {
                            var newest = player.inv[player.inv.length - 1];
                            if (newest && (newest.bless || newest.anc || (Number(newest.en) || 0) >= 6)) isRare = true;
                        }
                        if (isRare) playCue('loot_rare');
                    }
                } catch (e) {}
                return res;
            };
        }
    }

    function unwrapCoreHooks() {
        var names = Object.keys(origFns);
        for (var i = 0; i < names.length; i++) {
            var k = names[i];
            if (origFns[k] && root) root[k] = origFns[k];
        }
        origFns = {};
    }

    function bindUiListeners(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d) return;

        if (!clickDelegator) {
            clickDelegator = function (ev) {
                if (!isEnabled()) return;
                var t = ev && ev.target && ev.target.closest ? ev.target.closest('button, .town-npc, [data-wb-tab], .mod-subtab-btn') : null;
                if (!t) return;
                if (t.id === 'mod-q-sfx' || t.id === 'mod-q-bgm' || t.id === 'rpg-btn-sfx' || t.id === 'rpg-btn-bgm') return;
                if (t.disabled) return;
                // 關閉按鈕用 ui_close，開啟彈窗或主分頁用 ui_click
                if (/close|cancel/i.test(t.id || '') || t.classList.contains('rpg-l1-close-ear')) {
                    playCue('ui_close');
                } else {
                    playCue('ui_click');
                }
            };
            d.addEventListener('click', clickDelegator, true);
        }

        // 監聽原生設定面板音訊開關／滑桿變動，即時同步快捷列
        var syncIds = ['set-sfx-on', 'set-sfx-vol', 'set-bgm-on', 'set-bgm-vol'];
        for (var i = 0; i < syncIds.length; i++) {
            var el = d.getElementById(syncIds[i]);
            if (el) {
                var fn = function () { broadcastState(); };
                el.addEventListener('change', fn);
                el.addEventListener('input', fn);
                settingListeners.push({ el: el, fn: fn });
            }
        }
    }

    function unbindUiListeners(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (d && clickDelegator) {
            d.removeEventListener('click', clickDelegator, true);
            clickDelegator = null;
        }
        for (var i = 0; i < settingListeners.length; i++) {
            var pair = settingListeners[i];
            try {
                pair.el.removeEventListener('change', pair.fn);
                pair.el.removeEventListener('input', pair.fn);
            } catch (e) {}
        }
        settingListeners = [];
    }

    function install(doc) {
        if (!isEnabled()) return false;
        if (installed) {
            mountQuickBar(doc);
            return true;
        }
        installed = true;
        wrapCoreHooks();
        mountQuickBar(doc);
        bindUiListeners(doc);
        if (typeof setInterval === 'function' && !quickSyncTimer) {
            quickSyncTimer = setInterval(function () {
                if (typeof document !== 'undefined' && document.hidden) return;
                if (!isEnabled()) { uninstall(); return; }
                if (typeof document !== 'undefined' && !document.getElementById(QUICKBAR_ID)) {
                    mountQuickBar(document);
                } else {
                    syncQuickBar();
                }
            }, 1500);
        }
        return true;
    }

    function uninstall(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        installed = false;
        if (quickSyncTimer) {
            clearInterval(quickSyncTimer);
            quickSyncTimer = null;
        }
        unwrapCoreHooks();
        unbindUiListeners(d);
        if (d) {
            var bar = d.getElementById(QUICKBAR_ID);
            if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
            var st = d.getElementById(STYLE_ID);
            if (st && st.parentNode) st.parentNode.removeChild(st);
        }
        return true;
    }

    if (typeof document !== 'undefined') {
        var boot = function () {
            if (!isEnabled()) return;
            install(document);
        };
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', boot);
        } else {
            setTimeout(boot, 0);
        }
    }

    return {
        TOGGLE_ID: TOGGLE_ID,
        QUICKBAR_ID: QUICKBAR_ID,
        CUE_NAMES: Object.keys(CUE_SPECS),
        isEnabled: isEnabled,
        getSfxState: getSfxState,
        getBgmState: getBgmState,
        playCue: playCue,
        toggleSfx: toggleSfx,
        toggleBgm: toggleBgm,
        mountQuickBar: mountQuickBar,
        syncQuickBar: syncQuickBar,
        install: install,
        uninstall: uninstall
    };
});
