/**
 * mod/mod-assistant.js — v2.3.0 (MOD-11) 規則式本地遊戲助手
 *
 * - 無 DOM 依賴純規則核心（UMD：Node 單元測試與瀏覽器共用）
 * - 100% 本地演算，零外部 API 或網路請求
 * - 涵蓋 5 大偵測規則：補給預警、清倉減負、推圖效益、討伐冷卻、儲存與快照健康
 * - 嚴守繁體中文台灣在地用語與 AFK_TOGGLES 逃生門契約
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_ASSISTANT = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-assistant] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOGGLE_ID = 'mod_assistant';

    var ACTION_TARGETS = Object.freeze([
        'workbench:bag',
        'workbench:enhance',
        'workbench:analytics',
        'workbench:sim',
        'workbench:smartafk',
        'workbench:squad',
        'workbench:sandbox',
        'rpg:bosshall',
        'vault'
    ]);

    var DEFAULT_ASSIST_CFG = Object.freeze({
        minPotions: 50,
        minArrows: 200,
        junkThreshold: 15,
        bagFullPct: 85,
        improveRatio: 1.2,
        storageWarnPct: 75,
        storageCritPct: 90,
        snapshotStaleHours: 24
    });

    var LEVEL_RANK = Object.freeze({ high: 0, medium: 1, low: 2 });

    var FORBIDDEN_TERMS = Object.freeze(['坯子', '坯數', '單抽', '裸衝', '概率', '默認', '詞條', '拉滿', '信息', '界面']); // lint-allow-forbidden

    function containsForbiddenTerm(text) {
        var s = String(text == null ? '' : text);
        for (var i = 0; i < FORBIDDEN_TERMS.length; i++) {
            if (s.indexOf(FORBIDDEN_TERMS[i]) >= 0) return true;
        }
        return false;
    }

    function finiteOr(v, dft) {
        var n = Number(v);
        return Number.isFinite(n) ? n : dft;
    }

    function normalizeAssistCfg(c) {
        var src = (c && typeof c === 'object') ? c : {};
        return {
            minPotions: Math.max(0, finiteOr(src.minPotions, DEFAULT_ASSIST_CFG.minPotions)),
            minArrows: Math.max(0, finiteOr(src.minArrows, DEFAULT_ASSIST_CFG.minArrows)),
            junkThreshold: Math.max(1, finiteOr(src.junkThreshold, DEFAULT_ASSIST_CFG.junkThreshold)),
            bagFullPct: Math.max(10, Math.min(100, finiteOr(src.bagFullPct, DEFAULT_ASSIST_CFG.bagFullPct))),
            improveRatio: Math.max(1.0, finiteOr(src.improveRatio, DEFAULT_ASSIST_CFG.improveRatio)),
            storageWarnPct: Math.max(10, Math.min(100, finiteOr(src.storageWarnPct, DEFAULT_ASSIST_CFG.storageWarnPct))),
            storageCritPct: Math.max(10, Math.min(100, finiteOr(src.storageCritPct, DEFAULT_ASSIST_CFG.storageCritPct))),
            snapshotStaleHours: Math.max(1, finiteOr(src.snapshotStaleHours, DEFAULT_ASSIST_CFG.snapshotStaleHours))
        };
    }

    function isEnabled() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    /**
     * 純規則產生建議陣列（依 high > medium > low 嚴格穩定排序）
     */
    function generateAdvice(ctx, cfg) {
        if (!ctx || !ctx.player || !ctx.player.cls) return [];
        var c = normalizeAssistCfg(cfg);
        var items = [];

        // 規則 1：藥水與箭矢補給預警
        if (ctx.potions && ctx.potions.count !== undefined && ctx.potions.count !== null) {
            var potCnt = Math.max(0, finiteOr(ctx.potions.count, 0));
            if (potCnt < c.minPotions) {
                items.push({
                    id: 'supply_potion',
                    level: 'high',
                    title: '藥水存量偏低（剩餘 ' + potCnt + ' 瓶）',
                    detail: '低於安全水位 ' + c.minPotions + ' 瓶，建議補貨以免掛機斷補。',
                    actionLabel: '檢查背包補給',
                    actionTarget: 'workbench:bag'
                });
            }
        }
        if (ctx.arrows && ctx.arrows.usesBow) {
            var arrowCnt = Math.max(0, finiteOr(ctx.arrows.count, 0));
            if (arrowCnt < c.minArrows) {
                items.push({
                    id: 'supply_arrow',
                    level: 'high',
                    title: '箭矢庫存偏低（剩餘 ' + arrowCnt + ' 支）',
                    detail: '弓箭輸出職業建議保持 ' + c.minArrows + ' 支以上箭矢避免空手普攻。',
                    actionLabel: '前往背包整理',
                    actionTarget: 'workbench:bag'
                });
            }
        }

        // 規則 2：清倉減負建議
        if (ctx.bag && typeof ctx.bag === 'object') {
            var dispCnt = Math.max(0, Math.floor(finiteOr(ctx.bag.disposableCount, 0)));
            var used = Math.max(0, finiteOr(ctx.bag.usedSlots, 0));
            var cap = finiteOr(ctx.bag.capacity, 0);
            var fullPct = cap > 0 ? Math.round((used / cap) * 100) : 0;
            if (dispCnt >= c.junkThreshold || (cap > 0 && fullPct >= c.bagFullPct)) {
                items.push({
                    id: 'bag_cleanup',
                    level: 'medium',
                    title: '背包可清理多餘白裝（' + dispCnt.toLocaleString() + ' 件）',
                    detail: cap > 0
                        ? ('目前格數佔用 ' + fullPct + '%，建議執行安全清倉試跑。')
                        : ('可安全處置超過 ' + c.junkThreshold + ' 件重複裝備，建議打開工作台試跑。'),
                    actionLabel: '打開清倉試跑',
                    actionTarget: 'workbench:bag'
                });
            }
        }

        // 規則 3：推圖效益提升機會
        if (ctx.smartAfk && ctx.smartAfk.best && ctx.smartAfk.best.mapId) {
            var best = ctx.smartAfk.best;
            var curId = ctx.smartAfk.currentMapId ? String(ctx.smartAfk.currentMapId) : '';
            var curScore = Math.max(0, finiteOr(ctx.smartAfk.currentScore, 0));
            var bestScore = Math.max(0, finiteOr(best.score, 0));
            var zeroDeaths = finiteOr(best.deaths, 0) === 0;
            var significantlyBetter = curScore > 0 ? (bestScore >= curScore * c.improveRatio) : (bestScore > 0);
            if (best.mapId !== curId && zeroDeaths && significantlyBetter) {
                items.push({
                    id: 'map_upgrade',
                    level: 'medium',
                    title: '推薦切換至更佳獵場：' + String(best.mapName || best.mapId),
                    detail: '實測零死亡且單位時間效益較目前獵場顯著提升。',
                    actionLabel: '查看智慧掛機',
                    actionTarget: 'workbench:smartafk'
                });
            }
        }

        // 規則 4：討伐殿堂冷卻就緒
        if (ctx.bossHall && Array.isArray(ctx.bossHall.readyBosses) && ctx.bossHall.readyBosses.length > 0 && ctx.bossHall.powerOk) {
            var names = ctx.bossHall.readyBosses.slice(0, 3).map(function (b) { return String(b.bossName || b.bossId); }).join('、');
            items.push({
                id: 'boss_ready',
                level: 'low',
                title: '2D 討伐殿堂冷卻就緒（' + names + '）',
                detail: '角色戰力已達門檻且正式挑戰冷卻完畢，可帶隊前往討伐。',
                actionLabel: '開啟討伐殿堂',
                actionTarget: 'rpg:bosshall'
            });
        }

        // 規則 5：儲存配額與快照健康
        if (ctx.storage && typeof ctx.storage === 'object') {
            var usagePct = finiteOr(ctx.storage.usagePct, -1);
            if (usagePct >= c.storageCritPct) {
                items.push({
                    id: 'storage_quota',
                    level: 'high',
                    title: '本機儲存空間接近上限（' + Math.round(usagePct) + '%）',
                    detail: '建議立即開啟快照保險箱備份並透過診斷清理不必要資料。',
                    actionLabel: '開啟快照診斷',
                    actionTarget: 'vault'
                });
            } else if (usagePct >= c.storageWarnPct) {
                items.push({
                    id: 'storage_quota',
                    level: 'medium',
                    title: '本機儲存佔用率偏高（' + Math.round(usagePct) + '%）',
                    detail: '建議定期檢查快照保險箱與儲存診斷，保留安全餘裕。',
                    actionLabel: '開啟快照診斷',
                    actionTarget: 'vault'
                });
            }

            var staleHrs = ctx.storage.lastSnapshotAgeHours;
            if (staleHrs === null || staleHrs === undefined || (Number.isFinite(Number(staleHrs)) && Number(staleHrs) >= c.snapshotStaleHours)) {
                items.push({
                    id: 'snapshot_stale',
                    level: 'low',
                    title: staleHrs == null ? '尚未建立安全備份' : ('距離上次備份已逾 ' + Math.floor(Number(staleHrs)) + ' 小時'),
                    detail: '建議建立一份進度備份，確保隨時可以還原。',
                    actionLabel: '前往建立快照',
                    actionTarget: 'vault'
                });
            }
        }

        // 穩定排序：high > medium > low，同級保留規則順序
        return items
            .map(function (item, idx) { return { item: item, idx: idx }; })
            .sort(function (a, b) {
                var ra = LEVEL_RANK[a.item.level] != null ? LEVEL_RANK[a.item.level] : 9;
                var rb = LEVEL_RANK[b.item.level] != null ? LEVEL_RANK[b.item.level] : 9;
                if (ra !== rb) return ra - rb;
                return a.idx - b.idx;
            })
            .map(function (x) { return x.item; });
    }

    // ── 瀏覽器即時資料蒐集與一鍵跳轉 ──────────────────────────────────
    function estimateLocalStoragePct() {
        try {
            if (typeof localStorage === 'undefined') return 0;
            var totalBytes = 0;
            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (k == null) continue;
                var v = localStorage.getItem(k) || '';
                totalBytes += (String(k).length + String(v).length) * 2;
            }
            return +((totalBytes / 5242880) * 100).toFixed(1);
        } catch (e) {
            return 0;
        }
    }

    async function buildLiveContext() {
        try {
            if (typeof player === 'undefined' || !player || !player.cls) return null;
            var db = (typeof DB !== 'undefined' && DB.items) ? DB.items : {};
            var inv = Array.isArray(player.inv) ? player.inv : [];

            // 1. 藥水與箭矢
            var potSel = (typeof document !== 'undefined') ? document.getElementById('set-pot') : null;
            var potId = (potSel && potSel.value) ? potSel.value : 'potion_heal';
            var potCount = 0;
            var arrowCount = 0;
            for (var i = 0; i < inv.length; i++) {
                var it = inv[i];
                if (!it || !it.id) continue;
                var cnt = Math.max(1, Math.floor(finiteOr(it.cnt, 1)));
                if (it.id === potId) potCount += cnt;
                var d = db[it.id];
                if (d && d.isArrow) arrowCount += cnt;
            }
            var wpnId = player.eq && player.eq.wpn ? player.eq.wpn.id : '';
            var wpnDef = wpnId ? db[wpnId] : null;
            var usesBow = !!(wpnDef && wpnDef.isBow && !(wpnDef.shahaArrow));

            // 2. 背包清理候選
            var disposableCount = 0;
            if (root.MOD_BAG_CORE && typeof root.MOD_BAG_CORE.evaluateDisposition === 'function') {
                try {
                    var deps = {
                        itemsDb: db,
                        checkCanEquip: typeof checkCanEquip === 'function' ? checkCanEquip : null,
                        getSellPrice: typeof getSellPrice === 'function' ? function (item) { return getSellPrice(item); } : null,
                        isCollected: typeof isEquipObtained === 'function' ? isEquipObtained : null
                    };
                    var dr = root.MOD_BAG_CORE.evaluateDisposition(inv, player.eq || {}, {}, deps);
                    disposableCount = (dr && dr.summary && dr.summary.totalDisposeItems) || (dr && dr.totalDisposeItems) || 0;
                } catch (e) {}
            }

            // 3. 智慧掛機推圖機會
            var smartCtx = null;
            if (root.MOD_SMART_AFK && typeof root.MOD_SMART_AFK.getRecommendations === 'function') {
                try {
                    var recs = root.MOD_SMART_AFK.getRecommendations('exp');
                    var curMap = (typeof mapState !== 'undefined' && mapState && mapState.current) ? String(mapState.current) : '';
                    var curRow = recs.find(function (r) { return r.mapId === curMap; });
                    if (recs.length) {
                        smartCtx = {
                            currentMapId: curMap,
                            currentScore: curRow ? curRow.score : 0,
                            best: recs[0]
                        };
                    }
                } catch (e) {}
            }

            // 4. 討伐殿堂冷卻就緒（v6.0.3 P2-2：對齊 rpg-scene.js 帶入角色帳本範圍，避免多角色串角誤報）
            var readyBosses = [];
            if (root.MOD_BOSS_HALL && typeof root.MOD_BOSS_HALL.createBossHallLedger === 'function') {
                try {
                    var scopeSl = (typeof currentSlot !== 'undefined' && currentSlot != null) ? ('s' + currentSlot) : 's0';
                    var scopeKey = scopeSl + '_' + (player.name || player.cls || 'hero');
                    var ledger = root.MOD_BOSS_HALL.createBossHallLedger(undefined, scopeKey);
                    var order = root.MOD_BOSS_HALL.BOSS_ORDER || ['blackelder', 'baphomet', 'dk'];
                    var catalog = root.MOD_BOSS_HALL.BOSS_CATALOG || {};
                    var nowMs = Date.now();
                    for (var bi = 0; bi < order.length; bi++) {
                        var bid = order[bi];
                        if (ledger.getCooldownLeftSec(bid, nowMs) === 0) {
                            readyBosses.push({
                                bossId: bid,
                                bossName: (catalog[bid] && catalog[bid].displayName) || bid
                            });
                        }
                    }
                } catch (e) {}
            }

            // 5. 快照年齡與儲存佔用
            var lastSnapAgeHours = null;
            if (root.MOD_SNAPSHOTS && typeof root.MOD_SNAPSHOTS.listSnapshots === 'function') {
                try {
                    var snaps = await root.MOD_SNAPSHOTS.listSnapshots();
                    if (Array.isArray(snaps) && snaps.length > 0 && snaps[0].createdAt) {
                        lastSnapAgeHours = Math.max(0, (Date.now() - Number(snaps[0].createdAt)) / 3600000);
                    }
                } catch (e) {}
            }

            return {
                player: { cls: player.cls, lv: Number(player.lv) || 1, gold: Number(player.gold) || 0 },
                potions: { count: potCount },
                arrows: { usesBow: usesBow, count: arrowCount },
                bag: { disposableCount: disposableCount, usedSlots: inv.length, capacity: 0 },
                smartAfk: smartCtx,
                bossHall: { readyBosses: readyBosses, powerOk: (Number(player.lv) || 1) >= 45 },
                storage: { usagePct: estimateLocalStoragePct(), lastSnapshotAgeHours: lastSnapAgeHours }
            };
        } catch (e) {
            return null;
        }
    }

    async function getLiveAdvice(cfg) {
        if (!isEnabled()) return [];
        var ctx = await buildLiveContext();
        if (!ctx) return [];
        return generateAdvice(ctx, cfg);
    }

    function runAction(target) {
        if (!target || typeof target !== 'string') return false;
        if (root.MOD_SHELL_INTEGRATE && typeof root.MOD_SHELL_INTEGRATE.isEnabled === 'function'
            && root.MOD_SHELL_INTEGRATE.isEnabled() && typeof root.MOD_SHELL_INTEGRATE.navigate === 'function') {
            if (root.MOD_SHELL_INTEGRATE.navigate(target)) return true;
        }
        if (target.indexOf('workbench:') === 0) {
            var tab = target.slice('workbench:'.length);
            if (root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.open === 'function') {
                root.MOD_WORKBENCH.open(tab);
                return true;
            }
            return false;
        }
        if (target === 'rpg:bosshall') {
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
        return false;
    }

    if (typeof window !== 'undefined' && root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
        root.AFK_TOGGLES.register({
            id: TOGGLE_ID,
            name: '規則式本地遊戲助手',
            desc: '依補給、背包、放置效益、討伐冷卻與儲存水位產出即時行動建議',
            group: '遊戲玩法',
            def: true
        });
    }

    var RARITY_RANK = Object.freeze({ mythic: 0, ancient: 1, legendary: 2, relic: 2, epic: 3, rare: 4, uncommon: 5, common: 6 });
    var COLOR_CLASS_RARITY = Object.freeze({
        'c-mythic': 'mythic', 'c-ancient': 'ancient', 'c-legend': 'legendary', 'c-legendary': 'legendary',
        'c-relic': 'relic', 'c-epic': 'epic', 'c-rare': 'rare', 'c-uncommon': 'uncommon', 'c-common': 'common'
    });
    var POTION_IDS = Object.freeze({ potion_heal: 1, potion_strong: 1, potion_ult: 1 });

    function formatDurationZh(ms) {
        var totalMin = Math.max(0, Math.floor((Number(ms) || 0) / 60000));
        if (totalMin < 1) return '未滿 1 分';
        var hrs = Math.floor(totalMin / 60);
        var mins = totalMin % 60;
        if (hrs <= 0) return mins + ' 分';
        return mins > 0 ? (hrs + ' 時 ' + mins + ' 分') : (hrs + ' 小時');
    }

    function safeGetStorage(explicit) {
        if (explicit !== undefined) return explicit;
        try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
    }

    function resolveLiveSlot(o) {
        if (o && o.currentSlot != null) return Number(o.currentSlot) || 0;
        try { if (typeof currentSlot !== 'undefined' && currentSlot != null) return Number(currentSlot) || 0; } catch (e) {}
        return (root && root.currentSlot != null) ? (Number(root.currentSlot) || 0) : 0;
    }

    function resolveDbItems(o) {
        if (o && o.dbItems) return o.dbItems;
        try { if (typeof DB !== 'undefined' && DB && DB.items) return DB.items; } catch (e) {}
        return (root && root.DB && root.DB.items) ? root.DB.items : {};
    }

    function inferDropRarity(di, def) {
        if (def && (def.r || def.rarity)) return String(def.r || def.rarity);
        if (di && di.rarity && RARITY_RANK[di.rarity] != null) return String(di.rarity);
        var clsStr = String((di && di.c) || '').trim();
        if (clsStr) {
            var parts = clsStr.split(/\s+/);
            for (var i = 0; i < parts.length; i++) {
                if (COLOR_CLASS_RARITY[parts[i]]) return COLOR_CLASS_RARITY[parts[i]];
            }
        }
        return 'common';
    }

    /**
     * v6.2.0《晨間收菜精華戰報》— 純唯讀歸來三件事摘要（零寫入、零每日打卡、無紀錄不硬湊）
     */
    function buildMorningHarvestSummary(opts) {
        var o = opts || {};
        var p = o.player || null;
        if (!p) { try { if (typeof player !== 'undefined') p = player; } catch (eP) {} }
        if (!p && root && root.player) p = root.player;
        if (!p || !p.cls) return { hasReport: false, reason: 'no_player' };

        var slot = resolveLiveSlot(o);
        var storage = safeGetStorage(o.storage);
        var dbItems = resolveDbItems(o);
        var nowMs = finiteOr(o.nowMs, Date.now());
        var rec = o.record || null;

        if (!rec && slot >= 1 && storage && typeof storage.getItem === 'function') {
            try {
                var raw = storage.getItem('afk_hist_' + slot);
                if (raw) {
                    var arr = JSON.parse(raw);
                    if (Array.isArray(arr) && arr.length > 0) {
                        // P1-8：近 24h 內優先挑最新一筆「具代表性（>= 5 分鐘）」紀錄，防短重整蓋掉整晚收菜；無則退回最新一筆
                        var bestRep = null, bestRepTs = -1;
                        var bestAny = null, bestAnyTs = -1;
                        var recentCutoff = nowMs - 86400000;
                        for (var i = 0; i < arr.length; i++) {
                            var it = arr[i];
                            if (!it || typeof it !== 'object') continue;
                            var ts = Math.max(finiteOr(it.loginTs, 0), finiteOr(it.closeTs, 0));
                            var sMs = Math.max(finiteOr(it.settledMs, 0), finiteOr(it.realMs, 0));
                            if (ts >= bestAnyTs) { bestAnyTs = ts; bestAny = it; }
                            if (sMs >= 300000 && ts >= recentCutoff && ts >= bestRepTs) {
                                bestRepTs = ts; bestRep = it;
                            }
                        }
                        rec = bestRep || bestAny;
                    }
                }
            } catch (eHist) { rec = null; }
        }
        if (!rec || typeof rec !== 'object') return { hasReport: false, reason: 'no_history' };

        var settledMs = Math.max(0, finiteOr(rec.settledMs, 0));
        var realMs = Math.max(settledMs, finiteOr(rec.realMs, settledMs));
        var expGain = Math.max(0, Math.floor(finiteOr(rec.exp, 0)));
        var goldGain = Math.floor(finiteOr(rec.gold, 0));
        var lvGain = Math.max(0, Math.floor(finiteOr(rec.lv, 0)));
        var totalKills = 0;
        if (Array.isArray(rec.kills)) {
            for (var ki = 0; ki < rec.kills.length; ki++) totalKills += Math.max(0, Math.floor(finiteOr(rec.kills[ki] && rec.kills[ki].cnt, 0)));
        }

        // 依真實 {n, cnt, c} 品階 class 與 DB.items 嚴選最多 5 件高光掉落物
        var rawItems = Array.isArray(rec.items) ? rec.items : [];
        var highlights = [];
        for (var ii = 0; ii < rawItems.length; ii++) {
            var di = rawItems[ii];
            if (!di || typeof di !== 'object') continue;
            var id = di.id || '';
            var def = (id && dbItems[id]) ? dbItems[id] : null;
            var rarity = inferDropRarity(di, def);
            var rank = RARITY_RANK[rarity] != null ? RARITY_RANK[rarity] : 6;
            var nm = (def && def.n) || di.n || di.name || id;
            var cnt = Math.max(1, Math.floor(finiteOr(di.cnt != null ? di.cnt : di.count, 1)));
            if (!nm) continue;
            highlights.push({ id: id, name: String(nm), count: cnt, rarity: rarity, rank: rank });
        }
        highlights.sort(function (a, b) { return a.rank !== b.rank ? (a.rank - b.rank) : (b.count - a.count); });
        highlights = highlights.slice(0, 5);

        // 僅在有真實異常時產出警示（移除虛構 200 格上限恐嚇，藥水改讀原版 potion_heal/strong/ult）
        var alerts = [];
        if (rec.died) {
            alerts.push({ id: 'died', level: 'high', text: '離線途中陣亡，後段掛機已中止；建議改用「穩健長掛」模式。' });
        }
        if (rec.capped) {
            alerts.push({ id: 'capped', level: 'medium', text: '離線已逾 24 小時上限（僅結算前 24 小時），建議定時收菜。' });
        }
        var invLen = Array.isArray(p.inv) ? p.inv.length : 0;
        if (invLen >= 500) {
            alerts.push({ id: 'bag_crowded', level: 'medium', text: '背包已累積 ' + invLen + ' 格物品，建議順手清倉保持清爽。' });
        }
        var potCount = o.potCount != null ? finiteOr(o.potCount, 999) : null;
        if (potCount == null && Array.isArray(p.inv)) {
            var pc = 0;
            for (var pi = 0; pi < p.inv.length; pi++) {
                var pv = p.inv[pi];
                if (pv && POTION_IDS[pv.id]) pc += Math.max(1, Math.floor(finiteOr(pv.cnt, 1)));
            }
            potCount = pc;
        }
        if (potCount != null && potCount < DEFAULT_ASSIST_CFG.minPotions) {
            alerts.push({ id: 'low_pot', level: 'high', text: '治癒藥水僅剩 ' + Math.floor(potCount) + ' 瓶，出門前請先補給。' });
        }

        // 順手下一步（最多 3 顆直達按鈕）
        var quickActions = [];
        if (rec.died) {
            quickActions.push({ id: 'apply_safe', label: '套用穩健長掛', target: 'lazy:safe', primary: true });
        }
        if (invLen >= 300 || highlights.length >= 3) {
            quickActions.push({ id: 'clean_bag', label: '整理背包倉庫', target: 'workbench:bag', primary: quickActions.length === 0 });
        }
        var intelTotal = 0;
        if (p.modBossIntel && typeof p.modBossIntel === 'object') {
            Object.keys(p.modBossIntel).forEach(function (bk) { intelTotal += Math.max(0, Math.floor(finiteOr(p.modBossIntel[bk], 0))); });
        }
        if (quickActions.length < 3) {
            quickActions.push({
                id: 'open_bosshall',
                label: intelTotal > 0 ? ('出擊打王（情報 ' + intelTotal + '）') : '帶隊打一場王',
                target: 'rpg:bosshall',
                primary: quickActions.length === 0
            });
        }
        if (quickActions.length < 3) {
            quickActions.push({ id: 'open_analytics', label: '掛機效率報表', target: 'workbench:analytics', primary: false });
        }

        return {
            hasReport: true,
            slot: slot,
            loginTs: finiteOr(rec.loginTs, 0),
            closeTs: finiteOr(rec.closeTs, 0),
            mapName: String(rec.map || '野外獵場'),
            kind: String(rec.kind || 'normal'),
            source: String(rec.source || 'offline'),
            durationMs: realMs,
            settledMs: settledMs,
            durationText: formatDurationZh(realMs),
            capped: !!rec.capped,
            died: !!rec.died,
            exp: expGain,
            gold: goldGain,
            lv: lvGain,
            totalKills: totalKills,
            highlightDrops: highlights,
            alerts: alerts,
            quickActions: quickActions.slice(0, 3)
        };
    }

    var WISHLIST_KEY_PREFIX = 'mod_wishlist_goal_v1__';

    function resolveMobDrops(o) {
        if (o && o.mobDrops) return o.mobDrops;
        try { if (typeof MOB_DROPS !== 'undefined' && MOB_DROPS) return MOB_DROPS; } catch (e) {}
        return (root && root.MOB_DROPS) ? root.MOB_DROPS : {};
    }

    function resolveDbMaps(o) {
        if (o && o.dbMaps) return o.dbMaps;
        try { if (typeof DB !== 'undefined' && DB && DB.maps) return DB.maps; } catch (e) {}
        return (root && root.DB && root.DB.maps) ? root.DB.maps : {};
    }

    function resolveDbMobs(o) {
        if (o && o.dbMobs) return o.dbMobs;
        try { if (typeof DB !== 'undefined' && DB && DB.mobs) return DB.mobs; } catch (e) {}
        return (root && root.DB && root.DB.mobs) ? root.DB.mobs : {};
    }

    function resolveMapDisplayName(mapId, o) {
        if (o && typeof o.mapDisplayName === 'function') {
            var r0 = o.mapDisplayName(mapId);
            return (r0 == null || r0 === '') ? '' : String(r0);
        }
        try {
            if (typeof mapDisplayName === 'function') {
                var r1 = mapDisplayName(mapId);
                return (r1 == null || r1 === '') ? '' : String(r1);
            }
        } catch (e1) {}
        if (root && typeof root.mapDisplayName === 'function') {
            var r2 = root.mapDisplayName(mapId);
            return (r2 == null || r2 === '') ? '' : String(r2);
        }
        try { if (typeof DB !== 'undefined' && DB && DB.mapNames && DB.mapNames[mapId]) return DB.mapNames[mapId]; } catch (e2) {}
        return String(mapId || '');
    }

    function inferItemDefRarity(def) {
        if (!def || typeof def !== 'object') return 'common';
        if (def.mythic) return 'mythic';
        if (def.anc || def.ancient) return 'ancient';
        if (def.legend) return 'legendary';
        if (def.relic) return 'relic';
        if (def.r && RARITY_RANK[def.r] != null) return String(def.r);
        if (def.rarity && RARITY_RANK[def.rarity] != null) return String(def.rarity);
        return 'common';
    }

    function formatDropRatePct(rateVal) {
        var r = Number(rateVal) || 0;
        if (r <= 0) return '';
        if (r >= 1) return r.toFixed(1).replace(/\.0$/, '') + '%';
        if (r >= 0.01) return r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + '%';
        return r.toFixed(4).replace(/0+$/, '').replace(/\.$/, '') + '%';
    }

    function resolveWishlistScope(p, slot) {
        var s = Number(slot) || 0;
        var nm = (p && p.name) ? String(p.name) : '';
        var cls = (p && p.cls) ? String(p.cls) : '';
        // 加入角色生命週期識別（enSeed / createdAt），空字串 enSeed 回退至 createdAt，杜絕同槽刪角重創繼承舊目標
        var enS = (p && p.enSeed != null && String(p.enSeed).trim() !== '') ? String(p.enSeed).trim() : '';
        var crS = (p && p.createdAt != null && String(p.createdAt).trim() !== '') ? String(p.createdAt).trim() : '';
        var life = enS || crS;
        return (s >= 1 ? ('slot_' + s) : 'default') + '_' + cls + '_' + nm + (life ? ('_' + life) : '');
    }

    /**
     * v6.3.0《追裝目標》— 每角色最多 1 件心願裝（mod_wishlist_goal_v1__<scope>，自動受沙盒隔離）
     */
    function setWishlistGoal(itemId, opts) {
        var o = opts || {};
        var p = o.player || null;
        if (!p) { try { if (typeof player !== 'undefined') p = player; } catch (eP) {} }
        if (!p && root && root.player) p = root.player;
        if (!p || !p.cls) return { ok: false, reason: 'no_player' };
        if (typeof itemId !== 'string') return { ok: false, reason: 'invalid_item' };
        var id = itemId.trim();
        var dbItems = resolveDbItems(o);
        if (!id || !Object.prototype.hasOwnProperty.call(dbItems, id)) return { ok: false, reason: 'invalid_item' };
        var storage = safeGetStorage(o.storage);
        if (!storage || typeof storage.setItem !== 'function') return { ok: false, reason: 'storage_unavailable' };
        var slot = resolveLiveSlot(o);
        var key = WISHLIST_KEY_PREFIX + resolveWishlistScope(p, slot);
        var payload = { itemId: id, setAt: finiteOr(o.nowMs, Date.now()) };
        try {
            storage.setItem(key, JSON.stringify(payload));
            return { ok: true, itemId: id, name: dbItems[id].n || id };
        } catch (eW) {
            return { ok: false, reason: 'storage_write_failed' };
        }
    }

    function clearWishlistGoal(opts) {
        var o = opts || {};
        var p = o.player || null;
        if (!p) { try { if (typeof player !== 'undefined') p = player; } catch (eP) {} }
        if (!p && root && root.player) p = root.player;
        if (!p || !p.cls) return { ok: false, reason: 'no_player' };
        var storage = safeGetStorage(o.storage);
        if (!storage || typeof storage.removeItem !== 'function') return { ok: false, reason: 'storage_unavailable' };
        var slot = resolveLiveSlot(o);
        var key = WISHLIST_KEY_PREFIX + resolveWishlistScope(p, slot);
        try { storage.removeItem(key); return { ok: true }; } catch (eR) { return { ok: false, reason: 'storage_remove_failed' }; }
    }

    function listWishlistCandidates(opts) {
        var o = opts || {};
        var dbItems = resolveDbItems(o);
        var kw = String(o.keyword || '').trim().toLowerCase();
        var limit = Math.max(1, Math.min(80, finiteOr(o.limit, 40)));
        var out = [];
        var ids = Object.keys(dbItems);
        for (var i = 0; i < ids.length; i++) {
            var id = ids[i];
            var def = dbItems[id];
            if (!def || (def.type !== 'wpn' && def.type !== 'arm' && def.type !== 'acc')) continue;
            if (def.isArrow || def.slot === 'petwpn' || def.slot === 'petarm' || def.slot === 'doll' || def.cursed) continue;
            if (id.indexOf('rem_') === 0) continue;
            var r = inferItemDefRarity(def);
            var rank = RARITY_RANK[r] != null ? RARITY_RANK[r] : 6;
            // 無關鍵字時預設精選傳說／神話裝，有關鍵字時開放搜尋全裝備（含遺物與稀世）
            if (!kw && !def.legend && !def.mythic && !def.anc && !def.ancient) continue;
            var nm = String(def.n || id);
            if (kw && nm.toLowerCase().indexOf(kw) < 0 && id.toLowerCase().indexOf(kw) < 0) continue;
            out.push({ id: id, name: nm, rarity: r, rank: rank, type: def.type });
        }
        out.sort(function (a, b) { return a.rank !== b.rank ? (a.rank - b.rank) : a.name.localeCompare(b.name); });
        return out.slice(0, limit);
    }

    function getWishlistGoalStatus(opts) {
        var o = opts || {};
        var p = o.player || null;
        if (!p) { try { if (typeof player !== 'undefined') p = player; } catch (eP) {} }
        if (!p && root && root.player) p = root.player;
        if (!p || !p.cls) return { hasGoal: false, reason: 'no_player' };

        var slot = resolveLiveSlot(o);
        var storage = safeGetStorage(o.storage);
        var dbItems = resolveDbItems(o);
        var saved = null;
        if (typeof o.goalItemId === 'string' && o.goalItemId.trim()) {
            saved = { itemId: o.goalItemId.trim(), setAt: 0 };
        } else if (storage && typeof storage.getItem === 'function') {
            try {
                var raw = storage.getItem(WISHLIST_KEY_PREFIX + resolveWishlistScope(p, slot));
                if (raw) saved = JSON.parse(raw);
            } catch (eG) { saved = null; }
        }
        if (!saved || typeof saved !== 'object' || typeof saved.itemId !== 'string') return { hasGoal: false, reason: 'no_goal' };
        var itemId = saved.itemId.trim();
        if (!itemId || !Object.prototype.hasOwnProperty.call(dbItems, itemId)) return { hasGoal: false, reason: 'no_goal' };

        var def = dbItems[itemId];
        var itemName = String(def.n || itemId);
        var rarity = inferItemDefRarity(def);

        // 1. 檢查目前角色是否已入手（身上裝備 → 背包 → 共用倉庫）
        var acquiredIn = '';
        if (p.eq && typeof p.eq === 'object') {
            var eqKeys = Object.keys(p.eq);
            for (var ei = 0; ei < eqKeys.length; ei++) {
                if (p.eq[eqKeys[ei]] && p.eq[eqKeys[ei]].id === itemId) { acquiredIn = 'equipped'; break; }
            }
        }
        if (!acquiredIn && Array.isArray(p.inv)) {
            for (var ii = 0; ii < p.inv.length; ii++) {
                if (p.inv[ii] && p.inv[ii].id === itemId) { acquiredIn = 'bag'; break; }
            }
        }
        if (!acquiredIn) {
            var whArr = Array.isArray(o.warehouseItems) ? o.warehouseItems : null;
            if (!whArr) {
                try {
                    if (typeof loadWarehouse === 'function') {
                        var whObj = loadWarehouse();
                        if (whObj && Array.isArray(whObj.items)) whArr = whObj.items;
                    }
                } catch (eWh) {}
            }
            if (Array.isArray(whArr)) {
                for (var wi = 0; wi < whArr.length; wi++) {
                    if (whArr[wi] && whArr[wi].id === itemId) { acquiredIn = 'warehouse'; break; }
                }
            }
        }

        // 2. 反查真實掉落來源（DB.maps[mapId] 為怪物 ID 陣列 → DB.mobs[mid].n → MOB_DROPS；rate 本身即百分比不可再 ×100）
        var mobDrops = resolveMobDrops(o);
        var dbMaps = resolveDbMaps(o);
        var dbMobs = resolveDbMobs(o);
        var bossHall = o.bossHall || (root && root.MOD_BOSS_HALL) || null;
        var mobToMaps = Object.create(null);
        var mapKeys = Object.keys(dbMaps);
        for (var mi = 0; mi < mapKeys.length; mi++) {
            var mKey = mapKeys[mi];
            var rawMapVal = dbMaps[mKey];
            var mobList = Array.isArray(rawMapVal) ? rawMapVal : (rawMapVal && Array.isArray(rawMapVal.mobs) ? rawMapVal.mobs : null);
            if (!mobList) continue;
            var mpName = (rawMapVal && !Array.isArray(rawMapVal) && (rawMapVal.n || rawMapVal.name))
                ? String(rawMapVal.n || rawMapVal.name)
                : resolveMapDisplayName(mKey, o);
            if (!mpName) continue;
            for (var mm = 0; mm < mobList.length; mm++) {
                var mEntry = mobList[mm];
                var mName = '';
                if (typeof mEntry === 'string') {
                    mName = (dbMobs[mEntry] && dbMobs[mEntry].n) ? dbMobs[mEntry].n : mEntry;
                } else if (mEntry && mEntry.n) {
                    mName = mEntry.n;
                }
                if (!mName) continue;
                if (!mobToMaps[mName]) mobToMaps[mName] = [];
                if (mobToMaps[mName].indexOf(mpName) < 0) mobToMaps[mName].push(mpName);
            }
        }

        var sources = [];
        var mdKeys = Object.keys(mobDrops);
        for (var di = 0; di < mdKeys.length; di++) {
            var mobName = mdKeys[di];
            var arr = mobDrops[mobName];
            if (!Array.isArray(arr)) continue;
            for (var dj = 0; dj < arr.length; dj++) {
                var ent = arr[dj];
                if (Array.isArray(ent) && ent[0] === itemId) {
                    var ratePct = Number(ent[1]) || 0;
                    var mapList = mobToMaps[mobName] || [];
                    var pctStr = formatDropRatePct(ratePct);
                    sources.push({
                        kind: 'mob',
                        mobName: mobName,
                        rate: ratePct,
                        mapName: mapList[0] || '',
                        label: (mapList[0] ? (mapList[0] + ' · ') : '') + mobName + (pctStr ? ('（' + pctStr + '）') : '')
                    });
                }
            }
        }
        sources.sort(function (a, b) { return b.rate - a.rate; });

        // 3. 精準核對討伐殿堂印記表 SIGIL_EXCHANGE_COSTS[bossId][itemId]（非印記表道具絕不誤報可兌換）
        var bossSource = null;
        if (bossHall && bossHall.BOSS_CATALOG && Array.isArray(bossHall.BOSS_ORDER) && bossHall.SIGIL_EXCHANGE_COSTS) {
            var sigCounts = (p.modBossSigils && p.modBossSigils.counts) || {};
            var sigExchanged = (p.modBossSigils && p.modBossSigils.exchanged) || {};
            for (var bi = 0; bi < bossHall.BOSS_ORDER.length; bi++) {
                var bId = bossHall.BOSS_ORDER[bi];
                var bCosts = bossHall.SIGIL_EXCHANGE_COSTS[bId];
                if (!bCosts || !Object.prototype.hasOwnProperty.call(bCosts, itemId)) continue;
                var bSpec = bossHall.BOSS_CATALOG[bId];
                var cost = Math.max(1, Math.floor(Number(bCosts[itemId]) || 0));
                var haveSig = Math.max(0, Math.floor(Number(sigCounts[bId]) || 0));
                var exKey = bId + ':' + itemId;
                var exBucket = sigExchanged[bId];
                var alreadyEx = !!(
                    (Array.isArray(exBucket) && exBucket.indexOf(itemId) >= 0)
                    || (exBucket && typeof exBucket === 'object' && !Array.isArray(exBucket) && exBucket[itemId])
                    || sigExchanged[exKey]
                );
                var cand = {
                    bossId: bId,
                    bossName: (bSpec && bSpec.name) || bId,
                    sigilHave: haveSig,
                    sigilCost: cost,
                    exchanged: alreadyEx,
                    canExchange: !alreadyEx && haveSig >= cost
                };
                if (!bossSource || (cand.canExchange && !bossSource.canExchange) || (cand.sigilHave > bossSource.sigilHave)) {
                    bossSource = cand;
                }
            }
        }

        var primaryAction = bossSource
            ? { label: '前往討伐殿堂（' + bossSource.bossName + '）', target: 'rpg:bosshall' }
            : { label: '檢查掛機效率', target: 'workbench:analytics' };

        var progressNote = '';
        if (acquiredIn) {
            progressNote = acquiredIn === 'equipped'
                ? '已穿戴於身上，恭喜達成心願！'
                : (acquiredIn === 'warehouse' ? '已存於共用倉庫中，恭喜達成心願！' : '已入手於背包中，快去檢視強化吧！');
        } else if (bossSource) {
            progressNote = '討伐殿堂【' + bossSource.bossName + '】印記 ' + bossSource.sigilHave + ' / ' + bossSource.sigilCost
                + (bossSource.exchanged ? '（已兌換）' : (bossSource.canExchange ? '（已達兌換門檻）' : ''))
                + (sources.length > 0 ? ('｜掉率參考：' + sources[0].label) : '');
        } else if (sources.length > 0) {
            progressNote = '最佳掉落來源：' + sources[0].label + '（實際出寶視運氣而定）';
        } else {
            progressNote = '未於常規怪物掉落表查得（可能出自特殊活動、製作或商店）。';
        }

        return {
            hasGoal: true,
            itemId: itemId,
            itemName: itemName,
            rarity: rarity,
            acquired: !!acquiredIn,
            acquiredIn: acquiredIn,
            sources: sources.slice(0, 3),
            bossSource: bossSource,
            progressNote: progressNote,
            primaryAction: primaryAction
        };
    }

    return {
        ACTION_TARGETS: ACTION_TARGETS,
        DEFAULT_ASSIST_CFG: DEFAULT_ASSIST_CFG,
        FORBIDDEN_TERMS: FORBIDDEN_TERMS,
        containsForbiddenTerm: containsForbiddenTerm,
        generateAdvice: generateAdvice,
        estimateLocalStoragePct: estimateLocalStoragePct,
        buildLiveContext: buildLiveContext,
        getLiveAdvice: getLiveAdvice,
        buildMorningHarvestSummary: buildMorningHarvestSummary,
        setWishlistGoal: setWishlistGoal,
        clearWishlistGoal: clearWishlistGoal,
        listWishlistCandidates: listWishlistCandidates,
        getWishlistGoalStatus: getWishlistGoalStatus,
        runAction: runAction
    };
});
