# 《放置天堂 HD-2D》v4.0 一體化重組架構計畫書（M0–M5.5 完成對帳版）

> **狀態（2026-12-26 對帳）**：M0–M5.5 已全數完成，還原點為標籤 `v4.0-stable`（`54aee7af9`）。本文是設計決策與落地結果的對照，不再是待辦清單；目前進度以 `HANDOFF.md` 為準。
>
> **現行檔案數**：`core/` 8、`ui/` 7、`data/` 2、`styles/` 8、`audio/` 1、`mod/` 15、`rpg/` 8、`js/` 34，根目錄外掛只剩 `afk-toggles.js`。`index.html` 載入 **75** 支腳本（v3.0 為 134 支），已到單元測試守的上限 75。
>
> **與原計畫的落差**：
> - 腳本數停在 75 支，沒有降到原訂的約 30 支。M3 採「方案 A」，不動原版 34 支 `js/`，`mod/` 也只退役 2 支。
> - `!important` 沒有趨近於 0：`styles/` 合計約 1,300 個，其中 `classic-theme.css` 約 800 個，承接自拆掉的 `mod-theme-lineage.js`。
> - 尚未做的實機項目：實體手機、整夜掛機長時測試。
> - `v4-unified` 還沒有上線：GitHub Pages 目前從 `private-mod` 分支發布。
>
> **標記**：`【已完成】`＝照計畫落地；`【做法改了】`＝目標達成但作法不同；`【未採用】`＝決定不做或尚無計畫。
>
> **定位宣言**：正式脫鉤上游鏡像包袱，從「三層疊床加掛版（135 支 JS、855 個 `!important`）」轉為**零建置、原生一體化的全螢幕經典 PC《天堂》HD-2D 客戶端**。
> **安全起點**：遠端 `mod` 的 `v3.0-stable`（`abc40340c`）是完整備份還原點；所有重組皆在獨立分支 `v4-unified` 推進。

---

## 1. 已拍板核心決策（不可妥協紅線）

| 面向 | 定案規格 | 結果（M0–M5.5 對帳） |
|---|---|---|
| **主畫面格局** | **全螢幕經典 PC《天堂》客戶端風格**：滿版 HD-2D 主舞台 ＋ 底部原廠雙龍血魔／聊天日誌／快捷列 HUD ＋ 右下暖羊皮系統鈕開啟**可拖曳多視窗**（支援並排、記憶位置、置頂、`Esc` 逐層關閉、右上角縮圖收納）。 | **【已完成／做法改了】** 沒有重寫 `index.html` 的三欄結構，改由 `ui/l1-window-manager.js` 掛 `html.l1-v4-client` 後動態搬移 DOM。關掉 `v4shell` 開關即退回原本三欄。 |
| **雙模式融合** | **雙引擎無縫共用同一主舞台與底部 HUD**：平時於滿版舞台呈現 23 座城鎮／野外放置戰場；進入 BOSS 討伐殿堂或手操試跑時，Phaser 2D 場景直接切進同一個主舞台並共用同一條底部雙龍 HUD 與統一音景。 | **【已完成／做法改了】** 桌機版以 `#mod-rpg-overlay.is-embedded` 嵌入 `#l1-rpg-stage`，透過 `L1_DOCK.setMode('idle'｜'rpg', adapter)` 與 `L1_AUDIO` 共用底座與音景；登入頁與手機保留回退路徑。 |
| **子系統完整度** | **100% 保留全原版系統**（血盟、攻城戰、PVP 競技場、抽卡、潘朵拉、遺物、寵物、召喚、任務、圖鑑、迷你賽狗），全數收斂進古典多視窗系統，絕不閹割既有進度。 | **【已完成】** 原版與外掛功能皆收進 10 個領域視窗，未閹割任何子系統。 |
| **存檔與技術底線** | **100% 無痛繼承 v3.0 正式存檔**（沿用 `SIG1` / `localStorage` 格式與 IndexedDB 快照）；**維持零建置純靜態原生架構**（無 React／Vite／打包工具，`Ctrl+F5` 即改即測）。 | **【已完成】** 維持零建置純靜態架構，`SIG1:` 格式未變；`tests/unit/v400-save-compat.test.mjs` 會讀 `.testdata/` 的 7 份真實存檔做驗章、往復與結構比對（沒有 `.testdata/` 的機器會略過這兩項）。 |
| **裝置與外掛收斂** | 桌機大螢幕（`1280×800～4K`）為主戰場，手機直式採精簡可收菜相容模式；76 支 `afk-*.js` 淘汰重複／舊三欄補丁、精華原生併入核心，70+ 零碎開關收斂為 **14 項直覺「遊戲設定」**。 | **【已完成】**（M3.2／M3.3）76 支 `afk-*.js` 收斂為 1 支 `afk-toggles.js`；手機層合為 `ui/mobile-compact.js`；玩家平常只看到 14 項設定，「進階：個別外掛開關」依 12/11 拍板保留為預設摺疊的逃生門。 |
| **野外舞台演進** | **分段演進**：先完成滿版經典客戶端殼、共用 HUD 與底層瘦身，再補齊野外分區 HD-2D 底圖，最後將滿版放置戰場升級為動態對陣演出。 | **【已完成】** M4 共 16 張分區底圖；M5 由放置端精靈與特效層呈現動態對陣，保留既有戰鬥節拍。 |

