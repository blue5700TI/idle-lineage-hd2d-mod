# 交接筆記（Claude Code ⇄ Gemini 共用）

> **開工先讀這份；收工前更新它，跟該次改動一起 commit。**
> 只寫「下一位接手的人非知道不可」的事：做到哪、使用者做過的決定、下一步。
> 細節放 commit 訊息與 docs/，這裡只留指標。舊的「最近完成」超過 10 條就刪最舊的（git log 查得到）。

## 目前狀態（2026-12-25 · Antigravity）

- 開發分支 **`v4-unified`**。M4 基準為 `91e3bc1e1`（`v4-m4`、`mod/v4-unified`）。**M5.5 發版前健檢收官＋方案 A 近戰常駐前線步行調校已完成並本機提交，未推送**。沒有使用者明確同意不可 push。
- 版本 **`1225-1732`**，`CODE_VERSION: code-cfa236aa17d7`。雙簽章與 `node scripts/verify-all.mjs` 7/7 通過（33 支、220/220、`FORBIDDEN_HITS=0`）。SW 不使用 `skipWaiting`，先關閉所有舊的 `127.0.0.1:8766` 分頁，再開新分頁按 `Ctrl+F5`。

## 最近完成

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

- **v4.0 M5.3 城鎮 NPC 地形定位精修（1225-1200 · Codex，基準 1d5090975）**
  - `js/11-world-map.js` 的 TOWN_GROUND 對應 23 張現用原圖，以 NPC ID 定位，包含入口、互斥盟主與雙收購者。按待機首幀可見範圍定位腳底、名牌與點擊區。換底圖或加角色時需重查腳點。
  - `ui/l1-dock.js` 與 `styles/client-shell.css` 維持滿版，面板避讓導致空白時同步延展底圖與座標。2200×1940 全部維持原圖比例。未改戰鬥、存檔、assets 或 public。
  - 隔離 Chrome 載入真實 SIG1 王族與六名協力角色，直接切換城鎮渲染，逐城比對 46 張前後圖。修後 144 個可見對象皆無重疊、出界或中心點遮擋。另用黑暗妖精搭配模擬雙收購及盟主條件，2200×1940 與 1280×800 各 198 個對象通過。未逐城測傳送與交易。

- **v4.0 M5.2 八向死騎、戰場資訊與近方形畫面（1225-0958 · Codex，基準 a13893fe8）**
  - 放置 HD 模式的主角與傭兵跨步、回位共用 RPG 既有 dk8／fdk8 八向四幀與裁邊原點，烈焰版沿用專案著色。攻擊等動作仍用原變身序列。圖集未就緒沿用原精靈，省電略過 RPG 背景預載，冷啟動確認兩套圖集 0 請求。
  - 近戰依體型拉開間距、前後排錯落。傷害置於名稱和狀態列上方，血條與盾牌靠腳底。肯特城解除高畫面背景寬度限制，保留 NPC 避讓，近方形大畫面 NPC 放大 12%。公告移到選單下方，底部十格限寬。擊殺速率優先使用同段 _audit.kills 與 state.ticks 差值，未改戰鬥、歷史分析桶或 SIG1。
  - 2200×1940 隔離 Chrome 使用 SIG1 副本。七槽用遊戲 _lzSet 壓縮後均可載入，Lv84 王族帶六名傭兵與高等牧羊犬在說話之島港口打克特。測試分頁開血條、指定黑市公告及模擬肯特城主，城圖由 2200×1238 改為 3019×1698 等比裁切，七個 NPC 名牌可見。另測騎士與王族單練、1280×800 放大連拍、1920×1080、2560×1440、390×844 窄版及回城清理。未測實體手機與整夜掛機。
  - 固定快照與亂數、目標 HP 提高、正式普攻分支 120 Tick，三名傭兵與寵物每 6 Tick 觸發。v4-m4 演出函式與三檔逐擊時點、傷害、亂數一致。約 0.28266 秒為 42 次、總傷害 15,428、亂數 1,949 次，0.19 秒為 63 次、17,361、2,229 次。連拍為不同場次自然戰鬥。

