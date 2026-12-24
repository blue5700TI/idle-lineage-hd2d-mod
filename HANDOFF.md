# 交接筆記（Claude Code ⇄ Gemini 共用）

> **開工先讀這份；收工前更新它，跟該次改動一起 commit。**
> 只寫「下一位接手的人非知道不可」的事：做到哪、使用者做過的決定、下一步。
> 細節放 commit 訊息與 docs/，這裡只留指標。舊的「最近完成」超過 10 條就刪最舊的（git log 查得到）。

## 目前狀態（2026-12-24 · Gemini）

- 目前開發分支 **`v4-unified`**（由 `v3.0-stable` 標籤 `abc40340c` 分出）；遠端 `mod`（blue5700TI/idle-lineage-hd2d-mod）已同步 `v4-unified`（`ca87c903f`）及標籤 `v3.0-stable`、`v4-m2.8`（`be02ab518`）、`v4-m3`（`ca87c903f`）。
- **v4.0 M4（野外練功區分區 HD-2D 大底圖大擴圖：新增 10 張 `1600×900` 主題大底圖＋140+ 鍵名多對一映射＋零閃爍原生查表）已完成並本機提交**，版本 `1224-2218`，未推送遠端。下一步為 **v4.0 M5（滿版放置野外戰場「動態演出升級」）**，待使用者確認後啟動。
- 單元測試與簽章基準：**29 支檔案、198 項全過**（`node scripts/verify-all.mjs` 7/7 關 PASS、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-29246ce79ee4`、`git diff --check` 零空白錯誤）。因 `sw.js` 刻意不 `skipWaiting`，本機開 `http://127.0.0.1:8766` 檢視前請先關閉所有舊分頁，再開新分頁按 `Ctrl+F5`。

## 最近完成

- **v4.0 M4 野外練功區分區 HD-2D 大底圖大擴圖（1224-2218 · Gemini）**：
  - **10 張全新 `1600×900` 暗黑寫實 2:1 斜角分區大底圖（`rpg/arenas/field_*_hd.jpg`）**：新增深層地監（`deep_dungeon`）、象牙塔（`ivory_tower`）、海音水下／伊娃王國（`heine_water`）、龍之谷深處地監（`dragon_dungeon`）、傲慢之塔中高層（`pride_upper`）、歐瑞雪原與冰晶雪壁（`oren_snow`）、風木荒漠與蟻洞沙窟（`desert_ant`）、夢幻之島秘境（`dream_island`）、遺忘之島與海賊荒岸（`forgotten_island`）、拉斯塔巴德／魔族暗黑聖殿（`dark_citadel`）；全 10 張皆通過中央 `35%–70% × 42%–82%` 戰鬥站立帶離線疊合總覽圖逐張目視體檢。
  - **多對一主題映射與 `O(1)` 零閃爍查表（`data/db-field-scenes.js`、`ui/l1-stage-idle.js`、`js/13-shop-save.js`、`ui/l1-dock.js`）**：連同既有 6 張構成 **16 大區域主題圖庫**，覆蓋全遊戲 **140+ 個**高頻野外／地監／高塔／副本檔名鍵；於 `js/13-shop-save.js` `applyAreaBackground()` 改為原生同步查表並直接觸發 `L1_DOCK.syncStageAmbientBackdrop()`，徹底根除 `updateUI()` 重寫舊圖與 `#l1-stage-ambient` 之間的閃爍競態，並保留 `l1_stage_idle` 逃生門可逆還原。
  - **驗證**：新增 `tests/unit/v400-m4-field-backdrops.test.mjs`（驗證 16 張 JPEG 實存與 SOF 尺寸 `1600×900`、130+ 鍵名與精準查表可逆性），雙簽章與 `verify-all.mjs` 7/7 關全過（29 支、198/198、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-29246ce79ee4`）；無頭 Chrome 載入 `.testdata/` 真實存檔於 `1920×977` 實機連切全 10 大新區域地圖全數 `visible: true, matched: true`（`0 pageerror`、`0` 筆 HTTP 404），並親眼目視通過象牙塔 6F、伊娃王國、傲慢之塔 51~60F 與歐瑞雪原實戰截圖。**未實機驗證**：實體手機、整夜掛機。

- **v4.0 M3.3 57 支 `afk-*` 精華原生整併進 6 支 `core/` 模組 × M3 大掃除收官（1220-0330 · Gemini）**：
  - **6 支原生核心模組（均採 UMD 雙寫＋`try/catch`＋完整保留各自 `AFK_TOGGLES` 逃生門）**：
    - `core/save-engine.js`（`L1_SAVE_ENGINE`，9 支：`lzcache`、`synccompress`、`clanroster`、`allyslim`、`storage`、`fullsave`、`quotawarn`、`reissueid`、`diag`）；
    - `core/offline-engine.js`（`L1_OFFLINE_ENGINE`，5 支：`ui`、`extradata`、`offline`、`history`、`powersave`）；
    - `core/world-systems.js`（`L1_WORLD_SYSTEMS`，18 支：`statpts`、`statlist`、`mercguard`、`squadsync`、`ancdrop`、`relicaffix`、`relicbatch`、`bossavoid`、`bossring`、`invlist`、`eqlist`、`npclist`、`trackinfo`、`trackmaps`、`relicguard`、`wpnfix`、`relicvariant`、`retrial`）；
    - `core/items-economy.js`（`L1_ITEMS_ECONOMY`，13 支：`autobuy`、`junkmgr`、`bmprice`、`enhtarget`［順手修正註解 1 處禁用詞］、`attrbatch`、`cursebatch`、`sellguard`、`anyclass`、`locksafe`、`buyercompat`、`traditional`、`warehouse`、`whbatch`）；
    - `core/codex-service.js`（`L1_CODEX_SERVICE`，11 支：`slotinfo`、`loadslots`［保留 `BAR_DATA_URI`］、`dex`、`training`、`itemsearch`、`toast`、`notip`、`dollcursor`、`dograce`、`pwa`［保留 `MOD_RPG.getKeepUrls`］、`sw`）；
    - `core/wiki-codex.js`（`L1_WIKI_CODEX`，獨立原生小百科，原 450 KB `afk-wiki.js`）。
  - **根目錄大瘦身與守門更新**：刪除 57 支已整併之 `afk-*.js`（根目錄 76 支 `afk-*.js` 僅留逃生門地基 `afk-toggles.js`），`index.html` `<script>` 總數由 140 支降至 **72 支**；更新 `scripts/verify-all.mjs` 第 4/7 關與第 7/7 關錨點指向 `core/codex-service.js`，新增 `tests/unit/v400-m33-core-consolidation.test.mjs`。
  - **驗證**：雙簽章與 `verify-all.mjs` 7/7 關全過（28 支、196/196、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-a46adab4c4f8`）；無頭 Chrome 載入 `.testdata/` 真實存檔完成 `1920×977` 全路徑實測（6 支 `core/` 全掛載、掉落圖鑑彈窗開關、共用倉庫 656 件＋可穿篩選／紅底／批次擴充、條列背包 691 件＋搜尋＋廢品標記、說話之島港口野外實戰＋立即存檔＋重載後角色與 656 件倉庫 100% 無損保留）並目視通過倉庫與背包截圖（`0 pageerror`、`0` 筆 HTTP 404）。**未實機驗證**：實體手機、整夜掛機。

