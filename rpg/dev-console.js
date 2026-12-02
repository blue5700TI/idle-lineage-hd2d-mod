/**
 * rpg/dev-console.js — v0.2 DEV-01 開發者除錯控制台（非 MOD-11 玩家功能）
 *
 * 安全門檻（MOD_PLAN.md §9.2）：
 * - 僅在「localhost/127.0.0.1 開發來源」且「網址帶 ?dev=1 或連接埠為 8766」時啟用
 * - 絕不修改正式玩家存檔、不開啟任何正式作弊入口
 * - 支援：格網/碰撞/路徑/腳底錨點疊層、俯視邏輯小地圖、即時 FPS/p50/p95、傳送、20/50 怪壓測與故障注入
 */
(function (root) {
    'use strict';

    function isDevEnvironment() {
        if (typeof window === 'undefined' || !window.location) return false;
        var host = window.location.hostname;
        var port = String(window.location.port || '');
        var search = window.location.search || '';
        var isLocal = host === '127.0.0.1' || host === 'localhost';
        var hasDevFlag = /[?&]dev=1(?:&|$)/.test(search) || port === '8766';
        return isLocal && hasDevFlag;
    }

    function createDevConsole(controller) {
        if (!isDevEnvironment()) return null;

        var flags = {
            showGrid: false,
            showCollision: false,
            showPath: false,
            showAnchors: false,
            showTopDown: false
        };

        var panel = document.createElement('div');
        panel.id = 'mod-dev-console';
        panel.style.cssText = [
            'position:fixed', 'right:10px', 'bottom:86px', 'z-index:200050',
            'width:auto', 'max-height:80vh', 'overflow:auto',
            'background:rgba(10,14,24,0.88)', 'border:1px solid #38bdf8',
            'border-radius:10px', 'padding:6px 10px', 'color:#e2e8f0',
            'font:12px/1.45 ui-monospace,Consolas,monospace',
            'box-shadow:0 8px 28px rgba(0,0,0,0.65)', 'backdrop-filter:blur(6px)'
        ].join(';');

        panel.innerHTML = [
            '<div id="dev-header" style="display:flex;justify-content:space-between;align-items:center;gap:8px">',
            '  <strong style="color:#38bdf8;white-space:nowrap">🛠 DEV-01</strong>',
            '  <button id="dev-collapse-btn" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:4px;padding:1px 6px;cursor:pointer;white-space:nowrap">展開</button>',
            '</div>',
            '<div id="dev-body" style="display:none;margin-top:6px;border-top:1px solid #1e293b;padding-top:6px">',
            '  <div id="dev-telemetry" style="background:#0f172a;padding:6px 8px;border-radius:6px;margin-bottom:8px;white-space:pre-line;color:#93c5fd">初始化中...</div>',
            '  <div style="margin-bottom:8px;display:grid;grid-template-columns:1fr 1fr;gap:4px">',
            '    <label><input type="checkbox" id="dev-chk-grid"> 菱形格網</label>',
            '    <label><input type="checkbox" id="dev-chk-col"> 碰撞阻擋</label>',
            '    <label><input type="checkbox" id="dev-chk-path"> A* 路徑</label>',
            '    <label><input type="checkbox" id="dev-chk-anc"> 腳底錨點</label>',
            '    <label style="grid-column:span 2"><input type="checkbox" id="dev-chk-top"> 俯視邏輯小地圖（除錯用）</label>',
            '  </div>',
            '  <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px">',
            '    <button id="dev-btn-tp" class="dev-act-btn">傳回村口</button>',
            '    <button id="dev-btn-m20" class="dev-act-btn">基準 20 怪</button>',
            '    <button id="dev-btn-m50" class="dev-act-btn">壓測 50 怪</button>',
            '    <button id="dev-btn-fault" class="dev-act-btn">故障注入測試</button>',
            '  </div>',
            '  <canvas id="dev-topdown-canvas" width="200" height="200" style="display:none;width:200px;height:200px;margin:4px auto;border:1px solid #334155;border-radius:4px;background:#020617"></canvas>',
            '  <div id="dev-runtime-info" style="font-size:11px;color:#94a3b8;border-top:1px solid #1e293b;padding-top:6px;white-space:pre-line"></div>',
            '</div>'
        ].join('');

        // 按鈕統一樣式
        var styleTag = document.createElement('style');
        styleTag.textContent = '#mod-dev-console .dev-act-btn{background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:5px;padding:3px 7px;cursor:pointer;font-size:11px}#mod-dev-console .dev-act-btn:hover{background:#334155;border-color:#38bdf8}';
        panel.appendChild(styleTag);
        document.body.appendChild(panel);

        var bodyEl = panel.querySelector('#dev-body');
        var telEl = panel.querySelector('#dev-telemetry');
        var rtEl = panel.querySelector('#dev-runtime-info');
        var topCanvas = panel.querySelector('#dev-topdown-canvas');
        var topCtx = topCanvas.getContext('2d');

        function syncFlags() {
            flags.showGrid = panel.querySelector('#dev-chk-grid').checked;
            flags.showCollision = panel.querySelector('#dev-chk-col').checked;
            flags.showPath = panel.querySelector('#dev-chk-path').checked;
            flags.showAnchors = panel.querySelector('#dev-chk-anc').checked;
            flags.showTopDown = panel.querySelector('#dev-chk-top').checked;
            topCanvas.style.display = flags.showTopDown ? 'block' : 'none';
            if (controller && controller.onDebugFlagsChange) controller.onDebugFlagsChange(Object.assign({}, flags));
        }

        ['#dev-chk-grid', '#dev-chk-col', '#dev-chk-path', '#dev-chk-anc', '#dev-chk-top'].forEach(function (sel) {
            panel.querySelector(sel).addEventListener('change', syncFlags);
        });

        panel.querySelector('#dev-collapse-btn').addEventListener('click', function () {
            var hidden = bodyEl.style.display === 'none';
            bodyEl.style.display = hidden ? '' : 'none';
            panel.style.width = hidden ? '310px' : 'auto';
            panel.style.padding = hidden ? '10px 12px' : '6px 10px';
            this.textContent = hidden ? '收合' : '展開';
            this.blur();
        });

        panel.querySelector('#dev-btn-tp').addEventListener('click', function () {
            if (controller && controller.teleportToSpawn) controller.teleportToSpawn();
        });
        panel.querySelector('#dev-btn-m20').addEventListener('click', function () {
            if (controller && controller.setMobCount) controller.setMobCount(20);
        });
        panel.querySelector('#dev-btn-m50').addEventListener('click', function () {
            if (controller && controller.setMobCount) controller.setMobCount(50);
        });
        panel.querySelector('#dev-btn-fault').addEventListener('click', async function () {
            if (!root.MOD_RUNTIME) return;
            root.MOD_RUNTIME.setFaultMode('throw_on_enter');
            var res = await root.MOD_RUNTIME.switchMode('IDLE');
            root.MOD_RUNTIME.setFaultMode(null);
            rtEl.textContent = '故障注入結果: ok=' + res.ok + ' | 回復模式=' + res.mode + ' (' + (res.reason || '') + ')';
        });

        function drawTopDown(snap) {
            if (!flags.showTopDown || !snap || !snap.map) return;
            var m = snap.map;
            var cell = topCanvas.width / m.width;
            topCtx.clearRect(0, 0, topCanvas.width, topCanvas.height);
            for (var u = 0; u < m.width; u++) {
                for (var v = 0; v < m.height; v++) {
                    var g = m.getGround(u, v);
                    var b = !m.isWalkable(u, v);
                    topCtx.fillStyle = b ? (g === 3 ? '#0369a1' : '#334155') : (g === 2 ? '#14532d' : (g === 1 ? '#78716c' : '#1e293b'));
                    topCtx.fillRect(u * cell, v * cell, cell, cell);
                }
            }
            if (snap.path && snap.path.length) {
                topCtx.fillStyle = '#facc15';
                snap.path.forEach(function (p) {
                    topCtx.fillRect(p.u * cell + 1, p.v * cell + 1, Math.max(2, cell - 2), Math.max(2, cell - 2));
                });
            }
            if (snap.mobs) {
                topCtx.fillStyle = '#f87171';
                snap.mobs.forEach(function (mb) {
                    topCtx.fillRect(mb.u * cell - 1, mb.v * cell - 1, 3, 3);
                });
            }
            if (snap.player) {
                topCtx.fillStyle = '#38bdf8';
                topCtx.fillRect(snap.player.u * cell - 2, snap.player.v * cell - 2, 5, 5);
            }
        }

        function update(snap) {
            if (!snap) return;
            var perf = snap.perf || {};
            var p = snap.player || { u: 0, v: 0, dir8: 5 };
            var dirName = (root.MOD_ISO && root.MOD_ISO.DIR_NAMES) ? root.MOD_ISO.DIR_NAMES[p.dir8] : p.dir8;
            telEl.textContent = [
                'FPS: ' + (perf.fps || 0) + ' | p50: ' + (perf.p50 || 0) + 'ms | p95: ' + (perf.p95 || 0) + 'ms',
                '座標: (' + p.u.toFixed(2) + ', ' + p.v.toFixed(2) + ') 朝向: ' + dirName + ' (d' + p.dir8 + ')',
                '縮放: ' + (snap.zoom || 1).toFixed(2) + 'x | 怪物: ' + (snap.mobs ? snap.mobs.length : 0) + ' | 路徑剩餘: ' + (snap.path ? snap.path.length : 0)
            ].join('\n');

            if (root.MOD_RUNTIME) {
                var rt = root.MOD_RUNTIME.getStatus();
                rtEl.textContent = [
                    'Mode: ' + rt.mode + ' | Writer: ' + (rt.isWriter ? 'YES' : 'NO') + ' | Epoch: ' + rt.writeEpoch,
                    'Viewport: ' + window.innerWidth + 'x' + window.innerHeight + ' DPR=' + (window.devicePixelRatio || 1)
                ].join('\n');
            }
            drawTopDown(snap);
        }

        function setFlags(next) {
            if (typeof next.showGrid === 'boolean') panel.querySelector('#dev-chk-grid').checked = next.showGrid;
            if (typeof next.showCollision === 'boolean') panel.querySelector('#dev-chk-col').checked = next.showCollision;
            if (typeof next.showPath === 'boolean') panel.querySelector('#dev-chk-path').checked = next.showPath;
            if (typeof next.showAnchors === 'boolean') panel.querySelector('#dev-chk-anc').checked = next.showAnchors;
            if (typeof next.showTopDown === 'boolean') panel.querySelector('#dev-chk-top').checked = next.showTopDown;
            syncFlags();
        }

        function destroy() {
            if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
        }

        return {
            flags: flags,
            setFlags: setFlags,
            update: update,
            destroy: destroy
        };
    }

    root.MOD_DEV_CONSOLE = {
        isDevEnvironment: isDevEnvironment,
        create: createDevConsole
    };
})(typeof globalThis !== 'undefined' ? globalThis : window);
