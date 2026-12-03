---
name: health-audit
description: 在大版號收尾或 /sync-upstream 前，對 lineage-hd2d 進行「規則與存檔安全」「效能與載入」「UX 與手機版面」三視角唯讀並行健檢，輸出附帶檔案與行號證據的優先級清單。當使用者說「健檢」「三視角審查」「大版本收尾檢查」「跑 health-audit」時使用。
---

# 三視角唯讀並行健檢

本 Skill 專為 `idle-lineage-hd2d-mod` 的大版本收尾與上游同步前盤點設計。

> **重要限制**：
> 1. **全員唯讀、絕不修改任何檔案**。
> 2. **嚴禁開啟新的獨立 Git Worktree**（本專案 `assets/` 含超過 21 萬個小檔），請共用現有工作區唯讀檢視。
> 3. 每條發現都必須附上**精確檔案路徑與行號**作為證據。

## 審查分工（適合在 `/swarm` 中派出三位唯讀審查員並行執行）

### 1. `safety-reviewer`（規則與存檔安全）
對照 `CLAUDE.md` 與 `RULE_PARITY.md`，檢查近期改動的 `afk-*.js`、`mod/*.js`、`rpg/rpg-save-bridge.js`、`rpg/rpg-combat.js`：
- **存檔安全**：有無盲呼叫會覆寫玩家存檔的原作函式（未驗證 `player && player.cls`）；搬運／備份類外掛有無對上游存檔格式做多餘假設。
- **沙盒隔離與快照鎖死**：魔改沙盒啟動期間（`MOD_SANDBOX_RULES.isActive()`）是否確實阻擋正式快照建立／還原（`mod-snapshots.js` 與清倉前備份）。
- **儲存邊界**：會影響遊戲行為的資料是否僅存 `localStorage` 且相容 `file://`；診斷資料是否避免佔用 `localStorage` 5MB 額度；IndexedDB 讀寫交易完成或失敗時是否確實呼叫 `db.close()`。
- **外掛開關隔離（`afk-toggles.js`）**：不可停用的基礎設施是否誤依賴可關外掛設定的 CSS 變數或 `body` class，避免關閉外掛時形成死結。
- **核心護欄與掛載同步**：是否有不當直改 `js/*.js`、`css/*.css`、`index.html` 而未走外掛或 `scripts/apply-core-patches.mjs`；且 `index.html` 新增／異動之 `mod/*.js`、`rpg/*.js` 是否已 1:1 成對納入 `scripts/afk-plugin-block.html`。

### 2. `perf-reviewer`（效能與載入）
檢查 `sw.js`、`afk-pwa.js`、`mod/mod-bootstrap.js`、`rpg/rpg-scene.js`：
- **啟動與快取**：關鍵路徑啟動請求數是否膨脹、`assets-manifest.json` 比對是否維持延後與去重、`sw.js` 快取操作是否避免阻塞事件迴圈。
- **版本與快取同步**：檢查改動檔案是否需要跑 `scripts/stamp-code-versions.mjs` 或 `scripts/stamp-sw-version.mjs` 以防新舊混搭。
- **資源釋放**：圖片／Canvas／事件監聽與測試分頁在切換場景或關閉時是否乾淨釋放。

### 3. `ux-reviewer`（UX 與手機版面）
對照 `CLAUDE.md`「玩家看得到的字」與 `docs/mobile.md`，檢查新增或修改的 UI 文案與樣式：
- **廢話過濾與白話台灣用語**：是否有出現容量（`KB`/`MB`）、鍵名（`ID`/`UID`）、內部機制（`JSON`/`Epoch`/`IndexedDB`/`localStorage`/`Ctrl+F5`）、英文錯誤碼 `reason` 或大陸習慣詞彙；是否超出「面板說明 ≤ 1 句、危險確認 ≤ 2 句、提示 ≤ 1 句」的版面預算。
- **CSS 與手機版面**：覆寫會被 `.hidden` 切換的容器 `display` 時是否都有加 `:not(.hidden)`；手機橫幅讓位（`--orig-bar-h`／`--m-nav-h`）與桌機關閉手機版面時是否正常。

## 彙整輸出格式

由 Coordinator 彙整三份報告，去重後依優先級輸出：
- **P0（必修：影響存檔、開關死結、線上壞頁或嚴重效能退化）**
- **P1（建議修：規則偏差、潛在風險、明顯 UX 瑕疵）**
- **P2（可延後：程式碼整理、次要優化）**

每筆格式：`[視角] 檔案路徑:行號 — 問題描述 → 建議修法`。
完成報告後即結束，將實際修改留給主開發流程處理。
