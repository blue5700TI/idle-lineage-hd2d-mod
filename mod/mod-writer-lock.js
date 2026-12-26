/**
 * mod/mod-writer-lock.js — v0.1 單一寫入者鎖、fencing epoch 與四態模式互斥控制器
 *
 * 對應規格：MOD_PLAN.md §2.3, §5 (RPG-03), §7.3 & ARCHITECTURE.md §4
 * - 支援純 Node.js (CommonJS/ESM via module.exports) 單元測試與瀏覽器直接載入
 * - 不直接改寫原版 js/*.js，透過安全包裝攔截雙模式衝突點
 *
 * 寫入權的唯一真值來源＝canWriteNow()（v4.1.1）：存檔、物品交易、倉庫、離線結算、快照還原都問它。
 * - 沒有持有有效的鎖就是不可寫，不看有沒有記到失鎖原因
 * - 載入過角色又曾經唯讀的分頁，記憶體可能比磁碟舊 → 即使後來搶得到鎖也不准寫、也不佔著鎖，只能重新整理
 */
(function (root, factory) {
    try {
        var api = factory();
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) {
            root.MOD_RUNTIME = api;
            root.MOD_WRITER_LOCK = api;
        }
        // 保險：mod-bootstrap 沒跑到取鎖那步（檔案載入失敗等）時自己補上，否則會變成「永遠不可寫」
        if (root && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('load', function () {
                try { api.startWriterProtection(); } catch (e) {}
            });
        }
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
    var BANNER_ID = 'mod-readonly-banner';

    var BLOCK_MESSAGES = Object.freeze({
        not_active_writer: '目前為唯讀分頁（另一分頁正在寫入存檔），為保護進度已暫停自動存檔',
        stale_tab_reload: '其他分頁可能已更新存檔，請先重新整理頁面再繼續操作'
    });

    function createRuntime(deps) {
        deps = deps || {};
        var storage = deps.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
        var locksApi = deps.locks !== undefined ? deps.locks : (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null);
        var ChannelCtor = deps.BroadcastChannel !== undefined ? deps.BroadcastChannel : (typeof BroadcastChannel !== 'undefined' ? BroadcastChannel : null);
        var nowFn = deps.now || function () { return Date.now(); };
        var onLostLockCb = deps.onLostLock || null;
        var hasLoadedRole = deps.hasLoadedRole || function () {
            try { return !!(typeof player !== 'undefined' && player && player.cls); } catch (e) { return false; }
        };

        var tabId = 'tab_' + Math.random().toString(36).slice(2, 10) + '_' + nowFn().toString(36);
        var state = {
            tabId: tabId,
            mode: MODES.IDLE,
            prevMode: MODES.IDLE,
            isWriter: false,
            readonlyReason: '',
            readOnlySeen: false,   // 曾經唯讀或被別的分頁搶走寫入權
            staleReadOnly: false,  // 確定不可再用這份記憶體寫檔（只有重新整理能解除）
            writeEpoch: 0,
            lastSettledAt: 0,
            transitionCount: 0,
            settledEventIds: new Set(),
            hooksInstalled: false,
            faultMode: null // 供測試故障注入用：'throw_on_enter' | 'drop_lock' | null
        };

        var lockReleaseResolve = null;
        var pendingAcquire = null;
        var acquireAttempted = false;
        var locksRejected = false;   // Web Locks 存在但不給用（不透明來源的 file:// 等）→ 改走 epoch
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

        /** 本分頁持有的 epoch 已被別的分頁超過（沒有 BroadcastChannel 時只能靠比對發現） */
        function isFencedOut() {
            return state.writeEpoch > 0 && readStoredEpoch() > state.writeEpoch;
        }

        function isStaleAfterReadOnly() {
            return state.staleReadOnly;
        }

        /**
         * 寫入權唯一真值來源。reason：'not_active_writer'｜'stale_tab_reload'
         */
        function canWriteNow() {
            if (state.staleReadOnly) {
                return { ok: false, reason: 'stale_tab_reload', message: BLOCK_MESSAGES.stale_tab_reload };
            }
            if (isEpochCurrent()) return { ok: true, reason: '' };
            if (state.isWriter && isFencedOut()) demoteToReadOnly('fenced_by_newer_epoch');
            return { ok: false, reason: 'not_active_writer', message: BLOCK_MESSAGES.not_active_writer };
        }

        /** 取鎖前判斷：曾唯讀又載入過角色 → 標成陳舊並拒絕，不推進 epoch、不佔鎖 */
        function refuseIfStale() {
            if (isFencedOut()) state.readOnlySeen = true;
            if (!state.staleReadOnly && !(state.readOnlySeen && hasLoadedRole())) return false;
            var first = !state.staleReadOnly;
            state.staleReadOnly = true;
            state.isWriter = false;
            state.readonlyReason = 'stale_tab_reload';
            if (first) emit('writer_stale', { reason: state.readonlyReason });
            return true;
        }

        function demoteToReadOnly(reason) {
            state.readOnlySeen = true;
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
            acquireAttempted = true;
            initChannel();

            // 冪等保護：若本分頁已經持有活躍寫入鎖且 epoch 未過期，直接回傳 true（避免 Web Locks 自己擋自己）
            if (state.isWriter && isEpochCurrent() && !opts.forceReacquire) {
                return Promise.resolve(true);
            }
            // 同一分頁併發取鎖共用同一次請求：第二個 ifAvailable 會被自己剛拿到的鎖擋下，誤判成唯讀
            if (pendingAcquire && !opts.forceReacquire && !opts.takeover) return pendingAcquire;

            if (opts.takeover) {
                broadcast({ type: 'request_release' });
            }

            if (!locksRejected && locksApi && typeof locksApi.request === 'function') {
                var p = requestWebLock(opts);
                pendingAcquire = p;
                p.then(function () { if (pendingAcquire === p) pendingAcquire = null; });
                return p;
            }
            return Promise.resolve(claimEpochOnly());
        }

        function becomeWriter(via) {
            state.isWriter = true;
            state.readonlyReason = '';
            state.readOnlySeen = false;
            var ep = bumpEpoch();
            persistMeta();
            broadcast({ type: 'epoch_claimed', writeEpoch: ep });
            emit('writer_acquired', { writeEpoch: ep, via: via });
        }

        /** 降級路徑（Node.js 測試、無 Web Locks 或被瀏覽器拒用）：以 fencing epoch 標記 */
        function claimEpochOnly() {
            if (refuseIfStale()) return false;
            becomeWriter('epoch_fallback');
            return true;
        }

        function requestWebLock(opts) {
            return new Promise(function (resolve) {
                var settled = false;
                function done(ok) { if (!settled) { settled = true; resolve(ok); } }
                function rejected() {
                    if (settled) return;
                    locksRejected = true;
                    done(claimEpochOnly());
                }
                try {
                    locksApi.request(LOCK_NAME, { mode: 'exclusive', ifAvailable: !opts.wait }, function (lock) {
                        if (!lock) {
                            if (isEpochCurrent()) { done(true); return; }
                            state.isWriter = false;
                            state.readOnlySeen = true;
                            state.readonlyReason = 'lock_held_by_other_tab';
                            emit('writer_denied', { reason: state.readonlyReason });
                            done(false);
                            return;
                        }
                        // 陳舊分頁拿到鎖也立刻放掉，不擋其他分頁
                        if (refuseIfStale()) { done(false); return; }
                        var hold = new Promise(function (rel) { lockReleaseResolve = rel; });
                        becomeWriter('web_locks');
                        done(true);
                        return hold;
                    }).catch(rejected);
                } catch (e) {
                    rejected();
                }
            });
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
                return { ok: false, reason: canWriteNow().reason || 'not_active_writer', mode: state.mode };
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

        // ── 唯讀提醒條與被擋下時的提示 ──────────────────────────────
        function hideReadOnlyBanner() {
            try {
                var el = document.getElementById(BANNER_ID);
                if (el) el.remove();
            } catch (e) {}
        }

        function showReadOnlyBanner(reason) {
            try {
                if (typeof document === 'undefined') return;
                if (!document.body) {
                    document.addEventListener('DOMContentLoaded', refreshReadOnlyBanner, { once: true });
                    return;
                }
                var stale = reason === 'stale_tab_reload';
                var el = document.getElementById(BANNER_ID);
                if (!el) {
                    el = document.createElement('div');
                    el.id = BANNER_ID;
                    el.setAttribute('role', 'status');
                    document.body.appendChild(el);
                }
                // 沙盒退出條也在頂端：有它就往下讓一格，不可蓋住退出鈕
                var sb = document.getElementById('mod-sandbox-banner');
                var gap = 4 + (sb && sb.offsetHeight ? sb.offsetHeight + 6 : 0);
                el.style.cssText = 'position:fixed;top:calc(' + gap + 'px + var(--orig-bar-h, 0px));left:50%;transform:translateX(-50%);z-index:124900;width:max-content;max-width:92vw;box-sizing:border-box;pointer-events:none;font-size:12px;line-height:1.5;background:rgba(69,26,3,0.94);color:#fef3c7;border:1px solid #d97706;border-radius:8px;padding:5px 12px;display:flex;align-items:center;gap:10px;box-shadow:0 4px 14px rgba(0,0,0,0.5);font-family:system-ui,-apple-system,"Microsoft JhengHei",sans-serif';
                el.textContent = '';
                var txt = document.createElement('span');
                txt.textContent = BLOCK_MESSAGES[stale ? 'stale_tab_reload' : 'not_active_writer'];
                el.appendChild(txt);
                if (stale) {
                    var btn = document.createElement('button');
                    btn.type = 'button';
                    btn.textContent = '重新整理';
                    btn.style.cssText = 'pointer-events:auto;flex-shrink:0;background:#b45309;color:#fff;border:1px solid #fbbf24;border-radius:5px;padding:2px 9px;cursor:pointer;font-size:12px';
                    btn.addEventListener('click', function () { location.reload(); });
                    el.appendChild(btn);
                }
            } catch (e) {}
        }

        function refreshReadOnlyBanner() {
            if (state.staleReadOnly) showReadOnlyBanner('stale_tab_reload');
            else if (state.readOnlySeen && !state.isWriter) showReadOnlyBanner('not_active_writer');
            else hideReadOnlyBanner();
        }

        var notifiedReason = '';
        function notifyBlocked(gate) {
            if (!state.readOnlySeen && !state.staleReadOnly) return;   // 開頁取鎖還沒回來，不是真的唯讀
            refreshReadOnlyBanner();
            if (notifiedReason === gate.reason) return;
            notifiedReason = gate.reason;
            try {
                if (typeof logSys === 'function') logSys('<span class="text-amber-300 font-bold">⚠ ' + gate.message + '</span>');
            } catch (e) {}
        }

        /** 首次取鎖還在等瀏覽器回覆時為 true（只有幾毫秒，離線結算會等它） */
        function isAcquirePending() {
            return !!pendingAcquire;
        }

        function whenAcquireSettled() {
            return pendingAcquire || Promise.resolve(canWriteNow().ok);
        }

        /** 還在選角畫面的唯讀分頁：原本的主分頁關掉後，玩家回到這頁就補搶一次，才不必重新整理 */
        function retryAcquireAtTitle() {
            if (locksRejected || !locksApi) return;   // epoch 降級模式沒有「對方還在不在」的資訊，補搶會把正在玩的分頁踢掉
            if (state.isWriter || state.staleReadOnly || pendingAcquire || hasLoadedRole()) return;
            acquireWriterLock().catch(function () {});
        }

        /** 安裝守衛並取鎖；重複呼叫無副作用。不受任何外掛開關影響 */
        function startWriterProtection() {
            installBrowserGuards();
            if (acquireAttempted) return;
            acquireWriterLock().then(function (ok) {
                // 重新整理的瞬間，舊頁的鎖可能還沒放完 → 補搶兩次，不必等玩家點畫面
                if (!ok && typeof setTimeout === 'function') {
                    setTimeout(retryAcquireAtTitle, 400);
                    setTimeout(retryAcquireAtTitle, 1500);
                }
            }).catch(function () {});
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
                    if (!canWriteNow().ok) return;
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
                    var gate = canWriteNow();
                    if (!gate.ok) {
                        notifyBlocked(gate);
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

            // 4. 離開頁面時釋放鎖。用 pagehide 不用 beforeunload：後者觸發了頁面也可能沒離開（玩家按取消、mailto 連結），
            //    放掉鎖卻還在玩，之後就再也存不了檔。
            window.addEventListener('pagehide', function () {
                releaseWriterLock();
            });
            window.addEventListener('pageshow', function (ev) {
                if (ev && ev.persisted) acquireWriterLock().catch(function () {});
            });
            window.addEventListener('focus', retryAcquireAtTitle);
            if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
                document.addEventListener('visibilitychange', function () {
                    if (document.visibilityState === 'visible') retryAcquireAtTitle();
                });
                document.addEventListener('pointerdown', retryAcquireAtTitle, true);
            }

            // 5. 唯讀提醒條
            subscribe(function (evt) {
                if (/^writer_(acquired|denied|lost|stale)$/.test(evt.type)) refreshReadOnlyBanner();
            });
            refreshReadOnlyBanner();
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
                staleReadOnly: state.staleReadOnly,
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
            canWriteNow: canWriteNow,
            isStaleAfterReadOnly: isStaleAfterReadOnly,
            isAcquirePending: isAcquirePending,
            whenAcquireSettled: whenAcquireSettled,
            startWriterProtection: startWriterProtection,
            BLOCK_MESSAGES: BLOCK_MESSAGES,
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
