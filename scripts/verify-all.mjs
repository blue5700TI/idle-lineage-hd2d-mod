#!/usr/bin/env node
/**
 * scripts/verify-all.mjs — 全專案一鍵守門驗證腳本
 *
 * 按序執行 7 項唯讀檢核（任一階段失敗立即中止並回傳 exit 1）：
 *   1. 核心安全三件套：apply-core-patches --check、check-save-io、check-toggle-deadend
 *   2. 全外掛 DOM ID 檢查：check-dom-ids（涵蓋 afk-*.js、mod/*.js、rpg/*.js）
 *   3. 雙簽章唯讀一致性：stamp-code-versions --check、stamp-sw-version --check
 *   4. 全變更與擴充腳本語法檢查：node --check
 *   5. 全套單元測試：tests/unit/*.test.mjs
 *   6. 台灣在地禁用詞掃描（確保 FORBIDDEN_HITS=0）
 *   7. 共名檔私有錨點與資產邊界檢查
 *
 * 加 --release(push／發版前)會再跑第 8 項:scripts/smoke-hooks.mjs 真瀏覽器冒煙測試。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NODE = process.execPath;

function runStep(title, args) {
  console.log(`\n▶ ${title}`);
  execFileSync(NODE, args, { cwd: ROOT, stdio: 'inherit' });
}

function listFiles(dir, re) {
  const full = join(ROOT, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full)
    .filter((n) => re.test(n))
    .sort()
    .map((n) => `${dir}/${n}`);
}

try {
  // 1. 核心安全三件套
  runStep('1/7 核心補丁、存檔 I/O 與開關死結檢查', ['scripts/apply-core-patches.mjs', '--check']);
  runStep('1/7 存檔壓縮基準檢查', ['scripts/check-save-io.mjs']);
  runStep('1/7 外掛開關死結檢查', ['scripts/check-toggle-deadend.mjs']);

  // 2. 全外掛 DOM ID 檢查
  runStep('2/7 全外掛 DOM ID 檢查', ['scripts/check-dom-ids.mjs']);

  // 3. 雙簽章唯讀一致性
  runStep('3/7 程式碼版本簽章一致性', ['scripts/stamp-code-versions.mjs', '--check']);
  runStep('3/7 Service Worker 簽章一致性', ['scripts/stamp-sw-version.mjs', '--check']);

  // 4. 語法檢查
  console.log('\n▶ 4/7 執行 node --check 語法檢查');
  const syntaxTargets = [
    ...listFiles('data', /\.js$/),
    ...listFiles('core', /\.js$/),
    ...listFiles('ui', /\.js$/),
    ...listFiles('audio', /\.js$/),
    ...listFiles('mod', /\.js$/),
    ...listFiles('rpg', /\.js$/),
    'afk-toggles.js',
    'sw.js',
    ...listFiles('scripts', /\.mjs$/),
  ].filter((rel) => existsSync(join(ROOT, rel)));
  for (const rel of syntaxTargets) {
    execFileSync(NODE, ['--check', rel], { cwd: ROOT, stdio: 'pipe' });
  }
  console.log(`✅ 語法檢查通過（共 ${syntaxTargets.length} 支檔案）`);

  // 5. 全套單元測試
  const unitTests = listFiles('tests/unit', /\.test\.mjs$/);
  runStep(`5/7 全套單元測試（共 ${unitTests.length} 支）`, ['--test', ...unitTests]);

  // 6. 台灣在地禁用詞掃描
  console.log('\n▶ 6/7 台灣在地禁用詞掃描');
  const FORBIDDEN = ['坯子', '單抽', '裸衝', '概率', '默認', '詞條', '拉滿', '信息', '界面']; // lint-allow-forbidden
  const scanTargets = [
    ...listFiles('core', /\.js$/),
    ...listFiles('ui', /\.js$/),
    ...listFiles('audio', /\.js$/),
    ...listFiles('mod', /\.js$/),
    ...listFiles('rpg', /\.js$/),
    ...listFiles('tests/unit', /\.mjs$/),
    'scripts/verify-all.mjs',
  ].filter((rel) => existsSync(join(ROOT, rel)));
  const hits = [];
  for (const rel of scanTargets) {
    const lines = readFileSync(join(ROOT, rel), 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (line.includes('lint-allow-forbidden')) return;
      for (const word of FORBIDDEN) {
        if (line.includes(word)) {
          hits.push(`${rel}:${idx + 1} 命中禁用詞「${word}」`);
        }
      }
    });
  }
  console.log(`FORBIDDEN_HITS=${hits.length}`);
  if (hits.length) {
    for (const h of hits) console.error('  ❌ ' + h);
    process.exit(1);
  }

  // 7. 共名檔私有錨點與資產邊界檢查
  console.log('\n▶ 7/7 共名檔私有錨點與資產邊界檢查');
  const anchors = [
    { file: 'core/codex-service.js', test: (s) => s.includes('BAR_DATA_URI'), desc: 'BAR_DATA_URI 四圓章雕花條' },
    { file: 'core/codex-service.js', test: (s) => s.includes('MOD_RPG.getKeepUrls'), desc: 'MOD_RPG.getKeepUrls 保留清單' },
    { file: 'sw.js', test: (s) => s.includes('\\/rpg\\/arenas\\/'), desc: '/rpg/arenas/ 實景大底圖快取規則' },
    { file: 'sw.js', test: (s) => s.includes('rpg-(?:boot|extra|companions|zone-[a-z0-9-]+)-bundle'), desc: 'rpg-*-bundle 預烘焙圖集快取規則' },
    { file: 'sw.js', test: (s) => s.includes('\\/rpg\\/hd\\/'), desc: '/rpg/hd/ 高清場景貼圖快取規則' },
    { file: 'scripts/stamp-sw-version.mjs', test: (s) => s.includes("['js', 'css', 'styles', 'data', 'core', 'ui', 'audio', 'mod', 'rpg']"), desc: 'CODE_VERSION 雜湊納入 v4 全目錄與 mod/、rpg/' },
    { file: '.claude/hooks/prepush-guard.mjs', test: (s) => s.includes("['js', 'css', 'styles', 'data', 'core', 'ui', 'audio', 'mod', 'rpg']"), desc: 'CODE_VERSION 雜湊納入 v4 全目錄與 mod/、rpg/（與 stamp-sw-version 一致）' },
    { file: 'scripts/smoke-hooks.mjs', test: (s) => s.includes('mod_classic_ui_preset_v1'), desc: '預先標記原廠圖框預設已套用（statlist/eqlist 受檢）' },
  ];
  for (const a of anchors) {
    const content = readFileSync(join(ROOT, a.file), 'utf8');
    if (!a.test(content)) {
      console.error(`❌ 共名檔私有錨點遺失：${a.file} 缺少「${a.desc}」`);
      process.exit(1);
    }
  }
  if (existsSync(join(ROOT, 'assets/hd'))) {
    console.error('❌ 資產邊界檢查失敗：assets/hd/ 仍存在（應已遷至 rpg/hd/）');
    process.exit(1);
  }
  if (!existsSync(join(ROOT, 'rpg/hd/manifest.json'))) {
    console.error('❌ 資產邊界檢查失敗：找不到 rpg/hd/manifest.json');
    process.exit(1);
  }
  console.log('✅ 共名檔私有錨點與資產邊界檢查全數通過。');
  if (process.argv.includes('--release')) {
    runStep('8/8 真瀏覽器冒煙測試', ['scripts/smoke-hooks.mjs']);
  } else {
    console.log('ℹ️ 未跑冒煙測試；push／發版前請改跑 node scripts/verify-all.mjs --release');
  }
  console.log('\n🎉 verify-all 全數關卡 PASS！');
} catch (err) {
  console.error('\n❌ verify-all 中止：', err && err.message ? err.message : err);
  process.exit(1);
}
