/**
 * rpg/rpg-boss-ai.js — v4.10.0 討伐殿堂 10 王表驅動首領 AI、召喚物、相消術與血壁策略引擎
 *
 * - 從 rpg/rpg-combat.js 抽離全部 10 位殿堂首領之招式輪轉表、召喚邏輯與大招傷害基準
 * - 純表驅動 BOSS_CAST_HANDLERS（新增第 11+ 王只需加一條 handler，免動戰鬥引擎核心）
 * - 無 DOM 依賴，UMD 雙寫（window.MOD_RPG_BOSS_AI + module.exports），外層 try/catch 保護
 * - 全檔零 Emoji
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_RPG_BOSS_AI = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-boss-ai] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    function createBossAi(deps) {
        var state = deps.state;
        var player = deps.player;
        var getMap = deps.getMap;
        var iso = deps.iso;
        var rng = deps.rng;
        var emit = deps.emit;
        var createMobInstance = deps.createMobInstance;
        var canWalkPoint = deps.canWalkPoint;
        var dist2D = deps.dist2D;
        var rollRange = deps.rollRange;
        var isInSafeZone = deps.isInSafeZone;
        var isPartBroken = deps.isPartBroken;
        var partCastDmgMult = deps.partCastDmgMult;
        var pickRandomPartyTarget = deps.pickRandomPartyTarget;
        var isAbsBarrierOn = deps.isAbsBarrierOn;
        var getActiveShield = deps.getActiveShield;
        var endTacticalShield = deps.endTacticalShield;
        var wallReflectRatio = deps.wallReflectRatio;
        var getBossHallApi = deps.getBossHallApi;
        var C = deps.CONSTS;

        // 水龍法利昂半血「生命之泉」：召喚 2 顆治療水珠（無掉落、原地不動、每 4s 為水龍回復 3.5% MaxHP）
        function spawnFafurionHealOrbs(boss) {
            if (!boss || boss.summonedAdds) return [];
            boss.summonedAdds = true;
            var map = getMap();
            var offsets = [
                { du: -2.4, dv: 2.8 },
                { du: 3.2, dv: -2.2 }
            ];
            var diff = boss.difficultyTag || 'practice';
            var orbHp = diff === 'heroic' ? 2400 : (diff === 'authentic' ? 1600 : 480);
            var orbLv = diff === 'heroic' ? 78 : (diff === 'authentic' ? 72 : 55);
            var spawned = [];
            for (var oi = 0; oi < offsets.length; oi++) {
                var ox = boss.u + offsets[oi].du;
                var oy = boss.v + offsets[oi].dv;
                if (map && !canWalkPoint(ox, oy)) {
                    ox = boss.u + (oi === 0 ? -2.0 : 2.0);
                    oy = boss.v;
                }
                var orbMob = createMobInstance({
                    uid: 'add_forb_' + (state.mobs.length + 1) + '_' + oi,
                    mobId: 'fafurion_orb',
                    name: C.FAFURION_ORB_NAME,
                    role: 'normal',
                    isSummonAdd: true,
                    isHealOrb: true,
                    noLoot: true,
                    u: Math.floor(ox),
                    v: Math.floor(oy),
                    hpOverride: orbHp,
                    lvOverride: orbLv,
                    acOverride: diff === 'practice' ? 0 : -15,
                    dmgOverride: [1, 2],
                    dbOverride: 0,
                    hitOverride: 1,
                    respawnSec: 999999
                }, state.mobs.length);
                orbMob.u = ox;
                orbMob.v = oy;
                orbMob.prevU = ox;
                orbMob.prevV = oy;
                orbMob.isHealOrb = true;
                orbMob.moveSpeed = 0;
                orbMob.difficultyTag = boss.difficultyTag;
                orbMob.orbHealTimer = C.FAFURION_ORB_HEAL_INTERVAL_SEC;
                orbMob.orbBossUid = boss.uid;
                state.mobs.push(orbMob);
                spawned.push(orbMob);
            }
            emit({
                type: 'boss_summon_adds',
                mobUid: boss.uid,
                mobName: boss.name,
                addName: C.FAFURION_ORB_NAME,
                count: spawned.length,
                addUids: spawned.map(function (a) { return a.uid; }),
                u: boss.u,
                v: boss.v
            });
            return spawned;
        }

        // 長老半血「長老議會」：召喚 2 名長老幻影（無掉落、遠距、每 6s 對隨機隊員放小落雷）
        function spawnElderPhantoms(boss) {
            if (!boss || boss.summonedAdds) return [];
            boss.summonedAdds = true;
            var map = getMap();
            var offsets = [
                { du: -1.8, dv: 1.0 },
                { du: 1.8, dv: -1.0 }
            ];
            var diff = boss.difficultyTag || 'practice';
            var addHp = diff === 'heroic' ? 700 : (diff === 'authentic' ? 400 : 120);
            var addLv = diff === 'heroic' ? 24 : (diff === 'authentic' ? 21 : 18);
            var addDmg = diff === 'heroic' ? [2, 14] : (diff === 'authentic' ? [2, 10] : [1, 6]);
            var addDb = diff === 'heroic' ? 6 : (diff === 'authentic' ? 4 : 2);
            var spawned = [];
            for (var gi = 0; gi < offsets.length; gi++) {
                var gx = boss.u + offsets[gi].du;
                var gy = boss.v + offsets[gi].dv;
                if (map && !canWalkPoint(gx, gy)) {
                    gx = boss.u;
                    gy = boss.v;
                }
                var addMob = createMobInstance({
                    uid: 'add_ep_' + (state.mobs.length + 1) + '_' + gi,
                    mobId: 'elder_phantom',
                    name: C.ELDER_PHANTOM_NAME,
                    role: 'ranged',
                    isSummonAdd: true,
                    isPhantom: true,
                    noLoot: true,
                    u: Math.floor(gx),
                    v: Math.floor(gy),
                    hpOverride: addHp,
                    lvOverride: addLv,
                    acOverride: diff === 'practice' ? 0 : -10,
                    dmgOverride: addDmg,
                    dbOverride: addDb,
                    hitOverride: diff === 'practice' ? 6 : 14,
                    respawnSec: 999999
                }, state.mobs.length);
                addMob.u = gx;
                addMob.v = gy;
                addMob.prevU = gx;
                addMob.prevV = gy;
                addMob.difficultyTag = boss.difficultyTag;
                addMob.castDmgScale = (boss.castDmgScale || 1) * 0.5;
                addMob.cdMult = boss.cdMult || 1;
                addMob.castCd = 2.5 + gi * 1.5;
                state.mobs.push(addMob);
                spawned.push(addMob);
            }
            emit({
                type: 'boss_summon_adds',
                mobUid: boss.uid,
                mobName: boss.name,
                addName: C.ELDER_PHANTOM_NAME,
                count: spawned.length,
                addUids: spawned.map(function (a) { return a.uid; }),
                u: boss.u,
                v: boss.v
            });
            return spawned;
        }

        function startPhantomCast(mob, targetEnt) {
            if (!mob || !targetEnt) return false;
            var dur = 1.2;
            var zones = [{ u: targetEnt.u, v: targetEnt.v, radius: 1.5, fxKey: 'fx_lightning_strike', colorKind: 'lightning' }];
            mob.castCd = C.ELDER_PHANTOM_CAST_CD * (mob.cdMult || 1);
            mob.castState = {
                skn: '極道落雷', castU: targetEnt.u, castV: targetEnt.v, radius: 1.5,
                fxKey: 'fx_lightning_strike', colorKind: 'lightning', vampHeal: false,
                zones: zones, elapsed: 0, duration: dur, enraged: false, isAdd: true
            };
            if (iso && iso.gridVecToDir8) mob.dir8 = iso.gridVecToDir8(targetEnt.u - mob.u, targetEnt.v - mob.v);
            emit({
                type: 'boss_cast_start', mobUid: mob.uid, mobName: mob.name, skn: '極道落雷',
                u: mob.u, v: mob.v, castU: targetEnt.u, castV: targetEnt.v, radius: 1.5,
                zones: zones, colorKind: 'lightning', duration: dur, enraged: false, isAdd: true
            });
            return true;
        }

        function spawnBossAddGuards(boss) {
            if (!boss || boss.summonedAdds) return [];
            boss.summonedAdds = true;
            var map = getMap();
            var offsets = [
                { du: -1.6, dv: 0.9 },
                { du: 1.6, dv: -0.9 }
            ];
            var diff = boss.difficultyTag || 'practice';
            var addHp = diff === 'heroic' ? 720 : (diff === 'authentic' ? 480 : 160);
            var addLv = diff === 'heroic' ? 48 : (diff === 'authentic' ? 35 : 18);
            var addDmg = diff === 'heroic' ? [2, 32] : (diff === 'authentic' ? [2, 22] : [2, 9]);
            var addDb = diff === 'heroic' ? 12 : (diff === 'authentic' ? 8 : 4);
            var spawned = [];
            for (var gi = 0; gi < offsets.length; gi++) {
                var gx = boss.u + offsets[gi].du;
                var gy = boss.v + offsets[gi].dv;
                if (map && !canWalkPoint(gx, gy)) {
                    gx = boss.u;
                    gy = boss.v;
                }
                var addMob = createMobInstance({
                    uid: 'add_bk_' + (state.mobs.length + 1) + '_' + gi,
                    mobId: 'b_knight',
                    name: '黑騎士',
                    role: 'melee',
                    isSummonAdd: true,
                    noLoot: true,
                    u: Math.floor(gx),
                    v: Math.floor(gy),
                    hpOverride: addHp,
                    lvOverride: addLv,
                    acOverride: diff === 'practice' ? 0 : -24,
                    dmgOverride: addDmg,
                    dbOverride: addDb,
                    hitOverride: diff === 'practice' ? 10 : 28,
                    respawnSec: 999999
                }, state.mobs.length);
                addMob.u = gx;
                addMob.v = gy;
                addMob.prevU = gx;
                addMob.prevV = gy;
                state.mobs.push(addMob);
                spawned.push(addMob);
            }
            emit({
                type: 'boss_summon_adds',
                mobUid: boss.uid,
                mobName: boss.name,
                addName: '黑騎士',
                count: spawned.length,
                addUids: spawned.map(function (a) { return a.uid; }),
                u: boss.u,
                v: boss.v
            });
            return spawned;
        }

        function buildStormZones(centerEnt, count, radius, fxKey, colorKind) {
            var map = getMap();
            var list = [{ u: centerEnt.u, v: centerEnt.v, radius: radius, fxKey: fxKey, colorKind: colorKind }];
            var ringOffsets = [
                { du: -2.6, dv: 0.4 },
                { du: 2.5, dv: -0.5 },
                { du: 0.3, dv: -2.4 },
                { du: -0.4, dv: 2.5 }
            ];
            for (var i = 0; i < ringOffsets.length && list.length < count; i++) {
                var zu = centerEnt.u + ringOffsets[i].du + (rng() - 0.5) * 0.8;
                var zv = centerEnt.v + ringOffsets[i].dv + (rng() - 0.5) * 0.8;
                if (map && !canWalkPoint(zu, zv)) {
                    zu = centerEnt.u + ringOffsets[i].du * 0.55;
                    zv = centerEnt.v + ringOffsets[i].dv * 0.55;
                }
                list.push({ u: zu, v: zv, radius: radius, fxKey: fxKey, colorKind: colorKind });
            }
            return list;
        }

        function canMassCancel(mob) {
            var hpPct = (mob.mobId === C.GILTAS_MOB_ID || mob.mobId === C.VALAKAS_MOB_ID || mob.mobId === C.ANTARAS_MOB_ID || mob.mobId === C.FAFURION_MOB_ID || mob.mobId === C.LINDVIOR_MOB_ID || mob.isToiBoss)
                ? C.GILTAS_MASS_CANCEL_HP_PCT : C.MASS_CANCEL_HP_PCT;
            var hallApi = getBossHallApi();
            var spec = (hallApi && hallApi.BOSS_CATALOG) ? (hallApi.BOSS_CATALOG[mob.bossId] || hallApi.BOSS_CATALOG[mob.mobId]) : null;
            var allowCancel = mob.massCancel === true
                || ((spec && typeof spec.massCancel === 'boolean') ? spec.massCancel : (C.MASS_CANCEL_BOSSES[mob.mobId] === true));
            var diffAllowed = mob.isToiBoss
                ? (mob.difficultyTag === 'authentic' || mob.difficultyTag === 'heroic')
                : (mob.difficultyTag === 'heroic');
            return mob.role === 'boss' && diffAllowed && allowCancel
                && mob.hp <= mob.maxHp * hpPct && state.simTimeSec >= (mob.massCancelReadyAt || 0);
        }

        // 疾詠誓約縮短詠唱；本來就短於下限的招式（盾擊 0.8s）維持原速，不會反而被拉長
        function scaleCastSec(mob, sec) {
            var scale = mob.oathCastTimeScale || 1;
            return scale < 1 ? Math.min(sec, Math.max(C.OATH_MIN_CAST_SEC, sec * scale)) : sec;
        }

        // 集體相消術：以王為中心的大圈，不造成傷害；可斷招
        function startMassCancel(mob) {
            var castSec = scaleCastSec(mob, C.MASS_CANCEL_CAST_SEC);
            var enraged = mob.hp <= mob.maxHp * 0.5;
            var zones = [{ u: mob.u, v: mob.v, radius: C.MASS_CANCEL_RADIUS, fxKey: 'fx_shield_buff', colorKind: 'cancel' }];
            mob.massCancelReadyAt = state.simTimeSec + C.MASS_CANCEL_CD_MIN + rng() * (C.MASS_CANCEL_CD_MAX - C.MASS_CANCEL_CD_MIN);
            mob.castCd = 4.0 * (mob.cdMult || 1);
            mob.castState = {
                skn: C.MASS_CANCEL_NAME, castName: C.MASS_CANCEL_NAME, castKind: 'mass_cancel',
                castU: mob.u, castV: mob.v, radius: C.MASS_CANCEL_RADIUS, fxKey: 'fx_shield_buff', colorKind: 'cancel',
                zones: zones, elapsed: 0, duration: castSec, enraged: enraged
            };
            emit({
                type: 'boss_cast_start', mobUid: mob.uid, mobName: mob.name,
                skn: C.MASS_CANCEL_NAME, castName: C.MASS_CANCEL_NAME, castKind: 'mass_cancel',
                u: mob.u, v: mob.v, castU: mob.u, castV: mob.v, radius: C.MASS_CANCEL_RADIUS,
                zones: zones, colorKind: 'cancel', duration: castSec, enraged: enraged
            });
            return true;
        }

        // 血壁空間：可斷招的自我增益，詠唱完成才展開
        function startReflectWall(mob) {
            var castSec = scaleCastSec(mob, C.GILTAS_WALL_CAST_SEC);
            var enraged = mob.hp <= mob.maxHp * 0.5;
            var zones = [{ u: mob.u, v: mob.v, radius: C.GILTAS_WALL_RADIUS, fxKey: 'fx_shield_buff', colorKind: 'blood_wall' }];
            mob.reflectWallReadyAt = state.simTimeSec + C.GILTAS_WALL_MIN_GAP_SEC * (mob.cdMult || 1);
            mob.castCd = 5.6 * (mob.cdMult || 1);
            mob.castState = {
                skn: '血壁空間', castName: '血壁空間', castKind: 'reflect_wall', harmless: true,
                castU: mob.u, castV: mob.v, radius: C.GILTAS_WALL_RADIUS, fxKey: 'fx_shield_buff', colorKind: 'blood_wall',
                zones: zones, elapsed: 0, duration: castSec, enraged: enraged
            };
            emit({
                type: 'boss_cast_start', mobUid: mob.uid, mobName: mob.name,
                skn: '血壁空間', castName: '血壁空間', castKind: 'reflect_wall', harmless: true,
                u: mob.u, v: mob.v, castU: mob.u, castV: mob.v, radius: C.GILTAS_WALL_RADIUS,
                zones: zones, colorKind: 'blood_wall', duration: castSec, enraged: enraged
            });
            return true;
        }

        function resolveReflectWall(mob) {
            var pool = C.GILTAS_WALL_KINDS.filter(function (k) { return k !== mob.lastReflectKind; });
            var kind = pool[Math.floor(rng() * pool.length)];
            mob.lastReflectKind = kind;
            var wallSec = isPartBroken(mob) ? C.GILTAS_BROKEN_WALL_SEC : C.GILTAS_WALL_SEC;
            mob.reflectWall = { kind: kind, until: state.simTimeSec + wallSec, duration: wallSec, ratio: wallReflectRatio(mob) };
            emit({ type: 'boss_reflect_wall_start', mobUid: mob.uid, mobName: mob.name, kind: kind, kindLabel: C.GILTAS_WALL_LABELS[kind], duration: wallSec, u: mob.u, v: mob.v });
        }

        function getBossReflectWall() {
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                var rw = m.reflectWall;
                if (!rw || m.state === C.MOB_STATES.DEAD || rw.until <= state.simTimeSec) continue;
                return { mobUid: m.uid, kind: rw.kind, kindLabel: C.GILTAS_WALL_LABELS[rw.kind], remainingSec: rw.until - state.simTimeSec, duration: rw.duration };
            }
            return null;
        }

        function getAilmentSecs() {
            var left = function (until) { return Math.max(0, (until || 0) - state.simTimeSec); };
            return { silenceSec: left(player.silenceUntil), burnSec: left(player.burnUntil), poisonSec: left(player.poisonUntil) };
        }

        function emitShieldAbsorb(mob, skn) {
            emit({ type: 'player_shield_absorb', id: state.tacticalShield.id, name: C.TACTICAL_SHIELDS[state.tacticalShield.id].name, mobUid: mob.uid, mobName: mob.name, skn: skn, u: player.u, v: player.v });
        }

        function resolveMassCancel(mob, cs) {
            if (player.dead || isInSafeZone(player.u, player.v)) return;
            if (dist2D(player.u, player.v, cs.castU, cs.castV) > cs.radius) {
                state.bossPerf.dodges += 1;
                emit({
                    type: 'boss_cast_dodged', mobUid: mob.uid, mobName: mob.name, skn: cs.skn, castKind: cs.castKind,
                    fxKey: cs.fxKey, colorKind: cs.colorKind, zones: cs.zones, dodgedUids: ['player'], targetedPlayer: true,
                    u: mob.u, v: mob.v, castU: cs.castU, castV: cs.castV, radius: cs.radius, enraged: !!cs.enraged
                });
                return;
            }
            if (isAbsBarrierOn()) {
                emitShieldAbsorb(mob, cs.skn);
                return;
            }
            var names = [];
            var ids = [];
            Object.keys(player.buffs).forEach(function (id) {
                var b = player.buffs[id];
                var isHaste = b && (b.speedMult > 1 || (b.atkIntervalMult > 0 && b.atkIntervalMult < 1));
                if (!b || (!isHaste && C.ROYAL_AURA_IDS.indexOf(id) < 0)) return;
                delete player.buffs[id];
                names.push(b.name);
                ids.push(id);
                emit({ type: 'buff_expired', skillId: id, dispelled: true });
            });
            var shield = getActiveShield();
            if (shield) {
                names.push(shield.name);
                ids.push(shield.id);
                endTacticalShield('dispelled');
            }
            emit({ type: 'boss_mass_cancel', mobUid: mob.uid, mobName: mob.name, dispelled: names, dispelledIds: ids, message: '你全身上下感到涼意。', u: mob.u, v: mob.v, radius: cs.radius });
        }

        // 10 王表驅動招式策略表（各王獨立 handler，回傳 'handled' 表示已直接發動非標準詠唱如舉盾／血壁）
        var BOSS_CAST_HANDLERS = {};

        BOSS_CAST_HANDLERS[C.ANTARAS_MOB_ID] = function (mob, targetEnt, p) {
            var aCycle = p.enraged ? C.ANTARAS_CYCLE_ENRAGED : C.ANTARAS_CYCLE;
            p.castKind = aCycle[mob.castCycle % aCycle.length];
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 4.5 : 5.3) * p.cdMult;
            if (p.castKind === 'earth_ring') {
                p.skn = '大地怒吼';
                p.dur = C.ANTARAS_RING_CAST_SEC;
                p.colorKind = 'earth';
                p.castDmgMult = C.ANTARAS_RING_DMG_MULT;
                p.dotOnHit = 'poison';
                var outerR = p.partBroken ? C.ANTARAS_RING_BROKEN_OUTER_RADIUS : C.ANTARAS_RING_OUTER_RADIUS;
                p.zones = [{
                    u: mob.u, v: mob.v, radius: outerR,
                    shape: 'ring', innerRadius: C.ANTARAS_RING_INNER_RADIUS,
                    fxKey: 'mob_安塔瑞斯_skfx', colorKind: 'earth'
                }];
            } else if (p.castKind === 'toxic_storm') {
                p.skn = '毒氣風暴';
                p.dur = mob.difficultyTag === 'heroic' ? C.ANTARAS_TOXIC_HEROIC_CAST_SEC : C.ANTARAS_TOXIC_CAST_SEC;
                p.channel = true;
                p.colorKind = 'poison';
                p.castDmgMult = 1.05;
                p.dotOnHit = 'poison';
                p.zones = [{ u: mob.u, v: mob.v, radius: C.ANTARAS_TOXIC_RADIUS, fxKey: 'fx_poison_storm', colorKind: 'poison' }];
            } else {
                p.skn = '地裂術';
                p.dur = C.ANTARAS_QUAKE_CAST_SEC;
                p.colorKind = 'earth';
                p.zones = buildStormZones(targetEnt, p.enraged ? 5 : 3, C.ANTARAS_QUAKE_RADIUS, 'fx_earthquake', 'earth');
            }
        };

        BOSS_CAST_HANDLERS[C.FAFURION_MOB_ID] = function (mob, targetEnt, p) {
            var fCycle = p.enraged ? C.FAFURION_CYCLE_ENRAGED : C.FAFURION_CYCLE;
            p.castKind = fCycle[mob.castCycle % fCycle.length];
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 4.4 : 5.2) * p.cdMult;
            if (p.castKind === 'frost_breath') {
                p.skn = '寒冰噴吐';
                p.dur = C.FAFURION_BREATH_CAST_SEC;
                p.colorKind = 'water';
                p.castDmgMult = C.FAFURION_BREATH_DMG_MULT;
                var fAng = Math.atan2(targetEnt.v - mob.v, targetEnt.u - mob.u);
                var fHalf = p.partBroken ? C.FAFURION_BREATH_BROKEN_HALF_ANGLE_RAD : C.FAFURION_BREATH_HALF_ANGLE_RAD;
                p.zones = [{
                    u: mob.u, v: mob.v, radius: C.FAFURION_BREATH_RADIUS,
                    shape: 'cone', coneAngleRad: fAng, coneHalfAngleRad: fHalf,
                    fxKey: 'mob_法利昂_skfx', colorKind: 'water'
                }];
            } else if (p.castKind === 'ice_fissure') {
                p.skn = '冰裂術';
                p.dur = mob.difficultyTag === 'heroic' ? C.FAFURION_FISSURE_HEROIC_CAST_SEC : C.FAFURION_FISSURE_CAST_SEC;
                p.channel = true;
                p.colorKind = 'water';
                p.castDmgMult = 1.1;
                p.stunOnHit = C.FAFURION_FISSURE_STUN_SEC;
                p.stunKind = 'stun';
                p.zones = [{ u: mob.u, v: mob.v, radius: C.FAFURION_FISSURE_RADIUS, fxKey: 'mob_法利昂_skfx', colorKind: 'water' }];
            } else {
                p.skn = '巨水炮';
                p.dur = C.FAFURION_CANNON_CAST_SEC;
                p.colorKind = 'water';
                p.zones = buildStormZones(targetEnt, p.enraged ? 4 : 3, C.FAFURION_CANNON_RADIUS, 'mob_法利昂_skfx', 'water');
            }
        };

        BOSS_CAST_HANDLERS[C.LINDVIOR_MOB_ID] = function (mob, targetEnt, p) {
            var lCycle = p.enraged ? C.LINDVIOR_CYCLE_ENRAGED : C.LINDVIOR_CYCLE;
            p.castKind = lCycle[mob.castCycle % lCycle.length];
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 4.2 : 5.0) * p.cdMult;
            if (p.castKind === 'seal_domain') {
                p.skn = '封印禁地';
                p.dur = mob.difficultyTag === 'heroic' ? C.LINDVIOR_SEAL_HEROIC_CAST_SEC : C.LINDVIOR_SEAL_CAST_SEC;
                p.channel = true;
                p.colorKind = 'lightning';
                p.castDmgMult = 0.95;
                p.silenceOnHit = C.LINDVIOR_SEAL_SILENCE_SEC;
                p.zones = [{ u: mob.u, v: mob.v, radius: C.LINDVIOR_SEAL_RADIUS, fxKey: 'fx_thunder_storm', colorKind: 'lightning' }];
            } else if (p.castKind === 'thunder_dive') {
                p.skn = '電擊俯衝';
                p.dur = C.LINDVIOR_DIVE_CAST_SEC;
                p.colorKind = 'lightning';
                p.castDmgMult = 1.2;
                p.stunOnHit = C.LINDVIOR_DIVE_STUN_SEC;
                p.stunKind = 'stun';
                p.followEnt = targetEnt;
                p.followLockAt = C.LINDVIOR_DIVE_FOLLOW_SEC;
                p.zones = [{ u: targetEnt.u, v: targetEnt.v, radius: C.LINDVIOR_DIVE_RADIUS, fxKey: 'fx_judgment', colorKind: 'lightning' }];
            } else {
                p.skn = '閃電風暴';
                p.dur = C.LINDVIOR_STORM_CAST_SEC;
                p.colorKind = 'lightning';
                var stormCnt = p.partBroken ? 3 : (p.enraged ? 5 : 4);
                p.zones = buildStormZones(targetEnt, stormCnt, C.LINDVIOR_STORM_RADIUS, 'fx_lightning_strike', 'lightning');
            }
        };

        BOSS_CAST_HANDLERS[C.VALAKAS_MOB_ID] = function (mob, targetEnt, p) {
            var vCycle = p.enraged ? C.VALAKAS_CYCLE_ENRAGED : C.VALAKAS_CYCLE;
            p.castKind = vCycle[mob.castCycle % vCycle.length];
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 4.4 : 5.2) * p.cdMult;
            if (p.castKind === 'flame_breath') {
                p.skn = '火焰噴吐';
                p.dur = C.VALAKAS_BREATH_CAST_SEC;
                p.colorKind = 'fire';
                p.castDmgMult = C.VALAKAS_BREATH_DMG_MULT;
                p.dotOnHit = 'burn';
                var breathAng = Math.atan2(targetEnt.v - mob.v, targetEnt.u - mob.u);
                var halfAng = p.partBroken ? C.VALAKAS_BREATH_BROKEN_HALF_ANGLE_RAD : C.VALAKAS_BREATH_HALF_ANGLE_RAD;
                p.zones = [{
                    u: mob.u, v: mob.v, radius: C.VALAKAS_BREATH_RADIUS,
                    shape: 'cone', coneAngleRad: breathAng, coneHalfAngleRad: halfAng,
                    fxKey: 'mob_巴拉卡斯_skfx', colorKind: 'fire'
                }];
            } else if (p.castKind === 'dragon_roar') {
                p.skn = '炎龍咆哮';
                p.dur = mob.difficultyTag === 'heroic' ? C.VALAKAS_ROAR_HEROIC_CAST_SEC : C.VALAKAS_ROAR_CAST_SEC;
                p.channel = true;
                p.colorKind = 'fire';
                p.castDmgMult = C.VALAKAS_ROAR_DMG_MULT;
                p.stunOnHit = C.VALAKAS_ROAR_STUN_SEC;
                p.stunKind = 'stun';
                p.zones = [{ u: mob.u, v: mob.v, radius: C.VALAKAS_ROAR_RADIUS, fxKey: 'fx_flame_quake', colorKind: 'fire' }];
            } else if (p.castKind === 'fire_prison') {
                p.skn = '火牢';
                p.dur = C.VALAKAS_FIRE_PRISON_CAST_SEC;
                p.colorKind = 'fire';
                p.castDmgMult = C.VALAKAS_FIRE_PRISON_DMG_MULT;
                p.dotOnHit = 'burn';
                var fpPick = pickRandomPartyTarget(mob, 11) || targetEnt;
                var fpu = fpPick.u, fpv = fpPick.v;
                if (dist2D(fpu, fpv, targetEnt.u, targetEnt.v) < 1.5) {
                    var fpAng = Math.atan2(targetEnt.v - mob.v, targetEnt.u - mob.u) + Math.PI * 0.5;
                    fpu = targetEnt.u + Math.cos(fpAng) * 2.5;
                    fpv = targetEnt.v + Math.sin(fpAng) * 2.5;
                }
                p.zones = [
                    { u: targetEnt.u, v: targetEnt.v, radius: C.VALAKAS_FIRE_PRISON_RADIUS, fxKey: 'fx_flame_quake', colorKind: 'fire' },
                    { u: fpu, v: fpv, radius: C.VALAKAS_FIRE_PRISON_RADIUS, fxKey: 'fx_flame_quake', colorKind: 'fire' }
                ];
            } else {
                p.skn = '流星雨';
                p.dur = C.VALAKAS_METEOR_CAST_SEC;
                p.colorKind = 'fire';
                p.dotOnHit = 'burn';
                p.zones = buildStormZones(targetEnt, p.enraged ? 5 : 3, C.VALAKAS_METEOR_RADIUS, 'fx_meteor', 'fire');
            }
        };

        // ── v5.0.0 傲慢之塔七巨頭表驅動招式策略 ──
        BOSS_CAST_HANDLERS['pride_phantom_boss'] = function (mob, targetEnt, p) {
            var k = mob.castCycle % 2 === 0 ? 'eye_beam' : 'illusion_mist';
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 4.2 : 5.0) * p.cdMult;
            if (k === 'eye_beam') {
                p.skn = '魔眼射線'; p.dur = 1.6; p.colorKind = 'lightning'; p.castDmgMult = 1.1;
                var rE = p.partBroken ? 2.4 : 3.1;
                p.zones = buildStormZones(targetEnt, 2, rE, 'fx_lightning_strike', 'lightning');
            } else {
                p.skn = '幻象迷霧'; p.dur = 2.3; p.channel = true; p.colorKind = 'cancel'; p.silenceOnHit = 3.0;
                p.zones = [{ u: mob.u, v: mob.v, radius: 5.5, fxKey: 'fx_thunder_storm', colorKind: 'cancel' }];
            }
        };

        BOSS_CAST_HANDLERS['pride_vampire_boss'] = function (mob, targetEnt, p) {
            var k = mob.castCycle % 2 === 0 ? 'blood_mist' : 'shadow_bind';
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 4.1 : 4.9) * p.cdMult;
            if (k === 'blood_mist') {
                p.skn = '血霧吸血'; p.dur = 1.65; p.colorKind = 'blood'; p.castDmgMult = p.partBroken ? 0.95 : 1.18; p.dotOnHit = 'poison'; p.vampHeal = true;
                p.zones = [{ u: targetEnt.u, v: targetEnt.v, radius: 3.4, fxKey: 'fx_earthquake', colorKind: 'blood' }];
            } else {
                p.skn = '暗影禁錮'; p.dur = 2.2; p.channel = true; p.colorKind = 'blood'; p.stunOnHit = 1.6; p.stunKind = 'stun';
                p.zones = [{ u: mob.u, v: mob.v, radius: 5.6, fxKey: 'fx_earthquake', colorKind: 'blood' }];
            }
        };

        BOSS_CAST_HANDLERS['pride_panther_boss'] = function (mob, targetEnt, p) {
            var k = mob.castCycle % 2 === 0 ? 'hell_pounce' : 'hell_roar';
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 3.9 : 4.7) * p.cdMult;
            if (k === 'hell_pounce') {
                p.skn = '烈焰猛撲'; p.dur = 1.45; p.colorKind = 'fire'; p.castDmgMult = 1.22; p.dotOnHit = 'burn';
                p.followEnt = targetEnt; p.followLockAt = 0.85;
                p.zones = [{ u: targetEnt.u, v: targetEnt.v, radius: 3.2, fxKey: 'fx_meteor', colorKind: 'fire' }];
            } else {
                p.skn = '煉獄咆哮'; p.dur = 2.2; p.channel = true; p.colorKind = 'fire'; p.stunOnHit = 1.5; p.stunKind = 'stun';
                p.zones = [{ u: mob.u, v: mob.v, radius: 5.8, fxKey: 'fx_meteor', colorKind: 'fire' }];
            }
        };

        BOSS_CAST_HANDLERS['pride_iris_boss'] = function (mob, targetEnt, p) {
            var k = mob.castCycle % 2 === 0 ? 'frost_storm' : 'cold_whip';
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 4.0 : 4.8) * p.cdMult;
            if (k === 'frost_storm') {
                p.skn = '冰晶風暴'; p.dur = 1.7; p.colorKind = 'water'; p.castDmgMult = 1.12;
                p.zones = buildStormZones(targetEnt, p.partBroken ? 2 : 3, 3.0, 'fx_lightning_strike', 'water');
            } else {
                p.skn = '冷酷鞭笞'; p.dur = 1.55; p.colorKind = 'water'; p.castDmgMult = 1.2; p.stunOnHit = 1.2; p.stunKind = 'stun';
                var iAng = Math.atan2(targetEnt.v - mob.v, targetEnt.u - mob.u);
                p.zones = [{ u: mob.u, v: mob.v, radius: 6.4, shape: 'cone', coneAngleRad: iAng, coneHalfAngleRad: 0.68, fxKey: 'fx_thunder_storm', colorKind: 'water' }];
            }
        };

        BOSS_CAST_HANDLERS['pride_vander_boss'] = function (mob, targetEnt, p) {
            var k = mob.castCycle % 2 === 0 ? 'dark_cleave' : 'death_roar';
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 4.0 : 4.8) * p.cdMult;
            if (k === 'dark_cleave') {
                p.skn = '闇黑十字斬'; p.dur = 1.65; p.colorKind = 'fire'; p.castDmgMult = 1.28;
                var vAng = Math.atan2(targetEnt.v - mob.v, targetEnt.u - mob.u);
                var vHalf = p.partBroken ? 0.52 : 0.72;
                p.zones = [{ u: mob.u, v: mob.v, radius: 6.8, shape: 'cone', coneAngleRad: vAng, coneHalfAngleRad: vHalf, fxKey: 'fx_earthquake', colorKind: 'fire' }];
            } else {
                p.skn = '死亡咆哮'; p.dur = 2.15; p.channel = true; p.colorKind = 'blood'; p.stunOnHit = 1.8; p.stunKind = 'stun';
                p.zones = [{ u: mob.u, v: mob.v, radius: 6.2, fxKey: 'fx_earthquake', colorKind: 'blood' }];
            }
        };

        BOSS_CAST_HANDLERS['pride_lich_boss'] = function (mob, targetEnt, p) {
            var k = mob.castCycle % 2 === 0 ? 'soul_storm' : 'death_wither';
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 4.1 : 4.9) * p.cdMult;
            if (k === 'soul_storm') {
                p.skn = '靈魂風暴'; p.dur = 1.75; p.colorKind = 'lightning'; p.castDmgMult = 1.15;
                p.zones = buildStormZones(targetEnt, p.partBroken ? 3 : 4, 3.0, 'fx_thunder_storm', 'lightning');
            } else {
                p.skn = '死亡凋零'; p.dur = 2.0; p.colorKind = 'poison'; p.castDmgMult = 1.25; p.dotOnHit = 'poison';
                p.zones = [{ u: mob.u, v: mob.v, radius: 7.8, shape: 'ring', innerRadius: 2.9, fxKey: 'fx_poison_storm', colorKind: 'poison' }];
            }
        };

        BOSS_CAST_HANDLERS['pride_reaper_boss'] = function (mob, targetEnt, p) {
            var cyc = ['reaper_scythe', 'soul_harvest', 'despair_judgment'];
            var k = cyc[mob.castCycle % cyc.length];
            mob.castCycle += 1;
            mob.castCd = (p.enraged ? 4.0 : 4.8) * p.cdMult;
            if (k === 'reaper_scythe') {
                p.skn = '死神鐮斬'; p.dur = 1.65; p.colorKind = 'blood'; p.castDmgMult = 1.32; p.dotOnHit = 'burn';
                var rAng = Math.atan2(targetEnt.v - mob.v, targetEnt.u - mob.u);
                var rHalf = p.partBroken ? 0.49 : 0.73;
                p.zones = [{ u: mob.u, v: mob.v, radius: 7.4, shape: 'cone', coneAngleRad: rAng, coneHalfAngleRad: rHalf, fxKey: 'fx_earthquake', colorKind: 'blood' }];
            } else if (k === 'soul_harvest') {
                p.skn = '靈魂收割'; p.dur = 1.95; p.colorKind = 'blood'; p.castDmgMult = 1.28; p.dotOnHit = 'poison';
                p.zones = [{ u: mob.u, v: mob.v, radius: 8.2, shape: 'ring', innerRadius: 3.0, fxKey: 'fx_thunder_storm', colorKind: 'blood' }];
            } else {
                p.skn = '絕望審判'; p.dur = 2.3; p.channel = true; p.colorKind = 'cancel'; p.castDmgMult = 1.35; p.stunOnHit = 1.8; p.stunKind = 'stun';
                p.zones = [{ u: mob.u, v: mob.v, radius: 6.8, fxKey: 'fx_judgment', colorKind: 'cancel' }];
            }
        };

        BOSS_CAST_HANDLERS[C.GILTAS_MOB_ID] = function (mob, targetEnt, p) {
            var gCycle = p.enraged ? C.GILTAS_CYCLE_ENRAGED : C.GILTAS_CYCLE;
            p.castKind = gCycle[mob.castCycle % gCycle.length];
            mob.castCycle += 1;
            if (p.castKind === 'reflect_wall') {
                if (!mob.reflectWall && state.simTimeSec >= mob.reflectWallReadyAt) {
                    startReflectWall(mob);
                    return 'handled';
                }
                p.castKind = 'meteor';
            }
            mob.castCd = (p.enraged ? 4.6 : 5.4) * p.cdMult;
            if (p.castKind === 'sandstorm') {
                p.skn = '沙塵暴';
                p.dur = C.GILTAS_SAND_CAST_SEC;
                p.colorKind = 'sand';
                p.castDmgMult = C.GILTAS_SAND_DMG_MULT;
                p.silenceOnHit = C.GILTAS_SILENCE_SEC;
                p.zones = [{ u: targetEnt.u, v: targetEnt.v, radius: C.GILTAS_SAND_RADIUS, fxKey: 'fx_tornado', colorKind: p.colorKind }];
            } else if (p.castKind === 'poison_storm') {
                p.skn = '毒氣風暴';
                p.dur = C.GILTAS_POISON_CAST_SEC;
                p.colorKind = 'poison';
                p.castDmgMult = C.GILTAS_POISON_DMG_MULT;
                p.dotOnHit = 'poison';
                var pPick = pickRandomPartyTarget(mob, 11) || targetEnt;
                var pu = pPick.u, pv = pPick.v;
                if (dist2D(pu, pv, targetEnt.u, targetEnt.v) < 1.5) {
                    var pAng = Math.atan2(targetEnt.v - mob.v, targetEnt.u - mob.u);
                    pu = targetEnt.u + Math.cos(pAng) * 2.6;
                    pv = targetEnt.v + Math.sin(pAng) * 2.6;
                }
                p.zones = [
                    { u: targetEnt.u, v: targetEnt.v, radius: C.GILTAS_POISON_RADIUS, fxKey: 'fx_poison_storm', colorKind: p.colorKind },
                    { u: pu, v: pv, radius: C.GILTAS_POISON_RADIUS, fxKey: 'fx_poison_storm', colorKind: p.colorKind }
                ];
            } else {
                p.skn = '岩漿流星雨';
                p.dur = C.GILTAS_METEOR_CAST_SEC;
                p.dotOnHit = 'burn';
                p.zones = buildStormZones(targetEnt, p.enraged ? 5 : 3, C.GILTAS_METEOR_RADIUS, 'fx_meteor', 'fire');
            }
        };

        BOSS_CAST_HANDLERS.dk = function (mob, targetEnt, p) {
            if (p.enraged && !mob.summonedAdds) {
                spawnBossAddGuards(mob);
            }
            var dkCycle = mob.castCycle % 2;
            mob.castCycle += 1;
            if (dkCycle === 1) {
                p.skn = '吸血鬼之吻';
                p.dur = 1.15;
                p.vampHeal = true;
                p.colorKind = 'vamp';
                mob.castCd = 6.2 * p.cdMult;
                p.zones = [{ u: targetEnt.u, v: targetEnt.v, radius: 2.2, fxKey: 'fx_hell_fang', colorKind: p.colorKind }];
            } else {
                p.skn = '熾焰地裂斬';
                p.dur = 1.35;
                p.colorKind = 'fire';
                mob.castCd = (p.enraged ? 4.2 : 5.8) * p.cdMult;
                p.zones = [{ u: targetEnt.u, v: targetEnt.v, radius: 3.0 * (p.partBroken ? C.DK_BROKEN_QUAKE_RADIUS_MULT : 1), fxKey: 'fx_flame_quake', colorKind: p.colorKind }];
            }
        };

        BOSS_CAST_HANDLERS.kurt = function (mob, targetEnt, p) {
            var kCycle = mob.castCycle % 3;
            mob.castCycle += 1;
            if (kCycle === 2) {
                mob.guardUntil = state.simTimeSec + C.KURT_STANCE_SEC;
                mob.castCd = 5.0 * p.cdMult;
                emit({ type: 'boss_stance_start', mobUid: mob.uid, mobName: mob.name, duration: C.KURT_STANCE_SEC, u: mob.u, v: mob.v });
                return 'handled';
            }
            var dToTgt = dist2D(mob.u, mob.v, targetEnt.u, targetEnt.v);
            if (kCycle === 0 && dToTgt <= C.KURT_BASH_RANGE) {
                p.skn = p.partBroken ? '重擊' : '盾擊';
                p.dur = 0.8;
                p.colorKind = 'shield';
                p.stunOnHit = p.partBroken ? 0 : C.KURT_BASH_STUN_SEC;
                p.stunKind = 'stun';
                p.castDmgMult = C.KURT_BASH_DMG_MULT;
                mob.castCd = 4.5 * p.cdMult;
                p.zones = [{ u: targetEnt.u, v: targetEnt.v, radius: C.KURT_BASH_RADIUS, fxKey: p.partBroken ? 'fx_earthquake' : 'fx_stun', colorKind: 'shield' }];
            } else if (p.enraged && (mob.judgmentToggle = !mob.judgmentToggle)) {
                var jPick = pickRandomPartyTarget(mob, 11) || targetEnt;
                p.skn = '審判落雷';
                p.dur = C.KURT_JUDGMENT_DUR;
                p.colorKind = 'lightning';
                p.stunOnHit = C.KURT_JUDGMENT_PARALYZE_SEC;
                p.stunKind = 'paralyze';
                p.castDmgMult = C.KURT_JUDGMENT_DMG_MULT;
                p.followEnt = jPick;
                p.followLockAt = C.KURT_JUDGMENT_FOLLOW_SEC;
                mob.castCd = 4.0 * p.cdMult;
                p.zones = [{ u: jPick.u, v: jPick.v, radius: C.KURT_JUDGMENT_RADIUS, fxKey: 'fx_judgment', colorKind: 'lightning' }];
            } else {
                var lPick = pickRandomPartyTarget(mob, 11) || targetEnt;
                p.skn = '極道落雷';
                p.dur = 1.2;
                p.colorKind = 'lightning';
                mob.castCd = (p.enraged ? 4.0 : 5.0) * p.cdMult;
                p.zones = [{ u: lPick.u, v: lPick.v, radius: 1.85, fxKey: 'fx_lightning_strike', colorKind: 'lightning' }];
            }
        };

        BOSS_CAST_HANDLERS.elder = function (mob, targetEnt, p) {
            p.colorKind = 'lightning';
            if (p.enraged && !mob.summonedAdds) {
                spawnElderPhantoms(mob);
            }
            var elCycle = mob.castCycle % 3;
            mob.castCycle += 1;
            if (elCycle === 2) {
                p.skn = '雷電能量';
                p.dur = mob.difficultyTag === 'heroic' ? 2.0 : 2.4;
                p.channel = true;
                if (p.partBroken) p.extraCastSec = C.ELDER_BROKEN_CHANNEL_EXTRA_SEC;
                p.castDmgMult = C.ELDER_CHANNEL_DMG_MULT;
                mob.castCd = 5.6 * p.cdMult;
                p.zones = [{ u: mob.u, v: mob.v, radius: C.ELDER_CHANNEL_RADIUS, fxKey: 'fx_thunder_storm', colorKind: 'lightning' }];
            } else {
                p.skn = '極道落雷';
                p.dur = 1.2;
                mob.castCd = (p.enraged ? 4.2 : 5.0) * p.cdMult;
                p.zones = [{ u: targetEnt.u, v: targetEnt.v, radius: 1.85, fxKey: 'fx_lightning_strike', colorKind: 'lightning' }];
            }
        };

        BOSS_CAST_HANDLERS.blackelder = function (mob, targetEnt, p, forcedStormWave) {
            var map = getMap();
            p.colorKind = 'lightning';
            if (forcedStormWave || (p.enraged && mob.castCycle % 2 === 0)) {
                p.skn = '雷霆風暴';
                p.dur = 1.4;
                if (!forcedStormWave) {
                    mob.castCycle += 1;
                    mob.waveQueue = p.partBroken ? 1 : 2;
                    mob.waveDelayTimer = 1.9;
                    mob.castCd = 6.4 * p.cdMult;
                }
                p.zones = buildStormZones(targetEnt, 4, 2.0, 'fx_thunder_storm', 'lightning');
            } else {
                var beCycle = mob.castCycle % 2;
                mob.castCycle += 1;
                if (beCycle === 0) {
                    p.skn = '極道落雷';
                    p.dur = 1.25;
                    mob.castCd = (p.enraged ? 4.4 : 5.6) * p.cdMult;
                    p.zones = [{ u: player.u, v: player.v, radius: 1.85, fxKey: 'fx_lightning_strike', colorKind: 'lightning' }];
                    var aliveComps = state.companions.filter(function (c) {
                        return c.state !== C.COMPANION_STATES.DOWNED && !isInSafeZone(c.u, c.v) && dist2D(c.u, c.v, mob.u, mob.v) <= 10.5;
                    });
                    if (aliveComps.length > 0) {
                        var picked = aliveComps[Math.floor(rng() * aliveComps.length)];
                        p.zones.push({ u: picked.u, v: picked.v, radius: 1.85, fxKey: 'fx_lightning_strike', colorKind: 'lightning' });
                    } else {
                        var altU = targetEnt.u + 2.2, altV = targetEnt.v + 0.6;
                        if (map && !canWalkPoint(altU, altV)) { altU = mob.u; altV = mob.v; }
                        p.zones.push({ u: altU, v: altV, radius: 1.85, fxKey: 'fx_lightning_strike', colorKind: 'lightning' });
                    }
                } else {
                    p.skn = '龍捲風';
                    p.dur = 1.25;
                    mob.castCd = 5.4 * p.cdMult;
                    p.zones = [{ u: targetEnt.u, v: targetEnt.v, radius: 2.3, fxKey: 'fx_tornado', colorKind: 'lightning' }];
                }
            }
        };

        function defaultBaphometCast(mob, targetEnt, p) {
            p.skn = p.enraged ? '震裂術' : '地裂術';
            var radB = (p.enraged ? 3.4 : 2.4) * (p.partBroken ? C.BAPHOMET_BROKEN_RADIUS_MULT : 1);
            var fxB = p.enraged ? 'fx_quake_burst' : 'fx_earthquake';
            mob.castCd = (p.enraged ? 3.8 : 6.0) * p.cdMult;
            p.zones = [{ u: targetEnt.u, v: targetEnt.v, radius: radB, fxKey: fxB, colorKind: 'fire' }];
        }
        BOSS_CAST_HANDLERS.baphomet = defaultBaphometCast;
        // v5.9.0 肯特守城戰第 3 波敵將【暗殺軍王史雷佛】：可斷招蓄力暗影絕命陣（2.1s）
        BOSS_CAST_HANDLERS.siege_slayer_king = function (mob, targetEnt, p) {
            p.skn = p.enraged ? '軍王暗影絕命陣' : '暗殺血刃風暴';
            p.dur = p.enraged ? 1.9 : 2.2;
            p.colorKind = 'fire';
            p.castDmgMult = p.enraged ? 1.25 : 1.0;
            mob.castCd = (p.enraged ? 5.2 : 7.0) * p.cdMult;
            p.zones = buildStormZones(targetEnt, p.enraged ? 3 : 2, 2.3, 'fx_quake_burst', 'fire');
        };

        function startBossCast(mob, targetEnt, forcedStormWave) {
            if (!mob || !targetEnt) return false;
            if (!forcedStormWave && canMassCancel(mob)) return startMassCancel(mob);
            var enraged = mob.hp <= mob.maxHp * 0.5;
            var p = {
                enraged: enraged,
                cdMult: mob.cdMult || 1,
                skn: enraged ? '震裂術' : '地裂術',
                dur: 1.35,
                zones: [],
                colorKind: 'fire',
                vampHeal: false,
                channel: false,
                castDmgMult: 1,
                stunOnHit: 0,
                stunKind: 'stun',
                followEnt: null,
                followLockAt: 0,
                castKind: null,
                dotOnHit: null,
                silenceOnHit: 0,
                partBroken: isPartBroken(mob),
                extraCastSec: 0
            };

            var handler = BOSS_CAST_HANDLERS[mob.mobId] || defaultBaphometCast;
            if (handler(mob, targetEnt, p, forcedStormWave) === 'handled') return true;

            var baseDur = p.dur;
            var dur = scaleCastSec(mob, p.dur) + p.extraCastSec;
            var followLockAt = p.followLockAt;
            if (followLockAt > 0) followLockAt -= baseDur - dur;

            var mainZ = p.zones[0] || { u: targetEnt.u, v: targetEnt.v, radius: 2.4, fxKey: 'fx_earthquake', colorKind: p.colorKind };
            mob.castState = {
                skn: p.skn,
                castU: mainZ.u,
                castV: mainZ.v,
                radius: mainZ.radius,
                fxKey: mainZ.fxKey,
                colorKind: p.colorKind,
                vampHeal: p.vampHeal,
                channel: p.channel,
                dmgMult: p.castDmgMult,
                stunOnHit: p.stunOnHit,
                stunKind: p.stunKind,
                castKind: p.castKind,
                dotOnHit: p.dotOnHit,
                silenceOnHit: p.silenceOnHit,
                followEnt: p.followEnt,
                followLockAt: followLockAt,
                targetedPlayer: targetEnt === player,
                zones: p.zones,
                elapsed: 0,
                duration: dur,
                enraged: enraged
            };
            if (iso && iso.gridVecToDir8) mob.dir8 = iso.gridVecToDir8(mainZ.u - mob.u, mainZ.v - mob.v);
            emit({
                type: 'boss_cast_start',
                mobUid: mob.uid,
                mobName: mob.name,
                skn: p.skn,
                u: mob.u,
                v: mob.v,
                castU: mainZ.u,
                castV: mainZ.v,
                radius: mainZ.radius,
                zones: p.zones,
                colorKind: p.colorKind,
                duration: dur,
                castKind: p.castKind,
                channel: p.channel,
                followUid: p.followEnt ? (p.followEnt === player ? 'player' : p.followEnt.uid) : null,
                followName: p.followEnt ? (p.followEnt === player ? (player.name || '主角') : p.followEnt.name) : null,
                enraged: enraged
            });
            return true;
        }

        // 紅圈原始傷害：有 DB 招式基準時 ±15% 浮動，否則沿用練習版／召喚物的固定區間
        function rollBossCastDmg(mob, castDmgMult) {
            var isTrueForm = mob.difficultyTag === 'authentic' || mob.difficultyTag === 'heroic';
            var hallApi = getBossHallApi();
            var spec = (hallApi && hallApi.BOSS_CATALOG)
                ? (hallApi.BOSS_CATALOG[mob.bossId] || hallApi.BOSS_CATALOG[mob.mobId])
                : null;
            var catalogBase = (spec && Number(spec.castBaseDmg) > 0) ? Number(spec.castBaseDmg) : 0;
            var base = mob.castBaseDmg > 0 ? mob.castBaseDmg : (isTrueForm ? (catalogBase || C.BOSS_CAST_BASE_DMG[mob.mobId] || 0) : 0);
            var roll = base > 0
                ? base * (0.85 + rng() * 0.3)
                : (isTrueForm ? rollRange(rng, 110, 195) : rollRange(rng, 32, 58));
            if (mob.difficultyTag === 'heroic') roll *= C.HEROIC_CAST_MULT;
            return Math.max(1, Math.round(roll * (mob.castDmgScale || 1) * (castDmgMult || 1) * partCastDmgMult(mob)));
        }

        return {
            BOSS_CAST_HANDLERS: BOSS_CAST_HANDLERS,
            spawnFafurionHealOrbs: spawnFafurionHealOrbs,
            spawnElderPhantoms: spawnElderPhantoms,
            startPhantomCast: startPhantomCast,
            spawnBossAddGuards: spawnBossAddGuards,
            buildStormZones: buildStormZones,
            canMassCancel: canMassCancel,
            scaleCastSec: scaleCastSec,
            startMassCancel: startMassCancel,
            startReflectWall: startReflectWall,
            resolveReflectWall: resolveReflectWall,
            getBossReflectWall: getBossReflectWall,
            getAilmentSecs: getAilmentSecs,
            emitShieldAbsorb: emitShieldAbsorb,
            resolveMassCancel: resolveMassCancel,
            startBossCast: startBossCast,
            rollBossCastDmg: rollBossCastDmg
        };
    }

    return {
        createBossAi: createBossAi
    };
});
