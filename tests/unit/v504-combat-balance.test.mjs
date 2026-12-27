import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const iso = require('../../rpg/iso-math.js');
const mapProto = require('../../rpg/map-prototype.js');
const bossHall = require('../../rpg/rpg-boss-hall.js');
const combat = require('../../rpg/rpg-combat.js');

const ALL_CLASSES = ['royal', 'knight', 'elf', 'mage', 'dark', 'dragon', 'illusion', 'warrior'];

function loadDbSkills() {
    const code = fs.readFileSync('js/00-data.js', 'utf8');
    const ctx = { window: {}, console };
    vm.runInNewContext(code + '\nthis.__SKILLS = DB.skills;', ctx);
    return ctx.__SKILLS;
}

function makeBossEngine(bossId, playerStats, seed = 504001) {
    const map = mapProto.createBossHallArena(bossId);
    const eng = combat.createCombatEngine({
        iso,
        map,
        bossHall: bossHall,
        playerStats: Object.assign({
            cls: 'royal',
            lv: 84,
            name: '測試角色',
            mhp: 3000,
            mmp: 1000,
            ac: -100,
            dr: 12,
            mr: 100,
            meleeDmg: 65,
            meleeHit: 90,
            meleeCrit: 10,
            meleeCritDmg: 50,
            extraDmg: 15,
            int: 55,
            itemSp: 2,
            magicDmg: 30,
            magicCrit: 0,
            magicCritDmg: 50,
            wpnDmgS: 22,
            wpnDmgL: 24,
            attackIntervalSec: 0.30
        }, playerStats || {}),
        seed
    });
    eng.setMap(map, null, { bossId, difficulty: 'authentic', formalMode: false, partyHpScale: false });
    const boss = eng.state.mobs.find((m) => m.role === 'boss');
    boss.hp = boss.maxHp = 200000;
    return { eng, boss };
}

