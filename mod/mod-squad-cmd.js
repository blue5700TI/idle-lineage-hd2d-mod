/**
 * mod/mod-squad-cmd.js — v2.1.0 (MOD-07) 王族傭兵戰術指揮中心
 *
 * - 無 DOM 依賴純邏輯核心（UMD：Node 單元測試與瀏覽器共用）
 * - 5 套預設編隊戰術模板（對接 2D 討伐殿堂 assist / guard / hold）
 * - 成員歷史戰績累計帳本（battleId 去重、零除防護、獨立 IndexedDB 降級儲存）
 * - 安全換裝前置檢核器（鎖定保護、職業適性、UID 唯一性、對稱夾強化上限守恆驗證）
 * - 嚴守 AFK_TOGGLES 逃生門契約，關閉後退回原版預設行為
 */
(function (root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    if (root && typeof window !== 'undefined') {
        root.MOD_SQUAD_CMD = api;
        try {
            if (typeof document !== 'undefined' && api && typeof api.installBrowserHooks === 'function') {
                api.installBrowserHooks();
            }
        } catch (e) {
            try { console.warn('[MOD_SQUAD_CMD] installBrowserHooks 異常:', e); } catch (_) {}
        }
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOGGLE_ID = 'mod_squad_cmd';
    var TPL_LS_KEY = 'mod_squad_cmd_tpl_v1';
    var IDB_NAME = 'mod_squad_ledger_db_v1';
    var IDB_STORE = 'state';
    var MAX_SEEN_BATTLES = 500;

    var VALID_TACTICS = Object.freeze(['assist', 'guard', 'hold']);
    var TEMPLATE_ORDER = Object.freeze(['balanced', 'burst', 'tank', 'sustain', 'boss']);

    var SQUAD_TEMPLATES = Object.freeze({
        balanced: Object.freeze({
            id: 'balanced',
            label: '均衡推進',
            tacticMode: 'assist',
            healThresholdPct: 55,
            desc: '攻守均衡的標準配置，隨隊集火並於 55% 血量以下提供治療建議。'
        }),
        burst: Object.freeze({
            id: 'burst',
            label: '極致輸出',
            tacticMode: 'assist',
            healThresholdPct: 45,
            desc: '全員優先圍攻主目標搶輸出，壓低補血介入比例。'
        }),
        tank: Object.freeze({
            id: 'tank',
            label: '重裝坦克',
            tacticMode: 'guard',
            healThresholdPct: 55,
            desc: '前衛優先護衛隊伍並吸引仇恨，保護後排穩定輸出。'
        }),
        sustain: Object.freeze({
            id: 'sustain',
            label: '高壓續航',
            tacticMode: 'guard',
            healThresholdPct: 70,
            desc: '以隊伍生存為優先，採護衛陣型並提高治療建議警戒線至 70%。'
        }),
        boss: Object.freeze({
            id: 'boss',
            label: 'BOSS 討伐專攻',
            tacticMode: 'guard',
            healThresholdPct: 60,
            desc: '專為 2D 討伐殿堂設計的護衛進場設定，兼顧走位拉扯與生存。'
        })
    });

    var TRANSFER_REASON_LABELS = Object.freeze({
        ok: '檢核通過，可安全轉移（件數與強化守恆）',
        missing_target: '找不到目標隊員或缺少職業欄位',
        missing_source: '找不到來源裝備資料',
        unknown_item: '物品資料庫查無此裝備編號',
        locked_item: '該裝備已鎖定，請先解鎖再執行轉移',
        class_mismatch: '該同伴職業無法穿戴此裝備',
        not_in_bag: '背包中找不到這件裝備',
        duplicate_uid: '偵測到重複裝備項目（背包重複或同伴已持有）',
        conservation_failed: '轉移前後數量守恆檢核未通過，已攔截'
    });

    var memTemplateId = 'balanced';

    function isEnabled() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    function finiteOr0(v) {
        var n = Number(v);
        return Number.isFinite(n) ? n : 0;
    }

    function getActiveTemplateId() {
        try {
            if (typeof localStorage !== 'undefined') {
                var saved = localStorage.getItem(TPL_LS_KEY);
                if (saved && SQUAD_TEMPLATES[saved]) return saved;
            }
        } catch (e) {}
        return SQUAD_TEMPLATES[memTemplateId] ? memTemplateId : 'balanced';
    }

    function setActiveTemplateId(id) {
        if (!id || !SQUAD_TEMPLATES[id]) {
            return { ok: false, reason: 'invalid_template' };
        }
        memTemplateId = id;
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(TPL_LS_KEY, id);
            }
        } catch (e) {}
        return { ok: true, templateId: id };
    }

    function getActiveTemplate() {
        if (!isEnabled()) return null;
        var id = getActiveTemplateId();
        var tpl = SQUAD_TEMPLATES[id] || SQUAD_TEMPLATES.balanced;
        return Object.assign({}, tpl);
    }

    /**
     * 建立成員戰績累計帳本（支援 battleId 去重與零除防護）
     */
    function createSquadLedger() {
        var seenList = [];
        var seenSet = new Set();
        var byUid = {};

        function markBattleOnce(battleId) {
            var id = String(battleId || '');
            if (!id) return false;
            if (seenSet.has(id)) return false;
            seenSet.add(id);
            seenList.push(id);
            while (seenList.length > MAX_SEEN_BATTLES) {
                var old = seenList.shift();
                seenSet.delete(old);
            }
            return true;
        }

        function recordBattleReport(report) {
            if (!report || typeof report !== 'object' || !report.battleId) {
                return { ok: false, reason: 'missing_battle_id' };
            }
            var bid = String(report.battleId);
            if (!markBattleOnce(bid)) {
                return { ok: false, reason: 'duplicate_battle' };
            }

            var rawElapsed = finiteOr0(report.elapsedSec);
            var safeSec = rawElapsed > 0 ? rawElapsed : 0;
            var members = Array.isArray(report.members) ? report.members : [];
            var mvpUid = (report.mvp && report.mvp.uid) ? String(report.mvp.uid) : '';

            for (var i = 0; i < members.length; i++) {
                var m = members[i];
                if (!m || !m.uid) continue;
                var uid = String(m.uid);
                if (!byUid[uid]) {
                    byUid[uid] = {
                        uid: uid,
                        name: String(m.name || uid),
                        kind: String(m.kind || (m.isPlayer ? 'player' : 'merc')),
                        battles: 0,
                        totalDamage: 0,
                        totalTaken: 0,
                        totalHealing: 0,
                        downs: 0,
                        totalSec: 0,
                        bestDps: 0,
                        mvpCount: 0
                    };
                }
                var rec = byUid[uid];
                if (m.name) rec.name = String(m.name);
                if (m.kind) rec.kind = String(m.kind);
                var dmg = Math.max(0, finiteOr0(m.damageDealt));
                var taken = Math.max(0, finiteOr0(m.damageTaken));
                var heal = Math.max(0, finiteOr0(m.healingDone));
                var downs = Math.max(0, Math.floor(finiteOr0(m.downedCount)));
                var dps = safeSec > 0 ? +(dmg / safeSec).toFixed(1) : Math.max(0, finiteOr0(m.dps));

                rec.battles += 1;
                rec.totalDamage += dmg;
                rec.totalTaken += taken;
                rec.totalHealing += heal;
                rec.downs += downs;
                rec.totalSec += safeSec;
                if (dps > rec.bestDps) rec.bestDps = dps;
                if (mvpUid && mvpUid === uid) rec.mvpCount += 1;
            }

            return { ok: true, battleId: bid };
        }

        function getRows() {
            var rows = Object.keys(byUid).map(function (k) {
                var r = byUid[k];
                var avgDps = r.totalSec > 0 ? +(r.totalDamage / r.totalSec).toFixed(1) : 0;
                return {
                    uid: r.uid,
                    name: r.name,
                    kind: r.kind,
                    battles: r.battles,
                    totalDamage: Math.round(r.totalDamage),
                    totalTaken: Math.round(r.totalTaken),
                    totalHealing: Math.round(r.totalHealing),
                    downs: r.downs,
                    totalSec: +r.totalSec.toFixed(1),
                    bestDps: Number.isFinite(r.bestDps) ? r.bestDps : 0,
                    avgDps: Number.isFinite(avgDps) ? avgDps : 0,
                    mvpCount: r.mvpCount
                };
            });
            rows.sort(function (a, b) {
                if (b.totalDamage !== a.totalDamage) return b.totalDamage - a.totalDamage;
                return b.totalHealing - a.totalHealing;
            });
            return rows;
        }

        function exportState() {
            return {
                seenList: seenList.slice(),
                byUid: JSON.parse(JSON.stringify(byUid))
            };
        }

        function importState(payload) {
            if (!payload || typeof payload !== 'object') return;
            seenList = Array.isArray(payload.seenList) ? payload.seenList.slice(-MAX_SEEN_BATTLES) : [];
            seenSet = new Set(seenList);
            byUid = (payload.byUid && typeof payload.byUid === 'object') ? JSON.parse(JSON.stringify(payload.byUid)) : {};
        }

        function reset() {
            seenList = [];
            seenSet = new Set();
            byUid = {};
        }

        return {
            recordBattleReport: recordBattleReport,
            getRows: getRows,
            exportState: exportState,
            importState: importState,
            reset: reset
        };
    }

    function resolveBagCore() {
        if (root.MOD_BAG_CORE && typeof root.MOD_BAG_CORE.verifyTransferConservation === 'function') {
            return root.MOD_BAG_CORE;
        }
        if (typeof require === 'function') {
            try { return require('./mod-bag-core.js'); } catch (e) {}
        }
        return null;
    }

    function defaultReqAllowsClass(def, cls) {
        if (!def || !def.req || def.req === 'all') return true;
        return typeof def.req === 'string' && def.req.split(',').indexOf(cls) >= 0;
    }

    function eqMapToArray(eqMap) {
        var arr = [];
        if (!eqMap || typeof eqMap !== 'object') return arr;
        var keys = Object.keys(eqMap);
        for (var i = 0; i < keys.length; i++) {
            var it = eqMap[keys[i]];
            if (it && it.id) arr.push(it);
        }
        return arr;
    }

    function countTotalItems(arrA, arrB) {
        var total = 0;
        var lists = [arrA || [], arrB || []];
        for (var li = 0; li < lists.length; li++) {
            var arr = lists[li];
            for (var i = 0; i < arr.length; i++) {
                var it = arr[i];
                if (!it || !it.id) continue;
                total += Math.max(1, Math.floor(finiteOr0(it.cnt || 1)));
            }
        }
        return total;
    }

    /**
     * 安全換裝前置檢核器（100% 唯讀試算，絕不改動傳入物件）
     */
    function validateMercEquipTransfer(merc, item, state, deps) {
        deps = deps || {};
        state = state || {};
        if (!merc || !merc.cls) {
            return { ok: false, reason: 'missing_target' };
        }
        if (!item || !item.id) {
            return { ok: false, reason: 'missing_source' };
        }
        var db = deps.itemDb || {};
        var def = db[item.id];
        if (!def) {
            return { ok: false, reason: 'unknown_item' };
        }
        if (item.lock || item.locked) {
            return { ok: false, reason: 'locked_item' };
        }

        var allowFn = typeof deps.reqAllowsClassFn === 'function' ? deps.reqAllowsClassFn : defaultReqAllowsClass;
        if (!allowFn(def, merc.cls)) {
            return { ok: false, reason: 'class_mismatch' };
        }

        var inv = Array.isArray(state.inv) ? state.inv : [];
        var mercEq = (state.mercEq && typeof state.mercEq === 'object') ? state.mercEq : {};
        var slot = String(state.slot || def.slot || def.type || 'wpn');
        var itemUid = item.uid != null ? String(item.uid) : '';

        if (!itemUid) {
            return { ok: false, reason: 'not_in_bag' };
        }

        var bagMatches = 0;
        var bagMatchIdx = -1;
        for (var bi = 0; bi < inv.length; bi++) {
            var bIt = inv[bi];
            if (bIt && bIt.uid != null && String(bIt.uid) === itemUid) {
                bagMatches += 1;
                if (bagMatchIdx < 0) bagMatchIdx = bi;
            }
        }
        if (bagMatches === 0) {
            return { ok: false, reason: 'not_in_bag' };
        }
        if (bagMatches > 1) {
            return { ok: false, reason: 'duplicate_uid' };
        }

        var eqKeys = Object.keys(mercEq);
        for (var ei = 0; ei < eqKeys.length; ei++) {
            var eqIt = mercEq[eqKeys[ei]];
            if (eqIt && eqIt.uid != null && String(eqIt.uid) === itemUid) {
                return { ok: false, reason: 'duplicate_uid' };
            }
        }

        // 模擬轉移並驗證件數與對稱夾強化上限守恆
        var beforeEqArr = eqMapToArray(mercEq);
        var beforeCount = countTotalItems(inv, beforeEqArr);

        var afterInv = inv.slice();
        var picked = afterInv.splice(bagMatchIdx, 1)[0];
        var nextMercEq = Object.assign({}, mercEq);
        var displaced = nextMercEq[slot];
        if (displaced && displaced.id) {
            afterInv.push(displaced);
        }
        nextMercEq[slot] = picked;
        var afterEqArr = eqMapToArray(nextMercEq);
        var afterCount = countTotalItems(afterInv, afterEqArr);

        var bagCore = resolveBagCore();
        if (bagCore && typeof bagCore.verifyTransferConservation === 'function') {
            var cons = bagCore.verifyTransferConservation(inv, beforeEqArr, afterInv, afterEqArr, db, deps.enhanceCapFn);
            if (!cons || !cons.ok) {
                return {
                    ok: false,
                    reason: 'conservation_failed',
                    diffs: cons ? cons.diffs : [],
                    before: { count: beforeCount },
                    after: { count: afterCount }
                };
            }
        } else if (beforeCount !== afterCount) {
            return {
                ok: false,
                reason: 'conservation_failed',
                before: { count: beforeCount },
                after: { count: afterCount }
            };
        }

        return {
            ok: true,
            reason: 'ok',
            slot: slot,
            before: { count: beforeCount },
            after: { count: afterCount }
        };
    }

    // ── 共用帳本與獨立 IndexedDB（打不開時安靜降級只存記憶體） ───────
    var sharedLedger = createSquadLedger();
    var hooksInstalled = false;

    function openLedgerDb() {
        return new Promise(function (resolve) {
            if (typeof indexedDB === 'undefined') { resolve(null); return; }
            try {
                var req = indexedDB.open(IDB_NAME, 1);
                req.onupgradeneeded = function () {
                    var db = req.result;
                    if (!db.objectStoreNames.contains(IDB_STORE)) {
                        db.createObjectStore(IDB_STORE);
                    }
                };
                req.onsuccess = function () { resolve(req.result); };
                req.onerror = function () { resolve(null); };
            } catch (e) {
                resolve(null);
            }
        });
    }

    function persistLedgerToIdb() {
        openLedgerDb().then(function (db) {
            if (!db) return;
            var closed = false;
            var closeDb = function () { if (!closed) { closed = true; try { db.close(); } catch (e) {} } };
            try {
                var tx = db.transaction(IDB_STORE, 'readwrite');
                tx.oncomplete = closeDb;
                tx.onerror = closeDb;
                tx.onabort = closeDb;
                tx.objectStore(IDB_STORE).put(sharedLedger.exportState(), 'ledger_v1');
            } catch (e) {
                closeDb();
            }
        });
    }

    function getLiveContext() {
        try {
            if (typeof player === 'undefined' || !player || !player.cls) {
                return { loaded: false, allies: [], gearInv: [], itemDb: {} };
            }
            var db = (typeof DB !== 'undefined' && DB.items) ? DB.items : {};
            var allies = Array.isArray(player.allies) ? player.allies.filter(function (a) { return !!a; }) : [];
            var gearInv = Array.isArray(player.inv) ? player.inv.filter(function (it) {
                var d = it && db[it.id];
                return d && (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc');
            }) : [];
            return { loaded: true, allies: allies, gearInv: gearInv, itemDb: db };
        } catch (e) {
            return { loaded: false, allies: [], gearInv: [], itemDb: {} };
        }
    }

    function installBrowserHooks() {
        if (hooksInstalled || typeof window === 'undefined' || typeof document === 'undefined') return;
        hooksInstalled = true;

        if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
            root.AFK_TOGGLES.register({
                id: TOGGLE_ID,
                name: '王族傭兵戰術指揮中心',
                desc: '提供 5 套小隊戰術模板、討伐成員戰績帳本與安全換裝前置檢核',
                group: '遊戲玩法',
                def: true
            });
        }

        openLedgerDb().then(function (db) {
            if (!db) return;
            var closed = false;
            var closeDb = function () { if (!closed) { closed = true; try { db.close(); } catch (e) {} } };
            try {
                var tx = db.transaction(IDB_STORE, 'readonly');
                tx.oncomplete = closeDb;
                tx.onerror = closeDb;
                tx.onabort = closeDb;
                var req = tx.objectStore(IDB_STORE).get('ledger_v1');
                req.onsuccess = function () {
                    if (req.result) sharedLedger.importState(req.result);
                };
            } catch (e) {
                closeDb();
            }
        });
    }

    return {
        VALID_TACTICS: VALID_TACTICS,
        TEMPLATE_ORDER: TEMPLATE_ORDER,
        SQUAD_TEMPLATES: SQUAD_TEMPLATES,
        TRANSFER_REASON_LABELS: TRANSFER_REASON_LABELS,
        getActiveTemplateId: getActiveTemplateId,
        setActiveTemplateId: setActiveTemplateId,
        getActiveTemplate: getActiveTemplate,
        createSquadLedger: createSquadLedger,
        validateMercEquipTransfer: validateMercEquipTransfer,
        getLiveContext: getLiveContext,
        installBrowserHooks: installBrowserHooks,
        recordBattleReport: function (report) {
            if (!isEnabled()) return { ok: false, reason: 'disabled' };
            var res = sharedLedger.recordBattleReport(report);
            if (res && res.ok) persistLedgerToIdb();
            return res;
        },
        getLedgerRows: function () { return sharedLedger.getRows(); },
        resetLedger: function () {
            sharedLedger.reset();
            persistLedgerToIdb();
        }
    };
});
