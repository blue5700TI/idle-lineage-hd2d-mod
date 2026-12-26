import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readRpgSceneBundleSource } from './_rpg-scene-source.mjs';

const require = createRequire(import.meta.url);
const COMBAT = require('../../rpg/rpg-combat.js');
const MAPS = require('../../rpg/map-prototype.js');
const BRIDGE = require('../../rpg/rpg-save-bridge.js');
const ISO = require('../../rpg/iso-math.js');
const { createRuntime, MODES } = require('../../mod/mod-writer-lock.js');

/** 透過沙盒 vm 載入 js/00-data.js 以核對真實 DB.items 鍵值 */
function loadOriginalItemsDb() {
    const src = readFileSync('js/00-data.js', 'utf8');
    const ctx = { window: {}, globalThis: {} };
    vm.runInNewContext(src + '\n;this.__DB = typeof DB !== "undefined" ? DB : null;', ctx);
    return ctx.__DB && ctx.__DB.items ? ctx.__DB.items : {};
}

test('v2.4.1 P0: mod-snapshots rejects createSnapshot and restoreSnapshot while sandbox is active', async () => {
    let clearCalled = false;
    const ctx = {
        console,
        Math,
        Date,
        JSON,
        Promise,
        Set,
        localStorage: {
            length: 0,
            key: () => null,
            getItem: () => null,
            setItem: () => {},
            clear: () => { clearCalled = true; }
        },
        MOD_SANDBOX_RULES: {
            isActive: () => true
        }
    };
    ctx.globalThis = ctx;
    ctx.window = ctx;
    const snapSrc = readFileSync('mod/mod-snapshots.js', 'utf8');
    vm.runInNewContext(snapSrc, ctx);
    assert.ok(ctx.MOD_SNAPSHOTS, 'MOD_SNAPSHOTS should mount on global');

    const cRes = await ctx.MOD_SNAPSHOTS.createSnapshot('沙盒期間不應建檔');
    assert.equal(cRes.ok, false);
    assert.equal(cRes.reason, 'sandbox_active');

    const rRes = await ctx.MOD_SNAPSHOTS.restoreSnapshot('snap_dummy');
    assert.equal(rRes.ok, false);
    assert.equal(rRes.reason, 'sandbox_active');
    assert.equal(clearCalled, false);
});

test('v2.4.1 P1: dragon knight skill key and all FALLBACK_DROPS IDs match js/00-data.js DB.items', () => {
    const itemsDb = loadOriginalItemsDb();
    assert.ok(Object.keys(itemsDb).length > 100);

    const dkBar = COMBAT.buildHotbarForClass('dragon', '');
    const slot6 = dkBar.find(s => s.slot === 6);
    assert.ok(slot6);
    assert.equal(slot6.id, 'sk_dragon_slaughter');
    assert.equal(slot6.hits, 3);
    assert.equal(slot6.interruptBoss, true);

    // v4.1 驗證全 8 職業皆具備斷招槽位（妖精 6、法師 3、黑妖 6）
    for (const cls of ['royal', 'knight', 'dragon', 'illusion', 'warrior', 'elf', 'mage', 'dark']) {
        const intr = COMBAT.getInterruptSlotForClass(COMBAT.buildHotbarForClass(cls, ''));
        assert.ok(intr && intr.keyLabel, `${cls} should have an interrupt skill`);
    }
    assert.equal(COMBAT.getInterruptSlotForClass(COMBAT.buildHotbarForClass('elf', '')).slot, 6);
    assert.equal(COMBAT.getInterruptSlotForClass(COMBAT.buildHotbarForClass('mage', '')).slot, 3);
    assert.equal(COMBAT.getInterruptSlotForClass(COMBAT.buildHotbarForClass('dark', '')).slot, 6);

    // 檢查 rpg-combat.js 內所有 FALLBACK_DROPS 道具鍵名皆存在於 DB.items
    const combatSrc = readFileSync('rpg/rpg-combat.js', 'utf8');
    const fbMatch = combatSrc.match(/var FALLBACK_DROPS = \{([\s\S]*?)\n    \};/);
    assert.ok(fbMatch, 'FALLBACK_DROPS block must exist');
    const ids = [...fbMatch[1].matchAll(/id:\s*'([^']+)'/g)].map(m => m[1]);
    assert.ok(ids.length >= 20);
    for (const id of ids) {
        assert.ok(itemsDb[id], `FALLBACK_DROPS id "${id}" must exist in DB.items`);
    }
});

test('v2.4.1 P1/P2: dungeon 2F sparto mobId and baphomet brazier north collision keep A* passable', () => {
    const d2 = MAPS.createTalkingIslandDungeon2F(20261202);
    const spartoCount = d2.monsterSpawns.filter(s => s.mobId === 'sparto').length;
    assert.equal(spartoCount, 3);
    assert.equal(d2.monsterSpawns.some(s => s.mobId === 'spartoi'), false);

    const bapho = MAPS.createBossHallArena('baphomet', 20261202);
    assert.equal(bapho.coverPillars.length, 4);
    for (const cp of bapho.coverPillars) {
        assert.equal(bapho.isWalkable(cp.u - 1, cp.v - 1), false, 'North flame tile of brazier should be blocked');
    }
    const pRes = ISO.findPath(bapho, bapho.spawnPoint.u, bapho.spawnPoint.v, 16, 12);
    assert.equal(pRes.found, true);
});

