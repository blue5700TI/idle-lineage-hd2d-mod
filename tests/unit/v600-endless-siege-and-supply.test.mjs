import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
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
});
