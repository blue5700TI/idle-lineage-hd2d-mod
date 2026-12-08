/**
 * ui/l1-dock.js — 《放置天堂 HD-2D》v4.0 共用底部原廠雙龍 HUD 控制器
 *
 * - 1:1 沿用原廠 1998／經典版 HD 資產（雙龍角血魔橫樑、圓徽狀態座、長矛聊天捲軸、
 *   2×4 古銅快捷鍵盤與 10 格暖羊皮系統鈕）
 * - 所有角色數值皆於入口與渲染端雙重執行 Math.floor，杜絕浮點尾數外露
 * - 桌機（>= 769px）原地掛接 #combat-log / #sys-log / #world-log / #world-input；
 *   手機直式（<= 768px）自動無損歸回原 DOM 位置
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

  var SYS_BUTTONS = [
    { id: 'stats',     domId: 'l1-sys-btn-stats',     label: '角色狀態',       winId: 'stats' },
    { id: 'equip',     domId: 'l1-sys-btn-equip',     label: '角色裝備',       winId: 'equip' },
    { id: 'bag',       domId: 'l1-sys-btn-bag',       label: '道具背包',       winId: 'bag' },
    { id: 'skill',     domId: 'l1-sys-btn-skill',     label: '技能與魔法',     winId: 'skill' },
    { id: 'squad',     domId: 'l1-sys-btn-squad',     label: '隊伍與夥伴',     winId: 'squad' },
    { id: 'social',    domId: 'l1-sys-btn-social',    label: '血盟與社交',     winId: 'social' },
    { id: 'codex',     domId: 'l1-sys-btn-codex',     label: '收藏與圖鑑',     winId: 'codex' },
    { id: 'workbench', domId: 'l1-sys-btn-workbench', label: '私人工作台',     winId: 'workbench' },
    { id: 'bosshall',  domId: 'l1-sys-btn-bosshall',  label: 'BOSS 討伐殿堂',  action: 'openBossHall' },
    { id: 'settings',  domId: 'l1-sys-btn-settings',  label: '遊戲設定與系統', winId: 'settings' },
  ];

  var QUICK_PAGES = {
    1: [
      { key: '1', label: '討伐殿堂', tip: '開啟 2D BOSS 討伐殿堂選王開戰', action: 'openBossHall', accent: true },
      { key: '2', label: '回安全區', tip: '立即傳送回城鎮安全區', action: 'returnTown' },
      { key: '3', label: '瞬間移動', tip: '施放傳送術或瞬移卷軸', action: 'teleport' },
      { key: '4', label: '潘朵拉市', tip: '直接開啟潘朵拉黑市收購', action: 'pandora' },
      { key: '5', label: '連衝強化', tip: '開啟工作台不關窗連續強化', action: 'wb:enhance' },
      { key: '6', label: '配裝比較', tip: '開啟 A/B 配裝 DPS 比較與試穿', action: 'wb:sim_ab' },
      { key: '7', label: '背包清倉', tip: '開啟安全清倉與倉儲並排整理', action: 'wb:bag' },
      { key: '8', label: '自動販賣', tip: '設定掛機自動賣出規則', action: 'autoSell' },
    ],
    2: [
      { key: '1', label: '共用倉庫', tip: '開啟共用倉庫（自動與背包並排）', action: 'warehouse' },
      { key: '2', label: '隊伍傭兵', tip: '開啟隊伍狀態與戰術指揮', action: 'win:squad' },
      { key: '3', label: '收藏圖鑑', tip: '開啟裝備／卡片／遺物收集冊與百科', action: 'win:codex' },
      { key: '4', label: '怪物掉落', tip: '開啟怪物掉落與黑市行情查詢', action: 'dex' },
      { key: '5', label: '掛機總覽', tip: '查看跨模式每小時經驗與淨金幣', action: 'wb:analytics' },
      { key: '6', label: '智慧掛機', tip: '設定風險判斷與自動切圖規則', action: 'wb:smartafk' },
      { key: '7', label: '魔改沙盒', tip: '開啟獨立魔改倍率試玩沙盒', action: 'wb:sandbox' },
      { key: '8', label: '存檔保險', tip: '管理 IndexedDB 版本化快照備份', action: 'vault' },
    ],
    3: [
      { key: '1', label: '立即存檔', tip: '手動觸發一次正式存檔', action: 'saveNow' },
      { key: '2', label: '視窗歸位', tip: '一鍵重設全部古典視窗預設位置', action: 'resetWins' },
      { key: '3', label: '收合全窗', tip: '關閉全部浮動視窗，暢覽滿版舞台', action: 'closeAllWins' },
      { key: '4', label: '戰鬥音效', tip: '切換戰鬥與介面音效開關', action: 'toggleSfx' },
      { key: '5', label: '背景音樂', tip: '切換古典背景音樂開關', action: 'toggleBgm' },
      { key: '6', label: '魔改總控', tip: '開啟魔改總控台與本地規則助手', action: 'console' },
      { key: '7', label: '小百科',   tip: '開啟亞丁小百科指南', action: 'wiki' },
      { key: '8', label: '回選角頁', tip: '安全返回角色選擇神龕', action: 'charSelect' },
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
      goldText: formatGold(gold),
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

  function restoreChatToLegacy() {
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
    curChatTab = tab;
    var cLog = document.getElementById('combat-log');
    var sLog = document.getElementById('sys-log');
    var wLog = document.getElementById('world-log');
    var pins = document.getElementById('sys-log-pins');
    var flt = document.getElementById('l1-chat-filters');
    if (cLog) cLog.classList.toggle('hidden', tab !== 'combat');
    if (sLog) sLog.classList.toggle('hidden', tab !== 'sys');
    if (wLog) wLog.classList.toggle('hidden', tab !== 'world');
    if (pins) pins.style.display = tab === 'world' ? '' : 'none';
    if (flt) flt.style.visibility = tab === 'combat' ? 'visible' : 'hidden';

    if (dockEl) {
      var btns = dockEl.querySelectorAll('.l1-chat-tab');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-on', btns[i].getAttribute('data-ctab') === tab);
      }
    }
    // 同步原生分頁旗標（讓未讀紅點與滾動行為一致）
    if (tab === 'combat' || tab === 'sys') {
      try { if (typeof window.switchLogTab === 'function') window.switchLogTab(tab); } catch (e) {}
    }
    var activeLog = tab === 'combat' ? cLog : (tab === 'sys' ? sLog : wLog);
    if (activeLog) activeLog.scrollTop = activeLog.scrollHeight;
  }

  function scrollActiveChat(delta) {
    var id = curChatTab === 'combat' ? 'combat-log' : (curChatTab === 'sys' ? 'sys-log' : 'world-log');
    var el = document.getElementById(id);
    if (el) el.scrollTop += delta;
  }

  function executeQuickAction(action) {
    try {
      if (action === 'openBossHall' && window.MOD_RPG && typeof window.MOD_RPG.open === 'function') {
        window.MOD_RPG.open(); return;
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
        else if (window.L1_WIN_MGR) window.L1_WIN_MGR.open('workbench', 'bag');
        return;
      }
      if (action === 'dex') {
        if (window.AFK_DEX && typeof window.AFK_DEX.open === 'function') window.AFK_DEX.open();
        else { var db = document.getElementById('afk-dex-btn'); if (db) db.click(); }
        return;
      }
      if (action === 'wiki') {
        if (window.AFK_WIKI && typeof window.AFK_WIKI.open === 'function') window.AFK_WIKI.open();
        else { var wb = document.getElementById('afk-wiki-btn'); if (wb) wb.click(); }
        return;
      }
      if (action === 'vault' && window.MOD_BOOTSTRAP && typeof window.MOD_BOOTSTRAP.openVaultModal === 'function') {
        window.MOD_BOOTSTRAP.openVaultModal(); return;
      }
      if (action === 'console' && window.MOD_BOOTSTRAP && typeof window.MOD_BOOTSTRAP.openConsoleModal === 'function') {
        window.MOD_BOOTSTRAP.openConsoleModal(); return;
      }
      if (action === 'saveNow' && typeof window.saveGame === 'function') {
        window.saveGame(); return;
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
    var cb = document.getElementById(kind === 'sfx' ? 'set-sfx-on' : 'set-bgm-on');
    if (cb) return !!cb.checked;
    try {
      var k = kind === 'sfx' ? 'fb5_sfx' : 'fb5_bgm';
      return localStorage.getItem(k) === '1';
    } catch (e) { return false; }
  }

  function toggleAudio(kind) {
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

  function renderQuickHotbar() {
    var hb = document.getElementById('l1-hotbar');
    if (!hb) return;
    var slots = QUICK_PAGES[curFtab] || QUICK_PAGES[1];
    var html = [];
    for (var i = 0; i < slots.length; i++) {
      var s = slots[i];
      html.push(
        '<button type="button" class="l1-quick-btn' + (s.accent ? ' is-accent' : '') +
        '" data-qact="' + s.action + '" data-tip="' + s.tip + '">' +
        '<span class="l1-quick-key">F' + curFtab + '-' + s.key + '</span>' +
        '<span class="l1-quick-label">' + s.label + '</span>' +
        '</button>'
      );
    }
    hb.innerHTML = html.join('');
    if (dockEl) {
      var ftabs = dockEl.querySelectorAll('.l1-ftab');
      for (var fi = 0; fi < ftabs.length; fi++) {
        ftabs[fi].classList.toggle('is-on', Number(ftabs[fi].getAttribute('data-ftab')) === curFtab);
      }
    }
  }

  function syncSysButtonsActive() {
    if (!window.L1_WIN_MGR) return;
    for (var i = 0; i < SYS_BUTTONS.length; i++) {
      var def = SYS_BUTTONS[i];
      var el = document.getElementById(def.domId);
      if (!el || !def.winId) continue;
      el.classList.toggle('is-open', window.L1_WIN_MGR.isOpen(def.winId));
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

  function syncHudValues() {
    if (!dockEl || !window.L1_WIN_MGR || !window.L1_WIN_MGR.isDesktopActive()) return;
    var p = getLivePlayer();
    var ms = getLiveMapState();

    // 若 player 尚未載入但 DOM 狀態卡已有數值（極早期），做安全後備讀取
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

    // 判斷目前區域：優先看 mapState.current，輔以 #town-view / #battle-view 可見性雙保險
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
    setTextIfChanged('l1-dock-gold', snap.goldText);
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

    syncAudioButtons();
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
      '      <div class="l1-stat-cell" data-tip="背包藥水存量"><span class="l1-med m-pot" aria-hidden="true"></span><span class="l1-slot-box s-pot"><span id="l1-dock-pots" class="l1-cell-val">0</span></span></div>',
      '      <div class="l1-stat-cell" data-tip="魔法防禦 MR"><span class="l1-med m-mr" aria-hidden="true"></span><span class="l1-slot-box s-mr"><span id="l1-dock-mr" class="l1-cell-val">0</span></span></div>',
      '      <div class="l1-stat-cell" data-tip="持有金幣"><span class="l1-med m-gold" aria-hidden="true"></span><span class="l1-slot-box s-gold"><span id="l1-dock-gold" class="l1-cell-val">0</span></span></div>',
      '    </div>',
      '    <div class="l1-align-bar" data-open-win="stats" data-tip="點擊開啟角色狀態與詳細數值">',
      '      <span class="l1-med m-law" aria-hidden="true"></span>',
      '      <div class="l1-align-well"><span class="l1-lawful-img">Lawful</span><span id="l1-dock-role">冒險者</span></div>',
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
      '    <button type="button" id="l1-dragon-center-btn" data-tip="點擊魔龍頭：開啟 2D BOSS 討伐殿堂" aria-label="開啟 2D BOSS 討伐殿堂"></button>',
      '  </div>',
      '  <div id="l1-chat-shell">',
      '    <div id="l1-chat-head">',
      '      <div class="l1-chat-tabs">',
      '        <button type="button" class="l1-chat-tab is-on" data-ctab="combat">戰鬥</button>',
      '        <button type="button" class="l1-chat-tab" data-ctab="sys">系統</button>',
      '        <button type="button" class="l1-chat-tab" data-ctab="world">世界</button>',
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
      '    </div>',
      '  </div>',
      '</div>',

      '<div id="l1-dock-right">',
      '  <div class="l1-right-top-row">',
      '    <div class="l1-ftabs">',
      '      <button type="button" class="l1-ftab is-on" data-ftab="1" data-tip="快捷列 F1（常用戰鬥與強化）">F1</button>',
      '      <button type="button" class="l1-ftab" data-ftab="2" data-tip="快捷列 F2（倉儲、圖鑑與效率）">F2</button>',
      '      <button type="button" class="l1-ftab" data-ftab="3" data-tip="快捷列 F3（系統、視窗與音景）">F3</button>',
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

    // 事件委派
    dockEl.addEventListener('click', function (ev) {
      var target = ev.target;
      if (!target) return;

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
        renderQuickHotbar();
        return;
      }
      var qbtn = target.closest('[data-qact]');
      if (qbtn) {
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
        executeQuickAction('openBossHall');
        return;
      }
      if (target.id === 'l1-dock-sfx') { toggleAudio('sfx'); return; }
      if (target.id === 'l1-dock-bgm') { toggleAudio('bgm'); return; }
      if (target.id === 'l1-chat-up') { scrollActiveChat(-64); return; }
      if (target.id === 'l1-chat-dn') { scrollActiveChat(64); return; }
    });

    renderQuickHotbar();
    bindTooltip();
  }

  function syncModeAttach() {
    var active = !!(window.L1_WIN_MGR && window.L1_WIN_MGR.isDesktopActive());
    if (active) {
      buildDockDom();
      attachChatToDock();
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
    window.addEventListener('resize', syncModeAttach);
    if (!syncTimer) {
      syncTimer = window.setInterval(syncHudValues, 280);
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
    formatDockSnapshot: formatDockSnapshot,
    switchChatTab: switchDockChatTab,
    syncNow: syncHudValues,
  };
});
