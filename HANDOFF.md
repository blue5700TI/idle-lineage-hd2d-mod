# 交接筆記（Claude Code ⇄ Gemini 共用）

> **開工先讀這份；收工前更新它，跟該次改動一起 commit。**
> 只寫「下一位接手的人非知道不可」的事：做到哪、使用者做過的決定、下一步。
> 細節放 commit 訊息與 docs/，這裡只留指標。舊的「最近完成」超過 10 條就刪最舊的（git log 查得到）。

## 目前狀態（2027-01-02 · v6.6.11 已提交、尚未推送；線上為 v6.6.10）

- **線上版本 `v6.6.10`（`0102-1112` / `code-e935aa3d5148`）**：走路、攻城、買賣強化修正；前一版 v6.6.9 為錄影檢查的 7 項全部修完（見「最近完成」），加上 v6.6.8 首頁改版（拿掉「2D 討伐殿堂」鈕、開始遊戲置中、標題縮小）。之後的版本要重新取得使用者同意才推送。
- **錄影檢查**：工具在 `.scratch/rec-0102/`（`siege.mjs`、`shop.mjs`、`fix7.mjs`），新手／打王／攻城／買賣強化都錄過。測試伺服器一定要支援 Range，否則背景音樂會占滿連線，畫面卡在 0%（不是遊戲問題）。
- **使用者拍板（2027-01-01）**：創角畫面維持原版（英文屬性名、手動配點），不加「推薦配點」；新增的提示一律走系統日誌，不彈窗、不自動換裝。雲端存檔／連線功能擱置。
- SW 不使用 `skipWaiting`，試玩前先關閉所有舊的 `127.0.0.1:8766` 分頁，再開新分頁按 `Ctrl+F5`。
- **下一步候選（使用者尚未拍板）**：黑妖／法師／幻術打巴拉卡斯偏弱，先查是裝備差距還是職業數值。
- **持續待驗證**：實體手機觸控手感、整夜長掛觀測。
- **push／發版前跑 `node scripts/verify-all.mjs --release`**。

## 最近完成

- **v6.6.11 手機省電（Claude 實作）**
  - **結果**：放置戰鬥的畫面行程 CPU 約 27% → 14～17%，外觀不變；數字與守則見 `docs/perf-battery.md` 開頭。
  - **2D**：手機約 60 張（原本跟著螢幕 120 張）、省電檔約 30 張；設定選「省電降頻」現在 2D 會跟著切（原本沒作用）。省電檔保留材質地面，只關光影與動畫。
  - **外觀差異**：血魔經驗條直接跳到新值；手機的「席琳」類狀態文字改為固定亮度。
  - **待驗證**：實體手機的發熱與續航（以上是電腦模擬手機量的）。

- **v6.6.10 走路＋攻城＋買賣強化 11 項修正（0102-0241 · Claude 實作）**
  - **走路晃動根因（`rpg/rpg-scene.js` `create`）**：預載時讀入的圖集定位資料被 `_boundsCache = new Map()` 清掉，但 `_ingestedBundles` 沒一起清，之後永遠不再讀，變身與怪物全退回「圖片正中央」定位。兩者必須同時清。走路錨點在 `getSpr8Origin`。
  - **步頻**：3.2 → 2.2（變身 2.1）張／格，約每秒 9～10 張，移動速度不變。使用者看過錄影已同意（2027-01-02）。
  - **牆角**：`planCornerSlide`／`followCornerSlide` 往輸入方向兩側找 4 格內的繞行點；正面頂牆照常停。
  - **守城**：自動戰鬥優先攻城砲、蓄力中立即轉火（`findSiegeThreat`）；奧義對 `siegeRole`／`siegeGroup` 敵軍也放；進場遮幕 `coverEntry`（最多 4 秒，期間戰鬥暫停）；面板移位。
  - **買賣強化**：快速強化超過安定值先確認；商店頂端顯示金幣與結果、各列顯示持有數，數量不到 1 不成交；手機名稱可換行。
  - **補測後再修**：黑騎士／克特走路以武器尖端貼地、人飄約 20px → `getSpr8Origin` 以預存身體高度為上限；一般職業與傭兵走路中被打約 4 成時間停在受擊動作滑行 → 移動中不播受擊動作（怪物保留受擊停頓）。
  - **補測無問題**：無盡守城帶傭兵打到第 10 波（鎖定蓄力砲 15/16、奧義照放、第 5／10 波二選一），守城與風木正式場獎勵逐項入袋、重載不變；三張地圖貼牆 6,680 次按鍵 0 次黏住。工具 `siege2.mjs`／`corner.mjs`／`hurt.mjs`／`orig.mjs`。
  - **驗證**：`verify-all` 7/7（622/622）、冒煙通過；桌機風木、手機風木／無盡、桌機與手機商店、烈焰死騎走路皆實機跑過。

- **v6.6.9 錄影檢查 7 項修正（0102-0136 · Claude 實作）**
  - **2D 自動放技能（`rpg/rpg-combat.js` `stepAutoCast`）**：新開關「自動技」，**預設關閉（使用者拍板）**，存在 `l1_rpg_auto_cast`；只在自動戰鬥開啟時生效，順序為斷招→補血→增益→奧義→攻擊技，反傷期間不出手。近戰職業斷招技平常也會用掉，所以不是每次都來得及斷。
  - **手機「主技」**：王蓄力時改放斷招技（原本手機完全沒有斷招鈕），提示文字同步改成「主技」。
  - **每小時效率**：離線結算的收益改記成 `offline`（`mod/mod-analytics.js` `liveSource`），線上效率不再灌水；儀表板「戰利」用 `field`（放置＋離線）。
  - **其他**：進王房隱藏 `#vfx-layer`；條列背包的 ↕ 併入工具列；打王回來改寫「打王期間掛機 X」且手機不強開日誌（陣亡／中斷仍會開）；背包提醒用完整名稱。
  - **驗證**：`verify-all` 7/7、真瀏覽器冒煙通過；S5 桌機／手機、S7 手機實機打黑長者皆正常。

- **v6.6.7 新手第一小時（0101-2358 · Claude 實作）**
  - **背包提醒（`mod/mod-legion-prep.js` `collectBagHints`／`tickBagHints`）**：能學的魔法、各欄更好的裝備，每次登入各提一次。裝備只提醒到 Lv.30（評分不含套裝效果，高等會誤報）；弓與近戰不互推（怕沒箭停攻）。
  - **手機新手指引**：沿用桌機卡片，`is-compact` 貼在底部導覽上方；樣式已移出 `min-width:769px`，別再放回去。
  - **離線結算後畫面停在舊等級／金幣**：結算尾的 `updateUI` 被 `catchingUp` 擋掉，改在解旗標後補一次。
  - **下一步候選**：等級夠了提示該換哪張圖（要先逐張地圖核對難度）。

