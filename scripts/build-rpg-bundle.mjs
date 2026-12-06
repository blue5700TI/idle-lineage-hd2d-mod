/**
 * scripts/build-rpg-bundle.mjs — 離線雙圖集打包器（Phaser 3 JSON Hash 標準裁邊圖集 + 預先算好 TextureMetrics）
 *
 * - 產出：
 *   1. rpg/rpg-boot-bundle.png + rpg/rpg-boot-bundle.json  （首屏核心包：原廠天堂 8向死騎 dk8、石頭高崙、夏洛伯、骷髏弓箭手、王子 sword1、甘地妖魔、妖魔巡守、全法術箭矢）
 *   2. rpg/rpg-extra-bundle.png + rpg/rpg-extra-bundle.json （背景擴充包：原廠天堂 8向烈焰死騎 fdk8、巴風特、思克巴、黑騎士、真夏納男騎士、骷髏召喚物、食人妖精）
 *   3. rpg/rpg-zone-ti2f-bundle.png + rpg/rpg-zone-ti2f-bundle.json （說話之島地監 2F 懶載入）
 *   4. rpg/rpg-companions-bundle.png + rpg/rpg-companions-bundle.json （同伴協戰懶載入）
 *   5. rpg/rpg-zone-boss-bundle.png + rpg/rpg-zone-boss-bundle.json （v1.7.0 BOSS 討伐殿堂懶載入：#183+#184 黑長者全 8 向、#32 長老、#111 克特全 8 向（含 8 向倒地）、死騎/黑騎士 8 向倒地幀、落雷/雷霆風暴/熾焰地裂/龍捲風/審判落雷 FX）
 *   6. rpg/rpg-bundle-manifest.js （帶 sha1 ?v= 版本號與原廠天堂 8 向精靈動作規格常數）
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateSync, deflateSync } from 'node:zlib';
import vm from 'node:vm';

const L1_SPR_DIR = 'c:/lineage-hd2d/.scratch/l1_spr';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
}
function crc32(b) {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function decodePng(buf) {
    if (buf[0] !== 137 || buf[1] !== 80 || buf[2] !== 78 || buf[3] !== 71) {
        throw new Error('Not a valid PNG');
    }
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    const bitDepth = buf[24];
    const colorType = buf[25];
    if (bitDepth !== 8) throw new Error(`Unsupported PNG bitDepth=${bitDepth}`);
    const bpp = colorType === 6 ? 4 : (colorType === 2 ? 3 : (colorType === 3 ? 1 : 0));
    if (!bpp) throw new Error(`Unsupported PNG colorType=${colorType}`);

    let pos = 8;
    const idat = [];
    let plte = null;
    let trns = null;
    while (pos < buf.length) {
        const len = buf.readUInt32BE(pos);
        const type = buf.toString('ascii', pos + 4, pos + 8);
        const data = buf.subarray(pos + 8, pos + 8 + len);
        if (type === 'IDAT') idat.push(data);
        else if (type === 'PLTE') plte = data;
        else if (type === 'tRNS') trns = data;
        else if (type === 'IEND') break;
        pos += 12 + len;
    }

    const raw = inflateSync(Buffer.concat(idat));
    const stride = w * bpp + 1;
    const dec = Buffer.alloc(w * h * bpp);
    for (let y = 0; y < h; y++) {
        const f = raw[y * stride];
        const rowOut = y * w * bpp;
        const rowIn = y * stride + 1;
        for (let x = 0; x < w * bpp; x++) {
            let v = raw[rowIn + x];
            const a = x >= bpp ? dec[rowOut + x - bpp] : 0;
            const up = y > 0 ? dec[rowOut - w * bpp + x] : 0;
            const ul = (y > 0 && x >= bpp) ? dec[rowOut - w * bpp + x - bpp] : 0;
            if (f === 1) v = (v + a) & 255;
            else if (f === 2) v = (v + up) & 255;
            else if (f === 3) v = (v + ((a + up) >> 1)) & 255;
            else if (f === 4) {
                const pa = Math.abs(up - ul);
                const pb = Math.abs(a - ul);
                const pc = Math.abs(a + up - 2 * ul);
                v = (v + (pa <= pb && pa <= pc ? a : (pb <= pc ? up : ul))) & 255;
            }
            dec[rowOut + x] = v;
        }
    }

    if (colorType === 6) return { w, h, data: dec };
    const rgba = Buffer.alloc(w * h * 4);
    if (colorType === 2) {
        for (let i = 0, j = 0; i < dec.length; i += 3, j += 4) {
            rgba[j] = dec[i]; rgba[j + 1] = dec[i + 1]; rgba[j + 2] = dec[i + 2]; rgba[j + 3] = 255;
        }
    } else if (colorType === 3) {
        for (let i = 0; i < dec.length; i++) {
            const idx = dec[i];
            const j = i * 4;
            rgba[j] = plte ? plte[idx * 3] : idx;
            rgba[j + 1] = plte ? plte[idx * 3 + 1] : idx;
            rgba[j + 2] = plte ? plte[idx * 3 + 2] : idx;
            rgba[j + 3] = (trns && idx < trns.length) ? trns[idx] : 255;
        }
    }
    return { w, h, data: rgba };
}

function encodePng(w, h, rgba) {
    const stride = w * 4 + 1;
    const raw = Buffer.alloc(h * stride);
    for (let y = 0; y < h; y++) {
        // 使用 Sub filter (1) 或 Paeth(4) 可大幅壓縮圖集體積，這裡用 filter=1（Sub）快速且壓縮率佳
        const rowOut = y * stride;
        const rowIn = y * w * 4;
        raw[rowOut] = 1;
        for (let x = 0; x < w * 4; x++) {
            const left = x >= 4 ? rgba[rowIn + x - 4] : 0;
            raw[rowOut + 1 + x] = (rgba[rowIn + x] - left) & 255;
        }
    }
    const chunk = (type, data) => {
        const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
        const t = Buffer.from(type, 'ascii');
        const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
        return Buffer.concat([len, t, data, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    const idat = deflateSync(raw, { level: 9 });
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', ihdr),
        chunk('IDAT', idat),
        chunk('IEND', Buffer.alloc(0))
    ]);
}

// 與 rpg-scene.js getTextureMetrics 完全等價之預計算函式，確保 0 偏差
function computeTextureMetrics(w, h, data, overrideAnchor) {
    let minX = w, minY = h, maxX = -1, maxY = -1;
    let sumX = 0, cnt = 0;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            if (data[idx + 3] > 20 && (data[idx] + data[idx + 1] + data[idx + 2]) >= 34) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
                sumX += x;
                cnt++;
            }
        }
    }
    if (maxY < minY) {
        minX = w; minY = h; maxX = -1; maxY = -1;
        sumX = 0; cnt = 0;
        for (let y2 = 0; y2 < h; y2++) {
            for (let x2 = 0; x2 < w; x2++) {
                if (data[(y2 * w + x2) * 4 + 3] > 16) {
                    if (x2 < minX) minX = x2;
                    if (x2 > maxX) maxX = x2;
                    if (y2 < minY) minY = y2;
                    if (y2 > maxY) maxY = y2;
                    sumX += x2;
                    cnt++;
                }
            }
        }
    }
    if (maxY < minY) {
        return {
            width: w, height: h, minY: 0, maxY: h - 1, midY: (h - 1) * 0.5,
            footFromMidY: h * 0.5, visW: w, visH: h,
            bodyCenterX: w * 0.5, torsoCenterX: w * 0.5, headCenterX: w * 0.5,
            footCoreX: w * 0.5, footOriginX: 0.5, originX: 0.5, originY: 0.88
        };
    }
    const vW = Math.max(1, maxX - minX + 1);
    const vH = Math.max(1, maxY - minY + 1);
    const bodyCenterX = cnt > 0 ? (sumX / cnt) : ((minX + maxX) * 0.5);
    const midY = (minY + maxY) * 0.5;
    const footFromMidY = (maxY + 1) - midY;
    const tEndY = Math.min(maxY, minY + Math.max(10, Math.round(vH * 0.52)));
    let sumTx = 0, cntTx = 0;
    for (let ty = minY; ty <= tEndY; ty++) {
        for (let tx = minX; tx <= maxX; tx++) {
            const tidx = (ty * w + tx) * 4;
            if (data[tidx + 3] > 20 && (data[tidx] + data[tidx + 1] + data[tidx + 2]) >= 34) {
                sumTx += tx; cntTx++;
            }
        }
    }
    const tCx = cntTx > 0 ? (sumTx / cntTx) : bodyCenterX;
    const fStartY = Math.max(minY, maxY - 10);
    let sumFx = 0, cntFx = 0;
    const footXs = [];
    for (let fy = fStartY; fy <= maxY; fy++) {
        for (let fx = minX; fx <= maxX; fx++) {
            const fidx = (fy * w + fx) * 4;
            if (data[fidx + 3] > 20 && (data[fidx] + data[fidx + 1] + data[fidx + 2]) >= 34) {
                sumFx += fx; cntFx++; footXs.push(fx);
            }
        }
    }
    const fCx = cntFx > 0 ? (sumFx / cntFx) : bodyCenterX;
    let sumCoreFx = 0, cntCoreFx = 0;
    for (const fxi of footXs) {
        if (Math.abs(fxi - fCx) <= 13) { sumCoreFx += fxi; cntCoreFx++; }
    }
    const footCoreX = cntCoreFx > 0 ? (sumCoreFx / cntCoreFx) : fCx;
    const hEndY = Math.min(maxY, minY + Math.min(10, Math.floor(vH * 0.22)));
    let sumHx = 0, cntHx = 0;
    for (let hy = minY; hy <= hEndY; hy++) {
        for (let hx = minX; hx <= maxX; hx++) {
            const hidx = (hy * w + hx) * 4;
            if (data[hidx + 3] > 20 && (data[hidx] + data[hidx + 1] + data[hidx + 2]) >= 34) {
                sumHx += hx; cntHx++;
            }
        }
    }
    const headCenterX = cntHx > 0 ? (sumHx / cntHx) : tCx;

    const base = {
        width: w,
        height: h,
        minY,
        maxY,
        midY: +midY.toFixed(2),
        footFromMidY: +footFromMidY.toFixed(2),
        visW: vW,
        visH: vH,
        bodyCenterX: +bodyCenterX.toFixed(2),
        torsoCenterX: +tCx.toFixed(2),
        headCenterX: +headCenterX.toFixed(2),
        footCoreX: +footCoreX.toFixed(2),
        footOriginX: +Math.max(0.12, Math.min(0.88, footCoreX / w)).toFixed(4),
        originX: +Math.max(0.12, Math.min(0.88, bodyCenterX / w)).toFixed(4),
        originY: +Math.max(0.45, Math.min(0.98, (maxY + 1) / h)).toFixed(4)
    };
    if (overrideAnchor) {
        base.footOriginX = +overrideAnchor.ox.toFixed(4);
        base.originX = +overrideAnchor.ox.toFixed(4);
        base.originY = +overrideAnchor.oy.toFixed(4);
        if (overrideAnchor.visH) base.visH = overrideAnchor.visH;
    }
    return base;
}

function rgb555ToRgba(c16) {
    const r5 = (c16 >> 10) & 31, g5 = (c16 >> 5) & 31, b5 = c16 & 31;
    return [(r5 << 3) | (r5 >> 2), (g5 << 3) | (g5 >> 2), (b5 << 3) | (b5 >> 2)];
}

/**
 * 解析天堂 1 原廠 .SPR 精靈幀與 24x24 RLE 區塊（含可選調色盤與 RGB555 透明鍵 32768）
 */