- **v4.0 M5.1 戰場演出精修（1225-0034 · Codex，基準 abf1a2937）**
  - P0 近戰依實際近戰人數分站，目標輪廓遮罩、輔助特效縮小，傷害分流。300 ms 內同類傷害顯示合計值，括號為筆數。舊數字隱藏但照原時程釋放，避免改變粒子亂數。
  - P1 主角腳圈、單人 HD 放大 8%、接敵停留、命中閃光與依距離回位。長距回程閒置時優先使用既有行走幀，無行走幀的死亡騎士變身保留原姿勢。P2 羽箭弧線與亮尾、掉寶 4 欄 3 列優先保留稀有物，光柱仍在擊殺點。
  - 隔離 Chrome 載入 SIG1 測試副本，古魯丁地監 5 樓檢查 Lv84 王族、騎士單練與四人／六人隊加 Lv59 高等牧羊犬，三檔切換及回城。自然戰鬥前後連拍的怪物和施法時點有差異。手機僅測瀏覽器窄版，未測整夜掛機。
  - 另以同一快照、固定亂數、高血量目標、正式普攻分支跑 120 Tick，傭兵與寵物每 6 Tick 出手。v4-m4 原始演出函式與 M5.1 三檔逐擊差異 0。原存檔間隔約 0.28266 秒時主角 42 次、總傷害 12,458、亂數 2,044 次。指定 0.19 秒時 63 次、總傷害 14,996、亂數 2,159 次。未改戰鬥時鐘、公式、存檔與資產。

- **v4.0 M5 滿版放置野外戰場動態演出（1224-2322 · Codex）**
  - `ui/l1-field-stage.js`、`ui/l1-field-fx.js`、`styles/l1-field-stage.css` 接上既有精靈時鐘。主角與傭兵依武器分排，寵物跟隨，近戰連擊從目前位置續接。沿用八方向羽箭與原廠法術，擊殺 UID 與實際入袋物品配對才播光柱。行動版與關閉全螢幕殼沿用舊版配置。
  - 畫質沿用三檔。未指定畫質時，單純啟用省電選項外掛不代表玩家已選省電。明確選擇及舊版關動畫偏好優先。原版特效節點數會影響受擊粒子的亂數呼叫次數，傭兵箭必須維持獨立圖層，省電以隱藏名額維持原版特效計數。未改攻擊公式、Tick、存檔格式、assets/ 或 public/。
  - 隔離 Chrome 載入真實測試存檔，組隊使用法師、妖精、騎士與測試加入的牧羊犬。檢查 16 張底圖、1280×800 連拍、1920×977、390×844、三檔切換、回城清場。以測試程式指定地圖、強化目標血量及觸發特效，並非全部透過 UI 自然遭遇。未驗實體手機、整夜掛機。
  - 以相同快照、固定亂數及正式普攻 Tick 分支，比對 v4-m4 原始演出函式與 M5 三檔。120 Tick、0.19 秒攻速，隊友與寵物每 6 Tick 觸發攻擊，四組均為主角普攻 63 次、總傷害 13,698、DPS 1,141.5、亂數呼叫 2,758 次，逐擊差異 0。新增 `tests/unit/v400-m5-field.test.mjs` 守住小數節拍、站位、連擊、掉落、箭層隔離與省電清理。

