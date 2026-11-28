# 放置天堂（加掛版）v0.1 原始碼體檢與架構報告（ARCHITECTURE.md）

- **體檢對象**：`https://github.com/pp771007/idle-lineage-class`
- **鎖定基準 Commit**：`5dda7e9d193d745e5a5e4dd29c6eacc224a05517`
- **版本對應**：加掛版 `app 3.4.10`（`build 1113-1103`）｜鏡像上游 `shines871` commit `fa19358ceedffa0830322ea5534447443bdfbe9a`（`GAME_VERSION v3.9`）
- **產出目的**：對應 `MOD_PLAN.md`（v2.2）之 **v0.1 依賴盤點、耦合評估、儲存與計時器清單、資產盤點與開工建議**。

---

## 1. 體檢總結：好消息 vs 必防暗礁

### 1.1 四個出乎意料的好消息（比預期更適合改造）
1. **核心戰鬥公式比預期乾淨**：
   - `js/02-stats-recompute.js` 已經主動把純計算 `recomputeStats()` 與 UI 刷新 `calcStats()` 拆開。
   - `js/04-combat-attack.js`（2,654 行）全檔僅 **4 處 DOM 引用**；`js/03-combat-core.js` 的魔法/物理公式（`magicDamageCoef`、`rollHealingSpell`、`getPhysicalDmg`、`playerAttackIntervalTicks`）皆為獨立具名函式。
2. **底層已經有統一儲存抽象與交易框架**：
   - `js/00-data.js` 已內建 `_FS`（檔案儲存抽換介面）、`_lsGet/_lsSet/_lsRemove`、`_lzGet/_lzSet`、**Web Locks + Journal 交易機制**（`_withItemTransactionLock`、`_itemTransaction`、`ITEM_TRANSACTION_JOURNAL_KEY`）以及 **決定論 PRNG**（`_seedHash`、`_seededFloat`、`player.lootSeq`）與 **SIG1 簽章**（`_saveWrap`/`_saveUnwrap`）。
   - `js/13-shop-save.js` 已有跨分頁工作階段登記（`_roleSessionHeartbeat`）與防覆蓋閘門（`_roleSaveAllowed`）。
3. **資產庫極度豐富，經典 8 向精靈早已在專案裡**：
   - 專案內建 **207,000+ 張 PNG 序列幀**、**2,420 張法術特效幀**、**1,772 張圖示**、**502 個音效**、**40 首 BGM**。
   - 玩家職業（含王族 `王子`、`王子2`、`王子F`、`王子d3..d7`）已經有 **完整 8 方向 × 各武器別 × 待機/行走/攻擊/受擊/死亡/施法** 逐幀圖（`156×153 px`）；549 種怪物中有 **87 種具完整 8 方向（`d0..d7` 共畫布含行走與影子）**。
4. **現有自動化檢查腳本齊備**：
   - `scripts/` 內已有 Playwright 冒煙測試（`smoke-hooks.mjs`）、離線效能剖析器（`profile-offline.mjs`）、DOM ID 健檢（`check-dom-ids.mjs`）、存檔 I/O 簽章健檢（`check-save-io.mjs`）與核心補丁驗證器（`apply-core-patches.mjs`）。

### 1.2 五個必須提防的真實暗礁（直接影響 v0.1–v0.4 設計）
1. **Windows 11 NTFS 巨量小檔警告（214,980 個檔案 / 1.8 GB）**：
   - 若直接照 v2.2 7.1 節建立雙 `git worktree`，會在 Windows 上檢出第二份 214,980 個小 PNG（佔用 ~3.6 GB，checkout 與防毒掃描可能卡頓數分鐘）。
   - **建議解法**：在 Win11 上改用單份 `assets/` 搭配 NTFS 目錄連結（`mklink /J`），或用 `git sparse-checkout` 讓 `dev`/`release` 共享唯讀 `assets/`。
2. **背景 Web Worker 心跳與關頁自動存檔會偷跑**：
   - `js/01-drops-config.js:1425` 啟動了 `_bgHeartbeatWorker`（每秒在背景喚醒 `gameLoop()`）；`js/13-shop-save.js:464–467` 綁定了 `visibilitychange` / `beforeunload` / `pagehide` 自動呼叫 `_flushSaveNow()`。
   - 進入 RPG 模式時若只停 `_gameLoopId`，背景切分頁或關頁仍可能被原版邏輯介入，**必須統一由 `ModeController` 攔截這兩處**。
