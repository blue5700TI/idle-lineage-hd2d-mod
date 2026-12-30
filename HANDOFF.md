# 交接筆記（Claude Code ⇄ Gemini 共用）

> **開工先讀這份；收工前更新它，跟該次改動一起 commit。**
> 只寫「下一位接手的人非知道不可」的事：做到哪、使用者做過的決定、下一步。
> 細節放 commit 訊息與 docs/，這裡只留指標。舊的「最近完成」超過 10 條就刪最舊的（git log 查得到）。

## 目前狀態（2026-12-30 · v6.0.2 GPT-6.3-Astra 終審殘留 3 P1＋3 P2 全清，已本地驗證提交，準備最終 GO 複核）

- **最新已驗證版本 `v6.0.2`（`1230-1850` / `code-5dcc76f1dbe3`）已本地 commit（尚未推送遠端 `mod`）**；遠端 `mod/v4-unified` 目前停在 `v5.9.2`（`de004ed05`），本地領先 `v5.9.3`、`v6.0.0`、`v6.0.1`、`v6.0.2` 四筆提交。
- SW 不使用 `skipWaiting`，試玩前先關閉所有舊的 `127.0.0.1:8766` 分頁，再開新分頁按 `Ctrl+F5`（`version.json` 應為 `1230-1850` / `code-5dcc76f1dbe3`）。
- **使用者與三模型拍板決策（Gemini × Claude Opus 5.6 × GPT-6.3-Astra）**：
  - 路線定案：`v5.9.3`（已完成）→ `v6.0.0`（已完成）→ `v6.0.1`（Opus 18 項清零，已完成）→ **`v6.0.2`（GPT 終審 3 P1＋3 P2 全清，本版已完成）** → **`v6.1.0`《風木破門攻城戰》**。
- **下一步**：① 派 GPT-6.3-Astra 快速複核 `v6.0.2` 取得正式 🟢 GO 判定後，經使用者親口同意推送遠端 `mod`（`v4-unified` + `private-mod` + tag `v6.0.2`）；② 下一大功能按定案推進 `v6.1.0`《風木破門攻城戰》。
- **push／發版前跑 `node scripts/verify-all.mjs --release`**（多一關真瀏覽器冒煙測試）。

## 最近完成

