/**
 * mod/mod-sandbox-rules.js — v2.2.0 (MOD-09) 自由魔改獨立沙盒與正式存檔隔離引擎
 *
 * - 無 DOM 依賴純邏輯核心（UMD：Node 單元測試與瀏覽器共用）
 * - 單向深拷貝遊戲資料鍵至 mod_sandbox_v1__* 獨立空間，正式存檔 0% 污染
 * - 退出沙盒時僅刪除沙盒鍵與狀態旗標，嚴禁任何反向寫回正式存檔
 * - 嚴守 AFK_TOGGLES 逃生門契約，關閉或未啟用沙盒時所有倍率嚴格回傳 1× 基準
 *   （開關只管倍率；沙盒一旦啟動，資料隔離與退出條不受開關影響，否則關掉開關就會半新半舊地寫進正式存檔）
 */
(function (root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    if (root && typeof window !== 'undefined') {
        root.MOD_SANDBOX_RULES = api;
        try {
            if (typeof document !== 'undefined' && api && typeof api.installBrowserHooks === 'function') {
                api.installBrowserHooks();
            }
        } catch (e) {
            try { console.warn('[MOD_SANDBOX_RULES] installBrowserHooks 異常:', e); } catch (_) {}
        }
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOGGLE_ID = 'mod_sandbox_rules';
    var SANDBOX_PREFIX = 'mod_sandbox_v1__';
    var STATE_KEY = 'mod_sandbox_v1_state';
    var RULES_KEY = 'mod_sandbox_v1_rules';

    var DEFAULT_RULES = Object.freeze({
        enabled: false,
        expMult: 1,
        goldMult: 1,
        dropMult: 1,
        enhanceBonusPct: 0,
        mobPowerMult: 1,
        offlineCapHours: 24
    });

    var BASELINE_RATES = Object.freeze({
        expMult: 1,
        goldMult: 1,
        dropMult: 1,
        enhanceBonusPct: 0,
        mobPowerMult: 1,
        offlineCapHours: 24
    });

    var RULE_LIMITS = Object.freeze({
        expMult: [0.5, 20.0],
        goldMult: [0.5, 20.0],
        dropMult: [0.5, 10.0],
        enhanceBonusPct: [0, 50],
        mobPowerMult: [0.2, 5.0],
        offlineCapHours: [24, 168]
    });

    function isEnabled() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    function clampField(rawVal, key) {
        var lim = RULE_LIMITS[key];
        var dft = DEFAULT_RULES[key];
        if (rawVal === null || rawVal === undefined || rawVal === '') return dft;
        var n = Number(rawVal);
        if (!Number.isFinite(n)) return dft;
        if (key === 'enhanceBonusPct' || key === 'offlineCapHours') {
            n = Math.round(n);
        }
        return Math.min(lim[1], Math.max(lim[0], n));
    }

    function clampRules(input) {
        var src = (input && typeof input === 'object') ? input : {};
        return {
            enabled: src.enabled === true,
            expMult: clampField(src.expMult, 'expMult'),
            goldMult: clampField(src.goldMult, 'goldMult'),
            dropMult: clampField(src.dropMult, 'dropMult'),
            enhanceBonusPct: clampField(src.enhanceBonusPct, 'enhanceBonusPct'),
            mobPowerMult: clampField(src.mobPowerMult, 'mobPowerMult'),
            offlineCapHours: clampField(src.offlineCapHours, 'offlineCapHours')
        };
    }

    function getEffectiveRates(rules, opts) {
        var o = (opts && typeof opts === 'object') ? opts : {};
        if (!isEnabled() || o.sandboxActive === false) {
            return Object.assign({}, BASELINE_RATES);
        }
        var c = clampRules(rules);
        if (!c.enabled) {
            return Object.assign({}, BASELINE_RATES);
        }
        return {
            expMult: c.expMult,
            goldMult: c.goldMult,
            dropMult: c.dropMult,
            enhanceBonusPct: c.enhanceBonusPct,
            mobPowerMult: c.mobPowerMult,
            offlineCapHours: c.offlineCapHours
        };
    }

    function clamp01(x) {
        var n = Number(x);
        if (!Number.isFinite(n)) return 0;
        return Math.min(1, Math.max(0, n));
    }

    function effectiveSuccessProb(baseP, bonusPct) {
        var b = clamp01(baseP);
        var pct = clampField(bonusPct, 'enhanceBonusPct');
        return +clamp01(b + pct / 100).toFixed(6);
    }

    function adjustEnhanceRoll(r, bonusPct) {
        var raw = Number(r);
        if (!Number.isFinite(raw)) raw = 0.5;
        var pct = clampField(bonusPct, 'enhanceBonusPct');
        return Math.min(0.999999, Math.max(0, raw - pct / 100));
    }

    // v6.0.3 P1-2：改為遊戲進度鍵預設隔離，僅逐鍵列明「跨分頁寫入鎖／沙盒自身控制鍵／純介面偏好」例外，
    // 確保守城帳本、傲慢之塔帳本、連戰待領、智慧掛機與未來新增 mod_* 進度鍵 100% 自動隔離不污染正式存檔。
    var SHARED_COORD_KEYS = Object.freeze({
        mod_private_write_epoch_v1: true,
        mod_private_mode_meta_v1: true
    });
    var UI_PREF_EXCEPT_RE = /^(fb5_sfx|fb5_bgm|mod_wb_last_tab_v1|mod_audio_.*|mod_comfort_.*|mod_ui_.*|mod_rpg_(quality|muted|zoom|bgm|sfx).*|afk_toggles.*)$/;
    var AFK_STATE_KEY_RE = /^afk_(ts|map|pride|obl|hist)_/;

    function isGameStateKey(k) {
        var s = String(k || '');
        if (!s) return false;
        // 沙盒自身控制鍵與沙盒前綴、跨分頁寫入權／模式協調鍵永不重新導向
        if (s === STATE_KEY || s === RULES_KEY || s.indexOf(SANDBOX_PREFIX) === 0) return false;
        if (SHARED_COORD_KEYS[s] || s.indexOf('fb5_tab_lock') === 0) return false;
        // 純介面偏好與外掛開關維持全域
        if (UI_PREF_EXCEPT_RE.test(s)) return false;
        // 所有 mod_* 進度鍵（討伐／守城／傲慢之塔／連戰待領／智慧掛機／小隊／軍團／未來新系統）預設全部隔離
        if (/^mod_/.test(s)) return true;
        if (AFK_STATE_KEY_RE.test(s)) return true;
        if (/^afk_/.test(s)) return false;
        if (/^lineage_/.test(s)) return true;
        if (/^fb5_/.test(s)) return true;
        return false;
    }

    function listStorageKeys(storage) {
        var keys = [];
        if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') return keys;
        for (var i = 0; i < storage.length; i++) {
            var k = storage.key(i);
            if (k != null) keys.push(String(k));
        }
        return keys;
    }

    function isSandboxActive(storage) {
        if (!storage || typeof storage.getItem !== 'function') return false;
        try {
            var raw = storage.getItem(STATE_KEY);
            if (!raw) return false;
            var parsed = JSON.parse(raw);
            return !!(parsed && parsed.active === true);
        } catch (e) {
            return false;
        }
    }

    /**
     * 單向深拷貝遊戲資料鍵至獨立沙盒命名空間（對正式鍵只讀不寫）
     */
    function enterSandbox(storage, slot, nowMs) {
        if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
            return { ok: false, reason: 'invalid_storage' };
        }
        if (isSandboxActive(storage)) {
            return { ok: false, reason: 'already_active' };
        }

        var allKeys = listStorageKeys(storage);
        // 清理任何上次異常殘留的沙盒鍵
        for (var ci = 0; ci < allKeys.length; ci++) {
            if (allKeys[ci].indexOf(SANDBOX_PREFIX) === 0 && typeof storage.removeItem === 'function') {
                storage.removeItem(allKeys[ci]);
            }
        }

        var writtenKeys = [];
        try {
            for (var i = 0; i < allKeys.length; i++) {
                var k = allKeys[i];
                if (!isGameStateKey(k)) continue;
                var val = storage.getItem(k);
                if (val == null) continue;
                var sbKey = SANDBOX_PREFIX + k;
                storage.setItem(sbKey, String(val));
                writtenKeys.push(sbKey);
            }
            var stateObj = {
                active: true,
                slot: slot != null ? slot : 1,
                enteredAt: Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now(),
                keyCount: writtenKeys.length
            };
            storage.setItem(STATE_KEY, JSON.stringify(stateObj));
            return { ok: true, keyCount: writtenKeys.length };
        } catch (err) {
            // 配額不足或寫入失敗：原子性回滾所有已寫入之沙盒鍵與狀態旗標
            for (var ri = 0; ri < writtenKeys.length; ri++) {
                try { if (typeof storage.removeItem === 'function') storage.removeItem(writtenKeys[ri]); } catch (e2) {}
            }
            try { if (typeof storage.removeItem === 'function') storage.removeItem(STATE_KEY); } catch (e3) {}
            return { ok: false, reason: 'quota' };
        }
    }

    /**
     * 退出沙盒：僅移除沙盒狀態旗標與複製鍵，嚴禁反向寫回任何正式存檔鍵
     */
    function exitSandbox(storage) {
        if (!storage || typeof storage.removeItem !== 'function') {
            return { ok: false, reason: 'invalid_storage' };
        }
        var wasActive = isSandboxActive(storage);
        var allKeys = listStorageKeys(storage);
        var removed = 0;
        for (var i = 0; i < allKeys.length; i++) {
            var k = allKeys[i];
            if (k.indexOf(SANDBOX_PREFIX) === 0 || k === STATE_KEY) {
                storage.removeItem(k);
                removed += 1;
            }
        }
        if (!wasActive && removed === 0) {
            return { ok: true, wasActive: false, removed: 0 };
        }
        return { ok: true, wasActive: wasActive, removed: removed };
    }

    /**
     * 儲存隔離轉接器：沙盒啟動時，遊戲資料鍵的讀寫一律重導向至獨立沙盒命名空間
     */
    function createGuardedStorage(storage) {
        return {
            getItem: function (key) {
                var k = String(key || '');
                var targetKey = (isSandboxActive(storage) && isGameStateKey(k)) ? (SANDBOX_PREFIX + k) : k;
                return storage.getItem(targetKey);
            },
            setItem: function (key, value) {
                var k = String(key || '');
                var targetKey = (isSandboxActive(storage) && isGameStateKey(k)) ? (SANDBOX_PREFIX + k) : k;
                return storage.setItem(targetKey, value);
            },
            removeItem: function (key) {
                var k = String(key || '');
                var targetKey = (isSandboxActive(storage) && isGameStateKey(k)) ? (SANDBOX_PREFIX + k) : k;
                return storage.removeItem(targetKey);
            }
        };
    }

    // ── 瀏覽器執行層 ──────────────────────────────────────────────────
    var redirectOn = false;
    var exiting = false;
    var hooksInstalled = false;
    var currentRules = clampRules(DEFAULT_RULES);

    function isDesktopFileStore() {
        return typeof _FS !== 'undefined' && !!_FS;
    }

    function loadRulesFromStorage() {
        try {
            if (typeof localStorage === 'undefined') return;
            var raw = localStorage.getItem(RULES_KEY);
            if (raw) currentRules = clampRules(JSON.parse(raw));
        } catch (e) {}
    }

    function saveRulesToStorage() {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(RULES_KEY, JSON.stringify(currentRules));
            }
        } catch (e) {}
    }

    function installStorageRedirect() {
        if (typeof Storage === 'undefined' || !Storage.prototype || Storage.prototype.__modSandboxPatched) return;
        var origGet = Storage.prototype.getItem;
        var origSet = Storage.prototype.setItem;
        var origRemove = Storage.prototype.removeItem;
        var origClear = Storage.prototype.clear;

        Storage.prototype.getItem = function (key) {
            var k = String(key || '');
            if (typeof root.localStorage !== 'undefined' && this === root.localStorage && redirectOn && isGameStateKey(k)) {
                return origGet.call(this, SANDBOX_PREFIX + k);
            }
            return origGet.call(this, key);
        };

        Storage.prototype.setItem = function (key, value) {
            var k = String(key || '');
            if (typeof root.localStorage !== 'undefined' && this === root.localStorage && redirectOn && isGameStateKey(k)) {
                if (exiting) return; // 退出重整期間凍結遊戲寫入，不污染正式鍵也不殘留
                return origSet.call(this, SANDBOX_PREFIX + k, value);
            }
            return origSet.call(this, key, value);
        };

        Storage.prototype.removeItem = function (key) {
            var k = String(key || '');
            if (typeof root.localStorage !== 'undefined' && this === root.localStorage && redirectOn && isGameStateKey(k)) {
                if (exiting) return;
                return origRemove.call(this, SANDBOX_PREFIX + k);
            }
            return origRemove.call(this, key);
        };

        Storage.prototype.clear = function () {
            if (typeof root.localStorage !== 'undefined' && this === root.localStorage && redirectOn) {
                if (exiting) return;
                var toDel = [];
                for (var i = 0; i < this.length; i++) {
                    var k = this.key(i);
                    if (typeof k === 'string' && k.indexOf(SANDBOX_PREFIX) === 0) toDel.push(k);
                }
                for (var j = 0; j < toDel.length; j++) origRemove.call(this, toDel[j]);
                return;
            }
            return origClear.call(this);
        };

        Storage.prototype.__modSandboxPatched = true;
    }

    function getActiveRatesInBrowser() {
        return getEffectiveRates(currentRules, { sandboxActive: redirectOn });
    }

    function installGameplayRateHooks() {
        if (typeof window === 'undefined') return;

        if (typeof window.getExpGainMult === 'function' && !window.getExpGainMult.__modSandbox) {
            var origExp = window.getExpGainMult;
            window.getExpGainMult = function () {
                var base = origExp.apply(this, arguments);
                var rates = getActiveRatesInBrowser();
                return base * rates.expMult;
            };
            window.getExpGainMult.__modSandbox = true;
        }

        if (typeof window.monsterGoldRange === 'function' && !window.monsterGoldRange.__modSandbox) {
            var origGold = window.monsterGoldRange;
            window.monsterGoldRange = function () {
                var res = origGold.apply(this, arguments);
                var rates = getActiveRatesInBrowser();
                if (!res || rates.goldMult === 1) return res;
                var nextMin = Math.max(1, Math.floor((Number(res.min) || 1) * rates.goldMult));
                var nextMax = Math.max(nextMin, Math.floor((Number(res.max) || nextMin) * rates.goldMult));
                return Object.assign({}, res, { min: nextMin, max: nextMax });
            };
            window.monsterGoldRange.__modSandbox = true;
        }

        if (typeof window.classicDropMult === 'function' && !window.classicDropMult.__modSandbox) {
            var origDrop = window.classicDropMult;
            window.classicDropMult = function () {
                var base = origDrop.apply(this, arguments);
                var rates = getActiveRatesInBrowser();
                return base * rates.dropMult;
            };
            window.classicDropMult.__modSandbox = true;
        }

        if (typeof window.enhanceOutcomeFromRoll === 'function' && !window.enhanceOutcomeFromRoll.__modSandbox) {
            var origEnh = window.enhanceOutcomeFromRoll;
            window.enhanceOutcomeFromRoll = function (type, safe, en, r) {
                var rates = getActiveRatesInBrowser();
                if (rates.enhanceBonusPct <= 0 || Number(en) < Number(safe)) {
                    return origEnh.apply(this, arguments);
                }
                var adjR = adjustEnhanceRoll(r, rates.enhanceBonusPct);
                return origEnh.call(this, type, safe, en, adjR);
            };
            window.enhanceOutcomeFromRoll.__modSandbox = true;
        }

        if (typeof window.spawnMob === 'function' && !window.spawnMob.__modSandbox) {
            var origSpawn = window.spawnMob;
            window.spawnMob = function (idx) {
                var res = origSpawn.apply(this, arguments);
                try {
                    var rates = getActiveRatesInBrowser();
                    if (rates.mobPowerMult !== 1 && typeof mapState !== 'undefined' && mapState && Array.isArray(mapState.mobs)) {
                        var m = mapState.mobs[idx];
                        if (m && !m.__modSandboxScaled) {
                            m.__modSandboxScaled = true;
                            m.hp = Math.max(1, Math.round((Number(m.hp) || 1) * rates.mobPowerMult));
                            m.curHp = Math.max(1, Math.round((Number(m.curHp) || m.hp) * rates.mobPowerMult));
                        }
                    }
                } catch (e) {}
                return res;
            };
            window.spawnMob.__modSandbox = true;
        }
    }

    function injectSandboxBanner() {
        if (typeof document === 'undefined' || !document.body) return;
        if (document.getElementById('mod-sandbox-banner')) return;
        var banner = document.createElement('div');
        banner.id = 'mod-sandbox-banner';
        banner.style.cssText = 'position:fixed;top:calc(4px + var(--orig-bar-h, 0px));left:50%;transform:translateX(-50%);z-index:125000;max-width:92vw;font-size:12px;background:rgba(88,28,135,0.94);color:#f3e8ff;border:1px solid #c084fc;border-radius:10px;padding:6px 12px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;box-shadow:0 6px 20px rgba(0,0,0,0.55);font-family:system-ui,-apple-system,"Microsoft JhengHei",sans-serif';
        banner.innerHTML = [
            '<span>🧪 <strong>獨立魔改沙盒運行中</strong>（進度與倍率不影響正式存檔）</span>',
            '<button id="mod-sandbox-banner-exit" style="background:#be123c;color:#fff;border:1px solid #fda4af;border-radius:6px;padding:3px 9px;cursor:pointer;font-size:11px;font-weight:700">🚪 退出沙盒並恢復正式存檔</button>'
        ].join('');
        document.body.appendChild(banner);
        banner.querySelector('#mod-sandbox-banner-exit').addEventListener('click', function () {
            exitSandboxInBrowser();
        });
    }

    async function enterSandboxInBrowser() {
        if (isDesktopFileStore()) {
            return { ok: false, reason: 'desktop_unsupported' };
        }
        if (typeof localStorage === 'undefined') {
            return { ok: false, reason: 'no_storage' };
        }
        if (root.MOD_RUNTIME && typeof root.MOD_RUNTIME.canWriteNow === 'function') {
            var gateIn = root.MOD_RUNTIME.canWriteNow();
            if (!gateIn || !gateIn.ok) {
                return { ok: false, reason: (gateIn && gateIn.reason) || 'read_only_tab' };
            }
        }
        if (root.MOD_SNAPSHOTS && typeof root.MOD_SNAPSHOTS.createSnapshot === 'function') {
            try {
                var snapRes = await root.MOD_SNAPSHOTS.createSnapshot('魔改沙盒進入前自動備份');
                if (snapRes && snapRes.ok === false) {
                    return { ok: false, reason: 'snapshot_failed' };
                }
            } catch (e) {
                return { ok: false, reason: 'snapshot_failed' };
            }
        }
        var slot = (typeof currentSlot !== 'undefined') ? currentSlot : 1;
        var res = enterSandbox(localStorage, slot, Date.now());
        if (res && res.ok && typeof location !== 'undefined') {
            location.reload();
        }
        return res;
    }

    function exitSandboxInBrowser() {
        if (typeof localStorage === 'undefined') {
            return { ok: false, reason: 'no_storage' };
        }
        if (root.MOD_RUNTIME && typeof root.MOD_RUNTIME.canWriteNow === 'function') {
            var gateOut = root.MOD_RUNTIME.canWriteNow();
            if (!gateOut || !gateOut.ok) {
                return { ok: false, reason: (gateOut && gateOut.reason) || 'read_only_tab' };
            }
        }
        exiting = true;
        var res = exitSandbox(localStorage);
        if (typeof location !== 'undefined') {
            location.reload();
        }
        return res;
    }

    function installBrowserHooks() {
        if (hooksInstalled || typeof window === 'undefined') return;
        hooksInstalled = true;

        if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
            root.AFK_TOGGLES.register({
                id: TOGGLE_ID,
                name: '自由魔改獨立沙盒',
                desc: '於獨立沙盒自由調整經驗、金幣、掉落率與強化倍率（不影響正式進度）',
                group: '遊戲玩法',
                def: true
            });
        }

        loadRulesFromStorage();

        if (!isDesktopFileStore() && typeof localStorage !== 'undefined' && isSandboxActive(localStorage)) {
            redirectOn = true;
            installStorageRedirect();
            if (typeof document !== 'undefined') {
                if (document.readyState === 'loading') {
                    document.addEventListener('DOMContentLoaded', function () {
                        installGameplayRateHooks();
                        injectSandboxBanner();
                    }, { once: true });
                } else {
                    installGameplayRateHooks();
                    injectSandboxBanner();
                }
            }
        }
    }

    return {
        SANDBOX_PREFIX: SANDBOX_PREFIX,
        STATE_KEY: STATE_KEY,
        RULES_KEY: RULES_KEY,
        DEFAULT_RULES: DEFAULT_RULES,
        BASELINE_RATES: BASELINE_RATES,
        RULE_LIMITS: RULE_LIMITS,
        clampRules: clampRules,
        getEffectiveRates: getEffectiveRates,
        clamp01: clamp01,
        effectiveSuccessProb: effectiveSuccessProb,
        adjustEnhanceRoll: adjustEnhanceRoll,
        isGameStateKey: isGameStateKey,
        isSandboxActive: isSandboxActive,
        enterSandbox: enterSandbox,
        exitSandbox: exitSandbox,
        createGuardedStorage: createGuardedStorage,
        installBrowserHooks: installBrowserHooks,
        enterSandboxInBrowser: enterSandboxInBrowser,
        exitSandboxInBrowser: exitSandboxInBrowser,
        isActive: function () {
            return redirectOn || (typeof localStorage !== 'undefined' && isSandboxActive(localStorage));
        },
        getRules: function () { return Object.assign({}, currentRules); },
        setRules: function (patch) {
            currentRules = clampRules(Object.assign({}, currentRules, patch || {}));
            saveRulesToStorage();
            return Object.assign({}, currentRules);
        },
        resetRules: function () {
            currentRules = clampRules(DEFAULT_RULES);
            saveRulesToStorage();
            return Object.assign({}, currentRules);
        }
    };
});
