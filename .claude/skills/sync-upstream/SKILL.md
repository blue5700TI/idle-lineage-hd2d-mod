---
name: sync-upstream
description: （v4.0 起已停用，僅供說明）本專案已脫鉤原作者(shines871)與 pp771007 的上游鏡像。當使用者說「同步原版」「同步上游」「更新上游」「跟進原作者」或 /sync-upstream 時，用這支說明為什麼不能整包同步，並改用「挑單項改動手動移植」。
---

# /sync-upstream — 已停用（v4.0 起脫鉤上游鏡像）

**不要執行任何整包同步。** 先告訴使用者這個流程已停用與原因，再問他想要上游的哪一項改動。

## 為什麼不能跑

`v4-unified` 起 `js/`、`css/`、`index.html` 都是原生維護。舊流程會拿上游原文整包覆蓋它們，洗掉 v4 的全部原生改動：全螢幕客戶端殼的掛載、野外戰鬥站位、宣戰與地圖資格、存檔還原防呆等都在這些檔案裡。

- `scripts/sync-upstream.mjs` 已封存到 `scripts/legacy-upstream/sync-upstream.mjs`。**不要執行，也不要搬回 `scripts/`**（單元測試會擋）。
- `.github/workflows/sync-upstream.yml` 只剩停用說明，觸發了也不會同步。
- `upstream-checkpoint.json` 停在最後一次同步的 commit。**不要刪**：`check-save-io.mjs` 的存檔基準（`saveIo`）與首頁版本資料（`syncedAt`）還在讀它。

## 使用者想要上游某項改動時

1. 問清楚要哪一項（新裝備、平衡調整、修正…），不要自行擴大範圍。
2. 把上游 clone 到 repo 以外的暫存資料夾，與 `upstream-checkpoint.json` 的 `syncedUpstreamCommit` 比對。上游 commit message 不可依賴，一律讀 diff。
3. 只把那一項改動手動寫進現行檔案。先看該檔在 v4 改過什麼：`git diff v3.0-stable HEAD -- js/<檔名>`。
4. 需要新圖檔時先問使用者：`assets/`、`public/` 維持唯讀，由 `core-file-guard.mjs` 把關。
5. 動到存檔寫入或壓縮（`_lzSet`、`_lzGet`、壓縮 Worker）→ `check-save-io.mjs` 會 exit 1。先確認 `core/save-engine.js` 的 `synccompress` 區段仍相容，才可跑 `node scripts/check-save-io.mjs --accept`。
6. 跑 `node scripts/verify-all.mjs`；動到裝備、掉落、地圖資料就再跑 `/update-wiki`。

判準：任何「上游也是這樣」的結論，出口前先 fetch 並註明比對的 commit。

## 查舊流程

- 背景與踩過的坑：`docs/sync-upstream.md`
- 停用前的 SOP 全文：`git show d3d637e87:.claude/skills/sync-upstream/SKILL.md`
