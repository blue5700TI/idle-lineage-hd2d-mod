import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sim = require('../../mod/mod-simulator.js');
const bossHall = require('../../rpg/rpg-boss-hall.js');

const SAMPLE_DB = {
    wpn_katana: { n: '武士刀', type: 'wpn', dmgS: 10, dmgL: 12, hit: 1, safe: 6, p: 28200 },
    wpn_longbow: { n: '尤米弓', type: 'wpn', ranged: true, dmgS: 8, dmgL: 8, hit: 2, safe: 6, p: 45000, tags: ['弓'] },
    wpn_wand: { n: '魔力短杖', type: 'wpn', dmgS: 6, dmgL: 6, hit: 0, mdmg: 3, safe: 6, p: 40000, tags: ['魔杖'] },
    wpn_mace: { n: '受祝福的釘錘', type: 'wpn', dmgS: 12, dmgL: 14, eff: 'crush', safe: 6, p: 50000, tags: ['雙手鈍器'] },
    wpn_relic_x: { n: '遺物武器', type: 'wpn', dmgS: 15, dmgL: 15, relic: true, noEnhance: true, safe: 0, p: 0 },
    amr_plate: { n: '金屬盔甲', type: 'arm', slot: 'armor', ac: 7, safe: 4, p: 35000 },
    acc_ring_hp: { n: '守護戒指', type: 'acc', slot: 'ring', ac: 1, safe: 0, p: 80000 }
};

test('v1.9.0 MOD-06 enhanceStepRates matches classic Lineage rules & rejects relics', () => {
    const rSafe = sim.enhanceStepRates('wpn', 6, 5, SAMPLE_DB.wpn_katana);
    assert.equal(rSafe.ok, true);
    assert.equal(rSafe.pOk, 1);
    assert.equal(rSafe.pBreak, 0);

    const r6 = sim.enhanceStepRates('wpn', 6, 6);
    assert.ok(Math.abs(r6.pOk - 1 / 3) < 1e-9);
    assert.ok(Math.abs(r6.pBreak - 2 / 3) < 1e-9);

    const r9 = sim.enhanceStepRates('wpn', 6, 9);
    assert.ok(Math.abs(r9.pOk - 1 / 6) < 1e-9);
    assert.ok(Math.abs(r9.pNone - 1 / 6) < 1e-9);
    assert.ok(Math.abs(r9.pBreak - 4 / 6) < 1e-9);

    const rArm = sim.enhanceStepRates('arm', 4, 7);
    assert.ok(Math.abs(rArm.pOk - 1 / 7) < 1e-9);

    const rAcc0 = sim.enhanceStepRates('acc', 0, 0);
    const rAcc2 = sim.enhanceStepRates('acc', 0, 2);
    assert.equal(rAcc0.pOk, 0.5);
    assert.equal(rAcc2.pOk, 0.25);

    const rRelic = sim.enhanceStepRates('wpn', 0, 0, SAMPLE_DB.wpn_relic_x);
    assert.equal(rRelic.ok, false);
});

test('v1.9.0 MOD-06 exact Markov DP matches analytical weapon +6->+7, +9->+10 & accessory rules', () => {
    // 武器 +6 -> +7：成功率 1/3 → 期望件數 3.0，單件消耗 1 卷 → 造出 1 件期望 3.0 卷
    const p67 = sim.simulateEnhancePlan({
        type: 'wpn', safe: 6, startEn: 6, goalEn: 7, strategy: 'norm',
        basePieceGold: 10000, normScrollGold: 22500
    });
    assert.equal(p67.ok, true);
    assert.ok(Math.abs(p67.survivalProb - 1 / 3) < 1e-9);
    assert.ok(Math.abs(p67.expectedPieces - 3) < 1e-9);
    assert.ok(Math.abs(p67.expectedNormScrolls - 3) < 1e-9);

    // 武器 +9 -> +10：pOk=1/6, pNone=1/6, pBreak=4/6 → 條件存活 = (1/6)/(5/6)=0.2，期望消耗白裝=5，每件期望耗卷 1/(5/6)=1.2 → 總耗卷=6.0
    const p910 = sim.simulateEnhancePlan({
        type: 'wpn', safe: 6, startEn: 9, goalEn: 10, strategy: 'norm',
        basePieceGold: 0, normScrollGold: 22500
    });
    assert.equal(p910.ok, true);
    assert.ok(Math.abs(p910.survivalProb - 0.2) < 1e-9);
    assert.ok(Math.abs(p910.expectedPieces - 5) < 1e-9);
    assert.ok(Math.abs(p910.expectedNormScrolls - 6) < 1e-9);

    // 飾品自動拒絕祝福卷軸策略並退回一般卷
    const pAcc = sim.simulateEnhancePlan({
        type: 'acc', safe: 0, startEn: 0, goalEn: 2, strategy: 'bless'
    });
    assert.equal(pAcc.ok, true);
    assert.equal(pAcc.strategy, 'norm');
    assert.equal(pAcc.expectedBlessScrolls, 0);
    assert.ok(pAcc.note.length > 0);
});

