import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const presetsApi = require('../../mod/mod-equip-presets.js');
const iso = require('../../rpg/iso-math.js');
const mapProto = require('../../rpg/map-prototype.js');
const combat = require('../../rpg/rpg-combat.js');
const toi = require('../../rpg/rpg-toi.js');
const bossHall = require('../../rpg/rpg-boss-hall.js');
const saveBridgeMod = require('../../rpg/rpg-save-bridge.js');
const { createRuntime, MODES } = require('../../mod/mod-writer-lock.js');
const chronicle = require('../../rpg/rpg-scene-chronicle.js');

// === 線 A（v4.11.0 裝備方案紅隊回歸）===

test('v5.0.2 A-P0-1 & A-P1-1~4 & A-P2-1: 沙盒封鎖、gw 保留 uid、deps 交易、詛咒副手／跨槽保護與 dmgBonus', async () => {
    const dbItems = {
        w_gw: { n: '詞綴神劍', type: 'wpn', slot: 'wpn', dmgS: 20, dmgL: 24, dmgBonus: 25 },
        w_2h: { n: '雙手巨斧', type: 'wpn', slot: 'wpn', dmgS: 28, dmgL: 32, w2h: true },
        w_off: { n: '副手戰斧', type: 'wpn', slot: 'offwpn', dmgS: 14, dmgL: 16 },
        s_sh: { n: '鐵盾', type: 'arm', slot: 'shield', ac: -4 },
        r_a: { n: '地抗戒A', type: 'acc', slot: 'ring', resEarth: 25 },
        r_b: { n: '火抗戒B', type: 'acc', slot: 'ring', resFire: 25 }
    };

    let txCalls = 0;
    let calcCalls = 0;
    const p = {
        cls: 'warrior', lv: 85, dead: false,
        eq: {
            wpn: { id: 'w_gw', uid: 'gw_orig_999', en: 9, gw: { dmg: 5 }, cnt: 1 },
            offwpn: { id: 'w_off', uid: 'off_cursed', en: 5, bless: 'cursed', cnt: 1 },
            ring1: { id: 'r_a', uid: 'ra_cursed', bless: 'cursed', cnt: 1 },
            ring2: { id: 'r_b', uid: 'rb_ok', cnt: 1 }
        },
        inv: [
            { id: 'w_gw', uid: 'gw_weak_111', en: 9, gw: { dmg: 1 }, cnt: 1 },
            { id: 'w_2h', uid: 'w2h_1', en: 7, cnt: 1 },
            { id: 's_sh', uid: 'sh_1', en: 6, cnt: 1 }
        ]
    };
    const makeDeps = (extra) => Object.assign({
        player: p,
        dbItems,
        isEnabled: () => true,
        isSandboxActive: () => false,
        canWriteNow: () => ({ ok: true }),
        runItemTransaction: (label, fn) => { txCalls++; return fn(); },
        recomputeStats: () => { calcCalls++; },
        saveGame: () => true
    }, extra || {});

    // A-P0-1: 沙盒啟用時嚴格拒寫
    const sbRes = await presetsApi.saveCurrentAsPreset('farm', null, makeDeps({ isSandboxActive: () => true }));
    assert.equal(sbRes.ok, false);
    assert.equal(sbRes.reason, 'sandbox_readonly');

    // A-P1-2: 正常儲存必須走 deps.runItemTransaction
    const svRes = await presetsApi.saveCurrentAsPreset('farm', null, makeDeps());
    assert.equal(svRes.ok, true);
    assert.ok(txCalls >= 1, '應確實呼叫 deps.runItemTransaction');

    // A-P1-1: 把 gw 神劍脫下（換 w_2h 失敗因詛咒副手 → 先測改換副手無詛咒），驗證單件穿戴保留原 uid 不誤穿弱裝
    p.eq.offwpn.bless = false;
    const p2 = {
        cls: 'royal', lv: 85, dead: false,
        eq: { wpn: { id: 'w_gw', uid: 'gw_orig_999', en: 9, gw: { dmg: 5 }, cnt: 1 } },
        inv: [
            { id: 'w_gw', uid: 'gw_weak_111', en: 9, gw: { dmg: 1 }, cnt: 1 },
            { id: 'w_2h', uid: 'w2h_1', en: 7, cnt: 1 }
        ]
    };
    await presetsApi.saveCurrentAsPreset('farm', null, makeDeps({ player: p2 }));
    await presetsApi.applySlotMapAtomic({ wpn: { id: 'w_2h', sig: 'w_2h|7|0|0||' } }, { presetId: 'earth' }, makeDeps({ player: p2 }));
    assert.equal(p2.eq.wpn.id, 'w_2h');
    const backRes = await presetsApi.applyPreset('farm', makeDeps({ player: p2 }));
    assert.equal(backRes.ok, true);
    assert.equal(p2.eq.wpn.uid, 'gw_orig_999', '單件 gw 裝備換回後應保留原 uid');
    assert.equal(p2.eq.wpn.gw.dmg, 5, '不可被同 id 弱裝頂替');
    assert.ok(calcCalls >= 1, '應確實呼叫 deps.recomputeStats');

    // A-P1-3: 副手受詛咒時換雙手武必須跳過並保留副手（不進背包）
    p.eq.offwpn.bless = 'cursed';
    const r2h = await presetsApi.applySlotMapAtomic({ wpn: { id: 'w_2h', sig: 'w_2h|7|0|0||' } }, {}, makeDeps());
    assert.equal(r2h.ok, true);
    assert.equal(p.eq.offwpn.uid, 'off_cursed', '受詛咒副手不可被雙手武卸除');
    assert.ok(r2h.skippedCursedCount >= 1);

    // A-P1-4: ring1 受詛咒時，跨槽互換 ring1↔ring2 不可無故卸空 ring2
    const rSwap = await presetsApi.applySlotMapAtomic({
        ring1: { id: 'r_b', sig: 'r_b|0|0|0||' },
        ring2: { id: 'r_a', sig: 'r_a|0|C|0||' }
    }, {}, makeDeps());
    assert.equal(rSwap.ok, true);
    assert.ok(p.eq.ring2 && p.eq.ring2.id === 'r_b', '目標槽受詛咒時不可無故卸空另一槽健康裝備');

    // A-P2-1: 戰士雙手鈍器可配盾（effTwoHanded=false）時推薦系統應同時推薦盾牌
    const recWar = presetsApi.recommendPresetLoadout('farm', {
        cls: 'warrior', lv: 85,
        eq: { wpn: { id: 'w_2h', en: 7, cnt: 1 } },
        inv: [{ id: 's_sh', en: 6, cnt: 1 }]
    }, makeDeps({ effTwoHanded: () => false }));
    assert.equal(recWar.slots.shield && recWar.slots.shield.id, 's_sh');
});

