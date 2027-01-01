/**
 * ui/l1-window-manager.js — 《放置天堂 HD-2D》v4.0 經典 PC 領域化多視窗管理器
 *
 * - 桌機啟用 html.l1-v4-client 全螢幕經典客戶端多視窗模式（判準見 shouldUseDesktopClient：與 afk-mobile 同一條，觸控平板／手機橫拿不啟用）
 * - 依原廠 10 格金磚與領域劃分系統化組織為 9 大領域視窗＋1 系統選單（廢除雜湊工作台大鍋飯）：
 *   1. stats     角色狀態（含改名、經典／城主徽章、並排裝備／技能捷徑）
 *   2. equip     角色裝備（裝備紙娃娃 / 配裝比較 / 強化試算）
 *   3. bag       背包與鍛造（武器 / 防具 / 道具＋搜尋框 #afk-isearch / 連衝強化 / 整理清倉）
 *   4. skill     技能與魔法（附自動施放捷徑）
 *   5. community 組隊（隊伍 / 技能 / 戰術）
 *   6. journal   戰績與社交（本圖統計 / 掛機總覽 / 離線紀錄 / 血盟 / 競技）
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
  var DOCK_CLEAR_H = 242;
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
      width: 504,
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
      width: 512,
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
      title: '組隊',
      width: 288,
      height: 430,
      wideWidth: 392,
      wideHeight: 472,
      minWidth: 236,
      minHeight: 180,
      defaultPinned: true,
      allowShade: true,
      anchor: 'left',
      offsetX: 12,
      offsetY: 48,
      subTabs: [
        { id: 'squad', label: '隊伍', domId: 'squad-panel', squadInnerTab: 'team', renderFn: 'renderSquadPanel' },
        { id: 'recruit', label: '招募', customRender: 'recruit', preferWide: true },
        { id: 'skill', label: '技能', domId: 'squad-panel', squadInnerTab: 'skill', renderFn: 'renderSquadPanel', preferWide: true },
        { id: 'tactic', label: '戰術', customRender: 'tactic' },
        { id: 'legion', label: '分身整備', wbSection: 'legion', preferWide: true },
      ],
    },
    {
      id: 'journal',
      title: '戰績與社交',
      width: 520,
      height: 548,
      anchor: 'center',
      offsetX: -20,
      offsetY: 50,
      subTabs: [
        { id: 'audit', label: '本圖統計', domId: 'tab-audit', renderFn: 'renderAuditTab' },
        { id: 'analytics', label: '掛機總覽', wbSection: 'analytics' },
        { id: 'history', label: '離線紀錄', customRender: 'history' },
        { id: 'clan', label: '血盟', domId: 'tab-clan', renderFn: 'renderClanTab' },
        { id: 'pvp', label: '競技', domId: 'tab-pvp', renderFn: 'renderPvpTab' },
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
      title: '掛機助手',
      width: 446,
      height: 520,
      anchor: 'right',
      offsetX: 28,
      offsetY: 50,
      customKind: 'assistant',
      tools: [
        { label: '重新檢查', action: 'refreshAssistant' },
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
        { id: 'auto', label: '掛機自動化', domId: 'tab-automation', customRender: 'smartafkInline' },
        { id: 'sandbox', label: '魔改沙盒', wbSection: 'sandbox' },
        { id: 'plugins', label: '遊戲設定', customRender: 'plugins' },
      ],
    },
    {
      id: 'system',
      title: '系統選單與存檔',
      width: 360,
      height: 478,
      anchor: 'center',
      offsetX: 0,
      offsetY: 48,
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
    clan: { winId: 'journal', subTab: 'clan' },
    pvp: { winId: 'journal', subTab: 'pvp' },
    audit: { winId: 'journal', subTab: 'audit' },
    automation: { winId: 'settings', subTab: 'auto' },
  };

  // 向後相容工作台與舊視窗別名路由表（v6.0.4 單一桌機權威路由，8 項功能全數歸屬古典視窗）
  var WORKBENCH_ALIAS = {
    bag: { winId: 'bag', subTab: 'clean' },
    enhance: { winId: 'bag', subTab: 'enhance' },
    sim: { winId: 'equip', subTab: 'sim_ab' },
    sim_ab: { winId: 'equip', subTab: 'sim_ab' },
    sim_calc: { winId: 'equip', subTab: 'sim_calc' },
    analytics: { winId: 'journal', subTab: 'analytics' },
    smartafk: { winId: 'settings', subTab: 'auto', expandSmartAfk: true },
    sandbox: { winId: 'settings', subTab: 'sandbox' },
    squad: { winId: 'community', subTab: 'squad' },
    recruit: { winId: 'community', subTab: 'recruit' },
    legion: { winId: 'community', subTab: 'legion' },
  };
  var _pendingExpandSmartAfk = false;

  function resolveWindowTarget(id, subTab) {
    if (id === 'workbench') {
      var mapped = WORKBENCH_ALIAS[subTab || 'bag'] || { winId: 'bag', subTab: 'clean' };
      if (mapped.expandSmartAfk) _pendingExpandSmartAfk = true;
      return { winId: mapped.winId, subTab: mapped.subTab };
    }
    if (id === 'settings' && subTab === 'smartafk') {
      _pendingExpandSmartAfk = true;
      return { winId: 'settings', subTab: 'auto' };
    }
    if (id === 'social' || (id === 'community' && (subTab === 'clan' || subTab === 'pvp'))) {
      if (subTab === 'audit') return { winId: 'journal', subTab: 'audit' };
      return { winId: 'journal', subTab: subTab === 'pvp' ? 'pvp' : 'clan' };
    }
    if (id === 'squad') {
      return { winId: 'community', subTab: 'squad' };
    }
    return { winId: id, subTab: subTab };
  }

  /**
   * 純函式：將視窗縮放尺寸夾在最小與視口最大範圍內
   */
  function clampWindowSize(w, h, minW, minH, maxW, maxH) {
    var loW = Math.max(180, Math.floor(minW || 236));
    var loH = Math.max(120, Math.floor(minH || 180));
    var hiW = Math.max(loW, Math.floor(maxW || 1280));
    var hiH = Math.max(loH, Math.floor(maxH || 900));
    return {
      width: Math.min(hiW, Math.max(loW, Math.floor(w || loW))),
      height: Math.min(hiH, Math.max(loH, Math.floor(h || loH))),
    };
  }

  /**
   * 純函式：將視窗座標夾在可用舞台四邊之內（確保標題列永遠可拖曳、不掉出畫面）
   */
  function clampWindowRect(rect, viewport) {
    var vw = Math.max(320, Math.floor((viewport && viewport.width) || 1280));
    var vh = Math.max(240, Math.floor((viewport && viewport.height) || 614));
    var minW = 236;
    var minH = (rect && rect.shaded) ? 26 : 180;
    var w = Math.min(Math.max(minW, Math.floor(rect.width || 420)), Math.max(minW, vw - 16));
    var h = Math.min(Math.max(minH, Math.floor(rect.height || 480)), Math.max(minH, vh - 14));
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
    var minY = 52;
    if (base.y < minY) base = clampWindowRect({ x: base.x, y: minY, width: base.width, height: base.height }, viewport);
    if (!occupied || !occupied.length) return base;
    var GAP = 10;
    var cands = [base];
    for (var i = 0; i < occupied.length; i++) {
      var o = occupied[i];
      cands.push({ x: o.x - base.width - GAP, y: Math.max(minY, base.y), width: base.width, height: base.height });
      cands.push({ x: o.x + o.width + GAP, y: Math.max(minY, base.y), width: base.width, height: base.height });
    }
    for (var k = 1; k <= 5; k++) {
      cands.push({ x: 16 + 44 * k, y: Math.max(minY, 54 + 34 * k), width: base.width, height: base.height });
      cands.push({ x: base.x - 44 * k, y: Math.max(minY, base.y + 34 * k), width: base.width, height: base.height });
    }
    var best = base;
    var bestCost = Infinity;
    for (var c = 0; c < cands.length; c++) {
      var r = clampWindowRect(cands[c], viewport);
      if (r.y < minY && viewport && viewport.height > base.height + minY + 12) {
        r = clampWindowRect({ x: r.x, y: minY, width: r.width, height: r.height }, viewport);
      }
      var cost = 0;
      for (var j = 0; j < occupied.length; j++) {
        cost += overlapArea(r, occupied[j]);
        // 若標題列幾乎完全重疊（dx < 26 且 dy < 26），加重懲罰避免後開視窗把前視窗整塊壓死
        if (Math.abs(r.x - occupied[j].x) < 28 && Math.abs(r.y - occupied[j].y) < 28) {
          cost += 45000;
        }
      }
      if (cost < bestCost) { best = r; bestCost = cost; }
    }
    return best;
  }

  /**
   * 純函式：判斷常駐視窗是否應於進村時自動開啟
   * - 單人新手（無同行夥伴且帳號存檔角數 <= 1）首次進村不自動強開左上角「組隊（單人）」浮窗，避免白遮畫面。
   */
  function shouldAutoOpenPinnedWindow(winId, ctx) {
    ctx = ctx || {};
    if (winId === 'community') {
      var pCount = Number(ctx.partyCount || 0);
      var roleCount = Number(ctx.savedRoleCount != null ? ctx.savedRoleCount : 2);
      if (pCount <= 0 && roleCount <= 1) return false;
    }
    return true;
  }

  // v6.0.3 P2-1：事件失效快取＋早停（僅需判別是否 >1 名角色，找到第 2 名立即停止），消除 260ms HUD 輪詢每秒 61.5 次重解壓
  var _savedRolesCache = null;
  var _savedRolesCacheSlot = null;
  var _savedRolesStorageBound = false;

  function invalidateSavedRoleCountCache() {
    _savedRolesCache = null;
  }

  function bindSavedRolesInvalidationHooks() {
    if (typeof window === 'undefined') return;
    if (!_savedRolesStorageBound) {
      _savedRolesStorageBound = true;
      try {
        window.addEventListener('storage', function (ev) {
          if (!ev || !ev.key || String(ev.key).indexOf('lineage_idle_save_') === 0) invalidateSavedRoleCountCache();
        });
      } catch (eSt) {}
    }
    ['loadGame', 'loadDeleteSelected', 'startGame', 'importSave'].forEach(function (fnName) {
      try {
        var orig = window[fnName];
        if (typeof orig === 'function' && !orig.__l1RoleCacheWrapped) {
          var wrapped = function () {
            invalidateSavedRoleCountCache();
            var r = orig.apply(this, arguments);
            if (fnName === 'loadGame') {
              try { refreshAssistantBadgeAndBody(false); } catch (eAst) {}
            }
            return r;
          };
          wrapped.__l1RoleCacheWrapped = true;
          window[fnName] = wrapped;
        }
      } catch (eW) {}
    });
  }

  function countSavedRoles(opts) {
    bindSavedRolesInvalidationHooks();
    var stopAt = (opts && opts.stopAt > 0) ? Math.floor(opts.stopAt) : 2;
    var curSl = null;
    try { curSl = (typeof currentSlot !== 'undefined') ? currentSlot : (typeof window !== 'undefined' ? window.currentSlot : null); } catch (eSl) {}
    if (_savedRolesCache !== null && _savedRolesCacheSlot === curSl && _savedRolesCache.stopAt >= stopAt) {
      return _savedRolesCache.count;
    }
    var count = 0;
    try {
      if (typeof window !== 'undefined' && typeof window.slotSummary === 'function') {
        for (var s = 1; s <= 16; s++) {
          if (window.slotSummary(s)) {
            count++;
            if (count >= stopAt) break;
          }
        }
        _savedRolesCache = { count: count, stopAt: stopAt };
        _savedRolesCacheSlot = curSl;
        return count;
      }
    } catch (e) {}
    return 2;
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

    var defById = {};
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      defById[d.id] = d;
      var sv = savedPos[d.id];
      map[d.id] = {
        id: d.id,
        open: false,
        minimized: false,
        zIndex: BASE_Z,
        subTab: d.subTabs && d.subTabs.length ? d.subTabs[0].id : null,
        pos: sv && typeof sv.x === 'number' && typeof sv.y === 'number'
          ? { x: sv.x, y: sv.y }
          : null,
        size: sv && typeof sv.w === 'number' && typeof sv.h === 'number'
          ? { w: sv.w, h: sv.h }
          : null,
        pinned: d.defaultPinned ? (sv && sv.pinned === false ? false : true) : false,
        shaded: !!(sv && sv.shaded && d.allowShade),
        // 開窗當下算出的避讓位置：只用到這次關窗為止、不寫入位置記憶（別的視窗開關時才不會跟著跳）
        autoPos: null,
        // 由置頂模態面板暫收的來源標記；非空時隱藏且不列在縮小收納列
        suspendedBy: null,
      };
    }

    function persist() {
      if (!storage || typeof storage.setItem !== 'function') return;
      try {
        var out = {};
        for (var k in map) {
          if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
          var entry = map[k];
          var dSpec = defById[k];
          var unpinnedDefault = !!(dSpec && dSpec.defaultPinned && !entry.pinned);
          if (!entry.pos && !entry.size && !entry.shaded && !unpinnedDefault) continue;
          var rec = {};
          if (entry.pos) {
            rec.x = Math.floor(entry.pos.x);
            rec.y = Math.floor(entry.pos.y);
          }
          if (entry.size) {
            rec.w = Math.floor(entry.size.w);
            rec.h = Math.floor(entry.size.h);
          }
          if (entry.shaded) rec.shaded = true;
          if (unpinnedDefault) rec.pinned = false;
          out[k] = rec;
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
      st.suspendedBy = null;
      if (subTab) st.subTab = subTab;
      return focus(id);
    }

    function close(id) {
      var st = map[id];
      if (!st) return null;
      st.open = false;
      st.minimized = false;
      st.autoPos = null;
      st.suspendedBy = null;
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

    function closeTopmostNonPinned() {
      for (var i = order.length - 1; i >= 0; i--) {
        var tid = order[i];
        var dSpec = defById[tid];
        if (dSpec && dSpec.defaultPinned) continue;
        close(tid);
        return tid;
      }
      return null;
    }

    function closeAll() {
      var closed = [];
      for (var k in map) {
        if (Object.prototype.hasOwnProperty.call(map, k) && map[k].open) {
          map[k].open = false;
          map[k].minimized = false;
          map[k].autoPos = null;
          map[k].suspendedBy = null;
          closed.push(k);
        }
      }
      order = [];
      return closed;
    }

    // 暫收：等同縮小，但標記來源、不出現在收納列
    function suspend(id, tag) {
      var st = map[id];
      if (!st || !st.open || st.minimized) return null;
      var top = getTopId();
      var snap = { id: id, tag: tag || 'modal', subTab: st.subTab, wasTop: top === id, prevTop: top };
      st.minimized = true;
      st.suspendedBy = snap.tag;
      order = order.filter(function (x) { return x !== id; });
      return snap;
    }

    // 還原開啟狀態、分頁與疊放順序；期間玩家自行關閉或還原就不動
    function resume(snap) {
      var st = snap && map[snap.id];
      if (!st || st.suspendedBy !== snap.tag) return false;
      st.suspendedBy = null;
      if (!st.open || !st.minimized) return false;
      st.minimized = false;
      if (snap.subTab) st.subTab = snap.subTab;
      focus(snap.id);
      var pt = snap.prevTop && map[snap.prevTop];
      if (!snap.wasTop && pt && pt.open && !pt.minimized) focus(snap.prevTop);
      return true;
    }

    // 結束暫收但不還原（轉成一般縮小，收納列會出現）
    function release(snap) {
      var st = snap && map[snap.id];
      if (st && st.suspendedBy === snap.tag) st.suspendedBy = null;
    }

    function setPos(id, x, y) {
      var st = map[id];
      if (!st) return;
      st.pos = { x: Math.floor(x), y: Math.floor(y) };
      persist();
    }

    function setSize(id, w, h) {
      var st = map[id];
      if (!st) return;
      st.size = { w: Math.floor(w), h: Math.floor(h) };
      persist();
    }

    function setPinned(id, val) {
      var st = map[id];
      if (!st) return;
      st.pinned = !!val;
      persist();
    }

    function setShaded(id, val) {
      var st = map[id];
      if (!st) return;
      st.shaded = !!val;
      persist();
    }

    function resetPositions() {
      for (var k in map) {
        if (Object.prototype.hasOwnProperty.call(map, k)) {
          var dSpec = defById[k];
          map[k].pos = null;
          map[k].size = null;
          map[k].shaded = false;
          map[k].pinned = !!(dSpec && dSpec.defaultPinned);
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
      suspend: suspend,
      resume: resume,
      release: release,
      closeTopmost: closeTopmost,
      closeTopmostNonPinned: closeTopmostNonPinned,
      closeAll: closeAll,
      setPos: setPos,
      setSize: setSize,
      setPinned: setPinned,
      setShaded: setShaded,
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
  var lastShellRecruitOn = null;
  var editingRoleName = false;
  var tacticFoldState = { adv: false, members: false };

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
    var vh = typeof window !== 'undefined' ? Math.max(300, (window.innerHeight || 800) - DOCK_CLEAR_H - (window.AFK_BANNER ? window.AFK_BANNER.bottom() : 0)) : 614;
    return { width: vw, height: vh };
  }

  /**
   * 純函式：要不要啟用桌機全螢幕客戶端。
   * 與 ui/mobile-compact.js 匯出的 L1_DEVICE.isMobileViewport() 共享同一條判準
   * （寬 ≥1024 且非行動 UA → 桌機；否則觸控／行動 UA／寬 ≤820 → 手機），
   * 刻意不讀 body.m-mobile（手機殼可被玩家於逃生門獨立關掉），確保兩套版面 100% 互斥。
   */
  function shouldUseDesktopClient(env) {
    env = env || {};
    if (env.shellOff) return false;   // 玩家在外掛開關關掉「全螢幕客戶端版面」（逃生門）→ 一律走原本版面
    if (typeof window !== 'undefined' && window.L1_DEVICE && typeof window.L1_DEVICE.shouldUseDesktopClient === 'function') {
      return window.L1_DEVICE.shouldUseDesktopClient(env);
    }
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
      slot.innerHTML = '<div class="l1-win-empty">工作台分頁載入失敗，請關閉視窗重試或重新整理頁面。</div>';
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

  function isGameScreenVisible() {
    if (typeof document === 'undefined') return false;
    var gs = document.getElementById('game-screen');
    return !!(gs && !gs.classList.contains('hidden'));
  }

  function syncSquadEmptyHint(panelEl, mode) {
    if (!panelEl) return;
    var isSkillView = (mode === 'skill');
    var hint = document.getElementById('l1-squad-empty-hint');
    if (!hint) {
      hint = document.createElement('div');
      hint.id = 'l1-squad-empty-hint';
      hint.className = 'l1-squad-empty-hint hidden';
      hint.innerHTML =
        '<div class="l1-squad-empty-title">目前隊伍尚無同行夥伴</div>' +
        '<div class="l1-squad-empty-desc">可從其餘 15 個存檔槽一鍵招募分身傭兵，<br>提升練功效率與 2D 討伐殿堂掉寶倍率。</div>' +
        '<div class="l1-squad-empty-actions">' +
          '<button type="button" class="l1-win-tool-btn is-accent" data-sq-act="recruit">一鍵招募分身傭兵</button>' +
          '<button type="button" class="l1-win-tool-btn" data-sq-act="tactic">戰術指令</button>' +
        '</div>';
      hint.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest('[data-sq-act]');
        if (!btn) return;
        var act = btn.getAttribute('data-sq-act');
        if (act === 'recruit') openWindow('community', 'recruit');
        else if (act === 'tactic') openWindow('community', 'tactic');
      });
      panelEl.appendChild(hint);
    }

    var teamPane = panelEl.querySelector('#squad-tab-team');
    var skillPane = panelEl.querySelector('#squad-tab-skill');
    var hasTeamUnits = !!(teamPane && teamPane.children && teamPane.children.length > 0 && teamPane.textContent.trim() !== '');
    var hasSkillUnits = !!(skillPane && skillPane.children && skillPane.children.length > 0 && skillPane.textContent.trim() !== '');
    var titleEl = hint.querySelector('.l1-squad-empty-title');
    var title = isSkillView ? '尚未招募傭兵' : '目前隊伍尚無同行夥伴';
    if (titleEl && titleEl.textContent !== title) titleEl.textContent = title;
    var recBtn = hint.querySelector('[data-sq-act="recruit"]');
    if (recBtn) {
      var shOn = !!(window.MOD_SHELL_INTEGRATE && (typeof window.MOD_SHELL_INTEGRATE.isEnabled !== 'function' || window.MOD_SHELL_INTEGRATE.isEnabled()));
      recBtn.classList.toggle('hidden', !shOn);
    }
    hint.classList.toggle('hidden', isSkillView ? hasSkillUnits : hasTeamUnits);
  }

  var TACTIC_TILE_SUBS = {
    balanced: '跟隨隊長',
    burst: '全力施法',
    tank: '保護後排',
    sustain: '優先急救',
    boss: '鎖定首領',
    custom: '自行微調'
  };

  function isShellRecruitEnabled() {
    var shell = (typeof window !== 'undefined') ? window.MOD_SHELL_INTEGRATE : null;
    if (!shell) return false;
    return (typeof shell.isEnabled === 'function') ? !!shell.isEnabled() : true;
  }

  function renderRecruitBody(slotEl, flashMsg, flashIsErr) {
    if (!slotEl) return;
    var shell = window.MOD_SHELL_INTEGRATE;
    if (!shell || typeof shell.scanAccountMercenarySlots !== 'function') {
      slotEl.innerHTML = '<div class="l1-win-recruit-wrap"><div class="l1-win-empty">16 槽分身招募模組尚未載入，請重新整理頁面後再試。</div></div>';
      return;
    }
    if (typeof shell.isEnabled === 'function' && !shell.isEnabled()) {
      slotEl.innerHTML = '<div class="l1-win-recruit-wrap"><div class="l1-win-empty">已關閉「原版介面整合」開關，16 槽分身快召已停用。<br>請改至城鎮傭兵公會操作，或於功能開關重新啟用。</div></div>';
      return;
    }
    var scan = shell.scanAccountMercenarySlots();
    if (!scan || !scan.ok) {
      slotEl.innerHTML = '<div class="l1-win-recruit-wrap"><div class="l1-win-empty">請先登入角色以檢視可招募的分身傭兵。</div></div>';
      return;
    }
    var chaNote = scan.isRoyal
      ? ('王族魅力 ' + scan.cha + '｜可帶 ' + scan.cap + ' 名（滿魅力 60 上限 7 名）')
      : ('非王族可帶 ' + scan.cap + ' 名（王族最高可帶 7 名）');
    var listHtml = scan.slots.length
      ? scan.slots.map(function (s) {
          var isAct = s.status === 'active';
          var isAvail = s.status === 'available';
          var disabled = (!isAct && !isAvail) || (isAvail && scan.openSlots <= 0);
          var btnLbl = isAct ? '解散' : (isAvail ? '招募' : s.statusLabel);
          var btnCls = isAct ? 'is-dismiss' : (isAvail ? 'is-hire' : 'is-locked');
          return '<div class="l1-rec-card' + (isAct ? ' is-active' : '') + '">' +
            '<div class="l1-rec-info">' +
              '<div class="l1-rec-name"><span class="l1-rec-slot">#' + esc(s.slot) + '</span><strong>' + esc(s.name) + '</strong><span class="l1-rec-lv">Lv.' + s.lv + ' ' + esc(s.clsName) + '</span></div>' +
              '<div class="l1-rec-sub">主手：' + esc(s.weaponText) + '｜狀態：<em>' + esc(s.statusLabel) + '</em></div>' +
            '</div>' +
            '<button type="button" class="l1-rec-btn ' + btnCls + '" data-rec-slot="' + esc(s.slot) + '"' + (disabled ? ' disabled' : '') + '>' + esc(btnLbl) + '</button>' +
          '</div>';
        }).join('')
      : '<div class="l1-win-empty">目前其他存檔槽沒有同模式的分身角色。<br>可回選角畫面多創幾個分身，就能免費編進傭兵團衝高掉寶倍率！</div>';

    var fillDisabled = (scan.openSlots <= 0 || scan.availableCount <= 0);
    var refDisabled = (scan.activeCount <= 0);
    slotEl.innerHTML =
      '<div class="l1-win-recruit-wrap">' +
        '<div class="l1-rec-head">' +
          '<div class="l1-rec-kpi-row">' +
            '<div class="l1-rec-kpi"><span>出戰傭兵</span><strong>' + scan.activeCount + ' / ' + scan.cap + '</strong></div>' +
            '<div class="l1-rec-kpi"><span>頭目掉寶倍率</span><strong class="is-gold">×' + scan.dropMult + ' / ×' + scan.maxDropMult + '</strong></div>' +
            '<div class="l1-rec-kpi"><span>待命分身</span><strong>' + scan.availableCount + ' 名</strong></div>' +
          '</div>' +
          '<div class="l1-rec-note">' + esc(chaNote) + '</div>' +
          '<div class="l1-rec-actions">' +
            '<button type="button" class="l1-rec-main-btn is-fill" id="l1-rec-fill-btn"' + (fillDisabled ? ' disabled' : '') + '>一鍵補滿最強傭兵</button>' +
            '<button type="button" class="l1-rec-main-btn" id="l1-rec-refresh-btn"' + (refDisabled ? ' disabled' : '') + '>同步更新裝備</button>' +
          '</div>' +
          (flashMsg ? ('<div class="l1-rec-flash' + (flashIsErr ? ' is-err' : '') + '">' + esc(flashMsg) + '</div>') : '') +
        '</div>' +
        '<div class="l1-rec-list">' + listHtml + '</div>' +
      '</div>';

    var fillBtn = slotEl.querySelector('#l1-rec-fill-btn');
    if (fillBtn) {
      fillBtn.addEventListener('click', function () {
        var res = shell.quickFillBestMercenaries();
        renderRecruitBody(slotEl, res && res.message, !(res && res.ok));
      });
    }
    var refBtn = slotEl.querySelector('#l1-rec-refresh-btn');
    if (refBtn) {
      refBtn.addEventListener('click', function () {
        var res = shell.quickRefreshAllMercenaries();
        renderRecruitBody(slotEl, res && res.message, !(res && res.ok));
      });
    }
    slotEl.querySelectorAll('[data-rec-slot]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var res = shell.quickToggleMercenarySlot(btn.getAttribute('data-rec-slot'));
        renderRecruitBody(slotEl, res && res.message, !(res && res.ok));
      });
    });
  }

  function renderTacticBody(slotEl) {
    if (!slotEl) return;
    var cmd = window.MOD_SQUAD_CMD;
    if (!cmd || typeof cmd.getCurrentStatusSummary !== 'function') {
      slotEl.innerHTML = '<div class="l1-win-tactic-wrap"><div class="l1-win-empty">戰術指令模組尚未載入，請確認版本更新後再試。</div></div>';
      return;
    }

    var summary = cmd.getCurrentStatusSummary('idle');
    var prefs = summary.prefs || cmd.createDefaultPrefs('balanced');
    var effCfg = summary.effectiveConfig || {};
    var order = Array.isArray(cmd.TEMPLATE_ORDER) ? cmd.TEMPLATE_ORDER : [];
    var tpls = cmd.SQUAD_TEMPLATES || {};
    var persist = summary.persistStatus || { ok: true, persistent: true, degraded: false, message: '' };

    // 彙整目前可指揮隊員（傭兵 / 出戰寵物 / 召喚獸；城堡護衛維持原行為）
    var liveUnits = [];
    try {
      var p = (typeof player !== 'undefined' && player && player.cls) ? player : null;
      var skDb = (typeof DB !== 'undefined' && DB && DB.skills) ? DB.skills : {};
      var addUnits = function (arr, kind, kindLabel, aliveOnly, getName) {
        (arr || []).forEach(function (u) {
          if (!u || (aliveOnly && (u._downed || (u.hp || 0) <= 0))) return;
          var sid = cmd.resolveMemberStableId(u, kind);
          liveUnits.push({
            stableId: sid, kind: kind, kindLabel: kindLabel,
            slotLabel: (kind === 'merc' && u._slot != null) ? ('#' + u._slot) : '',
            lv: Math.max(1, Math.floor(Number(u.lv) || 1)),
            name: getName(u), downed: aliveOnly ? false : !!u._downed,
            caps: cmd.getMemberCapabilities(u, kind, skDb),
            order: cmd.getMemberOrder(sid), guardTarget: cmd.getMemberGuardTarget(sid),
            individualHealPct: (kind === 'merc' && u._healHpPct != null) ? u._healHpPct : (kind === 'merc' ? 70 : 0)
          });
        });
      };
      if (p) {
        addUnits(p.allies, 'merc', '傭兵', false, function (a) { return a._allyName || a.name || '傭兵'; });
        if (typeof petsOutList === 'function') addUnits(petsOutList(), 'pet', '寵物', false, function (pt) { return pt.name || pt.form || '寵物'; });
        if (typeof summonV2List === 'function') addUnits(summonV2List(), 'summon', '召喚', true, function (sm) { return sm.name || sm.form || '召喚獸'; });
        if (typeof necroSkeletonList === 'function') addUnits(necroSkeletonList(), 'summon', '骸骨', true, function (sk) { return sk.name || sk.form || '召喚骸骨'; });
      }
    } catch (eUnit) {}

    var cardsHtml = order.map(function (tid) {
      var t = tpls[tid];
      if (!t) return '';
      var isSelected = prefs.templateId === tid;
      var isEffective = summary.active && summary.effectiveTemplateId === tid;
      var label = esc(t.name || t.label || tid);
      var mark = isEffective && !isSelected ? ' · 自動' : '';
      var subTxt = TACTIC_TILE_SUBS[tid] || ('治療 ' + t.healThresholdPct + '%');
      return '<button type="button" class="l1-win-tactic-btn is-tile' + (isSelected ? ' is-on' : '') + (isEffective && !isSelected ? ' is-auto-on' : '') + '" data-tactic-id="' + esc(tid) + '" title="' + esc(t.desc || '') + '">' +
        '<span class="l1-win-tactic-name">' + label + mark + '</span>' +
        '<span class="l1-tactic-tile-sub">' + esc(subTxt) + '</span>' +
      '</button>';
    }).join('');

    var isCustomOn = prefs.templateId === cmd.CUSTOM_TEMPLATE_ID;
    var customCfg = prefs.custom || {};
    var customHeal = customCfg.healThresholdPct != null ? customCfg.healThresholdPct : 55;
    cardsHtml += '<button type="button" class="l1-win-tactic-btn is-tile' + (isCustomOn ? ' is-on' : '') + '" data-tactic-id="custom" title="以目前模板為起點，自訂集火、救援、治療線（0 停用）與保留魔力比例。">' +
      '<span class="l1-win-tactic-name">自訂戰術</span>' +
      '<span class="l1-tactic-tile-sub">' + TACTIC_TILE_SUBS.custom + '</span>' +
    '</button>';

    var activeDescText = isCustomOn
      ? '自訂：以「' + esc((tpls[customCfg.baseTemplateId] && tpls[customCfg.baseTemplateId].label) || '均衡推進') + '」為起點，可微調集火、治療線與保留魔力。'
      : esc((tpls[prefs.templateId] && tpls[prefs.templateId].desc) || effCfg.desc || '');

    var customEditorHtml = isCustomOn ? [
      '<div class="l1-tactic-custom-box">',
      '  <div class="l1-tactic-subhead">自訂參數</div>',
      '  <label class="l1-tactic-chk"><input type="checkbox" data-tactic-custom="focusLeader"' + (customCfg.focusLeader ? ' checked' : '') + '> 集火隊長目標</label>',
      '  <div class="l1-tactic-num-row"><span>治療線（0 停用）</span><input type="number" min="0" max="100" step="5" data-tactic-custom="healThresholdPct" value="' + esc(String(customHeal)) + '"><span>%</span></div>',
      '</div>'
    ].join('') : '';

    var guardTargetOptions = [{ id: 'leader', label: '隊長' }].concat(
      liveUnits.filter(function (u) { return u.kind === 'merc' || u.kind === 'pet'; }).map(function (u) {
        return { id: u.stableId, label: u.name + (u.slotLabel ? (' ' + u.slotLabel) : (' [' + u.kindLabel + ']')) };
      })
    );

    var customOrderCnt = 0;
    var membersHtml = '';
    if (!liveUnits.length) {
      membersHtml = '<div class="l1-tactic-empty">等待隊員加入（可先預先設定模板）</div>';
    } else {
      membersHtml = liveUnits.map(function (u) {
        if (u.order && u.order !== 'template') customOrderCnt += 1;
        var optsHtml = cmd.VALID_MEMBER_ORDERS.map(function (ord) {
          var lbl = (cmd.MEMBER_ORDER_LABELS && cmd.MEMBER_ORDER_LABELS[ord]) || ord;
          var disReason = u.caps && u.caps.disabledOrders && u.caps.disabledOrders[ord];
          var sel = u.order === ord ? ' selected' : '';
          var dis = disReason ? ' disabled' : '';
          var optText = disReason ? (lbl + '（' + disReason + '）') : lbl;
          return '<option value="' + esc(ord) + '"' + sel + dis + '>' + esc(optText) + '</option>';
        }).join('');
        var guardPool = guardTargetOptions.filter(function (g) { return g.id !== u.stableId; });
        var guardHtml = u.order === 'guard' ? (
          '<label class="l1-tactic-guard-row"><span>護衛對象</span><select class="l1-tactic-sel" data-member-guard="' + esc(u.stableId) + '">' +
          guardPool.map(function (g) {
            return '<option value="' + esc(g.id) + '"' + (u.guardTarget === g.id ? ' selected' : '') + '>' + esc(g.label) + '</option>';
          }).join('') +
          '</select></label>'
        ) : '';
        var tagParts = ['Lv.' + u.lv];
        if (u.slotLabel) tagParts.push(u.slotLabel);
        else tagParts.push(u.kindLabel);
        if (u.downed) tagParts.push('倒地');
        return '<div class="l1-tactic-member-row is-compact">' +
          '<div class="l1-tactic-member-inline">' +
            '<span class="l1-tactic-member-label"><strong>' + esc(u.name) + '</strong><em>' + esc(tagParts.join(' ')) + '</em></span>' +
            '<select class="l1-tactic-sel is-compact" data-member-order="' + esc(u.stableId) + '">' + optsHtml + '</select>' +
          '</div>' +
          guardHtml +
        '</div>';
      }).join('');
    }

    var effLabel = effCfg.label || summary.effectiveTemplateId || '均衡推進';
    var badgeText = !summary.enabled
      ? '模組已停用'
      : (!prefs.applyToIdle
        ? '未啟用'
        : (summary.source === 'auto' ? ('自動 · ' + effLabel) : ('已生效 · ' + effLabel)));
    var badgeCls = !summary.enabled || !prefs.applyToIdle
      ? 'is-disabled'
      : (summary.source === 'auto' ? 'is-auto' : 'is-manual');

    var persistNoticeHtml = (persist.degraded || !persist.persistent) && persist.message
      ? '<div class="l1-tactic-warn">' + esc(persist.message) + '</div>'
      : '';

    var advSummaryText = '進階策略（自動：' + (prefs.autoSwitch ? '開' : '關')
      + ' · 治療：' + (prefs.healThresholdSource === 'template' ? '模板' : '沿用')
      + ' · 留魔：' + (prefs.reserveMpPct || 0) + '%）';
    var membersSummaryText = !liveUnits.length
      ? '個別隊員指令（等待隊員加入）'
      : ('個別隊員指令（' + liveUnits.length + ' 員 · ' + (customOrderCnt > 0 ? (customOrderCnt + ' 員個別設定') : '全員跟隨模板') + '）');

    slotEl.innerHTML = [
      '<div class="l1-win-tactic-wrap">',
      '  <div class="l1-tactic-master-bar">',
      '    <label class="l1-tactic-master-chk"><input type="checkbox" data-tactic-pref="applyToIdle"' + (prefs.applyToIdle ? ' checked' : '') + '> <span>啟用戰術接管</span></label>',
      '    <span class="l1-tactic-badge ' + badgeCls + '">' + esc(badgeText) + '</span>',
      '  </div>',
      persistNoticeHtml,
      '  <div class="l1-win-tactic-grid is-tile-grid">' + cardsHtml + '</div>',
      '  <div class="l1-tactic-active-desc">' + activeDescText + '</div>',
      customEditorHtml,
      '  <details class="l1-tactic-fold" data-tactic-fold="adv"' + (tacticFoldState.adv ? ' open' : '') + '>',
      '    <summary class="l1-tactic-fold-summary">' + esc(advSummaryText) + '</summary>',
      '    <div class="l1-tactic-fold-body">',
      '      <label class="l1-tactic-chk"><input type="checkbox" data-tactic-pref="autoSwitch"' + (prefs.autoSwitch ? ' checked' : '') + '> 自動切換（低血 ≤30% → 首領 → 群怪 ≥5）</label>',
      '      <label class="l1-tactic-chk"><input type="checkbox" data-tactic-pref="priorityRescue"' + (prefs.priorityRescue ? ' checked' : '') + '> 優先救援（HP ≤ 25% 可動用保留魔力治療）</label>',
      '      <div class="l1-tactic-num-row"><span>治療門檻來源</span><select class="l1-tactic-sel" data-tactic-pref="healThresholdSource">',
      '        <option value="member"' + (prefs.healThresholdSource !== 'template' ? ' selected' : '') + '>沿用隊員（含 0）</option>',
      '        <option value="template"' + (prefs.healThresholdSource === 'template' ? ' selected' : '') + '>跟隨模板治療線</option>',
      '      </select></div>',
      '      <div class="l1-tactic-num-row"><span>保留魔力比例</span><input type="number" min="0" max="100" step="5" data-tactic-pref="reserveMpPct" value="' + esc(String(prefs.reserveMpPct || 0)) + '"><span>%</span></div>',
      '    </div>',
      '  </details>',
      '  <details class="l1-tactic-fold" data-tactic-fold="members"' + (tacticFoldState.members ? ' open' : '') + '>',
      '    <summary class="l1-tactic-fold-summary">' + esc(membersSummaryText) + '</summary>',
      '    <div class="l1-tactic-fold-body">' + membersHtml + '</div>',
      '  </details>',
      '</div>',
    ].join('');

    slotEl.setAttribute('data-tactic-sig', [
      summary.effectiveTemplateId,
      summary.source,
      summary.reason || '',
      prefs.templateId,
      prefs.applyToIdle ? '1' : '0',
      prefs.autoSwitch ? '1' : '0',
      prefs.priorityRescue ? '1' : '0',
      prefs.healThresholdSource,
      prefs.reserveMpPct || 0,
      liveUnits.map(function (u) { return u.stableId + ':' + (u.downed ? 'D' : 'U') + ':' + u.order; }).join(','),
      persist.reason || ''
    ].join('|'));

    slotEl.querySelectorAll('details[data-tactic-fold]').forEach(function (det) {
      det.addEventListener('toggle', function () {
        var key = det.getAttribute('data-tactic-fold');
        if (key) tacticFoldState[key] = !!det.open;
      });
    });

    slotEl.onclick = function (ev) {
      var tBtn = ev.target && ev.target.closest('[data-tactic-id]');
      if (tBtn && typeof cmd.setActiveTemplateId === 'function') {
        var nextId = tBtn.getAttribute('data-tactic-id');
        var prevActive = !!prefs.applyToIdle;
        var prevEff = summary.effectiveTemplateId;
        try {
          if (!prevActive && typeof cmd.updatePrefs === 'function') {
            cmd.updatePrefs({ applyToIdle: true });
          }
          cmd.setActiveTemplateId(nextId);
          if (typeof cmd.markManualTemplateLogged === 'function') {
            cmd.markManualTemplateLogged(nextId);
          } else {
            cmd.clearIdleRuntimeState();
          }
          renderTacticBody(slotEl);
          if (typeof window.renderSquadPanel === 'function') {
            try { window.renderSquadPanel(); } catch (_) {}
          }
          if (!prevActive || prevEff !== nextId) {
            var nextCfg = cmd.getActiveTemplate();
            var msg = '【隊伍戰術】手動切換為「' + ((nextCfg && nextCfg.label) || nextId) + '」（已退出自動切換，下一次決策生效）。';
            if (typeof window.logCombat === 'function') window.logCombat(msg, 'info', 'mercenary');
            else if (typeof window.addLog === 'function') window.addLog(msg, 'info');
          }
        } catch (eTac) {}
        return;
      }
      var navBtn = ev.target && ev.target.closest('[data-tactic-nav]');
      if (navBtn) {
        var nav = navBtn.getAttribute('data-tactic-nav');
        if (nav === 'squad') openWindow('community', 'squad');
      }
    };

    slotEl.onchange = function (ev) {
      var el = ev.target;
      if (!el) return;
      var scheduleRender = function () {
        setTimeout(function () {
          if (slotEl && slotEl.isConnected) renderTacticBody(slotEl);
          if (typeof window.renderSquadPanel === 'function') {
            try { window.renderSquadPanel(); } catch (_) {}
          }
        }, 0);
      };
      var prefKey = el.getAttribute('data-tactic-pref');
      if (prefKey) {
        var patch = {};
        if (el.type === 'checkbox') patch[prefKey] = !!el.checked;
        else if (el.type === 'number') patch[prefKey] = Number(el.value);
        else patch[prefKey] = el.value;
        cmd.updatePrefs(patch);
        if (prefKey === 'autoSwitch' && !el.checked) cmd.clearIdleRuntimeState();
        scheduleRender();
        return;
      }
      var customKey = el.getAttribute('data-tactic-custom');
      if (customKey) {
        var cPatch = {};
        cPatch[customKey] = el.type === 'checkbox' ? !!el.checked : Number(el.value);
        cmd.updatePrefs({ custom: cPatch });
        scheduleRender();
        return;
      }
      var memOrdId = el.getAttribute('data-member-order');
      if (memOrdId) {
        cmd.setMemberOrder(memOrdId, el.value);
        scheduleRender();
        return;
      }
      var memGuardId = el.getAttribute('data-member-guard');
      if (memGuardId) {
        cmd.setMemberGuardTarget(memGuardId, el.value);
        scheduleRender();
      }
    };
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
    if (window.L1_GAME_SETTINGS && typeof window.L1_GAME_SETTINGS.renderSettingsPanel === 'function') {
      window.L1_GAME_SETTINGS.renderSettingsPanel(slotEl, {
        triggerToolAction: triggerToolAction,
        clickFirstAvailable: clickFirstAvailable,
        resetLayout: resetLayout,
      });
      return;
    }
    slotEl.innerHTML = '<div class="l1-win-empty">遊戲設定模組尚未就緒，請重新整理頁面。</div>';
  }

  function renderSmartAfkInlineBody(slotEl) {
    var autoOpen = !!_pendingExpandSmartAfk;
    _pendingExpandSmartAfk = false;
    var existing = slotEl.querySelector('#l1-smartafk-adv');
    if (!existing) {
      slotEl.innerHTML = '<details id="l1-smartafk-adv" class="l1-gs-advanced" style="margin-top:10px"' + (autoOpen ? ' open' : '') + '>'
        + '<summary>進階：智慧掛機推圖與節流參數（預設折疊）</summary>'
        + '<div id="l1-smartafk-adv-host" style="padding:8px 4px 2px"></div>'
        + '</details>';
      existing = slotEl.querySelector('#l1-smartafk-adv');
      var host = slotEl.querySelector('#l1-smartafk-adv-host');
      var mountIfOpen = function () {
        if (existing && existing.open && host && window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.mountSection === 'function') {
          window.MOD_WORKBENCH.mountSection('smartafk', host, { compact: false, showExpandBtn: false });
        }
      };
      if (existing) existing.addEventListener('toggle', mountIfOpen);
      mountIfOpen();
    } else if (autoOpen && !existing.open) {
      existing.open = true;
    }
  }

  // v6.0.5 P1-3：保留掛機助手選卡、提示與折疊展開狀態，避免 15 秒輪詢重繪蓋掉玩家未按套用的選擇
  var assistUiState = { pickedPreset: null, flashMsg: '', flashIsErr: false, foldAdv: false, foldDiag: false, foldHarvest: true, foldRadar: null, wishPickId: '', wishKeyword: '', lastRoleScope: '' };

  function buildAdviceCardsHtml(adviceList) {
    var topAdvice = Array.isArray(adviceList) ? adviceList.slice(0, 3) : [];
    return topAdvice.length ? topAdvice.map(function (a) {
      return '<div class="l1-assist-item" data-level="' + esc(a.level || 'low') + '">'
        + '<div class="l1-assist-txt"><strong>' + esc(a.title) + '</strong><span>' + esc(a.detail) + '</span></div>'
        + '<button type="button" class="l1-win-tool-btn" data-ast-go="' + esc(a.actionTarget) + '">' + esc(a.actionLabel) + '</button>'
        + '</div>';
    }).join('') : '<div class="l1-win-empty">目前補給、背包與存檔皆處於健康狀態。</div>';
  }

  function bindAdviceButtons(scopeEl, onCloseCb) {
    scopeEl.querySelectorAll('[data-ast-go]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tgt = btn.getAttribute('data-ast-go');
        if (typeof onCloseCb === 'function') onCloseCb();
        if (window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.runAction === 'function') window.MOD_ASSISTANT.runAction(tgt);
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
      if (body) renderAssistantBody(body, list, undefined, undefined, undefined, { isTimerRefresh: !forceRenderBody });
    }
    var fbModal = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('mod-assist-fallback-modal') : null;
    var fbBody = typeof document !== 'undefined' && typeof document.querySelector === 'function' ? document.querySelector('#mod-assist-fallback-modal .l1-assist-fb-body') : null;
    if (fbBody) renderAssistantBody(fbBody, list, undefined, undefined, undefined, { isTimerRefresh: !forceRenderBody, fallbackModal: true, onClose: function () { if (fbModal && typeof fbModal.remove === 'function') fbModal.remove(); else if (fbModal && fbModal.style) fbModal.style.display = 'none'; } });
    emitChange();
    return { level: assistLevel, count: assistCount };
  }

  function renderAssistantBody(bodyEl, adviceList, flashMsg, flashIsErr, pickedPreset, opts) {
    var o = opts || {};
    var smart = window.MOD_SMART_AFK;
    var lazy = (smart && typeof smart.getLazyModeStatus === 'function')
      ? smart.getLazyModeStatus()
      : { enabled: false, roleScope: '', mode: 'custom', modeLabel: '自訂', hasBackup: false, current: {}, lastReason: '' };
    var presets = (smart && smart.LAZY_PRESETS) || {};
    var order = (smart && smart.LAZY_PRESET_ORDER) || ['safe', 'exp', 'gold'];

    var curScope = String(lazy.roleScope || '');
    if (curScope !== assistUiState.lastRoleScope) {
      assistUiState.lastRoleScope = curScope;
      assistUiState.pickedPreset = null;
      assistUiState.flashMsg = '';
      assistUiState.flashIsErr = false;
      assistUiState.foldHarvest = true;
      assistUiState.foldRadar = null;
      assistUiState.wishPickId = '';
      assistUiState.wishKeyword = '';
    }
    if (pickedPreset !== undefined) assistUiState.pickedPreset = presets[pickedPreset] ? pickedPreset : null;
    if (flashMsg !== undefined) {
      assistUiState.flashMsg = String(flashMsg || '');
      assistUiState.flashIsErr = !!flashIsErr;
    }

    var selectedId = (assistUiState.pickedPreset && presets[assistUiState.pickedPreset])
      ? assistUiState.pickedPreset
      : (presets[lazy.mode] ? lazy.mode : 'safe');
    var curPlayer = getLivePlayer();
    var hasRole = !!(curPlayer && curPlayer.cls);
    var topAdvice = Array.isArray(adviceList) ? adviceList.slice(0, 3) : [];

    // 冷啟動若尚未載入軍團模組，自動背景補載 mod-legion-prep.js 並於就緒時立即重繪（正確呼叫 refreshAssistantBadgeAndBody）
    if (hasRole && !window.MOD_LEGION_PREP && window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.ensureModule === 'function' && !assistUiState._legionLoading) {
      assistUiState._legionLoading = true;
      try {
        window.MOD_WORKBENCH.ensureModule('legion');
        var pollTries = 0;
        var pollLegionReady = function () {
          pollTries++;
          if (window.MOD_LEGION_PREP) {
            assistUiState._legionLoading = false;
            refreshAssistantBadgeAndBody(true);
          } else if (pollTries < 20) {
            setTimeout(pollLegionReady, 250);
          } else {
            assistUiState._legionLoading = false;
          }
        };
        setTimeout(pollLegionReady, 200);
      } catch (eLg) { assistUiState._legionLoading = false; }
    }

    // 預先計算收菜與雷達摘要並納入 headerSig，確保 15 秒刷新時結算剛完成或雷達變動能立即重繪
    var harvest = (hasRole && window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.buildMorningHarvestSummary === 'function')
      ? window.MOD_ASSISTANT.buildMorningHarvestSummary({ player: curPlayer })
      : null;
    var wishlist = (hasRole && window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.getWishlistGoalStatus === 'function')
      ? window.MOD_ASSISTANT.getWishlistGoalStatus({ player: curPlayer })
      : null;
    var radar = (hasRole && window.MOD_LEGION_PREP && typeof window.MOD_LEGION_PREP.computeLegionOfflineRadar === 'function')
      ? window.MOD_LEGION_PREP.computeLegionOfflineRadar()
      : null;
    var harvestSig = (harvest && harvest.hasReport)
      ? [harvest.closeTs, harvest.loginTs, harvest.settledMs, harvest.died ? '1' : '0', harvest.alerts.map(function (a) { return a.id; }).join(',')].join(':')
      : 'none';
    var wishSig = (wishlist && wishlist.hasGoal)
      ? [wishlist.itemId, wishlist.acquired ? '1' : '0', wishlist.bossSource ? (wishlist.bossSource.sigilHave + ':' + (wishlist.bossSource.exchanged ? '1' : '0')) : '0'].join(':')
      : 'none';
    var radarSig = (radar && radar.ok && radar.totalRoles >= 2)
      ? radar.rows.map(function (r) { return r.slot + ':' + r.severity + ':' + r.statusText; }).join(',')
      : 'none';
    var trial = (hasRole && window.L1_SURVIVAL_TRIAL) ? window.L1_SURVIVAL_TRIAL.getView() : null;
    var headerSig = [curScope, lazy.mode, lazy.enabled ? '1' : '0', lazy.hasBackup ? '1' : '0', hasRole ? '1' : '0', selectedId, harvestSig, wishSig, radarSig, trial ? (trial.running ? 'run' : trial.text) : ''].join('|');

    // 若玩家正在操作心願下拉選單或搜尋框，15 秒背景定時刷新延後整段重繪（不打斷挑選）
    var activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    var interactingWish = !!(activeEl && (activeEl.id === 'l1-wish-select' || activeEl.id === 'l1-wish-search'));
    if (o.isTimerRefresh && (interactingWish || (bodyEl.getAttribute && bodyEl.getAttribute('data-assist-sig') === headerSig))) {
      var listEl = bodyEl.querySelector('.l1-assist-list');
      var hdEl = bodyEl.querySelector('.l1-assist-sec-hd');
      if (listEl) {
        listEl.innerHTML = buildAdviceCardsHtml(adviceList);
        if (hdEl) hdEl.textContent = '現在建議' + (topAdvice.length ? ('（' + topAdvice.length + '）') : '');
        bindAdviceButtons(listEl, o.onClose);
        return;
      }
    }

    var sbActive = !!(window.MOD_SANDBOX_RULES && typeof window.MOD_SANDBOX_RULES.isActive === 'function' && window.MOD_SANDBOX_RULES.isActive());
    var diag = (window.MOD_DIAG && typeof window.MOD_DIAG.collectReport === 'function') ? window.MOD_DIAG.collectReport() : null;
    var rt = diag && diag.runtime;
    var lsPct = (window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.estimateLocalStoragePct === 'function') ? window.MOD_ASSISTANT.estimateLocalStoragePct() : 0;
    var isRpg = !!(window.L1_MODE_CTRL && window.L1_MODE_CTRL.isRpgActive());

    var modeCardsHtml = order.map(function (pid) {
      var pr = presets[pid];
      if (!pr) return '';
      return '<button type="button" class="l1-lazy-card' + (selectedId === pid ? ' is-picked' : '') + (lazy.mode === pid ? ' is-live' : '') + '" data-lazy-pick="' + esc(pid) + '">'
        + '<span class="l1-lazy-head"><strong>' + esc(pr.label) + '</strong><em>' + esc(pr.badge || '') + '</em></span>'
        + '<span class="l1-lazy-desc">' + esc(pr.desc || '') + '</span></button>';
    }).join('');

    var disableReason = !lazy.enabled
      ? '「智慧掛機」開關目前已停用，請先於系統設定重新啟用後再套用模式。'
      : (!hasRole ? '請先登入角色再套用掛機模式。' : '');

    var lazyBoxHtml = '<div class="l1-lazy-box">'
      + '<div class="l1-lazy-top"><span>目前模式：<strong class="l1-lazy-badge' + (lazy.mode !== 'custom' ? ' is-on' : '') + '">' + esc(lazy.modeLabel) + '</strong></span><span class="l1-lazy-sub">只改目標、自動切圖、喝水線、買水與補箭</span></div>'
      + '<div class="l1-lazy-grid">' + modeCardsHtml + '</div>'
      + '<div class="l1-lazy-note">套用後會開啟自動切圖、買水與補箭（將消耗角色金幣），絕不碰賣裝、強化或倉庫。</div>'
      + '<div class="l1-lazy-actions">'
      + '<button type="button" id="l1-lazy-apply-btn" class="l1-win-tool-btn is-accent"' + (disableReason ? ' disabled' : '') + '>套用模式</button>'
      + '<button type="button" id="l1-lazy-restore-btn" class="l1-win-tool-btn"' + ((!lazy.hasBackup || !lazy.enabled || !hasRole) ? ' disabled' : '') + '>還原原本設定</button>'
      + '</div>'
      + (disableReason ? ('<div class="l1-lazy-flash is-err">' + esc(disableReason) + '</div>') : '')
      + (assistUiState.flashMsg ? ('<div class="l1-lazy-flash' + (assistUiState.flashIsErr ? ' is-err' : '') + '">' + esc(assistUiState.flashMsg) + '</div>') : '')
      + '</div>';

    var trialHtml = trial
      ? ('<div class="l1-lazy-box"><div class="l1-lazy-actions">'
        + '<button type="button" id="l1-survival-btn" class="l1-win-tool-btn is-accent"' + (trial.running ? ' disabled' : '') + '>' + (trial.running ? '試算中…' : '試算離線能撐多久') + '</button></div>'
        + (trial.text ? ('<div class="l1-lazy-flash' + (trial.isErr ? ' is-err' : '') + '">' + esc(trial.text) + '</div>') : '')
        + '</div>')
      : '';

    var foldsHtml = '<details class="l1-assist-fold" data-ast-fold="adv"' + (assistUiState.foldAdv ? ' open' : '') + '>'
      + '<summary>進階掛機設定（自動施法、節流門檻與推圖排行）</summary>'
      + '<div class="l1-assist-fold-body"><span>如需微調單項藥水、技能施放條件或切圖節流秒數，可前往自動化設定頁展開進階區。</span>'
      + '<button type="button" class="l1-win-tool-btn" data-ast-nav="smartafk">開啟自動化與進階掛機</button></div></details>'
      + '<details class="l1-assist-fold" data-ast-fold="diag"' + (assistUiState.foldDiag ? ' open' : '') + '>'
      + '<summary>系統診斷與存檔（' + (sbActive ? '沙盒' : (isRpg ? '2D 殿堂' : '正式放置')) + ' · 空間 ' + lsPct + '%）</summary>'
      + '<div class="l1-assist-fold-body"><div class="l1-assist-status"><span class="l1-assist-mode ' + (sbActive ? 'is-sb' : 'is-formal') + '">' + (sbActive ? '獨立沙盒模式' : (isRpg ? '2D 討伐殿堂' : '正式放置模式')) + '</span><span>寫入：' + (rt && rt.isWriter ? '主控寫入中' : '唯讀保護中') + ' ｜ 空間：' + lsPct + '%</span></div>'
      + '<div class="l1-lazy-actions"><button type="button" class="l1-win-tool-btn" data-ast-sys="saveNow">立即存檔</button><button type="button" class="l1-win-tool-btn" data-ast-sys="openVault">存檔保險箱</button><button type="button" class="l1-win-tool-btn" data-ast-sys="openConsole">魔改總控台</button></div></div></details>';

    var harvestHtml = '';
    if (harvest && harvest.hasReport) {
      var wishNameMatch = (wishlist && wishlist.hasGoal) ? wishlist.itemName : '';
      var dropChips = harvest.highlightDrops.length
        ? ('<div class="l1-harv-drops">' + harvest.highlightDrops.map(function (d) {
            var isWishHit = !!(wishNameMatch && d.name === wishNameMatch);
            return '<span class="l1-harv-chip is-' + esc(d.rarity || 'common') + (isWishHit ? ' is-wish-hit' : '') + '">' + (isWishHit ? '★ ' : '') + esc(d.name) + (d.count > 1 ? (' ×' + d.count) : '') + '</span>';
          }).join('') + '</div>')
        : '';
      var alertHtml = harvest.alerts.length
        ? ('<div class="l1-harv-alerts">' + harvest.alerts.map(function (al) {
            return '<div class="l1-harv-alert is-' + esc(al.level) + '">' + esc(al.text) + '</div>';
          }).join('') + '</div>')
        : '';
      var actHtml = harvest.quickActions.length
        ? ('<div class="l1-lazy-actions">' + harvest.quickActions.map(function (qa) {
            return '<button type="button" class="l1-win-tool-btn' + (qa.primary ? ' is-accent' : '') + '" data-harvest-act="' + esc(qa.target) + '">' + esc(qa.label) + '</button>';
          }).join('') + '</div>')
        : '';
      harvestHtml = '<details class="l1-assist-fold l1-harv-box" data-ast-fold="harvest"' + (assistUiState.foldHarvest ? ' open' : '') + '>'
        + '<summary>晨間收菜精華（' + esc(harvest.mapName) + ' · ' + esc(harvest.durationText) + (harvest.died ? ' · 途中陣亡' : '') + '）</summary>'
        + '<div class="l1-assist-fold-body">'
        + '<div class="l1-harv-stats"><span>經驗 <strong>+' + Number(harvest.exp || 0).toLocaleString() + '</strong></span><span>金幣 <strong>' + (harvest.gold >= 0 ? '+' : '') + Number(harvest.gold || 0).toLocaleString() + '</strong></span>' + (harvest.lv > 0 ? ('<span>升級 <strong>+' + harvest.lv + '</strong></span>') : '') + (harvest.totalKills > 0 ? ('<span>擊殺 <strong>' + Number(harvest.totalKills).toLocaleString() + '</strong></span>') : '') + '</div>'
        + dropChips + alertHtml + actHtml
        + '</div></details>';
    }

    var radarHtml = '';
    if (radar && radar.ok && radar.totalRoles >= 2) {
      var radarOpen = assistUiState.foldRadar !== null ? !!assistUiState.foldRadar : (radar.needAttentionCount > 0 || radar.readyHarvestCount > 0);
      var rTag = radar.needAttentionCount > 0
        ? (radar.needAttentionCount + ' 警示')
        : (radar.readyHarvestCount > 0 ? (radar.readyHarvestCount + ' 待收菜') : '全線穩定');
      var rRows = radar.rows.map(function (rw) {
        return '<div class="l1-radar-row is-' + esc(rw.severity) + '">'
          + '<div class="l1-radar-info"><strong>' + esc(rw.name) + '</strong> <span class="l1-radar-lv">Lv.' + rw.lv + ' ' + esc(rw.clsLabel) + '</span><div class="l1-radar-st">' + esc(rw.statusText) + '</div></div>'
          + (rw.canSwitch ? ('<button type="button" class="l1-win-tool-btn" data-radar-switch="' + rw.slot + '">切角</button>') : '<span class="l1-radar-cur">目前</span>')
          + '</div>';
      }).join('');
      radarHtml = '<details class="l1-assist-fold l1-radar-box" data-ast-fold="radar"' + (radarOpen ? ' open' : '') + '>'
        + '<summary>全軍團離線雷達（' + radar.totalRoles + ' 名角色 · ' + rTag + '）</summary>'
        + '<div class="l1-assist-fold-body"><div class="l1-radar-list">' + rRows + '</div></div></details>';
    }

    // v6.3.0 追裝目標卡片（每角 1 件心願裝，貫穿放置與討伐殿堂）
    var wishHtml = '';
    if (hasRole && window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.getWishlistGoalStatus === 'function') {
      if (wishlist && wishlist.hasGoal) {
        wishHtml = '<div class="l1-wish-box' + (wishlist.acquired ? ' is-done' : '') + '">'
          + '<div class="l1-wish-top"><span>追裝目標：<strong class="l1-wish-name">' + esc(wishlist.itemName) + '</strong></span>'
          + (wishlist.acquired ? '<span class="l1-wish-badge is-done">心願已達成</span>' : '<span class="l1-wish-badge">追蹤中</span>') + '</div>'
          + '<div class="l1-wish-note">' + esc(wishlist.progressNote) + '</div>'
          + '<div class="l1-lazy-actions">'
          + (!wishlist.acquired && wishlist.primaryAction ? ('<button type="button" class="l1-win-tool-btn is-accent" data-harvest-act="' + esc(wishlist.primaryAction.target) + '">' + esc(wishlist.primaryAction.label) + '</button>') : '')
          + '<button type="button" class="l1-win-tool-btn" data-wish-clear="1">' + (wishlist.acquired ? '更換下一個目標' : '清除目標') + '</button>'
          + '</div></div>';
      } else {
        var cands = (typeof window.MOD_ASSISTANT.listWishlistCandidates === 'function')
          ? window.MOD_ASSISTANT.listWishlistCandidates({ keyword: assistUiState.wishKeyword, limit: 40 })
          : [];
        var optsHtml = cands.map(function (c) {
          return '<option value="' + esc(c.id) + '"' + (assistUiState.wishPickId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
        }).join('');
        wishHtml = '<div class="l1-wish-box is-empty">'
          + '<div class="l1-wish-top"><span>追裝目標：<strong>尚未設定（每角 1 件心願裝）</strong></span></div>'
          + '<div class="l1-wish-pick-row">'
          + '<input type="text" class="l1-wish-sel" id="l1-wish-search" value="' + esc(assistUiState.wishKeyword || '') + '" placeholder="搜尋裝備名稱（預設列傳說）" style="max-width:130px" />'
          + '<select class="l1-wish-sel" id="l1-wish-select"><option value="">選擇心願裝備（' + cands.length + ' 件）…</option>' + optsHtml + '</select>'
          + '<button type="button" class="l1-win-tool-btn is-accent" data-wish-set="1">設為目標</button>'
          + '</div></div>';
      }
    }

    if (bodyEl.setAttribute) bodyEl.setAttribute('data-assist-sig', headerSig);
    var newbieWishLater = !!(hasRole && (!wishlist || !wishlist.hasGoal) && typeof player !== 'undefined' && player && Number(player.lv || 1) < 30);
    bodyEl.innerHTML = harvestHtml
      + (newbieWishLater ? '' : wishHtml)
      + lazyBoxHtml
      + trialHtml
      + (newbieWishLater ? wishHtml : '')
      + '<div class="l1-assist-sec-hd">現在建議' + (topAdvice.length ? ('（' + topAdvice.length + '）') : '') + '</div>'
      + '<div class="l1-assist-list">' + buildAdviceCardsHtml(adviceList) + '</div>'
      + radarHtml
      + foldsHtml;

    bodyEl.querySelectorAll('[data-ast-fold]').forEach(function (det) {
      var sum = det.querySelector('summary');
      if (!sum) return;
      sum.addEventListener('click', function () {
        var k = det.getAttribute('data-ast-fold');
        var nextOpen = !det.open;
        if (k === 'adv') assistUiState.foldAdv = nextOpen;
        else if (k === 'diag') assistUiState.foldDiag = nextOpen;
        else if (k === 'harvest') assistUiState.foldHarvest = nextOpen;
        else if (k === 'radar') assistUiState.foldRadar = nextOpen;
      });
    });
    bodyEl.querySelectorAll('[data-harvest-act]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tgt = btn.getAttribute('data-harvest-act') || '';
        if (tgt === 'lazy:safe' && smart && typeof smart.applyLazyPreset === 'function') {
          var sr = smart.applyLazyPreset('safe');
          renderAssistantBody(bodyEl, adviceList, sr && sr.message, !(sr && sr.ok), 'safe', o);
          return;
        }
        if (typeof o.onClose === 'function') o.onClose();
        if (tgt.indexOf('workbench:') === 0) {
          var tab = tgt.slice(10);
          if (activeDesktop) openWindow('workbench', tab);
          else if (window.MOD_SHELL_INTEGRATE && typeof window.MOD_SHELL_INTEGRATE.navigate === 'function') window.MOD_SHELL_INTEGRATE.navigate(tgt);
          else if (window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.open === 'function') window.MOD_WORKBENCH.open(tab);
        } else if (window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.runAction === 'function') {
          window.MOD_ASSISTANT.runAction(tgt);
        }
      });
    });
    var wishSelEl = bodyEl.querySelector('#l1-wish-select');
    if (wishSelEl) {
      wishSelEl.addEventListener('change', function () { assistUiState.wishPickId = wishSelEl.value || ''; });
    }
    var wishSearchEl = bodyEl.querySelector('#l1-wish-search');
    if (wishSearchEl) {
      wishSearchEl.addEventListener('change', function () {
        assistUiState.wishKeyword = wishSearchEl.value || '';
        renderAssistantBody(bodyEl, adviceList, '', false, selectedId, o);
      });
    }
    var wishSetBtn = bodyEl.querySelector('[data-wish-set]');
    if (wishSetBtn && window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.setWishlistGoal === 'function') {
      wishSetBtn.addEventListener('click', function () {
        var pickId = (wishSelEl ? wishSelEl.value : '') || assistUiState.wishPickId || '';
        if (!pickId) { renderAssistantBody(bodyEl, adviceList, '請先選擇一件心願裝備。', true, selectedId, o); return; }
        var rSet = window.MOD_ASSISTANT.setWishlistGoal(pickId, { player: curPlayer });
        if (rSet && rSet.ok) { assistUiState.wishPickId = ''; assistUiState.wishKeyword = ''; }
        renderAssistantBody(bodyEl, adviceList, rSet && rSet.ok ? ('已設為追裝目標：' + rSet.name) : '設定追裝目標失敗。', !(rSet && rSet.ok), selectedId, o);
      });
    }
    var wishClearBtn = bodyEl.querySelector('[data-wish-clear]');
    if (wishClearBtn && window.MOD_ASSISTANT && typeof window.MOD_ASSISTANT.clearWishlistGoal === 'function') {
      wishClearBtn.addEventListener('click', function () {
        window.MOD_ASSISTANT.clearWishlistGoal({ player: curPlayer });
        renderAssistantBody(bodyEl, adviceList, '已清除追裝目標，可重新選擇下一件心願裝。', false, selectedId, o);
      });
    }
    bodyEl.querySelectorAll('[data-radar-switch]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetSlot = Number(btn.getAttribute('data-radar-switch'));
        if (!window.MOD_LEGION_PREP || typeof window.MOD_LEGION_PREP.switchToSlotSafely !== 'function') return;
        var swRes = window.MOD_LEGION_PREP.switchToSlotSafely(targetSlot);
        if (swRes && swRes.ok) {
          if (typeof o.onClose === 'function') o.onClose();
        } else {
          var reasonMap = {
            rpg_active: '2D 戰鬥進行中，請先返回放置模式再切角。',
            offline_settling: '離線結算進行中，請待結算完成後再切換角色。',
            sandbox_active: '獨立魔改沙盒啟用期間停用跨槽切角。',
            not_active_writer: '目前分頁為唯讀保護狀態，請切回主控分頁操作。'
          };
          var errMsg = (swRes && reasonMap[swRes.reason]) || ('切換至槽 ' + targetSlot + ' 失敗，請稍後再試。');
          renderAssistantBody(bodyEl, adviceList, errMsg, true, selectedId, o);
        }
      });
    });
    bodyEl.querySelectorAll('[data-lazy-pick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        renderAssistantBody(bodyEl, adviceList, '', false, btn.getAttribute('data-lazy-pick'), o);
      });
    });
    var applyBtn = bodyEl.querySelector('#l1-lazy-apply-btn');
    if (applyBtn && smart && typeof smart.applyLazyPreset === 'function') {
      applyBtn.addEventListener('click', function () {
        var r = smart.applyLazyPreset(selectedId);
        renderAssistantBody(bodyEl, adviceList, r && r.message, !(r && r.ok), selectedId, o);
      });
    }
    var trialBtn = bodyEl.querySelector('#l1-survival-btn');
    if (trialBtn) {
      trialBtn.addEventListener('click', function () {
        window.L1_SURVIVAL_TRIAL.run().then(function () { refreshAssistantBadgeAndBody(true); });
        refreshAssistantBadgeAndBody(true);
      });
    }
    var restoreBtn = bodyEl.querySelector('#l1-lazy-restore-btn');
    if (restoreBtn && smart && typeof smart.restoreLazyBackup === 'function') {
      restoreBtn.addEventListener('click', function () {
        var r = smart.restoreLazyBackup();
        renderAssistantBody(bodyEl, adviceList, r && r.message, !(r && r.ok), selectedId, o);
      });
    }
    bindAdviceButtons(bodyEl, o.onClose);
    var advBtn = bodyEl.querySelector('[data-ast-nav="smartafk"]');
    if (advBtn) {
      advBtn.addEventListener('click', function () {
        if (typeof o.onClose === 'function') o.onClose();
        if (activeDesktop) openWindow('workbench', 'smartafk');
        else if (window.MOD_SHELL_INTEGRATE && typeof window.MOD_SHELL_INTEGRATE.navigate === 'function') window.MOD_SHELL_INTEGRATE.navigate('workbench:smartafk');
        else if (window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.open === 'function') window.MOD_WORKBENCH.open('smartafk');
      });
    }
    bodyEl.querySelectorAll('[data-ast-sys]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (typeof o.onClose === 'function') o.onClose();
        triggerToolAction(btn.getAttribute('data-ast-sys'));
      });
    });
  }

  function buildSystemBody(bodyEl) {
    var inRpg = !!(window.L1_MODE_CTRL && window.L1_MODE_CTRL.isRpgActive());
    var html = [
      '<div class="l1-sys-menu">',
      '  <button type="button" class="l1-sys-menu-btn is-primary" data-sysact="saveNow"><strong>立即存檔</strong><span>寫入目前角色正式進度至本機</span></button>',
      '  <button type="button" class="l1-sys-menu-btn" data-sysact="openVault"><strong>存檔保險箱</strong><span>管理本機版本快照備份與還原</span></button>',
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

    var inRpgNow = !!(typeof document !== 'undefined' && document.documentElement.classList.contains('l1-mode-rpg'));
    var gameReady = isGameScreenVisible() && !inRpgNow;
    var visible = activeDesktop && st.open && !st.minimized && (!def.defaultPinned || gameReady);
    var isShaded = !!(def.allowShade && st.shaded);
    winEl.classList.toggle('is-shaded', isShaded);
    var minBtn = winEl.querySelector('.l1-win-btn.is-min');
    if (minBtn && def.allowShade) {
      minBtn.textContent = isShaded ? '＋' : '─';
      minBtn.setAttribute('title', isShaded ? '展開組隊視窗' : '原地收折為細標題列');
    }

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
      var recruitAllowed = isShellRecruitEnabled();
      var btns = winEl.querySelectorAll('.l1-win-subtab');
      if (id === 'community' && st.subTab === 'recruit' && !recruitAllowed) {
        st.subTab = 'team';
      }
      var activeSpec = def.subTabs[0];
      for (var si = 0; si < def.subTabs.length; si++) {
        if (def.subTabs[si].id === st.subTab) activeSpec = def.subTabs[si];
      }
      if (st.subTab !== activeSpec.id) st.subTab = activeSpec.id;
      for (var bi = 0; bi < btns.length; bi++) {
        var subIdBtn = btns[bi].getAttribute('data-sub');
        if (id === 'community' && subIdBtn === 'recruit') {
          btns[bi].classList.toggle('hidden', !recruitAllowed);
        }
        btns[bi].classList.toggle('is-on', subIdBtn === activeSpec.id);
      }

      // 先處理背包搜尋框可見性
      if (def.hasSearchSlot) {
        syncBagSearchBar(winEl, !!activeSpec.showSearch);
      }

      // 依唯一 domId 切換原生 DOM 顯示／隱藏（支援多個頁籤共用 #squad-panel）
      var seenDom = {};
      var activeDomId = activeSpec.domId || '';
      for (var sj = 0; sj < def.subTabs.length; sj++) {
        var sub = def.subTabs[sj];
        if (!sub.domId || seenDom[sub.domId]) continue;
        seenDom[sub.domId] = true;
        var el = document.getElementById(sub.domId);
        if (!el) continue;
        el.classList.toggle('hidden', sub.domId !== activeDomId);
      }
      if (activeSpec.renderFn && typeof window[activeSpec.renderFn] === 'function') {
        try { window[activeSpec.renderFn](); } catch (e) {}
      }
      if (activeSpec.domId === 'squad-panel') {
        var sqEl = document.getElementById('squad-panel');
        if (sqEl) {
          if (activeSpec.squadInnerTab && typeof window.switchSquadTab === 'function') {
            try { window.switchSquadTab(activeSpec.squadInnerTab); } catch (eSw) {}
          }
          sqEl.classList.remove('hidden');
          sqEl.style.display = 'flex';
          syncSquadEmptyHint(sqEl, activeSpec.squadInnerTab || 'team');
        }
      } else if (id === 'community') {
        var sqHide = document.getElementById('squad-panel');
        if (sqHide) {
          sqHide.classList.add('hidden');
          sqHide.style.display = 'none';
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
          else if (activeSpec.customRender === 'tactic') renderTacticBody(customSlot);
          else if (activeSpec.customRender === 'recruit') renderRecruitBody(customSlot);
          else if (activeSpec.customRender === 'smartafkInline') renderSmartAfkInlineBody(customSlot);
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
      var mst = store.getState(mins[i]);
      if (mst && mst.suspendedBy) continue;
      var def = DEF_MAP[mins[i]];
      if (!def) continue;
      html.push('<button type="button" class="l1-tray-chip is-min" data-restore="' + def.id + '" title="點擊還原視窗">' + def.title + '</button>');
    }
    var nonPinnedOpen = store.getOpenIds().filter(function (wid) {
      var d = DEF_MAP[wid];
      return !(d && d.defaultPinned);
    }).length;
    if (nonPinnedOpen >= 2) {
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
      var curW = parseInt(winEl.style.width, 10) || def.width;
      var curH = parseInt(winEl.style.height, 10) || def.height;
      var clamped = clampWindowRect({
        x: origX + (ev.clientX - startX),
        y: origY + (ev.clientY - startY),
        width: curW,
        height: curH,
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

  function bindResize(resizeEl, winEl, id, dir) {
    if (!resizeEl) return;
    var mode = dir || 'se';
    var resizing = false;
    var startX = 0, startY = 0, origW = 0, origH = 0;

    resizeEl.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      ev.preventDefault();
      resizing = true;
      store.focus(id);
      startX = ev.clientX;
      startY = ev.clientY;
      origW = parseInt(winEl.style.width, 10) || DEF_MAP[id].width;
      origH = parseInt(winEl.style.height, 10) || DEF_MAP[id].height;
      winEl.classList.add('is-resizing');
      try { resizeEl.setPointerCapture(ev.pointerId); } catch (e) {}
    });

    resizeEl.addEventListener('pointermove', function (ev) {
      if (!resizing) return;
      var def = DEF_MAP[id];
      var minW = def.minWidth || 236;
      var minH = def.minHeight || 180;
      var vp = getStageViewport();
      var left = parseInt(winEl.style.left, 10) || 6;
      var top = parseInt(winEl.style.top, 10) || 6;
      var maxW = Math.max(minW, vp.width - left - 6);
      var maxH = Math.max(minH, vp.height - top - 6);
      var rawW = (mode === 's') ? origW : (origW + (ev.clientX - startX));
      var rawH = (mode === 'e') ? origH : (origH + (ev.clientY - startY));
      var sized = clampWindowSize(rawW, rawH, minW, minH, maxW, maxH);
      if (mode !== 's') winEl.style.width = sized.width + 'px';
      if (mode !== 'e') winEl.style.height = sized.height + 'px';
    });

    function endResize(ev) {
      if (!resizing) return;
      resizing = false;
      winEl.classList.remove('is-resizing');
      var def = DEF_MAP[id];
      var st = store.getState(id);
      var w = parseInt(winEl.style.width, 10) || def.width;
      var h = (st && st.shaded) ? ((st.size && st.size.h) || def.height) : (parseInt(winEl.style.height, 10) || def.height);
      store.setSize(id, w, h);
      try { resizeEl.releasePointerCapture(ev.pointerId); } catch (e) {}
      syncAllWindows();
    }

    resizeEl.addEventListener('pointerup', endResize);
    resizeEl.addEventListener('pointercancel', endResize);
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
        '<div class="l1-win-title-wrap">' +
          '<span class="l1-win-title">' + def.title + '</span>' +
          (def.defaultPinned ? '<span id="l1-comm-party-count" class="l1-comm-count">單人</span>' : '') +
        '</div>' +
        '<div class="l1-win-ctrl">' +
          '<button type="button" class="l1-win-btn is-min" title="' + (def.allowShade ? '原地收折為細標題列' : '縮小至右上收納列') + '" aria-label="縮小">─</button>' +
          '<button type="button" class="l1-win-btn is-close" title="關閉視窗" aria-label="關閉">✕</button>' +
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

      var mkResize = function (cls, title) {
        var d = document.createElement('div');
        d.className = cls;
        d.setAttribute('aria-hidden', 'true');
        d.setAttribute('title', title);
        w.appendChild(d);
        return d;
      };
      var resizeE = mkResize('l1-win-resize-e', '左右拖曳調整視窗寬度');
      var resizeS = mkResize('l1-win-resize-s', '上下拖曳調整視窗高度');
      var resizeHandle = mkResize('l1-win-resize', '拖曳調整視窗大小');

      (function (wid, winNode, headNode, resE, resS, resSE) {
        winNode.addEventListener('pointerdown', function () {
          if (store.getTopId() !== wid) {
            store.focus(wid);
            syncAllWindows();
          }
        });
        headNode.querySelector('.is-min').addEventListener('click', function () {
          var defItem = DEF_MAP[wid];
          if (defItem && defItem.allowShade) {
            var cur = store.getState(wid);
            store.setShaded(wid, !(cur && cur.shaded));
          } else {
            store.minimize(wid);
          }
          syncAllWindows();
        });
        headNode.querySelector('.is-close').addEventListener('click', function () {
          var defItem = DEF_MAP[wid];
          if (defItem && defItem.defaultPinned) store.setPinned(wid, false);
          store.close(wid);
          syncAllWindows();
        });
        bindDrag(headNode, winNode, wid);
        bindResize(resE, winNode, wid, 'e');
        bindResize(resS, winNode, wid, 's');
        bindResize(resSE, winNode, wid, 'se');
      })(def.id, w, head, resizeE, resizeS, resizeHandle);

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
    // 統一將 NPC 互動視窗掛載於 document.body，避免被 #col-center (z-index:1) 堆疊上下文鎖死在浮動視窗底下
    var tic = document.getElementById('town-interaction-container');
    if (tic && tic.parentNode !== document.body) {
      saveOrigAnchor(tic);
      document.body.appendChild(tic);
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
      try { if (typeof window.clanSiegeEndSession === 'function') window.clanSiegeEndSession(false); } catch (eCs) {}
      if (store) {
        for (var wi = 0; wi < WINDOW_DEFS.length; wi++) {
          var wst = store.getState(WINDOW_DEFS[wi].id);
          if (wst && wst.suspendedBy) wst.suspendedBy = null;
        }
      }
      unmountAllWorkbenches();
      document.documentElement.classList.remove('l1-v4-client');
      restoreAllNodes();
      renderTray();
      emitChange();
    }
  }

  var partyCount = 0;
  function partyHeight(count) {
    if (!count) return 196;
    // 標題、頁籤與內距共 72px，另留每列狀態文字的伸展空間。
    return Math.min(DEF_MAP.community.height, Math.max(DEF_MAP.community.minHeight, 72 + count * 84));
  }

  function setPartyCount(count) {
    var changed = count !== partyCount;
    partyCount = count;
    var st = store && store.getState('community');
    if (!activeDesktop || !st || !st.open || st.shaded) return;
    if (changed && !st.size && st.subTab === 'squad') syncWindowDom('community');
    if (st.subTab === 'squad' || st.subTab === 'skill') {
      syncSquadEmptyHint(document.getElementById('squad-panel'), st.subTab);
    }
  }

  // 位置優先序：玩家拖過的（位置記憶）＞這次開窗算的避讓位置＞預設擺位
  function currentRect(id, vp) {
    var def = DEF_MAP[id];
    var st = store && store.getState(id);
    if (!def || !st) return null;
    var p = st.pos || st.autoPos;
    var activeSpec = null;
    if (def.subTabs && def.subTabs.length) {
      activeSpec = def.subTabs[0];
      for (var si = 0; si < def.subTabs.length; si++) {
        if (def.subTabs[si].id === st.subTab) { activeSpec = def.subTabs[si]; break; }
      }
    }
    var preferWide = !!(activeSpec && activeSpec.preferWide && def.wideWidth);
    var w = st.size ? st.size.w : (preferWide ? def.wideWidth : def.width);
    var h = st.size ? st.size.h : (preferWide ? def.wideHeight : def.height);
    if (id === 'community' && !st.size) {
      // 保留左下角地名條（y≈vp.height-264）上方至少 10px 呼吸空間，避免招募／技能頁籤壓字
      var commMaxH = Math.max(240, vp.height - def.offsetY - 268);
      if (h > commMaxH) h = commMaxH;
    }
    var autoTeam = id === 'community' && !st.size && st.subTab === 'squad';
    if (autoTeam) h = Math.min(partyHeight(partyCount), vp.height - def.offsetY - 6);
    var isShaded = !!(def.allowShade && st.shaded);
    if (isShaded) h = 26;
    if (p) {
      return clampWindowRect({ x: p.x, y: p.y, width: w, height: h, shaded: isShaded }, vp);
    }
    // 依實際隊伍高度置放，避免短螢幕先用 430px 算位置而蓋住地圖列。
    if (autoTeam) return clampWindowRect({ x: def.offsetX, y: def.offsetY, width: w, height: h, shaded: isShaded }, vp);
    var base = computeDefaultRect(def, vp);
    if (w !== def.width || h !== def.height || isShaded) {
      return clampWindowRect({ x: base.x, y: base.y, width: w, height: h, shaded: isShaded }, vp);
    }
    return base;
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

  function syncPinnedWindows() {
    if (!store || !activeDesktop) return;
    var isRpg = !!(typeof document !== 'undefined' && document.documentElement.classList.contains('l1-mode-rpg'));
    var p = getLivePlayer();
    var ready = isGameScreenVisible() && !isRpg && !!(p && p.cls);
    var changed = false;
    var savedRoles = ready ? countSavedRoles() : 0;
    for (var i = 0; i < WINDOW_DEFS.length; i++) {
      var d = WINDOW_DEFS[i];
      if (!d.defaultPinned) continue;
      var st = store.getState(d.id);
      if (!st) continue;
      if (ready && st.pinned && !st.open && !st.minimized &&
          shouldAutoOpenPinnedWindow(d.id, { partyCount: partyCount, savedRoleCount: savedRoles })) {
        var hadOther = store.getOpenIds().length > 0;
        var prevTop = store.getTopId();
        prepareAutoPos(d.id);
        store.open(d.id, st.subTab || (d.subTabs && d.subTabs[0].id));
        if (hadOther && prevTop && prevTop !== d.id) {
          store.focus(prevTop);
        }
        changed = true;
      }
    }
    if (changed) syncAllWindows();
    syncNewbieAndDeathOverlays();
  }

  function openWindow(id, subTab) {
    if (!store) return;
    var resolved = resolveWindowTarget(id, subTab);
    if (resolved.winId === 'community' && resolved.subTab === 'recruit' && !isShellRecruitEnabled()) {
      return;
    }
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
    var def = DEF_MAP[resolved.winId];
    if (def && def.defaultPinned) {
      store.setPinned(resolved.winId, true);
      if (def.allowShade) store.setShaded(resolved.winId, false);
    }
    prepareAutoPos(resolved.winId);
    store.open(resolved.winId, resolved.subTab);
    syncAllWindows();
  }

  function closeWindow(id) {
    if (!store) return;
    var resolved = resolveWindowTarget(id);
    var def = DEF_MAP[resolved.winId];
    if (def && def.defaultPinned) store.setPinned(resolved.winId, false);
    store.close(resolved.winId);
    syncAllWindows();
  }

  function toggleWindow(id, subTab) {
    if (!store) return;
    var resolved = resolveWindowTarget(id, subTab);
    if (resolved.winId === 'community' && resolved.subTab === 'recruit' && !isShellRecruitEnabled()) {
      return;
    }
    if (!activeDesktop) { openWindow(id, subTab); return; }
    var def = DEF_MAP[resolved.winId];
    var cur = store.getState(resolved.winId);
    var willClose = !!(cur && cur.open && !cur.minimized && (!resolved.subTab || cur.subTab === resolved.subTab));
    if (def && def.defaultPinned) {
      store.setPinned(resolved.winId, !willClose);
      if (!willClose && def.allowShade) store.setShaded(resolved.winId, false);
    }
    prepareAutoPos(resolved.winId);
    store.toggle(resolved.winId, resolved.subTab);
    syncAllWindows();
  }

  function closeAll() {
    if (!store) return;
    var openIds = store.getOpenIds();
    for (var i = 0; i < openIds.length; i++) {
      var d = DEF_MAP[openIds[i]];
      if (d && d.defaultPinned) continue;
      store.close(openIds[i]);
    }
    syncAllWindows();
  }

  function resetLayout() {
    if (!store) return;
    store.resetPositions();
    if (window.L1_DOCK && typeof window.L1_DOCK.resetHudPositions === 'function') {
      try { window.L1_DOCK.resetHudPositions(); } catch (eHud) {}
    }
    syncPinnedWindows();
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
        // 2D 模式下若有開啟非固定領域視窗先關閉；否則交還給 2D 殿堂 Esc 處理
        var closedRpgWin = store.closeTopmostNonPinned();
        if (closedRpgWin) {
          ev.preventDefault();
          syncAllWindows();
        }
        return;
      }
      var rpgOverlay = document.getElementById('mod-rpg-overlay');
      if (rpgOverlay && rpgOverlay.style.display !== 'none' && !rpgOverlay.classList.contains('is-embedded')) return;
      var vaultModal = document.getElementById('mod-vault-modal');
      if (vaultModal) {
        vaultModal.remove();
        ev.preventDefault();
        return;
      }
      var consoleModal = document.getElementById('mod-console-modal');
      if (consoleModal) {
        consoleModal.remove();
        ev.preventDefault();
        return;
      }
      var itemModal = document.getElementById('item-modal');
      if (itemModal && !itemModal.classList.contains('hidden')) {
        if (typeof window.closeItemModal === 'function') {
          window.closeItemModal();
          ev.preventDefault();
        }
        return;
      }
      var whWin = document.getElementById('warehouse-window');
      if (whWin && !whWin.classList.contains('hidden')) {
        if (typeof window.closeWarehouseWindow === 'function') {
          window.closeWarehouseWindow();
          ev.preventDefault();
          return;
        }
      }
      var npcBox = document.getElementById('town-interaction-container');
      if (npcBox && !npcBox.classList.contains('hidden')) {
        if (typeof window.closeNpcInteraction === 'function') {
          window.closeNpcInteraction();
          ev.preventDefault();
          return;
        }
      }
      var closed = store.closeTopmostNonPinned();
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
        var inRpgR = !!(window.L1_MODE_CTRL && typeof window.L1_MODE_CTRL.isRpgActive === 'function' && window.L1_MODE_CTRL.isRpgActive());
        var hasRoleR = false;
        try { hasRoleR = !!(typeof player !== 'undefined' && player && player.cls); } catch (eR) {}
        if (!inRpgR && hasRoleR && window.L1_DOCK && typeof window.L1_DOCK.openBossBoard === 'function') {
          window.L1_DOCK.openBossBoard();
        } else if (window.MOD_RPG && typeof window.MOD_RPG.open === 'function') {
          window.MOD_RPG.open({ autoOpenBossHall: true });
        }
      }
    }
  }

  var tacticLiveTimer = null;
  function refreshVisibleTacticContainers() {
    var cmd = window.MOD_SQUAD_CMD;
    if (!cmd || typeof cmd.getCurrentStatusSummary !== 'function') return;
    var targets = [];
    if (activeDesktop && store) {
      var commSt = store.getState('community');
      if (commSt && commSt.open && !commSt.minimized && !commSt.shaded && commSt.subTab === 'tactic') {
        var commWin = document.getElementById('l1-win-community');
        var slot = commWin && commWin.querySelector('.l1-win-custom-slot');
        if (slot && !slot.classList.contains('hidden')) targets.push(slot);
      }
    }
    var mobileSlot = document.getElementById('squad-tab-tactic');
    if (mobileSlot && !mobileSlot.classList.contains('hidden') && mobileSlot.offsetParent !== null) {
      targets.push(mobileSlot);
    }
    if (!targets.length) return;
    var summary = cmd.getCurrentStatusSummary('idle');
    var prefs = summary.prefs || {};
    var persist = summary.persistStatus || {};
    var p = (typeof player !== 'undefined' && player && player.cls) ? player : null;
    var unitSig = '';
    if (p) {
      unitSig = (p.allies || []).filter(Boolean).map(function (a) {
        var sid = cmd.resolveMemberStableId(a, 'merc');
        return sid + ':' + (a._downed ? 'D' : 'U') + ':' + cmd.getMemberOrder(sid);
      }).join(',');
    }
    var sig = [
      summary.effectiveTemplateId,
      summary.source,
      summary.reason || '',
      prefs.templateId,
      prefs.applyToIdle ? '1' : '0',
      prefs.autoSwitch ? '1' : '0',
      prefs.priorityRescue ? '1' : '0',
      prefs.healThresholdSource,
      prefs.reserveMpPct || 0,
      unitSig,
      persist.reason || ''
    ].join('|');
    var actEl = document.activeElement;
    for (var ti = 0; ti < targets.length; ti++) {
      var tSlot = targets[ti];
      if (tSlot.getAttribute('data-tactic-sig') === sig) continue;
      if (actEl && tSlot.contains(actEl) && (actEl.tagName === 'INPUT' || actEl.tagName === 'SELECT')) continue;
      renderTacticBody(tSlot);
    }
  }

  var lastGuideVisible = null;
  var lastDeathVisible = null;
  var lastDeathHasInPlace = null;

  function isNewbieGuideDismissed() {
    try { return !!(typeof sessionStorage !== 'undefined' && sessionStorage.getItem('l1_newbie_guide_dismissed') === '1'); } catch (e) { return false; }
  }

  function dismissNewbieGuide() {
    try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('l1_newbie_guide_dismissed', '1'); } catch (e) {}
    var el = document.getElementById('l1-newbie-guide-card');
    if (el) el.classList.add('hidden');
    lastGuideVisible = false;
  }

  function ensureNewbieGuideEl() {
    var el = document.getElementById('l1-newbie-guide-card');
    if (el) return el;
    el = document.createElement('aside');
    el.id = 'l1-newbie-guide-card';
    el.className = 'l1-newbie-guide-card hidden';
    el.setAttribute('aria-label', '新手冒險指引');
    var clsNow = (typeof player !== 'undefined' && player && player.cls) ? String(player.cls) : '';
    var clsHint = clsNow === 'mage'
      ? '；法師達 <b>Lv.4</b> 可於背包學 <b>光箭</b> 並至技能頁設為自動攻擊技能'
      : (clsNow === 'elf' ? '；妖精請留意箭矢存量，可於 <b>掛機助手</b> 開啟自動補箭避免停攻' : '');
    el.innerHTML =
      '<div class="l1-ng-head">' +
        '<span>冒險啟程指引</span>' +
        '<button type="button" id="l1-ng-close" class="l1-ng-x" title="關閉指引">關閉</button>' +
      '</div>' +
      '<ol class="l1-ng-steps">' +
        '<li>點上方 <b>出發</b> 前往 <b>新兵修練場</b> 安心練功（銀騎士村周邊有高等龍龜，建議 Lv.15 後再前往）。</li>' +
        '<li>村內商人可買 <b>紅水</b>；點<span class="l1-ng-wide">右下角圖示開啟 <b>能力／裝備／背包</b></span><span class="l1-ng-compact">下方 <b>背包</b> 查看裝備與道具</span>' + clsHint + '。</li>' +
        '<li>角色 <b>Lv.15</b> 裝備成形後，再點上方 <b>討伐<span class="l1-ng-wide">殿堂</span></b> 挑戰 2D 實戰頭目。</li>' +
      '</ol>' +
      '<div class="l1-ng-actions">' +
        '<button type="button" id="l1-ng-go-train" class="l1-ng-btn is-primary">前往新兵修練場</button>' +
        '<button type="button" id="l1-ng-dismiss" class="l1-ng-btn">我知道了</button>' +
      '</div>';
    el.addEventListener('click', function (e) {
      if (e.target && (e.target.id === 'l1-ng-close' || e.target.id === 'l1-ng-dismiss')) {
        dismissNewbieGuide();
        return;
      }
      if (e.target && e.target.id === 'l1-ng-go-train') {
        dismissNewbieGuide();
        try {
          if (typeof window.departToLastBattle === 'function') window.departToLastBattle();
          else if (typeof window.setMapSelectors === 'function' && typeof window.changeMap === 'function') {
            window.setMapSelectors('training');
            window.changeMap();
          }
        } catch (err) {}
      }
    });
    document.body.appendChild(el);
    return el;
  }

  function ensureIdleDeathOverlayEl() {
    var el = document.getElementById('l1-idle-death-overlay');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'l1-idle-death-overlay';
    el.className = 'l1-idle-death-overlay hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '角色已陣亡');
    el.innerHTML =
      '<div class="l1-ido-card">' +
        '<div class="l1-ido-title">角色已陣亡</div>' +
        '<div class="l1-ido-desc">戰鬥已暫停，請祈求復活返回安全村莊整備，再重新出發。</div>' +
        '<div class="l1-ido-actions">' +
          '<button type="button" id="l1-ido-revive" class="l1-ido-btn is-primary">祈求復活回村</button>' +
          '<button type="button" id="l1-ido-revive-inplace" class="l1-ido-btn hidden">原地復活</button>' +
        '</div>' +
      '</div>';
    el.addEventListener('click', function (e) {
      if (e.target && e.target.id === 'l1-ido-revive') {
        try { if (typeof window.revive === 'function') window.revive(); } catch (err) {}
        syncNewbieAndDeathOverlays();
      } else if (e.target && e.target.id === 'l1-ido-revive-inplace') {
        try { if (typeof window.reviveInPlace === 'function') window.reviveInPlace(); } catch (err) {}
        syncNewbieAndDeathOverlays();
      }
    });
    document.body.appendChild(el);
    return el;
  }

  // 背包提醒（規則在 mod-legion-prep.js；該模組是按需載入，進遊戲後補載一次）
  var bagHintLoadTried = false;
  function tickBagHints() {
    try {
      if (!isGameScreenVisible() || !getLivePlayer()) return;
      if (window.MOD_LEGION_PREP) { window.MOD_LEGION_PREP.tickBagHints(); return; }
      if (bagHintLoadTried || !window.MOD_WORKBENCH || typeof window.MOD_WORKBENCH.ensureModule !== 'function') return;
      bagHintLoadTried = true;
      window.MOD_WORKBENCH.ensureModule('legion', false);
    } catch (e) { console.warn('[l1-window-manager] 背包提醒略過:', e); }
  }

  function syncNewbieAndDeathOverlays() {
    if (typeof document === 'undefined') return;
    var isRpg = document.documentElement.classList.contains('l1-mode-rpg');
    var p = getLivePlayer();
    var ready = isGameScreenVisible() && !isRpg && !!(p && p.cls);
    var ms = (typeof mapState !== 'undefined' && mapState) ? mapState : (typeof window !== 'undefined' ? window.mapState : null);
    var selEl = document.getElementById('map-select');
    var curMap = (ms && ms.current) ? String(ms.current) : (selEl && selEl.value ? String(selEl.value) : '');
    var inTown = curMap.indexOf('town_') === 0;
    var wantGuide = !!(ready && inTown && !p.dead && Number(p.lv || 1) <= 5 && !isNewbieGuideDismissed());
    if (wantGuide) ensureNewbieGuideEl().classList.toggle('is-compact', !activeDesktop);
    if (wantGuide !== lastGuideVisible) {
      lastGuideVisible = wantGuide;
      if (wantGuide) {
        ensureNewbieGuideEl().classList.remove('hidden');
      } else {
        var gEl = document.getElementById('l1-newbie-guide-card');
        if (gEl) gEl.classList.add('hidden');
      }
    }
    var wantDeath = !!(ready && p.dead);
    var inPlaceBtnOrig = document.getElementById('btn-revive-inplace');
    var hasInPlace = !!(wantDeath && inPlaceBtnOrig && !inPlaceBtnOrig.classList.contains('hidden'));
    if (wantDeath !== lastDeathVisible || hasInPlace !== lastDeathHasInPlace) {
      lastDeathVisible = wantDeath;
      lastDeathHasInPlace = hasInPlace;
      if (wantDeath) {
        var dEl = ensureIdleDeathOverlayEl();
        dEl.classList.remove('hidden');
        var ipBtn = dEl.querySelector('#l1-ido-revive-inplace');
        if (ipBtn) ipBtn.classList.toggle('hidden', !hasInPlace);
      } else {
        var dHide = document.getElementById('l1-idle-death-overlay');
        if (dHide) dHide.classList.add('hidden');
      }
    }
  }

  function init() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (store) return;
    store = createWindowStateStore(WINDOW_DEFS, window.localStorage);
    window.L1_RENDER_TACTIC_BODY = renderTacticBody;
    window.L1_RENDER_ASSISTANT_BODY = renderAssistantBody;
    bindSavedRolesInvalidationHooks();
    syncViewportMode();
    var wmResizeRaf = 0;
    window.addEventListener('resize', function () {
      if (wmResizeRaf) return;
      var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
      wmResizeRaf = raf(function () {
        wmResizeRaf = 0;
        syncViewportMode();
      });
    });
    window.addEventListener('keydown', onKeyDown);
    if (!assistTimer) {
      assistTimer = window.setInterval(function () {
        if (typeof document !== 'undefined' && document.hidden) return;
        var fb = typeof document !== 'undefined' ? document.getElementById('mod-assist-fallback-modal') : null;
        if (activeDesktop || (fb && fb.style.display !== 'none')) refreshAssistantBadgeAndBody(false);
      }, 15000);
    }
    if (!tacticLiveTimer) {
      lastShellRecruitOn = isShellRecruitEnabled();
      tacticLiveTimer = window.setInterval(function () {
        if (typeof document !== 'undefined' && document.hidden) return;
        refreshVisibleTacticContainers();
        syncNewbieAndDeathOverlays();
        tickBagHints();
        var curRecOn = isShellRecruitEnabled();
        if (curRecOn !== lastShellRecruitOn) {
          lastShellRecruitOn = curRecOn;
          if (activeDesktop) syncAllWindows();
        }
      }, 1000);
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
    clampWindowSize: clampWindowSize,
    clampWindowRect: clampWindowRect,
    partyHeight: partyHeight,
    setPartyCount: setPartyCount,
    computeDefaultRect: computeDefaultRect,
    placeBesideOpenWindows: placeBesideOpenWindows,
    shouldAutoOpenPinnedWindow: shouldAutoOpenPinnedWindow,
    shouldUseDesktopClient: shouldUseDesktopClient,
    createWindowStateStore: createWindowStateStore,
    resolveWindowTarget: resolveWindowTarget,
    open: openWindow,
    close: closeWindow,
    toggle: toggleWindow,
    closeAll: closeAll,
    resetLayout: resetLayout,
    suspendWindow: function (id, tag) {
      if (!store || !activeDesktop) return null;
      var snap = store.suspend(id, tag);
      if (snap) syncAllWindows();
      return snap;
    },
    resumeWindow: function (snap) {
      if (!store) return false;
      var ok = store.resume(snap);
      syncAllWindows();
      return ok;
    },
    releaseWindow: function (snap) {
      if (!store) return;
      store.release(snap);
      syncAllWindows();
    },
    getTopZ: function () {
      var maxZ = BASE_Z;
      if (!store) return maxZ;
      var ids = store.getOpenIds();
      for (var i = 0; i < ids.length; i++) {
        var st = store.getState(ids[i]);
        if (st && st.zIndex > maxZ) maxZ = st.zIndex;
      }
      return maxZ;
    },
    isDesktopActive: function () { return activeDesktop; },
    isOpen: function (id) {
      var r = resolveWindowTarget(id);
      var st = store && store.getState(r.winId);
      return !!(st && st.open && !st.minimized);
    },
    getAssistStatus: function () { return { level: assistLevel, count: assistCount }; },
    refreshAssistant: function () { return refreshAssistantBadgeAndBody(true); },
    renderAssistantBody: renderAssistantBody,
    subscribe: function (fn) {
      if (typeof fn === 'function') listeners.push(fn);
    },
    syncViewportMode: syncViewportMode,
    syncPinnedWindows: syncPinnedWindows,
    syncAllWindows: syncAllWindows,
    countSavedRoles: countSavedRoles,
    invalidateSavedRoleCountCache: invalidateSavedRoleCountCache,
  };
});
