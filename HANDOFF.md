# 交接筆記（Claude Code ⇄ Gemini 共用）

> **開工先讀這份；收工前更新它，跟該次改動一起 commit。**
> 只寫「下一位接手的人非知道不可」的事：做到哪、使用者做過的決定、下一步。
> 細節放 commit 訊息與 docs/，這裡只留指標。舊的「最近完成」超過 10 條就刪最舊的（git log 查得到）。

## 目前狀態（2026-12-26 · Gemini × Claude Opus 5.6）

- 開發分支 **`v4-unified`**。遠端 `mod/v4-unified` 在 `54aee7af9`；之後的 commit 都只在本機，沒有使用者明確同意不可 push。
- **提醒**：GitHub Pages 目前從 **`private-mod`** 分支發布（線上仍為舊版 `1209-0208`），未來若要將 v4.0 上線需同步考慮發布分支設定。
- 版本 **`1226-1404`**，`CODE_VERSION: code-905ff44a8841`。**`node scripts/verify-all.mjs --release` 8/8 全數通過**（35 支單元測試 **258/258**、`FORBIDDEN_HITS=0`、含第 8 關真瀏覽器冒煙測試全外掛 hooks OK）。SW 不使用 `skipWaiting`，先關閉所有舊的 `127.0.0.1:8766` 分頁，再開新分頁按 `Ctrl+F5`。
- **push／發版前跑 `node scripts/verify-all.mjs --release`**（多一關真瀏覽器冒煙測試）。

## 最近完成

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

- **v4.0 發版收官：放置端 15 種變身原廠 8 向跨步＋橫幅彈窗裁切修復＋長時壓測（1226-1122 · Gemini × Claude Opus 5.6，基準 d3d637e87）**
  - **放置端 8 向跨步全面擴充（`ui/l1-field-walk.js`、`styles/l1-field-stage.css`）**：從 2 種死騎擴充至全部 **15 種**已有原廠 `.spr` 圖集之變身（`死亡騎士`、`烈焰的死亡騎士`、`真死亡騎士 冥皇丹特斯`、`巴風特`、`思克巴`、`黑騎士`、`黑長者`、`長老`、`克特`、`石頭高崙`、`骷髏弓箭手`、`骷髏斧手`、`骷髏槍兵`、`史巴托`、`人形殭屍` 6 幀），改採 `pack` 層級快取去重（冷啟動 0 請求）、離線逐一疊合校準各變身獨立 `footY`/`cxOff`、主角金圈跟隨 `--m5-foot-y`/`--m5-foot-x`、失敗 15s 冷卻重試與無幀防隱形守衛。純顯示層，零干擾數值／亂數／存檔。
  - **非官方橫幅 × 2D 討伐殿堂補測與修復（`rpg/rpg-scene.js`、`mod/mod-bootstrap.js`）**：補測桌機登入直進／桌機嵌入／手機 390×844 有 92px 兩行真橫幅情境；抓出手機選王彈窗因 `max-height: 90vh` 頂端被橫幅吃 4px、底部按鈕截半及魔改總控台 `88vh` 矮螢幕溢出，均改為相對外層容器之 `max-height: calc(100% - 8px)` 與 `box-sizing: border-box` 並複驗 10 視口×30 組全過。
  - **獨立審查＋長時掛機壓測＋冒煙相容**：Claude Opus 5.6 獨立變異測試強化 `tests/unit/v400-m5-field.test.mjs` 並完成單人 33s＋七人滿編 3 輪 100s 真瀏覽器長時掛機壓測（DOM 9547→9504、Heap 78.9→69.9 MB、回城後特效層與畫布 0/0 歸零、0 `pageerror`）；`scripts/smoke-hooks.mjs` 新增系統 Chrome 自動回退，`verify-all.mjs --release` **8/8 全綠（222/222）**。實戰親眼驗收巴風特／黑騎士／克特／黑長者 8 向跨步與腳底金圈對位（未覆蓋：實體手機、數小時跨夜掛機）。

- **v3 過時 CI、Skills 與 `docs/` 對齊 v4.0 清理（1226 · Claude Opus 5.6，基準 d3d637e87）**
  - 安全停用 `.github/workflows/sync-upstream.yml`（保留手動觸發與檔案、權限清空、執行即印停用原因早退，不再呼叫已封存腳本或誤開 Issue）。
  - 更新 `.claude/skills/{prepush,release,sync-upstream}/SKILL.md`（修正為 `C:\lineage-hd2d`、PowerShell 語法、遠端 `mod`、`verify-all --release` 與正確壓章順序）及 11 份 `docs/*.md`（含 `plugins.md` 76 支舊檔新位置核對表與 `v4-architecture-plan.md` M0–M5.5 實況對帳）。