- **v4.0 M3.2 14 項原生設定（含逃生門）× 單一手機相容控制器 × 淘汰 19 支舊補丁（1220-0320 · Gemini）**：
  - **原生設定引擎（`core/game-settings.js`、`ui/l1-window-manager.js`、`styles/windows.css`、`styles/classic-theme.css`）**：落地 `v4-architecture-plan.md §3.3` 定案之 14 項直覺「遊戲設定」（音效音樂、離線 24h、三段畫質連動省電、遊戲內即時切換特效／傷害數字／怪物名稱顯示模式、自動買水、避王找王、賣裝上鎖保護、遠古遺物、傳統衝裝、跨職穿戴、智慧掛機、存檔同步壓縮、提示框／娃娃光點、視窗佈局與存檔工具箱），並嚴守 12/11 逃生門拍板保留預設摺疊之「進階：個別外掛開關（逃生門）」（`v4shell` 獨立置頂，沿用既有 `afk_toggle_*` 鍵位零遺失）；同時原生吸收 `mod/mod-ui-preset.js`（保留 `window.MOD_UI_PRESET` 與 `mod_classic_ui_preset_v1` 相容）與 `afk-mobname.js`（提供 `window.AFK_SETTINGS` 與 `data-afk-mobname` 樣式）。
  - **單一手機相容控制器（`ui/mobile-compact.js`、`styles/mobile-compact.css`）**：整併 10 支零碎手機補丁（`afk-mobile`、`afk-backnav`、`afk-battlehud`、`afk-mapbar`、`afk-nozoom`、`afk-statusicon`、`afk-petui`、`afk-battlebuffs`、`afk-skillbar`、`afk-touchtip`），頂部統一定義 `window.L1_DEVICE`（`isMobileViewport`／`shouldUseDesktopClient`）與 `ui/l1-window-manager.js` 100% 數學互斥（絕不讀 `body.m-mobile`），並完整保留 10 個子模組獨立逃生門與 `window.__afkm` 相容介面。
  - **有效功能原生收編與淘汰 19 支舊檔**：將 `afk-npclabel`（村莊名牌防出界）、`afk-syncinfo`（首頁原作者署名與版號）與 `afk-skin`（首頁左欄 `#afk-plugin-panel` 收納重排，移除廢棄雲朵徽章與跑馬燈死碼）原生收編進 `ui/l1-stage-idle.js` 與 `styles/login-shrine.css`；正式刪除 10 支手機補丁與 9 支過時／已收編補丁（`index.html` `<script>` 數由 140 降至 123 支）；城鎮倉庫與廢品記憶強化（`afk-warehouse`、`afk-whbatch`、`afk-junkmgr`）留待 M3.3 原生併入 `core/items-economy.js` 不閹割。
  - **守門與驗證**：擴充 `scripts/check-dom-ids.mjs` 與 `scripts/check-toggle-deadend.mjs` 納管 `core/`、`ui/`、`audio/`、`data/`，新增 `tests/unit/v400-m32-settings-mobile.test.mjs`，雙簽章與 `verify-all.mjs` 7/7 關全過（27 支、194/194、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-d21fed630395`）；無頭 Chrome 載入 `.testdata/` 真實存檔完成 `1920×977`（14 項設定與逃生門摺疊／展開、`v4shell` 置頂）、`820×1180`（平板直拿 100% 互斥）、`390×844`（手機收菜與原生樣式作用域）及 `1280×800`（關閉 `v4shell` 退回原版三欄逃生門）實機截圖目視驗收（`0 pageerror`、`0` 筆 HTTP 404）。**未實機驗證**：實體手機、整夜掛機。

- **v4.0 M3.1 拆解 `mod-theme-lineage.js` × 場景資料與舞台原生化 × 樣式解耦（1219-0149 · Gemini）**：
  - **場景資料表原生化**：自 `mod/mod-theme-lineage.js` 抽離 23 座城鎮 HD 底圖／152 名 NPC 站位／雙流浪收購站位與量測基準至 `data/db-town-scenes.js`（`L1_TOWN_SCENES`），6 張野外 HD 底圖抽離至 `data/db-field-scenes.js`（`L1_FIELD_SCENES`），皆為 UMD 無條件雙掛且零讀寫 `localStorage`。
  - **放置舞台控制器原生化（`ui/l1-stage-idle.js`）**：建立 `L1_STAGE_IDLE`，承接城鎮／野外底圖同步、NPC 站位與職業分色、名牌防重疊、流浪收購去透明點擊牆與前導 Emoji 清理；移除原本全頁 `document.body` 的重型 `MutationObserver`，改為精準監聽 `#town-npc-map`、`#battle-view` 與固定標題容器。
  - **樣式解耦與巨獸退役**：抽出 `styles/login-shrine.css`（登入頁與選角石雕神龕）與 `styles/classic-theme.css`（全站象牙古銀石板基底，載於 `styles/client-shell.css` 之前，自動補齊 `../` 相對資源路徑），徹底移除 `styles/client-shell.css` 內 22 處 `html.l1-theme` 依賴與 `mod/mod-audio-fx.js` 4 處前綴；正式退役刪除 164.8 KB `mod/mod-theme-lineage.js`（清光原檔 855 個 `!important`）並封存 `scripts/sync-upstream.mjs` 至 `scripts/legacy-upstream/sync-upstream.mjs`。
  - **驗證**：更新 `v300-lineage-ui`、`v300-rpg-theme`、`v300-shell-integrate`、`v400-hud-and-parity` 並於 `v400-save-compat` 新增 M3.1 真實存檔完整結構與零污染守門（26 支、191/191、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-f69977666ca1`）；無頭 Chrome 載入 `.testdata/` 真實存檔於 `1920×977` 實機驗收登入主選單、選角神龕、說話之島 1600×900 鎖定避讓城鎮、說話之島港口野外戰鬥與 2D 討伐殿堂選王畫面並逐張目視截圖確認無退化（`0 pageerror`、遊戲資源 `0` 筆 404）。**未實機驗證**：實體手機、整夜掛機。

- **M2.8 城鎮原畫鎖定 1600×900、視窗動態避讓 × 原廠縱向無字 32px 增益列（1213-1722 · Gemini）**：
  - **城鎮原畫不超限放大＋板岩留白＋視窗動態避讓（`ui/l1-dock.js`、`styles/client-shell.css`）**：`computeTownCoverLayout` 增設 `nativeW=1600` 上限與 `offsetX`/`offsetY` 支援，大螢幕鎖定原生 `1600×900` 清晰居中不再模糊放大；#l1-stage-ambient[data-ambient-mode="town"] 改鋪與底部底座一致之 `l1_slate_tile_hd.png?v=l1hd3` 深色板岩紋理並移除四邊模糊遮罩，留白方向補上古銅細框收邊；新增 `collectTownNpcPoints`（實測各 `.town-npc` 與 `.tn-label` 寬高）、`collectStageObstacleRects` 與 `chooseTownLayoutAvoiding`，依 `#l1-win-community`、`#l1-buff-bar-win` 與 `#map-view-panel > .panel-header` 動態平移／微縮（下限 `0.82*fitW`），並於 `syncBuffBarVisibility` 與拖曳結束觸發重算。
  - **原廠 32×32 縱向無字增益列（`ui/l1-dock.js`、`styles/client-shell.css`、`styles/windows.css`）**：#l1-buff-bar-win 移至 `top: 10px; right: 10px;`（縮小視窗收納列 `#l1-win-tray` 避讓至 `right: 52px;`）；預設改為 `vertical: true`（`orientExplicit: false` 兼容舊存檔）搭配 `flex-flow: column wrap-reverse; gap: 2px;`，右鍵切換「切換為橫向排列／切換為縱向排列」；`classic` 尺寸全面清空 `syncBuffCountdownBadges()` 秒數角標文字並移除圖示陰影，僅保留滑鼠懸停原生提示查看剩餘秒數。
  - **驗證**：更新 `tests/unit/v400-hud-and-parity.test.mjs` 並獨立新增 `v4.0 Town Avoid` 測試，雙簽章與 `verify-all.mjs` 7/7 關全過（26 支、190/190、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-5c1cf0be9317`）；無頭 Chrome 連 `127.0.0.1:8766` 載入 `.testdata/` 完成 5 視口（`1920×977`/`1920×1080`/`1280×800`/`1150×1050`/`1075×900`，`mapW <= 1600px`）及全 23 城於 `1920×977` 與 `1150×1050` 自動掃描（皆 `over1600=false`、`0` 筆裁切、`0` 筆與 `#l1-win-community`／`#l1-buff-bar-win` 重疊）、縱向 1 欄 16 顆 `32×32` 圖示 `cdTexts=[]`（`0 pageerror`、`0 HTTP>=400`），並逐張目視檢視截圖確認分離乾淨。**未實機驗證**：實體手機、整夜掛機。

