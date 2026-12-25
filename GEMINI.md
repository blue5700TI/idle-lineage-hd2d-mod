# 放置天堂（HD-2D 斜角 RPG 雙模式版）— 工作區規則

## 0. 交接（與 Claude Code 共用同一份 repo）
- **開工先讀根目錄 `HANDOFF.md`；收工前更新它（做到哪、使用者的決定、下一步），跟該次改動一起 commit。** 使用者會在 Gemini 與 Claude Code 之間換手，對話不互通，只有 repo 檔案互通。
- **`git push` 一定要使用者親口同意才能執行**；`.claude/hooks/` 的 push 守門與核心檔保護只在 Claude Code 生效，在這裡要自己守。

## 1. 環境與工具禁令
- **原生 Windows Git 路徑與禁令（嚴禁 `wsl git`）**：本工作區位於 Windows `C:\lineage-hd2d` 且含數萬個小型素材檔，任何 `wsl git ...`（如 `wsl git status`、`wsl git diff`）跨 `/mnt/c` 掃描皆會嚴重卡死；若終端 `PATH` 未載入 `git`，須直接呼叫原生執行檔 `& 'C:\Program Files\Git\cmd\git.exe'` 做本地檢視或提交（暫存後必先確認排除 `js/`、`css/`、`.scratch/` 與真實存檔，且嚴禁未經要求執行 `git push`）。靜態檢查、雜湊簽章與測試一律使用原生 Windows `node` 指令執行。
- **本機執行環境限制**：本機已安裝 `Python 3.15`（一律以 `py` 執行；`python`/`python3` 指令會被導向 Windows 應用程式執行別名空殼而報錯），未安裝 `Blender`；專案既有的離線精靈處理、軟光柵渲染與圖集打包仍維持原生 `node` 搭配內建 `zlib`（若需將 `.jpg` 無損轉 `.png` 供 Node 解碼，於沙盒內使用 PowerShell `System.Drawing.Bitmap`）。
- **PowerShell 指令、資產清單與 `/swarm` 工作區規範**：本機預設 Shell 為 Windows PowerShell（不可用 `&&` 串接，改用 `;`；多行 Node 臨時腳本一律採單引號 Here-String `@' ... '@ | node --input-type=module -` 避免 `$` 展開衝突）。維持 `assets/` 原版 21.4 萬散檔不另做 `.pak` 破壞上游鏡像與 SW 首訪直讀；盤點資產數量或檔案分布時一律讀取 `assets-manifest.json` 與 `js/anim-manifest.js`，**嚴禁**對 `assets/` 執行遞迴列舉或全目錄複製。啟動 `/swarm` 或多代理唯讀審查（如 `visual-review`、`health-audit`）時，一律採 `workspace: "inherit"` 共用現有工作區，**嚴禁**建立新的 `git worktree` 或 `branch`／`share` 複製工作區。
- **v4.0 一體化架構與資產邊界保護**：自 `v4-unified` 分支（v4.0）起，本專案已正式脫鉤 `pp771007`／`shines871` 上游鏡像機制，轉型為獨立一體化原生專案——**允許並鼓勵直接原生重構 `index.html`、`css/`、`js/` 與新增 `styles/`、`data/`、`core/`、`ui/`、`audio/`**，不再為了相容上游鏡像而堆疊外掛 `!important` 與 `MutationObserver`。但仍**嚴禁修改或塞入自製檔至 `assets/` 與 `public/`**（維持 21.4 萬原版圖庫與 SW 圖桶對帳純淨；自製／重製資源一律置於 `rpg/`、`styles/`、`ui/`），且**必須 100% 維持既有 `SIG1` 正式存檔相容**。
- **v4 介面輪詢 Diff 守衛與跨場景視窗掛載**：對受 `L1_STAGE_IDLE` 監控之容器（如 `#map-view-panel > .panel-header`）進行定時同步（如 1s `setInterval`）時，寫入 `textContent`／`title`／`aria-label`／`classList` 前必先比對舊值，未變更則跳過，避免每秒無謂觸發 `MutationObserver`；須同時於城鎮與野外開啟之置頂互動視窗（如攻城宣戰），須確保掛載於不受切圖隱藏之容器（如 `document.body`）。
- **產品定位與原版資料源先行查證**：本專案核心定位為「**放置極致省心 × 2D 帶隊打王精華戰**」私人終極版（見 `MOD_PLAN.md`）。凡設計或新增職業技能、加速藥水、武器前綴與 `classanim` 精靈時，**必須**先讀取 `js/00-data.js`、`js/01-drops-config.js`（`skillReqLv`）與 `js/anim-manifest.js` 核對真實鍵值（例如法師實檔前綴為 `wand` 而非 `staff`），**嚴禁憑記憶猜測跨職技能或貼圖檔名**。
- **原版資料唯讀隔離與試穿／魔改沙盒防護**：凡配裝比較、強化試算或數值分析功能，禁止暫改全域 `player.eq` 或直接呼叫會寫回全域狀態的 `recomputeStats()`，一律以純函式深拷貝快照＋增量計算；2D 試穿／練習沙盒進入戰鬥場景時須強制 `formalMode: false` 並隱藏會覆蓋試穿數值的等級切換鈕，確保對正式存檔零污染；獨立魔改沙盒（`MOD_SANDBOX_RULES.isActive()`）啟動期間，嚴禁建立或還原正式存檔快照（含清倉前自動備份）。
- **上游浮點成長值雙重取整紅線**：上游 `js/02-stats-recompute.js` 刻意保留 `mhp`／`mmp` 職業成長浮點小數尾數（僅於放置端顯示時取 `floor`）。凡 2D RPG（`rpg-scene.js`、`rpg-combat.js`）或擴充模組讀取並渲染玩家、同伴、目標怪物之 `hp`、`mhp`、`mp`、`mmp`、`lv`、`exp`、`gold` 時，資料初始化入口與 UI 文本輸出（如 `syncHud`）皆須雙重執行 `Math.floor` 取整，嚴禁將 `.375` 等浮點小數暴露於介面或混雜成類百萬長數字。
- **擴充腳本簽章、儲存攔截與精度規範**：凡新增 `styles/`、`data/`、`core/`、`ui/`、`audio/`、`mod/`、`rpg/` 檔案掛入 `index.html`，交付前必跑雙簽章（`stamp-code-versions.mjs` 與 `stamp-sw-version.mjs`）；實作瀏覽器儲存重導向時僅可單次包裝 `Storage.prototype`（嚴禁直接對 `localStorage.getItem` 賦值），機率小數加總須做精度捨入避免 IEEE 754 誤差。
- **UMD 防呆掛載與 SW 快取交接**：`mod/*.js` 採 UMD 封裝時，瀏覽器端須**無條件雙寫 `window.MOD_*`**（不可與 `module.exports` 以 `else` 互斥）並以外層 `try/catch` 保護初始化；宿主面板（如 `mod/mod-workbench.js`）須具備缺失模組動態補載 `<script>` 與重試機制，防止快取混搭出現「尚未載入」。因 `sw.js` 刻意不 `skipWaiting`，修改 `mod/`、`rpg/`、`sw.js` 交付回覆時須提醒使用者先關閉所有舊 `127.0.0.1:8766` 分頁再開新分頁按 `Ctrl+F5`。

