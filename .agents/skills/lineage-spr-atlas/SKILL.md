---
name: lineage-spr-atlas
description: >-
  解碼《天堂 1》(Lineage 1) 原廠 Sprite.pak / .spr 8 向精靈與發光武器疊層，並建置 RPG 預烘焙多 Atlas 圖集（boot / extra / 區域與同伴懶載入分包）。當需要新增或修復變身、升級或新增 8 向怪物／BOSS（如巴風特、思克巴、黑騎士、死亡騎士、黑長者）、納入職業與同伴精靈、匯入原廠法術特效或調整 scripts/build-rpg-bundle.mjs 時啟用此技能。
---

# 原廠《天堂》.SPR 8 向解碼與預烘焙多 Atlas 圖集打包流程

## 1. 官方 `list.spr` 動作碼與疊層結構
從 `Text.pak` 解密之 `list.spr` 查詢目標編號（以 `#240` 死亡騎士為例）：
- `0.walk` / `4.walk sword`：走路序列（通常子檔 `+8..+15`，每向 4 幀）
- `3.Breath`：待機呼吸序列（通常子檔 `+0..+7`，每向 4～6 幀）
- `1.attack`：普攻揮砍序列（通常子檔 `+16..+23`，每向 4～8 幀）
- `18.Spell Direction`：有向施法序列（通常子檔 `+32..+39`，每向 4～8 幀）
- `2.Damage`：受擊後仰序列（通常子檔 `+48..+55`，每向 2～3 幀）
- `105.clothes(N <overlayId>)`：同步疊層精靈（如 `#242` 發光劍），子檔編號 `0..63` 與本體 1:1 對應。
- `104.attr(8)`：代表該精靈在原版客戶端採加法發光混合（Additive Glow）。

## 2. `.SPR` 二進位解碼與 8 向方位鐵律
實作與參考位於 [build-rpg-bundle.mjs](../../../scripts/build-rpg-bundle.mjs) 的 `decodeL1Spr()`、`composeDkFrame()` 與 `composeSprUnitFrame()`：
0. **暫存目錄規範**：從 `Sprite.idx` / `Sprite.pak` 解出的 `.spr` 一律暫存於工作區 `.scratch/l1_spr/`（已列 `.gitignore`），**禁止**硬編碼單一對話 `brain/<id>/scratch/` 絕對路徑，避免跨對話沙盒 `EPERM`。
1. **8 向羅盤一對一對映**：原廠子檔尾數 `sprDir (0..7)` 與本專案 `dir8` 完全一致（**`sprDir === dir8`**：`0=NW, 1=N, 2=NE, 3=E, 4=SE, 5=S, 6=SW, 7=W`），切勿套用 `(dir8 + 7) % 8` 或鏡像翻轉。
2. **區塊座標與透明鍵**：
   - 若檔頭首 byte 為 `255`，代表含調色盤（次 byte 為長度，`0` 表 `256` 色），其後才是 `frameCount`。
   - 讀取 `blockOffsets` 陣列後必須額外 `pos += 4` 才是 `baseDataPos`。
   - 24×24 菱形區塊世界座標：`a < 0` 時先 `a -= 1`，`halfA = Math.trunc(a / 2)`，`baseX = 24 * (b + a - halfA)`，`baseY = 12 * (b - halfA)`；RGB555 值 `32768` 為透明像素。
3. **空幀 Sentinel 防護（如 `#1114`、`#242`）**：若幀頭 `rawW <= 0`、`rawH <= 0`、`blockCount === 0` 或解碼無非透明像素，須標記 `isEmpty: true` 並於疊層合成（`Math.min/Math.max`）時略過，避免空白 sentinel 座標（如 `(192, 120)`）撐大畫布。

## 3. Root Motion 歸零與純本體錨點校準
1. **純本體量測**：計算重心與身高時，**只統計本體精靈像素**（排除發光武器／`attr(8)` 疊層，避免長劍揮出拉偏重心或灌水名牌高度 `visH`）：
   - **軀幹中軸 `coreCx`**：對長杖／弓箭／雙翼單位改採列直方圖峰值法（僅加權統計垂直像素數 `colCounts[x] >= maxCol * 0.45` 的核心欄位），避免伸出的武器或翅膀拉偏水平重心。
   - **著地底邊 `worldBot`**：一般雙足單位於核心柱寬 `halfW` 內取 `coreBot + 1`，並向上濾除連續 `>= 6` 列且核心寬度 `<= 5px` 的細針狀突刺（防止 `#110 黑騎士` 朝下長槍尖端導致角色浮空）；八足或懸腹蜘蛛類單位（如 `#95 夏洛伯`）則設 `useMaxBot: true` 維持 `maxBy + 1`。
   - `bodyVisH = maxBy - minBy + 1`