- **v4.0 M4 野外練功區分區 HD-2D 大底圖大擴圖（1224-2218 · Gemini）**：
  - **10 張全新 `1600×900` 暗黑寫實 2:1 斜角分區大底圖（`rpg/arenas/field_*_hd.jpg`）**：新增深層地監（`deep_dungeon`）、象牙塔（`ivory_tower`）、海音水下／伊娃王國（`heine_water`）、龍之谷深處地監（`dragon_dungeon`）、傲慢之塔中高層（`pride_upper`）、歐瑞雪原與冰晶雪壁（`oren_snow`）、風木荒漠與蟻洞沙窟（`desert_ant`）、夢幻之島秘境（`dream_island`）、遺忘之島與海賊荒岸（`forgotten_island`）、拉斯塔巴德／魔族暗黑聖殿（`dark_citadel`）；全 10 張皆通過中央 `35%–70% × 42%–82%` 戰鬥站立帶離線疊合總覽圖逐張目視體檢。
  - **多對一主題映射與 `O(1)` 零閃爍查表（`data/db-field-scenes.js`、`ui/l1-stage-idle.js`、`js/13-shop-save.js`、`ui/l1-dock.js`）**：連同既有 6 張構成 **16 大區域主題圖庫**，覆蓋全遊戲 **140+ 個**高頻野外／地監／高塔／副本檔名鍵；於 `js/13-shop-save.js` `applyAreaBackground()` 改為原生同步查表並直接觸發 `L1_DOCK.syncStageAmbientBackdrop()`，徹底根除 `updateUI()` 重寫舊圖與 `#l1-stage-ambient` 之間的閃爍競態，並保留 `l1_stage_idle` 逃生門可逆還原。
  - **驗證**：新增 `tests/unit/v400-m4-field-backdrops.test.mjs`（驗證 16 張 JPEG 實存與 SOF 尺寸 `1600×900`、130+ 鍵名與精準查表可逆性），雙簽章與 `verify-all.mjs` 7/7 關全過（29 支、198/198、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-29246ce79ee4`）；無頭 Chrome 載入 `.testdata/` 真實存檔於 `1920×977` 實機連切全 10 大新區域地圖全數 `visible: true, matched: true`（`0 pageerror`、`0` 筆 HTTP 404），並親眼目視通過象牙塔 6F、伊娃王國、傲慢之塔 51~60F 與歐瑞雪原實戰截圖。**未實機驗證**：實體手機、整夜掛機。

- **v4.0 M3.3 57 支 `afk-*` 精華原生整併進 6 支 `core/` 模組 × M3 大掃除收官（1220-0330 · Gemini）**：
  - **6 支原生核心模組（均採 UMD 雙寫＋`try/catch`＋完整保留各自 `AFK_TOGGLES` 逃生門）**：
    - `core/save-engine.js`（`L1_SAVE_ENGINE`，9 支：`lzcache`、`synccompress`、`clanroster`、`allyslim`、`storage`、`fullsave`、`quotawarn`、`reissueid`、`diag`）；
    - `core/offline-engine.js`（`L1_OFFLINE_ENGINE`，5 支：`ui`、`extradata`、`offline`、`history`、`powersave`）；
    - `core/world-systems.js`（`L1_WORLD_SYSTEMS`，18 支：`statpts`、`statlist`、`mercguard`、`squadsync`、`ancdrop`、`relicaffix`、`relicbatch`、`bossavoid`、`bossring`、`invlist`、`eqlist`、`npclist`、`trackinfo`、`trackmaps`、`relicguard`、`wpnfix`、`relicvariant`、`retrial`）；
    - `core/items-economy.js`（`L1_ITEMS_ECONOMY`，13 支：`autobuy`、`junkmgr`、`bmprice`、`enhtarget`［順手修正註解 1 處禁用詞］、`attrbatch`、`cursebatch`、`sellguard`、`anyclass`、`locksafe`、`buyercompat`、`traditional`、`warehouse`、`whbatch`）；
    - `core/codex-service.js`（`L1_CODEX_SERVICE`，11 支：`slotinfo`、`loadslots`［保留 `BAR_DATA_URI`］、`dex`、`training`、`itemsearch`、`toast`、`notip`、`dollcursor`、`dograce`、`pwa`［保留 `MOD_RPG.getKeepUrls`］、`sw`）；
    - `core/wiki-codex.js`（`L1_WIKI_CODEX`，獨立原生小百科，原 450 KB `afk-wiki.js`）。
  - **根目錄大瘦身與守門更新**：刪除 57 支已整併之 `afk-*.js`（根目錄 76 支 `afk-*.js` 僅留逃生門地基 `afk-toggles.js`），`index.html` `<script>` 總數由 140 支降至 **72 支**；更新 `scripts/verify-all.mjs` 第 4/7 關與第 7/7 關錨點指向 `core/codex-service.js`，新增 `tests/unit/v400-m33-core-consolidation.test.mjs`。
  - **驗證**：雙簽章與 `verify-all.mjs` 7/7 關全過（28 支、196/196、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-a46adab4c4f8`）；無頭 Chrome 載入 `.testdata/` 真實存檔完成 `1920×977` 全路徑實測（6 支 `core/` 全掛載、掉落圖鑑彈窗開關、共用倉庫 656 件＋可穿篩選／紅底／批次擴充、條列背包 691 件＋搜尋＋廢品標記、說話之島港口野外實戰＋立即存檔＋重載後角色與 656 件倉庫 100% 無損保留）並目視通過倉庫與背包截圖（`0 pageerror`、`0` 筆 HTTP 404）。**未實機驗證**：實體手機、整夜掛機。

