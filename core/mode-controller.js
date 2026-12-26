/**
 * core/mode-controller.js — 《放置天堂 HD-2D》v4.0 原生雙模式切換控制器
 *
 * - 取代零散心跳攔截與分散計時器／音景切換邏輯
 * - 統一編排 IDLE ↔ RPG 之：
 *   1. 單一寫入鎖與模式狀態機（整合 MOD_RUNTIME）
 *   2. 放置端計時器停啟（stopGameTimers / startGameTimers）與離線游標推進（__afk.stamp）
 *   3. 統一音景切換（L1_AUDIO.enterRpgBgm / exitRpgBgm）
 *   4. 共用底部雙龍 HUD 接管（L1_DOCK.setMode）與主舞台嵌入式顯示狀態（html.l1-mode-rpg）
 * - UMD 雙掛載（window.L1_MODE_CTRL ＋ module.exports），外層 try/catch 保護
 */
(function (root, factory) {
  try {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) {
      module.exports = api;
    }
    if (root && typeof window !== 'undefined') {
      root.L1_MODE_CTRL = api;
    }
  } catch (e) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[mode-controller] init error:', e);
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  var MODES = Object.freeze({
    IDLE: 'IDLE',
    RPG: 'RPG',
    TRANSITION: 'TRANSITION',
  });

  function createModeController(deps) {
    deps = deps || {};
    var doc = deps.document !== undefined ? deps.document : (typeof document !== 'undefined' ? document : null);
    var win = deps.window !== undefined ? deps.window : (typeof window !== 'undefined' ? window : root);
    var getRuntime = deps.getRuntime || function () { return deps.runtime !== undefined ? deps.runtime : (win && win.MOD_RUNTIME) || (root && root.MOD_RUNTIME) || null; };
    var getAudio = deps.getAudio || function () { return deps.audio !== undefined ? deps.audio : (win && win.L1_AUDIO) || (root && root.L1_AUDIO) || null; };
    var getDock = deps.getDock || function () { return deps.dock !== undefined ? deps.dock : (win && win.L1_DOCK) || (root && root.L1_DOCK) || null; };

    var isIdleRunningFn = deps.isIdleRunning || function () {
      try {
        if (typeof state !== 'undefined' && state) return !!state.running;
      } catch (e) {}
      return !!(win && win.state && win.state.running);
    };
    var stopTimersFn = deps.stopTimers || function () {
      try {
        if (typeof stopGameTimers === 'function') { stopGameTimers(); return true; }
        if (win && typeof win.stopGameTimers === 'function') { win.stopGameTimers(); return true; }
      } catch (e) {}
      return false;
    };
    var startTimersFn = deps.startTimers || function () {
      try {
        if (typeof startGameTimers === 'function') { startGameTimers(); return true; }
        if (win && typeof win.startGameTimers === 'function') { win.startGameTimers(); return true; }
      } catch (e) {}
      return false;
    };
    var stampOfflineFn = deps.stampOffline || function () {
      try {
        if (win && win.__afk && typeof win.__afk.stamp === 'function') { win.__afk.stamp(); return true; }
        if (root && root.__afk && typeof root.__afk.stamp === 'function') { root.__afk.stamp(); return true; }
      } catch (e) {}
      return false;
    };

    var ctrlState = {
      mode: MODES.IDLE,
      embedded: false,
      idleWasRunning: false,
      bossId: null,
      transitionCount: 0,
    };
    var listeners = new Set();

    function getSnapshot() {
      return {
        mode: ctrlState.mode,
        embedded: ctrlState.embedded,
        idleWasRunning: ctrlState.idleWasRunning,
        bossId: ctrlState.bossId,
        transitionCount: ctrlState.transitionCount,
      };
    }

    function emit(type, detail) {
      var evt = { type: type, detail: detail || {}, snapshot: getSnapshot() };
      listeners.forEach(function (fn) {
        try { fn(evt); } catch (e) {}
      });
    }

    function subscribe(fn) {
      if (typeof fn === 'function') listeners.add(fn);
      return function () { listeners.delete(fn); };
    }

    function setRootRpgClass(on) {
      if (!doc || !doc.documentElement || !doc.documentElement.classList) return;
      if (on) doc.documentElement.classList.add('l1-mode-rpg');
      else doc.documentElement.classList.remove('l1-mode-rpg');
    }

    function isEmbeddedClientReady() {
      if (!doc || !doc.documentElement || !doc.documentElement.classList) return false;
      if (!doc.documentElement.classList.contains('l1-v4-client')) return false;
      var gs = typeof doc.getElementById === 'function' ? doc.getElementById('game-screen') : null;
      if (!gs || (gs.classList && gs.classList.contains('hidden'))) return false;
      var vw = win && typeof win.innerWidth === 'number' ? win.innerWidth : 1280;
      return vw >= 769;
    }

    async function enterRpg(opts) {
      opts = opts || {};
      if (ctrlState.mode === MODES.TRANSITION) {
        return { ok: false, reason: 'transition_in_progress' };
      }
      if (ctrlState.mode === MODES.RPG) {
        var dockNow = getDock();
        var audioNow = getAudio();
        if (opts.embedded !== undefined) ctrlState.embedded = !!opts.embedded;
        if (opts.bossId !== undefined) ctrlState.bossId = opts.bossId;
        setRootRpgClass(ctrlState.embedded);
        if (ctrlState.embedded && dockNow && typeof dockNow.setMode === 'function' && opts.dockAdapter) {
          dockNow.setMode('rpg', opts.dockAdapter);
        }
        if (audioNow && typeof audioNow.enterRpgBgm === 'function') {
          audioNow.enterRpgBgm(opts.bossId || opts.track);
        }
        emit('rpg_updated', { bossId: ctrlState.bossId, embedded: ctrlState.embedded });
        return { ok: true, alreadyRpg: true };
      }

      ctrlState.mode = MODES.TRANSITION;
      var idleWasRunning = !!isIdleRunningFn();
      ctrlState.idleWasRunning = idleWasRunning;
      var runtime = getRuntime();
      var audio = getAudio();
      var dock = getDock();

      try {
        if (runtime) {
          var st = runtime.getStatus();
          var stale = typeof runtime.isStaleAfterReadOnly === 'function' && runtime.isStaleAfterReadOnly();
          if (!stale && !st.isWriter && typeof runtime.acquireWriterLock === 'function') {
            await runtime.acquireWriterLock();
          }
          // 曾唯讀的分頁記憶體可能比磁碟舊，搶得到鎖也不准進場結算
          var gate = typeof runtime.canWriteNow === 'function' ? runtime.canWriteNow() : null;
          if (gate && !gate.ok) {
            ctrlState.mode = MODES.IDLE;
            emit('enter_rpg_failed', { reason: gate.reason });
            return { ok: false, reason: gate.reason, message: gate.message };
          }
          var sw = await runtime.switchMode(runtime.MODES.RPG, {
            onExit: function () {
              stopTimersFn();
            },
            onRollback: function () {
              if (idleWasRunning) startTimersFn();
            },
          });
          if (sw && !sw.ok) {
            ctrlState.mode = MODES.IDLE;
            emit('enter_rpg_failed', { reason: sw.reason });
            return sw;
          }
        } else {
          stopTimersFn();
        }

        stampOfflineFn();
        ctrlState.mode = MODES.RPG;
        ctrlState.embedded = !!opts.embedded;
        ctrlState.bossId = opts.bossId || null;
        ctrlState.transitionCount += 1;

        setRootRpgClass(ctrlState.embedded);
        if (ctrlState.embedded && dock && typeof dock.setMode === 'function' && opts.dockAdapter) {
          dock.setMode('rpg', opts.dockAdapter);
        }
        if (audio && typeof audio.enterRpgBgm === 'function') {
          audio.enterRpgBgm(opts.bossId || opts.track);
        }

        emit('entered_rpg', getSnapshot());
        return { ok: true, mode: ctrlState.mode, embedded: ctrlState.embedded, idleWasRunning: idleWasRunning };
      } catch (err) {
        ctrlState.mode = MODES.IDLE;
        ctrlState.embedded = false;
        setRootRpgClass(false);
        if (dock && typeof dock.setMode === 'function') {
          try { dock.setMode('idle'); } catch (e1) {}
        }
        if (audio && typeof audio.exitRpgBgm === 'function') {
          try { audio.exitRpgBgm(); } catch (e2) {}
        }
        if (runtime) {
          try {
            await runtime.switchMode(runtime.MODES.IDLE, {
              onEnter: function () {
                if (idleWasRunning) startTimersFn();
              },
            });
          } catch (e3) {}
        } else if (idleWasRunning) {
          startTimersFn();
        }
        emit('enter_rpg_failed', { reason: String(err && err.message || err) });
        return { ok: false, reason: String(err && err.message || err) };
      }
    }

    async function exitRpg(opts) {
      opts = opts || {};
      var wasRunning = opts.idleWasRunning !== undefined ? !!opts.idleWasRunning : ctrlState.idleWasRunning;
      var runtime = getRuntime();
      var audio = getAudio();
      var dock = getDock();

      setRootRpgClass(false);
      if (dock && typeof dock.setMode === 'function') {
        try { dock.setMode('idle'); } catch (e1) {}
      }
      if (audio && typeof audio.exitRpgBgm === 'function') {
        try { audio.exitRpgBgm(); } catch (e2) {}
      }
      stampOfflineFn();

      ctrlState.mode = MODES.IDLE;
      ctrlState.embedded = false;
      ctrlState.bossId = null;
      ctrlState.transitionCount += 1;

      if (runtime) {
        try {
          var rtStatus = runtime.getStatus();
          if (rtStatus && rtStatus.mode !== runtime.MODES.IDLE) {
            await runtime.switchMode(runtime.MODES.IDLE, {
              onEnter: function () {
                if (wasRunning) startTimersFn();
              },
            });
          } else if (wasRunning) {
            startTimersFn();
          }
        } catch (e3) {
          if (wasRunning) startTimersFn();
        }
      } else if (wasRunning) {
        startTimersFn();
      }

      emit('exited_rpg', getSnapshot());
      return { ok: true, mode: ctrlState.mode };
    }

    function updateRpgContext(patch) {
      if (ctrlState.mode !== MODES.RPG || !patch) return;
      if (patch.bossId !== undefined) ctrlState.bossId = patch.bossId;
      var audio = getAudio();
      if (audio && typeof audio.enterRpgBgm === 'function' && (patch.bossId !== undefined || patch.track !== undefined)) {
        audio.enterRpgBgm(patch.bossId || patch.track);
      }
      emit('rpg_updated', getSnapshot());
    }

    return {
      MODES: MODES,
      isEmbeddedClientReady: isEmbeddedClientReady,
      enterRpg: enterRpg,
      exitRpg: exitRpg,
      updateRpgContext: updateRpgContext,
      getMode: function () { return ctrlState.mode; },
      isRpgActive: function () { return ctrlState.mode === MODES.RPG; },
      isEmbeddedActive: function () { return ctrlState.mode === MODES.RPG && ctrlState.embedded; },
      getSnapshot: getSnapshot,
      subscribe: subscribe,
    };
  }

  var singleton = createModeController();
  singleton.createModeController = createModeController;
  return singleton;
});
