/**
 * ui/l1-stage-idle.js — v4.0 放置主舞台原生控制器（23 座城鎮 HD-2D 底圖、NPC 站位、名牌平衡、流浪收購點擊盒與野外底圖同步）
 *
 * 自原 mod/mod-theme-lineage.js 抽離之原生舞台模組（UMD，瀏覽器端無條件掛載 window.L1_STAGE_IDLE）。
 * 資料表讀取 data/db-town-scenes.js (L1_TOWN_SCENES) 與 data/db-field-scenes.js (L1_FIELD_SCENES)。
 * 改以精準節點觀察器（#town-npc-map / #battle-view）取代原本全頁 document.body MutationObserver，大幅降低戰鬥期間 DOM 掃描成本。
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.L1_STAGE_IDLE = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[l1-stage-idle] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var townData = (root && root.L1_TOWN_SCENES) || null;
    var fieldData = (root && root.L1_FIELD_SCENES) || null;
    if ((!townData || !fieldData) && typeof require === 'function') {
        try { if (!townData) townData = require('../data/db-town-scenes.js'); } catch (e) {}
        try { if (!fieldData) fieldData = require('../data/db-field-scenes.js'); } catch (e) {}
    }

    var TOWN_HD_BACKDROPS = (townData && townData.TOWN_HD_BACKDROPS) || {};
    var TOWN_FILE_TO_KEY = (townData && townData.TOWN_FILE_TO_KEY) || {};
    var TOWN_HD_URL_TO_KEY = (townData && townData.TOWN_HD_URL_TO_KEY) || {};
    var TOWN_HD_NPC_SPOTS = (townData && townData.TOWN_HD_NPC_SPOTS) || {};
    var TOWN_HD_BUYER_SPOTS = (townData && townData.TOWN_HD_BUYER_SPOTS) || {};
    var TOWN_HD_BUYER_SPOTS_ALT = (townData && townData.TOWN_HD_BUYER_SPOTS_ALT) || {};
    var BUYER_SPRITE_METRICS = (townData && townData.BUYER_SPRITE_METRICS) || {};
    var FIELD_HD_BACKDROPS = (fieldData && fieldData.FIELD_HD_BACKDROPS) || {};

    var TOGGLE_ID = 'l1_stage_idle';

    function isEnabled() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    var EMOJI_LEAD_RE = /^(?:[\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF][\uFE0F\u20E3\u200D]*|\uFE0F)+\s*/;
    var EMOJI_CLEAN_TEXT_SEL = [
        '#afk-toggles-entry',
        '#btn-vfx-toggle',
        '#btn-vfxnum-toggle',
        '#afk-plugin-panel .m-dex-entry-main',
        '#afk-plugin-panel .m-wiki-entry-main',
        '#afk-plugin-panel #afk-stg-gear',
        '#main-menu .m-dex-entry-main',
        '#main-menu .m-wiki-entry-main',
        '#main-menu #afk-stg-gear',
        '.classic-list-toolbar button',
        '[onclick*="toggleQuickJunk"]',
        '#tab-automation label span',
        '#combat-log-unlock',
        '#sys-log-unlock',
        '#world-log-unlock'
    ].join(', ');
    var EMOJI_CLEAN_INPUT_SEL = '#afk-isearch input, #m-isearch-input, input[placeholder*="搜尋"]';
    var emojiObserver = null;
    var isCleaningEmojis = false;

    function stripLeadingEmoji(str) {
        if (typeof str !== 'string') return '';
        return str.replace(EMOJI_LEAD_RE, '');
    }

    function findFirstTextNode(el) {
        if (!el || !el.childNodes) return null;
        for (var i = 0; i < el.childNodes.length; i++) {
            var n = el.childNodes[i];
            if (n && n.nodeType === 3 && /\S/.test(n.nodeValue || '')) return n;
        }
        return null;
    }

    function cleanUiEmojis(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.querySelectorAll !== 'function') return 0;
        var changed = 0;
        var els = d.querySelectorAll(EMOJI_CLEAN_TEXT_SEL);
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (!el) continue;
            var tn = findFirstTextNode(el);
            if (tn) {
                var raw = tn.nodeValue || '';
                var stripped = stripLeadingEmoji(raw);
                if (stripped !== raw) {
                    if (typeof el.setAttribute === 'function') el.setAttribute('data-l1-orig-text', raw);
                    else el._l1OrigText = raw;
                    tn.nodeValue = stripped;
                    changed++;
                }
            } else if (!el.children || el.children.length === 0) {
                var txt = el.textContent || '';
                var strippedTxt = stripLeadingEmoji(txt);
                if (strippedTxt !== txt) {
                    if (typeof el.setAttribute === 'function') el.setAttribute('data-l1-orig-text', txt);
                    else el._l1OrigText = txt;
                    el.textContent = strippedTxt;
                    changed++;
                }
            }
        }
        var inputs = d.querySelectorAll(EMOJI_CLEAN_INPUT_SEL);
        for (var j = 0; j < inputs.length; j++) {
            var inp = inputs[j];
            if (!inp || typeof inp.placeholder !== 'string') continue;
            var ph = inp.placeholder;
            var strippedPh = stripLeadingEmoji(ph);
            if (strippedPh !== ph) {
                if (typeof inp.setAttribute === 'function') inp.setAttribute('data-l1-orig-ph', ph);
                else inp._l1OrigPh = ph;
                inp.placeholder = strippedPh;
                changed++;
            }
        }
        return changed;
    }

    function restoreUiEmojis(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.querySelectorAll !== 'function') return 0;
        var restored = 0;
        var els = d.querySelectorAll('[data-l1-orig-text]');
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            var orig = el.getAttribute('data-l1-orig-text');
            if (orig != null) {
                var tn = findFirstTextNode(el);
                if (tn) tn.nodeValue = orig;
                else el.textContent = orig;
                el.removeAttribute('data-l1-orig-text');
                restored++;
            }
        }
        var inputs = d.querySelectorAll('[data-l1-orig-ph]');
        for (var j = 0; j < inputs.length; j++) {
            var inp = inputs[j];
            var origPh = inp.getAttribute('data-l1-orig-ph');
            if (origPh != null) {
                inp.placeholder = origPh;
                inp.removeAttribute('data-l1-orig-ph');
                restored++;
            }
        }
        return restored;
    }

    function resolveBuyerSpriteMetric(src) {
        var s = String(src || '');
        try { s = decodeURIComponent(s); } catch (e) {}
        var m = s.match(/classanim\/([^\/?#]+)/i);
        if (m && m[1]) {
            var base = m[1].replace(/(?:d[3-7]|[2F])$/, '');
            if (BUYER_SPRITE_METRICS[base]) return BUYER_SPRITE_METRICS[base];
        }
        return [0.31, 0.28, 30, 58];
    }

    // 收購玩家精靈貼地、名牌降落真實頭頂並建立貼身點擊熱區（徹底消除 284x200 透明大牆吃點擊與名牌飛天壓鄰居）
    function fitWanderingBuyerLayout(el, doc) {
        if (!el || !hasCssClass(el, 'wandering-player') || typeof el.querySelector !== 'function') return false;
        var d = doc || (el.ownerDocument || (typeof document !== 'undefined' ? document : null));
        var bodyImg = el.querySelector('.tn-body');
        var shadowImg = el.querySelector('.tn-shadow');
        var lbl = el.querySelector('.tn-label');
        var crown = el.querySelector('.tn-castle-crown');
        var src = bodyImg ? (bodyImg.src || (typeof bodyImg.getAttribute === 'function' ? bodyImg.getAttribute('src') : '')) : '';
        var met = resolveBuyerSpriteMetric(src);
        var topR = met[0], botR = met[1], visW = met[2], visH = met[3];
        var visRatio = Math.max(0.28, Math.min(0.72, 1 - topR - botR));
        var shiftY = 'translateY(' + (botR * 100).toFixed(1) + '%)';
        var headBottom = (visRatio * 100).toFixed(1) + '%';
        var changed = false;

        if (bodyImg && bodyImg.style && bodyImg.style.transform !== shiftY) {
            if (typeof bodyImg.getAttribute === 'function' && bodyImg.getAttribute('data-l1-orig-tr') == null) {
                bodyImg.setAttribute('data-l1-orig-tr', String(bodyImg.style.transform || ''));
            }
            bodyImg.style.transform = shiftY;
            changed = true;
        }
        if (shadowImg && shadowImg.style && shadowImg.style.transform !== shiftY) {
            if (typeof shadowImg.getAttribute === 'function' && shadowImg.getAttribute('data-l1-orig-tr') == null) {
                shadowImg.setAttribute('data-l1-orig-tr', String(shadowImg.style.transform || ''));
            }
            shadowImg.style.transform = shiftY;
            changed = true;
        }
        if (lbl && lbl.style && lbl.style.bottom !== headBottom) {
            if (typeof lbl.getAttribute === 'function' && lbl.getAttribute('data-l1-orig-bottom') == null) {
                lbl.setAttribute('data-l1-orig-bottom', String(lbl.style.bottom || ''));
            }
            lbl.style.bottom = headBottom;
            changed = true;
        }
        if (crown && crown.style && crown.style.bottom !== headBottom) {
            if (typeof crown.getAttribute === 'function' && crown.getAttribute('data-l1-orig-bottom') == null) {
                crown.setAttribute('data-l1-orig-bottom', String(crown.style.bottom || ''));
            }
            crown.style.bottom = headBottom;
            changed = true;
        }
        var hit = el.querySelector('.l1-buyer-hit');
        if (!hit && d && typeof d.createElement === 'function' && typeof el.appendChild === 'function') {
            hit = d.createElement('span');
            hit.className = 'l1-buyer-hit';
            if (typeof hit.setAttribute === 'function') hit.setAttribute('aria-hidden', 'true');
            el.appendChild(hit);
            changed = true;
        }
        if (hit && hit.style) {
            var hitW = Math.max(34, Math.min(52, Math.round(visW + 10))) + 'px';
            var hitH = Math.max(48, Math.min(64, Math.round(visH))) + 'px';
            if (hit.style.width !== hitW) { hit.style.width = hitW; changed = true; }
            if (hit.style.height !== hitH) { hit.style.height = hitH; changed = true; }
            if (hit.style.minHeight) { hit.style.minHeight = ''; changed = true; }
        }
        return changed;
    }

    function restoreWanderingBuyerLayout(el) {
        if (!el || typeof el.querySelector !== 'function') return 0;
        var restored = 0;
        var imgs = [el.querySelector('.tn-body'), el.querySelector('.tn-shadow')];
        for (var i = 0; i < imgs.length; i++) {
            var img = imgs[i];
            if (!img || !img.style) continue;
            var origTr = (typeof img.getAttribute === 'function') ? img.getAttribute('data-l1-orig-tr') : null;
            if (origTr != null) {
                img.style.transform = origTr;
                img.removeAttribute('data-l1-orig-tr');
                restored++;
            }
        }
        var tops = [el.querySelector('.tn-label'), el.querySelector('.tn-castle-crown')];
        for (var j = 0; j < tops.length; j++) {
            var tp = tops[j];
            if (!tp || !tp.style) continue;
            var origB = (typeof tp.getAttribute === 'function') ? tp.getAttribute('data-l1-orig-bottom') : null;
            if (origB != null) {
                tp.style.bottom = origB;
                tp.removeAttribute('data-l1-orig-bottom');
                restored++;
            }
        }
        var hit = el.querySelector('.l1-buyer-hit');
        if (hit && hit.parentNode && typeof hit.parentNode.removeChild === 'function') {
            hit.parentNode.removeChild(hit);
            restored++;
        }
        return restored;
    }

    function fitAllWanderingBuyers(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return 0;
        var map = d.getElementById('town-npc-map');
        if (!map || typeof map.querySelectorAll !== 'function') return 0;
        var list = map.querySelectorAll('.town-npc.wandering-player');
        var cnt = 0;
        for (var i = 0; i < list.length; i++) {
            if (fitWanderingBuyerLayout(list[i], d)) cnt++;
        }
        return cnt;
    }

    function classifyNpcRole(title, name) {
        var t = String(title || '').trim();
        var n = String(name || '').trim();
        if (!t && !n) return 'ally';
        if (/黑市/.test(t) || n === '潘朵拉') return 'blackmarket';
        if (/倉庫/.test(t)) return 'warehouse';
        if (/寵物保管/.test(t)) return 'pet';
        if (/魔法|精靈|屬性|經驗買回|裝備贖回|賦予|封印|魔杖|祈禱/.test(t)) return 'magic';
        if (/製作|加工|合成/.test(t)) return 'craft';
        if (/試煉|任務|引路|副本|精通/.test(t)) return 'quest';
        if (/商人|兌換|交換|追蹤/.test(t)) return 'shop';
        if (/協力|血盟|護衛|鬥技場|港口|入口/.test(t) || n === '傭兵公會') return 'ally';
        return 'ally';
    }

    function readNpcTitle(el) {
        if (!el || typeof el.querySelector !== 'function') return '';
        var titleEl = el.querySelector('.tn-title');
        return titleEl ? String(titleEl.textContent || '').trim() : '';
    }

    function decorateTownNpcRoles(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return 0;
        var map = d.getElementById('town-npc-map');
        if (!map || typeof map.querySelectorAll !== 'function') return 0;
        var nodes = map.querySelectorAll('.town-npc');
        if (!nodes || !nodes.length) return 0;
        var tagged = 0;
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (!el || hasCssClass(el, 'wandering-player')) continue;
            var role = classifyNpcRole(readNpcTitle(el), readNpcName(el));
            var cur = (typeof el.getAttribute === 'function') ? el.getAttribute('data-l1-role') : el._l1Role;
            if (cur === role) continue;
            if (typeof el.setAttribute === 'function') el.setAttribute('data-l1-role', role);
            else el._l1Role = role;
            tagged++;
        }
        return tagged;
    }

    function clearTownNpcRoles(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return 0;
        var map = d.getElementById('town-npc-map');
        if (!map || typeof map.querySelectorAll !== 'function') return 0;
        var nodes = map.querySelectorAll('.town-npc');
        var cleared = 0;
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (!el) continue;
            var cur = (typeof el.getAttribute === 'function') ? el.getAttribute('data-l1-role') : el._l1Role;
            if (cur != null) {
                if (typeof el.removeAttribute === 'function') el.removeAttribute('data-l1-role');
                else delete el._l1Role;
                cleared++;
            }
        }
        return cleared;
    }

    function hasCssClass(el, cls) {
        if (!el) return false;
        if (el.classList && typeof el.classList.contains === 'function') return el.classList.contains(cls);
        var cn = ' ' + String(el.className || '') + ' ';
        return cn.indexOf(' ' + cls + ' ') >= 0;
    }

    function readNpcName(el) {
        if (!el || typeof el.querySelector !== 'function') return '';
        var nameEl = el.querySelector('.tn-name');
        return nameEl ? String(nameEl.textContent || '').trim() : '';
    }

    var origResolveTownLabels = null;

    function resetLabelAdjustments(map) {
        if (!map || typeof map.querySelectorAll !== 'function') return 0;
        var labels = map.querySelectorAll('.town-npc .tn-label');
        var cnt = 0;
        for (var i = 0; i < labels.length; i++) {
            var lbl = labels[i];
            if (!lbl || !lbl.style) continue;
            if (typeof lbl.getAttribute === 'function' && lbl.getAttribute('data-l1-label-adj') != null) {
                lbl.removeAttribute('data-l1-label-adj');
                cnt++;
            }
            if (lbl.style.marginBottom) lbl.style.marginBottom = '';
            if (lbl.style.transform) lbl.style.transform = '';
        }
        return cnt;
    }

    // 2D 限定防飛離名牌整隊器：優先左右微移、上抬封頂 26px（邏輯像素），杜絕下游名牌飛天蓋住上排 NPC
    function rebalanceTownLabels(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !isEnabled()) return 0;
        if (typeof d.getElementById !== 'function') return 0;
        var map = d.getElementById('town-npc-map');
        if (!map || hasCssClass(map, 'hidden') || !hasCssClass(map, 'show-labels')) return 0;
        if (typeof map.getBoundingClientRect !== 'function' || typeof map.querySelectorAll !== 'function') return 0;

        var prevGuard = isCleaningEmojis;
        isCleaningEmojis = true;
        try {
            resetLabelAdjustments(map);
            var mapRect = map.getBoundingClientRect();
            if (!mapRect || mapRect.width <= 0) return 0;
            var scale = (mapRect.width / (map.offsetWidth || 800)) || 1;
            var labels = map.querySelectorAll('.town-npc .tn-label');
            if (!labels || !labels.length) return 0;

            var entries = [];
            for (var i = 0; i < labels.length; i++) {
                var lbl = labels[i];
                if (!lbl || typeof lbl.getBoundingClientRect !== 'function') continue;
                var r = lbl.getBoundingClientRect();
                if (!r || r.width <= 0 || r.height <= 0) continue;
                var baseMargin = (lbl.parentElement && hasCssClass(lbl.parentElement, 'has-castle-crown')) ? 14 : 3;
                entries.push({
                    lbl: lbl,
                    left: r.left,
                    right: r.right,
                    top: r.top,
                    bottom: r.bottom,
                    w: r.width,
                    h: r.height,
                    baseMargin: baseMargin
                });
            }
            if (!entries.length) return 0;

            entries.sort(function (a, b) {
                if (Math.abs(a.top - b.top) > 1) return a.top - b.top;
                return a.left - b.left;
            });

            var CANDIDATES = [
                [0, 0], [-18, 0], [18, 0], [0, 18],
                [-30, 0], [30, 0], [-18, 18], [18, 18],
                [-44, 0], [44, 0], [-30, 18], [30, 18],
                [0, 24], [-44, 18], [44, 18], [-18, 24], [18, 24],
                [-58, 0], [58, 0], [-58, 18], [58, 18], [-70, 0], [70, 0]
            ];
            var effScale = Math.max(0.92, Math.min(1.15, scale));
            var placed = [];
            var adjusted = 0;

            for (var j = 0; j < entries.length; j++) {
                var e = entries[j];
                var bestDx = 0;
                var bestLift = 0;
                var bestScore = Infinity;
                var bestBox = null;

                for (var ci = 0; ci < CANDIDATES.length; ci++) {
                    var dxCss = CANDIDATES[ci][0];
                    var liftCss = CANDIDATES[ci][1];
                    var dx = dxCss * effScale;
                    var dy = -liftCss * effScale;

                    var cLeft = e.left + dx;
                    var cRight = e.right + dx;
                    var cTop = e.top + dy;
                    var cBottom = e.bottom + dy;

                    // 盡量不超出地圖左右與上邊界
                    if (cLeft < mapRect.left + 2) {
                        var pushR = (mapRect.left + 2) - cLeft;
                        dx += pushR;
                        dxCss = dx / effScale;
                        cLeft += pushR;
                        cRight += pushR;
                    } else if (cRight > mapRect.right - 2) {
                        var pushL = cRight - (mapRect.right - 2);
                        dx -= pushL;
                        dxCss = dx / effScale;
                        cLeft -= pushL;
                        cRight -= pushL;
                    }
                    if (cTop < mapRect.top + 2) {
                        var pushD = (mapRect.top + 2) - cTop;
                        cTop += pushD;
                        cBottom += pushD;
                        liftCss = Math.max(-16, (e.top - cTop) / effScale);
                    }

                    var overlap = 0;
                    for (var pi = 0; pi < placed.length; pi++) {
                        var p = placed[pi];
                        var ox = Math.min(cRight + 1, p.right) - Math.max(cLeft - 1, p.left);
                        var oy = Math.min(cBottom + 1, p.bottom) - Math.max(cTop - 1, p.top);
                        if (ox > 0 && oy > 0) overlap += ox * oy;
                    }

                    var distCost = Math.abs(dxCss) * 0.25 + liftCss * 0.45;
                    var score = overlap * 100 + distCost;
                    if (score < bestScore) {
                        bestScore = score;
                        bestDx = dxCss;
                        bestLift = liftCss;
                        bestBox = { left: cLeft, right: cRight, top: cTop, bottom: cBottom };
                        if (overlap === 0 && ci === 0) break;
                        if (overlap === 0 && bestScore < 6) break;
                    }
                }

                placed.push(bestBox || { left: e.left, right: e.right, top: e.top, bottom: e.bottom });
                var didMove = false;
                if (Math.abs(bestDx) > 0.5) {
                    e.lbl.style.transform = 'translateX(calc(-50% + ' + bestDx.toFixed(1) + 'px))';
                    didMove = true;
                }
                if (Math.abs(bestLift) > 0.5) {
                    e.lbl.style.marginBottom = (e.baseMargin + bestLift).toFixed(1) + 'px';
                    didMove = true;
                }
                if (didMove) {
                    if (typeof e.lbl.setAttribute === 'function') e.lbl.setAttribute('data-l1-label-adj', '1');
                    adjusted++;
                }
            }
            return adjusted;
        } finally {
            isCleaningEmojis = prevGuard;
        }
    }

    function hookTownLabelResolve(doc) {
        var r = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
        if (!r || typeof r._resolveTownLabelOverlap !== 'function') return;
        if (r._resolveTownLabelOverlap._l1Wrapped) return;
        origResolveTownLabels = r._resolveTownLabelOverlap;
        var wrapped = function () {
            if (!isEnabled()) return origResolveTownLabels.apply(this, arguments);
            return rebalanceTownLabels(doc);
        };
        wrapped._l1Wrapped = true;
        r._resolveTownLabelOverlap = wrapped;
    }

    function unhookTownLabelResolve() {
        var r = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
        if (r && origResolveTownLabels && r._resolveTownLabelOverlap && r._resolveTownLabelOverlap._l1Wrapped) {
            r._resolveTownLabelOverlap = origResolveTownLabels;
        }
        origResolveTownLabels = null;
    }

    function triggerLabelResolve(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        var r = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
        hookTownLabelResolve(d);
        if (r && typeof r._scheduleTownLabelResolve === 'function') {
            try { r._scheduleTownLabelResolve(); } catch (e) {}
        }
        if (typeof setTimeout === 'function') {
            setTimeout(function () {
                try { rebalanceTownLabels(d); } catch (e2) {}
            }, 95);
        }
    }

    function syncTownNpcSpots(doc, townKey) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return 0;
        var spots = TOWN_HD_NPC_SPOTS[townKey];
        if (!spots) return 0;
        var map = d.getElementById('town-npc-map');
        if (!map || typeof map.querySelectorAll !== 'function') return 0;
        var nodes = map.querySelectorAll('.town-npc');
        if (!nodes || !nodes.length) return 0;

        var changed = 0;
        var occupied = [];
        var wanderers = [];
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (!el || !el.style) continue;
            if (hasCssClass(el, 'wandering-player')) {
                wanderers.push(el);
                continue;
            }
            var npcName = readNpcName(el);
            var target = spots[npcName];
            if (!target && /血盟/.test(readNpcTitle(el))) {
                target = spots['血盟'] || spots['依詩蒂'] || spots['特羅斯'] || null;
            }
            if (!target && npcName.indexOf('冥皇丹特斯') >= 0) {
                target = spots['真．冥皇丹特斯'] || null;
            }
            if (!target) {
                var curFx = parseFloat(el.style.left);
                var curFy = parseFloat(el.style.top);
                if (isFinite(curFx) && isFinite(curFy)) occupied.push([curFx, curFy]);
                continue;
            }
            var nextLeft = target[0] + '%';
            var nextTop = target[1] + '%';
            var nextZ = String(Math.round(target[1] * 10));
            occupied.push([target[0], target[1]]);
            if (el.style.left === nextLeft && el.style.top === nextTop && String(el.style.zIndex || '') === nextZ) {
                continue;
            }
            if (typeof el.getAttribute === 'function') {
                if (el.getAttribute('data-l1-orig-left') == null) {
                    el.setAttribute('data-l1-orig-left', String(el.style.left || ''));
                    el.setAttribute('data-l1-orig-top', String(el.style.top || ''));
                    el.setAttribute('data-l1-orig-z', String(el.style.zIndex || ''));
                }
            } else if (el._l1OrigLeft == null) {
                el._l1OrigLeft = String(el.style.left || '');
                el._l1OrigTop = String(el.style.top || '');
                el._l1OrigZ = String(el.style.zIndex || '');
            }
            el.style.left = nextLeft;
            el.style.top = nextTop;
            el.style.zIndex = nextZ;
            changed++;
        }

        if (wanderers.length && TOWN_HD_BUYER_SPOTS[townKey]) {
            // 無條件將收購玩家配置至新版 HD-2D 預選獨立開闊雙站位（徹底取代舊圖座標，並套用貼地／去透明牆／名牌拉回）
            var primaryB = TOWN_HD_BUYER_SPOTS[townKey];
            var altB = TOWN_HD_BUYER_SPOTS_ALT[townKey] || null;
            var extraOffsets = [[-14, 0], [14, 0], [0, 14], [-14, 10], [14, 10], [0, -14]];
            for (var wi = 0; wi < wanderers.length; wi++) {
                var wel = wanderers[wi];
                var best = null;
                if (wi === 0) {
                    best = [primaryB[0], primaryB[1]];
                } else if (wi === 1 && altB) {
                    best = [altB[0], altB[1]];
                } else {
                    var anchorB = altB || primaryB;
                    best = [anchorB[0], anchorB[1]];
                    var bestMinD = -1;
                    for (var ki = 0; ki < extraOffsets.length; ki++) {
                        var cx = Math.max(12, Math.min(88, anchorB[0] + extraOffsets[ki][0]));
                        var cy = Math.max(26, Math.min(89, anchorB[1] + extraOffsets[ki][1]));
                        var minD = Infinity;
                        for (var oi2 = 0; oi2 < occupied.length; oi2++) {
                            var dist2 = Math.hypot(cx - occupied[oi2][0], cy - occupied[oi2][1]);
                            if (dist2 < minD) minD = dist2;
                        }
                        if (minD > bestMinD) { bestMinD = minD; best = [cx, cy]; }
                    }
                }
                occupied.push(best);
                var bLeft = best[0] + '%';
                var bTop = best[1] + '%';
                var bZ = String(Math.round(best[1] * 10));
                if (wel.style.left !== bLeft || wel.style.top !== bTop || String(wel.style.zIndex || '') !== bZ) {
                    if (typeof wel.getAttribute === 'function') {
                        if (wel.getAttribute('data-l1-orig-left') == null) {
                            wel.setAttribute('data-l1-orig-left', String(wel.style.left || ''));
                            wel.setAttribute('data-l1-orig-top', String(wel.style.top || ''));
                            wel.setAttribute('data-l1-orig-z', String(wel.style.zIndex || ''));
                        }
                    } else if (wel._l1OrigLeft == null) {
                        wel._l1OrigLeft = String(wel.style.left || '');
                        wel._l1OrigTop = String(wel.style.top || '');
                        wel._l1OrigZ = String(wel.style.zIndex || '');
                    }
                    wel.style.left = bLeft;
                    wel.style.top = bTop;
                    wel.style.zIndex = bZ;
                    changed++;
                }
                if (fitWanderingBuyerLayout(wel, d)) changed++;
            }
        }

        // 監聽尚未載入完成的 NPC／收購玩家精靈圖，待取得真實高度後自動補排避免漏排
        for (var li = 0; li < nodes.length; li++) {
            var nel = nodes[li];
            if (!nel || typeof nel.querySelector !== 'function') continue;
            var imgEl = nel.querySelector('.tn-body');
            if (imgEl && !imgEl.complete && typeof imgEl.addEventListener === 'function' && typeof imgEl.getAttribute === 'function' && !imgEl.getAttribute('data-l1-load-hook')) {
                imgEl.setAttribute('data-l1-load-hook', '1');
                (function (targetNode) {
                    imgEl.addEventListener('load', function () {
                        if (!isEnabled()) return;
                        try {
                            if (hasCssClass(targetNode, 'wandering-player')) fitWanderingBuyerLayout(targetNode, d);
                            rebalanceTownLabels(d);
                        } catch (e) {}
                    }, { once: true });
                })(nel);
            }
        }

        if (changed > 0) triggerLabelResolve(d);
        else hookTownLabelResolve(d);
        decorateTownNpcRoles(d);
        return changed;
    }

    function restoreTownNpcSpots(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return 0;
        var map = d.getElementById('town-npc-map');
        if (!map) return 0;
        if (typeof map.removeAttribute === 'function') map.removeAttribute('data-l1-town');
        else delete map._l1TownKey;
        clearTownNpcRoles(d);
        if (typeof map.querySelectorAll !== 'function') return 0;
        var nodes = map.querySelectorAll('.town-npc');
        var restored = 0;
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (!el || !el.style) continue;
            if (hasCssClass(el, 'wandering-player')) {
                restored += restoreWanderingBuyerLayout(el);
            }
            var origL = (typeof el.getAttribute === 'function') ? el.getAttribute('data-l1-orig-left') : el._l1OrigLeft;
            if (origL != null) {
                var origT = (typeof el.getAttribute === 'function') ? el.getAttribute('data-l1-orig-top') : el._l1OrigTop;
                var origZ = (typeof el.getAttribute === 'function') ? el.getAttribute('data-l1-orig-z') : el._l1OrigZ;
                el.style.left = origL;
                el.style.top = origT != null ? origT : '';
                el.style.zIndex = origZ != null ? origZ : '';
                if (typeof el.removeAttribute === 'function') {
                    el.removeAttribute('data-l1-orig-left');
                    el.removeAttribute('data-l1-orig-top');
                    el.removeAttribute('data-l1-orig-z');
                } else {
                    delete el._l1OrigLeft;
                    delete el._l1OrigTop;
                    delete el._l1OrigZ;
                }
                restored++;
            }
        }
        var adjReset = resetLabelAdjustments(map);
        unhookTownLabelResolve();
        if (restored > 0 || adjReset > 0) {
            var r = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
            if (r && typeof r._scheduleTownLabelResolve === 'function') {
                try { r._scheduleTownLabelResolve(); } catch (e) {}
            }
        }
        return restored;
    }

    function detectTownKey(decodedBg) {
        for (var fname in TOWN_FILE_TO_KEY) {
            if (Object.prototype.hasOwnProperty.call(TOWN_FILE_TO_KEY, fname) && decodedBg.indexOf(fname) >= 0) {
                return { key: TOWN_FILE_TO_KEY[fname], hdUrl: TOWN_HD_BACKDROPS[fname], needsReplace: true };
            }
        }
        for (var hdFile in TOWN_HD_URL_TO_KEY) {
            if (Object.prototype.hasOwnProperty.call(TOWN_HD_URL_TO_KEY, hdFile) && decodedBg.indexOf(hdFile) >= 0) {
                return { key: TOWN_HD_URL_TO_KEY[hdFile], hdUrl: null, needsReplace: false };
            }
        }
        return null;
    }

    function syncTownMapBackdrop(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return false;
        var map = d.getElementById('town-npc-map');
        if (!map || !map.style) return false;
        var bg = String(map.style.backgroundImage || '');
        if (!bg) return false;
        var decoded = bg;
        try { decoded = decodeURIComponent(bg); } catch (e) {}
        var matched = detectTownKey(decoded);
        if (matched) {
            if (typeof map.setAttribute === 'function') map.setAttribute('data-l1-town', matched.key);
            else map._l1TownKey = matched.key;
            var didWork = false;
            if (matched.needsReplace && matched.hdUrl) {
                if (typeof map.setAttribute === 'function') map.setAttribute('data-l1-orig-bg', bg);
                else map._l1OrigBg = bg;
                map.style.backgroundImage = 'linear-gradient(rgba(10, 8, 6, 0.08), rgba(10, 8, 6, 0.24)), url("' + matched.hdUrl + '")';
                didWork = true;
            }
            if (syncTownNpcSpots(d, matched.key) > 0) didWork = true;
            return didWork;
        }
        if (typeof map.removeAttribute === 'function') map.removeAttribute('data-l1-town');
        else delete map._l1TownKey;
        decorateTownNpcRoles(d);
        fitAllWanderingBuyers(d);
        var warmed = bg.replace(/rgba\(\s*15\s*,\s*23\s*,\s*42\s*,\s*([\d.]+)\s*\)/g, 'rgba(12, 9, 6, $1)');
        if (warmed !== bg) {
            if (typeof map.setAttribute === 'function') map.setAttribute('data-l1-orig-bg', bg);
            else map._l1OrigBg = bg;
            map.style.backgroundImage = warmed;
            return true;
        }
        return false;
    }

    function restoreTownMapBackdrop(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return false;
        var spotsRestored = restoreTownNpcSpots(d) > 0;
        var map = d.getElementById('town-npc-map');
        if (!map || !map.style) return spotsRestored;
        var orig = (typeof map.getAttribute === 'function') ? map.getAttribute('data-l1-orig-bg') : map._l1OrigBg;
        if (orig != null) {
            map.style.backgroundImage = orig;
            if (typeof map.removeAttribute === 'function') map.removeAttribute('data-l1-orig-bg');
            else delete map._l1OrigBg;
            return true;
        }
        return spotsRestored;
    }

    function syncBattleViewBackdrop(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return false;
        var bv = d.getElementById('battle-view');
        if (!bv || !bv.style) return false;
        var bg = String(bv.style.backgroundImage || '');
        if (!bg) {
            if (typeof bv.removeAttribute === 'function') {
                bv.removeAttribute('data-l1-field');
                bv.removeAttribute('data-l1-orig-battle-bg');
            }
            return false;
        }
        var decoded = bg;
        try { decoded = decodeURIComponent(bg); } catch (e) {}
        var urlMatches = decoded.match(/url\(\s*['"]?([^)'"]+)['"]?\s*\)/gi);
        var lastUrl = urlMatches && urlMatches.length ? urlMatches[urlMatches.length - 1] : decoded;
        var pathOnly = lastUrl.replace(/^url\(\s*['"]?|['"]?\s*\)$/gi, '').split('?')[0];
        var baseName = pathOnly.split('/').pop();

        // 若已是 HD 野外底圖，直接冪等返回（不重寫 style）
        if (baseName && /^field_[a-z0-9_]+_hd\.jpg$/i.test(baseName)) {
            if (typeof bv.getAttribute === 'function' && !bv.getAttribute('data-l1-field')) {
                if (typeof bv.setAttribute === 'function') bv.setAttribute('data-l1-field', baseName);
            }
            return false;
        }

        // O(1) 精準檔名查表（避免短檔名誤搶長檔名，如「沙漠.jpg」誤搶「底比斯 沙漠.jpg」）
        var matchedKey = (baseName && Object.prototype.hasOwnProperty.call(FIELD_HD_BACKDROPS, baseName)) ? baseName : '';
        if (matchedKey) {
            var hdUrl = FIELD_HD_BACKDROPS[matchedKey];
            if (typeof bv.setAttribute === 'function') {
                bv.setAttribute('data-l1-orig-battle-bg', bg);
                bv.setAttribute('data-l1-field', matchedKey);
            } else {
                bv._l1OrigBattleBg = bg;
            }
            bv.style.backgroundImage = 'linear-gradient(rgba(10, 8, 6, 0.06), rgba(10, 8, 6, 0.22)), url("' + hdUrl + '")';
            return true;
        }
        if (typeof bv.removeAttribute === 'function') bv.removeAttribute('data-l1-field');
        return false;
    }

    function restoreBattleViewBackdrop(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return false;
        var bv = d.getElementById('battle-view');
        if (!bv || !bv.style) return false;
        var orig = (typeof bv.getAttribute === 'function') ? bv.getAttribute('data-l1-orig-battle-bg') : bv._l1OrigBattleBg;
        if (typeof bv.removeAttribute === 'function') bv.removeAttribute('data-l1-field');
        if (orig != null) {
            bv.style.backgroundImage = orig;
            if (typeof bv.removeAttribute === 'function') bv.removeAttribute('data-l1-orig-battle-bg');
            else delete bv._l1OrigBattleBg;
            return true;
        }
        return false;
    }

    var stageObservers = [];
    var isSyncingStage = false;
    var pendingEmojiRaf = 0;

    function syncAll(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || isSyncingStage) return false;
        isSyncingStage = true;
        try {
            syncTownMapBackdrop(d);
            syncBattleViewBackdrop(d);
            decorateTownNpcRoles(d);
            fitAllWanderingBuyers(d);
            cleanUiEmojis(d);
            return true;
        } finally {
            isSyncingStage = false;
        }
    }

    function scheduleEmojiClean(doc) {
        if (pendingEmojiRaf) return;
        var run = function () {
            pendingEmojiRaf = 0;
            if (isSyncingStage) return;
            isSyncingStage = true;
            try { cleanUiEmojis(doc); } finally { isSyncingStage = false; }
        };
        if (typeof requestAnimationFrame === 'function') {
            pendingEmojiRaf = requestAnimationFrame(run);
        } else {
            pendingEmojiRaf = setTimeout(run, 16);
        }
    }

    function startStageObservers(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof MutationObserver !== 'function') return;
        if (stageObservers.length > 0) return;

        var townMap = d.getElementById('town-npc-map');
        if (townMap) {
            var townObs = new MutationObserver(function () {
                if (isSyncingStage) return;
                isSyncingStage = true;
                try {
                    syncTownMapBackdrop(d);
                    decorateTownNpcRoles(d);
                    fitAllWanderingBuyers(d);
                    scheduleEmojiClean(d);
                } finally {
                    isSyncingStage = false;
                }
            });
            townObs.observe(townMap, { childList: true, attributes: true, attributeFilter: ['style'] });
            stageObservers.push(townObs);
        }

        var battleView = d.getElementById('battle-view');
        if (battleView) {
            var battleObs = new MutationObserver(function () {
                if (isSyncingStage) return;
                isSyncingStage = true;
                try {
                    syncBattleViewBackdrop(d);
                } finally {
                    isSyncingStage = false;
                }
            });
            battleObs.observe(battleView, { attributes: true, attributeFilter: ['style'] });
            stageObservers.push(battleObs);
        }

        // 僅監聽固定按鈕容器（不做全頁 document.body subtree 掃描）
        var emojiRoots = ['main-menu', 'map-view-panel', 'tab-buttons', 'mod-rpg-hall-modal'];
        for (var i = 0; i < emojiRoots.length; i++) {
            var el = d.getElementById(emojiRoots[i]);
            if (!el) continue;
            var eObs = new MutationObserver(function () {
                scheduleEmojiClean(d);
            });
            eObs.observe(el, { childList: true, subtree: false });
            stageObservers.push(eObs);
        }
    }

    function stopStageObservers() {
        for (var i = 0; i < stageObservers.length; i++) {
            try { stageObservers[i].disconnect(); } catch (e) {}
        }
        stageObservers = [];
    }

    // ── M3.2 原生收編：村莊名牌防出界（原 afk-npclabel.js）──────────────
    var _npcLabelHooked = false;
    function clampTownLabels(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function') return;
        var map = d.getElementById('town-npc-map');
        if (!map || (map.classList && map.classList.contains('hidden'))) return;
        var mr = map.getBoundingClientRect ? map.getBoundingClientRect() : null;
        if (!mr || !mr.width || mr.height < 60) return;
        var PAD = 4;
        var winW = (typeof window !== 'undefined' && window.innerWidth) || mr.right;
        var winH = (typeof window !== 'undefined' && window.innerHeight) || mr.bottom;
        var minX = Math.max(mr.left, 0) + PAD;
        var maxX = Math.min(mr.right, winW) - PAD;
        var minY = Math.max(mr.top, 0) + PAD;
        var scale = (mr.width / (map.offsetWidth || mr.width)) || 1;
        var npcs = map.querySelectorAll('.town-npc');
        var i, el, l;
        // 兩階段批次讀寫：先重置 inline 偏移，再一口氣量完所有 rect 後批次套用，消除交替 read-after-write 重排
        var items = [];
        for (i = 0; i < npcs.length; i++) {
            el = npcs[i];
            l = el.querySelector('.tn-label');
            if (!l) continue;
            if (el.style.marginTop) el.style.marginTop = '';
            if (l.style.transform) l.style.transform = '';
            items.push({ el: el, l: l });
        }
        if (!items.length) return;
        // Phase 1：批次讀取所有幾何與 marginBottom
        var measured = new Array(items.length);
        for (i = 0; i < items.length; i++) {
            var it = items[i];
            var lr = it.l.getBoundingClientRect();
            var er = (lr.height && lr.top < minY) ? it.el.getBoundingClientRect() : null;
            var curMb = (lr.height && lr.top < minY) ? (parseFloat(getComputedStyle(it.l).marginBottom) || 0) : 0;
            measured[i] = { el: it.el, l: it.l, lr: lr, er: er, curMb: curMb };
        }
        // Phase 2：批次寫入位移（零交錯重排）
        for (i = 0; i < measured.length; i++) {
            var m = measured[i];
            if (m.lr.height && m.lr.top < minY) {
                var need = (minY - m.lr.top) / scale;
                var room = m.er ? ((Math.min(mr.bottom, winH) - PAD - m.er.bottom) / scale) : 0;
                var dy = Math.max(0, Math.min(need, room));
                if (dy > 0.5) m.el.style.marginTop = Math.round(dy) + 'px';
                var remainTop = need - dy;
                if (remainTop > 0.5) {
                    m.l.style.marginBottom = (m.curMb - remainTop) + 'px';
                }
            }
            if (m.lr.width && maxX > minX) {
                var dx = 0;
                if (m.lr.right > maxX) dx = maxX - m.lr.right;
                if (m.lr.left + dx < minX) dx = minX - m.lr.left;
                if (dx) m.l.style.transform = 'translateX(calc(-50% + ' + Math.round(dx) + 'px))';
            }
        }
    }

    function initNpcLabelClamp(doc) {
        if (_npcLabelHooked || typeof window === 'undefined') return;
        if (window.AFK_TOGGLES) {
            window.AFK_TOGGLES.register({
                id: 'npclabel', name: '村莊名牌不出界', group: '遊戲介面', def: true,
                desc: '村莊裡站得高或靠邊的 NPC，名字不會跑到畫面外'
            });
            if (!window.AFK_TOGGLES.enabled('npclabel')) return;
        }
        if (typeof window._resolveTownLabelOverlap !== 'function') return;
        if (window._resolveTownLabelOverlap.__afkNpcLabel) { _npcLabelHooked = true; return; }
        var orig = window._resolveTownLabelOverlap;
        var clampRaf = 0;
        var lateTimer = null;
        function clampSoon() {
            if (clampRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(clampRaf);
            clearTimeout(lateTimer);
            var raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (fn) { return setTimeout(fn, 16); };
            clampRaf = raf(function () {
                clampRaf = 0;
                try { clampTownLabels(doc); } catch (e) {}
            });
            lateTimer = setTimeout(function () {
                try { clampTownLabels(doc); } catch (e) {}
            }, 350);
        }
        window._resolveTownLabelOverlap = function () {
            var res = orig.apply(this, arguments);
            clampSoon();
            return res;
        };
        window._resolveTownLabelOverlap.__afkNpcLabel = true;
        var resizeTimer = null;
        window.addEventListener('resize', function () {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(function () { try { clampTownLabels(doc); } catch (e) {} }, 120);
        });
        _npcLabelHooked = true;
    }

    // ── M3.2 原生收編：首頁原作者署名＋左欄入口收納（原 afk-syncinfo.js / afk-skin.js）──
    var _loginPanelReady = false;
    function initLoginMetaAndPanel(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || typeof d.getElementById !== 'function' || _loginPanelReady) return;
        if (typeof window !== 'undefined' && window.AFK_TOGGLES && !window.AFK_TOGGLES.enabled('skin')) return;
        var menu = d.getElementById('main-menu');
        if (!menu) return;
        _loginPanelReady = true;

        if (!d.getElementById('afk-syncinfo')) {
            var foot = d.createElement('div');
            foot.id = 'afk-syncinfo';
            foot.innerHTML =
                '<div class="afk-si-row"><span class="afk-si-author">原作者：<span class="afk-si-name">秋玥</span></span>' +
                '（<a class="afk-si-link" href="https://shines871.github.io/idle-lineage-class/" target="_blank" rel="noopener">原版連結</a>）</div>' +
                '<div class="afk-si-row afk-si-verrow" style="display:none"><span class="afk-si-ver"></span></div>' +
                '<div class="afk-si-row afk-si-updrow" style="display:none"><span class="afk-si-upd"></span></div>';
            menu.appendChild(foot);
            var links = d.createElement('div');
            links.id = 'afk-syncinfo-links';
            links.innerHTML =
                '<div class="afk-si-row"><a class="afk-si-link" href="https://forum.gamer.com.tw/C.php?bsn=84452&amp;snA=8362" target="_blank" rel="noopener">巴哈討論串</a>（本加掛版發布在 <a class="afk-si-link" href="https://forum.gamer.com.tw/Co.php?bsn=84452&amp;sn=37297" target="_blank" rel="noopener">301</a> 樓）</div>' +
                '<div class="afk-si-row"><a class="afk-si-link" href="https://line.me/ti/g2/RRXPx6rMc8ZhxiuNSSziKtcjnhc2AXEPuIOpVA?utm_source=invitation&amp;utm_medium=link_copy&amp;utm_campaign=default" target="_blank" rel="noopener">[加入Line群討論]</a> <a class="afk-si-link" href="https://discord.gg/tMcpkK9yUZ" target="_blank" rel="noopener">[加入Discord群]</a></div>';
            menu.appendChild(links);
            if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && typeof fetch === 'function') {
                fetch('version.json', { cache: 'no-store' })
                    .then(function (r) { return r.ok ? r.json() : null; })
                    .then(function (j) {
                        if (!j) return;
                        var t = j.buildAt || j.upstreamAt || j.build || '';
                        var updEl = foot.querySelector('.afk-si-upd');
                        var updRow = foot.querySelector('.afk-si-updrow');
                        if (t && updEl && updRow) {
                            updEl.textContent = '版本 ' + t;
                            updRow.style.display = '';
                        }
                    })
                    .catch(function () {});
            }
        }

        var FRAME_ORDER = ['#afk-syncinfo', '.m-dex-entry-row', '.m-wiki-entry-row', '#afk-syncinfo-links', '#afk-stg-wrap'];
        var busy = false;
        function isMobileNow() {
            if (typeof window !== 'undefined' && window.L1_DEVICE && typeof window.L1_DEVICE.isMobileViewport === 'function') {
                return window.L1_DEVICE.isMobileViewport();
            }
            if (d.body && d.body.classList && d.body.classList.contains('m-mobile')) return true;
            try {
                return (window.matchMedia && window.matchMedia('(pointer:coarse)').matches) || (window.innerWidth || 9999) <= 820;
            } catch (e) { return false; }
        }
        function orderInto(host, els) {
            var ok = true;
            for (var i = 0; i < els.length; i++) {
                if (els[i].parentElement !== host) { ok = false; break; }
                if (i && typeof Node !== 'undefined' && !(els[i - 1].compareDocumentPosition(els[i]) & Node.DOCUMENT_POSITION_FOLLOWING)) { ok = false; break; }
            }
            if (!ok) els.forEach(function (el) { host.appendChild(el); });
        }
        function arrangeLoginPanel() {
            if (busy) return;
            busy = true;
            try {
                var els = [];
                for (var i = 0; i < FRAME_ORDER.length; i++) {
                    var found = d.querySelector(FRAME_ORDER[i]);
                    if (found) els.push(found);
                }
                if (!els.length) return;
                var stage = d.getElementById('login-art-stage');
                if (isMobileNow() || !stage) {
                    var oldPanel = d.getElementById('afk-plugin-panel');
                    if (oldPanel) {
                        while (oldPanel.firstChild) menu.appendChild(oldPanel.firstChild);
                        oldPanel.remove();
                    }
                    if (stage) stage.classList.remove('afk-has-panel');
                    orderInto(menu, els);
                } else {
                    var panel = d.getElementById('afk-plugin-panel');
                    if (!panel) {
                        panel = d.createElement('div');
                        panel.id = 'afk-plugin-panel';
                        stage.appendChild(panel);
                    }
                    stage.classList.add('afk-has-panel');
                    orderInto(panel, els);
                }
            } catch (e) {} finally {
                busy = false;
            }
        }

        arrangeLoginPanel();
        if (typeof MutationObserver === 'function') {
            var mObs = new MutationObserver(arrangeLoginPanel);
            mObs.observe(menu, { childList: true });
            stageObservers.push(mObs);
        }
        var retries = 0;
        var iv = setInterval(function () {
            arrangeLoginPanel();
            if (++retries > 16) clearInterval(iv);
        }, 300);
    }

    function applyStage(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !d.documentElement) return false;
        cleanUiEmojis(d);
        syncTownMapBackdrop(d);
        syncBattleViewBackdrop(d);
        decorateTownNpcRoles(d);
        hookTownLabelResolve(d);
        initNpcLabelClamp(d);
        initLoginMetaAndPanel(d);
        rebalanceTownLabels(d);
        startStageObservers(d);
        return true;
    }

    function removeStage(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !d.documentElement) return false;
        stopStageObservers();
        unhookTownLabelResolve();
        restoreUiEmojis(d);
        restoreTownMapBackdrop(d);
        restoreBattleViewBackdrop(d);
        return true;
    }

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        var bootStage = function () {
            if (isEnabled()) applyStage(document);
            else removeStage(document);
        };
        bootStage();
        if (document.readyState === 'loading' && typeof document.addEventListener === 'function') {
            document.addEventListener('DOMContentLoaded', bootStage, { once: true });
        }
    }

    return {
        TOGGLE_ID: TOGGLE_ID,
        TOWN_HD_BACKDROPS: TOWN_HD_BACKDROPS,
        FIELD_HD_BACKDROPS: FIELD_HD_BACKDROPS,
        TOWN_HD_NPC_SPOTS: TOWN_HD_NPC_SPOTS,
        TOWN_HD_BUYER_SPOTS: TOWN_HD_BUYER_SPOTS,
        TOWN_HD_BUYER_SPOTS_ALT: TOWN_HD_BUYER_SPOTS_ALT,
        BUYER_SPRITE_METRICS: BUYER_SPRITE_METRICS,
        isEnabled: isEnabled,
        applyStage: applyStage,
        removeStage: removeStage,
        syncAll: syncAll,
        stripLeadingEmoji: stripLeadingEmoji,
        cleanUiEmojis: cleanUiEmojis,
        restoreUiEmojis: restoreUiEmojis,
        syncTownMapBackdrop: syncTownMapBackdrop,
        restoreTownMapBackdrop: restoreTownMapBackdrop,
        syncBattleViewBackdrop: syncBattleViewBackdrop,
        restoreBattleViewBackdrop: restoreBattleViewBackdrop,
        syncTownNpcSpots: syncTownNpcSpots,
        restoreTownNpcSpots: restoreTownNpcSpots,
        fitWanderingBuyerLayout: fitWanderingBuyerLayout,
        restoreWanderingBuyerLayout: restoreWanderingBuyerLayout,
        fitAllWanderingBuyers: fitAllWanderingBuyers,
        resolveBuyerSpriteMetric: resolveBuyerSpriteMetric,
        classifyNpcRole: classifyNpcRole,
        decorateTownNpcRoles: decorateTownNpcRoles,
        clearTownNpcRoles: clearTownNpcRoles,
        rebalanceTownLabels: rebalanceTownLabels
    };
});
