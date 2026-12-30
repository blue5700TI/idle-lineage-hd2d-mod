import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm, { runInNewContext } from 'node:vm';
import { evaluatePairedCohort } from '../../scripts/verify-endless-split-defense.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const maps = require('../../rpg/map-prototype.js');
const iso = require('../../rpg/iso-math.js');
const combat = require('../../rpg/rpg-combat.js');
const bossHall = require('../../rpg/rpg-boss-hall.js');
const siegeApi = require('../../rpg/rpg-siege-defense.js');
const legionPrep = require('../../mod/mod-legion-prep.js');

function loadDbItems() {
    const sb = { window: {} };
    sb.globalThis = sb;
    runInNewContext(readFileSync(join(ROOT, 'js/00-data.js'), 'utf8') + '\n;__DB = DB;', sb);
    return sb.__DB.items;
}

test('v6.0.0 三守點部署：支援 0~7 名傭兵、3 人預設 1/1/1、7 人預設 3/3/1，寵物維持跟隨主角', () => {
    const makeMercs = (n) => Array.from({ length: n }, (_, i) => ({
        uid: 'm_' + i,
        kind: 'merc',
        cls: i === 2 ? 'mage' : 'knight',
        name: '傭兵' + i
    }));

    for (let n = 0; n <= 7; n++) {
        const list = makeMercs(n);
        // 混入 1 隻寵物，驗證不佔守點名額
        list.push({ uid: 'pet_dog', kind: 'pet', cls: 'pet', name: '杜賓狗' });
        const dep = siegeApi.buildDefaultAssignments(list, 'balanced');
        assert.equal(dep.pet_dog, undefined, '寵物不應納入三守點配置');
        const counts = { nw: 0, ne: 0, tower: 0 };
        for (const v of Object.values(dep)) counts[v]++;
        assert.equal(counts.nw + counts.ne + counts.tower, n);
        if (n === 3) {
            assert.deepEqual(counts, { nw: 1, ne: 1, tower: 1 }, '3 傭兵預設必須為 1/1/1');
            assert.equal(dep.m_2, 'tower', '法師優先駐守中央守護塔');
        }
        if (n === 7) {
            assert.deepEqual(counts, { nw: 3, ne: 3, tower: 1 }, '7 傭兵預設必須為 3/3/1');
        }
    }
});

