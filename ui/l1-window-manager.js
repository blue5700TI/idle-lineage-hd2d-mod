/**
 * ui/l1-window-manager.js — 《放置天堂 HD-2D》v4.0 經典 PC 領域化多視窗管理器
 *
 * - 桌機啟用 html.l1-v4-client 全螢幕經典客戶端多視窗模式（判準見 shouldUseDesktopClient：與 afk-mobile 同一條，觸控平板／手機橫拿不啟用）
 * - 依原廠 10 格金磚與領域劃分系統化組織為 9 大領域視窗＋1 系統選單（廢除雜湊工作台大鍋飯）：
 *   1. stats     角色狀態（含改名、經典／城主徽章、並排裝備／技能捷徑）
 *   2. equip     角色裝備（裝備紙娃娃 / 配裝比較 / 強化試算）
 *   3. bag       背包與鍛造（武器 / 防具 / 道具＋搜尋框 #afk-isearch / 連衝強化 / 整理清倉）
 *   4. skill     技能與魔法（附自動施放捷徑）
 *   5. community 隊伍・血盟・社交（隊伍與夥伴＋戰術指揮 / 血盟 / 社交競技）
 *   6. journal   戰績與收益（本圖統計 / 掛機總覽 / 離線紀錄）
 *   7. codex     收藏與圖鑑大典（四大收集冊、遺物整理、掉落查詢、小百科、木人場、賽狗場）
 *   8. assistant 遊戲助手與診斷（即時建議、風險預警、儲存診斷）
 *   9. settings  掛機與系統設定（掛機自動化 / 智慧掛機 / 魔改沙盒 / 系統與外掛）
 *  10. system    系統選單與存檔（立即存檔、存檔保險箱、整包備份、魔改總控台、切回放置／選角）
 * - 不符桌機判準（含縮窄視窗）時自動無損歸回原版 DOM 容器（含 #afk-isearch），不破壞手機相容版面
 * - UMD 雙掛載（window.L1_WIN_MGR ＋ module.exports），純邏輯可供單元測試直接驗證
 */
