/**
 * data/db-field-scenes.js — v4.0 野外練功區 HD-2D 大底圖對照表
 *
 * 自原 mod/mod-theme-lineage.js 抽離之純靜態資料模組（UMD，瀏覽器端無條件掛載 window.L1_FIELD_SCENES）。
 * 後續 M4 野外練功區分區大擴圖（8–10 張主題底圖）直接於此表維護。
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

    var FIELD_HD_BACKDROPS = {
        '說話之島周邊.jpg': 'rpg/arenas/field_talking_outskirts_hd.jpg?v=l1field1',
        '古魯丁地監1樓.jpg': 'rpg/arenas/field_gludin_dungeon1_hd.jpg?v=l1field1',
        '奇岩地監1樓.jpg': 'rpg/arenas/field_giran_dungeon1_hd.jpg?v=l1field1',
        '龍之谷.jpg': 'rpg/arenas/field_dragon_valley_hd.jpg?v=l1field1',
        '火龍窟.jpg': 'rpg/arenas/field_fire_dragon_hd.jpg?v=l1field1',
        '傲慢之塔2~10樓.jpg': 'rpg/arenas/field_pride_lower_hd.jpg?v=l1field1'
    };

    return {
        FIELD_HD_BACKDROPS: FIELD_HD_BACKDROPS
    };
});
