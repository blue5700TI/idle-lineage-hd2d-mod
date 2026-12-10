# 《放置天堂 HD-2D》v4.0 一體化重組架構計畫書（M0–M2 實況對帳版）

> **編修說明**：本文件原稿撰寫於 M1 動工前，2026-12-11 依 M0–M2 實際交付成果（commits `075b4b18e`、`ba45f52a8`、`a3c3482ff`、`3d22894af`）及 Claude 12/11 實機排查結果補上逐項狀態標記（**`【已完成】`／`【未完成】`／`【做法改了】`**）。
>
> **定位宣言**：正式脫鉤上游鏡像包袱，從「三層疊床加掛版（135 支 JS、855 個 `!important`）」蛻變為**零建置、原生一體化的全螢幕經典 PC《天堂》HD-2D 客戶端**。  
> **安全起點**：已於遠端 `mod` 建立 `v3.0-stable`（`abc40340c`）完整備份還原點；所有重組皆於獨立分支 `v4-unified` 推進。

---

## 1. 已拍板核心決策（不可妥協紅線）

| 面向 | 定案規格 | 目前狀態（M0–M2 對帳） |
|---|---|---|
| **主畫面格局** | **全螢幕經典 PC《天堂》客戶端風格**：滿版 HD-2D 主舞台 ＋ 底部原廠雙龍血魔／聊天日誌／快捷列 HUD ＋ 右下暖羊皮系統鈕開啟**可拖曳多視窗**（支援並排、記憶位置、置頂、`Esc` 逐層關閉、右上角縮圖收納）。 | **【已完成／做法改了】** 視覺格局與多視窗功能已上線，但未先重寫 `index.html`，改採掛 `html.l1-v4-client` 動態 DOM 搬移與新增 150 個 `!important` 實現。 |
| **雙模式融合** | **雙引擎無縫共用同一主舞台與底部 HUD**：平時於滿版舞台呈現 23 座城鎮／野外放置戰場；進入 BOSS 討伐殿堂或手操試跑時，Phaser 2D 場景直接切進同一個主舞台並共用同一條底部雙龍 HUD 與統一音景。 | **【已完成／做法改了】** 桌機版改以 `#mod-rpg-overlay.is-embedded` 嵌入 `#l1-rpg-stage` 並透過 `L1_DOCK.setMode('idle'｜'rpg', adapter)` 與 `L1_AUDIO` 共用，保留登入頁與手機回退路徑。 |
| **子系統完整度** | **100% 保留全原版系統**（血盟、攻城戰、PVP 競技場、抽卡、潘朵拉、遺物、寵物、召喚、任務、圖鑑、迷你賽狗），全數收斂進古典多視窗系統，絕不閹割既有進度。 | **【已完成】** 原版與外掛功能皆透過 10 大領域視窗保留，未閹割任何子系統。 |
| **存檔與技術底線** | **100% 無痛繼承 v3.0 正式存檔**（沿用 `SIG1` / `localStorage` 格式與 IndexedDB 快照）；**維持零建置純靜態原生架構**（無 React／Vite／打包工具，`Ctrl+F5` 即改即測）。 | **【已完成／未完整】** 維持零建置純靜態架構且 `SIG1:` 格式未變；惟真實結構存檔（`.testdata/`）快照比對測試仍**【未完成】**。 |
| **裝置與外掛收斂** | 桌機大螢幕（`1280×800～4K`）為主戰場，手機直式採精簡可收菜相容模式；76 支 `afk-*.js` 淘汰重複／舊三欄補丁、精華原生併入核心，70+ 零碎開關收斂為 **14 項直覺「遊戲設定」**。 | **【未完成】** 排於 M3 實施；**【做法改了】** 使用者 12/11 拍板：前台照計畫收成 14 項設定，但保留收起來的「進階：個別外掛開關」當逃生門（見 §3.3）；平板雙版面問題已修。 |
| **野外舞台演進** | **分段演進**：先完成滿版經典客戶端殼、共用 HUD 與底層瘦身，再補齊野外分區 HD-2D 底圖，最後將滿版放置戰場升級為動態對陣演出。 | **【未完成】** M4（野外擴圖）與 M5（動態對陣演出）尚未動工；M2 已先修正野外 `#battle-view.area-fit` 等比縮放比例。 |