(function (root, factory) {
  try {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) {
      module.exports = api;
    }
    if (root && typeof window !== 'undefined') {
      root.L1_WIN_MGR = api;
    }
  } catch (e) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[l1-window-manager] init error:', e);
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  var POS_STORAGE_KEY = 'l1_v4_win_pos_v1';
  var DESKTOP_MIN_W = 769;
  var DOCK_CLEAR_H = 186;
  var BASE_Z = 32;

  var WINDOW_DEFS = [
    {
      id: 'stats',
      title: '角色狀態',
      width: 426,
      height: 556,
      anchor: 'left',
      offsetX: 16,
      offsetY: 50,
      domTargets: ['tab-stats'],
      hasRoleBanner: true,
      tools: [
        { label: '並排裝備 (Alt+E)', action: 'openEquip' },
        { label: '技能與魔法 (Alt+S)', action: 'openSkill' },
      ],
    },
    {
      id: 'equip',
      title: '角色裝備',
      width: 448,
      height: 560,
      anchor: 'right',
      offsetX: 16,
      offsetY: 50,
      subTabs: [
        { id: 'paperdoll', label: '裝備紙娃娃', domId: 'tab-equip' },
        { id: 'sim_ab', label: '配裝比較', wbSection: 'sim', wbOpts: { subTab: 'ab', hideSimSubTabs: true } },
        { id: 'sim_calc', label: '強化試算', wbSection: 'sim', wbOpts: { subTab: 'calc', hideSimSubTabs: true } },
      ],
      tools: [
        { label: '並排角色狀態 (Alt+A)', action: 'openStats' },
        { label: '背包與鍛造 (Alt+I)', action: 'openBag' },
      ],
    },
    {
      id: 'bag',
      title: '背包與鍛造',
      width: 468,
      height: 566,
      anchor: 'right',
      offsetX: 16,
      offsetY: 50,
      hasSearchSlot: true,
      subTabs: [
        { id: 'weapons', label: '武器', domId: 'tab-weapons', showSearch: true },
        { id: 'armors', label: '防具', domId: 'tab-armors', showSearch: true },
        { id: 'items', label: '道具', domId: 'tab-items', showSearch: true },
        { id: 'enhance', label: '連衝強化', wbSection: 'enhance' },
        { id: 'clean', label: '整理清倉', wbSection: 'bag' },
      ],
      tools: [
        { label: '裝備紙娃娃', action: 'openEquip' },
        { label: '並排倉庫', action: 'openWarehouse' },
        { label: '自動販賣', action: 'openAutoSell' },
        { label: '廢品標記', action: 'openJunkMgr' },
      ],
    },
    {
      id: 'skill',
      title: '技能與魔法',
      width: 426,
      height: 520,
      anchor: 'left',
      offsetX: 46,
      offsetY: 54,
      domTargets: ['tab-skill'],
      tools: [
        { label: '自動施放設定', action: 'openSettingsAuto' },
      ],
    },
    {
      id: 'community',
      title: '隊伍・血盟・社交',
      width: 468,
      height: 548,
      anchor: 'left',
      offsetX: 16,
      offsetY: 50,
      subTabs: [
        { id: 'squad', label: '隊伍與夥伴', domId: 'squad-panel' },
        { id: 'clan', label: '血盟', domId: 'tab-clan', renderFn: 'renderClanTab' },
        { id: 'pvp', label: '社交競技', domId: 'tab-pvp', renderFn: 'renderPvpTab' },
      ],
    },
    {
      id: 'journal',
      title: '戰績與收益',
      width: 520,
      height: 548,
      anchor: 'center',
      offsetX: -20,
      offsetY: 50,
      subTabs: [
        { id: 'audit', label: '本圖統計', domId: 'tab-audit', renderFn: 'renderAuditTab' },
        { id: 'analytics', label: '掛機總覽', wbSection: 'analytics' },
        { id: 'history', label: '離線紀錄', customRender: 'history' },
      ],
      tools: [
        { label: '立即存檔', action: 'saveNow' },
      ],
    },
    {
      id: 'codex',
      title: '收藏與圖鑑大典',
      width: 500,
      height: 472,
      anchor: 'center',
      offsetX: 0,
      offsetY: 56,
      customKind: 'codex',
    },
    {
      id: 'assistant',
      title: '遊戲助手與診斷',
      width: 446,
      height: 480,
      anchor: 'right',
      offsetX: 28,
      offsetY: 54,
      customKind: 'assistant',
      tools: [
        { label: '重新診斷', action: 'refreshAssistant' },
        { label: '存檔保險箱', action: 'openVault' },
      ],
    },
    {
      id: 'settings',
      title: '掛機與系統設定',
      width: 500,
      height: 560,
      anchor: 'right',
      offsetX: 24,
      offsetY: 50,
      subTabs: [
        { id: 'auto', label: '掛機自動化', domId: 'tab-automation' },
        { id: 'smartafk', label: '智慧掛機', wbSection: 'smartafk' },
        { id: 'sandbox', label: '魔改沙盒', wbSection: 'sandbox' },
        { id: 'plugins', label: '系統與外掛', customRender: 'plugins' },
      ],
    },
    {
      id: 'system',
      title: '系統選單與存檔',
      width: 360,
      height: 416,
      anchor: 'center',
      offsetX: 0,
      offsetY: 64,
      customKind: 'system',
    },
  ];

  var DEF_MAP = {};
  for (var di = 0; di < WINDOW_DEFS.length; di++) {
    DEF_MAP[WINDOW_DEFS[di].id] = WINDOW_DEFS[di];
  }

  // 原版 switchTab 對應目標視窗與子頁籤
  var TAB_TO_WINDOW = {
    stats: { winId: 'stats' },
    equip: { winId: 'equip', subTab: 'paperdoll' },
    weapons: { winId: 'bag', subTab: 'weapons' },
    armors: { winId: 'bag', subTab: 'armors' },
    items: { winId: 'bag', subTab: 'items' },
    skill: { winId: 'skill' },
    clan: { winId: 'community', subTab: 'clan' },
    pvp: { winId: 'community', subTab: 'pvp' },
    audit: { winId: 'journal', subTab: 'audit' },
    automation: { winId: 'settings', subTab: 'auto' },
  };

  // 向後相容工作台與舊視窗別名路由表
  var WORKBENCH_ALIAS = {
    bag: { winId: 'bag', subTab: 'clean' },
    enhance: { winId: 'bag', subTab: 'enhance' },
    sim: { winId: 'equip', subTab: 'sim_ab' },
    sim_ab: { winId: 'equip', subTab: 'sim_ab' },
    sim_calc: { winId: 'equip', subTab: 'sim_calc' },
    analytics: { winId: 'journal', subTab: 'analytics' },
    smartafk: { winId: 'settings', subTab: 'smartafk' },
    sandbox: { winId: 'settings', subTab: 'sandbox' },
    squad: { winId: 'community', subTab: 'squad' },
  };

  function resolveWindowTarget(id, subTab) {
    if (id === 'workbench') {
      var mapped = WORKBENCH_ALIAS[subTab || 'bag'] || { winId: 'bag', subTab: 'clean' };
      return { winId: mapped.winId, subTab: mapped.subTab };
    }
    if (id === 'social') {
      if (subTab === 'audit') return { winId: 'journal', subTab: 'audit' };
      return { winId: 'community', subTab: subTab === 'pvp' ? 'pvp' : 'clan' };
    }
    if (id === 'squad') {
      return { winId: 'community', subTab: 'squad' };
    }
    return { winId: id, subTab: subTab };
  }

  /**
   * 純函式：將視窗座標夾在可用舞台四邊之內（確保標題列永遠可拖曳、不掉出畫面）
   */
  function clampWindowRect(rect, viewport) {
    var vw = Math.max(320, Math.floor((viewport && viewport.width) || 1280));
    var vh = Math.max(240, Math.floor((viewport && viewport.height) || 614));
    var w = Math.min(Math.max(280, Math.floor(rect.width || 420)), Math.max(280, vw - 16));
    var h = Math.min(Math.max(200, Math.floor(rect.height || 480)), Math.max(200, vh - 14));
    var maxX = Math.max(6, vw - w - 6);
    var maxY = Math.max(6, vh - h - 6);
    var x = Math.min(maxX, Math.max(6, Math.floor(rect.x || 0)));
    var y = Math.min(maxY, Math.max(6, Math.floor(rect.y || 0)));
    return { x: x, y: y, width: w, height: h };
  }

  /**
   * 純函式：依視窗定義與視口尺寸計算預設擺位（靠左／靠右／置中；同側的視窗會撞位，開窗時由 placeBesideOpenWindows 錯開）
   */
  function computeDefaultRect(def, viewport) {
    var vw = Math.max(320, Math.floor((viewport && viewport.width) || 1280));
    var vh = Math.max(240, Math.floor((viewport && viewport.height) || 614));
    var w = Math.min(def.width || 420, vw - 24);
    var h = Math.min(def.height || 500, vh - 20);
    var x = def.offsetX || 16;
    if (def.anchor === 'right') {
      x = vw - w - (def.offsetX || 16);
    } else if (def.anchor === 'center') {
      x = Math.floor((vw - w) / 2) + (def.offsetX || 0);
    }
    var y = def.offsetY != null ? def.offsetY : 50;
    return clampWindowRect({ x: x, y: y, width: w, height: h }, { width: vw, height: vh });
  }

  function overlapArea(a, b) {
    var ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    var oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return ox > 0 && oy > 0 ? ox * oy : 0;
  }

  /**
   * 純函式：開窗時決定擺位。預設位置沒被已開視窗蓋住就用預設；被蓋住就依序試
   * 「貼在已開視窗左邊／右邊」與階梯錯位，取重疊面積最小者（同分取先試的）。
   * 裝備與背包預設都靠右，不錯開會整個疊在一起（12/11 實測）。
   */
  function placeBesideOpenWindows(def, viewport, occupied) {
    var base = computeDefaultRect(def, viewport);
    if (!occupied || !occupied.length) return base;
    var GAP = 8;
    var cands = [base];
    for (var i = 0; i < occupied.length; i++) {
      var o = occupied[i];
      cands.push({ x: o.x - base.width - GAP, y: base.y, width: base.width, height: base.height });
      cands.push({ x: o.x + o.width + GAP, y: base.y, width: base.width, height: base.height });
    }
    for (var k = 1; k <= 4; k++) {
      cands.push({ x: base.x - 36 * k, y: base.y + 30 * k, width: base.width, height: base.height });
    }
    var best = base;
    var bestCost = Infinity;
    for (var c = 0; c < cands.length; c++) {
      var r = clampWindowRect(cands[c], viewport);
      var cost = 0;
      for (var j = 0; j < occupied.length; j++) cost += overlapArea(r, occupied[j]);
      if (cost < bestCost) { best = r; bestCost = cost; }
    }
    return best;
  }

  /**
   * 純函式：視窗狀態儲存庫（支援多窗並排、置頂、縮小、Esc 逐層關與位置記憶）
   */
  function createWindowStateStore(defs, storage) {
    var map = {};
    var order = [];
    var zCounter = BASE_Z;
    var savedPos = {};

    if (storage && typeof storage.getItem === 'function') {
      try {
        var raw = storage.getItem(POS_STORAGE_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') savedPos = parsed;
        }
      } catch (e) {}
    }

    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      map[d.id] = {
        id: d.id,
        open: false,
        minimized: false,
        zIndex: BASE_Z,
        subTab: d.subTabs && d.subTabs.length ? d.subTabs[0].id : null,
        pos: savedPos[d.id] && typeof savedPos[d.id].x === 'number'
          ? { x: savedPos[d.id].x, y: savedPos[d.id].y }
          : null,
        // 開窗當下算出的避讓位置：只用到這次關窗為止、不寫入位置記憶（別的視窗開關時才不會跟著跳）
        autoPos: null,
      };
    }

    function persist() {
      if (!storage || typeof storage.setItem !== 'function') return;
      try {
        var out = {};
        for (var k in map) {
          if (Object.prototype.hasOwnProperty.call(map, k) && map[k].pos) {
            out[k] = { x: Math.floor(map[k].pos.x), y: Math.floor(map[k].pos.y) };
          }
        }
        storage.setItem(POS_STORAGE_KEY, JSON.stringify(out));
      } catch (e) {}
    }

    function focus(id) {
      var st = map[id];
      if (!st) return null;
      zCounter += 1;
      st.zIndex = zCounter;
      order = order.filter(function (x) { return x !== id; });
      if (st.open && !st.minimized) order.push(id);
      return st;
    }

    function open(id, subTab) {
      var st = map[id];
      if (!st) return null;
      st.open = true;
      st.minimized = false;
      if (subTab) st.subTab = subTab;
      return focus(id);
    }

    function close(id) {
      var st = map[id];
      if (!st) return null;
      st.open = false;
      st.minimized = false;
      st.autoPos = null;
      order = order.filter(function (x) { return x !== id; });
      return st;
    }

    function toggle(id, subTab) {
      var st = map[id];
      if (!st) return null;
      if (st.open && !st.minimized && (!subTab || st.subTab === subTab)) {
        return close(id);
      }
      return open(id, subTab);
    }

    function minimize(id) {
      var st = map[id];
      if (!st || !st.open) return null;
      st.minimized = true;
      order = order.filter(function (x) { return x !== id; });
      return st;
    }

    function closeTopmost() {
      if (!order.length) return null;
      var topId = order[order.length - 1];
      close(topId);
      return topId;
    }

    function closeAll() {
      var closed = [];
      for (var k in map) {
        if (Object.prototype.hasOwnProperty.call(map, k) && map[k].open) {
          map[k].open = false;
          map[k].minimized = false;
          map[k].autoPos = null;
          closed.push(k);
        }
      }
      order = [];
      return closed;
    }

    function setPos(id, x, y) {
      var st = map[id];
      if (!st) return;
      st.pos = { x: Math.floor(x), y: Math.floor(y) };
      persist();
    }

    function resetPositions() {
      for (var k in map) {
        if (Object.prototype.hasOwnProperty.call(map, k)) {
          map[k].pos = null;
          map[k].autoPos = null;
        }
      }
      persist();
    }

    function getState(id) { return map[id] || null; }
    function getTopId() { return order.length ? order[order.length - 1] : null; }
    function getOpenIds() {
      var out = [];
      for (var k in map) {
        if (Object.prototype.hasOwnProperty.call(map, k) && map[k].open && !map[k].minimized) {
          out.push(k);
        }
      }
      return out;
    }
    function getMinimizedIds() {
      var out = [];
      for (var k in map) {
        if (Object.prototype.hasOwnProperty.call(map, k) && map[k].open && map[k].minimized) {
          out.push(k);
        }
      }
      return out;
    }

    return {
      open: open,
      close: close,
      toggle: toggle,
      focus: focus,
      minimize: minimize,
      closeTopmost: closeTopmost,
      closeAll: closeAll,
      setPos: setPos,
      resetPositions: resetPositions,
      getState: getState,
      getTopId: getTopId,
      getOpenIds: getOpenIds,
      getMinimizedIds: getMinimizedIds,
    };
  }

  // ── 瀏覽器端實作 ──
  var store = null;
  var activeDesktop = false;
  var layerEl = null;
  var trayEl = null;
  var winEls = {};
  var origAnchors = {};
  var wbMountedByWin = {};
  var listeners = [];
  var switchTabWrapped = false;
  var origSwitchTab = null;
  var assistLevel = 'none';
  var assistCount = 0;
  var assistTimer = null;
  var editingRoleName = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function emitChange() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](); } catch (e) {}
    }
  }

  function getStageViewport() {
    var vw = typeof window !== 'undefined' ? (window.innerWidth || 1280) : 1280;
    var vh = typeof window !== 'undefined' ? Math.max(300, (window.innerHeight || 800) - DOCK_CLEAR_H) : 614;
    return { width: vw, height: vh };
  }

  /**
   * 純函式：要不要啟用桌機全螢幕客戶端。
   * 手機判準與 afk-mobile.js 的 detectMobile() 同一條（寬 ≥1024 且非行動 UA → 桌機；否則觸控／行動 UA／寬 ≤820 → 手機），
   * 兩邊不一致時，平板直拿與手機橫拿會兩套版面同時套上（820×1180 實測：畫面混搭、日誌空白）。
   * 刻意自己判、不讀 body.m-mobile：afk-mobile 可被玩家關掉，殼不能跟著改變行為（CLAUDE.md 基礎設施原則）。
   */
  function shouldUseDesktopClient(env) {
    env = env || {};
    if (env.shellOff) return false;   // 玩家在外掛開關關掉「全螢幕客戶端版面」（逃生門）→ 一律走原本版面
    var w = Number(env.width) || 0;
    if (w < DESKTOP_MIN_W) return false;
    var mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(String(env.userAgent || ''));
    if (w >= 1024 && !mobileUa) return true;
    return !(env.coarsePointer || mobileUa || w <= 820);
  }

  function isDesktopMode() {
    if (typeof window === 'undefined') return false;
    var coarse = false;
    try { coarse = !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches); } catch (e) {}
    // afk-toggles 是不可停用的地基（載入序第一），讀它不違反「基礎設施不依賴可關外掛」；讀不到一律當開啟
    var shellOff = false;
    try { shellOff = !!(window.AFK_TOGGLES && !window.AFK_TOGGLES.enabled('v4shell')); } catch (e) {}
    return shouldUseDesktopClient({
      shellOff: shellOff,
      width: window.innerWidth || 0,
      coarsePointer: coarse,
      userAgent: (typeof navigator !== 'undefined' && navigator.userAgent) || '',
    });
  }

  function getLivePlayer() {
    try {
      if (typeof player !== 'undefined' && player) return player;
    } catch (e) {}
    return (typeof window !== 'undefined' && window.player) ? window.player : null;
  }

  function saveOrigAnchor(el) {
    if (!el || !el.id || origAnchors[el.id]) return;
    origAnchors[el.id] = {
      parent: el.parentNode,
      nextSibling: el.nextSibling,
    };
  }

  function restoreAllNodes() {
    var ids = Object.keys(origAnchors);
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var el = document.getElementById(id);
      var info = origAnchors[id];
      if (!el || !info || !info.parent) continue;
      try {
        if (info.nextSibling && info.nextSibling.parentNode === info.parent) {
          info.parent.insertBefore(el, info.nextSibling);
        } else {
          info.parent.appendChild(el);
        }
      } catch (e) {}
    }
    var tabIds = ['tab-stats', 'tab-equip', 'tab-skill', 'tab-weapons', 'tab-armors', 'tab-items', 'tab-audit', 'tab-pvp', 'tab-clan', 'tab-automation'];
    for (var ti = 0; ti < tabIds.length; ti++) {
      var tn = document.getElementById(tabIds[ti]);
      if (tn) tn.classList.toggle('hidden', tabIds[ti] !== 'tab-stats');
    }
    if (document.body) {
      var bc = document.body.classList;
      if (!bc.contains('mview-left') && !bc.contains('mview-center') && !bc.contains('mview-right')) {
        bc.add('mview-center');
      }
    }
  }

  function unmountWinWorkbench(winId) {
    if (!winId || !wbMountedByWin[winId]) return;
    var winEl = winEls[winId];
    var slot = winEl ? winEl.querySelector('.l1-win-wb-slot') : null;
    if (slot) {
      if (window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.unmountSection === 'function') {
        try { window.MOD_WORKBENCH.unmountSection(slot); } catch (e) {}
      }
      slot.classList.add('hidden');
      slot.innerHTML = '';
    }
    delete wbMountedByWin[winId];
  }

  function unmountAllWorkbenches() {
    var keys = Object.keys(wbMountedByWin);
    for (var i = 0; i < keys.length; i++) unmountWinWorkbench(keys[i]);
  }

  function mountWinWorkbench(winId, sectionKey, opts) {
    var winEl = winEls[winId];
    if (!winEl) return;
    var slot = winEl.querySelector('.l1-win-wb-slot');
    if (!slot) return;
    slot.classList.remove('hidden');
    if (!window.MOD_WORKBENCH || typeof window.MOD_WORKBENCH.mountSection !== 'function') {
      slot.innerHTML = '<div class="l1-win-empty">功能模組載入中…</div>';
      return;
    }
    var finalOpts = Object.assign({ compact: false, showExpandBtn: false }, opts || {});
    if (sectionKey === 'enhance') {
      finalOpts.onNavigate = function (nextSec, nextOpts) {
        if (nextSec === 'sim') {
          openWindow('equip', nextOpts && nextOpts.subTab === 'calc' ? 'sim_calc' : 'sim_ab');
        }
      };
    }
    try {
      window.MOD_WORKBENCH.mountSection(sectionKey, slot, finalOpts);
      wbMountedByWin[winId] = sectionKey;
    } catch (e) {
      slot.innerHTML = '<div class="l1-win-empty">工作台分頁載入失敗，請點選「完整大窗展開」。</div>';
    }
  }

  function buildCodexHtml() {
    return [
      '<div class="l1-codex-section">',
      '  <div class="l1-codex-hd">四大收集冊與遺物整理</div>',
      '  <div class="l1-codex-grid">',
      '    <button type="button" class="l1-codex-card" data-codex="equip"><strong>裝備收集冊</strong><span>檢視裝備圖鑑與收集加成</span></button>',
      '    <button type="button" class="l1-codex-card" data-codex="misc"><strong>道具收集冊</strong><span>檢視雜物與材料收集進度</span></button>',
      '    <button type="button" class="l1-codex-card" data-codex="card"><strong>怪物卡片冊</strong><span>瀏覽變身與怪物卡片收藏</span></button>',
      '    <button type="button" class="l1-codex-card" data-codex="relic"><strong>遺物收集冊</strong><span>檢視遺物能力與收錄清單</span></button>',
      '    <button type="button" class="l1-codex-card" data-codex="relicbatch"><strong>遺物批次整理</strong><span>一鍵保留最佳詞綴並清理重複</span></button>',
      '  </div>',
      '</div>',
      '<div class="l1-codex-section">',
      '  <div class="l1-codex-hd">亞丁資料庫與查詢</div>',
      '  <div class="l1-codex-grid">',
      '    <button type="button" class="l1-codex-card" data-codex="dex"><strong>怪物與掉落查詢</strong><span>搜尋地圖怪物、掉率與黑市行情</span></button>',
      '    <button type="button" class="l1-codex-card" data-codex="wiki"><strong>亞丁小百科</strong><span>職業魔法、套裝、試煉與系統指南</span></button>',
      '  </div>',
      '</div>',
      '<div class="l1-codex-section">',
      '  <div class="l1-codex-hd">演武試煉與休閒娛樂</div>',
      '  <div class="l1-codex-grid">',
      '    <button type="button" class="l1-codex-card" data-codex="training"><strong>木人修鍊場</strong><span>實戰 DPS 與命中測試場地</span></button>',
      '    <button type="button" class="l1-codex-card" data-codex="dograce"><strong>奇岩賽狗場</strong><span>經典休閒小遊戲與賠率下注</span></button>',
      '  </div>',
      '</div>',
    ].join('');
  }

  function clickFirstAvailable(ids) {
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && typeof el.click === 'function') {
        el.click();
        return true;
      }
    }
    return false;
  }

  function triggerCodexAction(kind) {
    try {
      if (kind === 'equip' && typeof window.collectionOpenEquip === 'function') return window.collectionOpenEquip();
      if (kind === 'misc' && typeof window.collectionOpenMisc === 'function') return window.collectionOpenMisc();
      if (kind === 'card' && typeof window.collectionOpenCard === 'function') return window.collectionOpenCard();
      if (kind === 'relic' && typeof window.collectionOpenRelic === 'function') return window.collectionOpenRelic();
      if (kind === 'relicbatch') {
        if (window.AFK_RELICBATCH && typeof window.AFK_RELICBATCH.open === 'function') return window.AFK_RELICBATCH.open();
        return clickFirstAvailable(['m-afk-nav-relicbatch', 'rb-open']);
      }
      if (kind === 'dex') {
        if (clickFirstAvailable(['m-afk-nav-dex', 'm-dex-open'])) return true;
        if (window.AFK_DEX_API && typeof window.AFK_DEX_API.goto === 'function') return window.AFK_DEX_API.goto({});
      }
      if (kind === 'wiki') {
        if (clickFirstAvailable(['m-afk-nav-wiki', 'm-wiki-open'])) return true;
        if (window.AFK_WIKI_API && typeof window.AFK_WIKI_API.goto === 'function') return window.AFK_WIKI_API.goto({});
      }
      if (kind === 'training') return clickFirstAvailable(['m-afk-nav-train']);
      if (kind === 'dograce') return clickFirstAvailable(['m-afk-nav-dograce']);
    } catch (e) {
      if (console && console.warn) console.warn('[l1-win] codex action error:', kind, e);
    }
    return false;
  }

  function triggerAfkSettingsItem(matchText) {
    if (!window.AFK_SETTINGS || !Array.isArray(window.AFK_SETTINGS._items)) return false;
    for (var i = 0; i < window.AFK_SETTINGS._items.length; i++) {
      var it = window.AFK_SETTINGS._items[i];
      if (it && String(it.label || '').indexOf(matchText) >= 0 && typeof it.onClick === 'function') {
        it.onClick();
        return true;
      }
    }
    return false;
  }

  function renderHistoryBody(slotEl) {
    var histRows = [];
    try {
      if (typeof localStorage !== 'undefined') {
        for (var s = 1; s <= 16; s++) {
          var raw = localStorage.getItem('afk_hist_' + s);
          if (!raw) continue;
          var arr = JSON.parse(raw);
          if (!Array.isArray(arr) || !arr.length) continue;
          var sum = (typeof window.slotSummary === 'function') ? window.slotSummary(s) : null;
          var rName = (sum && (sum.name || sum.cls)) || ('存檔 ' + s);
          arr.slice(-3).forEach(function (entry) {
            histRows.push({ slot: s, role: rName, entry: entry });
          });
        }
      }
    } catch (e) {}
    histRows.sort(function (a, b) {
      var ta = Number((a.entry && (a.entry.to || a.entry.ts || a.entry.end)) || 0);
      var tb = Number((b.entry && (b.entry.to || b.entry.ts || b.entry.end)) || 0);
      return tb - ta;
    });

    var cards = histRows.slice(0, 10).map(function (row) {
      var e = row.entry || {};
      var endTs = Number(e.to || e.ts || e.end || 0);
      var timeStr = endTs ? new Date(endTs).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '最近離線';
      var durMin = Math.round(Number(e.durMs || e.ms || 0) / 60000);
      var expVal = Number(e.exp || 0).toLocaleString();
      var goldVal = Number(e.gold || 0).toLocaleString();
      var mapName = e.mapName || e.map || '未知獵場';
      return '<div class="l1-hist-card">'
        + '<div class="l1-hist-head"><strong>' + esc(row.role) + '</strong><span>' + esc(timeStr) + (durMin > 0 ? (' · ' + durMin + ' 分鐘') : '') + '</span></div>'
        + '<div class="l1-hist-map">獵場：' + esc(mapName) + '</div>'
        + '<div class="l1-hist-gain"><span>EXP +' + esc(expVal) + '</span><span>金幣 +' + esc(goldVal) + '</span></div>'
        + '</div>';
    }).join('');

    slotEl.innerHTML = [
      '<div class="l1-sec-head">',
      '  <strong>離線掛機近期結算（唯讀）</strong>',
      '  <button type="button" class="l1-win-tool-btn" data-hist-full="1">完整比較視窗</button>',
      '</div>',
      '<div class="l1-hist-list">' + (cards || '<div class="l1-win-empty">尚無離線掛機結算紀錄（登出放置後自動紀錄）。</div>') + '</div>',
    ].join('');

    var fullBtn = slotEl.querySelector('[data-hist-full]');
    if (fullBtn) {
      fullBtn.addEventListener('click', function () {
        triggerAfkSettingsItem('離線');
      });
    }
  }

  function renderPluginsBody(slotEl) {
    var modToggles = [];
    if (window.AFK_TOGGLES && typeof window.AFK_TOGGLES.list === 'function') {
      modToggles = window.AFK_TOGGLES.list().filter(function (t) { return t && /^mod_/.test(t.id); });
    }
    var togglesHtml = modToggles.length ? modToggles.map(function (t) {
      var on = window.AFK_TOGGLES.enabled(t.id);
      return '<label class="l1-plg-row">'
        + '<span><strong>' + esc(t.name) + '</strong><small>' + esc(t.desc || '') + '</small></span>'
        + '<input type="checkbox" data-v4-mod-toggle="' + esc(t.id) + '"' + (on ? ' checked' : '') + ' />'
        + '</label>';
    }).join('') : '<div class="l1-win-empty">目前沒有可調整的模組開關。</div>';

    var extraItems = [];
    if (window.AFK_SETTINGS && Array.isArray(window.AFK_SETTINGS._items)) {
      window.AFK_SETTINGS._items.forEach(function (it, idx) {
        if (!it || !it.label || typeof it.onClick !== 'function') return;
        extraItems.push({ idx: idx, label: it.label, fn: it.onClick });
      });
    }

    slotEl.innerHTML = [
      '<div class="l1-plg-box">',
      '  <div class="l1-sec-head"><strong>系統維護與進階工具</strong></div>',
      '  <div class="l1-plg-actions">',
      '    <button type="button" class="l1-win-tool-btn" data-plg-act="allToggles">外掛開關總管</button>',
      '    <button type="button" class="l1-win-tool-btn" data-plg-act="vault">存檔保險箱</button>',
      '    <button type="button" class="l1-win-tool-btn" data-plg-act="console">魔改總控台</button>',
      '    <button type="button" class="l1-win-tool-btn" data-plg-act="stgSize">檢查存檔大小</button>',
      '    <button type="button" class="l1-win-tool-btn" data-plg-act="wbFull">寬版工作台展開</button>',
      '    <button type="button" class="l1-win-tool-btn" data-plg-act="resetPos">重設視窗位置</button>',
      '  </div>',
      (extraItems.length
        ? '<div class="l1-plg-actions is-sub">' + extraItems.map(function (x, i) {
          return '<button type="button" class="l1-win-tool-btn" data-plg-ext="' + i + '">' + esc(x.label) + '</button>';
        }).join('') + '</div>'
        : ''),
      '</div>',
      '<div class="l1-plg-box">',
      '  <div class="l1-sec-head"><strong>私人擴充模組開關</strong><span id="l1-plg-hint">調整後重新整理生效</span></div>',
      '  <div class="l1-plg-list">' + togglesHtml + '</div>',
      '</div>',
    ].join('');

    slotEl.querySelectorAll('[data-plg-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-plg-act');
        if (act === 'allToggles' && window.AFK_TOGGLES && typeof window.AFK_TOGGLES.openPanel === 'function') window.AFK_TOGGLES.openPanel();
        else if (act === 'vault') triggerToolAction('openVault');
        else if (act === 'console') triggerToolAction('openConsole');
        else if (act === 'stgSize') clickFirstAvailable(['afk-stg-btn', 'm-stg-btn']);
        else if (act === 'wbFull' && window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.open === 'function') window.MOD_WORKBENCH.open();
        else if (act === 'resetPos') resetLayout();
      });
    });
    slotEl.querySelectorAll('[data-plg-ext]').forEach(function (b) {
      b.addEventListener('click', function () {
        var idx = parseInt(b.getAttribute('data-plg-ext'), 10);
        if (extraItems[idx] && typeof extraItems[idx].fn === 'function') extraItems[idx].fn();
      });
    });
    slotEl.querySelectorAll('[data-v4-mod-toggle]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var id = chk.getAttribute('data-v4-mod-toggle');
        if (window.AFK_TOGGLES && typeof window.AFK_TOGGLES.set === 'function') {
          window.AFK_TOGGLES.set(id, !!chk.checked);
        }
        var hint = slotEl.querySelector('#l1-plg-hint');
        if (hint) {
          hint.style.color = '#fbbf24';
          hint.textContent = '已更新，重新整理頁面生效';
        }
      });
    });
  }

  async function refreshAssistantBadgeAndBody(forceRenderBody) {
    var list = [];
    if (window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.getLiveAdvice === 'function') {
      try { list = await window.MOD_ASSISTANT.getLiveAdvice(); } catch (e) { list = []; }
    }
    var lvl = 'none';
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].level === 'high') { lvl = 'high'; break; }
      if (list[i] && list[i].level === 'medium') lvl = 'medium';
      else if (lvl === 'none' && list[i]) lvl = 'low';
    }
    assistLevel = lvl;
    assistCount = list.length;

    var winEl = winEls.assistant;
    if (winEl && (forceRenderBody || !winEl.classList.contains('hidden'))) {
      var body = winEl.querySelector('.l1-win-body');
      if (body) renderAssistantBody(body, list);
    }
    emitChange();
    return { level: assistLevel, count: assistCount };
  }

  function renderAssistantBody(bodyEl, adviceList) {
    var sbActive = !!(window.MOD_SANDBOX_RULES && typeof window.MOD_SANDBOX_RULES.isActive === 'function' && window.MOD_SANDBOX_RULES.isActive());
    var diag = (window.MOD_DIAG && typeof window.MOD_DIAG.collectReport === 'function') ? window.MOD_DIAG.collectReport() : null;
    var rt = diag && diag.runtime;
    var lsPct = (window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.estimateLocalStoragePct === 'function')
      ? window.MOD_ASSISTANT.estimateLocalStoragePct()
      : 0;
    var isRpg = !!(window.L1_MODE_CTRL && window.L1_MODE_CTRL.isRpgActive());

    var statusHtml = [
      '<div class="l1-assist-status">',
      '  <span class="l1-assist-mode ' + (sbActive ? 'is-sb' : 'is-formal') + '">' + (sbActive ? '獨立沙盒模式' : (isRpg ? '2D 討伐殿堂' : '正式放置模式')) + '</span>',
      '  <span>讀寫：' + (rt && rt.isWriter ? '主控寫入中' : '唯讀保護中') + ' ｜ 空間：' + lsPct + '%</span>',
      '</div>',
    ].join('');

    var itemsHtml = (adviceList && adviceList.length) ? adviceList.map(function (a) {
      return '<div class="l1-assist-item" data-level="' + esc(a.level || 'low') + '">'
        + '<div class="l1-assist-txt"><strong>' + esc(a.title) + '</strong><span>' + esc(a.detail) + '</span></div>'
        + '<button type="button" class="l1-win-tool-btn" data-ast-go="' + esc(a.actionTarget) + '">' + esc(a.actionLabel) + '</button>'
        + '</div>';
    }).join('') : '<div class="l1-win-empty">目前角色補給、背包空間與存檔備份皆處於健康狀態。</div>';

    bodyEl.innerHTML = statusHtml + '<div class="l1-assist-list">' + itemsHtml + '</div>';
    bodyEl.querySelectorAll('[data-ast-go]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tgt = btn.getAttribute('data-ast-go');
        if (window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.runAction === 'function') {
          window.MOD_ASSISTANT.runAction(tgt);
        }
      });
    });
  }

  function buildSystemBody(bodyEl) {
    var inRpg = !!(window.L1_MODE_CTRL && window.L1_MODE_CTRL.isRpgActive());
    var html = [
      '<div class="l1-sys-menu">',
      '  <button type="button" class="l1-sys-menu-btn is-primary" data-sysact="saveNow"><strong>立即存檔</strong><span>寫入目前角色正式進度至本機</span></button>',
      '  <button type="button" class="l1-sys-menu-btn" data-sysact="openVault"><strong>存檔保險箱</strong><span>管理 IndexedDB 版本快照備份與還原</span></button>',
      '  <button type="button" class="l1-sys-menu-btn" data-sysact="openFullSave"><strong>整包備份／還原</strong><span>匯出或匯入全部角色與倉庫資料檔</span></button>',
      '  <button type="button" class="l1-sys-menu-btn" data-sysact="openConsole"><strong>魔改總控台</strong><span>檢視診斷報表與擴充模組開關</span></button>',
      '  <button type="button" class="l1-sys-menu-btn" data-sysact="resetLayout"><strong>重設視窗位置</strong><span>將全部浮動視窗歸位至預設並排位置</span></button>',
      '  <button type="button" class="l1-sys-menu-btn" data-sysact="closeAll"><strong>收合全部視窗</strong><span>清空舞台覆蓋，暢覽滿版畫布</span></button>',
    ];
    if (inRpg) {
      html.push('  <button type="button" class="l1-sys-menu-btn is-primary" data-sysact="rpgBossHall"><strong>切換殿堂頭目</strong><span>開啟 BOSS 討伐殿堂選王大舞台</span></button>');
      html.push('  <button type="button" class="l1-sys-menu-btn is-danger" data-sysact="rpgReturnIdle"><strong>切回經典放置模式</strong><span>結算並返回城鎮或野外放置舞台</span></button>');
    }
    html.push('  <button type="button" class="l1-sys-menu-btn is-danger" data-sysact="returnCharSelect"><strong>返回角色選擇神龕</strong><span>安全存檔後回到登入選角畫面</span></button>');
    html.push('</div>');
    bodyEl.innerHTML = html.join('');
    bodyEl.querySelectorAll('[data-sysact]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        triggerToolAction(btn.getAttribute('data-sysact'));
      });
    });
  }

  function triggerToolAction(action) {
    try {
      if (action === 'openStats') return openWindow('stats');
      if (action === 'openEquip') return openWindow('equip', 'paperdoll');
      if (action === 'openBag') return openWindow('bag', 'weapons');
      if (action === 'openSkill') return openWindow('skill');
      if (action === 'openSettingsAuto') return openWindow('settings', 'auto');
      if (action && action.indexOf('wb:') === 0) {
        var mapped = WORKBENCH_ALIAS[action.slice(3)] || { winId: 'bag', subTab: 'clean' };
        return openWindow(mapped.winId, mapped.subTab);
      }
      if (action === 'openWarehouse') {
        if (typeof window.openWarehouseWindow === 'function') {
          window.openWarehouseWindow();
        } else {
          openWindow('bag', 'clean');
        }
        return;
      }
      if (action === 'openAutoSell' && typeof window.openAutoSellRules === 'function') {
        window.openAutoSellRules();
        return;
      }
      if (action === 'openJunkMgr') {
        clickFirstAvailable(['m-afk-nav-junkmgr']);
        return;
      }
      if (action === 'openVault') {
        if (window.MOD_PRIVATE_HUB && typeof window.MOD_PRIVATE_HUB.openVaultModal === 'function') {
          window.MOD_PRIVATE_HUB.openVaultModal();
        }
        return;
      }
      if (action === 'openFullSave') {
        triggerAfkSettingsItem('完整資料備份');
        return;
      }
      if (action === 'openConsole') {
        if (window.MOD_PRIVATE_HUB && typeof window.MOD_PRIVATE_HUB.openConsoleModal === 'function') {
          window.MOD_PRIVATE_HUB.openConsoleModal();
        }
        return;
      }
      if (action === 'refreshAssistant') {
        refreshAssistantBadgeAndBody(true);
        return;
      }
      if (action === 'saveNow') {
        // 🚨 角色未載入（player.cls 為空）時呼叫 saveGame() 會把存檔位蓋成空角色（CLAUDE.md 紅線）
        var livePlayer = getLivePlayer();
        if (livePlayer && livePlayer.cls && typeof window.saveGame === 'function') window.saveGame();
        return;
      }
      if (action === 'resetLayout') {
        resetLayout();
        return;
      }
      if (action === 'closeAll') {
        closeAll();
        return;
      }
      if (action === 'rpgBossHall' && window.MOD_RPG && typeof window.MOD_RPG.openBossHallModal === 'function') {
        closeWindow('system');
        window.MOD_RPG.openBossHallModal();
        return;
      }
      if (action === 'rpgReturnIdle' && window.MOD_RPG && typeof window.MOD_RPG.close === 'function') {
        closeWindow('system');
        window.MOD_RPG.close();
        return;
      }
      if (action === 'returnCharSelect') {
        closeAll();
        if (window.MOD_RPG && typeof window.MOD_RPG.isOpen === 'function' && window.MOD_RPG.isOpen() && typeof window.MOD_RPG.close === 'function') {
          Promise.resolve(window.MOD_RPG.close()).then(function () {
            if (typeof window.returnToCharacterSelect === 'function') window.returnToCharacterSelect();
          });
          return;
        }
        if (typeof window.returnToCharacterSelect === 'function') window.returnToCharacterSelect();
        return;
      }
    } catch (e) {
      if (console && console.warn) console.warn('[l1-win] tool action error:', action, e);
    }
  }

  function syncStatsRoleBanner(winEl) {
    if (!winEl) return;
    var bar = winEl.querySelector('.l1-stats-rolebar');
    if (!bar) return;
    var p = getLivePlayer();
    var clsEl = document.getElementById('st-classname');
    var clsText = (clsEl && clsEl.textContent) ? clsEl.textContent.trim() : ((p && p.avatar) || '職業');
    var nameText = (p && p.name) ? p.name : '點擊取名';
    var classicOn = !!(p && p.classicMode);
    var vicEl = document.getElementById('victory-badge');
    var castleLord = !!(vicEl && !vicEl.classList.contains('hidden'));

    var clsNode = bar.querySelector('.l1-sr-cls');
    var nameBtn = bar.querySelector('.l1-sr-name-btn');
    var classicNode = bar.querySelector('.l1-sr-classic');
    var lordNode = bar.querySelector('.l1-sr-lord');
    if (clsNode) clsNode.textContent = clsText;
    if (nameBtn && !editingRoleName) nameBtn.textContent = nameText + ' ✎';
    if (classicNode) classicNode.classList.toggle('hidden', !classicOn);
    if (lordNode) lordNode.classList.toggle('hidden', !castleLord);
  }

  function syncBagSearchBar(winEl, show) {
    var slot = winEl ? winEl.querySelector('.l1-win-search-slot') : null;
    if (!slot) return;
    var box = document.getElementById('afk-isearch');
    if (!box) {
      slot.classList.add('hidden');
      return;
    }
    saveOrigAnchor(box);
    if (box.parentNode !== slot) {
      slot.appendChild(box);
    }
    slot.classList.toggle('hidden', !show);
    box.classList.toggle('is-on', !!show);
  }

  function syncWindowDom(id) {
    var def = DEF_MAP[id];
    var st = store.getState(id);
    var winEl = winEls[id];
    if (!def || !st || !winEl) return;

    var visible = activeDesktop && st.open && !st.minimized;
    winEl.classList.toggle('hidden', !visible);
    winEl.classList.toggle('is-focused', visible && store.getTopId() === id);
    winEl.style.zIndex = String(st.zIndex);

    var vp = getStageViewport();
    var rect = currentRect(id, vp);
    winEl.style.left = rect.x + 'px';
    winEl.style.top = rect.y + 'px';
    winEl.style.width = rect.width + 'px';
    winEl.style.height = rect.height + 'px';

    if (!visible) {
      unmountWinWorkbench(id);
      if (id === 'equip' && typeof window.setEquipmentPanelEmbedded === 'function') {
        try { window.setEquipmentPanelEmbedded(false); } catch (e) {}
      }
      return;
    }

    if (def.hasRoleBanner) {
      syncStatsRoleBanner(winEl);
    }

    if (def.customKind === 'assistant') {
      refreshAssistantBadgeAndBody(true);
    } else if (def.customKind === 'system') {
      var sysBody = winEl.querySelector('.l1-win-body');
      if (sysBody) buildSystemBody(sysBody);
    }

    if (def.subTabs && def.subTabs.length) {
      var btns = winEl.querySelectorAll('.l1-win-subtab');
      var activeSpec = def.subTabs[0];
      for (var bi = 0; bi < btns.length; bi++) {
        btns[bi].classList.toggle('is-on', btns[bi].getAttribute('data-sub') === st.subTab);
      }
      for (var si = 0; si < def.subTabs.length; si++) {
        if (def.subTabs[si].id === st.subTab) activeSpec = def.subTabs[si];
      }

      // 先處理背包搜尋框可見性
      if (def.hasSearchSlot) {
        syncBagSearchBar(winEl, !!activeSpec.showSearch);
      }

      // 切換所有原生 domId 顯示／隱藏
      for (var sj = 0; sj < def.subTabs.length; sj++) {
        var sub = def.subTabs[sj];
        if (!sub.domId) continue;
        var el = document.getElementById(sub.domId);
        if (!el) continue;
        var isOn = sub.id === activeSpec.id;
        el.classList.toggle('hidden', !isOn);
        if (sub.domId === 'squad-panel') {
          el.style.display = isOn ? 'flex' : 'none';
        }
        if (isOn && sub.renderFn && typeof window[sub.renderFn] === 'function') {
          try { window[sub.renderFn](); } catch (e) {}
        }
      }

      if (id === 'equip' && typeof window.setEquipmentPanelEmbedded === 'function') {
        try { window.setEquipmentPanelEmbedded(activeSpec.id === 'paperdoll'); } catch (e) {}
      }
      if (id === 'settings' && activeSpec.id === 'auto' && typeof window.syncNpcLanguageSetting === 'function') {
        try { window.syncNpcLanguageSetting(); } catch (e) {}
      }

      var customSlot = winEl.querySelector('.l1-win-custom-slot');
      if (activeSpec.wbSection) {
        if (customSlot) { customSlot.classList.add('hidden'); customSlot.innerHTML = ''; }
        mountWinWorkbench(id, activeSpec.wbSection, activeSpec.wbOpts);
      } else if (activeSpec.customRender) {
        unmountWinWorkbench(id);
        if (customSlot) {
          customSlot.classList.remove('hidden');
          if (activeSpec.customRender === 'history') renderHistoryBody(customSlot);
          else if (activeSpec.customRender === 'plugins') renderPluginsBody(customSlot);
        }
      } else {
        unmountWinWorkbench(id);
        if (customSlot) { customSlot.classList.add('hidden'); customSlot.innerHTML = ''; }
      }
    } else if (def.domTargets && def.domTargets.length) {
      for (var ti = 0; ti < def.domTargets.length; ti++) {
        var target = document.getElementById(def.domTargets[ti]);
        if (!target) continue;
        target.classList.remove('hidden');
      }
    }
  }

  function renderTray() {
    if (!trayEl) return;
    if (!activeDesktop) {
      trayEl.innerHTML = '';
      return;
    }
    var mins = store.getMinimizedIds();
    var html = [];
    for (var i = 0; i < mins.length; i++) {
      var def = DEF_MAP[mins[i]];
      if (!def) continue;
      html.push('<button type="button" class="l1-tray-chip is-min" data-restore="' + def.id + '" title="點擊還原視窗">' + def.title + '</button>');
    }
    var openCount = store.getOpenIds().length;
    if (openCount >= 2) {
      html.push('<button type="button" class="l1-tray-chip" data-tray-act="closeAll" title="一鍵關閉所有浮動視窗">收合全部</button>');
    }
    trayEl.innerHTML = html.join('');
  }

  function syncAllWindows() {
    for (var i = 0; i < WINDOW_DEFS.length; i++) {
      syncWindowDom(WINDOW_DEFS[i].id);
    }
    renderTray();
    emitChange();
  }

  function bindDrag(headEl, winEl, id) {
    var dragging = false;
    var startX = 0, startY = 0, origX = 0, origY = 0;

    headEl.addEventListener('pointerdown', function (ev) {
      if (ev.target && ev.target.closest('button, input')) return;
      if (ev.button !== 0) return;
      dragging = true;
      store.focus(id);
      syncAllWindows();
      startX = ev.clientX;
      startY = ev.clientY;
      origX = parseInt(winEl.style.left, 10) || 0;
      origY = parseInt(winEl.style.top, 10) || 0;
      try { headEl.setPointerCapture(ev.pointerId); } catch (e) {}
      ev.preventDefault();
    });

    headEl.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      var vp = getStageViewport();
      var def = DEF_MAP[id];
      var clamped = clampWindowRect({
        x: origX + (ev.clientX - startX),
        y: origY + (ev.clientY - startY),
        width: def.width,
        height: def.height,
      }, vp);
      winEl.style.left = clamped.x + 'px';
      winEl.style.top = clamped.y + 'px';
    });

    function endDrag(ev) {
      if (!dragging) return;
      dragging = false;
      var x = parseInt(winEl.style.left, 10) || 0;
      var y = parseInt(winEl.style.top, 10) || 0;
      store.setPos(id, x, y);
      try { headEl.releasePointerCapture(ev.pointerId); } catch (e) {}
    }

    headEl.addEventListener('pointerup', endDrag);
    headEl.addEventListener('pointercancel', endDrag);
  }

  function attachRoleBannerEvents(bar, winEl) {
    var nameBtn = bar.querySelector('.l1-sr-name-btn');
    var editWrap = bar.querySelector('.l1-sr-edit');
    var input = bar.querySelector('.l1-sr-input');
    var okBtn = bar.querySelector('.l1-sr-ok');
    var cancelBtn = bar.querySelector('.l1-sr-cancel');
    if (!nameBtn || !editWrap || !input) return;

    function finishEdit(save) {
      editingRoleName = false;
      if (save) {
        var p = getLivePlayer();
        if (p && p.cls) {
          var v = String(input.value || '').trim().replace(/[<>&"']/g, '').slice(0, 12);
          p.name = v || null;
          try { if (typeof window.updateUI === 'function') window.updateUI(); } catch (e) {}
          try { if (typeof window.saveGame === 'function') window.saveGame(); } catch (e) {}
        }
      }
      nameBtn.classList.remove('hidden');
      editWrap.classList.add('hidden');
      syncStatsRoleBanner(winEl);
    }

    nameBtn.addEventListener('click', function () {
      var p = getLivePlayer();
      if (!p || !p.cls) return;
      editingRoleName = true;
      input.value = p.name || '';
      nameBtn.classList.add('hidden');
      editWrap.classList.remove('hidden');
      input.focus();
      input.select();
    });
    if (okBtn) okBtn.addEventListener('click', function () { finishEdit(true); });
    if (cancelBtn) cancelBtn.addEventListener('click', function () { finishEdit(false); });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); finishEdit(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finishEdit(false); }
    });
  }

  function ensureShellDom() {
    var gs = document.getElementById('game-screen');
    if (!gs) return false;
    if (!layerEl) {
      layerEl = document.createElement('div');
      layerEl.id = 'l1-win-layer';
      gs.appendChild(layerEl);
    }
    if (!trayEl) {
      trayEl = document.createElement('div');
      trayEl.id = 'l1-win-tray';
      trayEl.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest('button');
        if (!btn) return;
        var rid = btn.getAttribute('data-restore');
        if (rid) { openWindow(rid); return; }
        if (btn.getAttribute('data-tray-act') === 'closeAll') { closeAll(); }
      });
      gs.appendChild(trayEl);
    }

    for (var i = 0; i < WINDOW_DEFS.length; i++) {
      var def = WINDOW_DEFS[i];
      if (winEls[def.id]) continue;
      var w = document.createElement('section');
      w.id = 'l1-win-' + def.id;
      w.className = 'l1-win hidden';
      w.setAttribute('role', 'dialog');
      w.setAttribute('aria-label', def.title);

      var head = document.createElement('header');
      head.className = 'l1-win-head';
      head.innerHTML =
        '<span class="l1-win-title">' + def.title + '</span>' +
        '<div class="l1-win-ctrl">' +
          '<button type="button" class="l1-win-btn is-min" title="縮小至右上收納列" aria-label="縮小">─</button>' +
          '<button type="button" class="l1-win-btn is-close" title="關閉視窗 (Esc)" aria-label="關閉">✕</button>' +
        '</div>';
      w.appendChild(head);

      if (def.hasRoleBanner) {
        var rbar = document.createElement('div');
        rbar.className = 'l1-stats-rolebar';
        rbar.innerHTML =
          '<div class="l1-sr-left">' +
            '<span class="l1-sr-cls">職業</span>' +
            '<span class="l1-sr-classic hidden" title="經典硬核模式">經典</span>' +
            '<span class="l1-sr-lord hidden" title="城堡城主（商店 8 折）">城主</span>' +
          '</div>' +
          '<button type="button" class="l1-sr-name-btn" title="點擊修改角色名稱">冒險者 ✎</button>' +
          '<div class="l1-sr-edit hidden">' +
            '<input type="text" class="l1-sr-input" maxlength="12" aria-label="修改角色名稱">' +
            '<button type="button" class="l1-sr-ok">✓</button>' +
            '<button type="button" class="l1-sr-cancel">✕</button>' +
          '</div>';
        attachRoleBannerEvents(rbar, w);
        w.appendChild(rbar);
      }

      if (def.subTabs && def.subTabs.length) {
        var subBar = document.createElement('div');
        subBar.className = 'l1-win-subtabs';
        for (var si = 0; si < def.subTabs.length; si++) {
          var sb = document.createElement('button');
          sb.type = 'button';
          sb.className = 'l1-win-subtab';
          sb.setAttribute('data-sub', def.subTabs[si].id);
          sb.textContent = def.subTabs[si].label;
          (function (wid, sid) {
            sb.addEventListener('click', function () {
              openWindow(wid, sid);
            });
          })(def.id, def.subTabs[si].id);
          subBar.appendChild(sb);
        }
        w.appendChild(subBar);
      }

      if (def.hasSearchSlot) {
        var sSlot = document.createElement('div');
        sSlot.className = 'l1-win-search-slot hidden';
        w.appendChild(sSlot);
      }

      var body = document.createElement('div');
      body.className = 'l1-win-body';
      if (def.customKind === 'codex') {
        body.innerHTML = buildCodexHtml();
        body.addEventListener('click', function (ev) {
          var card = ev.target && ev.target.closest('[data-codex]');
          if (card) triggerCodexAction(card.getAttribute('data-codex'));
        });
      } else if (def.subTabs && def.subTabs.length) {
        var wbSlot = document.createElement('div');
        wbSlot.className = 'l1-win-wb-slot mod-wb-host hidden';
        body.appendChild(wbSlot);
        var customSlot = document.createElement('div');
        customSlot.className = 'l1-win-custom-slot hidden';
        body.appendChild(customSlot);
      }
      w.appendChild(body);

      if (def.tools && def.tools.length) {
        var tbar = document.createElement('footer');
        tbar.className = 'l1-win-toolbar';
        for (var ti = 0; ti < def.tools.length; ti++) {
          var tb = document.createElement('button');
          tb.type = 'button';
          tb.className = 'l1-win-tool-btn';
          tb.textContent = def.tools[ti].label;
          (function (act) {
            tb.addEventListener('click', function () { triggerToolAction(act); });
          })(def.tools[ti].action);
          tbar.appendChild(tb);
        }
        w.appendChild(tbar);
      }

      (function (wid, winNode, headNode) {
        winNode.addEventListener('pointerdown', function () {
          if (store.getTopId() !== wid) {
            store.focus(wid);
            syncAllWindows();
          }
        });
        headNode.querySelector('.is-min').addEventListener('click', function () {
          store.minimize(wid);
          syncAllWindows();
        });
        headNode.querySelector('.is-close').addEventListener('click', function () {
          store.close(wid);
          syncAllWindows();
        });
        bindDrag(headNode, winNode, wid);
      })(def.id, w, head);

      layerEl.appendChild(w);
      winEls[def.id] = w;
    }
    return true;
  }

  function attachPanelsToWindows() {
    for (var i = 0; i < WINDOW_DEFS.length; i++) {
      var def = WINDOW_DEFS[i];
      var winEl = winEls[def.id];
      if (!winEl) continue;
      var body = winEl.querySelector('.l1-win-body');
      if (!body) continue;
      var targetIds = [];
      if (def.domTargets) targetIds = targetIds.concat(def.domTargets);
      if (def.subTabs) {
        for (var si = 0; si < def.subTabs.length; si++) {
          if (def.subTabs[si].domId) targetIds.push(def.subTabs[si].domId);
        }
      }
      for (var ti = 0; ti < targetIds.length; ti++) {
        var node = document.getElementById(targetIds[ti]);
        if (!node) continue;
        saveOrigAnchor(node);
        if (node.parentNode !== body) {
          body.appendChild(node);
        }
      }
    }
  }

  function wrapSwitchTab() {
    if (switchTabWrapped || typeof window.switchTab !== 'function') return;
    origSwitchTab = window.switchTab;
    window.switchTab = function (t) {
      if (activeDesktop && TAB_TO_WINDOW[t]) {
        var map = TAB_TO_WINDOW[t];
        openWindow(map.winId, map.subTab);
        return;
      }
      return origSwitchTab.apply(this, arguments);
    };
    switchTabWrapped = true;
  }

  function syncViewportMode() {
    if (typeof document === 'undefined') return;
    var wantDesktop = isDesktopMode();
    if (wantDesktop === activeDesktop) {
      if (activeDesktop) syncAllWindows();
      return;
    }
    if (wantDesktop) {
      if (!ensureShellDom()) return;
      activeDesktop = true;
      document.documentElement.classList.add('l1-v4-client');
      attachPanelsToWindows();
      wrapSwitchTab();
      syncAllWindows();
      refreshAssistantBadgeAndBody(false);
    } else {
      activeDesktop = false;
      unmountAllWorkbenches();
      document.documentElement.classList.remove('l1-v4-client');
      restoreAllNodes();
      renderTray();
      emitChange();
    }
  }

  // 位置優先序：玩家拖過的（位置記憶）＞這次開窗算的避讓位置＞預設擺位
  function currentRect(id, vp) {
    var def = DEF_MAP[id];
    var st = store && store.getState(id);
    if (!def || !st) return null;
    var p = st.pos || st.autoPos;
    return p
      ? clampWindowRect({ x: p.x, y: p.y, width: def.width, height: def.height }, vp)
      : computeDefaultRect(def, vp);
  }

  // 只在「從關閉狀態打開」時算一次；拖過的視窗照玩家放的位置，縮小再展開的照原位
  function prepareAutoPos(winId) {
    var def = DEF_MAP[winId];
    var st = store.getState(winId);
    if (!def || !st || st.pos || st.open) return;
    var vp = getStageViewport();
    var occupied = [];
    var ids = store.getOpenIds();
    for (var i = 0; i < ids.length; i++) {
      if (ids[i] === winId) continue;
      var r = currentRect(ids[i], vp);
      if (r) occupied.push(r);
    }
    if (!occupied.length) return;
    var base = computeDefaultRect(def, vp);
    var placed = placeBesideOpenWindows(def, vp, occupied);
    if (placed.x !== base.x || placed.y !== base.y) st.autoPos = { x: placed.x, y: placed.y };
  }

  // 重設版面時，已開著的視窗依疊放順序重新錯開（不然全部回預設位置又疊在一起）
  function relayoutOpenWindows() {
    var vp = getStageViewport();
    var ids = store.getOpenIds().slice().sort(function (a, b) {
      return store.getState(a).zIndex - store.getState(b).zIndex;
    });
    var placed = [];
    for (var i = 0; i < ids.length; i++) {
      var def = DEF_MAP[ids[i]];
      var st = store.getState(ids[i]);
      if (!def || !st) continue;
      var base = computeDefaultRect(def, vp);
      var r = placeBesideOpenWindows(def, vp, placed);
      st.autoPos = (r.x !== base.x || r.y !== base.y) ? { x: r.x, y: r.y } : null;
      placed.push(r);
    }
  }

  function openWindow(id, subTab) {
    if (!store) return;
    var resolved = resolveWindowTarget(id, subTab);
    if (!activeDesktop) {
      if (resolved.winId === 'codex' && typeof window.openCollectionPanel === 'function') {
        window.openCollectionPanel();
        return;
      }
      if (id === 'workbench' && window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.open === 'function') {
        window.MOD_WORKBENCH.open(subTab || 'bag');
        return;
      }
      return;
    }
    prepareAutoPos(resolved.winId);
    store.open(resolved.winId, resolved.subTab);
    syncAllWindows();
  }

  function closeWindow(id) {
    if (!store) return;
    var resolved = resolveWindowTarget(id);
    store.close(resolved.winId);
    syncAllWindows();
  }

  function toggleWindow(id, subTab) {
    if (!store) return;
    var resolved = resolveWindowTarget(id, subTab);
    if (!activeDesktop) { openWindow(id, subTab); return; }
    prepareAutoPos(resolved.winId);
    store.toggle(resolved.winId, resolved.subTab);
    syncAllWindows();
  }

  function closeAll() {
    if (!store) return;
    store.closeAll();
    syncAllWindows();
  }

  function resetLayout() {
    if (!store) return;
    store.resetPositions();
    relayoutOpenWindows();
    syncAllWindows();
  }

  function onKeyDown(ev) {
    if (!activeDesktop) return;
    var tag = ev.target && ev.target.tagName ? ev.target.tagName.toUpperCase() : '';
    var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (ev.target && ev.target.isContentEditable);

    if (ev.key === 'Escape') {
      if (typing) {
        try { ev.target.blur(); } catch (e) {}
        return;
      }
      var rpgCtrl = window.L1_MODE_CTRL;
      var inRpg = !!(rpgCtrl && rpgCtrl.isRpgActive && rpgCtrl.isRpgActive());
      if (inRpg) {
        // 2D 模式下若有開啟浮動領域視窗先關閉；否則交還給 2D 殿堂 Esc 處理
        var closedRpgWin = store.closeTopmost();
        if (closedRpgWin) {
          ev.preventDefault();
          syncAllWindows();
        }
        return;
      }
      var rpgOverlay = document.getElementById('mod-rpg-overlay');
      if (rpgOverlay && rpgOverlay.style.display !== 'none' && !rpgOverlay.classList.contains('is-embedded')) return;
      var itemModal = document.getElementById('item-modal');
      if (itemModal && !itemModal.classList.contains('hidden')) return;
      var npcBox = document.getElementById('town-interaction-container');
      if (npcBox && !npcBox.classList.contains('hidden')) {
        if (typeof window.closeNpcInteraction === 'function') {
          window.closeNpcInteraction();
          ev.preventDefault();
          return;
        }
      }
      var closed = store.closeTopmost();
      if (closed) {
        ev.preventDefault();
        syncAllWindows();
      }
      return;
    }

    if (typing) return;
    var isRpgNow = !!(window.L1_MODE_CTRL && window.L1_MODE_CTRL.isRpgActive && window.L1_MODE_CTRL.isRpgActive());

    // 放置模式 Tab 開關背包；2D 模式下保留 Tab 切換目標怪物
    if (ev.key === 'Tab' && !ev.altKey && !ev.ctrlKey && !ev.metaKey && !isRpgNow) {
      var gs = document.getElementById('game-screen');
      if (gs && !gs.classList.contains('hidden')) {
        ev.preventDefault();
        toggleWindow('bag');
      }
      return;
    }

    if (ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      var k = String(ev.key || '').toLowerCase();
      var altMap = {
        a: 'stats',
        e: 'equip',
        i: 'bag',
        s: 'skill',
        c: 'community',
        j: 'journal',
        b: 'codex',
        h: 'assistant',
        o: 'settings',
      };
      if (altMap[k]) {
        ev.preventDefault();
        toggleWindow(altMap[k]);
      } else if (k === 'r') {
        ev.preventDefault();
        if (window.MOD_RPG && typeof window.MOD_RPG.open === 'function') {
          window.MOD_RPG.open({ autoOpenBossHall: true });
        }
      }
    }
  }

  function init() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (store) return;
    store = createWindowStateStore(WINDOW_DEFS, window.localStorage);
    syncViewportMode();
    window.addEventListener('resize', syncViewportMode);
    window.addEventListener('keydown', onKeyDown);
    if (!assistTimer) {
      assistTimer = window.setInterval(function () {
        if (activeDesktop) refreshAssistantBadgeAndBody(false);
      }, 15000);
    }
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
      init();
    }
  }

  return {
    WINDOW_DEFS: WINDOW_DEFS,
    TAB_TO_WINDOW: TAB_TO_WINDOW,
    WORKBENCH_ALIAS: WORKBENCH_ALIAS,
    clampWindowRect: clampWindowRect,
    computeDefaultRect: computeDefaultRect,
    placeBesideOpenWindows: placeBesideOpenWindows,
    shouldUseDesktopClient: shouldUseDesktopClient,
    createWindowStateStore: createWindowStateStore,
    resolveWindowTarget: resolveWindowTarget,
    open: openWindow,
    close: closeWindow,
    toggle: toggleWindow,
    closeAll: closeAll,
    resetLayout: resetLayout,
    isDesktopActive: function () { return activeDesktop; },
    isOpen: function (id) {
      var r = resolveWindowTarget(id);
      var st = store && store.getState(r.winId);
      return !!(st && st.open && !st.minimized);
    },
    getAssistStatus: function () { return { level: assistLevel, count: assistCount }; },
    refreshAssistant: function () { return refreshAssistantBadgeAndBody(false); },
    subscribe: function (fn) {
      if (typeof fn === 'function') listeners.push(fn);
    },
    syncViewportMode: syncViewportMode,
  };
});