3. **全域變數不在 `window` 上**：
   - `DB`（`js/00-data.js:620`）為頂層 `const`；`player`、`mapState`（`js/01-drops-config.js:1446, 1464`）為頂層 `let`。在瀏覽器全域範圍下它們**不能用 `window.player` / `window.DB` 讀取**（會得到 `undefined` 而靜默失效），必須直接以詞法識別字存取或於橋接層顯式導出。
4. **原生 `localStorage` 寫入點並未 100% 收斂，且 `_lzSet` 採背景 Worker 異步壓縮**：
   - 雖多數存檔走 `_lzSet` / `_lsSet`，全專案仍有十餘處直接寫 `localStorage`（見第 4 節），且 `_lzSet` 在 Web 版會「先寫明文 → 再交由 Web Worker 壓縮後回寫覆蓋」。若 `v0.1` 急著把全專案強改為 IndexedDB 唯一寫入源，改動面會極大且易破壞 74 支 `afk-*.js` 外掛。
5. **目前沒有 `package.json` 且外掛對核心有高度順序依賴**：
   - `index.html` 透過固定順序載入 34 支核心 `js/*.js`（總計 67,318 行）與 74 支 `afk-*.js`（`afk-toggles.js` 最先、`afk-skin.js` 最後），外加 13 組（20 處錨點）核心補丁。另 `CLAUDE.md` 有 `.claude/hooks/core-file-guard.mjs` 保護規則（私人獨立分支決定脫離上游同步時需明確調整此規則）。

---

## 2. 專案結構與體積盤點

### 2.1 程式碼規模
- **核心腳本（`js/`）**：34 個檔案，共 **67,318 行**（其中 `js/29-siege-v2-data.js` 單檔 17,961 行佔最大宗；核心戰鬥/狀態/進度/存檔合計約 2.1 萬行）。
- **外掛層（根目錄 `afk-*.js`）**：**74 支外掛**（含 136 KB 的 `afk-offline.js`、456 KB 的 `afk-wiki.js`、71 KB 的 `afk-training.js`）。
- **樣式（`css/`）**：`css/style.css`（3,407 行）、`css/floating-ui.css`（101 行）、`css/tailwind-built.css`（0 行／佔位或由其他路徑提供，需於本機開頁核對）。
- **工具腳本（`scripts/` + `tools/`）**：15 支 `.mjs`/`.js` 自動化維運與測試腳本；根目錄**無 `package.json`**（Playwright 需另於開發環境安裝或獨立建測試用 `package.json`）。

### 2.2 資產規模（總計 1.8 GB / 214,980 檔）

| 目錄 | 檔案數 | 內容與 RPG 複用價值 |
|---|---:|---|
| `assets/anim/` | 99,892 | **549 種怪物動畫**；其中 **87 種為 8 方向 `d0..d7` 共畫布含 `walk` 與 `_s` 影子**，其餘 462 種含單向 `idle/attack/hurt/death/skill/spawn` |
| `assets/classanim/` | 90,329 | **全職業玩家角色 8 方向動畫**（如 `王子`, `王子2`, `王子F`, `王子d3..d7` 與 `真夏納*`），依武器別拆 `idle/walk/attack/hurt/death/skill`，單幀約 `156×153 px` |
| `assets/morphanim/` | 17,001 | 變身形態多幀動畫 |
| `assets/fx/` | 2,420 | 經典法術特效序列幀（含 4 向/8 向飛行投射物與地面影子，定義於 `js/09-vfx-render.js` 的 `SPELL_FX`） |
| `assets/icons/` | 1,772 | 裝備、道具、技能圖示 |
| `assets/start/` | 1,238 | 登入/開場畫面素材 |
| `assets/npc/` | 1,073 | 城鎮 NPC 立繪與待機幀 |
| `assets/sfx/` | 502 | 攻擊、爆擊、魔法、擊殺、升級等音效 |
| `assets/state-icons/` | 165 | 狀態與 Buff 圖示 |
| `assets/area/` | 162 | 區域 1920×1080 靜態背景圖（不可作為尋路地圖，僅供經典放置與參考配色） |
| `assets/bgm/` | 40 | 地圖與城鎮背景音樂 |
| 其他（`doll`/`morph`/`character`/`ui`/`logo`/`background`） | 168 | 娃娃、頭像與介面裝飾 |

