# 資產邊界與私有錨點說明（原「私有魔改與雙層上游邊界」）

> **v4.0 狀態說明**：三層上游架構（`shines871` → `pp771007` → `private-mod`）已在 `v4-unified` 正式脫鉤，**不會再從上游合併或鏡像**。
> - 仍在生效：第一節的資產邊界、第二節的錨點守門。
> - 只剩歷史參考：第三節。
> - 舊檔 `afk-loadslots.js`、`afk-pwa.js` 已併入 `core/codex-service.js`，錨點跟著搬過去。

---

## 一、現行邊界

1. **唯讀區**：`assets/`、`public/`
   - 不可放自製或重製檔案，由 `.claude/hooks/core-file-guard.mjs` 把關。這裡有 21.4 萬個原版圖檔，SW 圖桶靠 `assets-manifest.json` 對帳，混入自製檔會弄髒清單。
   - 自製資源放 `rpg/`、`styles/`、`ui/`。
2. **可直接修改**：`js/`、`css/`、`index.html`，以及原生分層 `core/`、`ui/`、`data/`、`styles/`、`audio/`
   - v3 時期的 `js/`、`css/` 是上游純淨區；v4 起不再是。
   - `scripts/apply-core-patches.mjs` 管理的 20 處鉤子仍是 `core/` 的相依，改到附近要跑 `--check`。
3. **擴充目錄**
   - `mod/`：工作台、寫入鎖、快照、效率分析、模擬器、智慧掛機、隊伍指揮、沙盒、規則助手。
   - `rpg/`：2D 斜角引擎、戰鬥與寫回橋接、圖集、大底圖（`rpg/arenas/`）、高清貼圖（`rpg/hd/`）。
   - `vendor/phaser.min.js`：本地鎖定版 Phaser `v3.87.0`。
4. **入口掛載點**：腳本要同時登記在 `index.html` 與 `scripts/afk-plugin-block.html`。後者已不再用來重組 `index.html`，但單元測試仍會比對兩邊，`profile-offline.mjs` 也拿它當灌存檔的空白頁。

---

## 二、錨點守門清單

下列片段一旦遺失，症狀都是安靜失效。除了標註「無自動檢查」的項目，`verify-all.mjs` 第 7 關會逐項檢查。

| 檔案 | 必須保留的內容 | 遺失後果 |
|---|---|---|
| [core/codex-service.js](../core/codex-service.js)（原 `afk-loadslots.js`） | `BAR_DATA_URI` 內嵌四圓章雕花條、透明熱區定位、手機直式橫排切換 | 16 格選角分頁條退回舊樣式，或第 3／4 頁按鈕錯位 |
| [core/codex-service.js](../core/codex-service.js)（原 `afk-pwa.js`） | `reconcileCode()` 串接 `window.MOD_RPG.getKeepUrls()` | 重整後 Service Worker 誤清 RPG 圖集與大底圖 |
| [sw.js](../sw.js) | `rpg-*-bundle`、`/rpg/arenas/`、`/rpg/hd/` 三組快取規則 | RPG 圖集與高清貼圖進不了程式桶，或對帳時遭誤刪 |
| [scripts/stamp-code-versions.mjs](../scripts/stamp-code-versions.mjs)（無自動檢查） | 納入 `styles/data/core/ui/audio/mod/rpg` 全部目錄 | 改了檔案但 `?v=` 沒變，瀏覽器沿用舊版造成新舊混搭 |
| [scripts/stamp-sw-version.mjs](../scripts/stamp-sw-version.mjs) | 雜湊來源納入同一組目錄 | `CODE_VERSION` 沒跟著變，PWA 偵測不到更新 |
| [.claude/hooks/prepush-guard.mjs](../.claude/hooks/prepush-guard.mjs) | `CODE_VERSION` 的雜湊目錄與 `stamp-sw-version.mjs` 完全一致 | 兩邊算出的版本永遠對不上，push 一律被擋 |
| [scripts/smoke-hooks.mjs](../scripts/smoke-hooks.mjs) | 開頁前寫入 `mod_classic_ui_preset_v1=1` | `core/game-settings.js` 首次開啟會預設關掉 statlist／eqlist，冒煙測試誤報失敗 |

**新增原生目錄時**：`stamp-code-versions.mjs`、`stamp-sw-version.mjs`、`prepush-guard.mjs`、`check-dom-ids.mjs`、`verify-all.mjs` 都有各自的目錄清單，要一起改。

---

## 三、歷史：v3.x 三層架構與同步還原流程

v3.x 時期採三層式維護，目的是同步上游時不遺失私有功能：

```text
原作者上游 shines871/idle-lineage-class (v3.9)
   └── 加掛版上游 pp771007/idle-lineage-class (origin/main)
          └── 私人魔改分支 private-mod (mod/、rpg/ 與 7 支共名強化檔)
```

當時 `js/`、`css/`、`assets/`、`public/` 與大部分 `afk-*.js` 直接鏡像上游；第二節那 7 支是我們與 `origin/main` **同名但內容不同**的檔案，每次同步後都要逐一比對、手動合併回私有片段，再重跑雙簽章與 `verify-all.mjs`。錨點檢查就是為此而設，v4 起改用來防止自己重構時誤刪。

同步腳本已封存於 `scripts/legacy-upstream/`，停用原因與替代做法見 [sync-upstream.md](sync-upstream.md)。`private-mod` 分支維持在 v3.0，目前仍是 GitHub Pages 的發布分支。