test('v6.0.0 無盡 5 波循環、單場 <=12 敵上限、塔血不回滿、波間二選一與 20 波封頂獎勵', () => {
    // 1. 檢查前 15 波結構與敵數上限 <= 12
    for (let w = 1; w <= 15; w++) {
        const spec = siegeApi.buildEndlessWaveSpec(w, 'authentic', 1.5, 1);
        assert.ok(spec.spawns.length >= 6 && spec.spawns.length <= 12, `第 ${w} 波敵數須 <= 12（實測=${spec.spawns.length}）`);
        if (w % 5 === 3) {
            const nwArt = spec.spawns.filter((s) => s.siegeGate === 'nw' && s.siegeRole === 'artillery').length;
            const neArt = spec.spawns.filter((s) => s.siegeGate === 'ne' && s.siegeRole === 'artillery').length;
            assert.ok(nwArt >= 1 && neArt >= 1, `第 ${w} 波（雙側攻城）西北與東北城門須同步刷出攻城手`);
        }
        if (w % 5 === 4) {
            assert.ok(spec.spawns.some((s) => s.siegeRole === 'sapper'), `第 ${w} 波必須包含爆破兵`);
        }
        if (w % 5 === 0) {
            assert.ok(spec.spawns.some((s) => s.siegeRole === 'commander' && s.isSiegeBoss), `第 ${w} 波必須包含敵軍主將`);
        }
    }

    // 2. 實戰推進至第 5 波完成 → 觸發波間二選一（修復城防 +20% vs 迎擊狂潮 +25% 獎勵）
    const siegeMap = maps.createBossHallArena('kent_siege', 601);
    const eng = combat.createCombatEngine({
        map: siegeMap,
        iso,
        bossHall,
        siegeApi,
        runtime: null,
        bossHallConfig: { bossId: 'kent_siege', difficulty: 'practice', formalMode: false, siegeVariant: 'endless', siegeDeploymentPreset: 'balanced' },
        seed: 60101,
        playerStats: { name: '亞丁王族', cls: 'royal', lv: 84, mhp: 5000, mmp: 1200, ac: -75, dr: 20 }
    });
    eng.setCompanions([
        { uid: 'mk', kind: 'merc', cls: 'knight', name: '騎士', lv: 80, mhp: 3500, hp: 3500, meleeDmg: 60, meleeHit: 80 },
        { uid: 'me', kind: 'merc', cls: 'elf', name: '妖精', lv: 80, mhp: 2800, hp: 2800, rangedDmg: 60, rangedHit: 85, attackKind: 'ranged', atkRange: 6 },
        { uid: 'mm', kind: 'merc', cls: 'mage', name: '法師', lv: 80, mhp: 2400, hp: 2400, magicDmg: 60, attackKind: 'mage', atkRange: 5.5, canHeal: true, healPower: 350 }
    ]);
    eng.spawnMobs();

    // 驗證第 1 波損血後，清到第 2 波塔血絕不自動回滿
    eng.damageSiegeTower(3000, eng.state.mobs[0]);
    const hpAfterHit = eng.getSiegeState().tower.hp;
    assert.ok(hpAfterHit < eng.getSiegeState().tower.maxHp);

    let interOpenCount = 0;
    for (let w = 1; w <= 5; w++) {
        for (const m of eng.state.mobs.slice()) {
            if (m.state !== combat.MOB_STATES.DEAD) eng.damageMob(m, m.hp + 99999, { hit: true, melee: true });
        }
        for (const ev of eng.drainEvents()) {
            if (ev.type === 'siege_intermission_open') interOpenCount++;
        }
        if (w < 5) {
            for (let s = 0; s < 55; s++) eng.advance(50);
            eng.drainEvents();
            assert.equal(eng.getSiegeState().tower.hp, hpAfterHit, '跨波守護塔耐久絕不可自動回滿');
        }
    }
    assert.equal(interOpenCount, 1, '完成第 5 波後必須觸發波間二選一');
    const stInter = eng.getSiegeState();
    assert.ok(stInter.intermission && stInter.intermission.active === true);

    // 選擇修復城防：立即恢復 20% 最大塔血並推進第 6 波
    const rRepair = eng.chooseSiegeIntermission('repair');
    assert.equal(rRepair.ok, true);
    assert.equal(rRepair.healed, Math.round(stInter.tower.maxHp * 0.20));
    for (let s = 0; s < 30; s++) eng.advance(50);
    assert.equal(eng.getSiegeState().waveNumber, 6);

    // 測試戰中個別調派守點
    const rMove = eng.setSiegeMemberPost('mk', 'ne');
    assert.equal(rMove.ok, true);
    assert.equal(eng.getSiegeState().deployment.mk, 'ne');

    // 3. 驗證 20 波封頂獎勵且全部獎勵物品皆存在於 DB.items
    const dbItems = loadDbItems();
    const rew20 = siegeApi.computeEndlessMilestoneReward({ wavesCleared: 20, difficulty: 'authentic', formalMode: true, escalateRewardMult: 1.5, rng: () => 0.4 });
    const rew35 = siegeApi.computeEndlessMilestoneReward({ wavesCleared: 35, difficulty: 'authentic', formalMode: true, escalateRewardMult: 1.5, rng: () => 0.4 });
    assert.equal(rew20.capped, true);
    assert.equal(rew35.gold, rew20.gold, '超過 20 波後金幣獎勵必須封頂不無限膨脹');
    assert.equal(rew35.exp, rew20.exp, '超過 20 波後經驗獎勵必須封頂');
    for (const d of rew20.drops) {
        assert.ok(dbItems[d.id], `無盡守城獎勵 ${d.id} 必須存在於 DB.items`);
    }
});

test('v6.0.0 分兵戰術配對回歸（10 組快檢守門：7 傭兵 +20%、3 傭兵 +10%、攻城手塔傷 -25%）', () => {
    const res7 = evaluatePairedCohort(7, 10, 62000);
    const res3 = evaluatePairedCohort(3, 10, 63000);
    assert.ok(res7.waveLiftPct >= 20, `7 傭兵分兵波數中位數應提高 >=20%（實測=${res7.waveLiftPct}%）`);
    assert.ok(res3.waveLiftPct >= 10, `3 傭兵分兵波數中位數應提高 >=10%（實測=${res3.waveLiftPct}%）`);
    assert.ok(res7.pairedWinRatePct >= 70, `7 傭兵配對勝率應 >=70%（實測=${res7.pairedWinRatePct}%）`);
    assert.ok(res3.pairedWinRatePct >= 70, `3 傭兵配對勝率應 >=70%（實測=${res3.pairedWinRatePct}%）`);
    assert.ok(res7.artReductionPct >= 25, `7 傭兵前 5 波攻城手塔傷應降 >=25%（實測=${res7.artReductionPct}%）`);
    assert.ok(res3.artReductionPct >= 25, `3 傭兵前 5 波攻城手塔傷應降 >=25%（實測=${res3.artReductionPct}%）`);
});

