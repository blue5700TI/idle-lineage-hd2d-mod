---
name: release
description: 放置天堂 HD-2D（v4.0）發版 — 用「日期 tag + 原版版本號」在自己的 repo 開一個 GitHub Release。當使用者說「發版」「發 Release」「出新版」「發佈新版本」或 /release 時使用。
disable-model-invocation: true
---

# /release — 發版 SOP

指令都是原生 Windows PowerShell，從 repo 根目錄 `C:\lineage-hd2d` 執行。

- tag：`vYYYYMMDD-HHMM`（台灣時間）
- 標題：`《<遊戲名>》加掛版 <TAG>（原版 <GAME_VERSION>）`
- 說明：**固定開頭段 + 這次的改動清單 + 固定結尾兩行**
- 里程碑標籤（`v4-m4`、`v4.0-stable` 這類）是開發還原點，不是發版 tag，不要混用。

> v4.0 起自動同步 CI 已停用，**這支 skill 是唯一的發版途徑**，說明範本也只剩這裡一份。
> `version.json` 的 `app` 欄位沒有任何畫面讀它（首頁顯示的是 `buildAt`），發版**不要**去動它。

**遠端別弄錯**：發版對象是 `mod`（`blue5700TI/idle-lineage-hd2d-mod`）。`origin` 是別人的 `pp771007/idle-lineage-class`，所以 push 一律指名 `mod`、`gh release` 一律帶 `-R`。

## 步驟

1. **確認狀態乾淨且已上線**
   ```powershell
   git fetch mod
   git status -sb
   git log mod/v4-unified..HEAD --oneline
   gh api repos/blue5700TI/idle-lineage-hd2d-mod/pages --jq '.source.branch'
   ```
   - 工作區要乾淨、沒有未 push 的 commit。有的話先走 `/prepush`，push 後再回來。
   - 發版對象必須是線上已生效的內容。Pages 目前從 `private-mod` 發布（2026-12-26 查證），`v4-unified` 推上去**不會**上線。發布分支不是這次要發的分支 → 停下來請使用者決定，不要自己改 Pages 設定或合併分支。
   - `node scripts/verify-all.mjs --release` 必須 8 關全過（含真瀏覽器冒煙測試），紅了就停。

2. **取三個變數**
   ```powershell
   $tag  = 'v' + [DateTime]::UtcNow.AddHours(8).ToString('yyyyMMdd-HHmm')
   $ver  = [regex]::Match((Get-Content js/00-data.js -Raw -Encoding utf8), "GAME_VERSION = '([^']+)'").Groups[1].Value
   $game = [regex]::Match((Get-Content index.html -Raw -Encoding utf8), '<title>([^<]*)</title>').Groups[1].Value
   "$tag | $ver | $game"
   ```
   三個都要有值才往下走（空值代表檔案結構被改過，停下來回報）。變數不會跨指令保留，步驟 5 要沿用這裡印出來的同一組值。

3. **整理這次的改動**
   - `git log <上一個發版 tag>..HEAD --oneline`，把 `stamp`／`docs`／`test` 那類雜訊濾掉。自己的 repo 還沒發過 Release 時，起點用 `v3.0-stable`。
   - **只寫玩家有感的、用玩家的話寫**：不要出現檔名、函式名、commit hash、內部機制。
     判準同 `CLAUDE.md`「玩家看得到的字」那節——這句會讓他做出不同的動作嗎？不會就刪。
   - 依性質分段（離線掛機／存檔／倉庫／小百科／新功能／修正…），一段幾條就好，不要逐筆流水帳。

4. **寫說明檔**（中文走檔案、不走命令列參數，避免編碼跑掉）
   - 用 Write 工具寫 `.scratch/relnotes.md`：

     ```
     《<遊戲名>》加掛版，以原作者 <原版版本> 為基底的 HD-2D 版本。

     ## 這版改了什麼

     ### <分段標題>
     - <玩家看得懂的一句>

     原始碼請由下方 Source code (zip / tar.gz) 下載。
     線上遊玩：https://blue5700ti.github.io/idle-lineage-hd2d-mod/
     ```
   - 不要再寫「已同步原作者最新版」「不改動原遊戲內容」：v4.0 起兩句都不成立。
   - 寫完先把標題與全文給使用者看過。Release 是公開的。

5. **使用者同意後，打 tag + 開 Release**
   ```powershell
   git tag $tag
   git push mod $tag   #user-approved
   gh release create $tag -R blue5700TI/idle-lineage-hd2d-mod --verify-tag --title "《${game}》加掛版 ${tag}（原版 ${ver}）" --notes-file .scratch/relnotes.md
   ```
   - `#user-approved` 要使用者親口同意才能加，同意範圍要包含這個 tag 與 Release。
   - 同名 tag 已存在（同一分鐘內重跑）→ 等一分鐘換新 tag，不要 `-f` 覆蓋既有 Release。
   - 用完刪掉 `.scratch/relnotes.md`。

6. **回報**：附 Release 連結給使用者。

## 判準備忘

- **不 bump 任何版本號、不 commit**：這支只打 tag + 開 Release，不動 repo 內容。
- 舊的 semver tag（`v3.4.x`）留著當歷史，不要再往下接。`version.json` 的 `app` 停在 `3.4.10` 是已知且無害的。
