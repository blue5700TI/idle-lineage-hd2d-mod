/**
 * core/codex-service.js — v4.0 原生圖鑑查詢、選角神龕槽、木人場、賽狗與 PWA 對帳服務
 *
 * v4.0 M3.3 原生核心整併模組（UMD，瀏覽器端無條件雙寫 window.L1_CODEX_SERVICE）。
 * 整併清單（依嚴格執行順序，並完整保留各自 AFK_TOGGLES 獨立逃生門）：
 *   afk-slotinfo.js, afk-loadslots.js, afk-dex.js, afk-training.js, afk-itemsearch.js, afk-toast.js, afk-notip.js, afk-dollcursor.js, afk-dograce.js, afk-pwa.js, afk-sw.js
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.L1_CODEX_SERVICE = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var MODULES = ["slotinfo","loadslots","dex","training","itemsearch","toast","notip","dollcursor","dograce","pwa","sw"];

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    // ── [M3.3 整併區段：afk-slotinfo.js] ─────────────────────────────────────
    try {
/*
 * afk-slotinfo.js — 選角/載入畫面的「額外掛機資訊」掛載外掛(桌機 + 手機共用)
 *
 * 職責:在原作者 renderLoadSelect 渲染的選角卡片「底部疊一層」📍 目前掛在哪張地圖、
 *   ⏱ 已掛機多久、席琳世界狀態。
 *   只「疊加」、絕不清空 → 原作者的角色立繪與卡片內容原封不動,桌機與手機共用同一份邏輯。
 *   對外仍暴露 window.AFK_SLOTINFO.read(slot) → { mapName, idleText, sherine }(純資料、無 DOM)供他人取用。
 *
 * 資料來源:afk-offline 寫的即時地圖記錄 afk_map_<slot>(較準)、最後活躍心跳 afk_ts_<slot>;
 *   讀不到 afk_map_ 就退回存檔 blob 的 ms.current。地圖中文名與離線上限走 window.__afk。
 *   席琳世界狀態讀存檔 blob 的 player.sherineWorld / sherineMad。
 *
 * 優雅降級:renderLoadSelect / __afk 不存在就安靜停用,不弄壞畫面。
 */
(function () {
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('slotinfo')) return;   // 🎚️ 外掛開關:關掉就透明放行原版行為
  // 把離線毫秒數格式化成「X 天 Y 小時 / X 小時 Y 分 / X 分鐘 / 剛剛」
  function fmtIdle(ms) {
    if (ms < 0) ms = 0;
    var s = Math.floor(ms / 1000);
    if (s < 60) return '剛剛';
    var m = Math.floor(s / 60);
    if (m < 60) return m + ' 分鐘';
    var h = Math.floor(m / 60), rm = m % 60;
    if (h < 24) return rm ? (h + ' 小時 ' + rm + ' 分') : (h + ' 小時');
    var d = Math.floor(h / 24), rh = h % 24;
    return rh ? (d + ' 天 ' + rh + ' 小時') : (d + ' 天');
  }

  // 唯一資料源:給一個存檔位編號,回「掛機地圖中文名」與「已掛機多久」文字(沒有就回空字串)
  function read(slot) {
    // 存檔解析一次:優先用原作的 _lzGet(解壓 LZ1) + _saveUnwrap(去簽章),才讀得到壓縮存檔的 ms/p。
    var save = null;
    try {
      var _raw = (typeof _lzGet === 'function') ? _lzGet('lineage_idle_save_' + slot) : localStorage.getItem('lineage_idle_save_' + slot);
      if (_raw && typeof _saveUnwrap === 'function') _raw = _saveUnwrap(_raw).payload;
      if (_raw) save = JSON.parse(_raw);
    } catch (e) {}

    var mapId = '';
    try { mapId = localStorage.getItem('afk_map_' + slot) || ''; } catch (e) {}
    if (!mapId && save && save.ms) mapId = save.ms.current || '';
    var mapName = '';
    if (mapId) mapName = (window.__afk && typeof window.__afk.mapName === 'function') ? window.__afk.mapName(mapId) : mapId;

    var ts = 0; try { ts = +localStorage.getItem('afk_ts_' + slot) || 0; } catch (e) {}
    var idleText = '';
    if (ts > 0) {
      var idleMs = Date.now() - ts;
      var capH = (window.__afk && window.__afk.capHours) || 24;   // 離線收益上限(小時),讀核心離線模組
      idleText = '⏱ 已掛機 ' + fmtIdle(idleMs);
      if (idleMs >= capH * 3600000) idleText += '（收益上限 ' + capH + ' 小時）';   // 顯示真實時間,超過上限時提醒收益封頂
    }

    // 🔮 席琳世界狀態:存於 player.sherineWorld / player.sherineMad(兩者互斥),回 '' / 'world' / 'mad'
    var p = save && save.p;
    var sherine = p ? (p.sherineMad ? 'mad' : (p.sherineWorld ? 'world' : '')) : '';

    return { mapName: mapName, idleText: idleText, sherine: sherine };
  }

  window.AFK_SLOTINFO = { version: '1.0.0', read: read };

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // --- 卡片式選角(openLoadSelect/renderLoadSelect)：卡片在 #load-slot-grid，每張是角色立繪。
  //   掛機資訊直接疊在「每張卡底部」，一頁 4 張一眼全看到(使用者要求，不用只顯示選中角色的共用資訊面板)。
  //   read() 無資料的卡(空位)略過。
  var CAP_BASE = 'position:absolute;z-index:3;pointer-events:none;display:flex;flex-flow:column;align-items:center;gap:1px;padding:4px 5px 5px;font-size:.64rem;line-height:1.3;font-weight:700;text-align:center;text-shadow:0 1px 2px #000;';
  var CAP_ALONE = 'left:0;right:0;bottom:0;background:linear-gradient(to top,rgba(2,6,23,.95),rgba(2,6,23,.72) 62%,transparent);';
  var UPSTREAM_DETAIL_BOTTOM_PCT = 0.025;   // 上游 .load-offline-detail 的 bottom:2.5%

  // 上游 v3.7.39 起自己在卡片底部畫「離線 / 10分 · 經 xx 金 xx · 地圖名」(.load-offline-detail)，
  // 佔掉整條底緣 → 席琳標籤要疊到它上方，否則會把地圖名那行壓掉。該區塊由上游每 2 秒重繪
  // (出現/消失/高度都會變)，所以定位每次現量，並靠 grid 的 MutationObserver 跟著重算。
  function placeCaption(card, cap) {
    var det = card.querySelector('.load-offline-detail');
    if (!det) { cap.style.cssText = CAP_BASE + CAP_ALONE; return; }
    var gap = card.getBoundingClientRect().height * UPSTREAM_DETAIL_BOTTOM_PCT;
    cap.style.cssText = CAP_BASE
      + 'left:4%;right:4%;bottom:' + Math.round(det.getBoundingClientRect().height + gap) + 'px;'
      + 'background:rgba(2,6,23,.9);';
  }

  function decorateCards() {
    var grid = document.getElementById('load-slot-grid');
    if (!grid) return;
    var cards = grid.querySelectorAll('.load-slot-card');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var old = card.querySelector('.afk-card-slotinfo'); if (old) old.remove();   // 每次重繪清舊的
      var slot = parseInt(card.getAttribute('data-slot'), 10);
      if (!slot) continue;
      var info = read(slot);
      if (!info.mapName && !info.idleText && !info.sherine) continue;
      try { if (getComputedStyle(card).position === 'static') card.style.position = 'relative'; } catch (e) {}
      var html = '';
      if (info.sherine) html += '<span style="color:' + (info.sherine === 'mad' ? '#fb7185' : '#4ade80') + ';">' + (info.sherine === 'mad' ? '🔥 瘋狂席琳' : '🔮 席琳世界') + '</span>';
      if (info.mapName) html += '<span style="color:#e2e8f0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;">📍 ' + esc(info.mapName) + '</span>';
      if (info.idleText) html += '<span style="color:#cbd5e1;">' + esc(info.idleText.replace('⏱ 已掛機 ', '⏱ ')) + '</span>';
      var cap = document.createElement('span');
      cap.className = 'afk-card-slotinfo';
      cap.innerHTML = html;
      card.appendChild(cap);
      placeCaption(card, cap);
    }
    watchGrid(grid);
  }

  var _watched = null;
  function watchGrid(grid) {
    if (_watched === grid || typeof MutationObserver !== 'function') return;
    _watched = grid;
    new MutationObserver(function () {
      grid.querySelectorAll('.afk-card-slotinfo').forEach(function (cap) { placeCaption(cap.parentNode, cap); });
    }).observe(grid, { childList: true, subtree: true });
  }
  function wrapRenderLoad() {
    if (typeof window.renderLoadSelect !== 'function' || window.renderLoadSelect.__afkSlotInfo) return false;
    var orig = window.renderLoadSelect;
    var wrapped = function () { orig.apply(this, arguments); try { decorateCards(); } catch (e) {} };
    wrapped.__afkSlotInfo = true;
    window.renderLoadSelect = wrapped;
    return true;
  }

  if (wrapRenderLoad()) {            // 卡片式選角:每張卡底部疊掛機資訊
    console.log('[AFK-slotinfo] hooks OK — 選角卡片附加掛機地點/已掛機時間。');
  } else {
    console.warn('[AFK-slotinfo] 找不到 renderLoadSelect,選角畫面掛機資訊停用。');
  }
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-slotinfo.js]', e);
    }

    // ── [M3.3 整併區段：afk-loadslots.js] ─────────────────────────────────────
    try {
/**
 * afk-loadslots.js — 卡片式選角分頁擴充到 16 格（原版巴洛克一排四圓章直選）
 *
 * 上游新版「卡片式」選角(openLoadSelect/renderLoadSelect)寫死 2 頁×4=8 格(#load-page-1/2)，
 *   背景圖 public/assets/login/load.png 僅畫出「◀ (1) (2) ▶」雙圓章。
 * 本外掛保留原圖雕花質感，以 scripts/build-load-bar.mjs 合成之四圓章巴洛克雕花條
 *   「◀ (1) (2) (3) (4) ▶」覆蓋同座標區，並將 #load-page-1..4 設為一排四顆精準透明圓形熱區：
 *   - 桌機／橫向：四顆圓章與原圖外框、雙金線、1/2/3/4 字體完全一致，直接點選任一圓章即刻切頁並亮起原版暖金光暈。
 *   - 手機直式（<=600px 且 portrait）：核心會隱藏原版覆蓋圖層並採 2×2 卡片，本外掛自動隱藏橫飾圖並顯示 4 顆 44×44 橫排圓鈕。
 * 8 格以內(未套 16 格補丁)自動不啟用＝完全回上游原生。
 */
(function () {
    'use strict';
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('loadslots')) return;   // 🎚️ 外掛開關
    if (typeof renderLoadSelect !== 'function' || typeof loadSetPage !== 'function' || typeof SAVE_SLOT_MAX === 'undefined') {
        try { console.warn('[AFK-loadslots] 缺 renderLoadSelect/loadSetPage/SAVE_SLOT_MAX，分頁擴充停用。'); } catch (e) {}
        return;
    }
    if (SAVE_SLOT_MAX <= 8) return;   // 上游原生 2 頁就夠，不動

    var maxPage = Math.ceil(SAVE_SLOT_MAX / 4);
    // 由 scripts/build-load-bar.mjs 自動同步 mod/load-page-bar-4.png (224x37) 的 Base64 Data URI
    /* LOAD_BAR_DATA_URI_START */
    var BAR_DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAOAAAAAlCAYAAABbCOXmAAAZYElEQVR4nO1dS5MbVZYWDXalSirpSvW6VeVHpW2w08bg9ANI2tiQwdiQPNqTuGk6aaYbBHTEJEx0t4h5hCZmeqYVs9JmIrTUtjYVUctaeqUIL71kyV85E9+556ZSKqkeHlcBrlqcUDkl5Unl/b7zvulCoVBICoVCv1Ao0NMvzk/gGo7kSFj6wr3DRMAjOZKfjBweAjqOQ1opUo5DTuYFzd94Ly/77yWdI91WbyG/HgX+WylFWiu5ph8fO/soTz8BQThXa9JaZ4vuui6FQUBp2qB2u0WdTpu6nTZ12k1qN1NKk5jCwOfvPUnwOXItQV53u02dTuvQ6m63m9RqNqiRRBT4Vrf5juZ1e6qJ+HQTEIvpugPiYYGbzZTJ1u12qNtpUauZUNqIKE3CTJqNKJMkCsj3XHL+nwAMfG+r7jShNImoER9e3VbMNUQscWh154io1I+Op32Qp5OAWDTPdZl8SkJPWF4DgDY1GzElkU9R4FIUeCxx6FEsr/YYPgNpxAHFoc/WeK8gRDjVtLq7Rncc+RQG8MIDXYdV96jwOoQ+G4BIdNv04cl65p+EPB0EdIR0BQk5YT09WFDH4ZAKIQ+AAE8X+m4mAcTT5LlY3IH4rubjAEuUAdNlUOLcuwUhdHfE8qeNOKfbY918na4+9LpBLuj2odsfGEX+O/QzTwyD6klEU5B80fl5V7V/3gQ04YkprOAV4vueWTCQLwwYCJ12mi1oyAAYBh5kAAidEwBDMWhgmfFdeItgRzA6FIUBdTsdzq9Yd2B1u1t0u0e6s1eQEQYRhiAjYeBlIanH5HVJqUFR7WecJ/58CYgFsESzZAwCn60vwh8UWZh8rdRYdfF2g8U3pINcgKwu8ivIaYVJiWOu+X4aBxmovG3ACOLD+gOEAO0WAIreI91GNx/zjBhSmmMwAInV7Rvi2agGuWV+7aEHmPixcXkoCAirh3AGi2SPYXFgfc3iudRpt6jdSin0deb1dI58L5xaoDMrs3RqsUYr81VanqvwK/6N43gf3wl8Gy6Z86BA0YgCPj6uMIAKa0cqqgOP6+Z06yPd2+j22AgMdENfykUh3+iWSIfX2nVz668ZE+rn5QkPhoCI37FoCGdSm9jv0lrZ/C4fYmCBUDnzZAH43FHI4afjIPk3VbeBFR54vtVFRavLFdL1aaqVpmhm6jkq5wT/rpUc0vUZWl2u0/nTiyZXFMIjN2o3TRHHd/XItTqm4tdty3e26j6xXKeFI9076vZxDqs78KiVxowbX3JA3/N4za0xwOeAiXyuOoqbUQEGcc40CRibONfjV31/IgS0pWOEA7B6zSSgTiuhViNm64gy826tFOd3yoSKcRRw6GHIFlC7mVAU+PxeEkeUJDGXq7EwIB9Cl0CsqbXCpxerdGKhSrXpKV740vFnjUzlRI6VBRT4/POnFgywAgOIJPQFEN5QhZB1dzuUxCGTf5xudaR717r9nAEAUeCFQUZbuEnQsohC/je8H9obwIbmFMTnv71cJXwcxvAeMAlsMkZbCWMW59wvMj7zzDNW+s8888yTIqBtuCpqNELqdprUbTeo3Yio02pQr9emdqvBhNrJ4xUkx3OleY6blEQh32CUp1FUQVkburjPlCac8+HcaSPh0DOQMMqVkAVAWKmVaMY5NrT4Zec5mikeoysXXfr2y/v03T/+duj9inOMVuZLHB6hfG4Bgb5VqxGxpbeGB7o55/S36tYTdAdXPfqP7z6n//2fP1P6RUyL9ZkD043ffe+dm9T5r2/pb//2Nb104fSB6rZy6flT9M/ffJq9P8O6q6wbev2c7qbotrkgdDPh0fZgI58yRgxWQpl8Mj3hSTkicAPMAKPAKjAL7ALDwDIXefan2vr4HtASQ3Gz1aU0janbalCnabxdM4mM8I9JqddtDuVs2wluiC2w4MbhhsJKgcC2cYscQDnGG2IR7LQLpivw+UAKCjYMWp6doUrx+BAIKtPHSJWnqDYzRfUZh9Iv/p7i925RyTnG72dgLB7n71/gcMjPwiJYS3gDMzqV050LwfQ2uq9dPkuf3AspuObR/fdvU+ev39DXn314ILrxu6+/dI5e9lZJz1Xom8ZH9O9//j2VDki3vefPr2r673/5kuLoDZqeGq87zOk2kY8JFyGNRixYMBVYiw9gBZhJpC5gesN6YkiK94zTSM0wguAXWG6nCRMTLRV4ZZWN0f0IBLTVx6ZYvW4rpXYaUxqH/GNZQIo45B+AG7bWazEBOcYeuQF2BtGErYOmaySVrmxKJQ6zPMA2ZXHD4f14AZSZuuDy9wgQTi5UaLbsUDkHhGrpOANgvlqkBTVNi7US/ed3n9PLF1apWpri9y0R8D18H+dBiGVDMlwPFssTkACIoZTMdU53bYLucyfnaa5SpPpMkWYrRfo0fpv+9q9fUbl4bN9143frepnmq9M0Vy3SrVdf5N9/ULpxz8+dXKDff3yHCXj5/Gn2hlt1z/F5rQdupsa42yELrH0qGHAlZYkDEyrbCRtcK75viZvHmp1PxXFgdA2RWjNhHYzpKODQG7i2GAQZIU32vpM96xMjoC3zttktw8vhJoSmYep7WZPVTDL4AwJK+Lmx1qVet23CAEdl/TuUtPkGctjYZAtjez64YRhJgkXC3/gubqx9HyHG5lqHX/G+kkIMFsg02KVXpBXNV8qc6JeO/4IXFkCYrTgMgqV6meXy8yfpr999TnPVEpMC7zMJOUf5BX8fn/NyFhmLi9/H5XJYTL6WvelGiKZr5hru3rpKf/njxzQzffxAdBv95vWzj96md9+6cWC6Ty/W6B/u/x0FV16g1p8+ozlVYq+4W902Qgok99vc6PIrjptGvi9VVI8xBCwxiXnQwGOsIezkQYHANPt73Q5tbHSFXAMCAtOmFTKMdXAAXAAnwI18W2xPBPwkejP5JHqzf//OTXr31g269fJlvlhcaBL71O2YEBJWIZKGLOdYnptJiB/uDxOwJQTc3Fhjy8I/LI05We/hnJ2Uj29udFgePthgwY2Epem1U9pca3M8ns0pyrzg998/YMH76P/B2mGu08ww6iwvQB5SL09nlhhWFgs9IAAAOEPv3L5Gf/j4DlVLDh/H+/gcPm8tMrzFC4vVrESPiiDCMby2mw0u/Pjc09qb7qXZCr/+5oPb9PbNK+yBD0L38myFzq8u0b27r1MYvMReGB5qv3WfmK/ybz1zYoFJ/7uP3iZVdsbe83p1ms9nPaDRmfBYG0blQB5gwODhIWMjP9PaFQz1Ok3GFb5rcQbSQjYYYylt9Dq0ubnGOG2NEhB8yOE9zwFDxog5Aq6AMzZvDjzzGgqfPrh5neI7r9Nv3r2NHLWfRGFSKDpOUnScftFxqCjxLe8WaCQ8PAtpcvgnFxP60tgeEX9AQtwc3AD8YHjAzY0e/81WrJFw7A6PZUNNeMIYxOy26cFmj/VxTJ+EGQGNJfJpo9emH354RA82u/To0aZJ1OGhmw0xEDrLERYVKnCDPKQ6bSxx5nlmK3RiXjH5AMJ6ZZqP4332grnvqmmHTi1Us6Yxig7IefFbYU2Nd9677pMLqPQus0eYV+WBB95n3bduXKJvPv8V/eWPv6brl8/RHP/2/f3dIP2v7gR08ewJWlBl+urTiG5ev8hh+La6heDAGBMw9LkNhbUHBh5udhkTwAYwYqumnXaDMWTTFWALGEukjuALMZioGz32gByCou+JlllgyLcF69LislFfzOePM74A4+DQ6JYv8KvsFKnqTJNypvvKmU4Kb/le8pbv9d+8coHeuPw8ffzBLb7Ybrclw7RdWuvBUvRoba3LXgsJK7awoNJkCDnsns0wrwlDYX3YyrQa/BlTpTKxdIsXMjTTDTLDibYCbmSPdRirxYWcTpN1PXq4Qd8/2uTjsHqNKOQbAAIay6OzUGhRVajiHOeQpiShEHIe6wVW5qp0dnmO/vRVTOdOaQaFDcvwOXy+JCFRtXicFlXRTNHIDKlZLJP0G93unnQjFDu7Uqf77/6Sc6JauXigugHuTz68Td9+cY/7cPut+53bV+nKhVVarM1wv++fvrhHqytzTP5tdUvKAiJCN0JRNvRRwBhgLDzaZGwAIz0pqFj84N9IWYAtT1KcENEaCjbNBkdjG2sd/pwhXygD+yOhJ0d45jvgALgATjA3el3miuFMizlkWzNWfnnVo/C6R+ErHoWvev3wVS8pOI6TOI7TtyytSpKqxKLZogf2c2HOb2NjjRVawYVAGS4aRGALFPicvFpPyBfa60g5WMnkgsuhzFq3RZubXeq1E9MzRCW12WAS2rKyJTbOh5uFsAK68Lf1jCb/M9VPOyO4GyDeePEsffnbd2gWIJitTCRgJQ8GWGStsnzB5kF71Q0SvPfWNbp4doXzz0VVOlDdq1rRVW+V0j98SKf07L7qvnntAt295dOlcyfpyoXTdOfmy3zfvbMr7Bl3p1uzbq6Ei6djDESBhJopY8QSx7atTHGlwWQExoA1YA7fAf42xLFYzwfsmpqD8W7sTOCU2JkMsA8ugBPghp1l1cIdZTeAj3hANZC+cpyk4DzrJM6zTt95ziHnuEPO1Nbd0kpIaRWg+dpqtajX67KsyQWhCmktiHHNxkqxJ+waEmrpydgGqc/N9FC2rARZSGkTbFgys+Bxlhua5n4k1sncaDMJobNGLV5h4avF7UOxO2/4nAPWcwQcFw7h75oqZk1mhLpdMRDjdC/uoHt5rkpvXL9IF9wl9rzoAR6U7nz4e8Fdpq8/fZcW6xVaVNP7pvu98Drdf+8my8fvv0FffHKXfheHdO9uwDnwzr/b5FxWN/I9u/7AAiIsEBAka0nrwEZRtp8YcF0jzPYkckqDIqEln+R8Jo2SQmK7KdFfL8N7u9Xi89m9iuPItguB09vqAbcTNYaQiMWbzeaAjCKwPKm1KFKYGSLh0LnG6+OpBrQjkogTXG6Uou2RhEOxvg2DzcC1k/X/0MxF32m7YsSv37tJL50/zR7Qer9xBQGcR4s1hiBEgUWMAkm6c4PHegfd6HHduHyWzq7M07wq0WKtTO7S7IHoHi0AXbvk0gdvv0Kq5HDBZT91o9CD9gTudXLvTXphdYkLMMgBJ//u6ljdsaQybAhkOqonYSGipza3J/ysPcFG3zoRnk91GYsQW3ABVlMmXZrh2OIaGAfWR0n3GMR7fAJOIqX9Ydh1jqHcTQlT8eN4ckVIgxu2ttZhq+PmSDgk2V4veUaINOThFY3lsy0OUy2NQlOi9iUxtuGKlkmZWsWZWBI/szzLQFiaq2bgXLBeYKQkjvNoyXN4k28Scunal/GrYJe659U03bpxkW5cPkOXzq7Qi+dO0Gsvn+OwDATYT90499WLq3Tt4iqtLtXptK7T++F1Wl2eZSLst257j5H/wQui/bDAstvfHWW6bZ/Y1hgQSkJ4+5nsqtdjPJOSlAoFlzVpZTGm0liI12HsbmbhpT9Cup29ndqdSAg6Jgd8LBLmvaLnsZvGj0B1qSf5nC0P93CzspxwHAlzIiNuoeyQtnp4KDvrQ3nZ5D5yFNsgxXE0hbnJO9IUPrMyR+Hrl+l+9Et66fwpaUybUvxoI75anKL6dDHbh+ZKHoTwxD76wpI/r3uRdU8N6b796iXWmZd7d15jLwiLv5+6ce7Xr56n+J2A7t19jW6/cpFO6ZppfZT393fnG/EwPrj30Ps499yTYRBEVCgERVGQXY+tqmePIxnBEsgE7AGDFo/AZo9bYoZ42MQNDGulc95z18QaltHvFR2ONtS001fTTlKYcZxkxnH6FVuA2UH24hFNeJqaJHety+EDV0ClyAICmaHrbUgoPwKVUuvt7MSF9YwoNfvSm7EEtFb5rSsXqFYqDs0k2rEoAADN55miaUCDADieHwfD9/B9k7PasNg0bu2ObS0GwR3R/doE3WWMuxWNQLf9+yB0Qwd+s9Vd4eb7wfzu/Ciavfe7v+ce6zbjh7EJRQUPdjOx2blhQuMMU7mnsPH4WmKq7MBgKzXnMZXMLmOVw0yVC1vzRBol4jhSqm2kiHNWSVUrpKozfVWdSQpwg+IOH4/hE0XlPKJLrVZTQlNT7l2DdFuymXKCWy8MbhxuDO8N4wasNDqlQZuRUDaS2mFskBTERV7CwJvafjA4D4IMCNMO1YrWEhtvzNW0TlsarH5moVGi90d0n2bdzpHux9ZtDC2q47zTJQoYP6Z95cmjLrxBm0C2qpntRcOOATjhULXT5MY5sAhMApuejNLlK5hbSaR28e9dS18plRRU2UlU2emLWzQucpIrHbUKu2K+ygZ3kSPiJmLiYGOjw5YI1c1xsfpoMcaEmF72sKD8lD5vT8Hcnt0So1VuU6nihcFERaVkSLibrTEAAj5fkzDIAhElbuQGGCSw+9BsCZonQty8bp3T7RzpfizdyuiWLU8IOU1l0w6AmGZ6JNVLUxQaPNIwjyGEm8AcsAcM8r5ReRzikNd7PEINiR4ji0pRXSmaVYrmlOrPMQFnSomaKfVVuUSqOk1KFccTy8klodsQbaeLQvUJi4j4HTcDZWWb200Ma5WTjTrlBTc7kQpoxMPYqVRDXQaF2T9mQ5OAN4fOlJ7LvOG4zaHYiqOmj1G99BzVigMAQnBOAKHFoYrmeUCcHxuNbZneeuHxuotHusfqPs7Gv14qjug2nhWhJ+aFYWQx3G+H/nmX/hhceDKXmvd+OG5GzkwlPsJewqFwc2cSbUeux5C+ZgIqlbA7rFZJlcuGgNsS7AlYBq2zfkxGQKWGbthoXmmfJzLoRbrZRAQ/y1LGgWAdTYVO81O9YilF26FevIfeEi82BOHO9DEjJTleLA4ZH4ABFh6PukC4gjI4N30jk+zb6R6EPp54A/N0MT97JMNk3c4h1u1so1vJNiFDGOja6LV4F05D9Jod7eGg4qnkYU/ucIXdns9MxzQYe0OVzT14sT2JHnOslklf11RSqCuV1JXq11WVasoS8Mm53e0uDguKkCJPwMnVJJVVOzkplzk833Vl6saEn6huIR/k/CD3rElXijeeVMqyYo4ALQ+6vPU37RU3Gy0CuLo8feHTWieVvMJY55Y0fT3rDUITGm3V7R7pHmPk9ZDns8+ZaZkBjE6TZzkjGb5PZO1tOmIxZXfHOCNRnOaNt43MII96tifk1QbEGyeLipbmFS3VWfpLdZUU4AbhDhdNXEq1bdzvE71IuVCM+gwsUc675kPdXBhhrKvJMdj6uW62IRQ3FjklEm37iAK7nYTJmn84kx48GS3fSM6DABY9lsTeNvvhbXkbFHvgyFR6G+a1JZU1O6ER5AZ28/vl8k8Js4/lO9y6B3gwDXfzVLtWs8nGFOv5gAelG9k2I9754rrZUIZ9NIWtqo+mUFoJ1sZ5pT0SK/94xVGSudsIRv9OY0ILeya16p/UOQI+cXKN3NRRq2PFPmlL7+RhbSgqDXlYPbNLIsiSbiam72WN2a5UyyLZS2imcnzZQDogXn6RXCng2KY/A1HmWu2Oa55HhJcVj8z7FWX/YiM3VWHmCs0Dbu1EkN28ahfvSHdONxdZUt7k20jM8AZyPqwntqzZnfl53cCALcLkK+o2aspHZ3msDYWIo4ZgIob1iOQJpkf+Hv0cXhfJ1Qvk6nly9Vzf1XNJQc+rRM+rvp5TpGfHuM0nYikmWDy1s45xZMSN5vhf9hzafYYpgyTh0AhT8hs8dWP2IsZiyXmnNKw5JvoxoYO9X43Y/N8EPG9q5gRBVISvlrRxbuKGK7ISCtlj9v9T0Dkrb+ZU5THvEg6biaCEdTWSQ65bBB4URRZIAw/ZwjryXr4Oyw/fP+Q15VnP1Gymxfv2ERJxlJt8GVOj2I1zGMXp+ONPVPqu1klhVdeTVV3vr+o6ubo20bXqbY5Pdr+TlO+d6Ftuqja9wUQeFZDKYwR48UOfFwx7Bm3+AAEIErHoTVl4VPawoC1Jzm1vyWwu9rMqm9VrH1zrusYC24fJxhIa22eT2pDaWl5uk0R+FqbxALoA7/DqbvL/IYFtQqiY8hMSJOS0m7jh+bCWDRn+Bgm7bbPdCES2hkHvhnBjncRkjO4L8U5qcpc1uUu67y7ppODqhcTVC33jGhe3WIGt7ne7OHevF7/1HNuRcpJls485t1VSDjdRHGiYqmjK+74SevTwAXvFpjz+wpWHOWn7NGbe4eyLt8yFM2o4nwCwwmBQENJ2y5bs5BjKXXOhlgV4ZPc/uodbtxYcRPIcF+xQ//7RA7OLwe4ZhceMg+wxE7bXNyjo7M7bTcbzHsUdPMF7V5/Lf3ZVk3tK05kVJmHfXWYC6kTc4f4wPnch3riL2slLbuMRR2++J0/wsrkGFqrNHhClaz97tqV9sJB95IANtexj0N18Q3bMZI8acx2TrskO79rzuTJQwBuXj3Sbx4nIIDSqrPgbawav15bCjisjh8jzbB63Y5iZJ5vaJenGYdPdimHP3Xp89P1Jgie9nTfSP+/qpOC5OvFcvW7k5Lrnrq57rrs+ODYsbk4mfWa8uCMy5rx6VBSLhqjJokTwd+C563EUrDeSaL3TSte7neZ6Iw7Xfdecz9PafCb01qPAWw99bz30zPXweRxnXSln8MoyOP9uRW0RZ4vgmqD/sOqOAn89iYL1NAnXG1HA/8baBL7Hx7rtJq8h1hJr6nsuY2FUR6Zf8DKQPI7G4UvEHS/eNljfHQ9G8b46+pnk/wCOvZqv1qDpdwAAAABJRU5ErkJggg==';
    /* LOAD_BAR_DATA_URI_END */

    // ⚠ 精準對位原圖 public/assets/login/load.png (640×480) 中 x=211..434 (224px)、y=270..306 (37px)：
    //   容器：left=211/640=32.96875%、top=270/480=56.25%、width=224/640=35%、height=37/480=7.708333%
    //   四圓心：(65.5, 96.5, 127.5, 158.5) / 224 = 29.241%, 43.080%, 56.920%, 70.759%
    var css = ''
        // ── 桌機／橫向預設：原版巴洛克一排四圓章 ──
        + '#load-page-tabs{left:32.96875% !important;top:56.25% !important;width:35% !important;height:7.708333% !important;min-width:0 !important;padding:0 !important;display:block !important;}'
        + '#load-page-tabs #load-page-bar-art{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;pointer-events:none;user-select:none;z-index:0;display:block;}'
        + '#load-page-tabs button::after{content:none !important;}'
        + '#load-page-tabs button{position:absolute !important;top:50% !important;right:auto !important;bottom:auto !important;transform:translate(-50%, -50%) !important;height:78.4% !important;width:auto !important;aspect-ratio:1 !important;padding:0 !important;border:0 !important;border-radius:50% !important;background:transparent;color:transparent !important;text-shadow:none !important;z-index:1;transition:box-shadow .16s ease, filter .16s ease;}'
        + '#load-page-tabs #load-page-1{left:29.241% !important;}'
        + '#load-page-tabs #load-page-2{left:43.080% !important;}'
        + '#load-page-tabs #load-page-3{left:56.920% !important;}'
        + '#load-page-tabs #load-page-4{left:70.759% !important;}'
        + '#load-page-tabs button.active{background:radial-gradient(circle, rgba(255,241,178,.24) 0%, rgba(232,185,75,.14) 42%, rgba(255,220,105,.045) 68%, transparent 82%);}'
        // ── 手機直式版（<=600px 且 portrait）：隱藏雕花圖，維持 4 顆 44×44 橫排清晰按鈕 ──
        + '@media (max-width:600px) and (orientation:portrait){'
        + '#load-page-tabs{position:relative !important;left:auto !important;top:auto !important;width:max-content !important;height:40px !important;transform:none !important;margin:0 auto !important;display:flex !important;justify-content:center !important;align-items:center !important;gap:10px !important;flex-wrap:nowrap !important;}'
        + '#load-page-tabs #load-page-bar-art{display:none !important;}'
        + '#load-page-tabs button,#load-page-tabs #load-page-1,#load-page-tabs #load-page-2,#load-page-tabs #load-page-3,#load-page-tabs #load-page-4{position:relative !important;left:auto !important;right:auto !important;top:auto !important;bottom:auto !important;transform:none !important;width:38px !important;height:38px !important;display:inline-flex !important;align-items:center !important;justify-content:center !important;border-radius:50% !important;border:1px solid rgba(180,139,65,.62) !important;background:rgba(12,10,8,.82);color:#e6d4a4 !important;font:italic 400 16px "Times New Roman",Georgia,serif !important;text-shadow:0 1px 2px #000 !important;}'
        + '#load-page-tabs button.active{color:#f4e2b4 !important;background:radial-gradient(circle, rgba(255,241,178,.24) 0%, rgba(232,185,75,.14) 48%, rgba(12,10,8,.86) 82%) !important;}'
        + '}';

    var st = document.getElementById('afk-loadslots-css');
    if (!st) {
        st = document.createElement('style');
        st.id = 'afk-loadslots-css';
        (document.head || document.documentElement).appendChild(st);
    }
    st.textContent = css;

    // 每次重繪後確保四圓章底圖與 1~N 顆透明熱區按鈕同步就位
    function ensureTabs() {
        var tabs = document.getElementById('load-page-tabs'); if (!tabs) return;
        // 清理可能殘留的舊版箭頭節點
        var oldArrows = tabs.querySelectorAll('.afk-arrow-btn');
        for (var i = 0; i < oldArrows.length; i++) {
            if (oldArrows[i].parentNode === tabs) tabs.removeChild(oldArrows[i]);
        }

        if (BAR_DATA_URI) {
            var art = document.getElementById('load-page-bar-art');
            if (!art) {
                art = document.createElement('img');
                art.id = 'load-page-bar-art';
                art.alt = '';
                art.setAttribute('aria-hidden', 'true');
                art.draggable = false;
                art.src = BAR_DATA_URI;
                tabs.insertBefore(art, tabs.firstChild);
            } else if (art.getAttribute('src') !== BAR_DATA_URI) {
                art.setAttribute('src', BAR_DATA_URI);
            }
        }

        var cur = (typeof _loadPage !== 'undefined') ? Math.max(0, Math.min(maxPage - 1, _loadPage)) : 0;
        for (var pg = 1; pg <= maxPage; pg++) {
            var t = document.getElementById('load-page-' + pg);
            if (!t) {
                t = document.createElement('button');
                t.type = 'button'; t.id = 'load-page-' + pg;
                t.setAttribute('onclick', 'loadSetPage(' + pg + ')');
                t.setAttribute('aria-label', '存檔 ' + ((pg - 1) * 4 + 1) + ' 到 ' + (pg * 4));
                tabs.appendChild(t);
            }
            t.textContent = String(pg);
            t.classList.toggle('active', cur === (pg - 1));
        }
    }

    var _render = window.renderLoadSelect;
    window.renderLoadSelect = function () { _render.apply(this, arguments); try { ensureTabs(); } catch (e) {} };

    // 支援 1~N 頁（原本 _loadPage = page===2 ? 1 : 0 只認 2 頁）
    window.loadSetPage = function (page) {
        try {
            _loadPage = Math.max(0, Math.min(maxPage - 1, (page || 1) - 1));
            var start = _loadPage * 4 + 1, sel = null;
            for (var n = start; n <= start + 3; n++) { if (typeof slotSummary === 'function' && slotSummary(n)) { sel = n; break; } }
            _loadSelectedSlot = sel || start;
        } catch (e) {}
        renderLoadSelect();
    };

    // 遊戲中的「回選角」把頁碼算成 currentSlot > 4 ? 1 : 0（核心只有 2 頁）→ 第 9 格以後回來會停在第 2 頁。
    if (typeof window.returnToCharacterSelect === 'function') {
        var _ret = window.returnToCharacterSelect;
        window.returnToCharacterSelect = function () {
            var r = _ret.apply(this, arguments);
            try {
                var panel = document.getElementById('load-select-panel');
                if (panel && !panel.classList.contains('hidden')) {
                    _loadPage = Math.max(0, Math.min(maxPage - 1, Math.floor((currentSlot - 1) / 4)));
                    _loadSelectedSlot = currentSlot;
                    renderLoadSelect();
                }
            } catch (e) {}
            return r;
        };
    }

    // 初始化時若選角畫面已經開啟，立即同步一次
    try { ensureTabs(); } catch (e) {}
    try { console.log('[AFK-loadslots] hooks OK — 原版巴洛克一排 ' + maxPage + ' 圓章直選（' + SAVE_SLOT_MAX + ' 格）。'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-loadslots.js]', e);
    }

    // ── [M3.3 整併區段：afk-dex.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-dex.js — 怪物 / 掉落查詢(圖鑑)
 *
 * 首頁(#main-menu)加一顆「📖 怪物 / 掉落查詢」按鈕,開搜尋面板。
 *   - 單一搜尋框:可同時搜 怪物名 / 地圖名 / 掉落物名;有輸入才顯示結果(空的不渲染,不卡)。
 *   - 每筆結果是「怪物卡」:數值 + 出沒地圖 + 掉落清單(物品名 + 機率%)。
 *   - 「掉落率模式」下拉(一般/席琳的世界 ×3/瘋狂的席琳世界 ×5):重算怪卡掉落率顯示(席琳上限 100%)。
 *   - 純讀取遊戲全域資料(DB.mobs / DB.maps / MOB_DROPS / DB.items),不改遊戲;桌機手機共用。
 *
 * 掛接:在 index.html 的 </body> 前加一行 <script src="afk-dex.js"></script>
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('dex')) return;   // 🎚️ 外掛開關:關掉就透明放行原版行為

  var MAX_RESULTS = 60;
  var DROP_LIST_CAP = 12;   // 物品詳情「誰會掉這件」最多列幾隻怪(再多就洗版,完整清單走「查掉落」鈕)
  var INDEX = [];   // [{ id, mob, maps:[名稱], drops:[[id,名稱,pct]], hay:可搜尋字串(小寫) }]
  // 搜尋打字防抖:每次按鍵只重設計時器,停手這麼久才真的過濾+重渲染(降低逐字輸入的 INP)。
  var SEARCH_DEBOUNCE_MS = 150;
  var _searchTimer = null;
  function debouncedSearch() { if (_searchTimer) clearTimeout(_searchTimer); _searchTimer = setTimeout(function () { _searchTimer = null; doSearch(); }, SEARCH_DEBOUNCE_MS); }
  var DROPPED_SET = {};   // itemId -> true:被任一隻怪掉落過(由 buildIndexes 統一收集;用於判斷物品「有沒有怪掉的固定來源」)

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }
  ready(init);

  // 獨立頁:網址帶 ?view=dex 時,把掉落查詢鋪滿整頁(藏掉遊戲畫面),像一個獨立網頁。
  var VIEW = 'dex';
  function isStandalone() {
    try { return new URLSearchParams(location.search).get('view') === VIEW; } catch (e) { return false; }
  }
  function standaloneUrl() {
    return location.href.split('?')[0].split('#')[0] + '?view=' + VIEW;
  }
  // 🔗 通用跨頁:是否在「獨立頁」(任一 ?view=,不限本外掛)→ 決定連結走「網址」還是「模態」
  function inStandaloneView() { try { return !!new URLSearchParams(location.search).get('view'); } catch (e) { return false; } }

  // 🔇 獨立頁(?view=wiki / ?view=dex)不播背景音樂:小百科 / 掉落查詢是當「靜態查詢工具頁」開,
  //   不該有遊戲 BGM。作法:遊戲 BGM 引擎(js/17-audio.js)是在 DOMContentLoaded 才自我初始化的,
  //   而本外掛同步執行、早於 DOMContentLoaded,故在它啟動「之前」把 _bgmInit / _bgmSwitch 換成 no-op
  //   → 音樂從不啟動。刻意不呼叫 setBgmOn(false)(那會寫存檔 fb5_bgm、關掉玩家在遊戲內的 BGM 偏好);
  //   防呆:萬一載入順序意外、引擎已先跑,補呼叫 _bgmStopAll 收掉。本外掛在任一 ?view= 皆載入,
  //   inStandaloneView() 對 wiki / dex 都為真,故一處即同時涵蓋兩個獨立頁。
  (function () {
    if (!inStandaloneView()) return;
    try {
      if (typeof window._bgmInit === 'function') window._bgmInit = function () {};
      if (typeof window._bgmSwitch === 'function') window._bgmSwitch = function () {};
      if (typeof window._bgmStopAll === 'function') { try { window._bgmStopAll(); } catch (e) {} }
    } catch (e) {}
  })();
  // 🔗 通用「前往掉落查詢」(供小百科等任何跨頁連結重用):模態連模態、網址連網址。
  //    opts.q = 預設搜尋字。獨立頁 → 導去 ?view=dex&q=(dex 初始化讀 q 自動搜);模態(遊戲內) → 開 dex 模態並搜尋。
  function gotoDex(opts) {
    opts = opts || {};
    if (inStandaloneView()) {   // 網址連網址
      location.href = location.href.split('?')[0].split('#')[0] + '?view=' + VIEW + (opts.q ? '&q=' + encodeURIComponent(opts.q) : '');
      return;
    }
    var sib = !!(window.AFK_WIKI_API && AFK_WIKI_API.isOpen && AFK_WIKI_API.isOpen());   // 來源(小百科)模態是否開著
    if (sib && AFK_WIKI_API.close) AFK_WIKI_API.close();   // 模態連模態:先關來源模態(否則 dex 同 z-index 被它蓋住),它會交出歷史層
    if (_isPop()) userCloseTop();   // 在 dex 詳情彈窗內先關它(退一層歷史)
    openModal(sib);   // 從小百科切過來→接手它那層歷史(不另壓),返回鍵才不殘留
    var i = document.getElementById('m-dex-input'); if (i) i.value = opts.q || '';
    doSearch();
    var r = document.getElementById('m-dex-results'); if (r) r.scrollTop = 0;
  }
  // 跨頁切換用:關掉掉落查詢模態(含物品彈窗)並交出一層歷史(不 history.back,避免誤觸小百科 popstate),供對方接手顯示
  function closeForNav() {
    if (_isPop()) closeItemPop();               // 詳情彈窗自己那層照常退掉
    var h = _hModal; _hModal = null;
    _hideModal();
    if (h && window.AFK_NAV) AFK_NAV.handoff(h);   // 模態那層寄放給對方 claim,整段跨頁切換只佔一格歷史
  }
  // 獨立頁:把目前搜尋字寫進網址(replaceState,不灌爆上一頁/下一頁),方便複製連結分享給別人
  function syncUrl() {
    if (!isStandalone()) return;
    try {
      var inp = document.getElementById('m-dex-input');
      var q = inp ? inp.value.trim() : '';
      history.replaceState(null, '', location.pathname + '?view=' + VIEW + (q ? '&q=' + encodeURIComponent(q) : ''));
    } catch (e) {}
  }

  function init() {
    if (typeof DB === 'undefined' || !DB || !DB.mobs || !DB.maps || !DB.items || typeof MOB_DROPS === 'undefined') {
      console.warn('[AFK-dex] 缺少遊戲資料(DB.mobs/maps/items/MOB_DROPS),查詢功能停用。');
      return;
    }
    injectCSS();
    buildIndexes();
    buildItemIndex();
    if (isStandalone()) { buildModal(); enterStandalone(); console.log('[AFK-dex] hooks OK — 掉落查詢獨立頁(' + INDEX.length + ' 隻怪)。'); return; }
    var menu = document.getElementById('main-menu');
    if (!menu) { console.warn('[AFK-dex] 找不到 #main-menu,查詢功能停用。'); return; }
    injectButton(menu);
    buildModal();
    injectAutoNav('m-afk-nav-dex', '📖 掉落查詢', openModal);   // 自動化設定面板:遊戲中也能開
    console.log('[AFK-dex] hooks OK — 怪物/掉落查詢已啟用(' + INDEX.length + ' 隻怪)。');
  }

  // 獨立頁:藏掉創角/遊戲畫面、改標題、隱藏關閉鈕,把面板常駐展開,並加頁首導覽。
  function enterStandalone() {
    var cs = document.getElementById('creation-screen'); if (cs) cs.style.display = 'none';
    var gs = document.getElementById('game-screen'); if (gs) gs.style.display = 'none';
    document.title = '怪物 / 掉落查詢 — 放置天堂';
    var m = document.getElementById('m-dex-modal');
    if (m) {
      m.setAttribute('data-standalone', '1');
      var x = document.getElementById('m-dex-close'); if (x) x.style.display = 'none';
    }
    buildStandaloneNav('dex');
    openModal();
    // 網址帶 ?q= 時自動帶入搜尋(分享連結用)
    try { var q0 = new URLSearchParams(location.search).get('q'); if (q0) { var inp = document.getElementById('m-dex-input'); if (inp) { inp.value = q0; doSearch(); } } } catch (e) {}
  }

  // 獨立頁頁首:首頁 / 小百科 / 掉落查詢 互切(與 afk-wiki 共用同一條,只在 active 標亮)。
  function buildStandaloneNav(active) {
    if (document.getElementById('m-standalone-nav')) return;
    var base = location.href.split('?')[0].split('#')[0];
    var nav = document.createElement('div');
    nav.id = 'm-standalone-nav';
    nav.innerHTML =
      '<a href="' + base + '">🏠 首頁</a>' +
      '<a href="' + base + '?view=wiki"' + (active === 'wiki' ? ' class="on"' : '') + '>📚 小百科</a>' +
      '<a href="' + base + '?view=dex"' + (active === 'dex' ? ' class="on"' : '') + '>📖 掉落查詢</a>';
    document.body.appendChild(nav);
  }

  // ----- 名稱查詢 ---------------------------------------------------------
  // CASTLE_EXTRA 類地圖(如風木地監)只有 getCastleAreas() 動態才有中文名、靜態表查不到,在這補上
  // 地圖 id → 中文名：統一委派 afk-extradata 的共用解析(唯一一份,涵蓋隱藏區/攀登/遺忘之島/攻城/村莊…)
  // 出沒地圖帶「領域」前綴(地圖改版後新人找圖用):「領域·地圖名」;委派共用解析,讀不到 helper 才退回純名
  // [name] 給村莊用:要冠領域的是 DB.towns 的名字(與 mapName 偶有出入),省略就用 mapName 自己解析
  function mapNameOf(id, name) { try { return (window.AFK_EXTRA && AFK_EXTRA.mapNameWithRegion) ? AFK_EXTRA.mapNameWithRegion(id, name) : ((window.AFK_EXTRA && AFK_EXTRA.mapName) ? AFK_EXTRA.mapName(id) : (name || id)); } catch (e) { return name || id; } }
  // 隱藏地圖(hidden_*)→ 進入方式說明:這些圖不在地圖選單,要在母樓層手動施放傳送術/用瞬間移動卷軸進入。key 用 mapNameOf(與 h.maps 同一套解析,確保對得上)。lazy 建一次。
  var _hiddenEntry = null;
  function hiddenEntryOf(mapName) {
    if (_hiddenEntry === null) {
      _hiddenEntry = {};
      try {
        if (typeof HIDDEN_AREA_NAMES !== 'undefined' && typeof HIDDEN_AREA_PARENT !== 'undefined') {
          var h2p = {}; for (var z in HIDDEN_AREA_PARENT) h2p[HIDDEN_AREA_PARENT[z]] = z;   // hidden_id → 母樓層 zone id
          for (var hid in HIDDEN_AREA_NAMES) { var pz = h2p[hid]; _hiddenEntry[mapNameOf(hid)] = pz ? ('隱藏區域：在「' + mapNameOf(pz) + '」手動施放傳送術／用瞬間移動卷軸進入') : '隱藏區域'; }
        }
      } catch (e) {}
    }
    return _hiddenEntry[mapName] || '';
  }
  // CASTLE_EXTRA 地圖(風木地監):攻城獲勝後才臨時開放的城堡狩獵區,不在地圖選單→出沒地圖後補上進入說明(同 hiddenEntryOf 模式)。key 用 mapNameOf,與 h.maps 同一套解析。lazy 建一次。
  var _castleCity = { windwood_dungeon: '風木城' };   // 城堡狩獵區→要攻下哪座城(作者新增別的城堡狩獵區時補這裡;小百科 afk-wiki 亦有一份)
  var _castleEntry = null;
  function castleEntryOf(mapName) {
    if (_castleEntry === null) {
      _castleEntry = {};
      try {
        if (typeof CASTLE_EXTRA !== 'undefined') CASTLE_EXTRA.forEach(function (v) { _castleEntry[mapNameOf(v)] = '攻下' + (_castleCity[v] || '對應城池') + '後才開放（持有該城期間一直開著）'; });
      } catch (e) {}
    }
    return _castleEntry[mapName] || '';
  }
  function itemNameOf(id) { return (DB.items[id] && DB.items[id].n) ? DB.items[id].n : id; }
  // 職業限定掉落附註:試煉/兌換道具(TRIAL_ITEM_CLASS)僅該職業擊殺才掉,標「🔒僅X」讓所有職業都看得到是誰限定;非限定道具(書板/鎖鏈劍/印記等全職可掉)不在表內→回 null 不附註。
  var _CLS_CN = { knight: '騎士', mage: '法師', elf: '妖精', dark: '黑暗妖精', illusion: '幻術士', dragon: '龍騎士', warrior: '戰士', royal: '王族' };
  function trialClassOf(id) {
    try {
      if (typeof TRIAL_ITEM_CLASS !== 'undefined' && TRIAL_ITEM_CLASS[id]) {
        var c = TRIAL_ITEM_CLASS[id]; return (Array.isArray(c) ? c : [c]).map(function (x) { return _CLS_CN[x] || x; });
      }
    } catch (e) {}
    return null;
  }
  function trialClassNote(id) { var a = trialClassOf(id); return a ? ('🔒僅' + a.join('／')) : null; }

  // ----- 預先建索引(只跑一次) ---------------------------------------------
  function buildIndexes() {
    DROPPED_SET = {};
    var mobToMaps = {};
    for (var mid in DB.maps) (DB.maps[mid] || []).forEach(function (mob) { (mobToMaps[mob] = mobToMaps[mob] || []).push(mid); });
    // 🦊 變身鏈頭目(玉藻→九尾→殺生石):後續階不在任何出怪池,直接查會變成「沒有出沒地圖」;
    //    掉落實際上要打倒最終階才拿得到 → 出沒地圖沿用鏈根(玩家去那張圖就會遇到),掉落則整條鏈併進鏈根。
    var chainDropsOf = {};   // 鏈根 id → 後續各階 id[]
    for (var rid in DB.mobs) {
      if (!DB.mobs[rid].transformTo || !mobToMaps[rid]) continue;   // 只從「在出怪池裡」的鏈根往下走
      var seen = {}, t = DB.mobs[rid].transformTo, chain = [];
      seen[rid] = 1;
      while (t && DB.mobs[t] && !seen[t]) {
        seen[t] = 1; chain.push(t);
        if (!mobToMaps[t]) mobToMaps[t] = mobToMaps[rid].slice();   // 後續階沿用鏈根的出沒地圖
        t = DB.mobs[t].transformTo;
      }
      chainDropsOf[rid] = chain;
    }
    for (var id in DB.mobs) {
      var mob = DB.mobs[id];
      // 去重:原作者的地圖怪物清單可能把同一隻怪列兩次(如 windwood 重複列杜賓狗),否則出沒地圖會出現兩個同名
      // ⚠ 不可寫 .map(mapNameOf):Array.map 會把 index 當第二個參數餵進去(＝村莊名覆寫)，地圖名會變成數字
      var maps = (mobToMaps[id] || []).map(function (mid) { return mapNameOf(mid); }).filter(function (n, i, a) { return a.indexOf(n) === i; });
      // 合併「全部掉落表」——必須與原作 _auditMobDrops 讀的「同一組」表,否則他統計查得到、我們查不到(戰士印記那批踩過)。
      // 目前 6 張:MOB_DROPS、黑暗武器(DARK_WEAPON_DROPS)、三階黑精靈水晶(DARK_CRYSTAL_DROPS)、龍騎士(DRAGON_DROPS)、戰士印記(WARRIOR_DROPS)、記憶水晶(MEM_DROPS·幻術士法術書)。
      // 都用「怪物名」當 key、格式 [[id,%]]。任何表裡的職業限定試煉道具(TRIAL_ITEM_CLASS)一律附註「🔒僅X」;非限定道具(書板/鎖鏈劍/戰士印記/記憶水晶等全職可掉)→trialClassNote 回 null、不附註。
      function _tagged(list) { return (list || []).map(function (e) { return [e[0], e[1], trialClassNote(e[0])]; }); }
      function _allTables(nm) {
        return [].concat(
          _tagged((typeof MOB_DROPS !== 'undefined') ? MOB_DROPS[nm] : null),
          _tagged((typeof DARK_WEAPON_DROPS !== 'undefined') ? DARK_WEAPON_DROPS[nm] : null),
          _tagged((typeof DARK_CRYSTAL_DROPS !== 'undefined') ? DARK_CRYSTAL_DROPS[nm] : null),
          _tagged((typeof DRAGON_DROPS !== 'undefined') ? DRAGON_DROPS[nm] : null),
          _tagged((typeof WARRIOR_DROPS !== 'undefined') ? WARRIOR_DROPS[nm] : null),
          _tagged((typeof MEM_DROPS !== 'undefined') ? MEM_DROPS[nm] : null)
        );
      }
      var raw = _allTables(mob.n);
      (chainDropsOf[id] || []).forEach(function (cid) {   // 變身鏈:後續階的掉落併進鏈根
        _allTables(DB.mobs[cid].n).forEach(function (e) {
          if (!raw.some(function (x) { return x[0] === e[0]; })) raw.push(e);
        });
      });
      var drops = raw
        .map(function (e) { return [e[0], itemNameOf(e[0]), e[1], e[2]]; })   // [id, 名稱, 機率%, 附註]
        .filter(function (d) { return DB.items[d[0]]; });
      drops.forEach(function (d) { DROPPED_SET[d[0]] = true; });   // 記錄「這個物品有怪會掉」
      drops.sort(function (a, b) { return b[2] - a[2]; });   // 機率高→低
      var hay = (mob.n + ' ' + maps.join(' ') + ' ' + drops.map(function (d) { return d[1]; }).join(' ')).toLowerCase();
      INDEX.push({ id: id, mob: mob, maps: maps, drops: drops, hay: hay });
    }
    // 怪物等級低→高排序(同級以名稱排,讓結果順序穩定);所有搜尋結果都依此順序顯示
    INDEX.sort(function (a, b) { return (a.mob.lv || 0) - (b.mob.lv || 0) || String(a.mob.n).localeCompare(String(b.mob.n)); });
  }

  // 物品名稱索引:讓搜尋能直接點出物品看詳情——
  //   ① 所有裝備(武器/防具/飾品):含製作/兌換/任務取得、沒有怪會掉的(如 50 級試煉獎勵、傳說裝備)
  //   ② 商店有賣的非裝備(魔法書/藥水/卷軸/布料/精靈・黑暗水晶…):這些既不一定被怪掉、又不是裝備,
  //      不收的話「只有商店賣」的東西完全搜不到(使用者回報的就是這個);收進來才查得到、點開看「商店販售」。
  var ITEM_INDEX = [];
  function buildItemIndex() {
    ITEM_INDEX = [];
    var shopSet = {};
    if (typeof SHOP_LISTS !== 'undefined' && SHOP_LISTS) {
      for (var k in SHOP_LISTS) (SHOP_LISTS[k] || []).forEach(function (sid) { shopSet[sid] = true; });
    }
    if (_craftIndex === null) buildCraftIndex();   // ⑥ 需要「可製作」當收錄條件之一(下方)
    for (var id in DB.items) {
      var d = DB.items[id];
      if (!d || !d.n) continue;
      var isEquip = (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc');
      // ③ 有手動「取得方式」(itemAcquire)的:如龍騎士書板(skillbk、非商店、無怪掉)→ 兌換取得,收進來才搜得到
      var hasAcq = !!(window.AFK_EXTRA && AFK_EXTRA.itemAcquire && AFK_EXTRA.itemAcquire[id]);
      // ④ 會在潘朵拉黑市上架的(gachaWeight>0=上架權重):雖無固定來源,但確實買得到 → 也收進來,搜得到名字、詳情卡自動標「目前沒有固定取得途徑」
      //    (避免「明明拿得到卻完全查無」的死角;真正純內部用、gachaWeight=0 又無任何來源的維持排除、不灌爆搜尋)
      var inGacha = (d.gachaWeight > 0);
      // ⑤ 被任一隻怪掉落的(DROPPED_SET,buildIndexes 已先建好):非裝備但有怪掉的法術書/材料(如記憶水晶=幻術士法術書·gachaWeight=0 那批)
      //    才搜得到名字、詳情卡會列出哪些怪會掉。掉落查詢本就是查「掉落」,有怪掉的東西理應能直接搜名字。
      var isDropped = !!DROPPED_SET[id];
      // ⑥ 可製作的成品/中間材料(如「黑色米索莉金屬板」=炎魔鐵匠製作、無怪掉、非商店、gachaWeight=0)→ 收進來才搜得到名字,
      //    詳情卡已有 🔨 製作 區塊(craftInfoHTML)會列出在哪個 NPC、用什麼材料。沒這條這類材料整個查無(使用者常被問怎麼拿)。
      var isCraftable = !!(_craftIndex && _craftIndex[id]);
      if (!isEquip && !shopSet[id] && !hasAcq && !inGacha && !isDropped && !isCraftable) continue;
      ITEM_INDEX.push({ id: id, n: d.n, hay: String(d.n).toLowerCase() });
    }
    ITEM_INDEX.sort(function (a, b) { return a.n.length - b.n.length || a.n.localeCompare(b.n); });   // 名稱短的(較接近完整匹配)排前面
  }
  var ITEM_MATCH_MAX = 24;
  function itemMatchesHTML(q) {
    var ms = [];
    for (var i = 0; i < ITEM_INDEX.length && ms.length <= ITEM_MATCH_MAX; i++) if (ITEM_INDEX[i].hay.indexOf(q) >= 0) ms.push(ITEM_INDEX[i]);
    if (!ms.length) return '';
    var more = ms.length > ITEM_MATCH_MAX; if (more) ms = ms.slice(0, ITEM_MATCH_MAX);
    var names = ms.map(function (it) { return '<span class="m-dex-iname" data-id="' + esc(it.id) + '" title="看數值">' + hl(it.n, q) + '</span>'; }).join('、');
    return '<div class="m-dex-card"><div class="m-dex-imatch-h">🔎 符合的物品（點名稱看詳情）</div><div class="m-dex-imatch">' + names + (more ? '　…還有更多，請輸入更精確的名稱' : '') + '</div></div>';
  }

  // ----- 跨外掛統一搜尋 ---------------------------------------------------
  // 供小百科呼叫:回傳命中的怪物/物品名稱摘要(不渲染、不動面板;索引在 init 就建好,隨時可查)
  function searchSummary(q, max) {
    q = String(q || '').trim().toLowerCase();
    if (!q || !INDEX.length) return null;
    max = max || 16;
    var qs = [q];
    if (q.indexOf(' ') >= 0) qs = qs.concat(q.split(/\s+/).filter(Boolean));   // 多詞時整串優先、再各詞補位(本索引是單字串比對)
    var mobs = [], items = [], seen = {};
    qs.forEach(function (w) {
      for (var i = 0; i < INDEX.length && mobs.length < max; i++) {
        var e = INDEX[i];
        if (e.hay.indexOf(w) >= 0 && !seen['m' + e.mob.n]) { seen['m' + e.mob.n] = 1; mobs.push({ n: e.mob.n, lv: e.mob.lv || 0 }); }
      }
      for (var j = 0; j < ITEM_INDEX.length && items.length < max; j++) {
        var it = ITEM_INDEX[j];
        if (it.hay.indexOf(w) >= 0 && !seen['i' + it.n]) { seen['i' + it.n] = 1; items.push(it.n); }
      }
    });
    return { mobs: mobs, items: items };
  }
  // 📚 小百科的命中摘要卡(點任一項→AFK_WIKI_API.goto({q}) 開小百科統一搜尋;gotoWiki 會自動關本模態/獨立頁走網址)
  function wikiHitsHTML(qRaw) {
    try {
      if (!window.AFK_WIKI_API || !AFK_WIKI_API.searchHits) return '';
      var ws = AFK_WIKI_API.searchHits(qRaw, 8);
      if (!ws || !ws.length) return '';
      var rows = ws.map(function (w) {
        return '<div class="m-dex-wikihit" data-q="' + esc(qRaw) + '">【' + esc(w.label) + '】' + hl(w.title, qRaw.toLowerCase()) + '</div>';
      }).join('');
      return '<div class="m-dex-card"><div class="m-dex-imatch-h">📚 小百科相關內容（點任一項前往搜尋）</div>' + rows + '</div>';
    } catch (e) { return ''; }
  }

  // ----- 搜尋 + 渲染 ------------------------------------------------------
  function doSearch() {
    if (_searchTimer) { clearTimeout(_searchTimer); _searchTimer = null; }   // 直接呼叫(清除鈕/書籤/URL)蓋過待觸發的防抖
    var input = document.getElementById('m-dex-input');
    var results = document.getElementById('m-dex-results');
    if (!input || !results) return;
    syncUrl();   // 同步搜尋字到網址(獨立頁才會動)
    var modeEl = document.getElementById('m-dex-mode');
    var mult = modeEl ? parseFloat(modeEl.value) : 1;
    var clearBtn = document.getElementById('m-dex-clear');
    if (clearBtn) clearBtn.classList.toggle('show', !!input.value);   // 有字才顯示清除鈕
    var q = (input.value || '').trim().toLowerCase();
    if (!q) { results.innerHTML = '<div class="m-dex-hint">輸入 怪物名 / 地圖 / 掉落物 開始搜尋；搜物品名可直接點看詳情</div>'; return; }
    // 全域特殊掉落規則:每條只要「內文含查詢字」或「關鍵字雙向命中」就展開+金框+標色,可同時多條(如搜「祝福」會中 賦予祝福卷軸 與 施法卷軸)
    var special = false, firstHit = null;
    Array.prototype.forEach.call(document.querySelectorAll('.m-dex-sp-item'), function (it) {
      it.classList.remove('m-dex-sp-hit'); clearMarksIn(it);
      var b = SPECIAL_BY_ID[it.getAttribute('data-spid')];
      var textMatch = it.textContent.toLowerCase().indexOf(q) >= 0;
      var keyMatch = b && b.keys.some(function (k) { k = k.toLowerCase(); return k.indexOf(q) >= 0 || q.indexOf(k) >= 0; });
      if (textMatch || keyMatch) { special = true; if (!firstHit) firstHit = it; it.open = true; it.classList.add('m-dex-sp-hit'); markIn(it, q); }
    });
    if (special) { var sp = document.getElementById('m-dex-special'); if (sp) sp.open = true; if (firstHit) try { firstHit.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
    var itemHTML = itemMatchesHTML(q);   // 先列出名稱符合的裝備(可點看數值;含沒被怪掉的)
    var wikiHTML = wikiHitsHTML(input.value.trim());   // 📚 小百科命中一併附在結果尾端(統一搜尋)
    var hits = [];
    for (var i = 0; i < INDEX.length && hits.length <= MAX_RESULTS; i++) if (INDEX[i].hay.indexOf(q) >= 0) hits.push(INDEX[i]);
    if (!hits.length) {
      if (itemHTML) { results.innerHTML = itemHTML + (special ? '<div class="m-dex-hint">另見下方<b>「全域特殊掉落規則」</b>。</div>' : '<div class="m-dex-hint">（上面這些物品沒有固定掉落的怪，多為商店／製作／兌換／任務取得）</div>') + wikiHTML; return; }
      results.innerHTML = (special
        ? '<div class="m-dex-hint">「' + esc(input.value.trim()) + '」沒有固定掉落的怪物，請見下方<b>「全域特殊掉落規則」</b>。</div>'
        : '<div class="m-dex-hint">找不到符合的怪物或裝備</div>') + wikiHTML;
      return;
    }
    var truncated = hits.length > MAX_RESULTS;
    if (truncated) hits = hits.slice(0, MAX_RESULTS);
    var html = itemHTML + hits.map(function (h) { return cardHTML(h, mult, q); }).join('');
    if (truncated) html += '<div class="m-dex-hint">符合的太多,只顯示前 ' + MAX_RESULTS + ' 筆,請輸入更精確的關鍵字。</div>';
    results.innerHTML = html + wikiHTML;
  }

  var ELE = { fire: '🔥 火', water: '💧 水', earth: '🪨 地', wind: '🌪 風', none: '無' };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // 把符合搜尋字串的部分用 <mark> 標色(不分大小寫;在已跳脫的字串上比對,Chinese 無大小寫問題)
  function hl(text, q) {
    var s = esc(text);
    if (!q) return s;
    var eq = esc(q); if (!eq) return s;
    var low = s.toLowerCase(), elow = eq.toLowerCase(), out = '', i = 0, idx;
    while ((idx = low.indexOf(elow, i)) >= 0) {
      out += s.slice(i, idx) + '<mark class="m-dex-hl">' + s.slice(idx, idx + eq.length) + '</mark>';
      i = idx + eq.length;
    }
    return out + s.slice(i);
  }
  // DOM 版高亮(給已渲染好的靜態區塊用,如特殊掉落規則):只動文字節點、不破壞既有 <b> 標籤
  function clearMarksIn(el) {
    if (!el) return;
    var ms = el.querySelectorAll('mark.m-dex-hl');
    for (var i = 0; i < ms.length; i++) { var m = ms[i]; m.parentNode.replaceChild(document.createTextNode(m.textContent), m); }
    el.normalize();
  }
  function markIn(el, q) {
    clearMarksIn(el);
    if (!el || !q) return;
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(function (node) {
      var txt = node.nodeValue, low = txt.toLowerCase(), idx = low.indexOf(q);
      if (idx < 0) return;
      var frag = document.createDocumentFragment(), pos = 0;
      while (idx >= 0) {
        if (idx > pos) frag.appendChild(document.createTextNode(txt.slice(pos, idx)));
        var mk = document.createElement('mark'); mk.className = 'm-dex-hl'; mk.textContent = txt.slice(idx, idx + q.length);
        frag.appendChild(mk);
        pos = idx + q.length; idx = low.indexOf(q, pos);
      }
      if (pos < txt.length) frag.appendChild(document.createTextNode(txt.slice(pos)));
      node.parentNode.replaceChild(frag, node);
    });
  }
  function fmt(n) { try { return (n == null ? '-' : Number(n).toLocaleString()); } catch (e) { return '' + n; } }
  function fmtPct(p) { return p < 0.01 ? (p < 0.001 ? p.toFixed(4) : p.toFixed(3)) : (p < 1 ? p.toFixed(2) : (Number.isInteger(p) ? '' + p : p.toFixed(1))); }
  function st(k, v) { return '<span class="m-dex-stat"><b>' + k + '</b> ' + esc(v) + '</span>'; }
  function sgn(v) { return (v > 0 ? '+' : '') + v; }   // 帶正負號:正數加「+」、負數本身就有「-」(避免「+-10」)

  // ----- 製作資訊:讀遊戲 CRAFT_RECIPES(物品→在哪個 NPC、要什麼材料);作者加新配方自動出現 ------
  var _craftIndex = null;   // itemId -> [{npcId, req, yield}]
  var _npcInfo = null;      // npcId -> {name, town}
  function buildCraftIndex() {
    _craftIndex = {};
    if (typeof CRAFT_RECIPES === 'undefined' || !CRAFT_RECIPES) return;
    for (var npcId in CRAFT_RECIPES) {
      (CRAFT_RECIPES[npcId] || []).forEach(function (r) {
        if (!r || !r.result) return;
        (_craftIndex[r.result] = _craftIndex[r.result] || []).push({ npcId: npcId, req: r.req || [], yield: r.yield || 1 });
      });
    }
    // 👑 惡魔王武器:炎魔之影客製製作(消耗 +11 以上指定惡魔武器 + 素材,不在 CRAFT_RECIPES 裡,要另外補)
    if (typeof DEMONKING_RECIPES !== 'undefined' && DEMONKING_RECIPES) {
      var dkMats = (typeof DEMONKING_MATS !== 'undefined' && DEMONKING_MATS) ? DEMONKING_MATS : [];
      DEMONKING_RECIPES.forEach(function (r) {
        if (!r || !r.result) return;
        var req = [{ id: r.src, cnt: 1, plus11: true }].concat(dkMats);
        (_craftIndex[r.result] = _craftIndex[r.result] || []).push({ npcId: 'npc_flame_shadow', req: req, yield: 1, note: '消耗 +11 以上的指定惡魔武器，會繼承它的強化值／詞綴／席琳套裝效果' });
      });
    }
    // ⚔️ 神聖執行團裝備:琉米埃爾客製製作(消耗 +7 以上戰士團頭盔/斗篷 + 素材,不在 CRAFT_RECIPES 裡,要另外補)
    if (typeof LUMIEL_RECIPES !== 'undefined' && LUMIEL_RECIPES) {
      LUMIEL_RECIPES.forEach(function (r) {
        if (!r || !r.result) return;
        var req = [{ id: r.src, cnt: 1, plus7: true }].concat(r.mats || []);
        (_craftIndex[r.result] = _craftIndex[r.result] || []).push({ npcId: 'npc_lumiel', req: req, yield: 1, note: '消耗 +7 以上的「' + (r.srcName || r.src) + '」，會繼承它的強化值／詞綴／席琳套裝效果' });
      });
    }
    // 🔷🔶 鋼鐵瑪那魔杖:神秘的魔法師客製製作(消耗 +7 以上瑪那魔杖/力量魔法杖 + 素材,不在 CRAFT_RECIPES 裡,要另外補)
    if (typeof MYSTICWAND_RECIPES !== 'undefined' && MYSTICWAND_RECIPES) {
      var mwMats = (typeof MYSTICWAND_MATS !== 'undefined' && MYSTICWAND_MATS) ? MYSTICWAND_MATS : [];
      MYSTICWAND_RECIPES.forEach(function (r) {
        if (!r || !r.result) return;
        var req = [{ id: r.src, cnt: 1, plus7: true }].concat(mwMats);
        (_craftIndex[r.result] = _craftIndex[r.result] || []).push({ npcId: 'npc_mystic_mage', req: req, yield: 1, note: '消耗 +7 以上的「' + (r.srcName || r.src) + '」；成品為 +0 白板，不繼承強化值／詞綴／屬性' });
      });
    }
    // 🔥 滅魔系列:宙斯之熔岩高崙客製製作(另吃一件 +7 以上的抗魔法鏈甲,不在 CRAFT_RECIPES 裡)
    if (typeof SLAYER_RECIPES !== 'undefined' && SLAYER_RECIPES) {
      SLAYER_RECIPES.forEach(function (r) {
        if (!r || !r.result) return;
        var req = (r.mats || []).concat([{ id: 'arm_69', cnt: 1, plus7: true }]);
        (_craftIndex[r.result] = _craftIndex[r.result] || []).push({ npcId: 'npc_zeus_golem', req: req, yield: 1, note: '另需消耗 +7 以上的「抗魔法鏈甲」×1；成品為 +0 白板' });
      });
    }
  }
  function buildNpcInfo() {
    _npcInfo = {};
    try {
      if (typeof DB === 'undefined' || !DB.towns) return;
      for (var tid in DB.towns) {
        var t = DB.towns[tid]; if (!t || !t.npcs) continue;
        var tn = mapNameOf(tid, t.n);   // 帶「領域·」才知道要去地圖選單哪一組找(與小百科「製作」分頁同一種寫法)
        t.npcs.forEach(function (n) { if (n && n.id && !_npcInfo[n.id]) _npcInfo[n.id] = { name: n.n, town: tn }; });
      }
    } catch (e) {}
  }
  function craftInfoHTML(id) {
    if (_craftIndex === null) buildCraftIndex();
    if (_npcInfo === null) buildNpcInfo();
    var recs = _craftIndex[id];
    if (!recs || !recs.length) return '';
    var blocks = recs.map(function (rec) {
      var npc = _npcInfo[rec.npcId] || { name: rec.npcId, town: '' };
      var where = esc(npc.name) + (npc.town ? '（' + esc(npc.town) + '）' : '');
      var mats = rec.req.map(function (m) {
        if (m.id === 'gold') return '金幣 ×' + m.cnt;   // 金幣是貨幣(存 player.gold、不在 DB.items)→ 給中文、不做 dexlink(否則 fallback 會露出英文 "gold")
        var mn = (DB.items[m.id] && DB.items[m.id].n) || m.id;
        return '<span class="m-dexlink" data-dexq="' + esc(mn) + '">' + esc(mn) + '</span>' + (m.plus11 ? '（須 +11 以上）' : m.plus7 ? '（須 +7 以上）' : '') + ' ×' + m.cnt;   // 🔗 材料名可點→查它哪來
      }).join('、');
      var y = (rec.yield && rec.yield > 1) ? '（一次產出 ' + rec.yield + ' 個）' : '';
      return '<div class="m-dex-craft-where">在 <b>' + where + '</b> 製作' + y + '</div>' +
        '<div class="m-dex-craft-mats">材料：' + (mats || '—') + '</div>' +
        (rec.note ? '<div class="m-dex-craft-mats">' + esc(rec.note) + '</div>' : '');
    }).join('');
    return '<div class="m-dex-craft"><div class="m-dex-craft-h">🔨 製作</div>' + blocks + '</div>';
  }

  // ----- 商店販售:讀遊戲 SHOP_LISTS(NPC→販售物品)+ DB.towns(NPC→村莊) ------------
  //   潘朵拉黑市是 type:"exchange"、不在 SHOP_LISTS,故自然不列入(使用者要求不列)。
  //   通用消耗品(SHOP_LISTS.default,各村雜貨商人都賣)歸成一句「各村莊雜貨商人」,不逐家列;
  //   具名商人(武器商溫諾、魔法商巴耶斯、精靈水晶琳達…)只列「該商人獨有/非通用」的品項。
  var _shopIndex = null;   // itemId -> { specific: [{name, town}], general: bool }
  function buildShopIndex() {
    _shopIndex = {};
    if (typeof SHOP_LISTS === 'undefined' || !SHOP_LISTS) return;
    if (_npcInfo === null) buildNpcInfo();
    var defaultSet = {};
    (SHOP_LISTS.default || []).forEach(function (id) { defaultSet[id] = true; });
    for (var npcId in SHOP_LISTS) {
      if (npcId === 'default') continue;
      var info = _npcInfo[npcId] || { name: npcId, town: '' };
      (SHOP_LISTS[npcId] || []).forEach(function (id) {
        if (defaultSet[id]) return;   // 通用消耗品 → 歸「各村莊雜貨商人」,不重複掛在具名商人下
        var e = (_shopIndex[id] = _shopIndex[id] || { specific: [], general: false });
        if (!e.specific.some(function (s) { return s.name === info.name && s.town === info.town; })) e.specific.push({ name: info.name, town: info.town });
      });
    }
    (SHOP_LISTS.default || []).forEach(function (id) {
      (_shopIndex[id] = _shopIndex[id] || { specific: [], general: false }).general = true;
    });
  }
  // 箭/銀箭/肉:商店以「1000 個一組」的固定價賣,不是用 d.p(對齊遊戲 renderShopItems 的特例);其餘用定價 d.p。
  var SHOP_BUNDLE_PRICE = {
    wpn_5: { base: 100, unit: '1000 根' }, wpn_22: { base: 200, unit: '1000 根' }, new_item_143: { base: 100, unit: '1000 個' }
  };
  function shopBuyPrice(id) {
    if (SHOP_BUNDLE_PRICE[id]) return SHOP_BUNDLE_PRICE[id];
    var d = DB.items[id];
    return (d && d.p) ? { base: d.p, unit: '' } : null;
  }
  function shopInfoHTML(id) {
    if (_shopIndex === null) buildShopIndex();
    var e = _shopIndex[id];
    if (!e) return '';
    var lines = e.specific.map(function (s) {
      return '<div class="m-dex-craft-where">在 <b>' + esc(s.name) + (s.town ? '（' + esc(s.town) + '）' : '') + '</b> 販售</div>';
    });
    if (e.general) lines.push('<div class="m-dex-craft-where">各村莊雜貨商人皆有販售</div>');
    if (!lines.length) return '';
    var pr = shopBuyPrice(id);
    var priceLine = pr ? '<div class="m-dex-craft-mats">售價：' + pr.base.toLocaleString() + ' 金幣' + (pr.unit ? '（' + pr.unit + '）' : '') + '；攻城獲勝期間 8 折</div>' : '';
    return '<div class="m-dex-craft"><div class="m-dex-craft-h">🏪 商店販售</div>' + priceLine + lines.join('') + '</div>';
  }

  // 物品「有沒有固定取得來源」:怪掉 / 商店 / 製作 / 手動取得方式(itemAcquire,含兌換·試煉·靈魂之球喚回)。
  //   不含潘朵拉抽獎(隨機池,依規則不算取得方式)。用於詳情卡:有來源就由各區塊各自呈現;查無才補中性句。
  function hasFixedSource(id) {
    if (DB.items[id] && DB.items[id].slot === 'doll') return true;            // 🎎 魔法娃娃:袋子/盒子/合成/卡片兌換/商人購買(非 MOB_DROPS),取得方式見 acquireHTML
    if (DROPPED_SET[id]) return true;                                         // 有怪會掉
    if (_craftIndex === null) buildCraftIndex();
    if (_craftIndex[id]) return true;                                         // 可製作
    if (_shopIndex === null) buildShopIndex();
    if (_shopIndex[id]) return true;                                          // 商店販售
    var acq = (window.AFK_EXTRA && AFK_EXTRA.itemAcquire) ? AFK_EXTRA.itemAcquire[id] : null;
    if (acq && acq.short) return true;                                        // 手動補的取得方式(兌換/試煉/喚回…)
    var bt = boxTiersOf(id); if (bt && bt.length) return true;                // 歐西里斯寶箱開出(底比斯武器)
    return !!trialSourceOf(id);                                               // 各職業試煉/兌換結構成品(50級試煉/希蓮恩/多文/普洛凱爾/尤麗婭/黑暗試煉)
  }

  // ===== 對外 API:給小百科「裝備」分頁重用「取得方式」呈現(手動/製作/商店/怪物掉落) =====
  //   小百科裝備頁的「數值」用遊戲自己的 buildItemDescHTML,取得方式則接這裡(與掉落查詢同一套來源判斷)。
  var _dropBy = null;   // itemId -> [{n:怪名, lv:等級, pct:機率%}…](去重):哪些怪會掉這件、各多少機率
  function buildDropBy() {
    _dropBy = {};
    INDEX.forEach(function (h) {
      (h.drops || []).forEach(function (dr) {
        var iid = dr[0]; if (!iid) return;
        var arr = (_dropBy[iid] = _dropBy[iid] || []);
        if (!arr.some(function (x) { return x.n === h.mob.n; })) arr.push({ n: h.mob.n, lv: h.mob.lv || 0, pct: dr[2] });
      });
    });
    // 機率高→低;同機率等級低→高(遺物全是 0.0001%,等級低的那隻最好打,排前面才有用)
    Object.keys(_dropBy).forEach(function (iid) { _dropBy[iid].sort(function (a, b) { return b.pct - a.pct || a.lv - b.lv; }); });
  }
  // 寶箱開出的物品(讀遊戲獎勵池 BOX_LOOT_BY_ID:歐西里斯/庫庫爾坎全寶箱,作者改池自動跟上);底比斯/提卡爾武器只此來源,否則會誤標「沒有固定取得途徑」
  var _boxBy = null;   // itemId -> { <寶箱全名>: 1 }
  function buildBoxBy() {
    _boxBy = {};
    function add(tbl, label) { if (typeof tbl === 'undefined' || !tbl) return; tbl.forEach(function (e) { var iid = e[0]; if (!iid) return; (_boxBy[iid] = _boxBy[iid] || {})[label] = 1; }); }
    try {   // 🐍 新結構:BOX_LOOT_BY_ID(寶箱物品 id → loot 表);標籤=寶箱顯示名(上鎖的歐西里斯初級寶箱…)
      if (typeof BOX_LOOT_BY_ID !== 'undefined') { Object.keys(BOX_LOOT_BY_ID).forEach(function (bid) { var bd = (typeof DB !== 'undefined' && DB.items) ? DB.items[bid] : null; add(BOX_LOOT_BY_ID[bid], (bd && bd.n) || bid); }); return; }
    } catch (e) {}
    try { add(OSIRIS_BOX_BASIC, '上鎖的歐西里斯初級寶箱'); } catch (e) {}   // 舊後備:沒有 BOX_LOOT_BY_ID 時仍列歐西里斯兩箱
    try { add(OSIRIS_BOX_HIGH, '上鎖的歐西里斯高級寶箱'); } catch (e) {}
  }
  function boxTiersOf(id) { if (_boxBy === null) buildBoxBy(); return _boxBy[id] ? Object.keys(_boxBy[id]) : null; }
  // 各種「試煉／兌換設定結構」的成品(讀遊戲全域設定,作者改設定自動跟上)。這些不在 MOB_DROPS/商店/製作,
  //   否則會誤標「沒有固定取得途徑」(瑪那水晶球等踩過)。回傳一句白話來源,沒有則 null。
  var _trialBy = null;   // itemId -> 來源說明
  // NPC 名 → 所在村莊名(掃 DB.towns,作者搬 NPC 自動跟上);查不到回空字串、顯示端不加括號
  function npcTownName(npc) {
    try { for (var tid in DB.towns) { var tw = DB.towns[tid]; if ((tw.npcs || []).some(function (n) { return n && n.n === npc; })) return tw.n ? mapNameOf(tid, tw.n) : ''; } } catch (e) {}
    return '';
  }
  function npcWithTown(npc) { var t = npcTownName(npc); return (npc || '') + (t ? '（' + t + '）' : ''); }
  function buildTrialBy() {
    _trialBy = {};
    var put = function (id, label) { if (id && !_trialBy[id]) _trialBy[id] = label; };
    try { for (var c in TRIAL_50_CFG) { var t = TRIAL_50_CFG[c]; (t.rewards || []).forEach(function (r) { put(r.id || r, npcWithTown(t.npc) + ' 的 50 級試煉：以「' + (t.exMatNm || '指定材料') + '」兌換'); }); } } catch (e) {}
    // 職業試煉 15/30/45：達等級後向 NPC 接取，指定怪物必定掉試煉道具,集齊回去交付換獎勵
    try {
      for (var tq in TRIAL_Q) {
        var q = TRIAL_Q[tq];
        var reqNm = (q.reqs || []).map(function (r) { return itemNameOf(r[0]) + (r[1] > 1 ? ' ×' + r[1] : ''); }).join('、');
        var lbl = npcWithTown(q.npc) + ' 的 ' + q.lv + ' 級試煉（限' + (_CLS_CN[q.cls] || q.cls) + '）：交付 ' + (reqNm || '指定試煉道具');
        (q.rewards || []).forEach(function (id) { put(id, lbl); });
      }
    } catch (e) {}
    try { YURIA_REWARDS.forEach(function (r) { put(r.id, '尤麗婭（說話之島）：以「歐林的日記本」兌換（三選一）'); }); } catch (e) {}
    try { YURIA_HATIN_REWARDS.forEach(function (r) { put(r.id, '尤麗婭（說話之島）：以「黑暗哈汀的日記本」兌換（六選一）'); }); } catch (e) {}   // 👹 隱藏的魔族武器
    try { SHIMIZHE_REWARDS.forEach(function (id) { put(id, '希米哲（海賊島村莊）：以「兒子的信＋遺骸＋肖像畫」各 1 兌換（五選一・無限次）'); }); } catch (e) {}   // 🏴‍☠️ 藍海賊裝備
    try { put('acc_summon_ctrl', '雷德（銀騎士村）：以五枚部下證明戒指＋魔法寶石 ×100 兌換'); } catch (e) {}   // RED_QUEST_REQS / doRedExchange 的成品(召喚控制戒指)
  }
  function trialSourceOf(id) { if (_trialBy === null) buildTrialBy(); return _trialBy[id] || null; }
  function acquireHTML(id) {
    if (!INDEX.length) buildIndexes();
    if (_dropBy === null) buildDropBy();
    var d = DB.items[id]; if (!d) return '';
    var parts = [];
    var _tc = trialClassOf(id);
    if (_tc) parts.push('<div class="m-dex-craft"><div class="m-dex-craft-h">🔒 職業限定</div><div class="m-dex-craft-mats">只有 <b>' + _tc.join('／') + '</b> 擊殺對應怪物才會掉落（其他職業打同一隻怪不會掉、掉落查詢也標「🔒僅' + _tc.join('／') + '」）。</div></div>');
    var exa = (window.AFK_EXTRA && AFK_EXTRA.itemAcquire) ? AFK_EXTRA.itemAcquire[id] : null;
    if (exa && exa.short) parts.push('<div class="m-dex-craft"><div class="m-dex-craft-h">🔑 取得方式</div><div class="m-dex-craft-mats">' + esc(exa.short) + '</div></div>');
    parts.push(craftInfoHTML(id));
    parts.push(shopInfoHTML(id));
    var mobs = _dropBy[id];
    if (mobs && mobs.length) {
      var more = mobs.length > DROP_LIST_CAP;
      parts.push('<div class="m-dex-craft"><div class="m-dex-craft-h">👹 怪物掉落</div><div class="m-dex-craft-mats">' +
        mobs.slice(0, DROP_LIST_CAP).map(function (m) { return esc(m.n) + ' ' + fmtPct(m.pct) + '%'; }).join('、') + (more ? ' …等 ' + mobs.length + ' 種' : '') + '</div></div>');
    }
    var tiers = boxTiersOf(id);
    if (tiers && tiers.length) {
      parts.push('<div class="m-dex-craft"><div class="m-dex-craft-h">🎁 寶箱開出</div><div class="m-dex-craft-mats">開「' + tiers.map(esc).join('／') + '」隨機獲得，每開消耗 1 顆 龜裂之核（寶箱由碎片合成；碎片／高級寶箱由對應狩獵區怪物掉落）</div></div>');
    }
    var ts = (exa && exa.short) ? null : trialSourceOf(id);   // 已有手動 note 就不重複;否則補試煉/兌換來源
    if (ts) parts.push('<div class="m-dex-craft"><div class="m-dex-craft-h">🎓 試煉／兌換</div><div class="m-dex-craft-mats">' + esc(ts) + '</div></div>');
    if (d.slot === 'doll') parts.push('<div class="m-dex-craft"><div class="m-dex-craft-h">🎎 魔法娃娃</div><div class="m-dex-craft-mats">開「魔法娃娃的袋子／高級魔法娃娃的盒子」隨機取得，或由低一階娃娃合成。袋子用重複「銀卡」兌換、盒子用重複「金卡」兌換（需該怪卡片圖鑑已開到金階）。</div></div>');
    var body = parts.filter(Boolean).join('');
    if (body) return body;
    return '<div class="m-dex-craft"><div class="m-dex-craft-mats" style="color:#94a3b8;">目前沒有固定取得途徑</div></div>';
  }
  window.AFK_DEX_API = { acquireHTML: acquireHTML, itemDetailHTML: itemDetailHTML, goto: gotoDex, close: closeForNav, isOpen: _isModalClosable, searchSummary: searchSummary };   // goto({q}) 通用跨頁前往掉落查詢;close/isOpen 供跨頁切換(關閉來源、接手歷史層);searchSummary 供小百科統一搜尋

  // ----- 物品詳情彈窗(點掉落物名字 → 顯示遊戲內數值與圖示) ------------------
  var IT_TYPE = { wpn: '武器', arm: '防具', acc: '飾品', pot: '藥水', scroll: '卷軸', skillbk: '魔法書', misc: '道具', etc: '道具' };
  var IT_SLOT = { helm: '頭盔', armor: '盔甲', shin: '脛甲', tshirt: '內衣', boots: '長靴', gloves: '手套', shield: '盾牌', cloak: '斗篷', belt: '腰帶', ring: '戒指', amulet: '項鍊', ear: '耳環', ear1: '耳環', ear2: '耳環', pet: '寵物裝備', petwpn: '寵物武器', petarm: '寵物防具', doll: '娃娃', eye: '魔眼',
    rem_claw: '席琳遺骸', rem_eye: '席琳遺骸', rem_blood: '席琳遺骸', rem_flesh: '席琳遺骸', rem_heart: '席琳遺骸', rem_bone: '席琳遺骸', rem_fang: '席琳遺骸', rem_scale: '席琳遺骸' };
  function _baseInst(id) { return { id: id, uid: 0, cnt: 1, en: 0, bless: false, anc: false, attr: false, seteff: false, lock: false, junk: false }; }
  // 適用職業:遊戲的 buildItemDescHTML 只擺一排職業 logo(16px 小圖、彼此又長得像,認不出誰是誰)→ 每個 logo 後補上職業名。
  //   職業名取自 logo 自己的 alt(遊戲產生時就填好中文名),作者加職業自動跟上;圖載入失敗(onerror 隱藏)時文字仍在。
  function withClassNames(html) {
    return String(html).replace(/<img\b[^>]*\bclass="[^"]*class-eq-icon[^"]*"[^>]*>/g, function (tag) {
      var m = tag.match(/\balt="([^"]*)"/);
      return (m && m[1]) ? tag + '<span class="m-dex-clsname">' + esc(m[1]) + '</span>' : tag;
    });
  }
  function itemDetailHTML(id, opts) {
    opts = opts || {};   // 🔧 noHead:不要圖示+名稱列(呼叫端自己有名稱,如小百科裝備卡)。「查掉落」鈕一律帶(只在有怪掉時)、click 走全域 handler,dex 內或小百科裝備頁皆可用
    var d = DB.items[id];
    if (!d) return '<div class="m-dex-hint">查無此物品資料。</div>';
    var icon = '';
    try { icon = (typeof getIconUrl === 'function') ? getIconUrl(d) : ''; } catch (e) {}
    var img = icon ? '<img class="m-dex-iimg" src="' + esc(icon) + '" alt="" onerror="this.style.display=\'none\'">' : '';
    var nameCls = d.legend ? ' c-legend' : '';
    var head = opts.noHead ? '' : ('<div class="m-dex-ihead">' + img + '<div class="m-dex-iname-big' + nameCls + '">' + esc(d.n) + '</div></div>');
    var handTxt = (d.type === 'wpn' && typeof isTwoHandedWpn === 'function') ? ('・' + (isTwoHandedWpn(d) ? '雙手' : '單手')) : '';   // 🗡️ 武器標單手/雙手(用遊戲 isTwoHandedWpn:弓或w2h且非oneHand=雙手)
    var typeLine = '<div style="color:#94a3b8;font-size:12px;margin:2px 0 4px;">' + esc(IT_TYPE[d.type] || d.type || '道具') + (d.slot ? '・' + esc(IT_SLOT[d.slot] || d.slot) : '') + handTxt + '</div>';
    // 數值/說明:用遊戲自己的 buildItemDescHTML(全物品共用、與遊戲內顯示一致、作者新增裝備/特效自動跟上),
    //   base 實例(en:0、無詞綴)。失敗或空(如無描述材料)則退回顯示物品說明文字。適用職業 logo 由它產生,點擊有 tip(js/10-ui-tabs.js 檔尾的全域委派)。
    var gameHTML = '';
    try { if (typeof buildItemDescHTML === 'function') gameHTML = buildItemDescHTML(_baseInst(id)); } catch (e) {}
    if (!gameHTML) gameHTML = d.d || '';
    var body = gameHTML ? '<div style="line-height:1.8;margin:4px 0;">' + withClassNames(gameHTML) + '</div>' : '';
    // 攻擊速度:遊戲的 buildItemDescHTML 不顯示武器攻速,在這補回(讀 DB 的 spd=每次攻擊間隔秒數,越低越快;未填預設 1.0,與戰鬥碼 wpn.spd 同源)
    var spdLine = '';
    if (d.type === 'wpn') {
      var spd = (d.spd != null) ? d.spd : 1.0;
      spdLine = '<div style="line-height:1.8;margin:4px 0;"><span class="text-orange-300">攻擊速度: 每 ' + spd + ' 秒一次（數值越低攻擊越快）</span></div>';
    }
    var priceLine = d.p ? '<div class="m-dex-craft-mats" style="color:#cbd5e1;">賣店價：' + Math.floor(d.p * 0.3).toLocaleString() + ' 金幣</div>' : '';
    // 黑市成交價:潘朵拉收購單每次輪換擲一次行情價,落在這個區間;出滿上限就必定上架(數字由
    //   afk-bmprice 借核心函式算,關掉那支開關就整行不出現)。
    var bmLine = '';
    var bm = (window.AFK_BM && AFK_BM.itemInfo) ? AFK_BM.itemInfo(id) : null;
    if (bm && bm.max) bmLine = '<div class="m-dex-craft-mats" style="color:#cbd5e1;">黑市成交價：<b style="color:#fde047;">' + bm.min.toLocaleString() + ' ~ ' + bm.max.toLocaleString() + '</b> 金幣</div>';
    else if (bm && bm.deny === 'relic') bmLine = '<div class="m-dex-craft-mats" style="color:#94a3b8;">黑市成交價：遺物不能用金幣收購，要在黑市用龍鑽搜索</div>';
    else if (bm && bm.deny) bmLine = '<div class="m-dex-craft-mats" style="color:#94a3b8;">黑市成交價：不可指定收購</div>';
    // 取得方式:手動補(itemAcquire)/ 歐西里斯寶箱 / 中性句;製作、商店、查掉落鈕沿用
    var acq = '';
    var exAcq = (window.AFK_EXTRA && AFK_EXTRA.itemAcquire) ? AFK_EXTRA.itemAcquire[id] : null;
    var tiers = boxTiersOf(id);
    if (exAcq && exAcq.short) acq += '<div class="m-dex-craft"><div class="m-dex-craft-h">🔑 取得方式</div><div class="m-dex-craft-mats">' + esc(exAcq.short) + '</div></div>';
    if (tiers && tiers.length) acq += '<div class="m-dex-craft"><div class="m-dex-craft-h">🎁 寶箱開出</div><div class="m-dex-craft-mats">開「' + tiers.map(esc).join('／') + '」隨機獲得（每開消耗 1 顆 龜裂之核）</div></div>';
    var ts2 = (exAcq && exAcq.short) ? null : trialSourceOf(id);
    if (ts2) acq += '<div class="m-dex-craft"><div class="m-dex-craft-h">🎓 試煉／兌換</div><div class="m-dex-craft-mats">' + esc(ts2) + '</div></div>';
    if (!(exAcq && exAcq.short) && !(tiers && tiers.length) && !ts2 && !hasFixedSource(id)) acq += '<div class="m-dex-craft"><div class="m-dex-craft-mats" style="color:#94a3b8;">取得方式：目前沒有固定取得途徑</div></div>';
    var _tc = trialClassOf(id);
    var trialLine = _tc ? '<div class="m-dex-craft" style="margin:4px 0;border-left:3px solid #b45309;padding-left:7px;"><div class="m-dex-craft-h">🔒 職業限定</div><div class="m-dex-craft-mats">只有 <b>' + _tc.join('／') + '</b> 擊殺對應怪物才會掉落（其他職業打同一隻怪不會掉）。</div></div>' : '';
    // 「查有哪些怪會掉這件」鈕:只在真的有怪會掉時顯示(純製作/兌換成品不顯示);click 由全域 handler 接 → dex 詳情彈窗內 或 小百科裝備頁 點到都會開掉落查詢並以物品名搜尋
    if (_dropBy === null) buildDropBy();
    // 👹 誰會掉這件:怪名＋機率直接列在詳情裡(小百科裝備頁與掉落查詢彈窗共用),不必再跳一次掉落查詢。
    //   多隻時只列前 DROP_LIST_CAP 隻(已依機率高→低、同機率等級低→高排序),完整清單與出沒地圖走下面那顆鈕。
    var dl = _dropBy[id] || [];
    var dropList = '';
    if (dl.length) {
      dropList = '<div class="m-dex-craft"><div class="m-dex-craft-h">👹 誰會掉這件</div><table class="m-dex-drops">' +
        dl.slice(0, DROP_LIST_CAP).map(function (m) {
          return '<tr><td><span class="m-dexlink" data-dexq="' + esc(m.n) + '">' + esc(m.n) + '</span> <span class="m-dex-ik">Lv' + m.lv + '</span></td>' +
            '<td class="m-dex-pct">' + fmtPct(m.pct) + '%</td></tr>';
        }).join('') + '</table>' +
        (dl.length > DROP_LIST_CAP ? '<div class="m-dex-craft-mats" style="margin-top:4px;">…等 ' + dl.length + ' 種怪物</div>' : '') + '</div>';
    }
    var tail = dl.length ? '<button class="m-dex-pop-search" data-item="' + esc(d.n) + '">🔍 查有哪些怪會掉這件</button>' : '';
    return head + typeLine + trialLine + body + spdLine + priceLine + bmLine + craftInfoHTML(id) + shopInfoHTML(id) + acq + dropList + tail;
  }
  function openItemPop(id) {
    var pop = document.getElementById('m-dex-itempop'); if (!pop) return;
    var wasOpen = pop.classList.contains('open');
    document.getElementById('m-dex-itempop-body').innerHTML = itemDetailHTML(id);
    pop.classList.add('open');
    var c = document.getElementById('m-dex-itempop-card'); if (c) c.scrollTop = 0;
    if (!wasOpen && window.AFK_NAV) _hPop = AFK_NAV.push(_hidePop);   // 開啟(非同層換內容)才壓一層歷史 → 手機返回鍵可關
  }
  function closeItemPop() { var h = _hPop; _hPop = null; if (h && window.AFK_NAV) AFK_NAV.pop(h); else _hidePop(); }

  // ----- 手機返回鍵 / ESC 關閉(modal→物品彈窗 兩層,歷史層統一交給 AFK_NAV) -----
  //   ⚠ 不自己聽 popstate:popstate 是 window 級的,別人(彈窗/小百科)發的 back 也會通知本檔,
  //     過去靠 _suppressPop 擋不住 → 誤把別人的 back 當自己的、減了計數卻沒退掉自己那格歷史,
  //     累積成「返回鍵要按好幾下才離得開」。改由 AFK_NAV 依序號統一回捲。
  var _hModal = null, _hPop = null;
  function _isPop() { var p = document.getElementById('m-dex-itempop'); return !!(p && p.classList.contains('open')); }
  function _isModalClosable() { var m = document.getElementById('m-dex-modal'); return !!(m && m.classList.contains('open') && !m.getAttribute('data-standalone')); }   // 獨立頁的常駐 modal 不算可關層
  function _hidePop() { var p = document.getElementById('m-dex-itempop'); if (p) p.classList.remove('open'); _hPop = null; }
  function _hideModal() { var m = document.getElementById('m-dex-modal'); if (m && !m.getAttribute('data-standalone')) m.classList.remove('open'); _hModal = null; }
  function _pushNav() { if (window.AFK_NAV) _hModal = AFK_NAV.push(_hideModal); }
  function userCloseTop() {   // X鈕 / 點背景 / ESC:關最上層(彈窗優先,其次 modal),歷史層一起退掉
    if (_isPop()) { var h = _hPop; _hPop = null; if (h && window.AFK_NAV) AFK_NAV.pop(h); else _hidePop(); return; }
    if (_isModalClosable()) { var m = _hModal; _hModal = null; if (m && window.AFK_NAV) AFK_NAV.pop(m); else _hideModal(); }
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && (_isPop() || _isModalClosable())) { e.preventDefault(); userCloseTop(); }
  });

  function cardHTML(h, mult, q) {
    var modeLabel = mult >= 5 ? '（瘋狂的席琳世界 ×5）' : (mult > 1 ? '（席琳的世界 ×3）' : '');
    var m = h.mob;
    var tags = '';
    if (m.boss) tags += '<span class="m-dex-tag tag-boss">BOSS</span>';
    if (m.hard) tags += '<span class="m-dex-tag tag-hard">硬皮</span>';
    var dmg = m.dmg ? (m.dmg[0] + '~' + m.dmg[1]) : '-';
    var gold = (m.goldMin != null) ? (fmt(m.goldMin) + '~' + fmt(m.goldMax)) : '-';
    var stats = '<div class="m-dex-stats">' +
      st('等級', m.lv) + st('屬性', ELE[m.e] || m.e || '無') + st('種族', m.race || '-') + st('行為', m.beh || '-') +
      st('HP', fmt(m.hp)) + st('攻擊', dmg) + st('命中', m.hit != null ? m.hit : '-') +
      st('AC', m.ac != null ? m.ac : '-') + st('魔防', m.mr != null ? m.mr : '-') +
      st('經驗', fmt(m.exp)) + st('金幣', gold) + '</div>';
    var mapsHTML = h.maps.length
      ? h.maps.map(function (nm) {
          var link = '<span class="m-dex-maplink" data-map="' + esc(nm) + '">' + hl(nm, q) + '</span>';
          var ent = hiddenEntryOf(nm) || castleEntryOf(nm);   // 隱藏地圖/城堡狩獵區(風木地監):後面附進入方式
          return link + (ent ? '<span class="m-dex-hidden-entry">（' + esc(ent) + '）</span>' : '');
        }).join('、')
      : '—';
    var dropsHTML = h.drops.length
      ? '<table class="m-dex-drops"><tbody>' + h.drops.map(function (d) {
          var pct = d[2] * mult; if (pct > 100) pct = 100;
          var tag = d[3] ? ' <span class="m-dex-droptag">' + esc(d[3]) + '</span>' : '';
          // 管制試煉道具(trialForced100)不走掉落表機率:接取後 100% 必掉、沒接取不掉,表內殘留的 % 是死數字
          var forced = (typeof trialForced100 === 'function') && trialForced100(d[0]);
          return '<tr>' +
            '<td><span class="m-dex-iname" data-id="' + esc(d[0]) + '" title="看詳情">' + hl(d[1], q) + '</span>' + tag + '</td>' +
            '<td class="m-dex-pct">' + (forced ? '接取後必掉' : fmtPct(pct) + '%') + '</td>' +
            '</tr>';
        }).join('') + '</tbody></table>'
      : '<div class="m-dex-nodrop">無專屬掉落表</div>';
    return '<div class="m-dex-card">' +
      '<div class="m-dex-name">' + hl(m.n, q) + ' ' + tags + '</div>' + stats +
      '<div class="m-dex-sub">出沒地圖</div><div class="m-dex-maps">' + mapsHTML + '</div>' +
      '<div class="m-dex-sub">掉落' + modeLabel + '</div>' + dropsHTML +
      '</div>';
  }

  // ----- 首頁入口按鈕 -----------------------------------------------------
  function injectButton(menu) {
    if (document.getElementById('m-dex-open')) return;
    var row = document.createElement('div');
    row.className = 'm-dex-entry-row';
    var b = document.createElement('button');
    b.id = 'm-dex-open';
    b.type = 'button';
    b.className = 'btn text-xl py-4 bg-amber-700 hover:bg-amber-600 border-amber-500 m-dex-entry-main';
    b.textContent = '📖 怪物 / 掉落查詢';
    b.addEventListener('click', openModal);
    var nt = document.createElement('button');
    nt.id = 'm-dex-newtab';
    nt.type = 'button';
    nt.className = 'btn py-4 bg-amber-700 hover:bg-amber-600 border-amber-500 m-dex-entry-newtab';
    nt.textContent = '↗';
    nt.title = '在新分頁開啟掉落查詢';
    nt.setAttribute('aria-label', '在新分頁開啟掉落查詢');
    nt.addEventListener('click', function () { window.open(standaloneUrl(), '_blank'); });
    row.appendChild(b);
    row.appendChild(nt);
    menu.appendChild(row);
  }

  // ----- 自動化設定面板「🔌 外掛」列:遊戲中也能開掉落查詢/小百科/木人場 ------
  // dex/wiki/training 各自注入自己的鈕到同一列(共用 id m-afk-navrow),呼叫各自功能,零耦合;誰先載入誰建列。
  // 標題統一「🔌 外掛」(這列不只查詢,還有木人場)→ 三支建列字串一致,不靠事後改名。
  function injectAutoNav(btnId, label, onClick) {
    var panel = document.getElementById('tab-automation');   // v2.6.74 起自動化設定改為遊戲分頁(靜態 DOM,不會被重繪洗掉)
    if (!panel) return;
    var row = document.getElementById('m-afk-navrow');
    if (!row) {
      row = document.createElement('div');
      row.id = 'm-afk-navrow';
      row.className = 'bg-slate-800 p-3 rounded-lg border border-slate-700';
      row.innerHTML = '<div class="text-sm text-amber-400 mb-2 border-b border-slate-700 pb-1 font-bold">🔌 外掛</div>' +
        '<div id="m-afk-navrow-btns" style="display:flex;gap:8px;"></div>';
      panel.appendChild(row);
    }
    if (document.getElementById(btnId)) return;
    var b = document.createElement('button');
    b.id = btnId; b.type = 'button';
    b.className = 'btn py-2 text-sm bg-slate-700 hover:bg-slate-600 border-slate-500';
    b.style.flex = '1';
    b.textContent = label;
    b.addEventListener('click', onClick);
    row.querySelector('#m-afk-navrow-btns').appendChild(b);
  }

  // ----- 全域特殊掉落規則 -------------------------------------------------
  // 這些不在任一隻怪的 MOB_DROPS 表內,是遊戲依「等級/類型/地圖/技能」即時判定的條件掉落,
  // 所以不會出現在上面的怪物卡掉落清單。整理成一個預設收合的面板,點開才展開,不佔主版面。
  // 全域特殊掉落規則:每條一個可摺疊區塊(預設收合,面板保持精簡);搜到該條關鍵字會自動展開+高亮+捲到它
  var SPECIAL_BLOCKS = [
    { id: 'dropmult', title: '🔮 掉落倍率：席琳的世界 ×3、瘋狂的席琳世界 ×5、恩賜怪 ×10', keys: ['掉落倍率', '倍率', '席琳的世界', '瘋狂的席琳世界', '經典模式', '恩賜怪', '恩賜'], lines: [
      '<b>怪物卡上顯示的是「一般」掉落機率</b>，下列狀態會整體放大／縮小：',
      '<b>席琳的世界</b>：被席琳化的怪掉落機率 <b>×3</b>（<b>瘋狂的席琳世界</b> <b>×5</b>）；其中「恩賜怪」更高，<b>×10</b>',
      '<b>經典模式</b>：掉落機率<b>與一般模式完全相同</b>，不打任何折',
      '<b>固定、不受倍率影響的例外</b>：怪物卡片（普／銀／金卡）、萬能藥（屬性藥）、黑魔石、銀礦石（各條另有標註）；其餘怪卡掉落都會被倍率放大／縮小',
      '<b>席琳結晶</b>比較特別：不吃「席琳的世界 ×3」與「恩賜怪 ×10」（機率直接由怪物等級決定），只吃「瘋狂 ×3」；經典模式與它無關（經典角色進不了席琳神殿）——詳見下方席琳結晶那條',
      '上方的「<b>掉落率模式</b>」下拉可把席琳倍率直接套到怪卡的掉落數字'
    ] },
    { id: 'panacea', title: '🧪 萬能藥（屬性藥）', keys: ['萬能藥', '屬性藥'], lines: [
      '條件：怪物等級 40 以上、且不是血盟',
      '一般怪 0.01%、頭目 1%，掉落時隨機給 力量／敏捷／體質／智力／精神／魅力 萬能藥之一',
      '夢幻之島的頭目不走這條，改走自己的一般掉落表（搜該頭目可看到固定掉的萬能藥）',
      '機率固定，<b>不受</b>「席琳的世界 ×3」影響'
    ] },
    { id: 'sherine', title: '🔮 席琳結晶（席琳的世界限定）', keys: ['席琳結晶'], lines: [
      '條件：開啟「席琳的世界」後，被席琳化的怪掉（血盟怪不掉；沒有等級下限）',
      '機率直接由<b>怪物等級</b>決定：<b>一般怪 ＝ 0.001% × 等級</b>、<b>頭目 ＝ 0.01% × 等級</b>',
      '例：Lv30 一般怪 0.03%、Lv60 一般怪 0.06%；Lv60 頭目 0.6%、Lv100 頭目 1%',
      '倍率：<b>不受</b>「席琳的世界 ×3」與「恩賜怪 ×10」影響；<b>瘋狂的席琳世界 ×3</b>',
      '<b>經典模式</b>：與結晶無關——經典角色進不了席琳神殿，開不了席琳的世界，也就不會掉結晶',
      '用途：席琳神殿的「<b>伊奧</b>」處，1 顆換 1 件指定部位的<b>席琳遺骸</b>（詞綴隨機）'
    ] },
    { id: 'remains', title: '🦴 席琳遺骸（套裝效果的唯一來源）', keys: ['席琳遺骸', '遺骸', '之爪', '之眼', '之血', '之肉', '之心', '之骨', '之牙', '之鱗', '伊奧', '菈克希絲'], lines: [
      '<b>怪物不會掉遺骸</b>，裝備上也不會再自己長出席琳套裝詞綴。取得只有一條路：',
      '<b>席琳神殿・伊奧</b>：<b>席琳結晶 ×1</b> 換 1 件指定部位的遺骸（8 部位任選），附帶的席琳套裝詞綴<b>隨機一種</b>（共 12 組）',
      '遺骸裝在「裝備」分頁最下面的專屬 8 格（之爪／之眼／之血／之肉／之心／之骨／之牙／之鱗），本身沒有任何數值、不佔負重、不能強化',
      '<b>同一組名</b>的遺骸湊滿 <b>2／3／5</b> 格 → 發動該席琳套裝的 2／3／5 件效果（效果內容見小百科「席琳」分頁）',
      '<b>一般裝備上的舊詞綴已不再計入套裝件數</b>（只是留著顯示），也沒辦法轉成遺骸——席琳神殿原本有位「菈克希絲」可以拆，已經沒有這個 NPC 了'
    ] },
    { id: 'blessscroll', title: '✦ 賦予祝福卷軸（等級 40 以上頭目）', keys: ['賦予祝福', '祝福卷軸'], lines: [
      '條件：等級 40 以上頭目，夢幻之島、攻城區除外',
      '賦予武器祝福卷軸 0.1%、賦予盔甲祝福卷軸 0.1%、賦予飾品祝福卷軸 0.01%',
      '會受「席琳的世界 ×3」加成'
    ] },
    { id: 'castscroll', title: '📜 施法卷軸掉落時變祝福／詛咒', keys: ['施法卷軸', '詛咒'], lines: [
      '打怪掉到「對武器施法的卷軸」或「對盔甲施法的卷軸」時，<b>各有 1% 變成「祝福的」、1% 變成「詛咒的」</b>（兩者互斥）。',
      '「對飾品施法的卷軸」沒有這個隨機（要靠肯特城伊賽馬利或活動取得）。祝福的／詛咒的效果見小百科「強化」分頁。'
    ] },
    { id: 'fruit', title: '🐾 進化果實（寵物進化用）', keys: ['進化果實', '勝利果實'], lines: [
      '<b>不再由怪物掉落</b>：改由<b>亞丁的「諾斯」製作</b>——進化果實＝光明的鱗片 ×100＋綠寶石 ×20＋金幣 20000；勝利果實（進化黃金龍用）另有配方。',
      '進化玩法（一般型態 Lv30↑ 用果實進化）見小百科「帶寵物」分頁。'
    ] },
    { id: 'areadrop', title: '🌿 區域額外掉落（妖精森林周邊、眠龍洞穴 1~3 樓）', keys: ['米索莉', '精靈玉', '元素石'], lines: [
      '該區所有怪：精靈玉 20%；粗糙的米索莉塊／元素石 各 2%',
      '學會「世界樹的呼喚」則為 精靈玉 30%；粗糙的米索莉塊／元素石 各 3%',
      '會受「席琳的世界 ×3」加成'
    ] },
    { id: 'blackstone', title: '⛏ 黑魔石（黑暗妖精素材）', keys: ['黑魔石'], lines: [
      '沉默洞穴周邊：二級黑魔石 20%、三級黑魔石 10%（學「提煉魔石」提高為 30%／15%）',
      '其他野外／地監：需學「提煉魔石」才掉，二級黑魔石 1%、三級黑魔石 0.5%、四級黑魔石 0.1%',
      '機率固定，<b>不受</b>席琳世界 ×3 影響'
    ] },
    { id: 'silverore', title: '🪙 銀礦石（黑暗妖精製作材料）', keys: ['銀礦石'], lines: [
      '石頭高崙／鋼鐵高崙：100%',
      '侏儒／侏儒戰士／黑騎士／哈柏哥布林／蜥蜴人：各 50%'
    ] },
    { id: 'dragonegg', title: '🐉 幼龍蛋（四大龍掉落·孵龍寵／引來林德拜爾）', keys: ['幼龍蛋', '頑皮幼龍蛋', '淘氣幼龍蛋', '林德拜爾', '頑皮龍', '淘氣龍'], lines: [
      '打<b>四大龍</b>（安塔瑞斯／法利昂／巴拉卡斯／<b>林德拜爾</b>）時，各有 <b>10%</b> 掉「頑皮幼龍蛋」、另 <b>10%</b> 掉「淘氣幼龍蛋」（兩顆各自獨立判定、可重複取得、不吃經典掉率）',
      '蛋可<b>直接孵化</b>（寵物保管未滿時）：<b>頑皮幼龍蛋→頑皮龍</b>、<b>淘氣幼龍蛋→淘氣龍</b>（定向、不再隨機）；也可<b>存進倉庫</b>或賣掉（不再是唯一道具）',
      '身上<b>帶著任一種幼龍蛋</b>時，於<b>任何野外地圖</b>有<b>極微小機率</b>刷出隱藏 BOSS 風龍「林德拜爾」（Lv90）——場上沒有其他頭目時才出現、同時最多一隻；把蛋<b>全數收進倉庫或賣光</b>後即不再引來'
    ] },
    { id: 'pledgedrop', title: '🎁 攻城敵人／玩家 NPC 額外掉落（攜帶物）', keys: ['攜帶物', '白目玩家', '玩家NPC', '玩家 NPC'], lines: [
      '<b>攻城敵人</b>：擊殺時 <b>1%</b> 機率額外掉一件物品',
      '<b>玩家 NPC（看起來像其他玩家的人形怪）</b>：機率<b>依對方性向值</b>而定——−30000 以下 <b>10%</b>、−20000~ 9%、−10000~ 8%、0~−9999 <b>7%</b>、+1~9999 6%、+10000~ 5%、+20000~ 4%、+30000 以上 <b>3%</b>',
      '掉什麼：從幾乎所有可掉物依稀有度隨機抽（越稀有越難中、常見物權重加倍）',
      '抽到裝備一定帶強化：多在 +0～該裝備安定值；超出安定值的機率 +1 為 0.1%、+2 0.01%、+3 0.001%、+4 0.0001%。另 1% 帶「祝福的」',
      '⚠️ <b>攻城區內擊殺玩家 NPC 一律不掉</b>'
    ] },
    { id: 'npcrelic', title: '🏺 玩家 NPC 掉遺物（獨立判定）', keys: ['玩家NPC', '玩家 NPC', '白目玩家', '遺物'], lines: [
      '擊殺玩家 NPC 時另有一次<b>完全獨立</b>的判定：<b>0.001%</b> 機率掉落一件遺物',
      '<b>從全部遺物裡等機率抽</b>（不看稀有度、不限該怪專屬），持有<b>幸運暴走兔腳</b>時機率翻倍',
      '與上面的「攜帶物」互不排擠，可能同時中；<b>攻城區內不掉</b>。玩法詳見小百科「PVP／性向值」分頁'
    ] },
    { id: 'holyrelic', title: '🏛️ 聖地遺物（拉斯塔巴德傳說武器材料）', keys: ['聖地遺物', '聖地的遺物', '死亡騎士之印記'], lines: [
      '<b>取得①</b>：持有「死亡騎士之印記」時，在<b>拉斯塔巴德區域</b>擊敗<b>任何</b>怪物，<b>0.1%</b> 機率掉落（此條不在固定掉落表、只能搜「聖地遺物」）。',
      '<b>取得②</b>：<b>黑暗妖精聖地</b>的怪物（地獄奴隸／受詛咒的黑暗妖精鬥士·法師·騎士／食腐獸／特提斯／翼龍）固定 <b>0.5%</b> 掉（在一般掉落表內，直接搜怪名即可）。',
      '「死亡騎士之印記」哪來：拉斯塔巴德地監的「長老．X」系列怪掉（各約 3%）——可直接搜「死亡騎士之印記」看是哪些怪。印記唯一、不佔倉、可賣。',
      '用途：可羅蘭斯（沉默洞穴）製作拉斯塔巴德五件傳說武器（每件需聖地遺物 ×100）。'
    ] },
    { id: 'relic', title: '🏺 遺物（各怪專屬的極稀有裝備）', keys: ['遺物', 'relic', '遺物收集冊'], lines: [
      '<b>每隻怪物各有一件專屬遺物</b>，擊殺時 <b>0.0001%</b>（百萬分之一）機率掉落——搜怪物名，該怪的掉落表就會列出那件遺物',
      '機率<b>會吃掉落倍率</b>：席琳的世界 <b>×3</b>、瘋狂的席琳世界 <b>×5</b>、恩賜怪 <b>×10</b>',
      '遺物<b>無法強化</b>，也<b>不會</b>帶祝福／詛咒、屬性／遠古詞綴或席琳套裝效果——數值永遠固定',
      '<b>第二種取得途徑：潘朵拉黑市的「遺物布告欄」</b>——在黑市的收購輸入框打「遺物」，花 <b>100 顆龍之鑽石</b>指定武器／防具／飾品類，'
      + '系統會挑一件<b>你目前沒有的</b>遺物並開出 3 樣委託材料，交齊即可拿到（3 個欄位共用、每欄完成或取消後冷卻 24 小時）。玩法詳見小百科「遺物市場」分頁',
      '遺物本身不會出現在黑市的一般陳列商品裡；能給哪些職業用，以裝備卡上標示的職業為準',
      '取得任何遺物會登錄「<b>遺物收集冊</b>」（遊戲內「收藏」面板第 4 本；進度依一般／經典兩種模式各自一份、與倉庫同規則；只記錄進度、無全收集加成）',
      '自動賣出<b>預設保護遺物</b>不賣（可在自動賣出設定關閉；對單件設「永遠販賣」則照賣）'
    ] }
  ];
  var SPECIAL_KEYS = SPECIAL_BLOCKS.reduce(function (a, b) { return a.concat(b.keys); }, []);
  var SPECIAL_BY_ID = {}; SPECIAL_BLOCKS.forEach(function (b) { SPECIAL_BY_ID[b.id] = b; });
  function matchSpecialId(q) {
    if (!q) return null;
    // 雙向比對:關鍵字含查詢字(搜「席琳」中「席琳結晶」)或查詢字含關鍵字(搜「屬性萬能藥」中「萬能藥」)都算命中
    for (var i = 0; i < SPECIAL_BLOCKS.length; i++) { var b = SPECIAL_BLOCKS[i]; for (var j = 0; j < b.keys.length; j++) { var k = b.keys[j].toLowerCase(); if (k.indexOf(q) >= 0 || q.indexOf(k) >= 0) return b.id; } }
    return null;
  }
  function matchesSpecial(q) { return matchSpecialId(q) !== null; }
  function specialPanelHTML() {
    var body = SPECIAL_BLOCKS.map(function (b) {
      return '<details class="m-dex-sp-item" data-spid="' + b.id + '"><summary class="m-dex-sp-h">' + b.title + '</summary>' +
        '<ul>' + b.lines.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul></details>';
    }).join('');
    return '<details id="m-dex-special">' +
      '<summary><span class="m-dex-sp-label">📋 全域特殊掉落規則（依條件觸發，不列在各怪掉落表內）</span></summary>' +
      '<div class="m-dex-sp-body">' + body + '</div>' +
      '</details>';
  }

  // ----- 搜尋面板 ---------------------------------------------------------
  function buildModal() {
    if (document.getElementById('m-dex-modal')) return;
    var m = document.createElement('div');
    m.id = 'm-dex-modal';
    m.innerHTML =
      '<div id="m-dex-card-wrap">' +
        '<div id="m-dex-head">' +
          '<span id="m-dex-inwrap">' +
            '<input id="m-dex-input" type="text" placeholder="搜尋 怪物 / 地圖 / 掉落物 / 物品…" autocomplete="off">' +
            '<button id="m-dex-clear" type="button" title="清除" aria-label="清除">✕</button>' +
          '</span>' +
          '<button id="m-dex-close" type="button" title="關閉">✕</button>' +
        '</div>' +
        '<div id="m-dex-sherine-row"><label for="m-dex-mode">掉落率模式</label>' +
          '<select id="m-dex-mode"><option value="1">一般模式</option><option value="3">席琳的世界（×3）</option><option value="5">瘋狂的席琳世界（×5）</option></select></div>' +
        '<div id="m-dex-results"><div class="m-dex-hint">輸入 怪物名 / 地圖 / 掉落物 開始搜尋；搜物品名可直接點看詳情</div></div>' +
        specialPanelHTML() +
      '</div>' +
      '<div id="m-dex-itempop"><div id="m-dex-itempop-card"><button id="m-dex-itempop-close" type="button" title="關閉" aria-label="關閉">✕</button><div id="m-dex-itempop-body"></div></div></div>';
    document.body.appendChild(m);
    document.getElementById('m-dex-input').addEventListener('input', debouncedSearch);
    document.getElementById('m-dex-mode').addEventListener('change', doSearch);
    document.getElementById('m-dex-close').addEventListener('click', userCloseTop);
    document.getElementById('m-dex-clear').addEventListener('click', function () {
      var i = document.getElementById('m-dex-input');
      i.value = ''; doSearch(); i.focus();
    });
    // 點「出沒地圖」→ 查該圖所有怪;點「掉落物」→ 查所有會掉這件的怪。事件委派,結果重繪也持續有效。
    document.getElementById('m-dex-results').addEventListener('click', function (e) {
      if (!e.target.closest) return;
      var iname = e.target.closest('.m-dex-iname');
      if (iname) { openItemPop(iname.getAttribute('data-id')); return; }   // 點物品名 → 看詳情(數值/圖片/掉落來源)
      var link = e.target.closest('.m-dex-maplink');   // 點出沒地圖 → 查該圖的怪
      if (!link) return;
      var i = document.getElementById('m-dex-input');
      i.value = link.getAttribute('data-map') || '';
      doSearch();
      var r = document.getElementById('m-dex-results'); if (r) r.scrollTop = 0;
    });
    m.addEventListener('click', function (e) { if (e.target === m) userCloseTop(); });   // 點背景關閉
    document.getElementById('m-dex-itempop-close').addEventListener('click', userCloseTop);
    document.getElementById('m-dex-itempop').addEventListener('click', function (e) { if (e.target.id === 'm-dex-itempop') userCloseTop(); });   // 點彈窗背景關閉
    // 通用跨頁委派:「查掉落」鈕(.m-dex-pop-search,data-item) + 任何「名字連結」([data-dexq]) → gotoDex(模態連模態、網址連網址)。小百科/掉落查詢頁皆可用。
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.m-dex-pop-search,[data-dexq]') : null;
      if (!b) return;
      gotoDex({ q: b.getAttribute('data-dexq') || b.getAttribute('data-item') || '' });
    });
    // 📚 統一搜尋:點「小百科相關內容」列 → 前往小百科開同字搜尋(gotoWiki 會關本模態/獨立頁走網址)
    document.addEventListener('click', function (e) {
      var w = e.target.closest ? e.target.closest('.m-dex-wikihit') : null;
      if (!w || !window.AFK_WIKI_API || !AFK_WIKI_API.goto) return;
      AFK_WIKI_API.goto({ q: w.getAttribute('data-q') || '' });
    });
  }
  // adopt===true:接手來源模態(小百科)交出的歷史層、不另壓(跨頁切換用,避免返回鍵殘留)。
  //   嚴格比對 true:按鈕 onclick 會把 MouseEvent 當參數傳進來,不可當 adopt
  function openModal(adopt) {
    var m = document.getElementById('m-dex-modal'); if (!m) return;
    var wasOpen = m.classList.contains('open');
    m.classList.add('open');
    var i = document.getElementById('m-dex-input'); if (i) i.focus();
    if (wasOpen || m.getAttribute('data-standalone')) return;
    if (adopt === true && window.AFK_NAV) _hModal = AFK_NAV.claim(_hideModal);
    if (!_hModal) _pushNav();
  }
  function closeModal() { if (_isModalClosable()) userCloseTop(); }   // 一律走 userCloseTop:直接 remove('open') 會留下沒人認領的歷史格

  // ----- CSS --------------------------------------------------------------
  function injectCSS() {
    if (document.getElementById('m-dex-style')) return;
    var css = [
      '#main-menu .m-dex-entry-row{display:flex;gap:8px;align-items:stretch;justify-content:center;width:100%;max-width:18rem;margin:0 auto;}',   /* 整列總寬對齊原生首頁按鈕 w-72(18rem);主按鈕 flex 撐滿、扣掉 ↗ 鈕 */
      '#main-menu .m-dex-entry-row > button{width:auto !important;max-width:none !important;}',
      '#main-menu .m-dex-entry-main{flex:1 1 auto;}',
      '#main-menu .m-dex-entry-newtab{flex:0 0 auto;font-size:1.4rem;line-height:1;padding-left:16px;padding-right:16px;}',
      '#m-standalone-nav{position:fixed;top:var(--orig-bar-h,0px);left:0;right:0;height:46px;z-index:1001;display:flex;align-items:center;gap:6px;padding:0 10px;background:#0b1220;border-bottom:1px solid #334155;font-family:system-ui,"Segoe UI",sans-serif;}',
      '#m-standalone-nav a{color:#cbd5e1;text-decoration:none;font-size:14px;font-weight:bold;padding:7px 12px;border-radius:8px;border:1px solid transparent;white-space:nowrap;}',
      '#m-standalone-nav a:hover{background:#1e293b;}',
      '#m-standalone-nav a.on{background:#1e293b;color:#fcd34d;border-color:#475569;}',
      '#m-dex-modal{display:none;position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:1000;background:rgba(2,6,23,0.82);align-items:flex-start;justify-content:center;padding:20px 10px;}',
      '#m-dex-modal.open{display:flex;}',
      '#m-dex-modal[data-standalone]{padding-top:58px;}',
      '#m-dex-card-wrap{width:min(680px,96vw);max-height:calc((100vh - var(--orig-bar-h,0px)) * .92);max-height:calc(100dvh - var(--orig-bar-h,0px) - 40px);display:flex;flex-direction:column;background:#0f172a;border:1px solid #334155;border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.6);overflow:hidden;font-family:system-ui,"Segoe UI",sans-serif;}',
      '#m-dex-modal[data-standalone] #m-dex-card-wrap{max-height:calc(100dvh - var(--orig-bar-h,0px) - 78px);}',   /* 獨立頁:頂部 58px 給導覽列+底部 20px,卡片高度要扣掉,否則最底的「全域特殊掉落規則」會被切掉 */
      '#m-dex-modal[data-standalone] #m-dex-itempop{top:58px;}',   /* 獨立頁:物品詳情彈窗在 modal 的堆疊脈絡內(z 低於頂部導覽列),整個下移 58px 才不會被導覽列蓋住上緣 */
      '#m-dex-modal[data-standalone] #m-dex-itempop-card{max-height:calc(100dvh - var(--orig-bar-h,0px) - 110px);}',
      '#m-dex-head{display:flex;gap:8px;padding:12px;border-bottom:1px solid #1e293b;flex:0 0 auto;}',
      '#m-dex-inwrap{position:relative;flex:1 1 auto;min-width:0;display:flex;}',
      '#m-dex-input{flex:1 1 auto;min-width:0;background:#1e293b;border:1px solid #334155;color:#e2e8f0;border-radius:8px;padding:10px 40px 10px 12px;font-size:16px;outline:none;font-family:inherit;}',   /* 📱 ≥16px:iOS 對更小的輸入框聚焦時會自動放大整頁且縮不回來 */
      '#m-dex-input:focus{border-color:#eab308;}',
      '#m-dex-clear{display:none;position:absolute;right:6px;top:50%;transform:translateY(-50%);width:26px;height:26px;border:none;background:#475569;color:#e2e8f0;border-radius:50%;font-size:12px;line-height:1;cursor:pointer;padding:0;}',
      '#m-dex-clear.show{display:block;}',
      '#m-dex-clear:active{background:#64748b;}',
      '#m-dex-close{flex:0 0 auto;width:42px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;border-radius:8px;font-size:16px;cursor:pointer;font-family:inherit;}',
      '#m-dex-close:active{background:#334155;}',
      '#m-dex-sherine-row{display:flex;align-items:center;gap:8px;padding:9px 14px;color:#cbd5e1;font-size:14px;border-bottom:1px solid #1e293b;flex:0 0 auto;}',
      '#m-dex-sherine-row label{flex:0 0 auto;}',
      '#m-dex-mode{background:#1e293b;border:1px solid #334155;color:#e2e8f0;border-radius:6px;padding:4px 8px;font-size:14px;font-family:inherit;outline:none;cursor:pointer;}',
      '#m-dex-results{flex:1 1 auto;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px;}',
      '.m-dex-hint{color:#94a3b8;text-align:center;padding:22px 8px;font-size:14px;line-height:1.6;}',
      '.m-dex-card{background:#111c30;border:1px solid #334155;border-radius:10px;padding:12px;}',
      '.m-dex-name{font-size:16px;font-weight:bold;color:#fff;margin-bottom:8px;}',
      '.m-dex-hl{background:#fde047;color:#1e293b;border-radius:3px;padding:0 2px;font-weight:bold;}',
      '.m-dex-tag{font-size:11px;font-weight:bold;padding:1px 6px;border-radius:6px;margin-left:6px;vertical-align:middle;}',
      '.tag-boss{background:#7f1d1d;color:#fecaca;}',
      '.tag-hard{background:#1e3a5f;color:#bfdbfe;}',
      '.m-dex-stats{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px;color:#cbd5e1;margin-bottom:6px;}',
      '.m-dex-stat b{color:#94a3b8;font-weight:normal;margin-right:2px;}',
      '.m-dex-sub{font-size:12px;color:#fcd34d;font-weight:bold;margin:8px 0 3px;}',
      '.m-dex-maps{font-size:13px;color:#e2e8f0;line-height:1.6;}',
      '.m-dex-droptag{font-size:11px;color:#fca5a5;background:#3b1d2a;border:1px solid #7f3a4a;border-radius:4px;padding:0 5px;margin-left:2px;white-space:nowrap;}',
      '.m-dex-maplink{color:#7dd3fc;text-decoration:underline;cursor:pointer;}',
      '.m-dex-hidden-entry{color:#94a3b8;font-size:11px;}',   // 隱藏地圖進入方式註記(暗色小字)
      '.m-dex-maplink:active{color:#38bdf8;}',
      /* 掉落物:點名稱=看詳情(慣例:點物品就是看它);查掉落來源的按鈕收進詳情卡裡。 */
      '.m-dex-iname{color:#7dd3fc;text-decoration:underline;cursor:pointer;}',
      '.m-dex-iname:active{color:#38bdf8;}',
      '.m-dex-imatch-h{color:#fcd34d;font-weight:bold;font-size:13.5px;margin-bottom:6px;}',
      '.m-dex-wikihit{color:#cbd5e1;font-size:13.5px;padding:5px 6px;border-radius:6px;cursor:pointer;}',
      '.m-dex-wikihit:hover{background:#1e293b;color:#fcd34d;}',
      '.m-dex-imatch{font-size:13.5px;line-height:1.9;color:#64748b;}',
      '#m-dex-itempop{display:none;position:absolute;inset:0;z-index:1002;background:rgba(2,6,23,.66);align-items:center;justify-content:center;padding:24px 14px;}',
      '#m-dex-itempop.open{display:flex;}',
      '#m-dex-itempop-card{position:relative;width:min(420px,94vw);max-height:calc((100vh - var(--orig-bar-h,0px)) * .84);overflow-y:auto;background:#0f172a;border:1px solid #475569;border-radius:12px;padding:16px;box-shadow:0 16px 50px rgba(0,0,0,.6);}',
      '#m-dex-itempop-close{position:absolute;top:8px;right:8px;width:30px;height:30px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;border-radius:8px;cursor:pointer;font-size:14px;line-height:1;}',
      '#m-dex-itempop-close:active{background:#334155;}',
      '.m-dex-ihead{display:flex;align-items:center;gap:12px;margin-bottom:10px;padding-right:34px;}',
      '.m-dex-iimg{width:56px;height:56px;object-fit:contain;background:#1e293b;border:1px solid #334155;border-radius:8px;flex:0 0 auto;}',
      '.m-dex-iname-big{font-size:17px;font-weight:bold;color:#fff;}',
      '.m-dex-itable{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:8px;}',
      '.m-dex-itable td{padding:4px 6px;border-bottom:1px solid #1e293b;color:#e2e8f0;vertical-align:top;}',
      '.m-dex-ik{color:#94a3b8;white-space:nowrap;width:1%;}',
      '.m-dex-idesc{font-size:12.5px;color:#cbd5e1;line-height:1.6;background:#111c30;border:1px solid #1e293b;border-radius:8px;padding:9px 11px;}',
      '.m-dex-craft{margin-top:10px;background:#111c30;border:1px solid #1e293b;border-radius:8px;padding:9px 11px;font-size:12.5px;line-height:1.55;}',
      '.m-dex-craft-h{color:#fcd34d;font-weight:bold;margin-bottom:3px;}',
      '.m-dex-craft-where{color:#e2e8f0;}',
      '.m-dex-craft-mats{color:#94a3b8;}',
      '.m-dex-pop-search{margin-top:12px;width:100%;border:1px solid #334155;background:#1e293b;color:#7dd3fc;border-radius:8px;padding:11px;font-size:13.5px;font-weight:bold;cursor:pointer;font-family:inherit;}',
      '.m-dex-pop-search:active{background:#334155;}',
      '.m-dexlink{color:#7dd3fc;cursor:pointer;border-bottom:1px dotted #38bdf8;}',   // 🔗 通用「名字 → 跳掉落查詢搜尋」inline 連結(配 data-dexq);小百科/掉落查詢共用(dex CSS 全頁可見)
      '.m-dexlink:active{color:#bae6fd;}',
      '.m-dex-nodrop{font-size:13px;color:#64748b;}',
      '.m-dex-drops{width:100%;border-collapse:collapse;font-size:13px;}',
      '.m-dex-drops td{padding:3px 4px;border-bottom:1px solid #1e293b;color:#e2e8f0;}',
      '.m-dex-pct{text-align:right;color:#fcd34d;white-space:nowrap;width:1%;}',
      '.m-dex-clsname{font-size:11.5px;color:#cbd5e1;margin:0 7px 0 2px;vertical-align:middle;}',   // 職業 logo 後面補的職業名(見 withClassNames)
      '#m-dex-special{flex:0 0 auto;border-top:1px solid #1e293b;}',
      '#m-dex-special > summary{padding:10px 14px;color:#fcd34d;font-size:12.5px;font-weight:bold;cursor:pointer;list-style:none;user-select:none;}',
      '.m-dex-sp-label{text-decoration:underline;}',   /* 標題加底線,看起來像可點(展開/收合) */
      '#m-dex-special > summary::-webkit-details-marker{display:none;}',
      '#m-dex-special > summary::before{content:"▸ ";color:#94a3b8;}',
      '#m-dex-special[open] > summary::before{content:"▾ ";}',
      '#m-dex-special > summary:hover{color:#fde047;}',
      '.m-dex-sp-body{max-height:42vh;overflow-y:auto;padding:6px 12px 12px;}',
      '.m-dex-sp-item{margin-top:6px;border:1px solid #1e293b;border-radius:7px;background:#0f1a2e;overflow:hidden;}',
      '.m-dex-sp-item > summary.m-dex-sp-h{font-size:13px;font-weight:bold;color:#e2e8f0;padding:7px 10px;cursor:pointer;list-style:none;user-select:none;}',
      '.m-dex-sp-item > summary::-webkit-details-marker{display:none;}',
      '.m-dex-sp-item > summary.m-dex-sp-h::before{content:"▸ ";color:#64748b;}',
      '.m-dex-sp-item[open] > summary.m-dex-sp-h::before{content:"▾ ";}',
      '.m-dex-sp-item > summary.m-dex-sp-h:hover{color:#fde047;}',
      '.m-dex-sp-item.m-dex-sp-hit{border-color:#fcd34d;box-shadow:0 0 0 1px rgba(252,211,77,.35);}',
      '.m-dex-sp-item ul{margin:0;padding:0 12px 9px 28px;list-style:disc;}',
      '.m-dex-sp-item li{font-size:12px;color:#94a3b8;line-height:1.55;margin:1px 0;}',
      '.m-dex-sp-item b{color:#cbd5e1;}'
    ].join('\n');
    var s = document.createElement('style');
    s.id = 'm-dex-style';
    s.textContent = css;
    document.head.appendChild(s);
  }
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-dex.js]', e);
    }

    // ── [M3.3 整併區段：afk-training.js] ─────────────────────────────────────
    try {
/*
 * afk-training.js — 木人場外掛
 *
 * 在遊戲「⚙️ 自動化」面板加一顆「🥊 木人場」入口。進去後：
 *  - 選 1~5 隻怪（每隻可不同，預設第 1 格妖魔 orc），用 select+input 篩選挑選。
 *  - 可選「世界模式」（一般／席琳的世界／瘋狂的席琳世界）：重用原作 applySherineBuff 對訓練怪
 *    套用席琳強度（AC/MR/命中/減傷＋怪傷×2/×3 旗標），數值永遠與遊戲一致、作者改倍率自動跟上。
 *  - 可勾「召喚骷髏」：死靈之書的骷髏只在「擊殺」時喚起，而木人場的怪打不死＝永遠沒有擊殺 → 不補這一手
 *    就永遠量不到骷髏的輸出。做法是缺額時呼叫原作的 necroBookOnKill（走原本那條路，不自己造骷髏）。
 *  - 怪打不死、玩家/傭兵/寵物/召喚物/城堡護衛也都打不死，跑「真實戰鬥」量輸出。
 *  - 旁邊 HUD 兩個檢視：「👥 來源」＝玩家／每個傭兵／每隻寵物／每種召喚物 各自的 DPS 長條圖，
 *    「🎯 目標」＝打在每隻訓練怪身上的 DPS；上方永遠是總 DPS（平均與近 10 秒即時）。
 *  - 「重新計算」＝重算角色數值(calcStats)＋重置怪＋DPS 歸零。
 *
 * 隊員（玩家/傭兵/寵物/召喚物/城堡護衛）打不死的做法：**不灌血量**，在會致死的那一步之前把 HP 補回牠自己的
 * 真實上限（見 HP_GUARDS）。灌大的血量會讓「跟血量掛勾」的機制算出荒謬結果，滿血則是合法狀態。
 *
 * 原理（一招同時做到打不死＋全傷害涵蓋）：訓練怪血量設成天文數字，每個 tick 結束量牠
 * 掉了多少血＝這拍受到的總傷害，再補回去。因為所有傷害（普攻/法術/連射/出血中毒/傭兵/
 * 反擊…）最終都是扣怪的 curHp，只量血量變化就涵蓋全部來源，免去逐一 hook 數十個扣血點。
 * 即死類特效會直接 killMob → 故另外包 killMob 在木人場內攔截復活。
 *
 * 來源拆帳：核心 js/03 本來就把傷害分成 玩家／每個傭兵／寵物總桶／召喚總桶（本圖效率統計用），
 * 每拍取這四類的增量即可；寵物與召喚要再拆成「每種」，則借核心仇恨制的 threatWrap（每個實體
 * 的一次攻擊各自包一個快照視窗）逐實體量。兩邊對不起來的殘量進「其他」列，確保各列相加＝總傷害。
 *
 * 全部 monkey-patch 全域函式、不動 index.html 遊戲碼。原作者更新只需把 <script> 貼回。
 */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('training')) return;   // 🎚️ 外掛開關:關掉就透明放行原版行為

  // ---- 依賴檢查（缺了優雅降級，不弄壞遊戲） --------------------------------
  // 注意：mapState/DB/state/player/TICK_MS 在 index.html 是 let/const，不會掛上 window（只有 var/function 會），
  // 但裸名可跨 script 存取（共用全域語彙環境）；故資料全域一律用裸名，被包裝的函式才用 window.*
  function ready() {
    return typeof mapState !== 'undefined' && typeof DB !== 'undefined' && DB.mobs &&
      typeof uid === 'function' && typeof newMobStatus === 'function' &&
      typeof renderMobs === 'function' && typeof tick === 'function' &&
      typeof killMob === 'function' && typeof killPlayer === 'function' &&
      typeof calcStats === 'function';
  }

  var TRAIN_MAP = 'afk_dummy';       // 獨立 map id：不可用 'training'——那是原作既有的新手地圖「新兵修練場」(有怪池)，會撞號
  var TRAIN_BG = 'assets/area/1920x1080/新兵修練場.jpg';   // 木人場固定背景（主題相符；用上游現行 1920x1080 版，資產可純鏡像）
  // 訓練怪的天文血量。這是量測本身的地基，不能拿掉：怪一旦會在拍中被打死，(a) 溢殺的傷害會被核心
  // 的歸因夾成 0（那正是野外 DPS 不準的主因），(b) 我方把牠救回來時核心那一段視窗會反過來算成 0 傷害，
  // 來源拆帳整段消失。⚠️ 代價要知道：怪身上「看最大 HP 百分比」的機制會失真——已知有
  // 遺物即死 proc 的 hpBelow（低於 N% 才觸發）與 隱蔽的死亡草葉 instakillFull（滿血才觸發），
  // 以及頭目每 5 秒回最大 HP 的 0.5~2.5%（後者已在 processMobStatusTick 包裝處理掉）。
  // 隊伍那一側（玩家/傭兵/寵物/召喚物）刻意不用這招，改成「判定前補到真實上限」，見 HP_GUARDS。
  var TRAIN_HP = 1e9;
  var DEFAULT_MOB = 'orc';           // 妖魔
  var WINDOW_TICKS = 100;            // 即時 DPS 視窗 = 100 tick = 10 秒
  var HUD_W = 268;                   // HUD 寬度（要塞得下長條圖的 名稱／長條／數字 三欄;名稱欄要放得下「夥伴·小黑 Lv.30」這種長度）
  var SLOTS_KEY = 'afk_training_slots';
  var POS_KEY = 'afk_training_hudpos';   // HUD 拖曳後的位置記憶
  var MODE_KEY = 'afk_training_mode';    // 世界模式記憶（各存檔位各一組，同 slots）
  var NOMP_KEY = 'afk_training_nomp';    // 「MP 不消耗」記憶（同上）
  var SKELE_KEY = 'afk_training_skele';  // 「召喚骷髏」記憶（同上）
  var VIEW_KEY = 'afk_training_hudview'; // HUD 檢視分頁記憶（來源／目標）
  // 來源分類的排序與顏色：顏色沿用原版「本圖效率統計」那張圖，兩邊看起來才是同一套東西
  var SRC_ORD = { player: 0, ally: 1, pet: 2, summon: 3, other: 4 };
  var SRC_COLOR = { player: '#38bdf8', ally: '#fbbf24', pet: '#4ade80', summon: '#c084fc', other: '#94a3b8' };

  var slots = [DEFAULT_MOB, null, null, null, null];   // 各格選的怪 id  （無 active 旗標：是否在木人場一律以 inTrain()＝map===TRAIN_MAP 判斷）
  var worldMode = 'normal';              // 'normal' | 'sherine' | 'mad'（席琳／瘋狂席琳強度）
  // MP 不消耗（玩家／傭兵／寵物一起，三者一致）。預設關＝測到的是真實消耗下的輸出；
  // 勾起來才是「無限藍」的爆發上限，適合純比裝備／比寵物。
  // ⚠ 核心沒有「擊殺回魔」這回事（查過 killMob：跟擊殺有關的回復只有遺物頭盔的 killHealHp，回 HP 不回 MP）。
  //   野外撐得住是因為「怪死掉到下一隻出現之間沒目標＝不放招，自然回魔照跑」＋升級補滿；
  //   木人場一直有目標所以淨消耗快得多。故補 MP 只能是明確的選項，不能假裝在模擬野外。
  var noMp = false;
  // 🦴 召喚骷髏（死靈之書）。骷髏是「擊殺時喚起」的，而木人場的怪打不死＝一次擊殺都不會發生 → 不勾就
  // 永遠看不到骷髏、也就量不到牠的輸出。勾了之後在缺額時直接呼叫原作的 necroBookOnKill：喚不喚得起來、
  // 階級、上限、傷害全部仍由核心決定（我們不自己造骷髏，作者改設計自動跟上）。離場時只收回「在木人場
  // 多召出來的那幾隻」，進場前就跟著的留著——木人場的產物不外溢到野外。
  var skele = false;
  var skeleBefore = null;            // 進場前既有骷髏的 uid 集合（離場時據此分辨哪些是木人場召的）
  var backup = null;                 // 進場前的狀態（離場還原用）
  var dps = null;                    // { startTick, perUid:{uid:累計傷害}, window:[每tick總傷害] }
  var src = null;                    // 來源拆帳 { cum:{key:{name,kind,dmg}}, window:[{key:每tick傷害}] }
  var srcSnap = null;                // 開拍前核心 _dps 各桶讀數（收拍取增量）
  var entTick = null;                // 這拍 threatWrap/summonTick 逐實體量到的傷害 {key:{name,kind,dmg}}
  var petUids = null;                // 這拍出戰寵物的 uid 集合（用來分辨實體是寵物還是召喚物）
  var midDrain = null;               // 這拍在「頭目回血前」就先收走的傷害 {uid:量}（見 processMobStatusTick 包裝）
  var hudView = 'src';               // 'src'（來源）｜'mob'（目標）
  var hudTickAcc = 0;                // HUD 更新節流計數
  var MOB_OPTS = null;               // [{id,n,lv}] 排序後的怪清單

  function tickMs() { return (typeof TICK_MS !== 'undefined') ? TICK_MS : 100; }

  // ---- 怪物選項清單（依等級、名稱排序） -----------------------------------
  function buildMobOpts() {
    MOB_OPTS = Object.keys(DB.mobs).map(function (id) {
      var d = DB.mobs[id];
      return { id: id, n: d.n || id, lv: d.lv || 0 };
    }).sort(function (a, b) { return (a.lv - b.lv) || a.n.localeCompare(b.n, 'zh-Hant'); });
  }

  // 🔒 木人場效果的「唯一判準」：純看人在不在木人場假地圖（mapState.current === TRAIN_MAP）。**零旗標、唯一真實來源就是地圖**。
  //    一旦玩家用遊戲自身的回村/地圖選單離開（mapState.current 變了），inTrain() 立即為 false，
  //    所有效果（玩家不死/怪不死/不出怪/換背景）同時失效 → 絕對不可能外溢到一般地圖（正常圖 id 永遠不是 afk_dummy）。
  function inTrain() { return typeof mapState !== 'undefined' && mapState && mapState.current === TRAIN_MAP; }
  function hudShown() { var h = document.getElementById('m-train-hud'); return !!h && h.style.display !== 'none'; }   // 取代 active 旗標當「有沒有訓練 session 要收尾」的判斷(純看 HUD 是否還開著)

  // 收尾木人場模式（不導頁）：清掉殘留的 _train 假怪、收 HUD。供「玩家自行離開木人場地圖」時自動呼叫。
  function deactivate() {
    if (typeof mapState !== 'undefined' && mapState.mobs) {
      for (var i = 0; i < mapState.mobs.length; i++) { if (mapState.mobs[i] && mapState.mobs[i]._train) mapState.mobs[i] = null; }
    }
    dismissExtraSkeletons();
    skeleBefore = null;
    closeHud();
  }

  // ---- DPS 量測：包住 tick ------------------------------------------------
  var _origTick = window.tick;
  window.tick = function () {
    // 玩家沒按「離開」、改用遊戲自身回村/地圖選單離開木人場 → 自動收尾（避免 HUD 殘留;假怪 changeMap 已清）
    if (!inTrain() && hudShown()) deactivate();
    if (!inTrain()) return _origTick.apply(this, arguments);
    // 開拍前：把訓練怪補滿，記下基準（以 uid 為 key，避免死亡輸送帶換格錯亂）
    var before = {};
    var i, m, mobs = mapState.mobs;
    for (i = 0; i < mobs.length; i++) {
      m = mobs[i];
      if (m && m._train) { m.curHp = TRAIN_HP; m._dead = false; before[m.uid] = TRAIN_HP; }
    }
    var allies = (player && player.allies) || [];
    srcTickBegin();
    midDrain = {};
    _origTick.apply(this, arguments);
    // 收拍後：量每隻掉血＝這拍受到的傷害，累計後補回
    var tickTotal = 0;
    mobs = mapState.mobs;
    for (i = 0; i < mobs.length; i++) {
      m = mobs[i];
      if (m && m._train) {
        var base = (before[m.uid] != null) ? before[m.uid] : TRAIN_HP;
        var drain = (base - m.curHp) + (midDrain[m.uid] || 0);   // 加回怪物階段開始前就先收走的那段（見 processMobStatusTick 包裝）
        if (drain > 0) { dps.perUid[m.uid] = (dps.perUid[m.uid] || 0) + drain; tickTotal += drain; }
        m.curHp = TRAIN_HP; m._dead = false;
        // 傷害飄字(09-vfx-render 的 _vfxQueueDmg)是「tick 結束後 flushTickRender 才取樣 curHp、用跨幀差反推傷害」。
        // 木人場已在這裡把 curHp 補回 TRAIN_HP→若不處理,flush 取樣到的差是 0、永遠不飄字(DPS 仍準,那是上面自己量的)。
        // 解法:把特效層基準 _vfxHp 墊成「補滿值＋這拍傷害」→ flush 取樣時 差值=這拍真實傷害 → 每拍跳一個總傷數字。
        m._vfxHp = TRAIN_HP + drain;
      }
    }
    dps.window.push(tickTotal);
    if (dps.window.length > WINDOW_TICKS) dps.window.shift();
    // 玩家打不死：收拍補滿（被打才會觸發反擊/居合，故不在開拍前補）
    if (player.hp < player.mhp) player.hp = player.mhp;
    player.dead = false;
    if (noMp && player.mp < player.mmp) player.mp = player.mmp;   // 「MP 不消耗」勾了才補（玩家/傭兵/寵物同一個開關，見 noMp）
    if (skele) keepSkeletons();
    // 🤝 傭兵收拍補滿（同玩家）：curHp/MP 回實際上限供顯示；清掉萬一殘留的倒地旗標與復活冷卻
    for (i = 0; i < allies.length; i++) { var _a = allies[i]; if (!_a) continue; _a.curHp = _a.mhp; if (noMp && _a.mp < _a.mmp) _a.mp = _a.mmp; if (_a._downed) { _a._downed = false; _a._reviveCd = 0; } }
    topUpMinions();
    srcTickCommit();
    if ((++hudTickAcc % 3) === 0) refreshHud();   // 節流：每 3 拍刷一次 HUD
  };

  // ---- 🛡️ 隊員（傭兵／寵物／召喚物／城堡護衛）在木人場打不死 ---------------------------
  //   做法：**不把血量灌大**，而是在「會扣血、可能致死的那一步」進去之前，先把該隊員的 HP 補回
  //   牠自己的真實上限；事後再補一道保險（萬一單一擊就超過滿血）。
  //   為什麼不灌大：血量一旦是天文數字，任何「跟血量掛勾」的機制都會算出荒謬結果——訓練怪那邊
  //   就實際踩過（頭目回血＝最大HP的 0.5~2.5%，血量灌到十億時一次回幾百萬直接補滿，把那一拍
  //   打進去的傷害整段抹掉、DPS 憑空少快兩成）。「滿血」是遊戲裡本來就存在的合法狀態，灌大的不是；
  //   之後上游再長出多少百分比血量、低血觸發的技能，都不會因為木人場而算錯。
  //   ⚠️ 補的是「自己的上限」還有另一個好處：寵物 HP 會被寫進共用桶(localStorage)、召喚物 HP 在
  //      玩家存檔裡，補到上限不管什麼時候被存到都無害。
  function petMax(p) { return (typeof window.petMhpEff === 'function') ? window.petMhpEff(p) : (p.mhp || 1); }
  function petMmp(p) { return (p.mmp || 0) + (((typeof window.petDerive === 'function' && window.petDerive(p)) || {}).mmpBonus || 0); }   // 含防具「精神」加成的有效 MP 上限（同 petsTick）
  function ownMax(e) { return e.mhp || 0; }
  // [核心函式名, 隊員在第幾個參數, 血量欄位, 上限算法]——怪物打到隊員的所有入口（含 DoT 與反射壁）
  var HP_GUARDS = [
    ['enemyAttackPet', 1, 'hp', petMax], ['applyMobMagicToPet', 2, 'hp', petMax],
    ['enemyAttackSummon', 1, 'hp', ownMax], ['applyMobMagicToSummon', 2, 'hp', ownMax],
    ['enemyAttackAlly', 1, 'curHp', ownMax], ['applyMobMagicToAlly', 2, 'curHp', ownMax],
    ['processAllyStatusTick', 0, 'curHp', ownMax], ['reflectWallOnDamage', 3, 'curHp', ownMax],
    ['enemyAttackGuard', 1, 'hp', ownMax], ['applyMobMagicToGuard', 2, 'hp', ownMax]   // 🏰 城堡護衛自成一套入口，不在寵物／召喚那幾支裡
  ];
  HP_GUARDS.forEach(function (g) {
    var name = g[0], at = g[1], hpKey = g[2], maxOf = g[3];
    var orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function () {
      var e = arguments[at], mx;
      if (!inTrain() || !e || typeof e !== 'object') return orig.apply(this, arguments);   // reflectWallOnDamage 打玩家時第 4 個參數是 null
      mx = maxOf(e);
      if (!(mx > 0)) return orig.apply(this, arguments);
      e[hpKey] = mx;
      // 補到滿血還是有可能被「單一擊就超過滿血」打倒（瘋狂席琳的高等怪對召喚物就會）。核心會就地
      // 標成倒地並寫一行戰鬥訊息——我們下一行就把牠扶起來，那行訊息是假的，會讓人以為還在一直死。
      // 死亡訊息是「標成倒地之後才寫的那一行」（其餘傷害訊息都在標記之前）→ 用這個時序把它濾掉，
      // 不必去比對訊息內容（上游改字也不會失效）。
      var r, prevLog = window.logCombat;
      if (typeof prevLog === 'function') window.logCombat = function () { if (e._downed) return; return prevLog.apply(this, arguments); };
      try { r = orig.apply(this, arguments); } finally { window.logCombat = prevLog; }
      if (e._downed) {
        e._downed = false; e._reviveCd = 0; e._diedAt = 0; e._animAct = null; e[hpKey] = mx;
        if (typeof window.renderSummonPanel === 'function') window.renderSummonPanel(true);   // 倒地那一瞬間核心已把面板畫成死掉的樣子，扶起來後要再畫一次
        if (typeof window.renderGuardPanel === 'function') window.renderGuardPanel(true);
        if (typeof window.renderSquadPanel === 'function') window.renderSquadPanel();
      }
      return r;
    };
  });
  // 寵物的持續傷害(_petStatusTick)是直接扣血、不經上面那些入口 → 倒地判定的唯一出口 _petDown 再補一道
  if (typeof window._petDown === 'function') {
    var _origPetDown = window._petDown;
    window._petDown = function (p) {
      if (inTrain() && p) { p.hp = petMax(p); return; }
      return _origPetDown.apply(this, arguments);
    };
  }
  // 護衛同理：_guardDown 是牠唯一的倒地出口（上面兩支打完會呼叫它），擋在這裡連「倒下了，30 秒後歸隊」
  // 那行訊息都不會寫出去
  if (typeof window._guardDown === 'function') {
    var _origGuardDown = window._guardDown;
    window._guardDown = function (s) {
      if (inTrain() && s) { s.hp = s.mhp || 1; return; }
      return _origGuardDown.apply(this, arguments);
    };
  }

  function petsOut() { return (typeof window.petsOutList === 'function') ? (window.petsOutList() || []) : []; }
  function eachSummon(fn) {
    var lists = [], i, j;
    if (typeof window.summonV2List === 'function') lists.push(window.summonV2List());          // 玩家的召喚術/造屍術/屬性精靈
    if (typeof window.necroSkeletonList === 'function') lists.push(window.necroSkeletonList()); // 死靈之書的骷髏
    var allies = (player && player.allies) || [];                                              // 傭兵各自的召喚物（不走 mercSummonList：它會濾掉倒地的，那正是要救起來的那些）
    for (i = 0; i < allies.length; i++) { if (allies[i] && allies[i].summon) lists.push([allies[i].summon]); }
    // 玩家迷魅(player.summon)不在此：核心設計上牠不進受害者池、本來就不會死
    for (i = 0; i < lists.length; i++) { var L = lists[i] || []; for (j = 0; j < L.length; j++) { if (L[j]) fn(L[j]); } }
  }
  // 收拍把寵物／召喚物補回上限：一來帶著倒地狀態走進木人場的也會被扶起來，二來血不會停在低點
  // （低血會去喝隊長的治癒藥水、缺貨還會自動買藥花金幣——在測 DPS 的地方不該發生）。
  function topUpMinions() {
    var outs = petsOut(), i, p, mx;
    for (i = 0; i < outs.length; i++) {
      p = outs[i]; if (!p) continue;
      if (p._downed) { p._downed = false; p._reviveCd = 0; p._animAct = null; p._statuses = window.newMobStatus(); }
      mx = petMax(p);
      if (p.hp < mx) p.hp = mx;
      if (noMp && p.mp < petMmp(p)) p.mp = petMmp(p);   // 「MP 不消耗」勾了才補（同玩家/傭兵）
    }
    eachSummon(function (s) {
      if (s._downed) { s._downed = false; s._diedAt = 0; s._animAct = null; }
      if ((s.mhp || 0) > 0 && s.hp < s.mhp) s.hp = s.mhp;
    });
    // 城堡護衛：帶著倒地狀態走進木人場的也扶起來（_reviveAt 是核心的 30 秒歸隊排程，一併清掉）
    var guards = (player && player.guardsV2) || [];
    for (i = 0; i < guards.length; i++) {
      var g = guards[i]; if (!g) continue;
      if (g._downed) { g._downed = false; g._diedAt = 0; g._reviveAt = 0; g._animAct = null; }
      if ((g.mhp || 0) > 0 && g.hp < g.mhp) g.hp = g.mhp;
    }
  }

  // ---- 🦴 召喚骷髏（死靈之書）：木人場沒有擊殺，缺額時替核心補一次「擊殺事件」 --------
  //   刻意呼叫核心的 necroBookOnKill 而不是自己 push 一隻骷髏：條件（有沒有裝書、學了沒、自動施放
  //   開了沒）、階級、上限、數值全部留在核心那一份，作者改設計時木人場自動跟上。
  function necroMax() { return (typeof NECRO_SKELETON_MAX !== 'undefined') ? NECRO_SKELETON_MAX : 6; }   // 頂層 const 不掛 window → 裸名讀
  function necroLive() {
    if (typeof window.necroSkeletonList !== 'function') return null;
    return window.necroSkeletonList().filter(function (s) { return s && !s._downed && (s.hp || 0) > 0; });
  }
  // 玩家或任一傭兵現在能不能靠死靈之書喚起骷髏（＝necroBookOnKill 會不會有動作）
  function necroReady() {
    if (typeof window.necroBookPassiveEnabled !== 'function' || typeof player === 'undefined' || !player) return false;
    if (window.necroBookPassiveEnabled(player)) return true;
    var allies = player.allies || [], i;
    for (i = 0; i < allies.length; i++) { if (allies[i] && window.necroBookPassiveEnabled(allies[i])) return true; }
    return false;
  }
  function keepSkeletons() {
    if (typeof window.necroBookOnKill !== 'function') return;
    var live = necroLive();
    if (!live || live.length >= necroMax()) return;
    if (!necroReady()) return;   // 沒書／沒學／沒開自動：先問過再呼叫，免得每拍白跑那段全隊回復
    var m = null, mobs = mapState.mobs, i;
    for (i = 0; i < mobs.length; i++) { if (mobs[i] && mobs[i]._train && mobs[i].race !== '建築') { m = mobs[i]; break; } }
    if (!m) return;   // 五格全選建築類：核心本來就不會因為打建築而喚起骷髏，這裡照樣不給
    window.necroBookOnKill(m);
  }
  // 收回「木人場召出來的」骷髏（進場前就跟著的留著）。離場與中途取消勾選都走這裡。
  function dismissExtraSkeletons() {
    // skeleBefore 是 null＝這不是一趟木人場（沒記到進場前的名單）→ 一隻都不能動：分不出誰是誰的時候
    // 全部清掉，會把玩家在野外辛苦召的骷髏一起收走。
    if (!skeleBefore || typeof window.necroSkeletonList !== 'function') return;
    var list = window.necroSkeletonList(), removed = 0, i, s;
    for (i = list.length - 1; i >= 0; i--) {
      s = list[i];
      if (!s || !skeleBefore[s.uid]) { list.splice(i, 1); removed++; }
    }
    if (removed && typeof window.renderSummonPanel === 'function') window.renderSummonPanel(true);
  }

  // ---- 📊 來源拆帳（玩家／每個傭兵／每種寵物·召喚物） ------------------------
  //   玩家與傭兵：核心 js/03 的 _dps 桶本來就逐傭兵分開記（原版「本圖效率統計」那張圖的資料源），
  //   每拍取增量即可，不必自己重做一套歸因。_dps 是 let 宣告→不在 window 上，用裸名讀。
  //   寵物與召喚：核心只有 pet／summon 兩個總桶 → 借 threatWrap／summonTick（每個實體的一次攻擊
  //   各自包一個快照視窗）逐實體量，再依名字併成「每種」一列。
  //   兩邊的差額（走不到上面兩條的來源，如寵物的中毒出血 DoT、幻術立方）進「其他」列——
  //   寧可有一列說不清楚，也不要讓各列相加對不上總 DPS。
  function coreDps() { return (typeof _dps !== 'undefined' && _dps) ? _dps : null; }
  function grow(now, before) { var d = (now || 0) - (before || 0); return d > 0 ? d : 0; }   // 中途被玩家按「重置」→ 桶歸零，增量以 0 計
  function resetSrc() { src = { cum: {}, window: [] }; srcSnap = null; entTick = null; }

  function srcTickBegin() {
    entTick = {}; petUids = {};
    var outs = petsOut(), i;
    for (i = 0; i < outs.length; i++) { if (outs[i] && outs[i].uid != null) petUids[outs[i].uid] = 1; }
    var c = coreDps();
    if (!c) { srcSnap = null; return; }
    var a = {}; for (var k in c.allies) a[k] = (c.allies[k] && c.allies[k].dmg) || 0;
    srcSnap = { player: c.player || 0, pet: c.pet || 0, summon: c.summon || 0, allies: a };
  }

  // 寵物**逐隻**分開（最多 4 隻、各自等級與裝備不同 → 木人場就是拿來看「哪隻打比較痛」的），
  // 召喚物則依名字併成**每種**（同種可能六七隻，一隻一列會把清單灌爆又無從分辨）。
  function petRowName(p) { return '夥伴·' + (p.name || p.form || '寵物') + ' Lv.' + (p.lv || 1); }
  function creditEnt(ent, amt) {
    if (!entTick || !ent || !(amt > 0)) return;
    var key, row;
    if (ent.uid != null && petUids && petUids[ent.uid]) {
      key = 'pet:' + ent.uid;
      row = entTick[key] || (entTick[key] = { name: petRowName(ent), kind: 'pet', dmg: 0 });
    } else {
      var form = ent.form || ent.n || '召喚物';
      key = 'sum:' + form;
      row = entTick[key] || (entTick[key] = { name: '召喚·' + form, kind: 'summon', dmg: 0 });
    }
    row.dmg += amt;
  }

  function srcTickCommit() {
    if (!src) return;
    var row = {};
    function seat(key, name, kind) {   // 佔一列（還沒有輸出也先列出來）
      var r = src.cum[key] || (src.cum[key] = { name: name, kind: kind, dmg: 0 });
      r.name = name;   // 傭兵改名／換人、寵物升級時名字跟著更新
      return r;
    }
    function put(key, name, kind, amt) {
      if (!(amt > 0)) return;
      row[key] = (row[key] || 0) + amt;
      seat(key, name, kind).dmg += amt;
    }
    var c = coreDps(), minion = 0, k, i;
    // 出戰的寵物一律先佔一列：沒打出傷害的那隻也要看得到（0 也是資訊），不能整列消失
    var outs = petsOut();
    for (i = 0; i < outs.length; i++) { if (outs[i] && outs[i].uid != null) seat('pet:' + outs[i].uid, petRowName(outs[i]), 'pet'); }
    if (c && srcSnap) {
      put('player', '玩家', 'player', grow(c.player, srcSnap.player));
      for (k in c.allies) {
        var rec = c.allies[k]; if (!rec) continue;
        put('ally:' + k, '傭兵·' + (rec.name || '傭兵'), 'ally', grow(rec.dmg, srcSnap.allies[k]));
      }
      minion = grow(c.pet, srcSnap.pet) + grow(c.summon, srcSnap.summon);
    }
    var entSum = 0;
    for (k in entTick) { entSum += entTick[k].dmg; put(k, entTick[k].name, entTick[k].kind, entTick[k].dmg); }
    put('other', '其他', 'other', minion - entSum);
    src.window.push(row);
    if (src.window.length > WINDOW_TICKS) src.window.shift();
  }

  // 逐實體量：包住核心「各實體攻擊各包一個仇恨快照視窗」的 threatWrap（寵物/召喚術/造屍術/精靈/骷髏/城堡護衛都走它）
  if (typeof window.threatWrap === 'function') {
    var _origThreatWrap = window.threatWrap;
    window.threatWrap = function (ent, fn) {
      if (!inTrain() || !entTick || typeof window._dpsSnap !== 'function') return _origThreatWrap.apply(this, arguments);
      var snap = window._dpsSnap();
      var r = _origThreatWrap.apply(this, arguments);
      creditEnt(ent, window._dpsDealt(snap));
      return r;
    };
  }
  // 舊制單體召喚（玩家迷魅／傭兵的召喚物）走 summonTick，沒有 threatWrap → 自己包一個視窗
  if (typeof window.summonTick === 'function') {
    var _origSummonTick = window.summonTick;
    window.summonTick = function (sm) {
      if (!inTrain() || !entTick || typeof window._dpsSnap !== 'function') return _origSummonTick.apply(this, arguments);
      var snap = window._dpsSnap();
      var r = _origSummonTick.apply(this, arguments);
      creditEnt(sm, window._dpsDealt(snap));
      return r;
    };
  }
  // ---- 🩹 別讓頭目的自我回血吃掉這拍的傷害：包住 processMobStatusTick ---------
  //   核心「頭目每 5 秒恢復最大 HP 的 0.5~2.5%」對訓練怪＝一次回幾百萬（血量是天文數字）→ 直接補滿，
  //   那一拍在此之前打進去的傷害就被抹平、收拍量不到（實測會整整少掉快兩成，且完全看不出來）。
  //   那段回血緊接在 processMobStatusTick 之後、且條件是「curHp < hp」→ 在這裡先把已掉的血收走並補滿，
  //   回血條件就不成立，一滴傷害都不會漏；收拍的量測再接手剩下的部分。
  //   ⚠️ 只對木人場假怪、且只在 midDrain 存在（＝木人場的那一拍）時動作，一般地圖完全不經過。
  if (typeof window.processMobStatusTick === 'function') {
    var _origProcessMobStatusTick = window.processMobStatusTick;
    window.processMobStatusTick = function (m) {
      var r = _origProcessMobStatusTick.apply(this, arguments);
      if (midDrain && m && m._train) {
        var d = TRAIN_HP - m.curHp;
        if (d > 0) { midDrain[m.uid] = (midDrain[m.uid] || 0) + d; m.curHp = TRAIN_HP; }
      }
      return r;
    };
  }

  // ---- 怪打不死：包住 killMob（順帶擋即死）；僅木人場假怪生效 ----------------
  var _origKillMob = window.killMob;
  window.killMob = function (idx) {
    if (inTrain()) {
      var m = mapState.mobs[idx];
      if (m && m._train) { m.curHp = TRAIN_HP; m._dead = false; return; }   // 不結算獎勵、不移除
    }
    return _origKillMob.apply(this, arguments);
  };

  // ---- 木人場不自動出怪：包住 spawnMob（我方怪直接造實例、不走它，故不受影響） ----
  if (typeof window.spawnMob === 'function') {
    var _origSpawnMob = window.spawnMob;
    window.spawnMob = function () {
      if (inTrain()) return;
      return _origSpawnMob.apply(this, arguments);
    };
  }

  // ---- 木人場禁止瞬移：包住 doTeleport（清空 mapState.mobs＝連訓練假怪一起清掉）與瞬移卷軸的 useItem。
  //   自動化的「遇BOSS自動逃離」與「自動瞬移找BOSS(傳送控制戒指)」都會在木人場成立——找BOSS那條的條件是
  //   「場上沒有BOSS就瞬移」，而訓練假怪多半不是BOSS → 進場沒幾秒就把假怪整批清光（看起來像怪被打死/消失），
  //   還會白吃卷軸（有勾自動購買就一直買）。原作的排除清單（村莊/攻城/純BOSS房/軍王之室/傲慢/裂痕/遺忘之島）
  //   認不得木人場這張外掛地圖，故在此擋掉：木人場本來就不需要換場。
  if (typeof window.doTeleport === 'function') {
    var _origDoTeleport = window.doTeleport;
    window.doTeleport = function () {
      if (inTrain()) return;
      return _origDoTeleport.apply(this, arguments);
    };
  }
  if (typeof window.useItem === 'function') {
    var _origUseItem = window.useItem;
    window.useItem = function (uidv) {
      if (inTrain() && player && player.inv) {
        var it = player.inv.find(function (i) { return i && i.uid === uidv; });
        if (it && it.id === 'scroll_teleport') return;   // 不消耗卷軸、不清場（自動與手動皆擋）
      }
      return _origUseItem.apply(this, arguments);
    };
  }
  // ---- 木人場禁止迷魅術：成功時原作直接把該怪從場上拿掉（mapState.mobs[idx]=null·js/07 mEff='charm'），
  //   不經 killMob → 繞過上面的「怪打不死」攔截，訓練怪會少一隻。迷魅術是手動技（type:'manual'），
  //   唯一入口是 manualCast；擋在這裡即可（不扣 MP、不變僕人）。
  if (typeof window.manualCast === 'function') {
    var _origManualCast = window.manualCast;
    window.manualCast = function (skId) {
      if (inTrain()) {
        var sk = (typeof DB !== 'undefined' && DB.skills) ? DB.skills[skId] : null;
        if (sk && sk.mEff === 'charm') {
          if (typeof window.logSys === 'function') window.logSys('<span class="text-amber-300">木人場內無法使用迷魅術（會把訓練用的怪帶走）。</span>');
          return;
        }
      }
      return _origManualCast.apply(this, arguments);
    };
  }

  // ---- 玩家打不死：包住 killPlayer。**只看地圖 mapState.current === TRAIN_MAP**（不靠 active 旗標）：
  //   最穩——人在木人場就絕不會死(連被秒殺也是),旗標若殘留也不影響;正常地圖 id 永遠不是 afk_dummy → 攔截絕不洩到一般遊戲(在外面照常會死)。
  var _origKillPlayer = window.killPlayer;
  window.killPlayer = function () {
    if (typeof mapState !== 'undefined' && mapState && mapState.current === TRAIN_MAP) {
      player.dead = false;
      player.hp = player.mhp;
      if (player.statuses) { player.statuses.poison = 0; player.statuses.burn = 0; player.statuses.scald = 0; player.statuses.bleed = 0; }
      return;
    }
    return _origKillPlayer.apply(this, arguments);
  };

  // ---- 木人場固定背景：包住 applyAreaBackground（它在每次 UI 更新都會跑，會洗掉 inline 背景） ----
  //   TRAIN_BG 是 1920×580 條狀圖 → 比照作者 area-fit 地圖：backgroundSize:contain + 加 area-fit class，
  //   怪物才會用「現在版本」的尺寸(填滿戰鬥區、腳齊底)。少了 area-fit 會退回舊的固定 224px 尺寸。
  if (typeof window.applyAreaBackground === 'function') {
    var _origApplyBg = window.applyAreaBackground;
    window.applyAreaBackground = function () {
      if (inTrain()) {
        var bv = document.getElementById('battle-view');
        if (bv) { bv.style.backgroundImage = 'url("' + TRAIN_BG + '")'; bv.style.backgroundSize = 'contain'; bv.classList.add('area-fit'); bv.classList.add('has-bg'); }   // area-fit→怪物用現在尺寸;boss 邊緣不裁的修正在 css/style.css(通用,非木人場特例)
        return;
      }
      return _origApplyBg.apply(this, arguments);
    };
  }

  // ---- 離場還原用：進場前真實 mapState 的全鍵快照(backup.ms),exitTraining 用它把 mapState 換回去。
  //   ⚠ 刻意「不」去包 saveGame：木人場是暫態地圖,就算存到 afk_dummy/假怪也無害——loadGame 會強制回村
  //   (setMapSelectors(回村)+changeMap(true) 整個重置地圖與怪),離線收益則由 js/offline.js(核心)偵測 afk_dummy 直接不結算。
  //   (包 saveGame 是高風險做法,曾把存檔寫壞成 Lv.1 null,故改走「不擋存檔+讀檔回村+離線略過」這條更安全的路。) ----
  var SAFE_MS = { current: 'town_kent', mobs: [null, null, null, null, null], targetIdx: -1, spawnAt: [null, null, null, null, null], forceBoss: false, suppressSiegeBoss: false };
  function swapAllKeys(target, src) {            // 用 src 的鍵完全覆蓋 target（含刪掉多出來的鍵）；離場還原用
    var k;
    for (k in target) { if (!(k in src)) delete target[k]; }
    for (k in src) target[k] = src[k];
  }

  // 出生序：核心 getTarget() 是「_born 最小＝在場上最久」的怪自動鎖定，缺這個欄位的怪一隻都選不上
  //   （比較是嚴格 <、bestBorn 初值 Infinity → 全員 Infinity 時回 null）→ 玩家與傭兵整場不出手，
  //   只剩持續傷害型增益與召喚物在打。跟核心 spawnMob 共用同一個全域序號。
  function nextBorn() {
    try { if (typeof _mobBornSeq !== 'undefined') return ++_mobBornSeq; } catch (e) { /* 核心沒這個全域→走下面的後備 */ }
    return ++bornFallback;
  }
  var bornFallback = 0;

  // ---- 造訓練怪 -----------------------------------------------------------
  function spawnTrainingMobs() {
    mapState.mobs = [null, null, null, null, null];
    // 選怪格 #1~#5 直接對應「畫面左→右」第 1~5 個位置:畫面渲染序是 [0,3,1,4,2](五怪前後排,見 js renderMobs),
    // 故把第 i 格的怪擺進 mobs[RENDER_ORDER[i]]。這樣 #2 不會跑到正中、選格編號=畫面位置、不跳來跳去。
    var RENDER_ORDER = [0, 3, 1, 4, 2];
    for (var i = 0; i < slots.length; i++) {
      var id = slots[i];
      if (!id || !DB.mobs[id]) continue;
      var base = DB.mobs[id];
      var inst = Object.assign({}, base, {
        hp: TRAIN_HP, curHp: TRAIN_HP, uid: window.uid(),
        _magCd: {}, justHit: false, st: window.newMobStatus(),
        _born: nextBorn(), _bornMs: Date.now(),   // 欄位對齊核心 spawnMob（_born 是自動鎖定目標的依據，見上）
        _train: true, _slotLabel: i
      });
      if (base.hard && typeof window.initHardSkin === 'function') window.initHardSkin(inst);
      mapState.mobs[RENDER_ORDER[i]] = inst;
    }
    applyWorldMode();
    mapState.targetIdx = -1;   // 不自己指定:設 -1 讓遊戲 getTarget() 自動瞄(挑 _born 最小的→選怪格 #1,同一般地圖挑最早出生的那隻)
    if (typeof window.renderMobs === 'function') window.renderMobs();
  }

  // ---- 世界模式（席琳／瘋狂席琳）強度：重用原作 applySherineBuff ----------------
  //   原作函式讀 player.sherineWorld / player.sherineMad 旗標 → 呼叫前暫時設成所選模式、
  //   finally 立刻還原（同步執行、中間不可能存檔）。數值單一事實來源在原作，作者改倍率自動跟上。
  //   恩賜（applySherineGrace）是隨機 ×10 事件，量測要穩定 → 刻意不套。
  function applyWorldMode() {
    if (worldMode === 'normal') return;
    if (typeof window.applySherineBuff !== 'function' || typeof player === 'undefined' || !player) return;
    var sw = player.sherineWorld, sm = player.sherineMad;
    player.sherineWorld = (worldMode === 'sherine');
    player.sherineMad = (worldMode === 'mad');
    try {
      for (var i = 0; i < mapState.mobs.length; i++) {
        var m = mapState.mobs[i];
        if (!m || !m._train) continue;
        window.applySherineBuff(i);
        m.hp = TRAIN_HP; m.curHp = TRAIN_HP;   // buff 會把 HP ×3/×5，統一回木人場天文血量
      }
    } finally {
      player.sherineWorld = sw; player.sherineMad = sm;
    }
  }

  // ---- 進入木人場 ---------------------------------------------------------
  function enterTraining() {
    if (!player || !player.cls) { alert('請先載入角色，再進木人場。'); return; }
    // 防重入：人已在木人場地圖上 → 只重擺怪+DPS歸零，絕不重抓 backup（避免把木人場狀態記成「進場前」）
    if (inTrain()) { if (!skele) dismissExtraSkeletons(); refillTeam(); spawnTrainingMobs(); resetDps(); closePicker(); openHud(); refreshHud(); return; }
    // 進場前：把整個 mapState 全鍵快照存起來（離場還原用，確保離開時換回真實狀態）
    var msSnap = {}; for (var bk in mapState) msSnap[bk] = mapState[bk];
    backup = { ms: msSnap };
    skeleBefore = {};   // 進場前就跟著的骷髏：離場時要留下來（在這裡記，才分得出哪幾隻是木人場召的）
    if (typeof window.necroSkeletonList === 'function') {
      window.necroSkeletonList().forEach(function (s) { if (s && s.uid != null) skeleBefore[s.uid] = 1; });
    }
    if (player.dead) { player.dead = false; player.hp = player.mhp; }
    mapState.current = TRAIN_MAP;   // ← 設了這個 inTrain() 就成立(零旗標)
    mapState.mobs = [null, null, null, null, null];
    mapState.spawnAt = [null, null, null, null, null];
    mapState.forceBoss = false;
    mapState.suppressSiegeBoss = true;
    mapState.targetIdx = 0;
    spawnTrainingMobs();
    if (typeof window.calcStats === 'function') window.calcStats();
    refillTeam();   // 進場＝新的一輪，滿血滿魔起跑（省掉「回城補滿再進來」那趟）
    resetDps();
    showBattleView();
    if (typeof window.logSys === 'function') window.logSys('<span class="text-amber-300 font-bold">--- 🥊 木人場（怪打不死，量 DPS）---</span>');
    closePicker();
    openHud();
    refreshHud();
  }

  function exitTraining() {
    if (!inTrain()) return;
    // 先把 mapState 還原成進場前真實狀態 → current 不再是 afk_dummy（之後任何時點存檔都安全）
    swapAllKeys(mapState, (backup && backup.ms) ? backup.ms : SAFE_MS);
    deactivate();   // 清掉殘留 _train 假怪 + 收 HUD
    player.dead = false;
    if (player.hp < player.mhp) player.hp = player.mhp;
    // 回村最安全（避免非選單地圖的還原坑）
    if (typeof window.returnToTown === 'function') {
      try { window.returnToTown(); } catch (e) { /* fallback below */ }
    }
    if (mapState.current === TRAIN_MAP) {   // 理論上不會再是 afk_dummy；保留兜底
      if (typeof window.setMapSelectors === 'function') window.setMapSelectors('town_kent');
      if (typeof window.changeMap === 'function') window.changeMap(true);
    }
    if (typeof window.calcStats === 'function') window.calcStats();
    if (typeof window.updateUI === 'function') window.updateUI();
  }

  function recalc() {
    if (!inTrain()) return;
    if (typeof window.calcStats === 'function') window.calcStats();
    refillTeam();
    spawnTrainingMobs();
    resetDps();
    refreshHud();
  }

  // 開新一輪測試前把全隊 HP/MP 補滿＝等同「回城補滿再進來」，但不用真的跑一趟。
  // 這不會扭曲數字：測的仍是「滿藍起跑、之後真實消耗」那條曲線，只是省掉來回。
  function refillTeam() {
    var i;
    if (player) { player.hp = player.mhp; if (player.mp < player.mmp) player.mp = player.mmp; }
    var allies = (player && player.allies) || [];
    for (i = 0; i < allies.length; i++) { var a = allies[i]; if (!a) continue; a.curHp = a.mhp; if (a.mp < a.mmp) a.mp = a.mmp; }
    var outs = petsOut();
    for (i = 0; i < outs.length; i++) { var p = outs[i]; if (!p) continue; p.hp = petMax(p); if (p.mp < petMmp(p)) p.mp = petMmp(p); }
  }

  function resetDps() { dps = { startTick: (typeof state !== 'undefined' ? state.ticks : 0), perUid: {}, window: [] }; resetSrc(); }

  function showBattleView() {
    var tv = document.getElementById('town-view');
    var bv = document.getElementById('battle-view');
    if (tv && bv) {
      var mapPanel = tv.parentElement;
      bv.classList.remove('hidden');
      var clp = document.getElementById('combat-log-panel'); if (clp) clp.classList.remove('hidden');
      tv.classList.add('hidden'); tv.classList.remove('flex');
      if (mapPanel) mapPanel.classList.remove('flex-1', 'overflow-hidden');
    }
    if (typeof window.applyAreaBackground === 'function') window.applyAreaBackground();   // 立即套木人場背景
    if (typeof window.renderMobs === 'function') window.renderMobs();
    if (typeof window.updateUI === 'function') window.updateUI();
    var mbtn = document.querySelector('#m-nav [data-view="center"]'); if (mbtn) mbtn.click();   // 📱 手機:從設定進木人場時順便切到「戰鬥」分頁(桌機無此鈕→略過),不用再手動切、較順暢。鈕的屬性是 data-view、戰鬥欄的值是 center(見 afk-mobile setView)
  }

  // ---- DPS HUD（浮動面板） ------------------------------------------------
  function openHud() {
    var hud = document.getElementById('m-train-hud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'm-train-hud';
      hud.innerHTML =
        '<div class="m-train-hud-head">🥊 木人場 DPS' +
        '<button id="m-train-hud-min" type="button" title="收合/展開">－</button></div>' +
        '<div id="m-train-hud-body">' +
        '<div id="m-train-total" class="m-train-total"></div>' +
        '<div class="m-train-tabs">' +
        '<button id="m-train-tab-src" type="button" class="m-train-tab" data-view="src">👥 來源</button>' +
        '<button id="m-train-tab-mob" type="button" class="m-train-tab" data-view="mob">🎯 目標</button>' +
        '</div>' +
        '<div id="m-train-list" class="m-train-list"></div>' +
        '<div class="m-train-hud-btns">' +
        '<button id="m-train-pick" type="button" class="m-train-btn">⚙ 選怪</button>' +
        '<button id="m-train-recalc" type="button" class="m-train-btn m-train-btn-amber" title="重算角色數值、全隊補滿 HP/MP、DPS 歸零＝乾淨地重測一輪（不用回城）">🔄 重新計算</button>' +
        '<button id="m-train-exit" type="button" class="m-train-btn m-train-btn-red">✖ 離開</button>' +
        '</div></div>';
      document.body.appendChild(hud);
      hud.querySelectorAll('.m-train-tab').forEach(function (b) {
        b.addEventListener('click', function () { hudView = b.getAttribute('data-view'); saveHudView(); refreshHud(); });
      });
      document.getElementById('m-train-pick').addEventListener('click', openPicker);
      document.getElementById('m-train-recalc').addEventListener('click', recalc);
      document.getElementById('m-train-exit').addEventListener('click', exitTraining);
      document.getElementById('m-train-hud-min').addEventListener('click', function () {
        var body = document.getElementById('m-train-hud-body');
        var btn = document.getElementById('m-train-hud-min');
        var hidden = body.style.display === 'none';
        body.style.display = hidden ? '' : 'none';
        btn.textContent = hidden ? '－' : '＋';
      });
      makeHudDraggable(hud);
      restoreHudPos(hud);
      // 手機切到背包/設定視圖時自動隱藏 HUD（換裝不被擋）；回戰鬥視圖再現
      if (typeof MutationObserver === 'function' && !hud._viewObs) {
        hud._viewObs = new MutationObserver(updateHudVisibility);
        hud._viewObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      }
    }
    updateHudVisibility();
  }
  function closeHud() { var hud = document.getElementById('m-train-hud'); if (hud) hud.style.display = 'none'; }

  // 手機(afk-mobile)在這兩種情況隱藏 HUD；桌機多欄同畫面故不隱藏：
  //   ① 非戰鬥視圖（背包/設定）→ 別擋住換裝
  //   ② 浮動日誌開著 → 日誌面板 z-index 9500 蓋過 HUD(9000)，留著也只是埋在底下的一塊，
  //      而且它就貼在日誌上緣、看起來像破圖
  // ⚠ afk-mobile 的檢視 class 是 mview-left/center/right，「戰鬥」＝mview-center（沒有 mview-battle
  //   這個名字——寫錯的話這裡恆為 true、HUD 在手機上永遠不會出現，畫面上完全看不出是誰把它藏起來）
  function isMobileHidden() {
    var b = document.body;
    if (!b.classList.contains('m-mobile')) return false;
    return !b.classList.contains('mview-center') || b.classList.contains('mlog-open');
  }
  function updateHudVisibility() {
    var hud = document.getElementById('m-train-hud');
    if (!hud) return;
    hud.style.display = (inTrain() && !isMobileHidden()) ? '' : 'none';
  }

  // HUD 可拖曳（抓標題列；收合鈕不觸發）＋位置記憶
  function makeHudDraggable(hud) {
    var head = hud.querySelector('.m-train-hud-head');
    if (!head) return;
    head.style.cursor = 'move';
    var dragging = false, sx, sy, ox, oy;
    head.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.id === 'm-train-hud-min') return;
      dragging = true;
      var r = hud.getBoundingClientRect();
      ox = r.left; oy = r.top; sx = e.clientX; sy = e.clientY;
      hud.style.left = ox + 'px'; hud.style.top = oy + 'px';
      hud.style.right = 'auto'; hud.style.bottom = 'auto'; hud.style.width = r.width + 'px';
      try { head.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
    });
    head.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var w = hud.offsetWidth, h = hud.offsetHeight;
      var nx = Math.max(0, Math.min(window.innerWidth - w, ox + (e.clientX - sx)));
      var ny = Math.max(0, Math.min(window.innerHeight - h, oy + (e.clientY - sy)));
      hud.style.left = nx + 'px'; hud.style.top = ny + 'px';
    });
    function end(e) { if (!dragging) return; dragging = false; try { head.releasePointerCapture(e.pointerId); } catch (_) {} saveHudPos(hud); }
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
  }
  function saveHudPos(hud) {
    try { localStorage.setItem(POS_KEY, JSON.stringify({ left: parseInt(hud.style.left, 10), top: parseInt(hud.style.top, 10) })); } catch (e) { /* ignore */ }
  }
  function saveHudView() { try { localStorage.setItem(VIEW_KEY, hudView); } catch (e) { /* ignore */ } }
  function loadHudView() { try { var v = localStorage.getItem(VIEW_KEY); if (v === 'src' || v === 'mob') hudView = v; } catch (e) { /* ignore */ } }
  function restoreHudPos(hud) {
    try {
      var raw = localStorage.getItem(POS_KEY); if (!raw) return;
      var p = JSON.parse(raw); if (!p || typeof p.left !== 'number') return;
      var w = HUD_W;   // 寬度一律吃 CSS 常數（長條圖要固定欄寬才對得齊），只記住位置
      hud.style.width = w + 'px';
      hud.style.left = Math.max(0, Math.min(window.innerWidth - w, p.left)) + 'px';
      hud.style.top = Math.max(0, Math.min(window.innerHeight - 60, p.top)) + 'px';
      hud.style.right = 'auto'; hud.style.bottom = 'auto';
    } catch (e) { /* ignore */ }
  }

  function fmt(n) {
    n = Math.round(n);
    if (n >= 1e8) return (n / 1e8).toFixed(2) + '億';
    if (n >= 1e4) return (n / 1e4).toFixed(2) + '萬';
    return String(n);
  }

  function refreshHud() {
    if (!inTrain() || !dps) return;
    updateHudVisibility();
    var totalEl = document.getElementById('m-train-total');
    var listEl = document.getElementById('m-train-list');
    if (!totalEl || !listEl) return;

    var elapsedSec = Math.max(0, (state.ticks - dps.startTick)) * tickMs() / 1000;
    var totalDmg = 0; for (var k in dps.perUid) totalDmg += dps.perUid[k];
    var avgTotal = elapsedSec > 0 ? totalDmg / elapsedSec : 0;
    var winSec = dps.window.length * tickMs() / 1000;
    var winDmg = 0; for (var w = 0; w < dps.window.length; w++) winDmg += dps.window[w];
    var instTotal = winSec > 0 ? winDmg / winSec : 0;

    var modeTag = (worldMode === 'mad') ? '<div class="m-train-mode-tag m-train-mode-mad">🔥 瘋狂的席琳世界</div>'
      : (worldMode === 'sherine') ? '<div class="m-train-mode-tag">🔮 席琳的世界</div>' : '';
    if (noMp) modeTag += '<div class="m-train-mode-tag m-train-mode-nomp">💧 MP 不消耗</div>';   // 數字是「無限藍」下的，要標出來免得跟真實消耗的紀錄搞混
    totalEl.innerHTML = modeTag +
      '<div class="m-train-total-inst">即時 <b>' + fmt(instTotal) + '</b> <span>/秒</span></div>' +
      '<div class="m-train-total-avg">平均 ' + fmt(avgTotal) + ' /秒　·　' + elapsedSec.toFixed(0) + ' 秒</div>';

    var tabs = document.querySelectorAll('.m-train-tab');
    for (var t = 0; t < tabs.length; t++) tabs[t].classList.toggle('on', tabs[t].getAttribute('data-view') === hudView);
    listEl.innerHTML = (hudView === 'mob') ? mobRowsHtml(elapsedSec) : srcRowsHtml(elapsedSec);
  }

  // 🎯 目標：每隻訓練怪身上的 DPS（依選怪格 #1~#5 順序列 = 畫面左→右順序，與 spawnTrainingMobs 的擺位一致、不跳）
  function mobRowsHtml(elapsedSec) {
    var rows = '', list = [], i;
    for (i = 0; i < mapState.mobs.length; i++) { if (mapState.mobs[i] && mapState.mobs[i]._train) list.push(mapState.mobs[i]); }
    list.sort(function (a, b) { return (a._slotLabel || 0) - (b._slotLabel || 0); });
    for (i = 0; i < list.length; i++) {
      var m = list[i];
      var avg = elapsedSec > 0 ? (dps.perUid[m.uid] || 0) / elapsedSec : 0;
      rows += '<div class="m-train-row"><span class="m-train-row-name">' + esc(m.n) + ' <span class="m-train-lv">Lv.' + (m.lv || 0) + '</span></span>' +
        '<span class="m-train-row-dps">' + fmt(avg) + '</span></div>';
    }
    return rows || '<div class="m-train-empty">沒有怪</div>';
  }

  // 👥 來源：長條圖＝近 10 秒即時 DPS（跟上方大數字同一個口徑，各列相加≒總量）；滑過/長按看平均
  function srcRowsHtml(elapsedSec) {
    if (!src) return '<div class="m-train-empty">尚無輸出</div>';
    var win = {}, i, k;
    for (i = 0; i < src.window.length; i++) { var w = src.window[i]; for (k in w) win[k] = (win[k] || 0) + w[k]; }
    var winSec = src.window.length * tickMs() / 1000;
    var rows = [];
    for (k in src.cum) {
      var r = src.cum[k];
      rows.push({ name: r.name, kind: r.kind, inst: winSec > 0 ? (win[k] || 0) / winSec : 0, avg: elapsedSec > 0 ? r.dmg / elapsedSec : 0 });
    }
    if (!rows.length) return '<div class="m-train-empty">尚無輸出</div>';
    rows.sort(function (a, b) { return (SRC_ORD[a.kind] - SRC_ORD[b.kind]) || (b.avg - a.avg); });
    var max = 1;
    for (i = 0; i < rows.length; i++) max = Math.max(max, rows[i].inst);
    var html = '';
    for (i = 0; i < rows.length; i++) {
      var row = rows[i], c = SRC_COLOR[row.kind] || SRC_COLOR.other;
      var pct = Math.max(2, Math.round(row.inst / max * 100));
      html += '<div class="m-train-bar" title="' + esc(row.name) + '：即時 ' + fmt(row.inst) + ' /秒・平均 ' + fmt(row.avg) + ' /秒">' +
        '<span class="m-train-bar-n">' + esc(row.name) + '</span>' +
        '<span class="m-train-bar-t"><i class="m-train-bar-f" style="width:' + pct + '%;background:' + c + ';"></i></span>' +
        '<span class="m-train-bar-v" style="color:' + c + ';">' + fmt(row.inst) + '</span></div>';
    }
    return html;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---- 選怪面板（select + input 篩選） ------------------------------------
  function buildSelectOptions(filter, selectedId) {
    filter = (filter || '').trim().toLowerCase();
    var list = MOB_OPTS;
    if (filter) list = list.filter(function (o) { return o.n.toLowerCase().indexOf(filter) >= 0 || o.id.toLowerCase().indexOf(filter) >= 0; });
    var html = '<option value="">（空）</option>';
    var seen = false;
    for (var i = 0; i < list.length && i < 400; i++) {
      var o = list[i];
      if (o.id === selectedId) seen = true;
      html += '<option value="' + o.id + '"' + (o.id === selectedId ? ' selected' : '') + '>' + esc(o.n) + '（Lv.' + o.lv + '）</option>';
    }
    // 篩掉了目前選的也要留著（保持選取）
    if (selectedId && !seen && DB.mobs[selectedId]) {
      html += '<option value="' + selectedId + '" selected>' + esc(DB.mobs[selectedId].n) + '（Lv.' + (DB.mobs[selectedId].lv || 0) + '）</option>';
    }
    return html;
  }

  function openPicker() {
    loadSlots();   // 依當前角色（存檔位）讀回上次選的怪
    var modal = document.getElementById('m-train-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'm-train-modal';
      modal.innerHTML =
        '<div class="m-train-modal-box">' +
        '<div class="m-train-modal-head">🥊 木人場 — 選擇怪物' +
        '<button id="m-train-modal-x" type="button">✕</button></div>' +
        '<div class="m-train-modal-note">選 1~5 隻怪（每隻可不同）。怪打不死、你也打不死，旁邊即時顯示 DPS。<br>每格先在左邊輸入關鍵字篩選，再從右邊下拉選怪。</div>' +
        '<div class="m-train-mode-row"><span>世界模式</span><select id="m-train-mode">' +
        '<option value="normal">一般（無強化）</option>' +
        '<option value="sherine">🔮 席琳的世界</option>' +
        '<option value="mad">🔥 瘋狂的席琳世界</option>' +
        '</select></div>' +
        '<label class="m-train-opt-row" title="勾起來：玩家／傭兵／寵物的 MP 都不會見底，量的是無限藍的爆發上限。不勾＝真實消耗（想重來一輪按「重新計算」就會補滿）。">' +
        '<input type="checkbox" id="m-train-nomp"><span>MP 不消耗</span></label>' +
        '<label class="m-train-opt-row" title="木人場的怪不會死＝沒有擊殺，骷髏平常靠擊殺喚起。勾起來就直接補到滿，離開木人場時收回。">' +
        '<input type="checkbox" id="m-train-skele"><span>召喚骷髏（死靈之書）</span></label>' +
        '<div id="m-train-skele-hint" class="m-train-opt-hint"></div>' +
        '<div id="m-train-rows"></div>' +
        '<div class="m-train-modal-btns">' +
        '<button id="m-train-go" type="button" class="m-train-btn m-train-btn-amber">進入木人場</button>' +
        '<button id="m-train-close" type="button" class="m-train-btn">關閉</button>' +
        '</div></div>';
      document.body.appendChild(modal);
      modal.addEventListener('click', function (e) { if (e.target === modal) closePicker(); });
      document.getElementById('m-train-modal-x').addEventListener('click', closePicker);
      document.getElementById('m-train-close').addEventListener('click', closePicker);
      document.getElementById('m-train-go').addEventListener('click', function () {
        readSlotsFromUI();
        if (!slots.some(Boolean)) { alert('至少選 1 隻怪。'); return; }
        var msel = document.getElementById('m-train-mode');
        if (msel) worldMode = (msel.value === 'sherine' || msel.value === 'mad') ? msel.value : 'normal';
        var nchk = document.getElementById('m-train-nomp');
        if (nchk) noMp = !!nchk.checked;
        var schk = document.getElementById('m-train-skele');
        if (schk) skele = !!schk.checked;
        saveSlots();
        enterTraining();
      });
    }
    renderPickerRows();
    var msel0 = document.getElementById('m-train-mode');
    if (msel0) msel0.value = worldMode;
    var nchk0 = document.getElementById('m-train-nomp');
    if (nchk0) nchk0.checked = noMp;
    var schk0 = document.getElementById('m-train-skele');
    if (schk0) schk0.checked = skele;
    // 條件不足時勾了也不會有骷髏出現（核心的 necroBookOnKill 會直接 return）→ 直接說出要補什麼
    var shint = document.getElementById('m-train-skele-hint');
    if (shint) {
      var necroOk = necroReady();
      shint.textContent = necroOk ? '' : '要裝上死靈之書、並在技能欄勾選造屍術的自動施放，骷髏才會出現。';
      shint.style.display = necroOk ? 'none' : '';
    }
    document.getElementById('m-train-go').textContent = inTrain() ? '套用變更' : '進入木人場';
    modal.style.display = 'flex';
  }
  function closePicker() { var m = document.getElementById('m-train-modal'); if (m) m.style.display = 'none'; }

  function renderPickerRows() {
    var box = document.getElementById('m-train-rows');
    if (!box) return;
    var html = '';
    for (var i = 0; i < 5; i++) {
      html += '<div class="m-train-prow" data-idx="' + i + '">' +
        '<span class="m-train-pnum">#' + (i + 1) + '</span>' +
        '<input class="m-train-pfilter" type="text" placeholder="搜尋怪名…" data-idx="' + i + '">' +
        '<select class="m-train-pselect" data-idx="' + i + '">' + buildSelectOptions('', slots[i]) + '</select>' +
        '<button type="button" class="m-train-pclear" data-idx="' + i + '" title="清除這格">✖</button>' +
        '</div>';
    }
    box.innerHTML = html;
    var filters = box.querySelectorAll('.m-train-pfilter');
    filters.forEach(function (inp) {
      inp.addEventListener('input', function () {
        var idx = +inp.getAttribute('data-idx');
        var sel = box.querySelector('.m-train-pselect[data-idx="' + idx + '"]');
        sel.innerHTML = buildSelectOptions(inp.value, slots[idx]);
      });
    });
    var sels = box.querySelectorAll('.m-train-pselect');
    sels.forEach(function (sel) {
      sel.addEventListener('change', function () {
        var idx = +sel.getAttribute('data-idx');
        slots[idx] = sel.value || null;
      });
    });
    // ✖ 快速清除這格：清掉選擇與搜尋字、下拉回「（空）」
    box.querySelectorAll('.m-train-pclear').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = +btn.getAttribute('data-idx');
        slots[idx] = null;
        var inp = box.querySelector('.m-train-pfilter[data-idx="' + idx + '"]');
        var sel = box.querySelector('.m-train-pselect[data-idx="' + idx + '"]');
        if (inp) inp.value = '';
        if (sel) sel.innerHTML = buildSelectOptions('', null);
      });
    });
  }

  function readSlotsFromUI() {
    var box = document.getElementById('m-train-rows'); if (!box) return;
    box.querySelectorAll('.m-train-pselect').forEach(function (sel) {
      var idx = +sel.getAttribute('data-idx');
      slots[idx] = sel.value || null;
    });
  }

  // 各角色（各存檔位）各記一組：key 帶 currentSlot。currentSlot 是 index.html 的 let 全域 → 用裸名
  function slotsKey() { return SLOTS_KEY + '_' + ((typeof currentSlot !== 'undefined') ? currentSlot : 1); }
  function modeKey() { return MODE_KEY + '_' + ((typeof currentSlot !== 'undefined') ? currentSlot : 1); }
  function nompKey() { return NOMP_KEY + '_' + ((typeof currentSlot !== 'undefined') ? currentSlot : 1); }
  function skeleKey() { return SKELE_KEY + '_' + ((typeof currentSlot !== 'undefined') ? currentSlot : 1); }
  function loadSlots() {
    slots = [DEFAULT_MOB, null, null, null, null];
    try {
      var raw = localStorage.getItem(slotsKey());
      if (raw) { var arr = JSON.parse(raw); if (Array.isArray(arr) && arr.length === 5) slots = arr.map(function (x) { return (x && DB.mobs[x]) ? x : null; }); }
    } catch (e) { /* ignore */ }
    if (!slots.some(Boolean)) slots = [DEFAULT_MOB, null, null, null, null];
    worldMode = 'normal';
    try { var m = localStorage.getItem(modeKey()); if (m === 'sherine' || m === 'mad') worldMode = m; } catch (e) { /* ignore */ }
    noMp = false;
    try { noMp = localStorage.getItem(nompKey()) === '1'; } catch (e) { /* ignore */ }
    skele = false;
    try { skele = localStorage.getItem(skeleKey()) === '1'; } catch (e) { /* ignore */ }
  }
  function saveSlots() { try { localStorage.setItem(slotsKey(), JSON.stringify(slots)); localStorage.setItem(modeKey(), worldMode); localStorage.setItem(nompKey(), noMp ? '1' : '0'); localStorage.setItem(skeleKey(), skele ? '1' : '0'); } catch (e) { /* ignore */ } }

  // ---- 入口：自動化面板「🔌 外掛」列加一顆鈕（沿用 afk-dex 的共用列 id；木人場自成一列、不擠進查詢鈕排） ----
  function injectAutoNav() {
    var panel = document.getElementById('tab-automation');   // v2.6.74 起自動化設定改為遊戲分頁(靜態 DOM,不會被重繪洗掉)
    if (!panel) return false;
    if (document.getElementById('m-afk-nav-train')) return true;
    var row = document.getElementById('m-afk-navrow');
    if (!row) {
      row = document.createElement('div');
      row.id = 'm-afk-navrow';
      row.className = 'bg-slate-800 p-3 rounded-lg border border-slate-700';
      row.innerHTML = '<div class="text-sm text-amber-400 mb-2 border-b border-slate-700 pb-1 font-bold">🔌 外掛</div>' +
        '<div id="m-afk-navrow-btns" style="display:flex;gap:8px;flex-wrap:wrap;"></div>';
      panel.appendChild(row);
    }
    var hdr = row.querySelector('.text-amber-400');   // 防呆:dex/wiki/training 現在建列都用「🔌 外掛」,此改名只為兜「舊快取的 dex/wiki 還寫『外掛 · 查詢』」的情況
    if (hdr) hdr.textContent = '🔌 外掛';
    var b = document.createElement('button');
    b.id = 'm-afk-nav-train'; b.type = 'button';
    b.className = 'btn py-2 text-sm bg-slate-700 hover:bg-slate-600 border-slate-500';
    b.style.width = '100%';
    b.style.marginTop = '8px';
    b.textContent = '🥊 木人場';
    b.addEventListener('click', openPicker);
    row.appendChild(b);   // 掛在 row 底部（btns 排之下）→ 木人場自成一整列
    return true;
  }

  // ---- CSS ---------------------------------------------------------------
  function injectCss() {
    if (document.getElementById('m-train-css')) return;
    var st = document.createElement('style');
    st.id = 'm-train-css';
    st.textContent = [
      '#m-train-hud{position:fixed;bottom:12px;left:10px;z-index:9000;width:' + HUD_W + 'px;background:rgba(15,23,42,.96);border:1px solid #475569;border-radius:10px;color:#e2e8f0;font-size:13px;box-shadow:0 6px 20px rgba(0,0,0,.5);}',
      '.m-train-hud-head{display:flex;align-items:center;justify-content:space-between;padding:7px 10px;font-weight:bold;color:#fbbf24;border-bottom:1px solid #334155;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;}',   /* 📱 touch-action:none → 拖曳把手不被瀏覽器當捲動手勢搶走(否則手機拖曳會中途 pointercancel、卡頓);user-select:none → 拖曳不選到標題字 */
      '.m-train-hud-head button{background:none;border:none;color:#94a3b8;font-size:16px;line-height:1;cursor:pointer;padding:0 4px;}',
      '#m-train-hud-body{padding:8px 10px;}',
      '.m-train-total{text-align:center;margin-bottom:8px;}',
      '.m-train-total-inst{font-size:15px;color:#fde68a;}.m-train-total-inst b{font-size:20px;color:#facc15;}.m-train-total-inst span{font-size:12px;color:#94a3b8;}',
      '.m-train-total-avg{font-size:11px;color:#94a3b8;margin-top:2px;}',
      '.m-train-mode-tag{font-size:12px;font-weight:bold;color:#a78bfa;margin-bottom:2px;}',
      '.m-train-mode-mad{color:#f87171;}',
      '.m-train-mode-nomp{color:#7dd3fc;}',
      '.m-train-mode-row{display:flex;align-items:center;gap:8px;padding:0 14px 10px;font-size:13px;color:#cbd5e1;}',
      '.m-train-mode-row span{flex:none;}',
      '.m-train-mode-row select{flex:1;min-width:0;background:#1e293b;border:1px solid #475569;border-radius:6px;color:#e2e8f0;padding:6px 4px;font-size:13px;outline:none;}',
      '.m-train-opt-row{display:flex;align-items:center;gap:8px;padding:0 14px 10px;font-size:13px;color:#cbd5e1;cursor:pointer;user-select:none;}',
      '.m-train-opt-row input{width:16px;height:16px;accent-color:#d97706;flex:none;}',
      '.m-train-opt-hint{padding:0 14px 10px 38px;margin-top:-8px;font-size:12px;color:#fca5a5;line-height:1.4;}',
      '.m-train-tabs{display:flex;gap:4px;margin-bottom:6px;}',
      '.m-train-tab{flex:1;cursor:pointer;border-radius:6px;padding:4px 2px;font-size:11px;background:#1e293b;border:1px solid #334155;color:#94a3b8;white-space:nowrap;}',
      '.m-train-tab.on{background:#334155;border-color:#64748b;color:#e2e8f0;font-weight:bold;}',
      '.m-train-list{display:flex;flex-direction:column;gap:3px;margin-bottom:8px;max-height:186px;overflow-y:auto;}',
      '.m-train-bar{display:flex;align-items:center;gap:5px;}',
      '.m-train-bar-n{flex:none;width:96px;font-size:11px;color:#cbd5e1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.m-train-bar-t{flex:1;min-width:0;height:10px;background:#0b1220;border-radius:5px;overflow:hidden;}',
      '.m-train-bar-f{display:block;height:100%;transition:width .3s;}',
      '.m-train-bar-v{flex:none;width:54px;text-align:right;font-size:11px;font-weight:bold;}',
      '.m-train-row{display:flex;justify-content:space-between;align-items:center;gap:6px;background:#1e293b;border:1px solid #334155;border-radius:6px;padding:3px 7px;}',
      '.m-train-row-name{color:#cbd5e1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.m-train-lv{color:#64748b;font-size:11px;}',
      '.m-train-row-dps{color:#86efac;font-weight:bold;white-space:nowrap;}',
      '.m-train-empty{color:#64748b;text-align:center;padding:4px;}',
      '.m-train-hud-btns{display:flex;gap:5px;}',
      '.m-train-btn{flex:1;cursor:pointer;border-radius:6px;padding:6px 4px;font-size:12px;background:#334155;border:1px solid #475569;color:#e2e8f0;white-space:nowrap;}',
      '.m-train-btn:hover{background:#475569;}',
      '.m-train-btn-amber{background:#b45309;border-color:#d97706;}.m-train-btn-amber:hover{background:#d97706;}',
      '.m-train-btn-red{background:#991b1b;border-color:#dc2626;}.m-train-btn-red:hover{background:#dc2626;}',
      // z-index 要壓過 afk-mobile 的浮動日誌(9500)與底部導覽(9600)：低於它們的話，手機把日誌開著時
      //   這個視窗整個被日誌蓋住、每顆鈕都點不到（只看座標驗不出來，要用 elementFromPoint 才會現形）。
      // 讓位同 afk-mobile 的 B 型彈窗：容器頂端讓開橫幅、底部讓開導覽，內卡再壓 max-height:100%——
      //   只給容器 padding 不夠，內卡比剩餘空間高時 flex 置中會上下均分溢出，下緣照樣鑽到導覽底下。
      '#m-train-modal{position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:9800;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;padding:14px 14px calc(14px + var(--m-nav-h,0px));}',
      // 卡片本身不捲、只讓「選怪的五列」捲：整張一起捲的話，矮螢幕上「進入木人場」會被捲到看不見的
      //   地方，玩家不會知道要往下拉（元素在、但點下去打到的是遮罩，只量座標驗不出來）。
      '.m-train-modal-box{display:flex;flex-direction:column;width:100%;max-width:460px;max-height:100%;overflow:hidden;background:#0f172a;border:1px solid #475569;border-radius:12px;color:#e2e8f0;}',
      '.m-train-modal-box>*{flex:none;}',
      '.m-train-modal-box>#m-train-rows{flex:1 1 auto;min-height:0;overflow-y:auto;}',
      '.m-train-modal-head{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;font-size:16px;font-weight:bold;color:#fbbf24;border-bottom:1px solid #334155;}',
      '.m-train-modal-head button{background:none;border:none;color:#94a3b8;font-size:18px;cursor:pointer;}',
      '.m-train-modal-note{padding:10px 14px;font-size:12px;color:#94a3b8;line-height:1.5;}',
      '#m-train-rows{padding:0 14px 6px;display:flex;flex-direction:column;gap:8px;}',
      '.m-train-prow{display:flex;align-items:center;gap:6px;}',
      '.m-train-pnum{color:#64748b;font-size:13px;width:24px;flex:none;}',
      '.m-train-pfilter{flex:1;min-width:0;background:#1e293b;border:1px solid #475569;border-radius:6px;color:#e2e8f0;padding:6px 8px;font-size:13px;outline:none;}',
      '.m-train-pselect{flex:1.4;min-width:0;background:#1e293b;border:1px solid #475569;border-radius:6px;color:#e2e8f0;padding:6px 4px;font-size:13px;outline:none;}',
      '.m-train-pclear{flex:none;width:30px;height:30px;border-radius:6px;background:#3f1d1d;border:1px solid #7f1d1d;color:#fca5a5;font-size:13px;line-height:1;cursor:pointer;padding:0;touch-action:manipulation;}.m-train-pclear:hover{background:#7f1d1d;color:#fee2e2;}',
      '.m-train-modal-btns{display:flex;gap:8px;padding:12px 14px;}',
      // 底部讓開自製導覽列：一律讀 afk-mobile 實測的 --m-nav-h，不要寫死px——實機 iPhone 的導覽含
      //   home 條安全區會比視窗模擬高一截，寫死的值在模擬器剛好過、到手機上就把最下面那排鈕壓掉。
      '@media (max-width:640px){#m-train-hud{top:auto;bottom:calc(10px + var(--m-nav-h,0px));right:6px;left:6px;width:auto;}.m-train-list{max-height:120px;}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  // ---- 初始化 ------------------------------------------------------------
  function init() {
    if (!ready()) { console.warn('[AFK-training] 缺必要全域，停用'); return; }
    loadHudView();
    buildMobOpts();
    injectCss();
    // 核心 hook（tick/killMob/killPlayer 的包裝）在載入時即已安裝 → 此處即可視為就緒
    console.log('[AFK-training] hooks OK');
    // 入口按鈕：自動化面板可能晚於外掛才建立 → 重試注入（best-effort，不影響核心功能）
    var tries = 0;
    (function tryInject() {
      if (injectAutoNav()) return;
      if (++tries < 40) setTimeout(tryInject, 500);
      else console.warn('[AFK-training] 找不到 tab-automation，入口未注入（其餘功能仍可用）');
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-training.js]', e);
    }

    // ── [M3.3 整併區段：afk-itemsearch.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-itemsearch.js — 背包(武器/防具/道具分頁)的「名稱搜尋」
 *
 * 作法:搜尋框放在 #tab-content-panel 層(分頁 div 的「外面」)——核心 renderTabs 只重建各分頁
 *   div 的內容、不動 panel 本身 → 搜尋框永遠是同一顆節點,打字(含中文組字)不會被戰鬥掉寶/裝備
 *   刷新的重繪打斷。三個分頁共用同一個關鍵字;只在 武器/防具/道具 分頁顯示。
 * 過濾:比對列的 textContent(含名稱/詞綴/強化值,子字串命中即顯示),純顯示層、不動遊戲資料。
 *   ⚠ 隱藏一律 style.setProperty('display','none','important')——條列式外掛(afk-invlist)給每列
 *   display:flex !important,一般 inline display:none 會被壓過(=搜尋看起來沒作用,踩過)。
 * 列的位置:上游 1.8 皮膚把列放在 .classic-inventory-viewport 內層,先找它、沒有才退回分頁 div。
 * 優雅降級:renderTabs 不存在就安靜停用。
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('itemsearch')) return;   // 🎚️ 外掛開關:關掉就透明放行原版行為

  var q = '';   // 三分頁共用的查詢字串(單一事實來源;框是常駐節點,值也一直在)
  var TAB_IDS = ['tab-weapons', 'tab-armors', 'tab-items'];

  function injectCss() {
    if (document.getElementById('afk-isearch-css')) return;
    var st = document.createElement('style');
    st.id = 'afk-isearch-css';
    st.textContent = [
      '#afk-isearch{flex:none;padding:6px 10px 4px;background:#1e293b;display:none;}',
      '#afk-isearch.is-on{display:block;}',
      '#afk-isearch input{width:100%;box-sizing:border-box;background:#0f172a;border:1px solid #475569;border-radius:8px;color:#e2e8f0;padding:6px 10px;font-size:16px;font-family:inherit;outline:none;}',   /* 📱 字級一定要 ≥16px:iOS Safari 對更小的輸入框會在聚焦時自動放大整頁、且不會自己縮回來(玩家回報「搜尋會自動放大」) */
      '#afk-isearch input:focus{border-color:#b89243;}',
      '#afk-isearch input::placeholder{color:#64748b;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function norm(s) { return (s || '').toLowerCase(); }

  // 過濾「實際裝物品列的容器」的直接子元素:textContent 含關鍵字才顯示。
  function filterTab(tabId) {
    var tabDiv = document.getElementById(tabId);
    if (!tabDiv) return;
    var container = tabDiv.querySelector('.classic-inventory-viewport') || tabDiv;
    var kw = norm(q.trim());
    for (var i = 0; i < container.children.length; i++) {
      var el = container.children[i];
      if (el.id === 'afk-isearch') continue;
      if (el.classList.contains('classic-list-toolbar')) continue;   // 快速操作頭部不過濾
      if (!kw || norm(el.textContent).indexOf(kw) >= 0) el.style.removeProperty('display');
      else el.style.setProperty('display', 'none', 'important');     // !important:蓋過條列式的 display:flex !important
    }
  }
  function filterAll() { TAB_IDS.forEach(filterTab); }

  // 只在 武器/防具/道具 分頁顯示搜尋框
  function syncVisible() {
    var box = document.getElementById('afk-isearch');
    if (!box) return;
    var on = TAB_IDS.some(function (id) {
      var d = document.getElementById(id);
      return d && !d.classList.contains('hidden');
    });
    box.classList.toggle('is-on', on);
  }

  function ensureBox() {
    if (document.getElementById('afk-isearch')) return true;
    var panel = document.getElementById('tab-content-panel');
    var anchor = document.getElementById(TAB_IDS[0]);
    if (!panel || !anchor) return false;
    var box = document.createElement('div');
    box.id = 'afk-isearch';
    var inp = document.createElement('input');
    inp.id = 'afk-isearch-input'; inp.type = 'search'; inp.autocomplete = 'off';
    inp.placeholder = '🔍 搜尋名稱…(武/防/道具共用)';
    inp.addEventListener('input', function () { q = inp.value; filterAll(); });
    box.appendChild(inp);
    panel.insertBefore(box, panel.firstElementChild);   // 分頁 div 外面:核心重繪不會碰到
    syncVisible();
    return true;
  }

  if (typeof window.renderTabs === 'function' && !window.renderTabs.__afkISearch) {
    var _origTabs = window.renderTabs;
    var wrapped = function () {
      var r = _origTabs.apply(this, arguments);
      // 重建後的新列要重套目前的關鍵字。沒在搜尋(關鍵字空)時新列本來就全可見，
      // 整輪掃描純浪費——renderTabs 每次射箭/擊殺都會被呼叫，大背包一輪就是幾千次 style 操作。
      try { ensureBox(); if (norm(q.trim())) filterAll(); } catch (e) {}
      return r;
    };
    wrapped.__afkISearch = true;
    window.renderTabs = wrapped;
  }

  if (typeof window.switchTab === 'function' && !window.switchTab.__afkISearch) {
    var _origSwitch = window.switchTab;
    var wrappedSwitch = function () {
      var r = _origSwitch.apply(this, arguments);
      try { ensureBox(); syncVisible(); } catch (e) {}
      return r;
    };
    wrappedSwitch.__afkISearch = true;
    window.switchTab = wrappedSwitch;
  }

  injectCss();
  ensureBox();
  if (typeof window.renderTabs === 'function') {
    console.log('[AFK-itemsearch] hooks OK — 背包(武/防/道)分頁支援名稱搜尋。');
  } else {
    console.warn('[AFK-itemsearch] 找不到 renderTabs,名稱搜尋停用。');
  }
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-itemsearch.js]', e);
    }

    // ── [M3.3 整併區段：afk-toast.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-toast.js — 手機:點按鈕觸發的系統日誌訊息,同時用 toast 浮出提示
 *
 * 為什麼:手機版系統日誌是「可開關的浮動面板」,平常收起來。像倉庫「一鍵存入」這種
 *   按鈕的回饋(寫進 logSys)收進日誌就看不到了,使用者點下去毫無感覺。本外掛把
 *   「使用者點擊當下、同步寫進 logSys 的訊息」抓出來,用 toast 浮現一份。
 *
 * 怎麼避免洗頻(核心):只抓「click 事件同步派發期間」呼叫的 logSys。
 *   戰鬥/掛機是 tick(setInterval)在跑,掉落/金幣/升級那些洗版訊息不在任何 click 的
 *   同步窗內,自然不會被抓到 → 只有「真的點了按鈕」才會冒 toast。
 *   另一道防線:一次點擊若同步吐出大量 logSys(如載入存檔時把整段離線掛機掉落一次性
 *   寫進日誌),屬「批次洗版」非按鈕回饋 → 超過 FLOOD_CAP 就整批略過(不會冒幾百則)。
 *
 * 範圍:只在 body.m-mobile(手機版面,由 afk-mobile.js 依 matchMedia 切換)顯示;
 *   桌機系統日誌常駐可見,不需要 toast。
 *
 * 優雅降級:沒有 logSys 就 console.warn 後安靜停用,不影響遊戲。
 *
 * 掛接:在 index.html </body> 前加一行 <script src="afk-toast.js"></script>
 *   (純包 logSys + 自注 DOM,無「必須命中的原作者 DOM 掛點」,故不列入 smoke-hooks。)
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('mobile')) return;   // 🎚️ 併入「手機版面」開關(toast 屬手機介面一部分)

  var TOAST_MS = 3500;          // 每則 toast 停留時間(毫秒)
  var MAX_TOASTS = 1;           // 畫面同時最多幾張,超過移除最舊(使用者要求只留一張)
  var MAX_LINES_PER_CLICK = 4;  // 單次點擊抓到多則(如某些一鍵操作)時最多顯示幾則
  var FLOOD_CAP = 6;            // 單次點擊產生超過這麼多則 logSys → 視為結算/批次洗版,整批不冒 toast

  function init() {
    if (typeof window.logSys !== 'function') {
      console.warn('[AFK-toast] 找不到 logSys,toast 停用。');
      return;
    }

    injectCSS();

    // toast 要浮在最上面(含蓋過官方版指引橫幅)。橫幅的 z-index 已是 int 上限、沒有更大的數字可壓過,
    // 故 toast 用同一個上限值 → 平手時由 DOM 順序決勝 → 這裡確保容器永遠排在 body 最後。
    // (橫幅被移除時 gameLoop 會重掛、屆時它會跑到後面;每次 toast 都重新確認位置就不會被它蓋回去。)
    var container = null;
    function ensureContainer() {
      if (!container) {
        container = document.createElement('div');
        container.id = 'm-toast-wrap';
      }
      if (container !== document.body.lastElementChild) document.body.appendChild(container);
      return container;
    }

    // click 派發是同步的:capture 階段先把旗標立起來(早於各 onclick),
    // onclick 同步呼叫的 logSys 會被收進 buf;本輪 task 跑完後用 setTimeout(0) flush。
    // 一次點擊若同步吐出大量 logSys(如載入存檔時的離線結算把整段掛機掉落一次性寫日誌),
    // 是「批次洗版」而非按鈕回饋 → 超過 FLOOD_CAP 就標記整批略過,不冒 toast。
    var inClick = false;
    var buf = [];
    var flooded = false;
    document.addEventListener('click', function () {
      inClick = true;
      buf = [];
      flooded = false;
      setTimeout(function () {
        var msgs = buf;
        var wasFlood = flooded;
        buf = [];
        inClick = false;
        flooded = false;
        if (wasFlood || !msgs.length) return;                        // 批次洗版整批略過
        if (!document.body.classList.contains('m-mobile')) return;   // 只手機顯示
        showToast(msgs);
      }, 0);
    }, true);

    // 包住 logSys:原行為照跑(訊息照樣進日誌);若在點擊同步窗內,順手收進 buf。
    // 補跑/結算期間(state.ff)的訊息不收(那是背景批次,不是使用者點按鈕的即時回饋)。
    var orig = window.logSys;
    window.logSys = function (msg) {
      var r = orig.apply(this, arguments);
      if (inClick && typeof msg === 'string' && !(window.state && window.state.ff)) {
        if (buf.length >= FLOOD_CAP) flooded = true;   // 超量 → 標記整批洗版,停止累積
        else buf.push(msg);
      }
      return r;
    };

    function showToast(msgs) {
      var wrap = ensureContainer();
      var card = document.createElement('div');
      card.className = 'm-toast';
      var shown = msgs.slice(-MAX_LINES_PER_CLICK);
      // logSys 訊息本身帶顏色 span,直接以 innerHTML 呈現保留配色(遊戲自家內容,可信)。
      card.innerHTML = shown.map(function (m) {
        return '<div class="m-toast-line">' + m + '</div>';
      }).join('');
      if (msgs.length > shown.length) {
        card.insertAdjacentHTML('afterbegin',
          '<div class="m-toast-more">…(共 ' + msgs.length + ' 則,顯示最後 ' + shown.length + ' 則)</div>');
      }
      wrap.appendChild(card);
      while (wrap.children.length > MAX_TOASTS) wrap.removeChild(wrap.firstChild);

      requestAnimationFrame(function () { card.classList.add('m-toast-in'); });

      var killed = false;
      function kill() {
        if (killed) return;
        killed = true;
        card.classList.remove('m-toast-in');
        card.addEventListener('transitionend', function () {
          if (card.parentNode) card.parentNode.removeChild(card);
        });
        setTimeout(function () { if (card.parentNode) card.parentNode.removeChild(card); }, 400);
      }
      card.addEventListener('click', kill);   // 點 toast 一下提早關
      setTimeout(kill, TOAST_MS);
    }

    function injectCSS() {
      var css = [
        /* 浮在手機狀態列正下方，避開頂部 HP/MP 血條不遮擋，並採暗金古典石板風格。toast 是點擊回饋、3.5 秒自動消失。 */
        '#m-toast-wrap{position:fixed;left:50%;transform:translateX(-50%);top:calc(var(--orig-bar-h, 0px) + 76px);z-index:2147483647;display:flex;flex-direction:column;gap:8px;width:min(92vw,420px);pointer-events:none;}',
        '#m-toast-wrap .m-toast{pointer-events:auto;background:rgba(24,21,18,.96);border:1px solid #7d6239;border-left:3px solid #d4af63;border-radius:3px;padding:9px 13px;box-shadow:0 6px 20px rgba(0,0,0,.72);color:#f2e7ce;font-size:13.5px;line-height:1.48;word-break:break-word;opacity:0;transform:translateY(-10px);transition:opacity .22s ease,transform .22s ease;}',
        '#m-toast-wrap .m-toast.m-toast-in{opacity:1;transform:translateY(0);}',
        '#m-toast-wrap .m-toast-line + .m-toast-line{margin-top:4px;}',
        '#m-toast-wrap .m-toast-more{color:#b8a789;font-size:12px;margin-bottom:4px;}'
      ].join('\n');
      var st = document.createElement('style');
      st.id = 'm-toast-style';
      st.textContent = css;
      document.head.appendChild(st);
    }

    console.log('[AFK-toast] hooks OK');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-toast.js]', e);
    }

    // ── [M3.3 整併區段：afk-notip.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-notip.js — 關閉物品懸停資訊框（給嫌 hover 資訊框擋路的玩家;預設不啟用）
 *
 * 核心(js/14)在 document 的 mousemove 對 .tip-host 顯示單一 .game-tooltip:
 * 滑鼠掃過武器/防具/道具就彈出大張資訊框,有玩家嫌擋路。本外掛開啟後把
 * 「物品類」的懸停資訊框藏掉;技能說明(_id 前綴 SK:)照常顯示——擋路抱怨
 * 針對的是物品框,技能頁沒有別的地方能看技能能力。
 *
 * 作法:自己在 document 掛一支 mousemove(載入順序在核心之後→同一事件裡core
 * 先顯示、本檔後藏,同幀內完成不閃爍),依 tooltip 元素的 _id 前綴判斷內容類型。
 * 只在「滑鼠環境」(hover:hover + pointer:fine)動作:手機的長按看資料
 * (afk-touchtip/afk-warehouse)走同一顆 tooltip,不能被誤殺。
 *
 * 掛接:在 index.html 的 </body> 前 <script src="afk-notip.js">。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'notip', name: '關閉物品懸停資訊框', group: '遊戲介面', def: false,
      desc: '滑鼠移到物品上不再彈出說明框（技能說明照常）'
    });
    if (!AFK_TOGGLES.enabled('notip')) return;
  } else {
    return;   // 沒有開關中樞就不啟用:本外掛是「預設關」的偏好,不能在讀不到設定時自作主張關掉資訊框
  }

  var mouseEnv = false;
  try { mouseEnv = window.matchMedia('(hover: hover) and (pointer: fine)').matches; } catch (e) {}
  if (!mouseEnv) { console.log('[AFK-notip] 非滑鼠環境(觸控),不動任何資訊框。'); return; }

  document.addEventListener('mousemove', function () {
    var el = document.querySelector('.game-tooltip');
    if (!el || el.style.display === 'none') return;
    if (el._id && String(el._id).indexOf('SK:') === 0) return;   // 技能說明保留
    el.style.display = 'none';
  });

  console.log('[AFK-notip] hooks OK — 物品懸停資訊框已關閉(技能說明保留)。');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-notip.js]', e);
    }

    // ── [M3.3 整併區段：afk-dollcursor.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-dollcursor.js — 關閉魔法娃娃的游標變更(預設關)
 *
 * 上游行為:裝備 slot:doll 的魔法娃娃時,`applyDollCursor()`(js/02)會做三件事——
 *   ① `document.body.style.cursor` 換成 `assets/doll/<娃娃名>.png`
 *   ② body 加 `has-doll-cursor`,CSS `body.has-doll-cursor * { cursor: inherit !important }`
 *      讓按鈕、清單等可點擊處也一併變成娃娃圖(連手指游標都沒了)
 *   ③ 啟用 `#doll-cursor-glow` —— 跟著滑鼠跑的一顆光點
 *
 * 手機為什麼也會看到:那顆光點是掛在 `mousemove` 上的,而觸控點一下瀏覽器會補送一次
 *   合成 mousemove → 光點就停在你剛剛點的位置不動。手機沒有滑鼠游標,只有這顆看得到,
 *   所以「關掉娃娃游標」在手機上等於「關掉那顆點」——兩者是同一個開關,不能只關一半。
 *
 * 做法:包住 `applyDollCursor`。開關關(預設)→ 原樣轉呼叫,一個 byte 都不改;
 *   開關開 → 不呼叫原函式,並主動把上面三樣清乾淨(可能是先前就已經套上的)。
 *
 * 預設關的理由:這是拿掉上游的一個視覺功能,不是新增東西 —— 比照 afk-notip、afk-whbatch,
 *   會改掉原版行為的一律預設關,讓覺得礙眼的人自己開。
 *
 * 優雅降級:找不到 `applyDollCursor` 就 console.warn 後安靜停用(遊戲照常運作)。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) AFK_TOGGLES.register({
    id: 'dollcursor', name: '關閉魔法娃娃游標', group: '系統與其他', def: false,
    desc: '裝魔法娃娃時不要把滑鼠游標換成娃娃圖；手機點下去也不會留一顆光點'
  });
  // 讀不到開關中樞 → 當「關閉」(透明放行原版)。這支是拿掉上游功能的,不確定時不要動它。
  function on() { try { return !!(window.AFK_TOGGLES && AFK_TOGGLES.enabled('dollcursor')); } catch (e) { return false; } }

  if (typeof window.applyDollCursor !== 'function') {
    try { console.warn('[AFK-dollcursor] 找不到 applyDollCursor，關閉娃娃游標停用。'); } catch (e) {}
    return;
  }
  if (window.applyDollCursor.__afkNoDoll) { try { console.log('[AFK-dollcursor] hooks OK'); } catch (e) {} return; }   // 冪等：重複載入不疊包

  var orig = window.applyDollCursor;

  function clearDollCursor() {
    try {
      document.body.style.cursor = '';
      document.body.classList.remove('has-doll-cursor');   // 少了這行,CSS 的全頁 cursor:inherit 會留著
      var g = document.getElementById('doll-cursor-glow');
      if (g) g.classList.remove('active');                 // 手機上「點一下留一顆光點」的就是它
    } catch (e) {}
  }

  window.applyDollCursor = function () {
    if (!on()) return orig.apply(this, arguments);
    clearDollCursor();
  };
  window.applyDollCursor.__afkNoDoll = true;

  // 玩家在遊戲中把開關打開再重新整理時,載入角色的 calcStats 會再經過一次包裝版 → 自然就清掉了;
  // 但外掛載入時序若晚於某次 calcStats,畫面上會殘留 → 進來先主動清一次,不必等下一次重算。
  if (on()) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', clearDollCursor);
    else clearDollCursor();
  }

  try { console.log('[AFK-dollcursor] hooks OK'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-dollcursor.js]', e);
    }

    // ── [M3.3 整併區段：afk-dograce.js] ─────────────────────────────────────
    try {
// ===== 奇岩賽狗場（賭狗）核心 =====
// 核心哲學：整場賽事用 Date.now()（UTC epoch）固化 — raceId = floor(now/CYCLE_MS)，
// 用 raceId 當種子的 PRNG 產生「這場的狗群狀態、賠率、逐格位置、名次、贏家」。
// 所有人同一真實時間看到同一場、同樣結果；中途進場也用同一組純函式算到「現在該在的位置」。
// 下注＝押一筆金額（金幣或龍之鑽石，共用同一組賠率）；開獎即自動入袋，紀錄只留「押多少·賠率·贏多少」。
// 紀錄存 player.raceTickets。舊存檔的票以「張」記（count），沒有 cur/stake 欄位 → 一律當金幣、
//   每張 LEGACY_TICKET_PRICE 換算，之前沒領的中獎票會在下次結算時自動補入袋。
// ⚠ 龍鑽存在潘朵拉那份共用資料（跨角色、與角色存檔不同份）→ 入袋後若存檔沒成功必須把鑽石退回去，
//   否則紀錄沒被標記卻已經入袋，下次結算又入袋一次＝無限刷鑽。金幣與紀錄同一份存檔、同進同退，不必退款。
// 檔名刻意不用數字開頭（比照 js/offline.js），避免日後手動合併原版新增 js/2x-*.js 撞名。
(function () {
    'use strict';
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('dograce')) return;   // 🎚️ 外掛開關

    // ---- 樣式(自 main 的 css/floating-ui.css 抽出、外掛自帶注入:此分支 css/ 還原上游後賽狗場樣式遺失,
    //      球變成無定位的裸元素貼在左上角被橫幅蓋住=玩家「看不到入口」。自帶樣式,同步上游 css 也不會再丟) ----
    (function () { if (document.getElementById('afk-dograce-css')) return; var st = document.createElement('style'); st.id = 'afk-dograce-css'; st.textContent = "\n/* ===== 🐕 奇岩賽狗場浮動視窗 / 縮球 / U 型賽道 ===== */\n/* 可用高度＝畫面 - 頂端橫幅 - 底部導覽,公式與 afk-mobile 一致。\n   ⚠ 一定要 dvh:手機瀏覽器的 100vh 是「工具列收起時」的高度,比實際看得到的還大 → 底部會被導覽吃掉,\n     而且只在真機上才看得出來(桌機/模擬器的視窗高度固定,vh 跟 dvh 一樣大,測不出來)。\n   前一行 vh 版是給不認得 dvh 的舊瀏覽器墊底(不留的話整條 height 會失效、視窗塌成一條)。\n   --m-nav-h 沒人設時 fallback 0 剛好正確:那代表 afk-mobile 關著、根本沒有底部導覽。 */\n.dograce-win{position:fixed;z-index:74;width:min(94vw,430px);display:flex;flex-direction:column;\n  height:min(calc((100vh - var(--orig-bar-h,0px) - var(--m-nav-h,0px)) * .92),760px);\n  height:min(calc((100dvh - var(--orig-bar-h,0px) - var(--m-nav-h,0px)) * .92),760px);\n  border:2px solid #8b6a2f;border-radius:12px;background:#0f1621f5;box-shadow:0 18px 40px #000c;color:#e2e8f0;\n  user-select:none;touch-action:none;font-family:Arial,\"Microsoft JhengHei\",sans-serif}\n.dograce-win.is-min{height:auto}\n.dograce-head{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:6px;padding:8px 10px;cursor:grab;\n  color:#fff3c4;border-bottom:1px solid #8b6a2f;border-radius:10px 10px 0 0;\n  background:linear-gradient(135deg,#3d2b0e,#9b7629,#5f4517,#b28c38,#34240d)}\n.dograce-title{font-weight:900;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.dograce-phase{font-weight:600;font-size:12px;color:#fde68a}\n.dograce-headbtns{display:flex;gap:4px;flex:0 0 auto}\n.dograce-hb{width:26px;height:26px;border:1px solid #d9bd70;border-radius:6px;background:#151b25;color:#fff3cf;font-size:13px;line-height:1;cursor:pointer;padding:0}\n.dograce-hb:hover{background:#243040}\n.dograce-body{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}\n/* 分頁 */\n.dograce-tabs{flex:0 0 auto;display:flex;border-bottom:1px solid #33414d}\n.dograce-tab{flex:1;padding:8px 4px;background:#141c28;color:#94a3b8;border:0;border-right:1px solid #33414d;font-size:13px;font-weight:700;cursor:pointer}\n.dograce-tab:last-child{border-right:0}\n.dograce-tab.is-active{background:#1e2b3d;color:#fde68a;box-shadow:inset 0 -2px 0 #b28c38}\n.dograce-panel{flex:1;min-height:0;position:relative;overflow:hidden}\n/* 大 U 型賽道 */\n.dograce-trackview{position:relative;width:100%;height:100%;background:radial-gradient(ellipse at 50% 12%,#14241a,#0a1109);overflow:hidden}\n#dograce-svg{width:100%;height:100%;display:block}\n.dograce-band{fill:#1f3324;stroke:#3c5a3f;stroke-width:1.5;opacity:.95}\n.dograce-laneline{fill:none;stroke:#ffffff26;stroke-width:.8;stroke-dasharray:3 3}\n.dograce-line{stroke:#e2e8f0;stroke-width:3;stroke-dasharray:3 2;opacity:.85}\n.dograce-finish{stroke:#fbbf24;opacity:1;stroke-dasharray:none;stroke-width:4}\n.dograce-dogs{position:absolute;inset:0;pointer-events:none}\n.dograce-dog{position:absolute;transform:translate(-50%,-66%);display:flex;flex-direction:column;align-items:center;transition:left .08s linear,top .08s linear}\n.dograce-dog img{width:44px;height:44px;object-fit:contain;image-rendering:pixelated;filter:drop-shadow(0 3px 3px #000b)}\n.dograce-plate{font-size:10px;font-weight:700;line-height:1;color:#f8fafc;background:#0b1220dd;border:1px solid;border-radius:4px;padding:1px 4px;margin-bottom:2px;white-space:nowrap;text-shadow:0 1px 2px #000}\n.dograce-plate b{display:inline-block;color:#0b1220;border-radius:3px;padding:0 3px;margin-right:2px;font-weight:900}\n.dograce-overlay{position:absolute;left:0;right:0;top:0;z-index:5;text-align:center;pointer-events:none;padding:6px 8px}\n/* 終點在賽道上方,所以獲勝框改貼下緣(U 型彎道以下本來就是空的),不擋衝線畫面 */\n.dograce-overlay.is-result{top:auto;bottom:10px;z-index:500}\n.dograce-ov-top{display:inline-block;font-size:14px;font-weight:800;color:#fde68a;text-shadow:0 1px 3px #000,0 0 6px #000;background:#0b1220d9;border-radius:7px;padding:3px 9px}\n.dograce-ov-panel{display:inline-block;background:#0b1220e6;border:1px solid #8b6a2f;border-radius:9px;padding:5px 11px}\n.dograce-ov-mid{margin-top:38%;font-size:22px;font-weight:900;color:#fbbf24;text-shadow:0 2px 6px #000}\n.dograce-ov-win{font-size:20px;font-weight:900;color:#fff;text-shadow:0 2px 6px #000,0 0 10px #000}\n.dograce-ov-rank{margin-top:3px;font-size:13px;font-weight:700;color:#e2e8f0;text-shadow:0 1px 3px #000}\n.dograce-ov-rank span{margin:0 5px}\n/* 下注 / 紀錄 內容區可捲動 */\n.dograce-betwrap,.dograce-tkwrap{position:absolute;inset:0;overflow-y:auto;padding:9px;touch-action:manipulation;background:#0f1621}\n.dograce-prev{margin:2px 0 8px;padding:5px 8px;border:1px solid #33414d;border-radius:6px;background:#141c28;font-size:12px;color:#cbd5e1}\n.dograce-betbar{display:flex;align-items:center;gap:6px;margin-bottom:6px;font-size:13px;font-weight:800;color:#fde68a}\n.dograce-cur{flex:1;min-width:0;padding:5px 6px;border:1px solid #475569;border-radius:6px;background:#141c28;color:#cbd5e1;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.dograce-cur.is-on{border-color:#d9bd70;background:#2a2410;color:#fde68a}\n.dograce-chips{display:flex;align-items:center;gap:3px;margin-bottom:7px;font-size:11px;color:#94a3b8;font-weight:600}\n.dograce-chip{min-width:24px;height:22px;border:1px solid #475569;border-radius:5px;background:#1e293b;color:#e2e8f0;font-size:11px;cursor:pointer;padding:0 4px}\n.dograce-chip.is-on{background:#b28c38;color:#0b1220;border-color:#d9bd70;font-weight:800}\n.dograce-resultbar{margin-bottom:6px;padding:5px 7px;border:1px solid #475569;border-radius:6px;background:#141c28;font-size:12px;line-height:1.5}\n.dograce-resultbar b{margin-right:4px}\n.dograce-photo{color:#fca5a5;font-weight:800}\n.dograce-doglist{display:flex;flex-direction:column;gap:4px}\n.dograce-dogcard{display:flex;align-items:center;gap:6px;padding:5px 6px;border:1px solid #33414d;border-radius:7px;background:#161f2c}\n.dograce-num{flex:0 0 auto;width:20px;height:20px;border-radius:5px;color:#0b1220;font-weight:900;font-size:12px;display:flex;align-items:center;justify-content:center}\n.dograce-name{flex:1;min-width:0;font-size:13px;font-weight:700;line-height:1.15;display:flex;flex-direction:column}\n.dograce-name small{font-size:10px;font-weight:400;color:#94a3b8}\n.dograce-odds{flex:0 0 auto;font-size:13px;font-weight:800;color:#fbbf24;text-align:right}\n.dograce-odds small{display:block;font-size:9.5px;font-weight:600;color:#94a3b8}\n.dograce-mine{display:inline-block;font-size:10px;color:#6ee7b7;border:1px solid #10b981;border-radius:4px;padding:0 4px}\n.dograce-dry{display:inline-block;font-size:10px;color:#fcd34d;border:1px solid #b45309;border-radius:4px;padding:0 4px}\n.dograce-betbtn{flex:0 0 auto;padding:4px 9px;border:1px solid #16a34a;border-radius:6px;background:linear-gradient(135deg,#166534,#22c55e);color:#eafff1;font-weight:800;font-size:12px;cursor:pointer}\n.dograce-betbtn:hover{filter:brightness(1.12)}\n.dograce-lock{flex:0 0 auto;color:#64748b;width:44px;text-align:center}\n.dograce-foot{margin-top:7px;font-size:10px;color:#64748b;text-align:center}\n/* 紀錄面板 */\n.dograce-tkhead{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;font-size:13px;font-weight:800;color:#fde68a}\n.dograce-clear{border:1px solid #475569;border-radius:5px;background:#1e293b;color:#cbd5e1;font-size:10px;padding:3px 6px;cursor:pointer}\n.dograce-empty{padding:22px 8px;text-align:center;color:#64748b;font-size:12px}\n.dograce-tklist{display:flex;flex-direction:column;gap:5px}\n.dograce-tk{display:grid;grid-template-columns:1fr auto;grid-template-areas:\"main right\" \"sub right\";gap:1px 8px;padding:6px 8px;border:1px solid #33414d;border-left-width:4px;border-radius:6px;background:#161f2c}\n.dograce-tk.pend{border-left-color:#64748b}\n.dograce-tk.win{border-left-color:#fbbf24;background:#2a2410}\n.dograce-tk.lose{border-left-color:#7f1d1d;opacity:.75}\n.dograce-tk-main{grid-area:main;font-size:13px}\n.dograce-tk-odds{font-size:11px;color:#94a3b8}\n.dograce-tk-sub{grid-area:sub;font-size:10px;color:#64748b}\n.dograce-tk-right{grid-area:right;display:flex;flex-direction:column;align-items:flex-end;justify-content:center;gap:3px}\n.dograce-tk-badge{font-size:11px;font-weight:700}\n.dograce-tk-pay{font-size:11px;color:#6ee7b7;font-weight:700}\n/* 縮球 */\n.dograce-ball{position:fixed;z-index:74;width:56px;height:56px;border-radius:50%;border:2px solid #d9bd70;\n  background:radial-gradient(circle at 40% 35%,#3d2b0e,#0f1621);box-shadow:0 6px 16px #000b;color:#fde68a;\n  display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer;touch-action:none;user-select:none}\n.dograce-ball-ico{font-size:20px;line-height:1}\n.dograce-ball-cd{font-size:10px;font-weight:800;line-height:1;margin-top:1px}\n/* 縮球階段色：一眼看出能不能押注 / 開賽倒數 */\n.dograce-ball.db-bet{border-color:#22c55e;box-shadow:0 6px 16px #000b,0 0 10px #22c55e88;color:#bbf7d0}\n.dograce-ball.db-parade{border-color:#f59e0b;box-shadow:0 6px 16px #000b,0 0 12px #f59e0bcc;color:#fde68a;animation:dograce-pulse 1s ease-in-out infinite}\n.dograce-ball.db-race{border-color:#ef4444;box-shadow:0 6px 16px #000b,0 0 14px #ef4444cc;color:#fecaca;animation:dograce-pulse .7s ease-in-out infinite}\n.dograce-ball.db-result{border-color:#d9bd70;box-shadow:0 6px 16px #000b,0 0 10px #d9bd7099;color:#fde68a}\n@keyframes dograce-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.1)}}\n@media(max-width:760px){\n  .dograce-win{width:96vw;\n    height:calc((100vh - var(--orig-bar-h,0px) - var(--m-nav-h,0px)) * .96);\n    height:calc((100dvh - var(--orig-bar-h,0px) - var(--m-nav-h,0px)) * .96)}\n  .dograce-dog img{width:50px;height:50px}\n  .dograce-plate{font-size:11px}\n}\n"; (document.head || document.documentElement).appendChild(st); })();

    // ---- 時間常數（一場 5 分鐘；全部具名，方便調節奏） ----
    var CYCLE_MS = 300000;      // 一場總長（5 分鐘）
    var BET_MS = 240000;        // 下注/看狀態 [0,4分)
    var PARADE_MS = 250000;     // 封盤入閘 [4分,4分10秒) → 10 秒
    var RACE_MS = 270000;       // 比賽 [4分10秒,4分30秒) → 20 秒
    // RESULT [4分30秒,5分) → 結算+等待下一場 30 秒
    var RACE_DUR = RACE_MS - PARADE_MS;   // 比賽動畫時長

    // ---- 經濟常數 ----
    var HOUSE_EDGE = 0.1;               // 莊家抽成（金幣、龍鑽共用同一組賠率）
    var LEGACY_TICKET_PRICE = 10000;    // 舊存檔「一張票」的面額，只用來換算舊紀錄
    var TICKET_KEEP = 40;               // 已結算紀錄的保留上限（未結算的不受限、永不自動清）
    var CUR_GOLD = 'gold', CUR_DIA = 'dia';
    var GOLD_CHIPS = [                  // 金幣籌碼（押注額）
        { v: 10000, label: '1萬' }, { v: 100000, label: '10萬' },
        { v: 1000000, label: '100萬' }, { v: 10000000, label: '1000萬' }
    ];
    var DIA_CHIPS = [                   // 龍鑽籌碼（顆）
        { v: 1, label: '1' }, { v: 5, label: '5' }, { v: 10, label: '10' }, { v: 50, label: '50' }
    ];

    // ---- 固定狗群（跨場固定身分；由強到弱＝賽道 1~8 號） ----
    var DOGS = [
        { name: '詹丕', form: '杜賓狗', color: '#ef4444', baseRating: 10.0, variance: 0.15 },
        { name: '杰侖', form: '狼', color: '#3b82f6', baseRating: 8.6, variance: 0.22 },
        { name: '卡丕尼', form: '柯利', color: '#22c55e', baseRating: 7.2, variance: 0.34 },
        { name: '強森', form: '牧羊犬', color: '#eab308', baseRating: 6.1, variance: 0.42 },
        { name: '摸索', form: '哈士奇', color: '#a855f7', baseRating: 5.2, variance: 0.52 },
        { name: '莫卡妮', form: '小獵犬', color: '#ec4899', baseRating: 4.1, variance: 0.70 },
        { name: '子彈', form: '狐狸', color: '#f97316', baseRating: 3.1, variance: 0.85 },
        { name: '快樂', form: '聖伯納犬', color: '#14b8a6', baseRating: 2.2, variance: 0.78 }
    ];
    var N_DOGS = DOGS.length;
    var STATES = [
        { label: '極佳', emoji: '🔥', mod: 2.4 },
        { label: '良好', emoji: '😊', mod: 1.1 },
        { label: '普通', emoji: '😐', mod: 0.0 },
        { label: '欠佳', emoji: '😰', mod: -1.2 },
        { label: '低迷', emoji: '🥶', mod: -2.6 }
    ];
    var STATE_PICK_W = [1, 2, 3, 2, 1];
    var TEMP = 3.0;   // 由「戰力」換算勝率的溫度：越大越接近均勢、冷門越容易出

    // 各狗的長期勝率（只看基礎實力、不含當日狀態）。用來把「連幾場沒贏才算異常」
    // 換算成每隻狗自己的標準——最弱的狗平均 38 場才贏一次，跟最強的用同一個場數門檻，
    // 它會永遠掛著「很久沒贏」的標記，那個提示就變成壁紙、沒有訊息量。
    var BASE_PROB = (function () {
        var w = [], s = 0, i;
        for (i = 0; i < DOGS.length; i++) { w.push(Math.exp(DOGS[i].baseRating / TEMP)); s += w[i]; }
        for (i = 0; i < w.length; i++) w[i] /= s;
        return w;
    })();

    // ---- 跑法劇本（每場抽一種；決定冠軍的加速曲線、二名怎麼追、冠亞終點差多少） ----
    //  wexp/sexp = 冠軍／二名的加速曲線：<1 前段就衝、>1 後段才爆。gap = 冠亞終點差距。
    var SCRIPTS = [
        { key: 'comeback', w: 32, wexp: [1.45, 1.75], sexp: [0.60, 0.80], gap: [0.010, 0.030] },   // 最後直道逆轉
        { key: 'nearmiss', w: 28, wexp: [0.95, 1.15], sexp: [1.50, 1.80], gap: [0.002, 0.008] },   // 追到剩一個鼻尖，惜敗
        { key: 'wire', w: 22, wexp: [0.60, 0.80], sexp: [1.35, 1.65], gap: [0.012, 0.038] },       // 冠軍一路領先、後面苦追
        { key: 'duel', w: 18, wexp: [0.95, 1.10], sexp: null, gap: [0.002, 0.006] }                // 兩隻全程咬住（二名曲線比照冠軍，不用 sexp）
    ];
    var MID_WOBBLE = 2.5;   // 三名以後的擺盪倍率（太大會變瞬移、太小就變成排隊跑完）
    var WOB_SKEW = 0.7;     // 擺盪包絡線的偏斜：<1 讓擺盪提早發生（開賽沒多久就在你追我趕，不是跑到中段才動）
    // 加速曲線混進一份等速成分。純 u^exp 在 exp<1 時是一路減速,終點前會慢到剩四成速度＝
    // 畫面上像停下來等後面追上(很怪)。混了等速之後速度只在 0.8~1.4 倍之間變化,
    // 「前段衝／後段爆」的相對關係還在,但不會有狗在原地空轉。
    var LINEAR_MIX = 0.45;
    var DROUGHT_FACTOR = 2.5;             // 連敗到「自己平均等待場數」的幾倍才算異常（各狗門檻不同）
    var DROUGHT_MIN_SHOW = 6;             // 再強的狗也要連敗到這個數才值得標
    var DROUGHT_MAX = 200;                // 回看上限（防呆，不會無止境往回算）
    var UPSET_ODDS = 15;                  // 冠軍賠率高過這個就算大爆冷

    // ---- 時鐘（可被 debug 覆寫，供測試強制階段） ----
    var _nowOverride = null;
    function nowMs() { return (_nowOverride != null) ? _nowOverride : Date.now(); }

    // ---- 種子 PRNG ----
    function hash32(n) {
        n = n >>> 0;
        n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
        n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16;
        return n >>> 0;
    }
    function mulberry32(a) {
        return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function pickWeighted(rng, weights) {
        var s = 0, i; for (i = 0; i < weights.length; i++) s += weights[i];
        var r = rng() * s;
        for (i = 0; i < weights.length; i++) { r -= weights[i]; if (r < 0) return i; }
        return weights.length - 1;
    }
    function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
    function smooth(x) { x = clamp01(x); return x * x * (3 - 2 * x); }

    // ---- 階段判定 ----
    function phaseOf(now) {
        var raceId = Math.floor(now / CYCLE_MS);
        var e = now - raceId * CYCLE_MS;
        var phase;
        if (e < BET_MS) phase = 'bet';
        else if (e < PARADE_MS) phase = 'parade';
        else if (e < RACE_MS) phase = 'race';
        else phase = 'result';
        return { raceId: raceId, e: e, phase: phase };
    }

    // ---- 一場的資料 ----
    // 拆成兩段:raceHead 只算到「誰贏」(狀態、賠率、冠軍),動畫參數留給 seededRace。
    // 查歷史冠軍(近況、連敗場數、票根結算)一次要翻幾十上百場,只需要冠軍是誰——
    // 走 head 就不必替每一場產生完整的動畫資料,快取也只留一個整數。
    var _raceCache = {}, _winnerCache = {};
    function raceHead(raceId) {
        var rng = mulberry32(hash32(raceId));
        var i, dogs = [];
        for (i = 0; i < N_DOGS; i++) {
            var base = DOGS[i];
            var st = pickWeighted(rng, STATE_PICK_W);
            var stateMod = STATES[st].mod * (0.6 + base.variance);
            var power = base.baseRating + stateMod;
            dogs.push({
                idx: i, name: base.name, form: base.form, color: base.color, variance: base.variance,
                stateIdx: st, state: STATES[st].label, stateEmoji: STATES[st].emoji, power: power
            });
        }
        var sumW = 0;
        for (i = 0; i < N_DOGS; i++) { dogs[i]._w = Math.exp(dogs[i].power / TEMP); sumW += dogs[i]._w; }
        for (i = 0; i < N_DOGS; i++) {
            dogs[i].prob = dogs[i]._w / sumW;
            dogs[i].odds = Math.max(1.2, Math.round((1 / dogs[i].prob) * (1 - HOUSE_EDGE) * 10) / 10);
        }
        var winner = pickWeighted(rng, dogs.map(function (d) { return d._w; }));
        _winnerCache[raceId] = winner;
        return { rng: rng, dogs: dogs, winner: winner };
    }
    function seededRace(raceId) {
        if (_raceCache[raceId]) return _raceCache[raceId];
        var head = raceHead(raceId), rng = head.rng, dogs = head.dogs, winner = head.winner;
        var i, rest = [];
        for (i = 0; i < N_DOGS; i++) if (i !== winner) rest.push({ idx: i, s: dogs[i].power + (rng() - 0.5) * 3 });
        rest.sort(function (a, b) { return b.s - a.s; });
        var order = [winner].concat(rest.map(function (o) { return o.idx; }));
        var rankOf = {}; for (i = 0; i < order.length; i++) rankOf[order[i]] = i;

        // 每場抽一種跑法劇本。關鍵是「後段猛追的那隻(charger)」跟冠軍是分開的——
        // 追得過＝逆轉、追不過＝惜敗,所以每場都有人殺上來,但不是每場都追得過。
        var sc = SCRIPTS[pickWeighted(rng, SCRIPTS.map(function (s) { return s.w; }))];
        var second = order[1];
        var charger = (sc.key === 'comeback') ? winner : second;
        var gap = sc.gap[0] + rng() * (sc.gap[1] - sc.gap[0]);       // 冠亞終點差距
        var spread = 0.012 + rng() * 0.033;                          // 三名以後散開程度,每場不同
        var winnerExp = sc.wexp[0] + rng() * (sc.wexp[1] - sc.wexp[0]);
        var anim = [];
        for (i = 0; i < N_DOGS; i++) {
            var rank = rankOf[i];
            var finish = rank === 0 ? 1.0 : (1.0 - gap - (rank - 1) * spread);
            var exp;
            if (i === winner) exp = winnerExp;
            else if (i === second) exp = (sc.key === 'duel') ? winnerExp + (rng() - 0.5) * 0.1 : sc.sexp[0] + rng() * (sc.sexp[1] - sc.sexp[0]);
            else exp = 0.9 + rng() * 0.25;   // 中段這群的曲線要接近,才會一路擠在一起換位(差太多就各跑各的)
            // 前二名的曲線要乾淨(劇本才看得出來);其餘放大擺盪,讓中段真的互相超車。
            // ⚠ 放大振幅一定要同時壓低頻率:擺盪的變化率會蓋過前進速度,狗就會在畫面上往後滑(實測過)。
            var boosted = (i !== winner && i !== charger);
            anim.push({
                finish: Math.max(0.05, finish),
                exp: Math.max(0.5, Math.min(1.9, exp)),
                wAmp: (0.045 + dogs[i].variance * 0.075) * (boosted ? MID_WOBBLE : 1),
                wFreq: boosted ? (0.6 + rng() * 0.7) : (1.2 + rng() * 1.2),
                wPhase: rng() * Math.PI * 2
            });
        }
        var race = {
            raceId: raceId, startMs: raceId * CYCLE_MS, dogs: dogs, order: order, rankOf: rankOf,
            winner: winner, script: sc.key, charger: charger, gap: gap, anim: anim
        };
        // 播報「殺上來了」要知道它中段落在哪 → 先算好,免得每幀重算
        race.chargerMidRank = rankAt(race, charger, 0.5);
        _raceCache[raceId] = race;
        return race;
    }

    // 沿賽道進度：u = 比賽進度 0..1 → 該狗 progress 0..1（純函式，中途進場一致）
    function progressAt(race, dogIdx, u) {
        u = clamp01(u);
        var a = race.anim[dogIdx];
        var shape = (LINEAR_MIX * u + (1 - LINEAR_MIX) * Math.pow(u, a.exp)) * a.finish;
        var wob = a.wAmp * Math.sin(Math.PI * 2 * (a.wFreq * u + a.wPhase)) * Math.pow(u, WOB_SKEW) * (1 - u);
        var p = shape + wob;
        if (p < 0) p = 0;
        var cap = (dogIdx === race.winner) ? 1.0 : a.finish;   // 各自封在自己的終點值,鼻尖差距才做得出來
        if (p > cap) p = cap;
        return p;
    }
    function rankAt(race, dogIdx, u) {
        var p = progressAt(race, dogIdx, u), r = 0;
        for (var i = 0; i < N_DOGS; i++) if (i !== dogIdx && progressAt(race, i, u) > p) r++;
        return r;
    }
    function orderAt(race, u) {
        var arr = [];
        for (var i = 0; i < N_DOGS; i++) arr.push({ i: i, p: progressAt(race, i, u) });
        arr.sort(function (a, b) { return b.p - a.p; });
        return arr;
    }
    function gapWord(g) {
        if (g < 0.005) return '一個鼻尖';
        if (g < 0.014) return '半個身位';
        if (g < 0.032) return '一個身位';
        return '好幾個身位';
    }
    function winnerOf(raceId) {
        var w = _winnerCache[raceId];
        return (w === undefined) ? raceHead(raceId).winner : w;
    }
    function recentForm(dogIdx, curRaceId, K) {
        var w = 0, total = 0;
        for (var r = curRaceId - K; r < curRaceId; r++) { if (r < 0) continue; total++; if (winnerOf(r) === dogIdx) w++; }
        return { w: w, total: total };
    }
    // 連續幾場沒贏（下注頁的「該它了」提示；只回看有限場數，不去翻整個歷史）
    function droughtOf(dogIdx, curRaceId) {
        var n = 0;
        for (var r = curRaceId - 1; r >= 0 && n < DROUGHT_MAX; r--) {
            if (winnerOf(r) === dogIdx) break;
            n++;
        }
        return n;
    }
    // 這隻狗要連敗幾場才算「異常」：以自己的平均等待場數（1/勝率）為基準
    function droughtThreshold(dogIdx) {
        return Math.max(DROUGHT_MIN_SHOW, Math.round(DROUGHT_FACTOR / BASE_PROB[dogIdx]));
    }

    // ================= 下注 / 紀錄 =================
    // 龍鑽由潘朵拉黑市(js/24)那份跨角色共用資料保管;API 不在就安靜停用龍鑽玩法,金幣照常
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
    // 龍鑽動了就得確認紀錄真的落盤(兩份資料不同步＝重複入袋)。補跑中 saveGame 也回 false → 一律當沒成功、退回去。
    function persistOk() {
        try { return typeof saveGame === 'function' && saveGame() === true; }
        catch (e) { console.warn('[dograce] saveGame failed', e); return false; }
    }

    function ensureTickets() {
        if (typeof player === 'undefined' || !player) return null;
        if (!Array.isArray(player.raceTickets)) player.raceTickets = [];
        return player.raceTickets;
    }
    function ticketCur(tk) { return tk.cur === CUR_DIA ? CUR_DIA : CUR_GOLD; }   // 沒有 cur 欄位的舊紀錄＝金幣
    function ticketStake(tk) {
        if (tk.stake > 0) return Math.floor(tk.stake);
        return Math.floor((tk.count || 0) * LEGACY_TICKET_PRICE);   // 舊紀錄以「張」記
    }
    function payoutOf(cur, stake, odds) {
        var raw = stake * odds;
        return cur === CUR_DIA ? Math.floor(raw) : Math.round(raw);   // 龍鑽捨去,不讓取整倒送
    }
    function ticketPayout(tk) { return payoutOf(ticketCur(tk), ticketStake(tk), tk.odds || 0); }
    function betsThisRace(raceId) {
        var out = {};
        out[CUR_GOLD] = { total: 0, byDog: {} };
        out[CUR_DIA] = { total: 0, byDog: {} };
        var t = ensureTickets(); if (!t) return out;
        for (var i = 0; i < t.length; i++) {
            var tk = t[i]; if (tk.raceId !== raceId) continue;
            var side = out[ticketCur(tk)], s = ticketStake(tk);
            side.total += s;
            side.byDog[tk.dogIdx] = (side.byDog[tk.dogIdx] || 0) + s;
        }
        return out;
    }
    function goldBalance() { return (typeof player !== 'undefined' && player && player.gold) || 0; }
    function balanceOf(cur) { return cur === CUR_DIA ? diaBalance() : goldBalance(); }

    function placeBet(dogIdx, amount, cur) {
        cur = (cur === CUR_DIA) ? CUR_DIA : CUR_GOLD;
        amount = Math.floor(amount);
        if (typeof player === 'undefined' || !player || !player.cls) { logMsg('尚未載入角色，無法下注。', true); return false; }
        var ph = phaseOf(nowMs());
        if (ph.phase !== 'bet') { logMsg('已封盤，等下一場再下注。', true); return false; }
        if (!(amount > 0)) return false;
        if (cur === CUR_DIA && !diaReady()) { logMsg('龍之鑽石系統未就緒。', true); return false; }
        if (balanceOf(cur) < amount) { logMsg(cur === CUR_DIA ? '龍之鑽石不足。' : '金幣不足。', true); return false; }
        var dog = seededRace(ph.raceId).dogs[dogIdx];
        var t = ensureTickets();
        var tk = { raceId: ph.raceId, dogIdx: dogIdx, dogName: dog.name, cur: cur, stake: amount, odds: dog.odds, claimed: false };
        if (cur === CUR_DIA) {
            var paid = diaAdjust(-amount);
            if (!paid.ok) { logMsg(paid.error, true); return false; }
            t.push(tk);
            if (!persistOk()) {
                t.pop(); diaAdjust(amount);
                logMsg('存檔沒成功，已退回 ' + fmtAmt(cur, amount) + '。', true);
                return false;
            }
            refreshUI();
        } else {
            player.gold -= amount;
            t.push(tk);
            afterGoldChange();
        }
        logMsg('下注 ' + dog.name + '　' + fmtAmt(cur, amount));
        return true;
    }
    // 開獎＝那場已經跑完:同一場要等 result 階段才算數(race 階段冠軍雖已固定,提早結算等於劇透)
    function ticketResult(tk, ph) {
        if (tk.raceId > ph.raceId || (tk.raceId === ph.raceId && ph.phase !== 'result')) return 'pending';
        return (winnerOf(tk.raceId) === tk.dogIdx) ? 'win' : 'lose';
    }
    // 開獎即自動入袋(紀錄只留結果)。金幣與紀錄同一份存檔、直接加即可;龍鑽在另一份共用資料,
    // 先入袋成功才標記,存檔沒成功就把龍鑽整批退回——不留「入袋了卻沒標記」的半結算狀態。
    function settleWins() {
        if (typeof player === 'undefined' || !player || !player.cls) return null;
        var t = ensureTickets(); if (!t || !t.length) return null;
        var ph = phaseOf(nowMs()), i, c;
        var hits = {}, sum = {}, paid = {};
        hits[CUR_GOLD] = []; hits[CUR_DIA] = [];
        sum[CUR_GOLD] = 0; sum[CUR_DIA] = 0;
        paid[CUR_GOLD] = 0; paid[CUR_DIA] = 0;
        for (i = 0; i < t.length; i++) {
            if (t[i].claimed || ticketResult(t[i], ph) !== 'win') continue;
            c = ticketCur(t[i]);
            hits[c].push(t[i]); sum[c] += ticketPayout(t[i]);
        }
        if (hits[CUR_DIA].length) {
            var got = diaAdjust(sum[CUR_DIA]);
            if (got.ok) {
                for (i = 0; i < hits[CUR_DIA].length; i++) hits[CUR_DIA][i].claimed = true;
                paid[CUR_DIA] = sum[CUR_DIA];
            } else logMsg(got.error + '　中獎的龍之鑽石稍後會自動補入。', true);
        }
        if (hits[CUR_GOLD].length) {
            player.gold = goldBalance() + sum[CUR_GOLD];
            for (i = 0; i < hits[CUR_GOLD].length; i++) hits[CUR_GOLD][i].claimed = true;
            paid[CUR_GOLD] = sum[CUR_GOLD];
        }
        if (!paid[CUR_GOLD] && !paid[CUR_DIA]) return null;
        if (!persistOk() && paid[CUR_DIA]) {
            // 龍鑽在另一份資料,沒落盤就得退回;金幣沒落盤＝下次載入時金幣與紀錄一起回到結算前,本來就一致
            for (i = 0; i < hits[CUR_DIA].length; i++) hits[CUR_DIA][i].claimed = false;
            diaAdjust(-paid[CUR_DIA]);
            paid[CUR_DIA] = 0;
            logMsg('存檔沒成功，中獎的龍之鑽石稍後會自動補入。', true);
        }
        [CUR_GOLD, CUR_DIA].forEach(function (k) {
            if (!paid[k]) return;
            var list = hits[k];
            logMsg('🎉 ' + (list.length === 1 ? list[0].dogName + ' 中獎！' : '賽狗中獎 ' + list.length + ' 筆！') +
                '自動入袋 ' + fmtAmt(k, paid[k]));
        });
        refreshUI();
        return paid;
    }
    function pruneTickets() {
        var t = ensureTickets(); if (!t) return;
        var ph = phaseOf(nowMs()), removable = [];
        for (var i = 0; i < t.length; i++) { var res = ticketResult(t[i], ph); if (t[i].claimed || res === 'lose') removable.push(i); }
        var over = removable.length - TICKET_KEEP;
        if (over > 0) {
            var kill = {};
            for (var k = 0; k < over; k++) kill[removable[k]] = true;
            player.raceTickets = t.filter(function (_, idx) { return !kill[idx]; });
        }
    }
    function clearFinishedTickets() {
        var t = ensureTickets(); if (!t) return;
        var ph = phaseOf(nowMs());
        player.raceTickets = t.filter(function (tk) { var res = ticketResult(tk, ph); return !(tk.claimed || res === 'lose'); });
        if (typeof saveGame === 'function') saveGame();
        renderTicketPanel();
    }
    function refreshUI() { if (typeof updateUI === 'function') { try { updateUI(); } catch (e) { } } }
    function afterGoldChange() {
        if (typeof saveGame === 'function') saveGame();
        refreshUI();
    }
    function logMsg(msg, warn) {
        if (typeof logSys === 'function') logSys(warn ? '<span class="text-amber-300">🐕 ' + msg + '</span>' : '🐕 ' + msg);
    }
    function fmtAmt(cur, n) {   // 精確：日誌、餘額
        return cur === CUR_DIA ? '💎 ' + n.toLocaleString() + ' 顆' : '💰 ' + n.toLocaleString();
    }
    function dogTag(i) { return '<b style="color:' + DOGS[i].color + '">' + DOGS[i].name + '</b>'; }
    function fmtShort(cur, n) {   // 縮寫：狗卡上「已押 / 贏多少」這種塞不下全長數字的地方
        if (cur === CUR_DIA) return String(n);
        if (n >= 1e8) return (n / 1e8).toFixed(1).replace(/\.0$/, '') + '億';
        if (n >= 1e6) return Math.round(n / 1e4).toLocaleString() + '萬';
        if (n >= 1e4) return (n / 1e4).toFixed(1).replace(/\.0$/, '') + '萬';
        return String(n);
    }

    // ================= UI：浮動視窗 / 縮球 / 大 U 型賽道 =================
    var WIN_POS = 'dograce_winpos', BALL_POS = 'dograce_ballpos';
    var _raf = null, _lastSec = -1, _tab = 'race';
    var _betCur = CUR_GOLD, _chipIdx = 0;   // 籌碼記「第幾顆」,切幣別時位置不變
    var _subview = '', _subviewRaceId = -1, _seenResult = {};

    function chipsOf(cur) { return cur === CUR_DIA ? DIA_CHIPS : GOLD_CHIPS; }
    function curChip() {
        var list = chipsOf(_betCur);
        return list[Math.max(0, Math.min(list.length - 1, _chipIdx))].v;
    }

    function el(id) { return document.getElementById(id); }
    function fmtCountdown(ms) {
        var s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60); s = s % 60;
        return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }
    function fmtRaceLabel(raceId) {
        var d = new Date(raceId * CYCLE_MS), p = function (n) { return (n < 10 ? '0' : '') + n; };
        return p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ' 場 #' + (((raceId % 10000) + 10000) % 10000);
    }

    window.openRaceWindow = function () {
        var win = el('dograce-win');
        if (!win) {
            win = document.createElement('div');
            win.id = 'dograce-win';
            win.className = 'dograce-win';
            win.innerHTML =
                '<div class="dograce-head" id="dograce-head">' +
                '<div class="dograce-title">🐕 賽狗場<span id="dograce-phase" class="dograce-phase"></span></div>' +
                '<div class="dograce-headbtns">' +
                '<button type="button" class="dograce-hb" data-act="ball" title="縮成小球">●</button>' +
                '<button type="button" class="dograce-hb" data-act="min" title="收合/展開">－</button>' +
                '<button type="button" class="dograce-hb" data-act="close" title="關閉">✖</button>' +
                '</div></div>' +
                '<div class="dograce-body" id="dograce-body">' +
                '<div class="dograce-tabs">' +
                '<button type="button" class="dograce-tab" data-tab="race">🏁 賽事</button>' +
                '<button type="button" class="dograce-tab" data-tab="tickets">📜 紀錄</button>' +
                '</div>' +
                '<div class="dograce-panel" id="dograce-panel"></div>' +
                '</div>';
            document.body.appendChild(win);
            makeDraggable(win, el('dograce-head'));
            restorePos(win, WIN_POS, { right: 12, top: 64 });
            win.addEventListener('click', onWinClick);
            ensureVisObserver();
        }
        win.style.display = '';
        var ball = el('dograce-ball'); if (ball) ball.style.display = 'none';
        _tab = 'race'; _subview = '';
        settleWins();   // 關掉遊戲期間開的獎沒人結算,開視窗先補完
        pruneTickets();
        syncTabs();
        applyView(nowMs());
        startLoop();
        updateVisibility();
    };

    function onWinClick(e) {
        var b = e.target.closest('[data-act]');
        if (b) {
            var act = b.getAttribute('data-act');
            if (act === 'close') return closeRace();
            if (act === 'min') {
                var body = el('dograce-body'), win = el('dograce-win');
                var hid = win.classList.toggle('is-min');
                body.style.display = hid ? 'none' : '';
                b.textContent = hid ? '＋' : '－';
                return;
            }
            if (act === 'ball') return toBall();
            return;
        }
        var tab = e.target.closest('[data-tab]');
        if (tab) { _tab = tab.getAttribute('data-tab'); _subview = ''; syncTabs(); applyView(nowMs()); return; }
        var cur = e.target.closest('[data-cur]');
        if (cur) { _betCur = cur.getAttribute('data-cur') === CUR_DIA ? CUR_DIA : CUR_GOLD; renderBetPanel(); return; }
        var chip = e.target.closest('[data-chip]');
        if (chip) { _chipIdx = parseInt(chip.getAttribute('data-chip'), 10); renderBetPanel(); return; }
        var dogBet = e.target.closest('[data-bet]');
        if (dogBet) {
            placeBet(parseInt(dogBet.getAttribute('data-bet'), 10), curChip(), _betCur);
            renderBetPanel();
            return;
        }
        if (e.target.closest('[data-clearticket]')) { clearFinishedTickets(); return; }
    }

    function closeRace() {
        var win = el('dograce-win'); if (win) win.style.display = 'none';
        var ball = el('dograce-ball'); if (ball) ball.style.display = 'none';
        stopLoop();
    }
    function toBall() {
        var win = el('dograce-win'); if (win) win.style.display = 'none';
        var ball = el('dograce-ball');
        if (!ball) {
            ball = document.createElement('div');
            ball.id = 'dograce-ball';
            ball.className = 'dograce-ball';
            ball.innerHTML = '<div class="dograce-ball-ico" id="dograce-ball-ico">🐕</div><div class="dograce-ball-cd" id="dograce-ball-cd">--:--</div>';
            document.body.appendChild(ball);
            makeDraggable(ball, ball, true);
            restorePos(ball, BALL_POS, { right: 14, bottom: 90 });
            ball.addEventListener('click', function () { if (ball._dragged) { ball._dragged = false; return; } window.openRaceWindow(); });
        }
        ball.style.display = '';
        ensureVisObserver();
        startLoop();
        updateVisibility();
    }

    function isMobileHidden() {
        // ⚠ afk-mobile 的檢視 class 是 mview-left/center/right,「戰鬥」=mview-center(沒有 mview-battle 這個名字——
        //   之前寫錯害手機上圓球永遠被藏,玩家在奇岩看不到入口)。
        // 浮動日誌開著時也要藏:日誌面板 z-index 9500 遠高於本視窗/圓球(74),留著只是埋在底下的一塊,
        //   矮螢幕上實測下注鈕直接點不到(elementFromPoint 打到日誌的關閉鈕)。拉高 z-index 不對——
        //   日誌是玩家自己叫出來的覆蓋層,不該被賽狗視窗壓過去。
        var b = document.body;
        if (!b.classList.contains('m-mobile')) return false;
        return !b.classList.contains('mview-center') || b.classList.contains('mlog-open');
    }
    // 手機切檢視(body class 變動)→重算顯示;球與視窗共用。⚠ 要在「純圓球」路徑也註冊(原本只在開過視窗才註冊,
    // 玩家只出圓球沒開視窗的話,切到戰鬥檢視也不會重新顯示/切走也不會藏)。
    var _visObs = null;
    function ensureVisObserver() {
        if (_visObs || typeof MutationObserver !== 'function' || !document.body) return;
        _visObs = new MutationObserver(updateVisibility);
        _visObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    function updateVisibility() {
        var hide = isMobileHidden();
        var win = el('dograce-win'), ball = el('dograce-ball');
        if (win && win.style.display !== 'none') win.style.visibility = hide ? 'hidden' : '';
        if (ball && ball.style.display !== 'none') ball.style.visibility = hide ? 'hidden' : '';
    }

    // ---- 拖曳 + 位置記憶 ----
    // 可用區域上緣：官方版指引橫幅是 fixed 貼在視窗頂端，賽狗視窗/小圈圈都是 fixed 定位，
    // 不夾住上緣就會被壓在橫幅底下。官方網域沒有橫幅 → 0 → 行為與原本完全一樣。
    // ⚠ 直接量 #_orig_pbar 元素（+6 安全邊距，與 afk-mobile 同準）——不可依賴外部函式/CSS 變數（afk-mobile 可能被關）。
    function barTop() {
        try { var b = document.getElementById('_orig_pbar'); if (b) { var h = b.getBoundingClientRect().height; if (h > 0) return Math.ceil(h) + 6; } } catch (_) { }
        return 0;
    }
    // 可用區域下緣:手機底部有導覽列,視窗不可壓到它底下(桌機沒導覽列 → 回視窗底,行為不變)
    function usableBottom() {
        try { var n = document.getElementById('m-nav');
              if (n && getComputedStyle(n).display !== 'none') return n.getBoundingClientRect().top; } catch (_) {}
        return innerHeight;
    }

    function makeDraggable(node, handle, isBall) {
        var drag = null;
        handle.addEventListener('pointerdown', function (e) {
            if (e.target.closest('button')) return;
            var r = node.getBoundingClientRect();
            drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
            node.style.left = r.left + 'px'; node.style.top = r.top + 'px';
            node.style.right = 'auto'; node.style.bottom = 'auto';
            try { handle.setPointerCapture(e.pointerId); } catch (_) { }
            e.preventDefault();
        });
        handle.addEventListener('pointermove', function (e) {
            if (!drag || drag.id !== e.pointerId) return;
            var bt = barTop();
            var maxX = Math.max(0, innerWidth - node.offsetWidth), maxY = Math.max(bt, usableBottom() - node.offsetHeight);
            node.style.left = Math.max(0, Math.min(maxX, e.clientX - drag.dx)) + 'px';
            node.style.top = Math.max(bt, Math.min(maxY, e.clientY - drag.dy)) + 'px';
            drag.moved = true; if (isBall) node._dragged = true;
        });
        function end(e) {
            if (!drag || drag.id !== e.pointerId) return;
            try { handle.releasePointerCapture(e.pointerId); } catch (_) { }
            if (drag.moved) savePos(node, isBall ? BALL_POS : WIN_POS);
            drag = null;
        }
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
    }
    function savePos(node, key) {
        try { localStorage.setItem(key, JSON.stringify({ left: parseInt(node.style.left, 10), top: parseInt(node.style.top, 10) })); } catch (e) { }
    }
    function restorePos(node, key, def) {
        var p = null;
        try { p = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { }
        var bt = barTop();
        if (p && typeof p.left === 'number') {
            node.style.left = Math.max(0, Math.min(innerWidth - 60, p.left)) + 'px';
            // 夾回可用範圍:上緣讓開橫幅、下緣讓開底部導覽。要用「這個節點實際的高度」——
            // 寫死 40 的話,視窗(數百 px)只保證露出 40px,存過的舊位置會讓整個下半截掉到導覽底下。
            node.style.top = Math.max(bt, Math.min(usableBottom() - (node.offsetHeight || 40), p.top)) + 'px';
            node.style.right = 'auto'; node.style.bottom = 'auto';
        } else {
            if (def.right != null) node.style.right = def.right + 'px';
            if (def.left != null) node.style.left = def.left + 'px';
            // 預設位置以「可用區域上緣」起算(不是視窗頂端)；再夾住下緣，免得讓開橫幅後反而掉出畫面底部
            if (def.top != null) {
                var t = def.top + bt;
                var h = node.offsetHeight;
                if (h) t = Math.max(bt, Math.min(t, usableBottom() - h));
                node.style.top = t + 'px';
            }
            if (def.bottom != null) node.style.bottom = def.bottom + 'px';
        }
    }

    // ---- 大 U 型賽道幾何（tall viewBox；狗填滿手機） ----
    var TW = 200, TH = 300, CX = 100, TOP = 20, CURVE_Y = 196, R0 = 24, LANE_W = 9;
    var _lanePaths = [], _laneLens = [];
    var STAGGER = 0.02;   // 外圈起點較前（於起跑時，隨比賽淡出）
    function laneRadius(j) { return R0 + j * LANE_W; }   // j=0 內圈(短)、7 外圈(長)
    function laneD(j) {
        var R = laneRadius(j), xl = CX - R, xr = CX + R;
        return 'M ' + xl + ' ' + TOP + ' L ' + xl + ' ' + CURVE_Y + ' A ' + R + ' ' + R + ' 0 0 0 ' + xr + ' ' + CURVE_Y + ' L ' + xr + ' ' + TOP;
    }
    function bandD() {
        var Ro = laneRadius(N_DOGS - 1) + LANE_W * 0.6, Ri = R0 - LANE_W * 0.6;
        var oL = CX - Ro, oR = CX + Ro, iL = CX - Ri, iR = CX + Ri;
        return 'M ' + oL + ' ' + TOP + ' L ' + oL + ' ' + CURVE_Y + ' A ' + Ro + ' ' + Ro + ' 0 0 0 ' + oR + ' ' + CURVE_Y + ' L ' + oR + ' ' + TOP +
            ' L ' + iR + ' ' + TOP + ' L ' + iR + ' ' + CURVE_Y + ' A ' + Ri + ' ' + Ri + ' 0 0 1 ' + iL + ' ' + CURVE_Y + ' L ' + iL + ' ' + TOP + ' Z';
    }
    function renderTrackView(ph) {
        var panel = el('dograce-panel'); if (!panel) return;
        var svg = '<svg id="dograce-svg" viewBox="0 0 ' + TW + ' ' + TH + '" preserveAspectRatio="xMidYMid meet">';
        svg += '<path class="dograce-band" d="' + bandD() + '"/>';
        for (var j = 0; j < N_DOGS; j++) svg += '<path class="dograce-laneline" id="dgl-' + j + '" d="' + laneD(j) + '"/>';
        var Ro = laneRadius(N_DOGS - 1), Ri = R0;
        svg += '<line class="dograce-line" x1="' + (CX - Ro - 5) + '" y1="' + TOP + '" x2="' + (CX - Ri + 5) + '" y2="' + TOP + '"/>';
        svg += '<line class="dograce-line dograce-finish" x1="' + (CX + Ri - 5) + '" y1="' + TOP + '" x2="' + (CX + Ro + 5) + '" y2="' + TOP + '"/>';
        svg += '</svg>';
        panel.innerHTML =
            '<div class="dograce-trackview">' +
            '<div class="dograce-overlay" id="dograce-overlay"></div>' + svg +
            '<div class="dograce-dogs" id="dograce-dogs"></div>' +
            '</div>';
        _lanePaths = []; _laneLens = [];
        for (var k = 0; k < N_DOGS; k++) { var pth = el('dgl-' + k); _lanePaths.push(pth); _laneLens.push(pth.getTotalLength()); }
        var html = '';
        for (var i = 0; i < N_DOGS; i++) {
            html += '<div class="dograce-dog" id="dgd-' + i + '">' +
                '<div class="dograce-plate" style="border-color:' + DOGS[i].color + '"><b style="background:' + DOGS[i].color + '">' + (i + 1) + '</b>' + DOGS[i].name + '</div>' +
                '<img alt="' + DOGS[i].name + '" src="assets/anim/' + encodeURIComponent(DOGS[i].form) + '/d6/idle_0.png" onerror="this.style.opacity=.4">' +
                '</div>';
        }
        el('dograce-dogs').innerHTML = html;
    }

    function _vecDir(dx, dy) {
        if (typeof _vec2dir === 'function') return _vec2dir(dx, dy);
        var oct = Math.round(Math.atan2(dy, dx) * 4 / Math.PI);
        var map = { '0': 3, '1': 4, '2': 5, '3': 6, '4': 7, '-4': 7, '-3': 0, '-2': 1, '-1': 2 };
        var r = map[String(oct)]; return (r == null) ? 6 : r;
    }
    // 分數車道上取點（在相鄰兩條 lane 間內插 → 換道/切內線平滑）
    function posOnLane(frac, along) {
        var a = Math.max(0, Math.min(N_DOGS - 1, Math.floor(frac)));
        var b = Math.max(0, Math.min(N_DOGS - 1, Math.ceil(frac)));
        var t = frac - a;
        var pa = _lanePaths[a].getPointAtLength(_laneLens[a] * along);
        var pb = _lanePaths[b].getPointAtLength(_laneLens[b] * along);
        return { x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t };
    }
    // 放置每隻狗：外圈起點較前(stagger)、開跑後往內線切(cut-in)
    function placeDogs(race, u, animate) {
        var svgEl = el('dograce-svg'); if (!svgEl || !_lanePaths.length) return;
        var box = svgEl.getBoundingClientRect();
        var scale = Math.min(box.width / TW, box.height / TH);
        var offX = (box.width - TW * scale) / 2, offY = (box.height - TH * scale) / 2;
        var frame = animate ? (Math.floor(performance.now() / 120) % 4) : 0;
        var cut = smooth(u / 0.5);   // 前半段切入內線
        for (var i = 0; i < N_DOGS; i++) {
            var startLane = i, targetLane = i * 0.45;
            var frac = startLane + (targetLane - startLane) * cut;
            var along = clamp01(progressAt(race, i, u) + STAGGER * startLane * (1 - u));
            var pt = posOnLane(frac, along);
            var pt2 = posOnLane(frac, Math.min(1, along + 0.012));
            var dir = _vecDir(pt2.x - pt.x, pt2.y - pt.y);
            var dog = el('dgd-' + i); if (!dog) continue;
            dog.style.left = (offX + pt.x * scale) + 'px';
            dog.style.top = (offY + pt.y * scale) + 'px';
            var img = dog.firstElementChild.nextElementSibling;
            var src = 'assets/anim/' + encodeURIComponent(DOGS[i].form) + '/d' + dir + '/' + (animate ? 'walk' : 'idle') + '_' + frame + '.png';
            if (img._src !== src) { img._src = src; img.src = src; }
            // 解析度要夠細:近距離勝負時冠亞只差千分之幾,粗略取整會讓兩隻 z-index 打平,
            // 平手就由 DOM 順序決定 → 亞軍的名牌壓住冠軍,衝線那一刻反而看不到贏家。
            dog.style.zIndex = String(10 + Math.round(along * 400));
        }
    }
    function updateOverlay(ph, race, u) {
        var ov = el('dograce-overlay'); if (!ov) return;
        ov.className = 'dograce-overlay' + (ph.phase === 'result' ? ' is-result' : '');
        if (ph.phase === 'parade') { ov.innerHTML = '<div class="dograce-ov-mid">🚦 入閘中…</div>'; return; }
        if (ph.phase === 'race') {
            var ord = orderAt(race, u), lead = ord[0].i, close = ord[0].p - ord[1].p;
            // 貼這麼近的時候「誰領先」意義不大,改成直接講是哪兩隻在咬
            if (u > 0.85 && close < 0.03) {
                ov.innerHTML = '<div class="dograce-ov-top">👀 ' + dogTag(ord[0].i) + '、' + dogTag(ord[1].i) + ' 幾乎並駕齊驅！</div>';
                return;
            }
            // 「殺上來了」看的是「有沒有在往前爬」,不是「已經追到第二名」——後者只在最後一兩秒成立,報了等於沒報
            var cRank = (u > 0.5 && race.chargerMidRank >= 2) ? rankAt(race, race.charger, u) : 99;
            var call = '';
            if (u < 0.07) call = '🚀 出閘！';
            else if (cRank <= 2 && race.chargerMidRank - cRank >= 2) call = '🔥 ' + DOGS[race.charger].name + ' 殺上來了！';
            else if (u > 0.82) call = '最後直道！';
            ov.innerHTML = '<div class="dograce-ov-top">🏃 領先：' + dogTag(lead) + (call ? '　' + call : '') + '</div>';
            return;
        }
        if (ph.phase === 'result') {
            var champOdds = race.dogs[race.winner].odds;
            ov.innerHTML = '<div class="dograce-ov-panel">' +
                '<div class="dograce-ov-win">🏆 <b style="color:' + DOGS[race.winner].color + '">' + DOGS[race.winner].name + '</b> 獲勝</div>' +
                '<div class="dograce-ov-rank">' + race.order.slice(0, 3).map(function (idx, r) { return '<span>' + (r + 1) + '. <b style="color:' + DOGS[idx].color + '">' + DOGS[idx].name + '</b></span>'; }).join('') + '</div>' +
                '<div class="dograce-ov-rank">領先 ' + DOGS[race.order[1]].name + ' ' + gapWord(race.gap) +
                (champOdds >= UPSET_ODDS ? '　<b style="color:#fca5a5">💥 大爆冷 ×' + champOdds.toFixed(1) + '</b>' : '') + '</div>' +
                '</div>';
            return;
        }
        ov.innerHTML = '';
    }

    // ---- 迴圈 / 視圖切換 ----
    function desiredSubview(ph) {
        if (_tab === 'tickets') return 'tickets';
        return ph.phase === 'bet' ? 'bet' : 'track';
    }
    function applyView(now) {
        var ph = phaseOf(now);
        var want = desiredSubview(ph);
        if (want !== _subview) {
            _subview = want; _subviewRaceId = ph.raceId;
            if (want === 'tickets') renderTicketPanel();
            else if (want === 'bet') renderBetPanel(ph);
            else renderTrackView(ph);
        } else if (want === 'bet' && ph.raceId !== _subviewRaceId) {
            _subviewRaceId = ph.raceId; renderBetPanel(ph);   // 新一場：刷新賠率/狀態
        }
    }
    // 只剩小圓球時畫面每秒才變一次(倒數字),60fps 的 rAF 純浪費 → 降成 0.5 秒 setTimeout;
    // 賽道視圖開著才需要逐幀(狗在跑)。兩種排程共用 loop,誰在跑由 _raf/_slow 各記各的。
    var _slow = null;
    function startLoop() { if (_raf == null && _slow == null) _raf = requestAnimationFrame(loop); }
    function stopLoop() {
        if (_raf != null) { cancelAnimationFrame(_raf); _raf = null; }
        if (_slow != null) { clearTimeout(_slow); _slow = null; }
    }
    function loop() {
        _raf = null;
        if (_slow != null) { clearTimeout(_slow); _slow = null; }
        var win = el('dograce-win'), ball = el('dograce-ball');
        var winOpen = win && win.style.display !== 'none';
        var ballOpen = ball && ball.style.display !== 'none';
        if (!winOpen && !ballOpen) { stopLoop(); return; }
        if (winOpen) _raf = requestAnimationFrame(loop);
        else _slow = setTimeout(loop, 500);
        var now = nowMs(), ph = phaseOf(now), race = seededRace(ph.raceId);
        if (ballOpen) {
            var bi = ballInfo(ph), cd = el('dograce-ball-cd'), ico = el('dograce-ball-ico');
            if (cd) cd.textContent = bi.cd;
            if (ico) ico.textContent = bi.ico;
            if (ball.className.indexOf(bi.cls) < 0) ball.className = 'dograce-ball ' + bi.cls;
        }
        if (winOpen && !win.classList.contains('is-min')) {
            var sec = Math.floor(now / 1000);
            if (sec !== _lastSec) { _lastSec = sec; updatePhaseText(ph); }
            applyView(now);
            if (_subview === 'track') {
                var u = (ph.phase === 'race') ? (ph.e - PARADE_MS) / RACE_DUR : (ph.phase === 'result' ? 1 : 0);
                placeDogs(race, u, ph.phase === 'race' || ph.phase === 'parade');
                updateOverlay(ph, race, u);
            }
        }
        maybeAnnounceResult(ph);
    }
    function ballInfo(ph) {
        if (ph.phase === 'bet') return { ico: '🎫', cd: fmtCountdown(BET_MS - ph.e), cls: 'db-bet' };
        if (ph.phase === 'parade') return { ico: '🚦', cd: Math.ceil((PARADE_MS - ph.e) / 1000) + 's', cls: 'db-parade' };
        if (ph.phase === 'race') return { ico: '🏁', cd: '開跑', cls: 'db-race' };
        return { ico: '🏆', cd: fmtCountdown(CYCLE_MS - ph.e), cls: 'db-result' };
    }
    function updatePhaseText(ph) {
        var pe = el('dograce-phase'); if (!pe) return;
        if (ph.phase === 'bet') pe.textContent = '　下注中 ' + fmtCountdown(BET_MS - ph.e);
        else if (ph.phase === 'parade') pe.textContent = '　入閘… ' + fmtCountdown(PARADE_MS - ph.e);
        else if (ph.phase === 'race') pe.textContent = '　比賽中';
        else pe.textContent = '　下一場 ' + fmtCountdown(CYCLE_MS - ph.e);
    }
    function maybeAnnounceResult(ph) {
        if (ph.phase !== 'result' || _seenResult[ph.raceId]) return;
        _seenResult[ph.raceId] = true;
        settleWins();   // 中獎自動入袋(settleWins 自己會挑出「已跑完且沒結算過」的)
        if (_tab === 'tickets') renderTicketPanel();
    }

    // ---- 面板 ----
    function syncTabs() {
        var tabs = document.querySelectorAll('#dograce-win .dograce-tab');
        for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('is-active', tabs[i].getAttribute('data-tab') === _tab);
    }
    function renderBetPanel(ph) {
        var panel = el('dograce-panel'); if (!panel) return;
        ph = ph || phaseOf(nowMs());
        var race = seededRace(ph.raceId), prev = seededRace(ph.raceId - 1);
        var cur = _betCur, chip = curChip(), side = betsThisRace(ph.raceId)[cur];
        var html = '<div class="dograce-betwrap">';
        html += '<div class="dograce-betbar">' +
            '<button type="button" class="dograce-cur' + (cur === CUR_GOLD ? ' is-on' : '') + '" data-cur="' + CUR_GOLD + '">' + fmtAmt(CUR_GOLD, goldBalance()) + '</button>' +
            (diaReady() ? '<button type="button" class="dograce-cur' + (cur === CUR_DIA ? ' is-on' : '') + '" data-cur="' + CUR_DIA + '">' + fmtAmt(CUR_DIA, diaBalance()) + '</button>' : '') +
            '</div>';
        html += '<div class="dograce-chips">每次';
        chipsOf(cur).forEach(function (c, k) {
            html += '<button type="button" class="dograce-chip' + (_chipIdx === k ? ' is-on' : '') + '" data-chip="' + k + '">' + c.label + '</button>';
        });
        html += (cur === CUR_DIA ? '顆' : '') + '</div>';
        html += '<div class="dograce-prev">上一場冠軍：' + dogTag(prev.winner) + '</div>';
        html += '<div class="dograce-doglist">';
        for (var i = 0; i < N_DOGS; i++) {
            var d = race.dogs[i], rf = recentForm(i, ph.raceId, 8), mine = side.byDog[i] || 0;
            var dry = droughtOf(i, ph.raceId);
            html += '<div class="dograce-dogcard">' +
                '<span class="dograce-num" style="background:' + d.color + '">' + (i + 1) + '</span>' +
                '<span class="dograce-name">' + d.name + '<small>' + d.stateEmoji + d.state + '　近' + rf.total + '場' + rf.w + '勝' +
                (dry >= droughtThreshold(i) ? '　<span class="dograce-dry">⚡ 連' + dry + (dry >= DROUGHT_MAX ? '場以上' : '場') + '沒贏</span>' : '') +
                (mine ? '　<span class="dograce-mine">已押 ' + fmtShort(cur, mine) + '</span>' : '') + '</small></span>' +
                '<span class="dograce-odds">×' + d.odds.toFixed(1) + '<small>贏 ' + fmtShort(cur, payoutOf(cur, chip, d.odds)) + '</small></span>' +
                '<button type="button" class="dograce-betbtn" data-bet="' + i + '">押 ' + fmtShort(cur, chip) + '</button>' +
                '</div>';
        }
        html += '</div>';
        html += '<div class="dograce-foot">本場已押 ' + fmtAmt(cur, side.total) + '　·　開獎後中獎自動入袋</div>';
        html += '</div>';
        panel.innerHTML = html;
    }
    function renderTicketPanel() {
        if (_tab !== 'tickets') return;
        var panel = el('dograce-panel'); if (!panel) return;
        var t = ensureTickets() || [], ph = phaseOf(nowMs());
        var html = '<div class="dograce-tkwrap"><div class="dograce-tkhead"><span>📜 下注紀錄（' + t.length + '）</span><button type="button" class="dograce-clear" data-clearticket="1">🗑 清除已結算</button></div>';
        if (!t.length) { html += '<div class="dograce-empty">還沒有紀錄。到「賽事」押一注吧！</div></div>'; panel.innerHTML = html; return; }
        html += '<div class="dograce-tklist">';
        for (var i = t.length - 1; i >= 0; i--) {
            var tk = t[i], c = ticketCur(tk), res = ticketResult(tk, ph), badge, cls;
            if (res === 'pending') { badge = '🕓 待開獎'; cls = 'pend'; }
            else if (res === 'win') { badge = tk.claimed ? '🎉 中獎' : '🕓 結算中'; cls = tk.claimed ? 'win' : 'pend'; }
            else { badge = '❌ 未中'; cls = 'lose'; }
            html += '<div class="dograce-tk ' + cls + '">' +
                '<div class="dograce-tk-main"><b>' + tk.dogName + '</b> ' + fmtAmt(c, ticketStake(tk)) + '　<span class="dograce-tk-odds">賠 ×' + tk.odds.toFixed(1) + '</span></div>' +
                '<div class="dograce-tk-sub">' + fmtRaceLabel(tk.raceId) + '</div>' +
                '<div class="dograce-tk-right"><span class="dograce-tk-badge">' + badge + '</span>' +
                (res === 'win' && tk.claimed ? '<span class="dograce-tk-pay">+' + fmtAmt(c, ticketPayout(tk)) + '</span>' : '') +
                '</div></div>';
        }
        html += '</div></div>';
        panel.innerHTML = html;
    }

    // ================= debug =================
    window.__race = {
        CYCLE_MS: CYCLE_MS,
        phases: { CYCLE: CYCLE_MS, BET: BET_MS, PARADE: PARADE_MS, RACE: RACE_MS },
        setNow: function (ms) { _nowOverride = ms; },
        offset: function (ms) { _nowOverride = Date.now() + ms; },
        clearNow: function () { _nowOverride = null; },
        phase: function () { return phaseOf(nowMs()); },
        race: function (id) { return seededRace(id == null ? phaseOf(nowMs()).raceId : id); },
        winner: winnerOf, placeBet: placeBet, settle: settleWins, tickets: ensureTickets,
        dia: diaBalance, DOGS: DOGS, CUR: { gold: CUR_GOLD, dia: CUR_DIA },
        progressAt: progressAt, orderAt: orderAt, rankAt: rankAt, SCRIPTS: SCRIPTS,
        drought: droughtOf, droughtThreshold: droughtThreshold, baseProb: BASE_PROB
    };

    // 入口鈕在自動化分頁,但手機上視窗/縮球只在戰鬥檢視露出(isMobileHidden)——不先切回去,
    // 按下等於什麼都沒發生(視窗其實開了,只是 visibility:hidden)。
    // afk-mobile 被關掉時沒有檢視可切,也不需要切(那時 isMobileHidden 一律回 false),所以讀不到就跳過。
    function openRaceFromMenu() {
        try {
            if (document.body.classList.contains('m-mobile') && window.__afkm && typeof __afkm.setView === 'function') __afkm.setView('center');
        } catch (e) { }
        window.openRaceWindow();
    }

    // 🎯 入口：自動化分頁「🔌 外掛」列（木人場旁）加「🐕 賽狗場」鈕；視窗/縮球一旦開啟即跨畫面常駐（可拖曳/縮球）。
    function injectAutoNav() {
        var panel = document.getElementById('tab-automation');
        if (!panel) return false;
        if (document.getElementById('m-afk-nav-dograce')) return true;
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
        b.id = 'm-afk-nav-dograce'; b.type = 'button';
        b.className = 'btn py-2 text-sm bg-slate-700 hover:bg-slate-600 border-slate-500';
        b.style.width = '100%';
        b.style.marginTop = '8px';
        b.textContent = '🐕 賽狗場';
        b.addEventListener('click', function () { openRaceFromMenu(); });
        row.appendChild(b);
        return true;
    }
    var _navTries = 0;
    (function tryInject() {
        if (injectAutoNav()) return;
        if (++_navTries < 40) setTimeout(tryInject, 500);
        else console.warn('[dograce] 找不到 automation 面板，入口未注入（開過的視窗/縮球仍可用）');
    })();

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { console.log('[dograce] ready — 賽狗場入口(自動化分頁)已就緒'); });
    else console.log('[dograce] ready — 賽狗場入口(自動化分頁)已就緒');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-dograce.js]', e);
    }

    // ── [M3.3 整併區段：afk-pwa.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-pwa.js — 把遊戲變成可「安裝成 APP」的 PWA(安裝 UI + 圖桶對帳)
 *
 * 行為（全在首頁 #main-menu 的「⚙ 設定」選單，遊戲中不顯示）：
 *   ● 還沒安裝 → 設定選單出現「📥 安裝成 APP」。
 *       - Android/桌機 Chromium：點了叫出系統安裝視窗（beforeinstallprompt）。
 *       - iOS / 抓不到安裝事件：點了跳文字引導（分享→加入主畫面）。
 *   ● 安裝後從桌面/主畫面像 App 一樣開啟;圖片一律「用到才抓」(SW cache-first 圖桶,
 *     玩過的會留著、離線也能看),不預先下載整包圖。
 *
 * 不做「離線資源預抓」了（為什麼）：
 *   原本安裝後會把 assets/ 全部圖(約 50MB)抓進圖桶,流量太兇(GitHub Pages 100GB/月軟上限)。
 *   改為純 on-demand——玩到哪張抓哪張、抓到就進圖桶持久留著,回訪/離線都用得上。
 *   故移除:背景預抓、「N 張新圖待下載」提示、預抓進度 UI、PRECACHE_DONE/MANIFEST_SIG 旗標。
 *
 * 仍保留「圖桶對帳」(reconcileImages)：每次載入把最新 manifest 送進 SW,清掉「作者換過、
 *   內容對不上的舊圖」(下次用到才 on-demand 抓新版)。它不下載圖、幾乎不耗流量,只確保圖桶不餵舊圖;
 *   沒有它,作者換圖後玩家會永遠看到快取的舊版。
 * 另有「程式桶對帳」(reconcileCode)：程式桶桶名固定、換版不倒桶(改動的檔靠 ?v= 換 URL 自然抓新),
 *   每次載入把「本頁實際引用的 js/css 清單」送進 SW,清掉舊 ?v= 殘留,桶不會越長越肥。
 *
 * 沒有「程式更新」UI 的原因：
 *   sw.js 已把導覽文件改 network-first——線上開頁一律最新「殼」,JS 帶 ?v= 換版即換 URL,
 *   「線上＝永遠最新」自動且無條件,不需頁面端偵測落後/強制刷新/讓使用者選自動更新。離線退快取照常。
 *
 * 設計重點：
 *   - SW 註冊沿用 afk-sw.js;本檔只負責「安裝 UI / 圖桶對帳」。
 *   - <head> 的 manifest / 圖示 / theme-color 用 JS 注入(每小時自動同步會整份覆蓋 index.html、洗掉寫死的)。
 *   - 非安全環境(file://)自動略過 SW 相關功能,遊戲照舊、零錯誤。
 *
 * 掛接：index.html </body> 前 <script src="afk-pwa.js"></script>
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('pwa')) return;   // 🎚️ 外掛開關:關掉就透明放行原版行為

  var ICON = 'pwa-icon-192.png';
  var reg = null;            // ServiceWorkerRegistration
  var deferredPrompt = null; // 攔下來的 beforeinstallprompt，供安裝連結點擊時用

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }
  function isStandalone() {
    return (window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches ||
            window.matchMedia('(display-mode: fullscreen)').matches)) ||
           window.navigator.standalone === true;
  }
  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent || '') && !window.MSStream;
  }
  // 真的能跑 PWA/SW 的環境:有 serviceWorker、是安全環境、且 protocol 是 http/https。
  function pwaCapable() {
    return ('serviceWorker' in navigator) && window.isSecureContext && /^https?:$/.test(location.protocol);
  }

  // ----- <head> 注入：manifest / 圖示 / theme-color（同步會洗掉寫死的，故用 JS 補）-------
  function injectHead() {
    function add(tag, attrs) {
      var el = document.createElement(tag);
      for (var k in attrs) el.setAttribute(k, attrs[k]);
      document.head.appendChild(el);
    }
    // manifest 只在 http(s) 注入:file:// 下瀏覽器抓 manifest 會被 CORS 擋(origin null)、console 噴紅字
    if (/^https?:$/.test(location.protocol) && !document.querySelector('link[rel="manifest"]')) add('link', { rel: 'manifest', href: 'manifest.webmanifest' });
    if (!document.querySelector('link[rel="apple-touch-icon"]')) add('link', { rel: 'apple-touch-icon', href: ICON });
    if (!document.querySelector('meta[name="theme-color"]')) add('meta', { name: 'theme-color', content: '#0f141d' });
    if (!document.querySelector('meta[name="apple-mobile-web-app-capable"]')) add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
    if (!document.querySelector('meta[name="mobile-web-app-capable"]')) add('meta', { name: 'mobile-web-app-capable', content: 'yes' });
    if (!document.querySelector('meta[name="apple-mobile-web-app-title"]')) add('meta', { name: 'apple-mobile-web-app-title', content: '放置天堂' });
  }

  // ----- 安裝 UI ----------------------------------------------------------
  // 點「安裝」先彈一張說明卡：提醒「日後移除安裝」各瀏覽器對存檔的處理不一定一樣，先匯出存檔再移除較保險。
  function onInstallClick() {
    installNoticeBox(doInstall);
  }
  function installNoticeBox(onOk) {
    var m = document.createElement('div');
    m.setAttribute('style', 'position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:99999;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:24px;');
    m.innerHTML =
      '<div style="background:#1e293b;border:1px solid #334155;border-radius:12px;max-width:380px;width:100%;padding:20px;color:#e2e8f0;text-align:left;">' +
      '<div style="font-weight:bold;font-size:15px;margin-bottom:12px;text-align:center;">📥 安裝成 APP</div>' +
      '<div style="line-height:1.8;font-size:13px;color:#cbd5e1;margin-bottom:16px;">' +
      '安裝後可從桌面／主畫面像 App 一樣開啟，存檔保存在這個瀏覽器／裝置上。圖片會在你玩到時自動下載並快取，玩過的內容離線也能看。<br><br>' +
      '<b style="color:#fbbf24;">提醒：</b>日後若要「移除安裝」，<b>部分瀏覽器或系統會連同存檔一起清掉，部分則會保留</b>——各家行為不一定相同。為了保險，移除前建議先到遊戲內<b>匯出存檔</b>備份，日後重裝或換裝置都能再匯入回來。' +
      '</div>' +
      '<div style="display:flex;gap:10px;">' +
      '<button type="button" id="afk-pwa-ni-cancel" style="flex:1;padding:10px;border-radius:8px;border:1px solid #475569;background:#334155;color:#e2e8f0;cursor:pointer;">取消</button>' +
      '<button type="button" id="afk-pwa-ni-ok" style="flex:1;padding:10px;border-radius:8px;border:1px solid #16a34a;background:#15803d;color:#fff;cursor:pointer;">知道了，開始安裝</button>' +
      '</div></div>';
    document.body.appendChild(m);
    function remove() { if (m.parentNode) m.parentNode.removeChild(m); }
    var layer = window.AFK_UI ? AFK_UI.openLayer(remove) : null;   // 手機返回鍵 / ESC 可關
    function close() { if (layer && window.AFK_UI) AFK_UI.closeLayer(layer); else remove(); }
    m.addEventListener('click', function (e) { if (e.target === m) close(); });
    m.querySelector('#afk-pwa-ni-cancel').addEventListener('click', close);
    m.querySelector('#afk-pwa-ni-ok').addEventListener('click', function () { close(); onOk(); });
  }
  function doInstall() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      var dp = deferredPrompt;
      (dp.userChoice || Promise.resolve()).then(function () { deferredPrompt = null; });
      return;
    }
    // 抓不到安裝事件（iOS，或瀏覽器尚未允許）→ 文字引導
    var guide = isIOS()
      ? 'iPhone / iPad 安裝方式：\n在 Safari 點下方的「分享」鈕 → 往下找「加入主畫面」→ 加入。\n之後從桌面圖示開啟，即可像 App 一樣遊玩。'
      : '安裝方式：\n點瀏覽器右上角「⋮」選單 → 選「安裝應用程式」或「加到主畫面」。\n之後從桌面圖示開啟，即可像 App 一樣遊玩。';
    alert(guide);   // afk-ui 會把 alert 美化成深色卡片
  }
  // 把「安裝成 APP」註冊成首頁「⚙ 設定」選單的一項(由 afk-storage 渲染)。
  //   visible 於開選單時才求值:未安裝且環境支援 PWA 才出現,裝好後自動消失。
  function registerInstallSetting() {
    window.AFK_SETTINGS = window.AFK_SETTINGS || { _items: [], add: function (it) { this._items.push(it); } };
    AFK_SETTINGS.add({
      label: '📥 安裝成 APP',
      visible: function () { return pwaCapable() && !isStandalone(); },
      onClick: onInstallClick
    });
  }
  function bindInstallEvents() {
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
    });
    window.addEventListener('appinstalled', function () {
      deferredPrompt = null;
    });
  }

  // ----- 圖桶對帳(不下載圖,只清作者換過的舊圖,下次 on-demand 抓新版)-----------
  // 抓最新對帳清單(走網路、永遠最新),交給 cb 用。
  function withJson(url, cb) {
    fetch(url, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { if (data && data.length) cb(data); })
      .catch(function () {});
  }
  // 首次安裝尚未接管(無 controller)→ 等接管後再把 fn 跑起來。
  function whenController(fn) {
    var ctrl = navigator.serviceWorker.controller;
    if (ctrl) { fn(ctrl); return; }
    navigator.serviceWorker.addEventListener('controllerchange', function once() {
      navigator.serviceWorker.removeEventListener('controllerchange', once);
      whenController(fn);
    });
  }
  // 每次載入把最新 assets-manifest 送給 SW reconcile:只清掉 sha 對不上的舊圖(作者換一張只清那一張,
  //   下次用到才 on-demand 抓新版),不下載整包；同一分頁階段內已對帳過則略過，免重複抓取 2MB JSON。
  function reconcileImages() {
    whenController(function (ctrl) {
      var sKey = 'afk_sw_reconciled_' + (ctrl.scriptURL || 'sw');
      try {
        if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(sKey) === '1') return;
      } catch (e) {}
      withJson('assets-manifest.json', function (manifest) {
        try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(sKey, '1'); } catch (e) {}
        ctrl.postMessage({ type: 'reconcile-images', manifest: manifest });
      });
    });
  }
  // 怪物動畫幀「一怪一雜湊」對帳:anim/ 幀太多不進 assets-manifest,改用 anim-manifest.json(每個怪資料夾一個合併 sha),
  //   送給 SW 逐「怪」比對——某怪的幀被作者換過 → 該怪快取整包清掉、下次看到時 on-demand 抓新版。不下載整包。
  function reconcileAnim() {
    whenController(function (ctrl) {
      var sKey = 'afk_sw_anim_reconciled_' + (ctrl.scriptURL || 'sw');
      try {
        if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(sKey) === '1') return;
      } catch (e) {}
      withJson('anim-manifest.json', function (folders) {
        try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(sKey, '1'); } catch (e) {}
        ctrl.postMessage({ type: 'reconcile-anim', folders: folders });
      });
    });
  }
  // 程式桶對帳:程式桶桶名固定不隨版本換(檔案以 ?v= 定址,換版即換 URL、快取續用),代價是
  //   「舊 ?v= 的 js/css」會殘留在桶裡 → 把「本頁實際引用的 js/css URL 清單」送給 SW,清掉不在清單上的殘留。
  //   清單從 DOM 收集(script[src] + link[rel=stylesheet]),永遠跟當下載入的 index.html 一致,零手動維護。
  function reconcileCode() {
    whenController(function (ctrl) {
      var keep = [];
      var scripts = document.querySelectorAll('script[src]');
      for (var i = 0; i < scripts.length; i++) keep.push(scripts[i].src);
      var links = document.querySelectorAll('link[rel="stylesheet"][href]');
      for (var j = 0; j < links.length; j++) keep.push(links[j].href);
      // 保留動態載入的 Phaser 與 RPG 預烘焙雙圖集，避免重新整理時被 SW 清出 CODE_CACHE
      if (window.MOD_RPG && typeof window.MOD_RPG.getKeepUrls === 'function') {
        var extra = window.MOD_RPG.getKeepUrls();
        for (var k = 0; k < extra.length; k++) {
          try { keep.push(new URL(extra[k], location.href).href); } catch (e) {}
        }
      } else {
        try { keep.push(new URL('vendor/phaser.min.js?v=3.87.0', location.href).href); } catch (e) {}
      }
      // P2-4：保留工作台按需載入模組（如 mod-legion-prep.js），避免每次重整被 SW 清出快取導致離線失敗
      if (window.MOD_WORKBENCH && typeof window.MOD_WORKBENCH.getKeepUrls === 'function') {
        var wbKeep = window.MOD_WORKBENCH.getKeepUrls();
        for (var wk = 0; wk < wbKeep.length; wk++) {
          try { keep.push(new URL(wbKeep[wk], location.href).href); } catch (e) {}
        }
      }
      if (keep.length) ctrl.postMessage({ type: 'reconcile-code', keep: keep });
    });
  }

  // ----- SW 觀察:nudge 重抓 sw.js 比對 + 延遲低優先圖桶對帳(避免開場瞬間抓 2MB manifest 搶頻寬)-----------
  function watchUpdates() {
    navigator.serviceWorker.ready.then(function (r) {
      reg = r;
      reg.update().catch(function () {});
      setTimeout(reconcileCode, 1500);     // 程式桶對帳：延遲 1.5s 錯開開機尖峰
      setTimeout(function () {
        var runHeavy = function () {
          reconcileImages();               // 延遲 8s 再於背景對帳 2MB manifest
          reconcileAnim();
        };
        if (typeof requestIdleCallback === 'function') requestIdleCallback(runHeavy, { timeout: 5000 });
        else runHeavy();
      }, 8000);
    }).catch(function () {});
  }

  function init() {
    injectHead();
    registerInstallSetting();
    bindInstallEvents();
    if (pwaCapable()) {
      watchUpdates();
    }
    console.log('[AFK-pwa] hooks OK — PWA 安裝/圖桶對帳已就緒(不預抓,圖片用到才抓)。');
  }

  ready(init);
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-pwa.js]', e);
    }

    // ── [M3.3 整併區段：afk-sw.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-sw.js — 註冊「只快取背景大圖」的 Service Worker(實際快取邏輯見 sw.js)
 *
 *   - 只在「能跑 SW 的環境」(HTTPS / localhost)註冊。判斷用 isSecureContext + protocol 為 http(s):
 *     SW 本來就只在 http(s) 跑,正面表列 http(s) 比排除 file:// 穩(連 data:/blob: 等也一併擋)。
 *     ※ 注意:file:// 在 Chromium 的 isSecureContext 其實是 true、location.origin 回 'file://'(Firefox 回 'null'),
 *       故不能只靠 isSecureContext / origin;但兩家的 location.protocol 都是 'file:',用 protocol 判斷才跨瀏覽器一致。
 *     → 載 zip 下來用 file:// 開的玩家:直接略過、零錯誤、遊戲照舊。
 *   - 不掛任何遊戲 DOM,純註冊 SW。所以原作者怎麼改 index.html 都不會影響它
 *     → 也因此「不」列入 scripts/smoke-hooks.mjs 的掛點冒煙檢查(沒有 DOM 掛點可壞)。
 *
 * 掛接:在 index.html </body> 前加一行 <script src="afk-sw.js"></script>
 * ========================================================================== */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator) || !window.isSecureContext || !/^https?:$/.test(location.protocol)) {
    console.log('[AFK-sw] 非 PWA 環境(file:// 或瀏覽器不支援),略過 Service Worker 註冊,遊戲不受影響。');
    return;
  }
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').then(function () {
      console.log('[AFK-sw] hooks OK — 背景大圖 Service Worker 已註冊(回訪 / 重整秒出)。');
    }).catch(function (err) {
      console.warn('[AFK-sw] Service Worker 註冊失敗(不影響遊戲):', err && err.message);
    });
  });
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_CODEX_SERVICE:afk-sw.js]', e);
    }
    }

    return {
        MODULES: MODULES,
        count: MODULES.length
    };
});
