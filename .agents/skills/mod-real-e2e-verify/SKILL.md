---
name: mod-real-e2e-verify
description: >-
  Use this skill when verifying newly added or modified v4 native UI (ui/, js/, styles/)
  or mod/ / afk-*.js feature modules via either the built-in browser subagent (pure UI on
  http://127.0.0.1:8766) or local Playwright scripts with .testdata/ real multi-slot saves,
  ensuring real-save data injection, core path triggering, AFK_TOGGLES fallback checks,
  and strict no-empty-state acceptance.
---

# 實機真實存檔 E2E 驗收程序（雙軌：純 UI 子代理 × 本機 Playwright）

新增或修改 `ui/`、`js/`、`styles/`、`mod/` 或 `afk-*.js` 功能後，交付前須透過本流程完成真實存檔實機驗收，嚴禁只在未載入角色、空清單或按鈕停用畫面宣告通過。

## 驗收雙軌選擇

- **軌道 A（內建 `browser` 子代理／純 UI）**：適用單次快速互動檢核、避免另寫腳本時；依下方步驟 1–4 執行，維持禁用 `page.evaluate` 與純 UI 上傳夾具原則。
- **軌道 B（本機 Playwright 自動化＋`.testdata/` 真實多槽存檔）**：適用大範圍回歸、近方形高解析（如 `2200×1940`）與多視口批次截圖、虛擬時鐘長流程（如好感度累積）或需同時載入 7 槽真實存檔之驗收；撰寫 `.scratch/` 腳本前**必須讀取** [references/playwright-real-save.md](./references/playwright-real-save.md)。

## 步驟 1：軌道 A 前置真實資料注入（純 UI 上傳夾具與減免確認彈窗原則）

> **環境限制與減免彈窗原則**：
> - 內建 `browser` 子代理（`webview_browser`）禁止 `page.evaluate` 與直接讀寫 `localStorage`；**軌道 A 全程須採純 UI 操作與檔案上傳注入**，切勿於子代理指令中要求執行 JS。若需腳本化多槽存檔、高解析或跨城批次回歸，請改走軌道 B（見 `./references/playwright-real-save.md`）。
> - 因瀏覽器安全護欄對檔案上傳（`Allow upload ...`）即使在 `Turbo` 模式下仍會每次跳出確認視窗，須嚴守以下原則：
>   1. **純測 2D 斜角 RPG／BOSS 討伐殿堂（不涉放置端正式存檔互通或工作台模組）時，禁止觸發檔案上傳**：直接點擊 `#mod-btn-open-rpg` 使用內建沙盒戰力（`Lv.55 死騎盟主`／`Lv.75 亞丁盟主`＋預設同行隊伍）進場實測，達成 0 上傳確認彈窗。
>   2. **需測放置端真實存檔或正式互通時，先確認瀏覽器內是否已留存有效測試角色（如 `測驗盟主 Lv.55`）**：若已存在直接沿用或重新整理，嚴禁每輪測試重複透過 `#m-fsv-imp` 上傳。同一個 Playwright script 執行期間請於單一任務內一次跑完；若任務已完成仍需多視口切圖、`page.screenshot` 或統計 `HTTP >= 400`，**勿對已結束之 `browser` 子代理呼叫 `send_message`**（會退化為無腳本能力的 action-only 模式），應直接以 `invoke_subagent` 啟動全新 `browser` 子代理（並重跑步驟 1.1 複製夾具至 `uploads/`）。

1. **主代理先暫存夾具至 `browser_sandbox/uploads/`（每次委派前皆須重新複製）**：
   - 因 `uploads/` 會在子代理每次 turn 結束或跨網域導覽後自動清空，委派前須將夾具檔複製至 `<Artifact Directory>/browser_sandbox/uploads/`：
     - 角色／裝備／傭兵存檔夾具：`c:\lineage-hd2d\.scratch\test-fullsave-5gaps.json`（含 Lv.55 王族 `測驗盟主`、金幣 `500,000`、紅水、可強化與可清倉裝備、出戰傭兵 `鐵壁騎士 Lv.50`；若有更新需求可由 `.testdata/` 轉換打包）。
     - 掛機效率雙圖樣本夾具：`c:\lineage-hd2d\.scratch\test-analytics-5gaps.json`（含 `sourceMode: 'idle'`、`lowSample: false` 雙圖有效統計樣本）。
   - 派發子代理時，檔案選擇器僅傳入**單一檔名**（如 `test-fullsave-5gaps.json`、`test-analytics-5gaps.json`）。
2. **純 UI 還原真實存檔與效率樣本**：
   - 於遊戲首頁點擊「`⚙ 其他功能` → `💾 完整資料備份與還原` → `📥 還原備份`（`#m-fsv-imp`）」上傳 `test-fullsave-5gaps.json` 並確認還原，重新載入進入經典放置主介面確認角色已載入。
   - 開啟「`🧰 工作台` → `📊 掛機效率中心` → 匯入 JSON（`#mod-ana-import-json`）」上傳 `test-analytics-5gaps.json`，確認統計列表非空。
3. **記錄正式存檔純 UI 基線**：
   - 測試「魔改沙盒」前，先於 UI 記錄正式角色等級、金幣與裝備狀態（退出後於 UI 確認頂部紫色警示條消失且正式進度未受變動；逐位元組隔離則由 `tests/unit/sandbox-v220.test.mjs` 併行守門）。

## 步驟 2：分模組實戰路徑觸發檢核

依本次變動範圍實際操作並截圖留存證據：

1. **智慧掛機 2.0（`mod-smart-afk.js`）**：確認推薦獵場排名表非空；暫時開啟 `autoExecute` 驗證推圖建議／切圖或回城觸發與決策日誌寫入，並驗證手動 `changeMap` 後 60 秒內不介入。
2. **王族傭兵戰術指揮（`mod-squad-cmd.js`）**：確認安全換裝試算下拉選單與「執行檢核」按鈕可點擊，實際各測 1 筆合法轉移通過與 1 筆跨職／鎖定攔截；進入 2D 討伐殿堂完成或結算一場戰鬥，確認戰績寫入帳本。
3. **自由魔改獨立沙盒（`mod-sandbox-rules.js`）**：進入沙盒後開啟倍率（如經驗／金幣／血量）並於場內實際擊殺驗證數值生效，隨後點擊「退出沙盒並恢復正式存檔」，比對正式存檔原始字串須與步驟 1 基線逐位元組一致。
4. **規則助手與總控台（`mod-assistant.js` / `mod-bootstrap.js`）**：在有效角色且觸發條件下打開總控台，確認顯示非空智慧建議卡並實測點擊一鍵跳轉至對應工作台分頁或彈窗。
5. **2D 斜角 RPG 入口與試穿隔離（`rpg-scene.js`）**：點左下 `#mod-btn-open-rpg` 確認自動彈出 `#rpg-boss-hall-modal`、頂部無 `#rpg-btn-map`、畫質僅三段（無全 HD 重製）、點 `#rpg-hall-free-roam` 可進入村外試跑與切換變身，且由工作台「⚖️ 配裝/試算」點一鍵 2D 試穿打王時**直接開戰不被選王彈窗遮擋**。
6. **雙模式音景與野外／工作台古典覆寫（`mod-audio-fx.js` / `mod-theme-lineage.js`）**：確認預設維持靜音、點擊 `#mod-q-sfx`／`#mod-q-bgm` 狀態與設定頁雙向同步且無 404；切至高頻野外區確認 HD-2D 底圖渲染正常、點開工作台各子頁確認無殘留亮藍／亮紫按鈕；進 2D 討伐殿堂實測 `#rpg-btn-bgm` 切換與擊殺結算古典戰報卡，離場確認無雙重 BGM 疊音。

## 步驟 3：`AFK_TOGGLES` 逃生門抽測

1. 透過總控台或 `AFK_TOGGLES.set('<id>', false)` 關閉本次新增或修改之 `mod_*` 開關並重載頁面。
2. 確認對應入口／擴充行為無損退回原版且零報錯，測畢再重新勾選開啟恢復預設狀態。

## 步驟 4：雙視口與收尾硬指標

1. 驗證桌機 `1280×800` 與手機 `390×844`（必要時加測中寬度 `906×1024`）皆可正常捲動操作且不遮擋原版按鈕：**測桌機版面時必先顯式設定視窗為 `1280×800` 並核對實測 `body` boundingBox**（避免因視口停在預設 ~`727×800` 而誤截為 `< 768px` 手機直向版）；若內建 webview 物理上限（桌機最大 `1280×800`、窄螢幕最小 ~`691px`）導致 `1920×1080` 大螢幕或未溢出窄螢幕細節無法於實機畫布顯現，須於報告明確標註為「未於實體大螢幕截圖覆蓋／環境限制」。
2. 全程維持 `0 console.error`、`0 pageerror`、`0` 筆**本次新增／修改資源** `HTTP >= 400` 且初始維持 `🔇 靜音`（放置端切換城鎮／野外時上游既有 `assets/npc/*/idle_s_0.png`、`assets/anim/妖魔/spawn_0.png` 缺檔由原版 `onerror` 容錯，須明確區分並記錄，不得混為本次回歸）。
3. 測畢關閉所有開啟的測試分頁（維持 `127.0.0.1:8766` 本機伺服器繼續運行）。
4. 若有任何項目因環境限制未能於實機觸發，必須於交付報告開頭明確標記為「未實機驗證」，不可列為已通過。
