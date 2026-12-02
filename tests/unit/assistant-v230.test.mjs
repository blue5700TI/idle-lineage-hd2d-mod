import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MOD_ASSISTANT = require('../../mod/mod-assistant.js');

test('v2.3.0 MOD-11 returns empty array cleanly when no player is loaded', () => {
    assert.deepEqual(MOD_ASSISTANT.generateAdvice(null), []);
    assert.deepEqual(MOD_ASSISTANT.generateAdvice({}), []);
    assert.deepEqual(MOD_ASSISTANT.generateAdvice({ player: {} }), []);
});

test('v2.3.0 MOD-11 stays silent when all player metrics are healthy', () => {
    const res = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'knight', lv: 60, gold: 500000 },
        potions: { count: 200 },
        arrows: { usesBow: false, count: 0 },
        bag: { disposableCount: 2, usedSlots: 20, capacity: 100 },
        smartAfk: { currentMapId: 'm_best', currentScore: 100, best: { mapId: 'm_best', mapName: '最佳圖', score: 100, deaths: 0 } },
        bossHall: { readyBosses: [], powerOk: true },
        storage: { usagePct: 25, lastSnapshotAgeHours: 2 }
    });
    assert.deepEqual(res, []);
});

test('v2.3.0 MOD-11 rule 1 triggers potion & bow arrow supply warnings', () => {
    const rPot = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'knight', lv: 40 },
        potions: { count: 10 }
    });
    assert.equal(rPot.some((x) => x.id === 'supply_potion' && x.level === 'high'), true);

    const rArrow = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'elf', lv: 40 },
        potions: { count: 100 },
        arrows: { usesBow: true, count: 40 }
    });
    assert.equal(rArrow.some((x) => x.id === 'supply_arrow' && x.level === 'high'), true);

    // 非弓箭手即使箭矢為 0 也不應觸發
    const rNoBow = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'mage', lv: 40 },
        arrows: { usesBow: false, count: 0 }
    });
    assert.equal(rNoBow.some((x) => x.id === 'supply_arrow'), false);
});

test('v2.3.0 MOD-11 rule 2 triggers bag cleanup on junk threshold or high fullness', () => {
    const rJunk = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'royal', lv: 50 },
        bag: { disposableCount: 18, usedSlots: 30, capacity: 100 }
    });
    assert.equal(rJunk.some((x) => x.id === 'bag_cleanup' && x.level === 'medium'), true);

    const rFull = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'royal', lv: 50 },
        bag: { disposableCount: 3, usedSlots: 90, capacity: 100 }
    });
    assert.equal(rFull.some((x) => x.id === 'bag_cleanup' && x.level === 'medium'), true);
});

test('v2.3.0 MOD-11 rule 3 recommends better zero-death map and ignores risky maps', () => {
    const rBetter = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'knight', lv: 50 },
        smartAfk: {
            currentMapId: 'm_a',
            currentScore: 10000,
            best: { mapId: 'm_b', mapName: '古魯丁地監', score: 15000, deaths: 0 }
        }
    });
    assert.equal(rBetter.some((x) => x.id === 'map_upgrade' && x.level === 'medium'), true);

    const rRisky = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'knight', lv: 50 },
        smartAfk: {
            currentMapId: 'm_a',
            currentScore: 10000,
            best: { mapId: 'm_b', mapName: '危險區', score: 50000, deaths: 2 }
        }
    });
    assert.equal(rRisky.some((x) => x.id === 'map_upgrade'), false);
});

test('v2.3.0 MOD-11 rule 4 triggers boss hall advice only when powerOk is true', () => {
    const ready = { readyBosses: [{ bossId: 'blackelder', bossName: '黑長者' }], powerOk: true };
    const rOk = MOD_ASSISTANT.generateAdvice({ player: { cls: 'royal', lv: 55 }, bossHall: ready });
    assert.equal(rOk.some((x) => x.id === 'boss_ready' && x.level === 'low'), true);

    const rWeak = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'royal', lv: 15 },
        bossHall: { readyBosses: [{ bossId: 'blackelder', bossName: '黑長者' }], powerOk: false }
    });
    assert.equal(rWeak.some((x) => x.id === 'boss_ready'), false);
});

