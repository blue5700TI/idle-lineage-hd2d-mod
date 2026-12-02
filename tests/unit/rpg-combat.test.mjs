import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const COMBAT = require('../../rpg/rpg-combat.js');
const { createRuntime } = require('../../mod/mod-writer-lock.js');

function runScenarioAtFps(fps, durationSec) {
    const map = MAPS.createTalkingIslandOutskirts(20261128);
    const engine = COMBAT.createCombatEngine({ map, iso: ISO, runtime: null, seed: 424242 });
    engine.spawnMobs(12);

    // Move player next to first orc and lock onto it, cast Precise Target + Light Arrow + basic attacks
    const firstMob = engine.state.mobs[0];
    engine.player.u = firstMob.u - 1.0;
    engine.player.v = firstMob.v;
    engine.dispatchCommand({ type: 'select_mob', mobUid: firstMob.uid });
    engine.dispatchCommand({ type: 'use_hotbar', slot: 5 }); // 精準目標
    engine.dispatchCommand({ type: 'use_hotbar', slot: 2 }); // 光箭

    const frameMs = 1000 / fps;
    const totalFrames = Math.round(durationSec * fps);
    for (let i = 0; i < totalFrames; i++) {
        engine.advance(frameMs);
    }
    const snap = engine.getSnapshot();
    return {
        stepCount: snap.stepCount,
        kills: snap.player.kills,
        exp: snap.player.exp,
        gold: snap.player.gold,
        hp: snap.player.hp,
        mp: snap.player.mp,
        lootBag: snap.player.lootBag,
        settledKillsCount: snap.settledKillsCount
    };
}

test('Cross-FPS determinism: 30 / 60 / 120 FPS produce IDENTICAL combat & loot outcomes', () => {
    const r30 = runScenarioAtFps(30, 8);
    const r60 = runScenarioAtFps(60, 8);
    const r120 = runScenarioAtFps(120, 8);

    assert.equal(r30.stepCount, 160);
    assert.deepEqual(r30, r60, '30 FPS and 60 FPS diverged!');
    assert.deepEqual(r60, r120, '60 FPS and 120 FPS diverged!');
    assert.ok(r60.kills >= 1, 'Expected at least 1 kill during 8s combat');
    assert.ok(r60.gold > 1000, 'Expected gold gain from kill');
});

test('Formula parity: stretchedHitExpectedValue & classicHealMagicBonus match js/03-combat-core.js', () => {
    assert.equal(COMBAT.stretchedHitExpectedValue(12), 12);
    assert.equal(COMBAT.stretchedHitExpectedValue(25), 20);
    assert.equal(COMBAT.stretchedHitExpectedValue(8), 8);
    assert.equal(COMBAT.stretchedHitExpectedValue(-22), 1);

    assert.equal(COMBAT.classicHealMagicBonus(9), -1);
    assert.equal(COMBAT.classicHealMagicBonus(11), 0);
    assert.equal(COMBAT.classicHealMagicBonus(14), 1);
    assert.equal(COMBAT.classicHealMagicBonus(18), 3);
    assert.equal(COMBAT.classicHealMagicBonus(25), 10);
    assert.equal(COMBAT.classicHealMagicBonus(80), 21);
    assert.equal(COMBAT.classicHealMagicBonus(99), 21);
});