- **戰鬥動態景深修復（1226-1030 · Claude Code，基準 f32a02728）**
  - `attack()` 設的 `zIndex` 每 125ms 被 `js/09` 站位更新蓋回，層級來回閃跳。改由 `js/09` 單一寫入，數值向 `L1_FIELD_STAGE.depth(el, 站位高度)` 取（依動畫當下腳底位置推算）。**其他地方不要再寫角色的 `zIndex`**。純顯示層，未動數值與亂數。
  - 真實存檔七人隊伍、說話之島港口 10 秒新舊對照：層級跳動 141 → 2 次，前後遮擋錯誤 84/2033 → 0/1973。

- **橫幅讓位修復與冒煙測試復活（1226-0249 · Claude Code，基準 54aee7af9）**
  - 線上版（非官方網域）頂端會有「非官方轉載」橫幅，M3.2 移除 `afk-banner.js` 後沒有人再設 `--orig-bar-h`，畫面頂端被蓋住；`127.0.0.1` 沒有橫幅所以一直沒發現。量測改放 `afk-toggles.js` 檔尾（腳本數維持 75 支上限），規則在 `styles/banner-offset.css`，桌機殼的 fixed 元素在 `client-shell.css`／`windows.css` 原地讀變數。
  - 開關面板移除已無作用的「隱藏非官方版本橫幅」；「怪物名稱顯示」開關接回原生設定。
  - `smoke-hooks.mjs` 移除 6 支退役外掛、改用假網域驗真橫幅、新增桌機殼讓位檢查，可直接從根目錄執行。
  - 實測（真實存檔）：桌機 1280×800 與 iPhone 13 的首頁／城鎮／野外、iPad 直拿的首頁／城鎮，頂端無控制項被蓋。未測：實體手機、有橫幅時的 2D 討伐殿堂。

- **v4.0 M5.5-C 說話之島港口實測精修：`boss-zoom` 體型退距與 2:1 貼身三角包圍圈（1225-1846 · Antigravity，基準 4ec33abc4）**
  - **錄影診斷（`.scratch/m55-verify/talking-port-real.webm`）**：抓出打 `boss-zoom` 頭目（克特）時 `radius` 上限 22px 疊加 `arc[0][0]=58` 讓主角往左倒退 `-37px`（距克特 `89px` 隔空揮刀），且主角與騎士幾乎重疊在 `35%` 豎線上。
  - **修復（`ui/l1-field-stage.js`，純顯示層零改動數值／亂數）**：將 `radius` 收斂為 `Math.min(8, Math.max(0, Math.round((p.size - 36) * 0.25)))`；重調 2:1 貼身包圍圈 `arc = [[36, 4], [18, -22], [14, 24], [-28, -20], [-26, 22], [-4, -30], [-4, 32], [-38, 2]]`（`lane 0–2` 全在左側確保 3 向變身正向揮刀）；於 `attack()` 補上動態景深 `zIndex`（安全範圍 `8..28`，附 `el.style` 守衛）。
  - **驗證**：`tests/unit/v400-m55-audit-fixes.test.mjs` 新增 `boss-zoom` 刀距與 `lane 0..2` 分離間距斷言，雙簽章與 `node scripts/verify-all.mjs` 7/7 通過（33 支、**221/221**、`FORBIDDEN_HITS=0`、`code-c47f16c15c08`）；重錄 `.scratch/m55-verify/talking-port-v2.webm`（`pageErrors=[]`、`consoleErrors=[]`、`httpFails=[]`）：主角對克特距離由 `89px`（倒退 `-37px`）精修至 `medianDx=43px`（範圍 `[43, 59]`），主角與騎士間距 `medianPToKnight=36px`（範圍 `[35, 77]`），`pZ=15–17 > kZ=11–13`，4 FPS 高解析逐幀親眼確認三人呈立體三角貼身圍毆、清晰分離零重疊。

