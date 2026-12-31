import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const Assistant = require(join(ROOT, 'mod', 'mod-assistant.js'));
const Legion = require(join(ROOT, 'mod', 'mod-legion-prep.js'));
const SandboxRules = require(join(ROOT, 'mod', 'mod-sandbox-rules.js'));

function makeMemStorage(seed) {
    const map = new Map(Object.entries(seed || {}));
    return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { map.set(String(k), String(v)); },
        removeItem(k) { map.delete(String(k)); }
    };
}

/**
 * 建立載入真實 js/00-data.js、js/01-drops-config.js 與 rpg/rpg-boss-hall.js 的 VM 沙盒
 */
function createRealDataVm(store) {
    const dataSrc = readFileSync(join(ROOT, 'js', '00-data.js'), 'utf8');
    const dropsSrc = readFileSync(join(ROOT, 'js', '01-drops-config.js'), 'utf8');
    const hallSrc = readFileSync(join(ROOT, 'rpg', 'rpg-boss-hall.js'), 'utf8');
    const assistantSrc = readFileSync(join(ROOT, 'mod', 'mod-assistant.js'), 'utf8');

    const sb = {
        console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Map, Set,
        parseInt, parseFloat, isNaN, isFinite,
        localStorage: store || makeMemStorage(),
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
        addEventListener: () => {}
    };
    sb.window = sb;
    sb.globalThis = sb;
    vm.createContext(sb);
    vm.runInContext(dataSrc, sb);
    vm.runInContext(dropsSrc, sb);
    vm.runInContext(hallSrc, sb);
    vm.runInContext(assistantSrc, sb);
    return sb;
}

