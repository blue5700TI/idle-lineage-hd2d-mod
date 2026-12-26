import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const BOSS_HALL = require('../../rpg/rpg-boss-hall.js');
const COMBAT = require('../../rpg/rpg-combat.js');
const { createRuntime, MODES } = require('../../mod/mod-writer-lock.js');
const { createSaveBridge } = require('../../rpg/rpg-save-bridge.js');

function createMemStorage() {
    const m = new Map();
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(String(k), String(v)),
        removeItem: (k) => m.delete(String(k))
    };
}

test('v1.7.0 Boss Hall authentic difficulty matches js/00-data.js DB.mobs and scales heroic tier', () => {
    const fakeMobDb = {
        baphomet: { n: '巴風特', lv: 61, hp: 16000, ac: -65, mr: 80, exp: 2602, goldMin: 365, goldMax: 1354, atkSpd: 1.5, dmg: [3, 89], db: 27, hit: 73 },
        dk: { n: '死亡騎士', lv: 75, hp: 6000, ac: -72, mr: 100, exp: 6185, goldMin: 521, goldMax: 3155, atkSpd: 0.8, dmg: [2, 91], db: 18, hit: 76 },
        blackelder: { n: '黑長者', lv: 50, hp: 2500, ac: -45, mr: 90, exp: 2501, goldMin: 245, goldMax: 1121, atkSpd: 2.0, dmg: [3, 78], db: 59, hit: 73 }
    };

    const baphoAuth = BOSS_HALL.resolveBossCombatProfile('baphomet', 'authentic', fakeMobDb.baphomet);
    assert.equal(baphoAuth.hp, 16000);
    assert.equal(baphoAuth.lv, 61);

    const dkAuth = BOSS_HALL.resolveBossCombatProfile('dk', 'authentic', fakeMobDb.dk);
    assert.equal(dkAuth.hp, 6000);
    assert.equal(dkAuth.lv, 75);

    const beAuth = BOSS_HALL.resolveBossCombatProfile('blackelder', 'authentic', fakeMobDb.blackelder);
    assert.equal(beAuth.hp, 2500);
    assert.equal(beAuth.lv, 50);

    const beHeroic = BOSS_HALL.resolveBossCombatProfile('blackelder', 'heroic', fakeMobDb.blackelder);
    assert.equal(beHeroic.hp, 22000);
    assert.equal(beHeroic.castBaseDmg, 285);
    assert.equal(beHeroic.cdMult, 0.78);
    assert.ok(beHeroic.db > beAuth.db);

    const dkHeroic = BOSS_HALL.resolveBossCombatProfile('dk', 'heroic', fakeMobDb.dk);
    assert.equal(dkHeroic.hp, 45000);
    assert.equal(dkHeroic.castBaseDmg, 418);

    const bePractice = BOSS_HALL.resolveBossCombatProfile('blackelder', 'practice', fakeMobDb.blackelder);
    assert.equal(bePractice.hp, 900);
    assert.equal(bePractice.difficultyTag, 'practice');
});

test('v1.7.0 Boss Hall 32x32 arena maintains A* walkability from safe entrance to altar', () => {
    for (const bid of ['blackelder', 'baphomet', 'dk']) {
        const arena = MAPS.createBossHallArena(bid, 20261130);
        assert.equal(arena.width, 32);
        assert.equal(arena.height, 32);
        assert.equal(arena.isBossHall, true);
        assert.equal(arena.bossId, bid);
        assert.equal(arena.monsterSpawns.length, 1);

        const pathRes = ISO.findPath(arena, arena.spawnPoint.u, arena.spawnPoint.v, 16, 12);
        assert.equal(pathRes.found, true, `Path to altar must be walkable for ${bid}`);
        assert.equal(arena.getGround(Math.floor(arena.spawnPoint.u), Math.floor(arena.spawnPoint.v)), MAPS.GROUND.SAFE);
    }
});