- **v6.0.2 GPT-6.3-Astra 終審殘留 3 P1＋3 P2 全數清零收口包（1230-1850 · Antigravity 依 GPT 故障注入修復，基準 712724d06）**
  - **3 項 P1 修復（`rpg/rpg-scene-hud.js`、`rpg/rpg-siege-defense.js`、`rpg/rpg-siege-hud.js`、`scripts/verify-endless-split-defense.mjs`）**：
    - **P1-A 重新守城仍進錯場根治**：於 `rpg/rpg-scene-hud.js` 從 `hall` 解構補入 `startKentSiegeDefense`，並於單測實例化 `MOD_RPG_SCENE_HUD.createHudController` 觸發 `btnRetry.click()` 實證呼叫 `startKentSiegeDefense` 且沿用原 `siegeVariant`；
    - **P1-B 狂潮無風險加碼徹底封死**：`extractEndless()` 嚴格要求有效波間（`obj.intermission && obj.intermission.active`，否則回 `intermission_required`）；選狂潮（`escalate`）改為標記 `pendingEscalateStack`，唯有實際通關該輪 5 波風險波次抵達下一里程碑才將 +25% 鎖入 `completedEscalateStacks` 與 `escalateRewardMult`，選狂潮後立即撤離被拒、立刻中毒陣亡維持 1.0x；
    - **P1-C 真實存檔校準改用正式 `MOD_RPG_DATA` 轉換＋納入退出碼**：`scripts/verify-endless-split-defense.mjs` 改以原版 `js/00-data.js`＋`rpg/rpg-scene-data.js` 之 `readSandboxPlayerPreset`／`readCompanionsFromPlayer` 轉換 `.testdata/` 7 份真實存檔（零推估、零手工 DR 下限），修正標準組藥水鍵名（`potions`/`potHealAmount`），並將真實組（槽 4 王族＋6 傭兵 `27.5 vs 14.5` `+89.7%` 勝率 90%、槽 7 黑妖＋3 傭兵 `16 vs 13.5` `+18.5%` 攻城塔傷 -100%、槽 3 騎士＋3 傭兵 `17 vs 7` `+142.9%` 勝率 100%）正式納入腳本退出碼檢核（7/7 全過）。
  - **3 項 P2 修復（`rpg/rpg-combat.js`、`mod/mod-workbench.js`、`rpg/rpg-scene-hud.js`）**：
    - **P2-A 主角進安全區駐守傭兵不離崗**：`stepCompanions` 之 `playerSafe && !objAutoDefend` 分支改採 `postAnchor || resolveCompanionSpot(i)`，7 秒實測 `HOLD` 與 `support` 均穩守西北門；
    - **P2-B 希培利亞／貝希摩斯不誤開職業書商**：工作台「前往商店補給」改以原版 `getShopItemsForNpc(npc.id)` 檢查是否實際販售藥水（紅／橙／白／綠水），全 23 座城鎮 0 誤開；
    - **P2-C 離場清除波間 30 秒計時器**：`cleanupHud()` 補掛 `ctx.siegeHudCtrl.destroy()`（`rpg-scene-hud.js` 嚴守 `2,193 / 2,200` 行）。
  - **驗證**：擴充 `tests/unit/v600-endless-siege-and-supply.test.mjs` 新增 `v6.0.2` 整合回歸；雙簽章（`1230-1850` / `code-5dcc76f1dbe3`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（81 支語法、67 支測試檔 562/562、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v6.0.1 Claude Opus 5.6 紅隊複審 6 P1＋12 P2 全數 18 項清零收口包（1230-1824 · Antigravity 依 Opus 5.6 實測報告修復，基準 e2104e84a）**
  - **6 項 P1 全部清零（`rpg/rpg-siege-defense.js`、`rpg/rpg-combat.js`、`rpg/rpg-siege-hud.js`、`rpg/rpg-scene-hud.js`、`rpg/rpg-scene-report.js`、`mod/mod-workbench.js`）**：
    - **P1-1 爆破兵確實引爆**：引信啟動距離由 `<= 2.65` 放寬為 `<= 3.25`（覆蓋近戰攻塔停步 `2.8875`），取消距離放寬為 `> 4.2`，進入引信後全力衝塔引爆；實測第 4 波無人攔截 100% 啟動引信並引爆；
    - **P1-2 正式未滿 5 波 0 獎勵**：`finalizeEndlessReport()` 於未滿 5 波時強制清零 `loot` 且不產生 `siegePayout`，杜絕「敗退無獎勵又列金幣／掉落」；
    - **P1-3「前往商店補給」改接原版真實雜貨商**：改以 `interactNPC(shopNpc.id, curMapId)` 優先開啟販售藥水與卷軸的城鎮雜貨商（排除魔法師吉倫），不在安全區時於工作台內清楚提示而非白關視窗；
    - **P1-4 真實 `.testdata/` 存檔校準與主角前線減壓**：無盡守城前排坦職傭兵（騎士／戰士／龍騎士）接敵仇恨權重自然提高並降低脆皮主角被穿坦集火；`scripts/verify-endless-split-defense.mjs` 實裝 `evaluateRealSaveCalibration()` 真正讀取 `.testdata/` 7 份存檔（槽 4 王族＋6 傭兵：`9 vs 4` `+125%`、100% 勝率、攻城手塔傷 `0 vs 7,002`；未整軍槽 7 黑妖＋3 傭兵於第 3 波力竭，攻城塔傷 `0 vs 3,431`）；
    - **P1-5 波間「結算撤離」＋離場提醒**：新增 `extractEndless()`／`extractSiegeEndless()` 與波間彈窗「見好就收・結算撤離」按鈕（滿 20 波高亮提醒），且 `openExitModal()` 於未結算正式無盡滿 5 波時顯示離場棄獎警告；
    - **P1-6 守城中「重新挑戰本王」分流**：偵測 `isSiegeDefense` 時顯示「重新守城」並走 `startKentSiegeDefense` 沿用原 `siegeVariant`（`rpg-scene-hud.js` 嚴守 `2,192 / 2,200` 行）。
  - **12 項 P2 全數清零（`rpg/rpg-combat.js`、`rpg/rpg-siege-defense.js`、`rpg/rpg-siege-hud.js`、`rpg/rpg-scene-vfx.js`、`rpg/rpg-scene-hall-modal.js`、`mod/mod-legion-prep.js`、`sw.js`）**：`HOLD`/`support` 改以所屬守點為待命錨點不瞬移 17 格；攻城手／爆破兵塔毀最後一擊先累計統計再出戰報；爆破兵自爆不計入我方擊殺數；結算後禁止再選波間選項；滿 5 波結算統一發 `boss_hall_cleared`（勝利音效／日誌／帳本一致）；里程碑獎勵嚴格按 5/10/15/20 波階梯跳升；換隊人數變動自動重算非自訂平均分兵；幻術士補認 `'illusion'` 鍵名；`sw.js:132` 備援正則補入 `rpg-siege-hud`；補給缺口表補辨識背包內遺物箭筒且目前角色優先讀即時 DOM；配對模擬上限擴至 `1500s`（`splitTimeouts=0` 零截斷：7 傭兵 `19 vs 10` `+90.0%`、100% 勝率、真實見底 `14.7` 分鐘；3 傭兵 `11.5 vs 7` `+64.3%`、93.3% 嚴格勝率、`10.3` 分鐘）；波間彈窗新增 30 秒自動修復城防倒數。
  - **驗證**：擴充 `tests/unit/v600-endless-siege-and-supply.test.mjs` 補齊全部回歸斷言；雙簽章（`1230-1824` / `code-bcd45100b73c`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（81 支語法、67 支測試檔 561/561、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實測真實開啟消耗品商店【巴辛】、第 4 波爆破兵實際引爆且自爆不計我方擊殺、第 5 波彈出 30 秒倒數＋「結算撤離」並順利切出三防線勝利戰報（`.scratch/v600-verify/05_v601_real_shop_opened.png`、`06_v601_intermission_extract.png`、`07_v601_extract_report.png`，`0 console.error`／`0 pageerror`／`0 HTTP>=400`）。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v6.0.0 無盡守城：雙線軍團＋唯讀軍團補給缺口表（1230-1722 · Antigravity 依三模型拍板規格實作，基準 ec4d5a9c9）**
  - **三守點雙線分兵部署與防區 AI（`rpg/rpg-siege-defense.js`、`rpg/rpg-combat.js`）**：
    - 支援 `0～7` 名實際出戰傭兵（寵物／召喚獸維持原跟隨主角不佔名額）指派至 `西北城門 (nw)`、`東北城門 (ne)`、`中央守護塔 (tower)`；3 傭兵預設 `1/1/1`（補師／法師優先守塔）、7 傭兵預設 `3/3/1`，支援一鍵平均分兵、全員集中守塔與戰前／戰中／波間單人即時調派；
    - 傭兵索敵、追擊、待機歸位與倒地復活歸位皆以所屬守點為中心，清完本防區自動跨線支援不發呆；按 `[Z]` 集火強攻暫時轉火隊長目標，結束後自動返回原守點；完整尊重 `HOLD`／`support`／`allowAttack: false`／`[V]`／`[C]` 語意。
  - **無盡 5 波循環、四種攻城兵種與波間二選一（`rpg/rpg-siege-defense.js`、`rpg/rpg-scene-vfx.js`）**：
    - 沿用既有 7 支 0-404 原廠精靈建立 4 種攻城兵種：**遠程攻城手**（停駐雙門架砲蓄力轟塔，遭近身或重擊打斷，第 3 波起雙門同步架砲）、**爆破兵**（高速直衝守護塔倒數自爆，擊殺記阻爆功勳）、**護衛重甲兵**（高防牽制前線）、**敵軍主將**（每 5 波總攻＋對側夾擊）；同場敵數嚴守 `<= 12` 隻，塔血跨波不自動回滿；
    - 每 5 波突破彈出波間二選一（不做 3 選 1 角色祝福）：「修復城防（塔血 +20%）」vs.「迎擊狂潮（下輪強度 +18%，結算獎勵倍率 +25%，上限 ×2.00）」；獎勵採第 5/10/15/20 波里程碑封頂發放（絕不無限膨脹與獨占裝備），帳本獨立記錄無盡最高波數與陣容，絕不碰原版城堡歸屬。
  - **四大可視操作介面與獨立按需模組（`rpg/rpg-siege-hud.js`、`rpg/rpg-scene-hall-modal.js`、`rpg/rpg-scene-report.js`、`rpg/rpg-scene-vfx.js`、`rpg/rpg-scene.js`、`rpg/rpg-scene-hud.js`）**：
    - 新增第 18 支 RPG 按需子模組 `rpg/rpg-siege-hud.js`（`MOD_RPG_SIEGE_HUD`，登入頁 0 KB，嚴守 `rpg-scene.js 1,387<=1,400`、`rpg-scene-hud.js 2,197<=2,200`、`rpg-scene-entities.js 1,426<=1,450`、`index.html 75/75`），提供戰中右上「雙線防區威脅面板」（即時調派）與第 5 波波間二選一彈窗；
    - 討伐殿堂「肯特守城」分頁支援「無盡守城：雙線軍團 ⇄ 經典 3 波守城」切換與戰前可視化三守點部署；VFX 繪製三守點地面錨環、攻城手赤橙蓄力彈道線與爆破兵脈動倒數圈；戰報呈現通過波數、歷史最高波數與三防線（西北／東北／守護塔）攔截表現。
  - **唯讀軍團補給缺口表（`mod/mod-legion-prep.js`、`mod/mod-workbench.js`）**：
    - `computeLegionSupplyGaps()` 純唯讀掃描全帳號同模式存檔 `rp.config` 與背包，計算治癒藥水、箭矢（正確辨識非弓類「不適用」與沙哈／遺物箭筒「無限箭矢充足」）與適用卷軸之四態（`不足`/`充足`/`不適用`/`無法取得資料`）與預估金幣，僅提供前往既有智慧掛機與商店補給之入口。
  - **硬性門檻與全套驗證**：
    - **30 組同種子配對測試（`scripts/verify-endless-split-defense.mjs`）6/6 全過（零隱藏加成、零削弱集中組）**：7 傭兵中位波數 **`18 vs 10`（`+80.0%` ≥ +20%）**、嚴格勝率 **`100%`（30/30）**、前 5 波攻城手塔傷 **`0 vs 4,766`（`-100%`）**、平均 `13.8` 分鐘見底；3 傭兵中位波數 **`9 vs 7`（`+28.6%` ≥ +10%）**、嚴格勝率 **`83.3%` / 配對勝率 `100%`**、前 5 波攻城手塔傷 **`0 vs 2,516`（`-100%`）**；
    - 新增 `tests/unit/v600-endless-siege-and-supply.test.mjs` 並更新 `tests/unit/v412-rpg-scene-modular.test.mjs`（18 支子模組）；雙簽章（`1230-1722` / `code-708a8f95677e`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（81 支語法、67 支單元測試 560/560、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；
    - 真 Chrome 實機驗證四大場景（`.scratch/v600-verify/01_endless_predeploy.png`、`02_endless_battle_hud.png`、`03_endless_intermission.png`、`04_legion_supply_table.png`：戰前 1/1/1 部署 → 雙線交戰防區面板 → 第 5 波突破波間二選一修復城防進入第 6 波 → 7 份真實 `.testdata/` 存檔補給缺口表 170,696 金幣精準呈現、`0 console.error`／`0 pageerror`／`0 HTTP>=400`）。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.9.3 肯特守城戰：自主防衛與勝負引擎解耦（1230-1647 · Antigravity 依 GPT 拍板規格實作，基準 de004ed05）**
  - **P0 — 修復關閉自動戰鬥後全隊發呆（`rpg/rpg-siege-defense.js`、`rpg/rpg-combat.js`）**：
    - 於 `createSiegeObjectiveController` 新增 `pickDefenseTarget(comp)` 與 `isAutonomousDefenseActive()`，在守城進行中且非待命／禁止攻擊狀態下，解除 `stepCompanions` 內 `distPlayer > 11.5` 強制瞬移歸隊、`playerSafe` 放棄目標與 `distPlayer > 4.8/7.8` 截斷索敵三處以主角為圓心的限制；
    - 當主角關閉自動戰鬥、原目標死亡或取消選取（含新波次刷出不偷塞 `targetMobUid`）時，合法出戰傭兵優先攔截拆塔與近塔敵軍（實測 2ms～50ms 內全體鎖敵迎擊，遠優於 1 秒門檻），主角嚴格維持手動控制絕不偷開 `autoCombat`；
    - 完整保留 `HOLD` 待命、`support`、`allowAttack: false`、`[V]` 散開與 `[C]` 掩體保命指令語意不被覆蓋；非守城地圖（單王／連戰／傲慢／村外）100% 維持原有距離規則零退化。
  - **P1 — 勝負引擎解耦與行數淨減（`rpg/rpg-siege-defense.js`、`rpg/rpg-combat.js`、`rpg/rpg-scene-vfx.js`）**：
    - 將波次生成、守護塔受傷／摧毀、首領範圍技砸塔、擊殺推波／勝利結算、主角陣亡戰報、敵軍仇恨與自主防衛索敵全數抽離至 `rpg/rpg-siege-defense.js` 之可插拔 `createSiegeObjectiveController(ctx)`；
    - `rpg/rpg-combat.js` 改為薄代理，行數由 `6,370` 行淨減至 **`6,099` 行（淨減 271 行）**，完全清零程式碼內 `'kent_siege'` / `'肯特守城戰'` / `'kent_tower'` 硬編碼；`rpg/rpg-scene-vfx.js` 守護塔精靈與名牌改讀唯讀 `siegeSt.tower.spriteName` / `name`；
    - 既有核心檔行數與腳本數全數維持上限內（`rpg-scene.js 1,385<=1,400`、`rpg-scene-hud.js 2,193<=2,200`、`rpg-scene-entities.js 1,426<=1,450`、`index.html 75/75`）。
  - **驗證**：新增 `tests/unit/v593-siege-objective-refactor.test.mjs`（5 大測試組覆蓋 3/7 傭兵 1 秒內自主鎖敵、波間續戰不偷開自動、HOLD/support/allowAttack 保護、塔毀與末敵死亡競態單次結算、切圖清理與行數／無硬編碼守門）；雙簽章（`1230-1647` / `code-e8c1694fc499`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（79 支語法、66 支單元測試 555/555、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實測手動關自動戰鬥（`acquireMs=2ms`、主角原地不動、全隊自主迎敵開嘲諷）、`HOLD` 待命（`0` 鎖敵）與自動 3 波通關（45.4s SSS 銅牆鐵壁、`0 console.error`／`0 pageerror`／`0 HTTP>=400`），並親眼覆核 3 張截圖（`.scratch/v593-verify/01_manual_autodefend.png`、`02_auto_wave3_battle.png`、`03_auto_victory_report.png`）。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.9.2 GPT-6.3-Astra 終審殘留 2 P1＋4 P2 全清收口包（1230-1621 · Antigravity 依 GPT 故障注入修復，基準 4c0808051）**
  - **2 項 P1 修復（`mod/mod-legion-prep.js`）**：
    - **失效主手 UID 繞過雙手武保護根治**：`withdrawAndEquipFromWarehouse()` 拆為三階段——先驗證出真正可從倉庫取出之項目，再以「實際有效會換穿的主手（或沿用原主手）」重新判定雙手武與非臂甲盾牌衝突，徹底封死傳入不存在主手 UID 繞過檢查導致空手；
    - **主手復原保險精準比對 UID＋透過注入介面存檔**：復原優先精確比對 `beforeWpnUid`（再降級比對完整 `canonicalSig`，杜絕誤裝背包內同 ID 低強化件），並優先呼叫 `deps.recomputeStats` 與 `deps.saveGame` 落盤同步回報 `restoreSaved`。
  - **4 項 P2 修復（`rpg/rpg-scene-hall-modal.js`、`mod/mod-legion-prep.js`、`mod/mod-workbench.js`）**：
    - 單王開戰記憶改用已匯出之 `MOD_EQUIP_PRESETS.listPresets(player)` 查找 `isActive`（修正誤呼叫未匯出 `getPresetsState`）；
    - 實際換穿 0 件（如原部位為詛咒裝）時回報 `equippedOk: false` 並帶具體略過原因，絕不誤報成功換穿 0 件；
    - 肯特守城進場例外除退還冷卻與互通外，同步還原 `hallState.formalEntry`；
    - 工作台換穿失敗提示將內部錯誤代碼全面轉譯為繁體中文說明。
  - **驗證**：擴充 `tests/unit/v580-legion-prep.test.mjs`（補齊失效主手 UID 繞過、同 ID 低強化 UID 復原保險、換穿 0 件詛咒阻擋、`listPresets` 與 `prevFormalEntry` 斷言）；雙簽章（`1230-1621` / `code-de156ad69cf7`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（79 支語法、65 支單元測試 550/550、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**。**未覆蓋**：實體手機實機觸控、離線 PWA 斷網實機切換觀測。