---

## 2. v4.0 系統架構藍圖

```mermaid
flowchart TB
  subgraph Shell["全螢幕經典《天堂》客戶端殼 (#l1-client-shell)"]
    TopNav["精簡頂部浮動條（地圖切換 / 回村 / 瞬移 / 黑市 / 一鍵切換 2D 討伐殿堂）"]
    Stage["滿版主舞台 (#l1-main-stage)"]
    BuffRail["右上直排正方形古典 Buff 條 + 視窗縮圖列"]
    WinMgr["可拖曳多視窗管理器 (l1-window-manager.js)"]
    Dock["共用底部原廠雙龍 HUD (#l1-shared-dock)：左狀態座 / 中雙龍血魔與聊天室 / 右 F1-F3 快捷與 10 格系統鈕"]
  end

  subgraph Modes["雙引擎無縫切換 (ModeController)"]
    IdleStage["放置舞台：23 座城鎮 HD-2D / 野外戰場"]
    RpgStage["Phaser 3 2D 斜角引擎：BOSS 討伐殿堂 / 手操試跑"]
  end

  subgraph Core["原生一體化核心層 (無 monkey-patch)"]
    Data["data/ 純靜態資料表（怪物/裝備/掉落/城鎮座標/野外分區/攻城）"]
    Engine["core/ 核心服務（存檔 SIG1 / 戰鬥與屬性 / 離線 / 倉儲防呆 / 模擬器 / 智慧掛機 / 魔改沙盒 / 14 項設定）"]
    Audio["audio/ 統一雙模式古典音景引擎（原版 SFX+BGM + WebAudio 合成）"]
  end

  Stage --> IdleStage
  Stage --> RpgStage
  Dock <--> Modes
  WinMgr <--> Engine
  Modes <--> Engine
  Modes <--> Audio
  Engine <--> Data
```

### 2.1 共用底部 HUD 與 10 格暖羊皮系統鈕配置