test('v5.0.4 P0-B1: magicDmg 加一次進基底骰值，不再誤併入 magicDamageCoef 的 itemSp 參數', () => {
    // 1. 主動法術（烈炎術）：itemSp=2, int=62 (intSp=33 → sp=35), tier=6
    // 正確係數 coef = (1 + 3*35/32) * 1.6 = 6.85
    // 若 magicDmg=34 誤併入 itemSp 會變成 coef = 11.95（差 1.74 倍）
    const { eng: e0, boss: b0 } = makeBossEngine('toi_phantom', {
        cls: 'mage', int: 62, itemSp: 2, magicDmg: 0, magicCrit: 0, wpnEnMult: 1, finalDmgMult: 1
    }, 504101);
    const { eng: e34, boss: b34 } = makeBossEngine('toi_phantom', {
        cls: 'mage', int: 62, itemSp: 2, magicDmg: 34, magicCrit: 0, wpnEnMult: 1, finalDmgMult: 1
    }, 504101);
    b0.mr = 0;
    b34.mr = 0;
    e0.player.u = b0.u + 3.0; e0.player.v = b0.v;
    e34.player.u = b34.u + 3.0; e34.player.v = b34.v;
    e0.dispatchCommand({ type: 'select_mob', mobUid: b0.uid });
    e34.dispatchCommand({ type: 'select_mob', mobUid: b34.uid });

    const r0 = e0.dispatchCommand({ type: 'use_hotbar', slot: 6 }); // 烈炎術
    const r34 = e34.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(r0.ok, true);
    assert.equal(r34.ok, true);

    const expectedCoef = combat.magicDamageCoef(62, 2, 0, 6);
    const expectedDelta = Math.floor(34 * expectedCoef);
    const actualDelta = r34.dmg - r0.dmg;
    // 加法公式差值應緊貼 34 * 6.85 = 232.9（誤差 <= 1），絕非誤進 itemSp 時的 ~620+
    assert.ok(Math.abs(actualDelta - expectedDelta) <= 1, `烈炎術 magicDmg=+34 增量應為 ${expectedDelta}，實得 ${actualDelta}`);

    // 2. 法師同伴普攻（tier=2）：同樣驗證 magicDmg 為加法基底
    const { eng: ec0, boss: bc0 } = makeBossEngine('toi_phantom', { cls: 'royal', meleeDmg: 1 }, 504102);
    const { eng: ec30, boss: bc30 } = makeBossEngine('toi_phantom', { cls: 'royal', meleeDmg: 1 }, 504102);
    bc0.mr = 0;
    bc30.mr = 0;
    ec0.setCompanions([{ uid: 'm1', kind: 'merc', name: '法師0', cls: '法師', attackKind: 'mage', hp: 1000, mhp: 1000, int: 50, itemSp: 2, magicDmg: 0, magicCrit: 0, atkRange: 5.5, u: bc0.u + 3, v: bc0.v }]);
    ec30.setCompanions([{ uid: 'm1', kind: 'merc', name: '法師30', cls: '法師', attackKind: 'mage', hp: 1000, mhp: 1000, int: 50, itemSp: 2, magicDmg: 30, magicCrit: 0, atkRange: 5.5, u: bc30.u + 3, v: bc30.v }]);
    ec0.player.u = bc0.u + 8; ec0.player.v = bc0.v;
    ec30.player.u = bc30.u + 8; ec30.player.v = bc30.v;
    ec0.dispatchCommand({ type: 'select_mob', mobUid: bc0.uid });
    ec30.dispatchCommand({ type: 'select_mob', mobUid: bc30.uid });
    ec0.drainEvents();
    ec30.drainEvents();
    for (let i = 0; i < 40; i++) { ec0.advance(50); ec30.advance(50); }
    const hitC0 = ec0.drainEvents().find((e) => e.type === 'companion_attack' && e.compUid === 'm1');
    const hitC30 = ec30.drainEvents().find((e) => e.type === 'companion_attack' && e.compUid === 'm1');
    assert.ok(hitC0 && hitC30);
    const compCoef = combat.magicDamageCoef(50, 2, 0, 2);
    const compDeltaExpected = Math.floor(30 * compCoef);
    assert.ok(Math.abs((hitC30.dmg - hitC0.dmg) - compDeltaExpected) <= 2,
        `法師同伴 magicDmg=+30 增量應約 ${compDeltaExpected}，實得 ${hitC30.dmg - hitC0.dmg}`);
});

test('v5.0.4 P0-B2: 戰士雙斧副手揮擊套用 0.35x 縮放，不影響 equipExtraAtk 主手額外揮擊', () => {
    const baseStats = {
        cls: 'warrior', lv: 84, meleeDmg: 95, extraDmg: 23, meleeHit: 180, meleeCrit: 0,
        wpnDmgS: 28, wpnDmgL: 28, attackIntervalSec: 0.25, offhandRatio: 0, equipExtraAtk: 0,
        liveBuffFlags: { preciseShot: true }
    };
    const { eng: eMain, boss: bMain } = makeBossEngine('baphomet', baseStats, 504201);
    const { eng: eDual, boss: bDual } = makeBossEngine('baphomet', Object.assign({}, baseStats, { offhandRatio: 1.0 }), 504201);
    const { eng: eExt, boss: bExt } = makeBossEngine('baphomet', Object.assign({}, baseStats, { equipExtraAtk: 1 }), 504201);

    for (const [e, b] of [[eMain, bMain], [eDual, bDual], [eExt, bExt]]) {
        b.ac = 10; b.dr = 0; b.hard = false;
        e.player.u = b.u + 1.2; e.player.v = b.v;
        e.dispatchCommand({ type: 'select_mob', mobUid: b.uid });
        e.drainEvents();
        e.advance(50);
    }

    const dmgsMain = eMain.drainEvents().filter((e) => e.type === 'damage_number' && e.target === 'mob').map((e) => e.dmg);
    const dmgsDual = eDual.drainEvents().filter((e) => e.type === 'damage_number' && e.target === 'mob').map((e) => e.dmg);
    const dmgsExt = eExt.drainEvents().filter((e) => e.type === 'damage_number' && e.target === 'mob').map((e) => e.dmg);

    assert.equal(dmgsMain.length, 1);
    assert.equal(dmgsDual.length, 2, 'offhandRatio=1.0 應觸發主副手共 2 下揮擊');
    assert.equal(dmgsExt.length, 2, 'equipExtraAtk=1 應觸發共 2 下完整主手揮擊');
    // 副手（第 2 下）約為單刀（~132）的 0.35x（~46），顯著低於主手與 equipExtraAtk
    const ratioOff = dmgsDual[1] / dmgsDual[0];
    assert.ok(ratioOff >= 0.25 && ratioOff <= 0.45, `副手／主手傷害比應約 0.35，實得 ${ratioOff.toFixed(3)} (${dmgsDual[1]}/${dmgsDual[0]})`);
    assert.ok(dmgsDual[1] < dmgsExt[1] * 0.55, `副手 (${dmgsDual[1]}) 應顯著低於 equipExtraAtk 完整揮擊 (${dmgsExt[1]})`);
});

