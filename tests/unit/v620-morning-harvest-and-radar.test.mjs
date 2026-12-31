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

function makeMemStorage(seed) {
    const map = new Map(Object.entries(seed || {}));
    return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { map.set(String(k), String(v)); },
        removeItem(k) { map.delete(String(k)); }
    };
}

test('v6.2.1 晨間收菜（VM 頂層 let currentSlot / const DB 真實作用域）：{n,cnt,c} 排序、potion_heal、防短紀錄覆蓋與無虛構 200 格警示', () => {
    const now = 1700000000000;
    const store = makeMemStorage({
        afk_hist_3: JSON.stringify([
            // 整晚 8 小時代表性掛機
            {
                closeTs: now - 9 * 3600000,
                loginTs: now - 1 * 3600000,
                realMs: 8 * 3600000,
                settledMs: 8 * 3600000,
                capped: false,
                died: true,
                map: '龍之谷地監 3F',
                exp: 485000,
                gold: 132000,
                lv: 1,
                kills: [{ n: '黑騎士', cnt: 320 }, { n: '思克巴', cnt: 80 }],
                items: [
                    { n: '普通皮革', cnt: 99, c: 'c-common' },
                    { n: '鐵礦', cnt: 88, c: 'c-common' },
                    { n: '木頭', cnt: 77, c: 'c-common' },
                    { n: '石塊', cnt: 66, c: 'c-common' },
                    { n: '布料', cnt: 55, c: 'c-common' },
                    { n: '克特頭盔', cnt: 1, c: 'c-legend' },
                    { n: '祝福武卷', cnt: 1, c: 'c-epic' }
                ]
            },
            // 剛才重整的 30 秒短紀錄：不應蓋掉上面整晚 8 小時戰報！
            {
                closeTs: now - 30000,
                loginTs: now,
                realMs: 30000,
                settledMs: 30000,
                map: '說話之島',
                exp: 100,
                gold: 50,
                lv: 0,
                items: [],
                kills: [{ n: '史萊姆', cnt: 2 }]
            }
        ])
    });

    // 在獨立 VM 內以頂層 let currentSlot / const DB 模擬瀏覽器真實作用域（不掛上 window.currentSlot）
    const assistantSrc = readFileSync(join(ROOT, 'mod', 'mod-assistant.js'), 'utf8');
    const sb = {
        console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp,
        localStorage: store
    };
    sb.window = sb;
    sb.globalThis = sb;
    vm.createContext(sb);
    vm.runInContext(`
        let currentSlot = 3;
        const DB = { items: {} };
        let player = {
            cls: 'knight', lv: 76,
            inv: Array.from({ length: 260 }, (_, i) => ({ id: 'misc_' + i, cnt: 1 })).concat([{ id: 'potion_heal', cnt: 500 }]),
            modBossIntel: { dk: 2 }
        };
    `, sb);
    vm.runInContext(assistantSrc, sb);
    const res = vm.runInContext(`window.MOD_ASSISTANT.buildMorningHarvestSummary({ nowMs: ${now} })`, sb);

    assert.equal(res.hasReport, true, '必須正確讀到頂層 let currentSlot = 3 的歷史');
    assert.equal(res.mapName, '龍之谷地監 3F', '30 秒短紀錄不可覆蓋 8 小時整晚戰報');
    assert.equal(res.highlightDrops[0].name, '克特頭盔', '應以真實 c-legend 品階將 1 件傳說裝排在第 1，不被 99 件雜物擠掉');
    assert.equal(res.highlightDrops[1].name, '祝福武卷', 'c-epic 應排在第 2');
    assert.equal(res.alerts.some((a) => a.id === 'low_pot'), false, '持有 500 瓶 potion_heal 絕不可誤報低藥水');
    assert.equal(res.alerts.some((a) => a.id === 'bag_full'), false, '不可再出現虛構 200 格上限爆滿警示');
    assert.ok(res.alerts.some((a) => a.id === 'died'), '陣亡警示須保留');
    assert.equal(res.quickActions[0].target, 'lazy:safe');
    assert.equal(Assistant.containsForbiddenTerm(JSON.stringify(res)), false);

    // P2-b：6 天前的 8 小時舊紀錄不應蓋掉近 24h 內剛完成的 4 分鐘新紀錄
    const staleStore = makeMemStorage({
        afk_hist_3: JSON.stringify([
            { closeTs: now - 6 * 86400000, loginTs: now - 6 * 86400000 + 8 * 3600000, realMs: 8 * 3600000, settledMs: 8 * 3600000, map: '六天前舊地圖', exp: 999999, gold: 999999, lv: 0, items: [], kills: [] },
            { closeTs: now - 240000, loginTs: now, realMs: 240000, settledMs: 240000, map: '剛打完新地圖', exp: 5000, gold: 1200, lv: 0, items: [], kills: [] }
        ])
    });
    const staleRes = Assistant.buildMorningHarvestSummary({ player: { cls: 'knight', inv: [{ id: 'potion_heal', cnt: 100 }] }, currentSlot: 3, storage: staleStore, nowMs: now });
    assert.equal(staleRes.mapName, '剛打完新地圖', '超過 24 小時的舊長紀錄不可蓋過剛完成的新紀錄');
});