| 區塊 | 放置模式行為 | 2D 討伐殿堂模式行為 | 目前狀態（M0–M2 對帳） |
|---|---|---|---|
| **左側圓徽狀態座** | 職業／名牌／城主皇冠、`LEV / EXP%`、`HP/MP/AC/MR/金幣`、月相條、音效／音樂雙鈕 | 即時同步同一角色（或試穿沙盒角色）數值與雙音景鈕 | **【已完成】** M2 另補 `formatCompactGold` 與 `minmax(0, 1fr)`／`overflow: hidden` 防撐爆處理。 |
| **中央雙龍血魔樑** | 即時反映血魔；點中央魔龍頭切換「掛機戰鬥／回城待機」 | 即時反映實戰血魔；點中央魔龍頭切換 `autoCombat` | **【已完成】** |
| **中央聊天捲軸窗** | 原生承接「戰鬥日誌／系統日誌／世界頻道」三分頁＋發問輸入列（長矛拉桿捲軸） | 自動切至「戰鬥戰報即時流」並可切回系統／世界頻道 | **【做法改了】** 原定三分頁，M2 實際實作為**四頁籤**（新增「討伐」分頁），並由 `L1_DOCK.setMode('idle'｜'rpg', adapter)` 接管切換。 |
| **右側 2×4 快捷槽** | `[F1–F3]` 放置快捷動作：瞬移、回村、一鍵清倉、切換討伐殿堂、連衝工作台、自動補水開關等 | 自動切換為現有 `1–0` 職業實戰技能、紅水、綠勇雙速與自動戰鬥 | **【已完成／做法改了】** M2 改為全圖示化 `QUICK_PAGES`、F1 動態帶入已學會手動技，F1-5 放「角色裝備」、F1-8 放「立即存檔」（待補 `player.cls` 檢查）。 |
| **底部 10 格系統鈕** | 計畫原案：**① 角色狀態 ② 裝備 ③ 背包 ④ 技能 ⑤ 隊伍與傭兵 ⑥ 血盟／社交 ⑦ 收藏與圖鑑百科 ⑧ 私人工作台 ⑨ BOSS 討伐殿堂 ⑩ 遊戲設定與選角** | 同左，實戰中隨時可查裝備／戰報／音景／離場回安全區 | **【做法改了】** 與原計畫不同：<br>1. `ui/l1-window-manager.js` 10 大領域視窗實際定為 **`stats` / `equip` / `bag` / `skill` / `community` / `journal` / `codex` / `assistant` / `settings` / `system`**，淘汰原本獨立 `workbench` 視窗，將配裝／試算／連衝／清倉／統計／智慧掛機／沙盒整合進各領域子分頁（保留 `WORKBENCH_ALIAS` 路由相容）。<br>2. `ui/l1-dock.js` 底部 10 格金磚鈕（對應 `l1_menu_icons_hd.png` 5×2）實際配置為 **`stats` / `bag` / `skill` / `community` / `journal` / `codex` / `assistant` / `bosshall` / `settings` / `system`**；`equip` 改放在 F1-5 快捷格、`Alt+E` 與視窗工具列開啟。 |

### 2.2 可拖曳多視窗互動規格（`ui/l1-window-manager.js`）
- **統一外框**：**【未完成／做法改了】** 原目標以原生 9-Slice 古銀石板框告別 855 個 `!important` 與冷藍灰殘留；M1/M2 雖已套用古典視窗外框，但因尚未拆除 `mod/mod-theme-lineage.js` 與舊三欄 CSS，新寫樣式反而**新增了 150 個 `!important`**（`styles/client-shell.css` 134 個、`styles/windows.css` 16 個），且 `styles/client-shell.css` 有 **16 條規則依賴主題外掛的 `html.l1-theme`**，M3 拆主題前必須先清理脫鉤。
- **經典多窗並排**：**【已完成（有預設重疊待修）】** 已支援獨立開關、拖曳移動、點擊置頂、四邊夾限與同時並排「狀態＋裝備」、「背包＋倉庫」；但目前 `WINDOW_DEFS` 中 `equip` 與 `bag` 預設均設為 `anchor: 'right', offsetX: 16, offsetY: 50`，同時打開時預設位置幾乎完全重疊（列入 M1/M2 收尾項）。
- **操作細節**：**【已完成】** 位置記憶於 `l1_v4_win_pos_v1`、`Esc` 依 `z-index` 逐層關閉、標題列含縮小至右上收納列與 `✕ 關閉`，系統／設定頁提供重設視窗位置。

---

## 3. 135 支腳本瘦身與整併藍圖（目標收斂至 ~30 個清晰模組）

### 3.1 目標目錄結構（純原生零建置）

