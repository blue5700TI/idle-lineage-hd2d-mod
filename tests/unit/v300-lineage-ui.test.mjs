import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);
const UI_PRESET = require('../../core/game-settings.js').uiPreset;
const STAGE_IDLE = require('../../ui/l1-stage-idle.js');

function readAllNativeThemeCss() {
    return (
        readFileSync(join(ROOT, 'styles', 'classic-theme.css'), 'utf8') +
        '\n' +
        readFileSync(join(ROOT, 'styles', 'login-shrine.css'), 'utf8')
    );
}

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

    const first = UI_PRESET.applyClassicUiPreset(storage, toggles);
    assert.equal(first.applied, true);
    assert.deepEqual(first.changed, ['statlist', 'eqlist']);
    assert.equal(store.get('afk_toggle_statlist'), '0');
    assert.equal(store.get('afk_toggle_eqlist'), '0');
    assert.equal(store.get(UI_PRESET.PRESET_KEY), '1');

    store.set('afk_toggle_statlist', '1');
    const second = UI_PRESET.applyClassicUiPreset(storage, toggles);
    assert.equal(second.applied, false);
    assert.equal(second.reason, 'already_applied');
    assert.equal(store.get('afk_toggle_statlist'), '1');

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

test('v4.0-M3.1: native classic-theme.css & login-shrine.css have zero html.l1-theme dependency and zero display !important', () => {
    const classicCss = readFileSync(join(ROOT, 'styles', 'classic-theme.css'), 'utf8');
    const loginCss = readFileSync(join(ROOT, 'styles', 'login-shrine.css'), 'utf8');
    const clientCss = readFileSync(join(ROOT, 'styles', 'client-shell.css'), 'utf8');

    assert.equal(classicCss.includes('l1-theme'), false, 'styles/classic-theme.css must not depend on html.l1-theme');
    assert.equal(loginCss.includes('l1-theme'), false, 'styles/login-shrine.css must not depend on html.l1-theme');
    assert.equal(clientCss.includes('l1-theme'), false, 'styles/client-shell.css must not depend on html.l1-theme');
    assert.equal(/display\s*:\s*[^;]*!important/i.test(classicCss), false, 'classic-theme.css must never force display !important');
    assert.equal(/display\s*:\s*[^;]*!important/i.test(loginCss), false, 'login-shrine.css must never force display !important');
});

test('v3.0-Phase1: native theme CSS provides --l1-* bronze tokens, SVG corners, crimson close buttons & safe display rules', () => {
    const css = readAllNativeThemeCss();
    for (const token of ['--l1-bg-abyss', '--l1-bg-stone', '--l1-bronze-mid', '--l1-bronze-hi', '--l1-gold-bright', '--l1-ink', '--l1-crimson-btn']) {
        assert.ok(css.includes(token), `Missing design token ${token}`);
    }
    assert.ok(css.includes('data:image/svg+xml;utf8,'), 'Must embed 4-corner Baroque SVG filigree');
    assert.ok(css.includes('#mod-workbench-modal'), 'Must skin workbench modal');
    assert.ok(css.includes('#m-nav'), 'Must skin mobile nav bar');
    assert.ok(css.includes('body.afk-invlist .classic-inventory-viewport > .list-item'), 'Must skin list-mode bag rows');
    assert.equal(/display\s*:\s*[^;]*!important/i.test(css), false, 'Theme CSS must never force display !important');
});