- **v4.0 M5.5-B 野外戰鬥手感深度修復：微補跑不清場瞬移＋高攻速續接不降速＋2:1 貼身包圍＋主動接敵＋移除 `M54-HANDOFF.md`（1225-1833 · Antigravity，基準 1188812dd）**
  - **5 大實機錄影診斷根因與修復（純顯示層，零改動數值／攻速／掉落／亂數／SIG1）**：
    1. `js/03-combat-core.js`：`_vfxClearAll()` 改為僅於背景或長補跑（`_hidden || owed >= 10`，`>=1s`）清場，根治前景微掉幀每 ~1s 把近戰全體瞬移回左側起點與蒸發傷害數字。
    2. `ui/l1-field-stage.js`：重寫高攻速同目標續接（嚴格沿用剩餘抵達時間 `last.contact.approach - lastT`、消除阿基里斯效應）；長距跑速調俐落（`150–280ms`）；重調 2:1 斜角貼身包圍橢圓 `arc`（主角拉開至 `58, 4` 不疊羅漢，隊友上下／側翼貼身包夾不揮空氣）；原地連砍 `lunge = 0` 去抽搐；`approaching()` 提前 `35ms` 交棒揮刀幀；新增純視覺 `engage(entries)`。
    3. `ui/l1-field-walk.js`：同步調整 8 向死騎步頻為前進 `64ms`／回程 `82ms`、提前 `35ms` 交棒攻擊精靈。
    4. `js/09-vfx-render.js`：8fps ticker 新增 `_fieldStageEngage()` 主動補接敵（不重置已在追蹤同目標之動畫）。
    5. 依使用者指示移除根目錄未追蹤之歷史交接檔 `M54-HANDOFF.md`。
  - **驗證**：新增 `M5.5-B` 單元測試，雙簽章與 `node scripts/verify-all.mjs` 7/7 通過（33 支、**221/221**、`FORBIDDEN_HITS=0`、`code-e1146617baae`）；重錄滿編 7 人實戰影片 `.scratch/m55-verify/v4-real-combat-v2.webm`（`pageErrors=[]`、`consoleErrors=[]`、`httpFails=[]`、戰鬥期間 `inCombatClears=[]` **0 次誤清場**、古魯丁地監 5F 打死亡騎士 `medianDist=71px`、`p90Dist=72px`、`farOver220Count=0`），以 `4 FPS` 高解析逐幀親眼驗收象牙塔 6F、古魯丁地監 5F 與奇岩安全區均流暢自然、零瞬移零殘留。

- **補寫 `PROJECT_STATUS.md` 準備 v4.0 發版（1225 · Antigravity，基準 1a6774d8b）**
  - 補齊 `v3.0-classic-hud`、`SPR-02`（長老／克特）、`v3.0-ui`（`v3.0-stable`）與 `v4.0 M0`～`M5.5 + 方案 A` 完整里程碑、原生分層架構／資源盤點（`core/` 8、`ui/` 7、`data/` 2、`styles/` 7、`audio/` 1、`rpg/arenas/` 43 張、5 組圖集）、發版前檢查清單與未實機覆蓋項，並將底部啟動步驟更新為 `v4-unified` 現行 `127.0.0.1:8766` 說明。未修改任何程式碼與簽章檔，亦未動根目錄未追蹤檔 `M54-HANDOFF.md`。

- **v4.0 M5.5-A 野外近戰常駐前線＋自然步行換怪＋全職業前進邁步（1225-1732 · Antigravity，基準 c28fcb5f5）**
  - 純顯示層調校（零改動戰鬥公式、攻速、掉落、亂數與存檔）：`ui/l1-field-stage.js` 將前排近戰初始站位微前移、前進／回程改 `linear` 均速步行（長距 `120–460ms`、原地貼怪續砍 `18ms`、揮刀前傾減半）、打完常駐前線 **2.4 秒**消除溜溜球往返，並新增 `approaching(el)`；`ui/l1-field-walk.js` 將 8 向死騎步頻調沉穩至 `88ms`／`96ms` 並加位移門檻；`js/09-vfx-render.js` 讓玩家與全職業隊員前進換怪亦播放 `walk` 幀。
  - 驗證：新增 `M5.5-A` 單元測試，雙簽章與 `node scripts/verify-all.mjs` 7/7 通過（33 支、**220/220**、`FORBIDDEN_HITS=0`、`code-cfa236aa17d7`）；重錄滿編 7 人實戰影片 `.scratch/m55-verify/v4-real-combat.webm`（`11.25 MB`、`27.7s`、`pageErrors=0`、`consoleErrors=0`、`httpFails=0`），以 `4 FPS` 高解析逐幀確認古魯丁地監 5F 與象牙塔 6F 均穩守前線圍毆、羽箭／掉寶清晰、回城瞬間清場零殘留。