function decodeL1Spr(buf) {
    let pos = 0, hasPalette = false, palette = null;
    let frameCount = buf.readUInt8(pos++);
    if (frameCount === 255) {
        hasPalette = true;
        const palLen = buf.readUInt8(pos++) || 256;
        palette = new Uint16Array(palLen);
        for (let i = 0; i < palLen; i++) { palette[i] = buf.readUInt16LE(pos); pos += 2; }
        frameCount = buf.readUInt8(pos++);
    }
    const frames = [], blockDefs = [];
    for (let i = 0; i < frameCount; i++) {
        const x_offset = buf.readInt16LE(pos); pos += 2;
        const y_offset = buf.readInt16LE(pos); pos += 2;
        const right = buf.readInt16LE(pos); pos += 2;
        const bottom = buf.readInt16LE(pos); pos += 2;
        pos += 4;
        const blockCount = buf.readUInt16LE(pos); pos += 2;
        frames.push({ x_offset, y_offset, width: right - x_offset + 1, height: bottom - y_offset + 1 });
        const defs = [];
        for (let j = 0; j < blockCount; j++) {
            defs.push({ a: buf.readInt8(pos++), b: buf.readInt8(pos++), frameType: buf.readUInt8(pos++), blockID: buf.readUInt16LE(pos) });
            pos += 2;
        }
        blockDefs.push(defs);
    }
    const totalBlocks = buf.readInt32LE(pos); pos += 4;
    const blockOffsets = new Int32Array(totalBlocks);
    for (let i = 0; i < totalBlocks; i++) { blockOffsets[i] = buf.readInt32LE(pos); pos += 4; }
    pos += 4;
    const baseDataPos = pos;
    const blocks = [];
    for (let bi = 0; bi < totalBlocks; bi++) {
        const blk = new Uint16Array(576).fill(32768);
        let p = baseDataPos + blockOffsets[bi];
        const startX = buf.readUInt8(p++), startY = buf.readUInt8(p++);
        p++;
        const lineCount = buf.readUInt8(p++);
        for (let r = 0; r < lineCount; r++) {
            let col = startX;
            const segCount = buf.readUInt8(p++);
            for (let s = 0; s < segCount; s++) {
                col += (buf.readUInt8(p++) >> 1);
                const pxCount = buf.readUInt8(p++);
                for (let k = 0; k < pxCount; k++) {
                    const c16 = hasPalette ? palette[buf.readUInt8(p++)] : buf.readUInt16LE(p);
                    if (!hasPalette) p += 2;
                    if (startY + r < 24 && col < 24) blk[(startY + r) * 24 + col] = c16;
                    col++;
                }
            }
        }
        blocks.push(blk);
    }
    return frames.map((fr, fi) => {
        if (fr.width <= 0 || fr.height <= 0 || blockDefs[fi].length === 0) {
            return { x_offset: fr.x_offset, y_offset: fr.y_offset, width: 1, height: 1, rgba: Buffer.alloc(4), isEmpty: true };
        }
        const w = fr.width, h = fr.height;
        const rgba = Buffer.alloc(w * h * 4);
        let anyPx = false;
        for (const blk of blockDefs[fi]) {
            let a = blk.a; if (a < 0) a -= 1;
            const halfA = Math.trunc(a / 2);
            const baseX = 24 * (blk.b + blk.a - halfA), baseY = 12 * (blk.b - halfA);
            const bData = blocks[blk.blockID];
            if (!bData) continue;
            for (let iy = 0; iy < 24; iy++) {
                const wy = baseY + iy; if (wy < fr.y_offset || wy >= fr.y_offset + h) continue;
                for (let ix = 0; ix < 24; ix++) {
                    const c16 = bData[iy * 24 + ix]; if (c16 === 32768) continue;
                    const wx = baseX + ix; if (wx < fr.x_offset || wx >= fr.x_offset + w) continue;
                    const [r, g, b] = rgb555ToRgba(c16);
                    const di = ((wy - fr.y_offset) * w + (wx - fr.x_offset)) * 4;
                    rgba[di] = r; rgba[di + 1] = g; rgba[di + 2] = b; rgba[di + 3] = 255;
                    anyPx = true;
                }
            }
        }
        return { x_offset: fr.x_offset, y_offset: fr.y_offset, width: w, height: h, rgba, isEmpty: !anyPx };
    });
}

function recolorFlameBodyPixel(r, g, b) {
    const lum = r * 0.299 + g * 0.587 + b * 0.114;
    if (lum >= 165) return [Math.min(255, Math.round(lum * 1.06 + 18)), Math.min(255, Math.round(lum * 1.02 + 12)), Math.min(255, Math.round(lum * 0.90 + 2))];
    if (lum >= 115) return [Math.min(255, Math.round(lum * 1.18 + 14)), Math.min(255, Math.round(lum * 0.96 + 4)), Math.max(0, Math.round(lum * 0.48))];
    if (lum >= 68) return [Math.min(255, Math.round(r * 0.92 + lum * 0.24)), Math.min(255, Math.round(g * 0.78 + lum * 0.14)), Math.min(255, Math.round(b * 0.54))];
    return [Math.min(255, Math.round(r * 0.76)), Math.min(255, Math.round(g * 0.68)), Math.min(255, Math.round(b * 0.56))];
}

