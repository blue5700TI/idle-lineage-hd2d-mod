/**
 * data/db-town-scenes.js — v4.0 全 23 座城鎮／安全區 HD-2D 大底圖與 NPC／流浪收購站位資料表
 *
 * 自原 mod/mod-theme-lineage.js 抽離之純靜態資料模組（UMD，瀏覽器端無條件掛載 window.L1_TOWN_SCENES）。
 * 包含 15 座城鎮村莊、3 座攻城城堡與 5 座高階地城樞紐安全區之底圖對照、152 名 NPC 站位、
 * 雙流浪收購站位與精靈量測基準。
 */
(function (root, factory) {
    try {
        var api = factory();
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.L1_TOWN_SCENES = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[db-town-scenes] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    var TOWN_HD_BACKDROPS = {
        '說話之島村莊.jpg': 'rpg/arenas/town_talking_hd.jpg?v=l1town2',
        '奇岩城鎮.jpg': 'rpg/arenas/town_giran_hd.jpg?v=l1town2',
        '古魯丁村莊.jpg': 'rpg/arenas/town_gludin_hd.jpg?v=l1town2',
        '亞丁城鎮.jpg': 'rpg/arenas/town_aden_hd.jpg?v=l1town2',
        '銀騎士村莊.jpg': 'rpg/arenas/town_silver_knight_hd.jpg?v=l1town2',
        '妖精森林村莊.jpg': 'rpg/arenas/town_elf_hd.jpg?v=l1town2',
        '海音城鎮.jpg': 'rpg/arenas/town_heine_hd.jpg?v=l1town3',
        '歐瑞村莊.jpg': 'rpg/arenas/town_oren_hd.jpg?v=l1town2',
        '威頓村莊.jpg': 'rpg/arenas/town_witon_hd.jpg?v=l1town2',
        '象牙塔（1~3樓）.jpg': 'rpg/arenas/town_ivory_tower_hd.jpg?v=l1town2',
        '燃柳村莊.jpg': 'rpg/arenas/town_gludio_hd.jpg?v=l1town2',
        '海賊島村莊.jpg': 'rpg/arenas/town_pirate_village_hd.jpg?v=l1town2',
        '沉默洞穴.jpg': 'rpg/arenas/town_silent_hd.jpg?v=l1town2',
        'silentcave.png': 'rpg/arenas/town_silent_hd.jpg?v=l1town2',
        '希培利亞.jpg': 'rpg/arenas/town_hyperia_hd.jpg?v=l1town2',
        '貝希摩斯.jpg': 'rpg/arenas/town_behemoth_hd.jpg?v=l1town2',
        '肯特城.jpg': 'rpg/arenas/town_kent_castle_hd.jpg?v=l1town2',
        '風木城.jpg': 'rpg/arenas/town_windwood_castle_hd.jpg?v=l1town2',
        '海音城.jpg': 'rpg/arenas/town_heine_castle_hd.jpg?v=l1town2',
        '席琳神殿.jpg': 'rpg/arenas/town_sherine_hd.jpg?v=l1town2',
        '炎魔謁見所.jpg': 'rpg/arenas/town_flame_audience_hd.jpg?v=l1town2',
        '傲慢之塔1樓.jpg': 'rpg/arenas/town_pride_hd.jpg?v=l1town2',
        '時空裂痕入口.jpg': 'rpg/arenas/town_rift_hd.jpg?v=l1town2',
        '長老會議廳.jpg': 'rpg/arenas/town_elder_council_hd.jpg?v=l1town2'
    };

    // 精選 6 座最高頻經典野外練功區 HD-2D 大底圖對照表（可逆式替換，關閉主題即 100% 還原原版）

    var TOWN_FILE_TO_KEY = {
        '說話之島村莊.jpg': 'town_talking',
        '奇岩城鎮.jpg': 'town_giran',
        '古魯丁村莊.jpg': 'town_gludin',
        '亞丁城鎮.jpg': 'town_aden',
        '銀騎士村莊.jpg': 'town_silver_knight',
        '妖精森林村莊.jpg': 'town_elf',
        '海音城鎮.jpg': 'town_heine',
        '歐瑞村莊.jpg': 'town_oren',
        '威頓村莊.jpg': 'town_witon',
        '象牙塔（1~3樓）.jpg': 'town_ivory_tower',
        '燃柳村莊.jpg': 'town_gludio',
        '海賊島村莊.jpg': 'town_pirate_village',
        '沉默洞穴.jpg': 'town_silent',
        'silentcave.png': 'town_silent',
        '希培利亞.jpg': 'town_hyperia',
        '貝希摩斯.jpg': 'town_behemoth',
        '肯特城.jpg': 'town_kent_castle',
        '風木城.jpg': 'town_windwood_castle',
        '海音城.jpg': 'town_heine_castle',
        '席琳神殿.jpg': 'town_sherine',
        '炎魔謁見所.jpg': 'town_flame_audience',
        '傲慢之塔1樓.jpg': 'town_pride',
        '時空裂痕入口.jpg': 'town_rift',
        '長老會議廳.jpg': 'town_elder_council'
    };

    var TOWN_HD_URL_TO_KEY = {
        'town_talking_hd.jpg': 'town_talking',
        'town_giran_hd.jpg': 'town_giran',
        'town_gludin_hd.jpg': 'town_gludin',
        'town_aden_hd.jpg': 'town_aden',
        'town_silver_knight_hd.jpg': 'town_silver_knight',
        'town_elf_hd.jpg': 'town_elf',
        'town_heine_hd.jpg': 'town_heine',
        'town_oren_hd.jpg': 'town_oren',
        'town_witon_hd.jpg': 'town_witon',
        'town_ivory_tower_hd.jpg': 'town_ivory_tower',
        'town_gludio_hd.jpg': 'town_gludio',
        'town_pirate_village_hd.jpg': 'town_pirate_village',
        'town_silent_hd.jpg': 'town_silent',
        'town_hyperia_hd.jpg': 'town_hyperia',
        'town_behemoth_hd.jpg': 'town_behemoth',
        'town_kent_castle_hd.jpg': 'town_kent_castle',
        'town_windwood_castle_hd.jpg': 'town_windwood_castle',
        'town_heine_castle_hd.jpg': 'town_heine_castle',
        'town_sherine_hd.jpg': 'town_sherine',
        'town_flame_audience_hd.jpg': 'town_flame_audience',
        'town_pride_hd.jpg': 'town_pride',
        'town_rift_hd.jpg': 'town_rift',
        'town_elder_council_hd.jpg': 'town_elder_council'
    };

    // 全 23 座安全區（15 城鎮村莊＋3 大攻城城堡＋5 大高階地城／樞紐安全區）HD-2D 實景地標對位表（%座標＝腳點）
    var TOWN_HD_NPC_SPOTS = {
        town_talking: {
            '吉倫': [28, 44],
            '巴辛': [57.5, 55],
            '朵琳': [16, 68],
            '傭兵公會': [43.5, 55.5],
            '詹姆': [21.5, 85.5],
            '甘特': [35.5, 84.5],
            '潘朵拉': [56, 78],
            '尤麗婭': [72.5, 88.5],
            '拉比安尼': [90, 91.5],
            '萊恩': [54.5, 33],
            '法林': [70, 35.5],
            '拉達爾': [82.5, 44.5]
        },
        town_giran: {
            '倫提斯': [22.5, 43.5],
            '蘇瑞耳': [28, 79.5],
            '莫麗雅': [32, 62],
            '海克特': [58.5, 61.5],
            '賽巴斯': [43, 27],
            '哈巴特': [60, 38],
            '傭兵公會': [78, 51],
            '溫諾': [87, 63],
            '愛弗特': [46, 85],
            '邁爾': [63, 80],
            '范吉爾': [82, 90]
        },
        town_gludin: {
            '凱倫': [27, 42],
            '奧斯丁': [55, 44],
            '巴魯特': [51, 64],
            '傭兵公會': [72, 54],
            '露西': [28, 82.5]
        },
        town_aden: {
            '聖使阿卡塔': [43.5, 36.5],
            '拉溫': [28, 56],
            '諾斯': [40, 74],
            '傭兵公會': [51.5, 81],
            '烏普尼': [62, 57],
            '恬金': [82, 41],
            '包武': [65, 76]
        },
        town_silver_knight: {
            '格林': [25.5, 52],
            '芬': [25.5, 81],
            '茉莉': [43.5, 85],
            '雷德': [37, 43.5],
            '喬爾': [53.5, 40],
            '瑞奇': [70, 44],
            '高特': [81, 61],
            '傭兵公會': [61, 79]
        },
        town_elf: {
            '埃爾頻': [26, 46],
            '艾爾': [44, 38],
            '琳達': [58.5, 34],
            '艾利溫': [72, 37.5],
            '安特': [88, 52],
            '那翰': [20.5, 67],
            '羅賓孫': [24, 90.5],
            '芮克妮': [33.5, 73],
            '精靈': [44, 81],
            '精靈女皇': [39.5, 59],
            '潘': [63.5, 87.5],
            '迷幻森林之母': [65, 60],
            '娜魯帕': [77, 57],
            '傭兵公會': [75, 77],
            '布拉伯': [86, 89]
        },
        town_heine: {
            '琉米埃爾': [27.5, 46.5],
            '哈金': [44, 36.5],
            '傭兵公會': [68, 34.5],
            '多文': [86.5, 63],
            '依詩蒂': [79, 46],
            '比特': [26.5, 81.5],
            '依斯巴': [40, 77.5]
        },
        town_oren: {
            '伊貝爾賓': [31.5, 56],
            '希林': [51, 38],
            '畢伍德': [63, 55],
            '傭兵公會': [50.5, 62],
            '大衛': [64, 72],
            '特羅斯': [40.5, 84]
        },
        town_witon: {
            '客盧亞': [37, 42],
            '米米': [26, 61],
            '宙斯之熔岩高崙': [18.5, 81],
            '漢': [48, 36],
            '馬沙': [64.5, 36.5],
            '艾斯倫': [80.5, 51],
            '萊利的輔佐官': [90, 40],
            '傭兵公會': [65, 62],
            '多魯嘉貝爾': [38.5, 84],
            '魔法娃娃商人': [63, 86.5]
        },
        town_ivory_tower: {
            '帕羅': [26, 61],
            '塔拉斯': [38.5, 31],
            '塔斯': [43, 48],
            '迪嘉勒廷': [57, 32],
            '碧恩': [85, 29],
            '巴耶斯': [74.5, 55],
            '迪泰特': [57, 68],
            '神秘的魔法師': [87, 81],
            '傭兵公會': [47, 79]
        },
        town_gludio: {
            '歐斯': [40, 48],
            '傭兵公會': [64, 59]
        },
        town_pirate_village: {
            '波尼': [57.5, 43],
            '庫得': [39.5, 43],
            '希米哲': [71.5, 55],
            '傭兵公會': [48.5, 67]
        },
        town_silent: {
            '史克瓦提': [31.5, 51],
            '雷亞斯': [31.5, 29.5],
            '賽帝亞': [59, 36.5],
            '庫普': [70, 48],
            '可羅蘭斯': [78, 66],
            '康': [26.5, 66],
            '倫得': [45.5, 77],
            '布魯迪卡': [50, 54],
            '傭兵公會': [61, 71.5]
        },
        town_hyperia: {
            '倉庫保管員': [31.5, 36.5],
            '史菲爾': [52.5, 33],
            '巴特爾': [66.5, 49.5],
            '希蓮恩': [48, 53],
            '傭兵公會': [79.5, 88]
        },
        town_behemoth: {
            '倉庫保管員': [38.5, 43.5],
            '森帕爾': [66, 33],
            '皮爾': [31.5, 66.5],
            '普洛凱爾': [48.5, 54.5],
            '傭兵公會': [68, 59]
        },
        town_kent_castle: {
            '血盟': [54.2, 30.5],
            '巴歐': [43, 47.5],
            '尼奇': [66.5, 47.5],
            '伊賽馬利': [33.5, 66.5],
            '肯特守衛隊長': [83.5, 54],
            '潘朵拉': [16, 91.5],
            '奧貝勒': [47, 73],
            '傭兵公會': [75.5, 83.5]
        },
        town_windwood_castle: {
            '血盟': [48.5, 39],
            '寶金': [37.5, 43.5],
            '藍迪西': [61.5, 43.5],
            '風木傭兵隊長': [66.5, 58],
            '赫特': [27, 75],
            '傭兵公會': [55, 83]
        },
        town_heine_castle: {
            '血盟': [31.5, 27],
            '哈金': [57.5, 29.5],
            '海音神官隊長': [74.5, 59.5],
            '須凡': [57.5, 58.5],
            '帝倫': [14.5, 55.5],
            '傭兵公會': [76.5, 83]
        },
        town_sherine: {
            '席琳': [68.5, 44.5],
            '伊奧': [42.5, 65.5],
            '傭兵公會': [22, 42]
        },
        town_flame_audience: {
            '炎魔之影': [52.5, 59.5],
            '小惡魔': [22, 67],
            '炎魔鐵匠': [36.5, 45.5],
            '炎魔的輔佐官': [72.5, 45.5],
            '傭兵公會': [61, 75]
        },
        town_pride: {
            '雜貨商人': [28.5, 42],
            '巴姆特': [83.5, 56],
            '傲慢之塔': [50.5, 55.5],
            '傭兵公會': [23, 88.5]
        },
        town_rift: {
            '時空裂痕': [49, 53],
            '傭兵公會': [72, 60]
        },
        town_elder_council: {
            '真．冥皇丹特斯': [50, 35.5],
            '亞提利歐': [29.5, 52.5],
            '傭兵公會': [72, 47.5]
        }
    };

    var TOWN_HD_BUYER_SPOTS = {
        town_talking: [46, 68],
        town_giran: [73, 68],
        town_gludin: [24, 59],
        town_aden: [49, 57],
        town_silver_knight: [46, 64],
        town_elf: [54, 71],
        town_heine: [40, 60],
        town_oren: [52, 79],
        town_witon: [44, 65],
        town_ivory_tower: [69, 78],
        town_gludio: [49, 66],
        town_pirate_village: [60, 71],
        town_silent: [42, 39],
        town_hyperia: [34, 67],
        town_behemoth: [59, 68],
        town_kent_castle: [55, 57],
        town_windwood_castle: [38, 64],
        town_heine_castle: [47, 43],
        town_sherine: [54, 71],
        town_flame_audience: [40, 76],
        town_pride: [62, 75],
        town_rift: [31, 55],
        town_elder_council: [51, 74]
    };

    // 第 2 位收購玩家（龍鑽／金幣雙收購同時在場）專屬獨立安全平地點，徹底避免與首位及鄰近 NPC 互擋
    var TOWN_HD_BUYER_SPOTS_ALT = {
        town_talking: [31, 63],
        town_giran: [37, 47],
        town_gludin: [61, 74],
        town_aden: [79, 58],
        town_silver_knight: [64, 55],
        town_elf: [53, 51],
        town_heine: [55, 49],
        town_oren: [40, 45],
        town_witon: [58, 49],
        town_ivory_tower: [37, 68],
        town_gludio: [29, 57],
        town_pirate_village: [55, 56],
        town_silent: [38, 64],
        town_hyperia: [62, 66],
        town_behemoth: [43, 76],
        town_kent_castle: [39, 85],
        town_windwood_castle: [51, 62],
        town_heine_castle: [67, 74],
        town_sherine: [31, 76],
        town_flame_audience: [74, 62],
        town_pride: [38, 69],
        town_rift: [52, 74],
        town_elder_council: [67, 70]
    };

    // 離線實測 classanim 站立精靈透明留白比例 [topPadRatio, botPadRatio, visW, visH]，免執行期逐像素掃描
    var BUYER_SPRITE_METRICS = {
        '公主': [0.394, 0.251, 18, 55],
        '女妖精': [0.383, 0.261, 19, 53],
        '女幻術士': [0.23, 0.264, 28, 54],
        '女戰士': [0.291, 0.348, 39, 60],
        '女法師': [0.353, 0.304, 17, 59],
        '女騎士': [0.314, 0.281, 27, 55],
        '女黑暗妖精': [0.267, 0.272, 23, 60],
        '女龍騎士': [0.363, 0.281, 23, 53],
        '王子': [0.421, 0.233, 20, 57],
        '男妖精': [0.205, 0.361, 26, 58],
        '男幻術士': [0.223, 0.321, 23, 61],
        '男戰士': [0.358, 0.241, 34, 66],
        '男法師': [0.35, 0.29, 22, 60],
        '男騎士': [0.313, 0.275, 29, 60],
        '男黑暗妖精': [0.285, 0.253, 28, 58],
        '男龍騎士': [0.435, 0.218, 29, 61],
        '真夏納公主': [0.397, 0.241, 45, 56],
        '真夏納女妖精': [0.296, 0.351, 43, 55],
        '真夏納女幻術士': [0.308, 0.327, 67, 81],
        '真夏納女戰士': [0.267, 0.358, 69, 65],
        '真夏納女法師': [0.323, 0.35, 55, 79],
        '真夏納女騎士': [0.205, 0.309, 69, 66],
        '真夏納女黑暗妖精': [0.205, 0.343, 58, 80],
        '真夏納女龍騎士': [0.394, 0.274, 44, 64],
        '真夏納王子': [0.346, 0.304, 52, 64],
        '真夏納男妖精': [0.246, 0.342, 51, 68],
        '真夏納男幻術士': [0.288, 0.325, 56, 82],
        '真夏納男戰士': [0.264, 0.271, 73, 96],
        '真夏納男法師': [0.172, 0.306, 46, 99],
        '真夏納男騎士': [0.258, 0.322, 34, 62],
        '真夏納男黑暗妖精': [0.316, 0.31, 52, 73],
        '真夏納男龍騎士': [0.342, 0.374, 52, 65]
    };

    return {
        TOWN_HD_BACKDROPS: TOWN_HD_BACKDROPS,
        TOWN_FILE_TO_KEY: TOWN_FILE_TO_KEY,
        TOWN_HD_URL_TO_KEY: TOWN_HD_URL_TO_KEY,
        TOWN_HD_NPC_SPOTS: TOWN_HD_NPC_SPOTS,
        TOWN_HD_BUYER_SPOTS: TOWN_HD_BUYER_SPOTS,
        TOWN_HD_BUYER_SPOTS_ALT: TOWN_HD_BUYER_SPOTS_ALT,
        BUYER_SPRITE_METRICS: BUYER_SPRITE_METRICS
    };
});