test('v6.0.0 唯讀軍團補給缺口表：四態（不足／充足／不適用／無法取得資料）、預估金幣與零寫入', () => {
    const dbItems = loadDbItems();
    const slots = {
        1: {
            p: {
                name: '精靈神射', cls: 'elf', lv: 82, gold: 500000, classicMode: false,
                eq: { wpn: { id: 'wpn_demon_bow_hidden' }, arrow: { id: 'wpn_30', cnt: 200 } },
                inv: [{ id: 'potion_strong', cnt: 40 }, { id: 'scroll_poly', cnt: 3 }]
            },
            c: { setPot: 'potion_strong', setPoly: true, setTeleport: false, setAutoBuyPot: false, setAutoBuyArrow: true }
        },
        2: {
            p: {
                name: '血盟騎士', cls: 'knight', lv: 84, gold: 1000000, classicMode: false,
                eq: { wpn: { id: 'wpn_1' } },
                inv: [{ id: 'potion_heal', cnt: 150 }]
            },
            c: { setPot: 'potion_heal', setPoly: false, setTeleport: false }
        },
        3: {
            p: {
                name: '資料不全角色', cls: 'mage', lv: 50, gold: 1000, classicMode: false,
                eq: {},
                inv: null // 模擬缺少背包陣列
            },
            c: null
        }
    };
    let writeCalled = false;
    const res = legionPrep.computeLegionSupplyGaps({
        force: true,
        enabled: true,
        classicMode: false,
        currentSlot: 2,
        livePlayer: slots[2].p,
        liveConfig: slots[2].c,
        dbItems,
        potTarget: 100,
        arrowTarget: 1000,
        polyTarget: 10,
        readSlot: (s) => slots[s] || null,
        storage: { setItem: () => { writeCalled = true; } }
    });

    assert.equal(writeCalled, false, '補給缺口表必須 100% 純唯讀，絕不可寫入 storage');
    assert.equal(res.ok, true);
    assert.equal(res.rows.length, 3);

    const rElf = res.rows.find((r) => r.slot === 1);
    assert.equal(rElf.potion.status, 'low');
    assert.equal(rElf.potion.gap, 60);
    assert.equal(rElf.arrow.status, 'low');
    assert.equal(rElf.arrow.gap, 800);
    assert.equal(rElf.scroll.status, 'low');
    assert.equal(rElf.scroll.gap, 7);
    assert.ok(rElf.estGold > 0);

    const rKnight = res.rows.find((r) => r.slot === 2);
    assert.equal(rKnight.potion.status, 'ok');
    assert.equal(rKnight.arrow.status, 'na', '非弓類武器箭矢欄必須標示為不適用');
    assert.equal(rKnight.scroll.status, 'na', '未啟用自動變身／瞬移時卷軸欄應標示不適用');
    assert.equal(rKnight.estGold, 0);

    const rBroken = res.rows.find((r) => r.slot === 3);
    assert.equal(rBroken.potion.status, 'unknown');
    assert.equal(rBroken.arrow.status, 'unknown');
    assert.equal(rBroken.scroll.status, 'unknown');
});

test('v6.0.0 架構與行數守門：rpg-siege-hud 零 Emoji、三檔與 index.html 腳本數嚴格達標', () => {
    const hudAddSrc = readFileSync(join(ROOT, 'rpg/rpg-siege-hud.js'), 'utf8');
    const siegeSrc = readFileSync(join(ROOT, 'rpg/rpg-siege-defense.js'), 'utf8');
    assert.equal(/\p{Extended_Pictographic}/u.test(hudAddSrc), false, 'rpg/rpg-siege-hud.js 不可包含 Emoji');
    assert.equal(/\p{Extended_Pictographic}/u.test(siegeSrc), false, 'rpg/rpg-siege-defense.js 不可包含 Emoji');

    const sceneLines = readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8').split(/\r?\n/).length;
    const hudLines = readFileSync(join(ROOT, 'rpg/rpg-scene-hud.js'), 'utf8').split(/\r?\n/).length;
    const entLines = readFileSync(join(ROOT, 'rpg/rpg-scene-entities.js'), 'utf8').split(/\r?\n/).length;
    assert.ok(sceneLines <= 1400, `rpg-scene.js 超限 (${sceneLines}/1400)`);
    assert.ok(hudLines <= 2200, `rpg-scene-hud.js 超限 (${hudLines}/2200)`);
    assert.ok(entLines <= 1450, `rpg-scene-entities.js 超限 (${entLines}/1450)`);

    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const scripts = (html.match(/<script\s+src=/gi) || []).length;
    assert.ok(scripts <= 75, `index.html <script src> 不可超過 75（目前=${scripts}）`);
    assert.equal(existsSync(join(ROOT, 'rpg/rpg-siege-hud.js')), true);

    // P2-9：sw.js 備援白名單涵蓋 rpg-siege-hud
    const swSrc = readFileSync(join(ROOT, 'sw.js'), 'utf8');
    assert.ok(swSrc.includes('rpg-siege-hud'), 'sw.js 備援白名單須涵蓋 rpg-siege-hud');
});