- **v5.9.1 Claude Opus 5.6 紅隊複審 11 項全清收口包（1230-1607 · Antigravity 依 Opus 5.6 實測報告修復，基準 f1b00d358）**
  - **P1 阻塞級修復（`mod/mod-legion-prep.js`）**：
    - **P1-1 雙手武器欄位修正＋空手防呆保險**：`isTwoHandedDef()` 由誤讀不存在欄位 `def.twoHanded` 修正為對齊原版 `effTwoHanded`／`isTwoHandedWpn` 之 `!!(def.w2h || def.isBow) && !def.oneHand`（並針對目標分身判斷戰士 `mastery === 'k_giantaxe'`＋「雙手鈍器」標籤，絕不讀全域目前角色）；`withdrawAndEquipFromWarehouse()` 取出前即過濾雙手武＋非臂甲盾牌衝突，換穿後加一道「原主手有武且計畫無換武絕不空手收尾」自動復原保險，徹底杜絕黑妖／弓手一鍵領穿後變空手掛機。
  - **10 項 P2 全數清零（`mod/mod-legion-prep.js`、`mod/mod-workbench.js`、`core/codex-service.js`、`rpg/rpg-scene-hall-modal.js`、`rpg/rpg-siege-defense.js`、`rpg/rpg-combat.js`）**：
    - **P2-1 每王裝備記憶真實生效**：單王進場開戰時自動記憶當下啟用方案 `activeId`，並於選王頁快換鈕旁增設方案切換鈕 `↻`（`#rpg-hall-cycle-preset`）即時記住偏好方案；
    - **P2-2 換穿失敗 UI 如實提示**：工作台改檢 `wr.ok && wr.equippedOk`，換穿未完成時改以橘字明示失敗原因與略過件數；
    - **P2-3 法系配裝權重與專屬副手保護**：法師／幻術士評分計入 `mmp`/`int`/`wis`/`mpR` 並保護法系職業限定副手（如瑪那水晶球、幻術士法書）不被普通物理盾替換；
    - **P2-4 軍團模組 SW 快取保活**：`MOD_WORKBENCH.getKeepUrls()` 匯出按需模組版本 URL 並由 `core/codex-service.js` `reconcileCode()` 納管，離線 PWA 零失效；
    - **P2-5 守城冷卻透明與例外退還**：明示「進場即起算 30 分鐘冷卻」，且 `switchMap` 例外時呼叫 `restoreSnapshot` 退還冷卻；
    - **P2-6 切角結果雙重驗證**：`switchToSlotSafely()` 檢查 `returnToCharacterSelect` 回傳並驗證目標 `currentSlot` 與 `player.cls`；
    - **P2-7 守城演練／正式戰績分開記錄**：帳本拆為 `formalBestTowerPct/Sec` 與 `practiceBestTowerPct/Sec`（保留舊鍵向後相容）；
    - **P2-8 祝福卷軸不重複前綴**：移除 `SIEGE_REWARD_POOL` 內 `blessed: true` 項目重複的「祝福的 」前綴；
    - **P2-9 守城敵軍禁止被回城卷軸重置**：`recallToSafeZone()` 略過 `m.isSiegeEnemy` 不進 `LEASH` 回城門補血；
    - **P2-10 介面文案去工程術語**：清理「絕不跨槽直寫」「安全承諾」「通關原子入帳」等內部用語。
  - **驗證**：擴充 `tests/unit/v580-legion-prep.test.mjs` 與 `tests/unit/v590-kent-siege-defense.test.mjs` 補齊全部回歸測試；雙簽章（`1230-1607` / `code-544c75790f53`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（79 支語法、65 支單元測試 550/550、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**。**未覆蓋**：實體手機實機觸控、離線 PWA 斷網實機切換觀測。

- **v5.9.0 肯特守城戰：可替換勝負引擎 × 肯特內城實景廣場 × 原廠守護塔與 3 波敵盟軍王攻防（1230-1459 · Antigravity 實作，基準 32ec8936f）**
  - **可替換勝負條件引擎（`rpg/rpg-combat.js`、`rpg/rpg-boss-ai.js`）**：
    - 將既有單王結算抽離為 `state.objective`（`mode: 'boss_kill' | 'siege_defense'`），既有 10 王單王、3 路線連戰與傲慢之塔 100% 維持 `boss_kill` 零退化；
    - `siege_defense` 模式引入中央守護塔（`18,000` 演練 / `32,000` 正式 HP、`dr: 10`）與 3 波敵軍波次推進（`waveDelaySec: 2.5s`）；敵軍自西北 `(7.5, 9.5)` 與東北 `(21.5, 8.5)` 雙鐵閘城門直撲中央守護塔 `(16.8, 16.8)`，響應我方騎士嘲諷（`<= 8` 格）與近身迎戰（`<= 4.2` 格）轉火保護塔體；
    - 第 3 波敵將【暗殺軍王史雷佛】具可斷招蓄力招式（`暗殺血刃風暴` / `軍王暗影絕命陣`），單殺敵將不提前結算、須全滅全部 3 波敵軍且守護塔存活才觸發勝利；守護塔歸零或指揮官陣亡則敗退（`castleLost: false`，**落敗絕不丟城、絕不改動原版城主資料**）。
  - **獨立按需子模組與 100% 原廠《天堂 1》美術（`rpg/rpg-siege-defense.js`、`rpg/map-prototype.js`、`rpg/rpg-scene-data.js`、`rpg/rpg-scene-assets.js`、`rpg/rpg-scene-vfx.js`、`rpg/rpg-scene-hud.js`、`rpg/rpg-scene-hall-modal.js`、`rpg/rpg-scene-report.js`、`rpg/rpg-save-bridge.js`、`rpg/rpg-scene.js`、`sw.js`）**：
    - 新增 `rpg/rpg-siege-defense.js`（`MOD_RPG_SIEGE_DEFENSE`，第 17 支按需子模組，登入頁 0 KB，`index.html` 維持 `75` 支 `<script>`，三支 2D 核心檔嚴格維持 `rpg-scene.js 1,386<=1,400`、`rpg-scene-hud.js 2,193<=2,200`、`rpg-scene-entities.js 1,426<=1,450`）；
    - 新增 `1920×1080` 真 `2:1` 斜角實景大底圖 `rpg/arenas/arena_kent_siege.jpg`（56px 邊緣羽化、零幾何方塊柱）與 `640×360` 選頁舞台圖 `rpg/ui/l1_boss_kent_siege_hd.jpg`；全部 7 種守城單位（`肯特守護塔`、8 向 `暴風之刃` 與 `毒蛇之牙`、`暗黑黑騎士`、`受詛咒的黑暗妖精騎士`、`暗殺軍王史雷佛`、`墳墓守護者騎士`）均經 `ANIM_MANIFEST` 核對 0-404；
    - 討伐殿堂新增第 5 分頁「肯特守城（3 波攻防）」，支援免費無限次守城演練與 30 分鐘冷卻正式防禦（通關依守護塔殘血百分比評級 `SSS`/`S`/`A`/`B`，透過 `saveBridge.commitSiegePayout` 單筆原子發放真實 `DB.items` 獎勵並具備 `runId` 去重與失敗完整回滾）。
  - **8 小時離線長掛壓測基準（回應 Opus 5.6 建議）**：以真實存檔 `fable5_save_1_slot1.json`（`mage Lv.85`）於龍之谷實跑 **8.00 小時**離線結算，耗時僅 **`4.2s`**（`0.5s`/離線小時、`sliceMax 251ms`、`save 17ms`、`fastEvents 26,522`、擊殺 `38,920`、獲物 `21,880`、`died: false`）。
  - **驗證**：新增 `tests/unit/v590-kent-siege-defense.test.mjs`（5 項全涵蓋 7 精靈 0-404、獎勵池 DB.items、連通性、3 波推進與軍王不提前結算、攻塔／嘲諷轉火／塔毀不丟城、獨立帳本與原子領獎回滾）；雙簽章（`1230-1459` / `code-1329bbe270e5`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（79 支語法、65 支單元測試 548/548、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實戰打通完整 3 波肯特守城並親眼覆核 5 張截圖（`.scratch/v590-verify/01_siege_tab.png`、`02_wave1_battle.png`、`03_wave3_boss.png`、`04_siege_victory_report.png`、`07_tower_bulls_eye.png`：`0 console.error`／`0 pageerror`／`0 HTTP>=400`，守護塔精準置於八角高台正中、41.3s 通關 SSS 銅牆鐵壁）。**未覆蓋**：實體手機實機觸控、正式存檔線上連續多小時頁內實跑觀測。

