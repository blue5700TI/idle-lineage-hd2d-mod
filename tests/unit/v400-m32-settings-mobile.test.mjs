import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);
const GS = require('../../core/game-settings.js');
const MC = require('../../ui/mobile-compact.js');
const WM = require('../../ui/l1-window-manager.js');

test('v4.0 M3.2: core/game-settings 提供完整 14 項設定規格、三段畫質連動、怪名模式與逃生門置頂', () => {
    assert.equal(GS.SETTINGS_SPEC.length, 14, '原生遊戲設定必須精準收斂為 14 項');
    const nums = GS.SETTINGS_SPEC.map((s) => s.num);
    assert.deepEqual(nums, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);

    const store = new Map();
    const storage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(String(k), String(v))
    };
    const toggleMap = new Map([['v4shell', true], ['offline', true], ['powersave', false], ['anyclass', false]]);
    const toggles = {
        enabled: (id) => (toggleMap.has(id) ? toggleMap.get(id) : true),
        set: (id, on) => toggleMap.set(id, !!on),
        list: () => [
            { id: 'offline', name: '離線結算', group: '核心', desc: '離線 24h' },
            { id: 'v4shell', name: '全螢幕客戶端版面', group: '遊戲介面', desc: '關閉退回三欄' },
            { id: 'anyclass', name: '跨職穿戴', group: '裝備', desc: '解除職業限制' }
        ]
    };

    // 三段畫質與 powersave 同步
    assert.equal(GS.getQualityMode(storage, toggles), 'classic_hd2d');
    GS.setQualityMode('eco', storage, toggles);
    assert.equal(GS.getQualityMode(storage, toggles), 'eco');
    assert.equal(toggleMap.get('powersave'), true);
    GS.setQualityMode('classic', storage, toggles);
    assert.equal(GS.getQualityMode(storage, toggles), 'classic');
    assert.equal(toggleMap.get('powersave'), false);

    // 怪物名稱顯示模式
    const fakeDoc = { body: { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } } };
    assert.equal(GS.setMobnameMode('locked', storage, fakeDoc), 'locked');
    assert.equal(GS.getMobnameMode(storage), 'locked');
    assert.equal(fakeDoc.body.attrs['data-afk-mobname'], 'locked');

    // 開關群組單一真相
    GS.writeToggleGroup(['anyclass'], true, toggles);
    assert.equal(GS.readToggleGroup(['anyclass'], toggles), true);

    // 進階逃生門：v4shell 永遠排在第一組「核心版面逃生門」
    const groups = GS.buildAdvancedToggleGroups(toggles);
    assert.ok(groups.length >= 2);
    assert.equal(groups[0].group, '核心版面逃生門');
    assert.equal(groups[0].items[0].id, 'v4shell');
});