- **M2.8 城鎮動態裁切滿版 × 右上常駐單排精簡 32px 原圖增益列（1213-1612 · Claude）**：
  - **依 NPC 站位動態放大裁切（`ui/l1-dock.js`、`styles/client-shell.css`）**：新增純函式 `computeTownCoverLayout` 與 `collectTownNpcBounds`／`syncTownCoverLayout`，在維持 `16:9` 原比例且將每座城鎮可見 NPC＋名牌安全納入可視框內的前提下最大化放大裁切並將 `--town-map-{w,h,x,y}` 寫入 `#town-view`（防迴圈），僅於殘邊方向施加柔化遮罩（全滿版無遮罩）。`1920×1080`／`1150×1050`／`1075×900` 說話之島達 100% 滿版（`bandX=0, bandY=0`），`1920×977` 最大化瀏覽器下 19/23 座城鎮 100% 滿版、說話之島僅餘單側 `71px` 窄柔邊。
  - **右上常駐單排精簡 32px 增益列（`ui/l1-dock.js`、`styles/client-shell.css`）**：預設尺寸改為 `classic`（`32×32` 原圖、去額外外框與漸層倒數黑帶）、單排由右往左（`max-width: calc(100vw - 330px)`）、僅剩 `<= 60` 秒時顯示簡短秒數（`<= 10` 秒暖橘提示字色），右鍵選單首鈕改為 `原尺寸 32`。
  - **驗證**：新增 `v4.0 Town Cover` 單元測試，雙簽章、`verify-all.mjs` 7/7 關全過（26 支、189/189、`FORBIDDEN_HITS=0`）；獨立無頭 Chrome 連 `127.0.0.1:8766` 載入 `.testdata/` 完成 5 視口（`1920×977`/`1920×1080`/`1280×800`/`1150×1050`/`1075×900`）與全 23 城實機切換自動掃描（`1920×977` 及 `1150×1050` 皆 `0` 名 NPC／名牌遭裁切）、16 顆圖示單排 32px 與 `<=60s` 角標驗收（`0 pageerror`、`0` 筆新 404）。**未實機驗證**：實體手機、整夜掛機。

- **M2.8 實機回饋修復：下拉選單重複箭頭根治 × 高／方螢幕城鎮上下 100% 滿版（1213-1406 · Gemini）**：
  - **修復下拉選單重複箭頭（`styles/windows.css`）**：將組隊／技能／戰術內所有 `select`（`.l1-squad-quick-tactic`、`.l1-skill-tactic-sel`、`.l1-ally-skill-sel`、`.l1-tactic-sel` 等）由 `background` 簡寫改為 `background-color` 並明定 `background-repeat: no-repeat !important;` 與 `padding-right: 24px !important;`，根治 hover 時 `mod-theme-lineage.js` 的 `selectArrow` 水平平鋪一整排問題。
  - **高／方螢幕城鎮上下 100% 滿版（`styles/client-shell.css`）**：解除 `#town-npc-map` 鎖死 `aspect-ratio: 16/9` 與 `margin: 0 auto` 靠左退化，改為由 `#town-view` 對稱置中（`margin: 0;`）且高度撐滿 `100%`、`--town-map-width` 上限 `106vw`＋僅左右邊緣柔化遮罩，消滅 `1150×1050` 等方型視窗上下模糊黑帶並保最右 `拉比安尼 製作` 完整入鏡。
  - **驗證**：雙簽章、`verify-all.mjs` 7/7 關全過（26 支、188/188、`FORBIDDEN_HITS=0`）；獨立無頭 Chrome 連 `127.0.0.1:8766` 於 `1150×1050` 實機 `hover` 戰術／技能／戰術頁全數 `select` 驗證 `no-repeat` 單箭頭並目視確認城鎮上下滿版零黑帶（`left: -34`、`拉比安尼` `right: 1073 < 1150`），同步驗過 `1280×800` 與 `1920×1080`（`0 pageerror`、`0` 筆新 404）。**未實機驗證**：實體手機、整夜掛機。