- **v5.8.0 分身軍團整備：軍團總覽 × 跨角色裝備升級建議 × 兩段式安全倉庫調度 × 每王裝備記憶（1230-1432 · Antigravity 實作，基準 bcdc9f19f）**
  - **獨立按需核心模組 `mod/mod-legion-prep.js`（`MOD_LEGION_PREP`，登入頁 0 KB，嚴格維持 `index.html <= 75` 支 `<script>`，0 DOM / 0 Emoji，預註冊 `AFK_TOGGLES` 逃生開關 `mod_legion_prep`）**：
    - **軍團總覽 `scanLegionOverview()`**：嚴格唯讀掃描同模式有角色的存檔槽（5s TTL 快取，絕不跨槽直寫未載入存檔），顯示等級／所在地／金幣／背包件數／身上 `+0` 非遺物件數／受僱傭兵狀態／2D 殿堂可打王數與王蹤情報，每列只給一條最關鍵動作建議；
    - **跨角色裝備升級建議 `computeCrossRoleUpgrades()`**：同時掃描共用倉庫與目前角色背包，100% 複用原版職業與性別頭像穿戴判定（`darkEquipOk`/`illusionEquipOk`/`dragonEquipOk`/`warriorEquipOk`/`royalEquipOk`/`reqAllowsClass`/`reqAvatar`），比對前先套強化上限 `clampEnSymmetric` 杜絕假紅，預設嚴格過濾保護鎖定品、遺物、詛咒品、不可進倉品與超強化裝；
    - **安全兩段式倉庫搬移**：階段 A（`depositItemsToWarehouse`，支援同堆疊多件拆件送倉）與階段 B（`withdrawAndEquipFromWarehouse`，取出並經 `MOD_EQUIP_PRESETS.applySlotMapAtomic` 原子換穿），強制安全區＋非沙盒＋寫入鎖守衛，全程走原版 `whTxnSnapshot`/`whTxnCommit` 並於搬移前後驗證 `verifyTransferConservation` 件數 100% 守恆；切角走原版 `returnToCharacterSelect`/`loadSelectSlot`/`loadEnterSelected`。
  - **工作台古典暗金新分頁與每王裝備記憶（`mod/mod-workbench.js`、`mod/mod-equip-presets.js`、`rpg/rpg-scene-hall-modal.js`、`scripts/stamp-code-versions.mjs`；0 觸碰快滿的 3 支 2D 核心檔）**：
    - 工作台新增 `legion` 分頁（右側配裝建議卡採 `position: sticky` 置頂零留白），並擴充 `stamp-code-versions.mjs` 自動壓印工作台按需載入模組 `?v=`；
    - `MOD_EQUIP_PRESETS` 新增 `bossMemory`（`getPreferredPresetIdForBoss`/`rememberBossPreset`，100% 相容 `SIG1`），2D 選王頁快換鈕自動預選上次討伐該王慣用方案（不做自動換回避免穿錯裝離線）。
  - **驗證**：新增 `tests/unit/v580-legion-prep.test.mjs`（4 項，含 `.testdata/` 7 份真實存檔掃描與兩段式件數守恆）；雙簽章（`1230-1432` / `code-3164d8a5b814`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（78 支語法、64 支單元測試 543/543、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 載入全部 7 份真實存檔完成端對端實機驗收（`.scratch/v580-verify/v580_v2_*.png`：登入頁 0 請求 `mod-legion-prep.js`、槽 4 王族為槽 6 幻術士精準挑出 10 件合法升級裝 → 送倉 10 件 → 切槽 6 取出並成功換穿 10 件，10/10/10 全中、`0 console.error`／`0 HTTP>=400`）並親眼覆核截圖。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.7.3 GPT 二輪終審殘留 6 項全清＋實景大底圖零方塊視覺收口（1230-1352 · Antigravity 實機拍圖＋故障注入修復，基準 bbddf7a4a）**
  - **存檔還原交易保護＋緊配額回滾反壓＋精準白名單（`core/save-engine.js`）**：
    - `applyPack()`／`runApply()` 於 `localStorage.clear()` 前新增 `_canWriteStorageNowForRestore()`（攔截 `_itemTransaction`、`_itemTransactionStorageBlocked`、`_itemCanWriteStorage()` 杜絕交易鎖定時誤清空原資料）；
    - 抽出共用 `_writeKeysWithQuotaRetry()`，讓正向還原與失敗回滾 100% 共用緊配額反向壓縮重試與逐鍵解壓內容驗證（回滾失敗時嚴禁重啟計時器並保留 `window.__l1RestoreRescueSnapshot` 救援快照）；
    - `RESTORE_LZ_WHITELIST` 完整錨定 `lineage_idle_save_\d+(?:_classic)?(?:_test)?(?:_bak)?$`，實測 `lineage_idle_save_1_lock` 與 `fb5_clan_state_v1_lock` 5,000 字皆 100% 維持明文。
  - **8 人掩體零抖動＋任意起點零踩熔岩＋騎士蓄力即時搶斷（`rpg/rpg-combat.js`、`rpg/rpg-companion-ai.js`）**：
    - `[C]` 掩體保命期間停用 `separateCompanions()` 並加抵達滯後（`<=0.32` 定錨、`>0.72` 重移）與 8 人分散站位，徹底消除 8 人抵達掩體後的尾段來回抖動；
    - 掩體直走與 A* 均排除 `GROUND.LAVA_EDGE (7)`，實測吉爾塔斯 `(10.5,10.5)`／`(22.5,17.5)`／`(23.5,17.5)` 皆 **0 幀踩熔岩**；
    - 騎士於首領開始蓄力時搶斷判定不再受普攻 `attackCd <= 0.15` 延遲（自然普攻冷卻 0.8s 下第 1 幀即可搶斷）。
  - **實景大底圖徹底拔除幾何方塊柱（`rpg/map-prototype.js`、`rpg/rpg-scene-renderer.js`）**：真 Chrome 實拍抓出 `standaloneVisual` 在實景大底圖下退回單色方塊柱，立即移除；黑長者／長老 3 座 `terrainCover`（`(11,18)/(18,17)/(18,9)`）100% 對齊大底圖真實風化斷柱，吉爾塔斯 6 座外緣黑曜方尖碑歸位大底圖原座標並如實調整文案，重拍真 Chrome 兩張 `1280×800` 截圖（`.scratch/v572-verify/v573_{blackelder,giltas}.png`）親眼確認零方塊完美融景、`0 console.error`／`0 HTTP>=400`。
  - **驗證**：擴充 `tests/unit/v571-opus-redteam-fixes.test.mjs` 與對齊 `tests/unit/v560-classic-arenas.test.mjs`；雙簽章（`1230-1352` / `code-b87cb3cfc5a2`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（77 支語法、63 支單元測試 539/539、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.7.2 Codex GPT-6.3-Astra 跨模型紅隊終審 10 項全清止血包（1230-1316 · Antigravity 依 GPT 故障注入報告修復，基準 f13c0b607）**
  - **P0 阻塞級修復（`core/save-engine.js`）**：
    - **P0-NEW-1 整包還原失敗完整回滾＋消除順序相依重試錯誤**：`applyPack()` 於 `localStorage.clear()` 前建立完整原裝置鍵值快照 `_snapshotLocalStorage()`，任一鍵最終寫入失敗立即 `_rollbackLocalStorage()` 逐鍵復原並於 `runApply()` 恢復遊戲計時器；重試改保留已壓縮之最小候選值 `candVal`（不再退回未壓縮原字串）；
    - **P2-NEW-4 精準白名單排除明文鎖**：`RESTORE_LZ_WHITELIST` 精確限定已知走 `_lzGet()` 解壓之 4 類鍵與合法後綴，嚴格排除 `fb5_clan_state_v1_lock` 與所有明文設定鍵。
  - **5 項 P1 戰鬥與尋路修復（`rpg/rpg-combat.js`、`rpg/rpg-companion-ai.js`）**：
    - **P1-NEW-1 反傷停手清排隊技＋跨場恢復**：克特／吉爾塔斯反傷停手時同步清 `pendingSkillSlot` 與 `path` 零反彈，`recallToSafeZone`／`revivePlayer`／`setMap` 自動恢復 `state.autoAttack = true` 不殘留停手；
    - **P1-NEW-2 王族戰歌全系統一**：抽出 `getActiveRoyalBannerBonus()` 同步套用主角物理、法師魔力彈、幻術奇古獸、主角主動法術與同伴魔攻／魔法技，到期精準歸零；
    - **P1-NEW-3 騎士留冷卻搶斷＋真實施法點座標**：非蓄力且騎士／主角血量健康時真正保留【衝擊之暈】冷卻給首領蓄力搶斷，`tryInterruptTarget` 事件 `castU`/`castV` 改報真實 `cast.castU`/`cast.castV`；
    - **P1-NEW-4 掩體持久 A* 尋路消除原地震盪**：為 `[C]` 掩體新增持久 `_coverTarget`/`_coverPath` 逐節點跟隨，黑長者 1/4 人掩護率由 `0% → 81.5%`、長老 1/4 人由 `0%/7.9% → 47.9%/71.2%`；
    - **P1-NEW-5 掩體選點嚴禁進熔岩**：`resolveCoverHoldSpot` 嚴格排除 `GROUND.LAVA_EDGE (7)`，實測吉爾塔斯 `[C]` 119 幀 **0 幀踩熔岩**且掩護率達 `93%+`。
  - **3 項 P2 拋光（`rpg/map-prototype.js`、`rpg/rpg-scene-renderer.js`、`rpg/rpg-companion-ai.js`、`rpg/rpg-combat.js`）**：吉爾塔斯 4 座內側方尖碑與黑長者／長老 2 座內移斷柱加 `standaloneVisual: true` 與主題色調，於 HD 大底圖上同步渲染高清柱體確保視覺與碰撞 1:1 重合；妖精三重矢補齊倒地即停，妖精／龍騎 `hits` 回報實際出手數；`resetSquadTacticStates` 補清王族 `preciseUntil`/`preciseAmp` 與 `_coverPath`。
  - **驗證**：全面升級 `tests/unit/v571-opus-redteam-fixes.test.mjs`（補齊真實 `LZString` 配額故障注入、鍵順序互換、5 王 × 全 1~8 人隊伍 40 組壓測、全系戰歌實傷與到期歸零、反傷停手清排隊、騎士留冷卻與斷招座標、妖精龍騎倒地 `hits=1`、3 圖 `[C]` 掩護率與零熔岩）；雙簽章（`1230-1316` / `code-3570f5670a5f`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（77 支語法、63 支單元測試 539/539、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**。**未覆蓋**：吉爾塔斯／黑長者新增可視內柱之真 Chrome 畫面目視（待需要時重拍）、實體手機實機觸控、整夜長掛實機觀測。

