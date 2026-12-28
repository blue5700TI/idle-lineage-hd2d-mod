/**
 * ui/mobile-compact.js — v4.0 M3.2 單一手機相容控制器
 *
 * 整併原 10 支零碎手機補丁：
 *   afk-mobile / afk-backnav / afk-battlehud / afk-mapbar / afk-nozoom /
 *   afk-statusicon / afk-petui / afk-battlebuffs / afk-skillbar / afk-touchtip
 *
 * - 頂部統一定義純函式裝置判準 L1_DEVICE（isMobileViewport / shouldUseDesktopClient），
 *   與 ui/l1-window-manager.js 100% 鏡像互斥（平板直拿 820x1180 與手機橫拿絕不雙殼互踩）。
 * - 完整保留 10 個子模組原本的 AFK_TOGGLES 獨立逃生門與 window.__afkm 相容介面。
 * - 原 afk-statusicon / afk-petui 純 CSS 已收歸 styles/mobile-compact.css（以 html.l1-mc-* 控管）。
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.L1_DEVICE = api.device;
            root.L1_MOBILE_COMPACT = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mobile-compact] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var MOBILE_UA_RE = /Android|iPhone|iPad|iPod|Mobile/i;
    var DESKTOP_MIN_W = 769;
    var MOBILE_MAX_W = 820;
    var DESKTOP_FORCE_W = 1024;

    function isMobileViewport(env) {
        try {
            var w, coarse, ua;
            if (env && typeof env === 'object') {
                w = Number(env.width) || 0;
                coarse = !!env.coarsePointer;
                ua = String(env.userAgent || '');
            } else if (typeof window !== 'undefined') {
                w = window.innerWidth || 9999;
                coarse = !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
                ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
            } else {
                return false;
            }
            var isMobileUa = MOBILE_UA_RE.test(ua);
            if (w >= DESKTOP_FORCE_W && !isMobileUa) return false;
            return coarse || isMobileUa || w <= MOBILE_MAX_W;
        } catch (e) {
            return false;
        }
    }

    function shouldUseDesktopClient(env) {
        env = env || {};
        if (env.shellOff) return false;
        var w = Number(env.width) || 0;
        if (w < DESKTOP_MIN_W) return false;
        return !isMobileViewport(env);
    }

    var deviceApi = {
        DESKTOP_MIN_W: DESKTOP_MIN_W,
        MOBILE_MAX_W: MOBILE_MAX_W,
        DESKTOP_FORCE_W: DESKTOP_FORCE_W,
        isMobileViewport: isMobileViewport,
        shouldUseDesktopClient: shouldUseDesktopClient
    };

    var SUBMODULES = [
        'mobile', 'backnav', 'battlehud', 'mapbar', 'nozoom',
        'statusicon', 'petui', 'battlebuffs', 'skillbar', 'touchtip'
    ];

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        try {
            if (window.AFK_TOGGLES) {
                AFK_TOGGLES.register({
                    id: 'statusicon', name: '手機狀態圖示縮小', group: '遊戲介面', def: true,
                    desc: '手機上的狀態圖示縮成一半，不會蓋住戰鬥畫面'
                });
            }
            if (!window.AFK_TOGGLES || AFK_TOGGLES.enabled('statusicon')) {
                document.documentElement.classList.add('l1-mc-statusicon');
                console.log('[AFK-statusicon] hooks OK — 手機狀態圖示 28→14px（原生 CSS）。');
            }
        } catch (e) {}

        try {
            if (!window.AFK_TOGGLES || AFK_TOGGLES.enabled('petui')) {
                document.documentElement.classList.add('l1-mc-petui');
                var _petInit = function () {
                    if (typeof renderPetStorageNPC === 'function') {
                        console.log('[AFK-petui] hooks OK — 手機寵物保管面板已改成兩排版面（原生 CSS）。');
                    }
                };
                if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _petInit, { once: true });
                else _petInit();
            }
        } catch (e) {}

    // ── [M3.2 整併區段：afk-mobile.js] ─────────────────────────────────────
    try {
/**
 * afk-mobile.js — 手機薄殼（2026-07 重寫）
 *
 * 背景：上游 v3.5 手機版面已改成「流動式」——#app-stage 由 CSS position:fixed;inset:0 填滿視窗、
 *   內層三欄 flex 隨視窗自然縮成單欄。手機版面「內部」直接用上游原版，不再覆寫（舊版整包覆寫會與
 *   上游新 app-stage 打架、把版面弄爛）。
 *
 * 這支只做兩件「外殼」層的事，不動版面結構：
 *   1. 手機幾何下的彈窗/浮動窗讓位（頂端讓開橫幅、底部讓開自製導覽列）。
 *      🚨 橫幅量測與「主畫面讓位」已搬去 afk-banner.js（基礎設施、不可被關）——本支是可被玩家關掉的
 *      外掛，讓位跟著它一起消失會讓平板玩家(關掉手機版面換三欄)整個頂端被橫幅蓋住（2026-07-23 回報）。
 *      本支只讀 --orig-bar-h / AFK_BANNER，不再自己量。
 *   2. 提供 window.__afkm.isMobile（afk-offline 等沿用）。
 */
