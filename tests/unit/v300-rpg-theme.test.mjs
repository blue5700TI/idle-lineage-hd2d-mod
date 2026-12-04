import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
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

test('v3.0: boss halls align spawn/boss coordinates to arena altars with 1.25x camera and emoji-free classical HUD', () => {
    const ISO = require('../../rpg/iso-math.js');
    const MAPS = require('../../rpg/map-prototype.js');
    const expected = {
        baphomet: { bossU: 13.5, bossV: 11.0, spawnU: 13.5, spawnV: 25.5 },
        dk: { bossU: 14.5, bossV: 15.5, spawnU: 24.5, spawnV: 18.5 },
        blackelder: { bossU: 13.5, bossV: 10.0, spawnU: 24.5, spawnV: 23.5 }
    };
    for (const [bid, exp] of Object.entries(expected)) {
        const arena = MAPS.createBossHallArena(bid, 20261205);
        assert.equal(arena.monsterSpawns[0].u, exp.bossU);
        assert.equal(arena.monsterSpawns[0].v, exp.bossV);
        assert.equal(arena.altarCenter.u, exp.bossU);
        assert.equal(arena.altarCenter.v, exp.bossV);
        assert.equal(arena.spawnPoint.u, exp.spawnU);
        assert.equal(arena.spawnPoint.v, exp.spawnV);
        assert.equal(arena.isWalkable(Math.floor(exp.bossU), Math.floor(exp.bossV)), true);
        assert.equal(arena.isWalkable(Math.floor(exp.spawnU), Math.floor(exp.spawnV)), true);
        assert.equal(ISO.findPath(arena, exp.spawnU, exp.spawnV, exp.bossU, exp.bossV).found, true);
        assert.equal(ISO.findPath(arena, exp.spawnU, exp.spawnV, 16, 12).found, true);
        assert.equal(arena.portals[0].label, '返回說話之島村外');
    }
    const css = LINEAGE_THEME.buildThemeCss();
    assert.ok(css.includes('html.l1-theme #mod-rpg-hud'));
    assert.ok(css.includes('backdrop-filter: none !important'));
    assert.equal(/display\s*:\s*[^;]*!important/i.test(css), false);

    const sceneSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    assert.ok(sceneSrc.includes('computeOpeningCamFocus'));
    assert.ok(sceneSrc.includes('1.25 : 1.0'));
    assert.ok(sceneSrc.includes('id="rpg-classic-dock"'));
    assert.ok(sceneSrc.includes('id="rpg-dragon-crest"'));
    assert.ok(sceneSrc.includes('id="rpg-zone-flag"'));
    assert.ok(sceneSrc.includes('id="rpg-buff-toggle"'));
    assert.ok(sceneSrc.includes('id="rpg-btn-toggle-party"'));
    assert.ok(sceneSrc.includes('id="rpg-btn-toggle-mm"'));
    assert.ok(sceneSrc.includes('rpg/ui/l1_dragon_bar_frame.png'));
    assert.ok(sceneSrc.includes('rpg/ui/l1_stat_medallions.png'));
    assert.ok(sceneSrc.includes('rpg/ui/l1_menu_icons.png'));
    assert.ok(sceneSrc.includes('rpg/ui/l1_buff_icons.png'));
    assert.ok(sceneSrc.includes('mapData.altarCenter.u'), 'Opening focus must lock static altarCenter to avoid post-load drift');
    assert.ok(sceneSrc.includes('1920 * bdScale'), 'centerCameraSafely must compute deterministic backdrop bounds before image loads');
    assert.equal(existsSync(join(ROOT, 'rpg/ui/l1_dragon_bar_frame.png')), true);
    assert.equal(existsSync(join(ROOT, 'rpg/ui/l1_stat_medallions.png')), true);
    assert.equal(existsSync(join(ROOT, 'rpg/ui/l1_menu_icons.png')), true);
    assert.equal(existsSync(join(ROOT, 'rpg/ui/l1_buff_icons.png')), true);

    const swSrc = readFileSync(join(ROOT, 'sw.js'), 'utf8');
    assert.ok(swSrc.includes('/\\/rpg\\/ui\\/[a-z0-9_-]+\\.(?:png|webp|jpg)$/'));
});