- **v6.6.5 離線存活試算＋屬性賣價止血（0101-2306 · Claude 實作）**
  - **起因**：7 份真實存檔掛龍之谷離線 2 小時，5 份途中陣亡（最短約 40 秒），但雷達仍可能顯示「穩定掛機中」。
  - **試算（`core/survival-trial.js`）**：掛機助手「試算離線能撐多久」→ 隔離 iframe 灌入存檔副本、跑真正的離線引擎 8 小時，只回報生死與時間。🚨 iframe 只能是 `sandbox="allow-scripts"`，**絕不可加 `allow-same-origin`**，否則副本會寫到正式存檔；本檔必須是 `index.html` 第一支外部腳本。`file://` 直開時瀏覽器不准隔離頁載入本機腳本，故不顯示按鈕。
  - **雷達（`mod/mod-legion-prep.js`）**：試算會死、或上次離線死在同一張圖的角色改列警示。
  - **賣價（`getSellPrice`）**：屬性疊在祝福／遠古上由 ×10 改 ×1.5（祝福＋屬性 ×100 → ×15，使用者拍板）；單一詞綴 ×10、祝福＋遠古 ×100 不變。v6.6.6 起屬性加價另封頂 100 萬（`ATTR_SELL_BONUS_CAP`，低於平均製作成本 143 萬），白裝單做屬性也堵住（使用者拍板）。
  - **驗證**：`verify-all` 7/7（605/605、`FORBIDDEN_HITS=0`）＋真瀏覽器冒煙通過；S1／S4 桌機、S5 手機實機點按鈕試算 5～8 秒出結果，正式角色金幣與背包不變、隔離頁碰父頁與 IndexedDB 皆為 `SecurityError`、0 pageerror。

- **v6.6.4 全遊戲零瀏覽器原生 confirm/prompt 系統彈窗化（0101-1512 · Antigravity 實作）**
  - **統一升級古典暗金網頁彈窗基礎設施（`core/offline-engine.js`）**：將 `AFK_UI.confirm` 去藍灰升級為全站統一的古典暗金風格，支援自由輸入框（`freeInput`／`inputType`／`defaultValue`），新增 `AFK_UI.confirmAsync()` 與 `AFK_UI.promptAsync()`。
  - **全專案 19 處原生 `confirm()`/`prompt()` 全面接管（`js/13-shop-save.js`、`js/08-items-equip.js`、`js/06-status-allies.js`、`js/11-world-map.js`、`js/30-siege-v2.js`、`js/28-pvp-arena.js`、`core/items-economy.js`、`mod/mod-workbench.js`、`mod/mod-bootstrap.js`）**：涵蓋刪角輸入確認（合併為單一 `requireText` 危險窗）、經典硬核模式、妖精轉屬性、無簽章匯入、萬能藥／經驗道具批量數量輸入、靈魂之球二選一（點背景不誤選）、解散單名／全部傭兵、攻城宣戰、取消追蹤、更換精通、肯特城戰開戰／放棄、PVP 名片簽章、賣裝確認、清空戰績、進入沙盒與還原快照，僅保留無 `AFK_UI` 早期降級路徑。
  - **驗證**：雙簽章（`0101-1512` / `code-feeeed95c1f3`）與 **`node scripts/verify-all.mjs` 7/7 全綠（82 支語法、75 支測試檔 599/599、`FORBIDDEN_HITS=0`）**。

- **v6.6.3 匯入存檔 4 合 1 網頁彈窗＋分身整備 P1 修復＋手機防區面板與高光清理（0101-1436 · Antigravity 實作）**
  - **匯入存檔 4 合 1 古典暗金網頁勾選彈窗（`js/13-shop-save.js`）**：徹底移除匯入存檔時連續彈出的 4 個瀏覽器原生 `window.confirm()`（共用倉庫、寵物名冊、龍之鑽石、血盟資料），改為單一個遊戲內 `#l1-import-shared-modal` 勾選彈窗（含「取消匯入／僅匯入角色／確認匯入」），杜絕在 T3 Code Beta 或瀏覽器桌面連跳系統彈窗。
  - **P1 分身整備載入失敗根治（`mod/mod-legion-prep.js`）**：修正 `findEmployerForSlot` 誤呼叫不存在的 `readSlotRole`（改為真實存在的 `readRawSlotPayload` 並加 `try/catch` 防呆），徹底修復「連衝強化 → 組隊分身整備」載入失敗並正確將無自訂名雇主顯示為職業名（如 `槽 1 王族`）。
  - **P2/P3 收口（`rpg/rpg-siege-hud.js`、`rpg/rpg-companion-ai.js`）**：於 `@media (max-width:768px)` 將攻守城右上 `#rpg-siege-lane-hud` 由 `248px` 收斂至 `168px` 不再遮擋手機大半戰場；`clearHighlightBannerTimer()` 切圖／離場時同步清空 `.rpg-hl-t` 與 `.rpg-hl-s` 殘留文字。
  - **驗證**：雙簽章（`0101-1436` / `code-52695121dc52`）與 **`node scripts/verify-all.mjs` 7/7 全綠（82 支語法、75 支測試檔 599/599、`FORBIDDEN_HITS=0`）**；瀏覽器實機確認匯入單一網頁彈窗（0 原生 `confirm`）。

- **v6.6.2 修復 Opus 實機試玩挖出之傲慢之塔 P0 中斷＋P1 巴風特污染＋P2/P3 體驗收口（0101-1330 · Antigravity 實作）**
  - **P0 傲慢之塔 41F 中斷與獎勵未入帳根治（`rpg/rpg-combat.js`）**：`normalizeRush()` 放行 `rushId === 'toi_expedition'`（預設 `stageTotal: 7`），不再將傲慢之塔遠征狀態清空，徹底修復打完 41F 跳單王戰報、2～7 層進不去與金幣／EXP／道具未入帳問題。
  - **P1 巴風特冷卻與假最佳紀錄污染防堵（`rpg/rpg-boss-hall.js`）**：`recordVictory()` 改以精確查表（嚴禁退回 `getBossSpec` 預設巴風特），遇未知 `bossId`（如 `toi_phantom`）回傳 `{ skipped: true, reason: 'unknown_boss' }` 拒絕寫入單王帳本。
  - **P2/P3 收口（`rpg/rpg-scene-hud.js`、`ui/l1-window-manager.js`、`rpg/rpg-scene.js`）**：傲慢之塔進行中開啟離場視窗時顯示紅字棄獎警示；「冒險啟程指引」依職業自動補上法師（Lv.4 背包學光箭並設自動攻擊技能）與妖精（掛機助手開自動補箭）提醒；返回原圖停留未滿 60 秒改誠實顯示「約 X 秒」不再進位成「約 1 分鐘」。
  - **驗證**：擴充 `tests/unit/v500-toi-expedition.test.mjs` 補齊 P0/P1 真引擎回歸測試；雙簽章（`0101-1330` / `code-d2e1fa1c4e45`）與 **`node scripts/verify-all.mjs` 7/7 全綠（82 支語法、75 支測試檔 599/599、`FORBIDDEN_HITS=0`）**；瀏覽器實機打通 41F 彈出抉擇窗並點擊撤離，實領金幣 `+31,717`、EXP `+36,000`、`0 console.error`／`0 pageerror`。