test('v1.7.0 Death Knight King summons 2 no-loot Black Knight guards once at <=50% HP and clears them on boss kill', () => {
    const arena = MAPS.createBossHallArena('dk', 1001);
    const engine = COMBAT.createCombatEngine({
        map: arena,
        iso: ISO,
        runtime: null,
        seed: 9001,
        bossHallConfig: { bossId: 'dk', difficulty: 'practice', formalMode: false },
        playerStats: { lv: 40, mhp: 900, mmp: 200, meleeDmg: 45, meleeHit: 30, wpnDmgS: 20, wpnDmgL: 20 }
    });
    engine.spawnMobs();
    const dk = engine.state.mobs[0];
    assert.equal(dk.mobId, 'dk');

    // Bring player close to trigger combat and drop DK below 50% HP
    engine.player.u = dk.u;
    engine.player.v = dk.v + 1.4;
    dk.hp = Math.floor(dk.maxHp * 0.45);
    engine.advance(100);

    const evs1 = engine.drainEvents();
    const summonEv = evs1.find((e) => e.type === 'boss_summon_adds');
    assert.ok(summonEv, 'DK <= 50% HP must emit boss_summon_adds');
    assert.equal(summonEv.count, 2);

    const adds = engine.state.mobs.filter((m) => m.isSummonAdd);
    assert.equal(adds.length, 2);
    assert.equal(adds[0].name, '黑騎士');
    assert.equal(adds[0].noLoot, true);

    // Advance further: must NOT summon a second wave
    for (let i = 0; i < 10; i++) engine.advance(50);
    const evs2 = engine.drainEvents();
    assert.equal(evs2.filter((e) => e.type === 'boss_summon_adds').length, 0);

    // Kill one Black Knight guard -> zero EXP, zero gold, zero drops, kills unchanged
    const killsBefore = engine.player.kills;
    const goldBefore = engine.player.gold;
    const expBefore = engine.player.exp;
    const addRes = engine.settleMobKill(adds[0]);
    assert.equal(addRes.settled, true);
    assert.equal(addRes.noLoot, true);
    assert.equal(addRes.exp, 0);
    assert.equal(addRes.gold, 0);
    assert.equal(addRes.drops.length, 0);
    assert.equal(engine.player.kills, killsBefore);
    assert.equal(engine.player.gold, goldBefore);
    assert.equal(engine.player.exp, expBefore);

    // Kill DK -> remaining guard cleared and boss_hall_cleared emitted
    engine.settleMobKill(dk);
    const evs3 = engine.drainEvents();
    const clearEv = evs3.find((e) => e.type === 'boss_hall_cleared');
    assert.ok(clearEv, 'Killing Boss Hall DK must emit boss_hall_cleared');
    assert.equal(adds[1].state, COMBAT.MOB_STATES.DEAD, 'Remaining guard must be cleared when boss dies');
    assert.equal(clearEv.report.outcome, 'victory');
});

