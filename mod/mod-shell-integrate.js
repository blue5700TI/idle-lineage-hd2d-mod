/**
 * mod/mod-shell-integrate.js — v3.0-Phase2 原版介面脈絡大整合外殼
 *
 * - 隱藏左下角浮動工具條（#mod-private-bar），改將各項私人擴充原生嵌入原版對應面板脈絡：
 *   1. 冒險地圖標題列 ＋ 登入主選單 → 🏛️ 討伐殿堂
 *   2. 角色狀態標題列 ＋ 手機狀態條 → 🕯️ 本地遊戲助手徽章與抽屜
 *   3. 隊伍與夥伴（#squad-panel）→ 第 3 分頁「戰術指揮」
 *   4. 右欄脈絡次導覽列（#mod-right-subbar）＋ 內嵌宿主區（#mod-inline-pane）：
 *      - 裝備：角色裝備 / 配裝比較 / 強化試算
 *      - 背包（武器/防具/道具）：背包清單 / 連衝強化 / 清倉／倉庫
 *      - 統計/存檔：本圖統計 / 掛機總覽 / 離線紀錄 / 存檔備份
 *      - 設定：掛機設定 / 智慧掛機 / 魔改沙盒 / 系統與外掛
 *   5. 共用倉庫標題列 → 🔄 並排整理捷徑
 * - 註冊 AFK_TOGGLES 開關 mod_shell_integrate（關閉即完整退回左下角浮動條）
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_SHELL_INTEGRATE = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-shell-integrate] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOGGLE_ID = 'mod_shell_integrate';
    var ROOT_CLASS = 'l1-integrated';
    var BASE_STYLE_ID = 'mod-shell-integrate-base-css';

    if (typeof window !== 'undefined' && root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
        root.AFK_TOGGLES.register({
            id: TOGGLE_ID,
            name: '原版介面脈絡大整合',
            desc: '隱藏左下角浮動工具條，將討伐殿堂、助手、戰術指揮、配裝比較、連衝強化、收益總覽與沙盒原生內嵌至原版各面板',
            group: '遊戲介面',
            def: true
        });
    }

    function isEnabled() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    var SUBBAR_GROUPS = {
        equip: [
            { id: 'native', label: '角色裝備' },
            { id: 'sim_ab', label: '配裝比較', section: 'sim', opts: { compact: true, subTab: 'ab', hideSimSubTabs: true, showExpandBtn: true } },
            { id: 'sim_calc', label: '強化試算', section: 'sim', opts: { compact: true, subTab: 'calc', hideSimSubTabs: true, showExpandBtn: true } }
        ],
        weapons: [
            { id: 'native', label: '背包清單' },
            { id: 'enhance', label: '連衝強化', section: 'enhance', opts: { compact: true, showExpandBtn: true } },
            { id: 'bag', label: '清倉／倉庫', section: 'bag', opts: { compact: true, showExpandBtn: true } }
        ],
        armors: [
            { id: 'native', label: '背包清單' },
            { id: 'enhance', label: '連衝強化', section: 'enhance', opts: { compact: true, showExpandBtn: true } },
            { id: 'bag', label: '清倉／倉庫', section: 'bag', opts: { compact: true, showExpandBtn: true } }
        ],
        items: [
            { id: 'native', label: '背包清單' },
            { id: 'enhance', label: '連衝強化', section: 'enhance', opts: { compact: true, showExpandBtn: true } },
            { id: 'bag', label: '清倉／倉庫', section: 'bag', opts: { compact: true, showExpandBtn: true } }
        ],
        audit: [
            { id: 'native', label: '本圖統計' },
            { id: 'analytics', label: '掛機總覽', section: 'analytics', opts: { compact: true, showExpandBtn: true } },
            { id: 'history', label: '離線紀錄', custom: 'history' },
            { id: 'vault', label: '存檔備份', custom: 'vault' }
        ],
        automation: [
            { id: 'native', label: '掛機設定' },
            { id: 'smartafk', label: '智慧掛機', section: 'smartafk', opts: { compact: true, showExpandBtn: true } },
            { id: 'sandbox', label: '魔改沙盒', section: 'sandbox', opts: { compact: true, showExpandBtn: true } },
            { id: 'plugins', label: '系統與外掛', custom: 'plugins' }
        ]
    };

    var BAG_TABS = ['weapons', 'armors', 'items'];
    var SNAPSHOT_ERR_MAP = {
        sandbox_active: '請先退出魔改沙盒再進行存檔備份或還原',
        not_found: '找不到指定的存檔備份',
        not_active_writer: '目前為唯讀分頁，請關閉其他遊戲分頁後再還原',
        stale_tab_reload: '其他分頁可能已更新存檔，請先重新整理頁面再操作',
        pre_backup_failed: '還原前建立自動備份失敗，已保留目前進度',
        rollback_failed: '還原失敗且無法自動回復，請使用「還原前自動備份」復原',
        checksum_mismatch: '備份資料驗證未通過，已保留目前進度'
    };

    var state = {
        initialized: false,
        mainTab: 'stats',
        subTab: 'native',
        lastBagTab: 'weapons',
        squadCmdActive: false,
        inSquadRender: false,
        assistTimer: null,
        assistAdvice: [],
        assistPopoverOpen: false
    };

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function hasLoadedPlayer() {
        return typeof player !== 'undefined' && player && !!player.cls;
    }

    function isGameVisible() {
        if (typeof document === 'undefined') return false;
        var gs = document.getElementById('game-screen');
        return !!(gs && (!gs.classList || !gs.classList.contains('hidden')));
    }

    function isSandboxRunning() {
        return !!(root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function' && root.MOD_SANDBOX_RULES.isActive());
    }

    function triggerRpgWarmup() {
        try {
            if (root.MOD_RPG && typeof root.MOD_RPG.warmup === 'function') {
                root.MOD_RPG.warmup().catch(function () {});
            }
        } catch (e) {}
    }

    function ensureBaseStyle() {
        if (typeof document === 'undefined' || !document.head) return;
        if (document.getElementById(BASE_STYLE_ID)) return;
        var st = document.createElement('style');
        st.id = BASE_STYLE_ID;
        st.textContent = [
            'html.l1-integrated #mod-inline-rpg-btn{background:#0c4a6e;color:#e0f2fe;border:1px solid #38bdf8;border-radius:5px;padding:4px 10px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;}',
            'html.l1-integrated #mod-inline-rpg-btn .mod-rpg-lbl-short{display:none;}',
            'html.l1-integrated #map-view-panel > .panel-header{flex-wrap:wrap;gap:6px 8px;}',
            'html.l1-integrated #map-view-panel > .panel-header > span{white-space:nowrap;flex-shrink:0;}',
            'html.l1-integrated #map-view-panel > .panel-header > div{flex-wrap:wrap;justify-content:flex-end;gap:4px !important;max-width:100%;min-width:0;margin-left:auto;}',
            '@media (min-width:769px) and (max-width:1460px){',
            '  html.l1-integrated #map-view-panel > .panel-header > div > button{padding:3px 7px !important;font-size:12px !important;min-width:0 !important;}',
            '  html.l1-integrated #map-view-panel > .panel-header select{font-size:12px !important;padding:3px 6px !important;max-width:136px;}',
            '}',
            'html.l1-integrated #mod-login-rpg-btn{margin-top:6px;width:100%;padding:8px 12px;font-weight:700;cursor:pointer;}',
            'html.l1-integrated #mod-assist-badge{margin-left:auto;margin-right:4px;background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:1px 7px;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:3px;line-height:1.3;}',
            'html.l1-integrated #mod-assist-badge-m{background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:1px 6px;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:2px;margin-left:4px;}',
            'html.l1-integrated #mod-assist-badge[data-level="high"],html.l1-integrated #mod-assist-badge-m[data-level="high"]{border-color:#ef4444;color:#fecaca;}',
            'html.l1-integrated #mod-assist-badge[data-level="medium"],html.l1-integrated #mod-assist-badge-m[data-level="medium"]{border-color:#f59e0b;color:#fde68a;}',
            '#mod-assist-popover{display:none;position:fixed;z-index:160000;max-height:76vh;flex-direction:column;background:#0f172a;border:1px solid #475569;border-radius:8px;color:#e2e8f0;box-shadow:0 14px 36px rgba(0,0,0,0.85);overflow:hidden;font-family:system-ui,-apple-system,"Microsoft JhengHei",sans-serif;}',
            '#mod-assist-popover .mod-assist-hd{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-bottom:1px solid #1e293b;background:#0b1220;font-size:13px;}',
            '#mod-assist-popover #mod-assist-pop-close{background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:4px;padding:2px 8px;cursor:pointer;font-size:12px;}',
            '#mod-assist-popover #mod-assist-pop-body{padding:10px 12px;overflow:auto;display:flex;flex-direction:column;gap:8px;}',
            '#mod-assist-popover .mod-assist-status{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;color:#94a3b8;padding:5px 8px;background:#0b1220;border:1px solid #1e293b;border-radius:6px;}',
            '#mod-assist-popover .mod-assist-mode{padding:1px 6px;border-radius:4px;font-weight:700;color:#fff;}',
            '#mod-assist-popover .mod-assist-mode.is-formal{background:#0f766e;}',
            '#mod-assist-popover .mod-assist-mode.is-sandbox{background:#6b21a8;}',
            '#mod-assist-popover .mod-assist-list{display:flex;flex-direction:column;gap:6px;}',
            '#mod-assist-popover .mod-assist-item{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 9px;background:#0b1220;border:1px solid #1e293b;border-left:3px solid #38bdf8;border-radius:6px;}',
            '#mod-assist-popover .mod-assist-item[data-level="high"]{border-left-color:#ef4444;}',
            '#mod-assist-popover .mod-assist-item[data-level="medium"]{border-left-color:#f59e0b;}',
            '#mod-assist-popover .mod-assist-title{font-size:12px;font-weight:700;color:#f8fafc;}',
            '#mod-assist-popover .mod-assist-detail{font-size:11px;color:#94a3b8;margin-top:2px;}',
            '#mod-assist-popover .mod-assist-go{background:#1e40af;color:#fff;border:1px solid #60a5fa;border-radius:4px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;flex-shrink:0;}',
            '#mod-assist-popover .mod-assist-empty{padding:12px;text-align:center;font-size:12px;color:#94a3b8;background:#0b1220;border-radius:6px;}',
            '#mod-assist-popover .mod-assist-foot{display:flex;gap:6px;flex-wrap:wrap;justify-content:space-between;padding:8px 12px;border-top:1px solid #1e293b;background:#0b1220;}',
            '#mod-assist-popover .mod-assist-foot button{flex:1;min-width:90px;background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:5px 7px;font-size:11px;font-weight:700;cursor:pointer;}',
            'html.l1-integrated #mod-right-subbar{display:flex;gap:4px;flex-wrap:wrap;padding:5px 6px;background:#0f172a;border:1px solid #334155;border-radius:6px;}',
            'html.l1-integrated #mod-right-subbar.hidden{display:none !important;}',
            'html.l1-integrated #mod-right-subbar .mod-subtab-btn{flex:1 1 auto;padding:4px 8px;font-size:12px;font-weight:700;background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:4px;cursor:pointer;white-space:nowrap;}',
            'html.l1-integrated #mod-right-subbar .mod-subtab-btn.is-active{background:#1d4ed8;color:#fff;border-color:#60a5fa;}',
            'html.l1-integrated #tab-content-panel.mod-hide-isearch > #afk-isearch{display:none !important;}',
            'html.l1-integrated .mod-wb-host.mod-wb-compact [style*="minmax(260px"],html.l1-integrated .mod-wb-host.mod-wb-compact [style*="minmax(280px"],html.l1-integrated .mod-wb-host.mod-wb-compact [style*="minmax(290px"]{grid-template-columns:1fr !important;}',
            'html.l1-integrated #mod-wh-sidebyside-btn{margin-left:auto;margin-right:6px;background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:3px 9px;font-size:12px;font-weight:700;cursor:pointer;}',
            '@media (max-width:768px),(max-height:520px) and (pointer:coarse){',
            '  html.l1-integrated #mod-inline-rpg-btn .mod-rpg-lbl-full{display:none;}',
            '  html.l1-integrated #mod-inline-rpg-btn .mod-rpg-lbl-short{display:inline;}',
            '  html.l1-integrated #map-view-panel > .panel-header > div > button:not(#btn-revive):not(#btn-revive-inplace){flex:1 1 calc(24% - 4px) !important;min-width:0 !important;padding:4px 4px !important;font-size:12px !important;}',
            '  html.l1-integrated body.m-mobile #tab-content-panel:not(.equipment-panel-host) > #mod-inline-pane{height:auto !important;overflow:visible !important;}',
            '}'
        ].join('\n');
        document.head.appendChild(st);
    }

    // ── ① 冒險地圖標題列 ＋ 登入頁：討伐殿堂原生按鈕 ────────────────────────
    function injectMapAndLoginButtons() {
        var hdrRight = document.querySelector('#map-view-panel > .panel-header > div');
        if (hdrRight && !document.getElementById('mod-inline-rpg-btn')) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'mod-inline-rpg-btn';
            btn.title = '進入 2D 斜角 RPG 討伐殿堂';
            btn.innerHTML = '<span class="mod-rpg-lbl-full">討伐殿堂</span><span class="mod-rpg-lbl-short">討伐</span>';
            btn.addEventListener('pointerenter', triggerRpgWarmup, { once: true });
            btn.addEventListener('focus', triggerRpgWarmup, { once: true });
            btn.addEventListener('click', function () {
                triggerRpgWarmup();
                if (root.MOD_RPG && typeof root.MOD_RPG.open === 'function') root.MOD_RPG.open();
            });
            var pandoraBtn = document.getElementById('btn-pandora-shortcut');
            if (pandoraBtn && pandoraBtn.parentNode === hdrRight) {
                hdrRight.insertBefore(btn, pandoraBtn);
            } else {
                hdrRight.insertBefore(btn, hdrRight.firstChild);
            }
        }

        var menu = document.getElementById('main-menu');
        if (menu && !document.getElementById('mod-login-rpg-btn')) {
            var lBtn = document.createElement('button');
            lBtn.type = 'button';
            lBtn.id = 'mod-login-rpg-btn';
            lBtn.className = 'btn';
            lBtn.textContent = '2D 討伐殿堂';
            lBtn.addEventListener('pointerenter', triggerRpgWarmup, { once: true });
            lBtn.addEventListener('focus', triggerRpgWarmup, { once: true });
            lBtn.addEventListener('click', function () {
                triggerRpgWarmup();
                if (root.MOD_RPG && typeof root.MOD_RPG.open === 'function') root.MOD_RPG.open();
            });
            var startBtn = document.getElementById('btn-start-menu');
            var stgWrap = document.getElementById('afk-stg-wrap');
            if (startBtn && startBtn.parentNode === menu) {
                menu.insertBefore(lBtn, startBtn.nextSibling);
            } else if (stgWrap && stgWrap.parentNode === menu) {
                menu.insertBefore(lBtn, stgWrap);
            } else {
                menu.appendChild(lBtn);
            }
        }
    }

    // ── ② 角色狀態標題列：🕯️ 助手徽章與抽屜 ────────────────────────────────
    function highestAdviceLevel(list) {
        if (!Array.isArray(list) || !list.length) return 'none';
        for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].level === 'high') return 'high';
        }
        for (var j = 0; j < list.length; j++) {
            if (list[j] && list[j].level === 'medium') return 'medium';
        }
        return 'low';
    }

    function ensureAssistBadges() {
        var hdr = document.querySelector('#status-panel > .panel-header');
        if (hdr && !document.getElementById('mod-assist-badge')) {
            var b = document.createElement('button');
            b.type = 'button';
            b.id = 'mod-assist-badge';
            b.title = '本地遊戲助手與系統狀態';
            b.setAttribute('data-level', 'none');
            b.innerHTML = '<span class="mod-assist-ico" aria-hidden="true" style="display:inline-block;width:14px;height:15px;vertical-align:-3px;margin-right:2px;background:url(rpg/ui/l1_menu_icons_hd.png?v=l1hd2) 25% 100% / 500% 200% no-repeat;image-rendering:auto"></span><span id="mod-assist-cnt"></span>';
            b.addEventListener('click', function (ev) {
                ev.stopPropagation();
                toggleAssistPopover(b);
            });
            var stCls = document.getElementById('st-class');
            if (stCls && stCls.parentNode === hdr) hdr.insertBefore(b, stCls);
            else hdr.appendChild(b);
        }

        var msRow1 = document.querySelector('#m-status .ms-row1');
        if (msRow1 && !document.getElementById('mod-assist-badge-m')) {
            var bm = document.createElement('button');
            bm.type = 'button';
            bm.id = 'mod-assist-badge-m';
            bm.title = '本地遊戲助手與系統狀態';
            bm.setAttribute('data-level', 'none');
            bm.innerHTML = '<span class="mod-assist-ico" aria-hidden="true" style="display:inline-block;width:14px;height:15px;vertical-align:-3px;margin-right:2px;background:url(rpg/ui/l1_menu_icons_hd.png?v=l1hd2) 25% 100% / 500% 200% no-repeat;image-rendering:auto"></span><span id="mod-assist-cnt-m"></span>';
            bm.addEventListener('click', function (ev) {
                ev.stopPropagation();
                toggleAssistPopover(bm);
            });
            msRow1.appendChild(bm);
        }
    }

    function applyBadgeAppearance(list) {
        var cnt = Array.isArray(list) ? list.length : 0;
        var lvl = highestAdviceLevel(list);
        [['mod-assist-badge', 'mod-assist-cnt'], ['mod-assist-badge-m', 'mod-assist-cnt-m']].forEach(function (pair) {
            var btn = document.getElementById(pair[0]);
            var sp = document.getElementById(pair[1]);
            if (btn) btn.setAttribute('data-level', lvl);
            if (sp) sp.textContent = cnt > 0 ? String(cnt) : '';
        });
    }

    async function refreshAssistBadge() {
        ensureAssistBadges();
        if (!isGameVisible() || !hasLoadedPlayer()) return state.assistAdvice;
        if (root.MOD_ASSISTANT && typeof root.MOD_ASSISTANT.getLiveAdvice === 'function') {
            try {
                state.assistAdvice = await root.MOD_ASSISTANT.getLiveAdvice();
            } catch (e) {}
        } else {
            state.assistAdvice = [];
        }
        applyBadgeAppearance(state.assistAdvice);
        if (state.assistPopoverOpen) renderAssistPopoverContent();
        return state.assistAdvice;
    }

    function renderAssistPopoverContent() {
        var pop = document.getElementById('mod-assist-popover');
        if (!pop) return;
        var body = pop.querySelector('#mod-assist-pop-body');
        if (!body) return;

        var sbActive = isSandboxRunning();
        var diag = root.MOD_DIAG && typeof root.MOD_DIAG.collectReport === 'function' ? root.MOD_DIAG.collectReport() : null;
        var rt = diag && diag.runtime;
        var lsPct = (root.MOD_ASSISTANT && typeof root.MOD_ASSISTANT.estimateLocalStoragePct === 'function')
            ? root.MOD_ASSISTANT.estimateLocalStoragePct()
            : 0;

        var statusHtml = [
            '<div class="mod-assist-status">',
            '  <span class="mod-assist-mode ' + (sbActive ? 'is-sandbox' : 'is-formal') + '">' + (sbActive ? '🧪 獨立沙盒模式' : '🛡️ 正式放置模式') + '</span>',
            '  <span>讀寫：' + (rt && rt.isWriter ? '主控寫入中' : '唯讀保護中') + ' ｜ 空間：' + lsPct + '%</span>',
            '</div>'
        ].join('');

        var topAdvice = (state.assistAdvice || []).slice(0, 5);
        var adviceHtml = topAdvice.length ? topAdvice.map(function (a) {
            return '<div class="mod-assist-item" data-level="' + esc(a.level || 'low') + '">'
                + '<div class="mod-assist-txt"><div class="mod-assist-title">' + esc(a.title) + '</div><div class="mod-assist-detail">' + esc(a.detail) + '</div></div>'
                + '<button type="button" class="mod-assist-go" data-assist-go="' + esc(a.actionTarget) + '">' + esc(a.actionLabel) + '</button>'
                + '</div>';
        }).join('') : '<div class="mod-assist-empty">目前角色與儲存狀態良好，無急需處理事項。</div>';

        body.innerHTML = statusHtml + '<div class="mod-assist-list">' + adviceHtml + '</div>';
        body.querySelectorAll('[data-assist-go]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var tgt = btn.getAttribute('data-assist-go');
                closeAssistPopover();
                navigate(tgt);
            });
        });
    }

    function positionAssistPopover(pop, anchorEl) {
        if (!pop) return;
        var vw = root.innerWidth || 1280;
        var vh = root.innerHeight || 800;
        var rect = anchorEl && anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : { left: 16, bottom: 80, right: 200, top: 40 };
        var width = Math.min(360, vw - 24);
        var left = Math.max(12, Math.min(rect.left, vw - width - 12));
        var top = Math.min(rect.bottom + 6, Math.max(48, vh - 320));
        pop.style.width = width + 'px';
        pop.style.left = left + 'px';
        pop.style.top = top + 'px';
    }

    function openAssistPopover(anchorEl) {
        var pop = document.getElementById('mod-assist-popover');
        if (!pop) {
            pop = document.createElement('div');
            pop.id = 'mod-assist-popover';
            pop.innerHTML = [
                '<div class="mod-assist-hd">',
                '  <strong>🕯️ 本地遊戲助手與診斷</strong>',
                '  <button type="button" id="mod-assist-pop-close" title="關閉">✕</button>',
                '</div>',
                '<div id="mod-assist-pop-body">載入中…</div>',
                '<div class="mod-assist-foot">',
                '  <button type="button" data-pop-nav="vault">💾 存檔備份</button>',
                '  <button type="button" data-pop-nav="settings:plugins">🔌 系統與外掛</button>',
                '  <button type="button" data-pop-wb="1">🧰 寬版工作台</button>',
                '</div>'
            ].join('');
            document.body.appendChild(pop);
            pop.querySelector('#mod-assist-pop-close').addEventListener('click', closeAssistPopover);
            pop.querySelectorAll('[data-pop-nav]').forEach(function (b) {
                b.addEventListener('click', function () {
                    var tgt = b.getAttribute('data-pop-nav');
                    closeAssistPopover();
                    navigate(tgt);
                });
            });
            var wbBtn = pop.querySelector('[data-pop-wb]');
            if (wbBtn) {
                wbBtn.addEventListener('click', function () {
                    closeAssistPopover();
                    if (root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.open === 'function') root.MOD_WORKBENCH.open();
                });
            }
        }
        state.assistPopoverOpen = true;
        pop.style.display = 'flex';
        positionAssistPopover(pop, anchorEl);
        renderAssistPopoverContent();
        refreshAssistBadge();
    }

    function closeAssistPopover() {
        state.assistPopoverOpen = false;
        var pop = document.getElementById('mod-assist-popover');
        if (pop) pop.style.display = 'none';
    }

    function toggleAssistPopover(anchorEl) {
        if (state.assistPopoverOpen) closeAssistPopover();
        else openAssistPopover(anchorEl);
    }

    // ── ③ 左欄隊伍與夥伴（#squad-panel）→ 第 3 分頁「戰術指揮」 ─────────────
    function ensureSquadIntegration() {
        var body = document.getElementById('squad-body');
        var btnSkill = document.getElementById('squad-tab-btn-skill');
        var tabSkill = document.getElementById('squad-tab-skill');
        if (!body || !btnSkill || !tabSkill) return;

        if (!document.getElementById('squad-tab-btn-cmd')) {
            var btnRow = btnSkill.parentNode;
            var btnCmd = document.createElement('button');
            btnCmd.id = 'squad-tab-btn-cmd';
            btnCmd.type = 'button';
            btnCmd.className = 'flex-1 py-1 text-sm font-bold rounded border';
            btnCmd.style.cssText = 'background:#334155;border-color:#475569;color:#cbd5e1;';
            btnCmd.textContent = document.getElementById('squad-tab-btn-tactic') ? '戰績換裝' : '戰術指揮';
            btnCmd.addEventListener('click', function () {
                if (typeof root.switchSquadTab === 'function') root.switchSquadTab('cmd');
            });
            btnRow.appendChild(btnCmd);
        }

        if (!document.getElementById('squad-tab-cmd')) {
            var tabCmd = document.createElement('div');
            tabCmd.id = 'squad-tab-cmd';
            tabCmd.className = 'hidden flex flex-col gap-2 mod-wb-host mod-wb-compact';
            tabSkill.parentNode.insertBefore(tabCmd, tabSkill.nextSibling);
        }

        if (typeof root.renderSquadPanel === 'function' && !root.renderSquadPanel.__modShellWrapped) {
            var origRenderSquad = root.renderSquadPanel;
            var wrappedRenderSquad = function () {
                state.inSquadRender = true;
                try {
                    return origRenderSquad.apply(this, arguments);
                } finally {
                    state.inSquadRender = false;
                }
            };
            wrappedRenderSquad.__modShellWrapped = true;
            root.renderSquadPanel = wrappedRenderSquad;
        }

        if (typeof root.switchSquadTab === 'function' && !root.switchSquadTab.__modShellWrapped) {
            var origSwitchSquad = root.switchSquadTab;
            var wrappedSquad = function (t) {
                var btnCmd = document.getElementById('squad-tab-btn-cmd');
                var tabCmd = document.getElementById('squad-tab-cmd');
                var tabTeam = document.getElementById('squad-tab-team');
                var tabSkillEl = document.getElementById('squad-tab-skill');
                var tabTacticEl = document.getElementById('squad-tab-tactic');
                var btnTeam = document.getElementById('squad-tab-btn-team');
                var btnSkillEl = document.getElementById('squad-tab-btn-skill');
                var btnTacticEl = document.getElementById('squad-tab-btn-tactic');

                function applyCmdView(mountIfNeeded) {
                    if (tabTeam) tabTeam.classList.add('hidden');
                    if (tabSkillEl) tabSkillEl.classList.add('hidden');
                    if (tabTacticEl) tabTacticEl.classList.add('hidden');
                    if (tabCmd) tabCmd.classList.remove('hidden');
                    [btnTeam, btnSkillEl, btnTacticEl].forEach(function (b) {
                        if (!b) return;
                        b.style.background = '#334155';
                        b.style.borderColor = '#475569';
                        b.style.color = '#cbd5e1';
                    });
                    if (btnCmd) {
                        btnCmd.style.background = '#b45309';
                        btnCmd.style.borderColor = '#f59e0b';
                        btnCmd.style.color = '#ffffff';
                    }
                    if (mountIfNeeded && tabCmd && root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.mountSection === 'function') {
                        root.MOD_WORKBENCH.mountSection('squad', tabCmd, { compact: true, showExpandBtn: true });
                    }
                }

                if (t === 'cmd') {
                    state.squadCmdActive = true;
                    applyCmdView(true);
                    return;
                }

                if (state.inSquadRender && state.squadCmdActive) {
                    origSwitchSquad.apply(this, arguments);
                    applyCmdView(false);
                    return;
                }

                state.squadCmdActive = false;
                if (tabCmd) tabCmd.classList.add('hidden');
                if (btnCmd) {
                    btnCmd.style.background = '#334155';
                    btnCmd.style.borderColor = '#475569';
                    btnCmd.style.color = '#cbd5e1';
                }
                if (tabCmd && root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.unmountSection === 'function') {
                    root.MOD_WORKBENCH.unmountSection(tabCmd);
                }
                return origSwitchSquad.apply(this, arguments);
            };
            wrappedSquad.__modShellWrapped = true;
            root.switchSquadTab = wrappedSquad;
        }
    }

    // ── ④ 右欄脈絡次導覽列（#mod-right-subbar）＋ 內嵌宿主（#mod-inline-pane）
    function ensureRightPanelHosts() {
        var colRight = document.getElementById('col-right');
        var contentPanel = document.getElementById('tab-content-panel');
        if (!colRight || !contentPanel) return null;

        var subbar = document.getElementById('mod-right-subbar');
        if (!subbar) {
            subbar = document.createElement('div');
            subbar.id = 'mod-right-subbar';
            subbar.className = 'hidden';
            colRight.insertBefore(subbar, contentPanel);
        }

        var pane = document.getElementById('mod-inline-pane');
        if (!pane) {
            pane = document.createElement('div');
            pane.id = 'mod-inline-pane';
            pane.className = 'hidden p-3 overflow-y-auto h-full flex-col gap-2 mod-wb-host mod-wb-compact';
            contentPanel.appendChild(pane);
        }
        return { subbar: subbar, pane: pane, contentPanel: contentPanel };
    }

    function renderCustomHistory(pane) {
        var histRows = [];
        try {
            if (typeof localStorage !== 'undefined') {
                for (var s = 1; s <= 16; s++) {
                    var raw = localStorage.getItem('afk_hist_' + s);
                    if (!raw) continue;
                    var arr = JSON.parse(raw);
                    if (!Array.isArray(arr) || !arr.length) continue;
                    var sum = (typeof slotSummary === 'function') ? slotSummary(s) : null;
                    var rName = (sum && (sum.name || sum.cls)) || ('存檔 ' + s);
                    arr.slice(-3).forEach(function (entry) {
                        histRows.push({ slot: s, role: rName, entry: entry });
                    });
                }
            }
        } catch (e) {}
        histRows.sort(function (a, b) {
            var ta = Number((a.entry && (a.entry.to || a.entry.ts || a.entry.end)) || 0);
            var tb = Number((b.entry && (b.entry.to || b.entry.ts || b.entry.end)) || 0);
            return tb - ta;
        });

        var hasFullModal = !!(root.AFK_SETTINGS && Array.isArray(root.AFK_SETTINGS._items) && root.AFK_SETTINGS._items.some(function (it) {
            return it && String(it.label || '').indexOf('離線') >= 0;
        }));

        var cards = histRows.slice(0, 8).map(function (row) {
            var e = row.entry || {};
            var endTs = Number(e.to || e.ts || e.end || 0);
            var timeStr = endTs ? new Date(endTs).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '最近離線';
            var durMin = Math.round(Number(e.durMs || e.ms || 0) / 60000);
            var expVal = Number(e.exp || 0).toLocaleString();
            var goldVal = Number(e.gold || 0).toLocaleString();
            var mapName = e.mapName || e.map || '未知獵場';
            return '<div style="background:#0b1220;border:1px solid #334155;border-radius:6px;padding:8px 10px;display:flex;flex-direction:column;gap:4px;font-size:12px">'
                + '<div style="display:flex;justify-content:space-between;gap:6px"><strong style="color:#fde68a">' + esc(row.role) + '</strong><span style="color:#94a3b8;font-size:11px">' + esc(timeStr) + (durMin > 0 ? (' · ' + durMin + '分') : '') + '</span></div>'
                + '<div style="color:#cbd5e1;font-size:11px">獵場：' + esc(mapName) + '</div>'
                + '<div style="display:flex;gap:12px;font-size:11px"><span style="color:#7dd3fc">EXP +' + expVal + '</span><span style="color:#fde047">金幣 +' + goldVal + '</span></div>'
                + '</div>';
        }).join('');

        pane.innerHTML = [
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">',
            '  <span style="font-size:12px;font-weight:700;color:#fde68a">⏱️ 離線掛機近期摘要（唯讀）</span>',
            hasFullModal ? '  <button type="button" id="mod-inline-hist-full" style="background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:3px 9px;cursor:pointer;font-size:11px;font-weight:700">📜 完整比較視窗</button>' : '',
            '</div>',
            '<div style="display:flex;flex-direction:column;gap:6px">' + (cards || '<div style="padding:18px;text-align:center;color:#94a3b8;font-size:12px;background:#0b1220;border:1px solid #334155;border-radius:6px">尚無離線掛機結算紀錄（登出放置後自動紀錄）。</div>') + '</div>'
        ].join('');

        var fullBtn = pane.querySelector('#mod-inline-hist-full');
        if (fullBtn) {
            fullBtn.addEventListener('click', function () {
                var item = root.AFK_SETTINGS && Array.isArray(root.AFK_SETTINGS._items)
                    ? root.AFK_SETTINGS._items.find(function (it) { return it && String(it.label || '').indexOf('離線') >= 0; })
                    : null;
                if (item && typeof item.onClick === 'function') item.onClick();
            });
        }
    }

    async function renderCustomVault(pane) {
        var sbOn = isSandboxRunning();
        var diag = root.MOD_DIAG && typeof root.MOD_DIAG.collectReport === 'function' ? root.MOD_DIAG.collectReport() : null;
        var rt = diag && diag.runtime;
        var lsPct = root.MOD_ASSISTANT && typeof root.MOD_ASSISTANT.estimateLocalStoragePct === 'function' ? root.MOD_ASSISTANT.estimateLocalStoragePct() : 0;

        pane.innerHTML = [
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">',
            '  <strong style="font-size:12px;color:#fde68a">💾 存檔保險箱與空間診斷</strong>',
            '  <button type="button" id="mod-ivault-modal-btn" style="background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:3px 9px;cursor:pointer;font-size:11px;font-weight:700">⛶ 獨立視窗</button>',
            '</div>',
            '<div style="display:flex;gap:6px;flex-wrap:wrap">',
            '  <button type="button" id="mod-ivault-now" ' + (sbOn ? 'disabled title="請先退出魔改沙盒再操作" ' : '') + 'style="background:#0284c7;color:#fff;border:1px solid #38bdf8;border-radius:5px;padding:5px 10px;cursor:' + (sbOn ? 'not-allowed' : 'pointer') + ';font-size:12px;font-weight:700;opacity:' + (sbOn ? '0.45' : '1') + '">+ 建立新備份</button>',
            '  <button type="button" id="mod-ivault-pin" ' + (sbOn ? 'disabled title="請先退出魔改沙盒再操作" ' : '') + 'style="background:#0f766e;color:#fff;border:1px solid #14b8a6;border-radius:5px;padding:5px 10px;cursor:' + (sbOn ? 'not-allowed' : 'pointer') + ';font-size:12px;font-weight:700;opacity:' + (sbOn ? '0.45' : '1') + '">📌 鎖定備份</button>',
            '  <button type="button" id="mod-ivault-diag" style="background:#334155;color:#f8fafc;border:1px solid #475569;border-radius:5px;padding:5px 10px;cursor:pointer;font-size:12px">📊 重新量測</button>',
            '</div>',
            '<div id="mod-ivault-status" style="padding:6px 9px;font-size:11px;border-radius:6px;background:#0b1220;border:1px solid #334155;color:' + (sbOn ? '#fbbf24' : '#93c5fd') + '">'
                + (sbOn
                    ? '目前處於魔改沙盒模式，請先退出沙盒再建立或還原存檔備份。'
                    : ('模式：' + (rt && rt.mode === 'RPG' ? '2D 斜角 RPG' : '經典放置') + ' ｜ 寫入：' + (rt && rt.isWriter ? '主控' : '唯讀') + ' ｜ 空間：' + lsPct + '%'))
                + '</div>',
            '<div id="mod-ivault-list" style="display:flex;flex-direction:column;gap:6px">載入中…</div>'
        ].join('');

        var modalBtn = pane.querySelector('#mod-ivault-modal-btn');
        if (modalBtn) {
            modalBtn.addEventListener('click', function () {
                if (root.MOD_PRIVATE_HUB && typeof root.MOD_PRIVATE_HUB.openVaultModal === 'function') {
                    root.MOD_PRIVATE_HUB.openVaultModal();
                }
            });
        }

        var statusEl = pane.querySelector('#mod-ivault-status');
        var listEl = pane.querySelector('#mod-ivault-list');
        async function loadList() {
            if (!listEl) return;
            if (!root.MOD_SNAPSHOTS) {
                listEl.innerHTML = '<div style="color:#94a3b8;font-size:12px">備份功能尚未就緒，請重新整理頁面再試。</div>';
                return;
            }
            try {
                var list = await root.MOD_SNAPSHOTS.listSnapshots();
                if (!list.length) {
                    listEl.innerHTML = '<div style="color:#94a3b8;font-size:12px;padding:10px;background:#0b1220;border:1px solid #334155;border-radius:6px">目前尚無存檔備份，點擊上方按鈕即可建立第一份獨立備份。</div>';
                    return;
                }
                var sbNow = isSandboxRunning();
                listEl.innerHTML = list.map(function (s) {
                    var t = new Date(s.createdAt).toLocaleString();
                    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:7px 9px;border:1px solid #334155;border-radius:6px;background:#0b1220;font-size:12px">'
                        + '<div style="min-width:0"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><strong>' + (s.locked ? '📌 ' : '') + esc(s.label) + '</strong></div>'
                        + '<div style="color:#94a3b8;font-size:11px">' + esc(t) + '｜' + esc(s.roleName) + (s.roleLv ? ' Lv.' + s.roleLv : '') + '</div></div>'
                        + '<div style="display:flex;gap:5px;flex-shrink:0">'
                        + '  <button type="button" data-iv-act="restore" data-iv-id="' + esc(s.id) + '" ' + (sbNow ? 'disabled ' : '') + 'style="background:#b45309;color:#fff;border:1px solid #f59e0b;border-radius:4px;padding:3px 8px;cursor:' + (sbNow ? 'not-allowed' : 'pointer') + ';font-size:11px;opacity:' + (sbNow ? '0.45' : '1') + '">還原</button>'
                        + '  <button type="button" data-iv-act="del" data-iv-id="' + esc(s.id) + '" ' + (sbNow ? 'disabled ' : '') + 'style="background:#334155;color:#f87171;border:1px solid #475569;border-radius:4px;padding:3px 8px;cursor:' + (sbNow ? 'not-allowed' : 'pointer') + ';font-size:11px;opacity:' + (sbNow ? '0.45' : '1') + '">刪除</button>'
                        + '</div></div>';
                }).join('');
            } catch (err) {
                listEl.innerHTML = '<div style="color:#fca5a5;font-size:12px">無法讀取存檔備份。</div>';
            }
        }

        var diagBtn = pane.querySelector('#mod-ivault-diag');
        if (diagBtn) diagBtn.addEventListener('click', function () { renderCustomVault(pane); });
        var nowBtn = pane.querySelector('#mod-ivault-now');
        if (nowBtn) nowBtn.addEventListener('click', async function () {
            if (isSandboxRunning()) { if (statusEl) { statusEl.textContent = SNAPSHOT_ERR_MAP.sandbox_active; statusEl.style.color = '#fbbf24'; } return; }
            try {
                var r = await root.MOD_SNAPSHOTS.createSnapshot('手動備份');
                if (r && !r.ok && statusEl) { statusEl.textContent = r.message || SNAPSHOT_ERR_MAP[r.reason] || '建立備份失敗'; statusEl.style.color = '#fca5a5'; }
            } catch (eNow) {
                if (statusEl) { statusEl.textContent = '建立備份失敗，請稍後再試'; statusEl.style.color = '#fca5a5'; }
            }
            await loadList();
        });
        var pinBtn = pane.querySelector('#mod-ivault-pin');
        if (pinBtn) pinBtn.addEventListener('click', async function () {
            if (isSandboxRunning()) { if (statusEl) { statusEl.textContent = SNAPSHOT_ERR_MAP.sandbox_active; statusEl.style.color = '#fbbf24'; } return; }
            try {
                var r = await root.MOD_SNAPSHOTS.createSnapshot('重要里程碑備份', { locked: true });
                if (r && !r.ok && statusEl) { statusEl.textContent = r.message || SNAPSHOT_ERR_MAP[r.reason] || '建立備份失敗'; statusEl.style.color = '#fca5a5'; }
            } catch (ePin) {
                if (statusEl) { statusEl.textContent = '建立備份失敗，請稍後再試'; statusEl.style.color = '#fca5a5'; }
            }
            await loadList();
        });
        if (listEl) listEl.addEventListener('click', async function (ev) {
            var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-iv-act]') : null;
            if (!btn) return;
            var id = btn.getAttribute('data-iv-id');
            var act = btn.getAttribute('data-iv-act');
            if (act === 'del') {
                if (isSandboxRunning()) { statusEl.textContent = SNAPSHOT_ERR_MAP.sandbox_active; statusEl.style.color = '#fbbf24'; return; }
                try { await root.MOD_SNAPSHOTS.deleteSnapshot(id); } catch (eDel) {
                    if (statusEl) { statusEl.textContent = '刪除備份失敗'; statusEl.style.color = '#fca5a5'; }
                }
                await loadList();
            } else if (act === 'restore') {
                if (isSandboxRunning()) { statusEl.textContent = SNAPSHOT_ERR_MAP.sandbox_active; statusEl.style.color = '#fbbf24'; return; }
                var ok = typeof confirm === 'function' ? confirm('還原此備份前會自動備份目前進度，並重新整理頁面。確定還原？') : true;
                if (!ok) return;
                try {
                    var res = await root.MOD_SNAPSHOTS.restoreSnapshot(id);
                    if (res && res.ok) location.reload();
                    else { statusEl.textContent = (res && (res.message || SNAPSHOT_ERR_MAP[res.reason])) || '還原失敗'; statusEl.style.color = '#fca5a5'; }
                } catch (eRes) {
                    if (statusEl) { statusEl.textContent = '還原時發生異常，請改用「還原前自動備份」復原'; statusEl.style.color = '#fca5a5'; }
                }
            }
        });
        await loadList();
    }

    function renderCustomPlugins(pane) {
        var modToggles = [];
        if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.list === 'function') {
            modToggles = root.AFK_TOGGLES.list().filter(function (t) { return t && /^mod_/.test(t.id); });
        }

        var togglesHtml = modToggles.length ? modToggles.map(function (t) {
            var on = root.AFK_TOGGLES.enabled(t.id);
            return '<label style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;border-bottom:1px solid #1e293b;cursor:pointer;font-size:12px">'
                + '<span><strong>' + esc(t.name) + '</strong><div style="font-size:10px;color:#94a3b8">' + esc(t.desc || '') + '</div></span>'
                + '<input type="checkbox" data-inline-mod-toggle="' + esc(t.id) + '"' + (on ? ' checked' : '') + ' />'
                + '</label>';
        }).join('') : '<div style="padding:8px;color:#94a3b8;font-size:12px">目前沒有可調整的模組清單。</div>';

        var extraTools = [];
        if (root.AFK_DEX_API && typeof root.AFK_DEX_API.open === 'function') {
            extraTools.push({ id: 'dex', label: '怪物/掉落查詢', fn: function () { root.AFK_DEX_API.open(); } });
        }
        if (root.AFK_WIKI_API && typeof root.AFK_WIKI_API.open === 'function') {
            extraTools.push({ id: 'wiki', label: '遊戲小百科', fn: function () { root.AFK_WIKI_API.open(); } });
        }
        [
            { id: 'm-afk-nav-train', label: '🥊 木人場' },
            { id: 'm-afk-nav-junkmgr', label: '🗑️ 廢品標記管理' },
            { id: 'm-afk-nav-dograce', label: '🐕 賽狗場' },
            { id: 'm-afk-nav-relicbatch', label: '🏺 遺物整理' }
        ].forEach(function (spec) {
            var orig = document.getElementById(spec.id);
            if (orig) extraTools.push({ id: spec.id, label: spec.label, fn: function () { orig.click(); } });
        });
        if (root.AFK_SETTINGS && Array.isArray(root.AFK_SETTINGS._items)) {
            root.AFK_SETTINGS._items.forEach(function (it, idx) {
                if (!it || !it.label || typeof it.onClick !== 'function') return;
                extraTools.push({ id: 'afkset_' + idx, label: it.label, fn: it.onClick });
            });
        }

        pane.innerHTML = [
            '<div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 10px;display:flex;flex-direction:column;gap:8px">',
            '  <div style="font-size:12px;font-weight:700;color:#fde68a">🛠️ 系統面板與常用工具</div>',
            '  <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">',
            '    <button type="button" id="mod-plg-all-toggles" style="background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:6px 8px;cursor:pointer;font-size:12px;font-weight:700">🎛️ 全外掛開關面板</button>',
            '    <button type="button" id="mod-plg-workbench" style="background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:6px 8px;cursor:pointer;font-size:12px;font-weight:700">🧰 寬版工作台視窗</button>',
            '    <button type="button" id="mod-plg-squad" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:4px;padding:6px 8px;cursor:pointer;font-size:12px;font-weight:700">⚔️ 隊伍戰術指揮</button>',
            '    <button type="button" id="mod-plg-console" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:4px;padding:6px 8px;cursor:pointer;font-size:12px;font-weight:700">🩺 系統總控診斷</button>',
            '  </div>',
            extraTools.length ? ('  <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;border-top:1px solid #1e293b;padding-top:8px">'
                + extraTools.map(function (t, i) {
                    return '<button type="button" data-plg-tool="' + i + '" style="background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:4px;padding:5px 8px;cursor:pointer;font-size:12px">' + esc(t.label) + '</button>';
                }).join('')
                + '</div>') : '',
            '</div>',
            '<div style="background:#0b1220;border:1px solid #334155;border-radius:8px;overflow:hidden">',
            '  <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;background:#111827;border-bottom:1px solid #1e293b">',
            '    <strong style="font-size:12px;color:#7dd3fc">🔌 私人擴充模組開關</strong>',
            '    <span id="mod-inline-toggle-hint" style="font-size:11px;color:#94a3b8">切換後重新整理生效</span>',
            '  </div>',
            togglesHtml,
            '</div>'
        ].join('');

        var allTogBtn = pane.querySelector('#mod-plg-all-toggles');
        if (allTogBtn) {
            allTogBtn.addEventListener('click', function () {
                if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.openPanel === 'function') root.AFK_TOGGLES.openPanel();
            });
        }
        var wbBtn = pane.querySelector('#mod-plg-workbench');
        if (wbBtn) {
            wbBtn.addEventListener('click', function () {
                if (root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.open === 'function') root.MOD_WORKBENCH.open();
            });
        }
        var sqBtn = pane.querySelector('#mod-plg-squad');
        if (sqBtn) {
            sqBtn.addEventListener('click', function () {
                navigate('workbench:squad');
            });
        }
        var conBtn = pane.querySelector('#mod-plg-console');
        if (conBtn) {
            conBtn.addEventListener('click', function () {
                if (root.MOD_PRIVATE_HUB && typeof root.MOD_PRIVATE_HUB.openConsoleModal === 'function') {
                    root.MOD_PRIVATE_HUB.openConsoleModal();
                }
            });
        }
        pane.querySelectorAll('[data-plg-tool]').forEach(function (btn) {
            var idx = parseInt(btn.getAttribute('data-plg-tool'), 10);
            var tool = extraTools[idx];
            if (tool && typeof tool.fn === 'function') {
                btn.addEventListener('click', tool.fn);
            }
        });
        pane.querySelectorAll('[data-inline-mod-toggle]').forEach(function (chk) {
            chk.addEventListener('change', function () {
                var id = chk.getAttribute('data-inline-mod-toggle');
                if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.set === 'function') {
                    root.AFK_TOGGLES.set(id, !!chk.checked);
                }
                var hint = pane.querySelector('#mod-inline-toggle-hint');
                if (hint) {
                    hint.style.color = '#fbbf24';
                    hint.textContent = '已更新開關設定，重新整理後生效';
                }
            });
        });
    }

    function renderSubbar(mainTab, activeSubId) {
        var hosts = ensureRightPanelHosts();
        if (!hosts) return;
        var items = SUBBAR_GROUPS[mainTab];
        if (!items) {
            hosts.subbar.classList.add('hidden');
            hosts.subbar.innerHTML = '';
            return;
        }
        hosts.subbar.classList.remove('hidden');
        hosts.subbar.innerHTML = items.map(function (it) {
            var act = it.id === activeSubId;
            return '<button type="button" class="mod-subtab-btn' + (act ? ' is-active' : '') + '" data-subtab="' + esc(it.id) + '">' + esc(it.label) + '</button>';
        }).join('');
        hosts.subbar.querySelectorAll('[data-subtab]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                setSubTab(mainTab, btn.getAttribute('data-subtab') || 'native');
            });
        });
    }

    function setSubTab(mainTab, subId) {
        var hosts = ensureRightPanelHosts();
        if (!hosts) return;
        var group = SUBBAR_GROUPS[mainTab];
        if (!group) {
            hosts.subbar.classList.add('hidden');
            hosts.pane.classList.add('hidden');
            hosts.contentPanel.classList.remove('mod-hide-isearch');
            if (root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.unmountSection === 'function') {
                root.MOD_WORKBENCH.unmountSection(hosts.pane);
            }
            return;
        }
        var spec = group.find(function (x) { return x.id === subId; }) || group[0];
        state.mainTab = mainTab;
        state.subTab = spec.id;
        if (BAG_TABS.indexOf(mainTab) >= 0) state.lastBagTab = mainTab;
        renderSubbar(mainTab, spec.id);

        var nativeTabEl = document.getElementById('tab-' + mainTab);
        if (spec.id === 'native') {
            if (root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.unmountSection === 'function') {
                root.MOD_WORKBENCH.unmountSection(hosts.pane);
            }
            hosts.pane.classList.add('hidden');
            hosts.contentPanel.classList.remove('mod-hide-isearch');
            if (nativeTabEl) nativeTabEl.classList.remove('hidden');
            if (mainTab === 'equip' && typeof root.setEquipmentPanelEmbedded === 'function') {
                root.setEquipmentPanelEmbedded(true);
                if (typeof requestAnimationFrame === 'function') {
                    requestAnimationFrame(function () {
                        try { window.dispatchEvent(new Event('resize')); } catch (e) {}
                    });
                }
            }
            if (mainTab === 'audit' && typeof root.renderAuditTab === 'function') root.renderAuditTab();
            if (mainTab === 'automation' && typeof root.syncNpcLanguageSetting === 'function') root.syncNpcLanguageSetting();
            return;
        }

        if (nativeTabEl) nativeTabEl.classList.add('hidden');
        if (mainTab === 'equip' && typeof root.setEquipmentPanelEmbedded === 'function') {
            root.setEquipmentPanelEmbedded(false);
        }
        hosts.contentPanel.classList.add('mod-hide-isearch');
        hosts.pane.classList.remove('hidden');

        if (spec.section && root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.mountSection === 'function') {
            var mountOpts = Object.assign({}, spec.opts || {});
            if (spec.section === 'enhance') {
                mountOpts.onNavigate = function (nextSec, nextOpts) {
                    if (nextSec === 'sim') {
                        navigate(nextOpts && nextOpts.subTab === 'calc' ? 'workbench:sim:calc' : 'workbench:sim');
                    }
                };
            }
            root.MOD_WORKBENCH.mountSection(spec.section, hosts.pane, mountOpts);
            return;
        }

        if (root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.unmountSection === 'function') {
            root.MOD_WORKBENCH.unmountSection(hosts.pane);
        }
        if (spec.custom === 'history') renderCustomHistory(hosts.pane);
        else if (spec.custom === 'vault') renderCustomVault(hosts.pane);
        else if (spec.custom === 'plugins') renderCustomPlugins(hosts.pane);
    }

    function wrapSwitchTab() {
        if (typeof root.switchTab !== 'function' || root.switchTab.__modShellWrapped) return;
        var origSwitchTab = root.switchTab;
        var wrapped = function (t, btn) {
            var res = origSwitchTab.apply(this, arguments);
            try {
                state.mainTab = t;
                if (BAG_TABS.indexOf(t) >= 0) state.lastBagTab = t;
                setSubTab(t, 'native');
            } catch (e) {}
            return res;
        };
        wrapped.__modShellWrapped = true;
        root.switchTab = wrapped;
    }

    // ── ⑤ 共用倉庫標題列捷徑 ────────────────────────────────────────────────
    function injectWarehouseShortcut() {
        var hdr = document.getElementById('warehouse-window-drag');
        if (!hdr || document.getElementById('mod-wh-sidebyside-btn')) return;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'mod-wh-sidebyside-btn';
        btn.textContent = '並排整理';
        btn.title = '開啟背包×倉庫並排整理與批次存倉';
        btn.addEventListener('click', function () {
            if (root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.open === 'function') root.MOD_WORKBENCH.open('bag');
        });
        var closeBtn = document.getElementById('warehouse-window-close');
        if (closeBtn && closeBtn.parentNode === hdr) {
            hdr.insertBefore(btn, closeBtn);
        } else {
            hdr.appendChild(btn);
        }
    }

    // ── ⑤-B 選角右側古典石刻銘牌（掛機地點 / 離線時間 / 傳統掉裝開關） ──────
    function isLineageThemeActive() {
        return true;
    }

    function escapeHtmlInline(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function syncLoadSelectedMeta() {
        if (typeof document === 'undefined') return false;
        var actionPanel = document.getElementById('load-action-panel');
        if (!actionPanel) return false;
        var meta = document.getElementById('mod-load-slot-meta');
        if (!isEnabled() || !isLineageThemeActive()) {
            if (meta) meta.style.display = 'none';
            return false;
        }
        if (!meta) {
            meta = document.createElement('div');
            meta.id = 'mod-load-slot-meta';
            actionPanel.appendChild(meta);
        }
        var selectedCard = document.querySelector('#load-slot-grid .load-slot-card.selected');
        var slot = selectedCard ? (parseInt(selectedCard.getAttribute('data-slot'), 10) || 0)
            : ((typeof root._loadSelectedSlot === 'number' && root._loadSelectedSlot > 0) ? root._loadSelectedSlot : 0);
        var isFilled = !!(selectedCard && selectedCard.classList && selectedCard.classList.contains('filled'));
        if (!slot || !isFilled) {
            meta.style.display = 'none';
            return false;
        }

        var info = (root.AFK_SLOTINFO && typeof root.AFK_SLOTINFO.read === 'function') ? (root.AFK_SLOTINFO.read(slot) || {}) : {};
        var tradEnabled = !!(root.AFK_TRAD && typeof root.AFK_TRAD.isOn === 'function'
            && (!root.AFK_TOGGLES || typeof root.AFK_TOGGLES.enabled !== 'function' || root.AFK_TOGGLES.enabled('traditional')));

        var lines = [];
        if (info.sherine) {
            var shTxt = info.sherine === 'mad' ? '狀態：瘋狂席琳' : '狀態：席琳世界';
            lines.push('<div class="mod-lsm-line mod-lsm-sherine">' + escapeHtmlInline(shTxt) + '</div>');
        }
        if (info.mapName) {
            lines.push('<div class="mod-lsm-line" title="' + escapeHtmlInline(info.mapName) + '">所在：' + escapeHtmlInline(info.mapName) + '</div>');
        }
        if (info.idleText) {
            var cleanIdle = String(info.idleText).replace(/^⏱\s*已掛機\s*/, '').replace(/^⏱\s*/, '');
            lines.push('<div class="mod-lsm-line mod-lsm-sub">離線：' + escapeHtmlInline(cleanIdle) + '</div>');
        }

        if (!lines.length && !tradEnabled) {
            meta.style.display = 'none';
            return false;
        }

        var tradHtml = '';
        if (tradEnabled) {
            var isTradOn = !!root.AFK_TRAD.isOn(slot);
            tradHtml = '<button id="mod-load-trad-btn" type="button" class="' + (isTradOn ? 'is-on' : '') + '" '
                + 'title="傳統模式(偽)：開啟的角色，打到／製作／潘朵拉來的裝備自帶隨機強化值（商店買的維持 +0）。隨時可改，只影響之後拿到的裝備。">'
                + (isTradOn ? '◆ 傳統掉裝：開' : '◇ 傳統掉裝：關') + '</button>';
        }

        meta.innerHTML = lines.join('') + tradHtml;
        meta.style.display = 'block';

        if (tradEnabled) {
            var tradBtn = document.getElementById('mod-load-trad-btn');
            if (tradBtn) {
                tradBtn.addEventListener('click', function (ev) {
                    if (ev && ev.stopPropagation) ev.stopPropagation();
                    var next = !root.AFK_TRAD.isOn(slot);
                    if (typeof root.AFK_TRAD.setOn === 'function') root.AFK_TRAD.setOn(slot, next);
                    var hiddenCb = selectedCard ? selectedCard.querySelector('.afk-trad-cb input[type="checkbox"]') : null;
                    if (hiddenCb) hiddenCb.checked = next;
                    syncLoadSelectedMeta();
                });
            }
        }
        return true;
    }

    function initLoadSelectClassicMeta() {
        if (typeof root.renderLoadSelect === 'function' && !root.renderLoadSelect.__modLoadMetaHooked) {
            var origRender = root.renderLoadSelect;
            var wrappedRender = function () {
                var r = origRender.apply(this, arguments);
                try { syncLoadSelectedMeta(); } catch (e) {}
                return r;
            };
            wrappedRender.__modLoadMetaHooked = true;
            root.renderLoadSelect = wrappedRender;
        }
        if (typeof root.updateLoadInfo === 'function' && !root.updateLoadInfo.__modLoadMetaHooked) {
            var origInfo = root.updateLoadInfo;
            var wrappedInfo = function () {
                var r = origInfo.apply(this, arguments);
                try { syncLoadSelectedMeta(); } catch (e) {}
                return r;
            };
            wrappedInfo.__modLoadMetaHooked = true;
            root.updateLoadInfo = wrappedInfo;
        }
        syncLoadSelectedMeta();
    }

    // ── ⑥ 統一原生導覽 API ─────────────────────────────────────────────────
    function activateMainRightTab(tabId) {
        if (typeof document === 'undefined') return false;
        var tabBarBtn = document.querySelector('#col-right .tab-bar button[onclick*="switchTab(\'' + tabId + '\'"]');
        if (typeof root.switchTab === 'function' && tabBarBtn) {
            root.switchTab(tabId, tabBarBtn);
        } else if (tabBarBtn && typeof tabBarBtn.click === 'function') {
            tabBarBtn.click();
        } else {
            return false;
        }
        if (document.body && document.body.classList && document.body.classList.contains('m-mobile')) {
            var navRight = document.querySelector('#m-nav .m-nav-btn[data-view="right"]');
            if (navRight && typeof navRight.click === 'function') navRight.click();
        }
        return true;
    }

    function navigate(target) {
        if (!isEnabled() || !target || typeof target !== 'string') return false;
        if (root.L1_WIN_MGR && typeof root.L1_WIN_MGR.isDesktopActive === 'function' && root.L1_WIN_MGR.isDesktopActive()) {
            if (target === 'rpg:bosshall') {
                triggerRpgWarmup();
                if (root.MOD_RPG && typeof root.MOD_RPG.open === 'function') {
                    root.MOD_RPG.open({ autoOpenBossHall: true });
                    return true;
                }
                return false;
            }
            if (target === 'vault') {
                if (root.MOD_PRIVATE_HUB && typeof root.MOD_PRIVATE_HUB.openVaultModal === 'function') {
                    root.MOD_PRIVATE_HUB.openVaultModal();
                    return true;
                }
                return false;
            }
            var v4Map = {
                'workbench:bag': ['bag', 'clean'],
                'workbench:enhance': ['bag', 'enhance'],
                'workbench:sim': ['equip', 'sim_ab'],
                'workbench:sim:calc': ['equip', 'sim_calc'],
                'workbench:analytics': ['journal', 'analytics'],
                'workbench:smartafk': ['settings', 'smartafk'],
                'workbench:sandbox': ['settings', 'sandbox'],
                'workbench:squad': ['community', 'squad'],
                'settings:plugins': ['settings', 'plugins'],
            };
            var pair = v4Map[target];
            if (pair) {
                root.L1_WIN_MGR.open(pair[0], pair[1]);
                return true;
            }
        }
        if (target === 'rpg:bosshall') {
            triggerRpgWarmup();
            if (root.MOD_RPG && typeof root.MOD_RPG.open === 'function') {
                root.MOD_RPG.open({ autoOpenBossHall: true });
                return true;
            }
            return false;
        }
        if (target === 'workbench:squad') {
            var sqPanel = typeof document !== 'undefined' ? document.getElementById('squad-panel') : null;
            var sqVisible = !!(sqPanel && (!sqPanel.style || sqPanel.style.display !== 'none'));
            if (sqVisible && typeof root.switchSquadTab === 'function') {
                if (document.body && document.body.classList && document.body.classList.contains('m-mobile')) {
                    var navLeft = document.querySelector('#m-nav .m-nav-btn[data-view="left"]');
                    if (navLeft && typeof navLeft.click === 'function') navLeft.click();
                }
                root.switchSquadTab('cmd');
                if (sqPanel.scrollIntoView) {
                    try { sqPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
                }
                return true;
            }
            if (root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.open === 'function') {
                root.MOD_WORKBENCH.open('squad');
                return true;
            }
            return false;
        }

        var map = {
            'workbench:bag': { main: BAG_TABS.indexOf(state.mainTab) >= 0 ? state.mainTab : state.lastBagTab, sub: 'bag' },
            'workbench:enhance': { main: BAG_TABS.indexOf(state.mainTab) >= 0 ? state.mainTab : state.lastBagTab, sub: 'enhance' },
            'workbench:sim': { main: 'equip', sub: 'sim_ab' },
            'workbench:sim:calc': { main: 'equip', sub: 'sim_calc' },
            'workbench:analytics': { main: 'audit', sub: 'analytics' },
            vault: { main: 'audit', sub: 'vault' },
            'workbench:smartafk': { main: 'automation', sub: 'smartafk' },
            'workbench:sandbox': { main: 'automation', sub: 'sandbox' },
            'settings:plugins': { main: 'automation', sub: 'plugins' }
        };
        var route = map[target];
        if (!route) return false;
        if (!activateMainRightTab(route.main)) return false;
        setSubTab(route.main, route.sub);
        return true;
    }

    function init() {
        if (typeof document === 'undefined' || !document.documentElement) return false;
        if (!isEnabled()) {
            document.documentElement.classList.remove(ROOT_CLASS);
            return false;
        }
        document.documentElement.classList.add(ROOT_CLASS);
        ensureBaseStyle();
        injectMapAndLoginButtons();
        ensureAssistBadges();
        ensureSquadIntegration();
        ensureRightPanelHosts();
        injectWarehouseShortcut();
        wrapSwitchTab();
        initLoadSelectClassicMeta();

        if (!state.initialized) {
            state.initialized = true;
            document.addEventListener('click', function (ev) {
                if (!state.assistPopoverOpen) return;
                var pop = document.getElementById('mod-assist-popover');
                var b1 = document.getElementById('mod-assist-badge');
                var b2 = document.getElementById('mod-assist-badge-m');
                if (pop && pop.contains(ev.target)) return;
                if (b1 && b1.contains(ev.target)) return;
                if (b2 && b2.contains(ev.target)) return;
                closeAssistPopover();
            });
            document.addEventListener('keydown', function (ev) {
                if (ev.key === 'Escape' && state.assistPopoverOpen) closeAssistPopover();
            });
            state.assistTimer = setInterval(function () {
                if (typeof document !== 'undefined' && document.hidden) return;
                ensureAssistBadges();
                refreshAssistBadge();
            }, 15000);
            var gsEl = document.getElementById('game-screen');
            if (gsEl && typeof MutationObserver === 'function') {
                try {
                    var obs = new MutationObserver(function () {
                        if (isGameVisible()) {
                            ensureAssistBadges();
                            ensureSquadIntegration();
                            injectWarehouseShortcut();
                            refreshAssistBadge();
                        } else {
                            closeAssistPopover();
                        }
                    });
                    obs.observe(gsEl, { attributes: true, attributeFilter: ['class'] });
                } catch (e) {}
            }
        }
        refreshAssistBadge();
        return true;
    }

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', init);
        } else {
            init();
        }
    }

    return {
        TOGGLE_ID: TOGGLE_ID,
        ROOT_CLASS: ROOT_CLASS,
        SUBBAR_GROUPS: SUBBAR_GROUPS,
        isEnabled: isEnabled,
        init: init,
        navigate: navigate,
        setSubTab: setSubTab,
        refreshAssistBadge: refreshAssistBadge,
        openAssistPopover: openAssistPopover,
        closeAssistPopover: closeAssistPopover,
        syncLoadSelectedMeta: syncLoadSelectedMeta
    };
});
