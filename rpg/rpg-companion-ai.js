/**
 * rpg/rpg-companion-ai.js — v5.7.0 八職分身傭兵 AI 深度特化與一鍵戰術指令引擎
 *
 * - 零 Emoji、零外部資產依賴，掛載為按需子模組 MOD_RPG_COMPANION_AI（登入頁 0 KB）
 * - Node 單元測試下由 rpg/rpg-combat.js 自動 require 維持 100% 互通
 * - 100% 對齊《天堂 1》八大職業與既有真實技能鍵（騎士／法師／妖精／黑妖／王族／龍騎／幻術／戰士）
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_RPG_COMPANION_AI = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) {
            console.warn('[rpg-companion-ai] init error:', e);
        }
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    var CLASS_KEYS = Object.freeze([
        'royal', 'knight', 'elf', 'mage', 'dark', 'dragon', 'illusion', 'warrior'
    ]);

    var CLASS_AI_SPECS = Object.freeze({
        knight: Object.freeze({
            cls: 'knight',
            label: '騎士',
            role: 'front_tank',
            aggroWeight: 8.0,
            skillId: 'sk_shock_stun',
            skillName: '衝擊之暈',
            cdSec: 10.0,
            tauntDurSec: 5.5,
            dmgReduceDurSec: 5.0,
            dmgReduceMult: 0.72,
            fxId: 'fx_stun',
            color: '#93c5fd',
            desc: '正面拉穩仇恨，首領蓄力時主動嘗試斷招並開啟堅固防護減傷 28%'
        }),
        mage: Object.freeze({
            cls: 'mage',
            label: '法師',
            role: 'back_support',
            aggroWeight: 2.0,
            skillId: 'sk_meteor',
            skillName: '流星雨',
            barrierName: '聖結界',
            cdSec: 11.0,
            barrierDurSec: 4.5,
            barrierReduceMult: 0.75,
            dmgMult: 1.75,
            fxId: 'fx_blaze',
            barrierFxId: 'fx_shield_buff',
            color: '#fb923c',
            desc: '高壓蓄力優先替主角／殘血套上聖結界減傷 25%，安全期轟出流星雨'
        }),
        elf: Object.freeze({
            cls: 'elf',
            label: '妖精',
            role: 'back_kite',
            aggroWeight: 2.0,
            kiteMinDist: 2.6,
            kiteIdealDist: 5.0,
            skillId: 'sk_triple_arrow',
            skillName: '三重矢',
            cdSec: 7.5,
            hits: 3,
            hitMult: 0.78,
            fxId: 'fx_arrow',
            color: '#4ade80',
            desc: '自動維持 5 格安全距離風箏不貼王，週期連射三重矢壓制目標與水珠'
        }),
        dark: Object.freeze({
            cls: 'dark',
            label: '黑暗妖精',
            role: 'flank_back',
            aggroWeight: 3.0,
            skillId: 'sk_dark_armorbreak',
            skillName: '破壞盔甲',
            cdSec: 11.0,
            dmgMult: 1.45,
            debuffDurSec: 5.5,
            debuffAmp: 0.14,
            fxId: 'fx_call_ally',
            color: '#c084fc',
            desc: '主動繞至首領背後避開正面龍息，施放破壞盔甲令全隊增傷 14%'
        }),
        royal: Object.freeze({
            cls: 'royal',
            label: '王族',
            role: 'mid_banner',
            aggroWeight: 4.0,
            skillId: 'sk_royal_burnweapon',
            skillName: '灼熱武器',
            cdSec: 14.0,
            buffDurSec: 6.5,
            teamExtraDmg: 6,
            teamHitBonus: 4,
            fxId: 'fx_shield_buff',
            color: '#fde047',
            desc: '吹響灼熱武器戰歌強化全隊傷害與命中，並標記目標精準破綻'
        }),
        dragon: Object.freeze({
            cls: 'dragon',
            label: '龍騎士',
            role: 'side_burst',
            aggroWeight: 4.5,
            skillId: 'sk_dragon_fouslayer',
            skillName: '屠宰者',
            cdSec: 9.0,
            hits: 3,
            hitMult: 0.72,
            leechRatio: 0.18,
            fxId: 'fx_flame_quake',
            color: '#f97316',
            desc: '側前排高速切入斬出三連屠宰者，並依實傷 18% 汲取生命續航'
        }),
        illusion: Object.freeze({
            cls: 'illusion',
            label: '幻術士',
            role: 'back_support',
            aggroWeight: 2.2,
            skillId: 'sk_illu_mindbreak',
            skillName: '心靈破壞',
            cdSec: 10.0,
            dmgMult: 1.55,
            weakenDurSec: 5.5,
            weakenMult: 0.88,
            fxId: 'fx_haste',
            color: '#a78bfa',
            desc: '中後排奇古獸無視半數魔抗重擊並掛上心靈削弱，降低首領傷害 12%'
        }),
        warrior: Object.freeze({
            cls: 'warrior',
            label: '戰士',
            role: 'front_berserk',
            aggroWeight: 6.5,
            skillId: 'sk_warrior_outlaw',
            skillName: '泰坦裂地',
            cdSec: 9.5,
            dmgMult: 1.85,
            partDmgMult: 1.4,
            berserkHpPct: 0.5,
            berserkReduceMult: 0.78,
            berserkDurSec: 5.5,
            fxId: 'fx_earthquake',
            color: '#f87171',
            desc: '雙斧重劈泰坦裂地強化破綻部位傷害，半血以下觸發泰坦狂怒減傷 22%'
        })
    });

    var SQUAD_ORDER_ORDER = Object.freeze(['focus_burst', 'guard_leader', 'hold_cover']);

    // v6.4.0《小隊戰術陣型》：零隱藏數值加成（嚴守 RULE_PARITY），純靠站位、選敵與閃避時機產生策略差異
    var FORMATION_STORAGE_KEY = 'mod_rpg_squad_formation_v1';
    var AUTOCAST_STORAGE_KEY = 'l1_rpg_auto_cast';
    var SQUAD_FORMATION_ORDER = Object.freeze(['iron_guard', 'break_burst', 'agile_kite']);
    var SQUAD_FORMATIONS = Object.freeze({
        iron_guard: Object.freeze({
            id: 'iron_guard',
            shortLabel: '鐵壁護衛',
            hudLabel: '陣:鐵壁',
            name: '鐵壁護衛',
            color: '#67e8f9',
            kiteDistBonus: 0,
            dodgeRadiusBonus: 0,
            tip: '鐵壁護衛（預設）：坦職正面拉穩仇恨、遠程標準扇形站位，穩健推進'
        }),
        break_burst: Object.freeze({
            id: 'break_burst',
            shortLabel: '破綻總攻',
            hudLabel: '陣:破綻',
            name: '破綻總攻',
            color: '#fbbf24',
            kiteDistBonus: 0,
            dodgeRadiusBonus: 0,
            tip: '破綻總攻：未指定手動目標時，首領蓄力／斷招破綻或殘血 35% 以下優先轉火首領，破綻期全員傾瀉技能'
        }),
        agile_kite: Object.freeze({
            id: 'agile_kite',
            shortLabel: '靈活風箏',
            hudLabel: '陣:風箏',
            name: '靈活風箏',
            color: '#86efac',
            kiteDistBonus: 1.1,
            dodgeRadiusBonus: 0.75,
            tip: '靈活風箏：遠程與法系維持較遠安全射程風箏，按下 [V] 散開躲圈時額外拉大 0.75 格安全半徑'
        })
    });

    function normalizeFormationId(id) {
        if (typeof id !== 'string') return 'iron_guard';
        var s = id.trim();
        return Object.prototype.hasOwnProperty.call(SQUAD_FORMATIONS, s) ? s : 'iron_guard';
    }

    function getFormationSpec(id) {
        return SQUAD_FORMATIONS[normalizeFormationId(id)];
    }

    function getNextFormationId(id) {
        var cur = normalizeFormationId(id);
        var idx = SQUAD_FORMATION_ORDER.indexOf(cur);
        return SQUAD_FORMATION_ORDER[(idx + 1) % SQUAD_FORMATION_ORDER.length];
    }

    // 自動放技能開關：記在瀏覽器，預設關閉
    function loadAutoCast(storage) {
        try {
            var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
            return !!st && st.getItem(AUTOCAST_STORAGE_KEY) === '1';
        } catch (e) {
            return false;
        }
    }

    function toggleAutoCast(engine, showToast, storage) {
        var on = engine.setAutoCast(!engine.state.autoCast);
        if (on && !engine.state.autoCombat) engine.setAutoCombat(true);
        try {
            var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
            if (st) st.setItem(AUTOCAST_STORAGE_KEY, on ? '1' : '0');
        } catch (e) {}
        if (typeof showToast === 'function') showToast(on ? '已開啟自動放技能' : '已關閉自動放技能', on ? '#4ade80' : '#fbbf24');
        return on;
    }

    /** 手機「主技」：目標蓄力中改放斷招技，其餘時候放第 2 格 */
    function getMobileMainSlot(engine, combatApi) {
        var t = engine.state.mobs.find(function (m) { return m.uid === engine.state.targetMobUid; });
        var intr = t && t.castState ? combatApi.getInterruptSlotForClass(engine.getHotbarSkills()) : null;
        return intr ? intr.slot : 2;
    }

    function loadSavedFormation(storage) {
        try {
            var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
            if (!st || typeof st.getItem !== 'function') return 'iron_guard';
            var raw = st.getItem(FORMATION_STORAGE_KEY);
            return normalizeFormationId(raw);
        } catch (e) {
            return 'iron_guard';
        }
    }

    function trySaveFormation(id, storage) {
        var fid = normalizeFormationId(id);
        try {
            var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
            if (!st || typeof st.setItem !== 'function') return false;
            st.setItem(FORMATION_STORAGE_KEY, fid);
            return true;
        } catch (e) {
            return false;
        }
    }

    function saveFormation(id, storage) {
        var fid = normalizeFormationId(id);
        trySaveFormation(fid, storage);
        return fid;
    }

    var SQUAD_ORDER_DEFS = Object.freeze({
        focus_burst: Object.freeze({
            id: 'focus_burst',
            key: 'Z',
            shortLabel: '集火',
            name: '集火強攻',
            durSec: 8.0,
            cdSec: 18.0,
            dmgMult: 1.15,
            speedMult: 1.15,
            cdHalveRatio: 0.5,
            color: '#fbbf24',
            tip: '全體分身傭兵傷害 +15%、移速 +15%、立即縮減職業技能冷卻 50% 全力集火 [Z]'
        }),
        guard_leader: Object.freeze({
            id: 'guard_leader',
            key: 'X',
            shortLabel: '護主',
            name: '護主防守',
            durSec: 8.0,
            cdSec: 18.0,
            playerBarrierSec: 4.5,
            playerBarrierMult: 0.75,
            color: '#67e8f9',
            tip: '騎士／戰士強制嘲諷扛正面、法師立即替主角套上聖結界減傷 25% 並優先補血 [X]'
        }),
        hold_cover: Object.freeze({
            id: 'hold_cover',
            key: 'C',
            shortLabel: '掩體',
            name: '掩體保命',
            durSec: 6.0,
            cdSec: 16.0,
            healPct: 0.08,
            safeDist: 7.2,
            color: '#86efac',
            tip: '全隊自動躲向最近掩體柱後方（無柱則拉開安全距離）並回復 8% 生命 [C]'
        })
    });

    function normalizeClassKey(cls, form, attackKind) {
        var s = String(cls || '').trim().toLowerCase();
        var f = String(form || '').trim();
        if (s === 'royal' || s === '王族' || s.indexOf('王族') >= 0 || f === '王子' || f === '公主') return 'royal';
        if (s === 'knight' || s === '騎士' || s.indexOf('騎士') >= 0) {
            if (s.indexOf('龍') >= 0 || f.indexOf('龍騎') >= 0) return 'dragon';
            return 'knight';
        }
        if (s === 'dragon' || s === '龍騎士' || s.indexOf('龍騎') >= 0 || f.indexOf('龍騎') >= 0) return 'dragon';
        if (s === 'dark' || s === '黑暗妖精' || s === '黑妖' || s.indexOf('黑') >= 0 || f.indexOf('黑暗妖精') >= 0) return 'dark';
        if (s === 'elf' || s === '妖精' || s.indexOf('妖精') >= 0 || f.indexOf('妖精') >= 0) return 'elf';
        if (s === 'mage' || s === '法師' || s.indexOf('法師') >= 0 || f.indexOf('法師') >= 0) return 'mage';
        if (s === 'illusion' || s === '幻術師' || s === '幻術士' || s.indexOf('幻術') >= 0 || f.indexOf('幻術') >= 0) return 'illusion';
        if (s === 'warrior' || s === '戰士' || s.indexOf('戰士') >= 0 || f.indexOf('戰士') >= 0) return 'warrior';
        if (attackKind === 'mage') return 'mage';
        if (attackKind === 'ranged') return 'elf';
        return '';
    }

    function getClassSpec(cls, form, attackKind) {
        var key = normalizeClassKey(cls, form, attackKind);
        return key ? (CLASS_AI_SPECS[key] || null) : null;
    }

    /**
     * 依八大職業角色定位與小隊陣型計算專屬圍攻站位（黑暗妖精繞背、騎士正面扛線、妖精與遠程依陣型拉距風箏）
     */
    function resolveClassSiegeSpot(comp, tgt, player, map, canWalkPoint, defaultSpot, formationId) {
        if (!comp || !tgt || comp.kind !== 'merc') return defaultSpot;
        var spec = getClassSpec(comp.cls, comp.form, comp.attackKind);
        if (!spec) return defaultSpot;
        var fSpec = getFormationSpec(formationId);
        var baseAng = Math.atan2(player.v - tgt.v, player.u - tgt.u);
        // P0-1 修正：對齊 GILTAS_SIEGE_RADIUS (2.5)，確保巨型王 (hitboxRadius=3.6) 站位半徑明顯小於 holdDist (3.0) 不卡 CHASE
        var reachBase = tgt.hitboxRadius > 0 ? Math.max(2.4, tgt.hitboxRadius - 1.1) : 1.35;

        if (spec.role === 'front_tank') {
            // 騎士主動卡在主角與首領之間偏向正面角度，搶先吃刀扛傷
            var tankAng = baseAng + ((comp.slotIdx % 2 ? 1 : -1) * 0.24);
            var tu = tgt.u + Math.cos(tankAng) * reachBase;
            var tv = tgt.v + Math.sin(tankAng) * reachBase;
            if (!map || canWalkPoint(tu, tv)) return { u: tu, v: tv };
            return defaultSpot;
        }

        if (spec.role === 'flank_back') {
            // 黑暗妖精繞至首領背後（相對主角方向 +PI），避開正面扇形噴吐
            var offsets = [Math.PI, Math.PI + 0.45, Math.PI - 0.45, Math.PI + 0.9, Math.PI - 0.9];
            for (var oi = 0; oi < offsets.length; oi++) {
                var ba = baseAng + offsets[oi];
                var bu = tgt.u + Math.cos(ba) * (reachBase + 0.15);
                var bv = tgt.v + Math.sin(ba) * (reachBase + 0.15);
                if (!map || canWalkPoint(bu, bv)) return { u: bu, v: bv };
            }
            return defaultSpot;
        }

        if (spec.role === 'back_kite' || (fSpec.id === 'agile_kite' && spec.role === 'back_support')) {
            // 妖精（與靈活風箏陣型下的法師／幻術）維持安全外圈，避免貼王吃正面順劈
            var maxRange = Math.max(comp.atkRange || 5.5, 4.5);
            var desiredR = (spec.kiteIdealDist || 4.8) + (fSpec.kiteDistBonus || 0);
            var kiteR = Math.min(desiredR, maxRange * 0.94);
            var ka = baseAng + ((comp.slotIdx % 2 ? 1 : -1) * (0.38 + (comp.slotIdx % 3) * 0.22));
            var ku = tgt.u + Math.cos(ka) * kiteR;
            var kv = tgt.v + Math.sin(ka) * kiteR;
            if (!map || canWalkPoint(ku, kv)) return { u: ku, v: kv };
            return defaultSpot;
        }

        return defaultSpot;
    }

    /**
     * P1-5 黑暗妖精進入射程後若仍在首領正面（與主角夾角小於 105°），主動沿圓弧繞至背側
     */
    function computeDarkFlankStep(comp, tgt, player, map, canWalkPoint) {
        if (!comp || !tgt || !player || comp.kind !== 'merc') return null;
        var spec = getClassSpec(comp.cls, comp.form, comp.attackKind);
        if (!spec || spec.role !== 'flank_back') return null;
        var px = player.u - tgt.u;
        var py = player.v - tgt.v;
        var pLen = Math.hypot(px, py);
        var cx = comp.u - tgt.u;
        var cy = comp.v - tgt.v;
        var cLen = Math.hypot(cx, cy);
        if (pLen < 0.05 || cLen < 0.05) return null;
        var cosAng = (px * cx + py * cy) / (pLen * cLen);
        // cosAng <= -0.25 表示已在王背後超過 105° 安全側翼
        if (cosAng <= -0.25) return null;
        var targetSpot = resolveClassSiegeSpot(comp, tgt, player, map, canWalkPoint, null);
        if (!targetSpot) return null;
        var reachR = tgt.hitboxRadius > 0 ? Math.max(2.55, tgt.hitboxRadius - 0.95) : 1.45;
        var curAng = Math.atan2(cy, cx);
        var dstAng = Math.atan2(targetSpot.v - tgt.v, targetSpot.u - tgt.u);
        var diff = dstAng - curAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        var stepAng = curAng + (diff >= 0 ? 1 : -1) * Math.min(Math.abs(diff), 0.72);
        var su = tgt.u + Math.cos(stepAng) * reachR;
        var sv = tgt.v + Math.sin(stepAng) * reachR;
        if (!map || canWalkPoint(su, sv)) return { u: su, v: sv };
        return (!map || canWalkPoint(targetSpot.u, targetSpot.v)) ? targetSpot : null;
    }

    /**
     * 妖精（以及靈活風箏陣型下的法師／幻術）貼王過近時自動向安全外圈微退一步風箏
     * 嚴格夾緊 minD < targetDist - 0.65，確保對巨型王（吉爾塔斯／巴拉卡斯）絕不卡在 CHASE 狀態
     */
    function computeElfKiteStep(comp, tgt, map, canWalkPoint, formationId) {
        if (!comp || !tgt || comp.kind !== 'merc') return null;
        var spec = getClassSpec(comp.cls, comp.form, comp.attackKind);
        if (!spec) return null;
        var fSpec = getFormationSpec(formationId);
        var isKiter = spec.role === 'back_kite' || (fSpec.id === 'agile_kite' && spec.role === 'back_support');
        if (!isKiter) return null;
        var dx = comp.u - tgt.u;
        var dy = comp.v - tgt.v;
        var dist = Math.hypot(dx, dy);
        var maxReach = Math.max(tgt.hitboxRadius || 0, comp.atkRange || 5.5);
        var targetDist = Math.min((spec.kiteIdealDist || 4.8) + (fSpec.kiteDistBonus || 0), maxReach * 0.94);
        var rawMin = (tgt.hitboxRadius > 0 ? tgt.hitboxRadius + 0.4 : (spec.kiteMinDist || 2.6)) + (fSpec.id === 'agile_kite' ? 0.55 : 0);
        var minD = Math.min(rawMin, targetDist - 0.65);
        if (minD <= 0.8 || dist >= minD) return null;
        var ang = dist > 0.05 ? Math.atan2(dy, dx) : (comp.slotIdx || 1) * 1.1;
        var candAngles = [ang, ang + 0.5, ang - 0.5, ang + 1.0, ang - 1.0];
        for (var i = 0; i < candAngles.length; i++) {
            var gu = tgt.u + Math.cos(candAngles[i]) * targetDist;
            var gv = tgt.v + Math.sin(candAngles[i]) * targetDist;
            if (!map || canWalkPoint(gu, gv)) return { u: gu, v: gv };
        }
        return null;
    }

    function isSafeCoverPoint(map, canWalkPoint, u, v) {
        if (map) {
            if (!canWalkPoint(u, v)) return false;
            if (typeof map.getGround === 'function') {
                // GROUND.LAVA_EDGE === 7，嚴禁把隊員送進熔岩裂縫帶
                if (map.getGround(Math.floor(u), Math.floor(v)) === 7) return false;
            }
        }
        return true;
    }

    /**
     * 計算 [C] 掩體保命指令之安全躲柱目標點（躲在 terrainCover 掩體柱背對首領側，並排除熔岩危險格）
     */
    function resolveCoverHoldSpot(comp, boss, map, canWalkPoint, player) {
        var ref = boss || player;
        if (!ref) return { u: comp.u, v: comp.v };
        var pillars = (map && Array.isArray(map.coverPillars))
            ? map.coverPillars.filter(function (p) { return p && p.terrainCover && !p.destroyed; })
            : [];
        var best = null;
        var bestScore = Infinity;
        var slotN = comp.slotIdx || 0;
        var sideOff = ((slotN % 5) - 2) * 0.16;
        var radOff = Math.floor(slotN / 5) * 0.32;
        var candSpecs = [
            { r: 1.55 + radOff, a: sideOff },
            { r: 1.75 + radOff, a: 0 },
            { r: 1.90, a: sideOff },
            { r: 1.65, a: sideOff ? -sideOff : 0.25 },
            { r: 2.15, a: 0 },
            { r: 1.45, a: 0.24 },
            { r: 1.45, a: -0.24 }
        ];
        for (var i = 0; i < pillars.length; i++) {
            var pl = pillars[i];
            var ang = Math.atan2(pl.v - ref.v, pl.u - ref.u);
            var picked = null;
            for (var ci = 0; ci < candSpecs.length; ci++) {
                var cs = candSpecs[ci];
                var su = pl.u + Math.cos(ang + cs.a) * cs.r;
                var sv = pl.v + Math.sin(ang + cs.a) * cs.r;
                if (isSafeCoverPoint(map, canWalkPoint, su, sv)) {
                    picked = { u: su, v: sv };
                    break;
                }
            }
            if (!picked) continue;
            var score = Math.hypot(picked.u - comp.u, picked.v - comp.v);
            if (score < bestScore) {
                bestScore = score;
                best = { u: picked.u, v: picked.v, pillarLabel: pl.label || '掩體柱' };
            }
        }
        if (best) return best;

        // 場地無可用掩體柱時：拉開至首領外緣安全距離，同時嚴格排除熔岩格
        var safeD = SQUAD_ORDER_DEFS.hold_cover.safeDist;
        var baseAng = Math.atan2(comp.v - ref.v, comp.u - ref.u) + ((comp.slotIdx || 0) % 2 ? 0.25 : -0.25);
        for (var k = 0; k < 10; k++) {
            var a = baseAng + (k % 2 ? 1 : -1) * Math.floor(k / 2) * 0.45;
            var eu = ref.u + Math.cos(a) * safeD;
            var ev = ref.v + Math.sin(a) * safeD;
            if (isSafeCoverPoint(map, canWalkPoint, eu, ev)) return { u: eu, v: ev, pillarLabel: '' };
        }
        return { u: comp.u, v: comp.v, pillarLabel: '' };
    }

    /**
     * 八大職業分身傭兵自動判斷並施放職業招牌戰術技（回傳 true 表示本步已施放技能）
     */
    function tryCastClassTacticSkill(hooks, comp, tgt) {
        if (!hooks || !comp || !tgt || comp.kind !== 'merc') return false;
        if (comp.classSkillCd > 0) return false;
        var spec = getClassSpec(comp.cls, comp.form, comp.attackKind);
        if (!spec) return false;

        var nowSec = hooks.nowSec;
        var isSilenced = comp.silenceUntil > nowSec;
        var isMagicCls = spec.cls === 'mage' || spec.cls === 'illusion';
        if (isSilenced && isMagicCls) return false;

        var dist = hooks.dist2D(comp.u, comp.v, tgt.u, tgt.v);
        var reach = hooks.reachTo(tgt, Math.max(comp.atkRange || 1.8, isMagicCls ? 5.2 : 2.1));
        var orderActive = hooks.activeOrderId || '';
        var cdScale = (orderActive === 'focus_burst') ? 0.65 : 1.0;

        // 1. 騎士：正面挑釁＋堅固防護＋首領蓄力時主動嘗試衝擊之暈斷招
        // 非蓄力期間只要騎士與主角血量皆安全（且非集火／護主指令），優先保留冷卻等待首領蓄力搶斷
        if (spec.cls === 'knight') {
            if (dist > reach + 0.8) return false;
            var kHpPct = comp.mhp > 0 ? (comp.hp / comp.mhp) : 1;
            var pHpPctK = (hooks.player && hooks.player.mhp > 0) ? (hooks.player.hp / hooks.player.mhp) : 1;
            var bossNoCast = tgt.role === 'boss' && !tgt.castState;
            // 破綻總攻下騎士僅在真實斷招破綻期（staggerUntil > nowSec）主動出手，平時仍保留暈技抓蓄力斷招
            var isBurstWindow = hooks.formationId === 'break_burst' && !!(tgt.staggerUntil && tgt.staggerUntil > nowSec);
            if (bossNoCast && !isBurstWindow && kHpPct > 0.55 && pHpPctK > 0.70 && orderActive !== 'focus_burst' && orderActive !== 'guard_leader') {
                return false;
            }
            comp.tauntUntil = nowSec + spec.tauntDurSec;
            comp.guardReduceUntil = nowSec + spec.dmgReduceDurSec;
            comp.guardReduceMult = spec.dmgReduceMult;
            comp.classSkillCd = spec.cdSec * cdScale;
            var interrupted = false;
            if (tgt.castState && typeof hooks.tryInterruptTarget === 'function') {
                interrupted = !!hooks.tryInterruptTarget(tgt, comp);
            }
            var kDmg = hooks.computeScaledStrike(comp, tgt, 1.35, { melee: true, heavy: true });
            hooks.emitSkill({
                comp: comp, tgt: tgt, cls: spec.cls,
                skillId: spec.skillId, skillName: interrupted ? '衝擊之暈・斷招' : '衝擊之暈・堅固防護',
                fxId: spec.fxId, color: spec.color, dmg: kDmg,
                note: interrupted ? '成功中斷首領詠唱並暈眩拉穩仇恨' : '嘲諷扛線並減傷 28%'
            });
            return true;
        }

        // 2. 法師：首領蓄力或主角／隊友低血先套聖結界，否則轟出流星雨
        if (spec.cls === 'mage') {
            var bossCasting = !!(tgt.castState && tgt.role === 'boss');
            var pHpPct = hooks.player.mhp > 0 ? (hooks.player.hp / hooks.player.mhp) : 1;
            if ((bossCasting || pHpPct < 0.68 || orderActive === 'guard_leader') && (hooks.player.mercBarrierUntil || 0) <= nowSec + 0.5) {
                hooks.player.mercBarrierUntil = nowSec + spec.barrierDurSec;
                hooks.player.mercBarrierMult = spec.barrierReduceMult;
                comp.classSkillCd = spec.cdSec * cdScale;
                hooks.emitSkill({
                    comp: comp, tgt: hooks.player, cls: spec.cls,
                    skillId: 'sk_immune', skillName: spec.barrierName,
                    fxId: spec.barrierFxId, color: '#67e8f9', dmg: 0, isSupport: true,
                    note: '為主角套上 4.5 秒聖結界（減傷 25%）'
                });
                return true;
            }
            if (dist > reach + 1.0) return false;
            comp.classSkillCd = spec.cdSec * cdScale;
            var mDmg = hooks.computeScaledMagic(comp, tgt, spec.dmgMult, { ele: 'fire' });
            hooks.emitSkill({
                comp: comp, tgt: tgt, cls: spec.cls,
                skillId: spec.skillId, skillName: spec.skillName,
                fxId: spec.fxId, color: spec.color, dmg: mDmg,
                note: '高爆發火系流星雨轟擊'
            });
            return true;
        }

        // 3. 妖精：遠程三重矢 3 連射（被反傷擊倒立即停止後續箭矢）
        if (spec.cls === 'elf') {
            if (dist > reach + 0.6) return false;
            comp.classSkillCd = spec.cdSec * cdScale;
            var totalElf = 0;
            var elfHits = 0;
            for (var ei = 0; ei < spec.hits; ei++) {
                if (tgt.state === 'dead' || tgt.hp <= 0) break;
                if (comp.state === 'DOWNED' || comp.hp <= 0) break;
                totalElf += hooks.computeScaledStrike(comp, tgt, spec.hitMult, { ranged: true, heavy: ei === 2 });
                elfHits++;
            }
            hooks.emitSkill({
                comp: comp, tgt: tgt, cls: spec.cls,
                skillId: spec.skillId, skillName: spec.skillName,
                fxId: spec.fxId, color: spec.color, dmg: totalElf, hits: elfHits,
                note: '遠程三連矢壓制'
            });
            return true;
        }

        // 4. 黑暗妖精：繞背破壞盔甲（全隊增傷 +14%）
        if (spec.cls === 'dark') {
            if (dist > reach + 0.8) return false;
            comp.classSkillCd = spec.cdSec * cdScale;
            tgt.mercArmorBreakUntil = Math.max(tgt.mercArmorBreakUntil || 0, nowSec + spec.debuffDurSec);
            tgt.mercArmorBreakAmp = Math.max(tgt.mercArmorBreakAmp || 0, spec.debuffAmp);
            var dDmg = hooks.computeScaledStrike(comp, tgt, spec.dmgMult, { melee: true, crit: true, heavy: true });
            hooks.emitSkill({
                comp: comp, tgt: tgt, cls: spec.cls,
                skillId: spec.skillId, skillName: spec.skillName,
                fxId: spec.fxId, color: spec.color, dmg: dDmg,
                note: '繞背破甲：全隊對目標傷害 +14%'
            });
            return true;
        }

        // 5. 王族：吹響灼熱武器全隊戰歌＋精準標記
        if (spec.cls === 'royal') {
            comp.classSkillCd = spec.cdSec * cdScale;
            hooks.setTeamRoyalBanner(nowSec + spec.buffDurSec, spec.teamExtraDmg, spec.teamHitBonus);
            tgt.preciseUntil = Math.max(tgt.preciseUntil || 0, nowSec + 5.0);
            tgt.preciseAmp = Math.max(tgt.preciseAmp || 0, 0.12);
            hooks.emitSkill({
                comp: comp, tgt: hooks.player, cls: spec.cls,
                skillId: spec.skillId, skillName: spec.skillName,
                fxId: spec.fxId, color: spec.color, dmg: 0, isSupport: true,
                note: '全隊戰歌：傷害 +6、命中 +4、標記破綻'
            });
            return true;
        }

        // 6. 龍騎士：三連屠宰者＋吸血續航（被反傷擊倒立即停手且不回血，hits 回報實際出手數）
        if (spec.cls === 'dragon') {
            if (dist > reach + 0.8) return false;
            comp.classSkillCd = spec.cdSec * cdScale;
            var totalDrag = 0;
            var dragHits = 0;
            for (var di = 0; di < spec.hits; di++) {
                if (tgt.state === 'dead' || tgt.hp <= 0) break;
                if (comp.state === 'DOWNED' || comp.hp <= 0) break;
                totalDrag += hooks.computeScaledStrike(comp, tgt, spec.hitMult, { melee: true, heavy: di === 2 });
                dragHits++;
            }
            var leech = 0;
            if (comp.state !== 'DOWNED' && comp.hp > 0) {
                leech = Math.min(comp.mhp - comp.hp, Math.max(0, Math.floor(totalDrag * spec.leechRatio)));
                if (leech > 0) comp.hp += leech;
            }
            hooks.emitSkill({
                comp: comp, tgt: tgt, cls: spec.cls,
                skillId: spec.skillId, skillName: spec.skillName,
                fxId: spec.fxId, color: spec.color, dmg: totalDrag, hits: dragHits,
                note: leech > 0 ? ('三連斬擊並汲取 +' + leech + ' HP') : '三連屠宰者斬擊'
            });
            return true;
        }

        // 7. 幻術士：無視半數魔抗心靈破壞＋首領攻擊 -12%
        if (spec.cls === 'illusion') {
            if (dist > reach + 1.0) return false;
            comp.classSkillCd = spec.cdSec * cdScale;
            tgt.mindWeakUntil = Math.max(tgt.mindWeakUntil || 0, nowSec + spec.weakenDurSec);
            tgt.mindWeakMult = Math.min(tgt.mindWeakMult || 1, spec.weakenMult);
            var iDmg = hooks.computeScaledMagic(comp, tgt, spec.dmgMult, { ignoreHalfMr: true, ele: 'magic' });
            hooks.emitSkill({
                comp: comp, tgt: tgt, cls: spec.cls,
                skillId: spec.skillId, skillName: spec.skillName,
                fxId: spec.fxId, color: spec.color, dmg: iDmg,
                note: '無視半數魔抗並削弱首領傷害 12%'
            });
            return true;
        }

        // 8. 戰士：泰坦裂地重劈（額外部位傷害）＋半血觸發泰坦狂怒
        if (spec.cls === 'warrior') {
            if (dist > reach + 0.8) return false;
            comp.classSkillCd = spec.cdSec * cdScale;
            var lowHp = comp.mhp > 0 && (comp.hp / comp.mhp) <= spec.berserkHpPct;
            if (lowHp) {
                comp.guardReduceUntil = nowSec + spec.berserkDurSec;
                comp.guardReduceMult = spec.berserkReduceMult;
            }
            var wDmg = hooks.computeScaledStrike(comp, tgt, spec.dmgMult, { melee: true, heavy: true, partDmgMult: spec.partDmgMult });
            hooks.emitSkill({
                comp: comp, tgt: tgt, cls: spec.cls,
                skillId: spec.skillId, skillName: lowHp ? '泰坦裂地・狂怒' : spec.skillName,
                fxId: spec.fxId, color: spec.color, dmg: wDmg,
                note: lowHp ? '雙斧裂地破部位並觸發泰坦減傷 22%' : '雙斧裂地重劈強化破部位'
            });
            return true;
        }

        return false;
    }

    function safeNonNegFinite(v) {
        if (typeof v !== 'number' && typeof v !== 'string') return 0;
        var n = Number(v);
        return (isFinite(n) && n > 0) ? Math.min(n, 1e12) : 0;
    }

    /**
     * v6.4.0《戰報敗因與亮點白話診斷》— 純函式，對齊 rpg-boss-hall.js 真實欄位，無明顯訊號回 null 不硬湊
     */
    function diagnoseBattleReport(report, currentFormationId) {
        if (!report || typeof report !== 'object') return null;
        var curF = normalizeFormationId(currentFormationId || report.squadFormation);
        var members = Array.isArray(report.members) ? report.members : [];
        var mech = (report.mechanics && typeof report.mechanics === 'object') ? report.mechanics : {};
        var isWin = report.outcome === 'victory';

        var totalInterrupts = 0;
        var totalDodges = 0;
        var totalDowned = 0;
        var partnerDowned = 0;
        var partnerCount = 0;
        var totalTaken = 0;
        var playerTaken = 0;
        for (var i = 0; i < members.length; i++) {
            var m = members[i];
            if (!m || typeof m !== 'object') continue;
            var isPl = !!(m.uid === 'player' || m.isPlayer);
            totalInterrupts += safeNonNegFinite(m.interrupts);
            totalDodges += safeNonNegFinite(m.dodges);
            var dn = safeNonNegFinite(m.downedCount);
            totalDowned += dn;
            if (!isPl) {
                partnerCount++;
                partnerDowned += dn;
            }
            var tk = safeNonNegFinite(m.damageTaken);
            totalTaken += tk;
            if (isPl) playerTaken += tk;
        }
        var hasPartners = partnerCount > 0;
        var rawHpPct = report.bossHpPct;
        var bossHpPct = (typeof rawHpPct === 'number' && isFinite(rawHpPct) && rawHpPct > 0)
            ? Math.max(1, Math.min(100, Math.round(rawHpPct)))
            : null;

        if (!isWin) {
            // 1. 範圍／紅圈重擊吃太多（通用全 10 王之 playerCastHitsTaken ＋ 克特 shieldBashHits / judgmentVictims）
            var castHits = safeNonNegFinite(mech.playerCastHitsTaken);
            var kurtBash = safeNonNegFinite(mech.shieldBashHits);
            var kurtJudg = safeNonNegFinite(mech.judgmentVictims);
            var aoeHits = Math.max(castHits, kurtBash + kurtJudg);
            if (aoeHits >= 2) {
                var fKite = SQUAD_FORMATIONS.agile_kite;
                var hitText = (castHits >= 2)
                    ? ('主角吃下 ' + Math.round(castHits) + ' 次首領蓄力範圍技')
                    : ('隊伍累計承受 ' + Math.round(aoeHits) + ' 人次首領範圍重擊');
                return {
                    outcome: 'defeat',
                    code: 'aoe_heavy',
                    headline: '範圍重擊承傷過多',
                    detail: hitText + '，建議善用 [Q] 瞬移／[V] 散開躲圈' + (hasPartners ? ('，並切換【' + fKite.name + '】拉大散開半徑。') : '。'),
                    suggestedFormation: hasPartners ? fKite.id : null,
                    suggestedFormationName: hasPartners ? fKite.name : '',
                    canSwitchFormation: hasPartners && curF !== fKite.id
                };
            }
            // 2. 蓄力未被中斷導致滅團（涵蓋全部 10 王與傲塔：取 channelInterrupts 與全隊真實 interrupts 較大值）
            var chRel = safeNonNegFinite(mech.channelReleased);
            var realInts = Math.max(safeNonNegFinite(mech.channelInterrupts), totalInterrupts);
            if (chRel >= 1 && realInts === 0) {
                var fBurstC = SQUAD_FORMATIONS.break_burst;
                return {
                    outcome: 'defeat',
                    code: 'missed_interrupt',
                    headline: '致命蓄力未成功斷招',
                    detail: '首領完整釋放 ' + Math.round(chRel) + ' 次蓄力技（斷招 0 次），建議留暈技抓紅圈斷招' + (hasPartners ? ('，並搭配【' + fBurstC.name + '】於破綻期集中火力。') : '。'),
                    suggestedFormation: hasPartners ? fBurstC.id : null,
                    suggestedFormationName: hasPartners ? fBurstC.name : '',
                    canSwitchFormation: hasPartners && curF !== fBurstC.id
                };
            }
            // 3. 首領（或風木破門後守護塔）殘血 <= 25%，僅差臨門一腳
            if (bossHpPct != null && bossHpPct <= 25) {
                var fBurstR = SQUAD_FORMATIONS.break_burst;
                return {
                    outcome: 'defeat',
                    code: 'close_call',
                    headline: '僅差臨門一腳（剩餘 ' + bossHpPct + '% 血量）',
                    detail: '距離擊破只剩最後 ' + bossHpPct + '%！' + (hasPartners ? ('建議切換【' + fBurstR.name + '】把握破綻期集中火力一舉拿下。') : '建議備妥爆發技能與藥水再戰一次。'),
                    suggestedFormation: hasPartners ? fBurstR.id : null,
                    suggestedFormationName: hasPartners ? fBurstR.name : '',
                    canSwitchFormation: hasPartners && curF !== fBurstR.id
                };
            }
            // 4. 夥伴重傷多次（排除主角自身）或主角承傷占比過高
            if (hasPartners && (partnerDowned >= 2 || (totalTaken > 0 && (playerTaken / totalTaken) >= 0.65))) {
                var fGuard = SQUAD_FORMATIONS.iron_guard;
                var pctShare = totalTaken > 0 ? Math.min(100, Math.round((playerTaken / totalTaken) * 100)) : 0;
                return {
                    outcome: 'defeat',
                    code: 'frontline_pressure',
                    headline: '正面承傷壓力過重',
                    detail: partnerDowned >= 2
                        ? ('夥伴累計重傷 ' + Math.round(partnerDowned) + ' 次，建議切換【' + fGuard.name + '】並適時按 [X] 護主套上聖結界穩住血線。')
                        : ('主角承受全隊 ' + pctShare + '% 傷害，建議切換【' + fGuard.name + '】讓坦職分攤正面仇恨。'),
                    suggestedFormation: fGuard.id,
                    suggestedFormationName: fGuard.name,
                    canSwitchFormation: curF !== fGuard.id
                };
            }
            return null;
        }

        // 勝利亮點復盤（僅在有明確戰術亮點時顯示，絕不硬湊）
        if (totalInterrupts >= 2) {
            return {
                outcome: 'victory',
                code: 'great_interrupts',
                headline: '關鍵斷招精準控場',
                detail: '全隊累計成功斷招 ' + Math.round(totalInterrupts) + ' 次，有效瓦解首領致命蓄力節奏！',
                suggestedFormation: null,
                suggestedFormationName: '',
                canSwitchFormation: false
            };
        }
        var dodgeBar = Math.max(4, members.length * 2);
        if (totalDodges >= dodgeBar && totalDowned === 0) {
            return {
                outcome: 'victory',
                code: 'clean_dodges',
                headline: '零倒地精準閃招',
                detail: '全場零倒地且累計閃避 ' + Math.round(totalDodges) + ' 人次危險範圍技，走位流暢！',
                suggestedFormation: null,
                suggestedFormationName: '',
                canSwitchFormation: false
            };
        }
        if (totalDowned === 0 && hasPartners) {
            return {
                outcome: 'victory',
                code: 'zero_downed',
                headline: '全員零倒地完勝',
                detail: '小隊全員零重傷通關，陣型【' + getFormationSpec(curF).name + '】配合穩定！',
                suggestedFormation: null,
                suggestedFormationName: '',
                canSwitchFormation: false
            };
        }
        return null;
    }

    /**
     * 供 HUD 一行同步 [Z][X][C] 三顆一鍵戰術指令按鈕與小隊陣型鈕文字、啟動發光與冷卻狀態
     */
    function syncOrderButtonsDom(barEl, orderSnap, isDead, hasAliveComp, formationId) {
        if (!barEl) return;
        if (orderSnap) {
            for (var i = 0; i < SQUAD_ORDER_ORDER.length; i++) {
                var oid = SQUAD_ORDER_ORDER[i];
                var def = SQUAD_ORDER_DEFS[oid];
                var btn = barEl.querySelector('[data-squad-order="' + oid + '"]');
                if (!btn || !def) continue;
                var isAct = orderSnap.activeId === oid && (orderSnap.remainingSec || 0) > 0.05;
                var cdLeft = (orderSnap.cds && orderSnap.cds[oid]) ? Number(orderSnap.cds[oid]) : 0;
                var disabled = !!(isDead || !hasAliveComp);
                btn.disabled = disabled;
                btn.classList.toggle('is-active', isAct);
                btn.classList.toggle('is-cd', !isAct && (cdLeft > 0.05 || disabled));
                var txt = isAct
                    ? ('[' + def.key + '] ' + def.shortLabel + ' ' + Number(orderSnap.remainingSec).toFixed(1) + 's')
                    : (cdLeft > 0.05 ? ('[' + def.key + '] ' + def.shortLabel + ' ' + Math.ceil(cdLeft) + 's') : ('[' + def.key + '] ' + def.shortLabel));
                if (btn.textContent !== txt) btn.textContent = txt;
            }
        }
        var fBtn = barEl.querySelector('[data-squad-formation]');
        if (fBtn) {
            var fSpec = getFormationSpec(formationId);
            var fDis = !hasAliveComp;
            if (fBtn.disabled !== fDis) fBtn.disabled = fDis;
            var fTxt = fSpec.hudLabel || ('陣:' + fSpec.shortLabel.slice(0, 2));
            if (fBtn.textContent !== fTxt) fBtn.textContent = fTxt;
            var fTip = fDis ? '目前沒有存活同行夥伴可套用小隊陣型' : fSpec.tip;
            if (fBtn.title !== fTip) fBtn.title = fTip;
            if (fBtn.getAttribute('data-formation-id') !== fSpec.id) {
                fBtn.setAttribute('data-formation-id', fSpec.id);
                fBtn.style.borderColor = fSpec.color;
            }
        }
    }

    function handleOrderBarClick(ev, engine, showToast, syncHud, triggerOrder, isModalOpenFn) {
        if (typeof isModalOpenFn === 'function' && isModalOpenFn()) return false;
        var fb = ev && ev.target && ev.target.closest ? ev.target.closest('[data-squad-formation]') : null;
        if (fb && !fb.disabled && engine && typeof engine.dispatchCommand === 'function') {
            if (typeof fb.blur === 'function') fb.blur();
            var curF = (engine.state && engine.state.squadFormation) || loadSavedFormation();
            var nextF = getNextFormationId(curF);
            var rF = engine.dispatchCommand({ type: 'set_squad_formation', formationId: nextF });
            if (rF && rF.ok) {
                var specF = getFormationSpec(nextF);
                if (typeof showToast === 'function') showToast('已切換小隊陣型：【' + specF.name + '】', specF.color || '#fde047');
                if (typeof syncHud === 'function') syncHud();
            }
            return true;
        }
        var b = ev && ev.target && ev.target.closest ? ev.target.closest('[data-squad-order]') : null;
        if (b && !b.disabled && typeof triggerOrder === 'function') {
            if (typeof b.blur === 'function') b.blur();
            triggerOrder(b.getAttribute('data-squad-order'));
            return true;
        }
        return false;
    }

    /**
     * v6.5.3 手機／觸控 2D 單手精簡操作列（共 9 顆中文觸控大鈕：補水／集火／散開／奧義／主技／治癒／加速／自動／自動技）
     */
    function syncMobileTouchBarDom(barEl, snapTac, player, hasAliveComp, engineState) {
        if (!barEl || !player) return;
        var isDead = !!player.dead;
        var potBtn = barEl.querySelector('[data-m-act="pot"]');
        if (potBtn) {
            var isUnlim = !!player.unlimitedPracticePot;
            var rawPot = Number(player.potions);
            var potN = (Number.isFinite(rawPot) && rawPot > 0) ? Math.floor(rawPot) : 0;
            var potDis = isDead || (!isUnlim && potN <= 0);
            if (potBtn.disabled !== potDis) potBtn.disabled = potDis;
            var potTxt = isUnlim ? '補水 ∞' : ('補水 ' + (potN > 99 ? '99+' : potN));
            if (potBtn.textContent !== potTxt) potBtn.textContent = potTxt;
        }
        var focBtn = barEl.querySelector('[data-m-act="focus"]');
        if (focBtn && snapTac && snapTac.squadOrder) {
            var ord = snapTac.squadOrder;
            var fAct = ord.activeId === 'focus_burst' && (ord.remainingSec || 0) > 0.05;
            var fCd = (ord.cds && ord.cds.focus_burst) ? Number(ord.cds.focus_burst) : 0;
            var fDis = isDead || !hasAliveComp;
            if (focBtn.disabled !== fDis) focBtn.disabled = fDis;
            focBtn.classList.toggle('is-active', fAct);
            var fTxt = fAct ? ('集火 ' + Number(ord.remainingSec).toFixed(0) + 's') : (fCd > 0.05 ? ('集火 ' + Math.ceil(fCd) + 's') : '集火');
            if (focBtn.textContent !== fTxt) focBtn.textContent = fTxt;
        }
        var scBtn = barEl.querySelector('[data-m-act="scatter"]');
        if (scBtn && snapTac && snapTac.squadScatter) {
            var sc = snapTac.squadScatter;
            var sAct = !!sc.active;
            var sCd = Number(sc.cdSec) || 0;
            var sDis = isDead || !hasAliveComp;
            if (scBtn.disabled !== sDis) scBtn.disabled = sDis;
            scBtn.classList.toggle('is-active', sAct);
            var sTxt = sAct ? '歸位' : (sCd > 0.05 ? ('散開 ' + Math.ceil(sCd) + 's') : '散開');
            if (scBtn.textContent !== sTxt) scBtn.textContent = sTxt;
        }
        var ultBtn = barEl.querySelector('[data-m-act="ult"]');
        if (ultBtn && snapTac && snapTac.synergy) {
            var sy = snapTac.synergy;
            var pct = Math.max(0, Math.min(100, Math.floor(Number(sy.pct) || 0)));
            var uReady = !!(sy.ready && !isDead);
            if (ultBtn.disabled !== !uReady) ultBtn.disabled = !uReady;
            ultBtn.classList.toggle('is-ready', uReady);
            var uTxt = uReady ? '奧義就緒' : ('奧義 ' + pct + '%');
            if (ultBtn.textContent !== uTxt) ultBtn.textContent = uTxt;
        }
        var cds = (player && player.skillCds) ? player.skillCds : {};
        var skBtn = barEl.querySelector('[data-m-act="skill"]');
        if (skBtn) {
            if (skBtn.disabled !== isDead) skBtn.disabled = isDead;
            var skTxt = '主技';
            if (skBtn.textContent !== skTxt) skBtn.textContent = skTxt;
        }
        var healBtn = barEl.querySelector('[data-m-act="heal"]');
        if (healBtn) {
            var hCd = Number(cds.sk_heal1) || 0;
            var hDis = isDead || hCd > 0.05;
            if (healBtn.disabled !== hDis) healBtn.disabled = hDis;
            var hTxt = hCd > 0.05 ? ('治癒 ' + Math.ceil(hCd) + 's') : '治癒';
            if (healBtn.textContent !== hTxt) healBtn.textContent = hTxt;
        }
        var hasteBtn = barEl.querySelector('[data-m-act="haste"]');
        if (hasteBtn) {
            var hsCd = Number(cds.item_speed_pot) || 0;
            var hsDis = isDead || hsCd > 0.05;
            if (hasteBtn.disabled !== hsDis) hasteBtn.disabled = hsDis;
            var hsTxt = hsCd > 0.05 ? ('加速 ' + Math.ceil(hsCd) + 's') : '加速';
            if (hasteBtn.textContent !== hsTxt) hasteBtn.textContent = hsTxt;
        }
        var castOn = !!(engineState && engineState.autoCast);
        var castTxt = castOn ? '自動技：開' : '自動技：關';
        [barEl.querySelector('[data-m-act="cast"]'), typeof document !== 'undefined' ? document.getElementById('rpg-etb-cast') : null].forEach(function (cb) {
            if (!cb) return;
            cb.classList.toggle('is-active', castOn);
            cb.classList.toggle('is-on', castOn);
            if (cb.textContent !== castTxt) cb.textContent = castTxt;
        });
        var autoBtn = barEl.querySelector('[data-m-act="auto"]');
        if (autoBtn) {
            var autoOn = !!(engineState && engineState.autoCombat);
            if (autoBtn.disabled !== isDead) autoBtn.disabled = isDead;
            autoBtn.classList.toggle('is-active', autoOn && !isDead);
            var aTxt = autoOn ? '自動：開' : '自動：關';
            if (autoBtn.textContent !== aTxt) autoBtn.textContent = aTxt;
        }
    }

    function handleMobileTouchBarClick(ev, actions, isModalOpenFn) {
        if (typeof isModalOpenFn === 'function' && isModalOpenFn()) return false;
        var btn = ev && ev.target && ev.target.closest ? ev.target.closest('[data-m-act]') : null;
        if (!btn || btn.disabled || !actions) return false;
        if (typeof btn.blur === 'function') btn.blur();
        var act = btn.getAttribute('data-m-act');
        if (act && typeof actions[act] === 'function') { actions[act](); return true; }
        return false;
    }

    var _hlTimer = null;
    function showHighlightBannerDom(hudLayer, title, sub, color) {
        if (!hudLayer) return;
        var el = hudLayer.querySelector('#rpg-highlight-banner');
        if (!el) return;
        var c = (typeof color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(color.trim())) ? color.trim() : '#fde047';
        var tEl = el.querySelector ? el.querySelector('.rpg-hl-t') : null;
        var sEl = el.querySelector ? el.querySelector('.rpg-hl-s') : null;
        if (tEl) {
            tEl.textContent = String(title || '');
            tEl.style.color = c;
        }
        if (sEl) {
            sEl.textContent = String(sub || '');
        }
        el.style.borderColor = c;
        el.classList.add('is-show');
        if (_hlTimer) clearTimeout(_hlTimer);
        _hlTimer = setTimeout(function () {
            _hlTimer = null;
            if (el) el.classList.remove('is-show');
        }, 1350);
    }

    function clearHighlightBannerTimer(hudLayer) {
        if (_hlTimer) { clearTimeout(_hlTimer); _hlTimer = null; }
        if (hudLayer && typeof hudLayer.querySelector === 'function') {
            var el = hudLayer.querySelector('#rpg-highlight-banner');
            if (el && el.classList) el.classList.remove('is-show');
            if (el && typeof el.querySelector === 'function') {
                var tEl = el.querySelector('.rpg-hl-t');
                var sEl = el.querySelector('.rpg-hl-s');
                if (tEl) tEl.textContent = '';
                if (sEl) sEl.textContent = '';
            }
        }
    }

    return {
        CLASS_KEYS: CLASS_KEYS,
        CLASS_AI_SPECS: CLASS_AI_SPECS,
        SQUAD_ORDER_ORDER: SQUAD_ORDER_ORDER,
        SQUAD_ORDER_DEFS: SQUAD_ORDER_DEFS,
        FORMATION_STORAGE_KEY: FORMATION_STORAGE_KEY,
        SQUAD_FORMATION_ORDER: SQUAD_FORMATION_ORDER,
        SQUAD_FORMATIONS: SQUAD_FORMATIONS,
        normalizeClassKey: normalizeClassKey,
        getClassSpec: getClassSpec,
        normalizeFormationId: normalizeFormationId,
        getFormationSpec: getFormationSpec,
        getNextFormationId: getNextFormationId,
        loadSavedFormation: loadSavedFormation,
        loadAutoCast: loadAutoCast,
        toggleAutoCast: toggleAutoCast,
        getMobileMainSlot: getMobileMainSlot,
        saveFormation: saveFormation,
        trySaveFormation: trySaveFormation,
        resolveClassSiegeSpot: resolveClassSiegeSpot,
        computeDarkFlankStep: computeDarkFlankStep,
        computeElfKiteStep: computeElfKiteStep,
        resolveCoverHoldSpot: resolveCoverHoldSpot,
        tryCastClassTacticSkill: tryCastClassTacticSkill,
        diagnoseBattleReport: diagnoseBattleReport,
        syncOrderButtonsDom: syncOrderButtonsDom,
        handleOrderBarClick: handleOrderBarClick,
        syncMobileTouchBarDom: syncMobileTouchBarDom,
        handleMobileTouchBarClick: handleMobileTouchBarClick,
        showHighlightBannerDom: showHighlightBannerDom,
        clearHighlightBannerTimer: clearHighlightBannerTimer
    };
});