2. **動作錨點分離**：
   - **`walk`（走路）**：原版 `.spr` 內建約半格前進位移，必須將每幀錨點直接設為**該幀自身**的 `(bodyWorldCx, bodyWorldBot)`，消除原地抽跳與斜向樓梯漂移。
   - **`idle` / `atk` / `sk` / `hurt`（原地動作）**：共用該方向 `idle_0` 的 `(refComp.bodyWorldCx, refComp.bodyWorldBot)` 為固定世界錨點，確保揮劍與舉手施法時雙腳穩釘地面。
   - 轉為圖集 `overrideAnchor`：`ox = (anchorX - comp.minX) / comp.cw`、`oy = (anchorY - comp.minY) / comp.ch`。

## 4. `attr(8)` 發光疊層去霧框公式
將原版黑底加法光效烘焙進透明 PNG 圖集時，必須濾除低亮度外圍暗暈，否則在亮色地表會呈現半透明蛋殼黑框：
- `lum = Math.max(wr, wg, wb)`；若 `lum <= 34` 直接略過（透明）。
- **與本體重疊處（`out[di + 3] > 0`）**：直接加法提亮 `Math.min(255, out[di] + Math.round(wChannel * 0.9))`。
- **純刀光外溢處（背景透明）**：
  - `normL = (lum - 34) / (255 - 34)`
  - `alpha = Math.min(255, Math.round(Math.pow(normL, 1.35) * 255))`（`< 10` 略過）
  - RGB 依 `sc = 255 / lum` 還原飽和亮色，寫入 `alpha`。

## 5. 打包與驗證步驟
0. **圖集面積預算乾跑**：雙張 `2048×2048` 圖集實際安全容積約 `~7,500–7,800 kpx`（`trimW × trimH` 總和）。新增多隻 8 向單位前先乾跑量測面積並平衡 `boot`/`extra` 分配；若仍接近上限，優先對靜止呼吸（2f）／受擊（1f）／重複過渡幀做對稱等距抽幀，或拆出懶載入分區圖集並納入 `MOD_RPG.getKeepUrls()`。
1. 先輸出離線十字錨點驗證圖表（紅橫線＝`anchorY`、藍豎線＝`anchorX`），以 `read_file` 目視檢查全 8 向與 4 幀跨步無偏移、無霧框。
2. 執行 `node scripts/build-rpg-bundle.mjs`，確認 `boot` 與 `extra` 兩張 PNG 尺寸均 `<= 2048×2048` 且自動更新 `rpg/rpg-bundle-manifest.js`。
   - 凡經此圖集裁邊（`trimmed: true`）之 8 向怪物死亡倒地特效，`rpg/rpg-scene.js` 呼叫 `spawnSpriteFx()` 時須開啟 `useMetricsOrigin: true` 以逐幀套用預計算 `originX/originY`。
3. 執行版號簽章與單元測試：
   - `node scripts/stamp-code-versions.mjs`
   - `node scripts/stamp-sw-version.mjs`
   - `node --test tests/unit/iso-math.test.mjs tests/unit/mode-lock.test.mjs tests/unit/rpg-combat.test.mjs tests/unit/save-bridge.test.mjs`
4. 啟動瀏覽器 `1280×800`（`鏡頭 2.0x`）連拍實機走路、揮砍與施法並以 `read_file` 驗收。
5. **新增第 3+ 張懶載入分包（`zone-*` / `companions` 等）5 處必接檢查表**：
   - **建置與清單**：於 `scripts/build-rpg-bundle.mjs` 打包新圖集（嚴守 `<= 2048×2048`）並寫入 `rpg/rpg-bundle-manifest.js`；若納入 `assets/classanim/` 職業精靈（如傭兵／玩家預設），務必先查 `js/anim-manifest.js` 核對真實武器前綴（法師為 `wand` 非 `staff`），並視需求使用 `skipUnarmed` 與 `skillCap` 控管面積預算。
   - **SW 快取白名單**：更新 `sw.js` 內 `reconcileCode` 與 `CODE_CACHE` 的 `rpg-(?:boot|extra|companions|zone-...)-bundle` 正則，同時更新 `rpg/rpg-scene.js` 頂部 `BUNDLES` 後備定義與 `MOD_RPG.getKeepUrls()`。
   - **場景紋理檢索**：將新圖集 key（如 `'rpg_companions_bundle'`）加入 `getTexFrameInfo()` 的 `bundles` 搜尋陣列。
   - **O(1) 預計算指標匯入**：於 `preload` `complete`、`refreshLoadedTextures()`、`getTextureMetrics()` 與 `create()` 補上 `this.ingestBundleMetrics('<new_bundle_key>')`。
   - **防止重複請求散檔**：於 `load8DirAnimSet()` 與 `queueClassAnimSet()` 加上該分包已排隊／存在時的早退判斷，再於適當時機（如切圖、進場或換隊）透過 `this.load.atlas(...)` 觸發懶載入。
