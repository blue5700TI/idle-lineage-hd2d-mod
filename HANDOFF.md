# 交接筆記（Claude Code ⇄ Gemini 共用）

> **開工先讀這份；收工前更新它，跟該次改動一起 commit。**
> 只寫「下一位接手的人非知道不可」的事：做到哪、使用者做過的決定、下一步。
> 細節放 commit 訊息與 docs/，這裡只留指標。舊的「最近完成」超過 10 條就刪最舊的（git log 查得到）。

## 目前狀態（2026-12-30 · v5.7.0 已本地驗證通過，待使用者確認是否推送至遠端 mod）

- **最新已驗證版本 `v5.7.0`（`1230-0820` / `code-01e5b0a2aff7`）已本地 commit（尚未推送遠端 `mod`）**；遠端 `mod/v4-unified` 目前停在 `v5.5.1`（`ca5cfaa56`），本地領先 3 個版本（`v5.6.0`、`v5.6.1`、`v5.7.0`）。
- SW 不使用 `skipWaiting`，試玩前先關閉所有舊的 `127.0.0.1:8766` 分頁，再開新分頁按 `Ctrl+F5`（`version.json` 應為 `1230-0820` / `code-01e5b0a2aff7`）。
- **使用者拍板決策**：
  - ① 第一波（`v5.6.0` 經典六王非圓壇地貌＋互動地形、`v5.6.1` 滿等老手 7 存檔體檢全修包）與第二波（`v5.7.0` 八職分身傭兵 AI 深度特化＋一鍵戰術指令）皆已完成並全數實機驗證通過；
- **下一步**：① 待使用者親口同意後推送 `v5.6.0～v5.7.0` 至遠端 `mod`（並可選擇打上 `v5.7.0` 標籤）；② 仍待整夜長掛實機觀測。
- **push／發版前跑 `node scripts/verify-all.mjs --release`**（多一關真瀏覽器冒煙測試）。

## 最近完成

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

- **v5.5.0 新手首玩體驗大體檢修復包（1229-0103 · 獨立新手子代理實玩 22 截圖體檢 → Antigravity 全套修復，基準 275cb13c6）**
  - **2D 討伐殿堂 P0 修復與新手防送死（`rpg/rpg-scene-report.js`、`rpg/rpg-scene-hud.js`、`rpg/rpg-scene.js`、`rpg/rpg-scene-entities.js`、`mod/mod-shell-integrate.js`、`ui/l1-dock.js`）**：
    - 戰報底部動作列新增醒目 **`返回放置`** 鈕（`#rpg-rep-exit-idle`），敗退不再被暗幕困在離開迴圈；三處彈窗關閉鈕 `Close` 全面中文化為 **`關閉`**；
    - 任何 2D 彈窗開啟期間自動暫停戰鬥步進（`!ctx.hud.isAnyModalOpen()`），且攔截底欄 `[data-sys]` 穿透誤觸；
    - `Lv.<15` 低等新手隱藏頂部誤導性「連戰就緒／單王 N」紅標，進入討伐殿堂預設鎖定單王體驗版練習不送去真身／連戰。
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

- **v5.2.0 HD-2D 古典美術統一、八職打擊特效與 11 座殿堂動態氛圍升級（1228-0148 · Antigravity 兩路平行實作，基準 05babe718）**
  - **古典美術統一與去藍灰（`styles/rpg-scene.css`、`rpg/rpg-scene-hud.js`，0 Emoji，`hud` 瘦身至 `2,181 <= 2,200` 行）**：`#rpg-boss-bar-wrap` 全面升級為原廠石板底＋古銅 9-Slice 細框（`l1_slate_tile_hd`＋`l1_window_frame_thin_9slice_hd`、`border-radius: 0`、深血鐵槽配熾紅熔金血條），與右側 DPS 面板及底部雙龍 HUD 100% 同源；清除選王難度／戰力按鈕（`#1d4ed8`）、隊伍／雷達按鈕、野外復活窗 `#rpg-death-banner` 與彈窗外框全數殘留現代藍灰，統一收斂為古銅暗金／羊皮暖金（僅保留 MP 與冰霜狀態用深冰青）。
  - **戰鬥特效、八職奧義差異化與打擊感（`rpg/rpg-scene-vfx.js`，0 Emoji，0 新外部資源）**：接通 v5.0.4 法師 4.8 格遠程魔力彈（`magic_bolt` / `fx_lightarrow`＋動態光點＋命中星芒）與幻術奇古獸紫金靈能震波（`qigu_wave`＋火星）；物理高強化（`wpnEn >= 7`）與四元素武器依屬性渲染專屬劍氣與物理火星，爆擊補輕微震屏；全 8 職 `[R]` 終極奧義各自疊加專屬終結演出（`cross_slash`、五連翡翠光矢、`diamond_pulse`、雙層寬光柱、三層裂地震波等）；重做 `spawnFloatingText()` 採 `L1_PIXEL_FONT_STACK` 與 `normal/skill/crit/ult/heal` 分層彈跳縮放；新增首領半血（`<= 50% HP`）地面雙層呼吸威壓脈衝（透明度 `<= 0.34` 絕不遮紅圈、`powersave` 零開銷停用）。
  - **近戰名牌避讓與 11 座殿堂動態氛圍（`rpg/rpg-scene-entities.js` `1,422 <= 1,450` 行、`rpg/rpg-scene-renderer.js`）**：實作零 GC 每幀名牌垂直避讓（`boss`/`player` 固定，低優先名牌水平 `< 56px` 且垂直 `< 13px` 自動向上錯開 `13px` 封頂 `26px`）並柔化滿血同伴名牌；11 座殿堂主題補齊差異化飄浮微粒（火星／水泡／細電絲／晶塵／虛空／星月銀塵／疾風／靈霧，總數 `<= 36`）與雙頻火盆動態呼吸暖光（僅 `hd2d` 啟用、`powersave` 停用）。
  - **驗證**：新增 `tests/unit/v520-vfx-polish.test.mjs`（7 項）；雙簽章（`1228-0148` / `code-2799c8f0c34c`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、56 支單元測試 509/509、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 完成三斷點實機截圖目視驗收（`.scratch/v520-verify/run-v520-live.mjs`：`1280×800` 選王去藍灰 `overflowY=0`＋巴風特石板血條／名牌錯開／火星火盆、`1280×1080` 水龍神殿氣泡微粒＋底座 `22.1%` 零切底、`390×844` 手機 `overflowX=0`，`0 console.error`／`0 pageerror`／`0 HTTP>=400`）。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.1.0 2D 討伐殿堂即時 DPS 統計、主角構成拆解與歷史戰績對比面板（1228-0133 · Antigravity 獨力實作，基準 59fa9276a）**
  - **按需獨立子模組 `rpg/rpg-scene-dps.js`（`MOD_RPG_DPS`，第 15 支 `optional: true` 子模組，0 Emoji，登入頁 0 KB）**：
    - 純邏輯計量核心 `createDpsMeter()`：優先採用 `ev.actualDmg` 防尾刀溢傷灌水，同步計算全場平均 DPS、5 秒滑動瞬時 DPS、本場峰值 DPS、主角普攻／技能／奧義三色構成條（整數總和嚴格等於 `100%`）與暴擊率，以及主角＋全體同行傭兵／寵物／召喚獸實傷排行與占比；近期 10 場歷史戰績僅存於記憶體與 `sessionStorage`（依角色 `scopeKey` 隔離、嚴格 0 寫入 `localStorage` 核心存檔），並自動比對上一場同目標王的 DPS 漲幅百分比。
    - 戰鬥事件與介面整合（`rpg/rpg-combat.js`、`rpg/rpg-scene.js`、`rpg/rpg-scene-hud.js`、`rpg/rpg-scene-vfx.js`、`rpg/rpg-scene-report.js`、`styles/rpg-scene.css`）：`damageMob()` 與奧義補齊 `actualDmg` 與 `dmgCat`（`basic`/`skill`/`ult`）；預設右上暗金精簡膠囊（`DPS / 峰值`），點擊或按 `[Y]`（或嵌入式頂部「輸出」鈕）展開原廠石板暗金統計窗，支援 `即時`／`紀錄(N)` 雙分頁與手動重置歸檔，250ms 節流＋Diff Guard 零 60fps 卡頓；`rpg-scene-hud.js` 維持 `2,198 <= 2,200` 行、`rpg-scene.js` 維持 `1,386 <= 1,400` 行；結算戰報新增 `#rpg-rep-dps-strip` 呈現主角構成、峰值 DPS 與同王對比。
  - **驗證**：新增 `tests/unit/v510-dps-meter.test.mjs`（4 項）並更新 `_rpg-scene-source.mjs` 與 `v412-rpg-scene-modular.test.mjs`（15 支按需子模組）；雙簽章（`1228-0133` / `code-5d16b2e2e98e`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（76 支語法、55 支單元測試 502/502、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實機驗證 `.scratch/v510-verify/run-v510-live.mjs` 全過並親眼審查全部 4 張截圖（登入頁 0 請求、桌機 `1280×800` 巴風特實戰即時輸出與 3 人排行不重疊血條、戰報主角構成條、歷史紀錄分頁、手機 `390×844` `overflowX=0`，`0 console.error`／`0 pageerror`／`0 HTTP>=400`）。**未覆蓋**：實體手機實機觸控。

- **v5.0.4 八職戰鬥平衡成套修正（P0+P1+P2）＋存檔／經濟 3 項高風險硬傷止血（1228-0115 · Antigravity 兩路平行實作，基準 263a7d0e1）**
  - **2D 八職戰鬥成套平衡（`rpg/rpg-combat.js`、`rpg/rpg-scene-data.js`，0 Emoji）**：
    - 修復 3 項公式 Bug：① 三處 `magicDamageCoef()` 移除誤併入的 `magicDmg`，改回原版加法基底（消除 `1.74×` 非預期膨脹）；② 戰士雙斧副手揮擊套用 `0.35×` 縮放（不再翻倍整刀主手滿傷）；③ 奧義非斷招時將強制破綻與自光環延後至主角結算後掛上（讓隊友合擊與追擊吃滿，斷招維持即時吃破綻）。
    - 重構雙軌奧義＋補齊法系平時輸出：魔法奧義調至 `1.15×/1.35×` 與暴傷封頂 `1.45×`，物理奧義解除 `5.2` 封頂至 `11.0`（妖精遠程 `×1.35`、物理 `+35%` 暴擊率），全 8 職 41F/100F 首發奧義差距自 **`13.77×` 收斂至 `1.97×`**；接通法師 4.8 格零耗魔魔杖魔力彈（純自動巴風特 `2.5 → 250.6 DPS`，傷害構成 `35% 普攻 / 42% 技能 / 23% 奧義`）與幻術奇古獸必中魔攻（`0.62×` 殿堂縮放＋`50%` 魔抗穿透）；重整幻術快捷列補齊真實鍵值 `sk_illu_mindbreak`、`sk_illu_avatar`、`sk_illu_ogre` 與圖示；近戰物理普攻每 4 命中回 `2 MP`、王族／騎士降耗魔、妖精三重矢 `0.85× → 0.95×`。Lv.84 帶 3 傭兵 6 王平均 DPS 全 8 職收斂於 `745.6–1,292.8`（最大差距僅 `1.73×`）。
  - **存檔與經濟 3 項高風險硬傷止血（`js/25-clan-system.js`、`rpg/rpg-toi.js`、`rpg/rpg-scene-hall-modal.js`、`rpg/rpg-scene-report.js`、`js/24-pandora-relic-market.js`；保留席琳×滿隊與賣店詞綴單機爽感）**：
    - NPC 血盟 `memberships` 上限 `10,000 → 1,500` 並實作安全 LRU 淘汰（優先清最舊無盟路人、100% 保留活躍血盟盟主），7 份真實 `.testdata/` 單格存檔平均體積自 `854.7 KB` 瘦身至 **`377.3 KB`（-55.9%）**，SIG1 往復 100% 相容。
    - 傲慢之塔新增 `computeToiTicketCost()`／`toiLedger.getTicketCost()` 每日 `150,000 × 2^min(6, n)` 門票遞增（封頂 `960 萬`、跨日歸 0、唯讀 0 寫入），100F 登頂加碼 `25 萬 → 12 萬`、陣亡金幣保底 `50% → 30%`（保留 1 件保底掉落），高壓開荒最佳撤離拐點重回 `81F` 恢復風險博弈。
    - 安全區金幣收購 NPC（`_wandererItemPool('gold')`）排除全部 `SHOP_LISTS` 常駐商店商品（商店直買套利 `30 → 0` 件）並設倍率上限 `12×/20×` 與單筆封頂 `500 萬`（舊存檔未過期高額單即時夾擠生效）。
  - **驗證**：新增 `tests/unit/v504-combat-balance.test.mjs`（8 項）與 `tests/unit/v504-economy-safety.test.mjs`（6 項），同步 `v500-toi-expedition.test.mjs` 陣亡 30% 斷言；雙簽章（`1228-0115` / `code-f3adc6c3c681`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（75 支語法、54 支單元測試 498/498、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**。**未覆蓋**：實體手機實機觸控、整夜長掛實機觀測。

