# 同步上游(v4.0 起已停用,歷史參考)

> ## ⛔ v4.0 狀態說明:不要再執行整包同步
> `v4-unified` 起 `js/`、`css/`、`index.html` 都是原生維護,舊流程會拿上游原文整包蓋掉它們。
>
> | 項目 | 現況 |
> |---|---|
> | `scripts/sync-upstream.mjs` | 封存於 `scripts/legacy-upstream/`,不要執行,也不要搬回 `scripts/`(單元測試會擋) |
> | `.github/workflows/sync-upstream.yml` | 已停用,觸發只會印出說明就結束 |
> | `cf-sync-trigger/` | cron 早已清空,不要再填回去 |
> | `/sync-upstream` skill | 改為說明停用原因,與「挑單項改動手動移植」的做法 |
> | `upstream-checkpoint.json` | **還在用,不要刪**:存檔基準(`saveIo`)與版本資料(`syncedAt`)都讀它。鏡像停在 `fa19358ce`(原版 v3.9) |
> | `scripts/check-save-io.mjs` | **還在用**,見下節 |
>
> 想要上游的某一項改動 → 照 `/sync-upstream` skill 手動移植那一項。

## 仍在使用:`scripts/check-save-io.mjs`(存檔寫入/壓縮把關)

`verify-all` 第 1 關會跑它。原 `afk-synccompress`(現為 `core/save-engine.js` 的同名區段)是唯一「整支覆寫核心存檔函式」的功能:換掉 `_lzSet`、自己拼 `"LZ1:"+compressToUTF16`、bump `_lzWorkerRev`、退路呼叫 `_lsSet`。`js/00-data.js` 的存檔格式或 Worker 對帳一改,開著那項功能的玩家就會被寫出**讀不回來的存檔**,而 smoke 只驗掛點、驗不到。所以逐支比對這組核心函式的 sha(基準在 `upstream-checkpoint.json` 的 `saveIo`),變了就 exit 1。

v4 起會觸發它的不再是上游改版,而是**我們自己改到 `js/00-data.js` 的那幾支函式**。處理:讀 diff → 判斷 `synccompress` 區段要不要跟改(有疑慮先在 `afk-toggles.js` 給 `synccompress` 加 `locked` 鎖起來) → 確認安全再 `node scripts/check-save-io.mjs --accept` 收下新基準。

---

## 歷史:停用前的同步流程(v3.x)

以下保留當時的做法與踩過的坑,**路徑與指令都已不適用**。

### 摘要

1. `git -C <clone> fetch` + checkout 目標 commit(通常 origin/main)。上游本機 clone:`D:/otherPersonRepos/idle-lineage-class`。
2. **assets 鏡像**:比對要用 **blob sha**(`git ls-files -s`),不能只比檔名——「兩邊都有但內容不同」佔過大宗(踩過:一次 10,149 檔)。補檔用 tar 走檔案清單(中文檔名不經 exe 參數);**上游沒有的檔要刪**(assets 已於 2026-07-19 達成純鏡像,刪前仍 grep `afk-*.js`+`scripts/` 確認外掛層沒引用)。
3. `node scripts/sync-upstream.mjs <clone>`:覆蓋核心 js/css → **check-save-io** → 重組 index.html(上游+外掛區塊) → apply-core-patches → 重產 manifest → stamp 版本 → smoke。**錨點失效會 exit 1** → 讀上游該處 diff、更新補丁錨點再跑。
4. 更新 `upstream-checkpoint.json` → commit(不主動 push)。
5. 後續:小百科/掉落查詢要另跑 `/update-wiki` 對齊;上游 commit message 全是「1」不可依賴,一律讀 diff。

### CI 版(GitHub Actions `sync-upstream.yml`,停用前)

**只有 `workflow_dispatch`,無 GitHub schedule;目前完全沒有定時觸發,同步時機由人決定**——`cf-sync-trigger/` 的 Cloudflare Worker 還在,但 cron 已於 2026-07-21 清空(`crons = []`,API 查 schedules 為空)。要恢復每天自動:把 `wrangler.toml` 的 `crons` 填回 `["20 10 * * *"]`(=台灣 18:20)再 `npx wrangler triggers deploy`;不用 GitHub 自家 schedule 是因為它常延遲 1~2 小時。

流程跟手動同一套:ls-remote 比 checkpoint 早退 → 鏡像資產(`rsync --delete`)→ sync 腳本(AFK_SKIP_SMOKE=1)→ smoke → **全綠直推 main(Pages 自動部署)+ 發 Release(tag `vYYYYMMDD-HHMM`,標題帶原作者版本號)**;錨點失效/smoke 紅 → 各開 issue、不推壞版。commit 用路徑白名單 add(CI 臨時裝的 playwright/package.json 不進版控)。

⚠️ **因此 `assets/`、`public/` 下不可放我方獨有檔案**(會被 `--delete` 刪)——外掛需要圖優先引用上游既有檔(例:afk-training 背景用 `assets/area/1920x1080/新兵修練場.jpg`);真的要自有素材就放 assets 之外,或改 workflow 加 exclude。
