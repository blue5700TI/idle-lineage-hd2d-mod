import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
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

test('v0.4 SaveBridge defaults to safe sandbox mode and refuses writes until explicitly enabled', () => {
    const livePlayer = { cls: 'royal', name: 'TestKing', lv: 10, exp: 0, gold: 500, hp: 200, mhp: 200, mp: 80, mmp: 80, dead: false };
    const bridge = createSaveBridge({
        runtime: null,
        getLivePlayer: () => livePlayer,
        gainItem: () => true,
        saveGame: () => true
    });

    const res = bridge.commitKillEvent({ killEventId: 'k1', exp: 50, gold: 100, drops: [] });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'sandbox_mode');
    assert.equal(livePlayer.gold, 500);
});

test('v0.4 SaveBridge creates pre-sync snapshot, settles EXP/gold/drops once, stamps offline clock, and flushes on exit', async () => {
    let clock = 50000;
    const storage = createMemStorage();
    const rt = createRuntime({ storage, locks: null, BroadcastChannel: null, now: () => (clock += 1000) });
    await rt.acquireWriterLock();
    await rt.switchMode(MODES.RPG);

    const livePlayer = { cls: 'royal', name: 'TestKing', lv: 10, exp: 0, gold: 500, hp: 200, mhp: 200, mp: 80, mmp: 80, dead: false };
    const gainedItems = [];
    let saves = 0;
    let stamps = 0;
    let snapshots = 0;

    const bridge = createSaveBridge({
        runtime: rt,
        snapshots: {
            createSnapshot: async () => { snapshots++; return { id: 'snap_1' }; }
        },
        getLivePlayer: () => livePlayer,
        gainItem: (id, cnt) => { gainedItems.push({ id, cnt }); return true; },
        checkLevelUp: () => { if (livePlayer.exp >= 100) { livePlayer.exp -= 100; livePlayer.lv += 1; } },
        saveGame: () => { saves++; return true; },
        stampOffline: () => { stamps++; return true; },
        now: () => clock
    });

    const en = await bridge.enableLiveSync();
    assert.equal(en.ok, true);
    assert.equal(snapshots, 1, 'Must create pre-sync safety snapshot');
    assert.equal(stamps, 1, 'Must stamp offline cursor when entering live sync');

    // Commit kill 1 (with rare drop -> immediate flush)
    const k1 = bridge.commitKillEvent({
        killEventId: 'rpg:enc:1',
        mobName: '妖魔',
        exp: 120,
        gold: 40,
        drops: [{ id: 'wpn_orc_dagger', count: 1, rarity: 'rare' }]
    });
    assert.equal(k1.ok, true);
    assert.equal(livePlayer.lv, 11);
    assert.equal(livePlayer.exp, 20);
    assert.equal(livePlayer.gold, 540);
    assert.deepEqual(gainedItems, [{ id: 'wpn_orc_dagger', cnt: 1 }]);
    assert.equal(saves, 1);

    // Replay same killEventId -> strictly blocked!
    const dup = bridge.commitKillEvent({
        killEventId: 'rpg:enc:1',
        mobName: '妖魔',
        exp: 120,
        gold: 40,
        drops: [{ id: 'wpn_orc_dagger', count: 1, rarity: 'rare' }]
    });
    assert.equal(dup.ok, false);
    assert.equal(livePlayer.gold, 540);
    assert.equal(gainedItems.length, 1);

    // Sync before exit -> syncs HP/MP, stamps offline clock, flushes save
    const ex = bridge.syncBeforeExit({ hp: 155, mhp: 200, mp: 42, mmp: 80 });
    assert.equal(ex.ok, true);
    assert.equal(ex.saved, true);
    assert.equal(livePlayer.hp, 155);
    assert.equal(livePlayer.mp, 42);
    assert.ok(stamps >= 3);
});

test('v0.4 SaveBridge blocks writes immediately when fencing epoch is lost to another tab', async () => {
    const storage = createMemStorage();
    const tabA = createRuntime({ storage, locks: null, BroadcastChannel: null, now: () => 1000 });
    const tabB = createRuntime({ storage, locks: null, BroadcastChannel: null, now: () => 2000 });
    await tabA.acquireWriterLock();
    await tabA.switchMode(MODES.RPG);

    const livePlayer = { cls: 'royal', name: 'KingA', lv: 50, exp: 0, gold: 1000, hp: 500, mhp: 500, mp: 200, mmp: 200, dead: false };
    const bridge = createSaveBridge({
        runtime: tabA,
        getLivePlayer: () => livePlayer,
        saveGame: () => true
    });
    await bridge.enableLiveSync({ skipSnapshot: true });

    // Tab B takes over writer lock
    await tabB.acquireWriterLock({ takeover: true });
    const blocked = bridge.commitKillEvent({ killEventId: 'stale_kill_1', exp: 50, gold: 50, drops: [] });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'not_active_writer');
    assert.equal(livePlayer.gold, 1000);
});
