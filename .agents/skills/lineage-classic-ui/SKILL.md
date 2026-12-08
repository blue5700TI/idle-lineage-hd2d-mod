---
name: lineage-classic-ui
description: >-
  設計、改造或驗收《放置天堂》登入頁、選角神龕、放置主畫面（含全城鎮安全區／野外戰場 HD-2D 大底圖、NPC 與收購站位對位、名牌排版與工作台／彈窗去藍灰）以及 2D 討伐殿堂 HUD／戰報／雙模式音景之原廠《天堂 1／天堂：經典版（Lineage Classic）》風格。當使用者要求「原版天堂味」「改像原廠介面」「調整城鎮／野外底圖、NPC 或收購站位與名牌」「清理現代藍灰」「調整底部 HUD、狀態列、快捷鍵或古典音景」時必須啟用此技能。
---

# 原廠《天堂 1／天堂：經典版》UI 還原作業規範

## 1. 先對照實機基準，嚴禁憑記憶硬拼現代網頁風
- 修改任何介面或 HUD 前，必須以原廠實機截圖（如 `uvl3.com/lineage-classic-ui` 與使用者提供之原圖）為視覺單一準則，改完後必須將實機截圖與原廠圖逐區對比自檢，絕不可只看結構相似就交差。
- **五大「秒出戲」禁區（嚴禁出現）**：
  1. 現代冷藍灰底板／邊框（如 `#292f39`、`#555d6a`、`#1e293b`）；
  2. 現代圓角文字膠囊（`border-radius: 999px` 狀態標籤）；
  3. 系統彩色 Emoji 充當底部選單按鈕或場上角色／怪物／同伴名牌；
  4. 簡陋幾何線條 SVG 充當魔龍頭或雕花核心；
  5. 快捷鍵格內雜亂堆疊刺眼的亮藍 MP 數字、灰底鍵位盒與底排小字標題。

## 2. 原廠視覺色盤與材質規範
- **石板基底**：中性深暖炭岩灰（`#2e2d2e` → `#181718`，幾乎零藍調）；左側狀態座底板近黑鐵色（`#121110`）。
- **金屬滾邊**：**象牙白骨古銀（Bone-Silver，`#cbc2b3` 高光／`#8a8275` 主邊／`#090808` 濃黑外廓）**與古舊暗骨金；以 AI 生成高解析透明 PNG 後，須經原生 Node 校色去藍調、去綠溢色（despill）與精準鏤空量測。
- **核心組件規範**（`rpg/ui/l1_*.png` 為 1998 原廠 `Sprite.pak` 原像素，第一梯隊高清化 UI 對應為 `rpg/ui/l1_*_hd.png`）：
  - **中央雙龍角血魔橫樑**：`7:1` 修長比例透明外框（原版 `rpg/ui/l1_dragon_bar_frame.png`，HD 版 `rpg/ui/l1_dragon_bar_hd.png`）壓頂探出戰場，左管為**深沉暗棗紅**（兩端暗影收邊）、右管為**復古灰紫藍**；定高不隨寬度膨脹遮字；點擊中央魔龍頭須連動真實欄位 `engine.state.autoCombat` 綻放熾紅強攻光暈。
  - **左側緊密圓徽狀態座**：無框浮動地圖名＋`LEV / 0.0000%`＋圓形象牙銀金徽章（`l1_stat_medallions.png` / `l1_stat_medallions_hd.png`）緊貼微圓角細銀黑槽＋`Lawful` 深藍凹槽＋底部星空月相條（`l1_day_night.png` / `l1_day_night_hd.png`）。
  - **中央聊天室**：中性深暖炭岩灰半透明石板＋右側象牙古銀圓珠上下鈕與長矛拉桿捲軸（`l1_scroll_spear.png` / `l1_scroll_spear_hd.png`）＋底部紫色 `中` 輸入法方鈕。
  - **右側快捷鍵與暖羊皮系統列**：上方無框斜體 `Safety zone`／`Combat zone`＋左上象牙銀 `[F1][F2][F3]` 耳翼＋純黑深凹古金絲方格（`l1_dock_right_grid.png` / `l1_dock_right_grid_hd.png`，純圖示＋底層極淡襯線鍵位）＋最底排**暖羊皮紙金磚底系統按鈕（`l1_menu_icons.png` / `l1_menu_icons_hd.png`）**形成「深灰銀框 × 暖羊皮金磚」招牌對比。
  - **右上角狀態列**：必須為**由上往下直排之正方形發光魔法狀態圖示（`38×38px`～`42×42px`，`l1_buff_icons.png` / `l1_buff_icons_hd.png`）**，右下角僅押極小剩餘秒數，搭配低調收合箭頭。
  - **選角神龕**：保持 4 座石雕拱門純淨，現代資訊整合至右側古典銘牌。