(function () {
    'use strict';
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('mobile')) return;   // 🎚️ 外掛開關

    // ⚠ ui/l1-window-manager.js 的 shouldUseDesktopClient(桌機全螢幕客戶端殼)是這條判準的鏡像:
    //   改這裡就要一起改那裡,否則平板/手機橫拿會兩套版面同時套上(smoke 會擋)。
    function detectMobile() { return isMobileViewport(); }

    // 上游全螢幕彈窗/浮動窗的「安全區」讓位：頂端讓開橫幅(--orig-bar-h)、底部讓開底部導覽(--m-nav-h)。
    //   --orig-bar-h 由 afk-banner 量測寫入、--m-nav-h 由本外掛量測寫入(無橫幅/無導覽時為 0px → 規則等同不動)，公式一律：
    //   可用高度 = 100dvh - var(--orig-bar-h) - var(--m-nav-h)。新的被蓋案例優先併進下面 ①~④ 的清單，別另立公式。
    // 上游手機版把彈窗分兩型(css/style.css 手機 media query)：
    //   A. 頂端錨定 top:8px + height:calc(100dvh-16px) 的浮動窗(倉庫/道具詳情/城鎮互動)
    //   B. flex 置中容器 + 內卡 max-height:calc(100dvh-16px)(自動賣出/各圖鑑/收藏/潘朵拉寶箱…)
    //   兩型的 100dvh 都不知道橫幅與導覽 → A 型改 top/height，B 型改容器 padding + 內卡 max-height。
    //   ⚠ B 型光改容器 padding 不夠：內卡比 padding 後的剩餘空間高時，flex 置中會「上下均分溢出」，
    //     頂端照樣鑽進橫幅底下(自動賣出規則的標題/Close 被蓋就是這樣來的)——必須同時壓內卡 max-height。
    // 彈窗清單直接內建維護（M3.3 已移除 afk-banner.js），若外部有掛載 AFK_BANNER 則優先沿用。
    var DEFAULT_MODAL_HOSTS = '#autosell-rule-modal, #autosell-preview-modal, #poly-modal, #osiris-box-modal, #summon-select-overlay, #pet-evo-overlay, #pet-gear-overlay, #card-book, #equip-book, #misc-book, #relic-book, #collection-panel, #offline-reward-modal';
    var DEFAULT_MODAL_BOXES = '#autosell-rule-modal .as-box, #autosell-preview-modal > div, #poly-modal > div, #osiris-box-modal > div, #summon-select-overlay > div, #pet-evo-overlay > div, #pet-gear-overlay > div, #card-book > div, #equip-book > div, #misc-book > div, #relic-book > div, #collection-panel > div, #offline-reward-modal > div';
    var MODAL_HOSTS = (window.AFK_BANNER && AFK_BANNER.MODAL_HOSTS) || DEFAULT_MODAL_HOSTS;
    var MODAL_BOXES = (window.AFK_BANNER && AFK_BANNER.MODAL_BOXES) || DEFAULT_MODAL_BOXES;
    // 上游 css/style.css「手機版面」那條 media query 的原文條件。凡是要覆寫上游手機規則的，都必須包進同一條——
    //   本檔 detectMobile() 只要 pointer:coarse 就算手機，範圍比它大(觸控平板在我們眼中是手機、在上游眼中是桌機)，
    //   裸寫 body.m-mobile 會讓平板拿到「我們的手機規則 + 上游的桌機幾何」的混搭版。
    var MOBILE_GEOM_MQ = '(max-width: 768px), (max-height: 520px) and (pointer: coarse)';
    var _styleInjected = false;
    function ensureOffsetStyle() {
        if (_styleInjected) return; _styleInjected = true;
        var st = document.createElement('style');
        st.id = 'afk-mobile-bar-offset';
        // 主畫面(#app-stage/#creation-screen/#game-screen)的橫幅讓位在 afk-banner，這裡只補手機幾何專屬的部分。
        st.textContent =
            // 🆕 卡片式選角面板 #load-select-panel(手機)本身 position:absolute;inset:0;overflow:auto;min-height:100dvh，
            //   但它在被橫幅讓位縮短的 #creation-screen 內 → min-height:100dvh 比容器高 → creation-screen 也被迫捲，
            //   兩層巢狀捲動打架＝滾一下就卡住(使用者回報)。把它的 min-height 改成剛好=讓位後可視高度 → 只剩它單層捲。
            'body.m-mobile #load-select-panel:not(.hidden){ min-height: calc(100dvh - var(--orig-bar-h, 0px)) !important; overscroll-behavior: contain !important; }\n'
            // 選角面板顯示時，讓外層 #creation-screen 完全不捲(它自己會捲)→ 只剩 panel 單層捲，不再兩層打架卡住。
            + 'body.m-mobile #creation-screen:has(#load-select-panel:not(.hidden)){ overflow: hidden !important; }\n'
            //   ① 置中類 Tailwind modal(.fixed.inset-0·flex 置中)：padding 把置中內容夾進安全區(遊戲畫面容器用 id 非這組 class，不受影響)。
            + 'body.m-mobile .fixed.inset-0{ padding-top: var(--orig-bar-h, 0px); padding-bottom: var(--m-nav-h, 0px); }\n'
            //   ② A 型·頂端錨定的浮動窗(倉庫/道具詳情/黑市·NPC)：核心手機把它們釘 top:8px + 100dvh 高、無視橫幅與導覽
            //      (這幾個 z-index 都低於 #m-nav → 底段整條被導覽蓋住、內層捲到底也看不到)。
            //      ⚠ 核心是 #id !important 規則，:is(.class) 特異度壓不過(倉庫踩過)，必須用「實際 id」選擇器才蓋得掉。
            //      🚨 必須跟上游「手機幾何」同一條 media query：這三個窗的 top:8px/transform:none 是上游寫在
            //      (max-width:768px),(max-height:520px) and (pointer:coarse) 裡的。而本檔的 detectMobile() 只要
            //      pointer:coarse 就算手機 → 平板(寬 > 768 的觸控裝置)會拿到「我們的 top:8px」卻沒有上游的
            //      transform:none，殘留的 translate(-50%,-50%) 把整個視窗往上推半個身高(實測 top 到 -211~-489，
            //      上半截整個跑出畫面)。加上這層 media query，寬螢幕就乖乖走下面的桌機幾何。
            + '@media ' + MOBILE_GEOM_MQ + '{\n'
            + '  body.m-mobile #warehouse-window-frame, body.m-mobile #item-modal:not(.hidden), body.m-mobile #town-interaction-container:not(.hidden){ top: calc(8px + var(--orig-bar-h, 0px)) !important; height: calc(100dvh - 16px - var(--orig-bar-h, 0px) - var(--m-nav-h, 0px)) !important; }\n'
            + '}\n'
            + 'body.m-mobile #town-interaction-container:not(.hidden){ max-height: calc(100dvh - var(--orig-bar-h, 0px) - var(--m-nav-h, 0px) - 24px) !important; }\n'
            //   ③ B 型·置中彈窗容器(含內聯 position:fixed 與 .fixed.inset-0 兩種都有的)：padding 夾安全區 + 內卡壓 max-height。
            + 'body.m-mobile :is(' + MODAL_HOSTS + '){ padding-top: calc(var(--orig-bar-h, 0px) + 8px) !important; padding-bottom: calc(var(--m-nav-h, 0px) + 8px) !important; }\n'
            + 'body.m-mobile :is(' + MODAL_BOXES + '){ max-height: calc(100dvh - var(--orig-bar-h, 0px) - var(--m-nav-h, 0px) - 16px) !important; }\n'
            //   ④ transform 置中的裝備視窗「獨立模式」：中心對齊安全區中線、封頂高度。
            //      ⚠ 必須排除嵌入模式(.equipment-window-embedded·js/19 init 就掛上、現行永遠嵌入)：嵌入時 frame 由 JS 內聯
            //        top:0 對齊 host，這裡的 top !important 會壓過內聯值把 12 格整個往下推出安全區(踩過)。
            + 'body.m-mobile #equipment-window:not(.equipment-window-embedded) .equipment-window-frame{ top: calc(50% + var(--orig-bar-h, 0px) / 2 - var(--m-nav-h, 0px) / 2) !important; max-height: calc(100dvh - 16px - var(--orig-bar-h, 0px) - var(--m-nav-h, 0px)) !important; }\n'
            //   ④' 桌機/平板幾何(寬 ≥769 且高 ≥521)的彈窗讓位在 afk-banner.js——那組不可隨本外掛被關掉。
            //      ③④ 只掛 body.m-mobile，是手機幾何專屬。
            //   ⑤ 右欄分頁(統計/道具/收藏…)：核心手機把 #tab-content-panel 設固定高+內層 overflow-auto，與外層 #game-screen 捲動疊成「雙捲軸」。
            //      讓分頁內容順流展開→只由 #game-screen 單層捲動(與 左/中 欄一致)；黏頂的 #mobile-vitals/分頁列照舊固定。
            //      ⚠ 必須排除 .equipment-panel-host：「裝備」分頁是核心的「嵌入式裝備視窗」(js/19)——#equipment-window 以
            //        position:fixed 蓋在 #tab-content-panel 的視窗座標上，依賴 host 有明確高度(--equipment-panel-height)。
            //        這條 auto 高度與那條同特異度、本檔較晚載入會蓋掉它 → host 塌掉、12 格裝備框整個錯位(踩過)。
            //      🚨 整組必須跟上游「手機幾何」同一條 media query：這裡把分頁攤平、交給 #game-screen 單層捲，
            //        而 #game-screen 的 overflow-y:auto 是上游寫在該 media query 裡的。平板(觸控·寬>768)在
            //        detectMobile() 眼中是手機、在上游眼中是桌機 → 內層被這裡關掉捲動、外層又還是不捲的桌機三欄，
            //        兩層都不捲＝道具/防具/設定分頁超出的部分永遠看不到也滑不到(2026-07-25 平板玩家回報)。
            + '@media ' + MOBILE_GEOM_MQ + '{\n'
            + '  body.m-mobile #tab-content-panel:not(.equipment-panel-host){ height: auto !important; min-height: 0 !important; overflow: visible !important; }\n'
            + '  body.m-mobile #tab-content-panel:not(.equipment-panel-host) > .ability-window-tab, body.m-mobile #tab-content-panel:not(.equipment-panel-host) > [id^="tab-"]{ height: auto !important; overflow: visible !important; }\n'
            //      ⚠ 背包條列式(afk-invlist)把 .classic-inventory-viewport 設成自己的捲動容器(overflow:auto+overscroll contain),
            //        分頁流式化後它 height 撐開、沒東西可捲 → 手勢在它身上被 contain 擋死、不鏈給 #game-screen=整頁滑不動。
            //        手機流式下退回普通元素,由 #game-screen 單層捲動(桌機/平板不受影響,invlist 原規則照舊)。
            //        touch-action 用 manipulation 不用 auto:捲動權限跟 auto 一樣,但這裡帶 !important,寫 auto 會把
            //        afk-nozoom 的「不雙擊放大」在背包整片打回來(玩家連點道具時整頁被放大)。
            + '  body.m-mobile #tab-content-panel:not(.equipment-panel-host) .classic-inventory-shell{ height: auto !important; }\n'
            + '  body.m-mobile #tab-content-panel:not(.equipment-panel-host) .classic-inventory-viewport{ height: auto !important; overflow: visible !important; overscroll-behavior: auto !important; touch-action: manipulation !important; }\n'
            + '}\n'
            //   ⑥ 內層捲動區的 iOS 觸控三件套：溢出量小時沒有這組會「滑不動」(觸控被外層吃掉·afk-invlist 踩過同一雷)；
            //      overscroll-behavior:contain 同時擋「捲到底把後面的遊戲畫面一起帶著捲」的連鎖(雙層捲軸打架)。
            + 'body.m-mobile :is(.classic-skill-grid-scroll, #warehouse-window-content, #interaction-content, .as-box, #combat-log, #sys-log, #card-book-body, #equip-book-body, #misc-book-body, #relic-book-body, #modal-compare, #item-modal > div:not(#modal-compare)){ -webkit-overflow-scrolling: touch; touch-action: pan-y pinch-zoom; overscroll-behavior: contain; }\n'
            //      ⚠ 一定要帶 pinch-zoom:只寫 pan-y 會連「兩指捏合縮放」一起關掉(捏合被算在 touch-action 的許可清單裡),
            //        玩家在倉庫/裝備比對裡放大不了(回報過)。要擋的只是單指原生捲動打架,不是縮放。
            //   ⑥b 道具視窗說明文字:卡片是 .panel(flex 直欄),上游手機 CSS 給 #modal-item-desc 設 min-height:0
            //      = 允許縮到比內容矮 → 文字被壓扁溢出畫在按鈕底下(裝備比對開啟時最明顯)。鎖 flex-shrink,
            //      內容撐開改由外層卡片(上游 overflow-y:auto)捲動。寫這裡不動上游 css,同步原版也不會丟。
            + 'body.m-mobile #modal-item-desc{ flex: 0 0 auto !important; }\n'
            //   ⑦ 嵌入式裝備視窗:body 層級 fixed 圖層,原生捲動鏈走 DOM 祖先碰不到 #game-screen(手指拖 12 格區=划不動)。
            //      touch-action:none 關掉原生捲動(免 iOS 對 body 橡皮筋),垂直拖曳由 bindEquipTouchScroll 轉發給 #game-screen。
            + 'body.m-mobile #equipment-window.equipment-window-embedded:not(.hidden){ touch-action: pinch-zoom; }\n'
            //   ⑦b 上游 floating-ui.css 給裝備框/倉庫框寫死 touch-action:none(桌機用來讓滑鼠拖曳視窗不被瀏覽器搶手勢)。
            //      祖先只要有一層不允許捏合,整個子樹就縮放不了 → 手機在倉庫裡怎麼捏都沒反應。改成 pinch-zoom:
            //      單指原生捲動照舊關著(拖曳視窗邏輯不受影響),只把兩指縮放放行。
            + 'body.m-mobile :is(.equipment-window-frame, .warehouse-window-frame){ touch-action: pinch-zoom !important; }\n'
            // 登入頁：上游用「絕對定位藝術舞台」——#main-menu(top:31%) 與 #login-meta-layer(版權·pin bottom:4%) 各自絕對定位。
            //   我方往 #main-menu 注入了掉落查詢/小百科/外掛框後它變很高 → 蓋到底部版權層(文字重疊·使用者回報)。
            //   手機改成「流式堆疊」(DOM 序 title→menu→meta 自然由上而下排)，不再重疊；藝術背景圖 absolute inset:0 照樣鋪滿。
            + 'body.m-mobile #login-art-stage{ height:auto !important; min-height:100dvh; aspect-ratio:auto !important; display:flex !important; flex-direction:column !important; justify-content:flex-start !important; }\n'
            + 'body.m-mobile #login-title-layer, body.m-mobile #main-menu, body.m-mobile #login-meta-layer{ position:static !important; left:auto !important; right:auto !important; top:auto !important; bottom:auto !important; width:auto !important; transform:none !important; }\n'
            //   標題 margin-top 要讓過左上角的外掛開關鈕(afk-toggles 的 #afk-toggles-entry:top 6px＋高 ~29px,
            //   兩者都在橫幅下方起算)。上游 v3.9 標題變長、置中後左緣伸進那顆鈕底下,14px 會蓋掉第一個字。
            + 'body.m-mobile #login-title-layer{ margin-top:40px; }\n'
            + 'body.m-mobile #login-meta-layer{ margin:10px auto 18px !important; text-align:center; }';
        (document.head || document.documentElement).appendChild(st);
    }

    // 選角畫面（手機直式）：#load-art-stage 是 overflow:hidden 的固定高（1040px）舞台，動作鈕區
    //   #load-action-panel 絕對定位在 top:854px；選到「有角色」的槽時鈕會變成 4 顆全寬（進入/匯出/刪除/返回）
    //   ＝222px 高 → 底端 1076px 超出舞台，最後一顆「返回」被裁掉一截。鈕數隨選中槽狀態變動，
    //   所以用量測撐高（min-height 壓得過 CSS 的 height）而不是寫死一個新高度，上游日後增減鈕也不會再壞。
    var LOAD_STAGE_PAD = 16;                                        // 撐高後留給底部的呼吸空間
    var LOAD_MOBILE_MQ = '(max-width: 600px) and (orientation: portrait)';   // 與 css/style.css 那條手機選角規則同條件
    var _loadMQ = null, _loadRO = null;
    function fitLoadStage() {
        var stage = document.getElementById('load-art-stage');
        var panel = document.getElementById('load-action-panel');
        if (!stage || !panel) return;
        if (!_loadMQ) { try { _loadMQ = matchMedia(LOAD_MOBILE_MQ); } catch (e) { return; } }
        // v5.5.1 起手機直式選角已改為純 Flex 文流（display:flex），由內容自然撐開高度，不再以絕對座標 offsetTop 覆寫 minHeight
        if (!_loadMQ.matches || getComputedStyle(stage).display === 'flex') { stage.style.minHeight = ''; return; }
        stage.style.minHeight = (panel.offsetTop + panel.offsetHeight + LOAD_STAGE_PAD) + 'px';
    }
    function watchLoadStage() {
        var panel = document.getElementById('load-action-panel');
        if (!panel) return;
        fitLoadStage();
        if (_loadRO || typeof ResizeObserver !== 'function') return;
        try { _loadRO = new ResizeObserver(fitLoadStage); _loadRO.observe(panel); } catch (e) {}
    }

    // body.m-mobile：只是「現在是手機」的標記（afk-toast/mobname/diag/skin/training/dograce 靠它做各自的
    //   手機 QoL，如 toast 只手機顯示、怪名換行）。本外掛只設這個 class，不再掛任何版面覆寫 CSS。
    function syncMobileClass() {
        if (!document.body) return;
        document.body.classList.toggle('m-mobile', detectMobile());
    }

    function run() {
        syncMobileClass();
        ensureOffsetStyle();
        watchLoadStage();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();
    window.addEventListener('resize', function () {
        var wasMobile = document.body && document.body.classList.contains('m-mobile');
        syncMobileClass();
        fitLoadStage();
        if (wasMobile === detectMobile()) return;
        // 回桌機前先歸還日誌；進手機則等桌機殼歸還各面板後再搬移。
        if (wasMobile) navTick();
        else requestAnimationFrame(navTick);
    });
    window.addEventListener('pageshow', syncMobileClass);
    try {
        if (typeof matchMedia === 'function') {
            var _mql820 = matchMedia('(max-width: 820px)');
            if (_mql820 && typeof _mql820.addEventListener === 'function') _mql820.addEventListener('change', syncMobileClass);
        }
    } catch (eMql) {}
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(syncMobileClass);

    // ── 底部導覽列 + 浮動日誌（手機外殼）─────────────────────────
    // 上游手機把三欄（#col-left 狀態/隊伍/技能、#col-center 戰鬥/地圖/日誌、#col-right 背包分頁）直向堆疊。
    //   底部導覽一次只顯示一欄；日誌（#log-row 含戰鬥/系統）拆進浮動面板、由「📜 日誌」開關（不佔戰鬥視圖）。
    //   純「顯示/隱藏整欄 + 補滿寬 + 搬日誌」，不動欄「內部」排版 → 與上游版面相容；離開遊戲/桌機一律還原。
    var VIEWS = [
        { id: 'center', label: '⚔️ 戰鬥' },
        { id: 'left', label: '👥 隊伍' },
        { id: 'right', label: '🎒 背包' },
        { id: 'log', label: '📜 日誌' },
        { id: 'logout', label: '🚪 登出' }   // 特判：不是切欄，而是跳確認窗→存檔→回首頁
    ];
    var _navStyled = false;
    function ensureNavStyle() {
        if (_navStyled) return; _navStyled = true;
        var css = [
            'body:not(.m-mobile) #m-nav,body:not(.m-mobile) #m-log-sheet{display:none !important;}',
            'body.m-mobile #m-nav{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:9600;background:#0f172a;border-top:1px solid #334155;padding-bottom:env(safe-area-inset-bottom,0px);}',
            'body.m-mobile #m-nav .m-nav-btn{flex:1;background:transparent;border:none;color:#94a3b8;font-size:12px;font-weight:600;padding:10px 2px;cursor:pointer;}',
            'body.m-mobile #m-nav .m-nav-btn.on{color:#38bdf8;background:rgba(56,189,248,.08);}',
            // 一次只顯示一欄，補滿寬（覆寫上游 col 固定寬）
            'body.m-mobile #col-left,body.m-mobile #col-center,body.m-mobile #col-right{display:none !important;width:100% !important;max-width:none !important;}',
            'body.m-mobile.mview-left #col-left{display:flex !important;}',
            'body.m-mobile.mview-center #col-center{display:flex !important;}',
            'body.m-mobile.mview-right #col-right{display:flex !important;}',
            // 底部讓位：--m-nav-h=導覽實測高度(含 iPhone safe-area 的 env padding；量測見 applyNavH)。
            //   寫死 60px 在實機 iPhone 會不夠(導覽 ~59px + home 條 safe-area ~34px)→ 清單最後一兩列被蓋。
            'body.m-mobile #game-screen{padding-bottom:calc(8px + var(--m-nav-h,0px)) !important;}',
            // 核心補跑進度條釘在畫面底部 18px、z-index 只有 90 → 手機會整條躲在導覽列(9600)底下看不到。
            'body.m-mobile #ff-progress-indicator{bottom:calc(10px + var(--m-nav-h,0px)) !important;}',
            // 浮動日誌面板
            'body.m-mobile #m-log-sheet{display:none;position:fixed;left:0;right:0;bottom:var(--m-nav-h,0px);height:46vh;z-index:9500;background:#0b1222;border-top:2px solid #475569;box-shadow:0 -10px 30px rgba(0,0,0,.6);flex-direction:column;}',
            'body.m-mobile.mlog-open #m-log-sheet{display:flex;}',
            'body.m-mobile #m-log-hd{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid #334155;color:#cbd5e1;font-weight:700;flex:0 0 auto;}',
            'body.m-mobile #m-log-hd button{background:#1e293b;border:1px solid #334155;color:#e2e8f0;border-radius:6px;padding:2px 12px;cursor:pointer;}',
            'body.m-mobile #m-log-body{flex:1;overflow:auto;padding:6px;min-height:0;}',
            'body.m-mobile #m-log-body #log-row{flex-direction:column !important;height:100%;gap:0;}',
            // 像 main：一次只顯示一個日誌（戰鬥/系統），由標題列 ⇆ 切換
            'body.m-mobile #m-log-body #combat-log-panel,body.m-mobile #m-log-body #syslog-panel{height:100% !important;flex:1 1 100% !important;min-height:0;}',
            'body.m-mobile.mlog-sys #m-log-body #combat-log-panel{display:none !important;}',
            'body.m-mobile:not(.mlog-sys) #m-log-body #syslog-panel{display:none !important;}',
            'body.m-mobile #m-log-hd .m-log-sw{background:#1e293b;border:1px solid #334155;color:#7dd3fc;border-radius:6px;padding:2px 10px;margin-right:6px;cursor:pointer;}',
            // 從系統日誌點 NPC 名字彈出的選單（叫賣/嘲諷、擊殺密語）：核心給的 z-index 只有 260/261，
            //   而日誌在手機被搬進 fixed 的 #m-log-sheet(9500) → 選單掛在 body 上、開了卻整個被面板蓋住，
            //   玩家看到「點名字沒反應」；再點一下想試試看，那一下反而觸發核心的 document 關閉器把它關掉。
            //   拉到面板與導覽列之上（仍低於登出遮罩，不會壓到逃生門）。
            'body.m-mobile .wandering-shout-menu,body.m-mobile .wandering-taunt-menu,body.m-mobile .pvp-kill-whisper-menu{z-index:9700 !important;max-height:60vh;overflow-y:auto;}',
            // 登出確認視窗（自製，取代原生 confirm）
            // 容器頂端讓開橫幅、底部讓開自製導覽列(公式同本檔其他彈窗)；內卡再壓 max-height:100%——
            //   只改容器 padding 不夠：內卡比剩餘空間高時 flex 置中會「上下均分溢出」，頂端照樣鑽進橫幅底下。
            //   內卡的 100% 是相對容器「內容框」(已扣掉上面兩者)，不必重寫一次 100dvh 的算式，橫幅高度變了也自動跟上。
            '#m-logout-modal{display:none;position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:99998;background:rgba(2,6,23,0.7);align-items:center;justify-content:center;padding:24px 24px calc(24px + var(--m-nav-h,0px));}',
            '#m-logout-modal.open{display:flex;}',
            '#m-logout-card{display:flex;flex-direction:column;max-height:100%;width:min(520px,94vw);background:#0f172a;border:1px solid #334155;border-radius:12px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.6);}',
            '#m-logout-card>*{flex:none;}',   // 卡片一縮，只准角色清單縮（下面那條 flex:0 1 auto），訊息與按鈕維持原樣
            '#m-logout-msg{color:#e2e8f0;font-size:15px;line-height:1.7;text-align:center;margin-bottom:18px;}',
            // 切換角色清單：兩欄，格數多(16 格)時自己捲，不要把整張卡片撐爆
            '#m-logout-roster-t{color:#94a3b8;font-size:12px;margin-bottom:6px;}',
            '#m-logout-card #m-logout-slots{flex:0 1 auto;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:6px;align-content:start;overflow-y:auto;margin-bottom:16px;padding-bottom:2px;}',
            '#m-logout-hr{border:none;border-top:1px solid #334155;margin:0 0 16px;}',
            '.m-logout-slot{display:flex;align-items:center;gap:6px;min-width:0;background:#1e293b;border:1px solid #334155;border-radius:8px;padding:6px 8px;}',
            '.m-logout-slot-n{flex:1;min-width:0;color:#e2e8f0;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.m-logout-slot-go{flex:none;background:#334155;border:1px solid #475569;color:#cbd5e1;border-radius:6px;padding:3px 9px;font-size:12px;font-family:inherit;cursor:pointer;touch-action:manipulation;}',
            '.m-logout-slot-go:active{background:#475569;}',
            '.m-logout-slot-cur{flex:none;color:#38bdf8;font-size:12px;font-weight:bold;}',
            '#m-logout-btns{display:flex;gap:10px;}',
            '#m-logout-btns button{flex:1;padding:11px;border-radius:8px;font-size:15px;font-weight:bold;cursor:pointer;font-family:inherit;border:1px solid #334155;touch-action:manipulation;}',
            '#m-logout-cancel{background:#1e293b;color:#cbd5e1;}',
            '#m-logout-cancel:active{background:#334155;}',
            '#m-logout-ok{background:#b45309;color:#fff;border-color:#d97706;}',
            '#m-logout-ok:active{background:#92400e;}',
            // 登出遮罩：按確定後立刻蓋住，撐過 reload 重開機那幾秒
            '#m-logout-overlay{position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:100000;background:#020617;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;}',
            '#m-logout-overlay-spin{width:38px;height:38px;border:3px solid #334155;border-top-color:#f59e0b;border-radius:50%;animation:m-logout-spin 0.8s linear infinite;}',
            '#m-logout-overlay-txt{color:#e2e8f0;font-size:15px;letter-spacing:0.5px;}',
            '@keyframes m-logout-spin{to{transform:rotate(360deg);}}'
        ].join('\n');
        var st = document.createElement('style'); st.id = 'afk-mobile-nav-style'; st.textContent = css;
        (document.head || document.documentElement).appendChild(st);
    }

    // 浮動日誌：把 #log-row 搬進面板（記原始父層供還原）
    var _logHome = null;
    function ensureLogSheet() {
        var sheet = document.getElementById('m-log-sheet');
        if (!sheet) {
            sheet = document.createElement('div'); sheet.id = 'm-log-sheet';
            sheet.innerHTML = '<div id="m-log-hd"><span id="m-log-title">📜 戰鬥／系統日誌</span><span style="display:flex;align-items:center;"><button type="button" class="m-log-sw">⇆ 切換</button><button type="button" id="m-log-close">✕ 關閉</button></span></div><div id="m-log-body"></div>';
            document.body.appendChild(sheet);
            sheet.querySelector('#m-log-close').addEventListener('click', closeLog);
            sheet.querySelector('.m-log-sw').addEventListener('click', switchLog);
        }
        return sheet;
    }
    function moveLogToSheet() {
        var row = document.getElementById('log-row'); if (!row) return;
        var body = ensureLogSheet().querySelector('#m-log-body');
        if (row.parentNode !== body) { if (!_logHome) _logHome = row.parentNode; body.appendChild(row); }
    }
    function restoreLog() {
        var row = document.getElementById('log-row');
        if (row && _logHome && row.parentNode !== _logHome) _logHome.appendChild(row);
        var sheet = document.getElementById('m-log-sheet'); if (sheet) sheet.remove();
        document.body.classList.remove('mlog-open');
    }
    // ⚠ #syslog-panel 的 id 是歷史遺留名，實際內容是「世界頻道」(上游 v3.6.50 起)；
    //   真正的系統日誌 #sys-log 在 #combat-log-panel 內、由核心 switchLogTab('sys') 切換。
    //   故手機 ⇆ 切換＝在「戰鬥/系統日誌面板」與「世界頻道」之間切，標題要照這個對應。
    function setLogTitle() {
        var t = document.getElementById('m-log-title'); if (!t) return;
        t.textContent = document.body.classList.contains('mlog-sys') ? '🌐 世界頻道' : '📜 戰鬥／系統日誌';
    }
    function switchLog() {
        document.body.classList.toggle('mlog-sys');
        setLogTitle();
    }
    function openLog() { moveLogToSheet(); document.body.classList.add('mlog-open'); updateNavActive(); }
    function closeLog() { document.body.classList.remove('mlog-open'); updateNavActive(); }
    function toggleLog() { if (document.body.classList.contains('mlog-open')) closeLog(); else openLog(); }

    // --- 登出回首頁：自製確認窗（不用原生 confirm，iOS Safari 會抑制）→ 存檔 → 記離線錨點 → reload ---
    function doLogout() {
        var m = document.getElementById('m-logout-modal') || buildLogoutModal();
        renderLogoutRoster();   // 每次打開都重讀：別的分頁改過名字/刪過角色時不要顯示舊的
        m.classList.add('open');
    }
    function buildLogoutModal() {
        var m = document.createElement('div');
        m.id = 'm-logout-modal';
        m.innerHTML =
            '<div id="m-logout-card">' +
            '<div id="m-logout-roster-t">切換角色</div>' +
            '<div id="m-logout-slots"></div>' +
            '<hr id="m-logout-hr">' +
            '<div id="m-logout-msg">回首頁前會<b>自動幫你存檔</b>，進度不會遺失。<br>登出後會開始離線掛機（上限 24 小時）。<br>確定回首頁？</div>' +
            '<div id="m-logout-btns"><button id="m-logout-cancel" type="button">取消</button><button id="m-logout-ok" type="button">確定回首頁</button></div>' +
            '</div>';
        document.body.appendChild(m);
        function close() { m.classList.remove('open'); }
        m.addEventListener('click', function (e) { if (e.target === m) close(); });
        m.querySelector('#m-logout-cancel').addEventListener('click', close);
        m.querySelector('#m-logout-ok').addEventListener('click', function () {
            try { if (typeof window.saveGame === 'function') window.saveGame(); } catch (e) {}   // 先存當前進度（漏掉上次自動存檔後的收益）
            try { if (window.__afk && window.__afk.stamp) window.__afk.stamp(); } catch (e) {}   // 存完蓋錨點：存檔時間=離線起算時間
            showLogoutOverlay();   // 立刻蓋遮罩：reload 重開機那幾秒別看到殘留戰鬥畫面
            requestAnimationFrame(function () { requestAnimationFrame(function () { try { location.reload(); } catch (e) {} }); });
        });
        return m;
    }
    function showLogoutOverlay(msg) {
        if (document.getElementById('m-logout-overlay')) return;
        var o = document.createElement('div');
        o.id = 'm-logout-overlay';
        o.innerHTML = '<div id="m-logout-overlay-spin"></div><div id="m-logout-overlay-txt"></div>';
        o.querySelector('#m-logout-overlay-txt').textContent = msg || '已自動存檔，正在回首頁…';
        document.body.appendChild(o);
    }
    // 回首頁那條走 reload、遮罩隨頁面一起消失；換角沒有重整，做完要自己收掉。
    function hideLogoutOverlay() {
        var o = document.getElementById('m-logout-overlay'); if (o) o.remove();
    }

    // --- 登出窗裡的「切換角色」清單 ---------------------------------------
    //   只列「有角色」的存檔位：這個窗唯一能做的事是跳到別隻，空格子在這裡不能創角也不能匯入＝純佔位，
    //   手機上還會把下面的確認鈕擠下去。掃描範圍一律走 SAVE_SLOT_MAX（跟「選角 16 格分頁」那支開關無關——
    //   有角色就列得出來，才不會有「某隻角色哪裡都進不去」的狀況）。
    //   名稱（未命名顯示職業）＋切換鈕；目前這隻標「目前」；名稱過長由 CSS 省略號處理。
    //   除了自己以外沒有別隻時，整段（標題／清單／分隔線）都不顯示，登出窗回到單純的確認窗。
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    // 離線結算/補跑進行中＝不可換角：那兩支迴圈都是非同步的（做一段就讓出主執行緒），中途把 currentSlot／
    //   player 換掉，剩下的 tick 與錨點推進就會算到新角色頭上（實測會把上一隻的結算進度寫進新角色的
    //   afk_ts_<slot>）。結算幾秒就結束，等它跑完再換即可；玩家也可用結算畫面的「長按放棄」提早結束。
    function settling() {
        try { if (window.__afk && typeof __afk.busy === 'function' && __afk.busy()) return true; } catch (e) {}
        try { if (typeof catchupActive === 'function' && catchupActive()) return true; } catch (e) {}
        return false;
    }
    // 上游沒有「存檔位數量」這種常數（選角畫面把 2 頁 × 每頁 4 格寫死在 js/13），
    //   SAVE_SLOT_MAX=16 是我方核心補丁加的；讀不到就退回上游的 8。
    var UPSTREAM_SLOT_MAX = 8;
    function slotMax() { return (typeof SAVE_SLOT_MAX !== 'undefined') ? SAVE_SLOT_MAX : UPSTREAM_SLOT_MAX; }
    function showRoster(show, box, t, hr) {
        box.style.display = show ? '' : 'none';
        if (t) t.style.display = show ? '' : 'none';
        if (hr) hr.style.display = show ? '' : 'none';
    }
    function renderLogoutRoster() {
        var box = document.getElementById('m-logout-slots'), t = document.getElementById('m-logout-roster-t'), hr = document.getElementById('m-logout-hr');
        if (!box) return;
        if (typeof slotSummary !== 'function') {   // 核心沒這支就整段不顯示（優雅降級，登出本身照常）
            showRoster(false, box, t, hr);
            return;
        }
        var cur = (typeof currentSlot !== 'undefined') ? String(currentSlot) : '', html = '', n, sum, nm, others = 0;
        var busy = settling();   // 結算中：不給切換鈕（按了也不會動＝當作壞掉），改在標題講原因
        for (n = 1; n <= slotMax(); n++) {
            sum = null;
            try { sum = slotSummary(n); } catch (e) { sum = null; }
            if (!sum) continue;   // 空格子不列
            nm = esc(sum.name || sum.cls || ('存檔 ' + n));
            if (String(n) !== cur) others++;
            html += '<div class="m-logout-slot"><span class="m-logout-slot-n" title="' + nm + '">' + nm + '</span>' +
                (String(n) === cur ? '<span class="m-logout-slot-cur">目前</span>'
                    : (busy ? '' : '<button type="button" class="m-logout-slot-go" data-slot="' + n + '">切換</button>')) + '</div>';
        }
        showRoster(others > 0, box, t, hr);   // 只有自己一隻＝沒得切，整段收掉
        if (!others) { box.innerHTML = ''; return; }
        if (t) t.textContent = busy ? '切換角色（離線結算中，結束後才能切換）' : '切換角色';
        box.innerHTML = html;
        box.querySelectorAll('.m-logout-slot-go').forEach(function (b) {
            b.addEventListener('click', function () { switchToSlot(parseInt(b.getAttribute('data-slot'), 10)); });
        });
    }

    // 換角＝就地「存檔→蓋離線錨點→換 currentSlot→loadGame()」，跟首頁選角按「進入遊戲」
    // （核心 loadEnterSelected）走的是同一條路，中間不重整。
    //   核心對重入是安全的：startGameTimers() 先清掉舊計時器再註冊、loadGame 開頭會把上一角色的寵物進度
    //   flush 進共用桶。實測連換 24 次（每次都跑一輪離線結算）：JS heap 從 10MB 爬到約 21.5MB 後打平、
    //   不再成長，活著的 interval 恆為 27，tick 速率全程 29~31/3s（＝不是漏，是兩隻角色與各種快取的穩態）。
    //   ⚠ 舊版走「sessionStorage 記一格 → location.reload → 重整後計時器接手載入」，重整途中任何一環
    //   （鍵被別人消掉、那格當下讀不到摘要）都只會安靜地停在首頁，玩家看到的就是「按了只是回首頁」。
    function switchToSlot(n) {
        if (!(n > 0) || typeof window.loadGame !== 'function') return;
        var ok = false;
        try { ok = (typeof slotSummary === 'function') && !!slotSummary(n); } catch (e) { ok = false; }
        if (!ok) { renderLogoutRoster(); return; }   // 那格已沒角色（別的分頁刪掉了）→ 重畫清單，不硬闖
        // 🚨 沒載入角色時絕不往下走：下面每一步都會寫存檔，在「未載入/currentSlot 不是預期那格」跑等於蓋掉別人的檔
        if (typeof player === 'undefined' || !player || !player.cls) return;
        if (settling()) { renderLogoutRoster(); return; }   // 離線結算中不給換（原因見 settling()）
        var m = document.getElementById('m-logout-modal'); if (m) m.classList.remove('open');
        showLogoutOverlay('已自動存檔，正在切換角色…');   // 下面是同步的、會卡住一下 → 先讓遮罩畫出來
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                // ⚠ 蓋離線錨點必須排在最前面：stamp 看到 game-screen 被藏起來就會放棄（returnToCharacterSelect 會藏），
                //   而 currentSlot 此時還是舊的＝錨點正好記在「要離開的這隻」身上。
                try { if (window.__afk && window.__afk.stamp) window.__afk.stamp(); } catch (e) {}
                // 走核心自己的「離開角色」流程：最終存檔（帶 player.cls 守衛）＋停計時器＋取消進行中的離線補跑
                //   ＋清 VFX ＋釋放多分頁角色佔用。自己土法只呼叫 saveGame 的話，上面這些殘留會跟著帶進下一隻。
                var left = false;
                try { left = (typeof returnToCharacterSelect === 'function') && returnToCharacterSelect(); } catch (e) {}
                if (!left) { try { if (typeof window.saveGame === 'function') window.saveGame(); } catch (e) {} }   // 後備：上游拿掉那支時至少要存到檔
                try { currentSlot = n; window.loadGame(); } catch (e) { try { console.warn('[AFK-mobile] 換角載入失敗', e); } catch (e2) {} }
                hideLogoutOverlay();
            });
        });
    }

    function setView(id) {
        if (document.body.classList.contains('mlog-open')) closeLog();   // 切欄一併收日誌
        document.body.classList.remove('mview-left', 'mview-center', 'mview-right');
        document.body.classList.add('mview-' + id);
        updateNavActive();
    }
    function currentView() { var m = document.body.className.match(/mview-(left|center|right)/); return m ? m[1] : null; }
    function updateNavActive() {
        var nav = document.getElementById('m-nav'); if (!nav) return;
        var view = currentView(), logOpen = document.body.classList.contains('mlog-open');
        var btns = nav.querySelectorAll('.m-nav-btn');
        for (var i = 0; i < btns.length; i++) {
            var id = btns[i].getAttribute('data-view');
            btns[i].classList.toggle('on', id === 'log' ? logOpen : (!logOpen && id === view));
        }
    }
    // --m-nav-h：底部導覽實際佔高(含 safe-area padding)。無導覽(桌機/首頁)時 0 → 讓位規則自動失效。
    function applyNavH() {
        var nav = document.getElementById('m-nav');
        var h = 0;
        if (nav && document.body.classList.contains('m-mobile')) {
            try { h = Math.ceil(nav.getBoundingClientRect().height); } catch (e) {}
        }
        document.documentElement.style.setProperty('--m-nav-h', h + 'px');
    }

    function buildNav() {
        if (!detectMobile()) return;
        var gs = document.getElementById('game-screen');
        if (!gs || gs.classList.contains('hidden')) return;   // 只在遊戲畫面建
        ensureNavStyle();
        moveLogToSheet();   // 手機一律把日誌搬出戰鬥欄（放進面板，預設收合）
        if (!document.getElementById('m-nav')) {
            var nav = document.createElement('div'); nav.id = 'm-nav';
            VIEWS.forEach(function (v) {
                var btn = document.createElement('button');
                btn.className = 'm-nav-btn'; btn.type = 'button';
                btn.setAttribute('data-view', v.id); btn.textContent = v.label;
                btn.addEventListener('click', v.id === 'log' ? toggleLog : (v.id === 'logout' ? doLogout : function (id) { return function () { setView(id); }; }(v.id)));
                nav.appendChild(btn);
            });
            document.body.appendChild(nav);
            var justEntered = true;   // nav 剛建立=剛進遊戲(navTick 每 1.5 秒重呼叫 buildNav,只有這輪為真)
        }
        if (!currentView()) setView('center');   // 預設戰鬥
        else updateNavActive();
        // 僅於剛進遊戲且確實有離線結算摘要時自動展開日誌抽屜；新手首次進村維持收合，不遮蔽城鎮與 NPC 畫面。
        if (justEntered && window.__afk && window.__afk.last) autoOpenSysLog();
    }
    // 登入即開日誌並切到「系統日誌」分頁:離線掛機結算摘要印在系統日誌,一進遊戲就看得到(使用者要求)。
    // ⚠ 系統日誌在 #combat-log-panel 內、由核心 switchLogTab('sys') 切;不是 #syslog-panel(那是世界頻道)。
    //   舊寫法 switchLog() 會把 mlog-sys 打開→顯示世界頻道、把離線摘要藏起來(標題也錯標成系統日誌)。
    // 只在「這次進入遊戲」做一次(nav 重建=重新登入才再做),之後玩家自己開關/切頁不受干擾。
    function autoOpenSysLog() {
        openLog();
        if (document.body.classList.contains('mlog-sys')) switchLog();   // 確保顯示戰鬥/系統面板,不是世界頻道
        try { if (typeof switchLogTab === 'function') switchLogTab('sys'); } catch (e) {}   // 面板內分頁切到系統日誌(離線摘要在此)
        setLogTitle();
    }
    function navTick() {
        var gs = document.getElementById('game-screen');
        var inGame = detectMobile() && gs && !gs.classList.contains('hidden');
        if (inGame) buildNav();
        else {
            var nav = document.getElementById('m-nav'); if (nav) nav.remove();
            restoreLog();   // 離開遊戲：日誌搬回原位、收面板
            document.body.classList.remove('mview-left', 'mview-center', 'mview-right');
        }
        applyNavH();
    }
    // 嵌入式裝備視窗(js/19)的觸控捲動轉發:視窗是 body 層級 fixed、蓋滿分頁區,原生觸控捲不到 #game-screen。
    // 垂直拖曳改手動推 #game-screen.scrollTop(js/19 有掛 scroll→fitEquipmentWindowToViewport,視窗會跟著對齊);
    // 拖出位移就吞掉後續 click(capture),免得滑完誤點裝備格。
    function bindEquipTouchScroll() {
        var win = document.getElementById('equipment-window');
        if (!win || win.__afkTouchScroll) return; win.__afkTouchScroll = true;
        var y0 = 0, st0 = 0, moved = false;
        win.addEventListener('touchstart', function (e) {
            if (!document.body.classList.contains('m-mobile')) return;
            var gs = document.getElementById('game-screen'); if (!gs) return;
            y0 = e.touches[0].clientY; st0 = gs.scrollTop; moved = false;
        }, { passive: true });
        win.addEventListener('touchmove', function (e) {
            if (!document.body.classList.contains('m-mobile')) return;
            var gs = document.getElementById('game-screen'); if (!gs) return;
            var dy = e.touches[0].clientY - y0;
            if (Math.abs(dy) > 8) moved = true;
            gs.scrollTop = st0 - dy;
        }, { passive: true });
        win.addEventListener('click', function (e) {
            if (moved) { moved = false; e.stopPropagation(); e.preventDefault(); }
        }, true);
    }
    bindEquipTouchScroll();

    setInterval(function () { if (!document.hidden) navTick(); }, 1500);   // 背景分頁不必維護版面;回前景由下一輪或下方 MutationObserver 補上
    navTick();
    // 🚀 遊戲畫面一顯示(#game-screen 移除 .hidden)就「立刻」重建手機殼,不等下一次 1.5s 輪詢。
    //    否則登入後會先看到上游桌機堆疊版面、隔最多 1.5 秒才 reshape 成手機殼(底部導覽/單欄)→ 明顯閃一下。
    //    MutationObserver 回呼在 class 變更後、下次繪製前以 microtask 觸發,手機殼多半趕在畫面繪出前套上。
    (function () {
        var gs = document.getElementById('game-screen');
        if (!gs || typeof MutationObserver === 'undefined') return;
        try { new MutationObserver(function () { navTick(); }).observe(gs, { attributes: true, attributeFilter: ['class'] }); } catch (e) {}
    })();

    // ── 對外介面（afk-offline 沿用 isMobile；setView/openLog 供離線結算後開日誌）──
    //   setLog('sys')＝離線結算後把日誌切到「系統日誌」分頁（摘要印在那）；其餘只開日誌。
    window.__afkm = { version: '2.0.0', isMobile: detectMobile, setView: setView, openLog: openLog, setLog: function (which) { if (which === 'sys') autoOpenSysLog(); else openLog(); } };

    try { console.log('[AFK-mobile] hooks OK — 手機薄殼（橫幅讓位·版面用上游原版）。'); } catch (e) {}
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mobile-compact:afk-mobile.js]', e);
    }

    // ── [M3.2 整併區段：afk-backnav.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-backnav.js — 手機「返回鍵 / 返回手勢」回首頁
 *
 * 需求:在「角色選擇(載入進度 / 新遊戲)」與「創角」這兩個子畫面,按 Android 返回鍵 /
 *   iOS 返回手勢時 → 回到首頁主選單,而不是離開頁面 / 關掉 PWA。
 *
 * 作法(完全不改作者碼,只包住作者的畫面切換函式 + 向 AFK_NAV 押一層歷史):
 *   - 每次畫面切換後 syncTrap():「人在子畫面就恰好押一格 history 攔截層,回到首頁/進遊戲就退掉那格」。
 *   - 使用者按返回 → AFK_NAV 回呼本檔的 onBack → 呼叫作者原生返回(loadBackToMenu / backToMenu)退一層。
 *   返回鍵的每一層都對齊畫面上「返回」鈕的行為:創角 →(backToMenu)角色選擇 →(loadBackToMenu)首頁。
 *   ⚠ 因此創角退回角色選擇後「還在子畫面」,必須再押回一格,否則下一次返回就直接關掉 PWA。
 *
 * ⚠ 掛的函式名/面板 id 要跟著上游走:上游把選角畫面換成卡片式的 #load-select-panel + openLoadSelect/
 *   loadBackToMenu 後,舊的 openSlotSelect/#slot-select-panel 整組不存在 → install() 抓不到函式會安靜
 *   停用(輪詢 40 次後放棄),返回鍵直接關掉 PWA、沒有任何錯誤訊息。同步上游後要順手確認這幾個名字還在。
 *
 * 範圍:只在手機啟用(桌機瀏覽器返回鍵維持原生行為);非子畫面(首頁 / 遊戲中)一律放行原生行為。
 *   遊戲中的「回首頁」另由 afk-mobile 的 🚪登出鈕處理,不在本檔範圍。
 *
 * 優雅降級:抓不到作者函式就輪詢幾次,真的沒有就安靜停用,不影響遊戲。
 * 掛接:在 index.html </body> 前 <script src="afk-backnav.js">;smoke 以本檔的 hooks OK log 驗它還掛得上。
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('backnav')) return;   // 🎚️ 外掛開關:關掉就透明放行原版行為

  function isMobile() {
    try {
      var sc = window.__mobileScaling;
      if (sc && typeof sc.isMobileDevice === 'function' && sc.isMobileDevice()) return true;
    } catch (e) {}
    return (navigator.maxTouchPoints || 0) > 0
      || (window.matchMedia && window.matchMedia('(max-width: 768px)').matches)
      || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || navigator.standalone === true;
  }

  var SUBS = ['load-select-panel', 'creation-panel'];
  // ⚠ 不能只看自己有沒有 .hidden:loadGame 進遊戲時只把外層 #creation-screen 藏起來、
  //   不會去動 #load-select-panel 自己的 class → 只看 class 會誤判「還在選角畫面」→ 攔截層退不掉,
  //   留在歷史上變孤兒格;登出 reload 後更沒人認領,每輪迴一次就多按一下返回鍵(玩家回報)。
  //   getClientRects 為空 = 自己或任一祖先被藏起來,才是真的看不到。
  function vis(id) {
    var e = document.getElementById(id);
    return !!(e && !e.classList.contains('hidden') && e.getClientRects().length);
  }
  function subVisible() { for (var i = 0; i < SUBS.length; i++) if (vis(SUBS[i])) return true; return false; }

  var trap = null;   // 目前押著的攔截層(AFK_NAV 的 handle);null = 沒押

  function pushTrap() {
    if (trap || !window.AFK_NAV) return;
    trap = AFK_NAV.push(onBack);
  }
  function consumeTrap() {
    if (!trap) return;
    var h = trap; trap = null;
    AFK_NAV.pop(h);
  }
  // 使用者按了返回鍵 → AFK_NAV 已經把這層摘掉,先清 trap 再退一層畫面,
  //   退完若還在子畫面(創角→角色選擇)由 syncTrap 重新押一格。
  function onBack() {
    trap = null;
    if (!subVisible()) return;
    routeBack();
    syncTrap();
  }

  // 人在子畫面就恰好押著一格攔截狀態,否則退掉——每次畫面切換後呼叫,history 永遠跟畫面一致
  function syncTrap() {
    if (!isMobile()) return;
    if (subVisible()) pushTrap(); else consumeTrap();
  }

  function routeBack() {
    // 依目前所在子畫面呼叫作者原生返回(與畫面上的「返回」鈕同一層邏輯:創角→角色選擇→首頁)
    if (vis('creation-panel') && typeof window.backToMenu === 'function') window.backToMenu();
    else if (vis('load-select-panel') && typeof window.loadBackToMenu === 'function') window.loadBackToMenu();
  }

  // ⚠ 本檔不自己聽 popstate:歷史層統一由 AFK_NAV 管(它會在退到本層下方時呼叫上面的 onBack)。
  //   各自聽 popstate 正是「返回鍵要按好多下」的成因——別人發的 back 也會通知自己,誤判成使用者要離開。

  // 包住「進入子畫面」的函式 → 進去後押上攔截狀態(整個子流程只押一個)
  function wrapEnter(name) {
    var orig = window[name];
    if (typeof orig !== 'function' || orig.__afkBack) return;
    var w = function () {
      var r = orig.apply(this, arguments);
      try { syncTrap(); } catch (e) {}
      return r;
    };
    w.__afkBack = true; window[name] = w;
  }
  // 包住「用按鈕退一層 / 進遊戲」的函式 → 同步 history(離開子畫面才 pop;創角→角色選擇仍在子畫面,那格要留著)
  function wrapLeave(name) {
    var orig = window[name];
    if (typeof orig !== 'function' || orig.__afkBack) return;
    var w = function () {
      var r = orig.apply(this, arguments);
      try { syncTrap(); } catch (e) {}
      return r;
    };
    w.__afkBack = true; window[name] = w;
  }

  function install() {
    if (typeof window.openLoadSelect !== 'function') return false;
    wrapEnter('openLoadSelect');   // 首頁 → 角色選擇
    wrapEnter('showCreation');     // 角色選擇 → 創角
    wrapLeave('loadBackToMenu');   // 角色選擇「返回」鈕 → 首頁
    wrapLeave('backToMenu');       // 創角「返回」鈕 → 首頁
    wrapLeave('startGame');        // 創角 → 進遊戲
    wrapLeave('loadGame');         // 角色選擇(載入)→ 進遊戲
    return true;
  }

  // ⚠ 「hooks OK」只有在真的包上作者函式後才印:smoke 就是靠這行判定本外掛還活著,無條件印會讓
  //   「上游改了函式名 → 整支安靜停用」照樣測得過(踩過,選角畫面換成 openLoadSelect 後失效沒人發現)。
  function announce() {
    console.log('[AFK-backnav] hooks OK — 手機返回鍵/手勢在「角色選擇/創角」回上層已掛上。');
  }
  if (install()) announce();
  else {
    var n = 0, iv = setInterval(function () {
      if (install()) { clearInterval(iv); announce(); }
      else if (++n > 40) { clearInterval(iv); console.warn('[AFK-backnav] 找不到 openLoadSelect(上游可能改了選角畫面的函式名/面板 id),返回鍵處理停用。'); }
    }, 150);
  }
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mobile-compact:afk-backnav.js]', e);
    }

    // ── [M3.2 整併區段：afk-battlehud.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-battlehud.js — 手機戰鬥畫面的加強版狀態列（取代上游只有 HP/MP 兩條的 #mobile-vitals）
 *
 * 上游手機版在戰鬥畫面頂端釘一條 #mobile-vitals，只有 HP / MP 兩條血條。本外掛換成資訊完整的一條：
 *   第一列：暱稱 / 等級 / 防(AC) / 魔防(MR) / 金幣 ＋ 席琳的世界標記
 *   第二列：HP / MP 雙血條（條上直接寫數值）
 *   底  部：經驗值細線（整條的最下緣，不佔高度）
 *
 * 資料來源＝把桌機狀態面板既有元素的文字/寬度「鏡射」過來（只讀 id，不碰原作者的計算與渲染）：
 *   st-class(暱稱) / st-lv / st-ac / st-mr / st-gold / txt-hp / txt-mp / bar-hp / bar-mp / bar-exp。
 *   讀不到就顯示 '--'，任何一項失效都不會影響其他項，也不會弄壞遊戲。
 *
 * 🔮 席琳的世界只顯示一個字（席＝一般、瘋＝瘋狂），狀態列本身不換底色——底色會蓋掉血條的辨識度，
 *   而且 body 上早有核心給的 .sherine-world / .sherine-mad，要辨識世界狀態不缺這一味。
 *
 * 兩種顯示模式（都自己判，不讀別的外掛掛的 class）：
 *   ①手機：條件＝與核心顯示 #mobile-vitals 完全同一條 media query，位置＝上游手機單欄流的第一個（sticky 釘頂）。
 *   ②平板缺口：我方手機殼已套上、但上游那條窄 media query 不成立（例：直向 890px 觸控平板）→ #game-screen
 *     其實還是桌機三欄，所以改放進「目前顯示的那一欄」裡當普通區塊（見 placeStrip）。
 *     這裡讀 body.m-mobile 是對的：手機殼被關掉＝畫面回三欄，桌機完整狀態面板本來就看得到，這條不該出現。
 *
 * 掛接：在 index.html 的 </body> 前 <script src="afk-battlehud.js">；DOM 掛點 #m-status 列入 smoke。
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('battlehud')) return;   // 🎚️ 外掛開關:關掉就退回上游原版的 #mobile-vitals

  // ⚠ 必須與 css/style.css 裡「顯示 #mobile-vitals」那條 media query 一字不差,否則會出現
  //   「兩條狀態列同時在」或「兩條都不見」的破口(例如橫向手機 max-height 那半條)。
  //   ⚠ 也不可為了平板把它放寬:模式①的 CSS(sticky/order:-11)是「上游手機單欄版面」的一員,
  //   放寬到 890px 會讓這條變成桌機三欄裡的第四欄 → 戰鬥區被擠掉、喝水鈕消失(2026-07-26 玩家回報)。
  //   平板走模式②(placeStrip)處理,不動這條。
  var MOBILE_MQ = '(max-width: 768px), (max-height: 520px) and (pointer: coarse)';
  var MIRROR_MS = 300;   // 鏡射頻率:值多半沒變,只在真的變了才寫 DOM,300ms 對眼睛已是即時

  var SRC = {   // 鏡射來源:桌機狀態面板的元素 id(上游改 id 的話這裡會顯示 '--',不會壞遊戲)
    name: 'st-class', nameFallback: 'st-classname',
    lv: 'st-lv', ac: 'st-ac', mr: 'st-mr', gold: 'st-gold',
    hp: 'txt-hp', mp: 'txt-mp', hpBar: 'bar-hp', mpBar: 'bar-mp', expBar: 'bar-exp'
  };

  // 🚧 非官方橫幅自己量:它 z-index 是 int 上限,壓得過任何外掛,狀態列釘在 top:0 會被整條蓋掉。
  //   afk-mobile 也量了同一個橫幅(--orig-bar-h)並把 #game-screen 整個下移,但那支可以被玩家關掉——
  //   讀它的變數等於「別人關了我就被蓋住」。故這裡自己找、自己算,兩支各自成立、互不依賴。
  //   算法是「橫幅底緣超出 #game-screen 頂端多少」→ afk-mobile 已讓位時差值為 0,不會重複讓位。
  // 找到過就記著:整支的成本都在這裡(走一遍 body 子節點 + 每個 getComputedStyle),
  //   而橫幅是外部注入後就固定的節點。節點被移掉才重找。
  var _banner = null;
  function findBanner() {
    if (_banner && _banner.isConnected) return _banner;
    _banner = findBannerScan();
    return _banner;
  }
  function findBannerScan() {
    var els = document.body ? document.body.children : [];
    for (var i = 0; i < els.length; i++) {
      var e = els[i], s;
      if (!e || e.tagName !== 'DIV') continue;
      try { s = getComputedStyle(e); } catch (_) { continue; }
      if (s.position === 'fixed' && s.top === '0px' && parseInt(s.zIndex || '0', 10) > 1000000) {
        if (/shines871|官方|非官方|轉載/.test(e.textContent || '')) return e;
      }
    }
    return null;
  }
  function fitTop() {
    var gs = document.getElementById('game-screen'), strip = document.getElementById('m-status');
    if (!gs || !strip) return;
    if (document.body.classList.contains('afk-hud-tab')) { strip.style.top = ''; }   // 平板缺口是靜態區塊,不需要 sticky 讓位
    var bar = findBanner(), barBottom = bar ? Math.max(0, Math.ceil(bar.getBoundingClientRect().bottom)) : 0;
    // 狀態列是 sticky in #game-screen → 要的是「橫幅底緣超出容器頂端多少」(容器已被讓位時為 0)
    var top = Math.max(0, barBottom - Math.round(gs.getBoundingClientRect().top));
    var v = top + 'px';
    if (strip.style.top !== v) strip.style.top = v;
    // 角色資訊彈窗是 fixed 貼視窗 → 要的是橫幅在視窗內的絕對底緣
    document.documentElement.style.setProperty('--afk-hud-bar-h', barBottom + 'px');
  }

  // 節流版:最多每 FIT_MIN_MS 量一次,期間內的重複請求併成一次(尾端補跑,不會漏掉最後那次變動)
  var FIT_MIN_MS = 300;
  var _fitLast = 0, _fitPending = null;
  function fitTopThrottled() {
    var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var wait = FIT_MIN_MS - (now - _fitLast);
    if (wait <= 0) { _fitLast = now; fitTop(); return; }
    if (_fitPending) return;
    _fitPending = setTimeout(function () {
      _fitPending = null;
      _fitLast = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      fitTop();
    }, wait);
  }

  // 剛切到遊戲畫面時版面還在安頓(橫幅圖載入、afk-mobile 讓位、字型換行)→ 隔幾個時間點各量一次
  function refitSoon() {
    try { requestAnimationFrame(function () { requestAnimationFrame(fitTop); }); } catch (e) { fitTop(); }
    [120, 400, 1200, 2500].forEach(function (ms) { setTimeout(fitTop, ms); });
  }

  function txt(id) { var e = document.getElementById(id); return e ? e.textContent.trim() : ''; }
  function barW(id) { var e = document.getElementById(id); return (e && e.style.width) ? e.style.width : '0%'; }
  function setTxt(el, v) { if (el && el.textContent !== v) el.textContent = v; }
  function setW(el, v) { if (el && el.style.width !== v) el.style.width = v; }

  function buildStrip() {
    var d = document.createElement('div');
    d.id = 'm-status';
    d.innerHTML =
      '<div class="ms-row ms-row1">' +
        '<span class="ms-seg ms-name"><b id="ms-name">--</b></span>' +
        '<span class="ms-seg ms-lv">Lv <b id="ms-lv">--</b></span>' +
        '<span class="ms-seg ms-ac">防 <b id="ms-ac">--</b></span>' +
        '<span class="ms-seg ms-mr">魔防 <b id="ms-mr">--</b></span>' +
        '<span class="ms-seg ms-gold">💰 <span id="ms-gold">--</span></span>' +
      '</div>' +
      '<div class="ms-row ms-row2">' +
        '<div class="ms-bar ms-hp"><i class="ms-bar-fill" id="ms-hp-bar"></i><span class="ms-bar-txt"><b>HP</b> <span id="ms-hp">--</span></span></div>' +
        '<div class="ms-bar ms-mp"><i class="ms-bar-fill" id="ms-mp-bar"></i><span class="ms-bar-txt"><b>MP</b> <span id="ms-mp">--</span></span></div>' +
        // 🔮 席琳標記放血條右邊(＝分家版王冠的位置);血條是 flex:1 自動讓出這一格的寬度
        '<span class="ms-seg ms-sherine" id="ms-sherine" style="display:none"></span>' +
        '<span class="ms-seg ms-info" title="點狀態列看完整角色資訊">ⓘ</span>' +
      '</div>' +
      '<div id="ms-exp"></div>';
    return d;
  }

  // --- 角色資訊彈窗 -----------------------------------------------------------
  // 點狀態列 → 把桌機的 #status-panel「移進」彈窗(移動而非複製,值才會即時更新;名字也還能點 st-class
  //   用原生 startEditName 改)。關閉時放回原位。
  // 為什麼手機需要這個:afk-mobile 的底部導覽一次只顯示一欄,在「戰鬥」那欄看不到左欄的 #status-panel,
  //   完整能力值就沒地方看了。上游單欄堆疊時它本來就在下面 → 這個彈窗只是多一條捷徑,不衝突。
  var _statLayer = null;
  var _spHome = null;   // #status-panel 的原位:{parent, next};不假設它在哪一欄,原地記原地放
  function buildStatModal() {
    var m = document.createElement('div');
    m.id = 'm-stat-modal';
    m.innerHTML = '<div id="m-stat-card"><div id="m-stat-bar"><button type="button" id="m-stat-close" title="關閉">✕</button></div><div id="m-stat-body"></div></div>';
    m.addEventListener('click', function (e) { if (e.target === m) closeStatModal(); });   // 點背景關閉
    m.querySelector('#m-stat-close').addEventListener('click', function (e) { e.stopPropagation(); closeStatModal(); });
    document.body.appendChild(m);
    return m;
  }
  function openStatModal() {
    if (document.body.classList.contains('m-stat-open')) return;
    var sp = document.getElementById('status-panel');
    var m = document.getElementById('m-stat-modal') || buildStatModal();
    var body = m.querySelector('#m-stat-body');
    if (!sp || !body) return;
    if (!_spHome) _spHome = { parent: sp.parentNode, next: sp.nextSibling };
    body.appendChild(sp);
    document.body.classList.add('m-stat-open');
    // 壓一層 → 手機實體返回鍵 / ESC 關得掉(與其他自製彈窗同一套管理器)
    _statLayer = (window.AFK_UI && AFK_UI.openLayer) ? AFK_UI.openLayer(dismissStatModal) : null;
  }
  function closeStatModal() {
    if (_statLayer && window.AFK_UI && AFK_UI.closeLayer) AFK_UI.closeLayer(_statLayer);
    else dismissStatModal();
  }
  // 實際收起(也會被 AFK_UI 在返回鍵 / ESC 時呼叫;自己不動歷史)
  function dismissStatModal() {
    _statLayer = null;
    document.body.classList.remove('m-stat-open');
    var sp = document.getElementById('status-panel');
    if (!sp || !_spHome || !_spHome.parent) return;
    // next 可能已被別處移走 → 只有它「還是同一個父層的小孩」才拿來當插入點,否則接回尾端
    var next = (_spHome.next && _spHome.next.parentNode === _spHome.parent) ? _spHome.next : null;
    _spHome.parent.insertBefore(sp, next);
  }

  function injectCSS() {
    if (document.getElementById('afk-battlehud-style')) return;
    var s = document.createElement('style');
    s.id = 'afk-battlehud-style';
    s.textContent = [
      '#m-status,#m-stat-modal{display:none;}',   /* 桌機:本外掛完全不出現(桌機有完整的狀態面板) */
      /* 外觀(無條件宣告:沒啟用時 display:none 看不到) —— 沿用上游 #mobile-vitals 的皮,換掉的只是內容 */
      '#m-status{flex-direction:column;flex:0 0 auto;gap:6px;width:100%;padding:6px 8px 8px;border:1px solid #8d6846;border-radius:4px;background:linear-gradient(180deg,rgba(48,47,57,.98),rgba(28,27,34,.98));box-shadow:0 4px 12px rgba(0,0,0,.72);font-size:13px;color:#e8e2d6;line-height:1.2;}',
      /* 啟用模式①手機:上游手機版面在 → 它就是單欄流裡的一員(sticky 釘頂、order 排到最前) */
      '@media ' + MOBILE_MQ + '{',
      '#mobile-vitals{display:none !important;}',
      '#m-status{display:flex !important;position:sticky;top:0;z-index:70;order:-11;}',
      '}',
      /* 啟用模式②平板缺口:手機殼在、但上游手機版面(那條窄 media query)不在 → #game-screen 其實還是桌機三欄。
         這時**不能**當 #game-screen 的 flex 子項(會變成第四欄把戰鬥區擠掉,2026-07-26 踩過),
         由 JS 放進「目前顯示的那一欄」裡當普通區塊(見 placeStrip)。 */
      'body.afk-hud-tab #m-status{display:flex !important;position:sticky;top:0;z-index:70;order:0;margin:0 0 6px;}',
      'body.afk-hud-tab #mobile-vitals{display:none !important;}',
      /* 以下都是 #m-status / #m-stat-* 自己的內部外觀,兩種模式共用 → 不包 media query
         (沒啟用時整條 display:none,無條件宣告不會影響桌機) */
      '#m-status .ms-row{display:flex;align-items:center;}',
      '#m-status .ms-row1{gap:6px 12px;flex-wrap:wrap;}',
      '#m-status .ms-seg{white-space:nowrap;}',
      /* 暱稱可能很長:限寬 + 省略號,免把整列擠爆(其餘欄位都是短數字) */
      '#m-status #ms-name{display:inline-block;max-width:38vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom;color:#fff;font-weight:bold;font-size:14px;}',
      '#m-status .ms-lv,#m-status .ms-ac,#m-status .ms-mr{color:#b3a893;}',
      '#m-status #ms-lv{color:#fff;font-size:15px;}',
      '#m-status #ms-ac,#m-status #ms-mr{color:#bfdbfe;font-size:14px;}',
      '#m-status .ms-gold{color:#fbbf24;font-weight:bold;}',
      /* 🔮 席琳標記靠右;只換字色不換整條底色 */
      '#m-status .ms-sherine{flex:0 0 auto;font-weight:bold;font-size:14px;color:#c4b5fd;text-shadow:0 0 6px rgba(196,181,253,.85);}',
      '#m-status .ms-sherine.ms-sherine-mad{color:#fca5a5;text-shadow:0 0 7px rgba(248,113,113,.9);}',
      '#m-status .ms-info{flex:0 0 auto;color:#b3a893;font-size:13px;}',
      '#m-status{cursor:pointer;touch-action:manipulation;}',
      '#m-status:active{filter:brightness(1.18);}',
      /* 角色資訊彈窗:頂端讓開橫幅(用本外掛自己量的高度)、底部讓開手機導覽列(沒有就是 0) */
      'body.m-stat-open #m-stat-modal{display:flex;position:fixed;left:0;right:0;bottom:0;top:var(--afk-hud-bar-h,0px);z-index:80;align-items:center;justify-content:center;background:rgba(2,6,23,.72);padding:16px 16px calc(16px + var(--m-nav-h,0px));}',
      '#m-stat-card{position:relative;width:min(92vw,420px);max-height:100%;overflow-y:auto;}',
      '#m-stat-bar{display:flex;justify-content:flex-end;margin-bottom:6px;}',
      '#m-stat-close{width:36px;height:36px;border:1px solid #5f5148;border-radius:8px;background:rgba(40,38,46,.95);color:#e8e2d6;font-size:17px;font-family:inherit;cursor:pointer;touch-action:manipulation;}',
      '#m-stat-close:active{background:rgba(72,66,80,.95);}',
      '#m-stat-body{width:100%;}',
      /* 這個面板在手機被核心藏起來,移進彈窗要強制顯示 */
      '#m-stat-body #status-panel{display:flex !important;width:100% !important;margin:0 !important;}',
      '#m-status .ms-row2{gap:8px;}',
      '#m-status .ms-bar{position:relative;flex:1 1 0;min-width:0;height:20px;overflow:hidden;border:1px solid #5f5148;border-radius:2px;background:#15151b;}',
      '#m-status .ms-bar-fill{position:absolute;left:0;top:0;bottom:0;width:0%;transition:width .25s;}',
      '#m-status .ms-hp .ms-bar-fill{background:#dc2626;}',
      '#m-status .ms-mp .ms-bar-fill{background:#2563eb;}',
      '#m-status .ms-bar-txt{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:5px;font-size:11px;font-weight:800;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.75);}',
      '#m-status .ms-hp .ms-bar-txt b{color:#fecaca;}',
      '#m-status .ms-mp .ms-bar-txt b{color:#bfdbfe;}',
      /* 經驗值:貼在整條最下緣的細線,不佔高度(絕對定位) */
      '#m-status #ms-exp{position:absolute;left:0;bottom:0;height:3px;width:0%;background:#eab308;transition:width .25s;}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  var el = {};
  function cache(strip) {
    el.name = strip.querySelector('#ms-name');
    el.lv = strip.querySelector('#ms-lv');
    el.ac = strip.querySelector('#ms-ac');
    el.mr = strip.querySelector('#ms-mr');
    el.gold = strip.querySelector('#ms-gold');
    el.hp = strip.querySelector('#ms-hp');
    el.mp = strip.querySelector('#ms-mp');
    el.hpBar = strip.querySelector('#ms-hp-bar');
    el.mpBar = strip.querySelector('#ms-mp-bar');
    el.exp = strip.querySelector('#ms-exp');
    el.sherine = strip.querySelector('#ms-sherine');
  }

  // 🔮 '' / 'on'(席琳的世界) / 'mad'(瘋狂的席琳世界)
  function sherineState() {
    try {
      if (typeof sherineMadActive === 'function' && sherineMadActive()) return 'mad';
      if (typeof sherineWorldActive === 'function' && sherineWorldActive()) return 'on';
    } catch (e) {}
    return '';
  }

  var _lastSherine = null;
  function mirror() {
    var gs = document.getElementById('game-screen');
    if (!gs || gs.classList.contains('hidden')) return;   // 不在遊戲畫面(首頁/選角):整段跳過
    // ⏩ 離線補跑期間畫面是凍結的,鏡射純屬白工(且每 300ms 都在讀寫 DOM)→ 直接跳過。
    //   小補跑(ffSmall)照跑,免得補完停在舊數字。
    try { if (window.state && state.ff && !state.ffSmall) return; } catch (e) {}

    setTxt(el.name, txt(SRC.name) || txt(SRC.nameFallback) || '--');
    setTxt(el.lv, txt(SRC.lv) || '--');
    setTxt(el.ac, txt(SRC.ac) || '--');
    setTxt(el.mr, txt(SRC.mr) || '--');
    setTxt(el.gold, txt(SRC.gold) || '--');
    setTxt(el.hp, txt(SRC.hp) || '--');
    setTxt(el.mp, txt(SRC.mp) || '--');
    setW(el.hpBar, barW(SRC.hpBar));   // 跟原版血條同步寬度(讀遊戲自己算好的 %)
    setW(el.mpBar, barW(SRC.mpBar));
    setW(el.exp, barW(SRC.expBar));

    var sh = sherineState();
    if (sh !== _lastSherine) {
      _lastSherine = sh;
      if (el.sherine) {
        el.sherine.textContent = sh === 'mad' ? '瘋' : (sh === 'on' ? '席' : '');
        el.sherine.title = sh === 'mad' ? '瘋狂的席琳世界' : (sh === 'on' ? '席琳的世界' : '');
        el.sherine.classList.toggle('ms-sherine-mad', sh === 'mad');
        el.sherine.style.display = sh ? '' : 'none';
      }
    }
  }

  // 🩹 平板缺口:手機殼在(單欄切換+底部導覽),但上游那條手機版面 media query 不成立(寬 890 的直向平板)
  //   → 版面骨架其實還是桌機三欄。此時狀態列**不可以**待在 #game-screen 裡(會被當成第四欄,
  //   把戰鬥區壓成看不見、喝水鈕也擠掉:2026-07-26 玩家回報),改掛到 #game-screen 前面當獨立區塊。
  //   判斷只讀「手機殼有沒有套」+ 自己的 media query,不需要 afk-mobile 提供任何 API。
  function inTabletGap() {
    try {
      if (!document.body.classList.contains('m-mobile')) return false;
      return !matchMedia(MOBILE_MQ).matches;
    } catch (e) { return false; }
  }
  //   ⚠ #game-screen 是 position:absolute(釘在 #app-stage 裡)→ 把狀態列放它「外面」會被整張畫面蓋住(踩過)。
  //   平板缺口時改插進「目前顯示的那一欄」(手機殼一次只顯示一欄:col-left/col-center/col-right),
  //   在欄內就只是普通區塊 + sticky 釘欄頂,不會變成第四欄。切換分頁時本函式會把它搬到新的可見欄。
  function visibleCol(gs) {
    var kids = gs.children;
    for (var i = 0; i < kids.length; i++) {
      var c = kids[i];
      if (c.id && c.id.indexOf('col-') === 0 && c.getBoundingClientRect().width > 0) return c;
    }
    return null;
  }
  function placeStrip() {
    var strip = document.getElementById('m-status'), gs = document.getElementById('game-screen');
    if (!strip || !gs) return;
    var tab = inTabletGap();
    document.body.classList.toggle('afk-hud-tab', tab);
    if (!tab) {
      if (strip.parentNode !== gs || gs.firstChild !== strip) gs.insertBefore(strip, gs.firstChild);
      return;
    }
    var col = visibleCol(gs);
    if (!col) return;                                          // 還沒進遊戲(全部隱藏)→ 等下一輪
    if (strip.parentNode === col && col.firstChild === strip) return;
    col.insertBefore(strip, col.firstChild);
    strip.style.top = '';                                      // 欄內 sticky:讓位量由欄自己決定,不用 fitTop 算的值
  }

  function init() {
    var gs = document.getElementById('game-screen');
    if (!gs) { console.warn('[AFK-battlehud] 找不到 #game-screen，手機狀態列停用。'); return; }
    if (document.getElementById('m-status')) return;
    injectCSS();
    var strip = buildStrip();
    gs.insertBefore(strip, gs.firstChild);
    placeStrip();
    window.addEventListener('resize', placeStrip);
    window.addEventListener('orientationchange', placeStrip);
    setInterval(function () { if (!document.hidden) placeStrip(); }, 1000);   // 手機殼那支是非同步掛 body.m-mobile(還會隨轉向變) → 定期對齊一次即可,成本極低;背景分頁看不到畫面,跳過
    strip.addEventListener('click', openStatModal);   // 點整條 → 開角色資訊彈窗
    cache(strip);
    mirror();
    setInterval(function () { if (!document.hidden) mirror(); }, MIRROR_MS);   // 背景分頁鏡射純浪費;回前景下一輪(≤300ms)就補上
    // 橫幅是外部注入的、可能晚出現/換行改變高度 → 跟 afk-mobile 同樣的節奏補量幾次 + resize 時重量
    fitTop();
    var n = 0, iv = setInterval(function () { fitTop(); if (++n >= 12) clearInterval(iv); }, 1000);
    window.addEventListener('resize', fitTop);
    // ⚠ 開機後那 12 次量測全都發生在「還在首頁」——#game-screen 這時是 hidden,
    //   getBoundingClientRect().top 量到 0,算出來的讓位量是錯的。玩家在首頁待超過 12 秒
    //   才選角(很常見)就再也沒有重量的機會 → 進遊戲後等級/血/魔/經驗整條位置跑掉(玩家回報「有時」,
    //   差別就在選角快不快)。故改為「畫面真的出現/尺寸變化時」再量一次。
    ['loadGame', 'startGame'].forEach(function (fn) {
      var orig = window[fn];
      if (typeof orig !== 'function' || orig.__afkHud) return;
      var w = function () {
        var r = orig.apply(this, arguments);
        try { refitSoon(); } catch (e) {}
        return r;
      };
      w.__afkHud = true; window[fn] = w;
    });
    try {
      // ⚠ 要節流:#game-screen 的高度會隨戰鬥內容(日誌、清單)一直變,不節流等於每次變動都跑一次
      //   findBanner()——那支要走一遍 body 子節點並對每個做 getComputedStyle(強制重算樣式),很貴。
      if (window.ResizeObserver) new ResizeObserver(fitTopThrottled).observe(gs);
    } catch (e) {}
    console.log('[AFK-battlehud] hooks OK — 手機戰鬥狀態列已取代上游 #mobile-vitals。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mobile-compact:afk-battlehud.js]', e);
    }

    // ── [M3.2 整併區段：afk-mapbar.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-mapbar.js — 手機「冒險地圖」標題列壓成兩排（純 CSS，不動任何 DOM 與行為）
 *
 * 上游手機版把這列排成三排（實測 390px 寬：標題 28px + 控制 124px ＝ 176px）：
 *   ①「冒險地圖」標題　②黑市｜瞬移　③出發｜地區下拉　④地圖下拉
 *   每顆按鈕都吃 flex:1 1 50% → 短標籤（黑市/瞬移/出發）也各佔半排，很快就換行。
 * 本外掛壓成兩排（實測降到 ~85px，省一半）：
 *   ① 黑市｜瞬移｜出發（短按鈕改成等分同一排）　② 地區下拉｜地圖下拉
 *   「冒險地圖」四個字在手機上是廢話（人就在戰鬥畫面），字級歸零讓它不佔高度，
 *   但同一行裡的狀態提示(#status-alerts)與攻城倒數(#siege-timer)有自己的字級，照常顯示。
 *
 * ⚠ 按鈕高度維持 38px 不縮：這裡是點擊目標，省高度要從「排數」省，不是從「好不好點」省。
 * ⚠ 復活鈕（祈求復活／原地復活）標籤長又要緊急點，獨佔整排不參與擠壓；樓層提示同理。
 *
 * 手機判定用「與核心的手機版面同一條 media query」寫在 @media 裡，桌機完全不受影響；
 *   不讀 afk-mobile 的 body.m-mobile（那支可被玩家關掉，靠它會變成關了就恢復三排）。
 * 掛接：在 index.html 的 </body> 前 <script src="afk-mapbar.js">。
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('mapbar')) return;   // 🎚️ 外掛開關:關掉就回上游三排

  // 與 css/style.css 手機版面那條完全一致(改一邊要改兩邊,不一致會出現「桌機被壓」或「手機沒壓到」)
  var MOBILE_MQ = '(max-width: 768px), (max-height: 520px) and (pointer: coarse)';
  var HDR = '#map-view-panel > .panel-header';

  function injectCSS() {
    if (document.getElementById('afk-mapbar-style')) return;
    var s = document.createElement('style');
    s.id = 'afk-mapbar-style';
    s.textContent = [
      '@media ' + MOBILE_MQ + '{',
      /* 「冒險地圖」字級歸零 → 不佔高度;子元素(狀態提示/攻城倒數)自己有字級,不受繼承影響 */
      /* ⚠ 字級歸零還不夠:沒訊息時 #status-alerts 是「空但存在」的行內元素,仍用自己的字級撐出一整行行高
         → 整排照樣佔 28px。要把空的收起來 + 行高歸零,這排才真的塌掉(留訊息時再由子元素自己撐開)。 */
      HDR + ' > span{font-size:0 !important;line-height:0 !important;gap:4px !important;}',
      HDR + ' > span > span:empty{display:none !important;}',
      HDR + ' > span > span{line-height:1.4 !important;}',
      /* 短按鈕(黑市/瞬移/出發·回村)等分第一排,兩個下拉(地區→地圖)自己一排＝同組的排在一起。
         基準用「1/3 - gap」而不是 flex:1 1 0:basis 0 的話換行判斷用的是 min-content(≈0),
         下拉會被塞進第一排的空隙裡,反而跟按鈕混在一起。3 顆按鈕剛好吃滿一排 → 下拉必定換行。
         實測最長地圖名「拉斯塔巴德地下洞穴1樓」137px,併排後可用 180px,不會被截斷。 */
      HDR + ' > div > button:not(#map-lock-hint){flex:1 1 calc(33.333% - 4px) !important;min-width:0 !important;padding:4px 6px !important;}',
      HDR + ' #map-category{flex:0 1 calc(36% - 4px) !important;min-width:84px !important;padding:4px 5px !important;font-size:13px !important;}',
      HDR + ' #map-select{flex:1 1 calc(62% - 4px) !important;min-width:130px !important;padding:4px 6px !important;font-size:13px !important;}',
      'body.m-mobile ' + HDR + ' #map-lock-hint,' + HDR + ' #map-lock-hint{flex:0 0 auto !important;width:auto !important;min-width:0 !important;padding:4px 8px !important;white-space:nowrap !important;}',
      /* 復活鈕要緊急點且標籤長 → 不參與擠壓,獨佔整排 */
      HDR + ' #btn-revive,' + HDR + ' #btn-revive-inplace{flex:1 0 100% !important;}',
      '}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  function init() {
    if (!document.querySelector(HDR)) {
      console.warn('[AFK-mapbar] 找不到冒險地圖標題列（上游可能改了結構），壓排停用。');
      return;
    }
    injectCSS();
    console.log('[AFK-mapbar] hooks OK — 手機冒險地圖標題列已壓成兩排。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mobile-compact:afk-mapbar.js]', e);
    }

    // ── [M3.2 整併區段：afk-nozoom.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-nozoom.js — 手機取消「連點兩下放大」（雙擊縮放）
 *
 * 手機瀏覽器預設把「快速點兩下」當成放大手勢。遊戲裡有大量需要連點的按鈕
 * （魔法娃娃合成、NPC 兌換、商店數量…），連點時整頁被放大、又不會自己縮回來。
 *
 * 作法：對 body 與底下每個元素設 touch-action:manipulation —— 這個值等於「保留單指捲動＋兩指捏合縮放，
 *   只拿掉雙擊縮放與它附帶的 300ms 點擊延遲」：
 *   - 兩指捏合放大（無障礙需求）照常可用，不是把縮放整個關掉；
 *   - 選擇器用 `body *`（權重最低）→ 其他外掛/上游已寫 none / pinch-zoom / pan-y 的拖曳把手、
 *     裝備框/倉庫框、捲動容器全部照舊（它們的規則權重都比這條高），本規則只把「原本是預設 auto」的元素收緊；
 *   - 背包「雙擊＝裝備/使用」的 dblclick 事件照發（manipulation 只擋縮放手勢）。
 *
 * ⚠ 為什麼不能只寫 body：touch-action 不會繼承，實際被手指點到的元素（選角卡片、背包格子…）
 *   自己算出來仍是 auto。規範說「沿觸控鏈取交集」，但 iOS 上實測不可靠（玩家回報選角、點卷軸時照樣放大），
 *   所以直接把值放到每個元素身上，不賭祖先那條會不會被採計。
 *
 * 觸控裝置判定只看 `pointer: coarse`（手指），不跟手機版面的寬度斷點綁在一起：
 *   雙擊放大是「觸控手勢」問題，跟畫面寬窄無關 —— 平板、以及 iPhone 開「要求電腦版網站」
 *   （視窗寬度變 980）都會落在寬度斷點外，那時整條規則消失、雙擊放大全部回來（玩家回報）。
 * 不讀 afk-mobile 掛的 body.m-mobile ——那支可被玩家關掉，靠它會變成「關了手機版面連雙擊放大也一起回來」的跨外掛耦合。
 * 掛接：在 index.html 的 </body> 前 <script src="afk-nozoom.js">。
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('nozoom')) return;   // 🎚️ 外掛開關:關掉就回瀏覽器預設(雙擊會放大)

  var TOUCH_MQ = '(pointer: coarse)';   // 只問「主要輸入是手指嗎」,不問畫面寬窄

  function init() {
    if (document.getElementById('afk-nozoom-style')) return;
    var s = document.createElement('style');
    s.id = 'afk-nozoom-style';
    s.textContent = '@media ' + TOUCH_MQ + '{body,body *{touch-action:manipulation;}}';
    (document.head || document.documentElement).appendChild(s);
    console.log('[AFK-nozoom] hooks OK — 手機已取消雙擊放大（兩指捏合縮放保留）。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mobile-compact:afk-nozoom.js]', e);
    }

    // ── [M3.2 整併區段：afk-battlebuffs.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-battlebuffs.js — 手機戰鬥畫面下方鏡射一整條「狀態」欄（增益／異常／魔物追蹤）
 *
 * 上游把狀態欄（#dt-buffs：「狀態: 加速 / 保護罩 …」＋「異常: 中毒 …」）放在背包→能力分頁裡，
 * 手機一次只顯示一欄 → 打怪時看不到自己身上有什麼 buff、有沒有中毒，得切分頁去看。
 * 本外掛在戰鬥框正下方插一塊 #m-battle-buffs，把那條狀態欄「整條」鏡射過來（不是挑幾樣），
 * 內容包含 afk-trackinfo 補上去的那幾格（🔍 追蹤／龍裔／血盟 Buff／生效中套裝）——所以載入順序必須排在它後面。
 *
 * 作法：包核心 renderStatusEffects()（狀態欄本來就是它在寫），原函式跑完後把 innerHTML 複製一份。
 *   ・不另開 timer：狀態欄何時更新，鏡射就何時更新（上游每 tick 會呼叫一次）。
 *   ・內容字串沒變就不寫 DOM（每 tick 都會經過，避免無謂的 innerHTML 重排）。
 *   ・state.ff（離線補跑）期間直接不做事，比照原函式。
 *
 * 顯示時機一律自己判，不讀別的外掛掛的 class（那些可被玩家關掉）：
 *   ・手機 → 與核心手機版面同一條 media query；桌機永遠 display:none（那裡本來就看得到狀態欄）。
 *   ・平板缺口（我方手機殼在、上游手機 media query 不在）→ 自己算一次（tabletGap），不讀 afk-battlehud 的 class。
 *     這裡讀 body.m-mobile 是對的：手機殼被關掉＝畫面回三欄，狀態欄本來就看得到，這塊不該出現。
 *   ・在不在戰鬥 → 看 #battle-view 有沒有 .hidden（村莊/城鎮時整塊自動收起）。
 *   ・切到背包/隊伍欄時，這塊在 #col-center 裡會跟著整欄隱藏，不必特別處理。
 *
 * 掛接：在 index.html 的 </body> 前 <script src="afk-battlebuffs.js">；DOM 掛點 #m-battle-buffs。
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('battlebuffs')) return;   // 🎚️ 外掛開關:關掉就沒有這塊(狀態欄仍在能力分頁裡)

  // 與 css/style.css 手機版面那條完全一致（afk-mapbar / afk-battlehud 也用同一條）
  var MOBILE_MQ = '(max-width: 768px), (max-height: 520px) and (pointer: coarse)';
  var host = null, lastHTML = '', mq = null;

  // 平板缺口:我方已套手機殼(單欄+底部導覽),但上游那條窄 media query 不成立 → CSS 不會生效,改用 body class 補
  function tabletGap() {
    try {
      if (!document.body.classList.contains('m-mobile')) return false;
      if (!mq) mq = matchMedia(MOBILE_MQ);
      return !mq.matches;
    } catch (e) { return false; }
  }

  function injectCSS() {
    if (document.getElementById('afk-battlebuffs-style')) return;
    var s = document.createElement('style');
    s.id = 'afk-battlebuffs-style';
    s.textContent = [
      /* 外觀無條件宣告(沒顯示時 display:none 看不到);max-height 讓 buff 一多時自己捲,不把戰鬥框擠掉 */
      '#m-battle-buffs{display:none;flex:0 0 auto;margin:2px 12px 8px;padding:8px 12px;max-height:22vh;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y pinch-zoom;overscroll-behavior:contain;background:#0f172a;border:1px solid #334155;border-radius:10px;color:#e2e8f0;font-size:13px;line-height:1.5;}',
      /* .on 由 JS 掛（＝現在在戰鬥畫面）；顯示條件:手機 media query，或平板缺口(body class 由本檔自己算) */
      '@media ' + MOBILE_MQ + '{',
      '#m-battle-buffs.on{display:block;}',
      '}',
      'body.afk-buffs-tab #m-battle-buffs.on{display:block;}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  //  平板 body class 要在「遊戲迴圈還沒跑」時就正確(主選單/剛進遊戲),故 init 與視窗變動時也各套一次
  function applyTab() {
    var tab = tabletGap();
    if (document.body.classList.contains('afk-buffs-tab') !== tab) document.body.classList.toggle('afk-buffs-tab', tab);
  }

  function inBattle() {
    var bv = document.getElementById('battle-view');
    return !!(bv && !bv.classList.contains('hidden'));
  }

  function sync() {
    var src = document.getElementById('dt-buffs');
    if (!host || !src) return;
    var show = inBattle();
    applyTab();
    if (host.classList.contains('on') !== show) host.classList.toggle('on', show);
    if (!show) return;                       // 村莊/城鎮：收起來就不必再同步內容
    var html = src.innerHTML;
    if (html === lastHTML) return;           // 每 tick 都會經過 → 沒變就不動 DOM
    host.innerHTML = html;
    lastHTML = html;
  }

  function init() {
    var bv = document.getElementById('battle-view');
    if (!bv || !bv.parentNode || typeof window.renderStatusEffects !== 'function') {
      console.warn('[AFK-battlebuffs] 找不到 #battle-view 或 renderStatusEffects（上游可能改了結構），戰鬥狀態欄停用。');
      return;
    }
    injectCSS();
    host = document.createElement('div');
    host.id = 'm-battle-buffs';
    bv.parentNode.insertBefore(host, bv.nextSibling);   // 戰鬥框正下方
    applyTab();
    addEventListener('resize', applyTab);
    addEventListener('orientationchange', applyTab);

    var orig = window.renderStatusEffects;
    window.renderStatusEffects = function () {
      var r = orig.apply(this, arguments);
      if (typeof state !== 'undefined' && state.ff) return r;   // 離線補跑期間不動畫面
      try { sync(); } catch (e) {}
      return r;
    };
    console.log('[AFK-battlebuffs] hooks OK — 手機戰鬥畫面下方已鏡射狀態欄。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mobile-compact:afk-battlebuffs.js]', e);
    }

    // ── [M3.2 整併區段：afk-skillbar.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-skillbar.js — 手機戰鬥畫面下方的「主動技能」快捷列
 *
 * 上游把手動施放的技能（傳送術／能量感測／迷魅術／絕對屏障）只放在背包→技能分頁的技能書裡。
 * 手機一次只顯示一欄 → 想放絕對屏障或迷魅術得先切到技能分頁、翻到對的階、再點那一格，
 * 而這幾支正好都是「戰鬥中臨時要按」的技能，等切完分頁人早就死了（玩家回報）。
 * 本外掛在戰鬥框正下方插一列 #m-skillbar，把「已學會的手動技能」直接做成按鈕。
 *
 * 名單不寫死：掃 DB.skills 取 type==='manual' 且玩家已學會的，依 tier 排序 —— 上游日後新增
 *   手動技能會自動出現在這列，不必回來改這支。點下去就是核心的 manualCast(id)，
 *   MP／冷卻／沉默／屏障中不可行動……全部由核心自己判（我們不重刻條件，只把入口搬過來）。
 *
 * 按鈕只有圖示（與技能書同一張，認圖不認字），一排固定 5 格。畫面上唯一的字是冷卻剩幾秒
 *   （蓋在圖示上）；現在按不動（冷卻中／MP 不夠／屏障期間）就整顆調淡。技能名與說明走長按
 *   （data-tip-skill + .tip-host，由 afk-touchtip 借核心的資料框顯示；那支關掉也只是沒說明）。
 *
 * 顯示時機一律自己判，不讀別的外掛掛的 class（那些可被玩家關掉）：
 *   ・手機 → 與核心手機版面同一條 media query；桌機永遠 display:none（技能書本來就在旁邊）。
 *   ・平板缺口（我方手機殼在、上游手機 media query 不在）→ 自己算一次（tabletGap）。
 *   ・在不在戰鬥 → 看 #battle-view 有沒有 .hidden（村莊/城鎮時整列自動收起）。
 *   ・一支手動技能都還沒學 → 整列不出現（新角色不該多一條空框）。
 *
 * 位置：#battle-view 之後、#m-battle-buffs（afk-battlebuffs 的狀態欄）之前。找不到狀態欄
 *   （那支被玩家關掉）就直接接在戰鬥框後面 —— 位置需求是「戰鬥區下方」，不依賴那支存在。
 *
 * 更新：包核心 renderStatusEffects()（上游每 tick 呼叫一次），簽章沒變就不動 DOM；
 *   冷卻進簽章時已換算成「秒」，所以冷卻中最多每秒改一次畫面，不是每 100ms。
 *   按鈕本體只在「技能名單變了」時才重建 —— 免得手指按著的那顆被重繪掉、點擊失效。
 *
 * 掛接：在 index.html 的 </body> 前 <script src="afk-skillbar.js">；DOM 掛點 #m-skillbar。
 * ========================================================================== */
(function () {
  'use strict';

  // 先登錄再問開關：關掉時本檔提早 return，但面板仍列得出這一項（玩家才有辦法開回來）
  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'skillbar', name: '手機主動技能列', group: '遊戲介面', def: true,
      desc: '戰鬥框下方多一列已學會的手動技能按鈕（絕對屏障、迷魅術…），不用切到技能分頁'
    });
    if (!AFK_TOGGLES.enabled('skillbar')) return;
  }

  // 與 css/style.css 手機版面那條完全一致（afk-mapbar / afk-battlehud / afk-battlebuffs 也用同一條）
  var MOBILE_MQ = '(max-width: 768px), (max-height: 520px) and (pointer: coarse)';
  var TICKS_PER_SEC = 10;   // 核心 TICK_MS=100 → manualCd 是 tick 數，除以這個才是秒
  var COLS = 5;             // 一排幾格（格子寬度固定，不隨學會幾支技能而變）
  var ICON_MAX = 44;        // 圖示上限 px（技能圖檔原生 64px，放太大會糊）

  var host = null, mq = null, lastIds = '', lastSig = '';
  var btns = {};   // skId → { el, cd, mp }

  // 平板缺口：我方已套手機殼(單欄+底部導覽)，但上游那條窄 media query 不成立 → CSS 不會生效，改用 body class 補
  function tabletGap() {
    try {
      if (!document.body.classList.contains('m-mobile')) return false;
      if (!mq) mq = matchMedia(MOBILE_MQ);
      return !mq.matches;
    } catch (e) { return false; }
  }

  function injectCSS() {
    if (document.getElementById('afk-skillbar-style')) return;
    var s = document.createElement('style');
    s.id = 'afk-skillbar-style';
    s.textContent = [
      /* 外觀無條件宣告（沒顯示時 display:none 看不到）。固定 5 欄格線：技能再多也是一排 5 個、
         第 6 個換下一排，格子寬度不會因為學會幾支而變 —— 位置固定，手指才記得住。 */
      '#m-skillbar{display:none;grid-template-columns:repeat(' + COLS + ',1fr);gap:6px;flex:0 0 auto;margin:2px 12px 0;padding:6px;background:#0f172a;border:1px solid #334155;border-radius:10px;}',
      /* .on 由 JS 掛（＝現在在戰鬥畫面、且至少有一支手動技能）；顯示條件：手機 media query，或平板缺口 */
      '@media ' + MOBILE_MQ + '{',
      '#m-skillbar.on{display:grid;}',
      '}',
      'body.afk-skillbar-tab #m-skillbar.on{display:grid;}',
      '.mskb-btn{display:flex;align-items:center;justify-content:center;padding:4px;background:#1e293b;border:1px solid #475569;border-radius:8px;cursor:pointer;touch-action:manipulation;}',
      /* 🚨 現在按不動只調淡、不用 disabled 屬性:disabled 的元素不吃 touch/mouse 事件,
         長按看說明(afk-touchtip 走 touchstart 委派)會連帶失效——而冷卻中正是最想看說明的時候。
         按下去由核心 manualCast 自己擋並寫日誌(「技能冷卻中。」/「MP 不足。」),條件不重刻一份。 */
      '.mskb-btn.is-off{opacity:.45;}',
      /* 圖檔原生 64px：封頂在 ICON_MAX 免得放大糊掉，窄機才靠 width:100% 縮小 */
      '.mskb-ico{position:relative;display:block;width:100%;max-width:' + ICON_MAX + 'px;aspect-ratio:1;}',
      '.mskb-ico img{width:100%;height:100%;object-fit:contain;display:block;filter:drop-shadow(0 1px 2px #000);}',
      '.mskb-cd{position:absolute;inset:0;display:none;align-items:center;justify-content:center;border-radius:5px;background:rgba(2,6,23,.74);color:#fca5a5;font-size:15px;font-weight:700;font-family:inherit;}',
      '.mskb-btn.is-cd .mskb-cd{display:flex;}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  function applyTab() {
    var tab = tabletGap();
    if (document.body.classList.contains('afk-skillbar-tab') !== tab) document.body.classList.toggle('afk-skillbar-tab', tab);
  }

  function inBattle() {
    var bv = document.getElementById('battle-view');
    return !!(bv && !bv.classList.contains('hidden'));
  }

  /** 已學會的手動技能 id（依 tier 由小到大；上游新增 type:'manual' 會自動吃到） */
  function manualIds() {
    if (typeof DB === 'undefined' || !DB.skills) return [];
    if (typeof player === 'undefined' || !player || !player.skills) return [];
    var out = [];
    for (var id in DB.skills) {
      var sk = DB.skills[id];
      if (sk && sk.type === 'manual' && player.skills.indexOf(id) !== -1) out.push(id);
    }
    out.sort(function (a, b) { return (+DB.skills[a].tier || 0) - (+DB.skills[b].tier || 0); });
    return out;
  }

  /** 這支技能現在要花多少 MP（走核心的 getMpCost，含各種減免；算不出來就用基礎值） */
  function mpCost(sk) {
    try { return player.d && player.d.getMpCost ? player.d.getMpCost(sk.mp || 0, sk.tier) : (sk.mp || 0); }
    catch (e) { return sk.mp || 0; }
  }

  function rebuild(ids) {
    host.innerHTML = '';
    btns = {};
    ids.forEach(function (id) {
      var sk = DB.skills[id];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mskb-btn tip-host';
      b.setAttribute('data-tip-skill', id);   // 長按看說明（afk-touchtip 借核心資料框；那支關掉也只是沒說明）
      b.setAttribute('aria-label', sk.n);
      b.onclick = function () { try { manualCast(id); } catch (e) {} };

      var ico = document.createElement('span');
      ico.className = 'mskb-ico';
      var img = document.createElement('img');
      img.src = (typeof getIconUrl === 'function') ? getIconUrl(sk, true) : '';
      img.alt = '';
      img.onerror = function () { this.style.display = 'none'; };
      var cd = document.createElement('span');
      cd.className = 'mskb-cd';
      ico.appendChild(img); ico.appendChild(cd);

      b.appendChild(ico);
      host.appendChild(b);
      btns[id] = { el: b, cd: cd };
    });
  }

  function sync() {
    if (!host) return;
    applyTab();
    var ids = inBattle() ? manualIds() : [];
    var show = ids.length > 0;
    if (host.classList.contains('on') !== show) host.classList.toggle('on', show);
    if (!show) return;

    var key = ids.join(',');
    if (key !== lastIds) { rebuild(ids); lastIds = key; lastSig = ''; }

    // 冷卻換算成「秒」才進簽章 → 冷卻中最多每秒重寫一次，不是每 100ms
    var barrier = false;
    try { barrier = typeof inAbsBarrier === 'function' && inAbsBarrier(); } catch (e) {}
    var sig = barrier ? 'B' : '-', st = [];
    ids.forEach(function (id) {
      var sk = DB.skills[id];
      var cdSec = Math.ceil(Math.max(0, (player.manualCd && player.manualCd[id]) || 0) / TICKS_PER_SEC);
      var cost = mpCost(sk);
      st.push({ id: id, cdSec: cdSec, cost: cost, noMp: player.mp < cost });
      sig += '|' + id + ':' + cdSec + ':' + cost + ':' + (player.mp < cost ? 1 : 0);
    });
    if (sig === lastSig) return;
    lastSig = sig;

    st.forEach(function (s) {
      var b = btns[s.id];
      if (!b) return;
      var off = barrier || s.cdSec > 0 || s.noMp;
      b.el.classList.toggle('is-cd', s.cdSec > 0);
      b.el.classList.toggle('is-off', off);
      b.el.setAttribute('aria-disabled', off ? 'true' : 'false');
      var cdTxt = s.cdSec > 0 ? String(s.cdSec) : '';
      if (b.cd.textContent !== cdTxt) b.cd.textContent = cdTxt;
    });
  }

  function init() {
    var bv = document.getElementById('battle-view');
    if (!bv || !bv.parentNode || typeof window.renderStatusEffects !== 'function' || typeof window.manualCast !== 'function') {
      console.warn('[AFK-skillbar] 找不到 #battle-view / renderStatusEffects / manualCast（上游可能改了結構），主動技能列停用。');
      return;
    }
    injectCSS();
    host = document.createElement('div');
    host.id = 'm-skillbar';
    // 戰鬥框正下方；狀態欄(afk-battlebuffs)在的話排在它上面，不在就直接接戰鬥框
    var buffs = document.getElementById('m-battle-buffs');
    bv.parentNode.insertBefore(host, (buffs && buffs.parentNode === bv.parentNode) ? buffs : bv.nextSibling);
    applyTab();
    addEventListener('resize', applyTab);
    addEventListener('orientationchange', applyTab);

    var orig = window.renderStatusEffects;
    window.renderStatusEffects = function () {
      var r = orig.apply(this, arguments);
      if (typeof state !== 'undefined' && state.ff) return r;   // 離線補跑期間不動畫面
      try { sync(); } catch (e) {}
      return r;
    };
    console.log('[AFK-skillbar] hooks OK — 手機戰鬥框下方已加上主動技能列。');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mobile-compact:afk-skillbar.js]', e);
    }

    // ── [M3.2 整併區段：afk-touchtip.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-touchtip.js — 手機長按看資料(技能/商店/製作/收集冊/背包)
 *
 * 為什麼:核心的資料提示框(.game-tooltip)是純 hover 型——js/14 在 document 上委派
 *   mousemove,靠 e.target.closest('.tip-host') 決定要顯示誰。手機沒有 hover:
 *     - Android Chrome 手指放開後會補送一組假滑鼠事件 → 那框「碰巧」會跳一下;
 *     - iOS Safari 對 <button> 不補這組事件 → 技能格之類根本看不到任何資料。
 *   更糟的是有些格子的 click 是「會產生後果」的(技能格直接 manualCast 把技能放出去、
 *   快速強化/廢品勾選模式下點整列就勾選),玩家想看資料就得先付出代價。
 *
 * 行為:在 document 上做一次長按委派(capture 階段 touchstart),按住 .tip-host 約 400ms 後
 *   **不自建資料框**,而是直接朝該元素派一個合成的 mousemove,讓核心自己算內容、自己定位
 *   .game-tooltip。好處:技能/實例物品/收集冊/製作/商店五種內容格式全部自動吃到(內容產生器
 *   buildSkillTipHTML / buildItemTipHTML 關在 js/14 的 IIFE 裡,外掛本來就拿不到),而且畫面上
 *   永遠只有核心那一顆框,天生不會有雙框(Android 補送的假事件只是再更新同一顆)。
 *   收起=朝 document.body 派一次 mousemove(目標不是 tip-host → 核心自己 hideTip)。
 *
 * 🚨 長按觸發後要攔掉隨後那次 click/mousedown/mouseup:否則長按技能格會把技能放出去、
 *   長按勾選列會誤勾;而核心的 `document mousedown → hideTip` 會在手指放開的瞬間
 *   把剛顯示的框收掉(Android 補送事件順序 mousemove→mousedown→…)。攔截用時戳窗,
 *   逾時自動失效,一般短點擊完全不受影響。
 *
 * 不含倉庫:#wh-inv-list / #wh-store-list 由 afk-warehouse.js 自己那套長按處理(它自建
 *   資料框、有自己的 click guard,已上線驗過)。兩套同時作用在同一格會互踩(它顯示自製框時
 *   會加 body.afk-wh-lp 把核心 .game-tooltip 用 !important 蓋掉),故本檔明確排除那兩個容器。
 *
 * 🏷️ 第二條路:原生 title 屬性(2026-08-02 加)
 *   遊戲有一批說明不是走 .tip-host,而是直接寫在元素的 `title=`——瀏覽器只在**滑鼠停留**時
 *   顯示,手機完全看不到。最有感的是威頓村「漢」的**精通選擇**:四個「道」的說明全在 title 裡,
 *   手機玩家等於是在沒有說明的情況下做一個要花錢才能改的決定(玩家回報)。
 *   這條沒有核心框可借(核心只會畫 .tip-host 那種),所以自己畫一個小框,內容就是 title 純文字。
 *   兩條路互斥:先找 .tip-host,沒有才找 title,畫面上永遠只有一個框。
 *
 * 優雅降級:非觸控裝置直接不啟用;長按後核心沒把框叫出來就什麼都不做(也不攔 click),
 *   任何一步失敗都不影響遊戲原本操作。
 * ========================================================================== */
(function () {
    'use strict';

    // 先登錄再問開關:關掉時本檔提早 return,但面板仍列得出這一項(玩家才有辦法開回來)
    if (window.AFK_TOGGLES) {
        AFK_TOGGLES.register({
            id: 'touchtip', name: '手機長按看資料', group: '遊戲介面', def: true,
            desc: '手機長按技能、商品、背包物品就能看說明（僅手機）'
        });
        if (!AFK_TOGGLES.enabled('touchtip')) return;
    }

    var LP_MS = 400;              // 長按判定時間
    var LP_MOVE_TOL = 10;         // 位移超過此值視為捲動,取消長按
    var LP_GUARD_MS = 900;        // 長按觸發後在此時間內攔掉滑鼠事件(擋誤觸 + 擋核心 mousedown 把框收掉)
    var HOST_SEL = '.tip-host';
    var EXCLUDE_SEL = '#wh-inv-list,#wh-store-list';   // 倉庫兩清單由 afk-warehouse.js 自理(見檔頭)
    var TIP_SEL = '.game-tooltip';

    var isTouch = (function () {
        try {
            return ('ontouchstart' in window)
                || (window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
        } catch (e) { return false; }
    })();
    if (!isTouch) return;   // 桌機本來就有 hover,不需要也不該掛

    if (typeof window.MouseEvent !== 'function') {
        console.warn('[AFK-touchtip] 環境不支援合成 MouseEvent,長按看資料已停用。');
        return;
    }

    var timer = null, sx = 0, sy = 0, guardUntil = 0, pressEl = null;

    function clearTimer() { if (timer) { clearTimeout(timer); timer = null; } pressEl = null; }

    function fireMouseMove(target, x, y) {
        try {
            target.dispatchEvent(new MouseEvent('mousemove', {
                bubbles: true, cancelable: true, view: window, clientX: x, clientY: y
            }));
        } catch (e) {}
    }

    // 「我們叫出過框」的旗標:捲動/觸控事件量很大,不能每次都去查 DOM。
    //   沒叫過就一定不用收(核心自己 hover 叫出來的由核心自己收),直接早退。
    var shown = false;
    var _tipEl = null;
    function tipVisible() {
        try {
            if (!_tipEl || !_tipEl.isConnected) _tipEl = document.querySelector(TIP_SEL);
            var el = _tipEl;
            return !!(el && el.style.display !== 'none' && el.offsetWidth > 0);
        } catch (e) { return false; }
    }

    function hideTip() {
        shown = false;
        if (!document.body) return;
        fireMouseMove(document.body, 0, 0);   // 目標不是 tip-host → 核心委派自己收框
    }

    function show(host, x, y) {
        timer = null;
        fireMouseMove(host, x, y);
        // 核心沒把框叫出來(資料查不到/條件不符)就當作沒發生:不攔 click,讓該格原本的操作照常
        if (tipVisible()) { shown = true; guardUntil = Date.now() + LP_GUARD_MS; }
    }

    // ── 原生 title 的那條路(見檔頭「第二條路」)──────────────────────────
    var titleBox = null;
    function ensureTitleBox() {
        if (titleBox && titleBox.isConnected) return titleBox;
        titleBox = document.createElement('div');
        titleBox.id = 'afk-tt-title';
        // 外觀比照核心 .game-tooltip(css/style.css),讓兩條路長得一樣
        titleBox.style.cssText = 'position:fixed;z-index:80;max-width:min(280px,86vw);display:none;pointer-events:none;'
            + 'background:#26252d;color:#e5e1dc;border:1px solid #8d6846;border-radius:8px;padding:10px 12px;'
            + 'font-size:13px;line-height:1.5;box-shadow:0 12px 30px rgba(0,0,0,.78),inset 0 0 0 1px #141318;';
        document.body.appendChild(titleBox);
        return titleBox;
    }
    // 頂端不可壓到非官方橫幅(它 z-index 是 int 上限,壓不過;貼上去只會被蓋住看不到)
    function topLimit() {
        try {
            var bar = document.getElementById('_orig_pbar');
            if (bar) { var r = bar.getBoundingClientRect(); if (r.height > 0) return r.bottom + 4; }
        } catch (e) {}
        return 4;
    }
    function showTitle(el, text, x, y) {
        timer = null;
        var box = ensureTitleBox();
        box.textContent = text;
        box.style.display = 'block';
        var w = box.offsetWidth, h = box.offsetHeight;
        var left = Math.max(4, Math.min(x - w / 2, window.innerWidth - w - 4));
        var top = y + 18;                                    // 預設放手指下方
        if (top + h > window.innerHeight - 4) top = y - h - 18;   // 下方放不下就翻到上方
        box.style.left = left + 'px';
        box.style.top = Math.max(topLimit(), top) + 'px';
        titleShown = true;
        guardUntil = Date.now() + LP_GUARD_MS;
    }
    var titleShown = false;
    function hideTitle() {
        titleShown = false;
        if (titleBox) titleBox.style.display = 'none';
    }

    function injectCSS() {
        if (document.getElementById('afk-touchtip-style')) return;
        var s = document.createElement('style');
        s.id = 'afk-touchtip-style';
        // iOS Safari 長按會跳原生「拷貝/查詢」callout 蓋住資料框,並把圖示/文字選起來
        //   帶 title 的元素同理(那條路也是長按才看得到);只擋 callout 與圖片拖曳,不動一般文字的選取。
        //   ⚠️ 一定要連 `[title] img` 一起擋:狀態圖示是 `<div title><img></div>`,長按時跳出來的
        //     「下載圖片/拷貝圖片」選單是**圖片**發出來的,只擋外層那個 div 沒有用(玩家回報)。
        s.textContent = HOST_SEL + '{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;}'
            + '[title]{-webkit-touch-callout:none;}'
            + '[title] img{-webkit-touch-callout:none;-webkit-user-drag:none;user-select:none;}';
        (document.head || document.documentElement).appendChild(s);
    }

    document.addEventListener('touchstart', function (e) {
        clearTimer();
        // 新的一次觸控開始 → 上一次長按的攔截窗結束。要攔的假滑鼠事件是長按放開後「馬上」補送的,
        //   中間不會夾新的 touchstart;不清掉的話長按看完資料後 0.9 秒內想點別的鈕會被整個吃掉。
        guardUntil = 0;
        if (shown && tipVisible()) hideTip();   // 再按一下畫面任一處就收起(只收我們自己叫出來的)
        if (titleShown) hideTitle();
        var t = e.touches && e.touches[0];
        if (!t) return;
        if (!e.target || !e.target.closest) return;
        sx = t.clientX; sy = t.clientY;
        var host = e.target.closest(HOST_SEL);
        if (host && !host.closest(EXCLUDE_SEL)) {
            pressEl = host;
            timer = setTimeout(function () { show(host, sx, sy); }, LP_MS);
            return;
        }
        // 沒有 .tip-host → 找原生 title(精通四個「道」的說明就在這裡)
        var tEl = e.target.closest('[title]');
        if (!tEl || tEl.closest(EXCLUDE_SEL)) return;
        var txt = (tEl.getAttribute('title') || '').trim();
        if (!txt) return;
        pressEl = tEl;
        timer = setTimeout(function () { showTitle(tEl, txt, sx, sy); }, LP_MS);
    }, { passive: true, capture: true });   // 不 preventDefault → 標 passive,不拖累捲動

    document.addEventListener('touchmove', function (e) {
        if (!timer) return;
        var t = e.touches && e.touches[0];
        if (!t) return;
        if (Math.abs(t.clientX - sx) > LP_MOVE_TOL || Math.abs(t.clientY - sy) > LP_MOVE_TOL) clearTimer();
    }, { passive: true, capture: true });

    document.addEventListener('touchend', clearTimer, { passive: true, capture: true });
    document.addEventListener('touchcancel', clearTimer, { passive: true, capture: true });
    // 捲動時收掉「已經顯示的」框(內容在框底下跑掉了);scroll 不冒泡,要用 capture 才收得到。
    // ⚠ 捲動事件量很大:先看便宜的旗標,沒叫出過框就什麼都不做,不要每次都查 DOM。
    // 🚨 **不可無條件取消「還在按著的長按」**:戰鬥中系統日誌每寫一行就自動捲到底(#sys-log 會發
    //    scroll 事件),那不是玩家在捲 —— 無條件清掉會讓長按看說明在戰鬥中隨機失敗(玩家回報
    //    「有時候按了沒反應」)。手指真的移動有 touchmove 會擋,這裡只在「捲的那個容器就包著
    //    你按住的東西」時才取消(＝手指底下的東西真的位移了)。
    document.addEventListener('scroll', function (e) {
        if (timer && pressEl && e.target && e.target.contains && e.target.contains(pressEl)) clearTimer();
        if (shown && tipVisible()) hideTip();
        if (titleShown) hideTitle();
    }, { passive: true, capture: true });

    // 🚨 長按已顯示資料 → 攔掉隨後那組滑鼠事件(見檔頭)。capture 階段掛在 document,
    //    才擋得住格子上 inline 的 onclick(事件根本到不了目標)。
    function guard(e) {
        if (!guardUntil) return;
        if (Date.now() > guardUntil) { guardUntil = 0; return; }
        if (e.type === 'click') guardUntil = 0;   // 一次點擊只擋一次,之後恢復正常
        e.preventDefault();
        e.stopPropagation();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }
    document.addEventListener('mousedown', guard, true);
    document.addEventListener('mouseup', guard, true);
    document.addEventListener('click', guard, true);

    // 🚨 長按我們接手的元素時,擋掉瀏覽器自己的長按選單(Android Chrome 的「下載圖片/拷貝圖片」、
    //    iOS 的分享選單)。CSS 的 -webkit-touch-callout 只有 iOS 吃,Android 一定要攔 contextmenu。
    //    只攔「我們真的會顯示說明」的那些元素,其餘(例如想長按複製文字)完全不動。
    //    本檔在非觸控裝置已提早 return,所以桌機的右鍵選單不受影響。
    document.addEventListener('contextmenu', function (e) {
        if (!e.target || !e.target.closest) return;
        if (e.target.closest(HOST_SEL + ',[title]')) e.preventDefault();
    }, true);

    injectCSS();
    console.log('[AFK-touchtip] hooks OK — 長按 .tip-host 顯示原版資料框、長按帶 title 的元素顯示其說明(倉庫清單除外,由 afk-warehouse 自理)。');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mobile-compact:afk-touchtip.js]', e);
    }
    }

    return {
        device: deviceApi,
        isMobileViewport: isMobileViewport,
        shouldUseDesktopClient: shouldUseDesktopClient,
        SUBMODULES: SUBMODULES
    };
});
