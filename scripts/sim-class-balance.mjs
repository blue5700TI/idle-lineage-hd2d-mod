/**
 * scripts/sim-class-balance.mjs — 《放置天堂》v5.0.3 全 8 大職業深度戰鬥平衡模擬器
 *
 * 三大基準實測（全程零修改遊戲本體檔案）：
 *   1. 基準 1：拆解 scripts/profile-toi-ultimates.mjs 法師 10,221 / 幻術 7,331 vs 物理 1,053–1,285 差距根因
 *   2. 基準 2：透過原版 js/00-data.js + js/02-stats-recompute.js + rpg/rpg-scene-data.js 生成三檔（Lv.65 / Lv.84 / Lv.90）
 *              同價位正規配裝全 8 職，實打殿堂 3 王 + 傲慢 3 層（單人 vs. 3 傭兵，完整開戰至勝／敗／超時）
 *   3. 基準 3：讀取 .testdata/ 全部 7 份真實玩家存檔，跑真實 2D 殿堂與傲慢 41F / 100F 實戰檢核
 *   4. 附錄試算：驗證「修正 magicDmg 參數錯誤 + 奧義雙軌對齊 + 奇古獸／魔杖普攻接通」調校前後的數值收斂
 *
 * 用法：
 *   node scripts/sim-class-balance.mjs          # 執行全套模擬並印出摘要與 CSV 表格
 *   node scripts/sim-class-balance.mjs --json   # 額外於結尾輸出完整 JSON 結果
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

const iso = require(path.join(ROOT, 'rpg/iso-math.js'));
const maps = require(path.join(ROOT, 'rpg/map-prototype.js'));
const combat = require(path.join(ROOT, 'rpg/rpg-combat.js'));
const bossHall = require(path.join(ROOT, 'rpg/rpg-boss-hall.js'));
const toi = require(path.join(ROOT, 'rpg/rpg-toi.js'));

const CLASSES = ['royal', 'knight', 'elf', 'mage', 'dark', 'dragon', 'illusion', 'warrior'];
const CLASS_NAMES = {
    royal: '王族', knight: '騎士', elf: '妖精', mage: '法師',
    dark: '黑妖', dragon: '龍騎', illusion: '幻術', warrior: '戰士'
};
const CLASS_AVATARS = {
    royal: '王子', knight: '男騎士', elf: '女妖精', mage: '女法師',
    dark: '男黑暗妖精', dragon: '男龍騎士', illusion: '男幻術士', warrior: '男戰士'
};

// ─────────────────────────────────────────────────────────────────────────────
// 1. 建立原版核心 VM 沙盒（直接執行原版 recomputeStats + readSandboxPlayerPreset）
// ─────────────────────────────────────────────────────────────────────────────
function createGameVm() {
    const sandbox = {
        console: { log() {}, warn() {}, error() {}, info() {} },
        Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Set, Map, WeakMap, Error,
        parseInt, parseFloat, isNaN, isFinite,
        setTimeout: () => 0, clearTimeout: () => {},
        setInterval: () => 0, clearInterval: () => {},
        requestAnimationFrame: () => 0, cancelAnimationFrame: () => {},
        performance: { now: () => 0 },
        addEventListener: () => {}, removeEventListener: () => {},
        document: {
            getElementById: () => null,
            querySelector: () => null,
            querySelectorAll: () => [],
            createElement: () => ({ style: {}, classList: { add() {}, remove() {}, contains() { return false; } }, appendChild() {} }),
            body: null,
            addEventListener: () => {}
        },
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        navigator: { userAgent: 'node-sim' },
        location: { href: 'http://127.0.0.1:8766/', hostname: '127.0.0.1', protocol: 'http:' }
    };
    sandbox.globalThis = sandbox;
    sandbox.window = sandbox;
    vm.createContext(sandbox);

    const jsFiles = [
        'js/00-data.js',
        'js/01-drops-config.js',
        'js/02-stats-recompute.js',
        'js/03-combat-core.js',
        'js/04-combat-attack.js',
        'js/06-status-allies.js',
        'js/07-skills-cast.js',
        'js/08-items-equip.js',
        'js/10-ui-tabs.js',
        'js/13-shop-save.js',
        'js/15-cards.js',
        'js/16-equip-book.js',
        'js/18-misc-book.js',
        'rpg/rpg-scene-data.js'
    ];
    for (const rel of jsFiles) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
    }

    vm.runInContext(`
        globalThis.__setPlayer = function(p) { player = p; };
        globalThis.__getDB = function() { return DB; };
        globalThis.__getCreateBase = function() { return createBase; };
        globalThis.__findPoly = function(name) { return findPolyForm(name); };
    `, sandbox);

    return sandbox;
}

const gvm = createGameVm();
const DB = gvm.__getDB();
const CREATE_BASE = gvm.__getCreateBase();

function eqItem(id, en = 0, bless = false) {
    if (!id) return null;
    if (!DB.items[id]) throw new Error(`無效裝備鍵值：${id}`);
    return { id, uid: 'sim_' + id + '_' + en, cnt: 1, en, bless, anc: false, attr: false, seteff: false };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. 同價位三檔正規配裝工廠（中期 Lv.65 / 後期 Lv.84 / 終局 Lv.90）
// ─────────────────────────────────────────────────────────────────────────────
function buildRegularPlayerObj(cls, tier) {
    const baseCfg = CREATE_BASE[cls];
    const base = {
        str: baseCfg.str, dex: baseCfg.dex, con: baseCfg.con,
        int: baseCfg.int, wis: baseCfg.wis, cha: baseCfg.cha
    };
    const lv = tier === 'lv65' ? 65 : (tier === 'lv84' ? 84 : 90);
    // 升級配點：創角點數 + Lv.50 起每級 1 點
    const totalPts = baseCfg.pts + Math.max(0, lv - 49);
    const panTotal = tier === 'lv65' ? 0 : (tier === 'lv84' ? 10 : 25);

    const alloc = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
    const panacea = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };

    // 各職正規主副配點比例（同等級、同萬能藥總數，公平無偏）
    const primaryStat = cls === 'elf' ? 'dex' : ((cls === 'mage' || cls === 'illusion') ? 'int' : 'str');
    const secondaryStat = (cls === 'mage' || cls === 'illusion') ? 'wis' : 'con';
    const primPts = Math.round(totalPts * 0.72);
    alloc[primaryStat] = primPts;
    alloc[secondaryStat] = totalPts - primPts;
    const primPan = Math.round(panTotal * 0.70);
    panacea[primaryStat] = primPan;
    panacea[secondaryStat] = panTotal - primPan;

    const wEn = tier === 'lv65' ? 7 : (tier === 'lv84' ? 9 : 10);
    const aEn = tier === 'lv65' ? 6 : (tier === 'lv84' ? 9 : 10);
    const accEn = tier === 'lv65' ? 2 : (tier === 'lv84' ? 4 : 5);
    const blessGear = tier !== 'lv65';

    // 同價位各職正規武器、防具、飾品與變身配置
    let eq = {};
    let mastery = '';
    let polyName = '';
    const skills = [];
    const buffs = { haste: 1800, poly: 1800 };

    if (cls === 'royal') {
        mastery = 'k_royal_sword';
        polyName = tier === 'lv65' ? '死亡騎士' : (tier === 'lv84' ? '烈焰的死亡騎士' : '真夏納');
        buffs.brave = 1800;
        buffs.sk_royal_burnweapon = 1800;
        buffs.sk_royal_bravewill = 1800;
        buffs.sk_royal_shield = 1800;
        skills.push('sk_royal_kingguard', 'sk_royal_burnweapon', 'sk_royal_bravewill', 'sk_royal_shield', 'sk_holy_barrier');
        eq = tier === 'lv65' ? {
            wpn: eqItem('wpn_golden_scepter', wEn),
            helm: eqItem('hlm_official', aEn), armor: eqItem('arm_82', aEn), shield: eqItem('shd_rebel', aEn),
            cloak: eqItem('arm_official_cloak', aEn), tshirt: eqItem('tsh_tshirt', aEn), gloves: eqItem('arm_99', aEn), boots: eqItem('bot_official', aEn),
            ring1: eqItem('acc_118', accEn), ring2: eqItem('acc_118', accEn), amulet: eqItem('amu_str', accEn), belt: eqItem('blt_body', accEn)
        } : {
            wpn: eqItem(tier === 'lv84' ? 'wpn_demon_sword_hidden' : 'wpn_dragonslayer', wEn, blessGear),
            helm: eqItem('hlm_emperor', aEn, blessGear), armor: eqItem('amr_emperor', aEn, blessGear),
            shield: tier === 'lv84' ? eqItem('shd_rebel', aEn, blessGear) : null,
            cloak: eqItem('clk_emperor', aEn, blessGear), tshirt: eqItem('tsh_tshirt', aEn, blessGear),
            gloves: eqItem('glv_emperor', aEn, blessGear), boots: eqItem('bot_emperor', aEn, blessGear),
            ring1: eqItem('acc_thebes_anubis', accEn, blessGear), ring2: eqItem('acc_thebes_anubis', accEn, blessGear),
            amulet: eqItem('amu_str', accEn, blessGear), ear1: eqItem('acc_icequeen_ear_8_str', accEn, blessGear),
            ear2: eqItem('ear_soul_knight', accEn, blessGear), belt: eqItem('blt_giant_ring', accEn, blessGear)
        };
    } else if (cls === 'knight') {
        mastery = 'k_cleave';
        polyName = tier === 'lv65' ? '死亡騎士' : (tier === 'lv84' ? '烈焰的死亡騎士' : '真夏納');
        buffs.brave = 1800;
        buffs.sk_reduction_armor = 1800;
        skills.push('sk_shock_stun', 'sk_reduction_armor', 'sk_counter_barrier');
        eq = tier === 'lv65' ? {
            wpn: eqItem('wpn_official_2h', wEn),
            helm: eqItem('hlm_dk', aEn), armor: eqItem('amr_dk', aEn), cloak: eqItem('arm_official_cloak', aEn),
            tshirt: eqItem('tsh_tshirt', aEn), gloves: eqItem('glv_dk', aEn), boots: eqItem('bot_dk', aEn),
            ring1: eqItem('acc_118', accEn), ring2: eqItem('acc_118', accEn), amulet: eqItem('amu_str', accEn), belt: eqItem('blt_body', accEn)
        } : {
            wpn: eqItem(tier === 'lv84' ? 'wpn_dragonslayer' : 'wpn_emperor_blade', wEn, blessGear),
            helm: eqItem('hlm_emperor', aEn, blessGear), armor: eqItem('amr_emperor', aEn, blessGear),
            cloak: eqItem('clk_emperor', aEn, blessGear), tshirt: eqItem('tsh_tshirt', aEn, blessGear),
            gloves: eqItem('glv_emperor', aEn, blessGear), boots: eqItem('bot_emperor', aEn, blessGear),
            ring1: eqItem('acc_thebes_anubis', accEn, blessGear), ring2: eqItem('acc_thebes_anubis', accEn, blessGear),
            amulet: eqItem('amu_str', accEn, blessGear), ear1: eqItem('acc_icequeen_ear_8_str', accEn, blessGear),
            ear2: eqItem('ear_soul_knight', accEn, blessGear), belt: eqItem('blt_giant_ring', accEn, blessGear)
        };
    } else if (cls === 'elf') {
        mastery = 'e_rapid';
        polyName = tier === 'lv65' ? '白金巡守' : (tier === 'lv84' ? '莉絲安' : '真夏納');
        buffs.elfcookie = 1800;
        buffs.sk_elf_stormshot = 1800;
        skills.push('sk_elf_triple', 'sk_elf_stormshot', 'sk_elf_preciseshot', 'sk_holy_barrier');
        eq = tier === 'lv65' ? {
            wpn: eqItem('wpn_flaming_angel', wEn), arrow: eqItem('wpn_30', 0),
            helm: eqItem('arm_50', aEn), armor: eqItem('arm_83', aEn), shield: eqItem('armguard_archer', aEn),
            cloak: eqItem('clk_silver_light', aEn), tshirt: eqItem('arm_85', aEn), gloves: eqItem('glv_priest', aEn), boots: eqItem('bot_priest', aEn),
            ring1: eqItem('acc_ring_dex', accEn), ring2: eqItem('acc_ring_dex', accEn), amulet: eqItem('acc_120', accEn), belt: eqItem('blt_body', accEn)
        } : {
            wpn: eqItem(tier === 'lv84' ? 'wpn_rotten_longbow' : 'wpn_demonking_bow', wEn, blessGear),
            arrow: eqItem('wpn_30', 0),
            helm: eqItem('arm_50', aEn, blessGear), armor: eqItem('arm_83', aEn, blessGear), shield: eqItem('armguard_archer', aEn, blessGear),
            cloak: eqItem('clk_silver_light', aEn, blessGear), tshirt: eqItem('arm_85', aEn, blessGear),
            gloves: eqItem('glv_priest', aEn, blessGear), boots: eqItem('bot_priest', aEn, blessGear),
            ring1: eqItem('acc_ring_dex', accEn, blessGear), ring2: eqItem('acc_ring_dex', accEn, blessGear),
            amulet: eqItem('acc_120', accEn, blessGear), ear1: eqItem('acc_icequeen_ear_8_dex', accEn, blessGear),
            ear2: eqItem('ear_soul_mage', accEn, blessGear), belt: eqItem('blt_thebes_osiris', accEn, blessGear)
        };
    } else if (cls === 'mage') {
        mastery = 'm_echo';
        polyName = tier === 'lv65' ? '黑長者' : (tier === 'lv84' ? '白金法師' : '真夏納');
        buffs.cautious = 1800;
        buffs.blue = 1800;
        skills.push('sk_lightarrow', 'sk_fireball', 'sk_blaze', 'sk_disintegrate', 'sk_abs_barrier', 'sk_holy_barrier');
        eq = tier === 'lv65' ? {
            wpn: eqItem('wpn_thebes_wand', wEn),
            helm: eqItem('hlm_priest', aEn), armor: eqItem('arm_84', aEn), shield: eqItem('wpn_mana_orb', aEn),
            cloak: eqItem('clk_silver_light', aEn), tshirt: eqItem('tsh_tshirt', aEn), gloves: eqItem('glv_priest', aEn), boots: eqItem('arm_96', aEn),
            ring1: eqItem('acc_119', accEn), ring2: eqItem('acc_119', accEn), amulet: eqItem('amu_int', accEn), belt: eqItem('acc_130', accEn)
        } : {
            wpn: eqItem(tier === 'lv84' ? 'wpn_demonking_wand' : 'wpn_holycrystal_wand', wEn, blessGear),
            helm: eqItem('hlm_priest', aEn, blessGear), armor: eqItem('clk_lich', aEn, blessGear),
            shield: eqItem('armguard_mage', aEn, blessGear), cloak: eqItem('clk_silver_light', aEn, blessGear),
            tshirt: eqItem('tsh_tshirt', aEn, blessGear), gloves: eqItem('glv_priest', aEn, blessGear), boots: eqItem('arm_96', aEn, blessGear),
            ring1: eqItem('acc_thebes_horus', accEn, blessGear), ring2: eqItem('acc_thebes_horus', accEn, blessGear),
            amulet: eqItem('amu_int', accEn, blessGear), ear1: eqItem('acc_icequeen_ear_8_int', accEn, blessGear),
            ear2: eqItem('ear_soul_mage', accEn, blessGear), belt: eqItem('acc_130', accEn, blessGear)
        };
    } else if (cls === 'dark') {
        mastery = 'd_crit';
        polyName = tier === 'lv65' ? '死亡騎士' : (tier === 'lv84' ? '烈焰的死亡騎士' : '真夏納');
        buffs.sk_dark_walkhaste = 1800;
        buffs.sk_dark_double = 1800;
        skills.push('sk_dark_double', 'sk_dark_walkhaste', 'sk_dark_armorbreak', 'sk_holy_barrier');
        eq = tier === 'lv65' ? {
            wpn: eqItem('wpn_dual_abyss', wEn),
            helm: eqItem('hlm_darkelf', aEn), armor: eqItem('amr_darkdweller', aEn), cloak: eqItem('clk_dark', aEn),
            tshirt: eqItem('tsh_tshirt', aEn), gloves: eqItem('arm_shadowglove', aEn), boots: eqItem('bot_darkdweller', aEn),
            ring1: eqItem('acc_118', accEn), ring2: eqItem('acc_118', accEn), amulet: eqItem('amu_str', accEn), belt: eqItem('blt_body', accEn)
        } : {
            wpn: eqItem(tier === 'lv84' ? 'wpn_demonking_dual' : 'wpn_redshadow_dual', wEn, blessGear),
            helm: eqItem('hlm_emperor', aEn, blessGear), armor: eqItem('amr_emperor', aEn, blessGear),
            cloak: eqItem('clk_emperor', aEn, blessGear), tshirt: eqItem('tsh_tshirt', aEn, blessGear),
            gloves: eqItem('glv_emperor', aEn, blessGear), boots: eqItem('bot_emperor', aEn, blessGear),
            ring1: eqItem('acc_thebes_anubis', accEn, blessGear), ring2: eqItem('acc_thebes_anubis', accEn, blessGear),
            amulet: eqItem('amu_str', accEn, blessGear), ear1: eqItem('acc_icequeen_ear_8_str', accEn, blessGear),
            ear2: eqItem('acc_icequeen_ear_8_dex', accEn, blessGear), belt: eqItem('blt_giant_ring', accEn, blessGear)
        };
    } else if (cls === 'dragon') {
        mastery = 'k_awaken';
        polyName = tier === 'lv65' ? '死亡騎士' : (tier === 'lv84' ? '烈焰的死亡騎士' : '真夏納');
        buffs.brave = 1800;
        buffs.sk_dragon_awaken_baraka = 1800;
        buffs.sk_dragon_bloodlust = 1800;
        skills.push('sk_dragon_awaken_baraka', 'sk_dragon_bloodlust', 'sk_dragon_deathlightning', 'sk_holy_barrier');
        eq = tier === 'lv65' ? {
            wpn: eqItem('wpn_chain_destroyer', wEn),
            helm: eqItem('hlm_official', aEn), armor: eqItem('amr_baphomet', aEn), shield: eqItem('armguard_dragonscale', aEn),
            cloak: eqItem('clk_dragon', aEn), tshirt: eqItem('tsh_tshirt', aEn), gloves: eqItem('arm_99', aEn), boots: eqItem('bot_official', aEn),
            ring1: eqItem('acc_118', accEn), ring2: eqItem('acc_118', accEn), amulet: eqItem('amu_str', accEn), belt: eqItem('blt_body', accEn)
        } : {
            wpn: eqItem(tier === 'lv84' ? 'wpn_chain_bloodthirst' : 'wpn_chain_frost', wEn, blessGear),
            helm: eqItem('hlm_emperor', aEn, blessGear), armor: eqItem('amr_emperor', aEn, blessGear),
            shield: eqItem('armguard_dragonscale', aEn, blessGear),
            cloak: eqItem('clk_emperor', aEn, blessGear), tshirt: eqItem('tsh_tshirt', aEn, blessGear),
            gloves: eqItem('glv_emperor', aEn, blessGear), boots: eqItem('bot_emperor', aEn, blessGear),
            ring1: eqItem('acc_thebes_anubis', accEn, blessGear), ring2: eqItem('acc_thebes_anubis', accEn, blessGear),
            amulet: eqItem('amu_str', accEn, blessGear), ear1: eqItem('acc_icequeen_ear_8_str', accEn, blessGear),
            ear2: eqItem('ear_soul_knight', accEn, blessGear), belt: eqItem('blt_giant_ring', accEn, blessGear)
        };
    } else if (cls === 'illusion') {
        mastery = 'i_qigu';
        polyName = tier === 'lv65' ? '黑長者' : (tier === 'lv84' ? '烈焰的死亡騎士' : '真夏納');
        buffs.cautious = 1800;
        buffs.blue = 1800;
        skills.push('sk_illu_confuse', 'sk_illu_avatar', 'sk_holy_barrier');
        eq = tier === 'lv65' ? {
            wpn: eqItem('wpn_qigu_resonance', wEn),
            helm: eqItem('hlm_priest', aEn), armor: eqItem('arm_80', aEn), shield: eqItem('shd_illu_book', aEn),
            cloak: eqItem('clk_illu', aEn), tshirt: eqItem('tsh_tshirt', aEn), gloves: eqItem('glv_priest', aEn), boots: eqItem('bot_priest', aEn),
            ring1: eqItem('acc_119', accEn), ring2: eqItem('acc_119', accEn), amulet: eqItem('amu_int', accEn), belt: eqItem('acc_130', accEn)
        } : {
            wpn: eqItem('wpn_demon_qigu_hidden', wEn, blessGear),
            helm: eqItem('hlm_priest', aEn, blessGear), armor: eqItem('arm_80', aEn, blessGear),
            shield: eqItem('shd_illu_book', aEn, blessGear), cloak: eqItem('clk_illu', aEn, blessGear),
            tshirt: eqItem('tsh_tshirt', aEn, blessGear), gloves: eqItem('glv_priest', aEn, blessGear), boots: eqItem('bot_priest', aEn, blessGear),
            ring1: eqItem('acc_thebes_horus', accEn, blessGear), ring2: eqItem('acc_thebes_horus', accEn, blessGear),
            amulet: eqItem('amu_int', accEn, blessGear), ear1: eqItem('acc_icequeen_ear_8_int', accEn, blessGear),
            ear2: eqItem('ear_soul_mage', accEn, blessGear), belt: eqItem('acc_130', accEn, blessGear)
        };
    } else if (cls === 'warrior') {
        mastery = 'k_dualaxe';
        polyName = tier === 'lv65' ? '死亡騎士' : (tier === 'lv84' ? '烈焰的死亡騎士' : '真夏納');
        buffs.brave = 1800;
        buffs.sk_warrior_endurance = 1800;
        skills.push('sk_warrior_crush', 'sk_warrior_armorbody', 'sk_warrior_outlaw', 'sk_holy_barrier');
        eq = tier === 'lv65' ? {
            wpn: eqItem('wpn_iron_axehead', wEn), offwpn: eqItem('wpn_iron_axehead', wEn),
            helm: eqItem('hlm_official', aEn), armor: eqItem('arm_82', aEn), cloak: eqItem('arm_official_cloak', aEn),
            tshirt: eqItem('tsh_tshirt', aEn), gloves: eqItem('arm_99', aEn), boots: eqItem('bot_official', aEn),
            ring1: eqItem('acc_118', accEn), ring2: eqItem('acc_118', accEn), amulet: eqItem('amu_str', accEn), belt: eqItem('blt_body', accEn)
        } : {
            wpn: eqItem(tier === 'lv84' ? 'wpn_ancient_axe' : 'wpn_giant_axehead', wEn, blessGear),
            offwpn: eqItem(tier === 'lv84' ? 'wpn_iron_axehead' : 'wpn_ancient_axe', wEn, blessGear),
            helm: eqItem('hlm_emperor', aEn, blessGear), armor: eqItem('amr_emperor', aEn, blessGear),
            cloak: eqItem('clk_emperor', aEn, blessGear), tshirt: eqItem('tsh_tshirt', aEn, blessGear),
            gloves: eqItem('glv_emperor', aEn, blessGear), boots: eqItem('bot_emperor', aEn, blessGear),
            ring1: eqItem('acc_thebes_anubis', accEn, blessGear), ring2: eqItem('acc_thebes_anubis', accEn, blessGear),
            amulet: eqItem('amu_str', accEn, blessGear), ear1: eqItem('acc_icequeen_ear_8_str', accEn, blessGear),
            ear2: eqItem('ear_soul_knight', accEn, blessGear), belt: eqItem('blt_giant_ring', accEn, blessGear)
        };
    }

    const polyFound = gvm.__findPoly(polyName);
    const poly = polyFound ? Object.assign({ c: polyFound.color }, polyFound.form) : null;

    // 背包放入同階標準補品（終局/後期用白水、中期用澄水）與瞬移卷軸，供 readSandboxPlayerPreset 正確推算補量
    const potId = tier === 'lv65' ? 'potion_strong' : 'potion_ult';
    const inv = [
        { id: potId, uid: 'sim_pot', cnt: 300 },
        { id: 'scroll_teleport', uid: 'sim_tp', cnt: 99 }
    ];

    const p = {
        cls, name: `${CLASS_NAMES[cls]}_${tier}`, avatar: CLASS_AVATARS[cls],
        lv, exp: 0, gold: 1000000,
        hp: 2000, mhp: 2000, mp: 500, mmp: 500,
        base, alloc, panacea, mastery,
        eq, inv, skills, buffs, poly, d: {}, allies: []
    };
    gvm.__setPlayer(p);
    gvm.recomputeStats();
    const preset = gvm.MOD_RPG_DATA.readSandboxPlayerPreset();
    // 確保模擬中補水充足但仍真實記錄消耗瓶數，並啟用 65% 自動喝水
    preset.potions = 300;
    preset.autoPotPct = 65;
    preset.teleportScrolls = 99;
    return { rawPlayer: p, preset };
}

function loadTestdataPreset(filePath) {
    const txt = fs.readFileSync(filePath, 'utf8');
    const raw = JSON.parse(txt.slice(txt.indexOf('{')));
    const p = raw.p;
    if (!p.d) p.d = {};
    if (!p.buffs) p.buffs = {};
    if (!p.skills) p.skills = [];
    if (!p.inv) p.inv = [];
    // 若存檔未開啟常駐加速／變身，保持原檔真實狀態（另記錄原檔資訊）
    gvm.__setPlayer(p);
    gvm.recomputeStats();
    const preset = gvm.MOD_RPG_DATA.readSandboxPlayerPreset();
    const origPotions = preset.potions;
    // 統一提供 300 瓶同款藥水測試耐戰與喝水量（不因空包導致假敗）
    preset.potions = Math.max(300, origPotions);
    preset.autoPotPct = 65;
    preset.teleportScrolls = Math.max(99, preset.teleportScrolls || 0);
    return { rawPlayer: p, preset, origPotions };
}

// 3 名標準同階傭兵（騎士坦 + 妖精遠程 + 法師補）
function buildStandard3Mercs(lv) {
    return gvm.MOD_RPG_DATA.buildPresetCompanions('royal_squad', lv).slice(0, 3);
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. 完整實戰模擬控制器（開戰至勝／敗／超時，收集完整傷害拆解與資源指標）
// ─────────────────────────────────────────────────────────────────────────────
function isPointInZoneSimple(u, v, z) {
    if (!z) return false;
    const du = u - z.u, dv = v - z.v;
    const d = Math.hypot(du, dv);
    if (d > z.radius + 0.1) return false;
    if (z.shape === 'ring') return d >= Math.max(0, Number(z.innerRadius) || 0) - 0.1;
    if (z.shape === 'cone') {
        if (d <= 0.65) return true;
        let diff = Math.atan2(dv, du) - (Number(z.coneAngleRad) || 0);
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        return Math.abs(diff) <= (Number(z.coneHalfAngleRad) || 0.75) + 0.05;
    }
    return true;
}

function simulateFullFight({ playerStats, bossId, difficulty = 'authentic', companions = [], seed = 1, maxSec = 180, mode = 'active' }) {
    const map = maps.createBossHallArena(bossId);
    const eng = combat.createCombatEngine({
        iso, map, seed,
        playerStats: Object.assign({}, playerStats),
        bossHallConfig: { bossId, difficulty, formalMode: false, partyHpScale: false }
    });
    if (companions.length) {
        eng.setCompanions(companions.map(c => Object.assign({}, c)));
    }
    eng.setMap(map, null, { bossId, difficulty, formalMode: false, partyHpScale: false });
    eng.setAutoCombat(true);

    const boss = eng.state.mobs.find(m => m.role === 'boss');
    if (!boss) throw new Error(`找不到首領：${bossId}`);
    const bossMaxHp = boss.maxHp;

    // 讓主角從安全區直接進入戰場接觸距離（免浪費 3 秒純走路）
    const startDist = playerStats.isRanged || playerStats.cls === 'mage' || playerStats.cls === 'illusion' ? 4.2 : 1.5;
    const startU = boss.u + startDist;
    const startV = boss.v;
    if (map.isWalkable(Math.floor(startU), Math.floor(startV))) {
        eng.player.u = startU;
        eng.player.v = startV;
        eng.player.prevU = startU;
        eng.player.prevV = startV;
    }
    eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

    const hotbar = eng.getHotbarSkills();
    const interruptSkill = hotbar.find(s => s && s.interruptBoss);
    const cls = eng.player.cls;

    // 統計累加器
    let dmgBasic = 0, dmgSkill = 0, dmgUlt = 0, dmgComp = 0;
    let firstUltDmg = 0, ultCount = 0;
    let dmgTaken = 0, potsUsed = 0, interrupts = 0;
    let oomSteps = 0, totalSteps = 0;
    let outcome = 'timeout';
    let lastCastSkillId = null;
    let ultWindowActive = false;

    const totalMaxSteps = Math.round(maxSec / 0.05);
    let royalAuraToggle = 0;

    for (let step = 0; step < totalMaxSteps; step++) {
        const p = eng.player;
        if (p.dead) { outcome = 'defeat'; break; }
        if (boss.state === eng.MOB_STATES.DEAD || boss.hp <= 0) { outcome = 'victory'; break; }

        totalSteps++;
        const now = eng.state.simTimeSec;

        // 紀錄 MP 乾涸狀態（無法施放主力輸出法術）
        if (cls === 'mage' && p.mp < 15) oomSteps++;
        else if (cls === 'illusion' && p.mp < 15) oomSteps++;
        else if (cls === 'elf' && p.mp < 15) oomSteps++;
        else if (cls !== 'dragon' && p.mp < 12) oomSteps++;

        if (mode === 'active') {
            // 1. 確保鎖定首領（若有水龍水珠交給 autoCombat 優先）
            const curTgt = eng.state.mobs.find(m => m.uid === eng.state.targetMobUid && m.state !== eng.MOB_STATES.DEAD);
            if (!curTgt) eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

            // 2. 維持槽 9 速度藥水 + 槽 7 職業常駐增益（每 0.5s 檢查一次節省效能）
            if (step % 10 === 0) {
                if (!p.buffs.item_speed_pot && !(p.skillCds.item_speed_pot > 0)) {
                    eng.dispatchCommand({ type: 'use_hotbar', slot: 9 });
                }
                const s7 = hotbar[6];
                if (s7 && !p.buffs[s7.id] && !(p.skillCds[s7.id] > 0) && p.mp >= s7.mp) {
                    eng.dispatchCommand({ type: 'use_hotbar', slot: 7 });
                }
                if (cls === 'royal') {
                    // 王族輪流掛上灼熱/勇猛/閃亮（最多 3 個光環）
                    if (p.buffs[hotbar[6].id] && royalAuraToggle < 2) {
                        eng.dispatchCommand({ type: 'cycle_aura_skill' });
                        royalAuraToggle++;
                    }
                    if (!(boss.preciseUntil > now + 1) && !(p.skillCds.sk_royal_precise > 0) && p.mp >= 12) {
                        eng.dispatchCommand({ type: 'use_hotbar', slot: 5 });
                    }
                }
                if (cls === 'dark' && !p.buffs.sk_dark_double && !(p.skillCds.sk_dark_double > 0) && p.mp >= 20) {
                    eng.dispatchCommand({ type: 'use_hotbar', slot: 5 });
                }
            }

            // 3. 應對首領紅圈詠唱：優先斷招，否則於危急時瞬移／護盾／散開
            if (boss.castState && boss.castState.duration > 0) {
                const remain = boss.castState.duration - boss.castState.elapsed;
                if (interruptSkill && !(p.skillCds[interruptSkill.id] > 0) && p.mp >= interruptSkill.mp) {
                    const dist = Math.hypot(p.u - boss.u, p.v - boss.v);
                    if (dist <= Math.max(interruptSkill.range || 2.2, boss.hitboxRadius || 0)) {
                        eng.dispatchCommand({ type: 'use_hotbar', slot: interruptSkill.slot });
                    }
                }
                if (boss.castState && remain <= 0.55 && remain > 0.05) {
                    const zones = boss.castState.zones || [{ u: boss.castState.castU, v: boss.castState.castV, radius: boss.castState.radius }];
                    const playerInDanger = zones.some(z => isPointInZoneSimple(p.u, p.v, z));
                    if (playerInDanger && !(p.skillCds.teleport_scroll > 0)) {
                        eng.dispatchCommand({ type: 'use_teleport_scroll' });
                    } else if (playerInDanger && !(p.skillCds.tactical_shield > 0) && p.mp >= 25) {
                        eng.dispatchCommand({ type: 'cast_tactical_shield' });
                    }
                    if (companions.length && eng.state.squadScatter.cdUntil <= now && !eng.state.squadScatter.until) {
                        eng.dispatchCommand({ type: 'squad_scatter' });
                    }
                }
            }

            // 4. 連攜能量滿 100 → 立即施放終極奧義 [R]
            if (eng.state.synergy.energy >= combat.SYNERGY_MAX && now >= (eng.state.synergy.cdUntil || 0)) {
                ultWindowActive = true;
                const uRes = eng.dispatchCommand({ type: 'cast_synergy_ultimate' });
                ultWindowActive = false;
                if (uRes.ok) {
                    ultCount++;
                    if (ultCount === 1) firstUltDmg = uRes.totalPlayerDmg;
                    dmgUlt += uRes.totalPlayerDmg;
                    dmgComp += uRes.totalAllyDmg;
                }
            }

            // 5. 職業主力輸出技能循環（每 0.2s 檢查一次，避免卡步）
            if (step % 4 === 0 && !p.dead && boss.hp > 0) {
                if (cls === 'mage') {
                    // 法師優先：烈炎術(槽6) > 火球術(槽3) > 光箭(槽2)
                    if (!(p.skillCds.sk_blaze > 0) && p.mp >= 28) eng.dispatchCommand({ type: 'use_hotbar', slot: 6, smartApproach: true });
                    else if (!(p.skillCds.sk_fireball > 0) && p.mp >= 15) eng.dispatchCommand({ type: 'use_hotbar', slot: 3, smartApproach: true });
                    else if (!(p.skillCds.sk_lightarrow > 0) && p.mp >= 5) eng.dispatchCommand({ type: 'use_hotbar', slot: 2, smartApproach: true });
                } else if (cls === 'illusion') {
                    // 幻術：混亂(槽6/槽2共用 CD)
                    if (!(p.skillCds.sk_illu_confuse > 0) && p.mp >= 15) eng.dispatchCommand({ type: 'use_hotbar', slot: 6, smartApproach: true });
                } else if (cls === 'elf') {
                    if (!(p.skillCds.sk_elf_triple > 0) && p.mp >= 15) eng.dispatchCommand({ type: 'use_hotbar', slot: 6, smartApproach: true });
                } else if (cls === 'dragon') {
                    if (!(p.skillCds.sk_dragon_slaughter > 0) && p.mp >= 12) eng.dispatchCommand({ type: 'use_hotbar', slot: 6, smartApproach: true });
                    else if (!(p.skillCds.sk_dragon_guardbreak > 0)) eng.dispatchCommand({ type: 'use_hotbar', slot: 2, smartApproach: true });
                } else if (cls === 'royal') {
                    if (!(p.skillCds.sk_royal_callally > 0) && p.mp >= 30) eng.dispatchCommand({ type: 'use_hotbar', slot: 6, smartApproach: true });
                } else if (cls === 'knight') {
                    if (!(p.skillCds.sk_shock_stun > 0) && p.mp >= 12) eng.dispatchCommand({ type: 'use_hotbar', slot: 6, smartApproach: true });
                } else if (cls === 'dark') {
                    if (!(p.skillCds.sk_dark_crit > 0) && p.mp >= 14) eng.dispatchCommand({ type: 'use_hotbar', slot: 6, smartApproach: true });
                } else if (cls === 'warrior') {
                    if (!(p.skillCds.sk_warrior_roar > 0) && p.mp >= 8) eng.dispatchCommand({ type: 'use_hotbar', slot: 6, smartApproach: true });
                }
            }
        }

        eng.advance(50);

        // 消費並歸因本步所有事件
        const evs = eng.drainEvents();
        let sawUltCastThisStep = false;
        for (const ev of evs) {
            if (ev.type === 'synergy_ultimate_cast') sawUltCastThisStep = true;
            if (ev.type === 'skill_cast') lastCastSkillId = ev.skillId;
            if (ev.type === 'player_attack') lastCastSkillId = null;
            if (ev.type === 'player_potion_used') potsUsed++;
            if (ev.type === 'boss_cast_interrupted') interrupts++;
            if (ev.type === 'damage_number') {
                if (ev.target === 'player' && ev.dmg > 0) {
                    dmgTaken += ev.dmg;
                } else if (ev.target === 'mob' && ev.dmg > 0) {
                    const isUltSkill = ev.skillId && Object.values(combat.CLASS_ULTIMATES).some(u => u.id === ev.skillId);
                    if (isUltSkill || ultWindowActive) {
                        // 已由 uRes.totalPlayerDmg 精確統計，不重複加
                    } else if (ev.sourceUid && ev.sourceUid !== 'player') {
                        // 排除奧義合擊（已於 uRes.totalAllyDmg 統計）
                        if (!sawUltCastThisStep) dmgComp += ev.dmg;
                    } else if (ev.skillId || lastCastSkillId) {
                        dmgSkill += ev.dmg;
                    } else {
                        dmgBasic += ev.dmg;
                    }
                }
            }
        }
        lastCastSkillId = null;

        if (eng.player.dead) { outcome = 'defeat'; break; }
        if (boss.state === eng.MOB_STATES.DEAD || boss.hp <= 0) { outcome = 'victory'; break; }
    }

    const elapsedSec = Math.max(0.05, eng.state.simTimeSec);
    const totalDealt = Math.max(1, bossMaxHp - Math.max(0, boss.hp));
    const sumAttributed = Math.max(1, dmgBasic + dmgSkill + dmgUlt + dmgComp);
    return {
        outcome,
        elapsedSec,
        bossMaxHp,
        bossHpLeft: Math.max(0, boss.hp),
        effDps: totalDealt / elapsedSec,
        basicPct: (dmgBasic / sumAttributed) * 100,
        skillPct: (dmgSkill / sumAttributed) * 100,
        ultPct: (dmgUlt / sumAttributed) * 100,
        compPct: (dmgComp / sumAttributed) * 100,
        firstUltDmg,
        ultCount,
        partBroken: !!(boss.partBreak && boss.partBreak.broken),
        oomPct: totalSteps > 0 ? (oomSteps / totalSteps) * 100 : 0,
        dmgTaken,
        dtps: dmgTaken / elapsedSec,
        potsUsed,
        interrupts
    };
}

function aggregateRuns(runs) {
    const n = runs.length || 1;
    const wins = runs.filter(r => r.outcome === 'victory');
    const defeats = runs.filter(r => r.outcome === 'defeat');
    const avg = fn => runs.reduce((s, r) => s + fn(r), 0) / n;
    const ttkAvg = wins.length ? wins.reduce((s, r) => s + r.elapsedSec, 0) / wins.length : null;
    return {
        n,
        winPct: +(wins.length / n * 100).toFixed(1),
        defeatPct: +(defeats.length / n * 100).toFixed(1),
        timeoutPct: +((n - wins.length - defeats.length) / n * 100).toFixed(1),
        ttkSec: ttkAvg != null ? +ttkAvg.toFixed(1) : null,
        effDps: +avg(r => r.effDps).toFixed(1),
        basicPct: +avg(r => r.basicPct).toFixed(1),
        skillPct: +avg(r => r.skillPct).toFixed(1),
        ultPct: +avg(r => r.ultPct).toFixed(1),
        compPct: +avg(r => r.compPct).toFixed(1),
        firstUltDmg: Math.round(avg(r => r.firstUltDmg)),
        ultCount: +avg(r => r.ultCount).toFixed(1),
        breakPct: +(runs.filter(r => r.partBroken).length / n * 100).toFixed(0),
        oomPct: +avg(r => r.oomPct).toFixed(1),
        dmgTaken: Math.round(avg(r => r.dmgTaken)),
        dtps: +avg(r => r.dtps).toFixed(1),
        potsUsed: +avg(r => r.potsUsed).toFixed(1),
        interrupts: +avg(r => r.interrupts).toFixed(1)
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. 基準 1：拆解 scripts/profile-toi-ultimates.mjs 差距根因
// ─────────────────────────────────────────────────────────────────────────────
function runBenchmark1() {
    const fakeStats = {
        lv: 84, hp: 3000, mhp: 3000, mp: 600, mmp: 600, ac: -95, mr: 110,
        meleeDmg: 85, rangedDmg: 85, meleeHit: 120, rangedHit: 120, extraDmg: 25,
        wpnDmgS: 24, wpnDmgL: 24, int: 35, itemSp: 28, magicDmg: 15,
        magicCrit: 25, magicCritDmg: 65, attackIntervalSec: 0.32
    };

    // 1A: 完整重現原腳本（50 種子，全 8 職 × 7 層傲慢）
    const origMatrix = {};
    for (const cls of CLASSES) {
        origMatrix[cls] = {};
        for (const bossId of toi.TOI_FLOOR_ORDER) {
            let dmgSum = 0, breaks = 0;
            const N = 50;
            for (let seed = 1; seed <= N; seed++) {
                const map = maps.createBossHallArena(bossId);
                const eng = combat.createCombatEngine({
                    iso, map, seed,
                    playerStats: { ...fakeStats, cls, isRanged: cls === 'elf' }
                });
                eng.setMap(map, null, { bossId, difficulty: 'authentic', formalMode: false });
                const boss = eng.state.mobs.find(m => m.role === 'boss');
                eng.player.u = boss.u + 1;
                eng.player.v = boss.v;
                const before = boss.hp;
                eng.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
                eng.dispatchCommand({ type: 'cast_synergy_ultimate' });
                dmgSum += before - boss.hp;
                if (boss.partBreak && boss.partBreak.broken) breaks++;
            }
            origMatrix[cls][bossId] = { meanDmg: Math.round(dmgSum / N), breakPct: Math.round(breaks / N * 100) };
        }
    }

    // 1B: 因子歸因瀑布（以 41F 幻象眼魔 MR=75, AC=-53, DR=8 為標準目標解析法師 vs 騎士）
    // 同步驗證數值拆解與引擎實測
    const realLv84Presets = {};
    for (const cls of CLASSES) realLv84Presets[cls] = buildRegularPlayerObj(cls, 'lv84').preset;

    // 用真實引擎跑「後期 Lv.84 真實配裝」的首發奧義（41F & 100F）
    const realLv84Ult = {};
    for (const cls of CLASSES) {
        realLv84Ult[cls] = {};
        for (const bossId of ['toi_phantom', 'toi_reaper']) {
            let dmgSum = 0, breaks = 0;
            const N = 50;
            for (let seed = 1; seed <= N; seed++) {
                const map = maps.createBossHallArena(bossId);
                const eng = combat.createCombatEngine({ iso, map, seed, playerStats: Object.assign({}, realLv84Presets[cls]) });
                eng.setMap(map, null, { bossId, difficulty: 'authentic', formalMode: false });
                const boss = eng.state.mobs.find(m => m.role === 'boss');
                eng.player.u = boss.u + 1;
                eng.player.v = boss.v;
                const before = boss.hp;
                eng.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
                eng.dispatchCommand({ type: 'cast_synergy_ultimate' });
                dmgSum += before - boss.hp;
                if (boss.partBreak && boss.partBreak.broken) breaks++;
            }
            realLv84Ult[cls][bossId] = { meanDmg: Math.round(dmgSum / N), breakPct: Math.round(breaks / N * 100) };
        }
    }

    // 補齊假面板物理欄位對照（只改測法偏差：給物理與法系等價的 25% 爆率、65% 爆傷、黑妖 100%、雙破/勇猛）
    const fairFakeUlt = {};
    for (const cls of CLASSES) {
        let dmgSum = 0;
        const N = 50;
        for (let seed = 1; seed <= N; seed++) {
            const map = maps.createBossHallArena('toi_phantom');
            const eng = combat.createCombatEngine({
                iso, map, seed,
                playerStats: {
                    ...fakeStats, cls, isRanged: cls === 'elf',
                    meleeCrit: 25, meleeCritDmg: cls === 'dark' ? 100 : 65,
                    rangedCrit: 25, rangedCritDmg: 65,
                    liveBuffFlags: {
                        braveChance: cls === 'royal' ? 0.15 : 0, braveMult: 1.5,
                        doubleChance: cls === 'dark' ? 0.25 : 0
                    }
                }
            });
            eng.setMap(map, null, { bossId: 'toi_phantom', difficulty: 'authentic', formalMode: false });
            const boss = eng.state.mobs.find(m => m.role === 'boss');
            eng.player.u = boss.u + 1; eng.player.v = boss.v;
            const before = boss.hp;
            eng.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
            eng.dispatchCommand({ type: 'cast_synergy_ultimate' });
            dmgSum += before - boss.hp;
        }
        fairFakeUlt[cls] = Math.round(dmgSum / N);
    }

    // 精確數學因子分解（41F 幻象眼魔 MR=75 → mrMult=0.625, stagger=1.5）
    const mr41 = 0.625;
    const mageBugCoef = combat.magicDamageCoef(35, 28 + 15, 0, 10); // 14.375
    const mageFixCoef = combat.magicDamageCoef(35, 28, 0, 10);      // 11.5625
    const mageDiceAvg = 10 * 6.5 + 95; // 160
    const mageBugExpected = mageDiceAvg * mageBugCoef * 1.65 * 3.0 * mr41 * 1.5;
    const mageFixSpOnly = (mageDiceAvg + 15) * mageFixCoef * 1.65 * 3.0 * mr41 * 1.5;
    const mageSingleSpellNoAutoCrit = (mageDiceAvg + 15) * mageFixCoef * (1 + 0.25 * 0.65) * 1.0 * mr41 * 1.5;

    // 調校方案模擬試算（不修改引擎檔案，於本腳本獨立計算調校後 8 職 Lv.84 首發奧義對照 41F & 100F）
    const proposedLv84Ult = {};
    for (const cls of CLASSES) {
        const ps = realLv84Presets[cls];
        const ult = combat.CLASS_ULTIMATES[cls];
        proposedLv84Ult[cls] = {};
        for (const bossId of ['toi_phantom', 'toi_reaper']) {
            const bSpec = toi.TOI_FLOORS[bossId];
            const bMrMult = bSpec.mr <= 100 ? (100 - bSpec.mr / 2) / 100 : 0.5 - (bSpec.mr - 100) / 1000;
            const bDr = Math.min(18, 6 + bSpec.floor * 2) + 4; // dr + hardSkin
            let dmg = 0;
            if (ult.mode === 'magic') {
                // 調校方案：1) magicDmg 改回加法基底不進 itemSp；2) 魔法奧義總計為「1.15 發(法師) / 1.10 發(幻術) 單發高階法術，按真實暴擊期望+必爆保底上限 1.35x」
                const fixCoef = combat.magicDamageCoef(ps.int, ps.itemSp, 0, ult.magicTier || 8);
                const diceAvg = ult.baseDice[0] * (ult.baseDice[1] + 1) / 2 + ult.dmgBase + (ps.magicDmg || 0);
                const critExp = 1 + Math.min(0.45, ((ps.magicCrit || 0) / 100 + 0.25) * ((ps.magicCritDmg || 50) / 100));
                const scale = cls === 'mage' ? 1.15 : 1.35; // 幻術 8 階基底較低，略提係數補平
                const auraSelf = 1; // 奧義本身不再搶先吃到自己還沒放完的光環
                dmg = Math.round(diceAvg * fixCoef * critExp * scale * bMrMult * 1.5 * auraSelf);
            } else {
                // 調校方案：物理奧義解除 5.2 死上限，改為「固定 3.2 秒等價普攻量（含攻速／多段／副手期望，上下限 [3.5, 11.0]），且奧義享 +35% 暴擊率加成」
                const itv = Math.max(0.18, ps.attackIntervalSec);
                const extraSwings = 1 + (ps.equipExtraAtk || 0) + (ps.offhandRatio || 0);
                const equiv = Math.max(3.5, Math.min(11.0, (3.2 / itv) * extraSwings));
                const isR = ult.mode === 'ranged';
                const baseStat = isR ? (ps.rangedDmg || 0) : (ps.meleeDmg || 0);
                const critRate = Math.min(1, ((isR ? (ps.rangedCrit || 5) : (ps.meleeCrit || 5)) + 35) / 100);
                const critDmg = (isR ? (ps.rangedCritDmg || 50) : (ps.meleeCritDmg || 50)) / 100;
                const wpnAvg = (ps.wpnDmgL + 1) / 2;
                const singleAvg = Math.max(15, (wpnAvg + baseStat) * (1 + critRate * critDmg) + (ps.extraDmg || 0) - bDr);
                const procMult = (ps.liveBuffFlags && ps.liveBuffFlags.doubleChance ? 1.25 : 1)
                    * (ps.liveBuffFlags && ps.liveBuffFlags.braveChance ? 1.075 : 1)
                    * (ps.isDualBlade ? 1.05 : 1);
                dmg = Math.round(singleAvg * equiv * procMult * 1.5);
            }
            proposedLv84Ult[cls][bossId] = dmg;
        }
    }

    return {
        origMatrix,
        fairFakeUlt,
        realLv84Ult,
        proposedLv84Ult,
        factorMath: {
            mageBugCoef: +mageBugCoef.toFixed(4),
            mageFixCoef: +mageFixCoef.toFixed(4),
            magicDmgBugFactor: +(mageBugExpected / mageFixSpOnly).toFixed(3),
            tripleAutoCritFactor: +(mageFixSpOnly / mageSingleSpellNoAutoCrit).toFixed(3),
            mageBugExpected: Math.round(mageBugExpected),
            mageFixSpOnly: Math.round(mageFixSpOnly),
            mageSingleSpellNoAutoCrit: Math.round(mageSingleSpellNoAutoCrit),
            knightOrig41F: origMatrix.knight.toi_phantom.meanDmg,
            knightFairFake41F: fairFakeUlt.knight,
            mageOrig41F: origMatrix.mage.toi_phantom.meanDmg,
            illusionOrig41F: origMatrix.illusion.toi_phantom.meanDmg
        }
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. 基準 2：同價位正規配裝全 8 職完整實戰模擬（3 檔 × 6 王 × 單人/3傭兵）
// ─────────────────────────────────────────────────────────────────────────────
function runBenchmark2() {
    const tiers = ['lv65', 'lv84', 'lv90'];
    const bosses = ['baphomet', 'dk', 'valakas', 'toi_phantom', 'toi_iris', 'toi_reaper'];
    const SEEDS = 5;

    const presets = {};
    const results = {};
    for (const tier of tiers) {
        presets[tier] = {};
        results[tier] = {};
        for (const cls of CLASSES) {
            const built = buildRegularPlayerObj(cls, tier);
            presets[tier][cls] = built.preset;
            results[tier][cls] = { solo: {}, squad3: {} };
            const mercs = buildStandard3Mercs(built.preset.lv);
            for (const bossId of bosses) {
                const soloRuns = [];
                const squadRuns = [];
                for (let s = 1; s <= SEEDS; s++) {
                    soloRuns.push(simulateFullFight({ playerStats: built.preset, bossId, companions: [], seed: s * 17 + 3, maxSec: 180, mode: 'active' }));
                    squadRuns.push(simulateFullFight({ playerStats: built.preset, bossId, companions: mercs, seed: s * 17 + 3, maxSec: 180, mode: 'active' }));
                }
                results[tier][cls].solo[bossId] = aggregateRuns(soloRuns);
                results[tier][cls].squad3[bossId] = aggregateRuns(squadRuns);
            }
        }
    }

    // 附加對照：純自動戰鬥（autoCombat 不手按技能／奧義），於 Lv.84 打巴風特與 41F
    const pureAutoLv84 = {};
    for (const cls of CLASSES) {
        pureAutoLv84[cls] = {};
        for (const bossId of ['baphomet', 'toi_phantom']) {
            const runs = [];
            for (let s = 1; s <= 3; s++) {
                runs.push(simulateFullFight({ playerStats: presets.lv84[cls], bossId, companions: [], seed: s * 31, maxSec: 180, mode: 'pure_auto' }));
            }
            pureAutoLv84[cls][bossId] = aggregateRuns(runs);
        }
    }

    return { tiers, bosses, presets, results, pureAutoLv84 };
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. 基準 3：.testdata/ 7 份真實存檔實測
// ─────────────────────────────────────────────────────────────────────────────
function runBenchmark3() {
    const dir = path.join(ROOT, '.testdata');
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
    const bosses = ['baphomet', 'valakas', 'toi_phantom', 'toi_reaper'];
    const SEEDS = 5;
    const out = [];

    for (const f of files) {
        const loaded = loadTestdataPreset(path.join(dir, f));
        const ps = loaded.preset;
        const mercs = buildStandard3Mercs(ps.lv);
        const solo = {}, squad3 = {};
        for (const bossId of bosses) {
            const rSolo = [], rSquad = [];
            for (let s = 1; s <= SEEDS; s++) {
                rSolo.push(simulateFullFight({ playerStats: ps, bossId, companions: [], seed: s * 23 + 7, maxSec: 180, mode: 'active' }));
                rSquad.push(simulateFullFight({ playerStats: ps, bossId, companions: mercs, seed: s * 23 + 7, maxSec: 180, mode: 'active' }));
            }
            solo[bossId] = aggregateRuns(rSolo);
            squad3[bossId] = aggregateRuns(rSquad);
        }
        out.push({
            file: f,
            cls: ps.cls,
            lv: ps.lv,
            mastery: ps.mastery || '-',
            summaryStats: {
                mhp: ps.mhp, mmp: ps.mmp, ac: ps.ac, dr: ps.dr, mr: ps.mr,
                meleeDmg: ps.meleeDmg, rangedDmg: ps.rangedDmg, extraDmg: ps.extraDmg,
                meleeHit: ps.meleeHit, rangedHit: ps.rangedHit,
                int: ps.int, itemSp: ps.itemSp, magicDmg: ps.magicDmg,
                magicCrit: ps.magicCrit, magicCritDmg: ps.magicCritDmg,
                wpnDmgS: ps.wpnDmgS, wpnDmgL: ps.wpnDmgL,
                aspd: +ps.attackIntervalSec.toFixed(3),
                mpRegen: ps.mpRegen,
                pot: `${ps.potName}(${ps.potHealAmount})`
            },
            solo,
            squad3
        });
    }
    return { bosses, saves: out };
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. 主流程與格式化輸出
// ─────────────────────────────────────────────────────────────────────────────
const t0 = Date.now();
const b1 = runBenchmark1();
const t1 = Date.now();
const b2 = runBenchmark2();
const t2 = Date.now();
const b3 = runBenchmark3();
const t3 = Date.now();

console.log('========================================================================');
console.log('《放置天堂》v5.0.3 八職完整戰鬥平衡模擬結果');
console.log(`耗時：基準1=${((t1 - t0) / 1000).toFixed(2)}s｜基準2=${((t2 - t1) / 1000).toFixed(2)}s｜基準3=${((t3 - t2) / 1000).toFixed(2)}s｜總計=${((t3 - t0) / 1000).toFixed(2)}s`);
console.log('========================================================================');

console.log('\n[基準 1] profile-toi-ultimates.mjs 差距拆解（41F 幻象眼魔 / 100F 鐮刀死神）');
console.log('cls,name,orig_41F,orig_100F,orig_41F_break%,fairFake_41F,realLv84_41F,realLv84_100F,proposedLv84_41F,proposedLv84_100F');
for (const cls of CLASSES) {
    console.log([
        cls, CLASS_NAMES[cls],
        b1.origMatrix[cls].toi_phantom.meanDmg,
        b1.origMatrix[cls].toi_reaper.meanDmg,
        b1.origMatrix[cls].toi_phantom.breakPct,
        b1.fairFakeUlt[cls],
        b1.realLv84Ult[cls].toi_phantom.meanDmg,
        b1.realLv84Ult[cls].toi_reaper.meanDmg,
        b1.proposedLv84Ult[cls].toi_phantom,
        b1.proposedLv84Ult[cls].toi_reaper
    ].join(','));
}
console.log('因子拆解(41F):', JSON.stringify(b1.factorMath));

console.log('\n[基準 2A] 同價位三檔正規配裝 2D 轉接面板（經原版 recomputeStats）');
console.log('tier,cls,mhp,mmp,ac,dr,mr,mDmg,rDmg,eDmg,mHit,rHit,int,itemSp,magDmg,magCrit,wpnL,aspd,mpR,extAtk,offRatio');
for (const tier of b2.tiers) {
    for (const cls of CLASSES) {
        const p = b2.presets[tier][cls];
        console.log([
            tier, cls, p.mhp, p.mmp, p.ac, p.dr, p.mr,
            p.meleeDmg, p.rangedDmg ?? '-', p.extraDmg, p.meleeHit, p.rangedHit ?? '-',
            p.int, p.itemSp, p.magicDmg, `${p.magicCrit}/${p.magicCritDmg}`,
            p.wpnDmgL, p.attackIntervalSec.toFixed(3), p.mpRegen, p.equipExtraAtk, p.offhandRatio.toFixed(2)
        ].join(','));
    }
}

console.log('\n[基準 2B] 全 8 職完整戰鬥總覽（Lv.84 後期正規裝｜單人 vs 3傭兵）');
console.log('party,boss,cls,win%,ttk,effDps,basic%,skill%,ult%,comp%,ult1Dmg,break%,oom%,dtps,pots');
for (const party of ['solo', 'squad3']) {
    for (const bossId of b2.bosses) {
        for (const cls of CLASSES) {
            const r = b2.results.lv84[cls][party][bossId];
            console.log([
                party, bossId, cls, r.winPct, r.ttkSec ?? 'FAIL', r.effDps,
                r.basicPct, r.skillPct, r.ultPct, r.compPct, r.firstUltDmg,
                r.breakPct, r.oomPct, r.dtps, r.potsUsed
            ].join(','));
        }
    }
}

console.log('\n[基準 2C] 三檔跨王平均摘要（Solo 單人 6 王平均）');
console.log('tier,cls,avgWin%,avgDps,avgBasic%,avgSkill%,avgUlt%,avgBreak%,avgOom%,avgPots');
for (const tier of b2.tiers) {
    for (const cls of CLASSES) {
        const rows = b2.bosses.map(b => b2.results[tier][cls].solo[b]);
        const mean = k => +(rows.reduce((s, r) => s + r[k], 0) / rows.length).toFixed(1);
        console.log([
            tier, cls, mean('winPct'), mean('effDps'), mean('basicPct'), mean('skillPct'),
            mean('ultPct'), mean('breakPct'), mean('oomPct'), mean('potsUsed')
        ].join(','));
    }
}

console.log('\n[基準 2D] 三檔跨王平均摘要（Squad3 帶 3 傭兵 6 王平均）');
console.log('tier,cls,avgWin%,avgDps,avgBasic%,avgSkill%,avgUlt%,avgComp%,avgBreak%,avgOom%,avgPots');
for (const tier of b2.tiers) {
    for (const cls of CLASSES) {
        const rows = b2.bosses.map(b => b2.results[tier][cls].squad3[b]);
        const mean = k => +(rows.reduce((s, r) => s + r[k], 0) / rows.length).toFixed(1);
        console.log([
            tier, cls, mean('winPct'), mean('effDps'), mean('basicPct'), mean('skillPct'),
            mean('ultPct'), mean('compPct'), mean('breakPct'), mean('oomPct'), mean('potsUsed')
        ].join(','));
    }
}

console.log('\n[基準 2E] Lv.84 純自動戰鬥（不按技能／奧義）對照：巴風特 & 41F');
console.log('boss,cls,win%,ttk,effDps,pots');
for (const bossId of ['baphomet', 'toi_phantom']) {
    for (const cls of CLASSES) {
        const r = b2.pureAutoLv84[cls][bossId];
        console.log([bossId, cls, r.winPct, r.ttkSec ?? 'FAIL', r.effDps, r.potsUsed].join(','));
    }
}

console.log('\n[基準 3] .testdata/ 7 份真實存檔實測（單人 & 3傭兵）');
console.log('file,cls,lv,party,boss,win%,ttk,effDps,basic%,skill%,ult%,comp%,ult1Dmg,break%,oom%,pots');
for (const sv of b3.saves) {
    for (const party of ['solo', 'squad3']) {
        for (const bossId of b3.bosses) {
            const r = sv[party][bossId];
            console.log([
                sv.file, sv.cls, sv.lv, party, bossId, r.winPct, r.ttkSec ?? 'FAIL', r.effDps,
                r.basicPct, r.skillPct, r.ultPct, r.compPct, r.firstUltDmg, r.breakPct, r.oomPct, r.potsUsed
            ].join(','));
        }
    }
}

if (process.argv.includes('--json')) {
    console.log('\n__JSON_BEGIN__');
    console.log(JSON.stringify({ b1, b2, b3 }));
    console.log('__JSON_END__');
}
