/**
 * rpg/iso-math.js — v0.2 經典 2:1 菱形斜角投影、八方向羅盤、防切角 A* 尋路與深度排序
 *
 * 對應規格：MOD_PLAN.md §5 (RPG-01)
 * - 零 DOM 依賴，支援 Node.js 單元測試與瀏覽器共用
 * - 邏輯座標 (u, v) 與像素倍率/DPR/HD 材質完全解耦
 */
(function (root, factory) {
    try {
        var api = factory();
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_ISO = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[iso-math] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    var TILE_W = 64;
    var TILE_H = 32;

    // 對齊 js/09-vfx-render.js:2048 的八方向羅盤（0=NW 順時針至 7=W）
    var ANIM_DIR_SFX8 = ['2', 'F', '', 'd3', 'd4', 'd5', 'd6', 'd7'];
    var DIR_NAMES = ['NW', 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W'];

    /**
     * 邏輯格座標 (u, v) -> 世界畫面座標 (x, y)（菱形頂點或格心由 u, v 決定；格心為 u+0.5, v+0.5）
     * x = ox + (u - v) * W / 2
     * y = oy + (u + v) * H / 2
     */
    function gridToWorld(u, v, ox, oy, tileW, tileH) {
        var W = tileW || TILE_W;
        var H = tileH || TILE_H;
        var baseX = ox || 0;
        var baseY = oy || 0;
        return {
            x: baseX + (u - v) * (W / 2),
            y: baseY + (u + v) * (H / 2)
        };
    }

    /**
     * 世界畫面座標 (x, y) -> 連續邏輯格座標 (u, v)
     * u = (x - ox) / W + (y - oy) / H
     * v = (y - oy) / H - (x - ox) / W
     */
    function worldToGrid(x, y, ox, oy, tileW, tileH) {
        var W = tileW || TILE_W;
        var H = tileH || TILE_H;
        var dx = x - (ox || 0);
        var dy = y - (oy || 0);
        return {
            u: dx / W + dy / H,
            v: dy / H - dx / W
        };
    }

    /**
     * 世界畫面座標 -> 整數格座標 (tileU, tileV)
     */
    function worldToTile(x, y, ox, oy, tileW, tileH) {
        var g = worldToGrid(x, y, ox, oy, tileW, tileH);
        return {
            u: Math.floor(g.u),
            v: Math.floor(g.v)
        };
    }

    /**
     * 螢幕位移向量 (dx, dy) -> 天堂八方向索引 0..7（0=NW, 1=N, 2=NE, 3=E, 4=SE, 5=S, 6=SW, 7=W）
     * 螢幕座標：+x 向右(E)，+y 向下(S)
     */
    function screenVecToDir8(dx, dy) {
        if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return 5; // 預設朝南(正面)
        // atan2(dy, dx): E=0, SE=45, S=90, SW=135, W=180/-180, NW=-135, N=-90, NE=-45
        var deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        // 轉成以 NW (-135°) 為 0 的順時針扇區（每扇區 45°）
        var shifted = ((deg + 135 + 22.5) % 360 + 360) % 360;
        return Math.floor(shifted / 45) % 8;
    }

    /**
     * 邏輯格位移 (du, dv) -> 螢幕向量 -> 八方向索引 0..7
     */
    function gridVecToDir8(du, dv) {
        var sx = (du - dv) * (TILE_W / 2);
        var sy = (du + dv) * (TILE_H / 2);
        return screenVecToDir8(sx, sy);
    }

    function classAnimFolder(avatarName, dir8) {
        var d = ((dir8 | 0) % 8 + 8) % 8;
        return avatarName + ANIM_DIR_SFX8[d];
    }

    /**
     * 確定性深度排序鍵：以腳底投影 Y 為主鍵，layer (0=地表, 1=裝飾, 2=實體, 3=遮蔽上層) 與穩定 id 作次鍵
     */
    function depthKey(footY, layer, stableOrder) {
        var l = layer || 0;
        var o = stableOrder || 0;
        return Math.round(footY * 100) + l * 0.01 + (o % 1000) * 0.00001;
    }

    /**
     * 邏輯格網 A* 尋路：
     * - 8 方向移動，斜向成本 √2，正向成本 1
     * - 嚴格禁止斜向穿角：若 (u+du, v) 或 (u, v+dv) 任一阻擋，禁止斜走 (u+du, v+dv)
     * - 若終點不可走，自動收斂到「離起點可達且最接近目標」的合法格（clamped: true）
     */
    var DIRS8 = [
        { du: 1, dv: 0, cost: 1 },
        { du: -1, dv: 0, cost: 1 },
        { du: 0, dv: 1, cost: 1 },
        { du: 0, dv: -1, cost: 1 },
        { du: 1, dv: 1, cost: Math.SQRT2 },
        { du: 1, dv: -1, cost: Math.SQRT2 },
        { du: -1, dv: 1, cost: Math.SQRT2 },
        { du: -1, dv: -1, cost: Math.SQRT2 }
    ];

    function octileHeuristic(u1, v1, u2, v2) {
        var dx = Math.abs(u1 - u2);
        var dy = Math.abs(v1 - v2);
        return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy);
    }

    function findPath(grid, startU, startV, goalU, goalV, maxNodes) {
        var width = grid.width;
        var height = grid.height;
        var limit = maxNodes || 4096;

        function inBounds(u, v) {
            return u >= 0 && v >= 0 && u < width && v < height;
        }
        function isWalkable(u, v) {
            if (!inBounds(u, v)) return false;
            return grid.isWalkable(u, v);
        }

        var su = Math.floor(startU);
        var sv = Math.floor(startV);
        var gu = Math.max(0, Math.min(width - 1, Math.floor(goalU)));
        var gv = Math.max(0, Math.min(height - 1, Math.floor(goalV)));

        if (!inBounds(su, sv)) {
            return { found: false, clamped: false, path: [], reason: 'start_out_of_bounds' };
        }
        if (su === gu && sv === gv) {
            return { found: true, clamped: false, path: [] };
        }

        var startKey = sv * width + su;
        var goalKey = gv * width + gu;
        var goalWalkable = isWalkable(gu, gv);

        var open = [{ key: startKey, u: su, v: sv, f: octileHeuristic(su, sv, gu, gv) }];
        var gScore = new Map();
        var cameFrom = new Map();
        var closed = new Uint8Array(width * height);
        gScore.set(startKey, 0);

        var bestKey = startKey;
        var bestDist = octileHeuristic(su, sv, gu, gv);
        var explored = 0;

        while (open.length > 0 && explored < limit) {
            // 取 f 最小節點（原型 40×40 格網線性掃描極快；超大地圖可換二元堆）
            var minIdx = 0;
            for (var i = 1; i < open.length; i++) {
                if (open[i].f < open[minIdx].f) minIdx = i;
            }
            var cur = open[minIdx];
            open[minIdx] = open[open.length - 1];
            open.pop();

            if (closed[cur.key]) continue;
            closed[cur.key] = 1;
            explored++;

            var dToGoal = octileHeuristic(cur.u, cur.v, gu, gv);
            if (dToGoal < bestDist) {
                bestDist = dToGoal;
                bestKey = cur.key;
            }

            if (goalWalkable && cur.key === goalKey) {
                return { found: true, clamped: false, path: reconstructPath(cameFrom, goalKey, startKey, width), explored: explored };
            }

            for (var d = 0; d < DIRS8.length; d++) {
                var dir = DIRS8[d];
                var nu = cur.u + dir.du;
                var nv = cur.v + dir.dv;
                if (!isWalkable(nu, nv)) continue;

                // 嚴格禁止斜向切角穿牆
                if (dir.du !== 0 && dir.dv !== 0) {
                    if (!isWalkable(cur.u + dir.du, cur.v) || !isWalkable(cur.u, cur.v + dir.dv)) {
                        continue;
                    }
                }

                var nKey = nv * width + nu;
                if (closed[nKey]) continue;

                var tentativeG = gScore.get(cur.key) + dir.cost;
                var prevG = gScore.has(nKey) ? gScore.get(nKey) : Infinity;
                if (tentativeG < prevG) {
                    cameFrom.set(nKey, cur.key);
                    gScore.set(nKey, tentativeG);
                    open.push({ key: nKey, u: nu, v: nv, f: tentativeG + octileHeuristic(nu, nv, gu, gv) });
                }
            }
        }

        // 目標不可達（例如點到牆內或湖心）：退回最接近目標的可達格
        if (bestKey !== startKey) {
            return {
                found: false,
                clamped: true,
                path: reconstructPath(cameFrom, bestKey, startKey, width),
                explored: explored
            };
        }
        return { found: false, clamped: false, path: [], explored: explored };
    }

    function reconstructPath(cameFrom, endKey, startKey, width) {
        var out = [];
        var k = endKey;
        while (k !== startKey && cameFrom.has(k)) {
            out.push({ u: k % width, v: Math.floor(k / width) });
            k = cameFrom.get(k);
        }
        out.reverse();
        return out;
    }

    return {
        TILE_W: TILE_W,
        TILE_H: TILE_H,
        ANIM_DIR_SFX8: ANIM_DIR_SFX8,
        DIR_NAMES: DIR_NAMES,
        gridToWorld: gridToWorld,
        worldToGrid: worldToGrid,
        worldToTile: worldToTile,
        screenVecToDir8: screenVecToDir8,
        gridVecToDir8: gridVecToDir8,
        classAnimFolder: classAnimFolder,
        depthKey: depthKey,
        findPath: findPath
    };
});