## 2. 角色、變身與怪物美術鐵律
- **雙軌資料源（原廠還原 vs. 自製原創），嚴禁單張切腿與盲塞異質模型**：
  1. **預設還原原廠**：新增或修正《天堂》既有職業、變身或怪物時，優先從原廠 `Sprite.idx` / `Sprite.pak` 依 `list.spr` 解碼完整 8 向序列（啟用 `lineage-spr-atlas` 技能）。
  2. **指定自製／去原廠化**：當使用者明確要求不使用原廠素材或開發原創變身／Boss／NPC 時，啟用 `custom-isometric-sprites` 技能：
     - **接力與依用途分工**：採「路線 3 快速跑定裝概念照 → 路線 1（3D 正交 `2:1` 骨架預渲染）量產玩家職業／主力變身／8 向野怪底盤 → 路線 2（2D 高清分件＋IK）掛載武器特效疊層，或用於少方向巨型 Boss／村莊 NPC／UI 立繪」。
     - **先審後上**：自製角色在寫入正式遊戲圖集前，**必須**先在暫存區產出 `2.0x` 定裝照與動態預覽供使用者簽核外型，嚴禁直接覆蓋正式遊戲檔或拿風格不符的第三方現成模型頂替。
     - **混用禁區**：**嚴禁**在同一段連續動作的不同幀混用不同路線，亦**嚴禁**對單張成品 2D 圖硬切雙腿；進 `build-rpg-bundle.mjs` 前須統一左上 45° 主光源、1px 外輪廓深色收邊與 `soft_ground_shadow`。