- **v5.0.3 兩路平行戰鬥平衡模擬與全遊戲經濟壓測（263a7d0e1）＋ Codex 三路健檢修復（36c3fe6e5）**
  - 建立可重現腳本與深度報告：[八職戰鬥平衡報告](docs/report-v503-class-balance.md)（`scripts/sim-class-balance.mjs`）、[全遊戲經濟壓測報告](docs/report-v503-economy-stress.md)（`scripts/sim-economy-stress.mjs`）與 [Codex 三路健檢報告](docs/audit-v502-codex.md)（雙存檔回滾、遠征重領、塔王破部位減傷、載入重試與 `tests/unit/v503-audit.test.mjs`）。

- **v5.0.2 三路獨立 Neon 紅隊審查 28 項全清止血包（1227-1936 · Antigravity 純 Gemini Neon，0% Claude / 0% Codex，基準 0509dd607）**
  - **線 A（`v4.11.0` 一鍵裝備方案，8/8 清零 · 終審 🟢 GO）**：`mod/mod-equip-presets.js` `checkWriterGate()` 新增 `MOD_SANDBOX_RULES.isActive()` 沙盒拒寫（`sandbox_readonly`）；單件裝備（尤其 `gw` 詞綴裝）換穿保留原 `uid` 不失配、僅堆疊拆件配新 `uid`；`runSafeTransaction`/`mergeBackToInv`/`callPostEquipHooks` 補齊 `deps` 透傳並支援 `deps.recomputeStats`；換雙手武同步保護受詛咒 `offwpn` 防 `syncDualWield` 強卸；跨槽互換前處理跳過受詛咒目標槽；`scoreItemForFocus` 補算 `dmgBonus` 並以 `isTwoHandedWeapon` 支援戰士雙手鈍器配盾；`mod/mod-workbench.js` 依沙盒／唯讀／陣亡同步置灰按鈕；`rpg/rpg-scene-hall-modal.js` 戰鬥場內／沙盒／陣亡嚴格隱藏並拒點 `#rpg-hall-quick-preset`，未存方案採兩段確認預覽。
  - **線 B（`v4.12.0` 全 8 職終極奧義與小隊合擊，7/7 清零 · 終審 🟢 GO）**：`rpg/rpg-combat.js` 主角與同伴合擊補齊 `ranged`/`magic` 標記（涵蓋中文法師同伴 `attackKind === 'mage'`）對齊吉爾塔斯血壁系別；多段奧義整輪僅於第 1 段結算反傷受 35% MaxHP 上限保護、主角死亡即刻中止主角與同伴迴圈；`revive` 清空 `state.synergy`、脫戰清零 `armorBreakUntil`；保底傷害改讀 `wpnDmgL/S`＋`rangedDmg`；秒殺首領時 `allyOrigins` 為空絕不對屍體射光束，`totalPlayerDmg`/`totalAllyDmg` 採實際扣血量；`rpg/rpg-scene-hud.js`（維持 2,197 行 `<= 2200`）匯出 `isAnyModalOpen()` 並於鍵盤與全 6 個戰術／快捷入口統一攔截四種彈窗。
  - **線 C（`v5.0.0–v5.0.1` 傲慢之塔攀塔遠征，13/13 清零 · 終審 🟢 GO）**：`rpg/rpg-save-bridge.js` 新增銀行級原子結算 `commitToiPayout(runId, payout)`（`WeakMap` 跨 bridge 實例去重、整份角色深拷貝快照、`flushToDisk(true)` 失敗完整回滾）；`rpg/rpg-scene-vfx.js` 於 `activeToi` 存活時暫緩單層 `commitKillEvent` 讓陣亡 50% 保底與 100F 25 萬金加碼貨真價實原子入帳；`rpg/rpg-toi.js` `recordExpeditionResult` 對免費練習嚴格回 `skipped: 'practice_mode'` 零寫入；`switchMap`/`enterBossHall`/`startBossRush` 清空 `activeToi` 且 `handleToiStageResult` 雙核 `rushId/runId/stageIndex` 杜絕劫持；非急襲帳本寫入失敗拒開並還原互通、急襲補 `ticketGuardMap` 800ms 鎖、早退補呼 `reshowDefeatReportIfDead()`、跨層復活重傷同伴 70%＋存活補 45%；`rpg/rpg-scene-chronicle.js` 優先讀 `opts.toiLedger` 並修正單底線正則還原多槽 `scopeKey`；91F 巫妖與 100F 死神於 `authentic` 半血正確觸發集體相消術、51F 吸血鬼血霧補 `vampHeal`＋破綻減半回血、戰報 `toiFloorNum` 改讀 `floor` 且去重矛盾 `lootHtml`。
  - **驗證**：新增 `tests/unit/v502-redteam-fixes.test.mjs`（涵蓋三路全部 P0/P1/P2 回歸守門），雙簽章（`1227-1936` / `code-189fc1e87d80`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（72 支語法、51 支單元測試 478/478、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；經三路全新獨立 Neon 終審紅隊逐項實測全數取得 **🟢 GO（A 8/8、B 7/7、C 10/10 組）**。**未覆蓋**：實體手機實機觸控。

- **v5.0.1 真人模擬實戰逐幀錄影審查與 3 項 UI 精修（1227-1250 · Antigravity 獨力實作，0% Claude / 0% Codex，基準 7cf7ea5b5）**
  - **翡翠金邊安全撤離主鈕（`styles/rpg-scene.css`、`rpg/rpg-scene-hall-modal.js`）**：首輪逐幀審查影片抓出樓層抉擇彈窗「見好就收・立即撤離帶走全部戰利品」因套用僅限 `#rpg-boss-hall-modal` 的按鈕類名而呈現無框白字；改設專屬 `.rpg-toi-extract-btn`（古典翡翠深綠漸層＋2px 亮金邊框＋hover 提亮），一眼可辨。
  - **嵌入式 `1280×800` 傲慢之塔 7 層嚴格 `0px` 捲動（`styles/client-shell.css`、`rpg/rpg-scene-hall-modal.js`）**：壓緊 `@media (max-height: 860px)` 下 `#rpg-toi-roster` 列高與縮圖（`34×20`）並精簡雙開戰鈕單行文案，實測 `scrollHeight === clientHeight === 352px`（`overflowY: 0`），41F～100F 鐮刀死神全數一屏露臉。
  - **《亞丁英靈名冊》補齊傲慢遠征純唯讀榮譽卡（`rpg/rpg-scene-hall-modal.js`、`styles/rpg-scene.css`）**：於名冊「首領與連戰戰績」分頁傳入 `toiLedger` 並渲染 `.rpg-chr-toi-card`（最高登塔層數、安全撤離次數、100F 制霸次數與最快通關秒數，練習場絕不灌水正式紀錄）。
  - **雙段真人實戰錄影複檢驗證**：載入全部 7 槽 `.testdata/` 真實存檔（槽 4 Lv.84 王族＋6 名滿編分身）於 `1280×800` 真 Chrome 錄製 2 段完整 `.webm` 實戰影片並逐幀親眼審查——**影片 1**（工作台換地抗 `10→35`／換練功／選王快換地抗全程 `cnt` 件數 `10,636,663` 精準 100% 守恆 → 地龍原版真身實打自然蓄滿 `[R]` 100% 釋放【王者號令・天威審判】全隊光束震碎岩甲）；**影片 2**（41F→51F→61F→71F→81F→91F→100F 邪惡的鐮刀死神全程純手打連過 7 層制霸＋再爬 41F 點翡翠金邊鈕安全撤離＋英靈名冊傲慢戰績卡，`0 console.error`／`0 pageerror`／`0 HTTP>=400`）；雙簽章（`1227-1250` / `code-37c4d97fdb4f`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（72 支語法、50 支單元測試 475/475、`FORBIDDEN_HITS=0`）**。**未覆蓋**：實體手機實機觸控。

- **v5.0.0 里程碑大改版：《傲慢之塔：攀塔遠征》7 大高層首領至 100F 邪惡的鐮刀死神（1227-1212 · Antigravity 獨力實作，0% Claude / 0% Codex，基準 a5ac11cf8）**
  - **2 座 `1920×1080` 真 `2:1` 傲慢實景大底圖 ＋ 7 張 `640×360` 原廠雙圖鎖定 HD 立繪（零污染 `assets/`）**：新增 `rpg/arenas/arena_toi_hall.jpg`（紅毯黑曜石八角大廳，供 41F–81F）與 `rpg/arenas/arena_toi_summit.jpg`（100F 星月死神祭壇，供 91F–100F，含四邊 56px 純黑羽化暗角），以及 `rpg/ui/l1_boss_toi_{phantom,vampire,panther,iris,vander,lich,reaper}_hd.jpg`（100% 對照 `assets/anim/<name>/idle_0.png` 鎖定原廠造型，含騎乘黑馬的 100F 邪惡的鐮刀死神）；同步納管 `rpg/rpg-bundle-manifest.js`、`getKeepUrls()` 與 `sw.js`；7 位首領本體動畫直接按需抽幀載入專案既有 `assets/anim/`（全數通過 `count * stride <= 實檔數` 0-404 永久守門）。
  - **攀塔遠征核心引擎與風險報酬機制（`rpg/rpg-toi.js`，0 Emoji，納入 `SUBMODULE_DEFS` 第 14 支按需載入）**：實裝 7 層遠征目錄（**41F 不幸的幻象眼魔 → 51F 恐怖的吸血鬼 → 61F 地獄的黑豹 → 71F 冷酷的艾莉絲 → 81F 闇黑的騎士范德 → 91F 不滅的巫妖 → 100F 邪惡的鐮刀死神**），每過一層皆可抉擇 **【見好就收・立即撤離帶走全部戰利品】** 或 **【領取 3 選 1 傲慢祝福・續爬加碼（掉寶倍率 1.0× → 3.0×、跨關回復 45% HP / 35% MP）】**；中途陣亡僅保留 50% 基礎收益＋最多 1 件保底掉落，100F 制霸另發全通加碼金幣；`createToiLedger` 提供純唯讀 `peekState()` 零寫入、獨立 45 分鐘冷卻／150,000 金急襲門票與快照回滾。
  - **7 位高層首領獨特機制、破綻部位與戰報介面整合（`rpg/rpg-boss-ai.js`、`rpg/rpg-combat.js`、`rpg/map-prototype.js`、`rpg/rpg-scene-hall-modal.js`、`rpg/rpg-scene-report.js`、`rpg/rpg-scene-chronicle.js`、`audio/audio-engine.js`、`styles/rpg-scene.css`）**：7 王各自配對專屬表驅動招式輪轉與可破部位（100F 死神具 84° 扇形【死神鐮斬】＋甜甜圈【靈魂收割】＋可斷招【絕望審判】＋【斬斷死神魔鐮】縮角）；選王彈窗新增第 4 分頁「傲慢之塔（7 層遠征）」、突破抉擇視窗與戰報遠征結算橫幅；英靈名冊純唯讀附加傲慢遠征最高層與 100F 制霸紀錄（不改原 10 王／52 件大寶／11 勳章基準）；修正傲慢戰報 `bossId`/`bossName` 不回退巴風特且不誤發一般單王印記。
  - **驗證**：新增 `tests/unit/v500-toi-expedition.test.mjs`（6/6 全綠，含 7 巨頭 `MOB_SINGLE_DIR_DEFS` 0-404 守門、100F 死神招式輪轉、撤離／陣亡保底／100F 全通生命週期、帳本唯讀零寫入與戰報名稱不回退）並更新 `v412-rpg-scene-modular.test.mjs`（14 支按需子模組）；雙簽章（`1227-1212` / `code-cdb06b7c13a4`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（72 支語法、50 支單元測試 475/475、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實機驗證完整爬塔路徑（選王第 4 分頁 7 層縮圖＋100F 鐮刀死神立繪 → 41F 監視者紅毯大廳開戰 → `[R]` 奧義擊殺顯示 `討伐成功！【41F 不幸的幻象眼魔】` → 樓層抉擇彈窗撤離鈕＋3 張並排卷軸祝福卡 → 續爬 51F 血紅伯爵迴廊並保留 `[R] 奧義 50%` → 手機 `390×844` 雙欄清單零溢位，`0 console.error`／`0 pageerror`／`0 HTTP>=400`）並親眼審查全部截圖。**未覆蓋**：實體手機實機觸控、真 Chrome 一口氣連打 7 層至 100F 全通錄影（100F 死神招式輪轉、7 層地圖 A* 與 7 層撤離／陣亡／制霸邏輯皆已由單元測試覆蓋）。

