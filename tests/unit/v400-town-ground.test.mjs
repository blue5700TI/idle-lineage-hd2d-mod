import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL('../../js/' + name, import.meta.url), 'utf8');
const src = read('11-world-map.js');
const towns = runInNewContext('(' + read('00-data.js').match(/towns: (\{[\s\S]*?\n    \}),/)[1] + ')');
const ground = runInNewContext(src.slice(src.indexOf('const TOWN_GROUND ='),
    src.indexOf('const townFootOffsets')) + '\nTOWN_GROUND', { DB: { towns } });

test('M5.3 每城包含各模式居民、傭兵公會、入口與兩位收購者的腳點', () => {
    assert.equal(Object.keys(towns).length, 23);
    assert.deepEqual(Object.keys(ground).sort(), Object.keys(towns).sort());
    for (const [key, town] of Object.entries(towns)) {
        assert.equal(town.npcs.filter(n => n.type === 'ally').length, 1, key);
        for (const npc of town.npcs) assert.ok(ground[key][npc.id], key + '/' + npc.id);
        assert.equal(ground[key].buyers.length, 2);
    }
    assert.ok(ground.town_pride._pride_entrance);
    assert.ok(ground.town_rift._rift_entrance);
});

test('M5.3 地面點間距與肯特城守衛走道', () => {
    for (const [key, { buyers, ...fixed }] of Object.entries(ground)) {
        if (fixed.npc_esti && fixed.npc_tros) {
            assert.deepEqual(fixed.npc_esti, fixed.npc_tros);
            delete fixed.npc_tros;
        }
        const spots = [...Object.values(fixed), ...buyers];
        spots.forEach(([x,y], i) => {
            assert.ok(x > 0 && x < 100 && y > 0 && y < 100, key);
            for (const [a,b] of spots.slice(i + 1)) {
                assert.ok(Math.hypot((x-a)*19.2, (y-b)*10.8) >= 80, key + '/' + [x,y,a,b]);
            }
        });
    }
    const [x,y] = ground.town_kent_castle.npc_kent_guard;
    assert.ok(x > 52 && x < 56 && y > 57 && y < 65);
});
