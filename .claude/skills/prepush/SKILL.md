---
name: prepush
description: 放置天堂 HD-2D（v4.0）push 前的完整檢查與準備 — 重產對帳清單、對齊 ?v= 與 sw.js 版本、跑 verify-all --release（含真瀏覽器冒煙）、檢查衝突標記與漏掛的檔案，全綠才建議 push。當使用者說「準備 push」「push 前檢查」「跑 prepush」或 /prepush 時使用。
disable-model-invocation: true
---

# /prepush — push 前一鍵備齊

**從 repo 根目錄 `C:\lineage-hd2d` 依序做完，全綠才建議使用者 push。** 任一步紅就停下回報，不要硬推。
指令都是原生 Windows PowerShell；本 repo 禁用 `wsl git`（跨 `/mnt/c` 掃數萬個小檔會卡死）。

**遠端別弄錯**：我們的 repo 是 `mod`（`blue5700TI/idle-lineage-hd2d-mod`）；`origin` 是別人的 `pp771007/idle-lineage-class`，不要推過去。

## 步驟

1. **看這次要 push 什麼**
   ```powershell
   git fetch mod
   git status --short
   git log mod/v4-unified..HEAD --oneline
   git diff mod/v4-unified..HEAD --name-only
   ```

2. **動過圖檔或音檔才做：重產對帳清單**（要排在步驟 3 之前，因為它會改到 `js/`）
   - `node scripts/gen-manifests.mjs`；動到 `assets/anim/` 另跑 `node tools/gen-anim-manifest.js`。
   - `assets/`、`public/` 平常唯讀，自製資源放 `rpg/`、`styles/`、`ui/`，所以多數時候可跳過。

3. **對齊版本簽章（順序不可對調）**
   ```powershell
   node scripts/stamp-code-versions.mjs
   node scripts/stamp-sw-version.mjs
   ```
   - 第一支把 `index.html` 裡 `js/`、`css/`、`styles/`、`data/`、`core/`、`ui/`、`audio/`、`mod/`、`rpg/` 與 `afk-toggles.js` 的 `?v=` 對齊檔案內容，不要手動改。
   - 第二支重算 `sw.js` 的 `CODE_VERSION`（PWA 靠它偵測更新）。它的雜湊包含 `index.html`，所以一定排在後面。
   - 🚨 **不可省**：`?v=` 沒對齊 → 玩家沿用舊快取，同頁其他檔卻是新的 → **新舊混搭**。踩過：兩支互相呼叫的 `js/` 只更新到一支，一施放技能就 `Can't find variable`，離線結算整段中斷、收益歸零。會不會中看玩家何時快取，低機率又無法重現，極難查。

4. **完整驗證＋冒煙測試**
   ```powershell
   node scripts/verify-all.mjs --release
   ```
   - 8 關全過、看到「冒煙測試通過」、exit 0 才算。內含核心補丁、存檔 I/O、開關死結、DOM id、雙簽章、語法、單元測試、禁用詞、資產邊界與真瀏覽器冒煙。
   - 沒加 `--release` 就**不會**跑冒煙測試。
   - 找不到 playwright → 它裝在 `.scratch/classic-hud-verify/`，依錯誤訊息補裝。
   - **冒煙測試沒有任何自動排程在跑，這裡就是 push 前唯一的把關點，不可跳過。**

5. **補查 verify-all 沒涵蓋的三件事**（三段輸出都必須是空的）
   ```powershell
   $code = Get-ChildItem core,ui,data,styles,audio,mod,rpg -File | Where-Object { $_.Extension -in '.js','.css' }
   $all  = @('index.html','sw.js','version.json','afk-toggles.js') + ($code + (Get-ChildItem js,css -File)).FullName
   $html = Get-Content index.html -Raw -Encoding utf8

   # 衝突標記殘留
   Select-String -Path $all -Pattern '^(<{7}|={7}|>{7})' -Encoding utf8
   # 同一支檔案被掛兩次
   [regex]::Matches($html, '(?:src|href)="([\w./-]+\.(?:js|css))') | ForEach-Object { $_.Groups[1].Value } | Group-Object | Where-Object Count -gt 1
   # 有檔案但 index.html 沒引用
   $code | ForEach-Object { "$($_.Directory.Name)/$($_.Name)" } | Where-Object { -not $html.Contains($_) }
   ```
   - 第三項要人工看：`prepush-guard.mjs` 只檢查 `afk-*.js` 有沒有被引用，`core/`、`ui/` 等新檔漏掛不會被它擋。
   - 新增腳本要同時寫進 `index.html` 與 `scripts/afk-plugin-block.html`，單元測試會比對兩邊。

6. **commit 步驟 2、3 產生的變更**（訊息如 `chore: stamp ?v= 與 sw 版本`），再確認 `git status --short` 是空的。

7. **回報結果，等使用者決定**
   - 全綠：列出更新了哪些 `?v=`、`sw.js` 版本、`verify-all --release` 結果，問使用者要不要 push。
   - 有紅：指出哪步、要修什麼，停在這裡。
   - **使用者親口同意後**才執行：
     ```powershell
     git push mod v4-unified   #user-approved
     ```
   - `#user-approved` 沒得到同意不可以自己加。
   - 指令一定要寫成 `git push …`。寫成 `& 'C:\Program Files\Git\cmd\git.exe' push` 或 `git -C <路徑> push` 時，`prepush-guard.mjs` 認不出來，整套把關會被跳過。

8. **push 後確認有沒有上線**
   - GitHub Pages 目前從 **`private-mod`** 分支發布（2026-12-26 查證），**只 push `v4-unified` 不會更新線上版**。先查現況：
     ```powershell
     gh api repos/blue5700TI/idle-lineage-hd2d-mod/pages --jq '.source.branch'
     ```
   - 推的不是發布分支 → 回報「已推送，線上版未變動」就結束。要不要換發布分支由使用者決定。
   - 推的是發布分支 → 背景輪詢 `https://blue5700ti.github.io/idle-lineage-hd2d-mod/version.json`，`code` 換成新的才通知「已上線」。不要只信 pages/builds API，連續 push 時它會落後。

> 註：`git push` 時 `prepush-guard.mjs` 還會再擋一次衝突標記／引用／簽章／核心補丁／DOM id；這支 skill 是主動把準備做完。
