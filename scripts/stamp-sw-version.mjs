/* ============================================================================
 * stamp-sw-version.mjs — 依「index.html ＋ 全部外掛 js 的內容」算 hash，
 *   覆寫 sw.js 的 CODE_VERSION（程式桶版本）。
 *
 * 為什麼：PWA 要靠「sw.js 內容變了」來偵測更新。只要程式有任何改動（index.html、
 *   js/css、或任何一支 afk-*.js），這支算出來的 hash 就會變 → CODE_VERSION 變 →
 *   玩家端瀏覽器發現新 sw.js → 觸發更新流程。把外掛 js 內容也納入 hash，
 *   即使忘了 bump 該外掛的 ?v= 版本號，SW 版本一樣會跟著變，不會漏更新。
 *
 * 何時跑：改完程式、push 前跑一次：node scripts/stamp-sw-version.mjs
 *   （從 repo 根目錄跑;/prepush 會自動跑）。
 * ========================================================================== */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SW_FILE = 'sw.js';

// 台灣時間 MMDD-HHMM(畫面辨識版本用)
function nowTaipei() {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const o = {};
  p.forEach((x) => { o[x.type] = x.value; });
  return `${o.month}${o.day}-${o.hour}${o.minute}`;
}

// 完整台灣時間戳「YYYY-MM-DD HH:MM」：給首頁「最後更新時間」顯示（build 只有 MMDD-HHMM、無年份）。
function nowTaipeiFull() {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const o = {};
  p.forEach((x) => { o[x.type] = x.value; });
  return `${o.year}-${o.month}-${o.day} ${o.hour}:${o.minute}`;
}