---

## 2. v4.0 系統架構藍圖

> 下圖是目標藍圖。實際上「無 monkey-patch」只達成一部分：`core/` 內多數區段仍沿用原外掛包核心函式的寫法，並保留各自的開關。怪物／裝備／掉落資料表也仍在 `js/`，沒有搬進 `data/`。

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

| 區塊 | 放置模式行為 | 2D 討伐殿堂模式行為 | 結果（M0–M5.5 對帳） |
|---|---|---|---|
| **左側圓徽狀態座** | 職業／名牌／城主皇冠、`LEV / EXP%`、`HP/MP/AC/MR/金幣`、月相條、音效／音樂雙鈕 | 即時同步同一角色（或試穿沙盒角色）數值與雙音景鈕 | **【已完成】** M2 另補 `formatCompactGold` 與 `minmax(0, 1fr)`／`overflow: hidden` 防撐爆處理。 |
| **中央雙龍血魔樑** | 即時反映血魔；點中央魔龍頭切換「掛機戰鬥／回城待機」 | 即時反映實戰血魔；點中央魔龍頭切換 `autoCombat` | **【已完成／做法改了】** 放置模式點魔龍頭改為「開啟 2D BOSS 討伐殿堂」；殿堂模式為切換自動鎖王／強攻。 |
| **中央聊天捲軸窗** | 原生承接「戰鬥日誌／系統日誌／世界頻道」三分頁＋發問輸入列（長矛拉桿捲軸） | 自動切至「戰鬥戰報即時流」並可切回系統／世界頻道 | **【做法改了】** 放置模式顯示戰鬥／系統／世界三分頁；「討伐」是第四個分頁，由 `L1_DOCK.setMode()` 切到殿堂模式時接管。 |
| **右側 2×4 快捷槽** | `[F1–F3]` 放置快捷動作：瞬移、回村、一鍵清倉、切換討伐殿堂、連衝工作台、自動補水開關等 | 自動切換為現有 `1–0` 職業實戰技能、紅水、綠勇雙速與自動戰鬥 | **【做法改了】** 快捷盤 `QUICK_PAGES`（F1 主力戰鬥／F2 補給與強攻／F3 隊伍號令與變身）用於殿堂模式；放置模式同一區塊改為「效率／戰利／殿堂」三頁掛機戰情。 |
| **底部 10 格系統鈕** | 計畫原案：**① 角色狀態 ② 裝備 ③ 背包 ④ 技能 ⑤ 隊伍與傭兵 ⑥ 血盟／社交 ⑦ 收藏與圖鑑百科 ⑧ 私人工作台 ⑨ BOSS 討伐殿堂 ⑩ 遊戲設定與選角** | 同左，實戰中隨時可查裝備／戰報／音景／離場回安全區 | **【做法改了】** `ui/l1-window-manager.js` 的 10 個視窗與 `ui/l1-dock.js` 的 10 格按鈕現在一對一：**`stats`／`bag`／`skill`／`community`／`journal`／`codex`／`assistant`／`equip`／`settings`／`system`**。原案的獨立「私人工作台」取消，配裝比較、強化試算、連衝、清倉、統計整合進各領域子分頁；討伐殿堂改由中央魔龍頭與「殿堂」分頁進入。 |

