/**
 * mod/mod-theme-lineage.js — v3.0 原廠《天堂 1／天堂：經典版（Lineage Classic）》象牙古銀石板設計系統
 *
 * - 視覺單一基準對齊原廠《天堂：經典版》高清實機截圖與 uvl3.com 10 大規範：
 *   中性深暖炭岩灰石板（#2e2d2e → #181718，零冷藍灰）、象牙白骨古銀（Bone-Silver，#cbc2b3 / #8a8275 / #090808）
 *   9-slice 雕花外框（rpg/ui/l1_window_frame_9slice.png?v=l1pak1998）、象牙古銀雙頭長矛捲軸（rpg/ui/l1_scroll_spear.png?v=l1pak1998）、
 *   原廠黑底細銀斜角 Close 耳翼、深棗紅血條／復古灰紫藍魔條與暖羊皮紙金磚系統列（#d8bc7d）。
 * - 全數規則掛於 html.l1-theme 作用域，註冊 AFK_TOGGLES 開關 mod_lineage_theme（預設開），
 *   嚴禁使用 display !important；關閉立即 100% 無損回退舊版介面且不觸及任何上游核心檔。
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_LINEAGE_THEME = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-theme-lineage] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOGGLE_ID = 'mod_lineage_theme';
    var STYLE_ID = 'mod-lineage-theme-css';
    var ROOT_CLASS = 'l1-theme';

    // 先登錄開關（確保面板必列出，無死結）
    if (typeof window !== 'undefined' && root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
        root.AFK_TOGGLES.register({
            id: TOGGLE_ID,
            name: '原廠天堂經典版象牙古銀介面',
            desc: '全站統一中性深暖炭岩灰石板、象牙白骨古銀 9-slice 雕花滾邊、深棗紅／灰紫藍血魔條與原廠黑銀 Close 耳翼',
            group: '遊戲介面',
            def: true
        });
    }

    function isEnabled() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    function cornerSvgDataUri(flipX, flipY) {
        var sx = flipX ? -1 : 1;
        var sy = flipY ? -1 : 1;
        var tx = flipX ? 18 : 0;
        var ty = flipY ? 18 : 0;
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18">'
            + '<g transform="translate(' + tx + ',' + ty + ') scale(' + sx + ',' + sy + ')">'
            + '<path d="M1 14 L1 1 L14 1" fill="none" stroke="#cbc2b3" stroke-width="1.3" opacity="0.72"/>'
            + '<path d="M3 10 C3 5 5 3 10 3" fill="none" stroke="#8a8275" stroke-width="1" opacity="0.82"/>'
            + '<circle cx="2.5" cy="2.5" r="1.3" fill="#e6dfd2" opacity="0.82"/>'
            + '</g></svg>';
        return 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg) + '")';
    }

    function selectArrowSvgDataUri() {
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">'
            + '<line x1="1" y1="3" x2="1" y2="17" stroke="#6c5633" stroke-width="1" opacity="0.78"/>'
            + '<polygon points="6,7 15,7 10.5,13.2" fill="#e6cc91" stroke="#24190c" stroke-width="1"/>'
            + '<line x1="7.2" y1="7.8" x2="13.8" y2="7.8" stroke="#fff4d6" stroke-width="0.7" opacity="0.75"/>'
            + '</svg>';
        return 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg) + '")';
    }

    function buildBronzeFrameBg(innerBg) {
        var tl = cornerSvgDataUri(false, false);
        var tr = cornerSvgDataUri(true, false);
        var bl = cornerSvgDataUri(false, true);
        var br = cornerSvgDataUri(true, true);
        var layers = [
            tl + ' 2px 2px / 14px 14px no-repeat padding-box',
            tr + ' calc(100% - 2px) 2px / 14px 14px no-repeat padding-box',
            bl + ' 2px calc(100% - 2px) / 14px 14px no-repeat padding-box',
            br + ' calc(100% - 2px) calc(100% - 2px) / 14px 14px no-repeat padding-box',
            (innerBg || 'url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat') + ' padding-box',
            'linear-gradient(180deg, #242328 0%, #18171c 100%) padding-box'
        ];
        return layers.join(', ');
    }

    var FRAME_9SLICE_PANEL = 'border: 5px solid #8a8275 !important; border-image: url("rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2") 64 / 9px / 2px repeat !important; border-radius: 0 !important;';
    var FRAME_9SLICE_MODAL = 'border: 6px solid #8a8275 !important; border-image: url("rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2") 64 / 12px / 3px repeat !important; border-radius: 0 !important;';
    var FRAME_9SLICE_THIN = 'border: 5px solid #8a6a38 !important; border-image: url("rpg/ui/l1_window_frame_thin_9slice_hd.png?v=l1hd2") 20 / 5px repeat !important; border-radius: 0 !important;';
    var BTN_9SLICE_NORM = 'border: 5px solid #6e675d !important; border-image: url("rpg/ui/l1_btn_9slice_hd.png?v=l1hd3") 16 fill / 5px stretch !important; background-color: #262529 !important; border-radius: 0 !important; image-rendering: auto;';
    var BTN_9SLICE_ACTIVE = 'border: 5px solid #b5945c !important; border-image: url("rpg/ui/l1_btn_active_9slice_hd.png?v=l1hd3") 16 fill / 5px stretch !important; background-color: #46331b !important; border-radius: 0 !important; image-rendering: auto;';

    function buildThemeCss() {
        var panelBg = buildBronzeFrameBg('url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat');
        var modalBg = buildBronzeFrameBg('url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat');
        var selectArrow = selectArrowSvgDataUri();
        var closeBtnSel = [
            'html.l1-theme #town-interaction-close',
            'html.l1-theme #warehouse-window-close',
            'html.l1-theme #card-book > div > div:first-child button',
            'html.l1-theme #equip-book > div > div:first-child button',
            'html.l1-theme #misc-book > div > div:first-child button',
            'html.l1-theme #relic-book > div > div:first-child button',
            'html.l1-theme #collection-panel > div > div:first-child button',
            'html.l1-theme #m-dex-close',
            'html.l1-theme #m-wiki-close',
            'html.l1-theme #m-stg-close',
            'html.l1-theme #m-hist-close',
            'html.l1-theme #m-junk-x',
            'html.l1-theme #rb-x',
            'html.l1-theme #afk-tg-close',
            'html.l1-theme #afk-ps-close',
            'html.l1-theme #m-log-close',
            'html.l1-theme #m-train-modal-x',
            'html.l1-theme #mod-wb-close',
            'html.l1-theme #mod-console-close',
            'html.l1-theme #mod-vault-close',
            'html.l1-theme #mod-assist-pop-close',
            'html.l1-theme #rpg-hall-close',
            'html.l1-theme #rpg-report-close',
            'html.l1-theme #rpg-exit-close',
            'html.l1-theme #rpg-btn-exit:not(.l1-ico-btn)'
        ].join(', ');

        return [
            '/* === v3.0 原廠《天堂：經典版》中性深暖炭岩灰 × 象牙白骨古銀 9-Slice 設計系統 === */',
            /* 原廠點陣字感：俐方體 11 號（Cubic 11，OFL），只用於視窗標題、按鈕、聊天室與 HUD，資料表格維持黑體 */
            '@font-face { font-family: "L1Pixel"; src: url("rpg/ui/fonts/Cubic_11.woff2?v=cubic11v1500") format("woff2"); font-display: swap; }',
            ':root {',
            '  --l1-bg-abyss: #0c0b0c;',
            '  --l1-bg-stone: #181718;',
            '  --l1-bg-panel: #262526;',
            '  --l1-bg-elev: #312f30;',
            '  --l1-bg-inset: #100f10;',
            '  --l1-slate-hi: #2e2d2e;',
            '  --l1-slate-mid: #201f21;',
            '  --l1-slate-lo: #141314;',
            '  --l1-silver-hi: #cbc2b3;',
            '  --l1-silver-mid: #8a8275;',
            '  --l1-silver-lo: #3b3732;',
            '  --l1-ink-black: #090808;',
            '  --l1-parchment: #d8bc7d;',
            '  --l1-frame-9slice: url("rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2");',
            '  --l1-scroll-spear: url("rpg/ui/l1_scroll_spear_hd.png?v=l1hd2");',
            '  --l1-bronze-dark: #3b3732;',
            '  --l1-bronze-mid: #8a8275;',
            '  --l1-bronze-hi: #cbc2b3;',
            '  --l1-gold-bright: #f2e5c6;',
            '  --l1-ink: #ece7dc;',
            '  --l1-ink-muted: #b0a89b;',
            '  --l1-ink-dim: #7f786d;',
            '  --l1-iron-btn: linear-gradient(180deg, #3a3836 0%, #232221 55%, #141313 100%);',
            '  --l1-iron-btn-hover: linear-gradient(180deg, #4f4c48 0%, #2f2d2b 55%, #1b1a19 100%);',
            '  --l1-active-btn: linear-gradient(180deg, #655234 0%, #3d301d 55%, #231b10 100%);',
            '  --l1-crimson-btn: linear-gradient(180deg, #88231d 0%, #52130f 55%, #2d0907 100%);',
            '  --l1-crimson-btn-hover: linear-gradient(180deg, #a62d26 0%, #661813 55%, #3a0c0a 100%);',
            '  --l1-close-ear-bg: linear-gradient(180deg, #1c1b1b 0%, #090808 100%);',
            '  --l1-close-ear-hover: linear-gradient(180deg, #322f2d 0%, #151413 100%);',
            '  --l1-pixel-font: "L1Pixel", "Microsoft JhengHei", serif;',
            '}',

            /* 點陣字套用範圍：視窗標題、主導覽按鈕、分頁、聊天室與日誌（停用假粗體避免像素糊邊） */
            'html.l1-theme #game-screen .panel-header, html.l1-theme #game-screen #col-right .tab-bar .btn,',
            'html.l1-theme .log-bg, html.l1-theme .logtab-btn, html.l1-theme .cf-pill, html.l1-theme #world-input-row,',
            'html.l1-theme .warehouse-window-header, html.l1-theme #card-book > div > div:first-child, html.l1-theme #equip-book > div > div:first-child,',
            'html.l1-theme #misc-book > div > div:first-child, html.l1-theme #relic-book > div > div:first-child, html.l1-theme #collection-panel > div > div:first-child,',
            'html.l1-theme #card-book-tabs, html.l1-theme #equip-book-tabs, html.l1-theme #misc-book-tabs, html.l1-theme #relic-book-tabs,',
            'html.l1-theme #squad-tab-btn-team, html.l1-theme #squad-tab-btn-skill, html.l1-theme #squad-tab-btn-cmd,',
            'html.l1-theme #btn-pandora-shortcut, html.l1-theme #btn-teleport, html.l1-theme #btn-return-town, html.l1-theme #mod-inline-rpg-btn {',
            '  font-family: var(--l1-pixel-font) !important;',
            '  font-synthesis: none;',
            '}',

            /* 全站底色、字色與象牙古銀捲軸 */
            'html.l1-theme body { color: var(--l1-ink); background-color: var(--l1-bg-abyss); }',
            'html.l1-theme body.game-bg-dim:not(.sherine-world):not(.sherine-mad) {',
            '  background-image: radial-gradient(ellipse at center, rgba(28,27,28,0.8) 0%, rgba(10,9,10,0.95) 100%), url("assets/background/background.png");',
            '}',
            'html.l1-theme ::-webkit-scrollbar { width: 9px; height: 9px; }',
            'html.l1-theme ::-webkit-scrollbar-track { background: linear-gradient(90deg, #161514 0%, #242220 50%, #141312 100%); border-left: 1px solid #4a453e; }',
            'html.l1-theme ::-webkit-scrollbar-thumb { background: linear-gradient(90deg, #5e574e 0%, #cfc6b7 48%, #4d4740 100%); border: 1px solid #221f1c; border-radius: 1px; }',
            'html.l1-theme ::-webkit-scrollbar-thumb:hover { background: linear-gradient(90deg, #756d61 0%, #e4dccd 48%, #5e574e 100%); }',

            /* 表單控制項：深暖黑岩凹槽 + 象牙古銀／古銅客製下拉選單（全面拔除原生黑框白箭頭） */
            'html.l1-theme #game-screen input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),',
            'html.l1-theme #game-screen textarea,',
            'html.l1-theme #mod-workbench-modal input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),',
            'html.l1-theme #town-interaction-container input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),',
            'html.l1-theme #m-dex-input, html.l1-theme #m-wiki-input, html.l1-theme #afk-tg-search, html.l1-theme #m-junk-search, html.l1-theme #rb-search {',
            '  background: linear-gradient(180deg, #0d0b0a 0%, #171412 100%) !important;',
            '  border: 1px solid #7d6746 !important;',
            '  border-top-color: #463a28 !important; border-left-color: #463a28 !important;',
            '  border-radius: 1px !important;',
            '  color: var(--l1-ink) !important;',
            '  box-shadow: inset 0 1px 4px rgba(0,0,0,0.92), 0 1px 0 rgba(255,235,190,0.08) !important;',
            '}',
            'html.l1-theme #game-screen input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):focus,',
            'html.l1-theme #game-screen textarea:focus, html.l1-theme #world-input:focus {',
            '  border-color: #d7b26d !important; outline: none !important;',
            '  box-shadow: inset 0 1px 4px rgba(0,0,0,0.92), 0 0 0 1px rgba(215,178,109,0.34) !important;',
            '}',
            'html.l1-theme #game-screen select, html.l1-theme #mod-workbench-modal select, html.l1-theme .mod-wb-host select, html.l1-theme #mod-inline-pane select, html.l1-theme #mod-squad-cmd-host select, html.l1-theme #town-interaction-container select {',
            '  -webkit-appearance: none !important; -moz-appearance: none !important; appearance: none !important;',
            '  background-color: #161310 !important;',
            '  background-image: ' + selectArrow + ', linear-gradient(180deg, #2a241d 0%, #181410 56%, #0f0d0a 100%) !important;',
            '  background-position: right 4px center, 0 0 !important;',
            '  background-size: 18px 18px, 100% 100% !important;',
            '  background-repeat: no-repeat !important;',
            '  padding-right: 26px !important;',
            '  border: 1px solid #8f7245 !important;',
            '  border-top-color: #cbb07a !important; border-left-color: #9e8150 !important;',
            '  border-bottom-color: #3f2f18 !important; border-right-color: #4c391e !important;',
            '  border-radius: 1px !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,238,194,0.16), inset 0 -1px 2px rgba(0,0,0,0.85), 0 2px 5px rgba(0,0,0,0.84) !important;',
            '  text-shadow: 0 1px 1px #000;',
            '  cursor: pointer;',
            '}',
            'html.l1-theme #game-screen select::picker-icon, html.l1-theme #mod-workbench-modal select::picker-icon, html.l1-theme .mod-wb-host select::picker-icon, html.l1-theme #mod-inline-pane select::picker-icon, html.l1-theme #mod-squad-cmd-host select::picker-icon, html.l1-theme #town-interaction-container select::picker-icon {',
            '  content: "" !important; opacity: 0 !important; width: 0 !important; font-size: 0 !important;',
            '}',
            'html.l1-theme #game-screen select::-ms-expand { width: 0; opacity: 0; }',
            'html.l1-theme #game-screen select:not(#set-pot):not(#sel-atk-skill):not(#sel-heal-skill):not(#sel-convert-skill),',
            'html.l1-theme #mod-workbench-modal select, html.l1-theme .mod-wb-host select, html.l1-theme #mod-inline-pane select, html.l1-theme #mod-squad-cmd-host select, html.l1-theme #town-interaction-container select {',
            '  color: #f3e4c2 !important;',
            '}',
            'html.l1-theme #game-screen select:hover, html.l1-theme #mod-workbench-modal select:hover, html.l1-theme .mod-wb-host select:hover, html.l1-theme #mod-inline-pane select:hover, html.l1-theme #mod-squad-cmd-host select:hover, html.l1-theme #town-interaction-container select:hover {',
            '  border-color: #e4c279 !important;',
            '  background-image: ' + selectArrow + ', linear-gradient(180deg, #362e23 0%, #201a14 56%, #14100c 100%) !important;',
            '}',
            'html.l1-theme #game-screen select:focus, html.l1-theme #mod-workbench-modal select:focus, html.l1-theme .mod-wb-host select:focus, html.l1-theme #mod-inline-pane select:focus, html.l1-theme #mod-squad-cmd-host select:focus {',
            '  border-color: #f3d796 !important; outline: none !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,244,210,0.22), 0 0 6px rgba(226,188,108,0.34) !important;',
            '}',
            'html.l1-theme select option, html.l1-theme select optgroup { background-color: #191613; color: #efe5cf; }',
            'html.l1-theme select option:checked { background-color: #543e21; color: #fff5dc; }',
            'html.l1-theme #game-screen input[type="checkbox"], html.l1-theme #game-screen input[type="radio"] { accent-color: #c89f54; cursor: pointer; }',
            'html.l1-theme #game-screen input[type="range"] {',
            '  -webkit-appearance: none; appearance: none; height: 6px; border-radius: 1px;',
            '  background: linear-gradient(180deg, #0d0b09 0%, #241e17 100%) !important;',
            '  border: 1px solid #6e593a !important; box-shadow: inset 0 1px 2px #000;',
            '}',
            'html.l1-theme #game-screen input[type="range"]::-webkit-slider-thumb {',
            '  -webkit-appearance: none; appearance: none; width: 13px; height: 15px; border-radius: 1px; cursor: pointer;',
            '  background: linear-gradient(180deg, #ebd29b 0%, #a57d3e 62%, #59411d 100%);',
            '  border: 1px solid #22170a; box-shadow: 0 1px 3px rgba(0,0,0,0.9);',
            '}',
            'html.l1-theme .cdd-pop { background: #1d1a17; border: 1px solid #a08352; border-radius: 1px; box-shadow: 0 12px 28px rgba(0,0,0,0.94); }',
            'html.l1-theme .cdd-opt { color: var(--l1-ink); border-radius: 1px; }',
            'html.l1-theme .cdd-opt:hover { background: #302a22; }',
            'html.l1-theme .cdd-opt.cdd-sel { background: #543e21; color: var(--l1-gold-bright); }',
            'html.l1-theme .game-tooltip {',
            '  background: rgba(11,10,9,0.97) !important; border: 1px solid #b5a68e !important;',
            '  border-radius: 1px !important; color: #f2ece0 !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,244,218,0.12), 0 10px 28px rgba(0,0,0,0.94) !important;',
            '}',

            /* 登入畫面高清古銅雙牌匾主選單、左側巴洛克金框融框按鈕、低調古銅章與選角／創角按鈕 */
            'html.l1-theme #login-art-stage {',
            '  border: 1px solid rgba(168,132,74,0.48) !important;',
            '  box-shadow: 0 0 0 1px rgba(10,8,5,0.96), 0 0 42px rgba(0,0,0,0.96), 0 0 20px rgba(154,116,58,0.18) !important;',
            '}',
            'html.l1-theme #afk-toggles-entry {',
            '  background: linear-gradient(180deg, rgba(44,34,22,0.92) 0%, rgba(22,17,11,0.96) 100%) !important;',
            '  border: 1px solid #8f6f3e !important; border-top-color: #cca86c !important; border-radius: 1px !important;',
            '  color: #ebd39a !important; font-size: 12px !important; padding: 4px 10px !important; opacity: 0.9;',
            '  box-shadow: inset 0 1px 0 rgba(255,235,185,0.18), 0 2px 8px rgba(0,0,0,0.88) !important;',
            '  letter-spacing: 0.4px;',
            '}',
            'html.l1-theme #afk-toggles-entry:hover { opacity: 1; border-color: var(--l1-gold-bright) !important; color: #fff4d6 !important; }',
            'html.l1-theme #main-menu {',
            '  left: 44.5% !important; top: 61.5% !important; width: 39.5% !important;',
            '  display: grid; grid-template-columns: 1fr 1fr; align-items: stretch;',
            '  gap: clamp(7px, 0.9vw, 12px) clamp(8px, 1vw, 14px) !important;',
            '}',
            'html.l1-theme #main-menu > button, html.l1-theme #main-menu .m-dex-entry-row button,',
            'html.l1-theme #main-menu .m-wiki-entry-row button, html.l1-theme #main-menu #afk-stg-gear,',
            'html.l1-theme #load-action-panel button, html.l1-theme #creation-back-button, html.l1-theme #btn-start {',
            '  ' + BTN_9SLICE_NORM,
            '  color: var(--l1-gold-bright) !important;',
            '  text-shadow: 1px 1px 0 #000 !important;',
            '  box-shadow: 0 2px 5px rgba(0,0,0,0.85) !important;',
            '}',
            'html.l1-theme #main-menu > #btn-start-menu {',
            '  background: url("rpg/ui/l1_login_plaque_primary_hd.png?v=l1hd3") center / 100% 100% no-repeat transparent !important;',
            '  border: 0 !important; border-image: none !important; box-shadow: none !important;',
            '  filter: drop-shadow(0 4px 10px rgba(0,0,0,0.9));',
            '  min-height: clamp(36px, 3.9vw, 48px) !important; padding: 0 12px !important;',
            '  color: #fff2cf !important; font-size: clamp(12px, 1.18vw, 17px) !important; letter-spacing: 1px;',
            '  image-rendering: auto;',
            '}',
            'html.l1-theme #main-menu > #mod-login-rpg-btn {',
            '  margin-top: 0 !important;',
            '  background: url("rpg/ui/l1_login_plaque_secondary_hd.png?v=l1hd3") center / 100% 100% no-repeat transparent !important;',
            '  border: 0 !important; border-image: none !important; box-shadow: none !important;',
            '  filter: drop-shadow(0 4px 10px rgba(0,0,0,0.9));',
            '  min-height: clamp(36px, 3.9vw, 48px) !important; padding: 0 12px !important;',
            '  color: #efe4cc !important; font-size: clamp(12px, 1.15vw, 16px) !important; letter-spacing: 0.8px;',
            '  image-rendering: auto;',
            '}',
            'html.l1-theme #main-menu > #btn-start-menu:hover, html.l1-theme #main-menu > #mod-login-rpg-btn:hover {',
            '  filter: brightness(1.14) drop-shadow(0 0 8px rgba(242,202,110,0.45)); color: #fff9e6 !important;',
            '}',
            'html.l1-theme #main-menu > #btn-vfx-toggle, html.l1-theme #main-menu > #btn-vfxnum-toggle {',
            '  min-height: clamp(26px, 2.6vw, 33px) !important; padding: 2px 6px !important;',
            '  font-size: clamp(10.5px, 0.9vw, 13px) !important; color: #e8dcc0 !important;',
            '}',
            'html.l1-theme #main-menu > p {',
            '  grid-column: 1 / -1; width: 100% !important; margin: 2px 0 0 0 !important;',
            '  padding: 6px 12px !important; box-sizing: border-box;',
            '  background: rgba(16,12,8,0.78) !important;',
            '  border: 1px solid rgba(182,142,76,0.55) !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,232,167,0.12), 0 3px 10px rgba(0,0,0,0.88) !important;',
            '  color: #e6d8b8 !important; font-size: clamp(9.5px, 0.78vw, 12px) !important; line-height: 1.48 !important;',
            '  text-align: center; text-shadow: 0 1px 2px #000 !important;',
            '}',
            'html.l1-theme #main-menu > div {',
            '  grid-column: 1 / -1; width: 100%;',
            '}',
            'html.l1-theme #afk-plugin-panel .m-dex-entry-row button, html.l1-theme #afk-plugin-panel .m-wiki-entry-row button,',
            'html.l1-theme #afk-plugin-panel #afk-stg-gear {',
            '  background: linear-gradient(180deg, rgba(44,31,18,0.86) 0%, rgba(22,15,9,0.92) 100%) !important;',
            '  border: 1px solid rgba(186,144,74,0.68) !important; border-image: none !important; border-radius: 1px !important;',
            '  color: #f2dfb2 !important; text-shadow: 0 1px 2px #000 !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,232,170,0.14), 0 2px 5px rgba(0,0,0,0.75) !important;',
            '}',
            'html.l1-theme #afk-plugin-panel .m-dex-entry-main, html.l1-theme #afk-plugin-panel .m-wiki-entry-main { padding-top: .2em !important; padding-bottom: .2em !important; }',
            'html.l1-theme #afk-plugin-panel #afk-stg-gear { padding-top: .16em !important; padding-bottom: .16em !important; }',
            'html.l1-theme #load-btn-enter, html.l1-theme #btn-start {',
            '  ' + BTN_9SLICE_ACTIVE,
            '  color: #fff4d6 !important;',
            '}',
            'html.l1-theme #main-menu button:hover, html.l1-theme #afk-plugin-panel button:hover, html.l1-theme #load-action-panel button:hover {',
            '  border-color: var(--l1-gold-bright) !important; filter: brightness(1.12);',
            '}',
            '@media (max-width: 600px) and (orientation: portrait) {',
            '  html.l1-theme #main-menu {',
            '    left: 8% !important; top: 31% !important; width: 84% !important;',
            '    gap: 8px !important;',
            '  }',
            '  html.l1-theme #main-menu > #btn-start-menu, html.l1-theme #main-menu > #mod-login-rpg-btn {',
            '    min-height: 44px !important; font-size: 14px !important;',
            '  }',
            '}',
            'html.l1-theme #afk-stg-menu {',
            '  background: linear-gradient(180deg, #2a292a 0%, #191819 100%) !important; ' + FRAME_9SLICE_PANEL,
            '  box-shadow: 0 12px 28px rgba(0,0,0,0.94) !important;',
            '}',
            'html.l1-theme #afk-stg-menu button { background: transparent !important; color: var(--l1-ink) !important; border-radius: 1px !important; }',
            'html.l1-theme #afk-stg-menu button:hover { background: #312e2b !important; color: var(--l1-gold-bright) !important; }',

            /* 選角畫面（#load-select-panel）原版石雕神龕還原：淨空四神龕現代疊塊，整合至右側古典銘牌 */
            'html.l1-theme #load-select-panel { background: #030302 !important; }',
            'html.l1-theme #load-slot-grid .afk-trad-cb, html.l1-theme #load-slot-grid .afk-card-slotinfo {',
            '  visibility: hidden !important; opacity: 0 !important; pointer-events: none !important;',
            '}',
            'html.l1-theme #load-slot-grid .load-slot-badge {',
            '  background: rgba(18,17,17,0.9) !important; border: 1px solid var(--l1-silver-mid) !important;',
            '  border-radius: 1px !important; color: var(--l1-gold-bright) !important;',
            '  box-shadow: 0 2px 6px rgba(0,0,0,0.88) !important; text-shadow: 0 1px 2px #000 !important;',
            '}',
            'html.l1-theme #load-slot-grid .load-slot-badge.load-badge-party {',
            '  border-color: var(--l1-silver-hi) !important; color: #f5e6be !important;',
            '}',
            'html.l1-theme #load-action-panel {',
            '  left: 80.95% !important; top: 63.6% !important; width: 13.6% !important;',
            '  gap: clamp(3px, 0.45vw, 6px) !important;',
            '}',
            'html.l1-theme #load-action-panel > button {',
            '  height: clamp(18px, 2.1vw, 25px) !important; font-size: clamp(9px, 0.9vw, 12px) !important;',
            '}',
            'html.l1-theme #mod-load-slot-meta {',
            '  margin-top: 2px; padding: 4px 6px;',
            '  border: 1px solid rgba(176,168,155,0.5); border-radius: 1px;',
            '  background: linear-gradient(180deg, rgba(32,31,32,0.92) 0%, rgba(16,15,16,0.95) 100%);',
            '  box-shadow: inset 0 1px 0 rgba(255,248,232,0.12);',
            '  color: var(--l1-ink); font-family: Georgia, "Times New Roman", "Microsoft JhengHei", serif;',
            '  font-size: clamp(8px, 0.84vw, 11px); line-height: 1.35; text-shadow: 0 1px 2px #000;',
            '}',
            'html.l1-theme #mod-load-slot-meta .mod-lsm-line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #e8dec8; }',
            'html.l1-theme #mod-load-slot-meta .mod-lsm-sub { color: #afa798; font-size: clamp(8px, 0.76vw, 10px); }',
            'html.l1-theme #mod-load-slot-meta .mod-lsm-sherine { color: #e2a27d; }',
            'html.l1-theme #mod-load-trad-btn {',
            '  margin-top: 4px; width: 100%; height: clamp(18px, 1.95vw, 23px) !important;',
            '  padding: 0 5px !important; font-size: clamp(8px, 0.78vw, 10.5px) !important;',
            '  font-weight: 700; letter-spacing: 0.3px;',
            '}',
            'html.l1-theme #mod-load-trad-btn.is-on {',
            '  background: var(--l1-active-btn) !important; border-color: var(--l1-gold-bright) !important;',
            '  color: #fff4d6 !important; box-shadow: inset 0 0 6px rgba(242,229,198,0.22), 0 0 6px rgba(203,194,179,0.25) !important;',
            '}',
            '@media (max-width: 768px), (max-height: 520px) and (pointer: coarse) {',
            '  html.l1-theme #load-art-stage { height: auto !important; min-height: 1120px !important; padding-bottom: 24px !important; }',
            '  html.l1-theme #load-action-panel { left: 12px !important; top: 854px !important; width: calc(100% - 24px) !important; gap: 10px !important; }',
            '  html.l1-theme #load-action-panel > button { height: 48px !important; font-size: 14px !important; }',
            '  html.l1-theme #mod-load-slot-meta { grid-column: 1 / -1; margin-top: 2px; padding: 8px 10px; font-size: 12px; }',
            '  html.l1-theme #mod-load-trad-btn { height: 38px !important; font-size: 13px !important; }',
            '}',

            /* 主畫面三欄：中性深暖炭岩灰石板 ＋ 象牙白骨古銀 9-slice 雕花外框 */
            'html.l1-theme #game-screen .panel {',
            '  ' + FRAME_9SLICE_PANEL,
            '  background: ' + panelBg + ';',
            '  box-shadow: inset 0 0 0 1px rgba(9,8,8,0.92), 0 10px 24px rgba(0,0,0,0.82);',
            '}',
            'html.l1-theme #game-screen .panel-header {',
            '  background: linear-gradient(180deg, rgba(48,42,36,0.74) 0%, rgba(22,19,16,0.9) 100%), url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #1c1a18 !important;',
            '  border-bottom: 1px solid #8a6a38 !important;',
            '  border-top-left-radius: 0 !important; border-top-right-radius: 0 !important;',
            '  color: var(--l1-gold-bright) !important;',
            '  text-shadow: 0 1px 2px #000 !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,244,214,0.16), inset 0 -1px 0 #090808 !important;',
            '}',

            /* 冒險地圖精雕頂欄：桌機完美雙排對齊（第一排 標題＋四動作鈕，第二排 地區＋地圖雙古銅下拉槽），手機無干擾退回兩排 */
            'html.l1-theme #map-view-panel > .panel-header {',
            '  padding: 6px 10px !important; gap: 6px 5px !important; min-height: 40px;',
            '  background: linear-gradient(180deg, rgba(50,41,31,0.78) 0%, rgba(21,17,13,0.94) 100%), url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #191613 !important;',
            '  border-bottom: 1px solid #a88246 !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,238,194,0.2), inset 0 -2px 0 rgba(7,5,3,0.94), 0 3px 10px rgba(0,0,0,0.72) !important;',
            '}',
            '@media (min-width: 769px) {',
            '  html.l1-theme #map-view-panel > .panel-header > span {',
            '    order: 1;',
            '    font-size: 14.5px !important; letter-spacing: 0.8px; gap: 6px !important; margin-right: auto;',
            '    color: #f6e3b4 !important; text-shadow: 0 1px 2px #000, 0 0 8px rgba(196,150,74,0.28) !important;',
            '  }',
            '  html.l1-theme #map-view-panel > .panel-header > span::before {',
            '    content: ""; width: 7px; height: 7px; flex-shrink: 0; transform: rotate(45deg);',
            '    background: linear-gradient(135deg, #fff0c2 0%, #c89a4d 55%, #66491d 100%);',
            '    border: 1px solid #2b1d0b; box-shadow: 0 0 5px rgba(235,194,108,0.55);',
            '  }',
            '  html.l1-theme #map-view-panel > .panel-header > div { display: contents; }',
            '  html.l1-theme #map-view-panel > .panel-header > div > button { order: 2; }',
            '  html.l1-theme #map-view-panel > .panel-header::after { content: ""; order: 3; flex-basis: 100%; height: 0; margin-top: -6px; }',
            '  html.l1-theme #map-view-panel > .panel-header > div > button:not(#btn-revive):not(#btn-revive-inplace) {',
            '    height: 28px !important; min-height: 28px !important; line-height: 1 !important;',
            '    padding: 0 8px !important; font-size: 12px !important; letter-spacing: 0.35px;',
            '    box-sizing: border-box !important; vertical-align: middle;',
            '  }',
            '  html.l1-theme #map-view-panel > .panel-header select {',
            '    order: 4;',
            '    height: 28px !important; min-height: 28px !important; line-height: 24px !important;',
            '    padding: 0 26px 0 9px !important; font-size: 12.5px !important;',
            '    font-family: var(--l1-pixel-font) !important; box-sizing: border-box !important;',
            '  }',
            '  html.l1-theme #map-view-panel > .panel-header #map-category { flex: 1 1 38%; max-width: none !important; min-width: 110px; }',
            '  html.l1-theme #map-view-panel > .panel-header #map-select { flex: 1 1 56%; max-width: none !important; min-width: 148px; }',
            '}',
            '@media (max-width: 768px), (max-height: 520px) and (pointer: coarse) {',
            '  html.l1-theme #map-view-panel > .panel-header > span { font-size: 0 !important; line-height: 0 !important; }',
            '  html.l1-theme #map-view-panel > .panel-header > div { gap: 5px !important; align-items: center; }',
            '  html.l1-theme #map-view-panel > .panel-header > div > button:not(#btn-revive):not(#btn-revive-inplace) {',
            '    height: 36px !important; min-height: 36px !important; padding: 0 6px !important; font-size: 12px !important;',
            '  }',
            '  html.l1-theme #map-view-panel > .panel-header select {',
            '    height: 36px !important; min-height: 36px !important; line-height: 32px !important;',
            '    padding: 0 26px 0 9px !important; max-width: none !important; font-size: 13px !important;',
            '    font-family: var(--l1-pixel-font) !important; box-sizing: border-box !important;',
            '  }',
            '}',

            /* 左欄角色狀態卡：古典石刻數值槽＋古銅分隔線＋暖金名稱牌 */
            'html.l1-theme #status-panel { background-color: rgba(18,16,15,0.96) !important; }',
            'html.l1-theme #status-panel > .panel-header {',
            '  padding: 7px 12px !important;',
            '  background: linear-gradient(180deg, rgba(50,43,35,0.82) 0%, rgba(22,19,16,0.68) 100%) !important;',
            '  border-bottom: 1px solid rgba(168,132,72,0.58) !important;',
            '  color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #st-classname { color: #ebd29a !important; letter-spacing: 0.6px; }',
            'html.l1-theme #st-class {',
            '  color: #fff3d6 !important; border: 1px solid rgba(176,144,88,0.34); border-radius: 1px !important;',
            '  background: rgba(12,10,8,0.48); padding: 1px 8px !important;',
            '  text-shadow: 0 1px 2px #000;',
            '}',
            'html.l1-theme #st-class:hover { background: rgba(88,66,34,0.62) !important; border-color: #e4c17a !important; }',
            'html.l1-theme #status-panel .status-compact-body {',
            '  padding: 9px 12px 11px !important; gap: 6px !important;',
            '  background: linear-gradient(180deg, rgba(16,14,12,0.45) 0%, rgba(10,9,8,0.72) 100%);',
            '}',
            'html.l1-theme #status-panel .status-level-row,',
            'html.l1-theme #status-panel .status-gold-row {',
            '  padding: 4px 8px; background: rgba(10,9,8,0.62);',
            '  border: 1px solid rgba(120,104,80,0.42); border-radius: 1px;',
            '  box-shadow: inset 0 1px 3px rgba(0,0,0,0.8); color: #b9ae9a !important;',
            '}',
            'html.l1-theme #status-panel .status-defense-row {',
            '  flex-direction: row !important; gap: 6px !important; color: #b9ae9a !important;',
            '}',
            'html.l1-theme #status-panel .status-stat {',
            '  flex: 1; padding: 4px 8px; background: rgba(10,9,8,0.62);',
            '  border: 1px solid rgba(120,104,80,0.42); border-radius: 1px;',
            '  box-shadow: inset 0 1px 3px rgba(0,0,0,0.8);',
            '}',
            'html.l1-theme #status-panel .status-stat strong, html.l1-theme #st-lv { color: #f6ead0 !important; text-shadow: 0 1px 2px #000; }',
            'html.l1-theme #st-gold { color: #f5cd6a !important; text-shadow: 0 1px 2px #000; }',

            /* 血條／魔條／經驗條：全面改用原廠 Sprite.pak 468/460/470.img 雙高光金屬管原像素（含深棗紅／灰紫藍安全回退） */
            'html.l1-theme .bar-bg, html.l1-theme #mobile-vitals .mv-bar, html.l1-theme #m-stat-bar [style*="background:#15151b"] {',
            '  background: linear-gradient(180deg, #0b0a0a 0%, #191818 50%, #0d0c0c 100%) !important;',
            '  border: 1px solid #8a8275 !important; border-top-color: #2c2925 !important; border-left-color: #2c2925 !important;',
            '  border-radius: 1px !important;',
            '  box-shadow: inset 0 1px 3px #000, 0 0 0 1px rgba(9,8,8,0.88) !important;',
            '}',
            'html.l1-theme #bar-hp, html.l1-theme #mv-hp-fill, html.l1-theme #ms-hp-bar {',
            '  background: url("rpg/ui/l1_hp_bar_hd.png?v=l1hd3") left center / auto 100% repeat-x, linear-gradient(180deg, #a81e1a 0%, #72110f 55%, #3d0807 100%) !important;',
            '  image-rendering: auto;',
            '}',
            'html.l1-theme #bar-mp, html.l1-theme #mv-mp-fill, html.l1-theme #ms-mp-bar {',
            '  background: url("rpg/ui/l1_mp_bar_hd.png?v=l1hd3") left center / auto 100% repeat-x, linear-gradient(180deg, #585c87 0%, #393c62 55%, #20223d 100%) !important;',
            '  image-rendering: auto;',
            '}',
            'html.l1-theme #bar-exp, html.l1-theme #ms-exp-bar { background: url("rpg/ui/l1_exp_bar_hd.png?v=l1hd3") left center / auto 100% repeat-x, linear-gradient(90deg, #8b6a28 0%, #d9b563 100%) !important; image-rendering: auto; }',
            'html.l1-theme #mobile-vitals, html.l1-theme #m-stat-bar { background: #141314 !important; border-bottom: 1px solid var(--l1-silver-mid) !important; }',
            'html.l1-theme #m-stat-card { background: ' + modalBg + ' !important; ' + FRAME_9SLICE_PANEL + ' }',
            'html.l1-theme #m-stat-close, html.l1-theme #m-log-sheet .m-log-sw {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-silver-mid) !important; border-radius: 1px !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #tab-stats.ability-window-tab { align-items: center !important; background: #0c0b0c !important; }',
            'html.l1-theme #tab-stats:not(.afk-sl) .ability-window-shell { margin: 0 auto !important; }',

            /* 右欄 3x4 主導覽鈕：清除行內五彩漸層，全面統一為原廠石雕浮雕與暖古銅金 9-Slice */
            'html.l1-theme #game-screen #col-right .tab-bar {',
            '  padding: 6px !important; gap: 5px !important;',
            '  background: linear-gradient(180deg, rgba(30,27,24,0.9) 0%, rgba(18,16,15,0.96) 100%), url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #1c1a18 !important;',
            '}',
            'html.l1-theme #game-screen #col-right .tab-bar .btn,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-collection,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-autosell,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-pvp,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-clan,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-automation {',
            '  ' + BTN_9SLICE_NORM,
            '  background-image: none !important;',
            '  color: #e6dcc8 !important;',
            '  text-shadow: 1px 1px 0 #000 !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,245,220,0.08), 0 1px 3px rgba(0,0,0,0.88) !important;',
            '  letter-spacing: 0.4px;',
            '}',
            'html.l1-theme #game-screen #col-right .tab-bar .btn:hover:not(:disabled) {',
            '  filter: brightness(1.18); color: #fff4d6 !important;',
            '}',
            'html.l1-theme #game-screen #col-right .tab-bar .btn.active {',
            '  ' + BTN_9SLICE_ACTIVE,
            '  background-image: none !important;',
            '  color: #fff6dc !important; box-shadow: 0 0 8px rgba(235,194,108,0.34) !important;',
            '}',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-collection { box-shadow: inset 0 2px 0 rgba(214,175,92,0.72), 0 1px 3px rgba(0,0,0,0.88) !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-autosell { box-shadow: inset 0 2px 0 rgba(176,120,96,0.68), 0 1px 3px rgba(0,0,0,0.88) !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-clan { box-shadow: inset 0 2px 0 rgba(174,82,82,0.72), 0 1px 3px rgba(0,0,0,0.88) !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-automation { box-shadow: inset 0 2px 0 rgba(118,158,150,0.7), 0 1px 3px rgba(0,0,0,0.88) !important; }',

            /* 主畫面通用 .btn 與冒險地圖列 */
            'html.l1-theme #game-screen .btn {',
            '  background: var(--l1-iron-btn); border: 1px solid #786a56; border-radius: 1px; color: var(--l1-ink);',
            '  box-shadow: inset 0 1px 0 rgba(255,248,232,0.12), 0 1px 3px rgba(0,0,0,0.82);',
            '}',
            'html.l1-theme #game-screen .btn:hover:not(:disabled) { background: var(--l1-iron-btn-hover); border-color: #d6bc84; color: #fff4d6; }',
            'html.l1-theme #btn-pandora-shortcut, html.l1-theme #btn-teleport, html.l1-theme #btn-return-town {',
            '  ' + BTN_9SLICE_NORM,
            '  background-image: none !important;',
            '  color: #f3e4c2 !important; text-shadow: 1px 1px 0 #000 !important;',
            '  box-shadow: 0 2px 5px rgba(0,0,0,0.86) !important;',
            '}',
            'html.l1-theme #btn-pandora-shortcut:hover, html.l1-theme #btn-teleport:hover, html.l1-theme #btn-return-town:hover {',
            '  filter: brightness(1.18); color: #fff7df !important;',
            '}',
            'html.l1-theme #btn-revive, html.l1-theme #btn-revive-inplace {',
            '  background: var(--l1-crimson-btn) !important; border: 1px solid #d4a66a !important; border-radius: 1px !important;',
            '  color: #fff2d8 !important; text-shadow: 1px 1px 0 #000 !important;',
            '}',

            /* 左欄隊伍面板（支援瀏覽器 rgb() 序列化，全面換用原廠浮雕 9-Slice 與深暖炭岩槽） */
            'html.l1-theme #squad-tab-btn-team, html.l1-theme #squad-tab-btn-skill, html.l1-theme #squad-tab-btn-cmd {',
            '  ' + BTN_9SLICE_NORM,
            '  background-image: none !important;',
            '  font-weight: 700 !important; color: var(--l1-ink-muted) !important; text-shadow: 1px 1px 0 #000 !important;',
            '}',
            'html.l1-theme #squad-tab-btn-team:hover, html.l1-theme #squad-tab-btn-skill:hover, html.l1-theme #squad-tab-btn-cmd:hover {',
            '  filter: brightness(1.16); color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #squad-tab-btn-team[style*="#b45309"], html.l1-theme #squad-tab-btn-skill[style*="#b45309"], html.l1-theme #squad-tab-btn-cmd[style*="#b45309"],',
            'html.l1-theme #squad-tab-btn-team[style*="180, 83, 9"], html.l1-theme #squad-tab-btn-skill[style*="180, 83, 9"], html.l1-theme #squad-tab-btn-cmd[style*="180, 83, 9"],',
            'html.l1-theme #squad-tab-btn-team[style*="217, 119, 6"], html.l1-theme #squad-tab-btn-skill[style*="217, 119, 6"], html.l1-theme #squad-tab-btn-cmd[style*="217, 119, 6"] {',
            '  ' + BTN_9SLICE_ACTIVE,
            '  background-image: none !important;',
            '  color: #fff4d6 !important; box-shadow: 0 0 6px rgba(242,229,198,0.24) !important;',
            '}',
            'html.l1-theme #squad-tab-btn-team[style*="#334155"], html.l1-theme #squad-tab-btn-skill[style*="#334155"], html.l1-theme #squad-tab-btn-cmd[style*="#334155"],',
            'html.l1-theme #squad-tab-btn-team[style*="51, 65, 85"], html.l1-theme #squad-tab-btn-skill[style*="51, 65, 85"], html.l1-theme #squad-tab-btn-cmd[style*="51, 65, 85"] {',
            '  ' + BTN_9SLICE_NORM,
            '  background-image: none !important;',
            '  color: var(--l1-ink-muted) !important;',
            '}',
            'html.l1-theme #squad-body [class*="bg-slate-"]:not(select):not(input):not(textarea):not(button), html.l1-theme #squad-body [class*="bg-gray-"]:not(select):not(input):not(textarea):not(button), html.l1-theme #squad-body [class*="border-slate-"]:not(select):not(input):not(textarea):not(button) {',
            '  background: rgba(21,19,17,0.92) !important; border-color: #635542 !important; border-radius: 1px !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,244,218,0.06) !important;',
            '}',

            /* 中欄日誌與世界頻道：清除 9999px 膠囊圓角，統一為原廠斑駁石板窗與方角石刻分頁／過濾牌 */
            'html.l1-theme #combat-log-panel > .panel-header, html.l1-theme #syslog-panel > .panel-header {',
            '  padding: 6px 10px !important; border-bottom: 1px solid #8a6a38 !important;',
            '}',
            'html.l1-theme .log-bg {',
            '  background: linear-gradient(180deg, rgba(16,15,18,0.48) 0%, rgba(11,10,13,0.62) 100%), url("rpg/ui/l1_chat_slate_tile_hd.png?v=l1hd3") repeat #222126 !important;',
            '  border-radius: 0 !important;',
            '  border-color: #6b604e !important;',
            '  text-shadow: 1px 1px 0 rgba(0,0,0,0.95);',
            '}',
            'html.l1-theme .logtab-btn {',
            '  ' + BTN_9SLICE_NORM,
            '  background-image: none !important; border-radius: 1px !important;',
            '  padding: 3px 9px !important; font-size: 12.5px !important; color: var(--l1-ink-muted) !important;',
            '  text-shadow: 1px 1px 0 #000 !important;',
            '}',
            'html.l1-theme .logtab-btn:hover { color: #f6e7c2 !important; filter: brightness(1.16); }',
            'html.l1-theme .logtab-btn.logtab-on {',
            '  ' + BTN_9SLICE_ACTIVE,
            '  background-image: none !important; color: #fff3d4 !important;',
            '  box-shadow: 0 0 6px rgba(235,194,108,0.26) !important;',
            '}',
            'html.l1-theme #combat-log-panel .cf-pill {',
            '  border-radius: 1px !important; border-image: none !important;',
            '  padding: 3px 6px !important; font-size: 11px !important; line-height: 1.1 !important;',
            '  background: linear-gradient(180deg, #2d2924 0%, #191613 100%) !important;',
            '  border: 1px solid #6b5d49 !important; border-top-width: 2px !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,244,218,0.08), 0 1px 2px rgba(0,0,0,0.85) !important;',
            '  filter: none !important; text-shadow: 1px 1px 0 #000 !important;',
            '}',
            'html.l1-theme #combat-log-panel .cf-pill:hover { border-color: #c8a86e !important; filter: brightness(1.16) !important; }',
            'html.l1-theme #combat-log-panel .cf-pill.cf-off { opacity: 0.38 !important; filter: grayscale(0.85) !important; }',
            'html.l1-theme #cf-btn-hp { border-top-color: #c9564e !important; }',
            'html.l1-theme #cf-btn-status { border-top-color: #cbb996 !important; }',
            'html.l1-theme #cf-btn-enemy { border-top-color: #d1483f !important; }',
            'html.l1-theme #cf-btn-player { border-top-color: #79a9df !important; }',
            'html.l1-theme #cf-btn-mercenary { border-top-color: #67b88d !important; }',
            'html.l1-theme #cf-btn-summon { border-top-color: #b58ce0 !important; }',
            'html.l1-theme #cf-btn-pet { border-top-color: #db9453 !important; }',
            'html.l1-theme #combat-log-unlock, html.l1-theme #sys-log-unlock, html.l1-theme #world-log-unlock {',
            '  border-radius: 1px !important;',
            '  background: linear-gradient(180deg, #5e4422 0%, #312311 100%) !important;',
            '  border: 1px solid #d4af63 !important; color: #fff2cf !important;',
            '  text-shadow: 1px 1px 0 #000 !important; box-shadow: 0 4px 12px rgba(0,0,0,0.92) !important;',
            '}',
            'html.l1-theme #sys-log-pins {',
            '  background: linear-gradient(180deg, rgba(44,34,20,0.86) 0%, rgba(24,18,11,0.92) 100%) !important;',
            '  border-bottom: 1px solid #7d6237 !important; color: #efe3c6 !important;',
            '}',
            'html.l1-theme #world-input-row {',
            '  background: linear-gradient(180deg, #221e1a 0%, #151311 100%) !important;',
            '  border-top: 1px solid #7d6237 !important; border-radius: 0 !important; padding: 6px 8px !important;',
            '}',
            'html.l1-theme #world-input {',
            '  background: #0d0b0a !important; border: 1px solid #756144 !important; border-radius: 1px !important;',
            '  color: #efe7d8 !important; font-size: 13px !important;',
            '}',
            'html.l1-theme #world-input::placeholder { color: #8c7f6c !important; }',
            'html.l1-theme #world-send {',
            '  ' + BTN_9SLICE_NORM,
            '  background-image: none !important; padding: 3px 12px !important;',
            '  color: #f3e4c2 !important; text-shadow: 1px 1px 0 #000 !important;',
            '}',
            'html.l1-theme #world-send:hover { filter: brightness(1.18); color: #fff6dc !important; }',

            /* 戰鬥區、城鎮場景雕花畫框、依功能分色之古典 NPC 名牌、NPC 互動大視窗與右欄全分頁古典化 */
            'html.l1-theme #battle-view:not(.has-bg) .mob-target { background: #1c1a18; border: 1px solid #70604a; border-radius: 1px; }',
            'html.l1-theme #battle-view:not(.has-bg) .mob-target.active { background: #3b1310; border-color: #d45b4a; box-shadow: 0 0 8px rgba(212,91,74,0.34); }',
            'html.l1-theme #town-view {',
            '  padding: 10px 12px 12px !important; gap: 8px !important;',
            '  background: linear-gradient(180deg, rgba(16,14,12,0.52) 0%, rgba(10,9,8,0.74) 100%) !important;',
            '}',
            'html.l1-theme #town-npc-container {',
            '  background: rgba(22,20,18,0.94) !important; border: 1px solid #70604a !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #town-npc-map, html.l1-theme #battle-view.has-bg {',
            '  ' + FRAME_9SLICE_THIN,
            '  box-shadow: 0 0 0 1px rgba(8,6,4,0.96), 0 8px 22px rgba(0,0,0,0.88), inset 0 0 42px rgba(6,4,2,0.74) !important;',
            '}',
            /* 野外戰場（全 139 張統一古典融合：黑鐵暗棗紅怪物血條、方角徽章銘牌與骨銀狀態列框） */
            'html.l1-theme #battle-view .mob-hp-bar > div {',
            '  background: #100e0d !important; border: 1px solid #8a7b63 !important; border-radius: 0 !important;',
            '  box-shadow: 0 1px 3px rgba(0,0,0,0.92), inset 0 1px 1px rgba(0,0,0,0.85) !important;',
            '}',
            'html.l1-theme #battle-view .mob-hp-bar > div > div {',
            '  background: linear-gradient(90deg, #7f1d1d 0%, #dc2626 100%) !important;',
            '}',
            'html.l1-theme #battle-view .mob-badge-row span {',
            '  border-radius: 1px !important; text-shadow: 1px 1px 0 #000 !important;',
            '  box-shadow: 0 1px 4px rgba(0,0,0,0.88) !important;',
            '}',
            'html.l1-theme #battle-view #status-icon-bar:not(:empty) {',
            '  background: rgba(14,12,10,0.72) !important; border: 1px solid rgba(176,148,96,0.54) !important;',
            '  border-radius: 1px !important; padding: 2px 4px !important;',
            '  box-shadow: 0 2px 8px rgba(0,0,0,0.85), inset 0 1px 0 rgba(255,244,216,0.1) !important;',
            '}',
            'html.l1-theme #m-battle-buffs {',
            '  background: linear-gradient(180deg, #201c18 0%, #14120f 100%) !important;',
            '  border: 1px solid #6e5e46 !important; border-radius: 1px !important;',
            '  color: #e6dac0 !important; box-shadow: inset 0 1px 0 rgba(255,244,216,0.08), 0 2px 6px rgba(0,0,0,0.78) !important;',
            '}',

            /* NPC 場上古典通透暗金絲銘牌（依 data-l1-role 自動渲染 8 類機能微光菱徽＋呼應職稱色系） */
            'html.l1-theme .town-npc .tn-label {',
            '  border-radius: 1px !important; padding: 1px 5px 1.5px 5px !important; line-height: 1.12 !important; margin-bottom: 3px;',
            '  background: linear-gradient(180deg, rgba(22,17,12,0.8) 0%, rgba(10,8,5,0.9) 100%) !important;',
            '  border: 1px solid rgba(176,140,82,0.62) !important;',
            '  border-top-color: rgba(232,198,128,0.72) !important;',
            '  border-bottom-color: var(--l1-role-accent, rgba(140,108,56,0.84)) !important;',
            '  border-right-color: rgba(66,49,25,0.88) !important;',
            '  box-shadow: 0 2px 7px rgba(0,0,0,0.92), inset 0 1px 0 rgba(255,238,190,0.14) !important;',
            '  transition: border-color .14s ease, background .14s ease, box-shadow .14s ease;',
            '}',
            'html.l1-theme .town-npc:not(.wandering-player) .tn-label::before {',
            '  content: ""; display: inline-block; width: 4.5px; height: 4.5px; margin-right: 3.5px;',
            '  vertical-align: middle; transform: translateY(-0.5px) rotate(45deg);',
            '  background: var(--l1-role-dot, #e4c17a);',
            '  box-shadow: 0 0 4px var(--l1-role-glow, rgba(228,193,122,0.58));',
            '}',
            'html.l1-theme .town-npc[data-l1-role="magic"] { --l1-role-dot: #7ec8f2; --l1-role-glow: rgba(126,200,242,0.7); --l1-role-accent: rgba(110,174,218,0.84); --l1-role-title: #a8d8f5; }',
            'html.l1-theme .town-npc[data-l1-role="warehouse"] { --l1-role-dot: #f2c15a; --l1-role-glow: rgba(242,193,90,0.72); --l1-role-accent: rgba(212,164,68,0.88); --l1-role-title: #ebd08c; }',
            'html.l1-theme .town-npc[data-l1-role="craft"] { --l1-role-dot: #e58b4e; --l1-role-glow: rgba(229,139,78,0.7); --l1-role-accent: rgba(204,116,58,0.85); --l1-role-title: #e9b58e; }',
            'html.l1-theme .town-npc[data-l1-role="blackmarket"] { --l1-role-dot: #c588f7; --l1-role-glow: rgba(197,136,247,0.72); --l1-role-accent: rgba(164,104,212,0.86); --l1-role-title: #d8b5fa; }',
            'html.l1-theme .town-npc[data-l1-role="shop"] { --l1-role-dot: #70cf9c; --l1-role-glow: rgba(112,207,156,0.68); --l1-role-accent: rgba(88,176,128,0.84); --l1-role-title: #a6dbb9; }',
            'html.l1-theme .town-npc[data-l1-role="quest"] { --l1-role-dot: #e86c60; --l1-role-glow: rgba(232,108,96,0.7); --l1-role-accent: rgba(196,84,74,0.86); --l1-role-title: #ebb3aa; }',
            'html.l1-theme .town-npc[data-l1-role="ally"] { --l1-role-dot: #dfd3ba; --l1-role-glow: rgba(223,211,186,0.65); --l1-role-accent: rgba(182,168,142,0.84); --l1-role-title: #d4c8ae; }',
            'html.l1-theme .town-npc[data-l1-role="pet"] { --l1-role-dot: #e0ab6c; --l1-role-glow: rgba(224,171,108,0.68); --l1-role-accent: rgba(196,144,82,0.84); --l1-role-title: #e6c398; }',
            'html.l1-theme .town-npc.has-castle-crown .tn-label { margin-bottom: 14px; }',
            'html.l1-theme .town-npc:hover .tn-label {',
            '  border-color: #f6d586 !important;',
            '  background: linear-gradient(180deg, rgba(44,32,18,0.95) 0%, rgba(20,14,8,0.98) 100%) !important;',
            '  box-shadow: 0 2px 10px rgba(0,0,0,0.96), 0 0 8px rgba(242,202,110,0.34), inset 0 1px 0 rgba(255,244,210,0.22) !important;',
            '}',
            'html.l1-theme .town-npc .tn-label .tn-name { font-size: 11px !important; color: #fce8b2 !important; text-shadow: 1px 1px 0 #000, 0 0 3px #000 !important; }',
            'html.l1-theme .town-npc .tn-label .tn-title { font-size: 9px !important; margin-left: 2.5px !important; color: var(--l1-role-title, #c7b89a) !important; text-shadow: 1px 1px 0 #000 !important; }',
            'html.l1-theme .town-npc.wandering-player {',
            '  pointer-events: none !important;',
            '}',
            'html.l1-theme .town-npc.wandering-player .tn-body,',
            'html.l1-theme .town-npc.wandering-player .tn-shadow,',
            'html.l1-theme .town-npc.wandering-player .tn-castle-crown {',
            '  pointer-events: none !important;',
            '}',
            'html.l1-theme .town-npc.wandering-player .l1-buyer-hit {',
            '  position: absolute; left: 50%; bottom: 0; transform: translateX(-50%);',
            '  pointer-events: auto !important; cursor: pointer; z-index: 5; background: transparent;',
            '}',
            'html.l1-theme .town-npc.wandering-player .tn-label {',
            '  pointer-events: auto !important; cursor: pointer;',
            '  border-color: #9b73ad !important; border-top-color: #cda6e0 !important;',
            '  background: linear-gradient(180deg, rgba(32,20,38,0.9) 0%, rgba(18,11,22,0.95) 100%) !important;',
            '  box-shadow: 0 2px 8px rgba(0,0,0,0.92), inset 0 1px 0 rgba(235,204,255,0.16) !important;',
            '}',
            'html.l1-theme .town-npc.wandering-player:hover {',
            '  filter: none; transform: translate(-50%, -100%);',
            '}',
            'html.l1-theme .town-npc.wandering-player:has(.l1-buyer-hit:hover, .tn-label:hover) {',
            '  filter: brightness(1.16) drop-shadow(0 0 7px rgba(196,154,255,0.72));',
            '  transform: translate(-50%, -100%) scale(1.06); z-index: 999 !important;',
            '}',
            'html.l1-theme .town-npc.wandering-player .tn-label .tn-name { color: #eed6ff !important; text-shadow: 1px 1px 0 #000 !important; }',
            'html.l1-theme .town-npc.wandering-player .tn-label .tn-title { color: #c7b5dc !important; text-shadow: 1px 1px 0 #000 !important; }',

            /* NPC 互動浮動大視窗：升級完整原廠 9-Slice 雕花石板大框＋古銅卡片與操作鈕 */
            'html.l1-theme #town-interaction-container#town-interaction-container {',
            '  background: ' + modalBg + ' !important;',
            '  ' + FRAME_9SLICE_MODAL,
            '  color: var(--l1-ink) !important;',
            '  box-shadow: 0 20px 54px rgba(0,0,0,0.96) !important;',
            '  padding: 0 !important;',
            '}',
            'html.l1-theme #town-interaction-header {',
            '  padding: 10px 14px !important; margin-bottom: 0 !important;',
            '  background: linear-gradient(180deg, rgba(50,42,33,0.88) 0%, rgba(23,19,16,0.96) 100%) !important;',
            '  border-bottom: 1px solid #96723c !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,244,210,0.16) !important;',
            '}',
            'html.l1-theme #interaction-npc-name {',
            '  font-family: var(--l1-pixel-font) !important; font-size: 18px !important;',
            '  color: #f6e1ad !important; text-shadow: 0 1px 2px #000 !important;',
            '}',
            'html.l1-theme #interaction-npc-title { color: #c5b494 !important; margin-left: 8px !important; font-size: 13px !important; }',
            'html.l1-theme #interaction-content { padding: 14px !important; }',
            'html.l1-theme #interaction-content [class*="bg-slate-"]:not(select):not(input):not(textarea):not(button), html.l1-theme #interaction-content [class*="bg-gray-"]:not(select):not(input):not(textarea):not(button), html.l1-theme #interaction-content [class*="bg-zinc-"]:not(select):not(input):not(textarea):not(button) {',
            '  background: rgba(21,19,17,0.92) !important; border-color: #635542 !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #interaction-content [class*="border-slate-"]:not(select):not(input):not(textarea):not(button), html.l1-theme #interaction-content [class*="border-gray-"]:not(select):not(input):not(textarea):not(button) { border-color: #635542 !important; }',
            'html.l1-theme #interaction-content [class*="rounded-"] { border-radius: 1px !important; }',
            'html.l1-theme #interaction-content button:not(#town-interaction-close):not([disabled]) {',
            '  border-radius: 1px !important; text-shadow: 1px 1px 0 #000;',
            '}',
            'html.l1-theme #interaction-content button[class*="bg-blue-"], html.l1-theme #interaction-content button[class*="bg-sky-"],',
            'html.l1-theme #interaction-content button[class*="bg-emerald-"], html.l1-theme #interaction-content button[class*="bg-amber-"] {',
            '  background: var(--l1-active-btn) !important; border: 1px solid #c6a15e !important; color: #fff4d6 !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,244,210,0.16), 0 1px 4px rgba(0,0,0,0.85) !important;',
            '}',
            'html.l1-theme #interaction-content button[class*="bg-blue-"]:hover, html.l1-theme #interaction-content button[class*="bg-sky-"]:hover,',
            'html.l1-theme #interaction-content button[class*="bg-emerald-"]:hover, html.l1-theme #interaction-content button[class*="bg-amber-"]:hover {',
            '  filter: brightness(1.16); border-color: #f3d796 !important;',
            '}',
            'html.l1-theme #interaction-content button[class*="bg-slate-"] {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid #7a6d59 !important; color: #ece3d0 !important;',
            '}',

            /* 右欄 9 大分頁內容區（#tab-content-panel）：全面暖化深炭岩古銀卡，零冷藍灰殘留（排除表單控制項以保留古銅下拉槽，並保留不可穿紅底與稀有度光暈） */
            'html.l1-theme #tab-content-panel [class*="bg-slate-"]:not(select):not(input):not(textarea):not(button):not(label), html.l1-theme #tab-content-panel [class*="bg-gray-"]:not(select):not(input):not(textarea):not(button):not(label), html.l1-theme #tab-content-panel [class*="bg-zinc-"]:not(select):not(input):not(textarea):not(button):not(label) {',
            '  background: rgba(22,20,18,0.92) !important; border-color: #605444 !important; border-radius: 1px !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,244,218,0.05) !important;',
            '}',
            'html.l1-theme #tab-content-panel [class*="border-slate-"]:not(select):not(input):not(textarea):not(button):not(label), html.l1-theme #tab-content-panel [class*="border-gray-"]:not(select):not(input):not(textarea):not(button):not(label) { border-color: #605444 !important; }',
            'html.l1-theme #tab-content-panel .rounded-lg, html.l1-theme #tab-content-panel .rounded-xl, html.l1-theme #tab-content-panel .rounded-md { border-radius: 1px !important; }',
            'html.l1-theme #tab-automation > div + div { margin-top: 8px; }',
            'html.l1-theme #tab-content-panel button[class*="bg-slate-"], html.l1-theme #tab-content-panel label.btn[class*="bg-slate-"] {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid #786a56 !important; color: #ece4d2 !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #tab-content-panel button[class*="bg-slate-"]:hover, html.l1-theme #tab-content-panel label.btn[class*="bg-slate-"]:hover {',
            '  background: var(--l1-iron-btn-hover) !important; border-color: #d6bc84 !important; color: #fff4d6 !important;',
            '}',
            'html.l1-theme #tab-content-panel button[class*="bg-blue-"]:not([disabled]), html.l1-theme #tab-content-panel button[class*="bg-sky-"]:not([disabled]),',
            'html.l1-theme #tab-content-panel button[class*="bg-emerald-"]:not([disabled]), html.l1-theme #tab-content-panel button[class*="bg-amber-"]:not([disabled]) {',
            '  background: var(--l1-active-btn) !important; border: 1px solid #b59254 !important; color: #fff4d6 !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #tab-content-panel button[class*="bg-red-"]:not([disabled]) {',
            '  background: var(--l1-crimson-btn) !important; border: 1px solid #b66a58 !important; color: #fde8d8 !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #afk-npclist .afk-npcl-row {',
            '  background: rgba(24,22,19,0.94) !important; border: 1px solid #665846 !important; border-radius: 1px !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,248,232,0.06) !important;',
            '}',
            'html.l1-theme #afk-npclist .afk-npcl-row:hover {',
            '  background: #302b24 !important; border-color: #d6bc84 !important;',
            '}',

            /* 物品彈窗、倉庫浮動窗、四大收集冊與上游全螢幕彈窗（雙 ID 特異性穩壓 style.css :is()，謹守不可強制 display） */
            'html.l1-theme #item-modal#item-modal > div, html.l1-theme #item-modal#item-modal > div:not(#modal-compare), html.l1-theme #modal-compare#modal-compare,',
            'html.l1-theme #warehouse-window-frame#warehouse-window-frame,',
            'html.l1-theme #card-book#card-book > div, html.l1-theme #equip-book#equip-book > div,',
            'html.l1-theme #misc-book#misc-book > div, html.l1-theme #relic-book#relic-book > div,',
            'html.l1-theme #collection-panel#collection-panel > div,',
            'html.l1-theme #autosell-rule-modal#autosell-rule-modal .as-box, html.l1-theme #autosell-preview-modal#autosell-preview-modal > div,',
            'html.l1-theme #poly-modal#poly-modal > div, html.l1-theme #osiris-box-modal#osiris-box-modal > div,',
            'html.l1-theme #summon-select-overlay#summon-select-overlay > div, html.l1-theme #pet-evo-overlay#pet-evo-overlay > div,',
            'html.l1-theme #pet-gear-overlay#pet-gear-overlay > div, html.l1-theme #pvp-arena-modal#pvp-arena-modal > div,',
            'html.l1-theme #pvp-result-modal#pvp-result-modal > div, html.l1-theme #offline-reward-modal#offline-reward-modal > div {',
            '  background: ' + modalBg + ' !important;',
            '  ' + FRAME_9SLICE_MODAL,
            '  color: var(--l1-ink) !important;',
            '  box-shadow: 0 18px 48px rgba(0,0,0,0.94) !important;',
            '}',
            'html.l1-theme #card-book-body [class*="bg-slate-"], html.l1-theme #equip-book-body [class*="bg-slate-"],',
            'html.l1-theme #misc-book-body [class*="bg-slate-"], html.l1-theme #relic-book-body [class*="bg-slate-"] {',
            '  background: rgba(24,23,24,0.92) !important; border-color: #59534b !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #item-modal #modal-actions > button {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-silver-mid) !important;',
            '  border-radius: 1px !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #item-modal #modal-actions > button:hover { background: var(--l1-iron-btn-hover) !important; border-color: var(--l1-gold-bright) !important; }',
            'html.l1-theme #item-modal > div > button {',
            '  background: var(--l1-close-ear-bg) !important; border: 1px solid #cfc7b8 !important; border-radius: 1px !important; color: #f4efe4 !important;',
            '}',
            'html.l1-theme .warehouse-window-header,',
            'html.l1-theme #card-book > div > div:first-child, html.l1-theme #equip-book > div > div:first-child,',
            'html.l1-theme #misc-book > div > div:first-child, html.l1-theme #relic-book > div > div:first-child,',
            'html.l1-theme #collection-panel > div > div:first-child {',
            '  background: linear-gradient(180deg, #333133 0%, #222123 58%, #181719 100%) !important;',
            '  border-bottom: 1px solid var(--l1-silver-mid) !important;',
            '}',
            'html.l1-theme #card-book-tabs, html.l1-theme #equip-book-tabs, html.l1-theme #misc-book-tabs, html.l1-theme #relic-book-tabs {',
            '  background: #181718 !important; border-bottom: 1px solid #5b554d !important;',
            '}',
            'html.l1-theme #collection-panel > div > div:last-child button {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-silver-mid) !important;',
            '  border-radius: 1px !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #collection-panel > div > div:last-child button:hover {',
            '  background: var(--l1-active-btn) !important; border-color: var(--l1-gold-bright) !important;',
            '}',

            /* 經典 4x6 格狀背包：換裝原廠 538.img 斑駁石板編織外殼＋黃金長矛與原廠暗金格線（保留套裝／遺物／鎖定邊框光暈） */
            'html.l1-theme body:not(.afk-invlist) .classic-inventory-tab { background: #0c0b0e !important; }',
            'html.l1-theme body:not(.afk-invlist) .classic-list-toolbar { background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #1c1b20 !important; border-bottom: 1px solid #8a6a38 !important; }',
            'html.l1-theme body:not(.afk-invlist) .classic-inventory-shell { background-image: url("rpg/ui/l1_bag_shell_hd.png?v=l1hd2") !important; image-rendering: auto !important; }',
            'html.l1-theme body:not(.afk-invlist) .classic-inventory-viewport { background: #08080a !important; }',
            'html.l1-theme body:not(.afk-invlist) .classic-inventory-viewport > .classic-grid-empty {',
            '  background: url("rpg/ui/l1_bag_cell_hd.png?v=l1hd2") center / 100% 100% no-repeat #08080a !important;',
            '  border: 0 !important; box-shadow: none !important; image-rendering: auto;',
            '}',
            'html.l1-theme body:not(.afk-invlist) .classic-inventory-viewport > .list-item {',
            '  background: url("rpg/ui/l1_bag_cell_hd.png?v=l1hd2") center / 100% 100% no-repeat #09090c !important;',
            '  image-rendering: auto;',
            '}',
            'html.l1-theme body:not(.afk-invlist) .classic-inventory-viewport > .list-item:not(.rem-slot-lit):not(.set-slot-lit):not(.classic-item-locked) {',
            '  border-color: #4f4028 !important;',
            '}',

            /* 加掛版條列背包：深炭岩凹槽列（嚴格保留不可穿紅底左紅條與套裝/遺物光效） */
            'html.l1-theme body.afk-invlist .classic-inventory-viewport > .list-item {',
            '  background: rgba(24,23,24,0.92) !important;',
            '  border: 1px solid #544e46 !important;',
            '  border-radius: 1px !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,248,232,0.05) !important;',
            '}',
            'html.l1-theme body.afk-invlist .classic-inventory-viewport > .list-item:hover {',
            '  border-color: var(--l1-silver-hi) !important; background: rgba(42,40,39,0.96) !important;',
            '}',
            'html.l1-theme body.afk-invlist .classic-inventory-viewport > .list-item.bg-red-950\\/40,',
            'html.l1-theme body.afk-invlist .classic-inventory-viewport > .list-item:has(.classic-item-flags .text-red-500) {',
            '  background: rgba(68,14,14,0.68) !important; border-color: #9e2f2b !important; border-left: 4px solid #b83a32 !important;',
            '}',
            'html.l1-theme #afk-isearch {',
            '  background: #1a191a !important; border-bottom: 1px solid #59534b !important;',
            '}',

            /* 若玩家手動開啟能力條列式（afk-statlist），一併切換為深暖炭岩灰象牙古銀卡片 */
            'html.l1-theme #tab-stats.afk-sl { background: var(--l1-bg-abyss) !important; }',
            'html.l1-theme #tab-stats.afk-sl .ability-primary-control,',
            'html.l1-theme #tab-stats.afk-sl .ability-detail-column,',
            'html.l1-theme #tab-stats.afk-sl .ability-buffs,',
            'html.l1-theme #tab-stats.afk-sl .ability-respec-overlay:not(.hidden) {',
            '  background: linear-gradient(180deg, #282728 0%, #191819 100%) !important;',
            '  border: 1px solid var(--l1-silver-mid) !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #tab-stats.afk-sl .ability-primary-control button { border-radius: 1px !important; }',

            /* 全部 74 支加掛版彈窗／卡片／手機底欄統一象牙古銀 9-slice 雕花外框 */
            'html.l1-theme #m-dex-card-wrap, html.l1-theme #m-dex-itempop-card, html.l1-theme #m-wiki-wrap,',
            'html.l1-theme #m-stg-card, html.l1-theme #m-fsv-modal > div, html.l1-theme #m-hist-card,',
            'html.l1-theme #m-junk-modal .m-junk-box, html.l1-theme #rb-modal .rb-box,',
            'html.l1-theme #m-train-modal > div, html.l1-theme #m-train-hud,',
            'html.l1-theme #afk-toggles-overlay > div, html.l1-theme #afk-ps-overlay > div,',
            'html.l1-theme #afk-alert-card, html.l1-theme #afk-confirm-card,',
            'html.l1-theme #dograce-win, html.l1-theme #m-log-sheet, html.l1-theme #m-logout-card,',
            'html.l1-theme #m-mobname-modal > div, html.l1-theme #m-bav-modal > div {',
            '  background: ' + modalBg + ' !important;',
            '  ' + FRAME_9SLICE_MODAL,
            '  color: var(--l1-ink) !important;',
            '  box-shadow: 0 18px 48px rgba(0,0,0,0.94) !important;',
            '}',
            'html.l1-theme #m-dex-head, html.l1-theme #m-wiki-cls, html.l1-theme #m-stg-head, html.l1-theme #m-hist-head,',
            'html.l1-theme .m-junk-head, html.l1-theme .rb-head, html.l1-theme #m-log-hd, html.l1-theme #dograce-head {',
            '  background: linear-gradient(180deg, #323032 0%, #1f1e20 100%) !important;',
            '  border-bottom: 1px solid #756e64 !important;',
            '}',
            'html.l1-theme .m-dex-card, html.l1-theme .m-hist-card, html.l1-theme .m-junk-row {',
            '  background: #1b1a1b !important; border: 1px solid #59534b !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme .m-wiki-tab, html.l1-theme .m-wiki-clsbtn, html.l1-theme .m-train-tab,',
            'html.l1-theme .m-junk-btn, html.l1-theme #afk-confirm-cancel, html.l1-theme #afk-alert-ok {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid #756e64 !important;',
            '  border-radius: 1px !important; color: var(--l1-ink) !important;',
            '}',
            'html.l1-theme .m-wiki-tab.active, html.l1-theme .m-wiki-clsbtn.active, html.l1-theme .m-train-tab.active {',
            '  background: var(--l1-active-btn) !important; border-color: var(--l1-gold-bright) !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #m-nav {',
            '  background: linear-gradient(180deg, #282728 0%, #141314 100%) !important;',
            '  border-top: 2px solid var(--l1-silver-mid) !important;',
            '}',
            'html.l1-theme #m-nav .m-nav-btn { color: var(--l1-ink-muted) !important; border-radius: 1px !important; }',
            'html.l1-theme #m-nav .m-nav-btn.on, html.l1-theme #m-nav .m-nav-btn.active {',
            '  color: var(--l1-gold-bright) !important; background: rgba(138,130,117,0.22) !important;',
            '  border-top: 2px solid var(--l1-gold-bright) !important;',
            '}',

            /* 私人工作台、總控台、保險箱、能力懸停卡與魔改沙盒警示條 */
            'html.l1-theme #mod-private-bar button {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-silver-hi) !important;',
            '  border-radius: 1px !important; color: var(--l1-gold-bright) !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,248,232,0.16), 0 3px 10px rgba(0,0,0,0.88) !important;',
            '}',
            'html.l1-theme #mod-private-bar #mod-btn-open-rpg { background: var(--l1-active-btn) !important; }',
            'html.l1-theme #mod-workbench-modal > div, html.l1-theme #mod-console-modal > div, html.l1-theme #mod-vault-modal > div, html.l1-theme #mod-assist-popover {',
            '  background: ' + modalBg + ' !important;',
            '  ' + FRAME_9SLICE_MODAL,
            '  color: var(--l1-ink) !important;',
            '  box-shadow: 0 22px 54px rgba(0,0,0,0.95) !important;',
            '}',
            'html.l1-theme #mod-workbench-modal > div > div:first-child, html.l1-theme #mod-console-modal > div > div:first-child, html.l1-theme #mod-vault-modal > div > div:first-child, html.l1-theme #mod-assist-popover .mod-assist-hd, html.l1-theme #mod-assist-popover .mod-assist-foot {',
            '  background: linear-gradient(180deg, #323032 0%, #1f1e20 100%) !important;',
            '  border-color: var(--l1-silver-mid) !important;',
            '}',
            'html.l1-theme #mod-workbench-modal [style*="#0f172a"], html.l1-theme #mod-workbench-modal [style*="#0b1220"],',
            'html.l1-theme #mod-workbench-modal [style*="#111827"], html.l1-theme #mod-workbench-modal [style*="#1e293b"],',
            'html.l1-theme .mod-wb-host [style*="#0f172a"], html.l1-theme .mod-wb-host [style*="#0b1220"],',
            'html.l1-theme .mod-wb-host [style*="#111827"], html.l1-theme .mod-wb-host [style*="#1e293b"],',
            'html.l1-theme #mod-inline-pane [style*="#0f172a"], html.l1-theme #mod-inline-pane [style*="#0b1220"],',
            'html.l1-theme #mod-inline-pane [style*="#111827"], html.l1-theme #mod-inline-pane [style*="#1e293b"],',
            'html.l1-theme #mod-squad-cmd-host [style*="#0f172a"], html.l1-theme #mod-squad-cmd-host [style*="#0b1220"],',
            'html.l1-theme #mod-squad-cmd-host [style*="#111827"], html.l1-theme #mod-squad-cmd-host [style*="#1e293b"],',
            'html.l1-theme #mod-assist-popover [style*="#0b1220"], html.l1-theme #mod-assist-popover .mod-assist-status, html.l1-theme #mod-assist-popover .mod-assist-item, html.l1-theme #mod-assist-popover .mod-assist-empty,',
            'html.l1-theme #mod-console-modal [style*="#0b1220"], html.l1-theme #mod-console-modal [style*="#0f172a"], html.l1-theme #mod-console-modal [style*="#1e293b"],',
            'html.l1-theme #mod-vault-modal [style*="#0b1220"], html.l1-theme #mod-vault-modal [style*="#0f172a"], html.l1-theme #mod-vault-modal [style*="#1e293b"] {',
            '  background: #171514 !important; border-color: #635746 !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #mod-workbench-modal [style*="border-color:#334155"], html.l1-theme #mod-workbench-modal [style*="1px solid #334155"],',
            'html.l1-theme #mod-workbench-modal [style*="1px solid #475569"], html.l1-theme .mod-wb-host [style*="1px solid #334155"],',
            'html.l1-theme .mod-wb-host [style*="1px solid #475569"], html.l1-theme #mod-inline-pane [style*="1px solid #334155"],',
            'html.l1-theme #mod-squad-cmd-host [style*="1px solid #334155"], html.l1-theme #mod-vault-modal [style*="1px solid #1e293b"],',
            'html.l1-theme #mod-console-modal [style*="1px solid #1e293b"] {',
            '  border-color: #635746 !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #mod-workbench-modal [style*="color:#38bdf8"], html.l1-theme .mod-wb-host [style*="color:#38bdf8"],',
            'html.l1-theme #mod-workbench-modal [style*="color:#7dd3fc"], html.l1-theme .mod-wb-host [style*="color:#7dd3fc"],',
            'html.l1-theme #mod-workbench-modal [style*="color:#93c5fd"], html.l1-theme .mod-wb-host [style*="color:#93c5fd"],',
            'html.l1-theme #mod-workbench-modal [style*="color:#60a5fa"], html.l1-theme .mod-wb-host [style*="color:#60a5fa"],',
            'html.l1-theme #mod-inline-pane [style*="color:#38bdf8"], html.l1-theme #mod-inline-pane [style*="color:#93c5fd"],',
            'html.l1-theme #mod-vault-modal [style*="color:#38bdf8"], html.l1-theme #mod-vault-modal [style*="color:#93c5fd"],',
            'html.l1-theme #mod-console-modal [style*="color:#93c5fd"] {',
            '  color: #f0d798 !important;',
            '}',
            'html.l1-theme #mod-workbench-modal input:not([type="checkbox"]):not([type="radio"]),',
            'html.l1-theme .mod-wb-host input:not([type="checkbox"]):not([type="radio"]),',
            'html.l1-theme #mod-inline-pane input:not([type="checkbox"]):not([type="radio"]),',
            'html.l1-theme #mod-squad-cmd-host input:not([type="checkbox"]):not([type="radio"]) {',
            '  background: #12100f !important; border: 1px solid #6e604b !important; border-radius: 1px !important; color: #f2e8d2 !important;',
            '}',
            'html.l1-theme #mod-workbench-modal button[style*="#0284c7"], html.l1-theme .mod-wb-host button[style*="#0284c7"],',
            'html.l1-theme #mod-workbench-modal button[style*="#0369a1"], html.l1-theme .mod-wb-host button[style*="#0369a1"],',
            'html.l1-theme #mod-workbench-modal button[style*="#1d4ed8"], html.l1-theme .mod-wb-host button[style*="#1d4ed8"],',
            'html.l1-theme #mod-workbench-modal button[style*="#1e3a8a"], html.l1-theme .mod-wb-host button[style*="#1e3a8a"],',
            'html.l1-theme #mod-workbench-modal button[style*="#1e40af"], html.l1-theme .mod-wb-host button[style*="#1e40af"],',
            'html.l1-theme #mod-workbench-modal button[style*="#0f766e"], html.l1-theme .mod-wb-host button[style*="#0f766e"],',
            'html.l1-theme #mod-workbench-modal [data-sim-trial], html.l1-theme .mod-wb-host [data-sim-trial],',
            'html.l1-theme #mod-workbench-modal [data-sim-open-pick], html.l1-theme .mod-wb-host [data-sim-open-pick],',
            'html.l1-theme #mod-workbench-modal #mod-enh-to-calc, html.l1-theme .mod-wb-host #mod-enh-to-calc,',
            'html.l1-theme #mod-vault-modal #mod-snap-now, html.l1-theme #mod-vault-modal #mod-snap-pin, html.l1-theme #mod-console-modal #mod-console-vault {',
            '  ' + BTN_9SLICE_ACTIVE,
            '  color: #fff3d1 !important; text-shadow: 1px 1px 0 #000 !important;',
            '}',
            'html.l1-theme #mod-workbench-modal div[style*="#1e3a8a"], html.l1-theme .mod-wb-host div[style*="#1e3a8a"],',
            'html.l1-theme #mod-inline-pane div[style*="#1e3a8a"] {',
            '  background: rgba(58,43,22,0.72) !important; border-color: #b8924e !important; border-radius: 1px !important; color: #f6e4b8 !important;',
            '}',
            'html.l1-theme #mod-workbench-modal button[style*="#334155"], html.l1-theme .mod-wb-host button[style*="#334155"],',
            'html.l1-theme #mod-vault-modal #mod-diag-refresh, html.l1-theme #mod-console-modal #mod-console-diag {',
            '  ' + BTN_9SLICE_NORM,
            '  color: #e8dec8 !important; text-shadow: 1px 1px 0 #000 !important;',
            '}',
            'html.l1-theme #mod-workbench-modal thead, html.l1-theme #mod-workbench-modal thead th,',
            'html.l1-theme .mod-wb-host thead, html.l1-theme .mod-wb-host thead th,',
            'html.l1-theme #mod-inline-pane thead, html.l1-theme #mod-inline-pane thead th {',
            '  background: #23201c !important; color: var(--l1-gold-bright) !important; border-bottom: 1px solid #7a6b54 !important;',
            '}',
            'html.l1-theme #mod-workbench-modal [data-wb-tab],',
            'html.l1-theme #mod-workbench-modal [data-ana-win], html.l1-theme #mod-workbench-modal [data-ana-mode],',
            'html.l1-theme #mod-workbench-modal [data-sim-sub], html.l1-theme #mod-workbench-modal [data-sim-tgt], html.l1-theme #mod-workbench-modal [data-sim-diff],',
            'html.l1-theme #mod-workbench-modal [data-safk-goal], html.l1-theme #mod-workbench-modal [data-enh-flt], html.l1-theme #mod-workbench-modal [data-enh-sk],',
            'html.l1-theme #mod-workbench-modal [data-sq-tpl],',
            'html.l1-theme #mod-workbench-modal #mod-ana-csv, html.l1-theme #mod-workbench-modal #mod-ana-export-json,',
            'html.l1-theme #mod-workbench-modal #mod-ana-import-json, html.l1-theme #mod-workbench-modal #mod-ana-reset,',
            'html.l1-theme .mod-wb-host [data-ana-win], html.l1-theme .mod-wb-host [data-ana-mode],',
            'html.l1-theme .mod-wb-host [data-sim-sub], html.l1-theme .mod-wb-host [data-sim-tgt], html.l1-theme .mod-wb-host [data-sim-diff],',
            'html.l1-theme .mod-wb-host [data-safk-goal], html.l1-theme .mod-wb-host [data-enh-flt], html.l1-theme .mod-wb-host [data-enh-sk],',
            'html.l1-theme .mod-wb-host [data-sq-tpl],',
            'html.l1-theme .mod-wb-host #mod-ana-csv, html.l1-theme .mod-wb-host #mod-ana-export-json,',
            'html.l1-theme .mod-wb-host #mod-ana-import-json, html.l1-theme .mod-wb-host #mod-ana-reset,',
            'html.l1-theme .mod-wb-host #mod-ivault-now, html.l1-theme .mod-wb-host #mod-ivault-pin, html.l1-theme .mod-wb-host #mod-ivault-diag,',
            'html.l1-theme .mod-wb-host #mod-ivault-modal-btn, html.l1-theme .mod-wb-host #mod-inline-hist-full,',
            'html.l1-theme .mod-wb-host [data-iv-act="del"], html.l1-theme .mod-wb-host #mod-plg-all-toggles,',
            'html.l1-theme .mod-wb-host #mod-plg-workbench, html.l1-theme .mod-wb-host #mod-plg-squad,',
            'html.l1-theme .mod-wb-host #mod-plg-console, html.l1-theme .mod-wb-host [data-plg-tool],',
            'html.l1-theme .mod-wb-host .mod-wb-expand-btn, html.l1-theme #mod-assist-popover .mod-assist-go, html.l1-theme #mod-assist-popover .mod-assist-foot button {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid #6e675d !important;',
            '  border-radius: 1px !important; color: var(--l1-ink) !important;',
            '}',
            'html.l1-theme .mod-wb-host #mod-ivault-now, html.l1-theme .mod-wb-host [data-iv-act="restore"] {',
            '  background: var(--l1-active-btn) !important; border: 1px solid var(--l1-silver-hi) !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #mod-workbench-modal [data-wb-tab][style*="#1d4ed8"],',
            'html.l1-theme #mod-workbench-modal [data-ana-win][style*="#0284c7"], html.l1-theme .mod-wb-host [data-ana-win][style*="#0284c7"],',
            'html.l1-theme #mod-workbench-modal [data-ana-mode][style*="#713f12"], html.l1-theme .mod-wb-host [data-ana-mode][style*="#713f12"],',
            'html.l1-theme #mod-workbench-modal [data-sim-sub][style*="#1e40af"], html.l1-theme .mod-wb-host [data-sim-sub][style*="#1e40af"],',
            'html.l1-theme #mod-workbench-modal [data-sim-tgt][style*="#713f12"], html.l1-theme .mod-wb-host [data-sim-tgt][style*="#713f12"],',
            'html.l1-theme #mod-workbench-modal [data-sim-diff][style*="#0369a1"], html.l1-theme .mod-wb-host [data-sim-diff][style*="#0369a1"],',
            'html.l1-theme #mod-workbench-modal [data-safk-goal][style*="#1e40af"], html.l1-theme .mod-wb-host [data-safk-goal][style*="#1e40af"],',
            'html.l1-theme #mod-workbench-modal [data-enh-flt][style*="#0369a1"], html.l1-theme .mod-wb-host [data-enh-flt][style*="#0369a1"],',
            'html.l1-theme #mod-workbench-modal [data-enh-sk][style*="#0c4a6e"], html.l1-theme .mod-wb-host [data-enh-sk][style*="#0c4a6e"],',
            'html.l1-theme #mod-workbench-modal [data-enh-sk][style*="#713f12"], html.l1-theme .mod-wb-host [data-enh-sk][style*="#713f12"],',
            'html.l1-theme #mod-workbench-modal [data-sq-tpl][style*="#1e3a8a"], html.l1-theme .mod-wb-host [data-sq-tpl][style*="#1e3a8a"] {',
            '  background: var(--l1-active-btn) !important; border-color: var(--l1-gold-bright) !important; color: #fff4d6 !important;',
            '}',
            'html.l1-theme #mod-workbench-modal button:not([data-wb-tab]):not(#mod-wb-close):not([disabled]),',
            'html.l1-theme .mod-wb-host button:not([disabled]) {',
            '  border-radius: 1px !important;',
            '}',

            /* Phase 2：原版脈絡整合元件（冒險地圖討伐鈕、登入討伐鈕、助手徽章、次導覽列、倉庫捷徑） */
            'html.l1-theme #mod-inline-rpg-btn, html.l1-theme #mod-login-rpg-btn {',
            '  ' + BTN_9SLICE_ACTIVE,
            '  background-image: none !important;',
            '  color: #fff4d6 !important; text-shadow: 1px 1px 0 #000 !important;',
            '  box-shadow: 0 2px 6px rgba(0,0,0,0.88), 0 0 8px rgba(212,164,74,0.2) !important;',
            '}',
            'html.l1-theme #mod-inline-rpg-btn:hover, html.l1-theme #mod-login-rpg-btn:hover {',
            '  filter: brightness(1.18); color: #fff6db !important;',
            '}',
            'html.l1-theme #mod-assist-badge, html.l1-theme #mod-assist-badge-m, html.l1-theme #mod-wh-sidebyside-btn {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-silver-mid) !important;',
            '  border-radius: 1px !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #mod-assist-badge[data-level="high"], html.l1-theme #mod-assist-badge-m[data-level="high"] {',
            '  background: var(--l1-crimson-btn) !important; border-color: #d4a66a !important; color: #fde8c8 !important;',
            '}',
            'html.l1-theme #mod-assist-badge[data-level="medium"], html.l1-theme #mod-assist-badge-m[data-level="medium"] {',
            '  border-color: var(--l1-gold-bright) !important; box-shadow: 0 0 6px rgba(242,229,198,0.35) !important;',
            '}',
            'html.l1-theme #mod-right-subbar {',
            '  background: linear-gradient(180deg, #272627 0%, #171617 100%) !important;',
            '  border: 1px solid var(--l1-silver-mid) !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #mod-right-subbar .mod-subtab-btn {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid #6b645a !important;',
            '  border-radius: 1px !important; color: var(--l1-ink-muted) !important;',
            '}',
            'html.l1-theme #mod-right-subbar .mod-subtab-btn:hover { border-color: var(--l1-silver-hi) !important; color: var(--l1-ink) !important; }',
            'html.l1-theme #mod-right-subbar .mod-subtab-btn.is-active {',
            '  background: var(--l1-active-btn) !important; border-color: var(--l1-gold-bright) !important; color: #fff4d6 !important;',
            '}',
            'html.l1-theme #m-afk-navrow button { border-radius: 1px !important; border-color: #6b645a !important; }',
            'html.l1-theme #mod-stat-tip {',
            '  background: rgba(8,8,8,0.95) !important; border: 1px solid #d6d0c4 !important;',
            '  border-radius: 0 !important; color: #f6f3ec !important;',
            '  box-shadow: 0 4px 14px rgba(0,0,0,0.92) !important;',
            '}',
            'html.l1-theme #mod-sandbox-banner {',
            '  background: linear-gradient(90deg, #2b1622 0%, #482132 50%, #2b1622 100%) !important;',
            '  border-bottom: 1px solid var(--l1-silver-hi) !important; color: var(--l1-gold-bright) !important;',
            '}',

            /* Phase 3：2D 斜角 RPG / BOSS 討伐殿堂 HUD（原廠《天堂：經典版》深暖炭岩灰 × 象牙古銀骨框 × 暖羊皮金磚系統列） */
            '/* Phase 3：2D 斜角 RPG HUD 與彈窗 */',
            'html.l1-theme #mod-rpg-overlay { background: #070605 !important; color: var(--l1-ink) !important; }',
            'html.l1-theme #mod-rpg-hud { font-family: "L1Pixel", "Microsoft JhengHei", serif !important; }',
            'html.l1-theme #rpg-classic-dock {',
            '  background: transparent !important;',
            '  border-top: 0 !important;',
            '  box-shadow: none !important;',
            '}',
            'html.l1-theme #rpg-loc-bar {',
            '  background: linear-gradient(90deg, rgba(8,8,8,0.82) 0%, rgba(8,8,8,0.45) 75%, transparent 100%) !important;',
            '  border: 0 !important;',
            '  box-shadow: none !important;',
            '}',
            'html.l1-theme #rpg-vitals-bar {',
            '  background: transparent !important;',
            '  border: 0 !important;',
            '  box-shadow: none !important;',
            '}',
            'html.l1-theme #rpg-buff-toggle {',
            '  background: linear-gradient(180deg, #3d3a36 0%, #1a1816 100%) !important;',
            '  border: 1px solid #b5ada0 !important;',
            '  border-bottom-color: #2b2824 !important; border-right-color: #2b2824 !important;',
            '  color: #efe6d4 !important;',
            '}',
            'html.l1-theme #rpg-buff-toggle:hover { border-color: #fff !important; }',
            'html.l1-theme #rpg-boot-loader {',
            '  background: radial-gradient(ellipse at center, rgba(24,18,13,0.95) 0%, rgba(8,7,6,0.98) 100%) !important;',
            '  color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #rpg-boot-loader [style*="#1e293b"] {',
            '  background: #0c0a08 !important; border: 1px solid var(--l1-bronze-mid) !important; border-radius: 2px !important;',
            '}',
            'html.l1-theme #rpg-boot-bar {',
            '  background: linear-gradient(90deg, #6d665c 0%, #bfb7a8 65%, #f2e5c6 100%) !important;',
            '}',
            'html.l1-theme #rpg-boot-pct { color: var(--l1-ink-muted) !important; }',

            'html.l1-theme #rpg-status-card {',
            '  background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #1c1b1d !important;',
            '  ' + FRAME_9SLICE_THIN,
            '  color: #ece7dc !important;',
            '  backdrop-filter: none !important; -webkit-backdrop-filter: none !important;',
            '  box-shadow: inset 0 0 0 1px #080706, 0 -4px 16px rgba(0,0,0,0.92) !important;',
            '}',
            'html.l1-theme #rpg-badge-mode {',
            '  background: transparent !important; border: 0 !important; color: #cbc2b3 !important;',
            '}',
            'html.l1-theme #rpg-map-title { color: #efeae0 !important; text-shadow: 0 1px 2px #000, 0 0 4px #000 !important; }',
            'html.l1-theme #rpg-hud-role, html.l1-theme #rpg-hud-stats { color: #e8f1ff !important; }',
            'html.l1-theme #rpg-hud-target { color: #e0dcd3 !important; background: transparent !important; border: 0 !important; }',
            'html.l1-theme #rpg-btn-sandbox-lv {',
            '  background: linear-gradient(180deg, #3c3935 0%, #1f1d1b 100%) !important; border: 1px solid #aba294 !important;',
            '  border-radius: 1px !important; color: #f5ebd4 !important;',
            '}',
            'html.l1-theme #rpg-btn-sandbox-lv:hover { filter: brightness(1.18); border-color: #fff !important; }',
            'html.l1-theme #rpg-bar-hp {',
            '  background: url("rpg/ui/l1_hp_bar_hd.png?v=l1hd3") left center / auto 100% repeat-x !important;',
            '  image-rendering: auto;',
            '}',
            'html.l1-theme #rpg-bar-mp {',
            '  background: url("rpg/ui/l1_mp_bar_hd.png?v=l1hd3") left center / auto 100% repeat-x !important;',
            '  image-rendering: auto;',
            '}',
            'html.l1-theme #rpg-bar-exp {',
            '  background: url("rpg/ui/l1_exp_bar_hd.png?v=l1hd3") left center / auto 100% repeat-x !important;',
            '  image-rendering: auto;',
            '}',

            /* 原圖左上「設定」視窗同款：原廠 562.img 斑駁暗石板＋編織古銅雕花 9-slice 浮窗 */
            'html.l1-theme #rpg-party-panel {',
            '  background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #222126 !important;',
            '  ' + FRAME_9SLICE_PANEL,
            '  color: #ece7dc !important;',
            '  backdrop-filter: none !important; -webkit-backdrop-filter: none !important;',
            '  box-shadow: 0 10px 26px rgba(0,0,0,0.94) !important;',
            '}',
            'html.l1-theme #rpg-btn-tactic, html.l1-theme #rpg-btn-party {',
            '  background: linear-gradient(180deg, #3c3a37 0%, #1d1c1a 100%) !important; border: 1px solid #aba294 !important;',
            '  border-radius: 0 !important; color: #f5ebd4 !important;',
            '}',
            'html.l1-theme #rpg-btn-tactic:hover, html.l1-theme #rpg-btn-party:hover {',
            '  filter: brightness(1.16); border-color: #fff !important;',
            '}',
            'html.l1-theme #rpg-party-list > div {',
            '  background: rgba(16,15,15,0.9) !important; border: 1px solid #59534b !important; border-radius: 0 !important;',
            '}',

            /* BOSS 威壓血條與詠唱預警：原廠斑駁暗石板＋編織古銅框配 468.img 暗紅金屬血管 */
            'html.l1-theme #rpg-boss-bar-wrap {',
            '  background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #201c1d !important;',
            '  ' + FRAME_9SLICE_THIN,
            '  color: #f5ebd4 !important;',
            '  backdrop-filter: none !important; -webkit-backdrop-filter: none !important;',
            '  box-shadow: inset 0 0 0 1px #120d0c, 0 10px 26px rgba(0,0,0,0.94) !important;',
            '}',
            'html.l1-theme #rpg-boss-name { color: #f5e5ba !important; text-shadow: 1px 1px 0 #000 !important; }',
            'html.l1-theme #rpg-boss-tag {',
            '  background: rgba(96,22,18,0.94) !important; border: 1px solid #b8845c !important;',
            '  border-radius: 0 !important; color: #fde8c8 !important;',
            '}',
            'html.l1-theme #rpg-boss-bar-wrap [style*="background:#1e293b"] {',
            '  background: #0a0909 !important; border: 1px solid #756b5e !important; border-radius: 0 !important;',
            '}',
            'html.l1-theme #rpg-boss-hp {',
            '  background: url("rpg/ui/l1_hp_bar_hd.png?v=l1hd3") left center / auto 100% repeat-x !important;',
            '  image-rendering: auto;',
            '}',
            'html.l1-theme #rpg-boss-cast-wrap {',
            '  border-radius: 0 !important; border: 1px solid #b88438 !important;',
            '  background: rgba(20,14,10,0.94) !important; padding: 3px 5px !important;',
            '}',

            /* 底部暖羊皮紙 10 格系統鈕列（原廠 392-405.img）與 562/670.img 雷達小地圖 */
            'html.l1-theme #rpg-top-tools button:not(.l1-ico-btn):not(#rpg-btn-exit) {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-bronze-mid) !important;',
            '  border-radius: 0 !important; color: var(--l1-ink) !important;',
            '  text-shadow: 0 1px 2px #000 !important;',
            '}',
            'html.l1-theme #rpg-top-tools button.l1-ico-btn {',
            '  background-color: #d8bc7d !important;',
            '  background-image: url("rpg/ui/l1_menu_icons_hd.png?v=l1hd2") !important;',
            '  background-repeat: no-repeat !important;',
            '  background-size: 500% 200% !important;',
            '  border: 0 !important;',
            '  border-radius: 0 !important;',
            '  image-rendering: auto;',
            '}',
            'html.l1-theme #rpg-top-tools button.l1-ico-btn:hover { filter: brightness(1.16) contrast(1.06); }',
            'html.l1-theme #rpg-top-tools button.l1-ico-btn.is-active {',
            '  box-shadow: inset 0 0 0 2px #ef4444, 0 0 6px rgba(248,113,113,0.6) !important;',
            '}',
            'html.l1-theme #rpg-top-tools #rpg-btn-exit.l1-ico-btn {',
            '  border: 0 !important;',
            '}',
            'html.l1-theme #rpg-minimap-box {',
            '  background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #222126 !important;',
            '  ' + FRAME_9SLICE_PANEL,
            '  backdrop-filter: none !important; -webkit-backdrop-filter: none !important;',
            '  box-shadow: 0 10px 26px rgba(0,0,0,0.94) !important;',
            '}',
            'html.l1-theme #rpg-minimap-box.is-parchment {',
            '  background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #26221c !important;',
            '}',
            'html.l1-theme #rpg-minimap-box [style*="#94a3b8"] { color: #b8b0a3 !important; }',
            'html.l1-theme #rpg-mm-coord { color: #f5ebd4 !important; }',
            'html.l1-theme #rpg-mm-toggle {',
            '  background: linear-gradient(180deg, #3c3a37 0%, #1d1c1a 100%) !important; border: 1px solid #aba294 !important;',
            '  border-radius: 0 !important; color: #efeae0 !important;',
            '}',
            'html.l1-theme #rpg-minimap-canvas {',
            '  border: 1px solid #756e64 !important; border-radius: 0 !important; background: #0d0c0d !important;',
            '}',
            'html.l1-theme #rpg-minimap-box.is-parchment #rpg-minimap-canvas {',
            '  border-color: #69502c !important; background: #c9b180 !important;',
            '}',

            /* 中央原廠斑駁冷灰聊天視窗 */
            'html.l1-theme #rpg-combat-log {',
            '  background: transparent !important;',
            '  border: 0 !important; border-radius: 0 !important; color: #f2efe8 !important;',
            '  box-shadow: none !important;',
            '}',
            'html.l1-theme #rpg-toast {',
            '  background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #1d1c20 !important;',
            '  ' + FRAME_9SLICE_THIN,
            '  color: #f5ebd4 !important; box-shadow: 0 8px 24px rgba(0,0,0,0.92) !important;',
            '}',
            'html.l1-theme #rpg-mobile-drawer-btn {',
            '  background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #222126 !important; border: 1px solid #c69a5c !important;',
            '  border-radius: 0 !important; color: #f5ebd4 !important;',
            '  box-shadow: 0 4px 12px rgba(0,0,0,0.88) !important;',
            '}',

            /* 底部 2x4（F5~F12）原廠 406.img 古銅編織快捷鍵盤（空槽透出原廠浮雕 F5~F12！） */
            'html.l1-theme #rpg-hotbar {',
            '  background: url("rpg/ui/l1_dock_right_grid_hd.png?v=l1hd2") center / 100% 100% no-repeat #0b0908 !important;',
            '  border: 0 !important;',
            '  border-radius: 0 !important;',
            '  box-shadow: none !important;',
            '  image-rendering: auto;',
            '}',
            'html.l1-theme #rpg-hotbar .rpg-slot-btn {',
            '  background: transparent !important;',
            '  border: 1px solid transparent !important;',
            '  border-radius: 0 !important; color: #ece7dc !important;',
            '  box-shadow: none !important;',
            '}',
            'html.l1-theme #rpg-hotbar .rpg-slot-btn:not(.is-empty) {',
            '  background: rgba(8,7,6,0.58) !important;',
            '}',
            'html.l1-theme #rpg-hotbar .rpg-slot-btn:hover {',
            '  border-color: #e6c47e !important;',
            '  background: rgba(230,196,126,0.14) !important;',
            '}',
            'html.l1-theme #rpg-hotbar .rpg-slot-btn .rpg-slot-fmark {',
            '  background: transparent !important; border: 0 !important; color: transparent !important;',
            '}',
            'html.l1-theme #rpg-hotbar .rpg-slot-btn .rpg-slot-key {',
            '  background: transparent !important; border: 0 !important;',
            '  border-radius: 0 !important; color: rgba(232,216,180,0.72) !important;',
            '}',
            'html.l1-theme #rpg-hotbar .rpg-slot-btn .rpg-slot-icon-box {',
            '  background: transparent !important; border: 0 !important; border-radius: 0 !important;',
            '}',
            'html.l1-theme #rpg-hotbar .rpg-slot-btn .rpg-slot-name { color: var(--l1-ink) !important; text-shadow: 0 1px 1px #000 !important; }',
            'html.l1-theme #rpg-hotbar .rpg-slot-btn .rpg-aura-cycle {',
            '  background: linear-gradient(180deg, #4b463e 0%, #221f1c 100%) !important; border: 1px solid #b5ada0 !important;',
            '  border-radius: 0 !important; color: #f5ebd4 !important;',
            '}',
            'html.l1-theme #rpg-hotbar .rpg-slot-btn .rpg-cd-mask {',
            '  background: rgba(8,8,8,0.78) !important; color: #f5ebd4 !important; border-radius: 0 !important;',
            '}',

            /* 陣亡橫幅、BOSS 討伐殿堂選王彈窗、MVP 結算戰報與原廠 3 項結束選單（562.img 斑駁石板＋編織古銅 9-slice 外框） */
            'html.l1-theme #rpg-death-banner {',
            '  background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #221e20 !important;',
            '  ' + FRAME_9SLICE_MODAL,
            '  color: #f5d3c8 !important;',
            '  box-shadow: 0 18px 46px rgba(0,0,0,0.95) !important;',
            '}',
            'html.l1-theme #rpg-btn-revive {',
            '  background: var(--l1-crimson-btn) !important; border: 1px solid #c2b9aa !important;',
            '  border-radius: 0 !important; color: #fde8c8 !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal, html.l1-theme #rpg-battle-report-modal, html.l1-theme #rpg-exit-modal { background: rgba(4,4,4,0.8) !important; }',
            'html.l1-theme #rpg-boss-hall-modal > div, html.l1-theme #rpg-battle-report-modal > div, html.l1-theme #rpg-exit-card {',
            '  background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #202026 !important;',
            '  ' + FRAME_9SLICE_MODAL,
            '  color: #ece7dc !important;',
            '  box-shadow: 0 22px 54px rgba(0,0,0,0.96) !important;',
            '}',
            'html.l1-theme #rpg-l1-tooltip {',
            '  background: rgba(8,8,8,0.95) !important; border: 1px solid #d6d0c4 !important; border-radius: 0 !important; color: #f6f3ec !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal > div > div:first-child, html.l1-theme #rpg-battle-report-modal > div > div:first-child {',
            '  background: linear-gradient(180deg, #323032 0%, #201f21 100%) !important;',
            '  border-bottom: 1px solid #756e64 !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal [style*="#0b1220"], html.l1-theme #rpg-boss-hall-modal [style*="#0f172a"], html.l1-theme #rpg-boss-hall-modal [style*="#111827"],',
            'html.l1-theme #rpg-battle-report-modal [style*="#0b1220"], html.l1-theme #rpg-battle-report-modal [style*="#0f172a"], html.l1-theme #rpg-battle-report-modal [style*="#111827"] {',
            '  background: url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #171617 !important; border-color: #6b5d47 !important; border-radius: 0 !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal [style*="border-top:1px solid #1e293b"] { border-top-color: #5b554d !important; }',
            'html.l1-theme #rpg-battle-report-modal div[style*="background:#1e293b"] {',
            '  background: #0d0c0d !important; border: 1px solid #59534b !important; border-radius: 0 !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal [data-sandbox-tier], html.l1-theme #rpg-boss-hall-modal [data-hall-diff],',
            'html.l1-theme #rpg-hall-free-roam, html.l1-theme #rpg-rep-hall, html.l1-theme #rpg-rep-home {',
            '  ' + BTN_9SLICE_NORM,
            '  color: #ece7dc !important; text-shadow: 1px 1px 0 #000 !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal [data-sandbox-tier].is-on,',
            'html.l1-theme #rpg-boss-hall-modal [data-hall-diff].is-on,',
            'html.l1-theme #rpg-rep-retry {',
            '  ' + BTN_9SLICE_ACTIVE,
            '  color: #fff2cf !important; text-shadow: 1px 1px 0 #000 !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal .rpg-hall-act-primary:not([disabled]) {',
            '  background: url("rpg/ui/l1_login_plaque_primary_hd.png?v=l1hd3") center / 100% 100% no-repeat transparent !important;',
            '  border: 0 !important; border-image: none !important; box-shadow: none !important;',
            '  filter: drop-shadow(0 4px 10px rgba(0,0,0,0.92));',
            '  color: #fff2cf !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal .rpg-hall-act-secondary:not([disabled]) {',
            '  background: url("rpg/ui/l1_login_plaque_secondary_hd.png?v=l1hd3") center / 100% 100% no-repeat transparent !important;',
            '  border: 0 !important; border-image: none !important; box-shadow: none !important;',
            '  filter: drop-shadow(0 4px 10px rgba(0,0,0,0.92));',
            '  color: #efe4cc !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal .rpg-hall-act-primary:not([disabled]):hover, html.l1-theme #rpg-boss-hall-modal .rpg-hall-act-secondary:not([disabled]):hover {',
            '  filter: brightness(1.14) drop-shadow(0 0 8px rgba(242,202,110,0.42)); color: #fff9e6 !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal .rpg-hall-act-primary[disabled] {',
            '  background: url("rpg/ui/l1_login_plaque_secondary_hd.png?v=l1hd3") center / 100% 100% no-repeat transparent !important;',
            '  border: 0 !important; border-image: none !important; filter: grayscale(0.75) brightness(0.68);',
            '  color: var(--l1-ink-dim) !important;',
            '}',
            'html.l1-theme #rpg-boss-hall-modal [data-sandbox-tier]:hover, html.l1-theme #rpg-boss-hall-modal [data-hall-diff]:hover,',
            'html.l1-theme #rpg-hall-free-roam:hover,',
            'html.l1-theme #rpg-rep-retry:hover, html.l1-theme #rpg-rep-hall:hover, html.l1-theme #rpg-rep-home:hover {',
            '  border-color: #f5ebd4 !important; filter: brightness(1.12);',
            '}',

            /* DEV-01 除錯控制台 */
            'html.l1-theme #mod-dev-console {',
            '  background: linear-gradient(180deg, rgba(34,33,35,0.96) 0%, rgba(19,18,20,0.98) 100%) !important;',
            '  border: 1px solid var(--l1-silver-mid) !important; border-radius: 1px !important; color: var(--l1-ink) !important;',
            '}',
            'html.l1-theme #mod-dev-console #dev-header strong { color: var(--l1-gold-bright) !important; }',
            'html.l1-theme #mod-dev-console #dev-body, html.l1-theme #mod-dev-console #dev-runtime-info { border-top-color: #59534b !important; }',
            'html.l1-theme #mod-dev-console #dev-collapse-btn, html.l1-theme #mod-dev-console .dev-act-btn {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid #756e64 !important;',
            '  border-radius: 1px !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #mod-dev-console #dev-telemetry {',
            '  background: #100f10 !important; border: 1px solid #59534b !important;',
            '  border-radius: 1px !important; color: var(--l1-ink) !important;',
            '}',

            /* 全站統一原廠「黑底細象牙銀斜角 Close／關閉耳翼」（RPG 彈窗直接採用 766.img 原廠 Close 耳翼原圖） */
            closeBtnSel + ' {',
            '  background: var(--l1-close-ear-bg) !important;',
            '  border: 1px solid #cfc7b8 !important;',
            '  border-bottom-color: #4c4740 !important;',
            '  border-right-color: #4c4740 !important;',
            '  border-radius: 1px !important;',
            '  color: #f4efe4 !important;',
            '  letter-spacing: 0.35px;',
            '  text-shadow: 0 1px 1px #000 !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,248,232,0.18), 0 2px 5px rgba(0,0,0,0.92) !important;',
            '}',
            closeBtnSel.split(', ').map(function (s) { return s + ':hover'; }).join(', ') + ' {',
            '  background: var(--l1-close-ear-hover) !important; border-color: #ffffff !important; color: #ffffff !important;',
            '}',
            'html.l1-theme #rpg-hall-close.rpg-l1-close-ear, html.l1-theme #rpg-report-close.rpg-l1-close-ear, html.l1-theme #rpg-exit-close.rpg-l1-close-ear {',
            '  background: url("rpg/ui/l1_close_ear_hd.png?v=l1hd2") center / contain no-repeat !important;',
            '  border: 0 !important; box-shadow: none !important; color: transparent !important; font-size: 0 !important; image-rendering: auto;',
            '}',
            'html.l1-theme #rpg-hall-close.rpg-l1-close-ear:hover, html.l1-theme #rpg-report-close.rpg-l1-close-ear:hover, html.l1-theme #rpg-exit-close.rpg-l1-close-ear:hover {',
            '  background: url("rpg/ui/l1_close_ear_hd.png?v=l1hd2") center / contain no-repeat !important; filter: brightness(1.24);',
            '}'
        ].join('\n');
    }

    var EMOJI_LEAD_RE = /^(?:[\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF][\uFE0F\u20E3\u200D]*|\uFE0F)+\s*/;
    var EMOJI_CLEAN_TEXT_SEL = [
        '#afk-toggles-entry',
        '#btn-vfx-toggle',
        '#btn-vfxnum-toggle',
        '#afk-plugin-panel .m-dex-entry-main',
        '#afk-plugin-panel .m-wiki-entry-main',
        '#afk-plugin-panel #afk-stg-gear',
        '#main-menu .m-dex-entry-main',
        '#main-menu .m-wiki-entry-main',
        '#main-menu #afk-stg-gear',
        '.classic-list-toolbar button',
        '[onclick*="toggleQuickJunk"]',
        '#tab-automation label span',
        '#combat-log-unlock',
        '#sys-log-unlock',
        '#world-log-unlock'
    ].join(', ');
    var EMOJI_CLEAN_INPUT_SEL = '#afk-isearch input, #m-isearch-input, input[placeholder*="搜尋"]';
    var emojiObserver = null;
    var isCleaningEmojis = false;

    function stripLeadingEmoji(str) {
        if (typeof str !== 'string') return '';
        return str.replace(EMOJI_LEAD_RE, '');
    }

    function findFirstTextNode(el) {
        if (!el || !el.childNodes) return null;
        for (var i = 0; i < el.childNodes.length; i++) {
            var n = el.childNodes[i];
            if (n && n.nodeType === 3 && /\S/.test(n.nodeValue || '')) return n;
        }
        return null;
    }

    function cleanUiEmojis(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.querySelectorAll !== 'function') return 0;
        var changed = 0;
        var els = d.querySelectorAll(EMOJI_CLEAN_TEXT_SEL);
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (!el) continue;
            var tn = findFirstTextNode(el);
            if (tn) {
                var raw = tn.nodeValue || '';
                var stripped = stripLeadingEmoji(raw);
                if (stripped !== raw) {
                    if (typeof el.setAttribute === 'function') el.setAttribute('data-l1-orig-text', raw);
                    else el._l1OrigText = raw;
                    tn.nodeValue = stripped;
                    changed++;
                }
            } else if (!el.children || el.children.length === 0) {
                var txt = el.textContent || '';
                var strippedTxt = stripLeadingEmoji(txt);
                if (strippedTxt !== txt) {
                    if (typeof el.setAttribute === 'function') el.setAttribute('data-l1-orig-text', txt);
                    else el._l1OrigText = txt;
                    el.textContent = strippedTxt;
                    changed++;
                }
            }
        }
        var inputs = d.querySelectorAll(EMOJI_CLEAN_INPUT_SEL);
        for (var j = 0; j < inputs.length; j++) {
            var inp = inputs[j];
            if (!inp || typeof inp.placeholder !== 'string') continue;
            var ph = inp.placeholder;
            var strippedPh = stripLeadingEmoji(ph);
            if (strippedPh !== ph) {
                if (typeof inp.setAttribute === 'function') inp.setAttribute('data-l1-orig-ph', ph);
                else inp._l1OrigPh = ph;
                inp.placeholder = strippedPh;
                changed++;
            }
        }
        return changed;
    }

    function restoreUiEmojis(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.querySelectorAll !== 'function') return 0;
        var restored = 0;
        var els = d.querySelectorAll('[data-l1-orig-text]');
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            var orig = el.getAttribute('data-l1-orig-text');
            if (orig != null) {
                var tn = findFirstTextNode(el);
                if (tn) tn.nodeValue = orig;
                else el.textContent = orig;
                el.removeAttribute('data-l1-orig-text');
                restored++;
            }
        }
        var inputs = d.querySelectorAll('[data-l1-orig-ph]');
        for (var j = 0; j < inputs.length; j++) {
            var inp = inputs[j];
            var origPh = inp.getAttribute('data-l1-orig-ph');
            if (origPh != null) {
                inp.placeholder = origPh;
                inp.removeAttribute('data-l1-orig-ph');
                restored++;
            }
        }
        return restored;
    }

    var TOWN_HD_BACKDROPS = {
        '說話之島村莊.jpg': 'rpg/arenas/town_talking_hd.jpg?v=l1town2',
        '奇岩城鎮.jpg': 'rpg/arenas/town_giran_hd.jpg?v=l1town2',
        '古魯丁村莊.jpg': 'rpg/arenas/town_gludin_hd.jpg?v=l1town2',
        '亞丁城鎮.jpg': 'rpg/arenas/town_aden_hd.jpg?v=l1town2',
        '銀騎士村莊.jpg': 'rpg/arenas/town_silver_knight_hd.jpg?v=l1town2',
        '妖精森林村莊.jpg': 'rpg/arenas/town_elf_hd.jpg?v=l1town2',
        '海音城鎮.jpg': 'rpg/arenas/town_heine_hd.jpg?v=l1town3',
        '歐瑞村莊.jpg': 'rpg/arenas/town_oren_hd.jpg?v=l1town2',
        '威頓村莊.jpg': 'rpg/arenas/town_witon_hd.jpg?v=l1town2',
        '象牙塔（1~3樓）.jpg': 'rpg/arenas/town_ivory_tower_hd.jpg?v=l1town2',
        '燃柳村莊.jpg': 'rpg/arenas/town_gludio_hd.jpg?v=l1town2',
        '海賊島村莊.jpg': 'rpg/arenas/town_pirate_village_hd.jpg?v=l1town2',
        '沉默洞穴.jpg': 'rpg/arenas/town_silent_hd.jpg?v=l1town2',
        'silentcave.png': 'rpg/arenas/town_silent_hd.jpg?v=l1town2',
        '希培利亞.jpg': 'rpg/arenas/town_hyperia_hd.jpg?v=l1town2',
        '貝希摩斯.jpg': 'rpg/arenas/town_behemoth_hd.jpg?v=l1town2',
        '肯特城.jpg': 'rpg/arenas/town_kent_castle_hd.jpg?v=l1town2',
        '風木城.jpg': 'rpg/arenas/town_windwood_castle_hd.jpg?v=l1town2',
        '海音城.jpg': 'rpg/arenas/town_heine_castle_hd.jpg?v=l1town2',
        '席琳神殿.jpg': 'rpg/arenas/town_sherine_hd.jpg?v=l1town2',
        '炎魔謁見所.jpg': 'rpg/arenas/town_flame_audience_hd.jpg?v=l1town2',
        '傲慢之塔1樓.jpg': 'rpg/arenas/town_pride_hd.jpg?v=l1town2',
        '時空裂痕入口.jpg': 'rpg/arenas/town_rift_hd.jpg?v=l1town2',
        '長老會議廳.jpg': 'rpg/arenas/town_elder_council_hd.jpg?v=l1town2'
    };

    // 精選 6 座最高頻經典野外練功區 HD-2D 大底圖對照表（可逆式替換，關閉主題即 100% 還原原版）
    var FIELD_HD_BACKDROPS = {
        '說話之島周邊.jpg': 'rpg/arenas/field_talking_outskirts_hd.jpg?v=l1field1',
        '古魯丁地監1樓.jpg': 'rpg/arenas/field_gludin_dungeon1_hd.jpg?v=l1field1',
        '奇岩地監1樓.jpg': 'rpg/arenas/field_giran_dungeon1_hd.jpg?v=l1field1',
        '龍之谷.jpg': 'rpg/arenas/field_dragon_valley_hd.jpg?v=l1field1',
        '火龍窟.jpg': 'rpg/arenas/field_fire_dragon_hd.jpg?v=l1field1',
        '傲慢之塔2~10樓.jpg': 'rpg/arenas/field_pride_lower_hd.jpg?v=l1field1'
    };

    var TOWN_FILE_TO_KEY = {
        '說話之島村莊.jpg': 'town_talking',
        '奇岩城鎮.jpg': 'town_giran',
        '古魯丁村莊.jpg': 'town_gludin',
        '亞丁城鎮.jpg': 'town_aden',
        '銀騎士村莊.jpg': 'town_silver_knight',
        '妖精森林村莊.jpg': 'town_elf',
        '海音城鎮.jpg': 'town_heine',
        '歐瑞村莊.jpg': 'town_oren',
        '威頓村莊.jpg': 'town_witon',
        '象牙塔（1~3樓）.jpg': 'town_ivory_tower',
        '燃柳村莊.jpg': 'town_gludio',
        '海賊島村莊.jpg': 'town_pirate_village',
        '沉默洞穴.jpg': 'town_silent',
        'silentcave.png': 'town_silent',
        '希培利亞.jpg': 'town_hyperia',
        '貝希摩斯.jpg': 'town_behemoth',
        '肯特城.jpg': 'town_kent_castle',
        '風木城.jpg': 'town_windwood_castle',
        '海音城.jpg': 'town_heine_castle',
        '席琳神殿.jpg': 'town_sherine',
        '炎魔謁見所.jpg': 'town_flame_audience',
        '傲慢之塔1樓.jpg': 'town_pride',
        '時空裂痕入口.jpg': 'town_rift',
        '長老會議廳.jpg': 'town_elder_council'
    };

    var TOWN_HD_URL_TO_KEY = {
        'town_talking_hd.jpg': 'town_talking',
        'town_giran_hd.jpg': 'town_giran',
        'town_gludin_hd.jpg': 'town_gludin',
        'town_aden_hd.jpg': 'town_aden',
        'town_silver_knight_hd.jpg': 'town_silver_knight',
        'town_elf_hd.jpg': 'town_elf',
        'town_heine_hd.jpg': 'town_heine',
        'town_oren_hd.jpg': 'town_oren',
        'town_witon_hd.jpg': 'town_witon',
        'town_ivory_tower_hd.jpg': 'town_ivory_tower',
        'town_gludio_hd.jpg': 'town_gludio',
        'town_pirate_village_hd.jpg': 'town_pirate_village',
        'town_silent_hd.jpg': 'town_silent',
        'town_hyperia_hd.jpg': 'town_hyperia',
        'town_behemoth_hd.jpg': 'town_behemoth',
        'town_kent_castle_hd.jpg': 'town_kent_castle',
        'town_windwood_castle_hd.jpg': 'town_windwood_castle',
        'town_heine_castle_hd.jpg': 'town_heine_castle',
        'town_sherine_hd.jpg': 'town_sherine',
        'town_flame_audience_hd.jpg': 'town_flame_audience',
        'town_pride_hd.jpg': 'town_pride',
        'town_rift_hd.jpg': 'town_rift',
        'town_elder_council_hd.jpg': 'town_elder_council'
    };

    // 全 23 座安全區（15 城鎮村莊＋3 大攻城城堡＋5 大高階地城／樞紐安全區）HD-2D 實景地標對位表（%座標＝腳點）
    var TOWN_HD_NPC_SPOTS = {
        town_talking: {
            '吉倫': [28, 44],
            '巴辛': [57.5, 55],
            '朵琳': [16, 68],
            '傭兵公會': [43.5, 55.5],
            '詹姆': [21.5, 85.5],
            '甘特': [35.5, 84.5],
            '潘朵拉': [56, 78],
            '尤麗婭': [72.5, 88.5],
            '拉比安尼': [90, 91.5],
            '萊恩': [54.5, 33],
            '法林': [70, 35.5],
            '拉達爾': [82.5, 44.5]
        },
        town_giran: {
            '倫提斯': [22.5, 43.5],
            '蘇瑞耳': [28, 79.5],
            '莫麗雅': [32, 62],
            '海克特': [58.5, 61.5],
            '賽巴斯': [43, 27],
            '哈巴特': [60, 38],
            '傭兵公會': [78, 51],
            '溫諾': [87, 63],
            '愛弗特': [46, 85],
            '邁爾': [63, 80],
            '范吉爾': [82, 90]
        },
        town_gludin: {
            '凱倫': [27, 42],
            '奧斯丁': [55, 44],
            '巴魯特': [51, 64],
            '傭兵公會': [72, 54],
            '露西': [28, 82.5]
        },
        town_aden: {
            '聖使阿卡塔': [43.5, 36.5],
            '拉溫': [28, 56],
            '諾斯': [40, 74],
            '傭兵公會': [51.5, 81],
            '烏普尼': [62, 57],
            '恬金': [82, 41],
            '包武': [65, 76]
        },
        town_silver_knight: {
            '格林': [25.5, 52],
            '芬': [25.5, 81],
            '茉莉': [43.5, 85],
            '雷德': [37, 43.5],
            '喬爾': [53.5, 40],
            '瑞奇': [70, 44],
            '高特': [81, 61],
            '傭兵公會': [61, 79]
        },
        town_elf: {
            '埃爾頻': [26, 46],
            '艾爾': [44, 38],
            '琳達': [58.5, 34],
            '艾利溫': [72, 37.5],
            '安特': [88, 52],
            '那翰': [20.5, 67],
            '羅賓孫': [24, 90.5],
            '芮克妮': [33.5, 73],
            '精靈': [44, 81],
            '精靈女皇': [39.5, 59],
            '潘': [63.5, 87.5],
            '迷幻森林之母': [65, 60],
            '娜魯帕': [77, 57],
            '傭兵公會': [75, 77],
            '布拉伯': [86, 89]
        },
        town_heine: {
            '琉米埃爾': [27.5, 46.5],
            '哈金': [44, 36.5],
            '傭兵公會': [68, 34.5],
            '多文': [86.5, 63],
            '依詩蒂': [79, 46],
            '比特': [26.5, 81.5],
            '依斯巴': [40, 77.5]
        },
        town_oren: {
            '伊貝爾賓': [31.5, 56],
            '希林': [51, 38],
            '畢伍德': [63, 55],
            '傭兵公會': [50.5, 62],
            '大衛': [64, 72],
            '特羅斯': [40.5, 84]
        },
        town_witon: {
            '客盧亞': [37, 42],
            '米米': [26, 61],
            '宙斯之熔岩高崙': [18.5, 81],
            '漢': [48, 36],
            '馬沙': [64.5, 36.5],
            '艾斯倫': [80.5, 51],
            '萊利的輔佐官': [90, 40],
            '傭兵公會': [65, 62],
            '多魯嘉貝爾': [38.5, 84],
            '魔法娃娃商人': [63, 86.5]
        },
        town_ivory_tower: {
            '帕羅': [26, 61],
            '塔拉斯': [38.5, 31],
            '塔斯': [43, 48],
            '迪嘉勒廷': [57, 32],
            '碧恩': [85, 29],
            '巴耶斯': [74.5, 55],
            '迪泰特': [57, 68],
            '神秘的魔法師': [87, 81],
            '傭兵公會': [47, 79]
        },
        town_gludio: {
            '歐斯': [40, 48],
            '傭兵公會': [64, 59]
        },
        town_pirate_village: {
            '波尼': [57.5, 43],
            '庫得': [39.5, 43],
            '希米哲': [71.5, 55],
            '傭兵公會': [48.5, 67]
        },
        town_silent: {
            '史克瓦提': [31.5, 51],
            '雷亞斯': [31.5, 29.5],
            '賽帝亞': [59, 36.5],
            '庫普': [70, 48],
            '可羅蘭斯': [78, 66],
            '康': [26.5, 66],
            '倫得': [45.5, 77],
            '布魯迪卡': [50, 54],
            '傭兵公會': [61, 71.5]
        },
        town_hyperia: {
            '倉庫保管員': [31.5, 36.5],
            '史菲爾': [52.5, 33],
            '巴特爾': [66.5, 49.5],
            '希蓮恩': [48, 53],
            '傭兵公會': [79.5, 88]
        },
        town_behemoth: {
            '倉庫保管員': [38.5, 43.5],
            '森帕爾': [66, 33],
            '皮爾': [31.5, 66.5],
            '普洛凱爾': [48.5, 54.5],
            '傭兵公會': [68, 59]
        },
        town_kent_castle: {
            '血盟': [54.2, 30.5],
            '巴歐': [43, 47.5],
            '尼奇': [66.5, 47.5],
            '伊賽馬利': [33.5, 66.5],
            '肯特守衛隊長': [83.5, 54],
            '潘朵拉': [16, 91.5],
            '奧貝勒': [47, 73],
            '傭兵公會': [75.5, 83.5]
        },
        town_windwood_castle: {
            '血盟': [48.5, 39],
            '寶金': [37.5, 43.5],
            '藍迪西': [61.5, 43.5],
            '風木傭兵隊長': [66.5, 58],
            '赫特': [27, 75],
            '傭兵公會': [55, 83]
        },
        town_heine_castle: {
            '血盟': [31.5, 27],
            '哈金': [57.5, 29.5],
            '海音神官隊長': [74.5, 59.5],
            '須凡': [57.5, 58.5],
            '帝倫': [14.5, 55.5],
            '傭兵公會': [76.5, 83]
        },
        town_sherine: {
            '席琳': [68.5, 44.5],
            '伊奧': [42.5, 65.5],
            '傭兵公會': [22, 42]
        },
        town_flame_audience: {
            '炎魔之影': [52.5, 59.5],
            '小惡魔': [22, 67],
            '炎魔鐵匠': [36.5, 45.5],
            '炎魔的輔佐官': [72.5, 45.5],
            '傭兵公會': [61, 75]
        },
        town_pride: {
            '雜貨商人': [28.5, 42],
            '巴姆特': [83.5, 56],
            '傲慢之塔': [50.5, 55.5],
            '傭兵公會': [23, 88.5]
        },
        town_rift: {
            '時空裂痕': [49, 53],
            '傭兵公會': [72, 60]
        },
        town_elder_council: {
            '真．冥皇丹特斯': [50, 35.5],
            '亞提利歐': [29.5, 52.5],
            '傭兵公會': [72, 47.5]
        }
    };

    var TOWN_HD_BUYER_SPOTS = {
        town_talking: [46, 68],
        town_giran: [73, 68],
        town_gludin: [24, 59],
        town_aden: [49, 57],
        town_silver_knight: [46, 64],
        town_elf: [54, 71],
        town_heine: [40, 60],
        town_oren: [52, 79],
        town_witon: [44, 65],
        town_ivory_tower: [69, 78],
        town_gludio: [49, 66],
        town_pirate_village: [60, 71],
        town_silent: [42, 39],
        town_hyperia: [34, 67],
        town_behemoth: [59, 68],
        town_kent_castle: [55, 57],
        town_windwood_castle: [38, 64],
        town_heine_castle: [47, 43],
        town_sherine: [54, 71],
        town_flame_audience: [40, 76],
        town_pride: [62, 75],
        town_rift: [31, 55],
        town_elder_council: [51, 74]
    };

    // 第 2 位收購玩家（龍鑽／金幣雙收購同時在場）專屬獨立安全平地點，徹底避免與首位及鄰近 NPC 互擋
    var TOWN_HD_BUYER_SPOTS_ALT = {
        town_talking: [31, 63],
        town_giran: [37, 47],
        town_gludin: [61, 74],
        town_aden: [79, 58],
        town_silver_knight: [64, 55],
        town_elf: [53, 51],
        town_heine: [55, 49],
        town_oren: [40, 45],
        town_witon: [58, 49],
        town_ivory_tower: [37, 68],
        town_gludio: [29, 57],
        town_pirate_village: [55, 56],
        town_silent: [38, 64],
        town_hyperia: [62, 66],
        town_behemoth: [43, 76],
        town_kent_castle: [39, 85],
        town_windwood_castle: [51, 62],
        town_heine_castle: [67, 74],
        town_sherine: [31, 76],
        town_flame_audience: [74, 62],
        town_pride: [38, 69],
        town_rift: [52, 74],
        town_elder_council: [67, 70]
    };

    // 離線實測 classanim 站立精靈透明留白比例 [topPadRatio, botPadRatio, visW, visH]，免執行期逐像素掃描
    var BUYER_SPRITE_METRICS = {
        '公主': [0.394, 0.251, 18, 55],
        '女妖精': [0.383, 0.261, 19, 53],
        '女幻術士': [0.23, 0.264, 28, 54],
        '女戰士': [0.291, 0.348, 39, 60],
        '女法師': [0.353, 0.304, 17, 59],
        '女騎士': [0.314, 0.281, 27, 55],
        '女黑暗妖精': [0.267, 0.272, 23, 60],
        '女龍騎士': [0.363, 0.281, 23, 53],
        '王子': [0.421, 0.233, 20, 57],
        '男妖精': [0.205, 0.361, 26, 58],
        '男幻術士': [0.223, 0.321, 23, 61],
        '男戰士': [0.358, 0.241, 34, 66],
        '男法師': [0.35, 0.29, 22, 60],
        '男騎士': [0.313, 0.275, 29, 60],
        '男黑暗妖精': [0.285, 0.253, 28, 58],
        '男龍騎士': [0.435, 0.218, 29, 61],
        '真夏納公主': [0.397, 0.241, 45, 56],
        '真夏納女妖精': [0.296, 0.351, 43, 55],
        '真夏納女幻術士': [0.308, 0.327, 67, 81],
        '真夏納女戰士': [0.267, 0.358, 69, 65],
        '真夏納女法師': [0.323, 0.35, 55, 79],
        '真夏納女騎士': [0.205, 0.309, 69, 66],
        '真夏納女黑暗妖精': [0.205, 0.343, 58, 80],
        '真夏納女龍騎士': [0.394, 0.274, 44, 64],
        '真夏納王子': [0.346, 0.304, 52, 64],
        '真夏納男妖精': [0.246, 0.342, 51, 68],
        '真夏納男幻術士': [0.288, 0.325, 56, 82],
        '真夏納男戰士': [0.264, 0.271, 73, 96],
        '真夏納男法師': [0.172, 0.306, 46, 99],
        '真夏納男騎士': [0.258, 0.322, 34, 62],
        '真夏納男黑暗妖精': [0.316, 0.31, 52, 73],
        '真夏納男龍騎士': [0.342, 0.374, 52, 65]
    };

    function resolveBuyerSpriteMetric(src) {
        var s = String(src || '');
        try { s = decodeURIComponent(s); } catch (e) {}
        var m = s.match(/classanim\/([^\/?#]+)/i);
        if (m && m[1]) {
            var base = m[1].replace(/(?:d[3-7]|[2F])$/, '');
            if (BUYER_SPRITE_METRICS[base]) return BUYER_SPRITE_METRICS[base];
        }
        return [0.31, 0.28, 30, 58];
    }

    // 收購玩家精靈貼地、名牌降落真實頭頂並建立貼身點擊熱區（徹底消除 284x200 透明大牆吃點擊與名牌飛天壓鄰居）
    function fitWanderingBuyerLayout(el, doc) {
        if (!el || !hasCssClass(el, 'wandering-player') || typeof el.querySelector !== 'function') return false;
        var d = doc || (el.ownerDocument || (typeof document !== 'undefined' ? document : null));
        var bodyImg = el.querySelector('.tn-body');
        var shadowImg = el.querySelector('.tn-shadow');
        var lbl = el.querySelector('.tn-label');
        var crown = el.querySelector('.tn-castle-crown');
        var src = bodyImg ? (bodyImg.src || (typeof bodyImg.getAttribute === 'function' ? bodyImg.getAttribute('src') : '')) : '';
        var met = resolveBuyerSpriteMetric(src);
        var topR = met[0], botR = met[1], visW = met[2], visH = met[3];
        var visRatio = Math.max(0.28, Math.min(0.72, 1 - topR - botR));
        var shiftY = 'translateY(' + (botR * 100).toFixed(1) + '%)';
        var headBottom = (visRatio * 100).toFixed(1) + '%';
        var changed = false;

        if (bodyImg && bodyImg.style && bodyImg.style.transform !== shiftY) {
            if (typeof bodyImg.getAttribute === 'function' && bodyImg.getAttribute('data-l1-orig-tr') == null) {
                bodyImg.setAttribute('data-l1-orig-tr', String(bodyImg.style.transform || ''));
            }
            bodyImg.style.transform = shiftY;
            changed = true;
        }
        if (shadowImg && shadowImg.style && shadowImg.style.transform !== shiftY) {
            if (typeof shadowImg.getAttribute === 'function' && shadowImg.getAttribute('data-l1-orig-tr') == null) {
                shadowImg.setAttribute('data-l1-orig-tr', String(shadowImg.style.transform || ''));
            }
            shadowImg.style.transform = shiftY;
            changed = true;
        }
        if (lbl && lbl.style && lbl.style.bottom !== headBottom) {
            if (typeof lbl.getAttribute === 'function' && lbl.getAttribute('data-l1-orig-bottom') == null) {
                lbl.setAttribute('data-l1-orig-bottom', String(lbl.style.bottom || ''));
            }
            lbl.style.bottom = headBottom;
            changed = true;
        }
        if (crown && crown.style && crown.style.bottom !== headBottom) {
            if (typeof crown.getAttribute === 'function' && crown.getAttribute('data-l1-orig-bottom') == null) {
                crown.setAttribute('data-l1-orig-bottom', String(crown.style.bottom || ''));
            }
            crown.style.bottom = headBottom;
            changed = true;
        }
        var hit = el.querySelector('.l1-buyer-hit');
        if (!hit && d && typeof d.createElement === 'function' && typeof el.appendChild === 'function') {
            hit = d.createElement('span');
            hit.className = 'l1-buyer-hit';
            if (typeof hit.setAttribute === 'function') hit.setAttribute('aria-hidden', 'true');
            el.appendChild(hit);
            changed = true;
        }
        if (hit && hit.style) {
            var hitW = Math.max(34, Math.min(52, Math.round(visW + 10))) + 'px';
            var hitH = Math.max(48, Math.min(64, Math.round(visH))) + 'px';
            if (hit.style.width !== hitW) { hit.style.width = hitW; changed = true; }
            if (hit.style.height !== hitH) { hit.style.height = hitH; changed = true; }
            if (hit.style.minHeight) { hit.style.minHeight = ''; changed = true; }
        }
        return changed;
    }

    function restoreWanderingBuyerLayout(el) {
        if (!el || typeof el.querySelector !== 'function') return 0;
        var restored = 0;
        var imgs = [el.querySelector('.tn-body'), el.querySelector('.tn-shadow')];
        for (var i = 0; i < imgs.length; i++) {
            var img = imgs[i];
            if (!img || !img.style) continue;
            var origTr = (typeof img.getAttribute === 'function') ? img.getAttribute('data-l1-orig-tr') : null;
            if (origTr != null) {
                img.style.transform = origTr;
                img.removeAttribute('data-l1-orig-tr');
                restored++;
            }
        }
        var tops = [el.querySelector('.tn-label'), el.querySelector('.tn-castle-crown')];
        for (var j = 0; j < tops.length; j++) {
            var tp = tops[j];
            if (!tp || !tp.style) continue;
            var origB = (typeof tp.getAttribute === 'function') ? tp.getAttribute('data-l1-orig-bottom') : null;
            if (origB != null) {
                tp.style.bottom = origB;
                tp.removeAttribute('data-l1-orig-bottom');
                restored++;
            }
        }
        var hit = el.querySelector('.l1-buyer-hit');
        if (hit && hit.parentNode && typeof hit.parentNode.removeChild === 'function') {
            hit.parentNode.removeChild(hit);
            restored++;
        }
        return restored;
    }

    function fitAllWanderingBuyers(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return 0;
        var map = d.getElementById('town-npc-map');
        if (!map || typeof map.querySelectorAll !== 'function') return 0;
        var list = map.querySelectorAll('.town-npc.wandering-player');
        var cnt = 0;
        for (var i = 0; i < list.length; i++) {
            if (fitWanderingBuyerLayout(list[i], d)) cnt++;
        }
        return cnt;
    }

    function classifyNpcRole(title, name) {
        var t = String(title || '').trim();
        var n = String(name || '').trim();
        if (!t && !n) return 'ally';
        if (/黑市/.test(t) || n === '潘朵拉') return 'blackmarket';
        if (/倉庫/.test(t)) return 'warehouse';
        if (/寵物保管/.test(t)) return 'pet';
        if (/魔法|精靈|屬性|經驗買回|裝備贖回|賦予|封印|魔杖|祈禱/.test(t)) return 'magic';
        if (/製作|加工|合成/.test(t)) return 'craft';
        if (/試煉|任務|引路|副本|精通/.test(t)) return 'quest';
        if (/商人|兌換|交換|追蹤/.test(t)) return 'shop';
        if (/協力|血盟|護衛|鬥技場|港口|入口/.test(t) || n === '傭兵公會') return 'ally';
        return 'ally';
    }

    function readNpcTitle(el) {
        if (!el || typeof el.querySelector !== 'function') return '';
        var titleEl = el.querySelector('.tn-title');
        return titleEl ? String(titleEl.textContent || '').trim() : '';
    }

    function decorateTownNpcRoles(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return 0;
        var map = d.getElementById('town-npc-map');
        if (!map || typeof map.querySelectorAll !== 'function') return 0;
        var nodes = map.querySelectorAll('.town-npc');
        if (!nodes || !nodes.length) return 0;
        var tagged = 0;
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (!el || hasCssClass(el, 'wandering-player')) continue;
            var role = classifyNpcRole(readNpcTitle(el), readNpcName(el));
            var cur = (typeof el.getAttribute === 'function') ? el.getAttribute('data-l1-role') : el._l1Role;
            if (cur === role) continue;
            if (typeof el.setAttribute === 'function') el.setAttribute('data-l1-role', role);
            else el._l1Role = role;
            tagged++;
        }
        return tagged;
    }

    function clearTownNpcRoles(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return 0;
        var map = d.getElementById('town-npc-map');
        if (!map || typeof map.querySelectorAll !== 'function') return 0;
        var nodes = map.querySelectorAll('.town-npc');
        var cleared = 0;
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (!el) continue;
            var cur = (typeof el.getAttribute === 'function') ? el.getAttribute('data-l1-role') : el._l1Role;
            if (cur != null) {
                if (typeof el.removeAttribute === 'function') el.removeAttribute('data-l1-role');
                else delete el._l1Role;
                cleared++;
            }
        }
        return cleared;
    }

    function hasCssClass(el, cls) {
        if (!el) return false;
        if (el.classList && typeof el.classList.contains === 'function') return el.classList.contains(cls);
        var cn = ' ' + String(el.className || '') + ' ';
        return cn.indexOf(' ' + cls + ' ') >= 0;
    }

    function readNpcName(el) {
        if (!el || typeof el.querySelector !== 'function') return '';
        var nameEl = el.querySelector('.tn-name');
        return nameEl ? String(nameEl.textContent || '').trim() : '';
    }

    var origResolveTownLabels = null;

    function resetLabelAdjustments(map) {
        if (!map || typeof map.querySelectorAll !== 'function') return 0;
        var labels = map.querySelectorAll('.town-npc .tn-label');
        var cnt = 0;
        for (var i = 0; i < labels.length; i++) {
            var lbl = labels[i];
            if (!lbl || !lbl.style) continue;
            if (typeof lbl.getAttribute === 'function' && lbl.getAttribute('data-l1-label-adj') != null) {
                lbl.removeAttribute('data-l1-label-adj');
                cnt++;
            }
            if (lbl.style.marginBottom) lbl.style.marginBottom = '';
            if (lbl.style.transform) lbl.style.transform = '';
        }
        return cnt;
    }

    // 2D 限定防飛離名牌整隊器：優先左右微移、上抬封頂 26px（邏輯像素），杜絕下游名牌飛天蓋住上排 NPC
    function rebalanceTownLabels(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !d.documentElement || !hasCssClass(d.documentElement, ROOT_CLASS)) return 0;
        if (typeof d.getElementById !== 'function') return 0;
        var map = d.getElementById('town-npc-map');
        if (!map || hasCssClass(map, 'hidden') || !hasCssClass(map, 'show-labels')) return 0;
        if (typeof map.getBoundingClientRect !== 'function' || typeof map.querySelectorAll !== 'function') return 0;

        var prevGuard = isCleaningEmojis;
        isCleaningEmojis = true;
        try {
            resetLabelAdjustments(map);
            var mapRect = map.getBoundingClientRect();
            if (!mapRect || mapRect.width <= 0) return 0;
            var scale = (mapRect.width / (map.offsetWidth || 800)) || 1;
            var labels = map.querySelectorAll('.town-npc .tn-label');
            if (!labels || !labels.length) return 0;

            var entries = [];
            for (var i = 0; i < labels.length; i++) {
                var lbl = labels[i];
                if (!lbl || typeof lbl.getBoundingClientRect !== 'function') continue;
                var r = lbl.getBoundingClientRect();
                if (!r || r.width <= 0 || r.height <= 0) continue;
                var baseMargin = (lbl.parentElement && hasCssClass(lbl.parentElement, 'has-castle-crown')) ? 14 : 3;
                entries.push({
                    lbl: lbl,
                    left: r.left,
                    right: r.right,
                    top: r.top,
                    bottom: r.bottom,
                    w: r.width,
                    h: r.height,
                    baseMargin: baseMargin
                });
            }
            if (!entries.length) return 0;

            entries.sort(function (a, b) {
                if (Math.abs(a.top - b.top) > 1) return a.top - b.top;
                return a.left - b.left;
            });

            var CANDIDATES = [
                [0, 0], [-18, 0], [18, 0], [0, 18],
                [-30, 0], [30, 0], [-18, 18], [18, 18],
                [-44, 0], [44, 0], [-30, 18], [30, 18],
                [0, 24], [-44, 18], [44, 18], [-18, 24], [18, 24],
                [-58, 0], [58, 0], [-58, 18], [58, 18], [-70, 0], [70, 0]
            ];
            var effScale = Math.max(0.92, Math.min(1.15, scale));
            var placed = [];
            var adjusted = 0;

            for (var j = 0; j < entries.length; j++) {
                var e = entries[j];
                var bestDx = 0;
                var bestLift = 0;
                var bestScore = Infinity;
                var bestBox = null;

                for (var ci = 0; ci < CANDIDATES.length; ci++) {
                    var dxCss = CANDIDATES[ci][0];
                    var liftCss = CANDIDATES[ci][1];
                    var dx = dxCss * effScale;
                    var dy = -liftCss * effScale;

                    var cLeft = e.left + dx;
                    var cRight = e.right + dx;
                    var cTop = e.top + dy;
                    var cBottom = e.bottom + dy;

                    // 盡量不超出地圖左右與上邊界
                    if (cLeft < mapRect.left + 2) {
                        var pushR = (mapRect.left + 2) - cLeft;
                        dx += pushR;
                        dxCss = dx / effScale;
                        cLeft += pushR;
                        cRight += pushR;
                    } else if (cRight > mapRect.right - 2) {
                        var pushL = cRight - (mapRect.right - 2);
                        dx -= pushL;
                        dxCss = dx / effScale;
                        cLeft -= pushL;
                        cRight -= pushL;
                    }
                    if (cTop < mapRect.top + 2) {
                        var pushD = (mapRect.top + 2) - cTop;
                        cTop += pushD;
                        cBottom += pushD;
                        liftCss = Math.max(-16, (e.top - cTop) / effScale);
                    }

                    var overlap = 0;
                    for (var pi = 0; pi < placed.length; pi++) {
                        var p = placed[pi];
                        var ox = Math.min(cRight + 1, p.right) - Math.max(cLeft - 1, p.left);
                        var oy = Math.min(cBottom + 1, p.bottom) - Math.max(cTop - 1, p.top);
                        if (ox > 0 && oy > 0) overlap += ox * oy;
                    }

                    var distCost = Math.abs(dxCss) * 0.25 + liftCss * 0.45;
                    var score = overlap * 100 + distCost;
                    if (score < bestScore) {
                        bestScore = score;
                        bestDx = dxCss;
                        bestLift = liftCss;
                        bestBox = { left: cLeft, right: cRight, top: cTop, bottom: cBottom };
                        if (overlap === 0 && ci === 0) break;
                        if (overlap === 0 && bestScore < 6) break;
                    }
                }

                placed.push(bestBox || { left: e.left, right: e.right, top: e.top, bottom: e.bottom });
                var didMove = false;
                if (Math.abs(bestDx) > 0.5) {
                    e.lbl.style.transform = 'translateX(calc(-50% + ' + bestDx.toFixed(1) + 'px))';
                    didMove = true;
                }
                if (Math.abs(bestLift) > 0.5) {
                    e.lbl.style.marginBottom = (e.baseMargin + bestLift).toFixed(1) + 'px';
                    didMove = true;
                }
                if (didMove) {
                    if (typeof e.lbl.setAttribute === 'function') e.lbl.setAttribute('data-l1-label-adj', '1');
                    adjusted++;
                }
            }
            return adjusted;
        } finally {
            isCleaningEmojis = prevGuard;
        }
    }

    function hookTownLabelResolve(doc) {
        var r = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
        if (!r || typeof r._resolveTownLabelOverlap !== 'function') return;
        if (r._resolveTownLabelOverlap._l1Wrapped) return;
        origResolveTownLabels = r._resolveTownLabelOverlap;
        var wrapped = function () {
            if (!isEnabled()) return origResolveTownLabels.apply(this, arguments);
            return rebalanceTownLabels(doc);
        };
        wrapped._l1Wrapped = true;
        r._resolveTownLabelOverlap = wrapped;
    }

    function unhookTownLabelResolve() {
        var r = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
        if (r && origResolveTownLabels && r._resolveTownLabelOverlap && r._resolveTownLabelOverlap._l1Wrapped) {
            r._resolveTownLabelOverlap = origResolveTownLabels;
        }
        origResolveTownLabels = null;
    }

    function triggerLabelResolve(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        var r = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
        hookTownLabelResolve(d);
        if (r && typeof r._scheduleTownLabelResolve === 'function') {
            try { r._scheduleTownLabelResolve(); } catch (e) {}
        }
        if (typeof setTimeout === 'function') {
            setTimeout(function () {
                try { rebalanceTownLabels(d); } catch (e2) {}
            }, 95);
        }
    }

    function syncTownNpcSpots(doc, townKey) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return 0;
        var spots = TOWN_HD_NPC_SPOTS[townKey];
        if (!spots) return 0;
        var map = d.getElementById('town-npc-map');
        if (!map || typeof map.querySelectorAll !== 'function') return 0;
        var nodes = map.querySelectorAll('.town-npc');
        if (!nodes || !nodes.length) return 0;

        var changed = 0;
        var occupied = [];
        var wanderers = [];
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (!el || !el.style) continue;
            if (hasCssClass(el, 'wandering-player')) {
                wanderers.push(el);
                continue;
            }
            var npcName = readNpcName(el);
            var target = spots[npcName];
            if (!target && /血盟/.test(readNpcTitle(el))) {
                target = spots['血盟'] || spots['依詩蒂'] || spots['特羅斯'] || null;
            }
            if (!target && npcName.indexOf('冥皇丹特斯') >= 0) {
                target = spots['真．冥皇丹特斯'] || null;
            }
            if (!target) {
                var curFx = parseFloat(el.style.left);
                var curFy = parseFloat(el.style.top);
                if (isFinite(curFx) && isFinite(curFy)) occupied.push([curFx, curFy]);
                continue;
            }
            var nextLeft = target[0] + '%';
            var nextTop = target[1] + '%';
            var nextZ = String(Math.round(target[1] * 10));
            occupied.push([target[0], target[1]]);
            if (el.style.left === nextLeft && el.style.top === nextTop && String(el.style.zIndex || '') === nextZ) {
                continue;
            }
            if (typeof el.getAttribute === 'function') {
                if (el.getAttribute('data-l1-orig-left') == null) {
                    el.setAttribute('data-l1-orig-left', String(el.style.left || ''));
                    el.setAttribute('data-l1-orig-top', String(el.style.top || ''));
                    el.setAttribute('data-l1-orig-z', String(el.style.zIndex || ''));
                }
            } else if (el._l1OrigLeft == null) {
                el._l1OrigLeft = String(el.style.left || '');
                el._l1OrigTop = String(el.style.top || '');
                el._l1OrigZ = String(el.style.zIndex || '');
            }
            el.style.left = nextLeft;
            el.style.top = nextTop;
            el.style.zIndex = nextZ;
            changed++;
        }

        if (wanderers.length && TOWN_HD_BUYER_SPOTS[townKey]) {
            // 無條件將收購玩家配置至新版 HD-2D 預選獨立開闊雙站位（徹底取代舊圖座標，並套用貼地／去透明牆／名牌拉回）
            var primaryB = TOWN_HD_BUYER_SPOTS[townKey];
            var altB = TOWN_HD_BUYER_SPOTS_ALT[townKey] || null;
            var extraOffsets = [[-14, 0], [14, 0], [0, 14], [-14, 10], [14, 10], [0, -14]];
            for (var wi = 0; wi < wanderers.length; wi++) {
                var wel = wanderers[wi];
                var best = null;
                if (wi === 0) {
                    best = [primaryB[0], primaryB[1]];
                } else if (wi === 1 && altB) {
                    best = [altB[0], altB[1]];
                } else {
                    var anchorB = altB || primaryB;
                    best = [anchorB[0], anchorB[1]];
                    var bestMinD = -1;
                    for (var ki = 0; ki < extraOffsets.length; ki++) {
                        var cx = Math.max(12, Math.min(88, anchorB[0] + extraOffsets[ki][0]));
                        var cy = Math.max(26, Math.min(89, anchorB[1] + extraOffsets[ki][1]));
                        var minD = Infinity;
                        for (var oi2 = 0; oi2 < occupied.length; oi2++) {
                            var dist2 = Math.hypot(cx - occupied[oi2][0], cy - occupied[oi2][1]);
                            if (dist2 < minD) minD = dist2;
                        }
                        if (minD > bestMinD) { bestMinD = minD; best = [cx, cy]; }
                    }
                }
                occupied.push(best);
                var bLeft = best[0] + '%';
                var bTop = best[1] + '%';
                var bZ = String(Math.round(best[1] * 10));
                if (wel.style.left !== bLeft || wel.style.top !== bTop || String(wel.style.zIndex || '') !== bZ) {
                    if (typeof wel.getAttribute === 'function') {
                        if (wel.getAttribute('data-l1-orig-left') == null) {
                            wel.setAttribute('data-l1-orig-left', String(wel.style.left || ''));
                            wel.setAttribute('data-l1-orig-top', String(wel.style.top || ''));
                            wel.setAttribute('data-l1-orig-z', String(wel.style.zIndex || ''));
                        }
                    } else if (wel._l1OrigLeft == null) {
                        wel._l1OrigLeft = String(wel.style.left || '');
                        wel._l1OrigTop = String(wel.style.top || '');
                        wel._l1OrigZ = String(wel.style.zIndex || '');
                    }
                    wel.style.left = bLeft;
                    wel.style.top = bTop;
                    wel.style.zIndex = bZ;
                    changed++;
                }
                if (fitWanderingBuyerLayout(wel, d)) changed++;
            }
        }

        // 監聽尚未載入完成的 NPC／收購玩家精靈圖，待取得真實高度後自動補排避免漏排
        for (var li = 0; li < nodes.length; li++) {
            var nel = nodes[li];
            if (!nel || typeof nel.querySelector !== 'function') continue;
            var imgEl = nel.querySelector('.tn-body');
            if (imgEl && !imgEl.complete && typeof imgEl.addEventListener === 'function' && typeof imgEl.getAttribute === 'function' && !imgEl.getAttribute('data-l1-load-hook')) {
                imgEl.setAttribute('data-l1-load-hook', '1');
                (function (targetNode) {
                    imgEl.addEventListener('load', function () {
                        if (!isEnabled()) return;
                        try {
                            if (hasCssClass(targetNode, 'wandering-player')) fitWanderingBuyerLayout(targetNode, d);
                            rebalanceTownLabels(d);
                        } catch (e) {}
                    }, { once: true });
                })(nel);
            }
        }

        if (changed > 0) triggerLabelResolve(d);
        else hookTownLabelResolve(d);
        decorateTownNpcRoles(d);
        return changed;
    }

    function restoreTownNpcSpots(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return 0;
        var map = d.getElementById('town-npc-map');
        if (!map) return 0;
        if (typeof map.removeAttribute === 'function') map.removeAttribute('data-l1-town');
        else delete map._l1TownKey;
        clearTownNpcRoles(d);
        if (typeof map.querySelectorAll !== 'function') return 0;
        var nodes = map.querySelectorAll('.town-npc');
        var restored = 0;
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (!el || !el.style) continue;
            if (hasCssClass(el, 'wandering-player')) {
                restored += restoreWanderingBuyerLayout(el);
            }
            var origL = (typeof el.getAttribute === 'function') ? el.getAttribute('data-l1-orig-left') : el._l1OrigLeft;
            if (origL != null) {
                var origT = (typeof el.getAttribute === 'function') ? el.getAttribute('data-l1-orig-top') : el._l1OrigTop;
                var origZ = (typeof el.getAttribute === 'function') ? el.getAttribute('data-l1-orig-z') : el._l1OrigZ;
                el.style.left = origL;
                el.style.top = origT != null ? origT : '';
                el.style.zIndex = origZ != null ? origZ : '';
                if (typeof el.removeAttribute === 'function') {
                    el.removeAttribute('data-l1-orig-left');
                    el.removeAttribute('data-l1-orig-top');
                    el.removeAttribute('data-l1-orig-z');
                } else {
                    delete el._l1OrigLeft;
                    delete el._l1OrigTop;
                    delete el._l1OrigZ;
                }
                restored++;
            }
        }
        var adjReset = resetLabelAdjustments(map);
        unhookTownLabelResolve();
        if (restored > 0 || adjReset > 0) {
            var r = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
            if (r && typeof r._scheduleTownLabelResolve === 'function') {
                try { r._scheduleTownLabelResolve(); } catch (e) {}
            }
        }
        return restored;
    }

    function detectTownKey(decodedBg) {
        for (var fname in TOWN_FILE_TO_KEY) {
            if (Object.prototype.hasOwnProperty.call(TOWN_FILE_TO_KEY, fname) && decodedBg.indexOf(fname) >= 0) {
                return { key: TOWN_FILE_TO_KEY[fname], hdUrl: TOWN_HD_BACKDROPS[fname], needsReplace: true };
            }
        }
        for (var hdFile in TOWN_HD_URL_TO_KEY) {
            if (Object.prototype.hasOwnProperty.call(TOWN_HD_URL_TO_KEY, hdFile) && decodedBg.indexOf(hdFile) >= 0) {
                return { key: TOWN_HD_URL_TO_KEY[hdFile], hdUrl: null, needsReplace: false };
            }
        }
        return null;
    }

    function syncTownMapBackdrop(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return false;
        var map = d.getElementById('town-npc-map');
        if (!map || !map.style) return false;
        var bg = String(map.style.backgroundImage || '');
        if (!bg) return false;
        var decoded = bg;
        try { decoded = decodeURIComponent(bg); } catch (e) {}
        var matched = detectTownKey(decoded);
        if (matched) {
            if (typeof map.setAttribute === 'function') map.setAttribute('data-l1-town', matched.key);
            else map._l1TownKey = matched.key;
            var didWork = false;
            if (matched.needsReplace && matched.hdUrl) {
                if (typeof map.setAttribute === 'function') map.setAttribute('data-l1-orig-bg', bg);
                else map._l1OrigBg = bg;
                map.style.backgroundImage = 'linear-gradient(rgba(10, 8, 6, 0.08), rgba(10, 8, 6, 0.24)), url("' + matched.hdUrl + '")';
                didWork = true;
            }
            if (syncTownNpcSpots(d, matched.key) > 0) didWork = true;
            return didWork;
        }
        if (typeof map.removeAttribute === 'function') map.removeAttribute('data-l1-town');
        else delete map._l1TownKey;
        decorateTownNpcRoles(d);
        fitAllWanderingBuyers(d);
        var warmed = bg.replace(/rgba\(\s*15\s*,\s*23\s*,\s*42\s*,\s*([\d.]+)\s*\)/g, 'rgba(12, 9, 6, $1)');
        if (warmed !== bg) {
            if (typeof map.setAttribute === 'function') map.setAttribute('data-l1-orig-bg', bg);
            else map._l1OrigBg = bg;
            map.style.backgroundImage = warmed;
            return true;
        }
        return false;
    }

    function restoreTownMapBackdrop(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return false;
        var spotsRestored = restoreTownNpcSpots(d) > 0;
        var map = d.getElementById('town-npc-map');
        if (!map || !map.style) return spotsRestored;
        var orig = (typeof map.getAttribute === 'function') ? map.getAttribute('data-l1-orig-bg') : map._l1OrigBg;
        if (orig != null) {
            map.style.backgroundImage = orig;
            if (typeof map.removeAttribute === 'function') map.removeAttribute('data-l1-orig-bg');
            else delete map._l1OrigBg;
            return true;
        }
        return spotsRestored;
    }

    function syncBattleViewBackdrop(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return false;
        var bv = d.getElementById('battle-view');
        if (!bv || !bv.style) return false;
        var bg = String(bv.style.backgroundImage || '');
        if (!bg) {
            if (typeof bv.removeAttribute === 'function') {
                bv.removeAttribute('data-l1-field');
                bv.removeAttribute('data-l1-orig-battle-bg');
            }
            return false;
        }
        var decoded = bg;
        try { decoded = decodeURIComponent(bg); } catch (e) {}
        for (var fname in FIELD_HD_BACKDROPS) {
            if (!Object.prototype.hasOwnProperty.call(FIELD_HD_BACKDROPS, fname)) continue;
            var hdUrl = FIELD_HD_BACKDROPS[fname];
            var hdFile = hdUrl.split('/').pop().split('?')[0];
            if (decoded.indexOf(hdFile) >= 0) {
                if (typeof bv.setAttribute === 'function') bv.setAttribute('data-l1-field', fname);
                return false;
            }
            if (decoded.indexOf('/' + fname) >= 0 || decoded.indexOf('"' + fname) >= 0 || decoded.indexOf("'" + fname) >= 0 || decoded.indexOf(fname) >= 0) {
                if (typeof bv.setAttribute === 'function') {
                    bv.setAttribute('data-l1-orig-battle-bg', bg);
                    bv.setAttribute('data-l1-field', fname);
                } else {
                    bv._l1OrigBattleBg = bg;
                }
                bv.style.backgroundImage = 'linear-gradient(rgba(10, 8, 6, 0.06), rgba(10, 8, 6, 0.22)), url("' + hdUrl + '")';
                return true;
            }
        }
        if (typeof bv.removeAttribute === 'function') bv.removeAttribute('data-l1-field');
        return false;
    }

    function restoreBattleViewBackdrop(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return false;
        var bv = d.getElementById('battle-view');
        if (!bv || !bv.style) return false;
        var orig = (typeof bv.getAttribute === 'function') ? bv.getAttribute('data-l1-orig-battle-bg') : bv._l1OrigBattleBg;
        if (typeof bv.removeAttribute === 'function') bv.removeAttribute('data-l1-field');
        if (orig != null) {
            bv.style.backgroundImage = orig;
            if (typeof bv.removeAttribute === 'function') bv.removeAttribute('data-l1-orig-battle-bg');
            else delete bv._l1OrigBattleBg;
            return true;
        }
        return false;
    }

    function startEmojiObserver(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !d.body || typeof MutationObserver !== 'function') return;
        if (emojiObserver) return;
        emojiObserver = new MutationObserver(function () {
            if (isCleaningEmojis) return;
            isCleaningEmojis = true;
            try {
                cleanUiEmojis(d);
                syncTownMapBackdrop(d);
                syncBattleViewBackdrop(d);
            } finally {
                isCleaningEmojis = false;
            }
        });
        emojiObserver.observe(d.body, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['placeholder', 'style']
        });
    }

    function stopEmojiObserver() {
        if (emojiObserver) {
            try { emojiObserver.disconnect(); } catch (e) {}
            emojiObserver = null;
        }
    }

    function applyTheme(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !d.documentElement) return false;
        d.documentElement.classList.add(ROOT_CLASS);
        var st = d.getElementById(STYLE_ID);
        if (!st) {
            st = d.createElement('style');
            st.id = STYLE_ID;
            (d.head || d.documentElement).appendChild(st);
        }
        st.textContent = buildThemeCss();
        cleanUiEmojis(d);
        syncTownMapBackdrop(d);
        syncBattleViewBackdrop(d);
        decorateTownNpcRoles(d);
        hookTownLabelResolve(d);
        rebalanceTownLabels(d);
        startEmojiObserver(d);
        return true;
    }

    function removeTheme(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !d.documentElement) return false;
        stopEmojiObserver();
        restoreUiEmojis(d);
        restoreTownMapBackdrop(d);
        restoreBattleViewBackdrop(d);
        d.documentElement.classList.remove(ROOT_CLASS);
        var st = d.getElementById(STYLE_ID);
        if (st && st.parentNode) st.parentNode.removeChild(st);
        return true;
    }

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        var syncTheme = function () {
            if (isEnabled()) applyTheme(document);
            else removeTheme(document);
        };
        syncTheme();
        if (document.readyState === 'loading' && typeof document.addEventListener === 'function') {
            document.addEventListener('DOMContentLoaded', syncTheme, { once: true });
        }
    }

    return {
        TOGGLE_ID: TOGGLE_ID,
        STYLE_ID: STYLE_ID,
        ROOT_CLASS: ROOT_CLASS,
        TOWN_HD_BACKDROPS: TOWN_HD_BACKDROPS,
        FIELD_HD_BACKDROPS: FIELD_HD_BACKDROPS,
        TOWN_HD_NPC_SPOTS: TOWN_HD_NPC_SPOTS,
        TOWN_HD_BUYER_SPOTS: TOWN_HD_BUYER_SPOTS,
        TOWN_HD_BUYER_SPOTS_ALT: TOWN_HD_BUYER_SPOTS_ALT,
        BUYER_SPRITE_METRICS: BUYER_SPRITE_METRICS,
        isEnabled: isEnabled,
        buildThemeCss: buildThemeCss,
        applyTheme: applyTheme,
        removeTheme: removeTheme,
        stripLeadingEmoji: stripLeadingEmoji,
        cleanUiEmojis: cleanUiEmojis,
        restoreUiEmojis: restoreUiEmojis,
        syncTownMapBackdrop: syncTownMapBackdrop,
        restoreTownMapBackdrop: restoreTownMapBackdrop,
        syncBattleViewBackdrop: syncBattleViewBackdrop,
        restoreBattleViewBackdrop: restoreBattleViewBackdrop,
        syncTownNpcSpots: syncTownNpcSpots,
        restoreTownNpcSpots: restoreTownNpcSpots,
        fitWanderingBuyerLayout: fitWanderingBuyerLayout,
        restoreWanderingBuyerLayout: restoreWanderingBuyerLayout,
        resolveBuyerSpriteMetric: resolveBuyerSpriteMetric,
        classifyNpcRole: classifyNpcRole,
        decorateTownNpcRoles: decorateTownNpcRoles,
        rebalanceTownLabels: rebalanceTownLabels
    };
});
