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
    assert.ok(sceneSrc.includes('@media (min-width:1320px)'));
    assert.ok(sceneSrc.includes('@media (max-width:1199px)'));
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
    assert.equal(existsSync(join(ROOT, 'rpg/ui/l1_window_frame_9slice.png')), true);
    assert.equal(existsSync(join(ROOT, 'rpg/ui/l1_scroll_spear.png')), true);

    const swSrc = readFileSync(join(ROOT, 'sw.js'), 'utf8');
    assert.ok(swSrc.includes('/\\/rpg\\/ui\\/[a-z0-9_-]+\\.(?:png|webp|jpg)$/'));
});

test('v3.0-PhaseA~D: authentic Sprite.pak 1998 UI assets, 9-slice frame, spear scrollbar, classic tooltip, 2x4 F1-F3 hotbar, parchment map, exit menu & zero cool-blue residue', () => {
    // 驗證全套從原廠 Sprite.pak 無損解碼之 31 張 1998 真品 PNG 皆存在且為有效 PNG 標頭
    const authenticUiFiles = [
        'rpg/ui/l1_dragon_bar_frame.png',
        'rpg/ui/l1_hp_bar.png',
        'rpg/ui/l1_mp_bar.png',
        'rpg/ui/l1_exp_bar.png',
        'rpg/ui/l1_dock_left.png',
        'rpg/ui/l1_dock_right_grid.png',
        'rpg/ui/l1_slate_tile.png',
        'rpg/ui/l1_chat_slate_tile.png',
        'rpg/ui/l1_window_frame_9slice.png',
        'rpg/ui/l1_window_frame_thin_9slice.png',
        'rpg/ui/l1_close_ear.png',
        'rpg/ui/l1_scroll_spear.png',
        'rpg/ui/l1_scroll_spear_gold.png',
        'rpg/ui/l1_stat_medallions.png',
        'rpg/ui/l1_menu_icons.png',
        'rpg/ui/l1_buff_icons.png',
        'rpg/ui/l1_ime_zh.png',
        'rpg/ui/l1_day_night.png',
        'rpg/ui/l1_lawful_badge.png',
        'rpg/ui/l1_parchment_bg.png',
        'rpg/ui/l1_btn_restart.png',
        'rpg/ui/l1_btn_quit.png',
        'rpg/ui/l1_btn_cancel.png',
        'rpg/ui/l1_chat_up.png',
        'rpg/ui/l1_icon_autocombat.png',
        'rpg/ui/l1_btn_9slice.png',
        'rpg/ui/l1_btn_active_9slice.png',
        'rpg/ui/l1_bag_cell.png',
        'rpg/ui/l1_bag_shell.png',
        'rpg/ui/l1_zone_safety.png',
        'rpg/ui/l1_zone_combat.png'
    ];
    for (const rel of authenticUiFiles) {
        assert.equal(existsSync(join(ROOT, rel)), true, `Missing authentic Sprite.pak UI asset: ${rel}`);
        const buf = readFileSync(join(ROOT, rel));
        assert.ok(buf.length > 128, `${rel} should be non-empty PNG`);
        assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47', `${rel} must have valid PNG magic bytes`);
    }
    // 驗證俐方體 11 號點陣字型與 OFL 授權檔存在且 wOF2 標頭有效
    assert.equal(existsSync(join(ROOT, 'rpg/ui/fonts/Cubic_11.woff2')), true, 'Missing Cubic_11.woff2');
    assert.equal(existsSync(join(ROOT, 'rpg/ui/fonts/OFL.txt')), true, 'Missing OFL.txt');
    const woffBuf = readFileSync(join(ROOT, 'rpg/ui/fonts/Cubic_11.woff2'));
    assert.equal(woffBuf.subarray(0, 4).toString('ascii'), 'wOF2', 'Cubic_11.woff2 must have valid wOF2 magic bytes');

    const sceneSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    // 原廠 Sprite.pak 真品資產掛載檢查（雙龍角血魔管、古銅編織 2x4 盤、斑駁石板、羊皮捲軸、星空條、Close 耳翼、石雕結束鈕與點陣字型）
    for (const ref of [
        'rpg/ui/l1_window_frame_9slice.png',
        'rpg/ui/l1_window_frame_thin_9slice.png',
        'rpg/ui/l1_scroll_spear.png',
        'rpg/ui/l1_hp_bar.png',
        'rpg/ui/l1_mp_bar.png',
        'rpg/ui/l1_exp_bar.png',
        'rpg/ui/l1_slate_tile.png',
        'rpg/ui/l1_chat_slate_tile.png',
        'rpg/ui/l1_dock_right_grid.png',
        'rpg/ui/l1_day_night.png',
        'rpg/ui/l1_lawful_badge.png',
        'rpg/ui/l1_ime_zh.png',
        'rpg/ui/l1_close_ear.png',
        'rpg/ui/l1_parchment_bg.png',
        'rpg/ui/l1_zone_safety.png',
        'rpg/ui/l1_zone_combat.png',
        'rpg/ui/l1_btn_restart.png',
        'rpg/ui/l1_btn_quit.png',
        'rpg/ui/l1_btn_cancel.png',
        'rpg/ui/l1_icon_autocombat.png',
        'rpg/ui/l1_btn_9slice.png',
        'rpg/ui/l1_btn_active_9slice.png',
        'rpg/ui/l1_bag_cell.png',
        'rpg/ui/l1_bag_shell.png',
        'rpg/ui/fonts/Cubic_11.woff2'
    ]) {
        assert.ok(sceneSrc.includes(ref), `rpg-scene.js must reference authentic asset: ${ref}`);
    }
    // 快捷列全面使用原廠圖示，不可殘留 AI 高清圖示或自製 SVG 自動戰鬥圖示
    assert.equal(sceneSrc.includes('rpg/hd/icons/'), false, 'Must not reference AI HD hotbar icons');
    assert.equal(sceneSrc.includes('AUTO_COMBAT_ICON_SVG'), false, 'Must not reference custom SVG auto-combat icon');
    // 2D 討伐殿堂核心三檔零 Emoji
    for (const rel of ['rpg/rpg-scene.js', 'rpg/rpg-combat.js', 'rpg/rpg-boss-hall.js']) {
        const s = readFileSync(join(ROOT, rel), 'utf8');
        assert.equal(/\p{Extended_Pictographic}/u.test(s), false, `${rel} must contain zero emoji`);
    }
    // sw.js 必須納管字型與 dev-console 預設隱藏（不再以 port === '8766' 強制掛出）
    const swSrc = readFileSync(join(ROOT, 'sw.js'), 'utf8');
    assert.ok(swSrc.includes('/\\/rpg\\/ui\\/fonts\\/[A-Za-z0-9_-]+\\.woff2$/'), 'sw.js must cache rpg/ui/fonts/*.woff2');
    const devSrc = readFileSync(join(ROOT, 'rpg/dev-console.js'), 'utf8');
    assert.equal(devSrc.includes("port === '8766'"), false, 'dev-console must not force display by port === 8766');
    assert.equal(/\p{Extended_Pictographic}/u.test(devSrc), false, 'dev-console must contain zero emoji');
    assert.ok(sceneSrc.includes('id="rpg-chat-spear"'));
    // 原廠黑底細白框懸停提示氣泡
    assert.ok(sceneSrc.includes('id="rpg-l1-tooltip"'));
    assert.ok(sceneSrc.includes('showClassicTooltipFor'));
    // 原廠 2x4（F5~F12）與 F1/F2/F3 三頁快捷列實裝
    assert.ok(sceneSrc.includes('grid-template-columns:repeat(4,1fr)'));
    assert.ok(sceneSrc.includes("var FKEY_LABELS = ['F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12']"));
    assert.ok(sceneSrc.includes('function switchHotbarPage'));
    assert.ok(sceneSrc.includes('function triggerHotbarFKey'));
    // 原廠 3 項結束選單
    assert.ok(sceneSrc.includes('id="rpg-exit-modal"'));
    assert.ok(sceneSrc.includes('id="rpg-exit-retry"'));
    assert.ok(sceneSrc.includes('id="rpg-exit-idle"'));
    assert.ok(sceneSrc.includes('id="rpg-exit-cancel"'));
    // 羊皮紙戰術地圖雙態切換
    assert.ok(sceneSrc.includes('id="rpg-mm-mode"'));
    assert.ok(sceneSrc.includes('is-parchment'));
    assert.ok(sceneSrc.includes('function setMinimapMode'));
    // 戰場正義藍白名與雙行復古傳點名牌
    assert.ok(sceneSrc.includes("color: '#c2e3ff'"));
    assert.ok(sceneSrc.includes('說話之島傳送陣\\n【返回村外】'));
    assert.ok(sceneSrc.includes('說話之島安全區\\n【祝福傳送陣】'));
    // 黑長者開局零位移靜態構圖權重
    assert.ok(sceneSrc.includes("mapData.bossId === 'blackelder'"));
    assert.ok(sceneSrc.includes('mapData.altarCenter.u'));

    // 確認主題 CSS 套用原廠石板與金屬管、無現代冷藍灰背景色殘留且無 display !important
    const css = LINEAGE_THEME.buildThemeCss();
    assert.equal(/display\s*:\s*[^;]*!important/i.test(css), false);
    assert.equal(/:\s*#(?:292f39|555d6a)\b/i.test(css), false, 'Must not output modern cool blue-grey #292f39/#555d6a');
    assert.ok(css.includes('#rpg-l1-tooltip'));
    assert.ok(css.includes('#rpg-exit-card'));
    assert.ok(css.includes('#rpg-minimap-box.is-parchment'));
    assert.ok(css.includes('rpg/ui/l1_window_frame_9slice_hd.png'));
    assert.ok(css.includes('rpg/ui/l1_slate_tile_hd.png'));
    assert.ok(css.includes('rpg/ui/l1_chat_slate_tile_hd.png'));
    assert.ok(css.includes('rpg/ui/l1_hp_bar_hd.png'));
    assert.ok(css.includes('rpg/ui/l1_mp_bar_hd.png'));
    assert.ok(css.includes('rpg/ui/l1_dock_right_grid_hd.png'));
    assert.ok(css.includes('Cubic_11.woff2'));
    assert.ok(css.includes('rpg/ui/l1_btn_9slice_hd.png'));
    assert.ok(css.includes('rpg/ui/l1_btn_active_9slice_hd.png'));
    assert.ok(css.includes('rpg/ui/l1_bag_shell_hd.png'));
    assert.ok(css.includes('rpg/ui/l1_bag_cell_hd.png'));
});

test('v3.0-Phase1-fix: 2x lossless dragon bar 768x88, pixelated order without drop-shadow blur & integer HP/MP', () => {
    const dragonPng = readFileSync(join(ROOT, 'rpg/ui/l1_dragon_bar_frame.png'));
    assert.equal(dragonPng.readUInt32BE(16), 768, 'l1_dragon_bar_frame.png width must be lossless 2x 768');
    assert.equal(dragonPng.readUInt32BE(20), 88, 'l1_dragon_bar_frame.png height must be lossless 2x 88');

    assert.equal(existsSync(join(ROOT, 'rpg/ui/l1_dragon_bar_hd.png')), true, 'l1_dragon_bar_hd.png must exist');
    const dragonHdPng = readFileSync(join(ROOT, 'rpg/ui/l1_dragon_bar_hd.png'));
    assert.equal(dragonHdPng.subarray(0, 4).toString('hex'), '89504e47', 'l1_dragon_bar_hd.png must have valid PNG header');
    assert.equal(dragonHdPng.readUInt32BE(16), 1536, 'l1_dragon_bar_hd.png width must be 1536 (2x Retina)');
    assert.equal(dragonHdPng.readUInt32BE(20), 176, 'l1_dragon_bar_hd.png height must be 176 (2x Retina)');

    const sceneSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    assert.ok(sceneSrc.includes('rpg/ui/l1_dragon_bar_hd.png'), 'rpg-scene.js must reference l1_dragon_bar_hd.png');
    assert.ok(
        sceneSrc.includes('image-rendering:crisp-edges;image-rendering:pixelated;'),
        'image-rendering must declare crisp-edges before pixelated so Chromium applies pixelated'
    );
    const dragonRuleMatch = sceneSrc.match(/#rpg-dragon-bar-img\{[^}]+\}/);
    assert.ok(dragonRuleMatch, '#rpg-dragon-bar-img CSS rule must exist');
    assert.ok(dragonRuleMatch[0].includes('image-rendering:auto'), '#rpg-dragon-bar-img must use image-rendering:auto for smooth 2x HD downsampling');
    assert.equal(dragonRuleMatch[0].includes('drop-shadow'), false, '#rpg-dragon-bar-img must not use drop-shadow blur filter');
    assert.equal(sceneSrc.includes('#rpg-vitals-bar.is-berserk #rpg-dragon-bar-img'), false, 'is-berserk must not apply drop-shadow blur filter to dragon image');

    assert.ok(sceneSrc.includes("hpTxtEl.textContent = 'HP: ' + Math.floor(p.hp) + ' / ' + Math.floor(p.mhp);"));
    assert.ok(sceneSrc.includes("mpTxtEl.textContent = 'MP: ' + Math.floor(p.mp) + ' / ' + Math.floor(p.mmp);"));

    const ISO = require('../../rpg/iso-math.js');
    const MAPS = require('../../rpg/map-prototype.js');
    const COMBAT = require('../../rpg/rpg-combat.js');
    const map = MAPS.createBossHallArena('blackelder', 20261205);
    const engine = COMBAT.createCombatEngine({
        map,
        iso: ISO,
        seed: 123456,
        playerStats: { lv: 84, mhp: 1963.375, mmp: 306.625, exp: 1234.8, gold: 9876.5 }
    });
    engine.setCompanions([{ uid: 'c1', name: '血盟騎士', mhp: 1520.875, hp: 1410.625 }]);
    assert.equal(engine.player.hp, 1963);
    assert.equal(engine.player.mhp, 1963);
    assert.equal(engine.player.mp, 306);
    assert.equal(engine.player.mmp, 306);
    assert.equal(engine.state.companions[0].mhp, 1520);
    assert.equal(engine.state.companions[0].hp, 1410);
});

test('v3.0-Tier1-HD: all 14 HD UI PNGs match exact dimensions, 9-slice 64/20 cuts & auto smoothing across scene/theme/shell', () => {
    const hdSpecs = [
        ['rpg/ui/l1_dragon_bar_hd.png', 1536, 176],
        ['rpg/ui/l1_dock_right_grid_hd.png', 580, 320],
        ['rpg/ui/l1_stat_medallions_hd.png', 768, 512],
        ['rpg/ui/l1_menu_icons_hd.png', 950, 420],
        ['rpg/ui/l1_buff_icons_hd.png', 512, 512],
        ['rpg/ui/l1_window_frame_9slice_hd.png', 512, 512],
        ['rpg/ui/l1_window_frame_thin_9slice_hd.png', 256, 256],
        ['rpg/ui/l1_close_ear_hd.png', 136, 116],
        ['rpg/ui/l1_scroll_spear_hd.png', 56, 344],
        ['rpg/ui/l1_scroll_spear_gold_hd.png', 68, 592],
        ['rpg/ui/l1_day_night_hd.png', 444, 68],
        ['rpg/ui/l1_parchment_bg_hd.png', 476, 686],
        ['rpg/ui/l1_bag_cell_hd.png', 68, 68],
        ['rpg/ui/l1_bag_shell_hd.png', 386, 564]
    ];
    for (const [rel, ew, eh] of hdSpecs) {
        assert.equal(existsSync(join(ROOT, rel)), true, `Missing HD asset: ${rel}`);
        const buf = readFileSync(join(ROOT, rel));
        assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47', `${rel} invalid PNG header`);
        assert.equal(buf.readUInt32BE(16), ew, `${rel} expected width ${ew}`);
        assert.equal(buf.readUInt32BE(20), eh, `${rel} expected height ${eh}`);
    }

    const sceneSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    for (const ref of [
        'rpg/ui/l1_dock_right_grid_hd.png?v=l1hd2',
        'rpg/ui/l1_stat_medallions_hd.png?v=l1hd2',
        'rpg/ui/l1_menu_icons_hd.png?v=l1hd2',
        'rpg/ui/l1_buff_icons_hd.png?v=l1hd2',
        'rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2',
        'rpg/ui/l1_window_frame_thin_9slice_hd.png?v=l1hd2',
        'rpg/ui/l1_close_ear_hd.png?v=l1hd2',
        'rpg/ui/l1_scroll_spear_hd.png?v=l1hd2',
        'rpg/ui/l1_day_night_hd.png?v=l1hd2',
        'rpg/ui/l1_parchment_bg_hd.png?v=l1hd2'
    ]) {
        assert.ok(sceneSrc.includes(ref), `rpg-scene.js must mount ${ref}`);
    }
    assert.ok(sceneSrc.includes('l1_window_frame_9slice_hd.png?v=l1hd2") 64 /'));
    assert.ok(sceneSrc.includes('l1_window_frame_thin_9slice_hd.png?v=l1hd2") 20 /'));

    const css = LINEAGE_THEME.buildThemeCss();
    assert.ok(css.includes('l1_window_frame_9slice_hd.png?v=l1hd2") 64 /'));
    assert.ok(css.includes('l1_window_frame_thin_9slice_hd.png?v=l1hd2") 20 /'));
    assert.ok(css.includes('l1_bag_shell_hd.png?v=l1hd2'));
    assert.ok(css.includes('l1_bag_cell_hd.png?v=l1hd2'));
    assert.ok(css.includes('l1_menu_icons_hd.png?v=l1hd2'));
    assert.ok(css.includes('l1_dock_right_grid_hd.png?v=l1hd2'));
    assert.ok(css.includes('l1_close_ear_hd.png?v=l1hd2'));
    assert.ok(css.includes('l1_scroll_spear_hd.png?v=l1hd2'));

    const shellSrc = readFileSync(join(ROOT, 'mod/mod-shell-integrate.js'), 'utf8');
    assert.ok(shellSrc.includes('rpg/ui/l1_menu_icons_hd.png?v=l1hd2'));
});

test('v3.0-classic-hud: boss-hall death skips #rpg-death-banner, defeat report owns revive and cannot be dismissed while dead', () => {
    const sceneSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    assert.ok(sceneSrc.includes("deathBannerEl.style.display = (p.dead && !(mapData && mapData.isBossHall)) ? 'block' : 'none';"));
    assert.ok(sceneSrc.includes("(isWin ? '通關耗時' : '戰鬥耗時')"));
    assert.ok(!sceneSrc.includes('">通關耗時 <strong'));
    assert.ok(sceneSrc.includes('function isDeadInBossHall()'));
    assert.ok(sceneSrc.includes("if (isDeadInBossHall()) return; if (battleReportModalEl) battleReportModalEl.style.display = 'none';"));
    assert.ok(sceneSrc.includes("if (!isDeadInBossHall()) battleReportModalEl.style.display = 'none';"));
    assert.ok(sceneSrc.includes("bossHallModalEl.style.display = 'none'; reshowDefeatReportIfDead();"));
    assert.ok(sceneSrc.includes("if (engine.player.dead) engine.dispatchCommand({ type: 'revive' });"));
});

test('v3.0-Tier2-Login-HD: all 16 Tier-2 HD UI PNGs match dimensions, login plaques & reversible emoji cleaning work cleanly', () => {
    const tier2Specs = [
        ['rpg/ui/l1_login_plaque_primary_hd.png', 576, 112],
        ['rpg/ui/l1_login_plaque_secondary_hd.png', 576, 112],
        ['rpg/ui/l1_btn_9slice_hd.png', 192, 96],
        ['rpg/ui/l1_btn_active_9slice_hd.png', 192, 96],
        ['rpg/ui/l1_slate_tile_hd.png', 336, 512],
        ['rpg/ui/l1_chat_slate_tile_hd.png', 632, 132],
        ['rpg/ui/l1_hp_bar_hd.png', 282, 40],
        ['rpg/ui/l1_mp_bar_hd.png', 272, 40],
        ['rpg/ui/l1_exp_bar_hd.png', 282, 40],
        ['rpg/ui/l1_zone_safety_hd.png', 436, 96],
        ['rpg/ui/l1_zone_combat_hd.png', 436, 96],
        ['rpg/ui/l1_lawful_badge_hd.png', 192, 68],
        ['rpg/ui/l1_ime_zh_hd.png', 48, 48],
        ['rpg/ui/l1_btn_restart_hd.png', 232, 84],
        ['rpg/ui/l1_btn_quit_hd.png', 136, 84],
        ['rpg/ui/l1_btn_cancel_hd.png', 116, 60]
    ];
    for (const [rel, ew, eh] of tier2Specs) {
        assert.equal(existsSync(join(ROOT, rel)), true, `Missing Tier-2 HD asset: ${rel}`);
        const buf = readFileSync(join(ROOT, rel));
        assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47', `${rel} invalid PNG header`);
        assert.equal(buf.readUInt32BE(16), ew, `${rel} expected width ${ew}`);
        assert.equal(buf.readUInt32BE(20), eh, `${rel} expected height ${eh}`);
    }

    const css = LINEAGE_THEME.buildThemeCss();
    assert.ok(css.includes('l1_login_plaque_primary_hd.png?v=l1hd3'));
    assert.ok(css.includes('l1_login_plaque_secondary_hd.png?v=l1hd3'));
    assert.ok(css.includes('l1_btn_9slice_hd.png?v=l1hd3") 16 fill / 5px stretch'));
    assert.ok(css.includes('l1_btn_active_9slice_hd.png?v=l1hd3") 16 fill / 5px stretch'));
    assert.ok(css.includes('grid-template-columns: 1fr 1fr'));
    assert.ok(css.includes('html.l1-theme #login-art-stage'));
    assert.ok(css.includes('html.l1-theme #afk-plugin-panel .m-dex-entry-row button'));
    assert.ok(css.includes('html.l1-theme #main-menu > p'));

    const sceneSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    for (const ref of [
        'rpg/ui/l1_zone_safety_hd.png?v=l1hd3',
        'rpg/ui/l1_zone_combat_hd.png?v=l1hd3',
        'rpg/ui/l1_lawful_badge_hd.png?v=l1hd3',
        'rpg/ui/l1_ime_zh_hd.png?v=l1hd3',
        'rpg/ui/l1_btn_restart_hd.png?v=l1hd3',
        'rpg/ui/l1_btn_quit_hd.png?v=l1hd3',
        'rpg/ui/l1_btn_cancel_hd.png?v=l1hd3',
        'rpg/ui/l1_slate_tile_hd.png?v=l1hd3',
        'rpg/ui/l1_chat_slate_tile_hd.png?v=l1hd3',
        'rpg/ui/l1_hp_bar_hd.png?v=l1hd3',
        'rpg/ui/l1_mp_bar_hd.png?v=l1hd3',
        'rpg/ui/l1_exp_bar_hd.png?v=l1hd3'
    ]) {
        assert.ok(sceneSrc.includes(ref), `rpg-scene.js must reference ${ref}`);
    }

    const shellSrc = readFileSync(join(ROOT, 'mod/mod-shell-integrate.js'), 'utf8');
    assert.ok(shellSrc.includes("menu.insertBefore(lBtn, startBtn.nextSibling)"), 'Login RPG plaque button must be placed right after #btn-start-menu');
    assert.equal(shellSrc.includes('📖 怪物/掉落查詢'), false, 'extraTools dex label must not contain emoji');
    assert.equal(shellSrc.includes('📚 遊戲小百科'), false, 'extraTools wiki label must not contain emoji');

    assert.equal(LINEAGE_THEME.stripLeadingEmoji('✨ 戰鬥特效：開啟'), '戰鬥特效：開啟');
    assert.equal(LINEAGE_THEME.stripLeadingEmoji('🔢 傷害數字：關閉'), '傷害數字：關閉');
    assert.equal(LINEAGE_THEME.stripLeadingEmoji('⚙️ 其他功能'), '其他功能');
    assert.equal(LINEAGE_THEME.stripLeadingEmoji('🔍 搜尋名稱…(武/防/道具共用)'), '搜尋名稱…(武/防/道具共用)');
    assert.equal(LINEAGE_THEME.stripLeadingEmoji('🗑️ 快速廢品'), '快速廢品');
    assert.equal(LINEAGE_THEME.stripLeadingEmoji('2D 討伐殿堂'), '2D 討伐殿堂');
    assert.equal(LINEAGE_THEME.stripLeadingEmoji('+9 歐西里斯雙手劍'), '+9 歐西里斯雙手劍');

    // Mock DOM 可逆 Emoji 清理與還原驗證
    const makeMockBtn = (txt) => {
        const attrs = {};
        const tn = { nodeType: 3, nodeValue: txt };
        return {
            childNodes: [tn],
            getAttribute: (k) => (k in attrs ? attrs[k] : null),
            setAttribute: (k, v) => { attrs[k] = String(v); },
            removeAttribute: (k) => { delete attrs[k]; },
            get text() { return tn.nodeValue; }
        };
    };
    const b1 = makeMockBtn('✨ 戰鬥特效：開啟');
    const b2 = makeMockBtn('🔌 外掛');
    const inp = {
        placeholder: '🔍 搜尋名稱…',
        _attrs: {},
        getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
        setAttribute(k, v) { this._attrs[k] = String(v); },
        removeAttribute(k) { delete this._attrs[k]; }
    };
    const mockDoc = {
        querySelectorAll(sel) {
            if (sel.includes('data-l1-orig-text')) return [b1, b2].filter((x) => x.getAttribute('data-l1-orig-text') !== null);
            if (sel.includes('data-l1-orig-ph')) return inp.getAttribute('data-l1-orig-ph') !== null ? [inp] : [];
            if (sel.includes('#afk-toggles-entry')) return [b1, b2];
            if (sel.includes('placeholder')) return [inp];
            return [];
        }
    };
    const cleaned = LINEAGE_THEME.cleanUiEmojis(mockDoc);
    assert.equal(cleaned, 3);
    assert.equal(b1.text, '戰鬥特效：開啟');
    assert.equal(b2.text, '外掛');
    assert.equal(inp.placeholder, '搜尋名稱…');
    const restored = LINEAGE_THEME.restoreUiEmojis(mockDoc);
    assert.equal(restored, 3);
    assert.equal(b1.text, '✨ 戰鬥特效：開啟');
    assert.equal(b2.text, '🔌 外掛');
    assert.equal(inp.placeholder, '🔍 搜尋名稱…');
});

test('v3.0-Town-HD-Backdrop: all 23 safe-zone HD-2D 1600x900 backdrops, castle/town disambiguation, fullwidth URL encoding & reversible map override', () => {
    function readJpegSize(buf) {
        assert.equal(buf[0], 0xff);
        assert.equal(buf[1], 0xd8);
        let pos = 2;
        while (pos + 9 < buf.length) {
            if (buf[pos] !== 0xff) { pos++; continue; }
            const marker = buf[pos + 1];
            if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
                return { height: buf.readUInt16BE(pos + 5), width: buf.readUInt16BE(pos + 7) };
            }
            if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
                pos += 2; continue;
            }
            const segLen = buf.readUInt16BE(pos + 2);
            pos += 2 + segLen;
        }
        throw new Error('SOF marker not found');
    }

    const expectedTowns = [
        'rpg/arenas/town_talking_hd.jpg',
        'rpg/arenas/town_giran_hd.jpg',
        'rpg/arenas/town_gludin_hd.jpg',
        'rpg/arenas/town_aden_hd.jpg',
        'rpg/arenas/town_silver_knight_hd.jpg',
        'rpg/arenas/town_elf_hd.jpg',
        'rpg/arenas/town_heine_hd.jpg',
        'rpg/arenas/town_oren_hd.jpg',
        'rpg/arenas/town_witon_hd.jpg',
        'rpg/arenas/town_ivory_tower_hd.jpg',
        'rpg/arenas/town_gludio_hd.jpg',
        'rpg/arenas/town_pirate_village_hd.jpg',
        'rpg/arenas/town_silent_hd.jpg',
        'rpg/arenas/town_hyperia_hd.jpg',
        'rpg/arenas/town_behemoth_hd.jpg',
        'rpg/arenas/town_kent_castle_hd.jpg',
        'rpg/arenas/town_windwood_castle_hd.jpg',
        'rpg/arenas/town_heine_castle_hd.jpg',
        'rpg/arenas/town_sherine_hd.jpg',
        'rpg/arenas/town_flame_audience_hd.jpg',
        'rpg/arenas/town_pride_hd.jpg',
        'rpg/arenas/town_rift_hd.jpg',
        'rpg/arenas/town_elder_council_hd.jpg'
    ];
    for (const rel of expectedTowns) {
        assert.equal(existsSync(join(ROOT, rel)), true, `Missing HD town backdrop: ${rel}`);
        const buf = readFileSync(join(ROOT, rel));
        const sz = readJpegSize(buf);
        assert.equal(sz.width, 1600, `${rel} expected width 1600`);
        assert.equal(sz.height, 900, `${rel} expected height 900`);
    }

    const css = LINEAGE_THEME.buildThemeCss();
    assert.ok(css.includes('html.l1-theme #map-view-panel > .panel-header'), 'Must style map panel header with slate');
    assert.ok(css.includes('html.l1-theme #town-npc-map, html.l1-theme #battle-view.has-bg'), 'Must frame map viewport with bronze border');
    assert.ok(css.includes('html.l1-theme .town-npc .tn-label'), 'Must style classical NPC nameplates');
    assert.ok(css.includes('html.l1-theme .town-npc.wandering-player .tn-label'), 'Must style wandering player nameplates');
    assert.equal(/display\s*:\s*[^;]*!important/i.test(css), false, 'Theme CSS must never force display !important');

    // Test unencoded, URL-encoded (including fullwidth parentheses), silentcave alias, castle vs town disambiguation & fallback warm-overlay + full restore
    function makeMockMapDoc(initialBg) {
        const attrs = {};
        const mapEl = {
            style: { backgroundImage: initialBg },
            getAttribute: (k) => (k in attrs ? attrs[k] : null),
            setAttribute: (k, v) => { attrs[k] = String(v); },
            removeAttribute: (k) => { delete attrs[k]; }
        };
        return {
            mapEl,
            getElementById: (id) => (id === 'town-npc-map' ? mapEl : null)
        };
    }

    const rawBg = 'linear-gradient(rgba(15,23,42,.12), rgba(15,23,42,.30)), url("assets/area/1920x1080/說話之島村莊.jpg")';
    const d1 = makeMockMapDoc(rawBg);
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(d1), true);
    assert.ok(d1.mapEl.style.backgroundImage.includes('rpg/arenas/town_talking_hd.jpg?v=l1town2'));
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(d1), false, 'Idempotent repeated sync should return false');
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(d1), true);
    assert.equal(d1.mapEl.style.backgroundImage, rawBg);

    const encBg = 'linear-gradient(rgba(15,23,42,.12), rgba(15,23,42,.30)), url("assets/area/1920x1080/%E5%A5%87%E5%B2%A9%E5%9F%8E%E9%8E%AE.jpg")';
    const d2 = makeMockMapDoc(encBg);
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(d2), true);
    assert.ok(d2.mapEl.style.backgroundImage.includes('rpg/arenas/town_giran_hd.jpg?v=l1town2'));
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(d2), true);
    assert.equal(d2.mapEl.style.backgroundImage, encBg);

    const encIvoryBg = `linear-gradient(rgba(15,23,42,.12), rgba(15,23,42,.30)), url("assets/area/1920x1080/${encodeURIComponent('象牙塔（1~3樓）.jpg')}")`;
    const dIvory = makeMockMapDoc(encIvoryBg);
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(dIvory), true);
    assert.ok(dIvory.mapEl.style.backgroundImage.includes('rpg/arenas/town_ivory_tower_hd.jpg?v=l1town2'));
    assert.equal(dIvory.mapEl.getAttribute('data-l1-town'), 'town_ivory_tower');
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(dIvory), true);
    assert.equal(dIvory.mapEl.style.backgroundImage, encIvoryBg);

    const silentAliasBg = 'linear-gradient(rgba(15,23,42,.12), rgba(15,23,42,.30)), url("assets/bg/towns/silentcave.png")';
    const dSilent = makeMockMapDoc(silentAliasBg);
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(dSilent), true);
    assert.ok(dSilent.mapEl.style.backgroundImage.includes('rpg/arenas/town_silent_hd.jpg?v=l1town2'));
    assert.equal(dSilent.mapEl.getAttribute('data-l1-town'), 'town_silent');
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(dSilent), true);
    assert.equal(dSilent.mapEl.style.backgroundImage, silentAliasBg);

    // 海音城（攻城城堡）與海音城鎮必須精確區分
    const heineCastleBg = 'linear-gradient(rgba(15,23,42,.12), rgba(15,23,42,.30)), url("assets/area/1920x1080/海音城.jpg")';
    const dHeineC = makeMockMapDoc(heineCastleBg);
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(dHeineC), true);
    assert.ok(dHeineC.mapEl.style.backgroundImage.includes('rpg/arenas/town_heine_castle_hd.jpg?v=l1town2'));
    assert.equal(dHeineC.mapEl.getAttribute('data-l1-town'), 'town_heine_castle');
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(dHeineC), true);
    assert.equal(dHeineC.mapEl.style.backgroundImage, heineCastleBg);

    const otherBg = 'linear-gradient(rgba(15,23,42,.12), rgba(15,23,42,.30)), url("assets/area/1920x1080/未收錄安全區.jpg")';
    const d3 = makeMockMapDoc(otherBg);
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(d3), true);
    assert.ok(d3.mapEl.style.backgroundImage.includes('rgba(12, 9, 6,'));
    assert.equal(d3.mapEl.style.backgroundImage.includes('15,23,42'), false);
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(d3), true);
    assert.equal(d3.mapEl.style.backgroundImage, otherBg);
});