test('v1.7.0 Black Elder casts multi-zone Lightning Strike / Thunder Storm and records interrupt & party MVP report', () => {
    const arena = MAPS.createBossHallArena('blackelder', 2002);
    const engine = COMBAT.createCombatEngine({
        map: arena,
        iso: ISO,
        runtime: null,
        seed: 7788,
        bossHallConfig: { bossId: 'blackelder', difficulty: 'practice', formalMode: false },
        playerStats: { name: '雷霆王者', cls: 'royal', lv: 35, mhp: 800, mmp: 240, meleeDmg: 28, meleeHit: 25, wpnDmgS: 16, wpnDmgL: 16 }
    });
    engine.setCompanions([
        { uid: 'c_knight', kind: 'merc', name: '近衛騎士', cls: '騎士', form: '男騎士', formType: 'class', attackKind: 'melee', lv: 30, hp: 450, mhp: 450, meleeDmg: 18, meleeHit: 20 },
        { uid: 'c_mage', kind: 'merc', name: '聖職祭司', cls: '法師', form: '女法師', formType: 'class', attackKind: 'mage', lv: 30, hp: 320, mhp: 320, canHeal: true, atkRange: 4.8 }
    ]);
    engine.spawnMobs();

    const elder = engine.state.mobs[0];
    assert.equal(elder.mobId, 'blackelder');

    // Move player & squad into combat range, injure player slightly so priest heals
    engine.player.u = elder.u;
    engine.player.v = elder.v + 1.5;
    engine.player.hp = Math.floor(engine.player.mhp * 0.4);
    engine.dispatchCommand({ type: 'select_mob', mobUid: elder.uid });

    // Wait for first cast (極道落雷 2 zones)
    let castStartEv = null;
    for (let i = 0; i < 80; i++) {
        engine.advance(50);
        const evs = engine.drainEvents();
        const found = evs.find((e) => e.type === 'boss_cast_start');
        if (found) { castStartEv = found; break; }
    }
    assert.ok(castStartEv, 'Black Elder should start casting');
    assert.equal(castStartEv.skn, '極道落雷');
    assert.equal(castStartEv.zones.length, 2, 'Lightning Strike locks 2 zones');

    // Interrupt with Royal slot 6 (呼喚盟友)
    const intRes = engine.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(intRes.ok, true);
    assert.equal(intRes.interrupted, true);
    engine.drainEvents();

    // Drop below 50% HP and let Thunder Storm cast (4-zone multi-lightning)
    elder.hp = Math.floor(elder.maxHp * 0.4);
    elder.stunUntil = 0;
    elder.castCd = 0;
    elder.castCycle = 2; // even cycle triggers 雷霆風暴 when <=50%
    // Move player & companions far outside storm so they dodge
    engine.player.u = 16;
    engine.player.v = 20;
    let stormEv = null;
    for (let i = 0; i < 40; i++) {
        engine.advance(50);
        const evs = engine.drainEvents();
        const f = evs.find((e) => e.type === 'boss_cast_start' && e.skn === '雷霆風暴');
        if (f) { stormEv = f; break; }
    }
    assert.ok(stormEv, 'Black Elder <=50% HP must cast 雷霆風暴');
    assert.ok(stormEv.zones.length >= 4, 'Thunder Storm must spawn >= 4 lightning zones');

    // Kill Black Elder and verify battle report
    engine.settleMobKill(elder);
    const finalEvs = engine.drainEvents();
    const cleared = finalEvs.find((e) => e.type === 'boss_hall_cleared');
    assert.ok(cleared);
    const rep = cleared.report;
    assert.ok(rep.elapsedSec >= 0.5 && Number.isFinite(rep.teamDps));
    assert.ok(rep.mvp && rep.mvp.name, 'Report must select a deterministic MVP');
    const playerRow = rep.members.find((m) => m.isPlayer);
    const knightRow = rep.members.find((m) => m.uid === 'c_knight');
    const mageRow = rep.members.find((m) => m.uid === 'c_mage');
    assert.ok(playerRow.interrupts >= 1, 'Player interrupt must be counted');
    assert.ok(playerRow.damageDealt > 0);
    assert.ok(knightRow, 'Companion row must exist in report');
    assert.ok(mageRow && mageRow.healingDone > 0, 'Priest healing must be tracked in report');
});

test('v1.7.0 EncounterTracker protects against 0-second division (no Infinity/NaN)', () => {
    const tracker = BOSS_HALL.createEncounterTracker({
        bossId: 'baphomet',
        difficulty: 'practice',
        player: { name: 'Hero' },
        companions: []
    });
    tracker.ingestEvent({ type: 'damage_number', target: 'mob', sourceUid: 'player', dmg: 500, hit: true, simTimeSec: 0 });
    const rep = tracker.finalizeReport('victory', 0, { exp: 100, gold: 50, drops: [] });
    assert.equal(rep.elapsedSec, 0.5);
    assert.equal(rep.teamDps, 1000);
    assert.ok(Number.isFinite(rep.members[0].dps));
});

