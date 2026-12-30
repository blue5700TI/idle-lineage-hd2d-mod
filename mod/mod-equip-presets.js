/**
 * mod/mod-equip-presets.js — v4.11.0 一鍵裝備方案（練功／四屬抗性／高魔防）與原子安全換裝引擎
 *
 * - 無 DOM 依賴（UMD 雙寫 window.MOD_EQUIP_PRESETS + module.exports），外層 try/catch 保護
 * - 嚴格走原版 runItemTransaction + MOD_WRITER_LOCK.canWriteNow() 閘門，換裝前後執行件數守恆斷言，0 丟裝／0 複製
 * - 方案存於 player.modEquipPresets（僅記槽位簽章與名稱，100% 相容 SIG1 匯出入）
 * - 提供純唯讀抗性／練功自動配裝推薦（recommendPresetLoadout）
 * - 全檔零禁用詞、零 Emoji
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_EQUIP_PRESETS = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-equip-presets] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOGGLE_ID = 'mod_equip_presets';

    if (typeof window !== 'undefined' && root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
        root.AFK_TOGGLES.register({
            id: TOGGLE_ID,
            name: '一鍵裝備方案與抗性快換',
            desc: '於工作台與討伐殿堂快速儲存及一鍵切換練功／地抗／水抗／風抗／火抗／高魔防配裝方案',
            group: '遊戲玩法',
            def: true
        });
    }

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

    var DEFAULT_PRESET_SPECS = Object.freeze([
        Object.freeze({ id: 'farm',  name: '練功輸出', focus: 'farm',  shortLabel: '練功' }),
        Object.freeze({ id: 'earth', name: '地抗打王', focus: 'earth', shortLabel: '地抗' }),
        Object.freeze({ id: 'water', name: '水抗打王', focus: 'water', shortLabel: '水抗' }),
        Object.freeze({ id: 'wind',  name: '風抗打王', focus: 'wind',  shortLabel: '風抗' }),
        Object.freeze({ id: 'fire',  name: '火抗打王', focus: 'fire',  shortLabel: '火抗' }),
        Object.freeze({ id: 'mr',    name: '高魔防套', focus: 'mr',    shortLabel: '魔防' })
    ]);

    var BOSS_RECOMMENDED_PRESET = Object.freeze({
        antaras: 'earth',
        fafurion: 'water',
        lindvior: 'wind',
        valakas: 'fire',
        blackelder: 'wind',
        elder: 'wind',
        giltas: 'mr',
        baphomet: 'fire',
        dk: 'fire',
        kurt: 'mr'
    });

    function isEnabled(deps) {
        if (deps && typeof deps.isEnabled === 'function') return !!deps.isEnabled();
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    function getDbItems(deps) {
        if (deps && deps.dbItems) return deps.dbItems;
        if (typeof DB !== 'undefined' && DB && DB.items) return DB.items;
        return (root && root.DB && root.DB.items) || {};
    }

    function getLivePlayer(deps) {
        if (deps && deps.player !== undefined) return deps.player;
        try { if (typeof player !== 'undefined' && player && player.cls) return player; } catch (e) {}
        return (root && root.player && root.player.cls) ? root.player : null;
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
        if (isSandboxActiveNow(deps)) {
            return { ok: false, reason: 'sandbox_readonly' };
        }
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

    function canonicalSig(item, dbItems) {
        if (!item) return '';
        var bagCore = (root && root.MOD_BAG_CORE) || null;
        var def = dbItems ? dbItems[item.id] : null;
        if (bagCore && typeof bagCore.canonicalItemSig === 'function') {
            return bagCore.canonicalItemSig(item, def);
        }
        var enVal = Number(item.en) || 0;
        var blessKey = item.bless === true ? 'B' : (item.bless ? 'C' : '0');
        var ancKey = item.anc === true ? 'A' : String(item.anc || '0');
        var ams = Math.max(1, Math.min(3, Math.floor(Number(item.attrMagicStar) || 1)));
        var amKey = item.attrMagic ? ('|' + item.attrMagic + (ams > 1 ? '@' + ams : '')) : '';
        var gwKey = item.gw ? ('|GW:' + String(item.uid || item.gw)) : '';
        return String(item.id || '') + '|' + enVal + '|' + blessKey + '|' + ancKey + '|' + (item.attr || '') + '|' + (item.seteff || '') + amKey + gwKey;
    }

    function itemQty(it) {
        if (!it) return 0;
        var n = Number(it.cnt);
        return (Number.isFinite(n) && n > 0) ? Math.floor(n) : 1;
    }

    function isVirtualArrow(it) {
        return !!(it && it.id === 'wpn_shaha_arrow');
    }

    function countTotalNonVirtualItems(p) {
        var total = 0;
        if (!p) return 0;
        if (p.eq && typeof p.eq === 'object') {
            var ks = Object.keys(p.eq);
            for (var i = 0; i < ks.length; i++) {
                var e = p.eq[ks[i]];
                if (e && !isVirtualArrow(e)) total += itemQty(e);
            }
        }
        if (Array.isArray(p.inv)) {
            for (var j = 0; j < p.inv.length; j++) {
                var iv = p.inv[j];
                if (iv && !isVirtualArrow(iv)) total += itemQty(iv);
            }
        }
        return total;
    }

    function getUnlockedSlotsForPlayer(p) {
        var lv = Number(p && p.lv) || 1;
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

    function normalizeStore(p) {
        if (!p || typeof p !== 'object') return { activeId: '', presets: {} };
        var raw = p.modEquipPresets;
        if (!raw || typeof raw !== 'object') return { activeId: '', presets: {} };
        var presets = {};
        if (raw.presets && typeof raw.presets === 'object') {
            Object.keys(raw.presets).forEach(function (k) {
                var pr = raw.presets[k];
                if (!pr || typeof pr !== 'object') return;
                presets[k] = {
                    id: String(pr.id || k),
                    name: String(pr.name || k),
                    focus: String(pr.focus || k),
                    slots: (pr.slots && typeof pr.slots === 'object') ? Object.assign({}, pr.slots) : {},
                    savedAt: Number(pr.savedAt) || 0
                };
            });
        }
        var bossMemory = {};
        if (raw.bossMemory && typeof raw.bossMemory === 'object') {
            Object.keys(raw.bossMemory).forEach(function (bk) {
                var pv = raw.bossMemory[bk];
                if (typeof pv === 'string' && pv) bossMemory[bk] = pv;
            });
        }
        return { activeId: String(raw.activeId || ''), presets: presets, bossMemory: bossMemory };
    }

    function ensureStoreWritable(p) {
        if (!p.modEquipPresets || typeof p.modEquipPresets !== 'object') {
            p.modEquipPresets = { activeId: '', presets: {}, bossMemory: {} };
        }
        if (!p.modEquipPresets.presets || typeof p.modEquipPresets.presets !== 'object') {
            p.modEquipPresets.presets = {};
        }
        if (!p.modEquipPresets.bossMemory || typeof p.modEquipPresets.bossMemory !== 'object') {
            p.modEquipPresets.bossMemory = {};
        }
        return p.modEquipPresets;
    }

    function formatItemLabel(item, dbItems) {
        if (!item) return '';
        var def = dbItems ? dbItems[item.id] : null;
        var base = (def && def.n) || item.id;
        var en = Number(item.en) || 0;
        var prefix = item.bless === true ? '祝福的 ' : (item.bless === 'cursed' ? '詛咒的 ' : '');
        return (en !== 0 ? ((en > 0 ? '+' : '') + en + ' ') : '') + prefix + base;
    }

    function listPresets(p, deps) {
        var pl = p || getLivePlayer(deps);
        var store = normalizeStore(pl);
        return DEFAULT_PRESET_SPECS.map(function (sp) {
            var saved = store.presets[sp.id] || null;
            var slotCount = saved ? Object.keys(saved.slots || {}).length : 0;
            return {
                id: sp.id,
                name: (saved && saved.name) || sp.name,
                shortLabel: sp.shortLabel,
                focus: sp.focus,
                saved: slotCount > 0,
                slotCount: slotCount,
                savedCount: slotCount,
                savedAt: saved ? saved.savedAt : 0,
                isActive: store.activeId === sp.id,
                slots: saved ? Object.assign({}, saved.slots) : {}
            };
        });
    }

    function callCheckCanEquip(item, p, dbItems, deps) {
        if (!item) return false;
        var def = dbItems[item.id];
        if (!def || (def.type !== 'wpn' && def.type !== 'arm' && def.type !== 'acc')) return false;
        if (def.slot === 'petwpn' || def.slot === 'petarm' || def.isArrow) return false;
        if (deps && typeof deps.checkCanEquip === 'function') {
            try { return !!deps.checkCanEquip(item); } catch (e) { return false; }
        }
        if (typeof checkCanEquip === 'function') {
            try { return !!checkCanEquip(item); } catch (e) { return false; }
        }
        if (def.cls && Array.isArray(def.cls) && p && p.cls && def.cls.indexOf(p.cls) < 0) return false;
        return true;
    }

    function isTwoHandedWeapon(item, dbItems, deps) {
        if (!item) return false;
        var def = dbItems[item.id];
        if (!def) return false;
        if (deps && typeof deps.effTwoHanded === 'function') {
            try { return !!deps.effTwoHanded(def, item.id); } catch (e) {}
        }
        if (typeof effTwoHanded === 'function') {
            try { return !!effTwoHanded(def, item.id); } catch (e) {}
        }
        return !!(def.w2h || def.isBow);
    }

    function callUid(deps) {
        if (deps && typeof deps.uid === 'function') return deps.uid();
        if (typeof uid === 'function') return uid();
        return 'ep_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    }

    function mergeBackToInv(p, eqItem, dbItems, deps) {
        if (!eqItem || isVirtualArrow(eqItem)) return;
        if (deps && typeof deps.invMergeBack === 'function') {
            if (deps.invMergeBack(eqItem)) return;
        } else if (typeof invMergeBack === 'function' && p === getLivePlayer(deps)) {
            if (invMergeBack(eqItem)) return;
        } else {
            var sig = canonicalSig(eqItem, dbItems);
            if (!Array.isArray(p.inv)) p.inv = [];
            for (var i = 0; i < p.inv.length; i++) {
                var iv = p.inv[i];
                if (iv && !iv.gw && canonicalSig(iv, dbItems) === sig && Boolean(iv.lock) === Boolean(eqItem.lock)) {
                    iv.cnt = itemQty(iv) + itemQty(eqItem);
                    return;
                }
            }
        }
        if (!Array.isArray(p.inv)) p.inv = [];
        p.inv.push(eqItem);
    }

    function runSafeTransaction(label, p, action, deps) {
        if (deps && typeof deps.runItemTransaction === 'function') {
            return Promise.resolve(deps.runItemTransaction(label, action));
        }
        var runTx = typeof runItemTransaction === 'function' ? runItemTransaction : null;
        if (runTx && p === getLivePlayer(deps)) {
            return Promise.resolve(runTx(label, action));
        }
        // 單元測試或無全域交易包裝時，做同步深拷貝原子回滾
        var snap = JSON.parse(JSON.stringify(p));
        try {
            var res = action();
            return Promise.resolve(res);
        } catch (e) {
            Object.keys(p).forEach(function (k) {
                if (!Object.prototype.hasOwnProperty.call(snap, k)) delete p[k];
            });
            Object.keys(snap).forEach(function (k) { p[k] = snap[k]; });
            return Promise.resolve(false);
        }
    }

    function callPostEquipHooks(p, deps) {
        var liveP = getLivePlayer(deps);
        try { if (deps && typeof deps.syncShahaArrow === 'function') deps.syncShahaArrow(); else if (typeof syncShahaArrow === 'function' && p === liveP) syncShahaArrow(); } catch (e0) {}
        try { if (deps && typeof deps.syncDualWield === 'function') deps.syncDualWield(); else if (typeof syncDualWield === 'function' && p === liveP) syncDualWield(); } catch (e1) {}
        try {
            if (deps && typeof deps.calcStats === 'function') deps.calcStats();
            else if (deps && typeof deps.recomputeStats === 'function') deps.recomputeStats();
            else if (typeof calcStats === 'function' && p === liveP) calcStats();
        } catch (e2) {}
        try { if (deps && typeof deps.saveGame === 'function') return deps.saveGame(); else if (typeof saveGame === 'function' && p === liveP) return saveGame(); } catch (e3) { return false; }
        return true;
    }

    function callUiRefresh(deps) {
        try { if (deps && typeof deps.renderTabs === 'function') deps.renderTabs(); else if (typeof renderTabs === 'function') renderTabs(); } catch (e0) {}
        try { if (deps && typeof deps.updateUI === 'function') deps.updateUI(); else if (typeof updateUI === 'function') updateUI(); } catch (e1) {}
        try { if (typeof renderSkillSelects === 'function') renderSkillSelects(); } catch (e2) {}
    }

    /**
     * 儲存目前身上穿戴裝備為指定方案（經寫入鎖＋交易落盤）
     */
    async function saveCurrentAsPreset(presetId, customName, deps) {
        if (!isEnabled(deps)) return { ok: false, reason: 'disabled' };
        var gate = checkWriterGate(deps);
        if (!gate.ok) return { ok: false, reason: gate.reason };
        var p = getLivePlayer(deps);
        if (!p || !p.cls) return { ok: false, reason: 'no_loaded_character' };
        if (p.dead) return { ok: false, reason: 'live_player_dead' };

        var spec = DEFAULT_PRESET_SPECS.find(function (s) { return s.id === presetId; });
        var id = spec ? spec.id : String(presetId || 'farm');
        var name = String(customName || (spec && spec.name) || id).trim().slice(0, 16) || id;
        var dbItems = getDbItems(deps);
        var slotsOut = {};
        var eq = p.eq || {};
        for (var i = 0; i < GEAR_SLOTS.length; i++) {
            var sl = GEAR_SLOTS[i];
            var it = eq[sl];
            if (!it || isVirtualArrow(it)) continue;
            slotsOut[sl] = {
                id: String(it.id),
                sig: canonicalSig(it, dbItems),
                name: formatItemLabel(it, dbItems)
            };
        }

        var slotCount = Object.keys(slotsOut).length;
        if (slotCount <= 0) return { ok: false, reason: 'no_equipped_gear' };

        var savedOk = false;
        var txRes = await runSafeTransaction('儲存裝備方案', p, function () {
            var store = ensureStoreWritable(p);
            store.presets[id] = {
                id: id,
                name: name,
                focus: spec ? spec.focus : 'farm',
                slots: slotsOut,
                savedAt: Date.now()
            };
            store.activeId = id;
            var sv = (deps && typeof deps.saveGame === 'function') ? deps.saveGame() : (typeof saveGame === 'function' ? saveGame() : true);
            if (sv === false) throw new Error('save_failed');
            savedOk = true;
            return true;
        }, deps);
        if (!txRes || !savedOk) return { ok: false, reason: 'save_failed' };
        callUiRefresh(deps);
        return { ok: true, id: id, name: name, slotCount: slotCount, savedCount: slotCount, slots: slotsOut };
    }

    /**
     * 核心原子套用器：可套用已存方案，或直接套用 recommendPresetLoadout 產出的 slotMap
     * 嚴格保證全身＋背包總件數前後 100% 守恆（不含沙哈虛擬箭），否則拋錯整筆回滾！
     */
    async function applySlotMapAtomic(targetSlots, meta, deps) {
        if (!isEnabled(deps)) return { ok: false, reason: 'disabled' };
        var gate = checkWriterGate(deps);
        if (!gate.ok) return { ok: false, reason: gate.reason };
        var p = getLivePlayer(deps);
        if (!p || !p.cls) return { ok: false, reason: 'no_loaded_character' };
        if (p.dead) return { ok: false, reason: 'live_player_dead' };
        if (!targetSlots || typeof targetSlots !== 'object') return { ok: false, reason: 'empty_preset' };

        var dbItems = getDbItems(deps);
        var unlocked = getUnlockedSlotsForPlayer(p);
        var unlockedSet = {};
        for (var u = 0; u < unlocked.length; u++) unlockedSet[unlocked[u]] = true;

        var summary = {
            switched: [],
            alreadyEquipped: [],
            missing: [],
            skippedCursed: [],
            skippedRule: []
        };
        var failReason = '';

        var txOk = await runSafeTransaction('一鍵切換裝備方案', p, function () {
            var countBefore = countTotalNonVirtualItems(p);
            if (!p.eq || typeof p.eq !== 'object') p.eq = {};
            if (!Array.isArray(p.inv)) p.inv = [];

            // 先把所有目標槽位要裝且「目前穿在別槽」的同類裝暫退背包（例如 ring1 ↔ ring2 互換）
            var desiredSigs = {};
            for (var si = 0; si < GEAR_SLOTS.length; si++) {
                var sl0 = GEAR_SLOTS[si];
                var want0 = targetSlots[sl0];
                if (want0 && want0.sig) desiredSigs[sl0] = want0.sig;
            }
            for (var si2 = 0; si2 < GEAR_SLOTS.length; si2++) {
                var curSlot = GEAR_SLOTS[si2];
                if (!unlockedSet[curSlot]) continue;
                var curEq = p.eq[curSlot];
                if (!curEq || isVirtualArrow(curEq)) continue;
                if (curEq.bless === 'cursed') continue;
                var curSig = canonicalSig(curEq, dbItems);
                if (desiredSigs[curSlot] === curSig) continue;
                // 若別的目標槽正需要這件裝備（且該目標槽本身未被詛咒鎖死），先退回背包以供目標槽領取
                var neededElsewhere = false;
                for (var oi = 0; oi < GEAR_SLOTS.length; oi++) {
                    var oSl = GEAR_SLOTS[oi];
                    if (oSl === curSlot || desiredSigs[oSl] !== curSig) continue;
                    if (p.eq[oSl] && p.eq[oSl].bless === 'cursed') continue;
                    neededElsewhere = true;
                    break;
                }
                if (neededElsewhere) {
                    p.eq[curSlot] = null;
                    mergeBackToInv(p, curEq, dbItems, deps);
                }
            }

            // 依序為各目標槽位換裝
            for (var i = 0; i < GEAR_SLOTS.length; i++) {
                var slot = GEAR_SLOTS[i];
                var want = targetSlots[slot];
                if (!want || !want.id) continue;
                if (!unlockedSet[slot]) {
                    summary.skippedRule.push({ slot: slot, name: want.name || want.id, reason: 'slot_locked' });
                    continue;
                }
                var existing = p.eq[slot];
                if (existing && !isVirtualArrow(existing)) {
                    var exSig = canonicalSig(existing, dbItems);
                    if (want.sig && exSig === want.sig) {
                        summary.alreadyEquipped.push({ slot: slot, name: formatItemLabel(existing, dbItems) });
                        continue;
                    }
                    if (!want.sig && existing.id === want.id) {
                        summary.alreadyEquipped.push({ slot: slot, name: formatItemLabel(existing, dbItems) });
                        continue;
                    }
                    if (existing.bless === 'cursed') {
                        summary.skippedCursed.push({ slot: slot, name: formatItemLabel(existing, dbItems) });
                        continue;
                    }
                }

                // 優先於背包精準比對 sig；次之比對同 id 最高強化
                var pickIdx = -1;
                if (want.sig) {
                    for (var ii = 0; ii < p.inv.length; ii++) {
                        if (p.inv[ii] && canonicalSig(p.inv[ii], dbItems) === want.sig) { pickIdx = ii; break; }
                    }
                }
                if (pickIdx < 0) {
                    var bestEn = -999;
                    for (var ii2 = 0; ii2 < p.inv.length; ii2++) {
                        var cand = p.inv[ii2];
                        if (!cand || cand.id !== want.id) continue;
                        var ce = Number(cand.en) || 0;
                        if (ce > bestEn) { bestEn = ce; pickIdx = ii2; }
                    }
                }
                if (pickIdx < 0) {
                    summary.missing.push({ slot: slot, name: want.name || (dbItems[want.id] && dbItems[want.id].n) || want.id });
                    continue;
                }

                var invItem = p.inv[pickIdx];
                var def = dbItems[invItem.id];
                if (!callCheckCanEquip(invItem, p, dbItems, deps)) {
                    summary.skippedRule.push({ slot: slot, name: formatItemLabel(invItem, dbItems), reason: 'cannot_equip' });
                    continue;
                }

                // 唯一標記／耳環不可同名／戒指同款最多 2 顆檢查
                if (def && def.unique) {
                    var hasDupUnique = Object.keys(p.eq).some(function (k) {
                        return k !== slot && p.eq[k] && p.eq[k].id === invItem.id;
                    });
                    if (hasDupUnique) {
                        summary.skippedRule.push({ slot: slot, name: formatItemLabel(invItem, dbItems), reason: 'unique_conflict' });
                        continue;
                    }
                }
                if (slot === 'ear1' || slot === 'ear2') {
                    var otherEar = p.eq[slot === 'ear1' ? 'ear2' : 'ear1'];
                    if (otherEar && dbItems[otherEar.id] && def && dbItems[otherEar.id].n === def.n) {
                        summary.skippedRule.push({ slot: slot, name: formatItemLabel(invItem, dbItems), reason: 'duplicate_earring' });
                        continue;
                    }
                }
                if (slot === 'ring1' || slot === 'ring2' || slot === 'ring3' || slot === 'ring4') {
                    var sameRingCnt = ['ring1', 'ring2', 'ring3', 'ring4'].filter(function (rs) {
                        return rs !== slot && p.eq[rs] && p.eq[rs].id === invItem.id;
                    }).length;
                    if (sameRingCnt >= 2) {
                        summary.skippedRule.push({ slot: slot, name: formatItemLabel(invItem, dbItems), reason: 'ring_limit_2' });
                        continue;
                    }
                }

                // 雙手武器 ↔ 盾牌／副手武器、副手武器 ↔ 盾牌／臂甲互斥防詛咒檢查與安全退回
                if (slot === 'wpn' && isTwoHandedWeapon(invItem, dbItems, deps)) {
                    var hasNonArmguardShield = !!(p.eq.shield && !(dbItems[p.eq.shield.id] && dbItems[p.eq.shield.id].armguard));
                    if (hasNonArmguardShield && p.eq.shield.bless === 'cursed') {
                        summary.skippedCursed.push({ slot: 'shield', name: formatItemLabel(p.eq.shield, dbItems) });
                        continue;
                    }
                    if (p.eq.offwpn && p.eq.offwpn.bless === 'cursed') {
                        summary.skippedCursed.push({ slot: 'offwpn', name: formatItemLabel(p.eq.offwpn, dbItems) });
                        continue;
                    }
                    if (hasNonArmguardShield) {
                        var oldSh = p.eq.shield;
                        p.eq.shield = null;
                        mergeBackToInv(p, oldSh, dbItems, deps);
                    }
                    if (p.eq.offwpn) {
                        var oldOff2h = p.eq.offwpn;
                        p.eq.offwpn = null;
                        mergeBackToInv(p, oldOff2h, dbItems, deps);
                    }
                } else if (slot === 'shield' && !(def && def.armguard) && p.eq.wpn && isTwoHandedWeapon(p.eq.wpn, dbItems, deps)) {
                    if (p.eq.wpn.bless === 'cursed') {
                        summary.skippedCursed.push({ slot: 'wpn', name: formatItemLabel(p.eq.wpn, dbItems) });
                        continue;
                    }
                    var oldW = p.eq.wpn;
                    p.eq.wpn = null;
                    mergeBackToInv(p, oldW, dbItems, deps);
                }
                if (slot === 'offwpn' && p.eq.shield) {
                    if (p.eq.shield.bless === 'cursed') {
                        summary.skippedCursed.push({ slot: 'shield', name: formatItemLabel(p.eq.shield, dbItems) });
                        continue;
                    }
                    var oldSh2 = p.eq.shield;
                    p.eq.shield = null;
                    mergeBackToInv(p, oldSh2, dbItems, deps);
                } else if (slot === 'shield' && p.eq.offwpn) {
                    if (p.eq.offwpn.bless === 'cursed') {
                        summary.skippedCursed.push({ slot: 'offwpn', name: formatItemLabel(p.eq.offwpn, dbItems) });
                        continue;
                    }
                    var oldOff = p.eq.offwpn;
                    p.eq.offwpn = null;
                    mergeBackToInv(p, oldOff, dbItems, deps);
                }

                // 原子交換：先將目標槽舊裝備退回背包，再從背包取出 1 件穿上
                if (p.eq[slot]) {
                    var prevEq = p.eq[slot];
                    p.eq[slot] = null;
                    mergeBackToInv(p, prevEq, dbItems, deps);
                }
                // 重新定位背包索引（mergeBackToInv 可能已調整陣列）
                var curIdx = p.inv.indexOf(invItem);
                if (curIdx < 0) {
                    failReason = 'inventory_index_lost';
                    throw new Error(failReason);
                }
                var curQty = itemQty(invItem);
                var keepUid = (curQty <= 1 && invItem.uid) ? invItem.uid : callUid(deps);
                var equippedCopy = Object.assign({}, invItem, { cnt: 1, uid: keepUid });
                equippedCopy.junk = false;
                delete equippedCopy.junkSince;
                delete equippedCopy._autoSellQty;
                delete equippedCopy._ruleJunk;
                equippedCopy._userKeep = true;

                var remain = itemQty(invItem) - 1;
                if (remain <= 0) p.inv.splice(curIdx, 1);
                else invItem.cnt = remain;

                p.eq[slot] = equippedCopy;
                summary.switched.push({ slot: slot, name: formatItemLabel(equippedCopy, dbItems) });
            }

            if (meta && meta.presetId) {
                var stW = ensureStoreWritable(p);
                stW.activeId = meta.presetId;
                if (meta.alsoSaveAsPreset) {
                    var slotsSnap = {};
                    for (var sk = 0; sk < GEAR_SLOTS.length; sk++) {
                        var kSl = GEAR_SLOTS[sk];
                        var kIt = p.eq[kSl];
                        if (!kIt || isVirtualArrow(kIt)) continue;
                        slotsSnap[kSl] = { id: String(kIt.id), sig: canonicalSig(kIt, dbItems), name: formatItemLabel(kIt, dbItems) };
                    }
                    var sp = DEFAULT_PRESET_SPECS.find(function (x) { return x.id === meta.presetId; });
                    stW.presets[meta.presetId] = {
                        id: meta.presetId,
                        name: (meta.presetName || (sp && sp.name) || meta.presetId),
                        focus: sp ? sp.focus : 'farm',
                        slots: slotsSnap,
                        savedAt: Date.now()
                    };
                }
            }

            var savedRes = callPostEquipHooks(p, deps);
            var countAfter = countTotalNonVirtualItems(p);
            if (countAfter !== countBefore) {
                failReason = 'item_conservation_violation';
                throw new Error('item_conservation_violation:' + countBefore + '->' + countAfter);
            }
            if (savedRes === false) {
                failReason = 'save_failed';
                throw new Error(failReason);
            }
            return true;
        }, deps);

        if (!txOk) {
            return { ok: false, reason: failReason || 'transaction_failed' };
        }
        callUiRefresh(deps);
        return {
            ok: true,
            switchedCount: summary.switched.length,
            alreadyCount: summary.alreadyEquipped.length,
            missingCount: summary.missing.length,
            skippedCursedCount: summary.skippedCursed.length,
            skippedRuleCount: summary.skippedRule.length,
            summary: summary
        };
    }

    async function applyPreset(presetId, deps) {
        if (!isEnabled(deps)) return { ok: false, reason: 'disabled' };
        var p = getLivePlayer(deps);
        if (!p || !p.cls) return { ok: false, reason: 'no_loaded_character' };
        var store = normalizeStore(p);
        var preset = store.presets[presetId];
        if (!preset || !preset.slots || !Object.keys(preset.slots).length) {
            return { ok: false, reason: 'preset_not_saved' };
        }
        return await applySlotMapAtomic(preset.slots, { presetId: presetId }, deps);
    }

    function scoreItemForFocus(item, def, focus) {
        if (!item || !def) return -999999;
        var en = Number(item.en) || 0;
        var acBonus = Math.abs(Number(def.ac) || 0) + (def.type === 'arm' ? Math.max(0, en) : 0);
        var mrVal = (Number(def.mr) || 0) + (def.mrPerEn ? Math.max(0, en) * Number(def.mrPerEn) : 0);
        var resE = Number(def.resEarth) || 0;
        var resW = Number(def.resWater) || 0;
        var resWi = Number(def.resWind) || 0;
        var resF = Number(def.resFire) || 0;
        var dmgScore = (Number(def.dmgS) || 0) + (Number(def.dmgL) || 0) + (Number(def.hit) || 0) * 1.4
            + ((Number(def.dmg) || 0) + (Number(def.dmgBonus) || 0)) * 2.5 + (Number(def.sp) || 0) * 6 + Math.max(0, en) * 2.2
            + (item.bless === true ? 4 : 0) + (item.anc ? 6 : 0);
        if (focus === 'earth') return resE * 100 + mrVal * 1.5 + acBonus * 1.2 + dmgScore * 0.25;
        if (focus === 'water') return resW * 100 + mrVal * 1.5 + acBonus * 1.2 + dmgScore * 0.25;
        if (focus === 'wind')  return resWi * 100 + mrVal * 1.5 + acBonus * 1.2 + dmgScore * 0.25;
        if (focus === 'fire')  return resF * 100 + mrVal * 1.5 + acBonus * 1.2 + dmgScore * 0.25;
        if (focus === 'mr')    return mrVal * 40 + acBonus * 2.0 + (resE + resW + resWi + resF) * 2 + dmgScore * 0.2;
        return dmgScore * 4 + acBonus * 2.5 + mrVal * 0.8 + (resE + resW + resWi + resF) * 0.5;
    }

    /**
     * 純唯讀抗性／練功自動配裝推薦（絕不修改 player）
     */
    function recommendPresetLoadout(focus, p, deps) {
        var pl = p || getLivePlayer(deps);
        if (!pl || !pl.cls) return { ok: false, reason: 'no_loaded_character', slots: {}, changes: [] };
        var dbItems = getDbItems(deps);
        var unlocked = getUnlockedSlotsForPlayer(pl);
        var pool = [];
        var eq = pl.eq || {};
        for (var i = 0; i < GEAR_SLOTS.length; i++) {
            var sl = GEAR_SLOTS[i];
            var e = eq[sl];
            if (e && !isVirtualArrow(e) && callCheckCanEquip(e, pl, dbItems, deps)) {
                pool.push({ item: e, def: dbItems[e.id], fromEq: sl, qty: 1, sig: canonicalSig(e, dbItems) });
            }
        }
        var inv = Array.isArray(pl.inv) ? pl.inv : [];
        for (var j = 0; j < inv.length; j++) {
            var iv = inv[j];
            if (!iv || isVirtualArrow(iv)) continue;
            if (!callCheckCanEquip(iv, pl, dbItems, deps)) continue;
            pool.push({ item: iv, def: dbItems[iv.id], fromEq: null, qty: itemQty(iv), sig: canonicalSig(iv, dbItems) });
        }

        function candidatesForSlot(slot) {
            return pool.filter(function (c) {
                if (c.qty <= 0 || !c.def) return false;
                if (slot === 'wpn') return c.def.type === 'wpn' && !c.def.isArrow;
                if (slot === 'offwpn') return false; // 副手雙斧留給戰士原裝備，不自動覆蓋
                if (slot.indexOf('ring') === 0) return c.def.slot === 'ring';
                if (slot.indexOf('ear') === 0) return c.def.slot === 'ear';
                return c.def.slot === slot;
            }).sort(function (a, b) {
                var diff = scoreItemForFocus(b.item, b.def, focus) - scoreItemForFocus(a.item, a.def, focus);
                if (Math.abs(diff) > 1e-6) return diff;
                return (a.fromEq === slot ? -1 : (b.fromEq === slot ? 1 : 0));
            });
        }

        var chosen = {};
        var usedIds = {};
        var usedEarNames = {};
        var ringIdCounts = {};
        var changes = [];

        for (var si = 0; si < unlocked.length; si++) {
            var slot = unlocked[si];
            if (slot === 'offwpn') continue;
            // 若原槽被詛咒，維持原裝備不動
            if (eq[slot] && eq[slot].bless === 'cursed') {
                chosen[slot] = { id: eq[slot].id, sig: canonicalSig(eq[slot], dbItems), name: formatItemLabel(eq[slot], dbItems) };
                continue;
            }
            // 若主手已選雙手武器（含戰士巨斧精通判定），盾牌位只允許臂甲
            var wpnIs2H = !!(chosen.wpn && isTwoHandedWeapon({ id: chosen.wpn.id }, dbItems, deps));
            var cands = candidatesForSlot(slot);
            var picked = null;
            for (var ci = 0; ci < cands.length; ci++) {
                var c = cands[ci];
                if (slot === 'shield' && wpnIs2H && !c.def.armguard) continue;
                if (c.def.unique && usedIds[c.item.id]) continue;
                if ((slot === 'ear1' || slot === 'ear2') && usedEarNames[c.def.n]) continue;
                if (slot.indexOf('ring') === 0 && (ringIdCounts[c.item.id] || 0) >= 2) continue;
                picked = c;
                break;
            }
            if (!picked) continue;
            picked.qty -= 1;
            usedIds[picked.item.id] = (usedIds[picked.item.id] || 0) + 1;
            if (slot === 'ear1' || slot === 'ear2') usedEarNames[picked.def.n] = true;
            if (slot.indexOf('ring') === 0) ringIdCounts[picked.item.id] = (ringIdCounts[picked.item.id] || 0) + 1;
            chosen[slot] = { id: String(picked.item.id), sig: picked.sig, name: formatItemLabel(picked.item, dbItems) };

            var curEq = eq[slot];
            var curSig = curEq ? canonicalSig(curEq, dbItems) : '';
            if (curSig !== picked.sig) {
                changes.push({
                    slot: slot,
                    slotLabel: SLOT_LABELS[slot] || slot,
                    fromName: curEq ? formatItemLabel(curEq, dbItems) : '（空）',
                    toName: chosen[slot].name
                });
            }
        }

        // 估算推薦套裝的 4 抗與 MR 總和（純裝備基礎值）
        var statsSum = { resEarth: 0, resWater: 0, resWind: 0, resFire: 0, mr: 0 };
        Object.keys(chosen).forEach(function (sl) {
            var d = dbItems[chosen[sl].id];
            if (!d) return;
            statsSum.resEarth += Number(d.resEarth) || 0;
            statsSum.resWater += Number(d.resWater) || 0;
            statsSum.resWind += Number(d.resWind) || 0;
            statsSum.resFire += Number(d.resFire) || 0;
            statsSum.mr += Number(d.mr) || 0;
        });

        return {
            ok: true,
            focus: focus,
            slots: chosen,
            changes: changes,
            changeCount: changes.length,
            gearResistSum: statsSum
        };
    }

    async function applyRecommendedLoadout(focus, alsoSaveAsPreset, deps) {
        var p = getLivePlayer(deps);
        var rec = recommendPresetLoadout(focus, p, deps);
        if (!rec.ok) return rec;
        var sp = DEFAULT_PRESET_SPECS.find(function (s) { return s.focus === focus; });
        return await applySlotMapAtomic(rec.slots, {
            presetId: sp ? sp.id : focus,
            presetName: sp ? sp.name : focus,
            alsoSaveAsPreset: !!alsoSaveAsPreset
        }, deps);
    }

    function getRecommendedPresetIdForBoss(bossId) {
        return BOSS_RECOMMENDED_PRESET[bossId] || 'farm';
    }

    /**
     * v5.8.0 每王裝備方案記憶：優先回傳該角色上次打這隻王使用的方案 ID（純唯讀，不自動換裝）
     */
    function getPreferredPresetIdForBoss(bossId, p, deps) {
        var pl = p || getLivePlayer(deps);
        var store = normalizeStore(pl);
        var remembered = (bossId && store.bossMemory) ? store.bossMemory[bossId] : '';
        var valid = remembered && DEFAULT_PRESET_SPECS.some(function (sp) { return sp.id === remembered; });
        return {
            presetId: valid ? remembered : getRecommendedPresetIdForBoss(bossId),
            isRemembered: !!valid
        };
    }

    function rememberBossPreset(bossId, presetId, deps) {
        if (!isEnabled(deps) || !bossId || !presetId) return { ok: false, reason: 'invalid_args' };
        var valid = DEFAULT_PRESET_SPECS.some(function (sp) { return sp.id === presetId; });
        if (!valid) return { ok: false, reason: 'invalid_preset' };
        var gate = checkWriterGate(deps);
        if (!gate.ok) return gate;
        var p = getLivePlayer(deps);
        if (!p || !p.cls) return { ok: false, reason: 'no_loaded_character' };
        var st = ensureStoreWritable(p);
        if (st.bossMemory[bossId] === presetId) return { ok: true, unchanged: true, bossId: bossId, presetId: presetId };
        st.bossMemory[bossId] = presetId;
        try {
            var saveFn = (deps && typeof deps.saveGame === 'function') ? deps.saveGame : (typeof saveGame === 'function' ? saveGame : null);
            if (saveFn) saveFn();
        } catch (e) {}
        return { ok: true, bossId: bossId, presetId: presetId };
    }

    return {
        TOGGLE_ID: TOGGLE_ID,
        GEAR_SLOTS: GEAR_SLOTS,
        SLOT_LABELS: SLOT_LABELS,
        DEFAULT_PRESET_SPECS: DEFAULT_PRESET_SPECS,
        BOSS_RECOMMENDED_PRESET: BOSS_RECOMMENDED_PRESET,
        isEnabled: isEnabled,
        listPresets: listPresets,
        saveCurrentAsPreset: saveCurrentAsPreset,
        applyPreset: applyPreset,
        applySlotMapAtomic: applySlotMapAtomic,
        scoreItemForFocus: scoreItemForFocus,
        recommendPresetLoadout: recommendPresetLoadout,
        applyRecommendedLoadout: applyRecommendedLoadout,
        getRecommendedPresetIdForBoss: getRecommendedPresetIdForBoss,
        getPreferredPresetIdForBoss: getPreferredPresetIdForBoss,
        rememberBossPreset: rememberBossPreset,
        countTotalNonVirtualItems: countTotalNonVirtualItems
    };
});