- **v4.12.0 全 8 大職業終極奧義與小隊合擊連攜破部位系統（1227-1148 · Antigravity 獨力實作，0% Claude / 0% Codex，基準 12173ae26）**
  - **全 8 職專屬終極奧義表與連攜充能引擎（`rpg/rpg-combat.js`，0 Emoji）**：嚴格對齊 `js/00-data.js` 真實技能鍵值（王族 `sk_royal_kingguard` 王者號令・天威審判、騎士 `sk_counter_barrier` 反擊屏障・霸王破陣、妖精 `sk_elf_preciseshot` 精準射擊・神風五連矢、法師 `sk_disintegrate` 究極光裂術、黑妖 `sk_dark_armorbreak` 破壞盔甲・影襲三斬、龍騎 `sk_dragon_deathlightning` 奪命之雷・龍血屠戮、幻術 `sk_illu_avatar` 幻覺：化身・心靈粉碎、戰士 `sk_warrior_outlaw` 亡命之徒・泰坦裂地）；透過普攻（+3.5/+5）、技能（+7）、傭兵攻擊（+1.2）、手動斷招（+25）、閃避紅圈（+14）與擊碎召喚物（+18）累積連攜氣槽至 100%，連戰關間保留最多 50%，`grant_synergy_energy` 於 `liveSyncMode` 嚴格拒絕防作弊。
  - **全員合擊與 2.2×–2.6× 破部位爆發**：按 `[R]` 釋放時自動強斷蓄力首領、先開 3.0–3.5s 強制破綻窗再執行主角多段真實揮擊／魔攻奧義＋全體存活同行夥伴原位同步齊射（破部位傷害倍率 2.2×–2.6×），並觸發職業專屬戰術效果（王族／幻術全隊增傷光環、騎士／戰士減傷霸體、黑妖 6s 破甲 +22% 易傷、龍騎 15% 最大生命吸血）。
  - **戰術列 `[R]` 充能條與 2026 合擊演出（`rpg/rpg-scene-hud.js`、`rpg/rpg-scene.js`、`rpg/rpg-scene-vfx.js`、`styles/rpg-scene.css`）**：底部戰術列新增第 4 顆 `#rpg-tac-ult`（金焰橫向進度條＋滿槽脈衝發光），接通鍵盤 `R` 熱鍵（連戰選卡彈窗期間嚴格攔截），`rpg-scene-hud.js` 維持 2,199 行不破 2,200 瘦身守門；`rpg-scene-vfx.js` 新增雙層擴散星芒衝擊波（`synergy_ring`）、全員合擊雷光束連線（`synergy_beam`）、震屏與雙重古典戰歌音效。
  - **驗證**：新增 `tests/unit/v4120-class-ultimates-synergy.test.mjs`（5 項全過）；雙簽章（`1227-1151` / `code-71f1bcf8bc7c`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（71 支語法、49 支單元測試 469/469、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 進地龍殿堂實戰確認 `[R] 奧義` 充能閃耀與按鍵 `R` 觸發全隊光束合擊 VFX＋戰鬥日誌（`0 console.error`／`0 pageerror`／`0 HTTP>=400`）並親眼審查截圖。**未覆蓋**：實體手機實機觸控。

- **v4.11.0 一鍵裝備方案（練功／四屬抗性／高魔防）與原子安全換裝（1227-1140 · Antigravity 獨力實作，0% Claude / 0% Codex，基準 956d79482）**
  - **原子裝備方案核心（`mod/mod-equip-presets.js`，UMD 雙寫＋`AFK_TOGGLES` 逃生開關 `mod_equip_presets`，0 DOM / 0 Emoji）**：涵蓋 19 戰鬥裝備槽與等級解鎖，內建 6 套方案（練功輸出／地抗打王／水抗打王／風抗打王／火抗打王／高魔防套）與 10 王推薦方案對照；經原版 `runItemTransaction`＋`MOD_WRITER_LOCK.canWriteNow()` 原子執行，強制檢查全身＋背包非虛擬件數前後 100% 守恆（不含沙哈虛擬箭），完整處理雙手武／臂甲／盾牌互斥、詛咒裝備保護、唯一標記、同名耳環與雙戒上限 2，失敗整筆回滾；方案輕量存於 `player.modEquipPresets` 100% 相容 `SIG1`；另提供純唯讀 `recommendPresetLoadout()` 依抗性／魔防／輸出自動挑選最佳配裝。
  - **工作台與 2D 殿堂雙入口接入（`mod/mod-workbench.js`、`rpg/rpg-scene-hall-modal.js`、`index.html`、`scripts/afk-plugin-block.html`）**：於工作台「配裝／試算」頂部新增古銅一鍵裝備方案面板（顯示即時 `player.d` AC／MR／地水風火抗性、6 方案儲存／套用／自動挑最佳預覽＋一鍵換穿並存入）；於 2D 殿堂選王頁本尊列右側依所選首領動態顯示對應抗性快換鈕（不撐高高度、`1280×800` 嚴格零捲動、零 Emoji）。
  - **驗證**：新增 `tests/unit/v4110-equip-presets.test.mjs`（8 項全過）；雙簽章（`1227-1140` / `code-42b855661d0c`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（71 支語法、48 支單元測試 464/464、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 載入真實槽 4 Lv.84 王族存檔（總件數 `10,636,665`）實測儲存練功裝 → 自動挑地抗（地抗 `10→35`、換裝 14 件）→ 一鍵換回練功 → 選王頁選地龍快換地抗 → 重載存檔持久化，全程件數嚴格守恆、`0 console.error`／`0 pageerror`／`0 HTTP>=400` 並親眼審查全部截圖。**未覆蓋**：實體手機實機觸控。

- **v4.10.1 真人模擬遊玩 5 項體驗打磨（1227-1107 · Antigravity 獨力實作，0% Claude / 0% Codex，基準 44ca71333）**
  - **桌機 `1280×800` 嵌入式四大龍選王 `0px` 捲動一屏全露（`styles/client-shell.css`）**：`@media (max-height: 860px)` 精緊選王頁垂直間距與 `.rpg-hall-hero-art`（`84px`＋`overflow: hidden`），確保四大龍 8 件焦點大寶與【免費練習／正式討伐】開戰雙鈕 `0px` 捲動且零疊字。
  - **手機直式 `390×844` 巨龍視野放寬（`rpg/rpg-scene-hud.js`）**：`resolveOpeningZoom()` 對寬度 `<= 520px` 的巨型首領／四大龍殿堂自動改採 `0.88x`（一般殿堂 `1.0x`），並優化 `computeOpeningCamFocus()` 對焦權重（`0.72`），讓巨龍本體與主角同時完整入鏡。
  - **實戰細微打磨（`rpg/rpg-boss-ai.js`、`rpg/rpg-scene-hud.js`、`ui/l1-window-manager.js`）**：水龍左方「生命之泉水珠」座標微移 `{ du: -2.4, dv: 2.8 }` 避開左上 BOSS 條；絕對屏障與暈眩期間按 `[Q]` 瞬移分別提示「絕對屏障期間無法使用瞬移卷軸」與「暈眩或麻痺狀態無法使用瞬移卷軸」；桌機隊伍招募「同步刷新裝備」統一為台灣用語「同步更新裝備」。
  - **驗證**：雙簽章（`1227-1107` / `code-863533651082`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（70 支語法、47 支單元測試 456/456、`FORBIDDEN_HITS=0`）**；重跑完整 7 章真人遊玩實測（含完整打通 3 關《三王初試煉》連戰＋選取「白水補給／破甲重擊」祝福＋全通 S 級金色戰報＋傳說出貨《魔法書(狂暴術)》、`overflowY=0`、手機水龍 `0.88x` 完整入鏡、`0 console.error`／`0 pageerror`／`0 HTTP>=400`）並親眼審查全部截圖。**未覆蓋**：實體手機實機觸控。

- **v4.10.0 大架構瘦身重構：拆分 `rpg-boss-ai` 與 `rpg-scene-vfx`、首頁按需載入減重與音訊合成去重（1227-1039 · Antigravity 獨力實作，0% Claude / 0% Codex，基準 4ac7d0d41）**
  - **拆分 10 王表驅動 AI 策略引擎 `rpg/rpg-boss-ai.js`（485 行，0 Emoji）**：從 `rpg/rpg-combat.js`（5,331→4,742 行）抽離全部 10 位首領之召喚物（水珠／黑騎士護衛／長老幻影）、集體相消術、血壁空間、招式輪轉表（表驅動 `BOSS_CAST_HANDLERS`）與大招傷害基準，Node 下自動 `require` 維持 100% 單元測試相容。
  - **拆分事件消費與疊層渲染模組 `rpg/rpg-scene-vfx.js`（1,207 行，0 Emoji）**：從 `rpg/rpg-scene-entities.js`（2,524→1,356 行，直接砍半）抽出 `spawnFloatingText`、`consumeCombatEvents` 與 `renderOverlaysAndVfx`，同步新增靜態防漏解構守門（`v412-rpg-scene-modular.test.mjs`）。
  - **首頁載入減重（-350 KB JS）與停抓閒置 9 張大底圖（-3.07 MB 閒置流量）**：將 `rpg/map-prototype.js`、`rpg/rpg-boss-ai.js`、`rpg/rpg-combat.js`、`rpg/dev-console.js` 併入 `rpg/rpg-scene.js` `SUBMODULE_DEFS`（13 支按需並聯載入），同步更新 `index.html`、`scripts/afk-plugin-block.html`、`scripts/stamp-code-versions.mjs` 與 `sw.js` `hasRpgSubmodulesInKeep` 快取保護；`warmupRpgAssets()` 不再於放置閒置背景預抓全 9 張殿堂大底圖。
  - **音訊合成器去重（`mod/mod-audio-fx.js`）**：移除重複 17 種 Web Audio 古典合成器（減重 ~200 行），統一委託 `audio/audio-engine.js`（`L1_AUDIO.playCue`）單一引擎。
  - **驗證**：更新 `tests/unit/_rpg-scene-source.mjs`、`v412-rpg-scene-modular.test.mjs`、`audit-v241.test.mjs`；雙簽章（`1227-1039` / `code-9eecf241a556`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（70 支語法、47 支單元測試 456/456、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 載入真實存檔實機驗證 5 張畫面並親眼審查（登入頁 `0` 筆 RPG 核心／子模組／底圖請求、桌機 `1280×800` 放置端 10 王殿堂底座捲動不裁切、2D 殿堂按需載入＋3 欄英靈名冊＋吉爾塔斯與四大龍 87 筆 BGM 請求 `0` 筆 404、手機 `390×844` 連戰 3 路線全寬 `overflowX=0` 與 `#mod-rpg-quick-pop` 顯示全 13 列不溢底、`0 pageerror`／`0 console.error`／`0 HTTP>=400`）。**未覆蓋**：實體手機實機觸控。