### 2.2 可拖曳多視窗互動規格（`ui/l1-window-manager.js`）
- **統一外框**：**【做法改了】** 古典視窗外框已原生化到 `styles/windows.css` 與 `styles/classic-theme.css`，`mod/mod-theme-lineage.js` 已於 M3.1 拆除，`html.l1-theme` 依賴已清零。`!important` 沒有跟著消失（見文首落差）。
- **經典多窗並排**：**【已完成】** 支援獨立開關、拖曳移動、點擊置頂、四邊夾限，可同時並排「狀態＋裝備」、「背包＋倉庫」。`equip` 與 `bag` 預設同側，開窗時由 `placeBesideOpenWindows` 自動錯開。
- **操作細節**：**【已完成】** 位置記憶於 `l1_v4_win_pos_v1`、`Esc` 依 `z-index` 逐層關閉、標題列含縮小至右上收納列與 `✕ 關閉`，系統／設定頁提供重設視窗位置。

---

## 3. 腳本瘦身與整併結果（原計畫目標約 30 支，實際 134 → 75 支）

### 3.1 實際目錄結構（純原生零建置）

```text
C:\lineage-hd2d\
├── index.html                  # 入口，載入 75 支腳本（三欄結構保留，由 l1-window-manager.js 動態搬進全螢幕殼）
├── afk-toggles.js              # 開關中樞與逃生門（最先載入、不可停用）；檔尾另有「非官方轉載橫幅」讓位
├── styles/                     # 8 支
│   ├── tokens.css              # 象牙古銀／暖暗岩／古銅金設計變數
│   ├── classic-theme.css       # 古典介面樣式（承接自 mod-theme-lineage.js）
│   ├── login-shrine.css        # 登入頁與選角神龕
│   ├── client-shell.css        # 滿版主舞台與雙龍 HUD
│   ├── windows.css             # 可拖曳多視窗
│   ├── l1-field-stage.css      # 野外動態戰場
│   ├── banner-offset.css       # 橫幅讓位
│   └── mobile-compact.css      # 手機層
├── data/                       # 2 支
│   ├── db-town-scenes.js       # 23 座安全區底圖、152 位 NPC 站位
│   └── db-field-scenes.js      # 16 張野外分區底圖對照（140+ 鍵名）
├── core/                       # 8 支
│   ├── game-settings.js        # 14 項遊戲設定＋「進階：個別外掛開關」
│   ├── mode-controller.js      # 放置 ⇄ 討伐殿堂切換（原案名 app-boot.js）
│   ├── save-engine.js          # 存檔壓縮、容量警示、整包備份、診斷
│   ├── offline-engine.js       # 離線結算、共用彈窗、省電
│   ├── world-systems.js        # 能力分解、遠古／遺物詞綴、找王避王、條列檢視
│   ├── items-economy.js        # 交易防呆、批次強化、倉庫擴充
│   ├── codex-service.js        # 掉落查詢、選角 16 格、木人場、賽狗場、PWA 對帳
│   └── wiki-codex.js           # 小百科
├── ui/                         # 7 支
│   ├── l1-window-manager.js    # 可拖曳多視窗管理
│   ├── l1-dock.js              # 共用底部雙龍 HUD
│   ├── l1-stage-idle.js        # 城鎮／野外舞台、NPC 名牌、首頁左欄入口
│   ├── l1-field-stage.js       # 野外站位、接敵與前後景深
│   ├── l1-field-fx.js          # 掉寶光柱、傷害數字分流
│   ├── l1-field-walk.js        # 借用 RPG 圖集的八向步態
│   └── mobile-compact.js       # 單一手機相容層（含裝置判準 L1_DEVICE）
├── audio/audio-engine.js       # L1_AUDIO 統一音景（js/17-audio.js、mod/mod-audio-fx.js 仍載入）
├── js/                         # 原版核心 34 支，v4 起可直接修改
├── mod/                        # 15 支擴充（統計、模擬器、智慧掛機、隊伍指揮、沙盒…），未搬進 core/
├── rpg/                        # Phaser 討伐殿堂 8 支腳本、圖集、43 張大底圖
└── sw.js / scripts/ / tests/   # 全目錄雙簽章、verify-all.mjs、冒煙測試；上游同步腳本封存於 scripts/legacy-upstream/
```

