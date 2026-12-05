# 私有魔改與雙層上游邊界說明

本專案採三層式架構維護，確保日後同步上游更新時，不會遺失 2D 斜角 RPG、私人工作台與 PWA 效能優化功能：

```text
原作者上游 shines871/idle-lineage-class (v3.9)
   └── 加掛版上游 pp771007/idle-lineage-class (origin/main)
          └── 私人魔改分支 private-mod (mod/、rpg/ 與 7 支共名強化檔)
```

---

## 一、資產與程式碼隔離原則

1. **上游純淨區（同步時直接鏡像／覆蓋）**：
   - `js/*.js`、`css/*.css`、`public/`、`assets/`（不含任何私有檔；原置於上游資產區之高清場景套件已於 v2.5.0 完整遷至 `rpg/hd/`）。
   - 根目錄大部分 `afk-*.js` 與 `scripts/apply-core-patches.mjs` 管理的 20 組核心補丁。
2. **純私有擴充目錄（同步時不得刪除或覆寫）**：
   - `mod/`：私人工作台、雙模式寫入鎖、快照、效率分析、模擬器、智慧掛機、隊伍指揮、獨立沙盒、規則助手與總控台。
   - `rpg/`：2D 斜角 RPG 引擎、戰鬥與寫回橋接、預烘焙多 Atlas 圖集、討伐殿堂實景大底圖（`rpg/arenas/`）與高清場景貼圖（`rpg/hd/`）。
   - `vendor/phaser.min.js`：本地鎖定版 Phaser `v3.87.0`。
   - `tests/unit/*.test.mjs`、`scripts/verify-all.mjs`、`scripts/build-*.mjs`。
3. **入口掛載點**：
   - 全部 `mod/*.js` 與 `rpg/*.js`（共 21 支腳本）均須成對登記於 `index.html` 與 `scripts/afk-plugin-block.html`，確保 `sync-upstream.mjs` 重組 `index.html` 時自動保留引用。

---

## 二、與加掛版上游（`origin/main`）共名之 7 支檔案差異清單

同步上游時，若下列 7 支檔案被 `origin/main` 覆寫或產生合併衝突，必須逐一檢查並保留對應的私有增強片段：

| 檔案 | 私有差異與錨點 | 遺失後果 |
|---|---|---|
| [afk-loadslots.js](file:///c:/lineage-hd2d/afk-loadslots.js) | `BAR_DATA_URI` 內嵌 `224×37` 四圓章巴洛克雕花條、透明熱區定位與手機直式 44×44 橫排切換 | 16 格選角分頁條回退為舊樣式或第 3/4 頁按鈕錯位 |
| [afk-pwa.js](file:///c:/lineage-hd2d/afk-pwa.js) | `reconcileCode()` 串接 `window.MOD_RPG.getKeepUrls()`（保護 Phaser、圖集、大底圖與 `rpg/hd/`）；`reconcileImages` / `reconcileAnim` 加入 `8s` 延遲與 `sessionStorage` 單次工作階段去重 | 頁面重整後 Service Worker 誤清 RPG 預烘焙圖集或反覆重抓 2MB 清單 |
| [sw.js](file:///c:/lineage-hd2d/sw.js) | 單例 `openNamedCache`、`_hasLegacyBuckets` 旗標、每 250 筆讓出迴圈之 `reconcileImages`、`reconcileCode` 與 `fetch` 納管 `rpg-(?:boot\|extra\|companions\|zone-[a-z0-9-]+)-bundle`、`/rpg/arenas/`、`/rpg/hd/` 與 `vendor/phaser.min.js` | RPG 大型圖集與高清貼圖無法進 `CODE_CACHE`，甚至於對帳時遭誤刪 |
| [scripts/stamp-code-versions.mjs](file:///c:/lineage-hd2d/scripts/stamp-code-versions.mjs) | regex 納入 `mod/` 與 `rpg/`（補齊 `?v=0` 並改寫為內容 SHA-1 前 10 碼） | 修改 `mod/` 或 `rpg/` 後瀏覽器沿用舊版快取導致新舊混搭 |
| [scripts/stamp-sw-version.mjs](file:///c:/lineage-hd2d/scripts/stamp-sw-version.mjs) | 雜湊來源納入 `mod/` 與 `rpg/` 目錄下的 `.js`/`.css`，並支援 `--check` 唯讀一致性驗證 | 修改 `mod/` 或 `rpg/` 後 `CODE_VERSION` 未連動更新，PWA 無法偵測改版 |
| [scripts/smoke-hooks.mjs](file:///c:/lineage-hd2d/scripts/smoke-hooks.mjs) | `skipUiPreset()`：每輪開頁前 `addInitScript` 寫入 `mod_classic_ui_preset_v1=1` | `mod/mod-ui-preset.js` 預設關掉 statlist/eqlist → 兩支不 hook，冒煙測試誤報失敗、擋住 push |
| [.claude/hooks/prepush-guard.mjs](file:///c:/lineage-hd2d/.claude/hooks/prepush-guard.mjs) | 第 3 項 `CODE_VERSION` 雜湊目錄為 `['js', 'css', 'mod', 'rpg']`（與 `stamp-sw-version.mjs` 同算法） | 兩邊算出的版本永遠對不上，stamp 後仍判「CODE_VERSION 過時」，push 一律被擋 |

---

## 三、同步上游後的合併還原與守門流程

1. 依 `docs/sync-upstream.md` 完成上游核心鏡像與 `node scripts/sync-upstream.mjs`（若不希望遠端 CI 覆蓋共名檔，同步前先比對 `git diff main -- afk-loadslots.js afk-pwa.js sw.js scripts/stamp-code-versions.mjs scripts/stamp-sw-version.mjs scripts/smoke-hooks.mjs .claude/hooks/prepush-guard.mjs`）。
2. 若上述 7 支共名檔遭上游改動，透過 `git checkout -p` 或手動三方合併保留各自私有錨點（`BAR_DATA_URI`、`MOD_RPG.getKeepUrls`、`rpg-*-bundle` / `/rpg/arenas/` / `/rpg/hd/`、`mod|rpg` 雜湊規則、`mod_classic_ui_preset_v1` 旗標）。
3. 確認 `scripts/afk-plugin-block.html` 包含全數 `mod/*.js` 與 `rpg/*.js`。
4. 執行雙簽章與全專案一鍵守門腳本：
   ```powershell
   node scripts/stamp-code-versions.mjs
   node scripts/stamp-sw-version.mjs
   node scripts/verify-all.mjs
   ```
5. 全數綠燈且 `FORBIDDEN_HITS=0` 後，提醒使用者關閉舊 `127.0.0.1:8766` 分頁再開新分頁按 `Ctrl+F5` 驗證實機畫面。