- **v6.6.1 雙輪 60 分鐘實機試玩優化收口＋放置打怪防閃現（0101-1206 · Antigravity 實作）**
  - **根除放置端打怪到處閃現（`ui/l1-field-stage.js`、`tests/unit/v400-m55-audit-fixes.test.mjs`）**：當 `getComputedStyle(el).translate` 瞬間回傳 `none` 時改以數學插值接續當前座標防閃回隊伍原點；`classic_hd2d` 近戰步行速度由 `150–280ms` 瞬閃調整為自然邁步 `220–480ms`、收斂過度誇張的全場縱向飛撲（`x: [-48, 260]`、`y: [-72, 64]`）、短距 `<= 32px` 原地微步揮刀、延長連殺駐留 `back`（`+3600ms`）防換怪折返閃跳。
  - **P1 實機 Bug 修復（`styles/windows.css`）**：`html.l1-v4-client.l1-mode-rpg .l1-win { display: none !important; }`，進入 2D 模式自動隱藏所有開啟中的放置端浮動視窗（如 `#l1-win-bag`），杜絕遮擋 2D 右側 `#rpg-siege-lane-hud` 即時調派鈕；已於瀏覽器實機驗證帶開啟背包進無盡守城 `bagDisplay: "none"` 且真實點擊秒切 `騎士 [西北]`。
  - **P2/P3 實玩體驗收口（`rpg/rpg-scene-report.js`、`rpg/rpg-scene.js`、`mod/mod-legion-prep.js`、`ui/l1-dock.js`、`ui/l1-window-manager.js`）**：戰報「返回並開背包穿裝」依首件本尊升級裝類型自動切至武器（`weapons`）或防具（`armors`）頁籤；戰利品「金幣」與「討伐印記」補齊 `｜` 分隔符；全軍團離線雷達雇主無自訂名時統一回退該槽職業名（不再出現「未命名」）；未滿 Lv.15 於討伐佈告欄副標明示解鎖條件；未滿 Lv.30 且未設心願時將「追裝目標」移至掛機助手 3 選 1 模式卡下方。
  - **驗證**：雙簽章（`0101-1206` / `code-d58e3e3eb324`）與 **`node scripts/verify-all.mjs` 7/7 全綠（82 支語法、75 支測試檔 598/598、`FORBIDDEN_HITS=0`）**。

- **v6.6.0《同一趟冒險》雙模式無縫整合＋雙跨模型終審 🟢 GO（0101-0406 · Antigravity 實作，基準 f8cac61c1）**
  - **原地輕量討伐佈告欄 × 直進王房（`ui/l1-dock.js`、`mod/mod-shell-integrate.js`、`ui/l1-window-manager.js`、`rpg/rpg-scene.js`、`rpg/rpg-boss-hall.js`、`styles/windows.css`）**：
    - 標題列「討伐殿堂」（桌機＋手機共用）、Dock 魔龍頭／殿堂頁籤單王鈕、`Alt+R` 在放置有活體角色時優先原地彈出「亞丁討伐佈告欄」（選王期間維持原掛機不中斷，支援 ESC／點背景／進 2D／切角與回選角自動關閉防殘留）；
    - 100% 唯讀讀取 `createBossHallLedger(..., { readOnly: true })`（不觸發舊帳本遷移寫入），準確顯示真實 `cooldownLeftSec`、`modBossIntel` 與 `fallbackDb.lv`；強化單王／連戰 `canEnterFormal`／`canEnterRushFormal` 遇損毀／拋錯帳本一律回 `ledger_unreadable` 拒進（佈告欄同步顯示「帳本異常」）；
    - 選定目標按「前往討伐」直接傳入 `directBossEntry`（`useIntel` 正確落於 `enterBossHall` 第 6 參數防誤扣門票金幣、附 8 秒逾時防卡黑屏），載入遮罩顯示沉浸式「正在前往【○○】…」，完全跳過「說話之島村外」與二次選王，並於 `enterBossHall`／`startBossRush` 補齊 Lv.15 後端守衛。
  - **戰報升級標籤 × 一鍵回原圖續掛（`rpg/rpg-scene-report.js`、`rpg/rpg-scene.js`）**：
    - 正式勝利且未 `writeSkipped` 時唯讀串接 `MOD_LEGION_PREP.evaluateBagItemUpgrades({ player: shadowPlayer })`（對齊真實 `outcome`、`d.id`、`byUid`、`tag`），於戰利品與傳說出貨橫幅顯示升級標籤，有本尊升級裝時顯示「返回並開背包穿裝」（桌機開浮動背包窗、手機先切 `#m-nav [data-view="right"]` 再切武器／裝備頁籤）；
    - 勝利主按鈕收斂為「返回【〈原地圖名〉】繼續掛機」（城鎮進場顯示「返回【〈原城鎮名〉】」不誤承諾補算），敗退維持主推「再戰一場」且嚴禁離場自動滿血復活。
  - **雙模式共用關鍵冒險日誌 × 2D 組隊鈕修補（`core/mode-controller.js`、`rpg/rpg-scene-hall-modal.js`、`rpg/rpg-scene-report.js`、`rpg/rpg-scene.js`、`ui/l1-dock.js`）**：
    - `emitAdventureLog()` 跳脫 HTML（防 `logSys` XSS）並自動標記 `[沙盒]`，每場僅寫入 3–5 則關鍵里程碑（單王／連戰／傲塔／肯特／風木出發、勝利評級 `grade.label`／傲塔 `outcome`/`clearedFloors`/總額／`writeSkipped` 分流、返回原圖與 `settleRes.ms` 補算結果）；
    - 2D 模式下底部「組隊」系統鈕明確套用 `.is-disabled-in-rpg` 灰階提示。
  - **驗證**：新增真實資料源單元測試 `tests/unit/v660-seamless-adventure.test.mjs`（3/3 全過）；雙簽章（`0101-0406` / `code-0c33bec43e4c`）與 **`node scripts/verify-all.mjs` 7/7 全綠（82 支語法、75 支測試檔 598/598、`FORBIDDEN_HITS=0`）**。

- **v6.5.2＋v6.5.3《手機 2D 視野大解放 × 單一 2×4 中文觸控列 × 桌機左手數字熱鍵 1–9》（0101-0329 · Antigravity 實作，基準 d10a4e696）**
  - 手機端（`<= 768px`）隱藏首領面板重複過小鈕、底部角色資訊卡與鍵盤 2 排格 `#rpg-hotbar`，由單一組 `2×4` 8 顆中文觸控大鈕包辦（`390×844` 純戰場可視率 **`33.2% → 54.4% → 60.8%`**，真 Chrome 實機截圖目視通過）；桌機端保留經典雙排 8 格框架但將 `F5–F12` 改印為真實左手數字鍵 `1–9`。

