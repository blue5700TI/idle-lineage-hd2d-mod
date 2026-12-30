import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const BOSS_HALL = require('../../rpg/rpg-boss-hall.js');
const COMBAT = require('../../rpg/rpg-combat.js');

function mkMerc(uid, cls, form, extra = {}) {
    return Object.assign({
        uid, kind: 'merc', name: cls, cls, form,
        attackKind: cls === '妖精' ? 'ranged' : ((cls === '法師' || cls === '幻術士') ? 'mage' : 'melee'),
        lv: 84, mhp: 5000, meleeDmg: 65, meleeHit: 110, rangedDmg: 60, rangedHit: 110,
        ac: -85, int: 32, itemSp: 18, magicDmg: 15,
        canHeal: cls === '法師',
        atkRange: cls === '妖精' ? 5.5 : ((cls === '法師' || cls === '幻術士') ? 4.8 : 1.65)
    }, extra);
}

function loadRealSaveEngineRestore(quotaChars, opts = {}) {
    const dataSrc = readFileSync('js/00-data.js', 'utf8');
    const lzStart = dataSrc.indexOf('var LZString = (function ()');
    const lzEnd = dataSrc.indexOf('})();', lzStart) + 5;
    const lzBlock = dataSrc.slice(lzStart, lzEnd);
    const seSrc = readFileSync('core/save-engine.js', 'utf8');
    const startIdx = seSrc.indexOf('var RESTORE_LZ_WHITELIST =');
    const endIdx = seSrc.indexOf('function checkFullRestoreWriterGate()');
    const snippet = seSrc.slice(startIdx, endIdx);

    const store = new Map();
    const usedChars = () => {
        let n = 0;
        for (const [k, v] of store) n += k.length + v.length;
        return n;
    };
    const localStorage = {
        get length() { return store.size; },
        key(i) { return Array.from(store.keys())[i] ?? null; },
        getItem(k) { return store.has(k) ? store.get(k) : null; },
        setItem(k, v) {
            const sv = String(v);
            const prev = store.has(k) ? store.get(k).length : 0;
            const addLen = store.has(k) ? (sv.length - prev) : (k.length + sv.length);
            if (usedChars() + addLen > quotaChars) {
                const err = new Error('QuotaExceededError');
                err.name = 'QuotaExceededError';
                throw err;
            }
            store.set(k, sv);
        },
        removeItem(k) { store.delete(k); },
        clear() { store.clear(); }
    };
    const ctx = {
        window: {},
        localStorage,
        console,
        _itemTransactionStorageBlocked: !!opts.storageBlocked,
        _itemTransaction: !!opts.inTransaction,
        _itemCanWriteStorage: () => !opts.storageBlocked,
        _lzSetStoredRaw: (k, v) => {
            if (opts.storageBlocked) return false;
            localStorage.setItem(k, v);
            return true;
        }
    };
    vm.runInNewContext(lzBlock + '\n' + snippet + '\nthis.__API = { applyPack, _isRestoreLzWhitelisted, LZString };', ctx);
    return { store, api: ctx.__API };
}

test('v5.7.1 P0-1: 騎士傭兵打四大龍與吉爾塔斯（1~8人全規模）60秒內全程正常出手不卡 CHASE', () => {
    const giantBosses = ['antaras', 'fafurion', 'lindvior', 'valakas', 'giltas'];
    const sizes = [1, 2, 3, 4, 5, 6, 7, 8];
    for (const bossId of giantBosses) {
        for (const n of sizes) {
            const map = MAPS.createBossHallArena(bossId, 5710 + n);
            const eng = COMBAT.createCombatEngine({
                map, iso: ISO, bossHallApi: BOSS_HALL, runtime: null, seed: 5710 + n,
                bossHallConfig: { bossId, difficulty: 'authentic', formalMode: false },
                playerStats: { name: '隊長', cls: 'royal', lv: 84, mhp: 90000, mmp: 1000, meleeDmg: 60, meleeHit: 100, ac: -90 }
            });
            const roster = [mkMerc('k0', '騎士', '男騎士')];
            for (let i = 1; i < n; i++) roster.push(mkMerc('m' + i, i % 2 ? '法師' : '妖精', i % 2 ? '女法師' : '女妖精'));
            eng.setCompanions(roster);
            eng.spawnMobs();
            const boss = eng.state.mobs[0];
            boss.hp = boss.maxHp = 1e8;
            eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
            let kStrikes = 0;
            for (let step = 0; step < 1200; step++) {
                eng.advance(50);
                for (const ev of eng.drainEvents()) {
                    if (ev.type === 'companion_attack' && ev.compUid === 'k0') kStrikes++;
                }
            }
            assert.ok(kStrikes >= 25, `${bossId} (${n}人隊) 騎士 60 秒出手應 >= 25 次（實得 ${kStrikes}）`);
        }
    }
});