test('v2.4.1 P1: flushToDisk refuses to save when live player is absent or unloaded', async () => {
    const store = new Map();
    const memStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(String(k), String(v)),
        removeItem: (k) => store.delete(String(k))
    };
    const rt = createRuntime({ storage: memStorage, locks: null, BroadcastChannel: null });
    await rt.acquireWriterLock();
    await rt.switchMode(MODES.RPG);

    let saveCalls = 0;
    let liveExists = true;
    const bridge = BRIDGE.createSaveBridge({
        runtime: rt,
        snapshots: { createSnapshot: async () => ({ ok: true, id: 'snap_2' }) },
        getLivePlayer: () => (liveExists ? { cls: 'knight', lv: 50, hp: 500, mhp: 500, mp: 100, mmp: 100 } : null),
        saveGame: () => { saveCalls++; return true; },
        stampOffline: () => {},
        updateUI: () => {}
    });
    const en = await bridge.enableLiveSync();
    assert.equal(en.ok, true);

    liveExists = false;
    const flushed = bridge.flushToDisk(true);
    assert.equal(flushed, false);
    assert.equal(saveCalls, 0);
});

test('v2.4.1 P0: scripts/afk-plugin-block.html includes all mod/ and rpg/ extension scripts from index.html', () => {
    const idxHtml = readFileSync('index.html', 'utf8');
    const blkHtml = readFileSync('scripts/afk-plugin-block.html', 'utf8');
    const modRpgScripts = [...idxHtml.matchAll(/<script src="((?:mod|rpg)\/[^"?]+\.js)(?:\?v=[^"]*)?"><\/script>/g)].map(m => m[1]);
    assert.ok(modRpgScripts.length >= 23, `Expected >= 23 mod/rpg scripts, got ${modRpgScripts.length}`);
    for (const rel of modRpgScripts) {
        assert.ok(blkHtml.includes(`<script src="${rel}"></script>`), `scripts/afk-plugin-block.html missing ${rel}`);
    }
});

test('v2.4.1 P2: deferred RPG warmup, bag debounce partial update, hover cache & mobile toolbar fade mask', () => {
    const wbSrc = readFileSync('mod/mod-workbench.js', 'utf8');
    assert.match(wbSrc, /bag:\s*\{\s*globalName:\s*'MOD_BAG_CORE',\s*src:\s*'mod\/mod-bag-core\.js'\s*\}/);
    assert.ok(wbSrc.includes('id="mod-wb-bag-lists"'));
    assert.ok(wbSrc.includes('updateBagListsOnly'));
    assert.ok(wbSrc.includes('bagFilterTimer'));

    const bootSrc = readFileSync('mod/mod-bootstrap.js', 'utf8');
    assert.ok(bootSrc.includes('pointerenter'));
    assert.ok(bootSrc.includes('triggerRpgWarmupOnce'));
    assert.ok(bootSrc.includes('requestIdleCallback'));
    assert.equal(bootSrc.includes('}, 180);'), false);

    const sceneSrc = readRpgSceneBundleSource();
    assert.ok(sceneSrc.includes('getWalkSeqOriginFast'));
    assert.ok(sceneSrc.includes('mask-image:linear-gradient(90deg,#000 0%,#000 calc(100% - 22px),transparent 100%)'));

    const uxSrc = readFileSync('mod/mod-comfort-ux.js', 'utf8');
    assert.ok(uxSrc.includes('statCache'));
});

test('v2.4.1 P2: settledKills rolls over at SETTLED_KILLS_MAX (2000) while preserving settledKillsCount', () => {
    const map = MAPS.createTalkingIslandOutskirts(20261203);
    const engine = COMBAT.createCombatEngine({ map, iso: ISO, runtime: null, seed: 20261203 });
    engine.spawnMobs(4);
    const mob = engine.state.mobs[0];

    for (let i = 0; i < 2050; i++) {
        mob.state = COMBAT.MOB_STATES.ATTACK;
        mob.hp = 1;
        const res = engine.settleMobKill(mob, 'cap-test:' + i);
        assert.equal(res.settled, true);
    }

    assert.equal(engine.state.settledKills.size, 2000);
    assert.equal(engine.getSnapshot().settledKillsCount, 2050);

    // 最新一筆仍在滾動視窗內，重放應被擋下；最早一筆已滾出視窗
    assert.equal(engine.state.settledKills.has('cap-test:2049'), true);
    assert.equal(engine.state.settledKills.has('cap-test:0'), false);
    const replayRecent = engine.settleMobKill(mob, 'cap-test:2049');
    assert.equal(replayRecent.settled, false);
    assert.equal(replayRecent.reason, 'duplicate_local');
});