## 3. 原廠鎖結構 HD 重繪與 Node 後製去背管線
- **雙軌並存，嚴禁憑空文生圖與 1x 硬放大充數**：
  - 31 張 1998 `Sprite.pak` 原版零件（`rpg/ui/l1_*.png`）維持完整保留做相容基線；HD 高清版一律以 `rpg/ui/l1_*_hd.png`（版本參數如 `?v=l1hd2`）獨立輸出與掛載，不得覆蓋原版資產。
  - 生成 HD 元件時**必須**附上對應原廠解包圖或官方《天堂：經典版》基準圖作為造型／比例／拼字鎖定範本，並指定均勻純平亮洋紅 `#FF00FF` 去背（無漸層、無外陰影）。
- **Node 離線後製五項防呆（本機用 PowerShell `System.Drawing.Bitmap` 先轉 PNG 再由 Node 解碼）**：
  1. **Flood-Fill 去背防誤殺**：對含紫金／藍紫元件之圖示（如 `QUIT` 紫金彎月、星空藍紫），一律由四邊或分格邊界起跑執行 Flood-Fill BFS 去洋紅＋貼鄰 2px Despill；中央鏤空視窗框（如 9-Slice）則由畫布正中央起跑挖洞，**嚴禁全域直接刪除紫色像素**。
  2. **圓角外框清白**：生成帶有微圓角之外框母材時，須從四個極端角落執行高亮度低彩度白底 Flood-Fill（`minRGB >= 205` 且飽和度差 `<= 22`），消除四隅與 9-Slice 邊角透白三角。
  3. **分區等比延伸防龍頭拉扁**：長條裝飾橫樑（如 `l1_dragon_bar_hd.png` `1536×176`）僅可將左右血魔槽上方平直龍身區段水平延展，左右小龍頭與中央魔龍頭必須保持嚴格等比縮放。
  4. **雪碧圖（Sprite Sheet）自動切格對齊**：`3×2` 勳章（`768×512`）、`5×2` 暖羊皮系統鈕（`950×420`）、`2×2` Buff（`512×512`）須分格自動偵測非透明 `bbox` 嚴格置中或滿格對齊，杜絕 `background-size: 500% 200%` 切邊滲漏。
  5. **複合容器程序精準合成**：須 0px 對齊 HTML 道具格之容器（如 4×6 格狀背包 `l1_bag_shell_hd.png` `386×564`）禁止交由 AI 猜測格線，應取高清石紋做水平鏡像無縫平鋪，再依原版 2.0x 座標嵌合高清編織邊框與黃金長矛。
- **強制先審後上**：寫入 `rpg/ui/` 前必須先在 `scratch/` 產出「原廠 vs HD 對比預覽表」，並以 `read_file` 親眼確認拼字（`F5~F12`、`Close`、`QUIT`）、切格與邊緣純淨後方可上線。

