/**
 * data/db-field-scenes.js — v4.0 M4 野外練功區與地監分區 HD-2D 大底圖對照表
 *
 * UMD 封裝（瀏覽器端無條件雙寫 window.L1_FIELD_SCENES）。
 * 16 張預渲染 1600×900 暗黑寫實 2:1 斜角大底圖（既有 6 張＋M4 新增 10 張分區主題），
 * 以多對一主題映射覆蓋全遊戲絕大多數高頻野外練功區、各樓層地監、傲慢之塔、象牙塔、
 * 海音水下、龍之谷深處、雪原冰壁、荒漠蟻洞、夢幻之島、遺忘之島與拉斯塔巴德／魔族聖殿。
 */
(function (root, factory) {
    try {
        var api = factory();
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.L1_FIELD_SCENES = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[db-field-scenes] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    var FIELD_THEME_ASSETS = {
        // ── 既有 6 張核心野外底圖 ──
        talking_outskirts: 'rpg/arenas/field_talking_outskirts_hd.jpg?v=l1field1',
        gludin_dungeon1:   'rpg/arenas/field_gludin_dungeon1_hd.jpg?v=l1field1',
        giran_dungeon1:    'rpg/arenas/field_giran_dungeon1_hd.jpg?v=l1field1',
        dragon_valley:     'rpg/arenas/field_dragon_valley_hd.jpg?v=l1field1',
        fire_dragon:       'rpg/arenas/field_fire_dragon_hd.jpg?v=l1field1',
        pride_lower:       'rpg/arenas/field_pride_lower_hd.jpg?v=l1field1',
        // ── M4 新增 10 張分區主題底圖 ──
        deep_dungeon:      'rpg/arenas/field_deep_dungeon_hd.jpg?v=l1field2',
        ivory_tower:       'rpg/arenas/field_ivory_tower_hd.jpg?v=l1field2',
        heine_water:       'rpg/arenas/field_heine_water_hd.jpg?v=l1field2',
        dragon_dungeon:    'rpg/arenas/field_dragon_dungeon_hd.jpg?v=l1field2',
        pride_upper:       'rpg/arenas/field_pride_upper_hd.jpg?v=l1field2',
        oren_snow:         'rpg/arenas/field_oren_snow_hd.jpg?v=l1field2',
        desert_ant:        'rpg/arenas/field_desert_ant_hd.jpg?v=l1field2',
        dream_island:      'rpg/arenas/field_dream_island_hd.jpg?v=l1field2',
        forgotten_island:  'rpg/arenas/field_forgotten_island_hd.jpg?v=l1field2',
        dark_citadel:      'rpg/arenas/field_dark_citadel_hd.jpg?v=l1field2'
    };

    var FIELD_HD_BACKDROPS = {
        // ── 既有 6 張專屬映射 ──
        '說話之島周邊.jpg': FIELD_THEME_ASSETS.talking_outskirts,
        '古魯丁地監1樓.jpg': FIELD_THEME_ASSETS.gludin_dungeon1,
        '奇岩地監1樓.jpg': FIELD_THEME_ASSETS.giran_dungeon1,
        '龍之谷.jpg': FIELD_THEME_ASSETS.dragon_valley,
        '火龍窟.jpg': FIELD_THEME_ASSETS.fire_dragon,
        '傲慢之塔2~10樓.jpg': FIELD_THEME_ASSETS.pride_lower,

        // ── 1. 深層地監石室（古丁／奇岩／說島／眠龍／地下通道／通用地監）──
        '古魯丁地監2樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '古魯丁地監3樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '古魯丁地監4樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '古魯丁地監5樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '古魯丁地監6樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '古魯丁地監7樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '奇岩地監2樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '奇岩地監3樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '奇岩地監4樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '說話之島地監1樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '說話之島地監2樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '眠龍洞穴1樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '眠龍洞穴2樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '眠龍洞穴3樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '地下通道1樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '地下通道2樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '地下通道3樓.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '地監.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '地監深層.jpg': FIELD_THEME_ASSETS.deep_dungeon,
        '洞窟.jpg': FIELD_THEME_ASSETS.deep_dungeon,

        // ── 2. 象牙塔魔法迴廊（1–8F 與深層）──
        '象牙塔.jpg': FIELD_THEME_ASSETS.ivory_tower,
        '象牙塔（1~3樓）.jpg': FIELD_THEME_ASSETS.ivory_tower,
        '象牙塔4樓.jpg': FIELD_THEME_ASSETS.ivory_tower,
        '象牙塔5樓.jpg': FIELD_THEME_ASSETS.ivory_tower,
        '象牙塔6樓.jpg': FIELD_THEME_ASSETS.ivory_tower,
        '象牙塔7樓.jpg': FIELD_THEME_ASSETS.ivory_tower,
        '象牙塔8樓.jpg': FIELD_THEME_ASSETS.ivory_tower,
        '象牙塔深層.jpg': FIELD_THEME_ASSETS.ivory_tower,

        // ── 3. 海音水下神殿／伊娃王國／法利昂洞穴 ──
        '海音.jpg': FIELD_THEME_ASSETS.heine_water,
        '伊娃王國.jpg': FIELD_THEME_ASSETS.heine_water,
        '法利昂.jpg': FIELD_THEME_ASSETS.heine_water,
        '法利昂洞穴.jpg': FIELD_THEME_ASSETS.heine_water,

        // ── 4. 龍之谷地監與安塔瑞斯棲息地全系列 ──
        '龍之谷地監1樓.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '龍之谷地監2樓.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '龍之谷地監3樓.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '龍之谷地監4樓.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '龍之谷地監5樓.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '龍之谷地監6樓.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '龍之谷地監深層.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '安塔瑞斯.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '安塔瑞斯棲息地.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '侵蝕的安塔瑞斯巢穴入口.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '侵蝕的安塔瑞斯巢穴通道.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '侵蝕的安塔瑞斯巢穴深處.jpg': FIELD_THEME_ASSETS.dragon_dungeon,
        '侵蝕的安塔瑞斯棲息地.jpg': FIELD_THEME_ASSETS.dragon_dungeon,

        // ── 5. 傲慢之塔中高層（11F～100F）──
        '傲慢之塔.jpg': FIELD_THEME_ASSETS.pride_upper,
        '傲慢之塔11~20樓.jpg': FIELD_THEME_ASSETS.pride_upper,
        '傲慢之塔21~30樓.jpg': FIELD_THEME_ASSETS.pride_upper,
        '傲慢之塔31~40樓.jpg': FIELD_THEME_ASSETS.pride_upper,
        '傲慢之塔41~50樓.jpg': FIELD_THEME_ASSETS.pride_upper,
        '傲慢之塔51~60樓.jpg': FIELD_THEME_ASSETS.pride_upper,
        '傲慢之塔61~70樓.jpg': FIELD_THEME_ASSETS.pride_upper,
        '傲慢之塔71~80樓.jpg': FIELD_THEME_ASSETS.pride_upper,
        '傲慢之塔81~90樓.jpg': FIELD_THEME_ASSETS.pride_upper,
        '傲慢之塔91~100樓.jpg': FIELD_THEME_ASSETS.pride_upper,

        // ── 6. 歐瑞雪原、冰晶雪壁、水晶洞穴與艾爾摩 ──
        '歐瑞.jpg': FIELD_THEME_ASSETS.oren_snow,
        '歐瑞雪原.jpg': FIELD_THEME_ASSETS.oren_snow,
        '歐瑞雪壁.jpg': FIELD_THEME_ASSETS.oren_snow,
        '水晶洞穴.jpg': FIELD_THEME_ASSETS.oren_snow,
        '水晶洞穴1樓.jpg': FIELD_THEME_ASSETS.oren_snow,
        '水晶洞穴2樓.jpg': FIELD_THEME_ASSETS.oren_snow,
        '水晶洞穴3樓.jpg': FIELD_THEME_ASSETS.oren_snow,
        '艾爾摩.jpg': FIELD_THEME_ASSETS.oren_snow,
        '艾爾摩激戰地.jpg': FIELD_THEME_ASSETS.oren_snow,
        '國境要塞.jpg': FIELD_THEME_ASSETS.oren_snow,

        // ── 7. 風木荒漠、蟻洞沙窟與底比斯 ──
        '風木.jpg': FIELD_THEME_ASSETS.desert_ant,
        '沙漠.jpg': FIELD_THEME_ASSETS.desert_ant,
        '沙漠地監1樓.jpg': FIELD_THEME_ASSETS.desert_ant,
        '沙漠地監2樓.jpg': FIELD_THEME_ASSETS.desert_ant,
        '沙漠地監3樓.jpg': FIELD_THEME_ASSETS.desert_ant,
        '沙漠地監4樓.jpg': FIELD_THEME_ASSETS.desert_ant,
        '螞蟻洞穴1樓.jpg': FIELD_THEME_ASSETS.desert_ant,
        '螞蟻洞穴2樓.jpg': FIELD_THEME_ASSETS.desert_ant,
        '螞蟻洞窟1樓.jpg': FIELD_THEME_ASSETS.desert_ant,
        '螞蟻洞窟2樓.jpg': FIELD_THEME_ASSETS.desert_ant,
        '底比斯.jpg': FIELD_THEME_ASSETS.desert_ant,
        '底比斯沙漠.jpg': FIELD_THEME_ASSETS.desert_ant,
        '底比斯 沙漠.jpg': FIELD_THEME_ASSETS.desert_ant,
        '底比斯 金字塔內部.jpg': FIELD_THEME_ASSETS.desert_ant,
        '底比斯 歐西里斯祭壇.jpg': FIELD_THEME_ASSETS.desert_ant,

        // ── 8. 夢幻之島、妖精／鏡子森林與提卡爾神廟 ──
        '夢幻之島.jpg': FIELD_THEME_ASSETS.dream_island,
        '妖精森林周邊.jpg': FIELD_THEME_ASSETS.dream_island,
        '妖魔森林.jpg': FIELD_THEME_ASSETS.dream_island,
        '鏡子森林.jpg': FIELD_THEME_ASSETS.dream_island,
        '森林.jpg': FIELD_THEME_ASSETS.dream_island,
        '提卡爾神廟地區.jpg': FIELD_THEME_ASSETS.dream_island,
        '提卡爾神廟地區深處.jpg': FIELD_THEME_ASSETS.dream_island,
        '提卡爾 庫庫爾坎祭壇.jpg': FIELD_THEME_ASSETS.dream_island,

        // ── 9. 遺忘之島、海賊島、港口與荒野大道 ──
        '遺忘之島.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '海賊島.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '海賊島地監.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '說話之島港口.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '銀騎士地區.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '古魯丁.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '奇岩.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '肯特.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '黃昏山脈.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '荒野.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '城鎮周邊.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '村莊周邊.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '新兵修練場.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '日出之國城墎.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '日出之國東之地.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '日出之國西之地.jpg': FIELD_THEME_ASSETS.forgotten_island,
        '日出之國北之地.jpg': FIELD_THEME_ASSETS.forgotten_island,

        // ── 10. 拉斯塔巴德、魔族／暗影神殿、軍王之室與高階暗黑聖域 ──
        '拉斯塔巴德.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '拉斯塔巴德地下洞穴1樓.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '拉斯塔巴德地下洞穴2樓.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '拉斯塔巴德地下洞穴3樓.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '拉斯塔巴德正門.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '魔獸訓練場.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '黑魔法研究室.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '冥法軍訓練場.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '格蘭肯神殿．長老之室.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '魔族神殿.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '暗影神殿.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '軍王之室.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '魔獸軍王之室.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '法令軍王之室.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '冥法軍王之室.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '暗殺軍王之室.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '沉默洞穴.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '沉默洞穴周邊.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '精靈墓穴.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '大洞穴隱遁者村莊地區.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '古代巨人之墓.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '黑暗妖精聖地.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '受詛咒的黑暗妖精聖地.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '崩壞的長老會議廳.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '巴拉卡斯.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '巴拉卡斯巢穴.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '時空裂痕入口.jpg': FIELD_THEME_ASSETS.dark_citadel,
        '時空裂痕戰場.jpg': FIELD_THEME_ASSETS.dark_citadel
    };

    return {
        FIELD_THEME_ASSETS: FIELD_THEME_ASSETS,
        FIELD_HD_BACKDROPS: FIELD_HD_BACKDROPS
    };
});
