/**
 * rpg/rpg-scene-dps.js — v5.1.0 2D 斜角 RPG／討伐殿堂即時 DPS 統計與歷史對比面板
 *
 * 設計原則：
 * - 純唯讀觀測模組（optional: true），嚴禁寫入角色核心 localStorage／SIG1 存檔
 * - 近期戰鬥紀錄（最多 10 筆）僅存於記憶體與 sessionStorage（讀寫失敗靜默退化為純記憶體）
 * - 實傷優先採 actualDmg 防尾刀溢傷灌水；支援全場平均 DPS、5 秒滑動瞬時 DPS、峰值 DPS、
 *   主角普攻／技能／奧義三色構成條、同行隊員傷害占比與同目標王歷史 DPS 漲幅對比
 * - 嚴守原廠《天堂》暗金石板視覺、零 Emoji、台灣在地繁體中文用語與節流 Diff Guard 刷新
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_RPG_DPS = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-scene-dps] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var ROLLING_WINDOW_SEC = 5.0;
    var HISTORY_MAX = 10;
    var STORAGE_PREFIX = 'lineage_rpg_dps_hist_v1_';

    function formatIntSplit(basicPct, skillPct, ultPct) {
        var b = Math.max(0, Number(basicPct) || 0);
        var s = Math.max(0, Number(skillPct) || 0);
        var u = Math.max(0, Number(ultPct) || 0);
        if (b + s + u <= 0) return { b: 0, s: 0, u: 0 };
        var bi = Math.round(b);
        var si = Math.round(s);
        var ui = Math.round(u);
        var diff = 100 - (bi + si + ui);
        if (diff !== 0) {
            if (bi >= si && bi >= ui) bi = Math.max(0, bi + diff);
            else if (si >= bi && si >= ui) si = Math.max(0, si + diff);
            else ui = Math.max(0, ui + diff);
        }
        return { b: bi, s: si, u: ui };
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtNum(n) {
        return Math.floor(Math.max(0, Number(n) || 0)).toLocaleString();
    }

    function fmtDps(n) {
        var v = Math.max(0, Number(n) || 0);
        if (v >= 1000) return Math.round(v).toLocaleString();
        return v.toFixed(1);
    }

    function safeSessionGet(key) {
        try {
            if (root && root.sessionStorage && typeof root.sessionStorage.getItem === 'function') {
                return root.sessionStorage.getItem(key);
            }
        } catch (e) {}
        return null;
    }

    function safeSessionSet(key, val) {
        try {
            if (root && root.sessionStorage && typeof root.sessionStorage.setItem === 'function') {
                root.sessionStorage.setItem(key, val);
                return true;
            }
        } catch (e) {}
        return false;
    }

    function safeSessionRemove(key) {
        try {
            if (root && root.sessionStorage && typeof root.sessionStorage.removeItem === 'function') {
                root.sessionStorage.removeItem(key);
            }
        } catch (e) {}
    }

    function createDpsMeter(opts) {
        opts = opts || {};
        var windowSec = Number(opts.windowSec) > 0 ? Number(opts.windowSec) : ROLLING_WINDOW_SEC;
        var historyMax = Number(opts.historyMax) > 0 ? Math.floor(Number(opts.historyMax)) : HISTORY_MAX;
        var useSessionStorage = opts.useSessionStorage !== false;
        var scopeKey = String(opts.scopeKey || 'default');

        var members = new Map();
        var memberOrder = [];
        var engagedAtSec = null;
        var lastEventSec = 0;
        var rollingSamples = []; // { t, dmg, uid }
        var rollingSum = 0;
        var peakDps = 0;
        var totalDmg = 0;
        var totalKills = 0;
        var encounterMeta = {
            targetId: '',
            targetName: '',
            difficulty: '',
            difficultyLabel: '',
            isBossHall: false
        };
        var archivedIds = Object.create(null);
        var history = loadHistoryForScope(scopeKey);
        var dirtyVersion = 1;

        function storageKeyOf(sk) {
            return STORAGE_PREFIX + String(sk || 'default');
        }

        function loadHistoryForScope(sk) {
            if (!useSessionStorage) return [];
            var raw = safeSessionGet(storageKeyOf(sk));
            if (!raw) return [];
            try {
                var arr = JSON.parse(raw);
                return Array.isArray(arr) ? arr.slice(0, historyMax) : [];
            } catch (e) {
                return [];
            }
        }

        function saveHistory() {
            if (!useSessionStorage) return;
            try {
                safeSessionSet(storageKeyOf(scopeKey), JSON.stringify(history.slice(0, historyMax)));
            } catch (e) {}
        }

        function ensureMember(uid, info) {
            var k = String(uid || 'player');
            if (!members.has(k)) {
                members.set(k, {
                    uid: k,
                    isPlayer: k === 'player',
                    kind: (info && info.kind) || (k === 'player' ? 'player' : 'merc'),
                    name: (info && info.name) || (k === 'player' ? '主角' : k),
                    dmg: 0,
                    basicDmg: 0,
                    skillDmg: 0,
                    ultDmg: 0,
                    hits: 0,
                    crits: 0,
                    taken: 0,
                    healing: 0,
                    interrupts: 0
                });
                memberOrder.push(k);
            } else if (info) {
                var cur = members.get(k);
                if (info.name) cur.name = info.name;
                if (info.kind) cur.kind = info.kind;
            }
            return members.get(k);
        }

        function syncRoster(playerObj, companionsList) {
            if (playerObj) {
                ensureMember('player', { kind: 'player', name: playerObj.name || '主角' });
            }
            if (Array.isArray(companionsList)) {
                for (var i = 0; i < companionsList.length; i++) {
                    var c = companionsList[i];
                    if (c && c.uid) {
                        ensureMember(c.uid, { kind: c.kind || 'merc', name: c.name || ('夥伴' + (i + 1)) });
                    }
                }
            }
        }

        function pruneRolling(nowSec) {
            var cutoff = nowSec - windowSec;
            while (rollingSamples.length > 0 && rollingSamples[0].t < cutoff) {
                rollingSum -= rollingSamples.shift().dmg;
            }
            if (rollingSum < 0) rollingSum = 0;
        }

        function reset(meta) {
            members.clear();
            memberOrder = [];
            engagedAtSec = null;
            lastEventSec = 0;
            rollingSamples = [];
            rollingSum = 0;
            peakDps = 0;
            totalDmg = 0;
            totalKills = 0;
            if (meta && typeof meta === 'object') {
                encounterMeta = {
                    targetId: String(meta.targetId || meta.bossId || meta.id || ''),
                    targetName: String(meta.targetName || meta.bossName || meta.title || ''),
                    difficulty: String(meta.difficulty || ''),
                    difficultyLabel: String(meta.difficultyLabel || ''),
                    isBossHall: !!meta.isBossHall
                };
            }
            dirtyVersion += 1;
        }

        function ingestEvent(ev) {
            if (!ev || typeof ev !== 'object') return false;
            var t = Number(ev.simTimeSec);
            if (!isFinite(t) || t < 0) t = lastEventSec;
            if (t > lastEventSec) lastEventSec = t;

            if (ev.type === 'damage_number') {
                if (ev.target === 'mob' && ev.hit !== false) {
                    var rawVal = ev.actualDmg != null ? Number(ev.actualDmg) : Number(ev.dmg);
                    var dealt = Math.max(0, Math.floor(isFinite(rawVal) ? rawVal : 0));
                    if (dealt <= 0) return false;
                    if (engagedAtSec == null) engagedAtSec = t;
                    var srcUid = ev.sourceUid || 'player';
                    var mem = ensureMember(srcUid);
                    mem.dmg += dealt;
                    mem.hits += 1;
                    if (ev.crit || ev.heavy) mem.crits += 1;
                    var cat = ev.dmgCat || (ev.skillId ? 'skill' : 'basic');
                    if (cat === 'ult') mem.ultDmg += dealt;
                    else if (cat === 'skill') mem.skillDmg += dealt;
                    else mem.basicDmg += dealt;

                    totalDmg += dealt;
                    rollingSamples.push({ t: t, dmg: dealt, uid: srcUid });
                    rollingSum += dealt;
                    pruneRolling(t);
                    var elapsedNow = Math.max(1.0, Math.min(windowSec, t - engagedAtSec));
                    var instDps = rollingSum / elapsedNow;
                    if (instDps > peakDps) peakDps = instDps;
                    dirtyVersion += 1;
                    return true;
                }
                if (ev.target === 'player' && ev.dmg > 0) {
                    if (engagedAtSec == null) engagedAtSec = t;
                    ensureMember('player').taken += Math.floor(ev.dmg);
                    dirtyVersion += 1;
                    return true;
                }
                if (ev.target === 'companion' && ev.compUid && ev.dmg > 0) {
                    if (engagedAtSec == null) engagedAtSec = t;
                    ensureMember(ev.compUid).taken += Math.floor(ev.dmg);
                    dirtyVersion += 1;
                    return true;
                }
                return false;
            }
            if (ev.type === 'companion_heal' && ev.compUid && ev.amount > 0) {
                ensureMember(ev.compUid, { name: ev.compName }).healing += Math.floor(ev.amount);
                dirtyVersion += 1;
                return true;
            }
            if (ev.type === 'player_heal' && ev.amount > 0 && ev.source !== '紅色藥水') {
                ensureMember('player').healing += Math.floor(ev.amount);
                dirtyVersion += 1;
                return true;
            }
            if (ev.type === 'boss_cast_interrupted') {
                ensureMember(ev.sourceUid || 'player').interrupts += 1;
                dirtyVersion += 1;
                return true;
            }
            if (ev.type === 'mob_killed') {
                totalKills += 1;
                dirtyVersion += 1;
                return true;
            }
            return false;
        }

        function getSnapshot(nowSec) {
            var curT = isFinite(Number(nowSec)) && Number(nowSec) >= lastEventSec ? Number(nowSec) : lastEventSec;
            var engaged = engagedAtSec != null;
            var elapsedSec = engaged ? Math.max(0.5, curT - engagedAtSec) : 0;
            pruneRolling(curT);
            var rollDiv = engaged ? Math.max(1.0, Math.min(windowSec, Math.max(0.1, curT - engagedAtSec))) : windowSec;
            var rollingDps = engaged ? +(rollingSum / rollDiv).toFixed(1) : 0;
            var avgDps = engaged ? +(totalDmg / elapsedSec).toFixed(1) : 0;
            var peakOut = +(Math.max(peakDps, avgDps, rollingDps)).toFixed(1);

            var rows = [];
            for (var i = 0; i < memberOrder.length; i++) {
                var m = members.get(memberOrder[i]);
                var mDps = engaged ? +(m.dmg / elapsedSec).toFixed(1) : 0;
                var sharePct = totalDmg > 0 ? +((m.dmg / totalDmg) * 100).toFixed(1) : 0;
                rows.push({
                    uid: m.uid,
                    name: m.name,
                    isPlayer: m.isPlayer,
                    kind: m.kind,
                    dmg: m.dmg,
                    dps: mDps,
                    sharePct: sharePct,
                    basicDmg: m.basicDmg,
                    skillDmg: m.skillDmg,
                    ultDmg: m.ultDmg,
                    hits: m.hits,
                    crits: m.crits,
                    critPct: m.hits > 0 ? +((m.crits / m.hits) * 100).toFixed(1) : 0,
                    taken: m.taken,
                    healing: m.healing,
                    interrupts: m.interrupts
                });
            }
            rows.sort(function (a, b) {
                if (b.dmg !== a.dmg) return b.dmg - a.dmg;
                if (a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
                return b.healing - a.healing;
            });

            var pm = members.get('player') || {
                dmg: 0, basicDmg: 0, skillDmg: 0, ultDmg: 0, hits: 0, crits: 0, taken: 0, healing: 0, interrupts: 0
            };
            var pTotal = pm.dmg;
            var basicPct = pTotal > 0 ? +((pm.basicDmg / pTotal) * 100).toFixed(1) : 0;
            var skillPct = pTotal > 0 ? +((pm.skillDmg / pTotal) * 100).toFixed(1) : 0;
            var ultPct = pTotal > 0 ? Math.max(0, +(100 - basicPct - skillPct).toFixed(1)) : 0;
            var playerSnap = {
                dmg: pTotal,
                dps: engaged ? +(pTotal / elapsedSec).toFixed(1) : 0,
                basicDmg: pm.basicDmg,
                skillDmg: pm.skillDmg,
                ultDmg: pm.ultDmg,
                basicPct: basicPct,
                skillPct: skillPct,
                ultPct: ultPct,
                hits: pm.hits,
                crits: pm.crits,
                critPct: pm.hits > 0 ? +((pm.crits / pm.hits) * 100).toFixed(1) : 0,
                taken: pm.taken,
                healing: pm.healing,
                interrupts: pm.interrupts
            };

            return {
                engaged: engaged,
                elapsedSec: +elapsedSec.toFixed(1),
                totalDmg: totalDmg,
                totalKills: totalKills,
                avgDps: avgDps,
                rollingDps: rollingDps,
                peakDps: peakOut,
                targetId: encounterMeta.targetId,
                targetName: encounterMeta.targetName,
                difficulty: encounterMeta.difficulty,
                difficultyLabel: encounterMeta.difficultyLabel,
                player: playerSnap,
                members: rows,
                version: dirtyVersion
            };
        }

        function archiveEncounter(meta, nowSec) {
            meta = meta || {};
            var battleId = meta.battleId ? String(meta.battleId) : '';
            if (battleId && archivedIds[battleId]) {
                return { archived: false, duplicate: true, entry: archivedIds[battleId] };
            }
            var snap = getSnapshot(nowSec);
            if (snap.totalDmg <= 0 && !(Number(meta.teamDps) > 0)) {
                return { archived: false, reason: 'no_damage' };
            }
            var targetId = String(meta.bossId || meta.targetId || snap.targetId || 'field');
            var targetName = String(meta.bossName || meta.targetName || snap.targetName || '自由試跑');
            var teamDps = Number(meta.teamDps) > 0 ? +Number(meta.teamDps).toFixed(1) : snap.avgDps;
            var elapsed = Number(meta.elapsedSec) > 0 ? +Number(meta.elapsedSec).toFixed(1) : snap.elapsedSec;

            // 尋找上一筆同目標王紀錄，供配裝調整前後直接對照漲幅
            var prevSameBoss = null;
            for (var i = 0; i < history.length; i++) {
                if (history[i].targetId === targetId) {
                    prevSameBoss = history[i];
                    break;
                }
            }
            var dpsDeltaPct = (prevSameBoss && prevSameBoss.teamDps > 0)
                ? +(((teamDps - prevSameBoss.teamDps) / prevSameBoss.teamDps) * 100).toFixed(1)
                : null;

            var entry = {
                id: battleId || ('dps_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1000)),
                ts: Date.now(),
                targetId: targetId,
                targetName: targetName,
                difficultyLabel: String(meta.difficultyLabel || meta.difficulty || snap.difficultyLabel || ''),
                outcome: String(meta.outcome || 'manual'),
                elapsedSec: elapsed,
                totalDmg: snap.totalDmg,
                teamDps: teamDps,
                peakDps: snap.peakDps,
                playerDps: snap.player.dps,
                basicPct: snap.player.basicPct,
                skillPct: snap.player.skillPct,
                ultPct: snap.player.ultPct,
                critPct: snap.player.critPct,
                dpsDeltaPct: dpsDeltaPct,
                prevDps: prevSameBoss ? prevSameBoss.teamDps : null,
                topMembers: snap.members.slice(0, 4).map(function (m) {
                    return { name: m.name, isPlayer: m.isPlayer, dps: m.dps, sharePct: m.sharePct };
                })
            };

            if (battleId) archivedIds[battleId] = entry;
            history.unshift(entry);
            if (history.length > historyMax) history.length = historyMax;
            saveHistory();
            dirtyVersion += 1;
            return { archived: true, entry: entry, prevSameBoss: prevSameBoss, dpsDeltaPct: dpsDeltaPct };
        }

        function setScopeKey(k) {
            var next = String(k || 'default');
            if (next === scopeKey) return;
            scopeKey = next;
            history = loadHistoryForScope(scopeKey);
            archivedIds = Object.create(null);
            dirtyVersion += 1;
        }

        function clearHistory() {
            history = [];
            archivedIds = Object.create(null);
            if (useSessionStorage) safeSessionRemove(storageKeyOf(scopeKey));
            dirtyVersion += 1;
        }

        return {
            syncRoster: syncRoster,
            reset: reset,
            ingestEvent: ingestEvent,
            getSnapshot: getSnapshot,
            archiveEncounter: archiveEncounter,
            getHistory: function () { return history.slice(); },
            clearHistory: clearHistory,
            setScopeKey: setScopeKey,
            getScopeKey: function () { return scopeKey; }
        };
    }

    function createDpsPanelController(ctx) {
        if (!ctx || !ctx.hudLayer || typeof document === 'undefined') return null;
        var hudLayer = ctx.hudLayer;
        var engine = ctx.engine;
        var scopeKey = (typeof ctx.resolveLedgerScopeKey === 'function') ? ctx.resolveLedgerScopeKey() : 'default';
        var meter = createDpsMeter({ scopeKey: scopeKey });
        if (engine && engine.player) {
            meter.syncRoster(engine.player, engine.state && engine.state.companions);
        }
        if (ctx.mapData) {
            meter.reset({
                targetId: ctx.mapData.bossId || ctx.mapData.id || '',
                targetName: ctx.mapData.title || '',
                isBossHall: !!ctx.mapData.isBossHall
            });
            if (engine && engine.player) meter.syncRoster(engine.player, engine.state && engine.state.companions);
        }

        var expanded = false;
        var activeTab = 'live'; // 'live' | 'history'
        var lastRenderMs = 0;
        var lastPillText = '';
        var lastBodySig = '';
        var destroyed = false;

        var dockEl = document.createElement('div');
        dockEl.id = 'rpg-dps-dock';
        dockEl.className = 'rpg-dps-dock is-collapsed';
        dockEl.innerHTML = [
            '<button type="button" id="rpg-dps-pill" class="rpg-dps-pill" title="點擊展開／收合即時輸出統計面板 [Y]">',
            '  <span class="rpg-dps-pill-lbl">DPS</span>',
            '  <strong id="rpg-dps-pill-val" class="rpg-dps-pill-val">0.0</strong>',
            '  <span id="rpg-dps-pill-peak" class="rpg-dps-pill-peak">峰值 0</span>',
            '  <span id="rpg-dps-pill-arrow" class="rpg-dps-pill-arrow">&#9662;</span>',
            '</button>',
            '<div id="rpg-dps-panel" class="rpg-dps-panel" style="display:none">',
            '  <div class="rpg-dps-head">',
            '    <span class="rpg-dps-title">即時輸出統計</span>',
            '    <div class="rpg-dps-head-btns">',
            '      <button type="button" id="rpg-dps-tab-live" class="rpg-dps-tab is-on">即時</button>',
            '      <button type="button" id="rpg-dps-tab-hist" class="rpg-dps-tab">紀錄</button>',
            '      <button type="button" id="rpg-dps-reset" class="rpg-dps-mini-btn" title="重置本場輸出統計">重置</button>',
            '      <button type="button" id="rpg-dps-collapse" class="rpg-dps-mini-btn" title="收合面板 [Y]">—</button>',
            '    </div>',
            '  </div>',
            '  <div id="rpg-dps-body" class="rpg-dps-body"></div>',
            '</div>'
        ].join('');
        hudLayer.appendChild(dockEl);

        var pillEl = dockEl.querySelector('#rpg-dps-pill');
        var pillValEl = dockEl.querySelector('#rpg-dps-pill-val');
        var pillPeakEl = dockEl.querySelector('#rpg-dps-pill-peak');
        var pillArrowEl = dockEl.querySelector('#rpg-dps-pill-arrow');
        var panelEl = dockEl.querySelector('#rpg-dps-panel');
        var tabLiveEl = dockEl.querySelector('#rpg-dps-tab-live');
        var tabHistEl = dockEl.querySelector('#rpg-dps-tab-hist');
        var resetBtnEl = dockEl.querySelector('#rpg-dps-reset');
        var collapseBtnEl = dockEl.querySelector('#rpg-dps-collapse');
        var bodyEl = dockEl.querySelector('#rpg-dps-body');
        var etbBtnEl = hudLayer.querySelector('#rpg-etb-dps');

        function setOpen(flag) {
            if (destroyed) return;
            expanded = !!flag;
            dockEl.classList.toggle('is-collapsed', !expanded);
            dockEl.classList.toggle('is-open', expanded);
            if (panelEl) panelEl.style.display = expanded ? 'block' : 'none';
            if (pillArrowEl) pillArrowEl.innerHTML = expanded ? '&#9652;' : '&#9662;';
            if (etbBtnEl) etbBtnEl.classList.toggle('is-on', expanded);
            sync(true);
        }

        function toggleOpen() {
            setOpen(!expanded);
            return expanded;
        }

        function setTab(tab) {
            activeTab = tab === 'history' ? 'history' : 'live';
            if (tabLiveEl) tabLiveEl.classList.toggle('is-on', activeTab === 'live');
            if (tabHistEl) tabHistEl.classList.toggle('is-on', activeTab === 'history');
            lastBodySig = '';
            sync(true);
        }

        function renderLiveHtml(snap) {
            var p = snap.player;
            var kpiHtml = '<div class="rpg-dps-kpis">'
                + '<div class="rpg-dps-kpi"><span class="rpg-dps-kpi-k">團隊 DPS</span><strong class="rpg-dps-kpi-v">' + fmtDps(snap.avgDps) + '</strong></div>'
                + '<div class="rpg-dps-kpi"><span class="rpg-dps-kpi-k">5秒瞬時</span><strong class="rpg-dps-kpi-v is-roll">' + fmtDps(snap.rollingDps) + '</strong></div>'
                + '<div class="rpg-dps-kpi"><span class="rpg-dps-kpi-k">本場峰值</span><strong class="rpg-dps-kpi-v is-peak">' + fmtDps(snap.peakDps) + '</strong></div>'
                + '</div>';

            var metaLine = '<div class="rpg-dps-meta">'
                + '<span>累計實傷 ' + fmtNum(snap.totalDmg) + '</span>'
                + '<span>耗時 ' + snap.elapsedSec.toFixed(1) + 's｜暴擊 ' + p.critPct.toFixed(0) + '%</span>'
                + '</div>';

            var sp = formatIntSplit(p.basicPct, p.skillPct, p.ultPct);
            var splitHtml = '<div class="rpg-dps-split">'
                + '<div class="rpg-dps-split-head"><span>主角輸出構成</span><span>普 ' + sp.b + '% · 技 ' + sp.s + '% · 奧 ' + sp.u + '%</span></div>'
                + '<div class="rpg-dps-split-bar">'
                + '  <i class="seg-basic" style="width:' + p.basicPct + '%"></i>'
                + '  <i class="seg-skill" style="width:' + p.skillPct + '%"></i>'
                + '  <i class="seg-ult" style="width:' + p.ultPct + '%"></i>'
                + '</div>'
                + '</div>';

            var rows = snap.members.slice(0, 6);
            var listHtml = '';
            if (!rows.length || snap.totalDmg <= 0) {
                listHtml = '<div class="rpg-dps-empty">尚無戰鬥輸出，開戰後即時統計團隊傷害占比。</div>';
            } else {
                listHtml = '<div class="rpg-dps-list">' + rows.map(function (m, idx) {
                    var clsKind = m.isPlayer ? 'is-player' : (m.kind === 'pet' ? 'is-pet' : (m.kind === 'summon' ? 'is-summon' : 'is-merc'));
                    return '<div class="rpg-dps-row ' + clsKind + '">'
                        + '<div class="rpg-dps-row-top">'
                        + '  <span class="rpg-dps-row-name">' + (idx + 1) + '. ' + escapeHtml(m.name) + '</span>'
                        + '  <span class="rpg-dps-row-num">' + fmtDps(m.dps) + ' (' + m.sharePct.toFixed(1) + '%)</span>'
                        + '</div>'
                        + '<div class="rpg-dps-bar-track"><div class="rpg-dps-bar-fill" style="width:' + Math.max(2, Math.min(100, m.sharePct)) + '%"></div></div>'
                        + '</div>';
                }).join('') + '</div>';
            }

            return kpiHtml + metaLine + splitHtml + listHtml;
        }

        function renderHistoryHtml() {
            var hist = meter.getHistory();
            if (!hist.length) {
                return '<div class="rpg-dps-empty">尚無討伐紀錄。完成討伐或點擊「重置」前將自動留存最近 10 場數據供配裝比較。</div>';
            }
            var items = hist.map(function (h) {
                var outTag = h.outcome === 'victory' ? '<span class="rpg-dps-tag is-win">勝</span>'
                    : (h.outcome === 'defeat' ? '<span class="rpg-dps-tag is-loss">敗</span>' : '<span class="rpg-dps-tag">記</span>');
                var deltaHtml = '';
                if (h.dpsDeltaPct != null) {
                    var up = h.dpsDeltaPct >= 0;
                    deltaHtml = '<span class="rpg-dps-delta ' + (up ? 'is-up' : 'is-dn') + '">' + (up ? '+' : '') + h.dpsDeltaPct.toFixed(1) + '%</span>';
                }
                var hsp = formatIntSplit(h.basicPct, h.skillPct, h.ultPct);
                return '<div class="rpg-dps-hrow">'
                    + '<div class="rpg-dps-hrow-top">'
                    + '  <span class="rpg-dps-hname">' + outTag + ' ' + escapeHtml(h.targetName) + (h.difficultyLabel ? (' · ' + escapeHtml(h.difficultyLabel)) : '') + '</span>'
                    + '  <span class="rpg-dps-hdps">' + fmtDps(h.teamDps) + ' DPS ' + deltaHtml + '</span>'
                    + '</div>'
                    + '<div class="rpg-dps-hsub">耗時 ' + Number(h.elapsedSec || 0).toFixed(1) + 's｜峰值 ' + fmtDps(h.peakDps) + '｜普' + hsp.b + '/技' + hsp.s + '/奧' + hsp.u + '%</div>'
                    + '</div>';
            }).join('');
            return '<div class="rpg-dps-hlist">' + items + '</div>'
                + '<div class="rpg-dps-hfoot"><button type="button" id="rpg-dps-clear-hist" class="rpg-dps-mini-btn">清空本階段紀錄</button></div>';
        }

        function sync(force) {
            if (destroyed) return;
            var nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            if (!force && (nowMs - lastRenderMs) < 250) return;
            lastRenderMs = nowMs;

            if (typeof ctx.resolveLedgerScopeKey === 'function') {
                meter.setScopeKey(ctx.resolveLedgerScopeKey());
            }
            if (engine && engine.player) {
                meter.syncRoster(engine.player, engine.state && engine.state.companions);
            }
            var simNow = (engine && engine.state) ? Number(engine.state.simTimeSec || 0) : 0;
            var snap = meter.getSnapshot(simNow);

            var pillText = fmtDps(snap.avgDps) + '|' + fmtDps(snap.peakDps);
            if (pillText !== lastPillText) {
                lastPillText = pillText;
                if (pillValEl) pillValEl.textContent = fmtDps(snap.avgDps);
                if (pillPeakEl) pillPeakEl.textContent = '峰值 ' + fmtDps(snap.peakDps);
            }

            var histLen = meter.getHistory().length;
            if (tabHistEl) {
                var hLabel = histLen > 0 ? ('紀錄(' + histLen + ')') : '紀錄';
                if (tabHistEl.textContent !== hLabel) tabHistEl.textContent = hLabel;
            }

            if (!expanded || !bodyEl) return;
            var bodySig = activeTab + ':' + snap.version + ':' + Math.floor(snap.elapsedSec * 2) + ':' + histLen + ':' + snap.rollingDps;
            if (!force && bodySig === lastBodySig) return;
            lastBodySig = bodySig;

            if (activeTab === 'history') {
                bodyEl.innerHTML = renderHistoryHtml();
                var clearBtn = bodyEl.querySelector('#rpg-dps-clear-hist');
                if (clearBtn) {
                    clearBtn.addEventListener('click', function () {
                        meter.clearHistory();
                        lastBodySig = '';
                        sync(true);
                    });
                }
            } else {
                bodyEl.innerHTML = renderLiveHtml(snap);
            }
        }

        function resetForMap(mapData) {
            if (destroyed) return;
            var md = mapData || ctx.mapData || {};
            meter.reset({
                targetId: md.bossId || md.id || '',
                targetName: md.title || '',
                isBossHall: !!md.isBossHall
            });
            if (engine && engine.player) {
                meter.syncRoster(engine.player, engine.state && engine.state.companions);
            }
            lastBodySig = '';
            sync(true);
        }

        function onBattleFinished(report) {
            if (destroyed || !report) return null;
            var simNow = (engine && engine.state) ? Number(engine.state.simTimeSec || 0) : 0;
            var res = meter.archiveEncounter({
                battleId: report.battleId || (report.bossId + '_' + Math.round(simNow * 10)),
                bossId: report.bossId,
                bossName: report.bossName,
                difficulty: report.difficulty,
                difficultyLabel: report.difficultyLabel,
                outcome: report.outcome,
                elapsedSec: report.elapsedSec,
                teamDps: report.teamDps
            }, simNow);
            lastBodySig = '';
            sync(true);
            return res && res.entry ? res.entry : null;
        }

        function onPillClick() {
            this.blur();
            toggleOpen();
        }
        function onEtbClick() {
            this.blur();
            toggleOpen();
        }
        function onTabLiveClick() { this.blur(); setTab('live'); }
        function onTabHistClick() { this.blur(); setTab('history'); }
        function onResetClick() {
            this.blur();
            var simNow = (engine && engine.state) ? Number(engine.state.simTimeSec || 0) : 0;
            var snapBefore = meter.getSnapshot(simNow);
            if (snapBefore.totalDmg > 0) {
                meter.archiveEncounter({
                    targetId: snapBefore.targetId || (ctx.mapData && ctx.mapData.id) || 'field',
                    targetName: snapBefore.targetName || (ctx.mapData && ctx.mapData.title) || '自由試跑',
                    outcome: 'manual'
                }, simNow);
            }
            resetForMap(ctx.mapData);
        }
        function onCollapseClick() { this.blur(); setOpen(false); }

        if (pillEl) pillEl.addEventListener('click', onPillClick);
        if (etbBtnEl) etbBtnEl.addEventListener('click', onEtbClick);
        if (tabLiveEl) tabLiveEl.addEventListener('click', onTabLiveClick);
        if (tabHistEl) tabHistEl.addEventListener('click', onTabHistClick);
        if (resetBtnEl) resetBtnEl.addEventListener('click', onResetClick);
        if (collapseBtnEl) collapseBtnEl.addEventListener('click', onCollapseClick);

        function destroy() {
            if (destroyed) return;
            destroyed = true;
            if (pillEl) pillEl.removeEventListener('click', onPillClick);
            if (etbBtnEl) etbBtnEl.removeEventListener('click', onEtbClick);
            if (tabLiveEl) tabLiveEl.removeEventListener('click', onTabLiveClick);
            if (tabHistEl) tabHistEl.removeEventListener('click', onTabHistClick);
            if (resetBtnEl) resetBtnEl.removeEventListener('click', onResetClick);
            if (collapseBtnEl) collapseBtnEl.removeEventListener('click', onCollapseClick);
            if (dockEl && dockEl.parentNode) dockEl.parentNode.removeChild(dockEl);
        }

        sync(true);

        return {
            ingestEvent: function (ev) { if (!destroyed) meter.ingestEvent(ev); },
            resetForMap: resetForMap,
            onBattleFinished: onBattleFinished,
            toggleOpen: toggleOpen,
            setOpen: setOpen,
            setTab: setTab,
            isOpen: function () { return expanded; },
            sync: sync,
            getMeter: function () { return meter; },
            destroy: destroy
        };
    }

    return {
        ROLLING_WINDOW_SEC: ROLLING_WINDOW_SEC,
        HISTORY_MAX: HISTORY_MAX,
        createDpsMeter: createDpsMeter,
        createDpsPanelController: createDpsPanelController
    };
});