- **v4.9.1 三視角架構體檢止血包與 `BOSS_CATALOG` 單一真相源 SSOT（1227-1025 · Antigravity 獨力實作，0% Claude / 0% Codex，基準 58527b1fb）**
  - **P0-1 根治 5/10 王 BGM 404 靜音＋`BOSS_CATALOG` SSOT（`rpg/rpg-boss-hall.js`、`audio/audio-engine.js`、`rpg/rpg-scene-{hud,renderer,assets,entities,hall-modal}.js`）**：為全部 10 王統一補齊 `arenaTitle`、`bgmTrack`（100% 核對 `assets/bgm/` 實體檔案）、`accentColor`、`auraColor`、`castBaseDmg`、`massCancel`、`partBrokenCastMult`、`preloadMobs`；`L1_AUDIO.resolveTrackForBoss()` 改優先讀 `BOSS_CATALOG` 並附 `VALID_BGM_TRACKS` 白名單，未知 ID 安全回退 `'boss'` 杜絕 404；移除 `rpg-scene-renderer.js` 硬編碼舊 4 王預載循環。
  - **P0-2/3、P1-7/8、P2 介面與輪詢修正（`styles/rpg-scene.css`、`styles/client-shell.css`、`ui/l1-dock.js`、`mod/mod-shell-integrate.js`）**：手機連戰 3 路線改全寬 `1fr` 消截字、桌機名冊連戰改 3 欄消孤張；放置底座 `.l1-dash-boss-grid` 補 `overflow-y: auto`＋動作條 `flex-shrink: 0`；`syncDragonStatusPill()` 移至 `document.hidden` 後並節流 2.5s；`#mod-rpg-quick-pop` 移除 `.slice(0, 6)` 並動態夾緊 `maxHeight`；清理「六王與雙連戰」等舊文案與 6/7 王 fallback。
  - **P1-1～P1-6 實戰與存檔安全（`rpg/rpg-combat.js`、`mod/mod-sandbox-rules.js`、`rpg/rpg-save-bridge.js`）**：水龍水珠改設 `moveSpeed = 0`、回村／主王脫戰與重生自動清召喚物並重置 `summonedAdds`；BOSS 討伐專攻傭兵與自動戰鬥優先轉火水珠；地龍／水龍大招補吃 `resEarth`／`resWater` 抗性；`threatKey` 補 `innerRadius`；沙盒進出補 `MOD_RUNTIME.canWriteNow()` 唯讀守門；`commitKillEvent` 頭目強制落盤改於存檔成功後才 `claimEventOnce`（失敗可重試）、印記兌換鎖內重讀倉庫、`flushToDisk` 補沙盒縱深守衛。
  - **驗證**：新增 `tests/unit/v491-audit-fixes.test.mjs`（5 項），雙簽章（`1227-1025` / `code-7c0e0ddeca40`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（456/456、`FORBIDDEN_HITS=0`）**。

- **v4.9.0 亞丁四大龍完整集結：地龍《安塔瑞斯》＋水龍《法利昂》＋風龍《林德拜爾》＋《亞丁四大龍終極連戰》（1227-1000 · Antigravity 獨力實作，基準 e3adb4103）**
  - **3 座 `1920×1080` 真 `2:1` 龍巢大底圖＋3 張 `640×360` 原廠雙圖鎖定 HD 立繪（零污染 `assets/`）**：新增 `rpg/arenas/arena_{antaras,fafurion,lindvior}.jpg`（結晶地龍穴／沉沒海龍神殿／暴風雷龍絕壁，經 1:1 格網校準 `spawnPoint (28.5, 16.5)`、`altarCenter (16.0, 16.0)`、東南石橋安全整備區與 56px 邊緣暗角）與 `rpg/ui/l1_boss_{antaras,fafurion,lindvior}_hd.jpg`（100% 鎖定原廠外觀：無翼橄欖綠背骨棘安塔瑞斯、無翼銀藍針鰭珊瑚尾法利昂、銀白巨蝠翼林德拜爾），同步納管 `rpg-bundle-manifest.js`、`getKeepUrls()` 與 `sw.js`；三龍本體動畫按需抽幀載入專案既有 `assets/anim/{安塔瑞斯,法利昂,林德拜爾}/`（`hurt: 0` 杜絕 404）。
  - **三龍各自獨立招牌機制（絕不換皮）＋破綻部位破壞（`rpg/rpg-boss-hall.js`、`rpg/map-prototype.js`、`rpg/rpg-combat.js`、`rpg/rpg-scene-entities.js`）**：
    - **地龍《安塔瑞斯》**：全新 **`shape: 'ring'` 甜甜圈內外震地環**【大地怒吼】（內圈 `<= 3.0` 格翡翠綠安全帶、外環 `3.0..8.4` 格紅圈震地，`[V]` 散開與 `[Q]` 瞬移完整支援安全內圈／環外避障）、【地裂術】與可斷招【毒氣風暴】；破綻部位【震碎地龍岩甲】（外環縮減 `8.4→6.8` 格、全體大招 `-15%`）。
    - **水龍《法利昂》**：84° 扇形【寒冰噴吐】、【巨水炮】、可斷招【冰裂術】與 **≤60% HP 召喚 2 顆「生命之泉水珠」**（無掉落發光水球，每 4s 為水龍回血 3.5% MaxHP 並拉出冰藍治療光束，逼迫轉火擊碎，水龍死亡自動清場）；破綻部位【擊碎水龍冰心】（扇角 `84°→54°`、全體大招 `-15%`）。
    - **風龍《林德拜爾》**：多區高速【閃電風暴】（4/5 區）、追蹤點名【電擊俯衝】（1.3s 麻痺）與可斷招【封印禁地】（3.5s 沉默）；破綻部位【撕裂風龍雷翼】（閃電風暴縮減為 3 區、全體大招 `-15%`）。
  - **10 王選王分組、四龍終極連戰與 11 枚名冊勳章（`rpg/rpg-scene-hall-modal.js`、`rpg/rpg-scene-chronicle.js`、`styles/rpg-scene.css`）**：選王左欄新增 **「經典六王（6）／亞丁四大龍（4）」** 古銅雙分頁（`1280×800` 嚴格 `0px` 捲動一屏全露）；連戰試煉新增第 3 條路線 **《亞丁四大龍終極連戰》**（地→水→風→火，全通各龍印記 +3，獨立冷卻 60 分／急襲 200,000 金）；《亞丁英靈名冊》升級 **10 王／52 件去重焦點大寶／11 枚勳章**（新增神話勳章 `dragons_rush`《四龍獵手》）；同步將獨立全螢幕桌機模式 `#rpg-boss-bar-wrap` 移至左上緊湊 `(14,14)` 完整露出巨龍龍頭。
  - **驗證**：新增 `tests/unit/boss-hall-dragons.test.mjs`（5 項）並升版 6 支舊測試為 10 王／52 件大寶／11 勳章／3 路線；雙簽章（`1227-1000` / `code-ae9ba4a6b182`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（68 支語法、46 支單元測試 451/451、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；真 Chrome 實機完成 6 張實戰驗收（`1280×800` 四龍選王 `0px` 捲動、四龍連戰、地龍甜甜圈外環實戰、水龍沉沒神殿寒冰扇形、風龍暴風雷崖四區閃電風暴、`390×844` 手機三路線 `overflowX=0`，`0 console.error`／`0 pageerror`／`0 HTTP>=400`）並親眼審查全部截圖。**未覆蓋**：實體手機實機觸控、正式存檔自然通關四龍連戰全 4 關錄影（已由單元測試覆蓋）。

- **v4.8.1 雙路紅隊審查全清收口包（1227-0421 · Antigravity × Codex GPT-6.3-Astra，0% Claude，基準 40e1ed139）**
  - **v4.7.0 紅隊審查 2 P0 + 4 P1 + 2 P2 全清（Codex 實機複檢 8/8 🟢 GO）**：
    - `mod/mod-shell-integrate.js`：全面導入 `safeRunSaveGame`＋深拷貝 `prevAllies` 失敗回滾（`saveGame=false` 或 `QuotaExceededError` 零記憶體殘留、零註冊表同步）；解散與 `quickRefreshAllMercenaries` 全面改採**原子兩段式寫入**（先驗證隊長槽落盤、新快照 `_expGained=0` 後才寫入待領帳本與同步註冊表，實測兩次連續失敗後重載僅精準結算 1 次）；`scanAccountMercenarySlots` 改單次線性掃描（16 槽從 240 次解壓降至 ≤15 次＋5s TTL 快取）；`quickToggleMercenarySlot` 獨立拒絕本尊槽 `self_slot`；補齊 5 秒未來時間戳時鐘容錯與手機 `.mmr-msg` 重繪保留；`AFK_TOGGLES` 關閉 `mod_shell_integrate` 時三支 API 回 `disabled`。
    - `js/10-ui-tabs.js`、`js/06-status-allies.js`：補齊隊伍卡、技能卡、NPC 畫面、`toggleAlly`、`_settleAllyExp`、`_settleAllyExpDirect`、裝備／任務管理與系統日誌全路徑 `_escMercHtml` HTML 轉義（桌機＋手機四條解散路徑 0 個未轉義 HTML 元素）。
    - `ui/l1-dock.js`、`ui/l1-window-manager.js`：抽出 `syncDragonStatusPill()` 併入定期 `syncHudValues()`；關閉 `mod_shell_integrate` 時隱藏底座快召鈕、阻擋 `open/toggle('community','recruit')` 並於 1 秒心跳與開關事件即時將已開啟的招募分頁隱藏且切回 `team` 分頁（無須重整）。
  - **v4.8.0 火龍巴拉卡斯紅隊審查 3 P1 + 5 P2 全清（Codex 實機複檢 8/8 🟢 GO）**：
    - `rpg/rpg-combat.js`、`rpg/rpg-boss-hall.js`、`rpg/rpg-scene-chronicle.js`（Codex 後端線）：`[V]` 散開改用 `isPointInBossZone` 真正避開扇形龍息（600 組實測正面同伴 0 受傷、龍背安全同伴 0 位移）；無方向 `[Q]` 瞬移多角自動搜尋安全點避開全部危險區（600 組 0 傷害、完全封鎖回 `blocked` 不扣卷軸）；命中邊界補 `1e-9` 容差；破鱗說明改「全體大招傷害降 15%」；名冊勳章改「亞丁全王制霸／殿堂全部首領」（保留原勳章 ID 與六王連戰）。
    - `rpg/rpg-scene-entities.js`、`rpg/rpg-scene-hall-modal.js`、`styles/client-shell.css`（Antigravity 前端線）：桌機嵌入式 `#rpg-boss-bar-wrap` 移至左上緊湊 `(14,42)` `288px` 徹底釋放火龍龍頭與扇形起點視野；扇形預警狂暴時排除圓形 6 條符文與黃色大橢圓改描扇形金焰外廓；`boss_cast_dodged` 檢查 `dodgedUids` 僅主角真正閃避時飄字播音；手機 `390×844` 選王重繪自動捲回所選首領卡片；名冊 KPI 改「全王制霸」。
  - **驗證**：擴充 `tests/unit/v470-idle-bridge-squad.test.mjs`、`boss-hall-valakas.test.mjs`、`v440-partbreak-intel.test.mjs`、`v460-chronicle.test.mjs`；雙簽章（`1227-0421` / `code-049fd89639de`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（68 支語法、45 支單元測試 446/446、`FORBIDDEN_HITS=0`、真瀏覽器冒煙通過）**；Codex 無頭 Chrome 159 真實 7 槽存檔桌機＋手機終審複檢取得 **v4.7.0 🟢 GO ＋ v4.8.0 🟢 GO**（0 `console.error`／0 `pageerror`／0 `HTTP>=400`）。**未覆蓋**：實體手機實機觸控。