test('v5.0.4 P0-B3: 奧義未斷招不讓主角本輪白吃破綻與自光環，結算後掛上供同伴合擊與追擊；斷招維持即時吃破綻', () => {
    // 1. 單人王族未詠唱開奧義 vs 詠唱中斷招開奧義
    const { eng: eNoInt, boss: bNoInt } = makeBossEngine('antaras', { cls: 'royal', meleeCrit: 0, attackIntervalSec: 0.25 }, 504301);
    const { eng: eInt, boss: bInt } = makeBossEngine('antaras', { cls: 'royal', meleeCrit: 0, attackIntervalSec: 0.25 }, 504301);
    bInt.castState = { skn: '大地怒吼', duration: 2.0, elapsed: 0.4, castU: bInt.u, castV: bInt.v, radius: 5 };

    eNoInt.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
    eInt.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
    const rNoInt = eNoInt.dispatchCommand({ type: 'cast_synergy_ultimate' });
    const rInt = eInt.dispatchCommand({ type: 'cast_synergy_ultimate' });

    assert.equal(rNoInt.ok, true);
    assert.equal(rNoInt.interrupted, false);
    assert.equal(rNoInt.partDmgAdded, 0, '單人未斷招開奧義時主角本輪不應白吃破綻破部位');
    assert.ok(bNoInt.staggerUntil > eNoInt.state.simTimeSec, '主角結算完畢後應掛上強制破綻窗供後續追擊');
    assert.ok(eNoInt.state.synergy.auraUntil > eNoInt.state.simTimeSec, '主角結算完畢後應掛上團隊光環');

    assert.equal(rInt.ok, true);
    assert.equal(rInt.interrupted, true);
    assert.ok(rInt.partDmgAdded > 0, '詠唱中斷招開奧義應維持即時吃破綻並累積部位傷害');
    const ratio = rInt.totalPlayerDmg / rNoInt.totalPlayerDmg;
    assert.ok(ratio >= 1.35 && ratio <= 1.65, `斷招奧義應吃到約 1.5x 破綻增傷（實測倍率 ${ratio.toFixed(2)}）`);

    // 2. 帶同伴未詠唱開奧義：主角結束後立即掛破綻與光環，故同伴合擊光束可吃到破綻並打進部位破壞
    const { eng: eSquad, boss: bSquad } = makeBossEngine('antaras', { cls: 'royal', meleeCrit: 0, attackIntervalSec: 0.25 }, 504301);
    eSquad.setCompanions([
        { uid: 'c1', kind: 'merc', name: '騎士', cls: 'knight', hp: 1500, mhp: 1500, meleeDmg: 60, extraDmg: 15, wpnDmgL: 20 }
    ]);
    eSquad.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
    const rSquad = eSquad.dispatchCommand({ type: 'cast_synergy_ultimate' });
    assert.equal(rSquad.ok, true);
    assert.equal(rSquad.totalPlayerDmg, rNoInt.totalPlayerDmg, '有無同伴不應改變主角本輪奧義傷害');
    assert.ok(rSquad.totalAllyDmg > 0);
    assert.ok(rSquad.partDmgAdded > 0, '同伴合擊光束應吃到主角奧義後掛上的破綻窗並累積部位傷害');
    assert.ok(bSquad.staggerUntil > eSquad.state.simTimeSec);
});

