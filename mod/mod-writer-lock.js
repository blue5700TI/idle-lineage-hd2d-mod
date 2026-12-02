/**
 * mod/mod-writer-lock.js — v0.1 單一寫入者鎖、fencing epoch 與四態模式互斥控制器
 *
 * 對應規格：MOD_PLAN.md §2.3, §5 (RPG-03), §7.3 & ARCHITECTURE.md §4
 * - 支援純 Node.js (CommonJS/ESM via module.exports) 單元測試與瀏覽器直接載入
 * - 不直接改寫原版 js/*.js，透過安全包裝攔截雙模式衝突點
 */
(function (root, factory) {
    try {
        var api = factory();
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_RUNTIME = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-writer-lock] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    var MODES = Object.freeze({
        IDLE: 'IDLE',
        RPG: 'RPG',
        OFFLINE: 'OFFLINE',
        TRANSITION: 'TRANSITION'
    });

    var LOCK_NAME = 'idle_lineage_private_writer_lock_v1';
    var EPOCH_KEY = 'mod_private_write_epoch_v1';
    var META_KEY = 'mod_private_mode_meta_v1';
    var CHANNEL_NAME = 'idle_lineage_private_sync_v1';

    function createRuntime(deps) {
        deps = deps || {};
        var storage = deps.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
        var locksApi = deps.locks !== undefined ? deps.locks : (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null);
        var ChannelCtor = deps.BroadcastChannel !== undefined ? deps.BroadcastChannel : (typeof BroadcastChannel !== 'undefined' ? BroadcastChannel : null);
        var nowFn = deps.now || function () { return Date.now(); };
        var onLostLockCb = deps.onLostLock || null;

        var tabId = 'tab_' + Math.random().toString(36).slice(2, 10) + '_' + nowFn().toString(36);
        var state = {
            tabId: tabId,
            mode: MODES.IDLE,
            prevMode: MODES.IDLE,
            isWriter: false,
            readonlyReason: '',
            writeEpoch: 0,
            lastSettledAt: 0,
            transitionCount: 0,
            settledEventIds: new Set(),
            hooksInstalled: false,
            faultMode: null // 供測試故障注入用：'throw_on_enter' | 'drop_lock' | null
        };

        var lockReleaseResolve = null;
        var channel = null;
        var listeners = new Set();

        function emit(type, detail) {
            var evt = { type: type, detail: detail || {}, snapshot: getStatus() };
            listeners.forEach(function (fn) {
                try { fn(evt); } catch (e) { /* isolate subscriber errors */ }
            });
        }

        function readStoredEpoch() {
            if (!storage) return state.writeEpoch;
            try {
                var raw = storage.getItem(EPOCH_KEY);
                var n = parseInt(raw, 10);
                return Number.isFinite(n) && n >= 0 ? n : 0;
            } catch (e) {
                return state.writeEpoch;
            }
        }

        function bumpEpoch() {
            var next = Math.max(state.writeEpoch, readStoredEpoch()) + 1;
            state.writeEpoch = next;
            if (storage) {
                try { storage.setItem(EPOCH_KEY, String(next)); } catch (e) {}
            }
            return next;
        }

        function persistMeta() {
            if (!storage || !isEpochCurrent()) return false;
            try {
                var meta = {
                    tabId: state.tabId,
                    mode: state.mode,
                    writeEpoch: state.writeEpoch,
                    lastSettledAt: state.lastSettledAt,
                    updatedAt: nowFn()
                };
                storage.setItem(META_KEY, JSON.stringify(meta));
                return true;
            } catch (e) {
                return false;
            }
        }

        function isEpochCurrent() {
            if (!state.isWriter) return false;
            if (state.faultMode === 'drop_lock') return false;
            var stored = readStoredEpoch();
            return state.writeEpoch > 0 && state.writeEpoch >= stored;
        }

        function demoteToReadOnly(reason) {
            if (!state.isWriter && state.readonlyReason === reason) return;
            state.isWriter = false;
            state.readonlyReason = reason || 'another_tab_active';
            if (lockReleaseResolve) {
                try { lockReleaseResolve(); } catch (e) {}
                lockReleaseResolve = null;
            }
            // 若在瀏覽器中且有核心 stopGameTimers，立即停止背景寫入
            try {
                if (typeof stopGameTimers === 'function') stopGameTimers();
            } catch (e) {}
            if (typeof onLostLockCb === 'function') {
                try { onLostLockCb(state.readonlyReason); } catch (e) {}
            }
            emit('writer_lost', { reason: state.readonlyReason });
        }

        function initChannel() {
            if (channel || !ChannelCtor) return;
            try {
                channel = new ChannelCtor(CHANNEL_NAME);
                channel.onmessage = function (ev) {
                    var msg = ev && ev.data;
                    if (!msg || msg.tabId === state.tabId) return;
                    if (msg.type === 'epoch_claimed' && msg.writeEpoch > state.writeEpoch) {
                        demoteToReadOnly('taken_over_by_' + msg.tabId);
                    } else if (msg.type === 'request_release' && state.isWriter) {
                        demoteToReadOnly('yielded_to_' + msg.tabId);
                    }
                };
            } catch (e) {
                channel = null;
            }
        }

        function broadcast(msg) {
            if (!channel) return;
            try {
                channel.postMessage(Object.assign({ tabId: state.tabId }, msg));
            } catch (e) {}
        }

        /**
         * 取得跨分頁單一寫入權。
         * - 優先使用 Web Locks API exclusive lock
         * - 不支援 Web Locks（如純 Node 測試或受限環境）時走 fencing epoch 降級模式
         */
        function acquireWriterLock(opts) {
            opts = opts || {};
            initChannel();

            // 冪等保護：若本分頁已經持有活躍寫入鎖且 epoch 未過期，直接回傳 true（避免 Web Locks 自己擋自己）
            if (state.isWriter && isEpochCurrent() && !opts.forceReacquire) {
                return Promise.resolve(true);
            }

            if (opts.takeover) {
                broadcast({ type: 'request_release' });
            }

            if (locksApi && typeof locksApi.request === 'function') {
                return new Promise(function (resolve) {
                    var settled = false;
                    var reqOpts = { mode: 'exclusive', ifAvailable: !opts.wait };
                    try {
                        locksApi.request(LOCK_NAME, reqOpts, function (lock) {
                            if (!lock) {
                                state.isWriter = false;
                                state.readonlyReason = 'lock_held_by_other_tab';
                                emit('writer_denied', { reason: state.readonlyReason });
                                if (!settled) { settled = true; resolve(false); }
                                return;
                            }
                            state.isWriter = true;
                            state.readonlyReason = '';
                            var ep = bumpEpoch();
                            persistMeta();
                            broadcast({ type: 'epoch_claimed', writeEpoch: ep });
                            emit('writer_acquired', { writeEpoch: ep, via: 'web_locks' });
                            if (!settled) { settled = true; resolve(true); }
                            return new Promise(function (rel) {
                                lockReleaseResolve = rel;
                            });
                        }).catch(function () {
                            if (!settled) { settled = true; resolve(false); }
                        });
                    } catch (e) {
                        if (!settled) { settled = true; resolve(false); }
                    }
                });
            }

            // 降級路徑（Node.js 測試或無 Web Locks）：以 fencing epoch 標記
            state.isWriter = true;
            state.readonlyReason = '';
            var ep = bumpEpoch();
            persistMeta();
            broadcast({ type: 'epoch_claimed', writeEpoch: ep });
            emit('writer_acquired', { writeEpoch: ep, via: 'epoch_fallback' });
            return Promise.resolve(true);
        }

        function releaseWriterLock() {
            state.isWriter = false;
            if (lockReleaseResolve) {
                try { lockReleaseResolve(); } catch (e) {}
                lockReleaseResolve = null;
            }
            emit('writer_released', {});
        }

        /**
         * 驗證並提交事件去重（同一 killEventId 絕不重複結算）
         */
        function claimEventOnce(eventId) {
            if (!eventId || !isEpochCurrent()) return false;
            var key = String(eventId);
            if (state.settledEventIds.has(key)) return false;
            state.settledEventIds.add(key);
            // 避免無限膨脹：保留最近 2000 筆活躍事件序列
            if (state.settledEventIds.size > 2000) {
                var first = state.settledEventIds.values().next().value;
                state.settledEventIds.delete(first);
            }
            return true;
        }

        /**
         * 嚴格四態互斥切換：IDLE <-> RPG <-> OFFLINE（經由 TRANSITION 鎖定）
         * 任一環節失敗即原子回滾至 prevMode，確保雙引擎永不同時運行。
         */
        async function switchMode(targetMode, hooks) {
            hooks = hooks || {};
            if (!MODES[targetMode] || targetMode === MODES.TRANSITION) {
                throw new Error('Invalid target mode: ' + targetMode);
            }
            if (state.mode === MODES.TRANSITION) {
                return { ok: false, reason: 'transition_in_progress', mode: state.mode };
            }
            if (state.mode === targetMode) {
                return { ok: true, noop: true, mode: state.mode };
            }
            if (!isEpochCurrent()) {
                return { ok: false, reason: 'not_active_writer', mode: state.mode };
            }

            var prev = state.mode;
            state.prevMode = prev;
            state.mode = MODES.TRANSITION;
            emit('mode_transition_start', { from: prev, to: targetMode });

            try {
                if (typeof hooks.onExit === 'function') {
                    await hooks.onExit(prev, targetMode);
                }
                if (state.faultMode === 'throw_on_enter') {
                    throw new Error('Injected transition fault');
                }
                if (!isEpochCurrent()) {
                    throw new Error('Writer lock lost during transition');
                }

                // 記錄單調結算時間戳（系統時鐘倒退時不倒退 lastSettledAt）
                var t = nowFn();
                state.lastSettledAt = Math.max(state.lastSettledAt, t);
                state.mode = targetMode;
                state.transitionCount += 1;
                persistMeta();

                if (typeof hooks.onEnter === 'function') {
                    await hooks.onEnter(targetMode, prev);
                }

                emit('mode_changed', { from: prev, to: targetMode, lastSettledAt: state.lastSettledAt });
                return { ok: true, from: prev, mode: targetMode, lastSettledAt: state.lastSettledAt };
            } catch (err) {
                // 回滾至先前的合法狀態，確保不殘留 TRANSITION 死鎖
                state.mode = prev;
                persistMeta();
                if (typeof hooks.onRollback === 'function') {
                    try { await hooks.onRollback(prev, err); } catch (_e) {}
                }
                emit('mode_transition_failed', { from: prev, to: targetMode, error: String(err && err.message || err) });
                return { ok: false, reason: String(err && err.message || err), mode: prev };
            }
        }

        /**
         * 計算合法離線時間區間 [lastSettledAt, now]，防時鐘倒退與上限溢出
         */
        function computeSafeOfflineWindow(nowTs, maxMs) {
            var cap = typeof maxMs === 'number' && maxMs > 0 ? maxMs : 24 * 60 * 60 * 1000;
            var end = typeof nowTs === 'number' ? nowTs : nowFn();
            if (!state.lastSettledAt || end <= state.lastSettledAt) {
                return { valid: false, ms: 0, start: state.lastSettledAt, end: end, clamped: false };
            }
            var raw = end - state.lastSettledAt;
            var ms = Math.min(raw, cap);
            return { valid: ms > 0, ms: ms, start: state.lastSettledAt, end: end, clamped: raw > cap };
        }

        /**
         * 安裝瀏覽器核心守衛（不改 js/*.js 原文，靠安全 wrapper 防止雙引擎並跑與失鎖寫入）
         */
        function installBrowserGuards() {
            if (state.hooksInstalled || typeof window === 'undefined') return;
            state.hooksInstalled = true;

            // 1. 攔截原版 gameLoop：RPG 模式下靜默跳過（擋住 100ms 迴圈與 _bgHeartbeatWorker 喚醒）
            if (typeof window.gameLoop === 'function') {
                var _origGameLoop = window.gameLoop;
                window.gameLoop = function () {
                    if (state.mode === MODES.RPG || state.mode === MODES.TRANSITION) return;
                    if (!state.isWriter && state.readonlyReason) return;
                    return _origGameLoop.apply(this, arguments);
                };
            }

            // 2. 攔截背景補跑：RPG 模式下不觸發原放置補跑
            if (typeof window.settleBackgroundMs === 'function') {
                var _origSettleBg = window.settleBackgroundMs;
                window.settleBackgroundMs = function () {
                    if (state.mode === MODES.RPG || state.mode === MODES.TRANSITION) return true;
                    return _origSettleBg.apply(this, arguments);
                };
            }

            // 3. 攔截 saveGame：唯讀分頁拒寫，寫入成功時更新 lastSettledAt
            if (typeof window.saveGame === 'function') {
                var _origSaveGame = window.saveGame;
                window.saveGame = function () {
                    if (!isEpochCurrent() && state.readonlyReason) {
                        return false;
                    }
                    var res = _origSaveGame.apply(this, arguments);
                    if (res) {
                        state.lastSettledAt = Math.max(state.lastSettledAt, nowFn());
                        persistMeta();
                    }
                    return res;
                };
            }

            // 4. 關頁/卸載時釋放鎖
            window.addEventListener('beforeunload', function () {
                releaseWriterLock();
            });
        }

        function setFaultMode(mode) {
            state.faultMode = mode || null;
        }

        function subscribe(fn) {
            if (typeof fn === 'function') listeners.add(fn);
            return function () { listeners.delete(fn); };
        }

        function getStatus() {
            return {
                tabId: state.tabId,
                mode: state.mode,
                prevMode: state.prevMode,
                isWriter: state.isWriter,
                epochCurrent: isEpochCurrent(),
                writeEpoch: state.writeEpoch,
                readonlyReason: state.readonlyReason,
                lastSettledAt: state.lastSettledAt,
                transitionCount: state.transitionCount,
                settledEventsCount: state.settledEventIds.size,
                hooksInstalled: state.hooksInstalled,
                faultMode: state.faultMode
            };
        }

        return {
            MODES: MODES,
            acquireWriterLock: acquireWriterLock,
            releaseWriterLock: releaseWriterLock,
            isEpochCurrent: isEpochCurrent,
            switchMode: switchMode,
            claimEventOnce: claimEventOnce,
            computeSafeOfflineWindow: computeSafeOfflineWindow,
            installBrowserGuards: installBrowserGuards,
            setFaultMode: setFaultMode,
            subscribe: subscribe,
            getStatus: getStatus
        };
    }

    var singleton = createRuntime();
    singleton.createRuntime = createRuntime;
    return singleton;
});
