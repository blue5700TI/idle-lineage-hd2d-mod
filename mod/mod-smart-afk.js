/**
 * mod/mod-smart-afk.js — v2.0.0 (MOD-05) 智慧掛機 2.0 決策引擎與自動切圖／回城守衛
 *
 * - 無 DOM 依賴純邏輯核心（UMD：Node 單元測試與瀏覽器共用）
 * - 串接 MOD_ANALYTICS 統計紀錄（僅採用 sourceMode === 'idle' 且 lowSample === false）
 * - 手動操作 60 秒讓權保護、切圖冷卻／每日上限節流、連死自動降圖、無錢無水防死迴圈上鎖
 * - 嚴守 AFK_TOGGLES 逃生門契約；autoExecute 預設關閉（僅提供推圖建議與風險預警）
 */
(function (root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    if (root && typeof window !== 'undefined') {
        root.MOD_SMART_AFK = api;
        try {
            if (typeof document !== 'undefined' && api && typeof api.installBrowserHooks === 'function') {
                api.installBrowserHooks();
            }
        } catch (e) {
            try { console.warn('[MOD_SMART_AFK] installBrowserHooks 異常:', e); } catch (_) {}
        }
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOGGLE_ID = 'mod_smart_afk';
    var CFG_LS_KEY = 'mod_smart_afk_cfg_v1';
    var STATE_LS_KEY = 'mod_smart_afk_state_v1';
    var MAX_LOGS = 30;
    var LOG_DEDUPE_MS = 60000;

    var DEFAULT_CONFIG = Object.freeze({
        goal: 'exp',
        autoExecute: false,
        manualGraceSec: 60,
        minStaySec: 600,
        switchCooldownSec: 300,
        maxSwitchesPerDay: 12,
        minGoldReserve: 5000,
        minPotions: 20,
        deathWindowSec: 600,
        deathThreshold: 2,
        recallCooldownSec: 600,
        improveRatio: 1.1
    });

    var ACTION_LABELS = Object.freeze({
        switch: '切換獵場',
        downgrade: '降級安全獵場',
        recall: '回城補給',
        noop: '待命'
    });

    var REASON_LABELS = Object.freeze({
        not_idle: '非放置模式或尚未載入角色',
        manual_grace: '玩家手動操作讓權保護中',
        no_funds_latched: '藥水與金幣皆不足（已暫停避免反覆扣款）',
        no_funds_stop: '藥水不足且金幣低於保底，建議回城停損',
        low_supply: '藥水庫存不足，建議回城補給',
        recall_cooldown: '回城補給冷卻等待中',
        no_funds_wait: '城內待命中（金幣低於保底）',
        boss_mutex: '打王或躲王偵測活躍中，暫緩切圖',
        death_streak: '短時間連續死亡，觸發降級安全守衛',
        daily_cap: '已達今日自動切圖上限',
        min_stay: '目前獵場停留時間未滿最低門檻',
        cooldown: '自動切圖冷卻時間未滿',
        no_data: '尚無足夠的放置效率樣本可供比較',
        already_best: '目前獵場已是目前目標下的最佳選擇',
        marginal: '最佳獵場效益差距未達切換門檻',
        better_map: '發現更高效益且風險可控的推薦獵場'
    });

    function finiteOr(v, dft) {
        var n = Number(v);
        return Number.isFinite(n) ? n : dft;
    }

    function normalizeConfig(c) {
        var src = (c && typeof c === 'object') ? c : {};
        var goal = (src.goal === 'exp' || src.goal === 'gold' || src.goal === 'safe') ? src.goal : DEFAULT_CONFIG.goal;
        var manualGraceSec = Math.max(0, Math.min(3600, Math.floor(finiteOr(src.manualGraceSec, DEFAULT_CONFIG.manualGraceSec))));
        var minStaySec = Math.max(30, Math.min(86400, Math.floor(finiteOr(src.minStaySec, DEFAULT_CONFIG.minStaySec))));
        var switchCooldownSec = Math.max(30, Math.min(86400, Math.floor(finiteOr(src.switchCooldownSec, DEFAULT_CONFIG.switchCooldownSec))));
        var maxSwitchesPerDay = Math.max(1, Math.min(200, Math.floor(finiteOr(src.maxSwitchesPerDay, DEFAULT_CONFIG.maxSwitchesPerDay))));
        var minGoldReserve = Math.max(0, Math.min(100000000, Math.floor(finiteOr(src.minGoldReserve, DEFAULT_CONFIG.minGoldReserve))));
        var minPotions = Math.max(0, Math.min(5000, Math.floor(finiteOr(src.minPotions, DEFAULT_CONFIG.minPotions))));
        var deathWindowSec = Math.max(60, Math.min(7200, Math.floor(finiteOr(src.deathWindowSec, DEFAULT_CONFIG.deathWindowSec))));
        var deathThreshold = Math.max(1, Math.min(20, Math.floor(finiteOr(src.deathThreshold, DEFAULT_CONFIG.deathThreshold))));
        var recallCooldownSec = Math.max(30, Math.min(7200, Math.floor(finiteOr(src.recallCooldownSec, DEFAULT_CONFIG.recallCooldownSec))));
        var rawRatio = finiteOr(src.improveRatio, DEFAULT_CONFIG.improveRatio);
        var improveRatio = Math.max(1.0, Math.min(5.0, rawRatio));
        return {
            goal: goal,
            autoExecute: src.autoExecute === true,
            manualGraceSec: manualGraceSec,
            minStaySec: minStaySec,
            switchCooldownSec: switchCooldownSec,
            maxSwitchesPerDay: maxSwitchesPerDay,
            minGoldReserve: minGoldReserve,
            minPotions: minPotions,
            deathWindowSec: deathWindowSec,
            deathThreshold: deathThreshold,
            recallCooldownSec: recallCooldownSec,
            improveRatio: improveRatio
        };
    }

    function taipeiDayKey(ms) {
        var t = finiteOr(ms, Date.now());
        return new Date(t + 8 * 3600000).toISOString().slice(0, 10);
    }

    function createInitialState() {
        return {
            mapEnteredMs: 0,
            lastSwitchMs: 0,
            lastManualMs: 0,
            lastRecallMs: 0,
            recallLatchNoFunds: false,
            switchesToday: 0,
            dayKey: '',
            deathTimesMs: []
        };
    }

    function cloneState(s) {
        var src = (s && typeof s === 'object') ? s : createInitialState();
        return {
            mapEnteredMs: finiteOr(src.mapEnteredMs, 0),
            lastSwitchMs: finiteOr(src.lastSwitchMs, 0),
            lastManualMs: finiteOr(src.lastManualMs, 0),
            lastRecallMs: finiteOr(src.lastRecallMs, 0),
            recallLatchNoFunds: !!src.recallLatchNoFunds,
            switchesToday: Math.max(0, Math.floor(finiteOr(src.switchesToday, 0))),
            dayKey: typeof src.dayKey === 'string' ? src.dayKey : '',
            deathTimesMs: Array.isArray(src.deathTimesMs) ? src.deathTimesMs.slice() : []
        };
    }

    /**
     * 篩選並排序推薦獵場（僅採用 sourceMode === 'idle' 且 lowSample === false）
     */
    function evaluateMapRecommendations(rows, goal, opts) {
        if (!Array.isArray(rows) || !rows.length) return [];
        var targetGoal = (goal === 'exp' || goal === 'gold' || goal === 'safe') ? goal : 'exp';
        var o = (opts && typeof opts === 'object') ? opts : {};
        var filterRole = o.roleName ? String(o.roleName) : null;
        var grouped = {};

        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (!r || r.sourceMode !== 'idle' || r.lowSample !== false) continue;
            if (!r.mapId) continue;
            var mapId = String(r.mapId);
            if (mapId.indexOf('town_') === 0) continue;
            if (filterRole && r.roleName && String(r.roleName) !== filterRole) continue;

            if (!grouped[mapId]) {
                grouped[mapId] = {
                    mapId: mapId,
                    mapName: String(r.mapName || mapId),
                    samples: 0,
                    totalSec: 0,
                    exp: 0,
                    kills: 0,
                    deaths: 0,
                    netGold: 0,
                    supplyCost: 0
                };
            }
            var g = grouped[mapId];
            g.samples += 1;
            g.totalSec += Math.max(0, finiteOr(r.totalSec, 0));
            g.exp += Math.max(0, finiteOr(r.exp, 0));
            g.kills += Math.max(0, Math.floor(finiteOr(r.kills, 0)));
            g.deaths += Math.max(0, Math.floor(finiteOr(r.deaths, 0)));
            var netG = r.netGold !== undefined
                ? finiteOr(r.netGold, 0)
                : (finiteOr(r.goldDrop, 0) + finiteOr(r.goldSold, 0) - finiteOr(r.supplyCost, 0));
            g.netGold += netG;
            g.supplyCost += Math.max(0, finiteOr(r.supplyCost, 0));
        }

        var list = [];
        var keys = Object.keys(grouped);
        for (var k = 0; k < keys.length; k++) {
            var acc = grouped[keys[k]];
            var sec = acc.totalSec;
            var expPerHr = sec > 0 ? Math.round((acc.exp / sec) * 3600) : 0;
            var goldPerHr = sec > 0 ? Math.round((acc.netGold / sec) * 3600) : 0;
            var deathsPerHr = sec > 0 ? +((acc.deaths / sec) * 3600).toFixed(2) : 0;
            var supplyPerHr = sec > 0 ? Math.round((acc.supplyCost / sec) * 3600) : 0;

            var riskLabel = '零死亡';
            if (acc.deaths > 0) {
                riskLabel = deathsPerHr < 0.5 ? '低風險' : '高風險';
            }

            var score = 0;
            if (targetGoal === 'exp') {
                score = expPerHr / (1 + deathsPerHr);
            } else if (targetGoal === 'gold') {
                score = goldPerHr / (1 + deathsPerHr);
            }

            list.push({
                mapId: acc.mapId,
                mapName: acc.mapName,
                samples: acc.samples,
                totalSec: Math.round(acc.totalSec),
                kills: acc.kills,
                deaths: acc.deaths,
                expPerHr: expPerHr,
                goldPerHr: goldPerHr,
                deathsPerHr: deathsPerHr,
                supplyPerHr: supplyPerHr,
                score: Number.isFinite(score) ? score : 0,
                riskLabel: riskLabel
            });
        }

        if (targetGoal === 'safe') {
            list.sort(function (a, b) {
                if (a.deathsPerHr !== b.deathsPerHr) return a.deathsPerHr - b.deathsPerHr;
                if (a.supplyPerHr !== b.supplyPerHr) return a.supplyPerHr - b.supplyPerHr;
                if (b.expPerHr !== a.expPerHr) return b.expPerHr - a.expPerHr;
                return a.mapId < b.mapId ? -1 : (a.mapId > b.mapId ? 1 : 0);
            });
            for (var si = 0; si < list.length; si++) {
                list[si].score = +(1 / (si + 1)).toFixed(4);
            }
        } else {
            list.sort(function (a, b) {
                if (b.score !== a.score) return b.score - a.score;
                if (b.expPerHr !== a.expPerHr) return b.expPerHr - a.expPerHr;
                return a.mapId < b.mapId ? -1 : (a.mapId > b.mapId ? 1 : 0);
            });
        }

        return list;
    }

    /**
     * 純函式決策狀態機：依目前狀態、上下文與設定計算下一步建議動作（不就地修改輸入物件）
     */
    function evaluateTickDecision(state, ctx, nowMs, cfg) {
        var now = finiteOr(nowMs, Date.now());
        var config = normalizeConfig(cfg);
        var nextState = cloneState(state);

        // 1. 非放置模式或無角色：強制完全靜默且不改狀態
        if (!ctx || ctx.mode !== 'idle' || !ctx.hasPlayer) {
            return {
                action: 'noop',
                reason: 'not_idle',
                targetMapId: null,
                state: cloneState(state)
            };
        }

        // 2. 跨日歸零與死亡時間視窗清理
        var today = taipeiDayKey(now);
        if (nextState.dayKey !== today) {
            nextState.switchesToday = 0;
            nextState.dayKey = today;
        }
        var winMs = config.deathWindowSec * 1000;
        var keptDeaths = [];
        for (var i = 0; i < nextState.deathTimesMs.length; i++) {
            var dt = finiteOr(nextState.deathTimesMs[i], -1);
            if (dt > 0 && dt <= now && (now - dt) <= winMs) {
                keptDeaths.push(dt);
            }
        }
        if (ctx.deathEdge) {
            keptDeaths.push(now);
        }
        nextState.deathTimesMs = keptDeaths;

        var gold = Math.max(0, finiteOr(ctx.gold, 0));
        var potions = Math.max(0, finiteOr(ctx.potions, 0));
        var inTown = !!ctx.inTown;
        var lowSupply = potions < config.minPotions;
        var poor = gold < config.minGoldReserve;
        if (!poor) {
            nextState.recallLatchNoFunds = false;
        }

        // 3. 手動最高優先：手動操作冷卻窗內不介入
        if (nextState.lastManualMs > 0 && (now - nextState.lastManualMs) < config.manualGraceSec * 1000) {
            return {
                action: 'noop',
                reason: 'manual_grace',
                targetMapId: null,
                state: nextState
            };
        }

        // 4. 補給與保底金幣守衛（防止無錢無藥無限回城扣款迴圈）
        if (lowSupply) {
            if (!inTown && poor) {
                if (nextState.recallLatchNoFunds) {
                    return {
                        action: 'noop',
                        reason: 'no_funds_latched',
                        targetMapId: null,
                        state: nextState
                    };
                }
                return {
                    action: 'recall',
                    reason: 'no_funds_stop',
                    targetMapId: null,
                    state: nextState
                };
            }
            if (!inTown && !poor) {
                if (nextState.lastRecallMs > 0 && (now - nextState.lastRecallMs) < config.recallCooldownSec * 1000) {
                    return {
                        action: 'noop',
                        reason: 'recall_cooldown',
                        targetMapId: null,
                        state: nextState
                    };
                }
                return {
                    action: 'recall',
                    reason: 'low_supply',
                    targetMapId: null,
                    state: nextState
                };
            }
            if (inTown && poor) {
                return {
                    action: 'noop',
                    reason: 'no_funds_wait',
                    targetMapId: null,
                    state: nextState
                };
            }
        }

        var bossActive = !!(ctx.bossHuntActive || ctx.bossAvoidActive);

        // 5. 連續死亡降圖守衛
        if (nextState.deathTimesMs.length >= config.deathThreshold) {
            if (bossActive) {
                return {
                    action: 'noop',
                    reason: 'boss_mutex',
                    targetMapId: null,
                    state: nextState
                };
            }
            var safeMapId = ctx.safeMapId ? String(ctx.safeMapId) : '';
            if (safeMapId && safeMapId !== ctx.currentMapId && nextState.switchesToday < config.maxSwitchesPerDay) {
                return {
                    action: 'downgrade',
                    reason: 'death_streak',
                    targetMapId: safeMapId,
                    state: nextState
                };
            }
            return {
                action: 'recall',
                reason: 'death_streak',
                targetMapId: null,
                state: nextState
            };
        }

        // 6. 一般切圖節流與互斥
        if (bossActive) {
            return {
                action: 'noop',
                reason: 'boss_mutex',
                targetMapId: null,
                state: nextState
            };
        }
        if (nextState.switchesToday >= config.maxSwitchesPerDay) {
            return {
                action: 'noop',
                reason: 'daily_cap',
                targetMapId: null,
                state: nextState
            };
        }
        if (nextState.mapEnteredMs > 0 && (now - nextState.mapEnteredMs) < config.minStaySec * 1000) {
            return {
                action: 'noop',
                reason: 'min_stay',
                targetMapId: null,
                state: nextState
            };
        }
        if (nextState.lastSwitchMs > 0 && (now - nextState.lastSwitchMs) < config.switchCooldownSec * 1000) {
            return {
                action: 'noop',
                reason: 'cooldown',
                targetMapId: null,
                state: nextState
            };
        }

        // 7. 推圖比較
        var recs = Array.isArray(ctx.recommendations) ? ctx.recommendations : [];
        if (!recs.length) {
            return {
                action: 'noop',
                reason: 'no_data',
                targetMapId: null,
                state: nextState
            };
        }
        var best = recs[0];
        if (!best || !best.mapId) {
            return {
                action: 'noop',
                reason: 'no_data',
                targetMapId: null,
                state: nextState
            };
        }
        if (best.mapId === ctx.currentMapId) {
            return {
                action: 'noop',
                reason: 'already_best',
                targetMapId: null,
                state: nextState
            };
        }

        var curRec = null;
        for (var ri = 0; ri < recs.length; ri++) {
            if (recs[ri] && recs[ri].mapId === ctx.currentMapId) {
                curRec = recs[ri];
                break;
            }
        }
        if (curRec && best.score <= curRec.score * config.improveRatio) {
            return {
                action: 'noop',
                reason: 'marginal',
                targetMapId: null,
                state: nextState
            };
        }

        return {
            action: 'switch',
            reason: 'better_map',
            targetMapId: best.mapId,
            state: nextState
        };
    }

    function commitAction(state, decision, nowMs) {
        var now = finiteOr(nowMs, Date.now());
        var next = cloneState(state);
        if (!decision) return next;
        if (decision.action === 'switch' || decision.action === 'downgrade') {
            next.lastSwitchMs = now;
            next.mapEnteredMs = now;
            next.switchesToday += 1;
            if (decision.action === 'downgrade') {
                next.deathTimesMs = [];
            }
        } else if (decision.action === 'recall') {
            next.lastRecallMs = now;
            if (decision.reason === 'no_funds_stop') {
                next.recallLatchNoFunds = true;
            }
            if (decision.reason === 'death_streak') {
                next.deathTimesMs = [];
            }
        }
        return next;
    }

    function noteManualAction(state, nowMs, mapChanged) {
        var now = finiteOr(nowMs, Date.now());
        var next = cloneState(state);
        next.lastManualMs = now;
        if (mapChanged) {
            next.mapEnteredMs = now;
        }
        return next;
    }

    // ── 瀏覽器執行層（純邏輯與 Node 測試不會進入此區塊） ──────────────
    var hooksInstalled = false;
    var executingFlag = false;
    var liveCfg = normalizeConfig(DEFAULT_CONFIG);
    var liveState = createInitialState();
    var decisionLog = [];
    var prevDeadFlag = false;

    function isEnabled() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    function loadPersisted() {
        try {
            if (typeof localStorage === 'undefined') return;
            var rawC = localStorage.getItem(CFG_LS_KEY);
            if (rawC) liveCfg = normalizeConfig(JSON.parse(rawC));
            var rawS = localStorage.getItem(STATE_LS_KEY);
            if (rawS) liveState = cloneState(JSON.parse(rawS));
        } catch (e) {}
    }

    function saveCfg() {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(CFG_LS_KEY, JSON.stringify(liveCfg));
            }
        } catch (e) {}
    }

    function saveState() {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(STATE_LS_KEY, JSON.stringify(liveState));
            }
        } catch (e) {}
    }

    function pushLog(entry) {
        var now = finiteOr(entry && entry.ts, Date.now());
        var top = decisionLog[0];
        if (top && top.action === entry.action && top.reason === entry.reason && (now - top.ts) < LOG_DEDUPE_MS && top.executed === entry.executed) {
            return;
        }
        decisionLog.unshift(entry);
        if (decisionLog.length > MAX_LOGS) {
            decisionLog.length = MAX_LOGS;
        }
    }

    function resolveMapName(mapId) {
        try {
            if (typeof DB !== 'undefined' && DB.maps && DB.maps[mapId] && DB.maps[mapId].n) {
                return DB.maps[mapId].n;
            }
        } catch (e) {}
        return mapId || '';
    }

    function findMapDefInCategories(mapId) {
        try {
            if (typeof MAP_CATEGORIES === 'undefined' || !MAP_CATEGORIES) return null;
            var cats = Object.keys(MAP_CATEGORIES);
            for (var i = 0; i < cats.length; i++) {
                var list = MAP_CATEGORIES[cats[i]];
                if (!Array.isArray(list)) continue;
                for (var j = 0; j < list.length; j++) {
                    if (list[j] && list[j].v === mapId) return list[j];
                }
            }
        } catch (e) {}
        return null;
    }

    function detectLiveMode() {
        try {
            if (root.MOD_RPG) {
                if (typeof root.MOD_RPG.isOpen === 'function') {
                    if (root.MOD_RPG.isOpen()) return 'rpg';
                } else if (typeof root.MOD_RPG.getState === 'function') {
                    var st = root.MOD_RPG.getState();
                    if (st && st.open) return 'rpg';
                }
            }
            if (root.MOD_RUNTIME && typeof root.MOD_RUNTIME.getStatus === 'function') {
                var rt = root.MOD_RUNTIME.getStatus();
                if (rt && rt.mode && rt.mode !== 'IDLE') {
                    return String(rt.mode).toLowerCase();
                }
            }
        } catch (e) {}
        return 'idle';
    }

    function countSelectedPotions() {
        try {
            if (typeof player === 'undefined' || !player || !Array.isArray(player.inv)) return 0;
            var sel = (typeof document !== 'undefined') ? document.getElementById('set-pot') : null;
            var potId = (sel && sel.value) ? sel.value : 'potion_heal';
            var total = 0;
            for (var i = 0; i < player.inv.length; i++) {
                var it = player.inv[i];
                if (it && it.id === potId) {
                    total += Math.max(1, Math.floor(finiteOr(it.cnt, 1)));
                }
            }
            return total;
        } catch (e) {
            return 0;
        }
    }

    function getLiveRecommendations(goal) {
        try {
            if (!root.MOD_ANALYTICS || typeof root.MOD_ANALYTICS.summarize !== 'function') return [];
            var roleName = null;
            if (typeof player !== 'undefined' && player && player.cls) {
                roleName = player.name || player.cls;
            }
            var sum = root.MOD_ANALYTICS.summarize({
                windowKey: '7d',
                sourceMode: 'idle',
                roleName: roleName
            });
            return evaluateMapRecommendations((sum && sum.rows) || [], goal || liveCfg.goal, { roleName: roleName });
        } catch (e) {
            return [];
        }
    }

    function buildBrowserContext() {
        var mode = detectLiveMode();
        var hasPlayer = typeof player !== 'undefined' && !!player && !!player.cls;
        if (!hasPlayer || mode !== 'idle') {
            prevDeadFlag = false;
            return { mode: mode, hasPlayer: hasPlayer };
        }
        var curMap = (typeof mapState !== 'undefined' && mapState && mapState.current) ? String(mapState.current) : 'town_ti';
        var inTown = curMap.indexOf('town_') === 0;
        var isDeadNow = !!player.dead;
        var deathEdge = isDeadNow && !prevDeadFlag;
        prevDeadFlag = isDeadNow;

        var bossHunt = false;
        try {
            if (root.AFK_BOSSRING && typeof root.AFK_BOSSRING.huntActive === 'function') {
                bossHunt = !!root.AFK_BOSSRING.huntActive();
            }
        } catch (e) {}

        var bossAvoid = false;
        try {
            if (root.AFK_BOSSAVOID && typeof root.AFK_BOSSAVOID.shouldAvoid === 'function' && typeof mapState !== 'undefined' && mapState && Array.isArray(mapState.mobs)) {
                bossAvoid = mapState.mobs.some(function (m) {
                    return m && m.boss && !m._dead && root.AFK_BOSSAVOID.shouldAvoid(m);
                });
            }
        } catch (e) {}

        var recs = getLiveRecommendations(liveCfg.goal);
        var safeList = getLiveRecommendations('safe');

        return {
            mode: mode,
            hasPlayer: true,
            currentMapId: curMap,
            inTown: inTown,
            gold: finiteOr(player.gold, 0),
            potions: countSelectedPotions(),
            deathEdge: deathEdge,
            bossHuntActive: bossHunt,
            bossAvoidActive: bossAvoid,
            recommendations: recs,
            safeMapId: (safeList[0] && safeList[0].mapId) ? safeList[0].mapId : null
        };
    }

    function runTick() {
        if (!isEnabled()) return;
        var now = Date.now();
        var ctx = buildBrowserContext();
        var dec = evaluateTickDecision(liveState, ctx, now, liveCfg);
        liveState = dec.state;

        if (dec.action === 'noop') {
            if (ctx.hasPlayer && ctx.mode === 'idle') saveState();
            return;
        }

        if (!liveCfg.autoExecute) {
            saveState();
            pushLog({
                ts: now,
                action: dec.action,
                reason: dec.reason,
                targetMapId: dec.targetMapId,
                targetMapName: dec.targetMapId ? resolveMapName(dec.targetMapId) : '',
                executed: false,
                note: '建議模式（未開啟自動執行）'
            });
            return;
        }

        if (dec.action === 'switch' || dec.action === 'downgrade') {
            var target = dec.targetMapId;
            var def = findMapDefInCategories(target);
            var canSelect = !!def && (typeof mapOptDisabled !== 'function' || !mapOptDisabled(def));
            if (!canSelect || typeof setMapSelectors !== 'function' || typeof changeMap !== 'function') {
                if (typeof setMapSelectors !== 'function' || typeof changeMap !== 'function') {
                    console.warn('[MOD_SMART_AFK] 找不到 setMapSelectors 或 changeMap，已略過自動切圖');
                }
                saveState();
                pushLog({
                    ts: now,
                    action: dec.action,
                    reason: dec.reason,
                    targetMapId: target,
                    targetMapName: resolveMapName(target),
                    executed: false,
                    note: '目標地圖目前無法進入'
                });
                return;
            }
            executingFlag = true;
            try {
                setMapSelectors(target);
                changeMap();
            } finally {
                executingFlag = false;
            }
            var curAfter = (typeof mapState !== 'undefined' && mapState) ? mapState.current : '';
            if (curAfter === target) {
                liveState = commitAction(liveState, dec, now);
                saveState();
                pushLog({
                    ts: now,
                    action: dec.action,
                    reason: dec.reason,
                    targetMapId: target,
                    targetMapName: resolveMapName(target),
                    executed: true,
                    note: '已自動切換獵場'
                });
            } else {
                saveState();
                pushLog({
                    ts: now,
                    action: dec.action,
                    reason: dec.reason,
                    targetMapId: target,
                    targetMapName: resolveMapName(target),
                    executed: false,
                    note: '切換未生效（可能受狀態限制）'
                });
            }
        } else if (dec.action === 'recall') {
            if (typeof returnToTown !== 'function') {
                console.warn('[MOD_SMART_AFK] 找不到 returnToTown，已略過回城');
                saveState();
                return;
            }
            executingFlag = true;
            try {
                returnToTown();
            } finally {
                executingFlag = false;
            }
            liveState = commitAction(liveState, dec, now);
            saveState();
            pushLog({
                ts: now,
                action: dec.action,
                reason: dec.reason,
                targetMapId: null,
                targetMapName: '村莊安全區',
                executed: true,
                note: '已自動回城補給'
            });
        }
    }

    function installBrowserHooks() {
        if (hooksInstalled || typeof window === 'undefined' || typeof document === 'undefined') return;
        hooksInstalled = true;

        if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
            root.AFK_TOGGLES.register({
                id: TOGGLE_ID,
                name: '智慧掛機 2.0 推圖與風險守衛',
                desc: '分析放置效率排行、提示補給與連死風險，並支援安全節流自動切圖',
                group: '遊戲玩法',
                def: true
            });
        }

        loadPersisted();

        if (typeof window.changeMap === 'function' && !window.changeMap.__modSmartAfk) {
            var origChangeMap = window.changeMap;
            window.changeMap = function (force) {
                var prevMap = (typeof mapState !== 'undefined' && mapState) ? mapState.current : '';
                var res = origChangeMap.apply(this, arguments);
                try {
                    if (isEnabled() && !executingFlag && !force) {
                        var nextMap = (typeof mapState !== 'undefined' && mapState) ? mapState.current : '';
                        liveState = noteManualAction(liveState, Date.now(), nextMap !== prevMap);
                        saveState();
                    }
                } catch (e) {}
                return res;
            };
            window.changeMap.__modSmartAfk = true;
        }

        if (typeof window.returnToTown === 'function' && !window.returnToTown.__modSmartAfk) {
            var origReturn = window.returnToTown;
            window.returnToTown = function () {
                var prevMap = (typeof mapState !== 'undefined' && mapState) ? mapState.current : '';
                var res = origReturn.apply(this, arguments);
                try {
                    if (isEnabled() && !executingFlag) {
                        var nextMap = (typeof mapState !== 'undefined' && mapState) ? mapState.current : '';
                        liveState = noteManualAction(liveState, Date.now(), nextMap !== prevMap);
                        saveState();
                    }
                } catch (e) {}
                return res;
            };
            window.returnToTown.__modSmartAfk = true;
        }

        setInterval(runTick, 5000);
    }

    return {
        DEFAULT_CONFIG: DEFAULT_CONFIG,
        ACTION_LABELS: ACTION_LABELS,
        REASON_LABELS: REASON_LABELS,
        normalizeConfig: normalizeConfig,
        taipeiDayKey: taipeiDayKey,
        createInitialState: createInitialState,
        evaluateMapRecommendations: evaluateMapRecommendations,
        evaluateTickDecision: evaluateTickDecision,
        commitAction: commitAction,
        noteManualAction: noteManualAction,
        installBrowserHooks: installBrowserHooks,
        getConfig: function () { return Object.assign({}, liveCfg); },
        setConfig: function (patch) {
            liveCfg = normalizeConfig(Object.assign({}, liveCfg, patch || {}));
            saveCfg();
            return Object.assign({}, liveCfg);
        },
        getLog: function () { return decisionLog.slice(); },
        getRecommendations: getLiveRecommendations,
        getState: function () { return cloneState(liveState); }
    };
});