- **v4.8.0 四大龍殿堂首發：第 7 位終局頭目《火龍 巴拉卡斯（`valakas`）》（1227-0148 · Antigravity 獨力實作，0% Claude / 0% Codex，基準 73787a60f）**
  - **專屬火山熔岩龍巢大底圖與原廠雙圖鎖定 HD 立繪（零污染 `assets/`）**：新增 `rpg/arenas/arena_valakas.jpg`（`1920×1080` 真 `2:1` 斜角火山玄武岩大平臺＋4 座外緣火山尖柱＋東南拱橋安全整備區＋56px 邊緣暗角，經 1:1 格網校準 `spawnPoint (28.5, 18.0)`、`altarCenter (16.5, 16.5)`、`scale: 0.86`）與 `rpg/ui/l1_boss_valakas_hd.jpg`（`640×360` 100% 鎖定原廠 `assets/anim/巴拉卡斯/skill_6.png` 造型：深血紅鱗甲、淡粉紅長鬃毛、象牙白彎角與翼骨刺、暗黑紅脈巨翼、雙分叉紅尾、骨白四爪）；本體動畫直接按需抽幀載入專案既有 `assets/anim/巴拉卡斯/`（`578×407` 巨龍全序列＋原廠 8 幀 `skill_effect` 火焰噴吐特效，跳過不存在的 `hurt_` 杜絕 404），同步納管 `rpg-bundle-manifest.js`、`getKeepUrls()` 與 `sw.js`。
  - **全新招牌「扇形火焰噴吐繞背閃避」與四大龍級機制（`rpg/rpg-boss-hall.js`、`rpg/map-prototype.js`、`rpg/rpg-combat.js`、`rpg/rpg-scene-entities.js`）**：對齊 `DB.mobs.valakas`（Lv.95 / AC -99 / MR 200 / `atkDmgScale: 0.42` / 真身 64,000 HP / 英雄 72,000 HP / 冷卻 20 分 / 急襲 50,000 金），固定坐鎮中央平臺並保留 360° 繞背空間；實裝 **【火焰噴吐】**（`shape: 'cone'` 86° 扇形紅金斜角預警＋繞背／側翼完全免傷＋灼燒 DoT）、**【流星雨】**（3/5 區火雨灼燒）、**【火牢】**（雙圈封位）與可斷招蓄力 **【炎龍咆哮】**（1.5s 震懾暈眩，斷招開 3s 破綻窗）＋英雄 ≤55% HP 集體相消；實裝可破壞招牌部位 **【擊碎炎龍逆鱗】**（破綻累積 8% 觸發，扇角縮窄 `86°→56°`、大招傷害 `-15%`、正式擊殺印記 `+1`）。
  - **完整 7 王系統擴展與選王一屏排版**：掛接原版 `MOB_DROPS['巴拉卡斯']` 8 件焦點大寶（火龍鱗盔甲 0.1%、傳送／變形控制戒指 0.2%、力量／智力項鍊 0.2%、身體／精神／靈魂腰帶 1%；另保 0.0001% 傳奇遺物《巴拉卡斯的共鳴奇古獸》與 100% 火龍鱗）與 8 件印記定向兌換、放置端王蹤情報精確匹配、舊 6 王帳本平滑自動補鍵與《亞丁英靈名冊》自動擴展 7 王／39 件去重焦點大寶（`acc_130` 精神腰帶跨黑長者 60 枚與火龍 24 枚去重取低價）；精簡選王左欄高度使 7 王名錄於 `1280×800` 更緊湊清晰。
  - **驗證**：新增 `tests/unit/boss-hall-valakas.test.mjs`（6 項）並同步更新 6 支舊 6 王測試為 7 王／39 件大寶基準；雙簽章與 **`node scripts/verify-all.mjs --release` 8/8 全綠（68 支語法、45 支單元測試 437/437、`FORBIDDEN_HITS=0`）**；真 Chrome 實機驗證火龍選王、進入熔岩龍巢實戰、觸發扇形火焰噴吐與火牢灼燒、手機 `390×844` `overflowX=0`（`0 pageerror`／`0 console.error`／`0 HTTP>=400`）並親眼審查實機截圖與視野精調。**未覆蓋**：實體手機實機觸控、正式存檔實戰自然通關英雄巴拉卡斯（已由單元測試與模擬引擎覆蓋，待 03:45 GPT 獨立紅隊複檢）。

- **v4.7.0 放置端 × 2D 無縫閉環 2.0：殿堂即時戰況徽章 ＋ 16 槽分身傭兵團快召（1227-0127 · Antigravity 獨力實作，0% Claude / 0% Codex，基準 2fa0417c4）**
  - **純唯讀殿堂戰況彙總與一鍵直飛（`mod/mod-shell-integrate.js`、`ui/l1-dock.js`、`rpg/rpg-scene.js`、`styles/client-shell.css`）**：`computeBossHallBridgeSummary()` 採角色獨立 `scopeKey`＋嚴格純唯讀 `ledger.peekState()`（0 寫入、遇未遷移舊帳本也不遷移）；修正 `ui/l1-dock.js` 既有 `buildLiveBossCooldowns()` 分角與唯讀口徑，於底部「殿堂」分頁呈現青金「情報×1」標記與四鍵直飛（`連戰(N)` / `英靈·印記` / `傭兵 X/Y` / `回村`），並於冒險地圖標題列 `#mod-inline-rpg-btn` 新增 Diff Guard 戰況徽章（優先序：王蹤情報 > 連戰就緒 > 單王就緒）＋快檢彈窗 `#mod-rpg-quick-pop`；`MOD_RPG.open()` 支援 `initialHallMode`（`single` / `rush` / `chronicle`）與 `selectedBossId`（已開啟狀態亦可即時切換）。
  - **16 槽分身傭兵團快檢與一鍵編滿（`mod/mod-shell-integrate.js`、`ui/l1-window-manager.js`、`rpg/rpg-scene-hall-modal.js`、`styles/windows.css`）**：新增 `scanAccountMercenarySlots()`（排除本尊槽／跨模式／空槽、辨識他角受僱與龍穴助戰、依等級與主手強化排序，完整支援 `dark/illusion/dragon` 繁中職稱）與 `quickFillBestMercenaries()`／`quickRefreshAllMercenaries()`／`quickToggleMercenarySlot()`（強制檢查 `MOD_WRITER_LOCK.canWriteNow()` 寫入鎖、嚴守 `allyActiveCap()` 王族 3–7／非王族 3、不覆蓋已出戰傭兵、自動落盤並同步僱傭註冊表與底座 HUD）；`community` 隊伍視窗新增「招募」分頁與空狀態主按鈕，選王頁「招募傭兵」鈕直飛該分頁，手機／非 v4 同步內嵌快召盒。
  - **驗證**：新增 `tests/unit/v470-idle-bridge-squad.test.mjs`（6 項）並更新 `tests/unit/v400-hud-and-parity.test.mjs`；雙簽章與 **`node scripts/verify-all.mjs --release` 8/8 全綠（68 支語法、44 支單元測試 431/431、`FORBIDDEN_HITS=0`）**；真 Chrome 載入 `.testdata/` 全部 **7 份真實存檔** 實測並親眼審查 5 張截圖（槽 4 Lv.84 王族魅力 45：底部殿堂「巴風特 情報×1」「連戰(2)」「英靈·24」「傭兵 0/6」→ 實點「一鍵補滿最強傭兵」瞬間編滿 `6/6`、頭目掉寶 `×7/×7` 並經 `page.reload()` 100% 持久化 → 點底部「連戰(2)」直飛 2D 殿堂連戰分頁且本尊列顯示 `同行 6 名` → 手機 `390×844` `overflowX=0` 且戰況彈窗正常；`0 pageerror`／`0 console.error`／`0 HTTP>=400`）。**未覆蓋**：實體手機實機觸控、待 03:45 由 GPT 補跑獨立紅隊審查。

- **v4.6.0 純展示版《亞丁英靈名冊》× `v4.5.1` `rpg-scene-hud.js` 模組瘦身 ＋ 雙邊交叉審查雙 GO（1227-0023 · Gemini × Claude Opus 5.6 × GPT-6.3-Astra，基準 cbb88ed8d）**
  - **架構大瘦身（GPT-6.3-Astra 實作、Claude Opus 5.6 交叉審查 🟢 GO）**：將 4,117 行 `rpg/rpg-scene-hud.js` 零退化拆分為 3 支動態按需子模組——`rpg/rpg-scene-hud.js`（2,168 行，專責底部雙龍 HUD、快捷列、小地圖、音效與 `syncHud`）、`rpg/rpg-scene-hall-modal.js`（選王大舞台、連戰試煉、印記商店、3 選 1 祝福、英靈名冊與進場閘門）與 `rpg/rpg-scene-report.js`（372 行，戰報結算與敗退復活守衛）；完整保留 HUD 既有 41 個方法屬性與 v4.5.0 終審 GO 全部防線，嚴格維持 `index.html <= 75` 支 `<script>`、登入頁 0 請求、0 Emoji 與無 `ctx` 遮蔽。
  - **純展示版《亞丁英靈名冊》（Claude Opus 5.6 核心＋Gemini 古典卷軸 UI、GPT-6.3-Astra 交叉審查 🟢 GO）**：新增選配動態子模組 `rpg/rpg-scene-chronicle.js`（`MOD_RPG_CHRONICLE`，`optional: true` 載入失敗不影響 2D 殿堂開啟）與選王頁第 3 分頁「亞丁英靈名冊」（`.rpg-chr-*` 暗金羊皮卷軸樣式，3 子頁：**首領與連戰戰績**／**10 枚古典榮譽勳章＋6 階稱號**／**32 件去重焦點大寶圖鑑＋全部／已持有／尚缺篩選**）。
  - **100% 純唯讀、零寫入、零數值膨脹與 XSS 防護**：`rpg/rpg-boss-hall.js` 帳本新增純唯讀 `peekState()`（`loadState(true)` 絕不觸發舊帳本遷移或補償落盤）；選王控制器對 `chronicle` 分頁走早退分支且跳過 `backfillLegacySigils`（實測開啟與切頁 `storage.setItem === 0`、`saveGame === 0`）；`formatBestSec` 容錯損毀字串秒數、`escapeHtml` 全覆蓋角色名與待補領橫幅。
  - **驗證**：新增 `tests/unit/v460-chronicle.test.mjs`（24/24 全綠，含 7 份真實 `.testdata/` 存檔逐件收藏比對、未遷移帳本與補償零寫入、損毀字串與 XSS 逃逸測試）並更新 `tests/unit/v412-rpg-scene-modular.test.mjs`（8 支動態子模組守門）；雙簽章（`1227-0023` / `code-494d8a3ce721`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（68 支語法、43 支、425/425、`FORBIDDEN_HITS=0`）**；真 Chrome 實機驗證雙過：`run-v450-live.mjs` 拆檔後三王連戰全程零退化（`V450_LIVE_ALL_PASS`）＋`run-v460-live.mjs` 真實 Lv.84 王族存檔（26/32＝81%、尚缺 6 件、`loginSubmoduleReqs=0`、`storageImmutable=true`、手機 `390×844` `overflowX=0`，`0 pageerror`／`0 console.error`／`0 HTTP>=400`）並親眼審查全部 4 張截圖。**未覆蓋**：實體手機實機觸控。