test('v5.0.4 P1-1: 雙軌奧義重構 — 魔法倍率收斂與暴傷封頂 1.45x、物理攻速解封至 11.0 與八職差距大幅收斂', () => {
    assert.equal(combat.CLASS_ULTIMATES.mage.dmgMult, 1.15);
    assert.equal(combat.CLASS_ULTIMATES.illusion.dmgMult, 1.35);

    // 1. 魔法奧義暴傷封頂 1.45x（司祭套 magicCritDmg=100 不再比 magicCritDmg=45 高出 38%）
    let sum45 = 0;
    let sum100 = 0;
    for (let s = 1; s <= 30; s++) {
        const { eng: e45 } = makeBossEngine('toi_phantom', { cls: 'mage', int: 50, itemSp: 10, magicDmg: 25, magicCrit: 100, magicCritDmg: 45 }, 504400 + s);
        const { eng: e100 } = makeBossEngine('toi_phantom', { cls: 'mage', int: 50, itemSp: 10, magicDmg: 25, magicCrit: 100, magicCritDmg: 100 }, 504400 + s);
        e45.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
        e100.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
        sum45 += e45.dispatchCommand({ type: 'cast_synergy_ultimate' }).totalPlayerDmg;
        sum100 += e100.dispatchCommand({ type: 'cast_synergy_ultimate' }).totalPlayerDmg;
    }
    assert.equal(sum100, sum45, 'magicCritDmg=100 與 magicCritDmg=45 於奧義階段應同受 1.45x 暴傷封頂');

    // 2. 物理奧義解除 5.2 上限：0.18s 高速騎士奧義應顯著高於 0.60s 低速騎士
    let sumFast = 0;
    let sumSlow = 0;
    for (let s = 1; s <= 20; s++) {
        const { eng: eFast } = makeBossEngine('toi_phantom', { cls: 'knight', meleeDmg: 76, extraDmg: 10, meleeHit: 90, wpnDmgL: 35, attackIntervalSec: 0.18 }, 504450 + s);
        const { eng: eSlow } = makeBossEngine('toi_phantom', { cls: 'knight', meleeDmg: 76, extraDmg: 10, meleeHit: 90, wpnDmgL: 35, attackIntervalSec: 0.60 }, 504450 + s);
        eFast.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
        eSlow.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
        sumFast += eFast.dispatchCommand({ type: 'cast_synergy_ultimate' }).totalPlayerDmg;
        sumSlow += eSlow.dispatchCommand({ type: 'cast_synergy_ultimate' }).totalPlayerDmg;
    }
    assert.ok(sumFast / sumSlow >= 1.8, `0.18s 高速騎士奧義應顯著高於 0.60s 低速（實測倍率 ${(sumFast / sumSlow).toFixed(2)}）`);

    // 3. 全八職同基準 41F 首發奧義最高／最低比應收斂至 < 2.2x（舊版高達 ~10x）
    const avgs = {};
    for (const cls of ALL_CLASSES) {
        let total = 0;
        for (let s = 1; s <= 25; s++) {
            const { eng } = makeBossEngine('toi_phantom', {
                cls,
                isRanged: cls === 'elf',
                meleeDmg: 75,
                rangedDmg: 70,
                meleeHit: 85,
                rangedHit: 85,
                extraDmg: 15,
                meleeCrit: 12,
                rangedCrit: 12,
                wpnDmgS: 22,
                wpnDmgL: 24,
                int: 55,
                itemSp: 4,
                magicDmg: 25,
                magicCrit: 8,
                magicCritDmg: 50,
                attackIntervalSec: cls === 'elf' ? 0.42 : 0.25
            }, 504500 + s);
            eng.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
            total += eng.dispatchCommand({ type: 'cast_synergy_ultimate' }).totalPlayerDmg;
        }
        avgs[cls] = total / 25;
    }
    const vals = Object.values(avgs);
    const ratioAll = Math.max(...vals) / Math.min(...vals);
    assert.ok(ratioAll < 2.2, `全八職首發奧義最高／最低比應 < 2.2x，實得 ${ratioAll.toFixed(2)}x (${JSON.stringify(avgs)})`);
});

