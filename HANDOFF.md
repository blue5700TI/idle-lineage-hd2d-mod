# 交接筆記（Claude Code ⇄ Gemini 共用）

> **開工先讀這份；收工前更新它，跟該次改動一起 commit。**
> 只寫「下一位接手的人非知道不可」的事：做到哪、使用者做過的決定、下一步。
> 細節放 commit 訊息與 docs/，這裡只留指標。舊的「最近完成」超過 10 條就刪最舊的（git log 查得到）。

## 目前狀態（2026-12-06 · Gemini）

- 分支 `private-mod`，遠端 `mod`（blue5700TI/idle-lineage-hd2d-mod）；已完成最近階段 commit 並同步 push 至 `mod/private-mod`。
- 單元測試基準：19 支檔案、145/145（`node --test tests/unit/*.test.mjs`）；`verify-all.mjs` 7/7 關全過。

## 最近完成

- **`590f2c4fb`（Gemini）第 5 王「風洞之主 克特」專屬實景討伐場地大底圖（`wind_citadel`）× 1:1 格網校準 × 選王舞台同步**：
  - 打造克特專屬 `1920×1080` 真 `2:1` 斜角實景大底圖 `rpg/arenas/arena_kurt.jpg?v=7fe520a25f`（冷冽玄武岩風洞石窟＋八芒星騎士團審判圓陣＋北側五階銀石指揮王座＋6 座冷銀藍魔法火盆石柱＋東南寬闊石橋安全區），徹底解除原借用死騎王座之現況。
  - `rpg/map-prototype.js`、`rpg/rpg-boss-hall.js` 與 `rpg/rpg-scene.js` 補齊 `wind_citadel` 獨立場地幾何、`.scratch/calib_kurt.png` 1:1 校準之 `coverPillars`／`lightPoints`、三段畫質（小地圖／純經典／省電八芒星地紋）、`wind_gale` 銀藍寒風微粒與「討伐殿堂：風洞騎士審判殿堂」標題，同步升級克特選王舞台圖為新專屬風洞聖殿實景（`?v=l1boss8`）並擴充 `arena-v240.test.mjs` 與 `boss-hall-kurt.test.mjs`。

- **`590f2c4fb`（Gemini）BOSS 討伐殿堂 3A 雙欄選王大舞台重製 × 全站 9-Slice 按鈕 `stretch` 去條紋 × 原廠造型鎖定 HD 精細化（5 王動作零重複）**：
  - 採用 **100% 原廠 `Sprite.pak` 精靈鎖定造型 × 2026 HD 精細化去像素鋸齒（HD Remaster）** 合成實景討伐殿堂祭壇底圖（`rpg/ui/l1_boss_{blackelder,baphomet,dk,elder,kurt}_hd.jpg?v=l1boss8`，`640×360`），5 王分別對應獨立原廠動作幀（`blackelder8_d5_sk_2` 正面舉白光球杖召喚、`bapho8_d5_atk_3` 狂野前衝橫掃圓環杖、`dk8_d5_idle_0` 經典低身橫劍備戰、`elder8_d4_atk_2` 側身雙手揮木杖引雷、`kurt8_d4_atk_2` 弓箭步挺白銀方盾橫拉蓄力斬），完全消除雷同動作並保留左暗部疊字空間。
  - `rpg/rpg-scene.js` 重製 `#rpg-boss-hall-modal` 為 `920px` 雙欄殿堂大舞台；`mod/mod-theme-lineage.js` 將全站 `BTN_9SLICE_NORM`/`BTN_9SLICE_ACTIVE` 修正為 `16 fill / 5px stretch` 徹底消除寬按鈕方塊條紋；補齊 `v3.0-BossHall-Redesign` 單元測試。

- **`590f2c4fb`（Gemini）冒險地圖古典暗黑融合 × 6 大核心城鎮 HD-2D 暗黑寫實大底圖重繪**：
  - 嚴格 1:1 鎖定原圖構圖產出 6 張 `1600×900` HD-2D 城鎮大底圖（`rpg/arenas/town_{talking,giran,gludin,aden,silver_knight,elf}_hd.jpg`），於 `mod/mod-theme-lineage.js` 實作古銅銘牌、石板標題列與可逆 `syncTownMapBackdrop`（停用主題 100% 還原），並補齊 `v3.0-Town-HD-Backdrop` 單元測試。

- **`590f2c4fb`（Gemini）方案 B：登入首頁高清重製 × 全站 30 張 HD UI 資產收官 × 無損清理殘留 Emoji**：
  - 補齊第二梯隊 16 張 HD UI PNG 至 `rpg/ui/`（總計 30 張 `l1_*_hd.png`），重製登入雙主牌匾＋2 欄特效鈕＋可逆式 `cleanUiEmojis` 與 `rpg-scene.js` `_hd.png?v=l1hd3`，補齊 `v3.0-Tier2-Login-HD` 單元測試。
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

- SPR-02 下一批王（從原檔 Sprite.pak 解碼，流程照長老／克特）。
- MOD-10 原創頭目擴充包（要先討論設計）。

## 注意

- `.claude/hooks/`（擋 push、擋手改核心檔）**只在 Claude Code 生效**；用 Gemini 時要自己守：不手改 `js/`、`css/`、`index.html`、`assets/`，push 前問使用者。
- 原廠精靈原檔在 `.scratch/og_lineage/`（gitignore，從 `Downloads/og_lineage.rar` 解出），驗收腳本在 `.scratch/classic-hud-verify/`。
