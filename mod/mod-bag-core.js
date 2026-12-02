/**
 * mod/mod-bag-core.js — v1.8.0 (MOD-04) 超級背包倉庫、變體守恆檢核與能力值來源拆解核心
 *
 * - 無 DOM 依賴（UMD：Node 單元測試與瀏覽器共用）
 * - 嚴格對齊 js/01-drops-config.js itemSig / sanitizeState 夾強化規則（僅夾 wpn/arm/acc）
 * - 100% 唯讀評估清理清單與能力值來源，絕不就地竄改原陣列
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_BAG_CORE = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-bag-core] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var DEFAULT_CAP = Object.freeze({ wpn: 15, arm: 15, acc: 5 });

    function defaultEnhanceCap(def) {
        if (!def) return 10;
        if (def.maxEn) return Number(def.maxEn) || 10;
        return DEFAULT_CAP[def.type] || 10;
    }

    /**
     * 與核心 js/01 sanitizeState 完全對稱的強化值夾擠（僅夾 wpn / arm / acc，其餘物品不動）
     */
    function clampEnSymmetric(item, itemDef, enhanceCapFn) {
        if (!item) return 0;
        var raw = Number(item.en) || 0;
        if (!itemDef || (itemDef.type !== 'wpn' && itemDef.type !== 'arm' && itemDef.type !== 'acc')) {
            return raw;
        }
        var cap = typeof enhanceCapFn === 'function' ? enhanceCapFn(itemDef) : defaultEnhanceCap(itemDef);
        return Math.min(Math.max(-1, raw), cap);
    }

    /**
     * 對齊 js/01 itemSig 的變體唯一簽章（含祝福/詛咒/遠古/屬性/套裝/巨靈獨立鍵）
     */
    function canonicalItemSig(item, itemDef, opts) {
        if (!item) return '';
        var o = opts || {};
        var enVal = o.normalizeEn ? clampEnSymmetric(item, itemDef, o.enhanceCapFn) : (Number(item.en) || 0);
        var blessKey = item.bless === true ? 'B' : (item.bless ? 'C' : '0');
        var ancKey = item.anc === true ? 'A' : String(item.anc || '0');
        var ams = Math.max(1, Math.min(3, Math.floor(Number(item.attrMagicStar) || 1)));
        var amKey = item.attrMagic ? ('|' + item.attrMagic + (ams > 1 ? '@' + ams : '')) : '';
        var gwKey = item.gw ? ('|GW:' + String(item.uid || item.gw)) : '';
        return String(item.id || '') + '|' + enVal + '|' + blessKey + '|' + ancKey + '|' + (item.attr || '') + '|' + (item.seteff || '') + amKey + gwKey;
    }

    function isPlayerGear(def) {
        return !!def && (def.type === 'wpn' || def.type === 'arm' || def.type === 'acc')
            && def.slot !== 'petwpn' && def.slot !== 'petarm';
    }

    function matchCategory(item, def, cat) {
        if (!cat || cat === 'all') return true;
        if (cat === 'relic') return !!(def && (def.relic || (def.c && String(def.c).indexOf('c-relic') >= 0) || (typeof root.isRelic === 'function' && root.isRelic(def))));
        if (cat === 'remains') return !!(def && def.remains);
        if (cat === 'scroll') return !!(def && (def.type === 'scroll' || String(item.id || '').indexOf('scroll_') === 0));
        if (cat === 'etc') return !def || (!isPlayerGear(def) && def.type !== 'scroll' && String(item.id || '').indexOf('scroll_') !== 0);
        return !!(def && def.type === cat);
    }

    function matchQuality(item, def, q) {
        if (!q || q === 'all') return true;
        if (q === 'bless') return item.bless === true;
        if (q === 'cursed') return !!item.bless && item.bless !== true;
        if (q === 'anc') return !!item.anc;
        if (q === 'attr') return !!(item.attr || item.attrMagic || item.seteff);
        if (q === 'relic') return matchCategory(item, def, 'relic');
        if (q === 'remains') return matchCategory(item, def, 'remains');
        if (q === 'normal') return !item.bless && !item.anc && !item.attr && !item.attrMagic && !item.seteff && !(def && (def.relic || def.remains));
        return true;
    }

    function filterItems(items, criteria, deps) {
        var list = Array.isArray(items) ? items : [];
        var c = criteria || {};
        var d = deps || {};
        var dbItems = d.itemsDb || {};
        var checkWear = typeof d.checkCanEquip === 'function' ? d.checkCanEquip : null;
        var kw = String(c.search || '').trim().toLowerCase();
        var minEn = (c.minEn !== undefined && c.minEn !== null && c.minEn !== '') ? Number(c.minEn) : null;
        var maxEn = (c.maxEn !== undefined && c.maxEn !== null && c.maxEn !== '') ? Number(c.maxEn) : null;
        var minCount = (c.minCount !== undefined && c.minCount !== null) ? Number(c.minCount) : 1;

        var out = [];
        for (var i = 0; i < list.length; i++) {
            var it = list[i];
            if (!it) continue;
            var def = dbItems[it.id] || null;
            if ((Number(it.cnt) || 1) < minCount) continue;
            if (!matchCategory(it, def, c.category)) continue;
            if (!matchQuality(it, def, c.quality)) continue;
            var enVal = Number(it.en) || 0;
            if (minEn !== null && Number.isFinite(minEn) && enVal < minEn) continue;
            if (maxEn !== null && Number.isFinite(maxEn) && enVal > maxEn) continue;
            if (c.lockState === 'locked' && !it.lock) continue;
            if (c.lockState === 'unlocked' && it.lock) continue;
            if (c.wearableOnly && checkWear && isPlayerGear(def)) {
                try {
                    if (!checkWear({ id: it.id })) continue;
                } catch (e) {}
            }
            if (kw) {
                var hay = [
                    it.id || '',
                    def && def.n ? def.n : '',
                    it.attr || '',
                    it.seteff || '',
                    it.attrMagic || '',
                    enVal > 0 ? ('+' + enVal) : ''
                ].join(' ').toLowerCase();
                if (hay.indexOf(kw) < 0) continue;
            }
            out.push(it);
        }
        return out;
    }

    /**
     * 唯讀試跑清理評估：嚴格依優先順序保留，不改寫輸入陣列
     */
    function evaluateDisposition(inv, eq, rules, deps) {
        var list = Array.isArray(inv) ? inv : [];
        var r = Object.assign({
            targetTypes: ['wpn', 'arm', 'acc'],
            maxEn: 0,
            keepPerId: 1,
            protectBless: true,
            protectAnc: true,
            protectRelic: true,
            protectRemains: true,
            protectAttr: true,
            protectMinEn: 1,
            protectUncollected: true,
            manualKeepUids: []
        }, rules || {});

        var d = deps || {};
        var dbItems = d.itemsDb || {};
        var sellPriceFn = typeof d.getSellPrice === 'function'
            ? d.getSellPrice
            : function (it, def) { return Math.max(1, Math.floor(((def && def.p) || 10) * 0.5)); };
        var isCollectedFn = typeof d.isCollected === 'function' ? d.isCollected : null;

        var eqUids = new Set();
        if (eq && typeof eq === 'object') {
            var slots = Object.keys(eq);
            for (var si = 0; si < slots.length; si++) {
                var eqIt = eq[slots[si]];
                if (eqIt && eqIt.uid) eqUids.add(eqIt.uid);
            }
        }
        var manualSet = new Set(Array.isArray(r.manualKeepUids) ? r.manualKeepUids : []);
        var targetTypeSet = new Set(Array.isArray(r.targetTypes) ? r.targetTypes : []);

        var keep = [];
        var candidateById = new Map();
        var protectedCounts = {
            equipped: 0,
            lockedOrSpecial: 0,
            manual: 0,
            value: 0,
            keepCap: 0,
            defaultKeep: 0
        };

        for (var i = 0; i < list.length; i++) {
            var it = list[i];
            if (!it) continue;
            var def = dbItems[it.id] || null;
            var enVal = Number(it.en) || 0;

            if (it.uid && eqUids.has(it.uid)) {
                protectedCounts.equipped++;
                keep.push({ item: it, reason: 'PROTECT_EQUIPPED' });
                continue;
            }
            if (it.lock || it.gw || (def && def.noSell) || (def && (def.quest || def.trial))) {
                protectedCounts.lockedOrSpecial++;
                keep.push({ item: it, reason: 'PROTECT_LOCKED_OR_SPECIAL' });
                continue;
            }
            if (it.uid && manualSet.has(it.uid)) {
                protectedCounts.manual++;
                keep.push({ item: it, reason: 'PROTECT_MANUAL' });
                continue;
            }

            var isRel = !!(def && (def.relic || (def.c && String(def.c).indexOf('c-relic') >= 0)));
            var isRem = !!(def && def.remains);
            var isAttr = !!(it.attr || it.attrMagic || it.seteff);
            var isProtectedValue = (r.protectBless && it.bless === true)
                || (r.protectAnc && !!it.anc)
                || (r.protectRelic && isRel)
                || (r.protectRemains && isRem)
                || (r.protectAttr && isAttr)
                || (enVal >= (Number(r.protectMinEn) || 1))
                || (r.protectUncollected && isCollectedFn && def && isPlayerGear(def) && !isCollectedFn(it.id));

            if (isProtectedValue) {
                protectedCounts.value++;
                keep.push({ item: it, reason: 'PROTECT_VALUE' });
                continue;
            }

            if (!def || !targetTypeSet.has(def.type) || enVal > (Number(r.maxEn) || 0)) {
                protectedCounts.defaultKeep++;
                keep.push({ item: it, reason: 'KEEP_DEFAULT' });
                continue;
            }

            if (!candidateById.has(it.id)) candidateById.set(it.id, []);
            candidateById.get(it.id).push(it);
        }

        var dispose = [];
        var totalDisposeItems = 0;
        var estGold = 0;
        var keepCap = Math.max(0, Math.floor(Number(r.keepPerId) || 0));

        candidateById.forEach(function (groupItems) {
            groupItems.sort(function (a, b) { return (Number(b.en) || 0) - (Number(a.en) || 0); });
            var remKeep = keepCap;
            for (var gi = 0; gi < groupItems.length; gi++) {
                var item = groupItems[gi];
                var def = dbItems[item.id] || {};
                var cnt = Math.max(1, Math.floor(Number(item.cnt) || 1));
                var unitPrice = Math.max(0, Math.floor(Number(sellPriceFn(item, def)) || 0));

                if (remKeep >= cnt) {
                    remKeep -= cnt;
                    protectedCounts.keepCap++;
                    keep.push({ item: item, keepQty: cnt, reason: 'PROTECT_KEEP_CAP' });
                } else if (remKeep > 0) {
                    var sellQty = cnt - remKeep;
                    protectedCounts.keepCap++;
                    keep.push({ item: item, keepQty: remKeep, reason: 'PROTECT_KEEP_CAP_PARTIAL' });
                    dispose.push({ item: item, disposeQty: sellQty, unitPrice: unitPrice, totalPrice: sellQty * unitPrice });
                    totalDisposeItems += sellQty;
                    estGold += sellQty * unitPrice;
                    remKeep = 0;
                } else {
                    dispose.push({ item: item, disposeQty: cnt, unitPrice: unitPrice, totalPrice: cnt * unitPrice });
                    totalDisposeItems += cnt;
                    estGold += cnt * unitPrice;
                }
            }
        });

        return {
            keep: keep,
            dispose: dispose,
            summary: {
                totalDisposeStacks: dispose.length,
                totalDisposeItems: totalDisposeItems,
                estGold: estGold,
                protectedCounts: protectedCounts
            }
        };
    }

    /**
     * 搬移前後對稱守恆比對（兩側先套 clampEnSymmetric 再以 canonicalItemSig 加總數量）
     */
    function verifyTransferConservation(beforeInv, beforeWh, afterInv, afterWh, itemDb, enhanceCapFn) {
        var db = itemDb || {};
        function tally(arrA, arrB) {
            var map = new Map();
            var lists = [arrA || [], arrB || []];
            for (var li = 0; li < lists.length; li++) {
                var arr = lists[li];
                for (var i = 0; i < arr.length; i++) {
                    var it = arr[i];
                    if (!it || !it.id) continue;
                    var sig = canonicalItemSig(it, db[it.id], { normalizeEn: true, enhanceCapFn: enhanceCapFn });
                    var cnt = Math.max(1, Math.floor(Number(it.cnt) || 1));
                    map.set(sig, (map.get(sig) || 0) + cnt);
                }
            }
            return map;
        }
        var mBefore = tally(beforeInv, beforeWh);
        var mAfter = tally(afterInv, afterWh);
        var diffs = [];
        mBefore.forEach(function (v, k) {
            var av = mAfter.get(k) || 0;
            if (av !== v) diffs.push({ sig: k, before: v, after: av });
        });
        mAfter.forEach(function (v, k) {
            if (!mBefore.has(k)) diffs.push({ sig: k, before: 0, after: v });
        });
        return { ok: diffs.length === 0, diffs: diffs };
    }

    /**
     * 唯讀拆解玩家基礎／裝備／增益／其他屬性貢獻來源
     */
    function computeStatBreakdown(playerObj, dbObj) {
        if (!playerObj) return {};
        var p = playerObj;
        var d = p.d || {};
        var b = p.base || {};
        var a = p.alloc || {};
        var pn = p.panacea || {};
        var itemsDb = (dbObj && dbObj.items) || {};
        var skillsDb = (dbObj && dbObj.skills) || {};

        var trackedStats = ['str', 'dex', 'con', 'int', 'wis', 'cha', 'ac', 'mr', 'dr', 'er', 'meleeDmg', 'meleeHit', 'rangedDmg', 'rangedHit', 'magicDmg', 'magicHit'];
        var result = {};

        for (var ti = 0; ti < trackedStats.length; ti++) {
            var key = trackedStats[ti];
            var baseVal = 0;
            var equipVal = 0;
            var buffVal = 0;
            var topEquip = [];
            var topBuff = [];

            if (key === 'str' || key === 'dex' || key === 'con' || key === 'int' || key === 'wis' || key === 'cha') {
                baseVal = (Number(b[key]) || 0) + (Number(a[key]) || 0) + (Number(pn[key]) || 0);
            } else if (key === 'ac') {
                baseVal = 10;
            }

            if (p.eq && typeof p.eq === 'object') {
                var slots = Object.keys(p.eq);
                for (var si = 0; si < slots.length; si++) {
                    var eqItem = p.eq[slots[si]];
                    if (!eqItem || !eqItem.id) continue;
                    var def = itemsDb[eqItem.id];
                    if (!def) continue;
                    var delta = 0;
                    var en = Number(eqItem.en) || 0;
                    if (key === 'ac') {
                        if (def.type === 'arm') {
                            delta = -(Number(def.ac) || 0) - en;
                        } else if (def.ac) {
                            delta = -(Number(def.ac) || 0);
                        }
                    } else if (key === 'meleeDmg') {
                        var isRangedW = !!(def.type === 'wpn' && def.ranged);
                        delta = (!isRangedW ? (Number(def.dmgBonus) || 0) : 0) + (Number(def.meleeDmg) || 0) + (Number(def.extraDmg) || 0) + (def.type === 'wpn' ? Math.min(en, 20) : 0);
                    } else if (key === 'meleeHit') {
                        var isRangedH = !!(def.type === 'wpn' && def.ranged);
                        delta = (!isRangedH ? (Number(def.hit) || 0) : 0) + (Number(def.meleeHit) || 0) + (Number(def.extraHit) || 0) + (def.type === 'wpn' ? Math.min(en, 10) : 0);
                    } else if (key === 'rangedDmg') {
                        var isRangedWD = !!(def.type === 'wpn' && def.ranged);
                        delta = (isRangedWD ? (Number(def.dmgBonus) || 0) : 0) + (Number(def.rangedDmg) || 0) + (Number(def.extraDmg) || 0) + (def.type === 'wpn' ? Math.min(en, 20) : 0);
                    } else if (key === 'rangedHit') {
                        var isRangedWH = !!(def.type === 'wpn' && def.ranged);
                        delta = (isRangedWH ? (Number(def.hit) || 0) : 0) + (Number(def.rangedHit) || 0) + (Number(def.extraHit) || 0) + (def.type === 'wpn' ? Math.min(en, 10) : 0);
                    } else if (key === 'magicDmg') {
                        delta = (Number(def.mdmg) || 0) + (Number(def.magicDmg) || 0);
                    } else {
                        delta = Number(def[key]) || 0;
                    }
                    if (delta !== 0) {
                        equipVal += delta;
                        topEquip.push({ name: (en ? ('+' + en + ' ') : '') + (def.n || eqItem.id), val: delta });
                    }
                }
            }

            if (p.buffs && typeof p.buffs === 'object') {
                var bKeys = Object.keys(p.buffs);
                for (var bi = 0; bi < bKeys.length; bi++) {
                    var bk = bKeys[bi];
                    if (!(Number(p.buffs[bk]) > 0)) continue;
                    var sDef = skillsDb[bk];
                    var sd = sDef && sDef.d;
                    if (!sd) continue;
                    var bDelta = Number(sd[key]) || 0;
                    if (key === 'ac' && sd.ac) bDelta = -Math.abs(Number(sd.ac));
                    if (bDelta !== 0) {
                        buffVal += bDelta;
                        topBuff.push({ name: sDef.n || bk, val: bDelta });
                    }
                }
            }

            var totalVal = d[key] !== undefined ? (Number(d[key]) || 0) : (baseVal + equipVal + buffVal);
            var otherVal = totalVal - (baseVal + equipVal + buffVal);
            topEquip.sort(function (x, y) { return Math.abs(y.val) - Math.abs(x.val); });
            topBuff.sort(function (x, y) { return Math.abs(y.val) - Math.abs(x.val); });

            result[key] = {
                total: totalVal,
                base: baseVal,
                equip: equipVal,
                buff: buffVal,
                other: otherVal,
                topEquip: topEquip.slice(0, 6),
                topBuff: topBuff.slice(0, 4)
            };
        }

        return result;
    }

    return {
        clampEnSymmetric: clampEnSymmetric,
        canonicalItemSig: canonicalItemSig,
        filterItems: filterItems,
        evaluateDisposition: evaluateDisposition,
        verifyTransferConservation: verifyTransferConservation,
        computeStatBreakdown: computeStatBreakdown
    };
});