test('v5.0.4 P1-2: 法師魔杖零耗魔遠程魔攻（射程 4.8）、幻術奇古獸必中魔攻與 rpg-scene-data 唯讀轉接', () => {
    // 1. 驗證 rpg-scene-data.js readSandboxPlayerPreset 正確唯讀輸出 isQigu / qiguIgnoreMr / isMageWand / attackRange
    const sceneDataCode = fs.readFileSync('rpg/rpg-scene-data.js', 'utf8');
    const makePresetCtx = (playerObj, dbItems) => {
        const ctx = {
            window: {},
            console,
            player: playerObj,
            DB: { items: dbItems }
        };
        ctx.globalThis = ctx;
        vm.runInNewContext(sceneDataCode, ctx);
        return ctx.MOD_RPG_DATA.readSandboxPlayerPreset();
    };

    const illuLive = {
        name: '幻術師', cls: 'illusion', mastery: 'i_qigu', lv: 84, mhp: 900.7, mmp: 1200.4,
        eq: { wpn: { id: 'wpn_qigu_test', en: 9 } },
        d: { ac: -100, dr: 7, mr: 150, int: 55, itemSp: 2, magicDmg: 22, extraDmg: 17, aspd: 0.3 }
    };
    const illuSnapBefore = JSON.stringify(illuLive);
    const illuPreset = makePresetCtx(illuLive, { wpn_qigu_test: { dmgS: 26, dmgL: 28, qigu: true } });
    assert.equal(JSON.stringify(illuLive), illuSnapBefore, 'readSandboxPlayerPreset 不可修改全域 player');
    assert.equal(illuPreset.isQigu, true);
    assert.equal(illuPreset.qiguIgnoreMr, true);
    assert.equal(illuPreset.isMageWand, false);
    assert.equal(illuPreset.mhp, 900);
    assert.equal(illuPreset.mmp, 1200);

    const mageLive = {
        name: '大法師', cls: 'mage', mastery: 'm_echo', lv: 84, mhp: 760.9, mmp: 1400.2,
        eq: { wpn: { id: 'wpn_wand_test', en: 9 } },
        d: { ac: -90, dr: 7, mr: 150, int: 62, itemSp: 2, magicDmg: 34, aspd: 0.5 }
    };
    const magePreset = makePresetCtx(mageLive, { wpn_wand_test: { dmgS: 10, dmgL: 12, isWand: true } });
    assert.equal(magePreset.isMageWand, true);
    assert.equal(magePreset.isQigu, false);
    assert.equal(magePreset.attackRange, 4.8);

    // 2. 法師持魔杖於 4.2 格遠距發射零耗魔魔力彈（高 AC 必中且標記 magic:true, ranged:true）
    const { eng: eMage, boss: bMage } = makeBossEngine('valakas', {
        cls: 'mage', isRanged: false, int: 62, itemSp: 2, magicDmg: 34, magicCrit: 0, meleeHit: 1, meleeDmg: 1, mmp: 500
    }, 504601);
    assert.equal(eMage.player.attackRange, 4.8);
    bMage.ac = -150; // 極端高防，物理必定 Miss
    eMage.player.u = bMage.u + 4.2; eMage.player.v = bMage.v;
    const mpBefore = eMage.player.mp;
    eMage.dispatchCommand({ type: 'select_mob', mobUid: bMage.uid });
    eMage.drainEvents();
    eMage.advance(50);
    const mageEvs = eMage.drainEvents();
    const mageAtk = mageEvs.find((e) => e.type === 'player_attack');
    const mageDmg = mageEvs.find((e) => e.type === 'damage_number' && e.target === 'mob');
    assert.ok(mageAtk && mageAtk.hit === true && mageAtk.magic === true && mageAtk.ranged === true);
    assert.ok(mageDmg && mageDmg.dmg > 40, `法師魔杖普攻對火龍應穩定造成魔傷，實得 ${mageDmg && mageDmg.dmg}`);
    assert.equal(eMage.player.mp, mpBefore, '法師魔杖普攻應為零耗魔');

    // 3. 幻術持奇古獸：必中魔攻，且 qiguIgnoreMr=true 對 MR=200 穿透 50% 魔防（mrMult(100)/mrMult(200) = 1.25x）
    const illuCommon = {
        cls: 'illusion', isRanged: false, isQigu: true, int: 55, itemSp: 2, magicDmg: 22, extraDmg: 17,
        magicCrit: 0, wpnDmgL: 28, meleeHit: 1, meleeDmg: 1
    };
    const { eng: eQIgn, boss: bQIgn } = makeBossEngine('valakas', Object.assign({}, illuCommon, { qiguIgnoreMr: true }), 504602);
    const { eng: eQMr, boss: bQMr } = makeBossEngine('valakas', Object.assign({}, illuCommon, { qiguIgnoreMr: false }), 504602);
    bQIgn.ac = -150; bQIgn.mr = 200;
    bQMr.ac = -150; bQMr.mr = 200;
    eQIgn.player.u = bQIgn.u + 1.2; eQIgn.player.v = bQIgn.v;
    eQMr.player.u = bQMr.u + 1.2; eQMr.player.v = bQMr.v;
    eQIgn.dispatchCommand({ type: 'select_mob', mobUid: bQIgn.uid });
    eQMr.dispatchCommand({ type: 'select_mob', mobUid: bQMr.uid });
    eQIgn.drainEvents(); eQMr.drainEvents();
    eQIgn.advance(50); eQMr.advance(50);
    const dIgn = eQIgn.drainEvents().find((e) => e.type === 'damage_number' && e.target === 'mob');
    const dMr = eQMr.drainEvents().find((e) => e.type === 'damage_number' && e.target === 'mob');
    assert.ok(dIgn && dMr && dIgn.hit && dMr.hit, '奇古獸普攻對 AC -150 應 100% 必中');
    const mrRatio = dIgn.dmg / dMr.dmg;
    assert.ok(mrRatio >= 1.20 && mrRatio <= 1.32, `qiguIgnoreMr 對 MR=200 穿透 50% 應為約 1.25x，實得 ${mrRatio.toFixed(2)}`);

    // 4. 顯式 isQigu: false 時尊重旗標，不走奇古獸魔攻
    const { eng: eNoQ, boss: bNoQ } = makeBossEngine('baphomet', Object.assign({}, illuCommon, { isQigu: false }), 504603);
    eNoQ.player.u = bNoQ.u + 1.2; eNoQ.player.v = bNoQ.v;
    eNoQ.dispatchCommand({ type: 'select_mob', mobUid: bNoQ.uid });
    eNoQ.drainEvents();
    eNoQ.advance(50);
    const noQAtk = eNoQ.drainEvents().find((e) => e.type === 'player_attack');
    assert.ok(noQAtk && !noQAtk.magic, '顯式 isQigu: false 時不可強制觸發奇古獸魔攻');
});