### 3.1 原廠鎖定 HD 頭目／角色舞台圖重製與選幀防撞管線
為既定 BOSS 或經典角色製作 `640×360`（16:9）選王舞台大圖時，一律走「原廠造型 100% 鎖定 × 2026 HD 精細化（HD Remaster）」流程：
1. **切幀與剪影去重**：從 `rpg/rpg-*-bundle.{png,json}` 列出候選方向與動作後，拼表以 `read_file` 挑幀。同組多位頭目嚴禁重複選用同類動作（例如全部挑選 `d5_sk_2` 正面雙舉）；更換單角姿勢時，必須切換顯著不同的輪廓類型（例：舉劍劈斬 → 低身橫劍備戰 `idle` 或垂劍施法 `sk`），不可僅微調跨步角度。
2. **雙圖鎖定參考組**：同時產出兩張參考圖餵給 `image-generator`：
   - **實景構圖底稿（`640×360`）**：實景大底圖中心裁切＋左 58% 深色暗幕（預留右側 1/3 放角色、左側 55% 保持暗部潔淨供疊字）＋ `3x` 原廠幀置於石板地面且**雙腳與長武器須避開前景石柱／火盆不穿模**；
   - **造型特寫圖（`6x NearestNeighbor`）**：將單幀放大於均勻中灰 `#3a3a40` 底色，並在提示詞寫死正面特徵與禁令（例：巴風特**無翅膀、空心圓環杖非骷髏火杖**；死騎**無紅披風、無巨角、硬挺銀白戰裙側甲非布斗篷**；長老**樸實細長木杖非晶球**；克特**銀框長方騎士盾非圓盾**）。
3. **GDI+ 漸層邊緣黑線防呆**：於 PowerShell 使用 `System.Drawing.Drawing2D.LinearGradientBrush` 鋪設漸層暗幕時，必須設定 `WrapMode.TileFlipXY` 且將繪製矩形與起點左偏（如 `-8px`），杜絕邊界色帶回捲產生 1px 垂直黑線。
4. **雙表先審後上**：寫入 `rpg/ui/` 前，須以 `read_file` 同時親眼審查「原廠 3x vs HD 並排對照圖」與「全組 5 王總覽圖」，確認外觀配件零走樣、無多餘披風翅膀且動作剪影 100% 互不重複。

## 4. 雙層樣式防衝突與多解析度零切底驗收
- **雙層樣式檢查**：同時修改 `rpg/rpg-scene.js` 內嵌 `<style>` 與 `mod/mod-theme-lineage.js` 時，必須逐條確認 `mod/mod-theme-lineage.js` 的 `background: ... !important` 不會覆蓋掉按鈕的 `background-image` Sprite Sheet，且 `mod/mod-theme-lineage.js` 嚴禁寫入 `display: ... !important`。
- **9-Slice 切片、渲染順暢與寬螢幕鎖比例紅線**：
  - 高清 9-Slice 外框必須同步放大 `border-image-slice` 數值（例如 4x 框 `512×512` 用 **`64`**、細框 `256×256` 用 **`20`**），不得沿用原版 `16` / `5` 造成角落變形。
  - 全域點陣元素須維持 `image-rendering: crisp-edges; image-rendering: pixelated;`（`pixelated` 在後）；所有 `l1_*_hd.png` 元素則須單獨覆寫 `image-rendering: auto;` 並移除會觸發 GPU 雙線性糊化的常態 `filter: drop-shadow(...)`。
  - 桌面 `>= 1200px` 雙龍橫樑鎖死 `768×88`（`>= 1320px` 置中展開左右兩欄），絕不用 `1fr` 拉寬；`<= 1199px` 改用 `aspect-ratio: 768 / 88` 等比縮放。
