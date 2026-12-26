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
            bridgeState.liveSyncEnabled = true;
            callStampOffline();
            return { ok: true, snapshotId: bridgeState.lastSnapshotId, roleName: lp.name || '未命名', roleLv: lp.lv || 1 };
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
            if (runtime && typeof runtime.claimEventOnce === 'function') {
                // 若戰鬥引擎已先登記同 ID，改用 bridge 專屬命名空間再過一道 epoch 檢查
                if (!runtime.claimEventOnce('bridge:' + eid)) {
                    return { ok: false, reason: 'duplicate_runtime_bridge' };
                }
            }

            var lp = gate.player;
            var expGain = Math.max(0, Math.floor(Number(ev.exp) || 0));
            var goldGain = Math.max(0, Math.floor(Number(ev.gold) || 0));
            var drops = Array.isArray(ev.drops) ? ev.drops : [];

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
                        bridgeState.totalSyncedDrops += (Number(dr.count) || 1);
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

            bridgeState.committedEvents.add(eid);
            if (bridgeState.committedEvents.size > COMMITTED_EVENTS_MAX) {
                var oldestKey = bridgeState.committedEvents.values().next().value;
                if (oldestKey !== undefined) bridgeState.committedEvents.delete(oldestKey);
            }
            bridgeState.totalSyncedKills += 1;
            bridgeState.totalSyncedExp += expGain;
            bridgeState.totalSyncedGold += goldGain;
            bridgeState.dirty = true;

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

            // 稀有／傳說／祝福／保底掉落或距上次落盤超過 15 秒即安全落盤
            var hasRare = drops.some(function (d) {
                return d && (d.rarity === 'rare' || d.rarity === 'epic' || d.rarity === 'legendary' || d.blessed || d.isPity || d.isPanacea);
            });
            var now = nowFn();
            if (hasRare || now - bridgeState.lastFlushAt >= 15000) {
                flushToDisk(false);
            }

            return {
                ok: true,
                killEventId: eid,
                exp: expGain,
                gold: goldGain,
                drops: drops.length
            };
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
            if (!bridgeState.liveSyncEnabled) return false;
            var lp = getLivePlayer();
            if (!lp || !lp.cls) return false;
            if (!force && !bridgeState.dirty) return true;
            if (runtime && !runtime.isEpochCurrent()) return false;
            callStampOffline();
            var saved = callSaveGame();
            callUpdateUI();
            if (saved) {
                bridgeState.dirty = false;
                bridgeState.lastFlushAt = nowFn();
            }
            return !!saved;
        }

        function syncBeforeExit(rpgPlayer) {
            if (!bridgeState.liveSyncEnabled) return { ok: true, synced: false };
            syncVitalsFromRpg(rpgPlayer);
            var saved = flushToDisk(true);
            return { ok: true, synced: true, saved: saved, stats: getStats() };
        }

        /**
         * 討伐殿堂正式急襲門票安全扣款（驗證活躍寫入鎖與餘額，扣款後立刻落盤）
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
            lp.gold = curGold - cost;
            bridgeState.dirty = true;
            flushToDisk(true);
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
            enableLiveSync: enableLiveSync,
            disableLiveSync: disableLiveSync,
            commitKillEvent: commitKillEvent,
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