- **v6.5.0《2D 關鍵高光 × 手機單手打王》＋雙跨模型終審 🟢 GO（0101-0257 · Antigravity 實作，基準 cc6ca9d5b）**
  - **2D 四大關鍵打擊高光（`rpg/rpg-scene-vfx.js`、`rpg/rpg-scene-entities.js`、`rpg/rpg-companion-ai.js`、`rpg/rpg-scene-hud.js`）**：
    - 為「斷招成功（`interrupt`）、部位破壞（`part_break`）、風木破門擊碎（`gate_breach`，補播 `boss_break` 音效）、頭目斬殺（`boss_kill`，分流單王／肯特守城／風木攻城文案）」建立純表現層規格表 `HIGHLIGHT_SPECS` 與 `computeHighlightPlan()`；
    - 純渲染層極短視覺頓幀（`55–90ms`，上限 `<= 95ms`）僅凍結 `visDtSec`，位於 `engine.advance(realDtMs)` 之後對固定步長模擬與攻速 0 影響；對齊真實三段畫質鍵 **`powersave`**（省電模式 100% 關閉頓幀／震鏡／閃光／橫幅）；
    - 新增非阻擋式古典暗金高光橫幅 `#rpg-highlight-banner`（`pointer-events: none`、`z-index: 20` 低於戰報 `24`，全程純 `textContent`＋hex 白名單防 XSS），切圖 `switchMap()` 與離場 `cleanupHud()` 自動歸零頓幀並清除橫幅計時器。
  - **手機／觸控 2D 單手精簡操作列（`rpg/rpg-scene-hud.js`、`rpg/rpg-companion-ai.js`、`rpg/rpg-combat.js`、`styles/rpg-scene.css`）**：
    - 於 `#rpg-dock-right` 自然排版流內置入 `#rpg-mobile-touch-bar`（桌機 `display: none`、`<= 768px` 顯示 4 欄大鈕：`補水`/`集火`/`散開`/`奧義`，`touch-action: manipulation` 防雙擊縮放），經 `360×640`/`390×844`/`768×1024` 實測與血條及 F5–F12 技能欄 0 重疊；
    - `syncMobileTouchBarDom` 置於 `syncHud()` 共用路徑（殿堂與野外自由試跑皆即時同步），支援練習無限藥水（`補水 ∞`）並於 `rpg-combat.js` 補齊 `Number.isFinite(player.potions)` 防非有限藥水無限補血。
  - **驗證**：新增 `tests/unit/v650-highlights-and-mobile-touch.test.mjs`（3/3 全過，驗證真實 `QUALITY_ORDER` `powersave`、XSS 防護、`Infinity/NaN` 藥水拒補血、排版流不覆蓋）；雙簽章（`0101-0257` / `code-ec003f25ecef`）與 **`node scripts/verify-all.mjs` 7/7 全綠（82 支語法、74 支測試檔 595/595、`FORBIDDEN_HITS=0`）**；真 Chrome `390×844` 實機截圖驗收（`.scratch/v650-e2e/01_mobile_2d_touch_bar_and_highlight.png`：`0 errors`、0 重疊）。**未覆蓋**：實體手機觸控手感、實戰自然觸發四高光觀感、整夜長掛觀測。

- **v6.4.0《小隊戰術陣型 × 戰報敗因白話診斷》＋雙跨模型終審 🟢 GO（0101-0211 · Antigravity 實作，基準 01c21c615）**
  - **三套一鍵小隊戰術陣型（`rpg/rpg-companion-ai.js`、`rpg/rpg-combat.js`、`rpg/rpg-scene-hud.js`、`styles/rpg-scene.css`）**：
    - 新增 `iron_guard`（鐵壁護衛，預設）、`break_burst`（破綻總攻：未指定手動目標時首領蓄力／斷招破綻或殘血 `<= 35%` 優先轉火首領，騎士僅於真實 `staggerUntil` 破綻期主動出手不降低斷招率）、`agile_kite`（靈活風箏：遠程／法系拉開安全射程微退且依 `Math.max(hitboxRadius, atkRange)` 夾緊不卡巨型王 `CHASE`，按下 `[V]` 散開躲圈額外拉大 `0.75` 格安全半徑）；
    - 嚴守 `RULE_PARITY`（零隱藏攻防血／移速加成，法系微退嚴守 `1.0x` 移速；手動指令 `[Z]/[X]/[C]` 永遠優先）；偏好鍵 `mod_rpg_squad_formation_v1` 自動受沙盒隔離，提供 `trySaveFormation()` 明確回報寫入結果；`set_squad_formation` 置於 `player.dead` 檢查前支援敗退戰報切陣並嚴格拒收非法型別；
    - HUD `#rpg-order-bar` 改為 4 欄對齊並新增 `#rpg-btn-formation` 一鍵循環切換鈕，補齊 `isAnyModalOpen` 守衛、無存活夥伴停用與 `data-formation-id` 樣式 diff 守衛（維持 `rpg-scene-hud.js <= 2200`）。
  - **戰報敗因與亮點白話診斷（`rpg/rpg-companion-ai.js` `diagnoseBattleReport`、`rpg/rpg-scene-report.js`、`rpg/rpg-siege-assault.js`）**：
    - 100% 對齊 `rpg/rpg-boss-hall.js` 與引擎真實欄位：全 10 王通用 `playerCastHitsTaken`＋克特 `shieldBashHits`/`judgmentVictims`（單位人次）、全王斷招取 `Math.max(channelInterrupts, totalInterrupts)`、殘血改讀真實 `maxHp`（`hp > 0` 下限 1%，風木破門僅階段 >= 2 讀守護塔 `towerHpPct`）、夥伴重傷排除主角且單人無傭兵不推切陣、所有數值經 `safeNonNegFinite` 防負數／`NaN`／`Infinity`／畸形物件；
    - 敗退戰報渲染古典暗金復盤卡 `#rpg-rep-diag` 與「切【建議陣型】再戰」按鈕 `#rpg-rep-switch-retry`，嚴格核對切陣或 `trySaveFormation` 成功並具 `retryBusy` 防連點，100% 沿用 `#rpg-rep-retry` 既有冷卻與安全分流。
  - **驗證**：新增真引擎回歸測試 `tests/unit/v640-squad-formation-and-diagnosis.test.mjs`（4 大組含真引擎巴風特殘血 10% `bossHpPct`、陣亡切陣、巨型王法系不卡 `CHASE`、`RULE_PARITY`、`trySaveFormation` 雙重失敗與畸形數值防護，4/4 全過）；雙簽章（`0101-0211` / `code-2ee6029a1d4c`）與 **`node scripts/verify-all.mjs` 7/7 全綠（82 支語法、73 支測試檔 592/592、`FORBIDDEN_HITS=0`）**；Opus 5.6 實跑 3 巨型王 × 2 陣型 × 3 職業 × 3 步長確認全程穩定攻擊 0% 超射程。**未覆蓋**：瀏覽器實機點擊截圖、實體手機觸控、整夜長掛實機觀測。