test('v4.0 M3.2: L1_DEVICE 與 l1-window-manager 裝置判準在全斷點 100% 數學互斥且對齊', () => {
    const cases = [
        { label: '桌機 1920x977', env: { width: 1920, coarsePointer: false, userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }, expectMobile: false, expectDesktop: true },
        { label: '桌機 1280x800', env: { width: 1280, coarsePointer: false, userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }, expectMobile: false, expectDesktop: true },
        { label: '桌機大螢幕觸控筆電 1366x768', env: { width: 1366, coarsePointer: true, userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }, expectMobile: false, expectDesktop: true },
        { label: '平板直拿 820x1180 (coarse)', env: { width: 820, coarsePointer: true, userAgent: 'Mozilla/5.0 (Macintosh)' }, expectMobile: true, expectDesktop: false },
        { label: '平板寬 900 (coarse)', env: { width: 900, coarsePointer: true, userAgent: 'Mozilla/5.0 (Linux)' }, expectMobile: true, expectDesktop: false },
        { label: 'iPad 橫拿 1180x820 (iPad UA)', env: { width: 1180, coarsePointer: true, userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0)' }, expectMobile: true, expectDesktop: false },
        { label: 'iPhone 直拿 390x844', env: { width: 390, coarsePointer: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' }, expectMobile: true, expectDesktop: false },
        { label: 'iPhone 橫拿 844x390', env: { width: 844, coarsePointer: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' }, expectMobile: true, expectDesktop: false },
        { label: '桌機窄視窗 800x700', env: { width: 800, coarsePointer: false, userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }, expectMobile: true, expectDesktop: false },
        { label: '桌機窄視窗 900x700 (非觸控)', env: { width: 900, coarsePointer: false, userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }, expectMobile: false, expectDesktop: true },
    ];

    for (const c of cases) {
        const isMob = MC.isMobileViewport(c.env);
        const isDeskMC = MC.shouldUseDesktopClient(c.env);
        const isDeskWM = WM.shouldUseDesktopClient(c.env);
        assert.equal(isMob, c.expectMobile, `${c.label}: isMobileViewport 應為 ${c.expectMobile}`);
        assert.equal(isDeskMC, c.expectDesktop, `${c.label}: MC.shouldUseDesktopClient 應為 ${c.expectDesktop}`);
        assert.equal(isDeskWM, c.expectDesktop, `${c.label}: WM.shouldUseDesktopClient 應為 ${c.expectDesktop}`);
        assert.equal(isMob && isDeskWM, false, `${c.label}: 桌機殼與手機殼絕不可同時啟用`);
    }

    // 關閉 v4shell 逃生門時一律退出桌機全螢幕殼
    assert.equal(WM.shouldUseDesktopClient({ width: 1920, coarsePointer: false, userAgent: 'Windows', shellOff: true }), false);
    assert.equal(MC.shouldUseDesktopClient({ width: 1920, coarsePointer: false, userAgent: 'Windows', shellOff: true }), false);
});

test('v4.0 M3.2: 19 支退役舊補丁已清除且原生設定與單一手機層已正確掛載', () => {
    const retired = [
        'afk-mobile.js', 'afk-backnav.js', 'afk-battlehud.js', 'afk-mapbar.js',
        'afk-nozoom.js', 'afk-statusicon.js', 'afk-petui.js', 'afk-battlebuffs.js',
        'afk-skillbar.js', 'afk-touchtip.js',
        'afk-analytics.js', 'afk-banner.js', 'afk-nobanner.js', 'afk-notice.js',
        'afk-mobname.js', 'afk-npclabel.js', 'afk-syncinfo.js', 'afk-skin.js',
        'mod/mod-ui-preset.js'
    ];
    const indexHtml = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const blockHtml = readFileSync(join(ROOT, 'scripts', 'afk-plugin-block.html'), 'utf8');

    for (const rel of retired) {
        assert.equal(existsSync(join(ROOT, rel)), false, `${rel} 應已正式退役刪除`);
        assert.equal(indexHtml.includes(rel), false, `index.html 不可殘留 ${rel}`);
        assert.equal(blockHtml.includes(rel), false, `afk-plugin-block.html 不可殘留 ${rel}`);
    }

    assert.ok(indexHtml.includes('styles/mobile-compact.css'), 'index.html 須載入 styles/mobile-compact.css');
    assert.ok(indexHtml.includes('core/game-settings.js'), 'index.html 須載入 core/game-settings.js');
    assert.ok(indexHtml.includes('ui/mobile-compact.js'), 'index.html 須載入 ui/mobile-compact.js');
    assert.ok(
        indexHtml.indexOf('core/game-settings.js') < indexHtml.indexOf('core/world-systems.js'),
        'core/game-settings.js 須早於 core/world-systems.js (statlist/eqlist) 載入以套用首次原廠預設'
    );
    assert.ok(
        indexHtml.indexOf('ui/mobile-compact.js') > indexHtml.indexOf('core/world-systems.js'),
        'ui/mobile-compact.js 須晚於 core/world-systems.js (trackinfo) 載入以完整鏡射手機戰鬥狀態列'
    );
    assert.equal(MC.SUBMODULES.length, 10, 'ui/mobile-compact.js 應整併全部 10 個手機子模組');
});