// === 線 B（v4.12.0 終極奧義紅隊回歸）===

test('v5.0.2 B-P0-1 & B-P0-2 & B-P1-2 & B-P2-1~2: 血壁系別精準、單次反傷保護、死後即停、復活清殘留、不射屍體', () => {
    const mapG = mapProto.createBossHallArena('giltas');
    // 1. 妖精遠程打「近戰血壁」應 0 反傷；打「遠程血壁」僅反傷 1 次且不超過 35% 上限
    const engElf = combat.createCombatEngine({
        iso, map: mapG,
        playerStats: { cls: 'elf', lv: 85, hp: 2400, mhp: 2400, mp: 800, mmp: 800, rangedDmg: 120, wpnDmgL: 30, wpnDmgS: 25, ac: -90, mr: 110 },
        seed: 50201
    });
    engElf.setMap(mapG, null, { bossId: 'giltas', difficulty: 'authentic', formalMode: false });
    const bossE = engElf.state.mobs.find((m) => m.role === 'boss');
    bossE.hp = bossE.maxHp = 500000;
    bossE.reflectWall = { kind: 'melee', until: engElf.state.simTimeSec + 10, duration: 10, ratio: 0.4 };
    engElf.player.u = bossE.u + 3; engElf.player.v = bossE.v;
    engElf.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
    engElf.drainEvents();
    const rElf = engElf.dispatchCommand({ type: 'cast_synergy_ultimate' });
    assert.equal(rElf.ok, true);
    const evsMeleeWall = engElf.drainEvents().filter((e) => e.type === 'boss_reflect_wall_hit');
    assert.equal(evsMeleeWall.length, 0, '妖精遠程奧義對近戰血壁應 0 反傷');

    // 1b. 中文法師同伴（attackKind: 'mage'）對遠程血壁應 0 反傷，對魔法血壁正確反傷
    engElf.setCompanions([{ uid: 'c_mage_zh', name: '血盟法師', kind: 'merc', cls: '法師', attackKind: 'mage', hp: 1500, maxHp: 1500, meleeDmg: 50 }]);
    bossE.reflectWall = { kind: 'ranged', until: engElf.state.simTimeSec + 10, duration: 10, ratio: 0.4 };
    engElf.state.synergy.cdUntil = 0;
    engElf.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
    engElf.drainEvents();
    engElf.dispatchCommand({ type: 'cast_synergy_ultimate' });
    const evsRangedWall = engElf.drainEvents().filter((e) => e.type === 'boss_reflect_wall_hit');
    assert.equal(evsRangedWall.some((e) => e.sourceUid === 'c_mage_zh'), false, '中文法師同伴對遠程血壁應 0 反傷');
    assert.equal(evsRangedWall.some((e) => e.sourceUid === 'player'), true, '妖精主角對遠程血壁應觸發反傷');

    // 2. 法師魔法打「魔法血壁」3 段連擊僅觸發 1 次反傷（不滿血反死）
    const engMage = combat.createCombatEngine({
        iso, map: mapG,
        playerStats: { cls: 'mage', lv: 85, hp: 2400, mhp: 2400, mp: 1200, mmp: 1200, int: 50, itemSp: 45, magicDmg: 30, magicCritDmg: 80, ac: -70, mr: 110 },
        seed: 50202
    });
    engMage.setMap(mapG, null, { bossId: 'giltas', difficulty: 'authentic', formalMode: false });
    const bossM = engMage.state.mobs.find((m) => m.role === 'boss');
    bossM.hp = bossM.maxHp = 500000;
    bossM.reflectWall = { kind: 'magic', until: engMage.state.simTimeSec + 10, duration: 10, ratio: 0.4 };
    engMage.player.u = bossM.u + 3; engMage.player.v = bossM.v;
    engMage.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
    engMage.drainEvents();
    const rMage = engMage.dispatchCommand({ type: 'cast_synergy_ultimate' });
    assert.equal(rMage.ok, true);
    const evsMagicWall = engMage.drainEvents().filter((e) => e.type === 'boss_reflect_wall_hit');
    assert.equal(evsMagicWall.length, 1, '多段魔法奧義對魔法血壁整輪僅應反傷 1 次');
    assert.equal(engMage.player.dead, false, '滿血法師不可被多段反傷直接秒殺');
    assert.ok(engMage.player.hp >= 2400 - Math.floor(2400 * 0.35) - 2);

    // 3. 低血騎士對克特架勢第 1 段被反死 → 立刻中止迴圈、不觸發同伴合擊
    const mapK = mapProto.createBossHallArena('kurt');
    const engK = combat.createCombatEngine({
        iso, map: mapK,
        playerStats: { cls: 'knight', lv: 85, hp: 10, mhp: 2000, mp: 500, mmp: 500, meleeDmg: 150, wpnDmgL: 35, ac: -90, mr: 100 },
        seed: 50203
    });
    engK.setMap(mapK, null, { bossId: 'kurt', difficulty: 'authentic', formalMode: false });
    engK.setCompanions([{ uid: 'c1', name: '分身1', kind: 'merc', cls: 'knight', hp: 1500, maxHp: 1500, meleeDmg: 80 }]);
    const bossK = engK.state.mobs.find((m) => m.role === 'boss');
    bossK.hp = bossK.maxHp = 500000;
    bossK.guardUntil = engK.state.simTimeSec + 10;
    engK.player.u = bossK.u + 2; engK.player.v = bossK.v;
    engK.player.hp = 10;
    engK.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
    engK.drainEvents();
    engK.dispatchCommand({ type: 'cast_synergy_ultimate' });
    const evsK = engK.drainEvents();
    assert.equal(engK.player.dead, true);
    assert.equal(evsK.filter((e) => e.type === 'companion_attack').length, 0, '主角被反死後不可繼續發動同伴合擊');

    // 4. B-P1-2: revive 後必須清空 synergy 能量／光環／冷卻與怪物 armorBreakUntil
    engK.dispatchCommand({ type: 'revive' });
    assert.equal(engK.state.synergy.energy, 0);
    assert.equal(engK.state.synergy.auraUntil, 0);
    assert.equal(bossK.armorBreakUntil || 0, 0);

    // 5. B-P2-1 & B-P2-2: 一擊秒殺 50 HP 首領時 allyOrigins 必為空且 totalPlayerDmg === 50
    bossK.guardUntil = 0;
    bossK.hp = 50;
    engK.player.u = bossK.u + 2; engK.player.v = bossK.v;
    engK.player.hp = 10;
    engK.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
    engK.drainEvents();
    engK.dispatchCommand({ type: 'cast_synergy_ultimate' });
    const castEv = engK.drainEvents().find((e) => e.type === 'synergy_ultimate_cast');
    assert.ok(castEv);
    assert.equal(castEv.allyOrigins.length, 0, '主角秒殺首領後不可對屍體射出同伴光束');
    assert.equal(castEv.totalPlayerDmg, 50, 'totalPlayerDmg 應反映實際扣血量');
});

