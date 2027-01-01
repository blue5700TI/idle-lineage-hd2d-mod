/**
 * mod/mod-legion-prep.js — v5.8.0 分身軍團整備核心引擎
 *
 * - 獨立按需載入模組（UMD 雙寫 window.MOD_LEGION_PREP + module.exports），外層 try/catch 保護，0 DOM / 0 Emoji
 * - 嚴格唯讀掃描 16 存檔槽（5s TTL 快取），絕不跨槽直寫未載入存檔
 * - 跨角色裝備升級比對前統一先套強化上限（clampEnSymmetric），預設排除遺物、鎖定品、詛咒品、禁倉品與超強化裝
 * - 兩段式搬移（本尊送共用倉庫 → 切分身取出換穿）嚴格走原版 whTxnSnapshot / whTxnCommit 與 MOD_EQUIP_PRESETS 原子換裝，前後驗證物品件數 100% 守恆
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_LEGION_PREP = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-legion-prep] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOGGLE_ID = 'mod_legion_prep';
    var MAX_SLOTS = 16;
    var CACHE_TTL_MS = 5000;

    if (typeof window !== 'undefined' && root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
        try {
            root.AFK_TOGGLES.register({
                id: TOGGLE_ID,
                name: '分身軍團整備與跨角色配裝調度',
                desc: '於工作台總覽同帳號分身狀態、分析跨角色裝備升級建議並支援兩段式安全倉庫調度',
                group: '遊戲玩法',
                def: true
            });
        } catch (eReg) {}
    }

    var CLASS_LABELS = Object.freeze({
        royal: '王族',
        knight: '騎士',
        elf: '妖精',
        mage: '法師',
        dark: '黑暗妖精',
        dragon: '龍騎士',
        illusion: '幻術士',
        warrior: '戰士'
    });

    var GEAR_SLOTS = Object.freeze([
        'wpn', 'offwpn', 'shield', 'helm', 'tshirt', 'armor', 'cloak',
        'gloves', 'boots', 'shin', 'belt', 'amulet',
        'ring1', 'ring2', 'ring3', 'ring4', 'ear1', 'ear2', 'eye'
    ]);

    var SLOT_LABELS = Object.freeze({
        wpn: '武器', offwpn: '副手武器', shield: '盾牌／臂甲', helm: '頭盔', tshirt: '內衣',
        armor: '盔甲', cloak: '斗篷', gloves: '手套', boots: '長靴', shin: '脛甲',
        belt: '腰帶', amulet: '項鍊',
        ring1: '戒指 1', ring2: '戒指 2', ring3: '戒指 3', ring4: '戒指 4',
        ear1: '耳環 1', ear2: '耳環 2', eye: '眼飾'
    });

    var DEFAULT_CAP = Object.freeze({ wpn: 15, arm: 15, acc: 10 });

    var scanCache = { key: '', at: 0, data: null };

    function isEnabled(deps) {
        if (deps && typeof deps.isEnabled === 'function') return !!deps.isEnabled();
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    var altBaselineCache = { key: '', at: 0, list: null };
    function invalidateCache() {
        scanCache.key = '';
        scanCache.at = 0;
        scanCache.data = null;
        altBaselineCache.key = '';
        altBaselineCache.at = 0;
        altBaselineCache.list = null;
    }

    function getDbItems(deps) {
        if (deps && deps.dbItems) return deps.dbItems;
        if (typeof DB !== 'undefined' && DB && DB.items) return DB.items;
        return (root && root.DB && root.DB.items) || {};
    }

    function getWhNoStore(deps) {
        if (deps && Array.isArray(deps.whNoStore)) return deps.whNoStore;
        if (typeof WH_NO_STORE !== 'undefined' && Array.isArray(WH_NO_STORE)) return WH_NO_STORE;
        return (root && Array.isArray(root.WH_NO_STORE)) ? root.WH_NO_STORE : [];
    }

    function getWhMax(deps) {
        if (deps && Number.isFinite(Number(deps.whMax))) return Number(deps.whMax);
        if (typeof WH_MAX !== 'undefined' && Number.isFinite(Number(WH_MAX))) return Number(WH_MAX);
        return (root && Number.isFinite(Number(root.WH_MAX))) ? Number(root.WH_MAX) : 400;
    }

    function getEnhanceCapFn(deps) {
        if (deps && typeof deps.enhanceCap === 'function') return deps.enhanceCap;
        if (typeof enhanceCap === 'function') return enhanceCap;
        if (root && typeof root.enhanceCap === 'function') return root.enhanceCap;
        return function (def) {
            if (!def) return 10;
            if (def.maxEn) return Number(def.maxEn) || 10;
            return DEFAULT_CAP[def.type] || 10;
        };
    }

    function getLivePlayer(deps) {
        if (deps && deps.player !== undefined) return deps.player;
        try { if (typeof player !== 'undefined' && player && player.cls) return player; } catch (e) {}
        return (root && root.player && root.player.cls) ? root.player : null;
    }

    function getCurrentSlot(deps) {
        if (deps && deps.currentSlot != null) return Number(deps.currentSlot);
        try { if (typeof currentSlot !== 'undefined' && currentSlot != null) return Number(currentSlot); } catch (e) {}
        return (root && root.currentSlot != null) ? Number(root.currentSlot) : null;
    }

    function getCurrentMapId(deps) {
        if (deps && deps.currentMap != null) return String(deps.currentMap);
        try { if (typeof mapState !== 'undefined' && mapState && mapState.current) return String(mapState.current); } catch (e) {}
        return (root && root.mapState && root.mapState.current) ? String(root.mapState.current) : '';
    }

    function isSandboxActiveNow(deps) {
        if (deps && typeof deps.isSandboxActive === 'function') {
            try { return !!deps.isSandboxActive(); } catch (e0) {}
        }
        try {
            if (root && root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function') {
                return !!root.MOD_SANDBOX_RULES.isActive();
            }
        } catch (e1) {}
        return false;
    }

    function checkWriterGate(deps) {
        if (isSandboxActiveNow(deps)) return { ok: false, reason: 'sandbox_readonly' };
        if (deps && typeof deps.canWriteNow === 'function') {
            var r0 = deps.canWriteNow();
            return (r0 && r0.ok) ? { ok: true } : { ok: false, reason: (r0 && r0.reason) || 'read_only_tab' };
        }
        var rt = (deps && deps.runtime) || (root && (root.MOD_RUNTIME || root.MOD_WRITER_LOCK)) || null;
        if (rt && typeof rt.canWriteNow === 'function') {
            var r1 = rt.canWriteNow();
            if (!r1 || !r1.ok) return { ok: false, reason: (r1 && r1.reason) || 'read_only_tab' };
        }
        return { ok: true };
    }

    function resolveMapName(mapId, deps) {
        if (!mapId) return '未知區域';
        if (deps && typeof deps.mapDisplayName === 'function') {
            var n0 = deps.mapDisplayName(mapId);
            if (n0) return n0;
        }
        if (typeof mapDisplayName === 'function') {
            var n1 = mapDisplayName(mapId);
            if (n1) return n1;
        }
        if (root && typeof root.mapDisplayName === 'function') {
            var n2 = root.mapDisplayName(mapId);
            if (n2) return n2;
        }
        return String(mapId);
    }

    function readRawSlotPayload(slot, deps) {
        if (deps && typeof deps.readSlot === 'function') {
            return deps.readSlot(slot);
        }
        var raw = null;
        try {
            if (typeof _lzGet === 'function') raw = _lzGet('lineage_idle_save_' + slot);
            else if (root && typeof root._lzGet === 'function') raw = root._lzGet('lineage_idle_save_' + slot);
            else if (typeof localStorage !== 'undefined') raw = localStorage.getItem('lineage_idle_save_' + slot);
        } catch (e0) { return null; }
        if (!raw || typeof raw !== 'string') return null;
        try {
            var unwrapped = raw;
            if (typeof _saveUnwrap === 'function') {
                var u = _saveUnwrap(raw);
                unwrapped = (u && u.payload != null) ? u.payload : raw;
            } else if (root && typeof root._saveUnwrap === 'function') {
                var u2 = root._saveUnwrap(raw);
                unwrapped = (u2 && u2.payload != null) ? u2.payload : raw;
            }
            var parsed = JSON.parse(unwrapped);
            if (!parsed || !parsed.p || !parsed.p.cls) return null;
            return parsed;
        } catch (e1) {
            return null;
        }
    }

    function readMercRegistry(classicMode, deps) {
        if (deps && deps.mercRegistry) return deps.mercRegistry;
        var key = 'fb5_mercenary_employment_v1_' + (classicMode ? 'classic' : 'normal');
        try {
            var raw = null;
            if (typeof _lsGet === 'function') raw = _lsGet(key);
            else if (typeof localStorage !== 'undefined') raw = localStorage.getItem(key);
            if (!raw) return {};
            var obj = JSON.parse(raw);
            return (obj && typeof obj === 'object') ? obj : {};
        } catch (e) {
            return {};
        }
    }

    function isRelicItem(item, def) {
        if (!item && !def) return false;
        if (item && (item.relic || item.isRelic)) return true;
        if (def && (def.relic || def.isRelic || def.rare === 'relic' || def.tier === 'relic')) return true;
        return false;
    }

    function isPlayerGearDef(def) {
        return !!(def && (def.type === 'wpn' || def.type === 'arm' || def.type === 'acc')
            && def.slot !== 'petwpn' && def.slot !== 'petarm' && !def.isArrow);
    }

    function clampEnVal(item, def, capFn) {
        var bagCore = (root && root.MOD_BAG_CORE) || null;
        if (bagCore && typeof bagCore.clampEnSymmetric === 'function') {
            return bagCore.clampEnSymmetric(item, def, capFn);
        }
        var raw = Number(item && item.en) || 0;
        if (!def || !isPlayerGearDef(def)) return raw;
        var cap = typeof capFn === 'function' ? capFn(def) : (def.maxEn || DEFAULT_CAP[def.type] || 10);
        return Math.min(Math.max(-1, raw), cap);
    }

    function isOverEnhanceCap(item, def, capFn) {
        if (!item || !def || !isPlayerGearDef(def)) return false;
        var raw = Number(item.en) || 0;
        var cap = typeof capFn === 'function' ? capFn(def) : (def.maxEn || DEFAULT_CAP[def.type] || 10);
        return raw > cap;
    }

    function scoreGearItem(item, def, capFn, targetCls) {
        if (!item || !def || !isPlayerGearDef(def)) return -999999;
        var clamped = Object.assign({}, item, { en: clampEnVal(item, def, capFn) });
        var baseScore = 0;
        var ep = (root && root.MOD_EQUIP_PRESETS) || null;
        if (ep && typeof ep.scoreItemForFocus === 'function') {
            baseScore = ep.scoreItemForFocus(clamped, def, 'farm');
        } else {
            var en = Number(clamped.en) || 0;
            var acBonus = Math.abs(Number(def.ac) || 0) + (def.type === 'arm' ? Math.max(0, en) : 0);
            var mrVal = (Number(def.mr) || 0) + (def.mrPerEn ? Math.max(0, en) * Number(def.mrPerEn) : 0);
            var dmgScore = (Number(def.dmgS) || 0) + (Number(def.dmgL) || 0) + (Number(def.hit) || 0) * 1.4
                + ((Number(def.dmg) || 0) + (Number(def.dmgBonus) || 0)) * 2.5 + (Number(def.sp) || 0) * 6 + Math.max(0, en) * 2.2
                + (clamped.bless === true ? 4 : 0) + (clamped.anc ? 6 : 0);
            baseScore = dmgScore * 4 + acBonus * 2.5 + mrVal * 0.8;
        }
        // P2-3：法系職業（法師／幻術士）計入魔力、智力、精神與回魔權重，避免把瑪那水晶球／幻術士法書換成普通盾牌
        if (targetCls === 'mage' || targetCls === 'illusion') {
            var magicBonus = (Number(def.int) || 0) * 18
                + (Number(def.wis) || 0) * 12
                + (Number(def.sp) || 0) * 20
                + (Number(def.mmp) || 0) * 0.35
                + (Number(def.mpR) || 0) * 8;
            baseScore += magicBonus;
        }
        return baseScore;
    }

    function isClassCasterOffhand(def) {
        if (!def || def.slot !== 'shield') return false;
        var hasMagicStat = (Number(def.int) || 0) > 0 || (Number(def.sp) || 0) > 0 || (Number(def.mmp) || 0) >= 30 || (Number(def.mpR) || 0) > 0;
        if (!hasMagicStat) return false;
        var req = def.req;
        if (typeof req === 'string') return req === 'mage' || req === 'illusion';
        if (Array.isArray(req)) return req.length > 0 && req.every(function (c) { return c === 'mage' || c === 'illusion'; });
        return false;
    }

    function fallbackReqAllowsClass(def, cls) {
        if (!def || !cls) return false;
        var req = def.req;
        if (!req || req === 'all' || req === '全職業') return true;
        if (Array.isArray(req)) return req.indexOf(cls) >= 0 || req.indexOf('all') >= 0;
        if (typeof req === 'string') {
            var parts = req.split(',');
            for (var i = 0; i < parts.length; i++) {
                var tok = parts[i].trim();
                if (tok === cls || tok === 'all') return true;
            }
            return false;
        }
        return true;
    }

    function canClassWearItem(item, def, targetPlayer, deps) {
        if (!item || !def || !isPlayerGearDef(def) || !targetPlayer || !targetPlayer.cls) return false;
        var cls = targetPlayer.cls;
        var equipId = item.id;
        // 性別頭像限定（對齊 js/08-items-equip.js）
        if (def.reqAvatar) {
            if (def.strictAvatar && targetPlayer.avatar !== def.reqAvatar) return false;
            if (!def.strictAvatar && targetPlayer.avatar && targetPlayer.avatar !== def.reqAvatar) return false;
        }
        if (def.reqLv && (Number(targetPlayer.lv) || 1) < Number(def.reqLv)) return false;
        if (deps && typeof deps.canClassWear === 'function') {
            try { return !!deps.canClassWear(item, def, targetPlayer); } catch (e0) { return false; }
        }
        if (!isRelicItem(item, def)) {
            try {
                if (cls === 'dark' && typeof darkEquipOk === 'function') return !!darkEquipOk(def, equipId);
                if (cls === 'illusion' && typeof illusionEquipOk === 'function') return !!illusionEquipOk(def, equipId);
                if (cls === 'dragon' && typeof dragonEquipOk === 'function') return !!dragonEquipOk(def, equipId);
                if (cls === 'warrior' && typeof warriorEquipOk === 'function') return !!warriorEquipOk(def, equipId);
                if (cls === 'royal' && typeof royalEquipOk === 'function') return !!royalEquipOk(def, equipId);
            } catch (e1) {}
        }
        if (typeof reqAllowsClass === 'function') {
            try { return !!reqAllowsClass(def, cls); } catch (e2) {}
        }
        if (def.cls && Array.isArray(def.cls) && def.cls.length > 0 && def.cls.indexOf(cls) < 0) return false;
        return fallbackReqAllowsClass(def, cls);
    }

    // P1-1：精確對齊原版 js/03-combat-core.js effTwoHanded / isTwoHandedWpn（讀取目標分身而非全域目前角色）
    function isTwoHandedDef(def, itemId, targetPlayer) {
        if (!def || def.type !== 'wpn') return false;
        var isBase2H = !!(def.w2h || def.isBow) && !def.oneHand;
        if (!isBase2H) return false;
        if (targetPlayer && targetPlayer.cls === 'warrior') {
            var hasGiantAxe = targetPlayer.mastery === 'k_giantaxe'
                || (Array.isArray(targetPlayer.masteries) && targetPlayer.masteries.indexOf('k_giantaxe') >= 0);
            if (hasGiantAxe) {
                var tags = [];
                try {
                    if (typeof getWeaponTags === 'function') tags = getWeaponTags(itemId) || [];
                    else if (root && typeof root.getWeaponTags === 'function') tags = root.getWeaponTags(itemId) || [];
                } catch (eTag) {}
                if (tags.indexOf('雙手鈍器') >= 0) return false;
            }
        }
        return true;
    }

    function getUnlockedSlots(targetPlayer) {
        var lv = Number(targetPlayer && targetPlayer.lv) || 1;
        var out = [];
        for (var i = 0; i < GEAR_SLOTS.length; i++) {
            var sl = GEAR_SLOTS[i];
            if (sl === 'ring3' && lv < 76) continue;
            if (sl === 'ring4' && lv < 81) continue;
            if (sl === 'ear2' && lv < 59) continue;
            out.push(sl);
        }
        return out;
    }

    function formatItemLabel(item, def) {
        if (!item) return '（空）';
        var base = (def && def.n) || item.id || '未知裝備';
        var en = Number(item.en) || 0;
        var prefix = item.bless === true ? '祝福的 ' : (item.bless === 'cursed' ? '詛咒的 ' : '');
        return (en !== 0 ? ((en > 0 ? '+' : '') + en + ' ') : '') + prefix + base;
    }

    function countPlusZeroNonRelics(eq, dbItems) {
        var n = 0;
        if (!eq || typeof eq !== 'object') return 0;
        for (var i = 0; i < GEAR_SLOTS.length; i++) {
            var sl = GEAR_SLOTS[i];
            if (sl === 'offwpn') continue;
            var it = eq[sl];
            if (!it) continue;
            var def = dbItems[it.id];
            if (!def || !isPlayerGearDef(def)) continue;
            if (isRelicItem(it, def)) continue;
            if ((Number(it.en) || 0) <= 0) n++;
        }
        return n;
    }

    function itemQty(it) {
        if (!it) return 0;
        var n = Number(it.cnt);
        return (Number.isFinite(n) && n > 0) ? Math.floor(n) : 1;
    }

    function canonicalSig(item, def, capFn) {
        var bagCore = (root && root.MOD_BAG_CORE) || null;
        if (bagCore && typeof bagCore.canonicalItemSig === 'function') {
            return bagCore.canonicalItemSig(item, def, { normalizeEn: true, enhanceCapFn: capFn });
        }
        var enVal = clampEnVal(item, def, capFn);
        var blessKey = item.bless === true ? 'B' : (item.bless ? 'C' : '0');
        var ancKey = item.anc === true ? 'A' : String(item.anc || '0');
        var gwKey = item.gw ? ('|GW:' + String(item.uid || item.gw)) : '';
        return String(item.id || '') + '|' + enVal + '|' + blessKey + '|' + ancKey + '|' + (item.attr || '') + '|' + (item.seteff || '') + gwKey;
    }

    /**
     * 掃描全帳號同模式分身軍團總覽（嚴格純唯讀＋5 秒快取）
     */
    function scanLegionOverview(opts) {
        opts = opts || {};
        if (!isEnabled(opts)) return { ok: false, reason: 'disabled', roles: [] };
        var liveP = getLivePlayer(opts);
        var curSlot = getCurrentSlot(opts);
        var curClassic = opts.classicMode != null ? !!opts.classicMode : !!(liveP && liveP.classicMode);
        var nowMs = Number(opts.nowMs != null ? opts.nowMs : Date.now()) || Date.now();
        var cacheKey = String(curSlot) + '|' + (curClassic ? 'C' : 'N') + '|' + (liveP ? liveP.name : '');

        if (!opts.force && !opts.readSlot && scanCache.data && scanCache.key === cacheKey && (nowMs - scanCache.at) < CACHE_TTL_MS) {
            return scanCache.data;
        }

        var dbItems = getDbItems(opts);
        var mercReg = readMercRegistry(curClassic, opts);
        var shellApi = opts.shellApi || (root && root.MOD_SHELL_INTEGRATE) || null;
        var roles = [];

        for (var s = 1; s <= MAX_SLOTS; s++) {
            var isCur = (curSlot === s && liveP && liveP.cls);
            var payload = isCur ? { p: liveP, ms: { current: getCurrentMapId(opts) } } : readRawSlotPayload(s, opts);
            if (!payload || !payload.p || !payload.p.cls) continue;
            var rp = payload.p;
            if (!!rp.classicMode !== curClassic) continue;

            var mapId = (payload.ms && payload.ms.current) ? String(payload.ms.current) : '';
            var inTown = !mapId || mapId.indexOf('town_') === 0;
            var invArr = Array.isArray(rp.inv) ? rp.inv : [];
            var invSlots = invArr.length;
            var gearInInv = 0;
            for (var ii = 0; ii < invArr.length; ii++) {
                var iv = invArr[ii];
                if (iv && isPlayerGearDef(dbItems[iv.id])) gearInInv++;
            }
            var plusZeroCount = countPlusZeroNonRelics(rp.eq, dbItems);

            // 查詢是否正受僱為他角傭兵（與離線雷達共用 findEmployerForSlot，完整支援原版陣列與分桶）
            var hiredBy = findEmployerForSlot(mercReg, s);

            // 唯讀查詢 2D 殿堂可打王數與王蹤情報（絕不觸發寫入）
            var bossReady = 0;
            var bossTotal = 10;
            var intelCount = 0;
            if (shellApi && typeof shellApi.computeBossHallBridgeSummary === 'function') {
                try {
                    var bSum = shellApi.computeBossHallBridgeSummary({ player: rp, currentSlot: s, nowMs: nowMs });
                    if (bSum && bSum.hasPlayer) {
                        bossReady = bSum.readyBossCount || 0;
                        bossTotal = bSum.totalBossCount || 10;
                        intelCount = bSum.totalIntel || 0;
                    }
                } catch (eBs) {}
            } else if (rp.modBossIntel && typeof rp.modBossIntel === 'object') {
                Object.keys(rp.modBossIntel).forEach(function (bk) {
                    intelCount += Math.max(0, Math.floor(Number(rp.modBossIntel[bk]) || 0));
                });
            }

            // 每列最多一條明確動作建議（按影響力排序）
            var advice = { kind: 'ok', text: '穩定掛機中' };
            if (hiredBy) {
                advice = { kind: 'merc', text: '正擔任 ' + hiredBy + ' 傭兵，暫停獨立練功' };
            } else if (inTown) {
                advice = { kind: 'town', text: '停在村莊，目前無離線收益' };
            } else if (intelCount > 0) {
                advice = { kind: 'boss', text: '持有 ' + intelCount + ' 份王蹤情報，可免冷卻討伐' };
            } else if (plusZeroCount >= 3) {
                advice = { kind: 'gear', text: '身上有 ' + plusZeroCount + ' 件 +0 裝備待升級' };
            } else if (invSlots >= 400) {
                advice = { kind: 'bag', text: '背包達 ' + invSlots + ' 格，建議清倉整理' };
            }

            roles.push({
                slot: s,
                isCurrent: !!isCur,
                name: String(rp.name || (CLASS_LABELS[rp.cls] || rp.cls)),
                cls: String(rp.cls),
                clsLabel: CLASS_LABELS[rp.cls] || rp.cls,
                lv: Math.floor(Number(rp.lv) || 1),
                gold: Math.floor(Number(rp.gold) || 0),
                mapId: mapId,
                mapName: resolveMapName(mapId, opts),
                inTown: inTown,
                invSlots: invSlots,
                gearInInv: gearInInv,
                plusZeroCount: plusZeroCount,
                hiredBy: hiredBy,
                bossReady: bossReady,
                bossTotal: bossTotal,
                intelCount: intelCount,
                advice: advice,
                _playerSnap: rp
            });
        }

        var result = {
            ok: true,
            classicMode: curClassic,
            currentSlot: curSlot,
            roles: roles,
            scannedAt: nowMs
        };
        if (!opts.readSlot) {
            scanCache.key = cacheKey;
            scanCache.at = nowMs;
            scanCache.data = result;
        }
        return result;
    }

    /**
     * 計算指定分身的跨角色裝備升級建議（純唯讀：掃描共用倉庫 ＋ 目前載入角色背包）
     * 預設嚴格跳過：鎖定品、遺物、詛咒品、不可進倉品、超過強化上限之裝備；
     * 比對前統一先套強化上限 clampEnSymmetric 杜絕假紅升級。
     */
    function computeCrossRoleUpgrades(targetSlot, opts) {
        opts = opts || {};
        if (!isEnabled(opts)) return { ok: false, reason: 'disabled', upgrades: [] };
        var slotNum = Number(targetSlot);
        if (!Number.isFinite(slotNum) || slotNum < 1 || slotNum > MAX_SLOTS) {
            return { ok: false, reason: 'invalid_slot', upgrades: [] };
        }

        var dbItems = getDbItems(opts);
        var capFn = getEnhanceCapFn(opts);
        var whNoStore = getWhNoStore(opts);
        var liveP = getLivePlayer(opts);
        var curSlot = getCurrentSlot(opts);
        var isTargetCurrent = (curSlot === slotNum && liveP && liveP.cls);

        var targetP = opts.targetPlayer || null;
        if (!targetP) {
            if (isTargetCurrent) targetP = liveP;
            else {
                var rawT = readRawSlotPayload(slotNum, opts);
                targetP = rawT ? rawT.p : null;
            }
        }
        if (!targetP || !targetP.cls) {
            return { ok: false, reason: 'target_not_found', upgrades: [] };
        }

        var wh = opts.warehouse || null;
        if (!wh) {
            try {
                if (typeof loadWarehouse === 'function') wh = loadWarehouse();
                else if (root && typeof root.loadWarehouse === 'function') wh = root.loadWarehouse();
            } catch (eWh) { wh = null; }
        }
        var whItems = (wh && Array.isArray(wh.items)) ? wh.items : [];
        var curInv = (!isTargetCurrent && liveP && Array.isArray(liveP.inv)) ? liveP.inv : [];
        if (opts.currentInv && Array.isArray(opts.currentInv)) curInv = opts.currentInv;

        var eq = targetP.eq || {};
        var unlocked = getUnlockedSlots(targetP);
        var pool = [];
        var skippedProtected = { locked: 0, relic: 0, overCap: 0, noStore: 0, cursed: 0 };

        function collectPool(list, sourceKind, sourceLabel, checkMovable) {
            for (var i = 0; i < list.length; i++) {
                var it = list[i];
                if (!it || !it.id) continue;
                var def = dbItems[it.id];
                if (!isPlayerGearDef(def)) continue;
                if (it.lock) { skippedProtected.locked++; continue; }
                if (it.bless === 'cursed') { skippedProtected.cursed++; continue; }
                if (!opts.includeRelics && isRelicItem(it, def)) { skippedProtected.relic++; continue; }
                if (checkMovable && whNoStore.indexOf(it.id) >= 0) { skippedProtected.noStore++; continue; }
                if (!opts.includeOverCap && isOverEnhanceCap(it, def, capFn)) { skippedProtected.overCap++; continue; }
                if (!canClassWearItem(it, def, targetP, opts)) continue;

                var clampedEn = clampEnVal(it, def, capFn);
                var sc = scoreGearItem(it, def, capFn, targetP.cls);
                pool.push({
                    item: it,
                    def: def,
                    source: sourceKind,
                    sourceLabel: sourceLabel,
                    qty: itemQty(it),
                    clampedEn: clampedEn,
                    score: sc,
                    sig: canonicalSig(it, def, capFn)
                });
            }
        }

        // 先收共用倉庫（步驟最少，優先於需搬運的本尊背包）
        collectPool(whItems, 'warehouse', '共用倉庫', false);
        if (!isTargetCurrent && curInv.length > 0) {
            collectPool(curInv, 'current_inv', '本尊背包', true);
        }

        // 統計目標分身目前各槽分數與既有限制
        var curWpn = eq.wpn || null;
        var chosenWpnDef = curWpn ? dbItems[curWpn.id] : null;
        var usedUniqueIds = {};
        var usedEarNames = {};
        var ringIdCounts = {};
        for (var ui = 0; ui < unlocked.length; ui++) {
            var usl = unlocked[ui];
            var ueq = eq[usl];
            if (!ueq) continue;
            var udef = dbItems[ueq.id];
            if (!udef) continue;
            if (udef.unique) usedUniqueIds[ueq.id] = usl;
            if (usl === 'ear1' || usl === 'ear2') usedEarNames[udef.n] = usl;
            if (usl.indexOf('ring') === 0) ringIdCounts[ueq.id] = (ringIdCounts[ueq.id] || 0) + 1;
        }

        var upgrades = [];
        for (var si = 0; si < unlocked.length; si++) {
            var slot = unlocked[si];
            if (slot === 'offwpn') continue; // 戰士副手雙斧不自動替換
            var curIt = eq[slot] || null;
            if (curIt && curIt.bless === 'cursed') continue;
            var curDef = curIt ? dbItems[curIt.id] : null;
            if (curIt && !opts.includeRelics && isRelicItem(curIt, curDef)) continue;
            var curScore = (curIt && curDef) ? scoreGearItem(curIt, curDef, capFn, targetP.cls) : -1;
            var curClampedEn = (curIt && curDef) ? clampEnVal(curIt, curDef, capFn) : 0;

            var wpnIs2H = !!(chosenWpnDef && isTwoHandedDef(chosenWpnDef, curWpn ? curWpn.id : '', targetP));
            var curIsCasterOffhand = !!(slot === 'shield' && curDef && (targetP.cls === 'mage' || targetP.cls === 'illusion') && isClassCasterOffhand(curDef));
            var cands = pool.filter(function (c) {
                if (c.qty <= 0 || !c.def) return false;
                if (slot === 'wpn') return c.def.type === 'wpn' && !c.def.isArrow;
                if (slot === 'shield') {
                    if (c.def.slot !== 'shield') return false;
                    if (wpnIs2H && !c.def.armguard) return false;
                    if (curIsCasterOffhand && !isClassCasterOffhand(c.def)) return false;
                    return true;
                }
                if (slot.indexOf('ring') === 0) return c.def.slot === 'ring';
                if (slot.indexOf('ear') === 0) return c.def.slot === 'ear';
                return c.def.slot === slot;
            }).sort(function (a, b) {
                var diff = b.score - a.score;
                if (Math.abs(diff) > 1e-6) return diff;
                // 同分時優先選擇已在共用倉庫者（少一次搬運）
                return (a.source === 'warehouse' ? 0 : 1) - (b.source === 'warehouse' ? 0 : 1);
            });

            var picked = null;
            for (var ci = 0; ci < cands.length; ci++) {
                var cand = cands[ci];
                // 嚴格門檻：至少高於現穿分數 +4（避免同級無意義小換）
                if (curIt && (cand.score - curScore) < 4) break;
                if (cand.def.unique && usedUniqueIds[cand.item.id] && usedUniqueIds[cand.item.id] !== slot) continue;
                if ((slot === 'ear1' || slot === 'ear2') && usedEarNames[cand.def.n] && usedEarNames[cand.def.n] !== slot) continue;
                if (slot.indexOf('ring') === 0) {
                    var existCnt = ringIdCounts[cand.item.id] || 0;
                    var selfSame = (curIt && curIt.id === cand.item.id) ? 1 : 0;
                    if ((existCnt - selfSame) >= 2) continue;
                }
                picked = cand;
                break;
            }
            if (!picked) continue;

            picked.qty -= 1;
            if (curDef && curDef.unique && usedUniqueIds[curIt.id] === slot) delete usedUniqueIds[curIt.id];
            if (picked.def.unique) usedUniqueIds[picked.item.id] = slot;
            if ((slot === 'ear1' || slot === 'ear2') && curDef && usedEarNames[curDef.n] === slot) delete usedEarNames[curDef.n];
            if (slot === 'ear1' || slot === 'ear2') usedEarNames[picked.def.n] = slot;
            if (slot.indexOf('ring') === 0) {
                if (curIt) ringIdCounts[curIt.id] = Math.max(0, (ringIdCounts[curIt.id] || 0) - 1);
                ringIdCounts[picked.item.id] = (ringIdCounts[picked.item.id] || 0) + 1;
            }
            if (slot === 'wpn') {
                chosenWpnDef = picked.def;
                curWpn = picked.item;
            }

            var diffScore = Math.round(picked.score - Math.max(0, curScore));
            upgrades.push({
                slot: slot,
                slotLabel: SLOT_LABELS[slot] || slot,
                fromName: curIt ? formatItemLabel(Object.assign({}, curIt, { en: curClampedEn }), curDef) : '（空位）',
                toName: formatItemLabel(Object.assign({}, picked.item, { en: picked.clampedEn }), picked.def),
                fromEn: curClampedEn,
                toEn: picked.clampedEn,
                scoreDiff: diffScore,
                source: picked.source,
                sourceLabel: picked.sourceLabel,
                itemUid: picked.item.uid,
                itemId: String(picked.item.id),
                sig: picked.sig
            });
        }

        var fromWarehouse = upgrades.filter(function (u) { return u.source === 'warehouse'; });
        var fromCurrentInv = upgrades.filter(function (u) { return u.source === 'current_inv'; });

        return {
            ok: true,
            targetSlot: slotNum,
            targetName: String(targetP.name || (CLASS_LABELS[targetP.cls] || targetP.cls)),
            targetCls: String(targetP.cls),
            targetClsLabel: CLASS_LABELS[targetP.cls] || targetP.cls,
            targetLv: Math.floor(Number(targetP.lv) || 1),
            isTargetCurrent: !!isTargetCurrent,
            upgrades: upgrades,
            fromWarehouse: fromWarehouse,
            fromCurrentInv: fromCurrentInv,
            skippedProtected: skippedProtected
        };
    }

    function deepClone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function verifyConservation(beforeInv, beforeWh, afterInv, afterWh, dbItems, capFn) {
        var bagCore = (root && root.MOD_BAG_CORE) || null;
        if (bagCore && typeof bagCore.verifyTransferConservation === 'function') {
            return bagCore.verifyTransferConservation(beforeInv, beforeWh, afterInv, afterWh, dbItems, capFn);
        }
        var sum = function (arr) {
            var c = 0;
            for (var i = 0; i < (arr || []).length; i++) if (arr[i]) c += itemQty(arr[i]);
            return c;
        };
        var ok = (sum(beforeInv) + sum(beforeWh)) === (sum(afterInv) + sum(afterWh));
        return { ok: ok, diffs: ok ? [] : ['count_mismatch'] };
    }

    function ensureInTownSafeZone(deps) {
        var curMap = getCurrentMapId(deps);
        if (!curMap || curMap.indexOf('town_') !== 0) {
            return { ok: false, reason: 'not_in_town' };
        }
        return { ok: true };
    }

    /**
     * 兩段式階段 A：由目前載入角色背包安全送入共用倉庫（走原版 whTxnSnapshot / whTxnCommit 並驗證對稱件數守恆）
     */
    function depositItemsToWarehouse(itemUids, deps) {
        deps = deps || {};
        if (!isEnabled(deps)) return { ok: false, reason: 'disabled' };
        var wg = checkWriterGate(deps);
        if (!wg.ok) return wg;
        var tz = ensureInTownSafeZone(deps);
        if (!tz.ok) return tz;

        var p = getLivePlayer(deps);
        if (!p || !p.cls) return { ok: false, reason: 'no_loaded_character' };
        if (p.dead) return { ok: false, reason: 'player_dead' };
        if (!Array.isArray(itemUids) || !itemUids.length) return { ok: false, reason: 'empty_selection' };

        var loadWh = deps.loadWarehouse || (typeof loadWarehouse === 'function' ? loadWarehouse : (root && root.loadWarehouse));
        var snapFn = deps.whTxnSnapshot || (typeof whTxnSnapshot === 'function' ? whTxnSnapshot : (root && root.whTxnSnapshot));
        var commitFn = deps.whTxnCommit || (typeof whTxnCommit === 'function' ? whTxnCommit : (root && root.whTxnCommit));
        var clearJunk = deps.whClearJunkState || (typeof _whClearJunkState === 'function' ? _whClearJunkState : function (x) { return x; });
        var mkUid = deps.uid || (typeof uid === 'function' ? uid : function () { return 'lg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7); });
        if (typeof loadWh !== 'function' || typeof snapFn !== 'function' || typeof commitFn !== 'function') {
            return { ok: false, reason: 'warehouse_api_missing' };
        }

        var dbItems = getDbItems(deps);
        var capFn = getEnhanceCapFn(deps);
        var whNoStore = getWhNoStore(deps);
        var whMax = getWhMax(deps);

        var w = loadWh();
        if (!w || !Array.isArray(w.items)) return { ok: false, reason: 'warehouse_unreadable' };

        var beforeInv = deepClone(p.inv || []);
        var beforeWh = deepClone(w.items || []);
        var txn = snapFn();
        var moved = [];
        var skipped = [];

        // 允許同一堆疊 uid 出現多次（例如雙戒同疊各取 1 顆），依序拆件送入共用倉庫
        for (var i = 0; i < itemUids.length; i++) {
            var targetUid = itemUids[i];
            if (targetUid == null) continue;

            var idx = (p.inv || []).findIndex(function (x) { return x && x.uid === targetUid; });
            if (idx < 0) { skipped.push({ uid: targetUid, reason: 'not_found' }); continue; }
            var it = p.inv[idx];
            var def = dbItems[it.id];
            if (!def || !isPlayerGearDef(def)) { skipped.push({ uid: targetUid, reason: 'not_gear' }); continue; }
            if (it.lock) { skipped.push({ uid: targetUid, reason: 'locked' }); continue; }
            if (it.bless === 'cursed') { skipped.push({ uid: targetUid, reason: 'cursed' }); continue; }
            if (whNoStore.indexOf(it.id) >= 0) { skipped.push({ uid: targetUid, reason: 'no_store' }); continue; }
            if (!deps.includeRelics && isRelicItem(it, def)) { skipped.push({ uid: targetUid, reason: 'relic_protected' }); continue; }
            if (!deps.includeOverCap && isOverEnhanceCap(it, def, capFn)) { skipped.push({ uid: targetUid, reason: 'over_enhance_cap' }); continue; }
            if (w.items.length >= whMax) { skipped.push({ uid: targetUid, reason: 'warehouse_full' }); continue; }

            var qty = itemQty(it);
            if (qty > 1) {
                var splitOne = clearJunk(Object.assign({}, it, { uid: mkUid(), cnt: 1 }));
                w.items.push(splitOne);
                it.cnt = qty - 1;
                moved.push({ id: it.id, name: formatItemLabel(splitOne, def), uid: splitOne.uid });
            } else {
                var movedItem = clearJunk(it);
                w.items.push(movedItem);
                p.inv.splice(idx, 1);
                moved.push({ id: it.id, name: formatItemLabel(movedItem, def), uid: movedItem.uid });
            }
        }

        if (!moved.length) {
            return { ok: false, reason: 'nothing_moved', skipped: skipped };
        }

        var cons = verifyConservation(beforeInv, beforeWh, p.inv, w.items, dbItems, capFn);
        if (!cons.ok) {
            p.inv = beforeInv;
            w.items = beforeWh;
            return { ok: false, reason: 'conservation_failed', diffs: cons.diffs };
        }

        if (!commitFn(w, txn)) {
            return { ok: false, reason: 'commit_failed' };
        }

        invalidateCache();
        try { if (typeof renderTabs === 'function') renderTabs(true); } catch (e1) {}
        try { if (typeof updateUI === 'function') updateUI(); } catch (e2) {}
        return { ok: true, movedCount: moved.length, moved: moved, skipped: skipped };
    }

    /**
     * 兩段式階段 B：由目標分身本人從共用倉庫原子取出升級裝備，並立即原子換穿（舊裝安全退回背包）
     */
    async function withdrawAndEquipFromWarehouse(planEntries, deps) {
        deps = deps || {};
        if (!isEnabled(deps)) return { ok: false, reason: 'disabled' };
        var wg = checkWriterGate(deps);
        if (!wg.ok) return wg;
        var tz = ensureInTownSafeZone(deps);
        if (!tz.ok) return tz;

        var p = getLivePlayer(deps);
        if (!p || !p.cls) return { ok: false, reason: 'no_loaded_character' };
        if (p.dead) return { ok: false, reason: 'player_dead' };
        if (!Array.isArray(planEntries) || !planEntries.length) return { ok: false, reason: 'empty_selection' };

        var loadWh = deps.loadWarehouse || (typeof loadWarehouse === 'function' ? loadWarehouse : (root && root.loadWarehouse));
        var snapFn = deps.whTxnSnapshot || (typeof whTxnSnapshot === 'function' ? whTxnSnapshot : (root && root.whTxnSnapshot));
        var commitFn = deps.whTxnCommit || (typeof whTxnCommit === 'function' ? whTxnCommit : (root && root.whTxnCommit));
        var clearJunk = deps.whClearJunkState || (typeof _whClearJunkState === 'function' ? _whClearJunkState : function (x) { return x; });
        var mkUid = deps.uid || (typeof uid === 'function' ? uid : function () { return 'lg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7); });
        var presetsApi = deps.equipPresetsApi || (root && root.MOD_EQUIP_PRESETS) || null;
        if (typeof loadWh !== 'function' || typeof snapFn !== 'function' || typeof commitFn !== 'function') {
            return { ok: false, reason: 'warehouse_api_missing' };
        }
        if (!presetsApi || typeof presetsApi.applySlotMapAtomic !== 'function') {
            return { ok: false, reason: 'equip_presets_missing' };
        }

        var dbItems = getDbItems(deps);
        var capFn = getEnhanceCapFn(deps);
        var w = loadWh();
        if (!w || !Array.isArray(w.items)) return { ok: false, reason: 'warehouse_unreadable' };

        var beforeInv = deepClone(p.inv || []);
        var beforeWh = deepClone(w.items || []);
        var beforeWpn = (p.eq && p.eq.wpn) ? p.eq.wpn : null;
        var beforeWpnUid = beforeWpn ? beforeWpn.uid : null;
        var beforeWpnId = beforeWpn ? beforeWpn.id : null;
        var curWpnDef = (beforeWpnId && dbItems[beforeWpnId]) ? dbItems[beforeWpnId] : null;
        var beforeWpnSig = (beforeWpn && curWpnDef) ? canonicalSig(beforeWpn, curWpnDef, capFn) : '';
        var txn = snapFn();
        var withdrawn = [];
        var skippedEntries = [];
        var slotMap = {};

        // 第一階段：先過濾出真正可從倉庫取出且目標可穿戴的候選項目（尚未動到倉庫）
        var validated = [];
        var seenWhUids = Object.create(null);
        for (var i = 0; i < planEntries.length; i++) {
            var entry = planEntries[i];
            if (!entry || !entry.slot || entry.itemUid == null) continue;
            var wIdx0 = w.items.findIndex(function (x) { return x && x.uid === entry.itemUid; });
            if (wIdx0 < 0) { skippedEntries.push({ slot: entry.slot, reason: 'not_in_warehouse' }); continue; }
            var it0 = w.items[wIdx0];
            var def0 = dbItems[it0.id];
            if (!def0 || !canClassWearItem(it0, def0, p, deps)) { skippedEntries.push({ slot: entry.slot, reason: 'cannot_wear' }); continue; }
            if (it0.lock || it0.bless === 'cursed') { skippedEntries.push({ slot: entry.slot, reason: 'protected' }); continue; }
            if (!deps.includeRelics && isRelicItem(it0, def0)) { skippedEntries.push({ slot: entry.slot, reason: 'relic_protected' }); continue; }
            if (!deps.includeOverCap && isOverEnhanceCap(it0, def0, capFn)) { skippedEntries.push({ slot: entry.slot, reason: 'over_cap' }); continue; }
            if (seenWhUids[it0.uid] && itemQty(it0) <= seenWhUids[it0.uid]) { skippedEntries.push({ slot: entry.slot, reason: 'insufficient_qty' }); continue; }
            seenWhUids[it0.uid] = (seenWhUids[it0.uid] || 0) + 1;
            validated.push({ entry: entry, item: it0, def: def0 });
        }

        // 第二階段：以「實際有效會換穿的主手（或沿用原主手）」重新判定雙手武器與盾牌相容性（杜絕失效主手 UID 繞過保護）
        var actualWpnCand = null;
        for (var vi = 0; vi < validated.length; vi++) {
            if (validated[vi].entry.slot === 'wpn') actualWpnCand = validated[vi];
        }
        var actualHasWpn = !!actualWpnCand;
        var effWpnDef = actualWpnCand ? actualWpnCand.def : curWpnDef;
        var effWpnId = actualWpnCand ? actualWpnCand.item.id : (beforeWpnId || '');
        var effWpnIs2H = !!(effWpnDef && isTwoHandedDef(effWpnDef, effWpnId, p));

        var readyEntries = [];
        for (var rvi = 0; rvi < validated.length; rvi++) {
            var vc = validated[rvi];
            if (vc.entry.slot === 'shield' && effWpnIs2H && !vc.def.armguard) {
                skippedEntries.push({ slot: vc.entry.slot, reason: 'two_handed_weapon_conflict' });
                continue;
            }
            readyEntries.push(vc);
        }

        // 第三階段：真正執行倉庫取出並組裝 slotMap
        for (var ri = 0; ri < readyEntries.length; ri++) {
            var rc = readyEntries[ri];
            var rEntry = rc.entry;
            var wIdx = w.items.findIndex(function (x) { return x && x.uid === rEntry.itemUid; });
            if (wIdx < 0) { skippedEntries.push({ slot: rEntry.slot, reason: 'not_in_warehouse' }); continue; }
            var it = w.items[wIdx];
            var def = rc.def;

            var qty = itemQty(it);
            var taken = null;
            if (qty > 1) {
                it.cnt = qty - 1;
                taken = clearJunk(Object.assign({}, it, { uid: mkUid(), cnt: 1 }));
            } else {
                w.items.splice(wIdx, 1);
                taken = clearJunk(it);
                if (!taken.uid || (p.inv || []).some(function (x) { return x && x.uid === taken.uid; })) {
                    taken.uid = mkUid();
                }
            }
            p.inv.push(taken);
            var tSig = canonicalSig(taken, def, capFn);
            slotMap[rEntry.slot] = { id: String(taken.id), sig: tSig, name: formatItemLabel(taken, def) };
            withdrawn.push({ slot: rEntry.slot, id: taken.id, name: formatItemLabel(taken, def), uid: taken.uid });
        }

        if (!withdrawn.length) {
            return { ok: false, reason: 'nothing_withdrawn', skippedEntries: skippedEntries };
        }

        var cons = verifyConservation(beforeInv, beforeWh, p.inv, w.items, dbItems, capFn);
        if (!cons.ok) {
            p.inv = beforeInv;
            w.items = beforeWh;
            return { ok: false, reason: 'conservation_failed', diffs: cons.diffs };
        }

        if (!commitFn(w, txn)) {
            return { ok: false, reason: 'warehouse_commit_failed' };
        }

        // 取出成功落盤後，再以原版原子交易換穿；即使換穿階段因特殊條件未全部穿上，裝備也已安全在背包中零遺失
        var eqRes = await presetsApi.applySlotMapAtomic(slotMap, { presetId: '' }, deps);
        var wpnRestoredGuard = false;
        var restoreSaved = true;
        // P1-1 最終保險：原本主手有武器且本次未實際更換主手，絕不允許以空手收尾；優先精確比對 UID（再降級比對完整 sig），並透過注入之存檔介面落盤
        if (beforeWpnId && !actualHasWpn && p.eq && !p.eq.wpn) {
            var invArr = p.inv || [];
            var restoreIdx = -1;
            if (beforeWpnUid != null) {
                restoreIdx = invArr.findIndex(function (x) { return x && x.uid === beforeWpnUid; });
            }
            if (restoreIdx < 0 && beforeWpnSig) {
                restoreIdx = invArr.findIndex(function (x) {
                    if (!x || x.id !== beforeWpnId) return false;
                    var xd = dbItems[x.id];
                    return xd ? (canonicalSig(x, xd, capFn) === beforeWpnSig) : false;
                });
            }
            if (restoreIdx >= 0) {
                var wpnBack = invArr.splice(restoreIdx, 1)[0];
                if (p.eq.shield) {
                    invArr.push(p.eq.shield);
                    p.eq.shield = null;
                }
                p.eq.wpn = wpnBack;
                wpnRestoredGuard = true;
                var recompFn = deps.recomputeStats || (typeof recomputeStats === 'function' ? recomputeStats : (root && root.recomputeStats));
                var saveFn = deps.saveGame || (typeof saveGame === 'function' ? saveGame : (root && root.saveGame));
                try { if (typeof recompFn === 'function') recompFn(); } catch (eRc) {}
                restoreSaved = false;
                try {
                    if (typeof saveFn === 'function') restoreSaved = saveFn() !== false;
                } catch (eSg) {
                    restoreSaved = false;
                }
            }
        }
        invalidateCache();
        try { if (typeof renderTabs === 'function') renderTabs(true); } catch (e1) {}
        try { if (typeof updateUI === 'function') updateUI(); } catch (e2) {}
        var switchedCount = (eqRes && Number(eqRes.switchedCount)) || 0;
        var eqSkippedList = (eqRes && eqRes.summary && Array.isArray(eqRes.summary.skipped)) ? eqRes.summary.skipped : [];
        var equipSucceeded = !!(eqRes && eqRes.ok) && !wpnRestoredGuard && switchedCount > 0;
        var failReason = null;
        if (wpnRestoredGuard) {
            failReason = restoreSaved ? 'two_handed_weapon_guard' : 'two_handed_weapon_guard_save_failed';
        } else if (!eqRes || !eqRes.ok) {
            failReason = (eqRes && eqRes.reason) || 'equip_failed';
        } else if (switchedCount <= 0) {
            var firstSkipReason = eqSkippedList.length > 0 && eqSkippedList[0] ? eqSkippedList[0].reason : '';
            failReason = firstSkipReason || 'nothing_equipped';
        }
        return {
            ok: true,
            withdrawnCount: withdrawn.length,
            withdrawn: withdrawn,
            skippedEntries: skippedEntries,
            equippedOk: equipSucceeded,
            equippedCount: wpnRestoredGuard ? 0 : switchedCount,
            restoreSaved: restoreSaved,
            equipFailReason: failReason,
            equipResult: eqRes
        };
    }

    /**
     * 安全切換至指定存檔槽（僅透過原版 returnToCharacterSelect / loadSelectSlot / loadEnterSelected 走正常存檔讀槽流程）
     */
    function findEmployerForSlot(mercReg, slotNum) {
        if (!mercReg || typeof mercReg !== 'object') return '';
        var sNum = Number(slotNum);
        // 1. 原版陣列結構：[{ sourceSlot, employerSlot, employerName }]
        if (Array.isArray(mercReg)) {
            for (var i = 0; i < mercReg.length; i++) {
                var e = mercReg[i];
                if (e && Number(e.sourceSlot) === sNum && e.employerSlot != null && Number(e.employerSlot) !== sNum) {
                    var rawEmp = String(e.employerName || '').trim();
                    if (!rawEmp || rawEmp === '未命名') {
                        rawEmp = '';
                        try {
                            var empPay = readRawSlotPayload(Number(e.employerSlot));
                            var empCls = empPay && empPay.p && empPay.p.cls;
                            if (empCls) rawEmp = CLASS_LABELS[empCls] || empCls;
                        } catch (eEmp) {}
                    }
                    return rawEmp ? ('槽 ' + e.employerSlot + ' ' + rawEmp) : ('槽 ' + e.employerSlot);
                }
            }
            return '';
        }
        // 2. 原版僱主分桶結構：{ [employerSlot]: [{ sourceSlot, employerSlot, employerName }] } 或舊鍵名 { [slot]: { ownerSlot, ownerName } }
        var direct = mercReg[String(sNum)] || mercReg[sNum] || null;
        if (direct && !Array.isArray(direct) && direct.ownerSlot != null && Number(direct.ownerSlot) !== sNum) {
            return direct.ownerName ? ('槽 ' + direct.ownerSlot + ' ' + direct.ownerName) : ('槽 ' + direct.ownerSlot);
        }
        var keys = Object.keys(mercReg);
        for (var k = 0; k < keys.length; k++) {
            var val = mercReg[keys[k]];
            if (Array.isArray(val)) {
                for (var j = 0; j < val.length; j++) {
                    var rec = val[j];
                    if (rec && Number(rec.sourceSlot) === sNum) {
                        var empSlot = rec.employerSlot != null ? Number(rec.employerSlot) : Number(keys[k]);
                        if (Number.isFinite(empSlot) && empSlot !== sNum) {
                            return rec.employerName ? ('槽 ' + empSlot + ' ' + rec.employerName) : ('槽 ' + empSlot);
                        }
                    }
                }
            }
        }
        return '';
    }

    function switchToSlotSafely(targetSlot, deps) {
        deps = deps || {};
        if (!isEnabled(deps)) return { ok: false, reason: 'disabled' };
        var slotNum = Number(targetSlot);
        if (!Number.isFinite(slotNum) || slotNum < 1 || slotNum > MAX_SLOTS) return { ok: false, reason: 'invalid_slot' };
        if (slotNum === getCurrentSlot(deps)) return { ok: false, reason: 'already_active_slot' };

        // P0 安全閘門：2D RPG 進行中、離線結算進行中、魔改沙盒啟用、跨分頁失鎖一律拒切
        var modeCtrl = deps.modeCtrl || (root && root.L1_MODE_CTRL) || null;
        if (modeCtrl && typeof modeCtrl.isRpgActive === 'function' && modeCtrl.isRpgActive()) {
            return { ok: false, reason: 'rpg_active' };
        }
        var afkObj = deps.afk || (root && root.__afk) || null;
        var catchupFn = deps.catchupActive || (typeof catchupActive === 'function' ? catchupActive : (root && typeof root.catchupActive === 'function' ? root.catchupActive : null));
        if ((afkObj && typeof afkObj.busy === 'function' && afkObj.busy()) || (catchupFn && catchupFn())) {
            return { ok: false, reason: 'offline_settling' };
        }
        var sb = deps.sandboxRules || (root && root.MOD_SANDBOX_RULES) || null;
        if (sb && typeof sb.isActive === 'function' && sb.isActive()) {
            return { ok: false, reason: 'sandbox_active' };
        }
        var gate = checkWriterGate(deps);
        if (gate && !gate.ok) {
            return { ok: false, reason: gate.reason || 'not_active_writer' };
        }

        // 切角前先讀取目標槽預期角色特徵，不可讀直接拒切，並記錄舊 player 參考杜絕同名同職舊物件殘留
        var prevPlayerRef = getLivePlayer(deps);
        var expPayload = readRawSlotPayload(slotNum, deps);
        if (!deps.skipVerifyAfterSwitch && (!expPayload || !expPayload.p || !expPayload.p.cls)) {
            return { ok: false, reason: 'target_slot_unreadable', targetSlot: slotNum };
        }
        var expCls = (expPayload && expPayload.p && expPayload.p.cls) ? String(expPayload.p.cls) : '';
        var expName = (expPayload && expPayload.p && expPayload.p.name) ? String(expPayload.p.name) : '';

        var retFn = deps.returnToCharacterSelect || (typeof returnToCharacterSelect === 'function' ? returnToCharacterSelect : (root && root.returnToCharacterSelect));
        var selFn = deps.loadSelectSlot || (typeof loadSelectSlot === 'function' ? loadSelectSlot : (root && root.loadSelectSlot));
        var enterFn = deps.loadEnterSelected || (typeof loadEnterSelected === 'function' ? loadEnterSelected : (root && root.loadEnterSelected));
        if (typeof retFn !== 'function' || typeof selFn !== 'function' || typeof enterFn !== 'function') {
            return { ok: false, reason: 'switch_api_missing' };
        }
        try {
            var retOk = retFn();
            if (retOk === false) return { ok: false, reason: 'return_to_select_cancelled' };
            selFn(slotNum);
            var enterOk = enterFn();
            if (enterOk === false) return { ok: false, reason: 'enter_slot_failed' };
            invalidateCache();
            var nowSlot = getCurrentSlot(deps);
            var lp = getLivePlayer(deps);
            if (!deps.skipVerifyAfterSwitch) {
                if (nowSlot !== slotNum || !lp || !lp.cls) {
                    return { ok: false, reason: 'switch_verify_failed', currentSlot: nowSlot, targetSlot: slotNum };
                }
                if (prevPlayerRef && lp === prevPlayerRef) {
                    return { ok: false, reason: 'switch_verify_failed', currentSlot: nowSlot, targetSlot: slotNum };
                }
                if (expCls && String(lp.cls) !== expCls) {
                    return { ok: false, reason: 'switch_verify_failed', currentSlot: nowSlot, targetSlot: slotNum };
                }
                if (expName && String(lp.name || '') !== expName) {
                    return { ok: false, reason: 'switch_verify_failed', currentSlot: nowSlot, targetSlot: slotNum };
                }
            }
            return { ok: true, slot: slotNum };
        } catch (e) {
            return { ok: false, reason: 'switch_error', error: String(e && e.message || e) };
        }
    }

    /**
     * v6.0.0 唯讀軍團補給缺口表：掃描全帳號角色之藥水、箭矢與適用卷軸存量、缺口與預估金幣
     * 四態：'low'（不足）| 'ok'（充足）| 'na'（不適用）| 'unknown'（無法取得資料）
     * 嚴格純唯讀，絕不修改任何存檔、背包或商店狀態。
     */
    function computeLegionSupplyGaps(opts) {
        opts = opts || {};
        if (!isEnabled(opts)) return { ok: false, reason: 'disabled', rows: [], totalEstGold: 0 };
        var liveP = getLivePlayer(opts);
        var curSlot = getCurrentSlot(opts);
        var curClassic = opts.classicMode != null ? !!opts.classicMode : !!(liveP && liveP.classicMode);
        var dbItems = getDbItems(opts);
        var potTargetBase = Math.max(10, Math.floor(Number(opts.potTarget) || 100));
        var arrowTargetBase = Math.max(100, Math.floor(Number(opts.arrowTarget) || 1000));
        var polyTargetBase = Math.max(1, Math.floor(Number(opts.polyTarget) || 10));
        var teleTargetBase = Math.max(5, Math.floor(Number(opts.teleTarget) || 20));

        // 若目前裝置已有智慧掛機 minPotions 設定，優先作為藥水參考下限
        try {
            if (!opts.potTarget && root && root.MOD_SMART_AFK && typeof root.MOD_SMART_AFK.loadConfig === 'function') {
                var sCfg = root.MOD_SMART_AFK.loadConfig();
                if (sCfg && Number(sCfg.minPotions) > potTargetBase) potTargetBase = Math.floor(Number(sCfg.minPotions));
            }
        } catch (eCfg) {}

        function readLiveConfigDom() {
            if (typeof document === 'undefined' || !document.getElementById) return null;
            var potEl = document.getElementById('set-pot');
            var polyEl = document.getElementById('set-poly');
            var teleEl = document.getElementById('set-teleport');
            var abPotEl = document.getElementById('set-auto-buy-pot');
            var abArrEl = document.getElementById('set-auto-buy-arrow');
            if (!potEl && !polyEl && !teleEl) return null;
            return {
                setPot: potEl ? potEl.value : 'potion_heal',
                setPoly: !!(polyEl && polyEl.checked),
                setTeleport: !!(teleEl && teleEl.checked),
                setAutoBuyPot: !!(abPotEl && abPotEl.checked),
                setAutoBuyArrow: !!(abArrEl && abArrEl.checked)
            };
        }

        function countInvById(invArr, itemId) {
            var sum = 0;
            for (var i = 0; i < invArr.length; i++) {
                var it = invArr[i];
                if (it && it.id === itemId) sum += itemQty(it);
            }
            return sum;
        }

        function countAllArrows(invArr, eqObj) {
            var sum = 0;
            for (var i = 0; i < invArr.length; i++) {
                var it = invArr[i];
                if (!it) continue;
                var d = dbItems[it.id];
                if (d && d.isArrow) sum += itemQty(it);
            }
            if (eqObj && eqObj.arrow) {
                var eqADef = dbItems[eqObj.arrow.id];
                if (eqADef && eqADef.isArrow) sum += itemQty(eqObj.arrow);
            }
            return sum;
        }

        var rows = [];
        var totalEstGold = 0;
        var lowRoleCount = 0;

        for (var s = 1; s <= MAX_SLOTS; s++) {
            var isCur = (curSlot === s && liveP && liveP.cls);
            var payload = isCur
                ? { p: liveP, c: opts.liveConfig || readLiveConfigDom() }
                : readRawSlotPayload(s, opts);
            if (!payload || !payload.p || !payload.p.cls) continue;
            var rp = payload.p;
            if (!!rp.classicMode !== curClassic) continue;
            // P2-10：目前載入角色優先讀取即時 DOM 設定（剛勾選即生效），非目前槽位則讀取存檔內的 rp.config
            var cfg = isCur
                ? ((payload.c && typeof payload.c === 'object') ? payload.c : ((rp.config && typeof rp.config === 'object') ? rp.config : null))
                : ((rp.config && typeof rp.config === 'object') ? rp.config : ((payload.c && typeof payload.c === 'object') ? payload.c : null));
            var invOk = Array.isArray(rp.inv);
            var invArr = invOk ? rp.inv : [];
            var eqObj = (rp.eq && typeof rp.eq === 'object') ? rp.eq : {};

            // 1. 藥水缺口
            var potCell;
            if (!invOk) {
                potCell = { status: 'unknown', label: '無法取得資料', itemName: '', current: 0, target: potTargetBase, gap: 0, estGold: 0 };
            } else {
                var potId = (cfg && cfg.setPot && dbItems[cfg.setPot]) ? cfg.setPot : 'potion_heal';
                var potDef = dbItems[potId] || dbItems.potion_heal || { n: '紅色藥水', p: 37 };
                var potCur = countInvById(invArr, potId);
                var potGap = Math.max(0, potTargetBase - potCur);
                var potPrice = Math.max(0, Number(potDef.p) || 0);
                var potGold = potGap * potPrice;
                potCell = {
                    status: potGap > 0 ? 'low' : 'ok',
                    label: potGap > 0 ? '不足' : '充足',
                    itemId: potId,
                    itemName: potDef.n || potId,
                    current: potCur,
                    target: potTargetBase,
                    gap: potGap,
                    estGold: potGold,
                    autoBuyOn: !!(cfg && cfg.setAutoBuyPot)
                };
            }

            // 2. 箭矢缺口（僅裝備弓且非無限箭矢者適用）
            var arrowCell;
            if (!invOk) {
                arrowCell = { status: 'unknown', label: '無法取得資料', itemName: '', current: 0, target: arrowTargetBase, gap: 0, estGold: 0 };
            } else {
                var wpnIt = eqObj.wpn;
                var wpnDef = wpnIt ? dbItems[wpnIt.id] : null;
                var usesBow = !!(wpnDef && (wpnDef.isBow || wpnDef.ranged));
                var eqArrowDef = (eqObj.arrow && dbItems[eqObj.arrow.id]) || null;
                // P2-10：原版會在弓箭開打時自動裝上背包內的永續／遺物箭筒，一併納入無限箭矢判定
                var bagInfiniteArrowDef = null;
                for (var biA = 0; biA < invArr.length; biA++) {
                    var bIt = invArr[biA];
                    var bDef = bIt ? dbItems[bIt.id] : null;
                    if (bDef && bDef.isArrow && (bDef.shahaArrow || bDef.relic || bDef.infiniteArrow)) {
                        bagInfiniteArrowDef = bDef;
                        break;
                    }
                }
                var infiniteArrow = !!(eqArrowDef && (eqArrowDef.shahaArrow || eqArrowDef.relic || eqArrowDef.infiniteArrow))
                    || !!bagInfiniteArrowDef
                    || !!(wpnDef && wpnDef.shahaArrow);
                if (!usesBow) {
                    arrowCell = { status: 'na', label: '不適用', itemName: '非弓類武器', current: 0, target: 0, gap: 0, estGold: 0 };
                } else if (infiniteArrow) {
                    var infName = (eqArrowDef && (eqArrowDef.shahaArrow || eqArrowDef.relic || eqArrowDef.infiniteArrow) ? eqArrowDef.n : null)
                        || (bagInfiniteArrowDef ? bagInfiniteArrowDef.n : null)
                        || '無限箭矢';
                    arrowCell = { status: 'ok', label: '充足', itemName: infName, current: arrowTargetBase, target: arrowTargetBase, gap: 0, estGold: 0 };
                } else {
                    var arrCur = countAllArrows(invArr, eqObj);
                    var arrGap = Math.max(0, arrowTargetBase - arrCur);
                    var arrDef = (eqArrowDef && eqArrowDef.isArrow && !eqArrowDef.relic ? eqArrowDef : null) || dbItems.wpn_30 || { n: '米索莉箭', p: 1 };
                    var rawArrP = Number(arrDef.p);
                    var arrPrice = (Number.isFinite(rawArrP) && rawArrP > 0 && rawArrP <= 50) ? rawArrP : 1;
                    var arrGold = arrGap * arrPrice;
                    arrowCell = {
                        status: arrGap > 0 ? 'low' : 'ok',
                        label: arrGap > 0 ? '不足' : '充足',
                        itemName: arrDef.n || '箭矢',
                        current: arrCur,
                        target: arrowTargetBase,
                        gap: arrGap,
                        estGold: arrGold,
                        autoBuyOn: !!(cfg && cfg.setAutoBuyArrow)
                    };
                }
            }

            // 3. 適用卷軸缺口（變形卷軸／瞬間移動卷軸，依現行自動設定計算）
            var scrollCell;
            if (!invOk) {
                scrollCell = { status: 'unknown', label: '無法取得資料', detail: '', gap: 0, estGold: 0 };
            } else if (!cfg) {
                scrollCell = { status: 'unknown', label: '無法取得資料', detail: '未讀到角色自動設定', gap: 0, estGold: 0 };
            } else {
                var wantPoly = !!cfg.setPoly;
                var wantTele = !!cfg.setTeleport;
                if (!wantPoly && !wantTele) {
                    scrollCell = { status: 'na', label: '不適用', detail: '未啟用自動變身／瞬移', gap: 0, estGold: 0 };
                } else {
                    var sParts = [];
                    var sGapTotal = 0;
                    var sGoldTotal = 0;
                    if (wantPoly) {
                        var polyDef = dbItems.scroll_poly || { n: '變形卷軸', p: 1300 };
                        var polyCur = countInvById(invArr, 'scroll_poly');
                        var polyGap = Math.max(0, polyTargetBase - polyCur);
                        sGapTotal += polyGap;
                        sGoldTotal += polyGap * Math.max(0, Number(polyDef.p) || 1300);
                        sParts.push('變形 ' + polyCur + '/' + polyTargetBase);
                    }
                    if (wantTele) {
                        var teleDef = dbItems.scroll_teleport || { n: '瞬間移動卷軸', p: 82 };
                        var teleCur = countInvById(invArr, 'scroll_teleport');
                        var teleGap = Math.max(0, teleTargetBase - teleCur);
                        sGapTotal += teleGap;
                        sGoldTotal += teleGap * Math.max(0, Number(teleDef.p) || 82);
                        sParts.push('瞬移 ' + teleCur + '/' + teleTargetBase);
                    }
                    scrollCell = {
                        status: sGapTotal > 0 ? 'low' : 'ok',
                        label: sGapTotal > 0 ? '不足' : '充足',
                        detail: sParts.join(' · '),
                        gap: sGapTotal,
                        estGold: sGoldTotal
                    };
                }
            }

            var rowEstGold = (potCell.estGold || 0) + (arrowCell.estGold || 0) + (scrollCell.estGold || 0);
            var hasLow = (potCell.status === 'low' || arrowCell.status === 'low' || scrollCell.status === 'low');
            if (hasLow) lowRoleCount++;
            totalEstGold += rowEstGold;

            rows.push({
                slot: s,
                name: String(rp.name || CLASS_LABELS[rp.cls] || ('角色 ' + s)),
                cls: String(rp.cls),
                clsLabel: CLASS_LABELS[rp.cls] || String(rp.cls),
                lv: Math.max(1, Math.floor(Number(rp.lv) || 1)),
                gold: Math.max(0, Math.floor(Number(rp.gold) || 0)),
                isCurrent: isCur,
                potion: potCell,
                arrow: arrowCell,
                scroll: scrollCell,
                estGold: rowEstGold,
                hasLow: hasLow
            });
        }

        return {
            ok: true,
            rows: rows,
            lowRoleCount: lowRoleCount,
            totalEstGold: totalEstGold,
            targets: { potion: potTargetBase, arrow: arrowTargetBase, poly: polyTargetBase, teleport: teleTargetBase }
        };
    }

    /**
     * v6.2.0《全軍團離線雷達》— 純唯讀掃描同模式各槽位離線時長、斷水、滿包與停村狀態
     */
    function computeLegionOfflineRadar(opts) {
        opts = opts || {};
        if (!isEnabled(opts)) return { ok: false, reason: 'disabled', rows: [], totalRoles: 0, needAttentionCount: 0, readyHarvestCount: 0 };
        var liveP = getLivePlayer(opts);
        var curSlot = getCurrentSlot(opts);
        var curClassic = opts.classicMode != null ? !!opts.classicMode : !!(liveP && liveP.classicMode);
        var nowMs = Number(opts.nowMs != null ? opts.nowMs : Date.now()) || Date.now();
        var storage = opts.storage;
        if (storage === undefined) {
            try { storage = typeof localStorage !== 'undefined' ? localStorage : null; } catch (eS) { storage = null; }
        }
        var offlineEnabled = !root.AFK_TOGGLES || typeof root.AFK_TOGGLES.enabled !== 'function' || root.AFK_TOGGLES.enabled('offline');
        var mercReg = readMercRegistry(curClassic, opts);
        var rows = [];
        var needAttentionCount = 0;
        var readyHarvestCount = 0;
        var RADAR_POT_IDS = { potion_heal: 1, potion_strong: 1, potion_ult: 1 };

        function readSlotKey(prefix, slotNum) {
            if (!storage || typeof storage.getItem !== 'function') return '';
            try { return String(storage.getItem(prefix + slotNum) || ''); } catch (e) { return ''; }
        }
        function readSlotAfkTs(slotNum) {
            var v = Number(readSlotKey('afk_ts_', slotNum));
            return (Number.isFinite(v) && v > 0) ? v : 0;
        }
        function fmtHours(ms) {
            var h = ms / 3600000;
            if (h < 1) return Math.max(1, Math.floor(ms / 60000)) + ' 分';
            return (h >= 24 ? '24+ 小時' : (h.toFixed(1) + ' 小時'));
        }

        for (var s = 1; s <= MAX_SLOTS; s++) {
            var isCur = (curSlot === s && liveP && liveP.cls);
            var payload = isCur ? { p: liveP, ms: { current: getCurrentMapId(opts) } } : readRawSlotPayload(s, opts);
            if (!payload || !payload.p || !payload.p.cls) continue;
            var rp = payload.p;
            if (!!rp.classicMode !== curClassic) continue;

            var afkMap = isCur ? '' : readSlotKey('afk_map_', s);
            var mapId = afkMap || ((payload.ms && payload.ms.current) ? String(payload.ms.current) : '');
            var inTown = !mapId || mapId.indexOf('town_') === 0;
            var invArr = Array.isArray(rp.inv) ? rp.inv : [];
            var invSlots = invArr.length;
            var potCnt = 0;
            for (var pi = 0; pi < invArr.length; pi++) {
                var iv = invArr[pi];
                if (iv && RADAR_POT_IDS[iv.id]) {
                    potCnt += Math.max(1, Math.floor(Number(iv.cnt) || 1));
                }
            }
            var hiredBy = findEmployerForSlot(mercReg, s);
            var afkTs = (isCur || !offlineEnabled) ? nowMs : readSlotAfkTs(s);
            var offlineMs = (!isCur && offlineEnabled && afkTs > 0 && nowMs > afkTs) ? (nowMs - afkTs) : 0;
            var capped24h = offlineMs >= 86400000;

            // 試算過或上次離線就死在這張圖 → 先警示，免得整晚白掛
            var trialApi = opts.survivalTrial !== undefined ? opts.survivalTrial : root.L1_SURVIVAL_TRIAL;
            var knownDeath = null;
            if (trialApi && !inTown && !hiredBy && offlineEnabled) {
                knownDeath = trialApi.knownDeath(storage, {
                    slot: s, cls: rp.cls, lv: rp.lv, mapId: mapId, nowMs: nowMs,
                    mapLabel: root.__afk && typeof root.__afk.mapName === 'function' ? root.__afk.mapName(mapId) : ''
                });
            }

            var severity = 'ok';
            var statusText = isCur ? '目前登入中' : '穩定掛機中';
            if (hiredBy) {
                severity = 'ok';
                statusText = '擔任 ' + hiredBy + ' 傭兵';
            } else if (potCnt < 30 && !inTown) {
                severity = 'danger';
                statusText = '藥水僅剩 ' + potCnt + ' 瓶・快斷補';
            } else if (inTown && !isCur) {
                severity = 'danger';
                statusText = '停在村莊・無離線收益';
            } else if (knownDeath) {
                severity = 'danger';
                statusText = (knownDeath.source === 'trial' ? '試算離線約 ' : '上次離線約 ') + trialApi.fmtSurvive(knownDeath.ms) + (knownDeath.source === 'trial' ? '就會陣亡' : '就陣亡');
            } else if (!isCur && offlineEnabled && capped24h) {
                severity = 'ready';
                statusText = '已掛滿 24 小時上限・待收菜';
            } else if (!isCur && offlineEnabled && offlineMs >= 14400000) {
                severity = 'ready';
                statusText = '已掛 ' + fmtHours(offlineMs) + '・可收菜';
            } else if (invSlots >= 500) {
                severity = 'ready';
                statusText = '背包累積 ' + invSlots + ' 格・建議整理';
            } else if (!isCur && offlineEnabled && offlineMs >= 600000) {
                severity = 'ok';
                statusText = '已掛 ' + fmtHours(offlineMs);
            }

            if (severity === 'danger') needAttentionCount++;
            if (severity === 'ready') readyHarvestCount++;

            rows.push({
                slot: s,
                name: String(rp.name || CLASS_LABELS[rp.cls] || ('角色 ' + s)),
                cls: String(rp.cls),
                clsLabel: CLASS_LABELS[rp.cls] || String(rp.cls),
                lv: Math.max(1, Math.floor(Number(rp.lv) || 1)),
                isCurrent: !!isCur,
                inTown: inTown,
                hiredBy: hiredBy,
                potCount: potCnt,
                invSlots: invSlots,
                offlineMs: offlineMs,
                capped24h: capped24h,
                severity: severity,
                statusText: statusText,
                canSwitch: !isCur
            });
        }

        var sevRank = { danger: 0, ready: 1, ok: 2 };
        rows.sort(function (a, b) {
            if (sevRank[a.severity] !== sevRank[b.severity]) return sevRank[a.severity] - sevRank[b.severity];
            if (a.isCurrent !== b.isCurrent) return a.isCurrent ? 1 : -1;
            return b.offlineMs - a.offlineMs;
        });

        return {
            ok: true,
            rows: rows,
            totalRoles: rows.length,
            needAttentionCount: needAttentionCount,
            readyHarvestCount: readyHarvestCount
        };
    }

    /**
     * v6.3.0《戰利品一眼辨升級》— 純唯讀掃描目前角色背包裝備，標記「本尊升級」或「適合［分身名］」
     * 單一評分來源（沿用 scoreGearItem / canClassWearItem / isTwoHandedDef / isClassCasterOffhand），絕不改動全域 player.eq
     */
    function evaluateBagItemUpgrades(opts) {
        opts = opts || {};
        var outMap = Object.create(null);
        if (!isEnabled(opts)) return { ok: false, reason: 'disabled', byUid: outMap, selfCount: 0, altCount: 0 };
        var liveP = getLivePlayer(opts);
        if (!liveP || !liveP.cls || !Array.isArray(liveP.inv)) return { ok: false, reason: 'no_player', byUid: outMap, selfCount: 0, altCount: 0 };
        var curSlot = getCurrentSlot(opts);
        var curClassic = opts.classicMode != null ? !!opts.classicMode : !!liveP.classicMode;
        var dbItems = getDbItems(opts);
        var capFn = getEnhanceCapFn(opts);
        var whNoStore = getWhNoStore(opts);
        var nowMs = Number(opts.nowMs != null ? opts.nowMs : Date.now()) || Date.now();
        var sbOn = !!(root && root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function' && root.MOD_SANDBOX_RULES.isActive());

        function isItemCursed(item, def) {
            return !!((item && (item.bless === 'cursed' || item.cursed)) || (def && (def.bless === 'cursed' || def.cursed)));
        }

        function scoreGearForBadge(item, def, targetCls) {
            var sc = scoreGearItem(item, def, capFn, targetCls);
            // 飾品補計六維與血魔（基線與候選雙側對稱計分，絕不對同款同強化飾品誤報升級）
            if (def && def.type === 'acc') {
                sc += ((Number(def.str) || 0) + (Number(def.dex) || 0) + (Number(def.con) || 0) + (Number(def.int) || 0) + (Number(def.wis) || 0)) * 8
                    + (Number(def.mhp) || 0) * 0.15 + (Number(def.mmp) || 0) * 0.15;
            }
            return sc;
        }

        function buildBaseline(rp) {
            var eq = (rp && rp.eq && typeof rp.eq === 'object') ? rp.eq : {};
            var wpnItem = eq.wpn || null;
            var wpnDef = wpnItem ? dbItems[wpnItem.id] : null;
            var wearing2H = !!(wpnItem && wpnDef && isTwoHandedDef(wpnDef, wpnItem.id, rp));
            var unlocked = getUnlockedSlots(rp);
            var slots = Object.create(null);
            for (var i = 0; i < unlocked.length; i++) {
                var sl = unlocked[i];
                var curIt = eq[sl] || null;
                var curDef = curIt ? dbItems[curIt.id] : null;
                slots[sl] = {
                    item: curIt,
                    def: curDef,
                    cursed: isItemCursed(curIt, curDef),
                    score: (curIt && curDef) ? scoreGearForBadge(curIt, curDef, rp.cls) : 0,
                    isCasterOffhand: !!(curDef && isClassCasterOffhand(curDef))
                };
            }
            return { player: rp, wearing2H: wearing2H, unlocked: unlocked, slots: slots };
        }

        function resolveCandidateSlots(def, unlocked) {
            if (!def) return [];
            if (def.type === 'wpn') return ['wpn'];
            if (def.slot === 'ring') {
                return unlocked.filter(function (s) { return s.indexOf('ring') === 0; });
            }
            if (def.slot === 'ear' || def.slot === 'earring') {
                return unlocked.filter(function (s) { return s.indexOf('ear') === 0; });
            }
            return (def.slot && unlocked.indexOf(def.slot) >= 0) ? [def.slot] : [];
        }

        function bestGainForRole(item, def, base) {
            var rp = base.player;
            if (!canClassWearItem(item, def, rp, opts)) return null;
            if (isOverEnhanceCap(item, def, capFn)) return null;
            var candSlots = resolveCandidateSlots(def, base.unlocked);
            if (!candSlots.length) return null;
            // 雙手武保護：手持雙手武／弓箭時僅允許臂甲（真實欄位 def.armguard），不推普通盾牌
            var isArmg = !!(def.armguard || def.isArmguard);
            if (def.slot === 'shield' && base.wearing2H && !isArmg) return null;
            var itemScore = scoreGearForBadge(item, def, rp.cls);
            // 若準備換上雙手武而目前持有非臂甲盾牌，扣除卸下盾牌損失（若身上盾牌已詛咒無法卸下亦不推薦雙手武）
            var twoHandPenalty = 0;
            if (def.type === 'wpn' && isTwoHandedDef(def, item.id, rp) && base.slots.shield && base.slots.shield.item && base.slots.shield.def && !(base.slots.shield.def.armguard || base.slots.shield.def.isArmguard)) {
                if (base.slots.shield.cursed) return null;
                twoHandPenalty = base.slots.shield.score;
            }
            var best = null;
            for (var ci = 0; ci < candSlots.length; ci++) {
                var sl = candSlots[ci];
                var cur = base.slots[sl];
                if (!cur) continue;
                // 原版已穿戴詛咒裝無法卸下，絕不推薦替換該欄
                if (cur.cursed) continue;
                if (sl === 'shield' && cur.isCasterOffhand && !isClassCasterOffhand(def)) continue;
                // 原版多欄飾品與唯一裝並戴規則（對齊 js/08-items-equip.js）：
                // 1) def.unique：其他欄已有同 id 不可再穿
                // 2) ring：其他戒指欄已有 >= 2 顆同 id 不可再穿（但允許替換其中較低強化同款）
                // 3) ear：另一個耳環欄已有同名（def.n）或同 id 不可並戴（但允許替換同款較低強化）
                var duplicateBlocked = false;
                if (def.unique) {
                    for (var uIdx = 0; uIdx < base.unlocked.length; uIdx++) {
                        var uSl = base.unlocked[uIdx];
                        if (uSl === sl) continue;
                        var uCur = base.slots[uSl];
                        if (uCur && uCur.item && uCur.item.id === item.id) { duplicateBlocked = true; break; }
                    }
                }
                if (!duplicateBlocked && def.slot === 'ring') {
                    var otherSameRing = 0;
                    for (var rIdx = 0; rIdx < candSlots.length; rIdx++) {
                        var rSl = candSlots[rIdx];
                        if (rSl === sl) continue;
                        var rCur = base.slots[rSl];
                        if (rCur && rCur.item && rCur.item.id === item.id) otherSameRing++;
                    }
                    if (otherSameRing >= 2) duplicateBlocked = true;
                }
                if (!duplicateBlocked && (def.slot === 'ear' || def.slot === 'earring')) {
                    for (var eIdx = 0; eIdx < candSlots.length; eIdx++) {
                        var eSl = candSlots[eIdx];
                        if (eSl === sl) continue;
                        var eCur = base.slots[eSl];
                        if (eCur && eCur.item && (eCur.item.id === item.id || (eCur.def && def.n && eCur.def.n === def.n))) {
                            duplicateBlocked = true;
                            break;
                        }
                    }
                }
                if (duplicateBlocked) continue;
                var delta = itemScore - cur.score - twoHandPenalty;
                var minThreshold = cur.item ? 6 : 1;
                if (delta >= minThreshold && (!best || delta > best.delta)) {
                    best = { slot: sl, delta: Math.round(delta) };
                }
            }
            return best;
        }

        var selfBase = buildBaseline(liveP);
        // 輕量存檔原文簽章（不解壓、不驗章），只要 16 槽原文與切角/模式/沙盒狀態未變即直接重用分身基線
        var rawSigParts = [String(curSlot), curClassic ? 'C' : 'N', sbOn ? 'S' : 'F'];
        if (!opts.readSlot && !opts.selfOnly && typeof localStorage !== 'undefined') {
            try {
                for (var rs = 1; rs <= MAX_SLOTS; rs++) {
                    if (rs === curSlot) continue;
                    var rawV = localStorage.getItem('lineage_idle_save_' + rs);
                    if (rawV && typeof rawV === 'string') {
                        rawSigParts.push(rs + ':' + rawV.length + ':' + rawV.slice(0, 16) + ':' + rawV.slice(-16));
                    }
                }
            } catch (eSig) { rawSigParts.push('nosig'); }
        }
        var altKey = rawSigParts.join('|');
        var altBases = null;
        if (!opts.force && !opts.readSlot && !opts.selfOnly && altBaselineCache.list && altBaselineCache.key === altKey && (nowMs - altBaselineCache.at) < 30000) {
            altBases = altBaselineCache.list;
        } else {
            altBases = [];
            for (var s = 1; s <= MAX_SLOTS && !opts.selfOnly; s++) {
                if (s === curSlot) continue;
                var payload = readRawSlotPayload(s, opts);
                if (!payload || !payload.p || !payload.p.cls) continue;
                if (!!payload.p.classicMode !== curClassic) continue;
                var altName = payload.p.name ? String(payload.p.name) : (CLASS_LABELS[payload.p.cls] || String(payload.p.cls));
                altBases.push({ slot: s, name: altName, base: buildBaseline(payload.p) });
            }
            if (!opts.readSlot && !opts.selfOnly) {
                altBaselineCache.key = altKey;
                altBaselineCache.at = nowMs;
                altBaselineCache.list = altBases;
            }
        }

        var selfCount = 0;
        var altCount = 0;
        for (var i = 0; i < liveP.inv.length; i++) {
            var it = liveP.inv[i];
            if (!it || !it.uid || !it.id) continue;
            var def = dbItems[it.id];
            if (!isPlayerGearDef(def)) continue;
            // 絕不推薦詛咒裝（真實欄位 it.bless === 'cursed'，無法卸下會卡死裝備欄）
            if (isItemCursed(it, def)) continue;

            var selfGain = bestGainForRole(it, def, selfBase);
            if (selfGain) {
                outMap[it.uid] = {
                    tag: 'self',
                    label: '本尊升級',
                    slot: selfGain.slot,
                    delta: selfGain.delta
                };
                selfCount++;
                continue;
            }
            // 分身推薦嚴格排除已鎖定、遺物與不可存倉清單（WH_NO_STORE）
            if (it.lock || isRelicItem(it, def) || whNoStore.indexOf(it.id) >= 0) continue;
            var bestAlt = null;
            for (var ai = 0; ai < altBases.length; ai++) {
                var ab = altBases[ai];
                var g = bestGainForRole(it, def, ab.base);
                if (g && (!bestAlt || g.delta > bestAlt.delta)) {
                    bestAlt = { slot: ab.slot, name: ab.name, gearSlot: g.slot, delta: g.delta };
                }
            }
            if (bestAlt) {
                outMap[it.uid] = {
                    tag: 'alt',
                    label: '適合 槽' + bestAlt.slot + ' ' + bestAlt.name,
                    targetSlot: bestAlt.slot,
                    targetName: bestAlt.name,
                    gearSlot: bestAlt.gearSlot,
                    delta: bestAlt.delta
                };
                altCount++;
            }
        }
        return { ok: true, byUid: outMap, selfCount: selfCount, altCount: altCount };
    }

    // ── 背包提醒：只在系統日誌提一句，不彈窗、不自動換裝或學習 ──
    var GEAR_HINT_MAX_LV = 30;      // 評分不含套裝效果，高等配裝會誤報 → 只提醒新手期
    var HINT_INTERVAL_MS = 5000;
    var hintState = { owner: '', seen: Object.create(null), at: 0 };

    /** 純唯讀：列出目前角色「現在就能學」的魔法書與各欄最佳的可換裝備 */
    function collectBagHints(opts) {
        opts = opts || {};
        var p = getLivePlayer(opts);
        var out = { books: [], gear: [] };
        if (!p || !p.cls || !Array.isArray(p.inv)) return out;
        var dbItems = getDbItems(opts) || {};
        var dbSkills = opts.dbSkills || ((typeof DB !== 'undefined' && DB && DB.skills) ? DB.skills : {});
        var reqLvFn = opts.skillReqLv || (typeof skillReqLv === 'function' ? skillReqLv : null);
        var learned = Array.isArray(p.skills) ? p.skills : [];
        var lv = Number(p.lv) || 1;
        var seenSk = Object.create(null);
        p.inv.forEach(function (it) {
            var d = it && dbItems[it.id];
            if (!d || d.type !== 'skillbk' || it.lock || !reqLvFn) return;
            var sk = dbSkills[d.sk];
            if (!sk || seenSk[d.sk] || learned.indexOf(d.sk) >= 0) return;
            var need = reqLvFn(sk, d.sk);
            if (need === undefined || lv < need) return;
            if (sk.reqEle && p.elfEle !== sk.reqEle) return;
            if (sk.reqEleAny && !p.elfEle) return;
            seenSk[d.sk] = true;
            out.books.push({ key: 'sk:' + d.sk, name: sk.n });
        });
        if (lv > GEAR_HINT_MAX_LV) return out;
        var res = evaluateBagItemUpgrades(Object.assign({}, opts, { selfOnly: true }));
        var curWpn = p.eq && p.eq.wpn ? dbItems[p.eq.wpn.id] : null;
        var bySlot = Object.create(null);
        var fullName = opts.fullName || (typeof getItemFullName === 'function' ? getItemFullName : null);
        function nameOf(it, d) { return fullName ? fullName(Object.assign({}, it, { cnt: 1 })) : d.n; }
        p.inv.forEach(function (it) {
            var hit = it && res.byUid[it.uid];
            if (!hit || hit.tag !== 'self' || it.lock) return;
            var d = dbItems[it.id];
            // 弓與近戰不互推：換過去可能沒有箭矢而停止攻擊
            if (d.type === 'wpn' && (!!d.isBow) !== !!(curWpn && curWpn.isBow)) return;
            var best = bySlot[hit.slot];
            if (!best || hit.delta > best.delta) {
                bySlot[hit.slot] = { key: 'eq:' + hit.slot + ':' + it.id + ':' + [Number(it.en) || 0, it.bless || '', it.anc || '', it.attr || ''].join(':'), name: nameOf(it, d), slot: hit.slot, delta: hit.delta };
            }
        });
        GEAR_SLOTS.forEach(function (s) { if (bySlot[s]) out.gear.push(bySlot[s]); });
        return out;
    }

    /** 每秒由殼層呼叫，自行節流；同一件事每次登入只提一次 */
    function tickBagHints() {
        var now = Date.now();
        if (now - hintState.at < HINT_INTERVAL_MS) return;
        hintState.at = now;
        if (!isEnabled() || typeof logSys !== 'function' || typeof state === 'undefined' || !state || !state.running || state.ff) return;
        if (root.__afk && typeof root.__afk.busy === 'function' && root.__afk.busy()) return;
        if (document.documentElement.classList.contains('l1-mode-rpg')) return;
        var p = getLivePlayer({});
        if (!p || !p.cls || p.dead) return;
        var owner = getCurrentSlot({}) + ':' + p.cls + ':' + (p.name || '');
        if (hintState.owner !== owner) { hintState.owner = owner; hintState.seen = Object.create(null); }
        var hints = collectBagHints({});
        function fresh(list) {
            return list.filter(function (h) {
                if (hintState.seen[h.key]) return false;
                hintState.seen[h.key] = true;
                return true;
            }).map(function (h) { return '<span class="text-cyan-300">' + h.name + '</span>'; }).join('、');
        }
        var books = fresh(hints.books), gear = fresh(hints.gear);
        if (books) logSys('背包裡有可以學習的魔法：' + books + '。');
        if (gear) logSys('背包裡有更好的裝備：' + gear + '。');
    }

    return {
        TOGGLE_ID: TOGGLE_ID,
        CLASS_LABELS: CLASS_LABELS,
        GEAR_SLOTS: GEAR_SLOTS,
        SLOT_LABELS: SLOT_LABELS,
        isEnabled: isEnabled,
        invalidateCache: invalidateCache,
        scanLegionOverview: scanLegionOverview,
        computeLegionSupplyGaps: computeLegionSupplyGaps,
        computeLegionOfflineRadar: computeLegionOfflineRadar,
        evaluateBagItemUpgrades: evaluateBagItemUpgrades,
        collectBagHints: collectBagHints,
        tickBagHints: tickBagHints,
        computeCrossRoleUpgrades: computeCrossRoleUpgrades,
        depositItemsToWarehouse: depositItemsToWarehouse,
        withdrawAndEquipFromWarehouse: withdrawAndEquipFromWarehouse,
        switchToSlotSafely: switchToSlotSafely
    };
});