**原計畫中未採用的檔案**：
- `data/` 的 `anim-manifest.js`、`sfx-index.js`、`db-world.js`、`db-drops.js`、`db-siege.js`：對應資料仍在 `js/`（方案 A 不搬原版核心）。
- `core/` 的 `stats-combat.js`、`analytics-sim.js`、`automation-ai.js`、`sandbox-rules.js`：戰鬥仍在 `js/`，其餘仍在 `mod/`。
- `ui/` 的 `l1-windows-core.js`、`l1-windows-extra.js`：視窗組裝集中在 `l1-window-manager.js`。

### 3.2 原 76 支 `afk-*.js` 與 17 支 `mod/*.js` 處置清冊
> **結果：【已完成／做法改了】**（M3.1 `0d145a9fa`、M3.2 `9f742f85e`、M3.3 `ca87c903f`）。下表是**動工前的規劃**，留作設計脈絡；每支舊檔現在的位置請查 `docs/plugins.md` 的對照表。
>
> 實際結果與規劃的差別：
> - 57 支併入 6 支 `core/` 模組，10 支手機補丁併入 `ui/mobile-compact.js`，其餘收進 `game-settings.js`、`l1-stage-idle.js`、`afk-toggles.js` 或移除。
> - `afk-statlist`、`afk-eqlist`、`afk-invlist`、`afk-npclist`、`afk-junkmgr`、`afk-warehouse`、`afk-whbatch` 原訂淘汰，後來保留並併入 `core/`。
> - `afk-toggles.js` 原訂收進 `game-settings.js`，依「逃生門不可停用」原則保留為獨立地基。
> - `mod/` 只退役 `mod-theme-lineage.js` 與 `mod-ui-preset.js`，其餘 15 支照舊載入（含原訂淘汰的 `mod-shell-integrate`、`mod-comfort-ux`）。

