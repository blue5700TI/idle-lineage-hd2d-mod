import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const BOSS_HALL = require('../../rpg/rpg-boss-hall.js');
const COMBAT = require('../../rpg/rpg-combat.js');

const ELDER_DB = { n: '長老', lv: 21, hp: 250, ac: -5, mr: 30, exp: 442, goldMin: 80, goldMax: 140, atkSpd: 2, dmg: [2, 18], db: 9, hit: 0 };

function createElderEngine(difficulty, seed) {
    const arena = MAPS.createBossHallArena('elder', 4040);
    const engine = COMBAT.createCombatEngine({
        map: arena,
        iso: ISO,
        runtime: null,
        seed: seed || 4242,
        mobDb: { elder: ELDER_DB },
        bossHallConfig: { bossId: 'elder', difficulty: difficulty, formalMode: false },
        playerStats: { name: '王族', cls: 'royal', lv: 35, mhp: 900, mmp: 400, meleeDmg: 28, meleeHit: 30, wpnDmgS: 16, wpnDmgL: 16 }
    });
    engine.spawnMobs();
    const elder = engine.state.mobs[0];
    engine.player.u = elder.u;
    engine.player.v = elder.v + 1.4;
    engine.dispatchCommand({ type: 'select_mob', mobUid: elder.uid });
    return { engine, elder, arena };
}

function runUntil(engine, pred, maxSteps) {
    for (let i = 0; i < (maxSteps || 400); i++) {
        engine.advance(50);
        const evs = engine.drainEvents();
        const hit = evs.find(pred);
        if (hit) return hit;
    }
    return null;
}

test('Elder is the 4th Boss Hall boss: catalog, 3 tiers (authentic HP x8 of DB), cheapest ticket & per-boss sandbox tier', () => {
    assert.deepEqual(BOSS_HALL.BOSS_ORDER.slice(0, 4), ['blackelder', 'baphomet', 'dk', 'elder']);
    const spec = BOSS_HALL.getBossSpec('elder');
    assert.equal(spec.mobId, 'elder');
    assert.equal(BOSS_HALL.getBossSpec('長老').id, 'elder');
    for (const bid of ['blackelder', 'baphomet', 'dk']) {
        assert.ok(spec.ticketGold < BOSS_HALL.BOSS_CATALOG[bid].ticketGold);
        assert.ok(spec.cooldownSec < BOSS_HALL.BOSS_CATALOG[bid].cooldownSec);
    }

    const prac = BOSS_HALL.resolveBossCombatProfile('elder', 'practice', ELDER_DB);
    const auth = BOSS_HALL.resolveBossCombatProfile('elder', 'authentic', ELDER_DB);
    const hero = BOSS_HALL.resolveBossCombatProfile('elder', 'heroic', ELDER_DB);
    assert.equal(prac.hp, 700);
    assert.equal(auth.hp, 2000, 'authentic = DB HP 250 x8');
    assert.equal(hero.hp, 18000);
    assert.equal(auth.castBaseDmg, 180);
    assert.deepEqual([auth.lv, auth.ac, auth.mr, auth.db, auth.hit], [21, -5, 30, 9, 0], 'authentic attack/defence align DB.mobs.elder');
    assert.deepEqual(auth.dmg, [2, 18]);
    assert.ok(hero.db > auth.db && hero.hit > auth.hit && hero.cdMult < 1);
    for (const p of [prac, auth, hero]) assert.equal(p.castDmgScale, 0.55);

    // 其他王不受影響
    const beAuth = BOSS_HALL.resolveBossCombatProfile('blackelder', 'authentic', null);
    assert.equal(beAuth.hp, 2500);
    assert.equal(beAuth.castDmgScale, 1);

    assert.equal(BOSS_HALL.recommendedSandboxTier('authentic', 'elder'), 'lv35');
    assert.equal(BOSS_HALL.recommendedSandboxTier('heroic', 'elder'), 'lv55');
    assert.equal(BOSS_HALL.recommendedSandboxTier('authentic', 'dk'), 'lv55');
    assert.equal(BOSS_HALL.recommendedSandboxTier('authentic'), 'lv55');

    const ledger = BOSS_HALL.createBossHallLedger(null);
    assert.ok(ledger.getState().bosses.elder, 'ledger tracks elder');
});

test('Elder arena reuses the thunder spire backdrop with a gold aura and spawns a single 長老 boss', () => {
    const arena = MAPS.createBossHallArena('elder', 1);
    assert.equal(arena.bossId, 'elder');
    assert.equal(arena.backdrop.key, 'arena_bg_blackelder');
    assert.equal(arena.atmosphere.bossAuraColor, 0xfacc15);
    assert.equal(arena.monsterSpawns.length, 1);
    assert.equal(arena.monsterSpawns[0].mobId, 'elder');
    assert.equal(arena.monsterSpawns[0].role, 'boss');
    // 黑長者殿堂本身維持藍色
    assert.equal(MAPS.createBossHallArena('blackelder', 1).atmosphere.bossAuraColor, 0x38bdf8);
});