test('v6.0.1 Opus 紅隊回歸：爆破兵無人攔截必引爆、不計我方擊殺、塔毀最後一擊入帳、正式未滿5波零獎勵、波間撤離與 HOLD 守點待命', () => {
    // 1. P1-1 + P2-2 + P2-3：第 4 波爆破兵在無人防守時必須啟動引信、成功引爆並計入塔毀最後一擊，且自爆不計我方擊殺
    const siegeMap = maps.createBossHallArena('kent_siege', 6011);
    const eng = combat.createCombatEngine({
        map: siegeMap, iso, bossHall, siegeApi, runtime: null,
        bossHallConfig: { bossId: 'kent_siege', difficulty: 'authentic', formalMode: true, siegeVariant: 'endless', siegeDeploymentPreset: 'balanced' },
        liveSyncMode: true,
        seed: 60111,
        playerStats: { name: '測試員', cls: 'royal', lv: 80, mhp: 5000, mmp: 1000 }
    });
    eng.spawnMobs();
    eng.setAutoCombat(false);
    eng.dispatchCommand({ type: 'cancel' });
    eng.player.u = 25;
    eng.player.v = 24;
    // 清掉前 3 波直達第 4 波（含爆破兵）
    for (let w = 1; w <= 3; w++) {
        for (const m of eng.state.mobs.slice()) eng.damageMob(m, m.hp + 99999, { hit: true, melee: true });
        for (let s = 0; s < 55; s++) eng.advance(50);
    }
    assert.equal(eng.getSiegeState().waveNumber, 4);
    // 先清掉第 4 波其他兵種，僅保留爆破兵單獨驗證「爆破兵無人攔截必啟動引信＋最後一擊炸毀守護塔」
    for (const m of eng.state.mobs.slice()) {
        if (m.siegeRole !== 'sapper') eng.damageMob(m, m.hp + 99999, { hit: true, melee: true });
    }
    const killsBeforeSapper = eng.getSiegeState().kills;
    // 把守護塔調成 500 血測試爆破兵最後一擊炸毀塔時是否記錄 sappersExploded>=1 且正式未滿5波 0 獎勵
    eng.damageSiegeTower(eng.getSiegeState().tower.hp - 500, eng.state.mobs[0]);
    eng.drainEvents();
    let armedCnt = 0;
    let explodedCnt = 0;
    let failRep = null;
    for (let s = 0; s < 320; s++) {
        eng.advance(50);
        for (const ev of eng.drainEvents()) {
            if (ev.type === 'siege_sapper_arm') armedCnt++;
            if (ev.type === 'siege_sapper_explode') explodedCnt++;
            if (ev.type === 'boss_hall_failed') failRep = ev.report;
        }
        if (failRep) break;
    }
    assert.ok(armedCnt >= 1, '無人攔截時爆破兵必須啟動引信');
    assert.ok(explodedCnt >= 1, '無人攔截時爆破兵必須成功引爆');
    assert.ok(failRep, '守護塔遭爆破摧毀應觸發 boss_hall_failed');
    assert.ok(failRep.siegeSummary.laneStats.tower.sappersExploded >= 1, 'P2-2：塔毀最後一擊必須計入 sappersExploded');
    assert.ok(failRep.siegeSummary.sapperTowerDmg > 0, 'P2-2：塔毀最後一擊必須計入 sapperTowerDmg');
    assert.equal(failRep.siegeSummary.kills, killsBeforeSapper, 'P2-3：爆破兵自爆不可計入我方擊殺數');
    assert.equal(failRep.loot.gold, 0, 'P1-2：正式無盡未滿 5 波戰報金幣必須為 0');
    assert.equal(failRep.loot.exp, 0, 'P1-2：正式無盡未滿 5 波戰報經驗必須為 0');
    assert.equal(failRep.loot.drops.length, 0, 'P1-2：正式無盡未滿 5 波戰報掉落必須為空');
    assert.equal(failRep.siegePayout, undefined, 'P1-2：正式無盡未滿 5 波不可產生 siegePayout');

    // 2. P1-5 + P2-4 + P2-5 + P2-6：滿 5 波波間結算撤離發 boss_hall_cleared、結算後禁選波間、里程碑 5 波與 6 波同獎
    const r5 = siegeApi.computeEndlessMilestoneReward({ wavesCleared: 5, difficulty: 'authentic', formalMode: true, rng: () => 0.4 });
    const r6 = siegeApi.computeEndlessMilestoneReward({ wavesCleared: 6, difficulty: 'authentic', formalMode: true, rng: () => 0.4 });
    assert.equal(r5.gold, r6.gold, 'P2-6：第 5 波與第 6 波應領相同第 1 階里程碑金幣');
    assert.equal(r5.exp, r6.exp, 'P2-6：第 5 波與第 6 波應領相同第 1 階里程碑經驗');

    const engExt = combat.createCombatEngine({
        map: maps.createBossHallArena('kent_siege', 6012), iso, bossHall, siegeApi, runtime: null,
        bossHallConfig: { bossId: 'kent_siege', difficulty: 'authentic', formalMode: true, siegeVariant: 'endless', siegeDeploymentPreset: 'balanced' },
        liveSyncMode: true,
        seed: 60122,
        playerStats: { name: '測試員', cls: 'royal', lv: 82, mhp: 5000, mmp: 1000 }
    });
    engExt.setCompanions([
        { uid: 'mk', kind: 'merc', cls: 'knight', name: '騎士', lv: 80, mhp: 3500, hp: 3500, meleeDmg: 60, meleeHit: 80 },
        { uid: 'mi', kind: 'merc', cls: 'illusion', name: '幻術士', lv: 80, mhp: 2600, hp: 2600, magicDmg: 60, attackKind: 'mage', atkRange: 5.5 },
        { uid: 'me', kind: 'merc', cls: 'elf', name: '妖精', lv: 80, mhp: 2800, hp: 2800, rangedDmg: 60, rangedHit: 85, attackKind: 'ranged', atkRange: 6 }
    ]);
    engExt.spawnMobs();
    // P2-8：幻術士原版鍵名 'illusion' 應優先駐守中央守護塔
    assert.equal(engExt.getSiegeState().deployment.mi, 'tower', 'P2-8：幻術士 illusion 應被識別為法系優先守塔');

    // P2-1：按 HOLD 待命時，西北門騎士不可瞬移 17 格回主角身邊（主角移去遠處 24,24）
    engExt.player.u = 24;
    engExt.player.v = 24;
    engExt.setTacticMode(combat.TACTIC_MODES.HOLD, { manual: true });
    const kBeforeU = engExt.state.companions[0].u;
    const kBeforeV = engExt.state.companions[0].v;
    for (let s = 0; s < 10; s++) engExt.advance(50);
    assert.ok(Math.hypot(engExt.state.companions[0].u - kBeforeU, engExt.state.companions[0].v - kBeforeV) < 2.5, 'P2-1：HOLD 期間駐守守點之傭兵不可瞬移回主角身邊');

    // 未滿 5 波呼叫結算撤離必須被拒
    assert.equal(engExt.extractSiegeEndless().ok, false);
    for (let w = 1; w <= 5; w++) {
        for (const m of engExt.state.mobs.slice()) engExt.damageMob(m, m.hp + 99999, { hit: true, melee: true });
        if (w < 5) for (let s = 0; s < 55; s++) engExt.advance(50);
    }
    engExt.drainEvents();
    const extRes = engExt.extractSiegeEndless();
    assert.equal(extRes.ok, true, 'P1-5：滿 5 波後波間必須允許主動結算撤離');
    const extEvs = engExt.drainEvents();
    const clrEv = extEvs.find((e) => e.type === 'boss_hall_cleared');
    assert.ok(clrEv, 'P1-5+P2-5：主動結算撤離必須發 boss_hall_cleared 並帶獎勵');
    assert.equal(clrEv.report.siegeSummary.failReason, 'extracted');
    assert.ok(clrEv.report.siegePayout && clrEv.report.siegePayout.gold > 0);
    // P2-4：結算後不可再呼叫 chooseSiegeIntermission 疊狂潮
    assert.equal(engExt.chooseSiegeIntermission('escalate').ok, false, 'P2-4：已結算後不可再選波間選項');

    // 3. P2-10：背包內遺物箭筒辨識為無限箭矢，且目前角色優先讀 liveConfig
    const dbItems = loadDbItems();
    const gapRes = legionPrep.computeLegionSupplyGaps({
        force: true, enabled: true, classicMode: false,
        currentSlot: 1,
        player: {
            name: '測試弓手', cls: 'elf', lv: 82, gold: 100000, classicMode: false,
            eq: { wpn: { id: 'wpn_demon_bow_hidden' } },
            inv: [{ id: 'potion_strong', cnt: 100 }, { id: 'relic_quiver_convenience', cnt: 1 }],
            config: { setPot: 'potion_heal', setPoly: false }
        },
        liveConfig: { setPot: 'potion_strong', setPoly: true, setTeleport: false },
        dbItems: Object.assign({}, dbItems, { relic_quiver_convenience: { n: '改造便利箭筒', type: 'wpn', isArrow: true, relic: true, p: 10000 } }),
        readSlot: () => null
    });
    assert.equal(gapRes.rows[0].potion.itemId, 'potion_strong', 'P2-10：目前角色應優先採用即時 DOM 設定而非舊 config');
    assert.equal(gapRes.rows[0].arrow.status, 'ok', 'P2-10：背包內有遺物箭筒時應辨識為無限箭矢充足');
    assert.equal(gapRes.rows[0].scroll.status, 'low', 'P2-10：即時勾選 setPoly 後卷軸缺口應立即反映');
});