- **v4.5.0 壓軸終局玩法：連戰試煉（Boss Rush）× 關間 3 選 1 天堂祝福 ＋ 三方紅隊審查全清 GO（1226-2347 · Gemini × Claude Opus 5.6 × GPT-6.3-Astra，基準 77e56f0c7）**
  - **雙試煉路線與獨立帳本（`rpg/rpg-boss-hall.js`、`rpg/rpg-combat.js`、`rpg/rpg-save-bridge.js`）**：新增 **《三王初試煉》**（黑長者 → 巴風特 → 克特，獨立冷卻 30 分／急襲 50,000 金／全通各王印記 +2 共 +6 枚）與 **《六王終極連戰》**（長老 → 黑長者 → 巴風特 → 克特 → 死騎 → 吉爾塔斯，獨立冷卻 60 分／急襲 150,000 金／全通各王印記 +3 共 +18 枚），與單王冷卻／急襲完全隔離；跨關延續殘血殘魔與剩餘藥水、每關通關整補 35% 血魔（重傷同伴 70% 復歸）並自 **9 張純正天堂卷軸祝福**（破綻延時／破甲重擊／嗜血吸血／魔力湧泉／瞬步號令／神聖庇護／狂戰血氣／血盟誓師／白水補給）中 **3 選 1**（僅當輪記憶體生效，離開即歸零絕不污染 `SIG1`，均具 `maxStacks` 上限）；過關自動清除灼燒／劇毒防選卡前被燒死，神聖庇護同步涵蓋 DoT 與反傷；中途陣亡保留已過關卡之掉寶與印記。
  - **選王雙模式分頁、古典 3 選 1 卷軸卡牌與全通戰報（`rpg/rpg-scene-hud.js`、`rpg/rpg-scene-entities.js`、`rpg/rpg-scene.js`、`styles/rpg-scene.css`）**：選王頂部新增「單王討伐（6 王）／連戰試煉（3 選 1 祝福）」切換、路線順序條與手機 `390px` 兩路線對稱並排；實戰頂部新增 `#rpg-rush-strip` 顯示目前關次與已選祝福膠囊、接通 `player_lifesteal` 玫紅吸血飄字；關間彈出黑曜金框 3 選 1 古典卷軸選卡視窗；全通戰報顯示金色連戰制霸橫幅、本輪祝福清單與全通加碼印記明細（精修 MVP 卡最小高度，疊加傳說出貨紫框亦零裁行）。
  - **GPT-6.3-Astra 三輪紅隊對抗審查全清取得 🟢 GO**：實測堵死全部 P0/P1/P2：① 首次正式單關領獎改「先鎖帳本冷卻 → 再寫角色存檔 → 存檔失敗還原冷卻」，杜絕打首王棄場無限刷印記；② 殿堂場內鎖定禁止點擊切換正式／練習互通、進場前先全過權限與冷卻閘門才 `enableLiveSync()` 並於失敗還原原本互通狀態；③ `state.bossHall.settled` 單次結算鎖＋克特致命最後一擊不反彈＋過期連戰事件絕不退回單王；④ 匯出 `canEnterLive()`／`canWriteLive()` 並於 `await` 快照後二次驗權；⑤ `commitKillEvent` 對頭目／印記強制落盤失敗原地深拷貝還原整份角色物件（含跨級 `bonus/statPts/hp/mp`）；⑥ 帳本還原二次寫檔失敗啟動 `pendingCompensations` 記憶體補償不空鎖冷卻／不多算急襲次數，急襲改「先寫帳本再扣金」與 `ticketGuardMap` 依目標分鍵 800ms 防交錯雙扣；⑦ 待補領全通印記改 `sessionStorage` 多筆陣列並存（重開 RPG 選王頁可自動暫啟互通補領）、選卡期間鎖死鍵盤滑鼠與單次 `runId/stageIndex` 防雙擊舊卡、敗退重啟遇冷卻自動隱藏戰報開選王頁定位該路線。
  - **驗證**：新增 `tests/unit/v450-boss-rush.test.mjs`（42/42 全綠，含 54 組 ~3.8 萬事件零退化比對、432 組祝福×誓約×部位破壞組合與銀行級 ACID 故障注入測試），雙簽章（`1226-2347` / `code-a11a5f7d0b54`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（65 支語法、42 支、399/399、`FORBIDDEN_HITS=0`）**；真 Chrome 載入真實 Lv.84 王族＋4 名分身完成全程三王連戰實機驗收 `.scratch/v450-verify/run-v450-live.mjs` 並親眼審查全部 5 張截圖（`1280×800` 連戰選王、第 1 關破杖後 3 選 1 祝福、第 2 關巴風特實戰 HUD 祝福膠囊、第 3 關克特全通金橫幅＋紫框傳說出貨萬能藥＋全王印記各 +2 共 +6 枚且 `page.reload()` 100% 持久化、手機 `390×844` 雙路線並排 `overflowX=0`，`0 pageerror`／`0 console.error`／`0 HTTP>=400`）。**未覆蓋**：實體手機觸控、六王連戰全程真 Chrome 6 關截圖（已由 Node 自動戰鬥＋432 組組合＋紅隊實測覆蓋）。

- **v4.4.0 操作爽感 × 雙模式真聯動：六王破綻部位破壞 ＋ 放置端「王蹤情報」免冷卻（1226-1954 · Gemini × Claude Opus 5.6，基準 9feac64c1）**
  - **六王《Monster Hunter》破綻部位破壞（`rpg/rpg-boss-hall.js`、`rpg/rpg-combat.js`）**：六王各配 1 個專屬可破壞招牌部位（門檻 8% 實際血池，隨傭兵縮放同步放大；僅在斷招破綻期 `staggerUntil > simTimeSec` 累積傷害、每場破壞 1 次、脫戰補滿血復原）：**吉爾塔斯【破壞異界魔杖】**（血壁反傷 40%→20% 且持續 6.5s→4.5s，進行中血壁即時減半）、**克特【擊碎黑鐵巨盾】**（停止盾擊暈眩改發重擊、架勢反彈 25%→12.5%）、**死騎【斬斷烈焰重劍】**（熾焰斬半徑 ×0.72、普攻 ×0.85）、**巴風特【折斷惡魔雙角】**（地裂／震裂半徑 ×0.75、大招 ×0.85）、**黑長者【擊碎雷鳴法杖】**（雷霆風暴 3→2 波、大招 ×0.85）、**長老【擊碎魔力權杖】**（雷電能量蓄力 +0.8s、大招 ×0.85）；正式擊殺時 `computeSigilReward` 與 `mob_killed.sigilGrant` 同步加發 **+1 枚討伐印記**。
  - **放置端「王蹤情報」免冷卻聯動（`js/05-kill-progression.js`、`rpg/rpg-boss-hall.js`、`rpg/rpg-save-bridge.js`）**：放置端**線上**擊殺六王本尊（`matchIdleBossId` 掃遍原版全表精確匹配、排除象牙塔／炎魔／幻影變體，絕不於離線補跑 `__afkKillTally`／沙盒／唯讀／陣亡時發放，不碰 `core/offline-engine.js`），即寫入 `player.modBossIntel[bossId] = 1`（每王上限 1 份永不過期，完整相容 `SIG1` 匯出入；非 `mob.boss` 的長老主動落盤）。2D 殿堂冷卻中時可透過 `saveBridge.consumeBossIntel(bossId)` 免費跳過冷卻進場（不扣金幣、不推高每日急襲次數，存檔失敗自動回滾）。
  - **場景演出與介面（`rpg/rpg-scene-hud.js`、`rpg/rpg-scene-entities.js`、`rpg/rpg-scene.js`、`styles/rpg-scene.css`）**：選王頁名錄與主圖顯示青金「王蹤情報 1/1／情報免冷卻」、金框「破綻破壞」標籤與冷卻中自動切換「使用王蹤情報免費討伐」鈕；實戰頂部新增 `#rpg-part-break-wrap` 進度條／完成態、破部位雙層金環爆裂＋28 顆火星＋大號飄字與全場金閃；戰報顯示金色 `✓ 部位破壞` 徽章與印記明細（`基礎 X＋誓約 Y＋破壞 1`）。
  - **驗證**：新增 `tests/unit/v440-partbreak-intel.test.mjs`（23/23 全綠，含六王逐一削弱驗證、原版 `killMob` 實跑、8 處變異測試與 7 份真實 `SIG1` 往返），雙簽章（`1226-1954` / `code-7fe272bcdf64`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（65 支語法、41 支、357/357、`FORBIDDEN_HITS=0`）**；真 Chrome 實機驗證 `.scratch/v440-verify/run-v440-live.mjs` 全過並親眼審查全部 4 張截圖（線上觸發情報＋變體拒發 → 先打贏真身進 5 分鐘真實冷卻 → 選王顯示「情報免冷卻／使用王蹤情報免費討伐」→ 免費進英雄長老零扣金幣且情報歸 0 → 實戰斷招開破綻打爆魔力權杖爆發全場金光 → 戰報顯示 `✓ 部位破壞：擊碎魔力權杖` 與 `討伐印記 +3 枚（基礎 2＋破壞 1）` → `page.reload()` 100% 持久化 → 手機 `390×844` `overflowX=0`，`0 pageerror`／`0 console.error`／`0 HTTP>=400`）。**未覆蓋**：實體手機實機觸控、其餘 5 王實戰破壞截圖（全六王削弱與觸發已於單元測試逐王實測覆蓋）。

- **v4.3.0 終局拼寶與高難挑戰升級：討伐印記定向兌換 × 三條血盟誓約 × 傭兵助戰引導（1226-1927 · Gemini × Claude Opus 5.6，基準 954048f53）**
  - **討伐印記與定向防歪系統（`rpg/rpg-boss-hall.js`、`rpg/rpg-save-bridge.js`、`rpg/rpg-combat.js`）**：六王各自獨立印記，隨角色存於 `player.modBossSigils`（`SIG1` 單角匯出／匯入完整保留，對舊玩家依帳本 `heroicClears` 一次性補發每場 2 枚）；正式模式通關產出：原版真身 1 枚、英雄 2 枚、英雄 SSS 3 枚，每立 1 條誓約再 +1 枚（最高 6 枚），擊殺入帳強制立即落盤並於 `killEventId` 去重。定向兌換目錄對齊 `js/01-drops-config.js` 真實掉落表（≥1% 24 枚共 18 件、0.1%–0.5% 60 枚共 15 件，排除 <0.1% 與必掉封印），僅限未持有且每件每角限換 1 次、不附祝福（`blessRate=0`），經原版 `runItemTransaction` 與儲存鎖原子寫入（失敗／空間不足／沙盒／唯讀／倉庫不可讀全拒並完整回滾）。
  - **三條英雄專屬血盟誓約（純加印記、絕不碰掉率與祝福率）**：① **斷水霜蝕**（常駐藥水霜化補血減半＋單場限飲 5 瓶，手動與自動喝水皆計入，第 6 瓶回 `oath_potion_limit`）；② **疾詠壓迫**（施法冷卻 ×0.75、詠唱 ×0.88 且不拉長短詠招、審判落雷保留 0.5s 逃生）；③ **狂怒重創**（普攻骰面／固定傷與紅圈實測約 ×1.35、英雄最大生命保底 16%→21%）。
  - **選王介面、實戰 HUD 與傭兵助戰引導（`rpg/rpg-scene-hud.js`、`rpg/rpg-scene-entities.js`、`styles/rpg-scene.css`）**：選王本尊列右側內嵌「傭兵 X/Y（掉寶 ×(X+1)→×(Y+1)）[招募傭兵]」引導（不擠壓高度，嵌入式 `1280×800` 立滿 3 條誓約仍一屏免捲動露出開戰牌匾）；焦點大寶列新增印記餘額與原位切換「印記定向兌換」視圖；實戰頂部 BOSS 條標示 `英雄・誓約×N` 與常駐斷水剩餘瓶數條；擊殺飄出 `✦ 討伐印記 +N`、戰報顯示三色誓約徽章與印記明細。
  - **驗證**：新增 `tests/unit/v430-sigils-oaths.test.mjs`（20/20 全綠，含 6 王 ×150 場掉寶同源檢核、7 份真實 `.testdata/` `SIG1` 往返與原版交易回滾），雙簽章（`1226-1927` / `code-aa0937fbedca`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（65 支語法、40 支、334/334、`FORBIDDEN_HITS=0`）**；真 Chrome 載入真實 Lv.84 王族存檔完成全路徑實機驗收 `.scratch/v430-verify/run-v430-live.mjs` 並親眼審查全部 5 張截圖（`1280×800` 嵌入式一屏選王含傭兵引導與 3 誓約、帶 4 分身實戰立滿 3 誓約自然擊殺英雄長老並觸發 `oath_potion_limit` 獲 `討伐印記 +5 枚`、真實點擊 UI 定向兌換《吉爾塔斯之劍》`bless: false` 且 `page.reload()` 後物品與兩王印記 100% 持久化、手機 `390×844` `overflowX=0` 且零截字，`0 pageerror`／`0 console.error`／`0 HTTP>=400`）。**未覆蓋**：實體手機實機觸控、在瀏覽器 UI 現場點擊「招募傭兵」跳轉招募頁完整錄影。