- **狀態欄位先行查證**：連動戰鬥狀態（如 `engine.state.autoCombat`、`autoAttack`）前必先查證 `rpg/rpg-combat.js` 與 `rpg/rpg-scene.js` 真實鍵名。
- **必測三斷點零切底**：實機瀏覽器截圖不可只看 `1280×800`，必須同時檢查 **`1280×800`（標準桌機）**、**`1280×1080`（高螢幕自動升檔，底座佔比須維持 ~22%–25% 且零底緣裁切、聊天第一行無橫樑遮字）**與 **`390×844`（手機收摺無重疊）**，並以 `read_file` 親眼確認每張截圖。
- **寬型 9-Slice 去條紋**：寬版或非等比古銅按鈕／牌匾（如 `l1_btn_*_hd.png`）須使用 `border-image-slice: 16 fill; border-image-width: 5px; border-image-repeat: stretch;`，避免預設 `repeat` 導致中段拼貼豎紋。
### 4.1 城鎮 HD-2D 底圖 NPC 地標對位與 2D 防飛離名牌規範
- **底圖與 NPC 站位連動＋離線網格先審**：替換或新增城鎮 HD-2D 大底圖（`rpg/arenas/town_*_hd.jpg`）時，必須同步對位該城 NPC 站位（不可沿用舊底圖預設座標）：
  1. 先查證 `js/00-data.js` 該城真實 NPC 清單與用途，確認 `.town-npc` 以 `transform: translate(-50%, -100%)` 將 `left`/`top` 錨定於**腳底**。
  2. 於 `scratch/` 產出含 10% 座標網格、`48×90` 人物佔位框與腳底圓點之模擬合圖，以 `read_file` 親眼確認每位 NPC 皆立於門廊、水井旁空地、攤棚前或廣場石板路面（**嚴禁**踩水井、屋頂、木柵欄或牆體），並規劃收購玩家（`.wandering-player`）安全避撞點。
- **頂排高大精靈上緣留白紅線**：因 `.tn-label` 位於人物上方（`bottom: 100%`）且 `#town-npc-map` 為固定視框，最上排 NPC（尤其高大或舉仗精靈）腳底 `top` 宜維持 **`>= 32%`**（保留「精靈頭高＋名牌高」安全餘裕），並於 `1280×800` 實機截圖確認頂排與四邊名牌皆無邊框裁切。
- **2D 限定防飛離名牌整隊與 CSS `!important` 避坑**：
  - 上游 `_resolveTownLabelOverlap()` 僅靠單向累加 `marginBottom` 閃避重疊，在小視窗易使下排 NPC 名牌飛離本尊蓋住上排。於 `html.l1-theme` 啟用時，應掛勾 `window._resolveTownLabelOverlap` 改行有上限之 2D 排牌（精巧化 `.tn-label` 內距與字級，碰撞時**優先水平左右閃避 ±18~38px**，向上抬升封頂 **`<= 26px` 邏輯像素**，並夾緊地圖四邊界）。
  - 精巧化主題 CSS 時，**嚴禁**對 `.tn-label` 的 `margin-bottom` 加上 `!important`，否則 JS 寫入行內 `style.marginBottom` 進行微幅避讓時會被強制覆蓋而失效。
- **可逆式 `data-*` 還原與 `MutationObserver` 重入鎖**：對上游文字進行 Emoji 清理、置換城鎮大底圖（`data-l1-orig-bg`）、覆寫 NPC 座標（`data-l1-orig-left`／`top`／`z`）與名牌位移調整（`data-l1-label-adj`）時，所有 DOM 寫入皆須受 `MutationObserver` 重入鎖（如 `try/finally` 守衛旗標）保護避免無限觸發；關閉 `html.l1-theme` 時必須解除全域函式掛勾並 100% 無損還原原版狀態。

## 5. 城鎮／野外 HD-2D 底圖、去透明點擊牆、全宿主去藍灰與雙模式音景規範

### 5.1 安全區 NPC／收購站位「空間語意＋100% 全表合成體檢」流程
- **空間語意檢核清單**（間距達標不等於合理）：排佈 NPC 與雙收購站位（`TOWN_HD_BUYER_SPOTS` / `TOWN_HD_BUYER_SPOTS_ALT`）時，必查不得位於橋口／門洞／階梯中央、水池／海水礁石、屋頂／帳篷頂、樹冠遮蔽處或巨型頭目翅膀背後。
- **全表無死角合成預覽**：每次調整安全區底圖或收購座標，須批次將**全體同類地圖**疊上真實原廠 NPC 精靈與 B1／B2 收購玩家精靈產出合成圖，逐張以 `read_file` 目視體檢，並搭配單元測試守門全圖 2D 熱區與名牌盒零重疊。

