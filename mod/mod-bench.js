/**
 * mod/mod-bench.js — v0.1 MOD-02 輕量儲存與效能診斷工具
 *
 * 規格要點（MOD_PLAN.md §8 MOD-02）：
 * - 區分「背包堆疊筆數」與「總物品件數」，不將高堆疊誤判為資料膨脹
 * - 量測儲存體積（壓縮後 vs 解壓後）、NPC 名冊筆數、倉庫筆數、存檔耗時
 * - 全程唯讀，不向 localStorage 寫入任何膨脹紀錄
 */
(function (root) {
    'use strict';

    function measureStorage() {
        var summary = {
            totalKeys: 0,
            storedBytesUtf16: 0,
            uncompressedBytesEst: 0,
            slots: [],
            clanNpcCount: 0,
            warehouseStacks: 0,
            warehouseTotalItems: 0,
            topKeys: []
        };
        if (typeof localStorage === 'undefined') return summary;

        var rows = [];
        for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (!k) continue;
            var raw = localStorage.getItem(k) || '';
            var storedBytes = raw.length * 2;
            summary.totalKeys++;
            summary.storedBytesUtf16 += storedBytes;

            var plain = raw;
            if (raw.slice(0, 4) === 'LZ1:' && typeof LZString !== 'undefined') {
                try { plain = LZString.decompressFromUTF16(raw.slice(4)) || raw; } catch (e) {}
            }
            var plainBytes = plain.length * 2;
            summary.uncompressedBytesEst += plainBytes;
            rows.push({ key: k, storedBytes: storedBytes, plainBytes: plainBytes, compressed: raw.slice(0, 4) === 'LZ1:' });

            // 角色存檔槽摘要
            var slotMatch = /^lineage_idle_save_(\d+)$/.exec(k);
            if (slotMatch) {
                try {
                    var unwrapped = typeof _saveUnwrap === 'function' ? _saveUnwrap(plain) : { payload: plain, ok: true };
                    var doc = JSON.parse(unwrapped.payload);
                    var p = doc && doc.p;
                    if (p) {
                        var inv = Array.isArray(p.inv) ? p.inv : [];
                        var totalItems = inv.reduce(function (s, it) { return s + (Number(it && it.cnt) || 1); }, 0);
                        summary.slots.push({
                            slot: Number(slotMatch[1]),
                            name: p.name || '未命名',
                            cls: p.cls || '?',
                            lv: p.lv || 1,
                            invStacks: inv.length,
                            invTotalItems: totalItems,
                            allies: Array.isArray(p.allies) ? p.allies.length : 0,
                            storedKB: +(storedBytes / 1024).toFixed(1),
                            plainKB: +(plainBytes / 1024).toFixed(1)
                        });
                    }
                } catch (e) {}
            }

            // 血盟 NPC 名冊筆數
            if (k.indexOf('clan') >= 0 && plain.indexOf('{') >= 0) {
                try {
                    var uClan = typeof _saveUnwrap === 'function' ? _saveUnwrap(plain) : { payload: plain };
                    var cObj = JSON.parse(uClan.payload);
                    if (cObj && cObj.npcs && typeof cObj.npcs === 'object') {
                        summary.clanNpcCount = Array.isArray(cObj.npcs) ? cObj.npcs.length : Object.keys(cObj.npcs).length;
                    }
                } catch (e) {}
            }

            // 倉庫筆數
            if (k.indexOf('_wh') >= 0 && k.slice(-3) !== '_rm' && k.slice(-4) !== '_bak') {
                try {
                    var wh = JSON.parse(plain);
                    if (wh && Array.isArray(wh.items)) {
                        summary.warehouseStacks += wh.items.length;
                        summary.warehouseTotalItems += wh.items.reduce(function (s, it) { return s + (Number(it && it.cnt) || 1); }, 0);
                    }
                } catch (e) {}
            }
        }

        rows.sort(function (a, b) { return b.storedBytes - a.storedBytes; });
        summary.topKeys = rows.slice(0, 10);
        summary.storedMB = +(summary.storedBytesUtf16 / (1024 * 1024)).toFixed(3);
        summary.uncompressedMB = +(summary.uncompressedBytesEst / (1024 * 1024)).toFixed(3);
        return summary;
    }

    function computePercentiles(samples) {
        if (!samples || !samples.length) return { count: 0, mean: 0, p50: 0, p95: 0, max: 0 };
        var arr = samples.slice().sort(function (a, b) { return a - b; });
        var sum = arr.reduce(function (s, x) { return s + x; }, 0);
        var idx50 = Math.min(arr.length - 1, Math.floor(arr.length * 0.5));
        var idx95 = Math.min(arr.length - 1, Math.floor(arr.length * 0.95));
        return {
            count: arr.length,
            mean: +(sum / arr.length).toFixed(2),
            p50: +arr[idx50].toFixed(2),
            p95: +arr[idx95].toFixed(2),
            max: +arr[arr.length - 1].toFixed(2)
        };
    }

    function collectReport() {
        var mem = null;
        try {
            if (typeof performance !== 'undefined' && performance.memory) {
                mem = {
                    usedMB: +(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1),
                    totalMB: +(performance.memory.totalJSHeapSize / (1024 * 1024)).toFixed(1)
                };
            }
        } catch (e) {}

        return {
            ts: new Date().toISOString(),
            gameVersion: typeof GAME_VERSION !== 'undefined' ? GAME_VERSION : 'unknown',
            viewport: typeof window !== 'undefined' ? { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 } : null,
            runtime: root.MOD_RUNTIME ? root.MOD_RUNTIME.getStatus() : null,
            storage: measureStorage(),
            heap: mem
        };
    }

    try {
        var api = {
            measureStorage: measureStorage,
            computePercentiles: computePercentiles,
            collectReport: collectReport
        };
        if (typeof module === 'object' && module.exports) module.exports = api;
        root.MOD_DIAG = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-bench] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
