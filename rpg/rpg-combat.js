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
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_COMBAT = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-combat] init error:', e);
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

    var COMPANION_STATES = Object.freeze({
        FOLLOW: 'FOLLOW',
        CHASE: 'CHASE',
        ATTACK: 'ATTACK',
        HEAL: 'HEAL',
        DOWNED: 'DOWNED'
    });

    var TACTIC_MODES = Object.freeze({
        ASSIST: 'assist',
        GUARD: 'guard',
        HOLD: 'hold'
    });

    // 各職業正統技能／藥水定義表（嚴格對齊 js/00-data.js 與 js/01-drops-config.js skillReqLv）
    var SKILL_DEFS = Object.freeze({
        act_attack: { id: 'act_attack', name: '普攻鎖定', type: 'toggle_attack', mp: 0, cdSec: 0, range: 1.65, icon: '' },
        act_auto: { id: 'act_auto', name: '自動戰鬥', type: 'toggle_auto', mp: 0, cdSec: 0, icon: '' },
        item_red_pot: { id: 'item_red_pot', name: '紅色藥水', type: 'potion', mp: 0, cdSec: 0.5, healAmount: 35, icon: '' },
        item_home_scroll: { id: 'item_home_scroll', name: '回城卷軸', type: 'recall', mp: 0, cdSec: 2.0, icon: '' },
        sk_lightarrow: { id: 'sk_lightarrow', name: '光箭', type: 'magic_single', mp: 5, cdSec: 1.2, range: 6.0, ele: 'none', baseDice: [2, 8], tier: 1, icon: '' },
        sk_hell_fang: { id: 'sk_hell_fang', name: '地獄之牙', type: 'magic_single', mp: 6, cdSec: 1.6, range: 5.5, ele: 'earth', baseDice: [2, 10], dmgBase: 10, tier: 2, fxId: 'fx_hell_fang', icon: '' },
        sk_fireball: { id: 'sk_fireball', name: '火球術', type: 'magic_aoe', mp: 15, cdSec: 3.5, range: 5.5, radius: 2.6, ele: 'fire', baseDice: [4, 10], tier: 3, interruptBoss: true, interruptOnlyOnCast: true, stunSec: 1.5, icon: '' },
        sk_heal1: { id: 'sk_heal1', name: '初級治癒術', type: 'heal', mp: 8, cdSec: 1.5, range: 0, baseDice: 2, sides: 6, mult: 1, icon: '' },
        sk_shield: { id: 'sk_shield', name: '保護罩', type: 'self_buff', mp: 6, cdSec: 1.0, durSec: 30, acDelta: -2, fxId: 'fx_shield_buff', shortLabel: '護盾', icon: '' },
        sk_royal_precise: { id: 'sk_royal_precise', name: '精準目標', type: 'debuff', mp: 12, cdSec: 8.0, range: 6.0, durSec: 12.0, dmgAmp: 0.25, icon: '' },
        sk_royal_callally: { id: 'sk_royal_callally', name: '呼喚盟友', type: 'class_atk', mp: 18, cdSec: 5.5, range: 4.8, mult: 2.35, bonusDmg: 22, interruptBoss: true, stunSec: 2.0, ele: 'holy', fxId: 'fx_call_ally', icon: '' },
        sk_royal_burnweapon: { id: 'sk_royal_burnweapon', name: '灼熱武器', type: 'self_buff', mp: 20, cdSec: 1.0, durSec: 30, extraDmg: 5, meleeHit: 5, fxId: 'fx_shield_buff', shortLabel: '灼熱', icon: '' },
        sk_royal_bravewill: { id: 'sk_royal_bravewill', name: '勇猛意志', type: 'self_buff', mp: 20, cdSec: 1.0, durSec: 30, braveProcChance: 0.15, braveMult: 1.5, fxId: 'fx_shield_buff', shortLabel: '勇猛', icon: '' },
        sk_royal_shield: { id: 'sk_royal_shield', name: '閃亮之盾', type: 'self_buff', mp: 20, cdSec: 1.0, durSec: 30, acDelta: -8, fxId: 'fx_shield_buff', shortLabel: '閃亮', icon: '' },
        sk_shock_stun: { id: 'sk_shock_stun', name: '衝擊之暈', type: 'class_atk', mp: 8, cdSec: 6.0, range: 2.2, mult: 1.85, bonusDmg: 15, interruptBoss: true, stunSec: 2.0, ele: 'stun', fxId: 'fx_stun', icon: '' },
        sk_reduction_armor: { id: 'sk_reduction_armor', name: '增幅防禦', type: 'self_buff', mp: 10, cdSec: 1.0, durSec: 30, drDelta: 4, fxId: 'fx_shield_buff', shortLabel: '增防', icon: '' },
        sk_elf_triple: { id: 'sk_elf_triple', name: '三重矢', type: 'multi_ranged', mp: 15, cdSec: 2.5, range: 6.5, hits: 3, interruptBoss: true, interruptOnlyOnCast: true, stunSec: 1.5, ele: 'arrow', icon: '' },
        sk_elf_stormshot: { id: 'sk_elf_stormshot', name: '暴風神射', type: 'self_buff', mp: 25, cdSec: 1.0, durSec: 30, extraDmg: 6, meleeHit: 3, fxId: 'fx_haste', shortLabel: '暴風', icon: '' },
        sk_blaze: { id: 'sk_blaze', name: '烈炎術', type: 'magic_single', mp: 28, cdSec: 3.0, range: 6.0, ele: 'fire', baseDice: [8, 8], dmgBase: 35, tier: 6, fxId: 'fx_blaze', icon: '' },
        sk_str_up: { id: 'sk_str_up', name: '體魄強健術', type: 'self_buff', mp: 30, cdSec: 1.0, durSec: 30, extraDmg: 5, fxId: 'fx_shield_buff', shortLabel: '體魄', icon: '' },
        sk_dark_double: { id: 'sk_dark_double', name: '雙重破壞', type: 'self_buff', mp: 20, cdSec: 1.0, durSec: 30, doubleChance: 0.25, fxId: 'fx_shield_buff', shortLabel: '雙破', icon: '' },
        sk_dark_crit: { id: 'sk_dark_crit', name: '會心一擊', type: 'class_atk', mp: 14, cdSec: 4.0, range: 2.2, mult: 2.1, bonusDmg: 16, interruptBoss: true, interruptOnlyOnCast: true, stunSec: 1.5, ele: 'dark', icon: '' },
        sk_dark_walkhaste: { id: 'sk_dark_walkhaste', name: '行走加速', type: 'speed_potion', mp: 10, cdSec: 1.0, durSec: 30, speedMult: 1.28, atkIntervalMult: 0.85, fxId: 'fx_haste', shortLabel: '行走', icon: '' },
        sk_dragon_guardbreak: { id: 'sk_dragon_guardbreak', name: '護衛毀滅', type: 'class_atk', mp: 0, cdSec: 3.5, range: 2.4, mult: 1.7, bonusDmg: 14, ele: 'fire', icon: '' },
        sk_dragon_slaughter: { id: 'sk_dragon_slaughter', name: '屠宰者', type: 'class_atk', mp: 12, cdSec: 5.0, range: 2.4, mult: 2.25, hits: 3, bonusDmg: 20, interruptBoss: true, stunSec: 1.5, ele: 'fire', icon: '' },
        sk_dragon_armor: { id: 'sk_dragon_armor', name: '龍之護鎧', type: 'self_buff', mp: 0, cdSec: 1.0, durSec: 30, drDelta: 5, fxId: 'fx_shield_buff', shortLabel: '龍鎧', icon: '' },
        sk_illu_confuse: { id: 'sk_illu_confuse', name: '混亂', type: 'magic_single', mp: 15, cdSec: 2.2, range: 5.5, ele: 'none', baseDice: [2, 11], dmgBase: 14, tier: 2, interruptBoss: true, stunSec: 1.5, icon: '' },
        sk_illu_mindbreak: { id: 'sk_illu_mindbreak', name: '心靈破壞', type: 'magic_single', mp: 24, cdSec: 3.5, range: 5.5, ele: 'none', baseDice: [6, 8], dmgBase: 30, tier: 5, interruptBoss: true, stunSec: 2.0, icon: '' },
        sk_illu_avatar: { id: 'sk_illu_avatar', name: '幻覺：化身', type: 'self_buff', mp: 30, cdSec: 1.0, durSec: 30, extraDmg: 10, fxId: 'fx_shield_buff', shortLabel: '化身', icon: '' },
        sk_illu_ogre: { id: 'sk_illu_ogre', name: '幻覺：歐吉', type: 'self_buff', mp: 20, cdSec: 1.0, durSec: 30, extraDmg: 4, meleeHit: 4, fxId: 'fx_shield_buff', shortLabel: '歐吉', icon: '' },
        sk_illu_mirror: { id: 'sk_illu_mirror', name: '鏡像', type: 'self_buff', mp: 10, cdSec: 1.0, durSec: 30, acDelta: -5, fxId: 'fx_shield_buff', shortLabel: '鏡像', icon: '' },
        sk_warrior_roar: { id: 'sk_warrior_roar', name: '咆哮', type: 'class_atk', mp: 8, cdSec: 5.0, range: 3.0, mult: 1.9, bonusDmg: 18, interruptBoss: true, stunSec: 2.0, ele: 'stun', fxId: 'fx_stun', icon: '' },
        sk_warrior_endurance: { id: 'sk_warrior_endurance', name: '體能強化', type: 'self_buff', mp: 10, cdSec: 1.0, durSec: 30, drDelta: 5, fxId: 'fx_shield_buff', shortLabel: '強化', icon: '' }
    });

    function makeSpeedItemDef(cls) {
        if (cls === 'elf') {
            return { id: 'item_speed_pot', name: '綠水＋精靈餅乾', type: 'speed_potion', mp: 0, cdSec: 1.0, durSec: 30, speedMult: 1.32, atkIntervalMult: 0.68, fxId: 'fx_haste', icon: '' };
        }
        if (cls === 'mage' || cls === 'illusion') {
            return { id: 'item_speed_pot', name: '綠水＋慎重藥水', type: 'speed_potion', mp: 0, cdSec: 1.0, durSec: 30, speedMult: 1.28, atkIntervalMult: 0.85, extraMpRegen: 4, fxId: 'fx_haste', icon: '' };
        }
        if (cls === 'dark') {
            return { id: 'item_speed_pot', name: '綠水＋行走加速', type: 'speed_potion', mp: 0, cdSec: 1.0, durSec: 30, speedMult: 1.34, atkIntervalMult: 0.72, fxId: 'fx_haste', icon: '' };
        }
        return { id: 'item_speed_pot', name: '綠水＋勇水', type: 'speed_potion', mp: 0, cdSec: 1.0, durSec: 30, speedMult: 1.32, atkIntervalMult: 0.68, fxId: 'fx_haste', icon: '' };
    }

    function buildHotbarForClass(cls, mastery) {
        var c = cls || 'royal';
        var slotMap = {
            1: Object.assign({}, SKILL_DEFS.act_attack),
            2: Object.assign({}, SKILL_DEFS.sk_lightarrow),
            3: Object.assign({}, mastery === 'k_royal_magic' ? SKILL_DEFS.sk_fireball : SKILL_DEFS.sk_hell_fang),
            4: Object.assign({}, SKILL_DEFS.sk_heal1),
            5: Object.assign({}, SKILL_DEFS.sk_royal_precise),
            6: Object.assign({}, SKILL_DEFS.sk_royal_callally),
            7: Object.assign({}, SKILL_DEFS.sk_royal_burnweapon),
            8: Object.assign({}, SKILL_DEFS.item_red_pot),
            9: makeSpeedItemDef(c),
            10: Object.assign({}, SKILL_DEFS.act_auto)
        };
        var auraCycle = ['sk_royal_burnweapon', 'sk_royal_bravewill', 'sk_royal_shield'];

        if (c === 'knight') {
            slotMap[3] = Object.assign({}, SKILL_DEFS.sk_shield);
            slotMap[5] = Object.assign({}, SKILL_DEFS.sk_shield);
            slotMap[6] = Object.assign({}, SKILL_DEFS.sk_shock_stun);
            slotMap[7] = Object.assign({}, SKILL_DEFS.sk_reduction_armor);
            auraCycle = ['sk_reduction_armor', 'sk_shield'];
        } else if (c === 'elf') {
            slotMap[3] = Object.assign({}, mastery === 'e_magic' ? SKILL_DEFS.sk_fireball : SKILL_DEFS.sk_hell_fang);
            slotMap[5] = Object.assign({}, SKILL_DEFS.sk_shield);
            slotMap[6] = Object.assign({}, SKILL_DEFS.sk_elf_triple);
            slotMap[7] = Object.assign({}, SKILL_DEFS.sk_elf_stormshot);
            auraCycle = ['sk_elf_stormshot', 'sk_shield'];
        } else if (c === 'mage') {
            slotMap[3] = Object.assign({}, SKILL_DEFS.sk_fireball);
            slotMap[5] = Object.assign({}, SKILL_DEFS.sk_shield);
            slotMap[6] = Object.assign({}, SKILL_DEFS.sk_blaze);
            slotMap[7] = Object.assign({}, SKILL_DEFS.sk_str_up);
            auraCycle = ['sk_str_up', 'sk_shield'];
        } else if (c === 'dark') {
            slotMap[5] = Object.assign({}, SKILL_DEFS.sk_dark_double);
            slotMap[6] = Object.assign({}, SKILL_DEFS.sk_dark_crit);
            slotMap[7] = Object.assign({}, SKILL_DEFS.sk_dark_walkhaste);
            auraCycle = ['sk_dark_walkhaste', 'sk_dark_double'];
        } else if (c === 'warrior') {
            slotMap[3] = Object.assign({}, SKILL_DEFS.sk_shield);
            slotMap[5] = Object.assign({}, SKILL_DEFS.sk_shield);
            slotMap[6] = Object.assign({}, SKILL_DEFS.sk_warrior_roar);
            slotMap[7] = Object.assign({}, SKILL_DEFS.sk_warrior_endurance);
            auraCycle = ['sk_warrior_endurance', 'sk_shield'];
        } else if (c === 'dragon') {
            slotMap[2] = Object.assign({}, SKILL_DEFS.sk_dragon_guardbreak);
            slotMap[3] = Object.assign({}, SKILL_DEFS.sk_dragon_armor);
            slotMap[4] = Object.assign({}, SKILL_DEFS.item_red_pot);
            slotMap[5] = Object.assign({}, SKILL_DEFS.sk_dragon_guardbreak);
            slotMap[6] = Object.assign({}, SKILL_DEFS.sk_dragon_slaughter);
            slotMap[7] = Object.assign({}, SKILL_DEFS.sk_dragon_armor);
            auraCycle = ['sk_dragon_armor'];
        } else if (c === 'illusion') {
            slotMap[2] = Object.assign({}, SKILL_DEFS.sk_illu_confuse);
            slotMap[3] = Object.assign({}, SKILL_DEFS.sk_illu_ogre);
            slotMap[4] = Object.assign({}, SKILL_DEFS.item_red_pot);
            slotMap[5] = Object.assign({}, SKILL_DEFS.sk_illu_avatar);
            slotMap[6] = Object.assign({}, SKILL_DEFS.sk_illu_mindbreak);
            slotMap[7] = Object.assign({}, SKILL_DEFS.sk_illu_mirror);
            auraCycle = ['sk_illu_mirror', 'sk_illu_ogre', 'sk_illu_avatar'];
        }

        var list = [];
        for (var sl = 1; sl <= 10; sl++) {
            var item = slotMap[sl];
            item.slot = sl;
            item.keyLabel = sl === 10 ? '0' : String(sl);
            if (sl === 7) item.cycleGroup = auraCycle.slice();
            list.push(item);
        }
        return list;
    }

    // 全王通用：詠唱期間斷招成功 → 破綻窗（全隊傷害提高）
    var BOSS_STAGGER_SEC = 3.0;
    var BOSS_STAGGER_DMG_MULT = 1.5;

    // v4.12.0：全 8 大職業終極奧義與小隊合擊連攜破部位系統（嚴格對應 js/00-data.js 真實技能鍵值）
    var SYNERGY_MAX = 100;
    var SYNERGY_CD_SEC = 8.0;
    var CLASS_ULTIMATES = Object.freeze({
        royal: Object.freeze({
            cls: 'royal', id: 'sk_royal_kingguard', name: '王者號令・天威審判', shortLabel: '王者號令',
            mode: 'melee', hits: 3, dmgMult: 2.8, partMult: 2.4, staggerSec: 3.2, allyMult: 2.2,
            auraSec: 8.0, auraDmgBonus: 0.18, auraDrBonus: 0, armorBreakSec: 0, healPct: 0,
            ele: 'holy', color: '#fde047', hex: 0xfde047
        }),
        knight: Object.freeze({
            cls: 'knight', id: 'sk_counter_barrier', name: '反擊屏障・霸王破陣', shortLabel: '霸王破陣',
            mode: 'melee', hits: 2, dmgMult: 3.1, partMult: 2.5, staggerSec: 3.5, allyMult: 1.9,
            auraSec: 5.0, auraDmgBonus: 0, auraDrBonus: 0.30, armorBreakSec: 0, healPct: 0,
            ele: 'stun', color: '#fb923c', hex: 0xfb923c
        }),
        elf: Object.freeze({
            cls: 'elf', id: 'sk_elf_preciseshot', name: '精準射擊・神風五連矢', shortLabel: '神風五連',
            mode: 'ranged', hits: 5, dmgMult: 2.9, partMult: 2.2, staggerSec: 3.2, allyMult: 1.9,
            auraSec: 6.0, auraDmgBonus: 0.12, auraDrBonus: 0, armorBreakSec: 0, healPct: 0,
            ele: 'arrow', color: '#38bdf8', hex: 0x38bdf8
        }),
        mage: Object.freeze({
            cls: 'mage', id: 'sk_disintegrate', name: '究極光裂術', shortLabel: '究極光裂',
            mode: 'magic', hits: 3, dmgMult: 1.15, partMult: 2.2, staggerSec: 3.0, allyMult: 1.85,
            auraSec: 0, auraDmgBonus: 0, auraDrBonus: 0, armorBreakSec: 0, healPct: 0,
            magicTier: 10, baseDice: [10, 12], dmgBase: 95,
            ele: 'holy', color: '#c084fc', hex: 0xc084fc
        }),
        dark: Object.freeze({
            cls: 'dark', id: 'sk_dark_armorbreak', name: '破壞盔甲・影襲三斬', shortLabel: '破甲影襲',
            mode: 'melee', hits: 3, dmgMult: 3.0, partMult: 2.6, staggerSec: 3.0, allyMult: 1.9,
            auraSec: 0, auraDmgBonus: 0, auraDrBonus: 0, armorBreakSec: 6.0, healPct: 0,
            ele: 'dark', color: '#f43f5e', hex: 0xf43f5e
        }),
        dragon: Object.freeze({
            cls: 'dragon', id: 'sk_dragon_deathlightning', name: '奪命之雷・龍血屠戮', shortLabel: '奪命之雷',
            mode: 'melee', hits: 4, dmgMult: 2.95, partMult: 2.5, staggerSec: 3.2, allyMult: 1.9,
            auraSec: 0, auraDmgBonus: 0, auraDrBonus: 0, armorBreakSec: 0, healPct: 0.15,
            ele: 'fire', color: '#f59e0b', hex: 0xf59e0b
        }),
        illusion: Object.freeze({
            cls: 'illusion', id: 'sk_illu_avatar', name: '幻覺：化身・心靈粉碎', shortLabel: '幻覺化身',
            mode: 'magic', hits: 3, dmgMult: 1.35, partMult: 2.2, staggerSec: 3.2, allyMult: 2.0,
            auraSec: 8.0, auraDmgBonus: 0.20, auraDrBonus: 0, armorBreakSec: 0, healPct: 0,
            magicTier: 8, baseDice: [8, 10], dmgBase: 72,
            ele: 'holy', color: '#a855f7', hex: 0xa855f7
        }),
        warrior: Object.freeze({
            cls: 'warrior', id: 'sk_warrior_outlaw', name: '亡命之徒・泰坦裂地', shortLabel: '泰坦裂地',
            mode: 'melee', hits: 3, dmgMult: 3.2, partMult: 2.6, staggerSec: 3.5, allyMult: 1.9,
            auraSec: 6.0, auraDmgBonus: 0, auraDrBonus: 0.25, armorBreakSec: 0, healPct: 0,
            ele: 'stun', color: '#ef4444', hex: 0xef4444
        })
    });

    function getUltimateForClass(cls) {
        return CLASS_ULTIMATES[cls] || CLASS_ULTIMATES.royal;
    }

    // 手動走位後暫停自動追擊的秒數（自動戰鬥本身不關閉）
    var MANUAL_MOVE_PAUSE_SEC = 0.55;

    // 職業大招換算：約等於 1.6 秒普攻揮擊量，倍率上限 4.2
    var CLASS_ATK_EQUIV_SEC = 1.6;
    var CLASS_ATK_MAX_MULT = 4.2;

    // 紅圈招式傷害基準（DB.mobs 主招 dmg/db 期望值）；殿堂由 profile.castBaseDmg 傳入，此表供野外真身兜底
    var BOSS_CAST_BASE_DMG = Object.freeze({ blackelder: 285, baphomet: 461, dk: 418, elder: 180, kurt: 421, sanct_giltas: 520, giltas: 520, antaras: 515, fafurion: 505, lindvior: 495, valakas: 545, pride_phantom_boss: 310, pride_vampire_boss: 340, pride_panther_boss: 385, pride_iris_boss: 410, pride_vander_boss: 455, pride_lich_boss: 495, pride_reaper_boss: 540 });
    var HEROIC_CAST_MULT = 1.25;
    var HEROIC_CAST_MIN_HP_PCT = 0.16;
    var POT_FROST_SEC = 8.0;
    var POT_FROST_HEAL_MULT = 0.5;
    var OATH_MIN_CAST_SEC = 1.1; // 誓約縮短詠唱的下限

    // 掉寶
    var PARTY_DROP_MULT_MAX = 8;
    var PANACEA_IDS = ['panacea_str', 'panacea_dex', 'panacea_con', 'panacea_int', 'panacea_wis', 'panacea_cha'];
    var PANACEA_NAMES = { panacea_str: '萬能藥(STR)', panacea_dex: '萬能藥(DEX)', panacea_con: '萬能藥(CON)', panacea_int: '萬能藥(INT)', panacea_wis: '萬能藥(WIS)', panacea_cha: '萬能藥(CHA)' };
    var BOSS_PANACEA_RATE = 0.01;
    var BOSS_BLESS_RATE = 0.10;

    // 除 MOB_DROPS 外，原版 killMob 另外獨立擲骰的掉落表
    function extraDropTables() {
        return [
            typeof DARK_WEAPON_DROPS !== 'undefined' ? DARK_WEAPON_DROPS : null,
            typeof DARK_CRYSTAL_DROPS !== 'undefined' ? DARK_CRYSTAL_DROPS : null,
            typeof DRAGON_DROPS !== 'undefined' ? DRAGON_DROPS : null,
            typeof MEM_DROPS !== 'undefined' ? MEM_DROPS : null
        ];
    }

    // 同行隊伍：傭兵 7（王族封頂）＋寵物 2＋召喚獸 3
    var COMPANION_MAX = 12;
    var COMPANION_MIN_GAP = 0.6;

    // 隊伍散開躲圈
    var SCATTER_SEC = 3.5;
    var SCATTER_CD_SEC = 4.5;
    var SCATTER_SPEED_MULT = 1.25;
    var SCATTER_CAST_MARGIN = 1.8;
    var SCATTER_BOSS_DIST = 4.5;
    var SCATTER_MAX_RUN = 12;

    // 瞬間移動卷軸：短距閃招，沒有無敵幀
    var TELEPORT_CD_SEC = 4.0;
    var TELEPORT_MAX_DIST = 3.6;
    var TELEPORT_STEP = 0.35;
    var TELEPORT_PAUSE_SEC = 0.35;

    // 限時護盾（三招共用一個冷卻欄位）
    var TACTICAL_SHIELDS = Object.freeze({
        sk_holy_barrier: Object.freeze({ id: 'sk_holy_barrier', name: '聖結界', mp: 25, durSec: 8.0, cdSec: 22.0, dmgMult: 0.65 }),
        sk_counter_barrier: Object.freeze({ id: 'sk_counter_barrier', name: '反擊屏障', mp: 15, durSec: 6.0, cdSec: 20.0, dmgMult: 0.65, counter: true }),
        sk_abs_barrier: Object.freeze({ id: 'sk_abs_barrier', name: '絕對屏障', mp: 30, durSec: 5.0, cdSec: 28.0, dmgMult: 0, immune: true })
    });

    // 英雄難度高階王「集體相消術」
    var MASS_CANCEL_BOSSES = Object.freeze({ blackelder: true, baphomet: true, dk: true, sanct_giltas: true, antaras: true, fafurion: true, lindvior: true, valakas: true });
    var MASS_CANCEL_NAME = '集體相消術';
    var MASS_CANCEL_HP_PCT = 0.6;
    var MASS_CANCEL_CAST_SEC = 1.8;
    var MASS_CANCEL_RADIUS = 5.2;
    var MASS_CANCEL_CD_MIN = 22;
    var MASS_CANCEL_CD_MAX = 28;
    var ROYAL_AURA_IDS = Object.freeze(['sk_royal_burnweapon', 'sk_royal_shield', 'sk_royal_bravewill']);

    // 同伴吃紅圈的減傷係數：英雄難度滿 3 名傭兵時調高，不散開就會被打殘
    var COMPANION_CAST_MULT = 0.55;
    var COMPANION_CAST_MULT_HEROIC_SQUAD = 0.78;
    var HEROIC_SQUAD_MIN_MERCS = 3;
    var HEROIC_PARTY_HP_STEP = 0.22;

    // 討伐殿堂第 4 王「長老」專屬機制常數
    var ELDER_CHANNEL_RADIUS = 4.2;
    var ELDER_CHANNEL_DMG_MULT = 1.6;
    var ELDER_PHANTOM_SHIELD_MULT = 0.75;
    var ELDER_PHANTOM_CAST_CD = 6.0;
    var ELDER_PHANTOM_NAME = '長老幻影';

    // 討伐殿堂第 5 王「克特」專屬機制常數
    var KURT_BASH_RANGE = 2.6;
    var KURT_BASH_RADIUS = 1.6;
    var KURT_BASH_STUN_SEC = 1.2;
    var KURT_BASH_DMG_MULT = 0.6;
    var KURT_STANCE_SEC = 3.0;
    var KURT_STANCE_DMG_MULT = 0.25;
    var KURT_STANCE_REFLECT = 0.25;
    var KURT_JUDGMENT_RADIUS = 2.4;
    var KURT_JUDGMENT_FOLLOW_SEC = 2.5;
    var KURT_JUDGMENT_DUR = 3.0;
    var KURT_JUDGMENT_DMG_MULT = 1.4;
    var KURT_JUDGMENT_PARALYZE_SEC = 1.5;

    // 討伐殿堂第 6 王「吉爾塔斯」專屬機制常數
    var GILTAS_MOB_ID = 'sanct_giltas';
    var GILTAS_ATTACK_RANGE = 4.8;
    var GILTAS_CAST_RANGE = 9.5; // 王不會走路，施法距離要蓋過玩家最遠射程（三重矢 6.5），否則站遠就能白打
    var GILTAS_MELEE_REACH = 3.6;
    var GILTAS_SIEGE_RADIUS = 2.5;
    var GILTAS_MASS_CANCEL_HP_PCT = 0.55;
    var GILTAS_WALL_CAST_SEC = 1.6;
    var GILTAS_WALL_SEC = 6.5;
    var GILTAS_WALL_REFLECT = 0.40;
    var GILTAS_WALL_CAP_PCT = 0.35;
    var GILTAS_WALL_MIN_GAP_SEC = 16.0; // DB 冷卻 160 tick
    var GILTAS_WALL_RADIUS = 2.6; // 只供畫面顯示，站在圈內不受傷
    // 部位破壞（限本場）：斷招破綻期間累積傷害打滿門檻即破壞，對應招式永久削弱
    var PART_BREAK_MIN_HP = 220;
    var PART_BREAK_STAGGER_SEC = 1.5; // 破壞瞬間至少保留這麼久的破綻
    var PART_BROKEN_CAST_DMG_MULT = Object.freeze({ blackelder: 0.85, baphomet: 0.85, elder: 0.85, antaras: 0.85, fafurion: 0.85, lindvior: 0.85, valakas: 0.85 });
    var DK_BROKEN_QUAKE_RADIUS_MULT = 0.72;
    var DK_BROKEN_ATK_DMG_MULT = 0.85;
    var BAPHOMET_BROKEN_RADIUS_MULT = 0.75;
    var ELDER_BROKEN_CHANNEL_EXTRA_SEC = 0.8;
    var KURT_BROKEN_STANCE_REFLECT = 0.125;
    var GILTAS_BROKEN_WALL_REFLECT = 0.20;
    var GILTAS_BROKEN_WALL_SEC = 4.5;
    var GILTAS_WALL_KINDS = Object.freeze(['melee', 'ranged', 'magic']);
    var GILTAS_WALL_LABELS = Object.freeze({ melee: '近距離', ranged: '遠距離', magic: '魔法' });
    var GILTAS_METEOR_RADIUS = 2.2;
    var GILTAS_METEOR_CAST_SEC = 1.45;
    var GILTAS_SAND_RADIUS = 3.4;
    var GILTAS_SAND_CAST_SEC = 1.5;
    var GILTAS_SAND_DMG_MULT = 0.45;
    var GILTAS_SILENCE_SEC = 3.5;
    var GILTAS_POISON_RADIUS = 2.5;
    var GILTAS_POISON_CAST_SEC = 1.5;
    var GILTAS_POISON_DMG_MULT = 0.6;
    var GILTAS_CYCLE = Object.freeze(['meteor', 'sandstorm', 'reflect_wall']);
    var GILTAS_CYCLE_ENRAGED = Object.freeze(['poison_storm', 'reflect_wall', 'meteor', 'sandstorm']);

    // 討伐殿堂亞丁四大龍專屬機制常數（地龍安塔瑞斯／水龍法利昂／風龍林德拜爾／火龍巴拉卡斯）
    var ANTARAS_MOB_ID = 'antaras';
    var ANTARAS_RING_INNER_RADIUS = 3.0;         // 甜甜圈內圈安全帶（貼近地龍本體安全）
    var ANTARAS_RING_OUTER_RADIUS = 8.4;         // 未破岩甲外環震地半徑
    var ANTARAS_RING_BROKEN_OUTER_RADIUS = 6.8;  // 震碎地龍岩甲後外環縮減
    var ANTARAS_RING_CAST_SEC = 1.65;
    var ANTARAS_RING_DMG_MULT = 1.30;
    var ANTARAS_QUAKE_RADIUS = 2.2;
    var ANTARAS_QUAKE_CAST_SEC = 1.35;
    var ANTARAS_TOXIC_RADIUS = 5.4;
    var ANTARAS_TOXIC_CAST_SEC = 2.1;
    var ANTARAS_TOXIC_HEROIC_CAST_SEC = 1.85;
    var ANTARAS_CYCLE = Object.freeze(['earth_ring', 'earth_quake', 'toxic_storm']);
    var ANTARAS_CYCLE_ENRAGED = Object.freeze(['earth_ring', 'toxic_storm', 'earth_quake']);

    var FAFURION_MOB_ID = 'fafurion';
    var FAFURION_ORB_NAME = '生命之泉水珠';
    var FAFURION_ORB_HEAL_INTERVAL_SEC = 4.0;
    var FAFURION_ORB_HEAL_PCT = 0.035;
    var FAFURION_BREATH_RADIUS = 7.6;
    var FAFURION_BREATH_HALF_ANGLE_RAD = (42 * Math.PI) / 180;        // 84° 寒冰扇角
    var FAFURION_BREATH_BROKEN_HALF_ANGLE_RAD = (27 * Math.PI) / 180; // 54° 破冰心縮窄
    var FAFURION_BREATH_CAST_SEC = 1.55;
    var FAFURION_BREATH_DMG_MULT = 1.28;
    var FAFURION_CANNON_RADIUS = 2.1;
    var FAFURION_CANNON_CAST_SEC = 1.30;
    var FAFURION_FISSURE_RADIUS = 5.4;
    var FAFURION_FISSURE_CAST_SEC = 2.1;
    var FAFURION_FISSURE_HEROIC_CAST_SEC = 1.8;
    var FAFURION_FISSURE_STUN_SEC = 1.4;
    var FAFURION_CYCLE = Object.freeze(['frost_breath', 'hydro_cannon', 'ice_fissure']);
    var FAFURION_CYCLE_ENRAGED = Object.freeze(['frost_breath', 'ice_fissure', 'hydro_cannon']);

    var LINDVIOR_MOB_ID = 'lindvior';
    var LINDVIOR_STORM_RADIUS = 2.0;
    var LINDVIOR_STORM_CAST_SEC = 1.30;
    var LINDVIOR_DIVE_RADIUS = 3.2;
    var LINDVIOR_DIVE_CAST_SEC = 1.55;
    var LINDVIOR_DIVE_FOLLOW_SEC = 0.65;
    var LINDVIOR_DIVE_STUN_SEC = 1.3;
    var LINDVIOR_SEAL_RADIUS = 5.6;
    var LINDVIOR_SEAL_CAST_SEC = 2.05;
    var LINDVIOR_SEAL_HEROIC_CAST_SEC = 1.75;
    var LINDVIOR_SEAL_SILENCE_SEC = 3.5;
    var LINDVIOR_CYCLE = Object.freeze(['lightning_storm', 'thunder_dive', 'seal_domain']);
    var LINDVIOR_CYCLE_ENRAGED = Object.freeze(['lightning_storm', 'seal_domain', 'thunder_dive']);

    var VALAKAS_MOB_ID = 'valakas';
    var VALAKAS_BREATH_RADIUS = 7.8;
    var VALAKAS_BREATH_HALF_ANGLE_RAD = (43 * Math.PI) / 180;        // 86° 全扇角（未破逆鱗）
    var VALAKAS_BREATH_BROKEN_HALF_ANGLE_RAD = (28 * Math.PI) / 180; // 56° 全扇角（擊碎炎龍逆鱗後縮窄）
    var VALAKAS_BREATH_CAST_SEC = 1.55;
    var VALAKAS_BREATH_DMG_MULT = 1.35;
    var VALAKAS_METEOR_RADIUS = 2.1;
    var VALAKAS_METEOR_CAST_SEC = 1.35;
    var VALAKAS_FIRE_PRISON_RADIUS = 2.0;
    var VALAKAS_FIRE_PRISON_CAST_SEC = 1.15;
    var VALAKAS_FIRE_PRISON_DMG_MULT = 0.85;
    var VALAKAS_ROAR_RADIUS = 5.8;
    var VALAKAS_ROAR_CAST_SEC = 2.1;
    var VALAKAS_ROAR_HEROIC_CAST_SEC = 1.8;
    var VALAKAS_ROAR_DMG_MULT = 1.15;
    var VALAKAS_ROAR_STUN_SEC = 1.5;
    var VALAKAS_CYCLE = Object.freeze(['flame_breath', 'fire_prison', 'dragon_roar', 'meteor']);
    var VALAKAS_CYCLE_ENRAGED = Object.freeze(['flame_breath', 'meteor', 'dragon_roar', 'fire_prison']);

    function isPointInBossZone(eu, ev, z) {
        if (!z) return false;
        var du = eu - z.u;
        var dv = ev - z.v;
        var dist = Math.hypot(du, dv);
        if (dist > z.radius + 1e-9) return false;
        if (z.shape === 'ring') {
            var innerR = Math.max(0, Number(z.innerRadius) || 0);
            return dist >= innerR - 1e-9;
        }
        if (z.shape === 'cone') {
            if (dist <= 0.65 + 1e-9) return true;
            var ang = Math.atan2(dv, du);
            var diff = ang - (Number(z.coneAngleRad) || 0);
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            var half = Math.max(0.1, Number(z.coneHalfAngleRad) || VALAKAS_BREATH_HALF_ANGLE_RAD);
            return Math.abs(diff) <= half + 1e-9;
        }
        return true;
    }

    // 持續傷害：dmgPct 為每跳相對招式基準的比例；until／每跳傷害／下一跳時間直接掛在受害者身上
    var DOT_DEFS = Object.freeze({
        burn: Object.freeze({ durSec: 6.0, tickSec: 1.5, dmgPct: 0.14, untilKey: 'burnUntil', dmgKey: 'burnTickDmg', nextKey: 'burnNextAt', sourceKey: 'burnSource' }),
        poison: Object.freeze({ durSec: 8.0, tickSec: 2.0, dmgPct: 0.16, untilKey: 'poisonUntil', dmgKey: 'poisonTickDmg', nextKey: 'poisonNextAt', sourceKey: 'poisonSource' })
    });
    var DOT_KINDS = Object.freeze(Object.keys(DOT_DEFS));

    function getInterruptSlotForClass(hotbarSkills) {
        if (!Array.isArray(hotbarSkills)) return null;
        for (var i = 0; i < hotbarSkills.length; i++) {
            var sk = hotbarSkills[i];
            if (sk && sk.interruptBoss) {
                return {
                    slot: sk.slot,
                    keyLabel: sk.keyLabel || (sk.slot === 10 ? '0' : String(sk.slot)),
                    name: sk.name
                };
            }
        }
        return null;
    }

    // 預設王族 1-0 十格快捷列（按 0 鍵切換自動戰鬥；回城卷軸改於獨立捷徑 [H]）
    var HOTBAR_SKILLS = Object.freeze(buildHotbarForClass('royal', '').map(function (s) { return Object.freeze(s); }));

    // 預設原型掉落表（當無上游 DB/MOB_DROPS 時於 Node 單元測試使用；瀏覽器優先讀取原版 MOB_DROPS）
    var FALLBACK_DROPS = {
        '妖魔': [
            { id: 'potion_heal', name: '紅色藥水', rate: 0.35, rarity: 'common' },
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rate: 0.04, rarity: 'rare' }
        ],
        '妖魔弓箭手': [
            { id: 'potion_heal', name: '紅色藥水', rate: 0.30, rarity: 'common' },
            { id: 'wpn_22', name: '銀箭', rate: 0.40, rarity: 'uncommon' },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rate: 0.05, rarity: 'rare' }
        ],
        '石頭高崙': [
            { id: 'mat_silverore', name: '銀礦石', rate: 0.80, rarity: 'uncommon' },
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rate: 0.15, rarity: 'rare' },
            { id: 'relic_golem_fist', name: '石頭高崙的重拳', rate: 0.02, rarity: 'epic' }
        ],
        '骷髏': [
            { id: 'shd_bone', name: '骷髏盾牌', rate: 0.18, rarity: 'uncommon' },
            { id: 'potion_heal', name: '紅色藥水', rate: 0.35, rarity: 'common' },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rate: 0.06, rarity: 'rare' }
        ],
        '骷髏弓箭手': [
            { id: 'wpn_22', name: '銀箭', rate: 0.45, rarity: 'uncommon' },
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rate: 0.07, rarity: 'rare' }
        ],
        '夏洛伯': [
            { id: 'new_item_144', name: '夏洛伯之爪', rate: 0.55, rarity: 'uncommon' },
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rate: 0.16, rarity: 'rare' },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rate: 0.14, rarity: 'rare' }
        ],
        '人形殭屍': [
            { id: 'potion_heal', name: '紅色藥水', rate: 0.35, rarity: 'common' },
            { id: 'potion_haste', name: '自我加速藥水', rate: 0.12, rarity: 'uncommon' },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rate: 0.05, rarity: 'rare' }
        ],
        '骷髏斧手': [
            { id: 'shd_bone', name: '骷髏盾牌', rate: 0.18, rarity: 'uncommon' },
            { id: 'potion_heal', name: '紅色藥水', rate: 0.35, rarity: 'common' },
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rate: 0.08, rarity: 'rare' }
        ],
        '骷髏槍兵': [
            { id: 'potion_haste', name: '自我加速藥水', rate: 0.14, rarity: 'uncommon' },
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rate: 0.09, rarity: 'rare' },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rate: 0.06, rarity: 'rare' }
        ],
        '史巴托': [
            { id: 'shd_bone', name: '史巴托的盾牌', rate: 0.16, rarity: 'uncommon' },
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rate: 0.14, rarity: 'rare' },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rate: 0.12, rarity: 'rare' }
        ],
        '巴風特': [
            { id: 'wpn_baphomet_wand', name: '巴風特魔杖', rate: 0.25, rarity: 'epic' },
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rate: 0.65, rarity: 'rare' },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rate: 0.55, rarity: 'rare' },
            { id: 'potion_brave', name: '勇敢藥水', rate: 0.80, rarity: 'uncommon' }
        ],
        '死亡騎士': [
            { id: 'amr_dk', name: '死亡騎士盔甲', rate: 0.20, rarity: 'epic' },
            { id: 'hlm_dk', name: '死亡騎士頭盔', rate: 0.20, rarity: 'epic' },
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rate: 0.70, rarity: 'rare' },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rate: 0.65, rarity: 'rare' }
        ],
        '黑長者': [
            { id: 'arm_84', name: '黑長者長袍', rate: 0.22, rarity: 'epic' },
            { id: 'arm_96', name: '黑長者涼鞋', rate: 0.22, rarity: 'epic' },
            { id: 'bk_thunder', name: '魔法書(極道落雷)', rate: 0.35, rarity: 'rare' },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rate: 0.60, rarity: 'rare' }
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

    // 本尊與放置端共用升級門檻，沙盒仍使用副本經驗表。
    function nextLevelExp(lv, live) {
        if (live && typeof root.getExpReq === 'function') {
            var req = root.getExpReq(lv);
            if (req > 0) return req;
        }
        if (typeof root.expNeed === 'function') {
            try {
                var n = root.expNeed(lv);
                if (Number.isFinite(n) && n > 0) return n;
            } catch (e) {}
        }
        return Math.floor(50 * Math.pow(Math.max(1, lv), 1.8));
    }

    // 對齊 js/08-items-equip.js mrMult
    function mrMult(mr) {
        var v = Number(mr) || 0;
        if (v <= 0) return 1;
        if (v <= 100) return (100 - v / 2) / 100;
        if (v <= 200) return 0.50 - (v - 100) / 1000;
        if (v <= 400) return 0.40 - (v - 200) * 0.00075;
        if (v <= 600) return 0.25 - (v - 400) * 0.0006;
        if (v <= 800) return 0.13 - (v - 600) * 0.0004;
        if (v <= 1000) return 0.05 - (v - 800) * 0.0002;
        return 0.01;
    }

    // 對齊 js/04-combat-attack.js effResistPct
    function effResistPct(v) {
        var val = Number(v) || 0;
        if (val <= 50) return Math.max(0, val);
        return 50 + Math.floor((val - 50) / 5);
    }

    function elementCounterMult(atkEle, defEle) {
        if (!atkEle || atkEle === 'none' || atkEle === 'normal' || atkEle === 'light' || atkEle === 'holy' || atkEle === 'magic') return 1;
        if (!defEle || defEle === 'none' || defEle === 'normal') return 1;
        if ((atkEle === 'fire' && defEle === 'earth') || (atkEle === 'earth' && defEle === 'wind') || (atkEle === 'wind' && defEle === 'water') || (atkEle === 'water' && defEle === 'fire')) return 1.4;
        if ((defEle === 'fire' && atkEle === 'earth') || (defEle === 'earth' && atkEle === 'wind') || (defEle === 'wind' && atkEle === 'water') || (defEle === 'water' && atkEle === 'fire')) return 0.6;
        return 1;
    }

    function getPlayerBuffBonuses(player) {
        var buffs = (player && player.buffs) || {};
        var res = {
            meleeHit: 0, extraDmg: 0, meleeDmg: 0, acDelta: 0, drDelta: 0,
            braveChance: 0, braveMult: 1, doubleChance: 0,
            speedMult: 1, atkIntervalMult: 1, extraMpRegen: 0
        };
        var lbf = (player && player.liveBuffFlags) || null;
        if (lbf) {
            if (lbf.braveChance && lbf.braveChance > res.braveChance) {
                res.braveChance = lbf.braveChance;
                res.braveMult = lbf.braveMult || 1.5;
            }
            if (lbf.doubleChance && lbf.doubleChance > res.doubleChance) {
                res.doubleChance = lbf.doubleChance;
            }
        }
        var keys = Object.keys(buffs);
        for (var i = 0; i < keys.length; i++) {
            var b = buffs[keys[i]];
            if (!b || b.remainingSec <= 0) continue;
            if (b.meleeHit) res.meleeHit += b.meleeHit;
            if (b.extraDmg) res.extraDmg += b.extraDmg;
            if (b.meleeDmg) res.meleeDmg += b.meleeDmg;
            if (b.acDelta) res.acDelta += b.acDelta;
            if (b.drDelta) res.drDelta += b.drDelta;
            if (b.braveProcChance && b.braveProcChance > res.braveChance) {
                res.braveChance = b.braveProcChance;
                res.braveMult = b.braveMult || 1.5;
            }
            if (b.doubleChance && b.doubleChance > res.doubleChance) res.doubleChance = b.doubleChance;
            if (b.speedMult && b.speedMult > res.speedMult) res.speedMult = b.speedMult;
            if (b.atkIntervalMult && b.atkIntervalMult < res.atkIntervalMult) res.atkIntervalMult = b.atkIntervalMult;
            if (b.extraMpRegen) res.extraMpRegen += b.extraMpRegen;
        }
        return res;
    }

    /**
     * 物理攻擊公式（完整對齊 js/03-combat-core.js:2285 getPhysicalDmg）
     */
    function computePhysicalHit(rng, attacker, mob) {
        var bBonus = getPlayerBuffBonuses(attacker);
        var lbf = (attacker && attacker.liveBuffFlags) || {};
        var isRanged = !!attacker.isRanged;
        var baseHitStat = isRanged ? (attacker.rangedHit != null ? attacker.rangedHit : (attacker.meleeHit || 0)) : (attacker.meleeHit || 0);
        var baseDmgStat = isRanged ? (attacker.rangedDmg != null ? attacker.rangedDmg : (attacker.meleeDmg || 0)) : (attacker.meleeDmg || 0);
        var effMeleeHit = baseHitStat + (attacker.extraHit || 0) + bBonus.meleeHit;
        var rawHit = (attacker.lv || 1) + effMeleeHit - (mob.lv || 1) + (mob.ac || 10);
        var hv = stretchedHitExpectedValue(rawHit);
        var lo = Math.floor(hv);
        var hitValue = Math.max(1, Math.min(20, lo + (rng() < (hv - lo) ? 1 : 0)));
        // 對齊 js/03-combat-core.js physicalHitSoftFloor：頭目與困難怪共用物理命中軟下限（最高判定值 5）
        if (mob.hard || mob.role === 'boss') {
            hitValue = Math.max(hitValue, Math.min(5, 1 + Math.floor(Math.max(0, effMeleeHit) / 20)));
        }
        if (lbf.outlawFloor) hitValue = Math.max(hitValue, 10);

        var d20 = rollRange(rng, 1, 20);
        var hit = false;
        var heavy = false;
        var graze = false;
        if (d20 === 20) { hit = true; heavy = true; }
        else if (attacker.isCrush && d20 === 19) { hit = true; heavy = true; }
        else if (lbf.preciseShot && d20 === 1) { hit = true; }
        else if (d20 !== 1 && hitValue >= d20) { hit = true; }
        else if (d20 === 19) { hit = true; graze = true; }

        if (!hit) return { hit: false, dmg: 0, heavy: false, crit: false, graze: false };

        if (!heavy && !graze && attacker.isClaw && rng() < 0.05) heavy = true;

        var critRate = isRanged ? (attacker.rangedCrit != null ? attacker.rangedCrit : (attacker.meleeCrit || 5)) : (attacker.meleeCrit || 5);
        var critDmgStat = isRanged ? (attacker.rangedCritDmg != null ? attacker.rangedCritDmg : (attacker.meleeCritDmg || 50)) : (attacker.meleeCritDmg || 50);
        var crit = !graze && (rng() * 100 < critRate);
        var critMult = crit ? (1 + critDmgStat / 100) : 1;
        var maxDie = mob.size === 'L' ? (attacker.wpnDmgL || 10) : (attacker.wpnDmgS || 10);
        var wpnRoll = (heavy || (!isRanged && lbf.flameSoulMax)) ? maxDie : rollRange(rng, 1, maxDie);
        var hardSkin = mob.hard ? 4 : 0;
        var inner = Math.floor((wpnRoll + baseDmgStat + bBonus.meleeDmg) * critMult) + ((attacker.extraDmg || 0) + bBonus.extraDmg) - ((mob.dr || 0) + hardSkin);
        inner = Math.max(1, inner);
        if (attacker.unBonus && mob.un) {
            inner += rollRange(rng, 1, 20);
        }
        var dmg = inner;
        if (graze) dmg = Math.max(1, Math.floor(dmg * 0.5));
        if (attacker.wpnEnMult && attacker.wpnEnMult > 1) {
            dmg = Math.max(1, Math.floor(dmg * attacker.wpnEnMult));
        }
        if (attacker.finalDmgMult && attacker.finalDmgMult !== 1) {
            dmg = Math.max(1, Math.floor(dmg * attacker.finalDmgMult));
        }
        if (attacker.wpnEle && mob.ele) {
            dmg = Math.max(1, Math.floor(dmg * elementCounterMult(attacker.wpnEle, mob.ele)));
        }
        if (!graze && attacker.isDualBlade && rng() < 0.05) {
            dmg = Math.max(1, dmg * 2);
        }
        var brave = false;
        if (!graze && bBonus.braveChance > 0 && rng() < bBonus.braveChance) {
            dmg = Math.max(1, Math.floor(dmg * bBonus.braveMult));
            brave = true;
        }
        if (!graze && bBonus.doubleChance > 0 && rng() < bBonus.doubleChance) {
            dmg = Math.max(1, Math.floor(dmg * 2));
        }
        if (mob.preciseUntil > 0) {
            dmg = Math.max(1, Math.floor(dmg * (1 + (mob.preciseAmp || 0.25))));
        }
        return { hit: true, dmg: dmg, heavy: heavy, crit: crit, graze: graze, brave: brave };
    }

    /**
     * 怪物攻擊玩家／同伴公式（含 ER 迴避與減傷倍率）
     */
    function computeMobHit(rng, mob, defender) {
        var bBonus = getPlayerBuffBonuses(defender);
        var erPct = effResistPct(defender.er || 0);
        if (erPct > 0 && rng() * 100 < erPct) {
            return { hit: false, dmg: 0, evaded: true };
        }
        var effAc = (defender.ac != null ? defender.ac : 10) + bBonus.acDelta;
        var effDr = (defender.dr || 0) + bBonus.drDelta;
        var rawHit = (mob.lv || 1) + (mob.hit || 0) - (defender.lv || 1) + effAc;
        var hv = stretchedHitExpectedValue(rawHit);
        var hitValue = Math.max(1, Math.min(20, Math.round(hv)));
        var d20 = rollRange(rng, 1, 20);
        if (d20 === 1 || (d20 !== 20 && d20 > hitValue)) {
            return { hit: false, dmg: 0 };
        }
        var dice = Array.isArray(mob.dmg) ? mob.dmg : [1, 4];
        var rolled = rollDice(rng, dice[0], dice[1]) + (mob.db || 0);
        if (mob.atkDmgScale > 0 && mob.atkDmgScale !== 1) rolled = Math.max(1, Math.floor(rolled * mob.atkDmgScale));
        var drMit = Math.max(1, rolled - effDr);
        var mult = (defender.dmgReduceMult != null && defender.dmgReduceMult > 0) ? defender.dmgReduceMult : 1;
        var dmg = Math.max(1, Math.floor(drMit * mult));
        return { hit: true, dmg: dmg };
    }

    var SETTLED_KILLS_MAX = 2000;

    // 沒有連戰祝福時的數值（鍵與 rpg-boss-hall.js aggregateRushBlessings 一致）
    var NEUTRAL_RUSH_MODS = Object.freeze({
        staggerBonusSec: 0, staggerMultBonus: 0, partDmgMult: 1, lifestealPct: 0, lifestealCap: 0,
        mpRegenBonus: 0, skillCdMult: 1, tacCdMult: 1, dmgTakenMult: 1, critBonus: 0,
        finalDmgMult: 1, allyDmgMult: 1, stageHealBonusPct: 0, extraPotions: 0
    });

    function isRareTierEntry(row) {
        if (row.def) return row.ratePct <= 5 || !!row.def.relic || !!row.def.legend;
        return row.rarity === 'rare' || row.rarity === 'epic' || row.rarity === 'legendary';
    }

    function isGearOrBook(id, def) {
        if (def && (def.type === 'wpn' || def.type === 'arm' || def.type === 'acc')) return true;
        if (def && def.type === 'skillbk') return true; // 記憶水晶的 id 是 mem_ 開頭
        return typeof id === 'string' && /^bk_/.test(id);
    }

    function isMajorEntry(row) {
        if (!row) return false;
        if (row.def && (row.def.relic || row.def.legend)) return true;
        return row.ratePct <= 1 && isGearOrBook(row.id, row.def);
    }

    function gradeLootRarity(def, ratePct, id) {
        if (def && (def.relic || def.legend)) return 'legendary';
        if (ratePct <= 0.2 && isGearOrBook(id, def)) return 'legendary';
        if (ratePct <= 1 && isGearOrBook(id, def)) return 'epic';
        if (ratePct <= 5) return 'rare';
        return ratePct <= 20 ? 'uncommon' : 'common';
    }

    function isRareOrBetter(drop) {
        return drop.rarity === 'rare' || drop.rarity === 'epic' || drop.rarity === 'legendary';
    }

    function isMajorDrop(drop) {
        if (!drop) return false;
        return !!(drop.isPity || drop.isPanacea || drop.isMajor || drop.rarity === 'epic' || drop.rarity === 'legendary');
    }

    // 手操評級 → 英雄加碼骰的稀有權重
    function computeHeroicRareMult(perf) {
        var clean = !(perf && perf.castHitsTaken > 0);
        var broke = !!(perf && perf.interrupts >= 1);
        if (clean && broke) return 1.75;
        return (clean || broke) ? 1.35 : 1.0;
    }

    // 英雄王血池依同行傭兵人數放大（0 傭 ×1.00 ～ 7 傭 ×2.54）
    function computeHeroicPartyHpMult(mercCount) {
        var n = Math.max(0, Math.min(7, Math.floor(Number(mercCount) || 0)));
        return Math.round((1 + n * HEROIC_PARTY_HP_STEP) * 100) / 100;
    }

    function isBackRowCompanion(c) {
        return c.attackKind === 'ranged' || c.attackKind === 'mage';
    }

    var engineSessionSeq = 0;

    function createCombatEngine(config) {
        config = config || {};
        var map = config.map;
        var iso = config.iso || root.MOD_ISO;
        var runtime = config.runtime !== undefined ? config.runtime : root.MOD_RUNTIME;
        var bossHallApi = config.bossHall || root.MOD_BOSS_HALL || null;
        if (!bossHallApi && typeof require === 'function') {
            try { bossHallApi = require('./rpg-boss-hall.js'); } catch (e) {}
        }
        var toiApi = config.toiApi || root.MOD_RPG_TOI || null;
        if (!toiApi && typeof require === 'function') {
            try { toiApi = require('./rpg-toi.js'); } catch (e) {}
        }
        var siegeApi = config.siegeApi || root.MOD_RPG_SIEGE_DEFENSE || null;
        if (!siegeApi && typeof require === 'function') {
            try { siegeApi = require('./rpg-siege-defense.js'); } catch (e) {}
        }
        var seed = config.seed || 20261128;
        var rng = createRng(seed);
        var saveId = config.saveId || 'rpg_sandbox_v03';
        var sessionTag = config.sessionTag || ('s' + (++engineSessionSeq));
        var mapRunSeq = 0;
        var explicitEncounterId = config.encounterId || '';
        var encounterId = explicitEncounterId || ((map ? map.sceneId : 'proto') + '_' + sessionTag);
        var liveSyncMode = !!config.liveSyncMode;
        var hallConfig = {
            bossId: (config.bossHallConfig && config.bossHallConfig.bossId) || (map && map.bossId) || 'baphomet',
            difficulty: (config.bossHallConfig && config.bossHallConfig.difficulty) || null,
            formalMode: !!(config.bossHallConfig && config.bossHallConfig.formalMode),
            partyHpScale: !(config.bossHallConfig && config.bossHallConfig.partyHpScale === false),
            oaths: (config.bossHallConfig && config.bossHallConfig.oaths) || [],
            siegeVariant: (config.bossHallConfig && config.bossHallConfig.siegeVariant) || 'standard',
            siegeDeployment: (config.bossHallConfig && config.bossHallConfig.siegeDeployment) || null,
            siegeDeploymentPreset: (config.bossHallConfig && config.bossHallConfig.siegeDeploymentPreset) || 'balanced',
            siegeEntryScope: (config.bossHallConfig && config.bossHallConfig.siegeEntryScope) || '',
            rush: null // 連戰資訊只由 setMap 帶入，每次換場都重設
        };
        var hallTracker = null;

        // 隔離測試副本角色（v0.3 預設不直接寫入正式存檔，可從現有角色唯讀快照初始化數值）
        var baseP = config.playerStats || {};
        var initMhp = Math.max(1, Math.floor(Number(baseP.mhp) || 260));
        var initMmp = Math.max(0, Math.floor(Number(baseP.mmp) || 95));
        var initCls = baseP.cls || 'royal';
        var initIsRanged = !!baseP.isRanged;
        var initIsMageWand = baseP.isMageWand !== undefined ? !!baseP.isMageWand : (initCls === 'mage' && !initIsRanged);
        var initIsQigu = baseP.isQigu !== undefined
            ? !!baseP.isQigu
            : (initCls === 'illusion' && !initIsRanged && ((Number(baseP.wpnDmgL) || 0) > 0 || (Number(baseP.wpnDmgS) || 0) > 0));
        var initQiguIgnoreMr = baseP.qiguIgnoreMr !== undefined ? !!baseP.qiguIgnoreMr : ((baseP.mastery || '') === 'i_qigu');
        var player = {
            name: baseP.name || '亞丁王族',
            avatar: baseP.avatar || '王子',
            cls: initCls,
            mastery: baseP.mastery || '',
            lv: baseP.lv || 10,
            exp: Math.max(0, Math.floor(Number(baseP.exp) || 0)),
            nextExp: nextLevelExp(baseP.lv || 10, baseP.hasLivePlayer),
            gold: Math.max(0, Math.floor(Number(baseP.gold != null ? baseP.gold : 1000) || 0)),
            hp: initMhp,
            mhp: initMhp,
            mp: initMmp,
            mmp: initMmp,
            ac: baseP.ac != null ? baseP.ac : 4,
            dr: baseP.dr || 2,
            mr: baseP.mr || 10,
            er: baseP.er || 0,
            resFire: baseP.resFire || 0,
            resWater: baseP.resWater || 0,
            resEarth: baseP.resEarth || 0,
            resWind: baseP.resWind || 0,
            resNone: baseP.resNone || 0,
            hpRegen: baseP.hpRegen != null ? baseP.hpRegen : 3,
            mpRegen: baseP.mpRegen != null ? baseP.mpRegen : 2,
            isRanged: initIsRanged,
            isQigu: initIsQigu,
            qiguIgnoreMr: initQiguIgnoreMr,
            isMageWand: initIsMageWand,
            meleeDmg: baseP.meleeDmg != null ? baseP.meleeDmg : 8,
            meleeHit: baseP.meleeHit != null ? baseP.meleeHit : 10,
            meleeCrit: baseP.meleeCrit != null ? baseP.meleeCrit : 8,
            meleeCritDmg: baseP.meleeCritDmg || 50,
            rangedDmg: baseP.rangedDmg != null ? baseP.rangedDmg : null,
            rangedHit: baseP.rangedHit != null ? baseP.rangedHit : null,
            rangedCrit: baseP.rangedCrit != null ? baseP.rangedCrit : null,
            rangedCritDmg: baseP.rangedCritDmg != null ? baseP.rangedCritDmg : null,
            extraHit: baseP.extraHit || 0,
            extraDmg: baseP.extraDmg || 2,
            int: baseP.int || 14,
            itemSp: baseP.itemSp || 2,
            magicDmg: baseP.magicDmg || 0,
            magicCrit: baseP.magicCrit || 0,
            magicCritDmg: baseP.magicCritDmg || 50,
            wpnDmgS: baseP.wpnDmgS || 10,
            wpnDmgL: baseP.wpnDmgL || 9,
            wpnEnMult: baseP.wpnEnMult || 1,
            finalDmgMult: baseP.finalDmgMult || 1,
            wpnEle: baseP.wpnEle || '',
            unBonus: !!baseP.unBonus,
            isDualBlade: !!baseP.isDualBlade,
            isClaw: !!baseP.isClaw,
            isCrush: !!baseP.isCrush,
            equipExtraAtk: baseP.equipExtraAtk || 0,
            offhandRatio: baseP.offhandRatio || 0,
            dmgReduceMult: baseP.dmgReduceMult != null ? baseP.dmgReduceMult : 1,
            liveBuffFlags: baseP.liveBuffFlags ? Object.assign({}, baseP.liveBuffFlags) : {},
            attackIntervalSec: baseP.attackIntervalSec || 0.72,
            attackRange: baseP.attackRange || (initIsRanged ? 5.5 : (initIsMageWand ? 4.8 : 1.65)),
            meleeHitMpCount: 0,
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
            potId: baseP.potId || 'potion_heal',
            potName: baseP.potName || '紅色藥水',
            potHealAmount: baseP.potHealAmount || 35,
            potCdSec: baseP.potCdSec || 0.5,
            autoPotPct: baseP.autoPotPct != null ? baseP.autoPotPct : 0,
            mercBarrierUntil: 0,
            mercBarrierMult: 1,
            unlimitedPracticePot: !!baseP.unlimitedPracticePot,
            kills: 0,
            lootBag: {}, // itemName -> count（測試副本收穫統計）
            totalLootCount: 0,
            attackCd: 0,
            regenAccum: 0,
            skillCds: {},
            buffs: {},
            stunUntil: 0, // 暈眩／麻痺（克特盾擊、審判落雷）：期間不能移動、普攻、放技能（藥水仍可用）
            silenceUntil: 0, // 沉默（沙塵暴）：期間不能放耗魔技能，走位、普攻、喝水、瞬移、散開照常
            burnUntil: 0, // 灼燒（岩漿流星雨）
            poisonUntil: 0, // 劇毒（毒氣風暴）
            potFrostUntil: 0, // 藥水霜化（英雄王紅圈命中）：期間藥水恢復量減半
            manualMovePauseUntil: 0, // 手動走位後暫停自動追擊到此時間點
            learnedSkills: null, // 已學技能（陣列或 {id: 真值}），決定可用的限時護盾
            tacticalShieldId: null, // 指定使用哪一招限時護盾
            teleportScrolls: 0,
            terrainLavaAccum: 0,
            terrainWaterAccum: 0
        };
        applyPlayerProfile(baseP);

        var hotbarSkills = buildHotbarForClass(player.cls, player.mastery);
        var auraCycleIndex = 0;

        var compAiApi = (root && root.MOD_RPG_COMPANION_AI)
            || (typeof require === 'function' ? (function () { try { return require('./rpg-companion-ai.js'); } catch (e) { return null; } })() : null);

        var state = {
            simTimeSec: 0,
            accumMs: 0,
            stepCount: 0,
            eventSeq: 0,
            settledKills: new Set(),
            settledKillsTotal: 0,
            targetMobUid: null,
            autoAttack: true,
            autoCombat: !!config.autoCombat,
            autoCast: !!config.autoCast, // 自動放技能：只在自動戰鬥開啟時生效，預設關閉
            autoCastAt: 0,
            manualMoveVec: null,
            manualPath: false, // 目前 path 是玩家點地走位（走完前不被鎖定目標拉回）
            holdChase: false, // 自動戰鬥關閉時手動走位：鎖定保留、射程內照打，但不自己跑回去追
            bossPerf: { castHitsTaken: 0, interrupts: 0, dodges: 0 },
            pendingSkillSlot: null,
            repathCooldown: 0,
            path: [],
            tacticMode: TACTIC_MODES.ASSIST,
            manualTacticOverride: false,
            tacticProfile: {
                active: false,
                effectiveTemplateId: 'balanced',
                tacticMode: TACTIC_MODES.ASSIST,
                targetPriority: 'leader',
                healThresholdPct: 55,
                priorityRescue: false,
                memberIntents: {}
            },
            companions: [],
            squadScatter: { until: 0, cdUntil: 0, threatKey: null, evadingCone: false, goals: {} },
            squadOrder: { activeId: null, until: 0, cds: { focus_burst: 0, guard_leader: 0, hold_cover: 0 } },
            squadFormation: (compAiApi && typeof compAiApi.loadSavedFormation === 'function') ? compAiApi.loadSavedFormation() : 'iron_guard',
            royalBanner: { until: 0, extraDmg: 0, hitBonus: 0 },
            tacticalShield: null, // { id, until }
            synergy: { energy: 0, cdUntil: 0, auraUntil: 0, auraDmgBonus: 0, auraDrBonus: 0 },
            bossHall: { oaths: [], potionLimit: 0, potionsUsed: 0, permaFrost: false, rush: null, rushMods: NEUTRAL_RUSH_MODS, settled: false, defeated: false }, // 本場生效的血盟誓約與連戰祝福，隨首領生成一起定案
            objective: { mode: 'boss_kill' }, // 可替換勝負條件（由 objectiveController 管理）
            mobs: [],
            events: [] // 供渲染層每幀消費的純視覺事件佇列
        };
        var objectiveController = null;

        function addSynergyEnergy(delta) {
            if (!(delta > 0) || player.dead) return;
            var prev = state.synergy.energy || 0;
            var next = Math.min(SYNERGY_MAX, +(prev + delta).toFixed(2));
            state.synergy.energy = next;
            if (prev < SYNERGY_MAX && next >= SYNERGY_MAX) {
                var uDef = getUltimateForClass(player.cls);
                emit({ type: 'synergy_ready', ultId: uDef.id, ultName: uDef.name, shortLabel: uDef.shortLabel, color: uDef.color, u: player.u, v: player.v });
            }
        }

        function resetBossPerf() {
            state.bossPerf = { castHitsTaken: 0, interrupts: 0, dodges: 0 };
        }

        function getPlayerAttackIntervalSec() {
            return Math.max(0.18, player.attackIntervalSec * (getPlayerBuffBonuses(player).atkIntervalMult || 1));
        }

        // 恢復「主動接敵」：清掉手動走位留下的暫停與不追擊狀態
        /**
         * 自動放技能：每 0.25 秒最多一招，一律走 dispatchCommand（冷卻／魔力／沉默／射程由同一套規則把關）。
         * 順序：斷招 → 補血 → 增益 → 精準目標 → 奧義 → 攻擊技；反傷架勢與血壁期間不放攻擊技。
         */
        function stepAutoCast() {
            if (!state.autoCast || state.pendingSkillSlot || state.simTimeSec < state.autoCastAt) return;
            var tgt = findMob(state.targetMobUid);
            if (!tgt || tgt.state === MOB_STATES.DEAD || dist2D(player.u, player.v, tgt.u, tgt.v) > 12) return;
            state.autoCastAt = state.simTimeSec + 0.25;
            var seen = {};
            var skills = hotbarSkills.filter(function (s) { return s && !seen[s.id] && (seen[s.id] = true); });
            function cast(sk) { return dispatchCommand({ type: 'use_hotbar', slot: sk.slot }).ok; }
            function castFirst(list) { return list.some(cast); }

            var breaker = skills.find(function (s) { return s.interruptBoss; });
            var ultReady = (tgt.role === 'boss' || tgt.siegeRole || tgt.siegeGroup) && state.synergy.energy >= SYNERGY_MAX && state.simTimeSec >= (state.synergy.cdUntil || 0);
            if (tgt.castState && tgt.castState.duration > 0) {
                if (castFirst(skills.filter(function (s) { return s.interruptBoss; }))) return;
                if (ultReady && dispatchCommand({ type: 'cast_synergy_ultimate' }).ok) return;
            }
            if (player.hp < player.mhp * 0.6 && castFirst(skills.filter(function (s) { return s.type === 'heal'; }))) return;
            if (castFirst(skills.filter(function (s) {
                var b = player.buffs[s.id];
                return (s.type === 'self_buff' || s.type === 'speed_potion') && !(b && b.remainingSec > 1);
            }))) return;
            if (tgt.guardUntil > state.simTimeSec || tgt.reflectWall) return;
            if (!(tgt.preciseUntil > state.simTimeSec) && castFirst(skills.filter(function (s) { return s.type === 'debuff'; }))) return;
            if (ultReady && dispatchCommand({ type: 'cast_synergy_ultimate' }).ok) return;
            // 攻擊技從高階往低階試；留一次斷招的魔力
            castFirst(skills.filter(function (s) {
                return (s.type === 'magic_single' || s.type === 'magic_aoe' || s.type === 'class_atk' || s.type === 'multi_ranged')
                    && (s.interruptBoss || !breaker || player.mp >= s.mp + breaker.mp);
            }).sort(function (a, b) { return b.slot - a.slot; }));
        }

        function resumeEngage() {
            state.manualPath = false;
            state.holdChase = false;
            player.manualMovePauseUntil = 0;
        }

        // 角色檔案：已學技能、指定護盾、瞬間移動卷軸張數（只更新有給的欄位）
        function applyPlayerProfile(profile) {
            if (!profile || typeof profile !== 'object') return { ok: false, reason: 'invalid_profile' };
            if (profile.learnedSkills !== undefined) {
                player.learnedSkills = Array.isArray(profile.learnedSkills)
                    ? profile.learnedSkills.slice()
                    : (profile.learnedSkills && typeof profile.learnedSkills === 'object' ? Object.assign({}, profile.learnedSkills) : null);
            }
            if (profile.tacticalShieldId !== undefined) {
                player.tacticalShieldId = TACTICAL_SHIELDS[profile.tacticalShieldId] ? profile.tacticalShieldId : null;
            }
            if (profile.teleportScrolls !== undefined) {
                player.teleportScrolls = Math.max(0, Math.floor(Number(profile.teleportScrolls) || 0));
            }
            return { ok: true };
        }

        // 手動走位：保留鎖定。自動戰鬥只暫停追擊；cancelAuto 才真的關閉自動戰鬥
        function beginManualMove(cancelAuto) {
            var res = { autoCombatDisabled: false, autoCombatPaused: false };
            if (state.autoCombat && cancelAuto) {
                state.autoCombat = false;
                res.autoCombatDisabled = true;
            }
            if (state.autoCombat) {
                player.manualMovePauseUntil = state.simTimeSec + MANUAL_MOVE_PAUSE_SEC;
                state.holdChase = false;
                res.autoCombatPaused = true;
            } else {
                state.holdChase = true;
            }
            return res;
        }

        function emit(ev) {
            ev.simTimeSec = +state.simTimeSec.toFixed(3);
            if (hallTracker) {
                hallTracker.ingestEvent(ev);
            }
            state.events.push(ev);
        }

        function resetHallTracker() {
            if (map && map.isBossHall && bossHallApi && typeof bossHallApi.createEncounterTracker === 'function') {
                hallTracker = bossHallApi.createEncounterTracker({
                    bossId: map.bossId || hallConfig.bossId || 'baphomet',
                    difficulty: hallConfig.difficulty || (liveSyncMode ? 'authentic' : 'practice'),
                    formalMode: !!(liveSyncMode && hallConfig.formalMode),
                    player: player,
                    companions: state.companions
                });
            } else {
                hallTracker = null;
            }
        }

        // 誓約只在生成首領時定案：首領強度、藥水限制與印記加成才會永遠是同一組
        function syncBossHallOaths() {
            var ids = (map && map.isBossHall && bossHallApi && typeof bossHallApi.normalizeOathIds === 'function')
                ? bossHallApi.normalizeOathIds(hallConfig.oaths, hallConfig.difficulty)
                : [];
            var flask = ids.indexOf('oath_frost_flask') >= 0 ? bossHallApi.OATH_CATALOG.oath_frost_flask : null;
            var rush = normalizeRush(hallConfig.rush);
            var mods = rush ? bossHallApi.aggregateRushBlessings(rush.blessings) : NEUTRAL_RUSH_MODS;
            state.bossHall = {
                oaths: ids,
                potionLimit: flask ? flask.potionLimit + mods.extraPotions : 0,
                potionsUsed: 0,
                permaFrost: !!flask,
                rush: rush,
                rushMods: mods,
                settled: false, // 本場已送出過關或敗退；每次生成首領（含 setMap）重置
                defeated: false
            };
        }

        // 過關與敗退共用同一個結算名額：先搶到的算數，同一場不會兩者都發
        function claimHallSettlement(isDefeat) {
            if (!map || !map.isBossHall || state.bossHall.settled) return false;
            state.bossHall.settled = true;
            state.bossHall.defeated = isDefeat;
            return true;
        }

        // 只有殿堂場地、且是認得的連戰或傲慢之塔遠征才成立，其餘一律當一般場
        function normalizeRush(r) {
            if (!r || !map || !map.isBossHall || !bossHallApi || typeof bossHallApi.aggregateRushBlessings !== 'function') return null;
            var isToiExped = r.rushId === 'toi_expedition';
            if (!isToiExped && bossHallApi.BOSS_RUSH_ORDER.indexOf(r.rushId) < 0) return null;
            var defStages = isToiExped ? 7 : bossHallApi.BOSS_RUSH_CATALOG[r.rushId].bosses.length;
            return {
                runId: String(r.runId || ''),
                rushId: r.rushId,
                stageIndex: Math.max(0, Math.floor(Number(r.stageIndex)) || 0),
                stageTotal: Math.max(1, Math.floor(Number(r.stageTotal)) || defStages),
                blessings: Array.isArray(r.blessings) ? r.blessings.filter(function (id) { return bossHallApi.RUSH_BLESSING_ORDER.indexOf(id) >= 0; }) : []
            };
        }

        function getRushView() {
            var r = state.bossHall.rush;
            return r ? Object.assign({}, r, { blessings: r.blessings.slice() }) : null;
        }

        function getRushReport() {
            var r = state.bossHall.rush;
            return r ? {
                runId: r.runId, rushId: r.rushId, stageIndex: r.stageIndex, stageTotal: r.stageTotal,
                isFinalStage: r.stageIndex + 1 >= r.stageTotal, blessings: r.blessings.slice()
            } : null;
        }

        // 上一關剩餘的血魔藥水；沒給或不是數字的欄位維持原狀，滿血不會被誤設成 1
        function applyCarryVitals(carry) {
            if (!carry || !state.bossHall.rush) return;
            var num = function (v) { return v != null && Number.isFinite(Number(v)) ? Math.floor(Number(v)) : null; };
            var hp = num(carry.hp);
            var mp = num(carry.mp);
            var pots = num(carry.potions);
            if (hp != null) player.hp = Math.max(1, Math.min(player.mhp, hp));
            if (mp != null) player.mp = Math.max(0, Math.min(player.mmp, mp));
            if (pots != null) player.potions = Math.max(0, pots);
        }

        // 統一查詢王族戰歌（灼熱武器）即時加成，供主角與同伴物理／法術／奇古獸共用
        function getActiveRoyalBannerBonus() {
            if (state.royalBanner && state.royalBanner.until > state.simTimeSec) {
                return { dmg: state.royalBanner.extraDmg || 0, hit: state.royalBanner.hitBonus || 0 };
            }
            return { dmg: 0, hit: 0 };
        }

        // 主角攻擊用的數值：祝福與奧義暴擊加成只在計算當下疊加，不寫回角色
        function getPlayerAttacker(extraCritBonus) {
            var bonus = (state.bossHall.rushMods.critBonus || 0) + (extraCritBonus || 0);
            var rb = getActiveRoyalBannerBonus();
            var rbOn = rb.dmg > 0 || rb.hit > 0;
            if (!(bonus > 0) && !rbOn) return player;
            var out = Object.assign({}, player);
            if (bonus > 0) {
                out.meleeCrit = (player.meleeCrit || 5) + bonus;
                out.rangedCrit = player.rangedCrit != null ? player.rangedCrit + bonus : null;
            }
            if (rbOn) {
                out.extraDmg = (player.extraDmg || 0) + rb.dmg;
                out.extraHit = (player.extraHit || 0) + rb.hit;
            }
            return out;
        }

        // 祝福減傷後的傷害（主角與同伴共用），最低 1
        function rushTakenDmg(dmg) {
            var mult = state.bossHall.rushMods.dmgTakenMult;
            return dmg > 0 && mult !== 1 ? Math.max(1, Math.round(dmg * mult)) : dmg;
        }

        // 藥水與卷軸（item_）不算技能，冷卻不縮短
        function skillCdSec(sk) {
            return sk.id.indexOf('item_') === 0 ? sk.cdSec : sk.cdSec * state.bossHall.rushMods.skillCdMult;
        }

        function tacCdSec(sec) {
            return sec * state.bossHall.rushMods.tacCdMult;
        }

        function applyLifesteal(actualDmg) {
            var mods = state.bossHall.rushMods;
            if (!(mods.lifestealPct > 0) || player.dead || player.hp >= player.mhp) return;
            var heal = Math.min(mods.lifestealCap, Math.floor(actualDmg * mods.lifestealPct), Math.ceil(player.mhp - player.hp));
            if (heal <= 0) return;
            player.hp = Math.min(player.mhp, player.hp + heal);
            // 每次命中都可能觸發，獨立成一種事件，不借用 player_heal（會播補血動作與音效）
            emit({ type: 'player_lifesteal', amount: heal, u: player.u, v: player.v });
        }

        function isOathPotionSpent() {
            return state.bossHall.potionLimit > 0 && state.bossHall.potionsUsed >= state.bossHall.potionLimit;
        }

        function resolveBossStats(dbMob, bossIdOrMobId, difficultyOverride) {
            var useBossHallProfile = !!(difficultyOverride || (map && map.isBossHall));
            if (useBossHallProfile) {
                var diff = difficultyOverride || hallConfig.difficulty || ((liveSyncMode && player.lv >= 45) ? 'authentic' : 'practice');
                var bid = bossIdOrMobId || (map && map.bossId) || 'baphomet';
                if (toiApi && typeof toiApi.isToiBossId === 'function' && toiApi.isToiBossId(bid)) {
                    return toiApi.buildToiCombatProfile(bid, diff);
                }
                if (bossHallApi && typeof bossHallApi.resolveBossCombatProfile === 'function') {
                    var profile = bossHallApi.resolveBossCombatProfile(bid, diff, dbMob);
                    return state.bossHall.oaths.length ? bossHallApi.applyOathsToBossProfile(profile, state.bossHall.oaths) : profile;
                }
            }
            var isAuth = !!(liveSyncMode && player.lv >= 45);
            if (isAuth) {
                return {
                    lv: (dbMob && dbMob.lv) || 61,
                    hp: (dbMob && dbMob.hp) || 16000,
                    ac: (dbMob && dbMob.ac != null) ? dbMob.ac : -65,
                    mr: (dbMob && dbMob.mr) || 80,
                    dr: 8,
                    exp: (dbMob && dbMob.exp) || 2602,
                    goldMin: (dbMob && dbMob.goldMin) || 365,
                    goldMax: (dbMob && dbMob.goldMax) || 1354,
                    atkSpd: (dbMob && dbMob.atkSpd) || 1.5,
                    dmg: (dbMob && Array.isArray(dbMob.dmg)) ? dbMob.dmg : [3, 89],
                    db: (dbMob && dbMob.db) || 27,
                    hit: (dbMob && dbMob.hit) || 73,
                    hard: true,
                    cdMult: 1,
                    difficultyTag: 'authentic'
                };
            }
            return {
                lv: 28,
                hp: 950,
                ac: -18,
                mr: 35,
                dr: 3,
                exp: 850,
                goldMin: 220,
                goldMax: 650,
                atkSpd: 1.5,
                dmg: [8, 18],
                db: 6,
                hit: 18,
                hard: true,
                cdMult: 1,
                difficultyTag: 'challenge'
            };
        }

        function createMobInstance(sp, idx) {
            var dbMob = config.mobDb ? config.mobDb[sp.mobId] : ((typeof DB !== 'undefined' && DB.mobs) ? DB.mobs[sp.mobId] : null);
            var role = sp.role || 'melee';
            var isBoss = role === 'boss';
            var isSummonAdd = !!sp.isSummonAdd;
            var noLoot = !!(sp.noLoot || isSummonAdd);
            var bossStats = isBoss ? resolveBossStats(dbMob, sp.bossId || sp.mobId, hallConfig.difficulty) : null;
            var maxHp = sp.hpOverride != null ? sp.hpOverride : (bossStats ? bossStats.hp : (dbMob ? dbMob.hp : (role === 'elite' ? 150 : (role === 'ranged' ? 12 : 6))));
            // 半身破地的巨型魔王：整場不移動，直接坐在刷點上（不加半格偏移，才會對準裂隙中央）
            var stationaryBoss = !!(sp.stationaryBoss || sp.mobId === GILTAS_MOB_ID);
            var tileOffset = stationaryBoss ? 0 : 0.5;
            var aggroRange = isBoss ? 8.2 : (isSummonAdd ? 12.0 : ((dbMob && dbMob.beh === '主動') ? 5.5 : (role === 'elite' ? 4.5 : 3.8)));
            return {
                uid: sp.uid || ('mob_' + (idx + 1)),
                mobId: sp.mobId,
                bossId: sp.bossId || sp.mobId,
                name: dbMob ? dbMob.n : sp.name,
                lv: sp.lvOverride != null ? sp.lvOverride : (bossStats ? bossStats.lv : (dbMob ? dbMob.lv : (role === 'elite' ? 13 : 3))),
                size: isBoss ? 'L' : (dbMob ? (dbMob.s || 'S') : (role === 'elite' ? 'L' : 'S')),
                hard: bossStats ? bossStats.hard : (!!(dbMob && dbMob.hard) || role === 'elite'),
                ac: sp.acOverride != null ? sp.acOverride : (bossStats ? bossStats.ac : (dbMob && dbMob.ac != null ? dbMob.ac : (role === 'elite' ? -1 : 10))),
                mr: bossStats ? bossStats.mr : (dbMob ? (dbMob.mr || 0) : 0),
                dr: bossStats ? bossStats.dr : (isSummonAdd ? 2 : (role === 'elite' ? 2 : 0)),
                exp: noLoot ? 0 : (bossStats ? bossStats.exp : (dbMob ? (dbMob.exp || 10) : (role === 'elite' ? 170 : 10))),
                goldMin: noLoot ? 0 : (bossStats ? bossStats.goldMin : (dbMob ? (dbMob.goldMin || 10) : 10)),
                goldMax: noLoot ? 0 : (bossStats ? bossStats.goldMax : (dbMob ? (dbMob.goldMax || 30) : 30)),
                atkSpd: bossStats ? bossStats.atkSpd : (dbMob ? (dbMob.atkSpd || 2) : 2),
                dmg: sp.dmgOverride || (bossStats ? bossStats.dmg : (dbMob && Array.isArray(dbMob.dmg) ? dbMob.dmg : (role === 'elite' ? [2, 14] : [2, 3]))),
                db: sp.dbOverride != null ? sp.dbOverride : (bossStats ? bossStats.db : (dbMob ? (dbMob.db || 2) : 2)),
                hit: sp.hitOverride != null ? sp.hitOverride : (bossStats ? bossStats.hit : (dbMob ? (dbMob.hit || 0) : 0)),
                role: role,
                isBoss: isBoss,
                ele: (dbMob && dbMob.e) || '',
                un: !!(dbMob && dbMob.un),
                isSummonAdd: isSummonAdd,
                noLoot: noLoot,
                cdMult: bossStats ? (bossStats.cdMult || 1) : 1,
                castDmgScale: bossStats ? (bossStats.castDmgScale || 1) : 1,
                castBaseDmg: bossStats ? (Number(bossStats.castBaseDmg) || 0) : 0,
                toiRareMult: bossStats ? (Number(bossStats.lootRareMult) || 1) : 1,
                massCancel: !!(bossStats && bossStats.massCancel),
                isToiBoss: !!(bossStats && (bossStats.isToi || bossStats.toiFloor > 0)),
                atkDmgScale: bossStats ? (Number(bossStats.atkDmgScale) || 1) : 1,
                castFloorScale: bossStats ? (Number(bossStats.castFloorScale) || 1) : 1,
                oathCastTimeScale: bossStats ? (Number(bossStats.oathCastTimeScale) || 1) : 1,
                stationaryBoss: stationaryBoss,
                hitboxRadius: stationaryBoss ? GILTAS_MELEE_REACH : 0, // 體型巨大：離中心這麼近就算打得到（0＝一般體型）
                reflectWall: null, // 血壁空間 { kind, until, duration, ratio }
                reflectWallReadyAt: 0,
                lastReflectKind: null,
                isPhantom: !!sp.isPhantom,
                staggerUntil: 0,
                guardUntil: 0,
                judgmentToggle: false,
                difficultyTag: bossStats ? bossStats.difficultyTag : 'normal',
                hp: maxHp,
                maxHp: maxHp,
                spawnU: sp.u + tileOffset,
                spawnV: sp.v + tileOffset,
                u: sp.u + tileOffset,
                v: sp.v + tileOffset,
                prevU: sp.u + tileOffset,
                prevV: sp.v + tileOffset,
                dir8: 5,
                state: isSummonAdd ? MOB_STATES.CHASE : MOB_STATES.IDLE,
                aggroRange: isBoss ? ((map && map.isBossHall) ? 8.2 : 7.0) : (isSummonAdd ? 12.0 : ((dbMob && dbMob.beh === '主動') ? 5.5 : (role === 'elite' ? 4.5 : 3.8))),
                attackRange: isBoss ? (sp.mobId === 'blackelder' ? 4.4 : (stationaryBoss ? GILTAS_ATTACK_RANGE : 2.1)) : (role === 'ranged' ? 4.8 : (role === 'elite' ? 1.85 : 1.55)),
                leashRange: isBoss ? ((map && map.isBossHall) ? 14.5 : 12.0) : (isSummonAdd ? 18.0 : 9.5),
                moveSpeed: isBoss ? 1.85 : (isSummonAdd ? 2.25 : (role === 'elite' ? 1.55 : 2.15)),
                attackCd: 0,
                castCd: isBoss ? 2.5 : 0,
                castState: null,
                castCycle: 0,
                massCancelReadyAt: 0,
                summonedAdds: false,
                waveQueue: 0,
                waveDelayTimer: 0,
                stunUntil: 0,
                stateTimer: 1.0 + rng() * 2.5,
                patrolTarget: null,
                respawnTimer: 0,
                respawnSec: sp.respawnSec != null ? sp.respawnSec : (isBoss ? 25.0 : (role === 'elite' ? 12.0 : 6.0)),
                preciseUntil: 0,
                preciseAmp: 0,
                hurtFlash: 0,
                phase: rng() * Math.PI * 2,
                partBreak: isBoss ? createPartBreak(sp, maxHp) : null
            };
        }

        // 可破壞部位只有殿堂主王有；野外頭目與召喚物都是 null
        function resolvePartSpecForBoss(bidOrMobId, mobId) {
            if (toiApi && typeof toiApi.getToiFloorSpec === 'function') {
                var tSp = toiApi.getToiFloorSpec(bidOrMobId) || toiApi.getToiFloorSpec(mobId);
                if (tSp && tSp.breakablePart) return { id: tSp.id, part: Object.assign({ thresholdRatio: tSp.breakablePart.hpPct || 0.09 }, tSp.breakablePart) };
            }
            if (bossHallApi && typeof bossHallApi.getBossSpec === 'function') {
                var spec = bossHallApi.getBossSpec(bidOrMobId);
                if (spec && (!mobId || spec.mobId === mobId) && spec.breakablePart) return { id: spec.id, part: spec.breakablePart };
            }
            return null;
        }
        function createPartBreak(sp, bossMaxHp) {
            if (!map || !map.isBossHall) return null;
            var hit = resolvePartSpecForBoss(sp.bossId || sp.mobId, sp.mobId);
            if (!hit) return null;
            var part = hit.part;
            return {
                id: part.id, name: part.name, actionLabel: part.actionLabel, effectDesc: part.effectDesc,
                maxHp: partBreakMaxHp(part, bossMaxHp), dmg: 0, broken: false
            };
        }

        function partBreakMaxHp(part, bossMaxHp) {
            return Math.max(PART_BREAK_MIN_HP, Math.round(bossMaxHp * (part.thresholdRatio || 0.08)));
        }

        // 王補滿血重新開打（脫戰歸位、重生）：部位一併復原，門檻依目前血池重算
        function resetPartBreak(mob) {
            if (!mob.partBreak) return;
            var hit = resolvePartSpecForBoss(mob.bossId, mob.mobId);
            if (hit) mob.partBreak.maxHp = partBreakMaxHp(hit.part, mob.maxHp);
            mob.partBreak.dmg = 0;
            mob.partBreak.broken = false;
        }

        function isPartBroken(mob) {
            return !!(mob.partBreak && mob.partBreak.broken);
        }

        function partCastDmgMult(mob) {
            if (!isPartBroken(mob)) return 1;
            if (mob.isToiBoss) return 0.85;
            var spec = (bossHallApi && bossHallApi.BOSS_CATALOG)
                ? (bossHallApi.BOSS_CATALOG[mob.bossId] || bossHallApi.BOSS_CATALOG[mob.mobId])
                : null;
            if (spec && typeof spec.partBrokenCastMult === 'number') return spec.partBrokenCastMult;
            return PART_BROKEN_CAST_DMG_MULT[mob.mobId] || 1;
        }

        // 清除指定首領（或場上全部）之存活召喚物（水珠／黑騎士護衛／長老幻影），並重置召喚標記
        function clearSummonedAdds(boss) {
            if (boss) boss.summonedAdds = false;
            var kept = [];
            for (var si = 0; si < state.mobs.length; si++) {
                var sm = state.mobs[si];
                var matchAdd = sm && sm.isSummonAdd && (!boss || !sm.orbBossUid || sm.orbBossUid === boss.uid);
                if (matchAdd) {
                    if (state.targetMobUid === sm.uid) state.targetMobUid = null;
                    for (var ci = 0; ci < state.companions.length; ci++) {
                        if (state.companions[ci].targetMobUid === sm.uid) state.companions[ci].targetMobUid = null;
                    }
                    continue;
                }
                kept.push(sm);
            }
            if (kept.length !== state.mobs.length) {
                state.mobs = kept;
            }
        }

        function isFormalHall() {
            return !!(liveSyncMode && hallConfig.formalMode);
        }

        // 只有斷招後的破綻期間打得動部位（奧義合擊可額外套用 partMult 部位加倍）
        function applyPartBreakDamage(mob, actualDmg, extraMult) {
            var pb = mob.partBreak;
            if (!pb || pb.broken || !(mob.staggerUntil > state.simTimeSec) || !(actualDmg > 0)) return 0;
            var mult = state.bossHall.rushMods.partDmgMult * (extraMult > 0 ? extraMult : 1);
            var added = Math.round(actualDmg * mult);
            var before = pb.dmg;
            pb.dmg = Math.min(pb.maxHp, pb.dmg + added);
            var delta = pb.dmg - before;
            if (pb.dmg < pb.maxHp) return delta;
            pb.broken = true;
            mob.staggerUntil = Math.max(mob.staggerUntil, state.simTimeSec + PART_BREAK_STAGGER_SEC);
            // 已經在進行中的招式也立刻吃到削弱（預警圈大小與詠唱時間不中途改變）
            if (mob.reflectWall && mob.reflectWall.until > state.simTimeSec) mob.reflectWall.ratio = GILTAS_BROKEN_WALL_REFLECT;
            if (mob.mobId === 'kurt' && mob.castState && mob.castState.stunKind === 'stun') mob.castState.stunOnHit = 0;
            if (mob.mobId === 'blackelder' && mob.waveQueue > 0) mob.waveQueue -= 1;
            var pbSpecHit = resolvePartSpecForBoss(mob.bossId, mob.mobId);
            emit({
                type: 'boss_part_broken', mobUid: mob.uid, mobName: mob.name, bossId: (pbSpecHit && pbSpecHit.id) || (bossHallApi ? bossHallApi.getBossSpec(mob.bossId).id : mob.bossId),
                partId: pb.id, partName: pb.name, actionLabel: pb.actionLabel, effectDesc: pb.effectDesc,
                u: mob.u, v: mob.v, bonusSigil: isFormalHall() && mob.difficultyTag !== 'practice' ? 1 : 0
            });
            return delta;
        }

        function getBossPartBreak() {
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                var pb = m.partBreak;
                if (!pb || m.state === MOB_STATES.DEAD) continue;
                var gbHit = resolvePartSpecForBoss(m.bossId, m.mobId);
                return {
                    mobUid: m.uid, bossId: (gbHit && gbHit.id) || (bossHallApi ? bossHallApi.getBossSpec(m.bossId).id : m.bossId),
                    id: pb.id, name: pb.name, actionLabel: pb.actionLabel, effectDesc: pb.effectDesc,
                    dmg: pb.dmg, maxHp: pb.maxHp, pct: Math.floor(pb.dmg / pb.maxHp * 100), broken: pb.broken
                };
            }
            return null;
        }

        function setLiveSyncMode(flag) {
            liveSyncMode = !!flag;
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m.role !== 'boss' || m.state === MOB_STATES.DEAD) continue;
                if (!map || !map.isBossHall) {
                    if (m.state === MOB_STATES.IDLE || m.hp >= m.maxHp) {
                        var dbMob = config.mobDb ? config.mobDb[m.mobId] : ((typeof DB !== 'undefined' && DB.mobs) ? DB.mobs[m.mobId] : null);
                        var bs = resolveBossStats(dbMob, m.bossId || m.mobId, null);
                        m.lv = bs.lv;
                        m.maxHp = bs.hp;
                        m.hp = bs.hp;
                        m.ac = bs.ac;
                        m.mr = bs.mr;
                        m.dr = bs.dr;
                        m.exp = bs.exp;
                        m.goldMin = bs.goldMin;
                        m.goldMax = bs.goldMax;
                        m.dmg = bs.dmg;
                        m.db = bs.db;
                        m.hit = bs.hit;
                        m.cdMult = bs.cdMult || 1;
                        m.castBaseDmg = Number(bs.castBaseDmg) || 0;
                        m.atkDmgScale = Number(bs.atkDmgScale) || 1;
                        m.difficultyTag = bs.difficultyTag;
                    }
                }
            }
            return liveSyncMode;
        }

        // 掉寶設定（{ partyDropMult, relicDropX2, pityTriggered }）：建立引擎時由 config 帶入，換王時可再更新
        function setBossLootOpts(opts) {
            config.bossLootOpts = opts ? Object.assign({}, opts) : null;
        }

        // 場景換王時以 lootOpts 傳入，與建立引擎時的 bossLootOpts 視為同一份設定
        function pickLootOpts(opts) {
            return opts.bossLootOpts !== undefined ? opts.bossLootOpts : opts.lootOpts;
        }

        function configureBossHall(opts) {
            opts = opts || {};
            if (opts.bossId) hallConfig.bossId = opts.bossId;
            if (opts.difficulty !== undefined) hallConfig.difficulty = opts.difficulty;
            if (opts.formalMode !== undefined) hallConfig.formalMode = !!opts.formalMode;
            if (opts.partyHpScale !== undefined) hallConfig.partyHpScale = opts.partyHpScale !== false;
            if (opts.oaths !== undefined) hallConfig.oaths = opts.oaths || []; // 下次生成首領時生效
            if (pickLootOpts(opts) !== undefined) setBossLootOpts(pickLootOpts(opts));
            applyHeroicPartyHpScale();
            resetHallTracker();
        }

        function countMercs(aliveOnly) {
            return state.companions.filter(function (c) {
                return c.kind === 'merc' && !(aliveOnly && c.state === COMPANION_STATES.DOWNED);
            }).length;
        }

        // 英雄王血池隨傭兵人數放大；只在王還滿血（未開打）時調整，一律從原始血量重算所以不會疊乘
        function applyHeroicPartyHpScale() {
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m.role !== 'boss' || m.difficultyTag !== 'heroic' || m.state === MOB_STATES.DEAD || m.hp !== m.maxHp) continue;
                if (m._baseHeroicMaxHp == null) m._baseHeroicMaxHp = m.maxHp;
                m.partyHpMult = hallConfig.partyHpScale ? computeHeroicPartyHpMult(countMercs(true)) : 1;
                m.maxHp = Math.round(m._baseHeroicMaxHp * m.partyHpMult);
                m.hp = m.maxHp;
                if (m.partBreak && m.partBreak.dmg === 0) resetPartBreak(m); // 血池變了，門檻跟著變
            }
        }

        function getSiegeState() {
            return (objectiveController && typeof objectiveController.getState === 'function')
                ? objectiveController.getState()
                : null;
        }

        function damageSiegeTower(rawDmg, mob) {
            return (objectiveController && typeof objectiveController.damageTower === 'function')
                ? objectiveController.damageTower(rawDmg, mob)
                : 0;
        }

        function initObjectiveForMap() {
            if (objectiveController && typeof objectiveController.cleanup === 'function') {
                objectiveController.cleanup();
            }
            objectiveController = null;
            var assaultApi = root.MOD_RPG_SIEGE_ASSAULT;
            if (map && map.isSiegeAssault && assaultApi && typeof assaultApi.createAssaultObjectiveController === 'function') {
                objectiveController = assaultApi.createAssaultObjectiveController({
                    state: state,
                    player: player,
                    map: map,
                    hallConfig: hallConfig,
                    isLiveSyncMode: function () { return liveSyncMode; },
                    rng: rng,
                    MOB_STATES: MOB_STATES,
                    COMPANION_STATES: COMPANION_STATES,
                    sessionTag: sessionTag,
                    getMapRunSeq: function () { return mapRunSeq; },
                    countMercs: countMercs,
                    createMobInstance: createMobInstance,
                    emit: emit,
                    claimHallSettlement: claimHallSettlement,
                    getHallTracker: function () { return hallTracker; },
                    damagePlayer: damagePlayer,
                    damageCompanion: damageCompanion,
                    clearAilments: clearAilments,
                    isInSafeZone: isInSafeZone,
                    dist2D: dist2D
                });
                objectiveController.init();
                return true;
            }
            if (map && map.isSiegeDefense && siegeApi && typeof siegeApi.createSiegeObjectiveController === 'function') {
                objectiveController = siegeApi.createSiegeObjectiveController({
                    state: state,
                    player: player,
                    map: map,
                    hallConfig: hallConfig,
                    isLiveSyncMode: function () { return liveSyncMode; },
                    rng: rng,
                    MOB_STATES: MOB_STATES,
                    COMPANION_STATES: COMPANION_STATES,
                    sessionTag: sessionTag,
                    getMapRunSeq: function () { return mapRunSeq; },
                    countMercs: countMercs,
                    createMobInstance: createMobInstance,
                    emit: emit,
                    claimHallSettlement: claimHallSettlement,
                    settleMobKill: settleMobKill,
                    getHallTracker: function () { return hallTracker; },
                    clearAilments: clearAilments,
                    isInSafeZone: isInSafeZone,
                    dist2D: dist2D
                });
                objectiveController.init();
                return true;
            }
            state.objective = { mode: 'boss_kill' };
            return false;
        }

        function spawnMobs(countOverride) {
            state.mobs = [];
            syncBossHallOaths();
            if (!map) return;
            if (initObjectiveForMap()) {
                state.targetMobUid = null;
                resetBossPerf();
                resetHallTracker();
                if (objectiveController && typeof objectiveController.start === 'function') {
                    objectiveController.start();
                }
                return;
            }
            var base = map.monsterSpawns || [];
            var total = map.isBossHall ? base.length : (countOverride || base.length);
            for (var i = 0; i < total; i++) {
                var sp = base[i % base.length];
                var spawnSpec = { mobId: sp.mobId, bossId: sp.bossId, name: sp.name, role: sp.role, u: sp.u, v: sp.v, respawnSec: sp.respawnSec, stationaryBoss: sp.stationaryBoss };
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
            applyHeroicPartyHpScale();
            resetBossPerf();
            resetHallTracker();
        }

        function findMob(uid) {
            if (!uid) return null;
            for (var i = 0; i < state.mobs.length; i++) {
                if (state.mobs[i].uid === uid) return state.mobs[i];
            }
            return null;
        }

        var GROUND_SHALLOW_WATER = 6;
        var GROUND_LAVA_EDGE = 7;
        var TERRAIN_COVER_DMG_MULT = 0.35;
        var TERRAIN_LAVA_TICK_SEC = 1.5;
        var TERRAIN_LAVA_HP_PCT = 0.025;
        var TERRAIN_WATER_TICK_SEC = 2.0;
        var TERRAIN_WATER_MP_GAIN = 4;
        var TERRAIN_WATER_SPEED_MULT = 0.88;

        function getGroundAt(u, v) {
            if (!map || typeof map.getGround !== 'function') return 0;
            return map.getGround(Math.floor(u), Math.floor(v));
        }

        function isInSafeZone(u, v) {
            return getGroundAt(u, v) === 2; // GROUND.SAFE = 2
        }

        // v5.3.0 機制 1：判斷單位是否位於可擋招掩體柱（terrainCover）後方陰影錐內
        function findCoveringPillar(casterU, casterV, unitU, unitV) {
            if (!map || !Array.isArray(map.coverPillars) || !map.coverPillars.length) return null;
            var best = null;
            var bestDist = Infinity;
            for (var i = 0; i < map.coverPillars.length; i++) {
                var p = map.coverPillars[i];
                if (!p || !p.terrainCover) continue;
                var pu = p.u + 0.5;
                var pv = p.v + 0.5;
                var coverRad = p.coverRadius || 3.6;
                var dUnitPillar = dist2D(unitU, unitV, pu, pv);
                if (dUnitPillar > coverRad) continue;
                var dCasterUnit = dist2D(casterU, casterV, unitU, unitV);
                var dCasterPillar = dist2D(casterU, casterV, pu, pv);
                if (dCasterPillar < 0.35 || dCasterUnit <= dCasterPillar + 0.15) continue;
                var ux = unitU - casterU;
                var uy = unitV - casterV;
                var px = pu - casterU;
                var py = pv - casterV;
                var cosAng = (px * ux + py * uy) / (dCasterPillar * dCasterUnit);
                // 點到施法者→目標線段的垂直距離
                var tProj = Math.max(0, Math.min(1, (px * ux + py * uy) / (dCasterUnit * dCasterUnit)));
                var perpDist = Math.hypot(pu - (casterU + ux * tProj), pv - (casterV + uy * tProj));
                if (cosAng >= 0.86 || perpDist <= 1.15) {
                    if (dUnitPillar < bestDist) {
                        bestDist = dUnitPillar;
                        best = p;
                    }
                }
            }
            return best;
        }

        // v5.3.0 / v5.6.0 機制 4：避雷晶碑／雷紋碑／銀焰柱吸雷充能（每波施法至多觸發 1 次）
        function triggerLightningBeacons(mob, cs, zones) {
            if (!map || !Array.isArray(map.terrainBeacons) || !map.terrainBeacons.length) return false;
            var skName = (cs && cs.skn) ? String(cs.skn) : '';
            var isLightningCast = (cs && cs.colorKind === 'lightning')
                || (mob && (mob.mobId === 'lindvior' || mob.mobId === 'blackelder' || mob.mobId === 'elder' || mob.mobId === 'kurt'))
                || (cs && (cs.fxKey === 'fx_lightning_strike' || cs.fxKey === 'fx_thunder_storm'))
                || skName.indexOf('雷') >= 0;
            if (!isLightningCast) return false;
            for (var bi = 0; bi < map.terrainBeacons.length; bi++) {
                var b = map.terrainBeacons[bi];
                if (!b || b.kind !== 'lightning_rod') continue;
                var bu = b.u + 0.5;
                var bv = b.v + 0.5;
                var rad = b.radius || 4.5;
                var hitSrcU = null;
                var hitSrcV = null;
                if (Array.isArray(zones)) {
                    for (var zi = 0; zi < zones.length; zi++) {
                        var z = zones[zi];
                        if (!z) continue;
                        if (dist2D(z.u, z.v, bu, bv) <= rad + (z.radius || 0) * 0.35) {
                            hitSrcU = z.u;
                            hitSrcV = z.v;
                            break;
                        }
                    }
                }
                if (hitSrcU == null && mob && dist2D(mob.u, mob.v, bu, bv) <= rad + 1.0) {
                    hitSrcU = mob.u;
                    hitSrcV = mob.v;
                }
                if (hitSrcU != null) {
                    var gain = b.energyGain || 12;
                    addSynergyEnergy(gain);
                    emit({
                        type: 'terrain_beacon_charge',
                        beaconU: bu,
                        beaconV: bv,
                        srcU: hitSrcU,
                        srcV: hitSrcV,
                        energy: gain,
                        label: b.label || '避雷晶碑',
                        mobUid: mob ? mob.uid : '',
                        skn: cs ? cs.skn : ''
                    });
                    return true;
                }
            }
            return false;
        }

        // v5.3.0 機制 2（火山熔岩裂縫灼傷）與機制 3（半淹沒神殿靈泉浸水池消灼燒＋回魔）
        function stepTerrainEffects(dtSec) {
            if (!map) return;
            if (!player.dead && !isInSafeZone(player.u, player.v)) {
                var pg = getGroundAt(player.u, player.v);
                if (pg === GROUND_SHALLOW_WATER) {
                    if (player.burnUntil > state.simTimeSec) {
                        player.burnUntil = 0;
                        player.burnNextAt = 0;
                        emit({ type: 'terrain_water_resonance', amount: 0, cleansedBurn: true, u: player.u, v: player.v });
                    }
                    player.terrainWaterAccum = (player.terrainWaterAccum || 0) + dtSec;
                    if (player.terrainWaterAccum >= TERRAIN_WATER_TICK_SEC) {
                        player.terrainWaterAccum -= TERRAIN_WATER_TICK_SEC;
                        var mpBeforeW = player.mp;
                        player.mp = Math.min(player.mmp, player.mp + TERRAIN_WATER_MP_GAIN);
                        var actualMpW = Math.floor(player.mp - mpBeforeW);
                        emit({ type: 'terrain_water_resonance', amount: actualMpW > 0 ? actualMpW : TERRAIN_WATER_MP_GAIN, cleansedBurn: false, u: player.u, v: player.v });
                    }
                } else {
                    player.terrainWaterAccum = 0;
                }
                if (pg === GROUND_LAVA_EDGE && !isAbsBarrierOn()) {
                    player.terrainLavaAccum = (player.terrainLavaAccum || 0) + dtSec;
                    if (player.terrainLavaAccum >= TERRAIN_LAVA_TICK_SEC) {
                        player.terrainLavaAccum -= TERRAIN_LAVA_TICK_SEC;
                        var lavaDmg = Math.max(8, Math.floor((player.mhp || 500) * TERRAIN_LAVA_HP_PCT));
                        var actualLava = damagePlayer(lavaDmg, { name: '熔岩裂縫' }, 'terrain_lava');
                        if (actualLava > 0) {
                            emit({ type: 'terrain_lava_scorch', uid: 'player', targetType: 'player', dmg: actualLava, u: player.u, v: player.v });
                        }
                    }
                } else {
                    player.terrainLavaAccum = 0;
                }
            } else {
                player.terrainWaterAccum = 0;
                player.terrainLavaAccum = 0;
            }
            for (var ci = 0; ci < state.companions.length; ci++) {
                var comp = state.companions[ci];
                if (!comp || comp.state === COMPANION_STATES.DOWNED || isInSafeZone(comp.u, comp.v) || isInSafeZone(player.u, player.v)) {
                    if (comp) comp.terrainLavaAccum = 0;
                    continue;
                }
                var cg = getGroundAt(comp.u, comp.v);
                if (cg === GROUND_SHALLOW_WATER && comp.burnUntil > state.simTimeSec) {
                    comp.burnUntil = 0;
                    comp.burnNextAt = 0;
                }
                if (cg === GROUND_LAVA_EDGE) {
                    comp.terrainLavaAccum = (comp.terrainLavaAccum || 0) + dtSec;
                    if (comp.terrainLavaAccum >= TERRAIN_LAVA_TICK_SEC) {
                        comp.terrainLavaAccum -= TERRAIN_LAVA_TICK_SEC;
                        var cLavaDmg = Math.max(8, Math.floor((comp.mhp || comp.maxHp || 400) * TERRAIN_LAVA_HP_PCT));
                        var cHpBefore = comp.hp;
                        damageCompanion(comp, cLavaDmg, { name: '熔岩裂縫' });
                        var cActual = Math.max(0, Math.floor(cHpBefore - comp.hp));
                        if (cActual > 0) {
                            emit({ type: 'terrain_lava_scorch', uid: comp.uid, targetType: 'companion', dmg: cActual, u: comp.u, v: comp.v });
                        }
                    }
                } else {
                    comp.terrainLavaAccum = 0;
                }
            }
        }

        function dist2D(u1, v1, u2, v2) {
            return Math.hypot(u1 - u2, v1 - v2);
        }

        // 對巨型魔王的有效射程：近戰放寬到牠的體型邊緣，本來就打得更遠的不受影響
        function reachTo(mob, range) {
            return mob && mob.hitboxRadius > 0 ? Math.max(range, mob.hitboxRadius) : range;
        }

        function moveEntityToward(ent, tu, tv, speed, dtSec) {
            if (ent.stationaryBoss) return true;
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

        // 完整掉落表：原版 MOB_DROPS 加上黑妖武器／水晶、龍騎書板、記憶水晶各表（全部條目，不截斷），無上游資料時用測試用備援表
        function buildLootTable(mob) {
            var table = [];
            if (typeof DB !== 'undefined' && DB.items) {
                [typeof MOB_DROPS !== 'undefined' ? MOB_DROPS : null].concat(extraDropTables()).forEach(function (src) {
                    if (!src || !Array.isArray(src[mob.name])) return;
                    src[mob.name].forEach(function (entry) {
                        var def = DB.items[entry[0]];
                        if (!def) return; // 與原版 killMob 一致：物品不存在就略過
                        // 試煉道具只在接取對應試煉時才掉（原版規則）
                        if (typeof trialDropBlocked === 'function' && trialDropBlocked(entry[0])) return;
                        var pct = Math.max(0, Number(entry[1]) || 0);
                        table.push({ id: entry[0], name: def.n || entry[0], def: def, ratePct: pct, rarity: gradeLootRarity(def, pct, entry[0]) });
                    });
                });
            }
            if (!table.length) {
                table = (FALLBACK_DROPS[mob.name] || FALLBACK_DROPS['妖魔']).map(function (row) {
                    return { id: row.id, name: row.name, def: null, ratePct: row.rate * 100, rarity: row.rarity || 'common' };
                });
            }
            return table;
        }

        function resolvePartyDropMult(mob) {
            if (mob.role !== 'boss' || mob.difficultyTag === 'practice') return 1;
            var given = Number(config.bossLootOpts && config.bossLootOpts.partyDropMult);
            if (Number.isFinite(given) && given > 0) return Math.min(PARTY_DROP_MULT_MAX, given);
            if (!map || !map.isBossHall) return 1;
            // 對齊原版 js/05-kill-progression.js：只計存活傭兵（不含寵物／召喚獸），最高 ×8
            var alive = state.companions.filter(function (c) {
                return c && c.kind === 'merc' && c.state !== COMPANION_STATES.DOWNED;
            }).length;
            return Math.min(PARTY_DROP_MULT_MAX, 1 + alive);
        }

        function makeLootDrop(mob, row, flags) {
            var drop = Object.assign({ id: row.id, name: row.name, count: 1, rarity: row.rarity, ratePct: row.ratePct }, flags || {});
            var t = row.def && row.def.type;
            // 頭目掉落的武器／防具／飾品 10% 受祝福（遺物除外）；祝福至少為 rare，不誤將普通裝備升格成史詩吞掉保底
            if (mob.role === 'boss' && (t === 'wpn' || t === 'arm' || t === 'acc') && !row.def.relic && rng() < BOSS_BLESS_RATE) {
                drop.blessed = true;
                if (drop.rarity === 'common' || drop.rarity === 'uncommon') drop.rarity = 'rare';
            }
            return drop;
        }

        function rollLootTable(mob, table, partyMult, rareMult, flags) {
            var out = [];
            var relicX2 = !!(config.bossLootOpts && config.bossLootOpts.relicDropX2);
            for (var i = 0; i < table.length; i++) {
                var row = table[i];
                var rate = (row.ratePct / 100) * partyMult;
                if (relicX2 && row.def && row.def.relic) rate *= 2;
                if (rareMult !== 1 && isRareTierEntry(row)) rate *= rareMult;
                if (rng() < Math.min(1, rate)) out.push(makeLootDrop(mob, row, flags));
            }
            return out;
        }

        // 依原始相對權重抽 1 件真正的大寶（遺物／傳說／掉率<=1% 的武防飾品與技能書，排除材料與卷軸）
        function pickPityDrop(mob, table) {
            var pool = table.filter(isMajorEntry);
            if (!pool.length) {
                pool = table.filter(function (row) { return isRareTierEntry(row) && isGearOrBook(row.id, row.def); });
            }
            if (!pool.length) pool = table.filter(isRareTierEntry);
            if (!pool.length) return null;
            var total = pool.reduce(function (sum, row) { return sum + row.ratePct; }, 0);
            var roll = rng() * total;
            var picked = pool[pool.length - 1];
            for (var i = 0; i < pool.length; i++) {
                roll -= pool[i].ratePct;
                if (roll < 0) { picked = pool[i]; break; }
            }
            return makeLootDrop(mob, picked, { isPity: true });
        }

        function rollLootForMob(mob, heroicRareMult) {
            var isBoss = mob.role === 'boss';
            var table = buildLootTable(mob);
            var partyMult = resolvePartyDropMult(mob);
            var toiMult = (mob && mob.toiRareMult > 1) ? mob.toiRareMult : 1;
            var drops = rollLootTable(mob, table, partyMult, toiMult, null);

            // 頭目 1% 萬能藥（6 種擇一）；野外沿用原版 Lv.40 以上限制
            if (isBoss && ((map && map.isBossHall) || mob.lv >= 40) && rng() < BOSS_PANACEA_RATE * partyMult) {
                var pid = PANACEA_IDS[Math.floor(rng() * PANACEA_IDS.length)];
                drops.push({ id: pid, name: PANACEA_NAMES[pid], count: 1, rarity: 'legendary', ratePct: BOSS_PANACEA_RATE * 100, isPanacea: true });
            }

            if (isBoss && mob.difficultyTag === 'heroic') {
                drops = drops.concat(rollLootTable(mob, table, partyMult, heroicRareMult, { isHeroicBonus: true }));
                if (config.bossLootOpts && config.bossLootOpts.pityTriggered === true && !drops.some(isMajorDrop)) {
                    var pity = pickPityDrop(mob, table);
                    if (pity) drops.push(pity);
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
                    // 怪已經被打到 0 血時不能中止，否則會留下 0 血還在追人的活屍。
                    // 照常倒地結算，能不能寫進正式存檔由存檔橋接把關（失鎖或同編號一律拒收）
                    var fatal = mob.hp <= 0 && mob.state !== MOB_STATES.DEAD;
                    if (!runtime.claimEventOnce(killEventId) && !fatal) {
                        return { settled: false, reason: 'duplicate_runtime', killEventId: killEventId };
                    }
                }
            }
            state.settledKills.add(killEventId);
            state.settledKillsTotal += 1;
            if (state.settledKills.size > SETTLED_KILLS_MAX) {
                var oldestKillId = state.settledKills.values().next().value;
                if (oldestKillId !== undefined) state.settledKills.delete(oldestKillId);
            }

            var hasCustomObjective = !!(objectiveController && objectiveController.mode !== 'boss_kill');
            var hallWin = !hasCustomObjective && mob.role === 'boss' && claimHallSettlement(false);
            // 主角已敗退後才被同伴打倒的王不給收益，否則敗退也領得到掉寶與印記
            var noLoot = !!(mob.noLoot || mob.isSummonAdd || state.bossHall.defeated);
            var goldGain = noLoot ? 0 : rollRange(rng, mob.goldMin, mob.goldMax);
            var expGain = noLoot ? 0 : mob.exp;
            var bossPerf = Object.assign({}, state.bossPerf);
            var heroicRareMult = (mob.role === 'boss' && mob.difficultyTag === 'heroic') ? computeHeroicRareMult(bossPerf) : 1;
            var drops = noLoot ? [] : rollLootForMob(mob, heroicRareMult);
            var hasMajorLoot = drops.some(isMajorDrop);

            if (!noLoot) {
                player.kills += 1;
                player.gold += goldGain;
                player.exp += expGain;
            }

            var leveledUp = false;
            while (!noLoot && player.exp >= player.nextExp && player.lv < 100) {
                player.exp -= player.nextExp;
                player.lv += 1;
                player.mhp += 18;
                player.mmp += 6;
                player.hp = player.mhp;
                player.mp = player.mmp;
                player.nextExp = nextLevelExp(player.lv, baseP.hasLivePlayer);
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
            mob.castState = null;
            endReflectWall(mob, 'death');
            mob.stunUntil = 0;
            if (state.targetMobUid === mob.uid) state.targetMobUid = null;

            // 評級決定印記數，所以戰報要在送出 mob_killed 之前算好
            var hallReport = null;
            if (hallWin) {
                hallReport = hallTracker
                    ? hallTracker.finalizeReport('victory', state.simTimeSec, { exp: expGain, gold: goldGain, drops: drops })
                    : { outcome: 'victory', bossId: mob.bossId || mob.mobId, bossName: mob.name, difficulty: mob.difficultyTag, elapsedSec: Math.max(0.5, +state.simTimeSec.toFixed(2)), members: [], loot: { exp: expGain, gold: goldGain, drops: drops } };
                var toiWinSpec = (toiApi && typeof toiApi.getToiFloorSpec === 'function')
                    ? (toiApi.getToiFloorSpec(mob.bossId) || toiApi.getToiFloorSpec(mob.mobId))
                    : null;
                if (toiWinSpec) {
                    hallReport.bossId = toiWinSpec.id;
                    hallReport.bossName = toiWinSpec.displayName;
                    hallReport.isToi = true;
                    hallReport.toiFloorNum = toiWinSpec.floor;
                    hallReport.toiFloorLabel = toiWinSpec.floorLabel;
                }
                hallReport.oaths = state.bossHall.oaths.slice();
                hallReport.rush = getRushReport();
                hallReport.squadFormation = state.squadFormation || 'iron_guard';
                if (!toiWinSpec && bossHallApi && typeof bossHallApi.computeSigilReward === 'function') {
                    hallReport.sigilReward = bossHallApi.computeSigilReward({
                        bossId: mob.bossId || mob.mobId,
                        difficulty: mob.difficultyTag,
                        gradeRank: hallReport.grade ? hallReport.grade.rank : null,
                        formalMode: isFormalHall(),
                        oathIds: state.bossHall.oaths,
                        partBroken: isPartBroken(mob)
                    });
                } else if (toiWinSpec) {
                    hallReport.sigilReward = null;
                }
                var pb = mob.partBreak;
                hallReport.partBreak = pb ? {
                    broken: pb.broken, partId: pb.id, partName: pb.name,
                    actionLabel: pb.actionLabel, effectDesc: pb.effectDesc, dmg: pb.dmg, maxHp: pb.maxHp
                } : null;
            }
            var sigilReward = hallReport && hallReport.sigilReward;

            emit({
                type: 'mob_killed',
                killEventId: killEventId,
                mobUid: mob.uid,
                mobName: mob.name,
                mobLv: mob.lv,
                boss: mob.role === 'boss',
                isBoss: mob.role === 'boss',
                noLoot: noLoot,
                isSummonAdd: !!mob.isSummonAdd,
                dir8: mob.dir8,
                u: mob.u,
                v: mob.v,
                exp: expGain,
                gold: goldGain,
                drops: drops,
                bossPerf: bossPerf,
                combatPerf: bossPerf,
                heroicRareMult: heroicRareMult,
                hasMajorLoot: hasMajorLoot,
                sigilGrant: sigilReward && sigilReward.count > 0 ? { bossId: sigilReward.bossId, count: sigilReward.count } : null
            });

            if (leveledUp) {
                emit({ type: 'level_up', lv: player.lv, u: player.u, v: player.v });
            }

            if (hallReport) {
                // 主王倒下立即清除殘餘召喚護衛並送出小隊結算戰報
                for (var si = 0; si < state.mobs.length; si++) {
                    var sm = state.mobs[si];
                    if (sm && sm.isSummonAdd && sm.state !== MOB_STATES.DEAD) {
                        sm.state = MOB_STATES.DEAD;
                        sm.hp = 0;
                        sm.castState = null;
                        sm.respawnTimer = sm.respawnSec; // 不設的話 respawnTimer=0 會在下一幀原地復活
                    }
                }
                clearAilments(player); // 過關後殘留的灼燒／劇毒不可再把主角燒死
                emit({ type: 'boss_hall_cleared', report: hallReport });
            } else if (objectiveController && typeof objectiveController.onMobKilled === 'function') {
                objectiveController.onMobKilled(mob);
            }

            return { settled: true, killEventId: killEventId, exp: expGain, gold: goldGain, drops: drops, noLoot: noLoot, bossPerf: bossPerf, heroicRareMult: heroicRareMult, hasMajorLoot: hasMajorLoot };
        }

        function endReflectWall(mob, reason) {
            if (!mob.reflectWall) return;
            var kind = mob.reflectWall.kind;
            mob.reflectWall = null;
            emit({ type: 'boss_reflect_wall_end', mobUid: mob.uid, mobName: mob.name, kind: kind, kindLabel: GILTAS_WALL_LABELS[kind], reason: reason, u: mob.u, v: mob.v });
        }

        function wallReflectRatio(mob) {
            return isPartBroken(mob) ? GILTAS_BROKEN_WALL_REFLECT : GILTAS_WALL_REFLECT;
        }

        // 血壁空間：本次傷害屬於被反射的那一系就彈回攻擊者。直接扣攻擊者的血、不再走 damageMob，因此不會遞迴
        function applyReflectWall(mob, rawDmg, meta) {
            var rw = mob.reflectWall;
            if (!rw || rw.until <= state.simTimeSec || meta.counter || meta.dot || meta.noReflect) return false;
            if ((meta.magic ? 'magic' : (meta.ranged ? 'ranged' : 'melee')) !== rw.kind) return false;
            var uid = meta.sourceUid || 'player';
            var comp = null;
            if (uid !== 'player') {
                comp = state.companions.find(function (c) { return c.uid === uid; });
                if (!comp || comp.state === COMPANION_STATES.DOWNED) return false;
            }
            // 單次上限為攻擊者最大生命的 35%，一次爆擊不會直接把滿血的人彈死
            var dmg = Math.max(1, Math.min(Math.round(rawDmg * (rw.ratio || wallReflectRatio(mob))), Math.floor((comp || player).mhp * GILTAS_WALL_CAP_PCT)));
            if (comp) {
                damageCompanion(comp, dmg, mob);
                dmg = rushTakenDmg(dmg);
            } else if (isAbsBarrierOn()) {
                emitShieldAbsorb(mob, '血壁空間');
                return true;
            } else {
                dmg = damagePlayer(dmg, mob);
                if (dmg <= 0) return false;
            }
            emit({ type: 'boss_reflect_wall_hit', mobUid: mob.uid, mobName: mob.name, sourceUid: uid, kind: rw.kind, dmg: dmg, u: mob.u, v: mob.v });
            return true;
        }

        function damageMob(mob, dmg, meta) {
            if (!mob || mob.state === MOB_STATES.DEAD) return false;
            meta = meta || {};
            var byPlayer = !meta.sourceUid || meta.sourceUid === 'player';
            var mods = state.bossHall.rushMods;
            if (dmg > 0) {
                if (byPlayer && mods.finalDmgMult !== 1) dmg = Math.max(1, Math.round(dmg * mods.finalDmgMult));
                var dmgMod = 1;
                // 詠唱被斷後的「破綻」受傷 ×1.5（全王通用）；長老幻影存活時本體受傷 -25%
                if (mob.staggerUntil > state.simTimeSec) dmgMod *= BOSS_STAGGER_DMG_MULT + mods.staggerMultBonus;
                if (state.synergy.auraUntil > state.simTimeSec && state.synergy.auraDmgBonus > 0) dmgMod *= (1 + state.synergy.auraDmgBonus);
                var abMult = 1;
                if (mob.armorBreakUntil > state.simTimeSec) abMult = Math.max(abMult, 1.22);
                if (mob.mercArmorBreakUntil > state.simTimeSec && mob.mercArmorBreakAmp > 0) abMult = Math.max(abMult, 1 + mob.mercArmorBreakAmp);
                if (abMult > 1) dmgMod *= abMult;
                if (!byPlayer && state.squadOrder && state.squadOrder.activeId === 'focus_burst' && state.squadOrder.until > state.simTimeSec) {
                    dmgMod *= 1.15;
                }
                if (mob.role === 'boss' && mob.mobId === 'elder' && hasAlivePhantoms()) dmgMod *= ELDER_PHANTOM_SHIELD_MULT;
                // 克特之盾・架勢：受傷 -75%，近戰命中反彈 25%（以減傷前的傷害計）
                var stanceOn = mob.guardUntil > state.simTimeSec;
                var rawForReflect = dmg;
                if (stanceOn) dmgMod *= KURT_STANCE_DMG_MULT;
                if (dmgMod !== 1) dmg = Math.max(1, Math.round(dmg * dmgMod));
                var lethal = dmg >= mob.hp; // 最後一擊不反彈（血壁與架勢皆同），避免同歸於盡
                if (mob.reflectWall && !lethal) applyReflectWall(mob, rawForReflect, meta);
                if (stanceOn && meta.melee && !lethal && !meta.noReflect) {
                    var reflectDmg = Math.max(1, Math.round(rawForReflect * (isPartBroken(mob) ? KURT_BROKEN_STANCE_REFLECT : KURT_STANCE_REFLECT)));
                    var srcUidR = meta.sourceUid || 'player';
                    if (srcUidR === 'player') {
                        reflectDmg = damagePlayer(reflectDmg, mob);
                    } else {
                        for (var rci = 0; rci < state.companions.length; rci++) {
                            if (state.companions[rci].uid === srcUidR) { damageCompanion(state.companions[rci], reflectDmg, mob); break; }
                        }
                        reflectDmg = rushTakenDmg(reflectDmg);
                    }
                    emit({ type: 'boss_stance_reflect', mobUid: mob.uid, mobName: mob.name, sourceUid: srcUidR, dmg: reflectDmg, u: mob.u, v: mob.v });
                }
            }
            if (mob.invulnerable) {
                emit({ type: 'damage_number', target: 'mob', sourceUid: meta.sourceUid || 'player', mobUid: mob.uid, u: mob.u, v: mob.v, dmg: 0, actualDmg: 0, hit: false, immune: true });
                return false;
            }
            var actualDmg = Math.min(dmg, mob.hp);
            mob.hp = Math.max(0, mob.hp - dmg);
            mob.hurtFlash = 0.18;

            // 被打即進入追擊
            if (mob.state === MOB_STATES.IDLE || mob.state === MOB_STATES.PATROL) {
                mob.state = MOB_STATES.CHASE;
            }

            var dmgEv = {
                type: 'damage_number',
                target: 'mob',
                sourceUid: meta.sourceUid || 'player',
                mobUid: mob.uid,
                u: mob.u,
                v: mob.v,
                dmg: dmg,
                actualDmg: actualDmg,
                dmgCat: meta.dmgCat || (meta.skillId ? 'skill' : 'basic'),
                hit: meta.hit !== false,
                heavy: !!meta.heavy,
                crit: !!meta.crit,
                graze: !!meta.graze,
                ele: meta.ele || 'normal'
            };
            if (meta.counter) dmgEv.counter = true;
            if (meta.hits) {
                dmgEv.hits = meta.hits;
                dmgEv.hitIndex = meta.hitIndex || 0;
                dmgEv.skillId = meta.skillId;
            }
            emit(dmgEv);
            applyPartBreakDamage(mob, actualDmg, meta.partDmgMult || 1);
            if (objectiveController && typeof objectiveController.onMobDamaged === 'function') {
                objectiveController.onMobDamaged(mob, actualDmg, meta);
            }
            if (byPlayer) applyLifesteal(actualDmg);
            if (!meta.noSynergyGain && actualDmg > 0) {
                if (byPlayer) {
                    addSynergyEnergy(3.5 + (meta.crit ? 1.5 : 0) + (meta.skillId ? 3.5 : 0));
                } else if (meta.sourceUid && meta.sourceUid !== 'player') {
                    addSynergyEnergy(1.2);
                }
            }

            if (mob.hp <= 0) {
                if (!meta.noSynergyGain && mob.noLoot && mob.role !== 'boss') addSynergyEnergy(18);
                settleMobKill(mob);
                return true;
            }
            return false;
        }

        function resetSquadTacticStates(resetOrderCds) {
            state.royalBanner = { until: 0, extraDmg: 0, hitBonus: 0 };
            player.mercBarrierUntil = 0;
            player.mercBarrierMult = 1;
            if (state.squadOrder) {
                state.squadOrder.activeId = null;
                state.squadOrder.until = 0;
                if (resetOrderCds) {
                    state.squadOrder.cds = { focus_burst: 0, guard_leader: 0, hold_cover: 0 };
                }
            }
            for (var ri = 0; ri < state.companions.length; ri++) {
                var rc = state.companions[ri];
                if (!rc) continue;
                rc.tauntUntil = 0;
                rc.guardReduceUntil = 0;
                rc.guardReduceMult = 1;
                rc._coverPath = null;
                rc._coverTarget = null;
                rc._coverRepathAt = 0;
                rc._coverSettled = false;
            }
            for (var mi = 0; mi < state.mobs.length; mi++) {
                var rm = state.mobs[mi];
                if (!rm) continue;
                rm.mercArmorBreakUntil = 0;
                rm.mercArmorBreakAmp = 0;
                rm.mindWeakUntil = 0;
                rm.mindWeakMult = 1;
                rm.preciseUntil = 0;
                rm.preciseAmp = 0;
            }
        }

        function recallToSafeZone(reason) {
            state.path = [];
            state.targetMobUid = null;
            state.pendingSkillSlot = null;
            state.manualMoveVec = null;
            state.autoAttack = true;
            resumeEngage();
            clearAilments(player);
            state.companions.forEach(clearAilments);
            endSquadScatter('recall');
            resetSquadTacticStates(false);
            player.u = map ? map.spawnPoint.u : 5.5;
            player.v = map ? map.spawnPoint.v : 5.5;
            player.prevU = player.u;
            player.prevV = player.v;
            player.moving = false;
            placeCompanionsNearPlayer(true, true);
            // 強制所有正在追擊的怪脫戰回位；水龍治療水珠不應漂移回血，肯特守城敵軍絕不可因回城重置回城門拖延評級（P2-9）
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m.armorBreakUntil) m.armorBreakUntil = 0;
                if (m.role === 'boss' && m.summonedAdds) m.summonedAdds = false;
                if (m.isHealOrb || m.isSiegeEnemy) continue;
                if (m.state === MOB_STATES.CHASE || m.state === MOB_STATES.ATTACK) {
                    m.state = MOB_STATES.LEASH;
                }
            }
            clearSummonedAdds(null);
            emit({ type: 'player_recall', reason: reason || 'scroll', u: player.u, v: player.v });
        }

        function revivePlayer() {
            player.dead = false;
            player.stunUntil = 0;
            player.potFrostUntil = 0;
            player.hp = player.mhp;
            player.mp = player.mmp;
            state.synergy = { energy: 0, cdUntil: 0, auraUntil: 0, auraDmgBonus: 0, auraDrBonus: 0 };
            resetSquadTacticStates(true);
            recallToSafeZone('revive');
            emit({ type: 'player_revive', u: player.u, v: player.v });
        }

        function getActiveShield() {
            var sh = state.tacticalShield;
            return sh && sh.until > state.simTimeSec ? TACTICAL_SHIELDS[sh.id] : null;
        }

        function isAbsBarrierOn() {
            var def = getActiveShield();
            return !!(def && def.immune);
        }

        function hasLearnedSkill(id) {
            var ls = player.learnedSkills;
            if (!ls) return false;
            return Array.isArray(ls) ? ls.indexOf(id) >= 0 : !!ls[id];
        }

        // 目前角色可用的限時護盾：正式模式必須真的學過，練習／沙盒沒學也給該職業的代表招
        function resolveTacticalShield() {
            var known = player.learnedSkills != null;
            var pick = player.tacticalShieldId;
            if (pick && (!liveSyncMode || !known || hasLearnedSkill(pick))) return TACTICAL_SHIELDS[pick];
            var isMage = player.cls === 'mage';
            var order = ['sk_holy_barrier', 'sk_counter_barrier', 'sk_abs_barrier'];
            if (player.cls === 'knight') order = ['sk_counter_barrier', 'sk_holy_barrier', 'sk_abs_barrier'];
            else if (isMage) order = ['sk_abs_barrier', 'sk_holy_barrier', 'sk_counter_barrier'];
            for (var i = 0; i < order.length; i++) {
                if (hasLearnedSkill(order[i])) return TACTICAL_SHIELDS[order[i]];
            }
            return liveSyncMode ? null : TACTICAL_SHIELDS[order[0]];
        }

        function endTacticalShield(reason) {
            var sh = state.tacticalShield;
            if (!sh) return false;
            state.tacticalShield = null;
            emit({ type: 'player_shield', id: sh.id, name: TACTICAL_SHIELDS[sh.id].name, active: false, durationSec: 0, reason: reason, u: player.u, v: player.v });
            return true;
        }

        function castTacticalShield() {
            if (isAbsBarrierOn()) {
                endTacticalShield('cancelled');
                return { ok: true, id: 'sk_abs_barrier', active: false, cancelled: true };
            }
            if (isPlayerStunned()) return { ok: false, reason: 'stunned' };
            if (isPlayerSilenced()) return { ok: false, reason: 'silenced' };
            var def = resolveTacticalShield();
            if (!def) return { ok: false, reason: 'no_shield_skill' };
            var cd = player.skillCds.tactical_shield || 0;
            if (cd > 0) return { ok: false, reason: 'cooldown', cdLeft: +cd.toFixed(2) };
            if (player.mp < def.mp) return { ok: false, reason: 'no_mp' };
            player.mp -= def.mp;
            var cdSec = tacCdSec(def.cdSec);
            player.skillCds.tactical_shield = cdSec;
            state.tacticalShield = { id: def.id, until: state.simTimeSec + def.durSec };
            if (def.immune) state.pendingSkillSlot = null;
            emit({ type: 'player_shield', id: def.id, name: def.name, active: true, durationSec: def.durSec, cdSec: cdSec, mpCost: def.mp, u: player.u, v: player.v });
            return { ok: true, id: def.id, name: def.name, active: true, durationSec: def.durSec };
        }

        // 限時護盾與連戰祝福減傷後，主角實際承受的傷害（絕對屏障為 0）
        function shieldedDmg(dmg) {
            var def = getActiveShield();
            if (dmg <= 0) return dmg;
            if (def && def.immune) return 0;
            dmg = rushTakenDmg(def ? Math.max(1, Math.floor(dmg * def.dmgMult)) : dmg);
            if (dmg > 0 && state.synergy.auraUntil > state.simTimeSec && state.synergy.auraDrBonus > 0) {
                dmg = Math.max(1, Math.round(dmg * (1 - state.synergy.auraDrBonus)));
            }
            return dmg;
        }

        // 反擊屏障：對攻擊者還一次真實武器揮擊（必中）。不算近戰命中，否則會被克特架勢強制反彈，玩家想停手也停不了
        function counterAttacker(mob, trigger) {
            var def = getActiveShield();
            if (!def || !def.counter || player.dead || !mob || mob.state === MOB_STATES.DEAD) return;
            var swing = null;
            for (var i = 0; i < 6 && !(swing && swing.hit); i++) swing = computePhysicalHit(rng, getPlayerAttacker(), mob);
            var dmg = swing.hit ? swing.dmg : Math.max(4, Math.floor((player.meleeDmg || 8) * 0.45));
            if (iso && iso.gridVecToDir8) player.dir8 = iso.gridVecToDir8(mob.u - player.u, mob.v - player.v);
            var hpBefore = mob.hp;
            var ev = { type: 'player_counter', mobUid: mob.uid, mobName: mob.name, trigger: trigger, dmg: dmg, crit: !!swing.crit, heavy: !!swing.heavy, dir8: player.dir8, u: player.u, v: player.v, tu: mob.u, tv: mob.v };
            emit(ev);
            damageMob(mob, dmg, { hit: true, heavy: swing.heavy, crit: swing.crit, graze: swing.graze || !swing.hit, counter: true });
            ev.dmg = Math.max(0, hpBefore - mob.hp); // 破綻／架勢修正後的實際傷害
        }

        // 回傳實際扣到的傷害（安全區或絕對屏障為 0）
        function damagePlayer(dmg, mob, dotKind) {
            if (player.dead || isInSafeZone(player.u, player.v)) return 0;
            var immune = isAbsBarrierOn();
            if (dmg > 0 && !dotKind && mob && mob.mindWeakUntil > state.simTimeSec && mob.mindWeakMult > 0 && mob.mindWeakMult < 1) {
                dmg = Math.max(1, Math.floor(dmg * mob.mindWeakMult));
            }
            dmg = shieldedDmg(dmg);
            if (dmg > 0 && !immune && player.mercBarrierUntil > state.simTimeSec && player.mercBarrierMult > 0 && player.mercBarrierMult < 1) {
                dmg = Math.max(1, Math.floor(dmg * player.mercBarrierMult));
            }
            player.hp = Math.max(0, player.hp - dmg);
            emit({
                type: 'damage_number',
                target: 'player',
                u: player.u,
                v: player.v,
                dmg: dmg,
                hit: dmg > 0,
                ele: immune ? 'immune' : 'hurt',
                dotKind: dotKind || null,
                sourceName: mob ? mob.name : ''
            });
            if (player.hp <= 0) {
                player.dead = true;
                clearAilments(player);
                endTacticalShield('death');
                endSquadScatter('player_dead');
                state.path = [];
                state.targetMobUid = null;
                state.autoCombat = false;
                emit({ type: 'player_death', u: player.u, v: player.v, killer: mob ? mob.name : '' });
                if (claimHallSettlement(true)) {
                    var failReport = hallTracker
                        ? hallTracker.finalizeReport('defeat', state.simTimeSec, { exp: 0, gold: 0, drops: [] })
                        : { outcome: 'defeat', bossId: map.bossId || 'baphomet', elapsedSec: Math.max(0.5, +state.simTimeSec.toFixed(2)), members: [], loot: { exp: 0, gold: 0, drops: [] } };
                    var toiFailSpec = (toiApi && typeof toiApi.getToiFloorSpec === 'function')
                        ? toiApi.getToiFloorSpec(map && map.bossId)
                        : null;
                    if (toiFailSpec) {
                        failReport.bossId = toiFailSpec.id;
                        failReport.bossName = toiFailSpec.displayName;
                        failReport.isToi = true;
                        failReport.toiFloorNum = toiFailSpec.floor;
                        failReport.toiFloorLabel = toiFailSpec.floorLabel;
                    }
                    failReport.oaths = state.bossHall.oaths.slice();
                    failReport.rush = getRushReport();
                    failReport.squadFormation = state.squadFormation || 'iron_guard';
                    var deathEventType = 'boss_hall_failed';
                    if (objectiveController && typeof objectiveController.onPlayerDeath === 'function') {
                        if (objectiveController.onPlayerDeath(failReport) === 'cleared') {
                            deathEventType = 'boss_hall_cleared';
                        }
                    }
                    // 真實欄位為 maxHp（非 mhp）；風木攻城破門後取守護塔剩餘血量，肯特守城不以城門／小兵充數
                    if (failReport.isSiegeAssault && failReport.assaultSummary) {
                        if (failReport.assaultSummary.phase >= 2 && typeof failReport.assaultSummary.towerHpPct === 'number' && failReport.assaultSummary.towerHpPct > 0) {
                            failReport.bossHpPct = Math.max(1, Math.min(100, Math.round(failReport.assaultSummary.towerHpPct)));
                        }
                    } else if (!failReport.isSiegeDefense) {
                        var aliveBossForFail = null;
                        for (var fbIdx = 0; fbIdx < state.mobs.length; fbIdx++) {
                            var fbMob = state.mobs[fbIdx];
                            if (fbMob && fbMob.role === 'boss' && fbMob.state !== MOB_STATES.DEAD && fbMob.maxHp > 0 && fbMob.hp > 0) {
                                aliveBossForFail = fbMob;
                                break;
                            }
                        }
                        if (aliveBossForFail) {
                            failReport.bossHpPct = Math.max(1, Math.min(100, Math.round((aliveBossForFail.hp / aliveBossForFail.maxHp) * 100)));
                        }
                    }
                    emit({ type: deathEventType, report: failReport });
                }
            }
            return dmg;
        }

        // 沿單一方向取最遠可走點，遇牆即停（不穿牆）
        function marchWalkable(u, v, dirU, dirV, maxDist, stopWhen) {
            var best = { u: u, v: v, dist: 0 };
            for (var d = TELEPORT_STEP; best.dist < maxDist - 1e-9; d += TELEPORT_STEP) {
                var dist = Math.min(d, maxDist);
                var nu = u + dirU * dist;
                var nv = v + dirV * dist;
                if (map) {
                    var cu = Math.floor(best.u), cv = Math.floor(best.v), tu = Math.floor(nu), tv = Math.floor(nv);
                    if (!map.isWalkable(tu, tv)) break;
                    // 斜跨格角時至少一側要通，避免從兩塊牆的夾角鑽過去
                    if (cu !== tu && cv !== tv && !map.isWalkable(tu, cv) && !map.isWalkable(cu, tv)) break;
                }
                best = { u: nu, v: nv, dist: dist };
                if (stopWhen && stopWhen(best)) break;
            }
            return best;
        }

        function castZonesOf(mob) {
            var cs = mob.castState;
            if (!cs || cs.castKind === 'reflect_wall' || mob.state === MOB_STATES.DEAD) return []; // 血壁詠唱圈沒有傷害，不用躲
            return (Array.isArray(cs.zones) && cs.zones.length > 0) ? cs.zones : [{ u: cs.castU, v: cs.castV, radius: cs.radius }];
        }

        // 散開的落點預留安全距離，原始詠唱範圍仍供命中與起點判定使用。
        function listCastThreats(forScatter) {
            var list = [];
            for (var i = 0; i < state.mobs.length; i++) {
                var zones = castZonesOf(state.mobs[i]);
                for (var z = 0; z < zones.length; z++) {
                    var zone = zones[z];
                    var avoid = zone;
                    if (forScatter) {
                        var formMargin = (compAiApi && typeof compAiApi.getFormationSpec === 'function')
                            ? (Number(compAiApi.getFormationSpec(state.squadFormation).dodgeRadiusBonus) || 0)
                            : 0;
                        avoid = zone.shape === 'cone' ? Object.assign({}, zone, {
                            radius: zone.radius + 0.8 + formMargin,
                            coneHalfAngleRad: (zone.coneHalfAngleRad || VALAKAS_BREATH_HALF_ANGLE_RAD) + 0.18
                        }) : (zone.shape === 'ring' ? Object.assign({}, zone, {
                            innerRadius: Math.max(0.4, (Number(zone.innerRadius) || ANTARAS_RING_INNER_RADIUS) - 0.35),
                            radius: zone.radius + 0.8 + formMargin
                        }) : Object.assign({}, zone, { radius: zone.radius + SCATTER_CAST_MARGIN + formMargin }));
                    }
                    list.push({ zone: zone, avoid: avoid, mob: state.mobs[i] });
                }
            }
            return list;
        }

        function isEscapePoint(u, v, threats) {
            if (isInSafeZone(u, v) || !canWalkPoint(u, v)) return false;
            for (var i = 0; i < threats.length; i++) {
                if (isPointInBossZone(u, v, threats[i].avoid)) return false;
            }
            return true;
        }

        // 同伴走最短安全路線；瞬移沿可通行的射線找最遠安全落點。
        function findEscapePoint(u, v, threats, maxDist, fallbackAngle, teleport) {
            var stay = { u: u, v: v, dist: 0 };
            var worst = null;
            var depth = -Infinity;
            for (var i = 0; i < threats.length; i++) {
                var t = threats[i];
                // 已經站在龍背／側翼或地龍甜甜圈安全內圈的同伴不必為了額外餘裕移動。
                var z = (t.zone.shape === 'cone' || t.zone.shape === 'ring') ? t.zone : t.avoid;
                if (!isPointInBossZone(u, v, z)) continue;
                var inside = z.radius - dist2D(u, v, z.u, z.v);
                if (inside > depth) { worst = t; depth = inside; }
            }
            if (!worst && !teleport) return stay;
            var angles = [];
            var away = fallbackAngle;
            if (worst) {
                var zone = worst.zone;
                if (dist2D(u, v, zone.u, zone.v) > 0.05) {
                    away = Math.atan2(v - zone.v, u - zone.u);
                } else if (teleport) {
                    var caster = worst.mob;
                    away = dist2D(u, v, caster.u, caster.v) > 0.05
                        ? Math.atan2(v - caster.v, u - caster.u) : fallbackAngle + Math.PI;
                }
                if (zone.shape === 'cone') {
                    var axis = zone.coneAngleRad || 0;
                    var side = Math.sin(away - axis) < 0 ? -1 : 1;
                    // 先沿較近的扇邊往斜後方撤，再試另一側、側向與龍背。
                    var turn = side * Math.PI / 4;
                    angles.push(axis + 3 * turn, axis - 3 * turn, axis + 2 * turn, axis - 2 * turn, axis + Math.PI);
                } else if (zone.shape === 'ring') {
                    // 甜甜圈外環：優先往內衝入安全核心圈，或沿徑向撤至外環之外。
                    angles.push(away + Math.PI, away + Math.PI * 0.85, away - Math.PI * 0.85, away);
                }
            }
            for (var k = 0; k < 16; k++) {
                angles.push(away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8);
            }
            var best = null;
            var bestLava = null;
            function consider(p) {
                if (!isEscapePoint(p.u, p.v, threats)) return false;
                if (getGroundAt(p.u, p.v) === GROUND_LAVA_EDGE) {
                    if (!bestLava || (teleport ? p.dist > bestLava.dist : p.dist < bestLava.dist)) bestLava = p;
                    return false;
                }
                if (!best || (teleport ? p.dist > best.dist : p.dist < best.dist)) best = p;
                return !teleport;
            }
            for (var a = 0; a < angles.length; a++) {
                var limit = !teleport && best ? best.dist : maxDist;
                marchWalkable(u, v, Math.cos(angles[a]), Math.sin(angles[a]), limit, consider);
                if (teleport && best && best.dist === maxDist) break;
            }
            return best || bestLava || stay;
        }

        function resolveTeleportDest(cmd) {
            var du = Number(cmd.dirU) || 0;
            var dv = Number(cmd.dirV) || 0;
            if (!du && !dv && state.manualMoveVec) {
                // 螢幕向量轉邏輯格向量（與手動移動同一換算）
                du = state.manualMoveVec.dx * 0.5 + state.manualMoveVec.dy;
                dv = state.manualMoveVec.dy - state.manualMoveVec.dx * 0.5;
            }
            if (!du && !dv && state.manualPath && state.path.length > 0) {
                var wp = state.path[0];
                du = (wp.exact ? wp.u : wp.u + 0.5) - player.u;
                dv = (wp.exact ? wp.v : wp.v + 0.5) - player.v;
            }
            var facing = ((Number(player.dir8) || 0) - 4) * Math.PI / 4;
            if (!du && !dv) {
                var threats = listCastThreats(false);
                if (threats.length) return findEscapePoint(player.u, player.v, threats, TELEPORT_MAX_DIST, facing, true);
                du = Math.cos(facing);
                dv = Math.sin(facing);
            }
            var len = Math.hypot(du, dv) || 1;
            return marchWalkable(player.u, player.v, du / len, dv / len, TELEPORT_MAX_DIST);
        }

        function useTeleportScroll(cmd) {
            if (isAbsBarrierOn()) return { ok: false, reason: 'abs_barrier' };
            if (isPlayerStunned()) return { ok: false, reason: 'stunned' };
            var cd = player.skillCds.teleport_scroll || 0;
            if (cd > 0) return { ok: false, reason: 'cooldown', cdLeft: +cd.toFixed(2) };
            if (liveSyncMode && !(player.teleportScrolls > 0)) {
                emit({ type: 'toast', reason: 'no_teleport_scroll', text: '背包缺少瞬間移動卷軸！' });
                return { ok: false, reason: 'no_teleport_scroll' };
            }
            var dest = resolveTeleportDest(cmd);
            if (!(dest.dist > 0)) return { ok: false, reason: 'blocked' };

            var fromU = player.u;
            var fromV = player.v;
            var pauseSec = TELEPORT_PAUSE_SEC;
            // 從詠唱中的紅圈閃出來時，自動戰鬥等那個圈落下才追回去，否則 0.35 秒後又走回圈內挨打
            listCastThreats(false).forEach(function (t) {
                if (isPointInBossZone(fromU, fromV, t.zone) && !isPointInBossZone(dest.u, dest.v, t.zone)) {
                    pauseSec = Math.max(pauseSec, t.mob.castState.duration - t.mob.castState.elapsed + 0.05);
                }
            });
            player.u = dest.u;
            player.v = dest.v;
            player.prevU = dest.u; // 瞬移不做幀間滑行
            player.prevV = dest.v;
            player.moving = false;
            if (iso && iso.gridVecToDir8) player.dir8 = iso.gridVecToDir8(dest.u - fromU, dest.v - fromV);
            player.skillCds.teleport_scroll = tacCdSec(TELEPORT_CD_SEC);
            state.path = [];
            state.manualPath = false;
            state.pendingSkillSlot = null;
            beginManualMove(false);
            if (state.autoCombat) player.manualMovePauseUntil = state.simTimeSec + pauseSec;
            if (liveSyncMode) {
                player.teleportScrolls -= 1;
                emit({ type: 'consume_teleport_scroll', remaining: player.teleportScrolls });
            }
            emit({ type: 'player_teleport', fromU: fromU, fromV: fromV, toU: player.u, toV: player.v });
            return { ok: true, fromU: fromU, fromV: fromV, toU: player.u, toV: player.v, dist: +dest.dist.toFixed(2), remaining: player.teleportScrolls, unlimited: !liveSyncMode };
        }

        function isScatterActive() {
            return state.squadScatter.until > state.simTimeSec + 1e-9;
        }

        function endSquadScatter(reason) {
            var sc = state.squadScatter;
            if (!sc.until) return false;
            sc.until = 0;
            sc.threatKey = null;
            sc.evadingCone = false;
            sc.goals = {};
            emit({ type: 'squad_scatter', active: false, durationSec: SCATTER_SEC, cdSec: tacCdSec(SCATTER_CD_SEC), reason: reason, u: player.u, v: player.v });
            return true;
        }

        function startSquadScatter() {
            var sc = state.squadScatter;
            if (isScatterActive()) {
                endSquadScatter('regroup');
                return { ok: true, active: false, cancelled: true };
            }
            if (!state.companions.some(function (c) { return c.state !== COMPANION_STATES.DOWNED; })) return { ok: false, reason: 'no_companions' };
            var left = sc.cdUntil - state.simTimeSec;
            if (left > 1e-9) return { ok: false, reason: 'cooldown', cdLeft: +left.toFixed(2) };
            sc.until = state.simTimeSec + SCATTER_SEC;
            var cdSec = tacCdSec(SCATTER_CD_SEC);
            sc.cdUntil = state.simTimeSec + cdSec;
            sc.threatKey = null;
            refreshScatterGoals();
            emit({ type: 'squad_scatter', active: true, durationSec: SCATTER_SEC, cdSec: cdSec, u: player.u, v: player.v });
            return { ok: true, active: true, durationSec: SCATTER_SEC, cdSec: cdSec };
        }

        // 逃離目標點：紅圈新增、消失或移動（審判落雷會跟人跑）時才重算，平時沿用避免抖動
        function refreshScatterGoals() {
            var sc = state.squadScatter;
            var threats = listCastThreats(true);
            var key = threats.map(function (t) {
                var z = t.zone;
                return [t.mob.uid, Math.round(z.u * 2), Math.round(z.v * 2), z.radius, z.innerRadius || 0, z.shape, z.coneAngleRad, z.coneHalfAngleRad].join(':');
            }).join('|');
            if (!threats.length) {
                var near = null;
                for (var i = 0; i < state.mobs.length; i++) {
                    var m = state.mobs[i];
                    if (m.role !== 'boss' || m.state === MOB_STATES.DEAD) continue;
                    if (!near || dist2D(player.u, player.v, m.u, m.v) < dist2D(player.u, player.v, near.u, near.v)) near = m;
                }
                near = near || findNearestAliveMob(SCATTER_MAX_RUN);
                if (near) {
                    var zone = { u: near.u, v: near.v, radius: SCATTER_BOSS_DIST };
                    threats = [{ zone: zone, avoid: zone, mob: near }];
                }
                key = 'boss:' + (near ? near.uid : '');
            }
            if (key === sc.threatKey) return;
            sc.threatKey = key;
            sc.evadingCone = threats.some(function (t) { return t.zone.shape === 'cone'; });
            sc.goals = {};
            for (var ci = 0; ci < state.companions.length; ci++) {
                var c = state.companions[ci];
                sc.goals[c.uid] = findEscapePoint(c.u, c.v, threats, SCATTER_MAX_RUN, ci * 2.4, false);
            }
        }

        function stepScatterCompanion(c, dtSec) {
            var goal = state.squadScatter.goals[c.uid];
            c.targetMobUid = null;
            c.state = COMPANION_STATES.FOLLOW;
            if (goal) {
                var speed = c.speed * SCATTER_SPEED_MULT;
                var remaining = dist2D(c.u, c.v, goal.u, goal.v);
                if (remaining > 0.12) {
                    moveEntityToward(c, goal.u, goal.v, speed, dtSec);
                } else if (state.squadScatter.evadingCone && remaining <= speed * dtSec) {
                    // 貼臉撤離時，提早停下幾百分之一格也可能仍在必中範圍。
                    c.u = goal.u;
                    c.v = goal.v;
                }
            }
            var moved = Math.hypot(c.u - c.prevU, c.v - c.prevV);
            c.moving = moved > 1e-4;
            if (c.moving) c.walkDistAccum += moved;
        }

        /**
         * 讀取團隊可共享增益（王族：灼熱武器／閃亮之盾／勇猛意志；幻術：幻覺：化身／幻覺：歐吉）
         */
        function getTeamAuraBonuses() {
            var res = { meleeHit: 0, extraDmg: 0, acDelta: 0, braveProcChance: 0, braveMult: 1, sharedBuffs: {} };
            var sharedIds = ['sk_royal_burnweapon', 'sk_royal_shield', 'sk_royal_bravewill', 'sk_illu_avatar', 'sk_illu_ogre'];
            for (var i = 0; i < sharedIds.length; i++) {
                var bid = sharedIds[i];
                var b = player.buffs[bid];
                if (!b || b.remainingSec <= 0) continue;
                res.sharedBuffs[bid] = b;
                if (b.meleeHit) res.meleeHit += b.meleeHit;
                if (b.extraDmg) res.extraDmg += b.extraDmg;
                if (b.acDelta) res.acDelta += b.acDelta;
                if (b.braveProcChance && b.braveProcChance > res.braveProcChance) {
                    res.braveProcChance = b.braveProcChance;
                    res.braveMult = b.braveMult || 1.5;
                }
            }
            if (state.royalBanner && state.royalBanner.until > state.simTimeSec) {
                var rbExtra = state.royalBanner.extraDmg || 0;
                var rbHit = state.royalBanner.hitBonus || 0;
                res.extraDmg += rbExtra;
                res.meleeHit += rbHit;
                res.sharedBuffs.merc_royal_banner = {
                    remainingSec: state.royalBanner.until - state.simTimeSec,
                    extraDmg: rbExtra,
                    meleeHit: rbHit
                };
            }
            return res;
        }

        // 雙層扇形隊形（角度以玩家面朝方向為 0 度，每格間距至少 0.85 格）
        // 近戰：前排內弧，滿 6 名再往外一圈；遠程／法師：後排外弧
        var FRONT_ROW_SLOTS = [
            { r: 1.35, deg: [-30, 30, -68, 68, -106, 106] },
            { r: 2.2, deg: [-15, 15, -45, 45, -75, 75] }
        ];
        var BACK_ROW_SLOTS = [
            { r: 2.2, deg: [165, 195, 135, 225, 105, 255] },
            { r: 3.05, deg: [170, 190, 150, 210, 130, 230] }
        ];

        function assignFormationSlots(list) {
            var counts = { front: 0, back: 0 };
            for (var i = 0; i < list.length; i++) {
                list[i].formationRow = isBackRowCompanion(list[i]) ? 'back' : 'front';
                list[i].slotIdx = counts[list[i].formationRow]++;
            }
        }

        function getSlotOffsetForCompanion(comp, dir8) {
            var rows = comp.formationRow === 'back' ? BACK_ROW_SLOTS : FRONT_ROW_SLOTS;
            var ring = rows[Math.min(rows.length - 1, Math.floor(comp.slotIdx / 6))];
            // dir8 是螢幕八方向（4＝SE＝+u），換算為邏輯格角度
            var angle = (((Number(dir8) || 0) - 4) * 45 + ring.deg[comp.slotIdx % 6]) * Math.PI / 180;
            return { du: Math.cos(angle) * ring.r, dv: Math.sin(angle) * ring.r };
        }

        // 一次算好全隊站位；預設點遇牆就沿同方向收短，再繞圈找空位，不讓多人擠在同一點
        var formationCache = null;
        function getFormationSpots() {
            var fc = formationCache;
            if (fc && fc.list === state.companions && fc.map === map && fc.u === player.u && fc.v === player.v && fc.dir8 === player.dir8) return fc.spots;
            var spots = [];
            var usable = function (u, v) {
                if (map && !canWalkPoint(u, v)) return false;
                for (var s = 0; s < spots.length; s++) {
                    if (dist2D(u, v, spots[s].u, spots[s].v) < COMPANION_MIN_GAP) return false;
                }
                return true;
            };
            for (var i = 0; i < state.companions.length; i++) {
                var off = getSlotOffsetForCompanion(state.companions[i], player.dir8);
                var baseAng = Math.atan2(off.dv, off.du);
                var baseR = Math.hypot(off.du, off.dv);
                var spot = null;
                for (var turn = 0; turn < 16 && !spot; turn++) {
                    var ang = baseAng + (turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * Math.PI / 8;
                    for (var r = baseR; r >= 0.7 && !spot; r -= 0.45) {
                        var su = player.u + Math.cos(ang) * r;
                        var sv = player.v + Math.sin(ang) * r;
                        if (usable(su, sv)) spot = { u: su, v: sv };
                    }
                }
                spots.push(spot || { u: player.u, v: player.v });
            }
            formationCache = { list: state.companions, map: map, u: player.u, v: player.v, dir8: player.dir8, spots: spots };
            return spots;
        }

        function resolveCompanionSpot(idx) {
            return getFormationSpots()[idx] || { u: player.u, v: player.v };
        }

        // 圍攻站位：以「目標→玩家」為 0 度往兩側排開；近戰貼身內圈，遠程／法師外圈
        function getSiegeSpot(comp, tgt) {
            var frontCount = state.companions.filter(function (c) { return c.formationRow === 'front'; }).length;
            var isBack = comp.formationRow === 'back';
            var stepRad = isBack ? Math.PI / 10 : Math.min(Math.PI * 2 / 9, Math.PI * 2 / (frontCount + 1));
            var radius = isBack ? Math.min(4.4, comp.atkRange * 0.82) : (tgt.hitboxRadius > 0 ? GILTAS_SIEGE_RADIUS : Math.min(1.4, comp.atkRange * 0.85));
            var ang = Math.atan2(player.v - tgt.v, player.u - tgt.u)
                + (comp.slotIdx % 2 ? 1 : -1) * (Math.floor(comp.slotIdx / 2) + 1) * stepRad;
            var su = tgt.u + Math.cos(ang) * radius;
            var sv = tgt.v + Math.sin(ang) * radius;
            var baseSpot = (!map || canWalkPoint(su, sv)) ? { u: su, v: sv } : { u: tgt.u, v: tgt.v };
            if (compAiApi && typeof compAiApi.resolveClassSiegeSpot === 'function') {
                return compAiApi.resolveClassSiegeSpot(comp, tgt, player, map, canWalkPoint, baseSpot, state.squadFormation);
            }
            return baseSpot;
        }

        // 同伴互相靠太近時輕推開，避免整隊疊在同一點
        function separateCompanions(dtSec) {
            var maxPush = 1.6 * dtSec;
            for (var i = 0; i < state.companions.length; i++) {
                var a = state.companions[i];
                if (a.state === COMPANION_STATES.DOWNED || a.stunUntil > state.simTimeSec) continue;
                for (var j = i + 1; j < state.companions.length; j++) {
                    var b = state.companions[j];
                    if (b.state === COMPANION_STATES.DOWNED || b.stunUntil > state.simTimeSec) continue;
                    var d = dist2D(a.u, a.v, b.u, b.v);
                    if (d >= COMPANION_MIN_GAP) continue;
                    var ang = d > 0.01 ? Math.atan2(b.v - a.v, b.u - a.u) : j * 2.4;
                    var push = Math.min(maxPush, (COMPANION_MIN_GAP - d) / 2);
                    nudge(a, -Math.cos(ang) * push, -Math.sin(ang) * push);
                    nudge(b, Math.cos(ang) * push, Math.sin(ang) * push);
                }
            }
        }

        function nudge(ent, du, dv) {
            if (!map || map.isWalkable(Math.floor(ent.u + du), Math.floor(ent.v))) ent.u += du;
            if (!map || map.isWalkable(Math.floor(ent.u), Math.floor(ent.v + dv))) ent.v += dv;
        }

        function reviveCompanionInstance(comp, reason) {
            if (!comp || comp.state !== COMPANION_STATES.DOWNED) return false;
            comp.state = COMPANION_STATES.FOLLOW;
            comp.downedTimer = 0;
            comp.hp = Math.max(1, Math.floor((comp.mhp || 100) * 0.7));
            comp.hurtFlash = 0;
            if (objectiveController && typeof objectiveController.getDefenseAnchor === 'function') {
                var revAnchor = objectiveController.getDefenseAnchor(comp);
                if (revAnchor) {
                    comp.u = revAnchor.u;
                    comp.v = revAnchor.v;
                    comp.prevU = revAnchor.u;
                    comp.prevV = revAnchor.v;
                }
            }
            emit({
                type: 'companion_revive',
                compUid: comp.uid,
                name: comp.name,
                kind: comp.kind,
                reason: reason || 'timer',
                u: comp.u,
                v: comp.v
            });
            applyHeroicPartyHpScale();
            return true;
        }

        function placeCompanionsNearPlayer(snap, reviveDowned) {
            for (var i = 0; i < state.companions.length; i++) {
                var c = state.companions[i];
                var spot = resolveCompanionSpot(i);
                c.u = spot.u;
                c.v = spot.v;
                if (snap) {
                    c.prevU = spot.u;
                    c.prevV = spot.v;
                }
                c.moving = false;
                c.targetMobUid = null;
                c.dir8 = player.dir8;
                if (c.state === COMPANION_STATES.DOWNED) {
                    if (reviveDowned) reviveCompanionInstance(c, 'recall');
                } else {
                    c.state = COMPANION_STATES.FOLLOW;
                }
            }
        }

        function setCompanions(list) {
            var raw = Array.isArray(list) ? list.slice(0, COMPANION_MAX) : [];
            var byUid = {};
            for (var ei = 0; ei < state.companions.length; ei++) {
                byUid[state.companions[ei].uid] = state.companions[ei];
            }
            var next = [];
            for (var i = 0; i < raw.length; i++) {
                var sp = raw[i] || {};
                var uid = String(sp.uid || ('comp_' + i));
                var old = byUid[uid];
                var kind = sp.kind || 'merc';
                var isRanged = sp.attackKind === 'ranged' || sp.wpnKey === 'bow' || (sp.atkRange && sp.atkRange >= 3.5);
                var isMage = sp.attackKind === 'mage' || sp.wpnKey === 'wand' || !!sp.canHeal;
                var attackKind = sp.attackKind || (isMage ? 'mage' : (isRanged ? 'ranged' : 'melee'));
                var mhp = Math.max(40, Math.floor(Number(sp.mhp) || 140));
                var hp = sp.hp != null ? Math.max(0, Math.min(mhp, Math.floor(Number(sp.hp) || 0))) : (old ? Math.min(mhp, Math.floor(old.hp)) : mhp);
                var startU = (old && old.u != null && dist2D(old.u, old.v, player.u, player.v) <= 10) ? old.u : (sp.u != null ? sp.u : null);
                var startV = (old && old.v != null && dist2D(old.u, old.v, player.u, player.v) <= 10) ? old.v : (sp.v != null ? sp.v : null);
                var downed = (sp.downed != null ? !!sp.downed : (old ? old.state === COMPANION_STATES.DOWNED : hp <= 0));
                next.push({
                    uid: uid,
                    kind: kind,
                    name: sp.name || ('夥伴' + (i + 1)),
                    cls: sp.cls || '',
                    form: sp.form || sp.cls || '男騎士',
                    formType: sp.formType || ((kind === 'merc') ? 'class' : 'anim'),
                    wpnKey: sp.wpnKey || (kind === 'merc' ? (isMage ? 'wand' : (isRanged ? 'bow' : 'sword1')) : null),
                    attackKind: attackKind,
                    lv: Math.max(1, Number(sp.lv) || Math.max(1, player.lv - 1)),
                    hp: downed ? 0 : Math.max(1, hp),
                    mhp: mhp,
                    ac: sp.ac != null ? Number(sp.ac) : (isMage ? 7 : 4),
                    dr: sp.dr != null ? Number(sp.dr) : (kind === 'summon' ? 3 : 2),
                    mr: sp.mr != null ? Number(sp.mr) : 10,
                    er: sp.er != null ? Number(sp.er) : 0,
                    isRanged: isRanged,
                    meleeHit: sp.meleeHit != null ? Number(sp.meleeHit) : Math.max(8, Math.floor((player.meleeHit || 10) * 0.9)),
                    meleeDmg: sp.meleeDmg != null ? Number(sp.meleeDmg) : Math.max(6, Math.floor((player.meleeDmg || 8) * 0.85)),
                    rangedHit: sp.rangedHit != null ? Number(sp.rangedHit) : null,
                    rangedDmg: sp.rangedDmg != null ? Number(sp.rangedDmg) : null,
                    rangedCrit: sp.rangedCrit != null ? Number(sp.rangedCrit) : null,
                    rangedCritDmg: sp.rangedCritDmg != null ? Number(sp.rangedCritDmg) : null,
                    extraHit: sp.extraHit != null ? Number(sp.extraHit) : 0,
                    extraDmg: sp.extraDmg != null ? Number(sp.extraDmg) : 1,
                    meleeCrit: sp.meleeCrit != null ? Number(sp.meleeCrit) : 6,
                    meleeCritDmg: sp.meleeCritDmg != null ? Number(sp.meleeCritDmg) : 45,
                    wpnDmgS: sp.wpnDmgS != null ? Number(sp.wpnDmgS) : (isMage ? 7 : 9),
                    wpnDmgL: sp.wpnDmgL != null ? Number(sp.wpnDmgL) : (isMage ? 7 : 8),
                    wpnEnMult: sp.wpnEnMult != null ? Number(sp.wpnEnMult) : 1,
                    finalDmgMult: sp.finalDmgMult != null ? Number(sp.finalDmgMult) : 1,
                    wpnEle: sp.wpnEle || '',
                    unBonus: !!sp.unBonus,
                    dmgReduceMult: sp.dmgReduceMult != null ? Number(sp.dmgReduceMult) : 1,
                    int: sp.int != null ? Number(sp.int) : 16,
                    itemSp: sp.itemSp != null ? Number(sp.itemSp) : 2,
                    magicDmg: sp.magicDmg != null ? Number(sp.magicDmg) : 0,
                    magicCrit: sp.magicCrit != null ? Number(sp.magicCrit) : 6,
                    magicCritDmg: sp.magicCritDmg != null ? Number(sp.magicCritDmg) : 50,
                    healPower: sp.healPower != null ? Number(sp.healPower) : 0,
                    multiShotChance: sp.multiShotChance != null ? Number(sp.multiShotChance) : 0,
                    atkRange: sp.atkRange != null ? Number(sp.atkRange) : (isRanged ? 5.5 : (isMage ? 4.8 : 1.65)),
                    atkSpd: sp.atkSpd != null ? Number(sp.atkSpd) : (isMage ? 1.15 : (isRanged ? 0.85 : 0.82)),
                    speed: sp.speed != null ? Number(sp.speed) : Math.max(3.6, (player.speedTilesPerSec || 4.4) * 0.98),
                    canHeal: !!sp.canHeal,
                    stableId: sp.stableId ? String(sp.stableId) : String(sp.uid || ('comp_' + i)),
                    sourceHealHpPct: (sp.sourceHealHpPct != null && Number.isFinite(Number(sp.sourceHealHpPct))) ? Number(sp.sourceHealHpPct) : null,
                    aggroWeight: sp.aggroWeight != null ? Number(sp.aggroWeight) : (function () {
                        if (kind === 'merc' && compAiApi && typeof compAiApi.getClassSpec === 'function') {
                            var cSpec = compAiApi.getClassSpec(sp.cls, sp.form, attackKind);
                            if (cSpec && cSpec.aggroWeight) return cSpec.aggroWeight;
                        }
                        return (isMage || isRanged) ? 2 : 4;
                    })(),
                    u: startU,
                    v: startV,
                    prevU: old ? old.prevU : null,
                    prevV: old ? old.prevV : null,
                    dir8: old ? old.dir8 : player.dir8,
                    moving: false,
                    walkDistAccum: old ? old.walkDistAccum : 0,
                    state: downed ? COMPANION_STATES.DOWNED : COMPANION_STATES.FOLLOW,
                    attackCd: old ? old.attackCd : (0.15 * i),
                    classSkillCd: old && old.classSkillCd != null ? old.classSkillCd : (1.8 + 0.75 * i),
                    tauntUntil: old ? (old.tauntUntil || 0) : 0,
                    guardReduceUntil: old ? (old.guardReduceUntil || 0) : 0,
                    guardReduceMult: old ? (old.guardReduceMult || 1) : 1,
                    healCd: old ? old.healCd : 0,
                    downedTimer: old && downed ? old.downedTimer : (downed ? 12.0 : 0),
                    hurtFlash: old ? old.hurtFlash : 0,
                    targetMobUid: old ? old.targetMobUid : null
                });
                if (old && !downed) copyAilments(old, next[next.length - 1]);
            }
            assignFormationSlots(next);
            state.companions = next;
            for (var pi = 0; pi < next.length; pi++) {
                var spot = resolveCompanionSpot(pi);
                var nc = next[pi];
                if (nc.u == null) nc.u = spot.u;
                if (nc.v == null) nc.v = spot.v;
                if (nc.prevU == null) nc.prevU = nc.u;
                if (nc.prevV == null) nc.prevV = nc.v;
            }
            state.squadScatter.threatKey = null; // 名單換過，散開中要替新成員補算目標點
            applyHeroicPartyHpScale();
            if (hallTracker) hallTracker.syncRoster(player, next);
            return next;
        }

        function setTacticMode(mode, opts) {
            var order = [TACTIC_MODES.ASSIST, TACTIC_MODES.GUARD, TACTIC_MODES.HOLD];
            var nextMode = mode;
            if (!nextMode) {
                var curIdx = order.indexOf(state.tacticMode);
                nextMode = order[(curIdx + 1) % order.length];
            }
            if (order.indexOf(nextMode) === -1) return { ok: false, reason: 'invalid_tactic' };
            var isManual = !!(opts && opts.manual);
            if (isManual) state.manualTacticOverride = true;
            else if (opts && opts.manual === false) state.manualTacticOverride = false;
            var changed = state.tacticMode !== nextMode;
            state.tacticMode = nextMode;
            if (nextMode === TACTIC_MODES.HOLD) {
                for (var i = 0; i < state.companions.length; i++) {
                    var c = state.companions[i];
                    if (c.state !== COMPANION_STATES.DOWNED) c.targetMobUid = null;
                }
            }
            if (changed || isManual) {
                emit({ type: 'tactic_changed', tacticMode: nextMode, manual: isManual });
            }
            return { ok: true, tacticMode: nextMode, manual: isManual };
        }

        function applyTacticProfile(profile) {
            if (!profile || typeof profile !== 'object') {
                state.tacticProfile.active = false;
                state.tacticProfile.memberIntents = {};
                return { ok: true, active: false };
            }
            var validOrder = [TACTIC_MODES.ASSIST, TACTIC_MODES.GUARD, TACTIC_MODES.HOLD];
            var nextMode = validOrder.indexOf(profile.tacticMode) >= 0 ? profile.tacticMode : state.tacticMode;
            var healPct = Number.isFinite(Number(profile.healThresholdPct))
                ? Math.max(0, Math.min(100, Math.round(Number(profile.healThresholdPct))))
                : 55;
            state.tacticProfile = {
                active: profile.active !== false,
                effectiveTemplateId: String(profile.effectiveTemplateId || 'balanced'),
                tacticMode: nextMode,
                targetPriority: String(profile.targetPriority || 'leader'),
                healThresholdPct: healPct,
                priorityRescue: !!profile.priorityRescue,
                memberIntents: (profile.memberIntents && typeof profile.memberIntents === 'object') ? profile.memberIntents : {}
            };
            if (!state.manualTacticOverride && state.tacticProfile.active && nextMode !== state.tacticMode) {
                // 不清空同伴既有目標，避免每秒同步時重設目標
                state.tacticMode = nextMode;
                emit({ type: 'tactic_changed', tacticMode: nextMode, manual: false });
            }
            return { ok: true, active: state.tacticProfile.active, tacticMode: state.tacticMode };
        }

        function getCompanionIntent(comp) {
            if (!comp || !state.tacticProfile || !state.tacticProfile.active) return null;
            var map = state.tacticProfile.memberIntents;
            if (!map) return null;
            return map[comp.stableId] || map[comp.uid] || null;
        }

        function damageCompanion(comp, dmg, mob) {
            if (!comp || comp.state === COMPANION_STATES.DOWNED) return false;
            if (isInSafeZone(comp.u, comp.v) || isInSafeZone(player.u, player.v)) return false;
            if (dmg > 0 && mob && mob.mindWeakUntil > state.simTimeSec && mob.mindWeakMult > 0 && mob.mindWeakMult < 1) {
                dmg = Math.max(1, Math.floor(dmg * mob.mindWeakMult));
            }
            if (dmg > 0 && comp.guardReduceUntil > state.simTimeSec && comp.guardReduceMult > 0 && comp.guardReduceMult < 1) {
                dmg = Math.max(1, Math.floor(dmg * comp.guardReduceMult));
            }
            var actualDmg = rushTakenDmg(Math.max(0, Math.floor(dmg)));
            comp.hp = Math.max(0, comp.hp - actualDmg);
            comp.hurtFlash = 0.25;
            emit({
                type: 'damage_number',
                target: 'companion',
                compUid: comp.uid,
                u: comp.u,
                v: comp.v,
                dmg: actualDmg,
                hit: actualDmg > 0,
                ele: 'hurt',
                sourceName: mob ? mob.name : ''
            });
            emit({
                type: 'companion_hurt',
                compUid: comp.uid,
                name: comp.name,
                u: comp.u,
                v: comp.v,
                dmg: actualDmg
            });
            if (comp.hp <= 0) {
                comp.state = COMPANION_STATES.DOWNED;
                comp.downedTimer = 12.0;
                comp.moving = false;
                comp.targetMobUid = null;
                clearAilments(comp);
                emit({
                    type: 'companion_downed',
                    compUid: comp.uid,
                    name: comp.name,
                    kind: comp.kind,
                    u: comp.u,
                    v: comp.v,
                    killer: mob ? mob.name : ''
                });
                return true;
            }
            return false;
        }

        function buildCompanionWithAura(comp) {
            var aura = getTeamAuraBonuses();
            return Object.assign({}, comp, { buffs: aura.sharedBuffs });
        }

        function executeCompanionStrike(comp, tgt, isRally) {
            if (!comp || !tgt || tgt.state === MOB_STATES.DEAD || comp.state === COMPANION_STATES.DOWNED) return null;
            if (iso && iso.gridVecToDir8) {
                comp.dir8 = iso.gridVecToDir8(tgt.u - comp.u, tgt.v - comp.v);
            }
            var effComp = buildCompanionWithAura(comp);
            var res;
            if (comp.attackKind === 'mage') {
                var rbCompM = getActiveRoyalBannerBonus();
                var coefC = magicDamageCoef(comp.int || 16, comp.itemSp || 0, 0, 2);
                var critC = rng() * 100 < (comp.magicCrit || 6);
                var critMultC = critC ? (1 + (comp.magicCritDmg || 50) / 100) : 1;
                var mBase = (rollDice(rng, 2, 8) + 8 + Math.max(0, Number(comp.magicDmg) || 0) + rbCompM.dmg) * coefC * critMultC;
                var mDmg = Math.max(4, Math.floor(mBase * mrMult(tgt.mr || 0) * (comp.wpnEnMult || 1) * (comp.finalDmgMult || 1)));
                res = { hit: true, dmg: mDmg, heavy: false, crit: critC, graze: false, brave: false };
            } else {
                res = computePhysicalHit(rng, effComp, tgt);
                if (res.hit && comp.attackKind === 'ranged' && comp.multiShotChance > 0 && rng() < comp.multiShotChance) {
                    res.dmg = Math.floor(res.dmg * 1.8);
                    res.heavy = true;
                }
            }
            // 王族「呼喚盟友」觸發合擊時保證命中並附加聖光協戰加成
            if (isRally) {
                if (!res.hit) {
                    res = {
                        hit: true,
                        dmg: Math.max(8, Math.floor((comp.meleeDmg || 8) + (comp.extraDmg || 1) + 8 - (tgt.dr || 0))),
                        heavy: false,
                        crit: true,
                        graze: false,
                        brave: false
                    };
                } else {
                    res.dmg = Math.max(8, Math.floor(res.dmg * 1.35 + 6));
                    res.crit = true;
                }
            }
            var allyMult = state.bossHall.rushMods.allyDmgMult;
            if (res.hit && allyMult !== 1) res.dmg = Math.max(1, Math.round(res.dmg * allyMult));
            comp.attackCd = isRally ? Math.min(comp.attackCd || 0, 0.35) : (comp.atkSpd || 0.85);
            emit({
                type: 'companion_attack',
                compUid: comp.uid,
                compName: comp.name,
                kind: comp.kind,
                form: comp.form,
                attackKind: comp.attackKind,
                mobUid: tgt.uid,
                u: comp.u,
                v: comp.v,
                tu: tgt.u,
                tv: tgt.v,
                dir8: comp.dir8,
                hit: res.hit,
                heavy: !!res.heavy,
                crit: !!res.crit,
                dmg: res.dmg,
                rally: !!isRally
            });
            if (res.hit) {
                damageMob(tgt, res.dmg, {
                    sourceUid: comp.uid,
                    melee: comp.attackKind === 'melee' || comp.kind === 'pet',
                    ranged: comp.attackKind === 'ranged',
                    magic: comp.attackKind === 'mage',
                    hit: true,
                    heavy: !!res.heavy,
                    crit: !!res.crit,
                    graze: !!res.graze,
                    ele: isRally ? 'holy' : (comp.attackKind === 'mage' ? 'none' : 'normal')
                });
            } else {
                emit({ type: 'damage_number', target: 'mob', sourceUid: comp.uid, mobUid: tgt.uid, u: tgt.u, v: tgt.v, dmg: 0, hit: false, ele: 'miss' });
            }
            return res;
        }

        function isCompanionHoldOrPassive(comp) {
            if (state.manualTacticOverride && state.tacticMode === TACTIC_MODES.HOLD) return true;
            var intent = !state.manualTacticOverride ? getCompanionIntent(comp) : null;
            if (intent && (intent.order === 'hold' || intent.order === 'support' || intent.allowAttack === false)) return true;
            var effMode = (intent && !state.manualTacticOverride && (intent.effectiveActionMode === TACTIC_MODES.ASSIST || intent.effectiveActionMode === TACTIC_MODES.GUARD || intent.effectiveActionMode === TACTIC_MODES.HOLD))
                ? intent.effectiveActionMode
                : state.tacticMode;
            return effMode === TACTIC_MODES.HOLD;
        }

        function selectCompanionTarget(comp) {
            if (isCompanionHoldOrPassive(comp)) return null;
            var intent = !state.manualTacticOverride ? getCompanionIntent(comp) : null;
            var effMode = (intent && !state.manualTacticOverride && (intent.effectiveActionMode === TACTIC_MODES.ASSIST || intent.effectiveActionMode === TACTIC_MODES.GUARD || intent.effectiveActionMode === TACTIC_MODES.HOLD))
                ? intent.effectiveActionMode
                : state.tacticMode;
            var canObjDefend = !!(objectiveController && typeof objectiveController.pickDefenseTarget === 'function' && objectiveController.isAutonomousDefenseActive && objectiveController.isAutonomousDefenseActive());
            // 無盡雙線守城：已指派三守點之傭兵優先堅守各自防區（僅於玩家按 [Z] 集火強攻時轉火隊長目標）
            if (canObjDefend && typeof objectiveController.hasSectorAssignment === 'function' && objectiveController.hasSectorAssignment(comp)) {
                return objectiveController.pickDefenseTarget(comp, { effMode: effMode, intent: intent });
            }

            var maxFollow = effMode === TACTIC_MODES.GUARD ? 5.5 : 12.0;

            // 若戰術意圖指定了合法目標（如 BOSS 討伐專攻、護衛特定威脅源或集火），先驗證存活與距離
            if (intent && intent.targetMobId) {
                var intentMob = findMob(intent.targetMobId);
                if (intentMob && intentMob.state !== MOB_STATES.DEAD && intentMob.state !== MOB_STATES.LEASH) {
                    var dIntent = dist2D(player.u, player.v, intentMob.u, intentMob.v);
                    if (dIntent <= (effMode === TACTIC_MODES.GUARD ? 8.5 : 12.0)) {
                        return intentMob;
                    }
                }
            }

            // 水龍「生命之泉」治療水珠為全場最優先轉火目標（即使處於 BOSS 討伐專攻亦須立刻轉火打掉）
            var nearestOrb = null;
            var nearestOrbDist = 14.0;
            for (var oi = 0; oi < state.mobs.length; oi++) {
                var om = state.mobs[oi];
                if (!om || !om.isHealOrb || om.state === MOB_STATES.DEAD) continue;
                var dOrb = dist2D(player.u, player.v, om.u, om.v);
                if (dOrb <= nearestOrbDist) {
                    nearestOrbDist = dOrb;
                    nearestOrb = om;
                }
            }
            if (nearestOrb) return nearestOrb;

            // 若隊長手動鎖定特定存活目標，協助模式優先集火隊長目標（不受 BOSS 專攻強覆蓋，但排除無敵建築）
            var playerTgt = findMob(state.targetMobUid);
            if ((!intent || intent.order !== 'free') && playerTgt && !playerTgt.invulnerable && playerTgt.state !== MOB_STATES.DEAD && playerTgt.state !== MOB_STATES.LEASH) {
                if (dist2D(player.u, player.v, playerTgt.u, playerTgt.v) <= maxFollow) {
                    if (effMode === TACTIC_MODES.ASSIST) return playerTgt;
                }
            }

            // BOSS 討伐專攻，或【破綻總攻】陣型下首領處於蓄力／破綻／殘血 <= 35% 時，在合法範圍內優先鎖定存活首領（排除無敵目標）
            var activeOrdForTgt = (state.squadOrder && state.squadOrder.until > state.simTimeSec) ? state.squadOrder.activeId : '';
            var burstFocusBoss = !state.manualTacticOverride && !activeOrdForTgt && state.squadFormation === 'break_burst';
            var profileFocusBoss = !state.manualTacticOverride && (!intent || intent.order === 'template') && state.tacticProfile && state.tacticProfile.active && state.tacticProfile.targetPriority === 'boss';
            if (profileFocusBoss || burstFocusBoss) {
                for (var bi = 0; bi < state.mobs.length; bi++) {
                    var bm = state.mobs[bi];
                    if (!bm || bm.invulnerable || bm.state === MOB_STATES.DEAD || bm.state === MOB_STATES.LEASH) continue;
                    if (bm.role === 'boss' && dist2D(player.u, player.v, bm.u, bm.v) <= 12.0) {
                        var inBurstWin = !!(bm.castState || (bm.staggerUntil && bm.staggerUntil > state.simTimeSec) || (bm.maxHp > 0 && (bm.hp / bm.maxHp) <= 0.35));
                        if (profileFocusBoss || inBurstWin) return bm;
                    }
                }
            }

            if (effMode === TACTIC_MODES.GUARD) {
                // 護衛模式：若有指定護衛對象且在場則護該隊員，否則護隊長
                var guardAnchor = player;
                var guardTargetType = 'player';
                var guardTargetUid = null;
                if (intent && intent.guardTargetId && intent.guardTargetId !== 'leader') {
                    for (var ci = 0; ci < state.companions.length; ci++) {
                        var gc = state.companions[ci];
                        if (gc && gc.state !== COMPANION_STATES.DOWNED && (gc.stableId === intent.guardTargetId || gc.uid === intent.guardTargetId)) {
                            guardAnchor = gc;
                            guardTargetType = 'companion';
                            guardTargetUid = gc.uid;
                            break;
                        }
                    }
                }
                var bestGuard = null;
                var bestGuardDist = 5.5;
                for (var gi = 0; gi < state.mobs.length; gi++) {
                    var gm = state.mobs[gi];
                    if (gm.state === MOB_STATES.DEAD || gm.state === MOB_STATES.LEASH) continue;
                    var dp = dist2D(guardAnchor.u, guardAnchor.v, gm.u, gm.v);
                    var threatening = (guardTargetType === 'player' ? (gm.lastTargetType === 'player') : (gm.lastTargetUid === guardTargetUid))
                        || dp <= 4.0
                        || (playerTgt && gm.uid === playerTgt.uid);
                    if (!threatening) continue;
                    var dc = dist2D(comp.u, comp.v, gm.u, gm.v);
                    if (dp <= 5.5 && dc < bestGuardDist + 1.5) {
                        bestGuardDist = dc;
                        bestGuard = gm;
                    }
                }
                if (bestGuard) return bestGuard;
            }

            // 保留目前仍合法且在有效追擊距離內的既有目標，避免每次刷新戰術設定無故切換目標
            var existingTgt = findMob(comp.targetMobUid);
            if (existingTgt && !existingTgt.invulnerable && existingTgt.state !== MOB_STATES.DEAD && existingTgt.state !== MOB_STATES.LEASH) {
                var keepMax = effMode === TACTIC_MODES.GUARD ? 5.5 : 8.5;
                if (dist2D(player.u, player.v, existingTgt.u, existingTgt.v) <= keepMax) {
                    return existingTgt;
                }
            }

            if (canObjDefend) {
                var defTgt = objectiveController.pickDefenseTarget(comp, { effMode: effMode, intent: intent });
                if (defTgt) return defTgt;
            }

            if (effMode === TACTIC_MODES.GUARD) {
                return (playerTgt && playerTgt.state !== MOB_STATES.DEAD && dist2D(player.u, player.v, playerTgt.u, playerTgt.v) <= 5.5) ? playerTgt : null;
            }

            // 圍攻模式（assist）或自由攻擊：找玩家或自身 8.5 格內最近敵人
            var bestAssist = null;
            var bestAssistDist = 8.5;
            for (var ai = 0; ai < state.mobs.length; ai++) {
                var am = state.mobs[ai];
                if (am.state === MOB_STATES.DEAD || am.state === MOB_STATES.LEASH) continue;
                var dFromPlayer = dist2D(player.u, player.v, am.u, am.v);
                var dFromComp = dist2D(comp.u, comp.v, am.u, am.v);
                if (dFromPlayer <= 9.5 && dFromComp < bestAssistDist) {
                    bestAssistDist = dFromComp;
                    bestAssist = am;
                }
            }
            return bestAssist;
        }

        function findLowHpAllyForHeal(comp) {
            if (!comp.canHeal || comp.healCd > 0 || comp.silenceUntil > state.simTimeSec) return null;
            if (state.manualTacticOverride && state.tacticMode === TACTIC_MODES.HOLD) return null;
            var intent = !state.manualTacticOverride ? getCompanionIntent(comp) : null;
            if (intent && (intent.order === 'hold' || intent.allowHeal === false)) return null;
            var useTactic = !!(intent || (state.tacticProfile && state.tacticProfile.active));
            var thrPct = intent && Number.isFinite(intent.healThresholdPct)
                ? intent.healThresholdPct
                : (useTactic ? state.tacticProfile.healThresholdPct : 55);
            if (thrPct <= 0) return null;
            var thrRatio = thrPct / 100;
            var bestTarget = null;
            var bestRatio = Infinity;
            if (!player.dead && player.mhp > 0) {
                var pr = player.hp / player.mhp;
                var pOk = useTactic ? (pr <= thrRatio + 1e-9) : (pr < thrRatio);
                if (pOk && pr < bestRatio && dist2D(comp.u, comp.v, player.u, player.v) <= 8.5) {
                    bestRatio = pr;
                    bestTarget = { isPlayer: true, ent: player };
                }
            }
            for (var i = 0; i < state.companions.length; i++) {
                var c = state.companions[i];
                if (c.state === COMPANION_STATES.DOWNED || c.mhp <= 0) continue;
                var cr = c.hp / c.mhp;
                var cOk = useTactic ? (cr <= thrRatio + 1e-9) : (cr < thrRatio);
                if (cOk && cr < bestRatio && dist2D(comp.u, comp.v, c.u, c.v) <= 8.5) {
                    bestRatio = cr;
                    bestTarget = { isPlayer: false, ent: c };
                }
            }
            return bestTarget;
        }

        function executeSquadOrder(orderId) {
            if (!compAiApi || !compAiApi.SQUAD_ORDER_DEFS || !compAiApi.SQUAD_ORDER_DEFS[orderId]) {
                return { ok: false, reason: 'unknown_order' };
            }
            if (player.dead) return { ok: false, reason: 'player_dead' };
            var alive = state.companions.filter(function (c) { return c && c.state !== COMPANION_STATES.DOWNED; });
            if (!alive.length) return { ok: false, reason: 'no_companions' };
            var def = compAiApi.SQUAD_ORDER_DEFS[orderId];
            var nowS = state.simTimeSec;
            var cdUntil = (state.squadOrder.cds && state.squadOrder.cds[orderId]) || 0;
            if (cdUntil > nowS + 0.05) {
                return { ok: false, reason: 'cooldown', cdLeft: +(cdUntil - nowS).toFixed(1) };
            }
            state.squadOrder.activeId = orderId;
            state.squadOrder.until = nowS + def.durSec;
            state.squadOrder.cds[orderId] = nowS + def.cdSec;

            var healedCnt = 0;
            var tankCnt = 0;
            var barrierApplied = false;
            for (var i = 0; i < alive.length; i++) {
                var c = alive[i];
                var clsKey = compAiApi.normalizeClassKey(c.cls, c.form, c.attackKind);
                if (orderId === 'focus_burst') {
                    if (c.classSkillCd > 0) c.classSkillCd = +(c.classSkillCd * (def.cdHalveRatio || 0.5)).toFixed(2);
                } else if (orderId === 'guard_leader') {
                    if (clsKey === 'knight' || clsKey === 'warrior' || c.kind === 'summon') {
                        c.tauntUntil = Math.max(c.tauntUntil || 0, nowS + 6.0);
                        c.guardReduceUntil = Math.max(c.guardReduceUntil || 0, nowS + 5.0);
                        c.guardReduceMult = Math.min(c.guardReduceMult || 1, 0.78);
                        tankCnt++;
                    }
                    if (clsKey === 'mage' || c.canHeal) {
                        c.healCd = Math.min(c.healCd || 0, 0.2);
                        if (!barrierApplied) {
                            player.mercBarrierUntil = Math.max(player.mercBarrierUntil || 0, nowS + (def.playerBarrierSec || 4.5));
                            player.mercBarrierMult = Math.min(player.mercBarrierMult || 1, def.playerBarrierMult || 0.75);
                            barrierApplied = true;
                        }
                    }
                } else if (orderId === 'hold_cover') {
                    var hAmt = Math.max(10, Math.floor((c.mhp || 100) * (def.healPct || 0.08)));
                    var gain = Math.min((c.mhp || 100) - c.hp, hAmt);
                    if (gain > 0) { c.hp += gain; healedCnt++; }
                }
            }
            if (orderId === 'hold_cover' && !player.dead) {
                var pGain = Math.min(player.mhp - player.hp, Math.max(12, Math.floor(player.mhp * (def.healPct || 0.08))));
                if (pGain > 0) {
                    player.hp += pGain;
                    emit({ type: 'player_heal', amount: pGain, source: '掩體保命指令', u: player.u, v: player.v });
                }
            }
            emit({
                type: 'squad_order_cast',
                orderId: orderId,
                orderName: def.name,
                shortLabel: def.shortLabel,
                durationSec: def.durSec,
                cdSec: def.cdSec,
                color: def.color,
                count: alive.length,
                tankCount: tankCnt,
                barrierApplied: barrierApplied,
                healedCount: healedCnt,
                u: player.u,
                v: player.v
            });
            return { ok: true, orderId: orderId, name: def.name, durationSec: def.durSec, cdSec: def.cdSec, count: alive.length };
        }

        function buildCompanionAiHooks() {
            var activeOrdId = (state.squadOrder && state.squadOrder.until > state.simTimeSec) ? state.squadOrder.activeId : '';
            return {
                nowSec: state.simTimeSec,
                player: player,
                activeOrderId: activeOrdId,
                formationId: state.squadFormation || 'iron_guard',
                dist2D: dist2D,
                reachTo: reachTo,
                setTeamRoyalBanner: function (untilSec, extraDmg, hitBonus) {
                    state.royalBanner.until = Math.max(state.royalBanner.until || 0, untilSec);
                    state.royalBanner.extraDmg = Math.max(state.royalBanner.extraDmg || 0, extraDmg || 0);
                    state.royalBanner.hitBonus = Math.max(state.royalBanner.hitBonus || 0, hitBonus || 0);
                },
                tryInterruptTarget: function (targetMob, comp) {
                    var cast = targetMob && targetMob.castState;
                    if (!cast || !(cast.duration > 0)) return false;
                    var chance = activeOrdId === 'guard_leader' ? 0.75 : 0.45;
                    if (rng() >= chance) return false;
                    var stunDur = 2.0;
                    var stgDur = 2.5 + (state.bossHall.rushMods.staggerBonusSec || 0);
                    var stgMult = BOSS_STAGGER_DMG_MULT + (state.bossHall.rushMods.staggerMultBonus || 0);
                    targetMob.castState = null;
                    targetMob.stunUntil = Math.max(targetMob.stunUntil || 0, state.simTimeSec + stunDur);
                    targetMob.staggerUntil = state.simTimeSec + stgDur;
                    targetMob.castCd = Math.max(targetMob.castCd || 0, 2.2);
                    state.bossPerf.interrupts += 1;
                    addSynergyEnergy(15);
                    // 同伴斷招定位為輔助搶斷（破綻 2.5s / 連攜 +15，略低於主角手動斷招 3.0s / +25 以保留手操價值）
                    emit({
                        type: 'boss_cast_interrupted',
                        sourceUid: comp.uid,
                        mobUid: targetMob.uid,
                        mobName: targetMob.name,
                        skillName: comp.name + ' 衝擊之暈',
                        skn: cast.skn,
                        castKind: cast.castKind || null,
                        stunSec: stunDur,
                        staggerSec: stgDur,
                        staggerMult: stgMult,
                        castU: cast.castU != null ? cast.castU : targetMob.u,
                        castV: cast.castV != null ? cast.castV : targetMob.v,
                        u: targetMob.u,
                        v: targetMob.v
                    });
                    return true;
                },
                computeScaledStrike: function (comp, tgt, mult, opts) {
                    opts = opts || {};
                    var effC = buildCompanionWithAura(comp);
                    var hitRes = computePhysicalHit(rng, effC, tgt);
                    var raw = hitRes.hit ? hitRes.dmg : Math.max(10, Math.floor((comp.meleeDmg || 12) + (comp.extraDmg || 2) + 8));
                    var dmg = Math.max(6, Math.round(raw * (mult || 1)));
                    var allyM = state.bossHall.rushMods.allyDmgMult;
                    if (allyM !== 1) dmg = Math.max(1, Math.round(dmg * allyM));
                    emit({
                        type: 'companion_attack',
                        compUid: comp.uid,
                        compName: comp.name,
                        kind: comp.kind,
                        form: comp.form,
                        attackKind: opts.ranged ? 'ranged' : 'melee',
                        mobUid: tgt.uid,
                        u: comp.u,
                        v: comp.v,
                        tu: tgt.u,
                        tv: tgt.v,
                        dir8: comp.dir8,
                        hit: true,
                        heavy: !!opts.heavy,
                        crit: !!(opts.crit || hitRes.crit),
                        dmg: dmg,
                        classSkill: true
                    });
                    var hpBefore = tgt.hp;
                    damageMob(tgt, dmg, {
                        sourceUid: comp.uid,
                        dmgCat: 'skill',
                        skillId: 'merc_class_skill',
                        melee: !!opts.melee,
                        ranged: !!opts.ranged,
                        magic: false,
                        hit: true,
                        heavy: !!opts.heavy,
                        crit: !!(opts.crit || hitRes.crit),
                        partDmgMult: opts.partDmgMult || 1,
                        ele: opts.ele || 'normal'
                    });
                    return Math.max(0, hpBefore - tgt.hp);
                },
                computeScaledMagic: function (comp, tgt, mult, opts) {
                    opts = opts || {};
                    var rbSkM = getActiveRoyalBannerBonus();
                    var coefC = magicDamageCoef(comp.int || 18, comp.itemSp || 0, 0, 4);
                    var critC = rng() * 100 < (comp.magicCrit || 8);
                    var critMultC = critC ? (1 + (comp.magicCritDmg || 50) / 100) : 1;
                    var mrEff = opts.ignoreHalfMr ? ((tgt.mr || 0) * 0.5) : (tgt.mr || 0);
                    var baseM = (rollDice(rng, 3, 8) + 12 + Math.max(0, Number(comp.magicDmg) || 0) + rbSkM.dmg) * coefC * critMultC * (mult || 1);
                    var dmg = Math.max(10, Math.floor(baseM * mrMult(mrEff) * (comp.wpnEnMult || 1) * (comp.finalDmgMult || 1)));
                    var allyM = state.bossHall.rushMods.allyDmgMult;
                    if (allyM !== 1) dmg = Math.max(1, Math.round(dmg * allyM));
                    emit({
                        type: 'companion_attack',
                        compUid: comp.uid,
                        compName: comp.name,
                        kind: comp.kind,
                        form: comp.form,
                        attackKind: 'mage',
                        mobUid: tgt.uid,
                        u: comp.u,
                        v: comp.v,
                        tu: tgt.u,
                        tv: tgt.v,
                        dir8: comp.dir8,
                        hit: true,
                        heavy: true,
                        crit: critC,
                        dmg: dmg,
                        classSkill: true
                    });
                    var hpBefore = tgt.hp;
                    damageMob(tgt, dmg, {
                        sourceUid: comp.uid,
                        dmgCat: 'skill',
                        skillId: 'merc_class_skill',
                        melee: false,
                        ranged: true,
                        magic: true,
                        hit: true,
                        heavy: true,
                        crit: critC,
                        ele: opts.ele || 'magic'
                    });
                    return Math.max(0, hpBefore - tgt.hp);
                },
                emitSkill: function (info) {
                    var c = info.comp;
                    var t = info.tgt || c;
                    if (iso && iso.gridVecToDir8 && t && t !== c) {
                        c.dir8 = iso.gridVecToDir8(t.u - c.u, t.v - c.v);
                    }
                    c.attackCd = Math.max(c.attackCd || 0, 0.55);
                    emit({
                        type: 'companion_class_skill',
                        compUid: c.uid,
                        compName: c.name,
                        cls: info.cls,
                        skillId: info.skillId,
                        skillName: info.skillName,
                        fxId: info.fxId,
                        color: info.color,
                        dmg: info.dmg || 0,
                        hits: info.hits || 1,
                        isSupport: !!info.isSupport,
                        note: info.note || '',
                        u: c.u,
                        v: c.v,
                        tu: t ? t.u : c.u,
                        tv: t ? t.v : c.v,
                        targetName: t ? (t.name || '目標') : ''
                    });
                }
            };
        }

        function stepCompanions(dtSec) {
            if (!state.companions.length) return;
            var playerSafe = player.dead || isInSafeZone(player.u, player.v);
            var scattering = isScatterActive() && !playerSafe;
            var activeOrdId = (!playerSafe && state.squadOrder && state.squadOrder.until > state.simTimeSec) ? state.squadOrder.activeId : '';
            var holdCoverOn = !scattering && activeOrdId === 'hold_cover';
            var focusSpeedMult = activeOrdId === 'focus_burst' ? 1.15 : 1.0;
            var bossForOrder = null;
            if (holdCoverOn) {
                for (var bi0 = 0; bi0 < state.mobs.length; bi0++) {
                    if (state.mobs[bi0] && state.mobs[bi0].role === 'boss' && state.mobs[bi0].state !== MOB_STATES.DEAD) {
                        bossForOrder = state.mobs[bi0];
                        break;
                    }
                }
            }
            var compAiHooks = (compAiApi && !playerSafe) ? buildCompanionAiHooks() : null;
            if (scattering) refreshScatterGoals();
            for (var i = 0; i < state.companions.length; i++) {
                var c = state.companions[i];
                if (c.hurtFlash > 0) c.hurtFlash = Math.max(0, c.hurtFlash - dtSec);
                if (c.attackCd > 0) c.attackCd = Math.max(0, c.attackCd - dtSec);
                if (c.classSkillCd > 0) c.classSkillCd = Math.max(0, c.classSkillCd - dtSec);
                if (c.healCd > 0) c.healCd = Math.max(0, c.healCd - dtSec);

                if (c.state === COMPANION_STATES.DOWNED) {
                    c.moving = false;
                    c.downedTimer = Math.max(0, c.downedTimer - dtSec);
                    if (playerSafe || c.downedTimer <= 0) {
                        reviveCompanionInstance(c, playerSafe ? 'safe_zone' : 'timer');
                    }
                    continue;
                }
                if (c.stunUntil > state.simTimeSec) {
                    c.moving = false;
                    continue;
                }

                if (scattering) {
                    stepScatterCompanion(c, dtSec);
                    continue;
                }

                var objAutoDefend = !!(objectiveController && typeof objectiveController.isAutonomousDefenseActive === 'function' && objectiveController.isAutonomousDefenseActive() && !isCompanionHoldOrPassive(c));
                // P2-1：無盡守城中凡已指派守點之傭兵（含 HOLD／support）均以守點為待命錨點，不瞬移 17 格回主角身邊
                var postAnchor = (objectiveController && typeof objectiveController.getDefenseAnchor === 'function')
                    ? objectiveController.getDefenseAnchor(c)
                    : null;

                // 若距離玩家過遠，優先快速歸位／瞬移避免掉隊卡牆（自主防衛或駐守守點時不強拉回主角腳邊）
                var distPlayer = dist2D(c.u, c.v, player.u, player.v);
                if (!objAutoDefend && !postAnchor && distPlayer > 11.5) {
                    var respot = resolveCompanionSpot(i);
                    c.u = respot.u;
                    c.v = respot.v;
                    c.prevU = respot.u;
                    c.prevV = respot.v;
                    c.moving = false;
                    c.state = COMPANION_STATES.FOLLOW;
                    continue;
                }

                if (playerSafe && !objAutoDefend) {
                    c.targetMobUid = null;
                    // P2-A：無盡守城駐守傭兵即使主角進入安全區，仍須以所屬守點為待命錨點，不得步行離崗
                    var safeSpot = postAnchor || resolveCompanionSpot(i);
                    if (dist2D(c.u, c.v, safeSpot.u, safeSpot.v) > 0.25) {
                        moveEntityToward(c, safeSpot.u, safeSpot.v, c.speed, dtSec);
                        c.moving = true;
                    } else {
                        c.moving = false;
                        if (!postAnchor) c.dir8 = player.dir8;
                    }
                    c.state = COMPANION_STATES.FOLLOW;
                    var movedSafe = Math.hypot(c.u - c.prevU, c.v - c.prevV);
                    if (movedSafe > 1e-4) c.walkDistAccum += movedSafe;
                    continue;
                }

                // 治療師優先檢查是否有人血量低於門檻（包含 [C] 掩體保命期間仍照常救人）
                var healNeed = findLowHpAllyForHeal(c);
                if (healNeed) {
                    var ht = healNeed.ent;
                    var dh = dist2D(c.u, c.v, ht.u, ht.v);
                    if (dh <= 6.5) {
                        var healAmt = c.healPower > 0
                            ? Math.max(24, Math.floor(c.healPower + rollRange(rng, 10, 35)))
                            : Math.max(22, Math.floor((c.lv || 10) * 1.4 + rollRange(rng, 10, 24)));
                        var actualHeal = Math.min(ht.mhp - ht.hp, healAmt);
                        ht.hp += actualHeal;
                        c.healCd = 6.0;
                        c.state = COMPANION_STATES.HEAL;
                        c.moving = false;
                        if (iso && iso.gridVecToDir8) c.dir8 = iso.gridVecToDir8(ht.u - c.u, ht.v - c.v);
                        emit({
                            type: 'companion_heal',
                            compUid: c.uid,
                            compName: c.name,
                            targetType: healNeed.isPlayer ? 'player' : 'companion',
                            targetUid: healNeed.isPlayer ? 'player' : ht.uid,
                            targetName: ht.name || '玩家',
                            amount: actualHeal,
                            u: c.u,
                            v: c.v,
                            tu: ht.u,
                            tv: ht.v
                        });
                        if (healNeed.isPlayer && actualHeal > 0) {
                            emit({ type: 'player_heal', amount: actualHeal, source: c.name + ' 治癒術', u: player.u, v: player.v });
                        }
                        continue;
                    }
                    // 距離稍遠則先走近補血目標
                    moveEntityToward(c, ht.u, ht.v, c.speed * 1.05, dtSec);
                    c.moving = true;
                    c.state = COMPANION_STATES.CHASE;
                    var movedHeal = Math.hypot(c.u - c.prevU, c.v - c.prevV);
                    if (movedHeal > 1e-4) c.walkDistAccum += movedHeal;
                    continue;
                }

                if (holdCoverOn && compAiApi && typeof compAiApi.resolveCoverHoldSpot === 'function') {
                    var cSpot = c._coverTarget;
                    if (!cSpot || !canWalkPoint(cSpot.u, cSpot.v)) {
                        cSpot = compAiApi.resolveCoverHoldSpot(c, bossForOrder, map, canWalkPoint, player);
                        c._coverTarget = cSpot;
                        c._coverPath = null;
                        c._coverRepathAt = 0;
                        c._coverSettled = false;
                    }
                    var dCov = dist2D(c.u, c.v, cSpot.u, cSpot.v);
                    var needMoveCov = c._coverSettled ? (dCov > 0.72) : (dCov > 0.32);
                    if (needMoveCov) {
                        c._coverSettled = false;
                        var covSpeed = c.speed * 1.32;
                        var isLavaPt = function (tu, tv) {
                            return !!(map && typeof map.getGround === 'function' && map.getGround(Math.floor(tu), Math.floor(tv)) === 7);
                        };
                        var safeMapForCover = (map && typeof map.getGround === 'function' && !isLavaPt(c.u, c.v)) ? {
                            width: map.width,
                            height: map.height,
                            isWalkable: function (gu, gv) { return map.isWalkable(gu, gv) && map.getGround(gu, gv) !== 7; }
                        } : map;
                        if (c._coverPath && c._coverPath.length > 0) {
                            while (c._coverPath.length > 0 && dist2D(c.u, c.v, c._coverPath[0].u, c._coverPath[0].v) <= 0.28) {
                                c._coverPath.shift();
                            }
                        }
                        if (c._coverPath && c._coverPath.length > 0) {
                            var wp = c._coverPath[0];
                            var beforeWpU = c.u, beforeWpV = c.v;
                            moveEntityToward(c, wp.u, wp.v, covSpeed, dtSec);
                            if (Math.hypot(c.u - beforeWpU, c.v - beforeWpV) < 0.008 && state.simTimeSec >= (c._coverRepathAt || 0)) {
                                c._coverPath = null;
                            }
                        } else {
                            // 檢查直走下一步是否會踩熔岩；會踩熔岩則直接走避熔岩 A*
                            var directHitsLava = false;
                            if (!isLavaPt(c.u, c.v)) {
                                var dd = Math.max(0.001, dCov);
                                var probeStep = Math.min(dCov, Math.max(0.35, covSpeed * dtSec * 1.5));
                                var pu = c.u + ((cSpot.u - c.u) / dd) * probeStep;
                                var pv = c.v + ((cSpot.v - c.v) / dd) * probeStep;
                                if (isLavaPt(pu, pv)) directHitsLava = true;
                            }
                            var movedDirect = 0;
                            if (!directHitsLava) {
                                var beforeCovU = c.u, beforeCovV = c.v;
                                moveEntityToward(c, cSpot.u, cSpot.v, covSpeed, dtSec);
                                if (!isLavaPt(beforeCovU, beforeCovV) && isLavaPt(c.u, c.v)) {
                                    c.u = beforeCovU;
                                    c.v = beforeCovV;
                                    directHitsLava = true;
                                } else {
                                    movedDirect = Math.hypot(c.u - beforeCovU, c.v - beforeCovV);
                                }
                            }
                            if ((directHitsLava || movedDirect < 0.015) && map && iso && typeof iso.findPath === 'function' && state.simTimeSec >= (c._coverRepathAt || 0)) {
                                var covRes = iso.findPath(safeMapForCover, c.u, c.v, Math.floor(cSpot.u), Math.floor(cSpot.v));
                                c._coverRepathAt = state.simTimeSec + 0.65;
                                if (covRes && covRes.path && covRes.path.length > 0) {
                                    var wps = [];
                                    for (var cpi = 0; cpi < covRes.path.length; cpi++) {
                                        wps.push({ u: covRes.path[cpi].u + 0.5, v: covRes.path[cpi].v + 0.5 });
                                    }
                                    wps.push({ u: cSpot.u, v: cSpot.v });
                                    c._coverPath = wps;
                                    moveEntityToward(c, wps[0].u, wps[0].v, covSpeed, dtSec);
                                }
                            }
                        }
                        c.moving = Math.hypot(c.u - c.prevU, c.v - c.prevV) > 1e-4;
                        c.state = COMPANION_STATES.FOLLOW;
                    } else {
                        c._coverPath = null;
                        c._coverSettled = true;
                        c.moving = false;
                        // 遠程／法師躲在掩體後若首領在射程內仍可安全續攻
                        var covTgt = bossForOrder || selectCompanionTarget(c);
                        if (covTgt && (c.attackKind === 'ranged' || c.attackKind === 'mage') && dist2D(c.u, c.v, covTgt.u, covTgt.v) <= reachTo(covTgt, c.atkRange)) {
                            c.state = COMPANION_STATES.ATTACK;
                            if (c.attackCd <= 0 && !(c.attackKind === 'mage' && c.silenceUntil > state.simTimeSec)) {
                                executeCompanionStrike(c, covTgt, false);
                            }
                        } else {
                            c.state = COMPANION_STATES.FOLLOW;
                        }
                    }
                    var movedCov = Math.hypot(c.u - c.prevU, c.v - c.prevV);
                    if (movedCov > 1e-4) c.walkDistAccum += movedCov;
                    continue;
                } else if (c._coverTarget || c._coverPath || c._coverSettled) {
                    c._coverTarget = null;
                    c._coverPath = null;
                    c._coverSettled = false;
                }

                var compIntent = !state.manualTacticOverride ? getCompanionIntent(c) : null;
                var compEffMode = (compIntent && !state.manualTacticOverride && (compIntent.effectiveActionMode === TACTIC_MODES.ASSIST || compIntent.effectiveActionMode === TACTIC_MODES.GUARD || compIntent.effectiveActionMode === TACTIC_MODES.HOLD))
                    ? compIntent.effectiveActionMode
                    : state.tacticMode;
                var leashPullLimit = compEffMode === TACTIC_MODES.GUARD ? 4.8 : 7.8;
                var tgt = (!objAutoDefend && distPlayer > leashPullLimit) ? null : selectCompanionTarget(c);
                c.targetMobUid = tgt ? tgt.uid : null;

                if (tgt) {
                    // 妖精（與靈活風箏陣型下的遠程／法系）貼王過近時主動往安全外圈拉開風箏
                    var kiteGoal = (compAiApi && typeof compAiApi.computeElfKiteStep === 'function')
                        ? compAiApi.computeElfKiteStep(c, tgt, map, canWalkPoint, state.squadFormation)
                        : null;
                    if (kiteGoal) {
                        // 僅既有妖精維持原 1.08 風箏步幅；靈活風箏陣型下法系嚴守 1.0x 移速（RULE_PARITY）
                        var isElfKiter = (c.cls === 'elf' || c.cls === '妖精');
                        moveEntityToward(c, kiteGoal.u, kiteGoal.v, c.speed * (isElfKiter ? 1.08 : 1.0) * focusSpeedMult, dtSec);
                        c.moving = Math.hypot(c.u - c.prevU, c.v - c.prevV) > 1e-4;
                        c.state = COMPANION_STATES.CHASE;
                        if (c.attackCd <= 0 && dist2D(c.u, c.v, tgt.u, tgt.v) <= reachTo(tgt, c.atkRange)) {
                            if (!(compAiHooks && compAiApi.tryCastClassTacticSkill(compAiHooks, c, tgt))) {
                                executeCompanionStrike(c, tgt, false);
                            }
                        }
                    } else {
                        var dtgt = dist2D(c.u, c.v, tgt.u, tgt.v);
                        var compReach = reachTo(tgt, c.atkRange);
                        // 打巨型魔王時先往內站一步再停，免得全隊卡在射程邊緣來回抖動
                        var holdDist = (compReach > c.atkRange && c.state !== COMPANION_STATES.ATTACK) ? compReach - 0.6 : compReach;
                        if (dtgt <= holdDist) {
                            // P1-5：黑暗妖精進射程後若仍在正面，邊打邊沿圓弧繞至首領背後避開正面龍息
                            var flankStep = (compAiApi && typeof compAiApi.computeDarkFlankStep === 'function')
                                ? compAiApi.computeDarkFlankStep(c, tgt, player, map, canWalkPoint)
                                : null;
                            if (flankStep) {
                                moveEntityToward(c, flankStep.u, flankStep.v, c.speed * 1.08 * focusSpeedMult, dtSec);
                                c.moving = Math.hypot(c.u - c.prevU, c.v - c.prevV) > 1e-4;
                            } else {
                                c.moving = false;
                            }
                            c.state = COMPANION_STATES.ATTACK;
                            if (iso && iso.gridVecToDir8) c.dir8 = iso.gridVecToDir8(tgt.u - c.u, tgt.v - c.v);
                            var castDone = false;
                            var knightInterruptReady = !!(tgt && tgt.role === 'boss' && tgt.castState && (c.cls === '騎士' || c.cls === 'knight'));
                            if (compAiHooks && c.classSkillCd <= 0 && (c.attackCd <= 0.15 || knightInterruptReady)) {
                                castDone = !!compAiApi.tryCastClassTacticSkill(compAiHooks, c, tgt);
                            }
                            if (!castDone && c.attackCd <= 0 && !(c.attackKind === 'mage' && c.silenceUntil > state.simTimeSec)) {
                                executeCompanionStrike(c, tgt, false);
                            }
                        } else {
                            c.state = COMPANION_STATES.CHASE;
                            // 近戰貼身包圍、黑暗妖精繞背、遠程站外圈，避免全隊重疊於怪物同一像素點
                            var siege = getSiegeSpot(c, tgt);
                            var wpChase = (objectiveController && typeof objectiveController.getChaseWaypoint === 'function')
                                ? objectiveController.getChaseWaypoint(c, tgt)
                                : null;
                            moveEntityToward(c, wpChase ? wpChase.u : siege.u, wpChase ? wpChase.v : siege.v, c.speed * focusSpeedMult, dtSec);
                            c.moving = Math.hypot(c.u - c.prevU, c.v - c.prevV) > 1e-4;
                        }
                    }
                } else {
                    c.state = COMPANION_STATES.FOLLOW;
                    var followSpot = postAnchor || resolveCompanionSpot(i);
                    var dSpot = dist2D(c.u, c.v, followSpot.u, followSpot.v);
                    if (dSpot > 0.28) {
                        var followSpeed = dSpot > 3.5 ? c.speed * 1.25 : c.speed;
                        moveEntityToward(c, followSpot.u, followSpot.v, followSpeed, dtSec);
                        c.moving = Math.hypot(c.u - c.prevU, c.v - c.prevV) > 1e-4;
                    } else {
                        c.moving = false;
                    }
                }

                var movedC = Math.hypot(c.u - c.prevU, c.v - c.prevV);
                if (movedC > 1e-4) c.walkDistAccum += movedC;
            }
            // 閃避扇形或掩體保命期間停用隊形推擠，避免把隊員推出掩體或造成 8 人抵達後來回抖動。
            if (!holdCoverOn && (!scattering || !state.squadScatter.evadingCone)) separateCompanions(dtSec);
        }

        /**
         * 怪物索敵與仇恨分擔：依照 權重 / (距離 + 1.2) 決定攻擊玩家或同伴
         */
        function pickMobTarget(mob, maxDist) {
            if (objectiveController && typeof objectiveController.pickEnemyTarget === 'function') {
                var objMobTgt = objectiveController.pickEnemyTarget(mob, maxDist);
                if (objMobTgt) return objMobTgt;
            }
            var best = null;
            var bestScore = -1;
            var capDist = maxDist != null ? maxDist : mob.aggroRange;
            if (!player.dead && !isInSafeZone(player.u, player.v)) {
                var dp = dist2D(mob.u, mob.v, player.u, player.v);
                if (dp <= capDist) {
                    bestScore = 3.0 / (dp + 1.2);
                    best = { isPlayer: true, isCompanion: false, ent: player, dist: dp };
                }
            }
            for (var i = 0; i < state.companions.length; i++) {
                var c = state.companions[i];
                if (c.state === COMPANION_STATES.DOWNED || isInSafeZone(c.u, c.v)) continue;
                var dc = dist2D(mob.u, mob.v, c.u, c.v);
                if (dc <= capDist) {
                    var tauntMult = (c.tauntUntil > state.simTimeSec) ? 2.5 : 1.0;
                    var score = ((c.aggroWeight || 4) * tauntMult) / (dc + 1.2);
                    if (score > bestScore) {
                        bestScore = score;
                        best = { isPlayer: false, isCompanion: true, ent: c, dist: dc };
                    }
                }
            }
            return best;
        }

        function pickRandomPartyTarget(mob, maxDist) {
            var pool = [];
            if (!player.dead && !isInSafeZone(player.u, player.v) && dist2D(mob.u, mob.v, player.u, player.v) <= maxDist) pool.push(player);
            for (var i = 0; i < state.companions.length; i++) {
                var c = state.companions[i];
                if (c.state === COMPANION_STATES.DOWNED || isInSafeZone(c.u, c.v)) continue;
                if (dist2D(mob.u, mob.v, c.u, c.v) <= maxDist) pool.push(c);
            }
            if (!pool.length) return null;
            return pool[Math.floor(rng() * pool.length)];
        }

        function executePlayerBasicAttack(mob) {
            if (!mob || mob.state === MOB_STATES.DEAD || player.dead || isAbsBarrierOn()) return false;
            if (player.attackCd > 0) return false;
            var d = dist2D(player.u, player.v, mob.u, mob.v);
            if (d > reachTo(mob, player.attackRange)) return false;

            if (iso && iso.gridVecToDir8) {
                player.dir8 = iso.gridVecToDir8(mob.u - player.u, mob.v - player.v);
            }
            player.attackCd = getPlayerAttackIntervalSec();

            // 法師非弓持魔杖：零耗魔遠程魔力彈（比照法師同伴射程 4.8，對齊原版加法 magicDmg 公式並吃王族戰歌）
            if (player.cls === 'mage' && !player.isRanged) {
                var rbMageB = getActiveRoyalBannerBonus();
                var mCoef = magicDamageCoef(player.int, player.itemSp || 0, 0, 1);
                var mCritRate = (player.magicCrit || 0) + (state.bossHall.rushMods.critBonus || 0);
                var mCrit = rng() * 100 < mCritRate;
                var mCritMult = mCrit ? (1 + (player.magicCritDmg || 50) / 100) : 1;
                var mBase = rollDice(rng, 2, 6) + 6 + Math.max(0, Number(player.magicDmg) || 0) + rbMageB.dmg;
                var mDmg = Math.max(1, Math.floor(mBase * mCoef * mCritMult * mrMult(mob.mr || 0) * (player.wpnEnMult || 1) * (player.finalDmgMult || 1)));
                if (mob.preciseUntil > 0) {
                    mDmg = Math.max(1, Math.floor(mDmg * (1 + (mob.preciseAmp || 0.25))));
                }
                emit({
                    type: 'player_attack',
                    mobUid: mob.uid,
                    u: player.u,
                    v: player.v,
                    tu: mob.u,
                    tv: mob.v,
                    dir8: player.dir8,
                    hit: true,
                    heavy: false,
                    crit: mCrit,
                    brave: false,
                    magic: true,
                    ranged: true
                });
                damageMob(mob, mDmg, {
                    hit: true,
                    heavy: false,
                    crit: mCrit,
                    graze: false,
                    melee: false,
                    ranged: true,
                    magic: true,
                    ele: 'magic'
                });
                return true;
            }

            // 幻術師持奇古獸：對齊原版 js/03-combat-core.js qiguPlayerAttack 必中魔攻普攻（2D 殿堂採 0.62x 節奏縮放與 50% 魔抗穿透，並吃王族戰歌）
            if (player.cls === 'illusion' && player.isQigu) {
                var rbQigu = getActiveRoyalBannerBonus();
                var qBonus = getPlayerBuffBonuses(player);
                var qDie = Math.max(1, Number(player.wpnDmgL) || 20);
                var qBase = (1 + Math.floor(rng() * qDie)) + (player.extraDmg || 0) + (qBonus.extraDmg || 0) + Math.max(0, Number(player.magicDmg) || 0) + rbQigu.dmg;
                var qCoef = magicDamageCoef(player.int, player.itemSp || 0, 0, 0);
                var qMrMult = player.qiguIgnoreMr ? mrMult((mob.mr || 0) * 0.5) : mrMult(mob.mr || 0);
                var qEleMult = (player.wpnEle && mob.ele) ? elementCounterMult(player.wpnEle, mob.ele) : 1;
                var qDmg = Math.max(1, Math.floor(qBase * qCoef * 0.62 * qMrMult * qEleMult * (player.wpnEnMult || 1) * (player.finalDmgMult || 1)));
                if (mob.preciseUntil > 0) {
                    qDmg = Math.max(1, Math.floor(qDmg * (1 + (mob.preciseAmp || 0.25))));
                }
                emit({
                    type: 'player_attack',
                    mobUid: mob.uid,
                    u: player.u,
                    v: player.v,
                    tu: mob.u,
                    tv: mob.v,
                    dir8: player.dir8,
                    hit: true,
                    heavy: false,
                    crit: false,
                    brave: false,
                    magic: true,
                    melee: true
                });
                damageMob(mob, qDmg, {
                    hit: true,
                    heavy: false,
                    crit: false,
                    graze: false,
                    melee: true,
                    ranged: false,
                    magic: true,
                    ele: player.wpnEle || 'magic'
                });
                return true;
            }

            var mainSwings = 1 + Math.max(0, Math.min(3, Math.floor(player.equipExtraAtk || 0)));
            var hasOffhandSwing = player.offhandRatio > 0 && rng() < player.offhandRatio;
            var swingCount = mainSwings + (hasOffhandSwing ? 1 : 0);
            var isMeleePhys = !player.isRanged && player.attackRange <= 2.6 && player.cls !== 'mage' && player.cls !== 'illusion';
            for (var sw = 0; sw < swingCount; sw++) {
                if (mob.state === MOB_STATES.DEAD || player.dead) break;
                var isOffhand = hasOffhandSwing && sw === swingCount - 1;
                var res = computePhysicalHit(rng, getPlayerAttacker(), mob);
                if (sw === 0) {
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
                        crit: res.crit,
                        brave: !!res.brave
                    });
                }
                if (res.hit) {
                    var hitDmg = isOffhand ? Math.max(1, Math.floor(res.dmg * 0.35)) : res.dmg;
                    damageMob(mob, hitDmg, Object.assign({}, res, {
                        dmg: hitDmg,
                        melee: player.attackRange <= 2.6,
                        ranged: player.isRanged || player.attackRange > 2.6,
                        magic: false
                    }));
                    // 近戰物理職普攻命中每 4 下回復 2 MP（改善長戰續航）
                    if (isMeleePhys && !player.dead) {
                        player.meleeHitMpCount = (player.meleeHitMpCount || 0) + 1;
                        if (player.meleeHitMpCount >= 4) {
                            player.meleeHitMpCount = 0;
                            if (player.mp < player.mmp) {
                                player.mp = Math.min(player.mmp, player.mp + 2);
                            }
                        }
                    }
                } else if (sw === 0) {
                    emit({ type: 'damage_number', target: 'mob', mobUid: mob.uid, u: mob.u, v: mob.v, dmg: 0, hit: false, ele: 'miss' });
                }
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
            if (cmd.type === 'set_squad_formation') {
                if (typeof cmd.formationId !== 'string') return { ok: false, reason: 'invalid_formation' };
                var rawFid = cmd.formationId.trim();
                var validFormations = (compAiApi && compAiApi.SQUAD_FORMATIONS) ? compAiApi.SQUAD_FORMATIONS : { iron_guard: 1, break_burst: 1, agile_kite: 1 };
                if (!Object.prototype.hasOwnProperty.call(validFormations, rawFid)) {
                    return { ok: false, reason: 'invalid_formation' };
                }
                state.squadFormation = rawFid;
                if (compAiApi && typeof compAiApi.saveFormation === 'function' && !cmd.transient) {
                    compAiApi.saveFormation(rawFid);
                }
                var fSpecCmd = (compAiApi && typeof compAiApi.getFormationSpec === 'function') ? compAiApi.getFormationSpec(rawFid) : { id: rawFid, name: rawFid };
                emit({ type: 'squad_formation_changed', formationId: rawFid, name: fSpecCmd.name });
                return { ok: true, formationId: rawFid, name: fSpecCmd.name };
            }
            if (player.dead) return { ok: false, reason: 'player_dead' };

            if (cmd.type === 'cancel') {
                state.path = [];
                state.targetMobUid = null;
                state.pendingSkillSlot = null;
                state.manualMoveVec = null;
                resumeEngage();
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
                state.manualPath = false;
                var vecRes = beginManualMove(cmd.cancelAuto === true);
                return { ok: true, moving: true, autoCombatDisabled: vecRes.autoCombatDisabled, autoCombatPaused: vecRes.autoCombatPaused };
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
                state.manualPath = state.path.length > 0;
                if (cmd.clearTarget === true) state.targetMobUid = null;
                var tileRes = beginManualMove(!!cmd.cancelAuto);
                return { ok: true, pathResult: res, autoCombatDisabled: tileRes.autoCombatDisabled, autoCombatPaused: tileRes.autoCombatPaused };
            }

            if (cmd.type === 'cycle_target') {
                var maxCycleDist = cmd.maxDist || 14;
                var candidates = [];
                for (var ci = 0; ci < state.mobs.length; ci++) {
                    var cm = state.mobs[ci];
                    if (cm.state === MOB_STATES.DEAD || cm.invulnerable) continue;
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
                resumeEngage();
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
                resumeEngage();
                // 若不在射程內，自動規劃路線走過去
                if (dist2D(player.u, player.v, mob.u, mob.v) > reachTo(mob, player.attackRange) && map && iso) {
                    var pr = iso.findPath(map, player.u, player.v, Math.floor(mob.u), Math.floor(mob.v));
                    state.path = pr.path || [];
                }
                return { ok: true, mobUid: mob.uid };
            }

            if (cmd.type === 'recall' || (cmd.type === 'use_skill' && cmd.skillId === 'item_home_scroll')) {
                var rCd = player.skillCds.item_home_scroll || 0;
                if (rCd > 0) return { ok: false, reason: 'cooldown', cdLeft: +rCd.toFixed(2) };
                player.skillCds.item_home_scroll = 2.0;
                recallToSafeZone('scroll');
                return { ok: true };
            }

            if (cmd.type === 'use_teleport_scroll') return useTeleportScroll(cmd);
            if (cmd.type === 'cast_tactical_shield') return castTacticalShield();
            if (cmd.type === 'squad_scatter') return startSquadScatter();
            if (cmd.type === 'squad_regroup') return { ok: true, active: false, cancelled: endSquadScatter('regroup') };
            if (cmd.type === 'squad_order') return executeSquadOrder(cmd.orderId);
            if (cmd.type === 'grant_synergy_energy') {
                if (liveSyncMode) return { ok: false, reason: 'forbidden_in_live_sync' };
                var gAmt = Number(cmd.amount);
                if (!(gAmt > 0)) gAmt = SYNERGY_MAX;
                addSynergyEnergy(gAmt);
                return { ok: true, energy: state.synergy.energy };
            }
            if (cmd.type === 'cast_synergy_ultimate') {
                if (player.dead) return { ok: false, reason: 'dead' };
                if (isPlayerStunned()) return { ok: false, reason: 'stunned' };
                if (isPlayerSilenced()) return { ok: false, reason: 'silenced' };
                if (isAbsBarrierOn()) return { ok: false, reason: 'abs_barrier' };
                var synCdLeft = Math.max(0, (state.synergy.cdUntil || 0) - state.simTimeSec);
                if (synCdLeft > 0.01) return { ok: false, reason: 'cooldown', cdLeft: +synCdLeft.toFixed(1) };
                if ((state.synergy.energy || 0) < SYNERGY_MAX) {
                    return { ok: false, reason: 'not_enough_energy', energy: Math.floor(state.synergy.energy || 0) };
                }
                // 自動鎖定目標：已鎖定存活目標 > 存活首領 > 最近存活敵人
                var uTgt = findMob(state.targetMobUid);
                if (!uTgt || uTgt.state === MOB_STATES.DEAD) {
                    uTgt = null;
                    for (var ui0 = 0; ui0 < state.mobs.length; ui0++) {
                        if (state.mobs[ui0].role === 'boss' && state.mobs[ui0].state !== MOB_STATES.DEAD) { uTgt = state.mobs[ui0]; break; }
                    }
                    if (!uTgt) {
                        var bestUd = Infinity;
                        for (var ui1 = 0; ui1 < state.mobs.length; ui1++) {
                            var cm1 = state.mobs[ui1];
                            if (cm1.state === MOB_STATES.DEAD) continue;
                            var d1 = dist2D(player.u, player.v, cm1.u, cm1.v);
                            if (d1 < bestUd) { bestUd = d1; uTgt = cm1; }
                        }
                    }
                }
                if (!uTgt) return { ok: false, reason: 'no_target' };

                var ult = getUltimateForClass(player.cls);
                state.targetMobUid = uTgt.uid;
                state.synergy.energy = 0;
                state.synergy.cdUntil = state.simTimeSec + SYNERGY_CD_SEC;
                player.dir8 = iso.gridVecToDir8(uTgt.u - player.u, uTgt.v - player.v);

                // 目標正在詠唱時，先強斷蓄力並立刻開啟破綻窗（獎勵抓時機斷招）；
                // 未詠唱時，將破綻窗與團隊增傷光環延至主角奧義結算後才掛上（供同伴合擊與後續團隊追擊吃滿）
                var ultInterrupted = false;
                if (uTgt.castState && uTgt.castState.duration > 0) {
                    var uCast = uTgt.castState;
                    uTgt.castState = null;
                    uTgt.stunUntil = Math.max(uTgt.stunUntil || 0, state.simTimeSec + 2.5);
                    state.bossPerf.interrupts += 1;
                    ultInterrupted = true;
                    uTgt.staggerUntil = Math.max(uTgt.staggerUntil || 0, state.simTimeSec + ult.staggerSec + state.bossHall.rushMods.staggerBonusSec);
                    emit({
                        type: 'boss_cast_interrupted',
                        sourceUid: 'player',
                        mobUid: uTgt.uid,
                        mobName: uTgt.name,
                        skillName: ult.name,
                        skn: uCast.skn,
                        castKind: uCast.castKind || null,
                        u: uTgt.u, v: uTgt.v, castU: uCast.castU, castV: uCast.castV,
                        stunSec: 2.5,
                        staggerSec: ult.staggerSec,
                        staggerMult: BOSS_STAGGER_DMG_MULT + state.bossHall.rushMods.staggerMultBonus
                    });
                }
                if (ult.healPct > 0) {
                    var uMaxHp = Math.max(1, Math.floor(player.mhp || player.maxHp || 100));
                    var uHeal = Math.max(1, Math.floor(uMaxHp * ult.healPct));
                    var uOldHp = player.hp;
                    player.hp = Math.min(uMaxHp, player.hp + uHeal);
                    var uActualHeal = Math.max(0, Math.floor(player.hp - uOldHp));
                    if (uActualHeal > 0) emit({ type: 'player_heal', amount: uActualHeal, u: player.u, v: player.v, source: ult.name });
                }

                // 計算主角終極奧義多段爆發（物攻走真實揮擊、法職走魔攻公式）
                // 多段奧義對反傷／血壁整輪僅於第 1 段結算一次（防止 3–5 段連彈突破 35% 上限秒殺滿血主角），且主角死亡即刻中止迴圈
                var uHits = Math.max(1, ult.hits || 3);
                var totalPlayerDmg = 0;
                var partBefore = (uTgt.partBreak && uTgt.partBreak.dmg) || 0;
                var partBrokenBefore = !!(uTgt.partBreak && uTgt.partBreak.broken);
                var uDead = false;
                for (var uhi = 0; uhi < uHits; uhi++) {
                    if (player.dead || uTgt.state === MOB_STATES.DEAD || uTgt.hp <= 0) {
                        if (uTgt.state === MOB_STATES.DEAD || uTgt.hp <= 0) uDead = true;
                        break;
                    }
                    var hitDmg = 0;
                    var isCrit = false;
                    if (ult.mode === 'magic') {
                        var uCoef = magicDamageCoef(player.int, player.itemSp || 0, 0, ult.magicTier || 8);
                        var uCritRate = Math.min(100, (player.magicCrit || 6) + 25 + (state.bossHall.rushMods.critBonus || 0));
                        isCrit = rng() * 100 < uCritRate;
                        var uCritMult = isCrit ? (1 + Math.min(45, player.magicCritDmg || 50) / 100) : 1;
                        var uBase = rollDice(rng, ult.baseDice[0], ult.baseDice[1]) + (ult.dmgBase || 60) + Math.max(0, Number(player.magicDmg) || 0);
                        var uRaw = uBase * uCoef * uCritMult * (ult.dmgMult / uHits);
                        hitDmg = Math.max(25, Math.floor(uRaw * mrMult(uTgt.mr || 0) * (player.wpnEnMult || 1) * (player.finalDmgMult || 1)));
                    } else {
                        var equivMult = Math.max(ult.dmgMult, Math.min(11.0, Math.max(3.5, 3.2 / getPlayerAttackIntervalSec())));
                        if (ult.mode === 'ranged') equivMult *= 1.35;
                        var perMult = Math.max(1.05, equivMult / uHits);
                        var atkObj = getPlayerAttacker(35);
                        var baseSw = computePhysicalHit(rng, atkObj, uTgt);
                        var wpnDie = uTgt.size === 'L' ? (atkObj.wpnDmgL || 16) : (atkObj.wpnDmgS || 16);
                        var baseStatDmg = (ult.mode === 'ranged' && atkObj.rangedDmg != null) ? atkObj.rangedDmg : (atkObj.meleeDmg || 12);
                        var floorSwing = Math.max(25, Math.round(wpnDie + baseStatDmg + (atkObj.extraDmg || 0)));
                        var swRaw = baseSw.hit ? Math.max(floorSwing, baseSw.dmg) : floorSwing;
                        hitDmg = Math.max(30, Math.round(swRaw * perMult));
                        isCrit = !!baseSw.crit;
                    }
                    var hpBeforeP = uTgt.hp;
                    uDead = damageMob(uTgt, hitDmg, {
                        sourceUid: 'player',
                        hit: true,
                        heavy: true,
                        crit: isCrit,
                        melee: ult.mode === 'melee',
                        ranged: ult.mode === 'ranged',
                        magic: ult.mode === 'magic',
                        noReflect: uhi > 0,
                        ele: ult.ele,
                        skillId: ult.id,
                        dmgCat: 'ult',
                        hits: uHits,
                        hitIndex: uhi,
                        partDmgMult: ult.partMult,
                        noSynergyGain: true
                    });
                    totalPlayerDmg += Math.max(0, hpBeforeP - uTgt.hp);
                }

                // 主角奧義結算後才掛上破綻窗（若未斷招）、破甲與團隊光環，供後續同伴合擊光束與團隊追擊吃滿
                if (!player.dead && !uDead && uTgt.state !== MOB_STATES.DEAD && uTgt.hp > 0) {
                    if (!ultInterrupted) {
                        uTgt.staggerUntil = Math.max(uTgt.staggerUntil || 0, state.simTimeSec + ult.staggerSec + state.bossHall.rushMods.staggerBonusSec);
                    }
                    if (ult.armorBreakSec > 0) {
                        uTgt.armorBreakUntil = Math.max(uTgt.armorBreakUntil || 0, state.simTimeSec + ult.armorBreakSec);
                    }
                }
                if (!player.dead && ult.auraSec > 0) {
                    state.synergy.auraUntil = Math.max(state.synergy.auraUntil || 0, state.simTimeSec + ult.auraSec);
                    state.synergy.auraDmgBonus = ult.auraDmgBonus || 0;
                    state.synergy.auraDrBonus = ult.auraDrBonus || 0;
                }

                // 全體存活同行同伴同步發動連攜合擊（主角若已被反死或目標已死則不發動，且不對屍體射光束）
                var allyOrigins = [];
                var totalAllyDmg = 0;
                for (var uci = 0; uci < state.companions.length; uci++) {
                    if (player.dead || uDead || uTgt.state === MOB_STATES.DEAD || uTgt.hp <= 0) break;
                    var uc = state.companions[uci];
                    if (!uc || uc.state === COMPANION_STATES.DOWNED || uc.hp <= 0) continue;
                    allyOrigins.push({ uid: uc.uid, name: uc.name, u: uc.u, v: uc.v });
                    var cBase = Math.max(14, Math.round(((uc.meleeDmg || 22) + (uc.extraDmg || 6) + (uc.weaponMax || uc.wpnDmgL || uc.wpnDmgS || 14)) * (ult.allyMult || 1.9)));
                    var isCompMagic = uc.attackKind === 'mage' || uc.cls === 'mage' || uc.cls === 'illusion';
                    emit({
                        type: 'companion_attack',
                        compUid: uc.uid,
                        compName: uc.name,
                        mobUid: uTgt.uid,
                        u: uc.u, v: uc.v, tu: uTgt.u, tv: uTgt.v,
                        dmg: cBase,
                        hit: true,
                        rally: true,
                        ranged: !isCompMagic,
                        magic: isCompMagic
                    });
                    var hpBeforeC = uTgt.hp;
                    uDead = damageMob(uTgt, cBase, {
                        sourceUid: uc.uid,
                        hit: true,
                        heavy: true,
                        crit: true,
                        melee: false,
                        ranged: !isCompMagic,
                        magic: isCompMagic,
                        noReflect: false,
                        ele: ult.ele,
                        dmgCat: 'ult',
                        partDmgMult: ult.partMult,
                        noSynergyGain: true
                    });
                    totalAllyDmg += Math.max(0, hpBeforeC - uTgt.hp);
                }

                var partAfter = (uTgt.partBreak && uTgt.partBreak.dmg) || 0;
                var partBrokenNow = !partBrokenBefore && !!(uTgt.partBreak && uTgt.partBreak.broken);
                emit({
                    type: 'synergy_ultimate_cast',
                    cls: ult.cls,
                    ultId: ult.id,
                    ultName: ult.name,
                    shortLabel: ult.shortLabel,
                    color: ult.color,
                    hex: ult.hex,
                    hits: uHits,
                    totalPlayerDmg: totalPlayerDmg,
                    allyCount: allyOrigins.length,
                    totalAllyDmg: totalAllyDmg,
                    allyOrigins: allyOrigins,
                    partDmgAdded: Math.max(0, partAfter - partBefore),
                    partBroken: partBrokenNow,
                    interrupted: ultInterrupted,
                    targetUid: uTgt.uid,
                    targetName: uTgt.name,
                    u: player.u, v: player.v,
                    tu: uTgt.u, tv: uTgt.v
                });
                return {
                    ok: true,
                    ultId: ult.id,
                    ultName: ult.name,
                    targetUid: uTgt.uid,
                    totalPlayerDmg: totalPlayerDmg,
                    allyCount: allyOrigins.length,
                    totalAllyDmg: totalAllyDmg,
                    partDmgAdded: Math.max(0, partAfter - partBefore),
                    partBroken: partBrokenNow,
                    interrupted: ultInterrupted
                };
            }

            if (cmd.type === 'set_tactic') {
                return setTacticMode(cmd.mode, { manual: cmd.manual });
            }
            if (cmd.type === 'cycle_tactic') {
                return setTacticMode(null, { manual: cmd.manual !== false });
            }
            if (cmd.type === 'set_tactic_profile') {
                return applyTacticProfile(cmd.profile);
            }
            if (cmd.type === 'clear_manual_tactic') {
                state.manualTacticOverride = false;
                return { ok: true, manualTacticOverride: false };
            }

            if (cmd.type === 'cycle_aura_skill') {
                var slot7 = hotbarSkills[6];
                if (!slot7 || !Array.isArray(slot7.cycleGroup) || slot7.cycleGroup.length <= 1) {
                    return { ok: false, reason: 'no_cycle_group' };
                }
                auraCycleIndex = (auraCycleIndex + 1) % slot7.cycleGroup.length;
                var nextId = slot7.cycleGroup[auraCycleIndex];
                var nextDef = SKILL_DEFS[nextId];
                if (!nextDef) return { ok: false, reason: 'unknown_skill' };
                var nextSlotObj = Object.assign({}, nextDef, {
                    slot: 7,
                    keyLabel: '7',
                    cycleGroup: slot7.cycleGroup.slice()
                });
                hotbarSkills[6] = nextSlotObj;
                return { ok: true, slot: 7, skill: nextSlotObj, auraIndex: auraCycleIndex };
            }

            if (cmd.type === 'use_hotbar') {
                var sk = hotbarSkills.find(function (s) {
                    if (cmd.slot != null && s.slot === cmd.slot) return true;
                    if (cmd.skillId && s.id === cmd.skillId) return true;
                    return false;
                });
                if (!sk && cmd.skillId && SKILL_DEFS[cmd.skillId]) {
                    sk = SKILL_DEFS[cmd.skillId];
                }
                if (!sk) return { ok: false, reason: 'unknown_skill' };

                if (sk.type === 'toggle_attack') {
                    // P1-4 修正：移除會繞過暈眩的立即出刀（交由主迴圈安全判定）；
                    // 目標正在反傷架勢／血壁期間按 1 可立即停手，一般戰鬥按 1 則確保鎖定並持續普攻
                    var atkTgt = findMob(state.targetMobUid);
                    var targetReflecting = !!(atkTgt && atkTgt.state !== MOB_STATES.DEAD && ((atkTgt.guardUntil > state.simTimeSec) || !!atkTgt.reflectWall));
                    if (cmd.stop === true || (state.autoAttack && targetReflecting)) {
                        state.autoAttack = false;
                        state.pendingSkillSlot = null;
                        state.path = [];
                        return { ok: true, type: sk.type, autoAttack: false, stoppedForReflect: targetReflecting };
                    }
                    state.autoAttack = true;
                    resumeEngage();
                    if (!atkTgt || atkTgt.state === MOB_STATES.DEAD) {
                        var bestNear = null;
                        var bestNearD = Infinity;
                        for (var ai = 0; ai < state.mobs.length; ai++) {
                            var am = state.mobs[ai];
                            if (!am || am.state === MOB_STATES.DEAD) continue;
                            var ad = dist2D(player.u, player.v, am.u, am.v);
                            if (ad < bestNearD) { bestNearD = ad; bestNear = am; }
                        }
                        if (bestNear) state.targetMobUid = bestNear.uid;
                    }
                    return { ok: true, type: sk.type, autoAttack: state.autoAttack };
                }
                if (sk.type === 'toggle_auto') {
                    state.autoCombat = !state.autoCombat;
                    resumeEngage();
                    return { ok: true, type: sk.type, autoCombat: state.autoCombat };
                }

                if (isPlayerStunned() && sk.type !== 'potion') return { ok: false, reason: 'stunned' };
                if (isAbsBarrierOn() && sk.type !== 'potion' && sk.type !== 'recall') return { ok: false, reason: 'abs_barrier' };
                if (isPlayerSilenced() && sk.mp > 0) return { ok: false, reason: 'silenced' };
                if (sk.type === 'potion' && isOathPotionSpent()) return { ok: false, reason: 'oath_potion_limit' };
                var cdLeft = player.skillCds[sk.id] || 0;
                if (cdLeft > 0) return { ok: false, reason: 'cooldown', cdLeft: +cdLeft.toFixed(2) };
                if (player.mp < sk.mp) return { ok: false, reason: 'insufficient_mp' };

                if (sk.type === 'potion') {
                    if (!player.unlimitedPracticePot && (!Number.isFinite(player.potions) || player.potions <= 0)) return { ok: false, reason: 'no_potions' };
                    if (!player.unlimitedPracticePot) player.potions -= 1;
                    if (state.bossHall.potionLimit > 0) state.bossHall.potionsUsed += 1;
                    var frosted = state.bossHall.permaFrost || player.potFrostUntil > state.simTimeSec;
                    var potAmt = player.potHealAmount || sk.healAmount;
                    if (frosted) potAmt = Math.max(1, Math.floor(potAmt * POT_FROST_HEAL_MULT));
                    var potCd = player.potCdSec || sk.cdSec;
                    var potLabel = player.potName || sk.name;
                    var healPot = Math.min(player.mhp - player.hp, potAmt);
                    player.hp += healPot;
                    player.skillCds[sk.id] = potCd;
                    state.pendingSkillSlot = null;
                    emit({ type: 'player_heal', amount: healPot, source: potLabel, frosted: frosted, u: player.u, v: player.v });
                    emit({ type: 'player_potion_used', potId: player.potId || 'potion_heal', remaining: player.potions, unlimited: !!player.unlimitedPracticePot });
                    return { ok: true, heal: healPot, potions: player.potions };
                }

                if (sk.type === 'recall') {
                    player.skillCds[sk.id] = sk.cdSec;
                    recallToSafeZone('scroll');
                    return { ok: true };
                }

                if (sk.type === 'heal') {
                    player.mp -= sk.mp;
                    player.skillCds[sk.id] = skillCdSec(sk);
                    state.pendingSkillSlot = null;
                    var count = Math.max(1, sk.baseDice + classicHealMagicBonus(player.int));
                    var rawHeal = Math.max(1, Math.floor(rollDice(rng, count, sk.sides) * 2 * sk.mult));
                    var actualHeal = Math.min(player.mhp - player.hp, rawHeal);
                    player.hp += actualHeal;
                    emit({ type: 'player_heal', amount: rawHeal, source: sk.name, u: player.u, v: player.v });
                    return { ok: true, heal: rawHeal };
                }

                if (sk.type === 'self_buff' || sk.type === 'speed_potion') {
                    player.mp -= sk.mp;
                    player.skillCds[sk.id] = skillCdSec(sk);
                    state.pendingSkillSlot = null;
                    var dur = sk.durSec || 30;
                    player.buffs[sk.id] = {
                        id: sk.id,
                        name: sk.name,
                        shortLabel: sk.shortLabel || sk.name,
                        icon: sk.icon,
                        remainingSec: dur,
                        totalSec: dur,
                        meleeHit: sk.meleeHit || 0,
                        extraDmg: sk.extraDmg || 0,
                        acDelta: sk.acDelta || 0,
                        drDelta: sk.drDelta || 0,
                        braveProcChance: sk.braveProcChance || 0,
                        braveMult: sk.braveMult || 1,
                        doubleChance: sk.doubleChance || 0,
                        speedMult: sk.speedMult || 1,
                        atkIntervalMult: sk.atkIntervalMult || 1,
                        extraMpRegen: sk.extraMpRegen || 0
                    };
                    var isTeamShared = sk.id === 'sk_royal_burnweapon' || sk.id === 'sk_royal_shield' || sk.id === 'sk_royal_bravewill' || sk.id === 'sk_illu_avatar' || sk.id === 'sk_illu_ogre';
                    emit({
                        type: 'buff_applied',
                        skillId: sk.id,
                        skillName: sk.name,
                        fxId: sk.fxId || (sk.type === 'speed_potion' ? 'fx_haste' : 'fx_shield_buff'),
                        teamShared: isTeamShared,
                        durSec: dur,
                        u: player.u,
                        v: player.v
                    });
                    return { ok: true, buffId: sk.id, buffName: sk.name, durSec: dur, teamShared: isTeamShared };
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
                if (dist2D(player.u, player.v, tgt.u, tgt.v) > reachTo(tgt, sk.range)) {
                    if (cmd.smartApproach && map && iso) {
                        state.pendingSkillSlot = sk.slot;
                        state.manualMoveVec = null;
                        resumeEngage();
                        var sr = iso.findPath(map, player.u, player.v, Math.floor(tgt.u), Math.floor(tgt.v));
                        state.path = sr.path || [];
                        return { ok: true, queued: true, movingToCast: true, target: tgt.uid, skillName: sk.name };
                    }
                    return { ok: false, reason: 'out_of_range' };
                }

                state.pendingSkillSlot = null;
                state.holdChase = false;
                player.mp -= sk.mp;
                player.skillCds[sk.id] = skillCdSec(sk);
                if (iso && iso.gridVecToDir8) {
                    player.dir8 = iso.gridVecToDir8(tgt.u - player.u, tgt.v - player.v);
                }

                // 斷招只在詠唱期間成立；王沒在詠唱時不會被白暈，一般小怪維持原本可暈
                function tryInterruptMob(targetMob) {
                    if (!sk.interruptBoss || !targetMob || targetMob.state === MOB_STATES.DEAD) return false;
                    var stunDur = sk.stunSec || 2.0;
                    var cast = targetMob.castState;
                    if (!cast || !(cast.duration > 0)) {
                        if (targetMob.role !== 'boss' && !sk.interruptOnlyOnCast) targetMob.stunUntil = state.simTimeSec + stunDur;
                        return false;
                    }
                    targetMob.stunUntil = state.simTimeSec + stunDur;
                    targetMob.castState = null;
                    var stagger = targetMob.role === 'boss' ? BOSS_STAGGER_SEC + state.bossHall.rushMods.staggerBonusSec : 0;
                    if (stagger > 0) targetMob.staggerUntil = state.simTimeSec + stagger;
                    state.bossPerf.interrupts += 1;
                    addSynergyEnergy(25);
                    emit({
                        type: 'boss_cast_interrupted',
                        sourceUid: 'player',
                        mobUid: targetMob.uid,
                        mobName: targetMob.name,
                        skillName: sk.name,
                        skn: cast.skn,
                        castKind: cast.castKind || null,
                        u: targetMob.u,
                        v: targetMob.v,
                        castU: cast.castU,
                        castV: cast.castV,
                        stunSec: stunDur,
                        staggerSec: stagger,
                        staggerMult: stagger > 0 ? BOSS_STAGGER_DMG_MULT + state.bossHall.rushMods.staggerMultBonus : 1
                    });
                    return true;
                }

                // 玩家法術：與法師同伴同一套公式（對齊原版：magicDmg 加一次進基底骰值，不併入 itemSp，並吃王族戰歌）
                function rollPlayerMagic(targetMob) {
                    var rbPM = getActiveRoyalBannerBonus();
                    var coef = magicDamageCoef(player.int, player.itemSp || 0, 0, sk.tier);
                    var crit = rng() * 100 < (player.magicCrit || 0) + state.bossHall.rushMods.critBonus;
                    var critMult = crit ? (1 + (player.magicCritDmg || 50) / 100) : 1;
                    var raw = (rollDice(rng, sk.baseDice[0], sk.baseDice[1]) + (sk.dmgBase || 0) + Math.max(0, Number(player.magicDmg) || 0) + rbPM.dmg) * coef * critMult;
                    return {
                        crit: crit,
                        dmg: Math.max(1, Math.floor(raw * mrMult(targetMob.mr || 0) * (player.wpnEnMult || 1) * (player.finalDmgMult || 1)))
                    };
                }

                if (sk.type === 'debuff') {
                    tgt.preciseUntil = state.simTimeSec + sk.durSec;
                    tgt.preciseAmp = sk.dmgAmp;
                    emit({ type: 'skill_cast', skillId: sk.id, skillName: sk.name, u: player.u, v: player.v, tu: tgt.u, tv: tgt.v, ele: 'precise' });
                    return { ok: true, target: tgt.uid };
                }

                if (sk.type === 'class_atk') {
                    // 倍率約等於 1.6 秒普攻揮擊量；多段技平均拆到每段，但每段至少是一次完整揮擊
                    var hitsC = Math.max(1, Math.floor(sk.hits || 1));
                    var totalMult = Math.max(sk.mult || 1.8, Math.min(CLASS_ATK_MAX_MULT, CLASS_ATK_EQUIV_SEC / getPlayerAttackIntervalSec()));
                    var hitMult = Math.max(1, totalMult / hitsC);
                    var hitBonus = Math.round((sk.bonusDmg || 0) / hitsC);
                    emit({ type: 'skill_cast', skillId: sk.id, skillName: sk.name, fxId: sk.fxId || 'fx_call_ally', hits: hitsC, u: player.u, v: player.v, tu: tgt.u, tv: tgt.v, ele: sk.ele || 'holy' });
                    var interrupted = tryInterruptMob(tgt);
                    var rallyCount = 0;
                    if (sk.id === 'sk_royal_callally' && state.companions.length > 0 && !isScatterActive()) { // 散開躲圈中不把人拉回來合擊
                        var activeComps = [];
                        for (var rci = 0; rci < state.companions.length; rci++) {
                            var rc = state.companions[rci];
                            if (rc.state !== COMPANION_STATES.DOWNED && dist2D(rc.u, rc.v, tgt.u, tgt.v) <= 10.5) {
                                activeComps.push(rc);
                            }
                        }
                        if (activeComps.length > 0) {
                            emit({
                                type: 'companion_rally',
                                leaderName: player.name || '王族',
                                targetMobUid: tgt.uid,
                                mobName: tgt.name,
                                u: player.u,
                                v: player.v,
                                tu: tgt.u,
                                tv: tgt.v,
                                count: activeComps.length
                            });
                            for (var ri = 0; ri < activeComps.length; ri++) {
                                if (tgt.state === MOB_STATES.DEAD) break;
                                var rComp = activeComps[ri];
                                // 近戰同伴距離較遠時向前跨步突擊至戰線，確保視覺不隔空揮刀
                                if (rComp.atkRange < 2.5 && dist2D(rComp.u, rComp.v, tgt.u, tgt.v) > reachTo(tgt, 2.0)) {
                                    var dash = getSiegeSpot(rComp, tgt);
                                    rComp.u = dash.u;
                                    rComp.v = dash.v;
                                    rComp.prevU = dash.u;
                                    rComp.prevV = dash.v;
                                }
                                executeCompanionStrike(rComp, tgt, true);
                                rallyCount++;
                            }
                        }
                    }
                    var totalClassDmg = 0;
                    for (var ch = 0; ch < hitsC; ch++) {
                        if (tgt.state === MOB_STATES.DEAD || player.dead) break;
                        var swing = computePhysicalHit(rng, getPlayerAttacker(), tgt);
                        // 未命中仍算擦傷，大招不會整發揮空
                        var swingDmg = swing.hit
                            ? Math.max(1, Math.floor(swing.dmg * hitMult + hitBonus))
                            : Math.max(4, Math.floor((player.meleeDmg || 8) * 0.45));
                        totalClassDmg += swingDmg;
                        damageMob(tgt, swingDmg, {
                            hit: true, heavy: swing.heavy, crit: swing.crit, graze: !swing.hit || swing.graze,
                            ele: sk.ele || 'holy', melee: !player.isRanged, ranged: player.isRanged,
                            hits: hitsC, hitIndex: ch, skillId: sk.id
                        });
                    }
                    return { ok: true, dmg: totalClassDmg, hits: hitsC, target: tgt.uid, interrupted: interrupted, rallyCount: rallyCount };
                }

                if (sk.type === 'multi_ranged') {
                    var hitsN = sk.hits || 3;
                    var totalRanged = 0;
                    emit({ type: 'skill_cast', skillId: sk.id, skillName: sk.name, hits: hitsN, u: player.u, v: player.v, tu: tgt.u, tv: tgt.v, ele: 'arrow' });
                    var intRanged = tryInterruptMob(tgt);
                    for (var rh = 0; rh < hitsN; rh++) {
                        if (tgt.state === MOB_STATES.DEAD || player.dead) break;
                        var shot = computePhysicalHit(rng, getPlayerAttacker(), tgt);
                        var arrowDmg = shot.hit ? Math.max(4, Math.floor(shot.dmg * 0.95)) : Math.max(2, Math.floor((player.meleeDmg || 8) * 0.45));
                        totalRanged += arrowDmg;
                        damageMob(tgt, arrowDmg, { hit: true, crit: shot.crit, ele: 'arrow', ranged: true, hits: hitsN, hitIndex: rh, skillId: sk.id });
                    }
                    return { ok: true, dmg: totalRanged, hits: hitsN, target: tgt.uid, interrupted: intRanged };
                }

                if (sk.type === 'magic_single') {
                    var magS = rollPlayerMagic(tgt);
                    emit({ type: 'skill_cast', skillId: sk.id, skillName: sk.name, fxId: sk.fxId, u: player.u, v: player.v, tu: tgt.u, tv: tgt.v, ele: sk.ele || 'magic' });
                    var intMagic = tryInterruptMob(tgt);
                    damageMob(tgt, magS.dmg, { hit: true, crit: magS.crit, ele: sk.ele || 'magic', magic: true, dmgCat: 'skill' });
                    return { ok: true, dmg: magS.dmg, target: tgt.uid, interrupted: intMagic };
                }

                if (sk.type === 'magic_aoe') {
                    emit({ type: 'skill_cast', skillId: sk.id, skillName: sk.name, u: player.u, v: player.v, tu: tgt.u, tv: tgt.v, radius: sk.radius, ele: 'fire' });
                    var intAoe = tryInterruptMob(tgt);
                    var hits = 0;
                    for (var mi = 0; mi < state.mobs.length; mi++) {
                        var m2 = state.mobs[mi];
                        if (m2.state === MOB_STATES.DEAD) continue;
                        if (dist2D(tgt.u, tgt.v, m2.u, m2.v) <= sk.radius) {
                            var magA = rollPlayerMagic(m2);
                            damageMob(m2, magA.dmg, { hit: true, crit: magA.crit, ele: 'fire', magic: true, dmgCat: 'skill' });
                            hits++;
                        }
                    }
                    return { ok: true, hits: hits, target: tgt.uid, interrupted: intAoe };
                }
            }

            return { ok: false, reason: 'unhandled_command' };
        }

        function findNearestAliveMob(maxDist) {
            var best = null;
            var bestD = Infinity;
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m.state === MOB_STATES.DEAD) continue;
                var d = dist2D(player.u, player.v, m.u, m.v);
                if (d < bestD && d < reachTo(m, maxDist || Infinity)) {
                    bestD = d;
                    best = m;
                }
            }
            return best;
        }

        // 守城：攻城砲每發約打掉守護塔 800 血，優先處理；正在蓄力的最優先
        function findSiegeThreat(chargingOnly) {
            var best = null;
            var bestS = Infinity;
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m.siegeRole !== 'artillery' || m.state === MOB_STATES.DEAD || m.invulnerable) continue;
                if (chargingOnly && !m.artilleryCast) continue;
                var d = dist2D(player.u, player.v, m.u, m.v);
                if (d > 18) continue;
                var s = d - (m.artilleryCast ? 100 : 0);
                if (s < bestS) { bestS = s; best = m; }
            }
            return best;
        }

        function isPlayerStunned() {
            return !player.dead && player.stunUntil > state.simTimeSec;
        }

        function isPlayerSilenced() {
            return !player.dead && player.silenceUntil > state.simTimeSec;
        }

        // 沉默與灼燒／劇毒：玩家與同伴共用同一組欄位
        function clearAilments(ent) {
            ent.silenceUntil = 0;
            DOT_KINDS.forEach(function (kind) { ent[DOT_DEFS[kind].untilKey] = 0; });
        }

        function copyAilments(from, to) {
            to.silenceUntil = from.silenceUntil || 0;
            DOT_KINDS.forEach(function (kind) {
                var def = DOT_DEFS[kind];
                [def.untilKey, def.dmgKey, def.nextKey, def.sourceKey].forEach(function (k) { to[k] = from[k]; });
            });
        }

        function emitAilment(ent, status, sec, mob, skn) {
            var isP = ent === player;
            emit({ type: isP ? 'player_status_applied' : 'companion_status_applied', status: status, durSec: sec, compUid: isP ? null : ent.uid, name: ent.name, mobName: mob.name, skn: skn, u: ent.u, v: ent.v });
        }

        function silencePartyMember(ent, sec, mob, skn) {
            ent.silenceUntil = Math.max(ent.silenceUntil || 0, state.simTimeSec + sec);
            if (ent === player) state.pendingSkillSlot = null;
            emitAilment(ent, 'silence', sec, mob, skn);
        }

        // 重複命中只刷新持續時間、不疊層，也不打亂原本的跳傷節奏
        function applyDot(ent, kind, mob, skn) {
            var def = DOT_DEFS[kind];
            var now = state.simTimeSec;
            var resPct = effResistPct((kind === 'burn' ? ent.resFire : ent.resNone) || 0);
            var raw = rollBossCastDmg(mob, def.dmgPct) * Math.max(0.25, 1 - resPct / 100);
            if (kind === 'poison') raw *= mrMult(ent.mr || 0);
            var reduce = ent.dmgReduceMult > 0 ? ent.dmgReduceMult : 1;
            // 減傷最多抵掉 75%，高減傷角色仍要在意站位
            var tickDmg = Math.max(1, Math.round(Math.max(raw * 0.25, raw - (ent.dr || 0)) * reduce));
            var active = ent[def.untilKey] > now;
            ent[def.dmgKey] = active ? Math.max(ent[def.dmgKey] || 0, tickDmg) : tickDmg;
            if (!active) ent[def.nextKey] = now + def.tickSec;
            ent[def.untilKey] = now + def.durSec;
            ent[def.sourceKey] = mob.name;
            emitAilment(ent, kind, def.durSec, mob, skn);
        }

        function stepAilments(ent) {
            var isP = ent === player;
            var now = state.simTimeSec + 1e-6;
            if (isP ? player.dead : ent.state === COMPANION_STATES.DOWNED) return;
            if (isInSafeZone(ent.u, ent.v)) { clearAilments(ent); return; }
            for (var i = 0; i < DOT_KINDS.length; i++) {
                var kind = DOT_KINDS[i];
                var def = DOT_DEFS[kind];
                if (!(ent[def.untilKey] > 0)) continue;
                if (now >= ent[def.nextKey] && ent[def.nextKey] <= ent[def.untilKey] + 1e-6) {
                    ent[def.nextKey] += def.tickSec;
                    var src = { name: ent[def.sourceKey] };
                    if (isP) damagePlayer(ent[def.dmgKey], src, kind);
                    else damageCompanion(ent, ent[def.dmgKey], src);
                    if (isP ? player.dead : ent.state === COMPANION_STATES.DOWNED) return;
                }
                if (now >= ent[def.untilKey]) {
                    ent[def.untilKey] = 0;
                    if (isP) emit({ type: 'player_status_expired', status: kind, u: ent.u, v: ent.v });
                }
            }
            if (ent.silenceUntil > 0 && now >= ent.silenceUntil) {
                ent.silenceUntil = 0;
                if (isP) emit({ type: 'player_status_expired', status: 'silence', u: ent.u, v: ent.v });
            }
        }

        // 讓玩家或同伴暈眩／麻痺（取較長者，不疊加）
        function stunPartyMember(ent, isPlayerEnt, sec, kind, mob) {
            if (!ent || !(sec > 0)) return;
            var until = state.simTimeSec + sec;
            if ((ent.stunUntil || 0) >= until) return;
            ent.stunUntil = until;
            if (isPlayerEnt) {
                state.pendingSkillSlot = null;
                player.moving = false;
            } else {
                ent.moving = false;
            }
            emit({
                type: 'party_stunned',
                targetType: isPlayerEnt ? 'player' : 'companion',
                compUid: isPlayerEnt ? null : ent.uid,
                name: isPlayerEnt ? (player.name || '主角') : ent.name,
                kind: kind || 'stun',
                sec: sec,
                mobName: mob ? mob.name : '',
                u: ent.u,
                v: ent.v
            });
        }

        function hasAlivePhantoms() {
            for (var i = 0; i < state.mobs.length; i++) {
                var pm = state.mobs[i];
                if (pm && pm.isPhantom && pm.state !== MOB_STATES.DEAD) return true;
            }
            return false;
        }

        // v4.10.0 10 王表驅動 AI、召喚物、相消術與血壁策略委託給 rpg/rpg-boss-ai.js（Node 下自動 require 保 100% 測試相容）
        var bossAiApi = (root && root.MOD_RPG_BOSS_AI)
            || (typeof require === 'function' ? require('./rpg-boss-ai.js') : null);
        if (!bossAiApi || typeof bossAiApi.createBossAi !== 'function') {
            throw new Error('[rpg-combat] MOD_RPG_BOSS_AI (rpg/rpg-boss-ai.js) is required');
        }
        var bossAi = bossAiApi.createBossAi({
            state: state,
            player: player,
            getMap: function () { return map; },
            iso: iso,
            rng: function () { return rng(); },
            emit: emit,
            createMobInstance: createMobInstance,
            canWalkPoint: canWalkPoint,
            dist2D: dist2D,
            rollRange: rollRange,
            isInSafeZone: isInSafeZone,
            isPartBroken: isPartBroken,
            partCastDmgMult: partCastDmgMult,
            pickRandomPartyTarget: pickRandomPartyTarget,
            isAbsBarrierOn: isAbsBarrierOn,
            getActiveShield: getActiveShield,
            endTacticalShield: endTacticalShield,
            wallReflectRatio: wallReflectRatio,
            getBossHallApi: function () { return bossHallApi; },
            CONSTS: {
                MOB_STATES: MOB_STATES,
                COMPANION_STATES: COMPANION_STATES,
                TACTICAL_SHIELDS: TACTICAL_SHIELDS,
                BOSS_CAST_BASE_DMG: BOSS_CAST_BASE_DMG,
                HEROIC_CAST_MULT: HEROIC_CAST_MULT,
                OATH_MIN_CAST_SEC: OATH_MIN_CAST_SEC,
                MASS_CANCEL_BOSSES: MASS_CANCEL_BOSSES,
                MASS_CANCEL_NAME: MASS_CANCEL_NAME,
                MASS_CANCEL_HP_PCT: MASS_CANCEL_HP_PCT,
                MASS_CANCEL_CAST_SEC: MASS_CANCEL_CAST_SEC,
                MASS_CANCEL_RADIUS: MASS_CANCEL_RADIUS,
                MASS_CANCEL_CD_MIN: MASS_CANCEL_CD_MIN,
                MASS_CANCEL_CD_MAX: MASS_CANCEL_CD_MAX,
                ROYAL_AURA_IDS: ROYAL_AURA_IDS,
                ELDER_CHANNEL_RADIUS: ELDER_CHANNEL_RADIUS,
                ELDER_CHANNEL_DMG_MULT: ELDER_CHANNEL_DMG_MULT,
                ELDER_PHANTOM_CAST_CD: ELDER_PHANTOM_CAST_CD,
                ELDER_PHANTOM_NAME: ELDER_PHANTOM_NAME,
                ELDER_BROKEN_CHANNEL_EXTRA_SEC: ELDER_BROKEN_CHANNEL_EXTRA_SEC,
                KURT_BASH_RANGE: KURT_BASH_RANGE,
                KURT_BASH_RADIUS: KURT_BASH_RADIUS,
                KURT_BASH_STUN_SEC: KURT_BASH_STUN_SEC,
                KURT_BASH_DMG_MULT: KURT_BASH_DMG_MULT,
                KURT_STANCE_SEC: KURT_STANCE_SEC,
                KURT_JUDGMENT_RADIUS: KURT_JUDGMENT_RADIUS,
                KURT_JUDGMENT_FOLLOW_SEC: KURT_JUDGMENT_FOLLOW_SEC,
                KURT_JUDGMENT_DUR: KURT_JUDGMENT_DUR,
                KURT_JUDGMENT_DMG_MULT: KURT_JUDGMENT_DMG_MULT,
                KURT_JUDGMENT_PARALYZE_SEC: KURT_JUDGMENT_PARALYZE_SEC,
                DK_BROKEN_QUAKE_RADIUS_MULT: DK_BROKEN_QUAKE_RADIUS_MULT,
                BAPHOMET_BROKEN_RADIUS_MULT: BAPHOMET_BROKEN_RADIUS_MULT,
                GILTAS_MOB_ID: GILTAS_MOB_ID,
                GILTAS_MASS_CANCEL_HP_PCT: GILTAS_MASS_CANCEL_HP_PCT,
                GILTAS_WALL_CAST_SEC: GILTAS_WALL_CAST_SEC,
                GILTAS_WALL_SEC: GILTAS_WALL_SEC,
                GILTAS_BROKEN_WALL_SEC: GILTAS_BROKEN_WALL_SEC,
                GILTAS_WALL_MIN_GAP_SEC: GILTAS_WALL_MIN_GAP_SEC,
                GILTAS_WALL_RADIUS: GILTAS_WALL_RADIUS,
                GILTAS_WALL_KINDS: GILTAS_WALL_KINDS,
                GILTAS_WALL_LABELS: GILTAS_WALL_LABELS,
                GILTAS_METEOR_RADIUS: GILTAS_METEOR_RADIUS,
                GILTAS_METEOR_CAST_SEC: GILTAS_METEOR_CAST_SEC,
                GILTAS_SAND_RADIUS: GILTAS_SAND_RADIUS,
                GILTAS_SAND_CAST_SEC: GILTAS_SAND_CAST_SEC,
                GILTAS_SAND_DMG_MULT: GILTAS_SAND_DMG_MULT,
                GILTAS_SILENCE_SEC: GILTAS_SILENCE_SEC,
                GILTAS_POISON_RADIUS: GILTAS_POISON_RADIUS,
                GILTAS_POISON_CAST_SEC: GILTAS_POISON_CAST_SEC,
                GILTAS_POISON_DMG_MULT: GILTAS_POISON_DMG_MULT,
                GILTAS_CYCLE: GILTAS_CYCLE,
                GILTAS_CYCLE_ENRAGED: GILTAS_CYCLE_ENRAGED,
                ANTARAS_MOB_ID: ANTARAS_MOB_ID,
                ANTARAS_RING_INNER_RADIUS: ANTARAS_RING_INNER_RADIUS,
                ANTARAS_RING_OUTER_RADIUS: ANTARAS_RING_OUTER_RADIUS,
                ANTARAS_RING_BROKEN_OUTER_RADIUS: ANTARAS_RING_BROKEN_OUTER_RADIUS,
                ANTARAS_RING_CAST_SEC: ANTARAS_RING_CAST_SEC,
                ANTARAS_RING_DMG_MULT: ANTARAS_RING_DMG_MULT,
                ANTARAS_QUAKE_RADIUS: ANTARAS_QUAKE_RADIUS,
                ANTARAS_QUAKE_CAST_SEC: ANTARAS_QUAKE_CAST_SEC,
                ANTARAS_TOXIC_RADIUS: ANTARAS_TOXIC_RADIUS,
                ANTARAS_TOXIC_CAST_SEC: ANTARAS_TOXIC_CAST_SEC,
                ANTARAS_TOXIC_HEROIC_CAST_SEC: ANTARAS_TOXIC_HEROIC_CAST_SEC,
                ANTARAS_CYCLE: ANTARAS_CYCLE,
                ANTARAS_CYCLE_ENRAGED: ANTARAS_CYCLE_ENRAGED,
                FAFURION_MOB_ID: FAFURION_MOB_ID,
                FAFURION_ORB_NAME: FAFURION_ORB_NAME,
                FAFURION_ORB_HEAL_INTERVAL_SEC: FAFURION_ORB_HEAL_INTERVAL_SEC,
                FAFURION_BREATH_RADIUS: FAFURION_BREATH_RADIUS,
                FAFURION_BREATH_HALF_ANGLE_RAD: FAFURION_BREATH_HALF_ANGLE_RAD,
                FAFURION_BREATH_BROKEN_HALF_ANGLE_RAD: FAFURION_BREATH_BROKEN_HALF_ANGLE_RAD,
                FAFURION_BREATH_CAST_SEC: FAFURION_BREATH_CAST_SEC,
                FAFURION_BREATH_DMG_MULT: FAFURION_BREATH_DMG_MULT,
                FAFURION_CANNON_RADIUS: FAFURION_CANNON_RADIUS,
                FAFURION_CANNON_CAST_SEC: FAFURION_CANNON_CAST_SEC,
                FAFURION_FISSURE_RADIUS: FAFURION_FISSURE_RADIUS,
                FAFURION_FISSURE_CAST_SEC: FAFURION_FISSURE_CAST_SEC,
                FAFURION_FISSURE_HEROIC_CAST_SEC: FAFURION_FISSURE_HEROIC_CAST_SEC,
                FAFURION_FISSURE_STUN_SEC: FAFURION_FISSURE_STUN_SEC,
                FAFURION_CYCLE: FAFURION_CYCLE,
                FAFURION_CYCLE_ENRAGED: FAFURION_CYCLE_ENRAGED,
                LINDVIOR_MOB_ID: LINDVIOR_MOB_ID,
                LINDVIOR_STORM_RADIUS: LINDVIOR_STORM_RADIUS,
                LINDVIOR_STORM_CAST_SEC: LINDVIOR_STORM_CAST_SEC,
                LINDVIOR_DIVE_RADIUS: LINDVIOR_DIVE_RADIUS,
                LINDVIOR_DIVE_CAST_SEC: LINDVIOR_DIVE_CAST_SEC,
                LINDVIOR_DIVE_FOLLOW_SEC: LINDVIOR_DIVE_FOLLOW_SEC,
                LINDVIOR_DIVE_STUN_SEC: LINDVIOR_DIVE_STUN_SEC,
                LINDVIOR_SEAL_RADIUS: LINDVIOR_SEAL_RADIUS,
                LINDVIOR_SEAL_CAST_SEC: LINDVIOR_SEAL_CAST_SEC,
                LINDVIOR_SEAL_HEROIC_CAST_SEC: LINDVIOR_SEAL_HEROIC_CAST_SEC,
                LINDVIOR_SEAL_SILENCE_SEC: LINDVIOR_SEAL_SILENCE_SEC,
                LINDVIOR_CYCLE: LINDVIOR_CYCLE,
                LINDVIOR_CYCLE_ENRAGED: LINDVIOR_CYCLE_ENRAGED,
                VALAKAS_MOB_ID: VALAKAS_MOB_ID,
                VALAKAS_BREATH_RADIUS: VALAKAS_BREATH_RADIUS,
                VALAKAS_BREATH_HALF_ANGLE_RAD: VALAKAS_BREATH_HALF_ANGLE_RAD,
                VALAKAS_BREATH_BROKEN_HALF_ANGLE_RAD: VALAKAS_BREATH_BROKEN_HALF_ANGLE_RAD,
                VALAKAS_BREATH_CAST_SEC: VALAKAS_BREATH_CAST_SEC,
                VALAKAS_BREATH_DMG_MULT: VALAKAS_BREATH_DMG_MULT,
                VALAKAS_METEOR_RADIUS: VALAKAS_METEOR_RADIUS,
                VALAKAS_METEOR_CAST_SEC: VALAKAS_METEOR_CAST_SEC,
                VALAKAS_FIRE_PRISON_RADIUS: VALAKAS_FIRE_PRISON_RADIUS,
                VALAKAS_FIRE_PRISON_CAST_SEC: VALAKAS_FIRE_PRISON_CAST_SEC,
                VALAKAS_FIRE_PRISON_DMG_MULT: VALAKAS_FIRE_PRISON_DMG_MULT,
                VALAKAS_ROAR_RADIUS: VALAKAS_ROAR_RADIUS,
                VALAKAS_ROAR_CAST_SEC: VALAKAS_ROAR_CAST_SEC,
                VALAKAS_ROAR_HEROIC_CAST_SEC: VALAKAS_ROAR_HEROIC_CAST_SEC,
                VALAKAS_ROAR_DMG_MULT: VALAKAS_ROAR_DMG_MULT,
                VALAKAS_ROAR_STUN_SEC: VALAKAS_ROAR_STUN_SEC,
                VALAKAS_CYCLE: VALAKAS_CYCLE,
                VALAKAS_CYCLE_ENRAGED: VALAKAS_CYCLE_ENRAGED
            }
        });
        var spawnFafurionHealOrbs = bossAi.spawnFafurionHealOrbs;
        var spawnElderPhantoms = bossAi.spawnElderPhantoms;
        var spawnBossAddGuards = bossAi.spawnBossAddGuards;
        var startPhantomCast = bossAi.startPhantomCast;
        var resolveReflectWall = bossAi.resolveReflectWall;
        var getBossReflectWall = bossAi.getBossReflectWall;
        var getAilmentSecs = bossAi.getAilmentSecs;
        var emitShieldAbsorb = bossAi.emitShieldAbsorb;
        var resolveMassCancel = bossAi.resolveMassCancel;
        var startBossCast = bossAi.startBossCast;
        var rollBossCastDmg = bossAi.rollBossCastDmg;

        function stepMobs(dtSec) {
            var playerSafe = player.dead || isInSafeZone(player.u, player.v);

            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m.hurtFlash > 0) m.hurtFlash = Math.max(0, m.hurtFlash - dtSec);
                if (m.attackCd > 0) m.attackCd = Math.max(0, m.attackCd - dtSec);
                if (m.castCd > 0) m.castCd = Math.max(0, m.castCd - dtSec);
                if (m.waveDelayTimer > 0) m.waveDelayTimer = Math.max(0, m.waveDelayTimer - dtSec);
                if (m.reflectWall && state.simTimeSec >= m.reflectWall.until) endReflectWall(m, 'expired');
                if (m.preciseUntil > 0 && state.simTimeSec >= m.preciseUntil) {
                    m.preciseUntil = 0;
                    m.preciseAmp = 0;
                }

                if (m.state === MOB_STATES.DEAD) {
                    m.respawnTimer -= dtSec;
                    if (m.respawnTimer <= 0) {
                        m.state = MOB_STATES.IDLE;
                        m.hp = m.maxHp;
                        m.massCancelReadyAt = 0;
                        applyHeroicPartyHpScale();
                        m.u = m.spawnU;
                        m.v = m.spawnV;
                        m.prevU = m.u;
                        m.prevV = m.v;
                        m.attackCd = 0.5;
                        m.castCd = m.role === 'boss' ? 2.2 : 0;
                        m.castState = null;
                        m.waveQueue = 0;
                        m.waveDelayTimer = 0;
                        m.stunUntil = 0;
                        m.staggerUntil = 0;
                        m.guardUntil = 0;
                        resetPartBreak(m);
                        m.reflectWallReadyAt = 0;
                        m.stateTimer = 1.5;
                        if (m.role === 'boss') {
                            clearSummonedAdds(m);
                            resetBossPerf();
                        }
                        emit({ type: 'mob_respawn', mobUid: m.uid, u: m.u, v: m.v });
                    }
                    continue;
                }

                if (m.isSiegeStructure || m.isWallArcher) continue;

                if (m.stunUntil > state.simTimeSec) {
                    m.castState = null;
                    m.waveQueue = 0;
                    continue;
                }

                var dToHome = dist2D(m.u, m.v, m.spawnU, m.spawnV);

                if (m.state === MOB_STATES.LEASH) {
                    m.castState = null;
                    m.waveQueue = 0;
                    endReflectWall(m, 'reset');
                    m.lastTargetType = null;
                    var arrivedHome = moveEntityToward(m, m.spawnU, m.spawnV, m.moveSpeed * 1.4, dtSec);
                    m.hp = Math.min(m.maxHp, m.hp + Math.ceil(m.maxHp * 0.2 * dtSec));
                    // 不會走路的王一脫戰就在原點，要等血補滿才算歸位，否則等於瞬間回滿
                    if (m.stationaryBoss ? m.hp >= m.maxHp : (arrivedHome || dToHome < 0.3)) {
                        m.hp = m.maxHp;
                        m.state = MOB_STATES.IDLE;
                        m.stateTimer = 1.5;
                        resetPartBreak(m);
                        if (m.role === 'boss') {
                            clearSummonedAdds(m);
                            resetBossPerf();
                        }
                    }
                    continue;
                }

                if (m.castState) {
                    var activeCastTarget = pickMobTarget(m, m.leashRange);
                    if (!activeCastTarget || (!m.isSiegeEnemy && dToHome > m.leashRange)) {
                        m.castState = null;
                        m.waveQueue = 0;
                        m.state = MOB_STATES.LEASH;
                        continue;
                    }
                    m.castState.elapsed += dtSec;
                    var fcs = m.castState;
                    if (fcs.followEnt && fcs.elapsed < fcs.followLockAt && fcs.zones && fcs.zones[0]) {
                        // 審判落雷：紅圈跟著被點名者跑，最後 0.5 秒定住
                        var fe = fcs.followEnt;
                        if (fe === player ? !player.dead : fe.state !== COMPANION_STATES.DOWNED) {
                            fcs.zones[0].u = fe.u;
                            fcs.zones[0].v = fe.v;
                            fcs.castU = fe.u;
                            fcs.castV = fe.v;
                        }
                    }
                    if (m.castState.elapsed >= m.castState.duration) {
                        var cs = m.castState;
                        m.castState = null;
                        if (cs.castKind === 'mass_cancel') {
                            resolveMassCancel(m, cs);
                            continue;
                        }
                        if (cs.castKind === 'reflect_wall') {
                            resolveReflectWall(m);
                            continue;
                        }
                        var zones = (Array.isArray(cs.zones) && cs.zones.length > 0)
                            ? cs.zones
                            : [{ u: cs.castU, v: cs.castV, radius: cs.radius, fxKey: cs.fxKey || 'fx_earthquake', colorKind: cs.colorKind || 'fire' }];
                        triggerLightningBeacons(m, cs, zones);
                        var baseCastRoll = rollBossCastDmg(m, cs.dmgMult);
                        if (cs.channel) {
                            emit({ type: 'boss_channel_released', mobUid: m.uid, mobName: m.name, skn: cs.skn, u: m.u, v: m.v, radius: cs.radius });
                        }

                        var hitZoneFor = function (eu, ev) {
                            for (var zi = 0; zi < zones.length; zi++) {
                                if (isPointInBossZone(eu, ev, zones[zi])) return zones[zi];
                            }
                            return null;
                        };

                        var playerZone = (!playerSafe) ? hitZoneFor(player.u, player.v) : null;
                        if (objectiveController && typeof objectiveController.onBossZoneCast === 'function') {
                            objectiveController.onBossZoneCast(hitZoneFor, baseCastRoll, m);
                        }
                        var totalVampDrain = 0;
                        var playerAbsorbed = !!playerZone && isAbsBarrierOn();
                        if (playerAbsorbed) emitShieldAbsorb(m, cs.skn);
                        var resolveAttrRes = function (ent, ck) {
                            if (ck === 'lightning') return effResistPct(ent.resWind || 0);
                            if (ck === 'fire') return effResistPct(ent.resFire || 0);
                            if (ck === 'water') return effResistPct(ent.resWater || 0);
                            if (ck === 'earth' || ck === 'poison' || ck === 'vamp') return effResistPct(ent.resEarth || 0);
                            return effResistPct(ent.resNone || 0);
                        };
                        if (playerZone && !playerAbsorbed) {
                            var mrMit = mrMult(player.mr || 0);
                            var attrResPct = resolveAttrRes(player, cs.colorKind);
                            var attrMit = Math.max(0.25, 1 - attrResPct / 100);
                            var drFlat = Math.floor(player.dr || 0);
                            var pReduce = (player.dmgReduceMult != null && player.dmgReduceMult > 0) ? player.dmgReduceMult : 1;
                            var castDmg = Math.max(6, Math.floor((Math.max(8, baseCastRoll * mrMit * attrMit - drFlat)) * pReduce));
                            var isHeroicCast = m.difficultyTag === 'heroic';
                            if (isHeroicCast) castDmg = Math.max(castDmg, Math.floor(player.mhp * (HEROIC_CAST_MIN_HP_PCT * (m.castFloorScale || 1)) * partCastDmgMult(m)));
                            var playerCover = findCoveringPillar(m.u, m.v, player.u, player.v);
                            if (playerCover) {
                                var preCoverDmg = castDmg;
                                castDmg = Math.max(1, Math.floor(castDmg * TERRAIN_COVER_DMG_MULT));
                                emit({
                                    type: 'terrain_cover_block',
                                    uid: 'player',
                                    targetType: 'player',
                                    pillarU: playerCover.u + 0.5,
                                    pillarV: playerCover.v + 0.5,
                                    label: playerCover.label || '掩體晶柱',
                                    savedDmg: Math.max(0, preCoverDmg - castDmg),
                                    dmgAfter: castDmg,
                                    skn: cs.skn,
                                    u: player.u,
                                    v: player.v
                                });
                            }
                            var rawCastDmg = castDmg;
                            castDmg = shieldedDmg(castDmg);
                            var hpBeforeCast = player.hp;
                            state.bossPerf.castHitsTaken += 1;
                            emit({
                                type: 'boss_cast_hit',
                                mobUid: m.uid,
                                mobName: m.name,
                                skn: cs.skn,
                                fxKey: playerZone.fxKey || cs.fxKey,
                                colorKind: cs.colorKind,
                                zones: zones,
                                u: m.u,
                                v: m.v,
                                castU: playerZone.u,
                                castV: playerZone.v,
                                radius: playerZone.radius,
                                dmg: castDmg,
                                enraged: !!cs.enraged,
                                covered: !!playerCover
                            });
                            damagePlayer(rawCastDmg, m);
                            totalVampDrain += Math.max(0, hpBeforeCast - player.hp);
                            if (isHeroicCast && !player.dead) {
                                player.potFrostUntil = state.simTimeSec + POT_FROST_SEC;
                                emit({ type: 'player_status_applied', status: 'pot_frost', durSec: POT_FROST_SEC, mobName: m.name, skn: cs.skn, u: player.u, v: player.v });
                            }
                            if (cs.stunOnHit > 0 && !playerCover) stunPartyMember(player, true, cs.stunOnHit, cs.stunKind, m);
                            if (cs.silenceOnHit > 0 && !player.dead) silencePartyMember(player, cs.silenceOnHit, m, cs.skn);
                            if (cs.dotOnHit && !player.dead) applyDot(player, cs.dotOnHit, m, cs.skn);
                        }
                        var castVictims = (playerZone && !playerAbsorbed) ? 1 : 0;

                        var dodgedUids = (!playerSafe && !playerZone && dist2D(player.u, player.v, m.u, m.v) <= 13.5) ? ['player'] : [];
                        if (dodgedUids.length > 0) state.bossPerf.dodges += 1;
                        // 紅圈同時波及圈內非陣亡同伴（平時承受 0.55x；英雄難度帶 3 名以上傭兵時 0.78x）
                        var compCastMult = (m.difficultyTag === 'heroic' && countMercs(false) >= HEROIC_SQUAD_MIN_MERCS) ? COMPANION_CAST_MULT_HEROIC_SQUAD : COMPANION_CAST_MULT;
                        for (var ci = 0; ci < state.companions.length; ci++) {
                            var comp = state.companions[ci];
                            if (comp.state === COMPANION_STATES.DOWNED || isInSafeZone(comp.u, comp.v)) continue;
                            var cZone = hitZoneFor(comp.u, comp.v);
                            if (cZone) {
                                var compMrMit = mrMult(comp.mr || 10);
                                var compDrFlat = Math.floor(comp.dr || 0);
                                var cReduce = (comp.dmgReduceMult != null && comp.dmgReduceMult > 0) ? comp.dmgReduceMult : 1;
                                var compCastDmg = Math.max(4, Math.floor(Math.max(6, baseCastRoll * compMrMit - compDrFlat) * compCastMult * cReduce));
                                var compCover = findCoveringPillar(m.u, m.v, comp.u, comp.v);
                                if (compCover) {
                                    var preCompCover = compCastDmg;
                                    compCastDmg = Math.max(1, Math.floor(compCastDmg * TERRAIN_COVER_DMG_MULT));
                                    emit({
                                        type: 'terrain_cover_block',
                                        uid: comp.uid,
                                        targetType: 'companion',
                                        pillarU: compCover.u + 0.5,
                                        pillarV: compCover.v + 0.5,
                                        label: compCover.label || '掩體晶柱',
                                        savedDmg: Math.max(0, preCompCover - compCastDmg),
                                        dmgAfter: compCastDmg,
                                        skn: cs.skn,
                                        u: comp.u,
                                        v: comp.v
                                    });
                                }
                                var compHpBeforeCast = comp.hp;
                                damageCompanion(comp, compCastDmg, m);
                                totalVampDrain += Math.max(0, compHpBeforeCast - comp.hp);
                                castVictims += 1;
                                if (cs.stunOnHit > 0 && !compCover && comp.state !== COMPANION_STATES.DOWNED) stunPartyMember(comp, false, cs.stunOnHit, cs.stunKind, m);
                                if (cs.silenceOnHit > 0 && comp.state !== COMPANION_STATES.DOWNED) silencePartyMember(comp, cs.silenceOnHit, m, cs.skn);
                                if (cs.dotOnHit && comp.state !== COMPANION_STATES.DOWNED) applyDot(comp, cs.dotOnHit, m, cs.skn);
                            } else if (dist2D(comp.u, comp.v, m.u, m.v) <= 13.5) {
                                dodgedUids.push(comp.uid);
                            }
                        }

                        if (!playerZone || dodgedUids.length > 0) {
                            if (!playerZone && !isInSafeZone(player.u, player.v) && dist2D(player.u, player.v, m.u, m.v) <= 13.5) {
                                addSynergyEnergy(14);
                            }
                            emit({
                                type: 'boss_cast_dodged',
                                mobUid: m.uid,
                                mobName: m.name,
                                skn: cs.skn,
                                fxKey: cs.fxKey,
                                colorKind: cs.colorKind,
                                zones: zones,
                                dodgedUids: dodgedUids,
                                targetedPlayer: !!cs.targetedPlayer,
                                u: m.u,
                                v: m.v,
                                castU: cs.castU,
                                castV: cs.castV,
                                radius: cs.radius,
                                enraged: !!cs.enraged
                            });
                        }

                        if (cs.skn === '審判落雷') {
                            emit({ type: 'boss_judgment_strike', mobUid: m.uid, mobName: m.name, victims: castVictims, u: cs.castU, v: cs.castV, radius: cs.radius });
                        }

                        if (cs.vampHeal && totalVampDrain > 0 && m.state !== MOB_STATES.DEAD) {
                            var vampRatio = (m.mobId === 'pride_vampire_boss' && isPartBroken(m)) ? 0.22 : 0.45;
                            var healSelf = Math.max(20, Math.round(totalVampDrain * vampRatio));
                            var oldBossHp = m.hp;
                            m.hp = Math.min(m.maxHp, m.hp + healSelf);
                            var actualHeal = Math.max(0, Math.round(m.hp - oldBossHp));
                            if (actualHeal > 0) emit({ type: 'boss_vamp_heal', mobUid: m.uid, mobName: m.name, amount: actualHeal, u: m.u, v: m.v });
                        }
                        if (playerZone) counterAttacker(m, 'cast');
                    }
                    continue;
                }

                // 死亡騎士王半血即時召喚檢核 + 黑長者三波雷霆風暴追擊
                if (m.role === 'boss' && m.mobId === 'dk' && !m.summonedAdds && m.hp <= m.maxHp * 0.5) {
                    spawnBossAddGuards(m);
                }
                if (m.role === 'boss' && m.mobId === 'elder' && !m.summonedAdds && m.hp <= m.maxHp * 0.5) {
                    spawnElderPhantoms(m);
                }
                if (m.role === 'boss' && m.mobId === FAFURION_MOB_ID && !m.summonedAdds && m.hp <= m.maxHp * 0.6) {
                    spawnFafurionHealOrbs(m);
                }
                if (m.isHealOrb) {
                    m.orbHealTimer = (m.orbHealTimer != null ? m.orbHealTimer : FAFURION_ORB_HEAL_INTERVAL_SEC) - dtSec;
                    if (m.orbHealTimer <= 0) {
                        m.orbHealTimer = FAFURION_ORB_HEAL_INTERVAL_SEC;
                        var fBoss = null;
                        for (var fbi = 0; fbi < state.mobs.length; fbi++) {
                            if (state.mobs[fbi].uid === m.orbBossUid && state.mobs[fbi].state !== MOB_STATES.DEAD) {
                                fBoss = state.mobs[fbi];
                                break;
                            }
                        }
                        if (fBoss && fBoss.hp < fBoss.maxHp) {
                            var pct = fBoss.difficultyTag === 'practice' ? 0.025 : FAFURION_ORB_HEAL_PCT;
                            var healAmt = Math.max(80, Math.round(fBoss.maxHp * pct));
                            fBoss.hp = Math.min(fBoss.maxHp, fBoss.hp + healAmt);
                            emit({
                                type: 'boss_orb_heal',
                                orbUid: m.uid,
                                orbName: m.name,
                                bossUid: fBoss.uid,
                                bossName: fBoss.name,
                                amount: healAmt,
                                fromU: m.u, fromV: m.v,
                                toU: fBoss.u, toV: fBoss.v
                            });
                        }
                    }
                    continue;
                }
                if (m.isPhantom && m.castCd <= 0 && (m.state === MOB_STATES.CHASE || m.state === MOB_STATES.ATTACK)) {
                    var phTgt = pickRandomPartyTarget(m, 8.5);
                    if (phTgt) {
                        startPhantomCast(m, phTgt);
                        continue;
                    }
                }
                if (m.role === 'boss' && m.waveQueue > 0 && m.waveDelayTimer <= 0) {
                    var wTgt = pickMobTarget(m, m.leashRange);
                    if (wTgt) {
                        m.waveQueue -= 1;
                        m.waveDelayTimer = 1.9;
                        startBossCast(m, wTgt.ent, true);
                        continue;
                    } else {
                        m.waveQueue = 0;
                    }
                }

                if (m.state === MOB_STATES.IDLE) {
                    var aggroIdle = pickMobTarget(m, m.aggroRange);
                    if (aggroIdle) {
                        m.lastTargetType = aggroIdle.isPlayer ? 'player' : 'companion';
                        m.state = MOB_STATES.CHASE;
                        continue;
                    }
                    if (m.stationaryBoss) continue;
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
                    var aggroPatrol = pickMobTarget(m, m.aggroRange);
                    if (aggroPatrol) {
                        m.lastTargetType = aggroPatrol.isPlayer ? 'player' : 'companion';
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
                    var chaseTgt = pickMobTarget(m, m.leashRange);
                    if (!chaseTgt || (!m.isSiegeEnemy && dToHome > m.leashRange)) {
                        m.state = MOB_STATES.LEASH;
                        continue;
                    }
                    m.lastTargetType = chaseTgt.isTower ? 'tower' : (chaseTgt.isPlayer ? 'player' : 'companion');
                    var cEnt = chaseTgt.ent;
                    var dToChase = chaseTgt.dist;
                    var castTrigRange = m.stationaryBoss ? GILTAS_CAST_RANGE : ((m.mobId === 'blackelder') ? 7.8 : 6.5);
                    if (m.role === 'boss' && m.castCd <= 0 && dToChase <= castTrigRange) {
                        startBossCast(m, cEnt, false);
                        continue;
                    }
                    if (chaseTgt.isHoldPosition) {
                        if (dToChase > 0.65) moveEntityToward(m, cEnt.u, cEnt.v, m.moveSpeed, dtSec);
                        continue;
                    }
                    var chaseReach = chaseTgt.isTower ? (m.attackRange + (cEnt.radius || 1.5) * 0.65) : m.attackRange;
                    if (dToChase <= chaseReach) {
                        m.state = MOB_STATES.ATTACK;
                        continue;
                    }
                    moveEntityToward(m, cEnt.u, cEnt.v, m.moveSpeed, dtSec);
                    continue;
                }

                if (m.state === MOB_STATES.ATTACK) {
                    var atkTgt = pickMobTarget(m, m.leashRange);
                    if (!atkTgt || (!m.isSiegeEnemy && dToHome > m.leashRange)) {
                        m.state = MOB_STATES.LEASH;
                        continue;
                    }
                    m.lastTargetType = atkTgt.isTower ? 'tower' : (atkTgt.isPlayer ? 'player' : 'companion');
                    var aEnt = atkTgt.ent;
                    var dToAtk = atkTgt.dist;
                    var castTrigRangeA = m.stationaryBoss ? GILTAS_CAST_RANGE : ((m.mobId === 'blackelder') ? 7.8 : 6.5);
                    if (m.role === 'boss' && m.castCd <= 0 && dToAtk <= castTrigRangeA) {
                        startBossCast(m, aEnt, false);
                        continue;
                    }
                    if (atkTgt.isHoldPosition) {
                        m.state = MOB_STATES.CHASE;
                        continue;
                    }
                    var atkReach = atkTgt.isTower ? (m.attackRange + (aEnt.radius || 1.5) * 0.65) : m.attackRange;
                    if (dToAtk > atkReach * 1.15) {
                        m.state = MOB_STATES.CHASE;
                        continue;
                    }
                    if (iso && iso.gridVecToDir8) {
                        m.dir8 = iso.gridVecToDir8(aEnt.u - m.u, aEnt.v - m.v);
                    }
                    if (m.attackCd <= 0) {
                        m.attackCd = Math.max(0.6, m.atkSpd * 0.75);
                        if (atkTgt.isTower) {
                            var twRoll = rollRange(rng, (m.dmg && m.dmg[0]) || 12, (m.dmg && m.dmg[1]) || 24) + (m.db || 0);
                            emit({
                                type: 'mob_attack',
                                mobUid: m.uid,
                                role: m.role,
                                targetType: 'tower',
                                targetUid: (aEnt && aEnt.uid) || 'siege_tower',
                                u: m.u,
                                v: m.v,
                                tu: aEnt.u,
                                tv: aEnt.v,
                                hit: true,
                                dmg: twRoll
                            });
                            damageSiegeTower(twRoll, m);
                            continue;
                        }
                        var defTarget = atkTgt.isCompanion ? buildCompanionWithAura(aEnt) : aEnt;
                        var mh = computeMobHit(rng, m, defTarget);
                        if (mh.hit && m.mobId === 'dk' && isPartBroken(m)) mh.dmg = Math.max(1, Math.round(mh.dmg * DK_BROKEN_ATK_DMG_MULT));
                        emit({
                            type: 'mob_attack',
                            mobUid: m.uid,
                            role: m.role,
                            isPhantom: !!m.isPhantom,
                            targetType: atkTgt.isCompanion ? 'companion' : 'player',
                            targetUid: atkTgt.isCompanion ? aEnt.uid : 'player',
                            u: m.u,
                            v: m.v,
                            tu: aEnt.u,
                            tv: aEnt.v,
                            hit: mh.hit,
                            dmg: atkTgt.isCompanion ? rushTakenDmg(mh.dmg) : shieldedDmg(mh.dmg)
                        });
                        if (mh.hit) {
                            if (atkTgt.isCompanion) {
                                damageCompanion(aEnt, mh.dmg, m);
                            } else {
                                damagePlayer(mh.dmg, m);
                                counterAttacker(m, 'attack');
                            }
                        }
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

        // 手動走位卡在階梯狀牆角時，往輸入方向兩側找最近的繞行點；正面頂牆找不到就照常停住
        function planCornerSlide(du, dv) {
            state.cornerSlide = null;
            if (!map || !iso || state.simTimeSec < (state.cornerSlideRetryAt || 0)) return false;
            var best = null;
            [40, -40, 70, -70].forEach(function (deg) {
                var r = deg * Math.PI / 180;
                var tu = player.u + (du * Math.cos(r) - dv * Math.sin(r)) * 1.5;
                var tv = player.v + (du * Math.sin(r) + dv * Math.cos(r)) * 1.5;
                if (!canWalkPoint(tu, tv)) return;
                var res = iso.findPath(map, player.u, player.v, Math.floor(tu), Math.floor(tv));
                if (!res || !res.found || !res.path || !res.path.length || res.path.length > 4) return;
                var cost = res.path.length + Math.abs(deg) / 100;
                if (!best || cost < best.cost) best = { cost: cost, path: res.path };
            });
            if (!best) { state.cornerSlideRetryAt = state.simTimeSec + 0.2; return false; }
            state.cornerSlide = { du: du, dv: dv, pts: best.path.map(function (p) { return { u: p.u + 0.5, v: p.v + 0.5 }; }) };
            return true;
        }

        function followCornerSlide(du, dv, step) {
            var sl = state.cornerSlide;
            if (!sl) return false;
            if (!sl.pts.length || sl.du * du + sl.dv * dv < 0.97) { state.cornerSlide = null; return false; }
            var pt = sl.pts[0];
            var bu = player.u, bv = player.v;
            if (moveEntityToward(player, pt.u, pt.v, step, 1) || dist2D(player.u, player.v, pt.u, pt.v) < 0.08) sl.pts.shift();
            if (Math.hypot(player.u - bu, player.v - bv) > 1e-4) return true;
            state.cornerSlide = null;
            return false;
        }

        function stepOnce(dtSec) {
            // 先快照上一邏輯步位置供渲染幀間插值（不影響任何邏輯計算）
            player.prevU = player.u;
            player.prevV = player.v;
            for (var si = 0; si < state.mobs.length; si++) {
                state.mobs[si].prevU = state.mobs[si].u;
                state.mobs[si].prevV = state.mobs[si].v;
            }
            for (var sci = 0; sci < state.companions.length; sci++) {
                state.companions[sci].prevU = state.companions[sci].u;
                state.companions[sci].prevV = state.companions[sci].v;
            }

            state.simTimeSec += dtSec;
            state.stepCount += 1;
            if (state.tacticalShield && !getActiveShield()) endTacticalShield('expired');
            if (state.squadScatter.until && !isScatterActive()) endSquadScatter('expired');
            stepAilments(player);
            state.companions.forEach(stepAilments);
            stepTerrainEffects(dtSec);
            if (state.repathCooldown > 0) state.repathCooldown = Math.max(0, state.repathCooldown - dtSec);

            // 冷卻遞減
            if (player.attackCd > 0) player.attackCd = Math.max(0, player.attackCd - dtSec);
            var cdKeys = Object.keys(player.skillCds);
            for (var c = 0; c < cdKeys.length; c++) {
                var k = cdKeys[c];
                player.skillCds[k] = Math.max(0, player.skillCds[k] - dtSec);
            }
            var bfKeys = Object.keys(player.buffs);
            for (var bi = 0; bi < bfKeys.length; bi++) {
                var bk = bfKeys[bi];
                if (!player.buffs[bk]) continue;
                player.buffs[bk].remainingSec -= dtSec;
                if (player.buffs[bk].remainingSec <= 0) {
                    delete player.buffs[bk];
                    emit({ type: 'buff_expired', skillId: bk });
                }
            }
            var bBonusMove = getPlayerBuffBonuses(player);
            var terrainSpeedMult = (getGroundAt(player.u, player.v) === GROUND_SHALLOW_WATER) ? TERRAIN_WATER_SPEED_MULT : 1;
            var effWalkSpeed = player.speedTilesPerSec * (bBonusMove.speedMult || 1) * terrainSpeedMult;

            // 自然回血回魔（每 2 秒，繼承放置版 hpR / mpR；未指定則用安全預設 3 / 2）
            if (!player.dead) {
                var mpBonus = state.bossHall.rushMods.mpRegenBonus;
                if (mpBonus > 0) player.mp = Math.min(player.mmp, player.mp + mpBonus * dtSec);
                player.regenAccum += dtSec;
                if (player.regenAccum >= 2.0) {
                    player.regenAccum -= 2.0;
                    var inSafe = isInSafeZone(player.u, player.v);
                    var hpGain = inSafe ? Math.max(12, Math.floor((player.hpRegen || 3) * 2)) : Math.max(3, Math.floor(player.hpRegen || 3));
                    var mpGain = inSafe ? Math.max(6, Math.floor((player.mpRegen || 2) * 2)) : Math.max(2, Math.floor(player.mpRegen || 2));
                    player.hp = Math.min(player.mhp, player.hp + hpGain);
                    player.mp = Math.min(player.mmp, player.mp + mpGain + (bBonusMove.extraMpRegen || 0));
                }
            }

            // 自動喝藥水（放置設定之 HP% 門檻於手操與自動戰鬥全程生效）
            var effAutoPotPct = player.autoPotPct > 0 ? player.autoPotPct : (state.autoCombat ? 45 : 0);
            if (!player.dead && effAutoPotPct > 0 && (player.hp / Math.max(1, player.mhp)) * 100 <= effAutoPotPct
                && (player.potions > 0 || player.unlimitedPracticePot) && !(player.skillCds.item_red_pot > 0) && !isOathPotionSpent()) {
                dispatchCommand({ type: 'use_hotbar', skillId: 'item_red_pot' });
            }

            // 走位進行中持續往後延，放手（或走到點）後 0.55 秒才恢復自動追擊
            if (state.path.length === 0) state.manualPath = false;
            if (state.autoCombat && (state.manualMoveVec || state.manualPath)) {
                player.manualMovePauseUntil = state.simTimeSec + MANUAL_MOVE_PAUSE_SEC;
            }
            var chasePaused = state.holdChase || (state.autoCombat && state.simTimeSec < player.manualMovePauseUntil);

            // 自動戰鬥（嚴格走同一 dispatchCommand 管線；出現水龍治療水珠時自動優先轉火）
            if (!player.dead && state.autoCombat && !chasePaused) {
                var curTgt = findMob(state.targetMobUid);
                var activeOrb = null;
                var activeOrbDist = 18;
                for (var aoi = 0; aoi < state.mobs.length; aoi++) {
                    var aom = state.mobs[aoi];
                    if (!aom || !aom.isHealOrb || aom.state === MOB_STATES.DEAD) continue;
                    var dAom = dist2D(player.u, player.v, aom.u, aom.v);
                    if (dAom <= activeOrbDist) {
                        activeOrbDist = dAom;
                        activeOrb = aom;
                    }
                }
                if (activeOrb && (!curTgt || !curTgt.isHealOrb)) {
                    dispatchCommand({ type: 'select_mob', mobUid: activeOrb.uid });
                } else if (curTgt && curTgt.state !== MOB_STATES.DEAD && !curTgt.artilleryCast && findSiegeThreat(true)) {
                    dispatchCommand({ type: 'select_mob', mobUid: findSiegeThreat(true).uid });
                } else if (!curTgt || curTgt.state === MOB_STATES.DEAD) {
                    var near = findSiegeThreat() || findNearestAliveMob(18);
                    if (near) dispatchCommand({ type: 'select_mob', mobUid: near.uid });
                }
                stepAutoCast();
            }

            // 鍵盤／滑鼠長按手動連續移動（2:1 螢幕等速 + 貼牆滑動，僅在真實位移時才播放走路步態）
            var isManualMoving = false;
            if (!state.manualMoveVec) state.cornerSlide = null;
            var pStunned = isPlayerStunned();
            if (pStunned) player.moving = false;
            if (!player.dead && !pStunned && state.manualMoveVec) {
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
                    var step = effWalkSpeed * dtSec;
                    var nu = player.u + du * step;
                    var nv = player.v + dv * step;
                    if (iso && iso.screenVecToDir8) player.dir8 = iso.screenVecToDir8(nx, ny);
                    var movedAny = false;
                    // 尋路與擊退可能把人停在貼牆的緩衝區內，此時只看目標格能不能走，避免整個人黏住
                    var canStep = canWalkPoint(player.u, player.v) ? canWalkPoint : function (u, v) {
                        return !map || map.isWalkable(Math.floor(u), Math.floor(v));
                    };
                    if (!followCornerSlide(du, dv, step)) {
                        var okU = canStep(nu, player.v);
                        var okV = canStep(okU ? nu : player.u, nv);
                        // 只剩單軸能動、但畫面上會往輸入的反方向滑時不採用，改找繞行點
                        if (okU && !okV && du * (nx + ny * 0.5) < 0) okU = false;
                        if (okV && !okU && dv * (ny * 0.5 - nx) < 0) okV = false;
                        if (okU) { player.u = nu; movedAny = true; }
                        if (okV) { player.v = nv; movedAny = true; }
                        if (!movedAny && planCornerSlide(du, dv)) movedAny = followCornerSlide(du, dv, step);
                    } else {
                        movedAny = true;
                    }
                    player.moving = movedAny;
                    isManualMoving = true;
                }
            }

            // 玩家路徑移動 / 智慧施法 / 追擊鎖定目標
            var tgt = findMob(state.targetMobUid);
            if (!isManualMoving && !pStunned) {
                // 若有待施放的智慧技能，進入射程立即施放
                if (!player.dead && state.pendingSkillSlot && tgt && tgt.state !== MOB_STATES.DEAD) {
                    var pendSk = hotbarSkills.find(function (s) { return s.slot === state.pendingSkillSlot; });
                    if (pendSk && dist2D(player.u, player.v, tgt.u, tgt.v) <= reachTo(tgt, pendSk.range)) {
                        var pendSlot = state.pendingSkillSlot;
                        state.pendingSkillSlot = null;
                        state.path = [];
                        dispatchCommand({ type: 'use_hotbar', slot: pendSlot });
                    }
                } else if (state.pendingSkillSlot && (!tgt || tgt.state === MOB_STATES.DEAD)) {
                    state.pendingSkillSlot = null;
                }

                var chasing = false;
                if (!player.dead && !state.manualPath && tgt && tgt.state !== MOB_STATES.DEAD) {
                    var dTgt = dist2D(player.u, player.v, tgt.u, tgt.v);
                    if (dTgt <= reachTo(tgt, player.attackRange)) {
                        state.path = [];
                        if (state.autoAttack) {
                            executePlayerBasicAttack(tgt);
                        }
                    } else if (state.path.length === 0 && !chasePaused) {
                        // 目標移動或繞過障礙時補尋路，避免卡死於樹後或牆邊
                        var blockedMove = moveEntityToward(player, tgt.u, tgt.v, effWalkSpeed, dtSec);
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
                    var arrived = moveEntityToward(player, tu, tv, effWalkSpeed, dtSec);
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

            stepCompanions(dtSec);
            stepMobs(dtSec);
            if (objectiveController && typeof objectiveController.step === 'function') {
                objectiveController.step(dtSec);
            }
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

        function getTacticalState() {
            var shieldDef = getActiveShield() || resolveTacticalShield();
            var ultDef = getUltimateForClass(player.cls);
            var synEnergy = Math.floor(state.synergy.energy || 0);
            var synCd = Math.max(0, (state.synergy.cdUntil || 0) - state.simTimeSec);
            return {
                squadScatter: {
                    active: isScatterActive(),
                    remainingSec: Math.max(0, state.squadScatter.until - state.simTimeSec),
                    cdSec: Math.max(0, state.squadScatter.cdUntil - state.simTimeSec)
                },
                squadFormation: state.squadFormation || 'iron_guard',
                squadOrder: {
                    activeId: (state.squadOrder && state.squadOrder.until > state.simTimeSec) ? state.squadOrder.activeId : null,
                    remainingSec: state.squadOrder ? Math.max(0, state.squadOrder.until - state.simTimeSec) : 0,
                    cds: {
                        focus_burst: state.squadOrder ? Math.max(0, (state.squadOrder.cds.focus_burst || 0) - state.simTimeSec) : 0,
                        guard_leader: state.squadOrder ? Math.max(0, (state.squadOrder.cds.guard_leader || 0) - state.simTimeSec) : 0,
                        hold_cover: state.squadOrder ? Math.max(0, (state.squadOrder.cds.hold_cover || 0) - state.simTimeSec) : 0
                    }
                },
                tacticalShield: {
                    id: shieldDef ? shieldDef.id : null,
                    name: shieldDef ? shieldDef.name : '',
                    active: !!getActiveShield(),
                    remainingSec: state.tacticalShield ? Math.max(0, state.tacticalShield.until - state.simTimeSec) : 0,
                    cdSec: player.skillCds.tactical_shield || 0,
                    mpCost: shieldDef ? shieldDef.mp : 0
                },
                teleportScroll: {
                    count: player.teleportScrolls || 0,
                    cdSec: player.skillCds.teleport_scroll || 0,
                    unlimited: !liveSyncMode
                },
                synergy: {
                    energy: synEnergy,
                    maxEnergy: SYNERGY_MAX,
                    pct: Math.max(0, Math.min(100, Math.floor((synEnergy / SYNERGY_MAX) * 100))),
                    ready: synEnergy >= SYNERGY_MAX && synCd <= 0.01 && !player.dead,
                    cdSec: +synCd.toFixed(2),
                    ultId: ultDef.id,
                    ultName: ultDef.name,
                    shortLabel: ultDef.shortLabel,
                    color: ultDef.color,
                    auraLeftSec: Math.max(0, +((state.synergy.auraUntil || 0) - state.simTimeSec).toFixed(2))
                },
                player: getAilmentSecs(),
                bossReflectWall: getBossReflectWall(),
                bossPartBreak: getBossPartBreak(),
                oaths: state.bossHall.oaths.slice(),
                oathPotionLimit: state.bossHall.potionLimit,
                oathPotionLeft: state.bossHall.potionLimit > 0 ? Math.max(0, state.bossHall.potionLimit - state.bossHall.potionsUsed) : null,
                oathPermaFrost: state.bossHall.permaFrost,
                rush: getRushView(),
                siege: getSiegeState()
            };
        }

        function getSnapshot() {
            for (var gi = 0; gi < state.mobs.length; gi++) {
                state.mobs[gi].staggerLeftSec = Math.max(0, (state.mobs[gi].staggerUntil || 0) - state.simTimeSec);
            }
            var tac = getTacticalState();
            return {
                squadScatter: tac.squadScatter,
                tacticalShield: tac.tacticalShield,
                teleportScroll: tac.teleportScroll,
                synergy: tac.synergy,
                simTimeSec: +state.simTimeSec.toFixed(3),
                stepCount: state.stepCount,
                bossReflectWall: tac.bossReflectWall,
                bossPartBreak: tac.bossPartBreak,
                oaths: tac.oaths,
                oathPotionLimit: tac.oathPotionLimit,
                oathPotionLeft: tac.oathPotionLeft,
                oathPermaFrost: tac.oathPermaFrost,
                rush: tac.rush,
                siege: tac.siege,
                player: Object.assign({}, player, tac.player, {
                    potFrostLeftSec: Math.max(0, player.potFrostUntil - state.simTimeSec),
                    lootBag: Object.assign({}, player.lootBag),
                    skillCds: Object.assign({}, player.skillCds),
                    buffs: Object.assign({}, player.buffs)
                }),
                targetMobUid: state.targetMobUid,
                autoAttack: state.autoAttack,
                autoCombat: state.autoCombat,
                tacticMode: state.tacticMode,
                companions: state.companions.map(function (c) { return Object.assign({}, c); }),
                path: state.path.slice(),
                mobs: state.mobs,
                combatPerf: Object.assign({}, state.bossPerf),
                settledKillsCount: state.settledKillsTotal
            };
        }

        function setMap(nextMap, countOverride, bossHallOpts) {
            if (!nextMap) return false;
            map = nextMap;
            mapRunSeq += 1;
            encounterId = (map.sceneId || 'proto') + '_' + sessionTag + '_' + mapRunSeq;
            if (bossHallOpts) {
                if (bossHallOpts.bossId) hallConfig.bossId = bossHallOpts.bossId;
                if (bossHallOpts.difficulty !== undefined) hallConfig.difficulty = bossHallOpts.difficulty;
                if (bossHallOpts.formalMode !== undefined) hallConfig.formalMode = !!bossHallOpts.formalMode;
                if (bossHallOpts.partyHpScale !== undefined) hallConfig.partyHpScale = bossHallOpts.partyHpScale !== false;
                if (bossHallOpts.oaths !== undefined) hallConfig.oaths = bossHallOpts.oaths || [];
                else hallConfig.oaths = [];
                hallConfig.siegeVariant = bossHallOpts.siegeVariant || 'standard';
                hallConfig.siegeDeployment = bossHallOpts.siegeDeployment || null;
                hallConfig.siegeDeploymentPreset = bossHallOpts.siegeDeploymentPreset || 'balanced';
                hallConfig.siegeEntryScope = bossHallOpts.siegeEntryScope || '';
                if (pickLootOpts(bossHallOpts) !== undefined) setBossLootOpts(pickLootOpts(bossHallOpts));
            } else if (!map.isBossHall) {
                hallConfig.difficulty = null;
                hallConfig.formalMode = false;
                hallConfig.partyHpScale = true;
                hallConfig.oaths = [];
                hallConfig.siegeVariant = 'standard';
                hallConfig.siegeDeployment = null;
                hallConfig.siegeDeploymentPreset = 'balanced';
                hallConfig.siegeEntryScope = '';
                setBossLootOpts(null);
            }
            hallConfig.rush = (bossHallOpts && bossHallOpts.rush) || null; // 沒帶就是一般場，祝福不沿用
            state.path = [];
            state.targetMobUid = null;
            state.pendingSkillSlot = null;
            state.manualMoveVec = null;
            state.autoAttack = true;
            resumeEngage();
            endTacticalShield('map');
            endSquadScatter('map');
            state.squadScatter.cdUntil = 0;
            resetSquadTacticStates(true);
            // 連戰下一關保留最多 50 連攜能量，單王或重開歸零
            var keepSyn = (hallConfig.rush && hallConfig.rush.stageIndex > 0) ? Math.min(50, Math.floor(state.synergy.energy || 0)) : 0;
            state.synergy = { energy: keepSyn, cdUntil: 0, auraUntil: 0, auraDmgBonus: 0, auraDrBonus: 0 };
            player.potFrostUntil = 0;
            player.terrainLavaAccum = 0;
            player.terrainWaterAccum = 0;
            clearAilments(player);
            state.companions.forEach(function (c) { clearAilments(c); c.terrainLavaAccum = 0; });
            player.u = map.spawnPoint.u;
            player.v = map.spawnPoint.v;
            player.prevU = player.u;
            player.prevV = player.v;
            player.dir8 = 4;
            player.moving = false;
            placeCompanionsNearPlayer(true, true);
            spawnMobs(countOverride);
            if (hallConfig.rush) applyCarryVitals(hallConfig.rush.carryVitals);
            return true;
        }

        function getEncounterReport(outcome) {
            if (!hallTracker) return null;
            return hallTracker.finalizeReport(outcome || 'snapshot', state.simTimeSec, { exp: 0, gold: 0, drops: [] });
        }

        return {
            FIXED_DT_MS: FIXED_DT_MS,
            MOB_STATES: MOB_STATES,
            COMPANION_STATES: COMPANION_STATES,
            TACTIC_MODES: TACTIC_MODES,
            HOTBAR_SKILLS: hotbarSkills,
            getHotbarSkills: function () { return hotbarSkills; },
            setLiveSyncMode: setLiveSyncMode,
            setAutoCombat: function (on) { state.autoCombat = !!on; resumeEngage(); return state.autoCombat; },
            setAutoCast: function (on) { state.autoCast = !!on; return state.autoCast; },
            configureBossHall: configureBossHall,
            setBossLootOpts: setBossLootOpts,
            getEncounterReport: getEncounterReport,
            getPlayerBuffBonuses: function () { return getPlayerBuffBonuses(player); },
            getTeamAuraBonuses: getTeamAuraBonuses,
            setCompanions: setCompanions,
            applyPlayerProfile: applyPlayerProfile,
            getCompanions: function () { return state.companions; },
            setTacticMode: setTacticMode,
            getTacticMode: function () { return state.tacticMode; },
            player: player,
            state: state,
            spawnMobs: spawnMobs,
            setMap: setMap,
            dispatchCommand: dispatchCommand,
            advance: advance,
            drainEvents: drainEvents,
            settleMobKill: settleMobKill,
            damageMob: damageMob,
            damageSiegeTower: damageSiegeTower,
            getSiegeState: getSiegeState,
            setSiegeDeployment: function (a, p) { return (objectiveController && objectiveController.setDeployment) ? objectiveController.setDeployment(a, p) : { ok: false, reason: 'not_siege' }; },
            setSiegeMemberPost: function (u, p) { return (objectiveController && objectiveController.setMemberPost) ? objectiveController.setMemberPost(u, p) : { ok: false, reason: 'not_siege' }; },
            applySiegeDeploymentPreset: function (p) { return (objectiveController && objectiveController.applyDeploymentPreset) ? objectiveController.applyDeploymentPreset(p) : { ok: false, reason: 'not_siege' }; },
            chooseSiegeIntermission: function (c) { return (objectiveController && objectiveController.chooseIntermission) ? objectiveController.chooseIntermission(c) : { ok: false, reason: 'not_siege' }; },
            extractSiegeEndless: function () { return (objectiveController && objectiveController.extractEndless) ? objectiveController.extractEndless() : { ok: false, reason: 'not_siege' }; },
            getTacticalState: getTacticalState,
            getSnapshot: getSnapshot,
            findCoveringPillar: findCoveringPillar,
            getInterpAlpha: function () { return Math.max(0, Math.min(1, state.accumMs / FIXED_DT_MS)); }
        };
    }

    return {
        FIXED_DT_MS: FIXED_DT_MS,
        MOB_STATES: MOB_STATES,
        COMPANION_STATES: COMPANION_STATES,
        TACTIC_MODES: TACTIC_MODES,
        HOTBAR_SKILLS: HOTBAR_SKILLS,
        SKILL_DEFS: SKILL_DEFS,
        CLASS_ULTIMATES: CLASS_ULTIMATES,
        getUltimateForClass: getUltimateForClass,
        SYNERGY_MAX: SYNERGY_MAX,
        buildHotbarForClass: buildHotbarForClass,
        getInterruptSlotForClass: getInterruptSlotForClass,
        BOSS_STAGGER: { sec: BOSS_STAGGER_SEC, dmgMult: BOSS_STAGGER_DMG_MULT },
        ELDER_MECHANICS: {
            channelRadius: ELDER_CHANNEL_RADIUS,
            channelDmgMult: ELDER_CHANNEL_DMG_MULT,
            staggerSec: BOSS_STAGGER_SEC,
            staggerDmgMult: BOSS_STAGGER_DMG_MULT,
            phantomShieldMult: ELDER_PHANTOM_SHIELD_MULT,
            phantomName: ELDER_PHANTOM_NAME
        },
        KURT_MECHANICS: {
            bashRange: KURT_BASH_RANGE,
            bashRadius: KURT_BASH_RADIUS,
            bashStunSec: KURT_BASH_STUN_SEC,
            stanceSec: KURT_STANCE_SEC,
            stanceDmgMult: KURT_STANCE_DMG_MULT,
            stanceReflect: KURT_STANCE_REFLECT,
            judgmentRadius: KURT_JUDGMENT_RADIUS,
            judgmentFollowSec: KURT_JUDGMENT_FOLLOW_SEC,
            judgmentDur: KURT_JUDGMENT_DUR,
            judgmentParalyzeSec: KURT_JUDGMENT_PARALYZE_SEC
        },
        GILTAS_MECHANICS: Object.freeze({
            mobId: GILTAS_MOB_ID,
            attackRange: GILTAS_ATTACK_RANGE,
            castRange: GILTAS_CAST_RANGE,
            meleeReach: GILTAS_MELEE_REACH,
            massCancelHpPct: GILTAS_MASS_CANCEL_HP_PCT,
            wallCastSec: GILTAS_WALL_CAST_SEC,
            wallSec: GILTAS_WALL_SEC,
            wallReflect: GILTAS_WALL_REFLECT,
            wallCapPct: GILTAS_WALL_CAP_PCT,
            wallMinGapSec: GILTAS_WALL_MIN_GAP_SEC,
            wallKinds: GILTAS_WALL_KINDS,
            wallKindLabels: GILTAS_WALL_LABELS,
            meteorRadius: GILTAS_METEOR_RADIUS,
            meteorCastSec: GILTAS_METEOR_CAST_SEC,
            meteorZones: 3,
            meteorZonesEnraged: 5,
            sandRadius: GILTAS_SAND_RADIUS,
            sandCastSec: GILTAS_SAND_CAST_SEC,
            silenceSec: GILTAS_SILENCE_SEC,
            poisonRadius: GILTAS_POISON_RADIUS,
            poisonCastSec: GILTAS_POISON_CAST_SEC,
            burn: DOT_DEFS.burn,
            poison: DOT_DEFS.poison,
            cycle: GILTAS_CYCLE,
            cycleEnraged: GILTAS_CYCLE_ENRAGED
        }),
        VALAKAS_MECHANICS: Object.freeze({
            mobId: VALAKAS_MOB_ID,
            breathRadius: VALAKAS_BREATH_RADIUS,
            breathHalfAngleRad: VALAKAS_BREATH_HALF_ANGLE_RAD,
            brokenBreathHalfAngleRad: VALAKAS_BREATH_BROKEN_HALF_ANGLE_RAD,
            meteorRadius: VALAKAS_METEOR_RADIUS,
            firePrisonRadius: VALAKAS_FIRE_PRISON_RADIUS,
            roarRadius: VALAKAS_ROAR_RADIUS,
            roarCastSec: VALAKAS_ROAR_CAST_SEC,
            roarHeroicCastSec: VALAKAS_ROAR_HEROIC_CAST_SEC,
            roarStunSec: VALAKAS_ROAR_STUN_SEC,
            cycle: VALAKAS_CYCLE,
            cycleEnraged: VALAKAS_CYCLE_ENRAGED,
            isPointInBossZone: isPointInBossZone
        }),
        DRAGON_MECHANICS: Object.freeze({
            antaras: Object.freeze({
                mobId: ANTARAS_MOB_ID,
                ringInnerRadius: ANTARAS_RING_INNER_RADIUS,
                ringOuterRadius: ANTARAS_RING_OUTER_RADIUS,
                brokenRingOuterRadius: ANTARAS_RING_BROKEN_OUTER_RADIUS,
                cycle: ANTARAS_CYCLE,
                cycleEnraged: ANTARAS_CYCLE_ENRAGED
            }),
            fafurion: Object.freeze({
                mobId: FAFURION_MOB_ID,
                orbName: FAFURION_ORB_NAME,
                orbHealIntervalSec: FAFURION_ORB_HEAL_INTERVAL_SEC,
                orbHealPct: FAFURION_ORB_HEAL_PCT,
                breathRadius: FAFURION_BREATH_RADIUS,
                breathHalfAngleRad: FAFURION_BREATH_HALF_ANGLE_RAD,
                brokenBreathHalfAngleRad: FAFURION_BREATH_BROKEN_HALF_ANGLE_RAD,
                cycle: FAFURION_CYCLE,
                cycleEnraged: FAFURION_CYCLE_ENRAGED
            }),
            lindvior: Object.freeze({
                mobId: LINDVIOR_MOB_ID,
                stormRadius: LINDVIOR_STORM_RADIUS,
                diveRadius: LINDVIOR_DIVE_RADIUS,
                diveFollowSec: LINDVIOR_DIVE_FOLLOW_SEC,
                sealRadius: LINDVIOR_SEAL_RADIUS,
                sealSilenceSec: LINDVIOR_SEAL_SILENCE_SEC,
                cycle: LINDVIOR_CYCLE,
                cycleEnraged: LINDVIOR_CYCLE_ENRAGED
            }),
            isPointInBossZone: isPointInBossZone
        }),
        createRng: createRng,
        stretchedHitExpectedValue: stretchedHitExpectedValue,
        classicHealMagicBonus: classicHealMagicBonus,
        magicDamageCoef: magicDamageCoef,
        computePhysicalHit: computePhysicalHit,
        computeMobHit: computeMobHit,
        computeHeroicRareMult: computeHeroicRareMult,
        computeHeroicPartyHpMult: computeHeroicPartyHpMult,
        COMPANION_MAX: COMPANION_MAX,
        TACTICAL_SHIELDS: TACTICAL_SHIELDS,
        SQUAD_SCATTER: { durationSec: SCATTER_SEC, cdSec: SCATTER_CD_SEC, castMargin: SCATTER_CAST_MARGIN, bossDist: SCATTER_BOSS_DIST, speedMult: SCATTER_SPEED_MULT },
        TELEPORT_SCROLL: { cdSec: TELEPORT_CD_SEC, maxDist: TELEPORT_MAX_DIST },
        MASS_CANCEL: { name: MASS_CANCEL_NAME, hpPct: MASS_CANCEL_HP_PCT, castSec: MASS_CANCEL_CAST_SEC, radius: MASS_CANCEL_RADIUS, cdMinSec: MASS_CANCEL_CD_MIN, cdMaxSec: MASS_CANCEL_CD_MAX },
        nextLevelExp: nextLevelExp,
        createCombatEngine: createCombatEngine
    };
});
