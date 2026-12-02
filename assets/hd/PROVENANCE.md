# PROVENANCE.md — v0.6 Phase 2 原版畫風忠實高清化資產來源與後處理紀錄（28 件／392 KB）

- **更新日期**：2026-11-28（`v0.6-phase2-faithful-remaster-1`）
- **生成方式**：以本專案既有原版精靈（`assets/classanim/`、`assets/anim/`）、原版場景（`說話之島村莊.jpg`、`說話之島周邊.jpg`、`說話之島地監1樓.jpg`）與原版圖示（`assets/icons/`）製作高解析參照圖後，透過 **Google Antigravity 內建雲端圖片生成／編輯工具**進行 4× 忠實重製（未使用本機 AI 繪圖、ComfyUI 或額外付費 API）。
- **後處理工具**：`scripts/process-hd-assets.py`（Python Pillow：分素材白袍／金屬高光保護去背、封閉白孔精準清理、半格位移羽化無縫地表拼貼、統一腳底錨點、5×2 原版圖示精準裁切 64×64、WebP 壓縮與 SHA-256 `manifest.json` 產出）。
- **授權與散布限制**：本批資產僅供個人本機私人版測試與遊玩使用，隔離存放於 `assets/hd/`，完全不覆蓋原版 `assets/`，未經授權不公開散布。

| 類別 | Asset ID | 輸出檔案 | 原版參照來源 | 規格／分級 |
|---|---|---|---|---|
| 地表 (4) | `tile_grass` / `tile_cobble` / `tile_water` / `tile_dungeon_floor` | `assets/hd/tiles/{grass,cobble,water,dungeon_floor}_hd.webp` | `說話之島村莊.jpg`、`說話之島周邊.jpg`、`說話之島地監1樓.jpg` | 256×256 無縫 WebP |
| 物件 (4) | `prop_tree` / `prop_pillar` / `prop_wall` / `prop_dungeon_pillar` | `assets/hd/tiles/{oak_tree,ruin_pillar,stone_wall,dungeon_pillar}_hd.webp` | 同上原版場景精裁 | 2× 去背 WebP |
| 王族 L1 (4) | `actor_royal` / `actor_royal_ne` / `actor_royal_se_atk` / `actor_royal_ne_atk` | `assets/hd/actors/royal_prince{,_ne,_se_atk,_ne_atk}_hd.webp` | `assets/classanim/王子{d4,}/sword1_{idle_0,attack_2}.png` | **L1 多向＋揮劍幀** |
| 村外怪 (3) | `mob_妖魔` / `mob_妖魔弓箭手` / `mob_石頭高崙` | `assets/hd/actors/{orc,orc_archer,stone_golem}_hd.webp` | `assets/anim/{妖魔,妖魔弓箭手,石頭高崙}/idle_0.png` | L0 混合動畫 |
| 地監怪 (3) | `mob_骷髏` / `mob_骷髏弓箭手` / `mob_夏洛伯` | `assets/hd/actors/{skeleton,skel_archer,spider}_hd.webp` | `assets/anim/{骷髏,骷髏弓箭手,夏洛伯}/idle_0.png` | L0 混合動畫 |
| 圖示 (10) | `icon_*` (10 張) | `assets/hd/icons/*_hd.webp` | `assets/icons/{skills,items,weapons}/*.png` | 64×64 原版高清 |

---

## v1.3.0–v1.4.0 原廠 `Sprite.pak` 預烘焙雙 Atlas 資產補充說明

- **萃取來源**：`og_lineage/Sprite.idx`（92,356 筆索引）與 `og_lineage/Sprite.pak`（1,904,012,586 bytes），於暫存目錄解壓縮目標 `.spr` 後即清除大型 RAR/PAK 暫存檔，不直接散置於 `assets/` 原版目錄。
- **編譯產物**：經 `node scripts/build-rpg-bundle.mjs`（Node.js 內建 `zlib` + RGB555 RLE 解碼 + `attr(8)` 輝光去黑霧合成）離線打包至 `rpg/rpg-boot-bundle.{png,json}` 與 `rpg/rpg-extra-bundle.{png,json}`，單張上限皆嚴守 `<= 2048×2048`。
- **納管編號**：
  - **v1.3.0**：`#240`（死亡騎士本體 64 檔）、`#242`（死亡騎士發光雙手劍 64 檔，支援原生與烈焰金銅色調）。
  - **v1.4.0 (`SPR-02`)**：`#49`（石頭高崙 48 檔）、`#95`（夏洛伯 48 檔）、`#1096`（骷髏弓箭手 48 檔）、`#53`（巴風特 56 檔）、`#1112+#1114`（思克巴本體＋`attr(8)` 粉紫輝光 96 檔）、`#110`（黑騎士 48 檔）。
  - **v1.5.0 (`RPG-04`)**：`#52`（人形殭屍 40 檔）、`#145`（史巴托 48 檔）、`#1104`（骷髏斧手 48 檔）、`#1106`（骷髏槍兵 48 檔）與 `#53` 8 向死亡幀（base 24，5f），加上原版 FX（`大地崩裂`／`地裂術`／`地獄之牙`／`呼喚盟友`／`保護罩`／`加速術`／`衝擊之暈`／`烈炎術`）封裝進 `rpg-boot-bundle` 與懶載入分包 `rpg-zone-ti2f-bundle.{png,json}`（合計納管 656 支 `.spr`）。
  - **v1.6.0 (`RPG-05`)**：建立第 4 張懶載入同伴圖集 `rpg/rpg-companions-bundle.{png,json}`（`2047×1099`、816 frames），打包自既有多方向原廠資源：`assets/classanim/` 之 `男騎士`（`sword1`）、`女妖精`（`bow`）、`女法師`（`wand`＋`skill` 治癒動作）與 `assets/anim/` 之 `杜賓狗`、`狼`、`熊`、`魔熊` 真 8 向序列（統一預計算 `meta.metrics`）。
- **授權界線**：僅供個人本機研究與私人測試版離線封裝使用，未經授權不公開散布原作素材。