test('Monster state machine: IDLE -> CHASE -> ATTACK -> LEASH & DEAD -> RESPAWN', () => {
    const map = MAPS.createTalkingIslandOutskirts(20261128);
    const engine = COMBAT.createCombatEngine({ map, iso: ISO, runtime: null, seed: 777 });
    engine.spawnMobs(12);

    const golem = engine.state.mobs.find((m) => m.mobId === 'stone_golem');
    assert.equal(golem.state, COMBAT.MOB_STATES.IDLE);

    // Place player within aggro range -> CHASE
    engine.player.u = golem.u - 3.0;
    engine.player.v = golem.v;
    engine.advance(100);
    assert.equal(golem.state, COMBAT.MOB_STATES.CHASE);

    // Move player into melee range -> ATTACK
    engine.player.u = golem.u - 1.0;
    engine.player.v = golem.v;
    engine.advance(100);
    assert.equal(golem.state, COMBAT.MOB_STATES.ATTACK);

    // Recall to safe zone -> LEASH (via independent recall skill)
    engine.dispatchCommand({ type: 'use_skill', skillId: 'item_home_scroll' });
    assert.equal(golem.state, COMBAT.MOB_STATES.LEASH);

    // Kill an orc and verify respawn after respawnSec
    const orc = engine.state.mobs[0];
    engine.settleMobKill(orc);
    assert.equal(orc.state, COMBAT.MOB_STATES.DEAD);
    for (let i = 0; i < 140; i++) engine.advance(50); // 7.0s > 6.0s respawnSec
    assert.equal(orc.state, COMBAT.MOB_STATES.IDLE);
    assert.equal(orc.hp, orc.maxHp);
});

test('Unique killEventId strictly prevents duplicate EXP/gold/loot on replay', async () => {
    const storage = new Map();
    const rt = createRuntime({
        storage: { getItem: (k) => storage.get(k) || null, setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k) },
        locks: null,
        BroadcastChannel: null
    });
    await rt.acquireWriterLock();

    const map = MAPS.createTalkingIslandOutskirts(20261128);
    const engine = COMBAT.createCombatEngine({ map, iso: ISO, runtime: rt, seed: 12345 });
    engine.spawnMobs(12);

    const orc = engine.state.mobs[0];
    const first = engine.settleMobKill(orc, 'kill:replay-check-1');
    assert.equal(first.settled, true);
    const goldAfterFirst = engine.player.gold;
    const killsAfterFirst = engine.player.kills;

    const second = engine.settleMobKill(orc, 'kill:replay-check-1');
    assert.equal(second.settled, false);
    assert.equal(engine.player.gold, goldAfterFirst);
    assert.equal(engine.player.kills, killsAfterFirst);
});

test('Player death halts combat and revive restores full HP/MP at safe entrance', () => {
    const map = MAPS.createTalkingIslandOutskirts(20261128);
    const engine = COMBAT.createCombatEngine({
        map,
        iso: ISO,
        runtime: null,
        seed: 999,
        playerStats: { lv: 1, mhp: 5, ac: 10, dr: 0 }
    });
    engine.spawnMobs(12);

    const golem = engine.state.mobs.find((m) => m.mobId === 'stone_golem');
    engine.player.u = golem.u - 1.0;
    engine.player.v = golem.v;
    for (let i = 0; i < 120 && !engine.player.dead; i++) engine.advance(50);
    assert.equal(engine.player.dead, true);

    // Dead player cannot cast skills
    const blocked = engine.dispatchCommand({ type: 'use_hotbar', slot: 2 });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'player_dead');

    // Revive returns to safe spawn with full HP/MP
    const rev = engine.dispatchCommand({ type: 'revive' });
    assert.equal(rev.ok, true);
    assert.equal(engine.player.dead, false);
    assert.equal(engine.player.hp, engine.player.mhp);
    assert.equal(engine.player.u, map.spawnPoint.u);
});

