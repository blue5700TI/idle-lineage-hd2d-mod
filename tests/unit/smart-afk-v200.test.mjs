import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MOD_SMART_AFK = require('../../mod/mod-smart-afk.js');

function makeRow(overrides) {
    return Object.assign({
        mapId: 'ti_outskirts',
        mapName: '說話之島村外',
        roleName: '亞丁騎士',
        sourceMode: 'idle',
        lowSample: false,
        totalSec: 3600,
        exp: 36000,
        kills: 100,
        deaths: 0,
        netGold: 18000,
        supplyCost: 1200
    }, overrides || {});
}

test('v2.0.0 MOD-05 filters out lowSample, non-idle and town maps', () => {
    const rows = [
        makeRow({ mapId: 'town_ti', mapName: '說話之島村莊' }),
        makeRow({ mapId: 'm_low', lowSample: true }),
        makeRow({ mapId: 'm_rpg', sourceMode: 'rpg' }),
        makeRow({ mapId: 'm_off', sourceMode: 'offline' }),
        makeRow({ mapId: 'm_ok', mapName: '龍之谷', exp: 72000 })
    ];
    const recs = MOD_SMART_AFK.evaluateMapRecommendations(rows, 'exp');
    assert.equal(recs.length, 1);
    assert.equal(recs[0].mapId, 'm_ok');
    assert.equal(recs[0].expPerHr, 72000);
});

test('v2.0.0 MOD-05 ranks maps accurately for exp goal with death penalty', () => {
    const rows = [
        makeRow({ mapId: 'm_fast_risky', mapName: '高風險區', exp: 120000, deaths: 3, totalSec: 3600 }),
        makeRow({ mapId: 'm_steady', mapName: '穩健高經區', exp: 90000, deaths: 0, totalSec: 3600 })
    ];
    const recs = MOD_SMART_AFK.evaluateMapRecommendations(rows, 'exp');
    assert.equal(recs[0].mapId, 'm_steady');
    assert.equal(recs[0].riskLabel, '零死亡');
    assert.equal(recs[1].riskLabel, '高風險');
});

test('v2.0.0 MOD-05 ranks maps accurately for gold goal', () => {
    const rows = [
        makeRow({ mapId: 'm_exp', exp: 150000, netGold: 5000, deaths: 0 }),
        makeRow({ mapId: 'm_gold', exp: 40000, netGold: 95000, deaths: 0 })
    ];
    const recs = MOD_SMART_AFK.evaluateMapRecommendations(rows, 'gold');
    assert.equal(recs[0].mapId, 'm_gold');
    assert.equal(recs[0].goldPerHr, 95000);
});

test('v2.0.0 MOD-05 safe goal prefers zero deaths then lower supplyCost then higher exp', () => {
    const rows = [
        makeRow({ mapId: 'm_d1', deaths: 1, exp: 200000, supplyCost: 100 }),
        makeRow({ mapId: 'm_costly', deaths: 0, exp: 120000, supplyCost: 5000 }),
        makeRow({ mapId: 'm_frugal', deaths: 0, exp: 80000, supplyCost: 400 })
    ];
    const recs = MOD_SMART_AFK.evaluateMapRecommendations(rows, 'safe');
    assert.deepEqual(recs.map((r) => r.mapId), ['m_frugal', 'm_costly', 'm_d1']);
});

test('v2.0.0 MOD-05 manual grace window blocks decisions within 60s and resumes after', () => {
    const t0 = 1_700_000_000_000;
    let st = MOD_SMART_AFK.createInitialState();
    st = MOD_SMART_AFK.noteManualAction(st, t0, true);
    const ctx = {
        mode: 'idle',
        hasPlayer: true,
        currentMapId: 'm_a',
        inTown: false,
        gold: 50000,
        potions: 100,
        recommendations: [
            { mapId: 'm_b', score: 100000 },
            { mapId: 'm_a', score: 20000 }
        ]
    };
    const d1 = MOD_SMART_AFK.evaluateTickDecision(st, ctx, t0 + 30000, { minStaySec: 0, switchCooldownSec: 0 });
    assert.equal(d1.action, 'noop');
    assert.equal(d1.reason, 'manual_grace');

    const d2 = MOD_SMART_AFK.evaluateTickDecision(st, ctx, t0 + 61000, { manualGraceSec: 60, minStaySec: 30, switchCooldownSec: 30 });
    assert.equal(d2.action, 'switch');
    assert.equal(d2.targetMapId, 'm_b');
});

test('v2.0.0 MOD-05 enforces minStaySec, switchCooldownSec, maxSwitchesPerDay & Taipei day reset', () => {
    const day1Morning = Date.UTC(2026, 11, 1, 2, 0, 0); // 台北 10:00
    const ctx = {
        mode: 'idle',
        hasPlayer: true,
        currentMapId: 'm_a',
        inTown: false,
        gold: 50000,
        potions: 100,
        recommendations: [{ mapId: 'm_b', score: 100000 }, { mapId: 'm_a', score: 10000 }]
    };

    const stStay = Object.assign(MOD_SMART_AFK.createInitialState(), {
        dayKey: MOD_SMART_AFK.taipeiDayKey(day1Morning),
        mapEnteredMs: day1Morning - 120000
    });
    assert.equal(MOD_SMART_AFK.evaluateTickDecision(stStay, ctx, day1Morning).reason, 'min_stay');

    const stCd = Object.assign(MOD_SMART_AFK.createInitialState(), {
        dayKey: MOD_SMART_AFK.taipeiDayKey(day1Morning),
        mapEnteredMs: day1Morning - 700000,
        lastSwitchMs: day1Morning - 100000
    });
    assert.equal(MOD_SMART_AFK.evaluateTickDecision(stCd, ctx, day1Morning).reason, 'cooldown');

    const stCap = Object.assign(MOD_SMART_AFK.createInitialState(), {
        dayKey: MOD_SMART_AFK.taipeiDayKey(day1Morning),
        switchesToday: 12,
        mapEnteredMs: day1Morning - 700000,
        lastSwitchMs: day1Morning - 700000
    });
    assert.equal(MOD_SMART_AFK.evaluateTickDecision(stCap, ctx, day1Morning).reason, 'daily_cap');

    // 跨過台北午夜後每日次數歸零
    const day2Night = day1Morning + 24 * 3600000;
    const dNext = MOD_SMART_AFK.evaluateTickDecision(stCap, ctx, day2Night);
    assert.equal(dNext.action, 'switch');
    assert.equal(dNext.state.switchesToday, 0);
});

