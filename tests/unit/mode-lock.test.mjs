import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createRuntime, MODES } = require('../../mod/mod-writer-lock.js');

function createMemStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(String(k), String(v)); },
        removeItem: (k) => { map.delete(String(k)); }
    };
}

test('ModeController enforces mutual exclusion across 100 rapid IDLE <-> RPG switches', async () => {
    let clock = 1000000;
    const storage = createMemStorage();
    const rt = createRuntime({ storage, locks: null, BroadcastChannel: null, now: () => (clock += 100) });
    assert.equal(await rt.acquireWriterLock(), true);

    let exits = 0;
    let enters = 0;
    for (let i = 0; i < 100; i++) {
        const target = i % 2 === 0 ? MODES.RPG : MODES.IDLE;
        const res = await rt.switchMode(target, {
            onExit: () => { exits++; },
            onEnter: () => { enters++; }
        });
        assert.equal(res.ok, true);
        assert.equal(res.mode, target);
    }
    assert.equal(exits, 100);
    assert.equal(enters, 100);
    assert.equal(rt.getStatus().transitionCount, 100);
});

test('Fault injection during transition rolls back cleanly without sticking in TRANSITION', async () => {
    const storage = createMemStorage();
    const rt = createRuntime({ storage, locks: null, BroadcastChannel: null, now: () => 5000 });
    await rt.acquireWriterLock();

    let rolledBackTo = null;
    rt.setFaultMode('throw_on_enter');
    const res = await rt.switchMode(MODES.RPG, {
        onRollback: (prev) => { rolledBackTo = prev; }
    });

    assert.equal(res.ok, false);
    assert.equal(res.mode, MODES.IDLE);
    assert.equal(rolledBackTo, MODES.IDLE);
    assert.equal(rt.getStatus().mode, MODES.IDLE);
});

test('Fencing epoch blocks stale writer immediately when a second tab claims epoch', async () => {
    const storage = createMemStorage();
    const tabA = createRuntime({ storage, locks: null, BroadcastChannel: null, now: () => 1000 });
    const tabB = createRuntime({ storage, locks: null, BroadcastChannel: null, now: () => 2000 });

    await tabA.acquireWriterLock();
    assert.equal(tabA.isEpochCurrent(), true);

    await tabB.acquireWriterLock({ takeover: true });
    assert.equal(tabB.isEpochCurrent(), true);
    assert.equal(tabA.isEpochCurrent(), false, 'Tab A must be fenced out once Tab B bumps epoch');

    const failSwitch = await tabA.switchMode(MODES.RPG);
    assert.equal(failSwitch.ok, false);
    assert.equal(failSwitch.reason, 'not_active_writer');
});

test('Event deduplication guarantees each killEventId settles strictly once', async () => {
    const storage = createMemStorage();
    const rt = createRuntime({ storage, locks: null, BroadcastChannel: null });
    await rt.acquireWriterLock();

    assert.equal(rt.claimEventOnce('save1:enc42:seq1'), true);
    assert.equal(rt.claimEventOnce('save1:enc42:seq1'), false);
    assert.equal(rt.claimEventOnce('save1:enc42:seq2'), true);
});

test('Offline window guards against clock rollback and clamps to 24h cap', async () => {
    let clock = 10_000_000;
    const storage = createMemStorage();
    const rt = createRuntime({ storage, locks: null, BroadcastChannel: null, now: () => clock });
    await rt.acquireWriterLock();
    await rt.switchMode(MODES.RPG);

    // Clock rollback
    const back = rt.computeSafeOfflineWindow(clock - 5000);
    assert.equal(back.valid, false);
    assert.equal(back.ms, 0);

    // 48h elapsed -> clamped to 24h
    const huge = rt.computeSafeOfflineWindow(clock + 48 * 3600 * 1000);
    assert.equal(huge.valid, true);
    assert.equal(huge.clamped, true);
    assert.equal(huge.ms, 24 * 3600 * 1000);
});