- **v4.0 M3.2 14 項原生設定（含逃生門）× 單一手機相容控制器 × 淘汰 19 支舊補丁（1220-0320 · Gemini）**：
  - **原生設定引擎（`core/game-settings.js`、`ui/l1-window-manager.js`、`styles/windows.css`、`styles/classic-theme.css`）**：落地 `v4-architecture-plan.md §3.3` 定案之 14 項直覺「遊戲設定」（音效音樂、離線 24h、三段畫質連動省電、遊戲內即時切換特效／傷害數字／怪物名稱顯示模式、自動買水、避王找王、賣裝上鎖保護、遠古遺物、傳統衝裝、跨職穿戴、智慧掛機、存檔同步壓縮、提示框／娃娃光點、視窗佈局與存檔工具箱），並嚴守 12/11 逃生門拍板保留預設摺疊之「進階：個別外掛開關（逃生門）」（`v4shell` 獨立置頂，沿用既有 `afk_toggle_*` 鍵位零遺失）；同時原生吸收 `mod/mod-ui-preset.js`（保留 `window.MOD_UI_PRESET` 與 `mod_classic_ui_preset_v1` 相容）與 `afk-mobname.js`（提供 `window.AFK_SETTINGS` 與 `data-afk-mobname` 樣式）。
  - **單一手機相容控制器（`ui/mobile-compact.js`、`styles/mobile-compact.css`）**：整併 10 支零碎手機補丁（`afk-mobile`、`afk-backnav`、`afk-battlehud`、`afk-mapbar`、`afk-nozoom`、`afk-statusicon`、`afk-petui`、`afk-battlebuffs`、`afk-skillbar`、`afk-touchtip`），頂部統一定義 `window.L1_DEVICE`（`isMobileViewport`／`shouldUseDesktopClient`）與 `ui/l1-window-manager.js` 100% 數學互斥（絕不讀 `body.m-mobile`），並完整保留 10 個子模組獨立逃生門與 `window.__afkm` 相容介面。
  - **有效功能原生收編與淘汰 19 支舊檔**：將 `afk-npclabel`（村莊名牌防出界）、`afk-syncinfo`（首頁原作者署名與版號）與 `afk-skin`（首頁左欄 `#afk-plugin-panel` 收納重排，移除廢棄雲朵徽章與跑馬燈死碼）原生收編進 `ui/l1-stage-idle.js` 與 `styles/login-shrine.css`；正式刪除 10 支手機補丁與 9 支過時／已收編補丁（`index.html` `<script>` 數由 140 降至 123 支）；城鎮倉庫與廢品記憶強化（`afk-warehouse`、`afk-whbatch`、`afk-junkmgr`）留待 M3.3 原生併入 `core/items-economy.js` 不閹割。
  - **守門與驗證**：擴充 `scripts/check-dom-ids.mjs` 與 `scripts/check-toggle-deadend.mjs` 納管 `core/`、`ui/`、`audio/`、`data/`，新增 `tests/unit/v400-m32-settings-mobile.test.mjs`，雙簽章與 `verify-all.mjs` 7/7 關全過（27 支、194/194、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-d21fed630395`）；無頭 Chrome 載入 `.testdata/` 真實存檔完成 `1920×977`（14 項設定與逃生門摺疊／展開、`v4shell` 置頂）、`820×1180`（平板直拿 100% 互斥）、`390×844`（手機收菜與原生樣式作用域）及 `1280×800`（關閉 `v4shell` 退回原版三欄逃生門）實機截圖目視驗收（`0 pageerror`、`0` 筆 HTTP 404）。**未實機驗證**：實體手機、整夜掛機。

- **v4.0 M3.1 拆解 `mod-theme-lineage.js` × 場景資料與舞台原生化 × 樣式解耦（1219-0149 · Gemini）**：
  - **場景資料表原生化**：自 `mod/mod-theme-lineage.js` 抽離 23 座城鎮 HD 底圖／152 名 NPC 站位／雙流浪收購站位與量測基準至 `data/db-town-scenes.js`（`L1_TOWN_SCENES`），6 張野外 HD 底圖抽離至 `data/db-field-scenes.js`（`L1_FIELD_SCENES`），皆為 UMD 無條件雙掛且零讀寫 `localStorage`。
  - **放置舞台控制器原生化（`ui/l1-stage-idle.js`）**：建立 `L1_STAGE_IDLE`，承接城鎮／野外底圖同步、NPC 站位與職業分色、名牌防重疊、流浪收購去透明點擊牆與前導 Emoji 清理；移除原本全頁 `document.body` 的重型 `MutationObserver`，改為精準監聽 `#town-npc-map`、`#battle-view` 與固定標題容器。
  - **樣式解耦與巨獸退役**：抽出 `styles/login-shrine.css`（登入頁與選角石雕神龕）與 `styles/classic-theme.css`（全站象牙古銀石板基底，載於 `styles/client-shell.css` 之前，自動補齊 `../` 相對資源路徑），徹底移除 `styles/client-shell.css` 內 22 處 `html.l1-theme` 依賴與 `mod/mod-audio-fx.js` 4 處前綴；正式退役刪除 164.8 KB `mod/mod-theme-lineage.js`（清光原檔 855 個 `!important`）並封存 `scripts/sync-upstream.mjs` 至 `scripts/legacy-upstream/sync-upstream.mjs`。
  - **驗證**：更新 `v300-lineage-ui`、`v300-rpg-theme`、`v300-shell-integrate`、`v400-hud-and-parity` 並於 `v400-save-compat` 新增 M3.1 真實存檔完整結構與零污染守門（26 支、191/191、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-f69977666ca1`）；無頭 Chrome 載入 `.testdata/` 真實存檔於 `1920×977` 實機驗收登入主選單、選角神龕、說話之島 1600×900 鎖定避讓城鎮、說話之島港口野外戰鬥與 2D 討伐殿堂選王畫面並逐張目視截圖確認無退化（`0 pageerror`、遊戲資源 `0` 筆 404）。**未實機驗證**：實體手機、整夜掛機。

- **M2.8 城鎮原畫鎖定 1600×900、視窗動態避讓 × 原廠縱向無字 32px 增益列（1213-1722 · Gemini）**：
  - **城鎮原畫不超限放大＋板岩留白＋視窗動態避讓（`ui/l1-dock.js`、`styles/client-shell.css`）**：`computeTownCoverLayout` 增設 `nativeW=1600` 上限與 `offsetX`/`offsetY` 支援，大螢幕鎖定原生 `1600×900` 清晰居中不再模糊放大；#l1-stage-ambient[data-ambient-mode="town"] 改鋪與底部底座一致之 `l1_slate_tile_hd.png?v=l1hd3` 深色板岩紋理並移除四邊模糊遮罩，留白方向補上古銅細框收邊；新增 `collectTownNpcPoints`（實測各 `.town-npc` 與 `.tn-label` 寬高）、`collectStageObstacleRects` 與 `chooseTownLayoutAvoiding`，依 `#l1-win-community`、`#l1-buff-bar-win` 與 `#map-view-panel > .panel-header` 動態平移／微縮（下限 `0.82*fitW`），並於 `syncBuffBarVisibility` 與拖曳結束觸發重算。
  - **原廠 32×32 縱向無字增益列（`ui/l1-dock.js`、`styles/client-shell.css`、`styles/windows.css`）**：#l1-buff-bar-win 移至 `top: 10px; right: 10px;`（縮小視窗收納列 `#l1-win-tray` 避讓至 `right: 52px;`）；預設改為 `vertical: true`（`orientExplicit: false` 兼容舊存檔）搭配 `flex-flow: column wrap-reverse; gap: 2px;`，右鍵切換「切換為橫向排列／切換為縱向排列」；`classic` 尺寸全面清空 `syncBuffCountdownBadges()` 秒數角標文字並移除圖示陰影，僅保留滑鼠懸停原生提示查看剩餘秒數。
  - **驗證**：更新 `tests/unit/v400-hud-and-parity.test.mjs` 並獨立新增 `v4.0 Town Avoid` 測試，雙簽章與 `verify-all.mjs` 7/7 關全過（26 支、190/190、`FORBIDDEN_HITS=0`、`CODE_VERSION: code-5c1cf0be9317`）；無頭 Chrome 連 `127.0.0.1:8766` 載入 `.testdata/` 完成 5 視口（`1920×977`/`1920×1080`/`1280×800`/`1150×1050`/`1075×900`，`mapW <= 1600px`）及全 23 城於 `1920×977` 與 `1150×1050` 自動掃描（皆 `over1600=false`、`0` 筆裁切、`0` 筆與 `#l1-win-community`／`#l1-buff-bar-win` 重疊）、縱向 1 欄 16 顆 `32×32` 圖示 `cdTexts=[]`（`0 pageerror`、`0 HTTP>=400`），並逐張目視檢視截圖確認分離乾淨。**未實機驗證**：實體手機、整夜掛機。

