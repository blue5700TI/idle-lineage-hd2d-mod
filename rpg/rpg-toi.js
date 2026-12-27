/**
 * rpg/rpg-toi.js — v5.0.0《傲慢之塔：攀塔遠征》7 大高層首領攀登核心與遠征帳本
 *
 * - 獨立於既有 10 王單王討伐與 3 路線連戰試煉，零破壞原有基準
 * - 核心特色「風險與報酬：撤離保底 vs. 續爬高層加碼」：
 *   每過一層可選擇「見好就收・帶走全額戰利品」或「續爬下一層（選 1 項傲慢祝福、掉寶稀有度加碼至最高 3.0x）」；
 *   中途陣亡則失去未撤離加碼，僅發放已通關樓層 30% 基礎保底收益（仍保留 1 件保底掉落）。
 * - UMD 雙寫 window.MOD_RPG_TOI + module.exports，0 DOM 依賴、0 Emoji、0 禁用詞
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_RPG_TOI = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-toi] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOI_CONFIG = Object.freeze({
        cooldownSec: 2700, // 45 分鐘獨立遠征冷卻
        ticketGold: 150000, // 冷卻中金幣急襲基礎門票（每日 2^n 遞增）
        ticketMaxExponent: 6, // 每日急襲封頂倍率 2^6 = 64x（9,600,000 金幣）
        maxFloors: 7,
        carryHpPct: 0.45,
        carryMpPct: 0.35,
        defeatGuaranteeRatio: 0.30,
        summitClearGoldBonus: 120000,
        summitClearExpBonus: 180000
    });

    var TOI_FLOOR_ORDER = Object.freeze([
        'toi_phantom',
        'toi_vampire',
        'toi_panther',
        'toi_iris',
        'toi_vander',
        'toi_lich',
        'toi_reaper'
    ]);

    var TOI_FLOORS = Object.freeze({
        toi_phantom: Object.freeze({
            id: 'toi_phantom', floor: 1, floorLabel: '41F',
            mobId: 'pride_phantom_boss', name: '不幸的幻象眼魔', displayName: '41F 不幸的幻象眼魔',
            arenaId: 'toi_hall', arenaTitle: '傲慢之塔 41F：監視者紅毯大廳',
            bgmTrack: 'town_pride', portraitPath: 'rpg/ui/l1_boss_toi_phantom_hd.jpg',
            accentColor: '#e879f9', auraColor: 0xc026d3,
            lv: 60, practiceHp: 2200, authenticHp: 20000, ac: -53, mr: 75,
            atkDmgScale: 0.48, castBaseDmg: 310, lootRareMult: 1.0,
            clearGoldBonus: 25000, clearExpBonus: 18000,
            breakablePart: Object.freeze({
                id: 'phantom_eye', name: '魔眼瞳核', actionLabel: '擊碎魔眼瞳核',
                hpPct: 0.10, effectDesc: '魔眼射線範圍縮小、全體大招傷害降 15%'
            }),
            mechanics: Object.freeze(['魔眼射線（雙圈鎖定）', '幻象迷霧（斷招開破綻）', '可破部位：魔眼瞳核']),
            focusDropIds: Object.freeze(['wpn_crystal_dagger', 'arm_88', 'arm_99', 'amu_int', 'acc_130'])
        }),
        toi_vampire: Object.freeze({
            id: 'toi_vampire', floor: 2, floorLabel: '51F',
            mobId: 'pride_vampire_boss', name: '恐怖的吸血鬼', displayName: '51F 恐怖的吸血鬼',
            arenaId: 'toi_hall', arenaTitle: '傲慢之塔 51F：血紅伯爵迴廊',
            bgmTrack: 'town_pride', portraitPath: 'rpg/ui/l1_boss_toi_vampire_hd.jpg',
            accentColor: '#f43f5e', auraColor: 0xe11d48,
            lv: 60, practiceHp: 2600, authenticHp: 24000, ac: -53, mr: 85,
            atkDmgScale: 0.48, castBaseDmg: 340, lootRareMult: 1.2,
            clearGoldBonus: 38000, clearExpBonus: 26000,
            breakablePart: Object.freeze({
                id: 'vampire_cloak', name: '猩紅魔斗篷', actionLabel: '撕裂猩紅魔斗篷',
                hpPct: 0.10, effectDesc: '血霧吸血減半、全體大招傷害降 15%'
            }),
            mechanics: Object.freeze(['血霧吸血（紅圈奪命回血）', '暗影禁錮（斷招免麻痺）', '可破部位：猩紅魔斗篷']),
            focusDropIds: Object.freeze(['clk_silver_light', 'arm_88', 'acc_117', 'acc_summon_ctrl', 'wpn_crystal_dagger'])
        }),
        toi_panther: Object.freeze({
            id: 'toi_panther', floor: 3, floorLabel: '61F',
            mobId: 'pride_panther_boss', name: '地獄的黑豹', displayName: '61F 地獄的黑豹',
            arenaId: 'toi_hall', arenaTitle: '傲慢之塔 61F：煉獄狂獸殿堂',
            bgmTrack: 'music130', portraitPath: 'rpg/ui/l1_boss_toi_panther_hd.jpg',
            accentColor: '#fb923c', auraColor: 0xea580c,
            lv: 65, practiceHp: 3100, authenticHp: 30000, ac: -65, mr: 75,
            atkDmgScale: 0.46, castBaseDmg: 385, lootRareMult: 1.45,
            clearGoldBonus: 55000, clearExpBonus: 38000,
            breakablePart: Object.freeze({
                id: 'panther_fangs', name: '煉獄獠牙', actionLabel: '震斷煉獄獠牙',
                hpPct: 0.09, effectDesc: '烈焰猛撲與煉獄咆哮傷害降 15%'
            }),
            mechanics: Object.freeze(['烈焰猛撲（高速鎖定紅圈）', '煉獄咆哮（斷招破綻）', '神話掉落：帕格里奧之怒']),
            focusDropIds: Object.freeze(['wpn_pagrio_wrath', 'wpn_claw_abyss', 'wpn_dual_destroy', 'wpn_claw_destroy', 'blt_body'])
        }),
        toi_iris: Object.freeze({
            id: 'toi_iris', floor: 4, floorLabel: '71F',
            mobId: 'pride_iris_boss', name: '冷酷的艾莉絲', displayName: '71F 冷酷的艾莉絲',
            arenaId: 'toi_hall', arenaTitle: '傲慢之塔 71F：極寒女王石殿',
            bgmTrack: 'music133', portraitPath: 'rpg/ui/l1_boss_toi_iris_hd.jpg',
            accentColor: '#38bdf8', auraColor: 0x0284c7,
            lv: 65, practiceHp: 3500, authenticHp: 34000, ac: -75, mr: 99,
            atkDmgScale: 0.45, castBaseDmg: 410, lootRareMult: 1.75,
            clearGoldBonus: 78000, clearExpBonus: 54000,
            breakablePart: Object.freeze({
                id: 'iris_whip', name: '寒霜長鞭', actionLabel: '斬斷寒霜長鞭',
                hpPct: 0.09, effectDesc: '冰晶風暴減區、全體大招傷害降 15%'
            }),
            mechanics: Object.freeze(['冰晶風暴（3 區寒霜點名）', '冷酷鞭笞（扇形掃擊）', '傳說掉落：艾莉絲項鍊']),
            focusDropIds: Object.freeze(['amu_iris', 'bk_thunder_storm', 'arm_99', 'acc_130'])
        }),
        toi_vander: Object.freeze({
            id: 'toi_vander', floor: 5, floorLabel: '81F',
            mobId: 'pride_vander_boss', name: '闇黑的騎士范德', displayName: '81F 闇黑的騎士范德',
            arenaId: 'toi_hall', arenaTitle: '傲慢之塔 81F：闇黑王座迴廊',
            bgmTrack: 'music153', portraitPath: 'rpg/ui/l1_boss_toi_vander_hd.jpg',
            accentColor: '#eab308', auraColor: 0xca8a04,
            lv: 75, practiceHp: 4000, authenticHp: 52500, ac: -70, mr: 80,
            atkDmgScale: 0.44, castBaseDmg: 455, lootRareMult: 2.1,
            clearGoldBonus: 110000, clearExpBonus: 78000,
            breakablePart: Object.freeze({
                id: 'vander_blade', name: '闇黑巨劍', actionLabel: '崩碎闇黑巨劍',
                hpPct: 0.08, effectDesc: '十字劍氣縮窄、全體大招傷害降 15%'
            }),
            mechanics: Object.freeze(['闇黑十字斬（扇形巨刃）', '死亡咆哮（斷招免暈）', '神裝掉落：范德之劍／反擊屏障']),
            focusDropIds: Object.freeze(['wpn_vander_sword', 'bk_counter_barrier', 'bk_shock_stun', 'acc_summon_ctrl'])
        }),
        toi_lich: Object.freeze({
            id: 'toi_lich', floor: 6, floorLabel: '91F',
            mobId: 'pride_lich_boss', name: '不滅的巫妖', displayName: '91F 不滅的巫妖',
            arenaId: 'toi_summit', arenaTitle: '傲慢之塔 91F：不滅死靈禁域',
            bgmTrack: 'music175', portraitPath: 'rpg/ui/l1_boss_toi_lich_hd.jpg',
            accentColor: '#a855f7', auraColor: 0x9333ea,
            lv: 80, practiceHp: 4600, authenticHp: 65000, ac: -75, mr: 99,
            atkDmgScale: 0.43, castBaseDmg: 495, lootRareMult: 2.5,
            clearGoldBonus: 155000, clearExpBonus: 110000,
            massCancel: true,
            breakablePart: Object.freeze({
                id: 'lich_orb', name: '魂火法杖寶珠', actionLabel: '擊碎魂火寶珠',
                hpPct: 0.08, effectDesc: '靈魂風暴減區、全體大招傷害降 15%'
            }),
            mechanics: Object.freeze(['靈魂風暴（4 區死靈轟炸）', '死亡凋零（甜甜圈外環死氣）', '半血集體相消｜掉落：巫妖斗篷']),
            focusDropIds: Object.freeze(['clk_lich', 'arm_88', 'clk_silver_light', 'arm_99'])
        }),
        toi_reaper: Object.freeze({
            id: 'toi_reaper', floor: 7, floorLabel: '100F',
            mobId: 'pride_reaper_boss', name: '邪惡的鐮刀死神', displayName: '100F 邪惡的鐮刀死神',
            arenaId: 'toi_summit', arenaTitle: '傲慢之塔 100F：死神暗影星月祭壇',
            bgmTrack: 'boss', portraitPath: 'rpg/ui/l1_boss_toi_reaper_hd.jpg',
            accentColor: '#ef4444', auraColor: 0xdc2626,
            lv: 80, practiceHp: 5400, authenticHp: 72000, ac: -80, mr: 80,
            atkDmgScale: 0.42, castBaseDmg: 540, lootRareMult: 3.0,
            clearGoldBonus: 220000, clearExpBonus: 160000,
            massCancel: true,
            breakablePart: Object.freeze({
                id: 'reaper_scythe', name: '彎月死神鐮刀', actionLabel: '崩裂死神鐮刀',
                hpPct: 0.08, effectDesc: '鐮斬扇角縮窄、全體大招傷害降 15%'
            }),
            mechanics: Object.freeze(['死神鐮斬（84° 扇形致命掃擊）', '靈魂收割（內安全／外環收割）', '絕望審判（必斷招）｜全通 3.0× 掉寶']),
            focusDropIds: Object.freeze(['wpn_dual_abyss', 'wpn_claw_abyss', 'wpn_xbow_abyss', 'scroll_acc', 'acc_summon_ctrl', 'acc_117'])
        })
    });

    function getToiFloorSpec(idOrIndex) {
        if (typeof idOrIndex === 'number') {
            var idx = Math.max(0, Math.min(TOI_FLOOR_ORDER.length - 1, Math.floor(idOrIndex)));
            return TOI_FLOORS[TOI_FLOOR_ORDER[idx]];
        }
        if (TOI_FLOORS[idOrIndex]) return TOI_FLOORS[idOrIndex];
        for (var i = 0; i < TOI_FLOOR_ORDER.length; i++) {
            var f = TOI_FLOORS[TOI_FLOOR_ORDER[i]];
            if (f.mobId === idOrIndex || f.name === idOrIndex) return f;
        }
        return null;
    }

    function isToiBossId(id) {
        return !!TOI_FLOORS[id];
    }

    function buildToiCombatProfile(floorSpec, difficulty) {
        var sp = typeof floorSpec === 'string' ? getToiFloorSpec(floorSpec) : floorSpec;
        if (!sp) return null;
        var isPrac = difficulty === 'practice';
        return {
            bossId: sp.id,
            mobId: sp.mobId,
            name: sp.name,
            displayName: sp.displayName,
            lv: isPrac ? Math.max(45, sp.lv - 15) : sp.lv,
            hp: isPrac ? sp.practiceHp : sp.authenticHp,
            ac: isPrac ? Math.min(-25, Math.round(sp.ac * 0.6)) : sp.ac,
            mr: isPrac ? Math.round(sp.mr * 0.65) : sp.mr,
            dr: isPrac ? 4 : Math.min(18, 6 + sp.floor * 2),
            exp: isPrac ? Math.round(sp.clearExpBonus * 0.25) : sp.clearExpBonus,
            goldMin: isPrac ? 300 : Math.round(sp.clearGoldBonus * 0.15),
            goldMax: isPrac ? 900 : Math.round(sp.clearGoldBonus * 0.35),
            atkSpd: 1.45,
            dmg: isPrac ? [6, 18] : [4, Math.min(64, 34 + sp.floor * 4)],
            db: isPrac ? 6 : (16 + sp.floor * 3),
            hit: isPrac ? 42 : (64 + sp.floor * 4),
            hard: !isPrac,
            cdMult: isPrac ? 1.15 : 1.0,
            atkDmgScale: sp.atkDmgScale,
            castBaseDmg: isPrac ? Math.round(sp.castBaseDmg * 0.42) : sp.castBaseDmg,
            difficultyTag: isPrac ? 'practice' : 'authentic',
            allowFormalLoot: !isPrac,
            breakablePart: Object.assign({ thresholdRatio: sp.breakablePart.hpPct || 0.09 }, sp.breakablePart),
            massCancel: !!sp.massCancel && !isPrac,
            lootRareMult: sp.lootRareMult,
            isToi: true,
            toiFloor: sp.floor
        };
    }

    function createToiExpeditionSession(opts) {
        var o = opts || {};
        var formalMode = !!o.formalMode;
        var difficulty = o.difficulty === 'authentic' ? 'authentic' : 'practice';
        var runId = 'toi_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
        var state = {
            runId: runId,
            formalMode: formalMode,
            difficulty: difficulty,
            stageIndex: 0, // 0..6
            clearedFloors: 0,
            totalElapsedSec: 0,
            pickedBlessings: [],
            carryVitals: null,
            bag: {
                gold: 0,
                exp: 0,
                drops: [],
                floorLogs: []
            },
            status: 'active' // 'active' | 'extracted' | 'summit_cleared' | 'defeated'
        };

        function getCurrentFloorSpec() {
            return TOI_FLOORS[TOI_FLOOR_ORDER[Math.min(state.stageIndex, TOI_FLOOR_ORDER.length - 1)]];
        }

        function recordFloorClear(floorRes) {
            if (state.status !== 'active') return { ok: false, reason: 'session_closed' };
            var sp = getCurrentFloorSpec();
            var r = floorRes || {};
            var fGold = Math.max(0, Math.floor(Number(r.gold) || 0)) + sp.clearGoldBonus;
            var fExp = Math.max(0, Math.floor(Number(r.exp) || 0)) + sp.clearExpBonus;
            var fDrops = Array.isArray(r.drops) ? r.drops.map(function (d) { return Object.assign({}, d); }) : [];
            var elapsed = Math.max(0.5, Number(r.elapsedSec) || 1);

            state.bag.gold += fGold;
            state.bag.exp += fExp;
            for (var i = 0; i < fDrops.length; i++) state.bag.drops.push(fDrops[i]);
            state.bag.floorLogs.push({
                floor: sp.floor,
                floorLabel: sp.floorLabel,
                bossId: sp.id,
                bossName: sp.name,
                rareMult: sp.lootRareMult,
                gold: fGold,
                exp: fExp,
                dropCount: fDrops.length,
                elapsedSec: +elapsed.toFixed(2)
            });
            state.clearedFloors = sp.floor;
            state.totalElapsedSec = +(state.totalElapsedSec + elapsed).toFixed(2);
            if (r.carryVitals) state.carryVitals = r.carryVitals;

            var isSummit = sp.floor >= TOI_FLOOR_ORDER.length;
            if (isSummit) {
                state.status = 'summit_cleared';
                state.bag.gold += TOI_CONFIG.summitClearGoldBonus;
                state.bag.exp += TOI_CONFIG.summitClearExpBonus;
            }
            var nextSpec = isSummit ? null : TOI_FLOORS[TOI_FLOOR_ORDER[sp.floor]];
            return {
                ok: true,
                clearedFloor: sp.floor,
                floorLabel: sp.floorLabel,
                isSummitClear: isSummit,
                canClimbNext: !isSummit,
                currentRareMult: sp.lootRareMult,
                nextFloorSpec: nextSpec,
                nextRareMult: nextSpec ? nextSpec.lootRareMult : sp.lootRareMult,
                bagSummary: {
                    gold: state.bag.gold,
                    exp: state.bag.exp,
                    dropCount: state.bag.drops.length,
                    clearedFloors: state.clearedFloors
                }
            };
        }

        function advanceToNextFloor(blessingId) {
            if (state.status !== 'active') return { ok: false, reason: 'session_closed' };
            if (state.stageIndex + 1 >= TOI_FLOOR_ORDER.length) return { ok: false, reason: 'already_summit' };
            if (blessingId) state.pickedBlessings.push(blessingId);
            state.stageIndex += 1;
            return { ok: true, stageIndex: state.stageIndex, floorSpec: getCurrentFloorSpec() };
        }

        function buildExtractionPayout() {
            if (state.status === 'active') state.status = 'extracted';
            return {
                mode: state.status === 'summit_cleared' ? 'summit_clear' : 'extracted',
                runId: state.runId,
                formalMode: state.formalMode,
                clearedFloors: state.clearedFloors,
                totalElapsedSec: state.totalElapsedSec,
                gold: Math.floor(state.bag.gold),
                exp: Math.floor(state.bag.exp),
                drops: state.bag.drops.map(function (d) { return Object.assign({}, d); }),
                floorLogs: state.bag.floorLogs.slice()
            };
        }

        function buildDefeatGuaranteePayout() {
            state.status = 'defeated';
            var ratio = TOI_CONFIG.defeatGuaranteeRatio;
            var gGold = Math.floor(state.bag.gold * ratio);
            var gExp = Math.floor(state.bag.exp * ratio);
            var gDrops = state.bag.drops.length > 0 ? [Object.assign({}, state.bag.drops[0])] : [];
            return {
                mode: 'defeat_guarantee',
                runId: state.runId,
                formalMode: state.formalMode,
                clearedFloors: state.clearedFloors,
                totalElapsedSec: state.totalElapsedSec,
                gold: gGold,
                exp: gExp,
                drops: gDrops,
                lostDropsCount: Math.max(0, state.bag.drops.length - gDrops.length),
                floorLogs: state.bag.floorLogs.slice()
            };
        }

        return {
            getState: function () { return state; },
            getCurrentFloorSpec: getCurrentFloorSpec,
            recordFloorClear: recordFloorClear,
            advanceToNextFloor: advanceToNextFloor,
            buildExtractionPayout: buildExtractionPayout,
            buildDefeatGuaranteePayout: buildDefeatGuaranteePayout
        };
    }

    function computeToiTicketCost(ledgerState, nowMs) {
        var base = TOI_CONFIG.ticketGold || 150000;
        var maxExp = Math.max(0, Math.floor(Number(TOI_CONFIG.ticketMaxExponent) || 6));
        if (!ledgerState || typeof ledgerState !== 'object') return base;
        var numNow = Number(nowMs);
        var ts = (isFinite(numNow) && numNow > 0) ? numNow : Date.now();
        var today = new Date(ts).toISOString().slice(0, 10);
        var cnt = (ledgerState.dailyTicketDate === today)
            ? Math.max(0, Math.floor(Number(ledgerState.dailyTicketCount) || 0))
            : 0;
        var exp = Math.min(maxExp, cnt);
        return Math.floor(base * Math.pow(2, exp));
    }

    function createToiLedger(opts) {
        var o = opts || {};
        var baseKey = o.storageKey || 'mod_toi_expedition_v1';
        var scopeKey = o.scopeKey || 'default';
        var storage = o.storage || (typeof localStorage !== 'undefined' ? localStorage : null);

        function fullKey() {
            return scopeKey && scopeKey !== 'default' ? (baseKey + '__' + scopeKey) : baseKey;
        }

        function emptyData() {
            return {
                version: 1,
                bestFloor: 0,
                summitClears: 0,
                totalExtractions: 0,
                bestSummitSec: 0,
                lastFormalAt: 0,
                dailyTicketDate: '',
                dailyTicketCount: 0
            };
        }

        function normalize(raw) {
            var base = emptyData();
            if (!raw || typeof raw !== 'object') return base;
            base.bestFloor = Math.max(0, Math.min(7, Math.floor(Number(raw.bestFloor) || 0)));
            base.summitClears = Math.max(0, Math.floor(Number(raw.summitClears) || 0));
            base.totalExtractions = Math.max(0, Math.floor(Number(raw.totalExtractions) || 0));
            var bs = Number(raw.bestSummitSec);
            base.bestSummitSec = (isFinite(bs) && bs > 0) ? +bs.toFixed(2) : 0;
            base.lastFormalAt = Math.max(0, Math.floor(Number(raw.lastFormalAt) || 0));
            base.dailyTicketDate = typeof raw.dailyTicketDate === 'string' ? raw.dailyTicketDate : '';
            base.dailyTicketCount = Math.max(0, Math.floor(Number(raw.dailyTicketCount) || 0));
            return base;
        }

        // 100% 純唯讀讀取（供名冊與徽章讀取，絕不觸發 localStorage.setItem）
        function peekState() {
            if (!storage) return emptyData();
            try {
                var txt = storage.getItem(fullKey());
                if (!txt) return emptyData();
                return normalize(JSON.parse(txt));
            } catch (e) {
                return emptyData();
            }
        }

        function writeState(next) {
            if (!storage) return { ok: true };
            try {
                storage.setItem(fullKey(), JSON.stringify(next));
                return { ok: true };
            } catch (e) {
                return { ok: false, reason: 'ledger_save_failed' };
            }
        }

        function getTicketCost(nowMs) {
            return computeToiTicketCost(peekState(), nowMs);
        }

        function getCooldownLeftSec(nowMs) {
            var now = Number(nowMs) || Date.now();
            var st = peekState();
            if (!st.lastFormalAt) return 0;
            // 未來時間戳防呆（超過 5 秒視同無效冷卻）
            if (st.lastFormalAt > now + 5000) return 0;
            var elapsed = (now - st.lastFormalAt) / 1000;
            return Math.max(0, Math.ceil(TOI_CONFIG.cooldownSec - elapsed));
        }

        function recordExpeditionResult(res, nowMs) {
            if (!res || !res.formalMode) {
                return { ok: true, skipped: 'practice_mode', state: peekState() };
            }
            var now = Number(nowMs) || Date.now();
            var st = peekState();
            var cleared = Math.max(0, Math.min(7, Math.floor(Number(res.clearedFloors) || 0)));
            if (cleared > st.bestFloor) st.bestFloor = cleared;
            if (res.mode === 'summit_clear') {
                st.summitClears += 1;
                var sec = Number(res.totalElapsedSec) || 0;
                if (sec > 0 && (!st.bestSummitSec || sec < st.bestSummitSec)) st.bestSummitSec = +sec.toFixed(2);
            }
            if (res.mode === 'extracted' || res.mode === 'summit_clear') {
                st.totalExtractions += 1;
            }
            if (cleared > 0) {
                st.lastFormalAt = now;
            }
            var wr = writeState(st);
            return wr.ok ? { ok: true, state: st } : wr;
        }

        function markFormalEntry(nowMs, usedTicket) {
            var now = Number(nowMs) || Date.now();
            var st = peekState();
            var prev = Object.assign({}, st);
            st.lastFormalAt = now;
            if (usedTicket) {
                var day = new Date(now).toISOString().slice(0, 10);
                if (st.dailyTicketDate !== day) { st.dailyTicketDate = day; st.dailyTicketCount = 0; }
                st.dailyTicketCount += 1;
            }
            var wr = writeState(st);
            return wr.ok ? { ok: true, prevSnapshot: prev, state: st } : wr;
        }

        function restoreSnapshot(prev) {
            if (!prev) return { ok: true };
            return writeState(normalize(prev));
        }

        return {
            setScopeKey: function (k) { scopeKey = k || 'default'; },
            getScopeKey: function () { return scopeKey; },
            peekState: peekState,
            getTicketCost: getTicketCost,
            getCooldownLeftSec: getCooldownLeftSec,
            recordExpeditionResult: recordExpeditionResult,
            markFormalEntry: markFormalEntry,
            restoreSnapshot: restoreSnapshot
        };
    }

    return {
        TOI_CONFIG: TOI_CONFIG,
        TOI_FLOOR_ORDER: TOI_FLOOR_ORDER,
        TOI_FLOORS: TOI_FLOORS,
        getToiFloorSpec: getToiFloorSpec,
        isToiBossId: isToiBossId,
        buildToiCombatProfile: buildToiCombatProfile,
        computeToiTicketCost: computeToiTicketCost,
        createToiExpeditionSession: createToiExpeditionSession,
        createToiLedger: createToiLedger
    };
});