### 5.2 原廠角色 PNG 透明留白點擊牆與名牌飛高根治手法
- `assets/classanim/*/unarmed_idle_0.png` 原圖含高達 40%–49% 左右透明留白與 20%–44% 上方透明留白，直接放進場景會形成巨型透明點擊牆劫持左右 NPC，並將名牌頂飛蓋住鄰居。
- 標準解法（參考 `mod/mod-theme-lineage.js` `fitWanderingBuyerLayout()`）：
  1. 維護靜態留白查表 `BUYER_SPRITE_METRICS`，避免執行期大量像素掃描；
  2. 對 `.wandering-player` 外框及其 `<img>` 設 `pointer-events: none` 穿透透明區，另建緊貼實體輪廓之 `34~52 × 48~64px` 熱區 `.l1-buyer-hit` 承接點擊；
  3. 依留白比例將 `.tn-body`/`.tn-shadow` 下壓貼地、`.tn-label` 降落至真實頭頂，並監聽晚載入圖片 `onload` 自動重排；
  4. 全 23 座安全區採無條件套用雙收購安全點（而非僅 `< 10%` 才介入），停用主題時 100% 還原。

### 5.3 野外 HD-2D 大底圖與工作台「全宿主去藍灰」防漏清單
- **野外大底圖（`1600×900`）站立帶規範**：重繪野外戰場底圖（`rpg/arenas/field_*_hd.jpg`）須在畫面中央水平 `35%–70%` × 垂直 `42%–82%` 保留開闊平坦戰鬥站立帶（避開前景尖岩、柱子與雜亂高光），入庫前先產出站立帶疊合預覽圖以 `read_file` 審查，並透過可逆 `syncBattleViewBackdrop()`/`restoreBattleViewBackdrop()` 掛載。
- **工作台／外掛去冷藍灰全宿主清單**：套用古典曜石古銅主題時，**嚴禁僅寫 `#mod-workbench-modal`**，必須成組涵蓋全部宿主容器：
  - 獨立／附屬彈窗：`#mod-workbench-modal`、`.mod-wb-host`、`#mod-vault-modal`、`#mod-console-modal`、`#mod-assist-popover`；
  - 內嵌容器與手機條：`#mod-inline-pane`（右欄內嵌）、`#mod-squad-cmd-host`（隊伍指揮）、`#m-battle-buffs`（手機版戰鬥增益條）；
  - 實機截圖時必逐一切開「連衝強化」「配裝比較」等子頁，抓出 JS 內聯寫死之選中列 `#1e3a8a`／按鈕 `#1e40af`／亮紫漸層並補齊針對性覆寫。
- **古典戰報卡零 Emoji**：2D 結算卡（如 `showBattleReportModal()` `.rpg-rep-*`）一律採暖金／赤銅 DPS 條與 9-Slice 古銅行動鈕，全程維持 **0 Emoji**。

### 5.4 雙模式混合音景與防疊音規範
- **混合音源零肥檔**：優先複用原版 `assets/sfx/`（502 支）與 `assets/bgm/`（40 首），輔以純 Web Audio 輕量合成音色並內建節流（參考 `mod/mod-audio-fx.js`），不新增肥大外部音檔。
- **靜音優先與零破壞佈局**：維持首次進入預設靜音防突襲；放置端快捷雙鈕（`#mod-audio-quickbar`）置於左欄標題列，2D 獨立 `#rpg-btn-bgm` 置於右下 `.rpg-l1-ftabs`（`[F1][F2][F3]` 旁），**嚴禁**更動原廠 10 格暖羊皮系統列 `#rpg-top-tools` 格數。
- **雙模式 BGM 嚴格互斥**：進入 2D 殿堂自動暫停放置端 BGM 並依王淡入專屬配樂，離場 `cleanup()` 停曲後於 `closeRpgScene()` 交還 `_bgmTick()`；停用 `AFK_TOGGLES.mod_audio_fx` 時須完整 `uninstall()` 卸除事件掛鉤與 DOM。
