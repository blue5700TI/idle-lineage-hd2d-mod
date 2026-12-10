/**
 * ui/l1-dock.js — 《放置天堂 HD-2D》v4.0 全站共用底部原廠雙龍 HUD 控制器
 *
 * - 10 格暖羊皮系統鈕嚴格 1:1 對齊 rpg/ui/l1_menu_icons_hd.png（5×2）真實圖案語意
 * - 放置端 2×4 快捷格全面圖示化（採用已查證之原廠 assets/icons/，F1 動態帶入已學會手動技）
 * - 雙模式真共用底座：透過 setMode('idle' | 'rpg', adapter) 讓放置端與 2D 討伐殿堂共用同一套
 *   雙龍角血魔、圓徽狀態座、四頁籤長矛聊天室、F1–F3 快捷盤、10 格金磚與音訊開關
 * - 所有角色數值皆於入口與渲染端雙重執行 Math.floor，杜絕浮點尾數外露
 * - 桌機客戶端啟用時（L1_WIN_MGR.isDesktopActive()）原地掛接原生元素；否則自動無損歸回原 DOM 位置
 * - UMD 雙掛載（window.L1_DOCK ＋ module.exports），支援純邏輯單元測試
 */
(function (root, factory) {
  try {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) {
      module.exports = api;
    }
    if (root && typeof window !== 'undefined') {
      root.L1_DOCK = api;
    }
  } catch (e) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[l1-dock] init error:', e);
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  // 嚴格對應 rpg/ui/l1_menu_icons_hd.png (5×2):
  // 上排：勇士像 / 束口布袋 / 綠十字架 / 雙人剪影 / 黑框捲軸
  // 下排：羽毛筆捲軸 / 古銅大問號 / 全知之眼 / 古銅齒輪 / 紫金 Q QUIT
  var SYS_BUTTONS = [
    { id: 'stats',     domId: 'l1-sys-btn-stats',     label: '角色狀態 (Alt+A)',       winId: 'stats' },
    { id: 'bag',       domId: 'l1-sys-btn-bag',       label: '背包與鍛造 (Alt+I)',     winId: 'bag' },
    { id: 'skill',     domId: 'l1-sys-btn-skill',     label: '技能與魔法 (Alt+S)',     winId: 'skill' },
    { id: 'community', domId: 'l1-sys-btn-community', label: '隊伍・血盟・社交 (Alt+C)', winId: 'community' },
    { id: 'journal',   domId: 'l1-sys-btn-journal',   label: '戰績與收益 (Alt+J)',     winId: 'journal' },
    { id: 'codex',     domId: 'l1-sys-btn-codex',     label: '收藏與圖鑑 (Alt+B)',     winId: 'codex' },
    { id: 'assistant', domId: 'l1-sys-btn-assistant', label: '遊戲助手與診斷 (Alt+H)', winId: 'assistant' },
    { id: 'bosshall',  domId: 'l1-sys-btn-bosshall',  label: 'BOSS 討伐殿堂 (Alt+R)',  action: 'openBossHall' },
    { id: 'settings',  domId: 'l1-sys-btn-settings',  label: '掛機與系統設定 (Alt+O)', winId: 'settings' },
    { id: 'system',    domId: 'l1-sys-btn-system',    label: '系統選單與存檔',         winId: 'system' },
  ];

  // 所有圖示路徑均經 assets-manifest.json 核對 100% 存在
  var QUICK_PAGES = {
    1: [
      { key: '1', label: '討伐殿堂', tip: '開啟 2D BOSS 討伐殿堂選王開戰', action: 'openBossHall', icon: 'assets/icons/skills/衝擊之暈.png', accent: true },
      { key: '2', label: '回安全區', tip: '立即傳送回城鎮安全區', action: 'returnTown', icon: 'assets/icons/items/傲慢之塔傳送符(11F).png' },
      { key: '3', label: '瞬間移動', tip: '施放傳送術或瞬移卷軸', action: 'teleport', icon: 'assets/icons/items/瞬間移動卷軸.png' },
      { key: '4', label: '潘朵拉市', tip: '直接開啟潘朵拉黑市收購', action: 'pandora', icon: 'assets/icons/items/金幣.png' },
      { key: '5', label: '角色裝備', tip: '開啟裝備紙娃娃與配裝比較', action: 'win:equip', icon: 'assets/icons/armors/精靈金屬盔甲.png' },
      { key: '6', label: '共用倉庫', tip: '開啟共用倉庫（可與背包並排）', action: 'warehouse', icon: 'assets/icons/items/上鎖的庫庫爾坎高級寶箱.png' },
      { key: '7', label: '連衝強化', tip: '開啟背包連衝強化分頁', action: 'wb:enhance', icon: 'assets/icons/items/祝福的 對武器施法的卷軸.png' },
      { key: '8', label: '立即存檔', tip: '手動觸發一次正式存檔', action: 'saveNow', icon: 'assets/icons/items/復活卷軸.png' },
    ],
    2: [
      { key: '1', label: '共用倉庫', tip: '開啟共用倉庫（可與背包並排）', action: 'warehouse', icon: 'assets/icons/items/上鎖的庫庫爾坎高級寶箱.png' },
      { key: '2', label: '連衝強化', tip: '開啟背包連衝強化分頁', action: 'wb:enhance', icon: 'assets/icons/items/祝福的 對武器施法的卷軸.png' },
      { key: '3', label: '配裝比較', tip: '開啟 A/B 配裝 DPS 比較與試穿', action: 'wb:sim_ab', icon: 'assets/icons/weapons/灰燼戰士的火焰長劍.png' },
      { key: '4', label: '整理清倉', tip: '開啟背包安全清倉試跑', action: 'wb:bag', icon: 'assets/icons/items/魔法娃娃的袋子.png' },
      { key: '5', label: '自動販賣', tip: '設定掛機自動賣出規則', action: 'autoSell', icon: 'assets/icons/items/龍之鑽石.png' },
      { key: '6', label: '遺物整理', tip: '一鍵保留最佳詞綴並清理重複遺物', action: 'relicBatch', icon: 'assets/icons/items/聖地遺物.png' },
      { key: '7', label: '木人修鍊', tip: '開啟木人修鍊場實測 DPS', action: 'training', icon: 'assets/icons/weapons/長劍.png' },
      { key: '8', label: '強化試算', tip: '開啟強化機率與期望花費試算', action: 'wb:sim_calc', icon: 'assets/icons/items/對盔甲施法的卷軸.png' },
    ],
    3: [
      { key: '1', label: '掉落查詢', tip: '開啟怪物掉落與黑市行情查詢', action: 'dex', icon: 'assets/icons/skills/能量感測.png' },
      { key: '2', label: '亞丁百科', tip: '開啟亞丁小百科指南', action: 'wiki', icon: 'assets/icons/armors/神官魔法書.png' },
      { key: '3', label: '掛機總覽', tip: '檢視跨模式每小時經驗與淨金幣', action: 'wb:analytics', icon: 'assets/icons/items/回憶蠟燭.png' },
      { key: '4', label: '智慧掛機', tip: '設定風險判斷與自動切圖規則', action: 'wb:smartafk', icon: 'assets/icons/skills/勇猛意志.png' },
      { key: '5', label: '魔改沙盒', tip: '開啟獨立魔改倍率試玩沙盒', action: 'wb:sandbox', icon: 'assets/icons/items/變形卷軸.png' },
      { key: '6', label: '奇岩賽狗', tip: '開啟奇岩賽狗場小遊戲', action: 'dograce', icon: 'assets/icons/items/項圈 (杜賓狗).png' },
      { key: '7', label: '存檔保險', tip: '管理 IndexedDB 版本化快照備份', action: 'vault', icon: 'assets/icons/items/上鎖的歐西里斯高級寶箱.png' },
      { key: '8', label: '收合全窗', tip: '關閉全部浮動視窗，暢覽滿版舞台', action: 'closeAllWins', icon: 'assets/icons/skills/絕對屏障.png' },
    ],
  };

  var POTION_IDS = ['potion_heal', 'potion_strong', 'potion_ult', 'potion_red', 'potion_orange', 'potion_white'];

  function safeFloor(n, fallback) {
    var v = Number(n);
    if (!Number.isFinite(v)) return fallback != null ? fallback : 0;
    return Math.floor(v);
  }

  function formatGold(n) {
    var g = Math.max(0, safeFloor(n, 0));
    return g.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /**
   * 精簡顯示破千萬／破億金幣（台灣在地「萬／億」單位），未滿千萬維持完整千分位。
   */
  function formatCompactGold(n) {
    var g = Math.max(0, safeFloor(n, 0));
    if (g < 10000000) return formatGold(g);
    if (g >= 100000000) {
      var yi = (g / 100000000).toFixed(1).replace(/\.0$/, '');
      var parts = yi.split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return parts.join('.') + '億';
    }
    return formatGold(Math.floor(g / 10000)) + '萬';
  }

  /**
   * 依桌機主舞台可用寬高計算 800×450 野外舞台之等比放大倍率（鎖定 [1.0, 2.0]）。
   */
  function computeBattleStageZoom(stageW, stageH) {
    var w = Number(stageW);
    var h = Number(stageH);
    if (!(w > 0 && h > 0)) return 1;
    var z = Math.min(w / 800, h / 450);
    if (!Number.isFinite(z)) return 1;
    z = Math.max(1.0, Math.min(2.0, z));
    return Math.round(z * 1000) / 1000;
  }

  /**
   * 合併放置端 F1 快捷列與已學會手動技能：
   * - 含「傳送」之手動技能原地升級替換 base 的 teleport 槽位，避免出現兩顆瞬移
   * - 其餘手動技能從第 1 格後補位，保留第 8 格立即存檔（saveNow）不被擠掉
   */
  function mergeIdleHotbarSlots(base, manual) {
    var list = Array.isArray(base) ? base : [];
    var out = list.map(function (b) { return Object.assign({}, b); });
    if (!Array.isArray(manual) || !manual.length || !out.length) return out;

    var tpIdx = -1;
    var saveIdx = -1;
    for (var i = 0; i < out.length; i++) {
      if (out[i] && out[i].action === 'teleport' && tpIdx < 0) tpIdx = i;
      if (out[i] && out[i].action === 'saveNow') saveIdx = i;
    }

    var otherManual = [];
    var tpReplaced = false;
    for (var m = 0; m < manual.length; m++) {
      var sk = manual[m];
      if (!sk) continue;
      var txt = String(sk.label || '') + String(sk.tip || '');
      if (txt.indexOf('傳送') >= 0 && tpIdx >= 0 && !tpReplaced) {
        out[tpIdx] = Object.assign({}, sk, { key: String(tpIdx + 1) });
        tpReplaced = true;
      } else {
        otherManual.push(sk);
      }
    }

    var cursor = 1;
    for (var o = 0; o < otherManual.length; o++) {
      while (cursor < out.length && (cursor === saveIdx || (tpReplaced && cursor === tpIdx))) {
        cursor++;
      }
      if (cursor >= out.length) break;
      out[cursor] = Object.assign({}, otherManual[o], { key: String(cursor + 1) });
      cursor++;
    }

    for (var k = 0; k < out.length; k++) {
      out[k].key = String(k + 1);
    }
    return out;
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /**
   * 純函式：整理底部雙龍 HUD 狀態快照（嚴格執行雙重 Math.floor 紅線）
   */
  function formatDockSnapshot(p, mapState, mapName) {
    var hp = Math.max(0, safeFloor(p && p.hp, 0));
    var mhp = Math.max(1, safeFloor((p && (p.d && p.d.mhp != null ? p.d.mhp : p.mhp)), 1));
    var mp = Math.max(0, safeFloor(p && p.mp, 0));
    var mmp = Math.max(1, safeFloor((p && (p.d && p.d.mmp != null ? p.d.mmp : p.mmp)), 1));
    var lv = Math.max(1, safeFloor(p && p.lv, 1));
    var gold = Math.max(0, safeFloor(p && p.gold, 0));
    var ac = safeFloor((p && p.d && p.d.ac != null) ? p.d.ac : 10, 10);
    var mr = safeFloor((p && p.d && p.d.mr != null) ? p.d.mr : 0, 0);

    var expPct = 0;
    if (p && typeof p.expPct === 'number' && Number.isFinite(p.expPct)) {
      expPct = Math.max(0, Math.min(100, p.expPct));
    } else if (p && typeof p.exp === 'number' && typeof p.expReq === 'number' && p.expReq > 0) {
      expPct = Math.max(0, Math.min(100, (p.exp / p.expReq) * 100));
    }

    var potCount = 0;
    if (p && Array.isArray(p.inv)) {
      for (var i = 0; i < p.inv.length; i++) {
        var it = p.inv[i];
        if (!it) continue;
        if (POTION_IDS.indexOf(it.id) >= 0) {
          potCount += Math.max(0, safeFloor(it.qty != null ? it.qty : 1, 1));
        }
      }
    }

    var curMap = (mapState && mapState.current) ? String(mapState.current) : 'town_talking';
    var isSafe = curMap.indexOf('town_') === 0;
    var hpPct = Math.max(0, Math.min(100, (Math.floor(hp) / Math.floor(mhp)) * 100));
    var mpPct = Math.max(0, Math.min(100, (Math.floor(mp) / Math.floor(mmp)) * 100));

    return {
      lv: lv,
      lvText: 'LEV: ' + lv,
      expPct: expPct,
      expText: expPct.toFixed(2) + '%',
      hp: Math.floor(hp),
      mhp: Math.floor(mhp),
      hpPct: hpPct,
      hpText: Math.floor(hp) + ' / ' + Math.floor(mhp),
      mp: Math.floor(mp),
      mmp: Math.floor(mmp),
      mpPct: mpPct,
      mpText: Math.floor(mp) + ' / ' + Math.floor(mmp),
      ac: ac,
      mr: mr,
      pots: potCount,
      gold: gold,
      goldText: formatCompactGold(gold),
      goldFullText: formatGold(gold),
      roleText: (p && p.name ? String(p.name) : '冒險者'),
      mapName: mapName || curMap,
      zone: isSafe ? 'safe' : 'combat',
    };
  }

  // ── 瀏覽器端控制器 ──
  var backdropEl = null;
  var dockEl = null;
  var tipEl = null;
  var curFtab = 1;
  var curChatTab = 'combat';
  var chatAttached = false;
  var chatOrig = {};
  var syncTimer = null;
  var lastTextCache = {};
  var lastHotbarSig = '';
  var dockMode = 'idle'; // 'idle' | 'rpg'
  var rpgAdapter = null;
  var attachedRpgLogEl = null;
  var rpgLogOrig = null;

  function setTextIfChanged(id, txt) {
    if (lastTextCache[id] === txt) return;
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = txt;
    lastTextCache[id] = txt;
  }

  function saveOrig(el) {
    if (!el || !el.id || chatOrig[el.id]) return;
    chatOrig[el.id] = { parent: el.parentNode, nextSibling: el.nextSibling };
  }

  function attachChatToDock() {
    if (chatAttached || !dockEl) return;
    var vp = document.getElementById('l1-chat-viewport');
    var flt = document.getElementById('l1-chat-filters');
    var inpBar = document.getElementById('l1-chat-input-bar');
    if (!vp || !flt || !inpBar) return;

    var moveToVp = ['sys-log-pins', 'combat-log', 'sys-log', 'world-log'];
    for (var i = 0; i < moveToVp.length; i++) {
      var n = document.getElementById(moveToVp[i]);
      if (n) { saveOrig(n); vp.appendChild(n); }
    }
    var pills = document.getElementById('combat-filter-pills');
    if (pills) { saveOrig(pills); flt.appendChild(pills); }
    var wi = document.getElementById('world-input');
    var ws = document.getElementById('world-send');
    if (wi) { saveOrig(wi); inpBar.appendChild(wi); }
    if (ws) { saveOrig(ws); inpBar.appendChild(ws); }

    chatAttached = true;
    switchDockChatTab(curChatTab);
  }

  function detachRpgLogFromDock() {
    if (attachedRpgLogEl && rpgLogOrig && rpgLogOrig.parent) {
      try {
        if (rpgLogOrig.nextSibling && rpgLogOrig.nextSibling.parentNode === rpgLogOrig.parent) {
          rpgLogOrig.parent.insertBefore(attachedRpgLogEl, rpgLogOrig.nextSibling);
        } else {
          rpgLogOrig.parent.appendChild(attachedRpgLogEl);
        }
      } catch (e) {}
    }
    attachedRpgLogEl = null;
    rpgLogOrig = null;
  }

  function attachRpgLogToDock() {
    var vp = document.getElementById('l1-chat-viewport');
    var log = document.getElementById('rpg-combat-log');
    if (!vp || !log) return;
    if (attachedRpgLogEl !== log) {
      detachRpgLogFromDock();
      rpgLogOrig = { parent: log.parentNode, nextSibling: log.nextSibling };
      attachedRpgLogEl = log;
    }
    if (log.parentNode !== vp) vp.appendChild(log);
  }

  function restoreStatusBarToBattle() {
    var bar = document.getElementById('status-icon-bar');
    var bv = document.getElementById('battle-view');
    if (bar && bv && bar.parentNode !== bv) {
      try {
        bv.insertBefore(bar, bv.firstChild);
      } catch (e) {}
    }
  }

  function attachStatusBarToStage() {
    var bar = document.getElementById('status-icon-bar');
    var cc = document.getElementById('col-center');
    if (bar && cc && bar.parentNode !== cc) {
      try {
        cc.appendChild(bar);
      } catch (e) {}
    }
  }

  function syncBattleStageZoom() {
    var rootStyle = document.documentElement && document.documentElement.style;
    if (!rootStyle) return;
    if (!window.L1_WIN_MGR || !window.L1_WIN_MGR.isDesktopActive()) {
      rootStyle.removeProperty('--v4-battle-zoom');
      return;
    }
    var panel = document.getElementById('map-view-panel');
    var availW = window.innerWidth || 1280;
    var availH = Math.max(450, (window.innerHeight || 800) - 186 - 46);
    if (panel) {
      var rect = panel.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        availW = rect.width;
        availH = Math.max(450, rect.height - 46);
      }
    }
    var zoomVal = computeBattleStageZoom(availW, availH);
    rootStyle.setProperty('--v4-battle-zoom', String(zoomVal));
  }

  function restoreChatToLegacy() {
    detachRpgLogFromDock();
    restoreStatusBarToBattle();
    syncBattleStageZoom();
    if (!chatAttached) return;
    var ids = Object.keys(chatOrig);
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var el = document.getElementById(id);
      var info = chatOrig[id];
      if (!el || !info || !info.parent) continue;
      try {
        if (info.nextSibling && info.nextSibling.parentNode === info.parent) {
          info.parent.insertBefore(el, info.nextSibling);
        } else {
          info.parent.appendChild(el);
        }
      } catch (e) {}
    }
    chatAttached = false;
  }

  function switchDockChatTab(tab) {
    if (tab === 'rpg' && dockMode !== 'rpg') tab = 'combat';
    curChatTab = tab;
    var cLog = document.getElementById('combat-log');
    var sLog = document.getElementById('sys-log');
    var wLog = document.getElementById('world-log');
    var rLog = attachedRpgLogEl || document.getElementById('rpg-combat-log');
    var pins = document.getElementById('sys-log-pins');
    var flt = document.getElementById('l1-chat-filters');
    var wi = document.getElementById('world-input');
    var ws = document.getElementById('world-send');
    var rTarget = document.getElementById('l1-rpg-target-hint');

    if (cLog) cLog.classList.toggle('hidden', tab !== 'combat');
    if (sLog) sLog.classList.toggle('hidden', tab !== 'sys');
    if (wLog) wLog.classList.toggle('hidden', tab !== 'world');
    if (rLog) rLog.classList.toggle('hidden', tab !== 'rpg');
    if (pins) pins.style.display = tab === 'world' ? '' : 'none';
    if (flt) flt.style.visibility = tab === 'combat' ? 'visible' : 'hidden';

    var showRpgTarget = (dockMode === 'rpg' && tab === 'rpg');
    if (wi) wi.classList.toggle('hidden', showRpgTarget);
    if (ws) ws.classList.toggle('hidden', showRpgTarget);
    if (rTarget) rTarget.classList.toggle('hidden', !showRpgTarget);

    if (dockEl) {
      var btns = dockEl.querySelectorAll('.l1-chat-tab');
      for (var i = 0; i < btns.length; i++) {
        var ct = btns[i].getAttribute('data-ctab');
        if (ct === 'rpg') {
          btns[i].classList.toggle('hidden', dockMode !== 'rpg');
        }
        btns[i].classList.toggle('is-on', ct === tab);
      }
    }
    if (tab === 'combat' || tab === 'sys') {
      try { if (typeof window.switchLogTab === 'function') window.switchLogTab(tab); } catch (e) {}
    }
    var activeLog = tab === 'rpg' ? rLog : (tab === 'combat' ? cLog : (tab === 'sys' ? sLog : wLog));
    if (activeLog) activeLog.scrollTop = activeLog.scrollHeight;
  }

  function scrollActiveChat(delta) {
    var id = curChatTab === 'rpg' ? 'rpg-combat-log' : (curChatTab === 'combat' ? 'combat-log' : (curChatTab === 'sys' ? 'sys-log' : 'world-log'));
    var el = document.getElementById(id);
    if (el) el.scrollTop += delta;
  }

  function clickDom(ids) {
    for (var i = 0; i < ids.length; i++) {
      var n = document.getElementById(ids[i]);
      if (n && typeof n.click === 'function') { n.click(); return true; }
    }
    return false;
  }

  function executeQuickAction(action) {
    try {
      if (action && action.indexOf('manual:') === 0) {
        var skId = action.slice(7);
        if (typeof window.manualCast === 'function') window.manualCast(skId);
        return;
      }
      if (action === 'openBossHall' && window.MOD_RPG && typeof window.MOD_RPG.open === 'function') {
        window.MOD_RPG.open({ autoOpenBossHall: true }); return;
      }
      if (action === 'returnTown' && typeof window.returnToTown === 'function') {
        window.returnToTown(); return;
      }
      if (action === 'teleport' && typeof window.playerTeleport === 'function') {
        window.playerTeleport(); return;
      }
      if (action === 'pandora' && typeof window.openPandoraShortcut === 'function') {
        window.openPandoraShortcut(); return;
      }
      if (action === 'autoSell' && typeof window.openAutoSellRules === 'function') {
        window.openAutoSellRules(); return;
      }
      if (action === 'warehouse') {
        if (typeof window.openWarehouseWindow === 'function') window.openWarehouseWindow();
        else if (window.L1_WIN_MGR) window.L1_WIN_MGR.open('bag', 'clean');
        return;
      }
      if (action === 'relicBatch') {
        if (window.AFK_RELICBATCH && typeof window.AFK_RELICBATCH.open === 'function') window.AFK_RELICBATCH.open();
        else clickDom(['m-afk-nav-relicbatch', 'rb-open']);
        return;
      }
      if (action === 'training') {
        clickDom(['m-afk-nav-train']); return;
      }
      if (action === 'dograce') {
        clickDom(['m-afk-nav-dograce']); return;
      }
      if (action === 'dex') {
        if (clickDom(['m-afk-nav-dex', 'm-dex-open'])) return;
        if (window.AFK_DEX_API && typeof window.AFK_DEX_API.goto === 'function') window.AFK_DEX_API.goto({});
        return;
      }
      if (action === 'wiki') {
        if (clickDom(['m-afk-nav-wiki', 'm-wiki-open'])) return;
        if (window.AFK_WIKI_API && typeof window.AFK_WIKI_API.goto === 'function') window.AFK_WIKI_API.goto({});
        return;
      }
      if (action === 'vault' && window.MOD_PRIVATE_HUB && typeof window.MOD_PRIVATE_HUB.openVaultModal === 'function') {
        window.MOD_PRIVATE_HUB.openVaultModal(); return;
      }
      if (action === 'console' && window.MOD_PRIVATE_HUB && typeof window.MOD_PRIVATE_HUB.openConsoleModal === 'function') {
        window.MOD_PRIVATE_HUB.openConsoleModal(); return;
      }
      if (action === 'saveNow') {
        // 🚨 角色未載入（player.cls 為空）時呼叫 saveGame() 會把存檔位蓋成空角色（CLAUDE.md 紅線）
        var livePlayer = getLivePlayer();
        if (livePlayer && livePlayer.cls && typeof window.saveGame === 'function') window.saveGame();
        return;
      }
      if (action === 'resetWins' && window.L1_WIN_MGR) {
        window.L1_WIN_MGR.resetLayout(); return;
      }
      if (action === 'closeAllWins' && window.L1_WIN_MGR) {
        window.L1_WIN_MGR.closeAll(); return;
      }
      if (action === 'toggleSfx') { toggleAudio('sfx'); return; }
      if (action === 'toggleBgm') { toggleAudio('bgm'); return; }
      if (action === 'charSelect' && typeof window.returnToCharacterSelect === 'function') {
        window.returnToCharacterSelect(); return;
      }
      if (action && action.indexOf('wb:') === 0 && window.L1_WIN_MGR) {
        window.L1_WIN_MGR.open('workbench', action.slice(3)); return;
      }
      if (action && action.indexOf('win:') === 0 && window.L1_WIN_MGR) {
        window.L1_WIN_MGR.toggle(action.slice(4)); return;
      }
    } catch (e) {
      if (console && console.warn) console.warn('[l1-dock] quick action error:', action, e);
    }
  }

  function isAudioOn(kind) {
    if (window.L1_AUDIO && typeof window.L1_AUDIO.getState === 'function') {
      var st = window.L1_AUDIO.getState();
      return kind === 'sfx' ? !!(st && st.sfx && st.sfx.on) : !!(st && st.bgm && st.bgm.on);
    }
    var cb = document.getElementById(kind === 'sfx' ? 'set-sfx-on' : 'set-bgm-on');
    if (cb) return !!cb.checked;
    try {
      var k = kind === 'sfx' ? 'fb5_sfx' : 'fb5_bgm';
      var raw = localStorage.getItem(k);
      if (!raw) return false;
      if (raw === '1') return true;
      var parsed = JSON.parse(raw);
      return !!(parsed && parsed.on === true);
    } catch (e) { return false; }
  }

  function toggleAudio(kind) {
    if (window.L1_AUDIO) {
      if (kind === 'sfx' && typeof window.L1_AUDIO.toggleSfx === 'function') window.L1_AUDIO.toggleSfx();
      else if (kind === 'bgm' && typeof window.L1_AUDIO.toggleBgm === 'function') window.L1_AUDIO.toggleBgm();
      syncAudioButtons();
      return;
    }
    var next = !isAudioOn(kind);
    try {
      if (kind === 'sfx' && typeof window.setSfxOn === 'function') window.setSfxOn(next);
      else if (kind === 'bgm' && typeof window.setBgmOn === 'function') window.setBgmOn(next);
      var cb = document.getElementById(kind === 'sfx' ? 'set-sfx-on' : 'set-bgm-on');
      if (cb) cb.checked = next;
    } catch (e) {}
    syncAudioButtons();
  }

  function syncAudioButtons() {
    var sfxOn = isAudioOn('sfx');
    var bgmOn = isAudioOn('bgm');
    var bSfx = document.getElementById('l1-dock-sfx');
    var bBgm = document.getElementById('l1-dock-bgm');
    if (bSfx) {
      bSfx.classList.toggle('is-on', sfxOn);
      bSfx.classList.toggle('is-muted', !sfxOn);
      bSfx.setAttribute('data-tip', sfxOn ? '戰鬥音效：開啟（點擊靜音）' : '戰鬥音效：靜音（點擊開啟）');
    }
    if (bBgm) {
      bBgm.classList.toggle('is-on', bgmOn);
      bBgm.classList.toggle('is-muted', !bgmOn);
      bBgm.setAttribute('data-tip', bgmOn ? '背景音樂：開啟（點擊靜音）' : '背景音樂：靜音（點擊開啟）');
    }
  }

  function getLearnedManualSkillSlots() {
    var out = [];
    try {
      var dbSkills = (typeof DB !== 'undefined' && DB && DB.skills) ? DB.skills : null;
      var p = getLivePlayer();
      if (!dbSkills || !p || !Array.isArray(p.skills)) return out;
      var ids = [];
      for (var id in dbSkills) {
        var sk = dbSkills[id];
        if (sk && sk.type === 'manual' && p.skills.indexOf(id) >= 0) ids.push(id);
      }
      ids.sort(function (a, b) { return (+dbSkills[a].tier || 0) - (+dbSkills[b].tier || 0); });
      for (var i = 0; i < ids.length && out.length < 4; i++) {
        var sid = ids[i];
        var sdef = dbSkills[sid];
        var ico = (typeof window.getIconUrl === 'function') ? window.getIconUrl(sdef, true) : '';
        var cdSec = Math.ceil(Math.max(0, (p.manualCd && p.manualCd[sid]) || 0) / 10);
        var cost = sdef.mp || 0;
        try {
          if (p.d && typeof p.d.getMpCost === 'function') cost = p.d.getMpCost(sdef.mp || 0, sdef.tier);
        } catch (e2) {}
        out.push({
          key: String(out.length + 1),
          label: String(sdef.n || sid).slice(0, 4),
          tip: (sdef.n || sid) + (cost ? '（MP ' + cost + '）' : ''),
          action: 'manual:' + sid,
          icon: ico || 'assets/icons/skills/絕對屏障.png',
          cdSec: cdSec,
          dimmed: !!(cdSec > 0 || (p.mp || 0) < cost),
        });
      }
    } catch (e) {}
    return out;
  }

  function buildIdleHotbarSlots(page) {
    var base = QUICK_PAGES[page] || QUICK_PAGES[1];
    if (page !== 1) return base;
    var manual = getLearnedManualSkillSlots();
    if (!manual.length) return base;
    return mergeIdleHotbarSlots(base, manual);
  }

  function renderQuickHotbar(force) {
    var hb = document.getElementById('l1-hotbar');
    if (!hb) return;

    if (dockEl) {
      var ftabs = dockEl.querySelectorAll('.l1-ftab');
      for (var fi = 0; fi < ftabs.length; fi++) {
        ftabs[fi].classList.toggle('is-on', Number(ftabs[fi].getAttribute('data-ftab')) === curFtab);
      }
    }

    if (dockMode === 'rpg' && rpgAdapter && typeof rpgAdapter.renderHotbar === 'function') {
      rpgAdapter.renderHotbar(hb, curFtab);
      lastHotbarSig = 'rpg:' + curFtab;
      return;
    }

    var slots = buildIdleHotbarSlots(curFtab);
    var sig = 'idle:' + curFtab + ':' + slots.map(function (s) {
      return s.action + '|' + (s.cdSec || 0) + '|' + (s.dimmed ? 1 : 0);
    }).join(',');
    if (!force && sig === lastHotbarSig) return;
    lastHotbarSig = sig;

    var html = [];
    for (var i = 0; i < slots.length; i++) {
      var s = slots[i];
      var fKey = 'F' + (i + 5);
      html.push(
        '<button type="button" class="l1-quick-btn' + (s.accent ? ' is-accent' : '') + (s.dimmed ? ' is-dim' : '') +
        '" data-qact="' + escHtml(s.action) + '" data-tip="' + escHtml(s.tip) + '">' +
        '<span class="l1-quick-key">' + fKey + '</span>' +
        '<div class="l1-quick-ico-box">' +
          '<img class="l1-quick-ico" src="' + escHtml(s.icon || 'assets/icons/weapons/長劍.png') + '" alt="" draggable="false">' +
        '</div>' +
        '<span class="l1-quick-label">' + escHtml(s.label) + '</span>' +
        (s.cdSec > 0 ? '<span class="l1-quick-cd">' + s.cdSec + '</span>' : '') +
        '</button>'
      );
    }
    hb.innerHTML = html.join('');
  }

  function syncSysButtonsActive() {
    if (!window.L1_WIN_MGR) return;
    var ast = typeof window.L1_WIN_MGR.getAssistStatus === 'function' ? window.L1_WIN_MGR.getAssistStatus() : { level: 'none', count: 0 };
    var inRpg = dockMode === 'rpg';

    for (var i = 0; i < SYS_BUTTONS.length; i++) {
      var def = SYS_BUTTONS[i];
      var el = document.getElementById(def.domId);
      if (!el) continue;
      if (def.winId) {
        el.classList.toggle('is-open', window.L1_WIN_MGR.isOpen(def.winId));
      } else if (def.id === 'bosshall') {
        el.classList.toggle('is-open', inRpg);
      }
      if (def.id === 'assistant') {
        el.setAttribute('data-assist-lvl', ast.level || 'none');
        el.setAttribute('data-tip', ast.count > 0 ? ('遊戲助手與診斷（' + ast.count + ' 項提醒）') : '遊戲助手與診斷');
      }
    }
  }

  function resolveCurrentMapName() {
    var sel = document.getElementById('map-select');
    if (sel && sel.selectedIndex >= 0 && sel.options[sel.selectedIndex]) {
      return sel.options[sel.selectedIndex].text || '';
    }
    var tn = document.getElementById('town-name');
    if (tn && tn.textContent) return tn.textContent.trim();
    return '亞丁大陸';
  }

  function getLivePlayer() {
    try {
      if (typeof player !== 'undefined' && player) return player;
    } catch (e) {}
    return (typeof window !== 'undefined' && window.player) ? window.player : null;
  }

  function getLiveMapState() {
    try {
      if (typeof mapState !== 'undefined' && mapState) return mapState;
    } catch (e) {}
    return (typeof window !== 'undefined' && window.mapState) ? window.mapState : null;
  }

  function getLiveExpReq(lv) {
    try {
      if (typeof getExpReq === 'function') return getExpReq(lv);
    } catch (e) {}
    if (typeof window !== 'undefined' && typeof window.getExpReq === 'function') {
      try { return window.getExpReq(lv); } catch (e) {}
    }
    return 0;
  }

  function syncGoldDisplay(compactTxt, fullTxt) {
    setTextIfChanged('l1-dock-gold', compactTxt);
    var goldEl = document.getElementById('l1-dock-gold');
    var cell = goldEl && goldEl.closest ? goldEl.closest('.l1-stat-cell') : null;
    if (cell) cell.setAttribute('data-tip', '持有金幣：' + fullTxt);
  }

  function applyRpgSnapToDock(rs) {
    if (!rs) return;
    var hp = Math.max(0, safeFloor(rs.hp, 0));
    var mhp = Math.max(1, safeFloor(rs.mhp, 1));
    var mp = Math.max(0, safeFloor(rs.mp, 0));
    var mmp = Math.max(1, safeFloor(rs.mmp, 1));
    var lv = Math.max(1, safeFloor(rs.lv, 1));
    var expPct = Number.isFinite(Number(rs.expPct)) ? Math.max(0, Math.min(100, Number(rs.expPct))) : 0;
    var ac = safeFloor(rs.ac, -10);
    var pots = Math.max(0, safeFloor(rs.pots, 0));
    var kills = Math.max(0, safeFloor(rs.kills, 0));
    var gold = Math.max(0, safeFloor(rs.gold, 0));

    var hpPct = Math.max(0, Math.min(100, (hp / mhp) * 100));
    var mpPct = Math.max(0, Math.min(100, (mp / mmp) * 100));

    setTextIfChanged('l1-dock-map-name', rs.mapTitle || '討伐殿堂');
    setTextIfChanged('l1-dock-lv', 'LEV: ' + lv);
    setTextIfChanged('l1-dock-exp-txt', expPct.toFixed(4) + '%');
    setTextIfChanged('l1-dock-ac', String(ac));
    setTextIfChanged('l1-dock-pots', String(pots));
    setTextIfChanged('l1-dock-mr', String(kills));
    syncGoldDisplay(formatCompactGold(gold), formatGold(gold));
    setTextIfChanged('l1-dock-role', rs.roleText || '冒險者');
    setTextIfChanged('l1-txt-hp', 'HP: ' + hp + ' / ' + mhp);
    setTextIfChanged('l1-txt-mp', 'MP: ' + mp + ' / ' + mmp);
    setTextIfChanged('l1-rpg-target-hint', rs.targetText || '目標：無（左鍵移動／Tab 切怪／Space 攻擊／1-0 技能／H 回安全區）');

    var barHp = document.getElementById('l1-bar-hp');
    if (barHp) barHp.style.width = hpPct.toFixed(1) + '%';
    var barMp = document.getElementById('l1-bar-mp');
    if (barMp) barMp.style.width = mpPct.toFixed(1) + '%';
    var barExp = document.getElementById('l1-bar-exp');
    if (barExp) barExp.style.width = expPct.toFixed(2) + '%';

    var zf = document.getElementById('l1-zone-flag');
    if (zf) zf.setAttribute('data-zone', rs.zone === 'safe' ? 'safe' : 'combat');
    var vb = document.getElementById('l1-vitals-bar');
    if (vb) vb.classList.toggle('is-combat', !!rs.autoCombat);

    var sbLvBtn = document.getElementById('l1-dock-sandbox-lv');
    if (sbLvBtn) {
      sbLvBtn.classList.toggle('hidden', !rs.showSandboxLvBtn);
      if (rs.showSandboxLvBtn) sbLvBtn.textContent = 'Lv.' + lv + ' ↻';
    }

    if (rpgAdapter && typeof rpgAdapter.syncHotbar === 'function') {
      var hb = document.getElementById('l1-hotbar');
      if (hb) rpgAdapter.syncHotbar(hb);
    }
    syncAudioButtons();
  }

  function syncHudValues() {
    if (!dockEl || !window.L1_WIN_MGR || !window.L1_WIN_MGR.isDesktopActive()) return;
    if (dockMode === 'rpg' && rpgAdapter && typeof rpgAdapter.getSnapshot === 'function') {
      applyRpgSnapToDock(rpgAdapter.getSnapshot());
      return;
    }

    var p = getLivePlayer();
    var ms = getLiveMapState();

    if (!p || !p.cls) {
      var lvEl = document.getElementById('st-lv');
      var hpEl = document.getElementById('txt-hp');
      if (!lvEl || !hpEl) return;
    }

    var expReq = p ? getLiveExpReq(p.lv) : 0;
    var expPctFromDom = NaN;
    var expDom = document.getElementById('txt-exp');
    if (expDom && expDom.textContent) {
      var mExp = String(expDom.textContent).match(/([\d.]+)/);
      if (mExp) expPctFromDom = parseFloat(mExp[1]);
    }
    var roleName = (p && p.name)
      || (document.getElementById('st-class') && document.getElementById('st-class').textContent && document.getElementById('st-class').textContent.trim())
      || '冒險者';
    var clsName = (document.getElementById('st-classname') && document.getElementById('st-classname').textContent && document.getElementById('st-classname').textContent.trim()) || '';

    var curMapId = (ms && ms.current) ? String(ms.current) : '';
    if (!curMapId) {
      var bv = document.getElementById('battle-view');
      var isBattleVisible = !!(bv && !bv.classList.contains('hidden'));
      curMapId = isBattleVisible ? 'wild_combat' : 'town_talking';
    }

    var snap = formatDockSnapshot({
      hp: p ? p.hp : 0,
      mhp: p ? ((p.d && p.d.mhp != null) ? p.d.mhp : p.mhp) : 1,
      mp: p ? p.mp : 0,
      mmp: p ? ((p.d && p.d.mmp != null) ? p.d.mmp : p.mmp) : 1,
      lv: p ? p.lv : 1,
      exp: p ? p.exp : 0,
      expReq: expReq,
      expPct: Number.isFinite(expPctFromDom) ? expPctFromDom : undefined,
      gold: p ? p.gold : 0,
      d: p ? p.d : null,
      inv: p ? p.inv : [],
      name: clsName && roleName.indexOf(clsName) < 0 ? (roleName + ' · ' + clsName) : roleName,
    }, { current: curMapId }, resolveCurrentMapName());

    setTextIfChanged('l1-dock-map-name', snap.mapName);
    setTextIfChanged('l1-dock-lv', snap.lvText);
    setTextIfChanged('l1-dock-exp-txt', snap.expText);
    setTextIfChanged('l1-dock-ac', String(snap.ac));
    setTextIfChanged('l1-dock-pots', String(snap.pots));
    setTextIfChanged('l1-dock-mr', String(snap.mr));
    syncGoldDisplay(snap.goldText, snap.goldFullText);
    setTextIfChanged('l1-dock-role', snap.roleText);
    setTextIfChanged('l1-txt-hp', snap.hpText);
    setTextIfChanged('l1-txt-mp', snap.mpText);

    var barHp = document.getElementById('l1-bar-hp');
    if (barHp) barHp.style.width = snap.hpPct.toFixed(1) + '%';
    var barMp = document.getElementById('l1-bar-mp');
    if (barMp) barMp.style.width = snap.mpPct.toFixed(1) + '%';
    var barExp = document.getElementById('l1-bar-exp');
    if (barExp) barExp.style.width = snap.expPct.toFixed(2) + '%';

    var zf = document.getElementById('l1-zone-flag');
    if (zf) zf.setAttribute('data-zone', snap.zone);
    var vb = document.getElementById('l1-vitals-bar');
    if (vb) vb.classList.toggle('is-combat', snap.zone === 'combat');

    renderQuickHotbar(false);
    syncAudioButtons();
  }

  function setMode(nextMode, adapter) {
    var m = nextMode === 'rpg' ? 'rpg' : 'idle';
    dockMode = m;
    rpgAdapter = m === 'rpg' ? (adapter || null) : null;

    if (dockEl) {
      dockEl.setAttribute('data-mode', dockMode);
      var statCell3 = document.getElementById('l1-dock-stat-cell-3');
      var statMed3 = document.getElementById('l1-dock-stat-med-3');
      if (statCell3) statCell3.setAttribute('data-tip', dockMode === 'rpg' ? '本場討伐擊殺數' : '魔法防禦 MR');
      if (statMed3) statMed3.className = 'l1-med ' + (dockMode === 'rpg' ? 'm-mr' : 'm-mr');

      var dragonBtn = document.getElementById('l1-dragon-center-btn');
      if (dragonBtn) {
        dragonBtn.setAttribute('data-tip', dockMode === 'rpg' ? '點擊魔龍頭：切換自動鎖王／強攻（發紅光即啟動）' : '點擊魔龍頭：開啟 2D BOSS 討伐殿堂');
      }

      var sbLvBtn = document.getElementById('l1-dock-sandbox-lv');
      if (sbLvBtn && dockMode !== 'rpg') sbLvBtn.classList.add('hidden');
    }

    if (dockMode === 'rpg') {
      curFtab = 1;
      attachRpgLogToDock();
      switchDockChatTab('rpg');
    } else {
      detachRpgLogFromDock();
      if (curChatTab === 'rpg') switchDockChatTab('combat');
      else switchDockChatTab(curChatTab);
    }

    renderQuickHotbar(true);
    syncSysButtonsActive();
    syncHudValues();
  }

  function bindTooltip() {
    if (!dockEl || !tipEl) return;
    dockEl.addEventListener('pointerover', function (ev) {
      var t = ev.target && ev.target.closest('[data-tip]');
      if (!t) return;
      var msg = t.getAttribute('data-tip');
      if (!msg) return;
      tipEl.textContent = msg;
      tipEl.style.display = 'block';
      var r = t.getBoundingClientRect();
      var tw = tipEl.offsetWidth || 120;
      var left = Math.max(8, Math.min((window.innerWidth || 1280) - tw - 8, r.left + r.width / 2 - tw / 2));
      var top = Math.max(8, r.top - 32);
      tipEl.style.left = Math.floor(left) + 'px';
      tipEl.style.top = Math.floor(top) + 'px';
    });
    dockEl.addEventListener('pointerout', function (ev) {
      var t = ev.target && ev.target.closest('[data-tip]');
      if (t) tipEl.style.display = 'none';
    });
  }

  function buildDockDom() {
    var gs = document.getElementById('game-screen');
    if (!gs || dockEl) return;

    backdropEl = document.createElement('div');
    backdropEl.id = 'l1-dock-backdrop';
    gs.appendChild(backdropEl);

    dockEl = document.createElement('div');
    dockEl.id = 'l1-shared-dock';
    dockEl.setAttribute('data-mode', dockMode);
    dockEl.setAttribute('aria-label', '經典天堂控制底座');

    var sysHtml = [];
    for (var i = 0; i < SYS_BUTTONS.length; i++) {
      var sb = SYS_BUTTONS[i];
      sysHtml.push(
        '<button type="button" id="' + sb.domId + '" class="l1-sys-btn" data-sys="' + sb.id +
        '" data-tip="' + sb.label + '" aria-label="' + sb.label + '"></button>'
      );
    }

    dockEl.innerHTML = [
      '<div id="l1-dock-left">',
      '  <div id="l1-loc-bar"><strong id="l1-dock-map-name">亞丁大陸</strong></div>',
      '  <div id="l1-status-card">',
      '    <div class="l1-lev-row" data-open-win="stats" data-tip="點擊開啟角色狀態視窗">',
      '      <strong id="l1-dock-lv" style="font-size:12px;color:#f5e5ba;">LEV: 1</strong>',
      '      <span id="l1-dock-exp-txt" style="font-size:11.5px;color:#eef2f7;">0.00%</span>',
      '    </div>',
      '    <div class="l1-exp-track"><div id="l1-bar-exp"></div></div>',
      '    <div class="l1-stat-grid">',
      '      <div class="l1-stat-cell" data-tip="防禦力 AC"><span class="l1-med m-ac" aria-hidden="true"></span><span class="l1-slot-box"><span id="l1-dock-ac" class="l1-cell-val">10</span></span></div>',
      '      <div class="l1-stat-cell" data-tip="藥水存量"><span class="l1-med m-pot" aria-hidden="true"></span><span class="l1-slot-box s-pot"><span id="l1-dock-pots" class="l1-cell-val">0</span></span></div>',
      '      <div class="l1-stat-cell" id="l1-dock-stat-cell-3" data-tip="魔法防禦 MR"><span class="l1-med m-mr" id="l1-dock-stat-med-3" aria-hidden="true"></span><span class="l1-slot-box s-mr"><span id="l1-dock-mr" class="l1-cell-val">0</span></span></div>',
      '      <div class="l1-stat-cell" data-tip="持有金幣"><span class="l1-med m-gold" aria-hidden="true"></span><span class="l1-slot-box s-gold"><span id="l1-dock-gold" class="l1-cell-val">0</span></span></div>',
      '    </div>',
      '    <div class="l1-align-bar" data-open-win="stats" data-tip="點擊開啟角色狀態與改名">',
      '      <span class="l1-med m-law" aria-hidden="true"></span>',
      '      <div class="l1-align-well"><span class="l1-lawful-img">Lawful</span><span id="l1-dock-role">冒險者</span><button type="button" id="l1-dock-sandbox-lv" class="hidden" title="切換測試體驗等級">Lv.55↻</button></div>',
      '    </div>',
      '    <div class="l1-day-audio-row">',
      '      <div class="l1-day-bar" data-tip="亞丁星象晝夜"></div>',
      '      <button type="button" id="l1-dock-sfx" class="l1-mini-aud-btn is-muted" data-tip="戰鬥音效">音效</button>',
      '      <button type="button" id="l1-dock-bgm" class="l1-mini-aud-btn is-muted" data-tip="背景音樂">音樂</button>',
      '    </div>',
      '  </div>',
      '</div>',

      '<div id="l1-dock-center">',
      '  <div id="l1-vitals-bar">',
      '    <div class="l1-tube-slot hp-slot"><div id="l1-bar-hp"></div><span id="l1-txt-hp">0 / 0</span></div>',
      '    <div class="l1-tube-slot mp-slot"><div id="l1-bar-mp"></div><span id="l1-txt-mp">0 / 0</span></div>',
      '    <div id="l1-dragon-crest"><img id="l1-dragon-bar-img" src="rpg/ui/l1_dragon_bar_hd.png?v=l1hd1" alt="" draggable="false"></div>',
      '    <button type="button" id="l1-dragon-center-btn" data-tip="點擊魔龍頭：開啟 2D BOSS 討伐殿堂" aria-label="魔龍核心操作鈕"></button>',
      '  </div>',
      '  <div id="l1-chat-shell">',
      '    <div id="l1-chat-head">',
      '      <div class="l1-chat-tabs">',
      '        <button type="button" class="l1-chat-tab is-on" data-ctab="combat">戰鬥</button>',
      '        <button type="button" class="l1-chat-tab" data-ctab="sys">系統</button>',
      '        <button type="button" class="l1-chat-tab" data-ctab="world">世界</button>',
      '        <button type="button" class="l1-chat-tab hidden" data-ctab="rpg">討伐</button>',
      '      </div>',
      '      <div id="l1-chat-filters"></div>',
      '    </div>',
      '    <div id="l1-chat-main">',
      '      <div id="l1-chat-viewport"></div>',
      '      <div class="l1-scrollrail" aria-hidden="true">',
      '        <button type="button" id="l1-chat-up" class="l1-sc-btn" tabindex="-1">&#9650;</button>',
      '        <div class="l1-sc-track"><div class="l1-sc-thumb"></div></div>',
      '        <button type="button" id="l1-chat-dn" class="l1-sc-btn" tabindex="-1">&#9660;</button>',
      '      </div>',
      '    </div>',
      '    <div id="l1-chat-input-bar">',
      '      <span class="l1-ime-tag" aria-hidden="true">中</span>',
      '      <div id="l1-rpg-target-hint" class="hidden">目標：無（左鍵移動／Tab 切怪／Space 攻擊／1-0 技能／H 回安全區）</div>',
      '    </div>',
      '  </div>',
      '</div>',

      '<div id="l1-dock-right">',
      '  <div class="l1-right-top-row">',
      '    <div class="l1-ftabs">',
      '      <button type="button" class="l1-ftab is-on" data-ftab="1" data-tip="快捷列 F1（主力戰鬥與主動技）">F1</button>',
      '      <button type="button" class="l1-ftab" data-ftab="2" data-tip="快捷列 F2（鍛造、倉儲與演武）">F2</button>',
      '      <button type="button" class="l1-ftab" data-ftab="3" data-tip="快捷列 F3（圖鑑、掛機與系統）">F3</button>',
      '    </div>',
      '    <div id="l1-zone-flag" data-zone="safe">Safety zone</div>',
      '  </div>',
      '  <div id="l1-right-frame">',
      '    <div id="l1-hotbar"></div>',
      '    <div id="l1-sys-tools">' + sysHtml.join('') + '</div>',
      '  </div>',
      '</div>',
    ].join('');

    gs.appendChild(dockEl);

    tipEl = document.createElement('div');
    tipEl.id = 'l1-dock-tooltip';
    tipEl.setAttribute('role', 'tooltip');
    gs.appendChild(tipEl);

    dockEl.addEventListener('click', function (ev) {
      var target = ev.target;
      if (!target) return;

      if (target.id === 'l1-dock-sandbox-lv') {
        if (dockMode === 'rpg' && rpgAdapter && typeof rpgAdapter.cycleSandboxTier === 'function') {
          rpgAdapter.cycleSandboxTier();
          syncHudValues();
        }
        return;
      }

      var openWin = target.closest('[data-open-win]');
      if (openWin && window.L1_WIN_MGR) {
        window.L1_WIN_MGR.toggle(openWin.getAttribute('data-open-win'));
        return;
      }
      var ctab = target.closest('[data-ctab]');
      if (ctab) {
        switchDockChatTab(ctab.getAttribute('data-ctab'));
        return;
      }
      var ftab = target.closest('[data-ftab]');
      if (ftab) {
        curFtab = Number(ftab.getAttribute('data-ftab')) || 1;
        if (dockMode === 'rpg' && rpgAdapter && typeof rpgAdapter.switchHotbarPage === 'function') {
          rpgAdapter.switchHotbarPage(curFtab);
        }
        renderQuickHotbar(true);
        return;
      }
      var qbtn = target.closest('[data-qact]');
      if (qbtn && dockMode === 'idle') {
        executeQuickAction(qbtn.getAttribute('data-qact'));
        return;
      }
      var sbtn = target.closest('[data-sys]');
      if (sbtn) {
        var sid = sbtn.getAttribute('data-sys');
        for (var k = 0; k < SYS_BUTTONS.length; k++) {
          if (SYS_BUTTONS[k].id === sid) {
            if (SYS_BUTTONS[k].action) executeQuickAction(SYS_BUTTONS[k].action);
            else if (SYS_BUTTONS[k].winId && window.L1_WIN_MGR) window.L1_WIN_MGR.toggle(SYS_BUTTONS[k].winId);
            break;
          }
        }
        return;
      }
      if (target.id === 'l1-dragon-center-btn') {
        if (dockMode === 'rpg' && rpgAdapter && typeof rpgAdapter.toggleAutoCombat === 'function') {
          rpgAdapter.toggleAutoCombat();
          syncHudValues();
        } else {
          executeQuickAction('openBossHall');
        }
        return;
      }
      if (target.id === 'l1-dock-sfx') { toggleAudio('sfx'); return; }
      if (target.id === 'l1-dock-bgm') { toggleAudio('bgm'); return; }
      if (target.id === 'l1-chat-up') { scrollActiveChat(-64); return; }
      if (target.id === 'l1-chat-dn') { scrollActiveChat(64); return; }
    });

    renderQuickHotbar(true);
    bindTooltip();
  }

  function syncModeAttach() {
    var active = !!(window.L1_WIN_MGR && window.L1_WIN_MGR.isDesktopActive());
    if (active) {
      buildDockDom();
      attachChatToDock();
      attachStatusBarToStage();
      syncBattleStageZoom();
      if (dockMode === 'rpg') attachRpgLogToDock();
      syncHudValues();
      syncSysButtonsActive();
    } else {
      restoreChatToLegacy();
    }
  }

  function init() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    syncModeAttach();
    if (window.L1_WIN_MGR && typeof window.L1_WIN_MGR.subscribe === 'function') {
      window.L1_WIN_MGR.subscribe(function () {
        syncModeAttach();
        syncSysButtonsActive();
      });
    }
    if (window.L1_AUDIO && typeof window.L1_AUDIO.subscribe === 'function') {
      window.L1_AUDIO.subscribe(function () {
        syncAudioButtons();
      });
    }
    window.addEventListener('resize', syncModeAttach);
    if (!syncTimer) {
      syncTimer = window.setInterval(syncHudValues, 260);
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
    SYS_BUTTONS: SYS_BUTTONS,
    QUICK_PAGES: QUICK_PAGES,
    formatGold: formatGold,
    formatCompactGold: formatCompactGold,
    computeBattleStageZoom: computeBattleStageZoom,
    mergeIdleHotbarSlots: mergeIdleHotbarSlots,
    formatDockSnapshot: formatDockSnapshot,
    setMode: setMode,
    getMode: function () { return dockMode; },
    getHotbarElement: function () { return typeof document !== 'undefined' ? document.getElementById('l1-hotbar') : null; },
    switchChatTab: switchDockChatTab,
    renderQuickHotbar: renderQuickHotbar,
    syncNow: syncHudValues,
    syncBattleStageZoom: syncBattleStageZoom,
  };
});