- **v4.0 M5.5 發版前健檢收官修復（7 項 P0 + 核心 P1）（1225-1609 · Antigravity，基準 7cbe646bc）**
  - **存檔安全與沙盒隔離**：`js/13-shop-save.js` `_flushSaveNow()` 新增 `window.__l1SuppressCloseFlush` 抑制還原後重整蓋回舊角；`mod/mod-sandbox-rules.js` 補攔截 `Storage.prototype.clear`（僅清 `mod_sandbox_v1__*`）；`core/save-engine.js`（`afk-fullsave` 排除沙盒鍵與硬擋、`afk-reissueid` 沙盒硬擋＋警告精簡、`afk-storage` 匯出 `AFK_STORAGE.openModal`＋白話化文案）與 `mod/mod-snapshots.js`（寫入失敗回傳 `write_failed`、沙盒封鎖刪除與解鎖）；`mod/mod-bootstrap.js`／`mod/mod-shell-integrate.js` 同步停用沙盒刪除鈕；`core/offline-engine.js` 改包 `_lsGet`/`_lsSet` 不再二次覆寫 `Storage.prototype`；`scripts/afk-plugin-block.html` 補掛 3 支 `ui/l1-field-*.js`。
  - **SW 底圖保命與效能節流**：`rpg/rpg-scene.js` `getKeepUrls()` 納入全 23 張城鎮＋全 16 張野外大底圖（共 129 URL 去重）；`sw.js` `reconcileCode()` 補齊 `rpg/ui/` 與字型版本淘汰；統一 `styles/tokens.css`（`cubic11v1500`）與 `styles/windows.css`（`l1hd3`）；`ui/l1-dock.js` 止血城鎮 260ms 重複重排（`document.hidden` 守衛、進/換城才重算、狀態實變才排 `scheduleTownCoverLayout`、CSS 變數快取、`ambientObserver.disconnect()`、resize rAF 節流、戰情儀表板按分頁計算與 `data-open-sub="analytics"`）；`ui/l1-field-stage.js` 省電略過與 UID/寬度未變略過 `getBoundingClientRect()` 並取消 `pendingAlign`；`index.html` 登入頁 rAF 休眠與省電停預載；`js/11-world-map.js` 城鎮 NPC 8fps 守 `document.hidden`／RPG／省電。
  - **手機讓位、浮窗層級與 UX**：`ui/mobile-compact.js` 內建完整 `MODAL_HOSTS`/`MODAL_BOXES`（移除失效 `AFK_BANNER` 假選擇器）並讓手機 `#map-lock-hint` 壓回兩排；`ui/l1-window-manager.js` 將 `#town-interaction-container` 統一掛 `document.body`（`z-index: 40`）＋統一由上而下 `Escape` 關閉鏈＋切離桌機清孤兒 `suspendedBy`＋正規化無效 `subTab`；`js/25-clan-system.js` 固定宣戰面板層級並新增 `clanSuspendJournalForNpc()`（非王族開 `Alt+J` 點血盟 NPC 同步暫收）；`js/11-world-map.js` `startSiege()` 開戰前先 `clanSiegeEndSession(false)`、`returnToCharacterSelect()` 補關宣戰／NPC／倉庫／未開放清單；`styles/client-shell.css` 手機 `#map-lock-pop` 升至 `z-index: 9650` 且扣 `--orig-bar-h`/`--m-nav-h` 並接 `AFK_UI.openLayer`；`styles/classic-theme.css` 平板 `#map-lock-hint` 併排；`styles/login-shrine.css` `#main-menu:not(.hidden)`；`core/game-settings.js` 第 7 項修正為 `modalguard`/`sellconfirm`、第 14 項接線 `AFK_STORAGE.openModal`、白話文案與中文化提示。
  - **驗證**：新增 `tests/unit/v400-m55-audit-fixes.test.mjs`，雙簽章與 `node scripts/verify-all.mjs` 7/7 通過（33 支、219/219、`FORBIDDEN_HITS=0`、`code-cd55f65bdd91`）。實機 Playwright（`2200×1940`、`390×844`、`820×1180`）：`pageErrors=[]`、`httpFails=[]`、`keepUrls`（23 城鎮＋16 野外＋4 殿堂＋1 字型）、`townIdle2s.styleMutations=0`、`npcTopAndEsc`（`BODY`、`zIndex=40`、`topMostHit=true`）、`warehouseEsc`、`settingsAndDash`、`returnToCharSelect` 全關、`sandboxClear`、`mobile390`（`btnWidth=113`、`alignedWithSelect=true`、`popZ=9650`、`popBottom=594 < navTop=802`、`hasRealModalHosts=true`）、`tablet820`（`alignedWithSelect=true`、`mutualExclusive=true`）。**未覆蓋**：實體手機、整夜掛機。

