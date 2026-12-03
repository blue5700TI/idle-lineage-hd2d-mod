import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);
const LINEAGE_THEME = require('../../mod/mod-theme-lineage.js');

test('v3.0-Phase3: buildThemeCss styles all 2D RPG HUD, hotbar, minimap, boss bar, modals and DEV console', () => {
    const css = LINEAGE_THEME.buildThemeCss();
    const requiredSelectors = [
        '#mod-rpg-overlay',
        '#rpg-boot-loader',
        '#rpg-status-card',
        '#rpg-party-panel',
        '#rpg-boss-bar-wrap',
        '#rpg-top-tools',
        '#rpg-minimap-box',
        '#rpg-combat-log',
        '#rpg-toast',
        '#rpg-mobile-drawer-btn',
        '#rpg-hotbar',
        '.rpg-slot-btn',
        '#rpg-death-banner',
        '#rpg-boss-hall-modal',
        '#rpg-battle-report-modal',
        '#mod-dev-console',
        '#rpg-hall-close',
        '#rpg-report-close',
        '#rpg-btn-exit'
    ];
    for (const sel of requiredSelectors) {
        assert.ok(css.includes(sel), `Missing Phase 3 RPG selector: ${sel}`);
    }
});

test('v3.0-Phase3: Phase 3 RPG rules stay scoped under html.l1-theme and never force display !important', () => {
    const css = LINEAGE_THEME.buildThemeCss();
    assert.equal(/display\s*:\s*[^;]*!important/i.test(css), false, 'Theme CSS must never force display !important');

    const p3Start = css.indexOf('/* Phase 3：2D 斜角 RPG HUD 與彈窗 */');
    assert.ok(p3Start >= 0, 'Phase 3 marker comment must exist');
    const p3Slice = css.slice(p3Start);
    const p3Rules = p3Slice.split('}').map(s => s.trim()).filter(Boolean);
    for (const block of p3Rules) {
        const selectorPart = block.split('{')[0].trim();
        const pureSelectors = selectorPart.replace(/\/\*[\s\S]*?\*\//g, '').trim();
        if (!pureSelectors) continue;
        for (const singleSel of pureSelectors.split(',')) {
            assert.ok(
                singleSel.trim().startsWith('html.l1-theme'),
                `Selector must be scoped under html.l1-theme: ${singleSel.trim()}`
            );
        }
    }
});

test('v3.0-Phase3: rpg-scene.js responsive rules and v2.4.1 badge compatibility remain intact', () => {
    const sceneSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    assert.ok(sceneSrc.includes('@media (max-width:1099px)'));
    assert.ok(sceneSrc.includes('@media (max-width:768px)'));
    assert.ok(sceneSrc.includes('#mod-rpg-hud[data-mobile-open="1"]'));
    assert.ok(sceneSrc.includes('RPG v2.4.1 HD-2D'));
});
