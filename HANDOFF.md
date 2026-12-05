# 交接筆記（Claude Code ⇄ Gemini 共用）

> **開工先讀這份；收工前更新它，跟該次改動一起 commit。**
> 只寫「下一位接手的人非知道不可」的事：做到哪、使用者做過的決定、下一步。
> 細節放 commit 訊息與 docs/，這裡只留指標。舊的「最近完成」超過 10 條就刪最舊的（git log 查得到）。

## 目前狀態（2026-12-06 · Claude Code）

- 分支 `private-mod`，遠端 `mod`（blue5700TI/idle-lineage-hd2d-mod）。`2f3ff1126` 以前都已 push；之後的 commit 尚未 push。
- 單元測試基準：19 支檔案、142/142（`node --test tests/unit/*.test.mjs`）。

## 最近完成

- `91950e720` 討伐殿堂第 4 王「長老」（原廠 #32）：雷電能量斷招、半血長老幻影。
- `20eeab477` 討伐殿堂第 5 王「克特」（原廠 #111）：盾擊暈眩（新增玩家／同伴暈眩狀態，暈眩中只能喝藥水）、架勢反彈、半血審判落雷。
- `d300e2c9d` 經典主題首頁外掛入口不再頂到標題；smoke 先標記原廠圖框預設已套用，讓 statlist/eqlist 照常受檢。
- `2f3ff1126` prepush-guard 的版本雜湊納入 mod/、rpg/（原本跟 stamp-sw-version 算法不同，push 永遠被擋）。
- `d507b8d0d` 共名檔清單補到 7 支（見 `docs/private-upstream-boundary.md`），verify-all 加錨點檢查。

## 使用者的決定（不要推翻，除非使用者重新提）

- 克特盾擊要「真的暈眩」，不是擊退。
- 原版真身難度：克特實際 HP 30000（執行期 DB 值，非 `js/00-data.js` 的 4500），實測介於巴風特與死騎之間，**不調**。
- `PROJECT_STATUS.md` 留到發版時才寫；`MOD_PLAN.md` 做完一項就標。
- 一個功能一個 commit；**push 一定要使用者親口同意**。

## 下一步候選（使用者尚未選）

- 克特專屬王座大廳底圖（目前借死騎場地）。
- SPR-02 下一批王（從原檔 Sprite.pak 解碼，流程照長老／克特）。
- MOD-10 原創頭目擴充包（要先討論設計）。

## 注意

- `.claude/hooks/`（擋 push、擋手改核心檔）**只在 Claude Code 生效**；用 Gemini 時要自己守：不手改 `js/`、`css/`、`index.html`、`assets/`，push 前問使用者。
- 原廠精靈原檔在 `.scratch/og_lineage/`（gitignore，從 `Downloads/og_lineage.rar` 解出），驗收腳本在 `.scratch/classic-hud-verify/`。
