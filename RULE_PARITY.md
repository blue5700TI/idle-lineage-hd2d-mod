# RULE_PARITY.md — RPG 即時戰鬥公式與原版對齊記錄（v0.3）

依據 `MOD_PLAN.md` §2.4.1，本文件記錄 `rpg/rpg-combat.js` 與原版核心公式的對齊來源、驗證方式與尚未對齊範圍（v0.3 階段僅於測試副本運行，不直接寫入正式存檔）。

| 規則項目 | 原版來源位置 | `rpg/rpg-combat.js` 實作狀態 | 差異說明 |
|---|---|---|---|
| 物理命中延伸曲線 | `js/03-combat-core.js:2254` (`stretchedHitExpectedValue`) | **完全等價實作**（`raw >= 8` 線性，`< 8` 凹曲線 30 AC 分配至 1） | 保留 nat20 重擊、nat19 50% 擦傷、nat1 必未中、硬皮怪軟下限 `min(5, 1+floor(hit/20))` |
| 物理傷害結構 | `js/03-combat-core.js:2285` (`getPhysicalDmg`) | **MVP 核心段對齊**：`(wpnRoll + meleeDmg) * critMult + extraDmg - (dr + hardSkin)`，保底 1 | 暫未納入 50+ 種遺物專屬 proc、屬性剋制詞綴與副手雙持（列入 v0.4/Phase 2） |
| 治癒術魔力加權 | `js/03-combat-core.js:47` (`classicHealMagicBonus`) | **完全等價實作**（INT ≤ 9 → -1，10..18 分段，19..25 → `INT-15`，25+ 每 5 INT +1 上限 21） | 暫未納入正義值加成與汙濁之水減半 |
| 魔法傷害係數 | `js/03-combat-core.js:33` (`magicDamageCoef`) | **完全等價實作**（`1 - attr + 3*sp/32`，INT SP 封頂 33，乘上 `1 + tier/10`） | 暫以 0 屬性抗性預設，後續串接 `mob.mr` |
| 怪物基礎數值 | `js/00-data.js` `DB.mobs`（`orc`, `orc_archer`, `stone_golem`） | **直接讀取原版 `DB.mobs`** | 數值零魔改 |
| 掉落物來源 | `js/01-drops-config.js` `MOB_DROPS` | 瀏覽器中**優先讀取原版 `MOB_DROPS`**；Node 純單元測試走 `FALLBACK_DROPS` | v0.3 先採測試副本收穫統計（`lootBag`），v0.4 驗證雙模式互斥後再對接原版 `gainItem()` 與 `player.lootSeq` |
| 確定性步長與去重 | `MOD_PLAN.md` §5 RPG-02 | 固定 `50ms`（20Hz）步長 + `mulberry32` 種子 RNG + 唯一 `killEventId` 去重 | 30 / 60 / 120 FPS 單元測試驗證結果位元組級一致 |
