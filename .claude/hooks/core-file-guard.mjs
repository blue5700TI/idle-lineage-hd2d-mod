/* ============================================================================
 * core-file-guard.mjs — PreToolUse hook：守護原版大型素材庫邊界（v4.0 一體化版）
 *
 * v4.0（v4-unified 分支起）本專案已正式脫鉤上游鏡像，js/*.js、css/*.css、
 * index.html 均可原生編輯與重組；但 assets/ 與 public/ 承載 21.4 萬原版圖檔與
 * SW 圖桶快取對帳，自製或重組資產一律置於 rpg/、styles/、ui/，禁止污染原圖庫。
 * ========================================================================== */
import { fileURLToPath } from 'node:url';
import { dirname, resolve, relative, sep } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function readStdin() {
  return new Promise((r) => {
    let s = '';
    process.stdin.on('data', (c) => (s += c));
    process.stdin.on('end', () => r(s));
    process.stdin.on('error', () => r(s));
  });
}

const raw = await readStdin();
let data = {};
try { data = JSON.parse(raw); } catch {}

if (!/^(Edit|Write|MultiEdit)$/.test(data?.tool_name || '')) process.exit(0);
const fp = data?.tool_input?.file_path;
if (!fp) process.exit(0);

const rel = relative(ROOT, resolve(fp)).split(sep).join('/');
if (!rel || rel.startsWith('../')) process.exit(0);

if (/^(assets|public)\//.test(rel)) {
  console.error(`⛔ 禁止直接修改原版資產目錄：${rel} 位於 assets/ 或 public/，請將專案自製／重製資源置於 rpg/、styles/ 或 ui/。`);
  process.exit(2);
}
process.exit(0);