test('v6.2.1 全軍團離線雷達：potion_heal、原版傭兵陣列結構、afk_map_<slot> 與 SecurityError 防護', () => {
    const now = 1700000000000;
    const slotData = {
        1: { p: { cls: 'prince', name: '亞丁王族', lv: 82, classicMode: false, inv: [{ id: 'potion_heal', cnt: 200 }] }, ms: { current: 'zone_33' } },
        2: { p: { cls: 'knight', name: '斷水騎士', lv: 75, classicMode: false, inv: [{ id: 'potion_strong', cnt: 8 }] }, ms: { current: 'zone_15' } },
        3: { p: { cls: 'elf', name: '滿掛妖精', lv: 78, classicMode: false, inv: [{ id: 'potion_ult', cnt: 150 }] }, ms: { current: 'town_talking' } },
        4: { p: { cls: 'mage', name: '回村法師', lv: 70, classicMode: false, inv: [{ id: 'potion_heal', cnt: 100 }] }, ms: { current: 'town_giran' } },
        5: { p: { cls: 'darkelf', name: '受僱黑妖', lv: 72, classicMode: false, inv: [] }, ms: { current: 'town_kent' } }
    };
    const storage = makeMemStorage({
        afk_ts_2: String(now - 2 * 3600000),
        afk_ts_3: String(now - 25 * 3600000),
        afk_map_3: 'zone_22', // afk_map_3 優先於存檔 ms.current
        afk_ts_4: String(now - 5 * 3600000)
    });

    const radar = Legion.computeLegionOfflineRadar({
        player: slotData[1].p,
        currentSlot: 1,
        currentMapId: 'zone_33',
        classicMode: false,
        nowMs: now,
        storage,
        // 原版傭兵陣列結構：{ sourceSlot, employerSlot, employerName }
        mercRegistry: [{ sourceSlot: 5, employerSlot: 1, employerName: '亞丁王族' }],
        readSlot: (s) => slotData[s] || null
    });

    assert.equal(radar.ok, true);
    assert.equal(radar.needAttentionCount, 2, '僅斷水騎士＋回村法師為 danger，受僱黑妖與滿掛妖精不誤報');
    assert.equal(radar.readyHarvestCount, 1);
    const elfRow = radar.rows.find((r) => r.name === '滿掛妖精');
    assert.equal(elfRow.severity, 'ready', 'afk_map_3 為野外且持 150 瓶 potion_ult，應判 ready 待收菜');
    const hiredRow = radar.rows.find((r) => r.name === '受僱黑妖');
    assert.equal(hiredRow.severity, 'ok', '原版陣列結構之受僱傭兵不可誤判 danger');

    // SecurityError 防護：storage.getItem 拋錯時不崩潰
    const throwingStorage = { getItem() { throw new Error('SecurityError'); } };
    const safeRes = Legion.computeLegionOfflineRadar({
        player: slotData[1].p, currentSlot: 1, currentMapId: 'zone_33', classicMode: false,
        nowMs: now, storage: throwingStorage, readSlot: (s) => slotData[s] || null
    });
    assert.equal(safeRes.ok, true);
});

