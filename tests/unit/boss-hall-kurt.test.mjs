import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const BOSS_HALL = require('../../rpg/rpg-boss-hall.js');
const COMBAT = require('../../rpg/rpg-combat.js');

const KURT_DB = { n: '克特', lv: 65, hp: 4500, ac: -67, mr: 65, exp: 5185, goldMin: 426, goldMax: 2155, atkSpd: 1, dmg: [3, 75], db: 23, hit: 74 };
const K = COMBAT.KURT_MECHANICS;

function createKurtEngine(difficulty, seed, companions) {
    const arena = MAPS.createBossHallArena('kurt', 5050);
    const engine = COMBAT.createCombatEngine({
        map: arena,
        iso: ISO,
        runtime: null,
        seed: seed || 5151,
        mobDb: { kurt: KURT_DB },
        bossHallConfig: { bossId: 'kurt', difficulty: difficulty, formalMode: false },
        playerStats: { name: '王族', cls: 'royal', lv: 75, mhp: 5000, mmp: 400, meleeDmg: 40, meleeHit: 60, wpnDmgS: 16, wpnDmgL: 16 }
    });
    if (companions) engine.setCompanions(companions);
    engine.spawnMobs();
    const kurt = engine.state.mobs[0];
    engine.player.u = kurt.u;
    engine.player.v = kurt.v + 1.4;
    engine.dispatchCommand({ type: 'select_mob', mobUid: kurt.uid });
    return { engine, kurt };
}

function advanceSec(engine, sec) {
    for (let t = 0; t < sec; t += 0.05) engine.advance(50);
}

function runUntil(engine, pred, maxSteps) {
    for (let i = 0; i < (maxSteps || 400); i++) {
        engine.advance(50);
        const hit = engine.drainEvents().find(pred);
        if (hit) return hit;
    }
    return null;
}

test('Kurt is the 5th Boss Hall boss: authentic aligns DB.mobs.kurt without HP scaling, cooldown/ticket between Baphomet and DK', () => {
    assert.deepEqual(BOSS_HALL.BOSS_ORDER.slice(0, 5), ['blackelder', 'baphomet', 'dk', 'elder', 'kurt']);
    const spec = BOSS_HALL.getBossSpec('kurt');
    assert.equal(BOSS_HALL.getBossSpec('克特').id, 'kurt');
    const ba = BOSS_HALL.BOSS_CATALOG.baphomet, dk = BOSS_HALL.BOSS_CATALOG.dk;
    assert.ok(spec.ticketGold > ba.ticketGold && spec.ticketGold < dk.ticketGold);
    assert.ok(spec.cooldownSec > ba.cooldownSec && spec.cooldownSec < dk.cooldownSec);

    const prac = BOSS_HALL.resolveBossCombatProfile('kurt', 'practice', KURT_DB);
    const auth = BOSS_HALL.resolveBossCombatProfile('kurt', 'authentic', KURT_DB);
    const hero = BOSS_HALL.resolveBossCombatProfile('kurt', 'heroic', KURT_DB);
    assert.equal(prac.hp, 1150);
    assert.deepEqual([auth.lv, auth.hp, auth.ac, auth.mr, auth.db, auth.hit], [65, 4500, -67, 65, 23, 74]);
    assert.deepEqual(auth.dmg, [3, 75]);
    assert.equal(hero.hp, 30000);
    assert.equal(auth.castBaseDmg, 421);
    assert.equal(auth.castDmgScale, 1);
    assert.equal(BOSS_HALL.recommendedSandboxTier('practice', 'kurt'), 'lv35');
    assert.equal(BOSS_HALL.recommendedSandboxTier('authentic', 'kurt'), 'lv55');
    assert.equal(BOSS_HALL.recommendedSandboxTier('heroic', 'kurt'), 'lv75');
});

test('Kurt uses an independent wind_citadel arena with arena_bg_kurt and silver aura', () => {
    const arena = MAPS.createBossHallArena('kurt', 1);
    const dkArena = MAPS.createBossHallArena('dk', 1);
    assert.equal(arena.bossId, 'kurt');
    assert.equal(arena.arenaTheme, 'wind_citadel');
    assert.equal(arena.backdrop.key, 'arena_bg_kurt');
    assert.equal(arena.atmosphere.bossAuraColor, 0xe2e8f0);
    assert.notEqual(arena.backdrop.key, dkArena.backdrop.key);
    assert.notDeepEqual(arena.spawnPoint, dkArena.spawnPoint);
    assert.equal(arena.monsterSpawns[0].mobId, 'kurt');
    assert.equal(dkArena.atmosphere.bossAuraColor !== 0xe2e8f0, true);
});