test('v5.7.2 P0-NEW-1 & P2-NEW-4: 整包還原故障注入（失敗 100% 回滾原資料、鍵順序互換皆成功、排除 _lock 與明文鍵）', () => {
    // 1. 永久配額失敗：必完整回滾原本裝置資料，不殘留新鍵
    {
        const { store, api } = loadRealSaveEngineRestore(3250);
        store.set('old_role_key', '{"old":1}');
        store.set('old_setting_key', '{"theme":"dark"}');
        const res = api.applyPack({
            keys: {
                lineage_idle_save_1: 'A'.repeat(3000),
                afk_hist_1: 'B'.repeat(3500)
            }
        });
        assert.equal(res.ok, false);
        assert.equal(res.rolledBack, true);
        assert.equal(store.get('old_role_key'), '{"old":1}');
        assert.equal(store.get('old_setting_key'), '{"theme":"dark"}');
        assert.equal(store.has('lineage_idle_save_1'), false);
    }

    // 2. 緊配額下鍵順序互換皆須成功（保留已壓縮候選值 candVal，絕不退回原始大字串）
    for (const order of [['lineage_idle_save_1', 'lineage_idle_warehouse'], ['lineage_idle_warehouse', 'lineage_idle_save_1']]) {
        const { store, api } = loadRealSaveEngineRestore(3010);
        const keys = {};
        for (const k of order) keys[k] = k.includes('save') ? 'R'.repeat(3000) : 'W'.repeat(5000);
        const res = api.applyPack({ keys });
        assert.equal(res.ok, true, `緊配額順序 ${order.join(' -> ')} 應成功還原`);
        assert.equal(store.size, 2);
        for (const [k, raw] of Object.entries(keys)) {
            const stored = store.get(k);
            const restored = stored.startsWith('LZ1:') ? api.LZString.decompressFromUTF16(stored.slice(4)) : stored;
            assert.equal(restored, raw, `${k} 解壓後應與原資料 100% 一致`);
        }
    }

    // 3. 白名單精準錨定槽位與合法後綴，排除 lineage_idle_save_1_lock 與 fb5_clan_state_v1_lock
    {
        const { store, api } = loadRealSaveEngineRestore(20000);
        assert.equal(api._isRestoreLzWhitelisted('lineage_idle_save_1'), true);
        assert.equal(api._isRestoreLzWhitelisted('lineage_idle_save_12_classic_bak'), true);
        assert.equal(api._isRestoreLzWhitelisted('lineage_idle_save_1_lock'), false);
        assert.equal(api._isRestoreLzWhitelisted('lineage_idle_warehouse_classic'), true);
        assert.equal(api._isRestoreLzWhitelisted('fb5_pet_roster_bak'), true);
        assert.equal(api._isRestoreLzWhitelisted('fb5_clan_state_v1'), true);
        assert.equal(api._isRestoreLzWhitelisted('fb5_clan_state_v1_lock'), false);
        assert.equal(api._isRestoreLzWhitelisted('afk_hist_1'), false);
        assert.equal(api._isRestoreLzWhitelisted('mod_squad_1'), false);
        const lockVal = 'L'.repeat(5000);
        const res = api.applyPack({ keys: { fb5_clan_state_v1_lock: lockVal, lineage_idle_save_1_lock: lockVal } });
        assert.equal(res.ok, true);
        assert.equal(store.get('fb5_clan_state_v1_lock'), lockVal, '血盟鎖須維持明文');
        assert.equal(store.get('lineage_idle_save_1_lock'), lockVal, '角色存檔鎖鍵須維持明文');
    }

    // 4. 交易保護擋寫（_itemTransactionStorageBlocked=true）絕不清空既有資料
    {
        const { store, api } = loadRealSaveEngineRestore(10000, { storageBlocked: true });
        store.set('lineage_idle_save_1', '{"keep":true}');
        store.set('afk_hist_1', '{"h":1}');
        const res = api.applyPack({ keys: { a: '1' } });
        assert.equal(res.ok, false);
        assert.equal(res.rolledBack, true);
        assert.equal(store.size, 2);
        assert.equal(store.get('lineage_idle_save_1'), '{"keep":true}');
        assert.equal(store.get('afk_hist_1'), '{"h":1}');
    }

    // 5. 緊配額回滾共用反向壓縮重試：舊資料為 3000 字角色存檔 + 500 字設定，配額 3250 失敗回滾須兩鍵全數復原且解壓一致
    {
        const { store, api } = loadRealSaveEngineRestore(3250);
        const oldSave = 'S'.repeat(3000);
        const oldCfg = 'C'.repeat(500);
        store.set('lineage_idle_save_1', oldSave);
        store.set('afk_hist_1', oldCfg);
        const res = api.applyPack({ keys: { afk_hist_1: 'X'.repeat(3500) } });
        assert.equal(res.ok, false);
        assert.equal(res.rolledBack, true);
        assert.equal(store.size, 2);
        const gotSave = store.get('lineage_idle_save_1');
        const decodedSave = gotSave.startsWith('LZ1:') ? api.LZString.decompressFromUTF16(gotSave.slice(4)) : gotSave;
        assert.equal(decodedSave, oldSave, '緊配額回滾後角色存檔內容應 100% 一致');
        assert.equal(store.get('afk_hist_1'), oldCfg, '緊配額回滾後明文設定應 100% 復原');
    }
});