function recolorFlameBladePixel(wr, wg, wb) {
    const lum = Math.max(wr, wg, wb);
    return [Math.min(255, Math.round(lum * 0.95 + 10)), Math.min(255, Math.round(lum * 0.98 + 14)), Math.min(255, Math.round(lum * 1.08 + 26))];
}

const l1UnitCache = new Map();
function loadSprUnitCache(sprId) {
    if (l1UnitCache.has(sprId)) return l1UnitCache.get(sprId);
    const cache = new Map();
    for (let sub = 0; sub < 64; sub++) {
        const p = `${L1_SPR_DIR}/${sprId}-${sub}.spr`;
        if (existsSync(p)) cache.set(sub, decodeL1Spr(readFileSync(p)));
    }
    l1UnitCache.set(sprId, cache);
    return cache;
}
const l1BodySprCache = loadSprUnitCache(240);
const l1WpnSprCache = loadSprUnitCache(242);

/**
 * 合成 #240 本體與 #242 光刀疊層（濾除低亮度 #242 加法暈影並以純本體腳底重心校準原點）
 */
function composeDkFrame(bodyFr, wpnFr, flameMode) {
    const useWpn = wpnFr && !wpnFr.isEmpty;
    const minX = useWpn ? Math.min(bodyFr.x_offset, wpnFr.x_offset) : bodyFr.x_offset;
    const minY = useWpn ? Math.min(bodyFr.y_offset, wpnFr.y_offset) : bodyFr.y_offset;
    const maxX = useWpn ? Math.max(bodyFr.x_offset + bodyFr.width, wpnFr.x_offset + wpnFr.width) : (bodyFr.x_offset + bodyFr.width);
    const maxY = useWpn ? Math.max(bodyFr.y_offset + bodyFr.height, wpnFr.y_offset + wpnFr.height) : (bodyFr.y_offset + bodyFr.height);
    const cw = Math.max(1, maxX - minX), ch = Math.max(1, maxY - minY);
    const out = Buffer.alloc(cw * ch * 4);

    let sumBx = 0, cntBx = 0, maxBy = -1e9, minBy = 1e9;
    for (let y = 0; y < bodyFr.height; y++) {
        for (let x = 0; x < bodyFr.width; x++) {
            const si = (y * bodyFr.width + x) * 4;
            if (bodyFr.rgba[si + 3] === 0) continue;
            let r = bodyFr.rgba[si], g = bodyFr.rgba[si + 1], b = bodyFr.rgba[si + 2];
            if (flameMode) [r, g, b] = recolorFlameBodyPixel(r, g, b);
            const di = ((bodyFr.y_offset - minY + y) * cw + (bodyFr.x_offset - minX + x)) * 4;
            out[di] = r; out[di + 1] = g; out[di + 2] = b; out[di + 3] = 255;
            const wy = bodyFr.y_offset + y;
            const wx = bodyFr.x_offset + x;
            sumBx += wx; cntBx++;
            if (wy < minBy) minBy = wy;
            if (wy > maxBy) maxBy = wy;
        }
    }
    if (useWpn) {
        for (let y = 0; y < wpnFr.height; y++) {
            const dx0 = wpnFr.x_offset - minX, dy = wpnFr.y_offset - minY + y;
            for (let x = 0; x < wpnFr.width; x++) {
                const si = (y * wpnFr.width + x) * 4;
                if (wpnFr.rgba[si + 3] === 0) continue;
                let wr = wpnFr.rgba[si], wg = wpnFr.rgba[si + 1], wb = wpnFr.rgba[si + 2];
                if (flameMode) [wr, wg, wb] = recolorFlameBladePixel(wr, wg, wb);
                const lum = Math.max(wr, wg, wb);
                if (lum <= 34) continue;
                const di = (dy * cw + dx0 + x) * 4;
                if (out[di + 3] > 0) {
                    out[di] = Math.min(255, out[di] + Math.round(wr * 0.9));
                    out[di + 1] = Math.min(255, out[di + 1] + Math.round(wg * 0.9));
                    out[di + 2] = Math.min(255, out[di + 2] + Math.round(wb * 0.9));
                    out[di + 3] = 255;
                } else {
                    const normL = (lum - 34) / (255 - 34);
                    const alpha = Math.min(255, Math.round(Math.pow(normL, 1.35) * 255));
                    if (alpha < 10) continue;
                    const sc = 255 / lum;
                    out[di] = Math.min(255, Math.round(wr * sc));
                    out[di + 1] = Math.min(255, Math.round(wg * sc));
                    out[di + 2] = Math.min(255, Math.round(wb * sc));
                    out[di + 3] = alpha;
                }
            }
        }
    }
    const bodyWorldCx = cntBx ? (sumBx / cntBx) : (bodyFr.x_offset + bodyFr.width * 0.5);
    const bodyWorldBot = maxBy > -1e8 ? (maxBy + 1) : (bodyFr.y_offset + bodyFr.height);
    const bodyVisH = maxBy > minBy ? (maxBy - minBy + 1) : bodyFr.height;
    return { minX, minY, cw, ch, out, bodyWorldCx, bodyWorldBot, bodyVisH };
}

function extractDkFrame(sub, frameIdx, sprDir, flameMode, walkMode) {
    const bodyFr = l1BodySprCache.get(sub)?.[frameIdx];
    const wpnFr = l1WpnSprCache.get(sub)?.[frameIdx] || null;
    if (!bodyFr) return null;
    const comp = composeDkFrame(bodyFr, wpnFr, flameMode);
    const idle0 = l1BodySprCache.get(sprDir)?.[0];
    const refComp = idle0 ? composeDkFrame(idle0, null, false) : comp;
    const anchorX = walkMode ? comp.bodyWorldCx : refComp.bodyWorldCx;
    const anchorY = walkMode ? comp.bodyWorldBot : refComp.bodyWorldBot;
    return {
        w: comp.cw,
        h: comp.ch,
        data: comp.out,
        overrideAnchor: {
            ox: (anchorX - comp.minX) / comp.cw,
            oy: (anchorY - comp.minY) / comp.ch,
            visH: Math.max(44, comp.bodyVisH)
        }
    };
}

/**
 * 合成通用原廠 .SPR 單位單幀（支援 attr(8) 發光疊層去黑霧、列直方圖 coreCx 與長槍突刺著地點修正）
 */
