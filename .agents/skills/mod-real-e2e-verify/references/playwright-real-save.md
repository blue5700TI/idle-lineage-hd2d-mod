# 本機 Playwright 真實存檔 E2E 驗收手冊（v4.0）

當驗收需要多槽 `.testdata/` 真實存檔、近方形高解析（如 `2200×1940`）、多視口批次回歸或虛擬時鐘長流程時，依本手冊撰寫 `.scratch/` 驗證腳本。

## 1. 7 槽 SIG1 存檔灌入必經 `LZ1:`／`_lzSet` 壓縮（防 5 MB 配額掉槽）
- 單槽未壓縮存檔約 760–880 KB，7 槽原樣寫入 `localStorage` 會撞上 5 MB `QuotaExceededError` 並遺失第 7 槽（黑妖 `lineage_idle_save_7`）。
- **正確做法**：優先直接呼叫已內建 `LZ1:` 壓縮的 `scripts/load-testsave.mjs`（`slotSaveToKeys` + `injectKeys(..., { strict: true })`）；若腳本自行寫入 `lineage_idle_save_*` 或 `lineage_idle_warehouse*`，一律在已載入遊戲腳本的同源頁面透過 `_lzSet(k, v)` 壓縮寫入，並檢核目標槽位皆非 `null`。

## 2. `.scratch/` 腳本路徑、固定埠與多階段 Profile 保護
- **根目錄推導**：一律使用 `path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')`（依層級調整）取得 repo 根目錄，**嚴禁使用 `process.cwd()`**（避免於不同工作目錄執行時靜態伺服器回傳 404）。
- **固定埠與 Profile 續跑**：搭配 `launchPersistentContext` 時應指定固定測試埠（不可用隨機埠 `0` 導致每次 origin 改變而丟失 `localStorage`），且灌檔前先檢查 `localStorage.getItem('lineage_idle_save_1')` 是否已存在，避免重跑時覆蓋掉長流程累積進度（如神殿好感度）。
- **避免搶埠**：不可同時啟動兩支綁定同一固定埠的測試腳本（`EADDRINUSE`），不同腳本請錯開埠號或循序執行。

## 3. 城鎮 NPC 站位回歸「同條件控制」規則
- `ui/l1-dock.js` 的 `chooseTownLayoutAvoiding()` 會依 `#l1-win-community` 高度（受出戰同伴數影響）與場內 `.wandering-player`（收購玩家）數量，動態調整整張城鎮底圖的 `--town-map-x`／縮放比例。
- **回歸比對原則**：比較修復前後 19 城 NPC 座標時，**必須控制出戰隊伍數一致**，並同時記錄 `.wandering-player` 數量與各 NPC 相對底圖的 `(dx, dy)`；若整圖隨收購者數量合法平移而相對座標完全不變，不得誤判為站位回歸。

## 4. 實機互動驗收防雷清單
- **CSS 過渡樣式檢查**：驗證帶 `transition`（如 `.12s`）的 hover 光圈或顯隱效果時，須於真實時鐘下等待 **`400–450ms`** 再讀取 `getComputedStyle(...).opacity`，避免於過渡中途或虛擬時鐘下急讀導致誤判。
- **系統提示計數**：驗證「精準觸發 1 次解鎖通知」或阻擋訊息時，優先對 `window.logSys` 掛載唯讀觀察包裝器計數；**不可僅靠讀取 `#combat-log-panel.innerText`**（易受捲動視窗截斷或當前分頁切換影響而漏判）。
- **血盟 NPC 可見性規則**：`clanNpcVisible(npcId, townId)` 對王族（`player.cls === 'royal'`）恆回傳 `false`；驗收歐瑞 `npc_tros`／海音 `npc_esti` 須切換至**非王族角色**，且該模式需存在王族所建血盟。
- **真實 UI 觸發「切圖被擋」**：測試切圖受阻時倉庫保留等邊界，可採「設定 `player.statuses.stun` 後透過真實 `selectOption('#map-category', ...)` 觸發」，或零注入採用「出戰傭兵安全區限制（`mercRoleSafeAreaOnly()`）」選取無安全區區域。
- **關鍵 DOM 選擇器避坑**：
  - 倉庫金幣存提輸入框為 `#wh-gold-amt`（勿用泛用 `input[type="number"]`）。
  - 倉庫 NPC 建議以 `:has-text("倉庫"), [data-npc-id^="npc_wh_"]` 鎖定。
  - 建立血盟前必先填寫 `#clan-name-input`。
  - 浮動視窗開啟時點擊 NPC，須先透過 `document.elementFromPoint` 挑未被遮擋的 NPC（或改用 `#btn-pandora-shortcut`），避免點擊被浮窗攔截。