test('Phase 2: Talking Island Dungeon 1F map, A* pathing, and engine.setMap() progress preservation', () => {
    const outskirts = MAPS.createMapById('talking_island_outskirts', 2026);
    const dungeon = MAPS.createMapById('talking_island_dungeon_1f', 2026);
    assert.equal(dungeon.theme, 'dungeon');
    assert.equal(dungeon.sceneId, 'rpg_talking_island_dungeon_1f');

    const engine = COMBAT.createCombatEngine({ map: outskirts, iso: ISO, runtime: null, seed: 888 });
    engine.spawnMobs(12);
    engine.player.gold = 2500;
    engine.player.kills = 7;

    assert.equal(engine.setMap(dungeon, 12), true);
    assert.equal(engine.player.gold, 2500);
    assert.equal(engine.player.kills, 7);
    assert.equal(engine.player.u, dungeon.spawnPoint.u);

    // A* path from dungeon entrance to central pillared hall must succeed
    const moveRes = engine.dispatchCommand({ type: 'move_tile', u: 16, v: 10 });
    assert.equal(moveRes.ok, true);
    assert.equal(moveRes.pathResult.found, true);
    assert.ok(moveRes.pathResult.path.length > 5);

    const mobNames = new Set(engine.state.mobs.map(m => m.name));
    assert.ok(mobNames.has('骷髏'));
    assert.ok(mobNames.has('骷髏弓箭手'));
    assert.ok(mobNames.has('夏洛伯'));
});

test('v1.5.0: Dungeon 2F multi-portal topology and A* pathing to Baphomet Altar', () => {
    const d1 = MAPS.createMapById('talking_island_dungeon_1f', 2026);
    assert.ok(Array.isArray(d1.portals) && d1.portals.length >= 2);
    const to2f = d1.portals.find(p => p.targetMapId === 'talking_island_dungeon_2f');
    assert.ok(to2f, 'Dungeon 1F should have portal to Dungeon 2F');
    assert.equal(to2f.u, 34);
    assert.equal(to2f.v, 34);
    const pathTo2f = ISO.findPath(d1, 5, 5, to2f.u, to2f.v);
    assert.equal(pathTo2f.found, true);

    const d2 = MAPS.createMapById('talking_island_dungeon_2f', 2026);
    assert.equal(d2.theme, 'dungeon');
    assert.equal(d2.sceneId, 'rpg_talking_island_dungeon_2f');
    assert.equal(d2.getGround(30, 30), MAPS.GROUND.ALTAR);
    assert.equal(d2.getGround(3, 3), MAPS.GROUND.SAFE);
    const to1f = d2.portals.find(p => p.targetMapId === 'talking_island_dungeon_1f');
    assert.ok(to1f);

    const pathAltar = ISO.findPath(d2, 5, 5, 30, 30);
    assert.equal(pathAltar.found, true);
    assert.ok(pathAltar.path.length >= 20);
});

test('v1.5.0: Baphomet dual-track difficulty, telegraph red circle dodge, and Royal Call Ally interrupt', () => {
    const d2 = MAPS.createMapById('talking_island_dungeon_2f', 2026);

    // 1. Sandbox / low level -> challenge mode (Lv.28 / HP 950)
    const engChallenge = COMBAT.createCombatEngine({
        map: d2, iso: ISO, runtime: null, seed: 777,
        playerStats: { cls: 'royal', lv: 15, mhp: 500, mmp: 200 }
    });
    engChallenge.spawnMobs(12);
    const bossC = engChallenge.state.mobs.find(m => m.role === 'boss');
    assert.ok(bossC);
    assert.equal(bossC.name, '巴風特');
    assert.equal(bossC.lv, 28);
    assert.equal(bossC.maxHp, 950);
    assert.equal(bossC.difficultyTag, 'challenge');

    // Switch liveSyncMode with lv 50 -> authentic mode (Lv.61 / HP 16000)
    const engAuth = COMBAT.createCombatEngine({
        map: d2, iso: ISO, runtime: null, seed: 777, liveSyncMode: true,
        playerStats: { cls: 'royal', lv: 50, mhp: 1200, mmp: 400 }
    });
    engAuth.spawnMobs(12);
    const bossA = engAuth.state.mobs.find(m => m.role === 'boss');
    assert.equal(bossA.lv, 61);
    assert.equal(bossA.maxHp, 16000);
    assert.equal(bossA.difficultyTag, 'authentic');

    // 2. Boss cast telegraph -> escape dodge -> boss_cast_dodged
    engChallenge.player.u = bossC.u - 3.0;
    engChallenge.player.v = bossC.v;
    engChallenge.player.prevU = engChallenge.player.u;
    engChallenge.player.prevV = engChallenge.player.v;
    bossC.castCd = 0;
    engChallenge.advance(150);
    let evs = engChallenge.drainEvents();
    assert.ok(evs.some(e => e.type === 'boss_cast_start'), 'Boss should start telegraph cast');
    assert.ok(bossC.castState);

    // Move outside radius 2.4 before 1.35s ends
    engChallenge.player.u = bossC.u - 8.0;
    for (let i = 0; i < 30; i++) engChallenge.advance(50);
    evs = engChallenge.drainEvents();
    assert.ok(evs.some(e => e.type === 'boss_cast_dodged'), 'Moving out of red circle should dodge');

    // 3. Re-engage and interrupt with Royal Slot 6 (呼喚盟友)
    engChallenge.player.u = bossC.u - 2.5;
    engChallenge.player.v = bossC.v;
    bossC.castCd = 0;
    engChallenge.advance(100);
    assert.ok(bossC.castState, 'Boss should enter second cast');
    engChallenge.dispatchCommand({ type: 'select_mob', mobUid: bossC.uid });
    const callRes = engChallenge.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(callRes.ok, true);
    assert.equal(callRes.interrupted, true);
    assert.equal(bossC.castState, null);
    assert.ok(bossC.stunUntil > engChallenge.state.simTimeSec);
});