- **v4.2.0 路線 A：第 6 位終局 BOSS《異界魔王 吉爾塔斯（`giltas` / `sanct_giltas`）》（1226-1729 · Gemini × Claude Opus 5.6，基準 396e0aafe）**
  - **專屬受詛咒聖地大底圖與原廠鎖定選王圖（零污染 `assets/`）**：新增 `rpg/arenas/arena_giltas.jpg`（`1920×1080` 真 `2:1` 斜角八角黑曜石召喚平台、中央暗紅熔岩裂隙、6 座紫火方尖碑與東南斷橋，經 `.scratch/calib_giltas.png` 1:1 對位 `spawnPoint: (28.0, 14.5)`、`altarCenter: (14.0, 13.5)`）與 `rpg/ui/l1_boss_giltas_hd.jpg`（`640×360` 雙圖鎖定原圖 `assets/anim/吉爾塔斯/skill_6.png` HD Remaster，零翅膀／零披風／零武器）；本體動畫直接按需抽幀載入專案既有 `assets/anim/吉爾塔斯/`（42 幀半身破地序列）與 `assets/fx/{流星雨,劇毒漩渦}/`。
  - **四大原廠終局機制與英雄血池平衡（`rpg/rpg-boss-hall.js`、`rpg/map-prototype.js`、`rpg/rpg-combat.js`）**：坐鎮中央裂隙 `stationaryBoss`（`attackRange: 4.8`、近戰打擊半徑放大至 `<= 3.6` 格、普攻 `atkDmgScale: 0.42`、`authenticHpOverride: 58,000`、`heroicHpTarget: 62,000`／6 傭縮放 `143,840`）；實作可斷招 **【血壁空間】**（1.6s `harmless` 紫紅魔陣詠唱 → 6.5s 隨機近距離／遠距離／魔法 40% 反傷、單次上限 35% MaxHP、絕對屏障免疫）、**【岩漿流星雨】**（3/5 區＋6s 灼燒 DoT＋英雄藥水霜化）、**【沙塵暴】**（可斷招＋3.5s 沉默阻擋耗魔技回 `silenced`）、**【毒氣風暴】**（≤50% HP 雙環＋8s 劇毒 DoT）與英雄 ≤55% HP 集體相消術；完整掛接 `DB.mobs.sanct_giltas` 掉落與 8 件焦點大寶（吉爾塔斯之劍／魔杖、腐壞的長弓、反叛者的盾牌、流星雨／究極光裂術／治癒能量風暴、吉爾塔斯的封印），舊 5 王帳本自動相容補鍵。
  - **場景演出與視覺親眼精修（`rpg/rpg-scene*.js`、`styles/rpg-scene.css`）**：接通三色 `#rpg-reflect-wall-banner`（紅近戰／金遠程／紫魔法）與脈動結界光環、`#rpg-debuff-strip` 沉默／灼燒／劇毒條、戰報血壁／沉默統計、巨型頭目點擊半寬 `105px` 與 6 王一屏選王版面；親眼驗收實機截圖後精修隱藏巨型殿堂主王重疊世界名牌避免撞入頂部 HUD，並將流星雨落地焦痕由硬黑橢圓改為柔和多層暗紅焦暈與鋸齒熔岩龜裂。
  - **驗證**：新增 `tests/unit/boss-hall-giltas.test.mjs`（21/21 全綠），雙簽章（`1226-1729` / `code-b8e5cd31a6c3`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（65 支語法、39 支、314/314、`FORBIDDEN_HITS=0`）**；真 Chrome 實機驗證 `.scratch/giltas-verify/run-giltas-live.mjs` 全過並親眼審查全部 5 張截圖（`1280×800` 6 王一屏選王＋8 大寶、實戰流星雨灼燒與柔和焦暈、血壁空間魔法紫環＋遠程金環雙色實拍、通關戰報含血壁／沉默指標、手機 `390×844` `overflowX=0`，`0 pageerror`／`0 console.error`／`0 HTTP>=400`）。**未覆蓋**：實體手機、正式存檔實扣 50,000 金急襲、滿編 6–7 傭實機截圖（已由 Node 模擬與單元測試覆蓋）。

- **v4.1.2 架構大瘦身：將 9,527 行 `rpg/rpg-scene.js` 零退化拆為 6 支模組 JS ＋ 1 支純 CSS（1226-1654 · Gemini × Claude Opus 5.6，基準 12dc5d627）**
  - **零增加首頁 `<script>`（嚴格維持 75 支）**：抽出 `styles/rpg-scene.css`（330 行，由 `index.html` `<link>` 掛載，相對路徑改 `../rpg/ui/...`），並將 5 支子模組改為與 Phaser 同步之按需並聯載入器 `ensureRpgSubmodulesLoaded()`（登入首頁 0 請求、進遊戲後背景預熱）：`rpg/rpg-scene-data.js`（791 行）、`rpg/rpg-scene-hud.js`（2,987 行）、`rpg/rpg-scene-assets.js`（1,326 行）、`rpg/rpg-scene-renderer.js`（1,083 行）、`rpg/rpg-scene-entities.js`（2,193 行）；主協調器 `rpg/rpg-scene.js` 由 9,527 行瘦身至 **1,303 行**。
  - **自動版本簽章與 SW 快取守門**：強化 `scripts/stamp-code-versions.mjs` 先替 `rpg/rpg-scene.js` 內的 5 支子模組壓上 10 碼 SHA-1（缺檔直接報錯失敗），再壓 `index.html` 一步收斂；`sw.js` `reconcileCode()` 增設 `hasRpgSubmodulesInKeep` 保護動態子模組且納入 `getKeepUrls()`。
  - **Claude Opus 5.6 獨立審查與全修**：審查抓出並修復 1 項 P0（`rpg-scene-renderer.js` `bakeClassicGroundLayer` 區域 `var ctx` 遮蔽共享 `ctx` → 改名 `gctx`）、1 項 P1（`openRpgScene` 模式切換後初始化全包 `try/catch` 統一 `rollbackOpen()` 防卡死於 RPG 模式）與 3 項 P2（`hasLiveRole` 維持函式區域變數防狀態外溢、`openingPromise` 防連按雙開重入、壓章缺檔報錯）。
  - **驗證**：新增 `tests/unit/_rpg-scene-source.mjs` 與 `tests/unit/v412-rpg-scene-modular.test.mjs`（5 項，含反 `ctx` 遮蔽掃描與 `bakeClassicGroundLayer` 實執行）；雙簽章（`1226-1654` / `code-804a0e9f21ae`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（65 支語法、38 支、293/293、`FORBIDDEN_HITS=0`）**；真 Chrome 實機回歸 `.scratch/v412-verify/run-v412-live.mjs` 4/4 全過（登入頁 `0` Phaser／`0` 子模組、雙開防重入 1 層 1 canvas、三段畫質熱切 `hd2d→classic→powersave→hd2d`＋變身＋關再開、模擬底圖 404 安全退回經典地表不卡 99%、手機 390×844 選王 `overflowX=0`，`0 pageerror`／`0 console.error`／`0 HTTP>=400`）。**未覆蓋**：實體手機、滿編 7 傭實戰重拍（本次未改戰鬥／掉寶邏輯）。

- **v4.1.1 安全止血 × 效能精修：清光三視角總健檢 5 項 P0 ＋ 14 項 P1（1226-1553 · Gemini × Claude Opus 5.6，基準 4ee8aea17）**
  - **雙分頁寫入鎖統一收口與陳舊防護（`mod/mod-writer-lock.js`、`mod/mod-bootstrap.js`、`core/mode-controller.js`、`core/offline-engine.js`、`js/12-npc-quests.js`、`js/13-shop-save.js`、`core/save-engine.js`）**：`MOD_WRITER_LOCK`/`MOD_RUNTIME` 新增統一閘門 `canWriteNow()`（含 `stale_tab_reload` 陳舊唯讀保護：曾失鎖之舊分頁即便主分頁關閉後重新搶到鎖也拒寫並主動放鎖防覆寫新存檔）、常駐頂部唯讀條 `#mod-readonly-banner`、放鎖改 `pagehide`＋Web Locks 不可用備援；雙分頁鎖移至「私人工具列」開關前不可被誤關；唯讀分頁絕不跑離線結算與推進錨點，檢查點強制真實落盤；`runItemTransaction`、`_commitItemTransaction`、`saveWarehouse`、`importSave` 與完整還原全面接入 `saveWriteGate()`/`canWriteNow()`。
  - **沙盒徹底隔離與快照安全（`mod/mod-sandbox-rules.js`、`mod/mod-snapshots.js`、`mod/mod-shell-integrate.js`、`rpg/rpg-save-bridge.js`、`js/13-shop-save.js`）**：沙盒硬擋 2D 正式互通（`sandbox_active`）與單角 `exportSave`，將 `mod_boss_hall_ledger_*` 與 `afk_{ts,map,pride,obl,hist}_*` 納入沙盒鍵重導向，`isActive()` 只看實際狀態防關開關分裂；IndexedDB 交易補 `onabort`＋逾時＋`db.close()`，還原前查寫入權且中途失敗自動回滾原資料，安全備份失敗不再放行正式互通。
  - **2D 殿堂防作弊、分角帳本與效能大止血（`rpg/rpg-scene.js`、`rpg/rpg-combat.js`、`rpg/rpg-boss-hall.js`、`ui/l1-stage-idle.js`、`ui/l1-dock.js`、`ui/l1-window-manager.js`、`mod/mod-audio-fx.js`）**：`syncCompanionVisuals()` 快取名牌字串／顏色消除 12 同行 720 次/秒 GPU 重繪、`renderBossHallModal()` 改只讀快照杜絕開面板免費回滿血魔復活、`createBossHallLedger` 改依角色／槽位分帳（平滑遷移舊帳本一次＋防系統時鐘回調）、`createCombatEngine`/`setMap` 遞增 `sessionTag` 杜絕重開殿堂 `killEventId` 撞號、`syncBossHallTactics()` 修正讀 `formalEntry`、預設改真隨機種子、清理 `spriteFxList`/`activeFloatingTexts` 並設浮字上限 28、`syncHud()` 採輕量 `getTacticalState()`＋隊伍列 diff guard、統一中文錯誤對照 `translateSyncError`；登入頁延後預熱 Phaser 不再搶首屏 11.14 MB 頻寬；`clampTownLabels()` 改兩階段批次讀寫；3 處 `setInterval` 補 `document.hidden` 背景節流。
  - **驗證**：新增 `tests/unit/v411-safety-audit-fixes.test.mjs`（26 項）與 `tests/unit/v411-perf-and-rpg-fixes.test.mjs`（4 項），同步更新 `tests/unit/sandbox-v220.test.mjs`；雙簽章（`1226-1553` / `code-18983419fb83`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（37 支、288/288、`FORBIDDEN_HITS=0`）**；真 Chrome 實機複測 `.scratch/v41-verify/run-v411-safety-live.mjs` 4/4 全過（`phaserRequestsOnLogin=0`、雙分頁唯讀條與 `stale_tab_reload` 保護新增金幣重整完好、沙盒擋正式討伐白話中文提示、殿堂扣血開選王面板 `1749→1749` 不回滿，`0 pageerror`／`0 console.error`／`0 HTTP>=400`）。**未覆蓋**：實體手機、跨夜掛機。