test('v3.0-Phase1: index.html and afk-plugin-block.html load native scene databases and ui/l1-stage-idle without mod-theme-lineage', () => {
    const indexHtml = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert.ok(indexHtml.includes('styles/classic-theme.css'), 'index.html must load styles/classic-theme.css');
    assert.ok(indexHtml.includes('styles/login-shrine.css'), 'index.html must load styles/login-shrine.css');
    assert.ok(
        indexHtml.indexOf('styles/classic-theme.css') < indexHtml.indexOf('styles/client-shell.css'),
        'styles/classic-theme.css must load before styles/client-shell.css'
    );

    for (const rel of ['index.html', 'scripts/afk-plugin-block.html']) {
        const html = readFileSync(join(ROOT, rel), 'utf8');
        const idxTog = html.indexOf('afk-toggles.js');
        const idxPreset = html.indexOf('core/game-settings.js');
        const idxStat = html.indexOf('afk-statlist.js');
        const idxEq = html.indexOf('afk-eqlist.js');
        const idxTownDb = html.indexOf('data/db-town-scenes.js');
        const idxFieldDb = html.indexOf('data/db-field-scenes.js');
        const idxStage = html.indexOf('ui/l1-stage-idle.js');

        assert.ok(idxTog >= 0 && idxPreset > idxTog, `${rel}: mod-ui-preset must load after afk-toggles`);
        assert.ok(idxStat > idxPreset && idxEq > idxPreset, `${rel}: mod-ui-preset must load before statlist and eqlist`);
        assert.ok(idxTownDb > idxPreset && idxFieldDb > idxTownDb && idxStage > idxFieldDb, `${rel}: must load db-town-scenes -> db-field-scenes -> l1-stage-idle`);
        assert.equal(html.includes('mod/mod-theme-lineage.js'), false, `${rel}: must not reference retired mod-theme-lineage.js`);
    }
});

test('v3.0-Phase1: native scene/stage modules follow UMD dual-mount and try/catch guard conventions', () => {
    for (const rel of ['core/game-settings.js', 'data/db-town-scenes.js', 'data/db-field-scenes.js', 'ui/l1-stage-idle.js', 'ui/mobile-compact.js']) {
        const src = readFileSync(join(ROOT, rel), 'utf8');
        assert.ok(src.includes("typeof module === 'object' && module.exports"), `${rel} missing CommonJS export`);
        assert.ok(src.includes("typeof window !== 'undefined'"), `${rel} missing window global mount`);
        assert.ok(src.includes('try {') && src.includes('} catch (e)'), `${rel} missing outer try/catch guard`);
    }
});

test('v3.0: login-shrine.css clears modern overlays inside stone arches and skins #mod-load-slot-meta safely', () => {
    const css = readFileSync(join(ROOT, 'styles', 'login-shrine.css'), 'utf8');
    assert.ok(css.includes('#load-slot-grid .afk-trad-cb'), 'Must hide modern checkbox inside stone arches');
    assert.ok(css.includes('#load-slot-grid .afk-card-slotinfo'), 'Must hide modern bottom pill inside stone arches');
    assert.ok(css.includes('#load-select-panel { background: #030302 !important; }'), 'Must frame load screen in pure dark border');
    assert.ok(css.includes('#mod-load-slot-meta'), 'Must style right-panel classical meta plaque');
    assert.ok(css.includes('#mod-load-trad-btn'), 'Must style right-panel traditional toggle button');
    assert.equal(/display\s*:\s*[^;]*!important/i.test(css), false, 'Login shrine CSS must never force display !important');
});

test('v3.0-PhaseC: unified bone-silver tokens, 9-slice border-image with solid fallback, classic HP/MP palette & stage restore', () => {
    const css = readFileSync(join(ROOT, 'styles', 'classic-theme.css'), 'utf8');
    for (const token of [
        '--l1-slate-hi',
        '--l1-slate-mid',
        '--l1-slate-lo',
        '--l1-silver-hi',
        '--l1-silver-mid',
        '--l1-parchment',
        '--l1-frame-9slice',
        '--l1-scroll-spear',
        '--l1-close-ear-bg'
    ]) {
        assert.ok(css.includes(token), `Missing unified bone-silver token ${token}`);
    }
    assert.ok(css.includes('border: 5px solid #8a8275 !important; border-image: url("../rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2") 64 /'));
    assert.ok(css.includes('border: 6px solid #8a8275 !important; border-image: url("../rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2") 64 /'));
    assert.ok(css.includes('#a81e1a 0%, #72110f 55%, #3d0807 100%'));
    assert.ok(css.includes('#585c87 0%, #393c62 55%, #20223d 100%'));

    // 驗證 L1_STAGE_IDLE.applyStage / removeStage 可安全還原
    const fakeDoc = {
        documentElement: {},
        getElementById: () => null,
        querySelectorAll: () => []
    };
    assert.equal(STAGE_IDLE.applyStage(fakeDoc), true);
    assert.equal(STAGE_IDLE.removeStage(fakeDoc), true);
});
