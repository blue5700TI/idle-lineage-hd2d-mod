/**
 * rpg/map-prototype.js — v0.2 第一張 40×40 斜角原型地圖（說話之島村外）
 *
 * 對應規格：MOD_PLAN.md §5 (RPG-01) & §9.3（40×40 固定效能基準格網）
 * - 純資料驅動：地表、碰撞、遮蔽上層、安全入口、刷怪區完全與圖像解耦
 * - 怪物資料與原版 DB.mobs 對應：orc（妖魔）、orc_archer（妖魔弓箭手）、stone_golem（石頭高崙）
 */
(function (root, factory) {
    try {
        var api = factory();
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_MAPS = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[map-prototype] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    // 地表類型
    var GROUND = Object.freeze({
        GRASS: 0,
        ROAD: 1,
        SAFE: 2,
        WATER: 3,
        STONE: 4,
        ALTAR: 5,
        SHALLOW_WATER: 6,
        LAVA_EDGE: 7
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
            title: '說話之島村外',
            shortTitle: '說話之島村外',
            width: width,
            height: height,
            spawnPoint: { u: 5.5, v: 5.5 },
            portalPoint: { u: 3, v: 3 },
            dungeonPortal: { u: 32, v: 6, targetMapId: 'talking_island_dungeon_1f', spawnU: 5.5, spawnV: 5.5, label: '🌀 說話之島地監 1F' },
            portals: [
                { u: 32, v: 6, targetMapId: 'talking_island_dungeon_1f', spawnU: 5.5, spawnV: 5.5, label: '⬇️ 進入說話之島地監 1 樓' }
            ],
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

        // 8. 東南深處往「說話之島地監 2 樓：巴風特祭壇」下樓傳送門 (34, 34)
        for (var p2u = 32; p2u <= 36; p2u++) {
            for (var p2v = 32; p2v <= 36; p2v++) {
                var p2i = idx(p2u, p2v);
                blocked[p2i] = 0;
                if (ground[p2i] === GROUND.WATER) ground[p2i] = GROUND.STONE;
                if (p2u >= 33 && p2u <= 35 && p2v >= 33 && p2v <= 35) {
                    ground[p2i] = GROUND.ROAD;
                    props[p2i] = PROP.NONE;
                }
            }
        }
        props[idx(34, 34)] = PROP.DUNGEON_PORTAL;

        var d1Portals = [
            { u: 3, v: 3, targetMapId: 'talking_island_outskirts', spawnU: 30.5, spawnV: 7.5, label: '🌀 返回說話之島村外' },
            { u: 34, v: 34, targetMapId: 'talking_island_dungeon_2f', spawnU: 5.5, spawnV: 5.5, label: '⬇️ 前往地監 2F：巴風特祭壇' }
        ];

        return {
            mapId: 'talking_island_dungeon_1f',
            sceneId: 'rpg_talking_island_dungeon_1f',
            upstreamMapId: 'zone_06',
            theme: 'dungeon',
            title: '說話之島地監 1 樓',
            shortTitle: '說話之島地監 1F',
            width: width,
            height: height,
            spawnPoint: { u: 5.5, v: 5.5 },
            portalPoint: { u: 3, v: 3 },
            dungeonPortal: d1Portals[0],
            portals: d1Portals,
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
     * v1.5.0 第 3 張 40×40 經典獵場：說話之島地監 2 樓：巴風特祭壇
     * 對齊原版 zone_14：人形殭屍、骷髏斧手、骷髏槍兵、史巴托與 BOSS 巴風特
     */
    function createTalkingIslandDungeon2F(seed) {
        var width = 40;
        var height = 40;
        var rng = mulberry32((seed || 20261128) ^ 0xB4F0);

        var ground = new Uint8Array(width * height);
        var blocked = new Uint8Array(width * height);
        var props = new Uint8Array(width * height);

        function idx(u, v) { return v * width + u; }
        function inB(u, v) { return u >= 0 && v >= 0 && u < width && v < height; }

        ground.fill(GROUND.STONE);

        // 1. 外圍深淵石壁
        for (var u = 0; u < width; u++) {
            for (var v = 0; v < height; v++) {
                if (u <= 1 || v <= 1 || u >= width - 2 || v >= height - 2) {
                    var wi = idx(u, v);
                    blocked[wi] = 1;
                    props[wi] = PROP.WALL;
                }
            }
        }

        // 2. 西北安全入口玄關 (2..7, 2..7)
        for (var su = 2; su <= 7; su++) {
            for (var sv = 2; sv <= 7; sv++) {
                var si = idx(su, sv);
                ground[si] = GROUND.SAFE;
                blocked[si] = 0;
                props[si] = PROP.NONE;
            }
        }
        props[idx(3, 3)] = PROP.DUNGEON_PORTAL;

        // 3. 雙廊道（北東幹線／西南幹線）與中央對角石橋，確保走位閃紅圈與 A* 連通性
        for (var cu = 6; cu <= 33; cu++) {
            for (var cv = 5; cv <= 7; cv++) ground[idx(cu, cv)] = GROUND.ROAD;
            for (var cv2 = 31; cv2 <= 33; cv2++) ground[idx(cu, cv2)] = GROUND.ROAD;
        }
        for (var cv3 = 6; cv3 <= 33; cv3++) {
            for (var cu2 = 5; cu2 <= 7; cu2++) ground[idx(cu2, cv3)] = GROUND.ROAD;
            for (var cu3 = 31; cu3 <= 33; cu3++) ground[idx(cu3, cv3)] = GROUND.ROAD;
        }
        for (var du = 8; du <= 25; du++) {
            for (var dv = Math.max(8, du - 1); dv <= Math.min(25, du + 1); dv++) {
                ground[idx(du, dv)] = GROUND.ROAD;
            }
        }

        // 4. 中央掩體隔間斷牆與雕花石柱（閃避紅圈戰術掩體）
        var walls = [
            [11, 10], [12, 10], [13, 10],
            [10, 17], [10, 18], [10, 19],
            [18, 12], [19, 12],
            [14, 24], [15, 24], [16, 24],
            [24, 15], [24, 16]
        ];
        walls.forEach(function (pt) {
            var pi = idx(pt[0], pt[1]);
            if (ground[pi] !== GROUND.STONE) return;
            blocked[pi] = 1;
            props[pi] = PROP.WALL;
        });

        var pillars = [
            [9, 4], [15, 4], [22, 4], [28, 4],
            [15, 11], [12, 15], [21, 13], [13, 21],
            [19, 26], [26, 19], [11, 29], [29, 11],
            [24, 24], [35, 24], [24, 35], [35, 35]
        ];
        pillars.forEach(function (pt) {
            var pi = idx(pt[0], pt[1]);
            if (ground[pi] === GROUND.SAFE) return;
            blocked[pi] = 1;
            props[pi] = PROP.PILLAR;
        });

        // 5. 東南側巴風特黑曜血祭壇 (25..34, 25..34)
        for (var au = 24; au <= 35; au++) {
            for (var av = 24; av <= 35; av++) {
                if (Math.hypot(au - 29.5, av - 29.5) <= 6.2) {
                    var ai = idx(au, av);
                    ground[ai] = GROUND.ALTAR;
                    if (!((au === 24 || au === 35) && (av === 24 || av === 35))) {
                        blocked[ai] = 0;
                        props[ai] = PROP.NONE;
                    }
                }
            }
        }

        // 額外隨機斷柱（避開安全玄關、主要通道與巴風特祭壇）
        for (var k = 0; k < 10; k++) {
            var ku = 8 + Math.floor(rng() * 19);
            var kv = 8 + Math.floor(rng() * 19);
            var ki = idx(ku, kv);
            if (blocked[ki] || ground[ki] !== GROUND.STONE) continue;
            if (ku >= 22 && kv >= 22) continue;
            blocked[ki] = 1;
            props[ki] = PROP.PILLAR;
        }

        // 6. 地監 2 樓怪物刷怪點（12 隻，對齊 zone_14）
        var monsterSpawns = [
            { mobId: 'zombie', name: '人形殭屍', role: 'melee', u: 11, v: 8 },
            { mobId: 'zombie', name: '人形殭屍', role: 'melee', u: 9, v: 14 },
            { mobId: 'skel_axe', name: '骷髏斧手', role: 'melee', u: 17, v: 10 },
            { mobId: 'skel_axe', name: '骷髏斧手', role: 'melee', u: 13, v: 21 },
            { mobId: 'skel_axe', name: '骷髏斧手', role: 'melee', u: 22, v: 16 },
            { mobId: 'skel_spear', name: '骷髏槍兵', role: 'ranged', u: 21, v: 9 },
            { mobId: 'skel_spear', name: '骷髏槍兵', role: 'ranged', u: 11, v: 25 },
            { mobId: 'skel_spear', name: '骷髏槍兵', role: 'ranged', u: 23, v: 21 },
            { mobId: 'sparto', name: '史巴托', role: 'elite', u: 26, v: 14 },
            { mobId: 'sparto', name: '史巴托', role: 'elite', u: 17, v: 29 },
            { mobId: 'sparto', name: '史巴托', role: 'elite', u: 28, v: 22 },
            { mobId: 'baphomet', name: '巴風特', role: 'boss', u: 30, v: 30, respawnSec: 25 }
        ];

        monsterSpawns.forEach(function (sp) {
            if (!inB(sp.u, sp.v)) return;
            var mi = idx(sp.u, sp.v);
            blocked[mi] = 0;
            if (props[mi] !== PROP.PORTAL && props[mi] !== PROP.DUNGEON_PORTAL) props[mi] = PROP.NONE;
            if (ground[mi] === GROUND.WATER) ground[mi] = GROUND.STONE;
        });

        var d2Portals = [
            { u: 3, v: 3, targetMapId: 'talking_island_dungeon_1f', spawnU: 32.5, spawnV: 32.5, label: '⬆️ 返回說話之島地監 1 樓' }
        ];

        return {
            mapId: 'talking_island_dungeon_2f',
            sceneId: 'rpg_talking_island_dungeon_2f',
            upstreamMapId: 'zone_14',
            theme: 'dungeon',
            title: '說話之島地監 2 樓：巴風特祭壇',
            shortTitle: '地監 2F：巴風特',
            width: width,
            height: height,
            spawnPoint: { u: 5.5, v: 5.5 },
            portalPoint: { u: 3, v: 3 },
            dungeonPortal: d2Portals[0],
            portals: d2Portals,
            altarCenter: { u: 30, v: 30 },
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
     * v2.4.1 BOSS 討伐殿堂：32×32 整幅 2:1 斜角實景大底圖 1:1 精準碰撞對位版
     * - blackelder (`thunder_spire`): 龍之谷風暴遺跡高台（南側天然石橋＋入口高地）
     * - baphomet (`blood_forge`): 深淵血獄熔岩遺跡（西南石階＋雙橋＋中央八角祭壇孤島）
     * - dk (`undead_throne`): 古魯丁深層亡靈大殿（東南古墓拱門＋羅盤大廳＋東北骸骨王座）
     * - elder：沿用黑長者雷霆高台底圖與碰撞，只把王的光環與中央光點改成金色
     * - kurt (`wind_citadel`): 風洞石窟・銀騎士團審判殿堂（東南寬石橋＋中央八芒星圓陣＋六座冰藍火盆石柱＋北側銀石王座）
     * - giltas (`cursed_sanctuary`): 受詛咒的黑暗妖精聖地（八角黑曜石廣場＋中央熔岩裂隙＋六座方尖碑＋東南斷橋），王半身破地不移動
     */
    function createBossHallArena(bossId, seed) {
        var bId = bossId || 'blackelder';
        var bossMeta = {
            blackelder: { mobId: 'blackelder', name: '黑長者', title: '討伐殿堂：黑長者雷霆高台', shortTitle: '殿堂：黑長者' },
            baphomet: { mobId: 'baphomet', name: '巴風特', title: '討伐殿堂：巴風特血獄祭壇', shortTitle: '殿堂：巴風特' },
            dk: { mobId: 'dk', name: '死亡騎士', title: '討伐殿堂：冥界死亡騎士王座', shortTitle: '殿堂：死騎王' },
            elder: { mobId: 'elder', name: '長老', title: '討伐殿堂：長老議會高台', shortTitle: '殿堂：長老' },
            kurt: { mobId: 'kurt', name: '克特', title: '討伐殿堂：風洞騎士審判殿堂', shortTitle: '殿堂：克特' },
            giltas: { mobId: 'sanct_giltas', name: '吉爾塔斯', title: '討伐殿堂：受詛咒的黑暗妖精聖地', shortTitle: '殿堂：吉爾塔斯', stationaryBoss: true },
            antaras: { mobId: 'antaras', name: '安塔瑞斯', title: '討伐殿堂：安塔瑞斯結晶龍穴', shortTitle: '殿堂：地龍 安塔瑞斯', stationaryBoss: true },
            fafurion: { mobId: 'fafurion', name: '法利昂', title: '討伐殿堂：法利昂沉沒神殿', shortTitle: '殿堂：水龍 法利昂', stationaryBoss: true },
            lindvior: { mobId: 'lindvior', name: '林德拜爾', title: '討伐殿堂：林德拜爾暴風雷崖', shortTitle: '殿堂：風龍 林德拜爾', stationaryBoss: true },
            valakas: { mobId: 'valakas', name: '巴拉卡斯', title: '討伐殿堂：巴拉卡斯熔岩龍巢', shortTitle: '殿堂：火龍 巴拉卡斯', stationaryBoss: true },
            toi_phantom: { mobId: 'pride_phantom_boss', name: '不幸的幻象眼魔', title: '傲慢之塔 41F：監視者紅毯大廳', shortTitle: '傲慢 41F：幻象眼魔', toiArena: 'toi_hall' },
            toi_vampire: { mobId: 'pride_vampire_boss', name: '恐怖的吸血鬼', title: '傲慢之塔 51F：血紅伯爵迴廊', shortTitle: '傲慢 51F：吸血鬼', toiArena: 'toi_hall' },
            toi_panther: { mobId: 'pride_panther_boss', name: '地獄的黑豹', title: '傲慢之塔 61F：煉獄狂獸殿堂', shortTitle: '傲慢 61F：地獄黑豹', toiArena: 'toi_hall' },
            toi_iris: { mobId: 'pride_iris_boss', name: '冷酷的艾莉絲', title: '傲慢之塔 71F：極寒女王石殿', shortTitle: '傲慢 71F：艾莉絲', toiArena: 'toi_hall' },
            toi_vander: { mobId: 'pride_vander_boss', name: '闇黑的騎士范德', title: '傲慢之塔 81F：闇黑王座迴廊', shortTitle: '傲慢 81F：騎士范德', toiArena: 'toi_hall' },
            toi_lich: { mobId: 'pride_lich_boss', name: '不滅的巫妖', title: '傲慢之塔 91F：不滅死靈禁域', shortTitle: '傲慢 91F：不滅巫妖', toiArena: 'toi_summit' },
            toi_reaper: { mobId: 'pride_reaper_boss', name: '邪惡的鐮刀死神', title: '傲慢之塔 100F：死神暗影星月祭壇', shortTitle: '傲慢 100F：鐮刀死神', toiArena: 'toi_summit' },
            kent_siege: { mobId: 'siege_slayer_king', name: '暗殺軍王史雷佛', title: '肯特守城戰：守護塔保衛戰', shortTitle: '肯特守城', isSiegeDefense: true },
            windwood_siege: { mobId: 'windwood_tower', name: '風木守護塔', title: '風木破門攻城戰：破門奪塔演武', shortTitle: '風木破門攻城', isSiegeAssault: true }
        };
        var meta = bossMeta[bId] || bossMeta.blackelder;
        var width = 32;
        var height = 32;
        var ground = new Uint8Array(width * height);
        var blocked = new Uint8Array(width * height);
        var props = new Uint8Array(width * height);

        function idx(u, v) { return v * width + u; }
        function inB(u, v) { return u >= 0 && v >= 0 && u < width && v < height; }
        function carveTile(u, v, gType) {
            if (!inB(u, v) || u <= 0 || v <= 0 || u >= width - 1 || v >= height - 1) return;
            var i = idx(u, v);
            blocked[i] = 0;
            props[i] = PROP.NONE;
            ground[i] = gType;
        }
        function carveRect(u0, v0, u1, v1, gType) {
            for (var u = u0; u <= u1; u++) {
                for (var v = v0; v <= v1; v++) carveTile(u, v, gType);
            }
        }

        var arenaTheme = 'thunder_spire';
        var spawnPoint = { u: 24.5, v: 23.5 };
        var portalPoint = { u: 25, v: 24 };
        var altarCenter = { u: 13.5, v: 10.0 };
        var bossSpawn = { u: 13.5, v: 10.0 };
        var coverPillars = [];
        var terrainBeacons = [];
        var terrainLabel = '';
        var decorProps = [];
        var atmosphere = null;
        var backdrop = null;

        if (bId === 'baphomet') {
            arenaTheme = 'blood_forge';
            backdrop = {
                key: 'arena_bg_baphomet',
                urlKey: 'baphomet',
                anchorU: 14.5,
                anchorV: 12.0,
                scale: 0.84
            };
            // 1. 外圍深淵熔岩裂谷
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            // 2. 不對稱崩毀玄武岩血獄長廳（v5.6.0 1:1 對齊 calib_baphomet_v560.png，告別八角圓壇）
            for (var iu = 6; iu <= 23; iu++) {
                for (var iv = 3; iv <= 22; iv++) {
                    // 西北牢房石牆阻擋區與東南懸崖熔岩峽口
                    if (iu <= 8 && iv <= 8) continue;
                    if (iu >= 22 && iv >= 15) continue;
                    if (iu >= 20 && iv >= 19) continue;
                    if (iu <= 7 && iv >= 21) continue;
                    var isNorthLavaEdge = (iv <= 5 && iu >= 7 && iu <= 13);
                    var isEastLavaEdge = (iu >= 22 && iv >= 6 && iv <= 13);
                    var isInnerAltar = (iu >= 11 && iu <= 18 && iv >= 9 && iv <= 16);
                    carveTile(iu, iv, (isNorthLavaEdge || isEastLavaEdge) ? GROUND.LAVA_EDGE : (isInnerAltar ? GROUND.ALTAR : GROUND.STONE));
                }
            }
            // 確保測試相容點 (16, 20) 與 (16, 12) 可走
            carveTile(16, 20, GROUND.STONE);
            carveTile(16, 12, GROUND.ALTAR);

            // 3. 西南寬闊地監石階橋（u=11..17, v=21..28）＋ 安全石階整備區（u:12..16, v:24..28）
            carveRect(11, 21, 17, 24, GROUND.ROAD);
            carveRect(12, 24, 16, 28, GROUND.SAFE);
            // 右上方對岸拱橋延伸 (u:12..15, v:1..4)
            carveRect(12, 1, 15, 4, GROUND.ROAD);

            spawnPoint = { u: 14.5, v: 26.0 };
            portalPoint = { u: 14, v: 27 };
            altarCenter = { u: 14.5, v: 12.5 };
            bossSpawn = { u: 14.5, v: 12.5 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            // 4. 新版地穴 4 座重型惡魔炭火火盆掩體柱（1:1 精準對齊 calib_baphomet_v560.png 底座，北側火焰格保留 blocked）
            coverPillars = [
                { u: 10, v: 2, kind: 'blood_brazier_pillar', texKey: 'arena_pillar_blood', destructible: true, terrainCover: true, coverRadius: 3.6, label: '惡魔火盆柱' },
                { u: 17, v: 2, kind: 'blood_brazier_pillar', texKey: 'arena_pillar_blood', destructible: true, terrainCover: true, coverRadius: 3.6, label: '惡魔火盆柱' },
                { u: 10, v: 19, kind: 'blood_brazier_pillar', texKey: 'arena_pillar_blood', destructible: true, terrainCover: true, coverRadius: 3.6, label: '惡魔火盆柱' },
                { u: 17, v: 19, kind: 'blood_brazier_pillar', texKey: 'arena_pillar_blood', destructible: true, terrainCover: true, coverRadius: 3.6, label: '惡魔火盆柱' }
            ];
            terrainLabel = '地形機制：4 座惡魔火盆柱可掩體擋招 65%（免暈眩）；北側與東側熔岩裂縫會造成地熱灼傷';
            decorProps = [
                { kind: 'blood_brazier', u: 10, v: 2 },
                { kind: 'blood_brazier', u: 17, v: 2 },
                { kind: 'blood_brazier', u: 10, v: 19 },
                { kind: 'blood_brazier', u: 17, v: 19 }
            ];
            atmosphere = {
                theme: 'blood_forge',
                hazardKind: 'lava',
                vignetteColor: 'rgba(20, 7, 4, 0.60)',
                particleKind: 'ember',
                bossAuraColor: 0xf97316,
                lightPoints: [
                    { u: 9.5, v: 1.5, color: 0xf97316, radius: 145, intensity: 0.36, phase: 0.2 },
                    { u: 16.5, v: 1.5, color: 0xfb923c, radius: 145, intensity: 0.36, phase: 1.4 },
                    { u: 9.5, v: 18.5, color: 0xf97316, radius: 145, intensity: 0.36, phase: 2.6 },
                    { u: 16.5, v: 18.5, color: 0xfb923c, radius: 145, intensity: 0.36, phase: 3.8 },
                    { u: 8.5, v: 5.5, color: 0xdc2626, radius: 155, intensity: 0.26, phase: 0.9 },
                    { u: 24.0, v: 6.5, color: 0xdc2626, radius: 155, intensity: 0.24, phase: 2.3 },
                    { u: 14.5, v: 12.5, color: 0xef4444, radius: 170, intensity: 0.18, phase: 4.5 }
                ]
            };
        } else if (bId === 'dk') {
            arenaTheme = 'undead_throne';
            backdrop = {
                key: 'arena_bg_dk',
                urlKey: 'dk',
                anchorU: 13.0,
                anchorV: 14.5,
                scale: 0.86
            };
            // 1. 古魯丁深層亡靈大殿（外圍牆體阻擋，內部平坦羅盤大廳）
            ground.fill(GROUND.STONE);
            blocked.fill(1);
            props.fill(PROP.WALL);

            // 主石磚大廳 (u: 6..22, v: 8..22)
            carveRect(6, 8, 22, 22, GROUND.STONE);
            // 中央古石刻羅盤圓環區 (u: 11..18, v: 11..18)
            carveRect(11, 11, 18, 18, GROUND.ALTAR);
            // v5.6.0 古墓雙側淨化聖水淺池（撲滅地獄火灼燒＋每 2 秒回魔 +4）
            carveRect(7, 19, 9, 21, GROUND.SHALLOW_WATER);
            carveRect(19, 9, 21, 11, GROUND.SHALLOW_WATER);
            // 王座前階梯廣場延伸區 (u: 9..17, v: 7..9，王座本體在北側保留高台)
            carveRect(9, 7, 17, 8, GROUND.STONE);
            // 右下角（東南側）古墓拱門走廊與安全整備入口 (u: 21..26, v: 16..20)
            carveRect(21, 16, 25, 19, GROUND.ROAD);
            carveRect(23, 17, 26, 20, GROUND.SAFE);

            spawnPoint = { u: 24.5, v: 18.5 };
            portalPoint = { u: 25, v: 19 };
            altarCenter = { u: 14.5, v: 15.5 };
            bossSpawn = { u: 14.5, v: 15.5 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            // 2. 原圖大殿四周古石柱（精準對應 calib_dk.png 柱基位置，v5.6.0 全面升級為可擋招掩體柱）
            coverPillars = [
                { u: 6, v: 18, kind: 'undead_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.5, label: '古墓石柱' },
                { u: 6, v: 13, kind: 'undead_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.5, label: '古墓石柱' },
                { u: 6, v: 9, kind: 'undead_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.5, label: '古墓石柱' },
                { u: 16, v: 21, kind: 'undead_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.5, label: '古墓石柱' },
                { u: 19, v: 17, kind: 'undead_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.5, label: '古墓石柱' },
                { u: 22, v: 13, kind: 'undead_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.5, label: '古墓石柱' }
            ];
            terrainLabel = '地形機制：大殿 6 座古墓石柱可掩體擋招 65%；東北與西南聖水池可撲滅地獄火灼燒並回魔';
            decorProps = [
                { kind: 'undead_throne', u: 13, v: 5 },
                { kind: 'undead_banner', u: 6, v: 13 },
                { kind: 'undead_banner', u: 19, v: 17 },
                { kind: 'undead_banner', u: 22, v: 13 }
            ];
            atmosphere = {
                theme: 'undead_throne',
                hazardKind: 'void',
                vignetteColor: 'rgba(10, 9, 8, 0.62)',
                particleKind: 'spirit_mist',
                bossAuraColor: 0x2dd4bf,
                lightPoints: [
                    // 對準古墓牆面真實暖橘火把位置 + 王座淡淡幽青冥光
                    { u: 5.0, v: 17.5, color: 0xf97316, radius: 115, intensity: 0.28, phase: 0.4 },
                    { u: 5.0, v: 13.5, color: 0xf97316, radius: 115, intensity: 0.28, phase: 1.2 },
                    { u: 5.0, v: 9.5, color: 0xf97316, radius: 115, intensity: 0.28, phase: 2.1 },
                    { u: 8.5, v: 4.5, color: 0xf97316, radius: 120, intensity: 0.28, phase: 3.0 },
                    { u: 11.5, v: 4.0, color: 0xf59e0b, radius: 120, intensity: 0.28, phase: 3.8 },
                    { u: 15.5, v: 4.5, color: 0xf97316, radius: 120, intensity: 0.28, phase: 4.6 },
                    { u: 19.5, v: 6.0, color: 0xf97316, radius: 115, intensity: 0.26, phase: 1.7 },
                    { u: 26.5, v: 13.0, color: 0xf59e0b, radius: 115, intensity: 0.26, phase: 2.8 },
                    { u: 13.5, v: 6.0, color: 0x2dd4bf, radius: 155, intensity: 0.24, phase: 0.0 }
                ]
            };
        } else if (bId === 'kurt') {
            arenaTheme = 'wind_citadel';
            backdrop = {
                key: 'arena_bg_kurt',
                urlKey: 'kurt',
                anchorU: 13.5,
                anchorV: 14.0,
                scale: 0.86
            };
            // 1. 萬丈寒霧風洞裂谷深淵
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            // 主殿寬闊玄武岩石板廣場 (u: 5..23, v: 10..23) + 西北牆角平地 (u: 6..10, v: 8..9)
            carveRect(5, 10, 23, 23, GROUND.STONE);
            carveRect(6, 8, 10, 9, GROUND.STONE);
            // 中央騎士團八芒星審判圓陣區 (u: 11..18, v: 13..19)，含相容測試點 (16, 12)
            carveRect(11, 13, 18, 19, GROUND.ALTAR);
            carveTile(16, 12, GROUND.ALTAR);
            // 東南寬闊石橋走廊與安全整備平台 (u: 23..28, v: 18..20)
            carveRect(23, 18, 25, 20, GROUND.ROAD);
            carveRect(25, 18, 28, 20, GROUND.SAFE);

            spawnPoint = { u: 26.0, v: 19.0 };
            portalPoint = { u: 27, v: 19 };
            altarCenter = { u: 14.2, v: 15.8 };
            bossSpawn = { u: 14.2, v: 15.8 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            // 2. 周邊 6 座八角銀石冷焰火盆石柱（精準對應 calib_kurt.png，v5.6.0 前排 4 座掩體擋招＋北側 2 座銀藍避雷火盆）
            coverPillars = [
                { u: 4, v: 10, kind: 'wind_knight_pillar', texKey: 'arena_pillar_wind', destructible: false, label: '北西銀焰柱' },
                { u: 4, v: 18, kind: 'wind_knight_pillar', texKey: 'arena_pillar_wind', destructible: false, terrainCover: true, coverRadius: 3.5, label: '審判銀柱' },
                { u: 7, v: 23, kind: 'wind_knight_pillar', texKey: 'arena_pillar_wind', destructible: false, terrainCover: true, coverRadius: 3.5, label: '審判銀柱' },
                { u: 15, v: 23, kind: 'wind_knight_pillar', texKey: 'arena_pillar_wind', destructible: false, terrainCover: true, coverRadius: 3.5, label: '審判銀柱' },
                { u: 21, v: 18, kind: 'wind_knight_pillar', texKey: 'arena_pillar_wind', destructible: false, terrainCover: true, coverRadius: 3.5, label: '審判銀柱' },
                { u: 21, v: 10, kind: 'wind_knight_pillar', texKey: 'arena_pillar_wind', destructible: false, label: '北東銀焰柱' }
            ];
            terrainBeacons = [
                { u: 4, v: 10, kind: 'lightning_rod', radius: 4.5, energyGain: 12, label: '北西銀焰避雷柱' },
                { u: 21, v: 10, kind: 'lightning_rod', radius: 4.5, energyGain: 12, label: '北東銀焰避雷柱' }
            ];
            terrainLabel = '地形機制：南側 4 座審判銀柱可擋招 65%；北側 2 座銀焰柱可吸納落雷為全隊充能 [R] 奧義 +12%';
            decorProps = [
                { kind: 'wind_throne', u: 14, v: 5 },
                { kind: 'wind_banner', u: 11, v: 4 },
                { kind: 'wind_banner', u: 16, v: 5 },
                { kind: 'wind_brazier', u: 4, v: 10 },
                { kind: 'wind_brazier', u: 21, v: 10 }
            ];
            atmosphere = {
                theme: 'wind_citadel',
                hazardKind: 'abyss',
                vignetteColor: 'rgba(8, 13, 20, 0.58)',
                particleKind: 'wind_gale',
                bossAuraColor: 0xe2e8f0,
                lightPoints: [
                    // 對齊 6 座銀藍魔法火盆火光 + 中央圓陣 + 騎士指揮王座冷銀光輝
                    { u: 0.5, v: 6.0, color: 0x38bdf8, radius: 135, intensity: 0.30, phase: 0.2 },
                    { u: 0.5, v: 14.0, color: 0x7dd3fc, radius: 135, intensity: 0.30, phase: 1.1 },
                    { u: 3.5, v: 19.0, color: 0x38bdf8, radius: 135, intensity: 0.30, phase: 2.0 },
                    { u: 14.0, v: 20.5, color: 0x7dd3fc, radius: 135, intensity: 0.30, phase: 2.9 },
                    { u: 19.5, v: 14.5, color: 0x38bdf8, radius: 135, intensity: 0.30, phase: 3.8 },
                    { u: 19.5, v: 7.5, color: 0x7dd3fc, radius: 135, intensity: 0.30, phase: 4.7 },
                    { u: 14.2, v: 15.8, color: 0xe2e8f0, radius: 170, intensity: 0.18, phase: 0.6 },
                    { u: 12.0, v: 4.0, color: 0x94a3b8, radius: 145, intensity: 0.20, phase: 1.8 }
                ]
            };
        } else if (bId === 'giltas') {
            arenaTheme = 'cursed_sanctuary';
            backdrop = {
                key: 'arena_bg_giltas',
                urlKey: 'giltas',
                anchorU: 14.0,
                anchorV: 13.5,
                scale: 0.86
            };
            // 1. 外圍深淵熔岩裂谷
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            // 2. 東南側崩壞黑曜石斷橋（v5.6.0 1:1 對齊 calib_giltas_v560.png 右下石橋 u=22..30, v=12..17）＋橋上安全整備區
            carveRect(21, 12, 27, 17, GROUND.ROAD);
            carveRect(27, 13, 30, 17, GROUND.SAFE);

            // 3. 不規則撕裂黑曜岩主聖地（v5.6.0 1:1 對齊 calib_giltas_v560.png，告別對稱八角盤；外緣緊貼岩漿裂口處設地熱帶）
            for (var gu = 4; gu <= 23; gu++) {
                for (var gv = 3; gv <= 23; gv++) {
                    var dxG = Math.abs(gu - 14.0);
                    var dyG = Math.abs(gv - 13.5);
                    if (dxG + dyG <= 13.2) {
                        var isRune = dxG <= 4.6 && dyG <= 4.6 && (dxG + dyG) <= 7.0;
                        var isRiftRim = (dxG + dyG >= 12.2) && !(gu >= 21 && gv >= 12 && gv <= 17);
                        carveTile(gu, gv, isRiftRim ? GROUND.LAVA_EDGE : (isRune ? GROUND.ALTAR : GROUND.STONE));
                    }
                }
            }

            spawnPoint = { u: 28.0, v: 15.0 };
            portalPoint = { u: 29, v: 15 };
            altarCenter = { u: 14.0, v: 13.5 };
            bossSpawn = { u: 14.0, v: 13.5 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            // 4. 6 座外緣暗紫魔能黑曜方尖碑（1:1 對齊 arena_giltas.jpg 大底圖外緣原碑，零幾何方塊柱）
            coverPillars = [
                { u: 2, v: 14, kind: 'cursed_obelisk_pillar', texKey: 'arena_pillar_cursed', destructible: false, label: '黑曜方尖碑' },
                { u: 3, v: 5, kind: 'cursed_obelisk_pillar', texKey: 'arena_pillar_cursed', destructible: false, label: '黑曜方尖碑' },
                { u: 8, v: 1, kind: 'cursed_obelisk_pillar', texKey: 'arena_pillar_cursed', destructible: false, label: '黑曜方尖碑' },
                { u: 16, v: 2, kind: 'cursed_obelisk_pillar', texKey: 'arena_pillar_cursed', destructible: false, label: '黑曜方尖碑' },
                { u: 24, v: 6, kind: 'cursed_obelisk_pillar', texKey: 'arena_pillar_cursed', destructible: false, label: '黑曜方尖碑' },
                { u: 15, v: 24, kind: 'cursed_obelisk_pillar', texKey: 'arena_pillar_cursed', destructible: false, label: '黑曜方尖碑' }
            ];
            terrainLabel = '地形機制：最外緣裂隙熔岩帶會造成地熱灼傷；善用 [V] 散開／[Q] 瞬移／[C] 拉開距離閃避流星雨與血壁';
            decorProps = [
                { kind: 'cursed_rift', u: 14, v: 13 },
                { kind: 'cursed_obelisk', u: 2, v: 14 },
                { kind: 'cursed_obelisk', u: 3, v: 5 },
                { kind: 'cursed_obelisk', u: 8, v: 1 },
                { kind: 'cursed_obelisk', u: 16, v: 2 },
                { kind: 'cursed_obelisk', u: 24, v: 6 },
                { kind: 'cursed_obelisk', u: 15, v: 24 }
            ];
            atmosphere = {
                theme: 'cursed_sanctuary',
                hazardKind: 'lava',
                vignetteColor: 'rgba(18, 4, 14, 0.62)',
                particleKind: 'ember',
                bossAuraColor: 0xe11d48,
                lightPoints: [
                    // 6 座暗紫黑曜方尖碑頂端魔光（1:1 對齊 calib_giltas_v560.png）＋中央異界熔岩魔坑
                    { u: 1.5, v: 12.5, color: 0xa21caf, radius: 140, intensity: 0.34, phase: 0.2 },
                    { u: 2.5, v: 3.5, color: 0xe11d48, radius: 140, intensity: 0.34, phase: 1.1 },
                    { u: 7.5, v: 0.5, color: 0xa21caf, radius: 140, intensity: 0.34, phase: 2.0 },
                    { u: 15.5, v: 1.0, color: 0xe11d48, radius: 140, intensity: 0.34, phase: 2.9 },
                    { u: 23.5, v: 5.0, color: 0xa21caf, radius: 140, intensity: 0.34, phase: 3.8 },
                    { u: 14.5, v: 22.5, color: 0xe11d48, radius: 140, intensity: 0.34, phase: 4.7 },
                    { u: 14.0, v: 13.5, color: 0xf97316, radius: 195, intensity: 0.30, phase: 0.6 }
                ]
            };
        } else if (bId === 'antaras') {
            arenaTheme = 'earth_lair';
            backdrop = {
                key: 'arena_bg_antaras',
                urlKey: 'antaras',
                anchorU: 16.0,
                anchorV: 16.0,
                scale: 0.86
            };
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            // 龍之谷地底天然鐘乳石溶洞（1:1 對齊 calib_antaras.png，不規則岩床＋東南隧道口）
            for (var au = 7; au <= 27; au++) {
                for (var av = 7; av <= 26; av++) {
                    var sumA = au + av;
                    if (sumA < 19 || sumA > 48) continue;
                    if (au === 7 && av < 14) continue;
                    if (av === 7 && au > 22) continue;
                    if (av === 26 && (au < 15 || au > 22)) continue;
                    var distA = Math.hypot(au - 16.0, av - 15.5);
                    carveTile(au, av, distA <= 3.8 ? GROUND.ALTAR : GROUND.STONE);
                }
            }
            // 東南天然隧道入口安全區
            carveRect(25, 14, 29, 19, GROUND.ROAD);
            carveRect(26, 15, 29, 19, GROUND.SAFE);

            spawnPoint = { u: 27.5, v: 16.5 };
            portalPoint = { u: 28, v: 17 };
            altarCenter = { u: 16.0, v: 15.5 };
            bossSpawn = { u: 16.0, v: 15.5 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            // 3 座發光翠綠晶柱實體掩體（1:1 對齊 calib_antaras.png 柱基：9,16 / 19,11 / 18,25）
            coverPillars = [
                { u: 9, v: 16, kind: 'earth_crystal_pillar', texKey: 'arena_pillar_earth', destructible: false, terrainCover: true, coverRadius: 3.8, label: '翠綠晶柱' },
                { u: 19, v: 11, kind: 'earth_crystal_pillar', texKey: 'arena_pillar_earth', destructible: false, terrainCover: true, coverRadius: 3.8, label: '翠綠晶柱' },
                { u: 18, v: 25, kind: 'earth_crystal_pillar', texKey: 'arena_pillar_earth', destructible: false, terrainCover: true, coverRadius: 3.8, label: '翠綠晶柱' }
            ];
            terrainLabel = '地形機制：躲在 3 座翠綠晶柱後方可抵擋首領範圍技 65% 傷害並免暈眩';
            decorProps = [
                { kind: 'earth_crystal', u: 9, v: 16 },
                { kind: 'earth_crystal', u: 19, v: 11 },
                { kind: 'earth_crystal', u: 18, v: 25 }
            ];
            atmosphere = {
                theme: 'earth_lair',
                hazardKind: 'poison',
                vignetteColor: 'rgba(8, 22, 14, 0.56)',
                particleKind: 'spore',
                bossAuraColor: 0x22c55e,
                lightPoints: [
                    { u: 16.0, v: 15.5, color: 0x22c55e, radius: 195, intensity: 0.22, phase: 0.3 },
                    { u: 9.0, v: 16.0, color: 0x10b981, radius: 155, intensity: 0.32, phase: 1.1 },
                    { u: 19.0, v: 11.0, color: 0x10b981, radius: 155, intensity: 0.32, phase: 2.0 },
                    { u: 18.0, v: 25.0, color: 0x10b981, radius: 155, intensity: 0.32, phase: 2.9 },
                    { u: 28.0, v: 17.0, color: 0xf59e0b, radius: 135, intensity: 0.28, phase: 3.7 }
                ]
            };
        } else if (bId === 'fafurion') {
            arenaTheme = 'water_lair';
            backdrop = {
                key: 'arena_bg_fafurion',
                urlKey: 'fafurion',
                anchorU: 16.0,
                anchorV: 16.0,
                scale: 0.86
            };
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            // 半淹沒神殿十字大理石長廊（1:1 對齊 calib_fafurion.png：NW-SE 與 SW-NE 兩條寬廊）
            carveRect(4, 11, 28, 19, GROUND.STONE);
            carveRect(11, 4, 19, 28, GROUND.STONE);
            carveRect(13, 13, 17, 17, GROUND.ALTAR);
            // 四角靈泉浸水池（可涉水通行：消灼燒＋每 2 秒回 4 MP＋移速 -12%）
            carveRect(5, 5, 10, 10, GROUND.SHALLOW_WATER);
            carveRect(5, 20, 10, 26, GROUND.SHALLOW_WATER);
            carveRect(20, 5, 26, 10, GROUND.SHALLOW_WATER);
            carveRect(20, 20, 26, 26, GROUND.SHALLOW_WATER);
            // 東南大理石長廊安全整備區
            carveRect(25, 13, 28, 18, GROUND.SAFE);

            spawnPoint = { u: 26.5, v: 15.5 };
            portalPoint = { u: 27, v: 16 };
            altarCenter = { u: 15.0, v: 15.0 };
            bossSpawn = { u: 15.0, v: 15.0 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            // 十字內角 4 座破碎珊瑚大理石柱（1:1 對齊 calib_fafurion.png：9,9 / 9,20 / 20,9 / 20,20）
            coverPillars = [
                { u: 9, v: 9, kind: 'ice_obelisk_pillar', texKey: 'arena_pillar_ice', destructible: false, terrainCover: true, coverRadius: 3.4, label: '神殿斷柱' },
                { u: 9, v: 20, kind: 'ice_obelisk_pillar', texKey: 'arena_pillar_ice', destructible: false, terrainCover: true, coverRadius: 3.4, label: '神殿斷柱' },
                { u: 20, v: 9, kind: 'ice_obelisk_pillar', texKey: 'arena_pillar_ice', destructible: false, terrainCover: true, coverRadius: 3.4, label: '神殿斷柱' },
                { u: 20, v: 20, kind: 'ice_obelisk_pillar', texKey: 'arena_pillar_ice', destructible: false, terrainCover: true, coverRadius: 3.4, label: '神殿斷柱' }
            ];
            terrainLabel = '地形機制：四角靈泉池可消灼燒並每 2 秒回魔 +4（移速 -12%）；內角斷柱可擋招';
            decorProps = [
                { kind: 'ice_obelisk', u: 9, v: 9 },
                { kind: 'ice_obelisk', u: 9, v: 20 },
                { kind: 'ice_obelisk', u: 20, v: 9 },
                { kind: 'ice_obelisk', u: 20, v: 20 }
            ];
            atmosphere = {
                theme: 'water_lair',
                hazardKind: 'frost',
                vignetteColor: 'rgba(6, 18, 32, 0.56)',
                particleKind: 'mist',
                bossAuraColor: 0x38bdf8,
                lightPoints: [
                    { u: 15.0, v: 15.0, color: 0x38bdf8, radius: 195, intensity: 0.24, phase: 0.5 },
                    { u: 7.5, v: 7.5, color: 0x2dd4bf, radius: 150, intensity: 0.30, phase: 1.4 },
                    { u: 7.5, v: 23.0, color: 0x2dd4bf, radius: 150, intensity: 0.30, phase: 2.3 },
                    { u: 23.0, v: 7.5, color: 0x2dd4bf, radius: 150, intensity: 0.30, phase: 3.1 },
                    { u: 23.0, v: 23.0, color: 0x2dd4bf, radius: 150, intensity: 0.30, phase: 4.0 }
                ]
            };
        } else if (bId === 'lindvior') {
            arenaTheme = 'wind_lair';
            backdrop = {
                key: 'arena_bg_lindvior',
                urlKey: 'lindvior',
                anchorU: 16.0,
                anchorV: 16.0,
                scale: 0.86
            };
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            // 暴風峽谷高空長廊斷橋（1:1 對齊 calib_lindvior.png：u=3..29, v=11..19）
            carveRect(3, 11, 29, 19, GROUND.STONE);
            carveRect(13, 13, 18, 17, GROUND.ALTAR);
            // 中段雙側突出的避雷晶碑平臺
            carveRect(13, 7, 17, 11, GROUND.STONE);
            carveRect(14, 19, 18, 23, GROUND.STONE);
            // 東南橋頭安全整備區
            carveRect(25, 12, 29, 18, GROUND.SAFE);

            spawnPoint = { u: 27.0, v: 15.0 };
            portalPoint = { u: 28, v: 15 };
            altarCenter = { u: 15.5, v: 15.0 };
            bossSpawn = { u: 15.5, v: 15.0 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            // 雙側避雷晶碑（實體碰撞＋引雷充能 [R] 奧義）
            coverPillars = [
                { u: 15, v: 8, kind: 'storm_spire_pillar', texKey: 'arena_pillar_storm', destructible: false, label: '北側避雷晶碑' },
                { u: 16, v: 22, kind: 'storm_spire_pillar', texKey: 'arena_pillar_storm', destructible: false, label: '南側避雷晶碑' }
            ];
            terrainBeacons = [
                { u: 15, v: 8, kind: 'lightning_rod', radius: 4.5, energyGain: 12, label: '北側避雷晶碑' },
                { u: 16, v: 22, kind: 'lightning_rod', radius: 4.5, energyGain: 12, label: '南側避雷晶碑' }
            ];
            terrainLabel = '地形機制：引導風龍在雙側避雷晶碑附近落雷，晶碑將吸雷為全隊充能 [R] 奧義 +12%';
            decorProps = [
                { kind: 'storm_spire', u: 15, v: 8 },
                { kind: 'storm_spire', u: 16, v: 22 }
            ];
            atmosphere = {
                theme: 'wind_lair',
                hazardKind: 'storm',
                vignetteColor: 'rgba(12, 16, 28, 0.56)',
                particleKind: 'spark',
                bossAuraColor: 0xa78bfa,
                lightPoints: [
                    { u: 15.5, v: 15.0, color: 0xc4b5fd, radius: 195, intensity: 0.24, phase: 0.4 },
                    { u: 15.0, v: 8.0, color: 0x38bdf8, radius: 170, intensity: 0.36, phase: 1.2 },
                    { u: 16.0, v: 22.0, color: 0x38bdf8, radius: 170, intensity: 0.36, phase: 2.6 }
                ]
            };
        } else if (meta && meta.toiArena) {
            var isSummit = meta.toiArena === 'toi_summit';
            arenaTheme = isSummit ? 'toi_summit' : 'toi_hall';
            backdrop = {
                key: isSummit ? 'arena_bg_toi_summit' : 'arena_bg_toi_hall',
                urlKey: isSummit ? 'toi_summit' : 'toi_hall',
                anchorU: 16.0,
                anchorV: 16.0,
                scale: 0.86
            };
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            if (isSummit) {
                // 91F–100F 星月死神祭壇保留圓壇特色
                carveRect(24, 14, 27, 18, GROUND.ROAD);
                carveRect(27, 14, 31, 18, GROUND.SAFE);
                for (var tu = 5; tu <= 27; tu++) {
                    for (var tv = 5; tv <= 27; tv++) {
                        var distT = Math.hypot(tu - 16.0, tv - 16.0);
                        if (distT <= 10.6) {
                            carveTile(tu, tv, distT <= 4.4 ? GROUND.ALTAR : GROUND.STONE);
                        }
                    }
                }
                spawnPoint = { u: 28.5, v: 16.5 };
                portalPoint = { u: 29, v: 17 };
                altarCenter = { u: 16.0, v: 16.0 };
                bossSpawn = { u: 16.0, v: 16.0 };
                props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;
                coverPillars = [
                    { u: 7, v: 9, kind: 'toi_pillar', texKey: 'arena_pillar_undead', destructible: false },
                    { u: 9, v: 24, kind: 'toi_pillar', texKey: 'arena_pillar_undead', destructible: false },
                    { u: 22, v: 24, kind: 'toi_pillar', texKey: 'arena_pillar_undead', destructible: false },
                    { u: 23, v: 8, kind: 'toi_pillar', texKey: 'arena_pillar_undead', destructible: false }
                ];
            } else {
                // 41F–81F 傲慢之塔長方形寬闊紅毯哥德大廳（1:1 對齊 calib_toi_hall.png：u=7..27, v=7..23）
                carveRect(7, 7, 27, 23, GROUND.STONE);
                carveRect(10, 14, 27, 16, GROUND.ROAD);
                carveRect(12, 13, 17, 17, GROUND.ALTAR);
                carveRect(25, 13, 28, 17, GROUND.SAFE);

                spawnPoint = { u: 26.5, v: 15.0 };
                portalPoint = { u: 27, v: 15 };
                altarCenter = { u: 14.5, v: 15.0 };
                bossSpawn = { u: 14.5, v: 15.0 };
                props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

                // 雙排 6 根高大哥德石柱（1:1 對齊 calib_toi_hall.png，皆為可擋招掩體柱）
                coverPillars = [
                    { u: 12, v: 10, kind: 'toi_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.6, label: '哥德石柱' },
                    { u: 17, v: 10, kind: 'toi_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.6, label: '哥德石柱' },
                    { u: 22, v: 10, kind: 'toi_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.6, label: '哥德石柱' },
                    { u: 11, v: 20, kind: 'toi_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.6, label: '哥德石柱' },
                    { u: 16, v: 20, kind: 'toi_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.6, label: '哥德石柱' },
                    { u: 21, v: 20, kind: 'toi_pillar', texKey: 'arena_pillar_undead', destructible: false, terrainCover: true, coverRadius: 3.6, label: '哥德石柱' }
                ];
                terrainLabel = '地形機制：長廳雙排 6 座哥德石柱可作為掩體，躲在柱後可抵擋首領範圍技 65% 傷害';
            }
            decorProps = [];
            atmosphere = {
                theme: arenaTheme,
                hazardKind: 'abyss',
                vignetteColor: isSummit ? 'rgba(10, 8, 22, 0.62)' : 'rgba(14, 10, 12, 0.56)',
                particleKind: isSummit ? 'spirit_mist' : 'ember',
                bossAuraColor: isSummit ? 0xa855f7 : 0xe11d48,
                lightPoints: isSummit ? [
                    { u: 16.0, v: 16.0, color: 0xa855f7, radius: 200, intensity: 0.28, phase: 0.2 },
                    { u: 7.0, v: 9.0, color: 0x38bdf8, radius: 145, intensity: 0.30, phase: 1.1 },
                    { u: 23.0, v: 8.0, color: 0x38bdf8, radius: 145, intensity: 0.30, phase: 2.0 },
                    { u: 9.0, v: 24.0, color: 0x38bdf8, radius: 145, intensity: 0.30, phase: 2.9 },
                    { u: 22.0, v: 24.0, color: 0x38bdf8, radius: 145, intensity: 0.30, phase: 3.7 }
                ] : [
                    { u: 14.5, v: 15.0, color: 0xf43f5e, radius: 190, intensity: 0.22, phase: 0.4 },
                    { u: 12.0, v: 7.0, color: 0xf97316, radius: 135, intensity: 0.32, phase: 1.0 },
                    { u: 21.0, v: 7.0, color: 0xf97316, radius: 135, intensity: 0.32, phase: 1.9 },
                    { u: 9.0, v: 21.0, color: 0xf59e0b, radius: 135, intensity: 0.32, phase: 2.8 },
                    { u: 26.0, v: 15.0, color: 0xf59e0b, radius: 135, intensity: 0.30, phase: 3.6 }
                ]
            };
        } else if (bId === 'valakas') {
            arenaTheme = 'volcanic_lair';
            backdrop = {
                key: 'arena_bg_valakas',
                urlKey: 'valakas',
                anchorU: 15.5,
                anchorV: 15.5,
                scale: 0.86
            };
            // 1. 外圍深淵熔岩河谷
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            // 2. 西北至中央不規則玄武岩主島（1:1 對齊 calib_valakas.png：實心岩面 u=5..20, v=5..19，扣除東北／西南／橋下熔岩河口）
            for (var vu = 5; vu <= 20; vu++) {
                for (var vv = 5; vv <= 19; vv++) {
                    if (vu >= 18 && vv <= 11) continue; // 東北熔岩河切口
                    if (vu <= 10 && vv >= 18) continue; // 西南熔岩瀑布切口
                    if (vu >= 18 && vv >= 19) continue; // 岩橋南側熔岩峽口
                    var isEdgeLava = (vu === 5 || vv === 5 || (vu === 20 && vv <= 13) || (vv === 19 && vu <= 17));
                    var distV = Math.hypot(vu - 13.5, vv - 13.5);
                    carveTile(vu, vv, isEdgeLava ? GROUND.LAVA_EDGE : (distV <= 3.6 ? GROUND.ALTAR : GROUND.STONE));
                }
            }
            // 3. 跨越熔岩河之天然黑曜岩寬橋（u=19..24, v=14..18）＋ 東南進場安全岩臺（u=23..29, v=15..22）
            carveRect(19, 14, 24, 18, GROUND.ROAD);
            carveRect(23, 15, 29, 22, GROUND.SAFE);

            spawnPoint = { u: 26.5, v: 18.5 };
            portalPoint = { u: 27, v: 19 };
            altarCenter = { u: 13.5, v: 13.5 };
            bossSpawn = { u: 13.5, v: 13.5 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            // 4. 主島邊緣 2 座黑曜岩尖柱掩體（位於熔岩裂口旁，不阻礙中路繞背）
            coverPillars = [
                { u: 8, v: 11, kind: 'volcanic_spire_pillar', texKey: 'arena_pillar_volcanic', destructible: false, terrainCover: true, coverRadius: 3.4, label: '黑曜岩柱' },
                { u: 17, v: 9, kind: 'volcanic_spire_pillar', texKey: 'arena_pillar_volcanic', destructible: false, terrainCover: true, coverRadius: 3.4, label: '黑曜岩柱' }
            ];
            terrainLabel = '地形機制：主島外緣炙熱熔岩帶會造成地熱灼傷（瞬移與散開將自動避開），請善用中路岩臺與岩橋拉扯';
            decorProps = [
                { kind: 'volcanic_vent', u: 13, v: 13 },
                { kind: 'volcanic_spire', u: 8, v: 11 },
                { kind: 'volcanic_spire', u: 17, v: 9 }
            ];
            atmosphere = {
                theme: 'volcanic_lair',
                hazardKind: 'lava',
                vignetteColor: 'rgba(26, 6, 4, 0.58)',
                particleKind: 'ember',
                bossAuraColor: 0xf97316,
                lightPoints: [
                    { u: 13.5, v: 13.5, color: 0xf97316, radius: 205, intensity: 0.26, phase: 0.4 },
                    { u: 10.0, v: 24.0, color: 0xea580c, radius: 180, intensity: 0.36, phase: 1.2 },
                    { u: 21.0, v: 9.0, color: 0xdc2626, radius: 180, intensity: 0.36, phase: 2.1 },
                    { u: 21.5, v: 19.5, color: 0xf97316, radius: 150, intensity: 0.28, phase: 3.0 },
                    { u: 7.0, v: 8.0, color: 0xdc2626, radius: 150, intensity: 0.26, phase: 3.9 }
                ]
            };
        } else if (bId === 'kent_siege') {
            arenaTheme = 'kent_courtyard';
            backdrop = {
                key: 'arena_bg_kent_siege',
                urlKey: 'kent_siege',
                anchorU: 15.0,
                anchorV: 15.0,
                scale: 0.86
            };
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            // 肯特城內城寬敞十字石板廣場（1:1 對位 arena_kent_siege.jpg：中央守護塔八角高台 + 西北／東北雙鐵閘通道 + 東南王族紋章防線）
            carveRect(6, 7, 24, 23, GROUND.STONE);
            // 中央守護塔八角石板高台
            for (var ku = 12; ku <= 18; ku++) {
                for (var kv = 12; kv <= 18; kv++) {
                    if (Math.abs(ku - 15) + Math.abs(kv - 15) <= 5) {
                        carveTile(ku, kv, GROUND.ALTAR);
                    }
                }
            }
            // 西北／東北雙城門敵軍通道
            carveRect(6, 7, 10, 12, GROUND.ROAD);
            carveRect(19, 6, 24, 11, GROUND.ROAD);
            // 東南王族紅金紋章集結防線（可戰鬥、非安全免傷區，僅最後角格為撤離傳點）
            carveRect(19, 19, 25, 25, GROUND.ROAD);
            carveRect(24, 23, 26, 25, GROUND.SAFE);

            spawnPoint = { u: 21.5, v: 21.5 };
            portalPoint = { u: 25, v: 24 };
            altarCenter = { u: 16.8, v: 16.8 };
            bossSpawn = { u: 16.8, v: 16.8 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            // 大底圖已含四座石柱火盆，不額外壓放幾何方塊柱
            coverPillars = [];
            terrainLabel = '肯特守城機制：擊退西北與東北城門 3 波敵軍與暗殺軍王；守住中央守護塔即勝利，落敗絕不丟城';
            decorProps = [];
            atmosphere = {
                theme: 'kent_courtyard',
                hazardKind: 'none',
                vignetteColor: 'rgba(14, 10, 8, 0.46)',
                particleKind: 'ember',
                bossAuraColor: 0xf59e0b,
                lightPoints: [
                    { u: 15.0, v: 15.0, color: 0xfde047, radius: 195, intensity: 0.24, phase: 0.2 },
                    { u: 10.5, v: 11.5, color: 0xf97316, radius: 145, intensity: 0.34, phase: 0.9 },
                    { u: 19.5, v: 11.5, color: 0xf97316, radius: 145, intensity: 0.34, phase: 1.8 },
                    { u: 10.5, v: 19.5, color: 0xf97316, radius: 145, intensity: 0.34, phase: 2.7 },
                    { u: 19.5, v: 19.5, color: 0xf97316, radius: 145, intensity: 0.34, phase: 3.6 }
                ]
            };
        } else if (bId === 'windwood_siege') {
            arenaTheme = 'windwood_fortress';
            backdrop = {
                key: 'arena_bg_windwood_siege',
                urlKey: 'windwood_siege',
                anchorU: 15.0,
                anchorV: 15.0,
                scale: 0.86
            };
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            // 風木沙漠城堡（1:1 對位 arena_windwood_siege.jpg：右下外城攻城陣地 + 中央石砌城門通道 + 左上內城八角守護塔廣場）
            carveRect(17, 9, 27, 21, GROUND.STONE);
            carveRect(16, 13, 27, 17, GROUND.ROAD);
            carveRect(26, 16, 28, 18, GROUND.SAFE);
            // 中央風木城門通道（開局由攻城引擎動態封鎖 u=13..15, v=13..16，破門瞬間全面開通）
            carveRect(12, 13, 16, 16, GROUND.ROAD);
            // 內城廣場與左右箭樓內側可清剿區域
            carveRect(2, 6, 12, 20, GROUND.STONE);
            for (var wu = 2; wu <= 7; wu++) {
                for (var wv = 11; wv <= 17; wv++) {
                    if (Math.abs(wu - 4.5) + Math.abs(wv - 14.2) <= 3.6) {
                        carveTile(wu, wv, GROUND.ALTAR);
                    }
                }
            }

            spawnPoint = { u: 23.5, v: 16.5 };
            portalPoint = { u: 27, v: 17 };
            altarCenter = { u: 14.0, v: 15.0 };
            bossSpawn = { u: 4.5, v: 14.2 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            coverPillars = [];
            terrainLabel = '風木破門攻城機制：強攻風木城門、閃避並清剿城牆火焰弓手壓制、擊退內城援軍並摧毀風木守護塔（不動原版城堡歸屬）';
            decorProps = [];
            atmosphere = {
                theme: 'windwood_fortress',
                hazardKind: 'none',
                vignetteColor: 'rgba(16, 11, 7, 0.44)',
                particleKind: 'ember',
                bossAuraColor: 0xf97316,
                lightPoints: [
                    { u: 4.5, v: 14.2, color: 0xfde047, radius: 190, intensity: 0.24, phase: 0.1 },
                    { u: 1.5, v: 11.0, color: 0xf97316, radius: 140, intensity: 0.34, phase: 0.7 },
                    { u: 1.5, v: 17.0, color: 0xf97316, radius: 140, intensity: 0.34, phase: 1.4 },
                    { u: 6.5, v: 11.0, color: 0xf97316, radius: 140, intensity: 0.34, phase: 2.1 },
                    { u: 6.5, v: 17.0, color: 0xf97316, radius: 140, intensity: 0.34, phase: 2.8 },
                    { u: 20.5, v: 12.5, color: 0xf59e0b, radius: 150, intensity: 0.32, phase: 3.4 },
                    { u: 20.5, v: 19.5, color: 0xf59e0b, radius: 150, intensity: 0.32, phase: 4.1 }
                ]
            };
        } else {
            arenaTheme = 'thunder_spire';
            backdrop = {
                key: 'arena_bg_blackelder',
                urlKey: 'blackelder',
                anchorU: 14.5,
                anchorV: 11.5,
                scale: 0.88
            };
            // 1. 龍之谷萬丈裂谷深淵
            ground.fill(GROUND.WATER);
            blocked.fill(1);
            props.fill(PROP.NONE);

            // 2. 不規則斜角雷霆峽谷裂脊石板崖台（v5.6.0 1:1 對齊 calib_blackelder_v560.png，告別圓壇）
            for (var tu = 3; tu <= 20; tu++) {
                for (var tv = 3; tv <= 21; tv++) {
                    if (tu <= 4 && tv <= 5) continue;
                    if (tu >= 18 && tv <= 4) continue;
                    if (tu <= 9 && tv >= 20) continue;
                    var isCenterAltar = (tu >= 9 && tu <= 16 && tv >= 8 && tv <= 15);
                    carveTile(tu, tv, isCenterAltar ? GROUND.ALTAR : GROUND.STONE);
                }
            }
            // 確保測試相容點 (16, 20) 與 (16, 12) 可走
            carveTile(16, 20, GROUND.STONE);
            carveTile(16, 12, GROUND.ALTAR);

            // 3. 東南側寬闊古石橋 (u:19..30, v:10..15) ＋ 橋頭入口安全整備台 (u:25..29, v:10..14)
            carveRect(19, 10, 26, 15, GROUND.ROAD);
            carveRect(25, 10, 29, 14, GROUND.SAFE);

            spawnPoint = { u: 26.5, v: 12.5 };
            portalPoint = { u: 28, v: 12 };
            altarCenter = { u: 11.5, v: 10.5 };
            bossSpawn = { u: 11.5, v: 10.5 };
            props[idx(portalPoint.u, portalPoint.v)] = PROP.DUNGEON_PORTAL;

            // 4. 6 座遠古雷紋引雷碑與風化斷柱（3 座位於平台內側、1:1 對齊 arena_blackelder.jpg 真實風化斷柱皆具柱後掩體格）
            coverPillars = [
                { u: 1, v: 4, kind: 'thunder_crystal_pillar', texKey: 'arena_pillar_thunder', destructible: false, label: '北側雷紋引雷碑' },
                { u: 4, v: 19, kind: 'thunder_crystal_pillar', texKey: 'arena_pillar_thunder', destructible: false, label: '西側雷紋引雷碑' },
                { u: 7, v: 1, kind: 'thunder_crystal_pillar', texKey: 'arena_pillar_thunder', destructible: false, label: '外緣風化斷柱' },
                { u: 11, v: 18, kind: 'thunder_crystal_pillar', texKey: 'arena_pillar_thunder', destructible: false, terrainCover: true, coverRadius: 3.6, label: '南側風化斷柱' },
                { u: 18, v: 17, kind: 'thunder_crystal_pillar', texKey: 'arena_pillar_thunder', destructible: false, terrainCover: true, coverRadius: 3.8, label: '風化斷柱' },
                { u: 18, v: 9, kind: 'thunder_crystal_pillar', texKey: 'arena_pillar_thunder', destructible: false, terrainCover: true, coverRadius: 3.6, label: '風化斷柱' }
            ];
            terrainBeacons = [
                { u: 1, v: 4, kind: 'lightning_rod', radius: 5.0, energyGain: 12, label: '北側雷紋引雷碑' },
                { u: 4, v: 19, kind: 'lightning_rod', radius: 5.0, energyGain: 12, label: '西側雷紋引雷碑' }
            ];
            terrainLabel = '地形機制：2 座冰藍雷紋引雷碑可吸雷充能 [R] 奧義 +12%；3 座風化斷柱可掩體擋招 65%';
            decorProps = [
                { kind: 'thunder_obelisk', u: 1, v: 4 },
                { kind: 'thunder_obelisk', u: 4, v: 19 },
                { kind: 'thunder_coil', u: 18, v: 17 },
                { kind: 'thunder_coil', u: 18, v: 9 }
            ];
            atmosphere = {
                theme: 'thunder_spire',
                hazardKind: 'abyss',
                vignetteColor: 'rgba(10, 10, 14, 0.56)',
                particleKind: 'lightning_spark',
                bossAuraColor: 0x38bdf8,
                skyFlash: true,
                lightPoints: [
                    { u: 1.0, v: 4.0, color: 0x38bdf8, radius: 155, intensity: 0.36, phase: 0.0 },
                    { u: 4.0, v: 19.0, color: 0x38bdf8, radius: 155, intensity: 0.36, phase: 1.5 },
                    { u: 18.0, v: 17.0, color: 0x60a5fa, radius: 115, intensity: 0.20, phase: 2.7 },
                    { u: 18.0, v: 9.0, color: 0x60a5fa, radius: 115, intensity: 0.20, phase: 3.6 },
                    { u: 11.5, v: 10.5, color: 0x38bdf8, radius: 175, intensity: 0.18, phase: 1.0 },
                    { u: 26.5, v: 12.5, color: 0xfbbf24, radius: 120, intensity: 0.20, phase: 2.2 }
                ]
            };
        }

        if (bId === 'elder' && atmosphere) {
            atmosphere = Object.assign({}, atmosphere, {
                bossAuraColor: 0xfacc15,
                lightPoints: (atmosphere.lightPoints || []).map(function (lp) {
                    return (lp.u === altarCenter.u && lp.v === altarCenter.v) ? Object.assign({}, lp, { color: 0xfacc15 }) : lp;
                })
            });
        }

        // 寫入戰術掩體柱碰撞與道具標記
        for (var pi = 0; pi < coverPillars.length; pi++) {
            var cp = coverPillars[pi];
            var pIdx = idx(cp.u, cp.v);
            blocked[pIdx] = 1;
            props[pIdx] = PROP.PILLAR;
            // 巴風特惡魔火盆柱正北緊鄰格易與前景火焰產生視覺遮擋，一併標為不可站立
            if (bId === 'baphomet' && inB(cp.u - 1, cp.v - 1)) {
                blocked[idx(cp.u - 1, cp.v - 1)] = 1;
            }
            // 黑長者／長老峽谷前景風化高柱柱身向正北延伸，封鎖柱身與柱頂投影格杜絕角色視覺踩上柱頭
            if ((bId === 'blackelder' || bId === 'elder') && cp.terrainCover && inB(cp.u - 1, cp.v - 1)) {
                blocked[idx(cp.u - 1, cp.v - 1)] = 1;
                if (cp.u === 18 && cp.v === 17 && inB(16, 15)) {
                    blocked[idx(16, 15)] = 1;
                }
            }
        }

        // 單一主王刷點（採通關結算制，不自動重生）；肯特守城戰改由波次管理器按 3 波動態刷出
        var monsterSpawns = meta.isSiegeDefense ? [] : [
            { mobId: meta.mobId, name: meta.name, role: 'boss', u: bossSpawn.u, v: bossSpawn.v, respawnSec: 999999, bossId: bId }
        ];
        if (!meta.isSiegeDefense && meta.stationaryBoss) monsterSpawns[0].stationaryBoss = true;

        var portals = [
            { u: portalPoint.u, v: portalPoint.v, targetMapId: 'talking_island_outskirts', spawnU: 5.5, spawnV: 5.5, label: '返回說話之島村外' }
        ];

        return {
            mapId: 'boss_hall',
            sceneId: 'rpg_boss_hall_' + bId,
            upstreamMapId: 'boss_hall_' + bId,
            isBossHall: true,
            isSiegeDefense: !!meta.isSiegeDefense,
            isSiegeAssault: !!meta.isSiegeAssault,
            gateBlockCells: bId === 'windwood_siege' ? [
                { u: 13, v: 13 }, { u: 13, v: 14 }, { u: 13, v: 15 }, { u: 13, v: 16 },
                { u: 14, v: 13 }, { u: 14, v: 14 }, { u: 14, v: 15 }, { u: 14, v: 16 },
                { u: 15, v: 13 }, { u: 15, v: 14 }, { u: 15, v: 15 }, { u: 15, v: 16 }
            ] : [],
            setGateBlocked: function (isBlocked) {
                if (bId !== 'windwood_siege') return;
                var val = isBlocked ? 1 : 0;
                for (var gu = 13; gu <= 15; gu++) {
                    for (var gv = 13; gv <= 16; gv++) {
                        blocked[idx(gu, gv)] = val;
                    }
                }
            },
            bossId: bId,
            arenaTheme: arenaTheme,
            backdrop: backdrop,
            theme: 'dungeon',
            title: meta.title,
            shortTitle: meta.shortTitle,
            width: width,
            height: height,
            spawnPoint: spawnPoint,
            portalPoint: portalPoint,
            dungeonPortal: portals[0],
            portals: portals,
            altarCenter: altarCenter,
            coverPillars: coverPillars,
            terrainBeacons: terrainBeacons,
            terrainLabel: terrainLabel,
            decorProps: decorProps,
            atmosphere: atmosphere,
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
        { id: 'talking_island_dungeon_1f', shortTitle: '說話之島地監 1F', factory: createTalkingIslandDungeon1F },
        { id: 'talking_island_dungeon_2f', shortTitle: '地監 2F：巴風特', factory: createTalkingIslandDungeon2F }
    ]);

    function createMapById(mapId, seed, opts) {
        if (mapId === 'boss_hall') {
            return createBossHallArena(opts && opts.bossId ? opts.bossId : 'blackelder', seed);
        }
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
        createTalkingIslandDungeon2F: createTalkingIslandDungeon2F,
        createBossHallArena: createBossHallArena,
        createMapById: createMapById
    };
});
