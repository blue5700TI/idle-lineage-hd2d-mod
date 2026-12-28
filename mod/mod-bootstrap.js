/**
 * mod/mod-bootstrap.js — 私人雙模式 RPG 擴充層啟動入口
 *
 * - 遵守 AFK_TOGGLES 開關逃生門契約（可一鍵關閉回純原版放置）
 * - 初始化單一寫入鎖與安全守衛（在開關判斷之前：存檔保護不可被這支的開關關掉）
 * - 提供精簡的浮動入口列：「⚔️ 2D 斜角 RPG」、「💾 快照保險箱」、「📊 儲存診斷」
 */
(function (root) {
    'use strict';

    // 雙分頁存檔保護：所有裝置、所有開關狀態都要成立，必須最先跑
    try {
        if (root.MOD_RUNTIME) root.MOD_RUNTIME.startWriterProtection();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-bootstrap] writer lock error:', e);
    }

    // 註冊至既有 AFK_TOGGLES 面板（群組：遊戲玩法）
    try {
        if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
            root.AFK_TOGGLES.register({
                id: 'mod_private_hub',
                name: '私人雙模式 RPG 與安全工具列',
                desc: '開啟 2D 斜角 RPG、工作台與存檔備份保險箱',
                group: '遊戲玩法',
                def: true
            });
        }

        if (root.AFK_TOGGLES && !root.AFK_TOGGLES.enabled('mod_private_hub')) {
            return;
        }

        // 預設關閉原版 BGM 與音效（避免開頁即發出聲響；玩家仍可隨時從設定或 RPG 右上角手動開啟）
        try {
            if (typeof localStorage !== 'undefined' && !localStorage.getItem('mod_audio_default_muted_v1')) {
                localStorage.setItem('mod_audio_default_muted_v1', '1');
                localStorage.setItem('fb5_sfx', JSON.stringify({ on: false, vol: 50 }));
                localStorage.setItem('fb5_bgm', JSON.stringify({ on: false, vol: 35 }));
            }
            if (typeof _sfxCfg !== 'undefined' && _sfxCfg && localStorage.getItem('fb5_sfx')) {
                var sc = JSON.parse(localStorage.getItem('fb5_sfx'));
                if (sc && sc.on === false) _sfxCfg.on = false;
            }
            if (typeof _bgmCfg !== 'undefined' && _bgmCfg && localStorage.getItem('fb5_bgm')) {
                var bc = JSON.parse(localStorage.getItem('fb5_bgm'));
                if (bc && bc.on === false) {
                    _bgmCfg.on = false;
                    if (typeof _bgmStopAll === 'function') _bgmStopAll();
                }
            }
        } catch (e) {}

        var SNAPSHOT_ERR_MAP = {
            sandbox_active: '請先退出魔改沙盒再進行存檔備份或還原',
            not_found: '找不到指定的存檔備份',
            checksum_mismatch: '備份資料驗證未通過，已保留目前進度'
        };
        function snapshotErrText(r, fallback) {
            return (r && (r.message || SNAPSHOT_ERR_MAP[r.reason])) || fallback;
        }
        // createSnapshot 失敗會拋例外（空間不足、逾時）→ 統一轉成結果物件，畫面才看得到失敗
        async function tryCreateSnapshot(label, opts) {
            try { return await root.MOD_SNAPSHOTS.createSnapshot(label, opts); }
            catch (e) { return { ok: false, reason: String(e && e.message || e) }; }
        }

        function isSandboxRunning() {
            return !!(root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function' && root.MOD_SANDBOX_RULES.isActive());
        }

        function openVaultModal() {
            var existing = document.getElementById('mod-vault-modal');
            if (existing) existing.remove();

            var sbOn = isSandboxRunning();
            var ov = document.createElement('div');
            ov.id = 'mod-vault-modal';
            ov.style.cssText = 'position:fixed;top:var(--orig-bar-h,0px);left:0;right:0;bottom:var(--m-nav-h,0px);z-index:180000;background:rgba(2,6,23,0.78);display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';
            ov.innerHTML = [
                '<div style="background:#0f172a;border:1px solid #334155;border-radius:12px;width:min(680px,96vw);max-height:85vh;display:flex;flex-direction:column;color:#e2e8f0;box-shadow:0 16px 40px rgba(0,0,0,0.7)">',
                '  <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid #1e293b">',
                '    <strong style="font-size:15px;color:#38bdf8">💾 存檔保險箱與空間診斷</strong>',
                '    <button id="mod-vault-close" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:6px;padding:4px 10px;cursor:pointer">關閉</button>',
                '  </div>',
                '  <div style="padding:12px 16px;display:flex;gap:8px;flex-wrap:wrap;border-bottom:1px solid #1e293b">',
                '    <button id="mod-snap-now" ' + (sbOn ? 'disabled title="請先退出魔改沙盒再操作" ' : '') + 'style="background:#0284c7;color:#fff;border:none;border-radius:6px;padding:6px 12px;cursor:' + (sbOn ? 'not-allowed' : 'pointer') + ';font-weight:600;opacity:' + (sbOn ? '0.45' : '1') + '">+ 建立新備份</button>',
                '    <button id="mod-snap-pin" ' + (sbOn ? 'disabled title="請先退出魔改沙盒再操作" ' : '') + 'style="background:#0f766e;color:#fff;border:none;border-radius:6px;padding:6px 12px;cursor:' + (sbOn ? 'not-allowed' : 'pointer') + ';font-weight:600;opacity:' + (sbOn ? '0.45' : '1') + '">📌 建立永久鎖定備份</button>',
                '    <button id="mod-diag-refresh" style="background:#334155;color:#f8fafc;border:1px solid #475569;border-radius:6px;padding:6px 12px;cursor:pointer">📊 重新量測儲存</button>',
                '  </div>',
                '  <div id="mod-vault-status" style="padding:8px 16px;font-size:12px;color:#93c5fd;background:#0b1220"></div>',
                '  <div id="mod-vault-body" style="padding:12px 16px;overflow:auto;flex:1;font-size:12px">載入中...</div>',
                '</div>'
            ].join('');

            document.body.appendChild(ov);
            var statusEl = ov.querySelector('#mod-vault-status');
            var bodyEl = ov.querySelector('#mod-vault-body');

            async function render() {
                var diag = root.MOD_DIAG ? root.MOD_DIAG.collectReport() : null;
                var rt = diag && diag.runtime;
                var lsPct = root.MOD_ASSISTANT && typeof root.MOD_ASSISTANT.estimateLocalStoragePct === 'function' ? root.MOD_ASSISTANT.estimateLocalStoragePct() : null;
                var sandboxNow = isSandboxRunning();
                if (sandboxNow) {
                    statusEl.textContent = '目前處於魔改沙盒模式，請先退出沙盒再建立或還原存檔備份。';
                    statusEl.style.color = '#fbbf24';
                } else {
                    statusEl.style.color = '#93c5fd';
                    statusEl.textContent = [
                        '目前模式：' + (rt && rt.mode === 'RPG' ? '2D 斜角 RPG' : '經典放置'),
                        '讀寫權限：' + (rt && rt.isWriter ? '主控視窗寫入中' : '唯讀（其他分頁保護中）'),
                        '空間使用率：' + (lsPct != null ? (lsPct + '%') : '正常')
                    ].join(' ｜ ');
                }

                if (!root.MOD_SNAPSHOTS) {
                    bodyEl.textContent = '備份功能尚未就緒，請重新整理頁面再試。';
                    return;
                }
                try {
                    var list = await root.MOD_SNAPSHOTS.listSnapshots();
                    if (!list.length) {
                        bodyEl.innerHTML = '<div style="color:#94a3b8;padding:12px 0">目前尚無存檔備份，點擊上方按鈕即可建立第一份獨立備份。</div>';
                        return;
                    }
                    bodyEl.innerHTML = list.map(function (s) {
                        var t = new Date(s.createdAt).toLocaleString();
                        return [
                            '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border:1px solid #1e293b;border-radius:8px;margin-bottom:6px;background:#0b1220">',
                            '  <div>',
                            '    <div><strong>' + (s.locked ? '📌 ' : '') + escHtml(s.label) + '</strong></div>',
                            '    <div style="color:#94a3b8;font-size:11px">' + escHtml(t) + '｜' + escHtml(s.roleName) + (s.roleLv ? ' Lv.' + s.roleLv : '') + '</div>',
                            '  </div>',
                            '  <div style="display:flex;gap:6px">',
                            '    <button data-act="restore" data-id="' + escHtml(s.id) + '" ' + (sandboxNow ? 'disabled title="請先退出魔改沙盒再操作" ' : '') + 'style="background:#b45309;color:#fff;border:none;border-radius:5px;padding:4px 8px;cursor:' + (sandboxNow ? 'not-allowed' : 'pointer') + ';font-size:11px;opacity:' + (sandboxNow ? '0.45' : '1') + '">還原</button>',
                            '    <button data-act="del" data-id="' + escHtml(s.id) + '" ' + (sandboxNow ? 'disabled title="請先退出魔改沙盒再操作" ' : '') + 'style="background:#334155;color:#f87171;border:none;border-radius:5px;padding:4px 8px;cursor:' + (sandboxNow ? 'not-allowed' : 'pointer') + ';font-size:11px;opacity:' + (sandboxNow ? '0.45' : '1') + '">刪除</button>',
                            '  </div>',
                            '</div>'
                        ].join('');
                    }).join('');
                } catch (err) {
                    if (typeof console !== 'undefined' && console.warn) console.warn('[mod-bootstrap] snapshots read error:', err);
                    bodyEl.innerHTML = '<div style="color:#fca5a5">無法讀取存檔備份，請確認瀏覽器未封鎖站台儲存空間。</div>';
                }
            }

            ov.querySelector('#mod-vault-close').addEventListener('click', function () { ov.remove(); });
            ov.querySelector('#mod-snap-now').addEventListener('click', async function () {
                if (isSandboxRunning()) {
                    statusEl.textContent = SNAPSHOT_ERR_MAP.sandbox_active;
                    statusEl.style.color = '#fbbf24';
                    return;
                }
                var failText = '';
                var r = await tryCreateSnapshot('手動備份');
                if (r && !r.ok) {
                    if (typeof console !== 'undefined' && console.warn) console.warn('[mod-bootstrap] createSnapshot failed:', r.reason);
                    failText = snapshotErrText(r, '建立備份失敗，請清出瀏覽器儲存空間後再試');
                }
                await render();
                if (failText) {   // render 會重寫狀態列，錯誤要在它之後顯示
                    statusEl.textContent = failText;
                    statusEl.style.color = '#fca5a5';
                }
            });
            ov.querySelector('#mod-snap-pin').addEventListener('click', async function () {
                if (isSandboxRunning()) {
                    statusEl.textContent = SNAPSHOT_ERR_MAP.sandbox_active;
                    statusEl.style.color = '#fbbf24';
                    return;
                }
                var failText = '';
                var r = await tryCreateSnapshot('重要里程碑備份', { locked: true });
                if (r && !r.ok) {
                    if (typeof console !== 'undefined' && console.warn) console.warn('[mod-bootstrap] createSnapshot failed:', r.reason);
                    failText = snapshotErrText(r, '建立備份失敗，請清出瀏覽器儲存空間後再試');
                }
                await render();
                if (failText) {   // render 會重寫狀態列，錯誤要在它之後顯示
                    statusEl.textContent = failText;
                    statusEl.style.color = '#fca5a5';
                }
            });
            ov.querySelector('#mod-diag-refresh').addEventListener('click', render);
            bodyEl.addEventListener('click', async function (ev) {
                var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-act]') : null;
                if (!btn) return;
                var id = btn.getAttribute('data-id');
                var act = btn.getAttribute('data-act');
                if (act === 'del') {
                    if (isSandboxRunning()) {
                        statusEl.textContent = SNAPSHOT_ERR_MAP.sandbox_active;
                        statusEl.style.color = '#fbbf24';
                        return;
                    }
                    await root.MOD_SNAPSHOTS.deleteSnapshot(id);
                    await render();
                } else if (act === 'restore') {
                    if (isSandboxRunning()) {
                        statusEl.textContent = SNAPSHOT_ERR_MAP.sandbox_active;
                        statusEl.style.color = '#fbbf24';
                        return;
                    }
                    var ok = typeof confirm === 'function' ? confirm('還原此備份前會自動備份目前進度，並重新整理頁面。確定還原？') : true;
                    if (!ok) return;
                    var res;
                    try { res = await root.MOD_SNAPSHOTS.restoreSnapshot(id); }
                    catch (e) { res = { ok: false, reason: String(e && e.message || e) }; }
                    if (res && res.ok) location.reload();
                    else {
                        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-bootstrap] restoreSnapshot failed:', res && res.reason);
                        statusEl.textContent = snapshotErrText(res, '還原失敗，請稍後再試');
                        statusEl.style.color = '#fca5a5';
                    }
                }
            });
            render();
        }

        function escHtml(s) {
            return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
                return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
            });
        }

        async function openConsoleModal() {
            var existing = document.getElementById('mod-console-modal');
            if (existing) existing.remove();

            var ov = document.createElement('div');
            ov.id = 'mod-console-modal';
            ov.style.cssText = 'position:fixed;top:var(--orig-bar-h,0px);left:0;right:0;bottom:var(--m-nav-h,0px);z-index:170000;background:rgba(2,6,23,0.8);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;font-family:system-ui,-apple-system,"Microsoft JhengHei",sans-serif;';
            ov.innerHTML = [
                '<div style="background:#0f172a;border:1px solid #475569;border-radius:14px;width:min(720px,96vw);max-height:calc(100% - 8px);display:flex;flex-direction:column;color:#f1f5f9;box-shadow:0 20px 50px rgba(0,0,0,0.8);overflow:hidden;box-sizing:border-box">',
                '  <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid #1e293b;background:#0b1220">',
                '    <strong style="font-size:15px;color:#fde68a">🎛️ 魔改總控台</strong>',
                '    <button id="mod-console-close" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:6px;padding:4px 10px;cursor:pointer;font-size:12px">關閉</button>',
                '  </div>',
                '  <div id="mod-console-status" style="padding:8px 16px;font-size:12px;color:#e6d5b2;background:#1a1612;border-bottom:1px solid #4a3b28"></div>',
                '  <div id="mod-console-body" style="padding:12px 16px;overflow:auto;flex:1;display:flex;flex-direction:column;gap:12px">載入中...</div>',
                '  <div style="padding:10px 16px;border-top:1px solid #4a3b28;background:#1a1612;display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">',
                '    <button id="mod-console-vault" style="background:linear-gradient(180deg,#543e21,#2b1e0f);color:#fff2cf;border:1px solid #b59254;border-radius:2px;padding:6px 12px;cursor:pointer;font-size:12px;font-weight:700">💾 存檔保險箱</button>',
                '    <button id="mod-console-diag" style="background:linear-gradient(180deg,#332d28,#1c1917);color:#ebe0c8;border:1px solid #75634b;border-radius:2px;padding:6px 12px;cursor:pointer;font-size:12px">📊 空間診斷</button>',
                '  </div>',
                '</div>'
            ].join('');
            document.body.appendChild(ov);

            var statusEl = ov.querySelector('#mod-console-status');
            var bodyEl = ov.querySelector('#mod-console-body');

            ov.querySelector('#mod-console-close').addEventListener('click', function () { ov.remove(); });
            ov.addEventListener('click', function (ev) { if (ev.target === ov) ov.remove(); });
            ov.querySelector('#mod-console-vault').addEventListener('click', function () { ov.remove(); openVaultModal(); });
            ov.querySelector('#mod-console-diag').addEventListener('click', function () { ov.remove(); openVaultModal(); });

            var sbActive = isSandboxRunning();
            var diag = root.MOD_DIAG ? root.MOD_DIAG.collectReport() : null;
            var rt = diag && diag.runtime;
            var lsPct = root.MOD_ASSISTANT ? root.MOD_ASSISTANT.estimateLocalStoragePct() : 0;

            statusEl.innerHTML = [
                '<span style="display:inline-block;padding:1px 7px;border-radius:5px;font-weight:700;margin-right:6px;background:' + (sbActive ? '#581c87' : '#0f766e') + ';color:#fff">' + (sbActive ? '🧪 獨立沙盒模式' : '🛡️ 正式放置模式') + '</span>',
                '讀寫權限：' + (rt && rt.isWriter ? '主控視窗寫入中' : '唯讀（其他分頁保護中）') + ' ｜ ',
                '空間使用率：' + lsPct + '%'
            ].join('');

            var adviceList = [];
            if (root.MOD_ASSISTANT && typeof root.MOD_ASSISTANT.getLiveAdvice === 'function') {
                try { adviceList = await root.MOD_ASSISTANT.getLiveAdvice(); } catch (e) {}
            }
            var topAdvice = adviceList.slice(0, 5);
            var adviceHtml = topAdvice.length ? topAdvice.map(function (a) {
                var col = a.level === 'high' ? '#c95346' : (a.level === 'medium' ? '#d4a24a' : '#a88c5c');
                return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border:1px solid #4a3b28;border-left:3px solid ' + col + ';border-radius:2px;background:#1a1714">'
                    + '<div><div style="font-size:12px;font-weight:700;color:#f2e5ca">' + escHtml(a.title) + '</div><div style="font-size:11px;color:#b8aa90;margin-top:2px">' + escHtml(a.detail) + '</div></div>'
                    + '<button data-assist-go="' + escHtml(a.actionTarget) + '" style="background:linear-gradient(180deg,#543e21,#2b1e0f);color:#fff2cf;border:1px solid #b59254;border-radius:2px;padding:4px 9px;cursor:pointer;font-size:11px;font-weight:700;flex-shrink:0">' + escHtml(a.actionLabel) + '</button>'
                    + '</div>';
            }).join('') : '<div style="padding:10px;border-radius:8px;background:#0b1220;color:#94a3b8;font-size:12px">目前沒有急需處理的提醒事項。</div>';

            var modToggles = [];
            if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.list === 'function') {
                modToggles = root.AFK_TOGGLES.list().filter(function (t) { return t && /^mod_/.test(t.id); });
            }
            var togglesHtml = modToggles.length ? modToggles.map(function (t) {
                var on = root.AFK_TOGGLES.enabled(t.id);
                return '<label style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;border-bottom:1px solid #1e293b;cursor:pointer;font-size:12px">'
                    + '<span><strong>' + escHtml(t.name) + '</strong></span>'
                    + '<input type="checkbox" data-mod-toggle="' + escHtml(t.id) + '"' + (on ? ' checked' : '') + ' />'
                    + '</label>';
            }).join('') : '<div style="padding:8px;color:#94a3b8;font-size:12px">目前沒有可調整的外掛清單。</div>';

            bodyEl.innerHTML = [
                '<div>',
                '  <div style="font-size:12px;font-weight:700;color:#fde68a;margin-bottom:6px">💡 本地智慧建議</div>',
                '  <div style="display:flex;flex-direction:column;gap:6px">' + adviceHtml + '</div>',
                '</div>',
                '<div>',
                '  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">',
                '    <span style="font-size:12px;font-weight:700;color:#7dd3fc">🔌 功能模組開關總覽</span>',
                '    <span id="mod-console-toggle-hint" style="font-size:11px;color:#94a3b8">調整後重新整理頁面生效</span>',
                '  </div>',
                '  <div style="border:1px solid #1e293b;border-radius:8px;background:#0b1220;overflow:hidden">' + togglesHtml + '</div>',
                '</div>'
            ].join('');

            bodyEl.querySelectorAll('[data-assist-go]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var tgt = btn.getAttribute('data-assist-go');
                    ov.remove();
                    if (root.MOD_ASSISTANT) root.MOD_ASSISTANT.runAction(tgt);
                });
            });
            bodyEl.querySelectorAll('[data-mod-toggle]').forEach(function (chk) {
                chk.addEventListener('change', function () {
                    var id = chk.getAttribute('data-mod-toggle');
                    if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.set === 'function') {
                        root.AFK_TOGGLES.set(id, !!chk.checked);
                    }
                    var hint = bodyEl.querySelector('#mod-console-toggle-hint');
                    if (hint) {
                        hint.style.color = '#fbbf24';
                        hint.textContent = '已更新開關設定，重新整理後生效';
                    }
                });
            });
        }

        var warmupStarted = false;
        function triggerRpgWarmupOnce() {
            if (warmupStarted) return;
            warmupStarted = true;
            if (root.MOD_RPG && typeof root.MOD_RPG.warmup === 'function') {
                root.MOD_RPG.warmup().catch(function () {});
            }
        }

        function injectFloatingBar() {
            var integrated = !!(root.MOD_SHELL_INTEGRATE && typeof root.MOD_SHELL_INTEGRATE.isEnabled === 'function' && root.MOD_SHELL_INTEGRATE.isEnabled());
            if (integrated) return;
            if (document.getElementById('mod-private-bar')) return;
            var bar = document.createElement('div');
            bar.id = 'mod-private-bar';
            bar.style.cssText = 'position:fixed;bottom:calc(10px + var(--m-nav-h, 0px));left:10px;z-index:120000;display:flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:calc(100vw - 20px);font-family:system-ui,-apple-system,sans-serif;';
            bar.innerHTML = [
                '<button id="mod-btn-open-rpg" style="background:linear-gradient(135deg,#0284c7,#1d4ed8);color:#fff;border:1px solid #38bdf8;border-radius:8px;padding:6px 11px;cursor:pointer;font-size:12px;font-weight:700;box-shadow:0 4px 12px rgba(0,0,0,0.45)">⚔️ 2D 斜角 RPG</button>',
                '<button id="mod-btn-open-workbench" style="background:rgba(30,41,59,0.94);color:#fde68a;border:1px solid #ca8a04;border-radius:8px;padding:6px 10px;cursor:pointer;font-size:12px;font-weight:700;box-shadow:0 4px 12px rgba(0,0,0,0.45)">🧰 工作台</button>',
                '<button id="mod-btn-open-console" style="background:rgba(15,23,42,0.92);color:#e2e8f0;border:1px solid #475569;border-radius:8px;padding:6px 10px;cursor:pointer;font-size:12px;font-weight:700;box-shadow:0 4px 12px rgba(0,0,0,0.45)">🎛️ 魔改總控台</button>'
            ].join('');
            document.body.appendChild(bar);

            var openRpgBtn = bar.querySelector('#mod-btn-open-rpg');
            openRpgBtn.addEventListener('pointerenter', triggerRpgWarmupOnce, { once: true });
            openRpgBtn.addEventListener('focus', triggerRpgWarmupOnce, { once: true });
            openRpgBtn.addEventListener('click', function () {
                triggerRpgWarmupOnce();
                if (root.MOD_RPG) root.MOD_RPG.open();
            });
            bar.querySelector('#mod-btn-open-workbench').addEventListener('click', function () {
                if (root.MOD_WORKBENCH) root.MOD_WORKBENCH.open();
            });
            bar.querySelector('#mod-btn-open-console').addEventListener('click', openConsoleModal);
        }

        if (root.MOD_ANALYTICS && typeof root.MOD_ANALYTICS.installBrowserHooks === 'function') {
            root.MOD_ANALYTICS.installBrowserHooks();
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', injectFloatingBar);
        } else {
            injectFloatingBar();
        }

        // 進到遊戲主畫面才在閒置時預熱 Phaser 與 RPG 圖集：登入首頁預熱會跟首頁搶頻寬，還會同步編譯 1 MB 多的程式。
        // 還沒進遊戲就想開殿堂的人，入口按鈕懸停／聚焦／點擊時各自會先預熱。
        function idleWarmup() {
            if (typeof root.requestIdleCallback === 'function') {
                root.requestIdleCallback(triggerRpgWarmupOnce, { timeout: 8000 });
            } else {
                setTimeout(triggerRpgWarmupOnce, 6000);
            }
        }
        function scheduleRpgWarmup() {
            var saveData = typeof navigator !== 'undefined' && navigator.connection && navigator.connection.saveData;
            if (saveData) return;
            var gs = document.getElementById('game-screen');
            if (!gs || !gs.classList) return;
            if (!gs.classList.contains('hidden')) { idleWarmup(); return; }
            if (typeof MutationObserver !== 'function') return;
            var mo = new MutationObserver(function () {
                if (gs.classList.contains('hidden')) return;
                mo.disconnect();
                idleWarmup();
            });
            mo.observe(gs, { attributes: true, attributeFilter: ['class'] });
        }
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', scheduleRpgWarmup, { once: true });
        } else {
            scheduleRpgWarmup();
        }

        var hubApi = {
            openVaultModal: openVaultModal,
            openConsoleModal: openConsoleModal,
            warmup: triggerRpgWarmupOnce
        };
        if (typeof module === 'object' && module.exports) module.exports = hubApi;
        root.MOD_PRIVATE_HUB = hubApi;
    } catch (err) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-bootstrap] init error:', err);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