test('v5.7.2 P1-2 & P1-3 & P1-NEW-2: 法師自動聖結界與王族戰歌（真實 +6 傷涵蓋物理／魔力彈／奇古獸／法術／同伴魔攻並到期歸零）', () => {
    const map = MAPS.createBossHallArena('dk', 5712);
    const eng = COMBAT.createCombatEngine({
        map, iso: ISO, bossHallApi: BOSS_HALL, runtime: null, seed: 5712,
        bossHallConfig: { bossId: 'dk', difficulty: 'authentic', formalMode: false },
        playerStats: { name: '隊長', cls: 'royal', lv: 84, mhp: 4000, mmp: 800, meleeDmg: 60, meleeHit: 110, ac: -85 }
    });
    eng.setCompanions([mkMerc('m_mage', '法師', '女法師')]);
    eng.spawnMobs();
    const boss = eng.state.mobs[0];
    boss.hp = boss.maxHp = 1e7;
    eng.player.u = boss.u; eng.player.v = boss.v + 1.5;
    eng.player.hp = 1000;
    eng.getCompanions()[0].u = boss.u + 1.5; eng.getCompanions()[0].v = boss.v + 2.0;
    eng.getCompanions()[0].classSkillCd = 0.1;
    eng.getCompanions()[0].healCd = 99;
    eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

    let barrierCast = false;
    for (let i = 0; i < 80 && !barrierCast; i++) {
        eng.advance(50);
        for (const ev of eng.drainEvents()) {
            if (ev.type === 'companion_class_skill' && ev.skillName === '聖結界') barrierCast = true;
        }
    }
    assert.equal(barrierCast, true, '主角殘血時法師無需先按 [X] 即應自動施放聖結界');
    assert.ok(eng.player.mercBarrierUntil > eng.state.simTimeSec);

    // 真實戰歌 +6 傷對照：涵蓋主角物理、主角魔力彈、主角奇古獸、同伴物理、同伴魔攻
    function runBannerCase(cls, isQigu, bannerDmg, bannerDur = 60) {
        const m2 = MAPS.createBossHallArena('baphomet', 5713);
        const e2 = COMBAT.createCombatEngine({
            map: m2, iso: ISO, bossHallApi: BOSS_HALL, runtime: null, seed: 5713,
            bossHallConfig: { bossId: 'baphomet', difficulty: 'authentic', formalMode: false },
            playerStats: {
                name: '隊長', cls, isQigu, isRanged: false, qiguIgnoreMr: isQigu,
                lv: 84, mhp: 9000, mmp: 1000, meleeDmg: 60, meleeHit: 120,
                int: 35, itemSp: 25, magicDmg: 10, wpnDmgL: 20, extraDmg: 10, ac: -90, mr: 100
            }
        });
        e2.setCompanions([mkMerc('k1', '騎士', '男騎士'), mkMerc('m1', '法師', '女法師')]);
        e2.spawnMobs();
        const b2 = e2.state.mobs[0];
        b2.hp = b2.maxHp = 1e7;
        b2.castCd = 999;
        e2.player.u = b2.u + 1.5; e2.player.v = b2.v;
        e2.getCompanions()[0].u = b2.u + 1.2; e2.getCompanions()[0].v = b2.v + 0.8;
        e2.getCompanions()[1].u = b2.u + 3.0; e2.getCompanions()[1].v = b2.v;
        e2.getCompanions().forEach((c) => { c.classSkillCd = 999; c.healCd = 999; });
        if (bannerDmg > 0) e2.state.royalBanner = { until: e2.state.simTimeSec + bannerDur, extraDmg: bannerDmg, hitBonus: 4 };
        e2.dispatchCommand({ type: 'select_mob', mobUid: b2.uid });
        let pSum = 0, kSum = 0, mSum = 0;
        for (let i = 0; i < 120; i++) {
            e2.advance(50);
            for (const ev of e2.drainEvents()) {
                if (ev.type === 'damage_number' && ev.target === 'mob' && ev.hit) {
                    if (ev.sourceUid === 'player') pSum += ev.dmg;
                    else if (ev.sourceUid === 'k1') kSum += ev.dmg;
                    else if (ev.sourceUid === 'm1') mSum += ev.dmg;
                }
            }
        }
        return { pSum, kSum, mSum };
    }
    const r0 = runBannerCase('royal', false, 0);
    const r6 = runBannerCase('royal', false, 6);
    const m0 = runBannerCase('mage', false, 0);
    const m6 = runBannerCase('mage', false, 6);
    const q0 = runBannerCase('illusion', true, 0);
    const q6 = runBannerCase('illusion', true, 6);
    const mExpired = runBannerCase('mage', false, 6, 0); // 到期（until === now）應與無戰歌完全一致
    assert.ok(r6.pSum > r0.pSum && r6.kSum > r0.kSum && r6.mSum > r0.mSum, '戰歌 +6 須同時提升物理主角、物理同伴與法師同伴傷害');
    assert.ok(m6.pSum > m0.pSum && q6.pSum > q0.pSum, '戰歌 +6 須同時提升法師魔力彈與幻術奇古獸傷害');
    assert.equal(mExpired.pSum, m0.pSum, '戰歌到期後主角魔傷應精準歸零回復');
    assert.equal(mExpired.mSum, m0.mSum, '戰歌到期後同伴魔傷應精準歸零回復');
});