- **v5.7.1 Claude Opus 5.6 紅隊複審全數清零止血包（1230-1242 · Antigravity 依 Opus 5.6 實測報告修復，基準 4e4bcbbb1）**
  - **P0 阻塞級修復（`rpg/rpg-companion-ai.js`）**：
    - **P0-1 騎士打四大龍整場卡 CHASE 不出手**：`resolveClassSiegeSpot` 中 `reachBase` 由 `tgt.hitboxRadius - 0.6`（`3.0`，與 `holdDist = 3.0` 及 `0.05` 停步容差撞死）修正為 `Math.max(2.4, tgt.hitboxRadius - 1.1)`（`2.5`，對齊 `GILTAS_SIEGE_RADIUS`），實測 5 巨型王 × 隊伍 1/2/4/6/8 人共 25 組 60 秒內全數正常出手與斷招。
  - **7 項 P1 高影響修復（`core/save-engine.js`、`rpg/rpg-combat.js`、`rpg/rpg-companion-ai.js`、`rpg/rpg-scene-hud.js`、`rpg/map-prototype.js`）**：
    - **P1-1 整包還原壓縮白名單對齊真實鍵名**：將壓縮白名單修正為真實走 `_lzGet()` 解壓之 4 鍵（`lineage_idle_save_`、`fb5_pet_roster`、`lineage_idle_warehouse`、`fb5_clan_state_v1`），徹底移除無白名單之明文壓縮後備，杜絕把 `afk_hist_*`／`mod_smart_afk_*`／`mod_squad_*`／`fb5_mercenary_employment_v1_*`／`fb5_deleted_role_guards_v1` 壓成 `LZ1:` 導致重載變空；小鍵撞配額時改回頭壓縮已寫入的白名單大鍵騰空間後再原樣重寫。
    - **P1-2 法師自動聖結界不觸發**：`player` 初始物件補 `mercBarrierUntil: 0, mercBarrierMult: 1`，判斷式改用 `(hooks.player.mercBarrierUntil || 0)`，實測未按 `[X]` 也會在低血／王蓄力時自動套盾。
    - **P1-3 王族戰歌無實傷＋清理兩處誤貼**：移除前版誤貼到 `beginManualMove` 與 `executeCompanionStrike` 的殘碼；將 `royalBanner` 正式封裝進 `sharedBuffs.merc_royal_banner` 並接入 `getPlayerAttacker()`，實測主角與同伴皆真實吃滿戰歌增傷命中。
    - **P1-4 熱鍵 `1` 防繞過暈眩＋反傷明確停手**：刪除 `toggle_attack` 繞過 `isPlayerStunned()` 的立即出刀，交由主迴圈安全執行；當目標處於克特反傷架勢或吉爾塔斯血壁時按 `1` 即時切換停手並顯示「已暫停普攻（避開反傷）」。
    - **P1-5 黑暗妖精主動繞背**：新增 `computeDarkFlankStep()` 並接入 `stepCompanions`，進射程後若仍在首領正面會邊打邊沿圓弧繞至背側（30 秒實測在王背後時間佔比 `>= 40%`）。
    - **P1-6 吉爾塔斯／黑長者掩體柱真實可用**：吉爾塔斯 4 座 `terrainCover` 方尖碑移入內緣岩台 `(8,13)/(10,8)/(16,8)/(11,19)`（避開 `u=14` 正南測試點），黑長者／長老外緣 2 柱移至 `(8,5)/(11,18)`，實測全部掩體柱背後皆具備真實可躲格。
    - **P1-7 騎士斷招真暈眩＋留冷卻搶斷**：補寫 `targetMob.stunUntil = now + 2.0` 與 `stunSec`/`staggerMult`/`castU`/`castV`，移除無效 `cast.uninterruptible`，且首領無蓄力高血時優先留【衝擊之暈】冷卻搶斷蓄力大招。
  - **6 項 P2 防禦與體驗拋光（`rpg/rpg-combat.js`、`rpg/rpg-companion-ai.js`、`rpg/rpg-scene-vfx.js`）**：`setMap`／復活／回安全區統一呼叫 `resetSquadTacticStates()` 清空戰術指令、戰歌、結界、嘲諷、堅固與首領破甲／削弱殘留；龍騎屠宰者迴圈與吸血前檢查 `comp.state !== 'DOWNED' && comp.hp > 0` 防死後回血；法師補血移至 `[C]` 掩體判斷前讓保命期間照常救人；`[C]` 直線受阻改走 `iso.findPath` 繞障；`companion_attack` 帶 `ev.classSkill` 時略過普攻飛箭消除三重矢特效重疊。
  - **驗證**：新增 `tests/unit/v571-opus-redteam-fixes.test.mjs`（4 大組硬核實戰壓測，含 5 巨型王 × 5 隊伍人數 60 秒全量掃描）；雙簽章（`1230-1242` / `code-8b2fda69f919`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（77 支語法、63 支單元測試 539/539、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**。**未覆蓋**：未另開真 Chrome 重拍實戰截圖（本次為純邏輯／站位／存檔修復，已由 Node 60 秒實戰壓測與真瀏覽器冒煙覆蓋）、實體手機實機觸控、整夜長掛實機觀測。