test('Elder cast rotation: 極道落雷 x2 then 雷電能量 channel centred on itself; full channel releases and is reported', () => {
    const { engine, elder } = createElderEngine('authentic', 99);
    assert.equal(elder.maxHp, 2000);
    const seq = [];
    let channelEv = null;
    for (let i = 0; i < 600 && seq.length < 3; i++) {
        engine.advance(50);
        for (const ev of engine.drainEvents()) {
            if (ev.type === 'boss_cast_start' && !ev.isAdd) {
                seq.push(ev.skn);
                if (ev.skn === '雷電能量') channelEv = ev;
            }
        }
    }
    assert.deepEqual(seq, ['極道落雷', '極道落雷', '雷電能量']);
    assert.equal(channelEv.channel, true);
    assert.equal(channelEv.duration, 2.4);
    assert.equal(channelEv.radius, COMBAT.ELDER_MECHANICS.channelRadius);
    assert.ok(Math.abs(channelEv.castU - elder.u) < 0.01 && Math.abs(channelEv.castV - elder.v) < 0.01, 'channel zone centred on the elder');

    const released = runUntil(engine, (e) => e.type === 'boss_channel_released', 80);
    assert.ok(released, 'uninterrupted 雷電能量 must release');

    engine.settleMobKill(elder);
    const cleared = engine.drainEvents().find((e) => e.type === 'boss_hall_cleared');
    assert.ok(cleared);
    assert.equal(cleared.report.mechanics.channels, 1);
    assert.equal(cleared.report.mechanics.channelReleased, 1);
    assert.equal(cleared.report.mechanics.channelInterrupts, 0);
});

test('Heroic Elder channels faster (2.0s)', () => {
    const { engine, elder } = createElderEngine('heroic', 5);
    elder.castCycle = 2;
    elder.castCd = 0;
    const ev = runUntil(engine, (e) => e.type === 'boss_cast_start' && !e.isAdd, 200);
    assert.equal(ev.skn, '雷電能量');
    assert.equal(ev.duration, 2.0);
});

test('Interrupting 雷電能量 cancels it and opens a 3s stagger window (+30% damage taken)', () => {
    const { engine, elder } = createElderEngine('authentic', 7);
    elder.castCycle = 2;
    elder.castCd = 0;
    const start = runUntil(engine, (e) => e.type === 'boss_cast_start' && e.skn === '雷電能量', 200);
    assert.ok(start);

    // 王族 6 號＝呼喚盟友（可斷招）
    engine.player.mp = engine.player.mmp;
    const res = engine.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(res.ok, true);
    assert.equal(res.interrupted, true);
    const evs = engine.drainEvents();
    const intEv = evs.find((e) => e.type === 'boss_cast_interrupted');
    assert.equal(intEv.skn, '雷電能量');
    assert.equal(intEv.staggerSec, 3);
    assert.equal(elder.castState, null);
    assert.ok(elder.staggerUntil > engine.state.simTimeSec);

    const hpBefore = elder.hp;
    engine.damageMob(elder, 100, { sourceUid: 'player' });
    assert.equal(hpBefore - elder.hp, 150, 'staggered elder takes +50% (unified 1.5x)');

    // 破綻結束後恢復正常
    elder.staggerUntil = 0;
    const hp2 = elder.hp;
    engine.damageMob(elder, 100, { sourceUid: 'player' });
    assert.equal(hp2 - elder.hp, 100);

    // v4.1：一般大招蓄力（極道落雷）被成功打斷亦開啟統一 3 秒 1.5x 破綻
    elder.stunUntil = 0;
    elder.castCycle = 0;
    elder.castCd = 0;
    engine.player.skillCds = {};
    runUntil(engine, (e) => e.type === 'boss_cast_start' && e.skn === '極道落雷', 200);
    engine.player.mp = engine.player.mmp;
    engine.player.skillCds = {};
    const res2 = engine.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(res2.interrupted, true);
    const int2 = engine.drainEvents().find((e) => e.type === 'boss_cast_interrupted');
    assert.equal(int2.staggerSec, 3);

    engine.settleMobKill(elder);
    const rep = engine.drainEvents().find((e) => e.type === 'boss_hall_cleared').report;
    assert.equal(rep.mechanics.channelInterrupts, 1);
    assert.equal(rep.mechanics.channelReleased, 0);
    const playerRow = rep.members.find((m) => m.isPlayer);
    assert.equal(playerRow.interrupts, 2);
});

