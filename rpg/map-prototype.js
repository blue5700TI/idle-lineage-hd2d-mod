/**
 * rpg/map-prototype.js — v0.2 第一張 40×40 斜角原型地圖（說話之島村外）
 *
 * 對應規格：MOD_PLAN.md §5 (RPG-01) & §9.3（40×40 固定效能基準格網）
 * - 純資料驅動：地表、碰撞、遮蔽上層、安全入口、刷怪區完全與圖像解耦
 * - 怪物資料與原版 DB.mobs 對應：orc（妖魔）、orc_archer（妖魔弓箭手）、stone_golem（石頭高崙）
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.MOD_MAPS = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    // 地表類型
    var GROUND = Object.freeze({
        GRASS: 0,
        ROAD: 1,
        SAFE: 2,
        WATER: 3,
        STONE: 4
    });

    // 障礙/裝飾類型（independent of ground）
    var PROP = Object.freeze({
        NONE: 0,
        WALL: 1,           // 不可走 + 高度遮擋
        TREE: 2,           // 不可走 + 樹冠遮蔽上層（角色走進後方自動半透明）
        PILLAR: 3,         // 不可走 + 遺跡/地監石柱
        PORTAL: 4,         // 可走 + 安全回村傳送點
        DUNGEON_PORTAL: 5  // 可走 + 跨地圖傳送門（村外 <-> 地監 1F）
    });

    function mulberry32(seed) {
        var a = seed >>> 0;
        return function () {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function createTalkingIslandOutskirts(seed) {
        var width = 40;
        var height = 40;
        var rng = mulberry32(seed || 20261128);

        var ground = new Uint8Array(width * height);
        var blocked = new Uint8Array(width * height);
        var props = new Uint8Array(width * height);

        function idx(u, v) { return v * width + u; }
        function inB(u, v) { return u >= 0 && v >= 0 && u < width && v < height; }

        // 1. 外圍邊界牆（0 與 39 圈）
        for (var u = 0; u < width; u++) {
            for (var v = 0; v < height; v++) {
                var i = idx(u, v);
                ground[i] = GROUND.GRASS;
                if (u === 0 || v === 0 || u === width - 1 || v === height - 1) {
                    ground[i] = GROUND.STONE;
                    blocked[i] = 1;
                    props[i] = PROP.WALL;
                }
            }
        }

        // 2. 左上角「說話之島村口」安全區（u: 2..8, v: 2..8）
        for (var su = 2; su <= 8; su++) {
            for (var sv = 2; sv <= 8; sv++) {
                ground[idx(su, sv)] = GROUND.SAFE;
            }
        }
        // 安全區石門柱（測試多格牆體與斜角遮擋）
        var gateWalls = [[8, 2], [8, 3], [8, 7], [8, 8], [2, 8], [3, 8], [7, 8]];
        gateWalls.forEach(function (pt) {
            var i = idx(pt[0], pt[1]);
            blocked[i] = 1;
            props[i] = PROP.WALL;
        });
        props[idx(3, 3)] = PROP.PORTAL;

        // 3. 石板主道路：從村口 (8,5) 往東與往南分叉
        for (var ru = 8; ru <= 33; ru++) {
            ground[idx(ru, 5)] = GROUND.ROAD;
            ground[idx(ru, 6)] = GROUND.ROAD;
        }
        for (var rv = 6; rv <= 33; rv++) {
            ground[idx(18, rv)] = GROUND.ROAD;
            ground[idx(19, rv)] = GROUND.ROAD;
        }
        for (var ru2 = 18; ru2 <= 34; ru2++) {
            ground[idx(ru2, 24)] = GROUND.ROAD;
            ground[idx(ru2, 25)] = GROUND.ROAD;
        }

        // 東側地監入口傳送門（往說話之島地監 1 樓）
        props[idx(32, 6)] = PROP.DUNGEON_PORTAL;

        // 4. 湖泊障礙（u: 10..15, v: 13..18）— 測 A* 繞路與不可達夾回
        for (var wu = 10; wu <= 15; wu++) {
            for (var wv = 13; wv <= 18; wv++) {
                var dist = Math.hypot(wu - 12.5, wv - 15.5);
                if (dist <= 3.1) {
                    var wi = idx(wu, wv);
                    ground[wi] = GROUND.WATER;
                    blocked[wi] = 1;
                }
            }
        }

        // 5. L 型遺跡石牆（u: 23..28, v: 12..17）— 測防斜向穿角與建築遮擋
        var ruinWall = [
            [24, 12], [25, 12], [26, 12], [27, 12],
            [24, 13], [24, 14], [24, 15], [24, 16],
            [27, 15], [27, 16]
        ];
        ruinWall.forEach(function (pt) {
            var i = idx(pt[0], pt[1]);
            ground[i] = GROUND.STONE;
            blocked[i] = 1;
            props[i] = PROP.PILLAR;
        });

        // 6. 隨機高大林木（避開道路、安全區、湖泊、遺跡）— 測試樹冠半透明遮蔽
        for (var t = 0; t < 55; t++) {
            var tu = 2 + Math.floor(rng() * (width - 4));
            var tv = 2 + Math.floor(rng() * (height - 4));
            var ti = idx(tu, tv);
            if (blocked[ti] || ground[ti] !== GROUND.GRASS) continue;
            if (tu <= 10 && tv <= 10) continue;
            blocked[ti] = 1;
            props[ti] = PROP.TREE;
        }

        // 7. 固定基準刷怪點（對應 DB.mobs 的 orc / orc_archer / stone_golem）
        var monsterSpawns = [
            { mobId: 'orc', name: '妖魔', role: 'melee', u: 14, v: 7 },
            { mobId: 'orc', name: '妖魔', role: 'melee', u: 16, v: 9 },
            { mobId: 'orc', name: '妖魔', role: 'melee', u: 22, v: 8 },
            { mobId: 'orc', name: '妖魔', role: 'melee', u: 13, v: 22 },
            { mobId: 'orc', name: '妖魔', role: 'melee', u: 15, v: 26 },
            { mobId: 'orc_archer', name: '妖魔弓箭手', role: 'ranged', u: 25, v: 9 },
            { mobId: 'orc_archer', name: '妖魔弓箭手', role: 'ranged', u: 29, v: 13 },
            { mobId: 'orc_archer', name: '妖魔弓箭手', role: 'ranged', u: 22, v: 19 },
            { mobId: 'orc_archer', name: '妖魔弓箭手', role: 'ranged', u: 26, v: 21 },
            { mobId: 'stone_golem', name: '石頭高崙', role: 'elite', u: 31, v: 28 },
            { mobId: 'stone_golem', name: '石頭高崙', role: 'elite', u: 33, v: 32 },
            { mobId: 'stone_golem', name: '石頭高崙', role: 'elite', u: 28, v: 33 }
        ];

        monsterSpawns.forEach(function (sp) {
            if (!inB(sp.u, sp.v)) return;
            var si = idx(sp.u, sp.v);
            blocked[si] = 0;
            if (props[si] !== PROP.PORTAL && props[si] !== PROP.DUNGEON_PORTAL) props[si] = PROP.NONE;
            if (ground[si] === GROUND.WATER) ground[si] = GROUND.GRASS;
        });

        return {
            mapId: 'talking_island_outskirts',
            sceneId: 'rpg_talking_island_outskirts',
            upstreamMapId: 'talking_island',
            theme: 'outskirts',
            title: '說話之島村外（2:1 斜角原型）',
            shortTitle: '說話之島村外',
            width: width,
            height: height,
            spawnPoint: { u: 5.5, v: 5.5 },
            portalPoint: { u: 3, v: 3 },
            dungeonPortal: { u: 32, v: 6, targetMapId: 'talking_island_dungeon_1f', label: '🌀 說話之島地監 1F' },
            ground: ground,
            blocked: blocked,
            props: props,
            monsterSpawns: monsterSpawns,
            isWalkable: function (u, v) {
                if (!inB(u, v)) return false;
                return blocked[idx(u, v)] === 0;
            },
            getGround: function (u, v) {
                return inB(u, v) ? ground[idx(u, v)] : GROUND.STONE;
            },
            getProp: function (u, v) {
                return inB(u, v) ? props[idx(u, v)] : PROP.WALL;
            }
        };
    }

    /**
     * Phase 2 第二張 40×40 經典獵場：說話之島地監 1 樓
     * 經典扇形地監石板、古羅馬石柱、崩毀石磚隔間與不死系怪物（骷髏／骷髏弓箭手／夏洛伯）
     */
    function createTalkingIslandDungeon1F(seed) {
        var width = 40;
        var height = 40;
        var rng = mulberry32((seed || 20261128) ^ 0x51A7);

        var ground = new Uint8Array(width * height);
        var blocked = new Uint8Array(width * height);
        var props = new Uint8Array(width * height);

        function idx(u, v) { return v * width + u; }
        function inB(u, v) { return u >= 0 && v >= 0 && u < width && v < height; }

        // 1. 全區地監石板 + 外牆石磚
        for (var u = 0; u < width; u++) {
            for (var v = 0; v < height; v++) {
                var i = idx(u, v);
                ground[i] = GROUND.STONE;
                if (u === 0 || v === 0 || u === width - 1 || v === height - 1) {
                    blocked[i] = 1;
                    props[i] = PROP.WALL;
                }
            }
        }

        // 2. 西北角安全入口玄關（u: 2..7, v: 2..7）
        for (var su = 2; su <= 7; su++) {
            for (var sv = 2; sv <= 7; sv++) {
                ground[idx(su, sv)] = GROUND.SAFE;
            }
        }
        props[idx(3, 3)] = PROP.DUNGEON_PORTAL;

        // 3. 經典地監主廊道（微亮石磚通道）
        for (var ru = 7; ru <= 34; ru++) {
            ground[idx(ru, 5)] = GROUND.ROAD;
            ground[idx(ru, 6)] = GROUND.ROAD;
            ground[idx(ru, 20)] = GROUND.ROAD;
            ground[idx(ru, 21)] = GROUND.ROAD;
        }
        for (var rv = 6; rv <= 34; rv++) {
            ground[idx(14, rv)] = GROUND.ROAD;
            ground[idx(15, rv)] = GROUND.ROAD;
            ground[idx(28, rv)] = GROUND.ROAD;
            ground[idx(29, rv)] = GROUND.ROAD;
        }

        // 4. 崩毀地監隔間石牆（保留寬敞門口供 A* 尋路與繞柱拉打）
        var chambers = [
            // 中央大廳北側與西側斷牆
            [11, 9], [12, 9], [11, 10], [11, 11], [11, 12],
            [18, 9], [19, 9], [20, 9], [21, 9], [22, 9], [23, 9],
            [23, 10], [23, 11], [23, 12], [23, 13],
            // 中央墓室南牆
            [18, 17], [19, 17], [20, 17], [23, 17], [24, 17],
            // 西南側骨灰間斷牆
            [6, 15], [7, 15], [8, 15], [9, 15], [6, 16], [6, 17], [6, 18],
            // 東南側深處祭壇圍牆
            [20, 26], [21, 26], [22, 26], [23, 26], [20, 27], [20, 28], [20, 29],
            [32, 13], [33, 13], [34, 13], [32, 14], [32, 15]
        ];
        chambers.forEach(function (pt) {
            var ci = idx(pt[0], pt[1]);
            blocked[ci] = 1;
            props[ci] = PROP.WALL;
        });

        // 5. 古羅馬風化雕花石柱（呼應說話之島地監 1 樓原畫經典列柱）
        var columns = [
            [9, 4], [12, 4], [17, 4], [22, 4], [26, 4],
            [13, 12], [17, 12], [21, 13], [26, 12],
            [12, 19], [17, 19], [26, 19], [31, 19],
            [13, 25], [17, 25], [25, 25], [31, 25],
            [12, 31], [22, 31], [31, 31]
        ];
        columns.forEach(function (pt) {
            var pi = idx(pt[0], pt[1]);
            if (ground[pi] === GROUND.SAFE) return;
            blocked[pi] = 1;
            props[pi] = PROP.PILLAR;
        });

        // 6. 地下水窪（東側滲水地監池）
        for (var wu = 31; wu <= 35; wu++) {
            for (var wv = 27; wv <= 31; wv++) {
                if (Math.hypot(wu - 33, wv - 29) <= 2.3) {
                    var wi = idx(wu, wv);
                    ground[wi] = GROUND.WATER;
                    blocked[wi] = 1;
                    props[wi] = PROP.NONE;
                }
            }
        }

        // 額外散落斷柱（避開安全區與主廊道）
        for (var k = 0; k < 14; k++) {
            var ku = 4 + Math.floor(rng() * (width - 8));
            var kv = 4 + Math.floor(rng() * (height - 8));
            var ki = idx(ku, kv);
            if (blocked[ki] || ground[ki] !== GROUND.STONE) continue;
            if (ku <= 9 && kv <= 9) continue;
            blocked[ki] = 1;
            props[ki] = PROP.PILLAR;
        }

        // 7. 說話之島地監 1 樓經典刷怪點（對應 DB.mobs 的 skeleton / skel_archer / spider）
        var monsterSpawns = [
            { mobId: 'skeleton', name: '骷髏', role: 'melee', u: 11, v: 7 },
            { mobId: 'skeleton', name: '骷髏', role: 'melee', u: 16, v: 10 },
            { mobId: 'skeleton', name: '骷髏', role: 'melee', u: 10, v: 18 },
            { mobId: 'skeleton', name: '骷髏', role: 'melee', u: 21, v: 22 },
            { mobId: 'skeleton', name: '骷髏', role: 'melee', u: 27, v: 14 },
            { mobId: 'skel_archer', name: '骷髏弓箭手', role: 'ranged', u: 19, v: 13 },
            { mobId: 'skel_archer', name: '骷髏弓箭手', role: 'ranged', u: 25, v: 8 },
            { mobId: 'skel_archer', name: '骷髏弓箭手', role: 'ranged', u: 15, v: 27 },
            { mobId: 'skel_archer', name: '骷髏弓箭手', role: 'ranged', u: 26, v: 23 },
            { mobId: 'spider', name: '夏洛伯', role: 'elite', u: 24, v: 29 },
            { mobId: 'spider', name: '夏洛伯', role: 'elite', u: 30, v: 16 },
            { mobId: 'spider', name: '夏洛伯', role: 'elite', u: 17, v: 33 }
        ];

        monsterSpawns.forEach(function (sp) {
            if (!inB(sp.u, sp.v)) return;
            var si = idx(sp.u, sp.v);
            blocked[si] = 0;
            if (props[si] !== PROP.PORTAL && props[si] !== PROP.DUNGEON_PORTAL) props[si] = PROP.NONE;
            if (ground[si] === GROUND.WATER) ground[si] = GROUND.STONE;
        });

        return {
            mapId: 'talking_island_dungeon_1f',
            sceneId: 'rpg_talking_island_dungeon_1f',
            upstreamMapId: 'zone_06',
            theme: 'dungeon',
            title: '說話之島地監 1 樓（2:1 斜角地監）',
            shortTitle: '說話之島地監 1F',
            width: width,
            height: height,
            spawnPoint: { u: 5.5, v: 5.5 },
            portalPoint: { u: 3, v: 3 },
            dungeonPortal: { u: 3, v: 3, targetMapId: 'talking_island_outskirts', label: '🌀 返回說話之島村外' },
            ground: ground,
            blocked: blocked,
            props: props,
            monsterSpawns: monsterSpawns,
            isWalkable: function (u, v) {
                if (!inB(u, v)) return false;
                return blocked[idx(u, v)] === 0;
            },
            getGround: function (u, v) {
                return inB(u, v) ? ground[idx(u, v)] : GROUND.STONE;
            },
            getProp: function (u, v) {
                return inB(u, v) ? props[idx(u, v)] : PROP.WALL;
            }
        };
    }

    var MAP_CATALOG = Object.freeze([
        { id: 'talking_island_outskirts', shortTitle: '說話之島村外', factory: createTalkingIslandOutskirts },
        { id: 'talking_island_dungeon_1f', shortTitle: '說話之島地監 1F', factory: createTalkingIslandDungeon1F }
    ]);

    function createMapById(mapId, seed) {
        for (var i = 0; i < MAP_CATALOG.length; i++) {
            if (MAP_CATALOG[i].id === mapId) return MAP_CATALOG[i].factory(seed);
        }
        return createTalkingIslandOutskirts(seed);
    }

    return {
        GROUND: GROUND,
        PROP: PROP,
        MAP_CATALOG: MAP_CATALOG,
        mulberry32: mulberry32,
        createTalkingIslandOutskirts: createTalkingIslandOutskirts,
        createTalkingIslandDungeon1F: createTalkingIslandDungeon1F,
        createMapById: createMapById
    };
});