- **v6.3.0《追裝目標 × 戰利品一眼辨升級》＋雙跨模型終審 🟢 GO（0101-0148 · Antigravity 實作，基準 de88a1bc6）**
  - **追裝目標（`mod/mod-assistant.js` `setWishlistGoal`/`clearWishlistGoal`/`listWishlistCandidates`/`getWishlistGoalStatus`）**：
    - 每角色獨立保存 1 件心願裝備（鍵名 `mod_wishlist_goal_v1__<scope>`，納入 `enSeed` 空字串回退 `createdAt` 防同槽刪角重創串角，並自動受 `MOD_SANDBOX_RULES` 沙盒隔離；嚴格檢查字串與自有屬性防原型污染）；
    - 對齊原版真實資料源：`inferItemDefRarity` 讀取 `def.legend`/`def.relic`（無關鍵字預設純列傳說／神話裝、搜尋框開放全裝備、排除 `doll`/`rem_*`/`cursed`）、`formatDropRatePct` 直接輸出百分比不 ×100、`DB.maps[mapId]` 陣列經 `DB.mobs[id].n` 與 `mapDisplayName` 跳過隱藏地圖 `null` 反查真實地圖名、精準比對 `SIGIL_EXCHANGE_COSTS[bossId][itemId]` 與陣列格式 `exchanged[bossId]`，已入手判定涵蓋身上／背包／共用倉庫。
  - **戰利品一眼辨升級（`mod/mod-legion-prep.js` `evaluateBagItemUpgrades`、`mod/mod-workbench.js`）**：
    - 100% 唯讀單一評分來源（沿用 `scoreGearItem`／`canClassWearItem`／`isTwoHandedDef`／`isClassCasterOffhand`），補齊 `slot === 'ear'`、`def.armguard`、逗號分隔多職業 `req` 字串、`enhanceCap` 真實上限（飾品 +5）、`scoreGearForBadge` 基線與候選雙側對稱計分、雙手武換裝扣盾牌損失；
    - 嚴守原版規則：`bless === 'cursed'` 詛咒裝雙向防護（背包不推薦、已穿戴詛咒欄位不可替換）、分身推薦排除 `lock`/`relic`/`WH_NO_STORE` 並標註槽號（`適合 槽X ...`）、原版多欄飾品防重複並戴（同款戒指限 2 顆、同名耳環不可並戴、唯一裝限 1 件，同時允許高強化替換同款低強化）；
    - 分身基線採「16 槽存檔原文輕量簽章＋30s 快取」（命中 1–2ms），背包分頁渲染自動補載 `ensureTabModuleLoaded('legion', false)` 確保冷啟動即顯示升級徽章。
  - **唯一【掛機助手】中樞整合（`ui/l1-window-manager.js`、`styles/windows.css`）**：
    - 零新增 `<script>`、零新視窗；掛機助手新增心願目標卡與 `#l1-wish-search` 搜尋框＋`#l1-wish-select` 下拉選單，記憶 `wishPickId`/`wishKeyword`（換角重設）並於 `interactingWish` 聚焦時暫緩背景刷新重寫，`wishSig` 納入 `exchanged` 即時重繪。
  - **驗證**：新增真實資料源單元測試 `tests/unit/v630-wishlist-and-upgrade-badges.test.mjs`（載入真實 `js/00-data.js`、`js/01-drops-config.js`、`rpg/rpg-boss-hall.js`，3/3 全過）；雙簽章（`0101-0148` / `code-2766eaf605cc`）與 **`node scripts/verify-all.mjs` 7/7 全綠（82 支語法、72 支測試檔 588/588、`FORBIDDEN_HITS=0`）**；Opus 5.6 實測 7 份 `.testdata` 真實存檔（本尊 6,296 筆／分身 3,202 筆）與 5,000 組隨機飾品組合 **違規 0、合法替換漏報 0**。**未覆蓋**：瀏覽器互動實機驗收、實體手機觸控、整夜長掛實機觀測。

- **v6.2.0《晨間收菜精華戰報 × 全軍團離線雷達》＋雙紅隊全清零（0101-0120 · Antigravity 實作，基準 038a3ca42）**
  - **晨間收菜精華戰報（`mod/mod-assistant.js` `buildMorningHarvestSummary`）**：
    - 嚴格唯讀讀取頂層 `let currentSlot` 對應之 `afk_hist_<slot>`（支援真實 `{ n, cnt, c }` 品階 class 嚴選前 5 件高光掉落、原版藥水 `potion_heal`/`potion_strong`/`potion_ult`、近 24h 優先代表性 `>= 5` 分鐘紀錄防短重整覆蓋、移除虛構 200 格爆滿警示），僅在有真實異常時出現警示並提供最多 3 顆直達行動鈕（套用穩健長掛／整理背包倉庫／帶隊打王）。
  - **全軍團離線雷達＋切角四道安全閘門（`mod/mod-legion-prep.js` `computeLegionOfflineRadar`、`switchToSlotSafely`、`mod/mod-workbench.js`）**：
    - 唯讀掃描全帳號同模式 8 槽位（優先讀 `afk_map_<slot>` 與 `afk_ts_<slot>`、相容原版傭兵陣列／分桶結構 `findEmployerForSlot`、關閉 `offline` 開關自動退化、`try/catch` 防 `SecurityError`），按急迫度排序並提供一鍵安全切角；
    - `switchToSlotSafely()` 新增四道強制安全閘門（2D RPG 進行中、離線結算 `busy()`／全域 `catchupActive()`、魔改沙盒啟用、跨分頁寫入鎖），切角前預讀目標槽不可讀即拒切，切角後核對槽號＋`cls`＋`name`＋`player` 物件參考已替換。
  - **唯一【掛機助手】中樞雙端共用整合（`ui/l1-window-manager.js`、`styles/windows.css`）**：
    - 零新增 `<script>`、零新視窗；冷啟動自動補載 `mod-legion-prep.js` 並輪詢就緒後重繪 `refreshAssistantBadgeAndBody(true)`、`headerSig` 納收菜＋雷達狀態即時更新、換角重置 `foldRadar` 並改綁 `summary` 點擊、手機後備視窗 `onClose` 呼叫 `fbModal.remove()`。
  - **驗證**：新增 `tests/unit/v620-morning-harvest-and-radar.test.mjs`（3 大組含 VM 頂層 `let currentSlot`/`const DB`、真實 `{n,cnt,c}`、原版傭兵陣列、6 天前舊紀錄不覆蓋、4 道切角閘門與同名同職舊物件攔截）；雙簽章（`0101-0120` / `code-02f2cf3b2a8d`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（82 支語法、71 支測試檔 585/585、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v6.1.0《風木破門攻城戰》＋紅隊全清零收口：可替換攻城勝負引擎 × 城牆弓手箭雨壓制 × 兩批內城援軍 × 實景大底圖與持久化防雙領（1231-2029 · Antigravity 實作並依 Opus 5.6＋GPT-6.3-Astra 紅隊全清，基準 0c3a5a49c）**
  - **獨立按需攻城勝負引擎（`rpg/rpg-siege-assault.js`，登入頁 0 KB，掛載於 `rpg/rpg-scene.js` 第 19 支子模組與 `sw.js` 保護）**：
    - 建構於 `v5.9.3` 可替換 `objectiveController` 地基，實作三階段破門奪塔演武：**階段 1 破門強攻**（動態封鎖風木城門通道格 `u=13..15, v=13..16`，風木守護塔破門前 `invulnerable: true` 免傷，門前 3 名拉斯塔巴德衛隊迎擊）→ **階段 2 破門突入**（擊破原廠精靈【風木城門】瞬間解除封鎖與守護塔免傷，刷出第 1 批內城援軍【拉斯塔巴德近衛隊隊長】＋雙【血騎士】）→ **階段 3 奪塔總攻**（風木守護塔耐久 `<= 55%` 觸發第 2 批總督衛隊援軍【闇黑的騎士范德】＋【冥法軍王海露拜】，摧毀【風木守護塔】即奪勝清場）。
    - **城牆火焰弓手壓制系統**：左右箭樓部署 4 名原廠精靈【火焰弓箭手】／【暗黑火焰弓箭手】，週期性施放雙層赤橙紅圈＋金黃收縮箭雨齊射；每肅清 1 名弓手顯著延長齊射間隔，全數清剿即完全解除壓制並加計戰功評級（`SSS 破竹神速`～`B 苦戰奪塔`）。
    - **雙軌安全與獨立帳本**：`createAssaultLedger`（鍵名 `mod_windwood_assault_ledger_v1__<scope>` 自動受 `mod-sandbox-rules.js` 全隔離保護）提供獨立 30 分鐘正式領獎冷卻、正式／演練最快破城分開記錄、進場例外退還冷卻與互通狀態，絕不更動原版城堡歸屬。
  - **專屬 1920×1080 真 `2:1` 斜角實景大底圖與介面整合（`rpg/arenas/arena_windwood_siege.jpg`、`rpg/ui/l1_boss_windwood_siege_hd.jpg`、`rpg/map-prototype.js`、`rpg/rpg-scene-data.js`、`rpg/rpg-combat.js`、`rpg/rpg-siege-hud.js`、`rpg/rpg-scene-vfx.js`、`rpg/rpg-scene-hud.js`、`rpg/rpg-scene-hall-modal.js`、`rpg/rpg-scene-report.js`）**：
    - 產出四邊 56px 羽化風木沙漠城堡大底圖並經 `.scratch/calib_windwood_siege.png` 網格 1:1 對位城門拱洞、八角守護塔高台與火盆光源；於 `rpg-scene-data.js` 補齊全 10 種原廠精靈（0-404）幀數定義。
    - 討伐殿堂「攻守城戰（肯特／風木）」分頁新增「風木破門攻城戰」子分頁，戰中右上顯示攻城階段／城門／弓手壓制／守護塔即時進度面板，戰報完整呈現破門耗時、清剿弓手數與原子發獎重試。
  - **驗證**：新增 `tests/unit/v610-windwood-siege-assault.test.mjs`（5 大組完整涵蓋資產／封門開通／真實 `*Override` 數值／免傷／不復活／獨立計時／安全區禁白嫖／穿門尋路／`encounterTracker.finalizeReport` MVP 與傷害列／`cycle_target` 跳過無敵／戰報重試與 `entryScope` 防串帳／帳本異常保護／`committedSiegeRuns` 500 筆分桶跨重整防雙領）；雙簽章（`1231-2029` / `code-f432cec07782`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（82 支語法、70 支測試檔 582/582、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實機驗證並親眼覆核殿堂分頁與階段 1 實戰截圖（`.scratch/v610-verify/01_hall_windwood_tab.png`、`02_windwood_phase1_gate.png`：`0 console.error`／`0 pageerror`／`0 HTTP>=400`）。**未覆蓋**：正式角色領獎實機通關、實體手機觸控、整夜長掛實機觀測。