test('v2.3.0 MOD-11 rule 5 triggers medium/high storage quota & stale snapshot reminders', () => {
    const rMed = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'knight', lv: 50 },
        storage: { usagePct: 78, lastSnapshotAgeHours: 1 }
    });
    assert.equal(rMed.some((x) => x.id === 'storage_quota' && x.level === 'medium'), true);

    const rHigh = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'knight', lv: 50 },
        storage: { usagePct: 92, lastSnapshotAgeHours: 30 }
    });
    assert.equal(rHigh.some((x) => x.id === 'storage_quota' && x.level === 'high'), true);
    assert.equal(rHigh.some((x) => x.id === 'snapshot_stale' && x.level === 'low'), true);
});

test('v2.3.0 MOD-11 sorts advice strictly by high > medium > low', () => {
    const list = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'elf', lv: 60 },
        potions: { count: 5 },
        arrows: { usesBow: true, count: 10 },
        bag: { disposableCount: 25, usedSlots: 95, capacity: 100 },
        smartAfk: { currentMapId: 'm1', currentScore: 100, best: { mapId: 'm2', mapName: '象牙塔', score: 300, deaths: 0 } },
        bossHall: { readyBosses: [{ bossId: 'baphomet', bossName: '巴風特' }], powerOk: true },
        storage: { usagePct: 95, lastSnapshotAgeHours: null }
    });
    assert.ok(list.length >= 6);
    const rank = { high: 0, medium: 1, low: 2 };
    for (let i = 1; i < list.length; i++) {
        assert.ok(rank[list[i - 1].level] <= rank[list[i].level]);
    }
});

test('v2.3.0 MOD-11 validates actionTarget completeness & zero forbidden terms in output', () => {
    const list = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'elf', lv: 60 },
        potions: { count: 1 },
        arrows: { usesBow: true, count: 1 },
        bag: { disposableCount: 30, usedSlots: 95, capacity: 100 },
        smartAfk: { currentMapId: 'm1', currentScore: 0, best: { mapId: 'm2', mapName: '傲慢之塔', score: 500, deaths: 0 } },
        bossHall: { readyBosses: [{ bossId: 'dk', bossName: '死亡騎士' }], powerOk: true },
        storage: { usagePct: 80, lastSnapshotAgeHours: 48 }
    });
    for (const item of list) {
        assert.ok(MOD_ASSISTANT.ACTION_TARGETS.includes(item.actionTarget));
        assert.ok(item.id && item.title && item.detail && item.actionLabel);
        assert.equal(MOD_ASSISTANT.containsForbiddenTerm(item.title), false);
        assert.equal(MOD_ASSISTANT.containsForbiddenTerm(item.detail), false);
        assert.equal(MOD_ASSISTANT.containsForbiddenTerm(item.actionLabel), false);
    }
});

test('v2.3.0 MOD-11 reads summary.totalDisposeItems from MOD_BAG_CORE.evaluateDisposition', () => {
    const MOD_BAG_CORE = require('../../mod/mod-bag-core.js');
    const itemsDb = { sword_short: { n: '短劍', type: 'wpn', p: 100 } };
    const inv = Array.from({ length: 18 }, (_, i) => ({ uid: 'sw_' + i, id: 'sword_short', en: 0 }));
    const dr = MOD_BAG_CORE.evaluateDisposition(inv, {}, {}, { itemsDb });
    const dispCnt = (dr && dr.summary && dr.summary.totalDisposeItems) || (dr && dr.totalDisposeItems) || 0;
    assert.equal(dispCnt, 17);
    const advice = MOD_ASSISTANT.generateAdvice({
        player: { cls: 'knight', lv: 45 },
        bag: { disposableCount: dispCnt, usedSlots: inv.length, capacity: 0 }
    });
    assert.equal(advice.some((x) => x.id === 'bag_cleanup' && x.level === 'medium'), true);
});