test('v1.9.0 MOD-06 smart_bless on safe-1 strictly beats norm-only on survival & expected pieces', () => {
    const norm = sim.simulateEnhancePlan({
        type: 'wpn', safe: 6, startEn: 0, goalEn: 7, strategy: 'norm',
        basePieceGold: 28200, normScrollGold: 22500, blessScrollGold: 67500
    });
    const smart = sim.simulateEnhancePlan({
        type: 'wpn', safe: 6, startEn: 0, goalEn: 7, strategy: 'smart_bless',
        basePieceGold: 28200, normScrollGold: 22500, blessScrollGold: 67500
    });
    assert.equal(norm.ok, true);
    assert.equal(smart.ok, true);
    assert.ok(smart.survivalProb > norm.survivalProb, 'smart_bless +5 貼祝卷應提高到 +7 存活率');
    assert.ok(smart.expectedPieces < norm.expectedPieces, 'smart_bless 應減少期望白裝消耗');
    assert.ok(smart.expectedBlessScrolls > 0);

    // 驗證前向累積存活率由上往下單調遞減，且末列精確等於 total survivalProb
    const norm9 = sim.simulateEnhancePlan({ type: 'wpn', safe: 6, startEn: 0, goalEn: 9, strategy: 'norm' });
    const smart9 = sim.simulateEnhancePlan({ type: 'wpn', safe: 6, startEn: 0, goalEn: 9, strategy: 'smart_bless' });
    for (const pl of [norm9, smart9]) {
        for (let i = 1; i < pl.steps.length; i++) {
            assert.ok(pl.steps[i].cumSurvivalToNext <= pl.steps[i - 1].cumSurvivalToNext + 1e-12, '累積存活率必須由上往下單調遞減');
        }
        assert.ok(Math.abs(pl.steps[pl.steps.length - 1].cumSurvivalToNext - pl.survivalProb) < 1e-9, '末列累積存活率應等於總達標存活率');
    }
    assert.ok(Math.abs(norm9.steps[6].cumSurvivalToNext - 1 / 3) < 1e-9);
    assert.ok(Math.abs(smart9.steps[6].cumSurvivalToNext - 2 / 3) < 1e-9);
});

test('v1.9.0 MOD-06 stopLoss respects keepLastOne & budget warnings', () => {
    const plan = sim.simulateEnhancePlan({
        type: 'wpn', safe: 6, startEn: 0, goalEn: 9, strategy: 'norm',
        basePieceGold: 50000, normScrollGold: 22500,
        ownedCount: 3, keepLastOne: true, budgetGold: 100000
    });
    assert.equal(plan.ok, true);
    assert.equal(plan.stopLoss.availablePieces, 2);
    const expectedAvailProb = 1 - Math.pow(1 - plan.survivalProb, 2);
    assert.ok(Math.abs(plan.stopLoss.ownedSuccessProb - expectedAvailProb) < 1e-9);
    assert.ok(plan.stopLoss.warnings.length >= 1, '超預算應產生停損警示');
});

test('v1.9.0 MOD-06 A/B evaluation is strictly read-only on player object', () => {
    const livePlayer = {
        name: '血盟盟主', cls: 'royal', avatar: '王子', lv: 55, mhp: 1200, mmp: 340,
        eq: {
            wpn: { id: 'wpn_katana', en: 6 },
            armor: { id: 'amr_plate', en: 4 }
        },
        d: {
            str: 24, dex: 14, con: 18, int: 20, wis: 15, cha: 18,
            ac: -30, dr: 10, mr: 40, er: 10,
            meleeDmg: 30, meleeHit: 40, meleeCrit: 12, meleeCritDmg: 50,
            rangedDmg: 18, rangedHit: 28, rangedCrit: 8, rangedCritDmg: 50,
            extraDmg: 6, extraHit: 8, magicDmg: 3, extraMp: 4, aspd: 0.55
        }
    };
    const beforeJson = JSON.stringify(livePlayer);
    const snap = sim.snapshotActorBase(livePlayer, SAMPLE_DB);
    const eqB = {
        wpn: { id: 'wpn_katana', en: 9, bless: 'bless' },
        armor: { id: 'amr_plate', en: 7, bless: 'bless' },
        ring1: { id: 'acc_ring_hp', en: 3 }
    };
    const mob = bossHall.resolveBossCombatProfile('blackelder', 'authentic', null);
    const evalA = sim.evaluateLoadout(snap, snap.baseEq, mob, { itemsDb: SAMPLE_DB });
    const evalB = sim.evaluateLoadout(snap, eqB, mob, { itemsDb: SAMPLE_DB });
    const cmp = sim.compareLoadouts(evalA, evalB);

    assert.equal(JSON.stringify(livePlayer), beforeJson, '玩家物件不可被任何模擬操作變動');
    assert.ok(evalB.offense.expectedDps > evalA.offense.expectedDps, '強化與祝福應提升 DPS');
    assert.ok(evalB.stats.ac < evalA.stats.ac, '提高防具強化應使 AC 更負更硬');
    assert.ok(evalB.defense.expectedDtps <= evalA.defense.expectedDtps, '高防應降低每秒承受傷害');
    assert.equal(cmp.winner, 'B');
});

