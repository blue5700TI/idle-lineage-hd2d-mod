/**
 * mod/mod-ui-preset.js — v3.0-Phase1 首次預設還原原廠《天堂 1》圖框視窗
 *
 * 載入順序排在 afk-toggles.js 正後方、afk-statlist.js / afk-eqlist.js 之前：
 *   - 僅於首次尚未套用過本預設且玩家未曾手動設定對應開關時，
 *     預設關閉 statlist（還原原廠 assets/ui/能力.png）與 eqlist（還原原廠 EQ UI 紙娃娃裝備窗）。
 *   - invlist 維持預設開啟（大背包條列式閱讀），後續搭配 mod-theme-lineage.js 換裝為古銅石槽風。
 *   - 一旦寫入 mod_classic_ui_preset_v1 旗標，日後玩家手動切換任何開關皆永久尊重不覆蓋。
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_UI_PRESET = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[mod-ui-preset] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var PRESET_KEY = 'mod_classic_ui_preset_v1';
    var DEFAULT_OFF_IDS = Object.freeze(['statlist', 'eqlist']);

    function applyClassicUiPreset(storage, toggles) {
        if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
            return { applied: false, reason: 'unavailable', changed: [] };
        }
        if (!toggles || typeof toggles.set !== 'function') {
            return { applied: false, reason: 'unavailable', changed: [] };
        }
        try {
            if (storage.getItem(PRESET_KEY) === '1') {
                return { applied: false, reason: 'already_applied', changed: [] };
            }
            var changed = [];
            for (var i = 0; i < DEFAULT_OFF_IDS.length; i++) {
                var id = DEFAULT_OFF_IDS[i];
                if (storage.getItem('afk_toggle_' + id) === null) {
                    toggles.set(id, false);
                    changed.push(id);
                }
            }
            storage.setItem(PRESET_KEY, '1');
            return { applied: true, changed: changed };
        } catch (e) {
            return { applied: false, reason: 'storage_error', changed: [] };
        }
    }

    if (typeof window !== 'undefined') {
        try {
            if (typeof localStorage !== 'undefined' && root && root.AFK_TOGGLES) {
                applyClassicUiPreset(localStorage, root.AFK_TOGGLES);
            }
        } catch (e) {}
    }

    return {
        PRESET_KEY: PRESET_KEY,
        DEFAULT_OFF_IDS: DEFAULT_OFF_IDS,
        applyClassicUiPreset: applyClassicUiPreset
    };
});