- **M2.8 實機試玩介面精修：城鎮上下延展去硬切線 × 42px 狀態列 × 組隊／技能／戰術簡化整合（1213-1355 · Gemini）**：
  - **城鎮全幅景深延展與四邊柔化（`styles/client-shell.css`）**：移除城鎮模式 `#map-view-panel.has-l1-ambient-town` 頂部 `38px` 留白並改寫 `#l1-stage-ambient[data-ambient-mode="town"] .l1-ambient-img`（刪除上下鏡像翻轉拼貼規則，改為同方向全幅 `cover` 模糊景深延伸），大幅減輕上下暗幕並補齊 `#town-npc-map` 四邊柔化遮罩，消除紅框處上下黑帶與水平硬切線。
  - **右上狀態圖示放大預設 42px（`ui/l1-dock.js`、`styles/client-shell.css`、`tests/unit/v400-hud-and-parity.test.mjs`）**：預設尺寸由 `classic (32px)` 改回 `lg (42px)`，右鍵選單調整為 `小 32 / 中 36 / 大 42 / 特大 48` 並以 `sizeExplicit` 區分自動升級與手動選擇。
  - **組隊視窗簡化與一體整合（`js/10-ui-tabs.js`、`ui/l1-window-manager.js`、`styles/windows.css`）**：
    - 「隊伍」頁頂部新增單行「戰術快切條」（原版自由／6 套戰術＋自動徽章＋`細調` 直達鈕），隊員卡片標頭改為單行 Flex 並整合個別指令標籤與直切「技能」頁展開該員的 `技` 鈕；
    - 「技能」頁改為「手風琴單卡展開＋統一古銅炭岩表單＋預設折疊之自動維持技能（含已開數量與全開／全關）」，調整 `community.wideWidth` 為 `392`；
    - 「戰術」頁精簡為單行總開關（點選任一戰術磚自動開啟接管）＋ 2×3 簡明副標磚 ＋ 預設折疊「進階策略」與「個別隊員指令」。
  - **驗證**：雙簽章、`verify-all.mjs` 7/7 關全過（26 支、188/188、`FORBIDDEN_HITS=0`）與獨立無頭 Chrome 連 `127.0.0.1:8766` 載入 `.testdata/` 真實存檔完成 `1075×900`（隊伍／戰術／技能／全開全關／快切聯動）、`1280×800` 與 `1920×1080` 截圖目視驗收（`0 pageerror`、`0` 筆新 404）。**未實機驗證**：實體手機、整夜掛機。

- **M2.8 深度稽核缺口修復與實機端對端複測（1213-1156 · Gemini）**：
  - **純決策與儲存／日誌契約（`mod/mod-squad-cmd.js`）**：修正 `getMemberCapabilities` 移除不存在的 `sk_knight_iron_guard`/`sk_warrior_taunt` 與虛構旗標，改讀 `TEAM_AURA_SKILLS`/`TEAM_SHARE_BUFFS`/`DISPEL_SKILL_IDS`/`GUARD_SKILL_IDS` 真實鍵名並驗證自動啟用開關與排除吸血攻擊技；實作 `persistStatusByScope` 隔離角色損毀警告不跨角殘留；統一自訂模式 `priorityRescue`/`reserveMpPct` 單一真相並繼承起點值；新增 `markManualTemplateLogged` 與 `initialized` 根治手動切模板重複印日誌；安全區狀態摘要即時清除殘留野外 `autoRule`；`buildIdleSnapshot()` 納入 `necroSkeletonList`。
  - **放置端全路徑與生命週期清理（`js/06-status-allies.js`、`js/23-summons.js`、`js/11-world-map.js`、`js/13-shop-save.js`）**：補齊 7 處漏網 `getTarget()`（魔杖共鳴補償、立方 `mrdown`、粉碎能量、固定異常、屠宰者、心靈破壞、魔力奪取）；`allyMaintainBuffs` 改為待命時照常遞減 Buff 秒數／變身且僅擋新增施放並檢查保留魔力；補齊 `shareTeamBuffs` 保留魔力與心靈破壞 `mpDmgPct` 估算；落實高壓續航／優先救援先補血再淨化或 HoT；修正純支援／呼喚盟友行為與 `necroSkeletonTick` 戰術接入；`changeMap`／`loadGame` 清空戰術暫態與快取。
  - **2D 討伐殿堂與經典／手機介面補完（`rpg/rpg-combat.js`、`rpg/rpg-scene.js`、`ui/l1-window-manager.js`、`index.html`、`js/10-ui-tabs.js`、`styles/windows.css`、`mod/mod-shell-integrate.js`、`mod/mod-workbench.js`）**：殿堂補齊 `uidToStableId` 對照、手動待命停補血、同伴獨立 `effMode` 牽引上限、護衛不重設既有合法目標與 `cycleHallTacticManualOrAuto`（切過待命再點或右鍵恢復自動）；戰術 UI 消除自訂重複欄位、護衛排除自身、修復每秒自動刷新 `commSt.subTab === 'tactic'`（消滅 `domWinMap` 錯誤），並於手機／非 `v4shell` 新增黑鐵古銅「戰術」頁籤（區分 `戰績換裝` 與 `戰術` 雙頁無衝突）。
  - **驗證**：新增 `tests/unit/v400-m28-tactics.test.mjs` `M2.8-Audit1`~`M2.8-Audit5` 與修正 EOF 空行，雙簽章與 `verify-all.mjs` 7/7 關全過（26 支、188/188、`FORBIDDEN_HITS=0`）；獨立無頭 Chrome 連 `127.0.0.1:8766` 載入 `.testdata/` 實測 `1075×841`（去重單筆日誌、待命不攻且 Buff 照減、純支援法師治療且不攻、保留魔力 30% 攔截一般施法／HP ≤ 25% 救援放行、自動切換即時刷新狀態卡、回村清暫態、SIG1 無 `_lastVictimId`、Slot 1 損毀不污染 Slot 4、逃生門不重置冷卻、以及免費練習 2D 殿堂實戰切換「護衛 → 手·待命 → 護衛」恢復自動）、`1024×600` 與手機 `390×844` 戰術頁切換（`0 pageerror`、遊戲資源 `0` 筆 404，僅 Browser 自動對 `/favicon.ico` 回 404）。**未實機驗證**：實體手機、整夜掛機。

- **M2.8 戰術與技能頁介面整合精修（1213-0202 · Gemini）**：依使用者回饋維持「隊伍／技能／戰術」三頁並職責整合——戰術頁 6 套模板收斂為 2×3 精簡金屬磚（一屏直接露出「策略與聯動設定」），個別隊員指令收成精簡單行速覽並補上 `Lv.` 與 `#槽位` 區分同名角色；「技能」頁每位傭兵卡片標題列右側直接整合戰術指令下拉（與戰術頁雙向即時同步），且當放置聯動採用「跟隨模板」治療線時於治癒魔法下方顯示暗金接管提示而不改寫 `_healHpPct`。通過雙簽章、`verify-all.mjs` 7/7 關（183/183）與獨立無頭 Chrome `1075×841` 雙頁截圖驗收（`0 pageerror`）。

