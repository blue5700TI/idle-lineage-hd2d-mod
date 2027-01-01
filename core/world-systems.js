/**
 * core/world-systems.js — v4.0 原生世界輔助、遠古遺物詞綴、找王避王與條列檢視系統
 *
 * v4.0 M3.3 原生核心整併模組（UMD，瀏覽器端無條件雙寫 window.L1_WORLD_SYSTEMS）。
 * 整併清單（依嚴格執行順序，並完整保留各自 AFK_TOGGLES 獨立逃生門）：
 *   afk-statpts.js, afk-statlist.js, afk-mercguard.js, afk-squadsync.js, afk-ancdrop.js, afk-relicaffix.js, afk-relicbatch.js, afk-bossavoid.js, afk-bossring.js, afk-invlist.js, afk-eqlist.js, afk-npclist.js, afk-trackinfo.js, afk-trackmaps.js, afk-relicguard.js, afk-wpnfix.js, afk-relicvariant.js, afk-retrial.js
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.L1_WORLD_SYSTEMS = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var MODULES = ["statpts","statlist","mercguard","squadsync","ancdrop","relicaffix","relicbatch","bossavoid","bossring","invlist","eqlist","npclist","trackinfo","trackmaps","relicguard","wpnfix","relicvariant","retrial"];

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    // ── [M3.3 整併區段：afk-statpts.js] ─────────────────────────────────────
    try {
/*
 * afk-statpts.js — 能力值面板:在每個能力值底下補一行「點數來源分解」（始/升/藥/總，不含裝備）。
 *
 * 始 = 出生點數 = player.base[s]（職業起始能力 ＋ 創角時分配的點，遊戲創角時就加進 base）
 * 升 = 升級點數 = player.alloc[s]（升級後分配的配點）
 * 藥 = 萬能藥點數 = player.panacea[s]
 * 總 = 始＋升＋藥 = naturalStat（不含裝備、不含 buff；面板右側那個大數字是含裝備的，會比「總」大）
 *
 * 註:用過「回憶蠟燭」重置後,創角分配的點會被併進 alloc(升),此時「始」只剩純職業基礎、
 *    「升」會含創角點;沒重置過的角色則 始/升 完全準確。總一定正確。
 *
 * 作法:monkey-patch 全域 updateUI——原函式跑完後,在六大屬性 grid 內、每個屬性「值欄」之後插一條
 *      橫跨整列(grid-column:1/-1)的分解行。
 *      原作把屬性值從「整格 div」改成「夾在 +/- 加點按鈕之間的窄 span(w-8)」後,不能再 append 進值元素
 *      (會被擠爆);改為插在值欄之後、獨立成一橫列,對「無加點」與「升級加點(+/- 顯示)」兩種狀態都不影響版面。
 *      分解行不再前綴屬性名——它就在該屬性(原作已標「力量 (STR)」)正下方,再標一次會變兩個名字、反而醜。
 *      優雅降級:找不到 updateUI / player.base / 屬性元素就安靜停用。
 */
(function () {
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('statpts')) return;   // 🎚️ 外掛開關:關掉就透明放行原版行為
  var STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  function n(o, s) { return (o && o[s]) || 0; }

  // updateUI 在戰鬥中每秒被呼叫上百次,而「始/升/藥」只在升級配點/用萬能藥/回憶蠟燭重置時才變、
  // 戰鬥中恆定。故用「數值簽章」短路:沒變就零 DOM 直接返回(絕大多數呼叫走這條);真的變了才就地
  // 改那行文字。分解行插入後常駐(tab-stats 是靜態 DOM,updateUI 只改 innerText、renderTabs 不重建它),
  // 所以快取行元素重用、不再每次 remove+createElement(免節點 churn 與 GC)。
  var lines = {};       // s -> 已插入的分解行元素(快取重用)
  var lastSig = null;   // 上次「始/升/藥」簽章

  function buildBreakdown() {
    if (typeof player === 'undefined' || !player || !player.base) return;
    var sig = '';
    for (var i = 0; i < STATS.length; i++) {
      var s0 = STATS[i];
      sig += n(player.base, s0) + ',' + n(player.alloc, s0) + ',' + n(player.panacea, s0) + ';';
    }
    // 數值沒變、且分解行還在 DOM 上 → 不動任何 DOM(isConnected 是純屬性讀取,不觸發 layout)
    // 🆕 上游新版「能力」面板＝一張背景圖(.ability-window-shell·position:relative·overflow:hidden)上
    //   把六屬性值絕對定位(.ability-primary-*)。舊版「每格底下插一行」在這種版面會亂 → 改成把六屬性的
    //   點數來源合成「一個區塊」放在能力圖「下方」(shell 的下一個兄弟),不碰圖內排版。
    var block = document.getElementById('afk-stpts-block');
    if (sig === lastSig && block && block.isConnected) return;
    lastSig = sig;

    var shell = document.querySelector('.ability-window-shell');
    if (!shell || !shell.parentElement) return;
    if (!block || !block.isConnected) {
      block = document.createElement('div');
      block.id = 'afk-stpts-block';
      block.className = 'afk-stpts';
      shell.parentElement.insertBefore(block, shell.nextSibling);
    }
    var LBL = { str: '力量', dex: '敏捷', con: '體質', int: '智力', wis: '精神', cha: '魅力' };
    var html = '<div class="afk-stpts-hd">點數來源（始出生／升升級／藥萬能藥／總＝不含裝備 buff）</div>';
    STATS.forEach(function (s) {
      var bi = n(player.base, s), al = n(player.alloc, s), pa = n(player.panacea, s);
      html += '<div class="afk-stpts-row"><b>' + LBL[s] + '</b><span>始 ' + bi + '</span><span>升 ' + al + '</span><span>藥 ' + pa + '</span><span class="afk-stpts-tot">總 ' + (bi + al + pa) + '</span></div>';
    });
    if (block._h !== html) { block.innerHTML = html; block._h = html; }
  }

  function hook() {
    if (typeof window.updateUI !== 'function') return false;
    if (window.updateUI.__afkStpts) return true;
    var orig = window.updateUI;
    window.updateUI = function () {
      var r = orig.apply(this, arguments);
      // ⚡ 離線補跑期間(catchupActive)不重算能力值分解:核心 updateUI 此時本就早退、畫面沒人看,
      //   而戰鬥路徑每殺都呼叫 updateUI → buildBreakdown 每殺白跑(離線結算 profile 佔 ~3%)。
      //   結算尾會正常 updateUI 一次補上;catchupActive 讀不到(舊核心)就照常跑。
      if (typeof catchupActive === 'function' && catchupActive()) return r;
      try { buildBreakdown(); } catch (e) {}
      return r;
    };
    window.updateUI.__afkStpts = true;
    return true;
  }

  var st = document.createElement('style');
  st.textContent =
    '.afk-stpts{margin:8px auto 0;max-width:400px;padding:8px 10px;background:rgba(15,23,42,.55);border:1px solid #334155;border-radius:8px;font-size:12px;color:#cbd5e1;line-height:1.4;}' +
    '.afk-stpts-hd{font-size:11px;color:#94a3b8;margin-bottom:5px;}' +
    '.afk-stpts-row{display:flex;flex-wrap:wrap;gap:2px 12px;align-items:baseline;padding:3px 0;border-top:1px solid rgba(51,65,85,.5);}' +
    '.afk-stpts-row:first-of-type{border-top:none;}' +
    '.afk-stpts-row b{min-width:2.6em;color:#e2e8f0;font-weight:700;}' +
    '.afk-stpts-tot{color:#fbbf24;font-weight:700;margin-left:auto;}';
  (document.head || document.documentElement).appendChild(st);

  // updateUI 可能還沒定義(遊戲腳本載入順序) → 輪詢幾次掛上
  var tries = 0;
  (function tryHook() {
    if (hook()) {
      buildBreakdown();
      console.log('[AFK-statpts] hooks OK — 能力值分解（始/升/藥/總，不含裝備）已掛上。');
      return;
    }
    if (++tries < 40) setTimeout(tryHook, 250);
    else console.warn('[AFK-statpts] 找不到 updateUI,能力值分解停用。');
  })();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-statpts.js]', e);
    }

    // ── [M3.3 整併區段：afk-statlist.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-statlist.js — 「能力」分頁條列式：拿掉經典背景圖，改成放大好點的卡片版面
 *
 * 上游的「能力」分頁是一張 400×825 的經典資訊欄底圖(assets/ui/能力.png),
 * 六大能力/詳細能力/狀態全部用絕對定位貼在圖上,字級跟 ± 按鈕都跟著圖縮(2.x cqw),
 * 手機上又小又難點。本外掛比照背包條列式的思路,把同一份 DOM 重新排版:
 *   ・六大能力:2 欄卡片,能力名稱(原本印在背景圖裡)用 CSS ::before 補回來,
 *     ± 按鈕放大到好按的尺寸。
 *   ・詳細能力:左右兩張卡片(近戰/遠程 | 魔法/抗性),字級拉到 14px。
 *   ・狀態(增益)與重置配點列改為一般卡片,不再釘在圖的固定位置。
 *
 * 作法:以 CSS 為主——給 #tab-stats 加一個 class,整套規則都掛在它底下;
 *   DOM 結構、id(dt-*)、核心的 updateUI/配點流程完全不動。
 *   唯一的 JS 是包 updateUI 後幫「按下去不會有反應的 ± 按鈕」加一個灰化 class(純視覺,不攔點擊)。
 *   關閉外掛(或本檔沒載到)= class 不加,原版圖面原封不動。
 *   afk-statpts 的「點數來源」區塊插在 shell 後面,不受影響。
 *
 * 掛接:在 index.html 的 </body> 前 <script src="afk-statlist.js">。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'statlist', name: '能力面板條列式', group: '遊戲介面', def: true,
      desc: '「能力」分頁改成大字卡片，數字看得比較清楚'
    });
    if (!AFK_TOGGLES.enabled('statlist')) return;
  }

  var CARD = 'background:#0f172a;border:1px solid #334155;border-radius:8px;';
  var css = [
    '#tab-stats.afk-sl{align-items:stretch !important;}',
    '#tab-stats.afk-sl .ability-window-shell{background:none;aspect-ratio:auto;height:auto;max-width:560px;width:100%;margin:0 auto;overflow:visible;container-type:normal;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 6px;padding:8px 8px 14px;box-sizing:border-box;}',

    /* ── 六大能力(2 欄 × 3 列;名稱原本印在背景圖裡,用 ::before 補回) ──
       ± 欄用 auto:按鈕平常是 .hidden,固定寬會讓窄面板(桌機分頁區約 300px)爆版
       min-height 撐到「有按鈕」那一版的高度(按鈕 30 ＋ 上下 padding 12 ＋ 邊框 2),
       否則卡片會隨 ±(.hidden 切換)忽高忽低 */
    '#tab-stats.afk-sl .ability-primary-control{position:static;width:auto;height:auto;min-height:44px;box-sizing:border-box;min-width:0;grid-template-columns:auto auto minmax(0,1fr) auto;gap:4px;' + CARD + 'padding:6px 8px;font:600 16px/1 Arial,"Microsoft JhengHei",sans-serif;text-shadow:none;white-space:nowrap;}',
    '#tab-stats.afk-sl .ability-primary-control::before{grid-column:1;grid-row:1;font:700 14px/1 "Microsoft JhengHei",Arial,sans-serif;white-space:nowrap;}',
    '#tab-stats.afk-sl .ability-primary-str::before{content:"力量"}',
    '#tab-stats.afk-sl .ability-primary-dex::before{content:"敏捷"}',
    '#tab-stats.afk-sl .ability-primary-con::before{content:"體質"}',
    '#tab-stats.afk-sl .ability-primary-int::before{content:"智力"}',
    '#tab-stats.afk-sl .ability-primary-wis::before{content:"精神"}',
    '#tab-stats.afk-sl .ability-primary-cha::before{content:"魅力"}',
    '#tab-stats.afk-sl .ability-primary-control > span{grid-column:3;}',
    '#tab-stats.afk-sl .ability-primary-control .alloc-minus{grid-column:2;grid-row:1;}',
    '#tab-stats.afk-sl .ability-primary-control .alloc-plus{grid-column:4;grid-row:1;}',
    '#tab-stats.afk-sl .ability-primary-control button{width:32px;height:30px;font:700 17px/1 Arial,sans-serif;border-radius:6px;}',
    /* 按不動的 ±(＋滿上限、−退到底):核心 adjAlloc 會安靜吞掉,這裡至少讓玩家看得出來 */
    '#tab-stats.afk-sl .ability-primary-control button.afk-sl-cap{filter:grayscale(1);opacity:.4;cursor:not-allowed;}',
    '#tab-stats.afk-sl .ability-primary-control button.afk-sl-cap:hover{border-color:#71644d;filter:grayscale(1);}',
    '#tab-stats.afk-sl .ability-primary-str{grid-column:1;grid-row:1}',
    '#tab-stats.afk-sl .ability-primary-dex{grid-column:1;grid-row:2}',
    '#tab-stats.afk-sl .ability-primary-con{grid-column:1;grid-row:3}',
    '#tab-stats.afk-sl .ability-primary-int{grid-column:2;grid-row:1}',
    '#tab-stats.afk-sl .ability-primary-wis{grid-column:2;grid-row:2}',
    '#tab-stats.afk-sl .ability-primary-cha{grid-column:2;grid-row:3}',

    /* ── 詳細能力(兩張全寬卡片直列;面板本身不寬,硬排兩欄會擠爆) ── */
    '#tab-stats.afk-sl .ability-detail-column{position:static;left:auto;top:auto;width:auto;height:auto;display:block;' + CARD + 'padding:8px 12px;font:500 14px/1.4 "Microsoft JhengHei",Arial,sans-serif;text-shadow:none;}',
    '#tab-stats.afk-sl .ability-detail-left{grid-column:1/-1;grid-row:4}',
    '#tab-stats.afk-sl .ability-detail-right{grid-column:1/-1;grid-row:5}',
    '#tab-stats.afk-sl .ability-detail-column > div{grid-template-columns:1fr auto;min-height:auto;padding:3px 0;}',
    '#tab-stats.afk-sl .ability-detail-column span{padding-left:0;overflow:visible;}',
    '#tab-stats.afk-sl .ability-detail-column strong{height:auto;padding-right:0;font:600 14px/1.2 Arial,sans-serif;}',
    '#tab-stats.afk-sl .ability-detail-column .ability-magic-crit-dmg span{top:0;}',
    '#tab-stats.afk-sl .ability-detail-column > .ability-detail-spacer{height:10px;}',

    /* ── 狀態(增益)卡片 ── */
    '#tab-stats.afk-sl .ability-buffs{position:static;left:auto;top:auto;width:auto;height:auto;grid-column:1/-1;' + CARD + 'padding:8px 12px;overflow:visible;font:600 13.5px/1.6 "Microsoft JhengHei",Arial,sans-serif;text-shadow:none;}',
    '#tab-stats.afk-sl .ability-buffs:empty{display:none;}',

    /* ── 重置配點(原版是壓在圖上的 overlay;:not(.hidden) 免得把收起狀態撐開) ──
       配點中(is-respec)六大能力改單欄直排:面板窄,2 欄塞不下「− 值 ＋」;配點列固定排最上面 */
    '#tab-stats.afk-sl.is-respec .ability-window-shell{grid-template-columns:1fr;}',
    '#tab-stats.afk-sl.is-respec .ability-primary-control{grid-column:1 !important;grid-row:auto !important;}',
    '#tab-stats.afk-sl.is-respec .ability-detail-left,#tab-stats.afk-sl.is-respec .ability-detail-right{grid-column:1;grid-row:auto;}',
    '#tab-stats.afk-sl .ability-respec-overlay{grid-column:1/-1;}',
    '#tab-stats.afk-sl .ability-respec-overlay:not(.hidden){position:static;inset:auto;pointer-events:auto;grid-row:1;display:flex;flex-direction:column;gap:8px;background:#1b1610;border:1px solid #8b7446;border-radius:8px;padding:10px 12px;}',
    '#tab-stats.afk-sl .ability-respec-points{position:static;left:auto;top:auto;width:auto;height:auto;justify-content:flex-start;font:700 18px/1 Arial,sans-serif;}',
    '#tab-stats.afk-sl .ability-respec-points::before{content:"剩餘點數：";font:600 14px/1 "Microsoft JhengHei",Arial,sans-serif;color:#cfc7b7;margin-right:4px;}',
    '#tab-stats.afk-sl .ability-respec-actions{position:static;left:auto;top:auto;width:auto;min-height:0;padding:0;border:none;background:none;box-shadow:none;font:500 13.5px/1.5 "Microsoft JhengHei",Arial,sans-serif;gap:8px;}',
    '#tab-stats.afk-sl .ability-respec-actions > div{gap:12px;}',
    '#tab-stats.afk-sl .ability-respec-actions button{min-width:96px;padding:9px 16px;font:700 15px/1 "Microsoft JhengHei",Arial,sans-serif;border-radius:6px;}',

    /* ── 極窄螢幕(<340px):六大能力也改單欄直排 ── */
    '@media (max-width:339px){',
    '#tab-stats.afk-sl .ability-window-shell{grid-template-columns:1fr;}',
    '#tab-stats.afk-sl .ability-primary-str,#tab-stats.afk-sl .ability-primary-dex,#tab-stats.afk-sl .ability-primary-con,#tab-stats.afk-sl .ability-primary-int,#tab-stats.afk-sl .ability-primary-wis,#tab-stats.afk-sl .ability-primary-cha{grid-column:1;grid-row:auto;}',
    '#tab-stats.afk-sl .ability-detail-left,#tab-stats.afk-sl .ability-detail-right{grid-column:1;grid-row:auto;}',
    '}'
  ].join('\n');

  /* ── 按不動的 ± 灰化 ──
     核心 adjAlloc/adjBonusStat 的上限是「自然值(base+配點+萬能藥,不含裝備/buff)< 60」,
     滿了就什麼都不做、也不給訊息(上游原版行為);這裡只補視覺,不攔點擊。
     ＋:一般狀態比 naturalStat;蠟燭重置中核心比的是「Lv1 基礎＋草稿」,而那個值就是 updateUI
        剛寫進 #dt-<s> 的數字,直接讀(textContent 不觸發 layout)最不會跟核心算法走鐘。
     −:只有重置中才出現,核心條件是「草稿 > 0」→ 顯示值退到職業起始值(createBase)就按不動。 */
  var STATS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  var CAP = 60;
  var btns = null;      // s -> { plus, minus }(靜態 DOM,查一次重用)
  var lastSig = null;

  function naturalOf(s) {
    if (typeof naturalStat === 'function') return naturalStat(s);
    return (player.base[s] || 0) + ((player.alloc && player.alloc[s]) || 0) + ((player.panacea && player.panacea[s]) || 0);
  }

  // updateUI 戰鬥中每秒被叫上百次 → 用簽章短路,值沒變就零 DOM 返回
  function syncCaps(tab) {
    if (typeof player === 'undefined' || !player || !player.base) return;
    var respecOn = tab.classList.contains('is-respec');
    // 重置中的下限＝該職業起始值;讀不到 createBase 就不灰化 −(維持原樣,不亂猜)
    var floors = null;
    if (respecOn && typeof createBase !== 'undefined' && player.cls) floors = createBase[player.cls] || null;
    var vals = [], sig = (respecOn ? 'r' : 'n') + (floors ? player.cls : '');
    for (var i = 0; i < STATS.length; i++) {
      var el = respecOn ? document.getElementById('dt-' + STATS[i]) : null;
      var v = respecOn ? (parseInt(el && el.textContent, 10) || 0) : naturalOf(STATS[i]);
      vals.push(v); sig += '|' + v;
    }
    if (sig === lastSig) return;
    lastSig = sig;
    if (!btns) {
      btns = {};
      STATS.forEach(function (s) {
        var ctl = tab.querySelector('.ability-primary-' + s);
        btns[s] = { plus: ctl && ctl.querySelector('.alloc-plus'), minus: ctl && ctl.querySelector('.alloc-minus') };
      });
    }
    STATS.forEach(function (s, i) {
      var b = btns[s];
      if (b.plus) b.plus.classList.toggle('afk-sl-cap', vals[i] >= CAP);
      if (b.minus) b.minus.classList.toggle('afk-sl-cap', !!floors && vals[i] <= (floors[s] || 0));
    });
  }

  function hookUpdateUI(tab) {
    if (typeof window.updateUI !== 'function') return false;
    if (window.updateUI.__afkStatlist) return true;
    var orig = window.updateUI;
    window.updateUI = function () {
      var r = orig.apply(this, arguments);
      if (typeof catchupActive === 'function' && catchupActive()) return r;   // 離線補跑期間畫面沒人看
      try { syncCaps(tab); } catch (e) {}
      return r;
    };
    window.updateUI.__afkStatlist = true;
    return true;
  }

  function init() {
    var tab = document.getElementById('tab-stats');
    if (!tab || !tab.querySelector('.ability-window-shell')) {
      console.warn('[AFK-statlist] 找不到能力分頁的 DOM(#tab-stats/.ability-window-shell),條列式停用。');
      return;
    }
    var st = document.createElement('style');
    st.id = 'afk-statlist-css';
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
    tab.classList.add('afk-sl');

    var tries = 0;
    (function tryHook() {
      if (hookUpdateUI(tab)) { try { syncCaps(tab); } catch (e) {} return; }
      if (++tries < 40) setTimeout(tryHook, 250);
      else console.warn('[AFK-statlist] 找不到 updateUI,配點上限灰化停用(版面照常)。');
    })();

    console.log('[AFK-statlist] hooks OK — 能力分頁已改為條列式版面。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-statlist.js]', e);
    }

    // ── [M3.3 整併區段：afk-mercguard.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-mercguard.js — 傭兵招募被擋下時跳彈窗（原版只寫系統日誌，玩家看不到）
 *
 * 為什麼需要（2026-07-25 玩家回報）：核心 toggleAlly 擋下招募時只 logSys 一行紅字，
 *   而且下一行馬上被「遊戲進度已儲存。」推走 → 玩家盯著召喚視窗只會看到「點了沒反應」。
 *   踩到的實例：該角色正擔任自己的安塔瑞斯助戰者（換另一隻角色去招募就正常，極難自己想到）。
 *   另一種同樣安靜的是「協力傭兵已達上限」（非王族 3 名、王族 3＋魅力/15）。
 *
 * 做法：不重刻任何擋下條件（必漏、必分歧）——招募期間暫時包住 logSys 收集訊息，
 *   事後比對「傭兵數有沒有增加」；沒增加就把**核心自己吐的那句紅字原文**丟進彈窗。
 *   上游改文案或新增擋下條件，這裡自動跟著變。
 *
 * 刻意「不」在召喚清單那幾列加註記（使用者決定：版面乾淨優先）——列上照舊只有召喚鈕，
 *   點下去才用彈窗說明原因。每列都掛一段理由會把窄畫面的列撐成三四行。
 *
 * 掛接：只包 toggleAlly（全域函式）。缺它就 warn 後停用。
 * ========================================================================== */
