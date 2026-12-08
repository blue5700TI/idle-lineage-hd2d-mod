/**
 * ui/l1-window-manager.js — 《放置天堂 HD-2D》v4.0 經典 PC 可拖曳多視窗管理器
 *
 * - 桌機（>= 769px）啟用 html.l1-v4-client 全螢幕經典客戶端多視窗模式
 * - 支援多窗並排（如「狀態＋裝備」、「背包＋倉庫」）、拖曳四邊夾限、點擊置頂、
 *   位置持久化、縮至右上角收納列、Esc 逐層關閉與一鍵重設位置
 * - 縮至手機寬度（<= 768px）自動無損歸回原版 DOM 容器，不破壞手機直式相容版面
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
      height: 548,
      anchor: 'left',
      offsetX: 16,
      offsetY: 50,
      domTargets: ['tab-stats'],
    },
    {
      id: 'equip',
      title: '角色裝備',
      width: 420,
      height: 548,
      anchor: 'right',
      offsetX: 16,
      offsetY: 50,
      domTargets: ['tab-equip'],
      tools: [
        { label: '配裝比較', action: 'wb:sim_ab' },
        { label: '強化試算', action: 'wb:sim_calc' },
      ],
    },
    {
      id: 'bag',
      title: '道具背包',
      width: 446,
      height: 540,
      anchor: 'right',
      offsetX: 16,
      offsetY: 50,
      subTabs: [
        { id: 'weapons', label: '武器', domId: 'tab-weapons' },
        { id: 'armors', label: '防具', domId: 'tab-armors' },
        { id: 'items', label: '道具', domId: 'tab-items' },
      ],
      tools: [
        { label: '並排倉庫', action: 'openWarehouse' },
        { label: '連衝強化', action: 'wb:enhance' },
        { label: '清倉／倉儲', action: 'wb:bag' },
        { label: '自動販賣', action: 'openAutoSell' },
      ],
    },
    {
      id: 'skill',
      title: '技能與魔法',
      width: 420,
      height: 510,
      anchor: 'left',
      offsetX: 46,
      offsetY: 56,
      domTargets: ['tab-skill'],
    },
    {
      id: 'squad',
      title: '隊伍與夥伴',
      width: 416,
      height: 500,
      anchor: 'left',
      offsetX: 16,
      offsetY: 50,
      domTargets: ['squad-panel'],
      tools: [
        { label: '隊伍指揮', action: 'wb:squad' },
      ],
    },
    {
      id: 'social',
      title: '血盟・社交・統計',
      width: 468,
      height: 530,
      anchor: 'center',
      offsetX: -40,
      offsetY: 52,
      subTabs: [
        { id: 'clan', label: '血盟', domId: 'tab-clan', renderFn: 'renderClanTab' },
        { id: 'pvp', label: '社交／競技', domId: 'tab-pvp', renderFn: 'renderPvpTab' },
        { id: 'audit', label: '本圖統計', domId: 'tab-audit', renderFn: 'renderAuditTab' },
      ],
    },
    {
      id: 'codex',
      title: '收藏與圖鑑大典',
      width: 460,
      height: 390,
      anchor: 'center',
      offsetX: 0,
      offsetY: 72,
      customKind: 'codex',
    },
    {
      id: 'workbench',
      title: '私人工作台',
      width: 780,
      height: 540,
      anchor: 'center',
      offsetX: 0,
      offsetY: 48,
      customKind: 'workbench',
      subTabs: [
        { id: 'bag', label: '背包×倉庫' },
        { id: 'enhance', label: '連衝強化' },
        { id: 'analytics', label: '掛機總覽' },
        { id: 'sim_ab', label: '配裝比較' },
        { id: 'sim_calc', label: '強化試算' },
        { id: 'smartafk', label: '智慧掛機' },
        { id: 'squad', label: '隊伍指揮' },
        { id: 'sandbox', label: '魔改沙盒' },
      ],
      tools: [
        { label: '完整大窗展開', action: 'openWorkbenchModal' },
      ],
    },
    {
      id: 'settings',
      title: '遊戲設定與系統',
      width: 454,
      height: 540,
      anchor: 'right',
      offsetX: 28,
      offsetY: 50,
      domTargets: ['tab-automation'],
      tools: [
        { label: '存檔保險箱', action: 'openVault' },
        { label: '魔改總控台', action: 'openConsole' },
        { label: '重設視窗位置', action: 'resetLayout' },
        { label: '回選角畫面', action: 'returnCharSelect' },
      ],
    },
  ];

  var DEF_MAP = {};
  for (var di = 0; di < WINDOW_DEFS.length; di++) {
    DEF_MAP[WINDOW_DEFS[di].id] = WINDOW_DEFS[di];
  }

  // 原版 switchTab 對應目標視窗與子頁籤
  var TAB_TO_WINDOW = {
    stats: { winId: 'stats' },
    equip: { winId: 'equip' },
    weapons: { winId: 'bag', subTab: 'weapons' },
    armors: { winId: 'bag', subTab: 'armors' },
    items: { winId: 'bag', subTab: 'items' },
    skill: { winId: 'skill' },
    clan: { winId: 'social', subTab: 'clan' },
    pvp: { winId: 'social', subTab: 'pvp' },
    audit: { winId: 'social', subTab: 'audit' },
    automation: { winId: 'settings' },
  };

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
   * 純函式：依視窗定義與視口尺寸計算預設擺位（狀態左、裝備／背包右，天生並排不重疊）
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
  var wbMountedSection = null;
  var listeners = [];
  var switchTabWrapped = false;
  var origSwitchTab = null;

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

  function isDesktopMode() {
    if (typeof window === 'undefined') return false;
    return (window.innerWidth || 0) >= DESKTOP_MIN_W;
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
    // 歸位回手機／舊版面時確保只留單一分頁可見，且 m-mobile 預設停在 mview-center 防黑屏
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

  function buildCodexHtml() {
    return [
      '<div class="l1-codex-grid">',
      '  <button type="button" class="l1-codex-card" data-codex="equip"><strong>裝備收集冊</strong><span>查看裝備圖鑑與收集加成</span></button>',
      '  <button type="button" class="l1-codex-card" data-codex="misc"><strong>道具收集冊</strong><span>檢視雜物與材料收集進度</span></button>',
      '  <button type="button" class="l1-codex-card" data-codex="card"><strong>怪物卡片冊</strong><span>瀏覽變身與怪物卡片收藏</span></button>',
      '  <button type="button" class="l1-codex-card" data-codex="relic"><strong>遺物收集冊</strong><span>檢視遺物能力與批次整理</span></button>',
      '  <button type="button" class="l1-codex-card" data-codex="dex"><strong>怪物與掉落查詢</strong><span>搜尋地圖怪物、掉率與黑市價</span></button>',
      '  <button type="button" class="l1-codex-card" data-codex="wiki"><strong>亞丁小百科</strong><span>職業魔法、套裝、試煉與系統指南</span></button>',
      '  <button type="button" class="l1-codex-card" data-codex="training"><strong>木人修鍊場</strong><span>實戰 DPS 與命中測試場地</span></button>',
      '  <button type="button" class="l1-codex-card" data-codex="dograce"><strong>奇岩賽狗場</strong><span>經典休閒小遊戲與賠率下注</span></button>',
      '</div>',
    ].join('');
  }

  function triggerCodexAction(kind) {
    try {
      if (kind === 'equip' && typeof window.collectionOpenEquip === 'function') return window.collectionOpenEquip();
      if (kind === 'misc' && typeof window.collectionOpenMisc === 'function') return window.collectionOpenMisc();
      if (kind === 'card' && typeof window.collectionOpenCard === 'function') return window.collectionOpenCard();
      if (kind === 'relic' && typeof window.collectionOpenRelic === 'function') return window.collectionOpenRelic();
      if (kind === 'dex') {
        if (window.AFK_DEX && typeof window.AFK_DEX.open === 'function') return window.AFK_DEX.open();
        var dexBtn = document.getElementById('afk-dex-btn');
        if (dexBtn) return dexBtn.click();
      }
      if (kind === 'wiki') {
        if (window.AFK_WIKI && typeof window.AFK_WIKI.open === 'function') return window.AFK_WIKI.open();
        var wikiBtn = document.getElementById('afk-wiki-btn');
        if (wikiBtn) return wikiBtn.click();
      }
      if (kind === 'training') {
        var trBtn = document.getElementById('afk-train-btn');
        if (trBtn) return trBtn.click();
      }
      if (kind === 'dograce') {
        var dgBtn = document.getElementById('afk-dograce-btn');
        if (dgBtn) return dgBtn.click();
      }
    } catch (e) {
      if (console && console.warn) console.warn('[l1-win] codex action error:', kind, e);
    }
  }

  function triggerToolAction(action) {
    try {
      if (action && action.indexOf('wb:') === 0) {
        var sec = action.slice(3);
        openWindow('workbench', sec);
        return;
      }
      if (action === 'openWarehouse') {
        if (typeof window.openWarehouseWindow === 'function') {
          window.openWarehouseWindow();
        } else {
          openWindow('workbench', 'bag');
        }
        return;
      }
      if (action === 'openAutoSell' && typeof window.openAutoSellRules === 'function') {
        window.openAutoSellRules();
        return;
      }
      if (action === 'openWorkbenchModal' && window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.open === 'function') {
        var curSub = store.getState('workbench') ? store.getState('workbench').subTab : 'bag';
        var mapTab = curSub === 'sim_ab' || curSub === 'sim_calc' ? 'sim' : curSub;
        window.MOD_WORKBENCH.open(mapTab);
        return;
      }
      if (action === 'openVault' && window.MOD_BOOTSTRAP && typeof window.MOD_BOOTSTRAP.openVaultModal === 'function') {
        window.MOD_BOOTSTRAP.openVaultModal();
        return;
      }
      if (action === 'openConsole' && window.MOD_BOOTSTRAP && typeof window.MOD_BOOTSTRAP.openConsoleModal === 'function') {
        window.MOD_BOOTSTRAP.openConsoleModal();
        return;
      }
      if (action === 'resetLayout') {
        resetLayout();
        return;
      }
      if (action === 'returnCharSelect' && typeof window.returnToCharacterSelect === 'function') {
        window.returnToCharacterSelect();
        return;
      }
    } catch (e) {
      if (console && console.warn) console.warn('[l1-win] tool action error:', action, e);
    }
  }

  function mountWorkbenchSubTab(winEl, subId) {
    var body = winEl.querySelector('.l1-win-body');
    if (!body) return;
    if (!window.MOD_WORKBENCH || typeof window.MOD_WORKBENCH.mountSection !== 'function') {
      body.innerHTML = '<div style="padding:18px;color:#c9bda6;font-size:13px;">私人工作台模組載入中，請點下方「完整大窗展開」開啟。</div>';
      return;
    }
    var sec = subId;
    var opts = { compact: false };
    if (subId === 'sim_ab') {
      sec = 'sim';
      opts = { subTab: 'ab', hideSimSubTabs: true };
    } else if (subId === 'sim_calc') {
      sec = 'sim';
      opts = { subTab: 'calc', hideSimSubTabs: true };
    }
    try {
      window.MOD_WORKBENCH.mountSection(sec, body, opts);
      wbMountedSection = subId;
    } catch (e) {
      body.innerHTML = '<div style="padding:14px;color:#fca5a5;">工作台分頁載入失敗，可點下方按鈕以大視窗開啟。</div>';
    }
  }

  function unmountWorkbenchIfNeeded() {
    if (wbMountedSection && window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.unmountSection === 'function') {
      try { window.MOD_WORKBENCH.unmountSection(); } catch (e) {}
    }
    wbMountedSection = null;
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
    var rect = st.pos
      ? clampWindowRect({ x: st.pos.x, y: st.pos.y, width: def.width, height: def.height }, vp)
      : computeDefaultRect(def, vp);
    winEl.style.left = rect.x + 'px';
    winEl.style.top = rect.y + 'px';
    winEl.style.width = rect.width + 'px';
    winEl.style.height = rect.height + 'px';

    if (!visible) {
      if (id === 'workbench') unmountWorkbenchIfNeeded();
      return;
    }

    // 同步子頁籤高亮與內容
    if (def.subTabs && def.subTabs.length) {
      var btns = winEl.querySelectorAll('.l1-win-subtab');
      for (var bi = 0; bi < btns.length; bi++) {
        btns[bi].classList.toggle('is-on', btns[bi].getAttribute('data-sub') === st.subTab);
      }
      if (def.customKind === 'workbench') {
        mountWorkbenchSubTab(winEl, st.subTab || 'bag');
      } else {
        for (var si = 0; si < def.subTabs.length; si++) {
          var sub = def.subTabs[si];
          var el = document.getElementById(sub.domId);
          if (!el) continue;
          var isOn = sub.id === st.subTab;
          el.classList.toggle('hidden', !isOn);
          if (isOn && sub.renderFn && typeof window[sub.renderFn] === 'function') {
            try { window[sub.renderFn](); } catch (e) {}
          }
        }
      }
    } else if (def.domTargets && def.domTargets.length) {
      for (var ti = 0; ti < def.domTargets.length; ti++) {
        var target = document.getElementById(def.domTargets[ti]);
        if (!target) continue;
        target.classList.remove('hidden');
        if (def.domTargets[ti] === 'squad-panel') {
          target.style.display = 'flex';
        }
      }
      if (id === 'equip' && typeof window.setEquipmentPanelEmbedded === 'function') {
        try { window.setEquipmentPanelEmbedded(true); } catch (e) {}
      }
      if (id === 'settings' && typeof window.syncNpcLanguageSetting === 'function') {
        try { window.syncNpcLanguageSetting(); } catch (e) {}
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
      if (ev.target && ev.target.closest('button')) return;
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

      var body = document.createElement('div');
      body.className = 'l1-win-body';
      if (def.customKind === 'codex') {
        body.innerHTML = buildCodexHtml();
        body.addEventListener('click', function (ev) {
          var card = ev.target && ev.target.closest('[data-codex]');
          if (card) triggerCodexAction(card.getAttribute('data-codex'));
        });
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
    window.switchTab = function (t, btn) {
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
    } else {
      activeDesktop = false;
      unmountWorkbenchIfNeeded();
      document.documentElement.classList.remove('l1-v4-client');
      restoreAllNodes();
      renderTray();
      emitChange();
    }
  }

  function openWindow(id, subTab) {
    if (!store) return;
    if (!activeDesktop) {
      if (id === 'codex' && typeof window.openCollectionPanel === 'function') {
        window.openCollectionPanel();
        return;
      }
      if (id === 'workbench' && window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.open === 'function') {
        window.MOD_WORKBENCH.open(subTab || 'bag');
        return;
      }
      return;
    }
    store.open(id, subTab);
    syncAllWindows();
  }

  function closeWindow(id) {
    if (!store) return;
    store.close(id);
    syncAllWindows();
  }

  function toggleWindow(id, subTab) {
    if (!store) return;
    if (!activeDesktop) { openWindow(id, subTab); return; }
    store.toggle(id, subTab);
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
    syncAllWindows();
  }

  function onKeyDown(ev) {
    if (!activeDesktop || ev.key !== 'Escape') return;
    var tag = ev.target && ev.target.tagName ? ev.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      try { ev.target.blur(); } catch (e) {}
      return;
    }
    // 若 2D RPG 正在顯示、或原版高層級彈窗開啟，讓原版優先處理
    var rpgOverlay = document.getElementById('mod-rpg-overlay');
    if (rpgOverlay && rpgOverlay.style.display !== 'none') return;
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
  }

  function init() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (store) return;
    store = createWindowStateStore(WINDOW_DEFS, window.localStorage);
    syncViewportMode();
    window.addEventListener('resize', syncViewportMode);
    window.addEventListener('keydown', onKeyDown);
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
    clampWindowRect: clampWindowRect,
    computeDefaultRect: computeDefaultRect,
    createWindowStateStore: createWindowStateStore,
    open: openWindow,
    close: closeWindow,
    toggle: toggleWindow,
    closeAll: closeAll,
    resetLayout: resetLayout,
    isDesktopActive: function () { return activeDesktop; },
    isOpen: function (id) {
      var st = store && store.getState(id);
      return !!(st && st.open && !st.minimized);
    },
    subscribe: function (fn) {
      if (typeof fn === 'function') listeners.push(fn);
    },
    syncViewportMode: syncViewportMode,
  };
});