- **M2.8 共用隊伍戰術系統（A/B/C 三階段，1213-0150 · Gemini）**：
  - **階段 A（純決策引擎與放置傭兵接入）**：於 `mod/mod-squad-cmd.js` 實作無 DOM／無副作用純決策函式 `evaluateTacticsDecision`、`canSpendMpForSkill`、版本化按「模式 × 角色穩定身分」隔離儲存（`mod_squad_tactics_prefs_v2_*`，沙盒獨立、設定損毀安全回退、只讀舊模板作初值）、5 模板＋自訂、保留魔力與優先救援（HP ≤ 25% 緊急動用保留量）以及每秒一次自動切換與 5 秒遲滯解除；接通 `js/06-status-allies.js`（目標覆寫不污染玩家目標、治療門檻來源沿用隊員／跟隨模板且絕不寫回 `_healHpPct`、等值比較 `pct <= thr`、治療線 0 停用、待命與支援不主動攻擊）、`js/04-combat-attack.js`（記錄非存檔威脅來源 `_lastVictimId`）與 `js/13-shop-save.js`（SIG1 副本剝除 `_lastVictimId`）。
  - **階段 B（寵物、召喚獸與 2D 討伐殿堂個別指令接入）**：接通 `js/22-pets.js`（待命／目標／保留魔力）與 `js/23-summons.js`（臨時召喚指令只留記憶體不落盤、離場即清；城堡護衛保留原行為）；擴充 `rpg/rpg-combat.js`（`set_tactic_profile`、`clear_manual_tactic`、不重設既有目標、手動即時指令優先、等值治療線與 0 停用）與 `rpg/rpg-scene.js`（攜帶 `stableId`/`sourceHealHpPct`、進場與每秒同步戰術意圖、沙盒獨立與勝敗清除暫態）。
  - **階段 C（經典戰術介面與驗證）**：翻新 `ui/l1-window-manager.js` 的 `renderTacticBody` 與 `styles/windows.css`（黑鐵古銅石板生效摘要卡、5 模板＋自訂參數編輯、首次升級預設關閉「套用於放置」與「自動切換」、治療門檻來源、保留魔力比例、個別隊員指令列與缺乏能力停用原因、無隊員顯示「等待隊員加入」，並修正 `<input>` `blur`/`change` 同步重繪 DOM 競態）；新增 `tests/unit/v400-m28-tactics.test.mjs`（8 項全過），通過雙簽章與 `verify-all.mjs` 7/7 關（26 支、183/183）。以獨立無頭 Chrome 連 `127.0.0.1:8766` 載入 `.testdata/` 真實存檔副本（不動使用者內建瀏覽器第 6、7 格）驗收 `1075×841`（3 名真實傭兵：法師／妖精／騎士，含騎士支援停用、野外待命不攻擊與跟隨模板攻擊冷卻推進、重載保留、換角隔離、外掛開關回退）、`1024×600` 與 `390×844`（`0 pageerror`、新資源 `0` 筆 404）。實體手機與整夜掛機仍待驗證。

- **1213-0116** 左側組隊僅保留隊伍、技能、戰術。血盟與競技移至戰績與社交（Alt+J），同時修正開其他視窗時隱藏隊伍內容的問題。

- **1213-0105** 增益列預設經典 32px，每排 10 個，移入才顯示倒數。保留 36/42/48px 常駐倒數選項。在 1075×841 以第 6、7 格測試副本確認。內建瀏覽器已修正選檔元件，使用者只要第 6、7 格，勿再匯入其他角色。

- **M2.7 桌面介面精修（1212-2359）** 共用石板標題、金屬頁籤和按鈕，組隊高度收緊、經驗條放大、套裝光效限於底邊。狀態圖示調整倒數與預設位置。村莊以相同地圖比例鏡射延伸背景，NPC 座標不變。實體手機及整夜掛機仍待驗證。

- **M2.6 真實存檔驗收（1212-2347）** 透過 8766 的獨立 Chrome 工作階段匯入 7 份 SIG1，共用資料取第 7 格。已驗過逐格登入、野外、儲存和重載、倉庫 656 項分類與存取、9 隻寵物與出戰、裝備重算、王族 3 名傭兵、單人正式討伐勝敗結算及返回。修復本尊未組隊時誤帶沙盒隊友、經驗門檻錯用副本表、空隊提示與 NPC 關閉鈕遭遮擋、特效蓋住浮窗。新增本機私有存檔驗章、匯入格式與欄位往復測試，無夾具時跳過。掛機僅量測 183 秒及離線 1 分鐘，未驗證整夜或實體手機。保留殿堂原有人數上限（傭兵 3、寵物 2、召喚 3）。

- **M2.5 介面精修（本機 1212-1435）** 使用者希望保留原廠質感。沿用古銀、暗金與石板素材，組隊頁依人數調整高度，手動尺寸優先。修正窄版日誌換列、手機導覽延遲、地圖選單遮擋、返回雙欄時篩選消失。修正舊存檔頭像、NPC 陰影、怪物登場與八方向疊圖路徑。獨立 Chrome 測試存檔驗過 390、821、906、1180、1280 寬度來回切換、野外擊殺與重載保留位置尺寸，最後一輪無 404 或頁面錯誤。未測實體手機。待使用者看過畫面再決定備份與 M3。

- **（`v4-unified` · Gemini）v4.0 右側 42px 狀態列切換尺寸 × 左側原廠常駐可移動三向縮放組隊視窗（`#l1-win-community`）**：
  - **左側原廠常駐完整組隊窗（`ui/l1-window-manager.js`、`styles/windows.css`、`ui/l1-dock.js`）**：進遊戲登入（`#game-screen` 顯示且非 2D 殿堂）後由 `syncPinnedWindows()` 自動常駐於左側 `[12, 48]`（選角／標題頁與 2D 殿堂自動隱藏，`Esc` 不誤關常駐窗）；標題列精簡為 `組隊`＋即時人數徽章 `#l1-comm-party-count`（`單人` / `N員`）、原地 `26px` 收折／展開（`─`/`＋`）與 `✕` 取消常駐（第 5 顆系統鈕可重喚）；取消 `is-compact-mode` 改為原廠半透明骨銀雙線細框＋5 平級直達頁籤（`隊伍`/`技能`/`戰術`/`血盟`/`競技`）並隱藏 `#squad-panel > .panel-header` 與 `#squad-body > div:first-child` 重複結構，所有 `.l1-win` 補齊右緣 `.l1-win-resize-e`、底緣 `.l1-win-resize-s` 與右下 `.l1-win-resize` 三向縮放（最小 `236×180`）及位置／尺寸／收折／釘選持久化（`l1_v4_win_pos_v1`）；修正切至 `戰術`/`血盟`/`競技` 時主迴圈 `renderSquadPanel()` 清掉 inline 樣式殘留問題（`#squad-panel.hidden { display: none !important; }`）。
  - **右側狀態列圖示放大與清晰倒數（`ui/l1-dock.js`、`styles/client-shell.css`）**：`BUFF_ICON_SIZES = { md: 36, lg: 42, xl: 48 }` 預設放大至 `42×42px`（無握把，左鍵本體直拖），右鍵選單 `#l1-buff-ctx-menu` 頂部新增「`中 36` / `大 42` / `特大 48`」切換＋直橫排＋歸位＋隱藏（雙擊左下 `#l1-status-card` 恢復），倒數角標 `.l1-buff-cd` 提升至 `11px` 粗體深描邊；`#l1-shared-buff-dock` 同步避讓至 `top: 176px`。
  - **驗證**：更新 `tests/unit/v400-hud-and-parity.test.mjs`，雙簽章與 `verify-all.mjs` 7/7 關全過（25 支、171/171、`FORBIDDEN_HITS=0`、`code-0d9a0d41779e`）；於 `1920×1080` 以 Page 1 Slot 4（Lv.84 王族＋2 協力傭兵）兩輪實機驗收並親眼檢視 5 張截圖：進遊戲自動常駐、`42×42px` → 右鍵切換 `48×48px` → 直拖位移歸位、右緣拉大 `450px` 再右下角縮回 `250px`、`26px` 原地收折與展開、`15px` 血魔條不溢字、以及 `戰術`/`血盟`/`競技` 頁籤徹底隱藏 `#squad-panel`（`0 console.error`、新資源 `0` 筆 HTTP 404）。