test('Shield Bash stuns the player 1.2s: no movement, attacks or skills — potions still allowed; stepping out dodges', () => {
    const { engine, kurt } = createKurtEngine('practice', 21);
    const bash = runUntil(engine, (e) => e.type === 'boss_cast_start' && !e.isAdd, 200);
    assert.equal(bash.skn, '盾擊');
    assert.equal(bash.radius, K.bashRadius);
    assert.equal(bash.duration, 0.8);

    const stunEv = runUntil(engine, (e) => e.type === 'party_stunned' && e.targetType === 'player', 40);
    assert.ok(stunEv, 'standing still must get bashed');
    assert.equal(stunEv.kind, 'stun');
    assert.equal(stunEv.sec, K.bashStunSec);
    assert.ok(engine.player.stunUntil > engine.state.simTimeSec);

    const res = engine.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'stunned');
    engine.player.hp = Math.floor(engine.player.mhp * 0.5);
    const pot = engine.dispatchCommand({ type: 'use_hotbar', skillId: 'item_red_pot' });
    assert.equal(pot.ok, true, 'potions still usable while stunned');

    const u0 = engine.player.u, v0 = engine.player.v;
    engine.dispatchCommand({ type: 'set_move_vec', dx: 1, dy: 0 });
    advanceSec(engine, 0.2);
    assert.equal(engine.player.u, u0);
    assert.equal(engine.player.v, v0);
    // 暈眩結束後可以動
    advanceSec(engine, 1.2);
    assert.ok(engine.player.stunUntil <= engine.state.simTimeSec);
    advanceSec(engine, 0.2);
    assert.ok(engine.player.u !== u0 || engine.player.v !== v0, 'moves again after the stun');
    engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });

    // 往後退閃掉下一次盾擊
    kurt.castCycle = 0;
    kurt.castCd = 0;
    kurt.guardUntil = 0;
    engine.player.u = kurt.u;
    engine.player.v = kurt.v + 1.4;
    const bash2 = runUntil(engine, (e) => e.type === 'boss_cast_start' && e.skn === '盾擊', 200);
    assert.ok(bash2);
    engine.player.u = kurt.u;
    engine.player.v = kurt.v + 1.4 + K.bashRadius + 1.0;
    engine.dispatchCommand({ type: 'cancel' });
    const dodged = runUntil(engine, (e) => e.type === 'boss_cast_dodged' && e.skn === '盾擊', 40);
    assert.ok(dodged);
    assert.equal(dodged.targetedPlayer, true);

    engine.settleMobKill(kurt);
    const rep = engine.drainEvents().find((e) => e.type === 'boss_hall_cleared').report;
    assert.ok(rep.mechanics.shieldBashHits >= 1);
    assert.ok(rep.mechanics.shieldBashDodged >= 1);
});

test('Shield Stance: -75% damage taken for 3s and melee hits reflect 25% to the attacker; ranged/magic are not reflected', () => {
    const { engine, kurt } = createKurtEngine('authentic', 33);
    kurt.castCycle = 2;
    kurt.castCd = 0;
    const st = runUntil(engine, (e) => e.type === 'boss_stance_start', 200);
    assert.ok(st);
    assert.equal(st.duration, K.stanceSec);
    assert.ok(kurt.guardUntil > engine.state.simTimeSec);

    const hp0 = kurt.hp, php0 = engine.player.hp;
    engine.damageMob(kurt, 200, { sourceUid: 'player', melee: true });
    assert.equal(hp0 - kurt.hp, 50, 'stance takes 25%');
    assert.equal(php0 - engine.player.hp, 50, 'melee reflects 25% of the raw hit');
    const reflectEv = engine.drainEvents().find((e) => e.type === 'boss_stance_reflect');
    assert.equal(reflectEv.dmg, 50);

    const hp1 = kurt.hp, php1 = engine.player.hp;
    engine.damageMob(kurt, 200, { sourceUid: 'player', ele: 'magic' });
    assert.equal(hp1 - kurt.hp, 50);
    assert.equal(engine.player.hp, php1, 'magic is not reflected');

    kurt.guardUntil = 0;
    const hp2 = kurt.hp;
    engine.damageMob(kurt, 200, { sourceUid: 'player', melee: true });
    assert.equal(hp2 - kurt.hp, 200, 'no stance = full damage');

    engine.settleMobKill(kurt);
    const rep = engine.drainEvents().find((e) => e.type === 'boss_hall_cleared').report;
    assert.equal(rep.mechanics.stanceReflectDmg, 50);
});

