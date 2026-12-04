import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import vm from 'node:vm';

const ROOT = resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);
const UI_PRESET = require('../../mod/mod-ui-preset.js');
const LINEAGE_THEME = require('../../mod/mod-theme-lineage.js');

test('v3.0-Phase1: mod-ui-preset defaults statlist/eqlist to false once and respects manual overrides', () => {
    const store = new Map();
    const storage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(String(k), String(v))
    };
    const setCalls = [];
    const toggles = {
        set: (id, on) => {
            setCalls.push({ id, on });
            store.set('afk_toggle_' + id, on ? '1' : '0');
        }
    };

    // 首次套用：兩項均未設定，皆應預設關閉
    const first = UI_PRESET.applyClassicUiPreset(storage, toggles);
    assert.equal(first.applied, true);
    assert.deepEqual(first.changed, ['statlist', 'eqlist']);
    assert.equal(store.get('afk_toggle_statlist'), '0');
    assert.equal(store.get('afk_toggle_eqlist'), '0');
    assert.equal(store.get(UI_PRESET.PRESET_KEY), '1');

    // 玩家日後手動改回開啟，第二次呼叫絕不可覆蓋
    store.set('afk_toggle_statlist', '1');
    const second = UI_PRESET.applyClassicUiPreset(storage, toggles);
    assert.equal(second.applied, false);
    assert.equal(second.reason, 'already_applied');
    assert.equal(store.get('afk_toggle_statlist'), '1');

    // 若玩家在套用前就先設定過 eqlist='1'，應保留其設定僅處理 statlist
    const store2 = new Map([['afk_toggle_eqlist', '1']]);
    const storage2 = {
        getItem: (k) => (store2.has(k) ? store2.get(k) : null),
        setItem: (k, v) => store2.set(String(k), String(v))
    };
    const toggles2 = { set: (id, on) => store2.set('afk_toggle_' + id, on ? '1' : '0') };
    const partial = UI_PRESET.applyClassicUiPreset(storage2, toggles2);
    assert.equal(partial.applied, true);
    assert.deepEqual(partial.changed, ['statlist']);
    assert.equal(store2.get('afk_toggle_eqlist'), '1');
    assert.equal(store2.get('afk_toggle_statlist'), '0');
});

test('v3.0-Phase1: mod-theme-lineage registers mod_lineage_theme safely and toggles html.l1-theme cleanly', () => {
    const src = readFileSync(join(ROOT, 'mod/mod-theme-lineage.js'), 'utf8');
    const regIdx = src.indexOf('AFK_TOGGLES.register(');
    const enIdx = src.indexOf('AFK_TOGGLES.enabled(');
    assert.ok(regIdx >= 0 && enIdx > regIdx, 'register must precede enabled check');

    function makeDoc() {
        const clsSet = new Set();
        const nodes = new Map();
        const head = {
            appendChild: (el) => { if (el && el.id) nodes.set(el.id, el); }
        };
        return {
            head,
            documentElement: {
                classList: {
                    add: (c) => clsSet.add(c),
                    remove: (c) => clsSet.delete(c),
                    has: (c) => clsSet.has(c)
                }
            },
            getElementById: (id) => nodes.get(id) || null,
            createElement: (tag) => ({
                tagName: tag.toUpperCase(),
                id: '',
                textContent: '',
                parentNode: head,
                remove() { nodes.delete(this.id); }
            }),
            _hasClass: (c) => clsSet.has(c),
            _nodes: nodes
        };
    }

    // 模擬開關開啟
    const docOn = makeDoc();
    const ctxOn = {
        console,
        encodeURIComponent,
        document: docOn,
        AFK_TOGGLES: { register: () => {}, enabled: () => true }
    };
    ctxOn.window = ctxOn;
    ctxOn.globalThis = ctxOn;
    vm.runInNewContext(src, ctxOn);
    assert.equal(docOn._hasClass('l1-theme'), true);
    assert.ok(docOn.getElementById('mod-lineage-theme-css'));

    // 模擬開關關閉
    const docOff = makeDoc();
    const ctxOff = {
        console,
        encodeURIComponent,
        document: docOff,
        AFK_TOGGLES: { register: () => {}, enabled: () => false }
    };
    ctxOff.window = ctxOff;
    ctxOff.globalThis = ctxOff;
    vm.runInNewContext(src, ctxOff);
    assert.equal(docOff._hasClass('l1-theme'), false);
    assert.equal(docOff.getElementById('mod-lineage-theme-css'), null);
});