function composeSprUnitFrame(bodyFr, glowFr) {
    const useGlow = glowFr && !glowFr.isEmpty;
    const minX = useGlow ? Math.min(bodyFr.x_offset, glowFr.x_offset) : bodyFr.x_offset;
    const minY = useGlow ? Math.min(bodyFr.y_offset, glowFr.y_offset) : bodyFr.y_offset;
    const maxX = useGlow ? Math.max(bodyFr.x_offset + bodyFr.width, glowFr.x_offset + glowFr.width) : (bodyFr.x_offset + bodyFr.width);
    const maxY = useGlow ? Math.max(bodyFr.y_offset + bodyFr.height, glowFr.y_offset + glowFr.height) : (bodyFr.y_offset + bodyFr.height);
    const cw = Math.max(1, maxX - minX), ch = Math.max(1, maxY - minY);
    const out = Buffer.alloc(cw * ch * 4);

    const colCounts = new Map();
    let maxBy = -1e9, minBy = 1e9;
    const pts = [];
    for (let y = 0; y < bodyFr.height; y++) {
        for (let x = 0; x < bodyFr.width; x++) {
            const si = (y * bodyFr.width + x) * 4;
            if (bodyFr.rgba[si + 3] === 0) continue;
            const di = ((bodyFr.y_offset - minY + y) * cw + (bodyFr.x_offset - minX + x)) * 4;
            out[di] = bodyFr.rgba[si];
            out[di + 1] = bodyFr.rgba[si + 1];
            out[di + 2] = bodyFr.rgba[si + 2];
            out[di + 3] = 255;
            const wx = bodyFr.x_offset + x, wy = bodyFr.y_offset + y;
            colCounts.set(wx, (colCounts.get(wx) || 0) + 1);
            pts.push([wx, wy]);
            if (wy < minBy) minBy = wy;
            if (wy > maxBy) maxBy = wy;
        }
    }
    if (useGlow) {
        for (let y = 0; y < glowFr.height; y++) {
            const dx0 = glowFr.x_offset - minX, dy = glowFr.y_offset - minY + y;
            for (let x = 0; x < glowFr.width; x++) {
                const si = (y * glowFr.width + x) * 4;
                if (glowFr.rgba[si + 3] === 0) continue;
                const wr = glowFr.rgba[si], wg = glowFr.rgba[si + 1], wb = glowFr.rgba[si + 2];
                const lum = Math.max(wr, wg, wb);
                if (lum <= 34) continue;
                const di = (dy * cw + dx0 + x) * 4;
                if (out[di + 3] > 0) {
                    out[di] = Math.min(255, out[di] + Math.round(wr * 0.9));
                    out[di + 1] = Math.min(255, out[di + 1] + Math.round(wg * 0.9));
                    out[di + 2] = Math.min(255, out[di + 2] + Math.round(wb * 0.9));
                    out[di + 3] = 255;
                } else {
                    const normL = (lum - 34) / 221;
                    const alpha = Math.min(255, Math.round(Math.pow(normL, 1.35) * 255));
                    if (alpha < 10) continue;
                    const sc = 255 / lum;
                    out[di] = Math.min(255, Math.round(wr * sc));
                    out[di + 1] = Math.min(255, Math.round(wg * sc));
                    out[di + 2] = Math.min(255, Math.round(wb * sc));
                    out[di + 3] = alpha;
                }
            }
        }
    }
    let maxCol = 0;
    for (const c of colCounts.values()) if (c > maxCol) maxCol = c;
    let sumCx = 0, cntCx = 0;
    for (const [wx, c] of colCounts) {
        if (c >= maxCol * 0.45) { sumCx += wx * c; cntCx += c; }
    }
    const coreCx = cntCx > 0 ? (sumCx / cntCx) : (bodyFr.x_offset + bodyFr.width * 0.5);
    let sumSq = 0;
    for (const [wx, c] of colCounts) {
        if (c >= maxCol * 0.35) sumSq += (wx - coreCx) * (wx - coreCx) * c;
    }
    const halfW = Math.max(10, Math.min(28, Math.round(Math.sqrt(sumSq / Math.max(1, cntCx)) * 1.8)));
    let coreBot = -1e9;
    const rowCoreCounts = new Map();
    for (const [wx, wy] of pts) {
        if (Math.abs(wx - coreCx) <= halfW) {
            if (wy > coreBot) coreBot = wy;
            if (Math.abs(wx - coreCx) <= 12) rowCoreCounts.set(wy, (rowCoreCounts.get(wy) || 0) + 1);
        }
    }
    if (coreBot > -1e8) {
        let trimY = coreBot;
        let thinRun = 0;
        for (let y = coreBot; y >= minBy; y--) {
            const c = rowCoreCounts.get(y) || 0;
            if (c <= 5) {
                thinRun++;
                if (c > 0) trimY = y;
            } else {
                if (thinRun >= 6) coreBot = y;
                break;
            }
        }
        if (coreBot > trimY && thinRun >= 6) coreBot = trimY;
    }
    const worldBot = (coreBot > -1e8 ? coreBot : maxBy) + 1;
    const visH = maxBy > minBy ? (maxBy - minBy + 1) : bodyFr.height;
    return { minX, minY, cw, ch, out, coreCx, worldBot, maxBot: maxBy + 1, visH };
}

function addAuthenticSprUnit(items, spec) {
    const bodyMap = loadSprUnitCache(spec.sprId);
    const glowMap = spec.glowId ? loadSprUnitCache(spec.glowId) : null;
    const idleAct = spec.acts.find((a) => a.tag === 'idle');
    const idleBase = spec.idleBase != null ? spec.idleBase : (idleAct ? idleAct.base : null);
    for (let dir8 = 0; dir8 < 8; dir8++) {
        const sprDir = dir8;
        const idle0 = idleBase != null ? bodyMap.get(idleBase + sprDir)?.[0] : null;
        const refComp = (idle0 && !idle0.isEmpty) ? composeSprUnitFrame(idle0, null) : null;
        for (const act of spec.acts) {
            const sub = act.base + sprDir;
            const list = bodyMap.get(sub);
            if (!list) continue;
            const indices = act.indices || Array.from({ length: act.count }, (_, i) => i);
            indices.forEach((rawFi, outIdx) => {
                const bodyFr = list[rawFi];
                if (!bodyFr || bodyFr.isEmpty) return;
                const glowFr = glowMap ? (glowMap.get(sub)?.[rawFi] || null) : null;
                const comp = composeSprUnitFrame(bodyFr, glowFr);
                const useSelf = !!act.walkMode;
                const ax = (useSelf || !refComp) ? comp.coreCx : refComp.coreCx;
                const ay = (useSelf || !refComp)
                    ? (spec.useMaxBot ? comp.maxBot : comp.worldBot)
                    : (spec.useMaxBot ? refComp.maxBot : refComp.worldBot);
                items.push(makeItem(`${spec.prefix}_d${dir8}_${act.tag}_${outIdx}`, {
                    w: comp.cw,
                    h: comp.ch,
                    data: comp.out,
                    overrideAnchor: {
                        ox: (ax - comp.minX) / comp.cw,
                        oy: (ay - comp.minY) / comp.ch,
                        visH: Math.max(36, comp.visH)
                    }
                }));
            });
        }
    }
}

function loadPngFrame(relPath) {
    if (!existsSync(relPath)) return null;
    const img = decodePng(readFileSync(relPath));
    return { w: img.w, h: img.h, data: img.data, overrideAnchor: null };
}

function loadPngFrameScaled(relPath, scale) {
    if (!existsSync(relPath)) return null;
    const img = decodePng(readFileSync(relPath));
    const nw = Math.max(1, Math.round(img.w * scale));
    const nh = Math.max(1, Math.round(img.h * scale));
    const out = Buffer.alloc(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
        const sy = Math.min(img.h - 1, Math.floor((y + 0.5) / scale));
        for (let x = 0; x < nw; x++) {
            const sx = Math.min(img.w - 1, Math.floor((x + 0.5) / scale));
            const si = (sy * img.w + sx) * 4;
            const di = (y * nw + x) * 4;
            out[di] = img.data[si];
            out[di + 1] = img.data[si + 1];
            out[di + 2] = img.data[si + 2];
            out[di + 3] = img.data[si + 3];
        }
    }
    return { w: nw, h: nh, data: out, overrideAnchor: null };
}

function makeItem(key, src) {
    const { w, h, data, overrideAnchor } = src;
    const metrics = computeTextureMetrics(w, h, data, overrideAnchor);
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] > 0) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
    }
    if (maxX < minX || maxY < minY) {
        minX = 0; minY = 0; maxX = 0; maxY = 0;
    }
    const tw = maxX - minX + 1;
    const th = maxY - minY + 1;
    const crop = Buffer.alloc(tw * th * 4);
    for (let cy = 0; cy < th; cy++) {
        const sOff = ((minY + cy) * w + minX) * 4;
        data.copy(crop, cy * tw * 4, sOff, sOff + tw * 4);
    }
    return {
        key,
        sourceW: w,
        sourceH: h,
        trimX: minX,
        trimY: minY,
        trimW: tw,
        trimH: th,
        crop,
        metrics
    };
}