test('v6.3.0 追裝目標（真實 00-data + 01-drops-config + rpg-boss-hall）：候選、真實印記價與掉率、地圖反查、倉庫入手、刪角防串與原型防護', () => {
    const store = makeMemStorage();
    const sb = createRealDataVm(store);

    vm.runInContext(`
        currentSlot = 3;
        player = { cls: 'knight', name: '亞丁騎士', lv: 80, enSeed: 10001, eq: {}, inv: [], modBossSigils: { counts: { kurt: 28 }, exchanged: {} } };
    `, sb);

    // 1. 真實候選列表（def.legend）必須大於 0，預設無關鍵字全為傳說／神話裝且不含遺物 / rem_* / doll
    const cands = vm.runInContext(`window.MOD_ASSISTANT.listWishlistCandidates({ limit: 80 })`, sb);
    assert.ok(cands.length > 0, '真實 DB 傳說裝備候選數應大於 0');
    assert.equal(cands.some((c) => c.id.startsWith('rem_')), false, '應排除席琳遺骸 rem_*');
    assert.equal(cands.every((c) => c.rarity === 'legendary' || c.rarity === 'mythic' || c.rarity === 'ancient'), true, '無關鍵字時預設只列傳說／神話裝');
    const searchKurt = vm.runInContext(`window.MOD_ASSISTANT.listWishlistCandidates({ keyword: '克特' })`, sb);
    assert.ok(searchKurt.some((c) => c.id === 'wpn_kurt_sword'), '搜尋「克特」應查得克特之劍');

    // 2. 克特之劍：真實印記成本 = 60（非 24）、真實掉率 = 0.1%（非 10%）、28 枚不可兌換
    const rSword = vm.runInContext(`window.MOD_ASSISTANT.setWishlistGoal('wpn_kurt_sword')`, sb);
    assert.equal(rSword.ok, true);
    const stSword = vm.runInContext(`window.MOD_ASSISTANT.getWishlistGoalStatus()`, sb);
    assert.equal(stSword.hasGoal, true);
    assert.equal(stSword.bossSource.bossId, 'kurt');
    assert.equal(stSword.bossSource.sigilHave, 28);
    assert.equal(stSword.bossSource.sigilCost, 60, '克特之劍真實印記成本應為 60');
    assert.equal(stSword.bossSource.canExchange, false, '28 / 60 不應誤報可兌換');
    assert.ok(stSword.sources.length > 0, '克特之劍應有掉落來源');
    assert.ok(stSword.sources.some((s) => s.label.includes('0.1%')), '克特之劍掉率應為 0.1%（不可放大 100 倍）');
    assert.equal(stSword.sources.some((s) => s.label.includes('10%')), false);

    // 3. 克特頭盔：真實印記成本 = 24、掉率 1%（非 100%）、28 枚可兌換；標記已兌換後不再顯示可兌換
    vm.runInContext(`window.MOD_ASSISTANT.setWishlistGoal('hlm_kurt')`, sb);
    const stHelm = vm.runInContext(`window.MOD_ASSISTANT.getWishlistGoalStatus()`, sb);
    assert.equal(stHelm.bossSource.bossId, 'kurt');
    assert.equal(stHelm.bossSource.sigilCost, 24);
    assert.equal(stHelm.bossSource.canExchange, true);
    assert.ok(stHelm.sources.some((s) => s.label.includes('1%')), '克特頭盔掉率應為 1%');
    assert.equal(stHelm.sources.some((s) => s.label.includes('100%')), false);

    // 原版真實格式為陣列：exchanged: { kurt: ['hlm_kurt'] }
    vm.runInContext(`player.modBossSigils.exchanged.kurt = ['hlm_kurt'];`, sb);
    const stHelmEx = vm.runInContext(`window.MOD_ASSISTANT.getWishlistGoalStatus()`, sb);
    assert.equal(stHelmEx.bossSource.exchanged, true, '真實陣列格式 exchanged.kurt = [hlm_kurt] 應判為已兌換');
    assert.equal(stHelmEx.bossSource.canExchange, false, '已兌換後不可再顯示可兌換');

    // 4. 共用倉庫已有克特頭盔 → 應判為已入手（warehouse）
    const stWh = vm.runInContext(`window.MOD_ASSISTANT.getWishlistGoalStatus({ warehouseItems: [{ id: 'hlm_kurt', en: 0 }] })`, sb);
    assert.equal(stWh.acquired, true);
    assert.equal(stWh.acquiredIn, 'warehouse');

    // 5. 武士刀（wpn_katana）：非印記兌換品不可誤報印記進度，且地圖名不可為空
    vm.runInContext(`window.MOD_ASSISTANT.setWishlistGoal('wpn_katana')`, sb);
    const stKatana = vm.runInContext(`window.MOD_ASSISTANT.getWishlistGoalStatus()`, sb);
    assert.equal(stKatana.bossSource, null, '武士刀不可誤報討伐殿堂印記進度');
    assert.ok(stKatana.sources.length > 0 && stKatana.sources.some((s) => s.mapName && s.mapName.length > 0), '武士刀應反查到真實地圖名稱');

    // 6. 同槽刪角重創同名同職（enSeed 不同、或 enSeed 為空字串改比對 createdAt）不可繼承舊目標
    vm.runInContext(`player = { cls: 'knight', name: '亞丁騎士', lv: 1, enSeed: 99999, eq: {}, inv: [] };`, sb);
    const stReborn = vm.runInContext(`window.MOD_ASSISTANT.getWishlistGoalStatus()`, sb);
    assert.equal(stReborn.hasGoal, false, '同槽刪角重創（enSeed 不同）不可繼承舊角色心願目標');

    vm.runInContext(`player = { cls: 'knight', name: '亞丁騎士', lv: 1, enSeed: '', createdAt: 1111, eq: {}, inv: [] };`, sb);
    vm.runInContext(`window.MOD_ASSISTANT.setWishlistGoal('wpn_katana')`, sb);
    vm.runInContext(`player = { cls: 'knight', name: '亞丁騎士', lv: 1, enSeed: '', createdAt: 2222, eq: {}, inv: [] };`, sb);
    const stRebornEmptySeed = vm.runInContext(`window.MOD_ASSISTANT.getWishlistGoalStatus()`, sb);
    assert.equal(stRebornEmptySeed.hasGoal, false, 'enSeed 為空字串時應回退 createdAt，重創不可繼承舊目標');

    // 7. 原型污染與非法 JSON 注入防護（絕不可拋 TypeError）
    const rBadObj = vm.runInContext(`window.MOD_ASSISTANT.setWishlistGoal({ toString: 0 })`, sb);
    assert.equal(rBadObj.ok, false);
    const rProto = vm.runInContext(`window.MOD_ASSISTANT.setWishlistGoal('constructor')`, sb);
    assert.equal(rProto.ok, false);
    store.setItem('mod_wishlist_goal_v1__slot_3_knight_亞丁騎士_99999', JSON.stringify({ itemId: { toString: 0 } }));
    const stPoison = vm.runInContext(`window.MOD_ASSISTANT.getWishlistGoalStatus()`, sb);
    assert.equal(stPoison.hasGoal, false, '非法 itemId 物件應安全降級不拋錯');

    // 8. 沙盒全隔離與在地用語檢查
    assert.equal(SandboxRules.isGameStateKey('mod_wishlist_goal_v1__slot_3_knight_亞丁騎士_10001'), true);
    assert.equal(Assistant.containsForbiddenTerm(JSON.stringify(stSword)), false);
});

