/**
 * mod/mod-comfort-ux.js — v1.8.0 (MOD-04 舒適版 UX 精選)
 *
 * 兩項無侵入增強外掛，各自註冊獨立 AFK_TOGGLES 開關：
 *   1. mod_stat_breakdown：滑鼠懸停／點擊能力數值列，浮現來源拆解提示（基礎/裝備/Buff/其他）
 *   2. mod_col_resize：桌機版（>=1024px）三欄拖曳自訂寬度（雙擊回復預設 340/380px，偏好 <40 bytes）
 *
 * 絕不修改上游核心 DOM 結構，關閉開關立即退回原版行為。
 */
(function (root) {
    'use strict';

    if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
        root.AFK_TOGGLES.register({
            id: 'mod_stat_breakdown',
            name: '能力來源懸停提示',
            group: '遊戲介面',
            def: true,
            desc: '滑鼠移到能力面板數值時顯示「基礎／裝備／增益」加成明細'
        });
        root.AFK_TOGGLES.register({
            id: 'mod_col_resize',
            name: '桌面三欄寬度拖曳',
            group: '遊戲介面',
            def: true,
            desc: '桌機畫面可左右拖曳調整角色／地圖／背包三欄寬度（雙擊分隔條重設）'
        });
    }

    function isStatOn() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled('mod_stat_breakdown');
    }
    function isResizeOn() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled('mod_col_resize');
    }

    var STAT_META = {
        str: { label: '力量 STR' },
        dex: { label: '敏捷 DEX' },
        con: { label: '體質 CON' },
        int: { label: '智力 INT' },
        wis: { label: '精神 WIS' },
        cha: { label: '魅力 CHA' },
        ac: { label: '防禦力 AC' },
        mr: { label: '魔法防禦 MR' },
        dr: { label: '傷害減免 DR' },
        er: { label: '迴避率 ER' },
        meleeDmg: { label: '近距離傷害' },
        meleeHit: { label: '近距離命中' },
        rangedDmg: { label: '遠距離傷害' },
        rangedHit: { label: '遠距離命中' },
        magicDmg: { label: '魔法傷害' },
        magicHit: { label: '魔法命中' }
    };

    var DT_ID_TO_KEY = {
        'dt-mdmg': 'meleeDmg',
        'dt-mhit': 'meleeHit',
        'dt-rdmg': 'rangedDmg',
        'dt-rhit': 'rangedHit',
        'dt-mgdmg': 'magicDmg',
        'dt-mhit-mag': 'magicHit',
        'dt-er': 'er',
        'dt-dr': 'dr',
        'dt-mr': 'mr',
        'st-ac': 'ac',
        'st-mr': 'mr',
        'dt-str': 'str',
        'dt-dex': 'dex',
        'dt-con': 'con',
        'dt-int': 'int',
        'dt-wis': 'wis',
        'dt-cha': 'cha'
    };

    function findStatKeyFromTarget(target) {
        if (!target || !target.closest) return null;
        var el = target.closest('[id]');
        if (el && DT_ID_TO_KEY[el.id]) return { key: DT_ID_TO_KEY[el.id], anchor: el };
        var row = target.closest('#tab-stats .ability-detail-column > div, #status-panel .status-stat');
        if (row) {
            var strong = row.querySelector('[id]');
            if (strong && DT_ID_TO_KEY[strong.id]) return { key: DT_ID_TO_KEY[strong.id], anchor: row };
        }
        var prim = target.closest('#tab-stats .ability-primary-control');
        if (prim) {
            var sp = prim.querySelector('span[id]');
            if (sp && DT_ID_TO_KEY[sp.id]) return { key: DT_ID_TO_KEY[sp.id], anchor: prim };
        }
        return null;
    }

    function escHtml(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function fmtDelta(v, isAc) {
        if (v === 0) return '0';
        if (isAc) return v < 0 ? String(v) : ('+' + v);
        return v > 0 ? ('+' + v) : String(v);
    }

    // ── 1. 能力值來源懸停提示 ──────────────────────────────────────────────
    function installStatBreakdown() {
        var tip = null;
        var statCache = { map: null, playerRef: null, at: 0 };
        function ensureTip() {
            if (tip && tip.parentNode) return tip;
            tip = document.createElement('div');
            tip.id = 'mod-stat-tip';
            tip.style.cssText = [
                'display:none',
                'position:fixed',
                'z-index:175000',
                'pointer-events:none',
                'min-width:210px',
                'max-width:290px',
                'background:rgba(10,15,28,0.96)',
                'border:1px solid #ca8a04',
                'border-radius:10px',
                'padding:9px 11px',
                'color:#e2e8f0',
                'font:12px/1.45 system-ui,-apple-system,"Microsoft JhengHei",sans-serif',
                'box-shadow:0 12px 30px rgba(0,0,0,0.72)'
            ].join(';');
            document.body.appendChild(tip);
            return tip;
        }

        function hideTip() {
            if (tip) tip.style.display = 'none';
        }

        function showTip(statKey, anchorEl) {
            if (!isStatOn() || !root.MOD_BAG_CORE || typeof player === 'undefined' || !player || !player.cls) {
                hideTip();
                return;
            }
            var now = Date.now();
            var map = null;
            if (statCache.map && statCache.playerRef === player && (now - statCache.at) < 250) {
                map = statCache.map;
            } else {
                var dbObj = typeof DB !== 'undefined' ? DB : {};
                map = root.MOD_BAG_CORE.computeStatBreakdown(player, dbObj);
                statCache = { map: map, playerRef: player, at: now };
            }
            var info = map && map[statKey];
            if (!info) { hideTip(); return; }

            var isAc = statKey === 'ac';
            var meta = STAT_META[statKey] || { label: statKey };
            var rowsHtml = [
                '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #334155;padding-bottom:4px;margin-bottom:5px">'
                + '<strong style="color:#fde047">' + escHtml(meta.label) + '</strong>'
                + '<span style="font-weight:700;color:#7dd3fc">' + escHtml(info.total) + '</span>'
                + '</div>',
                '<div style="display:grid;gap:2px;font-size:11px">'
                + '<div style="display:flex;justify-content:space-between"><span style="color:#94a3b8">基礎／配點</span><span>' + escHtml(info.base) + '</span></div>'
                + '<div style="display:flex;justify-content:space-between"><span style="color:#86efac">裝備／遺物</span><span>' + escHtml(fmtDelta(info.equip, isAc)) + '</span></div>'
                + '<div style="display:flex;justify-content:space-between"><span style="color:#93c5fd">技能／藥水</span><span>' + escHtml(fmtDelta(info.buff, isAc)) + '</span></div>'
                + (info.other !== 0 ? '<div style="display:flex;justify-content:space-between"><span style="color:#c4b5fd">精通／變身／圖鑑</span><span>' + escHtml(fmtDelta(info.other, isAc)) + '</span></div>' : '')
                + '</div>'
            ];

            if (info.topEquip && info.topEquip.length) {
                rowsHtml.push('<div style="margin-top:5px;padding-top:4px;border-top:1px dashed #334155;font-size:10.5px;color:#cbd5e1">'
                    + info.topEquip.map(function (it) {
                        return '<div style="display:flex;justify-content:space-between;gap:8px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escHtml(it.name) + '</span><span style="color:#86efac">' + escHtml(fmtDelta(it.val, isAc)) + '</span></div>';
                    }).join('')
                    + '</div>');
            }

            if (info.topBuff && info.topBuff.length) {
                rowsHtml.push('<div style="margin-top:4px;font-size:10.5px;color:#93c5fd">'
                    + info.topBuff.map(function (bf) {
                        return '<div style="display:flex;justify-content:space-between;gap:8px"><span>' + escHtml(bf.name) + '</span><span>' + escHtml(fmtDelta(bf.val, isAc)) + '</span></div>';
                    }).join('')
                    + '</div>');
            }

            var box = ensureTip();
            box.innerHTML = rowsHtml.join('');
            box.style.display = 'block';

            var rect = anchorEl.getBoundingClientRect();
            var bw = box.offsetWidth || 240;
            var bh = box.offsetHeight || 140;
            var csRoot = (typeof getComputedStyle === 'function' && document.documentElement) ? getComputedStyle(document.documentElement) : null;
            var topSafe = (csRoot ? (parseFloat(csRoot.getPropertyValue('--orig-bar-h')) || 0) : 0) + 8;
            var botSafe = (csRoot ? (parseFloat(csRoot.getPropertyValue('--m-nav-h')) || 0) : 0) + 8;
            var left = rect.left - bw - 10;
            if (left < 8) left = Math.min(window.innerWidth - bw - 8, rect.right + 10);
            var top = Math.max(topSafe, Math.min(window.innerHeight - bh - botSafe, rect.top));
            box.style.left = Math.round(left) + 'px';
            box.style.top = Math.round(top) + 'px';
        }

        document.addEventListener('mouseover', function (ev) {
            if (!isStatOn()) { hideTip(); return; }
            var found = findStatKeyFromTarget(ev.target);
            if (found) showTip(found.key, found.anchor);
        });
        document.addEventListener('mouseout', function (ev) {
            if (!ev.relatedTarget || !findStatKeyFromTarget(ev.relatedTarget)) hideTip();
        });
        document.addEventListener('click', function (ev) {
            if (!isStatOn()) { hideTip(); return; }
            var found = findStatKeyFromTarget(ev.target);
            if (found) showTip(found.key, found.anchor);
            else hideTip();
        });
    }

    // ── 2. 桌面三欄寬度拖曳 ─────────────────────────────────────────────────
    var COL_PREF_KEY = 'mod_col_widths_v1';
    var DEFAULT_LEFT_W = 340;
    var DEFAULT_RIGHT_W = 380;

    function loadColPrefs() {
        try {
            var raw = localStorage.getItem(COL_PREF_KEY);
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            if (parsed && Number.isFinite(parsed.left) && Number.isFinite(parsed.right)) return parsed;
        } catch (e) {}
        return null;
    }

    function saveColPrefs(leftW, rightW) {
        try {
            localStorage.setItem(COL_PREF_KEY, JSON.stringify({ left: Math.round(leftW), right: Math.round(rightW) }));
        } catch (e) {}
    }

    function isDesktopThreeCol() {
        return isResizeOn() && window.innerWidth >= 1024 && !(document.body && document.body.classList.contains('m-mobile'));
    }

    function installColResize() {
        var dragState = null;

        function injectSplitCss() {
            if (document.getElementById('mod-split-css')) return;
            var st = document.createElement('style');
            st.id = 'mod-split-css';
            st.textContent = [
                '.mod-col-splitter{width:8px;flex:0 0 8px;cursor:col-resize;border-radius:4px;background:rgba(71,85,105,0.28);transition:background .15s;margin:0 -2px;position:relative;z-index:5;}',
                '.mod-col-splitter::after{content:"";position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:2px;height:36px;border-radius:2px;background:rgba(148,163,184,0.65);}',
                '.mod-col-splitter:hover,.mod-col-splitter.is-dragging{background:rgba(234,179,8,0.45);}',
                '@media (min-width:1024px){body:not(.m-mobile) #game-screen{box-sizing:border-box;overflow:hidden;}body:not(.m-mobile) #col-left,body:not(.m-mobile) #col-right{flex-shrink:0;min-width:0;}body:not(.m-mobile) #col-center{flex:1 1 0% !important;min-width:0 !important;}}',
                '#tab-stats .ability-detail-column > div,#tab-stats .ability-primary-control,#status-panel .status-stat{cursor:help;}',
                '@media (max-width:1023px){.mod-col-splitter{display:none !important;}}'
            ].join('\n');
            document.head.appendChild(st);
        }

        function applyWidths(leftW, rightW) {
            var gs = document.getElementById('game-screen');
            var colL = document.getElementById('col-left');
            var colR = document.getElementById('col-right');
            if (!gs || !colL || !colR) return;
            if (!isDesktopThreeCol()) {
                colL.style.width = '';
                colL.style.flexShrink = '';
                colR.style.width = '';
                colR.style.flexShrink = '';
                return;
            }
            var totalW = gs.clientWidth || window.innerWidth;
            var maxSideSum = Math.max(430, totalW - 360);
            var lw = Math.max(190, Math.min(460, Math.round(leftW)));
            var rw = Math.max(240, Math.min(540, Math.round(rightW)));
            if (lw + rw > maxSideSum) {
                var ratio = maxSideSum / (lw + rw);
                lw = Math.max(190, Math.round(lw * ratio));
                rw = Math.max(240, Math.round(rw * ratio));
            }
            colL.style.width = lw + 'px';
            colL.style.flexShrink = '0';
            colR.style.width = rw + 'px';
            colR.style.flexShrink = '0';
        }

        function syncSplitters() {
            var gs = document.getElementById('game-screen');
            var colL = document.getElementById('col-left');
            var colC = document.getElementById('col-center');
            var colR = document.getElementById('col-right');
            if (!gs || !colL || !colC || !colR) return;

            var existing = gs.querySelectorAll('[data-mod-splitter]');
            if (!isDesktopThreeCol()) {
                for (var i = 0; i < existing.length; i++) existing[i].remove();
                applyWidths(DEFAULT_LEFT_W, DEFAULT_RIGHT_W);
                return;
            }
            injectSplitCss();
            if (!document.getElementById('mod-split-left')) {
                var sL = document.createElement('div');
                sL.id = 'mod-split-left';
                sL.className = 'mod-col-splitter';
                sL.setAttribute('data-mod-splitter', 'left');
                sL.title = '拖曳調整左欄寬度（雙擊重設）';
                gs.insertBefore(sL, colC);
            }
            if (!document.getElementById('mod-split-right')) {
                var sR = document.createElement('div');
                sR.id = 'mod-split-right';
                sR.className = 'mod-col-splitter';
                sR.setAttribute('data-mod-splitter', 'right');
                sR.title = '拖曳調整右欄寬度（雙擊重設）';
                gs.insertBefore(sR, colR);
            }
            var pref = loadColPrefs();
            applyWidths(pref ? pref.left : DEFAULT_LEFT_W, pref ? pref.right : DEFAULT_RIGHT_W);
        }

        document.addEventListener('mousedown', function (ev) {
            if (!isDesktopThreeCol()) return;
            var sp = ev.target && ev.target.closest ? ev.target.closest('[data-mod-splitter]') : null;
            if (!sp) return;
            var colL = document.getElementById('col-left');
            var colR = document.getElementById('col-right');
            if (!colL || !colR) return;
            ev.preventDefault();
            sp.classList.add('is-dragging');
            dragState = {
                side: sp.getAttribute('data-mod-splitter'),
                el: sp,
                startX: ev.clientX,
                startLeft: colL.getBoundingClientRect().width || DEFAULT_LEFT_W,
                startRight: colR.getBoundingClientRect().width || DEFAULT_RIGHT_W
            };
        });

        document.addEventListener('mousemove', function (ev) {
            if (!dragState) return;
            var dx = ev.clientX - dragState.startX;
            var nextL = dragState.startLeft;
            var nextR = dragState.startRight;
            if (dragState.side === 'left') nextL += dx;
            else nextR -= dx;
            applyWidths(nextL, nextR);
        });

        document.addEventListener('mouseup', function () {
            if (!dragState) return;
            dragState.el.classList.remove('is-dragging');
            var colL = document.getElementById('col-left');
            var colR = document.getElementById('col-right');
            if (colL && colR) {
                saveColPrefs(colL.getBoundingClientRect().width, colR.getBoundingClientRect().width);
            }
            dragState = null;
        });

        document.addEventListener('dblclick', function (ev) {
            var sp = ev.target && ev.target.closest ? ev.target.closest('[data-mod-splitter]') : null;
            if (!sp) return;
            applyWidths(DEFAULT_LEFT_W, DEFAULT_RIGHT_W);
            saveColPrefs(DEFAULT_LEFT_W, DEFAULT_RIGHT_W);
        });

        window.addEventListener('resize', syncSplitters);
        if (typeof MutationObserver === 'function') {
            var gsEl = document.getElementById('game-screen');
            if (gsEl) {
                new MutationObserver(function () {
                    if (!gsEl.classList.contains('hidden')) setTimeout(syncSplitters, 20);
                }).observe(gsEl, { attributes: true, attributeFilter: ['class'] });
            }
            if (document.body) {
                new MutationObserver(function () {
                    setTimeout(syncSplitters, 20);
                }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
            }
        }
        if (typeof root.loadGame === 'function' && !root.loadGame.__modColResize) {
            var origLoad = root.loadGame;
            root.loadGame = function () {
                var r = origLoad.apply(this, arguments);
                setTimeout(syncSplitters, 60);
                return r;
            };
            root.loadGame.__modColResize = true;
        }
        setTimeout(syncSplitters, 120);
        return syncSplitters;
    }

    function init() {
        try {
            installStatBreakdown();
            var syncSplitters = installColResize();
            var api = {
                syncSplitters: syncSplitters
            };
            if (typeof module === 'object' && module.exports) module.exports = api;
            root.MOD_COMFORT_UX = api;
        } catch (e) {
            if (typeof console !== 'undefined' && console.warn) console.warn('[mod-comfort-ux] init error:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