- **v5.7.0 八職分身傭兵 AI 深度特化＋戰場一鍵戰術指令系統（1230-0820 · Antigravity 獨力實作，基準 40ff33c09）**
  - **獨立按需子模組 `rpg/rpg-companion-ai.js`（`MOD_RPG_COMPANION_AI`，第 16 支按需子模組，登入頁 0 KB，0 Emoji，Node 單元測試自動 `require` 互通）**：
    - **全 8 大職業分身傭兵專屬戰術行為與站位特化（`CLASS_AI_SPECS`、`resolveClassSiegeSpot`、`computeElfKiteStep`、`tryCastClassTacticSkill`）**：
      - **騎士**：正面扛線（`aggroWeight: 8.0`），首領蓄力時主動以【衝擊之暈】嘗試斷招開破綻（平常 45%／護主期間 75%）並啟動 5 秒【堅固防護】減傷 28%＋挑釁嘲諷（仇恨 `×2.5`）；
      - **法師**：首領蓄力或主角低血優先為主角套上 4.5 秒【聖結界】（減傷 25%），安全空檔轟出 `1.75×` 火系【流星雨】；
      - **妖精**：維持 5 格安全距離（貼王 `<2.6` 格自動後撤風箏不硬吃順劈），週期連射【三重矢】（`0.78×3` 三連箭特效壓制）；
      - **黑暗妖精**：主動繞至首領背面避開正面扇形龍息，施放【破壞盔甲】掛 5.5 秒全隊 `+14%` 易傷；
      - **王族**：吹響【灼熱武器】6.5 秒全隊戰歌（全隊傷害 `+6`、命中 `+4`）並標記【精準目標】；
      - **龍騎士**：三連【屠宰者】（`0.72×3`）並依實傷 18% 汲取生命續航；
      - **幻術士**：無視半數魔抗【心靈破壞】並掛 5.5 秒【心靈削弱】降低首領傷害 12%；
      - **戰士**：雙斧重劈【泰坦裂地】（`1.85×`＋`1.4×` 破綻部位傷害），半血以下同步觸發【泰坦狂怒】減傷 22%。
    - **戰場即時「一鍵戰術指令」系統（`[Z]` 集火強攻 / `[X]` 護主防守 / `[C]` 掩體保命，`rpg/rpg-combat.js`、`rpg/rpg-scene.js`、`rpg/rpg-scene-hud.js`、`rpg/rpg-scene-vfx.js`、`styles/rpg-scene.css`，維持 `rpg-scene.js` `1,377<=1,400` 與 `rpg-scene-hud.js` `2,196<=2,200` 行）**：
      - `[Z] 集火`（8s / CD 18s）：全隊分身傭兵傷害 `+15%`、移速 `+15%`、立即縮減職業技冷卻 50%；
      - `[X] 護主`（8s / CD 18s）：騎士／戰士強制嘲諷扛正面、法師立即替主角套聖結界並加速補血；
      - `[C] 掩體`（6s / CD 16s）：全隊自動尋路躲至最近 `terrainCover` 掩體柱後方（無柱則拉開 7.2 格安全帶）並回復 8% HP；
      - 同步於 BOSS 條戰術區新增古銅暗金單行 3 格指令列（`#rpg-order-bar`）與全 8 職原廠 `Sprite.pak` 施法特效、飄字與戰報日誌（並修正同伴斷招事件補齊 `stunSec: 2.5` 杜絕 `undefineds`）。
  - **驗證**：新增 `tests/unit/v570-companion-ai-orders.test.mjs`（4 項，涵蓋全 8 職招牌技觸發、黑妖繞背＋妖精風箏、三條一鍵指令與衛生守門）並更新 `v412-rpg-scene-modular.test.mjs`（16 支按需子模組）；雙簽章（`1230-0820` / `code-01e5b0a2aff7`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（77 支語法、62 支單元測試 535/535、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 載入滿等真實存檔打水龍法利昂實測（`.scratch/v570-verify/run-v570-live.mjs`，登入頁 0 請求 `rpg-companion-ai.js`、`0 console.error`／`0 pageerror`／`0 HTTP>=400`）並親眼覆核 2 張實戰截圖（騎士連續打斷寒冰噴吐與巨水炮、法師轟流星雨、妖精連射三重矢、峰值 DPS `1,057`、`[C]` 指令全員躲至內角斷柱後方）。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.6.1 滿等老手（Lv.84–85・7 存檔）深度實玩體檢全套修復包（1230-0742 · Antigravity 獨力實作，基準 3b84e840c）**
  - **2D 討伐殿堂實戰與 HUD 修復（`rpg/rpg-combat.js`、`rpg/rpg-scene.js`、`rpg/rpg-scene-hud.js`、`rpg/rpg-scene-hall-modal.js`、`styles/rpg-scene.css`，維持 `rpg-scene.js` `1,394<=1,400` 與 `rpg-scene-hud.js` `2,189<=2,200` 行，0 Emoji）**：
    - 修復水龍法利昂實戰本尊輸出 `0%` 雙根因：① `computePhysicalHit()` 補齊 `mob.role === 'boss'` 套用原版頭目物理命中軟下限（對齊 `js/03-combat-core.js` `physicalHitSoftFloor`）；② 熱鍵 `1`／`F5`（`toggle_attack`）改為鎖定目標並持續普攻、立即嘗試出刀，杜絕誤關 `autoAttack` 導致角色站在王前發呆；
    - 2D 嵌入式模式在右側放置端 Buff 列顯示時（`html.l1-buff-bar-visible`），`#rpg-dps-dock` 自動左移讓位 `calc(var(--l1-buff-size, 32px) + 26px)` 並提權 `z-index: 22`，與 Buff 列清晰並排零遮擋；
    - 進 2D 殿堂後左下角圓章維持顯示角色真實 `MR`（不再被擊殺數覆寫為 `0`）；載入進度條去現代藍改暗金，且自動彈出選王窗前即刻移除零壓字；頂欄變身縮寫精修（「變身:烈焰死騎」不截字）；連戰試煉隱藏前一張單王抗性快換鈕；傲慢之塔離開彈窗改顯示「重新挑戰本層」。
  - **放置端共用倉庫、組隊、裝備工作台、系統選單與備份壓縮強化（`ui/l1-dock.js`、`ui/l1-window-manager.js`、`js/12-npc-quests.js`、`core/items-economy.js`、`mod/mod-workbench.js`、`mod/mod-shell-integrate.js`、`mod/mod-assistant.js`、`styles/windows.css`、`core/save-engine.js`）**：
    - 共用倉庫金幣加千分位、「數量：全部」單行不折行、全存／全取補清晰中文標籤並全面去藍紅改古銅暗金、雙欄清單撐滿可視區一次顯示 7+ 列；
    - 雙龍 HUD 背包清倉評估補傳完整 `deps`（`DB.items`）並套用 `.toLocaleString()`，與清倉試跑／遊戲助手口徑 100% 一致；「殿堂」頁籤提示更新為「10 大 BOSS」；
    - 組隊視窗展開高改 `472` 並夾緊留白（永遠不壓蓋左下地名條）、`.l1-ally-skill-card` 設 `flex: 0 0 auto !important` 徹底解決技能手風琴展開截字、空狀態修正為「其餘 15 個存檔槽」且零孤字折行；
    - 系統選單加高至 `478px` 讓 7 項目免捲動直見「返回角色選擇神龕」；配裝比較補齊全部 10 王（含吉爾塔斯與四大龍）並微寬裝備／背包浮動窗（`504/512px`）讓第一屏直見 DPS 結果卡；清倉試跑卡、魔改沙盒按鈕、快速戰況彈窗「單王討伐」鈕（同步避開組隊窗右緣）與設定頁殘留 Tailwind 冷藍灰（`settings_auto`／`settings_sandbox` `modernBlueCount` 全歸 `0`）全面收斂為古典暗金；
    - 整包備份還原 `applyPack()`（`core/save-engine.js`）新增 `_compressIfNeededForRestore()`，對超過 4KB 之未壓縮主存檔鍵自動以 `LZ1:` 壓縮寫入，杜絕 7 槽以上滿等老手還原撞破 5MB 配額。
  - **驗證**：新增 `tests/unit/v561-veteran-fixes.test.mjs`（3 項）；雙簽章（`1230-0742` / `code-d6989f08d22a`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、61 支單元測試 531/531、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；重跑滿等 7 存檔真 Chrome 實機驗收（`.scratch/veteran-playtest/run-veteran-playtest.mjs`，`0 console.error`／`0 pageerror`／`0 HTTP>=400`）並親眼逐張覆核修後截圖（水龍本尊出刀爆擊 `44.3 DPS`、右側 Buff 零壓蓋 DPS 面板、左下 `MR 70`、倉庫滿高千分位、組隊零壓地名零截字、系統選單一屏 7 項）。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.6.0 經典六王非圓壇地貌重製＋全 11 座 2D 討伐殿堂互動地形大一統（1230-0501 · Antigravity 獨力實作，基準 ca5cfaa56）**
  - **3 座全新非圓壇 `1920×1080` 真 `2:1` 斜角實景大底圖與 1:1 格網校準（`rpg/arenas/arena_{blackelder,baphomet,giltas}.jpg`、`rpg/rpg-bundle-manifest.js`，零污染 `assets/`）**：
    - 黑長者／長老（`arena_blackelder.jpg`）：《龍之谷荒原雷霆峽谷裂脊》不規則破碎石板崖台＋東南石橋＋2 座冰藍雷紋引雷碑＋4 座風化斷柱（封鎖前景高柱 `(18,17)` 柱身 `(17,16)` 與柱頂 `(16,15)` 投影格並對焦 `(11.5, 10.5)`，杜絕角色視覺踩上柱頭且維持 12 人滿編散開暢通）；
    - 巴風特（`arena_baphomet.jpg`）：《說話之島地監深處：血獄熔鐵工坊地穴》不對稱玄武岩長廳＋西南石階橋＋東北拱橋＋4 座惡魔炭火火盆掩體柱＋北／東側熔岩河裂縫；
    - 吉爾塔斯（`arena_giltas.jpg`）：《受詛咒的黑妖聖地：崩毀魔界裂隙》不規則撕裂黑曜岩聖地＋中央熾紅異界火山魔坑（精準對齊 `(14.0, 13.5)`）＋東南崩壞斷橋＋6 座暗紫魔能黑曜方尖碑。
  - **全經典六王互動地形機制與環境電弧實裝（`rpg/map-prototype.js`、`rpg/rpg-combat.js`、`rpg/rpg-scene-renderer.js`，0 Emoji）**：
    - 黑長者／長老／克特：`terrainBeacons`（2 座避雷晶碑／銀焰避雷柱）吸納雷系落雷為全隊充能 `[R]` 奧義 `+12%`，並於 `initArenaCinema()` 接通高空分岔電弧；4 座風化斷柱／審判銀柱支援掩體擋招 `65%`；
    - 巴風特／吉爾塔斯：4 座火盆柱／黑曜方尖碑掩體擋招 `65%`＋外緣 `GROUND.LAVA_EDGE` 地熱灼傷帶；
    - 死亡騎士王：大殿 6 座古墓石柱升級 `terrainCover` 掩體擋招 `65%`＋東北 `(19..21, 9..11)`／西南 `(7..9, 19..21)` 兩座淨化聖水淺池 `GROUND.SHALLOW_WATER`（撲滅地獄火灼燒＋每 2 秒回魔 `+4`）。
  - **同步完成路線 5 獨立唯讀滿等老手體檢（`Veteran Lv.84 Playtester`）**：載入 `.testdata/` 全 7 份 Lv.84–85 真實存檔於 `1280×800` 真 Chrome 巡檢 39 張截圖（`0 console.error`／`0 pageerror`／`0 HTTP>=400`，無記憶體外洩），精準抓出 7 項 P1 滿等日常痛點（含水龍近戰本尊 0% 輸出、2D 右側放置 Buff 列遮蓋 DPS 面板、共用倉庫壓縮折行、背包可清件數矛盾等），待 `v5.6.1` 一併收斂。
  - **驗證**：新增 `tests/unit/v560-classic-arenas.test.mjs`（4 項）並同步 `arena-v240.test.mjs`／`v300-rpg-theme.test.mjs`；雙簽章（`1230-0501` / `code-8c0f267f033e`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、60 支單元測試 528/528、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實拍全 5 座經典殿堂實戰畫面（`.scratch/v560-verify/run-v560-live.mjs`，`0 console.error`／`0 HTTP>=400`）並親眼逐張審查確認零穿幫。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.5.1 手機直式選角／創角純 Flex/Grid 流式重構（1229-0146 · Antigravity 獨力實作，基準 8290e6c4b）**
  - **拔除手機版絕對像素座標（`css/style.css`、`styles/login-shrine.css`、`core/codex-service.js`、`ui/mobile-compact.js`，桌機版零變動）**：
    - 選角 `#load-art-stage` 改為 `display: flex; flex-direction: column` 純文流，`#load-page-tabs`／`#load-info-panel`／`#load-action-panel` 依序自然排版（`fitLoadStage()` 偵測為 Flex 時自動放手不再寫 `minHeight`）；
    - 創角 `#creation-panel` 改為全螢幕覆蓋層內純 Flex/Grid 文流，**隱藏手機直式人像（`#creation-avatar-stage`）**讓 `390×844`（總高 `751px`）整頁從簡介到「返回」一屏到底無需捲動；6 項能力配點改為 `2×3` Grid 格並**完整保留原版燙金發光 Georgia 英文全名**（`Strength / Dexterity / Constitution / Wisdom / Charisma / Intelligence`），徹底消除按鈕互撞。
  - **驗證**：擴充 `tests/unit/v550-newbie-ux.test.mjs`；雙簽章（`1229-0146` / `code-31cdd2928df0`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（524/524、`FORBIDDEN_HITS=0`）**；真 Chrome 實測 `360×740`、`390×844`、`430×932` 三尺寸手機（`.scratch/newbie-playtest/verify-v551-mobile-flow.mjs`）皆 `overflowX=0`、`statOverlap=0`、`clsOverlap=0`、`allBtnInside=true`、`avatarHidden=true`、`0 console.error`，`390×844`／`430×932` 全頁一屏直達（`backBtnBottom=751`），並高解析目視確認零互撞。**未覆蓋**：實體手機觸控手感。
  - **新手出村路線、進村引導、陣亡復活與 HUD 精修（`js/11-world-map.js`、`ui/l1-window-manager.js`、`ui/l1-dock.js`、`styles/client-shell.css`、`styles/windows.css`）**：
    - 保留 `silver_knight` 原版龍龜生態不動；將銀騎士村地圖下拉排序調整為 `銀騎士村莊 → 新兵修練場 → 銀騎士村周邊`，且首次按「出發」無歷史圖時預設導往 `training`（新兵修練場）並即時於 `changeMap()` 尾端同步 `updateUI()` 讓按鈕立即轉為 **`回村`**；
    - 單人新手首次進村不自動強開左上角「組隊（單人）」浮窗，改呈現輕量可關閉之「冒險啟程指引」卡（`sessionStorage` 記錄、0 存檔污染）；放置野外陣亡於舞台中央顯示古銅暗金「角色已陣亡 — 祈求復活回村」覆層；
    - 剛進村未滿 30 秒且 0 擊殺時右下「金幣淨收」顯示「統計中」（杜絕買水外插 `-26,640/時`）；統一雙龍 HUD 左右日誌欄 `12.5px` 字級防裁切；修正 2D 快捷鍵 `F11/F12` 格底暗字重影；改善多視窗自動錯開並壓低 NPC 互動／共用倉庫視窗高度避開上下 HUD。
  - **創角神龕引導、登入頁清理、去藍灰與手機 `390×844` 首屏優化（`index.html`、`js/13-shop-save.js`、`styles/login-shrine.css`、`css/style.css`、`styles/classic-theme.css`、`mod/mod-bootstrap.js`、`core/codex-service.js`、`ui/mobile-compact.js`）**：
    - 清理登入頁上游「Astra 6」口語雜訊；創角 8 職紋章全面補上中文職稱、剩餘點數明確標示「單項上限 20」、未配完點數時開始鈕顯示「尚餘 N 點未分配」；
    - 共用倉庫關閉鈕改 **`關閉`** 並將倉庫內按鈕、魔改總控台「前往建立快照／存檔保險箱」、手機版「討伐」鈕與手機吐司全面去藍灰改古典暗金；
    - 手機 `390×844` 選角降底圖透明度消除英文重影並緊縮版面讓頁碼 `1~4` 歸位且「創新角色／匯入進度」一屏直達；手機創角避開左上「外掛」鈕且不裁半字；手機進村無離線摘要時預設收合底部日誌抽屜、吐司下移避開 HP/MP 條並微調下拉選單防裁尾字。
  - **驗證**：新增 `tests/unit/v550-newbie-ux.test.mjs`（6 項）；雙簽章（`1229-0103` / `code-2b60e993cbec`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、59 支單元測試 524/524、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 以全新空存檔實跑桌機 `1280×800` 與手機 `390×844` 全流程（`.scratch/newbie-playtest/verify-v550-newbie.mjs`，`0 console.error`、`0 HTTP>=400`、`mobileOverflowX=0`）並親眼逐張審查全部 10 張修後截圖。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測、以及 2D 殿堂實戰打到實際敗退畫面點擊 `#rpg-rep-exit-idle`（該路徑已透過單元測試與靜態綁定驗證）。