test('v5.0.4 P1-3: 幻術師快捷列去除重複、全對應 js/00-data.js 真實鍵值且心靈破壞與化身／歐吉光環運作正常', () => {
    const dbSkills = loadDbSkills();
    const bars = combat.buildHotbarForClass('illusion', 'i_qigu');
    assert.equal(bars.length, 10);
    assert.equal(bars[1].id, 'sk_illu_confuse');   // 槽 2
    assert.equal(bars[2].id, 'sk_illu_ogre');      // 槽 3
    assert.equal(bars[4].id, 'sk_illu_avatar');    // 槽 5
    assert.equal(bars[5].id, 'sk_illu_mindbreak'); // 槽 6
    assert.equal(bars[6].id, 'sk_illu_mirror');    // 槽 7
    assert.deepEqual(bars[6].cycleGroup, ['sk_illu_mirror', 'sk_illu_ogre', 'sk_illu_avatar']);

    // 技能槽（2, 3, 5, 6, 7）皆不重複且全數存在於 DB.skills
    const skillIds = [bars[1].id, bars[2].id, bars[4].id, bars[5].id, bars[6].id];
    assert.equal(new Set(skillIds).size, 5, '幻術師技能槽不可有重複技能');
    for (const sid of skillIds) {
        assert.ok(dbSkills[sid], `幻術師技能 ${sid} 必須存在於 js/00-data.js DB.skills`);
    }

    // 驗證圖示檔案真實存在於 assets/icons/skills/
    const sceneDataSrc = fs.readFileSync('rpg/rpg-scene-data.js', 'utf8');
    for (const [k, fname] of [
        ['sk_illu_mindbreak', '心靈破壞.png'],
        ['sk_illu_avatar', '幻覺：化身.png'],
        ['sk_illu_ogre', '幻覺：歐吉.png']
    ]) {
        assert.ok(sceneDataSrc.includes(k), `CLASSIC_HOTBAR_ICONS 缺少 ${k}`);
        assert.equal(fs.existsSync(path.join('assets/icons/skills', fname)), true, `缺少技能圖示 ${fname}`);
    }

    // 實戰驗證：槽 6 心靈破壞可斷招造成高階魔傷；槽 5 幻覺：化身與槽 3 幻覺：歐吉共享給全隊
    const { eng, boss } = makeBossEngine('toi_phantom', { cls: 'illusion', int: 55, itemSp: 2, magicDmg: 22, mmp: 500 }, 504701);
    boss.castState = { skn: '眼魔凝視', duration: 2.0, elapsed: 0.5, castU: boss.u, castV: boss.v, radius: 4 };
    eng.player.u = boss.u + 3.5; eng.player.v = boss.v;
    eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

    const rMb = eng.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(rMb.ok, true);
    assert.equal(rMb.interrupted, true, '心靈破壞應可打斷首領詠唱');
    assert.ok(rMb.dmg > 200, `心靈破壞傷害應顯著高於 200，實得 ${rMb.dmg}`);
    assert.equal(eng.player.mp, 500 - 24);

    const rAv = eng.dispatchCommand({ type: 'use_hotbar', slot: 5 });
    const rOg = eng.dispatchCommand({ type: 'use_hotbar', slot: 3 });
    assert.equal(rAv.ok, true);
    assert.equal(rAv.teamShared, true);
    assert.equal(rOg.ok, true);
    assert.equal(rOg.teamShared, true);
    const aura = eng.getTeamAuraBonuses();
    assert.equal(aura.extraDmg, 14, '幻覺：化身(+10)＋幻覺：歐吉(+4) 團隊額傷應為 14');
    assert.equal(aura.meleeHit, 4);
});

