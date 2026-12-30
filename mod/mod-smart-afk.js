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
    var CFG_V2_PREFIX = 'mod_smart_afk_cfg_v2__';
    var STATE_V2_PREFIX = 'mod_smart_afk_state_v2__';
    var PRESET_V1_PREFIX = 'mod_smart_afk_preset_v1__';
    var MAX_LOGS = 30;
    var LOG_DEDUPE_MS = 60000;

    // v6.0.4 懶人模式嚴格 5 項安全白名單契約（絕不碰裝備、賣裝、上鎖、強化、倉庫、小隊戰術）
    var LAZY_MANAGED_KEYS = Object.freeze(['goal', 'autoExecute', 'setHpPot', 'setAutoBuyPot', 'setAutoBuyArrow']);
    var LAZY_PRESETS = Object.freeze({
        safe: Object.freeze({
            id: 'safe', label: '穩健長掛', badge: '80% 喝水',
            desc: '零死亡優先、高血線補水（安全區待命不自動出城）',
            values: Object.freeze({ goal: 'safe', autoExecute: true, setHpPot: 80, setAutoBuyPot: true, setAutoBuyArrow: true })
        }),
        exp: Object.freeze({
            id: 'exp', label: '全力衝等', badge: '70% 喝水',
            desc: '經驗效率優先並兼顧風險，適合主力衝等練功',
            values: Object.freeze({ goal: 'exp', autoExecute: true, setHpPot: 70, setAutoBuyPot: true, setAutoBuyArrow: true })
        }),
        gold: Object.freeze({
            id: 'gold', label: '刷金打寶', badge: '65% 喝水',
            desc: '淨金幣收益優先、節省補給開銷，適合累積資源',
            values: Object.freeze({ goal: 'gold', autoExecute: true, setHpPot: 65, setAutoBuyPot: true, setAutoBuyArrow: true })
        })
    });
    var LAZY_PRESET_ORDER = Object.freeze(['safe', 'exp', 'gold']);
    var BLOCKED_MAP_IDS = Object.freeze({ rift_battle: true, afk_dummy: true });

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
        blocked_zone: '目前位於特殊副本或受限狀態，暫停自動介入',
        in_town: '目前位於村莊安全區，維持待命不自動出城',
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

        // 1. 非放置模式、無角色或受限副本／狀態：強制完全靜默且不改狀態
        if (!ctx || ctx.mode !== 'idle' || !ctx.hasPlayer) {
            return {
                action: 'noop',
                reason: 'not_idle',
                targetMapId: null,
                state: cloneState(state)
            };
        }
        if (ctx.blockedZone) {
            return {
                action: 'noop',
                reason: 'blocked_zone',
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

        // 4. 補給與保底金幣守衛（v6.0.5 P1-1：若已開自動買水且原版實際買得起下一批，直接略過缺水召回，避免低金幣角色誤回村後卡城整晚）
        var autoPotCovers = !!(ctx.autoBuyPot === true && ctx.canAffordNextPotBatch === true);
        if (lowSupply && !autoPotCovers) {
            if (!inTown && poor) {
                if (nextState.recallLatchNoFunds) {
                    return { action: 'noop', reason: 'no_funds_latched', targetMapId: null, state: nextState };
                }
                return { action: 'recall', reason: 'no_funds_stop', targetMapId: null, state: nextState };
            }
            if (!inTown && !poor) {
                if (nextState.lastRecallMs > 0 && (now - nextState.lastRecallMs) < config.recallCooldownSec * 1000) {
                    return { action: 'noop', reason: 'recall_cooldown', targetMapId: null, state: nextState };
                }
                return { action: 'recall', reason: 'low_supply', targetMapId: null, state: nextState };
            }
            if (inTown && poor) {
                return { action: 'noop', reason: 'no_funds_wait', targetMapId: null, state: nextState };
            }
        }

        // 4.5 位於村莊安全區：不擅自自動切圖出城打怪
        if (inTown) {
            return {
                action: 'noop',
                reason: 'in_town',
                targetMapId: null,
                state: nextState
            };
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
    var applyingLazyFlag = false;
    var activeRoleScope = '';
    var liveCfg = normalizeConfig(DEFAULT_CONFIG);
    var liveState = createInitialState();
    var livePreset = { mode: 'custom', backup: null, updatedAt: 0, lastReason: '' };
    var decisionLog = [];
    var prevDeadFlag = false;

    function isEnabled() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    function sanitizeScopeToken(raw) {
        return String(raw == null ? '' : raw).replace(/[^a-zA-Z0-9_\-\u4e00-\u9fff]/g, '_').slice(0, 48);
    }

    function resolveRoleScope(p, slot) {
        var pl = p !== undefined ? p : (typeof player !== 'undefined' ? player : null);
        if (!pl || !pl.cls) return '';
        var sl = slot !== undefined ? slot : (typeof currentSlot !== 'undefined' ? currentSlot : null);
        var slotPart = (sl != null && sl !== '') ? ('s' + sanitizeScopeToken(sl)) : 's0';
        var fp = pl.enSeed ? ('seed_' + sanitizeScopeToken(pl.enSeed)) : (sanitizeScopeToken(pl.cls) + '_' + sanitizeScopeToken(pl.name || 'hero'));
        return slotPart + '_' + fp;
    }

    function getStorageKeys(scope) {
        if (!scope) {
            return { cfg: CFG_LS_KEY, state: STATE_LS_KEY, preset: '' };
        }
        return {
            cfg: CFG_V2_PREFIX + scope,
            state: STATE_V2_PREFIX + scope,
            preset: PRESET_V1_PREFIX + scope
        };
    }

    function normalizePresetRecord(rec) {
        var src = (rec && typeof rec === 'object') ? rec : {};
        var mode = LAZY_PRESETS[src.mode] ? src.mode : 'custom';
        var bk = null;
        if (src.backup && typeof src.backup === 'object') {
            bk = {
                goal: (src.backup.goal === 'exp' || src.backup.goal === 'gold' || src.backup.goal === 'safe') ? src.backup.goal : DEFAULT_CONFIG.goal,
                autoExecute: src.backup.autoExecute === true,
                setHpPot: Math.max(0, Math.min(100, Math.floor(finiteOr(src.backup.setHpPot, 70)))),
                setAutoBuyPot: src.backup.setAutoBuyPot === true,
                setAutoBuyArrow: src.backup.setAutoBuyArrow === true
            };
        }
        return {
            mode: mode,
            backup: bk,
            updatedAt: finiteOr(src.updatedAt, 0),
            lastReason: typeof src.lastReason === 'string' ? src.lastReason : ''
        };
    }

    function resolveStorage(deps) {
        if (deps && deps.storage) return deps.storage;
        return typeof localStorage !== 'undefined' ? localStorage : null;
    }

    function writeStorageSafe(st, key, val) {
        if (!st || !key) return true;
        try {
            st.setItem(key, val);
            return true;
        } catch (e) {
            return false;
        }
    }

    function loadPersistedForScope(scope, stOverride) {
        var st = stOverride || resolveStorage();
        var scopeChanged = (scope || '') !== activeRoleScope;
        liveCfg = normalizeConfig(DEFAULT_CONFIG);
        liveState = createInitialState();
        livePreset = normalizePresetRecord(null);
        if (scopeChanged) decisionLog = [];
        activeRoleScope = scope || '';
        if (!st) return;
        var keys = getStorageKeys(activeRoleScope);
        try {
            var rawC = st.getItem(keys.cfg);
            if (rawC) {
                liveCfg = normalizeConfig(JSON.parse(rawC));
            } else if (activeRoleScope) {
                // 首次升級：獨立複製舊全域設定給此角色，並維持 mode='custom' 不覆蓋老玩家偏好
                var legacyC = st.getItem(CFG_LS_KEY);
                if (legacyC) {
                    liveCfg = normalizeConfig(JSON.parse(legacyC));
                    writeStorageSafe(st, keys.cfg, JSON.stringify(liveCfg));
                }
            }
        } catch (eC) {}
        try {
            var rawS = st.getItem(keys.state);
            if (rawS) liveState = cloneState(JSON.parse(rawS));
        } catch (eS) {}
        try {
            if (keys.preset) {
                var rawP = st.getItem(keys.preset);
                if (rawP) livePreset = normalizePresetRecord(JSON.parse(rawP));
            }
        } catch (eP) {}
    }

    function syncActiveRoleScope(deps) {
        var pl = (deps && deps.player !== undefined) ? deps.player : (typeof player !== 'undefined' ? player : null);
        var sl = (deps && deps.currentSlot !== undefined) ? deps.currentSlot : (typeof currentSlot !== 'undefined' ? currentSlot : null);
        var st = resolveStorage(deps);
        var nextScope = resolveRoleScope(pl, sl);
        if (nextScope !== activeRoleScope || (deps && deps.storage)) {
            loadPersistedForScope(nextScope, st);
        }
        return activeRoleScope;
    }

    function loadPersisted() { loadPersistedForScope(resolveRoleScope()); }

    function saveBucket(kind, obj, deps) {
        var keys = getStorageKeys(activeRoleScope);
        return writeStorageSafe(resolveStorage(deps), keys[kind], JSON.stringify(obj));
    }
    function saveCfg(deps) { return saveBucket('cfg', liveCfg, deps); }
    function saveState(deps) { return saveBucket('state', liveState, deps); }
    function savePreset(deps) { return saveBucket('preset', livePreset, deps); }

    // ── 懶人模式 5 項白名單讀寫與原子交易（v6.0.4） ────────────────────
    function getDoc(deps) {
        return (deps && deps.document !== undefined) ? deps.document : (typeof document !== 'undefined' ? document : null);
    }

    function readManagedDomControls(deps) {
        var doc = getDoc(deps);
        if (!doc || typeof doc.getElementById !== 'function') return null;
        var hpEl = doc.getElementById('set-hp-pot');
        var potEl = doc.getElementById('set-auto-buy-pot');
        var arrEl = doc.getElementById('set-auto-buy-arrow');
        return (hpEl && potEl && arrEl) ? { hpEl: hpEl, potEl: potEl, arrEl: arrEl } : null;
    }

    function readCurrentManagedValues(pl, deps) {
        var ctrls = readManagedDomControls(deps);
        var cfgObj = (pl && pl.config && typeof pl.config === 'object') ? pl.config : {};
        return {
            goal: liveCfg.goal,
            autoExecute: liveCfg.autoExecute === true,
            setHpPot: Math.max(0, Math.min(100, Math.floor(finiteOr(ctrls ? ctrls.hpEl.value : cfgObj.setHpPot, 70)))),
            setAutoBuyPot: ctrls ? !!ctrls.potEl.checked : !!cfgObj.setAutoBuyPot,
            setAutoBuyArrow: ctrls ? !!ctrls.arrEl.checked : !!cfgObj.setAutoBuyArrow
        };
    }

    function writeManagedTargets(vals, pl, deps) {
        var ctrls = readManagedDomControls(deps);
        if (ctrls) {
            ctrls.hpEl.value = String(vals.setHpPot);
            ctrls.potEl.checked = !!vals.setAutoBuyPot;
            ctrls.arrEl.checked = !!vals.setAutoBuyArrow;
        }
        if (pl) {
            if (!pl.config || typeof pl.config !== 'object') pl.config = {};
            pl.config.setHpPot = String(vals.setHpPot);
            pl.config.setAutoBuyPot = !!vals.setAutoBuyPot;
            pl.config.setAutoBuyArrow = !!vals.setAutoBuyArrow;
        }
    }

    function checkLazyWriteGate(deps) {
        var enabled = (deps && typeof deps.isEnabled === 'function') ? !!deps.isEnabled() : isEnabled();
        if (!enabled) return { ok: false, reason: 'toggle_disabled', message: '智慧掛機模組已於開關停用，請先至系統設定重新啟用。' };
        var pl = (deps && deps.player !== undefined) ? deps.player : (typeof player !== 'undefined' ? player : null);
        if (!pl || !pl.cls) return { ok: false, reason: 'no_player', message: '尚未載入角色，請先登入角色再套用模式。' };
        var rt = (deps && deps.runtime !== undefined) ? deps.runtime : root.MOD_RUNTIME;
        if (rt && typeof rt.canWriteNow === 'function') {
            var cw = rt.canWriteNow();
            if (!cw || !cw.ok) return { ok: false, reason: (cw && cw.reason) || 'not_active_writer', message: '目前為唯讀分頁或寫入鎖受限，已停止寫入。' };
        }
        var afkObj = (deps && deps.afk !== undefined) ? deps.afk : root.__afk;
        if (afkObj && typeof afkObj.busy === 'function' && afkObj.busy()) {
            return { ok: false, reason: 'offline_busy', message: '離線結算進行中，請稍候完成後再切換模式。' };
        }
        if (getDoc(deps) && !readManagedDomControls(deps)) {
            return { ok: false, reason: 'controls_missing', message: '自動化設定控制項尚未就緒，請稍候再試。' };
        }
        return { ok: true, player: pl };
    }

    function runSaveGameChecked(deps) {
        var fn = (deps && deps.saveGame !== undefined) ? deps.saveGame : (typeof saveGame === 'function' ? saveGame : null);
        if (!fn) return true;
        try { return fn() !== false; } catch (e) { return false; }
    }

    function getLazyModeStatus(deps) {
        syncActiveRoleScope(deps);
        var pl = (deps && deps.player !== undefined) ? deps.player : (typeof player !== 'undefined' ? player : null);
        var enabled = (deps && typeof deps.isEnabled === 'function') ? !!deps.isEnabled() : isEnabled();
        var curVals = readCurrentManagedValues(pl, deps);
        var activeMode = livePreset.mode;
        if (activeMode !== 'custom' && LAZY_PRESETS[activeMode]) {
            var t = LAZY_PRESETS[activeMode].values;
            if (curVals.goal !== t.goal || curVals.autoExecute !== t.autoExecute || curVals.setHpPot !== t.setHpPot || curVals.setAutoBuyPot !== t.setAutoBuyPot || curVals.setAutoBuyArrow !== t.setAutoBuyArrow) {
                activeMode = 'custom';
            }
        }
        return {
            enabled: enabled, roleScope: activeRoleScope, mode: activeMode,
            modeLabel: LAZY_PRESETS[activeMode] ? LAZY_PRESETS[activeMode].label : '自訂',
            hasBackup: !!livePreset.backup,
            backup: livePreset.backup ? Object.assign({}, livePreset.backup) : null,
            current: curVals, lastReason: livePreset.lastReason || ''
        };
    }

    function commitManagedTransition(pl, nextVals, nextPreset, deps, failMsg) {
        var prevCfg = Object.assign({}, liveCfg);
        var prevPreset = normalizePresetRecord(livePreset);
        var prevVals = readCurrentManagedValues(pl, deps);
        var prevCfgSlice = (pl.config && typeof pl.config === 'object') ? {
            setHpPot: pl.config.setHpPot, setAutoBuyPot: pl.config.setAutoBuyPot, setAutoBuyArrow: pl.config.setAutoBuyArrow
        } : null;
        applyingLazyFlag = true;
        try {
            liveCfg = normalizeConfig(Object.assign({}, liveCfg, { goal: nextVals.goal, autoExecute: nextVals.autoExecute }));
            livePreset = nextPreset;
            writeManagedTargets(nextVals, pl, deps);
            if (!saveCfg(deps) || !savePreset(deps) || !runSaveGameChecked(deps)) {
                liveCfg = prevCfg;
                livePreset = prevPreset;
                if (readManagedDomControls(deps)) writeManagedTargets(prevVals, null, deps);
                if (prevCfgSlice && pl.config) {
                    pl.config.setHpPot = prevCfgSlice.setHpPot;
                    pl.config.setAutoBuyPot = prevCfgSlice.setAutoBuyPot;
                    pl.config.setAutoBuyArrow = prevCfgSlice.setAutoBuyArrow;
                }
                saveCfg(deps);
                savePreset(deps);
                return { ok: false, reason: 'save_failed', rolledBack: true, message: failMsg };
            }
            return { ok: true };
        } finally {
            applyingLazyFlag = false;
        }
    }

    function applyLazyPreset(presetId, deps) {
        syncActiveRoleScope(deps);
        var preset = LAZY_PRESETS[presetId];
        if (!preset) return { ok: false, reason: 'invalid_preset', message: '不支援的掛機模式。' };
        var gate = checkLazyWriteGate(deps);
        if (!gate.ok) return gate;
        var prevVals = readCurrentManagedValues(gate.player, deps);
        // v6.0.5 P2-4：若原本處於自訂模式（或尚未備份），重新記錄套用前的當下 5 項設定；於懶人模式間連切則保留首次原值
        var nextBackup = (livePreset.mode === 'custom' || !livePreset.backup)
            ? Object.assign({}, prevVals)
            : Object.assign({}, livePreset.backup);
        var tr = commitManagedTransition(gate.player, preset.values, {
            mode: preset.id, backup: nextBackup, updatedAt: Date.now(), lastReason: 'applied_' + preset.id
        }, deps, '儲存設定失敗，已完整還原原本設定。');
        if (!tr.ok) return tr;
        return {
            ok: true, mode: preset.id, label: preset.label,
            values: Object.assign({}, preset.values), hasBackup: true,
            message: '已套用「' + preset.label + '」（喝水 ' + preset.values.setHpPot + '%、自動買水與補箭已開啟）。'
        };
    }

    function restoreLazyBackup(deps) {
        syncActiveRoleScope(deps);
        var gate = checkLazyWriteGate(deps);
        if (!gate.ok) return gate;
        if (!livePreset.backup) return { ok: false, reason: 'no_backup', message: '目前沒有可還原的原本設定備份。' };
        var target = Object.assign({}, livePreset.backup);
        var tr = commitManagedTransition(gate.player, target, {
            mode: 'custom', backup: null, updatedAt: Date.now(), lastReason: 'restored_backup'
        }, deps, '還原寫入存檔失敗，已維持目前狀態。');
        if (!tr.ok) return tr;
        return { ok: true, mode: 'custom', values: target, message: '已還原套用懶人模式前的 5 項原本設定。' };
    }

    function onManagedControlChanged(fieldKey, nextVal, deps) {
        if (applyingLazyFlag) return false;
        syncActiveRoleScope(deps);
        var prevMode = livePreset.mode;
        var changed = false;
        // v6.0.5 P1-4：不論操作順序（即使先前改過喝水線已退回 custom），手動關閉自動買水一律同步關閉自動切圖
        if (fieldKey === 'setAutoBuyPot' && nextVal === false) {
            if (liveCfg.autoExecute) {
                liveCfg = normalizeConfig(Object.assign({}, liveCfg, { autoExecute: false }));
                saveCfg(deps);
                pushLog({ ts: Date.now(), action: 'noop', reason: 'manual_grace', targetMapId: null, targetMapName: '', executed: false, note: '已手動關閉自動買水，自動關閉自動切圖' });
                changed = true;
            }
            if (prevMode !== 'custom') {
                livePreset.mode = 'custom';
                livePreset.updatedAt = Date.now();
                livePreset.lastReason = 'auto_buy_pot_disabled';
                savePreset(deps);
                changed = true;
            }
        } else if (prevMode !== 'custom') {
            livePreset.mode = 'custom';
            livePreset.updatedAt = Date.now();
            livePreset.lastReason = 'manual_override_' + String(fieldKey || 'unknown');
            savePreset(deps);
            changed = true;
        }
        if (changed && root.L1_WIN_MGR && typeof root.L1_WIN_MGR.refreshAssistant === 'function') {
            try { root.L1_WIN_MGR.refreshAssistant(); } catch (eRf) {}
        }
        return changed;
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

    function computeAutoBuyPotState(gold, potCount) {
        var autoBuy = false;
        var canAfford = false;
        try {
            var chk = (typeof document !== 'undefined') ? document.getElementById('set-auto-buy-pot') : null;
            if (chk) autoBuy = !!chk.checked;
            else if (typeof player !== 'undefined' && player && player.config) autoBuy = !!player.config.setAutoBuyPot;
            if (!autoBuy) return { autoBuyPot: false, canAffordNextPotBatch: false };
            var sel = (typeof document !== 'undefined') ? document.getElementById('set-pot') : null;
            var potId = (sel && sel.value) ? sel.value : 'potion_heal';
            var itemDef = (typeof DB !== 'undefined' && DB.items && DB.items[potId]) ? DB.items[potId] : null;
            var baseP = (itemDef && Number(itemDef.p)) ? Number(itemDef.p) : 30;
            var unitP = (typeof shopPrice === 'function') ? Number(shopPrice(baseP)) : baseP;
            if (!Number.isFinite(unitP) || unitP <= 0) unitP = 30;
            var needed = Math.max(1, 100 - Math.max(0, Math.floor(finiteOr(potCount, 0))));
            var batchCost = needed * unitP;
            // v6.0.5 P1-1：對齊原版 autoActions() 補貨條件（金幣足以補到 100 瓶即交由原版自動買水，不另扣保底誤召回）
            canAfford = gold >= batchCost;
        } catch (e) {}
        return { autoBuyPot: autoBuy, canAffordNextPotBatch: canAfford };
    }

    function isSpecialBlockedZone(curMap) {
        if (!curMap) return true;
        if (BLOCKED_MAP_IDS[curMap]) return true;
        try {
            if (typeof currentRoleIsMercenary === 'function' && currentRoleIsMercenary()) return true;
            if (typeof DB !== 'undefined' && DB && DB.maps && !DB.maps[curMap]) return true;
        } catch (e) {}
        return false;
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
        var blockedZone = isSpecialBlockedZone(curMap);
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

        var goldNow = finiteOr(player.gold, 0);
        var potNow = countSelectedPotions();
        var autoPotInfo = computeAutoBuyPotState(goldNow, potNow);
        var recs = getLiveRecommendations(liveCfg.goal);
        var safeList = getLiveRecommendations('safe');

        return {
            mode: mode,
            hasPlayer: true,
            currentMapId: curMap,
            inTown: inTown,
            blockedZone: blockedZone,
            gold: goldNow,
            potions: potNow,
            autoBuyPot: autoPotInfo.autoBuyPot,
            canAffordNextPotBatch: autoPotInfo.canAffordNextPotBatch,
            deathEdge: deathEdge,
            bossHuntActive: bossHunt,
            bossAvoidActive: bossAvoid,
            recommendations: recs,
            safeMapId: (safeList[0] && safeList[0].mapId) ? safeList[0].mapId : null
        };
    }

    function runTick() {
        if (!isEnabled()) return;
        syncActiveRoleScope();
        try {
            if (root.MOD_RUNTIME && typeof root.MOD_RUNTIME.canWriteNow === 'function') {
                var cw = root.MOD_RUNTIME.canWriteNow();
                if (!cw || !cw.ok) return;
            }
            if (root.__afk && typeof root.__afk.busy === 'function' && root.__afk.busy()) return;
        } catch (eGate) {}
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

        // v6.0.4：監聽 3 項受管自動化控制項手改，一改立即退回自訂模式
        var bindCtrlWatch = function (id, field) {
            var el = document.getElementById(id);
            if (!el || el.__modSmartAfkWatch) return;
            el.__modSmartAfkWatch = true;
            el.addEventListener('change', function () {
                var val = el.type === 'checkbox' ? !!el.checked : el.value;
                onManagedControlChanged(field, val);
            });
        };
        bindCtrlWatch('set-hp-pot', 'setHpPot');
        bindCtrlWatch('set-auto-buy-pot', 'setAutoBuyPot');
        bindCtrlWatch('set-auto-buy-arrow', 'setAutoBuyArrow');

        setInterval(runTick, 5000);
    }

    return {
        DEFAULT_CONFIG: DEFAULT_CONFIG,
        ACTION_LABELS: ACTION_LABELS,
        REASON_LABELS: REASON_LABELS,
        LAZY_MANAGED_KEYS: LAZY_MANAGED_KEYS,
        LAZY_PRESETS: LAZY_PRESETS,
        LAZY_PRESET_ORDER: LAZY_PRESET_ORDER,
        normalizeConfig: normalizeConfig,
        resolveRoleScope: resolveRoleScope,
        taipeiDayKey: taipeiDayKey,
        createInitialState: createInitialState,
        evaluateMapRecommendations: evaluateMapRecommendations,
        evaluateTickDecision: evaluateTickDecision,
        commitAction: commitAction,
        noteManualAction: noteManualAction,
        installBrowserHooks: installBrowserHooks,
        getLazyModeStatus: getLazyModeStatus,
        applyLazyPreset: applyLazyPreset,
        restoreLazyBackup: restoreLazyBackup,
        onManagedControlChanged: onManagedControlChanged,
        getConfig: function (deps) {
            syncActiveRoleScope(deps);
            return Object.assign({}, liveCfg);
        },
        setConfig: function (patch, deps) {
            syncActiveRoleScope(deps);
            var prev = Object.assign({}, liveCfg);
            var next = normalizeConfig(Object.assign({}, liveCfg, patch || {}));
            liveCfg = next;
            var persisted = saveCfg(deps);
            if (!persisted) {
                liveCfg = prev;
            } else if (!applyingLazyFlag && patch && (patch.goal !== undefined || patch.autoExecute !== undefined)) {
                if (prev.goal !== next.goal || prev.autoExecute !== next.autoExecute) {
                    onManagedControlChanged(patch.goal !== undefined ? 'goal' : 'autoExecute', patch.goal !== undefined ? next.goal : next.autoExecute, deps);
                }
            }
            var out = Object.assign({}, liveCfg);
            Object.defineProperty(out, 'persisted', { value: persisted, enumerable: false });
            return out;
        },
        getLog: function () { return decisionLog.slice(); },
        getRecommendations: getLiveRecommendations,
        getState: function (deps) {
            syncActiveRoleScope(deps);
            return cloneState(liveState);
        }
    };
});
