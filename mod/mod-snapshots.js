/**
 * mod/mod-snapshots.js — v0.1 MOD-01 IndexedDB 版本化快照保險箱
 *
 * 設計重點：
 * - 快照存於獨立 IndexedDB（不佔原本緊繃的 5MB localStorage）
 * - 原樣備份所有遊戲與外掛 key（保留 SIG1 簽章與 LZ1 壓縮原貌，不跳過驗證）
 * - 留存規則：自動輪替最近 10 份 + 最近 7 日每日快照；手動釘選永不自動刪除
 * - 還原前自動建立「還原前安全快照」並校驗 FNV-1a 雜湊，失敗不覆蓋現有資料
 * - 還原寫到一半失敗（配額不足等）→ 立刻把原資料寫回；只有持有存檔寫入權的分頁可以還原
 * - IndexedDB 空間不足走的是 onabort（不是 onerror），交易與開庫都有逾時，不會永遠等不到結果
 * - 若 IndexedDB 不可用（例如受限 file://）優雅降級，不影響遊戲執行
 */
(function (root) {
    'use strict';

    var DB_NAME = 'idle_lineage_private_snapshots_v1';
    var DB_VERSION = 1;
    var STORE_NAME = 'snapshots';
    var MAX_ROLLING = 10;
    var MAX_DAILY = 7;
    var IDB_TIMEOUT_MS = 12000;
    var EPOCH_KEY = 'mod_private_write_epoch_v1';   // 與 mod-writer-lock.js 相同

    function fnv1aHex(str) {
        var h = 0x811c9dc5;
        for (var i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return ('00000000' + (h >>> 0).toString(16)).slice(-8);
    }

    /** 逾時保護：回傳取消計時的函式 */
    function startTimer(onTimeout) {
        if (typeof setTimeout !== 'function') return function () {};
        var t = setTimeout(onTimeout, IDB_TIMEOUT_MS);
        return function () { clearTimeout(t); };
    }

    function openDb() {
        return new Promise(function (resolve, reject) {
            if (typeof indexedDB === 'undefined') {
                reject(new Error('IndexedDB unavailable'));
                return;
            }
            var done = false;
            var stopTimer = startTimer(function () { fail(new Error('IndexedDB open timeout')); });
            function fail(err) {
                if (done) return;
                done = true;
                stopTimer();
                reject(err);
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
                req.onsuccess = function () {
                    if (done) { try { req.result.close(); } catch (e) {} return; }   // 逾時後才開成功 → 沒人會用，直接關
                    done = true;
                    stopTimer();
                    resolve(req.result);
                };
                req.onerror = function () { fail(req.error || new Error('IndexedDB open failed')); };
                req.onblocked = function () { fail(new Error('IndexedDB open blocked')); };
            } catch (e) {
                fail(e);
            }
        });
    }

    /**
     * 跑一筆交易。work(store) 可回傳 IDBRequest，成功時以其 result 解析。
     * 一律等 oncomplete 才算成功；onerror／onabort／逾時都 reject 並關閉連線（呼叫端 finally 再關一次無妨）。
     */
    function runTx(db, mode, work) {
        return new Promise(function (resolve, reject) {
            var done = false, tx = null, req = null;
            var stopTimer = startTimer(function () {
                var err = new Error('IndexedDB transaction timeout');
                fail(err);
                try { if (tx) tx.abort(); } catch (e) {}
            });
            function fail(err) {
                if (done) return;
                done = true;
                stopTimer();
                try { db.close(); } catch (e) {}
                reject(err);
            }
            try {
                tx = db.transaction(STORE_NAME, mode);
                tx.oncomplete = function () {
                    if (done) return;
                    done = true;
                    stopTimer();
                    resolve(req ? req.result : undefined);
                };
                tx.onerror = function () { fail(tx.error || (req && req.error) || new Error('IndexedDB transaction error')); };
                tx.onabort = function () { fail(tx.error || (req && req.error) || new Error('IndexedDB transaction aborted')); };
                req = work(tx.objectStore(STORE_NAME)) || null;
            } catch (e) {
                fail(e);
            }
        });
    }

    function getRecord(db, id) {
        return runTx(db, 'readonly', function (store) { return store.get(id); }).then(function (rec) { return rec || null; });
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

        await runTx(db, 'readwrite', function (store) {
            toDelete.forEach(function (x) { store.delete(x.id); });
        });
        return toDelete.length;
    }

    function listSnapshotsRaw(db) {
        return runTx(db, 'readonly', function (store) { return store.getAll(); }).then(function (all) { return all || []; });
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

            await runTx(db, 'readwrite', function (store) { store.put(rec); });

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
            var rec = await getRecord(db, id);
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

    /** 還原會覆蓋整包存檔 → 只有持有寫入權的分頁可以做 */
    function writerGate() {
        var rt = root.MOD_RUNTIME;
        if (!rt || typeof rt.canWriteNow !== 'function') return { ok: true };
        var r = rt.canWriteNow();
        if (r && r.ok) return { ok: true };
        var reason = (r && r.reason) || 'not_active_writer';
        return {
            ok: false,
            reason: reason,
            message: reason === 'stale_tab_reload' ? r.message : '請先關閉其他遊戲分頁，並重新整理本頁後再還原'
        };
    }

    /** 清空後整包寫入；任何一鍵失敗就拋例外。progress.n＝已寫入鍵數 */
    function replaceAllStorage(entries, progress) {
        localStorage.clear();
        var keys = Object.keys(entries);
        for (var i = 0; i < keys.length; i++) {
            // 使用 _lzSetStoredRaw 避免寫明文撐爆配額或被舊 Worker 回蓋
            if (typeof _lzSetStoredRaw === 'function') {
                if (_lzSetStoredRaw(keys[i], entries[keys[i]]) === false) throw new Error('write_failed');
            } else {
                localStorage.setItem(keys[i], entries[keys[i]]);
            }
            if (progress) progress.n++;
        }
    }

    /** 寫入序號只能往上走：備份裡的舊序號會讓早已失去寫入權的分頁誤以為自己仍是寫入者 */
    function keepNewestEpoch(before) {
        try {
            var prev = parseInt(before, 10) || 0;
            var now = parseInt(localStorage.getItem(EPOCH_KEY), 10) || 0;
            if (prev > now) localStorage.setItem(EPOCH_KEY, String(prev));
        } catch (e) {}
    }

    async function restoreSnapshot(id, opts) {
        opts = opts || {};
        if (isSandboxActive()) return { ok: false, reason: 'sandbox_active' };
        var gate = writerGate();
        if (!gate.ok) return gate;
        var check = await verifySnapshot(id);
        if (!check.ok) return { ok: false, reason: check.reason };

        // 還原前先停止遊戲計時器並自動建立還原前安全快照
        var wasRunning = false;
        try { wasRunning = typeof state !== 'undefined' && !!state && !!state.running; } catch (e) {}
        try { if (typeof stopGameTimers === 'function') stopGameTimers(); } catch (e) {}
        function resumeGame() {
            try { if (wasRunning && typeof startGameTimers === 'function') startGameTimers(); } catch (e) {}
        }

        var rec, entries;
        try {
            if (!opts.skipPreBackup) {
                var pre = await createSnapshot('還原前自動備份', { skipPrune: true });
                if (!pre || !pre.ok) throw new Error((pre && pre.reason) || 'pre_backup_failed');
            }
            var db = await openDb();
            try { rec = await getRecord(db, id); } finally { db.close(); }
            if (rec) entries = JSON.parse(rec.payloadJson);
        } catch (ePre) {
            if (typeof console !== 'undefined' && console.warn) console.warn('[mod-snapshots] 還原前準備失敗:', ePre);
            resumeGame();
            return { ok: false, reason: 'pre_backup_failed', message: '還原已取消：無法先備份目前進度，請清出瀏覽器儲存空間後再試' };
        }
        if (!rec) { resumeGame(); return { ok: false, reason: 'not_found' }; }

        gate = writerGate();   // 上面等了好幾次 IndexedDB，期間可能已被別的分頁接手
        if (!gate.ok) return gate;

        var original = collectRawStorage().data;   // 記憶體副本：寫到一半失敗時用它回復
        if (typeof window !== 'undefined') window.__l1SuppressCloseFlush = true;
        var progress = { n: 0 };
        try {
            replaceAllStorage(entries, progress);
        } catch (eWrite) {
            if (typeof console !== 'undefined' && console.warn) console.warn('[mod-snapshots] 還原寫入失敗，改寫回原資料:', eWrite);
            try {
                replaceAllStorage(original);
            } catch (eBack) {
                // 磁碟上只剩一部分資料：保持停住（不解除關頁存檔抑制、不重啟計時器），免得再疊寫進去
                if (typeof console !== 'undefined' && console.warn) console.warn('[mod-snapshots] 原資料寫回失敗:', eBack);
                return { ok: false, reason: 'rollback_failed', restoredKeys: progress.n, rolledBack: false, message: '還原失敗且原進度未能完整寫回，請使用還原前自動備份復原' };
            }
            if (typeof window !== 'undefined') window.__l1SuppressCloseFlush = false;
            resumeGame();
            return { ok: false, reason: 'write_failed', restoredKeys: progress.n, rolledBack: true, message: '儲存空間不足，還原未完成，目前進度已保留' };
        }
        keepNewestEpoch(original[EPOCH_KEY]);
        return { ok: true, id: id, restoredKeys: progress.n, checksum: rec.checksum };
    }

    async function deleteSnapshot(id) {
        if (isSandboxActive()) return { ok: false, reason: 'sandbox_active' };
        var db = await openDb();
        try {
            await runTx(db, 'readwrite', function (store) { store.delete(id); });
            return { ok: true };
        } finally {
            db.close();
        }
    }

    async function setLocked(id, locked) {
        if (isSandboxActive()) return { ok: false, reason: 'sandbox_active' };
        var db = await openDb();
        try {
            var rec = await getRecord(db, id);
            if (!rec) return { ok: false, reason: 'not_found' };
            rec.locked = !!locked;
            await runTx(db, 'readwrite', function (store) { store.put(rec); });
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