- **（`v4-unified` · Gemini）v4.0 全幅無黑邊村野融合 × 左側同行隊伍／右側狀態列 × 雙欄日誌與放置戰情儀表板**：
  - **全幅無黑邊舞台延伸與村野狀態列同步（`ui/l1-dock.js`、`styles/client-shell.css`）**：於 `#map-view-panel` 最底層建立唯讀鏡像層 `#l1-stage-ambient`（不改寫 `#battle-view.style.backgroundImage`，保留 `mod-theme-lineage.js` 可逆同步與 6 張 HD 野外升級機制）——野外以 `cover`（`center 68%`）全寬鋪滿、未重繪 1998 舊圖套暗黑暖古銅調色；村莊保留 16:9 精準 NPC 座標並將左右擴展為同圖模糊景深延伸（`blur(14px) brightness(0.68)`）＋水平羽化遮罩消除左右死黑邊；移除村莊隱藏 `#status-icon-bar` 規則使增益圖示列於村莊與野外雙常駐。
  - **螢幕左側「同行隊伍明細」HUD（`ui/l1-dock.js`、`styles/client-shell.css`）**：於桌機放置模式（`#col-center`）新增與右側狀態列對稱之 `#l1-stage-party-hud`，依 `buildPartyHudSnapshot` 即時彙整血盟傭兵、寵物、召喚獸與城堡護衛之等級與血魔條（雙重 `Math.floor`），支援收合、點擊標題開啟血盟視窗與倒地盟友一鍵「返生」；切入 2D 殿堂自動隱藏。
  - **雙欄日誌與右下「效率／戰利／殿堂」戰情儀表板（`ui/l1-dock.js`、`styles/client-shell.css`、`rpg/rpg-scene.js`）**：桌機放置模式（`>= 1180px`）啟用 `.is-dual-chat`（左 58% 戰鬥日誌＋過濾／右 42% 系統掉寶或世界頻道，雙邊獨立暫停且修正高速連發時捲動位置誤判 `已暫停`）；右下於放置模式改為 `效率 / 戰利 / 殿堂` 三頁儀表板（匯入 `MOD_ANALYTICS`、滑動 60 秒即時率、`MOD_BAG_CORE` 清倉提醒、主力藥水／箭矢警戒、最近掉落與 5 大 BOSS 冷卻，點任一王經 `options.selectedBossId` 直開 2D 鎖定該王），進入 2D 自動切回單欄「討伐」與經典 `F1–F3 / F5–F12` 戰鬥技能快捷列；關閉 `v4shell` 或縮窄時 100% 還原原 DOM。
  - **驗證**：擴充 `tests/unit/v400-hud-and-parity.test.mjs`，雙簽章與 `verify-all.mjs` 7/7 關全過（25 支、170/170、`FORBIDDEN_HITS=0`），並於 `1920×1080`（說話之島港口／說話之島村莊／效率・戰利・殿堂三頁）與 `1280×800`（點選克特進 2D 殿堂自動平 A）完成真實存檔實機驗證（`0 console.error`、`0` 筆新資源 404）。

- **（`v4-unified` · Gemini）v4.0 全寬雙龍 HUD、F5–F12 經典消耗品／技能熱鍵與放置／2D 討伐殿堂完全共通升級**：
  - **全寬自適應底座與聊天室可讀性（`styles/tokens.css`、`styles/client-shell.css`、`ui/l1-dock.js`、`ui/l1-window-manager.js`）**：`#l1-shared-dock` 改為 `100%` 視窗全寬（`--v4-dock-h: 246px`、`DOCK_CLEAR_H = 242`），5 段 SVG `#l1-dragon-crest` 搭配 `.l1-dragon-seg { overflow: hidden }` 伸縮兩側血魔軌條並鎖住中央與兩端龍頭比例零變形；聊天室擴大至 `199px` 顯示 7–9 行、支援上捲自動鎖定、`暫停/繼續` 與 `▼ 回最新`（`setMode`/`switchDockChatTab` 切換時重置鎖定防誤判），野外 `--v4-battle-zoom` 上限調整至 `2.4`。
  - **F1–F3 回歸經典《天堂 1》F5–F12 快捷鍵與 10 號系統鈕補「角色裝備」（`ui/l1-dock.js`、`styles/client-shell.css`）**：24 格熱鍵盤全面改為真實藥水（依角色設定切換白／橙／紅水）、加速水／精餅／慎水／行走加速、變身卷軸、回城／瞬移卷軸與職業主動技能並綁定鍵盤 `F5–F12`；底部系統列移除重複之 8 號 `bosshall` 改設 `equip`（`角色裝備 (Alt+E)`）。
  - **放置端 ⇄ 2D BOSS 討伐殿堂數值／隊伍／藥水／Buff 全共通（`rpg/rpg-combat.js`、`rpg/rpg-save-bridge.js`、`rpg/rpg-scene.js`）**：完整繼承本尊物理命中／傷乘區（`extraHit`、`wpnEnFinalMult`、`rlFuryMult`、屬性剋制、雙刀／鋼爪／重擊、`equipExtraAtk`/`offhandRatio`）、閃避魔防與減傷（`er`、`mrMult`、全屬性抗性、`dmgReduceMult`、動態減傷 Buff）、真實隊伍（血盟同伴、`petDerive` 寵物、`_sumDeriveAny` 召喚獸）與背包藥水自動喝水＋`consumePotion` 扣庫存（免費練習於 F11／狀態欄顯示專屬藥水圖示與 `∞` 且不耗庫存）；本尊進場隱藏假人 `Lv.35/55/75` 鈕、預設選難度 `authentic`（`原版真身`）且進戰場自動鎖王平 A（`autoCombat=true`），保留右上 `#status-icon-bar` 並於開啟選王／戰報／離開彈窗時自動隱藏防遮擋（`l1-rpg-modal-open`）且支援 Flex 滾動，空名統一 fallback 為 `'冒險者'`。
  - **驗證**：新增 `tests/unit/v400-hud-and-parity.test.mjs`，雙簽章與 `verify-all.mjs` 7/7 關全過（25 支、169/169）；於 `1920×1080` 與 `1280×800` 載入 `.testdata/fable5_save_4_slot4.json`（Lv.84 王族＋血盟騎士＋杜賓狗）實機驗證 0 筆新資源 404，雙龍底座滿版無誤、免費練習實戰可自動順砍黑長者。

