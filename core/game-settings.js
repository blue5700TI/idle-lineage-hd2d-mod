/**
 * core/game-settings.js — v4.0 M3.2 原生「遊戲設定」引擎（14 項直覺設定＋進階逃生門）
 *
 * - 原生落地 docs/v4-architecture-plan.md §3.3 定案之 14 項直覺「遊戲設定」，
 *   並嚴守 2026-12-11 拍板之逃生門原則：保留預設摺疊的「進階：個別外掛開關」區，
 *   所有開關 100% 沿用既有的 afk_toggle_* 鍵位（零設定遺失），v4shell 獨立運作不依賴任何可關模組。
 * - 原生吸收原 mod/mod-ui-preset.js（首次預設關閉 statlist/eqlist，保留 window.MOD_UI_PRESET 與
 *   mod_classic_ui_preset_v1 相容）與原 afk-mobname.js（怪名顯示模式與 window.AFK_SETTINGS 註冊表）。
 * - UMD 封裝：瀏覽器端無條件雙寫 window.L1_GAME_SETTINGS 與相容別名。
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.L1_GAME_SETTINGS = api;
            root.MOD_UI_PRESET = api.uiPreset;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[game-settings] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var PRESET_KEY = 'mod_classic_ui_preset_v1';
    var DEFAULT_OFF_TOGGLES = ['statlist', 'eqlist'];
    var MOBNAME_KEY = 'afk_mobname_mode';
    var RPG_QUALITY_KEY = 'mod_rpg_quality_v1';

    var MOBNAME_MODES = [
        { key: 'vanilla', label: '原版（懸停顯示）', desc: '滑鼠移到怪物圖片時顯示名稱' },
        { key: 'locked',  label: '鎖定目標常駐',     desc: '僅目前攻擊鎖定中的怪物常駐顯示名稱' },
        { key: 'all',     label: '全場怪物常駐',     desc: '場上所有怪物名稱持續顯示' }
    ];

    var QUALITY_MODES = [
        { key: 'classic_hd2d', label: 'HD-2D 原味', desc: '預渲染大底圖搭配動態光影與特效（預設）' },
        { key: 'classic',      label: '純經典',     desc: '原味幾何格網與低負載呈現' },
        { key: 'eco',          label: '省電降頻',   desc: '啟用省電模式並降低特效與背景更新頻率' }
    ];

    /**
     * 14 項原生直覺遊戲設定規格（對應 docs/v4-architecture-plan.md §3.3）
     */
    var SETTINGS_SPEC = [
        {
            id: 'audio',
            num: 1,
            title: '音效與背景音樂',
            desc: '即時控制古典音效與背景音樂開關及音量（與底部雙龍底座同步，預設靜音）',
            kind: 'audio',
            live: true
        },
        {
            id: 'offline',
            num: 2,
            title: '離線 24 小時自動結算',
            desc: '重新開啟遊戲時自動結算離線掛機經驗、金幣與掉落戰利品',
            kind: 'toggles',
            toggles: ['offline']
        },
        {
            id: 'quality',
            num: 3,
            title: '畫質與省電檔位',
            desc: '於 HD-2D 原味、純經典與省電降頻三段間切換（同步 2D 討伐殿堂畫質與省電模式）',
            kind: 'quality',
            live: true
        },
        {
            id: 'vfx_mobname',
            num: 4,
            title: '戰鬥特效、傷害數字與怪物名牌',
            desc: '可於遊戲內即時切換戰鬥特效、傷害數字及野外怪物名稱顯示模式',
            kind: 'vfx_mobname',
            live: true
        },
        {
            id: 'autobuy',
            num: 5,
            title: '自動買水與自動補箭',
            desc: '藥水或箭矢低於設定門檻時自動補購，避免掛機斷水斷箭',
            kind: 'toggles',
            toggles: ['autobuy']
        },
        {
            id: 'boss_radar',
            num: 6,
            title: '指定迴避頭目與找王提示鈴',
            desc: '遇到指定強王自動瞬移迴避，並於尋獲目標頭目時發出提示',
            kind: 'toggles',
            toggles: ['bossavoid', 'bossring']
        },
        {
            id: 'trade_guard',
            num: 7,
            title: '賣裝防手滑與上鎖保護',
            desc: '強化裝備與上鎖道具禁止誤賣、誤熔與誤丟，並維持流浪收購向下相容',
            kind: 'toggles',
            toggles: ['modalguard', 'sellconfirm', 'locksafe', 'buyercompat']
        },
        {
            id: 'anc_relic',
            num: 8,
            title: '遠古裝備來源與重複遺物詞綴',
            desc: '顯示遠古裝備掉落出處並支援重複遺物詞綴保留與批次處理',
            kind: 'toggles',
            toggles: ['ancdrop', 'relicaffix']
        },
        {
            id: 'traditional',
            num: 9,
            title: '傳統衝裝模式（自動衝裝）',
            desc: '啟用原味傳統強化規則與批次目標衝裝輔助',
            kind: 'toggles',
            toggles: ['traditional']
        },
        {
            id: 'anyclass',
            num: 10,
            title: '解除裝備職業穿戴限制',
            desc: '允許跨職業試穿或穿戴非本職業裝備（預設關閉）',
            kind: 'toggles',
            toggles: ['anyclass'],
            defaultOff: true
        },
        {
            id: 'smart_afk',
            num: 11,
            title: '智慧掛機分析與風險提示',
            desc: '啟用即時效率／安全係數分析與換圖建議；自動執行切圖請於智慧掛機設定內另行開啟',
            kind: 'toggles',
            toggles: ['mod_smart_afk'],
            defaultOff: false
        },
        {
            id: 'synccompress',
            num: 12,
            title: '存檔即時同步壓縮',
            desc: '存檔時同步壓縮，減少大存檔與多角色空間占用（預設關閉）',
            kind: 'toggles',
            toggles: ['synccompress'],
            defaultOff: true
        },
        {
            id: 'clean_cursor',
            num: 13,
            title: '關閉懸停提示框與魔法娃娃光點',
            desc: '減少滑鼠游標周圍的提示框與魔法娃娃光點干擾（預設關閉）',
            kind: 'toggles',
            toggles: ['notip', 'dollcursor'],
            defaultOff: true
        },
        {
            id: 'layout_vault',
            num: 14,
            title: '視窗佈局管理與存檔工具',
            desc: '一鍵重設全部視窗位置、匯出／還原存檔、開啟快照保險箱與診斷工具',
            kind: 'layout_vault',
            live: true
        }
    ];

    function safeGetLS(storage, key) {
        try {
            var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
            return st ? st.getItem(key) : null;
        } catch (e) { return null; }
    }

    function safeSetLS(storage, key, val) {
        try {
            var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
            if (st) st.setItem(key, String(val));
            return true;
        } catch (e) { return false; }
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // ── ① 原生吸收 mod/mod-ui-preset.js：首次預設還原原廠圖框（絕不覆蓋玩家手動選擇）──
    function applyClassicUiPreset(storage, toggles) {
        var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
        var tg = toggles || (root && root.AFK_TOGGLES) || null;
        if (!st) return { applied: false, reason: 'no_storage' };
        try {
            if (st.getItem(PRESET_KEY) === '1') {
                return { applied: false, reason: 'already_applied' };
            }
            var changed = [];
            for (var i = 0; i < DEFAULT_OFF_TOGGLES.length; i++) {
                var id = DEFAULT_OFF_TOGGLES[i];
                var lsKey = 'afk_toggle_' + id;
                if (st.getItem(lsKey) === null) {
                    if (tg && typeof tg.set === 'function') tg.set(id, false);
                    else st.setItem(lsKey, '0');
                    changed.push(id);
                }
            }
            st.setItem(PRESET_KEY, '1');
            return { applied: true, changed: changed };
        } catch (e) {
            return { applied: false, reason: 'error', error: String(e && e.message || e) };
        }
    }

    // ── ② 原生吸收 afk-mobname.js：怪物名稱顯示模式與 AFK_SETTINGS 註冊表 ──
    function getMobnameMode(storage) {
        var v = safeGetLS(storage, MOBNAME_KEY);
        for (var i = 0; i < MOBNAME_MODES.length; i++) {
            if (MOBNAME_MODES[i].key === v) return v;
        }
        return 'vanilla';
    }

    function setMobnameMode(mode, storage, doc) {
        var valid = 'vanilla';
        for (var i = 0; i < MOBNAME_MODES.length; i++) {
            if (MOBNAME_MODES[i].key === mode) { valid = mode; break; }
        }
        safeSetLS(storage, MOBNAME_KEY, valid);
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (d && d.body) {
            // 逃生門「怪物名稱顯示」關掉時一律用原版行為；玩家選的模式照存，開回來就恢復
            var tg = root && root.AFK_TOGGLES;
            var on = !tg || typeof tg.enabled !== 'function' || tg.enabled('mobname');
            d.body.setAttribute('data-afk-mobname', on ? valid : 'vanilla');
        }
        return valid;
    }

    // ── ③ 畫質與省電三段檔位 ──
    function getQualityMode(storage, toggles) {
        var tg = toggles || (root && root.AFK_TOGGLES) || null;
        var q = safeGetLS(storage, RPG_QUALITY_KEY);
        if (q === 'classic_hd2d' || q === 'classic' || q === 'eco') return q;
        // 外掛預設啟用只代表提供省電選項。舊玩家明確關閉動畫時才沿用省電檔。
        if (safeGetLS(storage, 'afk_ps_noanim') === '1' && tg && typeof tg.enabled === 'function' && tg.enabled('powersave')) {
            return 'eco';
        }
        return 'classic_hd2d';
    }

    function setQualityMode(mode, storage, toggles) {
        var valid = (mode === 'classic' || mode === 'eco') ? mode : 'classic_hd2d';
        safeSetLS(storage, RPG_QUALITY_KEY, valid);
        var tg = toggles || (root && root.AFK_TOGGLES) || null;
        if (tg && typeof tg.set === 'function') {
            tg.set('powersave', valid === 'eco');
        }
        if (root && root.MOD_RPG && typeof root.MOD_RPG.setQuality === 'function') {
            try { root.MOD_RPG.setQuality(valid); } catch (e) {}
        }
        if (root && root.L1_FIELD_STAGE) root.L1_FIELD_STAGE.sync();
        return valid;
    }

    // ── ④ 14 項開關群組讀寫（直接讀寫 AFK_TOGGLES，單一真相）──
    function readToggleGroup(ids, toggles) {
        var tg = toggles || (root && root.AFK_TOGGLES) || null;
        if (!tg || typeof tg.enabled !== 'function' || !Array.isArray(ids) || !ids.length) return false;
        for (var i = 0; i < ids.length; i++) {
            if (tg.enabled(ids[i])) return true;
        }
        return false;
    }

    function writeToggleGroup(ids, on, toggles) {
        var tg = toggles || (root && root.AFK_TOGGLES) || null;
        if (!tg || typeof tg.set !== 'function' || !Array.isArray(ids)) return false;
        for (var i = 0; i < ids.length; i++) {
            tg.set(ids[i], !!on);
        }
        return true;
    }

    function getAudioState() {
        var aud = root && root.L1_AUDIO;
        if (aud && typeof aud.getState === 'function') {
            try { return aud.getState(); } catch (e) {}
        }
        var sfxOn = false, bgmOn = false;
        try {
            var sRaw = safeGetLS(null, 'fb5_sfx');
            var bRaw = safeGetLS(null, 'fb5_bgm');
            sfxOn = sRaw === 'true' || sRaw === '1';
            bgmOn = bRaw === 'true' || bRaw === '1';
        } catch (e) {}
        return { sfxEnabled: sfxOn, bgmEnabled: bgmOn, sfxVol: 0.7, bgmVol: 0.45 };
    }

    function getVfxState() {
        var vfx = true;
        var vfxNum = true;
        try {
            var v1 = safeGetLS(null, 'lineage_vfx_off');
            var v2 = safeGetLS(null, 'lineage_vfxnum_off');
            if (v1 === '1' || v1 === 'true') vfx = false;
            if (v2 === '1' || v2 === 'true') vfxNum = false;
            if (typeof root.vfxEnabled === 'boolean') vfx = root.vfxEnabled;
            if (typeof root.vfxNumEnabled === 'boolean') vfxNum = root.vfxNumEnabled;
        } catch (e) {}
        return { vfx: vfx, vfxNum: vfxNum };
    }

    // ── ⑤ 逃生門分組列表（v4shell 永遠置頂獨立呈現，不依賴本模組）──
    function buildAdvancedToggleGroups(toggles) {
        var tg = toggles || (root && root.AFK_TOGGLES) || null;
        if (!tg || typeof tg.list !== 'function') return [];
        var list = tg.list();
        var byGroup = {};
        var order = [];
        for (var i = 0; i < list.length; i++) {
            var item = list[i];
            if (!item || !item.id || item.retired) continue;
            var grp = item.id === 'v4shell' ? '核心版面逃生門' : (item.group || '其他');
            if (!byGroup[grp]) {
                byGroup[grp] = [];
                order.push(grp);
            }
            byGroup[grp].push({
                id: item.id,
                name: item.name || item.id,
                desc: item.desc || '',
                enabled: tg.enabled(item.id),
                locked: item.locked || '',
                parent: item.parent || ''
            });
        }
        order.sort(function (a, b) {
            if (a === '核心版面逃生門') return -1;
            if (b === '核心版面逃生門') return 1;
            return 0;
        });
        return order.map(function (g) { return { group: g, items: byGroup[g] }; });
    }

    // ── ⑥ 古典石板 14 項「遊戲設定」面板渲染器 ──
    function renderSettingsPanel(slotEl, ctx) {
        if (!slotEl) return;
        ctx = ctx || {};
        var tg = (root && root.AFK_TOGGLES) || null;
        var audio = getAudioState();
        var quality = getQualityMode();
        var mobMode = getMobnameMode();
        var vfxSt = getVfxState();

        var extraItems = [];
        if (root && root.AFK_SETTINGS && Array.isArray(root.AFK_SETTINGS._items)) {
            root.AFK_SETTINGS._items.forEach(function (it, idx) {
                if (!it || !it.label || typeof it.onClick !== 'function') return;
                extraItems.push({ idx: idx, label: it.label, fn: it.onClick });
            });
        }

        var rowsHtml = SETTINGS_SPEC.map(function (spec) {
            var ctrl = '';
            if (spec.kind === 'audio') {
                ctrl = '<div class="l1-gs-inline-ctrl">'
                    + '<button type="button" class="l1-win-tool-btn' + (audio.sfxEnabled ? ' is-on' : '') + '" data-gs-audio="sfx">音效：' + (audio.sfxEnabled ? '開' : '關') + '</button>'
                    + '<button type="button" class="l1-win-tool-btn' + (audio.bgmEnabled ? ' is-on' : '') + '" data-gs-audio="bgm">音樂：' + (audio.bgmEnabled ? '開' : '關') + '</button>'
                    + '</div>';
            } else if (spec.kind === 'quality') {
                ctrl = '<select class="l1-gs-select" data-gs-quality="1">' + QUALITY_MODES.map(function (q) {
                    return '<option value="' + esc(q.key) + '"' + (q.key === quality ? ' selected' : '') + '>' + esc(q.label) + '</option>';
                }).join('') + '</select>';
            } else if (spec.kind === 'vfx_mobname') {
                ctrl = '<div class="l1-gs-inline-ctrl is-wrap">'
                    + '<button type="button" class="l1-win-tool-btn' + (vfxSt.vfx ? ' is-on' : '') + '" data-gs-vfx="vfx">特效：' + (vfxSt.vfx ? '開' : '關') + '</button>'
                    + '<button type="button" class="l1-win-tool-btn' + (vfxSt.vfxNum ? ' is-on' : '') + '" data-gs-vfx="vfxnum">傷害數字：' + (vfxSt.vfxNum ? '開' : '關') + '</button>'
                    + '<select class="l1-gs-select" data-gs-mobname="1" title="怪物名稱顯示模式">' + MOBNAME_MODES.map(function (m) {
                        return '<option value="' + esc(m.key) + '"' + (m.key === mobMode ? ' selected' : '') + '>' + esc(m.label) + '</option>';
                    }).join('') + '</select>'
                    + '</div>';
            } else if (spec.kind === 'toggles') {
                var on = readToggleGroup(spec.toggles, tg);
                ctrl = '<label class="l1-gs-switch">'
                    + '<input type="checkbox" data-gs-toggles="' + esc(spec.toggles.join(',')) + '"' + (on ? ' checked' : '') + ' />'
                    + '<span>' + (on ? '啟用' : '停用') + '</span>'
                    + '</label>';
            } else if (spec.kind === 'layout_vault') {
                ctrl = '<div class="l1-gs-inline-ctrl is-wrap">'
                    + '<button type="button" class="l1-win-tool-btn" data-gs-act="resetPos">重設視窗位置</button>'
                    + '<button type="button" class="l1-win-tool-btn" data-gs-act="vault">存檔保險箱</button>'
                    + '<button type="button" class="l1-win-tool-btn" data-gs-act="stgSize">檢查存檔大小</button>'
                    + '<button type="button" class="l1-win-tool-btn" data-gs-act="console">魔改總控台</button>'
                    + '<button type="button" class="l1-win-tool-btn" data-gs-act="wbFull">寬版工作台</button>'
                    + '</div>';
            }

            return '<div class="l1-gs-row" data-gs-id="' + esc(spec.id) + '">'
                + '<div class="l1-gs-info">'
                + '  <div class="l1-gs-title"><span class="l1-gs-num">' + spec.num + '</span><strong>' + esc(spec.title) + '</strong>'
                + (spec.live ? '<em class="l1-gs-tag is-live">即時</em>' : '<em class="l1-gs-tag">重整生效</em>')
                + '  </div>'
                + '  <div class="l1-gs-desc">' + esc(spec.desc) + '</div>'
                + '</div>'
                + '<div class="l1-gs-ctrl">' + ctrl + '</div>'
                + '</div>';
        }).join('');

        var extraToolsHtml = extraItems.length
            ? '<div class="l1-gs-subtools"><div class="l1-gs-subhead">其他系統工具</div><div class="l1-plg-actions is-sub">'
              + extraItems.map(function (x, i) {
                  return '<button type="button" class="l1-win-tool-btn" data-plg-ext="' + i + '">' + esc(x.label) + '</button>';
              }).join('')
              + '</div></div>'
            : '';

        var advGroups = buildAdvancedToggleGroups(tg);
        var advHtml = advGroups.map(function (g) {
            return '<div class="l1-gs-adv-grp">'
                + '<div class="l1-gs-adv-ghead">' + esc(g.group) + '</div>'
                + g.items.map(function (t) {
                    var cls = 'l1-plg-row' + (t.parent ? ' is-child' : '') + (t.id === 'v4shell' ? ' is-escape' : '');
                    return '<label class="' + cls + '">'
                        + '<span><strong>' + esc(t.name) + '</strong><small>' + esc(t.desc || t.id) + '</small></span>'
                        + '<input type="checkbox" data-v4-mod-toggle="' + esc(t.id) + '"'
                        + (t.enabled ? ' checked' : '')
                        + (t.locked ? ' disabled' : '')
                        + ' />'
                        + '</label>';
                }).join('')
                + '</div>';
        }).join('');

        slotEl.innerHTML = [
            '<div class="l1-gs-wrap">',
            '  <div class="l1-sec-head">',
            '    <strong>遊戲設定（14 項核心選項）</strong>',
            '    <span id="l1-plg-hint">切換即存，標註重整項請重新整理生效</span>',
            '  </div>',
            '  <div class="l1-gs-list">' + rowsHtml + '</div>',
            extraToolsHtml,
            '  <details class="l1-gs-advanced">',
            '    <summary>進階：個別外掛開關（逃生門 · 預設摺疊）</summary>',
            '    <div class="l1-gs-adv-toolbar">',
            '      <span class="l1-gs-adv-note">單一模組異常時可於此獨立關閉回退；關閉「全螢幕客戶端版面」立即退回原版三欄。</span>',
            '      <div class="l1-gs-inline-ctrl">',
            '        <button type="button" class="l1-win-tool-btn" data-gs-act="allToggles">原版外掛面板</button>',
            '        <button type="button" class="l1-win-tool-btn" data-gs-act="reloadNow">套用並重新整理</button>',
            '      </div>',
            '    </div>',
            '    <div class="l1-plg-list">' + (advHtml || '<div class="l1-win-empty">尚無已註冊模組開關。</div>') + '</div>',
            '  </details>',
            '</div>'
        ].join('');

        var setHint = function (msg, highlight) {
            var hint = slotEl.querySelector('#l1-plg-hint');
            if (!hint) return;
            hint.textContent = msg;
            hint.style.color = highlight ? '#fbbf24' : '';
        };

        // 1. 音效／音樂即時切換
        slotEl.querySelectorAll('[data-gs-audio]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var kind = btn.getAttribute('data-gs-audio');
                var aud = root && root.L1_AUDIO;
                if (kind === 'sfx') {
                    if (aud && typeof aud.toggleSfx === 'function') aud.toggleSfx();
                    else if (typeof root.toggleSfx === 'function') root.toggleSfx();
                } else if (kind === 'bgm') {
                    if (aud && typeof aud.toggleBgm === 'function') aud.toggleBgm();
                    else if (typeof root.toggleBgm === 'function') root.toggleBgm();
                }
                if (root && root.L1_DOCK && typeof root.L1_DOCK.syncAudioButtons === 'function') {
                    try { root.L1_DOCK.syncAudioButtons(); } catch (e) {}
                }
                renderSettingsPanel(slotEl, ctx);
                setHint('音景設定已即時更新', true);
            });
        });

        // 3. 畫質與省電檔位
        var qSel = slotEl.querySelector('[data-gs-quality]');
        if (qSel) {
            qSel.addEventListener('change', function () {
                var v = setQualityMode(qSel.value);
                setHint('畫質檔位已切換為「' + (v === 'eco' ? '省電降頻（重整後完全生效）' : (v === 'classic' ? '純經典' : 'HD-2D 原味')) + '」', true);
            });
        }

        // 4. 戰鬥特效／傷害數字／怪名顯示
        slotEl.querySelectorAll('[data-gs-vfx]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var k = btn.getAttribute('data-gs-vfx');
                if (k === 'vfx' && typeof root.toggleVfxPref === 'function') root.toggleVfxPref();
                else if (k === 'vfxnum' && typeof root.toggleVfxNumPref === 'function') root.toggleVfxNumPref();
                renderSettingsPanel(slotEl, ctx);
                setHint('戰鬥視覺設定已即時更新', true);
            });
        });
        var mSel = slotEl.querySelector('[data-gs-mobname]');
        if (mSel) {
            mSel.addEventListener('change', function () {
                setMobnameMode(mSel.value);
                setHint('怪物名稱顯示模式已即時套用', true);
            });
        }

        // 2, 5~13. 開關群組
        slotEl.querySelectorAll('[data-gs-toggles]').forEach(function (chk) {
            chk.addEventListener('change', function () {
                var ids = (chk.getAttribute('data-gs-toggles') || '').split(',').filter(Boolean);
                writeToggleGroup(ids, !!chk.checked, tg);
                var sp = chk.parentNode && chk.parentNode.querySelector('span');
                if (sp) sp.textContent = chk.checked ? '啟用' : '停用';
                // 同步進階區內的對應勾選盒
                for (var i = 0; i < ids.length; i++) {
                    var advChk = slotEl.querySelector('[data-v4-mod-toggle="' + ids[i] + '"]');
                    if (advChk) advChk.checked = !!chk.checked;
                }
                setHint('已儲存設定，重新整理頁面後生效', true);
            });
        });

        // 14 & 進階工具按鈕
        slotEl.querySelectorAll('[data-gs-act]').forEach(function (b) {
            b.addEventListener('click', function () {
                var act = b.getAttribute('data-gs-act');
                if (act === 'allToggles' && tg && typeof tg.openPanel === 'function') tg.openPanel();
                else if (act === 'reloadNow' && typeof location !== 'undefined') location.reload();
                else if (act === 'vault' && typeof ctx.triggerToolAction === 'function') ctx.triggerToolAction('openVault');
                else if (act === 'console' && typeof ctx.triggerToolAction === 'function') ctx.triggerToolAction('openConsole');
                else if (act === 'stgSize') {
                    if (root.AFK_STORAGE && typeof root.AFK_STORAGE.openModal === 'function') root.AFK_STORAGE.openModal();
                    else if (typeof ctx.clickFirstAvailable === 'function') ctx.clickFirstAvailable(['afk-stg-btn', 'm-stg-btn']);
                }
                else if (act === 'wbFull' && root.MOD_WORKBENCH && typeof root.MOD_WORKBENCH.open === 'function') root.MOD_WORKBENCH.open();
                else if (act === 'resetPos' && typeof ctx.resetLayout === 'function') ctx.resetLayout();
            });
        });

        slotEl.querySelectorAll('[data-plg-ext]').forEach(function (b) {
            b.addEventListener('click', function () {
                var idx = parseInt(b.getAttribute('data-plg-ext'), 10);
                if (extraItems[idx] && typeof extraItems[idx].fn === 'function') extraItems[idx].fn();
            });
        });

        // 進階逃生門個別開關
        slotEl.querySelectorAll('[data-v4-mod-toggle]').forEach(function (chk) {
            chk.addEventListener('change', function () {
                var id = chk.getAttribute('data-v4-mod-toggle');
                var label = id;
                if (tg && typeof tg.list === 'function') {
                    var found = tg.list().find(function (t) { return t && t.id === id; });
                    if (found && found.name) label = found.name;
                }
                if (tg && typeof tg.set === 'function') tg.set(id, !!chk.checked);
                setHint('已更新「' + label + '」，重新整理頁面後生效', true);
            });
        });
    }

    // ── ⑦ 啟動即套用原廠預設與已儲存之怪名顯示模式，並備好 AFK_SETTINGS 註冊表 ──
    if (typeof window !== 'undefined') {
        applyClassicUiPreset();
        root.AFK_SETTINGS = root.AFK_SETTINGS || {
            _items: [],
            add: function (it) { if (it) this._items.push(it); }
        };
        var applyMobnameOnReady = function () {
            setMobnameMode(getMobnameMode());
        };
        if (typeof document !== 'undefined') {
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', applyMobnameOnReady, { once: true });
            } else {
                applyMobnameOnReady();
            }
        }
    }

    return {
        PRESET_KEY: PRESET_KEY,
        DEFAULT_OFF_TOGGLES: DEFAULT_OFF_TOGGLES,
        MOBNAME_KEY: MOBNAME_KEY,
        RPG_QUALITY_KEY: RPG_QUALITY_KEY,
        MOBNAME_MODES: MOBNAME_MODES,
        QUALITY_MODES: QUALITY_MODES,
        SETTINGS_SPEC: SETTINGS_SPEC,
        applyClassicUiPreset: applyClassicUiPreset,
        uiPreset: {
            PRESET_KEY: PRESET_KEY,
            DEFAULT_OFF_TOGGLES: DEFAULT_OFF_TOGGLES,
            applyClassicUiPreset: applyClassicUiPreset
        },
        getMobnameMode: getMobnameMode,
        setMobnameMode: setMobnameMode,
        getQualityMode: getQualityMode,
        setQualityMode: setQualityMode,
        readToggleGroup: readToggleGroup,
        writeToggleGroup: writeToggleGroup,
        buildAdvancedToggleGroups: buildAdvancedToggleGroups,
        renderSettingsPanel: renderSettingsPanel
    };
});