- **v4.1 發版前工具收官：修復 4 支過時維護腳本、強化 push 守門與對齊 README／update-wiki（1226-1404 · Gemini，基準 46c235fe3）**
  - `scripts/audit-exchange-coverage.mjs` 改讀 `core/wiki-codex.js`＋`core/codex-service.js`（實跑 5/5 兌換結構全數命中）；`scripts/profile-offline.mjs` 補 `.scratch/classic-hud-verify` Playwright 與系統 Chrome 自動回退（實跑驗證通過）；`scripts/build-load-bar.mjs` 寫回目標改指 `core/codex-service.js`；`.claude/hooks/prepush-guard.mjs` 強化偵測完整路徑 `git.exe push` 與 `git -C ... push`（5/5 攔截放行實測通過）。
  - 更新 `README.md`（對齊本專案 `blue5700ti.github.io/idle-lineage-hd2d-mod/` 與 v4.1 雙模式介紹）與 `.claude/skills/update-wiki/SKILL.md`（脫鉤舊上游 clone 改為本 repo 流程）。
  - **`node scripts/verify-all.mjs --release` 8/8 全綠（35 支、258/258、`FORBIDDEN_HITS=0`）**，已達發版就緒狀態，待使用者明確核准後執行 `git push`。

- **v4.1 V2：2D 討伐殿堂滿編 7 傭兵團戰 × 天堂原味主動技 × 原版多表／卡片掉寶完整收官（1226-1404 · Gemini × Claude Opus 5.6，基準 f21e99b9a）**
  - **原版 7 傭兵＋12 同行滿編團戰（`rpg/rpg-combat.js`、`rpg/rpg-scene.js`、`rpg/rpg-boss-hall.js`）**：對齊原版 `js/06-status-allies.js` `allyActiveCap()`（非王族 3、王族 `3 + floor(魅力/15)` 封頂 **7 名傭兵**，外加寵物 ≤2、召喚獸 ≤3，總同行上限升至 **12 名**）；引擎實作雙層扇形站位（近戰內弧／遠法外弧，並修正舊跟隨角度 180° 偏差）；英雄難度導入同行血池縮放 `computeHeroicPartyHpMult`（0 傭 `×1.00`～7 傭 `×2.54`，選王介面公開顯示，原版真身與體驗版血量維持不動），且 3 傭以上同伴吃英雄紅圈係數升為 `0.78`；新增 **`[V]` 隊伍散開躲紅圈**（3.5s 撤出紅圈半徑＋1.8 格、4.5s 冷卻、再按提前歸位）。
  - **天堂經典主動技與相消術（`rpg/rpg-combat.js`、`rpg/rpg-scene.js`、`rpg/rpg-save-bridge.js`）**：新增 **`[Q]` 瞬間移動卷軸**（3.6 格最遠可走格、無無敵幀、4s 冷卻、紅圈瞬出等圈落再追防回頭吃圈、正式模式實扣背包 `scroll_teleport`）；不再進場寫死聖結界減傷，改為 **`[E]` 職業限時主動護盾**（`聖結界` 8s 減傷 35%、`反擊屏障` 6s 減傷＋反打、`絕對屏障` 5s 無傷禁攻可提前解除）；英雄黑長者／巴風特／死騎 ≤60% HP 新增可斷招紫圈 **【集體相消術】**（未斷驅散加速／光環／非絕對屏障護盾並印出「你全身上下感到涼意。」）。
  - **多表掉寶、卡片、`_lootMobInfo` 與寫入防呆（`js/01-drops-config.js`、`rpg/rpg-combat.js`、`rpg/rpg-save-bridge.js`、`rpg/rpg-boss-hall.js`）**：`buildLootTable` 合併 `MOB_DROPS`＋`DARK_WEAPON_DROPS`＋`DARK_CRYSTAL_DROPS`＋`DRAGON_DROPS`＋`MEM_DROPS`（補回巴風特破壞盔甲／驚悚死神／恐慌、死騎暗影之牙／破壞盔甲、克特岩漿之箭）；`js/01-drops-config.js` 公開 `window._setLootMobInfo` 讓 2D 殿堂真正寫入原版頂層 `_lootMobInfo`（解鎖遠古金卡上下文）並修復 `rpg-save-bridge.js` 讀不到頂層 `DB`；正式擊殺同步呼叫原版 `rollCardDrops` 擲卡片；焦點大寶「已持有」同步查 `loadWarehouse().items` 與已學技能 `sk_*`；寫入權失鎖（`!commitRes.ok`）時不誤記冷卻與保底。
  - **驗證**：新增 `tests/unit/v410-v2-squad-skills.test.mjs`（17 項），雙簽章（`1226-1404` / `code-905ff44a8841`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（35 支、258/258、`FORBIDDEN_HITS=0`）**；真 Chrome 載入真實 `SIG1` 存檔帶 6 傭團戰實機親眼驗收（`1280×800`＋`390×844` 觸控，`0 pageerror` / `0 console.error` / `0 HTTP>=400`）：英雄巴風特 `HP 69,600（同行 ×2.32）`、真身 `HP 22,000` 不動、`[E]` 聖結界 7.8s、`[Q]` 瞬移 3.6 格實扣 1 張卷軸、`[V]` 全隊散開躲圈、57.0s `S 精湛討伐` 一次噴 10 件寫回存檔含 `✦ 傳說出貨！魔法書(迷魅術)、黑暗精靈水晶(破壞盔甲)`，手機 `390×844` 三顆戰術膠囊零溢位。**未覆蓋**：實體手機、魅力 60+ 滿 7 傭視覺實拍（引擎與單元測試已覆蓋 7 傭＋12 同行；實機存檔魅力 45 依原版 `allyActiveCap()` 上場 6 傭）。

- **v4.1 2D 討伐殿堂：戰鬥爽感 × 完整掉寶引擎 V1 ＋ 全路徑實機深度驗收修補（1226-1334 · Gemini × Claude Opus 5.6，基準 2b45f56b8）**
  - **戰鬥操作張力與手感升級（`rpg/rpg-combat.js`、`rpg/rpg-boss-hall.js`、`rpg/rpg-scene.js`）**：走位不再取消鎖定、自動戰鬥下走位僅暫停 0.55 秒；職業大招改吃攻速換算約 1.6 秒真實揮擊＋真爆擊／屬性／多段擊（龍騎屠宰者真 3 段擊）、法師玩家法術改吃魔攻／魔爆／魔防、近戰大招受克特架勢反彈；全五王共用詠唱限時斷招→ 3 秒全隊 `1.5×` 破綻窗（補齊妖精 6 號／法師 3 號／黑妖 6 號斷招）；紅圈改讀 DB 真實招式傷害＋DR 全額扣減，英雄難度附加 16% 最大生命保底與 8 秒「藥水霜化」（補血減半），2D 藥水冷卻調回 `1.0s` 對齊放置端；英雄五王血池重調（黑長者 22,000／長老 18,000／巴風特 30,000／克特 30,000／死騎 45,000；原版真身血量維持不動）。
  - **完整掉寶與拼寶回饋（`rpg/rpg-combat.js`、`rpg/rpg-boss-hall.js`、`rpg/rpg-save-bridge.js`、`rpg/rpg-scene.js`）**：拔除舊版 `MOB_DROPS.slice(0, 6)` 截斷，全面開放全表 22–40 項（含死騎套裝／烈炎之劍／反擊屏障、巴風特魔杖／盔甲、克特套裝／克特之劍、黑長者魔力球）；依原版計存活傭兵倍率（不含寵／召，最高 ×8）、頭目 1% 萬能藥、頭目裝備 10% 祝福並透傳原版 `gainItem` 第 8 參數 `blessRate`（寫入正確欄位 `bless` 且不重複擲骰）、修正 `checkLvUp()` 升級呼叫；英雄難度實裝雙重掉寶＋手操評級加權（`SSS 1.75× / S 1.35× / A·B 1.0×`）＋每王獨立 10 場非酋大寶保底（僅計遺物／傳說或 ≤1% 武防飾品／技能書，排除材料與普通裝祝福）＋台北每日遞增急襲門票（30k→60k→120k→240k）。
  - **演出與獨立審查／實機驗收修復**：選王介面新增焦點大寶池（含已持有標記）、保底條並壓緊一屏免捲動（嵌入式 `1280×800` 與手機 `390×844` 均 0 溢位完整顯示開戰牌匾）；實戰 HUD 新增金色破綻倒數條與冰藍藥水霜化警示條、王倒地噴泉式多道分級光柱與戰報評級／傳說出貨橫幅；修復 2 項審查 P0（大寶與保底池排除材料／普通裝祝福、`enterBossHall` 先過冷卻與門票檢查並加鎖防陣亡重試免費復活）及 2 項實機抓出 Bug（`js/11-world-map.js` 於 `MOD_RPG.isOpen()` 攔截放置端 `Tab` 快捷鍵防誤彈背包蓋住戰報、`rpg/rpg-scene.js` 行動斷點 `.rpg-hall-diffs` 改 3 欄自適應＋`overflow-x: hidden` 根治手機 `390px` 選王左偏裁切）。
  - **驗證**：新增 `tests/unit/v410-boss-combat-loot.test.mjs`，雙簽章（`1226-1334` / `code-233653d43fb9`）與 **`node scripts/verify-all.mjs --release` 8/8 全綠（34 支、241/241、`FORBIDDEN_HITS=0`）**；真 Chrome 載入真實 `SIG1` 存檔完成 6 路徑深度實機驗收（`1280×800` 與 `390×844` 觸控，`0 pageerror` / `0 console.error` / `0 HTTP>=400`）：走位保留鎖定＋不關自動戰鬥、`Tab` 不開背包、英雄黑長者正式擊殺（`S 精湛討伐` 與第 10 場保底 `SSS 完美制霸` 觸發 `✦ 傳說出貨！長老項鍊 [保底]`）寫回 `player.inv`／EXP／金幣／冷卻／保底歸零並經 `page.reload()` 持久化確認、急襲 `10,000 → 20,000` 金真實扣款遞增、自然陣亡按「再戰一場」被冷卻閘門擋下絕不復活、手機選王 `bodyOverflowX: 0`。**未覆蓋**：實體手機實機觸控。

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

## 下一步候選（v5.0+ 路線圖）

- **立即待決定**：是否同意將本地累積的 **三彈大改版**（`v4.11.0` 一鍵裝備方案 → `v4.12.0` 全 8 職終極奧義＋小隊合擊連攜破部位 → `v5.0.0`《傲慢之塔：攀塔遠征》7 大高層首領至 100F 鐮刀死神）一併推送上線（同步 `mod/v4-unified`＋`mod/private-mod`＋打 `v5.0.0` 標籤）？
- **後續內容方向**：2D 實戰即時 DPS 側邊計量條、或由 Codex / Claude 針對 `v4.11.0–v5.0.0` 執行一輪三彈獨立紅隊審查。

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