> **關鍵發現（修正 v2.2 預期）**：`v0.2` 經典斜角原型**已經擁有現成可用的 8 向王族精靈與多數怪物動畫**，只需補齊斜角地板 Tile 與障礙物件（先用純程式繪製菱形占位磚，v0.5 再以雲端 AI 生成 HD 地板/建築/精靈）。

---

## 3. 核心模組依賴清冊（Level 1 / Level 2 / Level 3 分級）

依 `MOD_PLAN.md` 2.4 節三層策略，將核心檔案與關鍵函式依 DOM 耦合度分級：

### 3.1 各核心檔 DOM 耦合實測

| 核心檔案 | 總行數 | DOM 引用數 | 職責 | 建議耦合處理層級 |
|---|---:|---:|---|---|
| `js/00-data.js` | 3,931 | 低（集中於交易提示） | `DB` 靜態資料庫、LZString、`_FS`、`_lsSet`/`_lzSet`、`_itemTransaction`、PRNG、SIG1 簽章 | **Level 1（直接重用）** |
| `js/01-drops-config.js` | 2,513 | 中（過濾鈕/日誌） | `player`/`mapState` 狀態定義、掉落表、`startGameTimers`/`stopGameTimers`、背景補跑、`_bgHeartbeatWorker`、`sanitizeState` | **Level 1（資料）+ Level 2（計時器控制）** |
| `js/02-stats-recompute.js` | 1,343 | 35（集中於 `calcStats`/彈窗） | `recomputeStats()`（純重算 `player.d`）、變身速度表、移動倍率、傳送規則 | **Level 1（`recomputeStats` 與純公式函式）** |
| `js/03-combat-core.js` | 3,019 | 29（集中於遊戲迴圈/PVP選單） | `gameLoop()`、`tick()`、`maybeSpawnMobs()`、`getPhysicalDmg()`、`magicDamageCoef()`、`rollHealingSpell()`、`spawnMob()`、各類武器/連擊 proc | **Level 1（傷害/治癒/攻速公式）+ Level 3（RPG 獨立主迴圈）** |
| `js/04-combat-attack.js` | 2,654 | **僅 4 處** | `playerAttack()`、怪物反擊與攻擊判定、受擊反應 | **Level 2（高度可包 Adapter 或提取核心計算）** |
| `js/05-kill-progression.js` | 1,483 | 44 | `killMob(idx)`（經驗、金幣、多表掉落、特殊副本推進、觸發 `renderMobs`/`updateUI`/`saveGame`）、`settleDeadMobs()`、統計審計 | **Level 2（結算口包裝，需解耦 `mapState.mobs[idx]` 5 格假設）** |
| `js/06-status-allies.js` | 4,160 | 16 | 狀態異常（暈眩/冰凍/中毒/出血/束縛）、傭兵系統與帳本 | **Level 2（Phase 1 先支援單人王族，Phase 2 接傭兵）** |
| `js/07-skills-cast.js` | 1,216 | 19 | `manualCast()`、`castSkill()`、`castSkillInner()`、`autoActions()` | **Level 2（技能耗魔/冷卻/效果可重用，目標改由 RPG 傳入）** |
| `js/08-items-equip.js` | 1,572 | 88 | `gainItem()`、`useItem()`、穿脫裝備、負重與詞綴擲骰（`rollAffixesNew`） | **Level 1–2（`gainItem` 已支援 `silent`/`deferUi`，極適合 RPG 結算直呼！）** |
| `js/09-vfx-render.js` | 2,566 | 極高（純 DOM VFX） | 經典戰場精靈動畫 ticker、`SPELL_FX` 設定表、`MOB_ANIM_8DIR` | **Level 3（RPG 改用 Phaser 渲染，僅複用 `SPELL_FX` 與素材路徑規則）** |
| `js/10-ui-tabs.js` ~ `js/21` | ~9,500 | 極高（DOM UI） | 背包、裝備窗、倉庫、圖鑑、商店、製作、世界地圖 | **沿用既有 DOM 面板（RPG 內以彈窗呼出，不重寫）** |
| `js/13-shop-save.js` | 2,229 | 188 | `saveGame()`、`loadGame()`、`exportSave()`、`importSave()`、`_roleSessionHeartbeat`、`_flushSaveNow` | **Level 2（保留為 SIG1 入口，外層加掛 `ModeController` 與快照層）** |