test('v1.7.0 BossHallLedger enforces formal cooldown, practice exclusion, ticket gold deduction & bestClearSec records', async () => {
    const storage = createMemStorage();
    const ledger = BOSS_HALL.createBossHallLedger(storage);
    const t0 = 1_700_000_000_000;

    // Practice tier cannot enter formal
    const pGate = ledger.canEnterFormal('blackelder', 'practice', t0, 999999);
    assert.equal(pGate.ok, false);
    assert.equal(pGate.reason, 'practice_tier_no_formal_loot');

    // Authentic tier ready initially
    const aGate = ledger.canEnterFormal('blackelder', 'authentic', t0, 50000);
    assert.equal(aGate.ok, true);

    // Record formal victory -> triggers 600s cooldown and sets bestClearSec
    const r1 = ledger.recordVictory('blackelder', 'authentic', { elapsedSec: 42.5, mvp: { name: '王者' } }, t0, true);
    assert.equal(r1.isNewRecord, true);
    assert.equal(r1.bestSec, 42.5);
    assert.equal(r1.cooldownLeftSec, 600);

    // Within cooldown -> blocked unless paying ticket
    const cdGate = ledger.canEnterFormal('blackelder', 'authentic', t0 + 120_000, 15000);
    assert.equal(cdGate.ok, false);
    assert.equal(cdGate.reason, 'cooldown_active');
    assert.equal(cdGate.cooldownLeftSec, 480);
    assert.equal(cdGate.canPayTicket, true);

    // Faster clear updates record
    const r2 = ledger.recordVictory('blackelder', 'authentic', { elapsedSec: 31.2, mvp: { name: '王者' } }, t0 + 700_000, true);
    assert.equal(r2.isNewRecord, true);
    assert.equal(r2.prevBestSec, 42.5);
    assert.equal(r2.bestSec, 31.2);

    // SaveBridge ticket gold deduction
    const rt = createRuntime({ storage: createMemStorage(), locks: null, BroadcastChannel: null });
    await rt.acquireWriterLock();
    await rt.switchMode(MODES.RPG);
    const livePlayer = { cls: 'royal', name: 'King', lv: 60, exp: 0, gold: 25000, hp: 500, mhp: 500, mp: 200, mmp: 200, dead: false };
    let savedCnt = 0;
    const bridge = createSaveBridge({
        runtime: rt,
        getLivePlayer: () => livePlayer,
        saveGame: () => { savedCnt++; return true; }
    });
    await bridge.enableLiveSync({ skipSnapshot: true });
    const dedOk = bridge.deductGoldForTicket(10000, 'blackelder_ticket');
    assert.equal(dedOk.ok, true);
    assert.equal(livePlayer.gold, 15000);
    assert.ok(savedCnt >= 1);

    const dedFail = bridge.deductGoldForTicket(20000, 'dk_ticket');
    assert.equal(dedFail.ok, false);
    assert.equal(dedFail.reason, 'insufficient_gold');
    assert.equal(livePlayer.gold, 15000);
});

test('v1.7.0 Boss Hall combat maintains 30 / 60 / 120 FPS determinism', () => {
    function runAtFps(fps) {
        const arena = MAPS.createBossHallArena('baphomet', 20261130);
        const eng = COMBAT.createCombatEngine({
            map: arena,
            iso: ISO,
            runtime: null,
            seed: 556677,
            bossHallConfig: { bossId: 'baphomet', difficulty: 'practice', formalMode: false },
            playerStats: { lv: 35, mhp: 700, mmp: 200, meleeDmg: 22, meleeHit: 22, wpnDmgS: 14, wpnDmgL: 14 }
        });
        eng.spawnMobs();
        const boss = eng.state.mobs[0];
        eng.player.u = boss.u;
        eng.player.v = boss.v + 1.4;
        eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
        const dt = 1000 / fps;
        const frames = Math.round(6 * fps);
        for (let i = 0; i < frames; i++) eng.advance(dt);
        const snap = eng.getSnapshot();
        return {
            steps: snap.stepCount,
            bossHp: snap.mobs[0].hp,
            playerHp: snap.player.hp,
            gold: snap.player.gold
        };
    }
    const r30 = runAtFps(30);
    const r60 = runAtFps(60);
    const r120 = runAtFps(120);
    assert.deepEqual(r30, r60);
    assert.deepEqual(r60, r120);
});