| 處置類別 | 檔案數 | 清單與理由 |
|---|---|---|
| **直接淘汰退役** | ~30 支 | • 舊三欄／外觀補丁：`afk-skin`、`afk-banner`、`afk-nobanner`、`afk-statlist`、`afk-eqlist`、`afk-invlist`、`afk-npclist`、`afk-npclabel`、`afk-mobname`、`afk-notice`、`afk-syncinfo`、`mod-ui-preset`、`mod-shell-integrate`、`mod-comfort-ux`（能力拆解改原生寫入狀態窗）<br>• 已被 `mod/` 超越：`afk-analytics`、`afk-junkmgr`、`afk-warehouse`、`afk-whbatch`<br>• 零碎手機補丁（改由單一 `mobile-compact.{css,js}` 取代）：`afk-mobile`、`afk-backnav`、`afk-battlehud`、`afk-mapbar`、`afk-nozoom`、`afk-statusicon`、`afk-petui`、`afk-battlebuffs`、`afk-skillbar`、`afk-touchtip`<br>• 舊開關牆與覆寫巨獸：`afk-toggles`（收斂進 `game-settings.js`）、`mod-theme-lineage`（168 KB / 855 `!important` 原生寫入 `styles/` 與 `data/db-town-scenes.js`） |
| **原生併入 `core/`** | ~45 支 | • 存檔／效能瘦身：`afk-lzcache`、`afk-synccompress`、`afk-clanroster`、`afk-allyslim`、`afk-fullsave`、`afk-storage`、`afk-quotawarn`、`afk-reissueid`、`afk-diag`、`mod-writer-lock`、`mod-snapshots`、`mod-bench`<br>• 離線與省電：`afk-offline`、`afk-history`、`afk-powersave`<br>• 交易／強化防呆：`afk-locksafe`、`afk-sellguard`、`afk-buyercompat`、`afk-autobuy`、`afk-bmprice`、`afk-traditional`、`afk-enhtarget`、`afk-attrbatch`、`afk-cursebatch`、`afk-anyclass`<br>• 成長／詞綴／打王輔助：`afk-ancdrop`、`afk-relicaffix`、`afk-relicbatch`、`afk-relicguard`、`afk-relicvariant`、`afk-wpnfix`、`afk-retrial`、`afk-statpts`、`afk-trackinfo`、`afk-trackmaps`、`afk-bossavoid`、`afk-bossring`、`afk-mercguard`、`afk-squadsync`<br>• 查詢／工具／彩蛋：`afk-ui`、`afk-extradata`、`afk-dex`、`afk-wiki`、`afk-itemsearch`、`afk-training`、`afk-dograce`、`afk-toast`、`afk-notip`、`afk-dollcursor`、`afk-loadslots`、`afk-slotinfo`、`afk-pwa`、`afk-sw` |
| **重整為原生一等公民** | ~10 支 | `mod-analytics`、`mod-bag-core`、`mod-simulator`、`mod-smart-afk`、`mod-squad-cmd`、`mod-workbench`、`mod-assistant`、`mod-sandbox-rules`、`mod-audio-fx`、`mod-bootstrap` 轉為 `core/`、`ui/`、`audio/` 正式模組 |

### 3.3 精簡後的「遊戲設定」14 項原生開關（`core/game-settings.js`）
> **結果：【已完成】**（M3.2 `core/game-settings.js`）。使用者 12/11 拍板：前台收成 14 項設定，原本每支外掛的單獨開關不刪，收進預設摺疊的「進階：個別外掛開關」，某個模組壞掉時玩家仍能單獨關掉它（`CLAUDE.md` 逃生門原則不變）。`v4` 殼本身的逃生門是「全螢幕客戶端版面」（`v4shell`），關掉退回原本三欄。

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