- **v5.4.0 HD-2D 電影級大氣光影與首領環境聯動系統（1228-0321 · Antigravity 獨力實作，基準 130c4b6d6）**
  - **淘汰空心氣泡與無源圓點，全面升級為 4 層 HD-2D 電影光影（`rpg/rpg-scene-renderer.js`，0 Emoji，0 外部新圖檔，`powersave` 一鍵歸零開銷）**：
    - ① **體積斜射光束（God Rays，`fx_cinema_godray`）**：依 11 座殿堂主題高空斜灑呼吸光柱（傲慢紅毯暗金教堂光、水龍青藍水光、地龍翡翠洞頂光、風龍冷銀雷光、火龍熔岩暖柱、100F 星月紫銀光）。
    - ② **貼地有機流霧（Layered Fog，`fx_cinema_fog`，`depth -44000`）＋前景電影散景（Parallax Bokeh，`fx_cinema_bokeh`）**：在大底圖之上、角色與石柱腳下鋪設隨風橫移的多層柔霧，並於鏡頭最前景配置 5 顆極淡柔失焦光斑營造電影景深。
    - ③ **源頭驅動特效（Diegetic Sources）**：水龍全面淘汰空心小氣泡圈（`strokeCircle = 0`），改於四角靈泉池面綻放 2:1 斜角焦散漣漪與冷霧；火山／火盆改為帶白熱亮核的拖尾炙熱餘燼；風龍雙側避雷晶碑定時向高空跳躍分岔靜電電弧配斜掠疾風流絲；地龍僅由 3 座翠綠晶柱緩慢溢出翡翠光塵。
    - ④ **首領狀態聯動全場大氣**：首領詠唱大招期間平滑加深四周暗角聚焦戰場、同步提亮體積光束與火盆光源並觸發對應元素遠雷／暖赤／寒霜邊緣微反光；半血狂暴自動加速流霧與餘燼流速 `×1.55` 營造壓迫感。
  - **驗證**：新增 `tests/unit/v540-cinema-atmosphere.test.mjs`（3 項）；雙簽章（`1228-0321` / `code-da9b6ae2c4f2`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、58 支單元測試 518/518、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實拍 5 座殿堂與手機 `390×844` 共 6 張截圖並親眼逐張確認零空心氣泡、光影層次自然且 `0 console.error`／`0 pageerror`／`0 HTTP>=400`、`mobileOverflowX=0`。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.3.3 原廠《天堂 1》法術精靈遮覆式招式預警（1228-0311 · Antigravity 獨力實作，基準 bd190d551）**
  - **100% 美術風格統一（`rpg/rpg-scene-vfx.js`、`rpg/rpg-scene-entities.js`，0 Emoji，0 新增外部檔案）**：徹底移除現代平滑漸層圓盤／幾何三角形預警與王身邊 5 顆程式浮點；改用圖集內既有的 1998 原廠《天堂 1》`Sprite.pak` 法術精靈（鎖定最飽滿中段影格區間、零 GC Y-Sort 精靈池 `telegraphFxSprites`）鋪滿並遮覆真實判定範圍——地龍外環雙層 22 座 `fx_earthquake`/`fx_flame_quake` 地裂岩爆（內圈清淨安全）、水龍扇形 18 座 `fx_tornado`/`fx_haste` 冰霜風暴陣、火龍扇形 18 座 `fx_blaze`/`fx_flame_quake` 烈焰火海、風龍／眼魔圓形 `fx_thunder_storm`/`fx_lightning_strike`/`fx_stun` 狂雷電陣、相消／血壁 `fx_call_ally`/`fx_haste` 紫紅魔陣；互動地形底標亦同步改用原廠 `fx_haste`/`fx_stun` 微光，巨龍腳下目標環進一步收斂至 `alpha 0.24`。
  - **驗證**：雙簽章（`1228-0311` / `code-82cf0ee0c349`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、57 支單元測試 515/515、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實拍 5 座殿堂與手機 `390×844` 共 6 張截圖並親眼逐張驗收（`0 console.error`／`0 pageerror`／`0 HTTP>=400`、`mobileOverflowX=0`）。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.3.2 貼地有機羽化招式預警與地面深度分層重構（1228-0256 · Antigravity 獨力實作，基準 fc204f14c）**
  - **根治預警「浮在角色／巨龍／石柱上方」與「向量硬線感」（`rpg/rpg-scene.js`、`rpg/rpg-scene-vfx.js`、`rpg/rpg-scene-entities.js`，0 Emoji，維持 `rpg-scene.js` 1,387 <= 1,400 行）**：
    - ① **正確深度分層**：新增 `this.groundTelegraphGfx`（`depth -40000`）與貼地柔光預警精靈池（`depth -42000/-39500`，位於大底圖 `-100000` 之上、所有角色／傭兵／寵物／石柱／四大龍之下），所有單位真實「踩在」預警光暈之上、不再被線條攔腰切過。
    - ② **離線 Canvas 烘焙有機羽化貼圖（0 外部圖檔）**：新增 `ensureTelegraphTextures()` 一次性烘焙 `rpg_telegraph_disc_soft`、`rpg_telegraph_wave_soft`、`rpg_telegraph_ring_safe`（徑向柔光衰減＋有機雲霧噪斑＋破碎古刻痕），全面取代 CAD 式 `strokeEllipse` 硬死線；扇形龍息改採多層羽化漸層氣霧帶＋翻湧熱浪／寒流＋飄動微塵；同步將巨龍腳下刺眼亮紅目標鎖定環柔和收斂為貼地暗赤微光。
  - **驗證**：雙簽章（`1228-0256` / `code-53bb8eff110c`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、57 支單元測試 515/515、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實拍全 5 座新地貌＋手機 `390×844` 共 6 張截圖並親眼逐張確認預警完全貼地融景、所有角色／巨龍立於上方且 `0 console.error`／`0 pageerror`／`0 HTTP>=400`、`mobileOverflowX=0`。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.3.1 暗黑寫實 HD-2D 古典魔法陣招式預警重製（1228-0247 · Antigravity 獨力實作，基準 bd846a38f）**
  - **淘汰高飽和塑膠亮紅粗框與突兀直線（`rpg/rpg-scene-vfx.js`，0 Emoji）**：將全形狀 BOSS 地面預警（圓形／扇形龍息／甜甜圈外環／血壁）重製為三層羽化暗黑外暈＋低透明透底石紋＋各元素屬性專屬古典色盤（火炎暗赤古銅、寒冰深海霜銀、雷電深靛銀藍、大地焦褐古銅配溫潤古玉內圈、相消／血壁深紫金）；圓形改為雙層反轉虛線符文弧＋8 枚古咒星點（移除車輪輻條直線），扇形改為雙波弧形氣流推進＋外弧符文刻點（移除突兀純黃中線）；順手修正 `renderOverlaysAndVfx` 中 `nowMs`/`allowVfx` 宣告順序使互動地形底環正常以極淡虛線符文呈現（`alpha <= 0.22`）。
  - **驗證**：雙簽章（`1228-0247` / `code-c50eb78b9410`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、57 支單元測試 515/515、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 重拍全部 6 張實機對照圖（`0 console.error`／`0 pageerror`／`0 HTTP>=400`、`mobileOverflowX=0`）並親眼審查確認融景且邊界清晰。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.3.0 五座非圓壇地貌重製＋四項互動地形機制（1228-0236 · Antigravity 獨力實作，基準 0d599cca7）**
  - **5 座全新非圓壇 `1920×1080` 真 `2:1` 斜角實景大底圖與 1:1 碰撞對位（`rpg/arenas/arena_{antaras,fafurion,lindvior,valakas,toi_hall}.jpg`、`rpg/map-prototype.js`、`rpg/rpg-bundle-manifest.js`）**：
    - 地龍安塔瑞斯：龍之谷天然鐘乳石溶洞＋3 座發光翠綠晶柱掩體（`(9,16)`/`(19,11)`/`(18,25)`）；
    - 水龍法利昂：氣室結界內的半淹沒十字大理石神殿長廊＋4 座內角斷柱掩體＋四角滲入靈泉浸水池（新增 `GROUND.SHALLOW_WATER = 6`）；
    - 風龍林德拜爾：暴風峽谷高空對角長廊斷橋＋中段雙側突台避雷晶碑（`terrainBeacons`：`lightning_rod` `(15,8)`/`(16,22)`）；
    - 火龍巴拉卡斯：火山熔岩裂谷雙岩臺＋天然黑曜岩拱橋（`u=19..24, v=14..18`）＋主島外緣炙熱熔岩裂縫帶（新增 `GROUND.LAVA_EDGE = 7`）＋2 座黑曜岩柱；
    - 傲慢之塔 41F–81F：長方形寬闊紅毯哥德大廳＋雙排 6 根高大哥德掩體石柱（91F–100F 保留星月圓壇特色）。
  - **4 項真實互動地形戰鬥機制、特效與回退整合（`rpg/rpg-combat.js`、`rpg/rpg-scene-vfx.js`、`rpg/rpg-scene-renderer.js`、`rpg/rpg-scene-hud.js` `2,185 <= 2,200` 行，0 Emoji）**：
    - ① **掩體晶柱／哥德柱擋招**（`findCoveringPillar`）：躲在 `terrainCover` 柱後方陰影錐內抵擋首領範圍技 **65% 傷害**並免除該招暈眩／麻痺（玩家與同伴皆適用）；
    - ② **火山熔岩裂縫帶**（`GROUND.LAVA_EDGE`）：停留每 1.5s 灼傷 `2.5% MaxHP`（保底 8），`[Q]` 瞬移與 `[V]` 散開自動優先避開熔岩帶；
    - ③ **半淹沒神殿靈泉池**（`GROUND.SHALLOW_WATER`）：踏入立即撲滅灼燒、每 2s 額外回復 `+4 MP`、涉水移速 `0.88×`；
    - ④ **風龍雙側避雷晶碑**（`lightning_rod`）：引導風龍在晶碑附近落雷時吸雷並為全隊充能 `[R]` 奧義 `+12%`（每波至多 1 次）；
    - 同步補齊 4 種地形事件專屬 VFX／飄字／日誌、場上極淡辨識符文環（`alpha <= 0.28`）、小地圖／經典地表回退色彩與進場 `terrainLabel` 暖金提示；並順手修復實機驗收發現之 `rpg/rpg-scene-hall-modal.js` `enterRushStage()` 殘留未定義 `floorIdx` Bug。
  - **驗證**：新增 `tests/unit/v530-terrain-mechanics.test.mjs`（6 項）；雙簽章（`1228-0236` / `code-7f6656fd7025`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、57 支單元測試 515/515、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實拍全 5 座新地貌 `1280×800` 與手機 `390×844` 共 6 張截圖（`.scratch/v530-verify/run-v530-live.mjs`，`0 console.error`／`0 pageerror`／`0 HTTP>=400`、`mobileOverflowX=0`）並親眼逐張確認零穿幫。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.2.1 四大龍、吉爾塔斯與 100F 鐮刀死神巨型身型比例修正（1228-0204 · Antigravity 獨力實作，基準 5ae1d9d0f）**
  - **解除巨龍過度縮小（`rpg/rpg-scene-data.js`、`rpg/rpg-scene-entities.js`）**：修正舊版誤以含大量透明留白之 PNG 畫布尺寸縮圖導致四大龍僅 `1.97–2.47×` 王子高的問題——上調 `scaleHd`/`scaleClassic`：安塔瑞斯 `0.78→1.32`、法利昂 `0.86→1.38`、林德拜爾 `0.72→1.24`、巴拉卡斯 `0.68→1.12`、吉爾塔斯 `0.62→0.88`（實繪高度達 `214–260px`＝`3.34–4.06×` 王子）、100F 鐮刀死神 `1.05→1.48`（`120px`＝`1.88×` 王子）；新增 `colossal` 旗標同步放大巨龍與吉爾塔斯之腳底陰影（`2.65×1.92`）、威壓光環（`2.80×2.10`）、鎖定／血壁環與鎖定三角高度，同時維持騎馬死神精準足印。
  - **驗證**：雙簽章（`1228-0204` / `code-76dbd56661ee`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、56 支單元測試 509/509、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實機拍攝水龍 `1280×800`／`390×844` 與火龍 `1280×800` 並親眼確認比例霸氣且 `0 console.error`／`0 HTTP>=400`。