- **死亡騎士視覺規範**：`死亡騎士` 與 `烈焰的死亡騎士`／`真死亡騎士 冥皇丹特斯` 地面渲染柔和放射漸層陰影（`soft_ground_shadow`），施放光箭、火球等法術必須觸發對應施法動作（`sk` 序列）；討伐殿堂 BOSS 可配置專屬威壓符文光環，但不得遮蔽紅圈預警辨識度。
- **原廠頭目／角色舞台圖嚴禁憑空魔改**：為《天堂 1》既定 BOSS 或角色繪製高解析選王圖、立繪時，嚴禁脫離原廠 `Sprite.pak` 外觀自創（如擅加翅膀、紅披風、牛角或更換武器），須啟用 `lineage-classic-ui` 技能執行「原廠單幀＋6x 特寫雙圖鎖定 HD Remaster」管線。
- **原版點陣 UI 擴充與數據表格直覺原則**：
  - 擴充原版點陣介面圖（如 `load.png` 選角分頁條）時，禁止硬疊現代 CSS 圓鈕或不同字體，亦不可擅自改為折疊切換犧牲一覽性；須以原生 Node 搭配 PowerShell `System.Drawing` 切片原圖無縫拼貼並以匹配字體光柵化輸出至 `mod/`（或內嵌 Data URI），不修改 `public/` 與 `assets/` 原檔。
  - 多階強化或機率表格須呈現由上往下自然遞減的「**累積存活率**」（含祝福卷軸跳階以前向可達性 DP 計算，確保末列與總達標率一致），禁止呈現反直覺的「剩餘至目標機率」；可捲動表格之 `<thead>` 須設定 `position: sticky; top: 0` 固定置頂。
- **2D RPG 主入口與三段畫質定案**：
  - 2D 斜角 RPG 以 **🏛️ BOSS 討伐殿堂** 為主入口（點擊 `⚔️ 2D 斜角 RPG` 就緒後自動彈出選王視窗；`launchTrialBoss()` 試穿沙盒直進打王或顯式指定 `mapId` 除外）；頂部不設 `#rpg-btn-map` 循環切圖鈕與地監 1F/2F UI 入口，《說話之島村外》退居殿堂彈窗底部「🌿 自由試跑／變身展示」（底層 `rpg/map-prototype.js` 維持保留以確保既有單元測試全數相容）。
  - 畫質模式永久精簡為 **三段**（`✨ HD-2D 原味`［預設］→ `🕹️ 純經典` → `🔋 省電`），已移除 `hd`（「全 HD 重製」）單張切腿／浮空角色分支，僅保留 `rpg/hd/` 高清場景 WebP，嚴禁再加回 `hd` 角色精靈模式。