test('v3.0-BossHall-Redesign: 5 HD 640x360 boss portraits, dual-column hall stage, dual plaques & stretch 9-slice buttons', () => {
    function readJpegSize(buf) {
        assert.equal(buf[0], 0xff);
        assert.equal(buf[1], 0xd8);
        let pos = 2;
        while (pos + 9 < buf.length) {
            if (buf[pos] !== 0xff) { pos++; continue; }
            const marker = buf[pos + 1];
            if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
                return { height: buf.readUInt16BE(pos + 5), width: buf.readUInt16BE(pos + 7) };
            }
            if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
                pos += 2; continue;
            }
            const segLen = buf.readUInt16BE(pos + 2);
            pos += 2 + segLen;
        }
        throw new Error('SOF marker not found');
    }

    for (const bid of ['blackelder', 'baphomet', 'dk', 'elder', 'kurt']) {
        const rel = `rpg/ui/l1_boss_${bid}_hd.jpg`;
        assert.equal(existsSync(join(ROOT, rel)), true, `Missing boss HD art: ${rel}`);
        const sz = readJpegSize(readFileSync(join(ROOT, rel)));
        assert.equal(sz.width, 640, `${rel} expected width 640`);
        assert.equal(sz.height, 360, `${rel} expected height 360`);
    }

    const sceneSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    for (const marker of [
        '.rpg-hall-stage',
        '.rpg-hall-roster',
        '.rpg-hall-hero',
        '.rpg-hall-mech-chip',
        'data-hall-select',
        'rpg-hall-act-primary',
        'rpg-hall-act-secondary',
        'rpg/ui/l1_boss_dk_hd.jpg?v=l1boss8'
    ]) {
        assert.ok(sceneSrc.includes(marker), `rpg-scene.js missing ${marker}`);
    }

    const css = LINEAGE_THEME.buildThemeCss();
    assert.ok(css.includes('.rpg-hall-act-primary:not([disabled])'));
    assert.ok(css.includes('.rpg-hall-act-secondary:not([disabled])'));
    assert.ok(css.includes('[data-sandbox-tier].is-on'));
    assert.ok(css.includes('[data-hall-diff].is-on'));
    assert.equal(/display\s*:\s*[^;]*!important/i.test(css), false, 'Theme CSS must never force display !important');
});

