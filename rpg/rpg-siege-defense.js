/**
 * rpg/rpg-siege-defense.js — v5.9.0《肯特守城戰》3 波攻防核心規格、獎勵試算與獨立守城帳本
 *
 * - 對應 Opus 5.6 路線建議：以「玩家守肯特城、敵盟三波攻塔」作為 2D 城戰首發
 * - 落敗絕不丟城、不改動城主資料、無每日次數限制；練習模式免費無限次，正式領獎 30 分鐘冷卻
 * - 全部敵軍與守護塔採用 100% 原廠《天堂 1》assets/anim/ 精靈素材（零 404）
 * - UMD 雙寫 window.MOD_RPG_SIEGE_DEFENSE + module.exports，0 DOM 依賴、0 Emoji、0 禁用詞
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_RPG_SIEGE_DEFENSE = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-siege-defense] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var SIEGE_CONFIG = Object.freeze({
        id: 'kent_siege',
        castleId: 'kent',
        castleName: '肯特城',
        title: '肯特守城戰：守護塔保衛戰',
        shortTitle: '肯特守城',
        arenaTitle: '肯特城內城廣場：守護塔防線',
        bgmTrack: 'boss',
        portraitPath: 'rpg/ui/l1_boss_kent_siege_hd.jpg',
        backdropUrlKey: 'kent_siege',
        cooldownSec: 1800, // 正式領獎 30 分鐘冷卻（練習演練永久免費）
        waveDelaySec: 2.5,
        totalWaves: 3
    });

    var TOWER_SPEC = Object.freeze({
        uid: 'kent_tower',
        name: '肯特守護塔',
        spriteName: '肯特守護塔',
        u: 16.8,
        v: 16.8,
        radius: 1.75,
        practiceHp: 18000,
        authenticHp: 32000,
        ac: -30,
        dr: 10
    });

    var GATE_SPAWNS = Object.freeze({
        nw: Object.freeze({ id: 'nw_gate', label: '西北城門', u: 7.5, v: 9.5 }),
        ne: Object.freeze({ id: 'ne_gate', label: '東北城門', u: 21.5, v: 8.5 })
    });

    var RALLY_POINT = Object.freeze({ u: 21.5, v: 21.5 });

    // 全數經 js/anim-manifest.js 核實存在之原廠《天堂 1》精靈名稱
    var PRELOAD_MOBS = Object.freeze([
        '肯特守護塔',
        '暴風之刃',
        '暗黑黑騎士',
        '毒蛇之牙',
        '受詛咒的黑暗妖精騎士',
        '暗殺軍王史雷佛',
        '墳墓守護者騎士'
    ]);

    var WAVES = Object.freeze([
        Object.freeze({
            wave: 1,
            name: '第 1 波：血盟先鋒突擊隊',
            shortName: '先鋒突擊隊',
            banner: '敵盟先鋒衝破西北與東北城門！攔截敵軍保護肯特守護塔！',
            spawns: Object.freeze([
                Object.freeze({ mobId: 'siege_storm_blade', name: '暴風之刃', gate: 'nw', du: -0.6, dv: 0.4, role: 'melee', lv: 52, practiceHp: 620, authenticHp: 2100, ac: -32, mr: 35, dr: 4, dmg: [12, 22], db: 8, hit: 46, atkSpd: 1.35, moveSpeed: 2.85, towerDmgMult: 1.0 }),
                Object.freeze({ mobId: 'siege_storm_blade', name: '暴風之刃', gate: 'nw', du: 0.8, dv: 0.9, role: 'melee', lv: 52, practiceHp: 620, authenticHp: 2100, ac: -32, mr: 35, dr: 4, dmg: [12, 22], db: 8, hit: 46, atkSpd: 1.35, moveSpeed: 2.85, towerDmgMult: 1.0 }),
                Object.freeze({ mobId: 'siege_storm_blade', name: '暴風之刃', gate: 'ne', du: -0.6, dv: 0.5, role: 'melee', lv: 52, practiceHp: 620, authenticHp: 2100, ac: -32, mr: 35, dr: 4, dmg: [12, 22], db: 8, hit: 46, atkSpd: 1.35, moveSpeed: 2.85, towerDmgMult: 1.0 }),
                Object.freeze({ mobId: 'siege_dark_knight', name: '暗黑黑騎士', gate: 'nw', du: 0.2, dv: 1.4, role: 'melee', lv: 56, practiceHp: 820, authenticHp: 2800, ac: -40, mr: 42, dr: 6, dmg: [16, 26], db: 10, hit: 50, atkSpd: 1.45, moveSpeed: 2.65, towerDmgMult: 1.15 }),
                Object.freeze({ mobId: 'siege_dark_knight', name: '暗黑黑騎士', gate: 'ne', du: 0.4, dv: 1.2, role: 'melee', lv: 56, practiceHp: 820, authenticHp: 2800, ac: -40, mr: 42, dr: 6, dmg: [16, 26], db: 10, hit: 50, atkSpd: 1.45, moveSpeed: 2.65, towerDmgMult: 1.15 })
            ])
        }),
        Object.freeze({
            wave: 2,
            name: '第 2 波：毒蛇暗殺攻城團',
            shortName: '毒蛇暗殺團',
            banner: '敵盟第二波精銳自雙城門夾擊！善用 [Z] 集火與 [X] 保護重整陣線！',
            spawns: Object.freeze([
                Object.freeze({ mobId: 'siege_viper_fang', name: '毒蛇之牙', gate: 'nw', du: -0.7, dv: 0.5, role: 'melee', lv: 58, practiceHp: 780, authenticHp: 2700, ac: -42, mr: 48, dr: 5, dmg: [18, 30], db: 11, hit: 54, atkSpd: 1.22, moveSpeed: 3.05, towerDmgMult: 1.05 }),
                Object.freeze({ mobId: 'siege_viper_fang', name: '毒蛇之牙', gate: 'ne', du: -0.5, dv: 0.6, role: 'melee', lv: 58, practiceHp: 780, authenticHp: 2700, ac: -42, mr: 48, dr: 5, dmg: [18, 30], db: 11, hit: 54, atkSpd: 1.22, moveSpeed: 3.05, towerDmgMult: 1.05 }),
                Object.freeze({ mobId: 'siege_viper_fang', name: '毒蛇之牙', gate: 'ne', du: 0.8, dv: 1.0, role: 'melee', lv: 58, practiceHp: 780, authenticHp: 2700, ac: -42, mr: 48, dr: 5, dmg: [18, 30], db: 11, hit: 54, atkSpd: 1.22, moveSpeed: 3.05, towerDmgMult: 1.05 }),
                Object.freeze({ mobId: 'siege_cursed_de', name: '受詛咒的黑暗妖精騎士', gate: 'nw', du: 0.5, dv: 1.2, role: 'melee', lv: 62, practiceHp: 980, authenticHp: 3500, ac: -48, mr: 55, dr: 7, dmg: [20, 34], db: 13, hit: 56, atkSpd: 1.32, moveSpeed: 2.85, towerDmgMult: 1.2 }),
                Object.freeze({ mobId: 'siege_cursed_de', name: '受詛咒的黑暗妖精騎士', gate: 'nw', du: -0.2, dv: 1.6, role: 'melee', lv: 62, practiceHp: 980, authenticHp: 3500, ac: -48, mr: 55, dr: 7, dmg: [20, 34], db: 13, hit: 56, atkSpd: 1.32, moveSpeed: 2.85, towerDmgMult: 1.2 }),
                Object.freeze({ mobId: 'siege_cursed_de', name: '受詛咒的黑暗妖精騎士', gate: 'ne', du: 0.2, dv: 1.4, role: 'melee', lv: 62, practiceHp: 980, authenticHp: 3500, ac: -48, mr: 55, dr: 7, dmg: [20, 34], db: 13, hit: 56, atkSpd: 1.32, moveSpeed: 2.85, towerDmgMult: 1.2 })
            ])
        }),
        Object.freeze({
            wave: 3,
            name: '第 3 波：敵盟軍王總攻',
            shortName: '暗殺軍王總攻',
            banner: '敵將【暗殺軍王史雷佛】親率禁衛破門總攻！打斷軍王蓄力並殲滅敵軍！',
            spawns: Object.freeze([
                Object.freeze({ mobId: 'siege_slayer_king', name: '暗殺軍王史雷佛', gate: 'nw', du: 0.6, dv: 1.0, role: 'boss', isSiegeBoss: true, lv: 70, practiceHp: 3200, authenticHp: 14500, ac: -62, mr: 72, dr: 12, dmg: [28, 48], db: 18, hit: 66, atkSpd: 1.30, moveSpeed: 2.75, castBaseDmg: 360, towerDmgMult: 1.55 }),
                Object.freeze({ mobId: 'siege_tomb_knight', name: '墳墓守護者騎士', gate: 'nw', du: -0.7, dv: 0.6, role: 'melee', lv: 65, practiceHp: 1150, authenticHp: 4200, ac: -52, mr: 58, dr: 8, dmg: [22, 36], db: 14, hit: 58, atkSpd: 1.38, moveSpeed: 2.70, towerDmgMult: 1.25 }),
                Object.freeze({ mobId: 'siege_tomb_knight', name: '墳墓守護者騎士', gate: 'ne', du: -0.4, dv: 0.8, role: 'melee', lv: 65, practiceHp: 1150, authenticHp: 4200, ac: -52, mr: 58, dr: 8, dmg: [22, 36], db: 14, hit: 58, atkSpd: 1.38, moveSpeed: 2.70, towerDmgMult: 1.25 }),
                Object.freeze({ mobId: 'siege_storm_blade', name: '暴風之刃', gate: 'ne', du: 0.6, dv: 1.2, role: 'melee', lv: 58, practiceHp: 850, authenticHp: 3000, ac: -42, mr: 42, dr: 5, dmg: [18, 28], db: 11, hit: 54, atkSpd: 1.28, moveSpeed: 2.95, towerDmgMult: 1.05 }),
                Object.freeze({ mobId: 'siege_storm_blade', name: '暴風之刃', gate: 'nw', du: 1.2, dv: 1.4, role: 'melee', lv: 58, practiceHp: 850, authenticHp: 3000, ac: -42, mr: 42, dr: 5, dmg: [18, 28], db: 11, hit: 54, atkSpd: 1.28, moveSpeed: 2.95, towerDmgMult: 1.05 })
            ])
        })
    ]);

    // 100% 核實存在於 js/00-data.js DB.items 之肯特守城獎勵池
    var SIEGE_REWARD_POOL = Object.freeze({
        guaranteed: Object.freeze([
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rarity: 'rare', weight: 32 },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rarity: 'rare', weight: 32 },
            { id: 'mat_legion_assassin', name: '暗殺軍團印記', rarity: 'rare', weight: 22 },
            { id: 'mat_crest_assassin', name: '暗殺軍王徽印', rarity: 'epic', weight: 14 }
        ]),
        elite: Object.freeze([
            // P2-8：blessed: true 顯示端會自動加「祝福的 」，此處品名不重複前綴
            { id: 'scroll_weapon_b', name: '對武器施法的卷軸', rarity: 'epic', weight: 24, blessed: true },
            { id: 'scroll_armor_b', name: '對盔甲施法的卷軸', rarity: 'epic', weight: 24, blessed: true },
            { id: 'scroll_acc', name: '對飾品施法的卷軸', rarity: 'epic', weight: 18 },
            { id: 'acc_royal_guard', name: '守護者的戒指', rarity: 'epic', weight: 12 },
            { id: 'armguard_guardian', name: '守護者臂甲', rarity: 'epic', weight: 10 },
            { id: 'wpn_assassin_mark', name: '暗殺軍王之痕', rarity: 'legendary', weight: 4 },
            { id: 'glv_kingassassin', name: '暗殺軍王手套', rarity: 'legendary', weight: 3 },
            { id: 'hlm_kurt', name: '克特頭盔', rarity: 'legendary', weight: 2 },
            { id: 'arm_97', name: '克特長靴', rarity: 'legendary', weight: 2 },
            { id: 'arm_101', name: '克特手套', rarity: 'legendary', weight: 1 }
        ])
    });

    var FOCUS_DROP_IDS = Object.freeze([
        'scroll_weapon_b',
        'scroll_armor_b',
        'scroll_acc',
        'glv_kingassassin',
        'wpn_assassin_mark',
        'armguard_guardian',
        'acc_royal_guard',
        'hlm_kurt'
    ]);

    function getTotalEnemyCount() {
        var total = 0;
        for (var i = 0; i < WAVES.length; i++) total += WAVES[i].spawns.length;
        return total;
    }

    function getWaveSpec(waveIndex) {
        var idx = Math.floor(Number(waveIndex) || 0);
        if (idx < 0 || idx >= WAVES.length) return null;
        return WAVES[idx];
    }

    function buildWaveSpawnList(waveIndex, difficulty, partyScaleMult) {
        var spec = getWaveSpec(waveIndex);
        if (!spec) return [];
        var isPractice = difficulty !== 'authentic';
        var hpMult = Math.max(0.75, Math.min(2.2, Number(partyScaleMult) || 1));
        var list = [];
        for (var i = 0; i < spec.spawns.length; i++) {
            var sp = spec.spawns[i];
            var gate = GATE_SPAWNS[sp.gate] || GATE_SPAWNS.nw;
            var baseHp = isPractice ? sp.practiceHp : sp.authenticHp;
            var scaledHp = Math.max(120, Math.round(baseHp * hpMult));
            list.push({
                mobId: sp.mobId,
                name: sp.name,
                role: sp.role || 'melee',
                isSiegeEnemy: true,
                isSiegeBoss: !!sp.isSiegeBoss,
                siegeWave: spec.wave,
                u: +(gate.u + (sp.du || 0)).toFixed(2),
                v: +(gate.v + (sp.dv || 0)).toFixed(2),
                lv: isPractice ? Math.max(35, sp.lv - 14) : sp.lv,
                hp: scaledHp,
                maxHp: scaledHp,
                ac: isPractice ? Math.min(-18, Math.round(sp.ac * 0.65)) : sp.ac,
                mr: isPractice ? Math.round(sp.mr * 0.65) : sp.mr,
                dr: isPractice ? Math.max(1, Math.floor(sp.dr * 0.5)) : sp.dr,
                dmg: isPractice ? [Math.max(4, Math.floor(sp.dmg[0] * 0.55)), Math.max(8, Math.floor(sp.dmg[1] * 0.55))] : sp.dmg.slice(),
                db: isPractice ? Math.max(2, Math.floor(sp.db * 0.5)) : sp.db,
                hit: isPractice ? Math.max(28, sp.hit - 14) : sp.hit,
                atkSpd: sp.atkSpd || 1.35,
                moveSpeed: sp.moveSpeed || 2.8,
                castBaseDmg: sp.castBaseDmg ? (isPractice ? Math.round(sp.castBaseDmg * 0.45) : sp.castBaseDmg) : 0,
                towerDmgMult: sp.towerDmgMult || 1.0,
                respawnSec: 999999,
                noLoot: true // 守城採通關結算單筆發放獎勵，個別小怪不零碎發獎
            });
        }
        return list;
    }

    function computeDefenseGrade(towerHpPct) {
        var pct = Math.max(0, Math.min(100, Number(towerHpPct) || 0));
        if (pct >= 80) return { rank: 'SSS', label: 'SSS 銅牆鐵壁', color: '#fde047', mult: 1.5, eliteRolls: 2 };
        if (pct >= 55) return { rank: 'S', label: 'S 固若金湯', color: '#fb923c', mult: 1.25, eliteRolls: 2 };
        if (pct >= 30) return { rank: 'A', label: 'A 險勝守成', color: '#38bdf8', mult: 1.05, eliteRolls: 1 };
        return { rank: 'B', label: 'B 浴血死守', color: '#a3e635', mult: 0.9, eliteRolls: 1 };
    }

    function pickWeighted(pool, rngFn) {
        var r = typeof rngFn === 'function' ? rngFn : Math.random;
        var sum = 0;
        for (var i = 0; i < pool.length; i++) sum += (pool[i].weight || 1);
        var roll = r() * sum;
        for (var j = 0; j < pool.length; j++) {
            roll -= (pool[j].weight || 1);
            if (roll <= 0) return pool[j];
        }
        return pool[pool.length - 1];
    }

    function computeSiegeReward(opts) {
        var o = opts || {};
        var towerHp = Math.max(0, Math.floor(Number(o.towerHp) || 0));
        var towerMaxHp = Math.max(1, Math.floor(Number(o.towerMaxHp) || TOWER_SPEC.authenticHp));
        var towerHpPct = Math.round((towerHp / towerMaxHp) * 100);
        var grade = computeDefenseGrade(towerHpPct);
        var formalMode = !!o.formalMode;
        var isPractice = o.difficulty !== 'authentic' || !formalMode;
        var rngFn = typeof o.rng === 'function' ? o.rng : Math.random;

        var baseGold = isPractice ? 18000 : 100000;
        var baseExp = isPractice ? 12000 : 75000;
        var gold = Math.round(baseGold * grade.mult);
        var exp = Math.round(baseExp * grade.mult);

        var drops = [];
        var gCount = isPractice ? 1 : 2;
        for (var gi = 0; gi < gCount; gi++) {
            var gItem = pickWeighted(SIEGE_REWARD_POOL.guaranteed, rngFn);
            drops.push({ id: gItem.id, name: gItem.name, count: 1, rarity: gItem.rarity || 'rare', blessed: !!gItem.blessed });
        }
        var eCount = isPractice ? 1 : grade.eliteRolls;
        for (var ei = 0; ei < eCount; ei++) {
            var eItem = pickWeighted(SIEGE_REWARD_POOL.elite, rngFn);
            drops.push({ id: eItem.id, name: eItem.name, count: 1, rarity: eItem.rarity || 'epic', blessed: !!eItem.blessed });
        }

        // 合併同 id + blessed 項目，減少寫入迴圈並保持戰報俐落
        var mergedMap = Object.create(null);
        var merged = [];
        for (var di = 0; di < drops.length; di++) {
            var d = drops[di];
            var k = d.id + (d.blessed ? ':b' : '');
            if (mergedMap[k]) {
                mergedMap[k].count += d.count;
            } else {
                var copy = Object.assign({}, d);
                mergedMap[k] = copy;
                merged.push(copy);
            }
        }

        return {
            towerHp: towerHp,
            towerMaxHp: towerMaxHp,
            towerHpPct: towerHpPct,
            grade: grade,
            gold: gold,
            exp: exp,
            drops: merged,
            formalMode: formalMode
        };
    }

    // 獨立肯特守城帳本（絕不觸碰原版城主／攻城資料，提供純唯讀 peekState 與回滾快照）
    function createSiegeLedger(opts) {
        var o = opts || {};
        var storage = o.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
        var scopeKey = String(o.scopeKey || 'default');
        var KEY_PREFIX = 'mod_kent_siege_ledger_v1__';

        function storageKey() {
            return KEY_PREFIX + scopeKey;
        }

        function defaultState() {
            return {
                v: 2,
                lastFormalAt: 0,
                totalWins: 0,
                formalWins: 0,
                practiceWins: 0,
                formalBestTowerPct: 0,
                formalBestSec: 0,
                practiceBestTowerPct: 0,
                practiceBestSec: 0,
                bestTowerPct: 0,
                bestSec: 0,
                lastOutcome: null,
                lastUpdatedAt: 0
            };
        }

        function readState() {
            if (!storage || typeof storage.getItem !== 'function') return defaultState();
            try {
                var raw = storage.getItem(storageKey());
                if (!raw) return defaultState();
                var parsed = JSON.parse(raw);
                if (!parsed || typeof parsed !== 'object') return defaultState();
                return Object.assign(defaultState(), parsed);
            } catch (e) {
                return defaultState();
            }
        }

        function writeState(st) {
            if (!storage || typeof storage.setItem !== 'function') return { ok: true, memoryOnly: true };
            try {
                storage.setItem(storageKey(), JSON.stringify(st));
                return { ok: true };
            } catch (e) {
                return { ok: false, reason: 'ledger_save_failed' };
            }
        }

        function setScopeKey(nextKey) {
            scopeKey = String(nextKey || 'default');
            return scopeKey;
        }

        function peekState() {
            return Object.assign({}, readState());
        }

        function getCooldownLeftSec(nowMs) {
            var st = readState();
            var now = Number(nowMs) || Date.now();
            if (!(st.lastFormalAt > 0)) return 0;
            var elapsed = Math.floor((now - st.lastFormalAt) / 1000);
            return Math.max(0, SIEGE_CONFIG.cooldownSec - elapsed);
        }

        function markFormalEntry(nowMs) {
            var prev = readState();
            var next = Object.assign({}, prev, {
                lastFormalAt: Number(nowMs) || Date.now(),
                lastUpdatedAt: Number(nowMs) || Date.now()
            });
            var w = writeState(next);
            if (!w.ok) return { ok: false, reason: w.reason || 'ledger_save_failed' };
            return { ok: true, prevSnapshot: prev };
        }

        function restoreSnapshot(snap) {
            if (!snap || typeof snap !== 'object') return { ok: false, reason: 'invalid_snapshot' };
            return writeState(Object.assign(defaultState(), snap));
        }

        function recordDefenseResult(result, nowMs) {
            var r = result || {};
            var prev = readState();
            var now = Number(nowMs) || Date.now();
            var won = !!r.won;
            var formal = !!r.formalMode;
            var pct = Math.max(0, Math.min(100, Math.round(Number(r.towerHpPct) || 0)));
            var sec = Math.max(0, Number(r.elapsedSec) || 0);
            var next = Object.assign({}, prev, {
                lastOutcome: won ? 'victory' : 'defeat',
                lastUpdatedAt: now
            });
            var isNewRec = false;
            if (won) {
                next.totalWins = (prev.totalWins || 0) + 1;
                if (formal) {
                    next.formalWins = (prev.formalWins || 0) + 1;
                    if (pct > (prev.formalBestTowerPct || 0)) { next.formalBestTowerPct = pct; isNewRec = true; }
                    if (sec > 0 && (!(prev.formalBestSec > 0) || sec < prev.formalBestSec)) { next.formalBestSec = +sec.toFixed(1); isNewRec = true; }
                } else {
                    next.practiceWins = (prev.practiceWins || 0) + 1;
                    if (pct > (prev.practiceBestTowerPct || 0)) { next.practiceBestTowerPct = pct; isNewRec = true; }
                    if (sec > 0 && (!(prev.practiceBestSec > 0) || sec < prev.practiceBestSec)) { next.practiceBestSec = +sec.toFixed(1); isNewRec = true; }
                }
                // 保留總合欄位供向後相容
                if (pct > (prev.bestTowerPct || 0)) next.bestTowerPct = pct;
                if (sec > 0 && (!(prev.bestSec > 0) || sec < prev.bestSec)) next.bestSec = +sec.toFixed(1);
            }
            var w = writeState(next);
            return { ok: w.ok, reason: w.reason || null, state: next, isNewRecord: isNewRec };
        }

        return {
            setScopeKey: setScopeKey,
            peekState: peekState,
            getCooldownLeftSec: getCooldownLeftSec,
            markFormalEntry: markFormalEntry,
            restoreSnapshot: restoreSnapshot,
            recordDefenseResult: recordDefenseResult
        };
    }

    // v5.9.3 可插拔守城勝負控制器：從 rpg-combat.js 完整抽離波次、塔傷、結算、敵軍仇恨與傭兵自主防衛索敵
    function createSiegeObjectiveController(ctx) {
        var c = ctx || {};
        var state = c.state;
        var player = c.player;
        var hallConfig = c.hallConfig || {};
        var rng = typeof c.rng === 'function' ? c.rng : Math.random;
        var MOB_STATES = c.MOB_STATES || { DEAD: 'dead', CHASE: 'chase', LEASH: 'leash' };
        var COMPANION_STATES = c.COMPANION_STATES || { DOWNED: 'downed' };
        var active = false;
        var obj = null;

        function isLiveSync() {
            return typeof c.isLiveSyncMode === 'function' ? !!c.isLiveSyncMode() : !!c.liveSyncMode;
        }

        function countAliveEnemies() {
            if (!state || !Array.isArray(state.mobs)) return 0;
            var n = 0;
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m && m.state !== MOB_STATES.DEAD) n++;
            }
            return n;
        }

        function buildSummary(won, failReason, rewardObj) {
            var tw = obj && obj.tower;
            var twHp = tw ? Math.max(0, Math.floor(tw.hp)) : 0;
            var twMax = tw ? Math.max(1, Math.floor(tw.maxHp)) : 1;
            var twPct = Math.max(0, Math.min(100, Math.round((twHp / twMax) * 100)));
            var grade = (rewardObj && rewardObj.grade) || computeDefenseGrade(twPct);
            return {
                won: !!won,
                runId: obj ? obj.runId : '',
                castleId: obj ? obj.castleId : SIEGE_CONFIG.castleId,
                castleName: obj ? obj.castleName : SIEGE_CONFIG.castleName,
                difficulty: obj ? obj.difficulty : 'practice',
                formalMode: !!(obj && obj.formalMode),
                failReason: failReason || null,
                wavesCleared: won ? (obj ? obj.totalWaves : SIEGE_CONFIG.totalWaves) : (obj ? obj.waveIndex : 0),
                totalWaves: obj ? obj.totalWaves : SIEGE_CONFIG.totalWaves,
                kills: obj ? obj.kills : 0,
                totalEnemies: obj ? obj.totalEnemies : 0,
                towerHp: twHp,
                towerMaxHp: twMax,
                towerHpPct: twPct,
                grade: grade,
                castleLost: false
            };
        }

        function spawnWave(waveIdx) {
            if (!active || !obj) return 0;
            var wSpec = getWaveSpec(waveIdx);
            if (!wSpec) return 0;
            var mercCnt = typeof c.countMercs === 'function' ? c.countMercs(true) : 0;
            var partyScale = obj.difficulty === 'authentic' ? (1 + Math.min(0.65, mercCnt * 0.12)) : 1;
            var spawns = buildWaveSpawnList(waveIdx, obj.difficulty, partyScale);
            obj.waveIndex = waveIdx;
            obj.waveName = wSpec.name;
            obj.waveBanner = wSpec.banner;
            obj.waveCooldown = 0;
            obj.waveSpawned = true;
            state.mobs = state.mobs.filter(function (m) { return m && m.state !== MOB_STATES.DEAD; });
            var baseSeq = (state.eventSeq || 0) + 1;
            var spawnedUids = [];
            for (var i = 0; i < spawns.length; i++) {
                var sp = spawns[i];
                var mob = c.createMobInstance({
                    uid: 'siege_w' + wSpec.wave + '_' + (i + 1) + '_' + baseSeq,
                    mobId: sp.mobId,
                    bossId: sp.isSiegeBoss ? 'siege_slayer_king' : sp.mobId,
                    name: sp.name,
                    role: sp.role,
                    u: sp.u - 0.5,
                    v: sp.v - 0.5,
                    hpOverride: sp.hp,
                    lvOverride: sp.lv,
                    acOverride: sp.ac,
                    dmgOverride: sp.dmg,
                    dbOverride: sp.db,
                    hitOverride: sp.hit,
                    respawnSec: 999999,
                    noLoot: true
                }, i);
                mob.u = sp.u;
                mob.v = sp.v;
                mob.prevU = sp.u;
                mob.prevV = sp.v;
                mob.spawnU = sp.u;
                mob.spawnV = sp.v;
                mob.mr = sp.mr;
                mob.dr = sp.dr;
                mob.atkSpd = sp.atkSpd;
                mob.moveSpeed = sp.moveSpeed;
                mob.castBaseDmg = sp.castBaseDmg || 0;
                mob.isSiegeEnemy = true;
                mob.isSiegeBoss = !!sp.isSiegeBoss;
                mob.siegeWave = wSpec.wave;
                mob.towerDmgMult = sp.towerDmgMult || 1.0;
                mob.difficultyTag = obj.difficulty;
                mob.state = MOB_STATES.CHASE;
                mob.aggroRange = 30;
                mob.leashRange = 38;
                mob.attackRange = sp.isSiegeBoss ? 2.2 : 1.75;
                mob.castCd = sp.isSiegeBoss ? 4.2 : 0;
                mob.partBreak = null;
                state.mobs.push(mob);
                spawnedUids.push(mob.uid);
            }
            // 僅在主角開啟自動戰鬥時預設鎖定新波次首位敵軍，嚴禁在手動模式偷偷替主角選敵
            if (state.autoCombat && !state.targetMobUid && state.mobs.length > 0) {
                state.targetMobUid = state.mobs[0].uid;
            }
            c.emit({
                type: 'siege_wave_spawned',
                wave: wSpec.wave,
                totalWaves: obj.totalWaves,
                waveName: wSpec.name,
                banner: wSpec.banner,
                count: spawnedUids.length,
                uids: spawnedUids,
                u: obj.tower.u,
                v: obj.tower.v
            });
            return spawnedUids.length;
        }

        function init() {
            var diff = hallConfig.difficulty === 'authentic' ? 'authentic' : 'practice';
            var formal = !!(isLiveSync() && hallConfig.formalMode);
            var twMaxHp = diff === 'authentic' ? TOWER_SPEC.authenticHp : TOWER_SPEC.practiceHp;
            var runSeq = typeof c.getMapRunSeq === 'function' ? c.getMapRunSeq() : 1;
            var tag = c.sessionTag || 's';
            obj = {
                mode: 'siege_defense',
                runId: 'siege_' + tag + '_' + runSeq + '_' + Math.floor(rng() * 1e6).toString(36),
                bossId: SIEGE_CONFIG.id,
                bossName: SIEGE_CONFIG.shortTitle + '戰',
                castleId: SIEGE_CONFIG.castleId,
                castleName: SIEGE_CONFIG.castleName,
                difficulty: diff,
                formalMode: formal,
                waveIndex: 0,
                totalWaves: SIEGE_CONFIG.totalWaves,
                waveName: '',
                waveBanner: '',
                waveCooldown: 0,
                waveSpawned: false,
                totalEnemies: getTotalEnemyCount(),
                kills: 0,
                tower: {
                    uid: TOWER_SPEC.uid,
                    name: TOWER_SPEC.name,
                    spriteName: TOWER_SPEC.spriteName,
                    u: TOWER_SPEC.u,
                    v: TOWER_SPEC.v,
                    radius: TOWER_SPEC.radius,
                    hp: twMaxHp,
                    maxHp: twMaxHp,
                    ac: TOWER_SPEC.ac,
                    dr: TOWER_SPEC.dr,
                    destroyed: false,
                    hurtFlash: 0
                }
            };
            active = true;
            state.objective = obj;
            return obj;
        }

        function start() {
            if (!active || !obj) return 0;
            return spawnWave(0);
        }

        function step(dtSec) {
            if (!active || !obj) return;
            if (obj.tower && obj.tower.hurtFlash > 0) {
                obj.tower.hurtFlash = Math.max(0, obj.tower.hurtFlash - dtSec);
            }
            if (state.bossHall && state.bossHall.settled) return;
            if (obj.waveCooldown > 0) {
                obj.waveCooldown = Math.max(0, obj.waveCooldown - dtSec);
                if (obj.waveCooldown <= 0) {
                    spawnWave(obj.waveIndex);
                }
            }
        }

        function damageTower(rawDmg, mob) {
            if (!active || !obj || (state.bossHall && state.bossHall.settled)) return 0;
            var tw = obj.tower;
            if (!tw || tw.destroyed || tw.hp <= 0) return 0;
            var mult = (mob && mob.towerDmgMult > 0) ? mob.towerDmgMult : 1.0;
            var dmg = Math.max(8, Math.floor((Math.max(10, Number(rawDmg) || 10) * mult) - (tw.dr || 0)));
            tw.hp = Math.max(0, tw.hp - dmg);
            tw.hurtFlash = 0.28;
            c.emit({
                type: 'siege_tower_hit',
                mobUid: mob ? mob.uid : null,
                mobName: mob ? mob.name : '',
                dmg: dmg,
                hp: Math.floor(tw.hp),
                maxHp: Math.floor(tw.maxHp),
                hpPct: Math.max(0, Math.min(100, Math.round((tw.hp / Math.max(1, tw.maxHp)) * 100))),
                u: tw.u,
                v: tw.v
            });
            if (tw.hp <= 0) {
                tw.destroyed = true;
                c.emit({ type: 'siege_tower_destroyed', killer: mob ? mob.name : '', u: tw.u, v: tw.v });
                if (c.claimHallSettlement(true)) {
                    var ht = typeof c.getHallTracker === 'function' ? c.getHallTracker() : null;
                    var failReport = ht
                        ? ht.finalizeReport('defeat', state.simTimeSec, { exp: 0, gold: 0, drops: [] })
                        : { outcome: 'defeat', bossId: obj.bossId, bossName: obj.bossName, elapsedSec: Math.max(0.5, +state.simTimeSec.toFixed(2)), members: [], loot: { exp: 0, gold: 0, drops: [] } };
                    failReport.bossId = obj.bossId;
                    failReport.bossName = obj.bossName;
                    failReport.difficulty = obj.difficulty;
                    failReport.difficultyLabel = obj.difficulty === 'authentic' ? '正式守城' : '守城演練';
                    failReport.formalMode = obj.formalMode;
                    failReport.isSiegeDefense = true;
                    failReport.siegeSummary = buildSummary(false, 'tower_destroyed', null);
                    c.emit({ type: 'boss_hall_failed', report: failReport });
                }
            }
            return dmg;
        }

        function onBossZoneCast(hitZoneFor, baseCastRoll, mob) {
            if (!active || !obj || !obj.tower || obj.tower.destroyed) return 0;
            if (typeof hitZoneFor !== 'function') return 0;
            var hitZ = hitZoneFor(obj.tower.u, obj.tower.v);
            if (!hitZ) return 0;
            return damageTower(Math.max(45, Math.round(baseCastRoll * 0.75)), mob);
        }

        function onMobKilled(mob) {
            if (!active || !obj || !mob || !mob.isSiegeEnemy || (state.bossHall && state.bossHall.settled)) return false;
            obj.kills += 1;
            var aliveLeft = 0;
            for (var i = 0; i < state.mobs.length; i++) {
                var sm = state.mobs[i];
                if (sm && sm.isSiegeEnemy && sm.state !== MOB_STATES.DEAD) aliveLeft++;
            }
            if (aliveLeft > 0) return true;
            if (obj.waveIndex + 1 < obj.totalWaves) {
                var clearedWave = obj.waveIndex + 1;
                obj.waveIndex += 1;
                obj.waveCooldown = SIEGE_CONFIG.waveDelaySec || 2.5;
                c.emit({
                    type: 'siege_wave_cleared',
                    clearedWave: clearedWave,
                    nextWave: obj.waveIndex + 1,
                    totalWaves: obj.totalWaves,
                    cooldownSec: obj.waveCooldown,
                    u: obj.tower.u,
                    v: obj.tower.v
                });
            } else if (!obj.tower.destroyed && c.claimHallSettlement(false)) {
                var rewardObj = computeSiegeReward({
                    towerHp: obj.tower.hp,
                    towerMaxHp: obj.tower.maxHp,
                    difficulty: obj.difficulty,
                    formalMode: obj.formalMode,
                    rng: rng
                });
                var siegeLoot = { exp: rewardObj.exp || 0, gold: rewardObj.gold || 0, drops: rewardObj.drops || [] };
                if (typeof c.clearAilments === 'function') c.clearAilments(player);
                var ht = typeof c.getHallTracker === 'function' ? c.getHallTracker() : null;
                var siegeReport = ht
                    ? ht.finalizeReport('victory', state.simTimeSec, siegeLoot)
                    : { outcome: 'victory', bossId: obj.bossId, bossName: obj.bossName, elapsedSec: Math.max(0.5, +state.simTimeSec.toFixed(2)), members: [], loot: siegeLoot };
                siegeReport.bossId = obj.bossId;
                siegeReport.bossName = obj.bossName;
                siegeReport.difficulty = obj.difficulty;
                siegeReport.difficultyLabel = obj.difficulty === 'authentic' ? '正式守城' : '守城演練';
                siegeReport.formalMode = obj.formalMode;
                siegeReport.isSiegeDefense = true;
                if (rewardObj.grade) siegeReport.grade = rewardObj.grade;
                siegeReport.siegeSummary = buildSummary(true, null, rewardObj);
                siegeReport.siegePayout = {
                    runId: obj.runId,
                    gold: siegeLoot.gold,
                    exp: siegeLoot.exp,
                    drops: siegeLoot.drops
                };
                c.emit({ type: 'boss_hall_cleared', report: siegeReport });
            }
            return true;
        }

        function onPlayerDeath(failReport) {
            if (!active || !obj || !failReport) return false;
            failReport.bossId = obj.bossId;
            failReport.bossName = obj.bossName;
            failReport.difficulty = obj.difficulty;
            failReport.difficultyLabel = obj.difficulty === 'authentic' ? '正式守城' : '守城演練';
            failReport.formalMode = obj.formalMode;
            failReport.isSiegeDefense = true;
            failReport.siegeSummary = buildSummary(false, 'player_dead', null);
            return true;
        }

        function pickEnemyTarget(mob) {
            if (!active || !obj || !mob || !mob.isSiegeEnemy) return null;
            var tw = obj.tower;
            var bestTaunt = null;
            var bestTauntDist = Infinity;
            var bestNear = null;
            var bestNearScore = -1;
            if (!player.dead && !c.isInSafeZone(player.u, player.v)) {
                var dpS = c.dist2D(mob.u, mob.v, player.u, player.v);
                if (dpS <= 4.2) {
                    bestNearScore = 3.2 / (dpS + 1.0);
                    bestNear = { isPlayer: true, isCompanion: false, isTower: false, ent: player, dist: dpS };
                }
            }
            for (var si = 0; si < state.companions.length; si++) {
                var sc = state.companions[si];
                if (sc.state === COMPANION_STATES.DOWNED || c.isInSafeZone(sc.u, sc.v)) continue;
                var dcS = c.dist2D(mob.u, mob.v, sc.u, sc.v);
                if (sc.tauntUntil > state.simTimeSec && dcS <= 8.0 && dcS < bestTauntDist) {
                    bestTauntDist = dcS;
                    bestTaunt = { isPlayer: false, isCompanion: true, isTower: false, ent: sc, dist: dcS };
                }
                if (dcS <= 4.2) {
                    var scScore = (sc.aggroWeight || 4) / (dcS + 1.0);
                    if (scScore > bestNearScore) {
                        bestNearScore = scScore;
                        bestNear = { isPlayer: false, isCompanion: true, isTower: false, ent: sc, dist: dcS };
                    }
                }
            }
            if (bestTaunt) return bestTaunt;
            if (bestNear) return bestNear;
            if (tw && !tw.destroyed) {
                var dTw = c.dist2D(mob.u, mob.v, tw.u, tw.v);
                return { isPlayer: false, isCompanion: false, isTower: true, ent: tw, dist: dTw };
            }
            return null;
        }

        // v5.9.3 P0：守城傭兵自主防衛索敵——不以主角距離為限，優先攔截正在拆塔或最靠近守護塔之敵軍
        function pickDefenseTarget(comp) {
            if (!active || !obj || (state.bossHall && state.bossHall.settled)) return null;
            var tw = obj.tower;
            if (!tw || !Array.isArray(state.mobs) || state.mobs.length === 0) return null;
            var bestMob = null;
            var bestScore = Infinity;
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (!m || m.state === MOB_STATES.DEAD || m.state === MOB_STATES.LEASH) continue;
                var dTower = c.dist2D(tw.u, tw.v, m.u, m.v);
                var dComp = c.dist2D(comp.u, comp.v, m.u, m.v);
                var attackingTower = (m.lastTargetType === 'tower' && dTower <= 4.5);
                var score = attackingTower
                    ? (-100 + dComp * 0.65)
                    : (dTower * 1.15 + dComp * 0.85);
                if (m.isSiegeBoss && m.castState) score -= 12;
                if (comp.targetMobUid && comp.targetMobUid === m.uid) score -= 1.6;
                if (score < bestScore) {
                    bestScore = score;
                    bestMob = m;
                }
            }
            return bestMob;
        }

        function isAutonomousDefenseActive() {
            return !!(active && obj && !(state.bossHall && state.bossHall.settled));
        }

        function getState() {
            if (!active || !obj || !obj.tower) return null;
            var tw = obj.tower;
            return {
                mode: 'siege_defense',
                runId: obj.runId,
                castleId: obj.castleId,
                castleName: obj.castleName,
                difficulty: obj.difficulty,
                formalMode: obj.formalMode,
                waveIndex: obj.waveIndex,
                waveNumber: Math.min(obj.totalWaves, obj.waveIndex + 1),
                totalWaves: obj.totalWaves,
                waveName: obj.waveName,
                waveCooldown: +Math.max(0, obj.waveCooldown || 0).toFixed(2),
                aliveEnemies: countAliveEnemies(),
                kills: obj.kills,
                totalEnemies: obj.totalEnemies,
                settled: !!(state.bossHall && state.bossHall.settled),
                tower: {
                    uid: tw.uid,
                    name: tw.name,
                    spriteName: tw.spriteName || tw.name,
                    u: tw.u,
                    v: tw.v,
                    radius: tw.radius,
                    hp: Math.max(0, Math.floor(tw.hp)),
                    maxHp: Math.max(1, Math.floor(tw.maxHp)),
                    hpPct: Math.max(0, Math.min(100, Math.round((tw.hp / Math.max(1, tw.maxHp)) * 100))),
                    destroyed: !!tw.destroyed,
                    hurtFlash: +(tw.hurtFlash || 0)
                }
            };
        }

        function cleanup() {
            active = false;
            obj = null;
            if (state) state.objective = { mode: 'boss_kill' };
        }

        return {
            mode: 'siege_defense',
            init: init,
            start: start,
            step: step,
            damageTower: damageTower,
            onBossZoneCast: onBossZoneCast,
            onMobKilled: onMobKilled,
            onPlayerDeath: onPlayerDeath,
            pickEnemyTarget: pickEnemyTarget,
            pickDefenseTarget: pickDefenseTarget,
            isAutonomousDefenseActive: isAutonomousDefenseActive,
            getState: getState,
            cleanup: cleanup
        };
    }

    return {
        SIEGE_CONFIG: SIEGE_CONFIG,
        TOWER_SPEC: TOWER_SPEC,
        GATE_SPAWNS: GATE_SPAWNS,
        RALLY_POINT: RALLY_POINT,
        PRELOAD_MOBS: PRELOAD_MOBS,
        WAVES: WAVES,
        SIEGE_REWARD_POOL: SIEGE_REWARD_POOL,
        FOCUS_DROP_IDS: FOCUS_DROP_IDS,
        getTotalEnemyCount: getTotalEnemyCount,
        getWaveSpec: getWaveSpec,
        buildWaveSpawnList: buildWaveSpawnList,
        computeDefenseGrade: computeDefenseGrade,
        computeSiegeReward: computeSiegeReward,
        createSiegeLedger: createSiegeLedger,
        createSiegeObjectiveController: createSiegeObjectiveController
    };
});
