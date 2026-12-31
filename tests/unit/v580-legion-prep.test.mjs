import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BAG_CORE = require('../../mod/mod-bag-core.js');
const EQUIP_PRESETS = require('../../mod/mod-equip-presets.js');
const LEGION_PREP = require('../../mod/mod-legion-prep.js');

// 在 Node 測試環境補掛全域互通指標
globalThis.MOD_BAG_CORE = BAG_CORE;
globalThis.MOD_EQUIP_PRESETS = EQUIP_PRESETS;

function loadRealDbItems() {
    const src = fs.readFileSync('js/00-data.js', 'utf8');
    const ctx = { window: {}, console };
    vm.runInNewContext(src + '\nthis.__ITEMS = DB.items;', ctx);
    return ctx.__ITEMS;
}

const DB_ITEMS = loadRealDbItems();

test('v5.8.0: 軍團總覽唯讀掃描、動作建議與保護過濾（遺物／鎖定／詛咒／超強化絕不誤搬）', () => {
    const mockSlots = {
        4: {
            p: {
                name: '主帳王族', cls: 'royal', lv: 85, gold: 300000000, classicMode: false,
                eq: { wpn: { id: 'wpn_longsword', en: 9, uid: 'eq_r1' } },
                inv: [
                    { id: 'tsh_tshirt', en: 7, uid: 'inv_good_tshirt' },          // 合法升級裝
                    { id: 'tsh_tshirt', en: 9, lock: true, uid: 'inv_locked' },    // 鎖定品：必須略過
                    { id: 'tsh_tshirt', en: 9, bless: 'cursed', uid: 'inv_cursed' }, // 詛咒品：必須略過
                    { id: 'tsh_tshirt', en: 20, uid: 'inv_overcap' },              // 超過強化上限(+15)：必須略過防假紅與夾擠損失
                    { id: 'tsh_tshirt', en: 9, relic: true, uid: 'inv_relic' }     // 遺物：預設必須略過
                ]
            },
            ms: { current: 'town_giran' }
        },
        6: {
            p: {
                name: '分身幻術', cls: 'illusion', lv: 84, gold: 800000, classicMode: false,
                eq: {
                    tshirt: { id: 'tsh_tshirt', en: 0, uid: 'alt_ts0' },
                    helm: { id: 'hlm_icequeen_charm', en: 0, uid: 'alt_hm0' },
                    boots: { id: 'bot_icequeen_charm', en: 0, uid: 'alt_bt0' }
                },
                inv: []
            },
            ms: { current: 'dragon_valley' }
        }
    };

    const ov = LEGION_PREP.scanLegionOverview({
        player: mockSlots[4].p,
        currentSlot: 4,
        currentMap: 'town_giran',
        dbItems: DB_ITEMS,
        readSlot: (s) => mockSlots[s] || null,
        mercRegistry: {},
        force: true
    });
    assert.equal(ov.ok, true);
    assert.equal(ov.roles.length, 2);
    assert.equal(ov.roles[0].slot, 4);
    assert.equal(ov.roles[0].advice.kind, 'town', '停在村莊應優先提示無離線收益');
    assert.equal(ov.roles[1].slot, 6);
    assert.equal(ov.roles[1].plusZeroCount, 3, '應精準統計分身身上 +0 非遺物裝備數量');
    assert.equal(ov.roles[1].advice.kind, 'gear', '身上有 3 件 +0 應提示待升級');

    const up = LEGION_PREP.computeCrossRoleUpgrades(6, {
        player: mockSlots[4].p,
        currentSlot: 4,
        targetPlayer: mockSlots[6].p,
        warehouse: { items: [], gold: 0 },
        dbItems: DB_ITEMS
    });
    assert.equal(up.ok, true);
    assert.equal(up.upgrades.length, 1, '只應挑出合法且未受保護的那 1 件 +7 內衣');
    assert.equal(up.upgrades[0].itemUid, 'inv_good_tshirt');
    assert.equal(up.skippedProtected.locked, 1);
    assert.equal(up.skippedProtected.cursed, 1);
    assert.equal(up.skippedProtected.overCap, 1);
    assert.equal(up.skippedProtected.relic, 1);
});