export function stampSwVersion(opts = {}) {
  const checkOnly = opts.checkOnly ?? process.argv.includes('--check');
  if (!existsSync(SW_FILE)) {
    console.warn('[stamp] 找不到 sw.js，略過');
    return checkOnly ? { ok: false, reason: 'missing_sw' } : null;
  }
  // ⚠ 先把 CRLF 正規化成 LF 再雜湊(與 stamp-code-versions 同理):Windows autocrlf checkout 的工作樹
  //   是 CRLF、CI 是 LF,直接對位元組算會讓同一 commit 在兩邊得出不同 CODE_VERSION。
  const norm = (p) => Buffer.from(readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
  const parts = [];
  if (existsSync('index.html')) parts.push(norm('index.html'));
  if (existsSync('manifest.webmanifest')) parts.push(norm('manifest.webmanifest'));
  for (const f of readdirSync('.').filter((n) => /^afk-.*\.js$/.test(n)).sort()) parts.push(norm(f));
  // 全部原生與擴充程式碼/樣式目錄納入雜湊:改任何一支 → hash 變 → CODE_VERSION 變 → PWA 偵測得到更新
  for (const dir of ['js', 'css', 'styles', 'data', 'core', 'ui', 'audio', 'mod', 'rpg']) {
    if (existsSync(dir)) for (const f of readdirSync(dir).filter((n) => /\.(js|css)$/.test(n)).sort()) parts.push(norm(dir + '/' + f));
  }
  const hash = createHash('sha1').update(Buffer.concat(parts)).digest('hex').slice(0, 12);
  const version = 'code-' + hash;

  const sw = readFileSync(SW_FILE, 'utf8');
  const m = sw.match(/const CODE_VERSION = '([^']*)';/);
  if (!m) {
    console.warn('[stamp] sw.js 找不到 CODE_VERSION 宣告，未能覆寫');
    return checkOnly ? { ok: false, reason: 'missing_code_version' } : null;
  }
  const codeChanged = m[1] !== version;
  const swBuildMatch = sw.match(/const BUILD_ID\s*=\s*'([^']*)';/);
  const swBuildId = swBuildMatch ? swBuildMatch[1] : '';

  if (checkOnly) {
    const errors = [];
    if (codeChanged) {
      errors.push(`sw.js CODE_VERSION 不一致：現為 ${m[1]}，應為 ${version}`);
    }
    if (!existsSync('version.json')) {
      errors.push('缺少 version.json');
    } else {
      try {
        const vj = JSON.parse(readFileSync('version.json', 'utf8'));
        if (vj.code !== version) {
          errors.push(`version.json code 不一致：現為 ${vj.code || '(空)'}，應為 ${version}`);
        }
        if (swBuildId && vj.build !== swBuildId) {
          errors.push(`version.json build 不一致：現為 ${vj.build || '(空)'}，應為 ${swBuildId}`);
        }
      } catch (e) {
        errors.push(`version.json JSON 解析失敗：${e && e.message}`);
      }
    }
    if (errors.length) {
      console.error('[stamp] 🚨 --check 失敗，以下項目需重新壓印：');
      for (const err of errors) console.error('  - ' + err);
      console.error('[stamp] 請執行 `node scripts/stamp-sw-version.mjs` 修正。');
      return { ok: false, version, errors };
    }
    console.log('[stamp] --check 通過：sw.js 與 version.json 版本一致:', version);
    return version;
  }

  let next = sw.replace(m[0], `const CODE_VERSION = '${version}';`);
  // BUILD_ID 只在「程式真的變了」時才更新成現在時間,避免自動同步每小時都改 sw.js(內容沒變卻被當改版)。
  if (codeChanged) {
    const build = nowTaipei();
    next = next.replace(/const BUILD_ID\s*=\s*'[^']*';/, `const BUILD_ID     = '${build}';`);
    console.log('[stamp] BUILD_ID →', build);
  }

  if (next !== sw) { writeFileSync(SW_FILE, next); console.log('[stamp] CODE_VERSION →', version); }
  else console.log('[stamp] CODE_VERSION 不變（內容相同）:', version);

  // version.json:給頁面端「獨立於 SW 機制」判斷有沒有落後線上最新版用。
  //   走網路、永遠最新、不進任何快取(見 sw.js fetch handler 不攔截 .json);內容與 CODE_VERSION/BUILD_ID 同源。
  //   app 欄位=加掛版對玩家的版本號(semver,由 /release 發版時 bump),本腳本只保留、不改動。
  const buildNow = (next.match(/const BUILD_ID\s*=\s*'([^']*)';/) || [])[1] || '';
  let app = '', oldBuildAt = '';
  try { const _ov = JSON.parse(readFileSync('version.json', 'utf8')); app = _ov.app || ''; oldBuildAt = _ov.buildAt || ''; } catch { /* 首次沒有就留空 */ }
  // buildAt=完整台灣時間戳（YYYY-MM-DD HH:MM），供首頁「最後更新時間」顯示。與 build 同步：程式真的變了才更新成現在時間，沒變沿用舊值（首次沒有就補生成）。
  const buildAt = codeChanged ? nowTaipeiFull() : (oldBuildAt || nowTaipeiFull());
  // upstreamAt=「最後一次真的同步上游」的時間，單一真相來源＝upstream-checkpoint.json 的 syncedAt。
  //   首頁那行寫的是「最後同步原版」，不能拿 buildAt（我方改外掛也會動）充數——踩過：只改小百科，首頁的同步時間也跟著跳。
  let upstreamAt = '';
  try {
    const _cp = JSON.parse(readFileSync('upstream-checkpoint.json', 'utf8'));
    upstreamAt = String(_cp.syncedAt || '').replace(/\s*\(UTC\+8\)\s*$/, '').trim();
  } catch { /* 沒有 checkpoint 就留空，頁面端自己退回 buildAt */ }
  const vjson = JSON.stringify({ code: version, build: buildNow, buildAt, ...(upstreamAt ? { upstreamAt } : {}), ...(app ? { app } : {}) }) + '\n';
  if (!existsSync('version.json') || readFileSync('version.json', 'utf8') !== vjson) {
    writeFileSync('version.json', vjson);
    console.log('[stamp] version.json →', version, buildNow);
  }
  return version;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = stampSwVersion({ checkOnly: process.argv.includes('--check') });
  if (r && typeof r === 'object' && r.ok === false) process.exit(1);
}