test('Enraged Kurt alternates Judgment Lightning: the circle follows the marked member, then locks; everyone inside is paralyzed', () => {
    const comps = [
        { uid: 'c_knight', kind: 'merc', name: '近衛騎士', cls: '騎士', form: '男騎士', formType: 'class', attackKind: 'melee', lv: 60, hp: 3000, mhp: 3000, meleeDmg: 18, meleeHit: 20 }
    ];
    const { engine, kurt } = createKurtEngine('authentic', 44, comps);
    kurt.hp = Math.floor(kurt.maxHp * 0.45);
    kurt.castCycle = 1;
    kurt.castCd = 0;
    const jStart = runUntil(engine, (e) => e.type === 'boss_cast_start' && e.skn === '審判落雷', 300);
    assert.ok(jStart, 'enraged Kurt must cast 審判落雷');
    assert.equal(jStart.radius, K.judgmentRadius);
    assert.equal(jStart.duration, K.judgmentDur);
    assert.ok(jStart.followUid);

    // 被點名者移動 → 紅圈跟著動
    const followed = jStart.followUid === 'player' ? engine.player : engine.state.companions.find((c) => c.uid === jStart.followUid);
    const cs = kurt.castState;
    followed.u += 1.0;
    engine.advance(100);
    assert.ok(Math.abs(cs.zones[0].u - followed.u) < 0.01, 'zone follows the marked member before lock');
    // 鎖定後不再跟
    while (kurt.castState && kurt.castState.elapsed < K.judgmentFollowSec + 0.05) engine.advance(50);
    const lockedU = cs.zones[0].u;
    followed.u += 1.0;
    engine.advance(100);
    assert.equal(cs.zones[0].u, lockedU, 'zone locks for the last 0.5s');

    // 讓玩家與同伴都站在圈內
    engine.player.u = cs.zones[0].u; engine.player.v = cs.zones[0].v;
    for (const c of engine.state.companions) { c.u = cs.zones[0].u + 0.3; c.v = cs.zones[0].v; }
    const strike = runUntil(engine, (e) => e.type === 'boss_judgment_strike', 40);
    assert.ok(strike);
    assert.equal(strike.victims, 2);
    assert.ok(engine.player.stunUntil > engine.state.simTimeSec);
    assert.ok(engine.state.companions[0].stunUntil > engine.state.simTimeSec, 'companion paralyzed too');

    // 下一次落雷回到一般 極道落雷（交替）
    kurt.castCd = 0;
    kurt.castCycle = 1;
    kurt.stunUntil = 0;
    engine.player.stunUntil = 0;
    const next = runUntil(engine, (e) => e.type === 'boss_cast_start' && !e.isAdd && e.skn !== '盾擊', 300);
    assert.equal(next.skn, '極道落雷');

    engine.settleMobKill(kurt);
    const rep = engine.drainEvents().find((e) => e.type === 'boss_hall_cleared').report;
    assert.equal(rep.mechanics.judgmentVictims, 2);
});

test('Stunned companions stop acting until the stun ends', () => {
    const comps = [{ uid: 'c1', kind: 'merc', name: '血盟騎士', cls: '騎士', form: '男騎士', formType: 'class', attackKind: 'melee', lv: 60, hp: 3000, mhp: 3000, meleeDmg: 18, meleeHit: 20 }];
    const { engine } = createKurtEngine('practice', 9, comps);
    const c = engine.state.companions[0];
    c.u = 3; c.v = 3;
    c.stunUntil = engine.state.simTimeSec + 1.0;
    const u0 = c.u, v0 = c.v;
    advanceSec(engine, 0.8);
    assert.equal(c.u, u0);
    assert.equal(c.v, v0);
});

test('Kurt 8-dir sprite (#111) + Judgment FX are packed into the lazy zoneBoss bundle (<= 2048)', () => {
    const manifestSrc = readFileSync(new URL('../../rpg/rpg-bundle-manifest.js', import.meta.url), 'utf8');
    const units = JSON.parse(manifestSrc.match(/sprUnits:\s*(\{.*\})\s*$/m)[1]);
    assert.deepEqual(units['克特'], { prefix: 'kurt8', idle: 2, walk: 4, atk: 4, sk: 6, skTag: 'sk', hurt: 1, death: 4, bundle: 'zoneBoss' });
    const bundle = JSON.parse(readFileSync(new URL('../../rpg/rpg-zone-boss-bundle.json', import.meta.url), 'utf8'));
    assert.ok(bundle.meta.size.w <= 2048 && bundle.meta.size.h <= 2048);
    const acts = { idle: 2, walk: 4, atk: 4, sk: 6, hurt: 1, death: 4 };
    for (let d = 0; d < 8; d++) {
        for (const [tag, n] of Object.entries(acts)) {
            for (let f = 0; f < n; f++) assert.ok(bundle.frames[`kurt8_d${d}_${tag}_${f}`], `missing kurt8_d${d}_${tag}_${f}`);
        }
    }
    for (let f = 0; f < 8; f++) assert.ok(bundle.frames[`fx_judgment_${f}`]);
});