(function () {
  'use strict';

  function enabled() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('mercguard'); }

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'mercguard', name: '傭兵招募擋下提示', def: true, group: '遊戲介面',
      desc: '傭兵召喚點了沒反應時，跳視窗說明原因'
    });
  }

  function strip(html) {
    return String(html == null ? '' : html).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').trim();
  }
  //   純告知用單鈕彈窗:直接呼叫 alert——afk-ui 已把 window.alert 接管成自製彈窗(手機也吃返回鍵關閉);
  //   不用 AFK_UI.confirm,那是二選一的框、會多一顆沒有意義的「取消」。
  function popup(msg) { try { alert(msg); } catch (e) {} }

  function wrapToggle() {
    var orig = window.toggleAlly;
    window.toggleAlly = function (slotN) {
      if (!enabled() || typeof isAllyActive !== 'function') return orig.apply(this, arguments);
      var wasActive = false;
      try { wasActive = isAllyActive(slotN); } catch (e) {}
      if (wasActive) return orig.apply(this, arguments);   // 解散不管
      var before = (player && player.allies) ? player.allies.length : 0;
      var caught = [];
      var _log = window.logSys;
      if (typeof _log === 'function') {
        window.logSys = function (msg) { caught.push(msg); return _log.apply(this, arguments); };
      }
      try {
        return orig.apply(this, arguments);
      } finally {
        if (typeof _log === 'function') window.logSys = _log;
        var after = (player && player.allies) ? player.allies.length : 0;
        if (after === before) {   // 沒招募成功 → 把核心自己給的理由推到玩家面前
          var reason = '';
          for (var i = caught.length - 1; i >= 0; i--) {
            if (/text-red-400/.test(String(caught[i]))) { reason = strip(caught[i]); break; }
          }
          if (reason) popup(reason);
        }
      }
    };
  }

  function init() {
    if (typeof window.toggleAlly !== 'function') {
      console.warn('[AFK-mercguard] 缺 toggleAlly，停用');
      return;
    }
    wrapToggle();
    console.log('[AFK-mercguard] hooks OK');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-mercguard.js]', e);
    }

    // ── [M3.3 整併區段：afk-squadsync.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-squadsync.js — 傭兵的技能清單變了，隊伍面板的下拉要跟著重建
 *
 * 為什麼需要（2026-08-07 玩家回報「傭兵裝了遺物卻選不到寒冰尖刺」）：
 *   資料層其實一直是對的——法師戴上「古代法師的隨手小抄」後，回村時 refreshAllyOnce 會用
 *   來源存檔重建傭兵快照，ally.skills 確實多了 sk_frost_spike，_allySkillOptions() 重新產
 *   一次也會列出「寒冰尖刺」。卡住的是畫面：js/10 renderSquadPanel 的 skill 分頁重建簽章
 *   （sigSkill）只由「存檔位:名字:倒地:等級」＋妖精屬性組成，**技能清單不在裡面** →
 *   傭兵在隊上期間換了授予技能的裝備、或學了新魔法，下拉永遠停在招募當下那份清單。
 *   玩家只能靠傭兵升級／倒地／解雇重招（讓簽章碰巧變動）才會看到，極難自己想到。
 *
 * 上游踩過同一個坑並只補了一半：js/10:2609 的 v3.8.5 把 elfEle 加進簽章，理由一字不差
 *   （「重建快照時名字/等級都沒變 → 簽章不動 → 技能下拉停在舊清單」）。這支補完剩下的。
 *
 * 做法：包 renderSquadPanel，畫之前比一份便宜的技能簽章，變了就把 _squadSigSkill 清空，
 *   原函式自己會重建 skill 分頁（連帶「自動維持」勾選列也一起更新）。
 *   ⚠️ 刻意不用 skills.join()：那串上百字元、而 renderSquadPanel 每幀都跑。改用
 *   「技能數 ＋ 授予技能 id」——數量變涵蓋「學新魔法／戴上授予裝備」，授予 id 變涵蓋
 *   「換成另一件同樣給一招的裝備」（數量剛好不變的情況）。
 *
 * 為什麼不改成「每次都重建」：v3.2.74 把簽章拆成 team/skill 兩份，就是為了讓戰鬥中寵物
 *   掉血不去重建 skill 分頁——重建會把玩家正拉開的下拉選單關掉。所以這裡只在真的變動時重建。
 *
 * 掛接：只包 renderSquadPanel（全域函式）。缺它就 warn 後停用。
 * ========================================================================== */
(function () {
    'use strict';

    if (window.AFK_TOGGLES) AFK_TOGGLES.register({
        id: 'squadsync', name: '傭兵技能清單即時更新', group: '遊戲介面', def: true,
        desc: '傭兵換了裝備或學了新魔法，隊伍面板的技能下拉才會跟著更新'
    });

    if (typeof window.renderSquadPanel !== 'function') {
        console.warn('[AFK-squadsync] 找不到 renderSquadPanel，停用（遊戲照常運作）。');
        return;
    }
    if (window.renderSquadPanel.__afkSquadSync) { console.log('[AFK-squadsync] hooks OK'); return; }   // 冪等：重複載入不疊包

    function skillSig() {
        var list = (typeof player !== 'undefined' && player && player.allies) || [];
        var out = '';
        for (var i = 0; i < list.length; i++) {
            var a = list[i];
            if (!a) continue;
            out += a._slot + ':' + ((a.skills && a.skills.length) || 0) + ':' + ((a.grantedSkills || []).join('.')) + '|';
        }
        return out;
    }

    var _lastSig = null;
    var _orig = window.renderSquadPanel;
    window.renderSquadPanel = function () {
        if (!window.AFK_TOGGLES || AFK_TOGGLES.enabled('squadsync')) {
            try {
                var sig = skillSig();
                if (_lastSig !== null && sig !== _lastSig) _squadSigSkill = '';
                _lastSig = sig;
            } catch (e) { /* 上游改了簽章變數名 → 維持原本行為，不擋畫面 */ }
        }
        return _orig.apply(this, arguments);
    };
    window.renderSquadPanel.__afkSquadSync = true;

    console.log('[AFK-squadsync] hooks OK — 傭兵技能清單變動會即時反映到隊伍面板。');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-squadsync.js]', e);
    }

    // ── [M3.3 整併區段：afk-ancdrop.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-ancdrop.js — 遠古系裝備的來源與傳承
 *   來源①金卡怪掉落　②「該分類收集滿」後的非擊殺取得　③製作／精煉把本體的詞綴帶到成品
 *
 * 為什麼做得起來：遠古系在遊戲裡是「絕版」而不是「不存在」——物品的 anc 欄位、四階
 *   效果(js/08 applyAncStats)、名稱前綴配色、道具說明、背包排序、堆疊簽章、廢品標記
 *   全都還在，只有「產生」那一步被上游關掉了：js/07 rollAffixesNew 恆回 anc:false
 *   （註解說改由象牙塔碧恩取得，但那三張賦予卷軸早已標成 noUse＝無用途）。
 *   全 repo 沒有任何地方會把 anc 設成 true → 玩家手上的遠古裝備都是舊存檔遺產。
 *   所以這支只補「來源」一件事，其餘全部沿用核心既有支援。
 *
 * 規則（①② 兩個來源共用同一套機率與階級，都以「與祝福相同的機率」擲、四階各 25%；
 *       ③ 不擲骰，見下方「來源③」那段）：
 *   ① 擊殺掉落——該怪的卡片收集冊已開到金階(cardDexTier>=3)。
 *   ② 非擊殺取得（製作、兌換、任務獎勵…）——**該物品自己所屬的裝備收集冊分類已全收集**
 *      (js/16 equipCatComplete)。分類全收集本來就有永久加成(EQUIP_CAT_BONUS)，玩家早就在
 *      追這件事，這是第二層獎勵。
 *      ⭐ 條件寫成「不是打怪掉的」而不是逐條列來源（製作、職業試煉、50 級試煉、傭兵試煉…）：
 *        逐條掛鉤漏掉一條就會出現「原版兌換會出遠古、外掛批次兌換不會」這種說不清的不一致，
 *        而每次上游加新兌換都要再補一條。通則只有一句話，玩家也記得住。
 *   ⭐ 機率不自己訂死，直接用核心傳進 rollAffixesNew 的第一參 baseChance
 *   （js/08 gainItem 給的是「一般怪 1%、頭目 10%、製作 10%、其餘來源 1%」）→ 上游哪天調整
 *   祝福率，這裡自動跟著，不必兩邊各記一份數字。席琳倍率是原函式內部算的、拿不到，故不套用。
 *
 * ⚠️ 要認「正在產生的那件東西」，所以另包 gainItem 記下當下的 id：rollAffixesNew 自己不知道
 *   在替哪件東西擲。核心自動補製的中間物走的是「不附詞綴」的路（forceNormal），本來就不會
 *   進到這裡，不必另外排除。
 *
 * 掛接：包 rollAffixesNew（核心決定「這件掉落品要不要祝福」的唯一入口）。
 *   ⭐ 只包這一個點就涵蓋全部路徑——一般掉落(js/08 gainItem)、血盟/攻城掉寶(js/04)、
 *   以及離線結算（afk-offline 是 1:1 重放核心 killMob，走同一條路）→ 不會有
 *   「線上有、離線沒有」的分歧。gainItem 拿到 anc 之後，顯示/計算/堆疊/廢品全自理。
 *
 * 🚨 為什麼「沒開金卡就一次骰都不擲」：掉落亂數是 committed RNG（lootRng 吃存檔內的
 *   player.lootSeq 遞增序號，防存讀檔重抽）。多消耗一個序號會改變**之後所有掉落**的結果，
 *   所以判斷順序必須是「先確認已金卡，才呼叫 lootRng」——否則光是裝了這支外掛，
 *   沒開任何金卡的玩家掉落序列也會整個位移。命中後才擲第二次（決定階級），同理。
 *
 * 🚨 怪名要先過 CARD_DROP_ALIAS：變身鏈（玉藻/九尾→殺生石、安塔瑞斯後續階）的卡掛在
 *   鏈根那隻名下，直接拿 mob.n 去查 cardDex 會查不到 → 打倒最終階時安靜失效。
 *
 * ⚠️ 同步上游時要看一眼：若上游哪天自己恢復遠古掉落，會與本外掛疊加。
 * ========================================================================== */
(function () {
    'use strict';

    // 階級權重（總和 100）。true＝基礎「遠古」，其餘為 js/08 ancName 認得的變體 key。
    var TIER_WEIGHTS = [[true, 25], ['eternal', 25], ['immortal', 25], ['primordial', 25]];

    if (window.AFK_TOGGLES) AFK_TOGGLES.register({
        id: 'ancdrop', name: '遠古系裝備', group: '遊戲玩法', def: true,
        desc: '金卡怪掉落的、以及該分類已收集滿時製作或兌換到的裝備，有機會帶遠古系詞綴；拿帶詞綴的裝備去製作或精煉也會保留'
    });

    if (typeof window.rollAffixesNew !== 'function') {
        console.warn('[AFK-ancdrop] 找不到 rollAffixesNew，遠古掉落停用（遊戲照常運作）。');
        return;
    }
    if (window.rollAffixesNew.__afkAncDrop) { console.log('[AFK-ancdrop] hooks OK'); return; }   // 冪等：重複載入不疊包

    function enabled() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('ancdrop'); }

    function pickTier(r) {
        var acc = 0, total = 0, i;
        for (i = 0; i < TIER_WEIGHTS.length; i++) total += TIER_WEIGHTS[i][1];
        var x = r * total;
        for (i = 0; i < TIER_WEIGHTS.length; i++) { acc += TIER_WEIGHTS[i][1]; if (x < acc) return TIER_WEIGHTS[i][0]; }
        return true;
    }

    // 這次掉落的來源怪是否已開金卡（不是擊殺掉落＝商店/製作/兌換時，_lootMobInfo 為 null）
    function goldCardMob() {
        var mi = (typeof _lootMobInfo !== 'undefined') ? _lootMobInfo : null;
        if (!mi || !mi.n || typeof cardDexTier !== 'function') return null;
        var nm = (typeof CARD_DROP_ALIAS !== 'undefined' && CARD_DROP_ALIAS[mi.n]) || mi.n;
        return cardDexTier(nm) >= 3 ? mi : null;
    }

    // ── 來源②：非擊殺取得，且該物品自己的分類已全收集 ──────────────────
    // ⚠️ EQUIP_ITEM_CAT / equipCatComplete 在核心是 const/function 宣告＝不在 window 上，用裸名讀
    function catDone(id) {
        if (!id || typeof EQUIP_ITEM_CAT === 'undefined' || typeof equipCatComplete !== 'function') return false;
        var ck = EQUIP_ITEM_CAT[id];
        try { return !!ck && equipCatComplete(ck); } catch (e) { return false; }
    }
    var _gainId = null;   // gainItem 執行期間＝正在產生的物品 id

    // 「是不是打怪掉的」問核心的掉落來源上下文：擊殺期間 _lootMobInfo 有值，且 killMob 的 finally
    // 會清掉（核心註解寫明是為了不外洩到兌換/任務），所以 null＝非擊殺。離線走 afk-offline 1:1
    // 重放 killMob，一樣有值。
    // ⚠️ 這個判斷成立的前提是「發掉落的路徑都會設 _lootMobInfo」。上游那套統計式離線結算
    //   (js/27) 不設，但它自 v3.7.94 起已被上游從 index.html 移除、我方也沒載入；
    //   哪天它被加回來，這裡要一起重驗（否則離線掉落會被當成非擊殺、繞過金卡條件）——
    //   docs/offline.md 的「js/27 加回來要重測」清單裡有列。
    function nonKillAncOk() {
        if (typeof _lootMobInfo !== 'undefined' && _lootMobInfo) return false;
        return catDone(_gainId);
    }

    if (typeof window.gainItem === 'function' && !window.gainItem.__afkAncDrop) {
        var _origGain = window.gainItem;
        window.gainItem = function (id) {
            var prev = _gainId;
            _gainId = id;
            try { return _origGain.apply(this, arguments); } finally { _gainId = prev; }
        };
        window.gainItem.__afkAncDrop = true;
    }

    // ── 來源③：製作／精煉時，把被當成本體吃掉的那件裝備的詞綴帶到成品 ──────
    // 上游只替**祝福**開了這條旁路（js/14 consumeMaterialById 累加 _craftBlessCount → doCraft
    //   讓前幾件成品強制祝福），遠古系沒有 → 成品是 gainItem 全新生的、anc 空的。於是
    //   「太初 祝福的 冰之女王的耳環 Lv0」精煉成 Lv1 後**祝福留著、太初不見**（玩家回報，已重現）。
    //   遠古系在我方是上面兩個來源的正常產出、不是絕版遺產，升級就蒸發＝逼玩家永遠停在 Lv0。
    // 範圍＝**配方裡 cnt=1 的裝備類材料**（全掃 103 條符合）。刻意不限縮成「id 帶 _0/_1 的升級鏈」
    //   （那只有 36 條）——武官雙手劍→真．冥皇執行劍、黑暗鋼爪→銀光鋼爪…語意一樣是升級，
    //   漏掉會生出「耳環會留、其他不留」的不一致；而這遊戲沒有「拿裝備純粹湊數」的配方，
    //   放寬到 103 條不會變成洗詞綴管道。
    // 🚨 要watch**整條遞迴展開**的配方，不能只看最上層那一層：doCraft 缺中間物時會先跑 ensureMaterial
    //   自動補製（js/14:1122），本體是在那裡面被吃掉的。只 watch 最上層＝「冰之女王的耳環 Lv0 一次做到
    //   Lv8」時，被吃掉的是 Lv0（在 ensureMaterial 裡）而最上層只 watch 到 Lv7 → 認不到、太初蒸發；
    //   一階一階手動做卻會保留（每次的本體都在最上層）——**同一件事做法不同結果不同**，玩家回報的正是這個。
    //   祝福沒事是因為上游的 _craftBlessCount 是全域計數、ensureMaterial 那幾層也照樣累加。
    // 中間物是 ensureMaterial 用 forceNormal 生的白板、不會走 rollAffixesNew → _carry 不會在半路被消費掉，
    //   一路留到最後那幾件成品，與祝福同口徑（吃到幾件帶詞綴的本體，前幾件成品就帶）。
    // 🚨 **四種詞綴平級、不可「取較高階」**：applyAncStats(js/08) 是永恆傷害+4／不朽命中+4／
    //   太初魔傷+2＝三種風格不是三個等級，TIER_WEIGHTS 也各 25%。別被 ancientSortRank(js/10)
    //   的名字騙了，那支只是背包**排序**用（第一版就是這樣寫成比大小的）。比大小的後果是
    //   玩家的太初被隨機換成永恆＝詞綴照樣被洗掉，正是這段要防的事。
    var _watch = null;   // 本次製作要盯的「本體」id 清單；null＝不在製作中
    var _carry = [];     // 這次實際吃掉的本體身上的遠古系詞綴（依消耗順序）

    function isGear(id) {
        if (typeof DB === 'undefined' || !DB.items) return false;
        var d = DB.items[id];
        return !!d && (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc');
    }
    // 該 id 目前在背包＋倉庫的所有堆疊：uid → { cnt, anc }
    function snapStacks(id) {
        var m = {}, i, it;
        try {
            var inv = (typeof player !== 'undefined' && player && player.inv) || [];
            for (i = 0; i < inv.length; i++) { it = inv[i]; if (it && it.id === id && it.uid != null) m[it.uid] = { cnt: it.cnt || 1, anc: it.anc || false }; }
        } catch (e) {}
        try {
            var w = (typeof loadWarehouse === 'function') ? loadWarehouse() : null;
            var wi = (w && w.items) || [];
            // ⚠ 背包與倉庫可能出現同一個 uid（玩家存檔實際存在這種損壞）→ 前綴分開記，不要互相蓋掉
            for (i = 0; i < wi.length; i++) { it = wi[i]; if (it && it.id === id && it.uid != null) m['w:' + it.uid] = { cnt: it.cnt || 1, anc: it.anc || false }; }
        } catch (e) {}
        return m;
    }
    // 認「實際被吃掉的是哪幾件」用 diff，**刻意不複製核心那套白板/低強化優先的挑選排序**
    //   （js/14:1025 與 whConsumeId 各一份，權重含 en/anc/bless/attr/seteff）——照抄等於多一份
    //   會跟上游走鐘的規則；diff 則是上游怎麼挑、我們就怎麼認。
    if (typeof window.consumeMaterialById === 'function' && !window.consumeMaterialById.__afkAncDrop) {
        var _origConsume = window.consumeMaterialById;
        window.consumeMaterialById = function (id) {
            if (!_watch || !enabled() || _watch.indexOf(id) < 0) return _origConsume.apply(this, arguments);
            var before = snapStacks(id);
            var ret = _origConsume.apply(this, arguments);
            try {
                var after = snapStacks(id);
                for (var k in before) {
                    var b = before[k], a = after[k];
                    var gone = b.cnt - (a ? a.cnt : 0);
                    if (gone <= 0 || !b.anc) continue;
                    for (var i = 0; i < gone; i++) _carry.push(b.anc);
                }
            } catch (e) {}
            return ret;
        };
        window.consumeMaterialById.__afkAncDrop = true;
    }
    // 展開配方樹收集「這次可能被吃掉的本體」。⚠️ RECIPE_BY_RESULT 是核心 let 宣告＝不在 window 上，用裸名讀
    function collectWatch(rc, out, depth) {
        if (!rc || !rc.req || depth > 24) return;   // depth 上限比照 js/14 ensureMaterial，兼防配方成環
        for (var i = 0; i < rc.req.length; i++) {
            var q = rc.req[i];
            if (!q || !q.id) continue;
            if (q.cnt === 1 && isGear(q.id) && out.indexOf(q.id) < 0) out.push(q.id);   // cnt=1 的裝備類＝本體
            var sub = (typeof RECIPE_BY_RESULT !== 'undefined' && RECIPE_BY_RESULT) ? RECIPE_BY_RESULT[q.id] : null;
            if (sub) collectWatch(sub, out, depth + 1);   // 這個材料自己也是做出來的 → ensureMaterial 會往下吃
        }
    }
    if (typeof window.doCraft === 'function' && !window.doCraft.__afkAncDrop) {
        var _origCraft = window.doCraft;
        window.doCraft = function (npcId, recipeIdx) {
            if (!enabled() || typeof CRAFT_RECIPES === 'undefined') return _origCraft.apply(this, arguments);
            var prevW = _watch, prevC = _carry;
            try {
                var rc = CRAFT_RECIPES[npcId] && CRAFT_RECIPES[npcId][recipeIdx];
                var ids = [];
                try { if (typeof RECIPE_BY_RESULT === 'undefined' || !RECIPE_BY_RESULT) buildRecipeIndex(); } catch (e) {}
                collectWatch(rc, ids, 0);
                _watch = ids; _carry = [];
                return _origCraft.apply(this, arguments);
            } finally { _watch = prevW; _carry = prevC; }
        };
        window.doCraft.__afkAncDrop = true;
    }

    var _origRoll = window.rollAffixesNew;
    window.rollAffixesNew = function (baseChance) {
        var r = _origRoll.apply(this, arguments);
        try {
            // 來源③ 傳承優先：材料本體帶什麼、成品就是什麼。
            //   ⭐ 有傳承就**直接回傳、不擲骰** —— 同檔頭那條「先確認條件才動 lootRng」的紀律：
            //   骰了也會被蓋掉，卻白白吃掉一個 committed RNG 序號、位移之後的掉落。
            //   一次做多件時「件數對件數」發（同祝福）：吃掉幾件帶詞綴的本體，前幾件成品就帶。
            if (enabled() && r && _watch && _carry.length) { r.anc = _carry.shift(); return r; }
            if (enabled() && r && !r.anc && (goldCardMob() || nonKillAncOk())) {   // ⚠️ 先問條件，確定要抽了才動 lootRng（見檔頭）
                var p = Number(baseChance);
                if (!Number.isFinite(p)) p = 0.01;             // 無參呼叫（js/04 血盟掉寶）＝核心預設值
                p = Math.max(0, Math.min(1, p));
                if (p > 0 && lootRng('ancq') < p) r.anc = pickTier(lootRng('anct'));
            }
        } catch (e) { /* 任何意外都當作沒這功能：掉落絕不可因此壞掉 */ }
        return r;
    };
    window.rollAffixesNew.__afkAncDrop = true;

    // 收集冊頁首補一句——玩家正是在這裡決定「卡片要用在哪隻怪」，不講他不會知道金卡多了這個用途。
    if (typeof window.renderCardBook === 'function') {
        var _origBook = window.renderCardBook;
        window.renderCardBook = function () {
            var ret = _origBook.apply(this, arguments);
            if (enabled()) {
                try {
                    var host = document.getElementById('card-book-body');
                    var head = host && host.firstElementChild;
                    if (head && !host.querySelector('.afk-ancdrop-note')) {
                        head.insertAdjacentHTML('afterend',
                            '<div class="afk-ancdrop-note c-ancient text-sm mb-3">收集到金卡的怪，掉落的裝備有機會帶遠古系詞綴。</div>');
                    }
                } catch (e) { /* 說明沒插上不影響功能本體 */ }
            }
            return ret;
        };
    }

    // 裝備收集冊：玩家在這裡決定「要不要把這一類收滿」，不講他不會知道收滿還有這個用途。
    if (typeof window.renderEquipBook === 'function') {
        var _origEqBook = window.renderEquipBook;
        window.renderEquipBook = function () {
            var ret = _origEqBook.apply(this, arguments);
            if (enabled()) {
                try {
                    var host = document.getElementById('equip-book-body');
                    var head = host && host.firstElementChild;
                    var done = typeof _equipBookCat !== 'undefined' && typeof equipCatComplete === 'function' && equipCatComplete(_equipBookCat);
                    if (head && !host.querySelector('.afk-ancdrop-eqnote')) {
                        head.insertAdjacentHTML('afterend', '<div class="afk-ancdrop-eqnote c-ancient text-sm mb-3">'
                            + (done ? '已收集完成：製作或兌換到的這類裝備，有機會是遠古系。' : '收集完成後，製作或兌換到的這類裝備有機會是遠古系。') + '</div>');
                    }
                } catch (e) { /* 說明沒插上不影響功能本體 */ }
            }
            return ret;
        };
    }

    // 製作面板：在「已收集滿」的配方旁標一下，玩家才知道這條做下去可能出遠古（craftActionHtml 是五個製作 NPC 共用的那一段）
    if (typeof window.craftActionHtml === 'function' && !window.craftActionHtml.__afkAncDrop) {
        var _origAct = window.craftActionHtml;
        window.craftActionHtml = function (npcId, idx) {
            var html = _origAct.apply(this, arguments);
            try {
                if (!enabled()) return html;
                var rc = (typeof CRAFT_RECIPES !== 'undefined' && CRAFT_RECIPES[npcId]) ? CRAFT_RECIPES[npcId][idx] : null;
                if (rc && catDone(rc.result)) {
                    // 塞進最外層 <div> 的開頭當第一個子元素；比對不到就原樣返回（上游改了結構＝這個標記自己消失，製作照常）
                    html = html.replace(/^(\s*<div\b[^>]*>)/,
                        '$1<span class="c-ancient text-xs font-bold self-center" title="這個分類已收集完成，做出來有機會帶遠古系詞綴">✦遠古</span>');
                }
            } catch (e) { /* 標記沒加上不影響製作本體 */ }
            return html;
        };
        window.craftActionHtml.__afkAncDrop = true;
    }

    // 試煉面板：跟製作面板同一個道理——玩家站在這裡決定要不要換，不標他不會知道這一件可能出遠古。
    //   三個面板（職業 15/30/45、50 級、傭兵專屬）獎勵的寫法有兩種：前兩者包在
    //   <b class="text-sky-300">名稱</b> 裡，傭兵那份是「獎勵：甲、乙」的純文字 → 兩種各配一個錨點。
    //   錨不到就原樣返回（上游改寫法＝標記自己消失，面板照常用），與製作面板那個標記同一種失效方式。
    var ANC_TAG = '<span class="c-ancient text-xs font-bold" title="這個分類已收集完成，兌換到的有機會帶遠古系詞綴">✦遠古</span>';
    var _trialIds = null;
    function trialRewardIds() {   // 三個面板共用一份：多帶幾個不相干的 id 無害（是靠名字比對到才標）
        if (_trialIds) return _trialIds;
        var out = [];
        try { for (var k in TRIAL_Q) (TRIAL_Q[k].rewards || []).forEach(function (id) { out.push(id); }); } catch (e) {}
        try { for (var c in TRIAL_50_CFG) (TRIAL_50_CFG[c].rewards || []).forEach(function (r) { out.push(r.id || r); }); } catch (e) {}
        return (_trialIds = out);
    }
    function markTrialRewards(html) {
        if (!enabled() || typeof html !== 'string' || !html) return html;
        try {
            var names = {}, any = false;
            trialRewardIds().forEach(function (id) {
                var d = DB.items[id];
                if (d && d.n && !names[d.n] && catDone(id)) { names[d.n] = 1; any = true; }
            });
            if (!any) return html;
            for (var nm in names) {
                var b = '<b class="text-sky-300">' + nm + '</b>';
                if (html.indexOf(b) >= 0) html = html.split(b).join(b + ANC_TAG);
            }
            html = html.replace(/(獎勵：)([^<]+)(<\/div>)/g, function (m, head, list, tail) {
                return head + list.split('、').map(function (s) { return names[s] ? s + ANC_TAG : s; }).join('、') + tail;
            });
        } catch (e) { /* 標記沒加上不影響面板 */ }
        return html;
    }
    ['trialQHTML', 'build50TrialHTML'].forEach(function (fn) {
        if (typeof window[fn] !== 'function' || window[fn].__afkAncDrop) return;
        var o = window[fn];
        window[fn] = function () { return markTrialRewards(o.apply(this, arguments)); };
        window[fn].__afkAncDrop = true;
    });
    // 傭兵專屬任務面板是直接寫 div.innerHTML、不回傳字串 → 跑完再就地改寫。
    // 面板上的按鈕全是 inline onclick，重寫 innerHTML 不會弄丟事件。
    if (typeof window.renderAllyQuestManager === 'function' && !window.renderAllyQuestManager.__afkAncDrop) {
        var _origAllyQ = window.renderAllyQuestManager;
        window.renderAllyQuestManager = function (div) {
            var ret = _origAllyQ.apply(this, arguments);
            try {
                if (div && div.innerHTML) {
                    var next = markTrialRewards(div.innerHTML);
                    if (next !== div.innerHTML) div.innerHTML = next;
                }
            } catch (e) { /* 同上 */ }
            return ret;
        };
        window.renderAllyQuestManager.__afkAncDrop = true;
    }

    console.log('[AFK-ancdrop] hooks OK — 金卡怪掉落／分類收集滿後的非擊殺取得可帶遠古系詞綴。');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-ancdrop.js]', e);
    }

    // ── [M3.3 整併區段：afk-relicaffix.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-relicaffix.js — 重複的遺物會帶詞綴（祝福／遠古系／屬性）
 *
 * 規則：這件遺物**以前拿過**（遺物收集冊已收錄）→ 之後每一件各自獨立擲三次：
 *   ・祝福   50% → 祝福的（不出詛咒的）
 *   ・遠古系 50% → 遠古／永恆／不朽／太初 各 25%
 *   ・屬性   50% → 4 元素 × 5 階＝20 種各 5%，**僅武器遺物**
 * 第一件永遠是白板（＝圖鑑收藏照舊，重複的才有驚喜）。
 *
 * 為什麼要核心補丁：js/08 gainItem 的詞綴分支寫死 `!isRelic(d)`，而那是全遊戲產生詞綴的
 *   唯一入口。從外面包 gainItem 攔不到——等它跑完，物品已依「白板簽章」併進既有那一疊、
 *   掉落訊息也印完了，事後改會改到整疊。故補一個 `window.__afkRelicAffix(d, id)` 鉤子
 *   （apply-core-patches 補丁 11，比照補丁 2 的 __afkTradRollEn）；沒載這支外掛＝原版。
 *
 * 🚨 「第二件」不能在鉤子裡問遺物收集冊 —— gainItem 是先 registerRelicObtained(id)（js/08:105）
 *   才走到詞綴段，鉤子裡 relicDexHas(id) 永遠已經是 true，第一件就會中。所以另外包一層
 *   gainItem，在呼叫原函式**之前**記下當時的收錄狀態。
 *
 * 🚨 屬性只能給武器遺物 —— js/13 loadGame 會把非武器身上的 attr 清掉（v3.0.77 改版的清理）。
 *   給防具/飾品上屬性＝當下看得到、重開就人間蒸發，而且不報錯。
 *
 * 🚨 先確認條件才擲骰 —— 掉落亂數是 committed RNG（lootRng 吃存檔內 player.lootSeq 遞增序號，
 *   防存讀檔重抽），多消耗一個序號會改變**之後所有掉落**。判斷順序必須是「先確認是重複的遺物，
 *   才呼叫 lootRng」，否則光是裝了這支，第一次撿遺物的玩家掉落序列就整個位移。
 *
 * 涵蓋範圍＝所有走 gainItem 的遺物取得（怪物專屬掉落、玩家 NPC 的獨立遺物判定、離線結算——
 *   afk-offline 是 1:1 重放核心 killMob，同一條路 → 線上離線不會分歧）。潘朵拉遺物布告欄用
 *   forceNormal=true 呼叫（且本來就排除已持有的），維持白板，核心補丁那一行已擋掉。
 *
 * 顯示/堆疊/存檔全部沿用核心：getItemFullName 自動加彩色前綴、getItemColor 讓遺物維持海藍名、
 *   itemSig 已含 bless/anc/attr → 帶詞綴的遺物自己一疊，不會跟白板那疊混在一起。
 *   （圖示光暈仍是遺物海藍光：核心 getGlowClass 遺物優先，刻意不改——那是遺物的身分標記。）
 * ========================================================================== */