```text
c:\lineage-hd2d\
├── index.html                  # 【做法改了】未重寫清除三欄與 inline 樣式，改由 l1-window-manager.js 動態搬移至全螢幕殼
├── styles/
│   ├── tokens.css              # 【已完成】原生象牙古銀 / 暖暗岩 / 古銅金設計系統變數（0 個 !important）
│   ├── client-shell.css        # 【已完成／做法改了】滿版主舞台、雙龍 HUD 等（現含 134 個 !important、16 條依賴 html.l1-theme）
│   ├── windows.css             # 【已完成／做法改了】可拖曳多視窗系統等（現含 16 個 !important）
│   ├── login-shrine.css        # 【未完成】尚未建立，登入頁與選角神龕仍由 mod/mod-theme-lineage.js 接管
│   └── mobile-compact.css      # 【未完成】排於 M3，目前仍使用 afk-mobile.js 等舊外掛（與桌機判準在 769–820px 衝突）
├── data/                       # 【未完成】整體尚未建立（預計 M3 將 00/01/29 及 mod-theme-lineage 23 城資料遷入）
│   ├── anim-manifest.js        # 【未完成】目前仍位於 js/anim-manifest.js
│   ├── sfx-index.js            # 【未完成】目前仍位於 js/sfx-index.js
│   ├── db-world.js             # 【未完成】目前仍位於 js/00-data.js
│   ├── db-drops.js             # 【未完成】目前仍位於 js/01-drops-config.js
│   ├── db-town-scenes.js       # 【未完成】23 城 HD 底圖與 152 NPC 站位目前仍在 mod/mod-theme-lineage.js
│   ├── db-field-scenes.js      # 【未完成】高頻練功區底圖對照目前仍在 mod/mod-theme-lineage.js
│   └── db-siege.js             # 【未完成】目前仍位於 js/29-siege-v2-data.js
├── core/                       # 原生邏輯核心
│   ├── app-boot.js             # 【做法改了】實際命名並實作為 core/mode-controller.js（L1_MODE_CTRL），rpg/rpg-save-bridge.js 仍在 index.html 載入
│   ├── game-settings.js        # 【未完成】排 M3（14 項前台設定＋收起來的個別開關）
│   ├── save-engine.js          # 【未完成】排 M3
│   ├── stats-combat.js         # 【未完成】排 M3
│   ├── items-economy.js        # 【未完成】排 M3
│   ├── world-systems.js        # 【未完成】排 M3
│   ├── offline-engine.js       # 【未完成】排 M3
│   ├── analytics-sim.js        # 【未完成】排 M3
│   ├── automation-ai.js        # 【未完成】排 M3
│   ├── sandbox-rules.js        # 【未完成】排 M3
│   └── codex-service.js        # 【未完成】排 M3
├── ui/
│   ├── l1-window-manager.js    # 【已完成】可拖曳多視窗管理引擎（留有寬度判準、預設重疊、立即存檔檢查等收尾項）
│   ├── l1-dock.js              # 【已完成】雙模式共用底部原廠雙龍 HUD（留有立即存檔未驗 player.cls 待修）
│   ├── l1-stage-idle.js        # 【未完成】排 M3（23 城安全區與去透明點擊牆目前仍在 mod-theme-lineage.js）
│   ├── l1-windows-core.js      # 【未完成】目前核心窗分頁搬移／組裝暫集中於 l1-window-manager.js
│   ├── l1-windows-extra.js     # 【未完成】目前額外視窗／系統窗暫集中於 l1-window-manager.js
│   └── mobile-compact.js       # 【未完成】排 M3
├── rpg/                        # 【做法改了】桌機透過 #mod-rpg-overlay.is-embedded 掛進 #l1-rpg-stage 並共用 l1-dock，保留原覆蓋層供登入／手機回退
├── audio/
│   └── audio-engine.js         # 【做法改了】已建立 L1_AUDIO 整合音景與 rpgBgmLocked 防疊音，但 js/17-audio.js 與 mod/mod-audio-fx.js 仍保留載入以維持相容
└── sw.js / scripts/ / tests/   # 【已完成（M0）】已納入 styles/、data/、core/、ui/、audio/ 雙簽章與 verify-all.mjs 檢查；【未完成】scripts/sync-upstream.mjs 封存
```

### 3.2 原 76 支 `afk-*.js` 與 17 支 `mod/*.js` 處置清冊
> **目前狀態：`【未完成（整體排於 M3 執行）】`**。M0–M2 期間尚未移除或合併任何 `afk-*.js` 與 `mod/*.js`，僅於 M2 將 `mod-shell-integrate.js` 補入 `MOD_PRIVATE_HUB` 隱藏浮動條與相容入口。