- **工具與規範維護：`load-testsave` 原生 `LZ1:` 壓縮＋雙軌 E2E 手冊與規則（1225 · Antigravity）**
  - `scripts/load-testsave.mjs` 的 `slotSaveToKeys`／`injectKeys` 原生採用遊戲 `LZ1:`（`LZString.compressToUTF16`）壓縮，新增 `strict` 失敗拋錯與預設警告（不再靜默吞掉 `QuotaExceededError`）；實機 Playwright 7 槽真實存檔（`fable5_save_1..7`）全數寫入成功且 `localStorage` 總量僅 **547,061 字元**（原未壓縮會爆 5 MB 掉第 7 槽黑妖），`_lzGet`／`_saveUnwrap` 7/7 零錯誤。
  - `.agents/skills/mod-real-e2e-verify/` 更新為雙軌 E2E（純 UI 子代理 × 本機 Playwright `references/playwright-real-save.md`）；`GEMINI.md` 增補 1 條 `L1_STAGE_IDLE` 輪詢 Diff 守衛與跨場景置頂視窗掛載護欄。`node scripts/verify-all.mjs` 7/7（215/215、`FORBIDDEN_HITS=0`）通過。

- **v4.0 M5.4 宣戰視窗置頂、資格即時同步、跨城收合倉庫、未開放原因與 NPC 指向光圈（1225-1425 · Antigravity，基準 3b75327b2）**
  - P0-1：`ui/l1-window-manager.js` 新增 `suspend`／`resume`／`release` 與 `getTopZ`，`js/25-clan-system.js` 的 `clanOpenSiegePanel` 暫收血盟視窗（不出現在收納列）並將宣戰面板置頂、野外亦可開啟；關閉或宣戰切圖還原開啟狀態與焦點，改開其他 NPC 轉成一般縮小。
  - P0-2 & P1-4：`js/11-world-map.js` 新增 `syncMapSelectAvailability`、`mapAccessOnAffinity`（`js/05-kill-progression.js` 友好度跨門檻立即放行並通知一次，不重建選單也不觸發傳送）與每秒狀態比對；新增 `mapLockReasons` 搭配 `#map-lock-hint`（`🔒 N` 按鈕與 `#map-lock-pop` 彈窗，僅於內容變化時寫入 DOM），`index.html`、`styles/client-shell.css` 與 `styles/classic-theme.css` 同步支援滑鼠／鍵盤／觸控與打包版 `title`。
  - P1-3 & P2：`changeMap` 城鎮分支僅於成功換到另一座安全區時收合倉庫（同城換 NPC 或失敗保留）；`styles/client-shell.css` 新增純 CSS 腳底選取光圈（`pointer-events: none`）與名稱高亮，取消 hover `scale` 位移。未改 `TOWN_GROUND`、`alignTownFeet`、`l1-dock`、攻速、掉落或解鎖門檻。
  - 驗收與未覆蓋：隔離 Chrome 載入真實 SIG1 存檔於 `2200×1940`／`1280×800`／`390×844` 實測全過（`pageErrors=0`、`httpFails=0`），包含三城（肯特／風木／海音）依序攻城獲勝且一次只持有一城、法師魔族神殿真實累積友好度 `48 → 1008`（跨 1000 當下放行且僅通知 1 則、直入炎魔謁見所 5/5 NPC 通過）、銀騎士村與奇岩存取 17 金幣與 `+6 匕首`、同條件 19 城回歸 `1280×800` 0 差異及 `2200×1940` 18/19 城 0 差異。另已完成四項補測（`8795` 隔離埠）：(1) 證實未壓縮寫入第 7 格觸發 `QuotaExceededError`（`4,824,615` 字元），改 `_lzSet` 後 7/7 槽全載入、王族滿編 6 名隊友、黑暗妖精實測沉默洞穴 9 NPC 與光圈零位移；(2) 非王族（黑暗妖精）點歐瑞 `npc_tros` 正常開啟宣戰且未暫收 `Alt+J`（註：若玩家同時自行開著 `Alt+J` 再點地圖 NPC，`Alt+J` 仍會疊在浮窗上方，屬既有非 session 行為）；(3) 暈眩與零注入受僱隊員雙路徑經真實 UI 觸發擋傳皆保留倉庫；(4) 燃柳村 0 名收購者連進 3 次皆 `-726px`／`1039.09`，1／2 名收購者皆 `-535px`／`1230.09`（精準差 `+191px`、相對距離恆為 `72.96, 388.95`），證實來自既有 `chooseTownLayoutAvoiding()`。剩餘未覆蓋：實體手機、整夜掛機、未逐城重跑 23 位商人公會、無龍騎士存檔／稀有材料兌換。詳見 `.scratch/m54-verify/M54-report.html`。