(function () {
    'use strict';

    var AFFIX_CHANCE = 0.5;   // 祝福／遠古系／屬性各自獨立的附加機率（三者互不排擠）
    var ANC_TIERS = [true, 'eternal', 'immortal', 'primordial'];   // true＝基礎「遠古」；其餘為 js/08 ancName 認得的變體 key。四種平級不是四個等級（見 applyAncStats）
    var ATTR_ELES = ['fr', 'wa', 'wi', 'ea'];   // ATTR_AFFIX 的元素字首（火/水/風/地）
    var ATTR_TIERS = 5;

    if (window.AFK_TOGGLES) AFK_TOGGLES.register({
        id: 'relicaffix', name: '重複遺物帶詞綴', group: '遊戲玩法', def: true,
        desc: '已經收錄進遺物收集冊的遺物，之後再打到的每一件都有機會帶祝福、遠古系或屬性（屬性只出現在武器遺物）'
    });

    function enabled() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('relicaffix'); }

    // 這次 gainItem「開始之前」該遺物是否已收錄；null＝現在不在 gainItem 裡
    var _dupRelic = false;

    function pick(arr, r) { return arr[Math.min(arr.length - 1, Math.floor(r * arr.length))]; }

    window.__afkRelicAffix = function (d, id) {
        if (!enabled() || !_dupRelic) return null;
        if (!d || !d.relic) return null;
        if (d.type !== 'wpn' && d.type !== 'arm' && d.type !== 'acc') return null;   // 蛋等 type:'etc' 的遺物：核心本來就不給詞綴
        if (d.isArrow) return null;   // 箭矢比照核心詞綴分支排除
        try {
            var out = { bless: false, anc: false, attr: false };
            if (lootRng('relicb') < AFFIX_CHANCE) out.bless = true;
            if (lootRng('relica') < AFFIX_CHANCE) out.anc = pick(ANC_TIERS, lootRng('relicat'));
            // 屬性只能存在於武器：給防具/飾品會被 loadGame 清掉（見檔頭）
            if (d.type === 'wpn' && lootRng('relicx') < AFFIX_CHANCE) {
                out.attr = pick(ATTR_ELES, lootRng('relicxe')) + (1 + Math.min(ATTR_TIERS - 1, Math.floor(lootRng('relicxt') * ATTR_TIERS)));
            }
            return out;
        } catch (e) { return null; }   // 任何意外都當作沒這功能：掉落絕不可因此壞掉
    };

    // ⚠️ 缺任何一支就整支停用並印 warn，不可「安靜地永遠不觸發」——這支外掛沒中詞綴時本來就長得跟
    //   原版一模一樣，靠玩家或畫面看不出差別；上游哪天改掉 relicDexHas，沒有這道檢查就會變成
    //   「console 照印 hooks OK、功能其實整支死掉」，而且 smoke 也驗不到（它只看有沒有印 hooks OK）。
    var missing = ['gainItem', 'relicDexHas', 'lootRng'].filter(function (n) { return typeof window[n] !== 'function'; });
    if (missing.length) {
        console.warn('[AFK-relicaffix] 缺少核心函式（' + missing.join(',') + '），重複遺物詞綴停用（遊戲照常運作）。');
        delete window.__afkRelicAffix;
        return;
    }

    // 記下「這件遺物在本次取得之前有沒有收錄過」。gainItem 內部會先 registerRelicObtained，
    // 所以只有在這裡（呼叫原函式之前）問得到真正的答案。
    if (!window.gainItem.__afkRelicAffix) {
        var _origGain = window.gainItem;
        window.gainItem = function (id) {
            var prev = _dupRelic;
            try {
                var d = DB.items[id];
                _dupRelic = !!(d && d.relic && relicDexHas(id));
            } catch (e) { _dupRelic = false; }
            try { return _origGain.apply(this, arguments); } finally { _dupRelic = prev; }
        };
        window.gainItem.__afkRelicAffix = true;
    }

    // 遺物收集冊頁首補一句——玩家正是在這裡看到「這隻已經收了」，不講他不會知道再打還有意義。
    if (typeof window.renderRelicBook === 'function' && !window.renderRelicBook.__afkRelicAffix) {
        var _origBook = window.renderRelicBook;
        window.renderRelicBook = function () {
            var ret = _origBook.apply(this, arguments);
            if (enabled()) {
                try {
                    var host = document.getElementById('relic-book-body');
                    var head = host && host.firstElementChild;
                    if (head && !host.querySelector('.afk-relicaffix-note')) {
                        head.insertAdjacentHTML('afterend',
                            '<div class="afk-relicaffix-note c-relic text-sm mb-3">已收錄的遺物再打到，有機會帶祝福、遠古系或屬性。</div>');
                    }
                } catch (e) { /* 說明沒插上不影響功能本體 */ }
            }
            return ret;
        };
        window.renderRelicBook.__afkRelicAffix = true;
    }

    console.log('[AFK-relicaffix] hooks OK — 已收錄的遺物再取得時可帶祝福／遠古系／屬性詞綴。');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-relicaffix.js]', e);
    }

    // ── [M3.3 整併區段：afk-relicbatch.js] ─────────────────────────────────────
    try {
/* ==========================================================================
 * afk-relicbatch.js — 遺物整理:重複的一次清掉,可以賣金幣或回收換龍鑽
 *
 * 玩家要什麼:「有了更好的遺物,一般的想賣掉換鑽石」。而遺物特別容易堆——它們幾乎都
 *   `noEnhance`、`gachaWeight 0`,只會越打越多;afk-relicaffix 上線後同一件遺物的每個詞綴
 *   組合各自一疊(itemSig 含 bless/anc/attr,js/01),武器最多 210 種組合 → 疊數逼近件數。
 *   真實存檔實測:一位角色背包 187 件遺物 91 疊,而那還是詞綴上線前的存檔。
 *
 * 🚨 每個遺物 id 一定會自動保留最好的 1 件(寫死,不做成選項)。
 *   原因不是保護玩家的收藏,是**布告欄搜尋的抽獎池看的是「你現在背包和身上有沒有」**
 *   (`_ownedRelicIds` 讀 player.inv + player.eq,js/24:1704——不看圖鑑也不看倉庫)。
 *   某個 id 全部清掉 → 它回到抽獎池 → 變成「花一堆遺物換一次搜尋、搜回剛剛丟掉的那件」。
 *   所以清單上直接把那一件標成「保留」且不可選,玩家看得到自己留了什麼。
 *
 * 定價:回收 3 顆龍鑽/件,白板與三詞綴同價。
 *   為什麼是 3(實測,別憑感覺改):唯一的鑽石出口是遺物布告欄搜尋 100 鑽/次、3 欄 × 24h 冷卻
 *   → 每天最多花 300 鑽;龍鑽收購 NPC 實測給 ~80 鑽/天(5 份真實存檔 × 各 2 萬位模擬;
 *   afk-buyercompat 上線後又 +33~47%)。重度玩家掉 16.67 件遺物/天 → 3 顆/件 = 50 鑽/天
 *   = NPC 管道的 0.63×、每日上限的 17%:是有感的被動保底,但蓋不過 NPC。
 *   5 顆/件會變成 83 鑽/天 → 直接打平 NPC,那條管道就沒意義了,所以 3 是唯一站得住的整數。
 * ❌ 刻意不依詞綴數階梯定價:詞綴是我方外掛自己加的,拿它當定價基礎＝用自己的規則替自己的
 *   規則背書,而且會變成「洗詞綴賺鑽」的誘因。金幣那邊已經有核心的 ×10 了(getSellPrice)。
 *
 * 賣金幣走核心 getSellPrice(js/10:1811),我們一個數字都沒定:定價 30% × 每種詞綴 ×10(屬性疊在祝福/遠古上只算 ×1.5,且最多加 100 萬)。
 *   所以帶詞綴的賣金幣遠比換鑽划算(三詞綴 300 萬金 vs 3 顆鑽),白板才適合回收——
 *   這個取捨是核心既有的定價造成的,面板把兩個數字並排讓玩家自己挑。
 *
 * 🚨 龍鑽在潘朵拉那份**跨角色共用資料**(js/24,與角色存檔不同份)。動了就要對帳:
 *   加鑽 → 消耗物品 → 存檔;任何一步失敗就整串退回去(含把鑽石扣回來)。順序照 afk-dograce:
 *   **先加鑽**,萬一中途整個分頁掛掉,玩家是「拿了鑽石但東西還在」而不是「東西沒了什麼都沒拿」。
 *
 * 不做逐件「換龍鑽」按鈕:那顆會長在 js/10 openModal 的 `#modal-actions`,而那正是
 *   afk-sellguard 存在的理由(手機點兩下裝備、第二下落在販賣鈕上,實測賣掉過玩家的斗篷);
 *   何況疊數逼近件數時逐件按等於要按幾百次,根本沒解決玩家的痛點。
 *
 * 優雅降級:缺 player / DB / isRelic / getSellPrice 就 console.warn 後安靜停用。
 *   龍鑽 API(pandoraGetSharedDiamonds / pandoraAdjustSharedDiamonds)不在時**只收起換鑽那顆鈕**,
 *   賣金幣照常可用。
 * 掛接:遺物收集冊頁首 ＋ 自動化分頁的「🔌 外掛」列;排在 afk-relicaffix 之後(它也包
 *   renderRelicBook,我方後包＝在最外層,插入點不會被它的說明行擠掉)。
 * ========================================================================== */
(function () {
  'use strict';

  var DIA_PER_RELIC = 3;   // 每件遺物回收給幾顆龍鑽(依據見檔頭;要改先讀那段)
  var KEEP_PER_ID = 1;     // 每個遺物 id 至少留幾件(寫死,不做選項;原因見檔頭)

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'relicbatch', name: '遺物整理', group: '遊戲介面', def: true,
      desc: '重複的遺物一次清掉，可以賣金幣或回收換龍鑽；每個遺物一定會留最好的一件'
    });
  }
  function on() {
    try { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('relicbatch'); } catch (e) { return true; }
  }

  // ── 小工具 ────────────────────────────────────────────────
  // ⚠️ player 是 js/01 的 `let player`、DB 是 `const DB`——都不在 window 上,一律裸名 + typeof 探
  function P() { return (typeof player !== 'undefined') ? player : null; }
  function ITEMS() { try { return DB.items; } catch (e) { return null; } }
  function loaded() { var p = P(); return !!(p && p.cls); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function isRelicId(id) {
    try { var d = ITEMS()[id]; return !!(d && typeof isRelic === 'function' && isRelic(d)); } catch (e) { return false; }
  }
  function fullNameHtml(it) {
    try {
      var h = getItemFullName(it);
      return String(h).replace(/\s*\(\d+\)\s*(<\/[^>]+>)?\s*$/, '$1');   // 核心全名尾巴帶整疊數量,數量我們自己顯示
    } catch (e) {}
    try { return esc(ITEMS()[it.id].n); } catch (e) { return esc(it.id); }
  }
  function iconOf(d) { try { return getIconUrl(d); } catch (e) { return (d && d.img) || ''; } }

  // 詞綴分數:三種各算 1(白板 0 ～ 三詞綴 3)。用來決定「保留哪一件」與清單排序。
  function affixScore(it) {
    var s = 0;
    if (it.bless === true) s++;
    if (it.anc) s++;
    if (it.attr) s++;
    return s;
  }
  function variantKey(it) {
    return (it.bless === true ? 'B' : '') + '|' + (it.anc || '') + '|' + (it.attr || '') + '|' + (Math.floor(Number(it.en) || 0));
  }
  function affixPills(it) {
    var out = '';
    if (it.bless === true) out += '<i class="rb-pill rb-pill-bless">祝福</i>';
    if (it.anc) out += '<i class="rb-pill rb-pill-anc">遠古系</i>';
    if (it.attr) out += '<i class="rb-pill rb-pill-attr">屬性</i>';
    return out;
  }
  function sellPriceOf(it) { try { return Math.max(0, Math.floor(getSellPrice(it) || 0)); } catch (e) { return 0; } }
  function entryCnt(it) {
    var n = Math.floor(Number(it && it.cnt));
    return (isFinite(n) && n >= 1) ? n : 1;
  }

  function warehouseItems() {
    try {
      if (typeof loadWarehouse !== 'function') return [];
      var w = loadWarehouse();
      return (w && Array.isArray(w.items)) ? w.items : [];
    } catch (e) { return []; }
  }

  // ── 龍鑽(潘朵拉共用資料) ──────────────────────────────────
  function diaReady() {
    return typeof window.pandoraGetSharedDiamonds === 'function' && typeof window.pandoraAdjustSharedDiamonds === 'function';
  }
  function diaBalance() {
    if (!diaReady()) return 0;
    var n = Number(window.pandoraGetSharedDiamonds());
    return isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  }
  function diaAdjust(delta) {
    if (!diaReady()) return { ok: false, error: '龍之鑽石系統未就緒。' };
    var r = window.pandoraAdjustSharedDiamonds(delta) || {};
    if (r.ok) return { ok: true };
    return { ok: false, error: r.error || (r.busy ? '共用資料忙碌中，請稍後再試。' : '龍之鑽石異動失敗。') };
  }
  // 動過共用鑽石就得確認角色存檔真的落盤,否則兩份資料不同步。saveGame 回非 true 一律當沒成功。
  function persistOk() {
    try { return typeof saveGame === 'function' && saveGame() === true; }
    catch (e) { console.warn('[AFK-relicbatch] saveGame failed', e); return false; }
  }

  // ── 掃描:把背包＋倉庫的遺物依 id 分組、組內依詞綴分列 ──────
  var groups = [];      // [{ id, def, name, icon, total, locked, keepKey, variants:[...] , expanded }]
  var sel = Object.create(null);   // rowKey('id::variantKey') -> true
  var filter = 'avail';
  var search = '';

  function scan() {
    var p = P(), items = ITEMS();
    groups = [];
    if (!p || !items) return;
    var byId = Object.create(null);

    function add(it, source) {
      if (!it || !it.id || !isRelicId(it.id)) return;
      if (it.lock) { (byId[it.id] = byId[it.id] || newGroup(it.id)).locked += entryCnt(it); return; }   // 上鎖的只計數、不列入
      var g = byId[it.id] = byId[it.id] || newGroup(it.id);
      var k = variantKey(it);
      var v = g.vmap[k];
      if (!v) {
        v = g.vmap[k] = { key: k, sample: it, cnt: 0, inv: 0, wh: 0, score: affixScore(it), gold: sellPriceOf(it) };
        g.variants.push(v);
      }
      var n = entryCnt(it);
      v.cnt += n;
      if (source === 'warehouse') v.wh += n; else v.inv += n;
      g.total += n;
    }
    function newGroup(id) {
      var d = items[id];
      return { id: id, def: d, name: (d && d.n) || id, icon: iconOf(d), total: 0, locked: 0, vmap: Object.create(null), variants: [], keepKey: null, expanded: false };
    }

    (Array.isArray(p.inv) ? p.inv : []).forEach(function (it) { add(it, 'inventory'); });
    warehouseItems().forEach(function (it) { add(it, 'warehouse'); });

    for (var id in byId) {
      var g = byId[id];
      if (!g.total) continue;                         // 只有上鎖的 → 整組不列
      g.variants.sort(function (a, b) {               // 好的排前面:詞綴多 → 賣價高 → key 穩定
        return (b.score - a.score) || (b.gold - a.gold) || (a.key < b.key ? -1 : 1);
      });
      g.keepKey = g.variants[0].key;                  // 自動保留最好的那一件
      g.variants.forEach(function (v) { v.avail = v.cnt - (v.key === g.keepKey ? KEEP_PER_ID : 0); });
      g.availTotal = g.variants.reduce(function (s, v) { return s + Math.max(0, v.avail); }, 0);
      delete g.vmap;
      groups.push(g);
    }
    groups.sort(function (a, b) { return (b.availTotal - a.availTotal) || (a.name < b.name ? -1 : 1); });
  }

  function rowKey(gid, vkey) { return gid + '::' + vkey; }
  function visibleGroups() {
    var q = search.trim();
    return groups.filter(function (g) {
      if (q && String(g.name).indexOf(q) < 0) return false;
      if (filter === 'all') return true;
      if (filter === 'avail') return g.availTotal > 0;
      if (filter === 'plain') return g.variants.some(function (v) { return v.score === 0 && v.avail > 0; });
      if (filter === 'affix') return g.variants.some(function (v) { return v.score > 0 && v.avail > 0; });
      return true;
    });
  }
  function selectableRows(g) {
    return g.variants.filter(function (v) { return v.avail > 0; });
  }
  function selTotals() {
    var n = 0, gold = 0;
    groups.forEach(function (g) {
      g.variants.forEach(function (v) {
        if (v.avail > 0 && sel[rowKey(g.id, v.key)]) { n += v.avail; gold += v.avail * v.gold; }
      });
    });
    return { n: n, gold: gold, dia: n * DIA_PER_RELIC };
  }

  // ── 版面 ──────────────────────────────────────────────────
  var layer = null, searchTimer = null;

  function build() {
    var m = document.createElement('div');
    m.id = 'rb-modal';
    m.innerHTML =
      '<div class="rb-box">' +
        '<div class="rb-head">' +
          '<div class="rb-title">🏺 遺物整理</div>' +
          '<div class="rb-bal" id="rb-bal"></div>' +
          '<button id="rb-x" class="rb-x" type="button" aria-label="關閉">✕</button>' +
        '</div>' +
        '<div class="rb-tools">' +
          '<input id="rb-search" class="rb-search" type="search" placeholder="搜尋遺物名稱…" autocomplete="off">' +
          '<div class="rb-chips" id="rb-chips">' +
            '<button class="rb-chip is-on" data-f="avail" type="button">可整理</button>' +
            '<button class="rb-chip" data-f="plain" type="button">白板</button>' +
            '<button class="rb-chip" data-f="affix" type="button">有詞綴</button>' +
            '<button class="rb-chip" data-f="all" type="button">全部</button>' +
          '</div>' +
        '</div>' +
        '<div class="rb-note">每個遺物會自動留最好的 1 件，標「保留」的那列不會被清掉。</div>' +
        '<div class="rb-acts">' +
          '<button id="rb-all" class="rb-mini" type="button">全選</button>' +
          '<button id="rb-plain" class="rb-mini" type="button">只選白板</button>' +
          '<button id="rb-none" class="rb-mini" type="button">取消選取</button>' +
        '</div>' +
        '<div id="rb-list" class="rb-list"></div>' +
        '<div class="rb-foot">' +
          '<div class="rb-sum" id="rb-sum"></div>' +
          '<div class="rb-btns">' +
            '<button id="rb-sell" class="rb-go rb-go-gold" type="button" disabled>賣出換金幣</button>' +
            '<button id="rb-dia" class="rb-go rb-go-dia" type="button" disabled>回收換龍鑽</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);

    m.addEventListener('click', function (e) { if (e.target === m) close(); });
    document.getElementById('rb-x').addEventListener('click', close);
    document.getElementById('rb-sell').addEventListener('click', function () { runAction('gold'); });
    document.getElementById('rb-dia').addEventListener('click', function () { runAction('dia'); });

    document.getElementById('rb-all').addEventListener('click', function () {
      visibleGroups().forEach(function (g) { selectableRows(g).forEach(function (v) { sel[rowKey(g.id, v.key)] = true; }); });
      render();
    });
    document.getElementById('rb-plain').addEventListener('click', function () {
      sel = Object.create(null);
      visibleGroups().forEach(function (g) {
        selectableRows(g).forEach(function (v) { if (v.score === 0) sel[rowKey(g.id, v.key)] = true; });
      });
      render();
    });
    document.getElementById('rb-none').addEventListener('click', function () { sel = Object.create(null); render(); });

    document.getElementById('rb-chips').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.rb-chip') : null;
      if (!b) return;
      filter = b.dataset.f;
      render();
    });

    var s = document.getElementById('rb-search');
    s.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        search = s.value || '';
        var lv = document.getElementById('rb-list'); if (lv) lv.scrollTop = 0;
        render();
      }, 150);
    });

    // 事件委派:展開/收合整組、切換單列勾選
    document.getElementById('rb-list').addEventListener('click', function (e) {
      var head = e.target.closest ? e.target.closest('.rb-g-head') : null;
      if (head) {
        var g0 = groups.filter(function (x) { return x.id === head.dataset.id; })[0];
        if (g0) { g0.expanded = !g0.expanded; render(); }
        return;
      }
      var row = e.target.closest ? e.target.closest('.rb-v[data-k]') : null;
      if (!row) return;
      var k = row.dataset.k;
      if (sel[k]) delete sel[k]; else sel[k] = true;
      render();
    });
  }

  function render() {
    var host = document.getElementById('rb-list');
    if (!host) return;
    var chips = document.querySelectorAll('#rb-chips .rb-chip');
    for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('is-on', chips[i].dataset.f === filter);

    var vis = visibleGroups();
    if (!vis.length) {
      host.innerHTML = '<div class="rb-empty">' +
        (groups.length ? '沒有符合的遺物。' : '背包和倉庫裡沒有可整理的遺物。') + '</div>';
    } else {
      host.innerHTML = vis.map(renderGroup).join('');
    }

    var t = selTotals();
    var sum = document.getElementById('rb-sum');
    if (sum) {
      sum.innerHTML = t.n
        ? '已選 <b>' + t.n + '</b> 件　<span class="rb-gold">💰 ' + t.gold.toLocaleString() + '</span>　<span class="rb-dia">🔷 ' + t.dia + '</span>'
        : '<span class="rb-dim">點一列來選取</span>';
    }
    var bd = document.getElementById('rb-dia'), bs = document.getElementById('rb-sell');
    if (bs) bs.disabled = !t.n;
    if (bd) { bd.disabled = !t.n; bd.style.display = diaReady() ? '' : 'none'; }
    var bal = document.getElementById('rb-bal');
    if (bal) bal.innerHTML = diaReady() ? '🔷 <b>' + diaBalance().toLocaleString() + '</b>' : '';
  }

  function renderGroup(g) {
    var picked = selectableRows(g).filter(function (v) { return sel[rowKey(g.id, v.key)]; })
                                  .reduce(function (s, v) { return s + v.avail; }, 0);
    var head =
      '<div class="rb-g-head' + (g.expanded ? ' is-open' : '') + '" data-id="' + esc(g.id) + '">' +
        '<img class="rb-ico" src="' + esc(g.icon) + '" alt="" onerror="this.style.visibility=\'hidden\'">' +
        '<div class="rb-g-main">' +
          '<div class="rb-g-name">' + esc(g.name) + '</div>' +
          '<div class="rb-g-sub">共 ' + g.total + ' 件' +
            (g.availTotal ? '　可整理 <b>' + g.availTotal + '</b>' : '　<span class="rb-dim">只有保留的那件</span>') +
            (g.locked ? '　<span class="rb-lockdim">🔒 ' + g.locked + '</span>' : '') +
          '</div>' +
        '</div>' +
        (picked ? '<span class="rb-count">已選 ' + picked + '</span>' : '') +
        '<span class="rb-caret">' + (g.expanded ? '▾' : '▸') + '</span>' +
      '</div>';
    if (!g.expanded) return '<div class="rb-g">' + head + '</div>';

    var rows = g.variants.map(function (v) {
      var keep = (v.key === g.keepKey);
      var k = rowKey(g.id, v.key);
      var isSel = v.avail > 0 && !!sel[k];
      var srcTxt = [];
      if (v.inv) srcTxt.push('背包 ' + v.inv);
      if (v.wh) srcTxt.push('倉庫 ' + v.wh);
      return '<div class="rb-v' + (isSel ? ' is-sel' : '') + (v.avail > 0 ? '' : ' is-keep') + '"' +
             (v.avail > 0 ? ' data-k="' + esc(k) + '"' : '') + '>' +
        '<span class="rb-ck' + (isSel ? ' on' : '') + '">' + (v.avail > 0 ? (isSel ? '✓' : '') : '🔒') + '</span>' +
        '<span class="rb-v-name">' + fullNameHtml(v.sample) + affixPills(v.sample) + '</span>' +
        '<span class="rb-v-src">' + esc(srcTxt.join('・')) + '</span>' +
        '<span class="rb-v-n">' +
          (keep && v.cnt > v.avail ? '<i class="rb-pill rb-pill-keep">保留 1</i>' : '') +
          (v.avail > 0 ? '<b>' + v.avail + '</b> 件' : '') +
        '</span>' +
        // 整列都被保留(avail 0)就不印價格——那是「拿不到的錢」,寫出來只會誤導
        (v.avail > 0
          ? '<span class="rb-v-price"><i class="rb-gold">💰 ' + (v.gold * v.avail).toLocaleString() + '</i>' +
            (diaReady() ? '<i class="rb-dia">🔷 ' + (v.avail * DIA_PER_RELIC) + '</i>' : '') + '</span>'
          : '<span class="rb-v-price"></span>') +
      '</div>';
    }).join('');
    return '<div class="rb-g is-open">' + head + '<div class="rb-vs">' + rows + '</div></div>';
  }

  // ── 執行 ──────────────────────────────────────────────────
  // 依「目前選取」重新從實際資料取件(不用畫面上的快照),回傳 { ok, taken, gold, restore }
  function consumeSelected() {
    var p = P();
    if (!p || !Array.isArray(p.inv)) return { ok: false, error: '角色資料尚未就緒。' };

    var want = Object.create(null);   // id\0vkey -> 還要拿幾件
    var goldSum = 0, takenTotal = 0;
    groups.forEach(function (g) {
      g.variants.forEach(function (v) {
        if (v.avail > 0 && sel[rowKey(g.id, v.key)]) want[rowKey(g.id, v.key)] = v.avail;
      });
    });

    var invSnap = p.inv.map(function (it) { return it; });
    var invCnt = p.inv.map(entryCnt);
    var whBefore = null;

    // 背包
    var removeInv = [];
    for (var i = 0; i < p.inv.length; i++) {
      var it = p.inv[i];
      if (!it || it.lock || !isRelicId(it.id)) continue;
      var k = rowKey(it.id, variantKey(it));
      if (!want[k]) continue;
      var take = Math.min(entryCnt(it), want[k]);
      if (take <= 0) continue;
      want[k] -= take; takenTotal += take; goldSum += take * sellPriceOf(it);
      var left = entryCnt(it) - take;
      if (left <= 0) removeInv.push(it); else it.cnt = left;
    }
    if (removeInv.length) p.inv = p.inv.filter(function (x) { return removeInv.indexOf(x) < 0; });

    // 倉庫(整份讀出→改→寫回,失敗就整串放棄)
    var needWh = false;
    for (var kk in want) { if (want[kk] > 0) { needWh = true; break; } }
    if (needWh) {
      var w = null;
      try { w = (typeof loadWarehouse === 'function') ? loadWarehouse() : null; } catch (e) {}
      if (!w || !Array.isArray(w.items)) { restoreInv(); return { ok: false, error: '讀不到倉庫資料，請重開視窗再試。' }; }
      whBefore = JSON.parse(JSON.stringify(w));
      var removeWh = [];
      for (var j = 0; j < w.items.length; j++) {
        var wi = w.items[j];
        if (!wi || wi.lock || !isRelicId(wi.id)) continue;
        var wk = rowKey(wi.id, variantKey(wi));
        if (!want[wk]) continue;
        var wtake = Math.min(entryCnt(wi), want[wk]);
        if (wtake <= 0) continue;
        want[wk] -= wtake; takenTotal += wtake; goldSum += wtake * sellPriceOf(wi);
        var wleft = entryCnt(wi) - wtake;
        if (wleft <= 0) removeWh.push(wi); else wi.cnt = wleft;
      }
      if (removeWh.length) w.items = w.items.filter(function (x) { return removeWh.indexOf(x) < 0; });
      var okw = false;
      try { okw = (typeof saveWarehouse === 'function') && saveWarehouse(w) !== false; } catch (e) { okw = false; }
      if (!okw) { restoreInv(); return { ok: false, error: '倉庫寫入失敗，什麼都沒有變動。' }; }
    }

    function restoreInv() {
      p.inv = invSnap;
      for (var z = 0; z < invSnap.length; z++) invSnap[z].cnt = invCnt[z];
    }
    function restoreAll() {
      restoreInv();
      if (whBefore) {
        try { if (typeof loadWarehouse === 'function') loadWarehouse(); } catch (e) {}   // 先重讀,讓 js/12 的 uid 快照跟上(同 js/24 的回滾註解)
        try { if (typeof saveWarehouse === 'function') saveWarehouse(whBefore); } catch (e) {}
      }
    }
    return { ok: true, taken: takenTotal, gold: goldSum, restore: restoreAll };
  }

  function runAction(mode) {
    if (!loaded()) return;
    var t = selTotals();
    if (!t.n) return;
    if (mode === 'dia' && !diaReady()) return;

    var msg = mode === 'dia'
      ? '回收 ' + t.n + ' 件遺物，換 ' + t.dia + ' 顆龍之鑽石？'
      : '賣出 ' + t.n + ' 件遺物，換 ' + t.gold.toLocaleString() + ' 金幣？';
    var go = function () { doAction(mode); };
    if (window.AFK_UI && typeof AFK_UI.confirm === 'function') {
      AFK_UI.confirm({ title: mode === 'dia' ? '回收換龍鑽' : '賣出換金幣', message: msg + '\n交出去就拿不回來。', okText: '確定', cancelText: '取消', danger: true, onOk: go });
    } else if (typeof confirm === 'function') {
      if (confirm(msg + ' 交出去就拿不回來。')) go();
    } else { go(); }
  }

  function doAction(mode) {
    var t = selTotals();
    var p = P();
    if (!p || !t.n) return;

    // 🚨 先加鑽再消耗:萬一中途整個分頁掛掉,玩家是「拿了鑽石但東西還在」,而不是「東西沒了卻什麼都沒拿」。
    var diaGiven = 0;
    if (mode === 'dia') {
      var r = diaAdjust(t.dia);
      if (!r.ok) { toast(r.error || '龍之鑽石異動失敗。', true); return; }
      diaGiven = t.dia;
    }

    var res = consumeSelected();
    if (!res.ok) {
      if (diaGiven) diaAdjust(-diaGiven);
      toast(res.error || '整理失敗，什麼都沒有變動。', true);
      return;
    }

    var goldBefore = Math.max(0, Math.floor(Number(p.gold) || 0));
    if (mode === 'gold') p.gold = goldBefore + res.gold;

    if (!persistOk()) {   // 存檔沒落盤 → 整串退回去(鑽石也要扣回來,否則兩份資料不同步)
      if (mode === 'gold') p.gold = goldBefore;
      res.restore();
      if (diaGiven) diaAdjust(-diaGiven);
      toast('存檔失敗，什麼都沒有變動。', true);
      return;
    }

    sel = Object.create(null);
    try { if (typeof renderTabs === 'function') renderTabs(true); } catch (e) {}
    try { if (typeof updateUI === 'function') updateUI(); } catch (e) {}
    toast(mode === 'dia'
      ? '整理了 ' + res.taken + ' 件遺物，獲得龍之鑽石 × ' + diaGiven + '。'
      : '整理了 ' + res.taken + ' 件遺物，獲得 ' + res.gold.toLocaleString() + ' 金幣。');
    scan();
    render();
  }

  function toast(text, bad) {
    try {
      if (typeof logSys === 'function') {
        logSys('<span class="' + (bad ? 'text-red-400' : 'text-amber-300') + '">' + esc(text) + '</span>');
        return;
      }
    } catch (e) {}
    try { console.log('[AFK-relicbatch] ' + text); } catch (e) {}
  }

  // ── 開關視窗 ──────────────────────────────────────────────
  function open() {
    if (!on()) return;
    if (!loaded()) return;
    if (!document.getElementById('rb-modal')) { injectCss(); build(); }
    try { if (window.AFK_BANNER) AFK_BANNER.remeasure(); } catch (e) {}
    sel = Object.create(null); filter = 'avail'; search = '';
    var s = document.getElementById('rb-search'); if (s) s.value = '';
    var lv = document.getElementById('rb-list'); if (lv) lv.scrollTop = 0;
    scan();
    document.getElementById('rb-modal').style.display = 'flex';
    render();
    layer = (window.AFK_UI && AFK_UI.openLayer) ? AFK_UI.openLayer(doClose) : null;   // 手機返回鍵 / ESC 可關
  }
  function close() { if (layer && window.AFK_UI) AFK_UI.closeLayer(layer); else doClose(); }
  function doClose() {
    layer = null;
    var m = document.getElementById('rb-modal');
    if (m) m.style.display = 'none';
  }

  // ── 入口 ①:遺物收集冊頁首 ────────────────────────────────
  function hookRelicBook() {
    if (typeof window.renderRelicBook !== 'function' || window.renderRelicBook.__afkRelicBatch) return false;
    var orig = window.renderRelicBook;
    window.renderRelicBook = function () {
      var ret = orig.apply(this, arguments);
      if (on()) {
        try {
          var host = document.getElementById('relic-book-body');
          if (host && !host.querySelector('#rb-open')) {
            var b = document.createElement('button');
            b.id = 'rb-open'; b.type = 'button'; b.className = 'rb-open';
            b.innerHTML = '🧹 整理重複遺物';
            b.addEventListener('click', open);
            host.insertBefore(b, host.firstChild);
          }
        } catch (e) { /* 入口沒插上不影響功能本體 */ }
      }
      return ret;
    };
    window.renderRelicBook.__afkRelicBatch = true;
    return true;
  }

  // ── 入口 ②:自動化分頁的「🔌 外掛」列(沿用 afk-training / afk-dex 的共用列) ──
  function injectAutoNav() {
    var panel = document.getElementById('tab-automation');
    if (!panel) return false;
    if (document.getElementById('m-afk-nav-relicbatch')) return true;
    var row = document.getElementById('m-afk-navrow');
    if (!row) {
      row = document.createElement('div');
      row.id = 'm-afk-navrow';
      row.className = 'bg-slate-800 p-3 rounded-lg border border-slate-700';
      row.innerHTML = '<div class="text-sm text-amber-400 mb-2 border-b border-slate-700 pb-1 font-bold">🔌 外掛</div>' +
        '<div id="m-afk-navrow-btns" style="display:flex;gap:8px;flex-wrap:wrap;"></div>';
      panel.appendChild(row);
    }
    var b = document.createElement('button');
    b.id = 'm-afk-nav-relicbatch'; b.type = 'button';
    b.className = 'btn py-2 text-sm bg-slate-700 hover:bg-slate-600 border-slate-500';
    b.style.width = '100%'; b.style.marginTop = '8px';
    b.textContent = '🏺 遺物整理';
    b.addEventListener('click', open);
    row.appendChild(b);
    return true;
  }

  // ── CSS ───────────────────────────────────────────────────
  function injectCss() {
    if (document.getElementById('rb-css')) return;
    var st = document.createElement('style');
    st.id = 'rb-css';
    st.textContent = [
      /* 遺物收集冊頁首那顆入口鈕 */
      '.rb-open{display:block;width:100%;margin:0 0 12px;padding:9px 12px;border:1px solid #0e7490;border-radius:9px;',
      '  background:linear-gradient(135deg,#0b3b4f,#0e5a70);color:#a5f3fc;font-weight:800;font-size:14px;cursor:pointer;',
      '  font-family:inherit;transition:filter .12s;}',
      '.rb-open:hover{filter:brightness(1.18)}',
      /* 視窗外框:頂端讓開橫幅(--orig-bar-h 由 afk-banner 量;沒人設時 0 剛好正確) */
      '#rb-modal{position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:9700;background:rgba(2,6,23,.72);',
      '  display:none;align-items:center;justify-content:center;padding:14px;}',
      '.rb-box{width:min(720px,96vw);display:flex;flex-direction:column;',
      '  height:min(calc((100vh - var(--orig-bar-h,0px) - var(--m-nav-h,0px)) * .92),820px);',
      '  height:min(calc((100dvh - var(--orig-bar-h,0px) - var(--m-nav-h,0px)) * .92),820px);',
      '  background:#0b1220;border:2px solid #0e7490;border-radius:14px;overflow:hidden;',
      '  box-shadow:0 22px 60px rgba(0,0,0,.75);color:#e2e8f0;font-family:inherit;}',
      /* 標題列:沿用遺物收集冊的藍 */
      '.rb-head{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:11px 14px;',
      '  border-bottom:1px solid #155e75;background:linear-gradient(to bottom,#0b2e40,#08222e);}',
      '.rb-title{flex:1;min-width:0;font-size:17px;font-weight:900;color:#38bdf8;',
      '  text-shadow:0 0 6px rgba(56,189,248,.55);letter-spacing:.02em;}',
      '.rb-bal{flex:0 0 auto;font-size:13px;color:#a5f3fc;}',
      '.rb-x{flex:0 0 auto;width:30px;height:30px;border:1px solid #475569;border-radius:7px;background:#1e293b;',
      '  color:#cbd5e1;font-size:14px;line-height:1;cursor:pointer;padding:0;font-family:inherit;}',
      '.rb-x:hover{background:#334155}',
      /* 工具列 */
      '.rb-tools{flex:0 0 auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 14px 8px;}',
      '.rb-search{flex:1;min-width:150px;box-sizing:border-box;background:#0f172a;border:1px solid #334155;',
      '  color:#e2e8f0;border-radius:8px;padding:8px 11px;font-size:15px;font-family:inherit;}',
      '.rb-search:focus{outline:none;border-color:#0e7490}',
      '.rb-chips{display:flex;gap:5px;flex-wrap:wrap}',
      '.rb-chip{padding:6px 11px;border:1px solid #334155;border-radius:999px;background:#0f172a;color:#94a3b8;',
      '  font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;transition:all .12s;}',
      '.rb-chip:hover{border-color:#475569;color:#cbd5e1}',
      '.rb-chip.is-on{background:#0e7490;border-color:#22d3ee;color:#ecfeff}',
      '.rb-note{flex:0 0 auto;padding:0 14px 8px;font-size:12px;color:#7dd3fc;}',
      '.rb-acts{flex:0 0 auto;display:flex;gap:6px;padding:0 14px 9px;border-bottom:1px solid #1e293b;}',
      '.rb-mini{padding:5px 10px;border:1px solid #475569;border-radius:7px;background:#1e293b;color:#cbd5e1;',
      '  font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}',
      '.rb-mini:hover{background:#334155}',
      /* 清單 */
      '.rb-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:9px 10px;}',
      '.rb-empty{padding:44px 16px;text-align:center;color:#64748b;font-size:13px;}',
      '.rb-g{margin-bottom:6px;border:1px solid #1e293b;border-radius:10px;background:#0f172a;overflow:hidden;}',
      '.rb-g.is-open{border-color:#155e75}',
      '.rb-g-head{display:flex;align-items:center;gap:10px;padding:8px 10px;cursor:pointer;transition:background .12s;}',
      '.rb-g-head:hover{background:#14203a}',
      '.rb-ico{flex:0 0 auto;width:38px;height:38px;object-fit:contain;}',
      '.rb-g-main{flex:1;min-width:0}',
      '.rb-g-name{font-size:14px;font-weight:800;color:#38bdf8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.rb-g-sub{font-size:11.5px;color:#94a3b8;margin-top:1px}',
      '.rb-g-sub b{color:#e2e8f0}',
      '.rb-count{flex:0 0 auto;font-size:11px;font-weight:800;color:#0b1220;background:#22d3ee;border-radius:999px;padding:2px 8px;}',
      '.rb-caret{flex:0 0 auto;color:#64748b;font-size:13px;width:12px;text-align:center}',
      '.rb-vs{border-top:1px solid #1e293b;background:#0b1220;padding:4px}',
      /* 詞綴列 */
      '.rb-v{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:8px;cursor:pointer;',
      '  border:1px solid transparent;transition:background .1s,border-color .1s;}',
      '.rb-v:hover{background:#14203a}',
      '.rb-v.is-sel{background:#0c3a45;border-color:#22d3ee}',
      '.rb-v.is-keep{cursor:default;opacity:.62}',
      '.rb-v.is-keep:hover{background:transparent}',
      '.rb-ck{flex:0 0 auto;width:19px;height:19px;border:1px solid #475569;border-radius:5px;background:#0f172a;',
      '  display:flex;align-items:center;justify-content:center;font-size:12px;color:#0b1220;font-weight:900;}',
      '.rb-ck.on{background:#22d3ee;border-color:#22d3ee}',
      '.rb-v-name{flex:1;min-width:0;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rb-v-src{flex:0 0 auto;font-size:10.5px;color:#64748b;white-space:nowrap}',
      '.rb-v-n{flex:0 0 auto;font-size:11.5px;color:#94a3b8;white-space:nowrap}',
      '.rb-v-n b{color:#e2e8f0;font-size:12.5px}',
      '.rb-v-price{flex:0 0 auto;display:flex;flex-direction:column;align-items:flex-end;gap:1px;font-size:10.5px;font-style:normal;min-width:66px}',
      '.rb-v-price i{font-style:normal}',
      '.rb-gold{color:#fbbf24;font-style:normal}',
      '.rb-dia{color:#67e8f9;font-style:normal}',
      '.rb-dim{color:#64748b}',
      '.rb-lockdim{color:#94a3b8}',
      /* 詞綴小標 */
      '.rb-pill{display:inline-block;margin-left:4px;padding:0 5px;border-radius:4px;font-size:9.5px;font-style:normal;',
      '  font-weight:800;line-height:15px;vertical-align:middle;}',
      '.rb-pill-bless{background:#1e3a8a;color:#bfdbfe}',
      '.rb-pill-anc{background:#4c1d95;color:#ddd6fe}',
      '.rb-pill-attr{background:#065f46;color:#a7f3d0}',
      '.rb-pill-keep{background:#334155;color:#e2e8f0;margin:0 5px 0 0}',
      /* 底部 */
      '.rb-foot{flex:0 0 auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px;',
      '  border-top:1px solid #155e75;background:#0a1729;}',
      '.rb-sum{flex:1;min-width:130px;font-size:13px;color:#cbd5e1}',
      '.rb-sum b{color:#f8fafc;font-size:15px}',
      '.rb-btns{display:flex;gap:8px}',
      '.rb-go{padding:9px 15px;border-radius:9px;border:1px solid;font-size:13.5px;font-weight:800;',
      '  cursor:pointer;font-family:inherit;transition:filter .12s;}',
      '.rb-go:disabled{opacity:.38;cursor:not-allowed}',
      '.rb-go:not(:disabled):hover{filter:brightness(1.16)}',
      '.rb-go-gold{border-color:#b45309;background:linear-gradient(135deg,#78350f,#b45309);color:#fef3c7}',
      '.rb-go-dia{border-color:#0891b2;background:linear-gradient(135deg,#0e5a70,#0891b2);color:#ecfeff}',
      /* 手機 */
      '@media(max-width:760px){',
      '  #rb-modal{padding:0}',
      '  .rb-box{width:100vw;border-radius:0;border-left:0;border-right:0;',
      '    height:calc(100vh - var(--orig-bar-h,0px) - var(--m-nav-h,0px));',
      '    height:calc(100dvh - var(--orig-bar-h,0px) - var(--m-nav-h,0px));}',
      '  .rb-v-src{display:none}',
      '  .rb-title{font-size:16px}',
      '  .rb-go{flex:1;padding:11px 10px}',
      '  .rb-btns{width:100%}',
      '}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  // ── 起動 ──────────────────────────────────────────────────
  function init() {
    if (typeof isRelic !== 'function' || typeof getSellPrice !== 'function' || !ITEMS()) {
      console.warn('[AFK-relicbatch] 缺少 isRelic / getSellPrice / DB，遺物整理停用（遊戲照常運作）。');
      return;
    }
    injectCss();
    var okBook = hookRelicBook();
    var tries = 0;
    var t = setInterval(function () {
      var okNav = injectAutoNav();
      if (okNav || ++tries > 40) clearInterval(t);
    }, 250);
    injectAutoNav();
    window.AFK_RELICBATCH = { open: open, close: close };
    console.log('[AFK-relicbatch] hooks OK — 遺物整理（賣金幣／回收換龍鑽 ' + DIA_PER_RELIC + ' 顆・每個遺物自動留 ' + KEEP_PER_ID + ' 件）'
      + (okBook ? '' : '・收集冊入口未掛上'));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-relicbatch.js]', e);
    }

    // ── [M3.3 整併區段：afk-bossavoid.js] ─────────────────────────────────────
    try {
/**
 * afk-bossavoid.js — 只迴避指定頭目：上游的「迴避頭目(瞬移卷軸)」原本全部都躲，改成每張地圖各自挑要躲哪幾隻
 *
 * 為什麼是「借上游的 noAutoTeleport 旗標」而不是自己攔瞬移：
 *   上游決定要不要逃的那行條件是 `mapState.mobs.some(m => m && m.boss && !m.noAutoTeleport)`（js/07 autoActions），
 *   而 `mapState.mobs[i]` 是 `{...DB.mobs[id]}` 展開出來的**實例副本**——在條件跑之前把「玩家沒挑到的王」
 *   暫時標成 noAutoTeleport、跑完立刻還原，上游自己的 .some() 就自然只看得到玩家挑的那幾隻。不必動核心。
 *
 * 為什麼沿用上游的瞬移而不是「讓牠不要生出來」：
 *   瞬移是走上游的 useItem，**「哪些地圖不能傳送」整套守衛由上游自己套用**（行動限制／軍王之室／
 *   傲慢之塔排名 11F 無支配符／遺忘之島…），被擋下就不消耗卷軸。自己做「不出現」則必須維護一張地圖排除
 *   清單，上游每加一個副本就可能漏掉，而漏掉的症狀是安靜的。
 *
 * 資料模型：{ 地圖key: [怪id…] }，**依存檔位(角色)分開**。
 *   某張圖沒有條目或條目是空的 = 那張圖全部迴避 = 上游今天的行為（所以沒設定過的玩家體驗完全不變）。
 *
 * ⚠️ 還原一定要放 finally：mapState.mobs 會被序列化進存檔，殘留的 noAutoTeleport 會被 js/27 的離線收益
 *    估算讀到（它也看這個旗標），變成看不出來的髒資料。
 *
 * ⚠️ DB / mapState / player / currentSlot 都是核心的 const/let，不掛 window：一律裸名存取。
 */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('bossavoid')) return;   // 🎚️ 外掛開關（id 已列在 afk-toggles 內建目錄）

  if (typeof window.autoActions !== 'function' || typeof DB === 'undefined' || !DB.maps || !DB.mobs) {
    try { console.warn('[AFK-bossavoid] 缺核心 autoActions / DB，只迴避指定頭目停用。'); } catch (e) {}
    return;
  }

  var LS_PREFIX = 'afk_bossavoid_';

  // ── 清單 ──────────────────────────────────────────────────────────
  var _slot = -1;          // 已載入的存檔位（-1＝還沒載過）
  var _byMap = null;       // { 地圖key: [怪id…] }
  var _nameMapKey = '';    // 名字集合的快取（場上的怪實例只有 n、沒有 id）
  var _nameSet = null;

  function slotOf() { var n = +currentSlot; return (Number.isInteger(n) && n >= 1) ? n : 0; }

  function load() {
    var s = slotOf();
    if (_slot === s) return _byMap;
    _slot = s; _byMap = null; _nameMapKey = ''; _nameSet = null;
    if (!s) return null;
    try {
      var o = JSON.parse(localStorage.getItem(LS_PREFIX + s) || 'null');
      if (o && typeof o === 'object' && !Array.isArray(o)) _byMap = o;
    } catch (e) {}
    return _byMap;
  }

  function save() {
    var s = slotOf();
    if (!s) return;
    try { localStorage.setItem(LS_PREFIX + s, JSON.stringify(_byMap || {})); } catch (e) {}
    _nameMapKey = ''; _nameSet = null;
  }

  function pickedIds(mapKey) {
    var m = load();
    var a = m && m[mapKey];
    return (a && a.length) ? a : null;
  }

  /** 這張圖玩家挑了哪幾隻（名字集合）；null＝沒挑＝全部迴避 */
  function pickedNames(mapKey) {
    var ids = pickedIds(mapKey);
    if (!ids) return null;
    if (_nameMapKey === mapKey && _nameSet) return _nameSet;
    var set = Object.create(null);
    for (var i = 0; i < ids.length; i++) { var d = DB.mobs[ids[i]]; if (d) set[d.n] = 1; }   // 認不得的 id 忽略：上游改 id 只會讓那一條失效
    _nameMapKey = mapKey; _nameSet = set;
    return set;
  }

  function setPicked(mapKey, ids) {
    load();
    if (!_byMap) _byMap = {};
    if (ids && ids.length) _byMap[mapKey] = ids.slice();
    else delete _byMap[mapKey];   // 空的就不留條目，語意＝回到「全部迴避」
    save();
  }

  // ── 核心掛點 ──────────────────────────────────────────────────────
  var _origAutoActions = window.autoActions;
  window.autoActions = function () {
    var picked = null;
    try {
      var cur = (typeof mapState !== 'undefined' && mapState) ? mapState.current : '';
      if (cur) picked = pickedNames(cur);
    } catch (e) {}
    if (!picked) return _origAutoActions.apply(this, arguments);   // 沒挑＝全部迴避＝上游原行為，完全不介入

    var touched = null;
    try {
      var mobs = mapState.mobs;
      for (var i = 0; i < mobs.length; i++) {
        var m = mobs[i];
        if (!m || !m.boss || m.noAutoTeleport) continue;   // 上游本來就標了不躲的（樓梯／傳送門／卡瑞）不碰
        if (picked[m.n]) continue;                         // 玩家挑了要躲 → 保持原樣，讓上游照常瞬移
        m.noAutoTeleport = true;                           // 沒挑到 → 暫時偽裝成「不該被迴避頭目甩掉」
        (touched || (touched = [])).push(m);
      }
    } catch (e) {}

    try { return _origAutoActions.apply(this, arguments); }
    finally { if (touched) for (var j = 0; j < touched.length; j++) delete touched[j].noAutoTeleport; }
  };

  /**
   * 給 afk-offline 的快速段用。
   * 快速段不跑 autoActions（它自己 1:1 重放瞬移分支，見 afk-offline 的 fastTeleportAwayBoss），
   * 所以上面那招在那裡吃不到，要由它主動問一次。
   * 回 true＝這隻該躲（等同上游今天的行為）。
   */
  function shouldAvoid(m) {
    try {
      if (!m || !m.boss || m.noAutoTeleport) return false;
      var picked = pickedNames((typeof mapState !== 'undefined' && mapState) ? mapState.current : '');
      return !picked || !!picked[m.n];
    } catch (e) { return true; }   // 判斷不出來就照上游原行為（全部躲），不要因為外掛出錯而改變遊戲
  }

  window.AFK_BOSSAVOID = {
    shouldAvoid: shouldAvoid,
    picked: function (mapKey) { var a = pickedIds(mapKey); return a ? a.slice() : []; },
    set: setPicked,
    open: function () { openPanel(); }
  };

  // ── 這張圖有哪些「躲得掉」的頭目 ──────────────────────────────────
  //   帶 noAutoTeleport 的排除：上游對牠們從來就不會瞬移，列出來讓玩家勾等於騙人。
  function bossesOf(mapKey) {
    var out = [];
    try {
      var pool = DB.maps[mapKey];
      if (!Array.isArray(pool)) return out;
      var seen = Object.create(null);
      for (var i = 0; i < pool.length; i++) {
        var id = pool[i], d = DB.mobs[id];
        if (!d || !d.boss || d.noAutoTeleport || seen[id]) continue;
        seen[id] = 1;
        out.push({ id: id, n: d.n, lv: d.lv || 0 });
      }
    } catch (e) {}
    out.sort(function (a, b) { return (a.lv - b.lv) || (a.n < b.n ? -1 : 1); });
    return out;
  }

  function curMap() { try { return (mapState && mapState.current) || ''; } catch (e) { return ''; } }
  function mapLabel(k) {
    try {
      if (typeof _CARD_MAP_NAMES !== 'undefined' && _CARD_MAP_NAMES[k]) return _CARD_MAP_NAMES[k];
      return (typeof mapDisplayName === 'function' ? mapDisplayName(k) : null) || '';
    } catch (e) { return ''; }
  }

  // ── 面板 ──────────────────────────────────────────────────────────
  var layer = null, _panelMap = '';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function renderRows() {
    var box = document.getElementById('m-bav-list');
    if (!box) return;
    var list = bossesOf(_panelMap);
    if (!list.length) { box.innerHTML = '<div class="m-bav-empty">這張地圖沒有頭目。</div>'; return; }
    var pick = {};
    AFK_BOSSAVOID.picked(_panelMap).forEach(function (id) { pick[id] = 1; });
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      html += '<div class="m-bav-row' + (pick[e.id] ? ' on' : '') + '" data-id="' + esc(e.id) + '">'
        + '<div class="m-bav-cb"></div>'
        + '<div class="m-bav-nm">' + esc(e.n) + '<span class="m-bav-lv">Lv.' + e.lv + '</span></div>'
        + '</div>';
    }
    box.innerHTML = html;
    var clr = document.getElementById('m-bav-clear');
    if (clr) clr.disabled = !AFK_BOSSAVOID.picked(_panelMap).length;
  }

  function toggleId(id) {
    var ids = AFK_BOSSAVOID.picked(_panelMap);
    var at = ids.indexOf(id);
    if (at < 0) ids.push(id); else ids.splice(at, 1);
    setPicked(_panelMap, ids);
    renderRows();
    syncButton();
  }

  function buildModal() {
    if (document.getElementById('m-bav-modal')) return;
    var wrap = document.createElement('div');
    wrap.id = 'm-bav-modal';
    wrap.innerHTML =
      '<div class="m-bav-box">'
      + '<div class="m-bav-head"><span id="m-bav-title">迴避哪些頭目</span><button type="button" id="m-bav-x">✕</button></div>'
      + '<div id="m-bav-list"></div>'
      + '<div class="m-bav-foot"><button type="button" class="m-bav-btn" id="m-bav-clear">全部迴避</button></div>'
      + '</div>';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    document.getElementById('m-bav-x').addEventListener('click', close);
    document.getElementById('m-bav-clear').addEventListener('click', function () {
      setPicked(_panelMap, []); renderRows(); syncButton();
    });
    document.getElementById('m-bav-list').addEventListener('click', function (e) {
      var row = e.target.closest ? e.target.closest('.m-bav-row') : null;
      if (row) toggleId(row.getAttribute('data-id'));
    });
  }

  function openPanel() {
    buildModal();
    _panelMap = curMap();
    var t = document.getElementById('m-bav-title');
    var lab = mapLabel(_panelMap);
    if (t) t.textContent = '迴避哪些頭目' + (lab ? ' · ' + lab : '');
    renderRows();
    document.getElementById('m-bav-modal').style.display = 'flex';
    layer = (window.AFK_UI && AFK_UI.openLayer) ? AFK_UI.openLayer(doClose) : null;   // 手機返回鍵 / ESC 可關
  }
  function close() { if (layer && window.AFK_UI) AFK_UI.closeLayer(layer); else doClose(); }
  function doClose() {
    layer = null;
    var m = document.getElementById('m-bav-modal');
    if (m) m.style.display = 'none';
  }

  // ── 入口：緊接在上游「迴避頭目(瞬移卷軸)」那一列下面 ───────────────
  //   放這裡而不是自動化分頁底部的外掛列：這是那顆勾選框的細部設定，隔一整頁玩家不會把兩件事聯想在一起。
  function syncButton() {
    var b = document.getElementById('m-bav-entry');
    if (!b) return;
    var map = curMap();
    var ids = AFK_BOSSAVOID.picked(map);
    var txt;
    if (!bossesOf(map).length) txt = '迴避對象：這張圖沒有頭目';
    else if (!ids.length) txt = '迴避對象：全部';
    else if (ids.length === 1 && DB.mobs[ids[0]]) txt = '迴避對象：' + DB.mobs[ids[0]].n;
    else txt = '迴避對象：' + ids.length + ' 隻';
    if (b.textContent !== txt) b.textContent = txt;
  }

  function injectEntry() {
    if (document.getElementById('m-bav-entry')) { syncButton(); return true; }
    var tp = document.getElementById('set-teleport');
    if (!tp) return false;
    var host = tp.closest('label');
    if (!host || !host.parentElement) return false;
    var b = document.createElement('button');
    b.id = 'm-bav-entry'; b.type = 'button';
    // col-span-2:那一排勾選框是 grid-cols-2,不佔滿兩欄的話按鈕會被塞進單一窄格、文字折成好幾行。
    //   (上游自己的「弓箭耗盡自動購買」那列也是這樣佔滿;此 class 在 index.html 已字面出現過＝預建置 css 裡有)
    b.className = 'm-bav-entrybtn col-span-2';
    b.addEventListener('click', openPanel);
    host.parentElement.insertBefore(b, host.nextSibling);
    syncButton();
    return true;
  }

  function injectCss() {
    if (document.getElementById('m-bav-css')) return;
    var st = document.createElement('style');
    st.id = 'm-bav-css';
    // z-index 9800：比照 afk-junkmgr——壓過手機底部導覽列(9600)與浮動日誌(9500)，仍低於 AFK_UI 的 alert/confirm。
    st.textContent = [
      // justify-self:start → 在 grid 裡不要被撐滿整列,按鈕貼著文字寬度;左邊縮排表示它屬於上面那顆勾選框
      '.m-bav-entrybtn{justify-self:start;margin:2px 0 4px 24px;padding:3px 10px;font-size:12px;font-family:inherit;white-space:nowrap;cursor:pointer;background:#1e293b;border:1px solid #475569;border-radius:6px;color:#93c5fd;}',
      '.m-bav-entrybtn:hover{background:#334155;}',
      '#m-bav-modal{position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:9800;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;padding:14px;}',
      '.m-bav-box{width:100%;max-width:420px;max-height:calc((100dvh - var(--orig-bar-h,0px)) * .9);display:flex;flex-direction:column;overflow:hidden;background:#0f172a;border:1px solid #475569;border-radius:12px;color:#e2e8f0;box-shadow:0 20px 60px rgba(0,0,0,.6);}',
      '.m-bav-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;font-size:15px;font-weight:bold;color:#fbbf24;border-bottom:1px solid #334155;}',
      '.m-bav-head button{background:none;border:none;color:#94a3b8;font-size:18px;cursor:pointer;padding:0 4px;flex:none;}',
      '#m-bav-list{flex:1;min-height:80px;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;border-top:1px solid #1e293b;border-bottom:1px solid #1e293b;background:#0b1220;}',
      '.m-bav-row{display:flex;align-items:center;gap:9px;padding:9px 12px;border-bottom:1px solid #1e293b;cursor:pointer;user-select:none;-webkit-user-select:none;}',
      '.m-bav-row:hover{background:#152034;}',
      '.m-bav-row.on{background:#3b2a08;}',
      '.m-bav-cb{flex:none;width:17px;height:17px;border:1px solid #64748b;border-radius:4px;background:#0f172a;position:relative;}',
      '.m-bav-row.on .m-bav-cb{background:#b45309;border-color:#d97706;}',
      '.m-bav-row.on .m-bav-cb::after{content:"✓";position:absolute;left:2px;top:-2px;font-size:14px;color:#fff;font-weight:bold;}',
      '.m-bav-nm{flex:1;min-width:0;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.m-bav-lv{color:#64748b;font-size:11px;margin-left:6px;}',
      '.m-bav-empty{padding:26px 14px;text-align:center;color:#64748b;font-size:13px;}',
      '.m-bav-foot{flex:none;display:flex;gap:8px;padding:10px 14px;}',
      '.m-bav-btn{flex:1;cursor:pointer;border-radius:6px;padding:8px 6px;font-size:13px;background:#334155;border:1px solid #475569;color:#e2e8f0;font-family:inherit;}',
      '.m-bav-btn:hover{background:#475569;}',
      '.m-bav-btn:disabled{opacity:.45;cursor:default;background:#334155;}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  function init() {
    injectCss();
    injectEntry();
    // 勾選框那一列是靜態 DOM，但換地圖/換角色時按鈕文字要跟著變；順便兜「入口被重繪洗掉」的情況。
    setInterval(function () { if (document.hidden) return; if (!injectEntry()) return; syncButton(); }, 1500);   // 純 DOM,背景分頁跳過(迴避邏輯在 autoActions wrapper,不受影響)
    try { console.log('[AFK-bossavoid] hooks OK — 只迴避指定頭目已啟用。'); } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-bossavoid.js]', e);
    }

    // ── [M3.3 整併區段：afk-bossring.js] ─────────────────────────────────────
    try {
/**
 * afk-bossring.js — 傳送控制戒指「自動找 BOSS」
 *
 * 上游原生已有：傳送控制戒指(acc_116) + hasTeleportRing() + 手動施放傳送術/用瞬移卷軸「必定遭遇 BOSS」。
 *   缺的是我方原本在核心加的「自動」——場上沒 BOSS 時自動用瞬移卷軸召來、清掉後再瞬移。這支把它做成外掛。
 *
 * 行為（比照我方 main 設計）：
 *   - 遊戲內有一個勾選框「傳戒找BOSS」(比照舊 main 的 #set-teleport-boss)，勾了才自動。
 *     插在設定面板「藥水不足自動買」(#set-auto-buy-pot) 下方；狀態**依存檔位(角色)分開**存
 *     localStorage afk_bossring_on_<slot>(沒設定過時沿用舊的全域鍵 afk_bossring_on，預設開)。
 *   - 只在「線上前景遊玩」跑（離線快速結算 state.ff 期間不套用；跟遇 BOSS 自動逃離互斥＝有王就不瞬移）。
 *   - 持有傳送控制戒指、場上無 BOSS、非排除地圖（軍王之室/攻城/時空裂痕/排名攀登/遺忘之島）、手動瞬移抑制期外，
 *     且背包有瞬移卷軸 → 自動 useItem(卷軸, 非silent) → 上游的 hasTeleportRing() 讓下一次生怪必定 BOSS。
 *   - mapState.forceBoss 已排定必出 BOSS 時等它生出來，不重複瞬移（不浪費卷軸）。
 *   - 沒瞬移卷軸就不動（可搭配「自動購買」或玩家自備）。
 */
(function () {
    'use strict';
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('bossring')) return;   // 🎚️ 外掛開關
    if (typeof useItem !== 'function' || typeof hasTeleportRing !== 'function') {
        try { console.warn('[AFK-bossring] 缺核心 useItem / hasTeleportRing，自動找 BOSS 停用。'); } catch (e) {}
        return;
    }

    // 設定依存檔位(角色)分開:同一個帳號的不同角色想不想自動找王往往不一樣
    //   (主力帶戒指要自動找,練功號沒戒指或在低階圖不想燒卷軸)。寫法比照 afk-autobuy。
    //   舊的全域鍵 afk_bossring_on 當「還沒各自設定過」時的預設,玩家原本關掉的不會突然變回開。
    var LS_OLD = 'afk_bossring_on';
    function validSlot() { var n = +currentSlot; return Number.isInteger(n) && n >= 1; }
    function prefKey() { return 'afk_bossring_on_' + currentSlot; }
    function legacyOn() { try { var v = localStorage.getItem(LS_OLD); return v === null ? true : v === '1'; } catch (e) { return true; } }   // 預設開(保留原本一律自動的行為)
    // 🚀 tick 每秒查,快取避免同步 IO;本檔是唯一寫入者,鍵含存檔位 → 切角色自然分開
    var _cache = {};
    function isOn() {
        if (!validSlot()) return legacyOn();
        if (currentSlot in _cache) return _cache[currentSlot];
        var v;
        try { var raw = localStorage.getItem(prefKey()); v = (raw === null) ? legacyOn() : (raw === '1'); } catch (e) { v = legacyOn(); }
        _cache[currentSlot] = v;
        return v;
    }
    function setOn(v) {
        if (!validSlot()) return;
        try { localStorage.setItem(prefKey(), v ? '1' : '0'); _cache[currentSlot] = !!v; } catch (e) {}
    }
    // 進到某角色時把勾選框同步成該存檔位的設定(否則會顯示上一個角色的狀態)
    function restoreForSlot() {
        var cb = document.getElementById('set-teleport-boss');
        if (cb) cb.checked = isOn();
    }
    ['loadGame', 'startGame'].forEach(function (fn) {
        var orig = window[fn];
        if (typeof orig !== 'function' || orig.__afkBossring) return;
        var w = function () {
            var r = orig.apply(this, arguments);
            try { restoreForSlot(); } catch (e) {}
            return r;
        };
        w.__afkBossring = true; window[fn] = w;
    });

    // 遊戲內勾選框：併入 afk-autobuy 的「🔌 外掛」框、放在「自動購買魔法卷軸(魔法屏障)」下方(單一外掛區)。
    // autobuy 框不在(被外掛開關關掉/未注入)時退回舊錨點(#set-auto-buy-pot 下方)。idempotent、定期確保還在。
    function injectCheckbox() {
        var existing = document.getElementById('set-teleport-boss');
        if (existing) {
            // 先落在舊錨點、外掛框後來才注入(載入順序不定)→把整列搬進框內魔法屏障下方
            var b0 = document.getElementById('set-auto-buy-magicbarrier');
            var box0 = b0 && b0.closest('#afk-autobuy-box');
            if (box0 && !existing.closest('#afk-autobuy-box')) {
                var row0 = existing.closest('label');
                var abRow0 = b0.closest('label');
                if (row0 && abRow0) {
                    row0.className = 'cursor-pointer flex items-center gap-2';
                    abRow0.parentElement.insertBefore(row0, abRow0.nextSibling);
                }
            }
            return;
        }
        var lbl = document.createElement('label');
        lbl.className = 'cursor-pointer flex items-center gap-2';
        lbl.innerHTML = '<input type="checkbox" id="set-teleport-boss" class="w-4 h-4"><span class="text-rose-300">傳戒自動找BOSS</span><span class="text-xs text-slate-500">離線不套用</span>';
        var barrier = document.getElementById('set-auto-buy-magicbarrier');
        var abBox = barrier && barrier.closest('#afk-autobuy-box');
        if (abBox) {
            var row = barrier.closest('label');
            row.parentElement.insertBefore(lbl, row.nextSibling);
        } else {
            var anchor = document.getElementById('set-auto-buy-pot');
            if (!anchor) return;
            var host = anchor.closest('label') || anchor.parentElement;
            if (!host || !host.parentElement) return;
            lbl.className = 'cursor-pointer flex items-center gap-2 mt-1 border-t border-slate-700 pt-2 text-sm';
            host.parentElement.insertBefore(lbl, host.nextSibling);
        }
        var cb = lbl.querySelector('#set-teleport-boss');
        cb.checked = isOn();
        cb.addEventListener('change', function () { setOn(cb.checked); });
    }
    setInterval(function () { if (!document.hidden) injectCheckbox(); }, 1500);   // 純 DOM 注入檢查,背景分頁跳過(自動找王的 tick 不在此列,照常跑)
    injectCheckbox();

    function anyBoss() { try { return mapState.mobs.some(function (m) { return m && m.boss && !m._dead; }); } catch (e) { return true; } }
    function excludedMap() {
        try {
            var c = (mapState && mapState.current) || '';
            if (!c) return true;
            if (typeof KING_ROOMS !== 'undefined' && KING_ROOMS[c]) return true;              // 軍王之室
            if (typeof isSiegeArea === 'function' && isSiegeArea(c)) return true;              // 攻城
            if (state && state.riftRun) return true;                                          // 時空裂痕（排名挑戰）
            if (state && (state.oblivion || state.antharas || state.prideClimb || state.prideRanked)) return true; // 遺忘之島 / 🐉 安塔瑞斯巢穴(區內禁傳送) / 攀登
            if (typeof prideTeleportBlocked === 'function' && prideTeleportBlocked()) return true;
            if (typeof PURE_BOSS_MAPS !== 'undefined' && PURE_BOSS_MAPS.includes(c)) return true;   // 純BOSS房:BOSS常駐,瞬移只會清進度
            if (typeof HIDDEN_AREA_PARENT !== 'undefined' && HIDDEN_AREA_PARENT[c]) return true;    // 這些圖手動用卷軸=進隱藏區域,自動不該誤觸
            // 安全區/村莊不狩獵→不找王
            if (/^town_/.test(c)) return true;
            return false;
        } catch (e) { return true; }
    }
    // 這張圖的怪物池有沒有可召的 BOSS:沒有的話 forceBoss 會被一般格白白消耗,外掛看「場上沒王」
    // 又再瞬移 → 無限迴圈狂燒卷軸(踩過)。無 BOSS 池的圖一律不動作。
    function mapHasBossPool() {
        try { return (DB.maps[mapState.current] || []).some(function (id) { return DB.mobs[id] && DB.mobs[id].boss; }); } catch (e) { return false; }
    }
    // 玩家在「迴避頭目」裡指定了要躲哪幾隻,而且場上就是那一隻 → 這一拍讓開,讓核心照常瞬移逃離。
    //   為什麼要這個:互斥條件不看「正在召喚」而是「這張圖找王功能有效」,所以在有王池的圖上它是**恆真**的
    //   → 找王開著時迴避頭目一次都不會觸發(玩家回報:設了躲黑長者、打飛龍,勾與不勾一樣會遇到)。
    //   兩者其實只在「要不要躲場上這一隻」上衝突,拆到「隻」的層級就能並存:
    //     沒挑的(飛龍)照召照打、挑了的(黑長者)照樣逃。
    //   ⚠️ 只在「玩家有指定」時讓開:沒指定＝全部都躲,那時讓開等於把找王功能自己關掉
    //     (剛召來的王下一拍就被瞬移走,卷軸燒光還打不到王)——那正是當初要互斥的原因。
    //   ⚠️ 讀 AFK_BOSSAVOID 前先確認它在:那支可以被玩家關掉,關掉就退回原本的互斥。
    function avoidWanted() {
        try {
            var A = window.AFK_BOSSAVOID;
            if (!A || typeof A.shouldAvoid !== 'function' || typeof A.picked !== 'function') return false;
            var ids = A.picked(mapState.current);
            if (!ids || !ids.length) return false;
            var mobs = mapState.mobs || [];
            // shouldAvoid 已含「上游標了不躲的不算」與「沒挑到的不算」——afk-bossavoid 的 autoActions
            // wrapper 在核心讀 _huntBoss 之前就把沒挑到的標好了,所以這裡問到的就是最終答案。
            for (var i = 0; i < mobs.length; i++) if (mobs[i] && mobs[i].boss && A.shouldAvoid(mobs[i])) return true;
        } catch (e) {}
        return false;
    }

    // 「自動找 BOSS 進行中」:核心「迴避頭目(瞬移卷軸)」以此互斥(找BOSS開著就抑制逃離,
    // 否則剛召來的王立刻被逃離瞬移走;比照 main 版核心的 _huntBoss 旗標)。
    function huntActive() {
        try { return huntEnabled() && !avoidWanted(); } catch (e) { return false; }
    }
    // 「這張圖的找王功能是有效的」——不含上面那個「這一拍讓開」。狀態欄要顯示的是這個:
    // 用 huntActive 的話,場上一出現要躲的王就會閃掉一格,玩家會以為功能被關掉了。
    function huntEnabled() {
        try {
            return isOn() && typeof state !== 'undefined' && state && state.running && !state.ff
                && hasTeleportRing() && !excludedMap() && mapHasBossPool();
        } catch (e) { return false; }
    }
    window.AFK_BOSSRING = { huntActive: huntActive, huntEnabled: huntEnabled };

    var WAIT_SPAWN_TICKS = 100;      // 瞬移後等 BOSS 生成(10 秒),不連續空瞬移
    var WAIT_BLOCKED_TICKS = 3000;   // 卷軸沒被消耗=這張圖禁傳送 → 退避 5 分鐘再試
    // 卷軸總數:用來判斷 useItem 有沒有真的把卷軸用掉。上游對「禁傳送區域」是印一行紅字後 return
    // (不消耗卷軸),外掛看場上還是沒王 → 10 秒後又試一次 → 紅字洗版。這裡不逐一列舉上游的禁區清單
    // (作者一路在加:遺忘之島→傲慢之塔→安塔瑞斯…),改用「有沒有被消耗」這個共通結果來退避。
    function scrollCount() {
        try { return player.inv.reduce(function (s, i) { return s + ((i && i.id === 'scroll_teleport') ? (i.cnt || 1) : 0); }, 0); } catch (e) { return -1; }
    }

    var _waitUntil = 0;   // 瞬移後「等 BOSS 生成」期限(比照 main 的 _autoBossHuntUntil);逾時容許重試
    function tick() {
        try {
            if (!isOn()) return;                         // 勾選框沒勾 → 不自動
            if (typeof state === 'undefined' || !state || !state.running || state.ff) return;   // 只線上前景
            if (typeof mapState === 'undefined' || !mapState || !mapState.mobs) return;
            if (typeof player === 'undefined' || !player || !player.inv) return;
            if (!hasTeleportRing()) return;              // 沒戒指
            if (anyBoss()) { _waitUntil = 0; return; }   // 場上有王 → 打它，不瞬移（與自動逃離互斥）
            if (mapState.forceBoss) return;              // 已排定必出 BOSS → 等它生出來
            if ((state.ticks || 0) < _waitUntil) return; // 剛瞬移過:BOSS 生成要幾秒,等滿再重試
            if (excludedMap()) return;                   // 排除地圖
            if (!mapHasBossPool()) return;               // 無 BOSS 池的圖不動作(防無限燒卷軸)
            if (state._manualTpUntil && (state.ticks || 0) < state._manualTpUntil) return;   // 手動瞬移後抑制期
            var sc = player.inv.find(function (i) { return i && i.id === 'scroll_teleport' && (i.cnt || 1) >= 1; });
            if (!sc) {
                // 缺瞬移卷軸→比照上游「迴避頭目」自動購買一張(勾了功能=同意買;金幣不夠才作罷)
                try {
                    var cost = shopPrice(DB.items.scroll_teleport.p);
                    if (player.gold >= cost) {
                        player.gold -= cost;
                        gainItem('scroll_teleport', 1, true, true);
                        sc = player.inv.find(function (i) { return i && i.id === 'scroll_teleport' && (i.cnt || 1) >= 1; });
                    }
                } catch (e) {}
            }
            if (!sc) return;                             // 買不起也沒存貨 → 不動
            var before = scrollCount();
            useItem(sc.uid, false, true);                // 非 silent=戒指 forceBoss;keepModal=自動觸發別關玩家開著的視窗
            var blocked = (before >= 0 && scrollCount() === before);
            _waitUntil = (state.ticks || 0) + (blocked ? WAIT_BLOCKED_TICKS : WAIT_SPAWN_TICKS);
        } catch (e) {}
    }
    setInterval(tick, 1000);

    try { console.log('[AFK-bossring] hooks OK — 傳送控制戒指自動找 BOSS 已啟用。'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-bossring.js]', e);
    }

    // ── [M3.3 整併區段：afk-invlist.js] ─────────────────────────────────────
    try {
/**
 * afk-invlist.js — 背包「條列式」顯示（像我方舊 main：一行一物品，取代上游 1.8 皮膚格狀）
 *
 * 上游 v3.0.40 起背包改成「1.8 皮膚」：.classic-inventory-shell(背景藝術圖·固定比例) 內
 *   .classic-inventory-viewport(4 欄 grid) 排 .list-item(格狀·以圖示為主)。我方舊 main 是條列式
 *   (一行一物品：小圖示 + 全名 + 詞綴/強化/廢品標籤)。
 *
 * 這支「純 CSS 覆寫」把外殼藝術拆掉、grid 改成單欄列表、每格改成整寬一行。桌機/手機通用、可開關
 *   (關掉 → body 不帶 .afk-invlist → 完全回上游格狀皮膚)。item 內容本來就含圖示+全名，改排版即成條列。
 */
(function () {
    'use strict';
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('invlist')) return;   // 🎚️ 外掛開關

    // 一列的幾何(與下面 .list-item 那條規則對應)。ROW_BOX 是實測的整列高度——min-height 只是地板(34)，
    //   內容(圖示 + 一行字)實際把它撐到 38；量法見下面 ROW_CONTENT_H 的註解。
    var ROW_BOX = 38, ROW_PADDING_Y = 5 * 2, ROW_BORDER_Y = 1 * 2;
    var ROW_CONTENT_H = ROW_BOX - ROW_PADDING_Y - ROW_BORDER_Y;

    var CSS = [
        // 外殼：拆掉藝術背景圖與固定比例，改成「吃掉分頁剩餘高度」的彈性容器。
        //   ⚠ 不可用 height:100%：分頁是直向 flex，外殼上面還有「快速操作」工具列(約 55px)，
        //     100% 是對「分頁全高」算的 → 外殼比剩餘空間高一截、底部被 overflow:hidden 裁掉又捲不到
        //     (桌機看不到背包最後幾列、也找不到地方拉·玩家回報)。flex:1+min-height:0 才是扣掉工具列後的剩餘高。
        'body.afk-invlist .classic-inventory-shell{aspect-ratio:auto !important;background:none !important;flex:1 1 auto !important;height:auto !important;min-height:0 !important;max-width:100% !important;}',
        // 視窗：絕對定位的 4 欄 grid → 靜態單欄直向清單，正常捲動
        //   ⚠ iOS 觸控捲動：溢出量小時（如武器只多幾件）沒有 -webkit-overflow-scrolling:touch 會滑不動、
        //     觸控被外層 #game-screen 吃掉（防具/道具溢出大反而滑得動）。補齊 iOS 觸控三件套。
        'body.afk-invlist .classic-inventory-viewport{position:static !important;inset:auto !important;left:auto !important;top:auto !important;width:100% !important;height:100% !important;display:flex !important;flex-direction:column !important;gap:3px !important;padding:4px !important;grid-template-columns:none !important;grid-auto-rows:auto !important;background:transparent !important;overflow-y:auto !important;-webkit-overflow-scrolling:touch !important;touch-action:pan-y !important;overscroll-behavior:contain !important;}',
        // 每格：滿寬一行(圖示 + 名稱靠左、勾選/標籤靠右)
        //   ⚠ flex:0 0 auto 不可省：viewport 是固定高的直向 flex，子項預設會被壓縮 →
        //     物品一多列高被壓到 min-height 以下，而本檔又把 overflow 改成 visible(格狀皮膚原本靠 hidden 裁掉)
        //     → 名稱直接溢出疊到下一列上(玩家回報「背包名稱疊在一起」)。列各自撐開、整份交給捲軸。
        'body.afk-invlist .classic-inventory-viewport > .list-item{flex:0 0 auto !important;width:100% !important;height:auto !important;min-height:34px;aspect-ratio:auto !important;display:flex !important;align-items:center !important;justify-content:space-between !important;padding:5px 9px !important;border:1px solid #334155 !important;border-radius:6px !important;background:rgba(15,23,42,.55) !important;box-shadow:none !important;overflow:visible !important;}',
        // 📜 只排版「畫得到的那幾列」：條列式把整份背包攤成一長條（2083 件的真實存檔＝防具分頁 1405 列、
        //   近 58,000px 高），瀏覽器一次就得把每一列都排版 → 之後遊戲裡**任何一次讀版面**
        //   （getBoundingClientRect、設 scrollTop）都要把整份清單重排一遍。而遊戲每秒做幾十次這種事
        //   （8fps 貼圖換向、狀態列對位、掉一件東西就重建清單），手指正在滑的時候主執行緒被鎖住幾百毫秒、
        //   來不及畫的區塊送出空白 → 玩家看到「上下滑動時畫面閃爍破圖」（2026-08-10 回報）。
        //   實測（手機模擬 412×915・防具分頁・交錯 A/B 各 4 輪取中位數）：
        //     一次強制重排 117ms → 25ms；掉一件東西重建清單 288ms → 208ms。
        //   捲動幾何完全不變：300 步 × 100px（涵蓋 30,000px）逐步比對，位移偏差 0px、捲動高度全程不變。
        // ⚠ contain-intrinsic-size 給的是**內容框**高度，padding 與框線瀏覽器會自己加上去 ——
        //   直接填整列的 38px 會讓捲動高度多算 35%（踩過：58,045 → 79,199）。
        //   `auto` 關鍵字＝已經進過畫面的列改用實測值，所以這個估值只影響「從沒被捲到過」的列，
        //   日後列高變了也會自己修正。不認得 content-visibility 的瀏覽器（iOS < 18）整條忽略、行為同以前。
        'body.afk-invlist .classic-inventory-viewport > .list-item{content-visibility:auto;contain-intrinsic-size:auto ' + ROW_CONTENT_H + 'px;}',
        'body.afk-invlist .classic-inventory-viewport > .list-item:hover{border-color:#7dd3fc !important;filter:none;background:rgba(30,41,59,.75) !important;}',
        // 🚫 無法裝備／無法學習：上面那條整片鋪底的 background 帶 !important，會把核心給的 bg-red-950/40
        //   壓掉（Tailwind 那個 class 沒有 !important）→ 條列式下「能不能穿」只剩右側一個 10px 紅字，
        //   滑過一整排根本認不出來。這裡把紅底補回來，再加左緣紅條讓它在一長串裡跳出來。
        //   兩種選法各自寫成獨立規則、不可併成 selector list：:has() 在舊瀏覽器（iOS < 15.4）不認得，
        //   併在一起會讓整條規則連同前半段一起失效。
        'body.afk-invlist .classic-inventory-viewport > .list-item.bg-red-950\\/40{background:rgba(80,12,22,.55) !important;border-color:#9f1239 !important;border-left-width:4px !important;}',
        'body.afk-invlist .classic-inventory-viewport > .list-item:has(.classic-item-flags .text-red-500){background:rgba(80,12,22,.55) !important;border-color:#9f1239 !important;border-left-width:4px !important;}',
        'body.afk-invlist .classic-inventory-viewport > .list-item.bg-red-950\\/40:hover{background:rgba(110,18,30,.7) !important;}',
        'body.afk-invlist .classic-inventory-viewport > .list-item:has(.classic-item-flags .text-red-500):hover{background:rgba(110,18,30,.7) !important;}',
        'body.afk-invlist .classic-item-main{justify-content:flex-start !important;gap:8px !important;width:auto !important;height:auto !important;flex:1 1 auto;min-width:0;}',
        'body.afk-invlist .classic-icon-box{width:26px !important;height:26px !important;flex:0 0 26px !important;}',
        'body.afk-invlist .classic-icon-box img,body.afk-invlist .classic-item-main .classic-icon-box img{width:100% !important;height:100% !important;}',
        'body.afk-invlist .classic-name-box{display:flex !important;flex-flow:row wrap !important;align-items:baseline !important;gap:0 8px !important;justify-content:flex-start !important;text-align:left !important;min-width:0;width:auto !important;height:auto !important;}',
        'body.afk-invlist .classic-item-flags{white-space:normal !important;}',
        // 格狀皮膚把強化值/數量、🔒、廢品標籤都絕對定位在「圖示格」四角，但條列模式下它們的定位錨
        //   .classic-item-main 是整條列 → 會壓在名稱上。強化值/數量 getItemFullName 已含(+9、(3))→ 直接收掉；
        //   🔒 與 廢品 改回文流排在名稱後面。
        'body.afk-invlist .classic-inventory-viewport > .list-item .classic-icon-corner-value{display:none !important;}',
        'body.afk-invlist .classic-inventory-viewport > .list-item .classic-item-lock-badge,body.afk-invlist .classic-inventory-viewport > .list-item .classic-item-junk-label{position:static !important;left:auto !important;right:auto !important;top:auto !important;bottom:auto !important;flex:0 0 auto !important;width:auto !important;height:auto !important;max-width:none !important;max-height:none !important;margin-left:6px !important;background:transparent !important;}',
        // 條列不需要「空格填充」與皮膚捲動箭頭
        'body.afk-invlist .classic-inventory-scroll{display:none !important;}',
        'body.afk-invlist .classic-grid-empty{display:none !important;}',
        // 上游把這個捲動區的捲軸關掉(scrollbar-width:none)，因為皮膚背景圖畫了假的上下箭頭鈕；
        //   但條列模式把那兩顆假箭頭藏了 → 桌機變成兩邊都沒有、只剩滾輪(玩家回報「只有能力那格有拉條」)。
        //   只給有精準指標的桌機開回真捲軸(手機用手指捲、不必佔 8px 寬)。
        '@media (hover:hover) and (pointer:fine){',
        'body.afk-invlist .classic-inventory-viewport{scrollbar-width:thin !important;scrollbar-color:#8a6547 #17161b !important;}',
        'body.afk-invlist .classic-inventory-viewport::-webkit-scrollbar{width:8px !important;height:8px !important;}',
        'body.afk-invlist .classic-inventory-viewport::-webkit-scrollbar-track{background:#17161b;border-radius:2px;}',
        'body.afk-invlist .classic-inventory-viewport::-webkit-scrollbar-thumb{background:#5c4739;border:1px solid #8a6547;border-radius:2px;}',
        '}'
    ].join('\n');

    var st = document.createElement('style'); st.id = 'afk-invlist-style'; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);

    function on() { if (document.body) document.body.classList.add('afk-invlist'); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', on);
    else on();
    // 保險：有些流程可能重設 body class → 定期確保還在（背景分頁跳過）
    setInterval(function () { if (!document.hidden) on(); }, 3000);

    try { console.log('[AFK-invlist] hooks OK — 背包條列式已套用（可於外掛開關關閉回原版格狀）。'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-invlist.js]', e);
    }

    // ── [M3.3 整併區段：afk-eqlist.js] ─────────────────────────────────────
    try {
/**
 * afk-eqlist.js — 「裝備」分頁條列式
 *
 * 核心的 renderTabs 本來就把 #tab-equip 畫成完整的部位條列(圖示/E 角標/套裝發光/
 * 鎖定/戒指等級需求/點列開物品視窗),只是 js/19 的嵌入式 12 格圖形視窗會整面蓋在上面。
 * 本外掛只做一件事:包 setEquipmentPanelEmbedded(切到裝備分頁的唯一入口,js/10 switchTab
 * 呼叫),一律以 orig(false) 讓圖形視窗不顯示(false 同時還原 host 占位 class 與高度),
 * 底下核心自己維護的條列就露出來。不自己刻列表 → 零渲染分歧、零維護負擔。
 * 關掉外掛開關 → 完全回原版圖形視窗。
 */
(function () {
    'use strict';
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('eqlist')) return;   // 🎚️ 外掛開關
    if (typeof window.setEquipmentPanelEmbedded !== 'function') {
        try { console.warn('[AFK-eqlist] 缺核心函式(setEquipmentPanelEmbedded),裝備條列式停用。'); } catch (e) {}
        return;
    }

    var _orig = window.setEquipmentPanelEmbedded;
    window.setEquipmentPanelEmbedded = function () { return _orig.call(this, false); };

    try { console.log('[AFK-eqlist] hooks OK — 裝備分頁條列式已啟用(外掛開關可關回圖形視窗)。'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-eqlist.js]', e);
    }

    // ── [M3.3 整併區段：afk-npclist.js] ─────────────────────────────────────
    try {
/**
 * afk-npclist.js — 村莊 NPC 條列式(比照裝備/背包條列式)
 *
 * 開啟時把村莊畫面的「地圖站位 NPC」(#town-npc-map)換成一行一 NPC 的列表:
 * sprite 圖示+名稱+職稱+一句介紹,點列=開該 NPC 功能(同點地圖上的 NPC)。
 * 作法:包 renderTownNPCMap(村莊 NPC 渲染唯一入口;可見性過濾/入口告示/玩家收購
 * NPC 的規則全在核心內)——讓原函式照跑建好 .town-npc 元素,再從那些元素「鏡射」
 * 出列表列,點列代理原元素的 click(零重複核心規則,核心改過濾/新增 NPC 自動跟上);
 * 地圖本體用 body class + CSS 藏起來。NPC 功能視窗是浮動視窗(不切視圖),列表照常駐。
 * 關掉外掛開關 → 完全回原版地圖站位。
 */
(function () {
    'use strict';
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('npclist')) return;   // 🎚️ 外掛開關
    if (typeof window.renderTownNPCMap !== 'function' || !document.getElementById('town-npc-map')) {
        try { console.warn('[AFK-npclist] 缺核心掛點(renderTownNPCMap/#town-npc-map),村莊 NPC 條列式停用。'); } catch (e) {}
        return;
    }

    var st = document.createElement('style');
    st.id = 'afk-npclist-css';
    st.textContent = [
        // 🖥️ 桌機全螢幕客戶端(html.l1-v4-client,寬螢幕非觸控才有)的舞台就是 HD 城鎮站位 → 那裡照常顯示地圖、藏起列表;
        //    列表只在手機/平板版面生效。class 會隨視窗縮放即時切換,純 CSS 就跟得上。
        'html:not(.l1-v4-client) body.afk-npclist #town-npc-map{display:none!important;}',
        'html.l1-v4-client #afk-npclist{display:none;}',
        '#afk-npclist{width:100%;flex:1 1 auto;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding-bottom:12px;}',
        // 🚨 flex:0 0 auto 不可拿掉:列表是 flex column,列預設 flex-shrink:1 → 列數一多就被容器高度「壓扁」,
        //    壓到 min-height 後兩行介紹的字直接被裁掉(看起來像字太擠)。要的是「列各自撐開、整份用捲的」。
        '.afk-npcl-row{flex:0 0 auto;display:flex;align-items:center;gap:10px;min-height:46px;padding:9px 12px;border:1px solid #334155;border-radius:8px;background:rgba(15,23,42,.55);color:#e2e8f0;text-align:left;cursor:pointer;width:100%;font-size:14px;}',
        '.afk-npcl-row:hover{background:rgba(30,41,59,.85);}',
        '.afk-npcl-ico{flex:0 0 40px;width:40px;height:40px;display:flex;align-items:flex-end;justify-content:center;overflow:hidden;}',
        '.afk-npcl-ico img{max-width:100%;max-height:100%;object-fit:contain;}',
        '.afk-npcl-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:3px;}',
        '.afk-npcl-name{font-weight:700;}',
        '.afk-npcl-title{color:#94a3b8;font-size:12px;font-weight:400;margin-left:6px;}',
        '.afk-npcl-desc{color:#94a3b8;font-size:12.5px;line-height:1.55;overflow-wrap:anywhere;}',
        // 📐 核心給 #town-view 的 16:9 是為了「800×450 的地圖圖片」;地圖已被換成列表 → 這個比例只會把
        //    列表壓成一小條、下面留一大片空白。改成吃滿剩餘高度(整條鏈都要放行,否則某一層 flex:0 0 auto 就卡住)。
        //    只在手機動:桌機 800×450 本來就夠放,不需要改版面。
        '@media (max-width: 768px), (max-height: 520px) and (pointer: coarse){',
        'body.afk-npclist #game-screen:has(#town-view:not(.hidden)) #col-center{flex:1 1 auto !important;min-height:0;}',
        'body.afk-npclist #col-center:has(#town-view:not(.hidden)) #map-view-panel{flex:1 1 auto !important;min-height:0;}',
        'body.afk-npclist #town-view:not(.hidden){aspect-ratio:auto !important;height:auto !important;flex:1 1 auto !important;min-height:200px;}',
        '}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
    document.body.classList.add('afk-npclist');

    function buildList(townId) {
        var map = document.getElementById('town-npc-map'); if (!map) return;
        var host = document.getElementById('afk-npclist');
        if (!host) { host = document.createElement('div'); host.id = 'afk-npclist'; map.insertAdjacentElement('afterend', host); }
        host.innerHTML = '';
        var npcs = (typeof DB !== 'undefined' && DB.towns && DB.towns[townId] && DB.towns[townId].npcs) || [];   // DB 是 let 全域,不在 window 上
        map.querySelectorAll('.town-npc').forEach(function (el) {
            var nameEl = el.querySelector('.tn-name'), titleEl = el.querySelector('.tn-title'), bodyImg = el.querySelector('.tn-body');
            var name = nameEl ? nameEl.textContent : '';
            var data = null;
            for (var i = 0; i < npcs.length; i++) if (npcs[i].n === name) { data = npcs[i]; break; }

            var row = document.createElement('button');
            row.type = 'button'; row.className = 'afk-npcl-row';
            var ico = document.createElement('span'); ico.className = 'afk-npcl-ico';
            if (bodyImg && bodyImg.getAttribute('src')) {
                var img = document.createElement('img');
                img.src = bodyImg.getAttribute('src'); img.alt = ''; img.draggable = false;
                var tint = bodyImg.style && bodyImg.style.filter; if (tint) img.style.filter = tint;
                img.onerror = function () { this.remove(); };
                ico.appendChild(img);
            }
            var main = document.createElement('span'); main.className = 'afk-npcl-main';
            var line1 = document.createElement('span');
            var nm = document.createElement('span'); nm.className = 'afk-npcl-name'; nm.textContent = name;
            var tt = document.createElement('span'); tt.className = 'afk-npcl-title'; tt.textContent = titleEl ? titleEl.textContent : '';
            line1.appendChild(nm); line1.appendChild(tt);
            main.appendChild(line1);
            if (data && data.d) {
                var de = document.createElement('span'); de.className = 'afk-npcl-desc'; de.textContent = data.d;
                main.appendChild(de);
            }
            row.appendChild(ico); row.appendChild(main);
            row.addEventListener('click', function () { el.click(); });   // 代理原地圖 NPC 的點擊(interactNPC/浮動入口/玩家收購)
            host.appendChild(row);
        });
    }

    // 地圖被我們用 display:none 藏起來,但核心的站立動畫(_townNpcAnimTick)只認 .hidden class →
    // 它會對看不見的 NPC 每秒換 8 次 sprite src(8 隻 NPC＝每秒 64 次),停在村莊就一直跑,純浪費電。
    // 不去搶 .hidden(核心開關 NPC 功能視窗時會自己加減),改成清空動畫清單＝畫面凍在第 0 幀。
    // 反正地圖看不見,凍住沒有任何損失;清單圖示也因此每次都是同一幀。
    // 🖥️ 桌機全螢幕客戶端(html.l1-v4-client)地圖看得見 → 不凍。平板轉向/縮放視窗會在兩種版面間切換,
    //    所以凍的時候把清單收著(_parked),切回桌機客戶端再放回去,NPC 才不會停在第 0 幀直到下次進村。
    var _parked = null;
    function isDesktopClient() { return document.documentElement.classList.contains('l1-v4-client'); }
    function freezeMapAnim() {
        if (isDesktopClient()) return;
        if (typeof _townNpcSprites === 'undefined' || !Array.isArray(_townNpcSprites)) return;
        if (_townNpcSprites.length) _parked = _townNpcSprites.slice();
        _townNpcSprites.length = 0;
    }
    function thawMapAnim() {
        if (!_parked || typeof _townNpcSprites === 'undefined' || !Array.isArray(_townNpcSprites)) return;
        if (!_townNpcSprites.length) Array.prototype.push.apply(_townNpcSprites, _parked);
        _parked = null;
    }

    var _orig = window.renderTownNPCMap;
    window.renderTownNPCMap = function (townId) {
        var r = _orig.apply(this, arguments);
        _parked = null;   // 核心每次重畫都換一批新 sprite,收著的舊清單作廢
        try { buildList(townId); } catch (e) {}
        freezeMapAnim();   // 一定要排在 buildList 之後:清單是從地圖那些 .tn-body 鏡射出來的
        return r;
    };

    // html.l1-v4-client 由 ui/l1-window-manager.js 在 resize 時切換;它的監聽器較晚註冊 → 排到下一輪再看結果
    window.addEventListener('resize', function () {
        setTimeout(function () { if (isDesktopClient()) thawMapAnim(); else freezeMapAnim(); }, 0);
    });

    try { console.log('[AFK-npclist] hooks OK — 村莊 NPC 條列式已啟用(外掛開關可關回地圖站位)。'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-npclist.js]', e);
    }

    // ── [M3.3 整併區段：afk-trackinfo.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-trackinfo.js — 狀態欄補充（魔物追蹤時間／龍裔／血盟 Buff／生效中套裝／找王／迴避王）
 *
 * 一支外掛、一個開關，補的都是同一件事：**明明生效中、玩家卻在畫面上看不到的東西**，
 * 全部接在能力面板底部那行「狀態:」後面（手機由 afk-battlebuffs 鏡射到戰鬥框下方）。
 *
 *   狀態: 加速 / 保護罩 … / 龍裔 / 血盟Buff / 寒冰套裝 / 🔍 追蹤:黑豹 3時12分
 *
 * 各格的來歷：
 *   ・🔍 魔物追蹤——城堡的追蹤 NPC（奧貝勒／赫特／帝倫）花金幣追蹤指定地圖的指定怪，效期 8 小時，
 *     期間該圖出怪有 50%（戴小獵犬的追蹤鼻 70%）固定變成那隻。上游只有「回去問 NPC」才看得到還剩多久。
 *     人在被追蹤的那張圖 → 青色（正在生效）；在別張圖 → 灰色，滑鼠移上去（或長按）說要去哪張圖。
 *     時間用牆鐘算（追蹤是關遊戲也會流逝的真實時間）。
 *   ・龍裔——龍血套裝 3 件的 10 秒減傷。它不是技能（`DB.skills` 查不到）→ 上游狀態欄的技能迴圈跳過它，
 *     右上角圖示列也沒有對應的圖檔可用（assets/ 是上游鏡像，不能自己塞）→ 只能走文字。
 *   ・血盟 Buff——開著就一直在加數值，但只有血盟分頁看得到。
 *   ・一般裝備套裝（寒冰／真．冥皇／司祭苦行…）——裝備分頁的欄位會亮琥珀金框，但戰鬥中看不到。
 *     （席琳套裝的「組名 n/5」上游本來就有，不重複顯示。）
 *
 * 作法：包核心 renderStatusEffects()（每 tick 會重寫 #dt-buffs 的內容），在原函式跑完後把這幾格補上去
 *   ——不改核心、上游怎麼改那行的內容都不衝突。
 *   ・沒東西可補 → 立刻早退，零 DOM 動作（這是每 tick 都會經過的路徑）。
 *   ・state.ff（離線補跑）期間直接不做事：原函式此時也是 return，畫面本來就不刷新。
 *   ・原函式在「沒有任何增益」時輸出「狀態: 正常」→ 這時把「正常」換掉而不是接在它後面
 *     （顯示「狀態: 正常 / 🔍 追蹤…」很怪）。比對不到「正常」也只是退化成接在後面，不會壞。
 *
 * 兩個「不自己抄一份」的地方（抄了就會跟上游走鐘，而且是安靜的）：
 *   ・套裝門檻直接從核心 recomputeStats 的原始碼撈 setCheck['xxx'] >= N ——
 *     ⚠️ 認的是 js/02（數值真正生效的地方），不是 js/10 那份欄位底色判定：兩邊對抗魔套裝就不一致
 *     （js/02 要 3 件才 MR+5、js/10 亮 2 件）。撈不到任何一組就不顯示套裝那段（安靜降級）。
 *   ・血盟 Buff 不自己查：getClanBuffStats() 內部會讀 localStorage ＋ 解壓 ＋ JSON.parse，
 *     每 tick 呼叫等於每秒做十次。改成「包住它、記下核心自己算出來的結果」——零額外成本，
 *     而且開關／貢獻不足自動關閉都會走 calcStats → 一定會被記到。
 *
 * 掛接：在 index.html 的 </body> 前 <script src="afk-trackinfo.js">；
 *   載入順序要排在 afk-battlebuffs 之前（手機戰鬥框下方的鏡射才含這幾格）。
 * ========================================================================== */
(function () {
  'use strict';

  function on() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('trackinfo'); }

  // ⚠ player/state/mapState/DB/BUFF_NAMES 在核心是 let/const/function 宣告＝不掛在 window 上
  //   （window.player 永遠 undefined，寫成 window.player && … 會整支安靜失效）。
  //   外掛是普通 <script>，直接用識別字就讀得到同一個全域繫結。

  // ── 🔍 魔物追蹤（回傳 null＝沒有追蹤／資料不全，呼叫端直接不顯示）───────
  function buildSpan() {
    var tr = (typeof player !== 'undefined') && player.tracking;
    if (!tr || !tr.until || !(tr.until > Date.now())) return null;

    var left = tr.until - Date.now();
    var h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000);
    var mobName = (typeof DB !== 'undefined' && DB.mobs[tr.mob] && DB.mobs[tr.mob].n);
    if (!mobName) return null;   // 查不到怪（存檔殘值／上游刪怪）→ 寧可不顯示，也不要顯示 undefined
    var here = (typeof mapState !== 'undefined') && tr.map === mapState.current;
    var mapName = (window.AFK_EXTRA && AFK_EXTRA.mapName) ? AFK_EXTRA.mapName(tr.map) : tr.map;

    var span = document.createElement('span');
    span.className = 'afk-statusadd afk-trackinfo font-bold ' + (here ? 'text-cyan-300' : 'text-slate-500');
    span.title = here ? '追蹤中：這張圖該怪的出現率提高' : '追蹤的地圖不是這裡（要到「' + mapName + '」才生效）';
    span.textContent = '🔍 追蹤:' + mobName + ' ' + (h > 0 ? h + '時' : '') + m + '分';
    return span;
  }

  // ── 血盟 Buff：包住核心的查詢函式，只記結果 ──────────────────────────
  var _clanOn = null;   // null＝還沒觀察到（第一次顯示時補問一次）
  function hookClanBuff() {
    if (typeof getClanBuffStats !== 'function') return;
    var orig = getClanBuffStats;
    window.getClanBuffStats = function (p) {
      var r = orig.apply(this, arguments);
      // 傭兵重算也會呼叫（p＝該傭兵）→ 只認玩家自己那次
      if (p == null || (typeof player !== 'undefined' && p === player)) _clanOn = !!r;
      return r;
    };
  }
  function clanActive() {
    if (_clanOn === null) { try { _clanOn = !!getClanBuffStats(); } catch (e) { _clanOn = false; } }
    return _clanOn;
  }

  // ── 套裝：門檻取自核心原始碼，名稱取自 DB.sets ──────────────────────
  var _thr = null;
  function thresholds() {
    if (_thr) return _thr;
    _thr = {};
    try {
      var re = /setCheck\[['"]([A-Za-z_0-9]+)['"]\]\s*>=\s*(\d+)/g, src = String(recomputeStats), m;
      while ((m = re.exec(src))) { var n = +m[2]; if (!_thr[m[1]] || n < _thr[m[1]]) _thr[m[1]] = n; }   // 同一組有多階時取最低（＝開始有效果的那階）
    } catch (e) {}
    if (!Object.keys(_thr).length) console.warn('[AFK-trackinfo] 讀不到核心的套裝件數門檻（上游可能改了 recomputeStats 的寫法），狀態欄不顯示套裝。');
    return _thr;
  }
  // 套裝代碼 → 中文名：DB.sets 反查（舊 14 組），名字只掛在各件裝備 set 欄位上的較新幾組補在這裡
  //   （同 afk-wiki 的 EQ_SET_CN_EXTRA；上游再新增而這裡沒補時退回第一件裝備的名字，不會露英文代碼）
  var SET_CN_EXTRA = {
    orin: '歐林西瑪套裝', icequeen_charm: '冰之女王魅力套裝', frost: '寒冰套裝',
    bluepirate: '藍海賊套裝', emperor: '真．冥皇套裝', priest: '司祭苦行套裝'
  };
  var _cn = null;
  function setName(code) {
    if (!_cn) {
      _cn = {};
      try {
        for (var k in DB.sets) {
          var s = DB.sets[k]; if (!s || !s.items) continue;
          for (var i = 0; i < s.items.length; i++) { var d = DB.items[s.items[i]]; if (d && d.set && !_cn[d.set]) _cn[d.set] = s.n; }
        }
      } catch (e) {}
      for (var e2 in SET_CN_EXTRA) if (!_cn[e2]) _cn[e2] = SET_CN_EXTRA[e2];
    }
    if (_cn[code]) return _cn[code];
    try { for (var id in DB.items) if (DB.items[id].set === code) return '套裝：' + DB.items[id].n; } catch (e3) {}
    return code;
  }
  // 換裝才會變 → 每秒重算一次就夠（狀態欄每 0.1 秒重畫一次，不必跟著掃裝備欄）
  var _sets = [], _setsAt = 0;
  function activeSets() {
    var now = Date.now();
    if (now - _setsAt < 1000) return _sets;
    _setsAt = now;
    _sets = [];
    var thr = thresholds(); if (!Object.keys(thr).length) return _sets;
    var cnt = {}, seen = {};
    for (var k in player.eq) {
      var e = player.eq[k]; if (!e || seen[e.id]) continue;
      var d = DB.items[e.id]; if (!d || !d.set) continue;
      seen[e.id] = 1;                                        // 同款物品只算一件（同核心計件）
      cnt[d.set] = (cnt[d.set] || 0) + 1;
    }
    for (var s in cnt) if (thr[s] && cnt[s] >= thr[s]) _sets.push(setName(s));
    return _sets;
  }

  // ── 龍裔／血盟／套裝這三格（追蹤那格自己是 DOM，另外接在最後）──────────
  function buffRows() {
    var out = [];
    if (typeof player === 'undefined' || !player || !player.cls) return out;
    if (player.buffs && (player.buffs.sk_set_dragonscion || 0) > 0) {
      out.push({ t: (typeof BUFF_NAMES !== 'undefined' && BUFF_NAMES.sk_set_dragonscion) || '龍裔', c: 'text-orange-300' });
    }
    if (clanActive()) out.push({ t: '血盟Buff', c: 'text-emerald-300' });
    var s = activeSets();
    for (var i = 0; i < s.length; i++) out.push({ t: s[i], c: 'text-amber-400' });   // 琥珀金＝裝備分頁套裝欄位的框光同色

    // ── 找王／迴避王 ────────────────────────────────────────────
    // 這兩個都設定在別的面板裡，戰鬥中完全看不出「現在到底有沒有在作用」；更麻煩的是它們會互相影響：
    // 沒指定要躲哪幾隻時，找王開著會把迴避整個壓住。玩家回報過「設了躲黑長者、勾與不勾一樣會遇到」
    // 就是這個狀況，而畫面上一點線索都沒有 → 這兩格要能看出「壓住了」。
    // ⚠️ 兩支來源外掛都可以被玩家關掉：關掉找王＝那格不顯示；關掉迴避外掛＝退回上游的「全部都躲」，
    //   而核心那顆勾選框仍在 → 照樣顯示「迴避王:全部」，都是正確的。
    var br = window.AFK_BOSSRING, ba = window.AFK_BOSSAVOID;
    var hunting = false;
    try { hunting = !!(br && typeof br.huntEnabled === 'function' && br.huntEnabled()); } catch (e) {}
    if (hunting) out.push({ t: '找王', c: 'text-sky-300', ti: '傳送控制戒指自動找 BOSS：場上沒王就用瞬移卷軸召一隻來' });
    var tchk = document.getElementById('set-teleport');
    if (tchk && tchk.checked) {
      var ids = null;
      try { ids = (ba && typeof ba.picked === 'function') ? ba.picked(mapState.current) : null; } catch (e2) {}
      var who = (!ids || !ids.length) ? '全部'
        : (ids.length === 1 && DB.mobs[ids[0]] ? DB.mobs[ids[0]].n : ids.length + ' 隻');
      var muted = hunting && (!ids || !ids.length);   // 沒指定＝全部都躲 → 這時才會被找王壓住
      out.push({
        t: '迴避王:' + who,
        c: muted ? 'text-slate-500' : 'text-rose-300',
        strike: muted,   // 灰色還是會被當成「只是比較不重要」，劃掉才一眼看得出「這條現在沒作用」
        ti: muted ? '自動找 BOSS 進行中，這張圖暫時不迴避。到「迴避對象」指定要躲哪幾隻，那幾隻就會照樣躲。'
          : '這張圖遇到這些頭目會用瞬移卷軸離開'
      });
    }
    return out;
  }

  function append() {
    var el = document.getElementById('dt-buffs');
    if (!el || el.querySelector('.afk-statusadd')) return;   // 沒有面板／本輪已補過就不做

    var spans = buffRows().map(function (r) {
      var sp = document.createElement('span');
      sp.className = 'afk-statusadd font-bold ' + r.c;
      sp.textContent = r.t;
      if (r.ti) sp.title = r.ti;
      // ⚠️ 用 inline style 不用 Tailwind 的 line-through:那份 css 是預先建置過的,
      //   grep 過 css/tailwind-built.css **沒有**這條 → 寫了會安靜不生效。
      if (r.strike) sp.style.textDecoration = 'line-through';
      return sp;
    });
    var track = buildSpan(); if (track) spans.push(track);   // 🔍 追蹤固定排最後（時間類，不是身上的增益）
    if (!spans.length) return;

    // 「狀態: 正常」＝沒有任何增益 → 把「正常」讓給我們這幾格；否則以 " / " 接在既有增益後面
    var first = el.firstChild, sep = ' / ';
    if (first && first.nodeType === 3 && /正常\s*$/.test(first.nodeValue)) {
      first.nodeValue = first.nodeValue.replace(/正常\s*$/, '');
      sep = '';
    }
    var abnormal = el.querySelector('div');   // 下方的「異常:」區塊（可能不存在）→ 要插在它前面
    for (var i = 0; i < spans.length; i++) {
      if (sep) el.insertBefore(document.createTextNode(sep), abnormal || null);
      sep = ' / ';
      el.insertBefore(spans[i], abnormal || null);
    }
  }

  function init() {
    if (typeof window.renderStatusEffects !== 'function') {
      console.warn('[AFK-trackinfo] 找不到 renderStatusEffects（上游可能改名），狀態欄補充停用。');
      return;
    }
    hookClanBuff();
    var orig = window.renderStatusEffects;
    window.renderStatusEffects = function () {
      var r = orig.apply(this, arguments);
      if (typeof state !== 'undefined' && state.ff) return r;   // 離線補跑期間不動畫面（原函式同樣早退）
      if (on()) { try { append(); } catch (e) {} }
      return r;
    };
    console.log('[AFK-trackinfo] hooks OK — 狀態欄補上魔物追蹤時間／龍裔／血盟 Buff／生效中套裝／找王／迴避王。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-trackinfo.js]', e);
    }

    // ── [M3.3 整併區段：afk-trackmaps.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-trackmaps.js — 魔物追蹤選單補上選不到的地圖
 *
 * 為什麼需要（2026-08-05 玩家回報「地獄奴隸沒有地圖可以追蹤」）：
 *   核心 obelMapList() 只掃 MAP_CATEGORIES 的 wild/dungeon/special/rift/pirate_island 五類，
 *   不在那五類的圖天生選不到。上游對這種圖的做法是逐張補進 OBEL_EXTRA_MAPS
 *   （遺忘之島途中/本島、風木地監就是這樣補的），本外掛把剩下沒補的一次補齊。
 *
 * 只補選單，不碰出怪判定，也不代表能進得去——
 *   核心 js/03 的判定是「tracking.map === mapState.current 且該怪在這張圖的怪表裡」，
 *   選進去之後兩個條件本來就成立；至於怎麼進場（交道具、母圖傳送…）一律照原本的規矩，
 *   追蹤選單只決定「到了那張圖之後哪隻怪變常見」。
 *
 * 一律無條件列出，不看背包/進度（使用者拍板）：清單不隨進度變動，行為單純可預期。
 *   代價：還沒解鎖的人也看得到，可能花 10 萬買了追蹤卻還進不去。
 *
 * ⚠️ 補的三批「來歷不同」，同步上游時照這張表判斷，別一律當成 bug 或一律當成刻意：
 *
 *   ① 黑暗妖精聖地(dark_elf_sanctuary) ＝ 補上游的漏
 *      上游 2026-06-30 建 OBEL_EXTRA_MAPS 時這張圖還不存在（2026-07-13 才誕生），
 *      之後沒回頭補。全核心沒有任何一句話說它不能追蹤——對照之下隱藏區/純BOSS房/攻城/攀登層
 *      每種排除都各有註解。它是唯一一張「8 種一般怪卻完全不能追蹤」的正常獵場，
 *      地獄奴隸(sanct_hellslave)自上游 v3.4.21 起只住這裡（遺物 奴隸粗布衫 的唯一來源）。
 *      → 上游哪天自己補了，本外掛偵測到重複會讓路。
 *
 *   ② 傲慢之塔2~10樓(pride_2_10) ＝ 刻意偏離上游設計
 *      上游 2026-07-19 只開放「持支配符 → 可追蹤 pride_N_(N+9)」，N 只列 11、21⋯91
 *      ＝剛好就是有支配符的九組；而支配符的道具說明把「城堡的魔物追蹤可指定該樓層區間的魔物」
 *      寫成自己的賣點 → 塔內追蹤本來是支配符特權，2~10樓沒有符（符只做了那九組）就不該能追蹤。
 *      我們選擇一律開放。
 *
 *   ③ 隱藏狩獵區域(hidden_*·6 張) ＝ 上游明確拒絕過，我們選擇推翻
 *      上游在建 OBEL_EXTRA_MAPS 的**同一個 commit**（2026-06-30，隱藏區系統上線後三天）
 *      寫下「🚫 隱藏狩獵區域…用戶要求不開放追蹤·維持只能由母圖傳送進入」——是看過之後的決定，不是遺漏。
 *      我們照樣開放：追蹤不會把人送進去，玩家仍得自己在母圖手動放傳送術／手動用瞬移卷軸才進得去，
 *      「只能由母圖傳送進入」這條並沒有被破壞。進去之後沒有時間限制、可以一直待著打，所以追蹤是有用的。
 *
 * 隱藏區的清單與名稱一律由核心的 HIDDEN_AREA_PARENT / HIDDEN_AREA_NAMES 推導，不寫死——
 *   上游增減隱藏區或改名都會自動跟上。名稱後面補「（母圖名）」是必要的不是裝飾：
 *   隱藏區的「黑魔法研究室」跟地監選單既有的 dark_magic_lab 完全同名、是兩張不同的圖，
 *   不標母圖會在下拉出現兩個一模一樣的選項。
 *
 * 掛接：只包 obelMapList（全域函式）。缺它就 warn 後停用。
 * ========================================================================== */
(function () {
  'use strict';

  var FIXED_MAPS = [
    { v: 'dark_elf_sanctuary', t: '黑暗妖精聖地' },
    { v: 'pride_2_10', t: '傲慢之塔2~10樓' }
  ];

  function enabled() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('trackmaps'); }

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'trackmaps', name: '追蹤可選的地圖變多', def: true, group: '遊戲玩法',
      desc: '可以追蹤黑暗妖精聖地、傲慢之塔2~10樓與象牙塔密室等隱藏區域'
    });
  }

  //   HIDDEN_AREA_PARENT / HIDDEN_AREA_NAMES 是核心的頂層 const → 不掛 window，只能用裸名讀
  //   （寫 window.HIDDEN_AREA_NAMES 會靜默拿到 undefined）。js/15 讀它們也是同一種寫法。
  function hiddenMaps() {
    var out = [];
    if (typeof HIDDEN_AREA_PARENT === 'undefined' || typeof HIDDEN_AREA_NAMES === 'undefined') return out;
    for (var parent in HIDDEN_AREA_PARENT) {
      var v = HIDDEN_AREA_PARENT[parent], name = HIDDEN_AREA_NAMES[v];
      if (!name) continue;
      var pe = (typeof mapEntryOf === 'function') ? mapEntryOf(parent) : null;
      out.push({ v: v, t: name + (pe && pe.t ? '（' + pe.t + '）' : '') });
    }
    return out;
  }

  function init() {
    var orig = window.obelMapList;
    if (typeof orig !== 'function') { console.warn('[AFK-trackmaps] 缺 obelMapList，停用'); return; }
    window.obelMapList = function () {
      var out = orig.apply(this, arguments);
      if (!enabled() || !Array.isArray(out)) return out;
      if (typeof DB === 'undefined' || !DB.maps) return out;   // DB 同樣是頂層 const，裸名讀
      FIXED_MAPS.concat(hiddenMaps()).forEach(function (e) {
        if (!DB.maps[e.v]) return;
        if (out.some(function (x) { return x && x.v === e.v; })) return;   // 上游自己補了就讓路，不出現兩筆
        out.push({ v: e.v, t: e.t });
      });
      return out;
    };
    console.log('[AFK-trackmaps] hooks OK — 追蹤選單補上 ' + (FIXED_MAPS.length + hiddenMaps().length) + ' 張圖。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-trackmaps.js]', e);
    }

    // ── [M3.3 整併區段：afk-relicguard.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-relicguard.js — 背包「快速廢品」的全選不要把遺物一起標成廢品
 *
 * 上游的快速廢品面板按「全選」＝該分頁所有未鎖定物品全部勾起來，遺物（🏺）也在內；
 * 玩家想一次清掉一堆雜物時，很容易連遺物一起標成廢品被自動賣掉（玩家回報）。
 *
 * 本外掛只縮小「全選」這顆的作用範圍：
 *   ・全選／取消全選 → 只動非遺物；已經手動勾起來的遺物不會被它連帶勾起或取消。
 *   ・全選框的打勾狀態（含半選）也只看非遺物，否則會出現「明明全選了框卻沒滿」。
 *   ・遺物仍可逐件手動勾選 → 真的想丟的人照樣丟得掉，只是不會「順手」被丟。
 *
 * 作法：包核心的 quickJunkSelectAll()（換掉全選行為）與 buildQuickHeader()（修正表頭那顆
 *   checkbox 的狀態），資格判定沿用核心的 _qjEligibleItems/isRelic（單一真相，上游改規則自動跟著改）。
 *   任何一支核心函式不在 → 印 warn 後安靜停用，不影響遊戲。
 *
 * 掛接：在 index.html 的 </body> 前 <script src="afk-relicguard.js">。
 * ========================================================================== */
(function () {
  'use strict';

  function on() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('relicguard'); }

  // 全選的作用範圍＝核心認定「可批次標記廢品」的物品扣掉遺物
  function selectable(type) {
    return _qjEligibleItems(type).filter(function (i) { return !isRelic(DB.items[i.id]); });
  }

  function init() {
    var missing = ['quickJunkSelectAll', 'buildQuickHeader', '_qjEligibleItems', 'isRelic', 'renderTabs']
      .filter(function (n) { return typeof window[n] !== 'function'; });
    if (missing.length || typeof quickJunk === 'undefined') {
      console.warn('[AFK-relicguard] 缺少核心函式/狀態（' + (missing.join(',') || 'quickJunk') + '），遺物保護停用。');
      return;
    }

    var origSelectAll = window.quickJunkSelectAll;
    window.quickJunkSelectAll = function (type, checked) {
      if (!on()) return origSelectAll.apply(this, arguments);
      var st = quickJunk[type];
      selectable(type).forEach(function (i) { if (checked) st.sel[i.uid] = true; else delete st.sel[i.uid]; });
      renderTabs(true);
    };

    var origHeader = window.buildQuickHeader;
    window.buildQuickHeader = function (type) {
      var hdr = origHeader.apply(this, arguments);
      if (!on() || !quickJunk[type] || !quickJunk[type].active) return hdr;
      try {
        var cb = hdr.querySelector('label input[type="checkbox"]');
        if (!cb) return hdr;
        var list = selectable(type), sel = quickJunk[type].sel;
        var all = list.length > 0 && list.every(function (i) { return sel[i.uid]; });
        cb.checked = all;
        cb.indeterminate = !all && list.some(function (i) { return sel[i.uid]; });
      } catch (e) {}
      return hdr;
    };

    console.log('[AFK-relicguard] hooks OK — 快速廢品的「全選」不再包含遺物。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-relicguard.js]', e);
    }

    // ── [M3.3 整併區段：afk-wpnfix.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-wpnfix.js — 補上游漏掉的武器設定（說明有寫、資料沒實作的那種）
 *
 * 新武器的說明文字會列出特效（「切割；貫穿；弱點曝光…」），但真正讓特效生效的是
 * 物品資料上的欄位、以及 js/10 的武器分類表 `WEAPON_TAGS`。作者漏填時武器照樣能穿能打，
 * 只有那個特效安靜地不觸發——沒有錯誤訊息，玩家只覺得「這把怪怪的」。
 *
 * 本檔逐件補回「說明已經寫、資料卻沒有」的部分（2026-08-03 全武器掃過一輪，玩家回報三件）：
 *   飛翼的混沌雙刀   缺分類「雙刀」→ 出血精通不出血、雙刃 5%、黑妖雙重破壞、暗影套裝 3 件爆擊
 *                     全部不觸發，攻速還被當成雙手劍（雙擊照常，因為 comboRate 直接寫在資料上）
 *   猴子的金箍棒     缺分類「單手鈍器」→ 說明寫的鈍擊（命中後拖慢敵人出手 1 秒）不觸發（貫穿它本來就有，寫在物品資料上）
 *   烈炎燒灼的滾燙巨劍 缺 eff:'cleave' → 說明寫的切割（重擊後攻速 +20%）不觸發
 *   凜冽的青色火炎    缺 weakExpose → 說明寫的弱點曝光疊不了層（它的屠宰者正是吃這個層數）
 *   火山怪獸的熔岩噴嘴 缺 weakExpose → 同上
 *
 * 一律「只在上游是空的時候才補」，作者哪天自己填了就原樣放行，不會蓋掉他的值、
 * 也不必回頭刪這支（自動讓路）。
 *
 * 另一類（2026-08-15 加）：**資料有、但程式碼那條路沒接上**——
 *   共鳴奇古獸「幻影衝擊」、寒冰奇古獸「心靈破壞」、解除封印的巴風特魔杖「熾焰地裂術」
 *   這三把的內建魔法傷害，沒有經過幻覺套裝的鉤子 illusionMagicDmg()，
 *   於是 2 件的回 MP、5 件的傷害加倍都吃不到。而幻覺套裝的說明就寫著「魔爆及**武器內建**／
 *   免費觸發魔法」，同一批的 spellProc / procSkill / 立方 / 魔爆 / 紅惡靈逆襲也全都接上了；
 *   上游刻意排除的三種（一般傷害法術／共鳴／反射）則是「有呼叫但傳 false」並附註解 → 這三把是漏接。
 *   兩把奇古獸還是幻術士專屬武器，跟幻覺套裝本來就是同一套配裝，最該吃到的反而漏掉。
 *   這一條外掛包不住（傷害在核心函式內部算完就直接扣血），走核心補丁 12 開一個鉤子回來問這支，
 *   本檔只回答「要不要修」＝同一個 wpnfix 開關。玩家關掉＝原版行為，不必重載頁面。
 *
 * 掛接：在 index.html 的 </body> 前 <script src="afk-wpnfix.js">。
 * ========================================================================== */
(function () {
  'use strict';

  // 分類表（js/10 WEAPON_TAGS）漏登記的
  var MISSING_TAGS = {
    relic_wing_chaos_blades: ['雙刀'],      // 飛翼的混沌雙刀（黑暗妖精遺物）
    relic_monkey_staff: ['單手鈍器']        // 猴子的金箍棒（說明就寫「單手鈍器。」）
  };
  // 物品資料漏填的欄位（值＝說明文字承諾的那個特效所需要的）
  var MISSING_FIELDS = {
    relic_scorch_greatsword: { eff: 'cleave' },   // 說明第一項就是「切割」
    relic_cold_blueflame: { weakExpose: true },   // 說明第一項就是「弱點曝光」
    relic_lava_nozzle: { weakExpose: true }
  };
  // ⚠ 金箍棒不必補貫穿：js/10 有條「所有鈍器/鋼爪都給 ignHardSkin」的批次規則是照分類表跑的，
  //   它沒分類本該漏掉，但作者在物品資料上直接寫了 ignHardSkin: true → 已經有了，別再補一次。

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'wpnfix', name: '補武器漏掉的特效', group: '遊戲玩法', def: true,
      desc: '幾把武器的說明有寫、原版卻沒生效的特效（切割、弱點曝光、鈍擊、出血精通、內建魔法沒吃到幻覺套裝…）補回來'
    });
  }
  function on() { try { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('wpnfix'); } catch (e) { return true; } }

  // 核心補丁 12 在四個扣血點問這支：回 true 才讓那筆傷害走幻覺套裝的鉤子。
  // 每次觸發才問一次（奇古獸 1%+強化、巴風特杖 25%），成本可忽略；不快取才能即時反映開關。
  window.__afkIlluWpnFix = on;

  // ⚠ getWeaponTags 只有下面的分類補丁需要，缺了不能讓整支停掉——幻覺那條（上面的鉤子）跟它無關。
  if (typeof window.getWeaponTags === 'function') {
    var _orig = window.getWeaponTags;
    window.getWeaponTags = function (id) {
      var tags = _orig.apply(this, arguments);
      if (tags && tags.length) return tags;   // 上游有登記（含日後補上）→ 一律以上游為準
      var fix = on() ? MISSING_TAGS[id] : null;
      return fix || tags;                     // 回同一個陣列實例，與上游一致（呼叫端只讀不改）
    };
  } else {
    console.warn('[AFK-wpnfix] 找不到 getWeaponTags，武器分類補丁停用（其餘照常）。');
  }

  // 欄位型的補丁沒有「每次呼叫」的掛點，只能在載入時寫進 DB.items；
  // 玩家關掉這支要重載頁面才會退回原版（開關面板本來就要重載，與其他外掛一致）。
  var patched = 0;
  try {
    if (on() && typeof DB !== 'undefined' && DB.items) {
      for (var id in MISSING_FIELDS) {
        var d = DB.items[id]; if (!d) continue;
        var f = MISSING_FIELDS[id];
        for (var k in f) { if (!d[k]) { d[k] = f[k]; patched++; } }   // 上游已填就不動
      }
    }
    // 攻速家族(js/01 atkSpdFamily)會把結果快取在 d._spdFam；若在本檔載入前已被算過，
    // 那份是「沒有分類」時算出來的，要丟掉才會用補上的分類重算。
    if (typeof DB !== 'undefined' && DB.items) {
      for (var tid in MISSING_TAGS) { if (DB.items[tid]) delete DB.items[tid]._spdFam; }
    }
  } catch (e) {}

  console.log('[AFK-wpnfix] hooks OK — 補了 ' + Object.keys(MISSING_TAGS).length + ' 件武器的分類、' + patched + ' 個漏填欄位，幻覺套裝鉤子已就位。');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-wpnfix.js]', e);
    }

    // ── [M3.3 整併區段：afk-relicvariant.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-relicvariant.js — 「怪名的裝備名」那批遺物：物品說明的適用職業照實際規則顯示
 *
 * 上游 v3.9 用 RELIC_EQUIPMENT_VARIANTS 一次補了 100 件遺物變體(id relic_echo_*、欄位 relicBaseId)。
 *   能不能裝:js/08 checkCanEquip 會先換成原型、照原型的完整規則判(黑暗妖精／幻術士／龍騎士／戰士／王族
 *   各有自己的 xxxEquipOk 清單)。
 *   物品說明:js/10 buildItemDescHTML 畫「適用職業」logo 時,遺物仍一律只看 req 白名單——沒換成原型。
 *   兩邊不一致 → 64 處多列或少列職業(例:骷髏槍兵的矛 說明列 8 職業,實際只有騎士/妖精/法師/王族穿得上)。
 *
 * 作法:包 buildItemDescHTML,只對有 relicBaseId 的物品,把那排 class-eq-icon 換成照真實規則算的那排
 *   (順序、檔名、屬性照抄 js/10 的 _EQ_CLASSES 那段)。其他物品原樣放行。
 *   職業規則 canEquip 掛在 window.AFK_EQUIP_CLASS,掉落查詢詳情與小百科裝備篩選也讀它(唯一一份);
 *   它是純規則、不改遊戲行為,所以在開關閘門之前就掛上——關掉本開關只讓物品說明回到原版樣子,
 *   小百科的職業篩選照樣是對的。
 *
 * 掛接:index.html </body> 前(afk-plugin-block.html,排在 afk-wpnfix 之後)。
 * ========================================================================== */
(function () {
  'use strict';

  // 某職業能否裝備:照 js/08 checkCanEquip 的職業部分(不含精通／負重這類看角色當下狀態的放寬)。
  function canEquip(d, id, cls) {
    if (cls === 'all') return true;
    try {
      if (d.relicBaseId !== undefined && typeof d.relicBaseId === 'string' && DB.items[d.relicBaseId]) { id = d.relicBaseId; d = DB.items[id]; }
      if (typeof isRelic === 'function' && isRelic(d) && typeof reqAllowsClass === 'function') return reqAllowsClass(d, cls);
      if (cls === 'dark' && typeof darkEquipOk === 'function') return darkEquipOk(d, id);
      if (cls === 'illusion' && typeof illusionEquipOk === 'function') return illusionEquipOk(d, id);
      if (cls === 'dragon' && typeof dragonEquipOk === 'function') return dragonEquipOk(d, id);
      if (cls === 'warrior' && typeof warriorEquipOk === 'function') return warriorEquipOk(d, id);
      if (cls === 'royal' && typeof royalEquipOk === 'function') return royalEquipOk(d, id);
      if (typeof reqAllowsClass === 'function') return reqAllowsClass(d, cls);
    } catch (e) {}
    return true;
  }
  window.AFK_EQUIP_CLASS = { canEquip: canEquip };

  if (window.AFK_TOGGLES) AFK_TOGGLES.register({
    id: 'relicvariant', name: '修正遺物的適用職業', group: '系統與其他', def: true,
    desc: '「怪名的裝備名」那批遺物，物品說明上的適用職業改成實際穿得上的職業'
  });

  if (typeof buildItemDescHTML !== 'function' || typeof DB === 'undefined') {
    console.warn('[AFK-relicvariant] 找不到 buildItemDescHTML，停用（遊戲照常運作）。');
    return;
  }

  var CLASS_LOGOS = [['knight', '騎士'], ['elf', '妖精'], ['mage', '法師'], ['dark', '黑暗妖精'], ['illusion', '幻術士'], ['dragon', '龍騎士'], ['warrior', '戰士'], ['royal', '王族']];
  var LOGO_RE = /<img\b[^>]*\bclass="[^"]*class-eq-icon[^"]*"[^>]*>/g;
  function fixLogos(html, id) {
    var d = DB.items[id], first = true;
    var logos = CLASS_LOGOS.filter(function (c) { return canEquip(d, id, c[0]); }).map(function (c) {
      return '<img src="assets/logo/' + c[1] + 'icon.png" alt="' + c[1] + '" title="' + c[1] + '" class="class-eq-icon" onerror="this.style.display=\'none\';">';
    }).join('');
    return String(html).replace(LOGO_RE, function () { if (!first) return ''; first = false; return logos; });
  }

  var _orig = buildItemDescHTML;
  buildItemDescHTML = function (item) {
    var html = _orig.apply(this, arguments);
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('relicvariant')) return html;
    try {
      var d = item && DB.items[item.id];
      if (d && d.relicBaseId !== undefined && typeof html === 'string') return fixLogos(html, item.id);
    } catch (e) {}
    return html;
  };

  console.log('[AFK-relicvariant] hooks OK');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-relicvariant.js]', e);
    }

    // ── [M3.3 整併區段：afk-retrial.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-retrial.js — 試煉批次兌換：試煉道具持續掉落＋自訂數量重複兌換（不動試煉狀態）
 *
 * 原版的職業試煉（15/30/45 級＝player.trialQ、50 級＝player.trialStage）每個角色
 * 只能完成一次，且試煉道具「達需求數量即停止掉落」。本外掛：
 *   ・外掛開啟時試煉道具「持續掉落」：無視「達量即停」與「已完成就不掉」，
 *     照原版規則 100% 掉落，掛機可累積多份材料。
 *   ・原版試煉 UI 下方加「🔌 外掛批次兌換」：顯示持有量，數量輸入＋「全部」＋
 *     兌換鈕，一次扣 N 份材料、發 N 份獎勵（發獎照抄核心 trialQComplete 的流程，
 *     含 _tradLootCtx 傳統模式強化值上下文）。
 *
 * 🔑 設計原則：player.trialQ / player.trialStage 等試煉狀態「只讀不寫」——接取、
 *   完成、開魔族神殿全部走原版流程；外掛兌換只是「扣道具＋發獎勵」，跟一般
 *   NPC 兌換同一類寫入，把出錯面壓到最小。
 *
 * 適用範圍：15/30/45 級試煉「已接取之後」（進行中或已完成）；50 級試煉「走到
 *   最終兌換階段之後」。前置階段照原版打（那些只是開門劇情，沒有可刷的獎勵；
 *   50 級階段道具多半 maxHold 1，也維持原版掉落行為）。
 *
 * 注意：上游離線/背景分頁結算（js/27）本來就不發試煉道具（_offlineTrialItem 一律
 *   跳過），所以「掛機」＝遊戲開著在前景跑才會掉；本外掛不去動那套統計結算。
 *
 * 作法：純外掛，包三支核心全域函式——trialItemActive()（放寬掉落閘）與
 *   trialQHTML()／build50TrialHTML()（注入外掛區塊），不需任何核心補丁。
 *   任何核心函式不在 → 印 warn 後安靜停用，不影響遊戲。
 *
 * 掛接：在 index.html 的 </body> 前 <script src="afk-retrial.js">。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'retrial', name: '試煉批次兌換', group: '遊戲玩法', def: true,
      desc: '試煉道具會一直掉（收滿了、已完成也照掉），面板可一次兌換多份獎勵'
    });
  }
  function on() { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('retrial'); }

  var MAX_EX = 100;   // 單次兌換上限：發獎勵是逐件 gainItem（含重繪/存檔），一次幾百件會把畫面卡死

  // 在區塊 HTML 的最後一個 </div> 之前塞入內容（落在同一張卡片內）
  function inject(html, extraHtml) {
    var i = html.lastIndexOf('</div>');
    if (i < 0) return html;
    return html.slice(0, i) + extraHtml + html.slice(i);
  }

  function rerender(rr) {
    if (typeof window._trialRerender === 'function') _trialRerender(rr);
    else if (typeof closeNpcInteraction === 'function') closeNpcInteraction();
  }

  // 15/30/45：目前材料可兌換幾份
  function setsOfQ(c) {
    var n = Infinity;
    c.reqs.forEach(function (p) { n = Math.min(n, Math.floor(questCountId(p[0]) / (p[1] || 1))); });
    return isFinite(n) ? n : 0;
  }
  function qtyVal(id, max) {
    var el = document.getElementById(id), v = el ? parseInt(el.value) : 1;
    if (!v || v < 1) v = 1;
    return Math.min(v, max);
  }
  // 照抄核心 trialQComplete/trialRun 的發獎方式（傳統模式：獎勵裝備隨機自帶強化值）
  function grant(rewardIds, times) {
    var _sv = _tradLootCtx; _tradLootCtx = true;
    try {
      for (var i = 0; i < times; i++) rewardIds.forEach(function (id) { gainItem(id, 1, false, false); });
    } finally { _tradLootCtx = _sv; }
  }

  // ── 外掛區塊 HTML（qk＝qty input id）──
  function blockHTML(matsHtml, sets, qk, exCall, rewardNote) {
    var h = '<div class="mt-2 p-2 rounded border border-slate-600">'
      + '<div class="text-sky-300 font-bold text-xs mb-1">🔌 外掛批次兌換（道具會持續掉落）</div>'
      + '<div class="text-xs text-slate-400 mb-1">目前持有：' + matsHtml + (rewardNote || '') + '</div>';
    if (sets >= 1) {
      var cap = Math.min(sets, MAX_EX);
      h += '<div class="flex items-center gap-2 flex-wrap">'
        + '<input id="' + qk + '" type="number" min="1" max="' + cap + '" value="1" onclick="event.stopPropagation()"'
        + ' class="w-16 bg-slate-900 border border-slate-600 text-white text-center rounded py-1">'
        + '<button class="btn px-3 py-1 text-sm font-bold bg-slate-700 border-slate-500" onclick="document.getElementById(\'' + qk + '\').value=' + cap + '">全部</button>'
        + '<button class="btn bg-emerald-800 hover:bg-emerald-700 py-1 px-4 font-bold text-sm" onclick="' + exCall + '">兌換（最多 ×' + cap + '）</button>'
        + (sets > MAX_EX ? '<span class="text-xs text-slate-500">單次上限 ' + MAX_EX + '，可分多次兌換</span>' : '')
        + '</div>';
    } else {
      h += '<div class="text-xs text-slate-500">材料不足 1 份，無法兌換。</div>';
    }
    return h + '</div>';
  }

  window.AFK_RETRIAL = {
    exQ: function (key, rr) {
      if (!on()) return;
      var c = TRIAL_Q[key];
      if (!c || !player || !player.cls || player.cls !== c.cls) return;
      var sets = setsOfQ(c);
      if (sets < 1) { logSys('<span class="text-red-400 font-bold">材料不足，無法兌換。</span>'); return; }
      var n = qtyVal('afk-rt-qty-' + key, Math.min(sets, MAX_EX));
      c.reqs.forEach(function (p) { questConsumeId(p[0], (p[1] || 1) * n); });
      grant(c.rewards, n);
      logSys('<span class="c-legend font-bold">🔌 外掛批次兌換 ×' + n + '：</span><span class="text-amber-200">獲得 '
        + c.rewards.map(function (id) { return DB.items[id].n + '×' + n; }).join('、') + '。</span>');
      saveGame(); if (typeof renderTabs === 'function') renderTabs(); rerender(rr);
    },
    ex50: function () {
      if (!on() || !player || !player.cls) return;
      var cfg = TRIAL_50_CFG[player.cls];
      if (!cfg) return;
      var need = cfg.exMatCnt || 1, sets = Math.floor(questCountId(cfg.exMat) / need);
      if (sets < 1) { logSys('<span class="text-red-400 font-bold">材料不足，無法兌換。</span>'); return; }
      var n = qtyVal('afk-rt-qty-t50', Math.min(sets, MAX_EX));
      questConsumeId(cfg.exMat, need * n);
      grant(cfg.rewards.map(function (r) { return r.id; }), n);
      logSys('<span class="c-legend font-bold">🔌 外掛批次兌換 ×' + n + '：</span><span class="text-amber-200">獲得 '
        + cfg.rewards.map(function (r) { return r.nm + '×' + n; }).join('、') + '。</span>');
      saveGame(); if (typeof renderTabs === 'function') renderTabs();
      var f = window['AFK_RETRIAL_R50_' + cfg.npc];   // 由 build50TrialHTML wrapper 記錄的重繪函式
      if (typeof f === 'function') { var _c = document.getElementById('interaction-content'); if (_c) { f(_c); return; } }
      if (typeof closeNpcInteraction === 'function') closeNpcInteraction();
    }
  };

  function init() {
    var missing = ['trialQHTML', 'build50TrialHTML', 'trialQState', 'trialItemActive', 'questCountId', 'questConsumeId', 'gainItem', 'saveGame', 'logSys']
      .filter(function (n) { return typeof window[n] !== 'function'; });
    if (missing.length || typeof TRIAL_Q === 'undefined' || typeof TRIAL_50_CFG === 'undefined'
      || typeof TRIAL_ITEM_Q === 'undefined' || typeof TRIAL50_ITEM === 'undefined') {
      console.warn('[AFK-retrial] 缺少核心函式/資料（' + (missing.join(',') || 'TRIAL_*') + '），試煉批次兌換停用。');
      return;
    }

    // 掉落閘放寬（外掛開著就生效）：
    //   15/30/45：已接取過（進行中或已完成）就掉、無視達量即停；
    //   50 級：走到最終兌換階段之後（含已完成）最終材料照掉。
    //   未接取／前置階段＝原版行為原封不動（orig 回 true 的一律照舊）。
    var origActive = window.trialItemActive;
    window.trialItemActive = function (id) {
      var r = origActive.apply(this, arguments);
      if (r || !on()) return r;
      try {
        if (!player || !player.cls) return r;
        var ks = TRIAL_ITEM_Q[id];
        if (ks) return ks.some(function (k) { return TRIAL_Q[k].cls === player.cls && trialQState(k) >= 1; });
        var t = TRIAL50_ITEM[id];
        if (t && t.ex && player.cls === t.cls) {
          var cfg = TRIAL_50_CFG[player.cls];
          return !!cfg && (player.trialStage || 0) >= cfg.stages.length + 1;
        }
      } catch (e) {}
      return r;
    };

    var origQ = window.trialQHTML;
    window.trialQHTML = function (key, rr) {
      var out = origQ.apply(this, arguments);
      try {
        var c = TRIAL_Q[key];
        if (!on() || !out || !c || trialQState(key) < 1) return out;   // 未接取：維持原版（先走原版接取）
        var matsHtml = c.reqs.map(function (p) { return DB.items[p[0]].n + '×' + questCountId(p[0]); }).join('、');
        var rw = '　→ 每份獎勵：' + c.rewards.map(function (id) { return DB.items[id].n; }).join('＋');
        return inject(out, blockHTML(matsHtml, setsOfQ(c), 'afk-rt-qty-' + key,
          'AFK_RETRIAL.exQ(\'' + key + '\',\'' + rr + '\')', rw));
      } catch (e) {}
      return out;
    };

    var orig50 = window.build50TrialHTML;
    window.build50TrialHTML = function (npcName) {
      var out = orig50.apply(this, arguments);
      try {
        if (!on() || !player || !player.cls) return out;
        var cfg = TRIAL_50_CFG[player.cls];
        if (!cfg || cfg.npc !== npcName) return out;
        var st = player.trialStage || 0, nStages = cfg.stages.length;
        if (st < nStages + 1) return out;   // 還沒走到最終兌換階段：維持原版
        // 記錄「這位 NPC 的重繪函式」給 ex50 就地重繪用（核心沒把呼叫端函式名傳進來，改由已知對照）
        var R50 = { '迪嘉勒廷': 'renderDigallatin', '希蓮恩': 'renderShenien', '多文': 'renderDuwen', '普洛凱爾': 'renderProcel' };
        window['AFK_RETRIAL_R50_' + npcName] = R50[npcName] ? window[R50[npcName]] : null;
        var need = cfg.exMatCnt || 1;
        var matsHtml = cfg.exMatNm + '×' + questCountId(cfg.exMat) + '（每份需 ' + need + ' 個）';
        var rw = '　→ 每份獎勵：' + cfg.rewards.map(function (r) { return r.nm; }).join('＋');
        var block = '<div class="px-4 pb-4">'
          + blockHTML(matsHtml, Math.floor(questCountId(cfg.exMat) / need), 'afk-rt-qty-t50', 'AFK_RETRIAL.ex50()', rw)
          + '</div>';
        return out + block;   // 50 級各分支結尾都已把卡片關掉，直接接在後面
      } catch (e) {}
      return out;
    };

    console.log('[AFK-retrial] hooks OK — 試煉批次兌換/持續掉落就緒。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_WORLD_SYSTEMS:afk-retrial.js]', e);
    }
    }

    return {
        MODULES: MODULES,
        count: MODULES.length
    };
});
