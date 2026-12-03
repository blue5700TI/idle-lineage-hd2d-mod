/**
 * mod/mod-theme-lineage.js — v3.0-Phase1 全站 1998–2003 正宗《天堂 1》古銅石雕設計系統
 *
 * - 以 assets/ui/能力.png 與 武器防具道具欄位.png 為單一視覺基準：
 *   炭黑石板底（#080706 / #13100d）、雙層鍛鐵古銅斜邊（#3a2919 → #785935 → #c1a169）、
 *   四角巴洛克金絲角飾（不佔 ::before/::after）、暖羊皮紙字色（#e4dac5）、紅底鉚釘關閉鈕。
 * - 全數規則掛於 html.l1-theme 作用域，註冊 AFK_TOGGLES 開關 mod_lineage_theme（預設開），
 *   關閉立即無損回退舊版介面且不觸及任何上游核心檔案（js/*.js / css/*.css / assets / public）。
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
            name: '原廠天堂 1 古銅石雕介面',
            desc: '全站統一 1998 經典黑曜石底、古銅斜邊框、暖羊皮紙字與紅底鉚釘關閉鈕',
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
            + '<path d="M1 14 L1 1 L14 1" fill="none" stroke="#b8965c" stroke-width="1.4" opacity="0.82"/>'
            + '<path d="M3 10 C3 5 5 3 10 3" fill="none" stroke="#785935" stroke-width="1" opacity="0.9"/>'
            + '<circle cx="2.5" cy="2.5" r="1.4" fill="#e6c88a" opacity="0.88"/>'
            + '</g></svg>';
        return 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg) + '")';
    }

    function buildBronzeFrameBg(innerGrad) {
        var tl = cornerSvgDataUri(false, false);
        var tr = cornerSvgDataUri(true, false);
        var bl = cornerSvgDataUri(false, true);
        var br = cornerSvgDataUri(true, true);
        var layers = [
            tl + ' 2px 2px / 16px 16px no-repeat padding-box',
            tr + ' calc(100% - 2px) 2px / 16px 16px no-repeat padding-box',
            bl + ' 2px calc(100% - 2px) / 16px 16px no-repeat padding-box',
            br + ' calc(100% - 2px) calc(100% - 2px) / 16px 16px no-repeat padding-box',
            (innerGrad || 'linear-gradient(180deg, var(--l1-bg-panel) 0%, var(--l1-bg-stone) 58%, var(--l1-bg-abyss) 100%)') + ' padding-box',
            'linear-gradient(135deg, var(--l1-bronze-dark) 0%, var(--l1-bronze-mid) 22%, #473220 48%, var(--l1-bronze-hi) 64%, #3d2a1b 84%, var(--l1-bronze-mid) 100%) border-box'
        ];
        return layers.join(', ');
    }

    function buildThemeCss() {
        var panelBg = buildBronzeFrameBg();
        var modalBg = buildBronzeFrameBg('linear-gradient(180deg, #1b1713 0%, #120f0c 58%, #090706 100%)');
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
            'html.l1-theme #mod-assist-pop-close'
        ].join(', ');

        return [
            '/* === v3.0-Phase1 原廠《天堂 1》1998–2003 黑曜石古銅石雕設計系統 === */',
            ':root {',
            '  --l1-bg-abyss: #080706;',
            '  --l1-bg-stone: #13100d;',
            '  --l1-bg-panel: #1b1713;',
            '  --l1-bg-elev: #262019;',
            '  --l1-bg-inset: #0b0907;',
            '  --l1-bronze-dark: #3a2919;',
            '  --l1-bronze-mid: #785935;',
            '  --l1-bronze-hi: #c1a169;',
            '  --l1-gold-bright: #edd6a0;',
            '  --l1-ink: #e4dac5;',
            '  --l1-ink-muted: #9e917b;',
            '  --l1-ink-dim: #746856;',
            '  --l1-iron-btn: linear-gradient(180deg, #342c24 0%, #1f1a15 55%, #120f0c 100%);',
            '  --l1-iron-btn-hover: linear-gradient(180deg, #493c2f 0%, #2c241c 55%, #181410 100%);',
            '  --l1-active-btn: linear-gradient(180deg, #72502c 0%, #422d18 55%, #24180d 100%);',
            '  --l1-crimson-btn: linear-gradient(180deg, #7b221c 0%, #48110d 55%, #2a0907 100%);',
            '  --l1-crimson-btn-hover: linear-gradient(180deg, #982c24 0%, #5c1611 55%, #340b09 100%);',
            '}',

            /* 全站底色、字色與捲軸 */
            'html.l1-theme body { color: var(--l1-ink); background-color: var(--l1-bg-abyss); }',
            'html.l1-theme body.game-bg-dim:not(.sherine-world):not(.sherine-mad) {',
            '  background-image: radial-gradient(ellipse at center, rgba(24,19,14,0.78) 0%, rgba(8,7,6,0.94) 100%), url("../assets/background/background.png");',
            '}',
            'html.l1-theme ::-webkit-scrollbar { width: 8px; height: 8px; }',
            'html.l1-theme ::-webkit-scrollbar-track { background: #0c0a08; border-left: 1px solid #2b2117; }',
            'html.l1-theme ::-webkit-scrollbar-thumb { background: linear-gradient(180deg,#5c452b,#382919); border: 1px solid #8c6a40; border-radius: 1px; }',
            'html.l1-theme ::-webkit-scrollbar-thumb:hover { background: linear-gradient(180deg,#755736,#4a3620); }',

            /* 表單控制項：黑曜石凹槽 + 古銅細邊 */
            'html.l1-theme #game-screen input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),',
            'html.l1-theme #game-screen select, html.l1-theme #game-screen textarea,',
            'html.l1-theme #mod-workbench-modal input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),',
            'html.l1-theme #mod-workbench-modal select,',
            'html.l1-theme #m-dex-input, html.l1-theme #m-wiki-input, html.l1-theme #afk-tg-search, html.l1-theme #m-junk-search, html.l1-theme #rb-search {',
            '  background: var(--l1-bg-inset) !important;',
            '  border: 1px solid #6b5031 !important;',
            '  border-radius: 2px !important;',
            '  color: var(--l1-ink) !important;',
            '  box-shadow: inset 0 1px 3px rgba(0,0,0,0.85) !important;',
            '}',
            'html.l1-theme select option, html.l1-theme select optgroup { background-color: #120f0c; color: #e4dac5; }',
            'html.l1-theme select option:checked { background-color: #5b3e1f; color: #fff3d6; }',
            'html.l1-theme .cdd-pop { background: #14110e; border: 1px solid var(--l1-bronze-mid); border-radius: 2px; box-shadow: 0 12px 28px rgba(0,0,0,0.9); }',
            'html.l1-theme .cdd-opt { color: var(--l1-ink); border-radius: 1px; }',
            'html.l1-theme .cdd-opt:hover { background: #2b2219; }',
            'html.l1-theme .cdd-opt.cdd-sel { background: #5a3d1f; color: var(--l1-gold-bright); }',

            /* 登入畫面與首頁外掛面板統一鍛鐵古銅皮 */
            'html.l1-theme #afk-toggles-entry {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-bronze-mid) !important;',
            '  border-radius: 2px !important; color: var(--l1-gold-bright) !important;',
            '  box-shadow: inset 0 1px 0 rgba(237,214,160,0.14), 0 2px 6px rgba(0,0,0,0.8) !important;',
            '}',
            'html.l1-theme #afk-toggles-entry:hover { border-color: var(--l1-gold-bright) !important; }',
            'html.l1-theme #main-menu > button, html.l1-theme #afk-plugin-panel .m-dex-entry-row > button,',
            'html.l1-theme #afk-plugin-panel .m-wiki-entry-row > button, html.l1-theme #afk-plugin-panel #afk-stg-gear,',
            'html.l1-theme #load-action-panel button, html.l1-theme #creation-back-button, html.l1-theme #btn-start {',
            '  border-radius: 2px !important;',
            '  border: 1px solid var(--l1-bronze-mid) !important;',
            '  background: var(--l1-iron-btn) !important;',
            '  color: var(--l1-gold-bright) !important;',
            '  text-shadow: 0 1px 2px #000 !important;',
            '  box-shadow: inset 0 1px 0 rgba(237,214,160,0.14), inset 0 0 8px rgba(0,0,0,0.75), 0 2px 5px #000 !important;',
            '}',
            'html.l1-theme #main-menu > #btn-start-menu, html.l1-theme #load-btn-enter, html.l1-theme #btn-start {',
            '  background: var(--l1-active-btn) !important;',
            '  border-color: var(--l1-bronze-hi) !important;',
            '}',
            'html.l1-theme #main-menu > button:hover, html.l1-theme #afk-plugin-panel button:hover, html.l1-theme #load-action-panel button:hover {',
            '  border-color: var(--l1-gold-bright) !important; filter: brightness(1.12);',
            '}',
            'html.l1-theme #afk-stg-menu {',
            '  background: var(--l1-bg-panel) !important; border: 2px solid var(--l1-bronze-mid) !important;',
            '  border-radius: 2px !important; box-shadow: 0 12px 28px rgba(0,0,0,0.92) !important;',
            '}',
            'html.l1-theme #afk-stg-menu button { background: transparent !important; color: var(--l1-ink) !important; border-radius: 1px !important; }',
            'html.l1-theme #afk-stg-menu button:hover { background: #2d2319 !important; color: var(--l1-gold-bright) !important; }',

            /* 主畫面三欄：黑曜石古銅雙框 ＋ 四角巴洛克金絲飾紋 */
            'html.l1-theme #game-screen .panel {',
            '  border: 2px solid transparent;',
            '  border-radius: 2px;',
            '  background: ' + panelBg + ';',
            '  box-shadow: inset 0 0 0 1px rgba(8,7,6,0.92), inset 0 1px 0 rgba(237,214,160,0.16), 0 10px 22px rgba(0,0,0,0.75);',
            '}',
            'html.l1-theme #game-screen .panel-header {',
            '  background: linear-gradient(180deg, #2b231b 0%, #1b1611 52%, #110e0b 100%) !important;',
            '  border-bottom: 1px solid #6e5130 !important;',
            '  border-top-left-radius: 1px !important; border-top-right-radius: 1px !important;',
            '  color: var(--l1-gold-bright) !important;',
            '  text-shadow: 0 1px 2px #000 !important;',
            '  box-shadow: inset 0 1px 0 rgba(237,214,160,0.16), inset 0 -1px 0 #000 !important;',
            '}',
            'html.l1-theme #status-panel > .panel-header {',
            '  background: linear-gradient(180deg, rgba(43,35,27,0.72) 0%, rgba(17,14,11,0.35) 100%) !important;',
            '  border-bottom: 1px solid rgba(120,89,53,0.45) !important;',
            '  color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #status-panel { background-color: rgba(16,13,10,0.95) !important; }',

            /* 血條／魔條／經驗條：沉穩金屬凹槽管（含手機 afk-battlehud 之 #m-stat-bar） */
            'html.l1-theme .bar-bg, html.l1-theme #mobile-vitals .mv-bar, html.l1-theme #m-stat-bar [style*="background:#15151b"] {',
            '  background: linear-gradient(180deg, #070605 0%, #161310 50%, #090807 100%) !important;',
            '  border: 1px solid #684d2e !important; border-radius: 2px !important;',
            '  box-shadow: inset 0 1px 3px #000, 0 0 0 1px rgba(8,7,6,0.85) !important;',
            '}',
            'html.l1-theme #bar-hp, html.l1-theme #mv-hp-fill, html.l1-theme #ms-hp-bar { background: linear-gradient(180deg, #b82b24 0%, #831511 52%, #4e0b09 100%) !important; }',
            'html.l1-theme #bar-mp, html.l1-theme #mv-mp-fill, html.l1-theme #ms-mp-bar { background: linear-gradient(180deg, #2c5cb0 0%, #183b78 52%, #0c2148 100%) !important; }',
            'html.l1-theme #bar-exp, html.l1-theme #ms-exp-bar { background: linear-gradient(180deg, #c79a38 0%, #8a641b 52%, #50380c 100%) !important; }',
            'html.l1-theme #mobile-vitals, html.l1-theme #m-stat-bar { background: #100d0a !important; border-bottom: 1px solid var(--l1-bronze-mid) !important; }',
            'html.l1-theme #m-stat-card { background: ' + modalBg + ' !important; border: 2px solid transparent !important; border-radius: 2px !important; }',
            'html.l1-theme #m-stat-close, html.l1-theme #m-log-sheet .m-log-sw {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-bronze-mid) !important; border-radius: 2px !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #tab-stats.ability-window-tab { align-items: center !important; background: #080706 !important; }',
            'html.l1-theme #tab-stats:not(.afk-sl) .ability-window-shell { margin: 0 auto !important; }',

            /* 右欄 3x4 主導覽鈕：以雙 ID 特異性全面收斂彩虹漸層為統一鍛鐵古銅 */
            'html.l1-theme #game-screen #col-right .tab-bar { padding: 6px !important; gap: 5px !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar .btn,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-collection,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-autosell,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-pvp,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-clan,',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-automation {',
            '  background: var(--l1-iron-btn) !important;',
            '  border: 1px solid #694e2f !important;',
            '  border-radius: 2px !important;',
            '  color: var(--l1-ink) !important;',
            '  text-shadow: 0 1px 2px #000 !important;',
            '  box-shadow: inset 0 1px 0 rgba(237,214,160,0.11), inset 0 -1px 0 rgba(0,0,0,0.8) !important;',
            '}',
            'html.l1-theme #game-screen #col-right .tab-bar .btn:hover:not(:disabled) {',
            '  background: var(--l1-iron-btn-hover) !important; border-color: var(--l1-bronze-hi) !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #game-screen #col-right .tab-bar .btn.active {',
            '  background: var(--l1-active-btn) !important; border-color: var(--l1-gold-bright) !important;',
            '  color: #fff4d6 !important; box-shadow: inset 0 0 8px rgba(237,214,160,0.22), 0 0 4px rgba(193,161,105,0.25) !important;',
            '}',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-collection { border-top: 2px solid #b68a39 !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-autosell { border-top: 2px solid #8a4b38 !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-clan { border-top: 2px solid #8f393e !important; }',
            'html.l1-theme #game-screen #col-right .tab-bar #btn-automation { border-top: 2px solid #4c7c77 !important; }',

            /* 主畫面通用 .btn 與冒險地圖列 */
            'html.l1-theme #game-screen .btn {',
            '  background: var(--l1-iron-btn); border: 1px solid #694e2f; border-radius: 2px; color: var(--l1-ink);',
            '  box-shadow: inset 0 1px 0 rgba(237,214,160,0.1), 0 1px 3px rgba(0,0,0,0.75);',
            '}',
            'html.l1-theme #game-screen .btn:hover:not(:disabled) { background: var(--l1-iron-btn-hover); border-color: var(--l1-bronze-hi); }',
            'html.l1-theme #btn-pandora-shortcut, html.l1-theme #btn-teleport, html.l1-theme #btn-return-town {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-bronze-mid) !important;',
            '  border-radius: 2px !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #btn-pandora-shortcut:hover, html.l1-theme #btn-teleport:hover, html.l1-theme #btn-return-town:hover {',
            '  background: var(--l1-iron-btn-hover) !important; border-color: var(--l1-bronze-hi) !important;',
            '}',
            'html.l1-theme #btn-revive, html.l1-theme #btn-revive-inplace {',
            '  background: var(--l1-crimson-btn) !important; border: 1px solid var(--l1-bronze-hi) !important; border-radius: 2px !important;',
            '}',

            /* 左欄隊伍面板（覆蓋 inline slate/amber） */
            'html.l1-theme #squad-tab-btn-team, html.l1-theme #squad-tab-btn-skill, html.l1-theme #squad-tab-btn-cmd {',
            '  border-radius: 2px !important; font-weight: 700 !important;',
            '  border-color: var(--l1-bronze-mid) !important;',
            '}',
            'html.l1-theme #squad-tab-btn-team[style*="#b45309"], html.l1-theme #squad-tab-btn-skill[style*="#b45309"], html.l1-theme #squad-tab-btn-cmd[style*="#b45309"] {',
            '  background: var(--l1-active-btn) !important; border-color: var(--l1-gold-bright) !important; color: #fff4d6 !important;',
            '}',
            'html.l1-theme #squad-tab-btn-team[style*="#334155"], html.l1-theme #squad-tab-btn-skill[style*="#334155"], html.l1-theme #squad-tab-btn-cmd[style*="#334155"] {',
            '  background: var(--l1-iron-btn) !important; border-color: #5b452c !important; color: var(--l1-ink-muted) !important;',
            '}',
            'html.l1-theme #squad-body [class*="bg-slate-"], html.l1-theme #squad-body [class*="border-slate-"] {',
            '  background: rgba(16,13,10,0.88) !important; border-color: #4b3926 !important; border-radius: 2px !important;',
            '}',

            /* 中欄日誌與世界頻道：1998 經典純黑石底聊天窗 */
            'html.l1-theme .log-bg {',
            '  background: linear-gradient(180deg, #0d0b09 0%, #090806 100%) !important;',
            '  border-radius: 0 0 2px 2px !important;',
            '  border-color: #4f3a24 !important;',
            '}',
            'html.l1-theme .logtab-btn, html.l1-theme .cf-pill {',
            '  border-radius: 2px !important; border: 1px solid #59422a !important;',
            '  background: rgba(24,19,14,0.9) !important; color: var(--l1-ink-muted) !important;',
            '}',
            'html.l1-theme .logtab-btn.logtab-on { background: var(--l1-active-btn) !important; border-color: var(--l1-bronze-hi) !important; color: var(--l1-gold-bright) !important; }',
            'html.l1-theme #world-input-row {',
            '  background: #120f0c !important; border-top: 1px solid #5c4329 !important;',
            '  border-radius: 0 0 2px 2px !important;',
            '}',
            'html.l1-theme #world-send {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-bronze-mid) !important;',
            '  border-radius: 2px !important; color: var(--l1-gold-bright) !important;',
            '}',

            /* 戰鬥區無背景時之怪物框、村莊互動與原版內層 Tailwind 卡片 */
            'html.l1-theme #battle-view:not(.has-bg) .mob-target { background: #14100d; border: 1px solid #5a4229; border-radius: 2px; }',
            'html.l1-theme #battle-view:not(.has-bg) .mob-target.active { background: #36100d; border-color: #c24b3e; }',
            'html.l1-theme #tab-automation .bg-slate-800, html.l1-theme #tab-automation .bg-slate-900,',
            'html.l1-theme #tab-audit .bg-slate-800, html.l1-theme #tab-audit .bg-slate-900,',
            'html.l1-theme #tab-pvp .bg-slate-800, html.l1-theme #tab-clan .bg-slate-800,',
            'html.l1-theme #tab-equip .bg-slate-800, html.l1-theme #tab-weapons .bg-slate-800,',
            'html.l1-theme #tab-armors .bg-slate-800, html.l1-theme #tab-items .bg-slate-800,',
            'html.l1-theme #town-npc-container, html.l1-theme #town-interaction-container {',
            '  background: rgba(18,14,11,0.92) !important; border: 1px solid #5a4228 !important; border-radius: 2px !important;',
            '}',
            'html.l1-theme #town-interaction-header { border-bottom-color: #6b4e2e !important; }',
            'html.l1-theme #interaction-npc-name { color: var(--l1-gold-bright) !important; }',
            'html.l1-theme #afk-npclist .afk-npcl-row {',
            '  background: rgba(18,14,11,0.92) !important; border: 1px solid #5a4228 !important; border-radius: 2px !important;',
            '  box-shadow: inset 0 1px 0 rgba(237,214,160,0.06) !important;',
            '}',
            'html.l1-theme #afk-npclist .afk-npcl-row:hover {',
            '  background: #241c14 !important; border-color: var(--l1-bronze-hi) !important;',
            '}',

            /* 物品彈窗、倉庫浮動窗、四大收集冊（謹守不可強制 display，避免蓋過 .hidden） */
            'html.l1-theme #item-modal > div, html.l1-theme #item-modal > div:not(#modal-compare), html.l1-theme #modal-compare,',
            'html.l1-theme #warehouse-window-frame,',
            'html.l1-theme #card-book > div, html.l1-theme #equip-book > div,',
            'html.l1-theme #misc-book > div, html.l1-theme #relic-book > div,',
            'html.l1-theme #collection-panel > div {',
            '  background: ' + modalBg + ' !important;',
            '  border: 2px solid transparent !important;',
            '  border-radius: 2px !important;',
            '  color: var(--l1-ink) !important;',
            '  box-shadow: inset 0 0 0 1px rgba(8,7,6,0.95), 0 18px 48px rgba(0,0,0,0.9) !important;',
            '}',
            'html.l1-theme #item-modal #modal-actions > button {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-bronze-mid) !important;',
            '  border-radius: 2px !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #item-modal #modal-actions > button:hover { background: var(--l1-iron-btn-hover) !important; border-color: var(--l1-gold-bright) !important; }',
            'html.l1-theme #item-modal > div > button {',
            '  background: var(--l1-crimson-btn) !important; border: 1px solid #b88b52 !important; border-radius: 2px !important; color: #fde8c8 !important;',
            '}',
            'html.l1-theme .warehouse-window-header,',
            'html.l1-theme #card-book > div > div:first-child, html.l1-theme #equip-book > div > div:first-child,',
            'html.l1-theme #misc-book > div > div:first-child, html.l1-theme #relic-book > div > div:first-child,',
            'html.l1-theme #collection-panel > div > div:first-child {',
            '  background: linear-gradient(180deg, #2d241b 0%, #1a1510 58%, #110e0b 100%) !important;',
            '  border-bottom: 1px solid var(--l1-bronze-mid) !important;',
            '}',
            'html.l1-theme #card-book-tabs, html.l1-theme #equip-book-tabs, html.l1-theme #misc-book-tabs, html.l1-theme #relic-book-tabs {',
            '  background: #120f0c !important; border-bottom: 1px solid #4c3923 !important;',
            '}',
            'html.l1-theme #collection-panel > div > div:last-child button {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-bronze-mid) !important;',
            '  border-radius: 2px !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #collection-panel > div > div:last-child button:hover {',
            '  background: var(--l1-active-btn) !important; border-color: var(--l1-gold-bright) !important;',
            '}',

            /* 加掛版條列背包：黑曜石凹槽列（嚴格保留不可穿紅底左紅條與套裝/遺物光效） */
            'html.l1-theme body.afk-invlist .classic-inventory-viewport > .list-item {',
            '  background: rgba(16,13,10,0.90) !important;',
            '  border: 1px solid #443423 !important;',
            '  border-radius: 2px !important;',
            '  box-shadow: inset 0 1px 0 rgba(237,214,160,0.05) !important;',
            '}',
            'html.l1-theme body.afk-invlist .classic-inventory-viewport > .list-item:hover {',
            '  border-color: var(--l1-bronze-hi) !important; background: rgba(34,27,20,0.95) !important;',
            '}',
            'html.l1-theme body.afk-invlist .classic-inventory-viewport > .list-item.bg-red-950\\/40,',
            'html.l1-theme body.afk-invlist .classic-inventory-viewport > .list-item:has(.classic-item-flags .text-red-500) {',
            '  background: rgba(68,14,14,0.68) !important; border-color: #9e2f2b !important; border-left: 4px solid #b83a32 !important;',
            '}',
            'html.l1-theme #afk-isearch {',
            '  background: #14110e !important; border-bottom: 1px solid #493826 !important;',
            '}',

            /* 若玩家手動開啟能力條列式（afk-statlist），一併切換為古銅石雕卡片 */
            'html.l1-theme #tab-stats.afk-sl { background: var(--l1-bg-abyss) !important; }',
            'html.l1-theme #tab-stats.afk-sl .ability-primary-control,',
            'html.l1-theme #tab-stats.afk-sl .ability-detail-column,',
            'html.l1-theme #tab-stats.afk-sl .ability-buffs,',
            'html.l1-theme #tab-stats.afk-sl .ability-respec-overlay:not(.hidden) {',
            '  background: linear-gradient(180deg, #1b1713 0%, #110e0b 100%) !important;',
            '  border: 1px solid var(--l1-bronze-mid) !important; border-radius: 2px !important;',
            '}',
            'html.l1-theme #tab-stats.afk-sl .ability-primary-control button { border-radius: 2px !important; }',

            /* 全部 74 支加掛版彈窗／卡片／手機底欄統一黑曜石古銅 */
            'html.l1-theme #m-dex-card-wrap, html.l1-theme #m-dex-itempop-card, html.l1-theme #m-wiki-wrap,',
            'html.l1-theme #m-stg-card, html.l1-theme #m-fsv-modal > div, html.l1-theme #m-hist-card,',
            'html.l1-theme #m-junk-modal .m-junk-box, html.l1-theme #rb-modal .rb-box,',
            'html.l1-theme #m-train-modal > div, html.l1-theme #m-train-hud,',
            'html.l1-theme #afk-toggles-overlay > div, html.l1-theme #afk-ps-overlay > div,',
            'html.l1-theme #afk-alert-card, html.l1-theme #afk-confirm-card,',
            'html.l1-theme #dograce-win, html.l1-theme #m-log-sheet, html.l1-theme #m-logout-card,',
            'html.l1-theme #m-mobname-modal > div, html.l1-theme #m-bav-modal > div {',
            '  background: ' + modalBg + ' !important;',
            '  border: 2px solid transparent !important;',
            '  border-radius: 2px !important;',
            '  color: var(--l1-ink) !important;',
            '  box-shadow: inset 0 0 0 1px rgba(8,7,6,0.95), 0 18px 48px rgba(0,0,0,0.9) !important;',
            '}',
            'html.l1-theme #m-dex-head, html.l1-theme #m-wiki-cls, html.l1-theme #m-stg-head, html.l1-theme #m-hist-head,',
            'html.l1-theme .m-junk-head, html.l1-theme .rb-head, html.l1-theme #m-log-hd, html.l1-theme #dograce-head {',
            '  background: linear-gradient(180deg, #2a2118 0%, #17130e 100%) !important;',
            '  border-bottom: 1px solid #6b4e2e !important;',
            '}',
            'html.l1-theme .m-dex-card, html.l1-theme .m-hist-card, html.l1-theme .m-junk-row {',
            '  background: #14110d !important; border: 1px solid #493826 !important; border-radius: 2px !important;',
            '}',
            'html.l1-theme .m-wiki-tab, html.l1-theme .m-wiki-clsbtn, html.l1-theme .m-train-tab,',
            'html.l1-theme .m-junk-btn, html.l1-theme #afk-confirm-cancel, html.l1-theme #afk-alert-ok {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid #694e2f !important;',
            '  border-radius: 2px !important; color: var(--l1-ink) !important;',
            '}',
            'html.l1-theme .m-wiki-tab.active, html.l1-theme .m-wiki-clsbtn.active, html.l1-theme .m-train-tab.active {',
            '  background: var(--l1-active-btn) !important; border-color: var(--l1-gold-bright) !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #m-nav {',
            '  background: linear-gradient(180deg, #211a14 0%, #0d0b09 100%) !important;',
            '  border-top: 2px solid var(--l1-bronze-mid) !important;',
            '}',
            'html.l1-theme #m-nav .m-nav-btn { color: var(--l1-ink-muted) !important; border-radius: 2px !important; }',
            'html.l1-theme #m-nav .m-nav-btn.on, html.l1-theme #m-nav .m-nav-btn.active {',
            '  color: var(--l1-gold-bright) !important; background: rgba(120,89,53,0.22) !important;',
            '  border-top: 2px solid var(--l1-gold-bright) !important;',
            '}',

            /* 私人工作台、總控台、保險箱、能力懸停卡與魔改沙盒警示條 */
            'html.l1-theme #mod-private-bar button {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-bronze-hi) !important;',
            '  border-radius: 2px !important; color: var(--l1-gold-bright) !important;',
            '  box-shadow: inset 0 1px 0 rgba(237,214,160,0.16), 0 3px 10px rgba(0,0,0,0.85) !important;',
            '}',
            'html.l1-theme #mod-private-bar #mod-btn-open-rpg { background: var(--l1-active-btn) !important; }',
            'html.l1-theme #mod-workbench-modal > div, html.l1-theme #mod-console-modal > div, html.l1-theme #mod-vault-modal > div, html.l1-theme #mod-assist-popover {',
            '  background: ' + modalBg + ' !important;',
            '  border: 2px solid transparent !important;',
            '  border-radius: 2px !important;',
            '  color: var(--l1-ink) !important;',
            '  box-shadow: inset 0 0 0 1px rgba(8,7,6,0.95), 0 22px 54px rgba(0,0,0,0.92) !important;',
            '}',
            'html.l1-theme #mod-workbench-modal > div > div:first-child, html.l1-theme #mod-console-modal > div > div:first-child, html.l1-theme #mod-vault-modal > div > div:first-child, html.l1-theme #mod-assist-popover .mod-assist-hd, html.l1-theme #mod-assist-popover .mod-assist-foot {',
            '  background: linear-gradient(180deg, #2b221a 0%, #17130e 100%) !important;',
            '  border-color: var(--l1-bronze-mid) !important;',
            '}',
            'html.l1-theme #mod-workbench-modal [style*="#0f172a"], html.l1-theme #mod-workbench-modal [style*="#0b1220"],',
            'html.l1-theme #mod-workbench-modal [style*="#111827"], html.l1-theme #mod-workbench-modal [style*="#1e293b"],',
            'html.l1-theme .mod-wb-host [style*="#0f172a"], html.l1-theme .mod-wb-host [style*="#0b1220"],',
            'html.l1-theme .mod-wb-host [style*="#111827"], html.l1-theme .mod-wb-host [style*="#1e293b"],',
            'html.l1-theme #mod-assist-popover [style*="#0b1220"], html.l1-theme #mod-assist-popover .mod-assist-status, html.l1-theme #mod-assist-popover .mod-assist-item, html.l1-theme #mod-assist-popover .mod-assist-empty,',
            'html.l1-theme #mod-console-modal [style*="#0b1220"], html.l1-theme #mod-vault-modal [style*="#0b1220"] {',
            '  background: #120f0c !important; border-color: #4b3926 !important; border-radius: 2px !important;',
            '}',
            'html.l1-theme #mod-workbench-modal thead, html.l1-theme #mod-workbench-modal thead th,',
            'html.l1-theme .mod-wb-host thead, html.l1-theme .mod-wb-host thead th {',
            '  background: #1b1611 !important; color: var(--l1-gold-bright) !important; border-bottom: 1px solid #6b4e2e !important;',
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
            '  background: var(--l1-iron-btn) !important; border: 1px solid #5f472d !important;',
            '  border-radius: 2px !important; color: var(--l1-ink) !important;',
            '}',
            'html.l1-theme .mod-wb-host #mod-ivault-now, html.l1-theme .mod-wb-host [data-iv-act="restore"] {',
            '  background: var(--l1-active-btn) !important; border: 1px solid var(--l1-bronze-hi) !important; color: var(--l1-gold-bright) !important;',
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
            '  border-radius: 2px !important;',
            '}',

            /* Phase 2：原版脈絡整合元件（冒險地圖討伐鈕、登入討伐鈕、助手徽章、次導覽列、倉庫捷徑） */
            'html.l1-theme #mod-inline-rpg-btn, html.l1-theme #mod-login-rpg-btn {',
            '  background: var(--l1-active-btn) !important; border: 1px solid var(--l1-bronze-hi) !important;',
            '  border-radius: 2px !important; color: var(--l1-gold-bright) !important;',
            '  text-shadow: 0 1px 2px #000 !important;',
            '  box-shadow: inset 0 1px 0 rgba(237,214,160,0.18), 0 2px 6px rgba(0,0,0,0.8) !important;',
            '}',
            'html.l1-theme #mod-inline-rpg-btn:hover, html.l1-theme #mod-login-rpg-btn:hover {',
            '  background: linear-gradient(180deg, #745531 0%, #4d371e 100%) !important; border-color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #mod-assist-badge, html.l1-theme #mod-assist-badge-m, html.l1-theme #mod-wh-sidebyside-btn {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid var(--l1-bronze-mid) !important;',
            '  border-radius: 2px !important; color: var(--l1-gold-bright) !important;',
            '}',
            'html.l1-theme #mod-assist-badge[data-level="high"], html.l1-theme #mod-assist-badge-m[data-level="high"] {',
            '  background: var(--l1-crimson-btn) !important; border-color: #d97706 !important; color: #fde8c8 !important;',
            '}',
            'html.l1-theme #mod-assist-badge[data-level="medium"], html.l1-theme #mod-assist-badge-m[data-level="medium"] {',
            '  border-color: var(--l1-gold-bright) !important; box-shadow: 0 0 6px rgba(237,214,160,0.35) !important;',
            '}',
            'html.l1-theme #mod-right-subbar {',
            '  background: linear-gradient(180deg, #1b1713 0%, #100d0a 100%) !important;',
            '  border: 1px solid var(--l1-bronze-mid) !important; border-radius: 2px !important;',
            '}',
            'html.l1-theme #mod-right-subbar .mod-subtab-btn {',
            '  background: var(--l1-iron-btn) !important; border: 1px solid #5c4329 !important;',
            '  border-radius: 2px !important; color: var(--l1-ink-muted) !important;',
            '}',
            'html.l1-theme #mod-right-subbar .mod-subtab-btn:hover { border-color: var(--l1-bronze-hi) !important; color: var(--l1-ink) !important; }',
            'html.l1-theme #mod-right-subbar .mod-subtab-btn.is-active {',
            '  background: var(--l1-active-btn) !important; border-color: var(--l1-gold-bright) !important; color: #fff4d6 !important;',
            '}',
            'html.l1-theme #m-afk-navrow button { border-radius: 2px !important; border-color: #5c4329 !important; }',
            'html.l1-theme #mod-stat-tip {',
            '  background: #120f0c !important; border: 1px solid var(--l1-bronze-hi) !important;',
            '  border-radius: 2px !important; color: var(--l1-ink) !important;',
            '  box-shadow: 0 8px 24px rgba(0,0,0,0.9) !important;',
            '}',
            'html.l1-theme #mod-sandbox-banner {',
            '  background: linear-gradient(90deg, #2d1222 0%, #4b1d2e 50%, #2d1222 100%) !important;',
            '  border-bottom: 1px solid var(--l1-bronze-hi) !important; color: var(--l1-gold-bright) !important;',
            '}',

            /* 全站統一「紅底鉚釘金框關閉鈕」（對齊 武器防具道具欄位.png 右上角關閉鈕） */
            closeBtnSel + ' {',
            '  background: var(--l1-crimson-btn) !important;',
            '  border: 1px solid #b88b52 !important;',
            '  border-radius: 2px !important;',
            '  color: #fde8c8 !important;',
            '  text-shadow: 0 1px 1px #000 !important;',
            '  box-shadow: inset 0 1px 0 rgba(255,215,170,0.25), 0 1px 3px rgba(0,0,0,0.85) !important;',
            '}',
            closeBtnSel.split(', ').map(function (s) { return s + ':hover'; }).join(', ') + ' {',
            '  background: var(--l1-crimson-btn-hover) !important; border-color: var(--l1-gold-bright) !important;',
            '}'
        ].join('\n');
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
        return true;
    }

    function removeTheme(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !d.documentElement) return false;
        d.documentElement.classList.remove(ROOT_CLASS);
        var st = d.getElementById(STYLE_ID);
        if (st && st.parentNode) st.parentNode.removeChild(st);
        return true;
    }

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        if (isEnabled()) {
            applyTheme(document);
        } else {
            removeTheme(document);
        }
    }

    return {
        TOGGLE_ID: TOGGLE_ID,
        STYLE_ID: STYLE_ID,
        ROOT_CLASS: ROOT_CLASS,
        isEnabled: isEnabled,
        buildThemeCss: buildThemeCss,
        applyTheme: applyTheme,
        removeTheme: removeTheme
    };
});