### 3.2 關鍵結構差異（RPG 設計必須面對）
- **原版戰場假設固定 5 格**：`mapState = { current, mobs: [null, null, null, null, null], targetIdx: 0 }`（`js/01-drops-config.js:1464`）。
- **對 `killMob(idx)` 的影響**：原版 `killMob(idx)` 與 `playerAttack()` 直接讀寫 `mapState.mobs[idx]` 並於尾端呼叫 `renderMobs()`、`updateUI()` 及在殺 BOSS 時直接呼叫 `saveGame()`。
- **推薦接線方式（最穩且零魔改原公式）**：
  - RPG 場景內維護獨立的 `rpgEntities`（任意數量怪物、斜角 `(u,v)` 座標、AI 狀態機）。
  - 呼叫傷害計算時，優先直接調用 `js/02` `recomputeStats()`、`js/03` `getPhysicalDmg()` / `magicDamageCoef()` / `rollHealingSpell()` / `playerAttackIntervalTicks()`。
  - 怪物死亡結算時，透過單一 **`RpgSettlementBridge`** 執行經驗、金幣與掉落（可重用 `gainItem(id, cnt, /*silent=*/false, ...)` 與原版掉落表，並確保正確設置 `_lootMobInfo` / `_sherineLootCtx` 與消耗 `player.lootSeq` 順序一致），避免塞回 `mapState.mobs[0..4]` 造成 5 格溢位或污染原放置畫面。

---

## 4. 計時器與存檔寫入點清冊（互斥與安全紅線）

### 4.1 必須受 `ModeController` 管控的活躍計時器（核心）

進入 `RPG` 模式時，**下列引擎計時器必須暫停或閘門攔截**，避免與 RPG 模擬同時結算：

| 來源檔案與行號 | 計時器 / 監聽器 | 間隔 | 進入 RPG 模式時的處理方式 |
|---|---|---|---|
| `js/01-drops-config.js:1363` | `_gameLoopId = setInterval(gameLoop, 100)` | 100ms | **必停**（呼叫 `stopGameTimers()` 或 `state.running = false` 並清空 `_tickDebt`） |
| `js/01-drops-config.js:1364` | `_saveLoopId = setInterval(saveGame, 300000)` | 5 min | **必管**（改由 `ModeController` 統一排程，避免繞過寫入鎖） |
| `js/01-drops-config.js:1425–1443` | `_bgHeartbeatWorker`（Web Worker 每秒喚醒 `gameLoop`） | 1000ms | **必攔**（RPG 模式下忽略或轉交 RPG 離線邏輯） |
| `js/01-drops-config.js:1401–1415` | `visibilitychange` / `pageshow` → `_resumeIncrementalBackground` | 事件觸發 | **必攔**（否則切回分頁會強行用原放置引擎補跑 `queueCatchupMs`） |
| `js/09-vfx-render.js:2556` | 原版戰場動畫 `setInterval`（`_mobAnimApply` 等） | ~`1000/MOB_ANIM_FPS` | **建議暫停**（RPG 模式隱藏原戰場時停跑，省下大量 CPU） |
| `js/22-pets.js:1501` | 寵物動畫 `setInterval(_petAnimApply)` | `1000/PET_ANIM_FPS` | **建議暫停**（同上） |
| `js/11-world-map.js:798, 2348` | `_panelRefreshTimer` / `_townNpcAnimTick` | 125ms+ | **建議暫停**（不在城鎮或 RPG 開啟時跳過） |
| `js/13-shop-save.js:434` | `setInterval(_roleSessionHeartbeat, 2000)` | 2000ms | **保留並整合**（注意：第 406 行檢查 `#game-screen` 非 `.hidden` 與 `state.running`，若 RPG 模式下把 `state.running` 設 `false`，心跳會誤判離線！需擴充判定含 `mode === 'RPG'`） |
| `js/13-shop-save.js:464–467` | `visibilitychange` / `beforeunload` / `pagehide` → `_flushSaveNow()` | 事件觸發 | **必攔**（改由 `ModeController` 負責 RPG/IDLE 統一安全落盤） |
| `afk-offline.js:1548` | 離線心跳 `setInterval`（蓋寫 `afk_ts_<slot>` 與 `afk_map_<slot>`） | 定期 | **必管**（RPG 運行中應依 `ModeController` 規則更新或暫停，避免切回放置時誤判離線） |
| `afk-bossring.js:204` | 自動找王 `setInterval(tick, 1000)` | 1000ms | **必停**（RPG 模式下不可在背景觸發原放置自動瞬移找王） |

### 4.2 存檔與儲存寫入點清冊

原版與加掛版儲存通道分為三層，**這是修正 v2.2 7.3 節實作策略的關鍵依據**：

