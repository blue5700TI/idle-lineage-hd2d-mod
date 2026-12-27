# 交接筆記（Claude Code ⇄ Gemini 共用）

> **開工先讀這份；收工前更新它，跟該次改動一起 commit。**
> 只寫「下一位接手的人非知道不可」的事：做到哪、使用者做過的決定、下一步。
> 細節放 commit 訊息與 docs/，這裡只留指標。舊的「最近完成」超過 10 條就刪最舊的（git log 查得到）。

## 目前狀態（2026-12-27 · Antigravity 純 Gemini 推進三彈連發，已完成第一彈 `v4.11.0`，0% Claude / 0% Codex，未推送）

- 遠端 `mod/v4-unified`、`mod/private-mod` 與 `v4.10.1` 標籤目前在 `956d79482`；**本地最新提交 `v4.11.0`（一鍵裝備方案與原子安全換裝），尚未 push，等三彈全部完成後請示使用者親口點頭再推**。
- SW 不使用 `skipWaiting`，試玩前先關閉所有舊的 `127.0.0.1:8766` 分頁，再開新分頁按 `Ctrl+F5`（`version.json` 應為 `1227-1140` / `code-42b855661d0c`）。
- **push／發版前跑 `node scripts/verify-all.mjs --release`**（多一關真瀏覽器冒煙測試）。

## 最近完成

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

## 下一步候選（v4.9+ 路線圖）

- **立即待決定**：是否同意將 `v4.9.0`《亞丁四大龍完整集結＋亞丁四大龍終極連戰》推送上線（同步 `mod/v4-unified`＋`mod/private-mod`＋打 `v4.9.0` 標籤），或先安排新一輪紅隊審查再推？
- **後續內容方向**：《傲慢之塔頂層三巨頭》（80F 騎士范德 → 90F 不滅的巫妖 → 100F 邪惡的鐮刀死神）＋《傲慢頂層連戰》、或 2D 實戰即時 DPS 側邊計量條。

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
