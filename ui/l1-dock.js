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
  var BUFF_ICON_SIZES = { classic: 32, md: 36, lg: 42, xl: 48 };

  var SYS_BUTTONS = [
    { id: 'stats',     domId: 'l1-sys-btn-stats',     label: '角色狀態 (Alt+A)',       winId: 'stats' },
    { id: 'bag',       domId: 'l1-sys-btn-bag',       label: '背包與鍛造 (Alt+I)',     winId: 'bag' },
    { id: 'skill',     domId: 'l1-sys-btn-skill',     label: '技能與魔法 (Alt+S)',     winId: 'skill' },
    { id: 'community', domId: 'l1-sys-btn-community', label: '組隊・技能・戰術 (Alt+C)', winId: 'community' },
    { id: 'journal',   domId: 'l1-sys-btn-journal',   label: '戰績與收益・血盟・競技 (Alt+J)',     winId: 'journal' },
    { id: 'codex',     domId: 'l1-sys-btn-codex',     label: '收藏與圖鑑 (Alt+B)',     winId: 'codex' },
    { id: 'assistant', domId: 'l1-sys-btn-assistant', label: '掛機助手與模式 (Alt+H)', winId: 'assistant' },
    { id: 'equip',     domId: 'l1-sys-btn-equip',     label: '角色裝備 (Alt+E)',       winId: 'equip' },
    { id: 'settings',  domId: 'l1-sys-btn-settings',  label: '掛機與系統設定 (Alt+O)', winId: 'settings' },
    { id: 'system',    domId: 'l1-sys-btn-system',    label: '系統選單與存檔',         winId: 'system' },
  ];

  // 所有圖示路徑均經 assets-manifest.json 核對 100% 存在；F1-F3 全數回歸正統消耗品／捲軸／技能快切
  var QUICK_PAGES = {
    1: [
      { key: '1', label: '治癒藥水', tip: '飲用目前設定之治癒藥水（白／橙／紅水）', action: 'item:pot_best', icon: 'assets/icons/items/白色藥水.png' },
      { key: '2', label: '加速藥水', tip: '飲用自我加速藥水（綠水）', action: 'item:potion_haste', icon: 'assets/icons/items/自我加速藥水.png' },
      { key: '3', label: '職業加速', tip: '依職業飲用勇敢藥水／精靈餅乾／慎重藥水', action: 'item:class_speed', icon: 'assets/icons/items/勇敢藥水.png' },
      { key: '4', label: '瞬間移動', tip: '施放傳送術或使用瞬間移動卷軸', action: 'teleport', icon: 'assets/icons/items/瞬間移動卷軸.png' },
      { key: '5', label: '回安全區', tip: '立即傳送回城鎮安全區', action: 'returnTown', icon: 'assets/icons/items/傲慢之塔傳送符(11F).png' },
      { key: '6', label: '光箭', tip: '施放職業主動技能（自動帶入已學手動技）', action: 'manual:sk_lightarrow', icon: 'assets/icons/skills/光箭.png' },
      { key: '7', label: '初級治癒', tip: '施放治癒或職業輔助技能', action: 'manual:sk_heal1', icon: 'assets/icons/skills/初級治癒術.png' },
      { key: '8', label: '職業必殺', tip: '施放職業核心主動技（自動帶入已學手動技）', action: 'manual:sk_royal_precise', icon: 'assets/icons/skills/精準目標.png' },
    ],
    2: [
      { key: '1', label: '變形卷軸', tip: '使用變形卷軸（持有變戒開啟指定變身選單）', action: 'item:scroll_poly', icon: 'assets/icons/items/變形卷軸.png' },
      { key: '2', label: '藍色藥水', tip: '飲用藍色藥水加速回魔', action: 'item:potion_blue', icon: 'assets/icons/items/藍色藥水.png' },
      { key: '3', label: '魔法屏障', tip: '使用魔法卷軸（魔法屏障）', action: 'item:scroll_magicbarrier', icon: 'assets/icons/items/魔法卷軸(魔法屏障).png' },
      { key: '4', label: '紅色藥水', tip: '飲用紅色藥水', action: 'item:potion_heal', icon: 'assets/icons/items/紅色藥水.png' },
      { key: '5', label: '橙色藥水', tip: '飲用橙色藥水', action: 'item:potion_strong', icon: 'assets/icons/items/橙色藥水.png' },
      { key: '6', label: '白色藥水', tip: '飲用白色藥水', action: 'item:potion_ult', icon: 'assets/icons/items/白色藥水.png' },
      { key: '7', label: '慎重藥水', tip: '飲用慎重藥水（法師／幻術士）', action: 'item:new_item_140', icon: 'assets/icons/items/慎重藥水.png' },
      { key: '8', label: '一鍵補狀態', tip: '立即觸發自動補給檢查，補滿已勾選藥水與變身狀態', action: 'quickBuffAll', icon: 'assets/icons/skills/體魄強健術.png' },
    ],
    3: [
      { key: '1', label: '保護罩', tip: '施放保護罩', action: 'manual:sk_shield', icon: 'assets/icons/skills/保護罩.png' },
      { key: '2', label: '體魄強健', tip: '施放體魄強健術', action: 'manual:sk_str_up', icon: 'assets/icons/skills/體魄強健術.png' },
      { key: '3', label: '通暢氣脈', tip: '施放通暢氣脈術', action: 'manual:sk_dex_up', icon: 'assets/icons/skills/通暢氣脈術.png' },
      { key: '4', label: '神聖武器', tip: '施放神聖武器', action: 'manual:sk_holy_wpn', icon: 'assets/icons/skills/神聖武器.png' },
      { key: '5', label: '灼熱武器', tip: '施放灼熱武器', action: 'manual:sk_royal_burnweapon', icon: 'assets/icons/skills/灼熱武器.png' },
      { key: '6', label: '勇猛意志', tip: '施放勇猛意志', action: 'manual:sk_royal_bravewill', icon: 'assets/icons/skills/勇猛意志.png' },
      { key: '7', label: '閃亮之盾', tip: '施放閃亮之盾', action: 'manual:sk_royal_shield', icon: 'assets/icons/skills/閃亮之盾.png' },
      { key: '8', label: '收合全窗', tip: '關閉全部浮動視窗，暢覽滿版舞台', action: 'closeAllWins', icon: 'assets/icons/skills/絕對屏障.png' },
    ],
  };

  var ITEM_ICON_META = {
    potion_heal:         { label: '紅色藥水', icon: 'assets/icons/items/紅色藥水.png' },
    potion_strong:       { label: '橙色藥水', icon: 'assets/icons/items/橙色藥水.png' },
    potion_ult:          { label: '白色藥水', icon: 'assets/icons/items/白色藥水.png' },
    potion_haste:        { label: '自我加速', icon: 'assets/icons/items/自我加速藥水.png', buffKey: 'haste' },
    potion_brave:        { label: '勇敢藥水', icon: 'assets/icons/items/勇敢藥水.png', buffKey: 'brave' },
    new_item_139:        { label: '精靈餅乾', icon: 'assets/icons/items/精靈餅乾.png', buffKey: 'elfcookie' },
    new_item_140:        { label: '慎重藥水', icon: 'assets/icons/items/慎重藥水.png', buffKey: 'cautious' },
    potion_blue:         { label: '藍色藥水', icon: 'assets/icons/items/藍色藥水.png', buffKey: 'blue' },
    scroll_poly:         { label: '變形卷軸', icon: 'assets/icons/items/變形卷軸.png', buffKey: 'poly' },
    scroll_teleport:     { label: '瞬間移動', icon: 'assets/icons/items/瞬間移動卷軸.png' },
    scroll_magicbarrier: { label: '魔法屏障', icon: 'assets/icons/items/魔法卷軸(魔法屏障).png', buffKey: 'sk_magic_shield' },
  };

  // 5 段零變形雙龍橫樑切片規格（基於 rpg/ui/l1_dragon_bar_hd.png 1536×176 實測像素座標）
  var DRAGON_SEGMENTS = [
    { role: 'left-head',  viewBox: '0 0 260 176' },
    { role: 'left-rail',  viewBox: '260 0 270 176' },
    { role: 'center-head', viewBox: '530 0 476 176' },
    { role: 'right-rail', viewBox: '1006 0 270 176' },
    { role: 'right-head', viewBox: '1276 0 260 176' },
  ];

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
   * 依桌機主舞台可用寬高計算 800×450 野外舞台之等比放大倍率（鎖定 [1.0, 2.4]）。
   */
  function computeBattleStageZoom(stageW, stageH) {
    var w = Number(stageW);
    var h = Number(stageH);
    if (!(w > 0 && h > 0)) return 1;
    var z = Math.min(w / 800, h / 450);
    if (!Number.isFinite(z)) return 1;
    z = Math.max(1.0, Math.min(2.4, z));
    return Math.round(z * 1000) / 1000;
  }

  function countItemInInv(p, itemId) {
    if (!p || !Array.isArray(p.inv) || !itemId) return 0;
    var total = 0;
    for (var i = 0; i < p.inv.length; i++) {
      var it = p.inv[i];
      if (!it || it.id !== itemId) continue;
      total += Math.max(0, safeFloor(it.cnt != null ? it.cnt : (it.qty != null ? it.qty : 1), 1));
    }
    return total;
  }

  function resolveDynamicItemId(rawId, p, setPotId) {
    if (rawId === 'pot_best') {
      var order = [];
      if (setPotId) order.push(setPotId);
      order.push('potion_ult', 'potion_strong', 'potion_heal');
      for (var i = 0; i < order.length; i++) {
        if (countItemInInv(p, order[i]) > 0) return order[i];
      }
      return setPotId || 'potion_heal';
    }
    if (rawId === 'class_speed') {
      var cls = (p && p.cls) ? String(p.cls) : 'royal';
      if (cls === 'elf') return 'new_item_139';
      if (cls === 'mage' || cls === 'illusion') return 'new_item_140';
      return 'potion_brave';
    }
    return rawId;
  }

  function isSlotBuffActive(itemId, p) {
    if (!p || !p.buffs) return false;
    var meta = ITEM_ICON_META[itemId];
    if (!meta || !meta.buffKey) return false;
    if (meta.buffKey === 'haste') return !!((p.buffs.haste || 0) > 0 || (p.buffs.sk_greater_haste || 0) > 0 || p._equipHaste);
    if (meta.buffKey === 'poly') return !!((p.buffs.poly || 0) > 0 || p._setPoly);
    return (p.buffs[meta.buffKey] || 0) > 0;
  }

  function resolveQuickSlotView(slot, p, setPotId) {
    var out = Object.assign({}, slot || {});
    var act = String(out.action || '');
    if (act.indexOf('item:') === 0) {
      var rawId = act.slice(5);
      var realId = resolveDynamicItemId(rawId, p, setPotId);
      var meta = ITEM_ICON_META[realId];
      if (meta) {
        out.label = meta.label;
        out.icon = meta.icon;
      }
      out.resolvedItemId = realId;
      var qty = p ? countItemInInv(p, realId) : 0;
      out.qty = qty;
      out.qtyText = qty > 0 ? (qty >= 1000 ? (qty / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(qty)) : '';
      out.activeBuff = isSlotBuffActive(realId, p);
      if (p && p.cls && qty <= 0) out.dimmed = true;
    } else if (act === 'teleport') {
      var tpCnt = p ? countItemInInv(p, 'scroll_teleport') : 0;
      if (tpCnt > 0) {
        out.qty = tpCnt;
        out.qtyText = tpCnt >= 1000 ? (tpCnt / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(tpCnt);
      }
    } else if (act.indexOf('manual:') === 0 && p && p.buffs) {
      var skId = act.slice(7);
      if ((p.buffs[skId] || 0) > 0) out.activeBuff = true;
    }
    return out;
  }

  /**
   * 合併放置端 F1 快捷列與已學會手動技能：
   * - 含「傳送」之手動技能原地升級替換 base 的 teleport 槽位，避免出現兩顆瞬移
   * - 其餘手動技能優先替換第 6..8 格技能預留槽，不覆蓋藥水／捲軸消耗品與回安全區
   */
  function mergeIdleHotbarSlots(base, manual) {
    var list = Array.isArray(base) ? base : [];
    var out = list.map(function (b) { return Object.assign({}, b); });
    if (!Array.isArray(manual) || !manual.length || !out.length) return out;

    var tpIdx = -1;
    var skillIndices = [];
    for (var i = 0; i < out.length; i++) {
      if (!out[i]) continue;
      if (out[i].action === 'teleport' && tpIdx < 0) tpIdx = i;
      if (String(out[i].action || '').indexOf('manual:') === 0) skillIndices.push(i);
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

    for (var o = 0; o < otherManual.length && o < skillIndices.length; o++) {
      var slotIdx = skillIndices[o];
      out[slotIdx] = Object.assign({}, otherManual[o], { key: String(slotIdx + 1) });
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

  function computeTownCoverLayout(o) {
    o = o || {};
    var W = Math.max(1, Number(o.stageW) || 1280);
    var H = Math.max(1, Number(o.stageH) || 600);
    var a = (Number(o.aspect) > 0) ? Number(o.aspect) : (16 / 9);
    var nativeW = (Number(o.nativeW) > 0) ? Number(o.nativeW) : 1600;
    var b = o.bounds || { xMin: 14.5, xMax: 90, yTop: 27, yBot: 91.5 };
    var rawP = o.pads || {};
    var p = {
      head: rawP.head != null ? Number(rawP.head) : 80,
      foot: rawP.foot != null ? Number(rawP.foot) : 8,
      side: rawP.side != null ? Number(rawP.side) : 44,
      top: rawP.top != null ? Number(rawP.top) : 46,
      bottom: rawP.bottom != null ? Number(rawP.bottom) : 16,
    };

    var fitW = Math.min(W, H * a);
    var coverW = Math.max(W, H * a);
    var availV = Math.max(40, H - p.top - p.bottom - p.head - p.foot);
    var spanY = (Number(b.yBot) - Number(b.yTop)) / 100;
    var maxWV = spanY > 0 ? (a * availV / spanY) : Infinity;
    var spanX = (Number(b.xMax) - Number(b.xMin)) / 100;
    var maxWH = spanX > 0 ? ((W - 2 * p.side) / spanX) : Infinity;

    var mapW = Math.max(fitW, Math.min(coverW, maxWV, maxWH, nativeW));
    var mapH = mapW / a;

    var y;
    var yMin = Math.min(0, H - mapH);
    var yMax = Math.max(0, H - mapH);
    if (o.offsetY != null && Number.isFinite(Number(o.offsetY))) {
      y = Math.max(yMin, Math.min(yMax, Number(o.offsetY)));
    } else if (mapH <= H) {
      y = (H - mapH) / 2;
    } else {
      var nTop = (Number(b.yTop) / 100) * mapH - p.head;
      var nBot = (Number(b.yBot) / 100) * mapH + p.foot;
      y = (p.top + (H - p.bottom)) / 2 - (nTop + nBot) / 2;
      y = Math.max(yMin, Math.min(yMax, y));
    }

    var x;
    var xMin = Math.min(0, W - mapW);
    var xMax = Math.max(0, W - mapW);
    if (mapW <= W && o.offsetX != null && Number.isFinite(Number(o.offsetX))) {
      x = Math.max(xMin, Math.min(xMax, Number(o.offsetX)));
    } else if (mapW <= W) {
      x = (W - mapW) / 2;
    } else if (o.offsetX != null && Number.isFinite(Number(o.offsetX))) {
      x = Math.max(xMin, Math.min(xMax, Number(o.offsetX)));
    } else {
      var nL = (Number(b.xMin) / 100) * mapW - p.side;
      var nR = (Number(b.xMax) / 100) * mapW + p.side;
      x = W / 2 - (nL + nR) / 2;
      x = Math.max(xMin, Math.min(xMax, x));
    }

    return {
      mapW: Math.round(mapW),
      mapH: Math.round(mapH),
      x: Math.round(x),
      y: Math.round(y),
      bandX: mapW < W - 1,
      bandY: mapH < H - 1,
    };
  }

  /**
   * 依視口可見浮動視窗障礙（隊伍欄、增益列、頂部標題列）搜尋零遮擋、最高解析度的城鎮舞台配置。
   */
  function chooseTownLayoutAvoiding(o) {
    o = o || {};
    var W = Math.max(1, Number(o.stageW) || 1280);
    var H = Math.max(1, Number(o.stageH) || 600);
    var a = (Number(o.aspect) > 0) ? Number(o.aspect) : (16 / 9);
    var fitW = Math.min(W, H * a);
    var base = computeTownCoverLayout(o);
    var obstacles = Array.isArray(o.obstacles) ? o.obstacles : [];
    var rawPoints = Array.isArray(o.points) ? o.points : [];
    var b = o.bounds || { xMin: 14.5, xMax: 90, yTop: 27, yBot: 91.5 };
    var points = rawPoints.length ? rawPoints : [
      { lx: Number(b.xMin), ty: Number(b.yTop) },
      { lx: Number(b.xMax), ty: Number(b.yTop) },
      { lx: Number(b.xMin), ty: Number(b.yBot) },
      { lx: Number(b.xMax), ty: Number(b.yBot) },
    ];
    var rawP = o.pads || {};
    var defHalfW = rawP.npcHalfW != null ? Number(rawP.npcHalfW) : 48;
    var defHeadH = rawP.npcHead != null ? Number(rawP.npcHead) : 90;
    var footH = rawP.npcFoot != null ? Number(rawP.npcFoot) : 6;
    var edgePad = rawP.edgePad != null ? Number(rawP.edgePad) : 4;

    function evalCandidate(candW, candX, candY) {
      var candH = candW / a;
      var violations = 0;
      var overlapArea = 0;
      for (var pi = 0; pi < points.length; pi++) {
        var pt = points[pi];
        var hw = (pt.halfW != null && pt.halfW > 0) ? pt.halfW : defHalfW;
        var hh = (pt.headH != null && pt.headH > 0) ? pt.headH : defHeadH;
        var px = candX + (pt.lx / 100) * candW;
        var py = candY + (pt.ty / 100) * candH;
        var l = px - hw;
        var r = px + hw;
        var t = py - hh;
        var bt = py + footH;
        if (l < edgePad || r > W - edgePad || t < edgePad || bt > H - edgePad) {
          violations += 1;
          overlapArea += Math.max(0, edgePad - l) + Math.max(0, r - (W - edgePad)) + Math.max(0, edgePad - t) + Math.max(0, bt - (H - edgePad));
        }
        for (var oi = 0; oi < obstacles.length; oi++) {
          var obs = obstacles[oi];
          if (l < obs.right && r > obs.left && t < obs.bottom && bt > obs.top) {
            violations += 1;
            var ox = Math.min(r, obs.right) - Math.max(l, obs.left);
            var oy = Math.min(bt, obs.bottom) - Math.max(t, obs.top);
            overlapArea += Math.max(1, ox * oy * 0.001);
          }
        }
      }
      var score = violations * 1000
        + (1 - candW / Math.max(1, base.mapW)) * 100
        + (Math.abs(candX - base.x) / W) * 10
        + (Math.abs(candY - base.y) / H) * 10
        + (violations > 0 ? Math.min(0.9, overlapArea * 0.001) : 0);
      return {
        mapW: Math.round(candW),
        mapH: Math.round(candH),
        x: Math.round(candX),
        y: Math.round(candY),
        bandX: candW < W - 1,
        bandY: candH < H - 1,
        violations: violations,
        score: score,
      };
    }

    var best = evalCandidate(base.mapW, base.x, base.y);
    if (best.violations === 0) return best;

    var floorW = Math.max(200, Math.round(0.82 * fitW));
    var widths = [];
    for (var w = base.mapW; w > floorW; w = w * 0.96) {
      widths.push(w);
    }
    if (!widths.length || widths[widths.length - 1] > floorW + 0.5) {
      widths.push(floorW);
    }

    for (var wi = 0; wi < widths.length; wi++) {
      var cw = widths[wi];
      var ch = cw / a;
      var xMin = Math.min(0, W - cw);
      var xMax = Math.max(0, W - cw);
      var yMin = Math.min(0, H - ch);
      var yMax = Math.max(0, H - ch);
      var xs = (Math.abs(xMax - xMin) < 0.5) ? [xMin] : [];
      if (!xs.length) {
        for (var ix = 0; ix < 25; ix++) xs.push(xMin + (xMax - xMin) * (ix / 24));
        xs.push(Math.max(xMin, Math.min(xMax, base.x)));
      }
      var ys = (Math.abs(yMax - yMin) < 0.5) ? [yMin] : [];
      if (!ys.length) {
        for (var iy = 0; iy < 13; iy++) ys.push(yMin + (yMax - yMin) * (iy / 12));
        ys.push(Math.max(yMin, Math.min(yMax, base.y)));
      }
      for (var xi = 0; xi < xs.length; xi++) {
        for (var yi = 0; yi < ys.length; yi++) {
          var cand = evalCandidate(cw, xs[xi], ys[yi]);
          if (cand.score < best.score) best = cand;
        }
      }
    }
    return best;
  }

  /**
   * 純函式：從 background-image CSS 字串中擷取最後一個 url(...) 位址。
   */
  function extractBgUrl(bgStr) {
    var s = String(bgStr || '').trim();
    if (!s || s === 'none') return '';
    var re = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
    var match = null;
    var lastUrl = '';
    while ((match = re.exec(s)) !== null) {
      if (match[2]) lastUrl = String(match[2]).trim();
    }
    return lastUrl;
  }

  function formatEtaFromSec(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    if (s <= 60) return '即將升級';
    var mins = Math.ceil(s / 60);
    if (mins < 60) return mins + '分';
    var hrs = Math.floor(mins / 60);
    var remMin = mins % 60;
    if (hrs < 24) return hrs + '時' + (remMin > 0 ? (remMin + '分') : '');
    var days = Math.floor(hrs / 24);
    var remHr = hrs % 24;
    return days + '天' + (remHr > 0 ? (remHr + '時') : '');
  }

  function formatShortCd(sec) {
    var s = Math.max(0, Math.ceil(Number(sec) || 0));
    if (s <= 0) return '可討伐';
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  /**
   * 純函式：將增益剩餘秒數格式化為經典天堂簡短倒數（<60s 顯示 Ns、<3600s 顯示 Nm、>=3600s 顯示 Nh）。
   */
  function formatBuffCountdown(sec) {
    var n = Number(sec);
    if (!Number.isFinite(n) || n <= 0) return '';
    var s = Math.floor(n);
    if (s <= 0) return '';
    if (s < 60) return s + 's';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    return Math.floor(s / 3600) + 'h';
  }

  /**
   * 純函式：彙整同行隊伍（血盟傭兵、出戰寵物、召喚獸、城堡護衛）快照（嚴守 Math.floor 取整）。
   */
  function buildPartyHudSnapshot(p, pets, summons, guards) {
    var items = [];
    function pushUnit(kind, tag, raw, slotOverride) {
      if (!raw) return;
      var lv = Math.max(1, safeFloor(raw.lv, 1));
      var mhpRaw = (raw.mhpEff != null ? raw.mhpEff : (raw.d && raw.d.mhp != null ? raw.d.mhp : raw.mhp));
      var mhp = Math.max(1, safeFloor(mhpRaw, 1));
      var hpRaw = raw.curHp != null ? raw.curHp : raw.hp;
      var hp = Math.max(0, Math.min(mhp, safeFloor(hpRaw != null ? hpRaw : mhp, 0)));
      var mmpRaw = (raw.d && raw.d.mmp != null) ? raw.d.mmp : raw.mmp;
      var mmp = Math.max(0, safeFloor(mmpRaw, 0));
      var mpRaw = raw.curMp != null ? raw.curMp : raw.mp;
      var mp = mmp > 0 ? Math.max(0, Math.min(mmp, safeFloor(mpRaw != null ? mpRaw : mmp, 0))) : 0;
      var downed = !!(raw._downed || hp <= 0);
      var reviveCd = Math.max(0, safeFloor((Number(raw._reviveCd || 0)) / 10, 0));
      items.push({
        uid: kind + '_' + (slotOverride != null ? slotOverride : (raw.uid != null ? raw.uid : items.length)),
        slot: slotOverride != null ? String(slotOverride) : '',
        kind: kind,
        tag: tag,
        name: String(raw._allyName || raw.name || raw.form || tag),
        lv: lv,
        hp: hp,
        mhp: mhp,
        hpPct: Math.max(0, Math.min(100, (hp / mhp) * 100)),
        mp: mp,
        mmp: mmp,
        mpPct: mmp > 0 ? Math.max(0, Math.min(100, (mp / mmp) * 100)) : 0,
        downed: downed,
        reviveCd: reviveCd,
      });
    }

    var allies = (p && Array.isArray(p.allies)) ? p.allies : [];
    for (var i = 0; i < allies.length; i++) {
      if (allies[i]) pushUnit('ally', '盟', allies[i], allies[i]._slot);
    }
    var pList = Array.isArray(pets) ? pets : [];
    for (var pi = 0; pi < pList.length; pi++) {
      if (pList[pi]) pushUnit('pet', '寵', pList[pi], null);
    }
    var sList = Array.isArray(summons) ? summons : [];
    for (var si = 0; si < sList.length; si++) {
      if (sList[si]) pushUnit('summon', '召', sList[si], null);
    }
    var gList = Array.isArray(guards) ? guards : [];
    for (var gi = 0; gi < gList.length; gi++) {
      if (gList[gi]) pushUnit('guard', '衛', gList[gi], null);
    }
    return { total: items.length, items: items };
  }

  /**
   * 純函式：整理放置模式右下「掛機戰情儀表板」效率／戰利／殿堂三頁數據（嚴守 Math.floor）。
   */
  function formatIdleDashboardSnapshot(ctx) {
    ctx = ctx || {};
    var p = ctx.player || null;
    var a15 = ctx.analytics15m && ctx.analytics15m.totals ? ctx.analytics15m.totals : null;
    var aSes = ctx.analyticsSession && ctx.analyticsSession.totals ? ctx.analyticsSession.totals : null;
    var fb = ctx.rateFallback || null;

    var useFallbackRate = !a15 || (Number(a15.totalSec || 0) < 15 && fb && Number(fb.expPerHour || 0) > 0);
    var expHr = useFallbackRate && fb
      ? safeFloor(fb.expPerHour, 0)
      : safeFloor(a15 ? (a15.expPerHrTotal != null ? a15.expPerHrTotal : a15.expPerHour) : 0, 0);
    var goldHr = useFallbackRate && fb
      ? safeFloor(fb.goldPerHour, 0)
      : safeFloor(a15 ? (a15.netGoldPerHr != null ? a15.netGoldPerHr : a15.goldPerHour) : 0, 0);
    var killsHr = useFallbackRate && fb
      ? Number(fb.killsPerMin || 0) * 60
      : Number(a15 && a15.killsPerHr != null ? a15.killsPerHr : 0);
    // 線上統計的擊殺也包含補跑，牆鐘秒數無法代表補跑的遊戲時間。
    var killsPerMin = Math.max(0, fb?.tickKillsPerMin ?? (killsHr / 60));

    var expReq = safeFloor(ctx.expReq, 0);
    var curExp = safeFloor(p && p.exp, 0);
    var etaText = '統計中';
    if (p && expReq > 0 && expHr > 0) {
      var remExp = Math.max(0, expReq - curExp);
      etaText = formatEtaFromSec((remExp / expHr) * 3600);
    }

    var bagUsed = safeFloor(ctx.bagUsed != null ? ctx.bagUsed : (p && Array.isArray(p.inv) ? p.inv.length : 0), 0);
    var bagDisp = safeFloor(
      ctx.bagEval && ctx.bagEval.summary ? ctx.bagEval.summary.totalDisposeItems : (ctx.bagEval ? ctx.bagEval.disposableCount : 0),
      0
    );
    var potCount = Math.max(0, safeFloor(ctx.potCount, 0));
    var autoPotPct = Math.max(0, Math.min(99, safeFloor(ctx.autoPotPct != null ? ctx.autoPotPct : 70, 70)));
    var arrowCnt = Math.max(0, safeFloor(ctx.arrowCount, 0));

    var sessKills = Math.max(0, safeFloor(aSes ? aSes.kills : 0, 0));
    var sessGold = Math.max(0, safeFloor(aSes ? ((aSes.goldDrop || 0) + (aSes.goldSold || 0)) : 0, 0));
    var sessExp = Math.max(0, safeFloor(aSes ? aSes.exp : 0, 0));

    var rawDrops = (aSes && Array.isArray(aSes.drops) && aSes.drops.length)
      ? aSes.drops.slice(0)
      : (Array.isArray(ctx.fallbackDrops) ? ctx.fallbackDrops.slice(0) : []);
    var rarityRank = { mythic: 5, legendary: 5, epic: 4, rare: 3, uncommon: 2, common: 1 };
    rawDrops.sort(function (a, b) {
      var ra = rarityRank[a && a.rarity] || (a && a.rare ? 3 : 1);
      var rb = rarityRank[b && b.rarity] || (b && b.rare ? 3 : 1);
      if (rb !== ra) return rb - ra;
      return safeFloor(b && (b.cnt != null ? b.cnt : b.qty), 0) - safeFloor(a && (a.cnt != null ? a.cnt : a.qty), 0);
    });
    var recentDrops = [];
    for (var di = 0; di < rawDrops.length && recentDrops.length < 6; di++) {
      var dp = rawDrops[di];
      if (!dp || !dp.name) continue;
      var qn = Math.max(1, safeFloor(dp.cnt != null ? dp.cnt : (dp.qty != null ? dp.qty : 1), 1));
      recentDrops.push({
        name: String(dp.name),
        rarity: dp.rarity || (dp.rare ? 'rare' : 'common'),
        qtyText: '×' + formatCompactGold(qn),
      });
    }

    var rawBosses = Array.isArray(ctx.bossList) ? ctx.bossList : [];
    var bosses = [];
    for (var bi = 0; bi < rawBosses.length; bi++) {
      var b = rawBosses[bi];
      if (!b || !b.id) continue;
      var cd = Math.max(0, safeFloor(b.cdLeftSec, 0));
      bosses.push({
        id: String(b.id),
        name: String(b.name || b.id),
        cdLeftSec: cd,
        ready: cd <= 0,
        statusText: cd <= 0 ? '可討伐' : ('冷卻 ' + formatShortCd(cd)),
      });
    }

    var a15TotalSec = Number((a15 && a15.totalSec) || 0);
    var goldPendingSample = (sessKills === 0 && killsPerMin <= 0 && a15TotalSec < 30);

    return {
      eff: {
        expPerHour: expHr,
        expPerHourText: expHr > 0 ? (formatCompactGold(expHr) + '/時') : '統計中',
        etaText: etaText,
        goldPerHour: goldPendingSample ? 0 : goldHr,
        goldPerHourText: goldPendingSample ? '統計中' : ((goldHr < 0 ? '-' : '') + formatCompactGold(Math.abs(goldHr)) + '/時'),
        killsPerMinText: killsPerMin.toFixed(1) + '/分',
        bagUsed: bagUsed,
        bagDisposable: bagDisp,
        potId: ctx.potId || 'potion_heal',
        potName: String(ctx.potName || '紅色藥水'),
        potCount: potCount,
        potCountText: formatCompactGold(potCount),
        potWarn: potCount <= 20,
        autoPotPct: autoPotPct,
        isRanged: !!ctx.isRanged,
        arrowCount: arrowCnt,
        arrowText: ctx.isRanged ? (formatCompactGold(arrowCnt) + ' 箭') : '',
      },
      loot: {
        kills: sessKills,
        killsText: formatGold(sessKills),
        goldText: formatCompactGold(sessGold),
        expText: formatCompactGold(sessExp),
        recentDrops: recentDrops,
      },
      bosses: bosses,
    };
  }

  // ── 瀏覽器端控制器 ──
  var backdropEl = null;
  var dockEl = null;
  var tipEl = null;
  var curFtab = 1;
  var curIdleTab = 'eff'; // 'eff' | 'loot' | 'boss'
  var curChatTab = 'combat';
  var curSideChatTab = 'sys'; // 'sys' | 'world'
  var isDualChat = false;
  var chatAttached = false;
  var chatOrig = {};
  var syncTimer = null;
  var lastTextCache = {};
  var lastHotbarSig = '';
  var lastIdleDashAt = 0;
  var lastIdleDashSig = '';
  var lastBagEvalAt = 0;
  var lastBagEvalKey = '';
  var lastBagEvalVal = null;
  var bossHallLedgerCache = null;
  var lastTownCoverKey = '';
  var lastBuffVisKey = '';
  var resizeRaf = 0;
  var dockMode = 'idle'; // 'idle' | 'rpg'
  var rpgAdapter = null;
  var attachedRpgLogEl = null;
  var rpgLogOrig = null;
  var chatPaused = false;
  var chatUserScrolledUp = false;
  var chatLockedTop = null;
  var sideChatPaused = false;
  var sideChatScrolledUp = false;
  var sideChatLockedTop = null;
  var chatLogObserver = null;
  var sideChatLogObserver = null;
  var chatScrollBound = {};
  var ambientEl = null;
  var ambientObserver = null;
  var townCoverObserver = null;
  var townCoverRaf = 0;
  var townCoverTimer = null;
  var lastAmbientKey = '';
  var buffWinEl = null;
  var buffBarObserver = null;
  var buffCtxMenuEl = null;
  var buffCtxBound = false;
  var HUD_POS_STORAGE_KEY = 'l1_v4_hud_pos_v1';
  var hudPrefs = null;
  var idleRateSamples = [];
  var lastRateRoleKey = '';

  function clampHudPosition(x, y, boxW, boxH, vpW, vpH, topInset) {
    var w = Math.max(0, Number(boxW) || 0);
    var h = Math.max(0, Number(boxH) || 0);
    var sw = Math.max(320, Number(vpW) || 1280);
    var sh = Math.max(480, Number(vpH) || 800);
    var maxX = Math.max(6, sw - w - 6);
    var minY = 44 + (Number(topInset) || 0);
    var maxY = Math.max(minY, sh - 246 - h - 6);
    var cx = Math.max(6, Math.min(maxX, Number(x) || 0));
    var cy = Math.max(minY, Math.min(maxY, Number(y) || 0));
    return { x: Math.round(cx), y: Math.round(cy) };
  }

  function defaultHudPrefs() {
    return {
      buffs: { x: null, y: null, vertical: true, orientExplicit: false, hidden: false, size: 'classic', sizeExplicit: false },
    };
  }

  function loadHudPrefs() {
    var base = defaultHudPrefs();
    try {
      if (typeof localStorage === 'undefined' || !localStorage.getItem) return base;
      var raw = localStorage.getItem(HUD_POS_STORAGE_KEY);
      if (!raw) return base;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.buffs && typeof parsed.buffs === 'object') {
          base.buffs.x = (typeof parsed.buffs.x === 'number' && Number.isFinite(parsed.buffs.x)) ? parsed.buffs.x : null;
          base.buffs.y = (typeof parsed.buffs.y === 'number' && Number.isFinite(parsed.buffs.y)) ? parsed.buffs.y : null;
          var orientExp = parsed.buffs.orientExplicit === true;
          base.buffs.vertical = orientExp ? !!parsed.buffs.vertical : true;
          base.buffs.orientExplicit = orientExp;
          base.buffs.hidden = !!parsed.buffs.hidden;
          var explicit = parsed.buffs.sizeExplicit === true;
          if (explicit && BUFF_ICON_SIZES[parsed.buffs.size]) {
            base.buffs.size = parsed.buffs.size;
            base.buffs.sizeExplicit = true;
          } else {
            base.buffs.size = 'classic';
            base.buffs.sizeExplicit = false;
          }
        }
      }
    } catch (e) {}
    return base;
  }

  function saveHudPrefs(prefs) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage.setItem) {
        localStorage.setItem(HUD_POS_STORAGE_KEY, JSON.stringify(prefs || defaultHudPrefs()));
      }
    } catch (e) {}
  }

  function getHudPrefs() {
    if (!hudPrefs) hudPrefs = loadHudPrefs();
    return hudPrefs;
  }

  function bringHudToFront(el) {
    if (buffWinEl) buffWinEl.style.zIndex = (el === buffWinEl) ? '19' : '18';
  }

  function applyHudPosFromPrefs(el, prefKey) {
    if (!el) return;
    var prefs = getHudPrefs();
    var p = prefs[prefKey];
    if (p && p.x != null && p.y != null) {
      var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      var bw = (rect && rect.width > 0) ? rect.width : (el.offsetWidth || 216);
      var bh = (rect && rect.height > 0) ? rect.height : (el.offsetHeight || 60);
      var clamped = clampHudPosition(p.x, p.y, bw, bh, window.innerWidth || 1280, window.innerHeight || 800, window.AFK_BANNER ? window.AFK_BANNER.bottom() : 0);
      el.style.left = clamped.x + 'px';
      el.style.top = clamped.y + 'px';
      el.style.right = 'auto';
    } else {
      el.style.left = '';
      el.style.top = '';
      el.style.right = '';
    }
  }

  function makeDraggableHud(el, handleEl, prefKey, onMoveEnd) {
    if (!el || !handleEl || handleEl.__l1DragBound) return;
    handleEl.__l1DragBound = true;
    var dragging = false;
    var moved = false;
    var startX = 0;
    var startY = 0;
    var origLeft = 0;
    var origTop = 0;
    var boxW = 0;
    var boxH = 0;

    handleEl.addEventListener('pointerdown', function (ev) {
      if (ev.button != null && ev.button !== 0) return;
      if (ev.target && ev.target.closest && ev.target.closest('button, select, input, a')) return;
      bringHudToFront(el);
      var r = el.getBoundingClientRect();
      dragging = true;
      moved = false;
      startX = ev.clientX;
      startY = ev.clientY;
      origLeft = r.left;
      origTop = r.top;
      boxW = r.width || el.offsetWidth || 200;
      boxH = r.height || el.offsetHeight || 40;
      try { if (handleEl.setPointerCapture) handleEl.setPointerCapture(ev.pointerId); } catch (eCap) {}
    });

    handleEl.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      var dx = ev.clientX - startX;
      var dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      el.classList.add('is-dragging');
      var c = clampHudPosition(origLeft + dx, origTop + dy, boxW, boxH, window.innerWidth || 1280, window.innerHeight || 800, window.AFK_BANNER ? window.AFK_BANNER.bottom() : 0);
      el.style.left = c.x + 'px';
      el.style.top = c.y + 'px';
      el.style.right = 'auto';
    });

    function endDrag(ev) {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('is-dragging');
      try { if (ev && handleEl.releasePointerCapture) handleEl.releasePointerCapture(ev.pointerId); } catch (eRel) {}
      if (moved) {
        var r2 = el.getBoundingClientRect();
        var c2 = clampHudPosition(r2.left, r2.top, r2.width || boxW, r2.height || boxH, window.innerWidth || 1280, window.innerHeight || 800, window.AFK_BANNER ? window.AFK_BANNER.bottom() : 0);
        el.style.left = c2.x + 'px';
        el.style.top = c2.y + 'px';
        el.style.right = 'auto';
        var prefs = getHudPrefs();
        if (!prefs[prefKey]) prefs[prefKey] = {};
        prefs[prefKey].x = c2.x;
        prefs[prefKey].y = c2.y;
        saveHudPrefs(prefs);
        if (typeof onMoveEnd === 'function') onMoveEnd(c2);
      }
    }

    handleEl.addEventListener('pointerup', endDrag);
    handleEl.addEventListener('pointercancel', endDrag);
  }

  function getActiveLogElement() {
    if (isDualChat) return document.getElementById('combat-log');
    var id = curChatTab === 'rpg' ? 'rpg-combat-log' : (curChatTab === 'combat' ? 'combat-log' : (curChatTab === 'sys' ? 'sys-log' : 'world-log'));
    return document.getElementById(id);
  }

  function getActiveSideLogElement() {
    if (!isDualChat) return null;
    return document.getElementById(curSideChatTab === 'world' ? 'world-log' : 'sys-log');
  }

  function isChatAutoScrollLocked() {
    return !!(chatPaused || chatUserScrolledUp);
  }

  function isSideChatAutoScrollLocked() {
    return !!(sideChatPaused || sideChatScrolledUp);
  }

  function syncChatPauseUi() {
    var pauseBtn = document.getElementById('l1-chat-pause-btn');
    var jumpBtn = document.getElementById('l1-chat-jump-bottom');
    if (pauseBtn) {
      pauseBtn.classList.toggle('is-paused', isChatAutoScrollLocked());
      pauseBtn.textContent = chatPaused ? '繼續' : (chatUserScrolledUp ? '已暫停' : '暫停');
    }
    if (jumpBtn) {
      jumpBtn.classList.toggle('hidden', !isChatAutoScrollLocked());
    }
    var sPauseBtn = document.getElementById('l1-chat-side-pause-btn');
    var sJumpBtn = document.getElementById('l1-chat-side-jump-bottom');
    if (sPauseBtn) {
      sPauseBtn.classList.toggle('is-paused', isSideChatAutoScrollLocked());
      sPauseBtn.textContent = sideChatPaused ? '繼續' : (sideChatScrolledUp ? '已暫停' : '暫停');
    }
    if (sJumpBtn) {
      sJumpBtn.classList.toggle('hidden', !(isDualChat && isSideChatAutoScrollLocked()));
    }
  }

  function bindSingleLogScrollLock(el) {
    if (!el || !el.id || chatScrollBound[el.id]) return;
    chatScrollBound[el.id] = true;
    var prevTop = el.scrollTop || 0;
    function resolveTargetIsSide() {
      var sideVp = document.getElementById('l1-chat-side-viewport');
      return !!(isDualChat && sideVp && el.parentNode === sideVp);
    }
    el.addEventListener('scroll', function () {
      var isSide = resolveTargetIsSide();
      var active = isSide ? getActiveSideLogElement() : getActiveLogElement();
      var curTop = el.scrollTop || 0;
      if (active !== el || !(el.clientHeight > 0)) {
        prevTop = curTop;
        return;
      }
      var scrolledUp = curTop < (prevTop - 4);
      prevTop = curTop;
      var distBottom = el.scrollHeight - (curTop + el.clientHeight);
      if (isSide) {
        if (scrolledUp && distBottom > 28) {
          sideChatScrolledUp = true;
          sideChatLockedTop = curTop;
          syncChatPauseUi();
        } else if (distBottom <= 28 && sideChatScrolledUp && !sideChatPaused) {
          sideChatScrolledUp = false;
          sideChatLockedTop = null;
          syncChatPauseUi();
        }
      } else {
        if (scrolledUp && distBottom > 28) {
          chatUserScrolledUp = true;
          chatLockedTop = curTop;
          syncChatPauseUi();
        } else if (distBottom <= 28 && chatUserScrolledUp && !chatPaused) {
          chatUserScrolledUp = false;
          chatLockedTop = null;
          syncChatPauseUi();
        }
      }
    }, { passive: true });
    el.addEventListener('wheel', function (ev) {
      if (!ev || ev.deltaY >= 0) return;
      if (resolveTargetIsSide()) {
        sideChatScrolledUp = true;
        sideChatLockedTop = el.scrollTop;
      } else {
        chatUserScrolledUp = true;
        chatLockedTop = el.scrollTop;
      }
      syncChatPauseUi();
    }, { passive: true });
  }

  function attachChatPauseObserver() {
    var vp = document.getElementById('l1-chat-viewport');
    var sideVp = document.getElementById('l1-chat-side-viewport');
    if (!vp) return;
    var ids = ['combat-log', 'sys-log', 'world-log', 'rpg-combat-log'];
    for (var i = 0; i < ids.length; i++) bindSingleLogScrollLock(document.getElementById(ids[i]));
    if (!chatLogObserver && typeof MutationObserver !== 'undefined') {
      chatLogObserver = new MutationObserver(function () {
        var active = getActiveLogElement();
        if (!active) return;
        if (isChatAutoScrollLocked() && chatLockedTop != null) {
          var distBottom = active.scrollHeight - (active.scrollTop + active.clientHeight);
          if (distBottom <= 12) active.scrollTop = chatLockedTop;
        }
      });
      chatLogObserver.observe(vp, { childList: true, subtree: true });
    }
    if (sideVp && !sideChatLogObserver && typeof MutationObserver !== 'undefined') {
      sideChatLogObserver = new MutationObserver(function () {
        if (!isDualChat) return;
        var activeS = getActiveSideLogElement();
        if (!activeS) return;
        if (isSideChatAutoScrollLocked() && sideChatLockedTop != null) {
          var distB = activeS.scrollHeight - (activeS.scrollTop + activeS.clientHeight);
          if (distB <= 12) activeS.scrollTop = sideChatLockedTop;
        }
      });
      sideChatLogObserver.observe(sideVp, { childList: true, subtree: true });
    }
  }

  function jumpChatToBottom() {
    chatPaused = false;
    chatUserScrolledUp = false;
    chatLockedTop = null;
    var active = getActiveLogElement();
    if (active) active.scrollTop = active.scrollHeight;
    syncChatPauseUi();
  }

  function jumpSideChatToBottom() {
    sideChatPaused = false;
    sideChatScrolledUp = false;
    sideChatLockedTop = null;
    var active = getActiveSideLogElement();
    if (active) active.scrollTop = active.scrollHeight;
    syncChatPauseUi();
  }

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
    attachChatPauseObserver();
    syncChatLayoutMode();
    syncChatPauseUi();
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
    bindSingleLogScrollLock(log);
    attachChatPauseObserver();
  }

  function hideBuffContextMenu() {
    if (buffCtxMenuEl) buffCtxMenuEl.classList.add('hidden');
  }

  function applyBuffSizeFromPrefs() {
    if (!buffWinEl) return;
    var prefs = getHudPrefs();
    var key = (prefs.buffs && BUFF_ICON_SIZES[prefs.buffs.size]) ? prefs.buffs.size : 'classic';
    var px = BUFF_ICON_SIZES[key];
    buffWinEl.setAttribute('data-buff-size', key);
    if (buffWinEl.style && typeof buffWinEl.style.setProperty === 'function') {
      buffWinEl.style.setProperty('--l1-buff-size', px + 'px');
    }
  }

  function ensureBuffContextMenu() {
    if (buffCtxMenuEl && buffCtxMenuEl.parentNode) return buffCtxMenuEl;
    buffCtxMenuEl = document.getElementById('l1-buff-ctx-menu');
    if (!buffCtxMenuEl) {
      buffCtxMenuEl = document.createElement('div');
      buffCtxMenuEl.id = 'l1-buff-ctx-menu';
      buffCtxMenuEl.className = 'hidden';
      buffCtxMenuEl.setAttribute('role', 'menu');
      buffCtxMenuEl.innerHTML =
        '<div class="l1-buff-ctx-size-row">' +
          '<button type="button" class="l1-buff-ctx-size-btn" data-bsize="classic" title="原尺寸 32×32（原廠純淨無秒數）">原尺寸 32</button>' +
          '<button type="button" class="l1-buff-ctx-size-btn" data-bsize="md" title="圖示 36×36">中 36</button>' +
          '<button type="button" class="l1-buff-ctx-size-btn" data-bsize="lg" title="圖示 42×42">大 42</button>' +
          '<button type="button" class="l1-buff-ctx-size-btn" data-bsize="xl" title="圖示 48×48">特大 48</button>' +
        '</div>' +
        '<button type="button" class="l1-buff-ctx-item" data-bctx="orient">切換縱向／橫向排列</button>' +
        '<button type="button" class="l1-buff-ctx-item" data-bctx="reset">歸回右上角預設位置</button>' +
        '<button type="button" class="l1-buff-ctx-item" data-bctx="hide">暫時隱藏狀態列</button>';
      document.body.appendChild(buffCtxMenuEl);

      buffCtxMenuEl.addEventListener('click', function (ev) {
        var sizeBtn = ev.target && ev.target.closest('[data-bsize]');
        if (sizeBtn) {
          var nextSz = sizeBtn.getAttribute('data-bsize');
          if (BUFF_ICON_SIZES[nextSz]) {
            var pSz = getHudPrefs();
            pSz.buffs.size = nextSz;
            pSz.buffs.sizeExplicit = true;
            saveHudPrefs(pSz);
            applyBuffSizeFromPrefs();
            syncBuffCountdownBadges();
            if (buffWinEl) {
              if (typeof window !== 'undefined' && window.requestAnimationFrame) {
                window.requestAnimationFrame(function () {
                  applyHudPosFromPrefs(buffWinEl, 'buffs');
                  scheduleTownCoverLayout();
                });
              } else {
                applyHudPosFromPrefs(buffWinEl, 'buffs');
                scheduleTownCoverLayout();
              }
            }
          }
          hideBuffContextMenu();
          return;
        }
        var btn = ev.target && ev.target.closest('[data-bctx]');
        if (!btn) return;
        var act = btn.getAttribute('data-bctx');
        var prefs = getHudPrefs();
        if (act === 'orient') {
          prefs.buffs.vertical = !prefs.buffs.vertical;
          prefs.buffs.orientExplicit = true;
          saveHudPrefs(prefs);
          if (buffWinEl) {
            buffWinEl.classList.toggle('is-vertical', !!prefs.buffs.vertical);
            if (typeof window !== 'undefined' && window.requestAnimationFrame) {
              window.requestAnimationFrame(function () {
                applyHudPosFromPrefs(buffWinEl, 'buffs');
                scheduleTownCoverLayout();
              });
            } else {
              applyHudPosFromPrefs(buffWinEl, 'buffs');
              scheduleTownCoverLayout();
            }
          }
        } else if (act === 'reset') {
          prefs.buffs.x = null;
          prefs.buffs.y = null;
          prefs.buffs.vertical = true;
          prefs.buffs.orientExplicit = false;
          prefs.buffs.hidden = false;
          prefs.buffs.size = 'classic';
          prefs.buffs.sizeExplicit = false;
          saveHudPrefs(prefs);
          if (buffWinEl) {
            buffWinEl.classList.toggle('is-vertical', !!prefs.buffs.vertical);
            applyBuffSizeFromPrefs();
            applyHudPosFromPrefs(buffWinEl, 'buffs');
          }
          syncBuffBarVisibility();
        } else if (act === 'hide') {
          prefs.buffs.hidden = true;
          saveHudPrefs(prefs);
          syncBuffBarVisibility();
        }
        hideBuffContextMenu();
      });
    }
    if (!buffCtxBound) {
      buffCtxBound = true;
      document.addEventListener('pointerdown', function (ev) {
        if (!buffCtxMenuEl || buffCtxMenuEl.classList.contains('hidden')) return;
        if (ev.target && buffCtxMenuEl.contains(ev.target)) return;
        hideBuffContextMenu();
      });
      window.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') hideBuffContextMenu();
      });
      window.addEventListener('blur', hideBuffContextMenu);
    }
    return buffCtxMenuEl;
  }

  function showBuffContextMenu(clientX, clientY) {
    var menu = ensureBuffContextMenu();
    var prefs = getHudPrefs();
    var curSize = (prefs.buffs && BUFF_ICON_SIZES[prefs.buffs.size]) ? prefs.buffs.size : 'classic';
    var szBtns = menu.querySelectorAll('[data-bsize]');
    for (var i = 0; i < szBtns.length; i++) {
      szBtns[i].classList.toggle('is-on', szBtns[i].getAttribute('data-bsize') === curSize);
    }
    var orientItem = menu.querySelector('[data-bctx="orient"]');
    if (orientItem) {
      orientItem.textContent = (prefs.buffs && prefs.buffs.vertical) ? '切換為橫向排列' : '切換為縱向排列';
    }
    menu.classList.remove('hidden');
    var vw = window.innerWidth || 1280;
    var vh = window.innerHeight || 800;
    var mw = menu.offsetWidth || 168;
    var mh = menu.offsetHeight || 104;
    var left = Math.max(6, Math.min(vw - mw - 6, Math.floor(clientX || 0)));
    var top = Math.max(6, Math.min(vh - mh - 6, Math.floor(clientY || 0)));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  }

  function syncBuffCountdownBadges() {
    var bar = document.getElementById('status-icon-bar');
    if (!bar || !bar.children) return;
    var isClassic = !!(buffWinEl && buffWinEl.getAttribute('data-buff-size') === 'classic');
    for (var i = 0; i < bar.children.length; i++) {
      var icon = bar.children[i];
      if (!icon || !icon.getAttribute) continue;
      var title = icon.getAttribute('title') || '';
      var sec = 0;
      var mS = title.match(/剩餘\s*(\d+)\s*秒/);
      var mM = !mS ? title.match(/剩餘\s*(\d+)\s*分/) : null;
      if (mS) sec = parseInt(mS[1], 10) || 0;
      else if (mM) sec = (parseInt(mM[1], 10) || 0) * 60;
      var txt = isClassic ? '' : formatBuffCountdown(sec);
      var isLow = sec > 0 && sec <= 10;
      var badge = null;
      for (var ci = 0; ci < icon.children.length; ci++) {
        if (icon.children[ci].classList && icon.children[ci].classList.contains('l1-buff-cd')) {
          badge = icon.children[ci];
          break;
        }
      }
      if (!badge) {
        if (!txt) continue;
        badge = document.createElement('span');
        badge.className = 'l1-buff-cd';
        icon.appendChild(badge);
      }
      if (badge.textContent !== txt) badge.textContent = txt;
      badge.classList.toggle('is-empty', !txt);
      badge.classList.toggle('is-low', isLow);
    }
  }

  function syncBuffBarVisibility() {
    if (!buffWinEl) return;
    var bar = document.getElementById('status-icon-bar');
    var cnt = (bar && bar.children) ? bar.children.length : 0;
    var hasIcons = cnt > 0;
    var prefs = getHudPrefs();
    var isHidden = !!(prefs.buffs && prefs.buffs.hidden);
    buffWinEl.classList.toggle('is-empty', !hasIcons);
    buffWinEl.classList.toggle('is-user-hidden', isHidden);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.classList.toggle('l1-buff-bar-visible', !!(hasIcons && !isHidden));
    }
    if (hasIcons && !isHidden) syncBuffCountdownBadges();
    var visKey = (hasIcons ? '1' : '0') + '|' + (isHidden ? '1' : '0') + '|' + cnt + '|' + (prefs.buffs && prefs.buffs.vertical ? 'v' : 'h') + '|' + (prefs.buffs && prefs.buffs.size || '');
    if (visKey !== lastBuffVisKey) {
      lastBuffVisKey = visKey;
      scheduleTownCoverLayout();
    }
  }

  function restoreStatusBarToBattle() {
    var bar = document.getElementById('status-icon-bar');
    var bv = document.getElementById('battle-view');
    if (bar && bv && bar.parentNode !== bv) {
      try {
        bv.insertBefore(bar, bv.firstChild);
      } catch (e) {}
    }
    if (buffBarObserver) {
      try { buffBarObserver.disconnect(); } catch (eOb) {}
      buffBarObserver = null;
    }
    hideBuffContextMenu();
    if (buffWinEl && buffWinEl.parentNode) {
      try { buffWinEl.parentNode.removeChild(buffWinEl); } catch (eRm) {}
    }
    buffWinEl = null;
  }

  function attachStatusBarToStage() {
    var bar = document.getElementById('status-icon-bar');
    var cc = document.getElementById('col-center');
    if (!bar || !cc) return;
    if (!buffWinEl || buffWinEl.parentNode !== cc) {
      buffWinEl = document.getElementById('l1-buff-bar-win');
      if (!buffWinEl) {
        buffWinEl = document.createElement('div');
        buffWinEl.id = 'l1-buff-bar-win';
        buffWinEl.setAttribute('aria-label', '角色增益狀態列');
        buffWinEl.setAttribute('title', '左鍵拖曳移動位置・右鍵開啟選單（直排／橫排／歸位／隱藏）');
      }
      cc.appendChild(buffWinEl);
      makeDraggableHud(buffWinEl, buffWinEl, 'buffs', scheduleTownCoverLayout);
      if (!buffWinEl.__l1CtxBound) {
        buffWinEl.__l1CtxBound = true;
        buffWinEl.addEventListener('contextmenu', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          showBuffContextMenu(ev.clientX, ev.clientY);
        });
      }
    }
    if (bar.parentNode !== buffWinEl) {
      try { buffWinEl.appendChild(bar); } catch (e) {}
    }
    var prefsNow = getHudPrefs();
    buffWinEl.classList.toggle('is-vertical', !!(prefsNow.buffs && prefsNow.buffs.vertical));
    applyBuffSizeFromPrefs();
    applyHudPosFromPrefs(buffWinEl, 'buffs');
    if (!buffBarObserver && typeof MutationObserver !== 'undefined') {
      buffBarObserver = new MutationObserver(syncBuffBarVisibility);
      buffBarObserver.observe(bar, { childList: true });
    }
    syncBuffBarVisibility();
  }

  function collectTownNpcPoints(mapEl) {
    var fallback = { bounds: { xMin: 14.5, xMax: 90, yTop: 27, yBot: 91.5 }, points: [] };
    if (!mapEl || !mapEl.querySelectorAll) return fallback;
    var nodes = mapEl.querySelectorAll('.town-npc, .wandering-player');
    var xMin = Infinity, xMax = -Infinity, yTop = Infinity, yBot = -Infinity;
    var points = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || !el.style) continue;
      if (typeof getComputedStyle === 'function') {
        try {
          if (getComputedStyle(el).display === 'none') continue;
        } catch (eCs) {}
      }
      var lStr = String(el.style.left || '').trim();
      var tStr = String(el.style.top || '').trim();
      if (lStr.slice(-1) !== '%' || tStr.slice(-1) !== '%') continue;
      var lx = parseFloat(lStr);
      var ty = parseFloat(tStr);
      if (!Number.isFinite(lx) || !Number.isFinite(ty) || lx === 0 || ty === 0) continue;
      if (lx < xMin) xMin = lx;
      if (lx > xMax) xMax = lx;
      if (ty < yTop) yTop = ty;
      if (ty > yBot) yBot = ty;
      var halfW = 48;
      var headH = 90;
      if (typeof el.getBoundingClientRect === 'function') {
        try {
          var nr = el.getBoundingClientRect();
          var lbl = el.querySelector ? el.querySelector('.tn-label') : null;
          var lr = (lbl && typeof lbl.getBoundingClientRect === 'function') ? lbl.getBoundingClientRect() : null;
          var wMax = Math.max(nr ? nr.width : 0, lr ? lr.width : 0);
          if (wMax > 0) halfW = Math.max(40, Math.ceil(wMax / 2) + 4);
          if (nr && nr.bottom > 0 && lr && lr.top > 0 && nr.bottom >= lr.top) {
            headH = Math.max(82, Math.ceil(nr.bottom - lr.top) + 4);
          } else if (nr && nr.height > 0) {
            headH = Math.max(82, Math.ceil(nr.height + 32));
          }
        } catch (eBr) {}
      }
      points.push({ lx: lx, ty: ty, halfW: halfW, headH: headH });
    }
    if (!points.length) return fallback;
    return { bounds: { xMin: xMin, xMax: xMax, yTop: yTop, yBot: yBot }, points: points };
  }

  function collectTownNpcBounds(mapEl) {
    return collectTownNpcPoints(mapEl).bounds;
  }

  function collectStageObstacleRects(tv) {
    if (!tv || typeof tv.getBoundingClientRect !== 'function') return [];
    var tvRect = tv.getBoundingClientRect();
    if (!(tvRect && tvRect.width > 0 && tvRect.height > 0)) return [];
    var W = tvRect.width;
    var H = tvRect.height;
    var pad = 6;
    var sels = ['#l1-win-community', '#l1-buff-bar-win', '#map-view-panel > .panel-header'];
    var rects = [];
    for (var i = 0; i < sels.length; i++) {
      var el = document.querySelector(sels[i]);
      if (!el || typeof el.getBoundingClientRect !== 'function') continue;
      if (el.classList && (el.classList.contains('hidden') || el.classList.contains('is-empty') || el.classList.contains('is-user-hidden'))) continue;
      if (typeof getComputedStyle === 'function') {
        try {
          var cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
        } catch (eCs) {}
      }
      var r = el.getBoundingClientRect();
      if (!(r && r.width > 0 && r.height > 0)) continue;
      var obs = {
        left: r.left - tvRect.left - pad,
        top: r.top - tvRect.top - pad,
        right: r.right - tvRect.left + pad,
        bottom: r.bottom - tvRect.top + pad,
      };
      if (obs.right <= 0 || obs.left >= W || obs.bottom <= 0 || obs.top >= H) continue;
      rects.push(obs);
    }
    return rects;
  }

  function clearTownCoverLayout() {
    lastTownCoverKey = '';
    var tv = document.getElementById('town-view');
    if (!tv) return;
    tv.removeAttribute('data-l1-cover');
    tv.removeAttribute('data-band-x');
    tv.removeAttribute('data-band-y');
    if (tv.style && typeof tv.style.removeProperty === 'function') {
      tv.style.removeProperty('--town-map-w');
      tv.style.removeProperty('--town-map-h');
      tv.style.removeProperty('--town-map-x');
      tv.style.removeProperty('--town-map-y');
    }
  }

  function syncTownCoverLayout() {
    var panel = document.getElementById('map-view-panel');
    var tv = document.getElementById('town-view');
    var mapEl = document.getElementById('town-npc-map');
    var active = !!(window.L1_WIN_MGR && window.L1_WIN_MGR.isDesktopActive());
    if (!active || dockMode === 'rpg' || !panel || !panel.classList.contains('has-l1-ambient-town') || !tv || tv.classList.contains('hidden') || !mapEl) {
      clearTownCoverLayout();
      return;
    }
    var W = tv.clientWidth || panel.clientWidth || (window.innerWidth || 1280);
    var H = tv.clientHeight || panel.clientHeight || Math.max(300, (window.innerHeight || 800) - 242);
    if (!(W > 0 && H > 0)) return;
    var npcData = collectTownNpcPoints(mapEl);
    var obstacles = collectStageObstacleRects(tv);
    var layout = chooseTownLayoutAvoiding({
      stageW: W,
      stageH: H,
      aspect: 16 / 9,
      nativeW: Math.max(W, 1600, Math.ceil(H * 16 / 9)),
      bounds: npcData.bounds,
      points: npcData.points,
      obstacles: obstacles,
    });
    // 避讓面板或極端長寬比迫使鏡頭縮小時，底圖和腳點以同一座標系補足短邊。
    if (layout.mapW < W) {
      layout.mapW = W;
      layout.x = 0;
      layout.bandX = false;
    }
    if (layout.mapH < H) {
      layout.mapH = H;
      layout.y = 0;
      layout.bandY = false;
    }
    var coverKey = [layout.mapW, layout.mapH, layout.x, layout.y, layout.bandX ? 1 : 0, layout.bandY ? 1 : 0].join('|');
    if (coverKey === lastTownCoverKey) return;
    lastTownCoverKey = coverKey;
    tv.style.setProperty('--town-map-w', layout.mapW + 'px');
    tv.style.setProperty('--town-map-h', layout.mapH + 'px');
    tv.style.setProperty('--town-map-x', layout.x + 'px');
    tv.style.setProperty('--town-map-y', layout.y + 'px');
    tv.setAttribute('data-l1-cover', '1');
    tv.setAttribute('data-band-x', layout.bandX ? '1' : '0');
    tv.setAttribute('data-band-y', layout.bandY ? '1' : '0');
  }

  function scheduleTownCoverLayout() {
    if (townCoverRaf) return;
    var raf = (typeof window !== 'undefined' && window.requestAnimationFrame)
      ? window.requestAnimationFrame
      : function (fn) { return setTimeout(fn, 0); };
    townCoverRaf = raf(function () {
      townCoverRaf = 0;
      syncTownCoverLayout();
    });
  }

  function syncStageAmbientBackdrop() {
    var panel = document.getElementById('map-view-panel');
    if (!panel || !ambientEl) return;
    var active = !!(window.L1_WIN_MGR && window.L1_WIN_MGR.isDesktopActive());
    if (!active || dockMode === 'rpg') {
      ambientEl.removeAttribute('data-ambient-mode');
      ambientEl.removeAttribute('data-ambient-hd');
      panel.classList.remove('has-l1-ambient-field');
      panel.classList.remove('has-l1-ambient-town');
      lastAmbientKey = '';
      clearTownCoverLayout();
      return;
    }

    var imgLayer = ambientEl.querySelector('.l1-ambient-img');
    var bv = document.getElementById('battle-view');
    var tv = document.getElementById('town-view');
    var mapEl = document.getElementById('town-npc-map');
    var bvVisible = !!(bv && !bv.classList.contains('hidden'));
    var tvVisible = !!(tv && !tv.classList.contains('hidden'));

    if (bvVisible && bv.style && bv.style.backgroundImage) {
      var fUrl = extractBgUrl(bv.style.backgroundImage);
      var isHdField = !!(bv.hasAttribute('data-l1-field') || fUrl.indexOf('rpg/arenas/field_') >= 0);
      var fKey = 'field|' + fUrl + '|' + (isHdField ? '1' : '0');
      if (fKey !== lastAmbientKey) {
        lastAmbientKey = fKey;
        if (imgLayer) {
          imgLayer.style.backgroundImage = fUrl ? ('url("' + fUrl.replace(/"/g, '\\"') + '")') : '';
        }
      }
      ambientEl.setAttribute('data-ambient-mode', 'field');
      ambientEl.setAttribute('data-ambient-hd', isHdField ? '1' : '0');
      panel.classList.add('has-l1-ambient-field');
      panel.classList.remove('has-l1-ambient-town');
      clearTownCoverLayout();
      return;
    }

    if (tvVisible && mapEl && mapEl.style && mapEl.style.backgroundImage) {
      var tUrl = extractBgUrl(mapEl.style.backgroundImage);
      var tKey = 'town|' + tUrl;
      var enteredTown = lastAmbientKey.indexOf('town|') !== 0;
      var changedTown = tKey !== lastAmbientKey;
      if (changedTown) {
        lastAmbientKey = tKey;
        if (imgLayer) {
          imgLayer.style.backgroundImage = tUrl ? ('url("' + tUrl.replace(/"/g, '\\"') + '")') : '';
        }
      }
      if (ambientEl.getAttribute('data-ambient-mode') !== 'town') ambientEl.setAttribute('data-ambient-mode', 'town');
      if (ambientEl.getAttribute('data-ambient-hd') !== '1') ambientEl.setAttribute('data-ambient-hd', '1');
      if (!panel.classList.contains('has-l1-ambient-town')) panel.classList.add('has-l1-ambient-town');
      if (panel.classList.contains('has-l1-ambient-field')) panel.classList.remove('has-l1-ambient-field');
      if (enteredTown || changedTown) {
        syncTownCoverLayout();
        if (townCoverTimer) { clearTimeout(townCoverTimer); townCoverTimer = null; }
        townCoverTimer = setTimeout(function () {
          townCoverTimer = null;
          syncTownCoverLayout();
        }, 300);
      }
      if (enteredTown) {
        try { if (typeof renderStatusIconBar === 'function') renderStatusIconBar(); } catch (eSb) {}
      }
      return;
    }

    ambientEl.removeAttribute('data-ambient-mode');
    ambientEl.removeAttribute('data-ambient-hd');
    panel.classList.remove('has-l1-ambient-field');
    panel.classList.remove('has-l1-ambient-town');
    lastAmbientKey = '';
    clearTownCoverLayout();
  }

  function attachStageAmbient() {
    var panel = document.getElementById('map-view-panel');
    if (!panel) return;
    if (!ambientEl || ambientEl.parentNode !== panel) {
      ambientEl = document.getElementById('l1-stage-ambient');
      if (!ambientEl) {
        ambientEl = document.createElement('div');
        ambientEl.id = 'l1-stage-ambient';
        ambientEl.setAttribute('aria-hidden', 'true');
        ambientEl.innerHTML = '<div class="l1-ambient-img"></div><div class="l1-ambient-vignette"></div>';
      }
      panel.insertBefore(ambientEl, panel.firstChild);
    }
    var bv = document.getElementById('battle-view');
    var tv = document.getElementById('town-view');
    var mapEl = document.getElementById('town-npc-map');
    if (!ambientObserver && typeof MutationObserver !== 'undefined') {
      ambientObserver = new MutationObserver(function () {
        syncStageAmbientBackdrop();
      });
      if (bv) ambientObserver.observe(bv, { attributes: true, attributeFilter: ['style', 'class', 'data-l1-field'] });
      if (tv) ambientObserver.observe(tv, { attributes: true, attributeFilter: ['class'] });
      if (mapEl) ambientObserver.observe(mapEl, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    if (!townCoverObserver && typeof MutationObserver !== 'undefined' && mapEl) {
      townCoverObserver = new MutationObserver(function () {
        scheduleTownCoverLayout();
      });
      townCoverObserver.observe(mapEl, { childList: true });
    }
    syncStageAmbientBackdrop();
  }

  function detachStageAmbient() {
    var panel = document.getElementById('map-view-panel');
    if (panel) {
      panel.classList.remove('has-l1-ambient-field');
      panel.classList.remove('has-l1-ambient-town');
    }
    if (ambientObserver) {
      try { ambientObserver.disconnect(); } catch (eAo) {}
      ambientObserver = null;
    }
    if (townCoverObserver) {
      try { townCoverObserver.disconnect(); } catch (eTo) {}
      townCoverObserver = null;
    }
    if (townCoverRaf) {
      try { if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(townCoverRaf); } catch (eRf) {}
      townCoverRaf = 0;
    }
    if (townCoverTimer) {
      clearTimeout(townCoverTimer);
      townCoverTimer = null;
    }
    clearTownCoverLayout();
    if (ambientEl && ambientEl.parentNode) {
      try { ambientEl.parentNode.removeChild(ambientEl); } catch (e) {}
    }
    ambientEl = null;
    lastAmbientKey = '';
  }

  function resetHudPositions() {
    hudPrefs = defaultHudPrefs();
    saveHudPrefs(hudPrefs);
    hideBuffContextMenu();
    if (buffWinEl) {
      buffWinEl.style.left = '';
      buffWinEl.style.top = '';
      buffWinEl.style.right = '';
      buffWinEl.classList.toggle('is-vertical', !!(hudPrefs.buffs && hudPrefs.buffs.vertical));
      buffWinEl.classList.remove('is-user-hidden');
      applyBuffSizeFromPrefs();
      syncBuffBarVisibility();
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
    var availH = Math.max(450, (window.innerHeight || 800) - 242 - 46);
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
    isDualChat = false;
    var shell = document.getElementById('l1-chat-shell');
    if (shell) shell.removeAttribute('data-single-synced');
    detachRpgLogFromDock();
    detachStageAmbient();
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

  function syncSideChatTabUi() {
    var shell = document.getElementById('l1-chat-shell');
    if (shell) shell.setAttribute('data-side-tab', curSideChatTab);
    var pins = document.getElementById('sys-log-pins');
    if (pins) pins.style.display = (isDualChat ? curSideChatTab === 'world' : curChatTab === 'world') ? '' : 'none';
    if (dockEl) {
      var sBtns = dockEl.querySelectorAll('[data-sidetab]');
      for (var i = 0; i < sBtns.length; i++) {
        sBtns[i].classList.toggle('is-on', sBtns[i].getAttribute('data-sidetab') === curSideChatTab);
      }
    }
  }

  function switchSideChatTab(tab) {
    curSideChatTab = (tab === 'world') ? 'world' : 'sys';
    sideChatPaused = false;
    sideChatScrolledUp = false;
    sideChatLockedTop = null;
    syncSideChatTabUi();
    var actS = getActiveSideLogElement();
    if (actS) actS.scrollTop = actS.scrollHeight;
    syncChatPauseUi();
  }

  function syncChatLayoutMode() {
    var shell = document.getElementById('l1-chat-shell');
    var vp = document.getElementById('l1-chat-viewport');
    var sideVp = document.getElementById('l1-chat-side-viewport');
    if (!shell || !vp || !sideVp) return;
    var wantDual = !!(
      dockMode === 'idle'
      && window.L1_WIN_MGR
      && window.L1_WIN_MGR.isDesktopActive()
      && (window.innerWidth || 1280) >= 1180
    );
    var changed = (wantDual !== isDualChat);
    isDualChat = wantDual;
    shell.classList.toggle('is-dual-chat', wantDual);

    if (wantDual) {
      // 手機預設開系統日誌，切回雙欄時左側必須恢復戰鬥篩選。
      var pills = document.getElementById('combat-filter-pills');
      if (pills) pills.classList.remove('hidden');
      var cLog = document.getElementById('combat-log');
      var sLog = document.getElementById('sys-log');
      var wLog = document.getElementById('world-log');
      var pins = document.getElementById('sys-log-pins');
      if (cLog && cLog.parentNode !== vp) vp.appendChild(cLog);
      if (pins && pins.parentNode !== sideVp) sideVp.appendChild(pins);
      if (sLog && sLog.parentNode !== sideVp) sideVp.appendChild(sLog);
      if (wLog && wLog.parentNode !== sideVp) sideVp.appendChild(wLog);
      if (cLog) cLog.classList.remove('hidden');
      if (sLog) sLog.classList.remove('hidden');
      if (wLog) wLog.classList.remove('hidden');
      var wi = document.getElementById('world-input');
      var ws = document.getElementById('world-send');
      var rTarget = document.getElementById('l1-rpg-target-hint');
      var flt = document.getElementById('l1-chat-filters');
      if (wi) wi.classList.remove('hidden');
      if (ws) ws.classList.remove('hidden');
      if (rTarget) rTarget.classList.add('hidden');
      if (flt) flt.style.visibility = 'visible';
      syncSideChatTabUi();
      if (changed) {
        jumpChatToBottom();
        jumpSideChatToBottom();
      }
    } else if (changed || !shell.hasAttribute('data-single-synced')) {
      shell.setAttribute('data-single-synced', '1');
      var sPins = document.getElementById('sys-log-pins');
      var sLogSingle = document.getElementById('sys-log');
      var wLogSingle = document.getElementById('world-log');
      if (sPins && sPins.parentNode !== vp) vp.appendChild(sPins);
      if (sLogSingle && sLogSingle.parentNode !== vp) vp.appendChild(sLogSingle);
      if (wLogSingle && wLogSingle.parentNode !== vp) vp.appendChild(wLogSingle);
      switchDockChatTab(curChatTab);
    }
  }

  function switchDockChatTab(tab) {
    if (tab === 'rpg' && dockMode !== 'rpg') tab = 'combat';
    curChatTab = tab;
    if (isDualChat) {
      if (tab === 'sys' || tab === 'world') switchSideChatTab(tab);
      return;
    }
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
    chatPaused = false;
    chatUserScrolledUp = false;
    chatLockedTop = null;
    var activeLog = tab === 'rpg' ? rLog : (tab === 'combat' ? cLog : (tab === 'sys' ? sLog : wLog));
    if (activeLog) activeLog.scrollTop = activeLog.scrollHeight;
    syncChatPauseUi();
  }

  function scrollActiveChat(delta) {
    var el = getActiveLogElement();
    if (!el) return;
    el.scrollTop += delta;
    var distBottom = el.scrollHeight - (el.scrollTop + el.clientHeight);
    chatUserScrolledUp = distBottom > 28;
    if (isChatAutoScrollLocked()) chatLockedTop = el.scrollTop;
    else if (!chatPaused) chatLockedTop = null;
    syncChatPauseUi();
  }

  function clickDom(ids) {
    for (var i = 0; i < ids.length; i++) {
      var n = document.getElementById(ids[i]);
      if (n && typeof n.click === 'function') { n.click(); return true; }
    }
    return false;
  }

  function executeQuickAction(action, payload) {
    try {
      if (action && action.indexOf('manual:') === 0) {
        var skId = action.slice(7);
        if (typeof window.manualCast === 'function') window.manualCast(skId);
        return;
      }
      if (action && action.indexOf('item:') === 0) {
        var lp = getLivePlayer();
        var setPotSel = document.getElementById('set-pot');
        var setPotId = (setPotSel && setPotSel.value) ? setPotSel.value : 'potion_heal';
        var realId = resolveDynamicItemId(action.slice(5), lp, setPotId);
        if (lp && Array.isArray(lp.inv) && typeof window.useItem === 'function') {
          var found = null;
          for (var ii = 0; ii < lp.inv.length; ii++) {
            if (lp.inv[ii] && lp.inv[ii].id === realId) { found = lp.inv[ii]; break; }
          }
          if (found) {
            window.useItem(found.uid, false);
            return;
          }
        }
        var meta = ITEM_ICON_META[realId];
        if (typeof window.logSys === 'function') {
          window.logSys('背包中沒有【' + ((meta && meta.label) || realId) + '】。');
        }
        return;
      }
      if (action === 'quickBuffAll') {
        if (typeof window.autoActions === 'function') {
          window.autoActions();
          if (typeof window.updateUI === 'function') window.updateUI();
        }
        return;
      }
      if (action === 'openBossHall' && window.MOD_RPG && typeof window.MOD_RPG.open === 'function') {
        var reqMode = payload && payload.hallMode ? String(payload.hallMode) : '';
        var reqBoss = payload && payload.bossId ? String(payload.bossId) : '';
        var skipBoard = !!(payload && payload.skipBoard);
        var liveP = getLivePlayer();
        var canUseBoard = !skipBoard
          && dockMode === 'idle'
          && !!(liveP && liveP.cls)
          && (!reqMode || reqMode === 'single')
          && !!(window.MOD_BOSS_HALL && window.MOD_BOSS_HALL.BOSS_CATALOG);
        if (canUseBoard) {
          openIdleBossNoticeBoard({ bossId: reqBoss });
          return;
        }
        var openOpts = { autoOpenBossHall: true };
        if (reqBoss) openOpts.selectedBossId = reqBoss;
        if (reqMode) openOpts.initialHallMode = reqMode;
        window.MOD_RPG.open(openOpts);
        return;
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
    var lp = getLivePlayer();
    var setPotSel = typeof document !== 'undefined' ? document.getElementById('set-pot') : null;
    var setPotId = (setPotSel && setPotSel.value) ? setPotSel.value : 'potion_heal';
    var merged = base;
    if (page === 1) {
      var manual = getLearnedManualSkillSlots();
      if (manual.length) merged = mergeIdleHotbarSlots(base, manual);
    }
    return merged.map(function (s) {
      return resolveQuickSlotView(s, lp, setPotId);
    });
  }

  var IDLE_TAB_IDS = ['eff', 'loot', 'boss'];
  var IDLE_TAB_META = {
    1: { id: 'eff', label: '效率', tip: '掛機效率、背包容量與主力藥水監控' },
    2: { id: 'loot', label: '戰利', tip: '本次掛機累計收益與近期掉落清單' },
    3: { id: 'boss', label: '殿堂', tip: '10 大 BOSS 冷卻狀態與一鍵進王房' },
  };
  var RPG_TAB_META = {
    1: { label: 'F1', tip: '快捷列 F1（主力戰鬥）' },
    2: { label: 'F2', tip: '快捷列 F2（補給與強攻）' },
    3: { label: 'F3', tip: '快捷列 F3（隊伍號令與變身）' },
  };

  function syncRightTabsUi() {
    if (!dockEl) return;
    var activeTabNum = dockMode === 'rpg' ? curFtab : (IDLE_TAB_IDS.indexOf(curIdleTab) + 1 || 1);
    var ftabs = dockEl.querySelectorAll('.l1-ftab');
    for (var fi = 0; fi < ftabs.length; fi++) {
      var n = Number(ftabs[fi].getAttribute('data-ftab')) || 1;
      var meta = dockMode === 'rpg' ? RPG_TAB_META[n] : IDLE_TAB_META[n];
      if (meta) {
        if (ftabs[fi].textContent !== meta.label) ftabs[fi].textContent = meta.label;
        ftabs[fi].setAttribute('data-tip', meta.tip);
      }
      ftabs[fi].classList.toggle('is-on', n === activeTabNum);
    }
  }

  function sampleIdleRates(p, expReq) {
    if (!p || !p.cls) {
      idleRateSamples = [];
      lastRateRoleKey = '';
      return null;
    }
    // 離線結算會一次補進大量收益；結算中不取樣，結算過就從頭取樣
    var afk = typeof window !== 'undefined' ? window.__afk : null;
    if (afk && typeof afk.busy === 'function' && afk.busy()) {
      idleRateSamples = [];
      return null;
    }
    var rKey = String(p.cls) + '|' + String(p.name || '') + '|' + (afk && afk.settledSec || 0);
    var now = Date.now();
    var lv = safeFloor(p.lv, 1);
    var exp = safeFloor(p.exp, 0);
    var gold = safeFloor(p.gold, 0);
    var ticks = typeof state !== 'undefined' ? state.ticks : null;
    var audit = typeof _audit !== 'undefined' ? _audit : null;
    var kills = safeFloor(audit?.kills ?? p.kills, 0);
    var last = idleRateSamples.length ? idleRateSamples[idleRateSamples.length - 1] : null;
    if (rKey !== lastRateRoleKey || (last && (lv < last.lv || ticks < last.ticks || kills < last.kills || last.auditStart !== audit?.start))) {
      idleRateSamples = [];
      lastRateRoleKey = rKey;
      last = null;
    }
    if (!last || (now - last.ts) >= 1500) {
      var cumExp = last ? last.cumExp : 0;
      if (last) {
        if (lv === last.lv) cumExp += Math.max(0, exp - last.exp);
        else if (lv > last.lv) cumExp += Math.max(0, (last.req > 0 ? last.req - last.exp : 0) + exp);
      }
      idleRateSamples.push({ ts: now, lv: lv, exp: exp, req: expReq, cumExp: cumExp, gold: gold, kills: kills, ticks: ticks, auditStart: audit?.start });
      while (idleRateSamples.length > 45 || (idleRateSamples.length > 2 && (now - idleRateSamples[0].ts) > 65000)) {
        idleRateSamples.shift();
      }
    }
    if (idleRateSamples.length < 2) return null;
    var first = idleRateSamples[0];
    var newest = idleRateSamples[idleRateSamples.length - 1];
    var spanSec = (newest.ts - first.ts) / 1000;
    if (spanSec < 3) return null;
    var dExp = Math.max(0, newest.cumExp - first.cumExp);
    var dGold = newest.gold - first.gold;
    var dKills = Math.max(0, newest.kills - first.kills);
    return {
      expPerHour: Math.round((dExp / spanSec) * 3600),
      goldPerHour: Math.round((dGold / spanSec) * 3600),
      killsPerMin: (dKills / spanSec) * 60,
      tickKillsPerMin: audit && newest.ticks > first.ticks
        ? dKills * 600 / (newest.ticks - first.ticks) : null,
    };
  }

  function extractRecentSysDrops() {
    var out = [];
    var seen = {};
    var sLog = document.getElementById('sys-log');
    if (!sLog || !sLog.children) return out;
    var ch = sLog.children;
    for (var i = ch.length - 1; i >= 0 && out.length < 6; i--) {
      var txt = (ch[i].textContent || '').trim();
      if (!txt || (txt.indexOf('獲得') < 0 && txt.indexOf('掉落') < 0)) continue;
      var m = /【([^】]{2,22})】/.exec(txt);
      if (!m || !m[1] || seen[m[1]]) continue;
      seen[m[1]] = true;
      var isRare = /祝|傳說|史詩|英雄|稀有|頭目|秘笈|魔法書/.test(txt);
      out.push({ name: m[1], cnt: 1, rare: isRare });
    }
    return out;
  }

  function buildLiveBossCooldowns(precomputedSummary) {
    if (precomputedSummary && Array.isArray(precomputedSummary.bosses) && precomputedSummary.bosses.length) {
      return precomputedSummary.bosses.map(function (b) {
        return {
          id: b.id,
          name: b.name,
          cdLeftSec: b.cdLeftSec,
          intelCount: b.intelCount || 0,
          statusText: b.statusText
        };
      });
    }
    var shell = (typeof window !== 'undefined' && window.MOD_SHELL_INTEGRATE) ? window.MOD_SHELL_INTEGRATE : null;
    if (shell && typeof shell.computeBossHallBridgeSummary === 'function') {
      try {
        var sum = shell.computeBossHallBridgeSummary();
        if (sum && Array.isArray(sum.bosses) && sum.bosses.length) {
          return sum.bosses.map(function (b) {
            return {
              id: b.id,
              name: b.name,
              cdLeftSec: b.cdLeftSec,
              intelCount: b.intelCount || 0,
              statusText: b.statusText
            };
          });
        }
      } catch (eSm) {}
    }
    var api = (typeof window !== 'undefined' && window.MOD_BOSS_HALL) ? window.MOD_BOSS_HALL : null;
    var order = (api && Array.isArray(api.BOSS_ORDER)) ? api.BOSS_ORDER : ['blackelder', 'baphomet', 'dk', 'elder', 'kurt', 'giltas', 'antaras', 'fafurion', 'lindvior', 'valakas'];
    var catalog = (api && api.BOSS_CATALOG) ? api.BOSS_CATALOG : null;
    var fallbackNames = { blackelder: '黑長者', baphomet: '巴風特', dk: '死騎王', elder: '長老', kurt: '克特', giltas: '吉爾塔斯', antaras: '安塔瑞斯', fafurion: '法利昂', lindvior: '林德拜爾', valakas: '巴拉卡斯' };
    var p = getLivePlayer();
    var slot = (typeof currentSlot !== 'undefined' && currentSlot != null) ? ('s' + currentSlot) : 's0';
    var scKey = (p && p.cls) ? (slot + '_' + (p.name || p.cls || 'hero')) : '';
    var ledger = bossHallLedgerCache;
    try {
      if (!ledger && api && typeof api.createBossHallLedger === 'function') {
        ledger = api.createBossHallLedger(undefined, scKey);
        bossHallLedgerCache = ledger;
      } else if (ledger && typeof ledger.setScopeKey === 'function') {
        ledger.setScopeKey(scKey);
      }
    } catch (eL) {}
    var rawSt = null;
    try {
      if (ledger && typeof ledger.peekState === 'function') rawSt = ledger.peekState();
    } catch (ePk) {}
    var bossesSt = (rawSt && rawSt.bosses) ? rawSt.bosses : {};
    var nowMs = Date.now();
    var out = [];
    for (var i = 0; i < order.length; i++) {
      var bid = order[i];
      var spec = (catalog && catalog[bid]) ? catalog[bid] : null;
      var nm = (spec && spec.name) ? spec.name : (fallbackNames[bid] || bid);
      var cdSec = (spec && Number(spec.cooldownSec)) ? Number(spec.cooldownSec) : 600;
      var lastAt = Number((bossesSt[bid] && bossesSt[bid].lastFormalClearAt) || 0);
      var cd = lastAt > 0 ? Math.max(0, Math.ceil((lastAt + cdSec * 1000 - nowMs) / 1000)) : 0;
      out.push({ id: bid, name: nm, cdLeftSec: cd });
    }
    return out;
  }

  function renderIdleDashboard(force) {
    var dash = document.getElementById('l1-idle-dash');
    if (!dash || dockMode !== 'idle') return;
    syncRightTabsUi();

    var now = Date.now();
    if (!force && (now - lastIdleDashAt) < 480) return;
    lastIdleDashAt = now;

    var p = getLivePlayer();
    if (!p || !p.cls) {
      if (force || lastIdleDashSig !== 'empty') {
        lastIdleDashSig = 'empty';
        dash.innerHTML = '<div class="l1-dash-empty" data-open-win="settings">請先登入或建立角色以檢視掛機戰情</div>';
      }
      return;
    }

    var expReq = getLiveExpReq(p.lv);
    var rateFb = sampleIdleRates(p, expReq);
    var a15 = null;
    var aSes = null;
    try {
      if ((curIdleTab === 'eff' || curIdleTab === 'loot') && typeof window !== 'undefined' && window.MOD_ANALYTICS && typeof window.MOD_ANALYTICS.summarize === 'function') {
        if (curIdleTab === 'eff') a15 = window.MOD_ANALYTICS.summarize({ windowKey: '15m', sourceMode: 'idle' });
        aSes = window.MOD_ANALYTICS.summarize({ windowKey: 'session', sourceMode: 'field' });
      }
    } catch (eAn) {}

    var bagEval = lastBagEvalVal;
    if (curIdleTab === 'eff') {
      try {
        var invArr = p.inv || [];
        var bagKey = (p.cls || '') + '|' + invArr.length + '|' + (p.gold || 0);
        if (force || bagKey !== lastBagEvalKey || (now - lastBagEvalAt) >= 2000 || !lastBagEvalVal) {
          if (typeof window !== 'undefined' && window.MOD_BAG_CORE && typeof window.MOD_BAG_CORE.evaluateDisposition === 'function') {
            var bagDeps = {
              itemsDb: (typeof DB !== 'undefined' && DB && DB.items) ? DB.items : {},
              checkCanEquip: typeof checkCanEquip === 'function' ? checkCanEquip : null,
              getSellPrice: typeof getSellPrice === 'function' ? function (item) { return getSellPrice(item); } : null,
              isCollected: typeof isEquipObtained === 'function' ? isEquipObtained : null
            };
            bagEval = window.MOD_BAG_CORE.evaluateDisposition(invArr, p.eq || {}, {}, bagDeps);
            lastBagEvalVal = bagEval;
            lastBagEvalKey = bagKey;
            lastBagEvalAt = now;
          }
        }
      } catch (eBg) {}
    }

    var setPotSel = document.getElementById('set-pot');
    var setPotThr = document.getElementById('set-hp-pot');
    var potId = (setPotSel && setPotSel.value) ? setPotSel.value : 'potion_heal';
    var potCnt = countItemInInv(p, potId);
    if (potCnt <= 0) {
      var orderPots = ['potion_ult', 'potion_strong', 'potion_heal'];
      for (var pi = 0; pi < orderPots.length; pi++) {
        var cntAlt = countItemInInv(p, orderPots[pi]);
        if (cntAlt > 0) { potId = orderPots[pi]; potCnt = cntAlt; break; }
      }
    }
    var potMeta = ITEM_ICON_META[potId] || { label: '治癒藥水' };
    var thrVal = setPotThr ? parseInt(setPotThr.value, 10) : NaN;
    var autoPct = (Number.isFinite(thrVal) && thrVal > 0) ? thrVal : 70;

    var eqWpn = (p.eq && p.eq.wpn) ? p.eq.wpn : null;
    var wpnDef = (eqWpn && typeof DB !== 'undefined' && DB.items) ? DB.items[eqWpn.id] : null;
    var isRanged = !!(wpnDef && (wpnDef.ranged || wpnDef.isBow));
    var arrowCnt = 0;
    if (isRanged && p.eq && p.eq.arrow) {
      arrowCnt = safeFloor(p.eq.arrow.cnt != null ? p.eq.arrow.cnt : countItemInInv(p, p.eq.arrow.id), 0);
    }

    var shell = (curIdleTab === 'boss' && typeof window !== 'undefined' && window.MOD_SHELL_INTEGRATE) ? window.MOD_SHELL_INTEGRATE : null;
    var shellOn = !!(shell && (!shell.isEnabled || shell.isEnabled()));
    var hallBridge = (shell && typeof shell.computeBossHallBridgeSummary === 'function') ? shell.computeBossHallBridgeSummary() : null;

    var snap = formatIdleDashboardSnapshot({
      player: p,
      expReq: expReq,
      analytics15m: a15,
      analyticsSession: aSes,
      rateFallback: rateFb,
      bagEval: bagEval,
      potId: potId,
      potName: potMeta.label,
      potCount: potCnt,
      autoPotPct: autoPct,
      isRanged: isRanged,
      arrowCount: arrowCnt,
      fallbackDrops: curIdleTab === 'loot' ? extractRecentSysDrops() : [],
      bossList: curIdleTab === 'boss' ? buildLiveBossCooldowns(hallBridge) : [],
      nowMs: now,
    });

    var mercScan = (shellOn && typeof shell.scanAccountMercenarySlots === 'function') ? shell.scanAccountMercenarySlots() : null;
    var sig = curIdleTab + '|' + (shellOn ? '1' : '0') + '|' + (mercScan && mercScan.ok ? (mercScan.activeCount + '/' + mercScan.cap) : '') + '|' + (hallBridge ? (hallBridge.totalIntel + ':' + hallBridge.totalSigils + ':' + hallBridge.readyRushCount) : '') + '|' + JSON.stringify(snap);
    if (!force && sig === lastIdleDashSig) return;
    lastIdleDashSig = sig;

    if (curIdleTab === 'eff') {
      var ef = snap.eff;
      dash.innerHTML =
        '<div class="l1-dash-grid">' +
          '<div class="l1-dash-card" data-open-win="journal" data-open-sub="analytics" data-tip="開啟效率統計與時段明細">' +
            '<div class="l1-dash-lbl">經驗效率</div>' +
            '<div class="l1-dash-val is-gold">' + escHtml(ef.expPerHourText) + '</div>' +
            '<div class="l1-dash-sub">預估升級：' + escHtml(ef.etaText) + '</div>' +
          '</div>' +
          '<div class="l1-dash-card" data-open-win="journal" data-open-sub="analytics" data-tip="開啟打寶收益明細">' +
            '<div class="l1-dash-lbl">金幣淨收</div>' +
            '<div class="l1-dash-val">' + escHtml(ef.goldPerHourText) + '</div>' +
            '<div class="l1-dash-sub">擊殺速率：' + escHtml(ef.killsPerMinText) + '</div>' +
          '</div>' +
          '<div class="l1-dash-card" data-open-win="bag" data-open-sub="clean" data-tip="點擊開啟背包清倉分頁">' +
            '<div class="l1-dash-lbl">背包清倉</div>' +
            '<div class="l1-dash-val">' + ef.bagUsed + ' 件</div>' +
            '<div class="l1-dash-sub' + (ef.bagDisposable > 0 ? ' is-warn' : '') + '">建議處理：' + Number(ef.bagDisposable || 0).toLocaleString() + ' 件</div>' +
          '</div>' +
          '<div class="l1-dash-card" data-open-win="settings" data-tip="點擊調整自動喝水與練功設定">' +
            '<div class="l1-dash-lbl">主力補給</div>' +
            '<div class="l1-dash-val' + (ef.potWarn ? ' is-danger' : '') + '">' + escHtml(ef.potName.slice(0, 4)) + ' ×' + escHtml(ef.potCountText) + '</div>' +
            '<div class="l1-dash-sub">自喝 &lt;' + ef.autoPotPct + '%' + (ef.arrowText ? ('｜' + escHtml(ef.arrowText)) : '') + '</div>' +
          '</div>' +
        '</div>';
      return;
    }

    if (curIdleTab === 'loot') {
      var lt = snap.loot;
      var dropHtml = lt.recentDrops.length
        ? lt.recentDrops.map(function (d) {
            return '<span class="l1-dash-drop is-' + escHtml(d.rarity) + '" title="' + escHtml(d.name) + '">' + escHtml(d.name) + ' <em>' + escHtml(d.qtyText) + '</em></span>';
          }).join('')
        : '<div class="l1-dash-loot-none">尚未錄得掉落道具・持續狩獵後即時彙整</div>';
      dash.innerHTML =
        '<div class="l1-dash-loot-wrap">' +
          '<div class="l1-dash-loot-bar" data-open-win="journal" data-open-sub="analytics" title="點擊開啟完整戰報紀錄">' +
            '<span>擊殺 <strong>' + escHtml(lt.killsText) + '</strong></span>' +
            '<span>金幣 <strong>' + escHtml(lt.goldText) + '</strong></span>' +
            '<span>經驗 <strong>' + escHtml(lt.expText) + '</strong></span>' +
          '</div>' +
          '<div class="l1-dash-drops">' + dropHtml + '</div>' +
        '</div>';
      return;
    }

    var bossHtml = snap.bosses.map(function (b) {
      var bExt = null;
      if (hallBridge && Array.isArray(hallBridge.bosses)) {
        for (var bi2 = 0; bi2 < hallBridge.bosses.length; bi2++) {
          if (hallBridge.bosses[bi2].id === b.id) { bExt = hallBridge.bosses[bi2]; break; }
        }
      }
      var hasIntel = !!(bExt && bExt.intelCount > 0);
      var stTxt = hasIntel ? ('情報×' + bExt.intelCount) : b.statusText;
      var cls = hasIntel ? ' is-intel' : (b.ready ? ' is-ready' : ' is-cd');
      return '<button type="button" class="l1-dash-boss' + cls + '" data-dash-boss="' + escHtml(b.id) + '" data-tip="直接開啟討伐殿堂並鎖定「' + escHtml(b.name) + '」' + (hasIntel ? '（已有王蹤情報可免冷卻）' : '') + '">' +
        '<span class="l1-dash-boss-nm">' + escHtml(b.name) + '</span>' +
        '<span class="l1-dash-boss-st">' + escHtml(stTxt) + '</span>' +
      '</button>';
    }).join('');
    var rushReady = !!(hallBridge && hallBridge.readyRushCount > 0);
    var rushLbl = hallBridge ? (rushReady ? ('連戰(' + hallBridge.readyRushCount + ')') : '連戰冷卻') : '連戰試煉';
    var sigilLbl = hallBridge ? ('英靈·' + hallBridge.totalSigils) : '英靈名冊';
    var mercLbl = (mercScan && mercScan.ok) ? ('傭兵 ' + mercScan.activeCount + '/' + mercScan.cap) : '傭兵快召';
    var mercNeed = !!(mercScan && mercScan.ok && mercScan.openSlots > 0 && mercScan.availableCount > 0);
    dash.innerHTML =
      '<div class="l1-dash-boss-wrap">' +
        '<div class="l1-dash-boss-grid">' + bossHtml + '</div>' +
        '<div class="l1-dash-boss-acts' + (shellOn ? ' is-quad' : '') + '">' +
          '<button type="button" class="l1-dash-mini-act' + (rushReady ? ' is-glow' : '') + '" data-dash-hall="rush" data-tip="一鍵直飛 2D 討伐殿堂連戰試煉">' + escHtml(rushLbl) + '</button>' +
          '<button type="button" class="l1-dash-mini-act" data-dash-hall="chronicle" data-tip="檢視亞丁英靈名冊與焦點大寶進度">' + escHtml(sigilLbl) + '</button>' +
          (shellOn ? ('<button type="button" class="l1-dash-mini-act' + (mercNeed ? ' is-glow' : '') + '" data-open-win="community" data-open-sub="recruit" data-tip="開啟 16 槽分身傭兵快召，一鍵編滿隊伍提高掉寶倍率">' + escHtml(mercLbl) + '</button>') : '') +
          '<button type="button" class="l1-dash-mini-act" data-qact="returnTown" data-tip="立即返回安全區村莊">回村</button>' +
        '</div>' +
      '</div>';
  }

  function renderQuickHotbar(force) {
    syncRightTabsUi();
    if (dockMode === 'idle') {
      renderIdleDashboard(force);
      return;
    }

    var hb = document.getElementById('l1-hotbar');
    if (!hb) return;

    if (dockMode === 'rpg' && rpgAdapter && typeof rpgAdapter.renderHotbar === 'function') {
      rpgAdapter.renderHotbar(hb, curFtab);
      lastHotbarSig = 'rpg:' + curFtab;
      return;
    }

    var slots = buildIdleHotbarSlots(curFtab);
    var sig = 'idle:' + curFtab + ':' + slots.map(function (s) {
      return s.action + '|' + (s.resolvedItemId || '') + '|' + (s.qtyText || '') + '|' + (s.cdSec || 0) + '|' + (s.dimmed ? 1 : 0) + '|' + (s.activeBuff ? 1 : 0);
    }).join(',');
    if (!force && sig === lastHotbarSig) return;
    lastHotbarSig = sig;

    var html = [];
    for (var i = 0; i < slots.length; i++) {
      var s = slots[i];
      var fKey = 'F' + (i + 5);
      html.push(
        '<button type="button" class="l1-quick-btn' + (s.accent ? ' is-accent' : '') + (s.activeBuff ? ' is-active-buff' : '') + (s.dimmed ? ' is-dim' : '') +
        '" data-qact="' + escHtml(s.action) + '" data-tip="' + escHtml(s.tip) + '">' +
        '<span class="l1-quick-key">' + fKey + '</span>' +
        '<div class="l1-quick-ico-box">' +
          '<img class="l1-quick-ico" src="' + escHtml(s.icon || 'assets/icons/weapons/長劍.png') + '" alt="" draggable="false">' +
        '</div>' +
        (s.qtyText ? '<span class="l1-quick-qty">' + escHtml(s.qtyText) + '</span>' : '') +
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
        el.classList.toggle('is-open', !inRpg || def.id !== 'community' ? window.L1_WIN_MGR.isOpen(def.winId) : false);
      } else if (def.id === 'bosshall') {
        el.classList.toggle('is-open', inRpg);
      }
      if (def.id === 'community') {
        el.classList.toggle('is-disabled-in-rpg', inRpg);
        el.setAttribute('aria-disabled', inRpg ? 'true' : 'false');
        el.setAttribute('data-tip', inRpg ? '組隊與傭兵請於返回放置後調整（戰中不更動陣容）' : def.label);
      }
      if (def.id === 'assistant') {
        el.setAttribute('data-assist-lvl', ast.level || 'none');
        el.setAttribute('data-tip', ast.count > 0 ? ('掛機助手（' + ast.count + ' 項提醒）') : '掛機助手');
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

    var liveP = getLivePlayer();
    var fallbackMr = (liveP && liveP.d && liveP.d.mr != null) ? liveP.d.mr : (liveP && liveP.mr != null ? liveP.mr : 0);
    var mrVal = Math.max(0, safeFloor(rs.mr != null ? rs.mr : fallbackMr, 0));
    var potsText = (rs.potsText != null && rs.potsText !== '') ? String(rs.potsText) : String(pots);
    setTextIfChanged('l1-dock-map-name', rs.mapTitle || '討伐殿堂');
    setTextIfChanged('l1-dock-lv', 'LEV: ' + lv);
    setTextIfChanged('l1-dock-exp-txt', expPct.toFixed(4) + '%');
    setTextIfChanged('l1-dock-ac', String(ac));
    setTextIfChanged('l1-dock-pots', potsText);
    setTextIfChanged('l1-dock-mr', String(mrVal));
    syncGoldDisplay(formatCompactGold(gold), formatGold(gold));
    setTextIfChanged('l1-dock-role', rs.roleText || '冒險者');
    setTextIfChanged('l1-txt-hp', 'HP: ' + hp + ' / ' + mhp);
    setTextIfChanged('l1-txt-mp', 'MP: ' + mp + ' / ' + mmp);
    setTextIfChanged('l1-rpg-target-hint', rs.targetText || '目標：無（左鍵移動／Tab 切怪／Space 攻擊／1-0 技能／H 回安全區）');

    var setWidthIfChanged = function (id, w) {
      var el = document.getElementById(id);
      if (el && el.style.width !== w) el.style.width = w;
    };
    var setAttrIfChanged = function (el, attr, val) {
      if (el && el.getAttribute(attr) !== val) el.setAttribute(attr, val);
    };
    setWidthIfChanged('l1-bar-hp', hpPct.toFixed(1) + '%');
    setWidthIfChanged('l1-bar-mp', mpPct.toFixed(1) + '%');
    setWidthIfChanged('l1-bar-exp', expPct.toFixed(2) + '%');

    var zf = document.getElementById('l1-zone-flag');
    setAttrIfChanged(zf, 'data-zone', rs.zone === 'safe' ? 'safe' : 'combat');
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

  function syncCommunityPartyCount() {
    var cntEl = document.getElementById('l1-comm-party-count');
    if (!cntEl) return;
    var p = getLivePlayer();
    var rawPets = [];
    var rawSummons = [];
    var rawGuards = [];
    try { if (typeof petsOutList === 'function') rawPets = (petsOutList() || []).filter(Boolean); } catch (e) {}
    try {
      if (typeof summonV2List === 'function') rawSummons = rawSummons.concat((summonV2List() || []).filter(function (s) { return s && !s._downed && (s.hp || 0) > 0; }));
      if (typeof necroSkeletonList === 'function') rawSummons = rawSummons.concat((necroSkeletonList() || []).filter(function (s) { return s && !s._downed && (s.hp || 0) > 0; }));
    } catch (e2) {}
    try { if (typeof guardV2List === 'function') rawGuards = guardV2List() || []; } catch (e3) {}
    var snap = buildPartyHudSnapshot(p, rawPets, rawSummons, rawGuards);
    var txt = snap.total > 0 ? (snap.total + '員') : '單人';
    if (cntEl.textContent !== txt) cntEl.textContent = txt;
    if (window.L1_WIN_MGR.setPartyCount) window.L1_WIN_MGR.setPartyCount(snap.total);
  }

  var lastDragonPillSyncAt = 0;
  var lastDragonPillMode = '';
  function syncDragonStatusPill(force) {
    var dragonBtn = document.getElementById('l1-dragon-center-btn');
    if (!dragonBtn) return;
    var nowMs = Date.now();
    if (!force && lastDragonPillMode === dockMode && (nowMs - lastDragonPillSyncAt) < 2500) return;
    lastDragonPillMode = dockMode;
    lastDragonPillSyncAt = nowMs;
    var pill = document.getElementById('l1-dragon-status-pill');
    if (dockMode === 'rpg') {
      var rTip = '點擊魔龍頭：切換自動鎖王／強攻（發紅光即啟動）';
      if (dragonBtn.getAttribute('data-tip') !== rTip) dragonBtn.setAttribute('data-tip', rTip);
      if (pill) {
        if (pill.getAttribute('data-kind') !== 'none') pill.setAttribute('data-kind', 'none');
        if (pill.textContent !== '') pill.textContent = '';
      }
      return;
    }
    var shell = (typeof window !== 'undefined' && window.MOD_SHELL_INTEGRATE) ? window.MOD_SHELL_INTEGRATE : null;
    var shellOn = !!(shell && (!shell.isEnabled || shell.isEnabled()));
    var hSum = (shellOn && typeof shell.computeBossHallBridgeSummary === 'function')
      ? shell.computeBossHallBridgeSummary()
      : null;
    var bKind = (hSum && hSum.hasPlayer && (hSum.badge.kind === 'intel' || hSum.badge.kind === 'rush')) ? hSum.badge.kind : 'none';
    var bTxt = bKind === 'none' ? '' : (hSum.badge.shortText || hSum.badge.text || '');
    var dTip = (hSum && hSum.hasPlayer)
      ? ('點擊魔龍頭：開啟 2D 討伐殿堂（情報 ' + hSum.totalIntel + '｜連戰就緒 ' + hSum.readyRushCount + '/' + hSum.totalRushCount + '｜印記 ' + hSum.totalSigils + '）')
      : '點擊魔龍頭：開啟 2D BOSS 討伐殿堂';
    if (dragonBtn.getAttribute('data-tip') !== dTip) dragonBtn.setAttribute('data-tip', dTip);
    if (pill) {
      if (pill.getAttribute('data-kind') !== bKind) pill.setAttribute('data-kind', bKind);
      if (pill.textContent !== bTxt) pill.textContent = bTxt;
    }
  }

  function syncHudValues() {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (typeof document !== 'undefined' && document.getElementById('l1-boss-board-modal')) {
      var lpChk = getLivePlayer();
      var slChk = 0;
      try { if (typeof currentSlot !== 'undefined' && currentSlot != null) slChk = Number(currentSlot) || 0; } catch (eSl) {}
      if (dockMode === 'rpg' || !lpChk || !lpChk.cls || (bossBoardOpenedScope && bossBoardOpenedScope !== ('s' + slChk + '_' + (lpChk.name || lpChk.cls)))) {
        closeIdleBossNoticeBoard();
      }
    }
    syncDragonStatusPill();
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

    var hpW = snap.hpPct.toFixed(1) + '%';
    var mpW = snap.mpPct.toFixed(1) + '%';
    var expW = snap.expPct.toFixed(2) + '%';
    var barHp = document.getElementById('l1-bar-hp');
    if (barHp && barHp.style.width !== hpW) barHp.style.width = hpW;
    var barMp = document.getElementById('l1-bar-mp');
    if (barMp && barMp.style.width !== mpW) barMp.style.width = mpW;
    var barExp = document.getElementById('l1-bar-exp');
    if (barExp && barExp.style.width !== expW) barExp.style.width = expW;

    var zf = document.getElementById('l1-zone-flag');
    if (zf && zf.getAttribute('data-zone') !== snap.zone) zf.setAttribute('data-zone', snap.zone);
    var vb = document.getElementById('l1-vitals-bar');
    if (vb) vb.classList.toggle('is-combat', snap.zone === 'combat');

    renderQuickHotbar(false);
    syncStageAmbientBackdrop();
    syncBuffBarVisibility();
    syncAudioButtons();
    if (window.L1_WIN_MGR && typeof window.L1_WIN_MGR.syncPinnedWindows === 'function') {
      try { window.L1_WIN_MGR.syncPinnedWindows(); } catch (ePin) {}
    }
    syncCommunityPartyCount();
  }

  function setMode(nextMode, adapter) {
    var m = nextMode === 'rpg' ? 'rpg' : 'idle';
    dockMode = m;
    rpgAdapter = m === 'rpg' ? (adapter || null) : null;

    if (dockEl) {
      dockEl.setAttribute('data-mode', dockMode);
      var statCell3 = document.getElementById('l1-dock-stat-cell-3');
      var statMed3 = document.getElementById('l1-dock-stat-med-3');
      if (statCell3) statCell3.setAttribute('data-tip', '魔法防禦 MR');
      if (statMed3) statMed3.className = 'l1-med ' + (dockMode === 'rpg' ? 'm-mr' : 'm-mr');

      syncDragonStatusPill();

      var sbLvBtn = document.getElementById('l1-dock-sandbox-lv');
      if (sbLvBtn && dockMode !== 'rpg') sbLvBtn.classList.add('hidden');
    }

    chatPaused = false;
    chatUserScrolledUp = false;
    chatLockedTop = null;
    sideChatPaused = false;
    sideChatScrolledUp = false;
    sideChatLockedTop = null;
    if (dockMode === 'rpg') {
      curFtab = 1;
      attachRpgLogToDock();
      syncChatLayoutMode();
      switchDockChatTab('rpg');
    } else {
      detachRpgLogFromDock();
      syncChatLayoutMode();
      if (!isDualChat) {
        if (curChatTab === 'rpg') switchDockChatTab('combat');
        else switchDockChatTab(curChatTab);
      }
    }

    syncStageAmbientBackdrop();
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

    var crestHtml = DRAGON_SEGMENTS.map(function (seg) {
      return '<svg class="l1-dragon-seg" data-seg="' + seg.role + '" viewBox="' + seg.viewBox + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<image href="rpg/ui/l1_dragon_bar_hd.png?v=l1hd1" x="0" y="0" width="1536" height="176" preserveAspectRatio="none" />' +
        '</svg>';
    }).join('');

    dockEl.innerHTML = [
      '<div id="l1-dock-left">',
      '  <div id="l1-loc-bar"><strong id="l1-dock-map-name">亞丁大陸</strong></div>',
      '  <div id="l1-status-card">',
      '    <div class="l1-lev-row" data-open-win="stats" data-tip="點擊開啟角色狀態視窗">',
      '      <strong id="l1-dock-lv" style="font-size:13px;color:#f5e5ba;">LEV: 1</strong>',
      '      <span id="l1-dock-exp-txt" style="font-size:12px;color:#eef2f7;">0.00%</span>',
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
      '    <div id="l1-dragon-crest">' + crestHtml + '</div>',
      '    <button type="button" id="l1-dragon-center-btn" data-tip="點擊魔龍頭：開啟 2D BOSS 討伐殿堂" aria-label="魔龍核心操作鈕"><span id="l1-dragon-status-pill" data-kind="none"></span></button>',
      '  </div>',
      '  <div id="l1-chat-shell">',
      '    <div id="l1-chat-head">',
      '      <div class="l1-chat-head-main">',
      '        <div class="l1-chat-tabs">',
      '          <button type="button" class="l1-chat-tab is-on" data-ctab="combat">戰鬥</button>',
      '          <button type="button" class="l1-chat-tab" data-ctab="sys">系統</button>',
      '          <button type="button" class="l1-chat-tab" data-ctab="world">世界</button>',
      '          <button type="button" class="l1-chat-tab hidden" data-ctab="rpg">討伐</button>',
      '        </div>',
      '        <span class="l1-chat-dual-title">戰鬥日誌</span>',
      '        <div class="l1-chat-head-right">',
      '          <div id="l1-chat-filters"></div>',
      '          <button type="button" id="l1-chat-pause-btn" data-tip="暫停戰鬥訊息自動滾動以便細看">暫停</button>',
      '        </div>',
      '      </div>',
      '      <div id="l1-chat-head-side">',
      '        <div class="l1-chat-side-tabs">',
      '          <button type="button" class="l1-chat-tab is-on" data-sidetab="sys">系統・掉寶</button>',
      '          <button type="button" class="l1-chat-tab" data-sidetab="world">世界</button>',
      '        </div>',
      '        <button type="button" id="l1-chat-side-pause-btn" data-tip="暫停系統／掉寶訊息滾動">暫停</button>',
      '      </div>',
      '    </div>',
      '    <div id="l1-chat-main">',
      '      <div class="l1-chat-left-pane">',
      '        <div id="l1-chat-viewport"><button type="button" id="l1-chat-jump-bottom" class="hidden">▼ 回最新</button></div>',
      '        <div class="l1-scrollrail" aria-hidden="true">',
      '          <button type="button" id="l1-chat-up" class="l1-sc-btn" tabindex="-1">&#9650;</button>',
      '          <div class="l1-sc-track"><div class="l1-sc-thumb"></div></div>',
      '          <button type="button" id="l1-chat-dn" class="l1-sc-btn" tabindex="-1">&#9660;</button>',
      '        </div>',
      '      </div>',
      '      <div id="l1-chat-side">',
      '        <div id="l1-chat-side-viewport"><button type="button" id="l1-chat-side-jump-bottom" class="hidden">▼ 回最新</button></div>',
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
      '      <button type="button" class="l1-ftab is-on" data-ftab="1" data-tip="掛機效率、背包容量與主力藥水監控">效率</button>',
      '      <button type="button" class="l1-ftab" data-ftab="2" data-tip="本次掛機累計收益與近期掉落清單">戰利</button>',
      '      <button type="button" class="l1-ftab" data-ftab="3" data-tip="討伐殿堂首領冷卻、王蹤情報、連戰與傭兵快召">殿堂</button>',
      '    </div>',
      '    <div id="l1-zone-flag" data-zone="safe">Safety zone</div>',
      '  </div>',
      '  <div id="l1-right-frame">',
      '    <div id="l1-idle-dash"></div>',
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
        var subTab = openWin.getAttribute('data-open-sub');
        if (subTab && typeof window.L1_WIN_MGR.open === 'function') {
          window.L1_WIN_MGR.open(openWin.getAttribute('data-open-win'), subTab);
        } else {
          window.L1_WIN_MGR.toggle(openWin.getAttribute('data-open-win'));
        }
        return;
      }
      var dashBoss = target.closest('[data-dash-boss]');
      if (dashBoss && dockMode === 'idle') {
        executeQuickAction('openBossHall', { bossId: dashBoss.getAttribute('data-dash-boss'), hallMode: 'single' });
        return;
      }
      var dashHall = target.closest('[data-dash-hall]');
      if (dashHall && dockMode === 'idle') {
        executeQuickAction('openBossHall', { hallMode: dashHall.getAttribute('data-dash-hall') });
        return;
      }
      var stab = target.closest('[data-sidetab]');
      if (stab) {
        switchSideChatTab(stab.getAttribute('data-sidetab'));
        return;
      }
      var ctab = target.closest('[data-ctab]');
      if (ctab) {
        switchDockChatTab(ctab.getAttribute('data-ctab'));
        return;
      }
      var ftab = target.closest('[data-ftab]');
      if (ftab) {
        var num = Number(ftab.getAttribute('data-ftab')) || 1;
        if (dockMode === 'rpg') {
          curFtab = num;
          if (rpgAdapter && typeof rpgAdapter.switchHotbarPage === 'function') {
            rpgAdapter.switchHotbarPage(curFtab);
          }
        } else {
          curIdleTab = IDLE_TAB_IDS[num - 1] || 'eff';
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
        if (dockMode === 'rpg' && document.documentElement.classList.contains('l1-rpg-modal-open')) {
          return;
        }
        var sid = sbtn.getAttribute('data-sys');
        if (dockMode === 'rpg' && sid === 'community') {
          if (window.L1_MODE_CTRL && typeof window.L1_MODE_CTRL.emitAdventureLog === 'function') {
            window.L1_MODE_CTRL.emitAdventureLog('組隊與傭兵請於返回放置後調整（戰中不更動陣容）。');
          }
          return;
        }
        for (var k = 0; k < SYS_BUTTONS.length; k++) {
          if (SYS_BUTTONS[k].id === sid) {
            if (SYS_BUTTONS[k].action) executeQuickAction(SYS_BUTTONS[k].action);
            else if (SYS_BUTTONS[k].winId && window.L1_WIN_MGR) window.L1_WIN_MGR.toggle(SYS_BUTTONS[k].winId);
            break;
          }
        }
        return;
      }
      if (target.id === 'l1-dragon-center-btn' || (target.closest && target.closest('#l1-dragon-center-btn'))) {
        if (dockMode === 'rpg' && rpgAdapter && typeof rpgAdapter.toggleAutoCombat === 'function') {
          rpgAdapter.toggleAutoCombat();
          syncHudValues();
        } else {
          var hSumClick = (window.MOD_SHELL_INTEGRATE && typeof window.MOD_SHELL_INTEGRATE.computeBossHallBridgeSummary === 'function')
            ? window.MOD_SHELL_INTEGRATE.computeBossHallBridgeSummary()
            : null;
          executeQuickAction('openBossHall', hSumClick && hSumClick.badge ? {
            hallMode: hSumClick.badge.focusHallMode,
            bossId: hSumClick.badge.focusBossId
          } : null);
        }
        return;
      }
      if (target.id === 'l1-dock-sfx') { toggleAudio('sfx'); return; }
      if (target.id === 'l1-dock-bgm') { toggleAudio('bgm'); return; }
      if (target.id === 'l1-chat-up') { scrollActiveChat(-72); return; }
      if (target.id === 'l1-chat-dn') { scrollActiveChat(72); return; }
      if (target.id === 'l1-chat-pause-btn') {
        chatPaused = !chatPaused;
        if (!chatPaused) jumpChatToBottom();
        else {
          var actP = getActiveLogElement();
          chatLockedTop = actP ? actP.scrollTop : null;
          syncChatPauseUi();
        }
        return;
      }
      if (target.id === 'l1-chat-jump-bottom') { jumpChatToBottom(); return; }
      if (target.id === 'l1-chat-side-pause-btn') {
        sideChatPaused = !sideChatPaused;
        if (!sideChatPaused) jumpSideChatToBottom();
        else {
          var actSide = getActiveSideLogElement();
          sideChatLockedTop = actSide ? actSide.scrollTop : null;
          syncChatPauseUi();
        }
        return;
      }
      if (target.id === 'l1-chat-side-jump-bottom') { jumpSideChatToBottom(); return; }
    });

    renderQuickHotbar(true);
    bindTooltip();
    dockEl.addEventListener('dblclick', function (ev) {
      var card = ev.target && ev.target.closest('#l1-status-card');
      if (!card) return;
      var prefs = getHudPrefs();
      if (prefs.buffs && prefs.buffs.hidden) {
        prefs.buffs.hidden = false;
        saveHudPrefs(prefs);
        syncBuffBarVisibility();
      }
    });
  }

  function syncModeAttach() {
    var active = !!(window.L1_WIN_MGR && window.L1_WIN_MGR.isDesktopActive());
    if (active) {
      buildDockDom();
      attachChatToDock();
      attachStatusBarToStage();
      attachStageAmbient();
      var legacyParty = document.getElementById('l1-stage-party-hud');
      if (legacyParty && legacyParty.parentNode) legacyParty.parentNode.removeChild(legacyParty);
      syncBattleStageZoom();
      syncChatLayoutMode();
      if (dockMode === 'rpg') attachRpgLogToDock();
      syncStageAmbientBackdrop();
      syncHudValues();
      syncSysButtonsActive();
    } else {
      restoreChatToLegacy();
      clearTownCoverLayout();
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
    window.addEventListener('resize', function () {
      if (resizeRaf) return;
      var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
      resizeRaf = raf(function () {
        resizeRaf = 0;
        syncModeAttach();
      });
    });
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

  function buildBossBoardSnapshot(opts) {
    opts = opts || {};
    var bh = opts.bossHallApi || (typeof window !== 'undefined' ? window.MOD_BOSS_HALL : null);
    var lp = opts.player || getLivePlayer();
    var nowMs = typeof opts.nowMs === 'number' ? opts.nowMs : Date.now();
    var playerLv = Math.max(1, safeFloor(lp && lp.lv, 1));
    var isNewbie = !!(lp && lp.cls && playerLv < 15);
    var order = (bh && Array.isArray(bh.BOSS_ORDER) && bh.BOSS_ORDER.length) ? bh.BOSS_ORDER : ['blackelder', 'baphomet', 'dk', 'elder', 'kurt', 'giltas', 'antaras', 'fafurion', 'lindvior', 'valakas'];
    var sl = 0;
    try { if (typeof currentSlot !== 'undefined' && currentSlot != null) sl = Number(currentSlot) || 0; } catch (e) {}
    var scope = (lp && lp.cls) ? ('s' + sl + '_' + (lp.name || lp.cls || 'hero')) : '';
    var ledger = null;
    try { if (bh && typeof bh.createBossHallLedger === 'function') ledger = bh.createBossHallLedger(opts.storage, scope, { readOnly: true }); } catch (eLed) {}
    var intelMap = (lp && lp.modBossIntel && typeof lp.modBossIntel === 'object') ? lp.modBossIntel : {};
    var items = order.map(function (bid) {
      var spec = bh && typeof bh.getBossSpec === 'function' ? bh.getBossSpec(bid) : null;
      var gate = null;
      try { gate = (ledger && typeof ledger.canEnterFormal === 'function') ? ledger.canEnterFormal(bid, 'authentic', nowMs, 0) : null; } catch (eGate) {}
      var intelCnt = Math.max(0, safeFloor(intelMap[bid], 0));
      var unreadable = !!(gate && !gate.ok && gate.reason === 'ledger_unreadable');
      var cdSec = (gate && !gate.ok && Number(gate.cooldownLeftSec) > 0) ? Math.ceil(Number(gate.cooldownLeftSec)) : 0;
      var ready = !unreadable && cdSec <= 0;
      var recLv = (spec && spec.fallbackDb && spec.fallbackDb.lv) ? Number(spec.fallbackDb.lv) : ((spec && (spec.recLv || spec.lv)) || 50);
      return { id: bid, name: (spec && spec.name) || bid, recLv: recLv, ready: ready, cdSec: cdSec, intelCount: intelCnt, statusText: unreadable ? '帳本異常' : (ready ? '可討伐' : (intelCnt > 0 ? ('情報×' + intelCnt) : ('冷卻 ' + Math.max(1, Math.ceil(cdSec / 60)) + '分'))) };
    });
    var defaultBossId = (opts.bossId && items.some(function (x) { return x.id === opts.bossId; })) ? opts.bossId : (items[0] ? items[0].id : 'blackelder');
    return { mapName: opts.mapName || resolveCurrentMapName(), playerLv: playerLv, isNewbie: isNewbie, defaultBossId: defaultBossId, defaultDifficulty: isNewbie ? 'practice' : 'authentic', items: items };
  }

  var bossBoardEscHandler = null, bossBoardOpenedScope = '';
  function closeIdleBossNoticeBoard() {
    bossBoardOpenedScope = '';
    if (bossBoardEscHandler && typeof window !== 'undefined') {
      window.removeEventListener('keydown', bossBoardEscHandler, true);
      bossBoardEscHandler = null;
    }
    var old = (typeof document !== 'undefined') ? document.getElementById('l1-boss-board-modal') : null;
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  function openIdleBossNoticeBoard(opts) {
    if (typeof document === 'undefined') return false;
    closeIdleBossNoticeBoard();
    var lpOpen = getLivePlayer();
    var slOpen = 0;
    try { if (typeof currentSlot !== 'undefined' && currentSlot != null) slOpen = Number(currentSlot) || 0; } catch (eOp) {}
    bossBoardOpenedScope = (lpOpen && lpOpen.cls) ? ('s' + slOpen + '_' + (lpOpen.name || lpOpen.cls)) : '';
    var snap = buildBossBoardSnapshot(opts || {});
    var selectedBossId = snap.defaultBossId, selectedDiff = snap.defaultDifficulty;
    var overlay = document.createElement('div');
    overlay.id = 'l1-boss-board-modal';
    overlay.className = 'l1-boss-board-backdrop';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '亞丁討伐佈告欄');
    function getPicked() { return snap.items.find(function (x) { return x.id === selectedBossId; }) || snap.items[0] || { id: 'blackelder', name: '黑長者', recLv: 26, ready: true, intelCount: 0, statusText: '可討伐' }; }
    function renderBoard() {
      var picked = getPicked();
      var diffLabel = selectedDiff === 'heroic' ? '英雄高難' : (selectedDiff === 'practice' ? '無傷練習' : '正式原味');
      var gridHtml = snap.items.map(function (b) {
        return '<button type="button" class="l1-bb-item' + (b.id === selectedBossId ? ' is-selected' : '') + (b.ready ? ' is-ready' : (b.intelCount > 0 ? ' is-intel' : ' is-cd')) + '" data-bb-boss="' + escHtml(b.id) + '"><span class="l1-bb-nm">' + escHtml(b.name) + '</span><span class="l1-bb-meta">Lv.' + b.recLv + ' · ' + escHtml(b.statusText) + '</span></button>';
      }).join('');
      overlay.innerHTML = '<div class="l1-bb-card"><div class="l1-bb-head"><div><div class="l1-bb-title">亞丁討伐佈告欄</div><div class="l1-bb-sub">目前所在地：' + escHtml(snap.mapName) + '（選王期間維持原掛機不中斷' + (snap.isNewbie ? '｜Lv.15 解鎖正式討伐，目前開放無傷練習' : '') + '）</div></div><button type="button" class="l1-bb-close" data-bb-close="1" aria-label="關閉">✕</button></div><div class="l1-bb-grid">' + gridHtml + '</div><div class="l1-bb-footer"><div class="l1-bb-diffs"><button type="button" class="l1-bb-diff' + (selectedDiff === 'authentic' ? ' is-active' : '') + '" data-bb-diff="authentic"' + (snap.isNewbie ? ' disabled title="角色達 Lv.15 開放正式討伐"' : '') + '>正式原味</button><button type="button" class="l1-bb-diff' + (selectedDiff === 'heroic' ? ' is-active' : '') + '" data-bb-diff="heroic"' + (snap.isNewbie ? ' disabled title="角色達 Lv.15 開放英雄難度"' : '') + '>英雄高難</button><button type="button" class="l1-bb-diff' + (selectedDiff === 'practice' ? ' is-active' : '') + '" data-bb-diff="practice">無傷練習</button></div><div class="l1-bb-go-row"><span class="l1-bb-picked">目標：<strong>' + escHtml(picked.name) + '</strong>（' + escHtml(diffLabel) + '・' + escHtml(picked.statusText) + '）</span><button type="button" class="l1-bb-go" data-bb-go="1">前往討伐 ' + escHtml(picked.name) + '</button></div><div class="l1-bb-shortcuts"><button type="button" class="l1-bb-sc" data-bb-hall="rush">連戰試煉</button><button type="button" class="l1-bb-sc" data-bb-hall="toi">傲慢之塔</button><button type="button" class="l1-bb-sc" data-bb-hall="siege">肯特／風木攻守城</button><button type="button" class="l1-bb-sc" data-bb-hall="chronicle">英靈名冊・完整殿堂</button></div></div></div>';
    }
    overlay.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t) return;
      if (t === overlay || t.closest('[data-bb-close]')) { closeIdleBossNoticeBoard(); return; }
      var bBtn = t.closest('[data-bb-boss]');
      if (bBtn) { selectedBossId = bBtn.getAttribute('data-bb-boss') || selectedBossId; renderBoard(); return; }
      var dBtn = t.closest('[data-bb-diff]');
      if (dBtn && !dBtn.disabled) { selectedDiff = dBtn.getAttribute('data-bb-diff') || 'authentic'; renderBoard(); return; }
      if (t.closest('[data-bb-go]')) {
        var pickedNow = getPicked(), goBoss = selectedBossId, goDiff = selectedDiff, goFormal = goDiff !== 'practice';
        var autoUseIntel = !!(goFormal && !pickedNow.ready && pickedNow.intelCount > 0);
        closeIdleBossNoticeBoard();
        if (window.MOD_RPG && typeof window.MOD_RPG.open === 'function') {
          Promise.resolve(window.MOD_RPG.open({ autoOpenBossHall: false, selectedBossId: goBoss, difficulty: goDiff, directBossEntry: { bossId: goBoss, difficulty: goDiff, formalMode: goFormal, useIntel: autoUseIntel } })).then(function (r) {
            if (r && r.ok === false && window.L1_MODE_CTRL && typeof window.L1_MODE_CTRL.emitAdventureLog === 'function') {
              window.L1_MODE_CTRL.emitAdventureLog('目前無法進入討伐殿堂（' + (r.message || r.reason || '請稍後再試') + '）。');
            }
          });
        }
        return;
      }
      var scBtn = t.closest('[data-bb-hall]');
      if (scBtn) {
        var hm = scBtn.getAttribute('data-bb-hall') || 'single';
        closeIdleBossNoticeBoard();
        if (window.MOD_RPG && typeof window.MOD_RPG.open === 'function') window.MOD_RPG.open({ autoOpenBossHall: true, selectedBossId: selectedBossId, initialHallMode: hm });
      }
    });
    bossBoardEscHandler = function (ev) { if (ev && ev.key === 'Escape') { ev.preventDefault(); closeIdleBossNoticeBoard(); } };
    if (typeof window !== 'undefined') window.addEventListener('keydown', bossBoardEscHandler, true);
    renderBoard();
    document.body.appendChild(overlay);
    return true;
  }

  return {
    SYS_BUTTONS: SYS_BUTTONS,
    BUFF_ICON_SIZES: BUFF_ICON_SIZES,
    QUICK_PAGES: QUICK_PAGES,
    DRAGON_SEGMENTS: DRAGON_SEGMENTS,
    HUD_POS_STORAGE_KEY: HUD_POS_STORAGE_KEY,
    formatGold: formatGold,
    formatCompactGold: formatCompactGold,
    formatBuffCountdown: formatBuffCountdown,
    computeBattleStageZoom: computeBattleStageZoom,
    computeTownCoverLayout: computeTownCoverLayout,
    chooseTownLayoutAvoiding: chooseTownLayoutAvoiding,
    clampHudPosition: clampHudPosition,
    extractBgUrl: extractBgUrl,
    syncStageAmbientBackdrop: syncStageAmbientBackdrop,
    buildPartyHudSnapshot: buildPartyHudSnapshot,
    formatIdleDashboardSnapshot: formatIdleDashboardSnapshot,
    buildBossBoardSnapshot: buildBossBoardSnapshot,
    openBossBoard: openIdleBossNoticeBoard,
    closeBossBoard: closeIdleBossNoticeBoard,
    resolveQuickSlotView: resolveQuickSlotView,
    mergeIdleHotbarSlots: mergeIdleHotbarSlots,
    formatDockSnapshot: formatDockSnapshot,
    setMode: setMode,
    getMode: function () { return dockMode; },
    getHotbarElement: function () { return typeof document !== 'undefined' ? document.getElementById('l1-hotbar') : null; },
    switchChatTab: switchDockChatTab,
    renderQuickHotbar: renderQuickHotbar,
    syncNow: syncHudValues,
    syncBattleStageZoom: syncBattleStageZoom,
    resetHudPositions: resetHudPositions,
    restoreSquadSkill: function () {},
  };
});
