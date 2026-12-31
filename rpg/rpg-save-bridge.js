/**
 * rpg/rpg-save-bridge.js — v0.4 RPG-03 雙模式正式進度單一權威結算橋接層
 *
 * 對應規格：MOD_PLAN.md §5 (RPG-03), §7.3 & ARCHITECTURE.md §4.3
 * - 預設維持隔離「測試副本（sandbox）」模式；唯有明確啟用 liveSync 且本分頁持有活躍寫入鎖時才寫回正式角色
 * - 寫回前自動透過 MOD_SNAPSHOTS 建立 IndexedDB 安全快照
 * - 所有擊殺收益（經驗、金幣、掉落物）均以 killEventId 去重並走核心 gainItem / checkLevelUp / saveGame 單一管線
 * - 結算與切換模式時同步推進 afk_ts_<slot>（window.__afk.stamp），徹底杜絕「RPG 玩完再補發一次離線收益」
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_SAVE_BRIDGE = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-save-bridge] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    // 已成功入帳的連戰獎勵，依執行環境分開記：重新進場會換一個橋接，去重要跨橋接有效
    var rushCommittedByRuntime = new WeakMap();
    var toiCommittedByRuntime = new WeakMap();

    function rushCommittedSet(runtime) {
        if (!rushCommittedByRuntime.has(runtime)) rushCommittedByRuntime.set(runtime, new Set());
        return rushCommittedByRuntime.get(runtime);
    }

    function toiCommittedSet(runtime) {
        if (!toiCommittedByRuntime.has(runtime)) toiCommittedByRuntime.set(runtime, new Set());
        return toiCommittedByRuntime.get(runtime);
    }

    function createSaveBridge(deps) {
        deps = deps || {};
        var runtime = deps.runtime !== undefined ? deps.runtime : root.MOD_RUNTIME;
        var snapshots = deps.snapshots !== undefined ? deps.snapshots : root.MOD_SNAPSHOTS;
        var getLivePlayer = deps.getLivePlayer || function () {
            try { return (typeof player !== 'undefined' && player && player.cls) ? player : null; }
            catch (e) { return null; }
        };
        var callGainItem = deps.gainItem || function (id, cnt, silent, blessRate) {
            try {
                if (typeof gainItem === 'function') {
                    return gainItem(id, cnt, silent, false, false, false, null, blessRate !== undefined ? blessRate : null);
                }
            } catch (e) {}
            return false;
        };
        var callCheckLevelUp = deps.checkLevelUp || function () {
            try {
                if (typeof checkLvUp === 'function') return checkLvUp();
                if (typeof checkLevelUp === 'function') return checkLevelUp();
            } catch (e) {}
        };
        var callSaveGame = deps.saveGame || function () {
            try { if (typeof saveGame === 'function') return saveGame(); }
            catch (e) {}
            return false;
        };
        var callUpdateUI = deps.updateUI || function () {
            try { if (typeof updateUI === 'function') return updateUI(); }
            catch (e) {}
        };
        var callStampOffline = deps.stampOffline || function () {
            try {
                if (root.__afk && typeof root.__afk.stamp === 'function') {
                    root.__afk.stamp();
                    return true;
                }
            } catch (e) {}
            return false;
        };
        var nowFn = deps.now || function () { return Date.now(); };
        // 載入順序不保證，每次用到才解析
        function getItemTransactionRunner() {
            if (deps.runItemTransaction !== undefined) return deps.runItemTransaction;
            return typeof runItemTransaction === 'function' ? runItemTransaction : null;
        }
        function getBossHallApi() {
            if (deps.bossHall) return deps.bossHall;
            if (root.MOD_BOSS_HALL) return root.MOD_BOSS_HALL;
            try { return typeof require === 'function' ? require('./rpg-boss-hall.js') : null; } catch (e) { return null; }
        }
        function getDbItems() {
            if (typeof DB !== 'undefined' && DB && DB.items) return DB.items;
            return (root.DB && root.DB.items) || null;
        }

        var bridgeState = {
            liveSyncEnabled: false,
            committedEvents: new Set(),
            totalSyncedKills: 0,
            totalSyncedGold: 0,
            totalSyncedExp: 0,
            totalSyncedDrops: 0,
            lastFlushAt: 0,
            dirty: false,
            lastSnapshotId: null
        };

        var COMMITTED_EVENTS_MAX = 2000;

        function isSandboxActiveNow() {
            try {
                var sb = deps.sandboxRules || (typeof root !== 'undefined' ? root.MOD_SANDBOX_RULES : null);
                return !!(sb && typeof sb.isActive === 'function' && sb.isActive());
            } catch (e) {
                return false;
            }
        }

        function checkWriterGate() {
            if (!runtime) return { ok: true };
            if (typeof runtime.canWriteNow === 'function') {
                var cw = runtime.canWriteNow();
                if (!cw || !cw.ok) return { ok: false, reason: (cw && cw.reason) || 'not_active_writer' };
            }
            var st = runtime.getStatus();
            if (!st.isWriter || !st.epochCurrent) return { ok: false, reason: 'not_active_writer' };
            return { ok: true, status: st };
        }

        function canEnterLive() {
            if (isSandboxActiveNow()) return { ok: false, reason: 'sandbox_active' };
            var wg = checkWriterGate();
            if (!wg.ok) return { ok: false, reason: wg.reason };
            if (wg.status && wg.status.mode !== 'RPG') return { ok: false, reason: 'mode_not_rpg' };
            var lp = getLivePlayer();
            if (!lp || !lp.cls) return { ok: false, reason: 'no_loaded_character' };
            if (lp.dead) return { ok: false, reason: 'live_player_dead' };
            return { ok: true, player: lp };
        }

        function canWriteLive() {
            if (isSandboxActiveNow()) return { ok: false, reason: 'sandbox_active' };
            if (!bridgeState.liveSyncEnabled) return { ok: false, reason: 'sandbox_mode' };
            var wg = checkWriterGate();
            if (!wg.ok) return { ok: false, reason: wg.reason };
            if (wg.status && wg.status.mode !== 'RPG') return { ok: false, reason: 'mode_not_rpg' };
            var lp = getLivePlayer();
            if (!lp || !lp.cls) return { ok: false, reason: 'no_loaded_character' };
            if (lp.dead) return { ok: false, reason: 'live_player_dead' };
            return { ok: true, player: lp };
        }

        /**
         * 啟用雙模式正式進度互通（自動先建立 IndexedDB 保護快照）
         */
        async function enableLiveSync(opts) {
            opts = opts || {};
            if (isSandboxActiveNow()) {
                return { ok: false, reason: 'sandbox_active' };
            }
            var lp = getLivePlayer();
            if (!lp || !lp.cls) {
                return { ok: false, reason: 'no_loaded_character' };
            }
            var wg = checkWriterGate();
            if (!wg.ok) {
                return { ok: false, reason: wg.reason };
            }
            if (!opts.skipSnapshot && snapshots && typeof snapshots.createSnapshot === 'function') {
                try {
                    var snap = await snapshots.createSnapshot('進入 RPG 正式互通前自動備份');
                    if (!snap || snap.ok === false) {
                        return { ok: false, reason: (snap && snap.reason) || 'snapshot_failed' };
                    }
                    bridgeState.lastSnapshotId = snap.id || null;
                } catch (e) {
                    return { ok: false, reason: 'snapshot_failed' };
                }
            }
            // P1-A：非同步快照等待期間可能發生失鎖／切入沙盒／角色陣亡，落鎖開啟互通前必須二次驗權！
            if (isSandboxActiveNow()) {
                return { ok: false, reason: 'sandbox_active' };
            }
            var lpAfter = getLivePlayer();
            if (!lpAfter || !lpAfter.cls) {
                return { ok: false, reason: 'no_loaded_character' };
            }
            if (lpAfter.dead) {
                return { ok: false, reason: 'live_player_dead' };
            }
            var wgAfter = checkWriterGate();
            if (!wgAfter.ok) {
                return { ok: false, reason: wgAfter.reason };
            }
            bridgeState.liveSyncEnabled = true;
            callStampOffline();
            return { ok: true, snapshotId: bridgeState.lastSnapshotId, roleName: lpAfter.name || '未命名', roleLv: lpAfter.lv || 1 };
        }

        function disableLiveSync() {
            if (bridgeState.dirty) flushToDisk(true);
            bridgeState.liveSyncEnabled = false;
            return { ok: true };
        }

        /**
         * 單一權威結算：把一筆已完成去重的 RPG 擊殺收益寫入正式角色
         */
        function commitKillEvent(ev) {
            if (!ev || !ev.killEventId) return { ok: false, reason: 'missing_kill_event_id' };
            var gate = canWriteLive();
            if (!gate.ok) return { ok: false, reason: gate.reason };

            var eid = String(ev.killEventId);
            if (bridgeState.committedEvents.has(eid)) {
                return { ok: false, reason: 'already_committed' };
            }
            var lp = gate.player;
            var expGain = Math.max(0, Math.floor(Number(ev.exp) || 0));
            var goldGain = Math.max(0, Math.floor(Number(ev.gold) || 0));
            var drops = Array.isArray(ev.drops) ? ev.drops : [];
            var sigil = resolveSigilGrant(ev);
            var sigilTotal = 0;

            // P0-A：頭目／印記強制落盤前做完整角色快照（含升級可能改動之 statPts/hp/mhp/mp/mmp/inv/modBossSigils），失敗即原地 100% 還原
            // 且 mustPersistNow 情境改為「落盤成功後」才呼叫不可撤銷的 runtime.claimEventOnce，避免存檔失敗後永久無法重試補領
            var mustPersistNow = !!(sigil || ev.boss || ev.isBoss);
            var runtimeCommitted = runtime ? rushCommittedSet(runtime) : null;
            if (runtimeCommitted && runtimeCommitted.has('bridge:' + eid)) {
                return { ok: false, reason: 'duplicate_runtime_bridge' };
            }
            if (!mustPersistNow && runtime && typeof runtime.claimEventOnce === 'function') {
                // 非強制落盤一般怪：維持即時過一道 epoch + 去重檢查
                if (!runtime.claimEventOnce('bridge:' + eid)) {
                    return { ok: false, reason: 'duplicate_runtime_bridge' };
                }
            }
            var snapPlayerFull = null;
            if (mustPersistNow) {
                try { snapPlayerFull = JSON.parse(JSON.stringify(lp)); } catch (eSnapP) { snapPlayerFull = null; }
            }
            var snapExp = lp.exp;
            var snapGold = lp.gold;
            var snapLv = lp.lv;
            var snapInv = (!snapPlayerFull && mustPersistNow && Array.isArray(lp.inv)) ? JSON.parse(JSON.stringify(lp.inv)) : null;
            var snapHadSigilObj = !!(lp.modBossSigils && typeof lp.modBossSigils === 'object');
            var snapSigilPrev = (sigil && snapHadSigilObj && lp.modBossSigils.counts && Object.prototype.hasOwnProperty.call(lp.modBossSigils.counts, sigil.bossId))
                ? lp.modBossSigils.counts[sigil.bossId]
                : undefined;
            var snapDropsAdded = 0;

            // 設定擊殺上下文（同時透過 _setLootMobInfo 寫入核心頂層 let _lootMobInfo，並兼寫 root._lootMobInfo 相容測試環境），finally 必清除
            var prevLootCtx = (typeof root !== 'undefined' && typeof root._getLootMobInfo === 'function')
                ? root._getLootMobInfo()
                : (typeof root._lootMobInfo !== 'undefined' ? root._lootMobInfo : undefined);
            var lootMobObj = {
                n: ev.mobName || '',
                name: ev.mobName || '',
                lv: Number(ev.mobLv) || 0,
                boss: !!(ev.boss || ev.isBoss)
            };
            var dbRef = (typeof DB !== 'undefined' && DB && DB.items) ? DB : ((typeof root !== 'undefined' && root.DB && root.DB.items) ? root.DB : null);
            try {
                if (typeof root !== 'undefined') {
                    if (typeof root._setLootMobInfo === 'function') root._setLootMobInfo(lootMobObj);
                    root._lootMobInfo = lootMobObj;
                }
                lp.exp = (Number(lp.exp) || 0) + expGain;
                lp.gold = (Number(lp.gold) || 0) + goldGain;
                callCheckLevelUp();

                for (var i = 0; i < drops.length; i++) {
                    var dr = drops[i];
                    if (dr && dr.id && (Number(dr.count) || 1) > 0) {
                        if (dbRef && !dbRef.items[dr.id]) continue;
                        // 透過 gainItem 第 8 參數 blessRate 指定 1/0，寫入原版 bless 欄位且避免與戰鬥引擎重複擲 10% 祝福
                        var explicitBless = (ev.boss || ev.isBoss) ? (dr.blessed ? 1 : 0) : null;
                        var gainedObj = callGainItem(dr.id, Number(dr.count) || 1, true, explicitBless);
                        if (gainedObj && typeof gainedObj === 'object' && gainedObj.bless && !dr.blessed) {
                            dr.blessed = true;
                        }
                        var cntAdd = (Number(dr.count) || 1);
                        bridgeState.totalSyncedDrops += cntAdd;
                        snapDropsAdded += cntAdd;
                    }
                }
                // 同步執行原版怪物卡片掉落擲骰（普/銀/金卡，不佔原有掉寶，自動登錄或進背包）
                if (!ev.noLoot && ev.mobName) {
                    var rollCardsFn = (typeof rollCardDrops === 'function') ? rollCardDrops : ((typeof root !== 'undefined' && typeof root.rollCardDrops === 'function') ? root.rollCardDrops : null);
                    if (rollCardsFn) {
                        try { rollCardsFn({ n: ev.mobName, lv: Number(ev.mobLv) || 0, boss: !!(ev.boss || ev.isBoss) }); } catch (eCard) {}
                    }
                }
            } finally {
                if (typeof root !== 'undefined') {
                    if (typeof root._setLootMobInfo === 'function') root._setLootMobInfo(prevLootCtx || null);
                    if (prevLootCtx === undefined) delete root._lootMobInfo;
                    else root._lootMobInfo = prevLootCtx;
                }
            }

            if (sigil) {
                var sigilCounts = ensureSigilStore(lp).counts;
                sigilTotal = sigilCountOf(sigilCounts, sigil.bossId) + sigil.count;
                sigilCounts[sigil.bossId] = sigilTotal;
            }

            bridgeState.dirty = true;
            var hasRare = drops.some(function (d) {
                return d && (d.rarity === 'rare' || d.rarity === 'epic' || d.rarity === 'legendary' || d.blessed || d.isPity || d.isPanacea);
            });
            var now = nowFn();
            if (mustPersistNow) {
                // 頭目／印記強制落盤並檢查結果：存檔失敗就原地完整還原整個角色物件（含跨級 statPts/hp/mp 等），絕不殘留任何副作用
                if (!flushToDisk(true)) {
                    if (snapPlayerFull && typeof snapPlayerFull === 'object') {
                        var curKeys = Object.keys(lp);
                        for (var rk = 0; rk < curKeys.length; rk++) {
                            if (!Object.prototype.hasOwnProperty.call(snapPlayerFull, curKeys[rk])) {
                                delete lp[curKeys[rk]];
                            }
                        }
                        var oldKeys = Object.keys(snapPlayerFull);
                        for (var ok2 = 0; ok2 < oldKeys.length; ok2++) {
                            lp[oldKeys[ok2]] = snapPlayerFull[oldKeys[ok2]];
                        }
                        try {
                            if (typeof recomputeStats === 'function') recomputeStats();
                            else if (typeof root !== 'undefined' && typeof root.recomputeStats === 'function') root.recomputeStats();
                        } catch (eRec) {}
                    } else {
                        lp.exp = snapExp;
                        lp.gold = snapGold;
                        lp.lv = snapLv;
                        if (snapInv) lp.inv = snapInv;
                        if (sigil && lp.modBossSigils && lp.modBossSigils.counts) {
                            if (snapSigilPrev === undefined) delete lp.modBossSigils.counts[sigil.bossId];
                            else lp.modBossSigils.counts[sigil.bossId] = snapSigilPrev;
                        }
                    }
                    bridgeState.totalSyncedDrops = Math.max(0, bridgeState.totalSyncedDrops - snapDropsAdded);
                    bridgeState.dirty = false;
                    return { ok: false, reason: 'save_failed', killEventId: eid };
                }
            } else if (hasRare || now - bridgeState.lastFlushAt >= 15000) {
                flushToDisk(false);
            }

            bridgeState.committedEvents.add(eid);
            if (runtimeCommitted) runtimeCommitted.add('bridge:' + eid);
            if (mustPersistNow && runtime && typeof runtime.claimEventOnce === 'function') {
                runtime.claimEventOnce('bridge:' + eid);
            }
            if (bridgeState.committedEvents.size > COMMITTED_EVENTS_MAX) {
                var oldestKey = bridgeState.committedEvents.values().next().value;
                if (oldestKey !== undefined) bridgeState.committedEvents.delete(oldestKey);
            }
            bridgeState.totalSyncedKills += 1;
            bridgeState.totalSyncedExp += expGain;
            bridgeState.totalSyncedGold += goldGain;

            // 同步推進離線錨點，防止切回/關頁補發雙重離線收益
            callStampOffline();
            if (root.MOD_ANALYTICS && typeof root.MOD_ANALYTICS.recordEvent === 'function') {
                root.MOD_ANALYTICS.recordEvent({
                    sourceMode: 'rpg',
                    eventId: eid,
                    roleName: lp.name || '未命名',
                    mapId: ev.mapId || 'rpg',
                    mapName: ev.mapName || '2D RPG',
                    ruleMode: lp.classicMode ? 'classic' : 'normal',
                    exp: expGain,
                    goldDrop: goldGain,
                    kills: 1,
                    drops: drops
                });
            }

            return {
                ok: true,
                killEventId: eid,
                exp: expGain,
                gold: goldGain,
                drops: drops.length,
                sigilsGranted: sigil ? sigil.count : 0,
                sigilBossId: sigil ? sigil.bossId : null,
                sigilTotal: sigilTotal
            };
        }

        // ---- 討伐印記（lp.modBossSigils，隨角色存檔走） ----

        function sigilCountOf(counts, bossId) {
            return Math.max(0, Math.floor(Number(counts[bossId]) || 0));
        }

        function ensureSigilStore(lp) {
            var isObj = function (v) { return !!v && typeof v === 'object' && !Array.isArray(v); };
            if (!isObj(lp.modBossSigils)) lp.modBossSigils = { counts: {}, exchanged: {}, migrated: false };
            if (!isObj(lp.modBossSigils.counts)) lp.modBossSigils.counts = {};
            if (!isObj(lp.modBossSigils.exchanged)) lp.modBossSigils.exchanged = {};
            return lp.modBossSigils;
        }

        function resolveSigilGrant(ev) {
            var g = ev.sigilGrant;
            if (!g || ev.noLoot || !(ev.boss || ev.isBoss)) return null;
            var hall = getBossHallApi();
            var count = Math.floor(Number(g.count));
            if (!hall || hall.BOSS_ORDER.indexOf(g.bossId) < 0 || !Number.isSafeInteger(count) || count <= 0) return null;
            return { bossId: g.bossId, count: count };
        }

        // 印記操作在選王介面就能做，所以只問沙盒、寫入鎖與角色，不要求已開啟正式互通
        function canWriteRole() {
            if (isSandboxActiveNow()) return { ok: false, reason: 'sandbox_active' };
            var wg = checkWriterGate();
            if (!wg.ok) return { ok: false, reason: wg.reason };
            var lp = getLivePlayer();
            if (!lp || !lp.cls) return { ok: false, reason: 'no_loaded_character' };
            return { ok: true, player: lp };
        }

        /**
         * 印記上線前的英雄通關一次性補發；沒存成功就整筆還原，下次再補
         */
        function backfillLegacySigils(ledger) {
            var gate = canWriteRole();
            if (!gate.ok) return { ok: false, reason: gate.reason };
            var hall = getBossHallApi();
            if (!hall) return { ok: false, reason: 'boss_hall_unavailable' };
            var lp = gate.player;
            var ledgerState = ledger && typeof ledger.getState === 'function' ? ledger.getState() : ledger;
            // 沒讀到帳本時不可標記成已補發，否則這個角色永遠領不到
            if (!ledgerState || !ledgerState.bosses) return { ok: false, reason: 'no_ledger' };
            var plan = hall.computeLegacySigilBackfill(ledgerState, lp);
            if (!plan.needed) return { ok: true, total: 0, grants: {}, alreadyMigrated: true };

            var before = lp.modBossSigils ? JSON.stringify(lp.modBossSigils) : null;
            var store = ensureSigilStore(lp);
            Object.keys(plan.grants).forEach(function (bid) {
                store.counts[bid] = sigilCountOf(store.counts, bid) + plan.grants[bid];
            });
            store.migrated = true;
            callStampOffline();
            if (!callSaveGame()) {
                if (before === null) delete lp.modBossSigils;
                else lp.modBossSigils = JSON.parse(before);
                return { ok: false, reason: 'save_failed' };
            }
            callUpdateUI();
            return { ok: true, total: plan.total, grants: plan.grants, alreadyMigrated: false };
        }

        /**
         * 連戰全通加發的多王印記（同步）。同一場 runId 只發一次；沒存成功就整筆還原，之後可以再領。
         * 存檔成功後才登記去重：執行環境的登記無法撤銷，先登記會讓失敗的那次永遠補不回來
         */
        function grantRushBonusSigils(runId, grantsMap) {
            var gate = canWriteLive();
            if (!gate.ok) return { ok: false, reason: gate.reason };
            if (runId == null || String(runId).trim() === '') return { ok: false, reason: 'missing_run_id' };
            var rid = String(runId);
            var eid = 'rush_bonus:' + rid;
            var committed = runtime ? rushCommittedSet(runtime) : bridgeState.committedEvents;
            var lp = gate.player;
            var existingStore = (lp && lp.modBossSigils && typeof lp.modBossSigils === 'object') ? lp.modBossSigils : null;
            var persistedIds = (existingStore && Array.isArray(existingStore.committedRushIds)) ? existingStore.committedRushIds : [];
            if (committed.has(eid) || persistedIds.indexOf(rid) >= 0) {
                committed.add(eid);
                return { ok: false, reason: 'already_committed' };
            }
            var hall = getBossHallApi();
            if (!hall) return { ok: false, reason: 'boss_hall_unavailable' };

            var src = grantsMap && typeof grantsMap === 'object' ? grantsMap : {};
            var grants = {};
            var total = 0;
            hall.BOSS_ORDER.forEach(function (bid) {
                var n = Object.prototype.hasOwnProperty.call(src, bid) ? src[bid] : 0;
                if (!Number.isSafeInteger(n) || n <= 0) return;
                grants[bid] = n;
                total += n;
            });
            if (total <= 0) return { ok: false, reason: 'no_bonus' };

            var before = lp.modBossSigils ? JSON.stringify(lp.modBossSigils) : null;
            var store = ensureSigilStore(lp);
            var counts = store.counts;
            Object.keys(grants).forEach(function (bid) {
                counts[bid] = sigilCountOf(counts, bid) + grants[bid];
            });
            if (!Array.isArray(store.committedRushIds)) store.committedRushIds = [];
            store.committedRushIds.push(rid);
            if (store.committedRushIds.length > 64) store.committedRushIds = store.committedRushIds.slice(-64);
            if (!flushToDisk(true)) {
                if (before === null) delete lp.modBossSigils;
                else lp.modBossSigils = JSON.parse(before);
                callUpdateUI();
                return { ok: false, reason: 'save_failed' };
            }
            committed.add(eid);
            if (runtime && typeof runtime.claimEventOnce === 'function') runtime.claimEventOnce(eid);
            return { ok: true, runId: rid, totalGranted: total, grants: grants, counts: Object.assign({}, lp.modBossSigils.counts) };
        }

        function stackCount(it) {
            if (it.cnt != null) return Number(it.cnt) || 0;
            return it.qty != null ? (Number(it.qty) || 0) : 1;
        }

        /**
         * 記下兌換前狀態並回傳還原函式。以差額還原、可重複呼叫：
         * 原版物品交易失敗時會自己先還原，這裡看到已還原就不再動。
         */
        function captureExchangeUndo(lp, quote) {
            var invBefore = new Map();
            (lp.inv || []).forEach(function (it) { if (it) invBefore.set(it, stackCount(it)); });
            return function undo() {
                var store = ensureSigilStore(lp);
                var log = store.exchanged[quote.bossId];
                var at = Array.isArray(log) ? log.indexOf(quote.itemId) : -1;
                if (at < 0) return;
                log.splice(at, 1);
                store.counts[quote.bossId] = sigilCountOf(store.counts, quote.bossId) + quote.cost;
                var gained = (lp.inv || []).find(function (it) {
                    return it && it.id === quote.itemId && stackCount(it) > (invBefore.get(it) || 0);
                });
                if (!gained) return;
                if (invBefore.has(gained)) {
                    if (gained.cnt != null) gained.cnt -= 1;
                    else if (gained.qty != null) gained.qty -= 1;
                } else {
                    lp.inv = lp.inv.filter(function (it) { return it !== gained; });
                }
            };
        }

        function resolveWarehouseItems(given) {
            if (Array.isArray(given)) return { ok: true, items: given };
            var load = deps.loadWarehouse || (typeof loadWarehouse === 'function' ? loadWarehouse : null);
            if (!load) return { ok: true, items: [] };
            var wh = null;
            try { wh = load(); } catch (e) { return { ok: false }; }
            // 倉庫讀取失敗會回空倉庫，此時無法確認是否已持有
            if (typeof _whLoadOk !== 'undefined' && _whLoadOk === false) return { ok: false };
            return { ok: true, items: (wh && Array.isArray(wh.items)) ? wh.items : [] };
        }

        var exchangeInFlight = false;

        /**
         * 印記定向兌換（非同步：原版物品交易要先取得儲存鎖，呼叫端一律 await）
         * 回傳 ok:true 代表印記、物品與存檔三者都已完成；其餘情況角色資料保持原狀。
         */
        async function exchangeSigil(bossId, itemId, opts) {
            if (exchangeInFlight) return { ok: false, reason: 'exchange_in_progress' };
            exchangeInFlight = true;
            try {
                return await runSigilExchange(bossId, itemId, opts || {});
            } finally {
                exchangeInFlight = false;
            }
        }

        async function runSigilExchange(bossId, itemId, opts) {
            var fail = function (reason) { return { ok: false, reason: reason, bossId: bossId, itemId: itemId }; };
            var hall = getBossHallApi();
            if (!hall) return fail('boss_hall_unavailable');
            var gate = canWriteRole();
            if (!gate.ok) return fail(gate.reason);
            var lp = gate.player;
            var wh = null;
            var quote = null;

            // 回傳不可兌換的原因，可以換就回空字串並更新 quote（交易鎖內強制重讀最新倉庫快照）
            var check = function (forceFreshWh) {
                var g = canWriteRole();
                if (!g.ok) return g.reason;
                if (g.player !== lp) return 'no_loaded_character';
                if (lp.dead) return 'live_player_dead';
                if (forceFreshWh || !wh) wh = resolveWarehouseItems(opts.warehouseItems);
                if (!wh.ok) return 'warehouse_unreadable';
                quote = hall.quoteExchange(bossId, itemId, lp, getDbItems(), wh.items);
                return quote.ok ? '' : quote.reason;
            };
            var blocked = check(false);
            if (blocked) return fail(blocked);

            var undo = null;
            var failReason = '';
            // 同步執行扣印記、給物品、存檔；任何一步失敗就地還原並丟錯，讓外層物品交易一起放棄
            var action = function () {
                failReason = check(true); // 等儲存鎖的期間角色或倉庫狀態可能已改變，強制重讀最新快照
                if (failReason) throw new Error(failReason);
                undo = captureExchangeUndo(lp, quote);
                try {
                    var store = ensureSigilStore(lp);
                    var log = store.exchanged[quote.bossId];
                    if (!Array.isArray(log)) log = store.exchanged[quote.bossId] = [];
                    store.counts[quote.bossId] = quote.after;
                    log.push(quote.itemId);
                    failReason = 'gain_item_failed';
                    if (!callGainItem(quote.itemId, 1, false, 0)) throw new Error(failReason);
                    failReason = 'save_failed';
                    callStampOffline();
                    if (!callSaveGame()) throw new Error(failReason); // 在物品交易內＝登記要存檔，漏了就不會落盤
                } catch (e) {
                    undo();
                    throw e;
                }
                return true;
            };

            var runTx = getItemTransactionRunner();
            var done = false;
            try {
                done = !!(runTx ? await runTx('印記兌換', action) : action());
            } catch (e) {
                done = false;
            }
            if (!done) {
                if (undo) undo();
                callUpdateUI();
                return fail(failReason || 'transaction_failed');
            }
            callUpdateUI();
            return {
                ok: true,
                bossId: quote.bossId,
                itemId: quote.itemId,
                itemName: quote.name,
                cost: quote.cost,
                remainingSigils: quote.after
            };
        }

        /**
         * 用掉 1 份王蹤情報（跳過討伐殿堂冷卻）。立即落盤；沒存成功就還回去
         */
        function consumeBossIntel(bossId) {
            var gate = canWriteRole();
            if (!gate.ok) return { ok: false, reason: gate.reason };
            var lp = gate.player;
            if (lp.dead) return { ok: false, reason: 'live_player_dead' };
            var hall = getBossHallApi();
            var spec = hall ? hall.getBossSpec(bossId) : null;
            // getBossSpec 查不到會退回巴風特，要確認真的是這隻王，才不會扣錯
            var known = !spec || spec.id === bossId || spec.mobId === bossId || spec.name === bossId;
            var specId = spec ? spec.id : String(bossId);
            var store = lp.modBossIntel;
            if (!known || !(store && Number(store[specId]) >= 1)) return { ok: false, reason: 'no_boss_intel' };

            store[specId] = 0;
            callStampOffline();
            var saved = false;
            try { saved = callSaveGame(); } catch (e) {}
            if (saved === false) store[specId] = 1;
            callUpdateUI();
            return saved === false
                ? { ok: false, reason: 'save_failed' }
                : { ok: true, bossId: specId, remaining: 0 };
        }

        function syncVitalsFromRpg(rpgPlayer) {
            var gate = canWriteLive();
            if (!gate.ok || !rpgPlayer) return false;
            var lp = gate.player;
            if (Number.isFinite(rpgPlayer.hp) && rpgPlayer.hp > 0) {
                lp.hp = Math.min(lp.mhp || rpgPlayer.mhp, Math.max(1, Math.floor(rpgPlayer.hp)));
            }
            if (Number.isFinite(rpgPlayer.mp) && rpgPlayer.mp >= 0) {
                lp.mp = Math.min(lp.mmp || rpgPlayer.mmp, Math.max(0, Math.floor(rpgPlayer.mp)));
            }
            bridgeState.dirty = true;
            return true;
        }

        function flushToDisk(force) {
            if (isSandboxActiveNow()) return false;
            if (!bridgeState.liveSyncEnabled) return false;
            var lp = getLivePlayer();
            if (!lp || !lp.cls) return false;
            if (!force && !bridgeState.dirty) return true;
            if (runtime && !runtime.isEpochCurrent()) return false;
            callStampOffline();
            var saved = false;
            try { saved = !!callSaveGame(); } catch (e) {}
            callUpdateUI();
            if (saved) {
                bridgeState.dirty = false;
                bridgeState.lastFlushAt = nowFn();
            }
            return saved;
        }

        function syncBeforeExit(rpgPlayer) {
            if (!bridgeState.liveSyncEnabled) return { ok: true, synced: false, saved: true };
            syncVitalsFromRpg(rpgPlayer);
            var saved = flushToDisk(true);
            return { ok: !!saved, synced: true, saved: !!saved, stats: getStats() };
        }

        /**
         * 討伐殿堂正式急襲門票安全扣款（驗證活躍寫入鎖與餘額，扣款後立刻落盤；沒存成功就退回金幣）
         */
        function deductGoldForTicket(amount, reason) {
            var cost = Math.max(0, Math.floor(Number(amount) || 0));
            if (cost <= 0) return { ok: true, spent: 0 };
            var gate = canWriteLive();
            if (!gate.ok) return { ok: false, reason: gate.reason };
            var lp = gate.player;
            var curGold = Math.max(0, Math.floor(Number(lp.gold) || 0));
            if (curGold < cost) {
                return { ok: false, reason: 'insufficient_gold', need: cost, have: curGold };
            }
            var goldBefore = lp.gold;
            var dirtyBefore = bridgeState.dirty;
            lp.gold = curGold - cost;
            bridgeState.dirty = true;
            if (!flushToDisk(true)) {
                lp.gold = goldBefore;
                bridgeState.dirty = dirtyBefore;
                callUpdateUI();
                return { ok: false, reason: 'save_failed' };
            }
            return { ok: true, spent: cost, goldLeft: lp.gold, reason: reason || 'boss_hall_ticket' };
        }

        /**
         * 2D 正式互通喝藥水：安全扣除正式角色背包中對應藥水，不自行篡改數值
         */
        function consumePotion(potId, allowAutoBuy) {
            var gate = canWriteLive();
            if (!gate.ok) return { ok: false, reason: gate.reason };
            var lp = gate.player;
            var targetId = potId || 'potion_heal';
            if (!Array.isArray(lp.inv)) lp.inv = [];
            var found = null;
            for (var i = 0; i < lp.inv.length; i++) {
                if (lp.inv[i] && lp.inv[i].id === targetId && (lp.inv[i].cnt || lp.inv[i].qty || 0) > 0) {
                    found = lp.inv[i];
                    break;
                }
            }
            var dbObj = (typeof DB !== 'undefined' && DB && DB.items) ? DB : ((typeof root !== 'undefined' && root.DB && root.DB.items) ? root.DB : null);
            if (!found && allowAutoBuy && dbObj && dbObj.items[targetId]) {
                var unitPrice = typeof root.shopPrice === 'function' ? root.shopPrice(dbObj.items[targetId].p || 0) : (dbObj.items[targetId].p || 0);
                var buyN = 10;
                if (unitPrice > 0 && (Number(lp.gold) || 0) >= unitPrice * buyN) {
                    var totalBuyCost = unitPrice * buyN;
                    lp.gold -= totalBuyCost;
                    callGainItem(targetId, buyN, true);
                    for (var j = 0; j < lp.inv.length; j++) {
                        if (lp.inv[j] && lp.inv[j].id === targetId && (lp.inv[j].cnt || lp.inv[j].qty || 0) > 0) {
                            found = lp.inv[j];
                            break;
                        }
                    }
                    // 若背包滿或買藥未成功入袋，退回已扣金幣避免憑空蒸發
                    if (!found) lp.gold += totalBuyCost;
                }
            }
            if (!found) return { ok: false, reason: 'no_potion' };
            if (found.cnt != null) {
                found.cnt -= 1;
                if (found.cnt <= 0) lp.inv = lp.inv.filter(function (x) { return x !== found; });
            } else if (found.qty != null) {
                found.qty -= 1;
                if (found.qty <= 0) lp.inv = lp.inv.filter(function (x) { return x !== found; });
            }
            bridgeState.dirty = true;
            var left = 0;
            for (var k = 0; k < lp.inv.length; k++) {
                if (lp.inv[k] && lp.inv[k].id === targetId) {
                    left += Math.max(0, Math.floor(Number(lp.inv[k].cnt != null ? lp.inv[k].cnt : lp.inv[k].qty) || 0));
                }
            }
            return { ok: true, potId: targetId, remaining: left };
        }

        /**
         * 2D 正式互通瞬移卷軸：安全扣除背包中 1 張 scroll_teleport
         */
        function consumeTeleportScroll() {
            var gate = canWriteLive();
            if (!gate.ok) return { ok: false, reason: gate.reason, remaining: 0 };
            var lp = gate.player;
            var targetId = 'scroll_teleport';
            if (!Array.isArray(lp.inv)) lp.inv = [];
            var found = null;
            for (var i = 0; i < lp.inv.length; i++) {
                if (lp.inv[i] && lp.inv[i].id === targetId && (lp.inv[i].cnt || lp.inv[i].qty || 0) > 0) {
                    found = lp.inv[i];
                    break;
                }
            }
            if (!found) return { ok: false, reason: 'no_teleport_scroll', remaining: 0 };
            if (found.cnt != null) {
                found.cnt -= 1;
                if (found.cnt <= 0) lp.inv = lp.inv.filter(function (x) { return x !== found; });
            } else if (found.qty != null) {
                found.qty -= 1;
                if (found.qty <= 0) lp.inv = lp.inv.filter(function (x) { return x !== found; });
            }
            bridgeState.dirty = true;
            var left = 0;
            for (var k = 0; k < lp.inv.length; k++) {
                if (lp.inv[k] && lp.inv[k].id === targetId) {
                    left += Math.max(0, Math.floor(Number(lp.inv[k].cnt != null ? lp.inv[k].cnt : lp.inv[k].qty) || 0));
                }
            }
            return { ok: true, itemId: targetId, remaining: left };
        }

        /**
         * 傲慢之塔遠征結算單筆原子寫入（撤離全額／100F 制霸加碼／陣亡 50% 保底）
         * 具備 runId 去重、角色深拷貝快照與 flushToDisk(true) 強制落盤失敗完整回滾。
         */
        var settledToiRuns = new Set();
        function commitToiPayout(runId, payout) {
            var rid = String(runId || '').trim();
            if (!rid) return { ok: false, reason: 'invalid_run_id' };
            if (!payout || typeof payout !== 'object') return { ok: false, reason: 'invalid_payout' };
            var gate = canWriteLive();
            if (!gate.ok) return { ok: false, reason: gate.reason };
            var lp = gate.player;
            var eventKey = 'toi_payout_' + rid;
            var isSiegeEvent = eventKey.indexOf('toi_payout_siege_') === 0;
            var bucketField = isSiegeEvent ? 'committedSiegeRuns' : 'committedToiRuns';
            var bucketLimit = isSiegeEvent ? 500 : 200;
            var rtToiSet = runtime ? toiCommittedSet(runtime) : null;
            var persistedRuns = (lp.modBossSigils && Array.isArray(lp.modBossSigils[bucketField])) ? lp.modBossSigils[bucketField] : null;
            if (settledToiRuns.has(eventKey) || (rtToiSet && rtToiSet.has(eventKey)) || (persistedRuns && persistedRuns.indexOf(eventKey) >= 0) || (runtime && typeof runtime.hasClaimedEvent === 'function' && runtime.hasClaimedEvent(eventKey))) {
                return { ok: false, reason: 'duplicate_run_id', runId: rid };
            }

            var goldGain = Math.max(0, Math.floor(Number(payout.gold) || 0));
            var expGain = Math.max(0, Math.floor(Number(payout.exp) || 0));
            var drops = Array.isArray(payout.drops) ? payout.drops : [];

            var snapFull = null;
            try { snapFull = JSON.parse(JSON.stringify(lp)); } catch (eS) { snapFull = null; }
            if (!snapFull) return { ok: false, reason: 'snapshot_failed', runId: rid };
            var wasDirty = bridgeState.dirty;
            var grantFailed = false;
            var snapDropsAdded = 0;
            var dbRef = (typeof DB !== 'undefined' && DB && DB.items) ? DB : ((typeof root !== 'undefined' && root.DB && root.DB.items) ? root.DB : null);

            lp.gold = (Number(lp.gold) || 0) + goldGain;
            lp.exp = (Number(lp.exp) || 0) + expGain;
            callCheckLevelUp();

            for (var i = 0; i < drops.length; i++) {
                var dr = drops[i];
                if (!dr || !dr.id) { grantFailed = true; break; }
                var cntAdd = Math.max(1, Math.floor(Number(dr.count) || 1));
                if (dbRef && !dbRef.items[dr.id]) { grantFailed = true; break; }
                var gained;
                try { gained = callGainItem(dr.id, cntAdd, true, dr.blessed ? 1 : 0); }
                catch (err) { grantFailed = true; break; }
                if (!gained || (gained.cnt != null && Number(gained.cnt) !== cntAdd)) {
                    grantFailed = true;
                    break;
                }
                bridgeState.totalSyncedDrops += cntAdd;
                snapDropsAdded += cntAdd;
            }

            if (!grantFailed) {
                if (!lp.modBossSigils || typeof lp.modBossSigils !== 'object') lp.modBossSigils = {};
                if (!Array.isArray(lp.modBossSigils[bucketField])) lp.modBossSigils[bucketField] = [];
                if (lp.modBossSigils[bucketField].indexOf(eventKey) < 0) {
                    lp.modBossSigils[bucketField].push(eventKey);
                    if (lp.modBossSigils[bucketField].length > bucketLimit) {
                        lp.modBossSigils[bucketField] = lp.modBossSigils[bucketField].slice(-bucketLimit);
                    }
                }
            }
            bridgeState.dirty = true;
            if (grantFailed || !flushToDisk(true)) {
                if (snapFull && typeof snapFull === 'object') {
                    var curK = Object.keys(lp);
                    for (var rk = 0; rk < curK.length; rk++) {
                        if (!Object.prototype.hasOwnProperty.call(snapFull, curK[rk])) delete lp[curK[rk]];
                    }
                    var oldK = Object.keys(snapFull);
                    for (var ok = 0; ok < oldK.length; ok++) lp[oldK[ok]] = snapFull[oldK[ok]];
                    try {
                        if (typeof recomputeStats === 'function') recomputeStats();
                        else if (typeof root !== 'undefined' && typeof root.recomputeStats === 'function') root.recomputeStats();
                    } catch (eR) {}
                }
                bridgeState.totalSyncedDrops = Math.max(0, bridgeState.totalSyncedDrops - snapDropsAdded);
                bridgeState.dirty = wasDirty;
                callUpdateUI();
                return { ok: false, reason: grantFailed ? 'grant_failed' : 'save_failed', runId: rid };
            }

            settledToiRuns.add(eventKey);
            if (rtToiSet) rtToiSet.add(eventKey);
            if (runtime && typeof runtime.claimEventOnce === 'function') {
                try { runtime.claimEventOnce(eventKey); } catch (eC) {}
            }
            bridgeState.totalSyncedExp += expGain;
            bridgeState.totalSyncedGold += goldGain;
            callUpdateUI();
            return { ok: true, runId: rid, gold: goldGain, exp: expGain, dropCount: snapDropsAdded };
        }

        function commitSiegePayout(runId, payout) {
            var rid = String(runId || '').trim();
            if (!rid) return { ok: false, reason: 'invalid_run_id' };
            // 複用與傲慢之塔同級之單筆原子發獎＋快照回滾管線（以獨立 siege_ 前綴隔離去重集合，絕不碰城主資料）
            return commitToiPayout('siege_' + rid, payout);
        }

        function getStats() {
            return {
                liveSyncEnabled: bridgeState.liveSyncEnabled,
                totalSyncedKills: bridgeState.totalSyncedKills,
                totalSyncedExp: bridgeState.totalSyncedExp,
                totalSyncedGold: bridgeState.totalSyncedGold,
                totalSyncedDrops: bridgeState.totalSyncedDrops,
                dirty: bridgeState.dirty,
                lastFlushAt: bridgeState.lastFlushAt,
                lastSnapshotId: bridgeState.lastSnapshotId
            };
        }

        return {
            canEnterLive: canEnterLive,
            canWriteLive: canWriteLive,
            enableLiveSync: enableLiveSync,
            disableLiveSync: disableLiveSync,
            commitKillEvent: commitKillEvent,
            commitToiPayout: commitToiPayout,
            commitSiegePayout: commitSiegePayout,
            backfillLegacySigils: backfillLegacySigils,
            grantRushBonusSigils: grantRushBonusSigils,
            exchangeSigil: exchangeSigil,
            consumeBossIntel: consumeBossIntel,
            deductGoldForTicket: deductGoldForTicket,
            consumePotion: consumePotion,
            consumeTeleportScroll: consumeTeleportScroll,
            syncVitalsFromRpg: syncVitalsFromRpg,
            flushToDisk: flushToDisk,
            syncBeforeExit: syncBeforeExit,
            getStats: getStats
        };
    }

    return { createSaveBridge: createSaveBridge };
});