## 使用者的決定（不要推翻，除非使用者重新提）

- **v4.0 一體化重組總方針（2026-12-09 核准）**：正式脫鉤上游鏡像，維持零建置純靜態原生架構與 100% 繼承 `SIG1` 正式存檔；採全螢幕經典 PC《天堂》客戶端風格（桌機為主、手機直式維持精簡收菜相容）、可拖曳多視窗、雙模式共用主舞台與底部雙龍 HUD、全數保留原版子系統、76 支 `afk-*` 外掛逐步瘦身並收斂為 14 項直覺設定，採 M0–M5 六階段漸進落地（詳見 `docs/v4-architecture-plan.md`）。

- **逃生門原則保留（2026-12-11 拍板）**：M3 把外掛開關收成 14 項設定時，玩家平常只看到那 14 項，但**每支外掛的單獨開關不刪**，收進預設摺疊的「進階：個別外掛開關」，某個模組壞掉時仍能單獨關掉。`v4` 殼自己的逃生門是外掛開關「全螢幕客戶端版面」（`v4shell`），之後併進設定時也要留著、且不可依賴任何可被關掉的東西。

- 全遊戲 23/23 座安全區（15 城鎮村莊＋3 大攻城城堡＋5 大高階地城／樞紐安全區）皆已完成功能地景 HD-2D 大底圖與真實精靈對位。
- 克特盾擊要「真的暈眩」，不是擊退。
- 原版真身難度：克特實際 HP 30000（執行期 DB 值，非 `js/00-data.js` 的 4500），實測介於巴風特與死騎之間，**不調**。
- `PROJECT_STATUS.md` 留到發版時才寫；`MOD_PLAN.md` 做完一項就標。
- 一個功能一個 commit；**push 一定要使用者親口同意**。

## 下一步候選（v4.0 路線圖）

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
- `.testdata/` 已放 7 份真實存檔（gitignore，來源見 `Documents\fable5_save_*`），驗存檔／背包／倉庫相關改動先用它；`playwright` 裝在 `.scratch/classic-hud-verify/node_modules`，跑 smoke 要先把 `scripts/smoke-hooks.mjs` 複製成那裡的 `_smoke-hooks.mjs` 再從 repo 根目錄執行。
- `L1_WIN_MGR.suspendWindow` 期間被暫收的視窗不會出現在收納列；`#map-lock-hint` 位於地圖列，所以 `L1_STAGE_IDLE` 的監聽會看到它，只在內容改變時才寫入 DOM。
