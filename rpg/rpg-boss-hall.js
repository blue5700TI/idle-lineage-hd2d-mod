/**
 * rpg/rpg-boss-hall.js — v1.7.0 (RPG-06 / MOD-08) BOSS 討伐殿堂規格、經濟守門帳本與小隊戰報計算
 *
 * - 無 DOM 依賴，支援 Node.js 單元測試與瀏覽器 RPG 場景共用
 * - 嚴格對齊 js/00-data.js DB.mobs 與 js/01-drops-config.js MOB_DROPS 鍵值
 * - 經濟與紀錄帳本存於 localStorage（< 3 KB，相容 file:// 開啟）
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_BOSS_HALL = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-boss-hall] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var LEDGER_STORAGE_KEY = 'mod_boss_hall_ledger_v1';
    var PITY_THRESHOLD = 10;

    // 討伐殿堂六王規格表（數值基準嚴格核對 js/00-data.js DB.mobs 與 js/01-drops-config.js MOB_DROPS）
    var BOSS_CATALOG = Object.freeze({
        blackelder: Object.freeze({
            id: 'blackelder',
            mobId: 'blackelder',
            name: '黑長者',
            displayName: '雷霆 黑長者',
            icon: '',
            arenaTitle: '討伐殿堂：黑長者雷霆祭壇',
            shortTitle: '殿堂：黑長者',
            bgmTrack: 'music153',
            accentColor: '#a855f7',
            auraColor: 0x38bdf8,
            massCancel: true,
            partBrokenCastMult: 0.85,
            preloadMobs: Object.freeze(['黑長者']),
            cooldownSec: 600,
            ticketGold: 10000,
            castBaseDmg: 285,
            heroicHpTarget: 22000,
            featuredDrops: Object.freeze(['wpn_mana_orb', 'arm_84', 'arm_96', 'bk_thunder', 'acc_125', 'acc_130']),
            summary: '極道落雷點名鎖定 ／ 半血三波雷霆風暴雷陣',
            breakablePart: Object.freeze({ id: 'staff_thunder', name: '雷鳴法杖', actionLabel: '擊碎雷鳴法杖', effectDesc: '雷霆風暴減為 2 波、大招傷害 -15%', thresholdRatio: 0.08 }),
            fallbackDb: Object.freeze({
                n: '黑長者', lv: 50, s: 'S', hard: true,
                hp: 2500, ac: -45, mr: 90, exp: 2501,
                goldMin: 245, goldMax: 1121, atkSpd: 2.0,
                dmg: [3, 78], db: 59, hit: 73
            }),
            practiceStats: Object.freeze({
                lv: 26, hp: 900, ac: -15, mr: 30, dr: 2, exp: 750,
                goldMin: 180, goldMax: 520, atkSpd: 1.8, dmg: [2, 16], db: 6, hit: 14
            })
        }),
        baphomet: Object.freeze({
            id: 'baphomet',
            mobId: 'baphomet',
            name: '巴風特',
            displayName: '魔神 巴風特',
            icon: '',
            arenaTitle: '討伐殿堂：巴風特血色祭壇',
            shortTitle: '殿堂：巴風特',
            bgmTrack: 'boss',
            accentColor: '#ef4444',
            auraColor: 0xf97316,
            massCancel: true,
            partBrokenCastMult: 0.85,
            preloadMobs: Object.freeze(['巴風特']),
            cooldownSec: 900,
            ticketGold: 15000,
            castBaseDmg: 461,
            heroicHpTarget: 30000,
            featuredDrops: Object.freeze(['wpn_powerless_baphomet', 'amr_baphomet', 'bk_summon', 'bk_elf_flamesoul', 'bk_earthquake', 'arm_88']),
            summary: '地裂術預警紅圈 ／ 半血狂暴震裂術雙環',
            breakablePart: Object.freeze({ id: 'demon_horns', name: '惡魔雙角', actionLabel: '折斷惡魔雙角', effectDesc: '地裂與震裂半徑 -25%、大招傷害 -15%', thresholdRatio: 0.08 }),
            fallbackDb: Object.freeze({
                n: '巴風特', lv: 61, s: 'S', hard: true,
                hp: 16000, ac: -65, mr: 80, exp: 2602,
                goldMin: 365, goldMax: 1354, atkSpd: 1.5,
                dmg: [3, 89], db: 27, hit: 73
            }),
            practiceStats: Object.freeze({
                lv: 28, hp: 1050, ac: -18, mr: 35, dr: 3, exp: 850,
                goldMin: 220, goldMax: 650, atkSpd: 1.5, dmg: [2, 20], db: 8, hit: 16
            })
        }),
        dk: Object.freeze({
            id: 'dk',
            mobId: 'dk',
            name: '死亡騎士',
            displayName: '死亡騎士王',
            icon: '',
            arenaTitle: '討伐殿堂：冥界死亡騎士王座',
            shortTitle: '殿堂：死亡騎士王',
            bgmTrack: 'music162',
            accentColor: '#f97316',
            auraColor: 0x2dd4bf,
            massCancel: true,
            partBrokenCastMult: 1,
            preloadMobs: Object.freeze(['死亡騎士', '黑騎士']),
            cooldownSec: 1200,
            ticketGold: 30000,
            castBaseDmg: 418,
            heroicHpTarget: 45000,
            featuredDrops: Object.freeze(['wpn_dk_flameblade', 'bk_counter_barrier', 'hlm_dk', 'amr_dk', 'glv_dk', 'bot_dk']),
            summary: '熾焰地裂斬 ／ 吸血鬼之吻 ／ 半血召喚黑騎士護衛',
            breakablePart: Object.freeze({ id: 'flame_greatsword', name: '烈焰重劍', actionLabel: '斬斷烈焰重劍', effectDesc: '熾焰地裂斬半徑 -28%、普攻傷害 -15%', thresholdRatio: 0.08 }),
            fallbackDb: Object.freeze({
                n: '死亡騎士', lv: 75, s: 'S', hard: true,
                hp: 6000, ac: -72, mr: 100, exp: 6185,
                goldMin: 521, goldMax: 3155, atkSpd: 0.8,
                dmg: [2, 91], db: 18, hit: 76
            }),
            practiceStats: Object.freeze({
                lv: 30, hp: 1250, ac: -22, mr: 40, dr: 4, exp: 1050,
                goldMin: 280, goldMax: 780, atkSpd: 1.15, dmg: [3, 18], db: 10, hit: 18
            })
        }),
        // 第 4 王：長老（DB.mobs.elder 原本只是 Lv.21 / HP 250 的一般怪 → 殿堂首領化：攻防對齊 DB、HP ×8）
        elder: Object.freeze({
            id: 'elder',
            mobId: 'elder',
            name: '長老',
            displayName: '雷電 長老',
            icon: '',
            arenaTitle: '討伐殿堂：長老議會高台',
            shortTitle: '殿堂：長老',
            bgmTrack: 'music153',
            accentColor: '#38bdf8',
            auraColor: 0x2dd4bf,
            massCancel: false,
            partBrokenCastMult: 0.85,
            preloadMobs: Object.freeze(['長老', '長老幻影']),
            cooldownSec: 300,
            ticketGold: 5000,
            castBaseDmg: 180,
            heroicHpTarget: 18000,
            featuredDrops: Object.freeze(['bk_thunder', 'bk_heal2', 'acc_125', 'item_olin_diary', 'arm_87']),
            summary: '雷電能量蓄力可斷招 ／ 半血召喚長老幻影',
            breakablePart: Object.freeze({ id: 'mana_scepter', name: '魔力權杖', actionLabel: '擊碎魔力權杖', effectDesc: '雷電能量蓄力 +0.8s、大招傷害 -15%', thresholdRatio: 0.08 }),
            authenticHpMult: 8,
            castDmgScale: 0.55,
            recommendedTiers: Object.freeze({ practice: 'lv35', authentic: 'lv35', heroic: 'lv55' }),
            fallbackDb: Object.freeze({
                n: '長老', lv: 21, s: 'S',
                hp: 250, ac: -5, mr: 30, exp: 442,
                goldMin: 80, goldMax: 140, atkSpd: 2.0,
                dmg: [2, 18], db: 9, hit: 0
            }),
            practiceStats: Object.freeze({
                lv: 20, hp: 700, ac: -10, mr: 25, dr: 1, exp: 520,
                goldMin: 120, goldMax: 360, atkSpd: 2.0, dmg: [2, 12], db: 4, hit: 10
            })
        }),
        // 第 5 王：克特（DB.mobs.kurt 本身就是王，原版真身照 DB 不放大）
        kurt: Object.freeze({
            id: 'kurt',
            mobId: 'kurt',
            name: '克特',
            displayName: '風洞之主 克特',
            icon: '',
            arenaTitle: '討伐殿堂：風洞騎士審判殿堂',
            shortTitle: '殿堂：克特',
            bgmTrack: 'music125',
            accentColor: '#cbd5e1',
            auraColor: 0x2dd4bf,
            massCancel: false,
            partBrokenCastMult: 1,
            preloadMobs: Object.freeze(['克特']),
            cooldownSec: 1050,
            ticketGold: 20000,
            castBaseDmg: 421,
            heroicHpTarget: 30000,
            featuredDrops: Object.freeze(['wpn_kurt_sword', 'hlm_kurt', 'amr_kurt', 'arm_101', 'arm_97', 'bk_shock_stun']),
            summary: '盾擊暈眩 ／ 架勢反彈要停手 ／ 半血審判落雷要散開',
            breakablePart: Object.freeze({ id: 'iron_greatshield', name: '黑鐵巨盾', actionLabel: '擊碎黑鐵巨盾', effectDesc: '停止盾擊暈眩、架勢反彈減半', thresholdRatio: 0.08 }),
            recommendedTiers: Object.freeze({ practice: 'lv35', authentic: 'lv55', heroic: 'lv75' }),
            fallbackDb: Object.freeze({
                n: '克特', lv: 65, s: 'S', hard: true,
                hp: 4500, ac: -67, mr: 65, exp: 5185,
                goldMin: 426, goldMax: 2155, atkSpd: 1.0,
                dmg: [3, 75], db: 23, hit: 74
            }),
            practiceStats: Object.freeze({
                lv: 29, hp: 1150, ac: -20, mr: 35, dr: 3, exp: 950,
                goldMin: 250, goldMax: 700, atkSpd: 1.3, dmg: [3, 16], db: 8, hit: 16
            })
        }),
        // 第 6 王：吉爾塔斯（等級與攻防對齊 DB.mobs.sanct_giltas；44 萬 HP 壓成 95,000，避免真身變成 15 分鐘沙包）
        giltas: Object.freeze({
            id: 'giltas',
            mobId: 'sanct_giltas',
            name: '吉爾塔斯',
            displayName: '異界魔王 吉爾塔斯',
            icon: '',
            arenaTitle: '討伐殿堂：受詛咒的黑暗妖精聖地',
            shortTitle: '殿堂：吉爾塔斯',
            bgmTrack: 'music133',
            accentColor: '#e11d48',
            auraColor: 0xe11d48,
            massCancel: true,
            partBrokenCastMult: 1,
            preloadMobs: Object.freeze(['吉爾塔斯']),
            cooldownSec: 1800,
            ticketGold: 50000,
            castBaseDmg: 520,
            // DB 普攻 5d158+403（期望約 800）壓成殿堂可玩基準；與大招 1255 → 520 同一壓縮比
            atkDmgScale: 0.42,
            authenticHpOverride: 58000,
            heroicHpTarget: 62000,
            featuredDrops: Object.freeze(['wpn_giltas_sword', 'wpn_giltas_wand', 'wpn_rotten_longbow', 'shd_rebel', 'bk_meteor', 'bk_disintegrate', 'bk_heal_energy_storm', 'item_giltas_seal']),
            summary: '血壁空間三系反傷（可斷招） ／ 岩漿流星雨灼燒 ／ 沙塵暴沉默 ／ 半血毒氣風暴',
            breakablePart: Object.freeze({ id: 'abyss_scepter', name: '異界魔杖', actionLabel: '破壞異界魔杖', effectDesc: '血壁反傷減半（40%→20%）、持續縮短至 4.5s', thresholdRatio: 0.08 }),
            recommendedTiers: Object.freeze({ practice: 'lv75', authentic: 'lv75', heroic: 'lv75' }),
            fallbackDb: Object.freeze({
                n: '吉爾塔斯', lv: 99, s: 'L', hard: true,
                hp: 440000, ac: -99, mr: 300, exp: 9802,
                goldMin: 50000, goldMax: 200000, atkSpd: 2,
                dmg: [5, 158], db: 403, hit: 132
            }),
            practiceStats: Object.freeze({
                lv: 60, hp: 3200, ac: -32, mr: 60, dr: 6, exp: 3200,
                goldMin: 1200, goldMax: 3000, atkSpd: 1.6, dmg: [4, 28], db: 16, hit: 32
            })
        }),
        // 第 7 王：四大龍・地龍 安塔瑞斯（對齊 DB.mobs.antaras）
        antaras: Object.freeze({
            id: 'antaras',
            mobId: 'antaras',
            name: '安塔瑞斯',
            displayName: '地龍 安塔瑞斯',
            arenaTitle: '討伐殿堂：安塔瑞斯結晶龍穴',
            title: '討伐殿堂：安塔瑞斯結晶龍穴',
            shortTitle: '殿堂：地龍 安塔瑞斯',
            bgmTrack: 'music167',
            accentColor: '#22c55e',
            auraColor: 0x22c55e,
            castBaseDmg: 515,
            massCancel: true,
            partBrokenCastMult: 0.85,
            preloadMobs: Object.freeze(['安塔瑞斯']),
            group: 'dragons',
            cooldownSec: 1200,
            ticketGold: 50000,
            authenticHpMult: 1,
            atkDmgScale: 0.44,
            authenticHpOverride: 56000,
            heroicHpTarget: 64000,
            featuredDrops: Object.freeze(['arm_81', 'acc_116', 'acc_117', 'arm_88', 'bk_counter_barrier', 'bk_resurrection', 'acc_121', 'acc_122']),
            summary: '大地怒吼外環震地（貼身內圈安全） ／ 地裂術轟擊 ／ 毒氣風暴蓄力斷招',
            breakablePart: Object.freeze({ id: 'earth_armor', name: '地龍岩甲', actionLabel: '震碎地龍岩甲', effectDesc: '大地怒吼外環縮減（8.4→6.8 格）、全體大招傷害降 15%', thresholdRatio: 0.08 }),
            recommendedTiers: Object.freeze({ practice: 'lv75', authentic: 'lv75', heroic: 'lv75' }),
            fallbackDb: Object.freeze({
                n: '安塔瑞斯', lv: 93, s: 'L', hard: true, race: '龍', e: 'earth',
                hp: 150000, ac: -80, mr: 200, exp: 9200,
                goldMin: 19236, goldMax: 26524, atkSpd: 1.5,
                dmg: [4, 94], db: 38, hit: 128
            }),
            practiceStats: Object.freeze({
                lv: 63, hp: 3200, ac: -32, mr: 60, dr: 6, exp: 3200,
                goldMin: 1400, goldMax: 3200, atkSpd: 1.6, dmg: [4, 28], db: 16, hit: 32
            })
        }),
        // 第 8 王：四大龍・水龍 法利昂（對齊 DB.mobs.fafurion）
        fafurion: Object.freeze({
            id: 'fafurion',
            mobId: 'fafurion',
            name: '法利昂',
            displayName: '水龍 法利昂',
            arenaTitle: '討伐殿堂：法利昂沉沒神殿',
            title: '討伐殿堂：法利昂沉沒神殿',
            shortTitle: '殿堂：水龍 法利昂',
            bgmTrack: 'music161',
            accentColor: '#38bdf8',
            auraColor: 0x38bdf8,
            castBaseDmg: 505,
            massCancel: true,
            partBrokenCastMult: 0.85,
            preloadMobs: Object.freeze(['法利昂']),
            group: 'dragons',
            cooldownSec: 1200,
            ticketGold: 50000,
            authenticHpMult: 1,
            atkDmgScale: 0.44,
            authenticHpOverride: 54000,
            heroicHpTarget: 62000,
            featuredDrops: Object.freeze(['arm_80', 'acc_116', 'acc_117', 'arm_88', 'bk_counter_barrier', 'bk_blizzard', 'bk_elf_eleres', 'acc_120']),
            summary: '寒冰扇形噴吐（繞背閃避） ／ 生命之泉治療水珠轉火 ／ 巨水炮 ／ 冰裂術斷招',
            breakablePart: Object.freeze({ id: 'water_core', name: '水龍冰心', actionLabel: '擊碎水龍冰心', effectDesc: '寒冰噴吐扇角縮窄（84°→54°）、全體大招傷害降 15%', thresholdRatio: 0.08 }),
            recommendedTiers: Object.freeze({ practice: 'lv75', authentic: 'lv75', heroic: 'lv75' }),
            fallbackDb: Object.freeze({
                n: '法利昂', lv: 93, s: 'L', hard: true, race: '龍', e: 'water',
                hp: 130000, ac: -80, mr: 250, exp: 9400,
                goldMin: 18236, goldMax: 28524, atkSpd: 2,
                dmg: [5, 79], db: 101, hit: 128
            }),
            practiceStats: Object.freeze({
                lv: 63, hp: 3100, ac: -32, mr: 65, dr: 6, exp: 3200,
                goldMin: 1400, goldMax: 3200, atkSpd: 1.6, dmg: [4, 28], db: 16, hit: 32
            })
        }),
        // 第 9 王：四大龍・風龍 林德拜爾（對齊 DB.mobs.lindvior）
        lindvior: Object.freeze({
            id: 'lindvior',
            mobId: 'lindvior',
            name: '林德拜爾',
            displayName: '風龍 林德拜爾',
            arenaTitle: '討伐殿堂：林德拜爾暴風雷崖',
            title: '討伐殿堂：林德拜爾暴風雷崖',
            shortTitle: '殿堂：風龍 林德拜爾',
            bgmTrack: 'music175',
            accentColor: '#a78bfa',
            auraColor: 0xa78bfa,
            castBaseDmg: 495,
            massCancel: true,
            partBrokenCastMult: 0.85,
            preloadMobs: Object.freeze(['林德拜爾']),
            group: 'dragons',
            cooldownSec: 1200,
            ticketGold: 50000,
            authenticHpMult: 1,
            atkDmgScale: 0.44,
            authenticHpOverride: 52000,
            heroicHpTarget: 60000,
            featuredDrops: Object.freeze(['arm_83', 'bk_dark_armorbreak', 'acc_116', 'acc_117', 'arm_88', 'bk_invisible', 'wpn_crimson_spear', 'wpn_claw_abyss']),
            summary: '多區閃電風暴 ／ 雷霆電擊追蹤俯衝 ／ 封印禁地沉默蓄力斷招',
            breakablePart: Object.freeze({ id: 'wind_wing', name: '風龍雷翼', actionLabel: '撕裂風龍雷翼', effectDesc: '閃電風暴縮減為 3 區、全體大招傷害降 15%', thresholdRatio: 0.08 }),
            recommendedTiers: Object.freeze({ practice: 'lv75', authentic: 'lv75', heroic: 'lv75' }),
            fallbackDb: Object.freeze({
                n: '林德拜爾', lv: 90, s: 'L', hard: true, race: '龍', e: 'wind',
                hp: 120000, ac: -90, mr: 200, exp: 7922,
                goldMin: 13236, goldMax: 21524, atkSpd: 1,
                dmg: [3, 86], db: 26, hit: 128
            }),
            practiceStats: Object.freeze({
                lv: 62, hp: 3000, ac: -32, mr: 60, dr: 6, exp: 3100,
                goldMin: 1300, goldMax: 3000, atkSpd: 1.5, dmg: [4, 27], db: 15, hit: 32
            })
        }),
        // 第 10 王：四大龍壓軸・火龍 巴拉卡斯（對齊 DB.mobs.valakas；20 萬 HP 依 2D 殿堂節奏定為 64k 真身 / 72k 英雄）
        valakas: Object.freeze({
            id: 'valakas',
            mobId: 'valakas',
            name: '巴拉卡斯',
            displayName: '火龍 巴拉卡斯',
            arenaTitle: '討伐殿堂：巴拉卡斯熔岩龍巢',
            title: '討伐殿堂：巴拉卡斯熔岩龍巢',
            shortTitle: '殿堂：火龍 巴拉卡斯',
            bgmTrack: 'music130',
            accentColor: '#f97316',
            auraColor: 0xea580c,
            castBaseDmg: 545,
            massCancel: true,
            partBrokenCastMult: 0.85,
            preloadMobs: Object.freeze(['巴拉卡斯']),
            group: 'dragons',
            cooldownSec: 1200,
            ticketGold: 50000,
            authenticHpMult: 1,
            atkDmgScale: 0.42,
            authenticHpOverride: 64000,
            heroicHpTarget: 72000,
            featuredDrops: Object.freeze(['arm_82', 'acc_116', 'acc_117', 'amu_str', 'amu_int', 'blt_body', 'acc_130', 'acc_131']),
            summary: '扇形火焰噴吐（繞背閃避） ／ 流星雨灼燒 ／ 火牢封位 ／ 炎龍咆哮蓄力斷招',
            breakablePart: Object.freeze({ id: 'dragon_scale', name: '炎龍逆鱗', actionLabel: '擊碎炎龍逆鱗', effectDesc: '火焰噴吐扇角縮窄（86°→56°）、全體大招傷害降 15%', thresholdRatio: 0.08 }),
            recommendedTiers: Object.freeze({ practice: 'lv75', authentic: 'lv75', heroic: 'lv75' }),
            fallbackDb: Object.freeze({
                n: '巴拉卡斯', lv: 95, s: 'L', hard: true, race: '龍', e: 'fire',
                hp: 200000, ac: -99, mr: 200, exp: 10000,
                goldMin: 20236, goldMax: 36524, atkSpd: 4,
                dmg: [5, 167], db: 420, hit: 128
            }),
            practiceStats: Object.freeze({
                lv: 65, hp: 3600, ac: -34, mr: 65, dr: 7, exp: 3600,
                goldMin: 1500, goldMax: 3600, atkSpd: 1.6, dmg: [4, 30], db: 18, hit: 34
            })
        })
    });

    var BOSS_ORDER = Object.freeze(['blackelder', 'baphomet', 'dk', 'elder', 'kurt', 'giltas', 'antaras', 'fafurion', 'lindvior', 'valakas']);

    var BOSS_GROUPS = Object.freeze([
        Object.freeze({ id: 'classic', label: '經典六王', bosses: Object.freeze(['blackelder', 'baphomet', 'dk', 'elder', 'kurt', 'giltas']) }),
        Object.freeze({ id: 'dragons', label: '亞丁四大龍', bosses: Object.freeze(['antaras', 'fafurion', 'lindvior', 'valakas']) })
    ]);

    var DIFFICULTY_TIERS = Object.freeze({
        practice: Object.freeze({
            id: 'practice',
            label: '體驗版',
            badgeColor: '#0369a1',
            allowFormalLoot: false,
            hpMult: 1,
            dmgMult: 1,
            cdMult: 1
        }),
        authentic: Object.freeze({
            id: 'authentic',
            label: '原版真身',
            badgeColor: '#6d28d9',
            allowFormalLoot: true,
            hpMult: 1,
            dmgMult: 1,
            cdMult: 1
        }),
        heroic: Object.freeze({
            id: 'heroic',
            label: '英雄強化',
            badgeColor: '#b91c1c',
            allowFormalLoot: true,
            hpMult: 1.5,
            dmgMult: 1.25,
            cdMult: 0.78
        })
    });

    var DIFFICULTY_ORDER = Object.freeze(['practice', 'authentic', 'heroic']);

    // 測試副本專用練手戰力檔位（絕不反向影響正式存檔角色）
    var SANDBOX_POWER_PRESETS = Object.freeze({
        lv35: Object.freeze({
            id: 'lv35', label: 'Lv.35 銀騎王族', shortLabel: 'Lv.35',
            lv: 35, mhp: 680, mmp: 240, ac: -24, dr: 8, mr: 30,
            meleeDmg: 28, meleeHit: 36, extraDmg: 6, meleeCrit: 12,
            int: 18, wpnDmgS: 16, wpnDmgL: 16, potions: 60, attackIntervalSec: 0.58
        }),
        lv55: Object.freeze({
            id: 'lv55', label: 'Lv.55 死騎盟主', shortLabel: 'Lv.55',
            lv: 55, mhp: 1280, mmp: 380, ac: -54, dr: 14, mr: 55,
            meleeDmg: 46, meleeHit: 62, extraDmg: 10, meleeCrit: 16,
            int: 22, wpnDmgS: 20, wpnDmgL: 20, potions: 99, attackIntervalSec: 0.48
        }),
        lv75: Object.freeze({
            id: 'lv75', label: 'Lv.75 亞丁盟主', shortLabel: 'Lv.75',
            lv: 75, mhp: 2100, mmp: 560, ac: -78, dr: 22, mr: 80,
            meleeDmg: 72, meleeHit: 86, extraDmg: 16, meleeCrit: 22,
            int: 26, wpnDmgS: 24, wpnDmgL: 24, potions: 99, attackIntervalSec: 0.40
        })
    });

    var SANDBOX_POWER_ORDER = Object.freeze(['lv35', 'lv55', 'lv75']);

    function buildSandboxHeroPreset(tierId) {
        var key = SANDBOX_POWER_PRESETS[tierId] ? tierId : 'lv55';
        var p = SANDBOX_POWER_PRESETS[key];
        return {
            powerTier: key,
            name: '亞丁王族',
            avatar: '王子',
            cls: 'royal',
            mastery: '',
            wpnKey: 'sword1',
            morph: null,
            lv: p.lv,
            mhp: p.mhp,
            mmp: p.mmp,
            ac: p.ac,
            dr: p.dr,
            mr: p.mr,
            meleeDmg: p.meleeDmg,
            meleeHit: p.meleeHit,
            extraDmg: p.extraDmg,
            meleeCrit: p.meleeCrit,
            int: p.int,
            wpnDmgS: p.wpnDmgS,
            wpnDmgL: p.wpnDmgL,
            potions: p.potions,
            attackIntervalSec: p.attackIntervalSec
        };
    }

    function recommendedSandboxTier(difficulty, bossId) {
        var bSpec = bossId ? BOSS_CATALOG[bossId] : null;
        if (bSpec && bSpec.recommendedTiers && bSpec.recommendedTiers[difficulty]) return bSpec.recommendedTiers[difficulty];
        if (difficulty === 'heroic') return 'lv75';
        if (difficulty === 'authentic') return 'lv55';
        return 'lv35';
    }

    function getBossSpec(bossIdOrMobId) {
        if (BOSS_CATALOG[bossIdOrMobId]) return BOSS_CATALOG[bossIdOrMobId];
        for (var i = 0; i < BOSS_ORDER.length; i++) {
            var sp = BOSS_CATALOG[BOSS_ORDER[i]];
            if (sp.mobId === bossIdOrMobId || sp.name === bossIdOrMobId) return sp;
        }
        return BOSS_CATALOG.baphomet;
    }

    function resolveBossCombatProfile(bossIdOrMobId, difficulty, dbMob) {
        var spec = getBossSpec(bossIdOrMobId);
        var tier = DIFFICULTY_TIERS[difficulty] || DIFFICULTY_TIERS.practice;
        if (tier.id === 'practice') {
            var ps = spec.practiceStats;
            return {
                bossId: spec.id,
                mobId: spec.mobId,
                name: spec.name,
                displayName: spec.displayName,
                lv: ps.lv,
                hp: ps.hp,
                ac: ps.ac,
                mr: ps.mr,
                dr: ps.dr,
                exp: ps.exp,
                goldMin: ps.goldMin,
                goldMax: ps.goldMax,
                atkSpd: ps.atkSpd,
                dmg: ps.dmg.slice(),
                db: ps.db,
                hit: ps.hit,
                hard: true,
                cdMult: 1,
                castDmgScale: spec.castDmgScale || 1,
                difficultyTag: 'practice',
                difficultyLabel: tier.label
            };
        }
        var src = dbMob || spec.fallbackDb;
        var baseDmg = Array.isArray(src.dmg) ? src.dmg : spec.fallbackDb.dmg;
        var isHeroic = tier.id === 'heroic';
        // 原版真身血量維持原 DB × authenticHpMult（吉爾塔斯另有 authenticHpOverride）；英雄難度改採各王專屬終局血池（避免黑長者 6 秒蒸發或死騎變 78k 沙包）
        var resolvedHp = isHeroic && spec.heroicHpTarget > 0
            ? spec.heroicHpTarget
            : (!isHeroic && spec.authenticHpOverride > 0) ? spec.authenticHpOverride : Math.max(100, Math.round(((src && src.hp) || spec.fallbackDb.hp) * tier.hpMult * (spec.authenticHpMult || 1)));
        return {
            bossId: spec.id,
            mobId: spec.mobId,
            name: (src && src.n) || spec.name,
            displayName: spec.displayName,
            lv: (src && src.lv) || spec.fallbackDb.lv,
            hp: resolvedHp,
            ac: (src && src.ac != null) ? src.ac : spec.fallbackDb.ac,
            mr: (src && src.mr != null) ? src.mr : spec.fallbackDb.mr,
            dr: (isHeroic ? 11 : 8),
            exp: Math.round(((src && src.exp) || spec.fallbackDb.exp) * (isHeroic ? 1.35 : 1)),
            goldMin: (src && src.goldMin) || spec.fallbackDb.goldMin,
            goldMax: (src && src.goldMax) || spec.fallbackDb.goldMax,
            atkSpd: (src && src.atkSpd) || spec.fallbackDb.atkSpd,
            dmg: [baseDmg[0], Math.max(baseDmg[1], Math.round(baseDmg[1] * tier.dmgMult))],
            db: Math.round(((src && src.db != null) ? src.db : spec.fallbackDb.db) * tier.dmgMult),
            hit: ((src && src.hit != null) ? src.hit : spec.fallbackDb.hit) + (isHeroic ? 8 : 0),
            hard: true,
            cdMult: tier.cdMult,
            castBaseDmg: spec.castBaseDmg || 0,
            castDmgScale: spec.castDmgScale || 1,
            atkDmgScale: spec.atkDmgScale || 1,
            difficultyTag: tier.id,
            difficultyLabel: tier.label
        };
    }

    var GRADE_ORDER = Object.freeze({ SSS: 4, S: 3, A: 2, B: 1 });

    function computeCombatGrade(opts) {
        opts = opts || {};
        var outcome = opts.outcome || 'victory';
        var hits = Math.max(0, Number(opts.castHitsTaken) || 0);
        var interrupts = Math.max(0, Number(opts.interrupts) || 0);
        var dodges = Math.max(0, Number(opts.dodges) || 0);
        var downed = Math.max(0, Number(opts.downedCount) || 0);
        if (outcome !== 'victory' || downed > 0) {
            return { rank: 'B', label: 'B 勉力苦戰', color: '#94a3b8', heroicRareMult: 1.0, castHitsTaken: hits, interrupts: interrupts, dodges: dodges };
        }
        // 與 rpg-combat.js computeHeroicRareMult 嚴格同源（1.75 / 1.35 / 1.0）
        var clean = hits === 0;
        var broke = interrupts >= 1;
        if (clean && broke) {
            return { rank: 'SSS', label: 'SSS 完美制霸', color: '#fde047', heroicRareMult: 1.75, castHitsTaken: hits, interrupts: interrupts, dodges: dodges };
        }
        if (clean || broke) {
            return { rank: 'S', label: 'S 精湛討伐', color: '#38bdf8', heroicRareMult: 1.35, castHitsTaken: hits, interrupts: interrupts, dodges: dodges };
        }
        return { rank: 'A', label: 'A 穩健通關', color: '#cbd5e1', heroicRareMult: 1.0, castHitsTaken: hits, interrupts: interrupts, dodges: dodges };
    }

    function isMajorLootDrop(dr) {
        if (!dr) return false;
        // 與 rpg-combat.js isMajorDrop 嚴格同源（不將普通裝祝福或一般材料誤計為傳說大寶）
        return !!(dr.isPity || dr.isPanacea || dr.isMajor || dr.rarity === 'epic' || dr.rarity === 'legendary');
    }

    function taipeiDateKey(nowMs) {
        var d = new Date((nowMs != null ? Number(nowMs) : Date.now()) + 8 * 3600 * 1000);
        var y = d.getUTCFullYear();
        var m = String(d.getUTCMonth() + 1).padStart(2, '0');
        var day = String(d.getUTCDate()).padStart(2, '0');
        return y + '-' + m + '-' + day;
    }

    function computeHeroicPartyHpMult(mercCount) {
        var n = Math.max(0, Math.min(7, Math.floor(Number(mercCount) || 0)));
        return Math.round((1 + n * 0.22) * 100) / 100;
    }

    function getBossFeaturedDrops(bossId, dbItems, playerObj, warehouseItems) {
        var spec = getBossSpec(bossId);
        var list = Array.isArray(spec.featuredDrops) ? spec.featuredDrops : [];
        var ownedSet = new Set();
        try {
            if (playerObj) {
                var eq = playerObj.eq || {};
                Object.keys(eq).forEach(function (k) { if (eq[k] && eq[k].id) ownedSet.add(eq[k].id); });
                (playerObj.inv || []).forEach(function (it) { if (it && it.id) ownedSet.add(it.id); });
                if (Array.isArray(playerObj.skills)) {
                    playerObj.skills.forEach(function (sk) { if (sk) ownedSet.add(sk); });
                } else if (playerObj.skills && typeof playerObj.skills === 'object') {
                    Object.keys(playerObj.skills).forEach(function (sk) { if (playerObj.skills[sk]) ownedSet.add(sk); });
                }
            }
            if (Array.isArray(warehouseItems)) {
                warehouseItems.forEach(function (it) { if (it && it.id) ownedSet.add(it.id); });
            }
        } catch (e) {}
        return list.map(function (id) {
            var def = dbItems && dbItems[id];
            var owned = ownedSet.has(id) || !!(def && def.sk && ownedSet.has(def.sk));
            return {
                id: id,
                name: (def && def.n) || id,
                owned: owned,
                isRelic: !!(def && def.relic),
                isLegend: !!(def && def.legend),
                rarity: (def && (def.relic || def.legend)) ? 'legendary' : 'epic'
            };
        });
    }

    // ---- 血盟誓約（只在英雄難度生效；只加印記，不碰掉寶率與祝福率） ----

    var OATH_ORDER = Object.freeze(['oath_frost_flask', 'oath_haste_cast', 'oath_wrath']);

    var OATH_CATALOG = Object.freeze({
        oath_frost_flask: Object.freeze({
            id: 'oath_frost_flask', label: '斷水霜蝕',
            shortDesc: '常駐藥水霜化（補血減半）且單場限飲 5 瓶',
            sigilBonus: 1, heroicOnly: true, potionLimit: 5, permaFrost: true
        }),
        oath_haste_cast: Object.freeze({
            id: 'oath_haste_cast', label: '疾詠壓迫',
            shortDesc: '首領技能冷卻加快 25%、詠唱縮短 12%',
            sigilBonus: 1, heroicOnly: true, cdMultScale: 0.75, castTimeScale: 0.88
        }),
        oath_wrath: Object.freeze({
            id: 'oath_wrath', label: '狂怒重創',
            shortDesc: '首領普攻與大招傷害提高 35%',
            sigilBonus: 1, heroicOnly: true, dmgMultScale: 1.35, castFloorScale: 1.3125
        })
    });

    function normalizeOathIds(oathIds, difficulty) {
        if (difficulty !== 'heroic' || !Array.isArray(oathIds)) return [];
        return OATH_ORDER.filter(function (id) { return oathIds.indexOf(id) >= 0; });
    }

    /**
     * 純函式：回傳套用誓約後的首領數值拷貝，不動傳入的 profile
     */
    function applyOathsToBossProfile(profile, oathIds) {
        var out = Object.assign({}, profile);
        var ids = normalizeOathIds(oathIds, out.difficultyTag || 'heroic');
        if (Array.isArray(out.dmg)) out.dmg = out.dmg.slice();
        if (ids.indexOf('oath_haste_cast') >= 0) {
            var haste = OATH_CATALOG.oath_haste_cast;
            out.cdMult = Number(((out.cdMult || 1) * haste.cdMultScale).toFixed(4));
            out.oathCastTimeScale = haste.castTimeScale;
        }
        if (ids.indexOf('oath_wrath') >= 0) {
            var wrath = OATH_CATALOG.oath_wrath;
            // dmg 是「骰數 d 面數」：只放大面數（與英雄 dmgMult 同一作法），骰數一起乘會變成約 1.8 倍
            if (out.dmg) out.dmg[1] = Math.round(out.dmg[1] * wrath.dmgMultScale);
            out.db = Math.round((out.db || 0) * wrath.dmgMultScale);
            out.castDmgScale = Number(((out.castDmgScale || 1) * wrath.dmgMultScale).toFixed(4));
            out.castFloorScale = wrath.castFloorScale;
        }
        out.activeOaths = ids;
        return out;
    }

    // ---- 討伐印記（跟角色走，存 player.modBossSigils = { counts, exchanged, migrated }） ----

    // 兌換價依表定掉率：1% 以上 24 枚、0.1%～未滿 1% 60 枚；未滿 0.1% 與 100% 必掉不開放
    var SIGIL_EXCHANGE_COSTS = Object.freeze({
        blackelder: Object.freeze({
            wpn_mana_orb: 60, arm_84: 24, arm_96: 24, bk_thunder: 24, acc_125: 24, acc_130: 60
        }),
        baphomet: Object.freeze({
            wpn_powerless_baphomet: 60, amr_baphomet: 24, bk_summon: 60, bk_earthquake: 24, arm_88: 60
        }),
        dk: Object.freeze({
            wpn_dk_flameblade: 60, bk_counter_barrier: 60, hlm_dk: 24, amr_dk: 24, glv_dk: 24, bot_dk: 24
        }),
        elder: Object.freeze({
            bk_thunder: 60, bk_heal2: 60, arm_87: 60
        }),
        kurt: Object.freeze({
            wpn_kurt_sword: 60, hlm_kurt: 24, amr_kurt: 24, arm_101: 24, arm_97: 24, bk_shock_stun: 24
        }),
        giltas: Object.freeze({
            wpn_giltas_sword: 60, wpn_giltas_wand: 60, wpn_rotten_longbow: 60, shd_rebel: 60,
            bk_meteor: 24, bk_disintegrate: 24, bk_heal_energy_storm: 24
        }),
        antaras: Object.freeze({
            arm_81: 60, acc_116: 60, acc_117: 60, arm_88: 24,
            bk_counter_barrier: 24, bk_resurrection: 24, acc_121: 24, acc_122: 24
        }),
        fafurion: Object.freeze({
            arm_80: 60, acc_116: 60, acc_117: 60, arm_88: 24,
            bk_counter_barrier: 24, bk_blizzard: 24, bk_elf_eleres: 24, acc_120: 24
        }),
        lindvior: Object.freeze({
            arm_83: 24, bk_dark_armorbreak: 24, acc_116: 24, acc_117: 24,
            arm_88: 24, bk_invisible: 24, wpn_crimson_spear: 24, wpn_claw_abyss: 24
        }),
        valakas: Object.freeze({
            arm_82: 60, acc_116: 60, acc_117: 60, amu_str: 60, amu_int: 60,
            blt_body: 24, acc_130: 24, acc_131: 24
        })
    });

    var SIGILS_PER_HEROIC_CLEAR = 2;

    function computeSigilReward(opts) {
        opts = opts || {};
        var spec = getBossSpec(opts.bossId);
        var base = 0;
        var oathBonus = 0;
        if (opts.formalMode && opts.difficulty === 'authentic') {
            base = 1;
        } else if (opts.formalMode && opts.difficulty === 'heroic') {
            base = opts.gradeRank === 'SSS' ? 3 : SIGILS_PER_HEROIC_CLEAR;
            oathBonus = normalizeOathIds(opts.oathIds, 'heroic').length;
        }
        // 破壞部位 +1：只加在本來就有印記的場次（正式模式的真身／英雄）
        var partBreakBonus = base > 0 && opts.partBroken ? 1 : 0;
        var reward = { bossId: spec.id, base: base, oathBonus: oathBonus, count: base + oathBonus + partBreakBonus };
        // 沒有加成時設為不可列舉：讀取仍是 0，但逐欄比對時維持 v4.3 的四欄形狀
        Object.defineProperty(reward, 'partBreakBonus', { value: partBreakBonus, enumerable: partBreakBonus > 0, writable: true, configurable: true });
        return reward;
    }

    function hasOwn(obj, key) {
        return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function toSigilCount(v) {
        var n = Math.floor(Number(v));
        return Number.isSafeInteger(n) && n > 0 ? n : 0;
    }

    // 牽涉帳目時不可用 getBossSpec：它查不到會退回巴風特，會把印記記到別的王頭上
    function resolveSigilBossId(bossId) {
        if (BOSS_ORDER.indexOf(bossId) >= 0) return bossId;
        for (var i = 0; i < BOSS_ORDER.length; i++) {
            if (BOSS_CATALOG[BOSS_ORDER[i]].mobId === bossId) return BOSS_ORDER[i];
        }
        return null;
    }

    function getSigilState(playerObj, bossId) {
        var src = playerObj && playerObj.modBossSigils;
        if (!src || typeof src !== 'object') src = {};
        var counts = {};
        var exchanged = {};
        BOSS_ORDER.forEach(function (id) {
            counts[id] = hasOwn(src.counts, id) ? toSigilCount(src.counts[id]) : 0;
            exchanged[id] = hasOwn(src.exchanged, id) && Array.isArray(src.exchanged[id]) ? src.exchanged[id].slice() : [];
        });
        var bid = bossId ? resolveSigilBossId(bossId) : null;
        return {
            counts: counts,
            exchanged: exchanged,
            migrated: src.migrated === true,
            count: bossId ? (counts[bid] || 0) : undefined
        };
    }

    function judgeExchange(playerObj, cost, have, owned, exchanged) {
        if (!playerObj || !playerObj.cls) return 'no_player';
        if (!(cost > 0)) return 'not_exchangeable';
        if (owned) return 'already_owned';
        if (exchanged) return 'already_exchanged';
        return have < cost ? 'insufficient_sigils' : 'ok';
    }

    function getBossSigilCatalog(bossId, dbItems, playerObj, warehouseItems) {
        var bid = resolveSigilBossId(bossId);
        if (!bid) return [];
        var costs = SIGIL_EXCHANGE_COSTS[bid];
        var st = getSigilState(playerObj, bid);
        return getBossFeaturedDrops(bid, dbItems, playerObj, warehouseItems).filter(function (it) {
            return hasOwn(costs, it.id);
        }).map(function (it) {
            var exchanged = st.exchanged[bid].indexOf(it.id) >= 0;
            var reason = judgeExchange(playerObj, costs[it.id], st.count, it.owned, exchanged);
            return {
                id: it.id,
                name: it.name,
                cost: costs[it.id],
                rarity: it.rarity,
                isRelic: it.isRelic,
                isLegend: it.isLegend,
                owned: it.owned,
                exchanged: exchanged,
                canExchange: reason === 'ok',
                reason: reason
            };
        });
    }

    function quoteExchange(bossId, itemId, playerObj, dbItems, warehouseItems) {
        var bid = resolveSigilBossId(bossId);
        var row = null;
        getBossSigilCatalog(bid, dbItems, playerObj, warehouseItems).forEach(function (it) {
            if (it.id === itemId) row = it;
        });
        var have = bid ? getSigilState(playerObj, bid).count : 0;
        var reason = row ? row.reason : judgeExchange(playerObj, 0, have, false, false);
        var cost = row ? row.cost : 0;
        return {
            ok: reason === 'ok',
            bossId: bid || bossId,
            itemId: itemId,
            name: row ? row.name : itemId,
            cost: cost,
            have: have,
            after: reason === 'ok' ? have - cost : have,
            reason: reason
        };
    }

    /**
     * 印記上線前的英雄通關一次性補發（每場 2 枚）；只試算，入帳由存檔橋接負責
     */
    function computeLegacySigilBackfill(ledgerState, playerObj) {
        if (!playerObj || getSigilState(playerObj).migrated) return { needed: false, total: 0, grants: {} };
        var bosses = (ledgerState && ledgerState.bosses) || {};
        var grants = {};
        var total = 0;
        BOSS_ORDER.forEach(function (id) {
            var n = toSigilCount(bosses[id] && bosses[id].heroicClears) * SIGILS_PER_HEROIC_CLEAR;
            if (n > 0) grants[id] = n;
            total += n;
        });
        return { needed: true, total: total, grants: grants };
    }

    // ---- 王蹤情報（跟角色走，存 player.modBossIntel = { 王 id: 0|1 }；每王上限 1 份、不過期） ----

    /**
     * 放置端擊殺的怪是不是六王本尊。只認完整的 id 或名稱，
     * 「象牙塔黑長者」「炎魔的巴風特」這類變體不算
     */
    function matchIdleBossId(mob) {
        if (!mob) return null;
        for (var i = 0; i < BOSS_ORDER.length; i++) {
            var spec = BOSS_CATALOG[BOSS_ORDER[i]];
            if (mob.id === spec.mobId || mob.n === spec.name) return spec.id;
        }
        return null;
    }

    function getBossIntelState(playerObj, bossId) {
        var src = playerObj && playerObj.modBossIntel;
        var counts = {};
        var total = 0;
        BOSS_ORDER.forEach(function (id) {
            counts[id] = hasOwn(src, id) ? Math.min(1, toSigilCount(src[id])) : 0;
            total += counts[id];
        });
        return {
            counts: counts,
            has: bossId ? counts[resolveSigilBossId(bossId)] >= 1 : undefined,
            total: total
        };
    }

    /**
     * 線上擊殺原版六王本尊時記下 1 份情報（由 js/05 killMob 呼叫）。離線補跑、沙盒與唯讀分頁一律不發
     */
    function grantIdleBossIntel(playerObj, mob, opts) {
        opts = opts || {};
        var skip = function (reason) { return { ok: false, granted: false, reason: reason }; };
        if (!playerObj || !playerObj.cls || playerObj.dead) return skip('no_player');
        var offline = opts.isOfflineSim === undefined
            ? (typeof window !== 'undefined' && !!window.__afkKillTally)
            : opts.isOfflineSim === true;
        if (offline) return skip('offline_skipped');
        var sandbox = opts.sandboxRules || root.MOD_SANDBOX_RULES;
        if (sandbox && typeof sandbox.isActive === 'function' && sandbox.isActive()) return skip('sandbox_active');
        var runtime = opts.runtime || root.MOD_RUNTIME;
        if (runtime && typeof runtime.canWriteNow === 'function') {
            var gate = runtime.canWriteNow();
            if (!gate || !gate.ok) return skip('not_active_writer');
        }

        var bossId = matchIdleBossId(mob);
        if (!bossId) return { ok: true, granted: false, reason: 'not_target_boss' };
        if (getBossIntelState(playerObj, bossId).has) return { ok: true, granted: false, bossId: bossId, reason: 'already_full' };

        var store = playerObj.modBossIntel;
        if (!store || typeof store !== 'object' || Array.isArray(store)) store = playerObj.modBossIntel = {};
        store[bossId] = 1;
        var spec = BOSS_CATALOG[bossId];
        if (typeof opts.logSys === 'function') {
            opts.logSys('<span class="font-bold" style="color:#7dd3fc">【王蹤情報】已掌握《' + spec.displayName + '》行蹤，下次討伐殿堂可免費跳過冷卻 1 次！</span>');
        }
        // 頭目擊殺後核心自己會存檔；長老在原版不是頭目，要在這裡補存
        if (!mob.boss && typeof opts.saveGame === 'function') opts.saveGame();
        return { ok: true, granted: true, bossId: bossId, displayName: spec.displayName };
    }

    // ---- 亞丁連戰試煉（多王連戰＋關間祝福） ----

    var BOSS_RUSH_ORDER = Object.freeze(['trio', 'hexad', 'dragons']);

    var BOSS_RUSH_CATALOG = Object.freeze({
        trio: Object.freeze({
            id: 'trio', name: '三王初試煉', shortName: '三王連戰',
            bosses: Object.freeze(['blackelder', 'baphomet', 'kurt']),
            cooldownSec: 1800, ticketGold: 50000, clearBonusPerBoss: 2,
            summary: '黑長者 → 巴風特 → 克特｜每關結束 3 選 1 天堂祝福，全通各王印記 +2'
        }),
        hexad: Object.freeze({
            id: 'hexad', name: '六王終極連戰', shortName: '六王連戰',
            bosses: Object.freeze(['elder', 'blackelder', 'baphomet', 'kurt', 'dk', 'giltas']),
            cooldownSec: 3600, ticketGold: 150000, clearBonusPerBoss: 3,
            summary: '長老 → 黑長者 → 巴風特 → 克特 → 死騎 → 吉爾塔斯｜全通六王印記各 +3'
        }),
        dragons: Object.freeze({
            id: 'dragons', name: '亞丁四大龍終極連戰', shortName: '四龍連戰',
            bosses: Object.freeze(['antaras', 'fafurion', 'lindvior', 'valakas']),
            cooldownSec: 3600, ticketGold: 200000, clearBonusPerBoss: 3,
            summary: '地龍安塔瑞斯 → 水龍法利昂 → 風龍林德拜爾 → 火龍巴拉卡斯｜全通四龍印記各 +3'
        })
    });

    // 祝福只在當輪連戰有效，數值只進戰鬥引擎，不寫進角色存檔；maxStacks 為同一張最多生效幾層
    var RUSH_BLESSING_ORDER = Object.freeze([
        'bless_stagger_ext', 'bless_part_breaker', 'bless_vamp_strike',
        'bless_mana_spring', 'bless_tactical_haste', 'bless_holy_aegis',
        'bless_berserk_fury', 'bless_ally_rally', 'bless_elixir_refill'
    ]);

    var RUSH_BLESSING_CATALOG = Object.freeze({
        bless_stagger_ext: Object.freeze({
            id: 'bless_stagger_ext', name: '破綻延時卷軸', tag: '破綻', maxStacks: 1,
            shortDesc: '斷招破綻延長 +1.5 秒、破綻增傷提升至 1.75×', color: '#facc15',
            effect: Object.freeze({ staggerBonusSec: 1.5, staggerMultBonus: 0.25 })
        }),
        bless_part_breaker: Object.freeze({
            id: 'bless_part_breaker', name: '破甲重擊卷軸', tag: '破壞', maxStacks: 1,
            shortDesc: '破綻期間對部位破壞傷害 +65%', color: '#fb923c',
            effect: Object.freeze({ partDmgMult: 1.65 })
        }),
        bless_vamp_strike: Object.freeze({
            id: 'bless_vamp_strike', name: '嗜血吸血卷軸', tag: '續航', maxStacks: 2,
            shortDesc: '主角攻擊造成傷害 5% 轉為生命回復（單次上限 90）', color: '#f43f5e',
            effect: Object.freeze({ lifestealPct: 0.05, lifestealCap: 90 })
        }),
        bless_mana_spring: Object.freeze({
            id: 'bless_mana_spring', name: '魔力湧泉卷軸', tag: '技能', maxStacks: 1,
            shortDesc: '每秒額外回魔 +14 MP、技能冷卻縮短 18%', color: '#38bdf8',
            effect: Object.freeze({ mpRegenBonus: 14, skillCdMult: 0.82 })
        }),
        bless_tactical_haste: Object.freeze({
            id: 'bless_tactical_haste', name: '瞬步號令卷軸', tag: '戰術', maxStacks: 2,
            shortDesc: '[Q] 瞬移、[E] 護盾、[V] 散開冷卻縮短 30%', color: '#a855f7',
            effect: Object.freeze({ tacCdMult: 0.70 })
        }),
        bless_holy_aegis: Object.freeze({
            id: 'bless_holy_aegis', name: '神聖庇護卷軸', tag: '防禦', maxStacks: 2,
            shortDesc: '主角與全體同行夥伴承受傷害降低 18%', color: '#fde047',
            effect: Object.freeze({ dmgTakenMult: 0.82 })
        }),
        bless_berserk_fury: Object.freeze({
            id: 'bless_berserk_fury', name: '狂戰血氣卷軸', tag: '爆發', maxStacks: 1,
            shortDesc: '主角暴擊率 +15%、最終傷害 +20%', color: '#ef4444',
            effect: Object.freeze({ critBonus: 15, finalDmgMult: 1.20 })
        }),
        bless_ally_rally: Object.freeze({
            id: 'bless_ally_rally', name: '血盟誓師卷軸', tag: '團隊', maxStacks: 1,
            shortDesc: '同行傭兵／寵物／召喚獸傷害 +35%、過關額外回血 +20%', color: '#4ade80',
            effect: Object.freeze({ allyDmgMult: 1.35, stageHealBonusPct: 0.20 })
        }),
        bless_elixir_refill: Object.freeze({
            id: 'bless_elixir_refill', name: '白水補給卷軸', tag: '補給', maxStacks: 1,
            shortDesc: '立即回復 60% 生命與魔力、斷水誓約限飲上限 +3 瓶', color: '#60a5fa',
            effect: Object.freeze({ instantHealPct: 0.60, extraPotions: 3 })
        })
    });

    // 各效果的中性值、疊加方式與上限（limit：加總類與增傷類為最大值，減免類為最小值）
    var RUSH_MOD_RULES = Object.freeze({
        staggerBonusSec: { base: 0, limit: 3 },
        staggerMultBonus: { base: 0, limit: 0.5 },
        partDmgMult: { base: 1, limit: 2.5 },
        lifestealPct: { base: 0, limit: 0.1 },
        lifestealCap: { base: 0, limit: 180 },
        mpRegenBonus: { base: 0, limit: 28 },
        skillCdMult: { base: 1, limit: 0.55 },
        tacCdMult: { base: 1, limit: 0.45 },
        dmgTakenMult: { base: 1, limit: 0.55 },
        critBonus: { base: 0, limit: 30 },
        finalDmgMult: { base: 1, limit: 1.5 },
        allyDmgMult: { base: 1, limit: 1.8 },
        stageHealBonusPct: { base: 0, limit: 0.4 },
        extraPotions: { base: 0, limit: 6 }
    });

    // 查不到就回 null，不退回預設連戰，避免冷卻與印記記錯對象
    function getRushSpec(rushId) {
        return BOSS_RUSH_ORDER.indexOf(rushId) >= 0 ? BOSS_RUSH_CATALOG[rushId] : null;
    }

    /**
     * 不重複抽出 count 張祝福：先抽還沒拿過的，不夠才用已持有的補齊
     */
    function rollRushBlessingChoices(ownedIds, rngFn, count) {
        var rnd = typeof rngFn === 'function' ? rngFn : Math.random;
        var owned = Array.isArray(ownedIds) ? ownedIds : [];
        var want = Math.min(RUSH_BLESSING_ORDER.length, Math.max(1, Math.floor(Number(count)) || 3));
        var fresh = RUSH_BLESSING_ORDER.filter(function (id) { return owned.indexOf(id) < 0; });
        var rest = RUSH_BLESSING_ORDER.filter(function (id) { return owned.indexOf(id) >= 0; });
        var out = [];
        while (out.length < want) {
            var pool = fresh.length ? fresh : rest;
            var at = Math.max(0, Math.min(pool.length - 1, Math.floor(rnd() * pool.length)));
            out.push(RUSH_BLESSING_CATALOG[pool.splice(at, 1)[0]]);
        }
        return out;
    }

    /**
     * 純函式：祝福 ID 陣列 → 戰鬥引擎用的數值。加成類相加、倍率類相乘，超過上限就夾住；
     * 同一張超過 maxStacks 的層數與不認得的 ID 一律略過
     */
    function aggregateRushBlessings(blessingIds) {
        var mods = {};
        var keys = Object.keys(RUSH_MOD_RULES);
        var stacks = {};
        keys.forEach(function (k) { mods[k] = RUSH_MOD_RULES[k].base; });
        (Array.isArray(blessingIds) ? blessingIds : []).forEach(function (id) {
            if (RUSH_BLESSING_ORDER.indexOf(id) < 0) return;
            stacks[id] = (stacks[id] || 0) + 1;
            if (stacks[id] > RUSH_BLESSING_CATALOG[id].maxStacks) return;
            var eff = RUSH_BLESSING_CATALOG[id].effect;
            keys.forEach(function (k) {
                if (eff[k] == null) return;
                mods[k] = RUSH_MOD_RULES[k].base === 1 ? mods[k] * eff[k] : mods[k] + eff[k];
            });
        });
        keys.forEach(function (k) {
            var rule = RUSH_MOD_RULES[k];
            var capped = rule.limit < rule.base ? Math.max(rule.limit, mods[k]) : Math.min(rule.limit, mods[k]);
            mods[k] = Number(capped.toFixed(4));
        });
        return mods;
    }

    /**
     * 全通加發的印記；練習版與非正式場次一律沒有
     */
    function computeRushClearBonusMap(rushId, difficulty, formalMode) {
        var spec = getRushSpec(rushId);
        var tier = DIFFICULTY_TIERS[difficulty];
        var map = {};
        if (!spec || !formalMode || !tier || !tier.allowFormalLoot) return map;
        spec.bosses.forEach(function (id) { map[id] = spec.clearBonusPerBoss; });
        return map;
    }

    /**
     * 經濟冷卻、非酋保底與個人通關紀錄帳本（寫入 localStorage，極輕量且異常安全）
     * 支援選填 scopeKey（依角色／存檔位分帳；未傳時維持原 LEDGER_STORAGE_KEY 相容既有呼叫與測試）
     */
    function createBossHallLedger(storageArg, scopeKeyArg, opts) {
        var storage = storageArg !== undefined ? storageArg : (typeof localStorage !== 'undefined' ? localStorage : null);
        var defaultReadOnly = !!(opts && opts.readOnly);
        var scopeKey = scopeKeyArg ? String(scopeKeyArg).replace(/[^a-zA-Z0-9_\-\u4e00-\u9fff]/g, '_').slice(0, 48) : '';

        function resolveStorageKey() {
            return scopeKey ? ('mod_boss_hall_ledger_v2_' + scopeKey) : LEDGER_STORAGE_KEY;
        }

        function setScopeKey(nextScope) {
            scopeKey = nextScope ? String(nextScope).replace(/[^a-zA-Z0-9_\-\u4e00-\u9fff]/g, '_').slice(0, 48) : '';
            return resolveStorageKey();
        }

        function createEmptyRushRecord() {
            return { lastFormalClearAt: 0, formalClears: 0, practiceClears: 0, dailyRushCount: 0, dailyRushDate: '', bestClearSec: {} };
        }

        function createEmptyState() {
            var bosses = {};
            for (var i = 0; i < BOSS_ORDER.length; i++) {
                bosses[BOSS_ORDER[i]] = {
                    lastFormalClearAt: 0,
                    formalClears: 0,
                    practiceClears: 0,
                    heroicClears: 0,
                    heroicPity: 0,
                    dailyRushCount: 0,
                    dailyRushDate: '',
                    bestClearSec: {},
                    bestGrade: {}
                };
            }
            var rush = {};
            BOSS_RUSH_ORDER.forEach(function (id) { rush[id] = createEmptyRushRecord(); });
            return { version: 2, bosses: bosses, rush: rush, history: [] };
        }

        function loadState(readOnly) {
            var isRo = readOnly !== undefined ? !!readOnly : defaultReadOnly;
            var base = createEmptyState();
            if (!storage || typeof storage.getItem !== 'function') return applyCompensationsToState(base, isRo);
            try {
                var key = resolveStorageKey();
                var raw = storage.getItem(key);
                // 分角帳本首次讀取：若舊共用帳本有資料且尚未標記遷移，平滑繼承一次（唯讀模式只讀不寫）
                if (!raw && scopeKey) {
                    var migratedFlag = storage.getItem('mod_boss_hall_ledger_migrated_v2');
                    var legacyRaw = !migratedFlag ? storage.getItem(LEDGER_STORAGE_KEY) : null;
                    if (legacyRaw) {
                        raw = legacyRaw;
                        if (!isRo) {
                            try {
                                storage.setItem(key, legacyRaw);
                                storage.setItem('mod_boss_hall_ledger_migrated_v2', scopeKey);
                            } catch (eMig) {}
                        }
                    }
                }
                if (!raw) return applyCompensationsToState(base, isRo);
                var parsed = JSON.parse(raw);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    base._corrupted = true;
                    return applyCompensationsToState(base, isRo);
                }
                if (parsed.bosses && typeof parsed.bosses === 'object') {
                    for (var i = 0; i < BOSS_ORDER.length; i++) {
                        var bid = BOSS_ORDER[i];
                        var src = parsed.bosses[bid];
                        if (src && typeof src === 'object') {
                            base.bosses[bid] = {
                                lastFormalClearAt: Number(src.lastFormalClearAt) || 0,
                                formalClears: Number(src.formalClears) || 0,
                                practiceClears: Number(src.practiceClears) || 0,
                                heroicClears: Number(src.heroicClears) || 0,
                                heroicPity: Math.max(0, Math.min(PITY_THRESHOLD - 1, Number(src.heroicPity) || 0)),
                                dailyRushCount: Math.max(0, Number(src.dailyRushCount) || 0),
                                dailyRushDate: String(src.dailyRushDate || ''),
                                bestClearSec: (src.bestClearSec && typeof src.bestClearSec === 'object') ? Object.assign({}, src.bestClearSec) : {},
                                bestGrade: (src.bestGrade && typeof src.bestGrade === 'object') ? Object.assign({}, src.bestGrade) : {}
                            };
                        }
                    }
                }
                BOSS_RUSH_ORDER.forEach(function (rid) {
                    var rs = parsed.rush && parsed.rush[rid]; // 舊帳本沒有這一段，維持空紀錄
                    if (!rs || typeof rs !== 'object') return;
                    base.rush[rid] = {
                        lastFormalClearAt: Number(rs.lastFormalClearAt) || 0,
                        formalClears: Math.max(0, Number(rs.formalClears) || 0),
                        practiceClears: Math.max(0, Number(rs.practiceClears) || 0),
                        dailyRushCount: Math.max(0, Number(rs.dailyRushCount) || 0),
                        dailyRushDate: String(rs.dailyRushDate || ''),
                        bestClearSec: (rs.bestClearSec && typeof rs.bestClearSec === 'object') ? Object.assign({}, rs.bestClearSec) : {}
                    };
                });
                if (Array.isArray(parsed.history)) {
                    base.history = parsed.history.slice(0, 10);
                }
            } catch (e) {
                base._corrupted = true;
            }
            return applyCompensationsToState(base, isRo);
        }

        function peekState() {
            return loadState(true);
        }

        function saveState(st) {
            if (!storage || typeof storage.setItem !== 'function') return false;
            try {
                storage.setItem(resolveStorageKey(), JSON.stringify(st));
                return true;
            } catch (e) {
                return false;
            }
        }

        function getBossRecord(bossId) {
            var st = loadState();
            var spec = getBossSpec(bossId);
            return st.bosses[spec.id] || createEmptyState().bosses[spec.id];
        }

        function getCooldownLeftSec(bossId, nowMs) {
            var spec = getBossSpec(bossId);
            var rec = getBossRecord(spec.id);
            if (!rec.lastFormalClearAt) return 0;
            var now = nowMs != null ? Number(nowMs) : Date.now();
            // 防系統時鐘往回調導致未來時間戳卡住超長冷卻
            if (rec.lastFormalClearAt > now + 5000) return 0;
            var elapsedSec = Math.max(0, (now - rec.lastFormalClearAt) / 1000);
            return Math.max(0, Math.ceil(spec.cooldownSec - elapsedSec));
        }

        function getRushTicketCost(bossId, nowMs) {
            var spec = getBossSpec(bossId);
            var rec = getBossRecord(spec.id);
            var today = taipeiDateKey(nowMs);
            var cnt = (rec.dailyRushDate === today) ? (rec.dailyRushCount || 0) : 0;
            return Math.round(spec.ticketGold * Math.pow(2, Math.min(8, cnt)));
        }

        function consumeRushTicket(bossId, nowMs) {
            var spec = getBossSpec(bossId);
            var st = loadState();
            var rec = st.bosses[spec.id];
            var prevSnapshot = { dailyRushDate: rec.dailyRushDate, dailyRushCount: rec.dailyRushCount };
            var today = taipeiDateKey(nowMs);
            if (rec.dailyRushDate !== today) {
                rec.dailyRushDate = today;
                rec.dailyRushCount = 0;
            }
            rec.dailyRushCount += 1;
            if (!saveState(st)) {
                rec.dailyRushDate = prevSnapshot.dailyRushDate;
                rec.dailyRushCount = prevSnapshot.dailyRushCount;
                return { ok: false, persisted: false, reason: 'ledger_save_failed', dailyRushCount: rec.dailyRushCount, nextCost: getRushTicketCost(spec.id, nowMs) };
            }
            return { ok: true, persisted: true, prevSnapshot: prevSnapshot, dailyRushCount: rec.dailyRushCount, nextCost: getRushTicketCost(spec.id, nowMs) };
        }

        var pendingCompensations = Object.create(null);
        function getCompBucket(create) {
            var sk = resolveStorageKey();
            if (!pendingCompensations[sk] && create) {
                pendingCompensations[sk] = { bossTickets: Object.create(null), rushTickets: Object.create(null), rushClaims: Object.create(null) };
            }
            return pendingCompensations[sk] || null;
        }
        function applyCompensationsToState(st, readOnly) {
            var b = getCompBucket(false);
            if (!b || !st) return st;
            var dirtyComp = false;
            var bk = Object.keys(b.bossTickets);
            for (var i = 0; i < bk.length; i++) {
                var bid = bk[i];
                if (st.bosses && st.bosses[bid]) {
                    st.bosses[bid].dailyRushDate = b.bossTickets[bid].dailyRushDate;
                    st.bosses[bid].dailyRushCount = b.bossTickets[bid].dailyRushCount;
                    dirtyComp = true;
                }
            }
            var rk = Object.keys(b.rushTickets);
            for (var j = 0; j < rk.length; j++) {
                var rid = rk[j];
                if (st.rush && st.rush[rid]) {
                    st.rush[rid].dailyRushDate = b.rushTickets[rid].dailyRushDate;
                    st.rush[rid].dailyRushCount = b.rushTickets[rid].dailyRushCount;
                    dirtyComp = true;
                }
            }
            var ck = Object.keys(b.rushClaims);
            for (var k = 0; k < ck.length; k++) {
                var cid = ck[k];
                if (st.rush && st.rush[cid]) {
                    st.rush[cid].lastFormalClearAt = b.rushClaims[cid];
                    dirtyComp = true;
                }
            }
            // 若儲存空間已恢復且非唯讀模式，順手把待還原狀態落盤並清掉補償表
            if (!readOnly && dirtyComp && saveState(st)) {
                delete pendingCompensations[resolveStorageKey()];
            }
            return st;
        }

        function restoreRushTicket(bossId, prevSnapshot) {
            if (!prevSnapshot) return false;
            var spec = getBossSpec(bossId);
            var st = loadState();
            var rec = st.bosses[spec.id];
            rec.dailyRushDate = prevSnapshot.dailyRushDate;
            rec.dailyRushCount = prevSnapshot.dailyRushCount;
            if (saveState(st)) {
                var b = getCompBucket(false);
                if (b && b.bossTickets) delete b.bossTickets[spec.id];
                return true;
            }
            // P0-B：還原寫檔再次失敗時寫入記憶體補償，避免當下讀回舊磁碟造成急襲次數多算
            getCompBucket(true).bossTickets[spec.id] = { dailyRushDate: prevSnapshot.dailyRushDate, dailyRushCount: prevSnapshot.dailyRushCount };
            return false;
        }

        function canEnterFormal(bossId, difficulty, nowMs, playerGold) {
            var spec = getBossSpec(bossId);
            var tier = DIFFICULTY_TIERS[difficulty] || DIFFICULTY_TIERS.practice;
            var stAll = loadState();
            if (stAll && stAll._corrupted) {
                return { ok: false, reason: 'ledger_unreadable', cooldownLeftSec: 0, ticketGold: spec.ticketGold, rushTicketGold: spec.ticketGold, dailyRushCount: 0, pityCount: 0, pityThreshold: PITY_THRESHOLD, pityReady: false, canPayTicket: false };
            }
            var rec = (stAll && stAll.bosses && stAll.bosses[spec.id]) || createEmptyState().bosses[spec.id];
            var today = taipeiDateKey(nowMs);
            var dailyRushCount = (rec.dailyRushDate === today) ? (rec.dailyRushCount || 0) : 0;
            var rushTicketGold = Math.round(spec.ticketGold * Math.pow(2, Math.min(8, dailyRushCount)));
            var pityCount = rec.heroicPity || 0;
            var pityReady = (tier.id === 'heroic' && pityCount >= PITY_THRESHOLD - 1);
            if (!tier.allowFormalLoot) {
                return {
                    ok: false,
                    reason: 'practice_tier_no_formal_loot',
                    cooldownLeftSec: 0,
                    ticketGold: spec.ticketGold,
                    rushTicketGold: rushTicketGold,
                    dailyRushCount: dailyRushCount,
                    pityCount: pityCount,
                    pityThreshold: PITY_THRESHOLD,
                    pityReady: false,
                    canPayTicket: false
                };
            }
            var cdLeft = 0;
            if (rec.lastFormalClearAt) {
                var nowT = nowMs != null ? Number(nowMs) : Date.now();
                if (rec.lastFormalClearAt <= nowT + 5000) cdLeft = Math.max(0, Math.ceil(spec.cooldownSec - Math.max(0, (nowT - rec.lastFormalClearAt) / 1000)));
            }
            var gold = Number(playerGold) || 0;
            if (cdLeft > 0) {
                return {
                    ok: false,
                    reason: 'cooldown_active',
                    cooldownLeftSec: cdLeft,
                    ticketGold: spec.ticketGold,
                    rushTicketGold: rushTicketGold,
                    dailyRushCount: dailyRushCount,
                    pityCount: pityCount,
                    pityThreshold: PITY_THRESHOLD,
                    pityReady: pityReady,
                    canPayTicket: gold >= rushTicketGold
                };
            }
            return {
                ok: true,
                reason: 'ready',
                cooldownLeftSec: 0,
                ticketGold: spec.ticketGold,
                rushTicketGold: rushTicketGold,
                dailyRushCount: dailyRushCount,
                pityCount: pityCount,
                pityThreshold: PITY_THRESHOLD,
                pityReady: pityReady,
                canPayTicket: gold >= rushTicketGold
            };
        }

        function recordVictory(bossId, difficulty, report, nowMs, isFormal) {
            // 嚴禁查不到王時退回巴風特污染冷卻與最佳紀錄（如傲慢之塔／未知 bossId）
            var spec = BOSS_CATALOG[bossId] || null;
            if (!spec && bossId) {
                for (var bi = 0; bi < BOSS_ORDER.length; bi++) {
                    var cand = BOSS_CATALOG[BOSS_ORDER[bi]];
                    if (cand && (cand.mobId === bossId || cand.name === bossId)) { spec = cand; break; }
                }
            }
            if (!spec) {
                return { skipped: true, reason: 'unknown_boss', isNewRecord: false, prevBestSec: null, bestSec: null, bestGrade: 'A', pityCount: 0, pityThreshold: PITY_THRESHOLD, pityReset: false, cooldownLeftSec: 0 };
            }
            var tier = DIFFICULTY_TIERS[difficulty] || DIFFICULTY_TIERS.practice;
            var st = loadState();
            var rec = st.bosses[spec.id];
            var now = nowMs != null ? Number(nowMs) : Date.now();
            var sec = Math.max(0.5, Number(report && report.elapsedSec) || 0.5);
            var prevBest = rec.bestClearSec[tier.id] != null ? Number(rec.bestClearSec[tier.id]) : null;
            var isNewRecord = (prevBest == null || sec < prevBest);
            if (isNewRecord) {
                rec.bestClearSec[tier.id] = +sec.toFixed(2);
            }
            var rank = report && report.grade && report.grade.rank ? report.grade.rank : null;
            if (rank && (GRADE_ORDER[rank] || 0) > (GRADE_ORDER[rec.bestGrade[tier.id]] || 0)) {
                rec.bestGrade[tier.id] = rank;
            }
            var pityReset = false;
            if (isFormal && tier.allowFormalLoot) {
                rec.lastFormalClearAt = now;
                rec.formalClears += 1;
                if (tier.id === 'heroic') {
                    rec.heroicClears += 1;
                    var drops = (report && report.loot && Array.isArray(report.loot.drops)) ? report.loot.drops : [];
                    var gotMajor = !!(report && report.hasMajorLoot) || drops.some(isMajorLootDrop);
                    if (gotMajor || rec.heroicPity >= PITY_THRESHOLD - 1) {
                        rec.heroicPity = 0;
                        pityReset = true;
                    } else {
                        rec.heroicPity = Math.min(PITY_THRESHOLD - 1, (rec.heroicPity || 0) + 1);
                    }
                }
            } else {
                rec.practiceClears += 1;
            }
            st.history.unshift({
                bossId: spec.id,
                bossName: spec.displayName,
                difficulty: tier.id,
                formal: !!(isFormal && tier.allowFormalLoot),
                elapsedSec: +sec.toFixed(2),
                grade: rank || 'A',
                mvpName: report && report.mvp ? report.mvp.name : '',
                at: now
            });
            st.history = st.history.slice(0, 10);
            saveState(st);
            return {
                isNewRecord: isNewRecord,
                prevBestSec: prevBest,
                bestSec: rec.bestClearSec[tier.id],
                bestGrade: rec.bestGrade[tier.id] || rank || 'A',
                pityCount: rec.heroicPity || 0,
                pityThreshold: PITY_THRESHOLD,
                pityReset: pityReset,
                cooldownLeftSec: (isFormal && tier.allowFormalLoot) ? spec.cooldownSec : 0
            };
        }

        // ---- 連戰帳本：與單王冷卻、急襲次數各自獨立 ----

        /**
         * 改一筆連戰紀錄並寫檔。寫檔失敗就把 rec 整筆還原並回 null，呼叫端不可當成已記帳
         */
        function updateRushRecord(rushId, mutate) {
            var st = loadState();
            var before = JSON.stringify(st.rush[rushId]);
            mutate(st.rush[rushId]);
            if (saveState(st)) return st.rush[rushId];
            st.rush[rushId] = JSON.parse(before);
            return null;
        }

        function rushLedgerFail(reason) {
            return { ok: false, persisted: false, reason: reason };
        }

        function toLedgerTime(nowMs) {
            var t = nowMs != null ? Number(nowMs) : NaN;
            return Number.isFinite(t) ? t : Date.now(); // 壞掉的時間寫進帳本會變成沒有冷卻
        }

        function getRushRecord(rushId) {
            return loadState().rush[rushId] || createEmptyRushRecord();
        }

        function getRushCooldownLeftSec(rushId, nowMs) {
            var spec = getRushSpec(rushId);
            if (!spec) return 0;
            var rec = getRushRecord(rushId);
            if (!rec.lastFormalClearAt) return 0;
            var now = nowMs != null ? Number(nowMs) : Date.now();
            // 防系統時鐘往回調導致未來時間戳卡住超長冷卻
            if (rec.lastFormalClearAt > now + 5000) return 0;
            var elapsedSec = Math.max(0, (now - rec.lastFormalClearAt) / 1000);
            return Math.max(0, Math.ceil(spec.cooldownSec - elapsedSec));
        }

        function canEnterRushFormal(rushId, difficulty, nowMs, playerGold) {
            var spec = getRushSpec(rushId);
            var tier = hasOwn(DIFFICULTY_TIERS, difficulty) ? DIFFICULTY_TIERS[difficulty] : null; // 不認得的難度不退回體驗版
            var stAll = loadState();
            if (stAll && stAll._corrupted) {
                return { ok: false, reason: 'ledger_unreadable', cooldownLeftSec: 0, ticketGold: spec ? spec.ticketGold : 0, rushTicketGold: spec ? spec.ticketGold : 0, dailyRushCount: 0, canPayTicket: false };
            }
            var rec = (spec && stAll && stAll.rush && stAll.rush[spec.id]) || createEmptyRushRecord();
            var cnt = rec.dailyRushDate === taipeiDateKey(nowMs) ? rec.dailyRushCount : 0;
            var ticketGold = spec ? spec.ticketGold : 0;
            var rushTicketGold = Math.round(ticketGold * Math.pow(2, Math.min(8, cnt)));
            var formalOk = !!spec && !!tier && tier.allowFormalLoot;
            var cdLeft = 0;
            if (formalOk && rec.lastFormalClearAt) {
                var nowR = nowMs != null ? Number(nowMs) : Date.now();
                if (rec.lastFormalClearAt <= nowR + 5000) cdLeft = Math.max(0, Math.ceil(spec.cooldownSec - Math.max(0, (nowR - rec.lastFormalClearAt) / 1000)));
            }
            var reason = 'ready';
            if (!spec) reason = 'unknown_rush';
            else if (!tier) reason = 'invalid_difficulty';
            else if (!tier.allowFormalLoot) reason = 'practice_tier_no_formal_loot';
            else if (cdLeft > 0) reason = 'cooldown_active';
            return {
                ok: reason === 'ready',
                reason: reason,
                cooldownLeftSec: cdLeft,
                ticketGold: ticketGold,
                rushTicketGold: rushTicketGold,
                dailyRushCount: cnt,
                canPayTicket: formalOk && (Number(playerGold) || 0) >= rushTicketGold
            };
        }

        function consumeRushModeTicket(rushId, nowMs) {
            var spec = getRushSpec(rushId);
            if (!spec) return Object.assign(rushLedgerFail('unknown_rush'), { dailyRushCount: 0, nextCost: 0 });
            var today = taipeiDateKey(nowMs);
            var prevSnapshot = null;
            var rec = updateRushRecord(rushId, function (r) {
                prevSnapshot = { dailyRushDate: r.dailyRushDate, dailyRushCount: r.dailyRushCount };
                if (r.dailyRushDate !== today) {
                    r.dailyRushDate = today;
                    r.dailyRushCount = 0;
                }
                r.dailyRushCount += 1;
            });
            if (!rec) return rushLedgerFail('ledger_save_failed');
            var outTk = {
                ok: true,
                persisted: true,
                dailyRushCount: rec.dailyRushCount,
                nextCost: Math.round(spec.ticketGold * Math.pow(2, Math.min(8, rec.dailyRushCount)))
            };
            Object.defineProperty(outTk, 'prevSnapshot', { value: prevSnapshot, enumerable: false });
            return outTk;
        }

        function restoreRushModeTicket(rushId, prevSnapshot) {
            if (!getRushSpec(rushId) || !prevSnapshot) return false;
            var ok = !!updateRushRecord(rushId, function (r) {
                r.dailyRushDate = prevSnapshot.dailyRushDate;
                r.dailyRushCount = prevSnapshot.dailyRushCount;
            });
            if (ok) {
                var b = getCompBucket(false);
                if (b && b.rushTickets) delete b.rushTickets[rushId];
                return true;
            }
            getCompBucket(true).rushTickets[rushId] = { dailyRushDate: prevSnapshot.dailyRushDate, dailyRushCount: prevSnapshot.dailyRushCount };
            return false;
        }

        /**
         * 正式連戰任一關的獎勵寫入前呼叫：立刻起算並落盤該路線冷卻，避免帳本寫失敗卻領完首關棄場重刷。
         * 若隨後存檔寫入失敗，呼叫 restoreRushStageClaim 還原 prevLastFormalClearAt。
         */
        function recordRushStageClaim(rushId, nowMs) {
            if (!getRushSpec(rushId)) return rushLedgerFail('unknown_rush');
            var prevLastFormalClearAt = 0;
            var rec = updateRushRecord(rushId, function (r) {
                prevLastFormalClearAt = r.lastFormalClearAt || 0;
                r.lastFormalClearAt = toLedgerTime(nowMs);
            });
            if (!rec) return rushLedgerFail('ledger_save_failed');
            var outClaim = { ok: true, persisted: true, record: JSON.parse(JSON.stringify(rec)) };
            Object.defineProperty(outClaim, 'prevLastFormalClearAt', { value: prevLastFormalClearAt, enumerable: false });
            return outClaim;
        }

        function restoreRushStageClaim(rushId, prevLastFormalClearAt) {
            if (!getRushSpec(rushId)) return false;
            var targetTs = Number(prevLastFormalClearAt) || 0;
            var ok = !!updateRushRecord(rushId, function (r) {
                r.lastFormalClearAt = targetTs;
            });
            if (ok) {
                var b = getCompBucket(false);
                if (b && b.rushClaims) delete b.rushClaims[rushId];
                return true;
            }
            getCompBucket(true).rushClaims[rushId] = targetTs;
            return false;
        }

        function recordRushVictory(rushId, difficulty, totalElapsedSec, nowMs, isFormal) {
            if (!getRushSpec(rushId)) {
                return Object.assign(rushLedgerFail('unknown_rush'), { isNewRecord: false, bestClearSec: null, formalClears: 0, practiceClears: 0 });
            }
            var tier = DIFFICULTY_TIERS[difficulty] || DIFFICULTY_TIERS.practice;
            var sec = Number(totalElapsedSec);
            var isNewRecord = false;
            var rec = updateRushRecord(rushId, function (r) {
                var prevBest = r.bestClearSec[tier.id] != null ? Number(r.bestClearSec[tier.id]) : null;
                // 時間不合理就只記通關、不記紀錄，免得留下永遠破不了的最快時間
                isNewRecord = Number.isFinite(sec) && sec > 0 && (prevBest == null || sec < prevBest);
                if (isNewRecord) r.bestClearSec[tier.id] = +sec.toFixed(2);
                if (isFormal && tier.allowFormalLoot) {
                    r.lastFormalClearAt = toLedgerTime(nowMs);
                    r.formalClears += 1;
                } else {
                    r.practiceClears += 1;
                }
            });
            if (!rec) return rushLedgerFail('ledger_save_failed');
            return {
                ok: true,
                persisted: true,
                isNewRecord: isNewRecord,
                bestClearSec: rec.bestClearSec[tier.id] != null ? rec.bestClearSec[tier.id] : null,
                formalClears: rec.formalClears,
                practiceClears: rec.practiceClears
            };
        }

        function clearForTest() {
            delete pendingCompensations[resolveStorageKey()];
            if (storage && typeof storage.removeItem === 'function') {
                storage.removeItem(resolveStorageKey());
            }
        }

        return {
            getState: function () { return loadState(false); },
            peekState: peekState,
            setScopeKey: setScopeKey,
            getStorageKey: resolveStorageKey,
            getBossRecord: getBossRecord,
            getCooldownLeftSec: getCooldownLeftSec,
            getRushTicketCost: getRushTicketCost,
            consumeRushTicket: consumeRushTicket,
            restoreRushTicket: restoreRushTicket,
            canEnterFormal: canEnterFormal,
            recordVictory: recordVictory,
            getRushRecord: getRushRecord,
            getRushCooldownLeftSec: getRushCooldownLeftSec,
            canEnterRushFormal: canEnterRushFormal,
            consumeRushModeTicket: consumeRushModeTicket,
            restoreRushModeTicket: restoreRushModeTicket,
            recordRushStageClaim: recordRushStageClaim,
            restoreRushStageClaim: restoreRushStageClaim,
            recordRushVictory: recordRushVictory,
            clearForTest: clearForTest
        };
    }

    var battleSeq = 0;

    /**
     * 小隊戰報即時記帳器：依戰鬥事件流統計主角與每位同伴的貢獻與 MVP
     */
    function createEncounterTracker(opts) {
        opts = opts || {};
        var bossSpec = getBossSpec(opts.bossId || 'baphomet');
        var tier = DIFFICULTY_TIERS[opts.difficulty] || DIFFICULTY_TIERS.practice;
        var formalMode = !!opts.formalMode;
        var members = new Map();
        var memberOrder = [];
        var engagedAtSec = null;
        var finalized = false;
        // 王專屬機制統計（長老：雷電能量斷招／蓄滿、幻影擊破；其他王的召喚護衛也一併計入）
        var mech = {
            channels: 0, channelInterrupts: 0, channelReleased: 0, addsSummoned: 0, addsKilled: 0,
            // 克特：盾擊命中／閃開、架勢反彈總量、審判落雷波及人次；玩家被王大招命中總次數
            shieldBashHits: 0, shieldBashDodged: 0, stanceReflectDmg: 0, judgmentVictims: 0, playerCastHitsTaken: 0,
            // 吉爾塔斯：血壁展開／被斷次數、全隊吃到的反傷總量、玩家被沉默次數
            reflectWalls: 0, reflectWallInterrupts: 0, reflectWallDmg: 0, silenceHits: 0
        };
        var addUidSet = {};
        var battleId = String(opts.battleId || (bossSpec.id + '_' + Date.now().toString(36) + '_' + (++battleSeq)));

        function ensureMember(uid, info) {
            var k = String(uid || 'player');
            if (!members.has(k)) {
                members.set(k, {
                    uid: k,
                    isPlayer: k === 'player',
                    kind: (info && info.kind) || (k === 'player' ? 'player' : 'merc'),
                    name: (info && info.name) || (k === 'player' ? '主角' : k),
                    damageDealt: 0,
                    damageTaken: 0,
                    healingDone: 0,
                    interrupts: 0,
                    dodges: 0,
                    downedCount: 0,
                    potionsUsed: 0,
                    hits: 0,
                    crits: 0
                });
                memberOrder.push(k);
            } else if (info && info.name) {
                members.get(k).name = info.name;
            }
            return members.get(k);
        }

        function syncRoster(playerObj, companionsList) {
            if (playerObj) {
                ensureMember('player', { kind: 'player', name: playerObj.name || '主角' });
            }
            if (Array.isArray(companionsList)) {
                for (var i = 0; i < companionsList.length; i++) {
                    var c = companionsList[i];
                    if (c && c.uid) {
                        ensureMember(c.uid, { kind: c.kind || 'merc', name: c.name || ('夥伴' + (i + 1)) });
                    }
                }
            }
        }

        syncRoster(opts.player, opts.companions);

        function markEngaged(simTimeSec) {
            if (engagedAtSec == null) {
                engagedAtSec = Number(simTimeSec) || 0;
            }
        }

        function ingestEvent(ev) {
            if (!ev || finalized) return;
            var t = Number(ev.simTimeSec) || 0;

            if (ev.type === 'damage_number') {
                if (ev.target === 'mob' && ev.hit && ev.dmg > 0) {
                    markEngaged(t);
                    var srcUid = ev.sourceUid || 'player';
                    var srcMem = ensureMember(srcUid);
                    srcMem.damageDealt += Math.max(0, Math.floor(ev.dmg));
                    srcMem.hits += 1;
                    if (ev.crit || ev.heavy) srcMem.crits += 1;
                } else if (ev.target === 'player' && ev.dmg > 0) {
                    markEngaged(t);
                    ensureMember('player').damageTaken += Math.max(0, Math.floor(ev.dmg));
                } else if (ev.target === 'companion' && ev.compUid && ev.dmg > 0) {
                    markEngaged(t);
                    ensureMember(ev.compUid).damageTaken += Math.max(0, Math.floor(ev.dmg));
                }
            } else if (ev.type === 'companion_heal') {
                if (ev.compUid && ev.amount > 0) {
                    ensureMember(ev.compUid, { name: ev.compName }).healingDone += Math.max(0, Math.floor(ev.amount));
                }
            } else if (ev.type === 'player_heal') {
                if (ev.source === '紅色藥水') {
                    ensureMember('player').potionsUsed += 1;
                } else if (ev.amount > 0 && (!ev.source || String(ev.source).indexOf('治癒術') === 0 || ev.source === '初級治癒術')) {
                    ensureMember('player').healingDone += Math.max(0, Math.floor(ev.amount));
                }
            } else if (ev.type === 'boss_cast_interrupted') {
                markEngaged(t);
                if (ev.skn === '雷電能量') mech.channelInterrupts += 1;
                if (ev.castKind === 'reflect_wall') mech.reflectWallInterrupts += 1;
                ensureMember(ev.sourceUid || 'player').interrupts += 1;
            } else if (ev.type === 'boss_cast_dodged') {
                markEngaged(t);
                if (ev.skn === '盾擊' && ev.targetedPlayer && Array.isArray(ev.dodgedUids) && ev.dodgedUids.indexOf('player') >= 0) mech.shieldBashDodged += 1;
                if (Array.isArray(ev.dodgedUids) && ev.dodgedUids.length > 0) {
                    for (var i = 0; i < ev.dodgedUids.length; i++) {
                        ensureMember(ev.dodgedUids[i]).dodges += 1;
                    }
                } else {
                    ensureMember('player').dodges += 1;
                }
            } else if (ev.type === 'companion_downed') {
                if (ev.compUid) {
                    ensureMember(ev.compUid, { name: ev.name, kind: ev.kind }).downedCount += 1;
                }
            } else if (ev.type === 'player_death') {
                ensureMember('player').downedCount += 1;
            } else if (ev.type === 'boss_cast_start' || ev.type === 'boss_summon_adds') {
                markEngaged(t);
                if (ev.type === 'boss_cast_start' && ev.skn === '雷電能量' && !ev.isAdd) mech.channels += 1;
                if (ev.type === 'boss_summon_adds' && Array.isArray(ev.addUids)) {
                    for (var ai = 0; ai < ev.addUids.length; ai++) {
                        if (!addUidSet[ev.addUids[ai]]) {
                            addUidSet[ev.addUids[ai]] = true;
                            mech.addsSummoned += 1;
                        }
                    }
                }
            } else if (ev.type === 'boss_channel_released') {
                mech.channelReleased += 1;
            } else if (ev.type === 'boss_cast_hit') {
                mech.playerCastHitsTaken += 1;
                if (ev.skn === '盾擊') mech.shieldBashHits += 1;
            } else if (ev.type === 'boss_stance_reflect' && ev.dmg > 0) {
                mech.stanceReflectDmg += Math.floor(ev.dmg);
            } else if (ev.type === 'boss_reflect_wall_start') {
                mech.reflectWalls += 1;
            } else if (ev.type === 'boss_reflect_wall_hit' && ev.dmg > 0) {
                mech.reflectWallDmg += Math.floor(ev.dmg);
            } else if (ev.type === 'player_status_applied' && ev.status === 'silence') {
                mech.silenceHits += 1;
            } else if (ev.type === 'boss_judgment_strike') {
                mech.judgmentVictims += Math.max(0, Number(ev.victims) || 0);
            } else if (ev.type === 'mob_killed') {
                if (ev.mobUid && addUidSet[ev.mobUid] === true) {
                    addUidSet[ev.mobUid] = 'dead';
                    mech.addsKilled += 1;
                }
            }
        }

        function computeMvp(rows) {
            if (!rows.length) return null;
            var best = null;
            var bestScore = -1;
            for (var i = 0; i < rows.length; i++) {
                var r = rows[i];
                var score = r.damageDealt + r.healingDone * 1.45 + r.damageTaken * 0.35 + r.interrupts * 220 + r.dodges * 90;
                if (score > bestScore) {
                    bestScore = score;
                    best = r;
                }
            }
            if (!best) return null;
            var title = '輸出 MVP';
            if (best.healingDone > best.damageDealt && best.healingDone > 0) title = '守護神醫';
            else if (best.interrupts >= 2 && best.damageDealt < rows[0].damageDealt * 0.5) title = '斷招大師';
            else if (best.damageTaken > best.damageDealt * 1.6 && best.damageTaken > 0) title = '鐵壁前鋒';
            return {
                uid: best.uid,
                name: best.name,
                title: title,
                score: Math.round(bestScore)
            };
        }

        function finalizeReport(outcome, currentSimTimeSec, lootInfo) {
            finalized = true;
            var nowT = Number(currentSimTimeSec) || 0;
            var rawElapsed = engagedAtSec != null ? Math.max(0, nowT - engagedAtSec) : nowT;
            var safeElapsed = Math.max(0.5, rawElapsed);

            var totalDmg = 0;
            var totalHeal = 0;
            var totalTaken = 0;
            var rows = [];
            for (var i = 0; i < memberOrder.length; i++) {
                var m = members.get(memberOrder[i]);
                totalDmg += m.damageDealt;
                totalHeal += m.healingDone;
                totalTaken += m.damageTaken;
                rows.push(Object.assign({}, m));
            }
            for (var j = 0; j < rows.length; j++) {
                var row = rows[j];
                row.dps = +(row.damageDealt / safeElapsed).toFixed(1);
                row.dmgSharePct = totalDmg > 0 ? +((row.damageDealt / totalDmg) * 100).toFixed(1) : 0;
            }
            rows.sort(function (a, b) {
                if (b.damageDealt !== a.damageDealt) return b.damageDealt - a.damageDealt;
                return b.healingDone - a.healingDone;
            });

            var mvp = computeMvp(rows);
            var playerRow = members.get('player') || { interrupts: 0, dodges: 0, downedCount: 0 };
            var finalLoot = lootInfo || { exp: 0, gold: 0, drops: [] };
            var dropsArr = Array.isArray(finalLoot.drops) ? finalLoot.drops : [];
            var grade = computeCombatGrade({
                outcome: outcome || 'victory',
                castHitsTaken: mech.playerCastHitsTaken || 0,
                interrupts: playerRow.interrupts || 0,
                dodges: playerRow.dodges || 0,
                downedCount: playerRow.downedCount || 0
            });
            var hasMajorLoot = dropsArr.some(isMajorLootDrop);
            return {
                battleId: battleId,
                outcome: outcome || 'victory',
                bossId: bossSpec.id,
                bossName: bossSpec.displayName,
                bossIcon: bossSpec.icon,
                difficulty: tier.id,
                difficultyLabel: tier.label,
                formalMode: !!(formalMode && tier.allowFormalLoot),
                elapsedSec: +safeElapsed.toFixed(2),
                totalDamage: totalDmg,
                teamDps: +(totalDmg / safeElapsed).toFixed(1),
                totalHealing: totalHeal,
                totalTaken: totalTaken,
                mvp: mvp,
                grade: grade,
                hasMajorLoot: hasMajorLoot,
                members: rows,
                mechanics: Object.assign({}, mech),
                loot: finalLoot
            };
        }

        return {
            syncRoster: syncRoster,
            ingestEvent: ingestEvent,
            finalizeReport: finalizeReport,
            getEngagedAtSec: function () { return engagedAtSec; }
        };
    }

    return {
        LEDGER_STORAGE_KEY: LEDGER_STORAGE_KEY,
        PITY_THRESHOLD: PITY_THRESHOLD,
        BOSS_CATALOG: BOSS_CATALOG,
        BOSS_ORDER: BOSS_ORDER,
        BOSS_GROUPS: BOSS_GROUPS,
        DIFFICULTY_TIERS: DIFFICULTY_TIERS,
        DIFFICULTY_ORDER: DIFFICULTY_ORDER,
        SANDBOX_POWER_PRESETS: SANDBOX_POWER_PRESETS,
        SANDBOX_POWER_ORDER: SANDBOX_POWER_ORDER,
        buildSandboxHeroPreset: buildSandboxHeroPreset,
        recommendedSandboxTier: recommendedSandboxTier,
        getBossSpec: getBossSpec,
        resolveBossCombatProfile: resolveBossCombatProfile,
        computeCombatGrade: computeCombatGrade,
        computeHeroicPartyHpMult: computeHeroicPartyHpMult,
        isMajorLootDrop: isMajorLootDrop,
        getBossFeaturedDrops: getBossFeaturedDrops,
        OATH_ORDER: OATH_ORDER,
        OATH_CATALOG: OATH_CATALOG,
        OATHS: OATH_CATALOG,
        normalizeOathIds: normalizeOathIds,
        applyOathsToBossProfile: applyOathsToBossProfile,
        SIGIL_EXCHANGE_COSTS: SIGIL_EXCHANGE_COSTS,
        computeSigilReward: computeSigilReward,
        getSigilState: getSigilState,
        getBossSigilCatalog: getBossSigilCatalog,
        quoteExchange: quoteExchange,
        computeLegacySigilBackfill: computeLegacySigilBackfill,
        matchIdleBossId: matchIdleBossId,
        getBossIntelState: getBossIntelState,
        grantIdleBossIntel: grantIdleBossIntel,
        BOSS_RUSH_ORDER: BOSS_RUSH_ORDER,
        BOSS_RUSH_CATALOG: BOSS_RUSH_CATALOG,
        RUSH_BLESSING_ORDER: RUSH_BLESSING_ORDER,
        RUSH_BLESSING_CATALOG: RUSH_BLESSING_CATALOG,
        rollRushBlessingChoices: rollRushBlessingChoices,
        aggregateRushBlessings: aggregateRushBlessings,
        computeRushClearBonusMap: computeRushClearBonusMap,
        createBossHallLedger: createBossHallLedger,
        createEncounterTracker: createEncounterTracker
    };
});