| 階段 | 目標與核心交付 | 驗收門檻（Done 定義） | 結果（M0–M5.5 對帳） |
|---|---|---|---|
| **M0｜分家與地基解鎖** | 建立分支 `v4-unified`；封存 `sync-upstream` 相關腳本至 `scripts/legacy-upstream/`；更新 `CLAUDE.md`、`GEMINI.md` 與 `.claude/hooks/core-file-guard.mjs` 解除核心檔禁改枷鎖；新增「`SIG1` 正式存檔相容守門測試」基線。 | 分支就緒、既有 `verify-all` 全綠、存檔基線測試通過。 | **【已完成】**（`075b4b18e`；`sync-upstream.mjs` 於 M3.1 封存到 `scripts/legacy-upstream/`，真實存檔測試於 M2.6／M3.1 補齊） |
| **M1｜全螢幕客戶端原生殼 ＋ 可拖曳多視窗 ＋ 共用雙龍 HUD** | 建立 `styles/{tokens,client-shell,windows,login-shrine}.css`、`ui/l1-window-manager.js`、`ui/l1-dock.js`；重寫 `index.html` 打破三欄，讓 23 座城鎮與野外戰場滿版呈現、底部統一掛上原廠雙龍 HUD，並將所有原版分頁／倉庫／收集冊／工作台／NPC 窗無縫裝入可拖曳古典多視窗。 | `1280×800`、`1280×1080` 與 `390×844` 實機驗證通過：滿版城鎮點擊全 NPC 精準、可同時拖曳並排「背包＋倉庫」與「狀態＋裝備」、`Esc` 逐層關、`0 console.error`、舊存檔 100% 讀取正常。 | **【已完成／做法改了】**（`ba45f52a8`，收尾 `a54d234b2`）<br>• 未重寫 `index.html`，改為動態 DOM 搬移。<br>• `login-shrine.css` 於 M3.1 建立。<br>• 平板雙版面混搭、裝備與背包視窗重疊、立即存檔防呆皆已修復。 |
| **M2｜2D 討伐殿堂無縫融合 ＋ 統一音景** | 移除 `#mod-rpg-overlay` 獨立黑幕覆蓋層與重複 HUD：Phaser 2D 場景直接切進 `#l1-main-stage`，與放置端共用 `#l1-shared-dock` 與右上 Buff 條；合併 `17-audio.js`＋`mod-audio-fx.js` 成 `audio/audio-engine.js`；以 `core/app-boot.js`（`ModeController`）原生取代 `rpg-save-bridge.js` 心跳攔截。 | 城鎮 ⇄ 討伐殿堂切換無縫零跳動、雙模式共用底部雙龍 HUD 與快捷槽自動切換、BGM 淡入淡出無疊音、試穿沙盒與正式互通零污染。 | **【已完成／做法改了】**（`a3c3482ff`、`3d22894af`；M2.7 `752f3bdbd`；M2.8 共用戰術 `46858cf83`，標籤 `v4-m2.8`）<br>• `#mod-rpg-overlay` 未刪除（改加 `.is-embedded` 並保留回退）。<br>• `17-audio.js`、`mod-audio-fx.js`、`rpg/rpg-save-bridge.js` 仍載入；模式切換由 `core/mode-controller.js` 編排。 |
| **M3｜底層大掃除與檔案瘦身（135 → ~30 檔）** | 拆除 168 KB `mod-theme-lineage.js`（清光 855 個 `!important` 與 `MutationObserver`），城鎮 23 圖／152 NPC／去透明點擊牆原生寫入 `data/db-town-scenes.js` 與 `ui/l1-stage-idle.js`；淘汰 ~30 支過時外掛、將 ~45 支精華原生併入 `core/`（零 monkey-patch）、建立 `core/game-settings.js`（14 項設定）與單一 `ui/mobile-compact.js`；重整 `sw.js` 與 `verify-all.mjs`。 | 全站 JS 降至 ~30 支、`!important` 趨近於 0、`verify-all` 新基準與存檔相容測試 100% 通過、實機真實存檔全路徑 E2E 驗收通過。 | **【已完成／做法改了】**（M3.1 `0d145a9fa`、M3.2 `9f742f85e`、M3.3 `ca87c903f`，標籤 `v4-m3`）<br>• `mod-theme-lineage.js` 拆除、76 支 `afk-*` 收斂為 1 支、14 項設定與單一手機層上線。<br>• 收官時 `index.html` 為 72 支腳本，未達原訂約 30 支；`!important` 也未趨近於 0。 |
| **M4｜野外練功區分區 HD-2D 底圖大擴圖** | 以區域主題策略新增 8–10 張 `1600×900` HD-2D 野外大底圖（涵蓋古魯丁／奇岩深層地監、象牙塔、海音海底／地監、龍谷地監、傲慢塔中高層、夢幻之島、遺忘之島、雪壁／火山），寫入 `data/db-field-scenes.js` 覆蓋全遊戲絕大多數高頻練功區。 | 全批新底圖通過站立帶離線合圖審查、`verify-all` 與實機切圖驗收無誤。 | **【已完成】**（`91e3bc1e1`，標籤 `v4-m4`）新增 10 張，與既有 6 張共 16 張分區底圖，覆蓋 140+ 個練功區鍵名。 |
| **M5｜滿版放置野外戰場「動態演出升級」** | 在滿版 HD-2D 野外舞台上，將原版靜態卡片／左右擺拍升級為「主角＋傭兵＋寵物真實站位、近戰衝刺揮砍、遠程實體羽箭、原廠 `assets/fx/` 魔法特效與掉寶光柱」之動態放置演出（嚴守 100% 原版傷害與攻速節拍，省電檔位可切回極簡呈現）。 | `1280×800` 連續實機連拍驗證流暢自然、攻速與 DPS 與原版數值誤差為 0、省電檔位回退正常。 | **【已完成】**（`abf1a2937`，與 `v4-m4` 逐擊比對差異 0）<br>• M5.1–M5.2：站位、羽箭、掉寶與八向步態。<br>• M5.3：23 座城鎮 NPC 站位校正。<br>• M5.4：宣戰視窗、地圖資格同步、跨城倉庫。<br>• M5.5：發版前健檢與野外戰鬥精修（`c28fcb5f5`～`54aee7af9`，標籤 `v4.0-stable`）。 |

