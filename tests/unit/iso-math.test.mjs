import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');

test('2:1 isometric projection & inverse projection round-trip precision', () => {
    const samples = [
        [0, 0], [5.5, 5.5], [12.25, 31.75], [39.9, 0.1], [20, 20]
    ];
    for (const [u, v] of samples) {
        const w = ISO.gridToWorld(u, v, 100, 250);
        const back = ISO.worldToGrid(w.x, w.y, 100, 250);
        assert.ok(Math.abs(back.u - u) < 1e-9, `u mismatch: ${back.u} vs ${u}`);
        assert.ok(Math.abs(back.v - v) < 1e-9, `v mismatch: ${back.v} vs ${v}`);
    }
});

test('worldToTile maps tile centers accurately across 40x40 map', () => {
    for (let u = 0; u < 40; u += 5) {
        for (let v = 0; v < 40; v += 7) {
            const c = ISO.gridToWorld(u + 0.5, v + 0.5, -50, 120);
            const hit = ISO.worldToTile(c.x, c.y, -50, 120);
            assert.deepEqual(hit, { u, v });
        }
    }
});

test('8-direction compass matches Lineage classanim suffix mapping', () => {
    assert.equal(ISO.classAnimFolder('王子', 0), '王子2');  // NW
    assert.equal(ISO.classAnimFolder('王子', 1), '王子F');  // N
    assert.equal(ISO.classAnimFolder('王子', 2), '王子');   // NE
    assert.equal(ISO.classAnimFolder('王子', 3), '王子d3'); // E
    assert.equal(ISO.classAnimFolder('王子', 4), '王子d4'); // SE
    assert.equal(ISO.classAnimFolder('王子', 5), '王子d5'); // S
    assert.equal(ISO.classAnimFolder('王子', 6), '王子d6'); // SW
    assert.equal(ISO.classAnimFolder('王子', 7), '王子d7'); // W

    assert.equal(ISO.screenVecToDir8(0, 10), 5);   // S
    assert.equal(ISO.screenVecToDir8(0, -10), 1);  // N
    assert.equal(ISO.screenVecToDir8(10, 0), 3);   // E
    assert.equal(ISO.screenVecToDir8(-10, 0), 7);  // W
});

test('A* strictly forbids diagonal corner-cutting between two walls', () => {
    // 5x5 grid with diagonal wall barrier at (2,1) and (1,2): cannot cut from (1,1) to (2,2) diagonally!
    const blocked = new Set(['2,1', '1,2']);
    const grid = {
        width: 5,
        height: 5,
        isWalkable: (u, v) => !blocked.has(`${u},${v}`)
    };
    const res = ISO.findPath(grid, 1, 1, 2, 2);
    assert.equal(res.found, true);
    // Must detour around, never take a single diagonal step (1,1) -> (2,2)
    assert.ok(res.path.length > 1, `Expected detour > 1 step, got ${JSON.stringify(res.path)}`);
    let prev = { u: 1, v: 1 };
    for (const step of res.path) {
        const du = step.u - prev.u;
        const dv = step.v - prev.v;
        if (du !== 0 && dv !== 0) {
            assert.ok(grid.isWalkable(prev.u + du, prev.v) && grid.isWalkable(prev.u, prev.v + dv), 'Corner cut detected!');
        }
        prev = step;
    }
});

test('A* clamps gracefully to nearest reachable tile when clicking inside water/wall', () => {
    const map = MAPS.createTalkingIslandOutskirts(20261128);
    assert.equal(map.isWalkable(12, 15), false, 'Lake center (12,15) must be blocked');
    const res = ISO.findPath(map, 5, 5, 12, 15);
    assert.equal(res.found, false);
    assert.equal(res.clamped, true);
    assert.ok(res.path.length > 0);
    for (const step of res.path) {
        assert.equal(map.isWalkable(step.u, step.v), true, `Unwalkable step in clamped path: ${step.u},${step.v}`);
    }
});

test('depthKey sorts monotonically by footY then deterministic tie-breakers', () => {
    assert.ok(ISO.depthKey(200, 2, 1) > ISO.depthKey(199.5, 2, 99));
    assert.ok(ISO.depthKey(200, 2, 2) > ISO.depthKey(200, 1, 99));
    assert.ok(ISO.depthKey(200, 2, 2) > ISO.depthKey(200, 2, 1));
});