| 處置類別 | 檔案數 | 清單與理由 |
|---|---|---|
| **直接淘汰退役** | ~30 支 | • 舊三欄／外觀補丁：`afk-skin`、`afk-banner`、`afk-nobanner`、`afk-statlist`、`afk-eqlist`、`afk-invlist`、`afk-npclist`、`afk-npclabel`、`afk-mobname`、`afk-notice`、`afk-syncinfo`、`mod-ui-preset`、`mod-shell-integrate`、`mod-comfort-ux`（能力拆解改原生寫入狀態窗）<br>• 已被 `mod/` 超越：`afk-analytics`、`afk-junkmgr`、`afk-warehouse`、`afk-whbatch`<br>• 零碎手機補丁（改由單一 `mobile-compact.{css,js}` 取代）：`afk-mobile`、`afk-backnav`、`afk-battlehud`、`afk-mapbar`、`afk-nozoom`、`afk-statusicon`、`afk-petui`、`afk-battlebuffs`、`afk-skillbar`、`afk-touchtip`<br>• 舊開關牆與覆寫巨獸：`afk-toggles`（收斂進 `game-settings.js`）、`mod-theme-lineage`（168 KB / 855 `!important` 原生寫入 `styles/` 與 `data/db-town-scenes.js`） |
| **原生併入 `core/`** | ~45 支 | • 存檔／效能瘦身：`afk-lzcache`、`afk-synccompress`、`afk-clanroster`、`afk-allyslim`、`afk-fullsave`、`afk-storage`、`afk-quotawarn`、`afk-reissueid`、`afk-diag`、`mod-writer-lock`、`mod-snapshots`、`mod-bench`<br>• 離線與省電：`afk-offline`、`afk-history`、`afk-powersave`<br>• 交易／強化防呆：`afk-locksafe`、`afk-sellguard`、`afk-buyercompat`、`afk-autobuy`、`afk-bmprice`、`afk-traditional`、`afk-enhtarget`、`afk-attrbatch`、`afk-cursebatch`、`afk-anyclass`<br>• 成長／詞綴／打王輔助：`afk-ancdrop`、`afk-relicaffix`、`afk-relicbatch`、`afk-relicguard`、`afk-relicvariant`、`afk-wpnfix`、`afk-retrial`、`afk-statpts`、`afk-trackinfo`、`afk-trackmaps`、`afk-bossavoid`、`afk-bossring`、`afk-mercguard`、`afk-squadsync`<br>• 查詢／工具／彩蛋：`afk-ui`、`afk-extradata`、`afk-dex`、`afk-wiki`、`afk-itemsearch`、`afk-training`、`afk-dograce`、`afk-toast`、`afk-notip`、`afk-dollcursor`、`afk-loadslots`、`afk-slotinfo`、`afk-pwa`、`afk-sw` |
| **重整為原生一等公民** | ~10 支 | `mod-analytics`、`mod-bag-core`、`mod-simulator`、`mod-smart-afk`、`mod-squad-cmd`、`mod-workbench`、`mod-assistant`、`mod-sandbox-rules`、`mod-audio-fx`、`mod-bootstrap` 轉為 `core/`、`ui/`、`audio/` 正式模組 |

### 3.3 精簡後的「遊戲設定」14 項原生開關（`core/game-settings.js`）
> **目前狀態：`【未完成（排 M3）・做法改了】`**。使用者 12/11 拍板：前台照計畫收成 14 項設定，但保留收起來的「進階：個別外掛開關」當逃生門——下列 14 項是玩家平常看到的設定；原本每支外掛的單獨開關不刪，收進預設摺疊的「進階」區，某個模組壞掉時玩家仍能單獨關掉它（`CLAUDE.md` 逃生門原則不變）。`v4` 殼本身的逃生門已先做：外掛開關「全螢幕客戶端版面」（`v4shell`），關掉退回原本三欄。

