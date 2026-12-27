/**
 * audio/audio-engine.js — 《放置天堂 HD-2D》v4.0 統一雙模式音景引擎
 *
 * - 合併原版 js/17-audio.js、mod/mod-audio-fx.js 與 2D 討伐殿堂之音效與 BGM 狀態
 * - 嚴守首次開頁預設靜音防突襲（fb5_sfx / fb5_bgm 統一以 JSON 格式讀寫）
 * - 嚴格互斥雙模式 BGM 通道狀態機（rpgBgmLocked 鎖定期間阻擋放置端輪詢搶播，
 *   離場立即釋放並交還 _bgmTick()）
 * - 整合 17 種零外部檔 Web Audio 古典合成音色，並提供可測試純工廠 createAudioEngine()
 * - UMD 雙掛載（window.L1_AUDIO ＋ module.exports），外層 try/catch 保護
 */
(function (root, factory) {
  try {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) {
      module.exports = api;
    }
    if (root && typeof window !== 'undefined') {
      root.L1_AUDIO = api;
    }
  } catch (e) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[audio-engine] init error:', e);
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  var BOSS_HALL_BGM_MAP = Object.freeze({
    blackelder: 'music153',
    baphomet: 'boss',
    dk: 'music162',
    elder: 'music153',
    kurt: 'music125',
    giltas: 'music133',
    antaras: 'music167',
    fafurion: 'music161',
    lindvior: 'music175',
    valakas: 'music130',
  });

  // 與 assets/bgm/*.mp3 實體檔案嚴格 1:1 對齊，防止未來新增王時拼出 404 音檔
  var VALID_BGM_TRACKS = Object.freeze({
    battle: true, boss: true, create: true, title: true, town: true,
    music1: true, music2: true, music3: true, music4: true, music10: true,
    music96: true, music97: true, music98: true, music99: true,
    music122: true, music123: true, music125: true, music128: true,
    music130: true, music133: true, music153: true, music161: true,
    music162: true, music167: true, music175: true,
    town_aden: true, town_elf: true, town_giran: true, town_gludio: true,
    town_heine: true, town_ivory_tower: true, town_kent_castle: true,
    town_oren: true, town_pride: true, town_silent: true,
    town_silver_knight: true, town_talking: true,
    town_windwood_castle: true, town_witon: true,
  });

  var CUE_SPECS = Object.freeze({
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
    defeat_toll:     { throttle: 500, gain: 0.46 },
  });

  function resolveTrackForBoss(bossIdOrTrack) {
    if (!bossIdOrTrack) return 'town_talking';
    var key = String(bossIdOrTrack);
    // 優先讀取 BOSS_CATALOG 單一真相源（SSOT）
    try {
      var bh = root && root.MOD_BOSS_HALL;
      var spec = bh && bh.BOSS_CATALOG && bh.BOSS_CATALOG[key];
      if (spec && spec.bgmTrack && Object.prototype.hasOwnProperty.call(VALID_BGM_TRACKS, spec.bgmTrack)) {
        return spec.bgmTrack;
      }
      var toi = root && root.MOD_RPG_TOI;
      var tSpec = toi && typeof toi.getToiFloorSpec === 'function' ? toi.getToiFloorSpec(key) : null;
      if (tSpec && tSpec.bgmTrack && Object.prototype.hasOwnProperty.call(VALID_BGM_TRACKS, tSpec.bgmTrack)) {
        return tSpec.bgmTrack;
      }
    } catch (e) {}
    if (Object.prototype.hasOwnProperty.call(BOSS_HALL_BGM_MAP, key)) {
      return BOSS_HALL_BGM_MAP[key];
    }
    if (Object.prototype.hasOwnProperty.call(VALID_BGM_TRACKS, key)) {
      return key;
    }
    return 'boss';
  }

  function createAudioEngine(deps) {
    deps = deps || {};
    var storage = deps.storage !== undefined ? deps.storage : (typeof localStorage !== 'undefined' ? localStorage : null);
    var doc = deps.document !== undefined ? deps.document : (typeof document !== 'undefined' ? document : null);
    var win = deps.window !== undefined ? deps.window : (typeof window !== 'undefined' ? window : root);
    var nowFn = deps.now || function () {
      return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    };

    var ctx = null;
    var noiseBuffer = null;
    var lastPlayedAt = {};
    var listeners = new Set();

    var rpgBgmLocked = false;
    var rpgAudioEl = null;
    var rpgCurTrack = null;
    var rpgLastBossOrTrack = null;
    var rpgFadeTimer = null;

    function getGlobalSfxCfg() {
      try {
        if (typeof _sfxCfg !== 'undefined' && _sfxCfg && typeof _sfxCfg === 'object') return _sfxCfg;
      } catch (e) {}
      return (win && win._sfxCfg && typeof win._sfxCfg === 'object') ? win._sfxCfg : null;
    }

    function getGlobalBgmCfg() {
      try {
        if (typeof _bgmCfg !== 'undefined' && _bgmCfg && typeof _bgmCfg === 'object') return _bgmCfg;
      } catch (e) {}
      return (win && win._bgmCfg && typeof win._bgmCfg === 'object') ? win._bgmCfg : null;
    }

    function readStoredAudio(key, defOn, defVol) {
      try {
        if (storage && typeof storage.getItem === 'function') {
          var raw = storage.getItem(key);
          if (raw) {
            if (raw === '1' || raw === 'true') return { on: true, vol: defVol };
            if (raw === '0' || raw === 'false') return { on: false, vol: defVol };
            var parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              return {
                on: parsed.on === true,
                vol: typeof parsed.vol === 'number' ? Math.max(0, Math.min(100, Math.floor(parsed.vol))) : defVol,
              };
            }
          }
        }
      } catch (e) {}
      return { on: defOn, vol: defVol };
    }

    function writeStoredAudio(key, state) {
      if (!storage || typeof storage.setItem !== 'function') return;
      try {
        storage.setItem(key, JSON.stringify({
          on: !!state.on,
          vol: Math.max(0, Math.min(100, Math.floor(Number(state.vol) || 0))),
        }));
      } catch (e) {}
    }

    function getSfxState() {
      var g = getGlobalSfxCfg();
      if (g) {
        return {
          on: !!g.on,
          vol: typeof g.vol === 'number' ? Math.max(0, Math.min(100, Math.floor(g.vol))) : 50,
        };
      }
      return readStoredAudio('fb5_sfx', false, 50);
    }

    function getBgmState() {
      var g = getGlobalBgmCfg();
      if (g) {
        return {
          on: !!g.on,
          vol: typeof g.vol === 'number' ? Math.max(0, Math.min(100, Math.floor(g.vol))) : 35,
        };
      }
      return readStoredAudio('fb5_bgm', false, 35);
    }

    function getState() {
      return {
        sfx: getSfxState(),
        bgm: getBgmState(),
        rpgBgmLocked: rpgBgmLocked,
        rpgTrack: rpgCurTrack,
      };
    }

    function syncDomCheckboxes() {
      if (!doc || typeof doc.getElementById !== 'function') return;
      var s = getSfxState();
      var b = getBgmState();
      var cs = doc.getElementById('set-sfx-on');
      if (cs) cs.checked = !!s.on;
      var vs = doc.getElementById('set-sfx-vol');
      if (vs) vs.value = s.vol;
      var cb = doc.getElementById('set-bgm-on');
      if (cb) cb.checked = !!b.on;
      var vb = doc.getElementById('set-bgm-vol');
      if (vb) vb.value = b.vol;
    }

    function syncRpgBgmVolume() {
      if (!rpgAudioEl || rpgFadeTimer) return;
      var b = getBgmState();
      try {
        rpgAudioEl.volume = b.on ? Math.max(0, Math.min(1, b.vol / 100)) : 0;
      } catch (e) {}
    }

    function notifyChanged() {
      syncDomCheckboxes();
      syncRpgBgmVolume();
      var snap = getState();
      listeners.forEach(function (fn) {
        try { fn(snap); } catch (e) {}
      });
      try {
        if (win && typeof win.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
          win.dispatchEvent(new CustomEvent('mod-audio-state-changed', {
            detail: { sfx: snap.sfx, bgm: snap.bgm, rpgBgmLocked: rpgBgmLocked },
          }));
        }
      } catch (e) {}
    }

    function subscribe(fn) {
      if (typeof fn === 'function') listeners.add(fn);
      return function () { listeners.delete(fn); };
    }

    function isCatchupRunning() {
      try {
        if (typeof deps.catchupActive === 'function' && deps.catchupActive()) return true;
        if (typeof catchupActive === 'function' && catchupActive()) return true;
        if (win && typeof win.catchupActive === 'function' && win.catchupActive()) return true;
        if (typeof state !== 'undefined' && state && state.ff) return true;
      } catch (e) {}
      return false;
    }

    function ensureContext() {
      if (ctx) {
        try { if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume(); } catch (e) {}
        return ctx;
      }
      var Ctor = deps.AudioContext
        || (typeof AudioContext !== 'undefined' && AudioContext)
        || (typeof webkitAudioContext !== 'undefined' && webkitAudioContext)
        || (win && (win.AudioContext || win.webkitAudioContext));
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
      gain.connect(ac.destination);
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
          tone(ac, { type: 'triangle', freq: 1175, freqEnd: 1120, dur: 0.14, attack: 0.004, vol: v * 0.55, filterFreq: 3200 });
          tone(ac, { type: 'triangle', freq: 587.3, dur: 0.24, delay: 0.02, vol: v * 0.65, filterFreq: 2400 });
          tone(ac, { type: 'triangle', freq: 740.0, dur: 0.26, delay: 0.08, vol: v * 0.65, filterFreq: 2600 });
          tone(ac, { type: 'sine', freq: 880.0, dur: 0.34, delay: 0.14, vol: v * 0.72 });
          tone(ac, { type: 'sine', freq: 1174.7, dur: 0.44, delay: 0.20, vol: v * 0.62 });
          break;
        case 'enhance_stay':
          tone(ac, { type: 'triangle', freq: 260, freqEnd: 190, dur: 0.16, attack: 0.006, vol: v * 0.75, filterFreq: 900 });
          tone(ac, { type: 'sine', freq: 195, freqEnd: 155, dur: 0.18, delay: 0.05, vol: v * 0.55 });
          break;
        case 'enhance_break':
          burstNoise(ac, { dur: 0.18, freq: 2400, freqEnd: 420, q: 1.1, vol: v * 0.78 });
          tone(ac, { type: 'sawtooth', freq: 340, freqEnd: 92, dur: 0.34, attack: 0.005, vol: v * 0.65, filterFreq: 1100 });
          tone(ac, { type: 'triangle', freq: 215, freqEnd: 74, dur: 0.42, delay: 0.06, vol: v * 0.55, filterFreq: 750 });
          break;
        case 'loot_rare':
          tone(ac, { type: 'sine', freq: 1046.5, dur: 0.22, attack: 0.005, vol: v * 0.65 });
          tone(ac, { type: 'triangle', freq: 1568.0, dur: 0.32, delay: 0.065, attack: 0.005, vol: v * 0.62, filterFreq: 3800 });
          tone(ac, { type: 'sine', freq: 2093.0, dur: 0.38, delay: 0.13, attack: 0.006, vol: v * 0.48 });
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
          tone(ac, { type: 'sine', freq: 1760, dur: 0.26, delay: 0.06, vol: v * 0.52 });
          break;
        case 'boss_stance':
          burstNoise(ac, { dur: 0.07, freq: 1400, freqEnd: 650, q: 2.0, vol: v * 0.55 });
          tone(ac, { type: 'triangle', freq: 310, freqEnd: 245, dur: 0.28, attack: 0.004, vol: v * 0.75, filterFreq: 1350 });
          tone(ac, { type: 'sine', freq: 785, freqEnd: 740, dur: 0.24, delay: 0.01, vol: v * 0.42 });
          break;
        case 'boss_stun':
          tone(ac, { type: 'sine', freq: 108, freqEnd: 46, dur: 0.26, attack: 0.004, vol: v * 0.85 });
          tone(ac, { type: 'sine', freq: 1840, freqEnd: 1720, dur: 0.34, delay: 0.03, attack: 0.02, vol: v * 0.22 });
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
          tone(ac, { type: 'sine', freq: 659.3, dur: 0.62, delay: 0.28, attack: 0.03, vol: v * 0.52 });
          break;
        case 'defeat_toll':
          tone(ac, { type: 'triangle', freq: 130.8, freqEnd: 123.5, dur: 0.72, attack: 0.012, vol: v * 0.72, filterFreq: 640 });
          tone(ac, { type: 'sine', freq: 196.0, freqEnd: 185.0, dur: 0.68, delay: 0.04, attack: 0.015, vol: v * 0.48 });
          break;
        default:
          break;
      }
    }

    function playCue(name, opts) {
      if (isCatchupRunning()) return false;
      var spec = CUE_SPECS[name];
      if (!spec) return false;
      var force = opts && opts.force === true;
      var st = getSfxState();
      if (!force && !st.on) return false;
      var volMul = Math.max(0, Math.min(1, (st.vol != null ? st.vol : 50) / 100));
      if (volMul <= 0) return false;

      var now = nowFn();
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

    function callIdleStopAll() {
      try {
        if (typeof deps.stopIdleBgm === 'function') { deps.stopIdleBgm(); return; }
        if (typeof _bgmStopAll === 'function') _bgmStopAll();
        else if (win && typeof win._bgmStopAll === 'function') win._bgmStopAll();
      } catch (e) {}
    }

    function callIdleTick() {
      try {
        if (typeof deps.tickIdleBgm === 'function') { deps.tickIdleBgm(); return; }
        if (typeof _bgmTick === 'function') _bgmTick();
        else if (win && typeof win._bgmTick === 'function') win._bgmTick();
      } catch (e) {}
    }

    function clearRpgFade() {
      if (rpgFadeTimer) {
        clearInterval(rpgFadeTimer);
        rpgFadeTimer = null;
      }
    }

    function stopRpgBgmAudio() {
      clearRpgFade();
      if (rpgAudioEl) {
        try {
          rpgAudioEl.pause();
          rpgAudioEl.currentTime = 0;
        } catch (e) {}
      }
      rpgCurTrack = null;
    }

    function enterRpgBgm(bossIdOrTrack) {
      rpgBgmLocked = true;
      if (bossIdOrTrack !== undefined) rpgLastBossOrTrack = bossIdOrTrack;
      callIdleStopAll();

      var b = getBgmState();
      var track = resolveTrackForBoss(rpgLastBossOrTrack);
      if (!b.on) {
        stopRpgBgmAudio();
        notifyChanged();
        return { locked: true, playing: false, track: track };
      }

      if (rpgCurTrack === track && rpgAudioEl && !rpgAudioEl.paused) {
        syncRpgBgmVolume();
        notifyChanged();
        return { locked: true, playing: true, track: track };
      }

      clearRpgFade();
      var AudioCls = deps.Audio || (typeof Audio === 'function' ? Audio : (win && win.Audio));
      if (!rpgAudioEl && typeof AudioCls === 'function') {
        rpgAudioEl = new AudioCls();
        rpgAudioEl.loop = true;
        rpgAudioEl.preload = 'auto';
      }
      if (!rpgAudioEl) {
        notifyChanged();
        return { locked: true, playing: false, track: track };
      }

      rpgCurTrack = track;
      var url = 'assets/bgm/' + track + '.mp3';
      try {
        if (!rpgAudioEl.src || String(rpgAudioEl.src).indexOf(url) === -1) {
          rpgAudioEl.src = url;
        }
        rpgAudioEl.currentTime = 0;
        rpgAudioEl.volume = 0;
        var p = rpgAudioEl.play();
        if (p && p.catch) p.catch(function () {});

        var step = 0;
        var total = 12;
        var tv = Math.max(0, Math.min(1, b.vol / 100));
        rpgFadeTimer = setInterval(function () {
          step++;
          var curB = getBgmState();
          if (!rpgAudioEl || !rpgBgmLocked || !curB.on) {
            clearRpgFade();
            return;
          }
          try {
            rpgAudioEl.volume = Math.max(0, Math.min(1, tv * (step / total)));
          } catch (e2) {}
          if (step >= total) clearRpgFade();
        }, 50);
      } catch (e) {}
      notifyChanged();
      return { locked: true, playing: true, track: track };
    }

    function exitRpgBgm() {
      stopRpgBgmAudio();
      rpgBgmLocked = false;
      rpgLastBossOrTrack = null;
      var b = getBgmState();
      if (b.on) {
        callIdleTick();
      }
      notifyChanged();
      return { locked: false };
    }

    function isRpgBgmLocked() {
      return rpgBgmLocked;
    }

    function setSfxEnabled(on) {
      var next = !!on;
      var st = getSfxState();
      try {
        if (typeof deps.setSfxOn === 'function') deps.setSfxOn(next);
        else if (win && typeof win.setSfxOn === 'function') win.setSfxOn(next);
        else {
          var g = getGlobalSfxCfg();
          if (g) g.on = next;
          writeStoredAudio('fb5_sfx', { on: next, vol: st.vol });
        }
      } catch (e) {}
      if (next) playCue('ui_click', { force: true });
      notifyChanged();
      return next;
    }

    function toggleSfx() {
      return setSfxEnabled(!getSfxState().on);
    }

    function setSfxVol(v) {
      var vol = Math.max(0, Math.min(100, Math.floor(Number(v) || 0)));
      var st = getSfxState();
      try {
        if (typeof deps.setSfxVol === 'function') deps.setSfxVol(vol);
        else if (win && typeof win.setSfxVol === 'function') win.setSfxVol(vol);
        else {
          var g = getGlobalSfxCfg();
          if (g) g.vol = vol;
          writeStoredAudio('fb5_sfx', { on: st.on, vol: vol });
        }
      } catch (e) {}
      notifyChanged();
      return vol;
    }

    function setBgmEnabled(on) {
      var next = !!on;
      var st = getBgmState();
      try {
        if (typeof deps.setBgmOn === 'function') deps.setBgmOn(next);
        else if (win && typeof win.setBgmOn === 'function') win.setBgmOn(next);
        else {
          var g = getGlobalBgmCfg();
          if (g) g.on = next;
          writeStoredAudio('fb5_bgm', { on: next, vol: st.vol });
        }
      } catch (e) {}

      if (rpgBgmLocked) {
        callIdleStopAll();
        if (next) enterRpgBgm(rpgLastBossOrTrack || 'town_talking');
        else stopRpgBgmAudio();
      } else if (!next) {
        callIdleStopAll();
      }
      notifyChanged();
      return next;
    }

    function toggleBgm() {
      return setBgmEnabled(!getBgmState().on);
    }

    function setBgmVol(v) {
      var vol = Math.max(0, Math.min(100, Math.floor(Number(v) || 0)));
      var st = getBgmState();
      try {
        if (typeof deps.setBgmVol === 'function') deps.setBgmVol(vol);
        else if (win && typeof win.setBgmVol === 'function') win.setBgmVol(vol);
        else {
          var g = getGlobalBgmCfg();
          if (g) g.vol = vol;
          writeStoredAudio('fb5_bgm', { on: st.on, vol: vol });
        }
      } catch (e) {}
      syncRpgBgmVolume();
      notifyChanged();
      return vol;
    }

    function playSfxSafe(key) {
      if (!getSfxState().on || isCatchupRunning()) return false;
      try {
        if (typeof playSfx === 'function') { playSfx(key); return true; }
        if (win && typeof win.playSfx === 'function') { win.playSfx(key); return true; }
      } catch (e) {}
      return false;
    }

    function playSpellSafe(spellName) {
      if (!getSfxState().on || isCatchupRunning()) return false;
      try {
        if (typeof playSpellCast === 'function') { playSpellCast(spellName); return true; }
        if (win && typeof win.playSpellCast === 'function') { win.playSpellCast(spellName); return true; }
      } catch (e) {}
      return playSfxSafe('magic');
    }

    function playMobHurtSafe(mobOrName) {
      if (!getSfxState().on || isCatchupRunning() || !mobOrName) return false;
      var mob = typeof mobOrName === 'string' ? { n: mobOrName } : mobOrName;
      try {
        if (typeof playMobHurt === 'function') { playMobHurt(mob); return true; }
        if (win && typeof win.playMobHurt === 'function') { win.playMobHurt(mob); return true; }
      } catch (e) {}
      return false;
    }

    function playMobAttackSafe(mobOrName) {
      if (!getSfxState().on || isCatchupRunning() || !mobOrName) return false;
      var mob = typeof mobOrName === 'string' ? { n: mobOrName } : mobOrName;
      try {
        if (typeof playMobAttack === 'function') { playMobAttack(mob); return true; }
        if (win && typeof win.playMobAttack === 'function') { win.playMobAttack(mob); return true; }
      } catch (e) {}
      return false;
    }

    function playMobKillSafe(mobOrName) {
      if (!getSfxState().on || isCatchupRunning()) return false;
      var mob = typeof mobOrName === 'string' ? { n: mobOrName } : (mobOrName || { n: '' });
      try {
        if (typeof playMobKill === 'function') { playMobKill(mob); return true; }
        if (win && typeof win.playMobKill === 'function') { win.playMobKill(mob); return true; }
      } catch (e) {}
      return playSfxSafe('kill');
    }

    return {
      BOSS_HALL_BGM_MAP: BOSS_HALL_BGM_MAP,
      CUE_NAMES: Object.keys(CUE_SPECS),
      resolveTrackForBoss: resolveTrackForBoss,
      getSfxState: getSfxState,
      getBgmState: getBgmState,
      getState: getState,
      isRpgBgmLocked: isRpgBgmLocked,
      enterRpgBgm: enterRpgBgm,
      exitRpgBgm: exitRpgBgm,
      setSfxEnabled: setSfxEnabled,
      setBgmEnabled: setBgmEnabled,
      setSfxVol: setSfxVol,
      setBgmVol: setBgmVol,
      toggleSfx: toggleSfx,
      toggleBgm: toggleBgm,
      playCue: playCue,
      playSfx: playSfxSafe,
      playSpell: playSpellSafe,
      playMobHurt: playMobHurtSafe,
      playMobAttack: playMobAttackSafe,
      playMobKill: playMobKillSafe,
      syncRpgBgmVolume: syncRpgBgmVolume,
      notifyChanged: notifyChanged,
      subscribe: subscribe,
    };
  }

  var singleton = createAudioEngine();
  singleton.createAudioEngine = createAudioEngine;
  return singleton;
});
