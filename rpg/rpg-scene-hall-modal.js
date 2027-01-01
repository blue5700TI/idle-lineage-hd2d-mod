/** 選王殿堂、連戰祝福、印記商店與正式／練習進場流程。 */
(function (root) {
    'use strict';

    function formatRematchCd(sec) {
        sec = Math.max(0, Math.ceil(Number(sec) || 0));
        var m = Math.floor(sec / 60);
        var s = sec % 60;
        if (m >= 60) return Math.floor(m / 60) + '時' + (m % 60 > 0 ? (m % 60) + '分' : '');
        return m > 0 ? (m + '分' + (s > 0 ? s + '秒' : '')) : (s + '秒');
    }

    function resolveQuickRematchTarget(bossHallApi, ledger, nowMs, opts) {
        var now = (nowMs != null && Number.isFinite(Number(nowMs))) ? Number(nowMs) : Date.now();
        var hasLiveRole = !opts || opts.hasLiveRole !== false;
        var order = (bossHallApi && Array.isArray(bossHallApi.BOSS_ORDER) && bossHallApi.BOSS_ORDER.length)
            ? bossHallApi.BOSS_ORDER : ['blackelder', 'baphomet', 'dk'];
        var catalog = (bossHallApi && bossHallApi.BOSS_CATALOG) || {};
        var mk = function (kind, id, name, diff, formal, disabled, cdSec, label, note) {
            return { kind: kind, bossId: id, bossName: name, difficulty: diff, formal: formal, payTicket: false, useIntel: false, autoSwapEquip: false, disabled: disabled, cdSec: cdSec, label: label, note: note };
        };
        var cleared = [];
        for (var i = 0; i < order.length; i++) {
            var bid = order[i];
            var sp = catalog[bid] || {};
            var rec = (ledger && typeof ledger.getBossRecord === 'function') ? ledger.getBossRecord(bid) : null;
            if (!rec || !(Number(rec.formalClears) > 0)) continue;
            var cdSec = (ledger && typeof ledger.getCooldownLeftSec === 'function') ? Math.max(0, Number(ledger.getCooldownLeftSec(bid, now)) || 0) : 0;
            cleared.push({ id: bid, name: sp.displayName || sp.name || bid, lastAt: Math.max(0, Number(rec.lastFormalClearAt) || 0), cdSec: cdSec, idx: i });
        }
        if (!hasLiveRole || !cleared.length) {
            var fbId = catalog.blackelder ? 'blackelder' : order[0];
            var fbName = (catalog[fbId] && (catalog[fbId].displayName || catalog[fbId].name)) || '黑長者';
            return mk('practice', fbId, fbName, 'practice', false, false, 0, '免費練習' + fbName, hasLiveRole ? '尚未有正式單王通關紀錄，先免費熟悉走位與斷招' : '未載入正式角色，先以免費練習開打');
        }
        cleared.sort(function (a, b) { return (b.lastAt - a.lastAt) || (a.idx - b.idx); });
        var latest = cleared[0];
        if (latest.cdSec <= 0) return mk('rematch', latest.id, latest.name, 'authentic', true, false, 0, '再戰 ' + latest.name, '沿用目前裝備與原版真身直接開戰（不扣急襲金、不耗情報）');
        var alt = cleared.slice(1).find(function (c) { return c.cdSec <= 0; });
        if (alt) return mk('rematch_alt', alt.id, alt.name, 'authentic', true, false, 0, '再戰 ' + alt.name, latest.name + ' 冷卻中，改推薦已就緒的曾通關單王');
        var soonest = cleared.slice().sort(function (a, b) { return (a.cdSec - b.cdSec) || (b.lastAt - a.lastAt); })[0];
        return mk('cooldown', soonest.id, soonest.name, 'authentic', true, true, soonest.cdSec, '最近就緒：' + soonest.name + '（' + formatRematchCd(soonest.cdSec) + '）', '曾正式通關的單王目前皆冷卻中，不自動扣急襲金或消耗情報');
    }

    function createHallModalController(deps) {
        var {
            scene, ui, rpgSfx, showToast, appendLog, translateSyncError, switchMap,
            syncHud, syncModalOpenClass, resetHallTactics, syncBossHallTactics, reshowDefeatReportIfDead,
            bossHallModalEl, bossHallBodyEl, battleReportModalEl, deathBannerEl, sandboxLvBtnEl, syncBtnEl,
            rushBlessingModalEl, rushBlessingTitleEl, rushBlessingSubEl, rushBlessingBodyEl
        } = deps;
        var { engine, saveBridge, hallState, bossHallApi, bossHallLedger, resolveLedgerScopeKey, combatApi, embeddedClient } = scene;
        var { readSandboxPlayerPreset, buildPresetCompanions, readCompanionsFromPlayer } = scene.D;
        var hallEntering = false;

        async function ensureFormalLiveSync() {
            var enabledHere = false;
            if (!saveBridge.getStats().liveSyncEnabled) {
                var enRes = await saveBridge.enableLiveSync();
                if (!enRes || !enRes.ok) {
                    showToast(translateSyncError(enRes && enRes.reason), '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, enabledHere: false, res: enRes || { ok: false, reason: 'live_sync_failed' } };
                }
                enabledHere = true;
                if (engine.setLiveSyncMode) engine.setLiveSyncMode(true);
            }
            if (typeof saveBridge.canWriteLive === 'function') {
                var cwAfter = saveBridge.canWriteLive();
                if (!cwAfter || !cwAfter.ok) {
                    if (enabledHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                    showToast(translateSyncError(cwAfter && cwAfter.reason), '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, enabledHere: false, res: cwAfter || { ok: false, reason: 'not_active_writer' } };
                }
            }
            return { ok: true, enabledHere: enabledHere };
        }

        // 正式進場與練習切換共用角色快照及同行編隊的套用流程。
        function applyPlayerStatsObj(stObj) {
            if (!stObj || !engine || !engine.player) return;
            var p = engine.player;
            p.name = stObj.name || p.name;
            p.avatar = stObj.avatar || p.avatar;
            p.cls = stObj.cls || p.cls;
            p.mastery = stObj.mastery !== undefined ? stObj.mastery : p.mastery;
            p.lv = Math.max(1, Math.floor(Number(stObj.lv) || p.lv));
            p.gold = stObj.gold !== undefined ? Math.max(0, Math.floor(Number(stObj.gold) || 0)) : p.gold;
            p.mhp = Math.max(100, Math.floor(Number(stObj.mhp) || p.mhp));
            p.hp = p.mhp;
            p.mmp = Math.max(40, Math.floor(Number(stObj.mmp) || p.mmp));
            p.mp = p.mmp;
            p.ac = stObj.ac !== undefined ? stObj.ac : p.ac;
            p.dr = stObj.dr !== undefined ? stObj.dr : p.dr;
            p.mr = stObj.mr !== undefined ? stObj.mr : p.mr;
            p.er = stObj.er !== undefined ? stObj.er : (p.er || 0);
            p.resFire = stObj.resFire !== undefined ? stObj.resFire : (p.resFire || 0);
            p.resWater = stObj.resWater !== undefined ? stObj.resWater : (p.resWater || 0);
            p.resEarth = stObj.resEarth !== undefined ? stObj.resEarth : (p.resEarth || 0);
            p.resWind = stObj.resWind !== undefined ? stObj.resWind : (p.resWind || 0);
            p.resNone = stObj.resNone !== undefined ? stObj.resNone : (p.resNone || 0);
            p.hpRegen = stObj.hpRegen !== undefined ? stObj.hpRegen : (p.hpRegen || 3);
            p.mpRegen = stObj.mpRegen !== undefined ? stObj.mpRegen : (p.mpRegen || 2);
            p.isRanged = !!stObj.isRanged;
            p.meleeDmg = stObj.meleeDmg !== undefined ? stObj.meleeDmg : p.meleeDmg;
            p.meleeHit = stObj.meleeHit !== undefined ? stObj.meleeHit : p.meleeHit;
            p.extraHit = stObj.extraHit !== undefined ? stObj.extraHit : (p.extraHit || 0);
            p.extraDmg = stObj.extraDmg !== undefined ? stObj.extraDmg : p.extraDmg;
            p.meleeCrit = stObj.meleeCrit !== undefined ? stObj.meleeCrit : p.meleeCrit;
            p.meleeCritDmg = stObj.meleeCritDmg !== undefined ? stObj.meleeCritDmg : (p.meleeCritDmg || 50);
            p.rangedDmg = stObj.rangedDmg !== undefined ? stObj.rangedDmg : p.rangedDmg;
            p.rangedHit = stObj.rangedHit !== undefined ? stObj.rangedHit : p.rangedHit;
            p.rangedCrit = stObj.rangedCrit !== undefined ? stObj.rangedCrit : p.rangedCrit;
            p.rangedCritDmg = stObj.rangedCritDmg !== undefined ? stObj.rangedCritDmg : p.rangedCritDmg;
            p.int = stObj.int !== undefined ? stObj.int : p.int;
            p.itemSp = stObj.itemSp !== undefined ? stObj.itemSp : (p.itemSp || 0);
            p.magicDmg = stObj.magicDmg !== undefined ? stObj.magicDmg : (p.magicDmg || 0);
            p.magicCrit = stObj.magicCrit !== undefined ? stObj.magicCrit : (p.magicCrit || 0);
            p.magicCritDmg = stObj.magicCritDmg !== undefined ? stObj.magicCritDmg : (p.magicCritDmg || 50);
            p.wpnDmgS = stObj.wpnDmgS !== undefined ? stObj.wpnDmgS : p.wpnDmgS;
            p.wpnDmgL = stObj.wpnDmgL !== undefined ? stObj.wpnDmgL : p.wpnDmgL;
            p.wpnEnMult = stObj.wpnEnMult !== undefined ? stObj.wpnEnMult : (p.wpnEnMult || 1);
            p.finalDmgMult = stObj.finalDmgMult !== undefined ? stObj.finalDmgMult : (p.finalDmgMult || 1);
            p.wpnEle = stObj.wpnEle !== undefined ? stObj.wpnEle : (p.wpnEle || '');
            p.unBonus = !!stObj.unBonus;
            p.isDualBlade = !!stObj.isDualBlade;
            p.isClaw = !!stObj.isClaw;
            p.isCrush = !!stObj.isCrush;
            p.equipExtraAtk = stObj.equipExtraAtk !== undefined ? stObj.equipExtraAtk : (p.equipExtraAtk || 0);
            p.offhandRatio = stObj.offhandRatio !== undefined ? stObj.offhandRatio : (p.offhandRatio || 0);
            p.dmgReduceMult = stObj.dmgReduceMult !== undefined ? stObj.dmgReduceMult : (p.dmgReduceMult || 1);
            p.liveBuffFlags = stObj.liveBuffFlags ? Object.assign({}, stObj.liveBuffFlags) : {};
            p.attackRange = stObj.attackRange !== undefined ? stObj.attackRange : (p.isRanged ? 5.5 : 1.65);
            p.attackIntervalSec = stObj.attackIntervalSec !== undefined ? stObj.attackIntervalSec : p.attackIntervalSec;
            if (stObj.potions !== undefined) p.potions = stObj.potions;
            if (stObj.potId !== undefined) p.potId = stObj.potId;
            if (stObj.potName !== undefined) p.potName = stObj.potName;
            if (stObj.potHealAmount !== undefined) p.potHealAmount = stObj.potHealAmount;
            if (stObj.potCdSec !== undefined) p.potCdSec = stObj.potCdSec;
            if (stObj.autoPotPct !== undefined) p.autoPotPct = stObj.autoPotPct;
            if (typeof engine.applyPlayerProfile === 'function') engine.applyPlayerProfile(stObj);
            if (stObj.hasLivePlayer) p.exp = Math.max(0, Math.floor(Number(stObj.exp) || 0));
            p.nextExp = stObj.hasLivePlayer ? combatApi.nextLevelExp(p.lv, true) : Math.max(100, p.lv * 200);
            p.dead = false;
            if (deathBannerEl) deathBannerEl.style.display = 'none';
            var livePartyNow = stObj.hasLivePlayer ? readCompanionsFromPlayer() : [];
            if (stObj.hasLivePlayer && engine.setCompanions) {
                ui.partyPreset = 'live_party';
                engine.setCompanions(livePartyNow);
                if (scene.sceneRef) {
                    if (scene.sceneRef.queueCompanionAssets) {
                        var addedLive = scene.sceneRef.queueCompanionAssets(livePartyNow, { criticalOnly: false });
                        if (addedLive > 0 && scene.sceneRef._kickLoader) scene.sceneRef._kickLoader();
                    }
                    if (scene.sceneRef.rebuildCompanionVisuals) scene.sceneRef.rebuildCompanionVisuals();
                    if (scene.sceneRef.applyQualityVisuals) scene.sceneRef.applyQualityVisuals(ui.quality);
                }
            } else if (ui.partyPreset !== 'live_party' && engine.setCompanions) {
                var scaledComps = buildPresetCompanions(ui.partyPreset, p.lv);
                engine.setCompanions(scaledComps);
                if (scene.sceneRef) {
                    if (scene.sceneRef.queueCompanionAssets) {
                        var added = scene.sceneRef.queueCompanionAssets(scaledComps, { criticalOnly: false });
                        if (added > 0 && scene.sceneRef._kickLoader) scene.sceneRef._kickLoader();
                    }
                    if (scene.sceneRef.rebuildCompanionVisuals) scene.sceneRef.rebuildCompanionVisuals();
                    if (scene.sceneRef.applyQualityVisuals) scene.sceneRef.applyQualityVisuals(ui.quality);
                }
            }
        }

        function applySandboxPowerTier(tierId, silent) {
            if (saveBridge && saveBridge.getStats().liveSyncEnabled) {
                if (!silent) showToast('正式互通中不可切換測試等級', '#fbbf24');
                return { ok: false, reason: 'live_sync_active' };
            }
            var targetTier = tierId || 'lv55';
            var nextPreset = readSandboxPlayerPreset(targetTier);
            hallState.sandboxPowerTier = nextPreset.powerTier || targetTier;
            applyPlayerStatsObj(nextPreset);
            syncHud();
            if (!silent) {
                var tierDesc = (bossHallApi && bossHallApi.SANDBOX_POWER_PRESETS && bossHallApi.SANDBOX_POWER_PRESETS[hallState.sandboxPowerTier])
                    ? bossHallApi.SANDBOX_POWER_PRESETS[hallState.sandboxPowerTier].label
                    : ('Lv.' + nextPreset.lv);
                showToast('測試戰力已切換為 ' + tierDesc, '#7dd3fc');
                appendLog('已切換測試副本戰力：【' + tierDesc + '】（玩家 Lv.' + nextPreset.lv + ' / HP ' + nextPreset.mhp + '，同行隊伍同步強化）', '#7dd3fc');
            }
            return { ok: true, tier: hallState.sandboxPowerTier, lv: nextPreset.lv };
        }

        function bindEntryControls() {
            if (sandboxLvBtnEl) {
                sandboxLvBtnEl.addEventListener('click', function () {
                    this.blur();
                    var orderT = (bossHallApi && bossHallApi.SANDBOX_POWER_ORDER) ? bossHallApi.SANDBOX_POWER_ORDER : ['lv35', 'lv55', 'lv75'];
                    var curIdx = orderT.indexOf(hallState.sandboxPowerTier || 'lv55');
                    var nextTier = orderT[(curIdx + 1) % orderT.length];
                    applySandboxPowerTier(nextTier, false);
                });
            }

            syncBtnEl.addEventListener('click', async function () {
                if (!saveBridge) return;
                if (hallState.trialLabel) {
                    showToast('試穿沙盒模式固定隔離，無法切為正式互通', '#fbbf24');
                    appendLog('試穿打王沙盒已強制隔離，絕不影響正式存檔。', '#fbbf24');
                    return;
                }
                if (scene.mapData && scene.mapData.isBossHall) {
                    showToast('討伐殿堂場內鎖定正式／練習資格，請返回選王畫面重新進場', '#fbbf24');
                    appendLog('討伐殿堂場內不可切換正式／練習互通（防資格混用與異常回血）。', '#fbbf24');
                    return;
                }
                var cur = saveBridge.getStats();
                if (cur.liveSyncEnabled) {
                    saveBridge.disableLiveSync();
                    if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                    applySandboxPowerTier(hallState.sandboxPowerTier || 'lv55', true);
                    appendLog('已切回隔離測試副本模式（後續戰鬥不寫正式存檔）', '#fde68a');
                } else {
                    var res = await saveBridge.enableLiveSync();
                    if (res.ok) {
                        if (engine.setLiveSyncMode) engine.setLiveSyncMode(true);
                        var liveStat = readSandboxPlayerPreset();
                        applyPlayerStatsObj(liveStat);
                        appendLog('已啟用正式進度雙模式互通（已自動建立快照 #' + (res.snapshotId || 'N/A') + '）', '#4ade80');
                    } else {
                        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-scene] enableLiveSync failed:', res && res.reason);
                        appendLog('無法啟用正式互通：' + translateSyncError(res && res.reason), '#fbbf24');
                    }
                }
                syncHud();
            });
        }

        function formatSecLabel(sec) {
            var s = Math.max(0, Math.ceil(Number(sec) || 0));
            if (s >= 60) return Math.floor(s / 60) + 'm' + (s % 60 > 0 ? (s % 60) + 's' : '');
            return s + 's';
        }

        var PENDING_RUSH_BONUS_PREFIX = 'mod_pending_rush_bonus_v1__';
        var ticketGuardMap = Object.create(null);
        function getPendingRushStorageKey() {
            var scope = (typeof resolveLedgerScopeKey === 'function') ? resolveLedgerScopeKey() : 'default';
            return PENDING_RUSH_BONUS_PREFIX + scope;
        }
        function isRushBonusAlreadyCommitted(runId) {
            try {
                if (!runId || typeof player === 'undefined' || !player || !player.modBossSigils) return false;
                var ids = player.modBossSigils.committedRushIds;
                return Array.isArray(ids) && ids.indexOf(String(runId)) >= 0;
            } catch (e) { return false; }
        }
        function parsePendingRushRaw(raw) {
            if (!raw) return [];
            try {
                var parsed = JSON.parse(raw);
                var arr = Array.isArray(parsed) ? parsed : (parsed && parsed.runId ? [parsed] : []);
                return arr.filter(function (x) { return !!(x && x.runId && x.grantsMap); });
            } catch (e) { return []; }
        }
        function writePendingRushBonusList(list) {
            try {
                if (typeof localStorage === 'undefined') return false;
                var k = getPendingRushStorageKey();
                if (!list || !list.length) localStorage.removeItem(k);
                else localStorage.setItem(k, JSON.stringify(list));
                return true;
            } catch (e) { return false; }
        }
        function loadPendingRushBonusList() {
            var k = getPendingRushStorageKey();
            var merged = [];
            var seen = Object.create(null);
            var addAll = function (arr) {
                for (var i = 0; i < arr.length; i++) {
                    var item = arr[i];
                    var rid = String(item.runId);
                    if (seen[rid]) continue;
                    seen[rid] = true;
                    merged.push(item);
                }
            };
            try {
                if (typeof localStorage !== 'undefined') addAll(parsePendingRushRaw(localStorage.getItem(k)));
            } catch (eLs) {}
            // v6.0.3 P1-3 + v6.0.5 P2-8：遷移舊 sessionStorage 待領紀錄，確認 localStorage 寫入成功後才刪舊資料
            var hadSessionKey = false;
            try {
                if (typeof sessionStorage !== 'undefined') {
                    var oldRaw = sessionStorage.getItem(k);
                    if (oldRaw) {
                        addAll(parsePendingRushRaw(oldRaw));
                        hadSessionKey = true;
                    }
                }
            } catch (eSs) {}
            var cleaned = merged.filter(function (x) { return !isRushBonusAlreadyCommitted(x.runId); });
            if (hadSessionKey || cleaned.length !== merged.length) {
                var savedOk = writePendingRushBonusList(cleaned);
                if (hadSessionKey && savedOk) {
                    try { sessionStorage.removeItem(k); } catch (eRmSs) {}
                }
            }
            return cleaned;
        }
        function savePendingRushBonus(rec) {
            if (!rec || !rec.runId || isRushBonusAlreadyCommitted(rec.runId)) return;
            var list = loadPendingRushBonusList().filter(function (x) { return x.runId !== rec.runId; });
            list.push(rec);
            writePendingRushBonusList(list);
        }
        function clearPendingRushBonus(runId) {
            if (!runId) {
                writePendingRushBonusList([]);
                return;
            }
            var list = loadPendingRushBonusList().filter(function (x) { return x.runId !== runId; });
            writePendingRushBonusList(list);
        }
        function escapeHtml(str) {
            return String(str == null ? '' : str)
                .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        }
        function formatBestSec(val) {
            var n = Number(val);
            return (val != null && val !== '' && Number.isFinite(n) && n > 0) ? (n.toFixed(1) + 's') : '—';
        }
        function renderPendingRushBonusBannerHtml() {
            var list = loadPendingRushBonusList();
            if (!list.length) return '';
            return list.map(function (item) {
                return '<div class="rpg-rush-bonus-box" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">'
                    + '<span>✦ 未入帳全通加碼印記：【' + escapeHtml(item.name || '連戰試煉') + '】</span>'
                    + '<button type="button" data-hall-retry-bonus="' + escapeHtml(item.runId) + '" class="rpg-hall-sigil-btn">立即補領全通印記</button>'
                    + '</div>';
            }).join('');
        }
        async function claimPendingRushBonusByRunId(pend) {
            if (!pend || !pend.runId || !pend.grantsMap || !saveBridge || typeof saveBridge.grantRushBonusSigils !== 'function') {
                return { ok: false, reason: 'no_bridge' };
            }
            if (typeof saveBridge.canEnterLive === 'function') {
                var cwP = saveBridge.canEnterLive();
                if (!cwP || !cwP.ok) return cwP || { ok: false, reason: 'not_active_writer' };
            }
            var wasLive = !!(saveBridge.getStats && saveBridge.getStats().liveSyncEnabled);
            var enabledHere = false;
            if (!wasLive) {
                var enP = await saveBridge.enableLiveSync({ skipSnapshot: true });
                if (!enP || !enP.ok) return enP || { ok: false, reason: 'sandbox_mode' };
                enabledHere = true;
            }
            try {
                var rP = saveBridge.grantRushBonusSigils(pend.runId, pend.grantsMap);
                if (rP && (rP.ok || rP.reason === 'already_committed')) {
                    clearPendingRushBonus(pend.runId);
                    if (rP.ok && bossHallLedger && typeof bossHallLedger.recordRushVictory === 'function') {
                        bossHallLedger.recordRushVictory(pend.rushId, pend.difficulty || 'authentic', pend.totalElapsedSec || 0, Date.now(), true);
                    }
                }
                return rP;
            } finally {
                if (enabledHere && saveBridge && typeof saveBridge.disableLiveSync === 'function') {
                    saveBridge.disableLiveSync();
                }
            }
        }

        function enterRushStage(stageIdx, carryVitals) {
            var rush = hallState.activeRush;
            if (!rush || !Array.isArray(rush.bosses) || stageIdx < 0 || stageIdx >= rush.bosses.length) return false;
            var bId = rush.bosses[stageIdx];
            rush.stageIndex = stageIdx;
            rush.stageSettled = false;
            var activeMercCnt = (engine && engine.state && Array.isArray(engine.state.companions))
                ? engine.state.companions.filter(function (c) { return c && c.kind === 'merc' && c.state !== combatApi.COMPANION_STATES.DOWNED; }).length
                : 0;
            var aggForComp = (bossHallApi && typeof bossHallApi.aggregateRushBlessings === 'function')
                ? bossHallApi.aggregateRushBlessings(rush.blessings)
                : { stageHealBonusPct: 0 };
            var compHealRatio = 0.35 + (aggForComp.stageHealBonusPct || 0);
            // 過關時復活重傷同伴至 70% 血量，存活同伴同步套用 35% + 祝福過關額外回血
            if (stageIdx > 0 && engine && engine.state && Array.isArray(engine.state.companions)) {
                for (var ci = 0; ci < engine.state.companions.length; ci++) {
                    var cm = engine.state.companions[ci];
                    if (!cm) continue;
                    if (cm.state === combatApi.COMPANION_STATES.DOWNED) {
                        cm.state = combatApi.COMPANION_STATES.FOLLOW;
                        cm.hp = Math.max(1, Math.round((cm.mhp || 100) * 0.70));
                    } else {
                        cm.hp = Math.min(cm.mhp || 100, Math.round((cm.hp || 1) + (cm.mhp || 100) * compHealRatio));
                    }
                }
            }
            var bossLootOpts = {
                difficulty: rush.difficulty,
                heroicBonusRoll: rush.difficulty === 'heroic',
                pityTriggered: false,
                partyDropMult: Math.min(8, 1 + activeMercCnt),
                relicDropX2: !!(typeof mainPlayerHasEquippedEffect === 'function' && mainPlayerHasEquippedEffect('relicDropX2'))
            };
            var rushPayload = {
                runId: rush.runId,
                rushId: rush.rushId,
                stageIndex: stageIdx,
                stageTotal: rush.stageTotal,
                blessings: rush.blessings.slice(),
                carryVitals: carryVitals || null
            };
            switchMap('boss_hall', 1, null, null, {
                bossId: bId,
                difficulty: rush.difficulty,
                formalMode: rush.formalMode,
                oaths: rush.oaths.slice(),
                rush: rushPayload,
                lootOpts: bossLootOpts
            });
            if (engine.setAutoCombat) engine.setAutoCombat(true);
            var bossSpawned = (engine.state && engine.state.mobs || []).find(function (mm) { return mm && mm.role === 'boss' && mm.state !== combatApi.MOB_STATES.DEAD; });
            if (bossSpawned) engine.dispatchCommand({ type: 'select_mob', mobUid: bossSpawned.uid });
            try {
                resetHallTactics();
                syncBossHallTactics(true);
            } catch (e) {}
            appendLog('【' + rush.name + '】第 ' + (stageIdx + 1) + ' / ' + rush.stageTotal + ' 關開戰！目標：' + (bossHallApi.getBossSpec(bId).displayName || bId), '#fde047');
            syncHud();
            return true;
        }

        async function startBossRush(rushId, difficulty, formalMode, payTicket, oathIdsOverride) {
            if (hallEntering) return { ok: false, reason: 'entering_in_progress' };
            hallEntering = true;
            var enabledLiveHere = false;
            try {
                var rushCatalog = bossHallApi && bossHallApi.BOSS_RUSH_CATALOG;
                var spec = rushCatalog && (rushCatalog[rushId] || rushCatalog.trio);
                if (!spec) return { ok: false, reason: 'rush_not_found' };
                var diff = difficulty || hallState.selectedDifficulty || 'practice';
                // P2-4：無論正式或練習模式，一律拒收非法難度參數
                if (diff !== 'practice' && diff !== 'authentic' && diff !== 'heroic') {
                    showToast(translateSyncError('invalid_difficulty'), '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, reason: 'invalid_difficulty' };
                }
                var wantFormal = !!formalMode;
                // P1-4 / P1-B：依路線各自記錄防重入時間鎖，交錯呼叫（三王→單王→三王）同樣擋下雙扣
                if (wantFormal && payTicket) {
                    var nowTkMs = Date.now();
                    var tkGuardKey = 'rush:' + spec.id + ':' + diff;
                    if (ticketGuardMap[tkGuardKey] && (nowTkMs - ticketGuardMap[tkGuardKey]) < 800) {
                        return { ok: false, reason: 'entering_in_progress' };
                    }
                    ticketGuardMap[tkGuardKey] = nowTkMs;
                }
                if (wantFormal && hallState.trialLabel) {
                    showToast('試穿沙盒僅限隔離練習，不可正式連戰領獎', '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, reason: 'trial_mode_isolated' };
                }
                var localHasLiveRole = !!(typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel);
                var rawOaths = Array.isArray(oathIdsOverride) ? oathIdsOverride : (Array.isArray(hallState.selectedOaths) ? hallState.selectedOaths : []);
                var activeOaths = (bossHallApi && typeof bossHallApi.normalizeOathIds === 'function')
                    ? bossHallApi.normalizeOathIds(rawOaths, diff)
                    : [];

                if (wantFormal) {
                    if (localHasLiveRole && Number((typeof player !== 'undefined' && player && player.lv) || 1) < 15) { showToast('角色達 Lv.15 開放正式討伐，請先以無傷練習體驗', '#fbbf24'); reshowDefeatReportIfDead(); return { ok: false, reason: 'level_too_low' }; }
                    if (diff === 'practice') {
                        showToast('體驗版限免費練習，正式連戰請選原版真身或英雄強化', '#fbbf24');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'practice_tier_no_formal_loot' };
                    }
                    if (!saveBridge) {
                        showToast('正式存檔橋接尚未就緒', '#fbbf24');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'no_bridge' };
                    }
                    // P1-3：每次正式開場一律透過 canEnterLive 重新驗權（攔截沙盒／失鎖／陳舊分頁／陣亡）
                    if (typeof saveBridge.canEnterLive === 'function') {
                        var cwRush = saveBridge.canEnterLive();
                        if (!cwRush || !cwRush.ok) {
                            showToast(translateSyncError(cwRush && cwRush.reason), '#fbbf24');
                            reshowDefeatReportIfDead();
                            return cwRush || { ok: false, reason: 'not_active_writer' };
                        }
                    }
                    if (bossHallLedger && typeof bossHallLedger.setScopeKey === 'function') {
                        bossHallLedger.setScopeKey(resolveLedgerScopeKey());
                    }
                    // P0-2 / P2-4：先驗冷卻與餘額，全部通過後才啟用正式互通與執行帳本／扣款
                    var needRushTicketPay = false;
                    var rushCostToPay = 0;
                    if (bossHallLedger && typeof bossHallLedger.canEnterRushFormal === 'function') {
                        var lpGold = (typeof player !== 'undefined' && player && player.cls) ? (Number(player.gold) || 0) : 0;
                        var rGate = bossHallLedger.canEnterRushFormal(spec.id, diff, Date.now(), lpGold);
                        if (!rGate.ok) {
                            if (rGate.reason === 'cooldown_active') {
                                rushCostToPay = rGate.rushTicketGold || rGate.ticketGold;
                                if (!payTicket) {
                                    showToast('連戰冷卻尚餘 ' + formatSecLabel(rGate.cooldownLeftSec) + '（可付 ' + rushCostToPay.toLocaleString() + ' 金急襲或免費練習）', '#fbbf24');
                                    reshowDefeatReportIfDead();
                                    return rGate;
                                }
                                if (lpGold < rushCostToPay) {
                                    showToast(translateSyncError('insufficient_gold', rushCostToPay), '#f87171');
                                    reshowDefeatReportIfDead();
                                    return { ok: false, reason: 'insufficient_gold', needGold: rushCostToPay };
                                }
                                needRushTicketPay = true;
                            } else {
                                showToast(translateSyncError(rGate.reason), '#fbbf24');
                                reshowDefeatReportIfDead();
                                return rGate;
                            }
                        }
                    }
                    var syncR = await ensureFormalLiveSync();
                    if (!syncR.ok) return syncR.res;
                    enabledLiveHere = syncR.enabledHere;
                    if (needRushTicketPay) {
                        // P1-2：先寫入帳本急襲次數，成功才扣金幣落盤；扣金失敗只還原帳本，徹底避免二次退款存檔失敗導致少金！
                        var tkRes = (bossHallLedger && typeof bossHallLedger.consumeRushModeTicket === 'function')
                            ? bossHallLedger.consumeRushModeTicket(spec.id, Date.now())
                            : { ok: true };
                        if (tkRes && tkRes.ok === false) {
                            if (enabledLiveHere) {
                                saveBridge.disableLiveSync();
                                if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                            }
                            showToast(translateSyncError(tkRes.reason || 'ledger_save_failed'), '#f87171');
                            reshowDefeatReportIfDead();
                            return tkRes;
                        }
                        var ded = saveBridge.deductGoldForTicket(rushCostToPay, 'boss_rush_' + spec.id);
                        if (!ded.ok) {
                            if (tkRes && tkRes.prevSnapshot && bossHallLedger && typeof bossHallLedger.restoreRushModeTicket === 'function') {
                                bossHallLedger.restoreRushModeTicket(spec.id, tkRes.prevSnapshot);
                            }
                            if (enabledLiveHere) {
                                saveBridge.disableLiveSync();
                                if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                            }
                            showToast(translateSyncError(ded.reason, rushCostToPay), '#f87171');
                            reshowDefeatReportIfDead();
                            return ded;
                        }
                        appendLog('已支付 ' + rushCostToPay.toLocaleString() + ' 金幣急襲門票進入【' + spec.name + '】！', '#fde047');
                    }
                } else if (saveBridge && saveBridge.getStats().liveSyncEnabled && localHasLiveRole) {
                    saveBridge.disableLiveSync();
                    if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                }

                if (localHasLiveRole) {
                    var syncedNow = readSandboxPlayerPreset();
                    applyPlayerStatsObj(syncedNow);
                    if (syncedNow.avatar || syncedNow.wpnKey || syncedNow.morph !== undefined) {
                        ui.appearance.avatar = syncedNow.avatar || ui.appearance.avatar;
                        ui.appearance.wpnKey = syncedNow.wpnKey || ui.appearance.wpnKey;
                        ui.appearance.morph = syncedNow.morph || null;
                    }
                    if (embeddedClient && typeof document !== 'undefined' && document.documentElement) {
                        document.documentElement.classList.add('l1-rpg-live-buffs');
                        try { if (typeof renderStatusIconBar === 'function') renderStatusIconBar(); } catch (eBarR) {}
                    }
                }
                hallState.selectedRushId = spec.id;
                hallState.selectedDifficulty = diff;
                hallState.formalEntry = wantFormal;
                hallState.selectedOaths = activeOaths.slice();
                engine.player.unlimitedPracticePot = !wantFormal && localHasLiveRole;
                engine.player.dead = false;
                engine.player.hp = engine.player.mhp;
                engine.player.mp = engine.player.mmp;

                hallState.activeToi = null;
                hallState.activeRush = {
                    runId: 'rush_' + spec.id + '_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
                    rushId: spec.id,
                    name: spec.name,
                    bosses: spec.bosses.slice(),
                    difficulty: diff,
                    formalMode: wantFormal,
                    oaths: activeOaths.slice(),
                    stageIndex: 0,
                    stageTotal: spec.bosses.length,
                    blessings: [],
                    totalElapsedSec: 0,
                    stagesCleared: 0,
                    stageSettled: false,
                    cooldownStarted: false,
                    hadCommitFailure: false,
                    hadLedgerFailure: false
                };
                if (scene.modeCtrl && typeof scene.modeCtrl.emitAdventureLog === 'function') scene.modeCtrl.emitAdventureLog('【討伐出發】開啟連戰試煉・' + spec.name + '（' + (diff === 'heroic' ? '英雄高難' : (wantFormal ? '正式原味' : '練習')) + '）', { isSandbox: !wantFormal });
                enterRushStage(0, null);
                return { ok: true, rushId: spec.id, difficulty: diff, formalMode: wantFormal };
            } finally {
                hallEntering = false;
            }
        }

        function openRushBlessingModal(clearedReport) {
            var rush = hallState.activeRush;
            if (!rush || !rushBlessingModalEl || !rushBlessingBodyEl || !bossHallApi) return;
            var modalRunId = rush.runId;
            var modalStageIdx = rush.stageIndex;
            var nextIdx = rush.stageIndex + 1;
            var nextBossId = rush.bosses[nextIdx];
            var nextSpec = bossHallApi.getBossSpec(nextBossId);
            var aggNow = typeof bossHallApi.aggregateRushBlessings === 'function' ? bossHallApi.aggregateRushBlessings(rush.blessings) : { stageHealBonusPct: 0 };
            var hpHealPctShow = Math.round((0.35 + (aggNow.stageHealBonusPct || 0)) * 100);
            var healSubTxt = hpHealPctShow > 35
                ? ('全隊整補 ' + hpHealPctShow + '% 血量／35% 魔力')
                : '全隊整補 35% 血魔';
            if (rushBlessingBodyEl) rushBlessingBodyEl.className = 'rpg-rush-pick-grid';
            if (rushBlessingTitleEl) {
                rushBlessingTitleEl.textContent = '第 ' + (rush.stageIndex + 1) + ' / ' + rush.stageTotal + ' 關通關！選擇一項天堂祝福';
            }
            if (rushBlessingSubEl) {
                rushBlessingSubEl.textContent = healSubTxt + '｜下一關：' + (nextSpec ? nextSpec.displayName : nextBossId);
            }
            var choices = typeof bossHallApi.rollRushBlessingChoices === 'function'
                ? bossHallApi.rollRushBlessingChoices(rush.blessings, Math.random, 3)
                : [];
            rushBlessingBodyEl.innerHTML = choices.map(function (bl) {
                return '<button type="button" class="rpg-rush-card" data-rush-pick="' + bl.id + '">'
                    + '<span class="rpg-rush-card-tag" style="color:' + (bl.color || '#fde047') + '">' + (bl.tag || '祝福') + '</span>'
                    + '<div class="rpg-rush-card-name">' + bl.name + '</div>'
                    + '<div class="rpg-rush-card-desc">' + bl.shortDesc + '</div>'
                    + '<div class="rpg-rush-card-cta">裝備此祝福並進入下一關</div>'
                    + '</button>';
            }).join('');

            var cardPicked = false;
            rushBlessingBodyEl.querySelectorAll('[data-rush-pick]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    // P1-4：嚴格檢核單次選卡鎖、runId 與關次，杜絕雙擊兩張卡或舊卡跳過新場首關
                    if (cardPicked || !ui.rushModalOpen) return;
                    var curRush = hallState.activeRush;
                    if (!curRush || curRush.runId !== modalRunId || curRush.stageIndex !== modalStageIdx) return;
                    cardPicked = true;
                    rushBlessingBodyEl.innerHTML = '';
                    var pickId = btn.getAttribute('data-rush-pick');
                    var chosen = choices.find(function (c) { return c.id === pickId; }) || choices[0];
                    if (chosen) {
                        curRush.blessings.push(chosen.id);
                        rpgSfx.playCue('victory_fanfare');
                        appendLog('已領取天堂祝福【' + chosen.name + '】：' + chosen.shortDesc, chosen.color || '#fde047');
                    }
                    rushBlessingModalEl.style.display = 'none';
                    ui.rushModalOpen = false;
                    syncModalOpenClass();
                    var aggAfter = typeof bossHallApi.aggregateRushBlessings === 'function' ? bossHallApi.aggregateRushBlessings(curRush.blessings) : { stageHealBonusPct: 0 };
                    var instPct = (chosen && chosen.effect && chosen.effect.instantHealPct) ? chosen.effect.instantHealPct : 0;
                    var hpGainPct = 0.35 + (aggAfter.stageHealBonusPct || 0) + instPct;
                    var mpGainPct = 0.35 + instPct;
                    var p = engine.player;
                    var carryHp = Math.min(p.mhp || 100, Math.round((p.hp || 1) + (p.mhp || 100) * hpGainPct));
                    var carryMp = Math.min(p.mmp || 100, Math.round((p.mp || 0) + (p.mmp || 100) * mpGainPct));
                    enterRushStage(nextIdx, { hp: carryHp, mp: carryMp, potions: p.potions });
                });
            });

            ui.rushModalOpen = true;
            rushBlessingModalEl.style.display = 'flex';
            syncModalOpenClass();
        }

        async function enterBossHall(bossId, difficulty, formalMode, payTicket, oathIdsOverride, useIntel) {
            if (hallEntering) return { ok: false, reason: 'entering_in_progress' };
            hallEntering = true;
            var enabledLiveHere = false;
            try {
                var bId = bossId || hallState.selectedBossId || 'blackelder';
                if (bId === 'windwood_siege' || bId === 'kent_siege') { showToast('攻守城戰請由攻守城戰入口開啟', '#fbbf24'); reshowDefeatReportIfDead(); return { ok: false, reason: 'use_siege_entry' }; }
                var diff = difficulty || hallState.selectedDifficulty || 'practice';
                // P2-4：無論正式或練習模式，一律拒收非法難度參數
                if (diff !== 'practice' && diff !== 'authentic' && diff !== 'heroic') {
                    showToast(translateSyncError('invalid_difficulty'), '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, reason: 'invalid_difficulty' };
                }
                var wantFormal = !!formalMode;
                var wantIntel = !!useIntel;
                if (wantFormal && payTicket) {
                    var nowSingleTk = Date.now();
                    var singleTkKey = 'boss:' + bId + ':' + diff;
                    if (ticketGuardMap[singleTkKey] && (nowSingleTk - ticketGuardMap[singleTkKey]) < 800) {
                        return { ok: false, reason: 'entering_in_progress' };
                    }
                    ticketGuardMap[singleTkKey] = nowSingleTk;
                }
                var rawOaths = Array.isArray(oathIdsOverride) ? oathIdsOverride : (Array.isArray(hallState.selectedOaths) ? hallState.selectedOaths : []);
                var activeOaths = (bossHallApi && typeof bossHallApi.normalizeOathIds === 'function')
                    ? bossHallApi.normalizeOathIds(rawOaths, diff)
                    : [];
                if (wantFormal && hallState.trialLabel) {
                    showToast('試穿沙盒僅限隔離練習，不可正式領獎', '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, reason: 'trial_mode_isolated' };
                }
                var localHasLiveRole = !!(typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel);

                // P0 守衛：先驗權限、冷卻與門票扣款，未通過前絕不提前開啟正式互通或覆寫角色血量，防止免費原地復活與異常啟用互通！
                if (wantFormal) {
                    if (localHasLiveRole && Number((typeof player !== 'undefined' && player && player.lv) || 1) < 15) { showToast('角色達 Lv.15 開放正式討伐，請先以無傷練習體驗', '#fbbf24'); reshowDefeatReportIfDead(); return { ok: false, reason: 'level_too_low' }; }
                    if (diff === 'practice') {
                        showToast('體驗版限免費練習，正式討伐請選原版真身或英雄強化', '#fbbf24');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'practice_tier_no_formal_loot' };
                    }
                    if (!saveBridge) {
                        showToast('正式存檔橋接尚未就緒', '#fbbf24');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'no_bridge' };
                    }
                    if (typeof saveBridge.canEnterLive === 'function') {
                        var cwBoss = saveBridge.canEnterLive();
                        if (!cwBoss || !cwBoss.ok) {
                            showToast(translateSyncError(cwBoss && cwBoss.reason), '#fbbf24');
                            reshowDefeatReportIfDead();
                            return cwBoss || { ok: false, reason: 'not_active_writer' };
                        }
                    }
                    if (bossHallLedger && typeof bossHallLedger.setScopeKey === 'function') {
                        bossHallLedger.setScopeKey(resolveLedgerScopeKey());
                    }
                    var needSingleIntel = false;
                    var needSingleTicket = false;
                    var singleRushCost = 0;
                    if (bossHallLedger) {
                        var lpGold = (typeof player !== 'undefined' && player && player.cls) ? (Number(player.gold) || 0) : 0;
                        var gate = bossHallLedger.canEnterFormal(bId, diff, Date.now(), lpGold);
                        if (!gate.ok) {
                            if (gate.reason === 'cooldown_active') {
                                singleRushCost = gate.rushTicketGold || gate.ticketGold;
                                if (wantIntel) {
                                    needSingleIntel = true;
                                } else if (!payTicket) {
                                    showToast('冷卻尚餘 ' + formatSecLabel(gate.cooldownLeftSec) + '（可付 ' + singleRushCost.toLocaleString() + ' 金急襲或使用王蹤情報）', '#fbbf24');
                                    reshowDefeatReportIfDead();
                                    return gate;
                                } else {
                                    if (lpGold < singleRushCost) {
                                        showToast(translateSyncError('insufficient_gold', singleRushCost), '#f87171');
                                        reshowDefeatReportIfDead();
                                        return { ok: false, reason: 'insufficient_gold', needGold: singleRushCost };
                                    }
                                    needSingleTicket = true;
                                }
                            } else {
                                showToast(translateSyncError(gate.reason), '#fbbf24');
                                reshowDefeatReportIfDead();
                                return gate;
                            }
                        }
                    }
                    var syncB = await ensureFormalLiveSync();
                    if (!syncB.ok) return syncB.res;
                    enabledLiveHere = syncB.enabledHere;
                    if (needSingleIntel) {
                        if (typeof saveBridge.consumeBossIntel !== 'function') {
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast('王蹤情報模組未就緒', '#f87171');
                            reshowDefeatReportIfDead();
                            return { ok: false, reason: 'no_boss_intel' };
                        }
                        var intelRes = saveBridge.consumeBossIntel(bId);
                        if (!intelRes || !intelRes.ok) {
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast(translateSyncError(intelRes && intelRes.reason), '#f87171');
                            reshowDefeatReportIfDead();
                            return intelRes || { ok: false, reason: 'no_boss_intel' };
                        }
                        appendLog('已使用【王蹤情報】免費跳過冷卻進入正式討伐！', '#7dd3fc');
                    } else if (needSingleTicket) {
                        var sTkRes = (bossHallLedger && typeof bossHallLedger.consumeRushTicket === 'function')
                            ? bossHallLedger.consumeRushTicket(bId, Date.now())
                            : { ok: true };
                        if (sTkRes && sTkRes.ok === false) {
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast(translateSyncError(sTkRes.reason || 'ledger_save_failed'), '#f87171');
                            reshowDefeatReportIfDead();
                            return sTkRes;
                        }
                        var ded = saveBridge.deductGoldForTicket(singleRushCost, 'boss_hall_' + bId);
                        if (!ded.ok) {
                            if (sTkRes && sTkRes.prevSnapshot && bossHallLedger && typeof bossHallLedger.restoreRushTicket === 'function') {
                                bossHallLedger.restoreRushTicket(bId, sTkRes.prevSnapshot);
                            }
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast(translateSyncError(ded.reason, singleRushCost), '#f87171');
                            reshowDefeatReportIfDead();
                            return ded;
                        }
                        appendLog('已支付 ' + singleRushCost.toLocaleString() + ' 金幣急襲門票進入正式討伐！', '#fde047');
                    }
                } else if (saveBridge && saveBridge.getStats().liveSyncEnabled && localHasLiveRole) {
                    saveBridge.disableLiveSync();
                    if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                }

                // 通過全部閘門後才套用本尊數值、外觀與血量
                if (localHasLiveRole) {
                    var syncedNow = readSandboxPlayerPreset();
                    applyPlayerStatsObj(syncedNow);
                    if (syncedNow.avatar || syncedNow.wpnKey || syncedNow.morph !== undefined) {
                        ui.appearance.avatar = syncedNow.avatar || ui.appearance.avatar;
                        ui.appearance.wpnKey = syncedNow.wpnKey || ui.appearance.wpnKey;
                        ui.appearance.morph = syncedNow.morph || null;
                    }
                    if (embeddedClient && typeof document !== 'undefined' && document.documentElement) {
                        document.documentElement.classList.add('l1-rpg-live-buffs');
                        try { if (typeof renderStatusIconBar === 'function') renderStatusIconBar(); } catch (eBar2) {}
                    }
                }
                hallState.activeToi = null;
                hallState.selectedBossId = bId;
                hallState.selectedDifficulty = diff;
                hallState.formalEntry = wantFormal;
                hallState.selectedOaths = activeOaths.slice();
                engine.player.unlimitedPracticePot = !wantFormal && localHasLiveRole;
                var liveNow = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
                if (!wantFormal && !liveNow && !localHasLiveRole && !hallState.trialLabel) {
                    if (bossHallApi && bossHallApi.recommendedSandboxTier && bossHallApi.SANDBOX_POWER_ORDER) {
                        var orderT = bossHallApi.SANDBOX_POWER_ORDER;
                        var recTier = bossHallApi.recommendedSandboxTier(diff, bId);
                        if (orderT.indexOf(hallState.sandboxPowerTier || 'lv55') < orderT.indexOf(recTier)) {
                            applySandboxPowerTier(recTier, true);
                            var rPreset = bossHallApi.SANDBOX_POWER_PRESETS[recTier];
                            if (rPreset) showToast('已自動調整測試戰力至 ' + rPreset.label, '#7dd3fc');
                        }
                    }
                    if (engine.player.dead || engine.player.hp < engine.player.mhp * 0.6) {
                        engine.player.dead = false;
                        engine.player.hp = engine.player.mhp;
                        engine.player.mp = engine.player.mmp;
                    }
                } else if (engine.player.dead || !wantFormal) {
                    engine.player.dead = false;
                    engine.player.hp = engine.player.mhp;
                    engine.player.mp = engine.player.mmp;
                }
                var enterGate = bossHallLedger ? bossHallLedger.canEnterFormal(bId, diff, Date.now(), 0) : null;
                // 與原版對齊：掉寶人數倍率只計存活傭兵（不含寵物／召喚獸）
                var activeMercCnt = (engine && engine.state && Array.isArray(engine.state.companions))
                    ? engine.state.companions.filter(function (c) { return c && c.kind === 'merc' && c.state !== combatApi.COMPANION_STATES.DOWNED; }).length
                    : 0;
                var bossLootOpts = {
                    difficulty: diff,
                    heroicBonusRoll: diff === 'heroic',
                    pityTriggered: !!(wantFormal && diff === 'heroic' && enterGate && enterGate.pityReady),
                    partyDropMult: Math.min(8, 1 + activeMercCnt),
                    relicDropX2: !!(typeof mainPlayerHasEquippedEffect === 'function' && mainPlayerHasEquippedEffect('relicDropX2'))
                };
                switchMap('boss_hall', 1, null, null, { bossId: bId, difficulty: diff, formalMode: wantFormal, oaths: activeOaths, lootOpts: bossLootOpts });
                // P2-1：正式進場開戰時改讀已匯出之 listPresets(player) 的 isActive 方案並記憶給此王
                try {
                    if (localHasLiveRole && !hallState.trialLabel && root.MOD_EQUIP_PRESETS
                        && typeof root.MOD_EQUIP_PRESETS.rememberBossPreset === 'function'
                        && typeof root.MOD_EQUIP_PRESETS.listPresets === 'function') {
                        var epListNow = root.MOD_EQUIP_PRESETS.listPresets(player) || [];
                        var activeEp = epListNow.find(function (x) { return x && x.isActive; });
                        if (activeEp && activeEp.id) {
                            root.MOD_EQUIP_PRESETS.rememberBossPreset(bId, activeEp.id);
                        }
                    }
                } catch (eBm) {}
                // 開戰進殿堂預設自動鎖王平 A（可隨時點魔龍頭或按 0／WASD 接管）
                if (engine.setAutoCombat) engine.setAutoCombat(true);
                var bossSpawned = (engine.state && engine.state.mobs || []).find(function (mm) { return mm && mm.role === 'boss' && mm.state !== combatApi.MOB_STATES.DEAD; });
                if (bossSpawned) engine.dispatchCommand({ type: 'select_mob', mobUid: bossSpawned.uid });
                if (scene.modeCtrl && typeof scene.modeCtrl.emitAdventureLog === 'function') scene.modeCtrl.emitAdventureLog('【討伐出發】帶隊前往' + ((bossHallApi && bossHallApi.getBossSpec && bossHallApi.getBossSpec(bId) && bossHallApi.getBossSpec(bId).name) || bId) + '（' + (diff === 'heroic' ? '英雄高難' : (wantFormal ? '正式原味' : '練習')) + '）', { isSandbox: !wantFormal });
                try {
                    resetHallTactics();
                    syncBossHallTactics(true);
                } catch (e) {}
                syncHud();
                return { ok: true, bossId: bId, difficulty: diff, formalMode: wantFormal };
            } finally {
                hallEntering = false;
            }
        }

        var BOSS_ACCENTS = {
            blackelder: '#a855f7',
            baphomet: '#ef4444',
            dk: '#f97316',
            elder: '#38bdf8',
            kurt: '#cbd5e1',
            giltas: '#e11d48',
            antaras: '#22c55e',
            fafurion: '#38bdf8',
            lindvior: '#a78bfa',
            valakas: '#f97316'
        };
        function resolveBossAccent(bossId) {
            var sp = (bossHallApi && bossHallApi.BOSS_CATALOG && bossHallApi.BOSS_CATALOG[bossId]) || null;
            return (sp && sp.accentColor) || BOSS_ACCENTS[bossId] || '#f59e0b';
        }

        function renderBossHallModal() {
            if (!bossHallBodyEl || !bossHallApi) return;
            if (bossHallLedger && typeof bossHallLedger.setScopeKey === 'function') {
                bossHallLedger.setScopeKey(resolveLedgerScopeKey());
            }
            var localHasLiveRole = !!(typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel);
            var lpGold = (typeof player !== 'undefined' && player && player.cls) ? (Number(player.gold) || 0) : null;
            var whItems = [];
            try {
                if (typeof loadWarehouse === 'function') {
                    var whObj = loadWarehouse();
                    if (whObj && Array.isArray(whObj.items)) whItems = whObj.items;
                }
            } catch (eWh0) {}

            var hallMode = (hallState.hallMode === 'rush' || hallState.hallMode === 'chronicle' || hallState.hallMode === 'toi' || hallState.hallMode === 'siege') ? hallState.hallMode : 'single';
            var hallFooterHtml = '<div class="rpg-hall-footer">'
                + '<span style="font-size:11px;color:#9c907b">想散步、測試變身外觀或技能特效？</span>'
                + '<button type="button" id="rpg-hall-free-roam" style="background:#14532d;color:#dcfce7;border:1px solid #4ade80;border-radius:0;padding:6px 14px;cursor:pointer;font-size:12px;font-weight:700">自由試跑／變身展示（說話之島村外）</button>'
                + '</div>';
            var modeTabsHtml = '<div class="rpg-hall-mode-tabs">'
                + '<button type="button" id="rpg-hall-mode-single" class="rpg-hall-mode-tab' + (hallMode === 'single' ? ' is-on' : '') + '">單王討伐（' + (bossHallApi.BOSS_ORDER ? bossHallApi.BOSS_ORDER.length : 10) + ' 王）</button>'
                + '<button type="button" id="rpg-hall-mode-rush" class="rpg-hall-mode-tab' + (hallMode === 'rush' ? ' is-on' : '') + '">連戰試煉（3 選 1 祝福）</button>'
                + '<button type="button" id="rpg-hall-mode-toi" class="rpg-hall-mode-tab' + (hallMode === 'toi' ? ' is-on' : '') + '">傲慢之塔（7 層遠征）</button>'
                + '<button type="button" id="rpg-hall-mode-siege" class="rpg-hall-mode-tab' + (hallMode === 'siege' ? ' is-on' : '') + '">攻守城戰（肯特／風木）</button>'
                + '<button type="button" id="rpg-hall-mode-chronicle" class="rpg-hall-mode-tab' + (hallMode === 'chronicle' ? ' is-on' : '') + '">亞丁英靈名冊</button>'
                + '</div>';
            var makeTopbarHtml = function (emptyLabel) {
                return '<div class="rpg-hall-topbar">' + modeTabsHtml
                    + '<span class="rpg-hall-gold-pill">' + (lpGold != null ? ('正式角色金幣：' + lpGold.toLocaleString()) : emptyLabel) + '</span></div>';
            };
            var renderOathsDetailsHtml = function (oaths, leftHtml, rightHtml) {
                return '<details id="rpg-hall-oaths" class="rpg-hall-oaths"' + (hallState.oathsFoldOpen ? ' open' : '') + '>'
                    + '<summary class="rpg-hall-oaths-head" style="cursor:pointer"><span>' + leftHtml + '</span><span>' + rightHtml + '</span></summary>'
                    + '<div class="rpg-hall-oaths-list" style="margin-top:5px">'
                    + bossHallApi.OATH_ORDER.map(function (oid) {
                        var od = bossHallApi.OATH_CATALOG[oid];
                        if (!od) return '';
                        var isOn = oaths.indexOf(oid) >= 0;
                        return '<button type="button" data-hall-oath="' + oid + '" class="rpg-hall-oath-btn' + (isOn ? ' is-on' : '') + '" title="' + od.shortDesc + '">' + (isOn ? '✓ ' : '') + od.label + '</button>';
                    }).join('') + '</div></details>';
            };

            function bindPendingAndCommonHallEvents() {
                bossHallBodyEl.querySelectorAll('[data-hall-retry-bonus]').forEach(function (hallRetryBonusBtn) {
                    hallRetryBonusBtn.addEventListener('click', async function () {
                        var targetRunId = hallRetryBonusBtn.getAttribute('data-hall-retry-bonus');
                        var pend = loadPendingRushBonusList().find(function (x) { return x.runId === targetRunId; });
                        if (!pend) return;
                        hallRetryBonusBtn.disabled = true;
                        var rP = await claimPendingRushBonusByRunId(pend);
                        if (rP && rP.ok) {
                            rpgSfx.playCue('victory_fanfare');
                            showToast('全通加碼印記補領成功（共 +' + rP.totalGranted + ' 枚）！', '#fde047');
                            renderBossHallModal();
                        } else {
                            hallRetryBonusBtn.disabled = false;
                            showToast(translateSyncError(rP && rP.reason), '#f87171');
                        }
                    });
                });
                var modeSingleBtn = bossHallBodyEl.querySelector('#rpg-hall-mode-single');
                if (modeSingleBtn) modeSingleBtn.addEventListener('click', function () { hallState.hallMode = 'single'; rpgSfx.playCue('ui_click'); renderBossHallModal(); });
                var modeRushBtn = bossHallBodyEl.querySelector('#rpg-hall-mode-rush');
                if (modeRushBtn) modeRushBtn.addEventListener('click', function () { hallState.hallMode = 'rush'; rpgSfx.playCue('ui_click'); renderBossHallModal(); });
                var modeToiBtn = bossHallBodyEl.querySelector('#rpg-hall-mode-toi');
                if (modeToiBtn) modeToiBtn.addEventListener('click', function () { hallState.hallMode = 'toi'; rpgSfx.playCue('ui_click'); renderBossHallModal(); });
                var modeSiegeBtn = bossHallBodyEl.querySelector('#rpg-hall-mode-siege');
                if (modeSiegeBtn) modeSiegeBtn.addEventListener('click', function () { hallState.hallMode = 'siege'; rpgSfx.playCue('ui_click'); renderBossHallModal(); });
                var modeChronicleBtn = bossHallBodyEl.querySelector('#rpg-hall-mode-chronicle');
                if (modeChronicleBtn) modeChronicleBtn.addEventListener('click', function () { hallState.hallMode = 'chronicle'; rpgSfx.playCue('ui_click'); renderBossHallModal(); });
                var freeRoamBtn = bossHallBodyEl.querySelector('#rpg-hall-free-roam');
                if (freeRoamBtn) {
                    freeRoamBtn.addEventListener('click', function () {
                        if (scene.mapData && scene.mapData.mapId === 'talking_island_outskirts') {
                            if (bossHallModalEl) bossHallModalEl.style.display = 'none';
                            syncModalOpenClass();
                            showToast('已進入自由試跑／變身展示（說話之島村外）', '#86efac');
                        } else {
                            if (engine.player.dead) engine.dispatchCommand({ type: 'revive' });
                            switchMap('talking_island_outskirts');
                        }
                    });
                }
                var oathsFoldEl = bossHallBodyEl.querySelector('#rpg-hall-oaths');
                if (oathsFoldEl) oathsFoldEl.addEventListener('toggle', function () { hallState.oathsFoldOpen = !!oathsFoldEl.open; });
                var deployFoldEl = bossHallBodyEl.querySelector('#rpg-siege-deploy-fold');
                if (deployFoldEl) deployFoldEl.addEventListener('toggle', function () { hallState.siegeDeployFoldOpen = !!deployFoldEl.open; });
            }

            // v5.9.0 + v6.0.0：肯特守城戰（無盡守城：雙線軍團 ⇄ 經典 3 波攻防）
            if (hallMode === 'siege') {
                var siegeApi = root.MOD_RPG_SIEGE_DEFENSE;
                if (!siegeApi || !siegeApi.SIEGE_CONFIG) {
                    bossHallBodyEl.innerHTML = '<div class="rpg-hall-topbar">' + modeTabsHtml + '</div><div class="rpg-rush-bonus-box">肯特守城戰模組載入中，請稍候再開啟。</div>';
                    bindPendingAndCommonHallEvents();
                    return;
                }
                var siegeSubMode = (hallState.siegeSubMode === 'standard' || hallState.siegeSubMode === 'windwood_assault') ? hallState.siegeSubMode : 'endless';
                hallState.siegeSubMode = siegeSubMode;
                var sgLedger = getSiegeLedger(), sgNow = Date.now(), sgRec = sgLedger ? sgLedger.peekState() : { totalWins: 0, formalWins: 0, bestTowerPct: 0, bestSec: 0, endlessBestWave: 0 }, sgCdLeft = sgLedger ? sgLedger.getCooldownLeftSec(sgNow) : 0;
                var dbItemsRefS = (typeof DB !== 'undefined' && DB && DB.items) ? DB.items : (root.DB && root.DB.items ? root.DB.items : {});
                var siegeDropChips = (siegeApi.FOCUS_DROP_IDS || []).map(function (itemId) { var itDef = dbItemsRefS[itemId]; return '<span class="rpg-hall-drop-chip is-legend">✦ ' + escapeHtml((itDef && itDef.n) || itemId) + '</span>'; }).join('');
                var subModeSwitchHtml = '<div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap">'
                    + '<button type="button" id="rpg-siege-mode-endless" class="rpg-hall-mode-tab' + (siegeSubMode === 'endless' ? ' is-on' : '') + '">無盡守城：雙線軍團</button>'
                    + '<button type="button" id="rpg-siege-mode-standard" class="rpg-hall-mode-tab' + (siegeSubMode === 'standard' ? ' is-on' : '') + '">經典 3 波守城戰</button>'
                    + '<button type="button" id="rpg-siege-mode-windwood" class="rpg-hall-mode-tab' + (siegeSubMode === 'windwood_assault' ? ' is-on' : '') + '">風木破門攻城戰</button>'
                    + '</div>';
                var bindSiegeSubTabs = function () {
                    var bE = bossHallBodyEl.querySelector('#rpg-siege-mode-endless'), bS = bossHallBodyEl.querySelector('#rpg-siege-mode-standard'), bW = bossHallBodyEl.querySelector('#rpg-siege-mode-windwood');
                    if (bE) bE.addEventListener('click', function () { hallState.siegeSubMode = 'endless'; renderBossHallModal(); });
                    if (bS) bS.addEventListener('click', function () { hallState.siegeSubMode = 'standard'; renderBossHallModal(); });
                    if (bW) bW.addEventListener('click', function () { hallState.siegeSubMode = 'windwood_assault'; renderBossHallModal(); });
                };
                if (siegeSubMode === 'windwood_assault') {
                    var asApi = root.MOD_RPG_SIEGE_ASSAULT, asLedger = getAssaultLedger();
                    bossHallBodyEl.innerHTML = makeTopbarHtml('未載入正式角色（僅可免費演練）') + subModeSwitchHtml
                        + (asApi && asApi.buildHallPanelHtml ? asApi.buildHallPanelHtml({ rec: asLedger ? asLedger.peekState() : {}, cdLeft: asLedger ? asLedger.getCooldownLeftSec(sgNow) : 0, hasLiveRole: localHasLiveRole, dbItems: dbItemsRefS }) : '<div class="rpg-rush-bonus-box">風木破門攻城戰模組載入中。</div>')
                        + hallFooterHtml;
                    bindPendingAndCommonHallEvents(); bindSiegeSubTabs();
                    var wwP = bossHallBodyEl.querySelector('#rpg-assault-windwood-practice'), wwF = bossHallBodyEl.querySelector('#rpg-assault-windwood-formal');
                    if (wwP) wwP.addEventListener('click', function () { startKentSiegeDefense('practice', false, { siegeVariant: 'windwood_assault' }); });
                    if (wwF) wwF.addEventListener('click', function () { startKentSiegeDefense('authentic', true, { siegeVariant: 'windwood_assault' }); });
                    return;
                }

                if (siegeSubMode === 'endless') {
                    var activeMercs = (engine && engine.state && Array.isArray(engine.state.companions))
                        ? engine.state.companions.filter(function (c) { return c && c.kind === 'merc'; }).slice(0, 7)
                        : [];
                    var prePreset = hallState.siegeDeployPreset || 'balanced';
                    var mercSig = activeMercs.map(function (m) { return m.uid; }).join(',');
                    // P2-7：隊伍名單或人數變動時，非自訂模式一律重算均衡配置（確保 3→7 得 3/3/1、7→3 得 1/1/1）
                    if (!hallState.siegePreDeployment || typeof hallState.siegePreDeployment !== 'object'
                        || (hallState.siegePreMercSig !== mercSig && prePreset !== 'custom')) {
                        hallState.siegePreDeployment = siegeApi.buildDefaultAssignments(activeMercs, prePreset);
                        hallState.siegePreMercSig = mercSig;
                    } else if (hallState.siegePreMercSig !== mercSig) {
                        hallState.siegePreMercSig = mercSig;
                        var cleanedDep = Object.create(null);
                        var fallbackAssign = siegeApi.buildDefaultAssignments(activeMercs, 'balanced');
                        for (var ami = 0; ami < activeMercs.length; ami++) {
                            var amu = activeMercs[ami].uid;
                            cleanedDep[amu] = (hallState.siegePreDeployment[amu] && siegeApi.DEFENSE_POSTS[hallState.siegePreDeployment[amu]])
                                ? hallState.siegePreDeployment[amu]
                                : (fallbackAssign[amu] || 'tower');
                        }
                        hallState.siegePreDeployment = cleanedDep;
                    }
                    var postCounts = { nw: 0, ne: 0, tower: 0 };
                    for (var pci = 0; pci < activeMercs.length; pci++) {
                        var pidC = hallState.siegePreDeployment[activeMercs[pci].uid] || 'tower';
                        if (postCounts[pidC] != null) postCounts[pidC]++;
                    }
                    var deployRowsHtml = activeMercs.length > 0
                        ? activeMercs.map(function (mc) {
                            var curP = hallState.siegePreDeployment[mc.uid] || 'tower';
                            var mkBtn = function (pid, lbl) {
                                var on = curP === pid;
                                return '<button type="button" data-pre-uid="' + escapeHtml(mc.uid) + '" data-pre-post="' + pid + '" style="padding:3px 6px;cursor:pointer;font-size:11px;font-weight:700;white-space:nowrap;'
                                    + (on ? 'background:#78350f;color:#fef08a;border:1px solid #fde047' : 'background:#1a140e;color:#bfb093;border:1px solid #57452a') + '">' + lbl + '</button>';
                            };
                            return '<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;padding:5px 7px;background:rgba(24,18,12,0.85);border:1px solid rgba(138,108,58,0.4)">'
                                + '<span style="font-size:12px;color:#f5e6c8;font-weight:700;white-space:nowrap">' + escapeHtml(mc.name) + ' <span style="font-size:10px;color:#a8987b">Lv.' + (mc.lv || 1) + '</span></span>'
                                + '<span style="display:flex;gap:3px">' + mkBtn('nw', '西北') + mkBtn('ne', '東北') + mkBtn('tower', '守塔') + '</span>'
                                + '</div>';
                        }).join('')
                        : '<div style="padding:8px;color:#b8a789;font-size:11px;background:rgba(24,18,12,0.7);border:1px solid rgba(138,108,58,0.35)">目前隊伍尚未配置傭兵（主角可單人迎戰，或先切換「血盟小隊」體驗雙線分兵）。</div>';

                    var endlessRosterHtml = '<div style="display:flex;flex-direction:column;gap:6px">'
                        + '<div style="padding:8px;background:rgba(28,21,14,0.92);border:1px solid #8a6c3a">'
                        + '  <div style="font-size:12px;font-weight:700;color:#fde68a;margin-bottom:4px">戰前雙門三守點部署（出戰 ' + activeMercs.length + ' 名傭兵）</div>'
                        + '  <div style="font-size:11px;color:#cbbba0;margin-bottom:6px">目前配置：西北門 <strong>' + postCounts.nw + '</strong> ／ 東北門 <strong>' + postCounts.ne + '</strong> ／ 守護塔 <strong>' + postCounts.tower + '</strong></div>'
                        + '  <div style="display:flex;gap:6px;margin-bottom:6px">'
                        + '    <button type="button" id="rpg-siege-pre-balanced" class="rpg-hall-act-secondary" style="flex:1;padding:5px 8px;font-size:11px">一鍵平均分兵（推薦）</button>'
                        + '    <button type="button" id="rpg-siege-pre-conc" class="rpg-hall-act-secondary" style="flex:1;padding:5px 8px;font-size:11px">全員集中守護塔</button>'
                        + '  </div>'
                        + '  <details id="rpg-siege-deploy-fold"' + (hallState.siegeDeployFoldOpen ? ' open' : '') + '>'
                        + '    <summary style="cursor:pointer;font-size:11px;color:#fde68a;padding:3px 0">個別傭兵分兵微調（西北 ' + postCounts.nw + ' ／ 東北 ' + postCounts.ne + ' ／ 守塔 ' + postCounts.tower + '）</summary>'
                        + '    <div style="display:flex;flex-direction:column;gap:4px;max-height:200px;overflow-y:auto;margin-top:5px">' + deployRowsHtml + '</div>'
                        + '  </details>'
                        + '</div>'
                        + '<div style="padding:8px;background:rgba(22,17,12,0.9);border:1px solid rgba(138,108,58,0.45);font-size:11px;color:#d6c6a8;line-height:1.55">'
                        + '  <div style="font-weight:700;color:#fde68a;margin-bottom:3px">每 5 波一輪・四種攻城兵種</div>'
                        + '  <div>• <strong>遠程攻城手</strong>：停駐雙門架砲轟塔，須派兵貼近打斷。</div>'
                        + '  <div>• <strong>爆破兵</strong>：高速直衝守護塔倒數自爆，考驗中路攔截。</div>'
                        + '  <div>• <strong>護衛重甲兵</strong>：高防牽制前線，拖慢單線大部隊跑圖。</div>'
                        + '  <div>• <strong>敵軍主將</strong>：每 5 波總攻，通關後二選一「修復城防／迎擊狂潮」。</div>'
                        + '</div>'
                        + '</div>';

                    var formalEndlessBtn = !localHasLiveRole
                        ? '<button type="button" class="rpg-hall-act-primary" disabled>無盡正式防禦（需先載入角色）</button>'
                        : (sgCdLeft > 0
                            ? '<button type="button" class="rpg-hall-act-primary" disabled>正式守城冷卻中（餘 ' + Math.ceil(sgCdLeft / 60) + ' 分・可免費演練）</button>'
                            : '<button type="button" id="rpg-siege-endless-formal" class="rpg-hall-act-primary">無盡正式防禦（里程碑領獎・計 30 分冷卻）</button>');
                    var endTopNote = '無盡最高紀錄 <strong>第 ' + (sgRec.endlessBestWave || 0) + ' 波</strong>'
                        + (sgRec.endlessBestLineup ? ('（陣容：' + escapeHtml(sgRec.endlessBestLineup) + '）') : '')
                        + '｜正式最高 第 ' + (sgRec.endlessFormalBestWave || 0) + ' 波・演練最高 第 ' + (sgRec.endlessPracticeBestWave || 0) + ' 波'
                        + '｜獎勵依第 5/10/15/20 波里程碑封頂發放，落敗絕不丟城';

                    bossHallBodyEl.innerHTML = makeTopbarHtml('未載入正式角色（僅可免費演練）')
                        + subModeSwitchHtml
                        + '<div class="rpg-hall-power" style="justify-content:space-between;width:100%"><span class="rpg-hall-power-lbl" style="color:#fde68a">' + endTopNote + '</span></div>'
                        + '<div class="rpg-hall-stage" id="rpg-siege-stage">'
                        + '  <div class="rpg-hall-roster" id="rpg-siege-deploy-panel" style="max-height:none">' + endlessRosterHtml + '</div>'
                        + '  <div class="rpg-hall-detail">'
                        + '    <div class="rpg-hall-hero-art" style="background-image:url(\'' + escapeHtml(siegeApi.SIEGE_CONFIG.portraitPath) + '\')">'
                        + '      <div class="rpg-hall-hero-head">'
                        + '        <div class="rpg-hall-hero-sub">肯特城內城雙門防線 · 每 5 波一輪無限挑戰</div>'
                        + '        <div class="rpg-hall-hero-name">' + escapeHtml(siegeApi.ENDLESS_CONFIG.title) + '</div>'
                        + '        <div class="rpg-hall-hero-badges" style="flex-wrap:nowrap;white-space:nowrap">'
                        + '          <span>三守點分兵</span>'
                        + '          <span>塔血不回滿</span>'
                        + '          <span>20 波封頂獎勵</span>'
                        + '        </div>'
                        + '      </div>'
                        + '    </div>'
                        + '    <div class="rpg-hall-mech-box"><div class="rpg-hall-sec-lbl">雙線守城戰術重點</div><div class="rpg-hall-mech-list">'
                        + '      <span class="rpg-hall-mech-tag">✦ 第 3 波起西北與東北城門同步架砲，分兵貼防可大幅壓低塔傷</span>'
                        + '      <span class="rpg-hall-mech-tag">✦ 戰中隨時可點擊右側防區卡即時調派兵力，或按 [Z] 臨時集火</span>'
                        + '      <span class="rpg-hall-mech-tag">✦ 每 5 波後選擇「修復城防 +20%」或「迎擊狂潮 +25% 獎勵」</span>'
                        + '    </div></div>'
                        + '    <div class="rpg-hall-drop-box"><div class="rpg-hall-sec-lbl">無盡守城里程碑戰利品（最高 20 波封頂）</div><div class="rpg-hall-drop-grid">' + siegeDropChips + '</div></div>'
                        + '    <div class="rpg-hall-actions">'
                        + '      <button type="button" id="rpg-siege-endless-practice" class="rpg-hall-act-secondary">免費無盡演練（無限次）</button>'
                        + '      ' + formalEndlessBtn
                        + '    </div>'
                        + '  </div>'
                        + '</div>'
                        + hallFooterHtml;
                    bindPendingAndCommonHallEvents();
                    bindSiegeSubTabs();
                    var preBal = bossHallBodyEl.querySelector('#rpg-siege-pre-balanced');
                    if (preBal) preBal.addEventListener('click', function () {
                        hallState.siegeDeployPreset = 'balanced';
                        hallState.siegePreDeployment = siegeApi.buildDefaultAssignments(activeMercs, 'balanced');
                        renderBossHallModal();
                    });
                    var preConc = bossHallBodyEl.querySelector('#rpg-siege-pre-conc');
                    if (preConc) preConc.addEventListener('click', function () {
                        hallState.siegeDeployPreset = 'concentrated';
                        hallState.siegePreDeployment = siegeApi.buildDefaultAssignments(activeMercs, 'concentrated');
                        renderBossHallModal();
                    });
                    var preBtns = bossHallBodyEl.querySelectorAll('[data-pre-uid]');
                    for (var pbi = 0; pbi < preBtns.length; pbi++) {
                        preBtns[pbi].addEventListener('click', function () {
                            var u = this.getAttribute('data-pre-uid');
                            var p = this.getAttribute('data-pre-post');
                            hallState.siegeDeployFoldOpen = true;
                            hallState.siegeDeployPreset = 'custom';
                            hallState.siegePreDeployment = Object.assign({}, hallState.siegePreDeployment);
                            hallState.siegePreDeployment[u] = p;
                            renderBossHallModal();
                        });
                    }
                    var endPracBtn = bossHallBodyEl.querySelector('#rpg-siege-endless-practice');
                    if (endPracBtn) endPracBtn.addEventListener('click', function () { startKentSiegeDefense('practice', false, { siegeVariant: 'endless', siegeDeployment: Object.assign({}, hallState.siegePreDeployment), siegeDeploymentPreset: hallState.siegeDeployPreset || 'balanced' }); });
                    var endFormBtn = bossHallBodyEl.querySelector('#rpg-siege-endless-formal');
                    if (endFormBtn) endFormBtn.addEventListener('click', function () { startKentSiegeDefense('authentic', true, { siegeVariant: 'endless', siegeDeployment: Object.assign({}, hallState.siegePreDeployment), siegeDeploymentPreset: hallState.siegeDeployPreset || 'balanced' }); });
                    return;
                }

                var waveCardsHtml = (siegeApi.WAVES || []).map(function (w) {
                    var cntMap = Object.create(null);
                    (w.spawns || []).forEach(function (sp) { cntMap[sp.name] = (cntMap[sp.name] || 0) + 1; });
                    var rosterTxt = Object.keys(cntMap).map(function (n) { return n + ' ×' + cntMap[n]; }).join('、');
                    return '<div class="rpg-hall-roster-item is-selected" style="cursor:default;--boss-accent:#f59e0b;align-items:flex-start">'
                        + '<span class="rpg-hall-roster-info" style="display:flex;flex-direction:column;gap:4px">'
                        + '  <span class="rpg-hall-roster-name" style="display:block;color:#fde68a">' + escapeHtml(w.name) + '</span>'
                        + '  <span class="rpg-hall-roster-meta" style="display:block;white-space:normal;line-height:1.4">' + escapeHtml(rosterTxt) + '</span>'
                        + '</span>'
                        + '</div>';
                }).join('');
                var formalSiegeBtn = !localHasLiveRole
                    ? '<button type="button" class="rpg-hall-act-primary" disabled>正式守城防禦（需先載入角色）</button>'
                    : (sgCdLeft > 0
                        ? '<button type="button" class="rpg-hall-act-primary" disabled>正式守城冷卻中（餘 ' + Math.ceil(sgCdLeft / 60) + ' 分・可免費演練）</button>'
                        : '<button type="button" id="rpg-siege-go-formal" class="rpg-hall-act-primary">正式守城防禦（進場計 30 分冷卻）</button>');
                var fPctS = sgRec.formalBestTowerPct || 0;
                var pPctS = sgRec.practiceBestTowerPct || 0;
                var sgTopNote = '正式勝場 <strong>' + (sgRec.formalWins || 0) + '</strong>（最佳塔血 ' + fPctS + '%' + (sgRec.formalBestSec > 0 ? (' / ' + sgRec.formalBestSec.toFixed(1) + 's') : '') + '）'
                    + '｜演練勝場 <strong>' + (sgRec.practiceWins || 0) + '</strong>（最佳 ' + pPctS + '%）'
                    + '｜落敗不失肯特城，演練不限次數；正式防禦進場即起算 30 分鐘冷卻';
                bossHallBodyEl.innerHTML = makeTopbarHtml('未載入正式角色（僅可免費演練）')
                    + subModeSwitchHtml
                    + '<div class="rpg-hall-power" style="justify-content:space-between;width:100%"><span class="rpg-hall-power-lbl" style="color:#fde68a">' + sgTopNote + '</span></div>'
                    + '<div class="rpg-hall-stage" id="rpg-siege-stage">'
                    + '  <div class="rpg-hall-roster" id="rpg-siege-waves">' + waveCardsHtml + '</div>'
                    + '  <div class="rpg-hall-detail">'
                    + '    <div class="rpg-hall-hero-art" style="background-image:url(\'' + escapeHtml(siegeApi.SIEGE_CONFIG.portraitPath) + '\')">'
                    + '      <div class="rpg-hall-hero-head">'
                    + '        <div class="rpg-hall-hero-sub">' + escapeHtml(siegeApi.SIEGE_CONFIG.arenaTitle) + '</div>'
                    + '        <div class="rpg-hall-hero-name">' + escapeHtml(siegeApi.SIEGE_CONFIG.title) + '</div>'
                    + '        <div class="rpg-hall-hero-badges">'
                    + '          <span>3 波攻城戰</span>'
                    + '          <span>守護塔 HP ' + siegeApi.TOWER_SPEC.authenticHp.toLocaleString() + '</span>'
                    + '          <span>最終敵將：暗殺軍王史雷佛</span>'
                    + '        </div>'
                    + '      </div>'
                    + '    </div>'
                    + '    <div class="rpg-hall-mech-box"><div class="rpg-hall-sec-lbl">守城戰術重點</div><div class="rpg-hall-mech-list">'
                    + '      <span class="rpg-hall-mech-tag">✦ 西北／東北雙城門同步湧出 3 波敵盟精銳</span>'
                    + '      <span class="rpg-hall-mech-tag">✦ 騎士嘲諷與近身迎擊可拉開敵軍仇恨，保護中央守護塔</span>'
                    + '      <span class="rpg-hall-mech-tag">✦ 第 3 波暗殺軍王蓄力可斷招開破綻；依塔血評級 SSS～B 發獎</span>'
                    + '    </div></div>'
                    + '    <div class="rpg-hall-drop-box"><div class="rpg-hall-sec-lbl">肯特守城精選戰利品（依守護塔殘血評級加碼）</div><div class="rpg-hall-drop-grid">' + siegeDropChips + '</div></div>'
                    + '    <div class="rpg-hall-actions">'
                    + '      <button type="button" id="rpg-siege-go-practice" class="rpg-hall-act-secondary">免費守城演練（無限次）</button>'
                    + '      ' + formalSiegeBtn
                    + '    </div>'
                    + '  </div>'
                    + '</div>'
                    + hallFooterHtml;
                bindPendingAndCommonHallEvents();
                bindSiegeSubTabs();
                var sgPracBtn = bossHallBodyEl.querySelector('#rpg-siege-go-practice');
                if (sgPracBtn) sgPracBtn.addEventListener('click', function () { startKentSiegeDefense('practice', false, { siegeVariant: 'standard' }); });
                var sgFormBtn = bossHallBodyEl.querySelector('#rpg-siege-go-formal');
                if (sgFormBtn) sgFormBtn.addEventListener('click', function () { startKentSiegeDefense('authentic', true, { siegeVariant: 'standard' }); });
                return;
            }

            // v5.0.0：傲慢之塔 7 層攀塔遠征專屬頁籤（獨立於既有單王與連戰）
            if (hallMode === 'toi') {
                var toiApi = root.MOD_RPG_TOI;
                if (!toiApi || !Array.isArray(toiApi.TOI_FLOOR_ORDER)) {
                    bossHallBodyEl.innerHTML = '<div class="rpg-hall-topbar">' + modeTabsHtml + '</div><div class="rpg-rush-bonus-box">傲慢之塔遠征模組載入中，請稍候再開啟。</div>';
                    bindPendingAndCommonHallEvents();
                    return;
                }
                var toiLedger = getToiLedger();
                var toiNowMs = Date.now();
                var toiRec = toiLedger ? toiLedger.peekState() : { bestFloor: 0, summitClears: 0, totalExtractions: 0, bestSummitSec: 0 };
                var toiCdLeft = toiLedger ? toiLedger.getCooldownLeftSec(toiNowMs) : 0;
                var selToiId = (hallState.selectedToiId && toiApi.TOI_FLOORS[hallState.selectedToiId]) ? hallState.selectedToiId : toiApi.TOI_FLOOR_ORDER[0];
                hallState.selectedToiId = selToiId;
                var selFloor = toiApi.TOI_FLOORS[selToiId];
                var dbItemsRefT = (typeof DB !== 'undefined' && DB && DB.items) ? DB.items : (root.DB && root.DB.items ? root.DB.items : {});

                var floorListHtml = toiApi.TOI_FLOOR_ORDER.map(function (fid) {
                    var fl = toiApi.TOI_FLOORS[fid];
                    var isSelF = fid === selToiId;
                    var clearedMark = toiRec.bestFloor >= fl.floor ? '✓ ' : '';
                    return '<button type="button" data-toi-select="' + escapeHtml(fid) + '" class="rpg-hall-roster-item' + (isSelF ? ' is-selected' : '') + '" style="--boss-accent:' + escapeHtml(fl.accentColor || '#a855f7') + '">'
                        + '<img src="' + escapeHtml(fl.portraitPath) + '" alt="" class="rpg-hall-roster-thumb" />'
                        + '<span class="rpg-hall-roster-info">'
                        + '  <span class="rpg-hall-roster-name">' + clearedMark + escapeHtml(fl.displayName) + '</span>'
                        + '  <span class="rpg-hall-roster-meta">Lv.' + fl.lv + ' · 掉寶 ×' + fl.lootRareMult.toFixed(2).replace(/\.00$/, '.0') + '</span>'
                        + '</span>'
                        + '</button>';
                }).join('');

                var focusChipsHtml = (selFloor.focusDropIds || []).map(function (itemId) {
                    var itDef = dbItemsRefT[itemId];
                    var label = (itDef && itDef.n) || itemId;
                    return '<span class="rpg-hall-drop-chip is-legend">✦ ' + escapeHtml(label) + '</span>';
                }).join('');

                var mechTagsHtml = (selFloor.mechanics || []).map(function (mStr) {
                    return '<span class="rpg-hall-mech-tag">✦ ' + escapeHtml(mStr) + '</span>';
                }).join('');

                var toiTicketCost = (toiLedger && typeof toiLedger.getTicketCost === 'function')
                    ? toiLedger.getTicketCost(toiNowMs)
                    : (toiApi.TOI_CONFIG.ticketGold || 150000);
                var formalBtnHtml = !localHasLiveRole
                    ? '<button type="button" class="rpg-hall-act-primary" disabled>正式攀塔（需先載入角色）</button>'
                    : (toiCdLeft > 0
                        ? ('<button type="button" id="rpg-toi-go-ticket" class="rpg-hall-act-primary">付 ' + toiTicketCost.toLocaleString() + ' 金急襲（冷卻 ' + Math.ceil(toiCdLeft / 60) + ' 分）</button>')
                        : '<button type="button" id="rpg-toi-go-formal" class="rpg-hall-act-primary">正式攀塔遠征（41F 起・×3.0）</button>');

                var toiTopNote = '最高紀錄：<strong>' + (toiRec.bestFloor > 0 ? ('第 ' + toiRec.bestFloor + ' / 7 層') : '尚未登塔') + '</strong>'
                    + '｜100F 鐮刀死神制霸 <strong>' + (toiRec.summitClears || 0) + '</strong> 次'
                    + (toiRec.bestSummitSec > 0 ? ('（最快 ' + toiRec.bestSummitSec.toFixed(1) + 's）') : '')
                    + '｜規則：每過一層可選【撤離帶走全部戰利品】或【續爬加碼至 3.0×】，中途陣亡僅保 30% 基礎收益';

                bossHallBodyEl.innerHTML = makeTopbarHtml('未載入正式角色（僅可免費練習）')
                    + '<div class="rpg-hall-power" style="justify-content:space-between;width:100%"><span class="rpg-hall-power-lbl" style="color:#e9d5ff">' + toiTopNote + '</span></div>'
                    + '<div class="rpg-hall-stage" id="rpg-toi-stage">'
                    + '  <div class="rpg-hall-roster" id="rpg-toi-roster">' + floorListHtml + '</div>'
                    + '  <div class="rpg-hall-detail">'
                    + '    <div class="rpg-hall-hero-art" style="background-image:url(\'' + escapeHtml(selFloor.portraitPath) + '\')">'
                    + '      <div class="rpg-hall-hero-head">'
                    + '        <div class="rpg-hall-hero-sub">' + escapeHtml(selFloor.arenaTitle) + '</div>'
                    + '        <div class="rpg-hall-hero-name">' + escapeHtml(selFloor.displayName) + '</div>'
                    + '        <div class="rpg-hall-hero-badges">'
                    + '          <span>第 ' + selFloor.floor + ' / 7 層</span>'
                    + '          <span>Lv.' + selFloor.lv + ' · HP ' + selFloor.authenticHp.toLocaleString() + '</span>'
                    + '          <span>稀有掉率 ×' + selFloor.lootRareMult.toFixed(2).replace(/\.00$/, '.0') + '</span>'
                    + '        </div>'
                    + '      </div>'
                    + '    </div>'
                    + '    <div class="rpg-hall-mech-box"><div class="rpg-hall-sec-lbl">首領招牌機制與破綻部位</div><div class="rpg-hall-mech-list">' + mechTagsHtml + '</div></div>'
                    + '    <div class="rpg-hall-drop-box"><div class="rpg-hall-sec-lbl">原版焦點神裝（含樓層稀有度加碼 ×' + selFloor.lootRareMult.toFixed(2).replace(/\.00$/, '.0') + '）</div><div class="rpg-hall-drop-grid">' + focusChipsHtml + '</div></div>'
                    + '    <div class="rpg-hall-actions">'
                    + '      <button type="button" id="rpg-toi-go-practice" class="rpg-hall-act-secondary">免費攀塔練習（7 層體驗）</button>'
                    + '      ' + formalBtnHtml
                    + '    </div>'
                    + '  </div>'
                    + '</div>'
                    + hallFooterHtml;

                bindPendingAndCommonHallEvents();
                bossHallBodyEl.querySelectorAll('[data-toi-select]').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        hallState.selectedToiId = btn.getAttribute('data-toi-select') || toiApi.TOI_FLOOR_ORDER[0];
                        rpgSfx.playCue('ui_click');
                        renderBossHallModal();
                    });
                });
                var toiPracBtn = bossHallBodyEl.querySelector('#rpg-toi-go-practice');
                if (toiPracBtn) toiPracBtn.addEventListener('click', function () { startToiExpedition('practice', false, false); });
                var toiFormBtn = bossHallBodyEl.querySelector('#rpg-toi-go-formal');
                if (toiFormBtn) toiFormBtn.addEventListener('click', function () { startToiExpedition('authentic', true, false); });
                var toiTickBtn = bossHallBodyEl.querySelector('#rpg-toi-go-ticket');
                if (toiTickBtn) toiTickBtn.addEventListener('click', function () { startToiExpedition('authentic', true, true); });
                return;
            }

            // P0-1：亞丁英靈名冊純唯讀早退，完全不觸碰單王帳本查詢／遷移／損毀紀錄格式化
            if (hallMode === 'chronicle') {
                var renderChronicleOnly = function () {
                    var chrApi = root.MOD_RPG_CHRONICLE;
                    if (!chrApi || typeof chrApi.buildChronicleSnapshot !== 'function') {
                        return '<div class="rpg-rush-bonus-box">亞丁英靈名冊模組載入中，請稍候再開啟。</div>';
                    }
                    var dbItemsRef = (typeof DB !== 'undefined' && DB && DB.items) ? DB.items : (root.DB && root.DB.items ? root.DB.items : null);
                    var snap = chrApi.buildChronicleSnapshot({
                        bossHallApi: bossHallApi,
                        ledger: bossHallLedger,
                        toiLedger: getToiLedger(),
                        player: localHasLiveRole ? player : null,
                        warehouseItems: whItems,
                        dbItems: dbItemsRef
                    });
                    var sm = snap.summary || {};
                    var subTab = hallState.chronicleSubTab || 'records';
                    if (subTab !== 'records' && subTab !== 'medals' && subTab !== 'collection') subTab = 'records';
                    var colFilter = hallState.chronicleFilter || 'all';
                    if (colFilter !== 'all' && colFilter !== 'owned' && colFilter !== 'missing') colFilter = 'all';

                    var roleTitle = sm.hasLiveRole
                        ? ('Lv.' + sm.roleLv + ' ' + escapeHtml(sm.roleName || '冒險者'))
                        : '測試訪客（載入正式角色即可統計收藏與本尊戰功）';

                    var heroBannerHtml = '<div class="rpg-chr-hero">'
                        + '  <div class="rpg-chr-id">'
                        + '    <div class="rpg-chr-title-row">'
                        + '      <span class="rpg-chr-role">' + roleTitle + '</span>'
                        + '      <span class="rpg-chr-badge is-' + escapeHtml(sm.titleTier || 'common') + '">' + escapeHtml(sm.title || '亞丁旅者') + '</span>'
                        + '    </div>'
                        + '    <div class="rpg-chr-note">純榮譽戰績展示卷軸・零數值加成・絕不影響正式存檔與掉率</div>'
                        + '  </div>'
                        + '  <div class="rpg-chr-kpis">'
                        + '    <div class="rpg-chr-kpi"><div class="rpg-chr-kpi-v">' + (sm.totalFormalClears || 0) + '</div><div class="rpg-chr-kpi-k">正式討伐</div></div>'
                        + '    <div class="rpg-chr-kpi"><div class="rpg-chr-kpi-v">' + (sm.bossesConquered || 0) + ' / ' + (sm.bossTotal || 10) + '</div><div class="rpg-chr-kpi-k">全王制霸</div></div>'
                        + '    <div class="rpg-chr-kpi"><div class="rpg-chr-kpi-v">' + (sm.collectionOwned || 0) + ' / ' + (sm.collectionTotal || 52) + '</div><div class="rpg-chr-kpi-k">大寶 ' + (sm.collectionPct || 0) + '%</div></div>'
                        + '    <div class="rpg-chr-kpi"><div class="rpg-chr-kpi-v">' + (sm.medalsUnlocked || 0) + ' / ' + (sm.medalsTotal || 11) + '</div><div class="rpg-chr-kpi-k">榮譽勳章</div></div>'
                        + '  </div>'
                        + '</div>';

                    var subTabsHtml = '<div class="rpg-chr-subbar">'
                        + '  <div class="rpg-chr-subtabs">'
                        + '    <button type="button" data-chr-sub="records" class="rpg-chr-subtab' + (subTab === 'records' ? ' is-on' : '') + '">首領與連戰戰績</button>'
                        + '    <button type="button" data-chr-sub="medals" class="rpg-chr-subtab' + (subTab === 'medals' ? ' is-on' : '') + '">榮譽勳章（' + (sm.medalsUnlocked || 0) + '/' + (sm.medalsTotal || 11) + '）</button>'
                        + '    <button type="button" data-chr-sub="collection" class="rpg-chr-subtab' + (subTab === 'collection' ? ' is-on' : '') + '">焦點大寶圖鑑（' + (sm.collectionOwned || 0) + '/' + (sm.collectionTotal || 52) + '）</button>'
                        + '  </div>'
                        + '  <span style="font-size:11px;color:#d6c39a">累積印記 <strong>' + (sm.totalSigils || 0) + '</strong> 枚｜持有王蹤情報 <strong>' + (sm.totalIntel || 0) + '</strong> 份</span>'
                        + '</div>';

                    var bodyPanelHtml = '';
                    if (subTab === 'records') {
                        var bossCardsHtml = (snap.bosses || []).map(function (b) {
                            var gCls = b.bestGrade === 'SSS' ? ' is-sss' : (b.bestGrade === 'S' ? ' is-s' : '');
                            var authSecTxt = formatBestSec(b.bestAuthenticSec);
                            var heroSecTxt = formatBestSec(b.bestHeroicSec);
                            return '<div class="rpg-chr-boss-card' + (b.heroicConquered ? ' is-heroic' : (b.conquered ? ' is-conq' : '')) + '">'
                                + '  <div class="rpg-chr-boss-head">'
                                + '    <span class="rpg-chr-boss-name">' + escapeHtml(b.displayName || b.name) + '</span>'
                                + '    <span class="rpg-chr-grade' + gCls + '">' + (b.bestGrade ? escapeHtml(b.bestGrade) : '未評') + '</span>'
                                + '  </div>'
                                + '  <div class="rpg-chr-boss-stats">'
                                + '    <span>正式 ' + b.formalClears + ' 場（英雄 ' + b.heroicClears + '）</span>'
                                + '    <span>真身 ' + authSecTxt + ' / 英雄 ' + heroSecTxt + '</span>'
                                + '  </div>'
                                + '  <div class="rpg-chr-boss-foot">'
                                + '    <span>大寶 ' + b.ownedCount + '/' + b.totalCount + '</span>'
                                + '    <span>印記 ' + b.sigilCount + (b.hasIntel ? ' · 情報 1/1' : '') + '</span>'
                                + '  </div>'
                                + '</div>';
                        }).join('');
                        var rushCardsHtml = (snap.rushes || []).map(function (r) {
                            var rAuth = formatBestSec(r.bestAuthenticSec);
                            var rHero = formatBestSec(r.bestHeroicSec);
                            return '<div class="rpg-chr-rush-card' + (r.conquered ? ' is-conq' : '') + '">'
                                + '  <div>'
                                + '    <div style="font-size:12.5px;font-weight:700;color:#ffeab0">' + escapeHtml(r.name) + '（' + r.stageTotal + ' 關）</div>'
                                + '    <div style="font-size:10.5px;color:#cfc4ad">正式全通 <strong>' + r.formalClears + '</strong> 次｜練習 ' + r.practiceClears + ' 次</div>'
                                + '  </div>'
                                + '  <div style="text-align:right;font-size:11px;color:#f5dda0">'
                                + '    <div>真身最快：<strong>' + rAuth + '</strong></div>'
                                + '    <div>英雄最快：<strong>' + rHero + '</strong></div>'
                                + '  </div>'
                                + '</div>';
                        }).join('');
                        var toiSnap = snap.toi || { bestFloor: 0, totalFloors: 7, summitClears: 0, bestSummitSec: 0, totalExtractions: 0 };
                        var toiSecTxt = formatBestSec(toiSnap.bestSummitSec);
                        var toiCardHtml = '<div class="rpg-chr-toi-card' + (toiSnap.summitClears > 0 ? ' is-conq' : '') + '">'
                            + '  <div>'
                            + '    <div style="font-size:12.5px;font-weight:700;color:#ffeab0">傲慢之塔：攀塔遠征（41F–100F 邪惡的鐮刀死神）</div>'
                            + '    <div style="font-size:10.5px;color:#cfc4ad">最高登塔 <strong>' + (toiSnap.bestFloor > 0 ? ('第 ' + toiSnap.bestFloor + ' / ' + (toiSnap.totalFloors || 7) + ' 層') : '尚未登塔') + '</strong>｜安全撤離 ' + (toiSnap.totalExtractions || 0) + ' 次</div>'
                            + '  </div>'
                            + '  <div style="text-align:right;font-size:11px;color:#f5dda0">'
                            + '    <div>100F 制霸：<strong>' + (toiSnap.summitClears || 0) + ' 次</strong></div>'
                            + '    <div>100F 最快：<strong>' + toiSecTxt + '</strong></div>'
                            + '  </div>'
                            + '</div>';
                        bodyPanelHtml = '<div class="rpg-chr-boss-grid">' + bossCardsHtml + '</div>'
                            + '<div class="rpg-chr-rush-grid">' + rushCardsHtml + '</div>'
                            + toiCardHtml;
                    } else if (subTab === 'medals') {
                        bodyPanelHtml = '<div class="rpg-chr-medal-grid">'
                            + (snap.medals || []).map(function (m) {
                                return '<div class="rpg-chr-medal' + (m.unlocked ? (' is-on is-' + escapeHtml(m.tier)) : '') + '">'
                                    + '  <div class="rpg-chr-medal-head">'
                                    + '    <span class="rpg-chr-medal-name">' + (m.unlocked ? '✦ ' : '◇ ') + escapeHtml(m.name) + '</span>'
                                    + '    <span style="font-size:10.5px;color:' + (m.unlocked ? '#86efac' : '#a89b84') + ';font-weight:700">' + (m.unlocked ? '✓ 已達成' : escapeHtml(m.progressText)) + '</span>'
                                    + '  </div>'
                                    + '  <div class="rpg-chr-medal-desc">' + escapeHtml(m.desc) + '</div>'
                                    + '</div>';
                            }).join('')
                            + '</div>';
                    } else {
                        var coll = snap.collection || { items: [], ownedCount: 0, totalCount: 0, pct: 0 };
                        var filteredItems = (coll.items || []).filter(function (it) {
                            if (colFilter === 'owned') return !!it.owned;
                            if (colFilter === 'missing') return !it.owned;
                            return true;
                        });
                        bodyPanelHtml = '<div class="rpg-chr-coll-bar">'
                            + '  <span>焦點大寶總進度：<strong>' + coll.ownedCount + ' / ' + coll.totalCount + '（' + coll.pct + '%）</strong></span>'
                            + '  <div class="rpg-chr-coll-track"><div class="rpg-chr-coll-fill" style="width:' + Math.max(0, Math.min(100, coll.pct)) + '%"></div></div>'
                            + '  <div class="rpg-chr-subtabs">'
                            + '    <button type="button" data-chr-filter="all" class="rpg-chr-subtab' + (colFilter === 'all' ? ' is-on' : '') + '">全部 ' + coll.totalCount + '</button>'
                            + '    <button type="button" data-chr-filter="owned" class="rpg-chr-subtab' + (colFilter === 'owned' ? ' is-on' : '') + '">已持有 ' + coll.ownedCount + '</button>'
                            + '    <button type="button" data-chr-filter="missing" class="rpg-chr-subtab' + (colFilter === 'missing' ? ' is-on' : '') + '">尚缺 ' + Math.max(0, coll.totalCount - coll.ownedCount) + '</button>'
                            + '  </div>'
                            + '</div>'
                            + (filteredItems.length
                                ? ('<div class="rpg-chr-coll-grid">'
                                    + filteredItems.map(function (it) {
                                        var isLeg = it.rarity === 'legendary';
                                        var bossSrc = (it.bossNames || []).join('／');
                                        return '<div class="rpg-chr-item' + (it.owned ? ' is-owned' : '') + (isLeg ? ' is-legend' : '') + '" title="' + escapeHtml(it.name + '（來源：' + bossSrc + '｜印記 ' + it.cost + ' 枚）') + '">'
                                            + '  <div class="rpg-chr-item-name">' + (it.owned ? '✓ ' : '') + escapeHtml(it.name) + '</div>'
                                            + '  <div class="rpg-chr-item-meta"><span>' + escapeHtml(bossSrc) + '</span><span>' + (it.owned ? '已持有' : (it.cost + ' 枚印記')) + '</span></div>'
                                            + '</div>';
                                    }).join('')
                                    + '</div>')
                                : '<div class="rpg-rush-bonus-box">此篩選條件下無品項。</div>');
                    }

                    return '<div id="rpg-chronicle-panel" class="rpg-chr-wrap">' + heroBannerHtml + subTabsHtml + bodyPanelHtml + '</div>';
                };

                bossHallBodyEl.innerHTML = makeTopbarHtml('未載入正式角色（僅可免費練習）')
                    + renderPendingRushBonusBannerHtml()
                    + renderChronicleOnly()
                    + hallFooterHtml;
                bindPendingAndCommonHallEvents();
                bossHallBodyEl.querySelectorAll('[data-chr-sub]').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        hallState.chronicleSubTab = btn.getAttribute('data-chr-sub') || 'records';
                        rpgSfx.playCue('ui_click');
                        renderBossHallModal();
                    });
                });
                bossHallBodyEl.querySelectorAll('[data-chr-filter]').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        hallState.chronicleFilter = btn.getAttribute('data-chr-filter') || 'all';
                        rpgSfx.playCue('ui_click');
                        renderBossHallModal();
                    });
                });
                return;
            }

            // P1 修正：選王面板僅做唯讀快照展示，絕不在此呼叫 applyPlayerStatsObj，避免開面板就免費回滿血魔或復活！
            var displaySnap = localHasLiveRole ? readSandboxPlayerPreset() : engine.player;
            var order = bossHallApi.BOSS_ORDER || ['blackelder', 'baphomet', 'dk'];
            var diffs = bossHallApi.DIFFICULTY_ORDER || ['practice', 'authentic', 'heroic'];
            var curDiff = hallState.selectedDifficulty || (localHasLiveRole ? 'authentic' : 'practice');
            var curBoss = (hallState.selectedBossId && bossHallApi.BOSS_CATALOG[hallState.selectedBossId]) ? hallState.selectedBossId : order[0];
            hallState.selectedBossId = curBoss;
            var liveSyncOn = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
            var tierOrder = bossHallApi.SANDBOX_POWER_ORDER || ['lv35', 'lv55', 'lv75'];
            var tierPresets = bossHallApi.SANDBOX_POWER_PRESETS || {};
            var curTier = hallState.sandboxPowerTier || 'lv55';
            var compCount = localHasLiveRole ? readCompanionsFromPlayer().length : ((engine && engine.state && engine.state.companions) ? engine.state.companions.length : 0);

            var curMercCnt = 0;
            var mercCap = 3;
            try {
                if (localHasLiveRole) {
                    mercCap = (typeof allyActiveCap === 'function') ? Math.min(7, Number(allyActiveCap()) || 3) : ((player.cls === 'royal' || player.cls === '王族') ? 7 : 3);
                }
                if (engine && engine.state && Array.isArray(engine.state.companions)) {
                    curMercCnt = engine.state.companions.filter(function (c) { return c && c.kind === 'merc'; }).length;
                } else if (localHasLiveRole && Array.isArray(player.allies)) {
                    curMercCnt = Math.min(mercCap, player.allies.filter(Boolean).length);
                }
            } catch (eMc) {}
            var mercInlineHtml = (localHasLiveRole && curMercCnt < mercCap)
                ? ('<span id="rpg-hall-merc-tip" class="rpg-hall-merc-inline">'
                    + '傭兵 <strong>' + curMercCnt + '/' + mercCap + '</strong>（掉寶 ×' + (curMercCnt + 1) + '→×' + (mercCap + 1) + '）'
                    + '<button type="button" id="rpg-hall-recruit-merc" class="rpg-hall-merc-btn">招募傭兵</button>'
                    + '</span>')
                : '';

            // v4.11.0 選王頁本尊列：依目前選中首領推薦對應抗性／練功一鍵快換鈕（場內／沙盒／陣亡嚴格鎖定不寫正式存檔）
            var quickPresetHtml = '';
            var epHallApi = root.MOD_EQUIP_PRESETS;
            var inActiveArena = !!(scene.mapData && scene.mapData.isBossHall);
            var sandboxActiveNow = !!(root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function' && root.MOD_SANDBOX_RULES.isActive());
            if (hallState.hallMode === 'single' && localHasLiveRole && !hallState.trialLabel && !inActiveArena && !sandboxActiveNow && !player.dead && epHallApi && typeof epHallApi.isEnabled === 'function' && epHallApi.isEnabled()) {
                var prefInfo = (typeof epHallApi.getPreferredPresetIdForBoss === 'function')
                    ? epHallApi.getPreferredPresetIdForBoss(curBoss, player)
                    : { presetId: (typeof epHallApi.getRecommendedPresetIdForBoss === 'function' ? epHallApi.getRecommendedPresetIdForBoss(curBoss) : 'farm'), isRemembered: false };
                var recPresetId = prefInfo.presetId || 'farm';
                var epList = (typeof epHallApi.listPresets === 'function') ? epHallApi.listPresets(player) : [];
                var epMatch = epList.find(function (x) { return x.id === recPresetId; }) || epList[0];
                if (epMatch) {
                    var hasSaved = epMatch.savedCount > 0;
                    var memPrefix = prefInfo.isRemembered ? '上次：' : '換：';
                    var btnText = hasSaved ? (memPrefix + epMatch.name) : ('預覽' + (epMatch.shortLabel || epMatch.name) + '裝');
                    var pdH = (player && player.d) ? player.d : {};
                    var resTip = '目前抗性 地' + Math.floor(Number(pdH.resEarth != null ? pdH.resEarth : player.resEarth) || 0)
                        + ' / 水' + Math.floor(Number(pdH.resWater != null ? pdH.resWater : player.resWater) || 0)
                        + ' / 風' + Math.floor(Number(pdH.resWind != null ? pdH.resWind : player.resWind) || 0)
                        + ' / 火' + Math.floor(Number(pdH.resFire != null ? pdH.resFire : player.resFire) || 0)
                        + (prefInfo.isRemembered ? '｜已自動預選上次討伐此王慣用方案' : '')
                        + (hasSaved ? '｜點擊一鍵換穿此方案' : '｜尚未儲存此方案：點擊先預覽件數，再按一次確認換穿');
                    var cycleBtnHtml = epList.length > 1
                        ? '<button type="button" id="rpg-hall-cycle-preset" class="rpg-hall-merc-btn" data-boss-id="' + escapeHtml(curBoss) + '" data-cur-preset="' + escapeHtml(epMatch.id) + '" title="為此王切換並記住其他裝備方案">↻</button>'
                        : '';
                    quickPresetHtml = '<button type="button" id="rpg-hall-quick-preset" class="rpg-hall-merc-btn" data-boss-id="' + escapeHtml(curBoss) + '" data-preset-id="' + escapeHtml(epMatch.id) + '" data-preset-focus="' + escapeHtml(epMatch.focus) + '" data-preset-saved="' + (hasSaved ? '1' : '0') + '" title="' + escapeHtml(resTip) + '">' + escapeHtml(btnText) + '</button>' + cycleBtnHtml;
                }
            }
            var powerRightHtml = (quickPresetHtml || mercInlineHtml)
                ? ('<span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap">' + quickPresetHtml + mercInlineHtml + '</span>')
                : '';

            var powerHtml = hallState.trialLabel
                ? '<div class="rpg-hall-power"><span class="rpg-hall-power-lbl" style="color:#ddd6fe">試穿配裝隔離演習中（套用選定配裝能力）</span></div>'
                : (localHasLiveRole
                    ? '<div class="rpg-hall-power" style="justify-content:space-between;width:100%"><span class="rpg-hall-power-lbl" style="color:#86efac">本尊：Lv.' + Math.floor(displaySnap.lv) + ' ' + escapeHtml(displaySnap.name || '冒險者') + '｜AC ' + Math.floor(displaySnap.ac) + ' · MR ' + Math.floor(displaySnap.mr) + ' · 同行 ' + compCount + ' 名</span>' + powerRightHtml + '</div>'
                    : ('<div class="rpg-hall-power">'
                        + '<span class="rpg-hall-power-lbl">測試戰力</span>'
                        + tierOrder.map(function (tid) {
                            var tp = tierPresets[tid];
                            if (!tp) return '';
                            var act = curTier === tid;
                            return '<button type="button" data-sandbox-tier="' + tid + '" class="' + (act ? 'is-on' : '') + '">' + tp.label + '</button>';
                        }).join('')
                        + '</div>'));

            var diffBtnsHtml = '<div class="rpg-hall-diffs">' + diffs.map(function (did) {
                var td = bossHallApi.DIFFICULTY_TIERS[did];
                var active = curDiff === did;
                return '<button type="button" data-hall-diff="' + did + '" class="' + (active ? 'is-on' : '') + '">'
                    + td.label + (td.allowFormalLoot ? '（可領真掉寶）' : '（僅練習）')
                    + '</button>';
            }).join('') + '</div>';

            var intelAll = (typeof bossHallApi.getBossIntelState === 'function')
                ? bossHallApi.getBossIntelState(localHasLiveRole ? player : null)
                : { counts: {} };
            var intelCounts = (intelAll && intelAll.counts) || {};

            // 單王名單依「經典六王／亞丁四大龍」分組顯示，讓 10 王於 1280×800 與手機皆一屏免捲動
            var groups = Array.isArray(bossHallApi.BOSS_GROUPS) && bossHallApi.BOSS_GROUPS.length > 0
                ? bossHallApi.BOSS_GROUPS
                : [{ id: 'all', label: '全部首領', bosses: order }];
            var activeGroupObj = groups[0];
            for (var gi = 0; gi < groups.length; gi++) {
                if (groups[gi].bosses.indexOf(curBoss) >= 0) {
                    activeGroupObj = groups[gi];
                    break;
                }
            }
            var groupTabsHtml = groups.length > 1
                ? ('<div class="rpg-hall-group-tabs">' + groups.map(function (gr) {
                    var on = gr.id === activeGroupObj.id;
                    var hasGrIntel = gr.bosses.some(function (gb) { return (intelCounts[gb] || 0) >= 1; });
                    return '<button type="button" data-hall-group="' + gr.id + '" class="rpg-hall-group-tab' + (on ? ' is-on' : '') + '">'
                        + gr.label + '（' + gr.bosses.length + '）' + (hasGrIntel ? '<span class="rpg-hall-gt-dot" title="此分組持有王蹤情報"></span>' : '')
                        + '</button>';
                }).join('') + '</div>')
                : '';
            var visibleBossOrder = activeGroupObj.bosses;

            var rosterHtml = visibleBossOrder.map(function (bid) {
                var sp = bossHallApi.BOSS_CATALOG[bid];
                var rec = bossHallLedger ? bossHallLedger.getBossRecord(bid) : { bestClearSec: {}, formalClears: 0, practiceClears: 0 };
                var bestSec = formatBestSec(rec && rec.bestClearSec ? rec.bestClearSec[curDiff] : null);
                var cdLeft = bossHallLedger ? bossHallLedger.getCooldownLeftSec(bid, Date.now()) : 0;
                var tierProf = bossHallApi.resolveBossCombatProfile(bid, curDiff, (typeof DB !== 'undefined' && DB.mobs) ? DB.mobs[sp.mobId] : null);
                var hasIntelB = (intelCounts[bid] || 0) >= 1;
                var cdTxt = cdLeft > 0 ? (hasIntelB ? '情報免冷卻' : ('冷卻 ' + formatSecLabel(cdLeft))) : (hasIntelB ? '情報 1/1' : '可正式討伐');
                var cdCol = cdLeft > 0 ? (hasIntelB ? '#7dd3fc' : '#fbbf24') : (hasIntelB ? '#7dd3fc' : '#86efac');
                var isSel = bid === curBoss;
                var artUrl = 'rpg/ui/l1_boss_' + bid + '_hd.jpg?v=l1boss8';
                var accent = resolveBossAccent(bid);
                return '<button type="button" data-hall-select="' + bid + '" class="rpg-hall-roster-item' + (isSel ? ' is-selected' : '') + '" style="--boss-accent:' + accent + '">'
                    + '<div class="rpg-hall-thumb" style="background-image:url(\'' + artUrl + '\')"></div>'
                    + '<div class="rpg-hall-rinfo">'
                    + '  <div class="rpg-hall-rname">' + sp.displayName + '</div>'
                    + '  <div class="rpg-hall-rstats">Lv.' + tierProf.lv + ' · HP ' + tierProf.hp.toLocaleString() + '</div>'
                    + '  <div class="rpg-hall-rmeta"><span>最快 ' + bestSec + '</span><span style="color:' + cdCol + '">' + cdTxt + '</span></div>'
                    + '</div>'
                    + '</button>';
            }).join('');

            var selSp = bossHallApi.BOSS_CATALOG[curBoss];
            var selRec = bossHallLedger ? bossHallLedger.getBossRecord(curBoss) : { bestClearSec: {}, formalClears: 0, practiceClears: 0 };
            var selBest = formatBestSec(selRec && selRec.bestClearSec ? selRec.bestClearSec[curDiff] : null);
            var selCd = bossHallLedger ? bossHallLedger.getCooldownLeftSec(curBoss, Date.now()) : 0;
            var selProf = bossHallApi.resolveBossCombatProfile(curBoss, curDiff, (typeof DB !== 'undefined' && DB.mobs) ? DB.mobs[selSp.mobId] : null);
            var selCdTxt = selCd > 0 ? ('冷卻剩餘 ' + formatSecLabel(selCd)) : '可正式討伐';
            var selDiffObj = bossHallApi.DIFFICULTY_TIERS[curDiff];
            var formalDisabled = curDiff === 'practice';
            var needTicket = selCd > 0 && !formalDisabled;
            var selGate = bossHallLedger ? bossHallLedger.canEnterFormal(curBoss, curDiff, Date.now(), lpGold || 0) : null;
            var selRushCost = (selGate && selGate.rushTicketGold) ? selGate.rushTicketGold : (selSp.ticketGold || 10000);
            var selPityCnt = (selGate && selGate.pityCount != null) ? selGate.pityCount : 0;
            var selPityMax = (selGate && selGate.pityThreshold) || (bossHallApi.PITY_THRESHOLD || 10);
            var selPityReady = !!(selGate && selGate.pityReady);
            var selBestGrade = (selRec.bestGrade && selRec.bestGrade[curDiff]) ? selRec.bestGrade[curDiff] : '';
            var selArtUrl = 'rpg/ui/l1_boss_' + curBoss + '_hd.jpg?v=l1boss8';
            var mechs = String(selSp.summary || '').split(/\s*[／/]\s*/).filter(Boolean);
            var mechHtml = mechs.map(function (m) {
                return '<span class="rpg-hall-mech-chip">' + m + '</span>';
            }).join('') + (selSp.breakablePart
                ? ('<span class="rpg-hall-mech-chip is-part" title="' + selSp.breakablePart.effectDesc + '（正式擊殺印記 +1）">破綻破壞：' + selSp.breakablePart.actionLabel + '</span>')
                : '');
            var hasCurIntel = (intelCounts[curBoss] || 0) >= 1;
            var heroicHpMult = (curDiff === 'heroic' && typeof bossHallApi.computeHeroicPartyHpMult === 'function')
                ? bossHallApi.computeHeroicPartyHpMult(curMercCnt)
                : 1;
            var shownBossHp = curDiff === 'heroic' ? Math.round(selProf.hp * heroicHpMult) : selProf.hp;
            var curOaths = (typeof bossHallApi.normalizeOathIds === 'function')
                ? bossHallApi.normalizeOathIds(hallState.selectedOaths || [], curDiff)
                : [];
            var sigilState = (typeof bossHallApi.getSigilState === 'function')
                ? bossHallApi.getSigilState(localHasLiveRole ? player : null, curBoss)
                : { count: 0, counts: {} };
            var curSigilCnt = Number(sigilState && sigilState.count) || 0;
            var sigilShopOpen = !!hallState.sigilShopOpen;
            var sigilCatalog = (typeof bossHallApi.getBossSigilCatalog === 'function' && typeof DB !== 'undefined' && DB.items)
                ? bossHallApi.getBossSigilCatalog(curBoss, DB.items, localHasLiveRole ? player : null, whItems)
                : [];
            var oathsHtml = '';
            if (curDiff === 'heroic' && Array.isArray(bossHallApi.OATH_ORDER) && bossHallApi.OATH_CATALOG) {
                var expNorm = typeof bossHallApi.computeSigilReward === 'function'
                    ? bossHallApi.computeSigilReward({ bossId: curBoss, difficulty: 'heroic', gradeRank: 'S', formalMode: true, oathIds: curOaths }).count
                    : (2 + curOaths.length);
                var expSss = typeof bossHallApi.computeSigilReward === 'function'
                    ? bossHallApi.computeSigilReward({ bossId: curBoss, difficulty: 'heroic', gradeRank: 'SSS', formalMode: true, oathIds: curOaths }).count
                    : (3 + curOaths.length);
                oathsHtml = renderOathsDetailsHtml(
                    curOaths,
                    '血盟誓約（已立 <strong>' + curOaths.length + '</strong> 條・每立 1 條印記 +1）',
                    '預期：通關 <strong>' + expNorm + '</strong> ／ SSS <strong>' + expSss + '</strong> 枚'
                );
            }
            var featDrops = (typeof bossHallApi.getBossFeaturedDrops === 'function' && typeof DB !== 'undefined' && DB.items)
                ? bossHallApi.getBossFeaturedDrops(curBoss, DB.items, localHasLiveRole ? player : null, whItems)
                : [];
            var sigilHeaderRight = '<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">'
                + '<span id="rpg-hall-sigil-count" class="rpg-hall-sigil-pill">討伐印記：' + curSigilCnt + ' 枚</span>'
                + (sigilCatalog.length
                    ? ('<button type="button" id="rpg-hall-sigil-toggle" class="rpg-hall-sigil-btn' + (sigilShopOpen ? ' is-on' : '') + '">'
                        + (sigilShopOpen ? '返回焦點大寶' : '印記定向兌換') + '</button>')
                    : '')
                + (curDiff === 'heroic' && !sigilShopOpen
                    ? ('<span class="rpg-hall-pity' + (selPityReady ? ' is-ready' : '') + '">'
                        + (selPityReady ? '本場英雄保底必出大寶！' : ('英雄保底 ' + selPityCnt + '/' + selPityMax))
                        + '</span>')
                    : '')
                + '</div>';
            var featHtml = '';
            if (sigilShopOpen && sigilCatalog.length) {
                featHtml = '<div style="display:flex;flex-direction:column;gap:4px">'
                    + '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">'
                    + '  <span class="rpg-hall-mech-title">定向兌換（限未持有、每件每角限換 1 次、不附祝福）</span>'
                    +    sigilHeaderRight
                    + '</div>'
                    + '<div id="rpg-hall-sigil-shop" class="rpg-hall-sigil-shop">'
                    + sigilCatalog.map(function (it) {
                        var rowCls = 'rpg-hall-sigil-row' + (it.isLegend || it.isRelic ? ' is-legend' : '');
                        var btnTxt = '兌換';
                        var btnDis = false;
                        if (!localHasLiveRole) { btnTxt = '需載入角色'; btnDis = true; }
                        else if (it.owned) { btnTxt = '已持有'; btnDis = true; }
                        else if (it.exchanged) { btnTxt = '已兌換'; btnDis = true; }
                        else if (!it.canExchange) { btnTxt = '差 ' + Math.max(1, it.cost - curSigilCnt) + ' 枚'; btnDis = true; }
                        return '<div class="' + rowCls + '">'
                            + '<span class="rpg-hall-sigil-name">' + (it.owned ? '✓ ' : '✦ ') + it.name + '</span>'
                            + '<span style="display:inline-flex;align-items:center">'
                            + '  <span class="rpg-hall-sigil-cost">' + it.cost + ' 枚</span>'
                            + '  <button type="button" data-sigil-exchange="' + it.id + '" class="rpg-hall-sigil-exbtn"' + (btnDis ? ' disabled' : '') + '>' + btnTxt + '</button>'
                            + '</span>'
                            + '</div>';
                    }).join('')
                    + '</div></div>';
            } else if (featDrops.length) {
                featHtml = '<div style="display:flex;flex-direction:column;gap:4px">'
                    + '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">'
                    + '  <span class="rpg-hall-mech-title">焦點大寶池（完整原版掉落＋頭目祝福／萬能藥）</span>'
                    +    sigilHeaderRight
                    + '</div>'
                    + '<div class="rpg-hall-loot-chips">'
                    + featDrops.map(function (fd) {
                        var cls = 'rpg-hall-drop-chip' + (fd.owned ? ' is-owned' : (fd.isLegend || fd.isRelic ? ' is-legend' : ''));
                        return '<span class="' + cls + '">' + (fd.owned ? '✓ ' : '✦ ') + fd.name + (fd.owned ? '（已持有）' : '') + '</span>';
                    }).join('')
                    + '</div></div>';
            }
            var ruleNote = formalDisabled
                ? '體驗版不耗水、不計冷卻，切至真身或英雄可領真實掉寶與討伐印記。'
                : (curDiff === 'heroic'
                    ? ('雙重掉寶＋S/SSS 最高 1.75×＋討伐印記｜冷卻 ' + Math.round((selSp.cooldownSec || 600) / 60) + ' 分（急襲 ' + selRushCost.toLocaleString() + ' 金）')
                    : ('原版掉落＋傭兵倍率＋討伐印記 1 枚｜冷卻 ' + Math.round((selSp.cooldownSec || 600) / 60) + ' 分（急襲 ' + selRushCost.toLocaleString() + ' 金）'));

            var oathSuffix = curOaths.length > 0 ? ('（已立 ' + curOaths.length + ' 條誓約）') : '';
            var heroHtml = '<div class="rpg-hall-hero">'
                + '  <div class="rpg-hall-hero-art" style="background-image:url(\'' + selArtUrl + '\')">'
                + '    <div class="rpg-hall-hero-scrim"></div>'
                + '    <div class="rpg-hall-hero-top">'
                + (hasCurIntel ? '<span id="rpg-hall-intel-pill" class="rpg-hall-hero-pill is-intel">王蹤情報 1/1（可免冷卻）</span>' : '')
                + (selBestGrade ? ('<span class="rpg-hall-hero-pill">最高評級：<strong>' + selBestGrade + '</strong></span>') : '')
                + '      <span class="rpg-hall-hero-pill">最快通關：<strong>' + selBest + '</strong></span>'
                + '      <span class="rpg-hall-hero-pill' + (selCd > 0 ? ' is-cd' : '') + '">' + selCdTxt + '</span>'
                + '    </div>'
                + '    <div class="rpg-hall-hero-head">'
                + '      <div class="rpg-hall-hero-arena">' + (selSp.arenaTitle || '') + '</div>'
                + '      <div class="rpg-hall-hero-title">' + selSp.displayName + '</div>'
                + '      <div class="rpg-hall-hero-badges">'
                + '        <span>Lv.' + selProf.lv + '</span>'
                + '        <span>HP ' + shownBossHp.toLocaleString() + (curDiff === 'heroic' && curMercCnt > 0 ? ('（同行 ×' + heroicHpMult.toFixed(2) + '）') : '') + '</span>'
                + '        <span>' + selDiffObj.label + '</span>'
                + '      </div>'
                + '    </div>'
                + '  </div>'
                + '  <div class="rpg-hall-hero-body">'
                + '    <div style="display:flex;flex-direction:column;gap:4px">'
                + (!sigilShopOpen ? ('      <div class="rpg-hall-mech-title">頭目核心機制與警戒</div><div class="rpg-hall-mech-list">' + mechHtml + '</div>') : '')
                +        featHtml
                + (!sigilShopOpen ? oathsHtml : '')
                + (!sigilShopOpen ? ('      <div class="rpg-hall-rule-note">' + ruleNote + '</div>') : '')
                + '    </div>'
                + '    <div class="rpg-hall-actions">'
                + '      <button type="button" data-hall-go="' + curBoss + '" data-formal="0" class="rpg-hall-act-secondary">' + (localHasLiveRole ? '免費練習（同本尊・不耗水）' : '免費練習') + '</button>'
                + (needTicket && hasCurIntel
                    ? '<button type="button" data-hall-go="' + curBoss + '" data-formal="1" data-intel="1" class="rpg-hall-act-primary">使用王蹤情報免費討伐' + oathSuffix + '</button>'
                    : (needTicket
                        ? '<button type="button" data-hall-go="' + curBoss + '" data-formal="1" data-ticket="1" class="rpg-hall-act-primary">付 ' + selRushCost.toLocaleString() + ' 金急襲' + oathSuffix + '</button>'
                        : '<button type="button" data-hall-go="' + curBoss + '" data-formal="1" ' + (formalDisabled ? 'disabled ' : '') + 'class="rpg-hall-act-primary">' + (formalDisabled ? '正式討伐（需切換難度）' : ('正式討伐（領真掉寶）' + oathSuffix)) + '</button>'))
                + '    </div>'
                + '  </div>'
                + '</div>';

            if (hallMode === 'rush' && bossHallApi.BOSS_RUSH_CATALOG && Array.isArray(bossHallApi.BOSS_RUSH_ORDER)) {
                var rushOrder = bossHallApi.BOSS_RUSH_ORDER;
                var curRushId = (hallState.selectedRushId && bossHallApi.BOSS_RUSH_CATALOG[hallState.selectedRushId]) ? hallState.selectedRushId : rushOrder[0];
                hallState.selectedRushId = curRushId;
                var rushRosterHtml = rushOrder.map(function (rid) {
                    var rsp = bossHallApi.BOSS_RUSH_CATALOG[rid];
                    var rRec = (bossHallLedger && typeof bossHallLedger.getRushRecord === 'function') ? bossHallLedger.getRushRecord(rid) : { bestClearSec: {} };
                    var rBest = formatBestSec(rRec && rRec.bestClearSec ? rRec.bestClearSec[curDiff] : null);
                    var rCd = (bossHallLedger && typeof bossHallLedger.getRushCooldownLeftSec === 'function') ? bossHallLedger.getRushCooldownLeftSec(rid, Date.now()) : 0;
                    var rCdTxt = rCd > 0 ? ('冷卻 ' + formatSecLabel(rCd)) : '可正式連戰';
                    var rArt = 'rpg/ui/l1_boss_' + rsp.bosses[rsp.bosses.length - 1] + '_hd.jpg?v=l1boss8';
                    var isSelR = rid === curRushId;
                    return '<button type="button" data-rush-select="' + rid + '" class="rpg-hall-roster-item' + (isSelR ? ' is-selected' : '') + '" style="--boss-accent:' + (rid === 'dragons' ? '#f97316' : (rid === 'hexad' ? '#e11d48' : '#f59e0b')) + '">'
                        + '<div class="rpg-hall-thumb" style="background-image:url(\'' + rArt + '\')"></div>'
                        + '<div class="rpg-hall-rinfo">'
                        + '  <div class="rpg-hall-rname">' + rsp.name + '</div>'
                        + '  <div class="rpg-hall-rstats">' + rsp.bosses.length + ' 關連戰 · 全通各王印記 +' + rsp.clearBonusPerBoss + '</div>'
                        + '  <div class="rpg-hall-rmeta"><span>最快 ' + rBest + '</span><span style="color:' + (rCd > 0 ? '#fbbf24' : '#86efac') + '">' + rCdTxt + '</span></div>'
                        + '</div>'
                        + '</button>';
                }).join('');

                var selRush = bossHallApi.BOSS_RUSH_CATALOG[curRushId];
                var selRushRec = (bossHallLedger && typeof bossHallLedger.getRushRecord === 'function') ? bossHallLedger.getRushRecord(curRushId) : { bestClearSec: {} };
                var selRushBest = formatBestSec(selRushRec && selRushRec.bestClearSec ? selRushRec.bestClearSec[curDiff] : null);
                var selRushGate = (bossHallLedger && typeof bossHallLedger.canEnterRushFormal === 'function') ? bossHallLedger.canEnterRushFormal(curRushId, curDiff, Date.now(), lpGold || 0) : null;
                var selRushCd = (selRushGate && selRushGate.cooldownLeftSec) || 0;
                var selRushTicket = (selRushGate && selRushGate.rushTicketGold) || selRush.ticketGold;
                var selRushNeedTicket = selRushCd > 0 && curDiff !== 'practice';
                var selRushArt = 'rpg/ui/l1_boss_' + selRush.bosses[selRush.bosses.length - 1] + '_hd.jpg?v=l1boss8';
                var routeChainHtml = selRush.bosses.map(function (bid, idx) {
                    var bsp = bossHallApi.getBossSpec(bid);
                    return (idx > 0 ? '<span class="rpg-rush-arrow">→</span>' : '')
                        + '<span class="rpg-rush-node">' + (idx + 1) + '. ' + (bsp ? bsp.name : bid) + '</span>';
                }).join('');
                var rushCurOaths = (typeof bossHallApi.normalizeOathIds === 'function')
                    ? bossHallApi.normalizeOathIds(hallState.selectedOaths || [], curDiff)
                    : [];
                var rushOathsHtml = '';
                if (curDiff === 'heroic' && Array.isArray(bossHallApi.OATH_ORDER) && bossHallApi.OATH_CATALOG) {
                    rushOathsHtml = renderOathsDetailsHtml(rushCurOaths, '血盟誓約（已立 <strong>' + rushCurOaths.length + '</strong> 條・每關印記 +1）', '展開調整');
                }
                var rushOathSuffix = rushCurOaths.length > 0 ? ('（已立 ' + rushCurOaths.length + ' 條誓約）') : '';
                var rushHeroHtml = '<div class="rpg-hall-hero">'
                    + '  <div class="rpg-hall-hero-art" style="background-image:url(\'' + selRushArt + '\')">'
                    + '    <div class="rpg-hall-hero-scrim"></div>'
                    + '    <div class="rpg-hall-hero-top">'
                    + '      <span class="rpg-hall-hero-pill">最快總耗時：<strong>' + selRushBest + '</strong></span>'
                    + '      <span class="rpg-hall-hero-pill' + (selRushCd > 0 ? ' is-cd' : '') + '">' + (selRushCd > 0 ? ('冷卻剩餘 ' + formatSecLabel(selRushCd)) : '可正式連戰') + '</span>'
                    + '    </div>'
                    + '    <div class="rpg-hall-hero-head">'
                    + '      <div class="rpg-hall-hero-arena">亞丁連戰試煉｜跨關延續血魔・關間 3 選 1 天堂祝福</div>'
                    + '      <div class="rpg-hall-hero-title">' + selRush.name + '</div>'
                    + '      <div class="rpg-hall-hero-badges">'
                    + '        <span>共 ' + selRush.bosses.length + ' 關</span>'
                    + '        <span>全通各王印記 +' + selRush.clearBonusPerBoss + '</span>'
                    + '        <span>' + (bossHallApi.DIFFICULTY_TIERS[curDiff] ? bossHallApi.DIFFICULTY_TIERS[curDiff].label : curDiff) + '</span>'
                    + '      </div>'
                    + '    </div>'
                    + '  </div>'
                    + '  <div class="rpg-hall-hero-body">'
                    + '    <div style="display:flex;flex-direction:column;gap:6px">'
                    + '      <div class="rpg-hall-mech-title">試煉首領順序</div>'
                    + '      <div class="rpg-rush-route-chain">' + routeChainHtml + '</div>'
                    + '      <div class="rpg-rush-bonus-box">✦ 每擊敗一關即整補 35% 血魔並自 9 張天堂卷軸中 <strong>3 選 1 強化</strong>（僅限本輪生效，絕不影響永久數值）；中途陣亡保留已過關卡之掉寶與印記，全通額外獲得全路線 <strong>各王印記 +' + selRush.clearBonusPerBoss + ' 枚</strong>（獨立冷卻 ' + Math.round(selRush.cooldownSec / 60) + ' 分）。</div>'
                    +        rushOathsHtml
                    + '    </div>'
                    + '    <div class="rpg-hall-actions">'
                    + '      <button type="button" data-rush-go="' + curRushId + '" data-formal="0" class="rpg-hall-act-secondary">免費練習連戰（不耗水）</button>'
                    + (selRushNeedTicket
                        ? '<button type="button" data-rush-go="' + curRushId + '" data-formal="1" data-ticket="1" class="rpg-hall-act-primary">付 ' + selRushTicket.toLocaleString() + ' 金急襲連戰' + rushOathSuffix + '</button>'
                        : '<button type="button" data-rush-go="' + curRushId + '" data-formal="1" ' + (curDiff === 'practice' ? 'disabled ' : '') + 'class="rpg-hall-act-primary">' + (curDiff === 'practice' ? '正式連戰（需切換難度）' : ('正式連戰（領真掉寶＋加碼）' + rushOathSuffix)) + '</button>')
                    + '    </div>'
                    + '  </div>'
                    + '</div>';

                var pendingRushHtml = renderPendingRushBonusBannerHtml();

                bossHallBodyEl.innerHTML = makeTopbarHtml('未載入正式角色（僅可免費練習）')
                    + pendingRushHtml
                    + '<div class="rpg-hall-controls">' + diffBtnsHtml + powerHtml + '</div>'
                    + '<div class="rpg-hall-stage">'
                    + '  <div class="rpg-hall-roster is-rush">' + rushRosterHtml + '</div>'
                    +    rushHeroHtml
                    + '</div>'
                    + hallFooterHtml;
            } else {
                var rematch = resolveQuickRematchTarget(bossHallApi, bossHallLedger, Date.now(), { hasLiveRole: localHasLiveRole });
                var rematchBarHtml = '<div id="rpg-hall-quick-rematch" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 10px;background:rgba(28,21,13,0.92);border:1px solid #8a6c3a">'
                    + '<span style="font-size:11.5px;color:#dfd2b8">快速出擊：<strong style="color:#fde68a">' + escapeHtml(rematch.label) + '</strong> <span style="color:#a8987b">｜' + escapeHtml(rematch.note) + '</span></span>'
                    + '<button type="button" id="rpg-hall-quick-rematch-btn" class="rpg-hall-act-primary" style="flex:0 0 auto;padding:5px 12px;font-size:12px"' + (rematch.disabled ? ' disabled' : '') + '>' + escapeHtml(rematch.label) + '</button>'
                    + '</div>';
                bossHallBodyEl.innerHTML = makeTopbarHtml('未載入正式角色（僅可免費練習）')
                    + renderPendingRushBonusBannerHtml()
                    + rematchBarHtml
                    + '<div class="rpg-hall-controls">' + diffBtnsHtml + powerHtml + '</div>'
                    + '<div class="rpg-hall-stage">'
                    + '  <div class="rpg-hall-roster-col">' + groupTabsHtml + '<div class="rpg-hall-roster">' + rosterHtml + '</div></div>'
                    +    heroHtml
                    + '</div>'
                    + hallFooterHtml;
            }

            bindPendingAndCommonHallEvents();
            var quickRematchBtn = bossHallBodyEl.querySelector('#rpg-hall-quick-rematch-btn');
            if (quickRematchBtn) {
                quickRematchBtn.addEventListener('click', function () {
                    var freshTarget = resolveQuickRematchTarget(bossHallApi, bossHallLedger, Date.now(), { hasLiveRole: localHasLiveRole });
                    if (!freshTarget || freshTarget.disabled) {
                        showToast('目前沒有已就緒的曾通關單王', '#fbbf24');
                        renderBossHallModal();
                        return;
                    }
                    // 嚴守紅線：零自動換裝、零急襲金、零情報消耗、零自動新誓約
                    enterBossHall(freshTarget.bossId, freshTarget.difficulty, freshTarget.formal, false, [], false);
                });
            }
            bossHallBodyEl.querySelectorAll('[data-rush-select]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    hallState.selectedRushId = btn.getAttribute('data-rush-select') || 'trio';
                    rpgSfx.playCue('ui_click');
                    renderBossHallModal();
                });
            });
            bossHallBodyEl.querySelectorAll('[data-rush-go]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var rid = btn.getAttribute('data-rush-go');
                    var isFormal = btn.getAttribute('data-formal') === '1';
                    var useTicket = btn.getAttribute('data-ticket') === '1';
                    startBossRush(rid, hallState.selectedDifficulty, isFormal, useTicket);
                });
            });

            bossHallBodyEl.querySelectorAll('[data-hall-group]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var gid = btn.getAttribute('data-hall-group');
                    var grs = Array.isArray(bossHallApi.BOSS_GROUPS) ? bossHallApi.BOSS_GROUPS : [];
                    for (var g2 = 0; g2 < grs.length; g2++) {
                        if (grs[g2].id === gid && grs[g2].bosses.length > 0) {
                            if (grs[g2].bosses.indexOf(hallState.selectedBossId) < 0) {
                                hallState.selectedBossId = grs[g2].bosses[0];
                            }
                            break;
                        }
                    }
                    rpgSfx.playCue('ui_click');
                    renderBossHallModal();
                });
            });
            bossHallBodyEl.querySelectorAll('[data-hall-select]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    hallState.selectedBossId = btn.getAttribute('data-hall-select') || order[0];
                    renderBossHallModal();
                });
            });
            // 手機橫向名單重繪後維持目前所選首領於可視區中央，避免捲回第一隻（v4.8.1 P2-2）
            try {
                if (typeof window !== 'undefined' && window.innerWidth <= 768) {
                    var selRosterBtn = bossHallBodyEl.querySelector('.rpg-hall-roster-item.is-selected');
                    if (selRosterBtn && typeof selRosterBtn.scrollIntoView === 'function') {
                        selRosterBtn.scrollIntoView({ inline: 'center', block: 'nearest' });
                    }
                }
            } catch (eScr) {}

            bossHallBodyEl.querySelectorAll('[data-sandbox-tier]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var tid = btn.getAttribute('data-sandbox-tier');
                    applySandboxPowerTier(tid, false);
                    renderBossHallModal();
                });
            });

            bossHallBodyEl.querySelectorAll('[data-hall-diff]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    hallState.selectedDifficulty = btn.getAttribute('data-hall-diff') || 'practice';
                    renderBossHallModal();
                });
            });
            bossHallBodyEl.querySelectorAll('[data-hall-go]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var bid = btn.getAttribute('data-hall-go');
                    var isFormal = btn.getAttribute('data-formal') === '1';
                    var useTicket = btn.getAttribute('data-ticket') === '1';
                    var useIntel = btn.getAttribute('data-intel') === '1';
                    enterBossHall(bid, hallState.selectedDifficulty, isFormal, useTicket, null, useIntel);
                });
            });
            bossHallBodyEl.querySelectorAll('[data-hall-oath]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var oid = btn.getAttribute('data-hall-oath');
                    if (!oid) return;
                    var list = Array.isArray(hallState.selectedOaths) ? hallState.selectedOaths.slice() : [];
                    var idx = list.indexOf(oid);
                    if (idx >= 0) list.splice(idx, 1);
                    else list.push(oid);
                    hallState.selectedOaths = list;
                    hallState.oathsFoldOpen = true;
                    rpgSfx.playCue('ui_click');
                    renderBossHallModal();
                });
            });
            var sigilToggleBtn = bossHallBodyEl.querySelector('#rpg-hall-sigil-toggle');
            if (sigilToggleBtn) {
                sigilToggleBtn.addEventListener('click', function () {
                    hallState.sigilShopOpen = !hallState.sigilShopOpen;
                    rpgSfx.playCue('ui_click');
                    renderBossHallModal();
                });
            }
            bossHallBodyEl.querySelectorAll('[data-sigil-exchange]').forEach(function (btn) {
                btn.addEventListener('click', async function () {
                    var itemId = btn.getAttribute('data-sigil-exchange');
                    if (!itemId || !saveBridge || typeof saveBridge.exchangeSigil !== 'function') {
                        showToast('印記兌換橋接尚未就緒', '#fbbf24');
                        return;
                    }
                    btn.disabled = true;
                    try {
                        var exRes = await saveBridge.exchangeSigil(curBoss, itemId, { warehouseItems: whItems });
                        if (exRes && exRes.ok) {
                            rpgSfx.playCue('victory_fanfare');
                            showToast('兌換成功！獲得【' + (exRes.itemName || itemId) + '】（剩餘 ' + (exRes.remainingSigils || 0) + ' 枚）', '#fde047');
                            appendLog('以 ' + (exRes.cost || 0) + ' 枚討伐印記定向兌換【' + (exRes.itemName || itemId) + '】！', '#fde047');
                            renderBossHallModal();
                        } else {
                            btn.disabled = false;
                            showToast(translateSyncError(exRes && exRes.reason), '#f87171');
                        }
                    } catch (eEx) {
                        btn.disabled = false;
                        showToast('兌換時發生例外，印記已保留', '#f87171');
                    }
                });
            });
            var cyclePresetBtn = bossHallBodyEl.querySelector('#rpg-hall-cycle-preset');
            if (cyclePresetBtn && root.MOD_EQUIP_PRESETS && typeof root.MOD_EQUIP_PRESETS.listPresets === 'function' && typeof root.MOD_EQUIP_PRESETS.rememberBossPreset === 'function') {
                cyclePresetBtn.addEventListener('click', function () {
                    var bKey = cyclePresetBtn.getAttribute('data-boss-id') || hallState.selectedBossId || '';
                    var curPid = cyclePresetBtn.getAttribute('data-cur-preset') || '';
                    var listP = root.MOD_EQUIP_PRESETS.listPresets(player) || [];
                    if (listP.length < 2 || !bKey) return;
                    var idxP = listP.findIndex(function (x) { return x.id === curPid; });
                    var nextP = listP[(idxP + 1) % listP.length];
                    if (nextP) {
                        root.MOD_EQUIP_PRESETS.rememberBossPreset(bKey, nextP.id);
                        rpgSfx.playCue('ui_click');
                        showToast('已為此王記住方案：【' + nextP.name + '】', '#fde68a');
                        renderBossHallModal();
                    }
                });
            }
            var quickPresetBtn = bossHallBodyEl.querySelector('#rpg-hall-quick-preset');
            if (quickPresetBtn && root.MOD_EQUIP_PRESETS) {
                quickPresetBtn.addEventListener('click', async function () {
                    if (scene.mapData && scene.mapData.isBossHall) {
                        showToast('請先離開戰鬥場地再更換裝備方案', '#fbbf24');
                        return;
                    }
                    if (root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function' && root.MOD_SANDBOX_RULES.isActive()) {
                        showToast('魔改沙盒啟用中，禁止寫入裝備方案', '#fbbf24');
                        return;
                    }
                    rpgSfx.playCue('ui_click');
                    var pid = quickPresetBtn.getAttribute('data-preset-id') || 'farm';
                    var pfocus = quickPresetBtn.getAttribute('data-preset-focus') || 'farm';
                    var isSaved = quickPresetBtn.getAttribute('data-preset-saved') === '1';
                    var armed = quickPresetBtn.getAttribute('data-preset-armed') === '1';
                    if (!isSaved && !armed && typeof root.MOD_EQUIP_PRESETS.recommendPresetLoadout === 'function') {
                        var recPv = root.MOD_EQUIP_PRESETS.recommendPresetLoadout(pfocus, player);
                        var chCnt = (recPv && recPv.changeCount) || 0;
                        quickPresetBtn.setAttribute('data-preset-armed', '1');
                        quickPresetBtn.textContent = '確認換 ' + chCnt + ' 件並存入';
                        showToast('自動挑裝預覽：預計更換 ' + chCnt + ' 件裝備，再點一次即可原子換穿並存入方案', '#fde047');
                        return;
                    }
                    quickPresetBtn.disabled = true;
                    try {
                        var res = isSaved
                            ? await root.MOD_EQUIP_PRESETS.applyPreset(pid)
                            : await root.MOD_EQUIP_PRESETS.applyRecommendedLoadout(pfocus, true);
                        if (res && res.ok) {
                            var bossForMem = quickPresetBtn.getAttribute('data-boss-id') || hallState.selectedBossId || '';
                            if (bossForMem && typeof root.MOD_EQUIP_PRESETS.rememberBossPreset === 'function') {
                                root.MOD_EQUIP_PRESETS.rememberBossPreset(bossForMem, pid);
                            }
                            var sm = res.summary || {};
                            var eqCnt = Number(res.switchedCount) || (sm.switched && sm.switched.length) || 0;
                            var curCnt = Number(res.alreadyCount) || (sm.alreadyEquipped && sm.alreadyEquipped.length) || 0;
                            showToast('一鍵換裝完成（更換 ' + eqCnt + ' 件、維持 ' + curCnt + ' 件）', '#86efac');
                            appendLog('殿堂備戰快換裝備完成（更換 ' + eqCnt + ' 件）', '#86efac');
                            renderBossHallModal();
                        } else {
                            quickPresetBtn.disabled = false;
                            showToast(translateSyncError(res && res.reason), '#f87171');
                        }
                    } catch (eQp) {
                        quickPresetBtn.disabled = false;
                        showToast('換裝時發生例外，已自動回滾保持原穿戴', '#f87171');
                    }
                });
            }
            var recruitMercBtn = bossHallBodyEl.querySelector('#rpg-hall-recruit-merc');
            if (recruitMercBtn) {
                recruitMercBtn.addEventListener('click', function () {
                    rpgSfx.playCue('ui_click');
                    if (typeof scene.closeRpgScene === 'function') scene.closeRpgScene();
                    setTimeout(function () {
                        try {
                            if (root.L1_WIN_MGR && typeof root.L1_WIN_MGR.open === 'function' && typeof root.L1_WIN_MGR.isDesktopActive === 'function' && root.L1_WIN_MGR.isDesktopActive()) {
                                root.L1_WIN_MGR.open('community', 'recruit');
                            } else if (root.MOD_SHELL_INTEGRATE && typeof root.MOD_SHELL_INTEGRATE.navigate === 'function') {
                                root.MOD_SHELL_INTEGRATE.navigate('workbench:recruit');
                            } else if (root.L1_WIN_MGR && typeof root.L1_WIN_MGR.open === 'function') {
                                root.L1_WIN_MGR.open('squad');
                            } else if (typeof switchTab === 'function') {
                                switchTab('squad');
                            } else {
                                var sqBtn = typeof document !== 'undefined' && document.querySelector('[data-tab="squad"], #btn-tab-squad');
                                if (sqBtn) sqBtn.click();
                            }
                        } catch (eSq) {}
                    }, 80);
                });
            }
        }

        function openBossHallModal() {
            if (!bossHallModalEl) return;
            // P2-3：打開選王畫面時先隱藏戰報，防止敗退重啟遇冷卻時雙視窗疊加遮擋急襲按鈕（關閉選王後由 reshowDefeatReportIfDead 恢復）
            if (battleReportModalEl) battleReportModalEl.style.display = 'none';
            try {
                // P0-2：若開啟於純唯讀「亞丁英靈名冊」分頁，絕不執行舊印記寫回補發
                if (hallState.hallMode !== 'chronicle'
                    && typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel
                    && saveBridge && typeof saveBridge.backfillLegacySigils === 'function' && bossHallLedger) {
                    if (typeof bossHallLedger.setScopeKey === 'function') bossHallLedger.setScopeKey(resolveLedgerScopeKey());
                    var bfRes = saveBridge.backfillLegacySigils(bossHallLedger);
                    if (bfRes && bfRes.ok && bfRes.total > 0) {
                        showToast('已依歷史英雄通關補發 ' + bfRes.total + ' 枚討伐印記！', '#fde047');
                        appendLog('歷史英雄通關一次性補發討伐印記共 ' + bfRes.total + ' 枚', '#fde047');
                    }
                }
            } catch (eBf) {}
            renderBossHallModal();
            if (bossHallBodyEl) bossHallBodyEl.scrollTop = 0;
            bossHallModalEl.style.display = 'flex';
            syncModalOpenClass();
        }

        function getToiLedger() {
            var toiApi = root.MOD_RPG_TOI;
            if (!toiApi || typeof toiApi.createToiLedger !== 'function') return null;
            if (!scene._toiLedger) scene._toiLedger = toiApi.createToiLedger({ scopeKey: resolveLedgerScopeKey() });
            if (typeof scene._toiLedger.setScopeKey === 'function') scene._toiLedger.setScopeKey(resolveLedgerScopeKey());
            return scene._toiLedger;
        }

        function getSiegeLedger() {
            var sgApi = root.MOD_RPG_SIEGE_DEFENSE;
            if (!sgApi || typeof sgApi.createSiegeLedger !== 'function') return null;
            if (!scene._siegeLedger) scene._siegeLedger = sgApi.createSiegeLedger({ scopeKey: resolveLedgerScopeKey() });
            if (typeof scene._siegeLedger.setScopeKey === 'function') scene._siegeLedger.setScopeKey(resolveLedgerScopeKey());
            return scene._siegeLedger;
        }

        function getAssaultLedger() {
            var asApi = root.MOD_RPG_SIEGE_ASSAULT;
            if (!asApi || typeof asApi.createAssaultLedger !== 'function') return null;
            if (!scene._assaultLedger) scene._assaultLedger = asApi.createAssaultLedger({ scopeKey: resolveLedgerScopeKey() });
            if (typeof scene._assaultLedger.setScopeKey === 'function') scene._assaultLedger.setScopeKey(resolveLedgerScopeKey());
            return scene._assaultLedger;
        }

        async function startKentSiegeDefense(difficulty, formalMode, extraOpts) {
            if (hallEntering) return { ok: false, reason: 'entering_in_progress' };
            var ext = extraOpts || {};
            var isWindwoodAssault = ext.siegeVariant === 'windwood_assault';
            var modeLabel = isWindwoodAssault ? '風木破門攻城' : '肯特守城';
            var sgApi = isWindwoodAssault ? root.MOD_RPG_SIEGE_ASSAULT : root.MOD_RPG_SIEGE_DEFENSE;
            if (!sgApi) return { ok: false, reason: 'siege_unavailable' };
            var siegeVariant = isWindwoodAssault ? 'windwood_assault' : (ext.siegeVariant === 'endless' ? 'endless' : 'standard');
            var siegeDeployment = ext.siegeDeployment || null, siegeDeploymentPreset = ext.siegeDeploymentPreset || 'balanced';
            hallEntering = true;
            var enabledLiveHere = false, prevLiveSync = !!(saveBridge && saveBridge.getStats().liveSyncEnabled), prevFormalEntry = hallState.formalEntry, siegeLedgerPrevSnap = null;
            var entryScope = resolveLedgerScopeKey(), sgLedger = isWindwoodAssault ? getAssaultLedger() : getSiegeLedger();
            var restoreOnFail = async function () {
                hallState.formalEntry = prevFormalEntry;
                if (siegeLedgerPrevSnap && sgLedger) {
                    var rr = null;
                    try { rr = sgLedger.restoreSnapshot(siegeLedgerPrevSnap); } catch (eRs) { rr = { ok: false }; }
                    if (!rr || rr.ok === false) showToast(modeLabel + '冷卻退還失敗，請檢查瀏覽器儲存空間', '#f87171');
                    siegeLedgerPrevSnap = null;
                }
                if (saveBridge) {
                    if (enabledLiveHere) { try { saveBridge.disableLiveSync(); } catch (eDs) {} if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                    else if (prevLiveSync && !saveBridge.getStats().liveSyncEnabled && typeof saveBridge.enableLiveSync === 'function') {
                        try { var rRe = await saveBridge.enableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(!!(rRe && rRe.ok)); } catch (eRe) { if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                    }
                }
            };
            try {
                var wantFormal = !!formalMode;
                var diff = wantFormal ? 'authentic' : (difficulty === 'authentic' ? 'authentic' : 'practice');
                if (wantFormal && hallState.trialLabel) { showToast('試穿沙盒僅限隔離演練，不可正式領獎', '#fbbf24'); reshowDefeatReportIfDead(); return { ok: false, reason: 'trial_mode_isolated' }; }
                var localHasLiveRole = !!(typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel);
                if (wantFormal) {
                    if (!localHasLiveRole || !saveBridge) { showToast('請先載入正式角色再啟動正式' + modeLabel, '#fbbf24'); reshowDefeatReportIfDead(); return { ok: false, reason: 'no_live_role' }; }
                    if (!sgLedger) { showToast(modeLabel + '帳本模組異常，無法啟動正式模式', '#f87171'); reshowDefeatReportIfDead(); return { ok: false, reason: 'ledger_unavailable' }; }
                    if (typeof saveBridge.canEnterLive === 'function') {
                        var cwS = saveBridge.canEnterLive();
                        if (!cwS || !cwS.ok) { showToast(translateSyncError(cwS && cwS.reason), '#fbbf24'); reshowDefeatReportIfDead(); return cwS || { ok: false, reason: 'not_active_writer' }; }
                    }
                    var sgNow = Date.now(), sgCd = sgLedger.getCooldownLeftSec(sgNow);
                    if (sgCd > 0) { showToast('正式' + modeLabel + '領獎冷卻中（餘 ' + Math.ceil(sgCd / 60) + ' 分），可改點免費演練', '#fbbf24'); return { ok: false, reason: 'cooldown', cdLeft: sgCd }; }
                    var syncS = await ensureFormalLiveSync();
                    if (!syncS.ok) return syncS.res;
                    enabledLiveHere = syncS.enabledHere;
                    if (resolveLedgerScopeKey() !== entryScope) { await restoreOnFail(); showToast('偵測到角色已切換，已中止正式' + modeLabel + '進場', '#f87171'); reshowDefeatReportIfDead(); return { ok: false, reason: 'role_changed' }; }
                    var mkS = sgLedger.markFormalEntry(sgNow);
                    if (!mkS || mkS.ok === false) { await restoreOnFail(); showToast(modeLabel + '帳本讀取或寫入失敗，無法啟動正式模式', '#f87171'); reshowDefeatReportIfDead(); return { ok: false, reason: (mkS && mkS.reason) || 'ledger_save_failed' }; }
                    siegeLedgerPrevSnap = mkS.prevSnapshot || null;
                } else if (saveBridge && prevLiveSync && localHasLiveRole) {
                    saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                }

                if (localHasLiveRole) applyPlayerStatsObj(readSandboxPlayerPreset());
                engine.player.dead = false; engine.player.hp = engine.player.mhp; engine.player.mp = engine.player.mmp;
                engine.player.unlimitedPracticePot = !wantFormal && localHasLiveRole;
                hallState.activeRush = null; hallState.activeToi = null; hallState.formalEntry = wantFormal;
                if (bossHallModalEl) bossHallModalEl.style.display = 'none';
                syncModalOpenClass();
                var swOk = switchMap('boss_hall', 1, null, null, {
                    bossId: isWindwoodAssault ? 'windwood_siege' : 'kent_siege',
                    difficulty: diff, formalMode: wantFormal, oaths: [], rush: null,
                    siegeVariant: siegeVariant, siegeDeployment: siegeDeployment, siegeDeploymentPreset: siegeDeploymentPreset,
                    siegeEntryScope: entryScope
                });
                if (swOk === false) throw new Error('switch_map_failed');
                if (scene.siegeHudCtrl && scene.siegeHudCtrl.coverEntry) await scene.siegeHudCtrl.coverEntry(modeLabel);
                if (engine.setAutoCombat) engine.setAutoCombat(true);
                try { resetHallTactics(); syncBossHallTactics(true); } catch (eSgT) {}
                appendLog(isWindwoodAssault
                    ? '【風木破門攻城戰】開戰！強攻風木城門、閃避並清剿城牆弓手，擊破內城守護塔奪勝（不動原版城堡歸屬）！'
                    : (siegeVariant === 'endless' ? '【無盡守城：雙線軍團】開戰！三守點雙線迎敵，每 5 波可選擇修復城防或迎擊狂潮！' : '【肯特守城戰】開戰！守住中央守護塔並擊退 3 波敵盟攻勢（落敗絕不丟城）！'), '#fde047');
                if (scene.modeCtrl && typeof scene.modeCtrl.emitAdventureLog === 'function') scene.modeCtrl.emitAdventureLog('【討伐出發】投入' + (isWindwoodAssault ? '風木破門攻城戰' : (siegeVariant === 'endless' ? '肯特無盡守城戰' : '肯特守城戰')) + '（' + (wantFormal ? '正式' : '演練') + '）', { isSandbox: !wantFormal });
                syncHud();
                return { ok: true, bossId: isWindwoodAssault ? 'windwood_siege' : 'kent_siege', siegeVariant: siegeVariant, difficulty: diff, formalMode: wantFormal };
            } catch (eEnterSiege) {
                await restoreOnFail();
                showToast('進入' + modeLabel + '戰場時發生例外，已還原狀態', '#f87171');
                reshowDefeatReportIfDead();
                return { ok: false, reason: 'siege_enter_error' };
            } finally {
                hallEntering = false;
            }
        }

        function enterToiFloorStage(floorIdx, carryVitals) {
            var toiApi = root.MOD_RPG_TOI;
            var sess = hallState.activeToi;
            if (!toiApi || !sess) return { ok: false, reason: 'no_active_toi' };
            var st = sess.getState();
            var fl = toiApi.getToiFloorSpec(floorIdx);
            if (!fl) return { ok: false, reason: 'invalid_floor' };
            // 跨層續爬整補：重傷同伴 70% 復歸，存活同伴同步回復 45% HP
            if (floorIdx > 0 && engine && engine.state && Array.isArray(engine.state.companions)) {
                var toiHealPct = (toiApi.TOI_CONFIG && toiApi.TOI_CONFIG.carryHpPct) || 0.45;
                for (var tci = 0; tci < engine.state.companions.length; tci++) {
                    var tcm = engine.state.companions[tci];
                    if (!tcm) continue;
                    if (tcm.state === combatApi.COMPANION_STATES.DOWNED) {
                        tcm.state = combatApi.COMPANION_STATES.FOLLOW;
                        tcm.hp = Math.max(1, Math.round((tcm.mhp || 100) * 0.70));
                    } else {
                        tcm.hp = Math.min(tcm.mhp || 100, Math.round((tcm.hp || 1) + (tcm.mhp || 100) * toiHealPct));
                    }
                }
            }
            var activeMercCnt = (engine && engine.state && Array.isArray(engine.state.companions))
                ? engine.state.companions.filter(function (c) { return c && c.kind === 'merc' && c.state !== combatApi.COMPANION_STATES.DOWNED; }).length
                : 0;
            var rushPayload = {
                rushId: 'toi_expedition',
                runId: st.runId,
                stageIndex: floorIdx,
                stageTotal: toiApi.TOI_FLOOR_ORDER.length,
                blessings: st.pickedBlessings.slice(),
                carryVitals: carryVitals || null
            };
            var lootOpts = {
                difficulty: st.difficulty,
                heroicBonusRoll: false,
                pityTriggered: false,
                partyDropMult: Math.min(8, 1 + activeMercCnt),
                relicDropX2: !!(typeof mainPlayerHasEquippedEffect === 'function' && mainPlayerHasEquippedEffect('relicDropX2'))
            };
            switchMap('boss_hall', 1, null, null, {
                bossId: fl.id,
                difficulty: st.difficulty,
                formalMode: st.formalMode,
                oaths: [],
                rush: rushPayload,
                lootOpts: lootOpts
            });
            if (engine.setAutoCombat) engine.setAutoCombat(true);
            var bossSp = (engine.state && engine.state.mobs || []).find(function (mm) { return mm && mm.role === 'boss' && mm.state !== combatApi.MOB_STATES.DEAD; });
            if (bossSp) engine.dispatchCommand({ type: 'select_mob', mobUid: bossSp.uid });
            try { resetHallTactics(); syncBossHallTactics(true); } catch (eT) {}
            appendLog('攀登傲慢之塔第 ' + fl.floor + ' / 7 層：【' + fl.displayName + '】（稀有掉率 ×' + fl.lootRareMult + '）！', fl.accentColor || '#e879f9');
            syncHud();
            return { ok: true, floor: fl.floor, bossId: fl.id };
        }

        async function startToiExpedition(difficulty, formalMode, payTicket) {
            if (hallEntering) return { ok: false, reason: 'entering_in_progress' };
            var toiApi = root.MOD_RPG_TOI;
            if (!toiApi) return { ok: false, reason: 'toi_unavailable' };
            hallEntering = true;
            var enabledLiveHere = false;
            try {
                var diff = difficulty === 'authentic' ? 'authentic' : 'practice';
                var wantFormal = !!formalMode;
                if (wantFormal && payTicket) {
                    var nowToiTk = Date.now();
                    var toiTkKey = 'toi:' + diff;
                    if (ticketGuardMap[toiTkKey] && (nowToiTk - ticketGuardMap[toiTkKey]) < 800) {
                        return { ok: false, reason: 'entering_in_progress' };
                    }
                    ticketGuardMap[toiTkKey] = nowToiTk;
                }
                if (wantFormal && hallState.trialLabel) {
                    showToast('試穿沙盒僅限隔離練習，不可正式領獎', '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, reason: 'trial_mode_isolated' };
                }
                var localHasLiveRole = !!(typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel);
                var toiLedger = getToiLedger();
                if (wantFormal) {
                    if (!localHasLiveRole || !saveBridge) {
                        showToast('請先載入正式角色再啟動正式攀塔遠征', '#fbbf24');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'no_live_role' };
                    }
                    if (typeof saveBridge.canEnterLive === 'function') {
                        var cw = saveBridge.canEnterLive();
                        if (!cw || !cw.ok) { showToast(translateSyncError(cw && cw.reason), '#fbbf24'); reshowDefeatReportIfDead(); return cw || { ok: false, reason: 'not_active_writer' }; }
                    }
                    var toiNow = Date.now();
                    var cdLeft = toiLedger ? toiLedger.getCooldownLeftSec(toiNow) : 0;
                    var ticketCost = (toiLedger && typeof toiLedger.getTicketCost === 'function')
                        ? toiLedger.getTicketCost(toiNow)
                        : (toiApi.TOI_CONFIG.ticketGold || 150000);
                    if (cdLeft > 0 && !payTicket) {
                        showToast('傲慢之塔遠征冷卻中，可支付急襲門票提前開爬', '#fbbf24');
                        return { ok: false, reason: 'cooldown', cdLeft: cdLeft };
                    }
                    if (cdLeft > 0 && payTicket && (Number(player.gold) || 0) < ticketCost) {
                        showToast(translateSyncError('insufficient_gold', ticketCost), '#f87171');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'insufficient_gold', needGold: ticketCost };
                    }
                    var syncT = await ensureFormalLiveSync();
                    if (!syncT.ok) return syncT.res;
                    enabledLiveHere = syncT.enabledHere;
                    if (cdLeft > 0 && payTicket) {
                        var mk = toiLedger ? toiLedger.markFormalEntry(toiNow, true) : { ok: true };
                        if (!mk || mk.ok === false) {
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast('傲慢之塔帳本寫入失敗，未扣金幣', '#f87171');
                            reshowDefeatReportIfDead();
                            return { ok: false, reason: 'ledger_save_failed' };
                        }
                        var ded = saveBridge.deductGoldForTicket(ticketCost, 'toi_expedition_ticket');
                        if (!ded || !ded.ok) {
                            if (toiLedger && mk.prevSnapshot) toiLedger.restoreSnapshot(mk.prevSnapshot);
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast(translateSyncError(ded && ded.reason, ticketCost), '#f87171');
                            reshowDefeatReportIfDead();
                            return ded || { ok: false, reason: 'deduct_failed' };
                        }
                    } else if (toiLedger) {
                        var mkFree = toiLedger.markFormalEntry(toiNow, false);
                        if (!mkFree || mkFree.ok === false) {
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast('傲慢之塔冷卻帳本寫入失敗，無法啟動正式遠征', '#f87171');
                            reshowDefeatReportIfDead();
                            return { ok: false, reason: 'ledger_save_failed' };
                        }
                    }
                } else if (saveBridge && saveBridge.getStats().liveSyncEnabled && localHasLiveRole) {
                    saveBridge.disableLiveSync();
                    if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                }

                if (localHasLiveRole) {
                    var syncedT = readSandboxPlayerPreset();
                    applyPlayerStatsObj(syncedT);
                }
                engine.player.dead = false;
                engine.player.hp = engine.player.mhp;
                engine.player.mp = engine.player.mmp;
                engine.player.unlimitedPracticePot = !wantFormal && localHasLiveRole;

                hallState.activeRush = null;
                hallState.activeToi = toiApi.createToiExpeditionSession({ difficulty: diff, formalMode: wantFormal });
                hallState.formalEntry = wantFormal;
                if (bossHallModalEl) bossHallModalEl.style.display = 'none';
                syncModalOpenClass();
                if (scene.modeCtrl && typeof scene.modeCtrl.emitAdventureLog === 'function') scene.modeCtrl.emitAdventureLog('【討伐出發】遠征傲慢之塔（' + (wantFormal ? '正式' : '演練') + '）', { isSandbox: !wantFormal });
                return enterToiFloorStage(0, null);
            } finally {
                hallEntering = false;
            }
        }

        function settleToiExpeditionPayout(outcome, payObj, sessState, toiLedger, stageReport, showReportCb) {
            var scope = resolveLedgerScopeKey();
            var commitOk = !sessState.formalMode;
            var settledAt = Date.now();
            var recorded = false;
            function attempt() {
                if (recorded || scope !== resolveLedgerScopeKey()) return false;
                if (!commitOk) {
                    if (!saveBridge || typeof saveBridge.commitToiPayout !== 'function') {
                        commitOk = false;
                    } else {
                        var cpRes = saveBridge.commitToiPayout(sessState.runId, payObj);
                        commitOk = !!(cpRes && cpRes.ok);
                        if (!commitOk) {
                            stageReport.writeSkipped = true;
                            appendLog('警告：傲慢遠征結算寫入正式存檔失敗（' + translateSyncError(cpRes && cpRes.reason) + '），本次不計入帳本紀錄。', '#f87171');
                        }
                    }
                }
                stageReport.writeSkipped = !commitOk;
                recorded = !sessState.formalMode || (commitOk && toiLedger &&
                    toiLedger.recordExpeditionResult(Object.assign({}, payObj, { formalMode: true }), settledAt).ok);
                stageReport.retryToi = recorded ? null : attempt;
                stageReport.toiSummary = Object.assign({ outcome: outcome, totalFloors: 7, formalCommitOk: commitOk }, payObj);
                if (typeof showReportCb === 'function') showReportCb(stageReport, null);
                return commitOk;
            }
            hallState.activeToi = null;
            return attempt();
        }

        function handleToiStageResult(won, stageReport, showReportCb) {
            var toiApi = root.MOD_RPG_TOI;
            var sess = hallState.activeToi;
            if (!toiApi || !sess) return false;
            var st = sess.getState();
            // 嚴格核對 runId 與 stageIndex，杜絕單王／連戰或過期事件被傲慢之塔劫持
            var rInfo = stageReport && stageReport.rush;
            if (!rInfo || rInfo.rushId !== 'toi_expedition' || rInfo.runId !== st.runId || rInfo.stageIndex !== st.stageIndex) {
                return false;
            }
            var toiLedger = getToiLedger();

            if (!won) {
                var defPay = sess.buildDefeatGuaranteePayout();
                settleToiExpeditionPayout('defeat_guarantee', defPay, st, toiLedger, stageReport, showReportCb);
                return true;
            }

            var loot = (stageReport && stageReport.loot) || { gold: 0, exp: 0, drops: [] };
            var rec = sess.recordFloorClear({
                gold: loot.gold || 0,
                exp: loot.exp || 0,
                drops: loot.drops || [],
                elapsedSec: stageReport.elapsedSec || 1
            });
            if (!rec || !rec.ok) return false;

            // 7 層全通（擊敗 100F 邪惡的鐮刀死神）：立即單筆原子結算＋制霸加碼
            if (rec.isSummitClear) {
                var sumPay = sess.buildExtractionPayout();
                rpgSfx.playCue('victory_fanfare');
                appendLog('✦ 恭喜制霸傲慢之塔 100F【邪惡的鐮刀死神】！全 7 層遠征戰利品全額結算！', '#fde047');
                settleToiExpeditionPayout('summit_clear', sumPay, st, toiLedger, stageReport, showReportCb);
                return true;
            }

            // 1–6 層通關：彈出《風險與報酬：撤離保底 vs 選 1 項傲慢祝福續爬加碼》抉擇視窗
            if (!rushBlessingModalEl || !rushBlessingBodyEl) {
                var fallbackPay = sess.buildExtractionPayout();
                settleToiExpeditionPayout('extracted', fallbackPay, st, toiLedger, stageReport, showReportCb);
                return true;
            }

            var nextFl = rec.nextFloorSpec;
            var bag = rec.bagSummary;
            var seedNum = Date.now() ^ (rec.clearedFloor * 7919);
            var choices = (bossHallApi && typeof bossHallApi.rollRushBlessingChoices === 'function')
                ? bossHallApi.rollRushBlessingChoices(st.pickedBlessings, seedNum, 3)
                : [];
            var pickedOrExtracted = false;
            var expectedRunId = st.runId;
            var expectedStageIndex = st.stageIndex;

            var cardsHtml = choices.map(function (c) {
                return '<button type="button" class="rpg-rush-card" data-toi-climb="' + escapeHtml(c.id) + '" style="--bl-col:' + escapeHtml(c.color || '#fde047') + '">'
                    + '<div class="rpg-rush-card-name">' + escapeHtml(c.name) + '</div>'
                    + '<div class="rpg-rush-card-desc">' + escapeHtml(c.shortDesc) + '</div>'
                    + '<div class="rpg-rush-card-go">領取並續爬 ' + escapeHtml(nextFl.floorLabel) + '（掉寶 ×' + nextFl.lootRareMult + '）</div>'
                    + '</button>';
            }).join('');

            if (rushBlessingTitleEl) {
                rushBlessingTitleEl.textContent = '傲慢之塔・第 ' + rec.clearedFloor + ' / 7 層突破（撤離保底 vs 續爬加碼）';
            }
            if (rushBlessingSubEl) {
                rushBlessingSubEl.textContent = '戰利品箱：金幣 +' + bag.gold.toLocaleString() + '｜EXP +' + bag.exp.toLocaleString() + '｜掉落 ' + bag.dropCount + ' 件';
            }
            rushBlessingBodyEl.className = 'rpg-toi-choice-body';
            rushBlessingBodyEl.innerHTML = '<div style="display:flex;flex-direction:column;gap:12px;width:100%">'
                + '<div style="text-align:center;font-size:12px;color:#fde68a;line-height:1.5;background:rgba(120,53,15,0.22);border:1px solid rgba(251,191,36,0.35);border-radius:4px;padding:7px 10px">'
                + '  下一層【' + escapeHtml(nextFl.displayName) + '】稀有掉率升至 ×' + nextFl.lootRareMult + '（續爬前回復 45% HP / 35% MP；若中途陣亡僅保 30% 基礎收益）'
                + '</div>'
                + '<div style="display:flex;justify-content:center">'
                + '  <button type="button" id="rpg-toi-extract-now" class="rpg-toi-extract-btn">見好就收・立即撤離帶走全部戰利品</button>'
                + '</div>'
                + '<div class="rpg-rush-pick-grid">' + cardsHtml + '</div>'
                + '</div>';

            var extBtn = rushBlessingBodyEl.querySelector('#rpg-toi-extract-now');
            if (extBtn) {
                extBtn.addEventListener('click', function () {
                    var curSess = hallState.activeToi;
                    var curSt = curSess ? curSess.getState() : null;
                    if (pickedOrExtracted || !ui.rushModalOpen || !curSt || curSt.runId !== expectedRunId || curSt.stageIndex !== expectedStageIndex) return;
                    pickedOrExtracted = true;
                    rushBlessingBodyEl.innerHTML = '';
                    rushBlessingModalEl.style.display = 'none';
                    ui.rushModalOpen = false;
                    syncModalOpenClass();
                    var extPay = sess.buildExtractionPayout();
                    rpgSfx.playCue('victory_fanfare');
                    appendLog('成功從傲慢之塔第 ' + extPay.clearedFloors + ' 層撤離，帶走全額遠征戰利品！', '#86efac');
                    settleToiExpeditionPayout('extracted', extPay, st, toiLedger, stageReport, showReportCb);
                });
            }

            rushBlessingBodyEl.querySelectorAll('[data-toi-climb]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var curSess = hallState.activeToi;
                    var curSt = curSess ? curSess.getState() : null;
                    if (pickedOrExtracted || !ui.rushModalOpen || !curSt || curSt.runId !== expectedRunId || curSt.stageIndex !== expectedStageIndex) return;
                    pickedOrExtracted = true;
                    var pickId = btn.getAttribute('data-toi-climb');
                    rushBlessingBodyEl.innerHTML = '';
                    rushBlessingModalEl.style.display = 'none';
                    ui.rushModalOpen = false;
                    syncModalOpenClass();
                    var adv = sess.advanceToNextFloor(pickId);
                    if (!adv || !adv.ok) return;
                    var p = engine.player;
                    var carryHp = Math.min(p.mhp || 100, Math.round((p.hp || 1) + (p.mhp || 100) * toiApi.TOI_CONFIG.carryHpPct));
                    var carryMp = Math.min(p.mmp || 100, Math.round((p.mp || 0) + (p.mmp || 100) * toiApi.TOI_CONFIG.carryMpPct));
                    rpgSfx.playCue('victory_fanfare');
                    enterToiFloorStage(adv.stageIndex, { hp: carryHp, mp: carryMp, potions: p.potions });
                });
            });

            ui.rushModalOpen = true;
            rushBlessingModalEl.style.display = 'flex';
            syncModalOpenClass();
            return true;
        }

        return {
            bindEntryControls, applyPlayerStatsObj, applySandboxPowerTier,
            enterBossHall, startBossRush, startToiExpedition, handleToiStageResult,
            startKentSiegeDefense, getSiegeLedger, getAssaultLedger,
            openBossHallModal, openRushBlessingModal,
            savePendingRushBonus, clearPendingRushBonus, claimPendingRushBonusByRunId
        };
    }

    var exported = {
        createHallModalController: createHallModalController,
        resolveQuickRematchTarget: resolveQuickRematchTarget
    };
    root.MOD_RPG_SCENE_HALL_MODAL = exported;
    if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof globalThis !== 'undefined' ? globalThis : window);