test('v1.9.0 MOD-06 ranged/crush weapon evaluation & Boss soft floor parity', () => {
    const snap = sim.snapshotActorBase(null, SAMPLE_DB);
    const highAcBoss = { n: '試煉高防王', lv: 75, ac: -75, dr: 5, hp: 5000, hit: 60, dmg: [3, 40], db: 15, atkSpd: 1.2, boss: true, hard: true };
    const evalBow = sim.evaluateLoadout(snap, { wpn: { id: 'wpn_longbow', en: 7 } }, highAcBoss, { itemsDb: SAMPLE_DB });
    const evalCrush = sim.evaluateLoadout(snap, { wpn: { id: 'wpn_mace', en: 7 } }, highAcBoss, { itemsDb: SAMPLE_DB });
    assert.equal(evalBow.offense.isRanged, true);
    assert.equal(evalBow.stats.wpnDmgS, 8 + 7, '遠程弓類應計入銀箭小型傷害 +7');
    assert.equal(evalBow.stats.wpnDmgL, 8 + 6, '遠程弓類應計入銀箭大型傷害 +6');
    assert.equal(evalBow.contrib.unBonus, true, '銀箭應賦予對不死系加成');
    assert.ok(evalBow.offense.hitRatePct >= 10, 'Boss 軟下限＋5% 重擊＋5% 擦傷應維持合理命中底線');
    assert.ok(evalCrush.offense.expectedDmgPerSwing > 0);
});

test('v1.9.0 MOD-06 buildTrialHeroFromEval enforces isolation & validates anim-manifest prefixes', () => {
    const snap = sim.snapshotActorBase(null, SAMPLE_DB);
    const evalBow = sim.evaluateLoadout(snap, { wpn: { id: 'wpn_longbow', en: 8 } }, null, { itemsDb: SAMPLE_DB });
    const trialBow = sim.buildTrialHeroFromEval(evalBow, '配裝 B', 'dk', 'heroic', SAMPLE_DB);
    assert.equal(trialBow.trialMode, true);
    assert.equal(trialBow.formalMode, false, '試穿打王必須強制 formalMode=false');
    assert.equal(trialBow.hero.wpnKey, 'bow');
    assert.equal(trialBow.bossId, 'dk');

    // 王族沒有 wand 實檔前綴，必須自動退回 blunt 而非猜錯不存在的 staff/wand
    assert.equal(sim.resolveSafeAnimWpnKey(SAMPLE_DB.wpn_wand, 'royal'), 'blunt');
    assert.equal(sim.resolveSafeAnimWpnKey(SAMPLE_DB.wpn_wand, 'mage'), 'wand');
    assert.equal(sim.resolveSafeAnimWpnKey(SAMPLE_DB.wpn_mace, 'knight'), 'blunt');
});

test('v1.9.0 MOD-06 compareLoadouts handles tie & cross-tier Boss profiles', () => {
    const snap = sim.snapshotActorBase(null, SAMPLE_DB);
    const eq = { wpn: { id: 'wpn_katana', en: 6 }, armor: { id: 'amr_plate', en: 4 } };
    const bPractice = bossHall.resolveBossCombatProfile('baphomet', 'practice', null);
    const bHeroic = bossHall.resolveBossCombatProfile('baphomet', 'heroic', null);
    const ev1 = sim.evaluateLoadout(snap, eq, bPractice, { itemsDb: SAMPLE_DB });
    const ev2 = sim.evaluateLoadout(snap, eq, bPractice, { itemsDb: SAMPLE_DB });
    const evHeroic = sim.evaluateLoadout(snap, eq, bHeroic, { itemsDb: SAMPLE_DB });

    const tieCmp = sim.compareLoadouts(ev1, ev2);
    assert.equal(tieCmp.winner, 'tie');
    assert.equal(tieCmp.dpsDiff, 0);
    assert.ok(evHeroic.offense.ttkSec > ev1.offense.ttkSec, '英雄強化高血高防 TTK 應長於體驗版');
});
