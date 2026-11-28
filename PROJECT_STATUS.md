# PROJECT_STATUS.md — 私人雙模式 RPG・HD-2D 魔改版進度（v0.8.1 走路系統修正）

- **分支**：`private-mod`
- **上游基底（pp771007）**：`5dda7e9d193d745e5a5e4dd29c6eacc224a05517`（對應 `shines871` v3.9）
- **預設畫質策略（v0.7 定案）**：**`HD-2D 原味混搭`**（高畫質原版風格場景／地表／水波／樹石／城牆／地監柱 ＋ **100% 沿用原版全 16 職業武器 8 向動畫、239 種變身、551 隻怪物逐幀動作、129 組原版 `assets/fx/` 魔法特效與 64×64 原版圖示**）；另保留 **`全 HD 重製` / `純經典` / `省電`** 三段即時切換。
- **本地引擎鎖定**：`vendor/phaser.min.js`（Phaser `v3.87.0`，MIT 授權，SHA-256：`3fa1b12c88a8246fb5f563bfe6f7e0fe2c22fb61088f77dc54d076e335b3879e`）
- **HD 場景與選用重製套件**：`assets/hd/`（28 件 WebP 共 **392 KB**，含 `manifest.json`、`ART_STYLE.md`、`PROVENANCE.md`）

---

## 完成里程碑總覽

| 里程碑 | 狀態 | 核心交付物 | 驗證結果 |
|---|---|---|---|
| **v0.1** | ✅ 完成 | `MOD_PLAN.md`、`ARCHITECTURE.md`、`mod/mod-writer-lock.js`、`mod/mod-snapshots.js`、`mod/mod-bench.js`、`mod/mod-bootstrap.js` | 雙分頁 Web Locks 互斥、IndexedDB 快照建/驗/還原、故障回滾、100 次模式切換全過 |
| **v0.2** | ✅ 完成 | `vendor/phaser.min.js`、`rpg/iso-math.js`、`rpg/map-prototype.js`、`rpg/dev-console.js`、`rpg/rpg-scene.js` | 2:1 斜角雙向投影精度 `<1e-9`、A* 禁斜向切角、不可達夾回、DEV-01 疊層與俯視小地圖通過 |
| **v0.3** | ✅ 完成 | `rpg/rpg-combat.js`、`RULE_PARITY.md`、1–8 技能快捷列／怪物血條／掉寶光柱／死亡復活 | **30/60/120 FPS 跨幀率結果完全一致**、怪物六態 AI、實戰擊殺與真實 `MOB_DROPS` 掉落通過 |
| **v0.4** | ✅ 完成 | `rpg/rpg-save-bridge.js`、HUD「🔒 測試副本 / 🔗 正式互通中」切換 | 預設安全副本、啟用正式互通自動先建 IndexedDB 快照、單一 `killEventId` 寫回、`window.__afk.stamp()` 防雙重離線收益、失鎖立即阻擋寫入 |
| **v0.5–v0.6** | ✅ 完成 | 說話之島村外＋**第二張 40×40 獵場《說話之島地監 1 樓》**（跨圖傳送門與 HUD 一鍵切圖）、28 件原版忠實高清化場景／物件／樣板精靈 | 零幾何方塊占位、王族 L1 多向揮劍、跨圖無縫保留金幣／擊殺／等級 |
| **v0.7 (HD-2D 原味混搭)** | ✅ 完成 | **預設改為「HD-2D 原味混搭」**：高清場景 ＋ 原版 16 職業×全武器 8 向動態 ＋ **即時載入 239 種變身（HUD 一鍵切死亡騎士／烈焰死騎／白金巡守／巴風特／妖魔巡守）** ＋ 原版怪物 `idle/attack/death` 逐幀動畫 ＋ 原版 `assets/fx/` 逐幀魔法特效（光箭／燃燒的火球爆炸／初級治癒術／精準目標／傳送術）＋ 原版 64×64 圖示 | **20/20 單元測試通過**、Playwright E2E 驗證 4 段畫質熱切換零漂移、地監 1 樓死亡騎士變身實戰與原版魔法特效全數通過（0 pageerror） |
| **v0.8 (手感與視覺大升級)** | ✅ 完成 | **絲滑移動與戰鬥操作**：渲染幀間插值（60/120Hz 滑順移動）、按住左鍵連續跟游標移動、修正 WASD 抽搐與 2:1 等速貼牆滑動、擴大怪物點擊外框＋Hover 準星高亮、`Tab` 切怪/`Space` 攻擊、智慧施法接近與追怪繞障重尋路、操作提示 Toast。<br>**圖示與畫面修正**：重整 1–8 快捷槽質感與專屬雙劍循環「自動戰鬥」SVG 徽章、動態量測精靈非透明底邊根治變身浮空（死亡騎士落地對齊）、血條/名牌浮層不被樹冠石柱遮擋、全 HD 角色/怪物比例校正、`DEV-01` 預設收合膠囊並關閉除錯黃線 | **20/20 單元測試通過**、瀏覽器實機點擊/長按/鍵盤/變身/全 HD/地監截圖全數驗收通過（0 console error） |
| **v0.8.1 (走路系統重構)** | ✅ 完成 | **修復走路方式**：改為共畫布固定基準錨點（`getBaseAnchorMetrics`）徹底消除逐幀上下抽跳、實作視線路徑拉直（String-Pulling）開闊地直線行走、按住滑鼠左鍵改以連續螢幕向量跟隨游標並於放開即停、移動步態幀依實際位移距離（`walkDistAccum`）同步、取消變身行走彈跳並將變身攻擊預載統一為 4 幀 | **20/20 單元測試通過**、語法檢查全過 |

---

## 帶回 Windows 11 本機一鍵套用步驟

1. 在 Windows 11 淺層 clone 原基底（建議加入 Windows Defender 排除清單以加速 21 萬小檔操作）：
   ```powershell
   git clone --depth 1 https://github.com/pp771007/idle-lineage-class.git idle-lineage-private-dev
   cd idle-lineage-private-dev
   git switch -c private-mod
   ```
2. 將輕量攜帶包 **`idle-lineage-v07-hd2d-overlay.tar.gz`** 解壓覆蓋至 `idle-lineage-private-dev/` 根目錄。
3. 啟動本機伺服器：
   ```powershell
   python -m http.server 8766 --bind 127.0.0.1
   ```
4. 開啟 `http://127.0.0.1:8766/index.html?dev=1` → 點擊左下角 **「⚔️ 2D 斜角 RPG」**（預設即為 **HD-2D 原味混搭**），右上角可即時切換 **🗺️ 地圖**、**🎭 變身**、**✨ 4 段畫質** 與 **🔒 測試副本 / 🔗 正式互通**！