// === 線 C（v5.0.0 傲慢之塔紅隊回歸）===

test('v5.0.2 C-P0-1~3 & C-P1-3~5 & C-P2-1: 傲慢原子落盤與回滾、練習不染帳本、名冊多槽、高層相消、吸血鬼回血與 floorNum', async () => {
    // 1. C-P0-1 & C-P0-2: saveBridge.commitToiPayout 單筆原子寫入、runId 去重與存檔失敗完整回滾
    let allowSave = false;
    const liveP = { cls: 'royal', lv: 84, exp: 100, gold: 50000, hp: 2000, mhp: 2000, mp: 400, mmp: 400, bonus: 5, inv: [] };
    let clk = 10000;
    const rtStore = new Map();
    const rt = createRuntime({
        storage: {
            getItem: (k) => (rtStore.has(k) ? rtStore.get(k) : null),
            setItem: (k, v) => rtStore.set(String(k), String(v)),
            removeItem: (k) => rtStore.delete(String(k))
        },
        locks: null, BroadcastChannel: null, now: () => (clk += 1000)
    });
    await rt.acquireWriterLock();
    await rt.switchMode(MODES.RPG);
    const bridge = saveBridgeMod.createSaveBridge({
        getLivePlayer: () => liveP,
        runtime: rt,
        createSnapshot: async () => ({ ok: true, id: 'snap_test' }),
        gainItem: (id, cnt, silent, blessRate) => { liveP.inv.push({ id, cnt, bless: blessRate === 1 }); return true; },
        saveGame: () => allowSave,
        updateUI: () => {},
        checkLevelUp: () => { if (liveP.exp >= 1000) { liveP.lv += 1; liveP.bonus += 1; } }
    });
    const enRes = await bridge.enableLiveSync();
    assert.equal(enRes.ok, true);

    const failPay = bridge.commitToiPayout('toi_run_1', {
        gold: 966000, exp: 1500, drops: [{ id: 'scroll_zel', count: 2, blessed: true }]
    });
    assert.equal(failPay.ok, false);
    assert.equal(failPay.reason, 'save_failed');
    assert.equal(liveP.gold, 50000, '存檔失敗須完整回滾金幣');
    assert.equal(liveP.lv, 84, '存檔失敗須完整回滾跨級');
    assert.equal(liveP.bonus, 5, '存檔失敗須完整回滾能力點');
    assert.equal(liveP.inv.length, 0, '存檔失敗須完整回滾掉落物');

    // 恢復可寫後同 runId 可重試成功，第二次重複發放必被擋
    allowSave = true;
    const okPay = bridge.commitToiPayout('toi_run_1', {
        gold: 966000, exp: 1500, drops: [{ id: 'scroll_zel', count: 2, blessed: true }]
    });
    assert.equal(okPay.ok, true);
    assert.equal(liveP.gold, 50000 + 966000);
    assert.equal(liveP.lv, 85);
    assert.equal(liveP.inv.length, 1);
    assert.equal(liveP.inv[0].bless, true);
    const dupPay = bridge.commitToiPayout('toi_run_1', { gold: 966000, exp: 0, drops: [] });
    assert.equal(dupPay.ok, false);
    assert.equal(dupPay.reason, 'duplicate_run_id');

    // 2. C-P0-3: 免費練習模式絕對不寫入正式 toiLedger
    const mem = new Map();
    let setCnt = 0;
    const fakeStore = {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => { setCnt++; mem.set(k, String(v)); }
    };
    const tLed = toi.createToiLedger({ scopeKey: 'slot_4', storage: fakeStore });
    const pracRec = tLed.recordExpeditionResult({ mode: 'summit_clear', clearedFloors: 7, totalElapsedSec: 12.3, formalMode: false }, Date.now());
    assert.equal(pracRec.skipped, 'practice_mode');
    assert.equal(setCnt, 0, '免費練習絕不可寫入正式帳本');
    assert.equal(tLed.peekState().bestFloor, 0);

    // 3. C-P1-3: 亞丁英靈名冊優先讀 opts.toiLedger，未傳時亦能由單底線 getStorageKey 還原多槽 scopeKey
    tLed.recordExpeditionResult({ mode: 'summit_clear', clearedFloors: 7, totalElapsedSec: 42.5, formalMode: true }, Date.now());
    const bossLedSlot4 = bossHall.createBossHallLedger(fakeStore, 'slot_4');
    const snapChr = chronicle.buildChronicleSnapshot({
        bossHallApi: bossHall,
        ledger: bossLedSlot4,
        toiLedger: tLed,
        player: null,
        warehouseItems: [],
        dbItems: {}
    });
    assert.equal(snapChr.toi.bestFloor, 7);
    assert.equal(snapChr.toi.summitClears, 1);
    assert.equal(snapChr.toi.bestSummitSec, 42.5);
    const snapChrFallback = chronicle.buildChronicleSnapshot({
        bossHallApi: bossHall,
        toiApi: toi,
        ledger: bossLedSlot4,
        storage: fakeStore,
        player: null,
        warehouseItems: [],
        dbItems: {}
    });
    assert.equal(snapChrFallback.toi.bestFloor, 7, '未傳 opts.toiLedger 時應從單底線 getStorageKey 正確還原多槽 scopeKey');
    assert.equal(snapChrFallback.toi.summitClears, 1);

    // 4. C-P1-4: 100F 邪惡的鐮刀死神於 authentic 難度半血後可觸發集體相消術
    const map100 = mapProto.createBossHallArena('toi_reaper');
    const eng100 = combat.createCombatEngine({
        iso, map: map100,
        playerStats: { cls: 'royal', lv: 84, hp: 5000, mhp: 5000, mp: 800, mmp: 800, ac: -95, mr: 110 },
        seed: 50204
    });
    eng100.setMap(map100, null, { bossId: 'toi_reaper', difficulty: 'authentic', formalMode: false });
    const b100 = eng100.state.mobs.find((m) => m.role === 'boss');
    b100.hp = Math.floor(b100.maxHp * 0.45);
    b100.castCd = 0.05;
    eng100.player.u = b100.u + 3.0;
    eng100.player.v = b100.v;
    let sawMassCancel = false;
    for (let s = 0; s < 120 && !sawMassCancel; s++) {
        eng100.advance(100);
        if (b100.castState && b100.castState.castKind === 'mass_cancel') sawMassCancel = true;
    }
    assert.equal(sawMassCancel, true, '100F 鐮刀死神於 authentic 半血後應施放集體相消術');

    // 5. C-P1-5: 51F 恐怖的吸血鬼血霧吸血命中後觸發 boss_vamp_heal 回血
    const map51 = mapProto.createBossHallArena('toi_vampire');
    const eng51 = combat.createCombatEngine({
        iso, map: map51,
        playerStats: { cls: 'royal', lv: 84, hp: 5000, mhp: 5000, mp: 800, mmp: 800, ac: -60, mr: 50 },
        seed: 50205
    });
    eng51.setMap(map51, null, { bossId: 'toi_vampire', difficulty: 'authentic', formalMode: false });
    const b51 = eng51.state.mobs.find((m) => m.role === 'boss');
    b51.hp = Math.floor(b51.maxHp * 0.6);
    b51.castCycle = 0;
    b51.castCd = 0.05;
    eng51.player.u = b51.u + 2.5;
    eng51.player.v = b51.v;
    let sawVampHeal = false;
    for (let s = 0; s < 60 && !sawVampHeal; s++) {
        eng51.advance(100);
        for (const ev of eng51.drainEvents()) {
            if (ev.type === 'boss_vamp_heal' && ev.amount > 0) sawVampHeal = true;
        }
    }
    assert.equal(sawVampHeal, true, '51F 吸血鬼血霧吸血命中後應回血並送出 boss_vamp_heal');

    // 6. C-P2-1: 41F 戰報 toiFloorNum 應為 1（不再是 undefined）
    const map41 = mapProto.createBossHallArena('toi_phantom');
    const eng41 = combat.createCombatEngine({
        iso, map: map41,
        playerStats: { cls: 'royal', lv: 84, hp: 3000, mhp: 3000, mp: 500, mmp: 500, ac: -90, mr: 100 },
        seed: 50206
    });
    eng41.setMap(map41, null, { bossId: 'toi_phantom', difficulty: 'authentic', formalMode: false });
    const b41 = eng41.state.mobs.find((m) => m.role === 'boss');
    b41.hp = 1;
    eng41.drainEvents();
    eng41.damageMob(b41, 10, { sourceUid: 'player', hit: true, crit: false });
    const winEv = eng41.drainEvents().find((e) => e.type === 'boss_hall_cleared');
    assert.ok(winEv && winEv.report);
    assert.equal(winEv.report.toiFloorNum, 1);
});