test('v5.8.0: 兩段式倉庫搬移＋換穿 100% 物品守恆與防呆（非村莊／沙盒／提交失敗全拒回滾）', async () => {
    const mainP = {
        name: '王族', cls: 'royal', lv: 85, gold: 100000, dead: false,
        eq: {},
        inv: [
            { id: 'tsh_tshirt', en: 7, uid: 'u_ts7' },
            { id: 'hlm_oasis', en: 6, uid: 'u_hm6' },
            { id: 'bot_icequeen_charm', en: 9, lock: true, uid: 'u_locked' }
        ]
    };
    const altP = {
        name: '黑妖', cls: 'dark', lv: 84, gold: 50000, dead: false,
        eq: {
            tshirt: { id: 'tsh_tshirt', en: 0, uid: 'alt_old_ts' },
            helm: { id: 'hlm_oasis', en: 0, uid: 'alt_old_hm' }
        },
        inv: []
    };
    const wh = { items: [], gold: 0 };

    // 1. 野外非安全區禁止送倉
    const fieldRes = LEGION_PREP.depositItemsToWarehouse(['u_ts7'], {
        player: mainP, currentMap: 'dragon_valley', dbItems: DB_ITEMS,
        loadWarehouse: () => wh, whTxnSnapshot: () => ({}), whTxnCommit: () => true
    });
    assert.equal(fieldRes.ok, false);
    assert.equal(fieldRes.reason, 'not_in_town');

    // 2. 沙盒模式嚴格禁止送倉
    const sbRes = LEGION_PREP.depositItemsToWarehouse(['u_ts7'], {
        player: mainP, currentMap: 'town_giran', dbItems: DB_ITEMS,
        isSandboxActive: () => true,
        loadWarehouse: () => wh, whTxnSnapshot: () => ({}), whTxnCommit: () => true
    });
    assert.equal(sbRes.ok, false);
    assert.equal(sbRes.reason, 'sandbox_readonly');

    // 3. 階段 A：本尊在安全區送倉（含鎖定品自動略過，件數嚴格守恆）
    const totalBeforeAll = mainP.inv.length + wh.items.length + altP.inv.length + Object.keys(altP.eq).length;
    const depRes = LEGION_PREP.depositItemsToWarehouse(['u_ts7', 'u_hm6', 'u_locked'], {
        player: mainP, currentMap: 'town_giran', dbItems: DB_ITEMS,
        loadWarehouse: () => wh,
        whTxnSnapshot: () => ({ inv: JSON.parse(JSON.stringify(mainP.inv)), wh: JSON.parse(JSON.stringify(wh.items)) }),
        whTxnCommit: () => true
    });
    assert.equal(depRes.ok, true);
    assert.equal(depRes.movedCount, 2, '鎖定品應略過，僅送出 2 件合法升級裝');
    assert.equal(mainP.inv.length, 1);
    assert.equal(wh.items.length, 2);

    // 4. 階段 B：切換至分身本人從共用倉庫取出並原子換穿
    const wdRes = await LEGION_PREP.withdrawAndEquipFromWarehouse([
        { slot: 'tshirt', itemUid: 'u_ts7' },
        { slot: 'helm', itemUid: 'u_hm6' }
    ], {
        player: altP, currentMap: 'town_giran', dbItems: DB_ITEMS,
        loadWarehouse: () => wh,
        whTxnSnapshot: () => ({ inv: JSON.parse(JSON.stringify(altP.inv)), wh: JSON.parse(JSON.stringify(wh.items)) }),
        whTxnCommit: () => true,
        equipPresetsApi: EQUIP_PRESETS,
        runItemTransaction: async (_label, fn) => { const f = typeof _label === 'function' ? _label : fn; await f(); return { ok: true }; },
        saveGame: () => true,
        recomputeStats: () => {}
    });
    assert.equal(wdRes.ok, true);
    assert.equal(wdRes.withdrawnCount, 2);
    assert.equal(wdRes.equippedOk, true);
    assert.equal(altP.eq.tshirt.en, 7, '分身應已換穿 +7 內衣');
    assert.equal(altP.eq.helm.en, 6, '分身應已換穿 +6 頭盔');
    assert.equal(altP.inv.length, 2, '分身原本的 2 件 +0 舊裝應安全退回背包');
    assert.equal(wh.items.length, 0);
    const totalAfterAll = mainP.inv.length + wh.items.length + altP.inv.length + Object.keys(altP.eq).length;
    assert.equal(totalAfterAll, totalBeforeAll, '全流程結束後全帳號總件數必須 100% 守恆');
});