1. **音效開關與音量** / **背景音樂開關與音量**（預設靜音，底部快捷雙鈕同步）
2. **離線 24 小時自動結算**
3. **畫質檔位**（`HD-2D 原味` / `純經典` / `省電降頻`）
4. **戰鬥特效與傷害數字**（可於遊戲內即時開關，不再限登入前）
5. **自動買水／自動補箭**
6. **指定迴避頭目 ／ 找王提示鈴**
7. **賣裝防手滑與上鎖保護**（含收購向下相容）
8. **遠古裝備來源與重複遺物詞綴**
9. **傳統衝裝模式（自動衝裝）**
10. **解除裝備職業穿戴限制**（預設關）
11. **智慧掛機自動切圖**（預設關）
12. **存檔即時同步壓縮**（預設關，多開／大存檔救星）
13. **關閉懸停提示框 ／ 關閉魔法娃娃游標光點**（預設關）
14. **視窗佈局管理**（一鍵重設全部視窗位置 ＋ 匯出／還原存檔與快照保險箱入口）

---

## 4. 六階段漸進落地路線圖（每階段皆可玩、可測、零空窗）

> **核心策略（路線 1.5 防翻車法則）**：先改「外殼與視窗容器」並保持既有 DOM ID 掛點不斷裂，驗證全系統在新客戶端殼下 100% 暢通後，再依序融合 2D 引擎、大掃除底層檔案、擴充野外圖庫與升級動態演出。

