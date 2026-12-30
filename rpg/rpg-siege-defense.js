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

    // v6.0.0 無盡守城三守點規格（皆經 map-prototype.js 肯特內城可走區域核實）
    var DEFENSE_POSTS = Object.freeze({
        nw: Object.freeze({ id: 'nw', label: '西北城門', shortLabel: '西北門', u: 9.4, v: 11.0, roleDesc: '攔截西北攻城手與突擊隊' }),
        ne: Object.freeze({ id: 'ne', label: '東北城門', shortLabel: '東北門', u: 20.6, v: 10.2, roleDesc: '攔截東北攻城手與突擊隊' }),
        tower: Object.freeze({ id: 'tower', label: '中央守護塔', shortLabel: '守護塔', u: 16.8, v: 17.8, roleDesc: '阻截爆破兵與漏網敵軍' })
    });
    var DEFENSE_POST_ORDER = Object.freeze(['nw', 'ne', 'tower']);

    var ENDLESS_CONFIG = Object.freeze({
        id: 'kent_siege_endless',
        title: '無盡守城：雙線軍團',
        shortTitle: '無盡守城',
        waveDelaySec: 2.2,
        cycleLength: 5,
        maxAliveEnemies: 12,
        practiceTowerHp: 12000,
        authenticTowerHp: 18000,
        repairTowerPct: 0.20,
        escalateEnemyMultStep: 0.18,
        escalateRewardMultStep: 0.25,
        maxEscalateRewardMult: 2.0,
        milestoneWaves: Object.freeze([5, 10, 15, 20]),
        capWave: 20
    });

    var ENDLESS_PHASE_META = Object.freeze([
        Object.freeze({ phase: 1, tag: '雙門先鋒', name: '雙門先鋒突擊', banner: '雙門同步湧入血盟先鋒與重甲護衛，穩住各線防區！' }),
        Object.freeze({ phase: 2, tag: '遠程壓制', name: '單側遠程攻城壓制', banner: '遠程攻城手於城門外圍架砲蓄力！立即派兵貼近打斷攻城砲！' }),
        Object.freeze({ phase: 3, tag: '雙側攻城', name: '雙側同步攻城砲擊', banner: '警報！西北與東北城門同時架設遠程攻城砲，雙線分兵同步壓制！' }),
        Object.freeze({ phase: 4, tag: '爆破突襲', name: '爆破兵與護衛混編', banner: '警報！高速爆破兵直衝中央守護塔，中路防線務必在引爆前擊殺！' }),
        Object.freeze({ phase: 5, tag: '主將總攻', name: '敵軍主將總攻', banner: '敵軍主將【暗殺軍王史雷佛】親率總攻，對側城門同步發動攻城砲擊！' })
    ]);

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

    // 依出戰傭兵（0~7 名，不含寵物／召喚獸）產出標準三守點配置
    function isMercCompanion(c) {
        return !!(c && c.kind === 'merc');
    }

    function isSupportOrCasterClass(cls) {
        var k = String(cls || '').toLowerCase();
        return k === 'mage' || k === '法師' || k === 'illusion' || k === 'illusionist' || k === '幻術士';
    }

    function getBalancedSplitQuota(mercCount) {
        var n = Math.max(0, Math.min(7, Math.floor(Number(mercCount) || 0)));
        if (n === 0) return { nw: 0, ne: 0, tower: 0 };
        if (n === 1) return { nw: 0, ne: 0, tower: 1 };
        if (n === 2) return { nw: 1, ne: 1, tower: 0 };
        if (n === 3) return { nw: 1, ne: 1, tower: 1 };
        if (n === 4) return { nw: 2, ne: 1, tower: 1 };
        if (n === 5) return { nw: 2, ne: 2, tower: 1 };
        if (n === 6) return { nw: 2, ne: 2, tower: 2 };
        return { nw: 3, ne: 3, tower: 1 };
    }

    function buildDefaultAssignments(companions, strategy) {
        var list = Array.isArray(companions) ? companions.filter(isMercCompanion).slice(0, 7) : [];
        var map = Object.create(null);
        if (list.length === 0) return map;
        if (strategy === 'concentrated') {
            for (var ci = 0; ci < list.length; ci++) {
                map[list[ci].uid] = 'tower';
            }
            return map;
        }
        var quota = getBalancedSplitQuota(list.length);
        var rem = list.slice();
        var towerList = [];
        // 優先安排補師／法師駐守中央守護塔兼顧阻爆與支援，其餘分配至西北／東北城門
        for (var ti = rem.length - 1; ti >= 0 && towerList.length < quota.tower; ti--) {
            if (isSupportOrCasterClass(rem[ti].cls)) {
                towerList.push(rem.splice(ti, 1)[0]);
            }
        }
        while (towerList.length < quota.tower && rem.length > 0) {
            towerList.push(rem.pop());
        }
        for (var k = 0; k < towerList.length; k++) {
            map[towerList[k].uid] = 'tower';
        }
        var nwCnt = 0;
        var neCnt = 0;
        for (var ri = 0; ri < rem.length; ri++) {
            if (nwCnt < quota.nw && (nwCnt <= neCnt || neCnt >= quota.ne)) {
                map[rem[ri].uid] = 'nw';
                nwCnt++;
            } else if (neCnt < quota.ne) {
                map[rem[ri].uid] = 'ne';
                neCnt++;
            } else {
                map[rem[ri].uid] = 'tower';
            }
        }
        return map;
    }

    // 建構無盡守城單波敵軍規格（每 5 波一輪，單場嚴守 <= 12 隻）
    function buildEndlessWaveSpec(waveNum, difficulty, partyScaleMult, escalateStacks) {
        var w = Math.max(1, Math.floor(Number(waveNum) || 1));
        var cycle = Math.floor((w - 1) / ENDLESS_CONFIG.cycleLength); // 0, 1, 2...
        var phaseIdx = (w - 1) % ENDLESS_CONFIG.cycleLength;          // 0..4
        var phaseMeta = ENDLESS_PHASE_META[phaseIdx];
        var isPractice = difficulty !== 'authentic';
        var escMult = 1 + Math.max(0, Number(escalateStacks) || 0) * ENDLESS_CONFIG.escalateEnemyMultStep;
        var cycleHpMult = Math.pow(1.18, cycle) * (1 + phaseIdx * 0.05) * escMult;
        var cycleDmgMult = Math.pow(1.13, cycle) * (1 + phaseIdx * 0.03) * Math.sqrt(escMult);
        var pScale = Math.max(0.75, Math.min(2.1, Number(partyScaleMult) || 1));
        var hpBaseMult = (isPractice ? 0.56 : 1.0) * pScale * cycleHpMult;
        var dmgBaseMult = (isPractice ? 0.68 : 1.0) * cycleDmgMult;
        var artilleryCastSec = Math.max(1.50, +(2.05 - cycle * 0.12).toFixed(2));
        var artilleryCdSec = Math.max(1.25, +(1.85 - cycle * 0.10).toFixed(2));
        var primaryGate = (cycle % 2 === 0) ? 'nw' : 'ne';
        var otherGate = primaryGate === 'nw' ? 'ne' : 'nw';

        var templates = {
            raider: {
                mobId: 'endless_raider', name: '暴風之刃', role: 'melee', siegeRole: 'raider', siegeRoleLabel: '先鋒',
                lv: 54 + cycle * 4, baseHp: 1150, ac: -36 - cycle * 3, mr: 38, dr: 4 + cycle,
                dmg: [14, 24], db: 9, hit: 48 + cycle * 3, atkSpd: 1.32, moveSpeed: 2.85, towerDmgMult: 1.0
            },
            vanguard: {
                mobId: 'endless_vanguard', name: '暗黑黑騎士', role: 'melee', siegeRole: 'vanguard', siegeRoleLabel: '重甲護衛',
                lv: 58 + cycle * 4, baseHp: 2050, ac: -48 - cycle * 4, mr: 48, dr: 9 + cycle * 2,
                dmg: [16, 28], db: 10, hit: 52 + cycle * 3, atkSpd: 1.45, moveSpeed: 2.55, towerDmgMult: 1.1
            },
            artillery: {
                mobId: 'endless_artillery', name: '受詛咒的黑暗妖精騎士', role: 'melee', siegeRole: 'artillery', siegeRoleLabel: '遠程攻城手',
                lv: 60 + cycle * 4, baseHp: 1380, ac: -42 - cycle * 3, mr: 56, dr: 6 + cycle,
                dmg: [18, 30], db: 12, hit: 54 + cycle * 3, atkSpd: 1.38, moveSpeed: 2.65,
                towerDmgMult: 1.0, artilleryBaseDmg: Math.round(1120 * dmgBaseMult),
                artilleryCastSec: artilleryCastSec, artilleryCdSec: artilleryCdSec
            },
            sapper: {
                mobId: 'endless_sapper', name: '毒蛇之牙', role: 'melee', siegeRole: 'sapper', siegeRoleLabel: '爆破兵',
                lv: 59 + cycle * 4, baseHp: 1120, ac: -38 - cycle * 3, mr: 44, dr: 4 + cycle,
                dmg: [16, 26], db: 10, hit: 52 + cycle * 3, atkSpd: 1.25, moveSpeed: 3.35,
                towerDmgMult: 1.0, sapperBlastDmg: Math.round(1020 * dmgBaseMult), sapperFuseSec: Math.max(1.5, +(2.0 - cycle * 0.08).toFixed(2))
            },
            commander: {
                mobId: 'siege_slayer_king', name: '暗殺軍王史雷佛', role: 'boss', siegeRole: 'commander', siegeRoleLabel: '敵軍主將',
                isSiegeBoss: true, lv: 70 + cycle * 5, baseHp: 5400, ac: -58 - cycle * 4, mr: 70, dr: 11 + cycle * 2,
                dmg: [24, 42], db: 15, hit: 62 + cycle * 4, atkSpd: 1.32, moveSpeed: 2.70,
                castBaseDmg: Math.round(290 * dmgBaseMult), towerDmgMult: 1.4
            }
        };

        var roster = [];
        function addUnit(kind, gate, du, dv) {
            if (roster.length >= ENDLESS_CONFIG.maxAliveEnemies) return;
            var t = templates[kind];
            if (!t) return;
            var g = GATE_SPAWNS[gate] || GATE_SPAWNS.nw;
            var hp = Math.max(180, Math.round(t.baseHp * hpBaseMult));
            var d0 = Math.max(6, Math.round(t.dmg[0] * dmgBaseMult));
            var d1 = Math.max(d0 + 4, Math.round(t.dmg[1] * dmgBaseMult));
            // 遠程攻城手於城門內側就位架砲（西北 ~7.9,10.0；東北 ~21.2,9.1），開局即就射擊位不浪費空走時間
            var holdU = gate === 'nw' ? +(7.9 + (du || 0) * 0.5).toFixed(2) : +(21.2 + (du || 0) * 0.5).toFixed(2);
            var holdV = gate === 'nw' ? +(10.0 + (dv || 0) * 0.5).toFixed(2) : +(9.1 + (dv || 0) * 0.5).toFixed(2);
            roster.push({
                mobId: t.mobId,
                name: t.name,
                role: t.role,
                siegeRole: t.siegeRole,
                siegeRoleLabel: t.siegeRoleLabel,
                siegeGate: gate,
                isSiegeEnemy: true,
                isSiegeBoss: !!t.isSiegeBoss,
                siegeWave: w,
                u: +(g.u + (du || 0)).toFixed(2),
                v: +(g.v + (dv || 0)).toFixed(2),
                siegeHoldU: holdU,
                siegeHoldV: holdV,
                lv: Math.min(95, t.lv),
                hp: hp,
                maxHp: hp,
                ac: t.ac,
                mr: t.mr,
                dr: t.dr,
                dmg: [d0, d1],
                db: Math.max(4, Math.round(t.db * dmgBaseMult)),
                hit: t.hit,
                atkSpd: t.atkSpd,
                moveSpeed: t.moveSpeed,
                castBaseDmg: t.castBaseDmg || 0,
                towerDmgMult: t.towerDmgMult || 1.0,
                artilleryBaseDmg: t.artilleryBaseDmg || 0,
                artilleryCastSec: t.artilleryCastSec || 0,
                artilleryCdSec: t.artilleryCdSec || 0,
                sapperBlastDmg: t.sapperBlastDmg || 0,
                sapperFuseSec: t.sapperFuseSec || 0,
                respawnSec: 999999,
                noLoot: true
            });
        }

        if (phaseIdx === 0) {
            // 第 1 波：雙門一般進攻（先鋒＋重甲護衛，第 2 輪起追加 1 名攻城手探線）
            addUnit('vanguard', 'nw', 0.2, 1.0);
            addUnit('raider', 'nw', -0.6, 0.5);
            addUnit('raider', 'nw', 0.8, 0.8);
            addUnit('vanguard', 'ne', 0.2, 1.0);
            addUnit('raider', 'ne', -0.6, 0.5);
            addUnit('raider', 'ne', 0.7, 0.9);
            if (cycle >= 1) addUnit('artillery', primaryGate, -0.2, 0.2);
            if (cycle >= 2) addUnit('artillery', otherGate, 0.2, 0.2);
        } else if (phaseIdx === 1) {
            // 第 2 波：單側遠程攻城壓制＋對側牽制
            addUnit('artillery', primaryGate, -0.5, 0.4);
            addUnit('artillery', primaryGate, 0.6, 0.6);
            addUnit('vanguard', primaryGate, 0.0, 1.4);
            addUnit('vanguard', primaryGate, 0.8, 1.2);
            addUnit('raider', otherGate, -0.4, 0.6);
            addUnit('vanguard', otherGate, 0.4, 1.1);
            if (cycle >= 1) addUnit('artillery', otherGate, 0.0, 0.3);
            if (cycle >= 2) addUnit('sapper', otherGate, -0.3, 1.3);
        } else if (phaseIdx === 2) {
            // 第 3 波：雙側同步攻城（西北與東北同時架設遠程攻城手＋重甲護衛！）
            addUnit('artillery', 'nw', -0.5, 0.4);
            addUnit('artillery', 'nw', 0.5, 0.6);
            addUnit('vanguard', 'nw', 0.1, 1.4);
            addUnit('artillery', 'ne', -0.5, 0.4);
            addUnit('artillery', 'ne', 0.5, 0.6);
            addUnit('vanguard', 'ne', 0.1, 1.4);
            if (cycle >= 1) {
                addUnit('vanguard', 'nw', -0.4, 1.5);
                addUnit('vanguard', 'ne', -0.4, 1.5);
            }
            if (cycle >= 2) {
                addUnit('artillery', 'nw', 0.0, 0.1);
                addUnit('artillery', 'ne', 0.0, 0.1);
            }
        } else if (phaseIdx === 3) {
            // 第 4 波：爆破兵與護衛混編＋雙門攻城支援
            addUnit('sapper', 'nw', -0.3, 1.1);
            addUnit('sapper', 'ne', 0.3, 1.1);
            addUnit('artillery', 'nw', 0.4, 0.3);
            addUnit('artillery', 'ne', -0.4, 0.3);
            addUnit('vanguard', 'nw', -0.5, 1.3);
            addUnit('vanguard', 'ne', 0.5, 1.3);
            addUnit('sapper', primaryGate, 0.1, 1.4);
            if (cycle >= 1) addUnit('sapper', otherGate, -0.1, 1.4);
            if (cycle >= 2) {
                addUnit('artillery', primaryGate, -0.2, 0.2);
                addUnit('artillery', otherGate, 0.2, 0.2);
            }
        } else {
            // 第 5 波：敵軍主將總攻＋對側雙攻城手與爆破兵夾擊
            addUnit('commander', primaryGate, 0.4, 1.0);
            addUnit('vanguard', primaryGate, -0.6, 1.2);
            addUnit('artillery', primaryGate, 0.0, 0.2);
            addUnit('artillery', otherGate, -0.5, 0.4);
            addUnit('artillery', otherGate, 0.5, 0.5);
            addUnit('vanguard', otherGate, 0.1, 1.3);
            addUnit('sapper', otherGate, -0.3, 1.4);
            if (cycle >= 2) addUnit('sapper', primaryGate, 0.7, 1.4);
            if (cycle >= 1) addUnit('vanguard', primaryGate, 0.9, 1.3);
        }

        return {
            wave: w,
            cycle: cycle + 1,
            phase: phaseIdx + 1,
            tag: phaseMeta.tag,
            name: '第 ' + w + ' 波（第 ' + (cycle + 1) + ' 輪）：' + phaseMeta.name,
            shortName: phaseMeta.tag,
            banner: phaseMeta.banner,
            spawns: roster
        };
    }

    // 無盡模式里程碑封頂獎勵試算（嚴格依里程碑 5/10/15/20 波階梯發放並封頂，正式模式未滿 5 波 0 獎勵）
    function computeEndlessMilestoneReward(opts) {
        var o = opts || {};
        var wavesCleared = Math.max(0, Math.floor(Number(o.wavesCleared) || 0));
        var formalMode = !!o.formalMode;
        var isPractice = o.difficulty !== 'authentic' || !formalMode;
        var escRewardMult = Math.max(1, Math.min(ENDLESS_CONFIG.maxEscalateRewardMult, Number(o.escalateRewardMult) || 1));
        var rngFn = typeof o.rng === 'function' ? o.rng : Math.random;

        var milestonesHit = 0;
        for (var mi = 0; mi < ENDLESS_CONFIG.milestoneWaves.length; mi++) {
            if (wavesCleared >= ENDLESS_CONFIG.milestoneWaves[mi]) milestonesHit++;
        }
        var milestoneWave = milestonesHit > 0 ? ENDLESS_CONFIG.milestoneWaves[milestonesHit - 1] : 0;
        var gold = 0;
        var exp = 0;
        var drops = [];

        if (milestonesHit > 0) {
            var baseGold = isPractice ? (6000 + milestoneWave * 1600) : (25000 + milestoneWave * 9500);
            var baseExp = isPractice ? (4000 + milestoneWave * 1100) : (18000 + milestoneWave * 6800);
            gold = Math.round(baseGold * escRewardMult);
            exp = Math.round(baseExp * escRewardMult);

            var gRolls = Math.min(3, milestonesHit);
            var eRolls = isPractice ? 1 : Math.min(3, milestonesHit);
            for (var gi = 0; gi < gRolls; gi++) {
                var gItem = pickWeighted(SIEGE_REWARD_POOL.guaranteed, rngFn);
                drops.push({ id: gItem.id, name: gItem.name, count: 1, rarity: gItem.rarity || 'rare', blessed: !!gItem.blessed });
            }
            for (var ei = 0; ei < eRolls; ei++) {
                var eItem = pickWeighted(SIEGE_REWARD_POOL.elite, rngFn);
                drops.push({ id: eItem.id, name: eItem.name, count: 1, rarity: eItem.rarity || 'epic', blessed: !!eItem.blessed });
            }
        }

        var mergedMap = Object.create(null);
        var merged = [];
        for (var di = 0; di < drops.length; di++) {
            var d = drops[di];
            var k = d.id + (d.blessed ? ':b' : '');
            if (mergedMap[k]) mergedMap[k].count += d.count;
            else { var cp = Object.assign({}, d); mergedMap[k] = cp; merged.push(cp); }
        }

        var grade = wavesCleared >= 15
            ? { rank: 'SSS', label: 'SSS 雙線傳奇', color: '#fde047', mult: 1.5, eliteRolls: 3 }
            : (wavesCleared >= 10
                ? { rank: 'S', label: 'S 鋼鐵防線', color: '#fb923c', mult: 1.25, eliteRolls: 2 }
                : (wavesCleared >= 5
                    ? { rank: 'A', label: 'A 堅守初成', color: '#38bdf8', mult: 1.05, eliteRolls: 1 }
                    : { rank: 'B', label: 'B 前哨奮戰', color: '#a3e635', mult: 0.9, eliteRolls: 0 }));

        return {
            wavesCleared: wavesCleared,
            milestoneWave: milestoneWave,
            milestonesHit: milestonesHit,
            capped: wavesCleared >= ENDLESS_CONFIG.capWave,
            escalateRewardMult: +escRewardMult.toFixed(2),
            grade: grade,
            gold: gold,
            exp: exp,
            drops: merged,
            formalMode: formalMode
        };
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
                endlessBestWave: 0,
                endlessFormalBestWave: 0,
                endlessPracticeBestWave: 0,
                endlessBestLineup: '',
                endlessTotalRuns: 0,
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
            if (r.isEndless) {
                var ew = Math.max(0, Math.floor(Number(r.wavesCleared) || 0));
                next.endlessTotalRuns = (prev.endlessTotalRuns || 0) + 1;
                if (ew > (prev.endlessBestWave || 0)) {
                    next.endlessBestWave = ew;
                    if (r.lineupLabel) next.endlessBestLineup = String(r.lineupLabel);
                    isNewRec = true;
                }
                if (formal && ew > (prev.endlessFormalBestWave || 0)) {
                    next.endlessFormalBestWave = ew;
                    isNewRec = true;
                }
                if (!formal && ew > (prev.endlessPracticeBestWave || 0)) {
                    next.endlessPracticeBestWave = ew;
                    isNewRec = true;
                }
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

    // v5.9.3 + v6.0.0 可插拔守城勝負控制器：同時支援 standard（3 波）與 endless（無盡雙線軍團）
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

        function isEndlessMode() {
            return !!(obj && obj.variant === 'endless');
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

        function createEmptyLaneStats() {
            return {
                nw: { kills: 0, artilleryKills: 0, artilleryHits: 0, artilleryTowerDmg: 0 },
                ne: { kills: 0, artilleryKills: 0, artilleryHits: 0, artilleryTowerDmg: 0 },
                tower: { kills: 0, sappersDefused: 0, sappersExploded: 0, sapperTowerDmg: 0 }
            };
        }

        function formatDeploymentSummary() {
            if (!obj || !obj.deployment) return '';
            var cnt = { nw: 0, ne: 0, tower: 0 };
            var mercs = (state && Array.isArray(state.companions)) ? state.companions.filter(isMercCompanion) : [];
            for (var i = 0; i < mercs.length; i++) {
                var p = obj.deployment[mercs[i].uid] || 'tower';
                if (cnt[p] != null) cnt[p]++;
            }
            return '西北門 ' + cnt.nw + ' / 東北門 ' + cnt.ne + ' / 守護塔 ' + cnt.tower;
        }

        function syncAssignmentsToCompanions() {
            if (!obj || !isEndlessMode() || !state || !Array.isArray(state.companions)) return;
            var mercs = state.companions.filter(isMercCompanion);
            var existing = obj.deployment || Object.create(null);
            var hasAny = false;
            for (var ei = 0; ei < mercs.length; ei++) {
                if (existing[mercs[ei].uid] && DEFENSE_POSTS[existing[mercs[ei].uid]]) {
                    hasAny = true;
                    break;
                }
            }
            var fallback = buildDefaultAssignments(mercs, obj.deploymentPreset || 'balanced');
            var nextMap = Object.create(null);
            for (var i = 0; i < mercs.length; i++) {
                var m = mercs[i];
                var assigned = (hasAny && existing[m.uid] && DEFENSE_POSTS[existing[m.uid]])
                    ? existing[m.uid]
                    : (fallback[m.uid] || 'tower');
                nextMap[m.uid] = assigned;
                m.siegePost = assigned;
            }
            // 寵物／召喚獸維持原跟隨主角規則，不綁守點
            for (var j = 0; j < state.companions.length; j++) {
                if (!isMercCompanion(state.companions[j])) state.companions[j].siegePost = null;
            }
            obj.deployment = nextMap;
        }

        function computePostAnchorSpot(comp) {
            if (!obj || !isEndlessMode() || !comp || !isMercCompanion(comp)) return null;
            var postId = (obj.deployment && obj.deployment[comp.uid]) || comp.siegePost || 'tower';
            var post = DEFENSE_POSTS[postId] || DEFENSE_POSTS.tower;
            // 同守點多名傭兵依序扇形展開 0.75~1.3 格避免重疊
            var peers = [];
            for (var i = 0; i < state.companions.length; i++) {
                var sc = state.companions[i];
                if (!isMercCompanion(sc)) continue;
                var sp = (obj.deployment && obj.deployment[sc.uid]) || sc.siegePost || 'tower';
                if (sp === postId) peers.push(sc.uid);
            }
            var idx = Math.max(0, peers.indexOf(comp.uid));
            var offsets = [
                { du: 0, dv: 0 },
                { du: -0.85, dv: 0.55 },
                { du: 0.85, dv: 0.55 },
                { du: -0.75, dv: -0.65 },
                { du: 0.75, dv: -0.65 },
                { du: 0, dv: 1.15 },
                { du: 0, dv: -1.1 }
            ];
            var off = offsets[idx % offsets.length];
            var u = +(post.u + off.du).toFixed(2);
            var v = +(post.v + off.dv).toFixed(2);
            if (c.map && typeof c.map.isWalkable === 'function' && !c.map.isWalkable(Math.floor(u), Math.floor(v))) {
                return { u: post.u, v: post.v, postId: postId };
            }
            return { u: u, v: v, postId: postId };
        }

        function placeInitialDefenders() {
            if (!active || !isEndlessMode() || !state || !Array.isArray(state.companions)) return false;
            syncAssignmentsToCompanions();
            for (var i = 0; i < state.companions.length; i++) {
                var comp = state.companions[i];
                if (!isMercCompanion(comp)) continue;
                var spot = computePostAnchorSpot(comp);
                if (!spot) continue;
                comp.u = spot.u;
                comp.v = spot.v;
                comp.prevU = spot.u;
                comp.prevV = spot.v;
                comp.moving = false;
                comp.targetMobUid = null;
            }
            return true;
        }

        function setDeployment(assignments, presetName) {
            if (!active || !isEndlessMode()) return { ok: false, reason: 'not_endless' };
            var next = Object.create(null);
            if (assignments && typeof assignments === 'object') {
                var keys = Object.keys(assignments);
                for (var i = 0; i < keys.length; i++) {
                    var pid = assignments[keys[i]];
                    if (DEFENSE_POSTS[pid]) next[keys[i]] = pid;
                }
            }
            obj.deployment = next;
            if (presetName) obj.deploymentPreset = presetName;
            syncAssignmentsToCompanions();
            c.emit({
                type: 'siege_deployment_updated',
                deployment: Object.assign({}, obj.deployment),
                summary: formatDeploymentSummary()
            });
            return { ok: true, deployment: Object.assign({}, obj.deployment) };
        }

        function setMemberPost(compUid, postId) {
            if (!active || !isEndlessMode()) return { ok: false, reason: 'not_endless' };
            if (!DEFENSE_POSTS[postId]) return { ok: false, reason: 'invalid_post' };
            syncAssignmentsToCompanions();
            obj.deployment[compUid] = postId;
            obj.deploymentPreset = 'custom';
            syncAssignmentsToCompanions();
            c.emit({
                type: 'siege_deployment_updated',
                compUid: compUid,
                postId: postId,
                deployment: Object.assign({}, obj.deployment),
                summary: formatDeploymentSummary()
            });
            return { ok: true, compUid: compUid, postId: postId };
        }

        function applyDeploymentPreset(preset) {
            if (!active || !isEndlessMode()) return { ok: false, reason: 'not_endless' };
            var strat = preset === 'concentrated' ? 'concentrated' : 'balanced';
            var mercs = (state && Array.isArray(state.companions)) ? state.companions.filter(isMercCompanion) : [];
            obj.deploymentPreset = strat;
            obj.deployment = buildDefaultAssignments(mercs, strat);
            syncAssignmentsToCompanions();
            c.emit({
                type: 'siege_deployment_updated',
                preset: strat,
                deployment: Object.assign({}, obj.deployment),
                summary: formatDeploymentSummary()
            });
            return { ok: true, preset: strat, deployment: Object.assign({}, obj.deployment) };
        }

        function buildSummary(won, failReason, rewardObj) {
            var tw = obj && obj.tower;
            var twHp = tw ? Math.max(0, Math.floor(tw.hp)) : 0;
            var twMax = tw ? Math.max(1, Math.floor(tw.maxHp)) : 1;
            var twPct = Math.max(0, Math.min(100, Math.round((twHp / twMax) * 100)));
            var endless = isEndlessMode();
            var wavesCleared = endless
                ? (obj ? obj.wavesCleared : 0)
                : (won ? (obj ? obj.totalWaves : SIEGE_CONFIG.totalWaves) : (obj ? obj.waveIndex : 0));
            var grade = (rewardObj && rewardObj.grade) || computeDefenseGrade(twPct);
            var out = {
                won: !!won,
                isEndless: endless,
                variant: obj ? obj.variant : 'standard',
                runId: obj ? obj.runId : '',
                castleId: obj ? obj.castleId : SIEGE_CONFIG.castleId,
                castleName: obj ? obj.castleName : SIEGE_CONFIG.castleName,
                difficulty: obj ? obj.difficulty : 'practice',
                formalMode: !!(obj && obj.formalMode),
                failReason: failReason || null,
                wavesCleared: wavesCleared,
                totalWaves: endless ? 0 : (obj ? obj.totalWaves : SIEGE_CONFIG.totalWaves),
                cycleReached: endless ? (Math.floor(wavesCleared / ENDLESS_CONFIG.cycleLength) + 1) : 1,
                escalateStacks: obj ? (obj.escalateStacks || 0) : 0,
                kills: obj ? obj.kills : 0,
                totalEnemies: endless ? (obj ? obj.kills : 0) : (obj ? obj.totalEnemies : 0),
                towerHp: twHp,
                towerMaxHp: twMax,
                towerHpPct: twPct,
                grade: grade,
                castleLost: false
            };
            if (endless && obj) {
                out.laneStats = {
                    nw: Object.assign({}, obj.laneStats.nw),
                    ne: Object.assign({}, obj.laneStats.ne),
                    tower: Object.assign({}, obj.laneStats.tower)
                };
                out.artilleryTowerDmg = obj.artilleryTowerDmg || 0;
                out.first5ArtilleryTowerDmg = obj.first5ArtilleryTowerDmg || 0;
                out.sapperTowerDmg = obj.sapperTowerDmg || 0;
                out.lineupLabel = formatDeploymentSummary();
                out.milestonesHit = rewardObj ? (rewardObj.milestonesHit || 0) : 0;
                out.capped = !!(rewardObj && rewardObj.capped);
            }
            return out;
        }

        function spawnWave(waveIdx) {
            if (!active || !obj) return 0;
            var endless = isEndlessMode();
            var wSpec = null;
            var spawns = null;
            var mercCnt = typeof c.countMercs === 'function' ? c.countMercs(true) : 0;
            if (endless) {
                var waveNum = waveIdx + 1;
                var partyScaleE = 0.85 + Math.min(0.85, mercCnt * 0.11);
                wSpec = buildEndlessWaveSpec(waveNum, obj.difficulty, partyScaleE, obj.escalateStacks);
                spawns = wSpec.spawns;
            } else {
                wSpec = getWaveSpec(waveIdx);
                if (!wSpec) return 0;
                var partyScale = obj.difficulty === 'authentic' ? (1 + Math.min(0.65, mercCnt * 0.12)) : 1;
                spawns = buildWaveSpawnList(waveIdx, obj.difficulty, partyScale);
            }
            obj.waveIndex = waveIdx;
            obj.waveName = wSpec.name;
            obj.waveBanner = wSpec.banner;
            obj.waveTag = wSpec.tag || '';
            obj.waveCooldown = 0;
            obj.waveSpawned = true;
            state.mobs = state.mobs.filter(function (m) { return m && m.state !== MOB_STATES.DEAD; });
            var baseSeq = (state.eventSeq || 0) + 1;
            var spawnedUids = [];
            for (var i = 0; i < spawns.length; i++) {
                if (endless && state.mobs.length >= ENDLESS_CONFIG.maxAliveEnemies) break;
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
                mob.siegeGate = sp.siegeGate || 'nw';
                mob.siegeRole = sp.siegeRole || (sp.isSiegeBoss ? 'commander' : 'raider');
                mob.siegeRoleLabel = sp.siegeRoleLabel || '';
                mob.siegeHoldU = sp.siegeHoldU || sp.u;
                mob.siegeHoldV = sp.siegeHoldV || sp.v;
                mob.artilleryBaseDmg = sp.artilleryBaseDmg || 0;
                mob.artilleryCastSec = sp.artilleryCastSec || 0;
                mob.artilleryCdSec = sp.artilleryCdSec || 0;
                mob.artilleryCd = sp.siegeRole === 'artillery' ? 0.15 : 0;
                mob.artilleryCast = null;
                mob.sapperBlastDmg = sp.sapperBlastDmg || 0;
                mob.sapperFuseSec = sp.sapperFuseSec || 0;
                mob.sapperFuse = null;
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
            if (state.autoCombat && !state.targetMobUid && state.mobs.length > 0) {
                state.targetMobUid = state.mobs[0].uid;
            }
            c.emit({
                type: 'siege_wave_spawned',
                isEndless: endless,
                wave: wSpec.wave,
                totalWaves: endless ? 0 : obj.totalWaves,
                cycle: wSpec.cycle || 1,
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
            var variant = hallConfig.siegeVariant === 'endless' ? 'endless' : 'standard';
            var endless = variant === 'endless';
            var twMaxHp = endless
                ? (diff === 'authentic' ? ENDLESS_CONFIG.authenticTowerHp : ENDLESS_CONFIG.practiceTowerHp)
                : (diff === 'authentic' ? TOWER_SPEC.authenticHp : TOWER_SPEC.practiceHp);
            var runSeq = typeof c.getMapRunSeq === 'function' ? c.getMapRunSeq() : 1;
            var tag = c.sessionTag || 's';
            obj = {
                mode: 'siege_defense',
                variant: variant,
                runId: 'siege_' + (endless ? 'endless_' : '') + tag + '_' + runSeq + '_' + Math.floor(rng() * 1e6).toString(36),
                bossId: endless ? ENDLESS_CONFIG.id : SIEGE_CONFIG.id,
                bossName: endless ? ENDLESS_CONFIG.title : (SIEGE_CONFIG.shortTitle + '戰'),
                castleId: SIEGE_CONFIG.castleId,
                castleName: SIEGE_CONFIG.castleName,
                difficulty: diff,
                formalMode: formal,
                waveIndex: 0,
                wavesCleared: 0,
                totalWaves: endless ? 0 : SIEGE_CONFIG.totalWaves,
                waveName: '',
                waveBanner: '',
                waveTag: '',
                waveCooldown: 0,
                waveSpawned: false,
                totalEnemies: endless ? 0 : getTotalEnemyCount(),
                kills: 0,
                escalateStacks: 0,
                completedEscalateStacks: 0,
                pendingEscalateStack: false,
                escalateRewardMult: 1.0,
                intermission: null,
                deploymentPreset: hallConfig.siegeDeploymentPreset || 'balanced',
                deployment: (hallConfig.siegeDeployment && typeof hallConfig.siegeDeployment === 'object')
                    ? Object.assign(Object.create(null), hallConfig.siegeDeployment)
                    : Object.create(null),
                laneStats: createEmptyLaneStats(),
                artilleryTowerDmg: 0,
                first5ArtilleryTowerDmg: 0,
                sapperTowerDmg: 0,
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
            if (endless) syncAssignmentsToCompanions();
            return obj;
        }

        function start() {
            if (!active || !obj) return 0;
            if (isEndlessMode()) placeInitialDefenders();
            return spawnWave(0);
        }

        function findNearestDefenderTo(u, v, maxDist) {
            var best = null;
            var bestD = maxDist;
            if (player && !player.dead && !c.isInSafeZone(player.u, player.v)) {
                var dp = c.dist2D(u, v, player.u, player.v);
                if (dp <= bestD) { bestD = dp; best = player; }
            }
            for (var i = 0; i < state.companions.length; i++) {
                var sc = state.companions[i];
                if (!sc || sc.state === COMPANION_STATES.DOWNED || c.isInSafeZone(sc.u, sc.v)) continue;
                var dc = c.dist2D(u, v, sc.u, sc.v);
                if (dc <= bestD) { bestD = dc; best = sc; }
            }
            return best;
        }

        function finalizeEndlessReport(failReason) {
            obj.intermission = null;
            var hitMilestone = obj.wavesCleared >= 5;
            var rewardObj = computeEndlessMilestoneReward({
                wavesCleared: obj.wavesCleared,
                difficulty: obj.difficulty,
                formalMode: obj.formalMode,
                escalateRewardMult: obj.escalateRewardMult,
                rng: rng
            });
            // P1-2：正式與演練未滿 5 波一律 0 獎勵且不產生 siegePayout，杜絕顯示未入帳虛假戰利品
            var loot = hitMilestone
                ? { exp: rewardObj.exp || 0, gold: rewardObj.gold || 0, drops: rewardObj.drops || [] }
                : { exp: 0, gold: 0, drops: [] };
            var ht = typeof c.getHallTracker === 'function' ? c.getHallTracker() : null;
            var rep = ht
                ? ht.finalizeReport(hitMilestone ? 'victory' : 'defeat', state.simTimeSec, loot)
                : { outcome: hitMilestone ? 'victory' : 'defeat', bossId: obj.bossId, bossName: obj.bossName, elapsedSec: Math.max(0.5, +state.simTimeSec.toFixed(2)), members: [], loot: loot };
            rep.bossId = obj.bossId;
            rep.bossName = obj.bossName;
            rep.difficulty = obj.difficulty;
            rep.difficultyLabel = obj.difficulty === 'authentic' ? '無盡正式' : '無盡演練';
            rep.formalMode = obj.formalMode;
            rep.isSiegeDefense = true;
            rep.isEndlessSiege = true;
            if (rewardObj.grade) rep.grade = rewardObj.grade;
            rep.siegeSummary = buildSummary(hitMilestone, failReason, rewardObj);
            if (hitMilestone) {
                rep.siegePayout = {
                    runId: obj.runId,
                    gold: loot.gold,
                    exp: loot.exp,
                    drops: loot.drops
                };
            }
            return rep;
        }

        function extractEndless() {
            if (!active || !isEndlessMode() || !obj || (state.bossHall && state.bossHall.settled)) {
                return { ok: false, reason: 'not_active_or_settled' };
            }
            if ((obj.wavesCleared || 0) < 5) {
                return { ok: false, reason: 'milestone_not_reached' };
            }
            // P1-B：僅允許於有效波間整補時結算撤離，杜絕選完狂潮開打新波次後立即撤離無風險多領 +25%
            if (!obj.intermission || !obj.intermission.active) {
                return { ok: false, reason: 'intermission_required' };
            }
            if (!c.claimHallSettlement(false)) {
                return { ok: false, reason: 'already_settled' };
            }
            if (typeof c.clearAilments === 'function') c.clearAilments(player);
            var extRep = finalizeEndlessReport('extracted');
            c.emit({ type: 'boss_hall_cleared', report: extRep });
            return { ok: true, wavesCleared: obj.wavesCleared, report: extRep };
        }

        function stepEndlessSpecialEnemies(dtSec) {
            if (!active || !isEndlessMode() || !obj || (state.bossHall && state.bossHall.settled)) return;
            var tw = obj.tower;
            if (!tw || tw.destroyed) return;
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (!m || !m.isSiegeEnemy || m.state === MOB_STATES.DEAD) continue;
                if (m.stunUntil > state.simTimeSec) {
                    if (m.artilleryCast) m.artilleryCast = null;
                    continue;
                }
                // 1. 遠程攻城手：於城門射擊陣位架砲蓄力轟擊守護塔；遭近身攔截即被迫停火應戰
                if (m.siegeRole === 'artillery') {
                    var dHold = c.dist2D(m.u, m.v, m.siegeHoldU, m.siegeHoldV);
                    var interceptor = findNearestDefenderTo(m.u, m.v, 3.6);
                    if (interceptor || dHold > 1.55) {
                        m.artilleryCast = null;
                        if (m.artilleryCd > 0) m.artilleryCd = Math.max(0, m.artilleryCd - dtSec * 0.35);
                        continue;
                    }
                    if (m.artilleryCd > 0) {
                        m.artilleryCd = Math.max(0, m.artilleryCd - dtSec);
                        continue;
                    }
                    if (!m.artilleryCast) {
                        m.artilleryCast = {
                            elapsed: 0,
                            duration: m.artilleryCastSec || 2.3,
                            gate: m.siegeGate || 'nw'
                        };
                        c.emit({
                            type: 'siege_artillery_charge',
                            mobUid: m.uid,
                            mobName: m.name,
                            gate: m.siegeGate || 'nw',
                            duration: m.artilleryCast.duration,
                            u: m.u,
                            v: m.v,
                            tu: tw.u,
                            tv: tw.v
                        });
                    } else {
                        m.artilleryCast.elapsed += dtSec;
                        if (m.artilleryCast.elapsed >= m.artilleryCast.duration) {
                            m.artilleryCast = null;
                            m.artilleryCd = m.artilleryCdSec || 2.0;
                            var gKey = m.siegeGate === 'ne' ? 'ne' : 'nw';
                            var dealt = damageTower(m.artilleryBaseDmg || 480, m, 'artillery');
                            c.emit({
                                type: 'siege_artillery_fire',
                                mobUid: m.uid,
                                mobName: m.name,
                                gate: gKey,
                                dmg: dealt,
                                u: m.u,
                                v: m.v,
                                tu: tw.u,
                                tv: tw.v
                            });
                            if (state.bossHall && state.bossHall.settled) return;
                        }
                    }
                } else if (m.siegeRole === 'sapper') {
                    // P1-1：引信啟動距離放寬至 <= 3.25（覆蓋近戰攻塔停步距離 2.8875），取消距離放寬至 4.2
                    var dTw = c.dist2D(m.u, m.v, tw.u, tw.v);
                    if (dTw <= 3.25) {
                        if (!m.sapperFuse) {
                            m.sapperFuse = { elapsed: 0, duration: m.sapperFuseSec || 2.0 };
                            c.emit({
                                type: 'siege_sapper_arm',
                                mobUid: m.uid,
                                mobName: m.name,
                                duration: m.sapperFuse.duration,
                                u: m.u,
                                v: m.v
                            });
                        } else {
                            m.sapperFuse.elapsed += dtSec;
                            if (m.sapperFuse.elapsed >= m.sapperFuse.duration) {
                                m.sapperFuse = null;
                                m._sapperExploded = true;
                                var blast = damageTower(m.sapperBlastDmg || 1020, m, 'sapper');
                                c.emit({
                                    type: 'siege_sapper_explode',
                                    mobUid: m.uid,
                                    mobName: m.name,
                                    dmg: blast,
                                    u: m.u,
                                    v: m.v,
                                    tu: tw.u,
                                    tv: tw.v
                                });
                                m.hp = 0;
                                if (typeof c.settleMobKill === 'function') c.settleMobKill(m);
                                else { m.state = MOB_STATES.DEAD; onMobKilled(m); }
                                if (state.bossHall && state.bossHall.settled) return;
                            }
                        }
                    } else if (m.sapperFuse && dTw > 4.2) {
                        m.sapperFuse = null;
                    }
                }
            }
        }

        function step(dtSec) {
            if (!active || !obj) return;
            if (obj.tower && obj.tower.hurtFlash > 0) {
                obj.tower.hurtFlash = Math.max(0, obj.tower.hurtFlash - dtSec);
            }
            if (state.bossHall && state.bossHall.settled) return;
            if (isEndlessMode()) {
                syncAssignmentsToCompanions();
                if (obj.intermission && obj.intermission.active) return; // 波間二選一期間暫停刷波
                stepEndlessSpecialEnemies(dtSec);
                if (state.bossHall && state.bossHall.settled) return;
            }
            if (obj.waveCooldown > 0) {
                obj.waveCooldown = Math.max(0, obj.waveCooldown - dtSec);
                if (obj.waveCooldown <= 0) {
                    spawnWave(obj.waveIndex);
                }
            }
        }

        function chooseIntermission(choice) {
            if (!active || !isEndlessMode() || !obj || (state.bossHall && state.bossHall.settled)) {
                return { ok: false, reason: 'already_settled' };
            }
            if (!obj.intermission || !obj.intermission.active) {
                return { ok: false, reason: 'no_intermission' };
            }
            var pick = choice === 'escalate' ? 'escalate' : 'repair';
            var healed = 0;
            if (pick === 'repair') {
                var tw = obj.tower;
                var gain = Math.round(tw.maxHp * ENDLESS_CONFIG.repairTowerPct);
                var prevHp = tw.hp;
                tw.hp = Math.min(tw.maxHp, tw.hp + gain);
                healed = Math.max(0, Math.floor(tw.hp - prevHp));
            } else {
                // P1-B：迎擊狂潮先拉高敵軍強度並標記 pendingEscalateStack，待實際通關該輪 5 波風險波次後才將 +25% 獎勵鎖入 escalateRewardMult
                obj.escalateStacks += 1;
                obj.pendingEscalateStack = true;
            }
            var nextWave = obj.intermission.nextWave;
            obj.intermission = null;
            obj.waveCooldown = 1.2;
            var projectedMult = Math.min(
                ENDLESS_CONFIG.maxEscalateRewardMult,
                +(1 + obj.escalateStacks * ENDLESS_CONFIG.escalateRewardMultStep).toFixed(2)
            );
            c.emit({
                type: 'siege_intermission_chosen',
                choice: pick,
                healed: healed,
                escalateStacks: obj.escalateStacks,
                completedEscalateStacks: obj.completedEscalateStacks,
                pendingEscalateStack: !!obj.pendingEscalateStack,
                escalateRewardMult: obj.escalateRewardMult,
                projectedEscalateRewardMult: projectedMult,
                nextWave: nextWave,
                towerHp: Math.floor(obj.tower.hp),
                towerMaxHp: Math.floor(obj.tower.maxHp)
            });
            return {
                ok: true,
                choice: pick,
                healed: healed,
                escalateStacks: obj.escalateStacks,
                completedEscalateStacks: obj.completedEscalateStacks,
                escalateRewardMult: obj.escalateRewardMult,
                projectedEscalateRewardMult: projectedMult
            };
        }

        function damageTower(rawDmg, mob, sourceKind) {
            if (!active || !obj || (state.bossHall && state.bossHall.settled)) return 0;
            var tw = obj.tower;
            if (!tw || tw.destroyed || tw.hp <= 0) return 0;
            var mult = (sourceKind === 'artillery' || sourceKind === 'sapper')
                ? 1.0
                : ((mob && mob.towerDmgMult > 0) ? mob.towerDmgMult : 1.0);
            var dmg = Math.max(8, Math.floor((Math.max(10, Number(rawDmg) || 10) * mult) - (tw.dr || 0)));
            // P2-2：先寫入攻城手／爆破兵傷害統計，再結算塔毀戰報，確保最後一擊絕不漏記
            if (isEndlessMode() && obj.laneStats) {
                if (sourceKind === 'artillery') {
                    var gKeyD = (mob && mob.siegeGate === 'ne') ? 'ne' : 'nw';
                    obj.laneStats[gKeyD].artilleryHits += 1;
                    obj.laneStats[gKeyD].artilleryTowerDmg += dmg;
                    obj.artilleryTowerDmg += dmg;
                    if ((obj.waveIndex + 1) <= 5) obj.first5ArtilleryTowerDmg += dmg;
                } else if (sourceKind === 'sapper') {
                    obj.laneStats.tower.sappersExploded += 1;
                    obj.laneStats.tower.sapperTowerDmg += dmg;
                    obj.sapperTowerDmg += dmg;
                }
            }
            tw.hp = Math.max(0, tw.hp - dmg);
            tw.hurtFlash = 0.28;
            c.emit({
                type: 'siege_tower_hit',
                mobUid: mob ? mob.uid : null,
                mobName: mob ? mob.name : '',
                sourceKind: sourceKind || 'melee',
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
                var endlessWin = isEndlessMode() && (obj.wavesCleared || 0) >= 5;
                if (c.claimHallSettlement(!endlessWin)) {
                    if (isEndlessMode()) {
                        var endRep = finalizeEndlessReport('tower_destroyed');
                        c.emit({ type: endlessWin ? 'boss_hall_cleared' : 'boss_hall_failed', report: endRep });
                    } else {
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
            }
            return dmg;
        }

        function onMobDamaged(mob, dmg, meta) {
            if (!active || !isEndlessMode() || !mob || !mob.isSiegeEnemy || !(dmg > 0)) return;
            // 遠程攻城手遭直接攻擊時，蓄力受壓制倒退或打斷，迫使攻城手無法安穩遠距轟塔
            if (mob.siegeRole === 'artillery' && mob.artilleryCast) {
                var isHeavy = !!(meta && (meta.crit || meta.skillId || meta.heavy));
                if (isHeavy) {
                    mob.artilleryCast = null;
                    mob.artilleryCd = Math.max(mob.artilleryCd || 0, 1.35);
                } else {
                    mob.artilleryCast.elapsed = Math.max(0, mob.artilleryCast.elapsed - 0.75);
                }
            }
        }

        function onBossZoneCast(hitZoneFor, baseCastRoll, mob) {
            if (!active || !obj || !obj.tower || obj.tower.destroyed) return 0;
            if (typeof hitZoneFor !== 'function') return 0;
            var hitZ = hitZoneFor(obj.tower.u, obj.tower.v);
            if (!hitZ) return 0;
            return damageTower(Math.max(45, Math.round(baseCastRoll * 0.75)), mob, 'boss_cast');
        }

        function onMobKilled(mob) {
            if (!active || !obj || !mob || !mob.isSiegeEnemy || (state.bossHall && state.bossHall.settled)) return false;
            // P2-3：爆破兵自爆不計入我方擊殺數，僅正常擊殺累加 kills 與防線擊殺統計
            if (!mob._sapperExploded) {
                obj.kills += 1;
                if (isEndlessMode()) {
                    var tw = obj.tower;
                    var dTwK = tw ? c.dist2D(mob.u, mob.v, tw.u, tw.v) : 99;
                    if (mob.siegeRole === 'sapper') {
                        obj.laneStats.tower.kills += 1;
                        obj.laneStats.tower.sappersDefused += 1;
                        c.emit({ type: 'siege_sapper_defused', mobUid: mob.uid, mobName: mob.name, u: mob.u, v: mob.v });
                    } else if (dTwK <= 6.2) {
                        obj.laneStats.tower.kills += 1;
                    } else {
                        var laneK = mob.siegeGate === 'ne' ? 'ne' : 'nw';
                        obj.laneStats[laneK].kills += 1;
                        if (mob.siegeRole === 'artillery') obj.laneStats[laneK].artilleryKills += 1;
                    }
                }
            }
            var aliveLeft = 0;
            for (var i = 0; i < state.mobs.length; i++) {
                var sm = state.mobs[i];
                if (sm && sm.isSiegeEnemy && sm.state !== MOB_STATES.DEAD) aliveLeft++;
            }
            if (aliveLeft > 0) return true;

            if (isEndlessMode()) {
                var clearedW = obj.waveIndex + 1;
                obj.wavesCleared = clearedW;
                obj.waveIndex = clearedW;
                if (clearedW % ENDLESS_CONFIG.cycleLength === 0) {
                    // P1-B：實際通關本輪狂潮風險波次後，才將本輪 +25% 獎勵倍率正式鎖入 escalateRewardMult
                    if (obj.pendingEscalateStack) {
                        obj.pendingEscalateStack = false;
                        obj.completedEscalateStacks += 1;
                        obj.escalateRewardMult = Math.min(
                            ENDLESS_CONFIG.maxEscalateRewardMult,
                            +(1 + obj.completedEscalateStacks * ENDLESS_CONFIG.escalateRewardMultStep).toFixed(2)
                        );
                    }
                    var cycDone = Math.floor(clearedW / ENDLESS_CONFIG.cycleLength);
                    obj.intermission = {
                        active: true,
                        cycleCompleted: cycDone,
                        wavesCleared: clearedW,
                        nextWave: clearedW + 1,
                        repairPct: Math.round(ENDLESS_CONFIG.repairTowerPct * 100),
                        escalateEnemyPct: Math.round(ENDLESS_CONFIG.escalateEnemyMultStep * 100),
                        escalateRewardPct: Math.round(ENDLESS_CONFIG.escalateRewardMultStep * 100)
                    };
                    c.emit({
                        type: 'siege_wave_cleared',
                        isEndless: true,
                        clearedWave: clearedW,
                        nextWave: clearedW + 1,
                        totalWaves: 0,
                        intermission: true,
                        u: obj.tower.u,
                        v: obj.tower.v
                    });
                    c.emit({
                        type: 'siege_intermission_open',
                        cycleCompleted: cycDone,
                        wavesCleared: clearedW,
                        nextWave: clearedW + 1,
                        towerHp: Math.floor(obj.tower.hp),
                        towerMaxHp: Math.floor(obj.tower.maxHp),
                        towerHpPct: Math.max(0, Math.min(100, Math.round((obj.tower.hp / Math.max(1, obj.tower.maxHp)) * 100))),
                        escalateStacks: obj.escalateStacks,
                        escalateRewardMult: obj.escalateRewardMult
                    });
                } else {
                    obj.waveCooldown = ENDLESS_CONFIG.waveDelaySec;
                    c.emit({
                        type: 'siege_wave_cleared',
                        isEndless: true,
                        clearedWave: clearedW,
                        nextWave: clearedW + 1,
                        totalWaves: 0,
                        cooldownSec: obj.waveCooldown,
                        u: obj.tower.u,
                        v: obj.tower.v
                    });
                }
                return true;
            }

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
            if (isEndlessMode()) {
                var endRep = finalizeEndlessReport('player_dead');
                Object.assign(failReport, endRep);
                return (obj.wavesCleared || 0) >= 5 ? 'cleared' : 'failed';
            }
            failReport.bossId = obj.bossId;
            failReport.bossName = obj.bossName;
            failReport.difficulty = obj.difficulty;
            failReport.difficultyLabel = obj.difficulty === 'authentic' ? '正式守城' : '守城演練';
            failReport.formalMode = obj.formalMode;
            failReport.isSiegeDefense = true;
            failReport.siegeSummary = buildSummary(false, 'player_dead', null);
            return 'failed';
        }

        function pickEnemyTarget(mob) {
            if (!active || !obj || !mob || !mob.isSiegeEnemy) return null;
            var tw = obj.tower;
            var isArt = isEndlessMode() && mob.siegeRole === 'artillery';
            var isSap = isEndlessMode() && mob.siegeRole === 'sapper';
            // 爆破兵一旦進入引信距離，全力衝向守護塔完成爆破
            if (isSap && tw && !tw.destroyed && (mob.sapperFuse || c.dist2D(mob.u, mob.v, tw.u, tw.v) <= 3.25)) {
                return { isPlayer: false, isCompanion: false, isTower: true, ent: tw, dist: c.dist2D(mob.u, mob.v, tw.u, tw.v) };
            }
            var nearRange = isSap ? 1.7 : (isArt ? 3.6 : 4.2);
            var tauntRange = isSap ? 5.5 : 8.0;

            var bestTaunt = null;
            var bestTauntDist = Infinity;
            var bestNear = null;
            var bestNearScore = -1;
            if (!player.dead && !c.isInSafeZone(player.u, player.v)) {
                var dpS = c.dist2D(mob.u, mob.v, player.u, player.v);
                if (dpS <= nearRange) {
                    // P1-4：無盡守城時前排傭兵自然承擔較高接敵仇恨，避免脆皮主角被整排敵軍穿過坦克集火秒殺（分兵與集中一視同仁）
                    var playerAggroW = isEndlessMode() ? 2.1 : 3.2;
                    bestNearScore = playerAggroW / (dpS + 1.0);
                    bestNear = { isPlayer: true, isCompanion: false, isTower: false, ent: player, dist: dpS };
                }
            }
            for (var si = 0; si < state.companions.length; si++) {
                var sc = state.companions[si];
                if (sc.state === COMPANION_STATES.DOWNED || c.isInSafeZone(sc.u, sc.v)) continue;
                var dcS = c.dist2D(mob.u, mob.v, sc.u, sc.v);
                if (sc.tauntUntil > state.simTimeSec && dcS <= tauntRange && dcS < bestTauntDist) {
                    bestTauntDist = dcS;
                    bestTaunt = { isPlayer: false, isCompanion: true, isTower: false, ent: sc, dist: dcS };
                }
                if (dcS <= nearRange) {
                    var baseW = sc.aggroWeight || 4;
                    var scCls = String(sc.cls || '').toLowerCase();
                    if (isEndlessMode() && (scCls === 'knight' || scCls === '騎士' || scCls === 'warrior' || scCls === '戰士' || scCls === 'dragonknight' || scCls === 'dragon' || scCls === '龍騎士')) {
                        baseW = Math.max(baseW, 7.5);
                    }
                    var scScore = baseW / (dcS + 1.0);
                    if (scScore > bestNearScore) {
                        bestNearScore = scScore;
                        bestNear = { isPlayer: false, isCompanion: true, isTower: false, ent: sc, dist: dcS };
                    }
                }
            }
            if (bestTaunt) return bestTaunt;
            if (bestNear) return bestNear;
            // 遠程攻城手無人近身壓制時，固定停在城門射擊陣位架砲轟塔，絕不往前送頭
            if (isArt && tw && !tw.destroyed) {
                var dHold = c.dist2D(mob.u, mob.v, mob.siegeHoldU, mob.siegeHoldV);
                return {
                    isPlayer: false,
                    isCompanion: false,
                    isTower: false,
                    isHoldPosition: true,
                    ent: { u: mob.siegeHoldU, v: mob.siegeHoldV },
                    dist: dHold
                };
            }
            if (tw && !tw.destroyed) {
                var dTw = c.dist2D(mob.u, mob.v, tw.u, tw.v);
                return { isPlayer: false, isCompanion: false, isTower: true, ent: tw, dist: dTw };
            }
            return null;
        }

        // v5.9.3 + v6.0.0：守城傭兵自主防衛索敵（無盡模式下嚴格依三守點轄區優先攔截，清完本防區自動跨線支援）
        function pickDefenseTarget(comp) {
            if (!active || !obj || (state.bossHall && state.bossHall.settled)) return null;
            var tw = obj.tower;
            if (!tw || !Array.isArray(state.mobs) || state.mobs.length === 0) return null;

            // 無盡模式三守點索敵（僅套用於實際出戰傭兵；集中組與分兵組走同一套公平 AI 邏輯）
            if (isEndlessMode() && isMercCompanion(comp)) {
                // 玩家主動按 [Z] 集火強攻且有選敵時，暫時支援隊長目標，集火結束自動回原守點
                if (state.squadOrder && state.squadOrder.activeId === 'focus_burst' && state.squadOrder.until > state.simTimeSec && state.targetMobUid) {
                    for (var fi = 0; fi < state.mobs.length; fi++) {
                        var fm = state.mobs[fi];
                        if (fm && fm.uid === state.targetMobUid && fm.state !== MOB_STATES.DEAD && fm.state !== MOB_STATES.LEASH) {
                            return fm;
                        }
                    }
                }
                var postId = (obj.deployment && obj.deployment[comp.uid]) || comp.siegePost || 'tower';
                var post = DEFENSE_POSTS[postId] || DEFENSE_POSTS.tower;
                var bestMobE = null;
                var bestScoreE = Infinity;
                for (var ei = 0; ei < state.mobs.length; ei++) {
                    var em = state.mobs[ei];
                    if (!em || em.state === MOB_STATES.DEAD || em.state === MOB_STATES.LEASH) continue;
                    var dTowerE = c.dist2D(tw.u, tw.v, em.u, em.v);
                    var dPostE = c.dist2D(post.u, post.v, em.u, em.v);
                    var dCompE = c.dist2D(comp.u, comp.v, em.u, em.v);
                    var inMySector = false;
                    if (postId === 'tower') {
                        inMySector = (dTowerE <= 7.5 || em.siegeRole === 'sapper' && dTowerE <= 9.0 || em.lastTargetType === 'tower');
                    } else {
                        inMySector = (em.siegeGate === postId && dPostE <= 9.2);
                    }
                    var sc = 0;
                    if (inMySector) {
                        sc = -200 + dCompE * 0.7 + dPostE * 0.4;
                        if (em.siegeRole === 'artillery') sc -= (em.artilleryCast ? 55 : 38);
                        if (em.siegeRole === 'sapper') sc -= (em.sapperFuse ? 70 : (postId === 'tower' ? 45 : 22));
                        if (em.isSiegeBoss && em.castState) sc -= 32;
                    } else {
                        // 本守點已清光：跨線支援場上剩餘敵軍（絕不發呆）
                        sc = dCompE * 0.9 + dTowerE * 0.75;
                        if (em.sapperFuse) sc -= 45;
                        else if (em.siegeRole === 'artillery' && em.artilleryCast) sc -= 26;
                        else if (em.lastTargetType === 'tower' && dTowerE <= 4.5) sc -= 24;
                    }
                    if (comp.targetMobUid && comp.targetMobUid === em.uid) sc -= 2.2;
                    if (sc < bestScoreE) {
                        bestScoreE = sc;
                        bestMobE = em;
                    }
                }
                return bestMobE;
            }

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

        function getDefenseAnchor(comp) {
            if (!active || !isEndlessMode() || !isMercCompanion(comp)) return null;
            return computePostAnchorSpot(comp);
        }

        function hasSectorAssignment(comp) {
            return !!(active && isEndlessMode() && isMercCompanion(comp) && !(state.bossHall && state.bossHall.settled));
        }

        function isAutonomousDefenseActive() {
            return !!(active && obj && !(state.bossHall && state.bossHall.settled));
        }

        function computeLaneThreats() {
            var th = {
                nw: { enemies: 0, artilleryCharging: 0, sappers: 0, boss: false, defenders: 0 },
                ne: { enemies: 0, artilleryCharging: 0, sappers: 0, boss: false, defenders: 0 },
                tower: { enemies: 0, artilleryCharging: 0, sappers: 0, boss: false, defenders: 0 }
            };
            if (!obj || !state) return th;
            var tw = obj.tower;
            for (var ci = 0; ci < state.companions.length; ci++) {
                var sc = state.companions[ci];
                if (!isMercCompanion(sc) || sc.state === COMPANION_STATES.DOWNED) continue;
                var pid = (obj.deployment && obj.deployment[sc.uid]) || sc.siegePost || 'tower';
                if (th[pid]) th[pid].defenders++;
            }
            for (var mi = 0; mi < state.mobs.length; mi++) {
                var m = state.mobs[mi];
                if (!m || !m.isSiegeEnemy || m.state === MOB_STATES.DEAD) continue;
                var dTw = tw ? c.dist2D(m.u, m.v, tw.u, tw.v) : 99;
                var key = (dTw <= 6.2 || m.sapperFuse) ? 'tower' : (m.siegeGate === 'ne' ? 'ne' : 'nw');
                th[key].enemies++;
                if (m.siegeRole === 'artillery' && m.artilleryCast) th[key].artilleryCharging++;
                if (m.siegeRole === 'sapper') th[key].sappers++;
                if (m.isSiegeBoss) th[key].boss = true;
            }
            return th;
        }

        function getState() {
            if (!active || !obj || !obj.tower) return null;
            var tw = obj.tower;
            var endless = isEndlessMode();
            var stOut = {
                mode: 'siege_defense',
                variant: obj.variant,
                isEndless: endless,
                runId: obj.runId,
                castleId: obj.castleId,
                castleName: obj.castleName,
                difficulty: obj.difficulty,
                formalMode: obj.formalMode,
                waveIndex: obj.waveIndex,
                waveNumber: endless ? (obj.waveIndex + 1) : Math.min(obj.totalWaves, obj.waveIndex + 1),
                wavesCleared: obj.wavesCleared || 0,
                cycleNumber: endless ? (Math.floor(obj.waveIndex / ENDLESS_CONFIG.cycleLength) + 1) : 1,
                totalWaves: obj.totalWaves,
                waveName: obj.waveName,
                waveTag: obj.waveTag || '',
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
            if (endless) {
                stOut.escalateStacks = obj.escalateStacks || 0;
                stOut.completedEscalateStacks = obj.completedEscalateStacks || 0;
                stOut.pendingEscalateStack = !!obj.pendingEscalateStack;
                stOut.escalateRewardMult = obj.escalateRewardMult || 1;
                stOut.intermission = obj.intermission ? Object.assign({}, obj.intermission) : null;
                stOut.deployment = Object.assign({}, obj.deployment);
                stOut.deploymentPreset = obj.deploymentPreset || 'balanced';
                stOut.deploymentSummary = formatDeploymentSummary();
                stOut.laneThreats = computeLaneThreats();
                stOut.laneStats = {
                    nw: Object.assign({}, obj.laneStats.nw),
                    ne: Object.assign({}, obj.laneStats.ne),
                    tower: Object.assign({}, obj.laneStats.tower)
                };
                stOut.artilleryTowerDmg = obj.artilleryTowerDmg || 0;
                stOut.first5ArtilleryTowerDmg = obj.first5ArtilleryTowerDmg || 0;
                stOut.sapperTowerDmg = obj.sapperTowerDmg || 0;
            }
            return stOut;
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
            onMobDamaged: onMobDamaged,
            onBossZoneCast: onBossZoneCast,
            onMobKilled: onMobKilled,
            onPlayerDeath: onPlayerDeath,
            pickEnemyTarget: pickEnemyTarget,
            pickDefenseTarget: pickDefenseTarget,
            hasSectorAssignment: hasSectorAssignment,
            getDefenseAnchor: getDefenseAnchor,
            placeInitialDefenders: placeInitialDefenders,
            setDeployment: setDeployment,
            setMemberPost: setMemberPost,
            applyDeploymentPreset: applyDeploymentPreset,
            chooseIntermission: chooseIntermission,
            extractEndless: extractEndless,
            isAutonomousDefenseActive: isAutonomousDefenseActive,
            getState: getState,
            cleanup: cleanup
        };
    }

    return {
        SIEGE_CONFIG: SIEGE_CONFIG,
        TOWER_SPEC: TOWER_SPEC,
        GATE_SPAWNS: GATE_SPAWNS,
        DEFENSE_POSTS: DEFENSE_POSTS,
        DEFENSE_POST_ORDER: DEFENSE_POST_ORDER,
        ENDLESS_CONFIG: ENDLESS_CONFIG,
        ENDLESS_PHASE_META: ENDLESS_PHASE_META,
        RALLY_POINT: RALLY_POINT,
        PRELOAD_MOBS: PRELOAD_MOBS,
        WAVES: WAVES,
        SIEGE_REWARD_POOL: SIEGE_REWARD_POOL,
        FOCUS_DROP_IDS: FOCUS_DROP_IDS,
        getTotalEnemyCount: getTotalEnemyCount,
        getWaveSpec: getWaveSpec,
        buildWaveSpawnList: buildWaveSpawnList,
        isMercCompanion: isMercCompanion,
        getBalancedSplitQuota: getBalancedSplitQuota,
        buildDefaultAssignments: buildDefaultAssignments,
        buildEndlessWaveSpec: buildEndlessWaveSpec,
        computeDefenseGrade: computeDefenseGrade,
        computeSiegeReward: computeSiegeReward,
        computeEndlessMilestoneReward: computeEndlessMilestoneReward,
        createSiegeLedger: createSiegeLedger,
        createSiegeObjectiveController: createSiegeObjectiveController
    };
});
