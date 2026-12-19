import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);

test('v4.0 M3.3: 根目錄僅保留逃生門地基 afk-toggles.js，其餘 57 支完整收斂進 6 支 core/ 模組', () => {
    const rootAfk = readdirSync(ROOT).filter((f) => /^afk-.*\.js$/.test(f));
    assert.deepEqual(rootAfk, ['afk-toggles.js'], '根目錄只應保留不可停用逃生門地基 afk-toggles.js');

    const coreBundles = [
        { file: 'core/save-engine.js', globalName: 'L1_SAVE_ENGINE', expectedCount: 9 },
        { file: 'core/offline-engine.js', globalName: 'L1_OFFLINE_ENGINE', expectedCount: 5 },
        { file: 'core/world-systems.js', globalName: 'L1_WORLD_SYSTEMS', expectedCount: 18 },
        { file: 'core/items-economy.js', globalName: 'L1_ITEMS_ECONOMY', expectedCount: 13 },
        { file: 'core/codex-service.js', globalName: 'L1_CODEX_SERVICE', expectedCount: 11 },
        { file: 'core/wiki-codex.js', globalName: 'L1_WIKI_CODEX', expectedCount: 1 },
    ];

    let totalConsolidated = 0;
    for (const b of coreBundles) {
        const src = readFileSync(join(ROOT, b.file), 'utf8');
        assert.ok(src.includes("typeof module === 'object' && module.exports"), `${b.file} 須具 UMD CommonJS 匯出`);
        assert.ok(src.includes(`root.${b.globalName} = api`), `${b.file} 須雙寫 window.${b.globalName}`);
        assert.ok(src.includes('try {') && src.includes('} catch (e)'), `${b.file} 須具外層 try/catch 保護`);
        const mod = require('../../' + b.file);
        assert.equal(mod.count, b.expectedCount, `${b.file} 應整併 ${b.expectedCount} 支模組`);
        totalConsolidated += mod.count;
    }
    assert.equal(totalConsolidated, 57, '6 支原生核心模組應完整涵蓋全部 57 支原 afk-* 模組');
});

test('v4.0 M3.3: index.html 與 afk-plugin-block.html 維持嚴格相依載入順序且腳本總數 <= 75 支', () => {
    const expectedOrder = [
        'afk-toggles.js',
        'core/game-settings.js',
        'core/save-engine.js',
        'core/offline-engine.js',
        'core/world-systems.js',
        'core/items-economy.js',
        'ui/mobile-compact.js',
        'core/codex-service.js',
        'core/wiki-codex.js',
    ];

    for (const rel of ['index.html', 'scripts/afk-plugin-block.html']) {
        const html = readFileSync(join(ROOT, rel), 'utf8');
        let prev = -1;
        for (const item of expectedOrder) {
            const idx = html.indexOf(`src="${item}`);
            assert.ok(idx > prev, `${rel}: ${item} 必須依序載入（prev=${prev}, idx=${idx}）`);
            prev = idx;
        }
    }

    const indexHtml = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const totalScripts = (indexHtml.match(/<script\s+src="/g) || []).length;
    assert.ok(totalScripts <= 75, `index.html <script> 總數應降至 <= 75 支（目前 ${totalScripts} 支）`);
});