| 階段 | 目標與核心交付 | 驗收門檻（Done 定義） | 目前狀態（M0–M2 對帳） |
|---|---|---|---|
| **M0｜分家與地基解鎖** | 建立分支 `v4-unified`；封存 `sync-upstream` 相關腳本至 `scripts/legacy-upstream/`；更新 `CLAUDE.md`、`GEMINI.md` 與 `.claude/hooks/core-file-guard.mjs` 解除核心檔禁改枷鎖；新增「`SIG1` 正式存檔相容守門測試」基線。 | 分支就緒、既有 `verify-all` 全綠、存檔基線測試通過。 | **【部分完成／做法改了】**<br>• `v4-unified` 分支、解鎖與簽章/`verify-all` 擴充：**【已完成】**（`075b4b18e`）。<br>• `sync-upstream` 封存至 `scripts/legacy-upstream/`：**【未完成】**（`scripts/sync-upstream.mjs` 仍在原處）。<br>• `SIG1` 存檔測試：**【做法改了／未完整】**（見 §5 第 2 條）。 |
| **M1｜全螢幕客戶端原生殼 ＋ 可拖曳多視窗 ＋ 共用雙龍 HUD** | 建立 `styles/{tokens,client-shell,windows,login-shrine}.css`、`ui/l1-window-manager.js`、`ui/l1-dock.js`；重寫 `index.html` 打破三欄，讓 23 座城鎮與野外戰場滿版呈現、底部統一掛上原廠雙龍 HUD，並將所有原版分頁／倉庫／收集冊／工作台／NPC 窗無縫裝入可拖曳古典多視窗。 | `1280×800`、`1280×1080` 與 `390×844` 實機驗證通過：滿版城鎮點擊全 NPC 精準、可同時拖曳並排「背包＋倉庫」與「狀態＋裝備」、`Esc` 逐層關、`0 console.error`、舊存檔 100% 讀取正常。 | **【已完成／做法改了】**（`ba45f52a8`）<br>• `tokens`/`client-shell`/`windows` 與雙系統檔案：**【已完成】**。<br>• `styles/login-shrine.css`：**【未完成】**（未建）。<br>• 未重寫 `index.html`，改為動態 DOM 搬移＋150 個 `!important`；實機驗收沿用手造測試角色 `test-fullsave-5gaps.json`，且後續測出 `820×1180` 雙版面混搭與 `equip`/`bag` 預設重疊問題。 |
| **M2｜2D 討伐殿堂無縫融合 ＋ 統一音景** | 移除 `#mod-rpg-overlay` 獨立黑幕覆蓋層與重複 HUD：Phaser 2D 場景直接切進 `#l1-main-stage`，與放置端共用 `#l1-shared-dock` 與右上 Buff 條；合併 `17-audio.js`＋`mod-audio-fx.js` 成 `audio/audio-engine.js`；以 `core/app-boot.js`（`ModeController`）原生取代 `rpg-save-bridge.js` 心跳攔截。 | 城鎮 ⇄ 討伐殿堂切換無縫零跳動、雙模式共用底部雙龍 HUD 與快捷槽自動切換、BGM 淡入淡出無疊音、試穿沙盒與正式互通零污染。 | **【已完成／做法改了】**（`a3c3482ff`、`3d22894af`）<br>• 主舞台嵌入、共用底座／Buff、統一音景 `L1_AUDIO` 與 10 磚領域重組：**【已完成】**。<br>• `#mod-rpg-overlay` 未刪除（改加 `.is-embedded` 保留回退）；`17-audio.js` 與 `mod-audio-fx.js` 未刪除；實建 `core/mode-controller.js` 而非 `core/app-boot.js`，且 `rpg/rpg-save-bridge.js` 仍在 `index.html` 載入。 |
| **M3｜底層大掃除與檔案瘦身（135 → ~30 檔）** | 拆除 168 KB `mod-theme-lineage.js`（清光 855 個 `!important` 與 `MutationObserver`），城鎮 23 圖／152 NPC／去透明點擊牆原生寫入 `data/db-town-scenes.js` 與 `ui/l1-stage-idle.js`；淘汰 ~30 支過時外掛、將 ~45 支精華原生併入 `core/`（零 monkey-patch）、建立 `core/game-settings.js`（14 項設定）與單一 `ui/mobile-compact.js`；重整 `sw.js` 與 `verify-all.mjs`。 | 全站 JS 降至 ~30 支、`!important` 趨近於 0、`verify-all` 新基準與存檔相容測試 100% 通過、實機真實存檔全路徑 E2E 驗收通過。 | **【未完成】**（動工前須先解決 `HANDOFF.md` 紀錄之 M1/M2 收尾項與 `client-shell.css` 16 條 `html.l1-theme` 依賴／150 個 `!important`）。 |
| **M4｜野外練功區分區 HD-2D 底圖大擴圖** | 以區域主題策略新增 8–10 張 `1600×900` HD-2D 野外大底圖（涵蓋古魯丁／奇岩深層地監、象牙塔、海音海底／地監、龍谷地監、傲慢塔中高層、夢幻之島、遺忘之島、雪壁／火山），寫入 `data/db-field-scenes.js` 覆蓋全遊戲絕大多數高頻練功區。 | 全批新底圖通過站立帶離線合圖審查、`verify-all` 與實機切圖驗收無誤。 | **【未完成】** |
| **M5｜滿版放置野外戰場「動態演出升級」** | 在滿版 HD-2D 野外舞台上，將原版靜態卡片／左右擺拍升級為「主角＋傭兵＋寵物真實站位、近戰衝刺揮砍、遠程實體羽箭、原廠 `assets/fx/` 魔法特效與掉寶光柱」之動態放置演出（嚴守 100% 原版傷害與攻速節拍，省電檔位可切回極簡呈現）。 | `1280×800` 連續實機連拍驗證流暢自然、攻速與 DPS 與原版數值誤差為 0、省電檔位回退正常。 | **【未完成】** |

---

## 5. 關鍵風險與防呆機制