test('v5.7.2 P1-NEW-1/3/4/5 & P2-NEW-2/3: 反傷停手清排隊與跨場恢復、騎士留冷卻與斷招座標、妖精龍騎倒地即停、掩體高覆蓋零踩熔岩', () => {
    // 1. 克特反傷停手清排隊技 + 回城／切圖自動恢復 autoAttack
    {
        const map = MAPS.createBossHallArena('kurt', 5714);
        const eng = COMBAT.createCombatEngine({
            map, iso: ISO, bossHallApi: BOSS_HALL, runtime: null, seed: 5714,
            bossHallConfig: { bossId: 'kurt', difficulty: 'authentic', formalMode: false },
            playerStats: { name: '隊長', cls: 'knight', lv: 84, mhp: 5000, mmp: 800, meleeDmg: 80, meleeHit: 120, ac: -90 }
        });
        eng.setCompanions([mkMerc('d1', '黑暗妖精', '男黑暗妖精'), mkMerc('m1', '法師', '女法師')]);
        eng.spawnMobs();
        const boss = eng.state.mobs[0];
        boss.hp = boss.maxHp = 1e7;
        eng.player.u = boss.u + 4.2; eng.player.v = boss.v;
        eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

        // 暈眩期間連按熱鍵 1 絕不出刀
        eng.player.stunUntil = eng.state.simTimeSec + 3.0;
        eng.drainEvents();
        for (let i = 0; i < 6; i++) {
            eng.dispatchCommand({ type: 'use_hotbar', slot: 1 });
            eng.advance(50);
        }
        assert.equal(eng.drainEvents().filter((e) => e.type === 'player_attack').length, 0);

        // 克特反傷架勢期間按 1：立即停手並清掉排隊技能，之後 2 秒 0 反彈
        eng.player.stunUntil = 0;
        eng.state.pendingSkillSlot = 6;
        boss.guardUntil = eng.state.simTimeSec + 6.0;
        const stopRes = eng.dispatchCommand({ type: 'use_hotbar', slot: 1 });
        assert.equal(stopRes.autoAttack, false);
        assert.equal(stopRes.stoppedForReflect, true);
        assert.equal(eng.state.pendingSkillSlot, null);
        const hpBefore = eng.player.hp;
        for (let i = 0; i < 40; i++) { eng.advance(50); eng.drainEvents(); }
        assert.equal(eng.player.hp, hpBefore, '反傷停手後不應再執行排隊技能吃到反傷');

        // 回城與切圖皆自動恢復 autoAttack = true
        eng.dispatchCommand({ type: 'recall' });
        assert.equal(eng.state.autoAttack, true, '回城應恢復 autoAttack');
        eng.state.autoAttack = false;
        eng.setMap(MAPS.createBossHallArena('baphomet', 5715), 1, { bossId: 'baphomet', difficulty: 'practice', formalMode: false });
        assert.equal(eng.state.autoAttack, true, '切圖應恢復 autoAttack');
    }

    // 2. 騎士滿血留冷卻不空交，蓄力即搶斷且事件座標對齊 cast.castU/castV；王族 preciseUntil 回城清零
    {
        const m = MAPS.createBossHallArena('blackelder', 77);
        const eng = COMBAT.createCombatEngine({
            map: m, iso: ISO, bossHallApi: BOSS_HALL, runtime: null, seed: 77,
            bossHallConfig: { bossId: 'blackelder', difficulty: 'authentic', formalMode: false },
            playerStats: { name: '隊長', cls: 'royal', lv: 84, mhp: 5000, mmp: 800, meleeDmg: 60, ac: -90, mr: 100 }
        });
        eng.setCompanions([mkMerc('k1', '騎士', '男騎士'), mkMerc('r1', '王族', '男王族')]);
        eng.spawnMobs();
        const boss = eng.state.mobs[0];
        boss.hp = boss.maxHp = 1e8;
        eng.player.u = boss.u + 2.5; eng.player.v = boss.v;
        eng.state.companions.forEach((c) => { c.u = boss.u + 1.5; c.v = boss.v; c.classSkillCd = 0; c.attackCd = 0; });
        eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
        for (let s = 0; s < 20; s++) { boss.castState = null; boss.castCd = 99; eng.advance(50); eng.drainEvents(); }
        assert.equal(eng.state.companions[0].classSkillCd, 0, '首領未蓄力且血量健康時騎士應保留衝擊之暈冷卻');
        assert.ok(boss.preciseUntil > 0, '王族應施放精準標記');
        // 即使自然普攻冷卻 attackCd=0.8，王蓄力當下騎士也應即時啟動搶斷判定（無須延遲 12 幀）
        let intEv = null;
        for (let tries = 0; tries < 25 && !intEv; tries++) {
            eng.state.companions[0].classSkillCd = 0;
            eng.state.companions[0].attackCd = 0.8;
            boss.castState = { skn: '雷霆風暴', elapsed: 0.1, duration: 2.0, castU: 16.62, castV: 11.50, castKind: 'circle', radius: 3.5 };
            eng.advance(50);
            intEv = eng.drainEvents().find((e) => e.type === 'boss_cast_interrupted');
        }
        assert.ok(intEv, '首領蓄力時騎士即使在普攻冷卻中亦應即時搶斷');
        assert.equal(intEv.castU, 16.62);
        assert.equal(intEv.castV, 11.50);
        assert.ok(boss.stunUntil > eng.state.simTimeSec, '斷招應真正寫入 stunUntil');
        eng.dispatchCommand({ type: 'recall' });
        assert.equal(boss.preciseUntil, 0, '回城應清除王族精準標記');
    }

    // 3. 吉爾塔斯血壁下 1 HP 妖精與龍騎首擊倒地即停手，hits === 1 且不回血
    {
        const m = MAPS.createBossHallArena('giltas', 9);
        const eng = COMBAT.createCombatEngine({
            map: m, iso: ISO, bossHallApi: BOSS_HALL, runtime: null, seed: 9,
            bossHallConfig: { bossId: 'giltas', difficulty: 'authentic', formalMode: false },
            playerStats: { name: '隊長', cls: 'royal', lv: 84, mhp: 5000, mmp: 800, meleeDmg: 60, ac: -90, mr: 100 }
        });
        eng.setCompanions([
            mkMerc('e1', '妖精', '女妖精', { mhp: 2000, rangedDmg: 80, extraDmg: 20, rangedHit: 140 }),
            mkMerc('d1', '龍騎士', '男龍騎士', { mhp: 2000, meleeDmg: 80, extraDmg: 20, meleeHit: 140 })
        ]);
        eng.spawnMobs();
        const boss = eng.state.mobs[0];
        boss.hp = boss.maxHp = 1e8;
        eng.player.u = boss.u + 2.4; eng.player.v = boss.v;
        eng.state.companions.forEach((c) => { c.u = boss.u + 2.4; c.v = boss.v; c.classSkillCd = 0; c.attackCd = 0; c.hp = 1; });
        eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
        boss.reflectWall = { kind: 'ranged', until: eng.state.simTimeSec + 10, pct: 0.4 };
        eng.advance(50);
        const elfSk = eng.drainEvents().find((e) => e.type === 'companion_class_skill' && e.cls === 'elf');
        assert.ok(elfSk && elfSk.hits === 1 && eng.state.companions[0].hp === 0, '妖精首箭反傷倒地須立即停射且 hits=1');

        boss.reflectWall = { kind: 'melee', until: eng.state.simTimeSec + 10, pct: 0.4 };
        eng.state.companions[1].classSkillCd = 0;
        eng.state.companions[1].attackCd = 0;
        eng.state.companions[1].hp = 1;
        eng.state.companions[1].state = 'IDLE';
        eng.advance(50);
        const dragSk = eng.drainEvents().find((e) => e.type === 'companion_class_skill' && e.cls === 'dragon');
        assert.ok(dragSk && dragSk.hits === 1 && eng.state.companions[1].hp === 0, '龍騎首擊反傷倒地須立即停手不吸血且 hits=1');
    }

    // 4. 黑長者／長老 1/4/8 人 [C] 掩體高覆蓋率且抵達後 0 抖動；吉爾塔斯多起點 [C] 0 幀踩熔岩且無幾何方塊柱
    for (const bId of ['blackelder', 'elder']) {
        const m = MAPS.createBossHallArena(bId, 1);
        assert.equal(m.coverPillars.filter((p) => p && p.standaloneVisual).length, 0, `${bId} 不可在 HD 大底圖上疊加幾何方塊柱`);
        for (const cnt of [1, 4, 8]) {
            const eng = COMBAT.createCombatEngine({
                map: m, iso: ISO, bossHallApi: BOSS_HALL, runtime: null, seed: 1,
                bossHallConfig: { bossId: bId, difficulty: 'authentic', formalMode: false },
                playerStats: { name: '隊長', cls: 'knight', lv: 84, mhp: 5000, mmp: 800, meleeDmg: 60, ac: -90, mr: 100 }
            });
            const comps = [];
            for (let i = 0; i < cnt; i++) comps.push(mkMerc('c' + i, '騎士', '男騎士', { speed: 4.0 }));
            eng.setCompanions(comps);
            eng.spawnMobs();
            const boss = eng.state.mobs[0];
            boss.hp = boss.maxHp = 1e8;
            eng.player.u = 15.5; eng.player.v = 11.5;
            eng.state.companions.forEach((c) => { c.u = 15.5; c.v = 11.5; });
            assert.equal(eng.dispatchCommand({ type: 'squad_order', orderId: 'hold_cover' }).ok, true);
            let covered = 0, total = 0, lateJitter = 0;
            for (let s = 0; s < 119; s++) {
                const prevU = eng.state.companions[0].u;
                eng.advance(50);
                eng.drainEvents();
                if (s >= 100 && Math.abs(eng.state.companions[0].u - prevU) > 0.01) lateJitter++;
                for (const c of eng.state.companions) {
                    total++;
                    const hitCover = m.coverPillars.some((p) => {
                        if (!p.terrainCover) return false;
                        const dB = Math.hypot(c.u - boss.u, c.v - boss.v);
                        const dP = Math.hypot(p.u + 0.5 - boss.u, p.v + 0.5 - boss.v);
                        const dCP = Math.hypot(c.u - (p.u + 0.5), c.v - (p.v + 0.5));
                        if (dB <= dP || dCP > (p.coverRadius || 3.8)) return false;
                        const ux = (p.u + 0.5 - boss.u) / dP, uy = (p.v + 0.5 - boss.v) / dP;
                        const vx = (c.u - boss.u) / dB, vy = (c.v - boss.v) / dB;
                        return (ux * vx + uy * vy) > 0.90;
                    });
                    if (hitCover) covered++;
                }
            }
            assert.ok(covered / total >= 0.45, `${bId} (${cnt}人) [C] 掩護率應 >= 45%（實測 ${((covered / total) * 100).toFixed(1)}%）`);
            assert.equal(lateJitter, 0, `${bId} (${cnt}人) [C] 抵達掩體後不應持續來回抖動（尾段抖動幀=${lateJitter}）`);
        }
    }

    // 吉爾塔斯：6 碑歸位大底圖外緣、零方塊柱，且多組起點（含 (22.5,17.5)、(23.5,17.5)）按 [C] 皆 0 幀踩熔岩
    {
        const gm = MAPS.createBossHallArena('giltas', 1);
        assert.equal(gm.coverPillars.length, 6);
        assert.equal(gm.coverPillars.filter((p) => p && p.standaloneVisual).length, 0);
        for (const [su, sv] of [[10.5, 10.5], [22.5, 17.5], [23.5, 17.5]]) {
            const eng = COMBAT.createCombatEngine({
                map: gm, iso: ISO, bossHallApi: BOSS_HALL, runtime: null, seed: 1,
                bossHallConfig: { bossId: 'giltas', difficulty: 'authentic', formalMode: false },
                playerStats: { name: '隊長', cls: 'knight', lv: 84, mhp: 5000, mmp: 800, meleeDmg: 60, ac: -90, mr: 100 }
            });
            eng.setCompanions([mkMerc('c0', '騎士', '男騎士', { speed: 4.0 })]);
            eng.spawnMobs();
            eng.state.mobs[0].hp = eng.state.mobs[0].maxHp = 1e8;
            eng.player.u = su; eng.player.v = sv;
            eng.state.companions[0].u = su; eng.state.companions[0].v = sv;
            assert.equal(eng.dispatchCommand({ type: 'squad_order', orderId: 'hold_cover' }).ok, true);
            let lavaFrames = 0;
            for (let s = 0; s < 119; s++) {
                eng.advance(50);
                eng.drainEvents();
                const c = eng.state.companions[0];
                if (gm.getGround(Math.floor(c.u), Math.floor(c.v)) === 7) lavaFrames++;
            }
            assert.equal(lavaFrames, 0, `吉爾塔斯從 (${su},${sv}) 啟動 [C] 應 0 幀踩熔岩（實得 ${lavaFrames}）`);
        }
    }
});
