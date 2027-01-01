/**
 * rpg/rpg-scene-data.js — 2D 斜角 RPG 純資料表、角色／同伴預設與精靈規格工具
 *
 * 由 rpg/rpg-scene.js 抽離（零行為變更），提供 window.MOD_RPG_DATA 供各場景子模組共用。
 */
(function (root) {
    'use strict';

    var BUNDLES = root.MOD_RPG_BUNDLES || {
        dkSpec: { idle: 6, walk: 4, atk: 6, sk: 7, hurt: 2, death: 5, deathBundle: 'zoneBoss' }
    };

    function isTypingElement(el) {
        if (!el) return false;
        var tag = el.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable;
    }

    function createIsoTilePolygon(cx, cy, W, H) {
        return [
            { x: cx, y: cy - H / 2 },
            { x: cx + W / 2, y: cy },
            { x: cx, y: cy + H / 2 },
            { x: cx - W / 2, y: cy }
        ];
    }

    function drawDiamond(gfx, cx, cy, W, H, fillColor, fillAlpha, lineColor, lineAlpha) {
        var pts = createIsoTilePolygon(cx, cy, W, H);
        if (fillColor !== null && fillColor !== undefined) {
            gfx.fillStyle(fillColor, fillAlpha !== undefined ? fillAlpha : 1);
            gfx.beginPath();
            gfx.moveTo(pts[0].x, pts[0].y);
            gfx.lineTo(pts[1].x, pts[1].y);
            gfx.lineTo(pts[2].x, pts[2].y);
            gfx.lineTo(pts[3].x, pts[3].y);
            gfx.closePath();
            gfx.fillPath();
        }
        if (lineColor !== null && lineColor !== undefined) {
            gfx.lineStyle(1, lineColor, lineAlpha !== undefined ? lineAlpha : 0.4);
            gfx.beginPath();
            gfx.moveTo(pts[0].x, pts[0].y);
            gfx.lineTo(pts[1].x, pts[1].y);
            gfx.lineTo(pts[2].x, pts[2].y);
            gfx.lineTo(pts[3].x, pts[3].y);
            gfx.closePath();
            gfx.strokePath();
        }
    }

    function readSandboxPlayerPreset(powerTierId) {
        try {
            if (typeof player !== 'undefined' && player && player.cls) {
                var d = player.d || {};
                var eqWpn = (player.eq && player.eq.wpn) ? player.eq.wpn : null;
                var wpnDef = (eqWpn && typeof DB !== 'undefined' && DB.items) ? DB.items[eqWpn.id] : null;
                var isRanged = !!(wpnDef && (wpnDef.ranged || wpnDef.isBow));
                var isQigu = !!(wpnDef && wpnDef.qigu);
                var qiguIgnoreMr = !!(player.mastery === 'i_qigu');
                var isMageWand = !!(player.cls === 'mage' && !isRanged);
                var arrowDef = (isRanged && player.eq && player.eq.arrow && typeof DB !== 'undefined' && DB.items) ? DB.items[player.eq.arrow.id] : null;
                var wpnKey = 'sword1';
                try {
                    if (typeof _classAnimWpnKey === 'function' && typeof CLASS_ANIM_SETS !== 'undefined' && CLASS_ANIM_SETS[player.avatar]) {
                        wpnKey = _classAnimWpnKey(player, CLASS_ANIM_SETS[player.avatar]) || 'sword1';
                    }
                } catch (e2) {}
                var morphName = null;
                try {
                    if (typeof _actorMorphName === 'function') morphName = _actorMorphName(player) || null;
                } catch (e3) {}

                var wpnEnMult = 1;
                try { if (typeof wpnEnFinalMult === 'function') wpnEnMult = Math.max(1, Number(wpnEnFinalMult(eqWpn)) || 1); } catch (eWpnM) {}
                var finalMult = 1;
                try { if (typeof rlFuryMult === 'function') finalMult = Math.max(0.5, Number(rlFuryMult()) || 1); } catch (eFl) {}

                var wpnEle = '';
                try {
                    var aff = (eqWpn && eqWpn.attr && typeof getAttrAffix === 'function') ? getAttrAffix(eqWpn.attr) : null;
                    wpnEle = aff ? (aff.ele || '') : (wpnDef && wpnDef.ele ? wpnDef.ele : '');
                } catch (eEle) {}

                var offhandRatio = 0;
                try {
                    if (player.eq && player.eq.offwpn && d.aspd > 0 && d.aspdOff > 0) {
                        offhandRatio = Math.max(0.1, Math.min(1.0, d.aspd / d.aspdOff));
                    }
                } catch (eOff) {}

                var dmgReduceMult = 1;
                try {
                    var pb = player.buffs || {};
                    // v4.1 V2：sk_holy_barrier（聖結界）改由 2D 殿堂限時主動護盾 [E] 觸發，不再進場寫死整場常駐減傷
                    if (pb.sk_set_dragonscion > 0) dmgReduceMult *= 0.85;
                    if (player._setFury5 && typeof furyRageRatio === 'function') dmgReduceMult *= Math.max(0.85, 1 - furyRageRatio());
                    if (player._antHelperDr > 0) dmgReduceMult *= Math.max(0.8, 1 - player._antHelperDr / 100);
                } catch (eDr) {}

                // 真實背包藥水與放置版自動喝水門檻
                var setPotSel = typeof document !== 'undefined' ? document.getElementById('set-pot') : null;
                var setPotThrEl = typeof document !== 'undefined' ? document.getElementById('set-hp-pot') : null;
                var invList = Array.isArray(player.inv) ? player.inv : [];
                var countInv = function (pid) {
                    var sum = 0;
                    for (var ii = 0; ii < invList.length; ii++) {
                        if (invList[ii] && invList[ii].id === pid) sum += Math.max(0, Math.floor(Number(invList[ii].cnt != null ? invList[ii].cnt : invList[ii].qty) || 1));
                    }
                    return sum;
                };
                var potId = (setPotSel && setPotSel.value) ? setPotSel.value : '';
                if (!potId || countInv(potId) <= 0) {
                    var potOrder = ['potion_ult', 'potion_strong', 'potion_heal'];
                    for (var pi = 0; pi < potOrder.length; pi++) {
                        if (countInv(potOrder[pi]) > 0) { potId = potOrder[pi]; break; }
                    }
                    if (!potId) potId = (setPotSel && setPotSel.value) ? setPotSel.value : 'potion_heal';
                }
                var potCount = countInv(potId);
                var totalPotCount = countInv('potion_ult') + countInv('potion_strong') + countInv('potion_heal');
                var potDef = (typeof DB !== 'undefined' && DB.items) ? DB.items[potId] : null;
                var potBase = potDef ? (potDef.val || ((potDef.valMin + potDef.valMax) / 2) || 25) : 25;
                var potHealBonusPct = 0;
                try {
                    if (typeof getConPotionPct === 'function') potHealBonusPct += getConPotionPct(d.con || 10);
                    if (typeof dollFieldVal === 'function') potHealBonusPct += dollFieldVal('potionBonus');
                    if (typeof playerEquipPotionBonusPct === 'function') potHealBonusPct += playerEquipPotionBonusPct();
                    potHealBonusPct += (player._miscPotionBonus || 0);
                } catch (ePb) {}
                var potHealAmt = Math.max(25, Math.floor(potBase * (1 + potHealBonusPct / 100)));
                try {
                    if (typeof hasMastery === 'function') {
                        if (hasMastery('k_survive')) potHealAmt = Math.floor(potHealAmt * 1.25);
                        if (hasMastery('k_dragonblood')) potHealAmt = Math.floor(potHealAmt * 1.15);
                    }
                } catch (ePm) {}
                var rawThr = setPotThrEl ? parseInt(setPotThrEl.value, 10) : NaN;
                var autoPotPct = (Number.isFinite(rawThr) && rawThr > 0) ? Math.min(95, rawThr) : 70;

                var pbLive = player.buffs || {};
                var liveBuffFlags = {
                    braveChance: (pbLive.sk_royal_bravewill > 0) ? 0.15 : 0,
                    braveMult: 1.5,
                    doubleChance: (pbLive.sk_dark_double > 0) ? 0.25 : 0,
                    flameSoulMax: !!(pbLive.sk_elf_flamesoul > 0),
                    preciseShot: !!(pbLive.sk_elf_preciseshot > 0),
                    outlawFloor: !!(pbLive.sk_warrior_outlaw > 0)
                };

                var dmgS = (wpnDef && wpnDef.dmgS ? wpnDef.dmgS : 10) + (arrowDef && arrowDef.dmgS ? arrowDef.dmgS : 0);
                var dmgL = (wpnDef && wpnDef.dmgL ? wpnDef.dmgL : 9) + (arrowDef && arrowDef.dmgL ? arrowDef.dmgL : 0);
                var atkItv = (d.aspd && d.aspd > 0) ? Math.max(0.18, Math.min(1.5, d.aspd)) : 0.65;
                var learnedSkills = [];
                try {
                    if (Array.isArray(player.skills)) {
                        for (var ski = 0; ski < player.skills.length; ski++) {
                            if (player.skills[ski]) learnedSkills.push(player.skills[ski]);
                        }
                    } else if (player.skills && typeof player.skills === 'object') {
                        Object.keys(player.skills).forEach(function (skk) { if (player.skills[skk]) learnedSkills.push(skk); });
                    }
                    ['sk_holy_barrier', 'sk_counter_barrier', 'sk_abs_barrier'].forEach(function (bsk) {
                        if (pbLive[bsk] > 0 && learnedSkills.indexOf(bsk) === -1) learnedSkills.push(bsk);
                    });
                } catch (eSk) {}
                var teleScrollCount = countInv('scroll_teleport');

                return {
                    hasLivePlayer: true,
                    name: player.name || '冒險者',
                    avatar: player.avatar || '王子',
                    cls: player.cls || 'royal',
                    mastery: player.mastery || '',
                    wpnKey: wpnKey,
                    morph: morphName,
                    lv: Math.max(1, Math.floor(Number(player.lv) || 10)),
                    exp: Math.max(0, Math.floor(Number(player.exp) || 0)),
                    gold: Math.max(0, Math.floor(Number(player.gold != null ? player.gold : 1000) || 0)),
                    mhp: Math.max(180, Math.floor(Number(player.mhp) || 260)),
                    mmp: Math.max(80, Math.floor(Number(player.mmp) || 95)),
                    ac: d.ac != null ? Math.floor(d.ac) : 4,
                    dr: Math.floor(d.dr || 2),
                    mr: Math.floor(d.mr || 10),
                    er: Math.floor(d.er || 0),
                    resFire: Math.floor(d.resFire || 0),
                    resWater: Math.floor(d.resWater || 0),
                    resEarth: Math.floor(d.resEarth || 0),
                    resWind: Math.floor(d.resWind || 0),
                    resNone: Math.floor(d.resNone || 0),
                    hpRegen: Math.max(3, Math.floor(d.hpR || 3)),
                    mpRegen: Math.max(2, Math.floor(d.mpR || 2)),
                    isRanged: isRanged,
                    isQigu: isQigu,
                    qiguIgnoreMr: qiguIgnoreMr,
                    isMageWand: isMageWand,
                    meleeDmg: d.meleeDmg != null ? Math.floor(d.meleeDmg) : 8,
                    meleeHit: d.meleeHit != null ? Math.floor(d.meleeHit) : 10,
                    meleeCrit: d.meleeCrit != null ? d.meleeCrit : 8,
                    meleeCritDmg: d.meleeCritDmg != null ? d.meleeCritDmg : 50,
                    rangedDmg: d.rangedDmg != null ? Math.floor(d.rangedDmg) : null,
                    rangedHit: d.rangedHit != null ? Math.floor(d.rangedHit) : null,
                    rangedCrit: d.rangedCrit != null ? d.rangedCrit : null,
                    rangedCritDmg: d.rangedCritDmg != null ? d.rangedCritDmg : null,
                    extraHit: Math.floor(d.extraHit || 0),
                    extraDmg: Math.floor(d.extraDmg || 2),
                    int: Math.floor(d.int || 14),
                    itemSp: Math.floor(d.itemSp != null ? d.itemSp : (d.extraMp || 0)),
                    magicDmg: Math.floor(d.magicDmg || 0),
                    magicCrit: d.magicCrit || 0,
                    magicCritDmg: d.magicCritDmg || 50,
                    wpnDmgS: dmgS,
                    wpnDmgL: dmgL,
                    wpnEnMult: wpnEnMult,
                    finalDmgMult: finalMult,
                    wpnEle: wpnEle,
                    unBonus: !!((wpnDef && wpnDef.unBonus) || (arrowDef && arrowDef.unBonus)),
                    isDualBlade: !!(wpnDef && typeof getWeaponTags === 'function' && getWeaponTags(eqWpn.id).includes('雙刀')),
                    isClaw: !!(wpnDef && typeof getWeaponTags === 'function' && getWeaponTags(eqWpn.id).includes('鋼爪')),
                    isCrush: !!(wpnDef && wpnDef.eff === 'crush'),
                    equipExtraAtk: Math.floor(d.equipExtraAtk || 0),
                    offhandRatio: offhandRatio,
                    dmgReduceMult: dmgReduceMult,
                    liveBuffFlags: liveBuffFlags,
                    learnedSkills: learnedSkills,
                    teleportScrolls: teleScrollCount,
                    potions: potCount > 0 ? potCount : totalPotCount,
                    potId: potId,
                    potName: potDef ? potDef.n : '紅色藥水',
                    potHealAmount: potHealAmt,
                    potCdSec: 1.0,
                    autoPotPct: autoPotPct,
                    attackRange: isRanged ? 5.5 : (isMageWand ? 4.8 : 1.65),
                    attackIntervalSec: atkItv
                };
            }
        } catch (e) {}
        if (root.MOD_BOSS_HALL && typeof root.MOD_BOSS_HALL.buildSandboxHeroPreset === 'function') {
            return root.MOD_BOSS_HALL.buildSandboxHeroPreset(powerTierId || 'lv55');
        }
        return {
            powerTier: 'lv55', name: '亞丁王族', avatar: '王子', cls: 'royal', mastery: '', wpnKey: 'sword1', morph: null,
            lv: 55, mhp: 1280, mmp: 380, ac: -54, dr: 14, mr: 55, meleeDmg: 46, meleeHit: 62, extraDmg: 10, meleeCrit: 16,
            int: 22, wpnDmgS: 20, wpnDmgL: 20, potions: 99, attackIntervalSec: 0.48
        };
    }

    // 沙盒離線試玩快速編隊預設（無存檔隊伍時預設為 royal_duo，依角色等級等比強化）
    var COMPANION_PRESET_ORDER = ['royal_duo', 'royal_squad', 'summon_pack', 'solo'];
    var COMPANION_PRESET_LABELS = {
        live_party: '正式存檔隊伍',
        royal_duo: '隊伍：血盟騎士+杜賓狗',
        royal_squad: '隊伍：血盟滿編小隊(4)',
        summon_pack: '隊伍：魔熊召喚隊(3)',
        solo: '隊伍：單人獨行'
    };
    var TACTIC_MODE_LABELS = {
        assist: '圍攻',
        guard: '護衛',
        hold: '待命'
    };

    function buildPresetCompanions(presetId, baseLv) {
        var lv = Math.max(10, Number(baseLv) || 55);
        var scale = Math.max(1, lv / 12);
        var tankHp = Math.round(180 + lv * 18);
        var dpsHp = Math.round(140 + lv * 14);
        var petHp = Math.round(130 + lv * 13);
        var acFront = Math.round(8 - lv * 0.9);
        var acBack = Math.round(10 - lv * 0.72);
        var drFront = Math.max(2, Math.round(lv * 0.2));
        var drBack = Math.max(1, Math.round(lv * 0.12));
        var mrBase = Math.round(10 + lv * 0.75);
        var hitBase = Math.round(8 + lv * 0.95);
        var dmgFront = Math.round(6 + lv * 0.55);
        var dmgBack = Math.round(5 + lv * 0.48);
        var wpnDice = Math.min(24, Math.max(9, Math.round(7 + scale * 2.4)));
        if (presetId === 'royal_duo') {
            return [
                { uid: 'preset_knight_1', kind: 'merc', name: '血盟騎士', cls: '騎士', form: '男騎士', formType: 'class', wpnKey: 'sword1', attackKind: 'melee', lv: lv, hp: tankHp, mhp: tankHp, ac: acFront, dr: drFront, mr: mrBase, meleeHit: hitBase, meleeDmg: dmgFront, wpnDmgS: wpnDice, wpnDmgL: wpnDice, aggroWeight: 4 },
                { uid: 'preset_dog_1', kind: 'pet', name: '杜賓狗', cls: '', form: '杜賓狗', formType: 'anim', attackKind: 'melee', lv: Math.max(8, lv - 1), hp: petHp, mhp: petHp, ac: acBack, dr: drBack, mr: mrBase, meleeHit: hitBase - 2, meleeDmg: dmgBack, wpnDmgS: wpnDice - 2, wpnDmgL: wpnDice - 2, atkSpd: 0.72, speed: 4.8, aggroWeight: 4 }
            ];
        }
        if (presetId === 'royal_squad') {
            return [
                { uid: 'preset_knight_1', kind: 'merc', name: '血盟騎士', cls: '騎士', form: '男騎士', formType: 'class', wpnKey: 'sword1', attackKind: 'melee', lv: lv, hp: tankHp, mhp: tankHp, ac: acFront, dr: drFront, mr: mrBase, meleeHit: hitBase, meleeDmg: dmgFront, wpnDmgS: wpnDice, wpnDmgL: wpnDice, aggroWeight: 4 },
                { uid: 'preset_elf_1', kind: 'merc', name: '血盟妖精', cls: '妖精', form: '女妖精', formType: 'class', wpnKey: 'bow', attackKind: 'ranged', lv: lv, hp: dpsHp, mhp: dpsHp, ac: acBack, dr: drBack, mr: mrBase, meleeHit: hitBase + 4, meleeDmg: dmgBack, wpnDmgS: wpnDice - 1, wpnDmgL: wpnDice - 1, atkRange: 5.5, atkSpd: 0.78, aggroWeight: 2 },
                { uid: 'preset_mage_1', kind: 'merc', name: '血盟法師', cls: '法師', form: '女法師', formType: 'class', wpnKey: 'wand', attackKind: 'mage', lv: lv, hp: dpsHp, mhp: dpsHp, ac: acBack, dr: drBack, mr: mrBase + 12, meleeHit: hitBase, meleeDmg: Math.max(8, Math.round(dmgBack * 0.85)), wpnDmgS: wpnDice - 3, wpnDmgL: wpnDice - 3, atkRange: 4.8, atkSpd: 1.05, canHeal: true, aggroWeight: 2 },
                { uid: 'preset_dog_1', kind: 'pet', name: '杜賓狗', cls: '', form: '杜賓狗', formType: 'anim', attackKind: 'melee', lv: Math.max(8, lv - 1), hp: petHp, mhp: petHp, ac: acBack, dr: drBack, mr: mrBase, meleeHit: hitBase - 2, meleeDmg: dmgBack, wpnDmgS: wpnDice - 2, wpnDmgL: wpnDice - 2, atkSpd: 0.72, speed: 4.8, aggroWeight: 4 }
            ];
        }
        if (presetId === 'summon_pack') {
            return [
                { uid: 'preset_magicbear_1', kind: 'summon', name: '魔熊', cls: '', form: '魔熊', formType: 'anim', attackKind: 'melee', lv: lv + 2, hp: Math.round(tankHp * 1.15), mhp: Math.round(tankHp * 1.15), ac: acFront - 4, dr: drFront + 2, mr: mrBase, meleeHit: hitBase + 3, meleeDmg: Math.round(dmgFront * 1.08), wpnDmgS: wpnDice + 1, wpnDmgL: wpnDice + 1, atkSpd: 0.86, speed: 4.2, aggroWeight: 4 },
                { uid: 'preset_bugbear_1', kind: 'summon', name: '食人妖精', cls: '', form: '食人妖精', formType: 'anim', attackKind: 'melee', lv: lv + 1, hp: tankHp, mhp: tankHp, ac: acFront, dr: drFront, mr: mrBase, meleeHit: hitBase + 1, meleeDmg: dmgFront, wpnDmgS: wpnDice, wpnDmgL: wpnDice, atkSpd: 0.82, speed: 4.3, aggroWeight: 4 },
                { uid: 'preset_wolf_1', kind: 'pet', name: '狼', cls: '', form: '狼', formType: 'anim', attackKind: 'melee', lv: lv, hp: petHp, mhp: petHp, ac: acBack, dr: drBack, mr: mrBase, meleeHit: hitBase, meleeDmg: dmgBack, wpnDmgS: wpnDice - 2, wpnDmgL: wpnDice - 2, atkSpd: 0.72, speed: 4.9, aggroWeight: 4 }
            ];
        }
        return [];
    }

    /**
     * 唯讀讀取原版存檔中的傭兵（依原版 allyActiveCap()：非王族 <=3、王族最高 <=7）、出戰寵物（<=2）與召喚獸（<=3），總上限 12 名
     */
    function readCompanionsFromPlayer() {
        var list = [];
        try {
            var royalMult = 1;
            try { if (typeof royalAllyMult === 'function') royalMult = Math.max(1, Number(royalAllyMult()) || 1); } catch (eRm) {}

            if (typeof player !== 'undefined' && player && Array.isArray(player.allies)) {
                var mercCap = 3;
                try {
                    if (typeof allyActiveCap === 'function') mercCap = Math.max(3, Math.min(7, Number(allyActiveCap()) || 3));
                    else if (player.cls === 'royal' || player.cls === '王族') mercCap = 7;
                } catch (eCap) {}
                var mercCount = 0;
                for (var ai = 0; ai < player.allies.length && mercCount < mercCap; ai++) {
                    var a = player.allies[ai];
                    if (!a) continue;
                    var aCls = String(a.cls || '');
                    var isMage = aCls === '法師' || aCls === 'mage' || aCls === '幻術師' || aCls === 'illusion';
                    var isElf = aCls === '妖精' || aCls === 'elf';
                    var av = a.avatar || (isMage ? '女法師' : (isElf ? '女妖精' : '男騎士'));
                    var wpnKey = isMage ? 'wand' : (isElf ? 'bow' : 'sword1');
                    try {
                        if (typeof _classAnimWpnKey === 'function' && typeof CLASS_ANIM_SETS !== 'undefined' && CLASS_ANIM_SETS[av]) {
                            wpnKey = _classAnimWpnKey(a, CLASS_ANIM_SETS[av]) || wpnKey;
                        }
                    } catch (eWpn) {}
                    if (isMage && wpnKey !== 'wand') wpnKey = 'wand';
                    var ad = a.d || {};
                    var aWpnInst = (a.eq && a.eq.wpn) ? a.eq.wpn : null;
                    var aWpnDef = (aWpnInst && typeof DB !== 'undefined' && DB.items) ? DB.items[aWpnInst.id] : null;
                    var aArrowDef = ((isElf || wpnKey === 'bow') && a.eq && a.eq.arrow && typeof DB !== 'undefined' && DB.items) ? DB.items[a.eq.arrow.id] : null;
                    var aWpnEn = 1;
                    try { if (typeof wpnEnFinalMult === 'function') aWpnEn = Math.max(1, Number(wpnEnFinalMult(aWpnInst)) || 1); } catch (eAe) {}
                    var aRlMult = royalMult;
                    try { if (typeof allyRlFuryMult === 'function') aRlMult *= Math.max(1, Number(allyRlFuryMult(a)) || 1); } catch (eAr) {}
                    var aDrMult = 1;
                    try { if (typeof allyBuffDmgReduceMult === 'function') aDrMult = Math.max(0.25, Number(allyBuffDmgReduceMult(a)) || 1); } catch (eAd) {}
                    var aSpd = (ad.aspd && ad.aspd > 0) ? Math.max(0.22, Math.min(1.5, ad.aspd)) : (isMage ? 1.05 : (isElf ? 0.72 : 0.78));
                    var aInt = Math.floor(ad.int || 16);
                    var aMagicDmg = Math.floor(ad.magicDmg || 0);
                    var healPow = isMage ? Math.max(30, Math.floor((24 + (aInt + aMagicDmg) * 2.2) * royalMult)) : 0;

                    var aStableId = (root.MOD_SQUAD_CMD && typeof root.MOD_SQUAD_CMD.resolveMemberStableId === 'function')
                        ? root.MOD_SQUAD_CMD.resolveMemberStableId(a, 'merc')
                        : ('ally_' + (a._slot != null ? a._slot : ai));
                    list.push({
                        uid: 'ally_' + (a._slot != null ? a._slot : ai),
                        stableId: aStableId,
                        sourceHealHpPct: (a._healHpPct != null && Number.isFinite(Number(a._healHpPct))) ? Number(a._healHpPct) : null,
                        kind: 'merc',
                        name: a._allyName || av || ('傭兵' + (mercCount + 1)),
                        cls: aCls,
                        form: av,
                        formType: 'class',
                        wpnKey: wpnKey,
                        attackKind: isMage ? 'mage' : ((isElf || wpnKey === 'bow') ? 'ranged' : 'melee'),
                        lv: Math.max(1, Math.floor(Number(a.lv) || 10)),
                        hp: Math.max(1, Math.floor(Number(a.curHp != null ? a.curHp : (a.mhp || 180)) || 180)),
                        mhp: Math.max(80, Math.floor(Number(a.mhp) || 180)),
                        ac: ad.ac != null ? Math.floor(ad.ac) : (isMage ? 6 : 3),
                        dr: ad.dr != null ? Math.floor(ad.dr) : 2,
                        mr: ad.mr != null ? Math.floor(ad.mr) : 10,
                        er: ad.er != null ? Math.floor(ad.er) : 0,
                        meleeHit: ad.meleeHit != null ? Math.floor(ad.meleeHit) : 12,
                        meleeDmg: ad.meleeDmg != null ? Math.floor(ad.meleeDmg) : 9,
                        rangedHit: ad.rangedHit != null ? Math.floor(ad.rangedHit) : null,
                        rangedDmg: ad.rangedDmg != null ? Math.floor(ad.rangedDmg) : null,
                        rangedCrit: ad.rangedCrit != null ? ad.rangedCrit : null,
                        rangedCritDmg: ad.rangedCritDmg != null ? ad.rangedCritDmg : null,
                        extraHit: Math.floor(ad.extraHit || 0),
                        extraDmg: Math.floor(ad.extraDmg || 1),
                        meleeCrit: ad.meleeCrit != null ? ad.meleeCrit : 8,
                        meleeCritDmg: ad.meleeCritDmg != null ? ad.meleeCritDmg : 50,
                        wpnDmgS: (aWpnDef && aWpnDef.dmgS ? aWpnDef.dmgS : (isMage ? 8 : 10)) + (aArrowDef && aArrowDef.dmgS ? aArrowDef.dmgS : 0),
                        wpnDmgL: (aWpnDef && aWpnDef.dmgL ? aWpnDef.dmgL : (isMage ? 8 : 9)) + (aArrowDef && aArrowDef.dmgL ? aArrowDef.dmgL : 0),
                        wpnEnMult: aWpnEn,
                        finalDmgMult: aRlMult,
                        unBonus: !!((aWpnDef && aWpnDef.unBonus) || (aArrowDef && aArrowDef.unBonus)),
                        dmgReduceMult: aDrMult,
                        int: aInt,
                        itemSp: Math.floor(ad.itemSp != null ? ad.itemSp : (ad.extraMp || 0)),
                        magicDmg: aMagicDmg,
                        magicCrit: ad.magicCrit || 8,
                        magicCritDmg: ad.magicCritDmg || 50,
                        healPower: healPow,
                        multiShotChance: isElf ? 0.25 : 0,
                        atkSpd: aSpd,
                        atkRange: isMage ? 4.8 : ((isElf || wpnKey === 'bow') ? 5.5 : 1.65),
                        canHeal: (aCls === '法師' || aCls === 'mage'),
                        aggroWeight: (aCls === '騎士' || aCls === 'knight') ? 8 : ((aCls === '戰士' || aCls === 'warrior') ? 6.5 : ((isMage || isElf || wpnKey === 'bow') ? 2 : 4)),
                        downed: !!a._downed
                    });
                    mercCount++;
                }
            }
            if (typeof petsOutList === 'function') {
                var pOut = petsOutList() || [];
                var pGear = { dmg: 0, hit: 0 };
                try { if (typeof petGearBonus === 'function') pGear = petGearBonus(player) || pGear; } catch (ePg) {}
                var pTaken = 1;
                try { if (typeof petMasteryTakenMult === 'function') pTaken = Number(petMasteryTakenMult()) || 1; } catch (ePt) {}
                for (var pi = 0; pi < pOut.length && pi < 2 && list.length < 12; pi++) {
                    var pt = pOut[pi];
                    if (!pt) continue;
                    var pForm = pt.form || '杜賓狗';
                    var pDer = null;
                    try { if (typeof petDerive === 'function') pDer = petDerive(pt); } catch (ePd) {}
                    var pMhp = Math.max(60, Math.floor((typeof petMhpEff === 'function' ? petMhpEff(pt) : Number(pt.mhp)) || 160));
                    var pArmDr = 1;
                    try { if (typeof petArmorDmgReduceMult === 'function') pArmDr = Number(petArmorDmgReduceMult(pt)) || 1; } catch (ePa) {}
                    var pDmg = pDer ? Math.max(7, Math.floor((pDer.avgAtk * pDer.damageMult * pDer.attackMult) + (pGear.dmg || 0))) : Math.max(7, Math.floor((pt.lv || 8) * 1.15));
                    var pHit = pDer ? Math.floor((pDer.hit || 11) + (pGear.hit || 0)) : Math.max(11, Math.floor((pt.lv || 8) * 1.1));
                    var pSpd = (pDer && pDer.aspd > 0) ? Math.max(0.28, Math.min(1.4, pDer.aspd / 10)) : 0.72;
                    var pStableId = (root.MOD_SQUAD_CMD && typeof root.MOD_SQUAD_CMD.resolveMemberStableId === 'function')
                        ? root.MOD_SQUAD_CMD.resolveMemberStableId(pt, 'pet')
                        : ('pet_' + (pt.uid != null ? pt.uid : pi));
                    list.push({
                        uid: 'pet_' + (pt.uid != null ? pt.uid : pi),
                        stableId: pStableId,
                        kind: 'pet',
                        name: pt.name || pForm,
                        cls: '',
                        form: pForm,
                        formType: 'anim',
                        attackKind: 'melee',
                        lv: Math.max(1, Math.floor(Number(pt.lv) || 8)),
                        hp: Math.max(1, Math.min(pMhp, Math.floor(Number(pt.hp != null ? pt.hp : pMhp) || pMhp))),
                        mhp: pMhp,
                        ac: pDer && pDer.ac != null ? Math.floor(pDer.ac) : (pt.ac != null ? pt.ac : 4),
                        dr: pDer && pDer.dr != null ? Math.floor(pDer.dr) : (pt.dr != null ? pt.dr : 2),
                        mr: pDer && pDer.mr != null ? Math.floor(pDer.mr) : 15,
                        er: pDer && pDer.er != null ? Math.floor(pDer.er) : 0,
                        meleeHit: pHit,
                        meleeDmg: pDmg,
                        dmgReduceMult: Math.max(0.2, pTaken * pArmDr),
                        atkSpd: pSpd,
                        speed: 4.8,
                        aggroWeight: 4,
                        downed: !!pt._downed
                    });
                }
            }
            if (typeof summonRenderList === 'function') {
                var sOut = summonRenderList() || [];
                for (var si = 0; si < sOut.length && si < 3 && list.length < 12; si++) {
                    var sm = sOut[si];
                    if (!sm || sm._downed || sm.hp <= 0) continue;
                    var sForm = sm.form || '魔熊';
                    var sDer = null;
                    try { if (typeof _sumDeriveAny === 'function') sDer = _sumDeriveAny(sm, player); } catch (eSd) {}
                    var sDmg = sDer ? Math.max(9, Math.floor((sDer.flat + (sDer.dice || 4) * 0.6) * (sDer.dmgMult || 1))) : Math.max(11, Math.floor((sm.lv || 15) * 1.25));
                    var sSpd = (sDer && sDer.aspd > 0) ? Math.max(0.35, Math.min(1.5, sDer.aspd / 10)) : 0.85;
                    var sStableId = (root.MOD_SQUAD_CMD && typeof root.MOD_SQUAD_CMD.resolveMemberStableId === 'function')
                        ? root.MOD_SQUAD_CMD.resolveMemberStableId(sm, 'summon')
                        : ('session:sum_' + (sm.uid != null ? sm.uid : si));
                    list.push({
                        uid: 'sum_' + (sm.uid != null ? sm.uid : si),
                        stableId: sStableId,
                        kind: 'summon',
                        name: sm.name || sForm,
                        cls: '',
                        form: sForm,
                        formType: 'anim',
                        attackKind: 'melee',
                        lv: Math.max(1, Math.floor(Number(sm.lv) || 15)),
                        hp: Math.max(1, Math.floor(Number(sm.hp != null ? sm.hp : (sm.mhp || 260)) || 260)),
                        mhp: Math.max(100, Math.floor(Number(sm.mhp) || 260)),
                        ac: sDer && sDer.ac != null ? Math.floor(sDer.ac) : 2,
                        dr: sDer && sDer.dr != null ? Math.floor(sDer.dr) : 4,
                        mr: 20,
                        meleeHit: sDer && sDer.hit != null ? Math.floor(sDer.hit) : 14,
                        meleeDmg: sDmg,
                        atkSpd: sSpd,
                        speed: 4.3,
                        aggroWeight: 4,
                        downed: !!sm._downed
                    });
                }
            }
        } catch (eReadComp) {}
        return list.slice(0, 12);
    }

    var QUALITY_ORDER = ['hd2d', 'classic', 'powersave'];
    var QUALITY_LABELS = {
        hd2d: '畫質：HD-2D 原味',
        classic: '畫質：純經典',
        powersave: '畫質：省電'
    };

    var CLASSIC_HOTBAR_ICONS = {
        act_attack: 'assets/icons/weapons/長劍.png',
        sk_lightarrow: 'assets/icons/skills/光箭.png',
        sk_hell_fang: 'assets/icons/skills/地獄之牙.png',
        sk_fireball: 'assets/icons/skills/燃燒的火球.png',
        sk_heal1: 'assets/icons/skills/初級治癒術.png',
        sk_shield: 'assets/icons/skills/保護罩.png',
        sk_royal_precise: 'assets/icons/skills/精準目標.png',
        sk_royal_callally: 'assets/icons/skills/呼喚盟友.png',
        sk_royal_burnweapon: 'assets/icons/skills/灼熱武器.png',
        sk_royal_bravewill: 'assets/icons/skills/勇猛意志.png',
        sk_royal_shield: 'assets/icons/skills/閃亮之盾.png',
        sk_shock_stun: 'assets/icons/skills/衝擊之暈.png',
        sk_reduction_armor: 'assets/icons/skills/增幅防禦.png',
        sk_elf_triple: 'assets/icons/skills/三重矢.png',
        sk_elf_stormshot: 'assets/icons/skills/暴風神射.png',
        sk_blaze: 'assets/icons/skills/烈炎術.png',
        sk_str_up: 'assets/icons/skills/體魄強健術.png',
        sk_dark_double: 'assets/icons/skills/雙重破壞.png',
        sk_dark_crit: 'assets/icons/skills/會心一擊.png',
        sk_dark_walkhaste: 'assets/icons/skills/行走加速.png',
        sk_dragon_guardbreak: 'assets/icons/skills/護衛毀滅.png',
        sk_dragon_foeslayer: 'assets/icons/skills/屠宰者.png',
        sk_dragon_armor: 'assets/icons/skills/龍之護鎧.png',
        sk_illu_confuse: 'assets/icons/skills/混亂.png',
        sk_illu_mirror: 'assets/icons/skills/鏡像.png',
        sk_illu_mindbreak: 'assets/icons/skills/心靈破壞.png',
        sk_illu_avatar: 'assets/icons/skills/幻覺：化身.png',
        sk_illu_ogre: 'assets/icons/skills/幻覺：歐吉.png',
        sk_warrior_roar: 'assets/icons/skills/咆哮.png',
        sk_warrior_endurance: 'assets/icons/skills/體能強化.png',
        item_red_pot: 'assets/icons/items/紅色藥水.png',
        item_home_scroll: 'assets/icons/items/瞬間移動卷軸.png',
        item_speed_pot: 'assets/icons/items/自我加速藥水.png',
        act_auto: 'rpg/ui/l1_icon_autocombat.png?v=l1pak1998'
    };

    // 天堂風 SVG 自訂游標（攻擊寶劍 / 移動指標 / 傳送星芒）
    var CURSOR_SWORD_ATTACK = 'url("data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
        + '<path d="M3 3 L14 8 L24 18 L27 15 L29 17 L24 22 L28 26 L26 28 L22 24 L17 29 L15 27 L18 24 L8 14 Z" fill="#090d16" stroke="#090d16" stroke-width="2" stroke-linejoin="round"/>'
        + '<path d="M4 4 L13 9 L22 18 L18 22 L9 13 Z" fill="#f8fafc"/>'
        + '<path d="M4 4 L13 9 L20 16 L18 18 Z" fill="#fca5a5"/>'
        + '<path d="M16 20 L20 16 M16 25 L25 16" stroke="#fbbf24" stroke-width="2.6" stroke-linecap="round"/>'
        + '<path d="M21 21 L27 27" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>'
        + '<circle cx="27" cy="27" r="2" fill="#fde047"/>'
        + '</svg>'
    ) + '") 2 2, crosshair';

    var CURSOR_GROUND_MOVE = 'url("data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">'
        + '<polygon points="3,3 21,10 13,13 10,21" fill="#fde68a" stroke="#090d16" stroke-width="2" stroke-linejoin="round"/>'
        + '<polygon points="4.5,4.5 18,10 12.2,12.2" fill="#ffffff" opacity="0.65"/>'
        + '</svg>'
    ) + '") 2 2, pointer';

    var CURSOR_PORTAL = 'url("data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">'
        + '<circle cx="14" cy="14" r="10" fill="none" stroke="#c084fc" stroke-width="2.4"/>'
        + '<circle cx="14" cy="14" r="5" fill="#38bdf8" stroke="#090d16" stroke-width="1.5"/>'
        + '<path d="M14 1 L14 6 M14 22 L14 27 M1 14 L6 14 M22 14 L27 14" stroke="#f5d0fe" stroke-width="2" stroke-linecap="round"/>'
        + '</svg>'
    ) + '") 14 14, pointer';

    // 爽快流暢的角色移動速度（格/秒），搭配與真實移速同步之踏實步頻（約 12.8~14.7 FPS，杜絕腳底打滑）
    // 原廠點陣字感：俐方體 11 號（Cubic 11，OFL），缺字或未載入時回退微軟正黑體
    var L1_PIXEL_FONT_URL = 'rpg/ui/fonts/Cubic_11.woff2?v=cubic11v1500';
    var L1_PIXEL_FONT_STACK = '"L1Pixel", "Microsoft JhengHei", serif';
    var l1FontPromise = null;
    function ensureL1PixelFont() {
        if (l1FontPromise) return l1FontPromise;
        if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') {
            l1FontPromise = Promise.resolve(false);
            return l1FontPromise;
        }
        var loadP = document.fonts.load('12px "L1Pixel"', '天堂Lv').then(function (list) {
            return !!(list && list.length);
        }).catch(function () { return false; });
        // 最多等 1.5 秒，慢網路不擋開場（未載入則暫用回退字型）
        var timeoutP = new Promise(function (resolve) { setTimeout(function () { resolve(false); }, 1500); });
        l1FontPromise = Promise.race([loadP, timeoutP]);
        return l1FontPromise;
    }

    var BASE_WALK_SPEED = 4.0;
    var MORPH_WALK_SPEED = 4.6;
    var PLAYER_WALK_FRAMES_PER_TILE = 2.2; // 每秒約 9～10 張；再高腿會快轉、再低會滑步
    var MORPH_WALK_FRAMES_PER_TILE = 2.1;
    var MOB_WALK_FRAMES_PER_TILE = 3.4;
    var MORPH_PRESETS = [null, '死亡騎士', '烈焰的死亡騎士', '黑長者', '巴風特', '思克巴', '黑騎士', '石頭高崙', '骷髏弓箭手', '夏洛伯', '真夏納男騎士', '骷髏', '妖魔巡守', '食人妖精'];
    var ANIM_DIR_SFX3 = ['2', 'F', '', '', '', '', '2', '2'];
    // 原廠《天堂》Sprite.pak 真 8 向精靈表（#240/#242 死騎、#49 石頭高崙、#95 夏洛伯、#1096 骷髏弓箭手、#53 巴風特、#1112+#1114 思克巴、#110 黑騎士、#183+#184 黑長者）
    var AUTHENTIC_SPR_8DIR_DEFS = {
        '死亡騎士': Object.assign({ prefix: 'dk8', idle: 6, walk: 4, atk: 6, sk: 7, skTag: 'sk', hurt: 2, death: 5, deathBundle: 'zoneBoss' }, BUNDLES && BUNDLES.dkSpec ? BUNDLES.dkSpec : {}),
        '烈焰的死亡騎士': { prefix: 'fdk8', idle: 6, walk: 4, atk: 6, sk: 7, skTag: 'sk', hurt: 2, death: 0 },
        '真死亡騎士 冥皇丹特斯': { prefix: 'fdk8', idle: 6, walk: 4, atk: 6, sk: 7, skTag: 'sk', hurt: 2, death: 0 },
        '石頭高崙': { prefix: 'golem8', idle: 2, walk: 4, atk: 6, sk: 6, skTag: 'atk', hurt: 1, death: 4 },
        '夏洛伯': { prefix: 'shelob8', idle: 2, walk: 4, atk: 4, sk: 4, skTag: 'atk', hurt: 1, death: 4 },
        '骷髏弓箭手': { prefix: 'skelarch8', idle: 2, walk: 4, atk: 4, sk: 4, skTag: 'sk', hurt: 1, death: 4 },
        '巴風特': { prefix: 'bapho8', idle: 2, walk: 4, atk: 5, sk: 5, skTag: 'sk', hurt: 1, death: 0 },
        '思克巴': { prefix: 'succ8', idle: 2, walk: 4, atk: 5, sk: 5, skTag: 'sk', hurt: 1, death: 0 },
        '黑騎士': { prefix: 'darkk8', idle: 2, walk: 4, atk: 5, sk: 4, skTag: 'sk', hurt: 1, death: 5, deathBundle: 'zoneBoss' },
        '黑長者': { prefix: 'blackelder8', idle: 3, walk: 4, atk: 6, sk: 5, skTag: 'sk', hurt: 0, death: 7, deathSharedDir: true, deathBundle: 'zoneBoss' },
        '長老': { prefix: 'elder8', idle: 2, walk: 4, atk: 4, sk: 5, skTag: 'sk', hurt: 0, death: 4, bundle: 'zoneBoss' },
        '克特': { prefix: 'kurt8', idle: 2, walk: 4, atk: 4, sk: 6, skTag: 'sk', hurt: 1, death: 4, bundle: 'zoneBoss' }
    };
    if (BUNDLES && BUNDLES.sprUnits) {
        Object.keys(BUNDLES.sprUnits).forEach(function (uName) {
            if (BUNDLES.sprUnits[uName]) AUTHENTIC_SPR_8DIR_DEFS[uName] = BUNDLES.sprUnits[uName];
        });
    }
    // 長老幻影（殿堂第 4 王半血召喚）共用 #32 長老精靈，渲染時另上淡青半透明
    if (AUTHENTIC_SPR_8DIR_DEFS['長老']) AUTHENTIC_SPR_8DIR_DEFS['長老幻影'] = AUTHENTIC_SPR_8DIR_DEFS['長老'];
    var AUTHENTIC_DK_8DIR_MORPHS = AUTHENTIC_SPR_8DIR_DEFS;
    var EXTRA_BUNDLE_OWNED = {
        '烈焰的死亡騎士': true, '真死亡騎士 冥皇丹特斯': true,
        '巴風特': true, '思克巴': true, '黑騎士': true,
        '真夏納男騎士': true, '骷髏': true, '骷髏召喚物': true,
        '食人妖精': true
    };
    var ZONE_TI2F_OWNED = {
        '人形殭屍': true,
        '骷髏斧手': true,
        '骷髏槍兵': true,
        '史巴托': true
    };
    var ZONE_BOSS_OWNED = {
        '黑長者': true,
        '長老': true,
        '克特': true
    };
    if (BUNDLES && BUNDLES.sprUnits) {
        Object.keys(BUNDLES.sprUnits).forEach(function (uName) {
            var sp = BUNDLES.sprUnits[uName];
            if (!sp) return;
            if (sp.bundle === 'extra') EXTRA_BUNDLE_OWNED[uName] = true;
            else delete EXTRA_BUNDLE_OWNED[uName];
            if (sp.bundle === 'zoneTi2f') ZONE_TI2F_OWNED[uName] = true;
            else delete ZONE_TI2F_OWNED[uName];
            if (sp.bundle === 'zoneBoss') ZONE_BOSS_OWNED[uName] = true;
            else delete ZONE_BOSS_OWNED[uName];
        });
    }
    if (ZONE_BOSS_OWNED['長老']) ZONE_BOSS_OWNED['長老幻影'] = true;
    var KNIGHT_LEG_MORPHS = {
        '白金騎士': 'silver',
        '黃金騎士': 'gold',
        '黑暗騎士': 'dk'
    };
    // 已由 Sprite.pak 真 8 向取代 3 向／正背面 fallback，保留空表兼容舊欄位檢查
    var MORPH_FRONT_SW_DEFS = {};
    function resolveMorphDirSpec(morphName, dir8, lastRight) {
        var d = ((dir8 | 0) % 8 + 8) % 8;
        if (MORPH_FRONT_SW_DEFS[morphName]) {
            if (d === 0) return { sfx: '2', flipX: false };
            if (d === 1) return { sfx: 'F', flipX: false };
            if (d === 2) return { sfx: '', flipX: false };
            if (d === 3 || d === 4) return { sfx: 'SW', flipX: true };
            if (d === 5) return { sfx: 'SW', flipX: !!lastRight };
            return { sfx: 'SW', flipX: false };
        }
        return { sfx: ANIM_DIR_SFX3[d] != null ? ANIM_DIR_SFX3[d] : '', flipX: false };
    }
    // 對應 assets/anim/<folder>/d0..d7/ 內建 100% 原版天堂 8 方向手繪 walk/idle/attack/skill/hurt/death 動畫
    var ANIM_8DIR_DEFS = {
        '妖魔': { folder: '甘地妖魔', walk: 4, idle: 6, atk: 4, skill: 0, hurt: 2, death: 6 },
        '甘地妖魔': { folder: '甘地妖魔', walk: 4, idle: 6, atk: 4, skill: 0, hurt: 2, death: 6 },
        '都達瑪拉妖魔': { folder: '都達瑪拉妖魔', walk: 4, idle: 6, atk: 6, skill: 0, hurt: 2, death: 6 },
        '妖魔弓箭手': { folder: '妖魔巡守', walk: 4, idle: 6, atk: 4, skill: 0, hurt: 2, death: 6 },
        '妖魔巡守': { folder: '妖魔巡守', walk: 4, idle: 6, atk: 4, skill: 0, hurt: 2, death: 6 },
        '骷髏': { folder: '骷髏召喚物', walk: 4, idle: 3, atk: 4, skill: 4, hurt: 1, death: 6 },
        '骷髏召喚物': { folder: '骷髏召喚物', walk: 4, idle: 3, atk: 4, skill: 4, hurt: 1, death: 6 },
        '食人妖精': { folder: '食人妖精', walk: 4, idle: 6, atk: 5, skill: 8, hurt: 2, death: 5 },
        '巨大牛人': { folder: '巨大牛人', walk: 4, idle: 6, atk: 5, skill: 0, hurt: 2, death: 6 },
        '杜賓狗': { folder: '杜賓狗', walk: 4, idle: 2, atk: 4, skill: 0, hurt: 1, death: 4 },
        '狼': { folder: '狼', walk: 4, idle: 2, atk: 4, skill: 0, hurt: 1, death: 4 },
        '熊': { folder: '熊', walk: 4, idle: 2, atk: 4, skill: 0, hurt: 1, death: 4 },
        '魔熊': { folder: '魔熊', walk: 4, idle: 2, atk: 4, skill: 0, hurt: 1, death: 4 },
        // v5.9.0 肯特守城戰：原廠 8 向攻城精銳（經 ANIM_MANIFEST 驗證 0-404）
        '暴風之刃': { folder: '暴風之刃', walk: 4, idle: 6, atk: 5, skill: 0, hurt: 2, death: 2 },
        '毒蛇之牙': { folder: '毒蛇之牙', walk: 6, idle: 7, atk: 6, skill: 6, hurt: 2, death: 6 },
        // v6.1.0 風木破門攻城戰：原廠 8 向城牆弓手（經 ANIM_MANIFEST 驗證 0-404）
        '火焰弓箭手': { folder: '火焰弓箭手', walk: 6, idle: 6, atk: 6, skill: 6, hurt: 2, death: 6 }
    };
    var COMPANIONS_BUNDLE_ANIM_OWNED = {
        '杜賓狗': true, '狼': true, '熊': true, '魔熊': true
    };
    var COMPANIONS_BUNDLE_CLASS_OWNED = {
        '男騎士:sword1': true,
        '女妖精:bow': true,
        '女法師:wand': true
    };
    // 單向經典怪物完整幀數表（無 d0..d7/walk 者載入完整原版 idle/attack/hurt/death，不做像素切腿變形）
    var MOB_SINGLE_DIR_DEFS = {
        '石頭高崙': { idle: 3, atk: 8, hurt: 2, death: 4 },
        '骷髏弓箭手': { idle: 8, atk: 6, hurt: 2, death: 7 },
        '夏洛伯': { idle: 3, atk: 4, hurt: 1, death: 4 },
        '吉爾塔斯': { idle: 7, atk: 8, sk: 7, skFx: 6, hurt: 4, death: 10, stride: 2, deathStride: 3, giantBoss: true, colossal: true, scaleHd: 0.88, scaleClassic: 0.76, anchorOx: 0.54, anchorOy: 0.78 },
        '安塔瑞斯': { idle: 8, atk: 6, sk: 8, skFx: 9, hurt: 0, death: 8, stride: 2, skFxStride: 1, deathStride: 2, giantBoss: true, colossal: true, scaleHd: 1.32, scaleClassic: 1.15, anchorOx: 0.50, anchorOy: 0.74 },
        '法利昂':   { idle: 8, atk: 6, sk: 9, skFx: 11, hurt: 0, death: 9, stride: 2, skFxStride: 1, deathStride: 3, giantBoss: true, colossal: true, scaleHd: 1.38, scaleClassic: 1.20, anchorOx: 0.50, anchorOy: 0.74 },
        '林德拜爾': { idle: 8, atk: 5, sk: 9, skFx: 3, hurt: 0, death: 10, stride: 2, skFxStride: 1, deathStride: 3, giantBoss: true, colossal: true, scaleHd: 1.24, scaleClassic: 1.08, anchorOx: 0.50, anchorOy: 0.78 },
        '巴拉卡斯': { idle: 10, atk: 6, sk: 7, skFx: 8, hurt: 0, death: 9, stride: 2, skFxStride: 1, deathStride: 2, giantBoss: true, colossal: true, scaleHd: 1.12, scaleClassic: 0.98, anchorOx: 0.50, anchorOy: 0.72 },
        // v5.0.0 傲慢之塔七巨頭（全數嚴格驗證 count*stride <= assets/anim/<name>/ 實檔張數，零 404）
        '不幸的幻象眼魔': { idle: 8, atk: 7, sk: 8, skFx: 6, hurt: 2, death: 6, stride: 1, skFxStride: 1, deathStride: 2, scaleHd: 0.92, scaleClassic: 0.80, anchorOx: 0.50, anchorOy: 0.78 },
        '恐怖的吸血鬼':   { idle: 8, atk: 8, sk: 8, skFx: 8, hurt: 2, death: 7, stride: 1, skFxStride: 1, deathStride: 2, scaleHd: 1.08, scaleClassic: 0.95, anchorOx: 0.50, anchorOy: 0.86 },
        '地獄的黑豹':     { idle: 6, atk: 6, sk: 7, skFx: 0, hurt: 2, death: 10, stride: 2, deathStride: 2, scaleHd: 0.96, scaleClassic: 0.84, anchorOx: 0.50, anchorOy: 0.80 },
        '冷酷的艾莉絲':   { idle: 8, atk: 8, sk: 8, skFx: 0, hurt: 2, death: 5, stride: 1, deathStride: 2, scaleHd: 1.08, scaleClassic: 0.95, anchorOx: 0.50, anchorOy: 0.84 },
        '闇黑的騎士范德': { idle: 8, atk: 8, sk: 7, skFx: 0, hurt: 2, death: 5, stride: 1, deathStride: 2, scaleHd: 1.05, scaleClassic: 0.92, anchorOx: 0.50, anchorOy: 0.84 },
        '不滅的巫妖':     { idle: 8, atk: 8, sk: 8, skFx: 8, hurt: 2, death: 6, stride: 1, skFxStride: 1, deathStride: 2, scaleHd: 0.98, scaleClassic: 0.86, anchorOx: 0.50, anchorOy: 0.82 },
        '邪惡的鐮刀死神': { idle: 8, atk: 8, sk: 8, skFx: 0, hurt: 2, death: 8, stride: 1, deathStride: 3, giantBoss: true, scaleHd: 1.48, scaleClassic: 1.28, anchorOx: 0.50, anchorOy: 0.80 },
        // v5.9.0 肯特守城戰：守護塔與敵盟精銳／軍王（全數核對 ANIM_MANIFEST 實檔張數，零 404）
        '肯特守護塔':           { idle: 1, atk: 0, sk: 0, hurt: 0, death: 10, stride: 1, deathStride: 2, scaleHd: 1.05, scaleClassic: 0.92, anchorOx: 0.50, anchorOy: 0.88 },
        '暗黑黑騎士':           { idle: 4, atk: 5, sk: 0, hurt: 2, death: 6, stride: 1, deathStride: 1, scaleHd: 0.96, scaleClassic: 0.86, anchorOx: 0.50, anchorOy: 0.84 },
        '受詛咒的黑暗妖精騎士': { idle: 8, atk: 7, sk: 8, hurt: 2, death: 7, stride: 1, deathStride: 2, scaleHd: 0.96, scaleClassic: 0.86, anchorOx: 0.50, anchorOy: 0.84 },
        '暗殺軍王史雷佛':       { idle: 7, atk: 7, sk: 9, hurt: 2, death: 8, stride: 1, deathStride: 2, giantBoss: true, scaleHd: 1.18, scaleClassic: 1.04, anchorOx: 0.50, anchorOy: 0.84 },
        '墳墓守護者騎士':       { idle: 6, atk: 6, sk: 6, hurt: 2, death: 7, stride: 1, deathStride: 2, scaleHd: 1.02, scaleClassic: 0.90, anchorOx: 0.50, anchorOy: 0.84 },
        // v6.1.0 風木破門攻城戰：風木城門、風木守護塔、城牆弓手與內城守軍（全數核對 ANIM_MANIFEST，零 404）
        '風木城門':             { idle: 1, atk: 0, sk: 0, hurt: 0, death: 2, stride: 1, deathStride: 1, scaleHd: 1.15, scaleClassic: 1.00, anchorOx: 0.50, anchorOy: 0.85 },
        '風木守護塔':           { idle: 1, atk: 0, sk: 0, hurt: 0, death: 10, stride: 1, deathStride: 2, scaleHd: 1.05, scaleClassic: 0.92, anchorOx: 0.50, anchorOy: 0.88 },
        '暗黑火焰弓箭手':       { idle: 8, atk: 8, sk: 0, hurt: 2, death: 8, stride: 1, deathStride: 2, scaleHd: 0.96, scaleClassic: 0.86, anchorOx: 0.50, anchorOy: 0.84 },
        '拉斯塔巴德守門人':     { idle: 8, atk: 7, sk: 0, hurt: 2, death: 8, stride: 1, deathStride: 1, scaleHd: 0.96, scaleClassic: 0.86, anchorOx: 0.50, anchorOy: 0.84 },
        '拉斯塔巴德近衛隊':     { idle: 8, atk: 7, sk: 0, hurt: 2, death: 8, stride: 1, deathStride: 1, scaleHd: 0.96, scaleClassic: 0.86, anchorOx: 0.50, anchorOy: 0.84 },
        '拉斯塔巴德近衛隊隊長': { idle: 8, atk: 6, sk: 8, hurt: 2, death: 8, stride: 1, deathStride: 2, scaleHd: 1.06, scaleClassic: 0.94, anchorOx: 0.50, anchorOy: 0.84 },
        '血騎士':               { idle: 8, atk: 8, sk: 8, hurt: 2, death: 7, stride: 1, deathStride: 2, scaleHd: 1.02, scaleClassic: 0.90, anchorOx: 0.50, anchorOy: 0.84 },
        '冥法軍王海露拜':       { idle: 8, atk: 8, sk: 8, hurt: 2, death: 8, stride: 1, deathStride: 2, scaleHd: 1.12, scaleClassic: 0.98, anchorOx: 0.50, anchorOy: 0.84 }
    };
    var MORPHS_WITH_WEAPON_LAYER = {
        '死亡騎士': true, '烈焰的死亡騎士': true, '真死亡騎士 冥皇丹特斯': true,
        '白金騎士': true, '黃金騎士': true, '黑暗騎士': true, '黑長者': true
    };
    function isClassAnimMorph(morphName) {
        return !!morphName && /^真夏納/.test(morphName);
    }
    function getClassSkillFrameCount(avName, dir8) {
        if (typeof ANIM_MANIFEST !== 'undefined' && ANIM_MANIFEST) {
            var suffixes = ['2', 'F', '', 'd3', 'd4', 'd5', 'd6', 'd7'];
            var d = ((dir8 | 0) % 8 + 8) % 8;
            var folder = avName + suffixes[d];
            var ent = ANIM_MANIFEST['assets/classanim/' + folder];
            if (ent && ent.skill_ > 0) return Math.min(10, ent.skill_);
        }
        return 6;
    }
    function getMorphAnimEntry(morphName, sfx) {
        if (typeof ANIM_MANIFEST === 'undefined' || !ANIM_MANIFEST) return null;
        return ANIM_MANIFEST['assets/morphanim/' + morphName + (sfx || '')] || ANIM_MANIFEST['assets/morphanim/' + morphName] || null;
    }
    function getMorphFrameCounts(morphName, sfx) {
        if (sfx === 'SW' && MORPH_FRONT_SW_DEFS[morphName]) {
            var fd = MORPH_FRONT_SW_DEFS[morphName];
            return {
                idle: fd.idle,
                atk: fd.atk,
                skill: fd.skill,
                hurt: fd.hurt,
                hasWeapon: !!fd.hasWeapon,
                hasSkillWeapon: !!fd.hasSkillWeapon
            };
        }
        var ent = getMorphAnimEntry(morphName, sfx);
        if (ent) {
            return {
                idle: Math.max(1, ent.idle_ || 3),
                atk: Math.max(1, ent.attack_ || 4),
                skill: Math.max(0, ent.skill_ || 0),
                hurt: Math.max(1, ent.hurt_ || 1),
                hasWeapon: !!(ent.idle_w_ || ent.attack_w_),
                hasSkillWeapon: !!ent.skill_w_
            };
        }
        var isDk = !!(morphName && morphName.indexOf('死亡騎士') >= 0);
        return {
            idle: isDk ? 6 : 3,
            atk: isDk ? 6 : 4,
            skill: isDk ? 5 : 0,
            hurt: 1,
            hasWeapon: !!(morphName && MORPHS_WITH_WEAPON_LAYER[morphName]),
            hasSkillWeapon: isDk
        };
    }
    // 原版怪物預設貼圖朝向表（true = 原圖天生朝右 SE/E；false = 天生朝左 SW/W）
    var MOB_SYMMETRIC = { '夏洛伯': true, '吉爾塔斯': true, '安塔瑞斯': true, '法利昂': true, '林德拜爾': true, '巴拉卡斯': true, '不幸的幻象眼魔': true, '不滅的巫妖': true };
    var MOB_CLASSIC_NATIVE_RIGHT = { '妖魔弓箭手': true, '石頭高崙': true, '骷髏弓箭手': true };
    var MOB_ATK_FRAME_COUNTS = { '妖魔': 5, '妖魔弓箭手': 5, '石頭高崙': 8, '骷髏': 4, '骷髏弓箭手': 6, '夏洛伯': 4, '吉爾塔斯': 8, '安塔瑞斯': 6, '法利昂': 6, '林德拜爾': 5, '巴拉卡斯': 6 };

    var exported = {
        isTypingElement: isTypingElement,
        createIsoTilePolygon: createIsoTilePolygon,
        drawDiamond: drawDiamond,
        readSandboxPlayerPreset: readSandboxPlayerPreset,
        COMPANION_PRESET_ORDER: COMPANION_PRESET_ORDER,
        COMPANION_PRESET_LABELS: COMPANION_PRESET_LABELS,
        TACTIC_MODE_LABELS: TACTIC_MODE_LABELS,
        buildPresetCompanions: buildPresetCompanions,
        readCompanionsFromPlayer: readCompanionsFromPlayer,
        QUALITY_ORDER: QUALITY_ORDER,
        QUALITY_LABELS: QUALITY_LABELS,
        CLASSIC_HOTBAR_ICONS: CLASSIC_HOTBAR_ICONS,
        CURSOR_SWORD_ATTACK: CURSOR_SWORD_ATTACK,
        CURSOR_GROUND_MOVE: CURSOR_GROUND_MOVE,
        CURSOR_PORTAL: CURSOR_PORTAL,
        L1_PIXEL_FONT_URL: L1_PIXEL_FONT_URL,
        L1_PIXEL_FONT_STACK: L1_PIXEL_FONT_STACK,
        ensureL1PixelFont: ensureL1PixelFont,
        BASE_WALK_SPEED: BASE_WALK_SPEED,
        MORPH_WALK_SPEED: MORPH_WALK_SPEED,
        PLAYER_WALK_FRAMES_PER_TILE: PLAYER_WALK_FRAMES_PER_TILE,
        MORPH_WALK_FRAMES_PER_TILE: MORPH_WALK_FRAMES_PER_TILE,
        MOB_WALK_FRAMES_PER_TILE: MOB_WALK_FRAMES_PER_TILE,
        MORPH_PRESETS: MORPH_PRESETS,
        ANIM_DIR_SFX3: ANIM_DIR_SFX3,
        AUTHENTIC_SPR_8DIR_DEFS: AUTHENTIC_SPR_8DIR_DEFS,
        AUTHENTIC_DK_8DIR_MORPHS: AUTHENTIC_DK_8DIR_MORPHS,
        EXTRA_BUNDLE_OWNED: EXTRA_BUNDLE_OWNED,
        ZONE_TI2F_OWNED: ZONE_TI2F_OWNED,
        ZONE_BOSS_OWNED: ZONE_BOSS_OWNED,
        KNIGHT_LEG_MORPHS: KNIGHT_LEG_MORPHS,
        MORPH_FRONT_SW_DEFS: MORPH_FRONT_SW_DEFS,
        resolveMorphDirSpec: resolveMorphDirSpec,
        ANIM_8DIR_DEFS: ANIM_8DIR_DEFS,
        COMPANIONS_BUNDLE_ANIM_OWNED: COMPANIONS_BUNDLE_ANIM_OWNED,
        COMPANIONS_BUNDLE_CLASS_OWNED: COMPANIONS_BUNDLE_CLASS_OWNED,
        MOB_SINGLE_DIR_DEFS: MOB_SINGLE_DIR_DEFS,
        MORPHS_WITH_WEAPON_LAYER: MORPHS_WITH_WEAPON_LAYER,
        isClassAnimMorph: isClassAnimMorph,
        getClassSkillFrameCount: getClassSkillFrameCount,
        getMorphAnimEntry: getMorphAnimEntry,
        getMorphFrameCounts: getMorphFrameCounts,
        MOB_SYMMETRIC: MOB_SYMMETRIC,
        MOB_CLASSIC_NATIVE_RIGHT: MOB_CLASSIC_NATIVE_RIGHT,
        MOB_ATK_FRAME_COUNTS: MOB_ATK_FRAME_COUNTS
    };

    root.MOD_RPG_DATA = exported;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
