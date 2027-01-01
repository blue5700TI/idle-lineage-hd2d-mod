/**
 * core/items-economy.js — v4.0 原生經濟交易、強化防呆、批次衝裝與倉庫擴充引擎
 *
 * v4.0 M3.3 原生核心整併模組（UMD，瀏覽器端無條件雙寫 window.L1_ITEMS_ECONOMY）。
 * 整併清單（依嚴格執行順序，並完整保留各自 AFK_TOGGLES 獨立逃生門）：
 *   afk-autobuy.js, afk-junkmgr.js, afk-bmprice.js, afk-enhtarget.js, afk-attrbatch.js, afk-cursebatch.js, afk-sellguard.js, afk-anyclass.js, afk-locksafe.js, afk-buyercompat.js, afk-traditional.js, afk-warehouse.js, afk-whbatch.js
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.L1_ITEMS_ECONOMY = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var MODULES = ["autobuy","junkmgr","bmprice","enhtarget","attrbatch","cursebatch","sellguard","anyclass","locksafe","buyercompat","traditional","warehouse","whbatch"];

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    // ── [M3.3 整併區段：afk-autobuy.js] ─────────────────────────────────────
    try {
/*
 * afk-autobuy.js — 外掛自動購買:在「自動買銀箭」下方加一個「外掛」框,提供
 *   ② 自動購買魔法卷軸(魔法屏障) (原版只有自動「施放」、沒有自動「補貨」,卷軸用完屏障就斷)
 *
 * 設計:完全不改原作者程式碼。
 *   - UI:把一個自製框注入到原設定面板「自動買銀箭」那張卡片下方(找 #set-auto-buy-arrow 定位)。
 *   - 邏輯:包住全域 tick(),每隔幾 tick 檢查庫存,低於門檻就照原版商店價買一批補滿。
 *           「補庫存」而非攔截消耗點 → 遊戲原本的消耗邏輯(屏障施放)一直有貨可用。
 *   - 離線:js/offline.js(核心離線結算)是「迴圈呼叫真正的 tick()」,故本檔掛在 tick 上 →
 *           正常與離線共用同一套邏輯,自動一致,不必為離線另寫。離線(state.ff)時不寫日誌避免洗頻。
 *   - 設定持久化:原版存檔只記內建的 set-* 勾選;本檔兩個勾選「依存檔位(currentSlot)分開」存
 *     localStorage(afk_autobuy_<key>_<slot>),每個角色各自獨立。localStorage 是唯一真實來源、
 *     購買判斷直接讀它(不靠勾選框 DOM,避免離線結算在 loadGame 內就開跑 tick 時勾選框尚未同步的時序問題);
 *     勾選框只是 UI 鏡射:change 時寫回該 slot、進遊戲(loadGame/startGame)時依該 slot 還原。
 *
 * 優雅降級:缺核心全域(tick/player/shopPrice/gainItem)或找不到注入點 → console.warn 後安靜停用,不影響遊戲。
 * 純包 tick + 自注 DOM,無「必須命中的原作者 DOM 掛點」(設定面板找不到只是不注入 UI),故不列入 smoke-hooks。
 */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('autobuy')) return;   // 🎚️ 外掛開關:關掉就透明放行原版行為


  var SCROLL_ID = 'scroll_magicbarrier';  // 魔法卷軸(魔法屏障):商店單買,單價 = DB.items 的 p(1500)
  var SCROLL_MIN = 3;                      // 低於這個量就補
  var SCROLL_REFILL = 5;                   // 每次補到手 5 張

  var CHECK_EVERY = 10;                    // 每 10 tick(約 1 秒)檢查一次,夠用又省

  var LS_PREFIX = 'afk_autobuy_';          // 實際鍵為 afk_autobuy_<base>_<slot>(per 存檔位)

  // ----- 自我檢查:核心全域都在才啟用 -------------------------------------
  if (typeof window.tick !== 'function' ||
      typeof window.shopPrice !== 'function' ||
      typeof window.gainItem !== 'function') {
    console.warn('[AFK-autobuy] 缺少核心全域(tick/shopPrice/gainItem),外掛自動購買停用。');
    return;
  }

  // 依存檔位分開的設定鍵 / 讀寫(有選到存檔位即有效,不綁格數;currentSlot 由原作設成真實格號)
  function validSlot() { var n = +currentSlot; return Number.isInteger(n) && n >= 1; }
  function prefKey(base) { return LS_PREFIX + base + '_' + currentSlot; }
  // 🚀 偏好快取:prefOn 每次查 localStorage(同步 IO)很貴,tick 迴圈裡定期打。本外掛是唯一寫入者
  //   (prefSet 同步更新快取),快取鍵含存檔位,切角色自然分開。多分頁同開同角極端情境下另一頁改設定
  //   本頁要重整才吃到——可接受(原本 UI 勾選狀態也不跨頁同步)。
  var _prefCache = {};
  function prefOn(base) {
    if (!validSlot()) return false;
    var k = base + '_' + currentSlot;
    if (k in _prefCache) return _prefCache[k];
    var v; try { v = localStorage.getItem(prefKey(base)) === '1'; } catch (e) { v = false; }
    _prefCache[k] = v;
    return v;
  }
  function prefSet(base, on) { try { if (validSlot()) { localStorage.setItem(prefKey(base), on ? '1' : '0'); _prefCache[base + '_' + currentSlot] = !!on; } } catch (e) {} }

  function invCount(id) {
    var c = 0, inv = (typeof player !== 'undefined' && player && player.inv) ? player.inv : [];
    for (var i = 0; i < inv.length; i++) if (inv[i] && inv[i].id === id) c += (inv[i].cnt || 1);
    return c;
  }

  // 安靜時(離線結算 state.ff)不寫日誌,避免補跑數千 tick 洗頻
  function buyLog(msg) {
    try { if (typeof state !== 'undefined' && state && state.ff) return; if (typeof logSys === 'function') logSys(msg); } catch (e) {}
  }

  function autoBuyCheck() {
    if (typeof player === 'undefined' || !player) return;


    if (prefOn('magicbarrier') && invCount(SCROLL_ID) < SCROLL_MIN) {
      var def = (typeof DB !== 'undefined' && DB.items) ? DB.items[SCROLL_ID] : null;
      if (def) {
        var sCost = shopPrice(def.p) * SCROLL_REFILL;
        if (player.gold >= sCost) {
          player.gold -= sCost;
          gainItem(SCROLL_ID, SCROLL_REFILL, true, true);
          buyLog('自動花費 ' + sCost + ' 金幣補充了 ' + SCROLL_REFILL + ' 張魔法卷軸(魔法屏障)。');
        }
      }
    }
  }

  // ----- 包住 tick:正常與離線(離線=迴圈呼叫 tick)共用 --------------------
  // 🚀 快轉(state.ff)時降頻 ×10(每 100 拍=遊戲 10 秒檢查一次):卷軸消耗速度慢,10 秒內見底
  //   再補完全來得及;invCount 每次全背包掃兩趟,離線補跑 86 萬拍時降頻省下 90% 的掃描。
  var _tick = window.tick;
  window.tick = function () {
    var r = _tick.apply(this, arguments);
    try {
      var every = (state.ff ? CHECK_EVERY * 10 : CHECK_EVERY);
      if (typeof state !== 'undefined' && state && (state.ticks % every === 0)) autoBuyCheck();
    } catch (e) {}
    return r;
  };
  // ⚡ 供 js/offline.js(核心)的「混合快速結算」在不跑 tick 的快速段呼叫(肉/魔法卷軸見底時補貨,行為與線上一致)
  window.__afkAutobuyCheck = autoBuyCheck;

  // ----- 注入「外掛」框到設定面板「自動買銀箭」卡片下方 -------------------
  function injectUI() {
    if (document.getElementById('afk-autobuy-box')) return true;
    var anchor = document.getElementById('set-auto-buy-arrow');
    if (!anchor) return false;
    var card = anchor.closest('.bg-slate-800');
    if (!card || !card.parentNode) return false;

    var box = document.createElement('div');
    box.id = 'afk-autobuy-box';
    box.className = 'bg-slate-800 p-3 rounded-lg border border-amber-600';
    box.innerHTML =
      '<div class="text-sm text-amber-400 mb-2 border-b border-slate-700 pb-1 font-bold">🔌 外掛</div>' +
      '<div class="flex flex-col gap-2 text-sm">' +
        '<label class="cursor-pointer flex items-center gap-2"><input type="checkbox" id="set-auto-buy-magicbarrier" class="w-4 h-4"><span class="text-cyan-300">自動購買魔法卷軸(魔法屏障)（' + SCROLL_REFILL + '）</span></label>' +
      '</div>';
    card.parentNode.insertBefore(box, card.nextSibling);

    bindChange('set-auto-buy-magicbarrier', 'magicbarrier');
    restoreForSlot();   // 注入當下若已在遊戲中(熱重載/外掛後載)也立即還原該角色設定
    return true;
  }

  // 勾選框改動 → 寫回「目前存檔位」的設定(localStorage 是真實來源)
  function bindChange(id, base) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', function () { prefSet(base, el.checked); });
  }

  // 進到某角色時,把勾選框 UI 同步成該存檔位存的設定
  function restoreForSlot() {
    var s = document.getElementById('set-auto-buy-magicbarrier');
    if (s) s.checked = prefOn('magicbarrier');
  }

  // 載入存檔 / 新建角色後,currentSlot 已確定 → 還原該角色的勾選 UI
  ['loadGame', 'startGame'].forEach(function (fn) {
    if (typeof window[fn] === 'function') {
      var orig = window[fn];
      window[fn] = function () {
        var r = orig.apply(this, arguments);
        try { restoreForSlot(); } catch (e) {}
        return r;
      };
    }
  });

  function init() {
    if (!injectUI()) console.warn('[AFK-autobuy] 找不到設定面板的「自動買銀箭」(#set-auto-buy-arrow),UI 未注入(自動購買邏輯仍會運作)。');
    console.log('[AFK-autobuy] hooks OK — 外掛自動購買(魔法卷軸)已啟用(設定依存檔位分開)。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-autobuy.js]', e);
    }

    // ── [M3.3 整併區段：afk-junkmgr.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-junkmgr.js — 廢品標記管理（自動化分頁「🔌 外掛」列，木人場按鈕下方）
 *
 * 為什麼需要：玩家標一件廢品時，core 的 toggleJunk 會把該物品的完整簽章寫進 player.junkPrefs，
 *   之後**掉到同樣的東西就自動標成廢品**（js/08 gainItem）。這份名單是隱形的——遊戲內看不到、
 *   也刪不掉（只能等它再掉出來、手動取消那一件），誤標過一次就會一直被靜靜標記賣掉。
 *   本外掛就是那份名單的檢視／搜尋／刪除介面，外加一鍵全清。
 *
 * 清單＝player.junkPrefs，一列＝一種標記（itemSig 完整簽章：同 id 但強化值／祝福／遠古／屬性
 *   不同者各自一列）。刪除一列＝刪記憶＋把背包內同簽章的廢品標記一起取消，與 core toggleJunk
 *   的「取消標記」等價，含規則標記的豁免處理（_ruleJunk → _userKeep）。
 *
 * ⚠ 刻意不列「自動販賣規則標記的物品」（_ruleJunk，只寫 i.junk、不寫 junkPrefs）：那是規則的產物，
 *   在這裡刪掉下一輪又會被 applyAutoSellRules 重標，看起來像刪不掉；要停那些請改規則本身。
 *
 * 效能：標記可能上千筆 → 清單走虛擬捲動（只建視窗內約 20 列 DOM）、搜尋 debounce、
 *   名稱 HTML 依簽章快取（同一簽章只算一次 getItemFullName）。
 * 不跳動：刪除後不重設捲動位置——記住視窗頂端「存活下來的那一列」，重建後把它捲回原本的位置。
 * 橫幅：彈窗自己讓開非官方轉載橫幅（top/max-height 吃 --orig-bar-h，開啟當下先 AFK_BANNER.remeasure()）。
 *
 * 掛接：在 index.html 的 </body> 前 <script src="afk-junkmgr.js">。缺核心函式 → warn 後安靜停用。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('junkmgr')) return;

  var ROW_H = 46;      // 列高固定＝虛擬捲動的前提（名稱單行、超出以 … 收尾）
  var OVERSCAN = 6;    // 視窗上下各多畫幾列，快速滑動時不會露白
  var TYPE_ORDER = { wpn: 0, arm: 1, acc: 2 };

  var rows = [];       // 全部標記（已排序）：{ sig, html, plain, icon }
  var view = [];       // 目前搜尋條件下顯示的子集（rows 的參照）
  var sel = Object.create(null);   // 已勾選的簽章
  var nameCache = Object.create(null);   // sig → { html, plain, icon, order }（名稱不會變，跨重建共用）
  var lastStart = -1, lastEnd = -1, rafPend = false, searchTimer = 0, layer = null;

  // ⚠ DB 是 `const DB`(全域語彙環境),不是 window 屬性 → 只能用裸識別字判斷,不可寫 window.DB
  function ready() {
    return ['itemSig', 'getItemFullName', 'getIconUrl', 'renderTabs'].every(function (n) { return typeof window[n] === 'function'; })
      && typeof DB !== 'undefined' && !!DB.items;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function loaded() { try { return !!(player && player.cls); } catch (e) { return false; } }   // player 同 DB：`let player`，不是 window 屬性

  // ---- 簽章 → 假物件（讓 core 的 getItemFullName/getIconUrl 直接吃）-------
  //   itemSig 格式：id|en|bless(0/B/C)|anc(0/A/字串)|attr|seteff[|attrMagic[@星]]
  function sigToItem(sig) {
    var p = String(sig).split('|');
    var it = { id: p[0], en: Number(p[1]) || 0, cnt: 1 };
    if (p[2] === 'B') it.bless = true; else if (p[2] === 'C') it.bless = 'cursed';
    if (p[3] === 'A') it.anc = true; else if (p[3] && p[3] !== '0') it.anc = p[3];
    if (p[4]) it.attr = p[4];
    if (p[5]) it.seteff = p[5];
    if (p[6]) {
      var am = p[6].split('@');
      it.attrMagic = am[0];
      it.attrMagicStar = Number(am[1]) || 1;
    }
    return it;
  }

  function infoOf(sig) {
    var c = nameCache[sig];
    if (c) return c;
    var it = sigToItem(sig);
    var d = DB.items[it.id];
    var html, plain;
    try { html = getItemFullName(it); } catch (e) { html = ''; }
    if (!d || !html) {   // 上游移除過的舊物品：仍列出來讓玩家清得掉
      html = '<span class="m-junk-unknown">未知的物品（' + esc(it.id) + '）</span>';
      plain = '未知的物品 ' + it.id;
    } else {
      plain = html.replace(/<[^>]*>/g, '');
    }
    var icon = '';
    try { icon = d ? getIconUrl(d) : ''; } catch (e) {}
    c = nameCache[sig] = {
      html: html,
      plain: (plain + ' ' + it.id).toLowerCase(),
      icon: icon,
      order: [(d && TYPE_ORDER[d.type] != null) ? TYPE_ORDER[d.type] : 3, (d && d.n) || it.id, it.en]
    };
    return c;
  }

  // ---- 資料重建（O(標記數)）-----------------------------------------------
  function rebuild() {
    var prefs = (player.junkPrefs = player.junkPrefs || {});
    var seen = Object.create(null);
    rows = [];
    Object.keys(prefs).forEach(function (s) {
      if (!prefs[s] || seen[s]) return;
      seen[s] = 1;
      rows.push({ sig: s });
    });
    rows.forEach(function (r) {
      var c = infoOf(r.sig);
      r.html = c.html; r.plain = c.plain; r.icon = c.icon; r.order = c.order;
    });
    rows.sort(function (a, b) {
      if (a.order[0] !== b.order[0]) return a.order[0] - b.order[0];
      if (a.order[1] !== b.order[1]) return String(a.order[1]).localeCompare(String(b.order[1]), 'zh-Hant');
      return a.order[2] - b.order[2];
    });
    for (var k in sel) if (!seen[k]) delete sel[k];   // 已不存在的簽章不留在勾選集
    applyFilter();
  }

  function applyFilter() {
    var q = (document.getElementById('m-junk-search') || {}).value || '';
    q = q.trim().toLowerCase();
    view = q ? rows.filter(function (r) { return r.plain.indexOf(q) >= 0; }) : rows.slice();
  }

  // ---- 虛擬捲動 -----------------------------------------------------------
  function renderWindow(force) {
    var list = document.getElementById('m-junk-list');
    var vp = document.getElementById('m-junk-view');
    if (!list || !vp) return;
    var total = view.length;
    if (!total) {
      list.style.height = 'auto';
      list.innerHTML = '<div class="m-junk-empty">' + (rows.length ? '沒有符合搜尋的標記。' : '目前沒有任何廢品標記。') + '</div>';
      lastStart = lastEnd = -1;
      return;
    }
    list.style.height = (total * ROW_H) + 'px';
    var start = Math.max(0, Math.floor(vp.scrollTop / ROW_H) - OVERSCAN);
    var end = Math.min(total, Math.ceil((vp.scrollTop + vp.clientHeight) / ROW_H) + OVERSCAN);
    if (!force && start === lastStart && end === lastEnd) return;
    lastStart = start; lastEnd = end;
    var h = '';
    for (var i = start; i < end; i++) {
      var r = view[i];
      h += '<div class="m-junk-row' + (sel[r.sig] ? ' on' : '') + '" data-i="' + i + '" style="top:' + (i * ROW_H) + 'px">'
        + '<span class="m-junk-cb"></span>'
        + (r.icon ? '<img class="m-junk-ic" src="' + esc(r.icon) + '" onerror="this.style.visibility=\'hidden\'">' : '<span class="m-junk-ic"></span>')
        + '<span class="m-junk-nm">' + r.html + '</span>'
        + '</div>';
    }
    list.innerHTML = h;
  }

  function selCount() { var n = 0; for (var k in sel) n++; return n; }

  function refreshCounts() {
    var sub = document.getElementById('m-junk-sub');
    if (sub) sub.textContent = '共 ' + rows.length + ' 種標記' + (view.length !== rows.length ? '（顯示 ' + view.length + ' 種）' : '') + '・已選 ' + selCount() + ' 種';
    var del = document.getElementById('m-junk-del');
    if (del) { var n = selCount(); del.disabled = !n; del.textContent = n ? ('🗑️ 刪除選取（' + n + '）') : '🗑️ 刪除選取'; }
  }

  // ---- 刪除（記憶＋背包標記一起清）----------------------------------------
  //   與 core toggleJunk 的「取消標記」等價：規則標記的物品要記玩家意圖（_userKeep），
  //   否則 applyAutoSellRules 下一輪又把它標回廢品。
  function unmarkSigs(sigMap) {
    var prefs = (player.junkPrefs = player.junkPrefs || {});
    for (var k in sigMap) delete prefs[k];
    (player.inv || []).forEach(function (i) {
      if (!i.junk || !sigMap[itemSig(i)]) return;
      i.junk = false;
      if (i._ruleJunk) { i._userKeep = true; i._ruleJunk = false; delete i.junkSince; delete i._autoSellQty; }
    });
  }

  function commit(msg) {
    try { if (typeof saveGame === 'function' && loaded()) saveGame(); } catch (e) {}
    try { renderTabs(true); } catch (e) {}
    if (msg && typeof logSys === 'function') logSys('<span class="text-amber-300">' + msg + '</span>');
  }

  // 刪除後維持捲動位置：記住視窗頂端第一列「不會被刪掉」的簽章，重建後把它捲回同一個位置。
  function deleteSelected() {
    var n = selCount();
    if (!n) return;
    var vp = document.getElementById('m-junk-view');
    var top = vp ? vp.scrollTop : 0;
    var firstIdx = Math.floor(top / ROW_H), delta = top - firstIdx * ROW_H, anchor = null;
    for (var i = firstIdx; i < view.length; i++) { if (!sel[view[i].sig]) { anchor = view[i].sig; break; } }
    var doomed = sel;
    sel = Object.create(null);
    unmarkSigs(doomed);
    rebuild();
    if (vp) {
      var ni = -1;
      if (anchor) for (var j = 0; j < view.length; j++) if (view[j].sig === anchor) { ni = j; break; }
      var want = (ni >= 0) ? (ni * ROW_H + delta) : top;
      vp.scrollTop = Math.max(0, Math.min(want, Math.max(0, view.length * ROW_H - vp.clientHeight)));
    }
    renderWindow(true);
    refreshCounts();
    commit('已刪除 ' + n + ' 種廢品標記（含背包內同款物品的標記）。');
  }

  function clearAll() {
    if (!rows.length) { alert('目前沒有任何廢品標記。'); return; }
    var n = rows.length;
    AFK_UI.confirm({
      title: '清除全部廢品標記',
      message: '將取消全部 ' + n + ' 種廢品標記，以後掉到這些東西不會再自動標成廢品；背包裡同款的廢品標記也會一起取消。\n\n此動作無法復原，要繼續嗎？',
      okText: '全部清除', danger: true,
      onOk: function () {
        var all = Object.create(null);
        rows.forEach(function (r) { all[r.sig] = 1; });
        sel = Object.create(null);
        unmarkSigs(all);
        var vp = document.getElementById('m-junk-view');
        if (vp) vp.scrollTop = 0;
        rebuild();
        renderWindow(true);
        refreshCounts();
        commit('已清除全部 ' + n + ' 種廢品標記。');
      }
    });
  }

  // ---- 彈窗 ---------------------------------------------------------------
  function build() {
    var m = document.createElement('div');
    m.id = 'm-junk-modal';
    m.innerHTML =
      '<div class="m-junk-box">' +
        '<div class="m-junk-head">🗑️ 廢品標記管理<button id="m-junk-x" type="button">✕</button></div>' +
        '<div class="m-junk-tools">' +
          '<input id="m-junk-search" type="search" placeholder="搜尋名稱…" autocomplete="off">' +
          '<button id="m-junk-selall" class="m-junk-btn" type="button">全選</button>' +
          '<button id="m-junk-selnone" class="m-junk-btn" type="button">取消選取</button>' +
        '</div>' +
        '<div id="m-junk-sub" class="m-junk-sub"></div>' +
        '<div id="m-junk-view"><div id="m-junk-list"></div></div>' +
        '<div class="m-junk-foot">' +
          '<button id="m-junk-clearall" class="m-junk-btn m-junk-btn-red" type="button">🧹 清除全部標記</button>' +
          '<button id="m-junk-del" class="m-junk-btn m-junk-btn-red" type="button" disabled>🗑️ 刪除選取</button>' +
          '<button id="m-junk-close" class="m-junk-btn" type="button">關閉</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);

    m.addEventListener('click', function (e) { if (e.target === m) close(); });   // 點背景關閉
    document.getElementById('m-junk-x').addEventListener('click', close);
    document.getElementById('m-junk-close').addEventListener('click', close);
    document.getElementById('m-junk-del').addEventListener('click', deleteSelected);
    document.getElementById('m-junk-clearall').addEventListener('click', clearAll);

    document.getElementById('m-junk-selall').addEventListener('click', function () {
      view.forEach(function (r) { sel[r.sig] = 1; });
      renderWindow(true); refreshCounts();
    });
    document.getElementById('m-junk-selnone').addEventListener('click', function () {
      sel = Object.create(null);
      renderWindow(true); refreshCounts();
    });

    var s = document.getElementById('m-junk-search');
    s.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        var vp = document.getElementById('m-junk-view');
        if (vp) vp.scrollTop = 0;   // 換搜尋條件＝換一份清單，回到頂端（不是「刪除後跳動」那種非預期位移）
        applyFilter();
        renderWindow(true);
        refreshCounts();
      }, 150);
    });

    // 整列可點＝切換勾選（委派，不逐列掛 listener；只改自己那列的 class → 不重排、不跳動）
    var listEl = document.getElementById('m-junk-list');
    listEl.addEventListener('click', function (e) {
      var row = e.target.closest ? e.target.closest('.m-junk-row') : null;
      if (!row) return;
      var r = view[+row.dataset.i];
      if (!r) return;
      if (sel[r.sig]) { delete sel[r.sig]; row.classList.remove('on'); }
      else { sel[r.sig] = 1; row.classList.add('on'); }
      refreshCounts();
    });

    document.getElementById('m-junk-view').addEventListener('scroll', function () {
      if (rafPend) return;
      rafPend = true;
      requestAnimationFrame(function () { rafPend = false; renderWindow(false); });
    }, { passive: true });

    window.addEventListener('resize', function () { if (isOpen()) renderWindow(true); });
  }

  function isOpen() { var m = document.getElementById('m-junk-modal'); return !!m && m.style.display === 'flex'; }

  function open() {
    if (!loaded()) { alert('請先載入角色，再管理廢品標記。'); return; }
    if (!document.getElementById('m-junk-modal')) build();
    try { if (window.AFK_BANNER) AFK_BANNER.remeasure(); } catch (e) {}   // 開啟當下重量橫幅 → --orig-bar-h 一定是最新的
    sel = Object.create(null);
    var s = document.getElementById('m-junk-search'); if (s) s.value = '';
    var vp = document.getElementById('m-junk-view'); if (vp) vp.scrollTop = 0;
    rebuild();
    document.getElementById('m-junk-modal').style.display = 'flex';
    lastStart = lastEnd = -1;
    renderWindow(true);
    refreshCounts();
    layer = (window.AFK_UI && AFK_UI.openLayer) ? AFK_UI.openLayer(doClose) : null;   // 手機返回鍵 / ESC 可關
  }
  function close() { if (layer && window.AFK_UI) AFK_UI.closeLayer(layer); else doClose(); }
  function doClose() {
    layer = null;
    var m = document.getElementById('m-junk-modal');
    if (m) m.style.display = 'none';
  }

  // ---- 入口：自動化面板「🔌 外掛」列，木人場按鈕下方 ----------------------
  function injectAutoNav() {
    var panel = document.getElementById('tab-automation');
    if (!panel) return false;
    if (document.getElementById('m-afk-nav-junkmgr')) return true;
    var row = document.getElementById('m-afk-navrow');
    if (!row) {   // 木人場/查詢外掛都被關掉時這列還不存在 → 自己建（欄位與 afk-training 一致）
      row = document.createElement('div');
      row.id = 'm-afk-navrow';
      row.className = 'bg-slate-800 p-3 rounded-lg border border-slate-700';
      row.innerHTML = '<div class="text-sm text-amber-400 mb-2 border-b border-slate-700 pb-1 font-bold">🔌 外掛</div>' +
        '<div id="m-afk-navrow-btns" style="display:flex;gap:8px;flex-wrap:wrap;"></div>';
      panel.appendChild(row);
    }
    var b = document.createElement('button');
    b.id = 'm-afk-nav-junkmgr'; b.type = 'button';
    b.className = 'btn py-2 text-sm bg-slate-700 hover:bg-slate-600 border-slate-500';
    b.style.width = '100%';
    b.style.marginTop = '8px';
    b.textContent = '🗑️ 廢品標記管理';
    b.addEventListener('click', open);
    var train = document.getElementById('m-afk-nav-train');
    if (train) train.insertAdjacentElement('afterend', b);   // 指定排在木人場下方（不靠載入順序）
    else row.appendChild(b);
    return true;
  }

  function injectCss() {
    if (document.getElementById('m-junk-css')) return;
    var st = document.createElement('style');
    st.id = 'm-junk-css';
    st.textContent = [
      /* 讓開非官方轉載橫幅：整個 overlay 從橫幅底下開始，卡片高度也跟著扣掉 */
      /* z-index 9800：要壓過手機底部導覽列(9600)與浮動日誌(9500)，否則手機上彈窗下半截被它們蓋住；
         仍低於 AFK_UI 的 alert/confirm(10000/10001)，「清除全部」的確認框才會疊在本視窗之上 */
      '#m-junk-modal{position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:9800;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;padding:14px;}',
      '.m-junk-box{width:100%;max-width:560px;max-height:calc((100dvh - var(--orig-bar-h,0px)) * .9);display:flex;flex-direction:column;overflow:hidden;background:#0f172a;border:1px solid #475569;border-radius:12px;color:#e2e8f0;box-shadow:0 20px 60px rgba(0,0,0,.6);}',
      '.m-junk-head{flex:none;display:flex;align-items:center;justify-content:space-between;padding:12px 14px;font-size:16px;font-weight:bold;color:#fbbf24;border-bottom:1px solid #334155;}',
      '.m-junk-head button{background:none;border:none;color:#94a3b8;font-size:18px;cursor:pointer;padding:0 4px;}',
      '.m-junk-tools{flex:none;display:flex;gap:6px;padding:10px 14px 6px;}',
      '#m-junk-search{flex:1;min-width:0;background:#1e293b;border:1px solid #475569;border-radius:6px;color:#e2e8f0;padding:7px 9px;font-size:13px;outline:none;font-family:inherit;}',
      '#m-junk-search:focus{border-color:#d97706;}',
      '.m-junk-sub{flex:none;padding:4px 14px 8px;font-size:12px;color:#64748b;}',
      '#m-junk-view{flex:1;min-height:120px;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;border-top:1px solid #1e293b;border-bottom:1px solid #1e293b;background:#0b1220;}',
      '#m-junk-list{position:relative;width:100%;}',
      '.m-junk-row{position:absolute;left:0;right:0;height:' + ROW_H + 'px;display:flex;align-items:center;gap:8px;padding:0 12px;box-sizing:border-box;border-bottom:1px solid #1e293b;cursor:pointer;user-select:none;-webkit-user-select:none;}',
      '.m-junk-row:hover{background:#152034;}',
      '.m-junk-row.on{background:#3b2a08;}',
      '.m-junk-cb{flex:none;width:17px;height:17px;border:1px solid #64748b;border-radius:4px;background:#0f172a;position:relative;}',
      '.m-junk-row.on .m-junk-cb{background:#b45309;border-color:#d97706;}',
      '.m-junk-row.on .m-junk-cb::after{content:"✓";position:absolute;left:2px;top:-2px;font-size:14px;color:#fff;font-weight:bold;}',
      '.m-junk-ic{flex:none;width:24px;height:24px;object-fit:contain;}',
      '.m-junk-nm{flex:1;min-width:0;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.m-junk-unknown{color:#94a3b8;font-style:italic;}',
      '.m-junk-empty{padding:26px 14px;text-align:center;color:#64748b;font-size:13px;}',
      '.m-junk-foot{flex:none;display:flex;gap:8px;padding:10px 14px;}',
      '.m-junk-btn{flex:1;cursor:pointer;border-radius:6px;padding:8px 6px;font-size:13px;background:#334155;border:1px solid #475569;color:#e2e8f0;white-space:nowrap;font-family:inherit;}',
      '.m-junk-btn:hover{background:#475569;}',
      '.m-junk-tools .m-junk-btn{flex:none;padding:7px 10px;font-size:12px;}',
      '.m-junk-btn-red{background:#991b1b;border-color:#dc2626;}.m-junk-btn-red:hover{background:#dc2626;}',
      '.m-junk-btn:disabled{opacity:.45;cursor:default;background:#334155;}',
      '@media (max-width:640px){.m-junk-box{max-width:none;max-height:calc((100dvh - var(--orig-bar-h,0px)) * .94);}.m-junk-tools,.m-junk-foot{padding-left:10px;padding-right:10px;}.m-junk-btn{padding:9px 4px;}}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  function init() {
    if (!ready()) { console.warn('[AFK-junkmgr] 缺必要核心函式，停用'); return; }
    injectCss();
    console.log('[AFK-junkmgr] hooks OK');
    var tries = 0;
    (function tryInject() {
      if (injectAutoNav()) return;
      if (++tries < 40) setTimeout(tryInject, 500);
      else console.warn('[AFK-junkmgr] 找不到 tab-automation，入口未注入');
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-junkmgr.js]', e);
    }

    // ── [M3.3 整併區段：afk-bmprice.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-bmprice.js — 黑市收購價提示
 *
 * 潘朵拉黑市可以「掛收購單」：指定一件物品 + 出價，之後每次輪換（10 分鐘一格）系統會
 *   替那件物品擲一次行情價，行情價 ≤ 你的出價才命中、以「你的出價」上架。所以：
 *     ① 這件在黑市的成交價落在哪個區間（算得出來，不必試）——出滿上限就必定買到
 *     ② 你成交時付的就是自己出的那個價 —— 直接出上限等於自願買最貴
 *     ③ 行情是均勻分布 → 任何出價的「每次輪換命中率」與「平均要等多久」也都算得出來
 *   遊戲一個都沒告訴玩家，只能靠掛單試 → 這支把 ①③ 寫在收購欄下面，打字即時更新
 *   （② 不另外寫字：「成交價」這個說法本身就講完了）。
 *
 * 掛接：
 *   - 包 pandoraRenderMarket（面板重繪，含輪換就地重繪）→ 補提示列、綁輸入監聽
 *   - 包 pandoraChooseBuyItem（從建議清單點名字：程式塞 value 不會觸發 input 事件）
 *   - 名稱欄／價錢欄的 input 事件 → 即時重算
 *   另對外開 window.AFK_BM.itemInfo(id)，給小百科／掉落查詢的物品詳情標同一個數字。
 *
 * 🚨 絕不呼叫 pandoraBuyOrderPrice()：它內部走 lootRng，而 lootRng 每呼叫一次就把
 *   player.lootSeq 加一（committed RNG 的序號，進存檔且受簽章保護）。查個價就會讓玩家
 *   之後所有掉落／黑市結果整個位移。只用不擲骰的 pandoraBuyOrderPriceProfile 與
 *   pandoraCardPriceRange 拿區間，上限就是必定買到的出價。
 *
 * ⚠️ 同步上游時要看一眼：上面三支核心函式若改名，提示會安靜消失（smoke 有擋，見
 *   scripts/smoke-hooks.mjs 的 [AFK-bmprice]）。
 * ========================================================================== */
(function () {
  'use strict';

  var HINT_ID = 'afk-bm-hint';

  if (window.AFK_TOGGLES) AFK_TOGGLES.register({
    id: 'bmprice', name: '黑市收購價提示', group: '遊戲介面', def: true,
    desc: '潘朵拉收購欄顯示成交價區間與命中機率；小百科／掉落查詢的物品也標成交價'
  });

  function enabled() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('bmprice'); }

  // 每格輪換間隔幾分鐘。核心的 PANDORA_SLOT_TICKS 是頂層 const（拿不到），改從面板標題
  //   那句「每 10 分鐘輪換 1 件」抓數字，作者調整時自動跟上；抓不到才退回 10。
  //   ⚠️ 一定要在包裝 pandoraRenderMarket「之前」抓，否則讀到的是我們自己的 wrapper。
  var ROTATE_FROM_CORE = false;
  var ROTATE_MIN = (function () {
    try {
      var m = String(window.pandoraRenderMarket).match(/每\s*(\d+)\s*分鐘輪換/);
      if (m) { ROTATE_FROM_CORE = true; return Number(m[1]); }
    } catch (e) {}
    return 10;
  })();

  // ---- 行情價區間（純計算·不擲骰）------------------------------------------
  function rangeOf(id) {
    var d = (typeof DB !== 'undefined' && DB.items) ? DB.items[id] : null;
    if (!d) return null;
    if (typeof pandoraCardPriceRange === 'function') {
      var cr = pandoraCardPriceRange(d);
      if (cr) return { min: cr.min, max: cr.max, card: true };
    }
    if (typeof pandoraBuyOrderPriceProfile !== 'function') return null;
    var p = pandoraBuyOrderPriceProfile(id);
    return {
      min: Math.max(1, Math.round(p.base * p.minMult)),
      max: Math.max(1, Math.round(p.base * p.maxMult)),
      base: p.base, minMult: p.minMult, maxMult: p.maxMult
    };
  }

  // 出價 offer 時，「每一次輪換」的命中機率。卡片＝區間內均勻取整數；其餘＝倍率取整數後
  //   乘底價，逐一數（式子與核心 pandoraBuyOrderPrice 相同，不用近似公式；價格對倍率單調
  //   遞增，所以第一個超過就能停）。
  function hitChance(r, offer) {
    if (!r || !(offer > 0)) return 0;
    if (r.card) return Math.max(0, Math.min(1, (offer - r.min + 1) / (r.max - r.min + 1)));
    var n = 0;
    for (var m = r.minMult; m <= r.maxMult; m++) {
      if (Math.max(1, Math.round(r.base * m)) <= offer) n++;
      else break;
    }
    return n / (r.maxMult - r.minMult + 1);
  }

  // 名稱 → 可收購的物品 id。比對規則跟核心 pandoraSetBuyOrder 一致（完全吻合的名字裡挑
  //   第一個可收購的），算出來的數字才會跟按下「確認收購」後真正生效的那件一致。
  function resolveName(name) {
    name = String(name || '').trim();
    if (!name || typeof DB === 'undefined' || !DB.items) return null;
    var first = null;
    for (var id in DB.items) {
      var d = DB.items[id];
      if (!d || d.n !== name) continue;
      if (!first) first = d;
      if (typeof pandoraBuyOrderAllowed === 'function' && pandoraBuyOrderAllowed(id)) return { id: id, d: d, ok: true };
    }
    return first ? { ok: false, d: first } : null;
  }

  function fmtPct(p) {
    var v = p * 100;
    if (v > 0 && v < 0.1) return '不到 0.1%';
    return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + '%';
  }
  function fmtWait(p) {
    var mins = Math.round(ROTATE_MIN / p);
    if (mins >= 1440) return '約 ' + Math.round(mins / 1440) + ' 天';
    if (mins >= 60) return '約 ' + Math.round(mins / 60) + ' 小時';
    return '約 ' + mins + ' 分鐘';
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---- 收購欄下面那一行 -----------------------------------------------------
  function hintHTML() {
    var nameEl = document.getElementById('pandora-buy-name');
    if (!nameEl) return '';
    var hit = resolveName(nameEl.value);
    if (!hit) return '';   // 名字還沒打完整 → 不出字（每個按鍵都跳「查無此物品」只會閃）
    if (!hit.ok) {
      return hit.d.relic
        ? '<span class="afk-bm-no">遺物不能用金幣收購，要在下面的布告欄花龍鑽搜索</span>'
        : '<span class="afk-bm-no">這件不能指定收購</span>';
    }
    var r = rangeOf(hit.id);
    if (!r) return '';
    // 每一段各自 nowrap：手機一行放不下時整段換行，不會斷在「平均等 約 / 20 分鐘」中間
    var seg = function (html, cls) { return '<span class="afk-bm-seg' + (cls ? ' ' + cls : '') + '">' + html + '</span>'; };
    var out = seg('黑市成交價 <b>' + r.min.toLocaleString() + ' ~ ' + r.max.toLocaleString() + '</b> 金幣');

    var priceEl = document.getElementById('pandora-buy-price');
    var offer = Number(String((priceEl && priceEl.value) || '').replace(/[,\s，]/g, ''));
    if (!Number.isSafeInteger(offer) || offer <= 0) return out;

    var p = hitChance(r, offer);
    if (offer >= r.max) out += seg('下次輪換必定上架' + (offer > r.max ? '，多出的是白付的' : ''));
    else if (offer < r.min) out += seg('出價低於下限，永遠不會上架');
    else out += seg('你出的價 ' + fmtPct(p) + ' 命中，平均等 ' + fmtWait(p));

    var gold = (typeof player !== 'undefined' && player) ? (player.gold || 0) : 0;
    if (offer > gold) out += seg('金幣不夠，命中了也買不起', 'afk-bm-warn');
    return out;
  }

  function hintEl() {
    var priceEl = document.getElementById('pandora-buy-price');
    if (!priceEl) return null;
    var el = document.getElementById(HINT_ID);
    if (el && el.isConnected) return el;
    var bar = priceEl.closest('.pandora-buybar') || priceEl.parentElement;
    if (!bar) return null;
    el = document.createElement('div');
    el.id = HINT_ID;
    el.className = 'afk-bm-hint';
    bar.insertAdjacentElement('afterend', el);
    return el;
  }

  function update() {
    var el = document.getElementById(HINT_ID);
    if (!enabled()) { if (el) el.remove(); return; }   // 面板開著時關掉開關 → 下次重繪就收乾淨
    el = hintEl();
    if (!el) return;
    var html = hintHTML();
    el.innerHTML = html;
    el.style.display = html ? '' : 'none';
  }

  function closeSuggestions() {
    var box = document.getElementById('pandora-buy-suggestions');
    if (box && !box.classList.contains('hidden')) { box.innerHTML = ''; box.classList.add('hidden'); }
  }

  function bindInputs() {
    ['pandora-buy-name', 'pandora-buy-price'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && !el.__afkBm) { el.__afkBm = 1; el.addEventListener('input', update); }
    });
    // 游標進到價錢欄＝名字已經挑完了 → 收掉建議清單。
    //   ⚠️ 不能假設「玩家去點金額欄，下拉自然就被點掉了」——實測不會：上游收掉清單只有兩處
    //   （點建議項、名字砍到 <2 字），沒有任何 blur／點外面的收合。清單是絕對定位、正好浮在
    //   提示列上，不收的話玩家在決定要出多少的整段時間裡都看不到數字，正是最需要它的時候。
    var priceEl = document.getElementById('pandora-buy-price');
    if (priceEl && !priceEl.__afkBmFocus) {
      priceEl.__afkBmFocus = 1;
      priceEl.addEventListener('focus', function () { if (enabled()) closeSuggestions(); });
    }
  }

  // ---- 對外：小百科／掉落查詢的物品詳情用 -----------------------------------
  //   回 { min, max } ＝黑市成交價區間（出滿 max 必定上架，低於 min 永遠不會）；{ deny } ＝玩家
  //   會拿去試但不給收的（遺物、耳環、箭矢、寵物裝備…）；null ＝不必在詳情裡提（藥水、材料
  //   這些沒人會去掛收購單）。
  function itemInfo(id) {
    if (!enabled()) return null;
    var d = (typeof DB !== 'undefined' && DB.items) ? DB.items[id] : null;
    if (!d) return null;
    if (typeof pandoraBuyOrderAllowed === 'function' && pandoraBuyOrderAllowed(id)) {
      var r = rangeOf(id);
      return r ? { min: r.min, max: r.max } : null;
    }
    if (d.relic) return { deny: 'relic' };
    if (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc') return { deny: 'other' };
    return null;
  }
  // rotateFromCore：輪換間隔是不是真的從核心那句標題抓到的（false＝退回猜 10 分鐘，
  //   「平均等多久」會失準）。smoke 靠它抓「上游改了標題寫法」這種安靜失準。
  window.AFK_BM = {
    itemInfo: itemInfo, range: rangeOf, hitChance: hitChance, resolveName: resolveName,
    rotateMin: ROTATE_MIN, rotateFromCore: ROTATE_FROM_CORE
  };

  // ---- 包核心 --------------------------------------------------------------
  function wrap(name, after) {
    var orig = window[name];
    if (typeof orig !== 'function') return false;
    if (orig.__afkBm) return true;   // 冪等：重複載入不疊包
    var w = function () {
      var r = orig.apply(this, arguments);
      try { after(); } catch (e) {}
      return r;
    };
    w.__afkBm = 1;
    window[name] = w;
    return true;
  }

  var style = document.createElement('style');
  style.textContent =
    '.afk-bm-hint{font-size:12px;line-height:1.5;color:#94a3b8;margin:3px 0 0;padding:0 2px;}' +
    '.afk-bm-seg{white-space:nowrap;margin-right:1em;}' +
    '.afk-bm-hint b{color:#fde047;font-weight:700;}' +
    '.afk-bm-warn{color:#f87171;}' +
    '.afk-bm-no{color:#fca5a5;}';
  document.head.appendChild(style);

  var okPanel = wrap('pandoraRenderMarket', function () { bindInputs(); update(); })
    && wrap('pandoraChooseBuyItem', update);   // 點建議清單是程式塞 value，不會觸發 input
  if (!okPanel) console.warn('[AFK-bmprice] 找不到潘朵拉黑市面板函式，收購欄提示停用（小百科／掉落查詢的標價照常）。');
  if (typeof pandoraBuyOrderPriceProfile !== 'function' || typeof pandoraBuyOrderAllowed !== 'function') {
    console.warn('[AFK-bmprice] 找不到核心收購價函式，成交價全面停用（遊戲照常運作）。');
  }
  console.log('[AFK-bmprice] hooks OK');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-bmprice.js]', e);
    }

    // ── [M3.3 整併區段：afk-enhtarget.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-enhtarget.js — 快速強化目標值上限 +12 → +15
 *
 * 核心的「⚡ 快速強化」(背包武器/防具分頁的批次強化)目標下拉硬寫 +1~+12
 * (js/10 buildQuickEnhanceHeader),有玩家嫌太低。其實執行端(_quickEnhanceUnit)
 * 只鉗各裝備自己的強化上限(enhanceCap=淬鍊),+13~+15 本來就能單次強化衝到——
 * 純粹是下拉選單沒給選項。本外掛把選項補到 +15;超過個別裝備上限的目標,
 * 核心本來就會逐件夾到該裝備的上限,不會衝過頭。
 *
 * 作法:包 buildQuickEnhanceHeader,在回傳表頭裡的目標 select 補 +13~+15 選項
 * (玩家選過的目標 >12 時重繪也保得住選取狀態)。核心函式不在 → warn 後停用。
 *
 * 掛接:在 index.html 的 </body> 前 <script src="afk-enhtarget.js">。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'enhtarget', name: '快速強化可衝到 +15', group: '遊戲介面', def: true,
      desc: '「⚡ 快速強化」的目標可以選到 +15（原本只到 +12）'
    });
  }
  function on() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('enhtarget'); }

  var MAX_TARGET = 15;   // 上游下拉硬寫 12;執行端只鉗 enhanceCap(各裝備淬鍊上限),15 在單次強化本來就衝得到

  function init() {
    if (typeof window.buildQuickEnhanceHeader !== 'function' || typeof quickEnh === 'undefined') {
      console.warn('[AFK-enhtarget] 缺少核心函式/狀態(buildQuickEnhanceHeader/quickEnh),快速強化上限擴充停用。');
      return;
    }
    var orig = window.buildQuickEnhanceHeader;
    window.buildQuickEnhanceHeader = function (type) {
      var hdr = orig.apply(this, arguments);
      try {
        if (!on()) return hdr;
        var st = quickEnh[type];
        var sel = hdr && hdr.querySelector ? hdr.querySelector('select[id^="qe-target-"]') : null;
        if (!st || !st.active || !sel) return hdr;
        for (var t = 13; t <= MAX_TARGET; t++) {
          var op = document.createElement('option');
          op.value = t; op.textContent = '+' + t;
          if ((st.target || 0) === t) op.selected = true;
          sel.appendChild(op);
        }
      } catch (e) {}
      return hdr;
    };
    console.log('[AFK-enhtarget] hooks OK — 快速強化目標值可選到 +' + MAX_TARGET + '。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-enhtarget.js]', e);
    }

    // ── [M3.3 整併區段：afk-attrbatch.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-attrbatch.js — 象牙塔『碧恩』賦予屬性：一鍵衝到指定階段／星數
 *
 * 原版一次只能點一張（js/11 doBianAttr）：屬性提升 7%、第5階後附加/重抽魔法 1%，
 * 而且每點一張都跑 calcStats+updateUI+renderTabs+saveGame+重繪面板。要衝到
 * 第5階再上 ★3，手點的次數是天文數字。本外掛在碧恩面板下方加一塊批次區：
 * 選「部位／屬性／目標（第1~5階 或 ★1~★3）／最多消耗張數」→ 一次跑完。
 *
 * 🔑 作法：規則不重寫。把 doBianAttr 的副作用（logSys / calcStats / updateUI /
 *   renderTabs / saveGame / renderBianAttr）暫時換成空函式，在迴圈裡反覆呼叫
 *   核心函式，跑完再真的重算＋存檔＋重繪一次。7%、1%、掉星、第4/5階的 +10/+11
 *   門檻全部沿用核心那一份，上游改規則我們自動跟上。
 *
 * 停止條件：達成目標／張數用盡／卷軸用完／「這一輪卷軸沒被扣掉」。最後一項＝
 *   核心把這次操作擋下來了（+10/+11 門檻、遺物、武器本身已有觸發技能…），此時
 *   把核心自己吐的那句訊息當成停止原因顯示，不必在外掛重寫一份判斷條件。
 *
 * ⚠️ 衝星是硬衝：核心規則是「抽到不同技能就掉回 ★1」，批次不會因此停手（設計如此）。
 *
 * 掛接：在 index.html 的 </body> 前 <script src="afk-attrbatch.js">。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'attrbatch', name: '一鍵附魔（碧恩）', group: '遊戲玩法', def: true,
      desc: '象牙塔碧恩的「賦予屬性」可以選目標階段／星數，一次把卷軸燒到定位'
    });
  }
  function on() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('attrbatch'); }

  // 副作用暫時關掉的核心函式（跑批次時換成空函式，跑完還原並各呼叫一次）
  var MUTE = ['logSys', 'calcStats', 'updateUI', 'renderTabs', 'saveGame', 'renderBianAttr'];
  var ELE_NAMES = { fire: '🔥 火', water: '💧 水', wind: '🌪 風', earth: '⛰ 地' };   // 下拉用（emoji 是代理對，別用 slice 去掉圖示）
  var ELE_PLAIN = { fire: '火', water: '水', wind: '風', earth: '地' };
  var TARGETS = ['t1', 't2', 't3', 't4', 't5', 's1', 's2', 's3'];

  var S = { slot: 'wpn', ele: '', target: 't5' };   // 面板選取狀態（重繪要保得住）

  function tgtLabel(v) { return v.charAt(0) === 't' ? ('第' + v.slice(1) + '階') : ('★' + v.slice(1)); }
  function stars(n) { var s = ''; for (var i = 0; i < n; i++) s += '★'; return s; }
  function plain(html) { return String(html == null ? '' : html).replace(/<[^>]*>/g, '').trim(); }
  function scrollCnt(id) { var it = player.inv.find(function (i) { return i.id === id; }); return it ? (it.cnt || 0) : 0; }
  function skName(id) { return (DB.skills[id] && DB.skills[id].n) || id; }

  function slotList() {
    var out = [{ k: 'wpn', n: '武器' }];
    if (player && player.eq && player.eq.offwpn) out.push({ k: 'offwpn', n: '副手武器' });
    return out;
  }
  // 目前狀態的白話描述（屬性階段＋附加魔法星級）
  function attrText(it) {
    if (!it) return '（未裝備）';
    var a = getAttrAffix(it.attr), m = getAttrMagicProc(it);
    var s = a ? (a.n + ' 第' + a.tier + '階') : '無屬性';
    if (m) s += '　' + stars(m.star) + ' ' + skName(m.skId) + ' ' + m.rate + '%';
    return s;
  }
  // 是否已達目標（階段目標＝該屬性且階數夠；星數目標＝該屬性第5階且星數夠）
  function reached(it, ele, target) {
    var a = getAttrAffix(it.attr);
    if (!a || a.ele !== ele) return false;
    if (target.charAt(0) === 't') return a.tier >= Number(target.slice(1));
    if (a.tier < 5) return false;
    var m = getAttrMagicProc(it);
    return !!m && m.star >= Number(target.slice(1));
  }

  function blockHTML() {
    var slots = slotList();
    if (!slots.some(function (s) { return s.k === S.slot; })) S.slot = 'wpn';
    var it = player.eq[S.slot];
    var cur = it ? getAttrAffix(it.attr) : null;
    if (!S.ele || !ATTR_SCROLLS[S.ele]) S.ele = cur ? cur.ele : 'fire';

    var h = '<div class="mt-1 p-2 rounded border border-slate-600">'
      + '<div class="text-sky-300 font-bold text-xs mb-1">🔌 外掛一鍵附魔</div>';

    if (!it) return h + '<div class="text-xs text-slate-500">請先裝備武器。</div></div>';

    var cfg = ATTR_SCROLLS[S.ele], have = scrollCnt(cfg.id);
    h += '<div class="text-xs text-slate-400 mb-2">目前：<span class="text-slate-200">' + attrText(it) + '</span></div>';

    var slotSel = '';
    if (slots.length > 1) {
      slotSel = '<select onchange="AFK_ATTRBATCH.pick(\'slot\',this.value)" class="bg-slate-800 border border-slate-600 text-slate-200 text-xs font-bold rounded px-1 py-1">'
        + slots.map(function (s) { return '<option value="' + s.k + '"' + (s.k === S.slot ? ' selected' : '') + '>' + s.n + '</option>'; }).join('')
        + '</select>';
    }
    var eleSel = '<select onchange="AFK_ATTRBATCH.pick(\'ele\',this.value)" class="bg-slate-800 border border-slate-600 text-slate-200 text-xs font-bold rounded px-1 py-1">'
      + Object.keys(ATTR_SCROLLS).map(function (e) { return '<option value="' + e + '"' + (e === S.ele ? ' selected' : '') + '>' + ELE_NAMES[e] + '</option>'; }).join('')
      + '</select>';
    var tgtSel = '<select onchange="AFK_ATTRBATCH.pick(\'target\',this.value)" class="bg-slate-800 border border-slate-600 text-slate-200 text-xs font-bold rounded px-1 py-1">'
      + TARGETS.map(function (t) { return '<option value="' + t + '"' + (t === S.target ? ' selected' : '') + '>' + tgtLabel(t) + '</option>'; }).join('')
      + '</select>';

    h += '<div class="flex items-center gap-1 flex-wrap text-xs text-slate-400 mb-1">'
      + (slotSel ? '部位 ' + slotSel + '　' : '') + '屬性 ' + eleSel + '　目標 ' + tgtSel + '</div>'
      + '<div class="flex items-center gap-2 flex-wrap text-xs text-slate-400">最多消耗'
      + '<input id="afk-ab-qty" type="number" min="1" max="' + have + '" value="' + have + '" onclick="event.stopPropagation()"'
      + ' class="w-20 bg-slate-900 border border-slate-600 text-white text-center rounded py-1">張'
      + '<button class="btn px-2 py-1 text-xs font-bold bg-slate-700 border-slate-500" onclick="document.getElementById(\'afk-ab-qty\').value=' + have + '">全部</button>'
      + '<span class="' + (have > 0 ? 'text-slate-400' : 'text-red-400') + '">持有 ' + have + ' 張</span>'
      + '<button class="btn bg-emerald-800 hover:bg-emerald-700 py-1 px-4 font-bold text-sm ml-auto"'
      + (have > 0 ? ' onclick="AFK_ATTRBATCH.run()"' : ' disabled') + '>一鍵附魔</button>'
      + '</div>';

    if (reached(it, S.ele, S.target)) h += '<div class="text-xs text-emerald-300 mt-1">已達成此目標。</div>';
    else if (cur && cur.ele !== S.ele) h += '<div class="text-xs text-red-300 mt-1">⚠ 與目前屬性不同：一旦成功會變成 ' + ELE_PLAIN[S.ele] + ' 第1階，原本的 ' + cur.n + ' 與附加魔法會消失。</div>';
    return h + '</div>';
  }

  function repaint() {
    var el = document.getElementById('interaction-content');
    if (el && typeof renderBianAttr === 'function') renderBianAttr(el);
  }

  // 批次本體：反覆呼叫核心 doBianAttr，副作用先靜音，跑完統一收尾
  function doRun(slotKey, ele, target, limit) {
    var cfg = ATTR_SCROLLS[ele];
    var it0 = player.eq[slotKey];
    var before = attrText(it0);
    var used = 0, attrWin = 0, magicWin = 0, stop = '';
    var msgs = [];
    var saved = {};

    MUTE.forEach(function (k) { saved[k] = window[k]; });
    window.logSys = function (m) { msgs.push(m); };
    window.calcStats = window.updateUI = window.renderTabs = window.saveGame = window.renderBianAttr = function () {};
    try {
      while (used < limit) {
        var it = player.eq[slotKey];
        if (!it) { stop = '武器已不在該欄位。'; break; }
        if (reached(it, ele, target)) break;
        var c0 = scrollCnt(cfg.id);
        if (c0 <= 0) { stop = '卷軸用完了。'; break; }
        var a0 = getAttrAffix(it.attr), m0 = getAttrMagicProc(it);
        msgs.length = 0;
        doBianAttr(slotKey, ele);
        var c1 = scrollCnt(cfg.id);
        if (c1 >= c0) { stop = plain(msgs[msgs.length - 1]) || '被擋下了。'; break; }   // 沒扣卷軸＝核心把這次擋下
        used += c0 - c1;
        var a1 = getAttrAffix(it.attr), m1 = getAttrMagicProc(it);
        if ((a1 ? a1.ele + a1.tier : '') !== (a0 ? a0.ele + a0.tier : '')) attrWin++;
        if ((m1 ? m1.skId + m1.star : '') !== (m0 ? m0.skId + m0.star : '')) magicWin++;
      }
    } finally {
      MUTE.forEach(function (k) { window[k] = saved[k]; });
    }

    calcStats(); updateUI(); renderTabs(true); saveGame();
    var itN = player.eq[slotKey];
    var parts = [];
    if (attrWin) parts.push('屬性成功 ' + attrWin + ' 次');
    if (magicWin) parts.push('魔法成功 ' + magicWin + ' 次');
    logSys('<span class="c-legend font-bold">🔌 一鍵附魔（目標 ' + tgtLabel(target) + '）：</span>消耗 ' + used + ' 張 '
      + cfg.n + '，<span class="text-slate-400">' + before + '</span> ⇒ <span class="text-amber-200">' + attrText(itN) + '</span>'
      + (parts.length ? '（' + parts.join('、') + '）' : '') + '。'
      + (stop ? '<span class="text-amber-300"> 中止：' + stop + '</span>' : ''));
    repaint();
  }

  window.AFK_ATTRBATCH = {
    pick: function (k, v) { S[k] = v; repaint(); },
    run: function () {
      if (!on()) return;
      var slotKey = S.slot, ele = S.ele, target = S.target;
      var it = player.eq[slotKey];
      if (!it) { logSys('<span class="text-red-400">該欄位沒有裝備武器。</span>'); return; }
      if (reached(it, ele, target)) { logSys('<span class="text-amber-300">已達成 ' + tgtLabel(target) + '，不需要再燒卷軸。</span>'); return; }
      var cfg = ATTR_SCROLLS[ele], have = scrollCnt(cfg.id);
      if (have < 1) { logSys('<span class="text-red-400">缺少 ' + cfg.n + '。</span>'); return; }
      var el = document.getElementById('afk-ab-qty');
      var qty = el ? parseInt(el.value, 10) : have;
      if (!qty || qty < 1) qty = have;
      var limit = Math.min(qty, have);

      var cur = getAttrAffix(it.attr);
      var msg = '對 ' + plain(getItemFullName(it)) + ' 使用 ' + cfg.n + '，衝到「' + tgtLabel(target) + '」。\n'   // AFK_UI.confirm 會做 HTML 逃脫，名稱要先去標籤
        + '本次最多消耗 ' + limit + ' 張（持有 ' + have + ' 張）。\n目前：' + attrText(it);
      if (cur && cur.ele !== ele) msg += '\n⚠ 屬性不同：一旦成功會變成 ' + ELE_PLAIN[ele] + ' 第1階，原本的 ' + cur.n + ' 與附加魔法會消失。';
      if (target.charAt(0) === 's') msg += '\n⚠ 衝星會硬衝：抽到不同技能會掉回 ★1，批次不會因此停手。';

      var go = function () { doRun(slotKey, ele, target, limit); };
      if (window.AFK_UI && AFK_UI.confirm) AFK_UI.confirm({ title: '一鍵附魔', message: msg, okText: '開始', danger: true, onOk: go });
      else if (confirm(msg)) go();
    }
  };

  function init() {
    var missing = ['renderBianAttr', 'doBianAttr', 'getAttrAffix', 'getAttrMagicProc', 'getItemFullName', 'logSys', 'saveGame', 'calcStats', 'updateUI', 'renderTabs']
      .filter(function (n) { return typeof window[n] !== 'function'; });
    if (missing.length || typeof ATTR_SCROLLS === 'undefined') {
      console.warn('[AFK-attrbatch] 缺少核心函式/資料（' + (missing.join(',') || 'ATTR_SCROLLS') + '），一鍵附魔停用。');
      return;
    }
    var orig = window.renderBianAttr;
    window.renderBianAttr = function (el) {
      var r = orig.apply(this, arguments);
      try {
        if (on() && el && player && player.eq) {
          var host = el.firstElementChild || el;   // 原版整塊包在一個 flex-col 容器裡，塞進去才對齊
          host.insertAdjacentHTML('beforeend', blockHTML());
        }
      } catch (e) {}
      return r;
    };
    console.log('[AFK-attrbatch] hooks OK — 碧恩一鍵附魔就緒。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-attrbatch.js]', e);
    }

    // ── [M3.3 整併區段：afk-cursebatch.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-cursebatch.js — 詛咒卷軸（紅武／紅防）一鍵弱化 ＋ 補回滿強化裝備的入口
 *
 * 解兩件事：
 *  1)「一張一張點」：核心 executeCurseDeEnhance（js/10）一次降 1 階、100% 成功、
 *     最低 -1，而且每點一張都跑 calcStats+renderTabs+saveGame+closeModal。
 *     本外掛給一個「目標強化值」下拉，一次降到定位。
 *  2)「點滿的不能用」：物品視窗那顆「強化」鈕的顯示條件含 !isMaxEnhanced(item)
 *     （js/10 openModal），裝備一到強化上限整顆鈕就消失——而詛咒卷軸的入口在那顆
 *     鈕底下，於是 +15 的裝備完全沒地方用詛咒卷軸。本外掛把弱化入口直接掛在物品
 *     視窗上，不看 isMaxEnhanced，滿強化也點得到。
 *
 * 🔑 作法：規則不重寫。把 executeCurseDeEnhance 的副作用（logSys / calcStats /
 *   renderTabs / saveGame / closeModal）暫時換成空函式，在迴圈裡反覆呼叫核心函式。
 *   -1 下限、卷軸扣除都沿用核心那一份；「這一輪卷軸沒被扣掉」＝核心擋下了，
 *   把它自己吐的訊息當停止原因。
 *
 * ⚠️ 背包裡數量>1 的裝備要「先自己拆一件出來」再進迴圈：核心每次呼叫都會拆一件，
 *   若一直拿原始 uid 重複呼叫，會變成拆出 N 件各 -1，而不是一件 -N。
 *
 * 掛接：在 index.html 的 </body> 前 <script src="afk-cursebatch.js">。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'cursebatch', name: '一鍵弱化（詛咒卷軸）', group: '遊戲玩法', def: true,
      desc: '詛咒卷軸可一次降到指定強化值；已強化到上限的裝備也點得到'
    });
  }
  function on() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('cursebatch'); }

  var MUTE = ['logSys', 'calcStats', 'renderTabs', 'saveGame', 'closeModal'];
  var MIN_EN = -1;   // 核心 executeCurseDeEnhance 的下限（沿用；此處只用於畫下拉選項）

  function plain(html) { return String(html == null ? '' : html).replace(/<[^>]*>/g, '').trim(); }
  function scrollIdOf(d) { return d.type === 'wpn' ? 'scroll_weapon_c' : (d.type === 'arm' ? 'scroll_armor_c' : ''); }
  function scrollCnt(id) { var it = player.inv.find(function (i) { return i.id === id; }); return it ? (it.cnt || 0) : 0; }
  function findItem(uid, isEq) {
    return isEq ? Object.values(player.eq).find(function (e) { return e && e.uid === uid; })
                : player.inv.find(function (i) { return i.uid === uid; });
  }
  // 這件裝備可不可以用詛咒卷軸（箭矢／無法強化／遺物排除；已在 -1 就沒得降）
  function eligible(item, d) {
    if (!d || !item) return false;
    if (d.type !== 'wpn' && d.type !== 'arm') return false;
    if (d.isArrow || d.noEnhance || isRelic(d)) return false;
    return (Number(item.en) || 0) > MIN_EN;
  }

  function panelHTML(item, d, goal) {
    var en = Number(item.en) || 0;
    var sid = scrollIdOf(d), have = scrollCnt(sid), need = en - goal;
    var opts = '';
    for (var t = en - 1; t >= MIN_EN; t--) opts += '<option value="' + t + '"' + (t === goal ? ' selected' : '') + '>' + t + '</option>';
    var enough = have >= need;
    var stopAt = enough ? goal : en - have;
    return '<select id="afk-cb-goal" onchange="AFK_CURSEBATCH.reopen(Number(this.value))"'
      + ' class="col-span-2 w-full bg-slate-800 border border-slate-600 text-slate-200 font-bold rounded px-2 py-2 mb-1">' + opts + '</select>'
      + '<div class="col-span-2 text-sm ' + (enough ? 'text-slate-400' : 'text-red-300') + ' mb-1">需要 ' + need + ' 張 · 持有 ' + have + ' 張'
      + (enough ? '' : ' → 卷軸不足，會停在 ' + stopAt) + '</div>'
      + '<button class="col-span-2 w-full btn border-red-800 bg-red-950 hover:bg-red-900 py-3 text-base font-bold c-cursed shadow"'
      + (have > 0 ? ' onclick="AFK_CURSEBATCH.run()"' : ' disabled') + '>'
      + (have > 0 ? '一鍵降到 ' + stopAt + '（消耗 ' + Math.min(need, have) + ' 張）' : '沒有詛咒卷軸') + '</button>';
  }

  var CUR = null;   // 目前面板鎖定的 {uid,isEq,goal}

  // 批次本體：反覆呼叫核心 executeCurseDeEnhance，副作用先靜音，跑完統一收尾
  function doRun(startUid, isEq, goal) {
    var item = findItem(startUid, isEq);
    if (!item) return;
    var d = DB.items[item.id], sid = scrollIdOf(d);
    var fn0 = getItemFullName(item);

    // 背包堆疊：自己先拆一件出來（核心每次呼叫都會拆，重複呼叫原始 uid 會拆出 N 件各 -1）
    if (!isEq && (item.cnt || 1) > 1) {
      item.cnt -= 1;
      var single = Object.assign({}, item, { cnt: 1, uid: uid() });
      player.inv.push(single);
      item = single;
    }
    var tid = item.uid, used = 0, stop = '', msgs = [];
    var saved = {};
    MUTE.forEach(function (k) { saved[k] = window[k]; });
    window.logSys = function (m) { msgs.push(m); };
    window.calcStats = window.renderTabs = window.saveGame = window.closeModal = function () {};
    try {
      while (true) {
        var t = findItem(tid, isEq);
        if (!t || (Number(t.en) || 0) <= goal) break;
        var c0 = scrollCnt(sid);
        if (c0 <= 0) { stop = '詛咒卷軸用完了。'; break; }
        msgs.length = 0;
        executeCurseDeEnhance(tid, isEq, sid);
        var c1 = scrollCnt(sid);
        if (c1 >= c0) { stop = plain(msgs[msgs.length - 1]) || '被擋下了。'; break; }
        used += c0 - c1;
      }
    } finally {
      MUTE.forEach(function (k) { window[k] = saved[k]; });
    }

    calcStats(); renderTabs(true); saveGame();
    var itN = findItem(tid, isEq);
    var enN = itN ? (Number(itN.en) || 0) : goal;
    logSys('<span class="c-legend font-bold">🔌 一鍵弱化：</span>消耗 ' + used + ' 張 <span class="c-cursed">'
      + DB.items[sid].n + '</span>，' + fn0 + ' ⇒ <span class="text-red-300 font-bold">' + (enN < 0 ? enN : '+' + enN) + ' ' + d.n + '</span>。'
      + (stop ? '<span class="text-amber-300"> 中止：' + stop + '</span>' : ''));

    if (itN && typeof openModal === 'function') {
      var slot = isEq ? Object.keys(player.eq).find(function (k) { return player.eq[k] === itN; }) : undefined;
      openModal(itN, isEq, slot);
    } else if (typeof closeModal === 'function') closeModal();
  }

  window.AFK_CURSEBATCH = {
    // 把物品視窗換成弱化面板（沿用原版「強化 → 選卷軸」那種換頁式）
    open: function (uid, isEq, goal) {
      if (!on()) return;
      var item = findItem(uid, isEq);
      if (!item) return;
      var d = DB.items[item.id];
      if (!eligible(item, d)) return;
      var en = Number(item.en) || 0;
      if (goal == null || goal >= en || goal < MIN_EN) goal = MIN_EN;
      CUR = { uid: uid, isEq: isEq, goal: goal };

      var nm = document.getElementById('modal-item-name');
      nm.innerHTML = '弱化 ' + getItemFullName(item);
      nm.className = 'text-xl font-bold mb-3 border-b border-slate-600 pb-3 c-cursed';
      document.getElementById('modal-item-desc').innerHTML =
        '使用「' + DB.items[scrollIdOf(d)].n + '」降低強化值：<b>100% 成功、不會爆裝</b>，最低到 ' + MIN_EN + '。<br>目標強化值：';
      document.getElementById('modal-actions').innerHTML = panelHTML(item, d, goal)
        + '<button class="col-span-2 w-full btn py-3 bg-slate-700 text-lg font-bold mt-2" onclick="returnToItemModal(\'' + uid + '\', ' + isEq + ')">返回</button>';
    },
    reopen: function (goal) { if (CUR) window.AFK_CURSEBATCH.open(CUR.uid, CUR.isEq, goal); },
    run: function () {
      if (!on() || !CUR) return;
      var item = findItem(CUR.uid, CUR.isEq);
      if (!item) return;
      var d = DB.items[item.id], sid = scrollIdOf(d);
      var el = document.getElementById('afk-cb-goal');
      var goal = el ? Number(el.value) : CUR.goal;
      var en = Number(item.en) || 0, have = scrollCnt(sid);
      if (have < 1) { logSys('<span class="text-red-400">缺少 ' + DB.items[sid].n + '。</span>'); return; }
      var willUse = Math.min(en - goal, have), stopAt = en - willUse;
      var msg = '對 ' + plain(getItemFullName(item)) + ' 使用 ' + DB.items[sid].n + '。\n'   // AFK_UI.confirm 會做 HTML 逃脫，名稱要先去標籤
        + '消耗 ' + willUse + ' 張（持有 ' + have + ' 張），強化值 ' + (en < 0 ? en : '+' + en) + ' ⇒ ' + stopAt + '。\n弱化不可逆，卷軸不會退還。';
      var go = function () { doRun(CUR.uid, CUR.isEq, goal); };
      if (window.AFK_UI && AFK_UI.confirm) AFK_UI.confirm({ title: '一鍵弱化', message: msg, okText: '開始', danger: true, onOk: go });
      else if (confirm(msg)) go();
    }
  };

  function init() {
    var missing = ['openModal', 'executeCurseDeEnhance', 'returnToItemModal', 'getItemFullName', 'isRelic', 'logSys', 'saveGame', 'calcStats', 'renderTabs', 'closeModal']
      .filter(function (n) { return typeof window[n] !== 'function'; });
    if (missing.length) {
      console.warn('[AFK-cursebatch] 缺少核心函式（' + missing.join(',') + '），一鍵弱化停用。');
      return;
    }
    var orig = window.openModal;
    window.openModal = function (item, isEq, slot) {
      var r = orig.apply(this, arguments);
      try {
        if (!on() || !item) return r;
        var d = DB.items[item.id];
        if (!eligible(item, d)) return r;
        var sid = scrollIdOf(d), have = scrollCnt(sid);
        if (have < 1) return r;   // 沒有詛咒卷軸就不佔位（同原版「有卷軸才列」的作風）
        var act = document.getElementById('modal-actions');
        if (!act) return r;
        act.insertAdjacentHTML('beforeend',
          '<button class="col-span-2 w-full btn border-red-800 bg-red-950 hover:bg-red-900 c-cursed py-3 text-lg font-bold mt-2"'
          + ' onclick="AFK_CURSEBATCH.open(\'' + item.uid + '\', ' + !!isEq + ')">🔻 弱化（詛咒卷軸 ×' + have + '）</button>');
      } catch (e) {}
      return r;
    };
    console.log('[AFK-cursebatch] hooks OK — 詛咒卷軸一鍵弱化就緒。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-cursebatch.js]', e);
    }

    // ── [M3.3 整併區段：afk-sellguard.js] ─────────────────────────────────────
    try {
/* ==========================================================================
 * afk-sellguard.js — 防手滑把裝備賣掉(兩道防線,各自可關)
 *
 * 解決什麼(玩家回報·已重現):手機上「點兩下裝備」東西會憑空消失。
 *   核心 js/10 背包列:點一下 → 230ms 後開物品視窗;點兩下(瀏覽器要判定成 dblclick,
 *   約 300ms 內且手指沒移動)→ 直接裝備。兩下慢一點或手指動一下就不算雙擊 →
 *   第一下先把視窗打開,**第二下落在視窗上**;而視窗裡「裝備」正下方就是
 *   「販賣／全部賣出」,兩顆都沒有二次確認 → 當場賣掉。
 *   實測(Pixel 7 版面·兩下間隔 350ms):背包第 7 列的高度剛好壓在販賣鈕上,
 *   日誌出現「賣出了 1 個 保護者斗篷,獲得 25500 金幣」。
 *   中不中要看那一列剛好落在哪個高度 → 一整套只掉一兩件,看起來像「偶爾會不見」。
 *   ⚠️ 本職不能穿的裝備最危險:雙擊沒有任何反應(視窗裡是灰掉的「無法裝備」),
 *      玩家會再多點幾下 → 撞上的機率最高。
 *
 * 兩道防線(獨立開關,不是父子——關掉任一道,另一道照樣有效):
 *   A. modalguard  物品視窗剛跳出來的 450ms 內,落在視窗內的點擊一律吞掉。
 *      治的是上面那條路:第二下再快也是在視窗開啟之後才到。零文字、零摩擦。
 *   B. sellconfirm 賣掉「留得住的裝備」(有強化值/詞綴/傳說/遺物)前先問一次。
 *      治的是「真的手滑點到販賣」——A 擋不到的那種。
 *
 * 為什麼不改核心:販賣鈕是 js/10 openModal 內的模板字串,一改下次同步就沒了。
 *   這裡只包 window.openModal(記時間戳)與 window.sellItem(問一句),不動核心。
 *
 * 優雅降級:缺 openModal / sellItem 就 console.warn 後安靜停用,不影響遊戲。
 * 掛接:排在 afk-cursebatch 之後(它也包 openModal;我們後包＝在最外層,拿得到最終狀態)。
 * ========================================================================== */
(function () {
    'use strict';

    // register 必須早於第一次 enabled():找不到登錄項時 enabled() 一律回 true(afk-toggles.js)
    if (window.AFK_TOGGLES) {
        AFK_TOGGLES.register({
            id: 'modalguard', name: '物品視窗防誤觸', group: '遊戲介面', def: true,
            desc: '物品視窗剛跳出來的瞬間不吃點擊；雙擊裝備沒被判定成雙擊時，第二下不會打在販賣上'
        });
        AFK_TOGGLES.register({
            id: 'sellconfirm', name: '賣掉好裝備前先問', group: '遊戲介面', def: true,
            desc: '有強化值、詞綴、傳說或遺物的裝備，按販賣會先跳一次確認'
        });
    }
    function on(id) { try { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled(id); } catch (e) { return true; } }

    var NEED = ['openModal', 'sellItem'];
    for (var i = 0; i < NEED.length; i++) {
        if (typeof window[NEED[i]] !== 'function') {
            try { console.warn('[AFK-sellguard] 缺核心函式 ' + NEED[i] + '，防誤觸停用。'); } catch (e) {}
            return;
        }
    }

    // ── A. 物品視窗剛開的瞬間不吃點擊 ──────────────────────────
    // 450ms 的來歷:單擊延遲 230ms(js/10)＋人看到視窗跳出來再按下去至少 300ms。
    //   取 450 才涵蓋得到「兩下間隔 500~700ms」這種最常見的失敗雙擊(第二下落在開窗後 ~270~470ms)。
    var GUARD_MS = 450;
    var _armUntil = 0;

    var _openModal = window.openModal;
    window.openModal = function () {
        var r = _openModal.apply(this, arguments);
        try {
            var m = document.getElementById('item-modal');
            if (m && !m.classList.contains('hidden')) _armUntil = Date.now() + GUARD_MS;
        } catch (e) {}
        return r;
    };

    // capture 階段攔:核心的鈕是 inline onclick(掛在鈕自己身上·bubble 階段),
    //   在 document 的 capture 階段 stopPropagation 就到不了它。
    document.addEventListener('click', function (ev) {
        if (!on('modalguard') || Date.now() >= _armUntil) return;
        var m = document.getElementById('item-modal');
        if (!m || m.classList.contains('hidden')) return;
        if (!ev.target || !m.contains(ev.target)) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    }, true);

    // ── B. 賣掉「留得住的裝備」前先問一次 ───────────────────────
    // 判準對齊自動販賣規則的那幾道保護(js/10 _autoSellDecision):祝福/遠古/屬性/套裝/傳說/遺物,
    //   再加上「強化過的」。白板 +0 不問——那才是玩家真的在清背包的東西,每件都問等於天天被煩。
    function worthAsking(it) {
        var d = DB.items[it.id];
        if (!d) return false;
        if (d.legend) return true;
        try { if (typeof isRelic === 'function' && isRelic(d)) return true; } catch (e) {}
        return !!((it.en || 0) > 0 || it.anc || it.bless === true || it.attr || it.seteff);
    }
    // 核心的全名尾巴會帶整疊數量「(2)」,但這裡賣的可能只有 1 個 → 去掉,數量由前面的「N 個」講
    function plainName(it) {
        var n = '';
        try { if (typeof _autoSellPlainItemName === 'function') n = _autoSellPlainItemName(it); } catch (e) {}
        if (!n) { try { n = (DB.items[it.id] && DB.items[it.id].n) || it.id; } catch (e) { n = String(it.id); } }
        return String(n).replace(/\s*\(\d+\)\s*$/, '');
    }

    var _sellItem = window.sellItem;
    window.sellItem = function (uidv, count, unitPrice) {
        if (!on('sellconfirm') || typeof confirm !== 'function') return _sellItem.apply(this, arguments);
        var it = null;
        try { it = (player.inv || []).filter(function (x) { return x && x.uid === uidv; })[0]; } catch (e) {}
        if (!it || !worthAsking(it)) return _sellItem.apply(this, arguments);   // 找不到就放行,由核心自己判(它本來就會 return)
        var n = Math.min(Number(count) || 1, it.cnt || 1);
        var got = n * (Number(unitPrice) || 0);
        var args = Array.prototype.slice.call(arguments);
        var msg = '賣掉' + (n > 1 ? ' ' + n + ' 個' : '') + '「' + plainName(it) + '」換 ' + got.toLocaleString() + ' 金幣？賣掉就拿不回來。';
        if (window.AFK_UI && AFK_UI.confirm) {
            AFK_UI.confirm({ title: '賣出裝備確認', message: msg, okText: '賣出', danger: true, onOk: function () { _sellItem.apply(this, args); } });
            return;
        }
        if (!confirm(msg)) return;
        return _sellItem.apply(this, arguments);
    };

    try { console.log('[AFK-sellguard] hooks OK — 物品視窗防誤觸 + 賣掉好裝備前先問。'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-sellguard.js]', e);
    }

    // ── [M3.3 整併區段：afk-anyclass.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-anyclass.js — 去除裝備的職業與性別限制（預設關）
 *
 * 開啟後:武器/防具/飾品(含遺物)一律不看職業與性別,任何角色都能裝
 *   (法師拿雙手劍、戰士拿弓、男角穿「冰之女王魅力禮服」…)。
 *
 * 作法:核心的裝備資格判定只有一個入口 —— js/08 的 checkCanEquip(裝備、背包紅底、
 *   物品視窗的「裝備」鈕、飾品商店清單、傭兵能不能穿隊長的裝備,全都問它)。本檔包住它,
 *   **只在它執行的那一瞬間**把兩道閘拿掉、跑完立刻還原:
 *     ① 職業:reqAllowsClass / darkEquipOk / illusionEquipOk / dragonEquipOk / warriorEquipOk / royalEquipOk 一律放行
 *     ② 性別:把該件的 d.reqAvatar 暫時拿掉(核心是寫死在 checkCanEquip 裡的 if,沒有函式可換)
 *   這樣做的理由是**不重寫規則**:遺物、負重強化、劍術精通例外全部照作者原本的邏輯跑,
 *   上游改規則我們自動跟著改;我們只讓「職業」與「性別」那兩關永遠過。
 *   ⚠️ 反過來說,絕不可把 reqAllowsClass 永久換掉 —— 它同時管職業限定藥水(慎重/勇敢/精靈餅乾)
 *   與物品資訊框的「適用職業」圖示,永久換掉會連那些一起解除、資訊框也會變成全職業都能用。
 *   同理 d.reqAvatar 是 DB 共用資料,只在這一次呼叫內拿掉、finally 一定放回去。
 *
 * 已知的連帶效果(都是「同一個判定」的必然結果,不是 bug):
 *   ・飾品商店會列出原本職業不符而看不到的飾品(武器/防具本來就全列)。
 *   ・傭兵也能穿隊長給的跨職業裝備(核心用同一支 checkCanEquip 判隊員)。
 *   ・關掉本外掛後再讀檔,核心會把「現在穿不上的」自動卸回背包(作者原本就有的機制,
 *     訊息寫的是「因負重強化改版」;裝備只是回背包,不會消失)。
 *
 * 另補兩處「裝得上卻沒作用」——穿戴限制一解除就會浮現,兩處都跟著本開關走:
 *   ① 真夏納變身的跨職業武器速度(見下方 patchTrueShanna)
 *   ② 死靈之書的骷髏復生(見下方 patchNecroBook)
 *
 * 掛接:在 index.html 的 </body> 前 <script src="afk-anyclass.js">。
 * ========================================================================== */
(function () {
  'use strict';

  // ⚠️ 這支預設「關」,所以讀不到 AFK_TOGGLES 時要當**關閉**——不可沿用其他外掛那條
  //    「讀不到就當開啟」(那是給預設開的外掛用的,套在這裡會變成沒有開關就自動改動遊戲規則)。
  function on() { return !!(window.AFK_TOGGLES && AFK_TOGGLES.enabled('anyclass')); }

  // 職業那幾關(js/08):checkCanEquip 執行期間暫時一律放行;不在的就跳過(上游改名不會壞)
  var CLASS_GATES = ['reqAllowsClass', 'darkEquipOk', 'illusionEquipOk', 'dragonEquipOk', 'warriorEquipOk', 'royalEquipOk'];
  function pass() { return true; }

  function init() {
    if (typeof window.checkCanEquip !== 'function') {
      console.warn('[AFK-anyclass] 找不到核心 checkCanEquip,裝備職業限制解除停用。');
      return;
    }
    var origCheck = window.checkCanEquip;
    window.checkCanEquip = function (item) {
      if (!on()) return origCheck.apply(this, arguments);
      var saved = [];
      CLASS_GATES.forEach(function (n) {
        if (typeof window[n] !== 'function') return;
        saved.push([n, window[n]]);
        window[n] = pass;
      });
      // 性別那關寫死在 checkCanEquip 內,沒有函式可換 → 只好把這一件的 reqAvatar 暫時拿掉
      //    ⚠️ DB 是 `const DB`(js/00),**不會**掛上 window → 只能 `typeof DB` 探,寫 window.DB 一律 undefined
      //       (踩過:寫成 window.DB 時整段安靜不生效,職業解除了、性別那 4 件還是穿不上)
      var d = null, avatarReq;
      try { d = (item && typeof DB !== 'undefined' && DB.items) ? DB.items[item.id] : null; } catch (e) {}
      if (d && d.reqAvatar) { avatarReq = d.reqAvatar; d.reqAvatar = ''; }
      try { return origCheck.apply(this, arguments); }
      finally {   // 一定還原,原函式丟例外也一樣
        saved.forEach(function (kv) { window[kv[0]] = kv[1]; });
        if (avatarReq !== undefined) d.reqAvatar = avatarReq;
      }
    };

    patchTrueShanna();
    patchNecroBook();
    console.log('[AFK-anyclass] hooks OK — 裝備職業/性別限制解除（預設關，於外掛開關面板開啟）。');
  }

  // ── 真夏納變身:跨職業武器也要有攻速/硬直 ────────────────────────────────
  // 核心的真夏納速度表是「逐職業一份」,而每一份只列**那個職業原本能用的武器種類**
  //   (js/02 SHANNA_APM_PROFILES:龍騎士那份沒有魔杖,因為原版龍騎士拿不到魔杖)。
  //   本外掛讓他拿得到之後,那個組合在核心眼中是不存在的 → apm/hitstun 回 null →
  //   變身資訊連「攻擊間隔」「受擊硬直」兩行都不顯示,退回角色自己的速度(實測龍騎士拿魔杖
  //   每分 51.4 下,而長劍是 124 下),看起來就像沒拿武器(玩家回報)。
  //
  // 補法:只在原函式「查不到值」時,改用核心自己那張全職業共用的逐武器表 TRUE_SHANNA_APM 補上,
  //   硬直與走速的算式原封不動抄核心同一行 —— 等於把「可用武器家族」那道閘打開,速度數值仍由核心決定。
  //   ⚠️ 這會改到平衡(龍騎士拿魔杖 51.4→124),所以跟著 anyclass 這個開關走:關掉就完全是原版。
  //   ⚠️ TRUE_SHANNA_APM / SHANNA_DAGGER_LONG_HITSTUN 都是 `const`,**不在 window 上**(同 DB/player),
  //      一律用 typeof 探,寫 window.X 會安靜失效。
  function patchTrueShanna() {
    if (typeof window.trueShannaSpeedForActor !== 'function' || window.trueShannaSpeedForActor.__afkAnyClass) return;
    if (typeof TRUE_SHANNA_APM === 'undefined') {
      console.warn('[AFK-anyclass] 找不到真夏納速度表，跨職業武器的變身速度維持原版（其餘功能不受影響）。');
      return;
    }
    var origTS = window.trueShannaSpeedForActor;
    window.trueShannaSpeedForActor = function () {
      var r = origTS.apply(this, arguments);
      if (!on() || !r || r.apm != null) return r;          // 沒開／本來就查得到 → 原樣
      var fam = r.family;
      if (!fam || TRUE_SHANNA_APM[fam] == null) return r;   // 空手、或連核心那張表都沒有的家族 → 維持原版
      r.apm = TRUE_SHANNA_APM[fam];
      var longStun = (typeof SHANNA_DAGGER_LONG_HITSTUN !== 'undefined') && SHANNA_DAGGER_LONG_HITSTUN.has(r.avatar);
      r.hitstun = (fam === '匕首' && longStun) ? 2.6 : 2.1;   // 抄 js/02 同一行
      r.wlk = (fam === '單手劍') ? 15 : 16;                   // 抄 js/02 同一行
      return r;
    };
    window.trueShannaSpeedForActor.__afkAnyClass = true;
  }

  // ── 死靈之書:跨職業也能喚起骷髏 ──────────────────────────────────────────
  // 核心把「骷髏復生」綁在造屍術(sk_zombie)身上——死靈之書只是把那個技能改寫成擊殺觸發
  //   (js/07 的 castSkill 直接 return、不施法不耗 MP),所以 js/23 necroBookPassiveEnabled
  //   除了「裝著書」還要求「學過造屍術」與「造屍術那一列的自動有勾」。
  //   而造屍術是**六階**法師魔法(js/00 tier:6),依 js/01 skillReqLv 只有法師(Lv24)與
  //   妖精(Lv48)學得到——王族只能學一/二階(魔法精通再開到三~五階)、騎士/戰士/幻術士/
  //   龍騎士/黑暗妖精也各自沒有 → 他們裝上書只有「擊殺全隊回 1%」那半段有效
  //   (那段只看有沒有裝),骷髏永遠不會出現(玩家回報)。
  //
  // 補法同 checkCanEquip:只在 necroBookPassiveEnabled 執行的那一瞬間放行那兩支、跑完還原,
  //   「活著沒」「有沒有裝書」仍由核心自己判;骷髏的階級/數值/上限/清除也全部沒動。
  //   ⚠️ **已經學過造屍術的一律照原本規則走**:他技能面板上有那一列勾選框,關掉是他的意思,
  //      硬開回來等於搶走玩家的控制。沒學過的職業面板上根本沒那一列可勾 → 只能「裝上書＝開」,
  //      卸下書或關掉本外掛,核心 necroSkeletonTick 自己會把骷髏收掉。
  //   ⚠️ 這會改到平衡(王族等職業多了六隻骷髏),所以跟著 anyclass 開關走:關掉就完全是原版。
  var NECRO_GATES = ['_necroKnows', '_necroAutoEnabled'];

  function patchNecroBook() {
    if (typeof window.necroBookPassiveEnabled !== 'function' || window.necroBookPassiveEnabled.__afkAnyClass) return;
    var missing = NECRO_GATES.filter(function (n) { return typeof window[n] !== 'function'; });
    if (missing.length) {
      console.warn('[AFK-anyclass] 找不到核心 ' + missing.join('／') + '，跨職業的骷髏復生停用（其餘功能不受影響）。');
      return;
    }
    var origPassive = window.necroBookPassiveEnabled;
    var origKnows = window._necroKnows;   // 先留原函式參照:下面會暫時把 window._necroKnows 換掉
    window.necroBookPassiveEnabled = function (owner) {
      var r = origPassive.apply(this, arguments);
      if (r || !on() || origKnows(owner)) return r;   // 本來就成立／沒開／學得會 → 原樣
      var saved = [];
      NECRO_GATES.forEach(function (n) { saved.push([n, window[n]]); window[n] = pass; });
      try { return origPassive.apply(this, arguments); }
      finally { saved.forEach(function (kv) { window[kv[0]] = kv[1]; }); }
    };
    window.necroBookPassiveEnabled.__afkAnyClass = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-anyclass.js]', e);
    }

    // ── [M3.3 整併區段：afk-locksafe.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-locksafe.js — 上鎖的裝備不會被潘朵拉的收購／遺物布告欄拿走
 *
 * 問題(玩家回報·已重現):遺物布告欄與安全區的龍鑽／金幣收購 NPC 在挑「要交出去的那一件」時
 *   只比對 物品 id、強化值、數量(js/24 的 _findMatches),**完全沒看 `lock`** → 背包裡上鎖的
 *   那件會被直接交易掉。實測:把一把上鎖的「亞連」放進背包 → 找金幣收購員成交 → 那把消失、
 *   金幣入帳,全程沒有任何警告。
 *
 *   這與全專案其他破壞性路徑的規則相反(核心自己在 js/04 的血盟掉落池就寫著「鎖定件與任務/
 *   收集冊類不列入,與全專案其他破壞性路徑一致」),所以認定是上游漏了這一處,不是設計。
 *
 * 作法:那幾支的挑選邏輯關在 js/24 的 IIFE 裡(_findMatches 拿不到),但**入口是全域函式**。
 *   包住入口,在它執行的那一瞬間把「上鎖的物品」從 player.inv 暫時抽掉 → 核心挑不到它們,
 *   會照原本的流程回報「道具欄與倉庫內都沒有符合的物品」;跑完立刻把背包按**原順序**組回去。
 *   連同兩支畫面函式一起包,畫面才不會先說「可以交」、按下去卻說沒有(前後一致)。
 *
 * 🚨 還原必須以「核心跑完後的 player.inv」為準再組回去,不能直接把舊陣列指回去:
 *   核心成交時是 `player.inv = player.inv.filter(...)`(換成新陣列)。若無腦還原舊陣列,
 *   玩家剛剛真的賣掉的東西會被「復活」;反過來若忘了把藏起來的接回去,上鎖的東西就真的消失了。
 *   故：上鎖的一律留、沒上鎖的看核心有沒有把它拿走、核心新加的補在最後。數量遞減(cnt--)是
 *   就地改同一個物件,不受影響。
 *
 * 倉庫不處理:核心的 whDeposit(js/12)本來就擋下「鎖定物品需先解鎖才能存入倉庫」,倉庫裡不會有
 *   上鎖的東西;而倉庫那條路要動 loadWarehouse/saveWarehouse,做錯會把倉庫寫壞,不值得為
 *   不存在的情境冒險。
 *
 * 優雅降級:那幾支全域函式一支都沒有(上游改名)就 console.warn 後安靜停用,不影響遊戲。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'locksafe', name: '上鎖裝備不被收購', group: '遊戲介面', def: true,
      desc: '潘朵拉的收購與遺物布告欄不會拿走你上鎖的裝備'
    });
    if (!AFK_TOGGLES.enabled('locksafe')) return;
  }

  // 會「挑背包裡的東西交出去」的入口(前兩支會真的消耗,後兩支是畫面,一起包才不會前後不一致)
  var TARGETS = ['performWanderingBuyerTrade', 'pandoraExchangeRelic', 'renderWanderingBuyerDialog', 'pandoraRelicBoardHTML'];

  function withLockedHidden(fn, thisArg, args) {
    // ⚠️ 一定要用 `typeof player` 探，**不可寫 window.player**：核心是 `let player`(js/01)，
    //    宣告在全域語彙環境、**不會掛上 window** → window.player 永遠 undefined，
    //    整段會安靜地什麼都不做（wrapper 掛得好好的、測起來卻完全沒效果，踩過兩次；同 DB）。
    var p = (typeof player !== 'undefined') ? player : null;
    var orig = p && p.inv;
    if (!Array.isArray(orig)) return fn.apply(thisArg, args);

    var hidden = [], visible = [], i, it;
    for (i = 0; i < orig.length; i++) { it = orig[i]; if (it && it.lock) hidden.push(it); else visible.push(it); }
    if (!hidden.length) return fn.apply(thisArg, args);   // 沒有上鎖的東西 → 完全不介入

    p.inv = visible;
    try {
      return fn.apply(thisArg, args);
    } finally {
      var after = Array.isArray(p.inv) ? p.inv : visible;
      var keep = [];
      for (i = 0; i < orig.length; i++) {                 // 照原順序重建
        it = orig[i];
        if (it && it.lock) keep.push(it);                 // 上鎖的一定留著
        else if (after.indexOf(it) >= 0) keep.push(it);   // 沒上鎖的:核心沒拿走才留
      }
      for (i = 0; i < after.length; i++) {                // 核心新加的(這幾支理論上不會,但不能漏)
        if (orig.indexOf(after[i]) < 0) keep.push(after[i]);
      }
      p.inv = keep;
    }
  }

  var wrapped = [];
  TARGETS.forEach(function (name) {
    var orig = window[name];
    if (typeof orig !== 'function' || orig.__afkLockSafe) return;
    window[name] = function () { return withLockedHidden(orig, this, arguments); };
    window[name].__afkLockSafe = true;
    wrapped.push(name);
  });

  if (!wrapped.length) {
    console.warn('[AFK-locksafe] 找不到潘朵拉收購/布告欄的入口函式，上鎖保護停用（遊戲照常運作）。');
    return;
  }
  console.log('[AFK-locksafe] hooks OK — 上鎖物品不會被收購/布告欄拿走（已包住 ' + wrapped.join('、') + '）。');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-locksafe.js]', e);
    }

    // ── [M3.3 整併區段：afk-buyercompat.js] ─────────────────────────────────────
    try {
/* ==========================================================================
 * afk-buyercompat.js — 收購 NPC 向下兼容:收 +6 的單,手上只有更高強化的也能交
 *
 * 玩家要什麼:安全區叫賣的收購 NPC 指名「+6 的某某裝備」時,現在必須剛好 +6 才交得掉,
 *   於是得為了收購單特地留一件低強化的。放寬成「≥ 需求」之後,背包/倉庫就不用囤那些。
 *   (只有這一處有強化值門檻:遺物布告欄委託的 en 恆為 null、黑市收購單上架的是新生成的 en:0。)
 *
 * 🚨 這件事的風險不在「能不能交」,在「交的是哪一件」:
 *   核心 _findMatches 是「背包由前往後 → 倉庫由前往後,第一個命中就用」。目前因為要求完全相等,
 *   同 id 同 en 同詞綴的本來就疊在一起,挑到誰都一樣;一旦放寬成 ≥,**需求 +0 的白板單就可能
 *   直接把「太初 祝福的 +15 同款」交出去**,而 _consumeMatchedItems 是直接 splice,救不回。
 *   所以核心補丁只開一個「這一件通不通過」的鉤子,**「挑哪一件」100% 留在這裡**:
 *     ① 有剛好符合需求的 → 回 null 完全不介入(不跳確認、走原版流程),對既有情境零影響
 *     ② 沒有 → 只挑最不心疼的一件:無詞綴優先 → 強化值最小 → 背包優先於倉庫
 *     ③ 上鎖的一律不列入候選(自己判,不倚賴 afk-locksafe 是否被玩家關掉)
 *     ④ 畫面上在按下去**之前**就寫出要交哪一件
 *     ⑤ 真的要交出比需求高的,先跳一次確認
 *
 * 為什麼需要核心補丁(不是純外掛能包的):_findMatches 關在 js/24 的 IIFE 裡拿不到。唯一的替代路
 *   是「暫時把某件的 en 改成需求值騙過核心」,但成交後核心自己會 saveGame()(js/24) → 那一疊
 *   +15 會被真的寫成 +6。壞法是「玩家的裝備安靜變質」,不值得。故走錨點補丁(補丁 13),
 *   而補丁本身在鉤子回 null / 外掛沒載 / 開關關掉時與上游行為完全等價。
 *
 * ⚠️ 報酬不會因為你交更高強化的而變多:報酬在叫賣者生成當下就用**需求值**算完寫進 buyer.price /
 *   buyer.reward,成交時只是把那個數字發出去。這是刻意不寫在畫面上的——對話框本來就已經把實際
 *   金額/鑽石數印出來了,再補一句「不變」是廢話。
 *
 * 掛接:排在 afk-locksafe.js **之後**(它也包 performWanderingBuyerTrade /
 *   renderWanderingBuyerDialog;我們後包＝在最外層,算候選時看得到完整背包、自己排除上鎖的)。
 * 優雅降級:核心入口函式或補丁鉤子不在就 console.warn 後安靜停用,收購維持原版嚴格相等。
 * ========================================================================== */
(function () {
    'use strict';

    if (window.AFK_TOGGLES) {
        AFK_TOGGLES.register({
            id: 'buyercompat', name: '收購向下兼容', group: '遊戲介面', def: true,
            desc: '收 +6 的收購單，手上只有更高強化的也能交；交出去之前會先問一次'
        });
    }
    function on() {
        try { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('buyercompat'); } catch (e) { return true; }
    }

    var _origTrade = window.performWanderingBuyerTrade;
    var _origDialog = window.renderWanderingBuyerDialog;
    if (typeof _origTrade !== 'function' || typeof _origDialog !== 'function') {
        console.warn('[AFK-buyercompat] 找不到收購 NPC 的入口函式，向下兼容停用（收購維持原版）。');
        return;
    }

    // ── 一次「核心呼叫」內共用的暫存 ───────────────────────────────
    //   核心一次成交會呼叫 _findMatches 兩次(先預檢、再在 _withStateLock 內重算),
    //   兩次必須挑到同一件 → 用 session 快取把「挑哪一件」釘住。
    var _sess = null;   // { picks:{reqKey→pick|null}, wh:倉庫items|null }

    function _withSession(fn, thisArg, args, seedKey, seedPick) {
        var prev = _sess;
        _sess = { picks: {}, wh: null };
        if (seedKey) _sess.picks[seedKey] = seedPick;
        try { return fn.apply(thisArg, args); } finally { _sess = prev; }
    }

    function _reqKey(req) { return String(req && req.id) + '|' + String(req && req.en); }

    function _warehouseItems() {
        if (_sess && _sess.wh) return _sess.wh;
        var arr = [];
        try {
            if (typeof loadWarehouse === 'function') {
                var w = loadWarehouse();
                if (w && Array.isArray(w.items)) arr = w.items;
            }
        } catch (e) {}
        if (_sess) _sess.wh = arr;
        return arr;
    }

    // 「這件心不心疼」——判準沿用 afk-sellguard 的 worthAsking(它已經定義過一次,不要再造一份)。
    //   差別:這裡不看 en>0(每個候選依定義都比需求高),強化值是另一條排序鍵。
    function _fancy(it) {
        var d = null;
        try { d = DB.items[it.id]; } catch (e) {}
        if (d && d.legend) return true;
        try { if (d && typeof isRelic === 'function' && isRelic(d)) return true; } catch (e) {}
        return !!(it.anc || it.bless === true || it.attr || it.seteff);
    }

    // 回傳 null = 不介入(有剛好符合的、或沒有可用候選);否則 { source, item, en }
    function _computePick(req) {
        var wantEn = Math.floor(Number(req && req.en) || 0);
        var p = (typeof player !== 'undefined') ? player : null;   // ⚠️ player 是 js/01 的 let,不在 window 上
        var inv = (p && Array.isArray(p.inv)) ? p.inv : [];
        var hasExact = false, cands = [];

        function scan(list, source) {
            for (var i = 0; i < list.length; i++) {
                var it = list[i];
                if (!it || it.id !== req.id) continue;
                var cnt = Math.floor(Number(it.cnt));
                if (!isFinite(cnt) || cnt < 1) cnt = 1;
                if (cnt < 1) continue;
                if (it.lock) continue;                     // 上鎖的一律當作不存在(含判斷「有沒有剛好符合的」)
                var en = Math.floor(Number(it.en) || 0);
                if (en === wantEn) { hasExact = true; continue; }
                if (en < wantEn) continue;
                // 倉庫的物件每次 loadWarehouse 都是新的 → 只能靠 uid 對上;沒有 uid 就不當候選(寧可少做)
                if (source === 'warehouse' && it.uid == null) continue;
                cands.push({ source: source, item: it, en: en, fancy: _fancy(it) });
            }
        }
        scan(inv, 'inventory');
        scan(_warehouseItems(), 'warehouse');

        if (hasExact || !cands.length) return null;
        cands.sort(function (a, b) {
            if (a.fancy !== b.fancy) return a.fancy ? 1 : -1;                       // 無詞綴優先
            if (a.en !== b.en) return a.en - b.en;                                  // 強化值最小
            return (a.source === b.source) ? 0 : (a.source === 'inventory' ? -1 : 1); // 背包優先於倉庫
        });
        return cands[0];
    }

    function _isPick(it, sourceName, pick) {
        if (!pick || sourceName !== pick.source) return false;
        if (it === pick.item) return true;
        return !!(it && pick.item && it.uid != null && it.uid === pick.item.uid);
    }

    // ── 核心補丁 13 的鉤子:核心只問「這一件通不通過」 ───────────────
    //   回 null = 我沒意見,照原版嚴格相等。沒有 session(不是我們包住的呼叫)一律不表態。
    window.__afkBuyerEnMatch = function (it, req, sourceName) {
        if (!_sess || !on()) return null;
        var key = _reqKey(req);
        if (!(key in _sess.picks)) _sess.picks[key] = _computePick(req);
        var pick = _sess.picks[key];
        if (!pick) return null;
        return _isPick(it, sourceName, pick);
    };

    // ── 顯示用 ────────────────────────────────────────────────
    function _plainName(it) {
        var n = '';
        try { if (typeof _autoSellPlainItemName === 'function') n = _autoSellPlainItemName(it); } catch (e) {}
        if (!n) { try { n = (DB.items[it.id] && DB.items[it.id].n) || it.id; } catch (e) { n = String(it.id); } }
        return String(n).replace(/\s*\(\d+\)\s*$/, '');   // 核心全名尾巴會帶整疊數量,這裡只交 1 件
    }
    function _pickText(pick) {
        return _plainName(pick.item) + '（' + (pick.source === 'warehouse' ? '倉庫' : '背包') + '）';
    }
    function _esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    // 目前這位叫賣者要什麼(拿不到就整個不介入 → 退回原版嚴格相等,不會默默交出高強化的)
    function _reqOf(wandererId) {
        try {
            if (typeof getWanderingBuyersForTown !== 'function') return null;
            var town = (typeof mapState !== 'undefined' && mapState) ? mapState.current : null;
            var list = getWanderingBuyersForTown(town) || [];
            for (var i = 0; i < list.length; i++) {
                var w = list[i];
                if (!w) continue;
                if (!wandererId || w.id === wandererId) return { id: w.itemId, en: w.en };
            }
        } catch (e) {}
        return null;
    }

    // ── 包 ①:對話框——按下去之前就把要交的那一件寫出來 ──────────────
    window.renderWanderingBuyerDialog = function (div, wandererId) {
        if (!on()) return _origDialog.apply(this, arguments);
        var self = this, args = arguments;
        var req = _reqOf(wandererId);
        if (!req || req.en == null) return _origDialog.apply(self, args);
        var pick = _computePick(req);
        var r = _withSession(_origDialog, self, args, _reqKey(req), pick);
        if (pick && div) {
            try {
                var main = div.querySelector('.wandering-buyer-offer-main');
                if (main) {
                    main.insertAdjacentHTML('beforeend',
                        '<div class="afk-buyercompat-donor" style="margin-top:4px;color:#fbbf24;font-size:12px;">' +
                        '將交出：' + _esc(_pickText(pick)) + '</div>');
                }
            } catch (e) {}
        }
        return r;
    };

    // ── 包 ②:成交——要交出比需求高的就先問一次 ──────────────────────
    window.performWanderingBuyerTrade = function (wandererId) {
        if (!on()) return _origTrade.apply(this, arguments);
        var self = this, args = arguments;
        var req = _reqOf(wandererId);
        if (!req || req.en == null) return _origTrade.apply(self, args);
        var pick = _computePick(req);
        var key = _reqKey(req);
        if (!pick) return _withSession(_origTrade, self, args, key, null);   // 有剛好符合的 → 原版流程

        var msg = '將交出：' + _pickText(pick);
        var go = function () { _withSession(_origTrade, self, args, key, pick); };
        if (window.AFK_UI && typeof AFK_UI.confirm === 'function') {
            AFK_UI.confirm({ title: '交出更高強化的裝備', message: msg, okText: '確定', cancelText: '取消', danger: true, onOk: go });
        } else if (typeof confirm === 'function') {
            if (confirm(msg)) go();
        } else {
            go();
        }
    };

    console.log('[AFK-buyercompat] hooks OK — 收購向下兼容（挑最不心疼的一件、上鎖不列入、交付前確認）。');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-buyercompat.js]', e);
    }

    // ── [M3.3 整併區段：afk-traditional.js] ─────────────────────────────────────
    try {
/**
 * afk-traditional.js — 傳統模式(偽)／自動衝裝
 *
 * 玩家視角：某個角色開了這功能後，「打到的 / 製作的 / 潘朵拉來的」裝備會自帶隨機強化值
 *   （商店買的維持 +0）。手動強化照常可用（可以繼續衝）。每個角色各自開關、隨時可改、只影響之後拿到的。
 *
 * 實作：
 *   - 核心只被 apply-core-patches.mjs 改一行（gainItem 的 `let _tEn = 0` → 呼叫 window.__afkTradRollEn）。
 *     強化值在 gainItem「簽章疊加之前」就定好，堆疊/詞綴全走上游原路，正確不出錯。
 *   - 本外掛提供 __afkTradRollEn：對「該角色有開 + 非商店(forceNormal 假) + 裝備(武/防/飾·非箭矢·可強化·非遺物)」
 *     回傳隨機強化值（權重表 1:1 沿用舊傳統模式，夾到該裝備強化上限 capEn），其餘一律 0。
 *   - 每角色開關存 localStorage afk_trad_<slot>；未開/未載/關掉本外掛 → 恆 0，與原版完全一致。
 *
 * 開關：afk-toggles 的 'traditional'（整個功能總開關）＋ 每存檔位各自的開關（本檔）。
 */
(function () {
    'use strict';
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('traditional')) return;   // 🎚️ 總開關關掉→不提供鉤子，gainItem 回原版恆 +0

    // ── 隨機強化值權重表（1:1 沿用舊傳統模式；[強化值, 權重]）──────────
    var TRAD_EN_TABLES = {
        wpn6: [[20,1],[19,3],[18,5],[17,7],[16,8],[15,10],[14,12],[13,13],[12,15],[11,17],[10,18],[9,20],[8,22],[7,23],[6,25],[5,27],[4,28],[3,30],[2,32],[1,33],[0,151]],
        wpn0: [[20,1],[19,3],[18,5],[17,7],[16,8],[15,10],[14,12],[13,13],[12,15],[11,17],[10,18],[9,20],[8,22],[7,23],[6,25],[5,27],[4,28],[3,30],[2,32],[1,33],[0,151]],
        arm6: [[15,1],[14,3],[13,5],[12,7],[11,8],[10,10],[9,12],[8,13],[7,15],[6,30],[5,30],[4,30],[3,30],[2,30],[1,30],[0,246]],
        arm4: [[15,1],[14,3],[13,5],[12,7],[11,8],[10,10],[9,12],[8,13],[7,15],[6,17],[5,18],[4,37],[3,37],[2,37],[1,37],[0,243]],
        arm0: [[15,1],[14,3],[13,5],[12,7],[11,8],[10,10],[9,12],[8,13],[7,15],[6,17],[5,18],[4,20],[3,22],[2,23],[1,25],[0,301]],
        acc0: [[5,1],[4,3],[3,5],[2,7],[1,8],[0,476]]
    };
    function tableFor(d) {
        if (!d) return null;
        var safe = d.safe || 0;
        if (d.type === 'wpn') return safe >= 6 ? TRAD_EN_TABLES.wpn6 : TRAD_EN_TABLES.wpn0;
        if (d.type === 'arm') return safe >= 6 ? TRAD_EN_TABLES.arm6 : (safe >= 4 ? TRAD_EN_TABLES.arm4 : TRAD_EN_TABLES.arm0);
        if (d.type === 'acc') return TRAD_EN_TABLES.acc0;
        return null;
    }
    function rnd() { return (typeof lootRng === 'function') ? lootRng('afktraden') : Math.random(); }   // 有 committed RNG 就用（防 SL 重抽）
    function rollEnhance(d) {
        var tbl = tableFor(d);
        if (!tbl) return 0;
        var total = 0, i;
        for (i = 0; i < tbl.length; i++) total += tbl[i][1];
        var r = rnd() * total, acc = 0, lvl = 0;
        for (i = 0; i < tbl.length; i++) { acc += tbl[i][1]; if (r < acc) { lvl = tbl[i][0]; break; } }
        // 🔒 夾到該裝備的實際強化上限（使用者要求「不超過上限」）；capEn 是核心函式
        return (typeof capEn === 'function') ? capEn(lvl, d) : Math.min(lvl, 15);
    }

    // ── 每存檔位開關 ──────────────────────────────────────────
    function slotOf() { return (typeof currentSlot !== 'undefined' && currentSlot != null) ? currentSlot : null; }
    function key(slot) { return 'afk_trad_' + slot; }
    // 🚀 isOn 掛在 gainItem 熱路徑(每個掉落物問一次),快取避免同步 IO;本檔是唯一寫入者(比照 afk-bossring)
    var _onCache = {};
    function isOn(slot) {
        if (slot == null) slot = slotOf();
        if (slot == null) return false;
        if (slot in _onCache) return _onCache[slot];
        try { return (_onCache[slot] = localStorage.getItem(key(slot)) === '1'); } catch (e) { return false; }
    }
    function setOn(slot, on) { try { localStorage.setItem(key(slot), on ? '1' : '0'); } catch (e) {} _onCache[slot] = !!on; }

    // ── 核心鉤子：gainItem 的 _tEn 由這裡決定 ────────────────────
    //   d=物品定義, forceNormal=商店等「不給強化」旗標, noAffix=寵物白板(仍給強化)
    window.__afkTradRollEn = function (d, forceNormal, noAffix) {
        if (forceNormal) return 0;                                  // 🛒 商店/起始裝：不給
        if (!isOn()) return 0;                                      // 該角色沒開
        if (!d) return 0;
        var isEquip = (d.type === 'wpn' && !d.isArrow) || d.type === 'arm' || d.type === 'acc';
        if (!isEquip) return 0;                                     // 只給裝備（武/防/飾），箭矢/材料/消耗品不給
        if (d.noEnhance) return 0;                                  // 無法強化的裝備（古老系列）恆 +0
        if (typeof isRelic === 'function' && isRelic(d)) return 0;  // 遺物不給
        return rollEnhance(d);
    };

    // ── 對外 API ──────────────────────────────────────────────
    window.AFK_TRAD = { isOn: isOn, setOn: setOn, roll: rollEnhance };

    // ── UI：選角卡片右上角「傳統」checkbox ──────────────────────
    //   卡片每次 renderLoadSelect 都 innerHTML 重建 → wrap 後每次重繪重注入（同 afk-slotinfo 手法）。
    //   只掛「有角色」的卡；點擊 stopPropagation，免得觸發選卡/雙擊進入。
    function decorateCards() {
        var grid = document.getElementById('load-slot-grid');
        if (!grid) return;
        var cards = grid.querySelectorAll('.load-slot-card.filled');
        for (var i = 0; i < cards.length; i++) {
            (function (card) {
                var old = card.querySelector('.afk-trad-cb'); if (old) old.remove();
                var slot = parseInt(card.getAttribute('data-slot'), 10);
                if (!slot) return;
                try { if (getComputedStyle(card).position === 'static') card.style.position = 'relative'; } catch (e) {}
                var lab = document.createElement('span');
                lab.className = 'afk-trad-cb';
                lab.title = '傳統模式(偽)：開啟的角色，打到／製作／潘朵拉來的裝備自帶隨機強化值（商店買的維持 +0）。隨時可改，只影響之後拿到的裝備。';
                // 位置用百分比:神龕邊框圖(#load-select-overlay,z-index 同層但 DOM 較後)會蓋住卡片外緣,要落在拱門開口內
                lab.style.cssText = 'position:absolute;top:9%;right:10%;z-index:4;display:flex;align-items:center;gap:3px;padding:2px 5px;border-radius:7px;background:rgba(2,6,23,.78);font-size:.62rem;font-weight:700;color:#e2e8f0;cursor:pointer;text-shadow:0 1px 2px #000;';
                var cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.checked = isOn(slot);
                cb.style.cssText = 'width:13px;height:13px;flex:none;accent-color:#a78bfa;cursor:pointer;margin:0;';
                var txt = document.createElement('span');
                txt.textContent = '傳統';
                lab.appendChild(cb); lab.appendChild(txt);
                // 阻斷冒泡：不讓點擊變成「選卡/雙擊進入」；點文字也切換
                lab.addEventListener('click', function (e) {
                    e.stopPropagation();
                    if (e.target !== cb) { cb.checked = !cb.checked; }
                    setOn(slot, cb.checked);
                });
                lab.addEventListener('dblclick', function (e) { e.stopPropagation(); });
                card.appendChild(lab);
            })(cards[i]);
        }
    }
    function wrapRenderLoad() {
        if (typeof window.renderLoadSelect !== 'function' || window.renderLoadSelect.__afkTrad) return false;
        var orig = window.renderLoadSelect;
        var wrapped = function () { orig.apply(this, arguments); try { decorateCards(); } catch (e) {} };
        wrapped.__afkTrad = true;
        window.renderLoadSelect = wrapped;
        return true;
    }
    var okUi = wrapRenderLoad();

    try { console.log('[AFK-traditional] hooks OK — 傳統模式(偽)/自動衝裝已就緒（核心鉤子 __afkTradRollEn；選角卡 checkbox ' + (okUi ? '✓' : '✗') + '）。'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-traditional.js]', e);
    }

    // ── [M3.3 整併區段：afk-warehouse.js] ─────────────────────────────────────
    try {
/**
 * afk-warehouse.js — 倉庫擴充(純外掛,自 main 的核心版移植):
 *   ① 金幣「全部存入/全部取出」鈕(填滿數量欄後走核心 whGold,交易快照/防複製全重用)。
 *   ② 主分類補「遺物」(橫跨武器/防具/飾品;原本分類下仍查得到,不動 whCategory)。
 *   ③ 主分類補「席琳遺骸」,子分類=套裝名(詞綴在實例 seteff 上,核心 whMatchFilter 只吃 id
 *      → 套裝子分類改在 render 後依清單列的 data-tip-uid 反查實例後過濾,不動核心簽名)。
 *   ④ 觸控裝置長按倉庫/背包清單物品 → 顯示物品資料(核心只有 hover tooltip,手機看不到)。
 *   ⑤ 「只列可穿」勾選 ＋ 穿不了的列標紅(核心倉庫兩欄只印物品全名,完全看不出本職業能不能穿,
 *      四個角色共用一個倉庫時尤其難挑)。判定一律走核心 checkCanEquip,不自己重寫職業規則。
 *   ⑥ 背包區塊可摺疊(手機:兩份清單上下疊、整個視窗一起捲,背包擋在倉庫前面)。
 *
 * 作法:包 whSubCatOptions/whMatchFilter/whMatchSearch/renderWarehouseNPC 四支全域;缺任一→console.warn 後停用。
 */
(function () {
    'use strict';
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('warehouse')) return;   // 🎚️ 外掛開關
    if (typeof window.renderWarehouseNPC !== 'function' || typeof window.whGold !== 'function'
        || typeof window.loadWarehouse !== 'function' || typeof window.whSubCatOptions !== 'function'
        || typeof window.whMatchFilter !== 'function' || typeof window.whMatchSearch !== 'function'
        || typeof window.checkCanEquip !== 'function') {
        try { console.warn('[AFK-warehouse] 缺核心倉庫函式,倉庫擴充停用。'); } catch (e) {}
        return;
    }

    // ── 「只列可穿」──────────────────────────────────────────────
    // 判定一律呼叫核心 checkCanEquip(職業/性別頭像/負重強化/劍術精通全在裡面),外掛不重寫規則。
    // 它只讀 item.id,故傳 {id:...} 即可(倉庫的過濾點只拿得到 id)。
    var _wearOnly = false;
    // 寵物裝備(petwpn/petarm)是給寵物穿的,拿玩家職業去判會一律變「不可穿」→ 排除(同核心 js/10 比較卡的作法)
    function _isPlayerGear(d) {
        return !!d && (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc')
            && d.slot !== 'petwpn' && d.slot !== 'petarm';
    }
    function _cannotWear(id) {
        var d = DB.items[id];
        if (!_isPlayerGear(d)) return false;   // 非玩家裝備(道具/材料/寵物裝)不參與判定
        try { return !checkCanEquip({ id: id }); } catch (e) { return false; }
    }
    // ── 魔法書:已學習／無法學習 ────────────────────────────────
    // 倉庫兩欄只印物品全名,顏色只反映稀有度 → 四個角色共用一個倉庫時,分不出哪本自己學過、
    // 哪本這個職業根本學不了。背包(核心 js/10:285-296)本來就有這兩個標記,這裡把同一件事補到倉庫。
    // 🚨 判定一律用核心自己那兩條,不重寫:已學習＝player.skills 有它;無法學習＝skillReqLv() 回 undefined
    //    (那支已經含魔導精通之類的特例,自己判職業表一定會漏)。
    function _bookState(id) {
        var d = DB.items[id];
        if (!d || d.type !== 'skillbk') return '';
        try {
            if (player && player.skills && player.skills.indexOf(d.sk) >= 0) return 'learned';
            if (typeof skillReqLv === 'function' && skillReqLv(DB.skills[d.sk], d.sk) === undefined) return 'cant';
        } catch (e) {}
        return '';
    }
    window.__afkWhWearOnly = function (on) {
        _wearOnly = !!on;
        renderWarehouseNPC(document.getElementById('interaction-content'));
    };

    // ── 主分類擴充:relic / remains ──────────────────────────────
    var _subOpts = window.whSubCatOptions;
    window.whSubCatOptions = function () {
        try {
            if (_whFilter === 'relic') return [{ key: 'wpn', name: '武器' }, { key: 'arm', name: '防具' }, { key: 'acc', name: '飾品' }];
            if (_whFilter === 'remains') return (typeof SHERINE_EFFECTS !== 'undefined' ? SHERINE_EFFECTS : []).map(function (n) { return { key: n, name: n }; });
        } catch (e) {}
        return _subOpts.apply(this, arguments);
    };
    var _match = window.whMatchFilter;
    window.whMatchFilter = function (id) {
        try {
            if (_wearOnly && _cannotWear(id)) return false;
            if (_whFilter === 'relic') {
                var d = DB.items[id];
                if (!d || typeof isRelic !== 'function' || !isRelic(d)) return false;
                return !_whSubFilter || d.type === _whSubFilter;
            }
            if (_whFilter === 'remains') {
                var d2 = DB.items[id];
                return !!(d2 && d2.remains);   // 套裝名子分類看「實例」的 seteff → render 後過濾(见 afterRender)
            }
        } catch (e) {}
        return _match.apply(this, arguments);
    };
    // 搜尋中核心走的是 whMatchSearch(不經 whMatchFilter)，「只列可穿」要在這裡也生效才一致
    var _search = window.whMatchSearch;
    window.whMatchSearch = function (it) {
        try { if (_wearOnly && it && _cannotWear(it.id)) return false; } catch (e) {}
        return _search.apply(this, arguments);
    };

    // ── 金幣全部存入/取出:填滿數量欄再走核心 whGold(整套交易保護重用) ──
    window.__afkWhGoldAll = function (dir) {
        try {
            var w = loadWarehouse();
            var amt = dir === 'in' ? (player.gold || 0) : ((w && w.gold) || 0);
            if (amt <= 0) return;
            var inp = document.getElementById('wh-gold-amt');
            if (inp) inp.value = amt;
            whGold(dir);
        } catch (e) {}
    };

    // ── 觸控長按看物品資料 ─────────────────────────────────────
    // 核心把格子的 click 寫死成 whDeposit/whWithdraw、資訊只掛在桌機 mousemove tooltip 上,
    // 手機因此完全看不到物品資料;這裡在兩個清單容器上做事件委派補上長按檢視。
    var LP_MS = 450;          // 長按判定時間
    var LP_MOVE_TOL = 10;     // 位移超過此值視為捲動,取消長按
    var LP_CLICK_GUARD_MS = 900;   // 長按觸發後在此時間內攔掉一次 click(否則放開手指東西就被存/取走)
    var LP_Z = 9700;          // 與 afk-mobile 浮動選單同層,壓得過倉庫浮動視窗(72)

    var _isTouch = (function () {
        try {
            return ('ontouchstart' in window)
                || (window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
        } catch (e) { return false; }
    })();

    var _lpTimer = null, _lpX = 0, _lpY = 0, _lpGuardUntil = 0, _lpTip = null;

    function _lpGetTip() {
        if (_lpTip && _lpTip.parentNode) return _lpTip;
        // 自建一顆,不重用核心 .game-tooltip:那顆有 _id 快取且 document mousedown 會 hideTip,兩邊會互踩
        var el = document.createElement('div');
        el.id = 'afk-wh-tip';
        el.setAttribute('style', 'position:fixed;left:0;top:0;display:none;z-index:' + LP_Z + ';'
            + 'max-width:min(84vw,340px);max-height:60vh;overflow-y:auto;'
            + 'background:rgba(15,23,42,0.98);border:1px solid #475569;border-radius:6px;'
            + 'padding:8px 10px;box-shadow:0 6px 24px rgba(0,0,0,0.6);'
            + 'pointer-events:none;-webkit-user-select:none;user-select:none;');
        document.body.appendChild(el);
        _lpTip = el;
        return el;
    }
    function _lpHide() {
        try { if (_lpTip) _lpTip.style.display = 'none'; } catch (e) {}
        try { document.body.classList.remove('afk-wh-lp'); } catch (e) {}
    }

    function _lpInjectCSS() {
        if (!_isTouch || document.getElementById('afk-wh-lp-style')) return;
        var s = document.createElement('style'); s.id = 'afk-wh-lp-style';
        s.textContent = [
            // iOS Safari 長按可點元素會跳原生「拷貝/查詢」callout 蓋住自製資料框,關掉它與文字選取
            '#wh-inv-list [data-tip-uid],#wh-store-list [data-tip-uid]{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;}',
            // 本框顯示時蓋掉核心的 hover 提示框:Android Chrome 會在手指放開後補送假滑鼠事件,
            //   核心那顆(只綁 mousemove)照樣跳出來 → 同一件物品出現兩個一模一樣的框(玩家回報)。
            //   iOS 對 <button> 不補這組事件,核心那顆跳不出來,所以自製這顆仍要留著。
            //   ⚠ 必須 !important:核心是用 inline style 開關它,沒有 !important 蓋不過。
            'body.afk-wh-lp .game-tooltip{display:none !important;}'
        ].join('\n');
        (document.head || document.documentElement).appendChild(s);
    }

    // 依格子的 data-tip-uid/data-tip-src 反查實例(與遺骸子分類過濾同一套反查邏輯)
    function _lpFindItem(src, uidv) {
        try {
            if (src === 'wh') {
                var w = loadWarehouse();
                return ((w && w.items) || []).find(function (x) { return x && String(x.uid) === String(uidv); }) || null;
            }
            return ((player && player.inv) || []).find(function (x) { return x && String(x.uid) === String(uidv); }) || null;
        } catch (e) { return null; }
    }

    function _lpShow(host, x, y) {
        if (typeof getItemFullName !== 'function' || typeof buildItemDescHTML !== 'function') return;
        var it = _lpFindItem(host.getAttribute('data-tip-src') || 'inv', host.getAttribute('data-tip-uid'));
        if (!it) return;
        var el = _lpGetTip();
        var color = typeof getItemColor === 'function' ? getItemColor(it) : 'text-white';
        el.innerHTML = '<div class="font-bold text-base ' + color + '" style="margin-bottom:4px;">' + getItemFullName(it) + '</div>'
            + '<div class="text-slate-300" style="font-size:12px;line-height:1.5;">' + buildItemDescHTML(it) + '</div>';
        el.style.display = 'block';
        // 先顯示才量得到尺寸,再夾在視窗內(手指附近但不出畫面)
        var pad = 14, w = el.offsetWidth, h = el.offsetHeight;
        var left = x + pad, top = y - h - pad;
        if (left + w > window.innerWidth - 6) left = x - pad - w;
        if (top < 6) top = y + pad;
        if (top + h > window.innerHeight - 6) top = window.innerHeight - 6 - h;
        el.style.left = Math.max(4, left) + 'px';
        el.style.top = Math.max(4, top) + 'px';
        try { document.body.classList.add('afk-wh-lp'); } catch (e) {}   // 同時蓋掉核心的 hover 提示框(見 _lpInjectCSS)
        _lpGuardUntil = Date.now() + LP_CLICK_GUARD_MS;
    }

    function _lpClear() { if (_lpTimer) { clearTimeout(_lpTimer); _lpTimer = null; } }

    function bindLongPress(host) {
        if (!_isTouch || !host || host.dataset.afkLp) return;
        _lpInjectCSS();
        host.dataset.afkLp = '1';   // 容器由核心重繪時整顆換掉,旗標跟著消失 → 不會重複綁

        host.addEventListener('touchstart', function (e) {
            _lpClear(); _lpHide();
            var t = e.touches && e.touches[0]; if (!t) return;
            var cell = e.target && e.target.closest ? e.target.closest('[data-tip-uid]') : null;
            if (!cell) return;
            _lpX = t.clientX; _lpY = t.clientY;
            _lpTimer = setTimeout(function () {
                _lpTimer = null;
                try { _lpShow(cell, _lpX, _lpY); } catch (err) {}
            }, LP_MS);
        }, { passive: true });

        // 不 preventDefault:清單要能垂直捲動,只用位移取消長按
        host.addEventListener('touchmove', function (e) {
            if (!_lpTimer) return;
            var t = e.touches && e.touches[0]; if (!t) return;
            if (Math.abs(t.clientX - _lpX) > LP_MOVE_TOL || Math.abs(t.clientY - _lpY) > LP_MOVE_TOL) _lpClear();
        }, { passive: true });

        host.addEventListener('touchend', _lpClear, { passive: true });
        host.addEventListener('touchcancel', function () { _lpClear(); }, { passive: true });
        host.addEventListener('scroll', function () { _lpClear(); _lpHide(); }, { passive: true });

        // 🚨 長按已顯示資料 → 攔掉隨後那次 click,否則看資料的同時東西就被存入/取出了。
        // capture 階段才擋得住格子上 inline 的 onclick;逾時自動失效,不影響一般短點擊。
        host.addEventListener('click', function (e) {
            if (!_lpGuardUntil || Date.now() > _lpGuardUntil) { _lpGuardUntil = 0; return; }
            _lpGuardUntil = 0;
            e.preventDefault();
            e.stopPropagation();
            if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        }, true);
    }

    if (_isTouch) {
        // 點畫面任一處 / 捲動任何祖先容器都收起
        document.addEventListener('touchstart', function (e) {
            if (!_lpTip || _lpTip.style.display === 'none') return;
            var inList = e.target && e.target.closest ? e.target.closest('#wh-inv-list,#wh-store-list') : null;
            if (!inList) _lpHide();
        }, true);
        // 戰鬥日誌自動捲到底也會打進這個 capture handler(每秒數次)→ 資料框沒開就早退,不做無條件 DOM 寫入
        document.addEventListener('scroll', function () {
            if (!_lpTip || _lpTip.style.display === 'none') return;
            _lpHide();
        }, { capture: true, passive: true });
    }

    // ── 「不可穿」列的樣式(核心兩欄只有物品全名,顏色只反映稀有度、跟能不能穿無關) ──
    function _wearCSS() {
        if (document.getElementById('afk-wh-wear-style')) return;
        var s = document.createElement('style'); s.id = 'afk-wh-wear-style';
        s.textContent = [
            // ⚠️ class 名刻意寫兩次(.afk-wh-noeq.afk-wh-noeq)不是筆誤,是拿掉「靠載入順序決勝」這個變數:
            //   1.8 皮膚在 css/style.css 有 `#interaction-content [class*="bg-slate-"]{background-color:#282730 !important}`,
            //   而倉庫每一列都帶 bg-slate-800 → 該選擇器是 1 id + 1 屬性,跟單寫一次 class 的
            //   `#wh-store-list .afk-wh-noeq` 權重完全相同。同權重時由「後載入者」勝,目前本外掛的 <style>
            //   是執行期才 append 到 head 尾端所以贏得了;但那是巧合,皮膚哪天改成執行期注入就會倒過來。
            //   重複 class 把權重墊高一級,先後順序就不影響結果。
            '#wh-inv-list .afk-wh-noeq.afk-wh-noeq,#wh-store-list .afk-wh-noeq.afk-wh-noeq{background:rgba(80,12,22,.55) !important;border-color:#9f1239 !important;border-left-width:4px !important;}',
            '#wh-inv-list .afk-wh-noeq.afk-wh-noeq:hover,#wh-store-list .afk-wh-noeq.afk-wh-noeq:hover{background:rgba(110,18,30,.7) !important;}',
            // 字樣與顏色跟背包那邊對齊(核心 js/10 是 text-red-500 text-[10px] font-bold 的 [無法裝備])
            '#wh-inv-list .afk-wh-noeq::after,#wh-store-list .afk-wh-noeq::after{content:"　[無法裝備]";font-size:10px;font-weight:bold;color:#ef4444;}',
            // 魔法書:無法學習＝同一套紅底(跟「無法裝備」是同一類「這隻用不了」,不該長得不一樣);
            //         已學習＝灰底壓暗(核心背包用 bg-slate-900 opacity-70,這裡用等效的底色,不動整列透明度以免圖示也一起糊掉)
            '#wh-inv-list .afk-wh-nolearn.afk-wh-nolearn,#wh-store-list .afk-wh-nolearn.afk-wh-nolearn{background:rgba(80,12,22,.55) !important;border-color:#9f1239 !important;border-left-width:4px !important;}',
            '#wh-inv-list .afk-wh-nolearn.afk-wh-nolearn:hover,#wh-store-list .afk-wh-nolearn.afk-wh-nolearn:hover{background:rgba(110,18,30,.7) !important;}',
            '#wh-inv-list .afk-wh-nolearn::after,#wh-store-list .afk-wh-nolearn::after{content:"　[無法學習]";font-size:10px;font-weight:bold;color:#ef4444;}',
            '#wh-inv-list .afk-wh-learned.afk-wh-learned,#wh-store-list .afk-wh-learned.afk-wh-learned{background:rgba(15,23,42,.85) !important;border-color:#475569 !important;border-left-width:4px !important;}',
            '#wh-inv-list .afk-wh-learned.afk-wh-learned:hover,#wh-store-list .afk-wh-learned.afk-wh-learned:hover{background:rgba(30,41,59,.9) !important;}',
            '#wh-inv-list .afk-wh-learned::after,#wh-store-list .afk-wh-learned::after{content:"　[已學習]";font-size:10px;font-weight:bold;color:#94a3b8;}'
        ].join('\n');
        (document.head || document.documentElement).appendChild(s);
    }
    // 逐列反查實例 → 標「本職業穿不了」與魔法書的「已學習／無法學習」
    //   (「只列可穿」關掉時才看得到穿不了那些,開著時那些列本來就被濾掉了;魔法書不受該篩選影響)
    function _markNoEquip() {
        var w = loadWarehouse();
        [['wh-inv-list', (player && player.inv) || []], ['wh-store-list', (w && w.items) || []]].forEach(function (pair) {
            var host = document.getElementById(pair[0]); if (!host) return;
            host.querySelectorAll('[data-tip-uid]').forEach(function (el) {
                var uidv = el.getAttribute('data-tip-uid');
                var it = pair[1].find(function (i) { return i && String(i.uid) === String(uidv); });
                if (!it) return;
                if (_cannotWear(it.id)) el.classList.add('afk-wh-noeq');
                var st = _bookState(it.id);
                if (st === 'cant') el.classList.add('afk-wh-nolearn');
                else if (st === 'learned') el.classList.add('afk-wh-learned');
            });
        });
    }
    // ── 背包區塊可摺疊 ──────────────────────────────────────────
    // 手機版面下上游把兩個清單的限高解掉(css/style.css 手機 MQ 內
    // `#warehouse-window-content #wh-inv-list,#wh-store-list{max-height:none!important}`),
    // 兩份清單改成上下疊、整個視窗一起捲 → 背包 88 件就有 3,300px,要看倉庫得先滑過整個背包。
    // 摺起背包,倉庫才會直接出現在畫面上。
    //
    // 「現在是不是那個版面」直接問清單的 computed max-height,不看 body class 也不複製那條 media query:
    //   body.m-mobile 由可被玩家關掉的 afk-mobile 掛(關掉就判成桌機);複製 media query 則是上游改了
    //   我們這邊會安靜失效。max-height 有沒有被解掉,正是「會不會擋住倉庫」的直接成因。
    var LS_FOLD = 'afk_wh_invfold';
    function _foldRead() { try { return localStorage.getItem(LS_FOLD) === '1'; } catch (e) { return false; } }
    function _foldWrite(v) { try { localStorage.setItem(LS_FOLD, v ? '1' : '0'); } catch (e) {} }

    function _foldCSS() {
        if (document.getElementById('afk-wh-fold-style')) return;
        var s = document.createElement('style'); s.id = 'afk-wh-fold-style';
        // 藏「標題以外的所有兄弟」而不是只藏 #wh-inv-list:批次存取(afk-whbatch)會把它的工具列
        // insertBefore 到清單前面,而且它的注入時機不保證早於這裡 → 用 CSS 涵蓋整欄才不會漏掉後來才出現的。
        s.textContent = '.afk-wh-invfold > *:not(:first-child){display:none !important;}';
        (document.head || document.documentElement).appendChild(s);
    }

    // 摺疊時把標題後半的「(點擊存入 ▶)」換成灰色的「(已收起,點擊展開)」:
    //   ① 那句話在摺疊時是錯的指示 —— 清單都收起來了,根本沒東西可點。
    //   ② 狀態是記住的,下次開倉庫會直接看到「背包」與「倉庫」兩行標題疊在一起、背包底下空空的,
    //      不講清楚會被讀成「背包是空的」。
    //   ③ 我們的 ▶ 箭頭跟原標題結尾的「存入 ▶」同一個符號,一行兩個 ▶ 很難看出哪個是摺疊狀態。
    // 只換括號那段、名字沿用上游原字(不寫死「背包」),上游改字也跟著變。
    function _foldLabel(head, folded) {
        var lab = head.querySelector('.afk-wh-lab'); if (!lab) return;
        var orig = head.dataset.afkLabel || '';
        lab.textContent = '';
        if (!folded) { lab.textContent = orig; return; }
        var i = orig.indexOf('（');
        lab.appendChild(document.createTextNode(i > 0 ? orig.slice(0, i) : orig));
        var tag = document.createElement('span');
        tag.textContent = '（已收起，點擊展開）';
        tag.setAttribute('style', 'color:#94a3b8;font-weight:400;');
        lab.appendChild(tag);
    }

    function _foldApply(col, head, folded) {
        col.classList.toggle('afk-wh-invfold', folded);
        head.dataset.afkFold = folded ? '1' : '0';
        head.setAttribute('aria-expanded', folded ? 'false' : 'true');
        var caret = head.querySelector('.afk-wh-caret');
        if (caret) caret.textContent = folded ? '▶' : '▼';
        _foldLabel(head, folded);
    }

    function _injectInvFold() {
        var list = document.getElementById('wh-inv-list'); if (!list) return;
        if (getComputedStyle(list).maxHeight !== 'none') return;   // 清單本來就限高(桌機)→ 沒有擋住倉庫的問題
        var col = list.parentElement; if (!col) return;
        var head = col.firstElementChild;
        if (!head || head === list || head.querySelector('.afk-wh-caret')) return;
        _foldCSS();
        var caret = document.createElement('span');
        caret.className = 'afk-wh-caret';
        caret.style.cssText = 'display:inline-block;width:1em;';
        // 標題是純文字時才接手內容(重建成 caret+文字兩段);上游哪天在標題裡放了元素就只加箭頭,不動它
        if (!head.children.length) {
            head.dataset.afkLabel = (head.textContent || '').trim();
            head.textContent = '';
            var lab = document.createElement('span');
            lab.className = 'afk-wh-lab';
            head.appendChild(lab);
        }
        head.insertBefore(caret, head.firstChild);
        head.setAttribute('style', 'cursor:pointer;-webkit-user-select:none;user-select:none;padding:4px 0;');
        head.setAttribute('role', 'button');
        head.setAttribute('tabindex', '0');
        head.title = '摺疊／展開背包';
        head.addEventListener('click', function () {
            var next = head.dataset.afkFold !== '1';
            _foldWrite(next);
            _foldApply(col, head, next);
        });
        _foldApply(col, head, _foldRead());
    }

    // 分類列插入「只列可穿」勾選(核心每次重繪整塊 innerHTML → 每次重新插)
    function _injectWearToggle() {
        var sel = document.querySelector('select[onchange*="whSetFilter"]');
        if (!sel || document.getElementById('afk-wh-wearonly')) return;
        var searching = false;
        try { searching = (typeof _whSearchActive === 'function') && _whSearchActive(); } catch (e) {}
        if (!searching && _whFilter === 'item') return;   // 道具分類沒有可穿概念,不佔版面
        var lab = document.createElement('label');
        lab.className = 'flex items-center gap-1 text-sm cursor-pointer select-none whitespace-nowrap ' + (_wearOnly ? 'text-emerald-300' : 'text-slate-300');
        lab.title = '只列出本職業穿得上的裝備（判定同背包的「無法裝備」；道具、材料、寵物裝備不受影響）';
        lab.innerHTML = '<input type="checkbox" id="afk-wh-wearonly" class="w-4 h-4"' + (_wearOnly ? ' checked' : '') + '> 只列可穿';
        lab.querySelector('input').addEventListener('change', function () { window.__afkWhWearOnly(this.checked); });
        var sub = document.querySelector('select[onchange*="whSetSubFilter"]');
        var anchor = sub || sel;
        anchor.parentNode.insertBefore(lab, anchor.nextSibling);
    }

    // ── render 後處理:注入鈕/選項 + 遺骸套裝子分類過濾 ─────────────
    function afterRender() {
        try {
            bindLongPress(document.getElementById('wh-inv-list'));
            bindLongPress(document.getElementById('wh-store-list'));
        } catch (e) {}
        var inp = document.getElementById('wh-gold-amt');
        if (!inp) return;   // 倉庫面板不在畫面上
        try { _wearCSS(); _injectWearToggle(); _markNoEquip(); _injectInvFold(); } catch (e) {}
        var goldRow = inp.parentElement;
        if (goldRow && !document.getElementById('afk-wh-allin')) {
            var mk = function (id, txt, tip, dir, style) {
                var b = document.createElement('button');
                b.id = id; b.type = 'button'; b.textContent = txt;
                b.title = tip; b.setAttribute('aria-label', tip);
                b.className = 'btn px-2 text-xs font-bold h-7 inline-flex items-center justify-center whitespace-nowrap';
                b.setAttribute('style', style);
                b.addEventListener('click', function () { window.__afkWhGoldAll(dir); });
                return b;
            };
            goldRow.appendChild(mk('afk-wh-allin', '全存', '金幣全部存入', 'in', 'background: linear-gradient(180deg, #5c4526 0%, #2c2010 100%); color: #fff2cf; border-color: #b59254;'));
            goldRow.appendChild(mk('afk-wh-allout', '全取', '金幣全部取出', 'out', 'background: linear-gradient(180deg, #6b361a 0%, #3a1c0d 100%); color: #fde3c4; border-color: #b87344;'));
        }
        // 主分類下拉補 遺物/席琳遺骸(核心每次重繪都重建 select → 每次補)
        var sel = document.querySelector('select[onchange*="whSetFilter"]');
        if (sel && !sel.querySelector('option[value="relic"]')) {
            [['relic', '遺物'], ['remains', '席琳遺骸']].forEach(function (o) {
                var op = document.createElement('option');
                op.value = o[0]; op.textContent = o[1];
                sel.appendChild(op);
            });
        }
        if (sel && (_whFilter === 'relic' || _whFilter === 'remains')) sel.value = _whFilter;
        // 席琳遺骸+選了套裝名:依清單列 uid 反查實例 seteff 過濾(核心 whMatchFilter 只吃 id 看不到詞綴)
        if (_whFilter === 'remains' && _whSubFilter) {
            var w = loadWarehouse();
            var lists = [['wh-inv-list', (player && player.inv) || []], ['wh-store-list', (w && w.items) || []]];
            lists.forEach(function (pair) {
                var host = document.getElementById(pair[0]); if (!host) return;
                host.querySelectorAll('[data-tip-uid]').forEach(function (el) {
                    var uidv = el.getAttribute('data-tip-uid');
                    var it = pair[1].find(function (i) { return i && String(i.uid) === String(uidv); });
                    var g = it && it.seteff ? String(it.seteff).slice(0, 2) : '';
                    if (g !== String(_whSubFilter).slice(0, 2)) el.style.display = 'none';
                });
            });
        }
    }
    var _render = window.renderWarehouseNPC;
    window.renderWarehouseNPC = function () {
        // 📌 捲動保底:手機 PWA 上核心的「innerHTML 重繪→立刻恢復 scrollTop」會偏移(iOS 在版面
        //   還沒重算時設 scrollTop 可能被舊高度鉗制/錨定,玩家回報捲下去後每存一次往上跳一格),
        //   且本外掛 afterRender 又在核心恢復之後才補注入金幣鈕。這裡在「重繪+補注入都完成」後
        //   再恢復一次,並用 rAF 於版面計算完成後補一發。
        var c0 = document.getElementById('warehouse-window-content');
        var s0 = c0 ? c0.scrollTop : 0;
        var r = _render.apply(this, arguments);
        try { afterRender(); } catch (e) {}
        try {
            var c1 = document.getElementById('warehouse-window-content');
            if (c1 && s0 > 0) { c1.scrollTop = s0; requestAnimationFrame(function () { c1.scrollTop = s0; }); }
        } catch (e) {}
        return r;
    };

    try { console.log('[AFK-warehouse] hooks OK — 倉庫擴充(金幣全存取/遺物/席琳遺骸分類/只列可穿)已啟用。'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-warehouse.js]', e);
    }

    // ── [M3.3 整併區段：afk-whbatch.js] ─────────────────────────────────────
    try {
/* ==========================================================================
 * afk-whbatch.js — 倉庫批次存取(勾選 + 全選 + 一次搬完)
 *
 * 解決什麼:
 *   核心每搬「一件」都跑完整一輪 whTxnCommit ＝ saveGame() + saveWarehouse()
 *   (js/12:452/480),再加 renderTabs(true) + 整塊 innerHTML 重繪。倉庫幾千格時
 *   搬一件要等好幾百毫秒,要清空倉庫等於按幾千次、每次都等 → 實務上做不到。
 *
 * 作法(不改核心·全部走核心自己的交易保護):
 *   進「批次模式」後點清單=勾選(不搬移),按執行才一次搬完:
 *     whTxnSnapshot() → 迴圈搬 N 件 → whTxnCommit() 一次 → 重繪一次。
 *   這正是核心 whOneClickDeposit(js/12:393) 的既有模式,只是改由玩家勾選要搬哪些。
 *   ⚠️ 合併/uid 換發/廢品旗標/收集冊登錄/倉庫上限 全部逐條比照核心 whDeposit/whWithdraw,
 *      不自己另立規則(唯一差別:批次一律「整疊」搬,不看「數量」欄)。
 *
 * 為什麼要自己建 sig/uid 索引:
 *   核心 _whStackFind 是 Array.find(線性),單筆呼叫沒問題;批次 N 筆就是 O(N²) ——
 *   3477 格會做上百萬次 itemSig 字串組裝(實測會卡住幾秒)。這裡改「一次建 Map、邊搬邊更新」,
 *   查找結果與 _whStackFind 完全一致(同 sig 取最先出現的那格·排除 gw)。
 *
 * 🎚️ 預設「關」:它會改掉「點清單」原本的意思(原版點一下就直接搬走),不該在沒人要求時
 *   悄悄變更既有操作手感 → 要用的人自己到「🎚️ 外掛」打開。
 *   ⚠️ 寫法是「包核心函式型」(見 CLAUDE.md 契約):照樣安裝 wrapper、每次重繪才問 enabled(),
 *   關掉時把注入的 UI 收乾淨並透明放行原函式。所以開關即時生效、不必重新整理,
 *   smoke 也照樣看得到 hooks OK。
 *   ⚠️ register 必須排在第一次 enabled() 之前:AFK_TOGGLES.enabled() 找不到登錄項時
 *   預設值一律回 true(afk-toggles.js:39),先問就會把 def:false 問成 true。
 *
 * 優雅降級:缺任何核心倉庫函式就 console.warn 後安靜停用,不影響遊戲。
 * ========================================================================== */
(function () {
    'use strict';

    if (window.AFK_TOGGLES) AFK_TOGGLES.register({
        id: 'whbatch', name: '倉庫批次存取', group: '遊戲介面', def: false,
        desc: '倉庫可勾選、全選、一次搬完；開著的時候點清單是勾選，不會直接搬'
    });
    // 讀不到開關中樞 → 不啟用:預設關的偏好不可在讀不到設定時自作主張開啟(同 afk-notip)
    function on() { try { return !!window.AFK_TOGGLES && AFK_TOGGLES.enabled('whbatch'); } catch (e) { return false; } }

    // const 宣告的核心常數不掛 window(WH_MAX/WH_NO_STORE),只能以裸名取;取不到才用已知值兜底
    function core(name, fallback) { try { return eval(name); } catch (e) { return fallback; } }   // eslint-disable-line no-eval

    var NEED = ['renderWarehouseNPC', 'loadWarehouse', 'whTxnSnapshot', 'whTxnCommit',
        '_whStackAbsorb', '_whClearJunkState', 'itemSig', 'uid', 'renderTabs', 'updateUI'];
    for (var i = 0; i < NEED.length; i++) {
        if (typeof window[NEED[i]] !== 'function') {
            try { console.warn('[AFK-whbatch] 缺核心函式 ' + NEED[i] + ',倉庫批次存取停用。'); } catch (e) {}
            return;
        }
    }

    var _batch = false;           // 批次模式開關
    var selInv = {}, selWh = {};  // 已勾選的 uid(跨重繪保留;執行後清空)

    function n(o) { var c = 0; for (var k in o) if (o[k]) c++; return c; }
    function clear(o) { for (var k in o) delete o[k]; }
    function inTown() {
        try { return !!(typeof mapState !== 'undefined' && mapState.current && String(mapState.current).indexOf('town_') === 0); }
        catch (e) { return false; }
    }
    function noStore(id) { var L = core('WH_NO_STORE', []); return !!(L && L.indexOf && L.indexOf(id) >= 0); }
    function whMax() { var v = core('WH_MAX', 5000); return (typeof v === 'number' && v > 0) ? v : 5000; }
    function say(html) { try { if (typeof logSys === 'function') logSys(html); } catch (e) {} }

    // ── 搬移中的遮罩 ───────────────────────────────────────────────
    // 搬移本身很便宜(索引化的單趟掃描),貴的是**搬完之後把兩份清單整個重畫**——成本看的是
    // 「清單有幾列」而不是「搬了幾件」,所以只搬 10 件進一個 4,500 格的倉庫一樣慢。
    // 實測(真實存檔·背包 2000／倉庫 4500·CPU 4 倍節流≈中階手機)整趟 2.8 秒,其中
    // 重畫倉庫面板 1.22 秒、存檔 0.69 秒、重畫背包分頁 0.19 秒 —— 都是同步的,期間畫面完全不動。
    // 沒有便宜的加速法(要快得重寫核心的清單渲染成虛擬捲動),所以改成「先讓玩家知道在忙」。
    var BUSY_MIN_ROWS = 500;   // 要重畫的總列數;低於此在手機上也 100ms 內做完,跳個遮罩反而是閃一下
    function rowsAbout() {
        try { return ((player && player.inv) || []).length + ((loadWarehouse() || {}).items || []).length; }
        catch (e) { return 0; }
    }
    function busy(work) {
        if (rowsAbout() < BUSY_MIN_ROWS) { work(); return; }
        var el = document.createElement('div');
        el.id = 'afk-whb-busy';
        el.innerHTML = '<div>搬移中，請稍候…</div>';
        document.body.appendChild(el);
        // rAF 之後再 setTimeout(0):只用其中一個,同步的重活會跟這次插入合併進同一幀 → 遮罩根本沒被畫出來。
        requestAnimationFrame(function () {
            setTimeout(function () {
                try { work(); } finally { var e = document.getElementById('afk-whb-busy'); if (e) e.remove(); }
            }, 0);
        });
    }

    // ── sig 索引:等價於核心 _whStackFind(同 sig 取最先出現者·gw 永不合併) ──────
    function buildSigIdx(arr) {
        var m = {};
        for (var i = 0; i < arr.length; i++) {
            var it = arr[i];
            if (!it || it.gw) continue;
            var k = itemSig(it);
            if (!(k in m)) m[k] = it;
        }
        return m;
    }
    function findStack(idx, it) { return (it && !it.gw) ? (idx[itemSig(it)] || null) : null; }
    function addStack(idx, it) { if (it && !it.gw) { var k = itemSig(it); if (!(k in idx)) idx[k] = it; } }
    function uidSet(arr) { var s = {}; for (var i = 0; i < arr.length; i++) if (arr[i] && arr[i].uid != null) s[arr[i].uid] = 1; return s; }

    // ── 批次取出:倉庫 → 背包 ─────────────────────────────────────
    // ⚠️ 一律「掃來源陣列、比對勾選集合」,不可用 uid 當索引(uid → 物品):
    //    實測玩家倉庫存在「兩格共用同一個 uid」的既有損壞(4998 格裡 17 組)。uid 索引只留得下最後一格,
    //    另一格會連同數量一起被 filter 掉＝真實遺失(第一版就是這樣少了 35 件)。
    //    畫面上同 uid 的兩列都會一起打勾,語意就是兩格都要搬 → 逐格處理才對得上。
    function runWithdraw(uids) {
        if (!inTown()) { say('<span class="text-red-400">離開安全區後無法使用倉庫。</span>'); return; }
        var w = loadWarehouse();
        var snap = whTxnSnapshot();
        var sel = {};
        for (var s = 0; s < uids.length; s++) sel[uids[s]] = 1;
        var invIdx = buildSigIdx(player.inv || []);
        var invUids = uidSet(player.inv || []);
        var keep = [], moved = 0, ids = {};
        for (var i = 0; i < w.items.length; i++) {
            var it = w.items[i];
            if (!it || it.uid == null || !sel[it.uid]) { keep.push(it); continue; }
            // 比照核心 whWithdraw:uid 與背包撞號才換發;清掉廢品暫態旗標;併入同 sig 堆疊
            if (invUids[it.uid]) it.uid = uid();
            invUids[it.uid] = 1;
            _whClearJunkState(it);
            var stack = findStack(invIdx, it);
            if (stack) _whStackAbsorb(stack, it, (it.cnt || 1));
            else { player.inv.push(it); addStack(invIdx, it); }
            ids[it.id] = 1; moved++;
        }
        if (!moved) { say('<span class="text-slate-400">沒有可取出的物品。</span>'); return; }
        w.items = keep;
        if (!whTxnCommit(w, snap)) { refresh(); return; }
        // 🗡️🧰🏺 收集冊:比照核心,只有角色與倉庫都寫入成功才登錄
        for (var id in ids) {
            try { if (typeof registerEquipObtained === 'function') registerEquipObtained(id); } catch (e) {}
            try { if (typeof registerMiscObtained === 'function') registerMiscObtained(id); } catch (e) {}
            try { if (typeof registerRelicObtained === 'function') registerRelicObtained(id); } catch (e) {}
        }
        clear(selWh);
        refresh();
        say('<span class="text-amber-300 font-bold">批次取出：已取出 ' + moved + ' 格到背包。</span>');
    }

    // ── 批次存入:背包 → 倉庫 ─────────────────────────────────────
    function runDeposit(uids) {
        if (!inTown()) { say('<span class="text-red-400">離開安全區後無法使用倉庫。</span>'); return; }
        var w = loadWarehouse();
        var snap = whTxnSnapshot();
        var MAX = whMax();
        var sel = {};
        for (var s = 0; s < uids.length; s++) sel[uids[s]] = 1;
        var whIdx = buildSigIdx(w.items);
        var keep = [], moved = 0, full = false, skipNoStore = 0, skipLock = 0;
        var inv = player.inv || [];
        for (var j = 0; j < inv.length; j++) {
            var it = inv[j];
            if (!it || it.uid == null || !sel[it.uid] || full) { keep.push(it); continue; }
            if (noStore(it.id)) { skipNoStore++; keep.push(it); continue; }
            if (it.lock) { skipLock++; keep.push(it); continue; }          // 鎖定物品需先解鎖(同核心)
            var stack = findStack(whIdx, it);
            if (!stack && w.items.length >= MAX) { full = true; keep.push(it); continue; }   // 滿了就停,其餘留在背包
            if (stack) _whStackAbsorb(stack, it, (it.cnt || 1));
            else { w.items.push(_whClearJunkState(it)); addStack(whIdx, it); }
            moved++;
        }
        if (!moved) {
            say(full ? '<span class="text-red-400">倉庫已滿（上限 ' + MAX + ' 格）。</span>'
                : '<span class="text-slate-400">沒有可存入的物品' + (skipNoStore ? '（' + skipNoStore + ' 項不可存入）' : '') + '。</span>');
            return;
        }
        player.inv = keep;
        if (!whTxnCommit(w, snap)) { refresh(); return; }
        clear(selInv);
        refresh();
        say('<span class="text-cyan-300 font-bold">批次存入：已存入 ' + moved + ' 格'
            + (full ? '（倉庫已滿，其餘未存入）' : '')
            + (skipNoStore ? '，' + skipNoStore + ' 項不可存入已略過' : '')
            + (skipLock ? '，' + skipLock + ' 項鎖定中已略過' : '') + '。</span>');
    }

    function refresh() {
        try { renderTabs(true); } catch (e) {}
        try { updateUI(); } catch (e) {}
        try { renderWarehouseNPC(document.getElementById('interaction-content')); } catch (e) {}
    }

    // ── UI ────────────────────────────────────────────────────────
    function css() {
        if (document.getElementById('afk-whb-css')) return;
        var s = document.createElement('style'); s.id = 'afk-whb-css';
        s.textContent = [
            '#afk-whb-toggle.on{background:#0e7490 !important;color:#cffafe !important;border-color:#22d3ee !important;}',
            '.afk-whb-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;padding:5px 7px;',
            '  background:#0b1220;border:1px solid #334155;border-radius:7px;font-size:12px;color:#cbd5e1;}',
            '.afk-whb-bar button{background:#1e293b;border:1px solid #475569;color:#e2e8f0;border-radius:6px;',
            '  padding:3px 9px;font-size:12px;font-weight:bold;cursor:pointer;font-family:inherit;line-height:1.5;}',
            '.afk-whb-bar button:hover{background:#273449;}',
            '.afk-whb-bar button:disabled{opacity:.45;cursor:not-allowed;}',
            '.afk-whb-go{background:#0e7490 !important;border-color:#0891b2 !important;color:#cffafe !important;}',
            '.afk-whb-cnt{color:#fcd34d;font-weight:bold;}',
            /* 勾選框用 ::before 畫,不往幾千列插 DOM(重繪成本會直接翻倍) */
            '.afk-whb-mode [data-tip-uid]::before{content:"☐ ";color:#94a3b8;font-weight:bold;}',
            '.afk-whb-mode [data-tip-uid].afk-whb-on::before{content:"☑ ";color:#22d3ee;}',
            '.afk-whb-mode [data-tip-uid].afk-whb-on{background:rgba(14,116,144,.45) !important;border-color:#22d3ee !important;}',
            '.afk-whb-mode [data-tip-uid].afk-whb-no{opacity:.4;}',
            '.afk-whb-mode [data-tip-uid].afk-whb-no::before{content:"— ";}',
            /* 搬移中遮罩:蓋住整個畫面才擋得住「以為沒反應又多點幾下」 */
            '#afk-whb-busy{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;',
            '  background:rgba(2,6,23,.72);}',
            '#afk-whb-busy>div{padding:14px 22px;border-radius:10px;background:#0b1220;border:1px solid #0891b2;',
            '  color:#cffafe;font-size:15px;font-weight:bold;}'
        ].join('');
        (document.head || document.documentElement).appendChild(s);
    }

    // 這一列能不能搬(存入側:不可存倉的排除;取出側全部可搬)
    function rowItem(src, u) {
        try {
            if (src === 'wh') { var w = loadWarehouse(); return (w.items || []).find(function (x) { return x && String(x.uid) === String(u); }) || null; }
            return ((player && player.inv) || []).find(function (x) { return x && String(x.uid) === String(u); }) || null;
        } catch (e) { return null; }
    }

    function eachRow(host, fn) {
        if (!host) return;
        var rows = host.querySelectorAll('[data-tip-uid]');
        for (var i = 0; i < rows.length; i++) fn(rows[i], rows[i].getAttribute('data-tip-uid'));
    }

    function paint() {
        var pairs = [['wh-inv-list', selInv], ['wh-store-list', selWh]];
        for (var p = 0; p < pairs.length; p++) {
            var host = document.getElementById(pairs[p][0]); if (!host) continue;
            host.classList.toggle('afk-whb-mode', _batch);
            var sel = pairs[p][1];
            eachRow(host, function (row, u) { row.classList.toggle('afk-whb-on', !!sel[u]); });
        }
        bars();
    }

    // 存入側:不可存倉的列標成不可選(避免全選勾一堆搬不動的)
    function markNoStore() {
        var host = document.getElementById('wh-inv-list'); if (!host || !_batch) return;
        var inv = (player && player.inv) || [], map = {};
        for (var i = 0; i < inv.length; i++) if (inv[i] && inv[i].uid != null) map[inv[i].uid] = inv[i];
        eachRow(host, function (row, u) { var it = map[u]; if (it && noStore(it.id)) row.classList.add('afk-whb-no'); });
    }

    function selectAll(side) {
        var host = document.getElementById(side === 'wh' ? 'wh-store-list' : 'wh-inv-list');
        var sel = side === 'wh' ? selWh : selInv;
        eachRow(host, function (row, u) { if (!row.classList.contains('afk-whb-no')) sel[u] = 1; });
        paint();
    }

    function bars() {
        var defs = [
            { id: 'wh-inv-list', side: 'inv', sel: selInv, act: '存入', cls: 'afk-whb-go' },
            { id: 'wh-store-list', side: 'wh', sel: selWh, act: '取出', cls: 'afk-whb-go' }
        ];
        for (var i = 0; i < defs.length; i++) {
            var d = defs[i];
            var list = document.getElementById(d.id); if (!list) continue;
            var bar = document.getElementById('afk-whb-bar-' + d.side);
            if (!_batch) { if (bar) bar.remove(); continue; }
            if (!bar) {
                bar = document.createElement('div');
                bar.id = 'afk-whb-bar-' + d.side;
                bar.className = 'afk-whb-bar';
                list.parentNode.insertBefore(bar, list);
            }
            var listed = 0, selectable = 0;
            eachRow(list, function (row) { listed++; if (!row.classList.contains('afk-whb-no')) selectable++; });
            var cnt = n(d.sel);
            bar.innerHTML = '';
            var mk = function (txt, cls, on, dis) {
                var b = document.createElement('button');
                b.type = 'button'; b.textContent = txt; if (cls) b.className = cls;
                b.disabled = !!dis; b.addEventListener('click', on); bar.appendChild(b); return b;
            };
            mk('全選此清單 (' + selectable + ')', '', (function (side) { return function () { selectAll(side); }; })(d.side), !selectable);
            mk('清除', '', (function (sel) { return function () { clear(sel); paint(); }; })(d.sel), !cnt);
            var lab = document.createElement('span');
            // 面板抬頭寫的是「點倉庫物品＝取出」,批次模式下語意相反 → 沒勾東西時就地講清楚
            lab.innerHTML = cnt ? ('已勾 <span class="afk-whb-cnt">' + cnt + '</span> 格')
                : '<span style="color:#94a3b8;">點清單＝勾選（不會搬走）</span>';
            bar.appendChild(lab);
            mk('批次' + d.act + ' ▶', d.cls, (function (side, sel, act) {
                return function () {
                    var uids = []; for (var k in sel) if (sel[k]) uids.push(k);
                    if (!uids.length) return;
                    busy(function () { (side === 'wh' ? runWithdraw : runDeposit)(uids); });
                };
            })(d.side, d.sel, d.act), !cnt);
        }
    }

    // 批次模式下:點清單=勾選,不觸發核心的 whDeposit/whWithdraw(inline onclick 要用 capture 才擋得住)
    function bindList(host) {
        if (!host || host.dataset.afkWhb) return;
        host.dataset.afkWhb = '1';   // 容器每次重繪都換新的 → 旗標跟著消失,不會重複綁
        host.addEventListener('click', function (e) {
            if (!_batch) return;
            var cell = e.target && e.target.closest ? e.target.closest('[data-tip-uid]') : null;
            if (!cell || !host.contains(cell)) return;
            e.preventDefault(); e.stopPropagation();
            if (e.stopImmediatePropagation) e.stopImmediatePropagation();
            if (cell.classList.contains('afk-whb-no')) return;   // 不可存倉的列不給勾
            var sel = cell.getAttribute('data-tip-src') === 'wh' ? selWh : selInv;
            var u = cell.getAttribute('data-tip-uid');
            if (sel[u]) delete sel[u]; else sel[u] = 1;
            cell.classList.toggle('afk-whb-on', !!sel[u]);
            bars();
        }, true);
    }

    function injectToggle() {
        var anchor = document.querySelector('button[onclick*="sortWarehouse"]');
        if (!anchor || document.getElementById('afk-whb-toggle')) return;
        var b = document.createElement('button');
        b.id = 'afk-whb-toggle';
        b.type = 'button';
        b.textContent = '🗂️ 批次';
        b.className = 'btn px-4 text-sm font-bold h-8 inline-flex items-center justify-center';
        b.title = '批次模式：點清單只勾選不搬移，勾完按「批次存入／取出」一次搬完（整疊）。搬幾百格也只存檔一次，比一件一件點快得多。';
        b.setAttribute('style', 'background: linear-gradient(135deg, #164e63 0%, #0e7490 28%, #0c3f52 52%, #0891b2 76%, #082f3d 100%); color: #cffafe; border-color: #06b6d4;');
        if (_batch) b.classList.add('on');
        b.addEventListener('click', function () {
            _batch = !_batch;
            if (!_batch) { clear(selInv); clear(selWh); }
            b.classList.toggle('on', _batch);
            paint(); markNoStore(); bars();
        });
        anchor.parentNode.insertBefore(b, anchor.nextSibling);
    }

    // 開關關掉(或玩家在面板上關掉)→ 收乾淨注入的 UI,讓倉庫回到原版:點一下就直接搬
    function teardown() {
        _batch = false; clear(selInv); clear(selWh);
        var t = document.getElementById('afk-whb-toggle'); if (t) t.remove();
        ['afk-whb-bar-inv', 'afk-whb-bar-wh'].forEach(function (id) { var b = document.getElementById(id); if (b) b.remove(); });
        ['wh-inv-list', 'wh-store-list'].forEach(function (id) {
            var h = document.getElementById(id); if (!h) return;
            h.classList.remove('afk-whb-mode');
            eachRow(h, function (row) { row.classList.remove('afk-whb-on'); row.classList.remove('afk-whb-no'); });
        });
    }

    function afterRender() {
        if (!document.getElementById('wh-inv-list')) return;   // 倉庫面板不在畫面上
        if (!on()) { teardown(); return; }                     // 🎚️ 關掉＝透明放行原版行為
        css();
        injectToggle();
        bindList(document.getElementById('wh-inv-list'));
        bindList(document.getElementById('wh-store-list'));
        markNoStore();
        paint();
    }

    var _render = window.renderWarehouseNPC;
    window.renderWarehouseNPC = function () {
        var r = _render.apply(this, arguments);
        try { afterRender(); } catch (e) { try { console.warn('[AFK-whbatch] afterRender', e); } catch (e2) {} }
        return r;
    };

    // 已在檔頭 register(必須早於第一次 enabled(),見檔頭說明)
    try { console.log('[AFK-whbatch] hooks OK — 倉庫批次存取已掛上（預設關，於「🎚️ 外掛」開啟）。'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_ITEMS_ECONOMY:afk-whbatch.js]', e);
    }
    }

    return {
        MODULES: MODULES,
        count: MODULES.length
    };
});