test('v1.5.0: Class-authentic 1-0 hotbar, stackable Royal Auras, 2-stage haste, and cross-class Elf/Knight parity', () => {
    const royalBars = COMBAT.buildHotbarForClass('royal', '');
    assert.equal(royalBars.length, 10);
    assert.equal(royalBars[2].id, 'sk_hell_fang');
    assert.equal(royalBars[5].id, 'sk_royal_callally');
    assert.equal(royalBars[8].name, '綠水＋勇水');
    assert.equal(royalBars[9].id, 'act_auto');

    // Knight cannot get tier-2 地獄之牙; Elf gets 三重矢 + 精靈餅乾
    const knightBars = COMBAT.buildHotbarForClass('knight', '');
    assert.ok(!knightBars.some(s => s.id === 'sk_hell_fang'));
    assert.equal(knightBars[5].id, 'sk_shock_stun');
    const elfBars = COMBAT.buildHotbarForClass('elf', '');
    assert.equal(elfBars[5].id, 'sk_elf_triple');
    assert.equal(elfBars[8].name, '綠水＋精靈餅乾');

    const map = MAPS.createMapById('talking_island_outskirts', 2026);
    const engine = COMBAT.createCombatEngine({ map, iso: ISO, runtime: null, seed: 303, playerStats: { cls: 'royal', lv: 50, mmp: 200 } });
    engine.spawnMobs(6);

    // Cycle and stack all 3 Royal auras (灼熱武器 / 勇猛意志 / 閃亮之盾) + 2-stage speed pot
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 7 }).buffId, 'sk_royal_burnweapon');
    assert.equal(engine.dispatchCommand({ type: 'cycle_aura_skill' }).skill.id, 'sk_royal_bravewill');
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 7 }).buffId, 'sk_royal_bravewill');
    assert.equal(engine.dispatchCommand({ type: 'cycle_aura_skill' }).skill.id, 'sk_royal_shield');
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 7 }).buffId, 'sk_royal_shield');
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', slot: 9 }).buffId, 'item_speed_pot');

    const bon = engine.getPlayerBuffBonuses();
    assert.equal(bon.extraDmg, 5);
    assert.equal(bon.meleeHit, 5);
    assert.equal(bon.acDelta, -8);
    assert.ok(Math.abs(bon.braveChance - 0.15) < 1e-6);
    assert.ok(Math.abs(bon.speedMult - 1.32) < 1e-6);
    assert.ok(Math.abs(bon.atkIntervalMult - 0.68) < 1e-6);

    // Advance 31 seconds -> buffs must expire cleanly
    for (let i = 0; i < 620; i++) engine.advance(50);
    const afterBon = engine.getPlayerBuffBonuses();
    assert.equal(afterBon.speedMult, 1);
    assert.equal(afterBon.acDelta, 0);
});