test('v6.0.2 GPT 終審回歸：狂潮風險鎖定、安全區 7 秒不離崗、HUD 重新守城與離場清計時器、23 城鎮不誤開職業書商', () => {
    // 1. P1-B：第 5 波選狂潮後立即撤離必拒（intermission_required）；選狂潮後中毒陣亡不可白拿 +25%；撐完第 6～10 波至第 10 波波間才生效 1.25x
    const mkEndless = (seed) => combat.createCombatEngine({
        map: maps.createBossHallArena('kent_siege', seed), iso, bossHall, siegeApi, runtime: null,
        bossHallConfig: { bossId: 'kent_siege', difficulty: 'authentic', formalMode: true, siegeVariant: 'endless', siegeDeploymentPreset: 'balanced' },
        liveSyncMode: true,
        seed,
        playerStats: { name: '風險測試王族', cls: 'royal', lv: 82, mhp: 5000, mmp: 1000 }
    });
    const clearWaves = (eng, count) => {
        for (let w = 0; w < count; w++) {
            for (const m of eng.state.mobs.slice()) eng.damageMob(m, m.hp + 99999, { hit: true, melee: true });
            if (w < count - 1) for (let s = 0; s < 55; s++) eng.advance(50);
        }
    };
    const engRisk = mkEndless(60201);
    engRisk.spawnMobs();
    clearWaves(engRisk, 5);
    assert.equal(engRisk.getSiegeState().wavesCleared, 5);
    const escRes = engRisk.chooseSiegeIntermission('escalate');
    assert.equal(escRes.ok, true);
    assert.equal(escRes.escalateRewardMult, 1.0, '剛選狂潮尚未打完風險波次，已鎖定倍率必須仍為 1.0');
    assert.equal(escRes.projectedEscalateRewardMult, 1.25);
    // 選完狂潮已離開波間，立即呼叫撤離必須被拒
    const badExt = engRisk.extractSiegeEndless();
    assert.equal(badExt.ok, false);
    assert.equal(badExt.reason, 'intermission_required', '非波間禁止呼叫結算撤離');
    // 若此時立刻中毒陣亡，獎勵不得吃到 +25%
    engRisk.drainEvents();
    engRisk.player.hp = 1;
    engRisk.player.poisonUntil = engRisk.state.simTimeSec + 8;
    engRisk.player.poisonTickDmg = 500;
    engRisk.player.poisonNextAt = engRisk.state.simTimeSec;
    engRisk.advance(50);
    const deadEv = engRisk.drainEvents().find((e) => e.type === 'boss_hall_cleared');
    assert.ok(deadEv);
    const baseR5 = siegeApi.computeEndlessMilestoneReward({ wavesCleared: 5, difficulty: 'authentic', formalMode: true, escalateRewardMult: 1.0, rng: () => 0.4 });
    assert.equal(deadEv.report.loot.gold, baseR5.gold, '未打完狂潮波次即陣亡，絕不可多領 +25% 金幣');

    // 實際打通第 6～10 波抵達第 10 波波間並撤離，才生效 1.25x
    const engEarn = mkEndless(60202);
    engEarn.spawnMobs();
    clearWaves(engEarn, 5);
    engEarn.chooseSiegeIntermission('escalate');
    for (let s = 0; s < 35; s++) engEarn.advance(50);
    clearWaves(engEarn, 5);
    assert.equal(engEarn.getSiegeState().wavesCleared, 10);
    assert.equal(engEarn.getSiegeState().escalateRewardMult, 1.25, '實際通關狂潮風險 5 波後，獎勵倍率應鎖定為 1.25');
    const earnExt = engEarn.extractSiegeEndless();
    assert.equal(earnExt.ok, true);
    const exp10 = siegeApi.computeEndlessMilestoneReward({ wavesCleared: 10, difficulty: 'authentic', formalMode: true, escalateRewardMult: 1.25, rng: () => 0.4 });
    assert.equal(earnExt.report.loot.gold, exp10.gold, '完成狂潮輪次後撤離應獲得 1.25x 獎勵');

    // 2. P2-A：主角進入安全區 (24,24) 下，HOLD 與 support 西北門傭兵連續推進 7 秒（140 幀）絕不步行離崗
    for (const mode of ['hold', 'support']) {
        const engSafe = combat.createCombatEngine({
            map: maps.createBossHallArena('kent_siege', mode === 'hold' ? 60203 : 60204), iso, bossHall, siegeApi, runtime: null,
            bossHallConfig: { bossId: 'kent_siege', difficulty: 'authentic', formalMode: true, siegeVariant: 'endless', siegeDeploymentPreset: 'custom', siegeDeployment: { nw_guard: 'nw' } },
            liveSyncMode: true,
            seed: mode === 'hold' ? 60203 : 60204,
            playerStats: { name: '安全區測試王族', cls: 'royal', lv: 82, mhp: 5000, mmp: 1000 }
        });
        engSafe.setCompanions([
            { uid: 'nw_guard', kind: 'merc', cls: mode === 'hold' ? 'knight' : 'mage', name: mode === 'hold' ? '守門騎士' : '守門法師', lv: 82, mhp: 3600, hp: 3600, meleeDmg: 60, meleeHit: 80, canHeal: mode === 'support', healPower: 300, tacticMode: mode === 'support' ? 'support' : 'assist' }
        ]);
        engSafe.spawnMobs();
        assert.equal(engSafe.getSiegeState().deployment.nw_guard, 'nw');
        engSafe.player.u = 24;
        engSafe.player.v = 24;
        if (mode === 'hold') engSafe.setTacticMode(combat.TACTIC_MODES.HOLD, { manual: true });
        else engSafe.state.companions[0].tacticMode = 'support';
        for (let s = 0; s < 140; s++) engSafe.advance(50);
        const c0 = engSafe.state.companions[0];
        const distToNw = Math.hypot(c0.u - 9.4, c0.v - 11.0);
        assert.ok(distToNw < 2.8, `P2-A (${mode})：主角在安全區 7 秒後西北門傭兵仍須堅守崗位（實際距西北門=${distToNw.toFixed(2)}）`);
    }

    // 3. P1-A + P2-C：HUD 原始碼層＋實際執行 exitRetryBtnEl 回呼與 cleanupHud() 確認呼叫 startKentSiegeDefense 與 siegeHudCtrl.destroy()
    const hudSrc = readFileSync(join(ROOT, 'rpg/rpg-scene-hud.js'), 'utf8');
    assert.ok(/var\s*\{[^}]*startKentSiegeDefense[^}]*\}\s*=\s*hall;/.test(hudSrc), 'P1-A：rpg-scene-hud.js 必須從 hall 解構 startKentSiegeDefense');
    assert.ok(hudSrc.includes('ctx.siegeHudCtrl.destroy()'), 'P2-C：cleanupHud 必須呼叫 ctx.siegeHudCtrl.destroy()');
    {
        const retryCalls = [];
        let destroyed = false;
        const clickHandlers = new Map();
        const realRpgData = require('../../rpg/rpg-scene-data.js');
        const mkEl = (id) => {
            const node = {
                id,
                style: {},
                textContent: '',
                innerHTML: '',
                disabled: false,
                scrollTop: 0,
                scrollHeight: 100,
                clientHeight: 100,
                children: [],
                childNodes: [],
                firstChild: null,
                classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
                setAttribute: () => {},
                getAttribute: () => '',
                blur: () => {},
                appendChild: () => {},
                removeChild: () => {},
                click: () => { const fn = clickHandlers.get(id); if (fn) fn.call(node, { target: node, preventDefault: () => {}, stopPropagation: () => {} }); },
                addEventListener: (ev, fn) => { if (ev === 'click') clickHandlers.set(id, fn); },
                querySelector: (sel) => mkEl(id + ':' + sel),
                querySelectorAll: () => [],
                getContext: () => ({ clearRect: () => {}, fillRect: () => {}, beginPath: () => {}, arc: () => {}, fill: () => {}, stroke: () => {}, save: () => {}, restore: () => {}, fillText: () => {} })
            };
            return node;
        };
        const btnRetry = mkEl('rpg-exit-retry');
        const fakeDoc = {
            getElementById: (id) => (id === 'rpg-exit-retry' ? btnRetry : mkEl(id)),
            querySelector: () => mkEl('q'),
            querySelectorAll: () => [],
            createElement: (tag) => mkEl(tag),
            body: mkEl('body')
        };
        const hudVm = {
            console: { log: () => {}, warn: () => {}, error: () => {} },
            Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Map, Set, Error,
            setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {},
            localStorage: { getItem: () => null, setItem: () => {} },
            document: fakeDoc,
            window: null, globalThis: null,
            MOD_RPG_SCENE_HALL_MODAL: {
                createHallModalController: () => ({
                    enterBossHall: (...a) => retryCalls.push({ fn: 'enterBossHall', args: a }),
                    startBossRush: (...a) => retryCalls.push({ fn: 'startBossRush', args: a }),
                    startKentSiegeDefense: (...a) => retryCalls.push({ fn: 'startKentSiegeDefense', args: a }),
                    openBossHallModal: () => retryCalls.push({ fn: 'openBossHallModal' }),
                    applyPlayerStatsObj: () => {},
                    applySandboxPowerTier: () => {},
                    bindEntryControls: () => {}
                })
            },
            MOD_RPG_SCENE_REPORT: {
                createReportController: () => ({
                    isDeadInBossHall: () => false,
                    reshowDefeatReportIfDead: () => {},
                    handleBossHallCleared: () => {},
                    handleBossHallFailed: () => {},
                    showBattleReportModal: () => {}
                })
            },
            MOD_RPG_AUDIO: { createSfx: () => ({ play: () => {}, setMuted: () => {}, isMuted: () => true }), createBgm: () => ({ start: () => {}, stop: () => {}, setMuted: () => {}, setScene: () => {} }) },
            MOD_RPG_DATA: realRpgData
        };
        hudVm.window = hudVm;
        hudVm.globalThis = hudVm;
        vm.createContext(hudVm);
        vm.runInContext(hudSrc, hudVm);
        const fakeHudLayer = mkEl('hud-layer');
        fakeHudLayer.querySelector = (sel) => (sel === '#rpg-exit-retry' ? btnRetry : mkEl(sel));
        const fakeCtx = {
            D: realRpgData,
            iso,
            maps,
            combatApi: combat,
            bossHallApi: bossHall,
            options: {},
            initialQuality: 'hd2d',
            initialMorph: '原貌',
            initialWpnKey: 'sword1',
            initialPartyPreset: 'solo',
            originX: 640,
            originY: 400,
            H: 800,
            avatarName: '王子',
            sharedBuffDockEl: null,
            saveBridge: null,
            hudLayer: fakeHudLayer,
            overlay: mkEl('overlay'),
            canvas: mkEl('canvas'),
            embeddedClient: false,
            liveSyncMode: false,
            mapData: maps.createBossHallArena('kent_siege', 60205),
            engine: {
                player: { lv: 80, hp: 3000, mhp: 3000, mp: 800, mmp: 800, exp: 0, gold: 0, potions: 10, skillCds: {}, buffs: {}, learnedSkills: [] },
                state: { mobs: [], companions: [], autoCombat: true, simTimeSec: 10, bossHall: { settled: false } },
                getSiegeState: () => ({ difficulty: 'authentic', formalMode: true, variant: 'endless' }),
                dispatchCommand: () => {}
            },
            hallState: { selectedBossId: 'valakas', selectedDifficulty: 'practice', formalEntry: false, siegePreDeployment: { m1: 'nw' }, siegeDeployPreset: 'balanced' },
            siegeHudCtrl: { destroy: () => { destroyed = true; } },
            dpsCtrl: { destroy: () => {} },
            closeRpgScene: () => {}
        };
        const ctrl = hudVm.MOD_RPG_SCENE_HUD.createHudController(fakeCtx);
        ctrl.bindOverlayChromeEvents();
        btnRetry.click();
        assert.equal(retryCalls.length, 1, '點擊重新守城應只觸發 1 次入口呼叫');
        assert.equal(retryCalls[0].fn, 'startKentSiegeDefense', 'P1-A：守城模式點重試必須呼叫 startKentSiegeDefense 而非 enterBossHall');
        assert.equal(retryCalls[0].args[2].siegeVariant, 'endless', 'P1-A：重新守城必須沿用原 siegeVariant');
        ctrl.cleanupHud();
        assert.equal(destroyed, true, 'P2-C：cleanupHud() 必須呼叫 ctx.siegeHudCtrl.destroy() 清除波間倒數計時器');
    }

    // 4. P2-B：依原版 DB.towns 與 getShopItemsForNpc 驗證全 23 座城鎮，希培利亞與貝希摩斯絕不誤開職業書商
    const shopVm = {
        console: { log: () => {}, warn: () => {}, error: () => {} },
        Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Map, Set, Error,
        player: { cls: 'royal', lv: 80 },
        checkCanEquip: () => true,
        reqAllowsClass: () => true,
        loadUpAllows: () => false,
        window: null, globalThis: null
    };
    shopVm.window = shopVm;
    shopVm.globalThis = shopVm;
    vm.createContext(shopVm);
    vm.runInContext(readFileSync(join(ROOT, 'js/00-data.js'), 'utf8') + '\n;this.__DB = DB;', shopVm);
    const shopSrc = readFileSync(join(ROOT, 'js/13-shop-save.js'), 'utf8');
    const shopListBlock = shopSrc.slice(shopSrc.indexOf('const SHOP_LISTS ='), shopSrc.indexOf('function renderTownShop'));
    vm.runInContext(shopListBlock, shopVm);
    const isSupplyPotionNpc = (npc) => {
        if (!npc || npc.type !== 'shop') return false;
        const list = shopVm.getShopItemsForNpc(npc.id) || [];
        return list.some((id) => id === 'potion_heal' || id === 'potion_strong' || id === 'potion_ult' || id === 'potion_haste');
    };
    const sibelia = Object.values(shopVm.__DB.towns).find((t) => /希培利亞/.test(t.n || t.name || ''));
    const behemoth = Object.values(shopVm.__DB.towns).find((t) => /貝希摩斯/.test(t.n || t.name || ''));
    assert.ok(sibelia && behemoth, '應找到希培利亞與貝希摩斯城鎮定義');
    assert.equal((sibelia.npcs || []).find(isSupplyPotionNpc), undefined, 'P2-B：希培利亞不可誤開記憶水晶商');
    assert.equal((behemoth.npcs || []).find(isSupplyPotionNpc), undefined, 'P2-B：貝希摩斯不可誤開龍騎士書板商');
    const tiTown = shopVm.__DB.towns.town_ti || Object.values(shopVm.__DB.towns).find((t) => /說話之島/.test(t.n || t.name || ''));
    const tiNpc = (tiTown.npcs || []).find(isSupplyPotionNpc);
    assert.ok(tiNpc && tiNpc.id !== 'npc_gilen', 'P2-B：說話之島應開啟雜貨藥水商而非魔法書商吉倫');
});
