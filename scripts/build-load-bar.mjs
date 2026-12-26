/**
 * build-load-bar.mjs — 從原版 load.png 合成四圓章巴洛克雕花分頁條（mod/load-page-bar-4.png）
 *
 * 目標：讓角色選擇畫面「◀ (1) (2) (3) (4) ▶」一排四顆同時呈現，
 *   外框、雙金線、內凹暗盤與 1/2/3/4 古典斜體字完全比照原圖 public/assets/login/load.png 質感。
 * 用法：node scripts/build-load-bar.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { inflateSync, deflateSync } from 'node:zlib';
import { join } from 'node:path';

// ── 1. 讀寫 PNG 工具（無任何外部依賴，純 Node + zlib） ──
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
}

function readPng(filePath) {
  const buf = readFileSync(filePath);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const ct = buf[25];
  if (buf[24] !== 8 || (ct !== 2 && ct !== 6)) {
    throw new Error(`不支援的 PNG 格式 (${filePath}): bitDepth=${buf[24]}, colorType=${ct}`);
  }
  let pos = 8;
  const idats = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    if (type === 'IDAT') idats.push(buf.subarray(pos + 8, pos + 8 + len));
    if (type === 'IEND') break;
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idats));
  const bpp = ct === 6 ? 4 : 3;
  const stride = w * bpp;
  const px = Buffer.alloc(h * stride);
  let src = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[src++];
    for (let x = 0; x < stride; x++) {
      const val = raw[src++];
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = (x >= bpp && y > 0) ? px[(y - 1) * stride + x - bpp] : 0;
      px[y * stride + x] = (
        f === 1 ? (val + a) :
        f === 2 ? (val + b) :
        f === 3 ? (val + ((a + b) >> 1)) :
        f === 4 ? (val + paeth(a, b, c)) : val
      ) & 255;
    }
  }
  return { w, h, bpp, px };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function writePng(filePath, w, h, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    rgba.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(filePath, png);
}

// ── 2. 透過 PowerShell System.Drawing 繪製 4× 超採樣斜體字元遮罩 ──
function renderSupersampledGlyphs(digits) {
  const size = 128;
  const tmpDir = 'C:/Users/blue9/.gemini/antigravity/brain/2e6b94de-551f-459b-bc59-500d44fdb0b5/scratch';
  mkdirSync(tmpDir, { recursive: true });
  const psScript = `
Add-Type -AssemblyName System.Drawing
$fontName = 'Times New Roman'
$fam = [System.Drawing.FontFamily]::Families | Where-Object { $_.Name -eq $fontName } | Select-Object -First 1
if (-not $fam) { $fam = [System.Drawing.FontFamily]::GenericSerif }
$font = New-Object System.Drawing.Font($fam, 66, [System.Drawing.FontStyle]::Italic, [System.Drawing.GraphicsUnit]::Pixel)
$fmt = New-Object System.Drawing.StringFormat([System.Drawing.StringFormat]::GenericTypographic)
foreach ($ch in @(${digits.map((d) => `'${d}'`).join(',')})) {
  $bmp = New-Object System.Drawing.Bitmap(${size}, ${size}, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $g.DrawString($ch, $font, $brush, 28, 22, $fmt)
  $outPath = '${tmpDir}/glyph_' + $ch + '.png'
  $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $brush.Dispose(); $g.Dispose(); $bmp.Dispose()
}
$fmt.Dispose(); $font.Dispose()
`;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], { stdio: 'pipe' });

  const glyphs = {};
  for (const ch of digits) {
    const im = readPng(`${tmpDir}/glyph_${ch}.png`);
    // 計算緊湊包圍盒
    let minX = im.w, maxX = -1, minY = im.h, maxY = -1;
    for (let y = 0; y < im.h; y++) {
      for (let x = 0; x < im.w; x++) {
        const a = im.px[(y * im.w + x) * im.bpp + 3];
        if (a > 12) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    glyphs[ch] = { im, minX, maxX, minY, maxY, bw: maxX - minX + 1, bh: maxY - minY + 1 };
  }
  return glyphs;
}

// ── 3. 主合成流程 ──
const srcImg = readPng('public/assets/login/load.png');
const getSrcPx = (x, y) => {
  const cx = Math.max(0, Math.min(srcImg.w - 1, x));
  const cy = Math.max(0, Math.min(srcImg.h - 1, y));
  const i = (cy * srcImg.w + cx) * srcImg.bpp;
  return [srcImg.px[i], srcImg.px[i + 1], srcImg.px[i + 2]];
};

// 條幅範圍：x = 211..434（寬 224），y = 270..306（高 37），中心對齊原圖 x = 322.5
const SX0 = 211;
const SY0 = 270;
const OUT_W = 224;
const OUT_H = 37;
const out = Buffer.alloc(OUT_W * OUT_H * 4);

const setPx = (x, y, r, g, b, a = 255) => {
  if (x < 0 || x >= OUT_W || y < 0 || y >= OUT_H) return;
  const i = (y * OUT_W + x) * 4;
  out[i] = Math.max(0, Math.min(255, Math.round(r)));
  out[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
  out[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
  out[i + 3] = Math.max(0, Math.min(255, Math.round(a)));
};

const getOutPx = (x, y) => {
  const i = (y * OUT_W + x) * 4;
  return [out[i], out[i + 1], out[i + 2], out[i + 3]];
};

// 3a. 先以左右乾淨背景（x=211..231 與 x=414..434）逐列線性插值鋪滿底層（確保橫線與暗底無縫銜接）
for (let dy = 0; dy < OUT_H; dy++) {
  const sy = SY0 + dy;
  let lr = 0, lg = 0, lb = 0, rr = 0, rg = 0, rb = 0;
  const span = 21;
  for (let k = 0; k < span; k++) {
    const [a0, a1, a2] = getSrcPx(211 + k, sy);
    const [b0, b1, b2] = getSrcPx(414 + k, sy);
    lr += a0; lg += a1; lb += a2;
    rr += b0; rg += b1; rb += b2;
  }
  lr /= span; lg /= span; lb /= span;
  rr /= span; rg /= span; rb /= span;
  for (let dx = 0; dx < OUT_W; dx++) {
    const t = dx / (OUT_W - 1);
    setPx(dx, dy, lr * (1 - t) + rr * t, lg * (1 - t) + rg * t, lb * (1 - t) + rb * t, 255);
  }
}

// 3b. 貼上原版雕花段落（僅在亮度/彩度顯著高於乾淨背景或處於核心雕花內部時覆蓋，保留乾淨背景交界）
function blitSegment(dstX0, srcX0, width, smoothLeftEdge = false, smoothRightEdge = false) {
  for (let dy = 0; dy < OUT_H; dy++) {
    const sy = SY0 + dy;
    for (let k = 0; k < width; k++) {
      const dx = dstX0 + k;
      const sx = srcX0 + k;
      const [sr, sg, sb] = getSrcPx(sx, sy);
      const [br, bg, bb] = getOutPx(dx, dy);
      let alpha = 1;
      if (smoothLeftEdge && k < 3) alpha = Math.min(alpha, (k + 0.5) / 3);
      if (smoothRightEdge && k >= width - 3) alpha = Math.min(alpha, (width - k - 0.5) / 3);
      setPx(dx, dy, br * (1 - alpha) + sr * alpha, bg * (1 - alpha) + sg * alpha, bb * (1 - alpha) + sb * alpha, 255);
    }
  }
}

// 貼圖配置（嚴格對稱，四圓心 cx = 65, 96, 127, 158，步距 31px，左右距邊界各 65px）：
// - 左矛尖 + 左捲草翼：原圖 x=244..291 (48px) -> dx=2..49
// - 圓章 1：原圖 x=292..322 (31px, 圓心 307) -> dx=50..80 (圓心 65)
// - 圓章 2：左半 x=323..338 (16px) + 右半 x=308..322 (15px) -> dx=81..111 (圓心 96)
// - 圓章 3：同圓章 2 -> dx=112..142 (圓心 127)
// - 圓章 4：原圖 x=323..353 (31px, 圓心 338) -> dx=143..173 (圓心 158)
// - 右捲草翼 + 右矛尖：原圖 x=354..401 (48px) -> dx=174..221
blitSegment(2, 244, 48, true, false);
blitSegment(50, 292, 31, false, false);
blitSegment(81, 323, 16, false, false);
blitSegment(97, 308, 15, false, false);
blitSegment(112, 323, 16, false, false);
blitSegment(128, 308, 15, false, false);
blitSegment(143, 323, 31, false, false);
blitSegment(174, 354, 48, false, true);

// 3c. 實測原圖圓章內盤（r <= 11）無字區域的分圈暗褐底色曲線，清除舊「1」「2」字跡
const radialBuckets = Array.from({ length: 13 }, () => []);
const refCircles = [{ cx: 307, cy: 288.5 }, { cx: 338, cy: 288.5 }];
for (const rc of refCircles) {
  for (let sy = 276; sy <= 301; sy++) {
    for (let sx = Math.floor(rc.cx - 12); sx <= Math.ceil(rc.cx + 12); sx++) {
      const dist = Math.hypot(sx - rc.cx, sy - rc.cy);
      if (dist > 12.5) continue;
      // 避開中心字跡筆畫（抓較暗 45% 的純底色像素）
      const [r, g, b] = getSrcPx(sx, sy);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const bIdx = Math.min(12, Math.floor(dist));
      radialBuckets[bIdx].push({ r, g, b, lum });
    }
  }
}
const radialBg = radialBuckets.map((arr) => {
  if (!arr.length) return [26, 19, 12];
  arr.sort((a, b) => a.lum - b.lum);
  const take = Math.max(1, Math.floor(arr.length * 0.45));
  let sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < take; i++) { sr += arr[i].r; sg += arr[i].g; sb += arr[i].b; }
  return [sr / take, sg / take, sb / take];
});

const centers = [65, 96, 127, 158];
const cy = 288.5 - SY0; // 18.5
for (const cx of centers) {
  for (let dy = 0; dy < OUT_H; dy++) {
    for (let dx = Math.floor(cx - 12); dx <= Math.ceil(cx + 12); dx++) {
      const dist = Math.hypot(dx - cx, dy - cy);
      if (dist > 10.6) continue;
      const bIdx = Math.min(11, Math.floor(dist));
      const frac = dist - bIdx;
      const c0 = radialBg[bIdx];
      const c1 = radialBg[bIdx + 1];
      const nr = c0[0] * (1 - frac) + c1[0] * frac;
      const ng = c0[1] * (1 - frac) + c1[1] * frac;
      const nb = c0[2] * (1 - frac) + c1[2] * frac;
      const [or, og, ob] = getOutPx(dx, dy);
      const wBlend = dist <= 8.8 ? 1 : (1 - (dist - 8.8) / (10.6 - 8.8));
      setPx(dx, dy, or * (1 - wBlend) + nr * wBlend, og * (1 - wBlend) + ng * wBlend, ob * (1 - wBlend) + nb * wBlend, 255);
    }
  }
}

// 3d. 繪製統一風格的古銅象牙斜體字「1」「2」「3」「4」
const digits = ['1', '2', '3', '4'];
const glyphs = renderSupersampledGlyphs(digits);

// 採樣 4x 超採樣灰階遮罩並縮放到指定字高 (targetH=12.0px，筆畫與原圖「1」「2」等重)
function sampleGlyphMask(g, outW, outH) {
  const mask = new Float32Array(outW * outH);
  const srcW = g.bw, srcH = g.bh;
  for (let oy = 0; oy < outH; oy++) {
    const sy0 = g.minY + (oy / outH) * srcH;
    const sy1 = g.minY + ((oy + 1) / outH) * srcH;
    for (let ox = 0; ox < outW; ox++) {
      const sx0 = g.minX + (ox / outW) * srcW;
      const sx1 = g.minX + ((ox + 1) / outW) * srcW;
      let sum = 0, cnt = 0;
      const xStart = Math.max(0, Math.floor(sx0));
      const xEnd = Math.min(g.im.w - 1, Math.ceil(sx1));
      const yStart = Math.max(0, Math.floor(sy0));
      const yEnd = Math.min(g.im.h - 1, Math.ceil(sy1));
      for (let py = yStart; py <= yEnd; py++) {
        const wy = Math.max(0, Math.min(py + 1, sy1) - Math.max(py, sy0));
        if (wy <= 0) continue;
        for (let px = xStart; px <= xEnd; px++) {
          const wx = Math.max(0, Math.min(px + 1, sx1) - Math.max(px, sx0));
          if (wx <= 0) continue;
          const a = g.im.px[(py * g.im.w + px) * g.im.bpp + 3] / 255;
          sum += a * wx * wy;
          cnt += wx * wy;
        }
      }
      mask[oy * outW + ox] = cnt > 0 ? sum / cnt : 0;
    }
  }
  return mask;
}

const TARGET_H = 12;
const refCapH = glyphs['2'].bh; // 以 '2' 的字高為統一縮放基準，讓 1/2/3/4 筆畫等粗
const sharedScale = TARGET_H / refCapH;
digits.forEach((ch, idx) => {
  const g = glyphs[ch];
  const targetH = Math.max(10, Math.round(g.bh * sharedScale));
  const targetW = Math.max(4, Math.round(g.bw * sharedScale));
  const mask = sampleGlyphMask(g, targetW, targetH);
  const cx = centers[idx];
  // 垂直置中微偏上 0.5px 貼合原版圓盤視覺重心
  const gx0 = Math.round(cx - targetW / 2);
  const gy0 = Math.round(18 - targetH / 2);

  // 先疊加微弱 1px 右下暗影增加凹槽立體感
  for (let oy = 0; oy < targetH; oy++) {
    for (let ox = 0; ox < targetW; ox++) {
      const a = mask[oy * targetW + ox] * 0.55;
      if (a <= 0.02) continue;
      const dx = gx0 + ox + 1, dy = gy0 + oy + 1;
      const [br, bg, bb] = getOutPx(dx, dy);
      setPx(dx, dy, br * (1 - a) + 8 * a, bg * (1 - a) + 6 * a, bb * (1 - a) + 4 * a, 255);
    }
  }

  // 疊加古銅象牙漸層字形（頂 rgb(156,144,122) → 中 rgb(122,110,90) → 底 rgb(88,78,62)）
  for (let oy = 0; oy < targetH; oy++) {
    const t = oy / (targetH - 1);
    const fr = t < 0.5 ? (156 * (1 - t * 2) + 122 * (t * 2)) : (122 * (2 - t * 2) + 88 * (t * 2 - 1));
    const fg = t < 0.5 ? (144 * (1 - t * 2) + 110 * (t * 2)) : (110 * (2 - t * 2) + 78 * (t * 2 - 1));
    const fb = t < 0.5 ? (122 * (1 - t * 2) + 90 * (t * 2)) : (90 * (2 - t * 2) + 62 * (t * 2 - 1));
    for (let ox = 0; ox < targetW; ox++) {
      // 柔和 gamma 與密度係數，使筆畫不顯生硬或過粗
      const rawA = mask[oy * targetW + ox];
      const a = Math.min(1, Math.pow(rawA, 1.05) * 0.94);
      if (a <= 0.01) continue;
      const dx = gx0 + ox, dy = gy0 + oy;
      const [br, bg, bb] = getOutPx(dx, dy);
      setPx(dx, dy, br * (1 - a) + fr * a, bg * (1 - a) + fg * a, bb * (1 - a) + fb * a, 255);
    }
  }
});

// 3e. 最外圍 2px 與最頂/底 1px 做微小 alpha 羽化，防止高 DPI 縮放邊線微差
for (let dy = 0; dy < OUT_H; dy++) {
  for (let dx = 0; dx < OUT_W; dx++) {
    let ea = 255;
    if (dx === 0 || dx === OUT_W - 1) ea = Math.min(ea, 90);
    else if (dx === 1 || dx === OUT_W - 2) ea = Math.min(ea, 195);
    if (dy === OUT_H - 1) ea = Math.min(ea, 170);
    if (ea < 255) {
      const i = (dy * OUT_W + dx) * 4;
      out[i + 3] = ea;
    }
  }
}

mkdirSync('mod', { recursive: true });
const outFile = join('mod', 'load-page-bar-4.png');
writePng(outFile, OUT_W, OUT_H, out);
console.log(`[build-load-bar] 已輸出 ${outFile} (${OUT_W}x${OUT_H})`);

// 同步將 Base64 Data URI 寫入 core/codex-service.js 佔位區塊（v4.0 已收編原 afk-loadslots.js）
try {
  const b64 = readFileSync(outFile).toString('base64');
  const dataUri = 'data:image/png;base64,' + b64;
  const targetJs = existsSync('core/codex-service.js') ? 'core/codex-service.js' : 'afk-loadslots.js';
  const jsSrc = readFileSync(targetJs, 'utf8');
  const markerRe = /(\/\*\s*LOAD_BAR_DATA_URI_START\s*\*\/\s*[\r\n]+\s*var BAR_DATA_URI = )'[^']*'(;\s*[\r\n]+\s*\/\*\s*LOAD_BAR_DATA_URI_END\s*\*\/)/;
  if (markerRe.test(jsSrc)) {
    const nextJs = jsSrc.replace(markerRe, `$1'${dataUri}'$2`);
    if (nextJs !== jsSrc) {
      writeFileSync(targetJs, nextJs, 'utf8');
      console.log(`[build-load-bar] 已同步 Base64 Data URI 至 ${targetJs} (${b64.length} chars)`);
    }
  }
} catch (err) {
  console.warn('[build-load-bar] 同步選角分頁條 Data URI 時略過：', err.message);
}

// ── 4. 產出 3× 上下對照圖到 scratch 供人工檢查 ──
const cmpScale = 3;
const cmpW = OUT_W * cmpScale;
const cmpH = OUT_H * cmpScale * 2 + 6;
const cmp = Buffer.alloc(cmpW * cmpH * 4);
for (let y = 0; y < OUT_H; y++) {
  for (let x = 0; x < OUT_W; x++) {
    const [sr, sg, sb] = getSrcPx(SX0 + x, SY0 + y);
    const [nr, ng, nb, na] = getOutPx(x, y);
    // 下半部模擬蓋在原圖 load.png 上呈現的實際結果
    const alpha = na / 255;
    const br = sr * (1 - alpha) + nr * alpha;
    const bg = sg * (1 - alpha) + ng * alpha;
    const bb = sb * (1 - alpha) + nb * alpha;
    for (let dy = 0; dy < cmpScale; dy++) {
      for (let dx = 0; dx < cmpScale; dx++) {
        const iTop = (((y * cmpScale + dy) * cmpW) + (x * cmpScale + dx)) * 4;
        cmp[iTop] = sr; cmp[iTop + 1] = sg; cmp[iTop + 2] = sb; cmp[iTop + 3] = 255;
        const yBot = (OUT_H * cmpScale + 6) + y * cmpScale + dy;
        const iBot = ((yBot * cmpW) + (x * cmpScale + dx)) * 4;
        cmp[iBot] = Math.round(br); cmp[iBot + 1] = Math.round(bg); cmp[iBot + 2] = Math.round(bb); cmp[iBot + 3] = 255;
      }
    }
  }
}
const cmpPath = 'C:/Users/blue9/.gemini/antigravity/brain/2e6b94de-551f-459b-bc59-500d44fdb0b5/scratch/load_bar_4_compare.png';
writePng(cmpPath, cmpW, cmpH, cmp);
console.log(`[build-load-bar] 對照圖已輸出 ${cmpPath}`);