- **討伐殿堂實景大底圖與 2026 特效融合鐵律（v2.4.1 定案）**：
  - 核心美學為「**保留 1998 原版角色與順砍攻速靈魂 × 疊加 2026 華麗光影（雙層附魔劍氣、物理火星池、爆擊星芒、動態點光源與三段紅圈預警）**」。
  - `✨ HD-2D 原味` 討伐殿堂地表一律採用 `rpg/arenas/arena_*.jpg` 預渲染 `1920×1080` 真 `2:1` 斜角暗黑寫實大底圖（56px 邊緣深暗羽化，經 `.scratch/calib_*.png` 格網完成 1:1 碰撞、掩體柱與 `lightPoints` 對位），啟用時隱藏幾何方塊牆柱與黃色安全區格線並柔化傳點環，僅於 `🕹️ 純經典`／`🔋 省電` 回退幾何格網與障礙柱；**嚴禁**回退為拼貼方磚、程式條紋熔岩或黑色方塊牆，亦不得污染 `assets/`（大底圖與 UI 素材置於 `rpg/arenas/`、`rpg/ui/` 並同步註冊於 `sw.js` `CODE_CACHE`）。
  - **討伐殿堂載入零位移紅線**：`centerCameraSafely()` 必須於第 0 毫秒直接以 `mapData.backdrop` 的確定幾何（`anchorU/V` 與 `1920×1080 × scale`）並納入動態底座重心偏移 `dockShiftY` 計算夾緊邊界，**嚴禁**等待非同步 `this.groundImgHd` 載入完才啟用夾緊；開局對焦 `computeOpeningCamFocus()` 須鎖定靜態 `mapData.altarCenter`（嚴禁追蹤活體 BOSS 座標），杜絕進場載入後畫面跳動或漂移。

## 3. 視覺步態與功能模組實機驗收（防「改 A 壞 B」、漂移與空畫面交差）
凡修改精靈圖集、錨點（`originX` / `originY`）或移動步態，交付前**必須**完成以下兩項視覺檢查（不可只看單張靜態截圖）：
1. **離線十字錨點驗證表**：輸出含紅藍十字踩地基準線之 8 向／連續動作合成圖，以 `read_file` 確認各向朝向正確、走路各幀雙腳交替踩實基準點不漂移、發光疊層無半透明霧框。
2. **實機 `2.0x` 連續動作連拍**：透過 `browser` 子代理於 `1280×800`、`鏡頭 2.0x` 下擷取移動中連續影格（約 `90ms` 間隔）及揮砍／施法瞬間，並以 `read_file` 親眼確認畫面自然、右上角維持 `🔇 靜音` 且 RPG 期間 `0` 筆 `HTTP >= 400` 與 `0` `console.error`；實機測試完畢須立即關閉所有測試分頁；本機 `8766` 開發伺服器於工作階段維持運行供使用者隨時 `Ctrl+F5` 檢視，僅於使用者要求或換埠時重啟。若子代理回報 `Could not find DevToolsActivePort`，停下來直接以白話請使用者開啟本機 Chrome 並前往 `chrome://inspect/#remote-debugging` 啟用遠端除錯後再續測（嚴禁嘗試繞過）；此外新增同伴或 NPC 等非怪物戰鬥單位時，`damage_number` 等通用事件**必須**依 `ev.target` 顯式分流（`'player'` / `'companion'` / `'mob'`），禁止讓非怪物對象落入 `else` 分支。
3. **功能模組真實存檔實機驗收（嚴禁空畫面交差與無意義重複上傳）**：新增或修改 `mod/`、`afk-*.js` 功能模組時，實機測試禁止僅於主選單空角色、空樣本或按鈕停用狀態截圖即宣稱通過；委派 `browser` 子代理（`webview_browser`）時**嚴禁使用 `page.evaluate` 或直接讀寫 `localStorage`**。純測 2D 斜角 RPG／討伐殿堂（不涉放置端正式互通或工作台）時**嚴禁觸發檔案上傳**，應直接點擊 `#mod-btn-open-rpg` 以內建測試勇者達成 `0` 次 `Allow upload` 彈窗；測放置端或工作台模組則依 `mod-real-e2e-verify` 優先沿用瀏覽器既有測試角色與複用原分頁，僅於缺少存檔時透過純 UI 上傳夾具（`#m-fsv-imp`／`#mod-ana-import-json`）實際觸發每一條核心路徑並抽測 `AFK_TOGGLES` 回退；凡未在實機觸發之項目，須於報告明確標記為「未實機驗證」。
4. **瀏覽器 `Preview` 側邊欄防打擾分級規則**：僅於涉及「版面結構排版、互動流程或 JS／CSS 行為改動」時才派發 `browser` 子代理（並於單次作業集中拍齊所需頁面，避免反覆彈出無法自動收合之右側 `Preview` 側邊欄）；若僅為「同尺寸靜態美術資產替換、版本號（`?v=`）升版或單一動作幀微調」，改以離線並排對照／總覽合成圖配合 `read_file` 人工審查與 `verify-all.mjs` 全過驗證，**不主動開啟 `browser` 側邊欄**，並於交付回覆註明未另開內建瀏覽器重拍及提醒關閉所有舊分頁再開新分頁按 `Ctrl+F5`。
5. **批次場景與 NPC／收購站位之空間語意與全表 100% 目視體檢紅線**：凡新增、重繪或修正任一張城鎮安全區、野外戰場或討伐殿堂之底圖與 NPC／收購玩家站位時，**嚴禁只看兩兩座標間距數字或只抽查單張地圖**，必須同時滿足：
   - **空間語意合理**：禁止將角色、攤位或道具擺在橋口／門洞／階梯動線瓶頸、水面／礁石、民宅屋頂、樹冠、石柱或巨型頭目翅膀背後；
   - **全表舉一反三**：修完單張穿幫後，須對「同類別全表每一張地圖」（如全 23 座安全區全體 NPC＋雙收購站位）產出離線真實精靈合成圖並透過 `read_file` 逐張目視審查 100% 覆蓋，杜絕「修好這張、漏掉其他張」；詳細對位、去透明點擊牆與站立帶流程見 `lineage-classic-ui` 技能第 5 節。