function packBundle(name, items, outPngPath, outJsonPath) {
    const MAX_W = 2048;
    const MAX_H = 2048;
    const PAD = 1;
    // 依面積／長邊降冪排序 + Skyline Bottom-Left Packing（免裁減幀即可大幅縮小圖集高度）
    const sorted = [...items].sort((a, b) => (b.trimH - a.trimH) || (b.trimW - a.trimW));

    const skyline = [{ x: PAD, y: PAD, w: MAX_W - PAD * 2 }];
    let totalH = 0, usedW = 0;

    for (const it of sorted) {
        const iw = it.trimW + PAD;
        const ih = it.trimH + PAD;
        let bestIdx = -1, bestY = Infinity, bestX = Infinity;

        for (let i = 0; i < skyline.length; i++) {
            const x = skyline[i].x;
            if (x + iw > MAX_W) continue;
            let maxY = skyline[i].y;
            let widthLeft = iw;
            let j = i;
            let fits = true;
            while (widthLeft > 0) {
                if (j >= skyline.length) { fits = false; break; }
                if (skyline[j].y > maxY) maxY = skyline[j].y;
                if (maxY + ih > MAX_H) { fits = false; break; }
                widthLeft -= skyline[j].w;
                j++;
            }
            if (!fits) continue;
            if (maxY < bestY || (maxY === bestY && x < bestX)) {
                bestY = maxY;
                bestX = x;
                bestIdx = i;
            }
        }
        if (bestIdx < 0) {
            throw new Error(`Bundle ${name} exceeds ${MAX_W}x${MAX_H}! items=${items.length}`);
        }

        it.atlasX = bestX;
        it.atlasY = bestY;
        if (bestX + iw > usedW) usedW = bestX + iw;
        if (bestY + ih > totalH) totalH = bestY + ih;

        // 更新 Skyline 輪廓並合併相鄰同高線段
        const newNode = { x: bestX, y: bestY + ih, w: iw };
        skyline.splice(bestIdx, 0, newNode);
        for (let i = bestIdx + 1; i < skyline.length; i++) {
            const prev = skyline[i - 1];
            const prevEnd = prev.x + prev.w;
            if (skyline[i].x < prevEnd) {
                const shrink = prevEnd - skyline[i].x;
                if (skyline[i].w <= shrink) {
                    skyline.splice(i, 1);
                    i--;
                } else {
                    skyline[i].x += shrink;
                    skyline[i].w -= shrink;
                    break;
                }
            } else {
                break;
            }
        }
        for (let i = 0; i < skyline.length - 1; i++) {
            if (skyline[i].y === skyline[i + 1].y) {
                skyline[i].w += skyline[i + 1].w;
                skyline.splice(i + 1, 1);
                i--;
            }
        }
    }
    const totalW = Math.min(MAX_W, Math.max(64, usedW));

    const atlasBuf = Buffer.alloc(totalW * totalH * 4);
    const frames = {};
    const metrics = {};
    for (const it of sorted) {
        for (let cy = 0; cy < it.trimH; cy++) {
            const dstOff = ((it.atlasY + cy) * totalW + it.atlasX) * 4;
            it.crop.copy(atlasBuf, dstOff, cy * it.trimW * 4, (cy + 1) * it.trimW * 4);
        }
        frames[it.key] = {
            frame: { x: it.atlasX, y: it.atlasY, w: it.trimW, h: it.trimH },
            rotated: false,
            trimmed: true,
            spriteSourceSize: { x: it.trimX, y: it.trimY, w: it.trimW, h: it.trimH },
            sourceSize: { w: it.sourceW, h: it.sourceH }
        };
        metrics[it.key] = it.metrics;
    }

    const pngBuf = encodePng(totalW, totalH, atlasBuf);
    const jsonObj = {
        frames,
        meta: {
            app: 'build-rpg-bundle.mjs',
            version: '1.7.0',
            image: outPngPath.split('/').pop(),
            format: 'RGBA8888',
            size: { w: totalW, h: totalH },
            scale: '1',
            metrics
        }
    };
    const jsonStr = JSON.stringify(jsonObj);
    writeFileSync(outPngPath, pngBuf);
    writeFileSync(outJsonPath, jsonStr);
    console.log(`[bundle] ${name}: ${items.length} frames -> ${totalW}x${totalH} (${(pngBuf.length / 1024).toFixed(1)} KB png, ${(jsonStr.length / 1024).toFixed(1)} KB json)`);
    return { pngBuf, jsonStr, totalW, totalH, count: items.length };
}

function addAuthenticDkMorph(items, prefix, flameMode) {
    const acts = [
        { base: 0,  tag: 'idle', count: 6, walkMode: false },
        { base: 8,  tag: 'walk', count: 4, walkMode: true },
        { base: 16, tag: 'atk',  count: 6, walkMode: false },
        { base: 32, tag: 'sk',   count: 7, walkMode: false },
        { base: 48, tag: 'hurt', count: 2, walkMode: false }
    ];
    for (let dir8 = 0; dir8 < 8; dir8++) {
        const sprDir = dir8; // 已驗證：sprDir === dir8 (0=NW, 1=N, 2=NE, 3=E, 4=SE, 5=S, 6=SW, 7=W)
        for (const act of acts) {
            for (let f = 0; f < act.count; f++) {
                const fr = extractDkFrame(act.base + sprDir, f, sprDir, flameMode, act.walkMode);
                if (!fr) continue;
                items.push(makeItem(`${prefix}_d${dir8}_${act.tag}_${f}`, fr));
            }
        }
    }
}

const ANIM_DIR_SFX8 = ['2', 'F', '', 'd3', 'd4', 'd5', 'd6', 'd7'];
const animCtx = {};
vm.runInNewContext(readFileSync('js/anim-manifest.js', 'utf8'), animCtx);
const ANIM_MANIFEST_DATA = animCtx.ANIM_MANIFEST || {};
function addClassSet(items, avName, wkName, includeSkills = true, opts = {}) {
    const manifest = ANIM_MANIFEST_DATA;
    const skillCap = opts.skillCap != null ? opts.skillCap : 10;
    const skipUnarmed = !!opts.skipUnarmed;
    for (let d = 0; d < 8; d++) {
        const folder = `${avName}${ANIM_DIR_SFX8[d]}`;
        const base = `assets/classanim/${folder}/`;
        const pIdle = loadPngFrame(`${base}${wkName}_idle_0.png`);
        if (pIdle) items.push(makeItem(`cls_${avName}_${wkName}_idle_${d}`, pIdle));
        if (!skipUnarmed && wkName !== 'unarmed') {
            const uIdle = loadPngFrame(`${base}unarmed_idle_0.png`);
            if (uIdle) items.push(makeItem(`cls_${avName}_unarmed_idle_${d}`, uIdle));
        }
        for (let f = 0; f < 4; f++) {
            const pWalk = loadPngFrame(`${base}${wkName}_walk_${f}.png`);
            if (pWalk) items.push(makeItem(`cls_${avName}_${wkName}_walk_${d}_${f}`, pWalk));
            const pAtk = loadPngFrame(`${base}${wkName}_attack_${f}.png`);
            if (pAtk) items.push(makeItem(`cls_${avName}_${wkName}_atk_${d}_${f}`, pAtk));
        }
        const pHurt = loadPngFrame(`${base}${wkName}_hurt_0.png`);
        if (pHurt) items.push(makeItem(`cls_${avName}_${wkName}_hurt_${d}`, pHurt));
        if (includeSkills) {
            const ent = manifest[`assets/classanim/${folder}`];
            const skCnt = Math.min(skillCap, (ent && ent.skill_) || 6);
            for (let s = 0; s < skCnt; s++) {
                const pSk = loadPngFrame(`${base}skill_${s}.png`);
                if (pSk) items.push(makeItem(`cls_sk_${avName}_${d}_${s}`, pSk));
            }
        }
    }
}

function add8DirAnimMob(items, folder, spec, opts = {}) {
    const base = `assets/anim/${folder}/`;
    const idleCnt = opts.idleCnt != null ? opts.idleCnt : (spec.idle || 3);
    const atkCnt = opts.atkCnt != null ? opts.atkCnt : (spec.atk || 4);
    const skillCnt = opts.skillCnt != null ? opts.skillCnt : (spec.skill || 0);
    const deathCnt = opts.deathCnt != null ? opts.deathCnt : Math.min(6, spec.death || 4);
    const walkIndices = Array.isArray(opts.walkIndices) ? opts.walkIndices : Array.from({ length: spec.walk || 4 }, (_, i) => i);
    for (let d = 0; d < 8; d++) {
        const sub = `${base}d${d}/`;
        for (let i = 0; i < idleCnt; i++) {
            const f = loadPngFrame(`${sub}idle_${i}.png`);
            if (f) items.push(makeItem(`a8_${folder}_d${d}_idle_${i}`, f));
        }
        walkIndices.forEach((rawW, outW) => {
            const f = loadPngFrame(`${sub}walk_${rawW}.png`);
            if (f) items.push(makeItem(`a8_${folder}_d${d}_walk_${outW}`, f));
        });
        for (let a = 0; a < atkCnt; a++) {
            const f = loadPngFrame(`${sub}attack_${a}.png`);
            if (f) items.push(makeItem(`a8_${folder}_d${d}_atk_${a}`, f));
        }
        if (skillCnt > 0) {
            for (let s = 0; s < skillCnt; s++) {
                const f = loadPngFrame(`${sub}skill_${s}.png`);
                if (f) items.push(makeItem(`a8_${folder}_d${d}_sk_${s}`, f));
            }
        }
        const fh = loadPngFrame(`${sub}hurt_0.png`);
        if (fh) items.push(makeItem(`a8_${folder}_d${d}_hurt_0`, fh));
        for (let k = 0; k < deathCnt; k++) {
            const fd = loadPngFrame(`${sub}death_${k}.png`);
            if (fd) items.push(makeItem(`a8_${folder}_d${d}_death_${k}`, fd));
        }
    }
}