test('v5.8.0: 每王裝備方案記憶（預選記憶方案、不自動換回、沙盒拒寫、SIG1 序列化安全）', () => {
    const p = { cls: 'royal', lv: 84, eq: {}, inv: [] };
    const defPref = EQUIP_PRESETS.getPreferredPresetIdForBoss('antaras', p);
    assert.equal(defPref.presetId, 'earth');
    assert.equal(defPref.isRemembered, false);

    // 沙盒中拒絕寫入記憶
    const sbMem = EQUIP_PRESETS.rememberBossPreset('antaras', 'mr', { player: p, isSandboxActive: () => true });
    assert.equal(sbMem.ok, false);
    assert.equal(sbMem.reason, 'sandbox_readonly');

    // 正常記住該王改用高魔防套
    let savedCnt = 0;
    const okMem = EQUIP_PRESETS.rememberBossPreset('antaras', 'mr', { player: p, saveGame: () => { savedCnt++; } });
    assert.equal(okMem.ok, true);
    assert.equal(savedCnt, 1);

    // 模擬 SIG1 JSON 往返
    const reloaded = JSON.parse(JSON.stringify(p));
    const afterPref = EQUIP_PRESETS.getPreferredPresetIdForBoss('antaras', reloaded);
    assert.equal(afterPref.presetId, 'mr');
    assert.equal(afterPref.isRemembered, true);
});

