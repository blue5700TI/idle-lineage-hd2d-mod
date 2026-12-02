/**
 * mod/mod-simulator.js — v1.9.0 (MOD-06) A/B 配裝比較、強化成本精算與 2D 試穿英雄建置核心
 *
 * - 無 DOM 依賴 UMD 模組，支援 Node.js 單元測試與瀏覽器 MOD_SIMULATOR 全域存取
 * - 強化機率嚴格對齊 js/01-drops-config.js (enhanceOutcomeFromRoll / blessEnhanceGainFromRoll)
 * - 命中／傷害／減傷嚴格對齊 js/02-stats-recompute.js、js/03-combat-core.js 與 js/04-combat-attack.js
 * - 全程唯讀快照設計：絕不修改傳入之 player 物件
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_SIMULATOR = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-simulator] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    var ENHANCE_CAP = Object.freeze({ wpn: 15, arm: 15, acc: 5 });
    var WPN_EN_HIT_OVER10 = Object.freeze({ 11: 1, 12: 2, 13: 4, 14: 6, 15: 8 });
    var SCROLL_SHOP_PRICE = Object.freeze({ wpn: 22500, arm: 9000, acc: 50000 });

    var SLOT_DEFS = Object.freeze([
        Object.freeze({ key: 'wpn', label: '武器', acceptTypes: ['wpn'], excludeArrow: true }),
        Object.freeze({ key: 'offwpn', label: '副手', acceptTypes: ['wpn'], excludeArrow: true }),
        Object.freeze({ key: 'shield', label: '盾牌/臂甲', acceptTypes: ['arm'], acceptSlots: ['shield'] }),
        Object.freeze({ key: 'helm', label: '頭盔', acceptTypes: ['arm'], acceptSlots: ['helm'] }),
        Object.freeze({ key: 'armor', label: '盔甲', acceptTypes: ['arm'], acceptSlots: ['armor'] }),
        Object.freeze({ key: 'tshirt', label: '內衣', acceptTypes: ['arm'], acceptSlots: ['tshirt'] }),
        Object.freeze({ key: 'cloak', label: '斗篷', acceptTypes: ['arm'], acceptSlots: ['cloak'] }),
        Object.freeze({ key: 'gloves', label: '手套', acceptTypes: ['arm'], acceptSlots: ['gloves'] }),
        Object.freeze({ key: 'boots', label: '長靴', acceptTypes: ['arm'], acceptSlots: ['boots'] }),
        Object.freeze({ key: 'belt', label: '腰帶', acceptTypes: ['acc'], acceptSlots: ['belt'] }),
        Object.freeze({ key: 'amulet', label: '項鍊', acceptTypes: ['acc'], acceptSlots: ['amulet'] }),
        Object.freeze({ key: 'ring1', label: '戒指1', acceptTypes: ['acc'], acceptSlots: ['ring'] }),
        Object.freeze({ key: 'ring2', label: '戒指2', acceptTypes: ['acc'], acceptSlots: ['ring'] }),
        Object.freeze({ key: 'ear1', label: '耳環', acceptTypes: ['acc'], acceptSlots: ['ear'] })
    ]);

    function enhanceCap(def) {
        if (!def) return 10;
        if (def.maxEn != null && Number(def.maxEn) > 0) return Number(def.maxEn);
        return ENHANCE_CAP[def.type] || 10;
    }

    function isEnhanceableDef(def) {
        if (!def) return false;
        if (def.noEnhance || def.relic || def.isArrow) return false;
        return def.type === 'wpn' || def.type === 'arm' || def.type === 'acc';
    }

    /**
     * 單階強化成功率計算（嚴格對齊 js/01-drops-config.js enhanceOutcomeFromRoll）
     */
    function enhanceStepRates(type, safe, en, def) {
        if (def && !isEnhanceableDef(def)) {
            return { ok: false, reason: 'not_enhanceable' };
        }
        if (type !== 'wpn' && type !== 'arm' && type !== 'acc') {
            return { ok: false, reason: 'not_enhanceable' };
        }
        var sf = Math.max(0, Number(safe) || 0);
        var cur = Math.floor(Number(en) || 0);
        if (cur < sf) {
            return { ok: true, pOk: 1, pNone: 0, pBreak: 0, isSafe: true };
        }
        if (type === 'wpn') {
            if (cur < 9) {
                return { ok: true, pOk: 1 / 3, pNone: 0, pBreak: 2 / 3, isSafe: false };
            }
            return { ok: true, pOk: 1 / 6, pNone: 1 / 6, pBreak: 4 / 6, isSafe: false };
        }
        if (type === 'arm' && sf > 0) {
            var pArm = 1 / Math.max(1, cur);
            return { ok: true, pOk: pArm, pNone: 0, pBreak: 1 - pArm, isSafe: false };
        }
        // 飾品（或 safe === 0 的防具）
        var pAcc = cur <= 0 ? 0.5 : (1 / (cur * 2));
        return { ok: true, pOk: pAcc, pNone: 0, pBreak: 1 - pAcc, isSafe: false };
    }

    /**
     * 祝福卷軸成功時的跳階分布（對齊 js/01-drops-config.js blessEnhanceGainFromRoll）
     */
    function blessGainDist(en) {
        var cur = Math.floor(Number(en) || 0);
        if (cur <= 2) {
            return [{ gain: 1, prob: 1 / 3 }, { gain: 2, prob: 1 / 3 }, { gain: 3, prob: 1 / 3 }];
        }
        if (cur <= 5) {
            return [{ gain: 1, prob: 1 / 2 }, { gain: 2, prob: 1 / 2 }];
        }
        return [{ gain: 1, prob: 1 }];
    }

    /**
     * 馬可夫鏈精確 DP 強化成本與風險試算
     */
    function simulateEnhancePlan(params) {
        var p = params || {};
        if (p.noEnhance || p.relic) {
            return { ok: false, reason: '此裝備為遺物或不可強化物品，無法進行衝裝試算。' };
        }
        var type = p.type === 'wpn' || p.type === 'arm' || p.type === 'acc' ? p.type : null;
        if (!type) {
            return { ok: false, reason: '此裝備類型不支援強化試算。' };
        }
        var safe = Math.max(0, Math.floor(Number(p.safe) || 0));
        var cap = p.maxEn != null && Number(p.maxEn) > 0 ? Math.floor(Number(p.maxEn)) : (ENHANCE_CAP[type] || 10);
        var startEn = Math.max(-1, Math.min(cap - 1, Math.floor(Number(p.startEn) || 0)));
        var goalEn = Math.max(startEn + 1, Math.min(cap, Math.floor(Number(p.goalEn) || (startEn + 1))));
        if (goalEn <= startEn || startEn >= cap) {
            return { ok: false, reason: '目標強化必須高於目前強化且不超過上限 (+' + cap + ')。' };
        }

        var reqStrategy = p.strategy || 'norm';
        var strategy = reqStrategy;
        var note = '';
        if (type === 'acc' && reqStrategy !== 'norm') {
            strategy = 'norm';
            note = '飾品無祝福卷軸，已自動改以一般飾品強化卷試算。';
        }

        var defaultScrollGold = SCROLL_SHOP_PRICE[type] || 22500;
        var basePieceGold = Math.max(0, Number(p.basePieceGold) || 0);
        var normScrollGold = Math.max(0, p.normScrollGold != null ? Number(p.normScrollGold) : defaultScrollGold);
        var blessScrollGold = Math.max(0, p.blessScrollGold != null ? Number(p.blessScrollGold) : (defaultScrollGold * 3));
        var budgetGold = Math.max(0, Number(p.budgetGold) || 0);
        var ownedCount = Math.max(0, Math.floor(Number(p.ownedCount) || 0));
        var keepLastOne = p.keepLastOne !== false;

        // 支援負值（-1 起始）之陣列索引平移
        var offset = 1;
        var arrLen = goalEn + offset + 2;
        var P = new Array(arrLen).fill(0);
        var eNorm = new Array(arrLen).fill(0);
        var eBless = new Array(arrLen).fill(0);
        var stepMap = {};

        for (var doneE = goalEn; doneE <= goalEn + 1; doneE++) {
            P[doneE + offset] = 1;
            eNorm[doneE + offset] = 0;
            eBless[doneE + offset] = 0;
        }

        for (var e = goalEn - 1; e >= startEn; e--) {
            var r = enhanceStepRates(type, safe, e, null);
            var useBless = false;
            if (type !== 'acc') {
                if (strategy === 'bless') useBless = true;
                else if (strategy === 'smart_bless' && e === (safe - 1) && e <= 5) useBless = true;
            }
            var mult = r.pNone > 0 ? (1 / (1 - r.pNone)) : 1;
            var qOk = r.pOk * mult;
            var cScroll = 1 * mult;
            var gains = useBless ? blessGainDist(e) : [{ gain: 1, prob: 1 }];

            var succSum = 0;
            var normCont = 0;
            var blessCont = 0;
            for (var gi = 0; gi < gains.length; gi++) {
                var nxt = Math.min(goalEn, e + gains[gi].gain);
                var pr = gains[gi].prob;
                succSum += pr * P[nxt + offset];
                normCont += pr * eNorm[nxt + offset];
                blessCont += pr * eBless[nxt + offset];
            }

            var idx = e + offset;
            P[idx] = qOk * succSum;
            eNorm[idx] = (useBless ? 0 : cScroll) + qOk * normCont;
            eBless[idx] = (useBless ? cScroll : 0) + qOk * blessCont;

            stepMap[e] = {
                en: e,
                useBless: useBless,
                pOk: r.pOk,
                pNone: r.pNone,
                pBreak: r.pBreak,
                expectedScrollsAtStep: cScroll,
                survivalFromHereToGoal: P[idx]
            };
        }

        var sIdx = startEn + offset;
        var survivalProb = P[sIdx];
        var perAttemptNorm = eNorm[sIdx];
        var perAttemptBless = eBless[sIdx];
        var perAttemptGold = basePieceGold + perAttemptNorm * normScrollGold + perAttemptBless * blessScrollGold;

        var expectedPieces = survivalProb > 0 ? (1 / survivalProb) : Infinity;
        var expectedBreaks = Number.isFinite(expectedPieces) ? Math.max(0, expectedPieces - 1) : Infinity;
        var expectedNormScrolls = survivalProb > 0 ? (perAttemptNorm / survivalProb) : Infinity;
        var expectedBlessScrolls = survivalProb > 0 ? (perAttemptBless / survivalProb) : Infinity;
        var expectedTotalGold = survivalProb > 0 ? (perAttemptGold / survivalProb) : Infinity;

        // 前向累積存活率 DP（由起點 startEn 算到每一階「至少衝過此階」的真實累積存活機率，含跳階轉移）
        var fProb = new Array(arrLen).fill(0);
        var reachAtLeast = new Array(arrLen).fill(0);
        fProb[startEn + offset] = 1;
        for (var fe = startEn; fe < goalEn; fe++) {
            var fSt = stepMap[fe];
            var pState = fProb[fe + offset];
            if (!fSt || pState <= 0) continue;
            var fqOk = fSt.pNone > 0 ? (fSt.pOk / (1 - fSt.pNone)) : fSt.pOk;
            var fGains = fSt.useBless ? blessGainDist(fe) : [{ gain: 1, prob: 1 }];
            for (var fgi = 0; fgi < fGains.length; fgi++) {
                var fNxt = Math.min(goalEn, fe + fGains[fgi].gain);
                var mass = pState * fqOk * fGains[fgi].prob;
                fProb[fNxt + offset] += mass;
                for (var rk = fe + 1; rk <= fNxt; rk++) {
                    reachAtLeast[rk + offset] += mass;
                }
            }
        }

        var steps = [];
        for (var se = startEn; se < goalEn; se++) {
            var stObj = stepMap[se];
            if (!stObj) continue;
            steps.push({
                en: se,
                nextEn: se + 1,
                useBless: stObj.useBless,
                pOk: stObj.pOk,
                pNone: stObj.pNone,
                pBreak: stObj.pBreak,
                survivalToGoal: stObj.survivalFromHereToGoal,
                cumSurvivalToNext: reachAtLeast[se + 1 + offset]
            });
        }

        function calcQuantile(q) {
            if (survivalProb <= 0) return { pieces: Infinity, gold: Infinity };
            if (survivalProb >= 1) return { pieces: 1, gold: perAttemptGold };
            var n = Math.ceil(Math.log(1 - q) / Math.log(1 - survivalProb));
            return {
                pieces: Math.max(1, n),
                gold: Math.max(1, n) * perAttemptGold
            };
        }

        var availPieces = ownedCount > 0 ? Math.max(0, ownedCount - (keepLastOne ? 1 : 0)) : 0;
        var ownedSuccessProb = (ownedCount > 0 && availPieces > 0)
            ? (1 - Math.pow(1 - survivalProb, availPieces))
            : 0;
        var affordableAttempts = (budgetGold > 0 && perAttemptGold > 0)
            ? Math.floor(budgetGold / perAttemptGold)
            : 0;
        var budgetSuccessProb = affordableAttempts > 0
            ? (1 - Math.pow(1 - survivalProb, affordableAttempts))
            : 0;

        var warnings = [];
        if (keepLastOne && ownedCount === 1) {
            warnings.push('已勾選「保留最後一件」且目前僅持有 1 件：建議先準備第 2 件再點，避免爆裝沒裝備可用。');
        }
        if (budgetGold > 0 && expectedTotalGold > budgetGold) {
            warnings.push('期望總成本（' + Math.round(expectedTotalGold).toLocaleString() + ' 金幣）高於設定預算，建議設好停損線。');
        }
        if (survivalProb < 0.05) {
            warnings.push('單件成功率低於 5%，屬於高風險衝裝目標。');
        }

        return {
            ok: true,
            type: type,
            safe: safe,
            cap: cap,
            startEn: startEn,
            goalEn: goalEn,
            strategy: strategy,
            note: note,
            survivalProb: survivalProb,
            expectedPieces: expectedPieces,
            expectedBreaks: expectedBreaks,
            expectedNormScrolls: expectedNormScrolls,
            expectedBlessScrolls: expectedBlessScrolls,
            expectedTotalGold: expectedTotalGold,
            perAttemptNorm: perAttemptNorm,
            perAttemptBless: perAttemptBless,
            perAttemptGold: perAttemptGold,
            percentiles: {
                p50: calcQuantile(0.50),
                p80: calcQuantile(0.80),
                p95: calcQuantile(0.95)
            },
            stopLoss: {
                ownedCount: ownedCount,
                keepLastOne: keepLastOne,
                availablePieces: availPieces,
                ownedSuccessProb: ownedSuccessProb,
                budgetGold: budgetGold,
                affordableAttempts: affordableAttempts,
                budgetSuccessProb: budgetSuccessProb,
                warnings: warnings
            },
            steps: steps
        };
    }

    // ── A/B 配裝比較與 2D 試穿沙盒計算 ─────────────────────────────

    function cloneItemRef(it) {
        if (!it || !it.id) return null;
        return {
            id: String(it.id),
            en: Number(it.en) || 0,
            bless: it.bless || undefined,
            anc: it.anc || undefined,
            gw: Array.isArray(it.gw) ? it.gw.slice() : undefined
        };
    }

    function enhanceWpnBonus(en) {
        var n = Math.max(0, Math.floor(Number(en) || 0));
        var over = n > 10 ? (WPN_EN_HIT_OVER10[Math.min(n, 15)] || 0) : 0;
        return { dmg: Math.min(n, 15), hit: Math.min(n, 10) + over };
    }

    function applyBlessObj(st, bless, slotType) {
        if (!bless) return;
        var sg = bless === 'cursed' ? -1 : 1;
        if (slotType === 'wpn') {
            st.extraDmg += sg * 1;
            st.extraHit += sg * 1;
            st.extraMp += sg * 2;
        } else if (slotType === 'arm') {
            st.ac -= sg * 1;
            st.dr += sg * 1;
        } else {
            st.ac -= sg * 1;
            st.mr += sg * 1;
        }
    }

    function applyAncObj(st, anc, slotType) {
        if (!anc) return;
        var v = anc === true ? 'ancient' : anc;
        if (slotType === 'wpn') {
            if (v === 'ancient') { st.extraDmg += 2; st.magicDmg += 1; }
            else if (v === 'eternal') st.extraDmg += 4;
            else if (v === 'immortal') st.extraHit += 4;
            else if (v === 'primordial') st.magicDmg += 2;
        } else if (slotType === 'arm') {
            if (v === 'ancient') st.dr += 2;
            else if (v === 'eternal') st.ac -= 2;
            else if (v === 'immortal') st.er += 2;
            else if (v === 'primordial') st.mr += 4;
        } else {
            if (v === 'ancient') { st.dr += 1; st.mr += 1; }
            else if (v === 'eternal') { st.extraDmg += 1; st.ac -= 1; }
            else if (v === 'immortal') { st.extraDmg += 1; st.extraHit += 1; }
            else if (v === 'primordial') { st.mr += 2; st.extraMp += 2; }
        }
    }

    function calcEquipContribution(eqMap, itemsDb, cls, opts) {
        var db = itemsDb || {};
        var map = eqMap || {};
        var extraOpts = opts || {};
        var c = {
            str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0,
            ac: 0, dr: 0, mr: 0, er: 0, mhp: 0, mmp: 0,
            meleeDmg: 0, meleeHit: 0, meleeCrit: 0, meleeCritDmg: 0,
            rangedDmg: 0, rangedHit: 0, rangedCrit: 0, rangedCritDmg: 0,
            extraDmg: 0, extraHit: 0, magicDmg: 0, extraMp: 0,
            atkSpdPct: 0, hpR: 0, mpR: 0,
            isRanged: false, diceS: 10, diceL: 10, isCrush: false,
            unBonus: false, arrowName: null, wpnId: null, wpnTags: []
        };

        // 武器（wpn）
        var wInst = map.wpn;
        if (wInst && db[wInst.id]) {
            var w = db[wInst.id];
            c.wpnId = wInst.id;
            c.isRanged = !!w.ranged;
            c.diceS = Math.max(1, Number(w.dmgS) || 8);
            c.diceL = Math.max(1, Number(w.dmgL) || c.diceS);
            c.isCrush = w.eff === 'crush';
            c.unBonus = !!w.unBonus;
            // 遠程弓類依原版 js/04-combat-attack.js 疊加箭矢骰值與不死加成（未指定時預設銀箭 7/6）
            if (c.isRanged) {
                var arRef = map.arrow || extraOpts.defaultArrow || null;
                var arDef = (arRef && db[arRef.id]) ? db[arRef.id] : (db.wpn_22 || { n: '銀箭', isArrow: true, dmgS: 7, dmgL: 6, unBonus: true });
                c.diceS += Math.max(0, Number(arDef.dmgS) || 0);
                c.diceL += Math.max(0, Number(arDef.dmgL) || 0);
                c.rangedHit += (arDef.hit || 0);
                if (arDef.unBonus) c.unBonus = true;
                c.arrowName = arDef.n || '銀箭';
            }
            if (Array.isArray(w.tags)) c.wpnTags = w.tags.slice();
            c.str += (w.str || 0); c.dex += (w.dex || 0); c.int += (w.int || 0);
            c.con += (w.con || 0); c.wis += (w.wis || 0); c.cha += (w.cha || 0);

            var wCap = enhanceCap(w);
            var wEn = Math.min(Math.max(-1, Number(wInst.en) || 0), wCap);
            var enW = enhanceWpnBonus(Math.max(0, wEn));
            if (c.isRanged) { c.rangedDmg += (w.dmgBonus || 0); c.rangedHit += (w.hit || 0); }
            else { c.meleeDmg += (w.dmgBonus || 0); c.meleeHit += (w.hit || 0); }
            c.meleeDmg += enW.dmg; c.rangedDmg += enW.dmg;
            c.meleeHit += enW.hit; c.rangedHit += enW.hit;

            c.magicDmg += (w.mdmg || 0);
            c.extraDmg += (w.extraDmg || 0);
            c.extraHit += (w.extraHit || 0);
            c.extraMp += (w.extraMp || 0);
            c.dr += (w.dr || 0);
            c.mr += (w.mr || 0);
            c.mhp += (w.mhp || 0);
            c.mmp += (w.mmp || 0);
            c.mpR += (w.mpR || 0);
            c.hpR += (w.hpR || 0);
            c.meleeCrit += (w.mcrit || 0);
            c.meleeCritDmg += (w.mcritDmg || 0);
            c.rangedCrit += (w.rcrit || 0);
            c.atkSpdPct += (w.atkSpdPct || 0);

            var posWEn = Math.max(0, wEn);
            if (w.meleeHitPerEn) c.meleeHit += posWEn * w.meleeHitPerEn;
            if (w.extraMpPerEn) c.extraMp += posWEn * w.extraMpPerEn;
            if (w.mpRPerEn) c.mpR += posWEn * w.mpRPerEn;
            if (w.mpROverSafe && posWEn > (w.safe || 0)) c.mpR += (posWEn - (w.safe || 0)) * w.mpROverSafe;
            if (w.mdmgEnFrom7Max3) c.magicDmg += Math.min(3, Math.max(0, posWEn - 6));

            applyBlessObj(c, wInst.bless, 'wpn');
            applyAncObj(c, wInst.anc, 'wpn');
        }

        if (map.offwpn && map.offwpn.id) {
            applyBlessObj(c, map.offwpn.bless, 'wpn');
            applyAncObj(c, map.offwpn.anc, 'wpn');
        }

        // 防具與飾品槽
        var keys = Object.keys(map);
        for (var ki = 0; ki < keys.length; ki++) {
            var slotKey = keys[ki];
            if (slotKey === 'wpn' || slotKey === 'offwpn') continue;
            var it = map[slotKey];
            if (!it || !it.id) continue;
            var ed = db[it.id];
            if (!ed) continue;

            c.str += (ed.str || 0); c.dex += (ed.dex || 0); c.int += (ed.int || 0);
            c.con += (ed.con || 0); c.wis += (ed.wis || 0); c.cha += (ed.cha || 0);
            c.ac -= (ed.ac || 0);

            var eCap = enhanceCap(ed);
            var rawEn = Math.min(Math.max(-1, Number(it.en) || 0), eCap);
            var posEn = Math.max(0, rawEn);
            if (ed.type === 'arm' && !ed.armguard) {
                c.ac -= posEn;
            } else if (ed.type === 'acc') {
                var accEn = Math.min(posEn, 5);
                if (ed.slot === 'ring') c.ac -= accEn;
                else if (ed.slot === 'amulet') c.mr += accEn * 3;
                else if (ed.slot === 'ear') c.mr += accEn * 2;
            }

            c.mr += (ed.mr || 0) + (ed.mrPerEn || 0) * posEn;
            if (ed.mdmgEnFrom4) c.magicDmg += Math.min(6, Math.max(0, posEn - 3));
            if (ed.mdmgEnFrom7Max3) c.magicDmg += Math.min(3, Math.max(0, posEn - 6));
            c.magicDmg += (ed.mdmg || 0);
            c.mhp += (ed.mhp || 0);
            c.mmp += (ed.mmp || 0);
            c.hpR += (ed.hpR || 0);
            c.mpR += (ed.mpR || 0);
            c.meleeHit += (ed.meleeHit || 0);
            c.rangedHit += (ed.rangedHit || 0);
            c.meleeDmg += (ed.meleeDmg || 0);
            c.rangedDmg += (ed.rangedDmg || 0);
            c.extraHit += (ed.extraHit || 0);
            c.extraDmg += (ed.extraDmg || 0);
            c.er += (ed.er || 0);
            c.extraMp += (ed.extraMp || 0);
            c.dr += (ed.dr || 0);
            if (ed.drEnFrom7Max3) c.dr += Math.min(3, Math.max(0, posEn - 6));
            c.meleeCrit += (ed.mcrit || 0);
            c.atkSpdPct += (ed.atkSpdPct || 0);

            if (ed.armguard) {
                c.mhp += posEn * 10;
                var ag = ed.armguard;
                var agVal = (ag.base || 0) + (posEn >= 9 ? ag.th[2] : posEn >= 7 ? ag.th[1] : posEn >= 5 ? ag.th[0] : 0);
                if (agVal) {
                    if (ag.stat === 'dr') c.dr += agVal;
                    else if (ag.stat === 'magicDmg') c.magicDmg += agVal;
                    else if (ag.stat === 'mhp') c.mhp += agVal;
                    else if (ag.stat === 'rangedDmg') c.rangedDmg += agVal;
                    else if (ag.stat === 'meleeDmg') c.meleeDmg += agVal;
                }
            }

            if (Array.isArray(it.gw)) {
                for (var gwi = 0; gwi < it.gw.length; gwi++) {
                    var gw = it.gw[gwi];
                    if (gw === 'str1') c.str += 1;
                    else if (gw === 'dex1') c.dex += 1;
                    else if (gw === 'int1') c.int += 1;
                    else if (gw === 'wis1') c.wis += 1;
                    else if (gw === 'con1') c.con += 1;
                    else if (gw === 'cha1') c.cha += 1;
                    else if (gw === 'hp60') c.mhp += 60;
                    else if (gw === 'mp30') c.mmp += 30;
                    else if (gw === 'md3') c.meleeDmg += 3;
                    else if (gw === 'rd3') c.rangedDmg += 3;
                    else if (gw === 'mdmg2') c.magicDmg += 2;
                    else if (gw === 'sp6') c.extraMp += 6;
                    else if (gw === 'hpr10') c.hpR += 10;
                    else if (gw === 'mpr5') c.mpR += 5;
                    else if (gw === 'dr3') c.dr += 3;
                    else if (gw === 'ac3') c.ac -= 3;
                    else if (gw === 'mr6') c.mr += 6;
                }
            }

            var isAccSlot = ed.slot === 'ring' || ed.slot === 'amulet' || ed.slot === 'belt' || ed.slot === 'ear';
            applyBlessObj(c, it.bless, isAccSlot ? 'acc' : 'arm');
            applyAncObj(c, it.anc, isAccSlot ? 'acc' : 'arm');

            if (cls === 'elf') {
                if (it.id === 'shd_elf') c.mr += 5;
                if (it.id === 'clk_elf') c.hpR += 1;
            }
        }

        // 屬性對衍生能力影響（在增量比較時約每 +2~3 力量/敏捷提供 +1 傷害與命中，僅作純增量估計）
        return c;
    }

    /**
     * 建立唯讀角色快照（不觸碰全域或傳入 player 物件）
     */
    function snapshotActorBase(playerObj, itemsDb) {
        var hasPlayer = !!(playerObj && playerObj.cls);
        var baseEq = {};
        if (hasPlayer && playerObj.eq) {
            for (var i = 0; i < SLOT_DEFS.length; i++) {
                var sk = SLOT_DEFS[i].key;
                if (playerObj.eq[sk]) baseEq[sk] = cloneItemRef(playerObj.eq[sk]);
            }
        }
        var baseArrow = (hasPlayer && playerObj.eq && playerObj.eq.arrow) ? cloneItemRef(playerObj.eq.arrow) : null;
        var cls = hasPlayer ? String(playerObj.cls) : 'royal';
        var avatar = hasPlayer ? (playerObj.avatar || '王子') : '王子';
        var name = hasPlayer ? (playerObj.name || '亞丁勇者') : '亞丁王族';
        var lv = hasPlayer ? Math.max(1, Number(playerObj.lv) || 1) : 55;
        var baseContrib = calcEquipContribution(baseEq, itemsDb, cls, { defaultArrow: baseArrow });

        if (hasPlayer && playerObj.d) {
            var pd = playerObj.d;
            return {
                hasLivePlayer: true,
                name: name,
                cls: cls,
                avatar: avatar,
                lv: lv,
                mhp: Math.max(100, Number(playerObj.mhp) || 300),
                mmp: Math.max(20, Number(playerObj.mmp) || 100),
                aspd: pd.aspd > 0 ? Number(pd.aspd) : 0.72,
                baseArrow: baseArrow,
                liveD: {
                    str: Number(pd.str) || 16,
                    dex: Number(pd.dex) || 12,
                    con: Number(pd.con) || 12,
                    int: Number(pd.int) || 12,
                    wis: Number(pd.wis) || 12,
                    cha: Number(pd.cha) || 10,
                    ac: Number(pd.ac) || 0,
                    dr: Number(pd.dr) || 0,
                    mr: Number(pd.mr) || 0,
                    er: Number(pd.er) || 0,
                    meleeDmg: Number(pd.meleeDmg) || 0,
                    meleeHit: Number(pd.meleeHit) || 0,
                    meleeCrit: Number(pd.meleeCrit) || 5,
                    meleeCritDmg: Number(pd.meleeCritDmg) || (cls === 'dark' ? 100 : 50),
                    rangedDmg: Number(pd.rangedDmg) || 0,
                    rangedHit: Number(pd.rangedHit) || 0,
                    rangedCrit: Number(pd.rangedCrit) || 5,
                    rangedCritDmg: Number(pd.rangedCritDmg) || (cls === 'dark' ? 100 : 50),
                    extraDmg: Number(pd.extraDmg) || 0,
                    extraHit: Number(pd.extraHit) || 0,
                    magicDmg: Number(pd.magicDmg) || 0,
                    extraMp: Number(pd.extraMp) || 0
                },
                baseContrib: baseContrib,
                baseEq: baseEq
            };
        }

        // 未載入存檔時之預設 Lv.55 亞丁王族唯讀基準
        return {
            hasLivePlayer: false,
            name: name,
            cls: cls,
            avatar: avatar,
            lv: lv,
            mhp: 1280,
            mmp: 380,
            aspd: 0.48,
            liveD: {
                str: 26, dex: 16, con: 18, int: 22, wis: 16, cha: 18,
                ac: -18, dr: 8, mr: 35, er: 10,
                meleeDmg: 22, meleeHit: 32, meleeCrit: 12, meleeCritDmg: 50,
                rangedDmg: 16, rangedHit: 26, rangedCrit: 10, rangedCritDmg: 50,
                extraDmg: 6, extraHit: 8, magicDmg: 4, extraMp: 6
            },
            baseContrib: baseContrib,
            baseArrow: baseArrow,
            baseEq: baseEq
        };
    }

    function stretchedHitExpectedValue(raw) {
        if (raw >= 8) return Math.min(20, raw);
        var e = Math.min(30, 8 - raw);
        var frac = e / 30;
        var h = 2 * frac - frac * frac;
        return 8 - 7 * h;
    }

    function physicalHitSoftFloor(hitBonus, target) {
        if (!target || !(target.boss || target.hard || target._sherine)) return 1;
        return Math.max(1, Math.min(5, 1 + Math.floor(Math.max(0, Number(hitBonus) || 0) / 20)));
    }

    /**
     * 唯讀評估一套配裝在目標怪物上的攻防表現（對齊 js/03 與 js/04）
     */
    function evaluateLoadout(baseSnap, eqMap, targetMob, opts) {
        var snap = baseSnap || snapshotActorBase(null, {});
        var options = opts || {};
        var db = options.itemsDb || {};
        var mob = targetMob || { n: '目標木人', lv: 40, ac: -20, dr: 2, hp: 2000, hit: 36, dmg: [2, 18], db: 8, atkSpd: 1.5, hard: false, boss: false };
        var nc = calcEquipContribution(eqMap || {}, db, snap.cls, { defaultArrow: snap.baseArrow });
        var bc = snap.baseContrib;
        var ld = snap.liveD;

        // 六維差值換算（每 2 STR≈+1近傷/+1近命，每 2 DEX≈+1遠傷/+1遠命/-0.5AC，每 1 INT≈+0.5魔攻）
        var dStr = nc.str - bc.str;
        var dDex = nc.dex - bc.dex;
        var dInt = nc.int - bc.int;

        var ac = ld.ac + (nc.ac - bc.ac) - Math.floor(dDex / 3);
        var dr = ld.dr + (nc.dr - bc.dr);
        var mr = ld.mr + (nc.mr - bc.mr) + (nc.wis - bc.wis) * 2;
        var er = ld.er + (nc.er - bc.er) + Math.floor(dDex / 2);
        var mhp = Math.max(80, snap.mhp + (nc.mhp - bc.mhp) + (nc.con - bc.con) * 12);
        var mmp = Math.max(20, snap.mmp + (nc.mmp - bc.mmp) + (nc.wis - bc.wis) * 6);

        var meleeDmg = ld.meleeDmg + (nc.meleeDmg - bc.meleeDmg) + Math.floor(dStr / 2);
        var meleeHit = ld.meleeHit + (nc.meleeHit - bc.meleeHit) + Math.floor(dStr / 2);
        var meleeCrit = Math.max(0, Math.min(100, ld.meleeCrit + (nc.meleeCrit - bc.meleeCrit) + Math.floor(dStr / 4)));
        var meleeCritDmg = ld.meleeCritDmg + (nc.meleeCritDmg - bc.meleeCritDmg);

        var rangedDmg = ld.rangedDmg + (nc.rangedDmg - bc.rangedDmg) + Math.floor(dDex / 2);
        var rangedHit = ld.rangedHit + (nc.rangedHit - bc.rangedHit) + Math.floor(dDex / 2);
        var rangedCrit = Math.max(0, Math.min(100, ld.rangedCrit + (nc.rangedCrit - bc.rangedCrit) + Math.floor(dDex / 4)));
        var rangedCritDmg = ld.rangedCritDmg + (nc.rangedCritDmg - bc.rangedCritDmg);

        var extraDmg = ld.extraDmg + (nc.extraDmg - bc.extraDmg);
        var extraHit = ld.extraHit + (nc.extraHit - bc.extraHit);
        var magicDmg = ld.magicDmg + (nc.magicDmg - bc.magicDmg) + Math.floor(dInt / 2);
        var extraMp = ld.extraMp + (nc.extraMp - bc.extraMp);

        var dAtkSpd = (nc.atkSpdPct - bc.atkSpdPct) / 100;
        var attackIntervalSec = Math.max(0.24, Math.min(1.8, (snap.aspd || 0.65) / Math.max(0.4, 1 + dAtkSpd)));
        var apm = 60 / attackIntervalSec;

        // 攻端期望傷害（20 面骰）
        var isRanged = nc.isRanged;
        var atkHitBonus = (isRanged ? rangedHit : meleeHit) + extraHit;
        var atkDmgBonus = isRanged ? rangedDmg : meleeDmg;
        var critRate = isRanged ? rangedCrit : meleeCrit;
        var critDmg = isRanged ? rangedCritDmg : meleeCritDmg;
        var diceMax = (mob.s === 'L') ? nc.diceL : nc.diceS;
        var mobAc = Number(mob.ac) || 0;
        var mobLv = Math.max(1, Number(mob.lv) || 1);
        var mobDr = Number(mob.dr) || 0;
        var mobHp = Math.max(1, Number(mob.hp) || 1000);

        var rawHit = snap.lv + atkHitBonus - mobLv + mobAc;
        var hv = Math.max(stretchedHitExpectedValue(rawHit), physicalHitSoftFloor(atkHitBonus, mob));

        // 20 面骰分配：face=1 miss; face=20 heavy; face=2..18 iff face<=hv; face=19 crush/hit or graze(50%)
        var pHeavy = 1 / 20;
        var pNormalHit = Math.max(0, Math.min(17, hv - 1)) / 20;
        var p19Hit = (hv >= 19 || nc.isCrush) ? (nc.isCrush ? 0 : 1 / 20) : 0;
        if (nc.isCrush) pHeavy += 1 / 20;
        var pGraze = (!nc.isCrush && hv < 19) ? (1 / 20) : 0;
        var totalHitProb = pHeavy + pNormalHit + p19Hit + pGraze;

        var critExpect = 1 + (critRate / 100) * (critDmg / 100);
        var avgRoll = (1 + diceMax) / 2;
        var unDeadBonus = (nc.unBonus && (mob.un || mob.isWolf)) ? 10.5 : 0;

        var heavyInner = Math.max(1, Math.floor((diceMax + atkDmgBonus) * critExpect) + extraDmg - mobDr);
        var normalInner = Math.max(1, Math.floor((avgRoll + atkDmgBonus) * critExpect) + extraDmg - mobDr);
        var grazeInner = Math.max(1, Math.floor(Math.max(1, avgRoll + atkDmgBonus + extraDmg - mobDr) * 0.5));

        var heavyDmg = heavyInner + unDeadBonus;
        var normalDmg = normalInner + unDeadBonus;
        var grazeDmg = grazeInner + unDeadBonus * 0.5;

        var expectedDmgPerSwing = pHeavy * heavyDmg + (pNormalHit + p19Hit) * normalDmg + pGraze * grazeDmg;
        var avgHitDmg = totalHitProb > 0 ? (expectedDmgPerSwing / totalHitProb) : 0;
        var expectedDps = expectedDmgPerSwing / attackIntervalSec;
        var ttkSec = expectedDps > 0 ? (mobHp / expectedDps) : Infinity;

        // 坦度端期望承傷（怪物反擊）
        var mHit = Number(mob.hit) || 20;
        var mRawHit = mobLv + mHit - snap.lv + ac;
        var mHv = stretchedHitExpectedValue(mRawHit);
        var mRollHitProb = (1 + Math.max(0, Math.min(18, mHv - 1))) / 20; // face=20 必中 + face=2..19 命中
        var erDodgePct = Math.min(55, Math.max(0, er * 0.65));
        var mobHitRateProb = mRollHitProb * (1 - erDodgePct / 100);

        var mDiceArr = Array.isArray(mob.dmg) ? mob.dmg : [2, 16];
        var mDiceCount = Math.max(1, Number(mDiceArr[0]) || 1);
        var mDiceSides = Math.max(1, Number(mDiceArr[1]) || 10);
        var mAvgRoll = (mDiceCount * (1 + mDiceSides)) / 2;
        var mDb = Number(mob.db) || 0;
        var acGap = Math.max(0, 10 - ac);
        var rndDiv = snap.cls === 'knight' ? 2 : (snap.cls === 'illusion' ? 4 : (snap.cls === 'royal' || snap.cls === 'mage' ? 5 : 3));
        var rndDrMax = Math.floor(acGap / rndDiv);
        var avgRndDr = ((Math.floor(rndDrMax / 3) + rndDrMax) / 2);
        var dmgAfterDef = Math.max(1, (mAvgRoll + mDb) - dr - avgRndDr);
        var mobSpd = Math.max(0.4, Number(mob.atkSpd) || 1.5);
        var expectedDtps = (dmgAfterDef * mobHitRateProb) / mobSpd;
        var surviveSec = expectedDtps > 0 ? (mhp / expectedDtps) : Infinity;

        return {
            stats: {
                lv: snap.lv, cls: snap.cls, avatar: snap.avatar, name: snap.name,
                mhp: Math.round(mhp), mmp: Math.round(mmp),
                ac: Math.round(ac), dr: Math.round(dr), mr: Math.round(mr), er: Math.round(er),
                meleeDmg: Math.round(meleeDmg), meleeHit: Math.round(meleeHit), meleeCrit: Math.round(meleeCrit),
                rangedDmg: Math.round(rangedDmg), rangedHit: Math.round(rangedHit), rangedCrit: Math.round(rangedCrit),
                extraDmg: Math.round(extraDmg), extraHit: Math.round(extraHit),
                magicDmg: Math.round(magicDmg), extraMp: Math.round(extraMp),
                int: Math.round(ld.int + dInt),
                wpnDmgS: nc.diceS, wpnDmgL: nc.diceL,
                attackIntervalSec: Number(attackIntervalSec.toFixed(3)),
                apm: Math.round(apm)
            },
            contrib: nc,
            eq: Object.assign({}, eqMap || {}),
            offense: {
                isRanged: isRanged,
                hitRatePct: Math.min(100, totalHitProb * 100),
                avgHitDmg: avgHitDmg,
                expectedDmgPerSwing: expectedDmgPerSwing,
                expectedDps: expectedDps,
                ttkSec: ttkSec
            },
            defense: {
                mobHitRatePct: Math.min(100, Math.max(0, mobHitRateProb * 100)),
                avgTakenPerHit: dmgAfterDef,
                expectedDtps: expectedDtps,
                surviveSec: surviveSec
            }
        };
    }

    function compareLoadouts(evalA, evalB) {
        if (!evalA || !evalB) return null;
        var dpsA = evalA.offense.expectedDps;
        var dpsB = evalB.offense.expectedDps;
        var dpsDiff = dpsB - dpsA;
        var dpsDiffPct = dpsA > 0 ? (dpsDiff / dpsA) * 100 : (dpsB > 0 ? 100 : 0);

        var dtpsA = evalA.defense.expectedDtps;
        var dtpsB = evalB.defense.expectedDtps;
        var dtpsDiff = dtpsB - dtpsA;

        var scoreA = dpsA - dtpsA * 0.4;
        var scoreB = dpsB - dtpsB * 0.4;
        var winner = Math.abs(scoreB - scoreA) < 0.05 ? 'tie' : (scoreB > scoreA ? 'B' : 'A');

        return {
            winner: winner,
            dpsDiff: dpsDiff,
            dpsDiffPct: dpsDiffPct,
            hitDiff: evalB.offense.hitRatePct - evalA.offense.hitRatePct,
            ttkDiff: evalB.offense.ttkSec - evalA.offense.ttkSec,
            acDiff: evalB.stats.ac - evalA.stats.ac,
            drDiff: evalB.stats.dr - evalA.stats.dr,
            mrDiff: evalB.stats.mr - evalA.stats.mr,
            dtpsDiff: dtpsDiff,
            surviveDiff: evalB.defense.surviveSec - evalA.defense.surviveSec
        };
    }

    /**
     * 依 js/anim-manifest.js 實檔前綴映射合法外觀武器鍵值，避免跨職猜錯圖檔
     */
    function resolveSafeAnimWpnKey(wpnDef, cls) {
        if (!wpnDef) return 'sword1';
        var tags = Array.isArray(wpnDef.tags) ? wpnDef.tags : [];
        var n = String(wpnDef.n || '');
        if (wpnDef.ranged || wpnDef.isBow || tags.indexOf('弓') >= 0 || tags.indexOf('十字弓') >= 0) return 'bow';
        if (wpnDef.isWand || tags.indexOf('魔杖') >= 0 || /魔杖/.test(n)) {
            return (cls === 'mage') ? 'wand' : 'blunt';
        }
        if (tags.indexOf('雙手劍') >= 0 || (wpnDef.twoHand && /劍/.test(n))) {
            return (cls === 'royal' || cls === 'knight') ? 'sword2' : 'sword1';
        }
        if (tags.indexOf('匕首') >= 0 || tags.indexOf('雙刀') >= 0 || tags.indexOf('鋼爪') >= 0) return 'dagger';
        if (tags.indexOf('單手矛') >= 0 || tags.indexOf('雙手矛') >= 0 || tags.indexOf('長矛') >= 0) return 'spear';
        if (tags.indexOf('單手鈍器') >= 0 || tags.indexOf('雙手鈍器') >= 0 || tags.indexOf('雙斧') >= 0 || /斧|鎚|杖/.test(n)) return 'blunt';
        return 'sword1';
    }

    /**
     * 將 A/B 比較試穿成果轉換為 2D 討伐殿堂沙盒英雄設定（強制 formalMode: false 絕不污染正式存檔）
     */
    function buildTrialHeroFromEval(evalRes, label, bossId, difficulty, itemsDb) {
        var st = (evalRes && evalRes.stats) || {};
        var wInst = evalRes && evalRes.eq && evalRes.eq.wpn;
        var wDef = (wInst && itemsDb && itemsDb[wInst.id]) ? itemsDb[wInst.id] : null;
        var wpnKey = resolveSafeAnimWpnKey(wDef, st.cls || 'royal');
        return {
            trialMode: true,
            formalMode: false,
            label: String(label || '試穿配裝'),
            bossId: bossId || 'blackelder',
            difficulty: difficulty || 'practice',
            hero: {
                name: st.name || '試穿勇者',
                avatar: st.avatar || '王子',
                cls: st.cls || 'royal',
                mastery: '',
                wpnKey: wpnKey,
                morph: null,
                lv: st.lv || 55,
                mhp: st.mhp || 1280,
                mmp: st.mmp || 380,
                ac: st.ac != null ? st.ac : -50,
                dr: st.dr != null ? st.dr : 14,
                mr: st.mr != null ? st.mr : 55,
                meleeDmg: evalRes && evalRes.offense && evalRes.offense.isRanged ? (st.rangedDmg || 40) : (st.meleeDmg || 46),
                meleeHit: evalRes && evalRes.offense && evalRes.offense.isRanged ? (st.rangedHit || 56) : (st.meleeHit || 62),
                extraDmg: st.extraDmg != null ? st.extraDmg : 10,
                meleeCrit: evalRes && evalRes.offense && evalRes.offense.isRanged ? (st.rangedCrit || 14) : (st.meleeCrit || 16),
                int: st.int || 22,
                wpnDmgS: st.wpnDmgS || 20,
                wpnDmgL: st.wpnDmgL || 20,
                potions: 99,
                attackIntervalSec: st.attackIntervalSec || 0.48
            }
        };
    }

    return {
        ENHANCE_CAP: ENHANCE_CAP,
        SCROLL_SHOP_PRICE: SCROLL_SHOP_PRICE,
        SLOT_DEFS: SLOT_DEFS,
        enhanceCap: enhanceCap,
        isEnhanceableDef: isEnhanceableDef,
        enhanceStepRates: enhanceStepRates,
        blessGainDist: blessGainDist,
        simulateEnhancePlan: simulateEnhancePlan,
        cloneItemRef: cloneItemRef,
        calcEquipContribution: calcEquipContribution,
        snapshotActorBase: snapshotActorBase,
        evaluateLoadout: evaluateLoadout,
        compareLoadouts: compareLoadouts,
        resolveSafeAnimWpnKey: resolveSafeAnimWpnKey,
        buildTrialHeroFromEval: buildTrialHeroFromEval
    };
});