function addSpellFx(items) {
    for (let fl = 0; fl < 4; fl++) { const f = loadPngFrame(`assets/fx/光箭/167-0_${fl}.png`); if (f) items.push(makeItem(`fx_lightarrow_${fl}`, f)); }
    for (let ff = 0; ff < 5; ff++) { const f = loadPngFrame(`assets/fx/燃燒的火球/171-0_${ff}.png`); if (f) items.push(makeItem(`fx_fireball_${ff}`, f)); }
    for (let fh = 0; fh < 6; fh++) { const f = loadPngFrame(`assets/fx/燃燒的火球/1669-1_${fh}.png`); if (f) items.push(makeItem(`fx_fireball_hit_${fh}`, f)); }
    for (let fhe = 0; fhe < 11; fhe++) { const f = loadPngFrame(`assets/fx/初級治癒術/744-0_${fhe * 2}.png`); if (f) items.push(makeItem(`fx_heal_${fhe}`, f)); }
    for (let fp = 0; fp < 11; fp++) { const f = loadPngFrame(`assets/fx/精準目標/1765-0_${fp * 3}.png`); if (f) items.push(makeItem(`fx_precise_${fp}`, f)); }
    for (let ft = 0; ft < 7; ft++) { const f = loadPngFrame(`assets/fx/傳送術/169-0_${ft}.png`); if (f) items.push(makeItem(`fx_teleport_${ft}`, f)); }
    for (let ar = 0; ar < 8; ar++) { const f = loadPngFrame(`assets/fx/箭矢/arrow_d${ar}.png`); if (f) items.push(makeItem(`fx_arrow_${ar}`, f)); }
    [0, 1, 2, 3, 5, 7].forEach((raw, idx) => { const f = loadPngFrame(`assets/fx/地獄之牙/1801-0_${raw}.png`); if (f) items.push(makeItem(`fx_hell_fang_${idx}`, f)); });
    for (let ca = 0; ca < 7; ca++) { const f = loadPngFrameScaled(`assets/fx/呼喚盟友/2281-0_${ca}.png`, 0.45); if (f) items.push(makeItem(`fx_call_ally_${ca}`, f)); }
    for (let sb = 0; sb < 5; sb++) { const f = loadPngFrame(`assets/fx/保護罩/221-0_${sb}.png`); if (f) items.push(makeItem(`fx_shield_buff_${sb}`, f)); }
    for (let hs = 0; hs < 6; hs++) { const f = loadPngFrame(`assets/fx/加速術/755-0_${hs}.png`); if (f) items.push(makeItem(`fx_haste_${hs}`, f)); }
    [0, 1, 2, 4, 6, 8].forEach((raw, idx) => { const f = loadPngFrame(`assets/fx/地裂術/129-1_${raw}.png`); if (f) items.push(makeItem(`fx_earthquake_${idx}`, f)); });
    [0, 1, 3, 5].forEach((raw, idx) => { const f = loadPngFrame(`assets/fx/衝擊之暈/4434-0_${raw}.png`); if (f) items.push(makeItem(`fx_stun_${idx}`, f)); });
    [0, 2, 4, 6, 8].forEach((raw, idx) => { const f = loadPngFrameScaled(`assets/fx/烈炎術/1811-0_${raw}.png`, 0.45); if (f) items.push(makeItem(`fx_blaze_${idx}`, f)); });
}

mkdirSync('rpg', { recursive: true });