## 4. 極速載入架構與交付簽章守門
- **維持預烘焙多 Atlas 懶載入與版本化實景底圖架構**：RPG 首屏、擴充變身、分區副本與同伴精靈一律經 `node scripts/build-rpg-bundle.mjs` 離線打包進 `rpg/rpg-{boot,extra,zone-*,companions}-bundle.{png,json}`（**每一張皆須 `<= 2048×2048`**）並預計算 `meta.metrics`，討伐殿堂實景大底圖透過 `node scripts/build-arena-backdrops.mjs` 產出至 `rpg/arenas/*.jpg` 並由 `arenaBackdrops` 與 `sw.js` `CODE_CACHE` 納管，禁止回退為執行期數百張零散 PNG 請求或逐張 `getImageData` 掃描。
- **本機測試伺服器與防網路驅動衝突規範**：凡供使用者本機外部瀏覽器直連之開發伺服器（如 `http://127.0.0.1:8766`），於 Windows 一律須以 **`BypassSandbox: true`** 於沙盒外啟動（嚴禁在沙盒內開埠供外部瀏覽器連線，避免跨沙盒連線重置撞擊系統多層防毒／廣告過濾驅動引發核心異常）；靜態伺服器須支援 `Accept-Ranges: bytes`（`206 Partial Content`）、`Content-Length`、`?v=` `immutable` 快取（`index.html`、`sw.js`、`version.json` 維持 `no-cache`），且串流回傳**必備** `res.on('close', () => stream.destroy())` 與 `stream.on('error')` 清理；`fetch()` 預熱靜態資源後必須完整消費 response body（如 `r.arrayBuffer()`）。
- **必跑檢查與簽章指令**：修改 `rpg/`、`mod/`、`afk-*.js`、`sw.js` 後，交付前必須依序執行並全數通過：
  1. `node scripts/stamp-code-versions.mjs` 與 `node scripts/stamp-sw-version.mjs`
  2. `node scripts/verify-all.mjs`（一鍵涵蓋全檔 `node --check`、20 項核心補丁與開關無死結、全外掛 DOM ID、雙簽章 `--check`、全套 23 支單元測試現行基準 **161/161**、台灣在地禁用詞 0 筆命中與資產邊界檢查）。
