/**
 * mod/mod-workbench.js — v1.8.0【🧰 私人工作台】獨立覆蓋大面板
 *
 * 整合三大高頻工作台（Esc 或關閉離開，不更動原版 76 支外掛 DOM）：
 *   1. 🎒 背包 × 倉庫並排 ＋ 多條件篩選 ＋ 安全清倉試跑
 *   2. 🔨 強化不關窗（複用原版 executeEnhance / executeAutoSafeEnhance + 安定防爆鎖 + 流水紀錄）
 *   3. 📊 掛機效率分析中心（1h/24h/7d/全部、分組比較、CSV 匯出）
 */
(function (root) {
    'use strict';

    var modalEl = null;
    var activeTab = 'bag'; // 'bag' | 'enhance' | 'analytics' | 'sim' | 'smartafk' | 'squad' | 'legion' | 'sandbox'
    var VALID_TABS = ['bag', 'enhance', 'analytics', 'sim', 'smartafk', 'squad', 'legion', 'sandbox'];
    var mountedHosts = []; // [{ hostEl, sectionKey, opts, pausedByModal }]
    var LAST_TAB_KEY = 'mod_wb_last_tab_v1';

    // 預先註冊按需模組「分身軍團整備」的逃生開關，未點進工作台也可於設定頁啟停
    if (typeof window !== 'undefined' && root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
        try {
            root.AFK_TOGGLES.register({
                id: 'mod_legion_prep',
                name: '分身軍團整備與跨角色配裝調度',
                desc: '於工作台總覽同帳號分身狀態、分析跨角色裝備升級建議並支援兩段式安全倉庫調度',
                group: '遊戲玩法',
                def: true
            });
        } catch (eRegLg) {}
    }

    var TACTIC_MODE_LABELS = {
        assist: '協同圍攻',
        guard: '前衛護衛',
        hold: '原地待命',
        standby: '原地待命'
    };

    var CLASS_LABELS = {
        royal: '王族',
        knight: '騎士',
        elf: '妖精',
        mage: '法師',
        dark: '黑妖',
        dragon: '龍騎士',
        illusion: '幻術士',
        warrior: '狂戰士'
    };

    function saveLastTab(tab) {
        try {
            if (typeof sessionStorage !== 'undefined' && VALID_TABS.indexOf(tab) >= 0) {
                sessionStorage.setItem(LAST_TAB_KEY, tab);
            }
        } catch (e) {}
    }

    function loadLastTab() {
        try {
            if (typeof sessionStorage !== 'undefined') {
                var saved = sessionStorage.getItem(LAST_TAB_KEY);
                if (VALID_TABS.indexOf(saved) >= 0) return saved;
            }
        } catch (e) {}
        return null;
    }

    function scrollActiveTabIntoView() {
        if (!modalEl) return;
        try {
            var actBtn = modalEl.querySelector('[data-wb-tab="' + activeTab + '"]');
            if (actBtn && typeof actBtn.scrollIntoView === 'function') {
                actBtn.scrollIntoView({ inline: 'nearest', block: 'nearest' });
            }
        } catch (e) {}
    }

    var MOD_LAZY_MAP = {
        bag: { globalName: 'MOD_BAG_CORE', src: 'mod/mod-bag-core.js' },
        analytics: { globalName: 'MOD_ANALYTICS', src: 'mod/mod-analytics.js' },
        sim: { globalName: 'MOD_SIMULATOR', src: 'mod/mod-simulator.js' },
        smartafk: { globalName: 'MOD_SMART_AFK', src: 'mod/mod-smart-afk.js' },
        squad: { globalName: 'MOD_SQUAD_CMD', src: 'mod/mod-squad-cmd.js' },
        legion: { globalName: 'MOD_LEGION_PREP', src: 'mod/mod-legion-prep.js?v=846092d59a' },
        sandbox: { globalName: 'MOD_SANDBOX_RULES', src: 'mod/mod-sandbox-rules.js' }
    };
    var modLazyState = {};
    var bagFilterTimer = null;
    var legionState = {
        selectedSlot: null,
        msg: '',
        msgColor: '#86efac'
    };

    function ensureTabModuleLoaded(tabKey, forceRetry) {
        var spec = MOD_LAZY_MAP[tabKey];
        if (!spec) return true;
        if (root[spec.globalName]) return true;
        if (modLazyState[tabKey] === 'loading') return false;
        if (modLazyState[tabKey] === 'error' && !forceRetry) return false;
        if (typeof document === 'undefined' || !document.head) return false;

        modLazyState[tabKey] = 'loading';
        var sc = document.createElement('script');
        var sep = spec.src.indexOf('?') >= 0 ? '&' : '?';
        sc.src = spec.src + (forceRetry ? (sep + 'retry=' + Date.now()) : '');
        sc.onload = function () {
            modLazyState[tabKey] = root[spec.globalName] ? 'loaded' : 'error';
            refreshAll();
        };
        sc.onerror = function () {
            modLazyState[tabKey] = 'error';
            refreshAll();
        };
        document.head.appendChild(sc);
        return false;
    }

    var bagState = {
        search: '',
        category: 'all',
        quality: 'all',
        minEn: '',
        lockState: 'all',
        wearableOnly: false,
        keepPerId: 1,
        maxCleanEn: 0,
        protectBless: true,
        protectAnc: true,
        protectRelic: true,
        protectRemains: true,
        protectAttr: true,
        dryRun: null,
        batchMsg: '',
        batchMsgColor: '#86efac'
    };

    var enhState = {
        filter: 'all', // 'all' | 'eq' | 'wpn' | 'arm' | 'acc'
        selectedUid: null,
        selectedIsEq: true,
        scrollKind: 'norm', // 'norm' | 'bless'
        safeLock: true,
        logs: [],
        stats: { total: 0, ok: 0, none: 0, destroyed: 0 }
    };

    var anaState = {
        windowKey: '24h',
        sourceMode: 'all'
    };

    var squadState = {
        allyIdx: 0,
        itemUid: '',
        checkResult: null
    };

    var simState = {
        subTab: 'ab', // 'ab' | 'calc'
        targetKey: 'hall:blackelder', // 'hall:blackelder' | 'hall:baphomet' | 'hall:dk' | 'hall:elder' | 'hall:kurt' | 'mob:<id>'
        difficulty: 'practice', // 'practice' | 'authentic' | 'heroic'
        customMobId: 'orc',
        eqA: {},
        eqB: {},
        initialized: false,
        roleSig: null,
        picker: null, // { side: 'A'|'B', slotKey: 'wpn', source: 'dex'|'inv'|'wh'|'eq', query: '' }
        presetSelected: 'farm',
        presetMsg: '',
        presetMsgColor: '#86efac',
        presetPreview: null,
        calc: {
            sourceKey: 'custom_wpn',
            type: 'wpn',
            safe: 6,
            maxEn: 15,
            noEnhance: false,
            relic: false,
            startEn: 0,
            goalEn: 9,
            strategy: 'norm',
            basePieceGold: 28200,
            normScrollGold: 22500,
            blessScrollGold: 67500,
            budgetGold: 0,
            ownedCount: 1,
            keepLastOne: true
        }
    };

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function hasLoadedPlayer() {
        return typeof player !== 'undefined' && player && !!player.cls;
    }

    function isInTown() {
        try {
            return typeof mapState !== 'undefined' && mapState && String(mapState.current || '').indexOf('town_') === 0;
        } catch (e) {
            return false;
        }
    }

    function safeFullName(item) {
        if (!item) return '';
        try {
            if (typeof getItemFullName === 'function') {
                return String(getItemFullName(item)).replace(/<[^>]*>/g, '');
            }
        } catch (e) {}
        var def = (typeof DB !== 'undefined' && DB.items) ? DB.items[item.id] : null;
        var prefix = (Number(item.en) || 0) !== 0 ? ((item.en > 0 ? '+' : '') + item.en + ' ') : '';
        return prefix + ((def && def.n) || item.id || '');
    }

    function getWhItems() {
        try {
            if (typeof loadWarehouse === 'function') {
                var w = loadWarehouse();
                return (w && Array.isArray(w.items)) ? w.items : [];
            }
        } catch (e) {}
        return [];
    }

    function getWhGold() {
        try {
            if (typeof loadWarehouse === 'function') {
                var w = loadWarehouse();
                return (w && Number(w.gold)) || 0;
            }
        } catch (e) {}
        return 0;
    }

    function buildDeps() {
        return {
            itemsDb: (typeof DB !== 'undefined' && DB.items) ? DB.items : {},
            checkCanEquip: typeof checkCanEquip === 'function' ? checkCanEquip : null,
            getSellPrice: typeof getSellPrice === 'function' ? function (it) { return getSellPrice(it); } : null,
            isCollected: typeof isEquipObtained === 'function' ? isEquipObtained : null
        };
    }

    function renderFilterBar() {
        return [
            '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;background:#0b1220;border:1px solid #334155;border-radius:8px;padding:8px">',
            '  <input id="mod-wb-search" type="search" value="' + esc(bagState.search) + '" placeholder="🔍 搜尋名稱 / 詞綴 / +強化" style="flex:1;min-width:160px;background:#0f172a;color:#f1f5f9;border:1px solid #475569;border-radius:6px;padding:5px 9px;font-size:12px">',
            '  <select id="mod-wb-cat" style="background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:5px 8px;font-size:12px">',
            '    <option value="all"' + (bagState.category === 'all' ? ' selected' : '') + '>全部分類</option>',
            '    <option value="wpn"' + (bagState.category === 'wpn' ? ' selected' : '') + '>武器</option>',
            '    <option value="arm"' + (bagState.category === 'arm' ? ' selected' : '') + '>防具</option>',
            '    <option value="acc"' + (bagState.category === 'acc' ? ' selected' : '') + '>飾品</option>',
            '    <option value="relic"' + (bagState.category === 'relic' ? ' selected' : '') + '>遺物</option>',
            '    <option value="remains"' + (bagState.category === 'remains' ? ' selected' : '') + '>席琳遺骸</option>',
            '    <option value="scroll"' + (bagState.category === 'scroll' ? ' selected' : '') + '>卷軸</option>',
            '    <option value="etc"' + (bagState.category === 'etc' ? ' selected' : '') + '>材料/其他</option>',
            '  </select>',
            '  <select id="mod-wb-qual" style="background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:5px 8px;font-size:12px">',
            '    <option value="all"' + (bagState.quality === 'all' ? ' selected' : '') + '>全部品質</option>',
            '    <option value="bless"' + (bagState.quality === 'bless' ? ' selected' : '') + '>祝福</option>',
            '    <option value="anc"' + (bagState.quality === 'anc' ? ' selected' : '') + '>遠古</option>',
            '    <option value="attr"' + (bagState.quality === 'attr' ? ' selected' : '') + '>詞綴/套裝</option>',
            '    <option value="cursed"' + (bagState.quality === 'cursed' ? ' selected' : '') + '>詛咒</option>',
            '    <option value="normal"' + (bagState.quality === 'normal' ? ' selected' : '') + '>一般白裝</option>',
            '  </select>',
            '  <input id="mod-wb-minen" type="number" min="-1" max="20" value="' + esc(bagState.minEn) + '" placeholder="最低+N" style="width:74px;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:5px 7px;font-size:12px">',
            '  <select id="mod-wb-lock" style="background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:5px 8px;font-size:12px">',
            '    <option value="all"' + (bagState.lockState === 'all' ? ' selected' : '') + '>鎖定:全部</option>',
            '    <option value="locked"' + (bagState.lockState === 'locked' ? ' selected' : '') + '>僅已鎖</option>',
            '    <option value="unlocked"' + (bagState.lockState === 'unlocked' ? ' selected' : '') + '>僅未鎖</option>',
            '  </select>',
            '  <label style="display:flex;align-items:center;gap:4px;font-size:12px;color:#cbd5e1;cursor:pointer"><input id="mod-wb-wear" type="checkbox"' + (bagState.wearableOnly ? ' checked' : '') + '>只列可穿</label>',
            '</div>'
        ].join('');
    }

    function renderBagListsHtml() {
        var loaded = hasLoadedPlayer();
        var bagCore = root.MOD_BAG_CORE;
        var deps = buildDeps();
        var rawInv = loaded && Array.isArray(player.inv) ? player.inv : [];
        var rawWh = loaded ? getWhItems() : [];
        var criteria = {
            search: bagState.search,
            category: bagState.category,
            quality: bagState.quality,
            minEn: bagState.minEn,
            lockState: bagState.lockState,
            wearableOnly: bagState.wearableOnly
        };
        var invList = bagCore ? bagCore.filterItems(rawInv, criteria, deps) : rawInv;
        var whList = bagCore ? bagCore.filterItems(rawWh, criteria, deps) : rawWh;
        var town = isInTown();
        var noStoreList = typeof WH_NO_STORE !== 'undefined' && Array.isArray(WH_NO_STORE) ? WH_NO_STORE : [];
        var whGoldVal = loaded ? getWhGold() : 0;
        var pGoldVal = loaded ? (Number(player.gold) || 0) : 0;
        var depositable = invList.filter(function (it) {
            return it && !it.lock && noStoreList.indexOf(it.id) < 0;
        });
        var canBatchDep = loaded && town && depositable.length > 0;

        var invRows = invList.slice(0, 140).map(function (it) {
            var cantStore = !loaded || !town || !!it.lock || noStoreList.indexOf(it.id) >= 0;
            var cntTxt = (it.cnt || 1) > 1 ? (' ×' + it.cnt) : '';
            return '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 7px;border-bottom:1px solid #1e293b;font-size:12px">'
                + '<span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:' + (it.lock ? '#fde68a' : '#e2e8f0') + '">' + (it.lock ? '🔒 ' : '') + esc(safeFullName(it)) + esc(cntTxt) + '</span>'
                + '<div style="display:flex;gap:4px;flex-shrink:0">'
                + '  <button data-wb-lock="' + esc(it.uid) + '" ' + (!loaded ? 'disabled ' : '') + 'title="鎖定/解鎖" style="background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:5px;padding:2px 6px;cursor:pointer;font-size:11px">' + (it.lock ? '解鎖' : '鎖定') + '</button>'
                + '  <button data-wb-dep="' + esc(it.uid) + '" ' + (cantStore ? 'disabled ' : '') + 'style="background:' + (cantStore ? '#1e293b' : '#0369a1') + ';color:' + (cantStore ? '#64748b' : '#fff') + ';border:1px solid ' + (cantStore ? '#334155' : '#38bdf8') + ';border-radius:5px;padding:2px 7px;cursor:' + (cantStore ? 'not-allowed' : 'pointer') + ';font-size:11px">存倉 →</button>'
                + '</div></div>';
        }).join('');

        var whRows = whList.slice(0, 140).map(function (it) {
            var cantTake = !loaded || !town;
            var cntTxt = (it.cnt || 1) > 1 ? (' ×' + it.cnt) : '';
            return '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 7px;border-bottom:1px solid #1e293b;font-size:12px">'
                + '<button data-wb-wd="' + esc(it.uid) + '" ' + (cantTake ? 'disabled ' : '') + 'style="background:' + (cantTake ? '#1e293b' : '#0f766e') + ';color:' + (cantTake ? '#64748b' : '#fff') + ';border:1px solid ' + (cantTake ? '#334155' : '#14b8a6') + ';border-radius:5px;padding:2px 7px;cursor:' + (cantTake ? 'not-allowed' : 'pointer') + ';font-size:11px;flex-shrink:0">← 領出</button>'
                + '<span style="min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#cbd5e1">' + esc(safeFullName(it)) + esc(cntTxt) + '</span>'
                + '</div>';
        }).join('');

        return [
            bagState.batchMsg ? '<div id="mod-wb-batch-msg" style="background:#0b1220;border:1px solid #334155;border-radius:7px;padding:5px 10px;font-size:12px;color:' + esc(bagState.batchMsgColor || '#86efac') + '">' + esc(bagState.batchMsg) + '</div>' : '',
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:10px;min-height:240px;flex:1">',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:10px;display:flex;flex-direction:column;overflow:hidden">',
            '    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:7px 10px;background:#111827;border-bottom:1px solid #1e293b;font-size:12px;font-weight:700">',
            '      <span style="color:#fde68a">🎒 背包 (' + invList.length + ' / ' + rawInv.length + ')</span>',
            '      <div style="display:flex;align-items:center;gap:8px">',
            '        <button id="mod-wb-batch-dep" ' + (!canBatchDep ? 'disabled ' : '') + 'title="將目前篩選結果中未鎖定且可存倉的裝備一次存入倉庫" style="background:' + (canBatchDep ? '#0369a1' : '#1e293b') + ';color:' + (canBatchDep ? '#fff' : '#64748b') + ';border:1px solid ' + (canBatchDep ? '#38bdf8' : '#334155') + ';border-radius:5px;padding:2px 8px;cursor:' + (canBatchDep ? 'pointer' : 'not-allowed') + ';font-size:11px;font-weight:700">📦 批次存倉' + (canBatchDep ? ' (' + depositable.length + ')' : '') + '</button>',
            '        <span style="color:#fbbf24">金幣 ' + pGoldVal.toLocaleString() + '</span>',
            '      </div>',
            '    </div>',
            '    <div style="overflow-y:auto;max-height:290px;flex:1">' + (invRows || '<div style="padding:18px;text-align:center;color:#64748b;font-size:12px">無符合篩選之背包裝備</div>') + '</div>',
            '  </div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:10px;display:flex;flex-direction:column;overflow:hidden">',
            '    <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;background:#111827;border-bottom:1px solid #1e293b;font-size:12px;font-weight:700">',
            '      <span style="color:#7dd3fc">🏦 共用倉庫 (' + whList.length + ' / ' + rawWh.length + ')</span>',
            '      <span style="color:#38bdf8">金幣 ' + whGoldVal.toLocaleString() + '</span>',
            '    </div>',
            '    <div style="overflow-y:auto;max-height:290px;flex:1">' + (whRows || '<div style="padding:18px;text-align:center;color:#64748b;font-size:12px">無符合篩選之倉庫物品</div>') + '</div>',
            '  </div>',
            '</div>'
        ].join('');
    }

    function renderBagTab() {
        var loaded = hasLoadedPlayer();
        var town = isInTown();

        var dryHtml = '';
        if (bagState.dryRun) {
            var dr = bagState.dryRun;
            var sum = dr.summary;
            var listStr = dr.dispose.slice(0, 8).map(function (d) {
                return esc(safeFullName(d.item)) + '×' + d.disposeQty;
            }).join('、') + (dr.dispose.length > 8 ? ('…共 ' + dr.dispose.length + ' 疊') : '');
            dryHtml = '<div style="background:#241b11;border:1px solid #c8a464;border-radius:6px;padding:8px 10px;display:grid;gap:6px;font-size:12px">'
                + '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">'
                + '  <span>🧹 試跑結果：待售 <strong style="color:#fde047">' + sum.totalDisposeItems.toLocaleString() + '</strong> 件（' + dr.dispose.length.toLocaleString() + ' 項，預估 +' + sum.estGold.toLocaleString() + ' 金）｜已保護 <strong style="color:#86efac">' + (sum.protectedCounts.equipped + sum.protectedCounts.lockedOrSpecial + sum.protectedCounts.value + sum.protectedCounts.keepCap).toLocaleString() + '</strong> 項</span>'
                + '  <div style="display:flex;gap:6px">'
                + '    <button id="mod-wb-cancel-sell" style="background:#2c241b;color:#e7dcc4;border:1px solid #755e3c;border-radius:4px;padding:4px 10px;cursor:pointer;font-size:12px">取消</button>'
                + '    <button id="mod-wb-confirm-sell" ' + (!loaded || sum.totalDisposeItems <= 0 ? 'disabled ' : '') + 'style="background:' + (!loaded || sum.totalDisposeItems <= 0 ? '#231d16' : '#8b1e1e') + ';color:#fff;border:1px solid #d9534f;border-radius:4px;padding:4px 12px;cursor:pointer;font-size:12px;font-weight:700">確認販賣</button>'
                + '  </div>'
                + '</div>'
                + (listStr ? '<div style="color:#e5d3ae;font-size:11px">' + listStr + '</div>' : '<div style="color:#86efac;font-size:11px">沒有符合條件的待清裝備。</div>')
                + '</div>';
        }

        return [
            !loaded ? '<div style="background:#451a03;border:1px solid #f59e0b;color:#fde68a;border-radius:8px;padding:6px 10px;font-size:12px">請先於經典模式載入角色，才可執行背包整理與強化操作。</div>' : '',
            (!town && loaded) ? '<div style="background:#1e293b;border:1px solid #475569;color:#fbbf24;border-radius:8px;padding:5px 10px;font-size:12px">回城後可存取倉庫（目前可先篩選與清倉試跑）。</div>' : '',
            renderFilterBar(),
            '<div id="mod-wb-bag-lists">' + renderBagListsHtml() + '</div>',
            '<div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:8px 10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px">',
            '  <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">',
            '    <span style="font-weight:700;color:#cbd5e1">🧹 安全清倉：</span>',
            '    <label>每種保留 <input id="mod-wb-keep" type="number" min="0" max="20" value="' + bagState.keepPerId + '" style="width:46px;background:#0f172a;color:#fff;border:1px solid #475569;border-radius:4px;padding:2px 5px"> 件</label>',
            '    <label>清理上限 +<input id="mod-wb-maxen" type="number" min="0" max="15" value="' + bagState.maxCleanEn + '" style="width:46px;background:#0f172a;color:#fff;border:1px solid #475569;border-radius:4px;padding:2px 5px"></label>',
            '    <label><input id="mod-wb-pbless" type="checkbox"' + (bagState.protectBless ? ' checked' : '') + '> 護祝福</label>',
            '    <label><input id="mod-wb-panc" type="checkbox"' + (bagState.protectAnc ? ' checked' : '') + '> 護遠古</label>',
            '    <label><input id="mod-wb-prelic" type="checkbox"' + (bagState.protectRelic ? ' checked' : '') + '> 護遺物</label>',
            '    <label><input id="mod-wb-pattr" type="checkbox"' + (bagState.protectAttr ? ' checked' : '') + '> 護詞綴</label>',
            '  </div>',
            '  <button id="mod-wb-dryrun" ' + (!loaded ? 'disabled ' : '') + 'style="background:#0284c7;color:#fff;border:1px solid #38bdf8;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">🔍 試跑預覽</button>',
            '</div>',
            dryHtml
        ].join('');
    }

    function getEnhanceableItems() {
        if (!hasLoadedPlayer()) return [];
        var dbItems = (typeof DB !== 'undefined' && DB.items) ? DB.items : {};
        var capFn = typeof enhanceCap === 'function' ? enhanceCap : function (d) { return (d && (d.maxEn || (d.type === 'acc' ? 5 : 15))) || 15; };
        var isRelFn = typeof isRelic === 'function' ? isRelic : function (d) { return !!(d && d.relic); };
        var list = [];
        if (player.eq) {
            Object.keys(player.eq).forEach(function (slot) {
                var it = player.eq[slot];
                if (!it || !it.id) return;
                var d = dbItems[it.id];
                if (!d || (d.type !== 'wpn' && d.type !== 'arm' && d.type !== 'acc')) return;
                if (d.slot === 'petwpn' || d.slot === 'petarm' || isRelFn(d) || d.noEnhance) return;
                if ((Number(it.en) || 0) >= capFn(d)) return;
                list.push({ item: it, def: d, isEq: true, cap: capFn(d), safe: Number(d.safe) || 0 });
            });
        }
        if (Array.isArray(player.inv)) {
            for (var i = 0; i < player.inv.length; i++) {
                var invIt = player.inv[i];
                if (!invIt || !invIt.id) continue;
                var invDef = dbItems[invIt.id];
                if (!invDef || (invDef.type !== 'wpn' && invDef.type !== 'arm' && invDef.type !== 'acc')) continue;
                if (invDef.slot === 'petwpn' || invDef.slot === 'petarm' || isRelFn(invDef) || invDef.noEnhance) continue;
                if ((Number(invIt.en) || 0) >= capFn(invDef)) continue;
                list.push({ item: invIt, def: invDef, isEq: false, cap: capFn(invDef), safe: Number(invDef.safe) || 0 });
            }
        }
        return list;
    }

    function renderEnhanceTab() {
        var loaded = hasLoadedPlayer();
        var allGear = getEnhanceableItems();
        var gear = allGear.filter(function (g) {
            if (enhState.filter === 'eq') return !!g.isEq;
            if (enhState.filter === 'wpn' || enhState.filter === 'arm' || enhState.filter === 'acc') {
                return g.def && g.def.type === enhState.filter;
            }
            return true;
        });
        var selected = null;
        for (var i = 0; i < gear.length; i++) {
            if (gear[i].item.uid === enhState.selectedUid && gear[i].isEq === enhState.selectedIsEq) {
                selected = gear[i];
                break;
            }
        }
        if (!selected && gear.length) {
            selected = gear[0];
            enhState.selectedUid = selected.item.uid;
            enhState.selectedIsEq = selected.isEq;
        }

        var filterBarHtml = '<div style="display:flex;gap:4px;flex-wrap:wrap;padding:0 2px 4px">'
            + [
                { id: 'all', label: '全部' },
                { id: 'eq', label: '身上' },
                { id: 'wpn', label: '武器' },
                { id: 'arm', label: '防具' },
                { id: 'acc', label: '飾品' }
            ].map(function (f) {
                var act = enhState.filter === f.id;
                return '<button data-enh-flt="' + f.id + '" style="padding:3px 8px;border-radius:4px;cursor:pointer;font-size:11px;font-weight:700;border:1px solid ' + (act ? '#e6c273' : '#5e4b32') + ';background:' + (act ? '#5c421c' : '#1b150e') + ';color:#f7ebd0">' + f.label + '</button>';
            }).join('')
            + '</div>';

        var gearListHtml = gear.map(function (g) {
            var active = selected && selected.item.uid === g.item.uid && selected.isEq === g.isEq;
            return '<button data-enh-pick="' + esc(g.item.uid) + '" data-enh-eq="' + (g.isEq ? '1' : '0') + '" style="width:100%;text-align:left;padding:5px 8px;border-radius:4px;border:1px solid ' + (active ? '#e6c273' : '#4a3b27') + ';background:' + (active ? '#3c2c16' : '#17120c') + ';color:#efe2c4;cursor:pointer;font-size:12px;display:flex;justify-content:space-between;gap:6px">'
                + '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + (g.isEq ? '[裝] ' : '[包] ') + esc(safeFullName(g.item)) + ((g.item.cnt || 1) > 1 ? (' ×' + g.item.cnt) : '') + '</span>'
                + '<span style="color:#f5d57a;flex-shrink:0">+' + (Number(g.item.en) || 0) + '/' + g.cap + '</span>'
                + '</button>';
        }).join('');

        var detailHtml = '<div style="padding:20px;color:#64748b;text-align:center;font-size:12px">目前沒有可強化的裝備。</div>';
        if (selected && loaded) {
            var d = selected.def;
            var curEn = Number(selected.item.en) || 0;
            var normId = d.type === 'wpn' ? 'scroll_weapon' : (d.type === 'arm' ? 'scroll_armor' : 'scroll_acc');
            var blessId = d.type === 'wpn' ? 'scroll_weapon_b' : (d.type === 'arm' ? 'scroll_armor_b' : null);
            var normScroll = player.inv.find(function (x) { return x.id === normId && (x.cnt || 1) > 0; }) || null;
            var blessScroll = blessId ? (player.inv.find(function (x) { return x.id === blessId && (x.cnt || 1) > 0; }) || null) : null;
            if (enhState.scrollKind === 'bless' && !blessScroll) enhState.scrollKind = 'norm';
            var chosenScroll = enhState.scrollKind === 'bless' ? blessScroll : normScroll;

            var atRisk = curEn >= selected.safe;
            var blockedByLock = atRisk && enhState.safeLock;
            var canOne = !!chosenScroll && !blockedByLock;
            var canSafeAuto = !!normScroll && curEn < selected.safe;

            var simApi = root.MOD_SIMULATOR;
            var stepRate = (simApi && typeof simApi.enhanceStepRates === 'function')
                ? simApi.enhanceStepRates(d.type, selected.safe, curEn, d)
                : null;
            var rateHtml = '';
            if (stepRate && stepRate.ok) {
                rateHtml = '<div style="background:#0f172a;border:1px solid #334155;border-radius:7px;padding:7px 10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;font-size:12px">'
                    + '  <div>'
                    + '    <span style="color:#94a3b8">下一步 (+' + curEn + ' → +' + (curEn + 1) + ')：</span>'
                    + '    <strong style="color:#86efac">成功 ' + (stepRate.pOk * 100).toFixed(1) + '%</strong>'
                    + '    <span style="color:#cbd5e1"> ／ 無事 ' + (stepRate.pNone * 100).toFixed(1) + '% ／ </span>'
                    + '    <strong style="color:' + (stepRate.pBreak > 0 ? '#fca5a5' : '#94a3b8') + '">爆裝 ' + (stepRate.pBreak * 100).toFixed(1) + '%</strong>'
                    + (stepRate.isSafe ? ' <span style="background:#14532d;color:#86efac;border-radius:4px;padding:1px 5px;font-size:10px">🛡️ 安定必過</span>' : '')
                    + '  </div>'
                    + '  <button id="mod-enh-to-calc" style="background:#1e3a8a;color:#bfdbfe;border:1px solid #3b82f6;border-radius:6px;padding:4px 9px;cursor:pointer;font-size:11px;font-weight:700">⚖️ 帶入期望成本試算</button>'
                    + '</div>';
            }

            detailHtml = '<div style="display:grid;gap:10px">'
                + '<div style="background:#111827;border:1px solid #334155;border-radius:8px;padding:10px">'
                + '  <div style="font-size:15px;font-weight:700;color:#fde68a">' + esc(safeFullName(selected.item)) + '</div>'
                + '  <div style="font-size:12px;color:#94a3b8;margin-top:4px">目前強化：<strong>+' + curEn + '</strong> ｜ 安定值：<strong>+' + selected.safe + '</strong> ｜ 上限：<strong>+' + selected.cap + '</strong></div>'
                + '</div>'
                + rateHtml
                + '<div style="display:flex;gap:8px;flex-wrap:wrap">'
                + '  <button data-enh-sk="norm" style="flex:1;padding:7px 10px;border-radius:7px;cursor:pointer;font-size:12px;border:1px solid ' + (enhState.scrollKind === 'norm' ? '#38bdf8' : '#334155') + ';background:' + (enhState.scrollKind === 'norm' ? '#0c4a6e' : '#0f172a') + ';color:#fff">一般卷軸 (' + (normScroll ? (normScroll.cnt || 1) : 0) + ')</button>'
                + (blessId ? '<button data-enh-sk="bless" ' + (!blessScroll ? 'disabled ' : '') + 'style="flex:1;padding:7px 10px;border-radius:7px;cursor:pointer;font-size:12px;border:1px solid ' + (enhState.scrollKind === 'bless' ? '#facc15' : '#334155') + ';background:' + (enhState.scrollKind === 'bless' ? '#713f12' : '#0f172a') + ';color:#fde68a">祝福卷軸 (' + (blessScroll ? (blessScroll.cnt || 1) : 0) + ')</button>' : '')
                + '</div>'
                + '<label style="display:flex;align-items:center;gap:6px;font-size:12px;color:' + (atRisk ? '#fca5a5' : '#86efac') + ';cursor:pointer">'
                + '  <input id="mod-enh-safelock" type="checkbox"' + (enhState.safeLock ? ' checked' : '') + '> 🛡️ 安定值防爆鎖（+' + selected.safe + ' 以上鎖定「衝一次」按鈕）'
                + '</label>'
                + '<div style="display:flex;gap:8px">'
                + '  <button id="mod-enh-once" ' + (!canOne ? 'disabled ' : '') + 'style="flex:1;padding:9px 12px;border-radius:8px;cursor:' + (canOne ? 'pointer' : 'not-allowed') + ';font-size:13px;font-weight:700;background:' + (canOne ? (atRisk ? '#b91c1c' : '#0284c7') : '#1e293b') + ';color:#fff;border:1px solid ' + (canOne ? '#38bdf8' : '#334155') + '">' + (blockedByLock ? '🔒 已達安定值（解鎖續衝）' : '⚡ 強化 1 次') + '</button>'
                + '  <button id="mod-enh-autosafe" ' + (!canSafeAuto ? 'disabled ' : '') + 'style="flex:1;padding:9px 12px;border-radius:8px;cursor:' + (canSafeAuto ? 'pointer' : 'not-allowed') + ';font-size:13px;font-weight:700;background:' + (canSafeAuto ? '#15803d' : '#1e293b') + ';color:#fff;border:1px solid ' + (canSafeAuto ? '#4ade80' : '#334155') + '">🛡️ 連衝到安定值 (+' + selected.safe + ')</button>'
                + '</div>'
                + '<div style="background:#070b14;border:1px solid #1e293b;border-radius:8px;padding:8px">'
                + '  <div style="font-size:11px;color:#94a3b8;margin-bottom:4px">強化流水紀錄（總計 ' + enhState.stats.total + ' 次｜成功 ' + enhState.stats.ok + '｜無事 ' + enhState.stats.none + '｜爆裝 ' + enhState.stats.destroyed + '）</div>'
                + '  <div style="max-height:130px;overflow-y:auto;display:grid;gap:2px;font-size:11px">'
                + (enhState.logs.length ? enhState.logs.slice(0, 20).map(function (lg) { return '<div style="color:' + lg.color + '">' + esc(lg.text) + '</div>'; }).join('') : '<div style="color:#64748b">尚無強化紀錄</div>')
                + '  </div>'
                + '</div>'
                + '</div>';
        }

        return [
            !loaded ? '<div style="background:#451a03;border:1px solid #f59e0b;color:#fde68a;border-radius:8px;padding:6px 10px;font-size:12px">請先於經典模式載入角色，才可進行強化。</div>' : '',
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;flex:1">',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:10px;padding:8px;display:grid;gap:5px;align-content:start;max-height:420px;overflow-y:auto">',
            '    <div style="font-size:12px;font-weight:700;color:#cbd5e1;padding:2px 4px">選擇裝備（不關窗連衝）</div>',
            filterBarHtml,
            gearListHtml || '<div style="color:#64748b;font-size:12px;padding:12px">無符合篩選之可強化裝備</div>',
            '  </div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:10px;padding:12px">' + detailHtml + '</div>',
            '</div>'
        ].join('');
    }

    function fmtSec(sec) {
        var s = Math.max(0, Math.round(sec || 0));
        var h = Math.floor(s / 3600);
        var m = Math.floor((s % 3600) / 60);
        var r = s % 60;
        if (h > 0) return h + 'h' + m + 'm';
        if (m > 0) return m + 'm' + r + 's';
        return r + 's';
    }

    function renderAnalyticsTab() {
        var api = root.MOD_ANALYTICS;
        if (!api) return '<div style="padding:20px;color:#fca5a5">效率統計功能尚未就緒，請稍後再試</div>';
        if (root.AFK_TOGGLES && !root.AFK_TOGGLES.enabled('mod_analytics')) {
            return '<div style="padding:20px;color:#fbbf24">掛機效率分析中心已於外掛開關中停用，請開啟後再使用。</div>';
        }
        var sum = api.summarize({ windowKey: anaState.windowKey, sourceMode: anaState.sourceMode });
        var tot = sum.totals;

        var winButtons = ['1h', '24h', '7d', 'all'].map(function (w) {
            var act = anaState.windowKey === w;
            var lbl = w === 'all' ? '全部' : w;
            return '<button data-ana-win="' + w + '" style="padding:4px 10px;border-radius:6px;cursor:pointer;font-size:12px;border:1px solid ' + (act ? '#38bdf8' : '#334155') + ';background:' + (act ? '#0284c7' : '#0f172a') + ';color:#fff">' + lbl + '</button>';
        }).join('');

        var modeButtons = [
            { id: 'all', label: '全模式' },
            { id: 'idle', label: '線上放置' },
            { id: 'offline', label: '離線模擬' },
            { id: 'rpg', label: '2D RPG' }
        ].map(function (m) {
            var act = anaState.sourceMode === m.id;
            return '<button data-ana-mode="' + m.id + '" style="padding:4px 10px;border-radius:6px;cursor:pointer;font-size:12px;border:1px solid ' + (act ? '#facc15' : '#334155') + ';background:' + (act ? '#713f12' : '#0f172a') + ';color:#fff">' + m.label + '</button>';
        }).join('');

        var rowsHtml = sum.rows.map(function (r) {
            var modeTag = r.sourceMode === 'rpg' ? '2D RPG' : (r.sourceMode === 'offline' ? '離線' : '放置');
            var dropStr = r.drops.slice(0, 4).map(function (d) { return esc(d.name) + '×' + d.cnt; }).join('、') || '—';
            return '<tr style="border-bottom:1px solid #1e293b">'
                + '<td style="padding:6px 8px">' + esc(r.roleName) + '</td>'
                + '<td style="padding:6px 8px">' + esc(r.mapName) + '</td>'
                + '<td style="padding:6px 8px">' + modeTag + '</td>'
                + '<td style="padding:6px 8px;text-align:right">' + fmtSec(r.totalSec) + ' / ' + fmtSec(r.combatSec) + '</td>'
                + '<td style="padding:6px 8px;text-align:right;color:#7dd3fc">' + r.expPerHrTotal.toLocaleString() + '</td>'
                + '<td style="padding:6px 8px;text-align:right;color:' + (r.netGold >= 0 ? '#86efac' : '#fca5a5') + '">' + r.netGoldPerHr.toLocaleString() + '</td>'
                + '<td style="padding:6px 8px">' + (r.lowSample ? '⚠️樣本少 ' : '') + dropStr + '</td>'
                + '</tr>';
        }).join('');

        return [
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">',
            '  <div style="display:flex;gap:6px;flex-wrap:wrap">' + winButtons + '<span style="width:8px"></span>' + modeButtons + '</div>',
            '  <div style="display:flex;gap:6px;flex-wrap:wrap">',
            '    <button id="mod-ana-csv" style="background:#15803d;color:#fff;border:1px solid #4ade80;border-radius:6px;padding:5px 11px;cursor:pointer;font-size:12px;font-weight:700">📥 匯出試算表</button>',
            '    <button id="mod-ana-export-json" style="background:#0369a1;color:#fff;border:1px solid #38bdf8;border-radius:6px;padding:5px 11px;cursor:pointer;font-size:12px;font-weight:700">📤 匯出備份檔</button>',
            '    <button id="mod-ana-import-json" style="background:#1e40af;color:#fff;border:1px solid #60a5fa;border-radius:6px;padding:5px 11px;cursor:pointer;font-size:12px;font-weight:700">📥 匯入備份檔</button>',
            '    <button id="mod-ana-reset" style="background:#334155;color:#fca5a5;border:1px solid #475569;border-radius:6px;padding:5px 11px;cursor:pointer;font-size:12px">重置紀錄</button>',
            '  </div>',
            '</div>',
            '<div id="mod-ana-msg" style="font-size:12px;color:#86efac;display:none"></div>',
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px">',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 11px"><div style="font-size:11px;color:#94a3b8">經驗 / 小時（總 / 戰鬥）</div><div style="font-size:15px;font-weight:700;color:#7dd3fc;margin-top:3px">' + tot.expPerHrTotal.toLocaleString() + ' / ' + tot.expPerHrCombat.toLocaleString() + '</div></div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 11px"><div style="font-size:11px;color:#94a3b8">淨金幣 / 小時</div><div style="font-size:15px;font-weight:700;color:#86efac;margin-top:3px">' + tot.netGoldPerHr.toLocaleString() + '</div></div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 11px"><div style="font-size:11px;color:#94a3b8">擊殺 / 小時（總擊殺）</div><div style="font-size:15px;font-weight:700;color:#fde68a;margin-top:3px">' + tot.killsPerHr.toLocaleString() + ' (' + tot.kills + ')</div></div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 11px"><div style="font-size:11px;color:#94a3b8">死亡 / 狀態</div><div style="font-size:15px;font-weight:700;color:#fca5a5;margin-top:3px">' + tot.deaths + ' 次 ' + (tot.lowSample ? '⚠️樣本少' : '✅穩定') + '</div></div>',
            '</div>',
            '<div style="background:#0b1220;border:1px solid #334155;border-radius:8px;overflow:auto;flex:1;max-height:310px">',
            '  <table style="width:100%;border-collapse:collapse;font-size:12px;color:#e2e8f0">',
            '    <thead style="position:sticky;top:0;z-index:1;background:#111827"><tr style="background:#111827;color:#94a3b8;text-align:left"><th style="padding:7px 8px">角色</th><th style="padding:7px 8px">地圖</th><th style="padding:7px 8px">模式</th><th style="padding:7px 8px;text-align:right">總/戰時間</th><th style="padding:7px 8px;text-align:right">EXP/h</th><th style="padding:7px 8px;text-align:right">淨金/h</th><th style="padding:7px 8px">掉落與樣本</th></tr></thead>',
            '    <tbody>' + (rowsHtml || '<tr><td colspan="7" style="padding:22px;text-align:center;color:#64748b">尚無效率統計紀錄（掛機或進 2D RPG 戰鬥後自動累計）</td></tr>') + '</tbody>',
            '  </table>',
            '</div>'
        ].join('');
    }

    // ── v1.9.0 MOD-06：配裝 A/B 比較 ＋ 強化成本試算 ＋ 2D 試穿打王 ──

    function ensureSimInitialized(api) {
        var curSig = hasLoadedPlayer() ? (String(player.name || '') + '|' + String(player.cls || '') + '|' + String(player.lv || 1)) : '__guest__';
        if (simState.initialized && simState.roleSig === curSig) return;
        simState.initialized = true;
        simState.roleSig = curSig;
        simState.eqA = {};
        simState.eqB = {};
        var itemsDb = (typeof DB !== 'undefined' && DB.items) ? DB.items : {};
        var snap = api.snapshotActorBase(hasLoadedPlayer() ? player : null, itemsDb);
        if (snap.hasLivePlayer && Object.keys(snap.baseEq).length > 0) {
            simState.eqA = Object.assign({}, snap.baseEq);
            simState.eqB = {};
            Object.keys(snap.baseEq).forEach(function (k) {
                simState.eqB[k] = api.cloneItemRef(snap.baseEq[k]);
            });
            if (simState.eqB.wpn) {
                simState.eqB.wpn.en = Math.min(api.enhanceCap(itemsDb[simState.eqB.wpn.id]), (Number(simState.eqB.wpn.en) || 0) + 2);
            }
            return;
        }
        // 未載入角色時建立直觀示範對照組（僅讀取 DB.items 實際存在的鍵值）
        var defWpn = itemsDb.wpn_katana ? 'wpn_katana' : (itemsDb.wpn_longsword ? 'wpn_longsword' : null);
        var altWpn = itemsDb.wpn_dragonslayer ? 'wpn_dragonslayer' : (itemsDb.wpn_official_2h ? 'wpn_official_2h' : defWpn);
        var defArm = itemsDb.amr_frost ? 'amr_frost' : null;
        var defHelm = itemsDb.hlm_frost ? 'hlm_frost' : null;
        if (defWpn) {
            simState.eqA.wpn = { id: defWpn, en: 6 };
            simState.eqB.wpn = { id: altWpn || defWpn, en: 9, bless: 'bless' };
        }
        if (defArm) {
            simState.eqA.armor = { id: defArm, en: 4 };
            simState.eqB.armor = { id: defArm, en: 7 };
        }
        if (defHelm) {
            simState.eqA.helm = { id: defHelm, en: 4 };
            simState.eqB.helm = { id: defHelm, en: 6 };
        }
    }

    function resolveSimTargetMob() {
        var tk = simState.targetKey || 'hall:blackelder';
        var diff = simState.difficulty || 'practice';
        var mobsDb = (typeof DB !== 'undefined' && DB.mobs) ? DB.mobs : {};
        if (tk.indexOf('hall:') === 0) {
            var bid = tk.slice(5);
            var bh = root.MOD_BOSS_HALL;
            if (bh && typeof bh.resolveBossCombatProfile === 'function') {
                var sp = bh.BOSS_CATALOG && bh.BOSS_CATALOG[bid];
                var dbRow = (sp && mobsDb[sp.mobId]) ? mobsDb[sp.mobId] : null;
                var prof = bh.resolveBossCombatProfile(bid, diff, dbRow);
                return Object.assign({}, prof, { boss: true, hard: true, label: (sp ? sp.displayName : bid) + ' [' + diff + ']' });
            }
        }
        var mid = tk.indexOf('mob:') === 0 ? tk.slice(4) : simState.customMobId;
        var m = mobsDb[mid] || { n: '妖魔巡守', lv: 25, ac: -5, dr: 1, hp: 600, hit: 22, dmg: [2, 10], db: 4, atkSpd: 1.4 };
        return Object.assign({}, m, { label: m.n + ' (Lv.' + (m.lv || 1) + ')' });
    }

    function getSimSlotItemsForPicker(api, picker) {
        var itemsDb = (typeof DB !== 'undefined' && DB.items) ? DB.items : {};
        var slotDef = api.SLOT_DEFS.find(function (s) { return s.key === picker.slotKey; });
        if (!slotDef) return [];
        var matchesSlot = function (def) {
            if (!def) return false;
            if (slotDef.excludeArrow && def.isArrow) return false;
            if (slotDef.acceptTypes && slotDef.acceptTypes.indexOf(def.type) < 0) return false;
            if (slotDef.acceptSlots && slotDef.acceptSlots.indexOf(def.slot) < 0) return false;
            return true;
        };
        var list = [];
        var src = picker.source || 'dex';
        if (src === 'eq' && hasLoadedPlayer() && player.eq) {
            Object.keys(player.eq).forEach(function (k) {
                var it = player.eq[k];
                if (it && matchesSlot(itemsDb[it.id])) list.push({ ref: api.cloneItemRef(it), def: itemsDb[it.id], tag: '身上' });
            });
        } else if (src === 'inv' && hasLoadedPlayer() && Array.isArray(player.inv)) {
            player.inv.forEach(function (it) {
                if (it && matchesSlot(itemsDb[it.id])) list.push({ ref: api.cloneItemRef(it), def: itemsDb[it.id], tag: '背包' });
            });
        } else if (src === 'wh') {
            getWhItems().forEach(function (it) {
                if (it && matchesSlot(itemsDb[it.id])) list.push({ ref: api.cloneItemRef(it), def: itemsDb[it.id], tag: '倉庫' });
            });
        } else {
            Object.keys(itemsDb).forEach(function (id) {
                var def = itemsDb[id];
                if (matchesSlot(def)) list.push({ ref: { id: id, en: def.safe || 0 }, def: def, tag: '圖鑑' });
            });
        }
        var q = String(picker.query || '').trim().toLowerCase();
        if (q) {
            list = list.filter(function (row) {
                var nm = (row.def && row.def.n ? row.def.n : '').toLowerCase();
                return nm.indexOf(q) >= 0 || row.ref.id.toLowerCase().indexOf(q) >= 0;
            });
        }
        return list.slice(0, 60);
    }

    function renderSimPickerListHtml(api) {
        if (!simState.picker) return '';
        var rows = getSimSlotItemsForPicker(api, simState.picker);
        if (!rows.length) return '<div style="color:#64748b;font-size:12px;padding:12px;text-align:center">查無符合該槽位的裝備</div>';
        return rows.map(function (r) {
            var d = r.def;
            var meta = [];
            if (d.dmgS || d.dmgL) meta.push((d.dmgS || 0) + '/' + (d.dmgL || 0));
            if (d.ac) meta.push('AC-' + d.ac);
            if (d.dr) meta.push('DR+' + d.dr);
            if (d.mr) meta.push('MR+' + d.mr);
            if (d.safe != null) meta.push('安' + d.safe);
            var payload = esc(JSON.stringify(r.ref));
            return '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 8px;border:1px solid #1e293b;border-radius:6px;background:#0f172a">'
                + '<div style="min-width:0;overflow:hidden"><div style="font-size:12px;color:#f1f5f9;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (r.ref.en > 0 ? '+' + r.ref.en + ' ' : '') + esc(d.n) + '</div>'
                + '<div style="font-size:10px;color:#94a3b8">' + esc(r.tag) + (meta.length ? (' · ' + esc(meta.join(' '))) : '') + '</div></div>'
                + '<button data-sim-pick-apply="' + payload + '" style="background:#0284c7;color:#fff;border:none;border-radius:5px;padding:4px 9px;font-size:11px;cursor:pointer;white-space:nowrap">選用</button>'
                + '</div>';
        }).join('');
    }

    function getSimBossShortLabel() {
        var tk = simState.targetKey || 'hall:blackelder';
        if (tk === 'hall:baphomet') return '巴風特';
        if (tk === 'hall:dk') return '死亡騎士王';
        if (tk === 'hall:elder') return '長老';
        if (tk === 'hall:kurt') return '克特';
        if (tk === 'hall:giltas') return '吉爾塔斯';
        if (tk === 'hall:antaras') return '安塔瑞斯';
        if (tk === 'hall:fafurion') return '法利昂';
        if (tk === 'hall:lindvior') return '林德拜爾';
        if (tk === 'hall:valakas') return '巴拉卡斯';
        return '黑長者';
    }

    function renderSimSlotColumn(api, side, eqMap, itemsDb, evalRes) {
        var arrowTag = (evalRes && evalRes.contrib && evalRes.contrib.isRanged && evalRes.contrib.arrowName)
            ? (' <span style="font-size:10px;color:#7dd3fc">(' + esc(evalRes.contrib.arrowName) + ')</span>')
            : '';
        var rows = api.SLOT_DEFS.map(function (sd) {
            var it = eqMap[sd.key];
            var def = (it && itemsDb[it.id]) ? itemsDb[it.id] : null;
            var nameTxt = def ? (esc(def.n) + (sd.key === 'wpn' ? arrowTag : '')) : '<span style="color:#475569">（未裝備）</span>';
            var cap = def ? api.enhanceCap(def) : 15;
            var enVal = it ? (Number(it.en) || 0) : 0;
            var blessVal = it && it.bless ? it.bless : '';
            var ancVal = it && it.anc ? (it.anc === true ? 'ancient' : it.anc) : '';
            return '<div style="display:grid;grid-template-columns:56px 1fr auto;gap:5px;align-items:center;padding:4px 6px;border-bottom:1px solid #1e293b;font-size:11px">'
                + '<span style="color:#94a3b8">' + esc(sd.label) + '</span>'
                + '<div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#e2e8f0;font-weight:600">' + nameTxt + '</div>'
                + '<div style="display:flex;gap:3px;align-items:center">'
                + (it ? ('<input data-sim-en="' + side + ':' + sd.key + '" type="number" min="-1" max="' + cap + '" value="' + enVal + '" title="強化值" style="width:42px;background:#0f172a;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:2px 4px;font-size:11px;text-align:center">'
                    + '<select data-sim-var="' + side + ':' + sd.key + '" style="background:#0f172a;color:#cbd5e1;border:1px solid #334155;border-radius:4px;padding:2px 3px;font-size:10px">'
                    + '<option value="">常</option>'
                    + '<option value="bless"' + (blessVal === 'bless' ? ' selected' : '') + '>祝</option>'
                    + '<option value="anc"' + (ancVal ? ' selected' : '') + '>遠</option>'
                    + '</select>'
                    + '<button data-sim-clear="' + side + ':' + sd.key + '" title="卸下" style="background:#334155;color:#fca5a5;border:none;border-radius:4px;padding:2px 5px;font-size:10px;cursor:pointer">✕</button>') : '')
                + '<button data-sim-open-pick="' + side + ':' + sd.key + '" style="background:#1e3a8a;color:#bfdbfe;border:1px solid #3b82f6;border-radius:4px;padding:2px 6px;font-size:10px;cursor:pointer">換裝</button>'
                + '</div></div>';
        }).join('');
        var bossTitle = getSimBossShortLabel();
        return '<div style="background:#0b1220;border:1px solid ' + (side === 'B' ? '#2563eb' : '#334155') + ';border-radius:10px;padding:8px">'
            + '<div style="display:flex;justify-content:space-between;align-items:center;padding:2px 4px 6px;border-bottom:1px solid #1e293b">'
            + '<strong style="font-size:13px;color:' + (side === 'B' ? '#93c5fd' : '#fde68a') + '">' + (side === 'A' ? '🅰️ 配裝 A（基準組）' : '🅱️ 配裝 B（對照組）') + '</strong>'
            + '<button data-sim-trial="' + side + '" style="background:linear-gradient(135deg,#6d28d9,#4338ca);color:#fff;border:1px solid #a78bfa;border-radius:6px;padding:3px 9px;font-size:11px;font-weight:700;cursor:pointer">⚔️ ' + side + ' 組試打' + bossTitle + '</button>'
            + '</div>'
            + '<div style="max-height:285px;overflow-y:auto">' + rows + '</div></div>';
    }

    function fmtSigned(v, dec, invertBetter) {
        var n = Number(v) || 0;
        var absZero = Math.abs(n) < 0.05;
        var s = (n > 0 ? '+' : '') + n.toFixed(dec || 0);
        if (absZero) return '<span style="color:#94a3b8">0</span>';
        var better = invertBetter ? (n < 0) : (n > 0);
        return '<span style="color:' + (better ? '#4ade80' : '#f87171') + ';font-weight:700">' + s + '</span>';
    }

    function renderSimAbTab(api) {
        ensureSimInitialized(api);
        var itemsDb = (typeof DB !== 'undefined' && DB.items) ? DB.items : {};
        var mobsDb = (typeof DB !== 'undefined' && DB.mobs) ? DB.mobs : {};
        var snap = api.snapshotActorBase(hasLoadedPlayer() ? player : null, itemsDb);
        var targetMob = resolveSimTargetMob();
        var evalA = api.evaluateLoadout(snap, simState.eqA, targetMob, { itemsDb: itemsDb });
        var evalB = api.evaluateLoadout(snap, simState.eqB, targetMob, { itemsDb: itemsDb });
        var cmp = api.compareLoadouts(evalA, evalB);

        var bossBtns = [
            { k: 'hall:blackelder', label: '黑長者' },
            { k: 'hall:baphomet', label: '巴風特' },
            { k: 'hall:dk', label: '死騎王' },
            { k: 'hall:elder', label: '長老' },
            { k: 'hall:kurt', label: '克特' },
            { k: 'hall:giltas', label: '吉爾塔斯' },
            { k: 'hall:antaras', label: '地龍' },
            { k: 'hall:fafurion', label: '水龍' },
            { k: 'hall:lindvior', label: '風龍' },
            { k: 'hall:valakas', label: '火龍' }
        ].map(function (b) {
            var act = simState.targetKey === b.k;
            return '<button data-sim-tgt="' + b.k + '" style="padding:3px 7px;border-radius:4px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid ' + (act ? '#f0c869' : '#5b482f') + ';background:' + (act ? '#63461d' : '#1b150e') + ';color:#f7ebd0">' + b.label + '</button>';
        }).join('');

        var diffBtns = [
            { id: 'practice', label: '體驗版' },
            { id: 'authentic', label: '原版真身' },
            { id: 'heroic', label: '英雄強化' }
        ].map(function (d) {
            var act = simState.difficulty === d.id;
            return '<button data-sim-diff="' + d.id + '" style="padding:2px 7px;border-radius:4px;font-size:11px;cursor:pointer;border:1px solid ' + (act ? '#e6c273' : '#5b482f') + ';background:' + (act ? '#523a18' : '#17120c') + ';color:#f7ebd0">' + d.label + '</button>';
        }).join('');

        var mobOptions = Object.keys(mobsDb)
            .filter(function (mid) {
                var m = mobsDb[mid];
                return m && m.n && (Number(m.lv) || 0) > 0 && (Number(m.hp) || 0) > 0;
            })
            .sort(function (a, b) {
                return (Number(mobsDb[a].lv) || 0) - (Number(mobsDb[b].lv) || 0);
            })
            .map(function (mid) {
                var m = mobsDb[mid];
                var sel = simState.targetKey === ('mob:' + mid) ? ' selected' : '';
                return '<option value="mob:' + esc(mid) + '"' + sel + '>' + esc(m.n) + ' (Lv.' + (m.lv || 1) + ')</option>';
            }).join('');

        var pickerModalHtml = '';
        if (simState.picker) {
            var pSlotDef = api.SLOT_DEFS.find(function (s) { return s.key === simState.picker.slotKey; });
            var srcTabs = [
                { id: 'dex', label: '全圖鑑' },
                { id: 'eq', label: '目前身上' },
                { id: 'inv', label: '背包' },
                { id: 'wh', label: '倉庫' }
            ].map(function (st) {
                var act = simState.picker.source === st.id;
                return '<button data-sim-psrc="' + st.id + '" style="padding:3px 8px;border-radius:5px;font-size:11px;cursor:pointer;border:1px solid ' + (act ? '#38bdf8' : '#334155') + ';background:' + (act ? '#0284c7' : '#0f172a') + ';color:#fff">' + st.label + '</button>';
            }).join('');
            pickerModalHtml = '<div style="background:#0f172a;border:1px solid #3b82f6;border-radius:10px;padding:10px;display:grid;gap:8px">'
                + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">'
                + '<strong style="font-size:12px;color:#93c5fd">更換【配裝 ' + esc(simState.picker.side) + ' · ' + esc(pSlotDef ? pSlotDef.label : simState.picker.slotKey) + '】</strong>'
                + '<div style="display:flex;gap:4px;align-items:center">' + srcTabs + '<button id="mod-sim-pick-close" style="background:#334155;color:#cbd5e1;border:none;border-radius:5px;padding:3px 8px;font-size:11px;cursor:pointer">收合</button></div>'
                + '</div>'
                + '<input id="mod-sim-pick-q" type="search" value="' + esc(simState.picker.query || '') + '" placeholder="搜尋裝備名稱..." style="background:#020617;color:#f1f5f9;border:1px solid #475569;border-radius:6px;padding:5px 9px;font-size:12px">'
                + '<div id="mod-sim-picker-list" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px;max-height:175px;overflow-y:auto">'
                + renderSimPickerListHtml(api)
                + '</div></div>';
        }

        return [
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;background:#0b1220;border:1px solid #334155;border-radius:8px;padding:7px 10px">',
            '  <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">' + bossBtns + (simState.targetKey.indexOf('hall:') === 0 ? diffBtns : '') + '<select id="mod-sim-mob-sel" style="background:#0f172a;color:#cbd5e1;border:1px solid #475569;border-radius:6px;padding:3px 6px;font-size:11px"><option value="">其他怪物...</option>' + mobOptions + '</select></div>',
            '  <div style="display:flex;gap:5px;flex-wrap:wrap">',
            '    <button id="mod-sim-load-live" style="background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer">📥 A 載入目前裝</button>',
            '    <button id="mod-sim-copy-ab" style="background:#1e293b;color:#93c5fd;border:1px solid #3b82f6;border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer">📋 複製 A→B</button>',
            '    <button id="mod-sim-swap-ab" style="background:#1e293b;color:#fde68a;border:1px solid #ca8a04;border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer">🔄 A/B 互換</button>',
            '  </div>',
            '</div>',
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px">',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:8px 10px"><div style="font-size:10px;color:#94a3b8">預估 DPS（A vs B）</div><div style="font-size:13px;font-weight:700;margin-top:2px">' + evalA.offense.expectedDps.toFixed(1) + ' → ' + evalB.offense.expectedDps.toFixed(1) + ' (' + fmtSigned(cmp.dpsDiffPct, 1, false) + '%)</div></div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:8px 10px"><div style="font-size:10px;color:#94a3b8">命中率 / 擊殺秒數</div><div style="font-size:13px;font-weight:700;margin-top:2px">' + evalA.offense.hitRatePct.toFixed(1) + '% → ' + evalB.offense.hitRatePct.toFixed(1) + '% · ' + evalB.offense.ttkSec.toFixed(1) + 's</div></div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:8px 10px"><div style="font-size:10px;color:#94a3b8">防禦對照（AC / DR / MR）</div><div style="font-size:12px;font-weight:700;margin-top:2px">' + evalA.stats.ac + ' → ' + evalB.stats.ac + ' (' + fmtSigned(cmp.acDiff, 0, true) + ') · DR ' + evalA.stats.dr + '→' + evalB.stats.dr + ' · MR ' + evalA.stats.mr + '→' + evalB.stats.mr + '</div></div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:8px 10px"><div style="font-size:10px;color:#94a3b8">受擊承傷 / 硬扛秒數</div><div style="font-size:12px;font-weight:700;margin-top:2px">' + evalA.defense.expectedDtps.toFixed(1) + ' → ' + evalB.defense.expectedDtps.toFixed(1) + '/s (' + fmtSigned(cmp.dtpsDiff, 1, true) + ') · ' + evalB.defense.surviveSec.toFixed(1) + 's</div></div>',
            '</div>',
            pickerModalHtml,
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px">',
            renderSimSlotColumn(api, 'A', simState.eqA, itemsDb, evalA),
            renderSimSlotColumn(api, 'B', simState.eqB, itemsDb, evalB),
            '</div>'
        ].join('');
    }

    function renderSimCalcOutputHtml(api) {
        var c = simState.calc;
        var res = api.simulateEnhancePlan(c);
        if (!res.ok) {
            return '<div style="background:#450a0a;border:1px solid #dc2626;color:#fecaca;border-radius:8px;padding:12px;font-size:12px">' + esc(res.reason) + '</div>';
        }
        var stepsHtml = res.steps.map(function (st) {
            return '<tr style="border-bottom:1px solid #1e293b">'
                + '<td style="padding:4px 8px">+' + st.en + ' → +' + st.nextEn + '</td>'
                + '<td style="padding:4px 8px">' + (st.useBless ? '<span style="color:#fde047">祝福卷</span>' : '一般卷') + '</td>'
                + '<td style="padding:4px 8px;text-align:right;color:#86efac">' + (st.pOk * 100).toFixed(1) + '%</td>'
                + '<td style="padding:4px 8px;text-align:right;color:#94a3b8">' + (st.pNone * 100).toFixed(1) + '%</td>'
                + '<td style="padding:4px 8px;text-align:right;color:#f87171">' + (st.pBreak * 100).toFixed(1) + '%</td>'
                + '<td style="padding:4px 8px;text-align:right;color:#7dd3fc">' + (st.cumSurvivalToNext * 100).toFixed(2) + '%</td>'
                + '</tr>';
        }).join('');

        var warnHtml = res.stopLoss.warnings.map(function (w) {
            return '<div style="background:#451a03;border:1px solid #f59e0b;color:#fde68a;border-radius:6px;padding:5px 9px;font-size:11px">⚠️ ' + esc(w) + '</div>';
        }).join('');

        return [
            res.note ? ('<div style="background:#1e3a8a;border:1px solid #60a5fa;color:#dbeafe;border-radius:6px;padding:5px 9px;font-size:11px">ℹ️ ' + esc(res.note) + '</div>') : '',
            warnHtml,
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px">',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 11px"><div style="font-size:11px;color:#94a3b8">單件達標存活率</div><div style="font-size:16px;font-weight:700;color:#7dd3fc;margin-top:2px">' + (res.survivalProb * 100).toFixed(2) + '%</div></div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 11px"><div style="font-size:11px;color:#94a3b8">期望消耗白裝 / 爆裝</div><div style="font-size:16px;font-weight:700;color:#fde68a;margin-top:2px">' + res.expectedPieces.toFixed(2) + ' 件 / ' + res.expectedBreaks.toFixed(2) + ' 爆</div></div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 11px"><div style="font-size:11px;color:#94a3b8">期望耗卷（白 / 祝）</div><div style="font-size:16px;font-weight:700;color:#86efac;margin-top:2px">' + res.expectedNormScrolls.toFixed(1) + ' / ' + res.expectedBlessScrolls.toFixed(1) + ' 張</div></div>',
            '  <div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 11px"><div style="font-size:11px;color:#94a3b8">期望總成本（金幣）</div><div style="font-size:16px;font-weight:700;color:#f8fafc;margin-top:2px">' + Math.round(res.expectedTotalGold).toLocaleString() + '</div></div>',
            '</div>',
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:#0b1220;border:1px solid #334155;border-radius:8px;padding:7px 10px;font-size:11px;color:#cbd5e1">',
            '  <span>信心評估：50% 需 <strong>' + res.percentiles.p50.pieces + '</strong> 件 · 80% 需 <strong>' + res.percentiles.p80.pieces + '</strong> 件 · 95% 需 <strong>' + res.percentiles.p95.pieces + '</strong> 件（' + Math.round(res.percentiles.p95.gold).toLocaleString() + ' 金幣）</span>',
            '  <span>可衝件數：<strong>' + res.stopLoss.availablePieces + '</strong> 件（至少成 1 件機率 <strong>' + (res.stopLoss.ownedSuccessProb * 100).toFixed(1) + '%</strong>）</span>',
            '</div>',
            '<div style="background:#0b1220;border:1px solid #334155;border-radius:8px;overflow:auto;max-height:220px">',
            '  <table style="width:100%;border-collapse:collapse;font-size:11px;color:#e2e8f0">',
            '    <thead style="position:sticky;top:0;z-index:1;background:#111827"><tr style="color:#94a3b8;text-align:left"><th style="padding:6px 8px">階級</th><th style="padding:6px 8px">卷軸</th><th style="padding:6px 8px;text-align:right">單步成功</th><th style="padding:6px 8px;text-align:right">無事</th><th style="padding:6px 8px;text-align:right">爆裝</th><th style="padding:6px 8px;text-align:right">累積存活率</th></tr></thead>',
            '    <tbody>' + stepsHtml + '</tbody>',
            '  </table>',
            '</div>'
        ].join('');
    }

    function renderSimCalcTab(api) {
        var c = simState.calc;
        var presets = [
            { k: 'custom_wpn', label: '武器 (安6/限15)' },
            { k: 'custom_arm', label: '防具 (安4/限15)' },
            { k: 'custom_acc', label: '飾品 (安0/限5)' }
        ].map(function (p) {
            var act = c.sourceKey === p.k;
            return '<button data-calc-preset="' + p.k + '" style="padding:4px 9px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid ' + (act ? '#38bdf8' : '#334155') + ';background:' + (act ? '#0369a1' : '#0f172a') + ';color:#fff">' + p.label + '</button>';
        }).join('');

        var bagOpt = [];
        if (hasLoadedPlayer() && Array.isArray(player.inv)) {
            player.inv.forEach(function (it) {
                var def = (typeof DB !== 'undefined' && DB.items) ? DB.items[it.id] : null;
                if (api.isEnhanceableDef(def)) {
                    bagOpt.push('<option value="inv:' + esc(it.uid) + '"' + (c.sourceKey === ('inv:' + it.uid) ? ' selected' : '') + '>' + esc(safeFullName(it)) + ' (安' + (def.safe || 0) + ')</option>');
                }
            });
        }

        return [
            '<div style="background:#0b1220;border:1px solid #334155;border-radius:8px;padding:9px 11px;display:grid;gap:8px">',
            '  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">' + presets + (bagOpt.length ? ('<select id="mod-calc-bag-sel" style="background:#0f172a;color:#cbd5e1;border:1px solid #475569;border-radius:6px;padding:4px 7px;font-size:11px"><option value="">從背包帶入裝備...</option>' + bagOpt.join('') + '</select>') : '') + '</div>',
            '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;font-size:11px;color:#cbd5e1">',
            '    <label>類型 <select id="mod-calc-type" style="width:100%;margin-top:2px;background:#0f172a;color:#f1f5f9;border:1px solid #475569;border-radius:5px;padding:4px"><option value="wpn"' + (c.type === 'wpn' ? ' selected' : '') + '>武器</option><option value="arm"' + (c.type === 'arm' ? ' selected' : '') + '>防具</option><option value="acc"' + (c.type === 'acc' ? ' selected' : '') + '>飾品</option></select></label>',
            '    <label>安定值 <input id="mod-calc-safe" type="number" min="0" max="10" value="' + c.safe + '" style="width:100%;margin-top:2px;background:#0f172a;color:#f1f5f9;border:1px solid #475569;border-radius:5px;padding:4px"></label>',
            '    <label>起始強化 <input id="mod-calc-start" type="number" min="-1" max="14" value="' + c.startEn + '" style="width:100%;margin-top:2px;background:#0f172a;color:#f1f5f9;border:1px solid #475569;border-radius:5px;padding:4px"></label>',
            '    <label>目標強化 <input id="mod-calc-goal" type="number" min="1" max="15" value="' + c.goalEn + '" style="width:100%;margin-top:2px;background:#0f172a;color:#fde68a;border:1px solid #475569;border-radius:5px;padding:4px"></label>',
            '    <label>卷軸策略 <select id="mod-calc-strat" style="width:100%;margin-top:2px;background:#0f172a;color:#f1f5f9;border:1px solid #475569;border-radius:5px;padding:4px"><option value="norm"' + (c.strategy === 'norm' ? ' selected' : '') + '>全程一般卷</option><option value="smart_bless"' + (c.strategy === 'smart_bless' ? ' selected' : '') + '>安定前一階貼祝卷</option><option value="bless"' + (c.strategy === 'bless' ? ' selected' : '') + '>全程祝福卷</option></select></label>',
            '    <label>白裝單價 <input id="mod-calc-piece" type="number" min="0" step="1000" value="' + c.basePieceGold + '" style="width:100%;margin-top:2px;background:#0f172a;color:#f1f5f9;border:1px solid #475569;border-radius:5px;padding:4px"></label>',
            '    <label>一般卷價 <input id="mod-calc-normg" type="number" min="0" step="500" value="' + c.normScrollGold + '" style="width:100%;margin-top:2px;background:#0f172a;color:#f1f5f9;border:1px solid #475569;border-radius:5px;padding:4px"></label>',
            '    <label>祝福卷價 <input id="mod-calc-blessg" type="number" min="0" step="1000" value="' + c.blessScrollGold + '"' + (c.type === 'acc' ? ' disabled title="飾品無祝福卷"' : '') + ' style="width:100%;margin-top:2px;background:#0f172a;color:' + (c.type === 'acc' ? '#64748b' : '#fde047') + ';border:1px solid #475569;border-radius:5px;padding:4px"></label>',
            '    <label>持有件數 <input id="mod-calc-owned" type="number" min="0" value="' + c.ownedCount + '" style="width:100%;margin-top:2px;background:#0f172a;color:#f1f5f9;border:1px solid #475569;border-radius:5px;padding:4px"></label>',
            '  </div>',
            '  <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;font-size:11px;color:#cbd5e1">',
            '    <label style="display:flex;align-items:center;gap:4px"><input id="mod-calc-keeplast" type="checkbox"' + (c.keepLastOne ? ' checked' : '') + '> 保留最後一件（停損防護）</label>',
            '    <label style="display:flex;align-items:center;gap:5px">總預算上限 <input id="mod-calc-budget" type="number" min="0" step="50000" value="' + c.budgetGold + '" style="width:110px;background:#0f172a;color:#f1f5f9;border:1px solid #475569;border-radius:5px;padding:3px 6px"></label>',
            '  </div>',
            '</div>',
            '<div id="mod-sim-calc-out" style="display:flex;flex-direction:column;gap:8px">' + renderSimCalcOutputHtml(api) + '</div>'
        ].join('');
    }

    function formatPresetReason(reason) {
        var map = {
            disabled: '一鍵裝備方案功能已於外掛開關中停用',
            no_player: '請先載入正式角色再操作裝備方案',
            no_loaded_character: '請先載入正式角色再操作裝備方案',
            live_player_dead: '角色目前陣亡中，請復活後再切換裝備',
            no_equipped_gear: '目前身上沒有可儲存的裝備',
            not_active_writer: '目前為唯讀分頁，請切回主分頁再執行換裝',
            stale_tab_reload: '偵測到其他分頁有更新存檔，請重新整理後再換裝',
            sandbox_readonly: '獨立魔改沙盒啟用中，已鎖定正式裝備寫入',
            preset_empty: '此方案尚未儲存任何裝備，請先按「存目前穿戴」或「自動挑最佳」',
            preset_not_saved: '此方案尚未儲存任何裝備，請先按「存目前穿戴」或「自動挑最佳」',
            empty_preset: '此方案尚未儲存任何裝備',
            invalid_preset: '無效的裝備方案代碼',
            save_failed: '存檔寫入失敗，已自動回滾保持原穿戴不變',
            item_conservation_violation: '安全守恆檢查未通過，已整筆原子回滾（0 丟裝）',
            item_count_mismatch: '安全守恆檢查未通過，已整筆原子回滾（0 丟裝）',
            transaction_failed: '裝備交易異常，已自動回滾保持原穿戴不變'
        };
        return map[reason] || ('操作未完成：' + String(reason || '未知原因'));
    }

    function renderEquipPresetsPanelHtml() {
        var ep = root.MOD_EQUIP_PRESETS;
        if (!ep || (typeof ep.isEnabled === 'function' && !ep.isEnabled())) return '';
        var live = hasLoadedPlayer();
        var list = ep.listPresets(live ? player : null);
        var selId = simState.presetSelected || 'farm';
        var selObj = list.find(function (x) { return x.id === selId; }) || list[0];
        if (!selObj) return '';
        simState.presetSelected = selObj.id;

        var pd = (live && player.d) ? player.d : {};
        var resInfo = live
            ? ('AC ' + Math.floor(Number(pd.ac != null ? pd.ac : player.ac) || 0)
                + ' · MR ' + Math.floor(Number(pd.mr != null ? pd.mr : player.mr) || 0)
                + ' · 地 ' + Math.floor(Number(pd.resEarth != null ? pd.resEarth : player.resEarth) || 0)
                + ' / 水 ' + Math.floor(Number(pd.resWater != null ? pd.resWater : player.resWater) || 0)
                + ' / 風 ' + Math.floor(Number(pd.resWind != null ? pd.resWind : player.resWind) || 0)
                + ' / 火 ' + Math.floor(Number(pd.resFire != null ? pd.resFire : player.resFire) || 0))
            : '尚未載入角色（載入正式角色後可儲存與原子換裝）';

        var pillsHtml = list.map(function (it) {
            var isSel = it.id === selObj.id;
            var border = isSel ? '#d4a84b' : (it.savedCount > 0 ? '#5c4b2b' : '#334155');
            var bg = isSel ? 'linear-gradient(180deg,#523c18,#2c1e0a)' : '#14110d';
            var sub = it.savedCount > 0 ? (it.savedCount + '件') : '未存';
            return '<button type="button" data-ep-sel="' + esc(it.id) + '" style="padding:5px 10px;border-radius:4px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid ' + border + ';background:' + bg + ';color:' + (isSel ? '#fde68a' : '#d6cbb8') + '">'
                + esc(it.name) + ' <span style="font-size:10px;opacity:.85">(' + sub + ')</span></button>';
        }).join('');

        var previewHtml = '';
        if (simState.presetPreview && simState.presetPreview.presetId === selObj.id) {
            var pv = simState.presetPreview;
            var sum = pv.gearResistSum || {};
            var rows = (pv.changes || []).slice(0, 6).map(function (ch) {
                return '<div style="font-size:11px;color:#e2d8c5">· ' + esc(ch.slotLabel) + '：' + esc(ch.fromName) + ' → <strong style="color:#fde68a">' + esc(ch.toName) + '</strong></div>';
            }).join('');
            if (pv.changes && pv.changes.length > 6) {
                rows += '<div style="font-size:11px;color:#94a3b8">…其餘尚有 ' + (pv.changes.length - 6) + ' 個槽位變動</div>';
            }
            previewHtml = [
                '<div id="mod-ep-preview" style="margin-top:8px;padding:8px 10px;background:#120f0b;border:1px solid #7c5c22;border-radius:5px;display:flex;flex-direction:column;gap:5px">',
                '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;font-size:12px;color:#fde68a;font-weight:700">',
                '    <span>自動配裝預覽【' + esc(selObj.name) + '】：預計更換 ' + (pv.changeCount || 0) + ' 件（純裝備抗性 地' + (sum.resEarth || 0) + ' / 水' + (sum.resWater || 0) + ' / 風' + (sum.resWind || 0) + ' / 火' + (sum.resFire || 0) + ' · MR ' + (sum.mr || 0) + '）</span>',
                '    <span style="display:flex;gap:6px">',
                '      <button type="button" id="mod-ep-confirm-rec" style="padding:4px 10px;border-radius:4px;cursor:pointer;font-size:11px;font-weight:700;border:1px solid #4ade80;background:#14532d;color:#dcfce7">確認換裝並存入方案</button>',
                '      <button type="button" id="mod-ep-cancel-rec" style="padding:4px 8px;border-radius:4px;cursor:pointer;font-size:11px;border:1px solid #475569;background:#1e293b;color:#cbd5e1">取消</button>',
                '    </span>',
                '  </div>',
                rows || '<div style="font-size:11px;color:#86efac">目前穿戴已是目前背包與裝備中的最佳組合，無需更換。</div>',
                '</div>'
            ].join('');
        }

        var msgHtml = simState.presetMsg
            ? '<div id="mod-ep-msg" style="margin-top:6px;font-size:12px;font-weight:700;color:' + esc(simState.presetMsgColor || '#86efac') + '">' + esc(simState.presetMsg) + '</div>'
            : '<div id="mod-ep-msg" style="display:none;margin-top:6px;font-size:12px;font-weight:700"></div>';

        var sandboxOn = !!(root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function' && root.MOD_SANDBOX_RULES.isActive());
        var writerGateOk = true;
        try {
            var rtW = root.MOD_RUNTIME || root.MOD_WRITER_LOCK;
            if (rtW && typeof rtW.canWriteNow === 'function') writerGateOk = !!(rtW.canWriteNow() && rtW.canWriteNow().ok);
        } catch (eWg) {}
        var canWritePresets = !!(live && !player.dead && !sandboxOn && writerGateOk);
        var disAttr = canWritePresets ? '' : ' disabled';
        var applyDisAttr = (canWritePresets && selObj.savedCount > 0) ? '' : ' disabled';
        var gateHint = sandboxOn
            ? '魔改沙盒啟用中，已鎖定禁止覆寫裝備方案'
            : (!writerGateOk ? '目前為唯讀分頁，無法寫入裝備方案'
                : (live && player.dead ? '角色陣亡中，請先復活後再換裝'
                    : '採原版交易鎖與件數守恆驗證，受詛咒裝備自動跳過'));

        return [
            '<div id="mod-ep-panel" style="background:linear-gradient(180deg,#1c1610,#130f0b);border:1px solid #6b5328;border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:8px">',
            '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">',
            '    <span style="font-size:13px;font-weight:800;color:#f3d285">一鍵裝備方案（原子交易防丟裝）</span>',
            '    <span id="mod-ep-stats" style="font-size:11px;color:#cbd5e1">' + esc(resInfo) + '</span>',
            '  </div>',
            '  <div style="display:flex;gap:6px;flex-wrap:wrap">' + pillsHtml + '</div>',
            '  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">',
            '    <button type="button" id="mod-ep-save"' + disAttr + ' style="padding:5px 11px;border-radius:5px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #c29b45;background:#3a2b12;color:#fef3c7">存目前穿戴至「' + esc(selObj.name) + '」</button>',
            '    <button type="button" id="mod-ep-apply"' + applyDisAttr + ' style="padding:5px 11px;border-radius:5px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #4ade80;background:#14532d;color:#dcfce7">一鍵換穿「' + esc(selObj.name) + '」</button>',
            '    <button type="button" id="mod-ep-rec"' + disAttr + ' style="padding:5px 11px;border-radius:5px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #60a5fa;background:#1e3a5f;color:#dbeafe">自動挑最佳「' + esc(selObj.shortLabel || selObj.name) + '」</button>',
            '    <span style="font-size:11px;color:' + (canWritePresets ? '#9c907b' : '#fca5a5') + '">' + esc(gateHint) + '</span>',
            '  </div>',
            previewHtml,
            msgHtml,
            '</div>'
        ].join('');
    }

    function renderSimTab(simOpts) {
        var api = root.MOD_SIMULATOR;
        if (!api) return '<div style="padding:20px;color:#fca5a5">配裝模擬功能尚未就緒，請稍後再試</div>';
        if (simOpts && simOpts.subTab && (simOpts.subTab === 'ab' || simOpts.subTab === 'calc')) {
            simState.subTab = simOpts.subTab;
        }
        var presetBlock = simState.subTab === 'ab' ? renderEquipPresetsPanelHtml() : '';
        if (simOpts && simOpts.hideSimSubTabs) {
            return [
                '<div style="display:flex;justify-content:flex-end;align-items:center;gap:8px;flex-wrap:wrap">',
                '  <span style="font-size:11px;color:#94a3b8">🔒 唯讀沙盒試算，對正式角色存檔零影響</span>',
                '</div>',
                presetBlock,
                simState.subTab === 'calc' ? renderSimCalcTab(api) : renderSimAbTab(api)
            ].join('');
        }
        var subBtns = [
            { id: 'ab', label: '⚖️ A/B 配裝比較與 2D 試打' },
            { id: 'calc', label: '💎 強化成本試算' }
        ].map(function (st) {
            var act = simState.subTab === st.id;
            return '<button data-sim-sub="' + st.id + '" style="padding:5px 12px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid ' + (act ? '#60a5fa' : '#334155') + ';background:' + (act ? '#1e40af' : '#0f172a') + ';color:#fff">' + st.label + '</button>';
        }).join('');

        return [
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">',
            '  <div style="display:flex;gap:6px">' + subBtns + '</div>',
            '  <span style="font-size:11px;color:#94a3b8">🔒 唯讀沙盒試算，對正式角色存檔零影響</span>',
            '</div>',
            presetBlock,
            simState.subTab === 'calc' ? renderSimCalcTab(api) : renderSimAbTab(api)
        ].join('');
    }

    function renderSmartAfkTab() {
        var api = root.MOD_SMART_AFK;
        if (!api) return '<div style="padding:20px;color:#fca5a5">智慧掛機功能尚未就緒，請稍後再試</div>';
        if (root.AFK_TOGGLES && !root.AFK_TOGGLES.enabled('mod_smart_afk')) {
            return '<div style="padding:20px;color:#fbbf24">智慧掛機 2.0 已於外掛開關中停用，請開啟後再使用。</div>';
        }
        var cfg = api.getConfig();
        var recs = api.getRecommendations(cfg.goal);
        var logs = api.getLog();
        var goalBtns = [
            { id: 'exp', label: '⚡ 衝等優先' },
            { id: 'gold', label: '💰 賺金幣優先' },
            { id: 'safe', label: '🛡️ 穩健防死' }
        ].map(function (g) {
            var act = cfg.goal === g.id;
            return '<button data-safk-goal="' + g.id + '" style="padding:5px 11px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid ' + (act ? '#60a5fa' : '#334155') + ';background:' + (act ? '#1e40af' : '#0f172a') + ';color:#fff">' + g.label + '</button>';
        }).join('');

        var recRows = recs.length ? recs.map(function (r, idx) {
            var riskColor = r.riskLabel === '零死亡' ? '#4ade80' : (r.riskLabel === '低風險' ? '#facc15' : '#f87171');
            return [
                '<tr style="border-bottom:1px solid #1e293b">',
                '  <td style="padding:6px 8px;font-weight:700;color:#e2e8f0">' + (idx + 1) + '. ' + esc(r.mapName) + '</td>',
                '  <td style="padding:6px 8px;text-align:right;color:#94a3b8">' + r.samples + ' 筆（' + Math.round(r.totalSec / 60) + 'm）</td>',
                '  <td style="padding:6px 8px;text-align:right;color:#7dd3fc">' + r.expPerHr.toLocaleString() + '</td>',
                '  <td style="padding:6px 8px;text-align:right;color:#fde047">' + r.goldPerHr.toLocaleString() + '</td>',
                '  <td style="padding:6px 8px;text-align:center;color:' + riskColor + '">' + esc(r.riskLabel) + '（死 ' + r.deaths + '）</td>',
                '</tr>'
            ].join('');
        }).join('') : '<tr><td colspan="5" style="padding:14px;text-align:center;color:#94a3b8">尚無足夠放置樣本（需累計 ≥ 5 分鐘且擊殺 ≥ 10 隻）</td></tr>';

        var logRows = logs.length ? logs.map(function (l) {
            var tStr = new Date(l.ts).toLocaleTimeString('zh-TW', { hour12: false });
            var actLbl = (api.ACTION_LABELS && api.ACTION_LABELS[l.action]) || l.action;
            var rsnLbl = (api.REASON_LABELS && api.REASON_LABELS[l.reason]) || l.reason;
            var badge = l.executed ? '<span style="color:#4ade80">[已執行]</span>' : '<span style="color:#fbbf24">[建議]</span>';
            return '<div style="padding:5px 8px;border-bottom:1px solid #1e293b;font-size:11px;display:flex;justify-content:space-between;gap:8px">'
                + '<span>' + esc(tStr) + ' ' + badge + ' <strong>' + esc(actLbl) + '</strong>' + (l.targetMapName ? ' → ' + esc(l.targetMapName) : '') + '｜' + esc(rsnLbl) + '</span>'
                + '<span style="color:#94a3b8;flex-shrink:0">' + esc(l.note || '') + '</span>'
                + '</div>';
        }).join('') : '<div style="padding:12px;text-align:center;color:#94a3b8;font-size:12px">目前尚無決策紀錄</div>';

        var inpCss = 'width:82px;background:#0b1220;color:#f8fafc;border:1px solid #334155;border-radius:6px;padding:3px 6px;font-size:12px';

        return [
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">',
            '  <div style="display:flex;gap:6px;flex-wrap:wrap">' + goalBtns + '</div>',
            '  <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12px;font-weight:700;color:' + (cfg.autoExecute ? '#4ade80' : '#fca5a5') + '">',
            '    <input id="mod-safk-auto" type="checkbox"' + (cfg.autoExecute ? ' checked' : '') + ' /> 自動執行切圖',
            '  </label>',
            '</div>',
            '<div style="font-size:11px;color:#fbbf24;background:rgba(120,53,15,0.22);border:1px solid #92400e;border-radius:8px;padding:6px 10px">開啟後會依建議自動切換獵場或回城；手動操作後 60 秒內不介入。</div>',
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:8px;background:#0b1220;border:1px solid #1e293b;border-radius:8px;padding:10px;font-size:12px">',
            '  <label style="display:flex;justify-content:space-between;align-items:center"><span>最少停留(秒)</span><input id="mod-safk-minstay" type="number" min="30" value="' + cfg.minStaySec + '" style="' + inpCss + '" /></label>',
            '  <label style="display:flex;justify-content:space-between;align-items:center"><span>切圖冷卻(秒)</span><input id="mod-safk-cd" type="number" min="30" value="' + cfg.switchCooldownSec + '" style="' + inpCss + '" /></label>',
            '  <label style="display:flex;justify-content:space-between;align-items:center"><span>每日上限(次)</span><input id="mod-safk-cap" type="number" min="1" value="' + cfg.maxSwitchesPerDay + '" style="' + inpCss + '" /></label>',
            '  <label style="display:flex;justify-content:space-between;align-items:center"><span>保底金幣</span><input id="mod-safk-gold" type="number" min="0" value="' + cfg.minGoldReserve + '" style="' + inpCss + '" /></label>',
            '  <label style="display:flex;justify-content:space-between;align-items:center"><span>最少藥水</span><input id="mod-safk-pot" type="number" min="0" value="' + cfg.minPotions + '" style="' + inpCss + '" /></label>',
            '  <label style="display:flex;justify-content:space-between;align-items:center"><span>連死降圖(次)</span><input id="mod-safk-death" type="number" min="1" value="' + cfg.deathThreshold + '" style="' + inpCss + '" /></label>',
            '</div>',
            '<div style="border:1px solid #1e293b;border-radius:8px;overflow:auto;max-height:240px;background:#0b1220">',
            '  <table style="width:100%;border-collapse:collapse;font-size:12px">',
            '    <thead style="position:sticky;top:0;background:#1e293b;color:#cbd5e1">',
            '      <tr><th style="padding:6px 8px;text-align:left">地圖</th><th style="padding:6px 8px;text-align:right">樣本數</th><th style="padding:6px 8px;text-align:right">EXP/h</th><th style="padding:6px 8px;text-align:right">淨金幣/h</th><th style="padding:6px 8px;text-align:center">死亡風險</th></tr>',
            '    </thead>',
            '    <tbody>' + recRows + '</tbody>',
            '  </table>',
            '</div>',
            '<div style="border:1px solid #1e293b;border-radius:8px;overflow:auto;max-height:170px;background:#0b1220">',
            '  <div style="padding:6px 10px;background:#1e293b;font-size:12px;font-weight:700;color:#cbd5e1;position:sticky;top:0">最近 30 筆決策日誌</div>',
            logRows,
            '</div>'
        ].join('');
    }

    function renderSquadTab() {
        var api = root.MOD_SQUAD_CMD;
        if (!api) return '<div style="padding:20px;color:#fca5a5">隊伍指揮功能尚未就緒，請稍後再試</div>';
        if (root.AFK_TOGGLES && !root.AFK_TOGGLES.enabled('mod_squad_cmd')) {
            return '<div style="padding:20px;color:#fbbf24">王族傭兵戰術指揮中心已於外掛開關中停用，請開啟後再使用。</div>';
        }
        var summary = (typeof api.getCurrentStatusSummary === 'function') ? api.getCurrentStatusSummary('idle') : null;
        var curId = (summary && summary.prefs && summary.prefs.templateId) || api.getActiveTemplateId();
        var curTpl = (summary && summary.effectiveConfig) || api.SQUAD_TEMPLATES[curId] || api.SQUAD_TEMPLATES.balanced;
        var tplCards = api.TEMPLATE_ORDER.map(function (id) {
            var tpl = api.SQUAD_TEMPLATES[id];
            var act = id === curId;
            var tacticLabel = TACTIC_MODE_LABELS[tpl.tacticMode] || tpl.tacticMode;
            return '<button data-sq-tpl="' + id + '" style="text-align:left;padding:8px 10px;border-radius:8px;cursor:pointer;border:1px solid ' + (act ? '#60a5fa' : '#334155') + ';background:' + (act ? '#1e3a8a' : '#0b1220') + ';color:#f8fafc">'
                + '<div style="font-size:12px;font-weight:700">' + (act ? '✓ ' : '') + esc(tpl.label) + ' <span style="font-size:10px;color:#fde68a">[' + esc(tacticLabel) + '｜補血≤' + tpl.healThresholdPct + '%]</span></div>'
                + '<div style="font-size:11px;color:#cbd5e1;margin-top:2px">' + esc(tpl.desc) + '</div>'
                + '</button>';
        }).join('');

        var rows = api.getLedgerRows();
        var ledgerRows = rows.length ? rows.map(function (r) {
            return '<tr style="border-bottom:1px solid #1e293b">'
                + '<td style="padding:5px 7px;font-weight:700;color:#e2e8f0">' + esc(r.name) + '</td>'
                + '<td style="padding:5px 7px;text-align:right">' + r.battles + '</td>'
                + '<td style="padding:5px 7px;text-align:right;color:#f87171">' + r.totalDamage.toLocaleString() + '</td>'
                + '<td style="padding:5px 7px;text-align:right;color:#fbbf24">' + r.bestDps + '</td>'
                + '<td style="padding:5px 7px;text-align:right;color:#7dd3fc">' + r.avgDps + '</td>'
                + '<td style="padding:5px 7px;text-align:right;color:#cbd5e1">' + r.totalTaken.toLocaleString() + '</td>'
                + '<td style="padding:5px 7px;text-align:right;color:#4ade80">' + r.totalHealing.toLocaleString() + '</td>'
                + '<td style="padding:5px 7px;text-align:right;color:#fca5a5">' + r.downs + '</td>'
                + '<td style="padding:5px 7px;text-align:right;color:#fde047">' + r.mvpCount + '</td>'
                + '</tr>';
        }).join('') : '<tr><td colspan="9" style="padding:12px;text-align:center;color:#94a3b8">尚無討伐戰績，進入 2D 討伐殿堂完成戰鬥後將自動記帳</td></tr>';

        var live = api.getLiveContext();
        var allyOpts = live.allies.length ? live.allies.map(function (a, idx) {
            var nm = a._allyName || a.name || ('傭兵#' + (idx + 1));
            var clsLabel = CLASS_LABELS[a.cls] || a.cls || '未知職業';
            return '<option value="' + idx + '"' + (squadState.allyIdx === idx ? ' selected' : '') + '>' + esc(nm) + ' (' + esc(clsLabel) + ')</option>';
        }).join('') : '<option value="">目前無出戰傭兵</option>';

        var gearOpts = live.gearInv.length ? live.gearInv.map(function (it) {
            if (!squadState.itemUid && it.uid) squadState.itemUid = String(it.uid);
            var sel = String(it.uid || '') === squadState.itemUid ? ' selected' : '';
            return '<option value="' + esc(it.uid || '') + '"' + sel + '>' + esc(safeFullName(it)) + '</option>';
        }).join('') : '<option value="">背包無可檢核裝備</option>';

        var checkHtml = '';
        if (squadState.checkResult) {
            var cr = squadState.checkResult;
            var msg = (api.TRANSFER_REASON_LABELS && api.TRANSFER_REASON_LABELS[cr.reason]) || cr.reason;
            checkHtml = '<div style="margin-top:6px;padding:6px 10px;border-radius:6px;font-size:12px;background:' + (cr.ok ? 'rgba(20,83,45,0.4)' : 'rgba(127,29,29,0.4)') + ';border:1px solid ' + (cr.ok ? '#22c55e' : '#ef4444') + ';color:' + (cr.ok ? '#86efac' : '#fca5a5') + '">'
                + (cr.ok ? '✅ ' : '⛔ ') + esc(msg)
                + (cr.before ? '（總件數守恆：' + cr.before.count + ' → ' + cr.after.count + '）' : '')
                + '</div>';
        }

        var curTacticLabel = TACTIC_MODE_LABELS[curTpl.tacticMode] || curTpl.tacticMode;
        var idleLinkNote = (summary && summary.prefs && summary.prefs.applyToIdle)
            ? '放置聯動：已開啟（治療線 ' + ((summary.prefs.healThresholdSource === 'template') ? ('模板 ' + curTpl.healThresholdPct + '%') : '沿用隊員') + '）'
            : '放置聯動：未開啟（僅套用於 2D 殿堂）';
        return [
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">',
            '  <span style="font-size:12px;color:#93c5fd">目前模板：<strong>' + esc(curTpl.label) + '</strong>（殿堂：' + esc(curTacticLabel) + '｜' + esc(idleLinkNote) + '）</span>',
            '  <button id="mod-sq-reset" style="background:#334155;color:#f87171;border:1px solid #475569;border-radius:6px;padding:4px 10px;cursor:pointer;font-size:11px">清空戰績帳本</button>',
            '</div>',
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:8px">' + tplCards + '</div>',
            '<div style="border:1px solid #1e293b;border-radius:8px;overflow:auto;max-height:220px;background:#0b1220">',
            '  <table style="width:100%;border-collapse:collapse;font-size:12px">',
            '    <thead style="position:sticky;top:0;background:#1e293b;color:#cbd5e1">',
            '      <tr><th style="padding:6px 7px;text-align:left">成員</th><th style="padding:6px 7px;text-align:right">場數</th><th style="padding:6px 7px;text-align:right">總輸出</th><th style="padding:6px 7px;text-align:right">最高DPS</th><th style="padding:6px 7px;text-align:right">平均DPS</th><th style="padding:6px 7px;text-align:right">承傷</th><th style="padding:6px 7px;text-align:right">治療</th><th style="padding:6px 7px;text-align:right">倒地</th><th style="padding:6px 7px;text-align:right">MVP</th></tr>',
            '    </thead>',
            '    <tbody>' + ledgerRows + '</tbody>',
            '  </table>',
            '</div>',
            '<div style="background:#0b1220;border:1px solid #1e293b;border-radius:8px;padding:10px">',
            '  <div style="font-size:12px;font-weight:700;color:#fde68a;margin-bottom:6px">🛡️ 安全換裝前置試算檢核（唯讀，不改動實際裝備）</div>',
            '  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">',
            '    <select id="mod-sq-ally" style="background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:6px;padding:4px 8px;font-size:12px">' + allyOpts + '</select>',
            '    <select id="mod-sq-item" style="background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:6px;padding:4px 8px;font-size:12px;max-width:260px">' + gearOpts + '</select>',
            '    <button id="mod-sq-check" ' + (!live.loaded || !live.allies.length || !live.gearInv.length ? 'disabled ' : '') + 'style="background:#0284c7;color:#fff;border:none;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">執行檢核</button>',
            '  </div>',
            checkHtml,
            '</div>'
        ].join('');
    }

    function renderSandboxTab() {
        var api = root.MOD_SANDBOX_RULES;
        if (!api) return '<div style="padding:20px;color:#fca5a5">沙盒模式尚未就緒，請稍後再試</div>';
        if (root.AFK_TOGGLES && !root.AFK_TOGGLES.enabled('mod_sandbox_rules')) {
            return '<div style="padding:20px;color:#fbbf24">自由魔改獨立沙盒已於外掛開關中停用，請開啟後再使用。</div>';
        }
        var active = api.isActive();
        var rules = api.getRules();
        var lims = api.RULE_LIMITS;
        var fields = [
            { key: 'expMult', label: '經驗值倍率', step: '0.1', unit: '×', note: '' },
            { key: 'goldMult', label: '金幣掉落倍率', step: '0.1', unit: '×', note: '' },
            { key: 'dropMult', label: '物品掉落率倍率', step: '0.1', unit: '×', note: '' },
            { key: 'enhanceBonusPct', label: '強化額外成功加成', step: '1', unit: '%', note: '總機率上限 100%' },
            { key: 'mobPowerMult', label: '怪物血量難度倍率', step: '0.1', unit: '×', note: '' }
        ];

        var slidersHtml = fields.map(function (f) {
            var mm = lims[f.key];
            var dis = f.disabled ? ' disabled' : '';
            var val = rules[f.key];
            return [
                '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 8px;border-bottom:1px solid #1e293b;font-size:12px;' + (f.disabled ? 'opacity:0.55;' : '') + '">',
                '  <span style="min-width:130px;flex:0 0 auto">' + esc(f.label) + '</span>',
                '  <input data-sb-range="' + f.key + '" type="range" min="' + mm[0] + '" max="' + mm[1] + '" step="' + f.step + '" value="' + val + '"' + dis + ' style="flex:1 1 140px;min-width:120px" />',
                '  <input data-sb-num="' + f.key + '" type="number" min="' + mm[0] + '" max="' + mm[1] + '" step="' + f.step + '" value="' + val + '"' + dis + ' style="width:76px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:6px;padding:3px 6px;font-size:12px" />',
                '  <span style="font-size:11px;color:#94a3b8;min-width:85px">' + esc(f.unit + (f.note ? '｜' + f.note : '')) + '</span>',
                '</div>'
            ].join('');
        }).join('');

        var actionBtn = active
            ? '<button id="mod-sb-exit" style="background:linear-gradient(180deg,#8b2323,#4f1212);color:#ffecec;border:1px solid #d97777;border-radius:4px;padding:6px 14px;cursor:pointer;font-size:12px;font-weight:700">退出沙盒</button>'
            : '<button id="mod-sb-enter" style="background:linear-gradient(180deg,#6e4e22,#3a270f);color:#fff6dd;border:1px solid #e6c273;border-radius:4px;padding:6px 14px;cursor:pointer;font-size:12px;font-weight:700">複製目前進度進入獨立沙盒</button>';

        return [
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:6px;background:' + (active ? 'rgba(92,58,24,0.45)' : '#1a140e') + ';border:1px solid ' + (active ? '#e6c273' : '#5e4b32') + '">',
            '  <span style="font-size:12px;font-weight:700;color:' + (active ? '#fde68a' : '#cbbca0') + '">' + (active ? '目前狀態：獨立魔改沙盒運行中（正式存檔已隔離保護）' : '目前狀態：正式模式（1× 原版倍率，未啟用沙盒）') + '</span>',
            actionBtn,
            '</div>',
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">',
            '  <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12px;font-weight:700;color:#fde68a">',
            '    <input id="mod-sb-enabled" type="checkbox"' + (rules.enabled ? ' checked' : '') + ' /> 啟用倍率（僅在沙盒中生效）',
            '  </label>',
            '  <div style="display:flex;gap:8px">',
            '    <button id="mod-sb-reset" style="background:#2b2218;color:#e7dcc4;border:1px solid #755e3c;border-radius:4px;padding:5px 11px;cursor:pointer;font-size:12px">1× 重設</button>',
            '    <button id="mod-sb-apply" style="background:linear-gradient(180deg,#5c4526,#2c2010);color:#fff2cf;border:1px solid #c8a464;border-radius:4px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">套用倍率</button>',
            '  </div>',
            '</div>',
            '<div style="background:#17120c;border:1px solid #4d3d27;border-radius:6px;overflow:hidden">' + slidersHtml + '</div>',
            '<div id="mod-sb-msg" style="font-size:12px;color:#86efac"></div>'
        ].join('');
    }

    function handleOneEnhance(scrollObj, targetObj, isEq) {
        if (typeof window.executeEnhance !== 'function') return;
        var beforeEn = Number(targetObj.en) || 0;
        var beforeName = safeFullName(targetObj);
        var beforeUids = !isEq ? new Set(player.inv.map(function (i) { return i.uid; })) : null;
        var wasStack = !isEq && (targetObj.cnt || 1) > 1;
        var origClose = window.closeModal;
        window.closeModal = function () {};
        try {
            window.executeEnhance(scrollObj.uid, targetObj.uid, isEq);
        } finally {
            window.closeModal = origClose;
        }
        // 若由背包堆疊拆出 1 件強化，自動追蹤新拆出之裝備 UID
        var tracked = null;
        if (isEq) {
            tracked = Object.values(player.eq).find(function (e) { return e && e.uid === targetObj.uid; }) || null;
        } else if (wasStack && beforeUids) {
            tracked = player.inv.find(function (i) { return !beforeUids.has(i.uid) && i.id === targetObj.id; }) || null;
        } else {
            tracked = player.inv.find(function (i) { return i.uid === targetObj.uid; }) || null;
        }
        enhState.stats.total++;
        if (!tracked) {
            enhState.stats.destroyed++;
            enhState.logs.unshift({ text: '💥 爆裝消失：' + beforeName, color: '#f87171' });
        } else {
            enhState.selectedUid = tracked.uid;
            enhState.selectedIsEq = isEq;
            var afterEn = Number(tracked.en) || 0;
            if (afterEn > beforeEn) {
                enhState.stats.ok++;
                enhState.logs.unshift({ text: '✨ 強化成功：' + safeFullName(tracked) + ' (+' + beforeEn + ' → +' + afterEn + ')', color: '#fde047' });
            } else {
                enhState.stats.none++;
                enhState.logs.unshift({ text: '• 無變化：' + safeFullName(tracked) + ' (維持 +' + afterEn + ')', color: '#94a3b8' });
            }
        }
    }

    function handleAutoSafeEnhance(targetObj, isEq, normScrollId, goal) {
        if (typeof window.executeAutoSafeEnhance !== 'function') return;
        var beforeEn = Number(targetObj.en) || 0;
        var beforeName = safeFullName(targetObj);
        var origClose = window.closeModal;
        window.closeModal = function () {};
        try {
            window.executeAutoSafeEnhance(targetObj.uid, isEq, normScrollId, goal);
        } finally {
            window.closeModal = origClose;
        }
        var tracked = isEq
            ? Object.values(player.eq).find(function (e) { return e && e.uid === targetObj.uid; })
            : player.inv.find(function (i) { return i.uid === targetObj.uid; });
        if (tracked) {
            enhState.logs.unshift({ text: '🛡️ 連衝到安定：' + beforeName + ' → +' + (Number(tracked.en) || 0), color: '#4ade80' });
            enhState.stats.total++;
            if ((Number(tracked.en) || 0) > beforeEn) enhState.stats.ok++;
        }
    }

    function bindBagListActions(scopeEl, rerenderFn) {
        if (!scopeEl) return;
        var doRerender = typeof rerenderFn === 'function' ? rerenderFn : refreshAll;
        scopeEl.querySelectorAll('[data-wb-lock]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                if (!hasLoadedPlayer()) return;
                var u = btn.getAttribute('data-wb-lock');
                var it = player.inv.find(function (x) { return x.uid === u; });
                if (!it) return;
                it.lock = !it.lock;
                if (it.lock) it.junk = false;
                if (typeof saveGame === 'function') saveGame();
                if (typeof renderTabs === 'function') renderTabs();
                doRerender();
            });
        });
        scopeEl.querySelectorAll('[data-wb-dep]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                if (!hasLoadedPlayer() || typeof whDeposit !== 'function') return;
                var u = btn.getAttribute('data-wb-dep');
                var it = player.inv.find(function (x) { return x.uid === u; });
                if (!it) return;
                whDeposit(u, it.cnt || 1);
                bagState.batchMsg = '';
                bagState.dryRun = null;
                doRerender();
            });
        });
        scopeEl.querySelectorAll('[data-wb-wd]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                if (!hasLoadedPlayer() || typeof whWithdraw !== 'function') return;
                var u = btn.getAttribute('data-wb-wd');
                var wh = getWhItems();
                var it = wh.find(function (x) { return x.uid === u; });
                if (!it) return;
                whWithdraw(u, it.cnt || 1);
                bagState.batchMsg = '';
                doRerender();
            });
        });
        var batchDepBtn = scopeEl.querySelector('#mod-wb-batch-dep');
        if (batchDepBtn) {
            batchDepBtn.addEventListener('click', function () {
                if (!hasLoadedPlayer() || !isInTown() || typeof whDeposit !== 'function') return;
                var bagCore = root.MOD_BAG_CORE;
                var deps = buildDeps();
                var rawInv = Array.isArray(player.inv) ? player.inv : [];
                var criteria = {
                    search: bagState.search,
                    category: bagState.category,
                    quality: bagState.quality,
                    minEn: bagState.minEn,
                    lockState: bagState.lockState,
                    wearableOnly: bagState.wearableOnly
                };
                var invList = bagCore ? bagCore.filterItems(rawInv, criteria, deps) : rawInv;
                var noStoreList = typeof WH_NO_STORE !== 'undefined' && Array.isArray(WH_NO_STORE) ? WH_NO_STORE : [];
                var candidates = invList.filter(function (it) {
                    return it && !it.lock && noStoreList.indexOf(it.id) < 0;
                });
                if (!candidates.length) return;

                var sumCount = function (arr) {
                    return (Array.isArray(arr) ? arr : []).reduce(function (s, x) { return s + (Number(x && x.cnt) || 1); }, 0);
                };
                var totalBefore = sumCount(player.inv) + sumCount(getWhItems());
                var targets = candidates.map(function (it) { return { uid: it.uid, cnt: Number(it.cnt) || 1 }; });

                var origRenderTabs = window.renderTabs;
                var origUpdateUI = window.updateUI;
                var origRenderWhNpc = window.renderWarehouseNPC;
                var movedStacks = 0;
                var movedQty = 0;
                window.renderTabs = function () {};
                window.updateUI = function () {};
                window.renderWarehouseNPC = function () {};
                try {
                    for (var bi = 0; bi < targets.length; bi++) {
                        var t = targets[bi];
                        var beforeItem = player.inv.find(function (x) { return x && x.uid === t.uid; });
                        if (!beforeItem) continue;
                        var beforeQty = Number(beforeItem.cnt) || 1;
                        whDeposit(t.uid, t.cnt);
                        var afterItem = player.inv.find(function (x) { return x && x.uid === t.uid; });
                        var afterQty = afterItem ? (Number(afterItem.cnt) || 1) : 0;
                        if (afterQty < beforeQty) {
                            movedStacks++;
                            movedQty += (beforeQty - afterQty);
                        }
                    }
                } finally {
                    window.renderTabs = origRenderTabs;
                    window.updateUI = origUpdateUI;
                    window.renderWarehouseNPC = origRenderWhNpc;
                }
                if (typeof saveGame === 'function') saveGame();
                if (typeof renderTabs === 'function') renderTabs(true);
                if (typeof updateUI === 'function') updateUI();

                var totalAfter = sumCount(player.inv) + sumCount(getWhItems());
                var conserved = totalAfter === totalBefore;
                if (movedStacks > 0 && conserved) {
                    bagState.batchMsg = '📦 已依篩選批次存倉 ' + movedStacks + ' 項（共 ' + movedQty + ' 件），背包＋倉庫總件數守恆（' + totalBefore + ' → ' + totalAfter + '）';
                    bagState.batchMsgColor = '#86efac';
                } else if (movedStacks > 0) {
                    bagState.batchMsg = '⚠️ 批次存倉 ' + movedStacks + ' 項（共 ' + movedQty + ' 件），但總件數變動（' + totalBefore + ' → ' + totalAfter + '）';
                    bagState.batchMsgColor = '#fbbf24';
                } else {
                    bagState.batchMsg = '⚠️ 未存入任何裝備（倉庫可能已滿或受儲存限制）';
                    bagState.batchMsgColor = '#fca5a5';
                }
                bagState.dryRun = null;
                doRerender();
            });
        }
    }

    function updateBagListsOnly(bodyEl, rerenderFn) {
        var targetBody = bodyEl || (modalEl && activeTab === 'bag' ? modalEl.querySelector('#mod-wb-body') : null);
        var doRerender = typeof rerenderFn === 'function' ? rerenderFn : refreshAll;
        if (!targetBody) return;
        var wrap = targetBody.querySelector('#mod-wb-bag-lists');
        if (!wrap) { doRerender(); return; }
        wrap.innerHTML = renderBagListsHtml();
        bindBagListActions(wrap, doRerender);
    }

    function bindBodyEvents(bodyEl, sectionKey, rerenderFn, opts) {
        var tabKey = sectionKey || activeTab;
        var doRerender = typeof rerenderFn === 'function' ? rerenderFn : refreshAll;
        if (tabKey === 'bag') {
            var scheduleBagFilter = function () {
                if (bagFilterTimer) clearTimeout(bagFilterTimer);
                bagFilterTimer = setTimeout(function () {
                    bagFilterTimer = null;
                    updateBagListsOnly(bodyEl, doRerender);
                }, 150);
            };
            var sInp = bodyEl.querySelector('#mod-wb-search');
            if (sInp) sInp.addEventListener('input', function () { bagState.search = sInp.value; scheduleBagFilter(); });
            var cSel = bodyEl.querySelector('#mod-wb-cat');
            if (cSel) cSel.addEventListener('change', function () { bagState.category = cSel.value; updateBagListsOnly(bodyEl, doRerender); });
            var qSel = bodyEl.querySelector('#mod-wb-qual');
            if (qSel) qSel.addEventListener('change', function () { bagState.quality = qSel.value; updateBagListsOnly(bodyEl, doRerender); });
            var eInp = bodyEl.querySelector('#mod-wb-minen');
            if (eInp) eInp.addEventListener('input', function () { bagState.minEn = eInp.value; scheduleBagFilter(); });
            var lSel = bodyEl.querySelector('#mod-wb-lock');
            if (lSel) lSel.addEventListener('change', function () { bagState.lockState = lSel.value; updateBagListsOnly(bodyEl, doRerender); });
            var wChk = bodyEl.querySelector('#mod-wb-wear');
            if (wChk) wChk.addEventListener('change', function () { bagState.wearableOnly = !!wChk.checked; updateBagListsOnly(bodyEl, doRerender); });

            bindBagListActions(bodyEl.querySelector('#mod-wb-bag-lists') || bodyEl, doRerender);

            var keepInp = bodyEl.querySelector('#mod-wb-keep');
            if (keepInp) keepInp.addEventListener('change', function () { bagState.keepPerId = Math.max(0, Number(keepInp.value) || 0); });
            var maxEnInp = bodyEl.querySelector('#mod-wb-maxen');
            if (maxEnInp) maxEnInp.addEventListener('change', function () { bagState.maxCleanEn = Math.max(0, Number(maxEnInp.value) || 0); });
            var pbChk = bodyEl.querySelector('#mod-wb-pbless');
            if (pbChk) pbChk.addEventListener('change', function () { bagState.protectBless = !!pbChk.checked; });
            var paChk = bodyEl.querySelector('#mod-wb-panc');
            if (paChk) paChk.addEventListener('change', function () { bagState.protectAnc = !!paChk.checked; });
            var prChk = bodyEl.querySelector('#mod-wb-prelic');
            if (prChk) prChk.addEventListener('change', function () { bagState.protectRelic = !!prChk.checked; });
            var patChk = bodyEl.querySelector('#mod-wb-pattr');
            if (patChk) patChk.addEventListener('change', function () { bagState.protectAttr = !!patChk.checked; });

            var dryBtn = bodyEl.querySelector('#mod-wb-dryrun');
            if (dryBtn) {
                dryBtn.addEventListener('click', function () {
                    if (!hasLoadedPlayer() || !root.MOD_BAG_CORE) return;
                    bagState.dryRun = root.MOD_BAG_CORE.evaluateDisposition(player.inv, player.eq, {
                        targetTypes: ['wpn', 'arm', 'acc'],
                        maxEn: bagState.maxCleanEn,
                        keepPerId: bagState.keepPerId,
                        protectBless: bagState.protectBless,
                        protectAnc: bagState.protectAnc,
                        protectRelic: bagState.protectRelic,
                        protectRemains: bagState.protectRemains,
                        protectAttr: bagState.protectAttr,
                        protectMinEn: bagState.maxCleanEn + 1
                    }, buildDeps());
                    doRerender();
                });
            }
            var cancelBtn = bodyEl.querySelector('#mod-wb-cancel-sell');
            if (cancelBtn) cancelBtn.addEventListener('click', function () { bagState.dryRun = null; doRerender(); });
            var confirmBtn = bodyEl.querySelector('#mod-wb-confirm-sell');
            if (confirmBtn) {
                confirmBtn.addEventListener('click', async function () {
                    if (!hasLoadedPlayer() || !bagState.dryRun || typeof sellItem !== 'function') return;
                    var list = bagState.dryRun.dispose || [];
                    if (!list.length) return;
                    try {
                        var sbRunning = !!(root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function' && root.MOD_SANDBOX_RULES.isActive());
                        if (!sbRunning && root.MOD_SNAPSHOTS && typeof root.MOD_SNAPSHOTS.createSnapshot === 'function') {
                            await root.MOD_SNAPSHOTS.createSnapshot('工作台批次清倉前');
                        }
                    } catch (e) {}
                    var origClose = window.closeModal;
                    window.closeModal = function () {};
                    try {
                        for (var i = 0; i < list.length; i++) {
                            var entry = list[i];
                            if (entry && entry.item) sellItem(entry.item.uid, entry.disposeQty, entry.unitPrice);
                        }
                    } finally {
                        window.closeModal = origClose;
                    }
                    if (typeof saveGame === 'function') saveGame();
                    bagState.dryRun = null;
                    doRerender();
                });
            }
        } else if (tabKey === 'enhance') {
            bodyEl.querySelectorAll('[data-enh-flt]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    enhState.filter = btn.getAttribute('data-enh-flt') || 'all';
                    doRerender();
                });
            });
            var toCalcBtn = bodyEl.querySelector('#mod-enh-to-calc');
            if (toCalcBtn) {
                toCalcBtn.addEventListener('click', function () {
                    if (!hasLoadedPlayer() || !root.MOD_SIMULATOR) return;
                    var simApi = root.MOD_SIMULATOR;
                    var gear = getEnhanceableItems();
                    var sel = gear.find(function (g) { return g.item.uid === enhState.selectedUid && g.isEq === enhState.selectedIsEq; });
                    if (!sel) return;
                    var def = sel.def;
                    var curEn = Number(sel.item.en) || 0;
                    var cap = simApi.enhanceCap(def);
                    var safe = Number(def.safe) || 0;
                    var normPrice = (simApi.SCROLL_SHOP_PRICE && simApi.SCROLL_SHOP_PRICE[def.type]) || 22500;
                    simState.calc.sourceKey = (sel.isEq ? 'eq:' : 'inv:') + sel.item.uid;
                    simState.calc.type = def.type;
                    simState.calc.safe = safe;
                    simState.calc.maxEn = cap;
                    simState.calc.noEnhance = !!def.noEnhance;
                    simState.calc.relic = !!def.relic;
                    simState.calc.startEn = curEn;
                    simState.calc.goalEn = Math.min(cap, Math.max(curEn + 1, safe + 2));
                    simState.calc.strategy = (enhState.scrollKind === 'bless' && def.type !== 'acc') ? 'smart_bless' : 'norm';
                    simState.calc.basePieceGold = Number(def.p) || 20000;
                    simState.calc.normScrollGold = normPrice;
                    simState.calc.blessScrollGold = def.type === 'acc' ? normPrice : normPrice * 3;
                    var owned = 0;
                    if (Array.isArray(player.inv)) {
                        owned += player.inv.filter(function (x) { return x && x.id === sel.item.id; }).reduce(function (s, x) { return s + (x.cnt || 1); }, 0);
                    }
                    if (sel.isEq) owned = Math.max(1, owned + 1);
                    simState.calc.ownedCount = Math.max(1, owned);
                    simState.subTab = 'calc';
                    if (opts && typeof opts.onNavigate === 'function') {
                        opts.onNavigate('sim', { subTab: 'calc' });
                        return;
                    }
                    activeTab = 'sim';
                    saveLastTab(activeTab);
                    doRerender();
                });
            }
            bodyEl.querySelectorAll('[data-enh-pick]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    enhState.selectedUid = btn.getAttribute('data-enh-pick');
                    enhState.selectedIsEq = btn.getAttribute('data-enh-eq') === '1';
                    doRerender();
                });
            });
            bodyEl.querySelectorAll('[data-enh-sk]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    enhState.scrollKind = btn.getAttribute('data-enh-sk') || 'norm';
                    doRerender();
                });
            });
            var slChk = bodyEl.querySelector('#mod-enh-safelock');
            if (slChk) slChk.addEventListener('change', function () { enhState.safeLock = !!slChk.checked; doRerender(); });

            var onceBtn = bodyEl.querySelector('#mod-enh-once');
            if (onceBtn) {
                onceBtn.addEventListener('click', function () {
                    if (!hasLoadedPlayer()) return;
                    var gear = getEnhanceableItems();
                    var sel = gear.find(function (g) { return g.item.uid === enhState.selectedUid && g.isEq === enhState.selectedIsEq; });
                    if (!sel) return;
                    var normId = sel.def.type === 'wpn' ? 'scroll_weapon' : (sel.def.type === 'arm' ? 'scroll_armor' : 'scroll_acc');
                    var blessId = sel.def.type === 'wpn' ? 'scroll_weapon_b' : (sel.def.type === 'arm' ? 'scroll_armor_b' : null);
                    var scrollId = (enhState.scrollKind === 'bless' && blessId) ? blessId : normId;
                    var sc = player.inv.find(function (x) { return x.id === scrollId && (x.cnt || 1) > 0; });
                    if (!sc) return;
                    if (enhState.safeLock && (Number(sel.item.en) || 0) >= sel.safe) return;
                    handleOneEnhance(sc, sel.item, sel.isEq);
                    doRerender();
                });
            }
            var autoBtn = bodyEl.querySelector('#mod-enh-autosafe');
            if (autoBtn) {
                autoBtn.addEventListener('click', function () {
                    if (!hasLoadedPlayer()) return;
                    var gear = getEnhanceableItems();
                    var sel = gear.find(function (g) { return g.item.uid === enhState.selectedUid && g.isEq === enhState.selectedIsEq; });
                    if (!sel || (Number(sel.item.en) || 0) >= sel.safe) return;
                    var normId = sel.def.type === 'wpn' ? 'scroll_weapon' : (sel.def.type === 'arm' ? 'scroll_armor' : 'scroll_acc');
                    handleAutoSafeEnhance(sel.item, sel.isEq, normId, sel.safe);
                    doRerender();
                });
            }
        } else if (tabKey === 'analytics') {
            bodyEl.querySelectorAll('[data-ana-win]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    anaState.windowKey = btn.getAttribute('data-ana-win') || '24h';
                    doRerender();
                });
            });
            bodyEl.querySelectorAll('[data-ana-mode]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    anaState.sourceMode = btn.getAttribute('data-ana-mode') || 'all';
                    doRerender();
                });
            });
            var csvBtn = bodyEl.querySelector('#mod-ana-csv');
            if (csvBtn && root.MOD_ANALYTICS) {
                csvBtn.addEventListener('click', function () {
                    var sum = root.MOD_ANALYTICS.summarize({ windowKey: anaState.windowKey, sourceMode: anaState.sourceMode });
                    var csv = root.MOD_ANALYTICS.exportCsv(sum.rows);
                    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                    var url = URL.createObjectURL(blob);
                    var a = document.createElement('a');
                    a.href = url;
                    a.download = 'lineage-analytics-' + anaState.windowKey + '.csv';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
                });
            }
            var expJsonBtn = bodyEl.querySelector('#mod-ana-export-json');
            if (expJsonBtn && root.MOD_ANALYTICS && typeof root.MOD_ANALYTICS.exportState === 'function') {
                expJsonBtn.addEventListener('click', function () {
                    var payload = root.MOD_ANALYTICS.exportState();
                    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
                    var url = URL.createObjectURL(blob);
                    var a = document.createElement('a');
                    a.href = url;
                    a.download = 'lineage-analytics-backup.json';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
                });
            }
            var impJsonBtn = bodyEl.querySelector('#mod-ana-import-json');
            if (impJsonBtn && root.MOD_ANALYTICS && typeof root.MOD_ANALYTICS.importState === 'function') {
                impJsonBtn.addEventListener('click', function () {
                    var inp = document.createElement('input');
                    inp.type = 'file';
                    inp.accept = '.json,application/json';
                    inp.onchange = function () {
                        var file = inp.files && inp.files[0];
                        if (!file) return;
                        var reader = new FileReader();
                        reader.onload = function () {
                            var ok = false;
                            try {
                                var parsed = JSON.parse(String(reader.result || ''));
                                ok = !!root.MOD_ANALYTICS.importState(parsed);
                            } catch (e) { ok = false; }
                            if (ok) {
                                doRerender();
                                var mOk = bodyEl.querySelector('#mod-ana-msg');
                                if (mOk) { mOk.style.display = 'block'; mOk.style.color = '#86efac'; mOk.textContent = '✅ 已成功匯入效率統計紀錄。'; }
                            } else {
                                var mErr = bodyEl.querySelector('#mod-ana-msg');
                                if (mErr) { mErr.style.display = 'block'; mErr.style.color = '#fca5a5'; mErr.textContent = '❌ 匯入失敗：檔案格式不正確。'; }
                            }
                        };
                        reader.readAsText(file);
                    };
                    inp.click();
                });
            }
            var rstBtn = bodyEl.querySelector('#mod-ana-reset');
            if (rstBtn && root.MOD_ANALYTICS) {
                rstBtn.addEventListener('click', function () {
                    root.MOD_ANALYTICS.reset();
                    doRerender();
                });
            }
        } else if (tabKey === 'sim') {
            var api = root.MOD_SIMULATOR;
            if (!api) return;
            var itemsDb = (typeof DB !== 'undefined' && DB.items) ? DB.items : {};

            bodyEl.querySelectorAll('[data-sim-sub]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    simState.subTab = btn.getAttribute('data-sim-sub') || 'ab';
                    doRerender();
                });
            });

            if (simState.subTab === 'ab') {
                // v4.11.0 一鍵裝備方案事件綁定
                var epApi = root.MOD_EQUIP_PRESETS;
                if (epApi) {
                    bodyEl.querySelectorAll('[data-ep-sel]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            simState.presetSelected = btn.getAttribute('data-ep-sel') || 'farm';
                            simState.presetPreview = null;
                            doRerender();
                        });
                    });
                    var epSaveBtn = bodyEl.querySelector('#mod-ep-save');
                    if (epSaveBtn) {
                        epSaveBtn.addEventListener('click', async function () {
                            epSaveBtn.disabled = true;
                            try {
                                var r = await epApi.saveCurrentAsPreset(simState.presetSelected);
                                if (r && r.ok) {
                                    simState.presetMsg = '已儲存「' + (r.name || simState.presetSelected) + '」（共 ' + (r.slotCount || r.savedCount || 0) + ' 件裝備）';
                                    simState.presetMsgColor = '#86efac';
                                } else {
                                    simState.presetMsg = formatPresetReason(r && r.reason);
                                    simState.presetMsgColor = '#fca5a5';
                                }
                            } catch (eEp) {
                                simState.presetMsg = '儲存失敗，已保留原資料';
                                simState.presetMsgColor = '#fca5a5';
                            }
                            doRerender();
                        });
                    }
                    var epApplyBtn = bodyEl.querySelector('#mod-ep-apply');
                    if (epApplyBtn) {
                        epApplyBtn.addEventListener('click', async function () {
                            epApplyBtn.disabled = true;
                            try {
                                var r = await epApi.applyPreset(simState.presetSelected);
                                if (r && r.ok) {
                                    var sm = r.summary || {};
                                    var swCnt = Number(r.switchedCount) || (sm.switched && sm.switched.length) || 0;
                                    var alCnt = Number(r.alreadyCount) || (sm.alreadyEquipped && sm.alreadyEquipped.length) || 0;
                                    var msCnt = Number(r.missingCount) || (sm.missing && sm.missing.length) || 0;
                                    var cuCnt = Number(r.skippedCursedCount) || (sm.skippedCursed && sm.skippedCursed.length) || 0;
                                    var parts = ['已換穿 ' + swCnt + ' 件'];
                                    if (alCnt) parts.push('原本已穿 ' + alCnt + ' 件');
                                    if (msCnt) parts.push('背包缺少 ' + msCnt + ' 件');
                                    if (cuCnt) parts.push('詛咒保護略過 ' + cuCnt + ' 件');
                                    simState.presetMsg = '換裝完成（' + parts.join('、') + '）';
                                    simState.presetMsgColor = '#86efac';
                                    simState.presetPreview = null;
                                    var snapNow = api.snapshotActorBase(hasLoadedPlayer() ? player : null, itemsDb);
                                    simState.eqA = Object.assign({}, snapNow.baseEq);
                                } else {
                                    simState.presetMsg = formatPresetReason(r && r.reason);
                                    simState.presetMsgColor = '#fca5a5';
                                }
                            } catch (eAp) {
                                simState.presetMsg = '換裝發生例外，已自動回滾保持原穿戴';
                                simState.presetMsgColor = '#fca5a5';
                            }
                            doRerender();
                        });
                    }
                    var epRecBtn = bodyEl.querySelector('#mod-ep-rec');
                    if (epRecBtn) {
                        epRecBtn.addEventListener('click', function () {
                            var spec = (epApi.DEFAULT_PRESET_SPECS || []).find(function (s) { return s.id === simState.presetSelected; });
                            var focus = (spec && spec.focus) || 'farm';
                            var rec = epApi.recommendPresetLoadout(focus, hasLoadedPlayer() ? player : null);
                            if (rec && rec.ok) {
                                simState.presetPreview = Object.assign({ presetId: simState.presetSelected, focus: focus }, rec);
                                simState.presetMsg = '';
                            } else {
                                simState.presetMsg = formatPresetReason(rec && rec.reason);
                                simState.presetMsgColor = '#fca5a5';
                            }
                            doRerender();
                        });
                    }
                    var epCancelRec = bodyEl.querySelector('#mod-ep-cancel-rec');
                    if (epCancelRec) {
                        epCancelRec.addEventListener('click', function () {
                            simState.presetPreview = null;
                            doRerender();
                        });
                    }
                    var epConfirmRec = bodyEl.querySelector('#mod-ep-confirm-rec');
                    if (epConfirmRec) {
                        epConfirmRec.addEventListener('click', async function () {
                            epConfirmRec.disabled = true;
                            try {
                                var pv = simState.presetPreview;
                                var focus = (pv && pv.focus) || 'farm';
                                var r = await epApi.applyRecommendedLoadout(focus, true);
                                if (r && r.ok) {
                                    var sm = r.summary || {};
                                    var sw2 = Number(r.switchedCount) || (sm.switched && sm.switched.length) || 0;
                                    var al2 = Number(r.alreadyCount) || (sm.alreadyEquipped && sm.alreadyEquipped.length) || 0;
                                    simState.presetMsg = '已自動換穿最佳配裝並存入方案（換裝 ' + sw2 + ' 件，維持 ' + al2 + ' 件）';
                                    simState.presetMsgColor = '#86efac';
                                    simState.presetPreview = null;
                                    var snapNow2 = api.snapshotActorBase(hasLoadedPlayer() ? player : null, itemsDb);
                                    simState.eqA = Object.assign({}, snapNow2.baseEq);
                                } else {
                                    simState.presetMsg = formatPresetReason(r && r.reason);
                                    simState.presetMsgColor = '#fca5a5';
                                }
                            } catch (eCr) {
                                simState.presetMsg = '自動換裝失敗，已自動回滾';
                                simState.presetMsgColor = '#fca5a5';
                            }
                            doRerender();
                        });
                    }
                }

                bodyEl.querySelectorAll('[data-sim-tgt]').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        simState.targetKey = btn.getAttribute('data-sim-tgt') || 'hall:blackelder';
                        doRerender();
                    });
                });
                bodyEl.querySelectorAll('[data-sim-diff]').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        simState.difficulty = btn.getAttribute('data-sim-diff') || 'practice';
                        doRerender();
                    });
                });
                var mobSel = bodyEl.querySelector('#mod-sim-mob-sel');
                if (mobSel) {
                    mobSel.addEventListener('change', function () {
                        if (mobSel.value) { simState.targetKey = mobSel.value; doRerender(); }
                    });
                }
                var loadLiveBtn = bodyEl.querySelector('#mod-sim-load-live');
                if (loadLiveBtn) {
                    loadLiveBtn.addEventListener('click', function () {
                        var snap = api.snapshotActorBase(hasLoadedPlayer() ? player : null, itemsDb);
                        simState.eqA = Object.assign({}, snap.baseEq);
                        doRerender();
                    });
                }
                var copyBtn = bodyEl.querySelector('#mod-sim-copy-ab');
                if (copyBtn) {
                    copyBtn.addEventListener('click', function () {
                        var nextB = {};
                        Object.keys(simState.eqA).forEach(function (k) { nextB[k] = api.cloneItemRef(simState.eqA[k]); });
                        simState.eqB = nextB;
                        doRerender();
                    });
                }
                var swapBtn = bodyEl.querySelector('#mod-sim-swap-ab');
                if (swapBtn) {
                    swapBtn.addEventListener('click', function () {
                        var tmp = simState.eqA;
                        simState.eqA = simState.eqB;
                        simState.eqB = tmp;
                        doRerender();
                    });
                }
                bodyEl.querySelectorAll('[data-sim-en]').forEach(function (inp) {
                    inp.addEventListener('change', function () {
                        var parts = inp.getAttribute('data-sim-en').split(':');
                        var map = parts[0] === 'B' ? simState.eqB : simState.eqA;
                        var it = map[parts[1]];
                        if (!it) return;
                        var cap = api.enhanceCap(itemsDb[it.id]);
                        it.en = Math.max(-1, Math.min(cap, Math.floor(Number(inp.value) || 0)));
                        doRerender();
                    });
                });
                bodyEl.querySelectorAll('[data-sim-var]').forEach(function (sel) {
                    sel.addEventListener('change', function () {
                        var parts = sel.getAttribute('data-sim-var').split(':');
                        var map = parts[0] === 'B' ? simState.eqB : simState.eqA;
                        var it = map[parts[1]];
                        if (!it) return;
                        delete it.bless; delete it.anc;
                        if (sel.value === 'bless') it.bless = 'bless';
                        else if (sel.value === 'anc') it.anc = 'ancient';
                        doRerender();
                    });
                });
                bodyEl.querySelectorAll('[data-sim-clear]').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        var parts = btn.getAttribute('data-sim-clear').split(':');
                        var map = parts[0] === 'B' ? simState.eqB : simState.eqA;
                        delete map[parts[1]];
                        doRerender();
                    });
                });
                bodyEl.querySelectorAll('[data-sim-open-pick]').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        var parts = btn.getAttribute('data-sim-open-pick').split(':');
                        simState.picker = { side: parts[0], slotKey: parts[1], source: hasLoadedPlayer() ? 'inv' : 'dex', query: '' };
                        doRerender();
                    });
                });
                var pickClose = bodyEl.querySelector('#mod-sim-pick-close');
                if (pickClose) pickClose.addEventListener('click', function () { simState.picker = null; doRerender(); });
                bodyEl.querySelectorAll('[data-sim-psrc]').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        if (!simState.picker) return;
                        simState.picker.source = btn.getAttribute('data-sim-psrc') || 'dex';
                        doRerender();
                    });
                });
                var bindPickerApply = function () {
                    bodyEl.querySelectorAll('[data-sim-pick-apply]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            if (!simState.picker) return;
                            try {
                                var ref = JSON.parse(btn.getAttribute('data-sim-pick-apply'));
                                var targetMap = simState.picker.side === 'B' ? simState.eqB : simState.eqA;
                                targetMap[simState.picker.slotKey] = ref;
                            } catch (e) {}
                            simState.picker = null;
                            doRerender();
                        });
                    });
                };
                bindPickerApply();
                var pickQ = bodyEl.querySelector('#mod-sim-pick-q');
                if (pickQ) {
                    pickQ.addEventListener('input', function () {
                        if (!simState.picker) return;
                        simState.picker.query = pickQ.value;
                        var listEl = bodyEl.querySelector('#mod-sim-picker-list');
                        if (listEl) {
                            listEl.innerHTML = renderSimPickerListHtml(api);
                            bindPickerApply();
                        }
                    });
                }
                bodyEl.querySelectorAll('[data-sim-trial]').forEach(function (btn) {
                    btn.addEventListener('click', async function () {
                        var side = btn.getAttribute('data-sim-trial') || 'A';
                        var eqMap = side === 'B' ? simState.eqB : simState.eqA;
                        var snap = api.snapshotActorBase(hasLoadedPlayer() ? player : null, itemsDb);
                        var targetMob = resolveSimTargetMob();
                        var evalRes = api.evaluateLoadout(snap, eqMap, targetMob, { itemsDb: itemsDb });
                        var bossId = simState.targetKey.indexOf('hall:') === 0 ? simState.targetKey.slice(5) : 'blackelder';
                        var trialSpec = api.buildTrialHeroFromEval(evalRes, '配裝 ' + side, bossId, simState.difficulty, itemsDb);
                        close();
                        if (root.MOD_RPG && typeof root.MOD_RPG.launchTrialBoss === 'function') {
                            await root.MOD_RPG.launchTrialBoss(trialSpec);
                        }
                    });
                });
            } else {
                // 強化成本試算事件綁定（局部刷新輸出區不失焦）
                var refreshCalcOut = function () {
                    var outEl = bodyEl.querySelector('#mod-sim-calc-out');
                    if (outEl) outEl.innerHTML = renderSimCalcOutputHtml(api);
                };
                bodyEl.querySelectorAll('[data-calc-preset]').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        var k = btn.getAttribute('data-calc-preset');
                        simState.calc.sourceKey = k;
                        simState.calc.noEnhance = false;
                        simState.calc.relic = false;
                        if (k === 'custom_wpn') {
                            simState.calc.type = 'wpn'; simState.calc.safe = 6; simState.calc.maxEn = 15;
                            simState.calc.startEn = 0; simState.calc.goalEn = 9;
                            simState.calc.basePieceGold = 28200; simState.calc.normScrollGold = 22500; simState.calc.blessScrollGold = 67500;
                        } else if (k === 'custom_arm') {
                            simState.calc.type = 'arm'; simState.calc.safe = 4; simState.calc.maxEn = 15;
                            simState.calc.startEn = 0; simState.calc.goalEn = 7;
                            simState.calc.basePieceGold = 35000; simState.calc.normScrollGold = 9000; simState.calc.blessScrollGold = 27000;
                        } else {
                            simState.calc.type = 'acc'; simState.calc.safe = 0; simState.calc.maxEn = 5;
                            simState.calc.startEn = 0; simState.calc.goalEn = 3;
                            simState.calc.basePieceGold = 100000; simState.calc.normScrollGold = 50000; simState.calc.blessScrollGold = 50000;
                        }
                        doRerender();
                    });
                });
                var bagSel = bodyEl.querySelector('#mod-calc-bag-sel');
                if (bagSel) {
                    bagSel.addEventListener('change', function () {
                        var v = bagSel.value;
                        if (!v || v.indexOf('inv:') !== 0 || !hasLoadedPlayer()) return;
                        var uid = v.slice(4);
                        var it = player.inv.find(function (x) { return x.uid === uid; });
                        var def = it && itemsDb[it.id];
                        if (!def) return;
                        simState.calc.sourceKey = v;
                        simState.calc.type = def.type;
                        simState.calc.safe = def.safe || 0;
                        simState.calc.maxEn = api.enhanceCap(def);
                        simState.calc.noEnhance = !!def.noEnhance;
                        simState.calc.relic = !!def.relic;
                        simState.calc.startEn = Number(it.en) || 0;
                        simState.calc.goalEn = Math.min(simState.calc.maxEn, Math.max(simState.calc.startEn + 1, (def.safe || 0) + 2));
                        simState.calc.basePieceGold = Number(def.p) || 20000;
                        simState.calc.normScrollGold = api.SCROLL_SHOP_PRICE[def.type] || 22500;
                        simState.calc.blessScrollGold = simState.calc.normScrollGold * 3;
                        simState.calc.ownedCount = player.inv.filter(function (x) { return x.id === it.id; }).reduce(function (s, x) { return s + (x.cnt || 1); }, 0);
                        doRerender();
                    });
                }
                var bindCalcField = function (selId, fn) {
                    var el = bodyEl.querySelector(selId);
                    if (el) el.addEventListener('input', function () { fn(el); refreshCalcOut(); });
                    if (el && el.tagName === 'SELECT') el.addEventListener('change', function () { fn(el); refreshCalcOut(); });
                    if (el && el.type === 'checkbox') el.addEventListener('change', function () { fn(el); refreshCalcOut(); });
                };
                var typeSel = bodyEl.querySelector('#mod-calc-type');
                if (typeSel) {
                    typeSel.addEventListener('change', function () {
                        var t = typeSel.value;
                        simState.calc.type = t;
                        simState.calc.maxEn = t === 'acc' ? 5 : 15;
                        simState.calc.safe = t === 'wpn' ? 6 : (t === 'arm' ? 4 : 0);
                        simState.calc.normScrollGold = api.SCROLL_SHOP_PRICE[t] || 22500;
                        simState.calc.blessScrollGold = t === 'acc' ? simState.calc.normScrollGold : simState.calc.normScrollGold * 3;
                        simState.calc.goalEn = Math.min(simState.calc.maxEn, Math.max(simState.calc.startEn + 1, simState.calc.goalEn));
                        doRerender();
                    });
                }
                bindCalcField('#mod-calc-safe', function (el) { simState.calc.safe = Math.max(0, Number(el.value) || 0); });
                bindCalcField('#mod-calc-start', function (el) { simState.calc.startEn = Math.max(-1, Number(el.value) || 0); });
                bindCalcField('#mod-calc-goal', function (el) { simState.calc.goalEn = Math.max(1, Number(el.value) || 1); });
                bindCalcField('#mod-calc-strat', function (el) { simState.calc.strategy = el.value; });
                bindCalcField('#mod-calc-piece', function (el) { simState.calc.basePieceGold = Math.max(0, Number(el.value) || 0); });
                bindCalcField('#mod-calc-normg', function (el) { simState.calc.normScrollGold = Math.max(0, Number(el.value) || 0); });
                bindCalcField('#mod-calc-blessg', function (el) { simState.calc.blessScrollGold = Math.max(0, Number(el.value) || 0); });
                bindCalcField('#mod-calc-owned', function (el) { simState.calc.ownedCount = Math.max(0, Number(el.value) || 0); });
                bindCalcField('#mod-calc-budget', function (el) { simState.calc.budgetGold = Math.max(0, Number(el.value) || 0); });
                bindCalcField('#mod-calc-keeplast', function (el) { simState.calc.keepLastOne = !!el.checked; });
            }
        } else if (tabKey === 'smartafk') {
            var safk = root.MOD_SMART_AFK;
            if (!safk) return;
            bodyEl.querySelectorAll('[data-safk-goal]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    safk.setConfig({ goal: btn.getAttribute('data-safk-goal') || 'exp' });
                    doRerender();
                });
            });
            var autoChk = bodyEl.querySelector('#mod-safk-auto');
            if (autoChk) autoChk.addEventListener('change', function () { safk.setConfig({ autoExecute: !!autoChk.checked }); doRerender(); });
            function bindSafkNum(sel, key) {
                var el = bodyEl.querySelector(sel);
                if (!el) return;
                el.addEventListener('change', function () {
                    var patch = {};
                    patch[key] = Number(el.value);
                    safk.setConfig(patch);
                    doRerender();
                });
            }
            bindSafkNum('#mod-safk-minstay', 'minStaySec');
            bindSafkNum('#mod-safk-cd', 'switchCooldownSec');
            bindSafkNum('#mod-safk-cap', 'maxSwitchesPerDay');
            bindSafkNum('#mod-safk-gold', 'minGoldReserve');
            bindSafkNum('#mod-safk-pot', 'minPotions');
            bindSafkNum('#mod-safk-death', 'deathThreshold');
        } else if (tabKey === 'squad') {
            var sq = root.MOD_SQUAD_CMD;
            if (!sq) return;
            bodyEl.querySelectorAll('[data-sq-tpl]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    sq.setActiveTemplateId(btn.getAttribute('data-sq-tpl'));
                    doRerender();
                });
            });
            var sqReset = bodyEl.querySelector('#mod-sq-reset');
            if (sqReset) {
                sqReset.addEventListener('click', function () {
                    var ok = typeof confirm === 'function' ? confirm('確定要清空所有討伐戰績累計紀錄？') : true;
                    if (!ok) return;
                    sq.resetLedger();
                    doRerender();
                });
            }
            var allySel = bodyEl.querySelector('#mod-sq-ally');
            if (allySel) {
                allySel.addEventListener('change', function () {
                    squadState.allyIdx = Math.max(0, parseInt(allySel.value, 10) || 0);
                });
            }
            var itemSel = bodyEl.querySelector('#mod-sq-item');
            if (itemSel) {
                itemSel.addEventListener('change', function () {
                    squadState.itemUid = itemSel.value || '';
                });
            }
            var chkBtn = bodyEl.querySelector('#mod-sq-check');
            if (chkBtn) {
                chkBtn.addEventListener('click', function () {
                    var live = sq.getLiveContext();
                    var merc = live.allies[squadState.allyIdx] || null;
                    var it = live.gearInv.find(function (x) { return String(x.uid || '') === String(squadState.itemUid || ''); }) || null;
                    var def = (it && live.itemDb) ? live.itemDb[it.id] : null;
                    var slot = (def && (def.slot || def.type)) || 'wpn';
                    var reqFn = typeof reqAllowsClass === 'function' ? reqAllowsClass : null;
                    var capFn = typeof enhanceCap === 'function' ? enhanceCap : null;
                    squadState.checkResult = sq.validateMercEquipTransfer(
                        merc,
                        it,
                        { inv: (typeof player !== 'undefined' && player && player.inv) ? player.inv : [], mercEq: (merc && merc.eq) || {}, slot: slot },
                        { itemDb: live.itemDb, reqAllowsClassFn: reqFn, enhanceCapFn: capFn }
                    );
                    doRerender();
                });
            }
        } else if (tabKey === 'sandbox') {
            var sb = root.MOD_SANDBOX_RULES;
            if (!sb) return;
            var msgEl = bodyEl.querySelector('#mod-sb-msg');
            function collectRulesFromUi() {
                var enChk = bodyEl.querySelector('#mod-sb-enabled');
                var patch = { enabled: !!(enChk && enChk.checked) };
                bodyEl.querySelectorAll('[data-sb-num]').forEach(function (inp) {
                    var k = inp.getAttribute('data-sb-num');
                    if (k && !inp.disabled) patch[k] = Number(inp.value);
                });
                return patch;
            }
            bodyEl.querySelectorAll('[data-sb-range]').forEach(function (rng) {
                rng.addEventListener('input', function () {
                    var k = rng.getAttribute('data-sb-range');
                    var numInp = bodyEl.querySelector('[data-sb-num="' + k + '"]');
                    if (numInp) numInp.value = rng.value;
                });
            });
            bodyEl.querySelectorAll('[data-sb-num]').forEach(function (numInp) {
                numInp.addEventListener('input', function () {
                    var k = numInp.getAttribute('data-sb-num');
                    var rng = bodyEl.querySelector('[data-sb-range="' + k + '"]');
                    if (rng) rng.value = numInp.value;
                });
            });
            var resetBtn = bodyEl.querySelector('#mod-sb-reset');
            if (resetBtn) {
                resetBtn.addEventListener('click', function () {
                    sb.resetRules();
                    doRerender();
                });
            }
            var applyBtn = bodyEl.querySelector('#mod-sb-apply');
            if (applyBtn) {
                applyBtn.addEventListener('click', function () {
                    sb.setRules(collectRulesFromUi());
                    doRerender();
                    var m2 = bodyEl.querySelector('#mod-sb-msg');
                    if (m2) m2.textContent = '已儲存倍率設定。';
                });
            }
            var enterBtn = bodyEl.querySelector('#mod-sb-enter');
            if (enterBtn) {
                enterBtn.addEventListener('click', async function () {
                    var ok = typeof confirm === 'function' ? confirm('會先自動備份並複製目前進度，之後重新整理進入沙盒。正式存檔不會被修改。') : true;
                    if (!ok) return;
                    sb.setRules(collectRulesFromUi());
                    var res = await sb.enterSandboxInBrowser();
                    if (res && !res.ok && msgEl) {
                        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-workbench] enterSandbox failed:', res.reason);
                        msgEl.style.color = '#fca5a5';
                        var sbErrMap = {
                            desktop_unsupported: '桌面版暫不支援獨立沙盒隔離。',
                            no_storage: '瀏覽器未開啟儲存功能，無法建立沙盒。',
                            snapshot_failed: '建立進入前備份失敗，已取消進入沙盒。'
                        };
                        msgEl.textContent = sbErrMap[res.reason] || '目前無法進入沙盒，請稍後再試。';
                    }
                });
            }
            var exitBtn = bodyEl.querySelector('#mod-sb-exit');
            if (exitBtn) {
                exitBtn.addEventListener('click', function () {
                    sb.exitSandboxInBrowser();
                });
            }
        }

        if (tabKey === 'legion') {
            var lg = root.MOD_LEGION_PREP;
            if (!lg) return;
            var rescanBtn = bodyEl.querySelector('#mod-lg-rescan');
            if (rescanBtn) {
                rescanBtn.addEventListener('click', function () {
                    lg.invalidateCache();
                    legionState.msg = '已重新掃描同帳號角色與共用倉庫。';
                    legionState.msgColor = '#fde68a';
                    doRerender();
                });
            }
            bodyEl.querySelectorAll('[data-lg-inspect]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    legionState.selectedSlot = Number(btn.getAttribute('data-lg-inspect')) || null;
                    legionState.msg = '';
                    doRerender();
                });
            });
            bodyEl.querySelectorAll('[data-lg-switch]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var targetSl = Number(btn.getAttribute('data-lg-switch')) || 0;
                    if (!targetSl) return;
                    var resSw = lg.switchToSlotSafely(targetSl);
                    if (resSw && resSw.ok) {
                        legionState.selectedSlot = targetSl;
                        legionState.msg = '已切換至存檔槽 ' + targetSl + '。';
                        legionState.msgColor = '#86efac';
                        doRerender();
                    } else {
                        legionState.msg = '切換角色失敗（' + (resSw && resSw.reason || 'unknown') + '）。';
                        legionState.msgColor = '#fca5a5';
                        doRerender();
                    }
                });
            });
            bodyEl.querySelectorAll('[data-lg-goto-supply]').forEach(function (gBtn) {
                gBtn.addEventListener('click', function () {
                    var dest = gBtn.getAttribute('data-lg-goto-supply');
                    if (dest === 'smartafk') {
                        open('smartafk');
                        return;
                    }
                    // P1-3 + P2-B：改接原版真實藥水雜貨商 interactNPC(npcId, townId)，以 getShopItemsForNpc 驗證是否販售藥水，排除職業書商與記憶水晶商
                    var openedShop = false;
                    try {
                        var curMapId = (typeof mapState !== 'undefined' && mapState && mapState.current) ? mapState.current : '';
                        var townDef = (typeof DB !== 'undefined' && DB && DB.towns && curMapId) ? DB.towns[curMapId] : null;
                        var isSupplyPotionNpc = function (npc) {
                            if (!npc || npc.type !== 'shop') return false;
                            if (typeof getShopItemsForNpc === 'function') {
                                var list = getShopItemsForNpc(npc.id) || [];
                                return list.some(function (id) {
                                    return id === 'potion_heal' || id === 'potion_strong' || id === 'potion_ult' || id === 'potion_haste';
                                });
                            }
                            return npc.id !== 'npc_gilen' && npc.id !== 'npc_sphere' && npc.id !== 'npc_sempal';
                        };
                        var shopNpc = (townDef && Array.isArray(townDef.npcs))
                            ? townDef.npcs.find(isSupplyPotionNpc)
                            : null;
                        if (shopNpc && typeof interactNPC === 'function') {
                            close();
                            interactNPC(shopNpc.id, curMapId);
                            openedShop = true;
                        }
                    } catch (eSh) {}
                    if (!openedShop) {
                        legionState.msg = '目前所在位置沒有販售藥水的雜貨商，請先前往有雜貨商的村莊安全區再開啟城鎮商店，或改用「前往智慧掛機設定」啟用自動補水。';
                        legionState.msgColor = '#fbbf24';
                        doRerender();
                    }
                });
            });
            var depBtn = bodyEl.querySelector('#mod-lg-deposit-btn');
            if (depBtn) {
                depBtn.addEventListener('click', function () {
                    var targetSl = Number(depBtn.getAttribute('data-lg-target')) || 0;
                    var up = lg.computeCrossRoleUpgrades(targetSl);
                    var uids = (up && up.fromCurrentInv || []).map(function (x) { return x.itemUid; });
                    var dr = lg.depositItemsToWarehouse(uids);
                    if (dr && dr.ok) {
                        legionState.msg = '階段 1 完成：已將 ' + dr.movedCount + ' 件升級裝備安全送入共用倉庫；請切換至目標分身後按「從倉庫取出換穿」。';
                        legionState.msgColor = '#86efac';
                    } else {
                        var errMap = {
                            not_in_town: '請先回到村莊安全區才能操作共用倉庫。',
                            sandbox_readonly: '魔改沙盒進行中，禁止修改共用倉庫。',
                            read_only_tab: '目前為唯讀分頁，無法搬移裝備。',
                            player_dead: '角色陣亡中，請先復活回村再操作。',
                            warehouse_full: '共用倉庫空間已滿，請先整理倉庫。',
                            nothing_moved: '沒有符合安全條件可送倉的裝備。'
                        };
                        legionState.msg = errMap[dr && dr.reason] || ('送倉失敗（' + (dr && dr.reason || 'unknown') + '）。');
                        legionState.msgColor = '#fca5a5';
                    }
                    doRerender();
                });
            }
            var wdBtn = bodyEl.querySelector('#mod-lg-withdraw-equip-btn');
            if (wdBtn) {
                wdBtn.addEventListener('click', async function () {
                    var targetSl = Number(wdBtn.getAttribute('data-lg-target')) || 0;
                    var up = lg.computeCrossRoleUpgrades(targetSl);
                    var entries = (up && up.fromWarehouse || []).map(function (x) { return { slot: x.slot, itemUid: x.itemUid }; });
                    wdBtn.disabled = true;
                    try {
                        var wr = await lg.withdrawAndEquipFromWarehouse(entries);
                        if (wr && wr.ok && wr.equippedOk) {
                            var skN = (wr.skippedEntries && wr.skippedEntries.length) || 0;
                            legionState.msg = '階段 2 完成：已從共用倉庫取出 ' + wr.withdrawnCount + ' 件並成功換穿 ' + wr.equippedCount + ' 件'
                                + (skN > 0 ? ('（另略過 ' + skN + ' 件不適用裝備）') : '') + '，舊裝備已退回背包。';
                            legionState.msgColor = '#86efac';
                        } else if (wr && wr.ok && !wr.equippedOk) {
                            var eqReasonMap = {
                                two_handed_weapon_guard: '目前持雙手武器不可穿戴普通盾牌，已保留原本武器',
                                two_handed_weapon_guard_save_failed: '已恢復原本武器，請手動確認存檔',
                                nothing_equipped: '目標部位可能穿戴詛咒裝備或受限，未更換裝備',
                                cursed_slot: '目標部位穿戴詛咒裝備，無法直接替換',
                                save_failed: '存檔寫入失敗，裝備已保留於背包',
                                equip_failed: '未能完成自動換穿'
                            };
                            var reasonTxt = eqReasonMap[wr.equipFailReason] || '部分裝備不符合穿戴條件，請於背包手動裝備';
                            legionState.msg = '已從倉庫取出 ' + wr.withdrawnCount + ' 件至背包，但未完成自動換穿（' + reasonTxt + '），所有裝備均安全保留於背包。';
                            legionState.msgColor = '#fbbf24';
                        } else {
                            var errMap2 = {
                                not_in_town: '請先回到村莊安全區才能操作共用倉庫。',
                                sandbox_readonly: '魔改沙盒進行中，禁止修改共用倉庫。',
                                read_only_tab: '目前為唯讀分頁，無法搬移裝備。',
                                player_dead: '角色陣亡中，請先復活回村再操作。',
                                nothing_withdrawn: '倉庫內已無可取出的建議裝備。'
                            };
                            legionState.msg = errMap2[wr && wr.reason] || ('取出換穿失敗（' + (wr && wr.reason || 'unknown') + '）。');
                            legionState.msgColor = '#fca5a5';
                        }
                    } catch (eWd) {
                        legionState.msg = '取出換穿時發生例外，請重新掃描確認。';
                        legionState.msgColor = '#fca5a5';
                    }
                    doRerender();
                });
            }
        }
    }

    function renderLegionTab() {
        if (!ensureTabModuleLoaded('legion')) {
            return renderModuleLoadingBox('legion', '分身軍團整備核心（mod-legion-prep.js）');
        }
        var lg = root.MOD_LEGION_PREP;
        if (!lg || typeof lg.scanLegionOverview !== 'function') {
            return renderModuleLoadingBox('legion', '分身軍團整備核心（mod-legion-prep.js）');
        }
        if (typeof lg.isEnabled === 'function' && !lg.isEnabled()) {
            return '<div style="padding:18px;color:#fcd34d;background:rgba(28,22,16,0.92);border:1px solid #785b30">分身軍團整備開關目前已停用，可至設定頁「進階：個別外掛開關」重新開啟。</div>';
        }
        var ov = lg.scanLegionOverview();
        var roles = (ov && Array.isArray(ov.roles)) ? ov.roles : [];
        if (!roles.length) {
            return '<div style="padding:18px;color:#d6c7a8;background:rgba(22,18,14,0.92);border:1px solid #6b522c">目前模式尚未建立任何角色存檔。</div>';
        }

        // 預設挑選身上 +0 裝備最多的非本尊分身，否則選第一位角色
        var validSelected = roles.some(function (r) { return r.slot === legionState.selectedSlot; });
        if (!validSelected) {
            var bestAlt = roles.slice().sort(function (a, b) {
                var aAlt = a.isCurrent ? 0 : 1;
                var bAlt = b.isCurrent ? 0 : 1;
                if (bAlt !== aAlt) return bAlt - aAlt;
                return (b.plusZeroCount || 0) - (a.plusZeroCount || 0);
            })[0];
            legionState.selectedSlot = bestAlt ? bestAlt.slot : roles[0].slot;
        }

        var up = lg.computeCrossRoleUpgrades(legionState.selectedSlot);
        var curMapId = (typeof mapState !== 'undefined' && mapState && mapState.current) ? String(mapState.current) : '';
        var inTownNow = curMapId.indexOf('town_') === 0;
        var sbOn = !!(root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function' && root.MOD_SANDBOX_RULES.isActive());

        var rowsHtml = roles.map(function (r) {
            var active = r.slot === legionState.selectedSlot;
            var bg = active ? 'rgba(92,66,30,0.42)' : 'rgba(18,14,10,0.72)';
            var bd = active ? '#c99b49' : '#4a3a22';
            var advCol = r.advice.kind === 'town' ? '#fbbf24'
                : (r.advice.kind === 'merc' ? '#a78bfa'
                : (r.advice.kind === 'boss' ? '#67e8f9'
                : (r.advice.kind === 'gear' ? '#f87171' : '#86efac')));
            return '<div style="display:flex;flex-direction:column;gap:4px;padding:8px 10px;background:' + bg + ';border:1px solid ' + bd + ';border-radius:4px">'
                + '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">'
                + '  <span style="font-size:13px;font-weight:700;color:#f5e6c8">槽 ' + r.slot + ' · ' + esc(r.name) + ' <span style="color:#d4af37;font-size:11px">Lv.' + r.lv + ' ' + esc(r.clsLabel) + '</span>' + (r.isCurrent ? ' <span style="background:#7c5824;color:#fef3c7;padding:1px 5px;font-size:10px;border-radius:2px">目前</span>' : '') + '</span>'
                + '  <span style="display:inline-flex;gap:5px">'
                + '    <button type="button" data-lg-inspect="' + r.slot + '" style="padding:2px 8px;font-size:11px;font-weight:700;cursor:pointer;background:' + (active ? '#9a6f2d' : '#2a2117') + ';color:#fef3c7;border:1px solid #8a6a38;border-radius:3px">配裝建議</button>'
                + (!r.isCurrent ? ('<button type="button" data-lg-switch="' + r.slot + '" style="padding:2px 8px;font-size:11px;cursor:pointer;background:#1f1912;color:#e5d3b3;border:1px solid #6b522c;border-radius:3px">切換此角色</button>') : '')
                + '  </span>'
                + '</div>'
                + '<div style="font-size:11px;color:#cbb895;display:flex;gap:10px;flex-wrap:wrap">'
                + '  <span>位置：' + esc(r.mapName) + '</span>'
                + '  <span>金幣：' + Number(r.gold || 0).toLocaleString() + '</span>'
                + '  <span>背包：' + r.invSlots + ' 格（裝備 ' + r.gearInInv + '）</span>'
                + '  <span>身上 +0 裝：<strong style="color:' + (r.plusZeroCount > 0 ? '#fca5a5' : '#86efac') + '">' + r.plusZeroCount + '</strong></span>'
                + '  <span>2D 殿堂：可打 ' + r.bossReady + '/' + r.bossTotal + (r.intelCount > 0 ? (' · 情報×' + r.intelCount) : '') + '</span>'
                + '</div>'
                + '<div style="font-size:11px;color:' + advCol + '">建議：' + esc(r.advice.text) + '</div>'
                + '</div>';
        }).join('');

        var upListHtml = '';
        if (up && up.ok && up.upgrades.length > 0) {
            upListHtml = '<table style="width:100%;border-collapse:collapse;font-size:12px">'
                + '<thead><tr style="border-bottom:1px solid #6b522c;color:#e2c68c;text-align:left">'
                + '<th style="padding:5px 6px">部位</th><th style="padding:5px 6px">現穿裝備</th><th style="padding:5px 6px">建議換穿（上限夾擠後）</th><th style="padding:5px 6px">來源</th><th style="padding:5px 6px;text-align:right">評分增幅</th>'
                + '</tr></thead><tbody>'
                + up.upgrades.map(function (u) {
                    var srcCol = u.source === 'warehouse' ? '#86efac' : '#fde68a';
                    return '<tr style="border-bottom:1px solid rgba(107,82,44,0.35)">'
                        + '<td style="padding:5px 6px;color:#d6c7a8">' + esc(u.slotLabel) + '</td>'
                        + '<td style="padding:5px 6px;color:#a89a82">' + esc(u.fromName) + '</td>'
                        + '<td style="padding:5px 6px;color:#fef3c7;font-weight:700">' + esc(u.toName) + '</td>'
                        + '<td style="padding:5px 6px;color:' + srcCol + '">' + esc(u.sourceLabel) + '</td>'
                        + '<td style="padding:5px 6px;text-align:right;color:#86efac;font-weight:700">+' + u.scoreDiff + '</td>'
                        + '</tr>';
                }).join('')
                + '</tbody></table>';
        } else {
            upListHtml = '<div style="padding:14px;color:#cbb895;font-size:12px;background:rgba(16,12,9,0.7);border:1px dashed #5b4729">此角色目前已穿戴最合適裝備，或共用倉庫／本尊背包中沒有可安全升級的非遺物未鎖定裝備。</div>';
        }

        var actionHtml = '';
        if (up && up.ok) {
            var invCnt = (up.fromCurrentInv || []).length;
            var whCnt = (up.fromWarehouse || []).length;
            var disabledAttr = (!inTownNow || sbOn) ? ' disabled style="opacity:0.45;cursor:not-allowed;padding:6px 12px;font-size:12px;font-weight:700;background:#2a2117;color:#cbb895;border:1px solid #6b522c;border-radius:4px"'
                : ' style="cursor:pointer;padding:6px 12px;font-size:12px;font-weight:700;background:linear-gradient(180deg,#8a6226,#5c3e16);color:#fef3c7;border:1px solid #d4af37;border-radius:4px"';
            if (!up.isTargetCurrent && invCnt > 0) {
                actionHtml += '<button type="button" id="mod-lg-deposit-btn" data-lg-target="' + up.targetSlot + '"' + disabledAttr + '>步驟 1：將 ' + invCnt + ' 件升級裝送入共用倉庫</button>';
            }
            if (up.isTargetCurrent && whCnt > 0) {
                actionHtml += '<button type="button" id="mod-lg-withdraw-equip-btn" data-lg-target="' + up.targetSlot + '"' + disabledAttr + '>步驟 2：從倉庫取出並換穿 ' + whCnt + ' 件</button>';
            }
            if (!up.isTargetCurrent && whCnt > 0 && invCnt === 0) {
                actionHtml += '<button type="button" data-lg-switch="' + up.targetSlot + '" style="cursor:pointer;padding:6px 12px;font-size:12px;font-weight:700;background:#2a2117;color:#fde68a;border:1px solid #c99b49;border-radius:4px">已有 ' + whCnt + ' 件在倉庫：切換至 ' + esc(up.targetName) + ' 領穿</button>';
            }
        }
        var spInfo = (up && up.skippedProtected) ? ('安全保護已略過：鎖定 ' + up.skippedProtected.locked + ' · 遺物 ' + up.skippedProtected.relic + ' · 超強化 ' + up.skippedProtected.overCap + ' · 詛咒 ' + up.skippedProtected.cursed) : '';

        // v6.0.0 唯讀軍團補給缺口表（僅檢視與導向既有補給功能，不新增第二套買賣流程）
        var supplyRes = (typeof lg.computeLegionSupplyGaps === 'function') ? lg.computeLegionSupplyGaps({}) : null;
        var supplyHtml = '';
        if (supplyRes && supplyRes.ok && supplyRes.rows.length > 0) {
            var fmtBadge = function (st, lbl) {
                var bgC = st === 'low' ? 'rgba(153,27,27,0.75)' : (st === 'ok' ? 'rgba(20,83,45,0.65)' : (st === 'na' ? 'rgba(42,35,26,0.7)' : 'rgba(120,53,15,0.65)'));
                var fgC = st === 'low' ? '#fecaca' : (st === 'ok' ? '#86efac' : (st === 'na' ? '#a89a82' : '#fde68a'));
                var bdC = st === 'low' ? '#dc2626' : (st === 'ok' ? '#22c55e' : (st === 'na' ? '#57452a' : '#d97706'));
                return '<span style="display:inline-block;padding:1px 5px;font-size:10px;font-weight:700;background:' + bgC + ';color:' + fgC + ';border:1px solid ' + bdC + ';border-radius:2px">' + esc(lbl) + '</span>';
            };
            var sRowsHtml = supplyRes.rows.map(function (sr) {
                var potTxt = sr.potion.status === 'unknown' ? '' : (sr.potion.itemName + ' ' + sr.potion.current + '/' + sr.potion.target);
                var arrTxt = sr.arrow.status === 'na' ? '非弓類' : (sr.arrow.status === 'unknown' ? '' : (sr.arrow.itemName === '無限箭矢' ? '無限箭矢' : (sr.arrow.current + '/' + sr.arrow.target)));
                var scrTxt = sr.scroll.detail || '';
                return '<tr style="border-bottom:1px solid rgba(107,82,44,0.35)">'
                    + '<td style="padding:5px 6px;color:#f5e6c8;font-weight:700">槽 ' + sr.slot + ' · ' + esc(sr.name) + ' <span style="color:#b8a586;font-size:10px">' + esc(sr.clsLabel) + '</span></td>'
                    + '<td style="padding:5px 6px">' + fmtBadge(sr.potion.status, sr.potion.label) + (potTxt ? (' <span style="font-size:11px;color:#d6c7a8">' + esc(potTxt) + '</span>') : '') + '</td>'
                    + '<td style="padding:5px 6px">' + fmtBadge(sr.arrow.status, sr.arrow.label) + (arrTxt ? (' <span style="font-size:11px;color:#d6c7a8">' + esc(arrTxt) + '</span>') : '') + '</td>'
                    + '<td style="padding:5px 6px">' + fmtBadge(sr.scroll.status, sr.scroll.label) + (scrTxt ? (' <span style="font-size:11px;color:#d6c7a8">' + esc(scrTxt) + '</span>') : '') + '</td>'
                    + '<td style="padding:5px 6px;text-align:right;color:' + (sr.estGold > 0 ? '#fde68a' : '#86efac') + ';font-weight:700">' + (sr.estGold > 0 ? Number(sr.estGold).toLocaleString() : '0') + '</td>'
                    + '</tr>';
            }).join('');
            supplyHtml = '<div id="mod-lg-supply-box" style="display:flex;flex-direction:column;gap:8px;padding:10px;background:rgba(22,17,12,0.94);border:1px solid #6b522c;border-radius:4px">'
                + '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">'
                + '    <div><strong style="color:#fde68a;font-size:13px">軍團補給缺口表（唯讀）</strong>'
                + '      <span style="font-size:11px;color:#cbb895;margin-left:8px">待補角色 <strong>' + supplyRes.lowRoleCount + '</strong> 名｜預估總補給費 <strong style="color:#fde68a">' + Number(supplyRes.totalEstGold || 0).toLocaleString() + '</strong> 金幣</span></div>'
                + '    <div style="display:flex;gap:6px">'
                + '      <button type="button" data-lg-goto-supply="smartafk" style="padding:3px 9px;font-size:11px;font-weight:700;cursor:pointer;background:#2a2117;color:#fde68a;border:1px solid #8a6a38;border-radius:3px">前往智慧掛機設定</button>'
                + '      <button type="button" data-lg-goto-supply="shop" style="padding:3px 9px;font-size:11px;font-weight:700;cursor:pointer;background:#2a2117;color:#e5d3b3;border:1px solid #6b522c;border-radius:3px">前往商店補給</button>'
                + '    </div>'
                + '  </div>'
                + '  <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px">'
                + '    <thead><tr style="border-bottom:1px solid #6b522c;color:#e2c68c;text-align:left">'
                + '      <th style="padding:5px 6px">角色</th><th style="padding:5px 6px">治癒藥水</th><th style="padding:5px 6px">箭矢</th><th style="padding:5px 6px">適用卷軸</th><th style="padding:5px 6px;text-align:right">預估金幣</th>'
                + '    </tr></thead><tbody>' + sRowsHtml + '</tbody></table></div>'
                + '</div>';
        }

        return [
            '<div style="display:flex;flex-direction:column;gap:10px;color:#efe2c6">',
            '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;background:rgba(32,24,16,0.92);border:1px solid #785b30;border-radius:4px">',
            '    <div><strong style="color:#fde68a;font-size:13px">分身軍團整備（共 ' + roles.length + ' 名同模式角色）</strong><div style="font-size:11px;color:#cbb895">點選分身查看升級建議：先由目前角色送進共用倉庫，再切換分身一鍵領穿。</div></div>',
            '    <div style="display:flex;align-items:center;gap:8px">',
            '      <span style="font-size:11px;color:' + (inTownNow ? '#86efac' : '#fbbf24') + '">' + (inTownNow ? '目前位於安全區（可調度倉庫）' : '目前不在村莊安全區（回村後可搬移倉庫）') + '</span>',
            '      <button type="button" id="mod-lg-rescan" style="padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;background:#2a2117;color:#fde68a;border:1px solid #8a6a38;border-radius:3px">重新掃描</button>',
            '    </div>',
            '  </div>',
            (legionState.msg ? ('<div style="padding:7px 10px;font-size:12px;color:' + legionState.msgColor + ';background:rgba(20,16,12,0.92);border:1px solid #6b522c;border-radius:4px">' + esc(legionState.msg) + '</div>') : ''),
            '  <div style="display:grid;grid-template-columns:minmax(290px,0.95fr) minmax(340px,1.25fr);gap:10px;align-items:start">',
            '    <div style="display:flex;flex-direction:column;gap:6px">' + rowsHtml + '</div>',
            '    <div style="position:sticky;top:0;display:flex;flex-direction:column;gap:8px;padding:10px;background:rgba(22,17,12,0.94);border:1px solid #6b522c;border-radius:4px">',
            '      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">',
            '        <strong style="color:#fde68a;font-size:13px">裝備升級建議：' + esc(up && up.ok ? ('槽 ' + up.targetSlot + ' ' + up.targetName + '（Lv.' + up.targetLv + ' ' + up.targetClsLabel + '）') : '尚未選擇') + '</strong>',
            '        <span style="font-size:11px;color:#cbb895">共 ' + ((up && up.upgrades && up.upgrades.length) || 0) + ' 項可升級</span>',
            '      </div>',
            '      ' + upListHtml,
            '      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' + actionHtml + '</div>',
            '      <div style="font-size:11px;color:#9d8b6f">' + esc(spInfo) + '</div>',
            '    </div>',
            '  </div>',
            supplyHtml,
            '</div>'
        ].join('');
    }

    function renderTabHtml(tabKey, opts) {
        if (tabKey === 'bag') return renderBagTab();
        if (tabKey === 'enhance') return renderEnhanceTab();
        if (tabKey === 'sim') return renderSimTab(opts);
        if (tabKey === 'smartafk') return renderSmartAfkTab();
        if (tabKey === 'squad') return renderSquadTab();
        if (tabKey === 'legion') return renderLegionTab();
        if (tabKey === 'sandbox') return renderSandboxTab();
        return renderAnalyticsTab();
    }

    function ensureSectionBody(hostEl, sectionKey, opts) {
        var wantExpand = !!(opts && opts.showExpandBtn);
        var existingSlot = hostEl.querySelector ? hostEl.querySelector('.mod-wb-body-slot') : null;
        var existingBar = hostEl.querySelector ? hostEl.querySelector('.mod-wb-host-bar') : null;
        if (existingSlot && (!!existingBar === wantExpand) && hostEl.getAttribute && hostEl.getAttribute('data-wb-mounted') === sectionKey) {
            return existingSlot;
        }
        if (hostEl.setAttribute) hostEl.setAttribute('data-wb-mounted', sectionKey);
        var html = '';
        if (wantExpand) {
            html += '<div class="mod-wb-host-bar" style="display:flex;justify-content:flex-end;align-items:center;margin-bottom:6px">'
                + '<button type="button" class="mod-wb-expand-btn" data-wb-expand="' + esc(sectionKey) + '" title="在寬版獨立視窗檢視" style="background:#1e293b;color:#fde68a;border:1px solid #475569;border-radius:4px;padding:3px 9px;cursor:pointer;font-size:11px;font-weight:700">⛶ 寬視窗</button>'
                + '</div>';
        }
        html += '<div class="mod-wb-body-slot" style="display:flex;flex-direction:column;gap:8px"></div>';
        hostEl.innerHTML = html;
        if (hostEl.querySelector) {
            var expBtn = hostEl.querySelector('[data-wb-expand]');
            if (expBtn) {
                expBtn.addEventListener('click', function () {
                    open(sectionKey);
                });
            }
            return hostEl.querySelector('.mod-wb-body-slot');
        }
        return hostEl;
    }

    function renderSectionInto(sectionKey, hostEl, opts) {
        if (!hostEl) return false;
        var key = VALID_TABS.indexOf(sectionKey) >= 0 ? sectionKey : 'bag';
        if (hostEl.classList) {
            hostEl.classList.add('mod-wb-host');
            hostEl.classList.toggle('mod-wb-compact', !!(opts && opts.compact));
        }
        var bodySlot = ensureSectionBody(hostEl, key, opts);
        if (!bodySlot) return false;

        var modSpec = MOD_LAZY_MAP[key];
        if (modSpec && !root[modSpec.globalName]) {
            ensureTabModuleLoaded(key, false);
            var st = modLazyState[key];
            if (st === 'error') {
                if (typeof console !== 'undefined' && console.warn) console.warn('[mod-workbench] module load failed:', modSpec.src);
                bodySlot.innerHTML = [
                    '<div style="padding:16px;display:flex;flex-direction:column;gap:10px;align-items:flex-start">',
                    '  <div style="color:#fca5a5;font-size:13px">此分頁功能暫時無法載入，請點擊重新整理後再試。</div>',
                    '  <button type="button" class="mod-wb-retry-load" style="background:#0284c7;color:#fff;border:none;border-radius:6px;padding:6px 12px;cursor:pointer;font-size:12px;font-weight:700">🔄 重新載入</button>',
                    '</div>'
                ].join('');
                if (bodySlot.querySelector) {
                    var retryBtn = bodySlot.querySelector('.mod-wb-retry-load');
                    if (retryBtn) {
                        retryBtn.addEventListener('click', function () {
                            ensureTabModuleLoaded(key, true);
                            refreshAll();
                        });
                    }
                }
            } else {
                bodySlot.innerHTML = '<div style="padding:16px;color:#93c5fd;font-size:13px">正在準備此分頁功能，請稍候…</div>';
            }
            return true;
        }
        bodySlot.innerHTML = renderTabHtml(key, opts);
        if (bodySlot.querySelectorAll) {
            bindBodyEvents(bodySlot, key, refreshAll, opts);
        }
        return true;
    }

    function pruneMountedHosts() {
        mountedHosts = mountedHosts.filter(function (entry) {
            if (!entry || !entry.hostEl) return false;
            if ('isConnected' in entry.hostEl && entry.hostEl.isConnected === false) return false;
            return true;
        });
    }

    function mountSection(sectionKey, hostEl, opts) {
        if (!hostEl) return false;
        var key = VALID_TABS.indexOf(sectionKey) >= 0 ? sectionKey : 'bag';
        pruneMountedHosts();
        var existing = null;
        for (var i = 0; i < mountedHosts.length; i++) {
            if (mountedHosts[i].hostEl === hostEl) {
                existing = mountedHosts[i];
                break;
            }
        }
        var isModalOpen = !!(modalEl && modalEl.style && modalEl.style.display === 'flex');
        if (existing) {
            existing.sectionKey = key;
            existing.opts = opts || null;
            existing.pausedByModal = isModalOpen;
        } else {
            mountedHosts.push({
                hostEl: hostEl,
                sectionKey: key,
                opts: opts || null,
                pausedByModal: isModalOpen
            });
        }
        if (isModalOpen) return true;
        return renderSectionInto(key, hostEl, opts);
    }

    function unmountSection(hostEl) {
        if (!hostEl) return false;
        mountedHosts = mountedHosts.filter(function (entry) {
            return entry && entry.hostEl !== hostEl;
        });
        if (hostEl.removeAttribute) hostEl.removeAttribute('data-wb-mounted');
        if (hostEl.classList) hostEl.classList.remove('mod-wb-compact');
        hostEl.innerHTML = '';
        return true;
    }

    function refreshAll() {
        if (modalEl && modalEl.style && modalEl.style.display === 'flex') {
            render();
        }
        pruneMountedHosts();
        for (var i = 0; i < mountedHosts.length; i++) {
            var entry = mountedHosts[i];
            if (!entry.pausedByModal) {
                renderSectionInto(entry.sectionKey, entry.hostEl, entry.opts);
            }
        }
    }

    function render() {
        if (!modalEl) return;
        modalEl.querySelectorAll('[data-wb-tab]').forEach(function (btn) {
            var act = btn.getAttribute('data-wb-tab') === activeTab;
            btn.style.background = act ? '#1d4ed8' : '#1e293b';
            btn.style.borderColor = act ? '#60a5fa' : '#475569';
            btn.style.color = act ? '#fff' : '#cbd5e1';
        });
        var bodyEl = modalEl.querySelector('#mod-wb-body');
        if (!bodyEl) return;
        var modSpec = MOD_LAZY_MAP[activeTab];
        if (modSpec && !root[modSpec.globalName]) {
            ensureTabModuleLoaded(activeTab, false);
            var st = modLazyState[activeTab];
            if (st === 'error') {
                if (typeof console !== 'undefined' && console.warn) console.warn('[mod-workbench] module load failed:', modSpec.src);
                bodyEl.innerHTML = [
                    '<div style="padding:20px;display:flex;flex-direction:column;gap:10px;align-items:flex-start">',
                    '  <div style="color:#fca5a5;font-size:13px">此分頁功能暫時無法載入，請點擊重新整理後再試。</div>',
                    '  <button id="mod-wb-retry-load" style="background:#0284c7;color:#fff;border:none;border-radius:6px;padding:6px 12px;cursor:pointer;font-size:12px;font-weight:700">🔄 重新載入</button>',
                    '</div>'
                ].join('');
                var retryBtn = bodyEl.querySelector('#mod-wb-retry-load');
                if (retryBtn) {
                    var retryingTab = activeTab;
                    retryBtn.addEventListener('click', function () {
                        ensureTabModuleLoaded(retryingTab, true);
                        render();
                    });
                }
            } else {
                bodyEl.innerHTML = '<div style="padding:20px;color:#93c5fd;font-size:13px">正在準備此分頁功能，請稍候…</div>';
            }
            return;
        }
        bodyEl.innerHTML = renderTabHtml(activeTab, null);
        bindBodyEvents(bodyEl, activeTab, render, null);
        scrollActiveTabIntoView();
    }

    function ensureModal() {
        if (modalEl && modalEl.parentNode) return modalEl;
        modalEl = document.createElement('div');
        modalEl.id = 'mod-workbench-modal';
        modalEl.style.cssText = 'display:none;position:fixed;top:var(--orig-bar-h,0px);left:0;right:0;bottom:var(--m-nav-h,0px);z-index:165000;background:rgba(2,6,23,0.82);backdrop-filter:blur(4px);align-items:center;justify-content:center;padding:14px;font-family:system-ui,-apple-system,"Microsoft JhengHei",sans-serif;';
        modalEl.innerHTML = [
            '<style>#mod-wb-tabs::-webkit-scrollbar{display:none;}</style>',
            '<div style="background:#0f172a;border:1px solid #475569;border-radius:14px;width:min(1060px,96vw);height:min(86vh,760px);display:flex;flex-direction:column;color:#f1f5f9;box-shadow:0 24px 60px rgba(0,0,0,0.85);overflow:hidden">',
            '  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:11px 16px;border-bottom:1px solid #1e293b;background:#0b1220">',
            '    <div id="mod-wb-tabs" style="display:flex;align-items:center;gap:6px;flex:1;min-width:0;flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding-bottom:1px;padding-right:22px;mask-image:linear-gradient(90deg,#000 0%,#000 calc(100% - 22px),transparent 100%);-webkit-mask-image:linear-gradient(90deg,#000 0%,#000 calc(100% - 22px),transparent 100%)">',
            '      <strong style="font-size:15px;color:#fde68a;flex-shrink:0;white-space:nowrap;margin-right:4px">🧰 私人工作台</strong>',
            '      <button data-wb-tab="bag" style="padding:5px 11px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #475569;flex-shrink:0;white-space:nowrap">🎒 背包×倉庫並排</button>',
            '      <button data-wb-tab="enhance" style="padding:5px 11px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #475569;flex-shrink:0;white-space:nowrap">🔨 強化不關窗</button>',
            '      <button data-wb-tab="analytics" style="padding:5px 11px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #475569;flex-shrink:0;white-space:nowrap">📊 掛機效率中心</button>',
            '      <button data-wb-tab="sim" style="padding:5px 11px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #475569;flex-shrink:0;white-space:nowrap">⚖️ 配裝/試算</button>',
            '      <button data-wb-tab="smartafk" style="padding:5px 11px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #475569;flex-shrink:0;white-space:nowrap">🤖 智慧掛機</button>',
            '      <button data-wb-tab="squad" style="padding:5px 11px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #475569;flex-shrink:0;white-space:nowrap">⚔️ 隊伍指揮</button>',
            '      <button data-wb-tab="legion" style="padding:5px 11px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #8a6a38;flex-shrink:0;white-space:nowrap">🛡️ 分身軍團整備</button>',
            '      <button data-wb-tab="sandbox" style="padding:5px 11px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;border:1px solid #475569;flex-shrink:0;white-space:nowrap">🧪 魔改沙盒</button>',
            '    </div>',
            '    <button id="mod-wb-close" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:6px;padding:4px 11px;cursor:pointer;font-size:12px;flex-shrink:0;white-space:nowrap">關閉</button>',
            '  </div>',
            '  <div id="mod-wb-body" style="padding:12px 16px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:10px"></div>',
            '</div>'
        ].join('');
        document.body.appendChild(modalEl);

        modalEl.querySelector('#mod-wb-close').addEventListener('click', close);
        modalEl.addEventListener('click', function (ev) { if (ev.target === modalEl) close(); });
        modalEl.querySelectorAll('[data-wb-tab]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                activeTab = btn.getAttribute('data-wb-tab') || 'bag';
                saveLastTab(activeTab);
                render();
            });
        });
        document.addEventListener('keydown', function (ev) {
            if (ev.key === 'Escape' && modalEl && modalEl.style.display === 'flex') close();
        });
        return modalEl;
    }

    function open(tabName) {
        if (VALID_TABS.indexOf(tabName) >= 0) {
            activeTab = tabName;
            saveLastTab(activeTab);
        } else {
            var remembered = loadLastTab();
            if (remembered) activeTab = remembered;
        }
        pruneMountedHosts();
        for (var i = 0; i < mountedHosts.length; i++) {
            mountedHosts[i].pausedByModal = true;
            if (mountedHosts[i].hostEl) {
                if (mountedHosts[i].hostEl.removeAttribute) mountedHosts[i].hostEl.removeAttribute('data-wb-mounted');
                mountedHosts[i].hostEl.innerHTML = '';
            }
        }
        var el = ensureModal();
        render();
        el.style.display = 'flex';
        scrollActiveTabIntoView();
    }

    function close() {
        if (modalEl) modalEl.style.display = 'none';
        pruneMountedHosts();
        for (var i = 0; i < mountedHosts.length; i++) {
            var entry = mountedHosts[i];
            if (entry.pausedByModal) {
                entry.pausedByModal = false;
                renderSectionInto(entry.sectionKey, entry.hostEl, entry.opts);
            }
        }
    }

    function getKeepUrls() {
        var out = [];
        Object.keys(MOD_LAZY_MAP).forEach(function (k) {
            var sp = MOD_LAZY_MAP[k];
            if (sp && sp.src && sp.src.indexOf('?v=') >= 0) out.push(sp.src);
        });
        return out;
    }

    try {
        var api = {
            VALID_TABS: VALID_TABS,
            open: open,
            close: close,
            refresh: refreshAll,
            getKeepUrls: getKeepUrls,
            mountSection: mountSection,
            unmountSection: unmountSection
        };
        if (typeof module === 'object' && module.exports) module.exports = api;
        root.MOD_WORKBENCH = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-workbench] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