test('v5.0.4 P2: 近戰普攻每 4 命中回 2 MP、王族／騎士降耗魔與妖精三重矢 0.95x 倍率', () => {
    // 1. 驗證耗魔下修
    const royalBars = combat.buildHotbarForClass('royal', '');
    const knightBars = combat.buildHotbarForClass('knight', '');
    assert.equal(royalBars[5].mp, 18, 'sk_royal_callally 耗魔應為 18');
    assert.equal(knightBars[5].mp, 8, 'sk_shock_stun 耗魔應為 8');

    // 2. 近戰物理職普攻每命中 4 下回復 2 MP（且不超過 mmp）
    const { eng: eK, boss: bK } = makeBossEngine('baphomet', {
        cls: 'knight', meleeHit: 200, meleeDmg: 50, attackIntervalSec: 0.2, mpRegen: 0, mmp: 100
    }, 504801);
    bK.ac = 10;
    eK.player.u = bK.u + 1.2; eK.player.v = bK.v;
    eK.player.mp = 50;
    eK.dispatchCommand({ type: 'select_mob', mobUid: bK.uid });
    // 跑 1.0 秒（低於 2.0s 自然回魔週期，可攻擊約 4-5 次）
    for (let i = 0; i < 20; i++) eK.advance(50);
    const kHits = eK.drainEvents().filter((e) => e.type === 'damage_number' && e.target === 'mob' && e.hit).length;
    assert.ok(kHits >= 4, `應至少命中 4 下，實得 ${kHits}`);
    assert.equal(eK.player.mp, 50 + Math.floor(kHits / 4) * 2, '每命中 4 下應精確回復 2 MP');

    // 不超過 mmp 上限
    eK.player.mp = 99;
    for (let i = 0; i < 16; i++) eK.advance(50);
    assert.ok(eK.player.mp <= eK.player.mmp);

    // 3. 妖精三重矢每箭 0.95x 倍率（3 箭合計 2.85x；開啟精準射擊排除 d20=1 5% 隨機 Miss 雜訊）
    const elfStats = {
        cls: 'elf', isRanged: true, rangedDmg: 100, rangedHit: 200, rangedCrit: 0,
        extraDmg: 20, wpnDmgS: 20, wpnDmgL: 20, mmp: 200, liveBuffFlags: { preciseShot: true }
    };
    const { eng: eElf, boss: bElf } = makeBossEngine('baphomet', elfStats, 504802);
    bElf.ac = 10; bElf.dr = 0; bElf.hard = false;
    eElf.player.u = bElf.u + 4.0; eElf.player.v = bElf.v;
    eElf.dispatchCommand({ type: 'select_mob', mobUid: bElf.uid });
    const rTri = eElf.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(rTri.ok, true);
    assert.equal(rTri.hits, 3);
    // 單箭基底範圍 121..140；0.95x 範圍 114..133，3 箭期望 ~370.5（舊 0.85x 僅 ~331）
    let totalTri = 0;
    for (let s = 0; s < 20; s++) {
        const { eng: ee, boss: bb } = makeBossEngine('baphomet', elfStats, 504810 + s);
        bb.ac = 10; bb.dr = 0; bb.hard = false;
        ee.player.u = bb.u + 4.0; ee.player.v = bb.v;
        ee.dispatchCommand({ type: 'select_mob', mobUid: bb.uid });
        totalTri += ee.dispatchCommand({ type: 'use_hotbar', slot: 6 }).dmg;
    }
    const avgTri = totalTri / 20;
    assert.ok(avgTri >= 358 && avgTri <= 385, `三重矢平均總傷應符合 0.95x（期望 ~370），實得 ${avgTri.toFixed(1)}`);
});

test('v5.0.4 規範守門: rpg-combat.js 零 Emoji 且本線修改檔零台灣禁用詞', () => {
    const combatSrc = fs.readFileSync('rpg/rpg-combat.js', 'utf8');
    const sceneDataSrc = fs.readFileSync('rpg/rpg-scene-data.js', 'utf8');
    const testSrc = fs.readFileSync('tests/unit/v504-combat-balance.test.mjs', 'utf8');
    const emojiRe = /[\u{1F300}-\u{1FAFF}]/u;
    assert.equal(emojiRe.test(combatSrc), false, 'rpg/rpg-combat.js 不可含 Emoji');

    const banned = ['坯子', '單抽', '裸衝', '概率', '默認', '詞條', '拉滿', '信息', '界面']; // lint-allow-forbidden
    for (const [name, src] of [['rpg/rpg-combat.js', combatSrc], ['rpg/rpg-scene-data.js', sceneDataSrc]]) {
        for (const word of banned) {
            assert.equal(src.includes(word), false, `${name} 不可含禁用詞「${word}」`);
        }
    }
    assert.ok(testSrc.length > 0);
});