test('v3.0-Town-NPC-Spots: all 23 safe-zone HD landmark spots maintain safe bounds/spacing, dual buyer spots, anti-overlap hitbox & restore cleanly', () => {
    const spotsMap = LINEAGE_THEME.TOWN_HD_NPC_SPOTS;
    const buyersMap = LINEAGE_THEME.TOWN_HD_BUYER_SPOTS;
    const buyersAltMap = LINEAGE_THEME.TOWN_HD_BUYER_SPOTS_ALT;
    assert.ok(spotsMap && buyersMap && buyersAltMap);

    const expectedCounts = {
        town_talking: 12,
        town_giran: 11,
        town_gludin: 5,
        town_aden: 7,
        town_silver_knight: 8,
        town_elf: 15,
        town_heine: 7,
        town_oren: 6,
        town_witon: 10,
        town_ivory_tower: 9,
        town_gludio: 2,
        town_pirate_village: 4,
        town_silent: 9,
        town_hyperia: 5,
        town_behemoth: 5,
        town_kent_castle: 8,
        town_windwood_castle: 6,
        town_heine_castle: 6,
        town_sherine: 3,
        town_flame_audience: 5,
        town_pride: 4,
        town_rift: 2,
        town_elder_council: 3
    };

    for (const [tid, count] of Object.entries(expectedCounts)) {
        const entries = Object.entries(spotsMap[tid] || {});
        assert.equal(entries.length, count, `${tid} expected ${count} NPCs`);
        for (let i = 0; i < entries.length; i++) {
            const [name, [x, y]] = entries[i];
            assert.ok(x >= 10 && x <= 92 && y >= 20 && y <= 92, `${tid} ${name} out of bounds: [${x}, ${y}]`);
            for (let j = i + 1; j < entries.length; j++) {
                const [name2, [x2, y2]] = entries[j];
                const dist = Math.hypot(x - x2, y - y2);
                assert.ok(dist >= 8.5, `${tid} ${name} vs ${name2} too close (${dist.toFixed(1)}%)`);
            }
        }
        assert.ok(Array.isArray(buyersMap[tid]) && buyersMap[tid].length === 2);
        assert.ok(Array.isArray(buyersAltMap[tid]) && buyersAltMap[tid].length === 2);
        const [bx1, by1] = buyersMap[tid];
        const [bx2, by2] = buyersAltMap[tid];
        assert.ok(bx1 >= 12 && bx1 <= 90 && by1 >= 24 && by1 <= 90, `${tid} B1 out of bounds: [${bx1}, ${by1}]`);
        assert.ok(bx2 >= 12 && bx2 <= 90 && by2 >= 24 && by2 <= 90, `${tid} B2 out of bounds: [${bx2}, ${by2}]`);
        assert.ok(Math.hypot(bx1 - bx2, by1 - by2) >= 12.5, `${tid} B1 vs B2 too close`);
        for (const [name, [nx, ny]] of entries) {
            assert.ok(Math.hypot(bx1 - nx, by1 - ny) >= 11.5, `${tid} B1 too close to ${name}`);
            assert.ok(Math.hypot(bx2 - nx, by2 - ny) >= 10.5, `${tid} B2 too close to ${name}`);
        }
    }

    function makeNpcNode(name, left, top, isWanderer, title) {
        const attrs = {};
        return {
            className: isWanderer ? 'town-npc wandering-player' : 'town-npc',
            style: { left: `${left}%`, top: `${top}%`, zIndex: String(Math.round(top * 10)) },
            querySelector(sel) {
                if (sel === '.tn-name') return { textContent: name };
                if (sel === '.tn-title') return { textContent: title || '' };
                return null;
            },
            setAttribute(k, v) { attrs[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
            removeAttribute(k) { delete attrs[k]; }
        };
    }

    const nBasin = makeNpcNode('巴辛', 48, 40, false, '妖魔商人');
    const nPandora = makeNpcNode('潘朵拉', 51, 82, false, '黑市');
    const nBuyer = makeNpcNode('大盤商', 57.5, 55, true, '玩家收購'); // 故意撞到新版巴辛 (57.5, 55)
    const mapAttrs = {};
    const mapEl = {
        style: { backgroundImage: 'linear-gradient(rgba(15,23,42,0.12), rgba(15,23,42,0.28)), url("assets/bg/towns/說話之島村莊.jpg")' },
        setAttribute(k, v) { mapAttrs[k] = String(v); },
        getAttribute(k) { return Object.prototype.hasOwnProperty.call(mapAttrs, k) ? mapAttrs[k] : null; },
        removeAttribute(k) { delete mapAttrs[k]; },
        querySelectorAll(sel) {
            return sel === '.town-npc' ? [nBasin, nPandora, nBuyer] : [];
        }
    };
    const fakeDoc = {
        getElementById(id) { return id === 'town-npc-map' ? mapEl : null; }
    };

    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(fakeDoc), true);
    assert.equal(mapEl.getAttribute('data-l1-town'), 'town_talking');
    assert.equal(nBasin.style.left, '57.5%');
    assert.equal(nBasin.style.top, '55%');
    assert.equal(nBasin.style.zIndex, '550');
    assert.equal(nBasin.getAttribute('data-l1-role'), 'shop');
    assert.equal(nPandora.style.left, '56%');
    assert.equal(nPandora.style.top, '78%');
    assert.equal(nPandora.getAttribute('data-l1-role'), 'blackmarket');
    assert.equal(nBuyer.getAttribute('data-l1-role'), null, 'Wandering player should keep its own purple style');
    // 收購玩家無條件搬移至 town_talking 安全預留點 [46, 68]，並驗證貼身熱區/名牌降落/貼地及無損還原
    assert.equal(nBuyer.style.left, '46%');
    assert.equal(nBuyer.style.top, '68%');
    // 已套用下再同步不會產生無謂改寫
    assert.equal(LINEAGE_THEME.syncTownNpcSpots(fakeDoc, 'town_talking'), 0);

    // 驗證雙收購玩家（含希培利亞情境）：強制移至 B1/B2、建立 .l1-buyer-hit 貼身熱區、拉回名牌與貼地並 100% 無損還原
    function makeBuyerNode(name, title, left, top, imgSrc) {
        const attrs = {}, lblAttrs = {}, bodyAttrs = {};
        const lbl = {
            style: { bottom: '', marginBottom: '', transform: '' },
            getAttribute: (k) => (k in lblAttrs ? lblAttrs[k] : null),
            setAttribute: (k, v) => { lblAttrs[k] = String(v); },
            removeAttribute: (k) => { delete lblAttrs[k]; }
        };
        const body = {
            src: imgSrc, complete: true, style: { transform: '' },
            getAttribute: (k) => (k in bodyAttrs ? bodyAttrs[k] : null),
            setAttribute: (k, v) => { bodyAttrs[k] = String(v); },
            removeAttribute: (k) => { delete bodyAttrs[k]; }
        };
        let hit = null;
        const el = {
            className: 'town-npc wandering-player',
            style: { left: `${left}%`, top: `${top}%`, zIndex: String(Math.round(top * 10)) },
            getAttribute: (k) => (k in attrs ? attrs[k] : null),
            setAttribute: (k, v) => { attrs[k] = String(v); },
            removeAttribute: (k) => { delete attrs[k]; },
            appendChild(c) { c.parentNode = el; if (c.className === 'l1-buyer-hit') hit = c; },
            removeChild(c) { if (c === hit) hit = null; },
            querySelector(sel) {
                if (sel === '.tn-name') return { textContent: name };
                if (sel === '.tn-title') return { textContent: title };
                if (sel === '.tn-label') return lbl;
                if (sel === '.tn-body') return body;
                if (sel === '.l1-buyer-hit') return hit;
                return null;
            }
        };
        return el;
    }
    const hShenien = makeNpcNode('希蓮恩', 46, 60, false, '試煉');
    const hBartel = makeNpcNode('巴特爾', 72, 54, false, '製作');
    const hBuyerGold = makeBuyerNode('回卷', '[金幣收購]', 56, 59, 'assets/classanim/男騎士/unarmed_idle_0.png');
    const hBuyerDia = makeBuyerNode('大盤商', '[龍鑽收購]', 57, 60, 'assets/classanim/真夏納男法師/unarmed_idle_0.png');
    const hypAttrs = {};
    const hypMapEl = {
        style: { backgroundImage: 'linear-gradient(rgba(15,23,42,0.12), rgba(15,23,42,0.28)), url("assets/area/1920x1080/希培利亞.jpg")' },
        setAttribute: (k, v) => { hypAttrs[k] = String(v); },
        getAttribute: (k) => (k in hypAttrs ? hypAttrs[k] : null),
        removeAttribute: (k) => { delete hypAttrs[k]; },
        querySelectorAll(sel) {
            if (sel === '.town-npc') return [hShenien, hBartel, hBuyerGold, hBuyerDia];
            if (sel === '.town-npc.wandering-player') return [hBuyerGold, hBuyerDia];
            return [];
        }
    };
    const fakeHypDoc = {
        getElementById: (id) => (id === 'town-npc-map' ? hypMapEl : null),
        createElement: (tag) => ({ tagName: tag.toUpperCase(), className: '', style: {}, setAttribute() {} })
    };
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(fakeHypDoc), true);
    // 即使原座標 [56, 59] 距希蓮恩剛好 >= 10%，仍必須無條件移至希培利亞專屬安全雙點 [34, 67] 與 [62, 66]
    assert.equal(hBuyerGold.style.left, '34%');
    assert.equal(hBuyerGold.style.top, '67%');
    assert.equal(hBuyerDia.style.left, '62%');
    assert.equal(hBuyerDia.style.top, '66%');
    assert.ok(hBuyerGold.querySelector('.l1-buyer-hit'), 'Buyer 1 must receive compact .l1-buyer-hit hitbox');
    assert.ok(parseFloat(hBuyerGold.querySelector('.l1-buyer-hit').style.width) <= 52, 'Buyer hitbox width must stay compact');
    assert.ok(parseFloat(hBuyerDia.querySelector('.l1-buyer-hit').style.height) <= 64, 'Buyer hitbox height must stay capped');
    assert.ok(hBuyerGold.querySelector('.tn-label').style.bottom.endsWith('%'), 'Buyer label bottom must drop onto real head');
    assert.ok(hBuyerGold.querySelector('.tn-body').style.transform.includes('translateY('), 'Buyer body must ground-align');
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(fakeHypDoc), true);
    assert.equal(hBuyerGold.style.left, '56%');
    assert.equal(hBuyerGold.style.top, '59%');
    assert.equal(hBuyerGold.querySelector('.l1-buyer-hit'), null);
    assert.equal(hBuyerGold.querySelector('.tn-label').style.bottom, '');
    assert.equal(hBuyerGold.querySelector('.tn-body').style.transform, '');

    // 關閉主題應 100% 無損還原底圖、NPC 原始座標與角色徽點屬性
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(fakeDoc), true);
    assert.equal(mapEl.getAttribute('data-l1-town'), null);
    assert.equal(nBasin.style.left, '48%');
    assert.equal(nBasin.style.top, '40%');
    assert.equal(nBasin.getAttribute('data-l1-orig-left'), null);
    assert.equal(nBasin.getAttribute('data-l1-role'), null);
    assert.equal(nPandora.getAttribute('data-l1-role'), null);
    assert.equal(nBuyer.style.left, '57.5%');
    assert.equal(nBuyer.style.top, '55%');

    // 驗證海音／歐瑞「血盟」動態改為盟主名稱時仍可正確對位、多文位於東側河畔演武坪（不擋橋口）且雙收購皆無損還原
    const nHeineClan = makeNpcNode('王者盟主', 50, 50, false, '血盟');
    const nHeineDoven = makeNpcNode('多文', 57.5, 55, false, '試煉');
    const nHeineB1 = makeBuyerNode('回卷', '[金幣收購]', 58, 56, 'assets/classanim/男騎士/unarmed_idle_0.png');
    const nHeineB2 = makeBuyerNode('大盤商', '[龍鑽收購]', 84, 62, 'assets/classanim/真夏納男法師/unarmed_idle_0.png');
    const heineAttrs = {};
    const heineMapEl = {
        style: { backgroundImage: 'linear-gradient(rgba(15,23,42,0.12), rgba(15,23,42,0.28)), url("assets/area/1920x1080/海音城鎮.jpg")' },
        setAttribute(k, v) { heineAttrs[k] = String(v); },
        getAttribute(k) { return Object.prototype.hasOwnProperty.call(heineAttrs, k) ? heineAttrs[k] : null; },
        removeAttribute(k) { delete heineAttrs[k]; },
        querySelectorAll(sel) {
            if (sel === '.town-npc') return [nHeineClan, nHeineDoven, nHeineB1, nHeineB2];
            if (sel === '.town-npc.wandering-player') return [nHeineB1, nHeineB2];
            return [];
        }
    };
    const fakeHeineDoc = {
        getElementById(id) { return id === 'town-npc-map' ? heineMapEl : null; },
        createElement: (tag) => ({ tagName: tag.toUpperCase(), className: '', style: {}, setAttribute() {} })
    };
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(fakeHeineDoc), true);
    assert.ok(heineMapEl.style.backgroundImage.includes('rpg/arenas/town_heine_hd.jpg?v=l1town3'));
    assert.equal(nHeineClan.style.left, '79%');
    assert.equal(nHeineClan.style.top, '46%');
    assert.equal(nHeineDoven.style.left, '86.5%');
    assert.equal(nHeineDoven.style.top, '63%');
    assert.equal(nHeineB1.style.left, '40%');
    assert.equal(nHeineB1.style.top, '60%');
    assert.equal(nHeineB2.style.left, '55%');
    assert.equal(nHeineB2.style.top, '49%');
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(fakeHeineDoc), true);
    assert.equal(nHeineClan.style.left, '50%');
    assert.equal(nHeineClan.style.top, '50%');
    assert.equal(nHeineDoven.style.left, '57.5%');
    assert.equal(nHeineDoven.style.top, '55%');
    assert.equal(nHeineB1.style.left, '58%');
    assert.equal(nHeineB2.style.left, '84%');

    const nOrenClan = makeNpcNode('雪山盟主', 22, 72, false, '血盟');
    const orenAttrs = {};
    const orenMapEl = {
        style: { backgroundImage: 'linear-gradient(rgba(15,23,42,0.12), rgba(15,23,42,0.28)), url("assets/area/1920x1080/歐瑞村莊.jpg")' },
        setAttribute(k, v) { orenAttrs[k] = String(v); },
        getAttribute(k) { return Object.prototype.hasOwnProperty.call(orenAttrs, k) ? orenAttrs[k] : null; },
        removeAttribute(k) { delete orenAttrs[k]; },
        querySelectorAll(sel) { return sel === '.town-npc' ? [nOrenClan] : []; }
    };
    const fakeOrenDoc = { getElementById(id) { return id === 'town-npc-map' ? orenMapEl : null; } };
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(fakeOrenDoc), true);
    assert.equal(nOrenClan.style.left, '40.5%');
    assert.equal(nOrenClan.style.top, '84%');
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(fakeOrenDoc), true);
    assert.equal(nOrenClan.style.left, '22%');
    assert.equal(nOrenClan.style.top, '72%');

    // 驗證攻城城堡（肯特城）王座血盟 NPC 無論顯示依詩蒂／特羅斯／盟主名皆對位至王座點，並可無損還原
    const nKentLord = makeNpcNode('依詩蒂', 50, 35, false, '血盟');
    const nKentGuard = makeNpcNode('肯特守衛隊長', 61, 61, false, '城堡護衛');
    const kentAttrs = {};
    const kentMapEl = {
        style: { backgroundImage: 'linear-gradient(rgba(15,23,42,0.12), rgba(15,23,42,0.28)), url("assets/area/1920x1080/肯特城.jpg")' },
        setAttribute(k, v) { kentAttrs[k] = String(v); },
        getAttribute(k) { return Object.prototype.hasOwnProperty.call(kentAttrs, k) ? kentAttrs[k] : null; },
        removeAttribute(k) { delete kentAttrs[k]; },
        querySelectorAll(sel) { return sel === '.town-npc' ? [nKentLord, nKentGuard] : []; }
    };
    const fakeKentDoc = { getElementById(id) { return id === 'town-npc-map' ? kentMapEl : null; } };
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(fakeKentDoc), true);
    assert.equal(nKentLord.style.left, '54.2%');
    assert.equal(nKentLord.style.top, '30.5%');
    assert.equal(nKentGuard.style.left, '83.5%');
    assert.equal(nKentGuard.style.top, '54%');
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(fakeKentDoc), true);
    assert.equal(nKentLord.style.left, '50%');
    assert.equal(nKentGuard.style.left, '61%');

    // 驗證長老會議廳「真．冥皇丹特斯」（含中點/全形句點容錯）對位
    const nDantes = makeNpcNode('真‧冥皇丹特斯', 50, 38, false, '聖地引路人');
    const elderAttrs = {};
    const elderMapEl = {
        style: { backgroundImage: 'linear-gradient(rgba(15,23,42,0.12), rgba(15,23,42,0.28)), url("assets/area/1920x1080/長老會議廳.jpg")' },
        setAttribute(k, v) { elderAttrs[k] = String(v); },
        getAttribute(k) { return Object.prototype.hasOwnProperty.call(elderAttrs, k) ? elderAttrs[k] : null; },
        removeAttribute(k) { delete elderAttrs[k]; },
        querySelectorAll(sel) { return sel === '.town-npc' ? [nDantes] : []; }
    };
    const fakeElderDoc = { getElementById(id) { return id === 'town-npc-map' ? elderMapEl : null; } };
    assert.equal(LINEAGE_THEME.syncTownMapBackdrop(fakeElderDoc), true);
    assert.equal(nDantes.style.left, '50%');
    assert.equal(nDantes.style.top, '35.5%');
    assert.equal(LINEAGE_THEME.restoreTownMapBackdrop(fakeElderDoc), true);
    assert.equal(nDantes.style.top, '38%');

    // 驗證 2D 限定防飛離名牌整隊器（會左右讓位而非飛到頂端，且結束可清乾淨）
    function makeLabel(left, top, w, h, hasCrown) {
        const lAttrs = {};
        return {
            style: { marginBottom: '120px', transform: '' },
            parentElement: { className: hasCrown ? 'town-npc has-castle-crown' : 'town-npc' },
            getBoundingClientRect() {
                return { left, top, right: left + w, bottom: top + h, width: w, height: h };
            },
            setAttribute(k, v) { lAttrs[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(lAttrs, k) ? lAttrs[k] : null; },
            removeAttribute(k) { delete lAttrs[k]; }
        };
    }
    const lblA = makeLabel(300, 120, 60, 16, false);
    const lblB = makeLabel(302, 122, 60, 16, false); // 與 A 嚴重重疊
    const lblMapEl = {
        className: 'show-labels',
        offsetWidth: 800,
        style: {},
        getBoundingClientRect() { return { left: 0, top: 0, right: 448, bottom: 252, width: 448, height: 252 }; },
        querySelectorAll(sel) {
            if (sel === '.town-npc .tn-label') return [lblA, lblB];
            return [];
        },
        removeAttribute() {}
    };
    const fakeLabelDoc = {
        documentElement: { className: 'l1-theme' },
        getElementById(id) { return id === 'town-npc-map' ? lblMapEl : null; }
    };
    const adjustedCount = LINEAGE_THEME.rebalanceTownLabels(fakeLabelDoc);
    assert.equal(adjustedCount, 1);
    assert.equal(lblB.getAttribute('data-l1-label-adj'), '1');
    const mbB = parseFloat(lblB.style.marginBottom || '3');
    assert.ok(mbB <= 30, `marginBottom should be capped cleanly near head, got ${mbB}`);
    assert.ok(lblB.style.transform.includes('translateX') || mbB > 3);
    LINEAGE_THEME.restoreTownNpcSpots(fakeLabelDoc);
    assert.equal(lblB.getAttribute('data-l1-label-adj'), null);
    assert.equal(lblB.style.marginBottom, '');
    assert.equal(lblB.style.transform, '');
});

