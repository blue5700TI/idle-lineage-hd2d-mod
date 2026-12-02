# RULE_PARITY.md — RPG 即時戰鬥公式與原版對齊記錄（v1.6.0）

依據 `MOD_PLAN.md` §2.4.1，本文件記錄 `rpg/rpg-combat.js` 與原版核心公式的對齊來源、驗證方式與尚未對齊範圍（預設於 `🔒 測試副本` 運行，啟用 `🔗 正式互通` 且先建快照後寫回）。

| 規則項目 | 原版來源位置 | `rpg/rpg-combat.js` 實作狀態 | 差異說明 |
|---|---|---|---|
| 物理命中延伸曲線 | `js/03-combat-core.js:2254` (`stretchedHitExpectedValue`) | **完全等價實作**（`raw >= 8` 線性，`< 8` 凹曲線 30 AC 分配至 1） | 保留 nat20 重擊、nat19 50% 擦傷、nat1 必未中、硬皮怪軟下限 `min(5, 1+floor(hit/20))` |
| 物理傷害結構 | `js/03-combat-core.js:2285` (`getPhysicalDmg`) | **MVP 核心段對齊**：`(wpnRoll + meleeDmg) * critMult + extraDmg - (dr + hardSkin)`，保底 1 | 暫未納入 50+ 種遺物專屬 proc、屬性剋制詞綴與副手雙持（列入 v0.4/Phase 2） |
| 治癒術魔力加權 | `js/03-combat-core.js:47` (`classicHealMagicBonus`) | **完全等價實作**（INT ≤ 9 → -1，10..18 分段，19..25 → `INT-15`，25+ 每 5 INT +1 上限 21） | 暫未納入正義值加成與汙濁之水減半 |
| 魔法傷害係數 | `js/03-combat-core.js:33` (`magicDamageCoef`) | **完全等價實作**（`1 - attr + 3*sp/32`，INT SP 封頂 33，乘上 `1 + tier/10`） | 暫以 0 屬性抗性預設，後續串接 `mob.mr` |
| 怪物基礎數值 | `js/00-data.js` `DB.mobs`（`orc`, `orc_archer`, `stone_golem`） | **直接讀取原版 `DB.mobs`** | 數值零魔改 |
| 掉落物來源 | `js/01-drops-config.js` `MOB_DROPS` | 瀏覽器中**優先讀取原版 `MOB_DROPS`**；Node 純單元測試走 `FALLBACK_DROPS` | v0.3 先採測試副本收穫統計（`lootBag`），v0.4 驗證雙模式互斥後再對接原版 `gainItem()` 與 `player.lootSeq` |
| 確定性步長與去重 | `MOD_PLAN.md` §5 RPG-02 | 固定 `50ms`（20Hz）步長 + `mulberry32` 種子 RNG + 唯一 `killEventId` 去重 | 30 / 60 / 120 FPS 單元測試驗證結果位元組級一致（含巴風特 BOSS 戰） |
| 職業技能與加速藥水資格 | `js/01-drops-config.js` (`skillReqLv`) & `js/00-data.js` (`potion_brave` / `new_item_139` / `new_item_140`) | **嚴守職業合法池（`buildHotbarForClass`）**：預設王族配 1–2 級通用魔法＋`精準目標`＋`呼喚盟友`＋三血盟光環（可並存）＋`綠水＋勇水`；載入其他 7 職存檔自動適配各職合法技能／加速藥 | 尚未實作全技能書學習／遺忘自由編排面板（保留為 v1.6+ 擴充） |
| 區域 BOSS（巴風特）雙軌難度 | `js/00-data.js` `DB.mobs.baphomet` | 正式互通＋`Lv.45+` 直接套用原版 `Lv.61 / HP 16,000 / AC -65 / MR 80`；測試副本或未滿 `Lv.45` 自動降至挑戰版 `Lv.28 / HP 950 / AC -18 / MR 35` | 加入 2D 動作戰專用地面紅圈預警（`地裂術`／`震裂術`）與斷招暈眩機制 |
| 寵物／召喚獸／王族傭兵同行協戰 | `js/22-pets.js`、`js/23-summons.js`、`js/06-status-allies.js` | 唯讀映射 `player.allies`（≤3）＋`petsOutList()`（≤2）＋`summonRenderList()`（≤1）至場景；命中傷害共用 `computePhysicalHit` / `computeMobHit`、擊殺收益 100% 經由玩家單一 `killEventId` 結算；王族 `[7]` 共享給團隊、`[6]` 驅動全員合擊；Boss 紅圈對同伴套用 `0.55x` 減傷與安全區／12s 免費復活 | 同伴重傷不扣原版存檔忠誠度或耗費復活卷軸，亦不反向寫回原版傭兵裝備欄 |