1. **原版 34 支核心與隱性全域相依**：**【已完成（階段策略落實）】** M1 先採「DOM 殼升級＋維持核心容器 ID」策略，未跟 M3 的底層檔案整併混在一起做，確保異常可快速區分是 UI 殼還是邏輯合併造成（代價是 `styles/` 暫時累積 150 個 `!important` 與 16 條 `html.l1-theme` 依賴）。
2. **存檔零損壞鐵律**：**【未完成】** 原定「M0 即建立真實結構存檔快照比對測試（涵蓋角色、裝備、祝福／遠古／屬性詞綴、強化上限夾限、共用倉庫、遺物收集冊、血盟、傭兵與離線游標），每個階段收工前必跑」。實際上現有 `tests/unit/v400-save-compat.test.mjs` 僅測試自建假資料（`buildCanonicalV3SaveFixture()`）的 `SIG1:` 簽章往復與 `_SAVE_SALT`／鍵名前綴，**尚未對 `.testdata/` 真實存檔做完整結構快照比對**；且 M1/M2 發現兩處「立即存檔」直呼 `saveGame()` 未先檢查 `player.cls`（`ui/l1-dock.js:485`、`ui/l1-window-manager.js:902`），須於 M3 前補齊防呆與真實存檔測試。
3. **2D 討伐殿堂效能與畫質不退化**：**【已完成】** 維持 `rpg/rpg-*-bundle.{png,json}`（單張 `<= 2048×2048`）與 `rpg/arenas/*.jpg` 離線預烘焙架構，切回放置模式時暫停 Phaser 場景釋放資源。
4. **隨時可安全退回**：**【已完成】** 遠端 `mod` 已鎖定 `v3.0-stable`（`abc40340c`）標籤，且所有作業都在 `v4-unified` 分支進行，`private-mod` 保持乾淨直到使用者確認 v4.0 驗收滿意。

---

## 6. M1/M2 已知收尾項與開 M3 前待拍板事項

開工 **M3（底層大掃除與檔案瘦身）** 前，須先處理以下實測缺口與架構前置項（同步紀錄於 `HANDOFF.md`）：

1. ✅ **【已完成】平板／橫向手機雙版面衝突**：`ui/l1-window-manager.js:472` 以寬 `>= 769px` 判桌機，而 `afk-mobile.js` 以觸控或寬 `<= 820px` 判手機；實測 `820×1180` 時 `html.l1-v4-client` 與 `body.m-mobile` 同時存在造成畫面混搭、日誌空白（`smoke` 第四輪未測到此交界區）。
2. ✅ **【已完成】「村莊 NPC 條列式」預設開啟（`afk-toggles.js:75`）**：導致新角色在桌機預設看不到 HD 城鎮底圖。
3. ✅ **【已完成】裝備與背包視窗預設重疊**：`ui/l1-window-manager.js` 中 `equip` 與 `bag` 預設同靠右側（`anchor: 'right', offsetX: 16, offsetY: 50`），同時開啟時幾乎完全重疊。
4. ✅ **【已拍板】逃生門機制**：`v4` 殼已加外掛開關「全螢幕客戶端版面」（`v4shell`，關掉退回原本三欄）；M3 收成 14 項設定時，保留收起來的「進階：個別外掛開關」。
5. ✅ **【已完成】「立即存檔」防呆缺漏**：`ui/l1-dock.js:485` 與 `ui/l1-window-manager.js:902` 直接呼叫 `saveGame()`，未先驗證 `player && player.cls`。
6. **拆除 `mod-theme-lineage.js` 前置清障**：須先解除 `styles/client-shell.css` 內 **16 條依賴 `html.l1-theme` 的規則**，並清理 M1/M2 新增的 **150 個 `!important`**（`client-shell.css` 134 個、`windows.css` 16 個）。
7. **補齊真實結構存檔快照測試**：將 `tests/unit/v400-save-compat.test.mjs` 從假資料 `SIG1` 簽章測試擴充為涵蓋 `.testdata/` 真實存檔結構的快照比對守門。