- **v6.0.6＋v6.0.7 GPT-6.3-Astra 終審殘留全清收口包（1231-0100 · Antigravity 依 GPT 故障注入修復，基準 a3bb4a935）**
  - **P0 — `closeRpgScene()` 同步失敗不再蒸發待補時間（`rpg/rpg-scene.js`）**：`syncOk === false` 且存在有效未結清待補時，`keepPendingOnExit` 設為 `true`（搭配 `skipStamp: true`），保留綁定原槽的會話供同槽重進續累（60＋10＝70 分鐘不蒸發），換角載入時再由 `offlinePreLoad` 清除。
  - **P1 — 修復雙向換圖退化與城鎮／攻城區起點配攀登漏判（`core/offline-engine.js`）**：`settleRpgReturn` 改為分別獨立檢核離場地圖 `curMap` 與進場起點地圖 `entryMap`，城鎮／裂隙／攻城區（`isSiegeArea`）均獨立於攀登／遺忘豁免之外一律拒絕，徹底根除「野外進場→城鎮離場」與「攻城區起點＋非排名攀登」誤補跑。
  - **P2-2／P2-3 — Phaser 監聽器過濾與延遲啟動重試加固（`rpg/rpg-scene-assets.js`）**：將 `isNonPhaserProjectCaller` 改名為 `isProjectScriptCaller` 並逐行排除 `rpg-scene-assets.js` 自身堆疊後依呼叫來源判定（修正函式名含 `Phaser` 導致 5 專案目錄監聽器全被誤拆）；`destroyPhaserClean` 遇 450ms 逾時尚未 boot 完成且 `destroy()` 拋錯時不標死 `done`，保留 `ready` 回呼重試完成銷毀。
  - **P2-6 — 非桌機初始化即掛換角刷新掛鉤（`ui/l1-window-manager.js`）**：`init()` 直接呼叫 `bindSavedRolesInvalidationHooks()`（拆為獨立防重覆掛鉤不依賴 `countSavedRoles()`），15 秒定時器亦於 `#mod-assist-fallback-modal` 開啟時同步局部刷新。
  - **驗證**：補齊 `tests/unit/v603-stability-and-return-catchup.test.mjs` 與 `tests/unit/v604-lazy-hub-and-consolidation.test.mjs` 全部 6 項故障注入回歸測試；雙簽章（`1231-0100` / `code-97ac9c743a68`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（69 支測試檔 577/577、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v6.0.5 Claude Opus 5.6 紅隊複審 1 P0＋4 P1＋11 P2 全數 16 項清零收口包（1231-0040 · Antigravity 依 Opus 5.6 實測報告修復，基準 83ed1d01a）**
  - **P0-1＋P2-1＋P2-9＋P2-10 徹底封死 2D 停留收益重複發放與跨角污染（`core/mode-controller.js`、`core/offline-engine.js`、`rpg/rpg-scene.js`）**：
    - `settleRpgReturn` 進入 `runCatchup()` 前立即清除 `rpgSession`（存檔失敗保護交由既有 `_anchorHold` 與磁碟舊 `afk_ts` 承擔，徹底根治存檔失敗恢復後錨點持續倒扣導致無限重領）；
    - `getRpgPendingMs(nowMs, slotOverride)` 嚴格比對 `sess.slot === curSlot`（不符回 `0`），`offlinePreLoad` 與 `returnToCharacterSelect` 自動清空殘留會話，`syncBeforeExit` 失敗時 `exitRpg({ skipStamp: true })` 不覆蓋舊錨點；同槽未結清重進 2D 保留累計待補時間；
    - 補齊 `cannot_write`／`slot_mismatch` 提早返回恢復 `startGameTimers()`（P2-1）、離線結算進行中 `__afk.busy()` 拒進 2D（P2-9）、記錄進場起點地圖 `entryMap` 防止城內停留偷換圖領收益（P2-10）。
  - **P1-1＋P1-4＋P2-4＋P2-11 智慧掛機低金幣保護與狀態同步（`mod/mod-smart-afk.js`）**：
    - `computeAutoBuyPotState` 對齊原版補水條件（`gold >= batchCost` 不另扣 5,000 保底誤判），已開自動買水且買得起原版一批藥水時略過低水召回（解決 7,000 金幣 0 瓶紅水被誤召回且不再出城）；`safe.desc` 明示安全區待命不自動出城；
    - 任意操作順序下手動關閉自動買水一律同步關閉 `autoExecute`（移至 `mode === 'custom'` 早退之前）並主動刷新助手狀態；自訂模式再次套用懶人模式時更新為當下 5 項備份（P2-4）；切換角色 scope 自動清空 `decisionLog`（P2-11）。
  - **P1-2＋P1-3＋P2-6＋P2-7 掛機助手非桌機共用與 15 秒刷新狀態保留（`ui/l1-window-manager.js`、`mod/mod-shell-integrate.js`、`mod/mod-bootstrap.js`、`styles/windows.css`）**：
    - 手機與關閉 `v4shell` 時點助手開啟共用 `#mod-assist-fallback-modal` 直接渲染 `renderAssistantBody`（完整保留 3 選 1 模式卡、套用／還原與現在建議），總控台移除手機無效的 `（Alt+H）`；
    - 新增 `assistUiState` 保存選卡、提示與折疊狀態，15 秒背景定時器刷新且核心狀態未變時僅局部更新 `.l1-assist-list`；`bindSavedRolesInvalidationHooks()` 改掛真實存在的 `loadGame`／`loadDeleteSelected`／`startGame`／`importSave` 並於載入角色後即時刷新助手。
  - **P2-2＋P2-3＋P2-5＋P2-8 Phaser 極速離場防錯、殿堂折疊保留與控行數（`rpg/rpg-scene-assets.js`、`rpg/rpg-scene-hall-modal.js`、`mod/mod-workbench.js`）**：
    - `createPhaserTracked` 排除專案腳本（`mod/ui/core/js/styles` 且不含 `phaser`）呼叫並於 `ready`（600ms 備援）縮短攔截窗；`destroyPhaserClean` 遇 `isBooted === false` 時先停 `loop`、中止載入並延後至 `ready`（450ms 備援）安全銷毀（8 輪 0ms/30ms 極速進出實測 `0 pageerror`、CDP GC 後存活 `Phaser.Game === 0`）；
    - `rpg-scene-hall-modal.js` 記憶 `hallState.oathsFoldOpen`／`siegeDeployFoldOpen` 防止勾選重繪收折，遷移舊 `sessionStorage` 連戰待領前先確認 `localStorage` 寫入成功才刪舊鍵；精簡 `mod/mod-workbench.js` 重複事件樣板 120 行，三目錄實體 JS 總行數降至 **`55,601` 行（淨減 `354` 行）**。
  - **驗證**：擴充 `tests/unit/v603-stability-and-return-catchup.test.mjs` 與 `tests/unit/v604-lazy-hub-and-consolidation.test.mjs`；雙簽章（`1231-0040` / `code-1244d00d0321`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（69 支測試檔 576/576、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 載入 `.testdata/` 槽 3／槽 4 實測通過 P0-1（存檔失敗恢復後 `lagSec: 0`、槽 4 零污染）、P1-1（7,000 金 0 紅水留 `zone_33`）、P1-2（非桌機共用助手 3 卡＋建議）、P1-3（刷新保留選卡）、P2-3（8 輪極速進出 `survivingGames: 0`、`errCount: 0`）、P2-5（誓約勾選 `stillOpen: true`）。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v6.0.4 懶人智慧化＋真減法整併：掛機助手唯一中樞 × 5 項白名單分角色設定 × 移除桌機寬版工作台與重複小彈窗 × 殿堂「再戰上次」（1230-2323 · Antigravity 依三模型拍板規格實作，基準 52f16faa2）**
  - **真減法清除重複入口與冗餘碼（`mod/mod-shell-integrate.js`、`mod/mod-workbench.js`、`mod/mod-bootstrap.js`、`core/game-settings.js`、`ui/l1-window-manager.js`）**：
    - 移除「討伐殿堂即時戰況」小彈窗（`#mod-rpg-quick-btn`/`#mod-rpg-quick-pop`）、桌機「本地遊戲助手」小彈窗（`#mod-assist-popover`）、設定頁「寬版工作台」鈕（`wbFull`）、工作台分頁重複「⛶ 寬視窗」列與傳統右欄重複快照 CRUD 列表；
    - 桌機 `MOD_WORKBENCH.open()` 統一相容轉址至 `L1_WIN_MGR.open('workbench', tab)`（手機與傳統介面保留原大彈窗後備），8 項工作台功能（`bag`/`enhance`/`sim`/`analytics`/`smartafk`/`squad`/`legion`/`sandbox`）100% 歸屬古典系統視窗（組隊視窗補「分身整備」子頁，掛機自動化內建預設折疊 `#l1-smartafk-adv`）；
    - 三目錄（`mod/`＋`ui/`＋`rpg/`）實體 JS 總行數由 `v6.0.3` 基準 **`55,955` 行**淨減至 **`55,635` 行（淨減 `320` 行）**，`rpg-scene-hall-modal.js` 維持 `2,571 <= 2,583`、`mod-workbench.js` 降至 `2,759 <= 2,876`、`index.html` 維持 `75/75` `<script>`。
  - **分角色智慧掛機＋5 項安全白名單契約＋剩 19 瓶防反覆回城（`mod/mod-smart-afk.js`）**：
    - 以 `resolveRoleScope(p, slot)` 分角色儲存 `mod_smart_afk_cfg_v2__<scope>`／`state_v2`／`preset_v1`，首次升級獨立複製舊全域設定並維持 `mode: 'custom'` 不覆蓋老玩家偏好；
    - 嚴格僅控管 `goal`、`autoExecute`、`setHpPot`、`setAutoBuyPot`、`setAutoBuyArrow`（絕不碰自動賣裝、上鎖、分解、強化、倉庫、小隊戰術），支援 3 種懶人模式（`穩健長掛 80%`、`全力衝等 70%`、`刷金打寶 65%`）原子套用（同步 DOM＋`player.config`＋`saveGame()`，任一步失敗整組回滾）、首次原值備份一鍵還原、手改任一項退回「自訂」（手動關閉自動買水同步關閉 `autoExecute`）；
    - 修正「剩 19 瓶水＋已開自動買水＋資金充足」不再觸發 `low_supply` 回城，補齊村莊安全區、特殊副本（`rift_battle`/`afk_dummy`/非 `DB.maps`）、受僱傭兵、唯讀分頁與離線結算中守衛。
  - **唯一【掛機助手】懶人中樞與 2D 殿堂「再戰上次」（`ui/l1-window-manager.js`、`ui/l1-dock.js`、`styles/windows.css`、`rpg/rpg-scene-hall-modal.js`）**：
    - 掛機助手（`Alt+H`）首屏提供古典暗金 3 選 1 模式卡＋【套用模式】【還原原本設定】＋最多 3 張「現在建議」行動卡＋預設折疊「進階掛機設定」與「系統診斷與存檔」；
    - 2D 討伐殿堂單王頁新增 `resolveQuickRematchTarget()` 與「再戰上次」快速出擊條（最近正式通關就緒單王 → 其他已就緒熟王 → 全冷卻顯示最近就緒並停用 → 新手免費練習黑長者；嚴守零換裝、零急襲金、零情報消耗、零自動新誓約、不納非單王），單王／連戰血盟誓約（`#rpg-hall-oaths`）與無盡守城個別分兵（`#rpg-siege-deploy-fold`）全面預設 `<details>` 折疊。
  - **驗證**：新增 `tests/unit/v604-lazy-hub-and-consolidation.test.mjs`（5 大組涵蓋全發版門檻與淨減 ≥ 300 行守門），同步更新 `v300-shell-integrate`/`v400-hud-and-parity`/`v400-m2-unified`/`v400-m55-audit-fixes`；雙簽章（`1230-2323` / `code-c8358d5b9baa`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（69 支測試檔 573/573、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 載入 `.testdata/` 槽 3／槽 4 實測掛機助手 3 步套用與一鍵還原、組隊「分身整備」（`overflowX=0`）、設定進階折疊與 2D 殿堂「再戰上次」＋誓約／無盡折疊並逐張目視覆核 6 張截圖（`0 console.error`／`0 pageerror`／`0 HTTP>=400`）。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v6.0.3 體質止血版：2D 停留收益補算（方案 C 加強版）× Phaser 洩漏根除 × 沙盒預設全隔離 × 連戰待領持久化去重 × 真實 2D 冒煙守門（1230-2246 · Antigravity 依三模型拍板規格實作，基準 416f5dac2）**
  - **P0-1 2D 停留收益補算（`core/mode-controller.js`、`core/offline-engine.js`、`rpg/rpg-scene-entities.js`、`rpg/rpg-scene.js`、`rpg/rpg-save-bridge.js`）**：
    - `L1_MODE_CTRL` 追蹤 `rpgSession`（累計實際經過時間並依 `engine.advance()` 回傳步數 × 50ms 扣除正式戰鬥模擬時間，上限 24 小時，進場前未掛機／死亡／沙盒自動排除）；
    - `core/offline-engine.js` 單點修改 `stamp()` 寫入 `now - getRpgPendingMs(now)`（中途關頁下次登入離線無縫接手），新增正式 API `__afk.settleRpgReturn(context)` 統一走既有離線分片結算並支援 `source: 'rpg-return'`（嚴禁離場免費補滿血魔、不於同圖無故重生怪物、綁定角色 `_rpgReturnSettledIds` 隨存檔落盤防重複、存檔失敗保留 `_anchorHold` 與待補時間）；`syncBeforeExit()` 改為誠實回傳 `ok: !!saved`。
  - **P1-1 Phaser 實例洩漏根除（`rpg/rpg-scene-assets.js`、`rpg/rpg-scene.js`）**：
    - 新增 `createPhaserTracked`／`destroyPhaserClean`（正常離場與 `rollbackOpen()` 共用），追蹤並精準拆除 Phaser 同步建構與非同步 `boot()`/`InputPlugin` 期間掛載於 `document`/`window` 的監聽器、中止進行中 Loader 請求、強制同步推進 `pendingDestroy`、並解除 `Phaser.GameObjects.Graphics.TargetCamera` 指向舊場景／管理器的參照（保留單例本體防後續 `setScene` 報錯）；
    - 真 Chrome 20 輪連續進出壓力實測：`round-1 / round-10 / round-20` 存活 `Phaser.Game` 全程 **`0 / 0 / 0`**（10→20 輪 DOM `4,162 → 4,162` 零增長、JS heap `14.46 → 14.56 MB` 平線、`0 pageerror`）。
  - **P1-2 沙盒預設全隔離（`mod/mod-sandbox-rules.js`）**：改為所有 `mod_*` 進度鍵預設隔離（涵蓋守城帳本、傲慢之塔帳本、連戰待領、智慧掛機與未來新系統），僅明列跨分頁寫入鎖（`mod_private_write_epoch_v1`、`mod_private_mode_meta_v1`）、沙盒控制鍵與純介面偏好例外。
  - **P1-3 連戰待領持久化去重（`rpg/rpg-save-bridge.js`、`rpg/rpg-scene-hall-modal.js`）**：待領清單改存 `localStorage`（自動一次性遷移舊 `sessionStorage`），並於 `player.modBossSigils.committedRushIds` 隨角色存檔持久化去重，跨重載絕不重複發獎、存檔失敗整筆回滾可重領。
  - **P1-4＋P2-1～P2-5 效能、正確性與衛生收斂（`scripts/smoke-hooks.mjs`、`ui/l1-window-manager.js`、`mod/mod-assistant.js`、`core/game-settings.js`、`mod/mod-workbench.js`、`rpg/rpg-scene.js`、`HANDOFF.md`）**：`smoke-hooks.mjs` 新增真實 `.testdata/` 槽 3 2D 停留補算＆殘血不免費補滿＋10 輪進出 CDP 強制 GC 零 `Phaser.Game` 殘留＋第 11 輪重開守門；`countSavedRoles()` 改事件失效快取＋掃到 2 名早停（60 秒掛機 0 次多餘 `slotSummary()` 解壓）；`mod-assistant.js` 讀殿堂帳本補角色範圍防串角；統一智慧掛機文案、移除「（v6.0）」與工程詞、收斂未帶 `?v=` 後備圖集來源（`rpg-scene.js` 嚴守 `1,396/1,400`），並依規範精簡本交接文件「最近完成」保留最近 10 條。
  - **驗證**：新增 `tests/unit/v603-stability-and-return-catchup.test.mjs`（6 大組全過）；雙簽章（`1230-2246` / `code-7c2aa1d874e3`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（68 支測試檔 568/568、`FORBIDDEN_HITS=0`、含 2D 真實停留補算與 10 輪無洩漏冒煙通過）**。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測、真實帶傭兵存檔樣本。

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

（更早期 `v4.1～v5.9.0` 完整歷史紀錄請查 `git log`。）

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

- ✅ **`v6.0.0`～`v6.0.7`（已完成並推送遠端 `mod`）**：無盡守城雙線軍團、唯讀軍團補給缺口表、2D 停留補算、Phaser 防洩漏、沙盒全隔離、掛機助手唯一懶人中樞＋真減法淨減 329 行，三模型終審 🟢 GO。
- ✅ **`v6.1.0`《風木破門攻城戰》（已完成本地實作與全套驗證，待提交）**：三階段破門奪塔演武、城牆火焰弓手箭雨壓制、兩批內城援軍與獨立帳本（不動原版城堡歸屬）。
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
