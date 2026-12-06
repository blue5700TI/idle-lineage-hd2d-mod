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

            /* 表單控制項：深暖黑岩凹槽 + 象牙古銀細邊 */
            'html.l1-theme #game-screen input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),',
            'html.l1-theme #game-screen select, html.l1-theme #game-screen textarea,',
            'html.l1-theme #mod-workbench-modal input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),',
            'html.l1-theme #mod-workbench-modal select,',
            'html.l1-theme #m-dex-input, html.l1-theme #m-wiki-input, html.l1-theme #afk-tg-search, html.l1-theme #m-junk-search, html.l1-theme #rb-search {',
            '  background: var(--l1-bg-inset) !important;',
            '  border: 1px solid #787065 !important;',
            '  border-radius: 1px !important;',
            '  color: var(--l1-ink) !important;',
            '  box-shadow: inset 0 1px 3px rgba(0,0,0,0.88) !important;',
            '}',
            'html.l1-theme select option, html.l1-theme select optgroup { background-color: #181718; color: #ece7dc; }',
            'html.l1-theme select option:checked { background-color: #544228; color: #fff5dc; }',
            'html.l1-theme .cdd-pop { background: #1d1c1d; border: 1px solid var(--l1-silver-mid); border-radius: 1px; box-shadow: 0 12px 28px rgba(0,0,0,0.92); }',
            'html.l1-theme .cdd-opt { color: var(--l1-ink); border-radius: 1px; }',
            'html.l1-theme .cdd-opt:hover { background: #302e2c; }',
            'html.l1-theme .cdd-opt.cdd-sel { background: #544228; color: var(--l1-gold-bright); }',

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
            '  background: linear-gradient(180deg, rgba(46,42,38,0.68) 0%, rgba(22,20,18,0.84) 100%), url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #1c1a18 !important;',
            '  border-bottom: 1px solid #8a6a38 !important;',
            '  border-top-left-radius: 0 !important; border-top-right-radius: 0 !important;',
            '  color: var(--l1-gold-bright) !important;',
            '  text-shadow: 0 1px 2px #000 !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,248,232,0.16), inset 0 -1px 0 #090808 !important;',
            '}',
            'html.l1-theme #map-view-panel > .panel-header {',
            '  background: linear-gradient(180deg, rgba(42,36,30,0.62) 0%, rgba(18,16,14,0.86) 100%), url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #1a1816 !important;',
            '  border-bottom: 1px solid #96723c !important;',
            '}',
            'html.l1-theme #status-panel > .panel-header {',
            '  background: linear-gradient(180deg, rgba(46,45,46,0.78) 0%, rgba(22,21,22,0.42) 100%) !important;',
            '  border-bottom: 1px solid rgba(138,130,117,0.48) !important;',
            '  color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #status-panel { background-color: rgba(20,19,20,0.96) !important; }',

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

            /* 右欄 3x4 主導覽鈕：全面切換為原廠 562/484 石雕浮雕與 920 古銅浮雕 9-Slice */
            'html.l1-theme #game-screen #col-right .tab-bar { padding: 6px !important; gap: 5px !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar .btn,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-collection,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-autosell,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-pvp,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-clan,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-automation {',
            '  ' + BTN_9SLICE_NORM,
            '  color: var(--l1-ink) !important;',
            '  text-shadow: 1px 1px 0 #000 !important;',
            '  box-shadow: 0 1px 3px rgba(0,0,0,0.85) !important;',
            '}',
            'html.l1-theme #game-screen #col-right .tab-bar .btn:hover:not(:disabled) {',
            '  filter: brightness(1.16); color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #game-screen #col-right .tab-bar .btn.active {',
            '  ' + BTN_9SLICE_ACTIVE,
            '  color: #fff4d6 !important; box-shadow: 0 0 6px rgba(242,229,198,0.28) !important;',
            '}',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-collection { box-shadow: inset 0 2px 0 rgba(201,167,92,0.75), 0 1px 3px rgba(0,0,0,0.85) !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-autosell { box-shadow: inset 0 2px 0 rgba(158,93,72,0.75), 0 1px 3px rgba(0,0,0,0.85) !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-clan { box-shadow: inset 0 2px 0 rgba(156,73,77,0.75), 0 1px 3px rgba(0,0,0,0.85) !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-automation { box-shadow: inset 0 2px 0 rgba(108,150,142,0.75), 0 1px 3px rgba(0,0,0,0.85) !important; }',

            /* 主畫面通用 .btn 與冒險地圖列 */
            'html.l1-theme #game-screen .btn {',
            '  background: var(--l1-iron-btn); border: 1px solid #756e64; border-radius: 0; color: var(--l1-ink);',
            '  box-shadow: inset 0 1px 0 rgba(255,248,232,0.1), 0 1px 3px rgba(0,0,0,0.8);',
            '}',
            'html.l1-theme #game-screen .btn:hover:not(:disabled) { background: var(--l1-iron-btn-hover); border-color: var(--l1-silver-hi); }',
            'html.l1-theme #btn-pandora-shortcut, html.l1-theme #btn-teleport, html.l1-theme #btn-return-town {',
            '  ' + BTN_9SLICE_NORM,
            '  color: var(--l1-gold-bright) !important; text-shadow: 1px 1px 0 #000 !important;',
            '}',
            'html.l1-theme #btn-pandora-shortcut:hover, html.l1-theme #btn-teleport:hover, html.l1-theme #btn-return-town:hover {',
            '  filter: brightness(1.16);',
            '}',
            'html.l1-theme #btn-revive, html.l1-theme #btn-revive-inplace {',
            '  background: var(--l1-crimson-btn) !important; border: 1px solid var(--l1-silver-hi) !important; border-radius: 0 !important;',
            '}',

            /* 左欄隊伍面板（支援瀏覽器 rgb() 序列化，全面換用原廠浮雕 9-Slice） */
            'html.l1-theme #squad-tab-btn-team, html.l1-theme #squad-tab-btn-skill, html.l1-theme #squad-tab-btn-cmd {',
            '  ' + BTN_9SLICE_NORM,
            '  font-weight: 700 !important; color: var(--l1-ink-muted) !important; text-shadow: 1px 1px 0 #000 !important;',
            '}',
            'html.l1-theme #squad-tab-btn-team:hover, html.l1-theme #squad-tab-btn-skill:hover, html.l1-theme #squad-tab-btn-cmd:hover {',
            '  filter: brightness(1.16); color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #squad-tab-btn-team[style*="#b45309"], html.l1-theme #squad-tab-btn-skill[style*="#b45309"], html.l1-theme #squad-tab-btn-cmd[style*="#b45309"],',
            'html.l1-theme #squad-tab-btn-team[style*="180, 83, 9"], html.l1-theme #squad-tab-btn-skill[style*="180, 83, 9"], html.l1-theme #squad-tab-btn-cmd[style*="180, 83, 9"],',
            'html.l1-theme #squad-tab-btn-team[style*="217, 119, 6"], html.l1-theme #squad-tab-btn-skill[style*="217, 119, 6"], html.l1-theme #squad-tab-btn-cmd[style*="217, 119, 6"] {',
            '  ' + BTN_9SLICE_ACTIVE,
            '  color: #fff4d6 !important; box-shadow: 0 0 6px rgba(242,229,198,0.24) !important;',
            '}',
            'html.l1-theme #squad-tab-btn-team[style*="#334155"], html.l1-theme #squad-tab-btn-skill[style*="#334155"], html.l1-theme #squad-tab-btn-cmd[style*="#334155"],',
            'html.l1-theme #squad-tab-btn-team[style*="51, 65, 85"], html.l1-theme #squad-tab-btn-skill[style*="51, 65, 85"], html.l1-theme #squad-tab-btn-cmd[style*="51, 65, 85"] {',
            '  ' + BTN_9SLICE_NORM,
            '  color: var(--l1-ink-muted) !important;',
            '}',
            'html.l1-theme #squad-body [class*="bg-slate-"], html.l1-theme #squad-body [class*="border-slate-"] {',
            '  background: rgba(24,23,24,0.92) !important; border-color: #5a544c !important; border-radius: 1px !important;',
            '}',

            /* 中欄日誌與世界頻道：原廠 431.img 斑駁冷灰石板聊天窗（疊淡暗石濾罩維持文字高對比） */
            'html.l1-theme .log-bg {',
            '  background: linear-gradient(180deg, rgba(16,16,22,0.44) 0%, rgba(12,12,18,0.54) 100%), url("rpg/ui/l1_chat_slate_tile_hd.png?v=l1hd3") repeat #282830 !important;',
            '  border-radius: 0 !important;',
            '  border-color: #6b645a !important;',
            '  text-shadow: 1px 1px 0 rgba(0,0,0,0.95);',
            '}',
            'html.l1-theme .logtab-btn, html.l1-theme .cf-pill {',
            '  ' + BTN_9SLICE_NORM,
            '  color: var(--l1-ink-muted) !important;',
            '}',
            'html.l1-theme .logtab-btn.logtab-on { ' + BTN_9SLICE_ACTIVE + ' color: var(--l1-gold-bright) !important; }',
            'html.l1-theme #world-input-row {',
            '  background: #1a191a !important; border-top: 1px solid #6b645a !important;',
            '  border-radius: 0 !important;',
            '}',
            'html.l1-theme #world-send {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-silver-mid) !important;',
            '  border-radius: 1px !important; color: var(--l1-gold-bright) !important;',
            '}',

            /* 戰鬥區無背景時之怪物框、村莊互動與原版內層 Tailwind 卡片（全面清除冷藍灰 slate） */
            'html.l1-theme #battle-view:not(.has-bg) .mob-target { background: #1c1b1c; border: 1px solid #696258; border-radius: 1px; }',
            'html.l1-theme #battle-view:not(.has-bg) .mob-target.active { background: #3b1310; border-color: #c95244; }',
            'html.l1-theme #tab-automation .bg-slate-800, html.l1-theme #tab-automation .bg-slate-900,',
            'html.l1-theme #tab-audit .bg-slate-800, html.l1-theme #tab-audit .bg-slate-900,',
            'html.l1-theme #tab-pvp .bg-slate-800, html.l1-theme #tab-clan .bg-slate-800,',
            'html.l1-theme #tab-equip .bg-slate-800, html.l1-theme #tab-weapons .bg-slate-800,',
            'html.l1-theme #tab-armors .bg-slate-800, html.l1-theme #tab-items .bg-slate-800,',
            'html.l1-theme #town-npc-container, html.l1-theme #town-interaction-container {',
            '  background: rgba(26,25,26,0.94) !important; border: 1px solid #696258 !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #town-npc-map, html.l1-theme #battle-view.has-bg {',
            '  border-radius: 0 !important; border: 1px solid #7d6237 !important;',
            '  box-shadow: inset 0 0 0 1px rgba(10,8,5,0.96), inset 0 0 42px rgba(6,4,2,0.74) !important;',
            '}',
            'html.l1-theme .town-npc .tn-label {',
            '  border-radius: 1px !important; padding: 2px 7px !important;',
            '  background: linear-gradient(180deg, rgba(24,18,12,0.88) 0%, rgba(12,9,6,0.94) 100%) !important;',
            '  border: 1px solid rgba(178,142,84,0.8) !important;',
            '  border-top-color: rgba(224,190,122,0.82) !important;',
            '  border-bottom-color: rgba(68,50,26,0.92) !important; border-right-color: rgba(68,50,26,0.92) !important;',
            '  box-shadow: 0 2px 6px rgba(0,0,0,0.92), inset 0 1px 0 rgba(255,236,184,0.14) !important;',
            '}',
            'html.l1-theme .town-npc:hover .tn-label {',
            '  border-color: #f3cf7a !important;',
            '  background: linear-gradient(180deg, rgba(38,28,17,0.94) 0%, rgba(18,13,8,0.97) 100%) !important;',
            '}',
            'html.l1-theme .town-npc .tn-label .tn-name { color: #fce8b2 !important; text-shadow: 1px 1px 0 #000, 0 0 3px #000 !important; }',
            'html.l1-theme .town-npc .tn-label .tn-title { color: #c7b89a !important; text-shadow: 1px 1px 0 #000 !important; }',
            'html.l1-theme .town-npc.wandering-player .tn-label {',
            '  border-color: #8f6b9e !important; border-top-color: #c29fd4 !important;',
            '  background: linear-gradient(180deg, rgba(32,20,38,0.92) 0%, rgba(18,11,22,0.96) 100%) !important;',
            '  box-shadow: 0 2px 8px rgba(0,0,0,0.92), inset 0 1px 0 rgba(235,204,255,0.16) !important;',
            '}',
            'html.l1-theme .town-npc.wandering-player .tn-label .tn-name { color: #eed6ff !important; text-shadow: 1px 1px 0 #000 !important; }',
            'html.l1-theme .town-npc.wandering-player .tn-label .tn-title { color: #c7b5dc !important; text-shadow: 1px 1px 0 #000 !important; }',
            'html.l1-theme #town-interaction-header { border-bottom-color: #787065 !important; }',
            'html.l1-theme #interaction-npc-name { color: var(--l1-gold-bright) !important; }',
            'html.l1-theme #afk-npclist .afk-npcl-row {',
            '  background: rgba(26,25,26,0.94) !important; border: 1px solid #635c53 !important; border-radius: 1px !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,248,232,0.06) !important;',
            '}',
            'html.l1-theme #afk-npclist .afk-npcl-row:hover {',
            '  background: #302d2b !important; border-color: var(--l1-silver-hi) !important;',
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
            'html.l1-theme #mod-assist-popover [style*="#0b1220"], html.l1-theme #mod-assist-popover .mod-assist-status, html.l1-theme #mod-assist-popover .mod-assist-item, html.l1-theme #mod-assist-popover .mod-assist-empty,',
            'html.l1-theme #mod-console-modal [style*="#0b1220"], html.l1-theme #mod-vault-modal [style*="#0b1220"] {',
            '  background: #181718 !important; border-color: #5b554d !important; border-radius: 1px !important;',
            '}',
            'html.l1-theme #mod-workbench-modal thead, html.l1-theme #mod-workbench-modal thead th,',
            'html.l1-theme .mod-wb-host thead, html.l1-theme .mod-wb-host thead th {',
            '  background: #232224 !important; color: var(--l1-gold-bright) !important; border-bottom: 1px solid #756e64 !important;',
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
            '  color: var(--l1-gold-bright) !important; text-shadow: 1px 1px 0 #000 !important;',
            '  box-shadow: 0 2px 6px rgba(0,0,0,0.85) !important;',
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
        '[onclick*="toggleQuickJunk"]'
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
        '說話之島村莊.jpg': 'rpg/arenas/town_talking_hd.jpg?v=l1town1',
        '奇岩城鎮.jpg': 'rpg/arenas/town_giran_hd.jpg?v=l1town1',
        '古魯丁村莊.jpg': 'rpg/arenas/town_gludin_hd.jpg?v=l1town1',
        '亞丁城鎮.jpg': 'rpg/arenas/town_aden_hd.jpg?v=l1town1',
        '銀騎士村莊.jpg': 'rpg/arenas/town_silver_knight_hd.jpg?v=l1town1',
        '妖精森林村莊.jpg': 'rpg/arenas/town_elf_hd.jpg?v=l1town1'
    };

    function syncTownMapBackdrop(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return false;
        var map = d.getElementById('town-npc-map');
        if (!map || !map.style) return false;
        var bg = String(map.style.backgroundImage || '');
        if (!bg) return false;
        if (bg.indexOf('rpg/arenas/town_') >= 0) return false;
        var decoded = bg;
        try { decoded = decodeURIComponent(bg); } catch (e) {}
        var matchedHd = null;
        for (var fname in TOWN_HD_BACKDROPS) {
            if (Object.prototype.hasOwnProperty.call(TOWN_HD_BACKDROPS, fname) && decoded.indexOf(fname) >= 0) {
                matchedHd = TOWN_HD_BACKDROPS[fname];
                break;
            }
        }
        if (matchedHd) {
            if (typeof map.setAttribute === 'function') map.setAttribute('data-l1-orig-bg', bg);
            else map._l1OrigBg = bg;
            map.style.backgroundImage = 'linear-gradient(rgba(10, 8, 6, 0.08), rgba(10, 8, 6, 0.24)), url("' + matchedHd + '")';
            return true;
        }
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
        var map = d.getElementById('town-npc-map');
        if (!map || !map.style) return false;
        var orig = (typeof map.getAttribute === 'function') ? map.getAttribute('data-l1-orig-bg') : map._l1OrigBg;
        if (orig != null) {
            map.style.backgroundImage = orig;
            if (typeof map.removeAttribute === 'function') map.removeAttribute('data-l1-orig-bg');
            else delete map._l1OrigBg;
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
        startEmojiObserver(d);
        return true;
    }

    function removeTheme(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !d.documentElement) return false;
        stopEmojiObserver();
        restoreUiEmojis(d);
        restoreTownMapBackdrop(d);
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
        isEnabled: isEnabled,
        buildThemeCss: buildThemeCss,
        applyTheme: applyTheme,
        removeTheme: removeTheme,
        stripLeadingEmoji: stripLeadingEmoji,
        cleanUiEmojis: cleanUiEmojis,
        restoreUiEmojis: restoreUiEmojis,
        syncTownMapBackdrop: syncTownMapBackdrop,
        restoreTownMapBackdrop: restoreTownMapBackdrop
    };
});
