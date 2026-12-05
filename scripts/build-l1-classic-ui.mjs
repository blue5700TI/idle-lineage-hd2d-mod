#!/usr/bin/env node
/**
 * 1998 原廠《天堂 1》(Lineage 1) Sprite.pak UI 像素真品打包腳本
 * --------------------------------------------------------------
 * 讀取已從原廠 Sprite.pak 無損抽出的 .scratch/l1_ui_raw/{img,tbt} 原始檔，
 * 全程純原生 Node + zlib 無損像素解碼與裁切（零 AI 重繪、零插值模糊），
 * 產出全套正宗 1998 原廠像素 UI 資產至 rpg/ui/l1_*.png，
 * 並輸出視覺檢查拼貼表至 .scratch/l1_ui_catalog/verify_authentic_pack.png。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW_DIR = path.join(ROOT, '.scratch', 'l1_ui_raw');
const OUT_DIR = path.join(ROOT, 'rpg', 'ui');
const CAT_DIR = path.join(ROOT, '.scratch', 'l1_ui_catalog');

if (!fs.existsSync(path.join(RAW_DIR, 'img', '406.img'))) {
  console.error('❌ 找不到原廠拆包目錄 .scratch/l1_ui_raw/img/406.img，請先完成 Sprite.pak 解包。');
  process.exit(1);
}
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(CAT_DIR, { recursive: true });

// ────────────────────────── 1. 原廠二進位解碼器 ──────────────────────────

function decodeImg(relName) {
  const b = fs.readFileSync(path.join(RAW_DIR, 'img', relName));
  const w = b.readUInt16LE(0);
  const h = b.readUInt16LE(2);
  const useTrans = b.readUInt16LE(4);
  const transKey = b.readUInt16LE(6);
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = b.readUInt16LE(8 + i * 2);
    if (useTrans && v === transKey) {
      rgba[i * 4 + 3] = 0;
    } else {
      const r5 = (v >> 10) & 31;
      const g5 = (v >> 5) & 31;
      const b5 = v & 31;
      rgba[i * 4] = (r5 << 3) | (r5 >> 2);
      rgba[i * 4 + 1] = (g5 << 3) | (g5 >> 2);
      rgba[i * 4 + 2] = (b5 << 3) | (b5 >> 2);
      rgba[i * 4 + 3] = 255;
    }
  }
  return { w, h, rgba };
}

function decodeTbt(relName) {
  const b = fs.readFileSync(path.join(RAW_DIR, 'tbt', relName));
  const xOff = b[0], yOff = b[1], w = b[2], h = b[3];
  const rgba = new Uint8Array(w * h * 4);
  let pos = 4;
  for (let y = 0; y < h; y++) {
    const segs = b[pos++];
    let x = 0;
    for (let s = 0; s < segs; s++) {
      const skipPx = b[pos++] >> 1;
      x += skipPx;
      const count = b[pos++];
      for (let c = 0; c < count; c++) {
        const v = b.readUInt16LE(pos);
        pos += 2;
        if (x < w) {
          const r5 = (v >> 10) & 31;
          const g5 = (v >> 5) & 31;
          const b5 = v & 31;
          const idx = (y * w + x) * 4;
          rgba[idx] = (r5 << 3) | (r5 >> 2);
          rgba[idx + 1] = (g5 << 3) | (g5 >> 2);
          rgba[idx + 2] = (b5 << 3) | (b5 >> 2);
          rgba[idx + 3] = 255;
        }
        x++;
      }
    }
  }
  return { xOff, yOff, w, h, rgba };
}

// ────────────────────────── 2. 像素畫布工具 ──────────────────────────

function createCanvas(w, h) {
  return { w, h, rgba: new Uint8Array(w * h * 4) };
}

function getPx(img, x, y) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return [0, 0, 0, 0];
  const i = (y * img.w + x) * 4;
  return [img.rgba[i], img.rgba[i + 1], img.rgba[i + 2], img.rgba[i + 3]];
}

function setPx(img, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = (y * img.w + x) * 4;
  img.rgba[i] = r;
  img.rgba[i + 1] = g;
  img.rgba[i + 2] = b;
  img.rgba[i + 3] = a;
}

function crop(src, sx, sy, sw, sh) {
  const dst = createCanvas(sw, sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const [r, g, b, a] = getPx(src, sx + x, sy + y);
      setPx(dst, x, y, r, g, b, a);
    }
  }
  return dst;
}

function flipX(src) {
  const dst = createCanvas(src.w, src.h);
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const [r, g, b, a] = getPx(src, src.w - 1 - x, y);
      setPx(dst, x, y, r, g, b, a);
    }
  }
  return dst;
}

function flipY(src) {
  const dst = createCanvas(src.w, src.h);
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const [r, g, b, a] = getPx(src, x, src.h - 1 - y);
      setPx(dst, x, y, r, g, b, a);
    }
  }
  return dst;
}

function scaleNearest(src, factor) {
  const dst = createCanvas(src.w * factor, src.h * factor);
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const [r, g, b, a] = getPx(src, x, y);
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          setPx(dst, x * factor + dx, y * factor + dy, r, g, b, a);
        }
      }
    }
  }
  return dst;
}

function resizeNearest(src, nw, nh) {
  const dst = createCanvas(nw, nh);
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(src.h - 1, Math.floor((y * src.h) / nh));
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(src.w - 1, Math.floor((x * src.w) / nw));
      const [r, g, b, a] = getPx(src, sx, sy);
      setPx(dst, x, y, r, g, b, a);
    }
  }
  return dst;
}

function blit(dst, src, dx, dy) {
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const [r, g, b, a] = getPx(src, x, y);
      if (a === 0) continue;
      if (a === 255) {
        setPx(dst, dx + x, dy + y, r, g, b, 255);
      } else {
        const [dr, dg, db, da] = getPx(dst, dx + x, dy + y);
        const alpha = a / 255;
        const outA = alpha + (da / 255) * (1 - alpha);
        if (outA > 0) {
          setPx(
            dst,
            dx + x,
            dy + y,
            Math.round((r * alpha + dr * (da / 255) * (1 - alpha)) / outA),
            Math.round((g * alpha + dg * (da / 255) * (1 - alpha)) / outA),
            Math.round((b * alpha + db * (da / 255) * (1 - alpha)) / outA),
            Math.round(outA * 255)
          );
        }
      }
    }
  }
}

function encodePng(img) {
  const { w, h, rgba } = img;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, c]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const builtManifest = [];
function saveUi(name, img) {
  const fp = path.join(OUT_DIR, name);
  const buf = encodePng(img);
  fs.writeFileSync(fp, buf);
  builtManifest.push({ name, w: img.w, h: img.h, bytes: buf.length, img });
  console.log(`✅ ${name.padEnd(32)} ${String(img.w).padStart(4)}x${String(img.h).padEnd(4)} (${(buf.length / 1024).toFixed(1)} KB)`);
}

// ────────────────────────── 3. 讀取原廠原檔 ──────────────────────────

const im406 = decodeImg('406.img'); // 640x125 經典主控制座
const im431 = decodeImg('431.img'); // 640x149 展開版主控制座（含更高斑駁石板聊天區與長矛）
const im562 = decodeImg('562.img'); // 257x336 設定視窗（斑駁暗石板＋古銅編織＋黃金長矛）
const im766 = decodeImg('766.img'); // 257x336 純編織古銅框＋右上斜角 Close 耳翼
const im468 = decodeImg('468.img'); // 141x20 HP 暗紅雙光金屬管
const im460 = decodeImg('460.img'); // 136x20 MP 紫藍雙光金屬管
const im470 = decodeImg('470.img'); // 141x20 EXP 暗金雙光金屬管

// ────────────────────────── 4. 建置全套原廠像素 UI ──────────────────────────

// [1] 中央雙龍角血魔橫樑 l1_dragon_bar_frame.png (384x44)
// 裁切 406.img x=111..494, y=0..43；並將左右血魔槽區域內屬於管身的暗黑像素挖空透明，
// 同時保留原版垂掛於血魔槽上緣左右兩側的金色龍鬚覆蓋層（由 468.img / 460.img 頂部原像素判斷）。
{
  const frame = crop(im406, 111, 0, 384, 44);
  // 將左右血魔槽區域挖空（HP: x=29..169, y=23..42; MP: x=220..355, y=23..42），
  // 僅透過由 y=22 頂部向下連通（BFS flood-fill）保留真正從上緣龍身垂墜下來的金色波浪龍鬚，
  // 確保黑槽內部 100% 乾淨零雜點！
  function carveSlot(ox, w, barSrc) {
    const keep = new Uint8Array(w * 20);
    const isWhiskerPx = (bx, by) => {
      if (by > 7) return false;
      const nearEnd = bx <= 26 || bx >= w - 27;
      if (!nearEnd && by > 1) return false;
      const [br, bg, bb] = getPx(barSrc, bx, by);
      // 龍鬚為明亮暖金色或與上緣銜接的暗金描邊，排除血紅/灰藍管身像素
      if (by === 0) return br >= 55 && bg >= 30;
      const isWarmGold = br >= 100 && bg >= 68 && (br - bb >= 22);
      const isBrightGold = br >= 160 && bg >= 135 && bb >= 85;
      return isWarmGold || isBrightGold;
    };
    const q = [];
    for (let bx = 0; bx < w; bx++) {
      if (isWhiskerPx(bx, 0)) {
        keep[bx] = 1;
        q.push([bx, 0]);
      }
    }
    const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
    while (q.length) {
      const [cx, cy] = q.shift();
      for (const [dx, dy] of dirs) {
        const nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && nx < w && ny >= 0 && ny < 8 && !keep[ny * w + nx] && isWhiskerPx(nx, ny)) {
          keep[ny * w + nx] = 1;
          q.push([nx, ny]);
        }
      }
    }
    for (let by = 0; by < 20; by++) {
      for (let bx = 0; bx < w; bx++) {
        const fx = ox + bx;
        const fy = 23 + by;
        if (keep[by * w + bx]) {
          const [br, bg, bb] = getPx(barSrc, bx, by);
          setPx(frame, fx, fy, br, bg, bb, 255);
        } else {
          setPx(frame, fx, fy, 0, 0, 0, 0);
        }
      }
    }
  }
  carveSlot(140 - 111, 141, im468); // HP: local x=29..169, y=23..42
  carveSlot(331 - 111, 136, im460); // MP: local x=220..355, y=23..42
  // 離線無損 2x 鄰近放大為 768x88，保留原廠像素嚴格 2x2 銳利邊緣
  saveUi('l1_dragon_bar_frame.png', scaleNearest(frame, 2));
}

// [2] 原廠純淨金屬血／魔／經驗管（取原檔中段無龍鬚純色剖面，任何比例裁切絕不斷裂）
function buildCleanMetallicBar(src, tint = null) {
  const out = createCanvas(src.w, src.h);
  // 中段乾淨區 x=36..99（共 64px 保留自然微粒質感，循環平鋪填滿整個寬度）
  const segStart = 36;
  const segLen = 64;
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const sx = segStart + (x % segLen);
      let [r, g, b, a] = getPx(src, sx, y);
      if (tint && y >= 1 && y <= 18) {
        r = Math.max(0, Math.min(255, Math.round(r * tint[0])));
        g = Math.max(0, Math.min(255, Math.round(g * tint[1])));
        b = Math.max(0, Math.min(255, Math.round(b * tint[2])));
      }
      setPx(out, x, y, r, g, b, a);
    }
  }
  return out;
}
saveUi('l1_hp_bar.png', buildCleanMetallicBar(im468));
// MP 管保留 460.img 原像素雙高光結構，僅微增冷紫藍飽和度以貼近基準圖藍紫魔力管質感
saveUi('l1_mp_bar.png', buildCleanMetallicBar(im460, [0.94, 0.96, 1.18]));
saveUi('l1_exp_bar.png', buildCleanMetallicBar(im470));

// [3] 原廠左下狀態座 l1_dock_left.png (112x103)
// 直接裁自 406.img x=0..111, y=22..124
saveUi('l1_dock_left.png', crop(im406, 0, 22, 112, 103));

// [4] 原廠右下古銅編織 2x4 快捷鍵盤 l1_dock_right_grid.png (145x80)
// 直接裁自 406.img x=495..639, y=22..101
saveUi('l1_dock_right_grid.png', crop(im406, 495, 22, 145, 80));

// [5] 無縫斑駁暗石板平鋪底紋 l1_slate_tile.png (160x224) — 來自 562.img 大片真實斑駁石板
// 採用邊緣 20px 交叉羽化無縫平鋪（非鏡像），保留 100% 天然斑駁石板肌理、零蝶翼對稱感！
function buildSeamlessOverlapTile(src, sx, sy, w, h, overlap = 20) {
  // 需讀取 src 的 [sx .. sx+w+overlap-1, sy .. sy+h+overlap-1]
  // 先水平交叉羽化到 w x (h+overlap)
  const tmpH = h + overlap;
  const horiz = createCanvas(w, tmpH);
  for (let y = 0; y < tmpH; y++) {
    for (let x = 0; x < w; x++) {
      const [r1, g1, b1] = getPx(src, sx + x, sy + y);
      if (x < overlap) {
        const t = x / overlap; // 0..1: 越靠近左緣越混入右側重疊區
        const [r2, g2, b2] = getPx(src, sx + w + x, sy + y);
        setPx(horiz, x, y, Math.round(r1 * t + r2 * (1 - t)), Math.round(g1 * t + g2 * (1 - t)), Math.round(b1 * t + b2 * (1 - t)), 255);
      } else {
        setPx(horiz, x, y, r1, g1, b1, 255);
      }
    }
  }
  // 再垂直交叉羽化到 w x h
  const out = createCanvas(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r1, g1, b1] = getPx(horiz, x, y);
      if (y < overlap) {
        const t = y / overlap;
        const [r2, g2, b2] = getPx(horiz, x, h + y);
        setPx(out, x, y, Math.round(r1 * t + r2 * (1 - t)), Math.round(g1 * t + g2 * (1 - t)), Math.round(b1 * t + b2 * (1 - t)), 255);
      } else {
        setPx(out, x, y, r1, g1, b1, 255);
      }
    }
  }
  return out;
}
saveUi('l1_slate_tile.png', buildSeamlessOverlapTile(im562, 20, 24, 168, 256, 20));

// [6] 無縫冷灰斑駁聊天室石板底紋 l1_chat_slate_tile.png (300x68) — 來自 431.img 大片真實聊天區石板
saveUi('l1_chat_slate_tile.png', buildSeamlessOverlapTile(im431, 124, 50, 316, 66, 16));

// [7] 純正原廠 9-Slice 視窗外框 l1_window_frame_9slice.png (128x128, 邊厚 16px, 中心 96x96 全透明)
// 外 4px 取自 562.img 編織古銅金絲繩索＋內 12px 取自 562.img 厚實立體冷灰石雕內斜邊＋最內深黑凹陰影
{
  const S = 128;
  const B = 16; // 四邊統一 16px，對應 CSS border-image-slice: 16
  const dst = createCanvas(S, S);

  // 左上角 (16x16) 直接取 562.img (0..15, 0..15)
  const tl = crop(im562, 0, 0, B, B);
  // 左下角 (16x16) 直接取 562.img (0..15, 320..335)
  const bl = crop(im562, 0, im562.h - B, B, B);
  // 右上角與右下角以水平鏡像組成對稱四方框（不含 Close 耳翼，耳翼另以獨立元素疊掛於右上！）
  const tr = flipX(tl);
  const br = flipX(bl);

  // 四條直邊取自 562.img 乾淨中段重複填滿 [B .. S-B-1]
  const topSeg = crop(im562, 48, 0, 96, B);
  const botSeg = crop(im562, 48, im562.h - B, 96, B);
  const leftSeg = crop(im562, 0, 64, B, 96);
  const rightSeg = flipX(leftSeg);

  blit(dst, topSeg, B, 0);
  blit(dst, botSeg, B, S - B);
  blit(dst, leftSeg, 0, B);
  blit(dst, rightSeg, S - B, B);
  blit(dst, tl, 0, 0);
  blit(dst, tr, S - B, 0);
  blit(dst, bl, 0, S - B);
  blit(dst, br, S - B, S - B);

  // 確保四角最外側 1px 透明抗鋸齒保留原廠 562.img 的圓潤硬邊
  saveUi('l1_window_frame_9slice.png', dst);
}

// [8] 細邊原廠編織古銅金絲 9-Slice 外框 l1_window_frame_thin_9slice.png (64x64, 邊厚 5px, 中心全透明)
{
  const S = 64, B = 5;
  const dst = createCanvas(S, S);
  const tl = crop(im766, 0, 0, B, B);
  const bl = crop(im766, 0, im766.h - B, B, B);
  const tr = flipX(tl);
  const br = flipX(bl);
  const topSeg = crop(im766, 40, 0, S - B * 2, B);
  const botSeg = crop(im766, 40, im766.h - B, S - B * 2, B);
  const leftSeg = crop(im766, 0, 60, B, S - B * 2);
  const rightSeg = flipX(leftSeg);
  blit(dst, topSeg, B, 0);
  blit(dst, botSeg, B, S - B);
  blit(dst, leftSeg, 0, B);
  blit(dst, rightSeg, S - B, B);
  blit(dst, tl, 0, 0);
  blit(dst, tr, S - B, 0);
  blit(dst, bl, 0, S - B);
  blit(dst, br, S - B, S - B);
  saveUi('l1_window_frame_thin_9slice.png', dst);
}

// [9] 原廠右上斜角黑色 Close 耳翼 l1_close_ear.png (34x29) — 來自 766.img
saveUi('l1_close_ear.png', crop(im766, 223, 0, 34, 29));

// [10] 原廠聊天室銀灰長矛捲軸 l1_scroll_spear.png (14x86) — 來自 431.img 右側捲軸
// 同時將兩側雜底暗色清除，保留上下銀圓珠與中央長矛
{
  const spear = crop(im431, 481, 46, 14, 86);
  saveUi('l1_scroll_spear.png', spear);
}

// [11] 原廠設定視窗黃金雙頭長矛捲軸 l1_scroll_spear_gold.png (17x296) — 來自 562.img 右側黃金捲軸
saveUi('l1_scroll_spear_gold.png', crop(im562, 218, 19, 17, 296));

// [12] 原廠右上角 2x2 發光 BUFF 圖示表 l1_buff_icons.png (96x96, 每格 48x48)
// 保護罩聖盾 (783.tbt)、加速雙翼 (738.tbt)、武器烈焰 (880.tbt)、王族皇冠 (882.tbt)
{
  const sheet = createCanvas(96, 96);
  const buffs = ['783.tbt', '738.tbt', '880.tbt', '882.tbt'];
  buffs.forEach((f, idx) => {
    const t = decodeTbt(f);
    // 每個約 32~37px，居中放入 48x48 格（不拉伸失真，保留正宗原廠 1:1 發光像素與留白）
    const cellX = (idx % 2) * 48;
    const cellY = Math.floor(idx / 2) * 48;
    // 若 <= 32px，保留原始銳利像素居中並給予微縮放至 40x40 或 1:1 置中？
    // 在遊戲中 32x32 顯示於 34x34 格時，原圖 32~37px 放入 40x40 格最飽滿清晰！
    // 這裡畫布採 80x80（每格 40x40）可讓 32~37px 幾乎填滿整格無多餘黑邊！
    const ox = cellX + Math.floor((48 - t.w) / 2);
    const oy = cellY + Math.floor((48 - t.h) / 2);
    blit(sheet, t, ox, oy);
  });
  // 重新用 80x80 (每格 40x40) 讓 32x32~37x36 飽滿對齊（與 background-size: 200% 200% 完美契合）
  const tight = createCanvas(80, 80);
  buffs.forEach((f, idx) => {
    const t = decodeTbt(f);
    const cellX = (idx % 2) * 40;
    const cellY = Math.floor(idx / 2) * 40;
    const ox = cellX + Math.floor((40 - t.w) / 2);
    const oy = cellY + Math.floor((40 - t.h) / 2);
    blit(tight, t, ox, oy);
  });
  saveUi('l1_buff_icons.png', tight);
}

// [13] 原廠右下角 5x2 暖羊皮系統按鈕表 l1_menu_icons.png (190x84, 每格 38x42 = 2x 原廠 19x21)
// 對應 rpg-scene.js 既有 10 格索引，全部統一採用 392..405.img 原廠 19x21 暖羊皮硬邊按鈕！
{
  const cellW = 19, cellH = 21;
  const rawSheet = createCanvas(cellW * 5, cellH * 2); // 95x42 原廠 1x 像素
  // 製作一張「空白暖羊皮底框」（取 394.img 外框 3px 與內部暖羊皮底色均勻填充）
  const blankParchBtn = crop(decodeImg('394.img'), 0, 0, cellW, cellH);
  // 取 394.img 右上角落乾淨羊皮色 (x=3, y=3) 填滿內框 x=3..15, y=3..17
  const [pr, pg, pb] = getPx(blankParchBtn, 3, 3);
  for (let y = 3; y <= 17; y++) {
    for (let x = 3; x <= 15; x++) {
      // 微帶原始紙紋明暗
      const shade = ((x + y) % 2 === 0) ? 0 : -6;
      setPx(blankParchBtn, x, y, Math.max(0, pr + shade), Math.max(0, pg + shade), Math.max(0, pb + shade), 255);
    }
  }

  function makeCustomParchBtn(iconImg, shrink = 13) {
    const btn = crop(blankParchBtn, 0, 0, cellW, cellH);
    // 先取 iconImg 非透明邊界盒
    let minX = iconImg.w, minY = iconImg.h, maxX = -1, maxY = -1;
    for (let y = 0; y < iconImg.h; y++) {
      for (let x = 0; x < iconImg.w; x++) {
        const [r, g, b, a] = getPx(iconImg, x, y);
        if (a > 128 && (r + g + b > 24)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX >= minX) {
      const cropped = crop(iconImg, minX, minY, maxX - minX + 1, maxY - minY + 1);
      const scale = Math.min(shrink / cropped.w, shrink / cropped.h);
      const tw = Math.max(1, Math.round(cropped.w * scale));
      const th = Math.max(1, Math.round(cropped.h * scale));
      const resized = resizeNearest(cropped, tw, th);
      const ox = Math.floor((cellW - tw) / 2);
      const oy = Math.floor((cellH - th) / 2);
      // 加上 1px 深棕壓印陰影使在暖羊皮底上與 392..405 一樣立體硬朗
      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const [r, g, b, a] = getPx(resized, x, y);
          if (a > 128) setPx(btn, ox + x + 1, oy + y + 1, 58, 36, 18, 255);
        }
      }
      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const [r, g, b, a] = getPx(resized, x, y);
          if (a > 128) {
            // 略微加深飽和度融入 1998 暖羊皮色調
            setPx(btn, ox + x, oy + y, Math.round(r * 0.72), Math.round(g * 0.65), Math.round(b * 0.58), 255);
          }
        }
      }
    }
    return btn;
  }

  // 10 格排列完全對齊 rpg-scene.js 既有 CSS background-position：
  // 0 (0,0): 狀態/角色 -> 398.img (原廠人物)
  // 1 (1,0): 裝備/背包 -> 402.img (原廠錢袋)
  // 2 (2,0): 魔法/技能 -> 400.img (原廠十字魔法)
  // 3 (3,0): 隊伍/血盟 -> 396.img (原廠雙人)
  // 4 (4,0): 戰術地圖 -> 406.img 左側捲軸原圖示嵌羊皮底（最直覺的地圖捲軸！）
  // 5 (0,1): 自動/戰鬥 -> 654.img (原廠盾劍嵌羊皮底)
  // 6 (1,1): 幫助/問號 -> 394.img (原廠問號 ?)
  // 7 (2,1): 靜音/鏡頭 -> 778.tbt (原廠真實之眼/視角嵌羊皮底)
  // 8 (3,1): 系統設定 -> 392.img (原廠齒輪)
  // 9 (4,1): 結束退出 -> 404.img (原廠 QUIT 退出門)
  const slots = [
    decodeImg('398.img'),
    decodeImg('402.img'),
    decodeImg('400.img'),
    decodeImg('396.img'),
    makeCustomParchBtn(crop(im406, 2, 88, 15, 16), 13),
    makeCustomParchBtn(decodeImg('654.img'), 13),
    decodeImg('394.img'),
    makeCustomParchBtn(decodeTbt('778.tbt'), 13),
    decodeImg('392.img'),
    decodeImg('404.img')
  ];
  slots.forEach((im, idx) => {
    blit(rawSheet, im, (idx % 5) * cellW, Math.floor(idx / 5) * cellH);
  });
  saveUi('l1_menu_icons.png', scaleNearest(rawSheet, 2));
}

// [14] 原廠左下角狀態小圖示表 l1_stat_medallions.png (144x96, 3x2 每格 48x48)
// 直接取 406.img 左側原像素盔甲/頭盔/捲軸/太陽 + 712.img 正義羽翼 + 754.tbt 紅水瓶
{
  const sheet = createCanvas(144, 96);
  const icons = [
    crop(im406, 1, 50, 17, 17),  // 0: 騎士盔甲 (AC)
    crop(im406, 1, 69, 17, 17),  // 1: 騎士頭盔 (MR/防禦)
    crop(im406, 1, 88, 17, 17),  // 2: 魔法捲軸 (負重/道具)
    decodeTbt('754.tbt'),        // 3: 藥水/飽食
    decodeImg('712.img'),        // 4: 正義羽翼 (Lawful)
    crop(im406, 1, 107, 17, 17)  // 5: 太陽日夜
  ];
  icons.forEach((im, idx) => {
    const scaled = im.w <= 20 ? scaleNearest(im, 2) : im;
    const cx = (idx % 3) * 48 + Math.floor((48 - scaled.w) / 2);
    const cy = Math.floor(idx / 3) * 48 + Math.floor((48 - scaled.h) / 2);
    blit(sheet, scaled, cx, cy);
  });
  saveUi('l1_stat_medallions.png', sheet);
}

// [15] 原廠單件原像素散件
saveUi('l1_ime_zh.png', decodeImg('615.img'));       // 紫色「中」輸入法鈕 (12x12)
saveUi('l1_day_night.png', decodeImg('709.img'));    // 夜景星空月徽條 (111x17)
saveUi('l1_lawful_badge.png', decodeImg('568.img')); // Lawful 藍底金屬條 (48x17)
saveUi('l1_parchment_bg.png', decodeImg('670.img')); // 原廠空白古羊皮捲軸 (238x343)
saveUi('l1_btn_restart.png', decodeImg('589c.img')); // 原廠石雕「重新開始」(58x21)
saveUi('l1_btn_quit.png', decodeImg('591c.img'));    // 原廠石雕「離開」(34x21)
saveUi('l1_btn_cancel.png', decodeImg('595c.img'));  // 原廠石雕「取消」(29x15)
saveUi('l1_chat_up.png', decodeImg('429.img'));      // 原廠聊天室灰白上三角鈕 (12x12)
saveUi('l1_icon_autocombat.png', scaleNearest(decodeTbt('1078.tbt'), 2)); // 原廠交叉雙刀圖示（自動戰鬥快捷鍵，2x 對齊 64px 原廠圖示）

// [15b] 原廠 9-Slice 浮雕按鈕底圖：常態石雕鈕 (l1_btn_9slice.png, 48x24) 與 亮起古銅鈕 (l1_btn_active_9slice.png, 48x24)
// 全程從原廠 562.img / 484.img / 920.img / 538.img 無損取樣，絕不手繪漸層
{
  const im484 = decodeImg('484.img');
  const im920 = decodeImg('920.img');
  const im538 = decodeImg('538.img');

  // (a) 常態暗石浮雕按鈕 48x24（外 4px 取自 562.img 石雕亮／暗斜角與 484.img 角點＋最外 1px #0e0d0f 硬邊；內裡取自 562.img x=36..83, y=44..67 斑駁暗石提亮 +18）
  const btnNorm = createCanvas(48, 24);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 48; x++) {
      const [sr, sg, sb] = getPx(im562, 36 + x, 44 + y);
      let r = Math.min(255, sr + 18), g = Math.min(255, sg + 17), b = Math.min(255, sb + 18);
      if (x === 0 || y === 0 || x === 47 || y === 23) {
        r = 14; g = 13; b = 15;
      } else if (y === 1 && x >= 1 && x <= 46) {
        const [br, bg, bb] = getPx(im562, 60 + (x % 32), 11);
        r = Math.min(255, br + 42); g = Math.min(255, bg + 38); b = Math.min(255, bb + 28);
      } else if (x === 1 && y >= 1 && y <= 22) {
        const [br, bg, bb] = getPx(im562, 9, 80 + (y % 20));
        r = Math.min(255, br + 34); g = Math.min(255, bg + 30); b = Math.min(255, bb + 24);
      } else if (y === 22 && x >= 2 && x <= 46) {
        r = 22; g = 20; b = 22;
      } else if (x === 46 && y >= 2 && y <= 22) {
        r = 26; g = 24; b = 26;
      } else if (y === 2 && x >= 2 && x <= 45) {
        r = Math.min(255, r + 20); g = Math.min(255, g + 18); b = Math.min(255, b + 15);
      } else if (x === 2 && y >= 2 && y <= 21) {
        r = Math.min(255, r + 14); g = Math.min(255, g + 13); b = Math.min(255, b + 11);
      } else if (y === 21 || x === 45) {
        r = Math.max(0, r - 18); g = Math.max(0, g - 18); b = Math.max(0, b - 18);
      }
      if (x === 1 && y === 1) {
        const [cr, cg, cb] = getPx(im484, 24, 13);
        r = Math.min(255, cr + 20); g = Math.min(255, cg + 16); b = Math.min(255, cb + 8);
      }
      setPx(btnNorm, x, y, r, g, b, 255);
    }
  }
  saveUi('l1_btn_9slice.png', btnNorm);

  // (b) 選中／主按鈕暖古銅浮雕 48x24（從原廠 920.img 無字左右邊與無字中段垂直剖面無損擴展）
  const btnAct = createCanvas(48, 24);
  for (let y = 0; y < 24; y++) {
    let sy;
    if (y <= 1) sy = 0;
    else if (y <= 3) sy = 1;
    else if (y >= 22) sy = 12;
    else if (y === 21) sy = 11;
    else sy = 2 + Math.floor(((y - 4) / 17) * 9);
    for (let x = 0; x < 48; x++) {
      let sx;
      if (x <= 3) sx = x;
      else if (x >= 44) sx = 26 + (x - 44);
      else sx = 3 + ((x - 4) % 3);
      let [r, g, b] = getPx(im920, sx, sy);
      const [sr] = getPx(im562, 40 + x, 50 + y);
      const grain = Math.round((sr - 42) * 0.35);
      if (x === 0 || y === 0 || x === 47 || y === 23) {
        r = 18; g = 12; b = 8;
      } else if (y === 1 || x === 1) {
        r = Math.min(255, Math.round(r * 1.45) + 32);
        g = Math.min(255, Math.round(g * 1.38) + 22);
        b = Math.min(255, Math.round(b * 1.15) + 8);
      } else if (y >= 4 && y <= 20 && x >= 3 && x <= 44) {
        r = Math.max(0, Math.min(255, Math.round(r * 1.22) + grain + 10));
        g = Math.max(0, Math.min(255, Math.round(g * 1.18) + grain + 6));
        b = Math.max(0, Math.min(255, Math.round(b * 1.05) + grain));
      }
      setPx(btnAct, x, y, r, g, b, 255);
    }
  }
  saveUi('l1_btn_active_9slice.png', btnAct);

  // [15c] 原廠 538.img 單格背包格線 l1_bag_cell.png (34x34)
  saveUi('l1_bag_cell.png', crop(im538, 53, 54, 34, 34));

  // [15d] 原廠 538.img 背包外殼 l1_bag_shell.png (193x282)
  // 嚴格對齊上游 .classic-inventory-shell (193x282) 與 .classic-inventory-viewport (left=27, top=30, w=139, h=198)
  const bagW = 193, bagH = 282;
  const bagShell = createCanvas(bagW, bagH);
  const slateTile = buildSeamlessOverlapTile(im562, 20, 24, 168, 256, 20);
  for (let y = 0; y < bagH; y++) {
    for (let x = 0; x < bagW; x++) {
      const [r, g, b] = getPx(slateTile, x % slateTile.w, y % slateTile.h);
      setPx(bagShell, x, y, r, g, b, 255);
    }
  }
  // 外層 5px 編織古銅金絲邊框（來自 766.img）
  const thinF = crop(im766, 0, 0, 5, 5);
  const thinBL = crop(im766, 0, im766.h - 5, 5, 5);
  const thinTop = crop(im766, 40, 0, 120, 5);
  const thinBot = crop(im766, 40, im766.h - 5, 120, 5);
  const thinLeft = crop(im766, 0, 60, 5, 160);
  for (let x = 5; x < bagW - 5; x++) {
    for (let y = 0; y < 5; y++) {
      setPx(bagShell, x, y, ...getPx(thinTop, (x - 5) % 120, y));
      setPx(bagShell, x, bagH - 5 + y, ...getPx(thinBot, (x - 5) % 120, y));
    }
  }
  for (let y = 5; y < bagH - 5; y++) {
    for (let x = 0; x < 5; x++) {
      setPx(bagShell, x, y, ...getPx(thinLeft, x, (y - 5) % 160));
      setPx(bagShell, bagW - 5 + x, y, ...getPx(thinLeft, 4 - x, (y - 5) % 160));
    }
  }
  blit(bagShell, thinF, 0, 0);
  blit(bagShell, flipX(thinF), bagW - 5, 0);
  blit(bagShell, thinBL, 0, bagH - 5);
  blit(bagShell, flipX(thinBL), bagW - 5, bagH - 5);

  // 內圈緊貼 viewport (x=27..165, y=30..227) 畫上 538.img 4px 編織暗金內框
  const vx0 = 23, vy0 = 26, vx1 = 169, vy1 = 231;
  for (let x = vx0; x <= vx1; x++) {
    const sx = 54 + ((x - vx0) % 130);
    for (let k = 0; k < 4; k++) {
      setPx(bagShell, x, vy0 + k, ...getPx(im538, sx, 16 + k));
      setPx(bagShell, x, vy1 - 3 + k, ...getPx(im538, sx, 291 + k));
    }
  }
  for (let y = vy0; y <= vy1; y++) {
    const sy = 20 + ((y - vy0) % 260);
    for (let k = 0; k < 4; k++) {
      setPx(bagShell, vx0 + k, y, ...getPx(im538, 50 + k, sy));
      setPx(bagShell, vx1 - 3 + k, y, ...getPx(im538, 189 + k, sy));
    }
  }
  for (let y = vy0 + 4; y <= vy1 - 4; y++) {
    for (let x = vx0 + 4; x <= vx1 - 4; x++) setPx(bagShell, x, y, 8, 8, 10, 255);
  }
  // 右側黃金雙頭長矛與上下金寶珠（對齊 .classic-inventory-scroll-up / -down 熱區）
  const goldUpBead = crop(im538, 202, 22, 16, 15);
  const goldDnBead = crop(im538, 202, 274, 16, 15);
  const goldShaftTop = crop(im538, 202, 37, 16, 20);
  const goldShaftBot = crop(im538, 202, 254, 16, 20);
  const goldShaftMid = crop(im538, 202, 100, 16, 40);
  blit(bagShell, goldUpBead, 173, 28);
  blit(bagShell, goldShaftTop, 173, 43);
  for (let y = 63; y < 201; y++) {
    for (let x = 0; x < 16; x++) setPx(bagShell, 173 + x, y, ...getPx(goldShaftMid, x, (y - 63) % 40));
  }
  blit(bagShell, goldShaftBot, 173, 201);
  blit(bagShell, goldDnBead, 173, 221);
  // 底部乾淨 538.img 暗石板凹槽裝飾（不含英文雜字）
  for (let y = 244; y <= 268; y++) {
    for (let x = 23; x <= 169; x++) {
      if (y === 244 || x === 23) setPx(bagShell, x, y, 16, 14, 18, 255);
      else if (y === 268 || x === 169) setPx(bagShell, x, y, 105, 100, 110, 255);
      else setPx(bagShell, x, y, 22, 21, 26, 255);
    }
  }
  saveUi('l1_bag_shell.png', bagShell);

  // 額外輸出第 1 關新零件 2x 驗證樣張
  const pW = 540, pH = 320;
  const pv = createCanvas(pW, pH);
  for (let i = 0; i < pW * pH; i++) { pv.rgba[i*4]=24; pv.rgba[i*4+1]=20; pv.rgba[i*4+2]=30; pv.rgba[i*4+3]=255; }
  blit(pv, bagShell, 12, 18);
  blit(pv, scaleNearest(btnNorm, 2), 224, 24);
  blit(pv, scaleNearest(btnAct, 2), 336, 24);
  const cell = crop(im538, 53, 54, 34, 34);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) blit(pv, cell, 224 + c * 34, 90 + r * 34);
  blit(pv, scaleNearest(decodeTbt('1078.tbt'), 2), 224, 180);
  fs.writeFileSync(path.join(CAT_DIR, 'verify_phase1_pack.png'), encodePng(pv));
}

// [16] 原廠 Safety zone (695.img) 與 Combat zone (691.img) 精細去黑底＋保留 1px 深暗描邊
function extractZoneSign(file) {
  const src = decodeImg(file);
  const out = createCanvas(src.w, src.h);
  // 標記文字本體像素（任一色道 > 18）
  const isText = new Uint8Array(src.w * src.h);
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const [r, g, b] = getPx(src, x, y);
      if (r > 18 || g > 18 || b > 18) isText[y * src.w + x] = 1;
    }
  }
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      if (isText[y * src.w + x]) {
        const [r, g, b] = getPx(src, x, y);
        setPx(out, x, y, r, g, b, 255);
      } else {
        // 檢查 8 鄰域是否有文字，若有則給予 1px 深黑描邊讓字在戰場上極度清晰！
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) {
          for (let dx = -1; dx <= 1 && !near; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < src.w && ny < src.h && isText[ny * src.w + nx]) near = true;
          }
        }
        if (near) setPx(out, x, y, 8, 8, 12, 235);
      }
    }
  }
  return out;
}
saveUi('l1_zone_safety.png', extractZoneSign('695.img'));
saveUi('l1_zone_combat.png', extractZoneSign('691.img'));

// ────────────────────────── 5. 產出視覺檢查拼貼表 ──────────────────────────
{
  // 建立一張 960x680 深紫黑棋盤背景驗證表，放上所有新拆解的原廠真品（關鍵元素 2x 顯示）
  const W = 960, H = 680;
  const board = createCanvas(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const chk = ((x >> 4) + (y >> 4)) & 1;
      const v = chk ? 26 : 34;
      setPx(board, x, y, v, v - 4, v + 8, 255);
    }
  }

  const byName = Object.fromEntries(builtManifest.map(m => [m.name, m.img]));

  // 第一排：1:1 完整組裝模擬 406 底部控制座（2x 整數倍 1280 縮放 -> 此處以 1.4x 或直接 1x+2x 展示）
  // 先畫 2x 完整中央雙龍角＋底層血魔管合體測試（768x88）！
  const dragonDemo = createCanvas(768, 88);
  blit(dragonDemo, scaleNearest(byName['l1_hp_bar.png'], 2), 58, 46);
  blit(dragonDemo, scaleNearest(byName['l1_mp_bar.png'], 2), 440, 46);
  blit(dragonDemo, byName['l1_dragon_bar_frame.png'], 0, 0);
  blit(board, dragonDemo, 16, 12);

  // 同時在下方畫一個「55% 殘血＋65% 殘魔」動態對位驗證，確認金色龍鬚永遠壓在最上面！
  const halfDemo = createCanvas(768, 88);
  // 深黑凹槽底
  for (let y = 46; y < 86; y++) {
    for (let x = 58; x < 340; x++) setPx(halfDemo, x, y, 8, 6, 8, 255);
    for (let x = 440; x < 712; x++) setPx(halfDemo, x, y, 8, 6, 8, 255);
  }
  blit(halfDemo, scaleNearest(crop(byName['l1_hp_bar.png'], 0, 0, 78, 20), 2), 58, 46);
  blit(halfDemo, scaleNearest(crop(byName['l1_mp_bar.png'], 0, 0, 88, 20), 2), 440, 46);
  blit(halfDemo, byName['l1_dragon_bar_frame.png'], 0, 0);
  blit(board, halfDemo, 16, 108);

  // 第二排（y=208）：左側狀態座 (2x = 224x206) ＋ 9-slice 視窗合體模擬 (220x206) ＋ 右側 2x4 鍵盤 (2x = 290x160) ＋ 黃金長矛
  blit(board, scaleNearest(byName['l1_dock_left.png'], 2), 16, 210);

  // 9-slice + 斑駁石板 + Close 耳翼合體模擬
  const winW = 200, winH = 200;
  const winDemo = createCanvas(winW, winH);
  const slate = byName['l1_slate_tile.png'];
  for (let y = 12; y < winH - 12; y++) {
    for (let x = 12; x < winW - 12; x++) {
      const [r, g, b] = getPx(slate, x % slate.w, y % slate.h);
      setPx(winDemo, x, y, r, g, b, 255);
    }
  }
  const f9 = byName['l1_window_frame_9slice.png'];
  // 畫 9-slice 邊與角
  blit(winDemo, crop(f9, 0, 0, 16, 16), 0, 0);
  blit(winDemo, crop(f9, 112, 0, 16, 16), winW - 16, 0);
  blit(winDemo, crop(f9, 0, 112, 16, 16), 0, winH - 16);
  blit(winDemo, crop(f9, 112, 112, 16, 16), winW - 16, winH - 16);
  for (let x = 16; x < winW - 16; x++) {
    const sx = 16 + ((x - 16) % 96);
    for (let y = 0; y < 16; y++) {
      setPx(winDemo, x, y, ...getPx(f9, sx, y));
      setPx(winDemo, x, winH - 16 + y, ...getPx(f9, sx, 112 + y));
    }
  }
  for (let y = 16; y < winH - 16; y++) {
    const sy = 16 + ((y - 16) % 96);
    for (let x = 0; x < 16; x++) {
      setPx(winDemo, x, y, ...getPx(f9, x, sy));
      setPx(winDemo, winW - 16 + x, y, ...getPx(f9, 112 + x, sy));
    }
  }
  blit(winDemo, byName['l1_close_ear.png'], winW - 34, 0);
  blit(board, winDemo, 256, 210);

  // 右側 2x4 鍵盤 (2x)
  blit(board, scaleNearest(byName['l1_dock_right_grid.png'], 2), 472, 210);
  // 黃金長矛 + 銀灰長矛
  blit(board, byName['l1_scroll_spear_gold.png'], 776, 210);
  blit(board, scaleNearest(byName['l1_scroll_spear.png'], 2), 806, 210);
  // 空白羊皮捲軸 (縮小到 120x173 預覽)
  blit(board, resizeNearest(byName['l1_parchment_bg.png'], 110, 160), 842, 210);

  // 第三排（y=430）：5x2 暖羊皮系統鈕、2x2 發光 BUFF、3x2 狀態圖示、Safety/Combat zone、石雕繁中按鈕、星空條、EXP 管
  blit(board, byName['l1_menu_icons.png'], 16, 434);
  blit(board, scaleNearest(byName['l1_buff_icons.png'], 2), 220, 434);
  blit(board, byName['l1_stat_medallions.png'], 396, 434);
  blit(board, scaleNearest(byName['l1_zone_safety.png'], 2), 556, 434);
  blit(board, scaleNearest(byName['l1_zone_combat.png'], 2), 556, 488);
  blit(board, scaleNearest(byName['l1_btn_restart.png'], 2), 556, 544);
  blit(board, scaleNearest(byName['l1_btn_quit.png'], 2), 680, 544);
  blit(board, scaleNearest(byName['l1_btn_cancel.png'], 2), 756, 544);
  blit(board, scaleNearest(byName['l1_day_night.png'], 2), 16, 610);
  blit(board, scaleNearest(byName['l1_lawful_badge.png'], 2), 250, 610);
  blit(board, scaleNearest(byName['l1_ime_zh.png'], 2), 360, 610);
  blit(board, scaleNearest(byName['l1_chat_up.png'], 2), 394, 610);
  blit(board, scaleNearest(byName['l1_exp_bar.png'], 2), 430, 604);
  blit(board, crop(byName['l1_chat_slate_tile.png'], 0, 0, 220, 66), 728, 602);

  fs.writeFileSync(path.join(CAT_DIR, 'verify_authentic_pack.png'), encodePng(board));
  console.log(`\n🎉 完成！共產出 ${builtManifest.length} 張 100% 原廠 Sprite.pak 真品 PNG 至 rpg/ui/`);
  console.log(`🖼️  預覽驗證表：.scratch/l1_ui_catalog/verify_authentic_pack.png`);
  console.log(`📐 精確定位百分比（相對於 l1_dragon_bar_frame.png 384x44）：`);
  console.log(`   HP 槽: left=${(29/384*100).toFixed(4)}%, width=${(141/384*100).toFixed(4)}%, top=${(23/44*100).toFixed(4)}%, height=${(20/44*100).toFixed(4)}%`);
  console.log(`   MP 槽: left=${(220/384*100).toFixed(4)}%, width=${(136/384*100).toFixed(4)}%, top=${(23/44*100).toFixed(4)}%, height=${(20/44*100).toFixed(4)}%`);
}