1. **主存檔與共用桶通道（走 `js/00-data.js` 的 `_lzSet` / `_lsSet`）**：
   - 角色存檔：`lineage_idle_save_<1..16>`（`js/13-shop-save.js:1758`、`js/06-status-allies.js:3566, 3754, 3939`、`js/13-shop-save.js:825, 1669`）
   - 共用倉庫與墓碑：`whKey()`、`whKey()+'_rm'`（`js/12-npc-quests.js:170, 219, 309`）
   - 收集冊（卡/裝/雜/遺物）：`js/12-npc-quests.js:260–284`
   - 寵物名冊與墓碑：`js/22-pets.js:394, 423, 543`
   - 潘朵拉市集：`js/24-pandora-relic-market.js:329`
   - 血盟狀態：`js/25-clan-system.js:396`
   - 傭兵受僱與帳本：`js/06-status-allies.js:430, 447, 3477`
   - 侵蝕安塔瑞斯點數 / 每日上限：`js/05-kill-progression.js:895, 1039, 1063`
   - 全域自動販賣：`js/10-ui-tabs.js:2046`
2. **直接寫入 `localStorage` 的繞過點（不經 `_lsSet`）**：
   - UI 偏好：`js/01-drops-config.js:1816, 1828, 1832`、`js/05-kill-progression.js:4`、`js/09-vfx-render.js:1302, 1307`
   - 傭兵帳本自旋鎖：`js/06-status-allies.js:3461, 3466`（`MERC_LEDGER_LOCK_KEY`）
   - 血盟 fallback：`js/25-clan-system.js:398, 421, 427`
   - 舊鍵清理：`js/13-shop-save.js:314`
   - 多數 `afk-*.js` 外掛偏好與開關（如 `afk_toggle_*`、`afk_ts_*`、`afk_map_*`、`afk_hist_*`）
3. **非同步壓縮特性（極容易忽略）**：
   - Web 版 `_lzSet`（`js/00-data.js:475–477`）會先明文寫入 `localStorage`，再丟給 `_lzWorker` 壓縮後回蓋；若要同步安全寫入（如快照或交易點），應留意 `_lzWorkerRev[key]` 版本防呆，或啟用既有 `afk-synccompress.js` 的同步壓縮行為。

### 4.3 對 v2.2 第 7.3 節（權威交易）的務實落地建議

看完真實程式碼後，**強烈建議不要強行把 34 支核心檔與 74 支外掛全部重寫為「只存 IndexedDB」**（改動過大且會讓所有 `afk-*` 外掛與 SIG1 工具鏈失效）。最穩健且符合安全契約的做法是：
1. **沿用並強化原版既有的單一抽象層**：
   - 原版已經有 `_FS`（`window.fableStore`）、Web Locks（`navigator.locks.request`）與 Journal（`ITEM_TRANSACTION_JOURNAL_KEY`）。
   - **分頁唯一寫入鎖**：升級為 `Web Locks` 獨佔長駐鎖（`idle_lineage_private_writer_lock`）+ `writeEpoch` 檢核，並在 `_lsSet` / `saveGame` 最外層加一道 epoch 守衛——失鎖分頁一律拒寫並停掉所有計時器。
   - **雙模式互斥**：進入 RPG 前先 `stopGameTimers()` + 阻斷 `_bgHeartbeatWorker` + 同步 flush 並記錄 `mode: 'RPG'` 與 `lastSettledAt`；RPG 內每次擊殺以 `killEventId` 去重並定時／事件觸發寫回 `saveGame()`。
   - **IndexedDB 專職做「版本化快照保險箱」與「RPG 獨立事件日誌 / 沙盒空間」**：不佔原本緊繃的 5MB `localStorage`，又能達成「任何匯入/切換/遷移前自動留快照、失敗一鍵秒回滾」。

---

## 5. `v0.2` 原型地圖與技術選型實證建議

### 5.1 本地 Phaser 3 零建置方案
- **建議版本**：Phaser `3.87.0`（Phaser 3.8x 穩定成熟線，單檔 `phaser.min.js` 約 1.2 MB minified，MIT 授權，支援 WebGL/Canvas 自動切換、Camera zoom、Container depth sorting 與 Pointer world point 轉換）。
- **載入策略**：置於 `vendor/phaser.min.js`，預設**延遲動態載入**（點擊「進入 RPG 模式」才注入 `<script>`），確保經典放置版冷啟動耗時零退化。
- **獨立測試環境**：另建測試用 `package.json`（僅含 devDependencies `playwright` 與 `npm run test:unit` / `test:e2e` 腳本），**不引入任何遊戲前端 bundler**。