test('v2.0.0 MOD-05 stops on no funds & low potions without infinite recall loop', () => {
    const now = 1_700_000_500_000;
    const st = MOD_SMART_AFK.createInitialState();
    const ctxField = {
        mode: 'idle',
        hasPlayer: true,
        currentMapId: 'm_a',
        inTown: false,
        gold: 1000,
        potions: 5
    };
    const d1 = MOD_SMART_AFK.evaluateTickDecision(st, ctxField, now);
    assert.equal(d1.action, 'recall');
    assert.equal(d1.reason, 'no_funds_stop');

    const committed = MOD_SMART_AFK.commitAction(d1.state, d1, now);
    assert.equal(committed.recallLatchNoFunds, true);

    const d2 = MOD_SMART_AFK.evaluateTickDecision(committed, ctxField, now + 5000);
    assert.equal(d2.action, 'noop');
    assert.equal(d2.reason, 'no_funds_latched');

    const dTown = MOD_SMART_AFK.evaluateTickDecision(committed, Object.assign({}, ctxField, { inTown: true, currentMapId: 'town_ti' }), now + 10000);
    assert.equal(dTown.action, 'noop');
    assert.equal(dTown.reason, 'no_funds_wait');
});

test('v2.0.0 MOD-05 downgrades to safeMapId on death streak or recalls if none', () => {
    const now = 1_700_001_000_000;
    let st = MOD_SMART_AFK.createInitialState();
    const baseCtx = {
        mode: 'idle',
        hasPlayer: true,
        currentMapId: 'm_hard',
        inTown: false,
        gold: 50000,
        potions: 100,
        deathEdge: true,
        safeMapId: 'm_safe'
    };

    const d1 = MOD_SMART_AFK.evaluateTickDecision(st, baseCtx, now);
    assert.notEqual(d1.reason, 'death_streak');
    st = d1.state;

    const d2 = MOD_SMART_AFK.evaluateTickDecision(st, baseCtx, now + 60000);
    assert.equal(d2.action, 'downgrade');
    assert.equal(d2.reason, 'death_streak');
    assert.equal(d2.targetMapId, 'm_safe');

    const dNoSafe = MOD_SMART_AFK.evaluateTickDecision(st, Object.assign({}, baseCtx, { safeMapId: null }), now + 60000);
    assert.equal(dNoSafe.action, 'recall');
    assert.equal(dNoSafe.reason, 'death_streak');
});

test('v2.0.0 MOD-05 pauses auto switch during AFK_BOSSRING or AFK_BOSSAVOID active window', () => {
    const now = 1_700_002_000_000;
    const st = MOD_SMART_AFK.createInitialState();
    const recs = [{ mapId: 'm_b', score: 100000 }, { mapId: 'm_a', score: 10000 }];

    const dHunt = MOD_SMART_AFK.evaluateTickDecision(st, {
        mode: 'idle', hasPlayer: true, currentMapId: 'm_a', inTown: false,
        gold: 50000, potions: 100, bossHuntActive: true, recommendations: recs
    }, now);
    assert.equal(dHunt.action, 'noop');
    assert.equal(dHunt.reason, 'boss_mutex');

    const dAvoid = MOD_SMART_AFK.evaluateTickDecision(st, {
        mode: 'idle', hasPlayer: true, currentMapId: 'm_a', inTown: false,
        gold: 50000, potions: 100, bossAvoidActive: true, recommendations: recs
    }, now);
    assert.equal(dAvoid.action, 'noop');
    assert.equal(dAvoid.reason, 'boss_mutex');
});

test('v2.0.0 MOD-05 stays completely silent in rpg or offline mode without mutating state', () => {
    const st = Object.assign(MOD_SMART_AFK.createInitialState(), { switchesToday: 3, dayKey: '2026-12-01' });
    const snapBefore = structuredClone(st);

    const dRpg = MOD_SMART_AFK.evaluateTickDecision(st, { mode: 'rpg', hasPlayer: true, deathEdge: true }, 1_700_003_000_000);
    assert.equal(dRpg.action, 'noop');
    assert.equal(dRpg.reason, 'not_idle');
    assert.deepEqual(dRpg.state, snapBefore);

    const dOff = MOD_SMART_AFK.evaluateTickDecision(st, { mode: 'offline', hasPlayer: true, potions: 0, gold: 0 }, 1_700_003_000_000);
    assert.equal(dOff.action, 'noop');
    assert.equal(dOff.reason, 'not_idle');
    assert.deepEqual(dOff.state, snapBefore);
});