test('v1.5.0: Cross-framerate determinism (30 / 60 / 120 FPS) on Baphomet Altar', () => {
    function simulateBaphometAtFps(fps) {
        const d2 = MAPS.createMapById('talking_island_dungeon_2f', 2026);
        const engine = COMBAT.createCombatEngine({
            map: d2, iso: ISO, runtime: null, seed: 555,
            playerStats: { cls: 'royal', lv: 35, mhp: 800, mmp: 250 }
        });
        engine.spawnMobs(12);
        const boss = engine.state.mobs.find(m => m.role === 'boss');
        engine.player.u = boss.u - 1.5;
        engine.player.v = boss.v;
        engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
        engine.dispatchCommand({ type: 'use_hotbar', slot: 9 });
        engine.dispatchCommand({ type: 'use_hotbar', slot: 7 });

        const stepMs = 1000 / fps;
        const totalSteps = fps * 6; // exactly 6.0s
        for (let i = 0; i < totalSteps; i++) {
            engine.advance(stepMs);
            if (i === fps * 2) engine.dispatchCommand({ type: 'use_hotbar', slot: 6 });
        }
        const s = engine.getSnapshot();
        const bossEnd = s.mobs.find(m => m.role === 'boss');
        return { steps: s.stepCount, hp: s.player.hp, bossHp: bossEnd.hp, stun: bossEnd.stunUntil };
    }
    const r30 = simulateBaphometAtFps(30);
    const r60 = simulateBaphometAtFps(60);
    const r120 = simulateBaphometAtFps(120);
    assert.deepEqual(r30, r60);
    assert.deepEqual(r60, r120);
});

test('v1.6.0: Companion follow, 3 tactics (assist/guard/hold) & 100% player loot attribution', () => {
    const map = MAPS.createTalkingIslandOutskirts(2026);
    const engine = COMBAT.createCombatEngine({
        map, iso: ISO, runtime: null, seed: 601,
        playerStats: { cls: 'royal', lv: 15, mhp: 400, mmp: 150, meleeDmg: 1 }
    });
    engine.spawnMobs(4);
    const mob = engine.state.mobs[0];
    engine.player.u = 18.0;
    engine.player.v = 18.0;
    mob.u = 19.5;
    mob.v = 18.0;
    mob.hp = 18;
    mob.maxHp = 18;
    mob.spawnU = 19.5;
    mob.spawnV = 18.0;

    engine.setCompanions([
        { uid: 'c_k1', kind: 'merc', name: '近衛騎士', form: '男騎士', formType: 'class', wpnKey: 'sword1', lv: 15, hp: 240, mhp: 240, meleeHit: 25, meleeDmg: 22 }
    ]);

    // hold 模式下待機，不主動攻擊附近敵人
    engine.dispatchCommand({ type: 'set_tactic', mode: 'hold' });
    engine.dispatchCommand({ type: 'select_mob', mobUid: mob.uid });
    for (let i = 0; i < 20; i++) engine.advance(50);
    const holdEvents = engine.drainEvents();
    assert.equal(holdEvents.some(e => e.type === 'companion_attack'), false);

    // 切換為 assist 圍攻，騎士近距離擊殺怪，經驗／金幣與唯一結算 100% 歸玩家
    engine.dispatchCommand({ type: 'set_tactic', mode: 'assist' });
    let compAttacked = false;
    let killEvent = null;
    for (let i = 0; i < 60; i++) {
        engine.advance(50);
        const evs = engine.drainEvents();
        if (evs.some(e => e.type === 'companion_attack')) compAttacked = true;
        const ke = evs.find(e => e.type === 'mob_killed' && e.mobUid === mob.uid);
        if (ke) { killEvent = ke; break; }
    }
    assert.equal(compAttacked, true);
    assert.ok(killEvent && killEvent.killEventId);
    assert.equal(engine.player.kills >= 1, true);
    assert.equal(engine.player.exp >= mob.exp, true);
});

