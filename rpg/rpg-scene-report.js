/** 討伐戰報、連戰結算與敗退復活守衛。 */
(function (root) {
    'use strict';

    function createReportController(deps) {
        var {
            scene, rpgSfx, showToast, appendLog, translateSyncError, switchMap, syncModalOpenClass,
            battleReportModalEl, battleReportTitleEl, battleReportBodyEl
        } = deps;
        var { engine, saveBridge, hallState, bossHallApi, bossHallLedger, hudLayer } = scene;
        var {
            enterBossHall, startBossRush, startToiExpedition, handleToiStageResult,
            startKentSiegeDefense, getSiegeLedger, getAssaultLedger,
            openBossHallModal, openRushBlessingModal,
            savePendingRushBonus, clearPendingRushBonus, claimPendingRushBonusByRunId
        } = deps.hall;

        function attachDpsSummary(report) {
            if (!report || !scene.dpsCtrl || typeof scene.dpsCtrl.onBattleFinished !== 'function') return;
            try {
                var dpsEntry = scene.dpsCtrl.onBattleFinished(report);
                if (dpsEntry) report.dpsSummary = dpsEntry;
            } catch (e) {}
        }

        function settleKentSiegeResult(won, report) {
            var isAssault = !!(report && report.isSiegeAssault);
            var sgLedger = isAssault
                ? ((typeof getAssaultLedger === 'function') ? getAssaultLedger() : null)
                : ((typeof getSiegeLedger === 'function') ? getSiegeLedger() : null);
            var sSum = report.siegeSummary || {};
            var aSum = report.assaultSummary || {};
            var isEndless = !isAssault && !!(sSum.isEndless || report.isEndlessSiege);
            var payout = report.siegePayout || null;
            var settledAt = Date.now();
            var isFormalValid = !!(report.formalMode && (!isAssault || report.difficulty === 'authentic'));
            var hasFormalPayout = !!(isFormalValid && payout && payout.runId && (won || (isEndless && (sSum.wavesCleared || 0) >= 5)));
            var commitOk = !hasFormalPayout;
            var recorded = false;
            var curScopeNow = (typeof scene.resolveLedgerScopeKey === 'function') ? scene.resolveLedgerScopeKey() : 'default';
            var rawEntryScope = (typeof report.entryScope === 'string') ? report.entryScope.trim() : '';
            var missingFormalScope = !!(report.formalMode && isAssault && !rawEntryScope);
            var scope = rawEntryScope || curScopeNow;
            var isTrialSandbox = !!(hallState && hallState.trialLabel);

            function attemptSiegeCommit() {
                if (recorded) return false;
                if (missingFormalScope || (typeof scene.resolveLedgerScopeKey === 'function' && scope !== scene.resolveLedgerScopeKey())) {
                    report.writeSkipped = true;
                    report.retrySiege = null;
                    appendLog('警告：' + (missingFormalScope ? '缺少開戰角色識別' : '偵測到已切換角色') + '，已中止' + (isAssault ? '風木破門攻城' : '肯特守城') + '獎勵與戰績寫入以防串帳。', '#f87171');
                    showBattleReportModal(report, null);
                    return false;
                }
                if (hasFormalPayout && !commitOk) {
                    if (saveBridge && typeof saveBridge.commitSiegePayout === 'function' && payout && payout.runId) {
                        var cp = saveBridge.commitSiegePayout(payout.runId, payout);
                        commitOk = !!(cp && cp.ok);
                        if (!commitOk) {
                            report.writeSkipped = true;
                            appendLog('警告：' + (isAssault ? '風木破門攻城' : '肯特守城') + '獎勵寫入正式存檔失敗（' + translateSyncError(cp && cp.reason) + '），可於戰報點擊重試。', '#f87171');
                        } else {
                            report.writeSkipped = false;
                        }
                    } else {
                        commitOk = false;
                        report.writeSkipped = true;
                    }
                }
                var rec = null;
                if (!hasFormalPayout || commitOk) {
                    if (isTrialSandbox) {
                        rec = { ok: true, skippedTrial: true };
                    } else if (isAssault) {
                        rec = (sgLedger && sgLedger.recordAssaultResult) ? sgLedger.recordAssaultResult({
                            won: won,
                            formalMode: isFormalValid,
                            elapsedSec: report.elapsedSec || 0,
                            archersCleared: aSum.archersCleared || 0
                        }, settledAt) : { ok: true };
                    } else {
                        rec = sgLedger ? sgLedger.recordDefenseResult({
                            won: won,
                            isEndless: isEndless,
                            wavesCleared: sSum.wavesCleared || 0,
                            lineupLabel: sSum.lineupLabel || '',
                            formalMode: !!report.formalMode,
                            towerHpPct: sSum.towerHpPct || 0,
                            elapsedSec: report.elapsedSec || 0
                        }, settledAt) : { ok: true };
                    }
                    recorded = !!(rec && rec.ok !== false);
                    if (rec && rec.state && isEndless) {
                        sSum.bestEndlessWave = rec.state.endlessBestWave || sSum.wavesCleared || 0;
                        sSum.isNewEndlessRecord = !!rec.isNewRecord;
                    }
                }
                report.retrySiege = (hasFormalPayout && !recorded) ? attemptSiegeCommit : null;
                try { if (root.MOD_SQUAD_CMD) root.MOD_SQUAD_CMD.recordBattleReport(report); } catch (e) {}
                showBattleReportModal(report, rec);
                return commitOk;
            }
            return attemptSiegeCommit();
        }

        function handleBossHallCleared(report) {
            attachDpsSummary(report);
            if (report && (report.isSiegeDefense || report.isSiegeAssault)) {
                settleKentSiegeResult(true, report);
                return;
            }
            if (hallState.activeToi && typeof handleToiStageResult === 'function') {
                if (handleToiStageResult(true, report, showBattleReportModal)) return;
            }
            var rush = hallState.activeRush;
            var isRushEvent = !!(report && report.rush && report.rush.rushId);
            if (isRushEvent) {
                // P0-3：收到已過期或不匹配 runId/stageIndex 之連戰勝利事件時直接丟棄，絕不退回單王結算！
                if (!rush || rush.runId !== report.rush.runId || rush.stageIndex !== report.rush.stageIndex || rush.stageSettled) {
                    return;
                }
                rush.stageSettled = true;
            }
            var canRecordFormal = !report.formalMode || scene.lastFormalCommitOk;
            if (report.formalMode && !canRecordFormal) report.writeSkipped = true;
            if (!rush) {
                var recRes = (bossHallLedger && canRecordFormal)
                    ? bossHallLedger.recordVictory(report.bossId, report.difficulty, report, Date.now(), report.formalMode)
                    : null;
                try { if (root.MOD_SQUAD_CMD) root.MOD_SQUAD_CMD.recordBattleReport(report); } catch (e) {}
                showBattleReportModal(report, recRes);
                return;
            }
            if (rush.formalMode && !canRecordFormal) rush.hadCommitFailure = true;
            rush.totalElapsedSec += Number(report.elapsedSec || 0);
            rush.stagesCleared += 1;
            if (rush.stageIndex + 1 < rush.stageTotal) {
                openRushBlessingModal(report);
                return;
            }
            // 全通最後一關：結算連戰帳本與全通多王印記加碼（若任一關曾寫入失鎖則不發全通加碼；全通存檔失敗則存進 sessionStorage 待領並提供重試）
            var allStagesCommitted = !rush.formalMode || (canRecordFormal && !rush.hadCommitFailure);
            if (rush.formalMode && !allStagesCommitted) report.writeSkipped = true;
            var bonusGrants = null;
            var bonusRes = null;
            var bonusFailed = false;
            var bonusFailReason = '';
            if (rush.formalMode && allStagesCommitted && bossHallApi && typeof bossHallApi.computeRushClearBonusMap === 'function') {
                bonusGrants = bossHallApi.computeRushClearBonusMap(rush.rushId, rush.difficulty, true);
                if (saveBridge && typeof saveBridge.grantRushBonusSigils === 'function' && bonusGrants && Object.keys(bonusGrants).length > 0) {
                    bonusRes = saveBridge.grantRushBonusSigils(rush.runId, bonusGrants);
                    if (bonusRes && bonusRes.ok) {
                        clearPendingRushBonus(rush.runId);
                        appendLog('✦ 【' + rush.name + '】全通加碼：已入帳共 ' + bonusRes.totalGranted + ' 枚全王討伐印記！', '#fef08a');
                    } else {
                        bonusFailed = true;
                        bonusFailReason = (bonusRes && bonusRes.reason) || 'save_failed';
                        savePendingRushBonus({
                            runId: rush.runId,
                            rushId: rush.rushId,
                            name: rush.name,
                            difficulty: rush.difficulty,
                            formalMode: true,
                            totalElapsedSec: rush.totalElapsedSec,
                            grantsMap: bonusGrants,
                            failReason: bonusFailReason,
                            ts: Date.now()
                        });
                        appendLog('警告：連戰全通加碼印記寫入失敗（' + translateSyncError(bonusFailReason) + '），可於戰報或選王連戰頁點擊補領。', '#f87171');
                    }
                }
            }
            var shouldRecordFormalRush = !rush.formalMode || (allStagesCommitted && !bonusFailed);
            var rushRec = (bossHallLedger && typeof bossHallLedger.recordRushVictory === 'function' && shouldRecordFormalRush)
                ? bossHallLedger.recordRushVictory(rush.rushId, rush.difficulty, rush.totalElapsedSec, Date.now(), rush.formalMode)
                : null;
            if (rushRec && rushRec.ok === false) {
                appendLog('警告：連戰通關紀錄寫入帳本失敗（' + translateSyncError(rushRec.reason || 'ledger_save_failed') + '）。', '#f87171');
            }
            report.rushSummary = {
                cleared: true,
                runId: rush.runId,
                rushId: rush.rushId,
                difficulty: rush.difficulty,
                formalMode: rush.formalMode,
                name: rush.name,
                stagesCleared: rush.stagesCleared,
                stageTotal: rush.stageTotal,
                totalElapsedSec: rush.totalElapsedSec,
                blessings: rush.blessings.slice(),
                oaths: rush.oaths.slice(),
                bonusGrants: (bonusRes && bonusRes.ok) ? bonusRes.grants : null,
                pendingBonusGrants: bonusFailed ? bonusGrants : null,
                bonusFailReason: bonusFailed ? bonusFailReason : '',
                totalBonusGranted: (bonusRes && bonusRes.ok) ? bonusRes.totalGranted : 0,
                isNewRecord: !!(rushRec && rushRec.isNewRecord)
            };
            hallState.activeRush = null;
            try { if (root.MOD_SQUAD_CMD) root.MOD_SQUAD_CMD.recordBattleReport(report); } catch (e) {}
            showBattleReportModal(report, rushRec);
        }

        function handleBossHallFailed(report) {
            attachDpsSummary(report);
            if (report && (report.isSiegeDefense || report.isSiegeAssault)) {
                settleKentSiegeResult(false, report);
                return;
            }
            if (hallState.activeToi && typeof handleToiStageResult === 'function') {
                if (handleToiStageResult(false, report, showBattleReportModal)) return;
            }
            var rush = hallState.activeRush;
            var isRushEvent = !!(report && report.rush && report.rush.rushId);
            if (isRushEvent) {
                if (!rush || rush.runId !== report.rush.runId || rush.stageIndex !== report.rush.stageIndex || rush.stageSettled) {
                    return;
                }
                rush.stageSettled = true;
            }
            if (rush) {
                if (!Array.isArray(report.oaths) || !report.oaths.length) {
                    report.oaths = rush.oaths.slice();
                }
                report.rushSummary = {
                    cleared: false,
                    runId: rush.runId,
                    rushId: rush.rushId,
                    difficulty: rush.difficulty,
                    formalMode: rush.formalMode,
                    name: rush.name,
                    stagesCleared: rush.stagesCleared,
                    failedAtStage: rush.stageIndex + 1,
                    stageTotal: rush.stageTotal,
                    totalElapsedSec: rush.totalElapsedSec + Number(report.elapsedSec || 0),
                    blessings: rush.blessings.slice(),
                    oaths: rush.oaths.slice(),
                    bonusGrants: null,
                    totalBonusGranted: 0
                };
                hallState.activeRush = null;
            }
            showBattleReportModal(report, null);
        }

        // 殿堂內陣亡不顯示 #rpg-death-banner，改由敗退報告三顆按鈕負責復活；
        // 因此陣亡期間報告不可被關掉（Close/Esc），從「切換目標王」選單退出時要回到報告，否則會卡在死亡狀態無入口。
        function isDeadInBossHall() {
            return !!(engine && engine.player && engine.player.dead && scene.mapData && scene.mapData.isBossHall);
        }
        function reshowDefeatReportIfDead() {
            if (isDeadInBossHall() && hallState.lastReport && battleReportModalEl) battleReportModalEl.style.display = 'flex';
            syncModalOpenClass();
        }

        function showBattleReportModal(report, recInfo) {
            if (!battleReportModalEl || !battleReportBodyEl || !report) return;
            hallState.lastReport = report;
            var repCloseEl = hudLayer.querySelector('#rpg-report-close');
            if (repCloseEl) repCloseEl.style.visibility = isDeadInBossHall() ? 'hidden' : '';
            var isWin = report.outcome === 'victory';
            if (battleReportTitleEl) {
                if (report.isSiegeAssault) {
                    battleReportTitleEl.textContent = (isWin ? '風木破門攻城勝利｜' : '風木破門攻城敗退｜') + (report.difficultyLabel || (report.formalMode ? '正式破門攻城' : '破門演練'));
                } else if (report.isSiegeDefense) {
                    battleReportTitleEl.textContent = (isWin ? '肯特守城勝利｜' : '肯特守城敗退｜') + (report.difficultyLabel || (report.formalMode ? '正式守城' : '守城演練'));
                } else {
                    battleReportTitleEl.textContent = (isWin ? '討伐勝利｜' : '討伐敗退｜') + report.bossName + '（' + (report.difficultyLabel || report.difficulty) + '）';
                }
                battleReportTitleEl.style.color = isWin ? '#f8dc92' : '#f2a298';
            }
            var gradeObj = report.grade || null;
            var gradeHtml = gradeObj
                ? '<span class="rpg-rep-grade" style="color:' + (gradeObj.color || '#fde047') + '">' + gradeObj.label + '</span>'
                : '';
            var oathTagsHtml = (Array.isArray(report.oaths) && report.oaths.length && bossHallApi && bossHallApi.OATH_CATALOG)
                ? report.oaths.map(function (oid) {
                    var od = bossHallApi.OATH_CATALOG[oid];
                    return od ? ('<span class="rpg-rep-oath-tag">' + od.label + '</span>') : '';
                }).join('')
                : '';
            var partTagHtml = (report.partBreak && report.partBreak.broken)
                ? ('<span id="rpg-rep-part-tag" class="rpg-rep-part-tag">✓ 部位破壞：' + (report.partBreak.actionLabel || report.partBreak.partName) + '</span>')
                : '';
            var mvpHtml = report.mvp
                ? '<div class="rpg-rep-banner' + (isWin ? ' is-win' : ' is-loss') + '">'
                + '  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' + gradeHtml + oathTagsHtml + partTagHtml + '<span class="rpg-rep-mvp-tag">' + report.mvp.title + '</span><strong class="rpg-rep-mvp-name">' + report.mvp.name + '</strong></div>'
                + '  <div class="rpg-rep-meta"><span>' + (isWin ? '通關耗時' : '戰鬥耗時') + ' <strong>' + Number(report.elapsedSec || 0).toFixed(1) + 's</strong></span>'
                + (recInfo && recInfo.isNewRecord ? ' <span class="rpg-rep-newrec">新紀錄</span>' : '')
                + ' <span>｜ 團隊 DPS <strong class="rpg-rep-dps">' + report.teamDps + '</strong></span></div>'
                + '</div>'
                : '';

            var rows = (report.members || []).map(function (m) {
                var isMvp = report.mvp && report.mvp.uid === m.uid;
                return '<div class="rpg-rep-row' + (isMvp ? ' is-mvp' : '') + '">'
                    + '<div class="rpg-rep-row-head">'
                    + '  <strong class="rpg-rep-row-name">' + m.name + (isMvp ? ' [MVP]' : '') + '</strong>'
                    + '  <span class="rpg-rep-row-dmg">' + m.damageDealt.toLocaleString() + ' 傷 (' + m.dps + ' DPS · ' + m.dmgSharePct + '%)</span>'
                    + '</div>'
                    + '<div class="rpg-rep-bar-track"><div class="rpg-rep-bar-fill" style="width:' + Math.max(2, Math.min(100, m.dmgSharePct)) + '%"></div></div>'
                    + '<div class="rpg-rep-row-stats">'
                    + '  <span>承傷 ' + m.damageTaken.toLocaleString() + '</span>'
                    + '  <span>治療 ' + m.healingDone.toLocaleString() + '</span>'
                    + '  <span>斷招 ' + m.interrupts + '</span>'
                    + '  <span>閃招 ' + m.dodges + '</span>'
                    + (m.downedCount > 0 ? '<span class="rpg-rep-downed">重傷 ' + m.downedCount + '</span>' : '')
                    + '</div>'
                    + '</div>';
            }).join('');

            var loot = report.loot || { exp: 0, gold: 0, drops: [] };
            var dropsArr = Array.isArray(loot.drops) ? loot.drops : [];
            var majorDrops = dropsArr.filter(function (d) {
                return bossHallApi && typeof bossHallApi.isMajorLootDrop === 'function'
                    ? bossHallApi.isMajorLootDrop(d)
                    : !!(d && (d.rarity === 'epic' || d.rarity === 'legendary' || d.blessed || d.isPity || d.isPanacea));
            });
            var dropUpgrades = evaluateReportDropUpgrades(dropsArr, report);
            var formatDropLabel = function (d, idx) {
                if (!d) return '';
                var tags = [];
                if (d.blessed) tags.push('祝福');
                if (d.isPanacea) tags.push('萬能藥');
                if (d.isPity) tags.push('保底');
                if (d.isHeroicBonus) tags.push('英雄加碼');
                var upg = dropUpgrades.badgesByIndex[idx];
                if (upg && upg.label) tags.push(upg.label);
                return escReportHtml((d.blessed ? '祝福的 ' : '') + d.name + (tags.length ? ' [' + tags.join('·') + ']' : ''));
            };
            var jackpotHtml = (isWin && majorDrops.length > 0)
                ? '<div class="rpg-rep-jackpot">✦ 傳說出貨！' + majorDrops.map(function (d) { return formatDropLabel(d, dropsArr.indexOf(d)); }).join('、') + '</div>'
                : '';
            var dropsStr = dropsArr.length ? dropsArr.map(function (d, idx) { return formatDropLabel(d, idx); }).join('、') : '無';
            var pityNote = (isWin && report.formalMode && report.difficulty === 'heroic' && recInfo && recInfo.pityThreshold)
                ? (' ｜ ' + (recInfo.pityReset ? '英雄保底已重置' : ('英雄保底 ' + recInfo.pityCount + '/' + recInfo.pityThreshold)))
                : '';
            var sigilParts = [];
            if (report.sigilReward) {
                sigilParts.push('基礎 ' + (report.sigilReward.base || 0));
                if (report.sigilReward.oathBonus > 0) sigilParts.push('誓約 ' + report.sigilReward.oathBonus);
                if (report.sigilReward.partBreakBonus > 0) sigilParts.push('破壞 ' + report.sigilReward.partBreakBonus);
            }
            var sigilRepHtml = (isWin && report.formalMode && !report.writeSkipped && report.sigilReward && report.sigilReward.count > 0)
                ? (' ｜ <span id="rpg-rep-sigil" class="rpg-rep-sigil">討伐印記 +' + report.sigilReward.count + ' 枚'
                    + (sigilParts.length > 1 ? ('（' + sigilParts.join('＋') + '）') : '')
                    + '</span>')
                : '';
            var lootStatusTxt = !isWin
                ? '敗退無獎勵'
                : (report.writeSkipped
                    ? '寫入權已轉移・未寫入存檔'
                    : (report.formalMode ? '已收入背包' : '測試練習模擬'));
            var lootHtml = '<div class="rpg-rep-loot">'
                + '<strong>戰利品（' + lootStatusTxt + '）：</strong>'
                + 'EXP +' + (loot.exp || 0).toLocaleString() + '｜金幣 +' + (loot.gold || 0).toLocaleString() + pityNote + sigilRepHtml
                + '<br>掉落：<span class="rpg-rep-loot-drops">' + dropsStr + '</span>'
                + '</div>';

            var mech = report.mechanics;
            var mechInner = '';
            if (mech && report.bossId === 'elder') {
                mechInner = '雷電能量 斷招 <strong>' + (mech.channelInterrupts || 0) + '</strong>／蓄滿 <strong>' + (mech.channelReleased || 0) + '</strong>'
                    + ' ｜ 幻影擊破 <strong>' + (mech.addsKilled || 0) + '/' + (mech.addsSummoned || 0) + '</strong>';
            } else if (mech && report.bossId === 'kurt') {
                mechInner = '盾擊 命中 <strong>' + (mech.shieldBashHits || 0) + '</strong>／閃開 <strong>' + (mech.shieldBashDodged || 0) + '</strong>'
                    + ' ｜ 架勢反彈 <strong>' + (mech.stanceReflectDmg || 0).toLocaleString() + '</strong>'
                    + ' ｜ 審判落雷 波及 <strong>' + (mech.judgmentVictims || 0) + '</strong> 人次';
            } else if (mech && report.bossId === 'giltas') {
                mechInner = '血壁空間 展開 <strong>' + (mech.reflectWalls || 0) + '</strong>／斷招阻止 <strong>' + (mech.reflectWallInterrupts || 0) + '</strong>'
                    + ' ｜ 血壁反傷 <strong>' + (mech.reflectWallDmg || 0).toLocaleString() + '</strong>'
                    + ' ｜ 沙塵暴沉默 <strong>' + (mech.silenceHits || 0) + '</strong> 次';
            }
            var mechHtml = mechInner
                ? '<div id="rpg-rep-mech" class="rpg-rep-mech">' + mechInner + '</div>'
                : '';
            var rushSumHtml = '';
            if (report.rushSummary) {
                var rs = report.rushSummary;
                var blNames = (rs.blessings || []).map(function (bid) {
                    var bo = bossHallApi && bossHallApi.RUSH_BLESSING_CATALOG && bossHallApi.RUSH_BLESSING_CATALOG[bid];
                    return bo ? bo.name.replace(/卷軸$/, '') : bid;
                });
                var bonusStr = '';
                if (rs.bonusGrants && rs.totalBonusGranted > 0) {
                    var bp = Object.keys(rs.bonusGrants).map(function (bid) {
                        var bsp = bossHallApi && bossHallApi.getBossSpec(bid);
                        return (bsp ? bsp.name : bid) + ' +' + rs.bonusGrants[bid];
                    });
                    bonusStr = '<br>✦ 全通加碼印記：' + bp.join('、') + '（共 +' + rs.totalBonusGranted + ' 枚）';
                } else if (rs.pendingBonusGrants) {
                    bonusStr = '<br><span style="color:#fca5a5">全通印記寫入未完成（' + translateSyncError(rs.bonusFailReason) + '）</span> '
                        + '<button type="button" id="rpg-rep-retry-bonus" class="rpg-hall-sigil-btn" style="margin-left:6px">重試領取全通印記</button>';
                }
                rushSumHtml = '<div id="rpg-rep-rush" class="rpg-rep-rush-banner">'
                    + (rs.cleared
                        ? ('✦ 連戰全通！【' + rs.name + '】' + rs.stagesCleared + '/' + rs.stageTotal + ' 關制霸（總耗時 ' + Number(rs.totalElapsedSec || 0).toFixed(1) + 's' + (rs.isNewRecord ? '・新紀錄' : '') + '）')
                        : ('連戰止步第 ' + rs.failedAtStage + ' / ' + rs.stageTotal + ' 關（已通關 ' + rs.stagesCleared + ' 關之掉寶與印記均已保留，未獲全通加碼）'))
                    + (blNames.length ? ('<br>本輪祝福：' + blNames.join('・')) : '')
                    + bonusStr
                    + '</div>';
            }
            var siegeSumHtml = '';
            if (report.isSiegeAssault && report.assaultSummary) {
                var asg = report.assaultSummary;
                var asHead = isWin
                    ? ('✦ 風木破門攻城勝利！成功擊破【風木守護塔】（破門耗時 ' + (asg.gateBreachedAtSec || 0) + 's｜清剿城牆弓手 ' + (asg.archersCleared || 0) + '/' + (asg.totalArchers || 4) + '｜總擊殺 ' + (asg.kills || 0) + ' 敵）')
                    : ('風木破門攻城失利（止步階段 ' + (asg.phase || 1) + '｜城門' + (asg.gateBreached ? '已破' : ('餘 ' + (asg.gateHpPct || 0) + '%')) + '｜演武絕不更動原版城堡歸屬）');
                siegeSumHtml = '<div id="rpg-rep-siege" class="rpg-rep-rush-banner">'
                    + asHead
                    + (isWin && report.writeSkipped ? '<br>攻城獎勵尚未入帳，請在離開戰報前重試。' : (isWin && report.retrySiege ? '<br>獎勵已入帳，攻城戰績尚未儲存。' : ''))
                    + (report.retrySiege ? '<button id="rpg-rep-siege-claim" class="rpg-rep-btn is-primary" type="button" style="margin-left:8px">' + (report.writeSkipped ? '重新領獎' : '補登戰績') + '</button>' : '')
                    + '</div>';
            } else if (report.isSiegeDefense && report.siegeSummary) {
                var sg = report.siegeSummary;
                if (sg.isEndless) {
                    var ls = sg.laneStats || { nw: {}, ne: {}, tower: {} };
                    var bestW = sg.bestEndlessWave || sg.wavesCleared || 0;
                    var laneGrid = '<div id="rpg-rep-endless-lanes" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px;font-size:11px">'
                        + '<div style="padding:5px 6px;background:rgba(24,18,12,0.85);border:1px solid rgba(245,158,11,0.45)"><div style="color:#fbbf24;font-weight:700">西北城門防線</div><div>擊殺 ' + (ls.nw.kills || 0) + '・攔截攻城手 ' + (ls.nw.artilleryKills || 0) + '</div><div>砲擊受創 ' + (ls.nw.artilleryHits || 0) + ' 次（' + Number(ls.nw.artilleryTowerDmg || 0).toLocaleString() + '）</div></div>'
                        + '<div style="padding:5px 6px;background:rgba(24,18,12,0.85);border:1px solid rgba(56,189,248,0.45)"><div style="color:#38bdf8;font-weight:700">東北城門防線</div><div>擊殺 ' + (ls.ne.kills || 0) + '・攔截攻城手 ' + (ls.ne.artilleryKills || 0) + '</div><div>砲擊受創 ' + (ls.ne.artilleryHits || 0) + ' 次（' + Number(ls.ne.artilleryTowerDmg || 0).toLocaleString() + '）</div></div>'
                        + '<div style="padding:5px 6px;background:rgba(24,18,12,0.85);border:1px solid rgba(253,224,71,0.45)"><div style="color:#fde047;font-weight:700">中央守護塔防線</div><div>擊殺 ' + (ls.tower.kills || 0) + '・成功阻爆 ' + (ls.tower.sappersDefused || 0) + '</div><div>漏爆 ' + (ls.tower.sappersExploded || 0) + ' 次（' + Number(ls.tower.sapperTowerDmg || 0).toLocaleString() + '）</div></div>'
                        + '</div>';
                    var endHeadline = sg.failReason === 'extracted'
                        ? ('✦ 無盡守城結算撤離！成功突破 <strong>' + sg.wavesCleared + ' 波</strong>（歷史最高：第 ' + bestW + ' 波' + (sg.isNewEndlessRecord ? '・新紀錄' : '') + '）')
                        : ('✦ 無盡守城止步第 ' + (sg.wavesCleared + 1) + ' 波｜成功通關 <strong>' + sg.wavesCleared + ' 波</strong>（歷史最高：第 ' + bestW + ' 波' + (sg.isNewEndlessRecord ? '・新紀錄' : '') + '）');
                    siegeSumHtml = '<div id="rpg-rep-siege" class="rpg-rep-rush-banner">'
                        + endHeadline
                        + '<br>出戰陣容：' + (sg.lineupLabel || '單人防禦') + '｜總擊殺 ' + (sg.kills || 0) + ' 敵｜達成里程碑 ' + (sg.milestonesHit || 0) + ' 階' + (sg.capped ? '（已達 20 波獎勵封頂）' : '')
                        + laneGrid
                        + (report.writeSkipped ? '<br>無盡里程碑獎勵尚未入帳，請在離開戰報前重試。' : (report.retrySiege ? '<br>獎勵已入帳，守城紀錄尚未儲存。' : ''))
                        + (report.retrySiege ? '<button id="rpg-rep-siege-claim" class="rpg-rep-btn is-primary" type="button" style="margin-left:8px">' + (report.writeSkipped ? '重新領獎' : '補登紀錄') + '</button>' : '')
                        + '</div>';
                } else {
                    var sgHead = sg.won
                        ? ('✦ 肯特守護塔防禦成功！擊退全部 ' + sg.totalWaves + ' 波敵軍（總擊殺 ' + sg.kills + ' 敵｜守護塔殘血 ' + sg.towerHpPct + '%）')
                        : ((sg.failReason === 'tower_destroyed' ? '守護塔已遭摧毀' : '指揮官陣亡撤退') + '（已抵擋 ' + sg.wavesCleared + ' / ' + sg.totalWaves + ' 波｜肯特城主權不受影響、絕不丟城）');
                    siegeSumHtml = '<div id="rpg-rep-siege" class="rpg-rep-rush-banner">'
                        + sgHead
                        + '<br>守護塔耐久：' + Number(sg.towerHp || 0).toLocaleString() + ' / ' + Number(sg.towerMaxHp || 0).toLocaleString() + '（' + (sg.towerHpPct || 0) + '%）'
                        + (sg.won && report.writeSkipped ? '<br>守城獎勵尚未入帳，請在離開戰報前重試。' : (sg.won && report.retrySiege ? '<br>獎勵已入帳，守城戰績尚未儲存。' : ''))
                        + (report.retrySiege ? '<button id="rpg-rep-siege-claim" class="rpg-rep-btn is-primary" type="button" style="margin-left:8px">' + (report.writeSkipped ? '重新領獎' : '補登戰績') + '</button>' : '')
                        + '</div>';
                }
            }
            var toiSumHtml = '';
            if (report.toiSummary) {
                var ts = report.toiSummary;
                var tsTitle = ts.outcome === 'summit_clear'
                    ? ('✦ 傲慢之塔 100F 制霸！【邪惡的鐮刀死神】全 7 層破關（總耗時 ' + Number(ts.totalElapsedSec || 0).toFixed(1) + 's）')
                    : (ts.outcome === 'extracted'
                        ? ('✦ 傲慢之塔安全撤離！成功突破第 ' + ts.clearedFloors + ' / 7 層，戰利品箱全額帶走')
                        : ('傲慢之塔中途陣亡（已過 ' + ts.clearedFloors + ' 層，失去未撤離加碼、發放 30% 基礎保底）'));
                toiSumHtml = '<div id="rpg-rep-toi" class="rpg-rep-rush-banner">'
                    + tsTitle
                    + '<br>遠征結算：金幣 +' + Number(ts.gold || 0).toLocaleString()
                    + '｜EXP +' + Number(ts.exp || 0).toLocaleString()
                    + '｜累計戰利品 ' + ((ts.drops && ts.drops.length) || 0) + ' 件'
                    + (report.writeSkipped ? '<br>獎勵尚未入帳，請在離開戰報前重試。' : (report.retryToi ? '<br>獎勵已入帳，遠征紀錄尚未儲存。' : (report.formalMode ? '（獎勵已入帳）' : '（免費練習體驗・不計入正式存檔）')))
                    + (report.retryToi ? '<button id="rpg-rep-toi-claim" class="rpg-rep-btn is-primary" type="button">' + (report.writeSkipped ? '重新領獎' : '補登紀錄') + '</button>' : '')
                    + '</div>';
            }
            var dpsStripHtml = '';
            if (report.dpsSummary) {
                var ds = report.dpsSummary;
                var rb = Math.round(ds.basicPct || 0);
                var rs = Math.round(ds.skillPct || 0);
                var ru = Math.round(ds.ultPct || 0);
                if (rb + rs + ru > 0 && (rb + rs + ru) !== 100) {
                    var rDiff = 100 - (rb + rs + ru);
                    if (rb >= rs && rb >= ru) rb = Math.max(0, rb + rDiff);
                    else if (rs >= rb && rs >= ru) rs = Math.max(0, rs + rDiff);
                    else ru = Math.max(0, ru + rDiff);
                }
                var deltaTxt = '';
                if (ds.dpsDeltaPct != null) {
                    var up = ds.dpsDeltaPct >= 0;
                    deltaTxt = ' ｜ 較上次同王 <strong style="color:' + (up ? '#4ade80' : '#f87171') + '">' + (up ? '+' : '') + ds.dpsDeltaPct.toFixed(1) + '%</strong>';
                }
                dpsStripHtml = '<div id="rpg-rep-dps-strip" class="rpg-rep-dps-strip">'
                    + '主角構成：普攻 <strong>' + rb + '%</strong> · 技能 <strong>' + rs + '%</strong> · 奧義 <strong>' + ru + '%</strong>'
                    + ' ｜ 峰值 DPS <strong>' + Number(ds.peakDps || 0).toFixed(1) + '</strong>'
                    + deltaTxt
                    + '</div>';
            }
            var compAiApi = root && root.MOD_RPG_COMPANION_AI;
            var curFormation = (engine && engine.state && engine.state.squadFormation)
                || (compAiApi && typeof compAiApi.loadSavedFormation === 'function' ? compAiApi.loadSavedFormation() : 'iron_guard');
            var diagObj = (compAiApi && typeof compAiApi.diagnoseBattleReport === 'function')
                ? compAiApi.diagnoseBattleReport(report, curFormation)
                : null;
            var diagHtml = '';
            if (diagObj) {
                var diagColor = diagObj.outcome === 'victory' ? '#86efac' : '#fbbf24';
                var diagBg = diagObj.outcome === 'victory' ? 'rgba(22,68,42,0.52)' : 'rgba(68,44,18,0.58)';
                var switchBtnHtml = (!isWin && diagObj.canSwitchFormation && diagObj.suggestedFormation)
                    ? (' <button id="rpg-rep-switch-retry" class="rpg-rep-btn" type="button" style="margin-left:8px;padding:3px 10px;border-color:#d4b36a;color:#fde68a">切【' + diagObj.suggestedFormationName + '】再戰</button>')
                    : '';
                diagHtml = '<div id="rpg-rep-diag" class="rpg-rep-diag" style="margin:6px 0 8px;padding:8px 10px;border:1px solid ' + diagColor + ';background:' + diagBg + ';border-radius:4px;font-size:12px;line-height:1.5;color:#f3ead2">'
                    + '<strong style="color:' + diagColor + '">戰局復盤・' + diagObj.headline + '：</strong>'
                    + '<span>' + diagObj.detail + '</span>'
                    + switchBtnHtml
                    + '</div>';
            }

            var retCtx = resolveReturnContext(scene.modeCtrl);
            var retryLbl = report.isSiegeAssault ? '再攻風木城' : (report.isSiegeDefense ? '再守肯特城' : (report.toiSummary ? '再爬傲慢之塔' : (report.rushSummary ? '重啟連戰' : '再戰一場')));
            var exitBagBtnHtml = (isWin && report.formalMode && !report.writeSkipped && dropUpgrades.hasSelfUpgrade)
                ? '  <button id="rpg-rep-exit-bag" class="rpg-rep-btn" type="button" style="border-color:#d4a654;color:#fde68a">返回並開背包穿裝</button>'
                : '';
            var retBtnTxt = escReportHtml(retCtx.btnLabel);
            var actionsInnerHtml = isWin
                ? ('  <button id="rpg-rep-exit-idle" class="rpg-rep-btn is-primary" type="button">' + retBtnTxt + '</button>'
                    + exitBagBtnHtml
                    + '  <button id="rpg-rep-retry" class="rpg-rep-btn" type="button">' + retryLbl + '</button>'
                    + '  <button id="rpg-rep-hall" class="rpg-rep-btn" type="button">切換目標</button>')
                : ('  <button id="rpg-rep-retry" class="rpg-rep-btn is-primary" type="button">' + retryLbl + '</button>'
                    + '  <button id="rpg-rep-hall" class="rpg-rep-btn" type="button">切換目標</button>'
                    + '  <button id="rpg-rep-exit-idle" class="rpg-rep-btn" type="button" style="border-color:#9e3c34;color:#f7c5be">' + retBtnTxt + '</button>');

            battleReportBodyEl.innerHTML = siegeSumHtml
                + toiSumHtml
                + rushSumHtml
                + jackpotHtml
                + mvpHtml
                + diagHtml
                + dpsStripHtml
                + mechHtml
                + '<div class="rpg-rep-list">' + rows + '</div>'
                + (report.toiSummary ? '' : lootHtml)
                + '<div class="rpg-rep-actions">' + actionsInnerHtml + '</div>';

            var logStateKey = isWin ? (report.writeSkipped ? 'win_pending' : 'win_done') : 'defeat';
            if (report._adventureLoggedState !== logStateKey && scene.modeCtrl && typeof scene.modeCtrl.emitAdventureLog === 'function') {
                report._adventureLoggedState = logStateKey;
                var targetNameLog = report.isSiegeAssault ? '風木破門攻城戰'
                    : (report.isSiegeDefense ? '肯特攻城守衛戰'
                        : (report.toiSummary ? '傲慢之塔'
                            : (report.rushSummary ? (report.rushSummary.name || '連戰試煉')
                                : ((bossHallApi && bossHallApi.getBossSpec && bossHallApi.getBossSpec(report.bossId) && bossHallApi.getBossSpec(report.bossId).name) || report.bossName || report.bossId || '討伐目標'))));
                var totalSecLog = report.toiSummary ? Number(report.toiSummary.totalElapsedSec || report.elapsedSec || 0) : (report.rushSummary ? Number(report.rushSummary.totalElapsedSec || report.elapsedSec || 0) : Number(report.elapsedSec || 0));
                var elapsedTxt = totalSecLog.toFixed(1) + 's';
                var gradeTxt = (report.grade && typeof report.grade === 'object') ? (report.grade.label || report.grade.id || '通關') : (report.grade || '通關');
                if (isWin) {
                    var tsLog = report.toiSummary || null;
                    var isToiExtract = !!(tsLog && tsLog.outcome === 'extracted');
                    var headVerb = tsLog
                        ? (isToiExtract ? ('傲慢之塔撤離（通過 ' + (tsLog.clearedFloors || 0) + ' 層・' + elapsedTxt + '）') : ('制霸傲慢之塔（全 ' + (tsLog.clearedFloors || 7) + ' 層・' + elapsedTxt + '）'))
                        : ('擊破' + targetNameLog + '（' + gradeTxt + '・' + elapsedTxt + '）');
                    if (report.writeSkipped) {
                        var canRetryClaim = !!(report.retrySiege || report.retryToi);
                        scene.modeCtrl.emitAdventureLog('【討伐凱旋】' + headVerb + (canRetryClaim ? '（獎勵待補領，可於戰報重試）' : '（寫入權受限，本次獎勵未入帳）'), { isSandbox: !report.formalMode });
                    } else {
                        var logExp = tsLog ? Number(tsLog.exp || 0) : Number(loot.exp || 0);
                        var logGold = tsLog ? Number(tsLog.gold || 0) : Number(loot.gold || 0);
                        var hiNames = majorDrops.slice(0, 3).map(function (d) { return (d.blessed ? '祝福的 ' : '') + d.name; });
                        var logLine = '【討伐凱旋】' + headVerb + '｜EXP +' + logExp.toLocaleString() + '、金幣 +' + logGold.toLocaleString()
                            + (hiNames.length ? ('｜焦點掉落：' + hiNames.join('、')) : '');
                        scene.modeCtrl.emitAdventureLog(logLine, { isSandbox: !report.formalMode });
                    }
                } else {
                    scene.modeCtrl.emitAdventureLog('【討伐撤退】' + targetNameLog + '作戰失利（' + elapsedTxt + '）', { isSandbox: !report.formalMode });
                }
            }

            var claimSiege = battleReportBodyEl.querySelector('#rpg-rep-siege-claim');
            if (claimSiege) claimSiege.onclick = function () {
                if (report.retrySiege) report.retrySiege();
            };
            var claimToi = battleReportBodyEl.querySelector('#rpg-rep-toi-claim');
            if (claimToi) claimToi.onclick = function () {
                if (report.retryToi) report.retryToi();
            };
            var retryBonusBtn = battleReportBodyEl.querySelector('#rpg-rep-retry-bonus');
            if (retryBonusBtn && report.rushSummary && report.rushSummary.pendingBonusGrants) {
                retryBonusBtn.addEventListener('click', async function () {
                    var rsP = report.rushSummary;
                    if (!rsP.pendingBonusGrants) return;
                    retryBonusBtn.disabled = true;
                    var r2 = await claimPendingRushBonusByRunId({
                        runId: rsP.runId,
                        rushId: rsP.rushId,
                        difficulty: rsP.difficulty || report.difficulty,
                        totalElapsedSec: rsP.totalElapsedSec,
                        grantsMap: rsP.pendingBonusGrants
                    });
                    if (r2 && r2.ok) {
                        rsP.bonusGrants = r2.grants;
                        rsP.totalBonusGranted = r2.totalGranted;
                        rsP.pendingBonusGrants = null;
                        rsP.bonusFailReason = '';
                        rpgSfx.playCue('victory_fanfare');
                        showToast('全通加碼印記補領成功（共 +' + r2.totalGranted + ' 枚）！', '#fde047');
                        showBattleReportModal(report, recInfo);
                    } else {
                        retryBonusBtn.disabled = false;
                        showToast(translateSyncError(r2 && r2.reason), '#f87171');
                    }
                });
            }
            var retryBusy = false;
            var switchRetryBtn = battleReportBodyEl.querySelector('#rpg-rep-switch-retry');
            if (switchRetryBtn && diagObj && diagObj.suggestedFormation) {
                switchRetryBtn.addEventListener('click', function () {
                    if (retryBusy) return;
                    var swOk = false;
                    if (engine && typeof engine.dispatchCommand === 'function') {
                        var rSw = engine.dispatchCommand({ type: 'set_squad_formation', formationId: diagObj.suggestedFormation });
                        swOk = !!(rSw && rSw.ok);
                    }
                    if (!swOk && compAiApi && typeof compAiApi.trySaveFormation === 'function') {
                        swOk = !!compAiApi.trySaveFormation(diagObj.suggestedFormation);
                    }
                    if (!swOk) {
                        showToast('陣型切換未成功，請確認瀏覽器儲存空間後再試', '#f87171');
                        return;
                    }
                    var retryEl = battleReportBodyEl.querySelector('#rpg-rep-retry');
                    if (retryEl) retryEl.click();
                });
            }
            battleReportBodyEl.querySelector('#rpg-rep-retry').addEventListener('click', async function () {
                if (retryBusy) return;
                retryBusy = true;
                rpgSfx.playCue('ui_click');
                battleReportModalEl.style.display = 'none';
                syncModalOpenClass();
                if ((report.isSiegeDefense || report.isSiegeAssault) && typeof startKentSiegeDefense === 'function') {
                    var sgVariantR = report.isSiegeAssault ? 'windwood_assault' : ((report.siegeSummary && report.siegeSummary.isEndless) ? 'endless' : 'standard');
                    var sgRes = await startKentSiegeDefense(report.difficulty, report.formalMode, {
                        siegeVariant: sgVariantR,
                        siegeDeployment: hallState.siegePreDeployment || null,
                        siegeDeploymentPreset: hallState.siegeDeployPreset || 'balanced'
                    });
                    if (sgRes && !sgRes.ok && sgRes.reason === 'cooldown') {
                        hallState.hallMode = 'siege';
                        if (report.isSiegeAssault) hallState.siegeSubMode = 'windwood_assault';
                        openBossHallModal();
                    }
                } else if (report.toiSummary && typeof startToiExpedition === 'function') {
                    var toiRes = await startToiExpedition(report.difficulty, report.formalMode, false);
                    if (toiRes && !toiRes.ok && toiRes.reason === 'cooldown') {
                        hallState.hallMode = 'toi';
                        openBossHallModal();
                    }
                } else if (report.rushSummary) {
                    var retryOaths = (Array.isArray(report.oaths) && report.oaths.length)
                        ? report.oaths
                        : (Array.isArray(report.rushSummary.oaths) ? report.rushSummary.oaths : []);
                    var rrRes = await startBossRush(report.rushSummary.rushId, report.difficulty, report.formalMode, false, retryOaths);
                    // P2-3：遇冷卻中直接打開連戰選王頁並定位該路線，讓玩家可直接點急襲或練習
                    if (rrRes && !rrRes.ok && rrRes.reason === 'cooldown_active') {
                        hallState.hallMode = 'rush';
                        hallState.selectedRushId = report.rushSummary.rushId;
                        openBossHallModal();
                    }
                } else {
                    var brRes = await enterBossHall(report.bossId, report.difficulty, report.formalMode, false, report.oaths);
                    if (brRes && !brRes.ok && brRes.reason === 'cooldown_active') {
                        hallState.hallMode = 'single';
                        hallState.selectedBossId = report.bossId;
                        openBossHallModal();
                    }
                }
            });
            battleReportBodyEl.querySelector('#rpg-rep-hall').addEventListener('click', function () {
                rpgSfx.playCue('ui_click');
                battleReportModalEl.style.display = 'none';
                syncModalOpenClass();
                openBossHallModal();
            });
            var exitIdleBtn = battleReportBodyEl.querySelector('#rpg-rep-exit-idle');
            if (exitIdleBtn) {
                exitIdleBtn.addEventListener('click', function () {
                    rpgSfx.playCue('ui_click');
                    battleReportModalEl.style.display = 'none';
                    syncModalOpenClass();
                    if (typeof scene.closeRpgScene === 'function') scene.closeRpgScene();
                });
            }
            var exitBagBtn = battleReportBodyEl.querySelector('#rpg-rep-exit-bag');
            if (exitBagBtn) {
                exitBagBtn.addEventListener('click', function () {
                    rpgSfx.playCue('ui_click');
                    battleReportModalEl.style.display = 'none';
                    syncModalOpenClass();
                    if (typeof scene.closeRpgScene === 'function') scene.closeRpgScene({ openBagAfter: true, openBagTab: dropUpgrades.firstSelfTab || 'weapons' });
                });
            }

            battleReportModalEl.style.display = 'flex';
            syncModalOpenClass();
        }

        return {
            isDeadInBossHall, reshowDefeatReportIfDead,
            handleBossHallCleared, handleBossHallFailed, showBattleReportModal
        };
    }

    function escReportHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

    function resolveReturnContext(modeCtrl, opts) {
        opts = opts || {};
        var sess = (modeCtrl && typeof modeCtrl.getRpgSession === 'function') ? modeCtrl.getRpgSession() : null;
        var mapId = opts.entryMap || (sess && sess.entryMap) || '';
        if (!mapId) { try { mapId = (typeof mapState !== 'undefined' && mapState && mapState.current) ? String(mapState.current) : ((root && root.mapState && root.mapState.current) ? String(root.mapState.current) : ''); } catch (e) {} }
        var mapName = opts.mapName || '';
        if (!mapName && mapId) { try { mapName = (typeof mapDisplayName === 'function' ? mapDisplayName(mapId) : (root && typeof root.mapDisplayName === 'function' ? root.mapDisplayName(mapId) : '')) || ''; } catch (e2) {} }
        if (!mapName) mapName = mapId || '原掛機點';
        var isTown = false;
        try { isTown = typeof isTownMap === 'function' ? !!isTownMap(mapId) : (root && typeof root.isTownMap === 'function' ? !!root.isTownMap(mapId) : /^town_/i.test(mapId)); } catch (e3) { isTown = /^town_/i.test(mapId); }
        var eligible = opts.eligible !== undefined ? !!opts.eligible : !!(sess && sess.eligible);
        return { mapId: mapId, mapName: mapName, isTown: isTown, willSettle: !isTown && eligible, btnLabel: isTown ? ('返回【' + mapName + '】') : ('返回【' + mapName + '】繼續掛機') };
    }

    function evaluateReportDropUpgrades(dropsArr, report, deps) {
        var out = { badgesByIndex: {}, hasSelfUpgrade: false, firstSelfTab: null };
        var repOutcome = report && (report.outcome || report.result);
        if (!Array.isArray(dropsArr) || !dropsArr.length || repOutcome !== 'victory' || !report.formalMode || report.writeSkipped) return out;
        deps = deps || {};
        var lpApi = deps.legionPrep || (root && root.MOD_LEGION_PREP) || null;
        if (!lpApi || typeof lpApi.evaluateBagItemUpgrades !== 'function') return out;
        var liveP = deps.player || null;
        if (!liveP) { try { if (typeof player !== 'undefined' && player && player.cls) liveP = player; } catch (e) {} if (!liveP && root && root.player && root.player.cls) liveP = root.player; }
        if (!liveP || !liveP.cls) return out;
        var pseudoItems = [], idxMap = [];
        for (var i = 0; i < dropsArr.length; i++) {
            var d = dropsArr[i];
            var realId = d && (d.id || d.itemId);
            if (!realId) continue;
            pseudoItems.push({ uid: '__rep_drop_' + i, id: realId, en: Number(d.en) || 0, bless: d.blessed ? 'blessed' : undefined });
            idxMap.push(i);
        }
        if (!pseudoItems.length) return out;
        try {
            var shadowPlayer = Object.assign({}, liveP, { inv: pseudoItems });
            var res = lpApi.evaluateBagItemUpgrades({ player: shadowPlayer });
            var byUid = (res && res.byUid && typeof res.byUid === 'object') ? res.byUid : res;
            if (!byUid || typeof byUid !== 'object') return out;
            for (var k = 0; k < pseudoItems.length; k++) {
                var badge = byUid[pseudoItems[k].uid];
                if (!badge) continue;
                out.badgesByIndex[idxMap[k]] = badge;
                if (badge.tag === 'self' || badge.kind === 'self') {
                    out.hasSelfUpgrade = true;
                    if (!out.firstSelfTab) {
                        var itemDef = null;
                        try { itemDef = (typeof DB !== 'undefined' && DB && DB.items) ? DB.items[pseudoItems[k].id] : (root && root.DB && root.DB.items ? root.DB.items[pseudoItems[k].id] : null); } catch (eDef) {}
                        out.firstSelfTab = (itemDef && itemDef.type === 'wpn') ? 'weapons' : 'armors';
                    }
                }
            }
        } catch (eEval) {}
        return out;
    }

    var exported = {
        createReportController: createReportController,
        resolveReturnContext: resolveReturnContext,
        evaluateReportDropUpgrades: evaluateReportDropUpgrades
    };
    root.MOD_RPG_SCENE_REPORT = exported;
    if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof globalThis !== 'undefined' ? globalThis : window);