test('v3.0-Phase1: buildThemeCss provides --l1-* bronze tokens, SVG corners, crimson close buttons & safe display rules', () => {
    const css = LINEAGE_THEME.buildThemeCss();
    for (const token of ['--l1-bg-abyss', '--l1-bg-stone', '--l1-bronze-mid', '--l1-bronze-hi', '--l1-gold-bright', '--l1-ink', '--l1-crimson-btn']) {
        assert.ok(css.includes(token), `Missing design token ${token}`);
    }
    assert.ok(css.includes('data:image/svg+xml;utf8,'), 'Must embed 4-corner Baroque SVG filigree');
    assert.ok(css.includes('#mod-workbench-modal'), 'Must skin workbench modal');
    assert.ok(css.includes('#m-nav'), 'Must skin mobile nav bar');
    assert.ok(css.includes('body.afk-invlist .classic-inventory-viewport > .list-item'), 'Must skin list-mode bag rows');

    // 嚴禁在主題樣式強制 display: ... !important 蓋掉 .hidden 切換
    assert.equal(/display\s*:\s*[^;]*!important/i.test(css), false, 'Theme CSS must never force display !important');
});

test('v3.0-Phase1: index.html and afk-plugin-block.html load mod-ui-preset before statlist/eqlist and include mod-theme-lineage', () => {
    for (const rel of ['index.html', 'scripts/afk-plugin-block.html']) {
        const html = readFileSync(join(ROOT, rel), 'utf8');
        const idxTog = html.indexOf('afk-toggles.js');
        const idxPreset = html.indexOf('mod/mod-ui-preset.js');
        const idxStat = html.indexOf('afk-statlist.js');
        const idxEq = html.indexOf('afk-eqlist.js');
        const idxTheme = html.indexOf('mod/mod-theme-lineage.js');

        assert.ok(idxTog >= 0 && idxPreset > idxTog, `${rel}: mod-ui-preset must load after afk-toggles`);
        assert.ok(idxStat > idxPreset && idxEq > idxPreset, `${rel}: mod-ui-preset must load before statlist and eqlist`);
        assert.ok(idxTheme > idxPreset, `${rel}: must include mod-theme-lineage.js`);
    }
});

test('v3.0-Phase1: new mod files follow UMD dual-mount and try/catch guard conventions', () => {
    for (const rel of ['mod/mod-ui-preset.js', 'mod/mod-theme-lineage.js']) {
        const src = readFileSync(join(ROOT, rel), 'utf8');
        assert.ok(src.includes("typeof module === 'object' && module.exports"), `${rel} missing CommonJS export`);
        assert.ok(src.includes("typeof window !== 'undefined'"), `${rel} missing window global mount`);
        assert.ok(src.includes('try {') && src.includes('} catch (e)'), `${rel} missing outer try/catch guard`);
    }
});

test('v3.0: buildThemeCss clears modern overlays inside stone arches and skins #mod-load-slot-meta safely', () => {
    const css = LINEAGE_THEME.buildThemeCss();
    assert.ok(css.includes('#load-slot-grid .afk-trad-cb'), 'Must hide modern checkbox inside stone arches');
    assert.ok(css.includes('#load-slot-grid .afk-card-slotinfo'), 'Must hide modern bottom pill inside stone arches');
    assert.ok(css.includes('#load-select-panel { background: #030302 !important; }'), 'Must frame load screen in pure dark border');
    assert.ok(css.includes('#mod-load-slot-meta'), 'Must style right-panel classical meta plaque');
    assert.ok(css.includes('#mod-load-trad-btn'), 'Must style right-panel traditional toggle button');
    assert.equal(/display\s*:\s*[^;]*!important/i.test(css), false, 'Theme CSS must never force display !important');
});