test('v1.6.0: Monster aggro sharing tanks for player & mage merc auto-heals <55% HP with 6s CD', () => {
    const map = MAPS.createTalkingIslandOutskirts(2026);
    const engine = COMBAT.createCombatEngine({
        map, iso: ISO, runtime: null, seed: 602,
        playerStats: { cls: 'royal', lv: 14, mhp: 200, mmp: 120 }
    });
    engine.spawnMobs(2);
    const mob = engine.state.mobs[0];
    engine.player.u = mob.u - 3.0;
    engine.player.v = mob.v;
    engine.player.hp = 80; // 40% HP < 55%，觸發女法師自動治療
    mob.hp = 500;
    mob.maxHp = 500;
    mob.aggroRange = 8;

    engine.setCompanions([
        { uid: 'c_tank', kind: 'merc', name: '近衛騎士', form: '男騎士', formType: 'class', wpnKey: 'sword1', lv: 14, hp: 300, mhp: 300, aggroWeight: 4, u: mob.u - 1.2, v: mob.v },
        { uid: 'c_mage', kind: 'merc', name: '聖職祭司', form: '女法師', formType: 'class', wpnKey: 'wand', lv: 14, hp: 160, mhp: 160, canHeal: true, aggroWeight: 2, u: mob.u - 3.6, v: mob.v }
    ]);

    let sawTankTarget = false;
    let healCount = 0;
    for (let i = 0; i < 60; i++) { // 3.0s (< 6.0s 補血 CD，保證只補一次)
        engine.advance(50);
        const evs = engine.drainEvents();
        for (const e of evs) {
            if (e.type === 'mob_attack' && e.targetType === 'companion' && e.targetUid === 'c_tank') sawTankTarget = true;
            if (e.type === 'companion_heal' && e.targetType === 'player') healCount++;
        }
    }
    assert.equal(sawTankTarget, true);
    assert.equal(healCount, 1);
    assert.ok(engine.player.hp > 80);
});

test('v1.6.0: Royal [6] Call Ally triggers team rally strikes & [7] auras share bonuses', () => {
    const d2 = MAPS.createMapById('talking_island_dungeon_2f', 2026);
    const engine = COMBAT.createCombatEngine({
        map: d2, iso: ISO, runtime: null, seed: 603,
        playerStats: { cls: 'royal', lv: 30, mhp: 700, mmp: 240 }
    });
    engine.spawnMobs();
    const boss = engine.state.mobs.find(m => m.role === 'boss');
    engine.player.u = boss.u - 2.0;
    engine.player.v = boss.v;
    engine.setCompanions([
        { uid: 'c_k', kind: 'merc', name: '近衛騎士', form: '男騎士', formType: 'class', wpnKey: 'sword1', lv: 25, hp: 320, mhp: 320, u: boss.u - 3.0, v: boss.v },
        { uid: 'c_e', kind: 'merc', name: '精靈遊俠', form: '女妖精', formType: 'class', wpnKey: 'bow', lv: 25, hp: 260, mhp: 260, atkRange: 5.5, u: boss.u - 3.5, v: boss.v + 0.5 },
        { uid: 'c_d', kind: 'pet', name: '忠犬杜賓', form: '杜賓狗', formType: 'anim', lv: 22, hp: 220, mhp: 220, u: boss.u - 2.6, v: boss.v - 0.5 }
    ]);

    // Slot 7 灼熱武器共享給全體團隊
    const buffRes = engine.dispatchCommand({ type: 'use_hotbar', slot: 7 });
    assert.equal(buffRes.ok, true);
    assert.equal(buffRes.teamShared, true);
    const aura = engine.getTeamAuraBonuses();
    assert.equal(aura.extraDmg, 5);
    assert.equal(aura.meleeHit, 5);

    // 令 Boss 進入詠唱後施放 6 鍵呼喚盟友：斷招 + 暈眩 + 全員合擊
    boss.castState = { skn: '地裂術', castU: boss.u, castV: boss.v, radius: 2.4, elapsed: 0.4, duration: 1.35, enraged: false };
    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
    const rallyCmd = engine.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(rallyCmd.ok, true);
    assert.equal(rallyCmd.interrupted, true);
    assert.equal(rallyCmd.rallyCount, 3);

    const evs = engine.drainEvents();
    const rallyEv = evs.find(e => e.type === 'companion_rally');
    const rallyAtks = evs.filter(e => e.type === 'companion_attack' && e.rally === true);
    assert.ok(rallyEv && rallyEv.count === 3);
    assert.equal(rallyAtks.length, 3);
});

