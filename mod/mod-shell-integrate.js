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

    var BAG_SUBBAR = [
        { id: 'native', label: '背包清單' },
        { id: 'enhance', label: '連衝強化', section: 'enhance', opts: { compact: true } },
        { id: 'bag', label: '清倉／倉庫', section: 'bag', opts: { compact: true } }
    ];
    var SUBBAR_GROUPS = {
        equip: [
            { id: 'native', label: '角色裝備' },
            { id: 'sim_ab', label: '配裝比較', section: 'sim', opts: { compact: true, subTab: 'ab', hideSimSubTabs: true } },
            { id: 'sim_calc', label: '強化試算', section: 'sim', opts: { compact: true, subTab: 'calc', hideSimSubTabs: true } }
        ],
        weapons: BAG_SUBBAR,
        armors: BAG_SUBBAR,
        items: BAG_SUBBAR,
        audit: [
            { id: 'native', label: '本圖統計' },
            { id: 'analytics', label: '掛機總覽', section: 'analytics', opts: { compact: true } },
            { id: 'history', label: '離線紀錄', custom: 'history' },
            { id: 'vault', label: '存檔備份', custom: 'vault' }
        ],
        automation: [
            { id: 'native', label: '掛機設定' },
            { id: 'smartafk', label: '智慧掛機', section: 'smartafk', opts: { compact: true } },
            { id: 'sandbox', label: '魔改沙盒', section: 'sandbox', opts: { compact: true } },
            { id: 'plugins', label: '系統與外掛', custom: 'plugins' }
        ]
    };

    var BAG_TABS = ['weapons', 'armors', 'items'];

    var state = {
        initialized: false,
        mainTab: 'stats',
        subTab: 'native',
        lastBagTab: 'weapons',
        squadCmdActive: false,
        inSquadRender: false,
        assistTimer: null,
        assistAdvice: [],
        rpgBadgeSig: '',
        bossLedgerCache: null,
        mercScanCache: null,
        mobileRecruitFlash: '',
        mobileRecruitFlashErr: false
    };

    var CLOCK_SKEW_TOLERANCE_MS = 5000;
    var MERC_SCAN_TTL_MS = 5000;

    function invalidateMercScanCache() {
        state.mercScanCache = null;
    }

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
            'html.l1-integrated #mod-inline-rpg-btn{background:linear-gradient(180deg,#4c3820 0%,#261b0e 100%);color:#fff0c8;border:1px solid #b59254;border-radius:2px;padding:4px 10px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:5px;text-shadow:0 1px 2px #000;}',
            'html.l1-integrated #mod-inline-rpg-btn .mod-rpg-lbl-short{display:none;}',
            'html.l1-integrated #mod-rpg-status-badge{display:none;padding:1px 5px;border-radius:3px;font-size:10px;font-weight:800;line-height:1.25;letter-spacing:0.2px;}',
            'html.l1-integrated #mod-rpg-status-badge[data-kind="intel"]{display:inline-block;background:#0e7490;color:#ecfeff;border:1px solid #22d3ee;}',
            'html.l1-integrated #mod-rpg-status-badge[data-kind="rush"]{display:inline-block;background:#92400e;color:#fef3c7;border:1px solid #f59e0b;}',
            'html.l1-integrated #mod-rpg-status-badge[data-kind="ready"]{display:inline-block;background:#14532d;color:#dcfce7;border:1px solid #4ade80;}',
            '#mod-mobile-recruit-box{display:flex;flex-direction:column;gap:6px;padding:7px;background:rgba(18,15,11,0.92);border:1px solid #7d6239;color:#efe2c4;font-size:11.5px;}',
            '#mod-mobile-recruit-box .mmr-top{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;}',
            '#mod-mobile-recruit-box .mmr-btns{display:flex;gap:5px;flex-wrap:wrap;}',
            '#mod-mobile-recruit-box .mmr-btn{padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;background:linear-gradient(180deg,#4b3921,#241a0d);color:#f3e4bf;border:1px solid #a8864c;}',
            '#mod-mobile-recruit-box .mmr-btn.is-fill{background:linear-gradient(180deg,#14532d,#0b2e19);border-color:#4ade80;color:#dcfce7;}',
            '#mod-mobile-recruit-box .mmr-list{display:flex;flex-direction:column;gap:4px;max-height:220px;overflow:auto;}',
            '#mod-mobile-recruit-box .mmr-item{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:4px 6px;background:#16120d;border:1px solid #443522;}',
            'html.l1-v4-client #mod-mobile-recruit-box{display:none !important;}',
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

    // ── ① 冒險地圖標題列 ＋ 登入頁：討伐殿堂原生按鈕與戰況徽章 ───────────────
    var CLASS_LABEL_MAP = {
        royal: '王族',
        knight: '騎士',
        elf: '妖精',
        mage: '法師',
        dark: '黑暗妖精',
        darkelf: '黑暗妖精',
        dragon: '龍騎士',
        dragonknight: '龍騎士',
        illusion: '幻術士',
        illusionist: '幻術士'
    };

    function formatShortSec(sec) {
        sec = Math.max(0, Math.ceil(Number(sec) || 0));
        if (sec <= 0) return '就緒';
        var m = Math.floor(sec / 60);
        var s = sec % 60;
        if (m >= 60) {
            var h = Math.floor(m / 60);
            var rm = m % 60;
            return h + '時' + (rm > 0 ? (rm + '分') : '');
        }
        if (m > 0) return m + '分' + (s > 0 ? (s + '秒') : '');
        return s + '秒';
    }

    function resolveCurrentScopeKey(p, slot) {
        if (!p || !p.cls) return '';
        var sl = (slot != null && slot !== '') ? ('s' + slot) : 's0';
        return sl + '_' + (p.name || p.cls || 'hero');
    }

    function computeBossHallBridgeSummary(opts) {
        opts = opts || {};
        var api = opts.bossHallApi || root.MOD_BOSS_HALL || null;
        var p = (opts.player !== undefined) ? opts.player : (hasLoadedPlayer() ? player : null);
        var slot = (opts.currentSlot !== undefined)
            ? opts.currentSlot
            : (typeof currentSlot !== 'undefined' ? currentSlot : null);
        var nowMs = Number(opts.nowMs != null ? opts.nowMs : Date.now()) || Date.now();

        var bossOrder = (api && Array.isArray(api.BOSS_ORDER))
            ? api.BOSS_ORDER.slice()
            : ['blackelder', 'baphomet', 'dk', 'elder', 'kurt', 'giltas', 'antaras', 'fafurion', 'lindvior', 'valakas'];
        var bossCatalog = (api && api.BOSS_CATALOG) ? api.BOSS_CATALOG : {};
        var rushOrder = (api && Array.isArray(api.BOSS_RUSH_ORDER))
            ? api.BOSS_RUSH_ORDER.slice()
            : ['trio', 'hexad', 'dragons'];
        var rushCatalog = (api && api.BOSS_RUSH_CATALOG) ? api.BOSS_RUSH_CATALOG : {};

        // 嚴格純唯讀：一律讀取 peekState()，絕不呼叫會遷移寫檔的 getState()
        var ledger = opts.ledger || null;
        if (!ledger && api && typeof api.createBossHallLedger === 'function') {
            var scKey = resolveCurrentScopeKey(p, slot);
            if (!state.bossLedgerCache) {
                try { state.bossLedgerCache = api.createBossHallLedger(undefined, scKey); } catch (eLd) {}
            } else if (typeof state.bossLedgerCache.setScopeKey === 'function') {
                try { state.bossLedgerCache.setScopeKey(scKey); } catch (eSc) {}
            }
            ledger = state.bossLedgerCache;
        }
        var rawState = null;
        try {
            if (ledger && typeof ledger.peekState === 'function') {
                rawState = ledger.peekState();
            }
        } catch (ePk) { rawState = null; }
        var bossesState = (rawState && rawState.bosses) ? rawState.bosses : {};
        var rushesState = (rawState && (rawState.rush || rawState.rushes)) ? (rawState.rush || rawState.rushes) : {};

        var intelState = (api && typeof api.getBossIntelState === 'function' && p && p.cls)
            ? api.getBossIntelState(p)
            : { total: 0, counts: {} };
        var intelMap = (intelState && (intelState.counts || intelState.byBoss)) || {};
        var sigilState = (api && typeof api.getSigilState === 'function' && p && p.cls)
            ? api.getSigilState(p)
            : { counts: {} };
        var sigilMap = (sigilState && (sigilState.counts || sigilState.byBoss)) || {};

        var bosses = [];
        var readyBossCount = 0;
        var firstIntelBossId = '';
        var firstReadyBossId = '';
        var totalSigils = 0;
        var totalIntelCalc = 0;
        for (var i = 0; i < bossOrder.length; i++) {
            var bid = bossOrder[i];
            var spec = bossCatalog[bid] || {};
            var rec = bossesState[bid] || {};
            var cdSec = Math.max(0, Number(spec.cooldownSec) || 600);
            var lastAt = Number(rec.lastFormalClearAt) || 0;
            var cdLeftSec = (lastAt > 0 && lastAt <= nowMs + CLOCK_SKEW_TOLERANCE_MS)
                ? Math.max(0, Math.ceil((lastAt + cdSec * 1000 - nowMs) / 1000))
                : 0;
            var intelCnt = Math.max(0, Math.floor(Number(intelMap[bid] || 0)));
            var sigilCnt = Math.max(0, Math.floor(Number(sigilMap[bid] || 0)));
            totalIntelCalc += intelCnt;
            totalSigils += sigilCnt;
            var isReady = cdLeftSec <= 0;
            if (isReady) {
                readyBossCount++;
                if (!firstReadyBossId) firstReadyBossId = bid;
            }
            if (intelCnt > 0 && !firstIntelBossId) firstIntelBossId = bid;
            bosses.push({
                id: bid,
                name: spec.name || bid,
                cdLeftSec: cdLeftSec,
                ready: isReady,
                intelCount: intelCnt,
                sigils: sigilCnt,
                statusText: intelCnt > 0 ? ('情報×' + intelCnt) : (isReady ? '可討伐' : ('冷卻 ' + formatShortSec(cdLeftSec)))
            });
        }

        var rushes = [];
        var readyRushCount = 0;
        var minRushCdSec = Infinity;
        for (var r = 0; r < rushOrder.length; r++) {
            var rid = rushOrder[r];
            var rSpec = rushCatalog[rid] || {};
            var rRec = rushesState[rid] || {};
            var rCdSec = Math.max(0, Number(rSpec.cooldownSec) || 1800);
            var rLastAt = Number(rRec.lastFormalClearAt) || 0;
            var rCdLeft = (rLastAt > 0 && rLastAt <= nowMs + CLOCK_SKEW_TOLERANCE_MS)
                ? Math.max(0, Math.ceil((rLastAt + rCdSec * 1000 - nowMs) / 1000))
                : 0;
            var rReady = rCdLeft <= 0;
            if (rReady) readyRushCount++;
            if (rCdLeft < minRushCdSec) minRushCdSec = rCdLeft;
            rushes.push({
                id: rid,
                name: rSpec.shortName || rSpec.name || rid,
                cdLeftSec: rCdLeft,
                ready: rReady,
                statusText: rReady ? '可挑戰' : ('冷卻 ' + formatShortSec(rCdLeft))
            });
        }
        if (!isFinite(minRushCdSec)) minRushCdSec = 0;

        var hasExplicitLv = !!(p && p.cls && p.lv != null && Number.isFinite(Number(p.lv)) && Number(p.lv) > 0);
        var isNewbieLowLv = hasExplicitLv && Math.floor(Number(p.lv)) < 15;
        var totalIntel = Math.max(totalIntelCalc, Math.floor(Number(intelState.total) || 0));
        var badge = { kind: 'cd', text: '', shortText: '', focusHallMode: 'single', focusBossId: firstReadyBossId || bossOrder[0] || 'blackelder' };
        if (totalIntel > 0) {
            badge = {
                kind: 'intel',
                text: '情報 ' + totalIntel,
                shortText: '情' + totalIntel,
                focusHallMode: 'single',
                focusBossId: firstIntelBossId || bossOrder[0] || 'blackelder'
            };
        } else if (readyRushCount > 0 && !isNewbieLowLv) {
            badge = {
                kind: 'rush',
                text: '連戰就緒',
                shortText: '連戰',
                focusHallMode: 'rush',
                focusBossId: firstReadyBossId || bossOrder[0] || 'blackelder'
            };
        } else if (readyBossCount > 0 && !isNewbieLowLv) {
            badge = {
                kind: 'ready',
                text: '單王 ' + readyBossCount,
                shortText: String(readyBossCount),
                focusHallMode: 'single',
                focusBossId: firstReadyBossId || bossOrder[0] || 'blackelder'
            };
        }

        return {
            hasPlayer: !!(p && p.cls),
            totalIntel: totalIntel,
            totalSigils: totalSigils,
            readyBossCount: readyBossCount,
            totalBossCount: bosses.length,
            readyRushCount: readyRushCount,
            totalRushCount: rushes.length,
            minRushCdSec: minRushCdSec,
            bosses: bosses,
            rushes: rushes,
            badge: badge
        };
    }

    function defaultReadSlotPlayer(slotN) {
        try {
            if (typeof _lzGet !== 'function' || typeof _saveUnwrap !== 'function') return null;
            var raw = _lzGet('lineage_idle_save_' + String(slotN));
            if (!raw) return null;
            var unw = _saveUnwrap(raw);
            if (!unw || !unw.payload) return null;
            var doc = JSON.parse(unw.payload);
            return (doc && doc.p && doc.p.cls) ? doc.p : null;
        } catch (e) {
            return null;
        }
    }

    function computeMercScore(src, dbItems) {
        if (!src) return 0;
        var lv = Math.max(1, Math.floor(Number(src.lv) || 1));
        var eq = src.eq || {};
        var eqCount = 0;
        var enSum = 0;
        var wpnBonus = 0;
        Object.keys(eq).forEach(function (k) {
            var it = eq[k];
            if (!it || !it.id) return;
            eqCount++;
            var en = Math.max(0, Math.floor(Number(it.en) || 0));
            enSum += en;
            if (k === 'wpn') {
                var def = dbItems && dbItems[it.id];
                wpnBonus = en * 35 + (def && Number(def.dm) ? Number(def.dm) * 4 : 0);
            }
        });
        return lv * 1000 + wpnBonus + enSum * 12 + eqCount * 15;
    }

    function formatMercWeapon(src, dbItems) {
        var wpn = src && src.eq && src.eq.wpn;
        if (!wpn || !wpn.id) return '徒手';
        var def = dbItems && dbItems[wpn.id];
        var nm = (def && def.n) ? def.n : String(wpn.id);
        var en = Math.floor(Number(wpn.en) || 0);
        return (en > 0 ? ('+' + en + ' ') : '') + nm;
    }

    function scanAccountMercenarySlots(opts) {
        opts = opts || {};
        var p = (opts.player !== undefined) ? opts.player : (hasLoadedPlayer() ? player : null);
        var curSlot = (opts.currentSlot !== undefined)
            ? opts.currentSlot
            : (typeof currentSlot !== 'undefined' ? currentSlot : null);
        var maxSlots = Math.max(1, Math.floor(Number(
            opts.maxSlots != null ? opts.maxSlots : (typeof SAVE_SLOT_MAX !== 'undefined' ? SAVE_SLOT_MAX : 16)
        ) || 16));
        var readSlotPlayer = opts.readSlotPlayer || defaultReadSlotPlayer;
        var dbItems = opts.dbItems || ((typeof DB !== 'undefined' && DB && DB.items) ? DB.items : null);

        if (!p || !p.cls) {
            return {
                ok: false, reason: 'no_player', cap: 3, activeCount: 0, openSlots: 3,
                dropMult: 1, maxDropMult: 4, availableCount: 0, totalSlots: 0,
                isRoyal: false, cha: 0, slots: []
            };
        }

        var cap = 3;
        if (typeof opts.allyActiveCapFn === 'function') {
            cap = Math.max(1, Math.floor(Number(opts.allyActiveCapFn(p)) || 3));
        } else if (opts.player === undefined && typeof allyActiveCap === 'function') {
            cap = Math.max(1, Math.floor(Number(allyActiveCap()) || 3));
        } else if (p.cls === 'royal') {
            var chaRaw = Math.max(0, Math.min(60, Math.floor((p.d && p.d.cha) || 0)));
            cap = Math.min(7, 3 + Math.floor(chaRaw / 15));
        }
        var allies = Array.isArray(p.allies) ? p.allies.filter(Boolean) : [];
        var activeSlotSet = {};
        allies.forEach(function (a) {
            if (a && a._slot != null) activeSlotSet[String(a._slot)] = true;
        });

        var activeCount = allies.length;
        var canUseCache = !opts.noCache && opts.player === undefined && !opts.readSlotPlayer && !opts.isHiredByOther && opts.antharasHelpers === undefined;
        var cacheNow = Date.now();
        var alliesKey = allies.map(function (a) { return String(a._slot || '') + ':' + Math.floor(Number(a.lv) || 0); }).join(',');
        var cacheKey = String(curSlot == null ? '' : curSlot) + '|' + (p.classicMode ? '1' : '0') + '|' + cap + '|' + alliesKey;
        if (canUseCache && state.mercScanCache && state.mercScanCache.key === cacheKey && (cacheNow - state.mercScanCache.at) < MERC_SCAN_TTL_MS) {
            return state.mercScanCache.value;
        }

        var helpers = [];
        try {
            if (typeof opts.antharasHelpers === 'function') helpers = opts.antharasHelpers() || [];
            else if (Array.isArray(opts.antharasHelpers)) helpers = opts.antharasHelpers;
            else if (typeof antharasHelperSlots === 'function') helpers = antharasHelperSlots() || [];
        } catch (eH) { helpers = []; }
        var helperSet = {};
        helpers.forEach(function (s) { helperSet[String(s)] = true; });

        // 單次遍歷讀完所有存檔位，同時從記憶體計算他角僱傭索引，避免 16×15=240 次重複 LZ 解壓
        var loadedSlots = [];
        var inferredHiredMap = Object.create(null);
        for (var n = 1; n <= maxSlots; n++) {
            var sStr = String(n);
            if (curSlot != null && sStr === String(curSlot)) continue;
            var src = readSlotPlayer(sStr);
            if (!src || !src.cls) continue;
            if (!!src.classicMode !== !!p.classicMode) continue;
            loadedSlots.push({ slot: sStr, src: src });
            if (Array.isArray(src.allies) && src.allies.length) {
                var empName = src.name || '未命名';
                for (var ai = 0; ai < src.allies.length; ai++) {
                    var al = src.allies[ai];
                    if (!al || al._slot == null) continue;
                    var tSlot = String(al._slot);
                    var rec = { employerSlot: sStr, employerName: empName, hiredAt: Number(al._hiredAt) || 0 };
                    var prev = inferredHiredMap[tSlot];
                    if (!prev || rec.hiredAt < prev.hiredAt || (rec.hiredAt === prev.hiredAt && Number(rec.employerSlot) < Number(prev.employerSlot))) {
                        inferredHiredMap[tSlot] = rec;
                    }
                }
            }
        }

        var slots = [];
        var availableCount = 0;
        for (var li = 0; li < loadedSlots.length; li++) {
            var entry = loadedSlots[li];
            var sStr2 = entry.slot;
            var src2 = entry.src;

            var isActive = !!activeSlotSet[sStr2];
            var hiredOther = null;
            if (!isActive) {
                try {
                    if (typeof opts.isHiredByOther === 'function') hiredOther = opts.isHiredByOther(sStr2);
                    else hiredOther = inferredHiredMap[sStr2] || null;
                } catch (eO) { hiredOther = null; }
            }
            var status = 'available';
            var statusLabel = '可招募';
            var employerName = '';
            if (isActive) {
                status = 'active';
                statusLabel = '出戰中';
            } else if (helperSet[sStr2]) {
                status = 'antharas_helper';
                statusLabel = '龍穴助戰';
            } else if (hiredOther) {
                status = 'hired_other';
                employerName = hiredOther.employerName || '他角';
                statusLabel = '受僱於 ' + employerName;
            } else {
                availableCount++;
            }

            var lv = Math.max(1, Math.floor(Number(src2.lv) || 1));
            var clsName = CLASS_LABEL_MAP[src2.cls] || src2.cls;
            var displayName = (src2.name && String(src2.name).trim()) ? String(src2.name).trim() : (clsName + ' #' + sStr2);
            slots.push({
                slot: sStr2,
                name: displayName,
                cls: src2.cls,
                clsName: clsName,
                lv: lv,
                weaponText: formatMercWeapon(src2, dbItems),
                score: computeMercScore(src2, dbItems),
                status: status,
                statusLabel: statusLabel,
                employerName: employerName
            });
        }

        var rankWeight = { active: 2, available: 1, hired_other: 0, antharas_helper: 0 };
        slots.sort(function (a, b) {
            var wa = rankWeight[a.status] || 0;
            var wb = rankWeight[b.status] || 0;
            if (wb !== wa) return wb - wa;
            if (b.score !== a.score) return b.score - a.score;
            return Number(a.slot) - Number(b.slot);
        });

        var result = {
            ok: true,
            cap: cap,
            activeCount: activeCount,
            openSlots: Math.max(0, cap - activeCount),
            dropMult: activeCount + 1,
            maxDropMult: cap + 1,
            availableCount: availableCount,
            totalSlots: slots.length,
            isRoyal: p.cls === 'royal',
            cha: Math.max(0, Math.floor((p.d && p.d.cha) || 0)),
            slots: slots
        };
        if (canUseCache) {
            state.mercScanCache = { key: cacheKey, at: cacheNow, value: result };
        }
        return result;
    }

    function checkMercWriteGate(opts) {
        opts = opts || {};
        if (opts.bypassToggleCheck !== true && !isEnabled()) {
            return { ok: false, reason: 'disabled', message: '已停用原版介面整合開關，請改至城鎮傭兵公會操作' };
        }
        var p = (opts.player !== undefined) ? opts.player : (hasLoadedPlayer() ? player : null);
        if (!p || !p.cls) return { ok: false, reason: 'no_player', message: '請先登入角色再管理傭兵隊伍' };
        var lock = opts.writerLock || root.MOD_WRITER_LOCK || root.MOD_RUNTIME || null;
        if (lock && typeof lock.canWriteNow === 'function') {
            var chk = lock.canWriteNow();
            if (!chk || !chk.ok) {
                return {
                    ok: false,
                    reason: (chk && chk.reason) || 'not_active_writer',
                    message: (chk && chk.message) || '目前為唯讀分頁，請關閉其他遊戲分頁後再調整傭兵'
                };
            }
        }
        return { ok: true, player: p };
    }

    function safeRunSaveGame(opts) {
        var saveFn = (opts && opts.saveGameFn !== undefined)
            ? opts.saveGameFn
            : (typeof saveGame === 'function' ? saveGame : null);
        if (!saveFn) return true;
        try {
            var res = saveFn();
            return res !== false;
        } catch (eS) {
            return false;
        }
    }

    function syncAfterMercMutation(opts) {
        opts = opts || {};
        invalidateMercScanCache();
        var regFn = opts.syncRegistryFn || (typeof syncMercenaryEmploymentRegistry === 'function' ? syncMercenaryEmploymentRegistry : null);
        var uiFn = opts.updateUiFn || (typeof updateUI === 'function' ? updateUI : null);
        var sqFn = opts.renderSquadFn || (typeof renderSquadPanel === 'function' ? renderSquadPanel : null);
        if (regFn) { try { regFn(true); } catch (eR) {} }
        if (uiFn) { try { uiFn(); } catch (eU) {} }
        if (sqFn) { try { sqFn(); } catch (eQ) {} }
        if (root.L1_DOCK) {
            if (typeof root.L1_DOCK.renderQuickHotbar === 'function') {
                try { root.L1_DOCK.renderQuickHotbar(true); } catch (eDk1) {}
            }
            if (typeof root.L1_DOCK.syncNow === 'function') {
                try { root.L1_DOCK.syncNow(true); } catch (eDk2) {}
            }
        }
        try { refreshRpgStatusBadge(); } catch (eB) {}
        return true;
    }

    function quickFillBestMercenaries(opts) {
        opts = opts || {};
        var gate = checkMercWriteGate(opts);
        if (!gate.ok) return gate;
        var p = gate.player;
        if (!Array.isArray(p.allies)) p.allies = [];

        var scan = scanAccountMercenarySlots(Object.assign({}, opts, { noCache: true }));
        if (scan.openSlots <= 0) {
            return {
                ok: true,
                alreadyFull: true,
                added: [],
                activeCount: scan.activeCount,
                cap: scan.cap,
                message: '傭兵編組已滿（' + scan.activeCount + '/' + scan.cap + '，掉寶 ×' + (scan.activeCount + 1) + '）'
            };
        }

        var candidates = scan.slots.filter(function (s) { return s.status === 'available'; });
        if (!candidates.length) {
            return {
                ok: false,
                reason: 'no_available_slots',
                added: [],
                activeCount: scan.activeCount,
                cap: scan.cap,
                message: '目前沒有其他可用的同模式分身存檔，可先回選角頁建立新角色'
            };
        }

        var buildFn = opts.buildAllyFn || (typeof buildAlly === 'function' ? buildAlly : null);
        if (!buildFn) return { ok: false, reason: 'missing_build_ally', message: '傭兵系統尚未載入完成' };

        var hiredCheckFn = opts.isHiredByOther || (typeof mercSlotHiredByOther === 'function' ? mercSlotHiredByOther : null);
        var losesFn = opts.mercClaimLosesToFn || (typeof mercClaimLosesTo === 'function' ? mercClaimLosesTo : null);
        var nowMs = Number(opts.nowMs != null ? opts.nowMs : Date.now()) || Date.now();
        var prevAllies;
        try { prevAllies = JSON.parse(JSON.stringify(p.allies)); } catch (eCl) { prevAllies = p.allies.slice(); }
        var need = scan.openSlots;
        var added = [];
        var skipped = [];

        for (var i = 0; i < candidates.length && added.length < need; i++) {
            var cand = candidates[i];
            var ally = null;
            try { ally = buildFn(cand.slot); } catch (eB) { ally = null; }
            if (!ally) {
                skipped.push(cand.slot);
                continue;
            }
            ally._hiredAt = nowMs + added.length;
            p.allies.push(ally);
            added.push({ slot: cand.slot, name: ally._allyName || cand.name, lv: ally.lv || cand.lv });
        }

        if (!added.length) {
            p.allies = prevAllies;
            return { ok: false, reason: 'build_failed', added: [], message: '未能成功招募可用分身，請確認存檔完整' };
        }

        // 先真實落盤，存檔失敗或拋例外立即完整回滾記憶體且不寫僱傭註冊表
        if (!safeRunSaveGame(opts)) {
            p.allies = prevAllies;
            invalidateMercScanCache();
            return {
                ok: false,
                reason: 'save_failed',
                added: [],
                activeCount: prevAllies.filter(Boolean).length,
                cap: scan.cap,
                message: '存檔失敗（可能空間不足或失鎖），已還原原本傭兵編組'
            };
        }

        var hadRivalDrop = false;
        if (hiredCheckFn && losesFn) {
            for (var j = added.length - 1; j >= 0; j--) {
                var aSlot = added[j].slot;
                var aObj = p.allies.find(function (x) { return x && String(x._slot) === String(aSlot); });
                var rival = null;
                try { rival = hiredCheckFn(aSlot); } catch (eRv) { rival = null; }
                if (aObj && rival && losesFn(aObj, rival)) {
                    p.allies = p.allies.filter(function (x) { return x !== aObj; });
                    added.splice(j, 1);
                    skipped.push(aSlot);
                    hadRivalDrop = true;
                }
            }
        }
        if (hadRivalDrop && !safeRunSaveGame(opts)) {
            p.allies = prevAllies;
            invalidateMercScanCache();
            return { ok: false, reason: 'save_failed', added: [], message: '競態回寫存檔失敗，已還原原本傭兵編組' };
        }

        syncAfterMercMutation(opts);
        var afterCnt = p.allies.filter(Boolean).length;
        var msg = '已一鍵補編 ' + added.length + ' 名最強分身傭兵（目前 ' + afterCnt + '/' + scan.cap + '，頭目掉寶 ×' + (afterCnt + 1) + '）';
        if (typeof logSys === 'function' && opts.silentLog !== true) {
            try { logSys('<span class="text-emerald-300 font-bold">' + esc(msg) + '</span>'); } catch (eLg) {}
        }
        return {
            ok: true,
            added: added,
            skipped: skipped,
            activeCount: afterCnt,
            cap: scan.cap,
            dropMult: afterCnt + 1,
            message: msg
        };
    }

    function quickRefreshAllMercenaries(opts) {
        opts = opts || {};
        var gate = checkMercWriteGate(opts);
        if (!gate.ok) return gate;
        var p = gate.player;
        var curAllies = Array.isArray(p.allies) ? p.allies : [];
        var activeCnt = curAllies.filter(Boolean).length;
        if (!activeCnt) {
            return { ok: false, reason: 'no_active_allies', message: '目前尚未編入任何傭兵' };
        }
        var prevAllies;
        try { prevAllies = JSON.parse(JSON.stringify(curAllies)); } catch (eCl) { prevAllies = curAllies.slice(); }

        // 測試注入自訂刷新函式時走外層安全包裝＋深拷貝回滾
        if (typeof opts.refreshAllFn === 'function') {
            var refreshedCustom = 0;
            try { refreshedCustom = Number(opts.refreshAllFn()) || 0; } catch (eRf) {
                p.allies = prevAllies;
                return { ok: false, reason: 'refresh_error', message: '刷新隊員資料時發生例外' };
            }
            if (!safeRunSaveGame(opts)) {
                p.allies = prevAllies;
                invalidateMercScanCache();
                return { ok: false, reason: 'save_failed', message: '刷新後寫入存檔失敗，已還原原本傭兵狀態' };
            }
            syncAfterMercMutation(opts);
            return {
                ok: true,
                refreshed: refreshedCustom,
                message: '已依最新存檔同步刷新 ' + refreshedCustom + ' 名出戰傭兵裝備與等級'
            };
        }

        // 正式原子兩段式刷新（v4.8.1 A-P0-1）：
        // 1) 純記憶體依最新存檔重建快照（絕不先寫來源存檔、待領帳本或註冊表）
        // 2) 驗證隊長槽 saveGame() 確實落盤後，才將舊快照累積經驗寫入冪等待領帳本並同步註冊表
        //    → 存檔回 false 或拋 QuotaExceededError 時完整回滾、0 重複結算、0 註冊表污染
        var buildFn = opts.buildAllyFn || (typeof buildAlly === 'function' ? buildAlly : null);
        if (!buildFn) return { ok: false, reason: 'missing_refresh_fn', message: '傭兵重建函式尚未載入' };

        var seedFn = opts.slotEnSeedFn || (typeof _slotCharEnSeed === 'function' ? _slotCharEnSeed : null);
        var hiredMapFn = opts.mercEmploymentMapFn || (typeof mercEmploymentMap === 'function' ? mercEmploymentMap : null);
        var losesFn = opts.mercClaimLosesToFn || (typeof mercClaimLosesTo === 'function' ? mercClaimLosesTo : null);
        var hiredMap = null;
        if (hiredMapFn) {
            try { hiredMap = hiredMapFn() || {}; } catch (eHm) { hiredMap = {}; }
        }

        var nextAllies = [];
        var toSettle = [];
        var refreshed = 0;
        var dismissed = 0;
        try {
            for (var i = 0; i < curAllies.length; i++) {
                var cur = curAllies[i];
                if (!cur) continue;
                var slotStr = cur._slot != null ? String(cur._slot) : '';
                if (!slotStr) {
                    nextAllies.push(cur);
                    continue;
                }
                // 獨佔檢查：他角優先招募則解散
                var rival = hiredMap ? hiredMap[slotStr] : null;
                if (rival && losesFn && losesFn(cur, rival)) {
                    toSettle.push({ ally: cur, reason: 'dismiss', rivalName: rival.employerName || '其他角色' });
                    dismissed++;
                    continue;
                }
                // 檢查來源槽是否已換成不同角色（enSeed 變更）
                var liveSeed = seedFn ? seedFn(slotStr) : '';
                if (cur.enSeed && liveSeed && cur.enSeed !== liveSeed) {
                    toSettle.push({ ally: cur, reason: 'dismiss', changedRole: true });
                    dismissed++;
                    continue;
                }
                var fresh = buildFn(slotStr);
                if (!fresh) {
                    toSettle.push({ ally: cur, reason: 'dismiss', missingRole: true });
                    dismissed++;
                    continue;
                }
                var pendingAlign = Math.trunc(Number(cur._alignmentDelta) || 0);
                if (pendingAlign) {
                    fresh.alignmentValue = (typeof pvpClampAlignment === 'function')
                        ? pvpClampAlignment(cur.alignmentValue)
                        : Math.max(-32767, Math.min(32767, Math.round(Number(cur.alignmentValue) || 0)));
                }
                fresh._hiredAt = Number(cur._hiredAt) || 0;
                fresh._expGained = 0;
                fresh._alignmentDelta = 0;
                nextAllies.push(fresh);
                toSettle.push({ ally: cur, reason: 'refresh' });
                refreshed++;
            }
            p.allies = nextAllies;
        } catch (eBuild) {
            p.allies = prevAllies;
            invalidateMercScanCache();
            return { ok: false, reason: 'refresh_error', message: '刷新隊員資料時發生例外' };
        }

        // 先驗證隊長存檔確實寫入磁碟；失敗立即回滾，絕不結算經驗亦不同步註冊表
        if (!safeRunSaveGame(opts)) {
            p.allies = prevAllies;
            invalidateMercScanCache();
            return { ok: false, reason: 'save_failed', message: '刷新後寫入存檔失敗，已還原原本傭兵狀態' };
        }

        // 隊長槽已確定落盤（新快照 _expGained=0），此時才安全寫入待領帳本與記憶偏好
        var settleFn = opts.settleAllyExpFn || (typeof _settleAllyExp === 'function' ? _settleAllyExp : null);
        var snapPrefsFn = opts.snapshotMercPrefsFn || (typeof snapshotMercPrefs === 'function' ? snapshotMercPrefs : null);
        var questBucketFn = opts.allyQuestLootBucketFn || (typeof _allyQuestLootBucket === 'function' ? _allyQuestLootBucket : null);
        var settleMsgs = [];
        for (var si = 0; si < toSettle.length; si++) {
            var item = toSettle[si];
            try { if (questBucketFn) questBucketFn(item.ally); } catch (eQb) {}
            try { if (snapPrefsFn) snapPrefsFn(item.ally); } catch (eSp) {}
            try {
                if (settleFn) {
                    var sm = settleFn(item.ally, item.reason);
                    if (sm) settleMsgs.push(sm);
                }
            } catch (eSt) {}
        }

        syncAfterMercMutation(opts);
        if (typeof logSys === 'function' && opts.silentLog !== true) {
            for (var mi = 0; mi < settleMsgs.length; mi++) {
                try { logSys(settleMsgs[mi]); } catch (eSm) {}
            }
            if (refreshed > 0) {
                try { logSys('<span class="text-sky-300">已依最新存檔更新 ' + refreshed + ' 名隊員的資料。</span>'); } catch (eRl) {}
            }
        }
        return {
            ok: true,
            refreshed: refreshed,
            dismissed: dismissed,
            message: '已依最新存檔同步刷新 ' + refreshed + ' 名出戰傭兵裝備與等級' + (dismissed > 0 ? ('（並解散 ' + dismissed + ' 名無效隊員）') : '')
        };
    }

    function quickToggleMercenarySlot(slotN, opts) {
        opts = opts || {};
        var gate = checkMercWriteGate(opts);
        if (!gate.ok) return gate;
        var sStr = String(slotN == null ? '' : slotN).trim();
        if (!sStr) return { ok: false, reason: 'invalid_slot', message: '請指定有效的存檔槽位' };

        var curSlot = (opts.currentSlot !== undefined)
            ? opts.currentSlot
            : (typeof currentSlot !== 'undefined' ? currentSlot : null);
        if (curSlot != null && sStr === String(curSlot)) {
            return { ok: false, reason: 'self_slot', message: '無法將目前操控的本尊槽位編為傭兵' };
        }

        var p = gate.player;
        if (!Array.isArray(p.allies)) p.allies = [];
        var prevAllies;
        try { prevAllies = JSON.parse(JSON.stringify(p.allies)); } catch (eCl) { prevAllies = p.allies.slice(); }
        var existing = p.allies.find(function (a) { return a && String(a._slot) === sStr; }) || null;

        if (existing) {
            // 解散路徑：先自記憶體移除並落盤成功，再寫入待領經驗帳本，徹底避免存檔失敗仍記帳造成重複洗經驗
            p.allies = p.allies.filter(function (a) { return a !== existing; });
            if (!safeRunSaveGame(opts)) {
                p.allies = prevAllies;
                invalidateMercScanCache();
                return { ok: false, reason: 'save_failed', slot: sStr, message: '解散存檔寫入失敗，已保留該名傭兵（未結算經驗）' };
            }
            var snapPrefsFn = opts.snapshotMercPrefsFn || (typeof snapshotMercPrefs === 'function' ? snapshotMercPrefs : null);
            var settleFn = opts.settleAllyExpFn || (typeof _settleAllyExp === 'function' ? _settleAllyExp : null);
            var expMsg = '';
            if (snapPrefsFn) { try { snapPrefsFn(existing); } catch (eSp) {} }
            if (settleFn) { try { expMsg = String(settleFn(existing, 'dismiss') || ''); } catch (eSt) {} }
            syncAfterMercMutation(opts);
            if (typeof logSys === 'function' && opts.silentLog !== true) {
                try { logSys('協力傭兵（存檔 ' + esc(sStr) + '）已解散。' + expMsg); } catch (eLd) {}
            }
            return {
                ok: true,
                slot: sStr,
                action: 'dismissed',
                activeCount: p.allies.filter(Boolean).length,
                message: '已解散存檔 #' + sStr + ' 傭兵（累積經驗已結算至帳本）'
            };
        }

        // 招募路徑：先透過完整掃描確認上限、模式、獨佔與龍穴助戰，再以 buildAlly＋原子落盤招募
        var scan = scanAccountMercenarySlots(Object.assign({}, opts, { noCache: true }));
        if (scan.openSlots <= 0) {
            return { ok: false, reason: 'cap_reached', slot: sStr, message: '協力傭兵已達上限（' + scan.activeCount + '/' + scan.cap + '）' };
        }
        var targetInfo = scan.slots.find(function (x) { return String(x.slot) === sStr; });
        if (!targetInfo) {
            return { ok: false, reason: 'slot_unavailable', slot: sStr, message: '存檔 #' + sStr + ' 無可用的同模式角色' };
        }
        if (targetInfo.status === 'antharas_helper') {
            return { ok: false, reason: 'antharas_helper', slot: sStr, message: targetInfo.name + ' 目前擔任安塔瑞斯助戰者，無法招募' };
        }
        if (targetInfo.status === 'hired_other') {
            return { ok: false, reason: 'hired_other', slot: sStr, message: targetInfo.name + ' 目前已受僱於 ' + targetInfo.employerName };
        }

        var buildFn = opts.buildAllyFn || (typeof buildAlly === 'function' ? buildAlly : null);
        if (!buildFn) return { ok: false, reason: 'missing_build_ally', message: '傭兵系統尚未載入完成' };
        var ally = null;
        try { ally = buildFn(sStr); } catch (eBa) { ally = null; }
        if (!ally) return { ok: false, reason: 'build_failed', slot: sStr, message: '存檔 #' + sStr + ' 建立傭兵快照失敗' };
        ally._hiredAt = Number(opts.nowMs != null ? opts.nowMs : Date.now()) || Date.now();
        p.allies.push(ally);

        if (!safeRunSaveGame(opts)) {
            p.allies = prevAllies;
            invalidateMercScanCache();
            return { ok: false, reason: 'save_failed', slot: sStr, message: '存檔失敗，已取消招募存檔 #' + sStr };
        }

        var hiredCheckFn = opts.isHiredByOther || (typeof mercSlotHiredByOther === 'function' ? mercSlotHiredByOther : null);
        var losesFn = opts.mercClaimLosesToFn || (typeof mercClaimLosesTo === 'function' ? mercClaimLosesTo : null);
        if (hiredCheckFn && losesFn) {
            var rival = null;
            try { rival = hiredCheckFn(sStr); } catch (eRv2) { rival = null; }
            if (rival && losesFn(ally, rival)) {
                p.allies = prevAllies;
                safeRunSaveGame(opts);
                invalidateMercScanCache();
                return { ok: false, reason: 'rival_won', slot: sStr, message: targetInfo.name + ' 同時已被 ' + (rival.employerName || '其他角色') + ' 招募' };
            }
        }

        syncAfterMercMutation(opts);
        if (typeof logSys === 'function' && opts.silentLog !== true) {
            try { logSys('<span class="text-emerald-300 font-bold">' + esc(ally._allyName || targetInfo.name) + '（存檔 ' + esc(sStr) + '，Lv.' + targetInfo.lv + '）加入作戰！</span>'); } catch (eLg2) {}
        }
        return {
            ok: true,
            slot: sStr,
            action: 'hired',
            activeCount: p.allies.filter(Boolean).length,
            message: '已招募存檔 #' + sStr + ' 加入傭兵隊伍'
        };
    }

    function refreshRpgStatusBadge() {
        if (typeof document === 'undefined') return null;
        var sum = computeBossHallBridgeSummary();
        var badge = document.getElementById('mod-rpg-status-badge');
        var btn = document.getElementById('mod-inline-rpg-btn');
        if (badge && btn) {
            var kind = sum.hasPlayer ? sum.badge.kind : 'cd';
            var text = (sum.hasPlayer && kind !== 'cd') ? sum.badge.text : '';
            var tip = sum.hasPlayer
                ? ('進入 2D 討伐殿堂（情報 ' + sum.totalIntel + '｜連戰就緒 ' + sum.readyRushCount + '/' + sum.totalRushCount + '｜印記 ' + sum.totalSigils + '）')
                : '進入 2D 斜角 RPG 討伐殿堂';
            var sig = kind + '|' + text + '|' + tip;
            if (sig !== state.rpgBadgeSig) {
                state.rpgBadgeSig = sig;
                if (badge.getAttribute('data-kind') !== kind) badge.setAttribute('data-kind', kind);
                if (badge.textContent !== text) badge.textContent = text;
                if (btn.title !== tip) btn.title = tip;
            }
        }
        return sum;
    }

    // v6.6.0：放置端有活體角色時優先開原地輕量討伐佈告欄（含手機標題列），否則進原殿堂
    function openRpgQuickPopover() {
        triggerRpgWarmup();
        var sum = computeBossHallBridgeSummary();
        var lp = null;
        try { if (typeof player !== 'undefined' && player && player.cls) lp = player; } catch (e) {}
        if (!lp && root.player && root.player.cls) lp = root.player;
        var inRpg = !!(root.L1_MODE_CTRL && typeof root.L1_MODE_CTRL.isRpgActive === 'function' && root.L1_MODE_CTRL.isRpgActive());
        if (!inRpg && lp && root.L1_DOCK && typeof root.L1_DOCK.openBossBoard === 'function') {
            root.L1_DOCK.openBossBoard({ bossId: sum && sum.badge ? sum.badge.focusBossId : '' });
            return;
        }
        if (root.MOD_RPG && typeof root.MOD_RPG.open === 'function') {
            root.MOD_RPG.open({ autoOpenBossHall: true, initialHallMode: sum.badge.focusHallMode || 'single', selectedBossId: sum.badge.focusBossId || 'blackelder' });
        }
    }
    function closeRpgQuickPopover() { state.rpgQuickPopoverOpen = false; }

    function injectMapAndLoginButtons() {
        var hdrRight = document.querySelector('#map-view-panel > .panel-header > div');
        if (hdrRight && !document.getElementById('mod-inline-rpg-btn')) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'mod-inline-rpg-btn';
            btn.title = '進入 2D 斜角 RPG 討伐殿堂';
            btn.innerHTML = '<span class="mod-rpg-lbl-full">討伐殿堂</span><span class="mod-rpg-lbl-short">討伐</span><span id="mod-rpg-status-badge" data-kind="cd"></span>';
            btn.addEventListener('pointerenter', triggerRpgWarmup, { once: true });
            btn.addEventListener('focus', triggerRpgWarmup, { once: true });
            btn.addEventListener('click', openRpgQuickPopover);
            var pandoraBtn = document.getElementById('btn-pandora-shortcut');
            if (pandoraBtn && pandoraBtn.parentNode === hdrRight) hdrRight.insertBefore(btn, pandoraBtn);
            else hdrRight.insertBefore(btn, hdrRight.firstChild);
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
            if (startBtn && startBtn.parentNode === menu) menu.insertBefore(lBtn, startBtn.nextSibling);
            else if (stgWrap && stgWrap.parentNode === menu) menu.insertBefore(lBtn, stgWrap);
            else menu.appendChild(lBtn);
        }
    }

    // ── ② 角色狀態標題列：助手徽章（v6.0.4 桌機統一開啟掛機助手視窗，移除重複小彈窗） ──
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

    function openAssistPopover() {
        if (root.L1_WIN_MGR && typeof root.L1_WIN_MGR.isDesktopActive === 'function' && root.L1_WIN_MGR.isDesktopActive()) {
            if (typeof root.L1_WIN_MGR.toggle === 'function') root.L1_WIN_MGR.toggle('assistant');
            return;
        }
        // v6.0.5 P1-2：手機與關閉 v4shell 後備共用同一套掛機助手（3 選 1 懶人模式＋現在建議）
        if (typeof document === 'undefined' || !document.body) { navigate('workbench:smartafk'); return; }
        var exist = document.getElementById('mod-assist-fallback-modal');
        if (exist) { exist.remove(); return; }
        var ov = document.createElement('div');
        ov.id = 'mod-assist-fallback-modal';
        ov.className = 'l1-assist-host';
        ov.style.cssText = 'position:fixed;inset:0;top:var(--orig-bar-h,0px);bottom:var(--m-nav-h,0px);z-index:175000;background:rgba(5,4,3,0.78);display:flex;align-items:center;justify-content:center;padding:10px;box-sizing:border-box;';
        ov.innerHTML = '<div style="width:min(520px,96vw);max-height:88vh;display:flex;flex-direction:column;background:#161310;border:1px solid #8a6c3a;color:#e7dcc4;overflow:hidden">'
            + '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:#221b13;border-bottom:1px solid #6b5432"><strong style="font-size:13px;color:#fde68a">掛機助手</strong><button type="button" id="mod-ast-fb-close" style="background:#2d2217;color:#e7dcc4;border:1px solid #7a6037;padding:2px 9px;cursor:pointer;font-size:12px">關閉</button></div>'
            + '<div class="l1-assist-fb-body" style="padding:10px;overflow-y:auto;flex:1">載入中…</div></div>';
        document.body.appendChild(ov);
        var closeFn = function () { if (ov.parentNode) ov.remove(); };
        ov.querySelector('#mod-ast-fb-close').addEventListener('click', closeFn);
        ov.addEventListener('click', function (ev) { if (ev.target === ov) closeFn(); });
        var body = ov.querySelector('.l1-assist-fb-body');
        var renderFn = (root.L1_WIN_MGR && typeof root.L1_WIN_MGR.renderAssistantBody === 'function')
            ? root.L1_WIN_MGR.renderAssistantBody : root.L1_RENDER_ASSISTANT_BODY;
        Promise.resolve(refreshAssistBadge()).then(function (list) {
            if (typeof renderFn === 'function') renderFn(body, list || state.assistAdvice || [], undefined, undefined, undefined, { fallbackModal: true, onClose: closeFn });
            else navigate('workbench:smartafk');
        });
    }
    function closeAssistPopover() {
        var fb = typeof document !== 'undefined' ? document.getElementById('mod-assist-fallback-modal') : null;
        if (fb) fb.remove();
        if (root.L1_WIN_MGR && typeof root.L1_WIN_MGR.isDesktopActive === 'function' && root.L1_WIN_MGR.isDesktopActive() && typeof root.L1_WIN_MGR.close === 'function') {
            root.L1_WIN_MGR.close('assistant');
        }
    }

    function ensureAssistBadges() {
        var makeBadge = function (id, cntId) {
            var b = document.createElement('button');
            b.type = 'button';
            b.id = id;
            b.title = '開啟掛機助手';
            b.setAttribute('data-level', 'none');
            b.innerHTML = '<span class="mod-assist-ico" aria-hidden="true" style="display:inline-block;width:14px;height:15px;vertical-align:-3px;margin-right:2px;background:url(rpg/ui/l1_menu_icons_hd.png?v=l1hd2) 25% 100% / 500% 200% no-repeat;image-rendering:auto"></span><span id="' + cntId + '"></span>';
            b.addEventListener('click', function (ev) { ev.stopPropagation(); openAssistPopover(); });
            return b;
        };
        var hdr = document.querySelector('#status-panel > .panel-header');
        if (hdr && !document.getElementById('mod-assist-badge')) {
            var b = makeBadge('mod-assist-badge', 'mod-assist-cnt');
            var stCls = document.getElementById('st-class');
            if (stCls && stCls.parentNode === hdr) hdr.insertBefore(b, stCls);
            else hdr.appendChild(b);
        }
        var msRow1 = document.querySelector('#m-status .ms-row1');
        if (msRow1 && !document.getElementById('mod-assist-badge-m')) {
            msRow1.appendChild(makeBadge('mod-assist-badge-m', 'mod-assist-cnt-m'));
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
            try { state.assistAdvice = await root.MOD_ASSISTANT.getLiveAdvice(); } catch (e) {}
        } else {
            state.assistAdvice = [];
        }
        applyBadgeAppearance(state.assistAdvice);
        return state.assistAdvice;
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
                    var r = origRenderSquad.apply(this, arguments);
                    renderMobileRecruitBox();
                    return r;
                } finally {
                    state.inSquadRender = false;
                }
            };
            wrappedRenderSquad.__modShellWrapped = true;
            root.renderSquadPanel = wrappedRenderSquad;
        }

        function renderMobileRecruitBox(flashMsg, flashIsErr) {
            if (typeof document === 'undefined' || !isEnabled()) return;
            if (document.documentElement && document.documentElement.classList.contains('l1-v4-client')) return;
            var sqBody = document.getElementById('squad-body');
            if (!sqBody || !hasLoadedPlayer()) return;
            if (flashMsg !== undefined) {
                state.mobileRecruitFlash = String(flashMsg || '');
                state.mobileRecruitFlashErr = !!flashIsErr;
            }
            var box = document.getElementById('mod-mobile-recruit-box');
            if (!box) {
                box = document.createElement('div');
                box.id = 'mod-mobile-recruit-box';
                sqBody.insertBefore(box, sqBody.firstChild);
                box.addEventListener('click', function (ev) {
                    var fillBtn = ev.target && ev.target.closest('[data-mmr-fill]');
                    var refBtn = ev.target && ev.target.closest('[data-mmr-refresh]');
                    var togBtn = ev.target && ev.target.closest('[data-mmr-slot]');
                    var res = fillBtn ? quickFillBestMercenaries() : (refBtn ? quickRefreshAllMercenaries() : (togBtn ? quickToggleMercenarySlot(togBtn.getAttribute('data-mmr-slot')) : null));
                    if (res) renderMobileRecruitBox(res.message, !res.ok);
                });
            }
            var scan = scanAccountMercenarySlots();
            var listHtml = scan.slots.length
                ? scan.slots.map(function (s) {
                    var disabled = (s.status === 'hired_other' || s.status === 'antharas_helper') || (s.status === 'available' && scan.openSlots <= 0);
                    var actTxt = s.status === 'active' ? '解散' : (s.status === 'available' ? '招募' : s.statusLabel);
                    return '<div class="mmr-item"><span>#' + esc(s.slot) + ' <strong>' + esc(s.name) + '</strong> Lv.' + s.lv + ' ' + esc(s.clsName) + '</span>'
                        + '<button type="button" class="mmr-btn" data-mmr-slot="' + esc(s.slot) + '"' + (disabled ? ' disabled' : '') + '>' + esc(actTxt) + '</button></div>';
                }).join('')
                : '<div style="color:#a89b82">尚無其他同模式分身存檔。</div>';
            var msgColor = state.mobileRecruitFlashErr ? '#fca5a5' : '#fcd34d';
            box.innerHTML =
                '<div class="mmr-top">' +
                    '<span><strong>16 槽分身快召</strong>｜' + scan.activeCount + '/' + scan.cap + '（掉寶 ×' + scan.dropMult + '）</span>' +
                    '<div class="mmr-btns">' +
                        '<button type="button" class="mmr-btn is-fill" data-mmr-fill="1"' + (scan.openSlots <= 0 || scan.availableCount <= 0 ? ' disabled' : '') + '>一鍵補滿最強</button>' +
                        '<button type="button" class="mmr-btn" data-mmr-refresh="1"' + (scan.activeCount <= 0 ? ' disabled' : '') + '>更新裝備</button>' +
                    '</div>' +
                '</div>' +
                '<div class="mmr-msg" style="font-size:11px;color:' + msgColor + ';">' + esc(state.mobileRecruitFlash) + '</div>' +
                '<div class="mmr-list">' + listHtml + '</div>';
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
                    var arr = JSON.parse(localStorage.getItem('afk_hist_' + s) || 'null');
                    if (!Array.isArray(arr) || !arr.length) continue;
                    var sum = (typeof slotSummary === 'function') ? slotSummary(s) : null;
                    var rName = (sum && (sum.name || sum.cls)) || ('存檔 ' + s);
                    arr.slice(-3).forEach(function (entry) { histRows.push({ role: rName, entry: entry }); });
                }
            }
        } catch (e) {}
        histRows.sort(function (a, b) {
            return Number((b.entry && (b.entry.to || b.entry.ts || b.entry.end)) || 0) - Number((a.entry && (a.entry.to || a.entry.ts || a.entry.end)) || 0);
        });
        var histItem = root.AFK_SETTINGS && Array.isArray(root.AFK_SETTINGS._items)
            ? root.AFK_SETTINGS._items.find(function (it) { return it && String(it.label || '').indexOf('離線') >= 0; }) : null;
        var cards = histRows.slice(0, 8).map(function (row) {
            var e = row.entry || {};
            var endTs = Number(e.to || e.ts || e.end || 0);
            var timeStr = endTs ? new Date(endTs).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '最近離線';
            var durMin = Math.round(Number(e.durMs || e.ms || 0) / 60000);
            return '<div style="background:#0b1220;border:1px solid #334155;border-radius:6px;padding:7px 9px;font-size:12px">'
                + '<div style="display:flex;justify-content:space-between"><strong style="color:#fde68a">' + esc(row.role) + '</strong><span style="color:#94a3b8;font-size:11px">' + esc(timeStr) + (durMin > 0 ? (' · ' + durMin + '分') : '') + '</span></div>'
                + '<div style="color:#cbd5e1;font-size:11px">獵場：' + esc(e.mapName || e.map || '未知獵場') + '｜EXP +' + Number(e.exp || 0).toLocaleString() + '｜金幣 +' + Number(e.gold || 0).toLocaleString() + '</div></div>';
        }).join('');
        pane.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><strong style="font-size:12px;color:#fde68a">離線掛機近期摘要（唯讀）</strong>'
            + (histItem ? '<button type="button" id="mod-inline-hist-full" style="background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:3px 9px;cursor:pointer;font-size:11px;font-weight:700">完整比較視窗</button>' : '')
            + '</div><div style="display:flex;flex-direction:column;gap:6px">' + (cards || '<div style="padding:14px;text-align:center;color:#94a3b8;font-size:12px">尚無離線掛機結算紀錄。</div>') + '</div>';
        var fullBtn = pane.querySelector('#mod-inline-hist-full');
        if (fullBtn && histItem && typeof histItem.onClick === 'function') fullBtn.addEventListener('click', histItem.onClick);
    }

    // v6.0.4：消除重複的快照 CRUD 清單，統一委派 MOD_PRIVATE_HUB.openVaultModal()
    function renderCustomVault(pane) {
        var sbOn = isSandboxRunning();
        var diag = root.MOD_DIAG && typeof root.MOD_DIAG.collectReport === 'function' ? root.MOD_DIAG.collectReport() : null;
        var rt = diag && diag.runtime;
        var lsPct = root.MOD_ASSISTANT && typeof root.MOD_ASSISTANT.estimateLocalStoragePct === 'function' ? root.MOD_ASSISTANT.estimateLocalStoragePct() : 0;
        pane.innerHTML = '<div style="display:flex;flex-direction:column;gap:8px;padding:10px;background:#0b1220;border:1px solid #334155;border-radius:6px;font-size:12px">'
            + '<strong style="color:#fde68a">存檔保險箱與空間診斷</strong>'
            + '<div style="color:' + (sbOn ? '#fbbf24' : '#93c5fd') + '">'
            + (sbOn ? '目前處於魔改沙盒模式，請先退出沙盒再建立或還原備份。' : ('模式：' + (rt && rt.mode === 'RPG' ? '2D 斜角 RPG' : '經典放置') + ' ｜ 寫入：' + (rt && rt.isWriter ? '主控' : '唯讀') + ' ｜ 空間：' + lsPct + '%'))
            + '</div>'
            + '<button type="button" id="mod-ivault-modal-btn" style="align-self:flex-start;background:#0284c7;color:#fff;border:1px solid #38bdf8;border-radius:5px;padding:6px 12px;cursor:pointer;font-size:12px;font-weight:700">開啟存檔保險箱</button>'
            + '</div>';
        var modalBtn = pane.querySelector('#mod-ivault-modal-btn');
        if (modalBtn) {
            modalBtn.addEventListener('click', function () {
                if (root.MOD_PRIVATE_HUB && typeof root.MOD_PRIVATE_HUB.openVaultModal === 'function') root.MOD_PRIVATE_HUB.openVaultModal();
            });
        }
    }

    function renderCustomPlugins(pane) {
        var modToggles = (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.list === 'function')
            ? root.AFK_TOGGLES.list().filter(function (t) { return t && /^mod_/.test(t.id); }) : [];
        var togglesHtml = modToggles.length ? modToggles.map(function (t) {
            var on = root.AFK_TOGGLES.enabled(t.id);
            return '<label style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 8px;border-bottom:1px solid #1e293b;cursor:pointer;font-size:12px">'
                + '<span><strong>' + esc(t.name) + '</strong></span>'
                + '<input type="checkbox" data-inline-mod-toggle="' + esc(t.id) + '"' + (on ? ' checked' : '') + ' /></label>';
        }).join('') : '<div style="padding:8px;color:#94a3b8;font-size:12px">目前沒有可調整的模組清單。</div>';

        var extraTools = [];
        if (root.AFK_DEX_API && typeof root.AFK_DEX_API.open === 'function') extraTools.push({ label: '怪物/掉落查詢', fn: function () { root.AFK_DEX_API.open(); } });
        if (root.AFK_WIKI_API && typeof root.AFK_WIKI_API.open === 'function') extraTools.push({ label: '遊戲小百科', fn: function () { root.AFK_WIKI_API.open(); } });
        [['m-afk-nav-train', '木人場'], ['m-afk-nav-junkmgr', '廢品標記管理'], ['m-afk-nav-dograce', '賽狗場'], ['m-afk-nav-relicbatch', '遺物整理']].forEach(function (sp) {
            var orig = document.getElementById(sp[0]);
            if (orig) extraTools.push({ label: sp[1], fn: function () { orig.click(); } });
        });
        if (root.AFK_SETTINGS && Array.isArray(root.AFK_SETTINGS._items)) {
            root.AFK_SETTINGS._items.forEach(function (it) {
                if (it && it.label && typeof it.onClick === 'function') extraTools.push({ label: it.label, fn: it.onClick });
            });
        }
        var btnStyle = 'background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:4px;padding:5px 8px;cursor:pointer;font-size:12px;font-weight:700';
        pane.innerHTML = '<div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 10px;display:flex;flex-direction:column;gap:8px">'
            + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">'
            + '<button type="button" id="mod-plg-all-toggles" style="' + btnStyle + ';color:#fde68a">全外掛開關面板</button>'
            + '<button type="button" id="mod-plg-squad" style="' + btnStyle + '">隊伍戰術指揮</button>'
            + '<button type="button" id="mod-plg-console" style="' + btnStyle + '">系統總控診斷</button>'
            + extraTools.map(function (t, i) { return '<button type="button" data-plg-tool="' + i + '" style="' + btnStyle + '">' + esc(t.label) + '</button>'; }).join('')
            + '</div></div>'
            + '<div style="background:#0b1220;border:1px solid #334155;border-radius:8px;overflow:hidden">'
            + '<div style="display:flex;justify-content:space-between;padding:7px 10px;background:#111827;border-bottom:1px solid #1e293b"><strong style="font-size:12px;color:#7dd3fc">私人擴充模組開關</strong><span id="mod-inline-toggle-hint" style="font-size:11px;color:#94a3b8">切換後重整生效</span></div>'
            + togglesHtml + '</div>';

        var bAll = pane.querySelector('#mod-plg-all-toggles');
        if (bAll) bAll.addEventListener('click', function () { if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.openPanel === 'function') root.AFK_TOGGLES.openPanel(); });
        var bSq = pane.querySelector('#mod-plg-squad');
        if (bSq) bSq.addEventListener('click', function () { navigate('workbench:squad'); });
        var bCon = pane.querySelector('#mod-plg-console');
        if (bCon) bCon.addEventListener('click', function () { if (root.MOD_PRIVATE_HUB && typeof root.MOD_PRIVATE_HUB.openConsoleModal === 'function') root.MOD_PRIVATE_HUB.openConsoleModal(); });
        pane.querySelectorAll('[data-plg-tool]').forEach(function (btn) {
            var tool = extraTools[parseInt(btn.getAttribute('data-plg-tool'), 10)];
            if (tool && typeof tool.fn === 'function') btn.addEventListener('click', tool.fn);
        });
        pane.querySelectorAll('[data-inline-mod-toggle]').forEach(function (chk) {
            chk.addEventListener('change', function () {
                if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.set === 'function') root.AFK_TOGGLES.set(chk.getAttribute('data-inline-mod-toggle'), !!chk.checked);
                var hint = pane.querySelector('#mod-inline-toggle-hint');
                if (hint) { hint.style.color = '#fbbf24'; hint.textContent = '已更新開關設定，重新整理後生效'; }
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

    // ── ⑤ 共用倉庫標題列捷徑（v6.0.4 導向背包整理視窗，不再開啟重複大彈窗） ──
    function injectWarehouseShortcut() {
        var hdr = document.getElementById('warehouse-window-drag');
        if (!hdr || document.getElementById('mod-wh-sidebyside-btn')) return;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'mod-wh-sidebyside-btn';
        btn.textContent = '背包整理';
        btn.title = '前往背包整理與批次存倉';
        btn.addEventListener('click', function () {
            if (!navigate('workbench:bag') && root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.open === 'function') root.MOD_WORKBENCH.open('bag');
        });
        var closeBtn = document.getElementById('warehouse-window-close');
        if (closeBtn && closeBtn.parentNode === hdr) hdr.insertBefore(btn, closeBtn);
        else hdr.appendChild(btn);
    }

    // ── ⑤-B 選角右側古典石刻銘牌（掛機地點 / 離線時間 / 傳統掉裝開關） ──────
    function syncLoadSelectedMeta() {
        if (typeof document === 'undefined') return false;
        var actionPanel = document.getElementById('load-action-panel');
        if (!actionPanel) return false;
        var meta = document.getElementById('mod-load-slot-meta');
        if (!isEnabled()) {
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
        if (!slot || !(selectedCard && selectedCard.classList && selectedCard.classList.contains('filled'))) {
            meta.style.display = 'none';
            return false;
        }

        var info = (root.AFK_SLOTINFO && typeof root.AFK_SLOTINFO.read === 'function') ? (root.AFK_SLOTINFO.read(slot) || {}) : {};
        var tradEnabled = !!(root.AFK_TRAD && typeof root.AFK_TRAD.isOn === 'function'
            && (!root.AFK_TOGGLES || typeof root.AFK_TOGGLES.enabled !== 'function' || root.AFK_TOGGLES.enabled('traditional')));

        var lines = [];
        if (info.sherine) lines.push('<div class="mod-lsm-line mod-lsm-sherine">' + esc(info.sherine === 'mad' ? '狀態：瘋狂席琳' : '狀態：席琳世界') + '</div>');
        if (info.mapName) lines.push('<div class="mod-lsm-line" title="' + esc(info.mapName) + '">所在：' + esc(info.mapName) + '</div>');
        if (info.idleText) lines.push('<div class="mod-lsm-line mod-lsm-sub">離線：' + esc(String(info.idleText).replace(/^⏱\s*(已掛機\s*)?/, '')) + '</div>');
        if (!lines.length && !tradEnabled) { meta.style.display = 'none'; return false; }

        var tradHtml = '';
        if (tradEnabled) {
            var isTradOn = !!root.AFK_TRAD.isOn(slot);
            tradHtml = '<button id="mod-load-trad-btn" type="button" class="' + (isTradOn ? 'is-on' : '') + '" '
                + 'title="傳統模式(偽)：開啟的角色，打到／製作／潘朵拉來的裝備自帶隨機強化值（商店買的維持 +0）。隨時可改，只影響之後拿到的裝備。">'
                + (isTradOn ? '◆ 傳統掉裝：開' : '◇ 傳統掉裝：關') + '</button>';
        }
        meta.innerHTML = lines.join('') + tradHtml;
        meta.style.display = 'block';
        var tradBtn = tradEnabled ? document.getElementById('mod-load-trad-btn') : null;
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
                if (root.MOD_RPG && typeof root.MOD_RPG.open === 'function') { root.MOD_RPG.open({ autoOpenBossHall: true }); return true; }
                return false;
            }
            if (target === 'vault') {
                if (root.MOD_PRIVATE_HUB && typeof root.MOD_PRIVATE_HUB.openVaultModal === 'function') { root.MOD_PRIVATE_HUB.openVaultModal(); return true; }
                return false;
            }
            if (target === 'settings:plugins') { root.L1_WIN_MGR.open('settings', 'plugins'); return true; }
            if (target.indexOf('workbench:') === 0) {
                var sub = target.slice(10);
                if (sub === 'sim:calc') sub = 'sim_calc';
                root.L1_WIN_MGR.open('workbench', sub);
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
        if (target === 'workbench:recruit') {
            if (root.L1_WIN_MGR && typeof root.L1_WIN_MGR.open === 'function' && typeof root.L1_WIN_MGR.isDesktopActive === 'function' && root.L1_WIN_MGR.isDesktopActive()) {
                root.L1_WIN_MGR.open('community', 'recruit');
                return true;
            }
            var sqPanelR = typeof document !== 'undefined' ? document.getElementById('squad-panel') : null;
            if (sqPanelR) {
                sqPanelR.style.display = '';
                if (document.body && document.body.classList && document.body.classList.contains('m-mobile')) {
                    var navLeftR = document.querySelector('#m-nav .m-nav-btn[data-view="left"]');
                    if (navLeftR && typeof navLeftR.click === 'function') navLeftR.click();
                }
                if (typeof root.renderSquadPanel === 'function') { try { root.renderSquadPanel(); } catch (eR1) {} }
                if (sqPanelR.scrollIntoView) { try { sqPanelR.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (eR2) {} }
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
            state.assistTimer = setInterval(function () {
                if (typeof document !== 'undefined' && document.hidden) return;
                ensureAssistBadges();
                refreshAssistBadge();
                refreshRpgStatusBadge();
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
                            refreshRpgStatusBadge();
                        }
                    });
                    obs.observe(gsEl, { attributes: true, attributeFilter: ['class'] });
                } catch (e) {}
            }
        }
        refreshAssistBadge();
        refreshRpgStatusBadge();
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
        syncLoadSelectedMeta: syncLoadSelectedMeta,
        computeBossHallBridgeSummary: computeBossHallBridgeSummary,
        scanAccountMercenarySlots: scanAccountMercenarySlots,
        quickFillBestMercenaries: quickFillBestMercenaries,
        quickRefreshAllMercenaries: quickRefreshAllMercenaries,
        quickToggleMercenarySlot: quickToggleMercenarySlot,
        refreshRpgStatusBadge: refreshRpgStatusBadge,
        openRpgQuickPopover: openRpgQuickPopover,
        closeRpgQuickPopover: closeRpgQuickPopover
    };
});
