/**
 * mod/mod-snapshots.js — v0.1 MOD-01 IndexedDB 版本化快照保險箱
 *
 * 設計重點：
 * - 快照存於獨立 IndexedDB（不佔原本緊繃的 5MB localStorage）
 * - 原樣備份所有遊戲與外掛 key（保留 SIG1 簽章與 LZ1 壓縮原貌，不跳過驗證）
 * - 留存規則：自動輪替最近 10 份 + 最近 7 日每日快照；手動釘選永不自動刪除
 * - 還原前自動建立「還原前安全快照」並校驗 FNV-1a 雜湊，失敗不覆蓋現有資料
 * - 若 IndexedDB 不可用（例如受限 file://）優雅降級，不影響遊戲執行
 */
(function (root) {
    'use strict';

    var DB_NAME = 'idle_lineage_private_snapshots_v1';
    var DB_VERSION = 1;
    var STORE_NAME = 'snapshots';
    var MAX_ROLLING = 10;
    var MAX_DAILY = 7;

    function fnv1aHex(str) {
        var h = 0x811c9dc5;
        for (var i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return ('00000000' + (h >>> 0).toString(16)).slice(-8);
    }

    function openDb() {
        return new Promise(function (resolve, reject) {
            if (typeof indexedDB === 'undefined') {
                reject(new Error('IndexedDB unavailable'));
                return;
            }
            try {
                var req = indexedDB.open(DB_NAME, DB_VERSION);
                req.onupgradeneeded = function (ev) {
                    var db = ev.target.result;
                    if (!db.objectStoreNames.contains(STORE_NAME)) {
                        var store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
                        store.createIndex('createdAt', 'createdAt', { unique: false });
                    }
                };
                req.onsuccess = function () { resolve(req.result); };
                req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
            } catch (e) {
                reject(e);
            }
        });
    }

    function collectRawStorage() {
        var data = {};
        var count = 0;
        if (typeof localStorage === 'undefined') return { data: data, count: 0 };
        for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (!k) continue;
            // 原樣收錄全部 localStorage（遵守 CLAUDE.md「搬運不挑鍵」原則，避免遺漏上游新 key）
            var v = localStorage.getItem(k);
            if (v !== null) {
                data[k] = v;
                count++;
            }
        }
        return { data: data, count: count };
    }

    function detectRoleSummary() {
        try {
            if (typeof player !== 'undefined' && player && player.cls) {
                return {
                    roleName: player.name || '未命名',
                    roleCls: player.cls,
                    roleLv: player.lv || 1,
                    slot: typeof currentSlot !== 'undefined' ? currentSlot : 0
                };
            }
        } catch (e) {}
        return { roleName: '主選單/未載入', roleCls: '', roleLv: 0, slot: 0 };
    }

    function dateKey(ts) {
        var d = new Date(ts);
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    async function pruneRetention(db) {
        var all = await listSnapshotsRaw(db);
        all.sort(function (a, b) { return b.createdAt - a.createdAt; });

        var keep = new Set();
        var rollingKept = 0;
        var dailyDays = new Set();

        for (var i = 0; i < all.length; i++) {
            var item = all[i];
            if (item.locked) {
                keep.add(item.id);
                continue;
            }
            if (rollingKept < MAX_ROLLING) {
                keep.add(item.id);
                rollingKept++;
            }
            var dk = dateKey(item.createdAt);
            if (dailyDays.size < MAX_DAILY && !dailyDays.has(dk)) {
                dailyDays.add(dk);
                keep.add(item.id);
            }
        }

        var toDelete = all.filter(function (x) { return !keep.has(x.id); });
        if (!toDelete.length) return 0;

        await new Promise(function (resolve, reject) {
            var tx = db.transaction(STORE_NAME, 'readwrite');
            var store = tx.objectStore(STORE_NAME);
            toDelete.forEach(function (x) { store.delete(x.id); });
            tx.oncomplete = function () { resolve(); };
            tx.onerror = function () { reject(tx.error); };
        });
        return toDelete.length;
    }

    function listSnapshotsRaw(db) {
        return new Promise(function (resolve, reject) {
            var tx = db.transaction(STORE_NAME, 'readonly');
            var req = tx.objectStore(STORE_NAME).getAll();
            req.onsuccess = function () { resolve(req.result || []); };
            req.onerror = function () { reject(req.error); };
        });
    }

    function isSandboxActive() {
        try {
            var sb = root.MOD_SANDBOX_RULES;
            if (!sb) return false;
            if (typeof sb.isActive === 'function' && sb.isActive()) return true;
            if (typeof sb.isSandboxActive === 'function' && typeof localStorage !== 'undefined' && sb.isSandboxActive(localStorage)) return true;
        } catch (e) {}
        return false;
    }

    async function createSnapshot(label, opts) {
        opts = opts || {};
        if (isSandboxActive()) return { ok: false, reason: 'sandbox_active' };
        var db = await openDb();
        try {
            var ts = Date.now();
            var raw = collectRawStorage();
            var payloadJson = JSON.stringify(raw.data);
            var checksum = fnv1aHex(payloadJson);
            var role = detectRoleSummary();
            var mode = (root.MOD_RUNTIME && root.MOD_RUNTIME.getStatus) ? root.MOD_RUNTIME.getStatus().mode : 'IDLE';
            var rec = {
                id: 'snap_' + ts + '_' + Math.random().toString(36).slice(2, 6),
                schemaVersion: 1,
                createdAt: ts,
                label: label || '手動快照',
                mode: mode,
                slot: role.slot,
                roleName: role.roleName,
                roleCls: role.roleCls,
                roleLv: role.roleLv,
                keyCount: raw.count,
                sizeBytes: payloadJson.length * 2,
                checksum: checksum,
                locked: !!opts.locked,
                payloadJson: payloadJson
            };

            await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).put(rec);
                tx.oncomplete = function () { resolve(); };
                tx.onerror = function () { reject(tx.error); };
            });

            if (!opts.skipPrune) {
                await pruneRetention(db);
            }

            return {
                ok: true,
                id: rec.id,
                createdAt: rec.createdAt,
                label: rec.label,
                keyCount: rec.keyCount,
                sizeBytes: rec.sizeBytes,
                checksum: rec.checksum,
                roleName: rec.roleName,
                roleLv: rec.roleLv
            };
        } finally {
            db.close();
        }
    }

    async function listSnapshots() {
        var db = await openDb();
        try {
            var all = await listSnapshotsRaw(db);
            all.sort(function (a, b) { return b.createdAt - a.createdAt; });
            return all.map(function (r) {
                return {
                    id: r.id,
                    createdAt: r.createdAt,
                    label: r.label,
                    mode: r.mode,
                    slot: r.slot,
                    roleName: r.roleName,
                    roleLv: r.roleLv,
                    keyCount: r.keyCount,
                    sizeBytes: r.sizeBytes,
                    checksum: r.checksum,
                    locked: !!r.locked
                };
            });
        } finally {
            db.close();
        }
    }

    async function verifySnapshot(id) {
        var db = await openDb();
        try {
            var rec = await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_NAME, 'readonly');
                var req = tx.objectStore(STORE_NAME).get(id);
                req.onsuccess = function () { resolve(req.result || null); };
                req.onerror = function () { reject(req.error); };
            });
            if (!rec) return { ok: false, reason: 'not_found' };
            var actual = fnv1aHex(rec.payloadJson || '');
            if (actual !== rec.checksum) {
                return { ok: false, reason: 'checksum_mismatch', expected: rec.checksum, actual: actual };
            }
            var parsed = JSON.parse(rec.payloadJson);
            return { ok: true, id: rec.id, keyCount: Object.keys(parsed).length, checksum: actual };
        } finally {
            db.close();
        }
    }

    async function restoreSnapshot(id, opts) {
        opts = opts || {};
        if (isSandboxActive()) return { ok: false, reason: 'sandbox_active' };
        var check = await verifySnapshot(id);
        if (!check.ok) return { ok: false, reason: check.reason };

        // 還原前先停止遊戲計時器並自動建立還原前安全快照
        try { if (typeof stopGameTimers === 'function') stopGameTimers(); } catch (e) {}
        if (!opts.skipPreBackup) {
            await createSnapshot('還原前自動備份', { skipPrune: true });
        }

        var db = await openDb();
        var rec;
        try {
            rec = await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_NAME, 'readonly');
                var req = tx.objectStore(STORE_NAME).get(id);
                req.onsuccess = function () { resolve(req.result || null); };
                req.onerror = function () { reject(req.error); };
            });
        } finally {
            db.close();
        }
        if (!rec) return { ok: false, reason: 'not_found' };

        var entries = JSON.parse(rec.payloadJson);
        if (typeof window !== 'undefined') window.__l1SuppressCloseFlush = true;
        var restored = 0;
        try {
            localStorage.clear();
            var keys = Object.keys(entries);
            for (var i = 0; i < keys.length; i++) {
                var k = keys[i];
                var v = entries[k];
                // 使用 _lzSetStoredRaw 避免寫明文撐爆配額或被舊 Worker 回蓋
                if (typeof _lzSetStoredRaw === 'function') {
                    if (_lzSetStoredRaw(k, v) === false) throw new Error('write_failed');
                } else {
                    localStorage.setItem(k, v);
                }
                restored++;
            }
        } catch (eWrite) {
            if (typeof window !== 'undefined') window.__l1SuppressCloseFlush = false;
            return { ok: false, reason: 'write_failed', restoredKeys: restored };
        }
        return { ok: true, id: id, restoredKeys: restored, checksum: rec.checksum };
    }

    async function deleteSnapshot(id) {
        if (isSandboxActive()) return { ok: false, reason: 'sandbox_active' };
        var db = await openDb();
        try {
            await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).delete(id);
                tx.oncomplete = function () { resolve(); };
                tx.onerror = function () { reject(tx.error); };
            });
            return { ok: true };
        } finally {
            db.close();
        }
    }

    async function setLocked(id, locked) {
        if (isSandboxActive()) return { ok: false, reason: 'sandbox_active' };
        var db = await openDb();
        try {
            var rec = await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_NAME, 'readonly');
                var req = tx.objectStore(STORE_NAME).get(id);
                req.onsuccess = function () { resolve(req.result || null); };
                req.onerror = function () { reject(req.error); };
            });
            if (!rec) return { ok: false, reason: 'not_found' };
            rec.locked = !!locked;
            await new Promise(function (resolve, reject) {
                var tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).put(rec);
                tx.oncomplete = function () { resolve(); };
                tx.onerror = function () { reject(tx.error); };
            });
            return { ok: true, locked: rec.locked };
        } finally {
            db.close();
        }
    }

    try {
        var api = {
            fnv1aHex: fnv1aHex,
            isSandboxActive: isSandboxActive,
            createSnapshot: createSnapshot,
            listSnapshots: listSnapshots,
            verifySnapshot: verifySnapshot,
            restoreSnapshot: restoreSnapshot,
            deleteSnapshot: deleteSnapshot,
            setLocked: setLocked
        };
        if (typeof module === 'object' && module.exports) module.exports = api;
        root.MOD_SNAPSHOTS = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-snapshots] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