test('v3.0-MainUI-Overhaul: custom bronze selects, role-coded NPC nameplates, 9-slice NPC modal & full 3-column classic polish', () => {
    assert.equal(LINEAGE_THEME.classifyNpcRole('魔法傳授者', '吉倫'), 'magic');
    assert.equal(LINEAGE_THEME.classifyNpcRole('倉庫', '朵琳'), 'warehouse');
    assert.equal(LINEAGE_THEME.classifyNpcRole('製作', '萊恩'), 'craft');
    assert.equal(LINEAGE_THEME.classifyNpcRole('黑市', '潘朵拉'), 'blackmarket');
    assert.equal(LINEAGE_THEME.classifyNpcRole('妖魔商人', '巴辛'), 'shop');
    assert.equal(LINEAGE_THEME.classifyNpcRole('兌換', '尤麗婭'), 'shop');
    assert.equal(LINEAGE_THEME.classifyNpcRole('試煉', '甘特'), 'quest');
    assert.equal(LINEAGE_THEME.classifyNpcRole('協力', '傭兵公會'), 'ally');
    assert.equal(LINEAGE_THEME.classifyNpcRole('寵物保管', '奧斯丁'), 'pet');
    assert.equal(LINEAGE_THEME.classifyNpcRole('祈禱', '席琳'), 'magic');

    const css = LINEAGE_THEME.buildThemeCss();
    for (const marker of [
        'appearance: none !important;',
        'html.l1-theme #map-view-panel > .panel-header > span::before',
        'html.l1-theme #map-view-panel > .panel-header::after',
        'html.l1-theme #map-view-panel > .panel-header select',
        'html.l1-theme .town-npc.wandering-player .l1-buyer-hit',
        'html.l1-theme #status-panel .status-compact-body',
        'html.l1-theme #combat-log-panel .cf-pill',
        'html.l1-theme #town-interaction-container#town-interaction-container',
        'html.l1-theme .town-npc[data-l1-role="magic"]',
        'html.l1-theme .town-npc[data-l1-role="craft"]',
        'html.l1-theme .town-npc[data-l1-role="blackmarket"]',
        'html.l1-theme #tab-content-panel [class*="bg-slate-"]',
        'html.l1-theme .game-tooltip'
    ]) {
        assert.ok(css.includes(marker), `Theme CSS missing overhaul marker: ${marker}`);
    }
    assert.equal(/display\s*:\s*[^;]*!important/i.test(css), false, 'Theme CSS must never use display !important');
    assert.equal(/:\s*#(?:292f39|555d6a)\b/i.test(css), false, 'Theme CSS must not regress to modern cool blue-grey');
});

test('v3.0-Field-HD-And-Workbench-Polish: 6 HD field backdrops (1600x900), reversible battle-view override & full workbench/inline classic polish', () => {
    function readJpegSize(buf) {
        assert.equal(buf[0], 0xff);
        assert.equal(buf[1], 0xd8);
        let pos = 2;
        while (pos + 9 < buf.length) {
            if (buf[pos] !== 0xff) { pos++; continue; }
            const marker = buf[pos + 1];
            if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
                return { height: buf.readUInt16BE(pos + 5), width: buf.readUInt16BE(pos + 7) };
            }
            if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
                pos += 2; continue;
            }
            const segLen = buf.readUInt16BE(pos + 2);
            pos += 2 + segLen;
        }
        throw new Error('SOF marker not found');
    }

    const expectedFields = [
        'rpg/arenas/field_talking_outskirts_hd.jpg',
        'rpg/arenas/field_gludin_dungeon1_hd.jpg',
        'rpg/arenas/field_giran_dungeon1_hd.jpg',
        'rpg/arenas/field_dragon_valley_hd.jpg',
        'rpg/arenas/field_fire_dragon_hd.jpg',
        'rpg/arenas/field_pride_lower_hd.jpg'
    ];
    for (const rel of expectedFields) {
        assert.equal(existsSync(join(ROOT, rel)), true, `Missing HD field backdrop: ${rel}`);
        const sz = readJpegSize(readFileSync(join(ROOT, rel)));
        assert.equal(sz.width, 1600, `${rel} expected width 1600`);
        assert.equal(sz.height, 900, `${rel} expected height 900`);
    }

    // 驗證可逆式野外戰場背景替換（含未編碼與 URL 編碼檔名、冪等性與無損還原）
    const attrs = {};
    const rawBg = `url("assets/area/1920x1080/${encodeURIComponent('龍之谷.jpg')}")`;
    const bvEl = {
        style: { backgroundImage: rawBg },
        getAttribute: (k) => (k in attrs ? attrs[k] : null),
        setAttribute: (k, v) => { attrs[k] = String(v); },
        removeAttribute: (k) => { delete attrs[k]; }
    };
    const fakeDoc = { getElementById: (id) => (id === 'battle-view' ? bvEl : null) };
    assert.equal(LINEAGE_THEME.syncBattleViewBackdrop(fakeDoc), true);
    assert.ok(bvEl.style.backgroundImage.includes('rpg/arenas/field_dragon_valley_hd.jpg?v=l1field1'));
    assert.equal(bvEl.getAttribute('data-l1-field'), '龍之谷.jpg');
    assert.equal(LINEAGE_THEME.syncBattleViewBackdrop(fakeDoc), false, 'Repeated sync must be idempotent');
    assert.equal(LINEAGE_THEME.restoreBattleViewBackdrop(fakeDoc), true);
    assert.equal(bvEl.style.backgroundImage, rawBg);
    assert.equal(bvEl.getAttribute('data-l1-field'), null);

    // 驗證野外戰場 UI、內嵌工作台與彈窗去藍灰規則齊備
    const css = LINEAGE_THEME.buildThemeCss();
    for (const marker of [
        'html.l1-theme #battle-view .mob-hp-bar > div',
        'html.l1-theme #battle-view .mob-badge-row span',
        'html.l1-theme #battle-view #status-icon-bar:not(:empty)',
        'html.l1-theme #mod-inline-pane [style*="#0f172a"]',
        'html.l1-theme #mod-squad-cmd-host [style*="#0f172a"]',
        'html.l1-theme #mod-vault-modal #mod-snap-now'
    ]) {
        assert.ok(css.includes(marker), `Theme CSS missing v3.0 field/workbench marker: ${marker}`);
    }
});