test('Elder <=50% HP summons 2 no-loot 長老幻影 once; phantoms shield the elder (-25%), cast lightning, and are cleared on boss kill', () => {
    for (const [diff, hp] of [['practice', 120], ['authentic', 400], ['heroic', 700]]) {
        const { engine, elder } = createElderEngine(diff, 11);
        elder.hp = Math.floor(elder.maxHp * 0.45);
        engine.advance(100);
        const evs = engine.drainEvents();
        const summon = evs.find((e) => e.type === 'boss_summon_adds');
        assert.ok(summon, diff + ': summon must fire');
        assert.equal(summon.addName, COMBAT.ELDER_MECHANICS.phantomName);
        const phantoms = engine.state.mobs.filter((m) => m.isPhantom);
        assert.equal(phantoms.length, 2);
        for (const ph of phantoms) {
            assert.equal(ph.name, '長老幻影');
            assert.equal(ph.noLoot, true);
            assert.equal(ph.maxHp, hp, diff + ' phantom HP');
            assert.equal(ph.difficultyTag, diff);
        }
        if (diff !== 'authentic') continue;

        // 不會再召第二波
        for (let i = 0; i < 20; i++) engine.advance(50);
        assert.equal(engine.drainEvents().filter((e) => e.type === 'boss_summon_adds').length, 0);

        // 幻影存活時本體受傷 -25%
        elder.staggerUntil = 0;
        const h0 = elder.hp;
        engine.damageMob(elder, 100, { sourceUid: 'player' });
        assert.equal(h0 - elder.hp, 75);

        // 幻影會放 極道落雷（isAdd，不算進雷電能量統計）
        const addCast = runUntil(engine, (e) => e.type === 'boss_cast_start' && e.isAdd, 300);
        assert.ok(addCast, 'phantom must cast');
        assert.equal(addCast.skn, '極道落雷');

        // 擊破一隻：零獎勵；兩隻都倒後護盾消失
        const r0 = engine.settleMobKill(phantoms[0]);
        assert.equal(r0.noLoot, true);
        assert.equal(r0.exp, 0);
        engine.settleMobKill(phantoms[1]);
        const h1 = elder.hp;
        engine.damageMob(elder, 100, { sourceUid: 'player' });
        assert.equal(h1 - elder.hp, 100);

        engine.settleMobKill(elder);
        const rep = engine.drainEvents().find((e) => e.type === 'boss_hall_cleared').report;
        assert.equal(rep.mechanics.addsSummoned, 2);
        assert.equal(rep.mechanics.addsKilled, 2);
        assert.equal(rep.mechanics.channels, 0);
    }
});

test('Summoned adds cleared by a boss kill stay dead (no instant respawn)', () => {
    const { engine, elder } = createElderEngine('practice', 3);
    elder.hp = Math.floor(elder.maxHp * 0.4);
    engine.advance(100);
    const phantoms = engine.state.mobs.filter((m) => m.isPhantom);
    assert.equal(phantoms.length, 2);
    engine.settleMobKill(elder);
    engine.drainEvents();
    for (let i = 0; i < 100; i++) engine.advance(50);
    const evs = engine.drainEvents();
    assert.equal(evs.filter((e) => e.type === 'mob_respawn').length, 0);
    assert.equal(evs.filter((e) => e.type === 'boss_cast_start').length, 0);
    for (const ph of phantoms) assert.equal(ph.state, COMBAT.MOB_STATES.DEAD);
});

test('Elder 8-dir sprite (#32) is packed into the lazy zoneBoss bundle with 8-dir death frames', () => {
    const manifestSrc = readFileSync(new URL('../../rpg/rpg-bundle-manifest.js', import.meta.url), 'utf8');
    const m = manifestSrc.match(/sprUnits:\s*(\{.*\})\s*$/m);
    assert.ok(m, 'manifest must export sprUnits');
    const units = JSON.parse(m[1]);
    assert.deepEqual(units['長老'], { prefix: 'elder8', idle: 2, walk: 4, atk: 4, sk: 5, skTag: 'sk', hurt: 0, death: 4, bundle: 'zoneBoss' });

    const bundle = JSON.parse(readFileSync(new URL('../../rpg/rpg-zone-boss-bundle.json', import.meta.url), 'utf8'));
    assert.ok(bundle.meta.size.w <= 2048 && bundle.meta.size.h <= 2048);
    const acts = { idle: 2, walk: 4, atk: 4, sk: 5, death: 4 };
    for (let d = 0; d < 8; d++) {
        for (const [tag, n] of Object.entries(acts)) {
            for (let f = 0; f < n; f++) {
                const key = `elder8_d${d}_${tag}_${f}`;
                assert.ok(bundle.frames[key], 'missing ' + key);
                assert.ok(bundle.meta.metrics[key], 'missing metrics ' + key);
            }
        }
    }
    // 不在首屏 boot 包裡（懶載入）
    const boot = JSON.parse(readFileSync(new URL('../../rpg/rpg-boot-bundle.json', import.meta.url), 'utf8'));
    assert.equal(Object.keys(boot.frames).some((k) => k.startsWith('elder8_')), false);
});
