// 把 index.html 裡 js/*.js、css/*.css、根目錄 afk-*.js 的 ?v= 對齊「檔案內容的 sha1 前 10 碼」。
//   (2026-07-18 起 afk-*.js 也納入自動化:原本 afk-*.js 的 ?v= 是手動 date 版本,反覆漏 bump——
//    今天 afk-wiki 改了內容卻沒換號,已載入舊版的玩家吃快取、看不到新功能。改成內容雜湊後永不再漏。)
//
// 為什麼需要這支:?v= 是快取破口——URL 一樣,瀏覽器/Service Worker 就沿用舊快取。
// 改了檔案卻沒 bump ?v=,玩家拿到的是「他當初第一次抓到的那份」,而同一頁其他有 bump 的檔卻是新的
// → 新舊混搭。2026-07-11 踩過:遺物移植同時改了 js/04(新增 equipSkillDmgMult)與 js/07(呼叫它),
//   兩個 ?v= 都沒 bump → 先快取過舊 js/04、之後才抓 js/07 的玩家就拿到「新 07 + 舊 04」,
//   一施放技能就 ReferenceError,離線結算整段中斷(畫面只顯示「離線掛機 0 分鐘」)。看誰何時快取而定,故低機率、難重現。
//
// 用法:
//   node scripts/stamp-code-versions.mjs           → 對齊(會改寫 index.html)
//   node scripts/stamp-code-versions.mjs --check   → 只檢查,有不一致就 exit 1(給 prepush / hook 擋)
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = join(ROOT, 'index.html');
const RPG_SCENE = join(ROOT, 'rpg', 'rpg-scene.js');
const WORKBENCH = join(ROOT, 'mod', 'mod-workbench.js');
const CHECK_ONLY = process.argv.includes('--check');

// ⚠ 先把 CRLF 正規化成 LF 再雜湊:Windows autocrlf checkout 會把工作樹換行改成 CRLF,
//   對「磁碟位元組」直接算 → 同一 commit 在 Windows / CI(LF) 算出不同 ?v=,永遠打架。
const hashText = (txt) => createHash('sha1').update(String(txt).replace(/\r\n/g, '\n')).digest('hex').slice(0, 10);
const hashOf = (rel) => hashText(readFileSync(join(ROOT, rel), 'utf8'));

const stale = [];

// 1. 先對 rpg/rpg-scene.js 內動態載入之 RPG 子模組（rpg/*.js?v=...）對齊內容雜湊
let rpgSceneSrc = readFileSync(RPG_SCENE, 'utf8');
let rpgSceneChanged = false;
const missingSubs = [];
rpgSceneSrc = rpgSceneSrc.replace(/(rpg\/[\w.-]+\.js)\?v=([0-9a-z]+)/g, (whole, path, cur) => {
  let want;
  try { want = hashOf(path); } catch {
    missingSubs.push(path);
    return whole;
  }
  if (cur === want) return whole;
  stale.push({ path: `${path} (in rpg/rpg-scene.js)`, cur, want });
  rpgSceneChanged = true;
  return `${path}?v=${want}`;
});
// 1.5 對 mod/mod-workbench.js 內按需載入之擴充模組（mod/*.js?v=...）對齊內容雜湊
let wbSrc = readFileSync(WORKBENCH, 'utf8');
let wbChanged = false;
wbSrc = wbSrc.replace(/(mod\/[\w.-]+\.js)\?v=([0-9a-z]+)/g, (whole, path, cur) => {
  let want;
  try { want = hashOf(path); } catch {
    missingSubs.push(path);
    return whole;
  }
  if (cur === want) return whole;
  stale.push({ path: `${path} (in mod/mod-workbench.js)`, cur, want });
  wbChanged = true;
  return `${path}?v=${want}`;
});
if (missingSubs.length) {
  console.error(`[code-ver] 🚨 動態引用的子模組檔案不存在：${missingSubs.join(', ')}`);
  process.exit(1);
}

// 若 rpg/rpg-scene.js 或 mod/mod-workbench.js 有變更，index.html 對其雜湊須以更新後的內容計算（單次 stamp 一步到位）
const hashOfMaybePending = (rel) => {
  if (rel === 'rpg/rpg-scene.js') return hashText(rpgSceneSrc);
  if (rel === 'mod/mod-workbench.js') return hashText(wbSrc);
  return hashOf(rel);
};

let html = readFileSync(INDEX, 'utf8');
let htmlChanged = false;

// 前置:src/href 沒帶 ?v= 的先補 ?v=0(含 v4.0 原生 styles/data/core/ui/audio 與既有 mod/rpg/afk-*)。
html = html.replace(/\b(src|href)="((?:js|css|styles|data|core|ui|audio|mod|rpg)\/[\w.-]+\.(?:js|css)|afk-[\w.-]+\.js)"/g, '$1="$2?v=0"');

html = html.replace(/((?:js|css|styles|data|core|ui|audio|mod|rpg)\/[\w.-]+\.(?:js|css)|afk-[\w.-]+\.js)\?v=([0-9a-z]+)/g, (whole, path, cur) => {
  let want;
  try { want = hashOfMaybePending(path); } catch { return whole; }   // 檔案不存在(外部路徑等)→ 原樣保留
  if (cur === want) return whole;
  stale.push({ path, cur, want });
  htmlChanged = true;
  return `${path}?v=${want}`;
});

if (!stale.length) {
  console.log('[code-ver] 所有 js/css/afk-*.js 與 RPG 子模組的 ?v= 都與內容一致。');
  process.exit(0);
}

if (CHECK_ONLY) {
  console.error(`[code-ver] 🚨 ${stale.length} 個檔案改過但 ?v= 沒 bump → 玩家會拿到新舊混搭的程式碼:`);
  stale.forEach(s => console.error(`  ${s.path}  ${s.cur} → 應為 ${s.want}`));
  console.error('[code-ver] 執行 `node scripts/stamp-code-versions.mjs` 修正後再 push。');
  process.exit(1);
}

if (rpgSceneChanged) writeFileSync(RPG_SCENE, rpgSceneSrc);
if (wbChanged) writeFileSync(WORKBENCH, wbSrc);
if (htmlChanged) writeFileSync(INDEX, html);
console.log(`[code-ver] 已更新 ${stale.length} 個 ?v=:`);
stale.forEach(s => console.log(`  ${s.path}  ${s.cur} → ${s.want}`));
