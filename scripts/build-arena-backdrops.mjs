/**
 * scripts/build-arena-backdrops.mjs — v2.4.1 討伐殿堂 1920x1080 2:1 斜角實景大底圖處理與網格校準工具
 *
 * - 使用 PowerShell System.Drawing 將 .scratch/arena_backdrops_raw/*.jpg 縮放至 1920x1080
 *   並對四邊 56px 做平滑深暗羽化（無縫融入 #070a10 遊戲背景）
 * - 輸出：
 *   1. rpg/arenas/arena_blackelder.jpg
 *   2. rpg/arenas/arena_baphomet.jpg
 *   3. rpg/arenas/arena_dk.jpg
 *   4. rpg/arenas/arena_kurt.jpg
 *   5. .scratch/calib_{blackelder,baphomet,dk,kurt}.png（2:1 32x32 網格座標校準圖）
 *   6. 更新 rpg/rpg-bundle-manifest.js 中的 arenaBackdrops 含 SHA-1 ?v= 版號
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const RAW_DIR = 'c:/lineage-hd2d/.scratch/arena_backdrops_raw';
const OUT_DIR = 'c:/lineage-hd2d/rpg/arenas';
const SCRATCH_DIR = 'c:/lineage-hd2d/.scratch';
const MANIFEST_JS = 'c:/lineage-hd2d/rpg/rpg-bundle-manifest.js';

mkdirSync(OUT_DIR, { recursive: true });

// 各王實景圖正中心（960, 540）對應之邏輯格網座標與縮放比
const BACKDROP_SPECS = [
    { id: 'blackelder', anchorU: 14.5, anchorV: 11.5, scale: 0.88 },
    { id: 'baphomet', anchorU: 14.5, anchorV: 12.0, scale: 0.84 },
    { id: 'dk', anchorU: 13.0, anchorV: 14.5, scale: 0.86 },
    { id: 'kurt', anchorU: 13.5, anchorV: 14.0, scale: 0.86 },
    { id: 'giltas', anchorU: 14.0, anchorV: 13.5, scale: 0.86 }
];

const psScript = `
Add-Type -AssemblyName System.Drawing
$W = 1920
$H = 1080
$GridW = 64
$GridH = 32

$specs = @(
  @{ id='blackelder'; au=14.5; av=11.5; scale=0.88 },
  @{ id='baphomet';   au=14.5; av=12.0; scale=0.84 },
  @{ id='dk';         au=13.0; av=14.5; scale=0.86 },
  @{ id='kurt';       au=13.5; av=14.0; scale=0.86 },
  @{ id='giltas';     au=14.0; av=13.5; scale=0.86 }
)

$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
$encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
$encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]90)

foreach ($sp in $specs) {
  $srcPath = "${RAW_DIR}/arena_$($sp.id).jpg"
  $dstPath = "${OUT_DIR}/arena_$($sp.id).jpg"
  $calPath = "${SCRATCH_DIR}/calib_$($sp.id).png"

  $srcBmp = [System.Drawing.Bitmap]::FromFile($srcPath)
  $bmp = New-Object System.Drawing.Bitmap($W, $H, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.DrawImage($srcBmp, 0, 0, $W, $H)
  $srcBmp.Dispose()

  # 四邊 56px 平滑深暗羽化（融入 #070a10 遊戲背景，消除硬切邊）
  $fade = 56
  $bgCol = [System.Drawing.Color]::FromArgb(255, 7, 10, 16)
  $bgTrans = [System.Drawing.Color]::FromArgb(0, 7, 10, 16)

  $brTop = New-Object System.Drawing.Drawing2D.LinearGradientBrush([System.Drawing.Point]::new(0, 0), [System.Drawing.Point]::new(0, $fade), $bgCol, $bgTrans)
  $g.FillRectangle($brTop, 0, 0, $W, $fade); $brTop.Dispose()

  $brBot = New-Object System.Drawing.Drawing2D.LinearGradientBrush([System.Drawing.Point]::new(0, $H - $fade), [System.Drawing.Point]::new(0, $H), $bgTrans, $bgCol)
  $g.FillRectangle($brBot, 0, $H - $fade, $W, $fade); $brBot.Dispose()

  $brLeft = New-Object System.Drawing.Drawing2D.LinearGradientBrush([System.Drawing.Point]::new(0, 0), [System.Drawing.Point]::new($fade, 0), $bgCol, $bgTrans)
  $g.FillRectangle($brLeft, 0, 0, $fade, $H); $brLeft.Dispose()

  $brRight = New-Object System.Drawing.Drawing2D.LinearGradientBrush([System.Drawing.Point]::new($W - $fade, 0), [System.Drawing.Point]::new($W, 0), $bgTrans, $bgCol)
  $g.FillRectangle($brRight, $W - $fade, 0, $fade, $H); $brRight.Dispose()
  $g.Dispose()

  $bmp.Save($dstPath, $jpegCodec, $encParams)

  # 繪製 2:1 斜角 32x32 座標網格校準疊圖（中心 (au, av) 對齊 960, 540）
  $cal = New-Object System.Drawing.Bitmap($bmp)
  $cg = [System.Drawing.Graphics]::FromImage($cal)
  $cg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $penGrid = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(115, 56, 189, 248), 1)
  $penMajor = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(180, 250, 204, 21), 1.5)
  $font = New-Object System.Drawing.Font('Consolas', 8.5, [System.Drawing.FontStyle]::Bold)
  $brTxt = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(230, 255, 255, 255))
  $brBoss = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(240, 239, 68, 68))

  $cx0 = $W * 0.5
  $cy0 = $H * 0.5
  $sc = 1.0 / [double]$sp.scale

  for ($u = 0; $u -lt 32; $u++) {
    for ($v = 0; $v -lt 32; $v++) {
      $du = ($u + 0.5) - $sp.au
      $dv = ($v + 0.5) - $sp.av
      $px = $cx0 + ($du - $dv) * ($GridW * 0.5) * $sc
      $py = $cy0 + ($du + $dv) * ($GridH * 0.5) * $sc
      if ($px -lt -40 -or $px -gt ($W + 40) -or $py -lt -30 -or $py -gt ($H + 30)) { continue }
      $hw = ($GridW * 0.5) * $sc
      $hh = ($GridH * 0.5) * $sc
      $pts = @(
        [System.Drawing.PointF]::new($px, $py - $hh),
        [System.Drawing.PointF]::new($px + $hw, $py),
        [System.Drawing.PointF]::new($px, $py + $hh),
        [System.Drawing.PointF]::new($px - $hw, $py)
      )
      $isMajor = (($u % 4 -eq 0) -and ($v % 4 -eq 0))
      $cg.DrawPolygon($(if ($isMajor) { $penMajor } else { $penGrid }), $pts)
      if ((($u + $v) % 2 -eq 0) -or $isMajor) {
        $cg.DrawString("$u,$v", $font, $brTxt, ($px - 14), ($py - 6))
      }
      if (($u -eq 16 -and $v -eq 12) -or ($u -eq 16 -and $v -eq 20)) {
        $cg.FillEllipse($brBoss, ($px - 5), ($py - 5), 10, 10)
      }
    }
  }
  $cg.Dispose()
  $cal.Save($calPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $cal.Dispose()
  $bmp.Dispose()
  Write-Output "Built arena_$($sp.id).jpg and calib_$($sp.id).png"
}
`;

execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], { stdio: 'inherit' });

const sha10 = (buf) => createHash('sha1').update(buf).digest('hex').slice(0, 10);
const arenaBackdrops = {};
for (const sp of BACKDROP_SPECS) {
    const rel = `rpg/arenas/arena_${sp.id}.jpg`;
    const buf = readFileSync(`c:/lineage-hd2d/${rel}`);
    arenaBackdrops[sp.id] = `${rel}?v=${sha10(buf)}`;
    console.log(`[backdrops] ${sp.id}: ${arenaBackdrops[sp.id]} (${Math.round(buf.length / 1024)} KB)`);
}

if (existsSync(MANIFEST_JS)) {
    let mjs = readFileSync(MANIFEST_JS, 'utf8');
    // 移除已廢棄的 zoneArenaHdPng / zoneArenaHdJson
    mjs = mjs.replace(/\s*zoneArenaHdPng:\s*'[^']*',?\r?\n?/g, '\n');
    mjs = mjs.replace(/\s*zoneArenaHdJson:\s*'[^']*',?\r?\n?/g, '\n');
    const bdLine = `        arenaBackdrops: ${JSON.stringify(arenaBackdrops)},`;
    if (/arenaBackdrops:\s*\{[^}]*\},/.test(mjs)) {
        mjs = mjs.replace(/arenaBackdrops:\s*\{[^}]*\},/, bdLine);
    } else {
        mjs = mjs.replace(/phaserUrl:/, `${bdLine}\n        phaserUrl:`);
    }
    writeFileSync(MANIFEST_JS, mjs);
    console.log('[backdrops] Updated rpg/rpg-bundle-manifest.js');
}