- **（`v4-unified` 本地已提交 · Claude）v4.0 M1/M2 收尾四項**（清單與做法見下方「M1/M2 收尾」）：平板直拿／手機橫拿不再兩套版面混搭、桌機城鎮顯示 HD 地圖、裝備與背包開窗自動錯開、立即存檔先確認角色已載入。新增 `tests/unit/v400-m2-wrapup.test.mjs`；`smoke-hooks.mjs` 第一／二／四輪加驗「`html.l1-v4-client` 與 `body.m-mobile` 互斥」（換回修正前的殼會重現問題，已確認擋得住）。用 `.testdata/` 7 份真實存檔（王族 691 件背包、倉庫 656 件）跑無頭瀏覽器實測：主選單（未載入角色）按底座的立即存檔，存檔一個 byte 都沒變、進遊戲後存檔照常寫入且職業／等級／裝備／背包品項與原檔一致、開關全部 10 個視窗不改金幣與背包、0 頁面錯誤（腳本 `.scratch/classic-hud-verify/v4-wrapup-realsave.mjs`）。

- **（`v4-unified` 本地已提交 · Gemini）v4.0 M2 2D 討伐殿堂無縫融入主舞台 × 統一音景引擎 × 10 磚領域視窗系統化重組**：
  - **統一音景與模式編排**：新增 `audio/audio-engine.js`（`L1_AUDIO`）整合 `js/17-audio.js`、`mod/mod-audio-fx.js`（保持 `v300-audio-polish` 相容）與 2D 殿堂 5 王 BGM，具嚴格 `rpgBgmLocked` 防疊音與 JSON `fb5_sfx`/`fb5_bgm` 預設靜音管理；新增 `core/mode-controller.js`（`L1_MODE_CTRL`）原生編排 `IDLE ↔ RPG` 切換、寫入鎖與離線游標推進。
  - **10 磚領域視窗系統化重組（`ui/l1-window-manager.js`、`styles/windows.css`、`mod/mod-shell-integrate.js`）**：對齊 `l1_menu_icons_hd.png`（5×2）為 `stats / equip / bag / skill / community / journal / codex / assistant / settings / system` 10 大領域視窗，淘汰雜湊 `workbench` 視窗並將配裝模擬／鍛造清倉／效率統計／智慧掛機／魔改沙盒／隊伍戰術內嵌各領域子分頁（保留 `WORKBENCH_ALIAS` 向後相容路由）；搶救 `#afk-isearch` 入袋窗（手機端自動無損還原）、支援角色狀態行內改名、`#m-afk-navrow` 隱藏與補齊 `MOD_PRIVATE_HUB`／`#m-afk-nav-*` 真實 ID。
  - **共用雙龍 HUD 與圖示化 F1–F3 快捷盤（`ui/l1-dock.js`、`styles/client-shell.css`）**：桌面放置端 F1–F3 2×4 全面圖示化（含動態手動技能）、新增「討伐」對話分頁與 `L1_DOCK.setMode('idle' | 'rpg', adapter)` 接管；修正 `#town-view` 頂部 38px 留白避免地圖條遮擋 NPC 名牌。
  - **2D 討伐殿堂無縫嵌入（`rpg/rpg-scene.js`、`styles/client-shell.css`）**：桌機完整客戶端模式掛入 `#l1-rpg-stage`（`.is-embedded`），顯示 `#rpg-embedded-topbar`（0 Emoji）並與共用雙龍底座／右上 `#l1-shared-buff-dock` 同步，且將嵌入選王／戰報／離開彈窗約束於 `bottom: 38px` 舞台安全區內避開底座龍頭遮擋（保留登入頁與手機回退）。
  - **野外戰場比例與底座五項治本精修（`styles/client-shell.css`、`ui/l1-dock.js`）**：
    - `#map-view-panel` 承接頂部 38px 地圖條留白；`#battle-view.area-fit` 鎖定 `800×450` 與 `#mob-list` `242px` 原版幾何並依舞台空間自動計算 `--v4-battle-zoom`（`[1.0, 2.0]`）等比放大，人怪距離與特效比例恢復精準（武器 `screen`／影子 `multiply` 零黑框）；
    - `#status-icon-bar` 桌機期掛進 `#col-center` 脫離放大並恢復原版 `row-reverse wrap` 右上橫排換列（手機版無損歸位 `#battle-view`）；
    - 右下 `#l1-right-frame` 鎖定 `grid-template-rows: 152px 38px`，確保 10 格系統金磚（`32px`）完整露出不被擠出底緣，並修正 F1 `傳送術` 原地替換 `teleport` 保留第 8 格 `立即存檔`；
    - 左下 `#l1-status-card` 加強 `minmax(0, 1fr)`／`overflow: hidden` 防撐爆與 `formatCompactGold` 破億／破千萬單位精簡（懸停完整顯示千分位），保住「音效」「音樂」雙鈕完整不裁切；底座寬版石板材質＋古銅邊線收口。
  - 新增 `tests/unit/v400-m2-unified.test.mjs`，完成雙簽章與 `verify-all.mjs` 7/7 關（`161/161`、`FORBIDDEN_HITS=0`），並完成城鎮／殿堂與 `說話之島港口` 野外戰鬥多斷點（`1280×800`、`1280×1080`、`390×844`）實機瀏覽器驗收（`0 console.error`、新資源 `0` 筆 404；另上游既有舊圖如 `assets/npc/*/idle_s_0.png`、`assets/anim/*/spawn_0.png` 缺檔 404 非本次引入）。

- **（`v4-unified` 本地已提交 · Gemini）v4.0 M1 全螢幕經典 PC《天堂》客戶端原生殼 × 共用底部雙龍 HUD × 可拖曳多視窗系統**：
  - 新增原生樣式設計系統 `styles/tokens.css`、`styles/client-shell.css`、`styles/windows.css`（無現代冷藍灰，採用 `Cubic_11.woff2`、HD 雙龍角血魔橫樑、9-Slice 古銀石板框與 10 格暖羊皮金磚系統鈕）。
  - 新增 `ui/l1-window-manager.js`（UMD）：桌機（`>= 769px`）啟用 `html.l1-v4-client` 全螢幕客戶端模式，打破舊三欄改為滿版 16:9 城鎮／野外舞台＋頂部單排浮動古銅地圖條；提供 9 大可拖曳多視窗（狀態／裝備／背包／技能／隊伍／血盟社交統計／收藏圖鑑大典／私人工作台／設定系統）支援多窗並排（如狀態＋裝備、背包＋倉庫）、拖曳四邊夾限、點擊置頂、位置記憶（`l1_v4_win_pos_v1`）、縮小至右上收納列與 `Esc` 逐層關閉；縮至手機直式（`<= 768px`）無損歸位原 DOM。
  - 新增 `ui/l1-dock.js`（UMD）：全站共用底部原廠雙龍 HUD（左圓徽狀態座＋中雙龍血魔與三合一古典聊天室長矛捲軸＋右 F1–F3 快捷盤與 10 格暖羊皮系統鈕），直接讀取詞彙全域 `player`/`mapState` 雙重 `Math.floor` 整數同步、即時切換 `Safety zone`/`Combat zone` 與魔龍頭戰意紅光，並雙向同步音效／音樂靜音開關。
  - 新增 `tests/unit/v400-client-shell.test.mjs`，完成雙簽章、`verify-all.mjs` 7/7 關（`156/156`）與真實角色 `1280×800`／`1024×800`／`1280×1080`／`390×844` 四斷點實機瀏覽器驗收（`0 console.error`、新資源 `0` 筆 404）。