（更早期 `v4.1～v5.2.0` 完整歷史紀錄請查 `git log`。）

## 使用者的決定（不要推翻，除非使用者重新提）

- **v4.3–v4.5 終局借鏡路線定案（2026-12-26 拍板）**：依序推進 v4.3（討伐印記定向防歪 24/60 枚跟角色走＋三條英雄血盟誓約純加印記不通膨掉率＋傭兵助戰引導）→ v4.4（《Monster Hunter》破綻部位破壞＋放置端「王蹤情報」免冷卻）→ v4.5（六王連戰試煉 Boss Rush＋關間 3 選 1 天堂祝福）；反對每日打卡疲勞、反對恐怖地帶時鐘輪替與免金幣通行證。

- **v4.1 討伐殿堂設計原則（2026-12-26 拍板）**：保留原版真身血量不動、拒絕「戰力自適應血池／魂系無敵翻滾／強制減傷護盾／純百分比紅圈」；以天堂原味「大招吃真實攻速揮擊＋全王蓄力斷招 3 秒 `1.5×` 破綻＋DB 紅圈傷害與藥水霜化＋完整全表掉寶／英雄雙骰／10 場大寶保底」拉滿打王與拼掉寶爽感。
- **v4.0 一體化重組總方針（2026-12-09 核准）**：正式脫鉤上游鏡像，維持零建置純靜態原生架構與 100% 繼承 `SIG1` 正式存檔；採全螢幕經典 PC《天堂》客戶端風格（桌機為主、手機直式維持精簡收菜相容）、可拖曳多視窗、雙模式共用主舞台與底部雙龍 HUD、全數保留原版子系統、76 支 `afk-*` 外掛逐步瘦身並收斂為 14 項直覺設定，採 M0–M5 六階段漸進落地（詳見 `docs/v4-architecture-plan.md`）。

- **逃生門原則保留（2026-12-11 拍板）**：M3 把外掛開關收成 14 項設定時，玩家平常只看到那 14 項，但**每支外掛的單獨開關不刪**，收進預設摺疊的「進階：個別外掛開關」，某個模組壞掉時仍能單獨關掉。`v4` 殼自己的逃生門是外掛開關「全螢幕客戶端版面」（`v4shell`），之後併進設定時也要留著、且不可依賴任何可被關掉的東西。

- 全遊戲 23/23 座安全區（15 城鎮村莊＋3 大攻城城堡＋5 大高階地城／樞紐安全區）皆已完成功能地景 HD-2D 大底圖與真實精靈對位。
- 克特盾擊要「真的暈眩」，不是擊退。
- 原版真身難度：克特實際 HP 30000（執行期 DB 值，非 `js/00-data.js` 的 4500），實測介於巴風特與死騎之間，**不調**。
- `PROJECT_STATUS.md` 留到發版時才寫；`MOD_PLAN.md` 做完一項就標。
- 一個功能一個 commit；**push 一定要使用者親口同意**。

## 下一步路線圖（三模型拍板定案）

- **`v6.0.0`《無盡守城：雙線軍團＋唯讀軍團補給缺口表》**：
  1. 三守點部署（西北城門／東北城門／中央守護塔，支援 0～7 名出戰傭兵，預設 `1/1/1` 與 `3/3/1`）；
  2. 分兵專用敵種（遠程攻城手、爆破兵、護衛重甲兵、每 5 波敵軍主將）與雙門同步進攻時間窗；
  3. 無盡 5 波循環＋波間二選一（修復城防 vs. 提高下一輪強度換里程碑封頂獎勵）；
  4. 軍團總覽唯讀補給缺口表（藥水、箭矢、卷軸缺口與既有補給入口）；
  5. 硬性發版驗收：30 組同種子配對測試下，分兵組 7 傭兵中位波數 `+20%`、3 傭兵 `+10%`、配對勝率 `>=70%`、前 5 波攻城手塔傷 `-25%`。
- **`v6.1.0`《風木破門攻城戰》**：在可替換勝負引擎地基上擴充破門攻城演武（附城牆弓手壓制與援軍，不動原版城堡歸屬）。
- **持續待驗證**：實體手機觸控手感與整夜長掛實機觀測。

### M2.8 共用戰術（已完成實作，待使用者實機確認後再進 M3）

已完成 [戰術規格](docs/v4-m2.8-tactics.md) A、B、C 三階段實作與獨立測試副本驗收（版本 `1213-0150`，未推送）。實體手機與整夜掛機仍待驗證；待使用者實機檢視畫面與實戰手感後，再決定微調或進入 M3。

### M1/M2 收尾（已完成）
Claude 12/11 實測發現的五項，全部處理完（本地 commit）：
- ✅ **平板直拿／手機橫拿時兩套版面同時生效**：殼改用 `shouldUseDesktopClient`（`ui/l1-window-manager.js`），與 `afk-mobile.js` 的 `detectMobile()` 同一條判準（寬 ≥1024 且非行動 UA → 桌機；否則觸控／行動 UA／寬 ≤820 → 手機）。刻意自己判、不讀 `body.m-mobile`，玩家關掉「手機版面」時殼也不會跳出來。
- ✅ **「村莊 NPC 條列式」蓋掉桌機 HD 城鎮**：開關維持預設開，但只在手機／平板版面生效；桌機客戶端照常顯示 HD 城鎮站位與 NPC 動畫（`afk-npclist.js`，平板轉向時動畫跟著凍結／恢復）。
- ✅ **裝備與背包視窗預設位置重疊**：預設位置不變，改成開窗時若被已開視窗蓋住就貼到旁邊（`placeBesideOpenWindows`）；避讓位置只用到關窗為止、不寫入位置記憶，玩家拖過的照舊記住。
- ✅ **逃生門原則衝突（使用者 12/11 拍板）**：`v4` 殼已加外掛開關「全螢幕客戶端版面」（`v4shell`，關掉退回原本三欄；`smoke` 第一輪後驗關掉後外掛入口仍點得到）；M3 的做法見「使用者的決定」。
- ✅ **兩個「立即存檔」沒先確認 `player.cls`**：`ui/l1-dock.js`、`ui/l1-window-manager.js` 都改成角色已載入才呼叫 `saveGame()`。

### M3–M5 路線圖

- **v4.0 M3（方案 A：不動原版 34 支 `js/*.js`，分 M3.1～M3.3 推進）**：
  - ✅ **M3.1（已完成）**：拆除 `mod-theme-lineage.js`、抽離 `data/db-{town,field}-scenes.js` 與 `ui/l1-stage-idle.js`、建立 `styles/{classic-theme,login-shrine}.css` 並解除 `client-shell.css` 22 處 `l1-theme` 依賴、封存 `scripts/sync-upstream.mjs`。
  - ✅ **M3.2（已完成）**：建立 `core/game-settings.js`（14 項原生設定＋預設摺疊「進階：個別外掛開關」逃生門）、整併 10 支手機補丁為單一 `ui/mobile-compact.js`＋`styles/mobile-compact.css`（與桌機殼共用 `L1_DEVICE` 互斥判準）、原生收編有效功能並淘汰 19 支舊檔。
  - ✅ **M3.3（已完成）**：將剩餘 57 支 `afk-*` 精華原生整併進 6 支 `core/` 模組（保留各逃生門開關 ID 與地基 `afk-toggles.js`），根目錄 76 支 `afk-*.js` 收斂至 1 支、`index.html` 腳本降至 72 支，同步更新 `verify-all.mjs` 錨點與 28 支測試全過。
- ✅ **v4.0 M4（已完成）**：新增 10 張 `1600×900` 分區 HD-2D 野外大底圖（與既有 6 張共 16 大區域覆蓋 140+ 鍵名），`applyAreaBackground()` 原生同步查表零閃爍並全過站立帶離線體檢與實機切圖驗收。
- ✅ **v4.0 M5（已完成）**：滿版放置野外戰場動態演出升級（主角＋傭兵＋寵物真實站位、揮砍羽箭法術特效與掉寶光柱）。

## 注意

- `v4-unified` 分支起已解除 `js/`、`css/`、`index.html` 唯讀鎖，但仍嚴禁修改 `assets/`、`public/` 且 push 前務必經使用者親口同意。
- 原廠精靈原檔在 `.scratch/og_lineage/`（gitignore，從 `Downloads/og_lineage.rar` 解出），驗收腳本在 `.scratch/classic-hud-verify/`。
- **桌機殼與手機殼的判準是一對鏡像**：`ui/l1-window-manager.js` 的 `shouldUseDesktopClient` ⇄ `afk-mobile.js` 的 `detectMobile()`。M3 要收斂成「單一手機相容控制器」時，兩邊必須一起改（`smoke` 會擋兩殼同時套上）；殼不可改讀 `body.m-mobile`（那支能被玩家關掉）。
- `.testdata/` 已放 7 份真實存檔（gitignore，來源見 `Documents\fable5_save_*`），驗存檔／背包／倉庫相關改動先用它；`playwright` 裝在 `.scratch/classic-hud-verify/node_modules`，`node scripts/smoke-hooks.mjs` 會自己去那裡找，從 repo 根目錄直接執行即可。
- `L1_WIN_MGR.suspendWindow` 期間被暫收的視窗不會出現在收納列；`#map-lock-hint` 位於地圖列，所以 `L1_STAGE_IDLE` 的監聽會看到它，只在內容改變時才寫入 DOM。
