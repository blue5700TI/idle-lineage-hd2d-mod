/* ============================================================================
 * core/survival-trial.js — 離線存活試算（掛機前先知道撐不撐得住）
 *
 * 作法：開一個隱藏 iframe 載入同一份遊戲，灌入目前存檔的「副本」，讓它用真正的離線引擎跑一遍，
 *   只把「撐了多久、有沒有陣亡」傳回來。不另寫估算公式 → 結果與實際離線走同一條路徑。
 *
 * 🚨 為什麼副本不可能寫回正式存檔：
 *   iframe 只給 sandbox="allow-scripts"（沒有 allow-same-origin）＝不透明來源，瀏覽器直接禁止它碰
 *   本站的 localStorage／IndexedDB。下方 bootChild() 再把 localStorage 換成記憶體版，遊戲才跑得起來。
 *   **絕不可替這個 iframe 加上 allow-same-origin。**
 *
 * 本檔必須是 index.html 第一支外部腳本：子頁要趕在任何遊戲腳本讀 localStorage 之前換掉它。
 * 存檔副本經 iframe.name 傳遞（子頁一開始就能同步讀到；postMessage 要等載入後才收得到，太晚）。
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window === 'undefined') return;
  if (window.parent !== window && String(window.name || '').indexOf(api.NAME_PREFIX) === 0) api.bootChild();
  else window.L1_SURVIVAL_TRIAL = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var NAME_PREFIX = 'L1_SURVIVAL_TRIAL:';
  var RESULT_PREFIX = 'afk_trial_';
  var TRIAL_HOURS = 8;
  var RESULT_TTL_MS = 24 * 3600 * 1000;
  var HIST_TTL_MS = 7 * 24 * 3600 * 1000;
  var TIMEOUT_MS = 180 * 1000;
  // 分頁互斥用的鍵：帶進副本會讓它以為「另一個分頁正在玩」而拒絕載入
  var SKIP_KEYS = { fb5_active_role_sessions_v1: 1, mod_private_write_epoch_v1: 1, mod_private_mode_meta_v1: 1 };

  // ── 純函式 ───────────────────────────────────────────────────────────────
  /** 整包複製（離線紀錄與分頁鎖除外），並把離線錨點撥到 hours 小時前 */
  function buildTrialKeys(storage, slot, hours, nowMs) {
    var out = {};
    for (var i = 0; i < storage.length; i++) {
      var k = storage.key(i);
      if (k == null || SKIP_KEYS[k] || k.indexOf('afk_hist_') === 0 || k.indexOf(RESULT_PREFIX) === 0) continue;
      out[k] = storage.getItem(k);
    }
    out['afk_ts_' + slot] = String(nowMs - hours * 3600000);
    return out;
  }

  function fmtSurvive(ms) {
    var s = Math.max(1, Math.round(ms / 1000));
    if (s < 60) return s + ' 秒';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' 分鐘';
    var h = Math.floor(m / 60);
    return h + ' 小時' + (m % 60 ? ' ' + (m % 60) + ' 分鐘' : '');
  }

  function describeResult(r, mapLabel) {
    if (!r) return '';
    if (!r.died) return mapLabel + '：試跑 ' + fmtSurvive(r.ms) + '沒有陣亡。';
    return mapLabel + '：約 ' + fmtSurvive(r.ms) + '就會陣亡。'
      + (r.pots === 0 ? '先補足藥水並開啟自動買水再掛。' : '換低一階的圖再掛。');
  }

  function readJson(storage, key) {
    try { return JSON.parse(storage.getItem(key) || 'null'); } catch (e) { return null; }
  }

  /**
   * 這個角色在這張圖是否已知撐不久：先看試算、再看上次真實離線。
   * 回傳 { ms, source:'trial'|'hist' }；不知道或撐得住 → null。
   */
  function knownDeath(storage, q) {
    if (!storage || typeof storage.getItem !== 'function' || !q || !q.mapId) return null;
    var now = q.nowMs || Date.now();
    var t = readJson(storage, RESULT_PREFIX + q.slot);
    var tOk = !!(t && t.map === q.mapId && t.cls === q.cls && t.lv === q.lv && now - t.ts < RESULT_TTL_MS);
    var hist = readJson(storage, 'afk_hist_' + q.slot);
    var h = Array.isArray(hist) ? hist[0] : null;
    var hOk = !!(h && h.died && q.mapLabel && h.map === q.mapLabel && Number(h.settledMs) > 0 && now - Number(h.loginTs) < HIST_TTL_MS);
    if (tOk && (!hOk || t.ts >= Number(h.loginTs))) return t.died ? { ms: t.ms, source: 'trial' } : null;
    return hOk ? { ms: Number(h.settledMs), source: 'hist' } : null;
  }

  // ── 子頁（隔離 iframe） ─────────────────────────────────────────────────────
  function makeMemStorage(seed) {
    var map = new Map(Object.entries(seed || {}));
    var methods = {
      getItem: function (k) { k = String(k); return map.has(k) ? map.get(k) : null; },
      setItem: function (k, v) { map.set(String(k), String(v)); },
      removeItem: function (k) { map.delete(String(k)); },
      clear: function () { map.clear(); },
      key: function (i) { var a = Array.from(map.keys()); return i < a.length ? a[i] : null; }
    };
    // Proxy：遊戲有幾處用 for…in／Object.keys 走訪 localStorage，必須只列出資料鍵
    return new Proxy({}, {
      get: function (_, k) {
        if (k === 'length') return map.size;
        if (Object.prototype.hasOwnProperty.call(methods, k)) return methods[k];
        return map.has(k) ? map.get(k) : undefined;
      },
      set: function (_, k, v) { map.set(String(k), String(v)); return true; },
      has: function (_, k) { return map.has(k); },
      deleteProperty: function (_, k) { map.delete(k); return true; },
      ownKeys: function () { return Array.from(map.keys()); },
      getOwnPropertyDescriptor: function (_, k) {
        return map.has(k) ? { value: map.get(k), writable: true, enumerable: true, configurable: true } : undefined;
      }
    });
  }

  function bootChild() {
    var job = JSON.parse(window.name.slice(NAME_PREFIX.length));
    window.name = '';
    var mem = makeMemStorage(job.keys);
    Object.defineProperty(window, 'localStorage', { value: mem, configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: makeMemStorage(), configurable: true });
    if (window.localStorage !== mem) { window.stop(); throw new Error('[survival-trial] 無法隔離 localStorage，停止試算'); }
    // 不透明來源下一碰 navigator.serviceWorker 就拋 SecurityError，會讓整支核心檔中斷
    try {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          controller: null, ready: new Promise(function () {}),
          addEventListener: function () {}, removeEventListener: function () {},
          register: function () { return Promise.reject(new Error('trial')); }
        }
      });
    } catch (e) {}

    var t0 = Date.now();
    function report(r) {
      r.type = 'l1-survival-trial'; r.token = job.token;
      window.parent.postMessage(r, '*');   // 不透明來源沒有可指定的 origin；內容只有時間與生死，不含存檔
    }
    function ready() {
      if (!window.__afk || typeof window.loadGame !== 'function') return false;
      var rt = window.MOD_RUNTIME;
      if (!rt || typeof rt.canWriteNow !== 'function') return true;
      var w = rt.canWriteNow();
      return !!(w && w.ok);
    }
    function waitFinish() {
      if (window.__afk.busy()) { setTimeout(waitFinish, 100); return; }
      var hist = readJson(mem, 'afk_hist_' + job.slot);
      var rec = Array.isArray(hist) ? hist[0] : null;
      if (!rec) { report({ ok: false, reason: 'not_settled' }); return; }
      var pots = 0;
      (player.inv || []).forEach(function (it) { if (it && /^potion_(heal|strong|ult)$/.test(it.id)) pots += Number(it.cnt) || 0; });
      report({ ok: true, died: !!rec.died, ms: Number(rec.settledMs) || 0, pots: pots });
    }
    function start() {
      if (!ready()) {
        if (Date.now() - t0 > 30000) report({ ok: false, reason: 'boot_timeout' });
        else setTimeout(start, 100);
        return;
      }
      try {
        currentSlot = job.slot;
        loadGame();
      } catch (e) {
        console.warn('[survival-trial] 載入失敗:', e);
        report({ ok: false, reason: 'load_failed' });
        return;
      }
      setTimeout(waitFinish, 300);
    }
    window.addEventListener('load', start);
  }

  // ── 父頁 ─────────────────────────────────────────────────────────────────
  var running = null;      // { slot, promise }
  var lastError = null;    // { slot, map, text }：只留在記憶體，換圖或換角就不再顯示

  function curMap() { return String((typeof mapState !== 'undefined' && mapState && mapState.current) || ''); }
  function fail(text) {
    lastError = { slot: Number(currentSlot), map: curMap(), text: text };
    return { ok: false, message: text };
  }

  function blockReason() {
    if (typeof player === 'undefined' || !player || !player.cls || typeof state === 'undefined' || !state.running) return '請先登入角色。';
    if (!window.__afk) return '離線掛機目前已關閉，請先到系統設定開啟。';
    if (window.__afk.busy()) return '離線結算進行中，請稍後再試。';
    if (window.L1_MODE_CTRL && window.L1_MODE_CTRL.isRpgActive()) return '請先返回放置模式再試算。';
    var sb = window.MOD_SANDBOX_RULES;
    if (sb && typeof sb.isActive === 'function' && sb.isActive()) return '沙盒模式中無法試算。';
    if (player.dead) return '角色已陣亡，請先復活。';
    var m = curMap();
    if (!m || m.indexOf('town_') === 0) return '請先到要掛機的地圖再試算。';
    return '';
  }

  function runInFrame(job) {
    return new Promise(function (resolve) {
      var fr = document.createElement('iframe');
      fr.setAttribute('sandbox', 'allow-scripts');   // 🚨 不可加 allow-same-origin（見檔頭）
      fr.setAttribute('aria-hidden', 'true');
      fr.tabIndex = -1;
      // 留在畫面內 2px：display:none 或移出畫面的跨來源 iframe 會被瀏覽器大幅降速
      fr.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;border:0;opacity:0.01;pointer-events:none;';
      fr.name = NAME_PREFIX + JSON.stringify(job);
      var timer = setTimeout(function () { finish({ ok: false, reason: 'timeout' }); }, TIMEOUT_MS);
      function onMsg(ev) {
        var d = ev.data;
        if (ev.source !== fr.contentWindow || !d || d.type !== 'l1-survival-trial' || d.token !== job.token) return;
        finish(d);
      }
      function finish(r) {
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        fr.remove();
        resolve(r);
      }
      window.addEventListener('message', onMsg);
      fr.src = 'index.html';
      document.body.appendChild(fr);
    });
  }

  /** 試算目前角色在目前地圖離線能撐多久；回傳 Promise<{ok, died, ms, message}> */
  function run() {
    if (running) return running.promise;
    var why = blockReason();
    if (why) return Promise.resolve(fail(why));
    var slot = Number(currentSlot), map = curMap(), cls = player.cls, lv = player.lv;
    lastError = null;
    // 先存檔：副本取自磁碟，沒存的話試算的是舊裝備與舊藥水
    if (saveGame() !== true) return Promise.resolve(fail('目前無法存檔，請稍後再試。'));
    var job = {
      token: Date.now().toString(36) + Math.random().toString(36).slice(2),
      slot: slot,
      keys: buildTrialKeys(localStorage, slot, TRIAL_HOURS, Date.now())
    };
    var promise = runInFrame(job).then(function (r) {
      running = null;
      if (!r.ok) {
        console.warn('[survival-trial] 試算未完成:', r.reason);
        return fail(r.reason === 'not_settled' ? '這張圖不支援離線掛機。' : '試算沒有完成，請再試一次。');
      }
      var rec = { v: 1, map: map, cls: cls, lv: lv, died: r.died, ms: r.ms, pots: r.pots, ts: Date.now() };
      try { localStorage.setItem(RESULT_PREFIX + slot, JSON.stringify(rec)); } catch (e) {}
      return { ok: true, died: r.died, ms: r.ms, message: describeResult(rec, window.__afk.mapName(map)) };
    });
    running = { slot: slot, promise: promise };
    return promise;
  }

  /** 給面板畫：目前角色的試算狀態；回傳 null＝這個環境不支援，面板不顯示按鈕 */
  function getView() {
    // file:// 直開時，瀏覽器不准隔離頁載入本機腳本。不可為此放寬 sandbox：file:// 的 localStorage 是共用的，副本會碰到正式存檔
    if (location.protocol === 'file:') return null;
    var slot = typeof currentSlot !== 'undefined' ? Number(currentSlot) : 0;
    if (running) return { running: true, text: '', isErr: false };
    if (lastError && lastError.slot === slot && lastError.map === curMap()) return { running: false, text: lastError.text, isErr: true };
    var r = readJson(localStorage, RESULT_PREFIX + slot);
    if (!r || typeof player === 'undefined' || !player || r.cls !== player.cls || r.lv !== player.lv
        || Date.now() - r.ts >= RESULT_TTL_MS || !window.__afk) return { running: false, text: '', isErr: false };
    return { running: false, text: describeResult(r, window.__afk.mapName(r.map)), isErr: !!r.died };
  }

  return {
    NAME_PREFIX: NAME_PREFIX,
    buildTrialKeys: buildTrialKeys,
    makeMemStorage: makeMemStorage,
    fmtSurvive: fmtSurvive,
    describeResult: describeResult,
    knownDeath: knownDeath,
    bootChild: bootChild,
    run: run,
    getView: getView
  };
});
