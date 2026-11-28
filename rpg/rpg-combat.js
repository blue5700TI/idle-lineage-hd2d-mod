/**
 * rpg/rpg-combat.js — v0.3 RPG-02 確定性即時戰鬥、怪物狀態機、技能與唯一結算引擎
 *
 * 對應規格：MOD_PLAN.md §2.4, §5 (RPG-02), §7.3 & RULE_PARITY.md
 * - 零 DOM 依賴，支援 Node.js 單元測試與瀏覽器 Phaser 場景共用
 * - 固定時間步長（FIXED_DT_MS = 50ms / 20Hz）：30/60/120 FPS 相同輸入與種子下，傷害、擊殺、經驗、金幣與掉落完全一致
 * - 怪物狀態機：IDLE -> PATROL -> CHASE -> ATTACK -> LEASH / DEAD -> RESPAWN
 * - 每次擊殺產生唯一 killEventId，經由 MOD_RUNTIME.claimEventOnce() 去重，絕不重複發放收益
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(root);
    } else {
        root.MOD_COMBAT = factory(root);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var FIXED_DT_MS = 50; // 20Hz 邏輯模擬步長（0.05s）
    var MAX_ACCUM_MS = 250; // 背景分頁最大單幀累積上限，防止無上限補幀

    var MOB_STATES = Object.freeze({
        IDLE: 'IDLE',
        PATROL: 'PATROL',
        CHASE: 'CHASE',
        ATTACK: 'ATTACK',
        LEASH: 'LEASH',
        DEAD: 'DEAD'
    });

    // 內建 1-8 快捷技能與藥水契約（對齊天堂王族＋基礎魔法）
    var HOTBAR_SKILLS = Object.freeze([
        { slot: 1, id: 'act_attack', name: '普攻鎖定', type: 'toggle_attack', mp: 0, cdSec: 0, range: 1.65, icon: '⚔️' },
        { slot: 2, id: 'sk_lightarrow', name: '光箭', type: 'magic_single', mp: 5, cdSec: 1.2, range: 6.0, ele: 'none', baseDice: [2, 8], tier: 1, icon: '✨' },
        { slot: 3, id: 'sk_fireball', name: '火球術', type: 'magic_aoe', mp: 15, cdSec: 3.5, range: 5.5, radius: 2.6, ele: 'fire', baseDice: [4, 10], tier: 3, icon: '🔥' },
        { slot: 4, id: 'sk_heal1', name: '初級治癒術', type: 'heal', mp: 8, cdSec: 1.5, range: 0, baseDice: 2, sides: 6, mult: 1, icon: '💚' },
        { slot: 5, id: 'sk_royal_precise', name: '精準目標', type: 'debuff', mp: 12, cdSec: 8.0, range: 6.0, durSec: 12.0, dmgAmp: 0.25, icon: '🎯' },
        { slot: 6, id: 'item_red_pot', name: '紅色藥水', type: 'potion', mp: 0, cdSec: 0.5, healAmount: 35, icon: '🧪' },
        { slot: 7, id: 'item_home_scroll', name: '回城卷軸', type: 'recall', mp: 0, cdSec: 2.0, icon: '🌀' },
        { slot: 8, id: 'act_auto', name: '自動戰鬥', type: 'toggle_auto', mp: 0, cdSec: 0, icon: '🤖' }
    ]);

    // 預設原型掉落表（當無上游 DB/MOB_DROPS 時於 Node 單元測試使用；瀏覽器優先讀取原版 MOB_DROPS）
    var FALLBACK_DROPS = {
        '妖魔': [
            { id: 'pot_red', name: '紅色藥水', rate: 0.35, rarity: 'common' },
            { id: 'scroll_wpn', name: '對武器施法的卷軸', rate: 0.04, rarity: 'rare' }
        ],
        '妖魔弓箭手': [
            { id: 'pot_red', name: '紅色藥水', rate: 0.30, rarity: 'common' },
            { id: 'arrow_silver', name: '銀箭', rate: 0.40, rarity: 'uncommon' },
            { id: 'scroll_arm', name: '對盔甲施法的卷軸', rate: 0.05, rarity: 'rare' }
        ],
        '石頭高崙': [
            { id: 'mat_silverore', name: '銀礦石', rate: 0.80, rarity: 'uncommon' },
            { id: 'scroll_wpn', name: '對武器施法的卷軸', rate: 0.15, rarity: 'rare' },
            { id: 'relic_golem_fist', name: '石頭高崙的重拳', rate: 0.02, rarity: 'epic' }
        ],
        '骷髏': [
            { id: 'shd_bone', name: '骷髏盾牌', rate: 0.18, rarity: 'uncommon' },
            { id: 'pot_red', name: '紅色藥水', rate: 0.35, rarity: 'common' },
            { id: 'scroll_arm', name: '對盔甲施法的卷軸', rate: 0.06, rarity: 'rare' }
        ],
        '骷髏弓箭手': [
            { id: 'arrow_silver', name: '銀箭', rate: 0.45, rarity: 'uncommon' },
            { id: 'scroll_wpn', name: '對武器施法的卷軸', rate: 0.07, rarity: 'rare' }
        ],
        '夏洛伯': [
            { id: 'new_item_144', name: '夏洛伯之爪', rate: 0.55, rarity: 'uncommon' },
            { id: 'scroll_wpn', name: '對武器施法的卷軸', rate: 0.16, rarity: 'rare' },
            { id: 'scroll_arm', name: '對盔甲施法的卷軸', rate: 0.14, rarity: 'rare' }
        ]
    };

    function createRng(seed) {
        var a = (seed >>> 0) || 1;
        return function nextFloat() {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function rollRange(rng, min, max) {
        if (max <= min) return min;
        return min + Math.floor(rng() * (max - min + 1));
    }

    function rollDice(rng, count, sides) {
        var sum = 0;
        for (var i = 0; i < count; i++) sum += 1 + Math.floor(rng() * sides);
        return sum;
    }

    // 對齊 js/03-combat-core.js:2254 stretchedHitExpectedValue
    function stretchedHitExpectedValue(raw) {
        if (raw >= 8) return Math.min(20, raw);
        var e = Math.min(30, 8 - raw);
        var frac = e / 30;
        var h = 2 * frac - frac * frac;
        return 8 - 7 * h;
    }

    // 對齊 js/03-combat-core.js:47 classicHealMagicBonus
    function classicHealMagicBonus(intVal) {
        var iv = Math.max(0, Math.floor(Number(intVal) || 0));
        if (iv <= 9) return -1;
        if (iv <= 11) return 0;
        if (iv <= 14) return 1;
        if (iv <= 17) return 2;
        if (iv === 18) return 3;
        if (iv <= 25) return iv - 15;
        return Math.min(21, 10 + Math.floor((iv - 25) / 5));
    }

    // 對齊 js/03-combat-core.js:33 magicDamageCoef
    function magicDamageCoef(intVal, itemSp, attrDef, spellTier) {
        var intSp = Math.max(0, Math.min(33, Math.max(0, Math.floor(intVal - 12))));
        var sp = Math.max(1, intSp + (itemSp || 0));
        var attr = Math.max(0, Math.min(1, attrDef || 0));
        var base = Math.max(0, 1 - attr + (3 * sp) / 32);
        var tierMult = 1 + Math.max(0, Number(spellTier) || 0) / 10;
        return base * tierMult;
    }

    // 簡易經驗表（供測試副本升級回饋；若原版 expNeed 存在則優先讀取）
    function nextLevelExp(lv) {
        if (typeof root.expNeed === 'function') {
            try {
                var n = root.expNeed(lv);
                if (Number.isFinite(n) && n > 0) return n;
            } catch (e) {}
        }
        return Math.floor(50 * Math.pow(Math.max(1, lv), 1.8));
    }

    /**
     * 物理攻擊公式（對齊 js/03-combat-core.js:2285 getPhysicalDmg）
     */
    function computePhysicalHit(rng, attacker, mob) {
        var rawHit = (attacker.lv || 1) + (attacker.meleeHit || 0) - (mob.lv || 1) + (mob.ac || 10);
        var hv = stretchedHitExpectedValue(rawHit);
        var lo = Math.floor(hv);
        var hitValue = Math.max(1, Math.min(20, lo + (rng() < (hv - lo) ? 1 : 0)));
        if (mob.hard) {
            hitValue = Math.max(hitValue, Math.min(5, 1 + Math.floor(Math.max(0, attacker.meleeHit || 0) / 20)));
        }

        var d20 = rollRange(rng, 1, 20);
        var hit = false;
        var heavy = false;
        var graze = false;
        if (d20 === 20) { hit = true; heavy = true; }
        else if (d20 !== 1 && hitValue >= d20) { hit = true; }
        else if (d20 === 19) { hit = true; graze = true; }

        if (!hit) return { hit: false, dmg: 0, heavy: false, crit: false, graze: false };

        var crit = !graze && (rng() * 100 < (attacker.meleeCrit || 5));
        var critMult = crit ? (1 + (attacker.meleeCritDmg || 50) / 100) : 1;
        var maxDie = mob.size === 'L' ? (attacker.wpnDmgL || 10) : (attacker.wpnDmgS || 10);
        var wpnRoll = heavy ? maxDie : rollRange(rng, 1, maxDie);
        var hardSkin = mob.hard ? 4 : 0;
        var inner = Math.floor((wpnRoll + (attacker.meleeDmg || 0)) * critMult) + (attacker.extraDmg || 0) - ((mob.dr || 0) + hardSkin);
        var dmg = Math.max(1, inner);
        if (graze) dmg = Math.max(1, Math.floor(dmg * 0.5));
        if (mob.preciseUntil > 0) {
            dmg = Math.max(1, Math.floor(dmg * (1 + (mob.preciseAmp || 0.25))));
        }
        return { hit: true, dmg: dmg, heavy: heavy, crit: crit, graze: graze };
    }

    /**
     * 怪物攻擊玩家公式
     */
    function computeMobHit(rng, mob, defender) {
        var rawHit = (mob.lv || 1) + (mob.hit || 0) - (defender.lv || 1) + (defender.ac || 10);
        var hv = stretchedHitExpectedValue(rawHit);
        var hitValue = Math.max(1, Math.min(20, Math.round(hv)));
        var d20 = rollRange(rng, 1, 20);
        if (d20 === 1 || (d20 !== 20 && d20 > hitValue)) {
            return { hit: false, dmg: 0 };
        }
        var dice = Array.isArray(mob.dmg) ? mob.dmg : [1, 4];
        var rolled = rollDice(rng, dice[0], dice[1]) + (mob.db || 0);
        var dmg = Math.max(1, rolled - (defender.dr || 0));
        return { hit: true, dmg: dmg };
    }

    function createCombatEngine(config) {
        config = config || {};
        var map = config.map;
        var iso = config.iso || root.MOD_ISO;
        var runtime = config.runtime !== undefined ? config.runtime : root.MOD_RUNTIME;
        var seed = config.seed || 20261128;
        var rng = createRng(seed);
        var saveId = config.saveId || 'rpg_sandbox_v03';
        var encounterId = config.encounterId || (map ? map.sceneId : 'proto');

        // 隔離測試副本角色（v0.3 預設不直接寫入正式存檔，可從現有角色唯讀快照初始化數值）
        var baseP = config.playerStats || {};
        var player = {
            name: baseP.name || '王族（測試副本）',
            avatar: baseP.avatar || '王子',
            lv: baseP.lv || 10,
            exp: baseP.exp || 0,
            nextExp: nextLevelExp(baseP.lv || 10),
            gold: baseP.gold != null ? baseP.gold : 1000,
            hp: baseP.mhp || 260,
            mhp: baseP.mhp || 260,
            mp: baseP.mmp || 95,
            mmp: baseP.mmp || 95,
            ac: baseP.ac != null ? baseP.ac : 4,
            dr: baseP.dr || 2,
            mr: baseP.mr || 10,
            meleeDmg: baseP.meleeDmg != null ? baseP.meleeDmg : 8,
            meleeHit: baseP.meleeHit != null ? baseP.meleeHit : 10,
            meleeCrit: baseP.meleeCrit != null ? baseP.meleeCrit : 8,
            meleeCritDmg: baseP.meleeCritDmg || 50,
            extraDmg: baseP.extraDmg || 2,
            int: baseP.int || 14,
            itemSp: baseP.itemSp || 2,
            wpnDmgS: baseP.wpnDmgS || 10,
            wpnDmgL: baseP.wpnDmgL || 9,
            attackIntervalSec: baseP.attackIntervalSec || 0.72,
            attackRange: baseP.attackRange || 1.65,
            speedTilesPerSec: baseP.speedTilesPerSec || 4.4,
            u: map ? map.spawnPoint.u : 5.5,
            v: map ? map.spawnPoint.v : 5.5,
            prevU: map ? map.spawnPoint.u : 5.5,
            prevV: map ? map.spawnPoint.v : 5.5,
            walkDistAccum: 0,
            dir8: 5,
            moving: false,
            dead: false,
            potions: baseP.potions != null ? baseP.potions : 25,
            kills: 0,
            lootBag: {}, // itemName -> count（測試副本收穫統計）
            totalLootCount: 0,
            attackCd: 0,
            regenAccum: 0,
            skillCds: {}
        };

        var state = {
            simTimeSec: 0,
            accumMs: 0,
            stepCount: 0,
            eventSeq: 0,
            settledKills: new Set(),
            targetMobUid: null,
            autoAttack: true,
            autoCombat: false,
            manualMoveVec: null,
            pendingSkillSlot: null,
            repathCooldown: 0,
            path: [],
            mobs: [],
            events: [] // 供渲染層每幀消費的純視覺事件佇列
        };

        function emit(ev) {
            ev.simTimeSec = +state.simTimeSec.toFixed(3);
            state.events.push(ev);
        }

        function createMobInstance(sp, idx) {
            var dbMob = config.mobDb ? config.mobDb[sp.mobId] : ((typeof DB !== 'undefined' && DB.mobs) ? DB.mobs[sp.mobId] : null);
            var role = sp.role || 'melee';
            var maxHp = dbMob ? dbMob.hp : (role === 'elite' ? 150 : (role === 'ranged' ? 12 : 6));
            var aggroRange = (dbMob && dbMob.beh === '主動') ? 5.5 : (role === 'elite' ? 4.5 : 3.8);
            return {
                uid: 'mob_' + (idx + 1),
                mobId: sp.mobId,
                name: dbMob ? dbMob.n : sp.name,
                lv: dbMob ? dbMob.lv : (role === 'elite' ? 13 : 3),
                size: dbMob ? (dbMob.s || 'S') : (role === 'elite' ? 'L' : 'S'),
                hard: !!(dbMob && dbMob.hard) || role === 'elite',
                ac: dbMob && dbMob.ac != null ? dbMob.ac : (role === 'elite' ? -1 : 10),
                mr: dbMob ? (dbMob.mr || 0) : 0,
                dr: role === 'elite' ? 2 : 0,
                exp: dbMob ? (dbMob.exp || 10) : (role === 'elite' ? 170 : 10),
                goldMin: dbMob ? (dbMob.goldMin || 10) : 10,
                goldMax: dbMob ? (dbMob.goldMax || 30) : 30,
                atkSpd: dbMob ? (dbMob.atkSpd || 2) : 2,
                dmg: dbMob && Array.isArray(dbMob.dmg) ? dbMob.dmg : (role === 'elite' ? [2, 14] : [2, 3]),
                db: dbMob ? (dbMob.db || 2) : 2,
                hit: dbMob ? (dbMob.hit || 0) : 0,
                role: role,
                hp: maxHp,
                maxHp: maxHp,
                spawnU: sp.u + 0.5,
                spawnV: sp.v + 0.5,
                u: sp.u + 0.5,
                v: sp.v + 0.5,
                prevU: sp.u + 0.5,
                prevV: sp.v + 0.5,
                dir8: 5,
                state: MOB_STATES.IDLE,
                aggroRange: aggroRange,
                attackRange: role === 'ranged' ? 4.8 : (role === 'elite' ? 1.85 : 1.55),
                leashRange: 9.5,
                moveSpeed: role === 'elite' ? 1.55 : 2.15,
                attackCd: 0,
                stateTimer: 1.0 + rng() * 2.5,
                patrolTarget: null,
                respawnTimer: 0,
                respawnSec: role === 'elite' ? 12.0 : 6.0,
                preciseUntil: 0,
                preciseAmp: 0,
                hurtFlash: 0,
                phase: rng() * Math.PI * 2
            };
        }

        function spawnMobs(countOverride) {
            state.mobs = [];
            if (!map) return;
            var base = map.monsterSpawns || [];
            var total = countOverride || base.length;
            for (var i = 0; i < total; i++) {
                var sp = base[i % base.length];
                var spawnSpec = { mobId: sp.mobId, name: sp.name, role: sp.role, u: sp.u, v: sp.v };
                if (i >= base.length) {
                    for (var tries = 0; tries < 40; tries++) {
                        var ru = 10 + Math.floor(rng() * (map.width - 12));
                        var rv = 6 + Math.floor(rng() * (map.height - 8));
                        if (map.isWalkable(ru, rv)) {
                            spawnSpec.u = ru;
                            spawnSpec.v = rv;
                            break;
                        }
                    }
                }
                state.mobs.push(createMobInstance(spawnSpec, i));
            }
            state.targetMobUid = null;
        }

        function findMob(uid) {
            if (!uid) return null;
            for (var i = 0; i < state.mobs.length; i++) {
                if (state.mobs[i].uid === uid) return state.mobs[i];
            }
            return null;
        }

        function isInSafeZone(u, v) {
            if (!map) return false;
            return map.getGround(Math.floor(u), Math.floor(v)) === 2; // GROUND.SAFE = 2
        }

        function dist2D(u1, v1, u2, v2) {
            return Math.hypot(u1 - u2, v1 - v2);
        }

        function moveEntityToward(ent, tu, tv, speed, dtSec) {
            var du = tu - ent.u;
            var dv = tv - ent.v;
            var d = Math.hypot(du, dv);
            if (d < 0.05) return true;
            var prevU = ent.u;
            var prevV = ent.v;
            var step = Math.min(d, speed * dtSec);
            var nu = ent.u + (du / d) * step;
            var nv = ent.v + (dv / d) * step;
            var moved = false;
            if (!map || map.isWalkable(Math.floor(nu), Math.floor(ent.v))) { ent.u = nu; moved = true; }
            if (!map || map.isWalkable(Math.floor(ent.u), Math.floor(nv))) { ent.v = nv; moved = true; }
            if (iso && iso.gridVecToDir8) {
                if (moved) {
                    var mu = ent.u - prevU;
                    var mv = ent.v - prevV;
                    if (Math.hypot(mu, mv) > 0.0001) {
                        ent.dir8 = iso.gridVecToDir8(mu, mv);
                    }
                } else {
                    ent.dir8 = iso.gridVecToDir8(du, dv);
                }
            }
            return !moved || step >= d;
        }

        function rollLootForMob(mob) {
            var drops = [];
            var table = null;
            if (typeof MOB_DROPS !== 'undefined' && MOB_DROPS[mob.name] && typeof DB !== 'undefined' && DB.items) {
                table = MOB_DROPS[mob.name].slice(0, 6).map(function (entry) {
                    var itemDef = DB.items[entry[0]];
                    return {
                        id: entry[0],
                        name: itemDef ? itemDef.n : entry[0],
                        rate: Math.min(1, (Number(entry[1]) || 0) / 100),
                        rarity: (itemDef && (itemDef.relic || itemDef.legend)) ? 'epic' : ((Number(entry[1]) || 100) <= 5 ? 'rare' : 'uncommon')
                    };
                });
            }
            if (!table || !table.length) {
                table = FALLBACK_DROPS[mob.name] || FALLBACK_DROPS['妖魔'];
            }
            for (var i = 0; i < table.length; i++) {
                var row = table[i];
                if (rng() < row.rate) {
                    drops.push({ id: row.id, name: row.name, count: 1, rarity: row.rarity || 'common' });
                }
            }
            return drops;
        }

        /**
         * 單一權威擊殺結算（含唯一 killEventId 去重）
         */
        function settleMobKill(mob, forcedEventId) {
            state.eventSeq += 1;
            var killEventId = forcedEventId || (saveId + ':' + encounterId + ':' + mob.uid + ':' + state.eventSeq);

            // 本機集合去重 + 全域 MOD_RUNTIME 去重雙重防線
            if (state.settledKills.has(killEventId)) {
                return { settled: false, reason: 'duplicate_local', killEventId: killEventId };
            }
            if (runtime && typeof runtime.claimEventOnce === 'function') {
                // 若 runtime 尚未鎖（例如單元測試注入 null），只有在 runtime.isEpochCurrent() 成立時核對
                if (runtime.getStatus && runtime.getStatus().isWriter) {
                    if (!runtime.claimEventOnce(killEventId)) {
                        return { settled: false, reason: 'duplicate_runtime', killEventId: killEventId };
                    }
                }
            }
            state.settledKills.add(killEventId);

            var goldGain = rollRange(rng, mob.goldMin, mob.goldMax);
            var expGain = mob.exp;
            var drops = rollLootForMob(mob);

            player.kills += 1;
            player.gold += goldGain;
            player.exp += expGain;

            var leveledUp = false;
            while (player.exp >= player.nextExp && player.lv < 100) {
                player.exp -= player.nextExp;
                player.lv += 1;
                player.mhp += 18;
                player.mmp += 6;
                player.hp = player.mhp;
                player.mp = player.mmp;
                player.nextExp = nextLevelExp(player.lv);
                leveledUp = true;
            }

            for (var i = 0; i < drops.length; i++) {
                var dr = drops[i];
                player.lootBag[dr.name] = (player.lootBag[dr.name] || 0) + dr.count;
                player.totalLootCount += dr.count;
            }

            mob.state = MOB_STATES.DEAD;
            mob.hp = 0;
            mob.respawnTimer = mob.respawnSec;
            mob.preciseUntil = 0;
            if (state.targetMobUid === mob.uid) state.targetMobUid = null;

            emit({
                type: 'mob_killed',
                killEventId: killEventId,
                mobUid: mob.uid,
                mobName: mob.name,
                u: mob.u,
                v: mob.v,
                exp: expGain,
                gold: goldGain,
                drops: drops
            });

            if (leveledUp) {
                emit({ type: 'level_up', lv: player.lv, u: player.u, v: player.v });
            }

            return { settled: true, killEventId: killEventId, exp: expGain, gold: goldGain, drops: drops };
        }

        function damageMob(mob, dmg, meta) {
            if (!mob || mob.state === MOB_STATES.DEAD) return false;
            mob.hp = Math.max(0, mob.hp - dmg);
            mob.hurtFlash = 0.18;

            // 被打即進入追擊
            if (mob.state === MOB_STATES.IDLE || mob.state === MOB_STATES.PATROL) {
                mob.state = MOB_STATES.CHASE;
            }

            emit({
                type: 'damage_number',
                target: 'mob',
                mobUid: mob.uid,
                u: mob.u,
                v: mob.v,
                dmg: dmg,
                hit: meta.hit !== false,
                heavy: !!meta.heavy,
                crit: !!meta.crit,
                graze: !!meta.graze,
                ele: meta.ele || 'normal'
            });

            if (mob.hp <= 0) {
                settleMobKill(mob);
                return true;
            }
            return false;
        }

        function recallToSafeZone(reason) {
            state.path = [];
            state.targetMobUid = null;
            state.pendingSkillSlot = null;
            state.manualMoveVec = null;
            player.u = map ? map.spawnPoint.u : 5.5;
            player.v = map ? map.spawnPoint.v : 5.5;
            player.prevU = player.u;
            player.prevV = player.v;
            player.moving = false;
            // 強制所有正在追擊的怪脫戰回位
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m.state === MOB_STATES.CHASE || m.state === MOB_STATES.ATTACK) {
                    m.state = MOB_STATES.LEASH;
                }
            }
            emit({ type: 'player_recall', reason: reason || 'scroll', u: player.u, v: player.v });
        }

        function revivePlayer() {
            player.dead = false;
            player.hp = player.mhp;
            player.mp = player.mmp;
            recallToSafeZone('revive');
            emit({ type: 'player_revive', u: player.u, v: player.v });
        }

        function damagePlayer(dmg, mob) {
            if (player.dead || isInSafeZone(player.u, player.v)) return;
            player.hp = Math.max(0, player.hp - dmg);
            emit({
                type: 'damage_number',
                target: 'player',
                u: player.u,
                v: player.v,
                dmg: dmg,
                hit: dmg > 0,
                ele: 'hurt',
                sourceName: mob ? mob.name : ''
            });
            if (player.hp <= 0) {
                player.dead = true;
                state.path = [];
                state.targetMobUid = null;
                state.autoCombat = false;
                emit({ type: 'player_death', u: player.u, v: player.v, killer: mob ? mob.name : '' });
            }
        }

        function executePlayerBasicAttack(mob) {
            if (!mob || mob.state === MOB_STATES.DEAD || player.dead) return false;
            if (player.attackCd > 0) return false;
            var d = dist2D(player.u, player.v, mob.u, mob.v);
            if (d > player.attackRange) return false;

            if (iso && iso.gridVecToDir8) {
                player.dir8 = iso.gridVecToDir8(mob.u - player.u, mob.v - player.v);
            }
            player.attackCd = player.attackIntervalSec;
            var res = computePhysicalHit(rng, player, mob);
            emit({
                type: 'player_attack',
                mobUid: mob.uid,
                u: player.u,
                v: player.v,
                tu: mob.u,
                tv: mob.v,
                dir8: player.dir8,
                hit: res.hit,
                heavy: res.heavy,
                crit: res.crit
            });
            if (res.hit) {
                damageMob(mob, res.dmg, res);
            } else {
                emit({ type: 'damage_number', target: 'mob', mobUid: mob.uid, u: mob.u, v: mob.v, dmg: 0, hit: false, ele: 'miss' });
            }
            return true;
        }

        /**
         * 統一指令入口（手動按鍵與自動戰鬥走完全相同管線）
         */
        function dispatchCommand(cmd) {
            if (!cmd || !cmd.type) return { ok: false, reason: 'invalid_command' };

            if (cmd.type === 'revive') {
                if (!player.dead) return { ok: false, reason: 'not_dead' };
                revivePlayer();
                return { ok: true };
            }
            if (player.dead) return { ok: false, reason: 'player_dead' };

            if (cmd.type === 'cancel') {
                state.path = [];
                state.targetMobUid = null;
                state.pendingSkillSlot = null;
                state.manualMoveVec = null;
                return { ok: true };
            }

            if (cmd.type === 'set_move_vec') {
                var mdx = Number(cmd.dx) || 0;
                var mdy = Number(cmd.dy) || 0;
                if (mdx === 0 && mdy === 0) {
                    state.manualMoveVec = null;
                    return { ok: true, moving: false };
                }
                state.manualMoveVec = { dx: mdx, dy: mdy };
                state.path = [];
                state.pendingSkillSlot = null;
                state.targetMobUid = null;
                var disabledAutoByVec = false;
                if (state.autoCombat) {
                    state.autoCombat = false;
                    disabledAutoByVec = true;
                }
                return { ok: true, moving: true, autoCombatDisabled: disabledAutoByVec };
            }

            if (cmd.type === 'move_tile') {
                if (!map || !iso) return { ok: false, reason: 'no_map' };
                var res = iso.findPath(map, player.u, player.v, cmd.u, cmd.v);
                var rawPath = res.path || [];
                if (cmd.exactU != null && cmd.exactV != null) {
                    var exactGoal = res.found ? { u: Number(cmd.exactU), v: Number(cmd.exactV) } : null;
                    state.path = smoothPath(player.u, player.v, rawPath, exactGoal);
                } else {
                    state.path = rawPath;
                }
                state.manualMoveVec = null;
                state.pendingSkillSlot = null;
                if (cmd.clearTarget !== false) state.targetMobUid = null;
                var disabledAutoByClick = false;
                if (cmd.cancelAuto && state.autoCombat) {
                    state.autoCombat = false;
                    disabledAutoByClick = true;
                }
                return { ok: true, pathResult: res, autoCombatDisabled: disabledAutoByClick };
            }

            if (cmd.type === 'cycle_target') {
                var maxCycleDist = cmd.maxDist || 14;
                var candidates = [];
                for (var ci = 0; ci < state.mobs.length; ci++) {
                    var cm = state.mobs[ci];
                    if (cm.state === MOB_STATES.DEAD) continue;
                    var cd = dist2D(player.u, player.v, cm.u, cm.v);
                    if (cd <= maxCycleDist) candidates.push({ mob: cm, dist: cd });
                }
                if (!candidates.length) {
                    return { ok: false, reason: 'no_target' };
                }
                candidates.sort(function (a, b) { return a.dist - b.dist; });
                var curIdx = -1;
                for (var cj = 0; cj < candidates.length; cj++) {
                    if (candidates[cj].mob.uid === state.targetMobUid) { curIdx = cj; break; }
                }
                var chosen = candidates[(curIdx + 1) % candidates.length].mob;
                state.targetMobUid = chosen.uid;
                state.pendingSkillSlot = null;
                return { ok: true, mobUid: chosen.uid, mobName: chosen.name };
            }

            if (cmd.type === 'select_mob') {
                var mob = findMob(cmd.mobUid);
                if (!mob || mob.state === MOB_STATES.DEAD) {
                    state.targetMobUid = null;
                    return { ok: false, reason: 'mob_unavailable' };
                }
                state.targetMobUid = mob.uid;
                state.pendingSkillSlot = null;
                state.manualMoveVec = null;
                // 若不在射程內，自動規劃路線走過去
                if (dist2D(player.u, player.v, mob.u, mob.v) > player.attackRange && map && iso) {
                    var pr = iso.findPath(map, player.u, player.v, Math.floor(mob.u), Math.floor(mob.v));
                    state.path = pr.path || [];
                }
                return { ok: true, mobUid: mob.uid };
            }

            if (cmd.type === 'use_hotbar') {
                var sk = HOTBAR_SKILLS.find(function (s) { return s.slot === cmd.slot || s.id === cmd.skillId; });
                if (!sk) return { ok: false, reason: 'unknown_skill' };

                if (sk.type === 'toggle_attack') {
                    state.autoAttack = !state.autoAttack;
                    return { ok: true, type: sk.type, autoAttack: state.autoAttack };
                }
                if (sk.type === 'toggle_auto') {
                    state.autoCombat = !state.autoCombat;
                    return { ok: true, type: sk.type, autoCombat: state.autoCombat };
                }

                var cdLeft = player.skillCds[sk.id] || 0;
                if (cdLeft > 0) return { ok: false, reason: 'cooldown', cdLeft: +cdLeft.toFixed(2) };
                if (player.mp < sk.mp) return { ok: false, reason: 'insufficient_mp' };

                if (sk.type === 'potion') {
                    if (player.potions <= 0) return { ok: false, reason: 'no_potions' };
                    player.potions -= 1;
                    var healPot = Math.min(player.mhp - player.hp, sk.healAmount);
                    player.hp += healPot;
                    player.skillCds[sk.id] = sk.cdSec;
                    state.pendingSkillSlot = null;
                    emit({ type: 'player_heal', amount: healPot, source: sk.name, u: player.u, v: player.v });
                    return { ok: true, heal: healPot, potions: player.potions };
                }

                if (sk.type === 'recall') {
                    player.skillCds[sk.id] = sk.cdSec;
                    recallToSafeZone('scroll');
                    return { ok: true };
                }

                if (sk.type === 'heal') {
                    player.mp -= sk.mp;
                    player.skillCds[sk.id] = sk.cdSec;
                    state.pendingSkillSlot = null;
                    var count = Math.max(1, sk.baseDice + classicHealMagicBonus(player.int));
                    var rawHeal = Math.max(1, Math.floor(rollDice(rng, count, sk.sides) * 2 * sk.mult));
                    var actualHeal = Math.min(player.mhp - player.hp, rawHeal);
                    player.hp += actualHeal;
                    emit({ type: 'player_heal', amount: rawHeal, source: sk.name, u: player.u, v: player.v });
                    return { ok: true, heal: rawHeal };
                }

                // 需目標的技能
                var tgt = findMob(state.targetMobUid);
                if (!tgt || tgt.state === MOB_STATES.DEAD) {
                    // 若未鎖定，先找射程內最近活怪；智慧施法模式下可擴大搜尋至 12 格並自動走近
                    tgt = findNearestAliveMob(sk.range);
                    if (!tgt && cmd.smartApproach) {
                        tgt = findNearestAliveMob(12);
                    }
                    if (tgt) state.targetMobUid = tgt.uid;
                }
                if (!tgt) return { ok: false, reason: 'no_target' };
                if (dist2D(player.u, player.v, tgt.u, tgt.v) > sk.range) {
                    if (cmd.smartApproach && map && iso) {
                        state.pendingSkillSlot = sk.slot;
                        state.manualMoveVec = null;
                        var sr = iso.findPath(map, player.u, player.v, Math.floor(tgt.u), Math.floor(tgt.v));
                        state.path = sr.path || [];
                        return { ok: true, queued: true, movingToCast: true, target: tgt.uid, skillName: sk.name };
                    }
                    return { ok: false, reason: 'out_of_range' };
                }

                state.pendingSkillSlot = null;
                player.mp -= sk.mp;
                player.skillCds[sk.id] = sk.cdSec;
                if (iso && iso.gridVecToDir8) {
                    player.dir8 = iso.gridVecToDir8(tgt.u - player.u, tgt.v - player.v);
                }

                if (sk.type === 'debuff') {
                    tgt.preciseUntil = state.simTimeSec + sk.durSec;
                    tgt.preciseAmp = sk.dmgAmp;
                    emit({ type: 'skill_cast', skillId: sk.id, skillName: sk.name, u: player.u, v: player.v, tu: tgt.u, tv: tgt.v, ele: 'precise' });
                    return { ok: true, target: tgt.uid };
                }

                if (sk.type === 'magic_single') {
                    var coef = magicDamageCoef(player.int, player.itemSp, 0, sk.tier);
                    var dmgS = Math.max(1, Math.floor(rollDice(rng, sk.baseDice[0], sk.baseDice[1]) * coef));
                    emit({ type: 'skill_cast', skillId: sk.id, skillName: sk.name, u: player.u, v: player.v, tu: tgt.u, tv: tgt.v, ele: 'magic' });
                    damageMob(tgt, dmgS, { hit: true, ele: 'magic' });
                    return { ok: true, dmg: dmgS, target: tgt.uid };
                }

                if (sk.type === 'magic_aoe') {
                    var coefA = magicDamageCoef(player.int, player.itemSp, 0, sk.tier);
                    emit({ type: 'skill_cast', skillId: sk.id, skillName: sk.name, u: player.u, v: player.v, tu: tgt.u, tv: tgt.v, radius: sk.radius, ele: 'fire' });
                    var hits = 0;
                    for (var mi = 0; mi < state.mobs.length; mi++) {
                        var m2 = state.mobs[mi];
                        if (m2.state === MOB_STATES.DEAD) continue;
                        if (dist2D(tgt.u, tgt.v, m2.u, m2.v) <= sk.radius) {
                            var dmgA = Math.max(1, Math.floor(rollDice(rng, sk.baseDice[0], sk.baseDice[1]) * coefA));
                            damageMob(m2, dmgA, { hit: true, ele: 'fire' });
                            hits++;
                        }
                    }
                    return { ok: true, hits: hits };
                }
            }

            return { ok: false, reason: 'unhandled_command' };
        }

        function findNearestAliveMob(maxDist) {
            var best = null;
            var bestD = maxDist || Infinity;
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m.state === MOB_STATES.DEAD) continue;
                var d = dist2D(player.u, player.v, m.u, m.v);
                if (d < bestD) {
                    bestD = d;
                    best = m;
                }
            }
            return best;
        }

        function stepMobs(dtSec) {
            var playerSafe = player.dead || isInSafeZone(player.u, player.v);

            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m.hurtFlash > 0) m.hurtFlash = Math.max(0, m.hurtFlash - dtSec);
                if (m.attackCd > 0) m.attackCd = Math.max(0, m.attackCd - dtSec);
                if (m.preciseUntil > 0 && state.simTimeSec >= m.preciseUntil) {
                    m.preciseUntil = 0;
                    m.preciseAmp = 0;
                }

                if (m.state === MOB_STATES.DEAD) {
                    m.respawnTimer -= dtSec;
                    if (m.respawnTimer <= 0) {
                        m.state = MOB_STATES.IDLE;
                        m.hp = m.maxHp;
                        m.u = m.spawnU;
                        m.v = m.spawnV;
                        m.prevU = m.u;
                        m.prevV = m.v;
                        m.attackCd = 0.5;
                        m.stateTimer = 1.5;
                        emit({ type: 'mob_respawn', mobUid: m.uid, u: m.u, v: m.v });
                    }
                    continue;
                }

                var dToPlayer = dist2D(m.u, m.v, player.u, player.v);
                var dToHome = dist2D(m.u, m.v, m.spawnU, m.spawnV);

                if (m.state === MOB_STATES.LEASH) {
                    var arrivedHome = moveEntityToward(m, m.spawnU, m.spawnV, m.moveSpeed * 1.4, dtSec);
                    m.hp = Math.min(m.maxHp, m.hp + Math.ceil(m.maxHp * 0.2 * dtSec));
                    if (arrivedHome || dToHome < 0.3) {
                        m.hp = m.maxHp;
                        m.state = MOB_STATES.IDLE;
                        m.stateTimer = 1.5;
                    }
                    continue;
                }

                if (m.state === MOB_STATES.IDLE) {
                    if (!playerSafe && dToPlayer <= m.aggroRange) {
                        m.state = MOB_STATES.CHASE;
                        continue;
                    }
                    m.stateTimer -= dtSec;
                    if (m.stateTimer <= 0) {
                        var pu = Math.floor(m.spawnU + (rng() * 4 - 2));
                        var pv = Math.floor(m.spawnV + (rng() * 4 - 2));
                        if (!map || map.isWalkable(pu, pv)) {
                            m.patrolTarget = { u: pu + 0.5, v: pv + 0.5 };
                            m.state = MOB_STATES.PATROL;
                            m.stateTimer = 3.5;
                        } else {
                            m.stateTimer = 2.0;
                        }
                    }
                    continue;
                }

                if (m.state === MOB_STATES.PATROL) {
                    if (!playerSafe && dToPlayer <= m.aggroRange) {
                        m.state = MOB_STATES.CHASE;
                        m.patrolTarget = null;
                        continue;
                    }
                    m.stateTimer -= dtSec;
                    if (!m.patrolTarget || m.stateTimer <= 0 || moveEntityToward(m, m.patrolTarget.u, m.patrolTarget.v, m.moveSpeed * 0.55, dtSec)) {
                        m.state = MOB_STATES.IDLE;
                        m.patrolTarget = null;
                        m.stateTimer = 1.8 + rng() * 2.5;
                    }
                    continue;
                }

                if (m.state === MOB_STATES.CHASE) {
                    if (playerSafe || dToHome > m.leashRange) {
                        m.state = MOB_STATES.LEASH;
                        continue;
                    }
                    if (dToPlayer <= m.attackRange) {
                        m.state = MOB_STATES.ATTACK;
                        continue;
                    }
                    moveEntityToward(m, player.u, player.v, m.moveSpeed, dtSec);
                    continue;
                }

                if (m.state === MOB_STATES.ATTACK) {
                    if (playerSafe || dToHome > m.leashRange) {
                        m.state = MOB_STATES.LEASH;
                        continue;
                    }
                    if (dToPlayer > m.attackRange * 1.15) {
                        m.state = MOB_STATES.CHASE;
                        continue;
                    }
                    if (iso && iso.gridVecToDir8) {
                        m.dir8 = iso.gridVecToDir8(player.u - m.u, player.v - m.v);
                    }
                    if (m.attackCd <= 0) {
                        m.attackCd = Math.max(0.6, m.atkSpd * 0.75);
                        var mh = computeMobHit(rng, m, player);
                        emit({
                            type: 'mob_attack',
                            mobUid: m.uid,
                            role: m.role,
                            u: m.u,
                            v: m.v,
                            tu: player.u,
                            tv: player.v,
                            hit: mh.hit,
                            dmg: mh.dmg
                        });
                        if (mh.hit) damagePlayer(mh.dmg, m);
                    }
                }
            }
        }

        function canWalkPoint(u, v) {
            if (!map) return true;
            var pad = 0.12;
            return map.isWalkable(Math.floor(u - pad), Math.floor(v - pad))
                && map.isWalkable(Math.floor(u + pad), Math.floor(v - pad))
                && map.isWalkable(Math.floor(u - pad), Math.floor(v + pad))
                && map.isWalkable(Math.floor(u + pad), Math.floor(v + pad));
        }

        // 檢查起點到終點之間直線是否完全無障礙，供開闊地直線移動與路徑拉直使用
        function hasLineOfSight(u1, v1, u2, v2) {
            if (!map) return true;
            var d = Math.hypot(u2 - u1, v2 - v1);
            if (d < 0.05) return canWalkPoint(u2, v2);
            var steps = Math.max(2, Math.ceil(d / 0.22));
            for (var s = 1; s <= steps; s++) {
                var t = s / steps;
                if (!canWalkPoint(u1 + (u2 - u1) * t, v1 + (v2 - v1) * t)) return false;
            }
            return true;
        }

        // 路徑拉直（String-Pulling）：開闊地直接走直線到達點擊座標，轉彎處僅保留必要拐點
        function smoothPath(startU, startV, rawPath, exactGoal) {
            if (exactGoal && canWalkPoint(exactGoal.u, exactGoal.v) && hasLineOfSight(startU, startV, exactGoal.u, exactGoal.v)) {
                return [{ u: exactGoal.u, v: exactGoal.v, exact: true }];
            }
            if (!rawPath || !rawPath.length) return [];
            var pts = rawPath.map(function (wp) { return { u: wp.u + 0.5, v: wp.v + 0.5, exact: true }; });
            if (exactGoal && canWalkPoint(exactGoal.u, exactGoal.v)) {
                pts[pts.length - 1] = { u: exactGoal.u, v: exactGoal.v, exact: true };
            }
            var out = [];
            var curU = startU;
            var curV = startV;
            var idx = 0;
            while (idx < pts.length) {
                var furthest = idx;
                for (var probe = pts.length - 1; probe > idx; probe--) {
                    if (hasLineOfSight(curU, curV, pts[probe].u, pts[probe].v)) {
                        furthest = probe;
                        break;
                    }
                }
                out.push(pts[furthest]);
                curU = pts[furthest].u;
                curV = pts[furthest].v;
                idx = furthest + 1;
            }
            return out;
        }

        function stepOnce(dtSec) {
            // 先快照上一邏輯步位置供渲染幀間插值（不影響任何邏輯計算）
            player.prevU = player.u;
            player.prevV = player.v;
            for (var si = 0; si < state.mobs.length; si++) {
                state.mobs[si].prevU = state.mobs[si].u;
                state.mobs[si].prevV = state.mobs[si].v;
            }

            state.simTimeSec += dtSec;
            state.stepCount += 1;
            if (state.repathCooldown > 0) state.repathCooldown = Math.max(0, state.repathCooldown - dtSec);

            // 冷卻遞減
            if (player.attackCd > 0) player.attackCd = Math.max(0, player.attackCd - dtSec);
            var cdKeys = Object.keys(player.skillCds);
            for (var c = 0; c < cdKeys.length; c++) {
                var k = cdKeys[c];
                player.skillCds[k] = Math.max(0, player.skillCds[k] - dtSec);
            }

            // 自然回血回魔（每 2 秒）
            if (!player.dead) {
                player.regenAccum += dtSec;
                if (player.regenAccum >= 2.0) {
                    player.regenAccum -= 2.0;
                    var inSafe = isInSafeZone(player.u, player.v);
                    player.hp = Math.min(player.mhp, player.hp + (inSafe ? 12 : 3));
                    player.mp = Math.min(player.mmp, player.mp + (inSafe ? 6 : 2));
                }
            }

            // 自動戰鬥初版（嚴格走同一 dispatchCommand 管線）
            if (!player.dead && state.autoCombat) {
                if (player.hp < player.mhp * 0.45 && player.potions > 0 && !(player.skillCds.item_red_pot > 0)) {
                    dispatchCommand({ type: 'use_hotbar', slot: 6 });
                }
                var curTgt = findMob(state.targetMobUid);
                if (!curTgt || curTgt.state === MOB_STATES.DEAD) {
                    var near = findNearestAliveMob(18);
                    if (near) dispatchCommand({ type: 'select_mob', mobUid: near.uid });
                }
            }

            // 鍵盤／滑鼠長按手動連續移動（2:1 螢幕等速 + 貼牆滑動，僅在真實位移時才播放走路步態）
            var isManualMoving = false;
            if (!player.dead && state.manualMoveVec) {
                var mdx = state.manualMoveVec.dx;
                var mdy = state.manualMoveVec.dy;
                var lenS = Math.hypot(mdx, mdy);
                if (lenS > 1e-6) {
                    var nx = mdx / lenS;
                    var ny = mdy / lenS;
                    // 2:1 斜角投影反轉換並正規化為單位邏輯格向量，使鍵盤／長按與點擊尋路具備完全相同的每秒格數
                    var rawDu = nx * 0.5 + ny;
                    var rawDv = ny - nx * 0.5;
                    var lenG = Math.hypot(rawDu, rawDv) || 1;
                    var du = rawDu / lenG;
                    var dv = rawDv / lenG;
                    var step = player.speedTilesPerSec * dtSec;
                    var nu = player.u + du * step;
                    var nv = player.v + dv * step;
                    if (iso && iso.screenVecToDir8) player.dir8 = iso.screenVecToDir8(nx, ny);
                    var movedAny = false;
                    if (canWalkPoint(nu, player.v)) { player.u = nu; movedAny = true; }
                    if (canWalkPoint(player.u, nv)) { player.v = nv; movedAny = true; }
                    player.moving = movedAny;
                    isManualMoving = true;
                }
            }

            // 玩家路徑移動 / 智慧施法 / 追擊鎖定目標
            var tgt = findMob(state.targetMobUid);
            if (!isManualMoving) {
                // 若有待施放的智慧技能，進入射程立即施放
                if (!player.dead && state.pendingSkillSlot && tgt && tgt.state !== MOB_STATES.DEAD) {
                    var pendSk = HOTBAR_SKILLS.find(function (s) { return s.slot === state.pendingSkillSlot; });
                    if (pendSk && dist2D(player.u, player.v, tgt.u, tgt.v) <= pendSk.range) {
                        var pendSlot = state.pendingSkillSlot;
                        state.pendingSkillSlot = null;
                        state.path = [];
                        dispatchCommand({ type: 'use_hotbar', slot: pendSlot });
                    }
                } else if (state.pendingSkillSlot && (!tgt || tgt.state === MOB_STATES.DEAD)) {
                    state.pendingSkillSlot = null;
                }

                var chasing = false;
                if (!player.dead && tgt && tgt.state !== MOB_STATES.DEAD) {
                    var dTgt = dist2D(player.u, player.v, tgt.u, tgt.v);
                    if (dTgt <= player.attackRange) {
                        state.path = [];
                        if (state.autoAttack) {
                            executePlayerBasicAttack(tgt);
                        }
                    } else if (state.path.length === 0) {
                        // 目標移動或繞過障礙時補尋路，避免卡死於樹後或牆邊
                        var blockedMove = moveEntityToward(player, tgt.u, tgt.v, player.speedTilesPerSec, dtSec);
                        if ((blockedMove || dTgt > 2.2) && state.repathCooldown <= 0 && map && iso) {
                            var repath = iso.findPath(map, player.u, player.v, Math.floor(tgt.u), Math.floor(tgt.v));
                            if (repath && repath.path && repath.path.length > 0) state.path = smoothPath(player.u, player.v, repath.path, null);
                            state.repathCooldown = 0.45;
                        }
                        chasing = true;
                    }
                }

                if (!player.dead && state.path.length > 0) {
                    var wp = state.path[0];
                    var tu = wp.exact ? wp.u : (wp.u + 0.5);
                    var tv = wp.exact ? wp.v : (wp.v + 0.5);
                    var arrived = moveEntityToward(player, tu, tv, player.speedTilesPerSec, dtSec);
                    if (arrived || dist2D(player.u, player.v, tu, tv) < 0.08) state.path.shift();
                    player.moving = true;
                } else {
                    player.moving = chasing;
                }
            }

            // 累加實際位移距離供走路動畫與地板咬合使用
            var movedDist = Math.hypot(player.u - player.prevU, player.v - player.prevV);
            if (movedDist > 1e-4) {
                player.walkDistAccum += movedDist;
            }

            stepMobs(dtSec);
        }

        /**
         * 固定時間步長推進：不論外層以 30 / 60 / 120 FPS 呼叫，相同總時間產生完全一致模擬步數
         */
        function advance(deltaMs) {
            var clamped = Math.max(0, Math.min(Number(deltaMs) || 0, MAX_ACCUM_MS));
            state.accumMs += clamped;
            var steps = 0;
            while (state.accumMs >= FIXED_DT_MS - 1e-9) {
                state.accumMs -= FIXED_DT_MS;
                if (state.accumMs < 0) state.accumMs = 0;
                stepOnce(FIXED_DT_MS / 1000);
                steps++;
            }
            return steps;
        }

        function drainEvents() {
            var out = state.events;
            state.events = [];
            return out;
        }

        function getSnapshot() {
            return {
                simTimeSec: +state.simTimeSec.toFixed(3),
                stepCount: state.stepCount,
                player: Object.assign({}, player, { lootBag: Object.assign({}, player.lootBag), skillCds: Object.assign({}, player.skillCds) }),
                targetMobUid: state.targetMobUid,
                autoAttack: state.autoAttack,
                autoCombat: state.autoCombat,
                path: state.path.slice(),
                mobs: state.mobs,
                settledKillsCount: state.settledKills.size
            };
        }

        function setMap(nextMap, countOverride) {
            if (!nextMap) return false;
            map = nextMap;
            encounterId = map.sceneId || 'proto';
            state.path = [];
            state.targetMobUid = null;
            state.pendingSkillSlot = null;
            state.manualMoveVec = null;
            player.u = map.spawnPoint.u;
            player.v = map.spawnPoint.v;
            player.prevU = player.u;
            player.prevV = player.v;
            player.dir8 = 4;
            player.moving = false;
            spawnMobs(countOverride);
            return true;
        }

        return {
            FIXED_DT_MS: FIXED_DT_MS,
            MOB_STATES: MOB_STATES,
            HOTBAR_SKILLS: HOTBAR_SKILLS,
            player: player,
            state: state,
            spawnMobs: spawnMobs,
            setMap: setMap,
            dispatchCommand: dispatchCommand,
            advance: advance,
            drainEvents: drainEvents,
            settleMobKill: settleMobKill,
            getSnapshot: getSnapshot,
            getInterpAlpha: function () { return Math.max(0, Math.min(1, state.accumMs / FIXED_DT_MS)); }
        };
    }

    return {
        FIXED_DT_MS: FIXED_DT_MS,
        MOB_STATES: MOB_STATES,
        HOTBAR_SKILLS: HOTBAR_SKILLS,
        createRng: createRng,
        stretchedHitExpectedValue: stretchedHitExpectedValue,
        classicHealMagicBonus: classicHealMagicBonus,
        magicDamageCoef: magicDamageCoef,
        computePhysicalHit: computePhysicalHit,
        computeMobHit: computeMobHit,
        createCombatEngine: createCombatEngine
    };
});