test('v5.8.0: 7 份真實存檔跨角色升級實測（如有安裝 .testdata）與架構衛生守門', (t) => {
    // 架構守門：index.html <script> 仍 <= 75，且新模組零 Emoji、零台灣禁用詞
    const idxHtml = fs.readFileSync('index.html', 'utf8');
    const scriptCount = (idxHtml.match(/<script\b[^>]*src="/g) || []).length;
    assert.ok(scriptCount <= 75, `index.html <script> 數不可超過 75（目前 ${scriptCount}）`);
    const lgSrc = fs.readFileSync('mod/mod-legion-prep.js', 'utf8');
    assert.doesNotMatch(lgSrc, /[\u{1F300}-\u{1FAFF}]/u, 'mod-legion-prep.js 不可含 Emoji');

    // 若本機有 .testdata/ 真實 7 存檔，驗證跨角色掃描零例外且嚴格過濾保護
    const testdataDir = path.resolve('.testdata');
    if (!fs.existsSync(testdataDir)) return;
    const files = fs.readdirSync(testdataDir).filter((f) => f.endsWith('.json'));
    if (!files.length) return;

    const slotMap = {};
    let idx = 1;
    for (const f of files) {
        try {
            const txt = fs.readFileSync(path.join(testdataDir, f), 'utf8');
            const brace = txt.indexOf('{');
            if (brace < 0) continue;
            const raw = JSON.parse(txt.slice(brace));
            const p = raw.p || raw.player || (raw.data && raw.data.p) || null;
            if (p && p.cls) {
                slotMap[idx++] = { p, ms: raw.ms || { current: 'town_giran' } };
            }
        } catch (e) {}
    }
    const slots = Object.keys(slotMap).map(Number);
    if (slots.length < 2) return;
    const mainSlot = slots[0];
    const ov = LEGION_PREP.scanLegionOverview({
        player: slotMap[mainSlot].p,
        currentSlot: mainSlot,
        currentMap: 'town_giran',
        dbItems: DB_ITEMS,
        readSlot: (s) => slotMap[s] || null,
        force: true
    });
    assert.equal(ov.ok, true);
    assert.ok(ov.roles.length >= 2);
    for (const sl of slots) {
        const up = LEGION_PREP.computeCrossRoleUpgrades(sl, {
            player: slotMap[mainSlot].p,
            currentSlot: mainSlot,
            targetPlayer: slotMap[sl].p,
            warehouse: { items: [], gold: 0 },
            dbItems: DB_ITEMS
        });
        assert.equal(up.ok, true, `真實存檔槽 ${sl} 計算升級建議應無例外`);
    }
});

test('v5.9.1 Opus 紅隊回歸：雙手武/弓箭盾牌過濾、法系副手保護、切角驗證與 SW 保活清單', async () => {
    // 1. P1-1：黑妖持雙手爪（w2h: true）＋倉庫只有普通盾牌 → 絕不推薦盾牌，硬傳取出換穿亦直接略過不空手
    const mockDb = {
        wpn_claw_2h: { n: '恐懼尖爪', type: 'wpn', slot: 'wpn', w2h: true, dmgS: 18, dmgL: 16, req: 'dark' },
        wpn_bow_2h: { n: '長弓', type: 'wpn', slot: 'wpn', isBow: true, dmgS: 12, dmgL: 12, req: 'elf' },
        wpn_axe_2h: { n: '巨斧', type: 'wpn', slot: 'wpn', w2h: true, dmgS: 20, dmgL: 24, req: 'warrior' },
        shd_plain: { n: '精靈盾牌', type: 'arm', slot: 'shield', ac: -4, req: 'all' },
        shd_armguard: { n: '守護者臂甲', type: 'arm', slot: 'shield', armguard: true, ac: -3, req: 'all' },
        shd_mana_orb: { n: '瑪那水晶球', type: 'arm', slot: 'shield', ac: -1, mmp: 100, int: 1, req: 'mage' },
        shd_high_shield: { n: '鋼鐵塔盾', type: 'arm', slot: 'shield', ac: -6, req: 'all' }
    };
    const darkTarget = {
        cls: 'dark', name: '暗影黑妖', lv: 80,
        eq: { wpn: { uid: 10, id: 'wpn_claw_2h', en: 9 }, shield: null },
        inv: []
    };
    const upDark = LEGION_PREP.computeCrossRoleUpgrades(7, {
        player: darkTarget,
        currentSlot: 7,
        targetPlayer: darkTarget,
        warehouse: { items: [{ uid: 20, id: 'shd_plain', en: 6, cnt: 1 }], gold: 0 },
        dbItems: mockDb
    });
    assert.equal(upDark.ok, true);
    assert.equal(upDark.upgrades.some((u) => u.slot === 'shield'), false, '雙手爪不可推薦普通盾牌');

    // 硬傳普通盾牌給 withdrawAndEquipFromWarehouse 亦須在取出前就略過，武器絕不變 null
    const whObj = { items: [{ uid: 20, id: 'shd_plain', en: 6, cnt: 1 }], gold: 0 };
    const wdDark = await LEGION_PREP.withdrawAndEquipFromWarehouse([{ slot: 'shield', itemUid: 20 }], {
        player: darkTarget,
        currentMap: 'town_giran',
        dbItems: mockDb,
        loadWarehouse: () => whObj,
        whTxnSnapshot: () => ({}),
        whTxnCommit: () => true,
        equipPresetsApi: { applySlotMapAtomic: async () => ({ ok: true, switchedCount: 1 }) }
    });
    assert.equal(wdDark.ok, false);
    assert.equal(wdDark.reason, 'nothing_withdrawn');
    assert.equal(darkTarget.eq.wpn.id, 'wpn_claw_2h', '黑妖主手武器絕不可變空手');

    // 2. P1-1：弓＋臂甲（armguard: true）應允許推薦
    const elfTarget = { cls: 'elf', name: '精靈', lv: 75, eq: { wpn: { uid: 30, id: 'wpn_bow_2h', en: 9 }, shield: null }, inv: [] };
    const upElf = LEGION_PREP.computeCrossRoleUpgrades(2, {
        player: elfTarget,
        currentSlot: 2,
        targetPlayer: elfTarget,
        warehouse: { items: [{ uid: 31, id: 'shd_plain', en: 6, cnt: 1 }, { uid: 32, id: 'shd_armguard', en: 5, cnt: 1 }], gold: 0 },
        dbItems: mockDb
    });
    const elfShd = upElf.upgrades.find((u) => u.slot === 'shield');
    assert.ok(elfShd && elfShd.itemId === 'shd_armguard', '持弓時僅應推薦臂甲而非普通盾牌');

    // 3. P1-1：戰士目標分身學有 k_giantaxe＋雙手鈍器 → 可配盾（檢查目標角色，不依賴全域 player）
    const origGetWeaponTags = globalThis.getWeaponTags;
    try {
        globalThis.getWeaponTags = (id) => (id === 'wpn_axe_2h' ? ['雙手鈍器'] : []);
        const warTarget = { cls: 'warrior', mastery: 'k_giantaxe', name: '狂戰', lv: 80, eq: { wpn: { uid: 40, id: 'wpn_axe_2h', en: 9 }, shield: null }, inv: [] };
        const upWar = LEGION_PREP.computeCrossRoleUpgrades(3, {
            player: darkTarget,
            currentSlot: 7,
            targetPlayer: warTarget,
            warehouse: { items: [{ uid: 41, id: 'shd_plain', en: 6, cnt: 1 }], gold: 0 },
            dbItems: mockDb
        });
        assert.ok(upWar.upgrades.some((u) => u.slot === 'shield' && u.itemId === 'shd_plain'), '學有 k_giantaxe 的戰士持雙手鈍器應可配盾');
    } finally {
        globalThis.getWeaponTags = origGetWeaponTags;
    }

    // 4. P2-3：法師穿瑪那水晶球不可被普通高防盾牌替換
    const mageTarget = { cls: 'mage', name: '法師', lv: 85, eq: { shield: { uid: 50, id: 'shd_mana_orb', en: 4 } }, inv: [] };
    const upMage = LEGION_PREP.computeCrossRoleUpgrades(5, {
        player: mageTarget,
        currentSlot: 5,
        targetPlayer: mageTarget,
        warehouse: { items: [{ uid: 51, id: 'shd_high_shield', en: 7, cnt: 1 }], gold: 0 },
        dbItems: mockDb
    });
    assert.equal(upMage.upgrades.some((u) => u.slot === 'shield'), false, '法師瑪那水晶球不可被普通物理盾牌替換');

    // 5. P2-6：switchToSlotSafely 若切換後槽位未變更須回報失敗
    const swFail = LEGION_PREP.switchToSlotSafely(6, {
        currentSlot: 4,
        player: { cls: 'royal' },
        readSlot: () => ({ p: { cls: 'knight', name: '目標騎士' } }),
        returnToCharacterSelect: () => true,
        loadSelectSlot: () => {},
        loadEnterSelected: () => {}
    });
    assert.equal(swFail.ok, false);
    assert.equal(swFail.reason, 'switch_verify_failed');

    // 6. P2-4：SW 保活清單須包含工作台按需載入的 mod-legion-prep.js?v=
    const codexSrc = fs.readFileSync('core/codex-service.js', 'utf8');
    assert.match(codexSrc, /MOD_WORKBENCH\.getKeepUrls/, 'reconcileCode 須納入 MOD_WORKBENCH.getKeepUrls()');
    const wbSrc = fs.readFileSync('mod/mod-workbench.js', 'utf8');
    assert.match(wbSrc, /mod\/mod-legion-prep\.js\?v=[0-9a-f]{10}/, 'MOD_LAZY_MAP 須帶 10 碼 SHA-1');
    assert.match(wbSrc, /getKeepUrls:\s*getKeepUrls/, 'MOD_WORKBENCH 須匯出 getKeepUrls');

    // 7. v5.9.2 GPT P1 強化：失效主手 UID + 有效盾牌 UID 絕不可繞過雙手武保護
    const wdBypass = await LEGION_PREP.withdrawAndEquipFromWarehouse(
        [{ slot: 'wpn', itemUid: 999999 }, { slot: 'shield', itemUid: 20 }],
        {
            player: darkTarget,
            currentMap: 'town_giran',
            dbItems: mockDb,
            loadWarehouse: () => whObj,
            whTxnSnapshot: () => ({}),
            whTxnCommit: () => true,
            equipPresetsApi: { applySlotMapAtomic: async () => ({ ok: true, switchedCount: 1 }) }
        }
    );
    assert.equal(wdBypass.ok, false, '失效主手 UID 不得放行雙手武衝突盾牌');
    assert.equal(wdBypass.reason, 'nothing_withdrawn');
    assert.equal(darkTarget.eq.wpn.id, 'wpn_claw_2h');

    // 8. v5.9.2 GPT P1 強化：主手復原保險優先精確比對 UID（絕不誤裝同 ID 低強化件）且透過注入 saveGame 落盤
    const origWpn = { uid: 777, id: 'wpn_claw_2h', en: 9 };
    const lowDupWpn = { uid: 222, id: 'wpn_claw_2h', en: 0 };
    const guardPlayer = { cls: 'dark', name: '黑妖保險測', lv: 80, eq: { wpn: origWpn, shield: null }, inv: [lowDupWpn] };
    const guardWh = { items: [{ uid: 88, id: 'shd_armguard', en: 5, cnt: 1 }], gold: 0 };
    let injectedSaveCalls = 0;
    const wdGuard = await LEGION_PREP.withdrawAndEquipFromWarehouse([{ slot: 'shield', itemUid: 88 }], {
        player: guardPlayer,
        currentMap: 'town_giran',
        dbItems: mockDb,
        loadWarehouse: () => guardWh,
        whTxnSnapshot: () => ({}),
        whTxnCommit: () => true,
        saveGame: () => { injectedSaveCalls++; return true; },
        equipPresetsApi: {
            applySlotMapAtomic: async () => {
                // 模擬異常卸下主手武器到背包末尾並裝上盾
                guardPlayer.inv.push(guardPlayer.eq.wpn);
                guardPlayer.eq.wpn = null;
                guardPlayer.eq.shield = guardPlayer.inv.find((x) => x.id === 'shd_armguard');
                return { ok: true, switchedCount: 1 };
            }
        }
    });
    assert.equal(wdGuard.ok, true);
    assert.equal(wdGuard.equippedOk, false);
    assert.equal(wdGuard.equipFailReason, 'two_handed_weapon_guard');
    assert.equal(wdGuard.restoreSaved, true);
    assert.equal(injectedSaveCalls, 1, '復原後必須透過注入的 saveGame 落盤');
    assert.equal(guardPlayer.eq.wpn && guardPlayer.eq.wpn.uid, 777, '必須精準復原原武器 UID 777 而非同 ID 低強化件 222');

    // 9. v5.9.2 GPT P2 強化：換穿 0 件（例如詛咒裝阻擋）不可回傳 equippedOk: true
    const cursePlayer = { cls: 'royal', name: '王族測', lv: 80, eq: { wpn: null, shield: { uid: 9, id: 'shd_plain', en: 0, bless: 'cursed' } }, inv: [] };
    const curseWh = { items: [{ uid: 91, id: 'shd_high_shield', en: 6, cnt: 1 }], gold: 0 };
    const wdZero = await LEGION_PREP.withdrawAndEquipFromWarehouse([{ slot: 'shield', itemUid: 91 }], {
        player: cursePlayer,
        currentMap: 'town_giran',
        dbItems: mockDb,
        loadWarehouse: () => curseWh,
        whTxnSnapshot: () => ({}),
        whTxnCommit: () => true,
        equipPresetsApi: { applySlotMapAtomic: async () => ({ ok: true, switchedCount: 0, summary: { skipped: [{ slot: 'shield', reason: 'cursed_slot' }] } }) }
    });
    assert.equal(wdZero.ok, true);
    assert.equal(wdZero.equippedOk, false, '實際換穿 0 件不可回報 equippedOk: true');
    assert.equal(wdZero.equipFailReason, 'cursed_slot');

    // 10. v5.9.2 GPT P2 強化：選王頁改用 listPresets(player) 的 isActive 記錄每王方案，且守城例外還原 formalEntry
    const hallSrc = fs.readFileSync('rpg/rpg-scene-hall-modal.js', 'utf8');
    assert.equal(hallSrc.includes('getPresetsState'), false, '不可呼叫未匯出之 getPresetsState');
    assert.match(hallSrc, /listPresets\(player\)[\s\S]{0,120}isActive/, '開戰須透過 listPresets(player) 找出 isActive 記憶給該王');
    assert.match(hallSrc, /hallState\.formalEntry = prevFormalEntry/, '守城進場例外須還原 hallState.formalEntry');
});