test('v6.3.0 戰利品一眼辨升級（真實 DB.items + enhanceCap + WH_NO_STORE）：耳環、持弓臂甲、禁詛咒/超強化/鎖定/遺物/禁存、分身槽號與快取', () => {
    const sb = createRealDataVm(makeMemStorage());
    const realItems = vm.runInContext(`DB.items`, sb);
    const realCap = vm.runInContext(`enhanceCap`, sb);
    const realNoStore = vm.runInContext(`typeof WH_NO_STORE !== 'undefined' ? WH_NO_STORE : []`, sb);

    // 找出真實一般耳環（slot: 'ear' 且非遺物、可強化）、真實臂甲（armguard: true）、真實弓與真實遺物武器
    const earId = Object.keys(realItems).find((id) => realItems[id] && realItems[id].slot === 'ear' && !realItems[id].cursed && !realItems[id].relic && !realItems[id].noEnhance && (!realItems[id].req || realItems[id].req === 'all' || (Array.isArray(realItems[id].req) && realItems[id].req.includes('elf'))));
    const armguardId = Object.keys(realItems).find((id) => realItems[id] && realItems[id].slot === 'shield' && realItems[id].armguard && !realItems[id].cursed && !realItems[id].relic && (!realItems[id].req || realItems[id].req === 'all' || (Array.isArray(realItems[id].req) && realItems[id].req.includes('elf'))));
    // 找出高攻擊弓讓妖精本尊武器分數明顯高於 +5 武士刀，以便測出「適合分身騎士」
    const bowId = Object.keys(realItems).find((id) => realItems[id] && realItems[id].type === 'wpn' && realItems[id].isBow && (realItems[id].dmgS || 0) >= 8 && (!realItems[id].req || realItems[id].req === 'all' || String(realItems[id].req).includes('elf'))) || Object.keys(realItems).find((id) => realItems[id] && realItems[id].type === 'wpn' && realItems[id].isBow);
    const relicWpnId = Object.keys(realItems).find((id) => realItems[id] && realItems[id].type === 'wpn' && realItems[id].relic && !realItems[id].cursed && (!realItems[id].req || realItems[id].req === 'all' || String(realItems[id].req).includes('knight')));
    assert.ok(earId, '真實 DB 應存在 slot === ear 的耳環');
    assert.ok(armguardId, '真實 DB 應存在 armguard === true 的臂甲');
    assert.ok(bowId, '真實 DB 應存在弓類武器');
    assert.ok(relicWpnId, '真實 DB 應存在騎士可用遺物武器');

    const accWithStatsId = Object.keys(realItems).find((id) => realItems[id] && realItems[id].type === 'acc' && (realItems[id].slot === 'amulet' || realItems[id].slot === 'belt' || realItems[id].slot === 'neck') && !realItems[id].relic && ((realItems[id].str || 0) + (realItems[id].dex || 0) + (realItems[id].con || 0) + (realItems[id].int || 0) + (realItems[id].wis || 0) + (realItems[id].mhp || 0)) > 0);
    assert.ok(accWithStatsId, '真實 DB 應存在具六維或血量之飾品');
    const accSlot = realItems[accWithStatsId].slot;

    const elfPlayer = {
        cls: 'elf', name: '妖精本尊', lv: 80, classicMode: false,
        eq: {
            wpn: { uid: 'ew1', id: bowId, en: 10 },
            helm: { uid: 'eh1', id: 'hlm_kurt', en: 7 },
            [accSlot]: { uid: 'en1', id: accWithStatsId, en: 5 },
            armor: { uid: 'ea1', id: 'arm_tunic', en: 0, bless: 'cursed' } // 身上穿戴真實詛咒裝不可被推薦替換
        },
        inv: [
            { uid: 'u_ear', id: earId, en: 3 },
            { uid: 'u_armg', id: armguardId, en: 4 },
            { uid: 'u_cursed_real', id: 'hlm_kurt', en: 9, bless: 'cursed' }, // 原版真實詛咒欄位 bless === 'cursed'
            { uid: 'u_cursed_wpn', id: 'wpn_katana', en: 9, bless: 'cursed' }, // 也不得推給分身
            { uid: 'u_replace_cursed_slot', id: 'arm_kurt', en: 9 }, // 對應 armor 欄已穿詛咒裝，不得推薦替換
            { uid: 'u_same_neck', id: accWithStatsId, en: 5 }, // 與身上同款同強化飾品，評分須對稱零增益
            { uid: 'u_lower_neck', id: accWithStatsId, en: 4 }, // 低強化同款飾品更不可標升級
            { uid: 'u_overcap_ear', id: earId, en: 6 }, // 飾品真實上限為 +5，+6 超強化必排除
            { uid: 'u_knight_ok', id: 'wpn_katana', en: 5 },
            { uid: 'u_knight_lock', id: 'wpn_katana', en: 5, lock: true },
            { uid: 'u_knight_relic', id: relicWpnId, en: 5 }
        ]
    };
    const origEq = JSON.stringify(elfPlayer.eq);
    const origInv = JSON.stringify(elfPlayer.inv);

    const knightAlt = {
        p: { cls: 'knight', name: null, lv: 75, classicMode: false, eq: { wpn: { uid: 'kw1', id: 'wpn_dagger', en: 0 } }, inv: [] }
    };

    const res = Legion.evaluateBagItemUpgrades({
        player: elfPlayer,
        currentSlot: 1,
        classicMode: false,
        dbItems: realItems,
        enhanceCap: realCap,
        whNoStore: [...realNoStore, 'wpn_nostore_fake'],
        readSlot: (s) => (s === 2 ? knightAlt : null)
    });

    assert.equal(res.ok, true);
    assert.equal(res.byUid.u_ear?.tag, 'self', '真實 slot:ear 耳環應標記本尊升級');
    assert.equal(res.byUid.u_armg?.tag, 'self', '妖精持弓時真實 armguard 臂甲應標記本尊升級');
    assert.equal(res.byUid.u_cursed_real, undefined, '原版 bless:cursed 詛咒裝絕不可推薦給本尊');
    assert.equal(res.byUid.u_cursed_wpn, undefined, '原版 bless:cursed 詛咒裝絕不可推薦給分身');
    assert.equal(res.byUid.u_replace_cursed_slot?.tag !== 'self', true, '身上已穿戴 bless:cursed 詛咒裝之欄位不可推薦本尊替換');
    assert.equal(res.byUid.u_same_neck?.tag !== 'self', true, '同款同強化飾品評分須對稱，絕不可誤標本尊升級');
    assert.equal(res.byUid.u_lower_neck?.tag !== 'self', true, '較低強化同款飾品絕不可誤標本尊升級');
    assert.equal(res.byUid.u_overcap_ear, undefined, '超過真實 enhanceCap(+5) 之 +6 飾品不可標記升級');
    assert.equal(res.byUid.u_knight_ok?.tag, 'alt', '一般武士刀應標記適合分身騎士');
    assert.ok(res.byUid.u_knight_ok.label.includes('槽2'), '分身標籤應含槽號避免同名同職撞名');
    assert.equal(res.byUid.u_knight_lock, undefined, '已鎖定裝備不可推給分身');
    assert.equal(res.byUid.u_knight_relic, undefined, '遺物裝備不可推給分身');

    // 驗證 whNoStore 攔截
    const resNoStore = Legion.evaluateBagItemUpgrades({
        player: elfPlayer,
        currentSlot: 1,
        classicMode: false,
        dbItems: realItems,
        enhanceCap: realCap,
        whNoStore: ['wpn_katana'],
        readSlot: (s) => (s === 2 ? knightAlt : null)
    });
    assert.equal(resNoStore.byUid.u_knight_ok, undefined, '在 WH_NO_STORE 清單內之裝備不可推給分身');

    assert.equal(JSON.stringify(elfPlayer.eq), origEq, '100% 唯讀不可修改 player.eq');
    assert.equal(JSON.stringify(elfPlayer.inv), origInv, '100% 唯讀不可修改 player.inv');

    // 原版多欄飾品防重複規則（對齊 js/08-items-equip.js）：同款戒指限 2 顆、同名耳環不可並戴、唯一裝限 1 件，且較高強化仍可替換同款低強化
    const normalRingId = Object.keys(realItems).find((id) => realItems[id] && realItems[id].slot === 'ring' && !realItems[id].unique && !realItems[id].relic && !realItems[id].noEnhance && !realItems[id].cursed);
    const uniqueRingId = Object.keys(realItems).find((id) => realItems[id] && realItems[id].slot === 'ring' && realItems[id].unique && !realItems[id].relic && !realItems[id].cursed);
    assert.ok(normalRingId, '真實 DB 應存在一般可強化戒指');
    assert.ok(uniqueRingId, '真實 DB 應存在 unique 唯一戒指');

    const dupPlayer = {
        cls: 'knight', name: '飾品規則騎士', lv: 85, classicMode: false,
        eq: {
            ring1: { uid: 'dr1', id: normalRingId, en: 5 },
            ring2: { uid: 'dr2', id: normalRingId, en: 3 },
            ring3: { uid: 'dr3', id: uniqueRingId, en: 0 },
            // ring4 空欄，ear2 空欄
            ear1: { uid: 'de1', id: earId, en: 3 }
        },
        inv: [
            { uid: 'bag_ring_same3', id: normalRingId, en: 3 }, // 已有 2 顆同款（+5/+3），+3 不可插空欄 ring4 也比現有不強
            { uid: 'bag_ring_up5', id: normalRingId, en: 5 }, // 正向案例：+5 可替換 ring2 的 +3（不可填空欄 ring4）
            { uid: 'bag_unique_dup', id: uniqueRingId, en: 0 }, // 唯一裝已穿在 ring3，不可填 ring4
            { uid: 'bag_ear_same3', id: earId, en: 3 }, // ear1 已有同名耳環 +3，不可插空欄 ear2
            { uid: 'bag_ear_up5', id: earId, en: 5 } // 正向案例：+5 可替換 ear1 的 +3（不可填 ear2）
        ]
    };
    const resDup = Legion.evaluateBagItemUpgrades({
        player: dupPlayer,
        currentSlot: 1,
        classicMode: false,
        dbItems: realItems,
        enhanceCap: realCap,
        readSlot: () => null
    });
    assert.equal(resDup.byUid.bag_ring_same3, undefined, '已穿 2 顆同款戒指時，+3 同款不可誤報升級到空欄 ring4');
    assert.equal(resDup.byUid.bag_ring_up5?.tag, 'self', '正向案例：+5 同款戒指應可替換較低強化的 ring2 (+3)');
    assert.equal(resDup.byUid.bag_ring_up5?.slot, 'ring2', '替換目標欄應為 ring2 而非空欄 ring4');
    assert.equal(resDup.byUid.bag_unique_dup, undefined, '已穿唯一戒指時，同款唯一裝不可誤報升級到空欄');
    assert.equal(resDup.byUid.bag_ear_same3, undefined, 'ear1 已有同名耳環時，同級耳環不可誤報升級到空欄 ear2');
    assert.equal(resDup.byUid.bag_ear_up5?.tag, 'self', '正向案例：+5 同名耳環應可替換較低強化的 ear1 (+3)');
    assert.equal(resDup.byUid.bag_ear_up5?.slot, 'ear1', '替換目標欄應為 ear1 而非空欄 ear2');
});

test('v6.3.0 UI 接線守門：背包主動補載 legion 模組、助手保留搜尋與下拉選單焦點防重置', () => {
    const wbSrc = readFileSync(join(ROOT, 'mod', 'mod-workbench.js'), 'utf8');
    const wmSrc = readFileSync(join(ROOT, 'ui', 'l1-window-manager.js'), 'utf8');
    assert.match(wbSrc, /ensureTabModuleLoaded\('legion',\s*false\)/, '直接開啟背包分頁時須主動補載 MOD_LEGION_PREP 模組以顯示升級徽章');
    assert.match(wmSrc, /id="l1-wish-search"/, '追裝目標須提供搜尋框以篩選大量真實裝備');
    assert.match(wmSrc, /wishPickId/, '助手須保存下拉選擇值避免重繪歸零');
    assert.match(wmSrc, /interactingWish/, '背景刷新須在聚焦搜尋框或下拉選單時暫緩整段重寫');
});