## 使用者的決定（不要推翻，除非使用者重新提）

- **v4.0 一體化重組總方針（2026-12-09 核准）**：正式脫鉤上游鏡像，維持零建置純靜態原生架構與 100% 繼承 `SIG1` 正式存檔；採全螢幕經典 PC《天堂》客戶端風格（桌機為主、手機直式維持精簡收菜相容）、可拖曳多視窗、雙模式共用主舞台與底部雙龍 HUD、全數保留原版子系統、76 支 `afk-*` 外掛逐步瘦身並收斂為 14 項直覺設定，採 M0–M5 六階段漸進落地（詳見 `docs/v4-architecture-plan.md`）。

- **逃生門原則保留（2026-12-11 拍板）**：M3 把外掛開關收成 14 項設定時，玩家平常只看到那 14 項，但**每支外掛的單獨開關不刪**，收進預設摺疊的「進階：個別外掛開關」，某個模組壞掉時仍能單獨關掉。`v4` 殼自己的逃生門是外掛開關「全螢幕客戶端版面」（`v4shell`），之後併進設定時也要留著、且不可依賴任何可被關掉的東西。

- 全遊戲 23/23 座安全區（15 城鎮村莊＋3 大攻城城堡＋5 大高階地城／樞紐安全區）皆已完成功能地景 HD-2D 大底圖與真實精靈對位。
- 克特盾擊要「真的暈眩」，不是擊退。
- 原版真身難度：克特實際 HP 30000（執行期 DB 值，非 `js/00-data.js` 的 4500），實測介於巴風特與死騎之間，**不調**。
- `PROJECT_STATUS.md` 留到發版時才寫；`MOD_PLAN.md` 做完一項就標。
- 一個功能一個 commit；**push 一定要使用者親口同意**。

## 下一步候選（v4.0 路線圖）

### M2.8 共用戰術（已完成實作，待使用者實機確認後再進 M3）

已完成 [戰術規格](docs/v4-m2.8-tactics.md) A、B、C 三階段實作與獨立測試副本驗收（版本 `1213-0150`，未推送）。實體手機與整夜掛機仍待驗證；待使用者實機檢視畫面與實戰手感後，再決定微調或進入 M3。

### M1/M2 收尾（已完成）
Claude 12/11 實測發現的五項，全部處理完（本地 commit）：
- ✅ **平板直拿／手機橫拿時兩套版面同時生效**：殼改用 `shouldUseDesktopClient`（`ui/l1-window-manager.js`），與 `afk-mobile.js` 的 `detectMobile()` 同一條判準（寬 ≥1024 且非行動 UA → 桌機；否則觸控／行動 UA／寬 ≤820 → 手機）。刻意自己判、不讀 `body.m-mobile`，玩家關掉「手機版面」時殼也不會跳出來。
- ✅ **「村莊 NPC 條列式」蓋掉桌機 HD 城鎮**：開關維持預設開，但只在手機／平板版面生效；桌機客戶端照常顯示 HD 城鎮站位與 NPC 動畫（`afk-npclist.js`，平板轉向時動畫跟著凍結／恢復）。
- ✅ **裝備與背包視窗預設位置重疊**：預設位置不變，改成開窗時若被已開視窗蓋住就貼到旁邊（`placeBesideOpenWindows`）；避讓位置只用到關窗為止、不寫入位置記憶，玩家拖過的照舊記住。
- ✅ **逃生門原則衝突（使用者 12/11 拍板）**：`v4` 殼已加外掛開關「全螢幕客戶端版面」（`v4shell`，關掉退回原本三欄；`smoke` 第一輪後驗關掉後外掛入口仍點得到）；M3 的做法見「使用者的決定」。
- ✅ **兩個「立即存檔」沒先確認 `player.cls`**：`ui/l1-dock.js`、`ui/l1-window-manager.js` 都改成角色已載入才呼叫 `saveGame()`。

### M3–M5 路線圖

- **v4.0 M3（方案 A：不動原版 34 支 `js/*.js`，分 M3.1～M3.3 推進）**：
  - ✅ **M3.1（已完成）**：拆除 `mod-theme-lineage.js`、抽離 `data/db-{town,field}-scenes.js` 與 `ui/l1-stage-idle.js`、建立 `styles/{classic-theme,login-shrine}.css` 並解除 `client-shell.css` 22 處 `l1-theme` 依賴、封存 `scripts/sync-upstream.mjs`。
  - ✅ **M3.2（已完成）**：建立 `core/game-settings.js`（14 項原生設定＋預設摺疊「進階：個別外掛開關」逃生門）、整併 10 支手機補丁為單一 `ui/mobile-compact.js`＋`styles/mobile-compact.css`（與桌機殼共用 `L1_DEVICE` 互斥判準）、原生收編有效功能並淘汰 19 支舊檔。
  - ✅ **M3.3（已完成）**：將剩餘 57 支 `afk-*` 精華原生整併進 6 支 `core/` 模組（保留各逃生門開關 ID 與地基 `afk-toggles.js`），根目錄 76 支 `afk-*.js` 收斂至 1 支、`index.html` 腳本降至 72 支，同步更新 `verify-all.mjs` 錨點與 28 支測試全過。
- ✅ **v4.0 M4（已完成）**：新增 10 張 `1600×900` 分區 HD-2D 野外大底圖（與既有 6 張共 16 大區域覆蓋 140+ 鍵名），`applyAreaBackground()` 原生同步查表零閃爍並全過站立帶離線體檢與實機切圖驗收。
- **v4.0 M5（下一步）**：滿版放置野外戰場動態演出升級（主角＋傭兵＋寵物真實站位、揮砍羽箭法術特效與掉寶光柱）。

## 注意

- `v4-unified` 分支起已解除 `js/`、`css/`、`index.html` 唯讀鎖，但仍嚴禁修改 `assets/`、`public/` 且 push 前務必經使用者親口同意。
- 原廠精靈原檔在 `.scratch/og_lineage/`（gitignore，從 `Downloads/og_lineage.rar` 解出），驗收腳本在 `.scratch/classic-hud-verify/`。
- **桌機殼與手機殼的判準是一對鏡像**：`ui/l1-window-manager.js` 的 `shouldUseDesktopClient` ⇄ `afk-mobile.js` 的 `detectMobile()`。M3 要收斂成「單一手機相容控制器」時，兩邊必須一起改（`smoke` 會擋兩殼同時套上）；殼不可改讀 `body.m-mobile`（那支能被玩家關掉）。
- `.testdata/` 已放 7 份真實存檔（gitignore，來源見 `Documents\fable5_save_*`），驗存檔／背包／倉庫相關改動先用它；`playwright` 裝在 `.scratch/classic-hud-verify/node_modules`，跑 smoke 要先把 `scripts/smoke-hooks.mjs` 複製成那裡的 `_smoke-hooks.mjs` 再從 repo 根目錄執行。