const SPR_UNIT_SPECS = {
    '石頭高崙': {
        prefix: 'golem8', sprId: 49, useMaxBot: false, bundle: 'boot',
        role: 'mob',
        acts: [
            { base: 32, tag: 'idle', count: 2, walkMode: false },
            { base: 0,  tag: 'walk', count: 4, walkMode: true },
            { base: 8,  tag: 'atk',  indices: [0, 1, 2, 3, 5, 7], walkMode: false },
            { base: 16, tag: 'hurt', count: 1, walkMode: false },
            { base: 24, tag: 'death', count: 4, walkMode: false }
        ],
        runtimeSpec: { prefix: 'golem8', idle: 2, walk: 4, atk: 6, sk: 6, skTag: 'atk', hurt: 1, death: 4 }
    },
    '夏洛伯': {
        prefix: 'shelob8', sprId: 95, useMaxBot: true, bundle: 'boot',
        role: 'mob',
        acts: [
            { base: 32, tag: 'idle', count: 2, walkMode: false },
            { base: 0,  tag: 'walk', count: 4, walkMode: true },
            { base: 8,  tag: 'atk',  count: 4, walkMode: false },
            { base: 16, tag: 'hurt', count: 1, walkMode: false },
            { base: 24, tag: 'death', count: 4, walkMode: false }
        ],
        runtimeSpec: { prefix: 'shelob8', idle: 2, walk: 4, atk: 4, sk: 4, skTag: 'atk', hurt: 1, death: 4 }
    },
    '骷髏弓箭手': {
        prefix: 'skelarch8', sprId: 1096, useMaxBot: false, bundle: 'boot',
        role: 'both',
        acts: [
            { base: 8,  tag: 'idle', indices: [0, 4], walkMode: false },
            { base: 0,  tag: 'walk', count: 4, walkMode: true },
            { base: 24, tag: 'atk',  indices: [0, 1, 3, 5], walkMode: false },
            { base: 16, tag: 'sk',   count: 4, walkMode: false },
            { base: 32, tag: 'hurt', count: 1, walkMode: false },
            { base: 40, tag: 'death', indices: [0, 2, 4, 6], walkMode: false }
        ],
        runtimeSpec: { prefix: 'skelarch8', idle: 2, walk: 4, atk: 4, sk: 4, skTag: 'sk', hurt: 1, death: 4 }
    },
    '巴風特': {
        prefix: 'bapho8', sprId: 53, useMaxBot: false, bundle: 'extra',
        role: 'morph',
        acts: [
            { base: 8,  tag: 'idle', count: 2, walkMode: false },
            { base: 40, tag: 'walk', count: 4, walkMode: true },
            { base: 0,  tag: 'atk',  count: 5, walkMode: false },
            { base: 48, tag: 'sk',   indices: [0, 1, 2, 4, 5], walkMode: false },
            { base: 16, tag: 'hurt', count: 1, walkMode: false }
        ],
        runtimeSpec: { prefix: 'bapho8', idle: 2, walk: 4, atk: 5, sk: 5, skTag: 'sk', hurt: 1, death: 5, deathBundle: 'zoneTi2f' }
    },
    '思克巴': {
        prefix: 'succ8', sprId: 1112, glowId: 1114, useMaxBot: false, bundle: 'extra',
        role: 'morph',
        acts: [
            { base: 8,  tag: 'idle', indices: [0, 4], walkMode: false },
            { base: 0,  tag: 'walk', indices: [0, 2, 4, 6], walkMode: true },
            { base: 16, tag: 'atk',  count: 5, walkMode: false },
            { base: 24, tag: 'sk',   indices: [0, 2, 4, 5, 7], walkMode: false },
            { base: 32, tag: 'hurt', count: 1, walkMode: false }
        ],
        runtimeSpec: { prefix: 'succ8', idle: 2, walk: 4, atk: 5, sk: 5, skTag: 'sk', hurt: 1, death: 0 }
    },
    '黑騎士': {
        prefix: 'darkk8', sprId: 110, useMaxBot: false, bundle: 'extra',
        role: 'morph',
        acts: [
            { base: 8,  tag: 'idle', indices: [0, 2], walkMode: false },
            { base: 40, tag: 'walk', count: 4, walkMode: true },
            { base: 0,  tag: 'atk',  count: 5, walkMode: false },
            { base: 32, tag: 'sk',   count: 4, walkMode: false },
            { base: 16, tag: 'hurt', count: 1, walkMode: false }
        ],
        runtimeSpec: { prefix: 'darkk8', idle: 2, walk: 4, atk: 5, sk: 4, skTag: 'sk', hurt: 1, death: 5, deathBundle: 'zoneBoss' }
    },
    '黑長者': {
        prefix: 'blackelder8', sprId: 183, glowId: 184, useMaxBot: false, bundle: 'zoneBoss',
        role: 'both',
        acts: [
            { base: 0,  tag: 'idle', count: 3, walkMode: false },
            { base: 8,  tag: 'walk', count: 4, walkMode: true },
            { base: 16, tag: 'atk',  count: 6, walkMode: false },
            { base: 24, tag: 'sk',   count: 5, walkMode: false }
        ],
        runtimeSpec: { prefix: 'blackelder8', idle: 3, walk: 4, atk: 6, sk: 5, skTag: 'sk', hurt: 0, death: 7, deathSharedDir: true, deathBundle: 'zoneBoss' }
    },
    '長老': {
        prefix: 'elder8', sprId: 32, useMaxBot: false, bundle: 'zoneBoss',
        role: 'mob',
        acts: [
            { base: 24, tag: 'idle', indices: [0, 2], walkMode: false },
            { base: 0,  tag: 'walk', count: 4, walkMode: true },
            { base: 32, tag: 'atk',  count: 4, walkMode: false },
            { base: 8,  tag: 'sk',   count: 5, walkMode: false },
            { base: 16, tag: 'death', indices: [0, 2, 4, 5], walkMode: false }
        ],
        runtimeSpec: { prefix: 'elder8', idle: 2, walk: 4, atk: 4, sk: 5, skTag: 'sk', hurt: 0, death: 4 }
    },
    '克特': {
        prefix: 'kurt8', sprId: 111, useMaxBot: false, bundle: 'zoneBoss',
        role: 'mob',
        acts: [
            { base: 8,  tag: 'idle', indices: [0, 2], walkMode: false },
            { base: 40, tag: 'walk', count: 4, walkMode: true },
            { base: 32, tag: 'atk',  count: 4, walkMode: false },
            { base: 0,  tag: 'sk',   count: 6, walkMode: false },
            { base: 16, tag: 'hurt', count: 1, walkMode: false },
            { base: 24, tag: 'death', indices: [0, 1, 2, 4], walkMode: false }
        ],
        runtimeSpec: { prefix: 'kurt8', idle: 2, walk: 4, atk: 4, sk: 6, skTag: 'sk', hurt: 1, death: 4 }
    },
    '骷髏斧手': {
        prefix: 'skelaxe8', sprId: 1104, useMaxBot: false, bundle: 'zoneTi2f',
        role: 'mob',
        acts: [
            { base: 8,  tag: 'idle', indices: [0, 4], walkMode: false },
            { base: 0,  tag: 'walk', count: 4, walkMode: true },
            { base: 16, tag: 'atk',  count: 5, walkMode: false },
            { base: 32, tag: 'hurt', count: 1, walkMode: false },
            { base: 40, tag: 'death', indices: [0, 2, 4, 6], walkMode: false }
        ],
        runtimeSpec: { prefix: 'skelaxe8', idle: 2, walk: 4, atk: 5, sk: 5, skTag: 'atk', hurt: 1, death: 4 }
    },
    '骷髏槍兵': {
        prefix: 'skelspear8', sprId: 1106, useMaxBot: false, bundle: 'zoneTi2f',
        role: 'mob',
        acts: [
            { base: 8,  tag: 'idle', indices: [0, 4], walkMode: false },
            { base: 0,  tag: 'walk', count: 4, walkMode: true },
            { base: 16, tag: 'atk',  indices: [0, 1, 2, 4, 5], walkMode: false },
            { base: 32, tag: 'hurt', count: 1, walkMode: false },
            { base: 40, tag: 'death', indices: [0, 2, 4, 6], walkMode: false }
        ],
        runtimeSpec: { prefix: 'skelspear8', idle: 2, walk: 4, atk: 5, sk: 5, skTag: 'atk', hurt: 1, death: 4 }
    },
    '史巴托': {
        prefix: 'spartoi8', sprId: 145, useMaxBot: false, bundle: 'zoneTi2f',
        role: 'mob',
        acts: [
            { base: 8,  tag: 'idle', count: 3, walkMode: false },
            { base: 40, tag: 'walk', count: 4, walkMode: true },
            { base: 0,  tag: 'atk',  count: 4, walkMode: false },
            { base: 16, tag: 'hurt', count: 1, walkMode: false },
            { base: 24, tag: 'death', indices: [0, 2, 4, 5], walkMode: false }
        ],
        runtimeSpec: { prefix: 'spartoi8', idle: 3, walk: 4, atk: 4, sk: 4, skTag: 'atk', hurt: 1, death: 4 }
    },
    '人形殭屍': {
        prefix: 'zombie8', sprId: 52, useMaxBot: false, bundle: 'zoneTi2f',
        role: 'mob',
        acts: [
            { base: 32, tag: 'idle', indices: [0, 2], walkMode: false },
            { base: 0,  tag: 'walk', count: 6, walkMode: true },
            { base: 8,  tag: 'atk',  count: 4, walkMode: false },
            { base: 16, tag: 'hurt', count: 1, walkMode: false },
            { base: 24, tag: 'death', count: 4, walkMode: false }
        ],
        runtimeSpec: { prefix: 'zombie8', idle: 2, walk: 6, atk: 4, sk: 4, skTag: 'atk', hurt: 1, death: 4 }
    }
};

// 1. 首屏核心包（<= 2048x2048）
const bootItems = [];
addAuthenticDkMorph(bootItems, 'dk8', false);
addClassSet(bootItems, '王子', 'sword1', true);
add8DirAnimMob(bootItems, '甘地妖魔', { walk: 4, idle: 6, atk: 4, skill: 0, hurt: 2, death: 6 }, { idleCnt: 3, deathCnt: 4 });
add8DirAnimMob(bootItems, '妖魔巡守', { walk: 4, idle: 6, atk: 4, skill: 0, hurt: 2, death: 6 }, { idleCnt: 3, deathCnt: 4 });
addSpellFx(bootItems);

// 2. 背景擴充包（<= 2048x2048）：進場 50ms 後一次背景預載，切變身／切地監 1F 0ms 無延遲
const extraItems = [];
addAuthenticDkMorph(extraItems, 'fdk8', true);
addClassSet(extraItems, '真夏納男騎士', 'sword1', true);
add8DirAnimMob(extraItems, '骷髏召喚物', { walk: 4, idle: 3, atk: 4, skill: 4, hurt: 1, death: 6 }, { idleCnt: 2, deathCnt: 4 });
add8DirAnimMob(extraItems, '食人妖精', { walk: 4, idle: 6, atk: 5, skill: 8, hurt: 2, death: 5 }, { idleCnt: 2, skillCnt: 4, deathCnt: 0 });

// 3. 區域懶載入圖集：說話之島地監 2F（<= 2048x2048）：#1104 骷髏斧手、#1106 骷髏槍兵、#145 史巴托、#52 人形殭屍、#53 巴風特 8 向死亡、大地崩裂 FX
const zoneTi2fItems = [];
const zoneBossItems = [];
for (const spec of Object.values(SPR_UNIT_SPECS)) {
    const target = spec.bundle === 'boot' ? bootItems : (spec.bundle === 'zoneTi2f' ? zoneTi2fItems : (spec.bundle === 'zoneBoss' ? zoneBossItems : extraItems));
    addAuthenticSprUnit(target, spec);
}
addAuthenticSprUnit(zoneTi2fItems, {
    prefix: 'bapho8', sprId: 53, idleBase: 8, useMaxBot: false,
    acts: [{ base: 24, tag: 'death', count: 5, walkMode: false }]
});
for (let qb = 0; qb < 9; qb++) {
    const f = loadPngFrame(`assets/fx/大地崩裂/dk_${qb}.png`);
    if (f) zoneTi2fItems.push(makeItem(`fx_quake_burst_${qb}`, f));
}

