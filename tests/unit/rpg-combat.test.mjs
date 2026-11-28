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

    // Recall to safe zone -> LEASH
    engine.dispatchCommand({ type: 'use_hotbar', slot: 7 });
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