### 5.2 第一張斜角原型地圖推薦方案
從 `js/00-data.js:3361–3365` 的實際怪物池與 `assets/anim/` 實測結果，推薦以下兩種原型配置擇一：

- **方案 A（最貼近經典情懷）：`talking_island`（說話之島村外）**
  - 安全入口：說話之島村口
  - 3 種原型怪（全數存在於 `DB.mobs` 與 `assets/anim/`）：
    1. 近戰普通：`orc`（妖魔，Lv.2，HP 6）或 `skeleton`（骷髏，Lv.10，HP 80，主動怪）
    2. 遠程攻擊：`orc_archer`（妖魔弓箭手，Lv.3，HP 12）
    3. 精英目標：`stone_golem`（石頭高崙，Lv.13，HP 150，硬皮）或 `elder`（長老，Lv.21，HP 250，含 `skill_*` 法術動畫）
  - 補充：此組 3 怪在原版皆為單向 `assets/anim/<名>/` 動畫，剛好適合 `v0.2` 先用 8 向王族 + 單向/鏡像怪物驗證，並在 `v0.5` 用 HD 樣板對照！
- **方案 B（直接展示 8 向怪物行走）：`gludio`（古魯丁野外）精選 3 怪**
  - 可直接選用原版 `assets/anim/` 裡**已經內建 `d0..d7` 8 方向行走動畫**的怪物（例如 `哈柏哥布林`、`妖魔巡守`、`杜賓狗` / `狼`），一開 `v0.2` 就能看到 8 方向怪物追擊與尋路。

---

## 6. Windows 11 本機啟動實務修正（針對 21.5 萬小檔）

原 `MOD_PLAN.md` 7.1 節建議直接 `git worktree add` 兩份完整目錄。經實測本 repo 含 **214,980 個檔案（1.8 GB）**，在 Windows 11 NTFS 上請優先考慮下列實務優化：
1. **先做一次淺層 clone**：`git clone --depth 1 https://github.com/pp771007/idle-lineage-class.git`（大幅縮短下載時間與 `.git` 體積）。
2. **將工作目錄加入 Windows Defender 排除清單**（否則操作 21 萬張 PNG 時磁碟 I/O 會慢 5～10 倍）。
3. **雙環境隔離替代方案**：
   - 若磁碟與速度充裕（NVMe SSD + 排除掃描），雙 worktree 仍可執行；
   - 若覺得 checkout 太慢，可只保留一份 `assets/`，在第二份工作目錄以 `git sparse-checkout` 排除 `assets/` 再用 PowerShell `New-Item -ItemType Junction -Path assets -Target ..\shared-assets` 掛載唯讀共享。
4. **解除上游只讀保護前先立新分支**：本 repo 內建 `.claude/hooks/core-file-guard.mjs` 防止誤改 `js/*.js`；轉為私人獨立分支後，建議保留「盡量不直接改 `js/`、新功能放 `rpg/` 與 `mod/`」的紀律，核心必要小補丁統一記錄在 `scripts/apply-private-patches.mjs`。

---

## 7. `v0.1` 實作待辦收尾清單（回到 Win11 本機即可直接執行）

1. [ ] 鎖定基準 commit `5dda7e9d193d745e5a5e4dd29c6eacc224a05517` 並建立 `private-mod` 分支（關閉自動上游同步）。
2. [ ] 下載並鎖定本地 `vendor/phaser.min.js`（記錄版本、MIT 授權與 SHA-256）。
3. [ ] 建立 `tests/`（`node:test` 單元測試 + Playwright E2E + 合成新手/匿名 84 等王族測試 fixture）。
4. [ ] 實作 `MOD-01`（IndexedDB 版本化快照 + 還原驗證）與 `MOD-02`（冷/熱載入、存檔與離線結算 5 輪基準量測）。
5. [ ] 實作 `ModeController` 最小骨架與 Web Locks 單一寫入鎖（涵蓋 `_bgHeartbeatWorker`、`_flushSaveNow`、`_roleSessionHeartbeat` 與 `afk-offline` 掛點）。
6. [ ] 通過 `v0.1` Gate 後，直接啟動 `v0.2`（2:1 斜角占位地圖 + 8 向王族移動尋路 + `DEV-01` 除錯控制台）。
