import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');

test('v2.5.0: stamp-sw-version.mjs --check passes when synced and fails read-only on mismatch', () => {
    const okRun = spawnSync(process.execPath, ['scripts/stamp-sw-version.mjs', '--check'], {
        cwd: ROOT,
        encoding: 'utf8'
    });
    assert.equal(okRun.status, 0, `Expected --check exit 0, got ${okRun.status}: ${okRun.stderr}`);

    const tmp = mkdtempSync(join(tmpdir(), 'lineage-sw-check-'));
    try {
        const fakeIndex = '<html><body>test</body></html>\n';
        const fakeSw = "const CODE_VERSION = 'code-000000000000';\nconst BUILD_ID     = '1203-0000';\n";
        const fakeVer = JSON.stringify({ code: 'code-000000000000', build: '1203-0000' }) + '\n';
        writeFileSync(join(tmp, 'index.html'), fakeIndex);
        writeFileSync(join(tmp, 'sw.js'), fakeSw);
        writeFileSync(join(tmp, 'version.json'), fakeVer);

        const failRun = spawnSync(process.execPath, [join(ROOT, 'scripts', 'stamp-sw-version.mjs'), '--check'], {
            cwd: tmp,
            encoding: 'utf8'
        });
        assert.notEqual(failRun.status, 0, 'Mismatched sample should exit non-zero');
        assert.equal(readFileSync(join(tmp, 'sw.js'), 'utf8'), fakeSw, 'sw.js must remain untouched in --check mode');
        assert.equal(readFileSync(join(tmp, 'version.json'), 'utf8'), fakeVer, 'version.json must remain untouched in --check mode');
    } finally {
        rmSync(tmp, { recursive: true, force: true });
    }
});

test('v2.5.0: check-dom-ids and check-toggle-deadend scan mod/*.js and rpg/*.js and pass', () => {
    const domSrc = readFileSync(join(ROOT, 'scripts/check-dom-ids.mjs'), 'utf8');
    const togSrc = readFileSync(join(ROOT, 'scripts/check-toggle-deadend.mjs'), 'utf8');
    assert.match(domSrc, /ls\(['"]core['"]/);
    assert.match(domSrc, /ls\(['"]ui['"]/);
    assert.match(domSrc, /ls\(['"]mod['"]/);
    assert.match(domSrc, /ls\(['"]rpg['"]/);
    assert.match(togSrc, /ls\(['"]core['"]/);
    assert.match(togSrc, /ls\(['"]ui['"]/);
    assert.match(togSrc, /ls\(['"]mod['"]/);
    assert.match(togSrc, /ls\(['"]rpg['"]/);

    const domOut = execFileSync(process.execPath, ['scripts/check-dom-ids.mjs'], { cwd: ROOT, encoding: 'utf8' });
    assert.match(domOut, /掃了\s+\d{2,}\s+支外掛/);
    const togOut = execFileSync(process.execPath, ['scripts/check-toggle-deadend.mjs'], { cwd: ROOT, encoding: 'utf8' });
    assert.match(togOut, /掃了\s+\d{2,}\s+支/);
});

test('v2.5.0: HD scenes migrated to rpg/hd/, no legacy asset path or python script remains', () => {
    const legacyDir = 'assets/' + 'hd';
    assert.equal(existsSync(join(ROOT, legacyDir)), false, 'legacy assets HD dir must be removed');
    assert.equal(existsSync(join(ROOT, 'scripts/process-hd-assets.py')), false, 'legacy python script must be removed');
    assert.equal(existsSync(join(ROOT, 'rpg/hd/manifest.json')), true);

    const tileFiles = readdirSync(join(ROOT, 'rpg/hd/tiles')).filter((f) => f.endsWith('.webp'));
    assert.equal(tileFiles.length, 8);

    const checkTargets = [
        ...readdirSync(join(ROOT, 'rpg')).filter((f) => f.endsWith('.js')).map((f) => `rpg/${f}`),
        ...readdirSync(join(ROOT, 'mod')).filter((f) => f.endsWith('.js')).map((f) => `mod/${f}`),
        'sw.js',
        'rpg/hd/manifest.json',
        'GEMINI.md',
        'PROJECT_STATUS.md',
        'MOD_PLAN.md'
    ];
    for (const rel of checkTargets) {
        const text = readFileSync(join(ROOT, rel), 'utf8');
        assert.equal(text.includes(legacyDir + '/'), false, `${rel} must not contain legacy HD path`);
    }

    const swSrc = readFileSync(join(ROOT, 'sw.js'), 'utf8');
    assert.ok(swSrc.includes('\\/rpg\\/hd\\/') && swSrc.includes('hasHdInKeep'), 'sw.js must cache and reconcile /rpg/hd/ WebP assets');
    const sceneSrc = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    assert.ok(sceneSrc.includes("'rpg/hd/tiles/grass_hd.webp'"));
});

test('v2.5.0: mod-workbench removes unhooked sandbox slider & raw English codes, adds enhance rates & batch deposit', () => {
    const wbSrc = readFileSync(join(ROOT, 'mod/mod-workbench.js'), 'utf8');
    assert.equal(wbSrc.includes('offlineCapHours'), false, 'unhooked offlineCapHours UI slider must be removed');
    assert.equal(wbSrc.includes('尚未接入離線結算'), false);
    assert.equal(wbSrc.includes("'>[' + esc(tpl.tacticMode)"), false);
    assert.equal(wbSrc.includes("'[' + esc(tpl.tacticMode)"), false);

    assert.ok(wbSrc.includes('enhanceStepRates'));
    assert.ok(wbSrc.includes('id="mod-enh-to-calc"'));
    assert.ok(wbSrc.includes('id="mod-wb-batch-dep"'));
    assert.ok(wbSrc.includes('TACTIC_MODE_LABELS'));
    assert.ok(wbSrc.includes('CLASS_LABELS'));
});

test('v2.5.0: mod-workbench supports session tab memory, fade mask, scrollIntoView & analytics toggle guard', () => {
    const wbSrc = readFileSync(join(ROOT, 'mod/mod-workbench.js'), 'utf8');
    assert.ok(wbSrc.includes('mod_wb_last_tab_v1'));
    assert.ok(wbSrc.includes('scrollIntoView'));
    assert.ok(wbSrc.includes('mask-image:linear-gradient(90deg,#000 0%,#000 calc(100% - 22px),transparent 100%)'));
    assert.match(wbSrc, /function renderAnalyticsTab\(\)[\s\S]{0,400}AFK_TOGGLES\.enabled\('mod_analytics'\)/);
});