test('v1.7.0 sandbox hero presets & calibrated practiceStats prevent low-level 2-shot wipes', () => {
    const p35 = BOSS_HALL.buildSandboxHeroPreset('lv35');
    const p55 = BOSS_HALL.buildSandboxHeroPreset('lv55');
    const p75 = BOSS_HALL.buildSandboxHeroPreset('lv75');
    const pFallback = BOSS_HALL.buildSandboxHeroPreset('unknown_tier');

    assert.equal(p35.lv, 35);
    assert.equal(p55.lv, 55);
    assert.equal(p75.lv, 75);
    assert.equal(pFallback.lv, 55);
    assert.ok(p55.mhp > p35.mhp && p75.mhp > p55.mhp);
    assert.ok(p55.ac < p35.ac && p75.ac < p55.ac);

    assert.equal(BOSS_HALL.recommendedSandboxTier('practice'), 'lv35');
    assert.equal(BOSS_HALL.recommendedSandboxTier('authentic'), 'lv55');
    assert.equal(BOSS_HALL.recommendedSandboxTier('heroic'), 'lv75');

    // Calibrated practiceStats dmg cap keeps sandbox Lv.55 survival solid against practice bosses
    for (const bid of BOSS_HALL.BOSS_ORDER) {
        const spec = BOSS_HALL.BOSS_CATALOG[bid];
        const maxPossibleHit = spec.practiceStats.dmg[0] * spec.practiceStats.dmg[1] + spec.practiceStats.db;
        assert.ok(maxPossibleHit < p55.mhp * 0.15, `${bid} practice hit (${maxPossibleHit}) must not chunk Lv.55 sandbox player`);
    }

    // Simulate 10 seconds 1v1 against Boss Hall DK practice: Lv.55 must survive comfortably
    const arena = MAPS.createBossHallArena('dk', 20261130);
    const eng = COMBAT.createCombatEngine({
        map: arena,
        iso: ISO,
        runtime: null,
        seed: 778899,
        bossHallConfig: { bossId: 'dk', difficulty: 'practice', formalMode: false },
        playerStats: p55
    });
    eng.spawnMobs();
    const dk = eng.state.mobs[0];
    eng.player.u = dk.u;
    eng.player.v = dk.v + 1.4;
    eng.dispatchCommand({ type: 'select_mob', mobUid: dk.uid });
    for (let i = 0; i < 600; i++) eng.advance(16.6667);
    const snap = eng.getSnapshot();
    assert.equal(snap.player.dead, false);
    assert.ok(snap.player.hp > snap.player.mhp * 0.4, `Expected Lv.55 HP > 40%, got ${snap.player.hp}/${snap.player.mhp}`);
});