test('v6.2.1 切角安全閘門（GPT P0-1/P0-2 & Opus P1-4）：RPG／離線結算／沙盒／失鎖一律攔截，載入錯置角色不誤報成功', () => {
    const baseDeps = {
        currentSlot: 1,
        player: { cls: 'prince', name: '亞丁王族' },
        readSlot: (s) => (s === 2 ? { p: { cls: 'knight', name: '目標騎士' } } : null),
        returnToCharacterSelect: () => true,
        loadSelectSlot: () => {},
        loadEnterSelected: () => true,
        checkWriter: () => ({ ok: true })
    };

    assert.equal(Legion.switchToSlotSafely(2, Object.assign({}, baseDeps, { modeCtrl: { isRpgActive: () => true } })).reason, 'rpg_active');
    assert.equal(Legion.switchToSlotSafely(2, Object.assign({}, baseDeps, { afk: { busy: () => true } })).reason, 'offline_settling');
    assert.equal(Legion.switchToSlotSafely(2, Object.assign({}, baseDeps, { catchupActive: () => true })).reason, 'offline_settling');
    assert.equal(Legion.switchToSlotSafely(2, Object.assign({}, baseDeps, { sandboxRules: { isActive: () => true } })).reason, 'sandbox_active');
    assert.equal(Legion.switchToSlotSafely(2, Object.assign({}, baseDeps, { runtime: { canWriteNow: () => ({ ok: false, reason: 'not_active_writer' }) } })).reason, 'not_active_writer');

    // GPT P0-2A：目標槽資料不可讀時直接拒切
    const unreadRes = Legion.switchToSlotSafely(2, Object.assign({}, baseDeps, { readSlot: () => null, runtime: { canWriteNow: () => ({ ok: true }) } }));
    assert.equal(unreadRes.ok, false);
    assert.equal(unreadRes.reason, 'target_slot_unreadable');

    // GPT P0-2B：同名同職但 player 物件參考未替換（載入失敗殘留舊物件）→ 必須攔截 switch_verify_failed
    let simSlotSame = 1;
    const oldSamePlayer = { cls: 'knight', name: '同名騎士' };
    const sameRefRes = Legion.switchToSlotSafely(2, {
        get currentSlot() { return simSlotSame; },
        player: oldSamePlayer,
        readSlot: (s) => (s === 2 ? { p: { cls: 'knight', name: '同名騎士' } } : null),
        returnToCharacterSelect: () => true,
        loadSelectSlot: () => {},
        loadEnterSelected: () => { simSlotSame = 2; return true; },
        runtime: { canWriteNow: () => ({ ok: true }) }
    });
    assert.equal(sameRefRes.ok, false);
    assert.equal(sameRefRes.reason, 'switch_verify_failed');

    // P0-2：模擬 loadGame 失敗但已改 currentSlot=2、player 卻殘留舊角色（prince）→ 必須攔截 switch_verify_failed
    let simSlot = 1;
    const mismatchDeps = {
        get currentSlot() { return simSlot; },
        player: { cls: 'prince', name: '亞丁王族' }, // 載入失敗，仍是舊角色！
        readSlot: (s) => (s === 2 ? { p: { cls: 'knight', name: '目標騎士' } } : null),
        returnToCharacterSelect: () => true,
        loadSelectSlot: () => {},
        loadEnterSelected: () => { simSlot = 2; return true; },
        runtime: { canWriteNow: () => ({ ok: true }) }
    };
    const rMis = Legion.switchToSlotSafely(2, mismatchDeps);
    assert.equal(rMis.ok, false);
    assert.equal(rMis.reason, 'switch_verify_failed');

    // Opus P1-2 & P2-a 靜態守門：補載完成必須呼叫 refreshAssistantBadgeAndBody(true)，且手機 onClose 須 remove()
    const wmSrc = readFileSync(join(ROOT, 'ui', 'l1-window-manager.js'), 'utf8');
    assert.equal(wmSrc.includes('refreshAssistantLive'), false, '不可呼叫未定義的 refreshAssistantLive');
    assert.ok(wmSrc.includes('refreshAssistantBadgeAndBody(true)'), '補載完成須呼叫 refreshAssistantBadgeAndBody(true)');
    assert.ok(wmSrc.includes('fbModal.remove()'), '手機後備視窗 onClose 須呼叫 fbModal.remove() 防連點兩次');
});