test('v1.6.0: Companion downed & free revive in SafeZone/12s, map transition continuity & FPS determinism', () => {
    function runCompanionSim(fps) {
        const d2 = MAPS.createMapById('talking_island_dungeon_2f', 2026);
        const engine = COMBAT.createCombatEngine({
            map: d2, iso: ISO, runtime: null, seed: 604,
            playerStats: { cls: 'royal', lv: 26, mhp: 750, mmp: 240 }
        });
        engine.spawnMobs();
        const boss = engine.state.mobs.find(m => m.role === 'boss');
        engine.player.u = boss.u - 1.6;
        engine.player.v = boss.v;
        engine.setCompanions([
            { uid: 'c_tank', kind: 'merc', name: '近衛騎士', form: '男騎士', formType: 'class', wpnKey: 'sword1', lv: 20, hp: 5, mhp: 200, u: boss.u - 1.0, v: boss.v }
        ]);

        // Boss 紅圈即將引爆並擊倒 5 HP 同伴（精確推進 0.1s，讓 30/60/120 FPS 皆跑滿相同毫秒）
        boss.castState = { skn: '地裂術', castU: boss.u - 1.0, castV: boss.v, radius: 2.4, elapsed: 1.32, duration: 1.35, enraged: false };
        const dt = 1000 / fps;
        const initSteps = Math.round(fps * 0.1);
        for (let i = 0; i < initSteps; i++) engine.advance(dt);
        const cAfterCast = engine.getCompanions()[0];
        const downedDuringCast = cAfterCast.state === COMBAT.COMPANION_STATES.DOWNED;

        // 切換至「HOLD」保持觀察 13 秒自動復活，再測切圖保留隊伍
        engine.dispatchCommand({ type: 'set_tactic', mode: 'hold' });
        const steps13s = fps * 13;
        for (let i = 0; i < steps13s; i++) engine.advance(dt);
        const cAfterRevive = engine.getCompanions()[0];

        // 切圖回村：隊伍猶在且定位於新安全區周邊
        const outMap = MAPS.createTalkingIslandOutskirts(2026);
        engine.setMap(outMap);
        const s = engine.getSnapshot();
        return {
            downedDuringCast,
            revivedState: cAfterRevive.state,
            revivedHp: cAfterRevive.hp,
            carriedCount: s.companions.length,
            steps: s.stepCount
        };
    }

    const r30 = runCompanionSim(30);
    const r60 = runCompanionSim(60);
    const r120 = runCompanionSim(120);
    assert.equal(r60.downedDuringCast, true);
    assert.equal(r60.revivedState, COMBAT.COMPANION_STATES.FOLLOW);
    assert.equal(r60.revivedHp, 140); // 70% of 200 mhp
    assert.equal(r60.carriedCount, 1);
    assert.deepEqual(r30, r60);
    assert.deepEqual(r60, r120);
});

