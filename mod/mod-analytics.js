/**
 * mod/mod-analytics.js — v1.8.0 (MOD-03) 跨模式掛機效率分析中心核心引擎
 *
 * - 無 DOM 依賴（UMD：Node 單元測試與瀏覽器共用）
 * - 分組維度：角色名稱 × 地圖 × 規則模式（一般/經典）× 來源模式（線上放置 / 離線模擬 / 2D RPG）× 配裝簽章
 * - 雙時間口徑：純戰鬥時間（combatSec） vs. 含死亡／回城／補給總時間（totalSec）
 * - 雙金幣口徑：淨金幣（goldDrop + goldSold - supplyCost）；未售出估算（unrealizedEstGold）嚴格分離絕不混算
 * - 重載與重播安全：eventId 去重（FIFO 上限 4000 筆）；分鐘桶儲存於記憶體 + 可選獨立 IndexedDB（不佔 localStorage 配額）
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_ANALYTICS = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-analytics] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var MAX_BUCKETS = 600;
    var MAX_SEEN_IDS = 4000;
    var LOW_SAMPLE_MIN_SEC = 300;
    var LOW_SAMPLE_MIN_KILLS = 10;
    var IDB_NAME = 'mod_analytics_db_v1';
    var IDB_STORE = 'state';

    var WINDOW_MS = Object.freeze({
        '1h': 3600 * 1000,
        '24h': 24 * 3600 * 1000,
        '7d': 7 * 24 * 3600 * 1000,
        'all': Infinity
    });

    function toNum(v, dft) {
        var n = Number(v);
        return Number.isFinite(n) ? n : (dft || 0);
    }

    function normalizeGroup(ev) {
        var e = ev || {};
        var roleName = String(e.roleName || '冒險者');
        var mapId = String(e.mapId || e.mapName || 'unknown');
        var mapName = String(e.mapName || e.mapId || '未知區域');
        var ruleMode = e.ruleMode === 'classic' ? 'classic' : 'normal';
        var sourceMode = (e.sourceMode === 'rpg' || e.sourceMode === 'offline') ? e.sourceMode : 'idle';
        var equipSig = String(e.equipSig || 'default');
        var key = [roleName, mapId, ruleMode, sourceMode, equipSig].join('||');
        return {
            key: key,
            roleName: roleName,
            mapId: mapId,
            mapName: mapName,
            ruleMode: ruleMode,
            sourceMode: sourceMode,
            equipSig: equipSig
        };
    }

    function createEmptyStats(meta) {
        return {
            key: meta.key,
            roleName: meta.roleName,
            mapId: meta.mapId,
            mapName: meta.mapName,
            ruleMode: meta.ruleMode,
            sourceMode: meta.sourceMode,
            equipSig: meta.equipSig,
            combatSec: 0,
            totalSec: 0,
            exp: 0,
            kills: 0,
            deaths: 0,
            goldDrop: 0,
            goldSold: 0,
            supplyCost: 0,
            unrealizedEstGold: 0,
            drops: {}
        };
    }

    function mergeDrops(targetDrops, dropsList) {
        if (!Array.isArray(dropsList)) return;
        for (var i = 0; i < dropsList.length; i++) {
            var d = dropsList[i];
            if (!d || (!d.id && !d.name)) continue;
            var did = String(d.id || d.name);
            var cnt = Math.max(0, Math.floor(toNum(d.count != null ? d.count : d.cnt, 1)));
            if (cnt <= 0) continue;
            if (!targetDrops[did]) {
                targetDrops[did] = {
                    id: did,
                    name: String(d.name || d.id),
                    cnt: 0,
                    rare: !!d.rare
                };
            }
            targetDrops[did].cnt += cnt;
            if (d.rare) targetDrops[did].rare = true;
        }
    }

    function addDeltaInto(acc, ev) {
        acc.combatSec += Math.max(0, toNum(ev.combatSec, 0));
        acc.totalSec += Math.max(0, toNum(ev.totalSec, 0));
        acc.exp += Math.max(0, Math.floor(toNum(ev.exp, 0)));
        acc.kills += Math.max(0, Math.floor(toNum(ev.kills, 0)));
        acc.deaths += Math.max(0, Math.floor(toNum(ev.deaths, 0)));
        acc.goldDrop += Math.max(0, Math.floor(toNum(ev.goldDrop, 0)));
        acc.goldSold += Math.max(0, Math.floor(toNum(ev.goldSold, 0)));
        acc.supplyCost += Math.max(0, Math.floor(toNum(ev.supplyCost, 0)));
        if (ev.unrealizedEstGold !== undefined) {
            // 未售出估值只取最新快照，絕不累加進淨金幣
            acc.unrealizedEstGold = Math.max(0, Math.floor(toNum(ev.unrealizedEstGold, 0)));
        }
        if (Array.isArray(ev.drops)) {
            mergeDrops(acc.drops, ev.drops);
        }
    }

    function safeRatePerHour(amount, sec) {
        var s = toNum(sec, 0);
        if (s <= 0) return 0;
        var val = (toNum(amount, 0) / s) * 3600;
        return Number.isFinite(val) ? Math.round(val) : 0;
    }

    function buildSummaryRow(acc) {
        var netGold = acc.goldDrop + acc.goldSold - acc.supplyCost;
        var dropsList = Object.keys(acc.drops).map(function (k) { return acc.drops[k]; });
        dropsList.sort(function (a, b) {
            if (!!a.rare !== !!b.rare) return a.rare ? -1 : 1;
            return b.cnt - a.cnt;
        });
        var lowSample = acc.totalSec < LOW_SAMPLE_MIN_SEC || acc.kills < LOW_SAMPLE_MIN_KILLS;
        return {
            key: acc.key,
            roleName: acc.roleName,
            mapId: acc.mapId,
            mapName: acc.mapName,
            ruleMode: acc.ruleMode,
            sourceMode: acc.sourceMode,
            equipSig: acc.equipSig,
            combatSec: Math.round(acc.combatSec),
            totalSec: Math.round(acc.totalSec),
            exp: acc.exp,
            kills: acc.kills,
            deaths: acc.deaths,
            goldDrop: acc.goldDrop,
            goldSold: acc.goldSold,
            supplyCost: acc.supplyCost,
            netGold: netGold,
            unrealizedEstGold: acc.unrealizedEstGold,
            expPerHrCombat: safeRatePerHour(acc.exp, acc.combatSec),
            expPerHrTotal: safeRatePerHour(acc.exp, acc.totalSec),
            netGoldPerHr: safeRatePerHour(netGold, acc.totalSec),
            killsPerHr: safeRatePerHour(acc.kills, acc.totalSec),
            lowSample: lowSample,
            drops: dropsList
        };
    }

    function escapeCsvCell(v) {
        var s = String(v == null ? '' : v);
        if (/[",\r\n]/.test(s)) {
            return '"' + s.replace(/"/g, '""') + '"';
        }
        return s;
    }

    function exportCsv(rows) {
        var header = ['角色', '地圖', '規則', '來源', '總秒數', '戰鬥秒數', '擊殺', '死亡', '經驗', '經驗/時(總)', '經驗/時(戰)', '掉落金幣', '出售金幣', '補給成本', '淨金幣', '淨金/時', '未售估值(參考)', '樣本狀態', '主要掉落'];
        var lines = [header.map(escapeCsvCell).join(',')];
        var list = Array.isArray(rows) ? rows : [];
        for (var i = 0; i < list.length; i++) {
            var r = list[i];
            var dropTxt = (r.drops || []).slice(0, 6).map(function (d) { return d.name + 'x' + d.cnt; }).join(' / ');
            var line = [
                r.roleName,
                r.mapName,
                r.ruleMode === 'classic' ? '經典' : '一般',
                r.sourceMode,
                r.totalSec,
                r.combatSec,
                r.kills,
                r.deaths,
                r.exp,
                r.expPerHrTotal,
                r.expPerHrCombat,
                r.goldDrop,
                r.goldSold,
                r.supplyCost,
                r.netGold,
                r.netGoldPerHr,
                r.unrealizedEstGold,
                r.lowSample ? '樣本不足' : '充足',
                dropTxt
            ];
            lines.push(line.map(escapeCsvCell).join(','));
        }
        return '\uFEFF' + lines.join('\r\n');
    }

    function createEfficiencyTracker(options) {
        var opts = options || {};
        var nowFn = typeof opts.nowFn === 'function' ? opts.nowFn : function () { return Date.now(); };
        var buckets = [];
        var bucketIndex = new Map();
        var seenIds = [];
        var seenSet = new Set();
        var latestUnrealizedByGroup = new Map();

        function markEventIdOnce(eventId) {
            if (eventId === undefined || eventId === null || eventId === '') return true;
            var id = String(eventId);
            if (seenSet.has(id)) return false;
            seenSet.add(id);
            seenIds.push(id);
            while (seenIds.length > MAX_SEEN_IDS) {
                var oldest = seenIds.shift();
                seenSet.delete(oldest);
            }
            return true;
        }

        function getOrCreateBucket(minuteTs) {
            var b = bucketIndex.get(minuteTs);
            if (b) return b;
            b = { minuteTs: minuteTs, groups: {} };
            buckets.push(b);
            bucketIndex.set(minuteTs, b);
            if (buckets.length > MAX_BUCKETS) {
                buckets.sort(function (a, c) { return a.minuteTs - c.minuteTs; });
                while (buckets.length > MAX_BUCKETS) {
                    var dropped = buckets.shift();
                    bucketIndex.delete(dropped.minuteTs);
                }
            }
            return b;
        }

        function recordEvent(ev) {
            if (!ev || typeof ev !== 'object') return { ok: false, reason: 'invalid_event' };
            if (!markEventIdOnce(ev.eventId)) {
                return { ok: false, reason: 'duplicate_event' };
            }
            var ts = toNum(ev.ts, nowFn());
            var minuteTs = Math.floor(ts / 60000) * 60000;
            var meta = normalizeGroup(ev);
            var bucket = getOrCreateBucket(minuteTs);
            if (!bucket.groups[meta.key]) {
                bucket.groups[meta.key] = createEmptyStats(meta);
            }
            addDeltaInto(bucket.groups[meta.key], ev);
            if (ev.unrealizedEstGold !== undefined) {
                latestUnrealizedByGroup.set(meta.key, Math.max(0, Math.floor(toNum(ev.unrealizedEstGold, 0))));
            }
            return { ok: true, groupKey: meta.key, minuteTs: minuteTs };
        }

        function recordTick(tick) {
            return recordEvent(Object.assign({ kills: 0, exp: 0 }, tick || {}));
        }

        function summarize(query) {
            var q = query || {};
            var windowKey = WINDOW_MS[q.windowKey] !== undefined ? q.windowKey : '24h';
            var spanMs = WINDOW_MS[windowKey];
            var nowMs = toNum(q.nowMs, nowFn());
            var minMinuteTs = Number.isFinite(spanMs) ? (Math.floor((nowMs - spanMs) / 60000) * 60000) : -Infinity;
            // 'field'＝放置＋離線（不含 2D），給「累計戰利」這類總量用
            var filterMode = q.sourceMode && q.sourceMode !== 'all' ? q.sourceMode : null;
            var filterRole = q.roleName ? String(q.roleName) : null;

            var merged = {};
            for (var i = 0; i < buckets.length; i++) {
                var b = buckets[i];
                if (b.minuteTs < minMinuteTs) continue;
                var gKeys = Object.keys(b.groups);
                for (var j = 0; j < gKeys.length; j++) {
                    var g = b.groups[gKeys[j]];
                    if (filterMode === 'field' ? g.sourceMode === 'rpg' : (filterMode && g.sourceMode !== filterMode)) continue;
                    if (filterRole && g.roleName !== filterRole) continue;
                    if (!merged[g.key]) merged[g.key] = createEmptyStats(g);
                    addDeltaInto(merged[g.key], g);
                    var dropKeys = Object.keys(g.drops);
                    for (var dk = 0; dk < dropKeys.length; dk++) {
                        var dp = g.drops[dropKeys[dk]];
                        mergeDrops(merged[g.key].drops, [dp]);
                    }
                    if (latestUnrealizedByGroup.has(g.key)) {
                        merged[g.key].unrealizedEstGold = latestUnrealizedByGroup.get(g.key);
                    }
                }
            }

            var rows = Object.keys(merged).map(function (k) { return buildSummaryRow(merged[k]); });
            rows.sort(function (a, b) {
                if (b.exp !== a.exp) return b.exp - a.exp;
                return b.totalSec - a.totalSec;
            });

            var totAcc = createEmptyStats({
                key: 'ALL', roleName: '全體', mapId: 'all', mapName: '全區域',
                ruleMode: 'normal', sourceMode: filterMode || 'all', equipSig: 'all'
            });
            for (var r = 0; r < rows.length; r++) {
                var row = rows[r];
                totAcc.combatSec += row.combatSec;
                totAcc.totalSec += row.totalSec;
                totAcc.exp += row.exp;
                totAcc.kills += row.kills;
                totAcc.deaths += row.deaths;
                totAcc.goldDrop += row.goldDrop;
                totAcc.goldSold += row.goldSold;
                totAcc.supplyCost += row.supplyCost;
                totAcc.unrealizedEstGold += row.unrealizedEstGold;
                mergeDrops(totAcc.drops, row.drops);
            }
            return {
                windowKey: windowKey,
                sourceMode: filterMode || 'all',
                totals: buildSummaryRow(totAcc),
                rows: rows
            };
        }

        function exportState() {
            return {
                version: 1,
                buckets: buckets,
                seenIds: seenIds.slice(-1000)
            };
        }

        function importState(payload) {
            if (!payload || !Array.isArray(payload.buckets)) return false;
            buckets = payload.buckets.slice(-MAX_BUCKETS);
            bucketIndex.clear();
            for (var i = 0; i < buckets.length; i++) {
                bucketIndex.set(buckets[i].minuteTs, buckets[i]);
            }
            seenIds = Array.isArray(payload.seenIds) ? payload.seenIds.slice(-MAX_SEEN_IDS) : [];
            seenSet = new Set(seenIds);
            return true;
        }

        function reset() {
            buckets = [];
            bucketIndex.clear();
            seenIds = [];
            seenSet.clear();
            latestUnrealizedByGroup.clear();
        }

        return {
            recordEvent: recordEvent,
            recordTick: recordTick,
            summarize: summarize,
            exportState: exportState,
            importState: importState,
            reset: reset
        };
    }

    // ── 獨立 IndexedDB 持久化（絕不佔 localStorage；不支援或失敗時安靜降級為記憶體）──
    function openAnalyticsDb() {
        return new Promise(function (resolve) {
            try {
                if (typeof indexedDB === 'undefined' || !indexedDB) { resolve(null); return; }
                var req = indexedDB.open(IDB_NAME, 1);
                req.onupgradeneeded = function () {
                    try {
                        var db = req.result;
                        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
                    } catch (e) {}
                };
                req.onsuccess = function () { resolve(req.result); };
                req.onerror = function () { resolve(null); };
            } catch (e) {
                resolve(null);
            }
        });
    }

    var sharedTracker = createEfficiencyTracker();
    var hooksInstalled = false;
    var saveDirty = false;

    function persistToIdb() {
        if (!saveDirty) return;
        saveDirty = false;
        openAnalyticsDb().then(function (db) {
            if (!db) return;
            var closed = false;
            var closeDb = function () { if (!closed) { closed = true; try { db.close(); } catch (e) {} } };
            try {
                var tx = db.transaction(IDB_STORE, 'readwrite');
                tx.oncomplete = closeDb;
                tx.onerror = closeDb;
                tx.onabort = closeDb;
                tx.objectStore(IDB_STORE).put(sharedTracker.exportState(), 'tracker_v1');
            } catch (e) {
                closeDb();
            }
        });
    }

    // 離線結算幾秒內補完幾小時收益，不可算進線上掛機的每小時效率
    function liveSource() {
        var afk = root.__afk;
        return afk && typeof afk.busy === 'function' && afk.busy() ? 'offline' : 'idle';
    }

    function buildLiveCtx() {
        try {
            if (typeof player === 'undefined' || !player || !player.cls) return null;
            var curMapId = (typeof mapState !== 'undefined' && mapState && mapState.current) ? String(mapState.current) : 'town_ti';
            var mapTitle = curMapId;
            if (typeof DB !== 'undefined' && DB.maps && DB.maps[curMapId] && DB.maps[curMapId].n) {
                mapTitle = DB.maps[curMapId].n;
            }
            var wpnId = (player.eq && player.eq.wpn && player.eq.wpn.id) ? player.eq.wpn.id : 'unarmed';
            var wpnEn = (player.eq && player.eq.wpn && player.eq.wpn.en) ? player.eq.wpn.en : 0;
            return {
                roleName: player.name || player.cls || '冒險者',
                mapId: curMapId,
                mapName: mapTitle,
                ruleMode: player.classicMode ? 'classic' : 'normal',
                equipSig: wpnId + '+' + wpnEn
            };
        } catch (e) {
            return null;
        }
    }

    if (typeof window !== 'undefined' && root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
        root.AFK_TOGGLES.register({
            id: 'mod_analytics',
            name: '掛機效率分析中心',
            group: '遊戲介面',
            def: true,
            desc: '跨放置／離線／2D RPG 統計每小時經驗、淨金幣與指定掉寶'
        });
    }

    function installBrowserHooks() {
        if (hooksInstalled || typeof window === 'undefined') return;
        hooksInstalled = true;

        function isOn() {
            return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled('mod_analytics');
        }

        // 啟動時從 IndexedDB 載入先前分析桶
        openAnalyticsDb().then(function (db) {
            if (!db) return;
            var closed = false;
            var closeDb = function () { if (!closed) { closed = true; try { db.close(); } catch (e) {} } };
            try {
                var tx = db.transaction(IDB_STORE, 'readonly');
                tx.oncomplete = closeDb;
                tx.onerror = closeDb;
                tx.onabort = closeDb;
                var req = tx.objectStore(IDB_STORE).get('tracker_v1');
                req.onsuccess = function () {
                    if (req.result) sharedTracker.importState(req.result);
                };
            } catch (e) {
                closeDb();
            }
        });

        // 1. 包裝擊殺追蹤（idle）
        if (typeof window.auditTrackKill === 'function' && !window.auditTrackKill.__modAnalytics) {
            var origKill = window.auditTrackKill;
            window.auditTrackKill = function (mob) {
                var res = origKill.apply(this, arguments);
                try {
                    if (isOn() && mob) {
                        var ctx = buildLiveCtx();
                        if (ctx) {
                            var expGain = Math.max(0, Math.floor(toNum(mob.exp, 0)));
                            var goldMid = Math.floor((toNum(mob.goldMin, 0) + toNum(mob.goldMax, 0)) / 2);
                            sharedTracker.recordEvent(Object.assign({}, ctx, {
                                sourceMode: liveSource(),
                                kills: 1,
                                exp: expGain,
                                goldDrop: Math.max(0, goldMid)
                            }));
                            saveDirty = true;
                        }
                    }
                } catch (e) {}
                return res;
            };
            window.auditTrackKill.__modAnalytics = true;
        }

        // 2. 包裝獲得物品追蹤
        if (typeof window.auditTrackGain === 'function' && !window.auditTrackGain.__modAnalytics) {
            var origGain = window.auditTrackGain;
            window.auditTrackGain = function (itemRes) {
                var res = origGain.apply(this, arguments);
                try {
                    if (isOn() && itemRes && itemRes.id && typeof DB !== 'undefined' && DB.items && DB.items[itemRes.id]) {
                        var ctx = buildLiveCtx();
                        var def = DB.items[itemRes.id];
                        if (ctx && def) {
                            var rare = !!(def.rare || def.relic || def.legend || (def.c && /yellow|purple|amber|legend|relic/.test(def.c)));
                            sharedTracker.recordEvent(Object.assign({}, ctx, {
                                sourceMode: liveSource(),
                                drops: [{ id: itemRes.id, name: def.n || itemRes.id, count: Number(itemRes.cnt) || 1, rare: rare }]
                            }));
                            saveDirty = true;
                        }
                    }
                } catch (e) {}
                return res;
            };
            window.auditTrackGain.__modAnalytics = true;
        }

        // 3. 包裝商店賣出與買入（追蹤已實現售出金幣與補給花費）
        if (typeof window.sellItem === 'function' && !window.sellItem.__modAnalytics) {
            var origSell = window.sellItem;
            window.sellItem = function (uid, count, unitPrice) {
                var ctx = buildLiveCtx();
                var goldBefore = (typeof player !== 'undefined' && player) ? toNum(player.gold, 0) : 0;
                var res = origSell.apply(this, arguments);
                try {
                    if (isOn() && ctx && typeof player !== 'undefined' && player) {
                        var delta = Math.max(0, toNum(player.gold, 0) - goldBefore);
                        if (delta > 0) {
                            sharedTracker.recordEvent(Object.assign({}, ctx, { sourceMode: liveSource(), goldSold: delta }));
                            saveDirty = true;
                        }
                    }
                } catch (e) {}
                return res;
            };
            window.sellItem.__modAnalytics = true;
        }

        if (typeof window.buyItem === 'function' && !window.buyItem.__modAnalytics) {
            var origBuy = window.buyItem;
            window.buyItem = function () {
                var ctx = buildLiveCtx();
                var goldBefore = (typeof player !== 'undefined' && player) ? toNum(player.gold, 0) : 0;
                var res = origBuy.apply(this, arguments);
                try {
                    if (isOn() && ctx && typeof player !== 'undefined' && player) {
                        var spent = Math.max(0, goldBefore - toNum(player.gold, 0));
                        if (spent > 0) {
                            sharedTracker.recordEvent(Object.assign({}, ctx, { sourceMode: liveSource(), supplyCost: spent }));
                            saveDirty = true;
                        }
                    }
                } catch (e) {}
                return res;
            };
            window.buyItem.__modAnalytics = true;
        }

        // 4. 輕量 1 秒線上掛機節拍（RPG 開啟期間改由 RPG 場景各自回報，絕不雙重累加）
        var prevDead = false;
        var tickSeq = 0;
        var settledSeen = 0;
        setInterval(function () {
            if (!isOn()) return;
            var rpgOpen = !!(root.MOD_RPG && (typeof root.MOD_RPG.isOpen === 'function'
                ? root.MOD_RPG.isOpen()
                : (typeof root.MOD_RPG.getState === 'function' && root.MOD_RPG.getState().open)));
            if (rpgOpen || liveSource() === 'offline') return;
            var ctx = buildLiveCtx();
            if (!ctx) { prevDead = false; return; }
            var settled = Number(root.__afk && root.__afk.settledSec) || 0;
            if (settled > settledSeen) {
                sharedTracker.recordTick(Object.assign({}, ctx, { sourceMode: 'offline', totalSec: settled - settledSeen, combatSec: settled - settledSeen }));
                settledSeen = settled;
            }
            var inTown = ctx.mapId.indexOf('town_') === 0;
            var isDeadNow = !!(typeof player !== 'undefined' && player && player.dead);
            var deathEdge = isDeadNow && !prevDead ? 1 : 0;
            prevDead = isDeadNow;
            sharedTracker.recordTick(Object.assign({}, ctx, {
                sourceMode: 'idle',
                totalSec: 1,
                combatSec: (!inTown && !isDeadNow) ? 1 : 0,
                deaths: deathEdge
            }));
            tickSeq++;
            if (tickSeq % 15 === 0) {
                saveDirty = true;
                persistToIdb();
            }
        }, 1000);
    }

    return {
        createEfficiencyTracker: createEfficiencyTracker,
        exportCsv: exportCsv,
        installBrowserHooks: installBrowserHooks,
        recordEvent: function (ev) {
            var r = sharedTracker.recordEvent(ev);
            if (r && r.ok) saveDirty = true;
            return r;
        },
        recordTick: function (tick) {
            var r = sharedTracker.recordTick(tick);
            if (r && r.ok) saveDirty = true;
            return r;
        },
        summarize: function (q) { return sharedTracker.summarize(q); },
        exportState: function () { return sharedTracker.exportState(); },
        importState: function (payload) {
            var ok = sharedTracker.importState(payload);
            if (ok) {
                saveDirty = true;
                persistToIdb();
            }
            return ok;
        },
        reset: function () {
            sharedTracker.reset();
            saveDirty = true;
            persistToIdb();
        }
    };
});