## 使用者的決定（不要推翻，除非使用者重新提）

- **v4.1 討伐殿堂設計原則（2026-12-26 拍板）**：保留原版真身血量不動、拒絕「戰力自適應血池／魂系無敵翻滾／強制減傷護盾／純百分比紅圈」；以天堂原味「大招吃真實攻速揮擊＋全王蓄力斷招 3 秒 `1.5×` 破綻＋DB 紅圈傷害與藥水霜化＋完整全表掉寶／英雄雙骰／10 場大寶保底」拉滿打王與拼掉寶爽感。
- **v4.0 一體化重組總方針（2026-12-09 核准）**：正式脫鉤上游鏡像，維持零建置純靜態原生架構與 100% 繼承 `SIG1` 正式存檔；採全螢幕經典 PC《天堂》客戶端風格（桌機為主、手機直式維持精簡收菜相容）、可拖曳多視窗、雙模式共用主舞台與底部雙龍 HUD、全數保留原版子系統、76 支 `afk-*` 外掛逐步瘦身並收斂為 14 項直覺設定，採 M0–M5 六階段漸進落地（詳見 `docs/v4-architecture-plan.md`）。

- **逃生門原則保留（2026-12-11 拍板）**：M3 把外掛開關收成 14 項設定時，玩家平常只看到那 14 項，但**每支外掛的單獨開關不刪**，收進預設摺疊的「進階：個別外掛開關」，某個模組壞掉時仍能單獨關掉。`v4` 殼自己的逃生門是外掛開關「全螢幕客戶端版面」（`v4shell`），之後併進設定時也要留著、且不可依賴任何可被關掉的東西。

- 全遊戲 23/23 座安全區（15 城鎮村莊＋3 大攻城城堡＋5 大高階地城／樞紐安全區）皆已完成功能地景 HD-2D 大底圖與真實精靈對位。
- 克特盾擊要「真的暈眩」，不是擊退。
- 原版真身難度：克特實際 HP 30000（執行期 DB 值，非 `js/00-data.js` 的 4500），實測介於巴風特與死騎之間，**不調**。
- `PROJECT_STATUS.md` 留到發版時才寫；`MOD_PLAN.md` 做完一項就標。
- 一個功能一個 commit；**push 一定要使用者親口同意**。

## 下一步候選（v4.0 路線圖）

- **待使用者決定是否正式發版**：目前 `v4-unified` 已通過 `verify-all.mjs --release` 8/8 全檢（含真瀏覽器冒煙），可經使用者同意後推送 `v4-unified`／更新 GitHub Pages 發布分支（`private-mod`）並打 `v4.0` 標籤。
- **v4.1 V2 已全數收官**；後續新玩法候選：第 6 位終局 BOSS「吉爾塔斯」（血壁空間隨機反射近戰／遠程／魔法）、五王連戰試煉（Boss Rush）或 `MOD-10` 原創高階練功區。
- **次優先工具維護（本次清查發現，不影響遊戲執行）**：`scripts/audit-exchange-coverage.mjs`（仍讀 `afk-dex.js`）、`scripts/profile-offline.mjs`（未相容 `.scratch/classic-hud-verify` Playwright）、`scripts/build-load-bar.mjs`（輸出目標仍指 `afk-loadslots.js`）、`.claude/skills/update-wiki/SKILL.md` 及 `prepush-guard.mjs` 對完整路徑 `git.exe push` 偵測缺口。
- **v4.1+ 新玩法候選**：討伐殿堂新增經典第 6 王、五王連戰試煉（Boss Rush）或 `MOD-10` 原創高階練功區與原創 BOSS。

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