---

## 5. 關鍵風險與防呆機制

1. **原版 34 支核心與隱性全域相依**：**【已完成（階段策略落實）】** M1 先做「DOM 殼升級＋維持核心容器 ID」，沒有跟 M3 的檔案整併混在一起，異常時分得出是 UI 殼還是邏輯合併造成。M3 也不搬動、不整併原版 34 支 `js/`。
2. **存檔零損壞鐵律**：**【已完成】** `v400-save-compat.test.mjs` 以 7 份真實存檔做匯入檢查、重簽往復與結構比對；兩處「立即存檔」都改成角色已載入才呼叫 `saveGame()`。⚠️ 沒有 `.testdata/` 的機器會略過真實存檔測試，看到 `skipped` 不能當成驗過。
3. **2D 討伐殿堂效能與畫質不退化**：**【已完成】** 維持 `rpg/rpg-*-bundle.{png,json}`（單張 `<= 2048×2048`）與 `rpg/arenas/*.jpg` 離線預烘焙架構，切回放置模式時暫停 Phaser 場景釋放資源。
4. **隨時可安全退回**：**【已完成】** 遠端 `mod` 已鎖定 `v3.0-stable`（`abc40340c`）標籤，所有作業都在 `v4-unified` 分支進行，`private-mod`（目前的線上發布分支）維持在 v3.0，直到使用者確認 v4.0 驗收滿意。各里程碑另有 `v4-m2.7`～`v4.0-stable` 標籤可退回。

---

## 6. M1／M2 收尾項（全數結案）

開 M3 前列出的七項都已處理，留作決策紀錄：

1. **平板／橫向手機雙版面衝突**：桌機殼與手機層共用 `ui/mobile-compact.js` 的 `L1_DEVICE` 判準，兩者互斥，冒煙測試會擋。
2. **「村莊 NPC 條列式」蓋掉桌機城鎮底圖**：開關維持預設開，但只在手機／平板與三欄版面生效。
3. **裝備與背包視窗預設重疊**：開窗時自動貼到旁邊。
4. **逃生門機制**：`v4shell` 開關與「進階：個別外掛開關」皆已落地。
5. **「立即存檔」防呆**：角色已載入才會存檔。
6. **拆除 `mod-theme-lineage.js` 前置清障**：`html.l1-theme` 依賴已清零；`!important` 未清（見文首落差）。
7. **真實存檔快照測試**：已補（見 §5 第 2 條）。
