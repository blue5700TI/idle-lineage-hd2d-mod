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
    var BAR_DATA_URI = 'data:image/png;base64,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';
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
        + '#load-page-tabs{left:50% !important;top:524px !important;width:max-content !important;height:48px !important;transform:translateX(-50%) !important;display:flex !important;justify-content:center !important;align-items:center !important;gap:10px !important;flex-wrap:nowrap !important;}'
        + '#load-page-tabs #load-page-bar-art{display:none !important;}'
        + '#load-page-tabs button,#load-page-tabs #load-page-1,#load-page-tabs #load-page-2,#load-page-tabs #load-page-3,#load-page-tabs #load-page-4{position:relative !important;left:auto !important;right:auto !important;top:auto !important;bottom:auto !important;transform:none !important;width:44px !important;height:44px !important;display:inline-flex !important;align-items:center !important;justify-content:center !important;border-radius:50% !important;border:1px solid rgba(180,139,65,.62) !important;background:rgba(12,10,8,.82);color:#e6d4a4 !important;font:italic 400 18px "Times New Roman",Georgia,serif !important;text-shadow:0 1px 2px #000 !important;}'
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