test('v4.1 Boss Hall grade, heroic pity tracker, daily escalating rush ticket & featured drops', () => {
    // 1. 手操評級 SSS / S / A / B（與 rpg-combat.js computeHeroicRareMult 1.75 / 1.35 / 1.0 同源）
    assert.equal(BOSS_HALL.computeCombatGrade({ outcome: 'victory', castHitsTaken: 0, interrupts: 1, dodges: 1 }).rank, 'SSS');
    assert.equal(BOSS_HALL.computeCombatGrade({ outcome: 'victory', castHitsTaken: 0, interrupts: 0, dodges: 2 }).rank, 'S');
    assert.equal(BOSS_HALL.computeCombatGrade({ outcome: 'victory', castHitsTaken: 2, interrupts: 1, dodges: 0 }).rank, 'S');
    assert.equal(BOSS_HALL.computeCombatGrade({ outcome: 'victory', castHitsTaken: 3, interrupts: 0, dodges: 0 }).rank, 'A');
    assert.equal(BOSS_HALL.computeCombatGrade({ outcome: 'defeat', castHitsTaken: 0, interrupts: 2, dodges: 2 }).rank, 'B');

    // 2. 每王獨立英雄保底累計 0 -> 9 -> 觸發重置 0，中途出大寶也立即重置
    const mem = createMemStorage();
    const ledger = BOSS_HALL.createBossHallLedger(mem);
    const t0 = Date.UTC(2026, 11, 26, 4, 0, 0); // 台北 12:00
    for (let i = 1; i <= 9; i++) {
        const res = ledger.recordVictory('dk', 'heroic', {
            elapsedSec: 50, mvp: { name: '王者' },
            grade: BOSS_HALL.computeCombatGrade({ outcome: 'victory', castHitsTaken: 0, interrupts: 1, dodges: 1 }),
            hasMajorLoot: false, loot: { exp: 100, gold: 100, drops: [{ id: 'wpn_katana', name: '武士刀', rarity: 'common' }] }
        }, t0 + i * 1000, true);
        assert.equal(res.pityCount, i);
        assert.equal(res.pityReset, false);
    }
    const gReady = ledger.canEnterFormal('dk', 'heroic', t0 + 9999999, 1000000);
    assert.equal(gReady.pityReady, true);
    assert.equal(gReady.pityCount, 9);
    // 第 10 場必觸發並重置回 0
    const res10 = ledger.recordVictory('dk', 'heroic', {
        elapsedSec: 45, mvp: { name: '王者' },
        grade: BOSS_HALL.computeCombatGrade({ outcome: 'victory', castHitsTaken: 0, interrupts: 2, dodges: 2 }),
        hasMajorLoot: true, loot: { exp: 100, gold: 100, drops: [{ id: 'wpn_dk_flameblade', name: '烈炎之劍', rarity: 'legendary', isPity: true }] }
    }, t0 + 10000000, true);
    assert.equal(res10.pityCount, 0);
    assert.equal(res10.pityReset, true);
    assert.equal(res10.bestGrade, 'SSS');

    // 3. 急襲門票同日遞增（30k -> 60k -> 120k），跨台北午夜重置回 30k
    assert.equal(ledger.getRushTicketCost('dk', t0), 30000);
    ledger.consumeRushTicket('dk', t0);
    assert.equal(ledger.getRushTicketCost('dk', t0 + 60000), 60000);
    ledger.consumeRushTicket('dk', t0 + 60000);
    assert.equal(ledger.getRushTicketCost('dk', t0 + 120000), 120000);
    const nextDayTaipei = t0 + 24 * 3600 * 1000;
    assert.equal(ledger.getRushTicketCost('dk', nextDayTaipei), 30000);

    // 4. 焦點大寶與持有狀態查詢
    const fakeDb = {
        wpn_dk_flameblade: { n: '死亡騎士的烈炎之劍', legend: true },
        bk_counter_barrier: { n: '技術書(反擊屏障)' },
        hlm_dk: { n: '死亡騎士頭盔', legend: true },
        amr_dk: { n: '死亡騎士盔甲', legend: true },
        glv_dk: { n: '死亡騎士手套', legend: true },
        bot_dk: { n: '死亡騎士長靴', legend: true }
    };
    const fakePlayer = { eq: { wpn: { id: 'wpn_dk_flameblade' } }, inv: [{ id: 'hlm_dk' }], skills: [] };
    const feat = BOSS_HALL.getBossFeaturedDrops('dk', fakeDb, fakePlayer, [{ id: 'amr_dk' }]);
    assert.equal(feat.length, 6);
    assert.equal(feat.find(x => x.id === 'wpn_dk_flameblade').owned, true);
    assert.equal(feat.find(x => x.id === 'hlm_dk').owned, true);
    assert.equal(feat.find(x => x.id === 'amr_dk').owned, true);
    assert.equal(feat.find(x => x.id === 'bk_counter_barrier').owned, false);
});
