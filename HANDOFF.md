# 交接筆記（Claude Code ⇄ Gemini 共用）

> **開工先讀這份；收工前更新它，跟該次改動一起 commit。**
> 只寫「下一位接手的人非知道不可」的事：做到哪、使用者做過的決定、下一步。
> 細節放 commit 訊息與 docs/，這裡只留指標。舊的「最近完成」超過 10 條就刪最舊的（git log 查得到）。

## 目前狀態（2026-12-24 · Codex）

- 開發分支 **`v4-unified`**。M4 基準為 `91e3bc1e1`（`v4-m4`、`mod/v4-unified`）。**M5 滿版野外動態演出已完成，僅本機提交，未推送**。沒有使用者明確同意不可 push。
- 版本 **`1224-2322`**，`CODE_VERSION: code-79430d4f7ce5`。雙簽章與 `node scripts/verify-all.mjs` 7/7 通過（30 支、203/203、`FORBIDDEN_HITS=0`）。SW 不使用 `skipWaiting`，先關閉所有舊的 `127.0.0.1:8766` 分頁，再開新分頁按 `Ctrl+F5`。

## 最近完成

- **v4.0 M5 滿版放置野外戰場動態演出（1224-2322 · Codex）**
  - `ui/l1-field-stage.js`、`ui/l1-field-fx.js`、`styles/l1-field-stage.css` 接上既有精靈時鐘。主角與傭兵依武器分排，寵物跟隨，近戰連擊從目前位置續接。沿用八方向羽箭與原廠法術，擊殺 UID 與實際入袋物品配對才播光柱。行動版與關閉全螢幕殼沿用舊版配置。
  - 畫質沿用三檔。未指定畫質時，單純啟用省電選項外掛不代表玩家已選省電。明確選擇及舊版關動畫偏好優先。原版特效節點數會影響受擊粒子的亂數呼叫次數，傭兵箭必須維持獨立圖層，省電以隱藏名額維持原版特效計數。未改攻擊公式、Tick、存檔格式、assets/ 或 public/。
  - 隔離 Chrome 載入真實測試存檔，組隊使用法師、妖精、騎士與測試加入的牧羊犬。檢查 16 張底圖、1280×800 連拍、1920×977、390×844、三檔切換、回城清場。以測試程式指定地圖、強化目標血量及觸發特效，並非全部透過 UI 自然遭遇。未驗實體手機、整夜掛機。
  - 以相同快照、固定亂數及正式普攻 Tick 分支，比對 v4-m4 原始演出函式與 M5 三檔。120 Tick、0.19 秒攻速，隊友與寵物每 6 Tick 觸發攻擊，四組均為主角普攻 63 次、總傷害 13,698、DPS 1,141.5、亂數呼叫 2,758 次，逐擊差異 0。新增 `tests/unit/v400-m5-field.test.mjs` 守住小數節拍、站位、連擊、掉落、箭層隔離與省電清理。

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

較早的交接紀錄見 `git show v4-m4:HANDOFF.md`。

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
- ✅ **v4.0 M5（已完成）**：滿版放置野外戰場動態演出升級（主角＋傭兵＋寵物真實站位、揮砍羽箭法術特效與掉寶光柱）。

## 注意

- `v4-unified` 分支起已解除 `js/`、`css/`、`index.html` 唯讀鎖，但仍嚴禁修改 `assets/`、`public/` 且 push 前務必經使用者親口同意。
- 原廠精靈原檔在 `.scratch/og_lineage/`（gitignore，從 `Downloads/og_lineage.rar` 解出），驗收腳本在 `.scratch/classic-hud-verify/`。
- **桌機殼與手機殼的判準是一對鏡像**：`ui/l1-window-manager.js` 的 `shouldUseDesktopClient` ⇄ `afk-mobile.js` 的 `detectMobile()`。M3 要收斂成「單一手機相容控制器」時，兩邊必須一起改（`smoke` 會擋兩殼同時套上）；殼不可改讀 `body.m-mobile`（那支能被玩家關掉）。
- `.testdata/` 已放 7 份真實存檔（gitignore，來源見 `Documents\fable5_save_*`），驗存檔／背包／倉庫相關改動先用它；`playwright` 裝在 `.scratch/classic-hud-verify/node_modules`，跑 smoke 要先把 `scripts/smoke-hooks.mjs` 複製成那裡的 `_smoke-hooks.mjs` 再從 repo 根目錄執行。