// 4. 夥伴協戰懶載入圖集（<= 2048x2048）：3 位代表性職業傭兵 + 4 隻經典寵物／召喚獸全 8 向
const companionsItems = [];
addClassSet(companionsItems, '男騎士', 'sword1', true, { skillCap: 4, skipUnarmed: true });
addClassSet(companionsItems, '女妖精', 'bow', true, { skillCap: 4, skipUnarmed: true });
addClassSet(companionsItems, '女法師', 'wand', true, { skillCap: 4, skipUnarmed: true });
add8DirAnimMob(companionsItems, '杜賓狗', { walk: 4, idle: 10, atk: 6, skill: 0, hurt: 2, death: 6 }, { idleCnt: 2, atkCnt: 4, deathCnt: 4, walkIndices: [0, 2, 4, 6] });
add8DirAnimMob(companionsItems, '狼', { walk: 4, idle: 6, atk: 8, skill: 8, hurt: 2, death: 4 }, { idleCnt: 2, atkCnt: 4, skillCnt: 0, deathCnt: 4, walkIndices: [0, 2, 4, 6] });
add8DirAnimMob(companionsItems, '熊', { walk: 4, idle: 5, atk: 11, skill: 6, hurt: 3, death: 9 }, { idleCnt: 2, atkCnt: 4, skillCnt: 0, deathCnt: 4, walkIndices: [0, 2, 4, 6] });
add8DirAnimMob(companionsItems, '魔熊', { walk: 4, idle: 16, atk: 6, skill: 8, hurt: 2, death: 14 }, { idleCnt: 2, atkCnt: 4, skillCnt: 0, deathCnt: 4 });

// 5. v1.7.0 BOSS 討伐殿堂懶載入圖集（<= 2048x2048）：黑長者 8 向 + 單向共享倒地、死騎/黑騎士 8 向倒地、殿堂專屬 FX
{
    const beBodyMap = loadSprUnitCache(183);
    const beGlowMap = loadSprUnitCache(184);
    const deathBodyList = beBodyMap.get(32) || [];
    const deathGlowList = beGlowMap.get(32) || [];
    for (let f = 0; f < deathBodyList.length; f++) {
        const bf = deathBodyList[f];
        if (!bf || bf.isEmpty) continue;
        const comp = composeSprUnitFrame(bf, deathGlowList[f] || null);
        zoneBossItems.push(makeItem(`blackelder8_death_${f}`, {
            w: comp.cw,
            h: comp.ch,
            data: comp.out,
            overrideAnchor: {
                ox: (comp.coreCx - comp.minX) / comp.cw,
                oy: (comp.worldBot - comp.minY) / comp.ch,
                visH: Math.max(36, comp.visH)
            }
        }));
    }
    // 死亡騎士王 #240+#242 8 向倒地（抽 5 幀對齊原版倒地節奏）
    for (let d = 0; d < 8; d++) {
        [0, 1, 2, 4, 6].forEach((rawIdx, outIdx) => {
            const fr = extractDkFrame(56 + d, rawIdx, d, false, false);
            if (fr) zoneBossItems.push(makeItem(`dk8_d${d}_death_${outIdx}`, fr));
        });
    }
    // 黑騎士護衛 #110 8 向倒地（抽 5 幀）
    addAuthenticSprUnit(zoneBossItems, {
        prefix: 'darkk8', sprId: 110, idleBase: 8, useMaxBot: false,
        acts: [{ base: 24, tag: 'death', indices: [0, 1, 3, 4, 5], walkMode: false }]
    });
    // 殿堂法術 FX：極道落雷 / 雷霆風暴 / 熾焰地裂術 / 龍捲風
    for (let ls = 0; ls < 6; ls++) {
        const f = loadPngFrameScaled(`assets/fx/極道落雷/10-0_${ls}.png`, 0.55);
        if (f) zoneBossItems.push(makeItem(`fx_lightning_strike_${ls}`, f));
    }
    [0, 2, 4, 6, 8, 10, 12].forEach((raw, idx) => {
        const f = loadPngFrameScaled(`assets/fx/雷霆風暴/3924-0_${raw}.png`, 0.48);
        if (f) zoneBossItems.push(makeItem(`fx_thunder_storm_${idx}`, f));
    });
    for (let fq = 0; fq < 8; fq++) {
        const f = loadPngFrame(`assets/fx/熾焰地裂術/1783-0_${fq}.png`);
        if (f) zoneBossItems.push(makeItem(`fx_flame_quake_${fq}`, f));
    }
    [0, 2, 4, 6, 8, 10, 12, 15].forEach((raw, idx) => {
        const f = loadPngFrameScaled(`assets/fx/龍捲風/758-0_${raw}.png`, 0.65);
        if (f) zoneBossItems.push(makeItem(`fx_tornado_${idx}`, f));
    });
    // 克特半血「審判落雷」
    [0, 2, 3, 5, 6, 8, 9, 11].forEach((raw, idx) => {
        const f = loadPngFrameScaled(`assets/fx/審判落雷/jl_${raw}.png`, 0.6);
        if (f) zoneBossItems.push(makeItem(`fx_judgment_${idx}`, f));
    });
}

const bootRes = packBundle('boot', bootItems, 'rpg/rpg-boot-bundle.png', 'rpg/rpg-boot-bundle.json');
const extraRes = packBundle('extra', extraItems, 'rpg/rpg-extra-bundle.png', 'rpg/rpg-extra-bundle.json');
const zoneTi2fRes = packBundle('zoneTi2f', zoneTi2fItems, 'rpg/rpg-zone-ti2f-bundle.png', 'rpg/rpg-zone-ti2f-bundle.json');
const companionsRes = packBundle('companions', companionsItems, 'rpg/rpg-companions-bundle.png', 'rpg/rpg-companions-bundle.json');
const zoneBossRes = packBundle('zoneBoss', zoneBossItems, 'rpg/rpg-zone-boss-bundle.png', 'rpg/rpg-zone-boss-bundle.json');

const exportedSprUnits = {};
for (const [k, v] of Object.entries(SPR_UNIT_SPECS)) {
    exportedSprUnits[k] = { ...v.runtimeSpec, bundle: v.bundle };
}

const sha10 = (buf) => createHash('sha1').update(buf).digest('hex').slice(0, 10);
const arenaBackdropDefs = {
    blackelder: 'rpg/arenas/arena_blackelder.jpg',
    baphomet: 'rpg/arenas/arena_baphomet.jpg',
    dk: 'rpg/arenas/arena_dk.jpg',
    kurt: 'rpg/arenas/arena_kurt.jpg'
};
const arenaBackdrops = {};
for (const [k, fPath] of Object.entries(arenaBackdropDefs)) {
    if (existsSync(fPath)) arenaBackdrops[k] = `${fPath}?v=${sha10(readFileSync(fPath))}`;
}
const arenaBackdropLines = Object.keys(arenaBackdrops).length > 0
    ? `\n        arenaBackdrops: ${JSON.stringify(arenaBackdrops)},`
    : '';
const manifestJs = `/**
 * rpg/rpg-bundle-manifest.js — 自動產生之預烘焙多圖集與原廠天堂 8 向精靈常數（勿手改）
 */
(function (root) {
    'use strict';
    root.MOD_RPG_BUNDLES = {
        bootPng: 'rpg/rpg-boot-bundle.png?v=${sha10(bootRes.pngBuf)}',
        bootJson: 'rpg/rpg-boot-bundle.json?v=${sha10(Buffer.from(bootRes.jsonStr))}',
        extraPng: 'rpg/rpg-extra-bundle.png?v=${sha10(extraRes.pngBuf)}',
        extraJson: 'rpg/rpg-extra-bundle.json?v=${sha10(Buffer.from(extraRes.jsonStr))}',
        zoneTi2fPng: 'rpg/rpg-zone-ti2f-bundle.png?v=${sha10(zoneTi2fRes.pngBuf)}',
        zoneTi2fJson: 'rpg/rpg-zone-ti2f-bundle.json?v=${sha10(Buffer.from(zoneTi2fRes.jsonStr))}',
        companionsPng: 'rpg/rpg-companions-bundle.png?v=${sha10(companionsRes.pngBuf)}',
        companionsJson: 'rpg/rpg-companions-bundle.json?v=${sha10(Buffer.from(companionsRes.jsonStr))}',
        zoneBossPng: 'rpg/rpg-zone-boss-bundle.png?v=${sha10(zoneBossRes.pngBuf)}',
        zoneBossJson: 'rpg/rpg-zone-boss-bundle.json?v=${sha10(Buffer.from(zoneBossRes.jsonStr))}',${arenaBackdropLines}
        phaserUrl: 'vendor/phaser.min.js?v=3.87.0',
        dkSpec: { idle: 6, walk: 4, atk: 6, sk: 7, hurt: 2, death: 5, deathBundle: 'zoneBoss' },
        sprUnits: ${JSON.stringify(exportedSprUnits)}
    };
})(typeof globalThis !== 'undefined' ? globalThis : window);
`;
writeFileSync('rpg/rpg-bundle-manifest.js', manifestJs);
console.log('[bundle] Wrote rpg/rpg-bundle-manifest.js');
