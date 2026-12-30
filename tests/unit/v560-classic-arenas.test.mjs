import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const COMBAT = require('../../rpg/rpg-combat.js');

const CLASSIC_SIX = ['blackelder', 'baphomet', 'dk', 'elder', 'kurt', 'giltas'];

test('v5.6.0: 全經典六王殿堂均已配置非圓壇地貌、互動地形提示與連通性', () => {
    for (const id of CLASSIC_SIX) {
        const arena = MAPS.createBossHallArena(id, 20261230);
        assert.ok(arena.terrainLabel && arena.terrainLabel.length >= 12, `${id} 應具備清晰 terrainLabel 提示`);
        const coverCount = (arena.coverPillars || []).filter((p) => p && p.terrainCover).length;
        const minCovers = id === 'giltas' ? 0 : ((id === 'blackelder' || id === 'elder') ? 3 : 4);
        assert.ok(coverCount >= minCovers, `${id} 應至少有 ${minCovers} 座可擋招掩體柱（實得 ${coverCount}）`);

        const pathToBoss = ISO.findPath(arena, arena.spawnPoint.u, arena.spawnPoint.v, arena.altarCenter.u, arena.altarCenter.v);
        assert.equal(pathToBoss.found, true, `${id} 進場點到主王戰場必須維持 A* 連通`);
    }
});

test('v5.6.0: 黑長者／長老／克特配置避雷晶碑，雷系施法可吸雷充能 [R] 奧義', () => {
    for (const id of ['blackelder', 'elder', 'kurt']) {
        const arena = MAPS.createBossHallArena(id, 20261230);
        assert.equal((arena.terrainBeacons || []).length, 2, `${id} 應配置 2 座避雷晶碑`);
        const b0 = arena.terrainBeacons[0];
        assert.equal(b0.kind, 'lightning_rod');

        const eng = COMBAT.createCombatEngine({
            map: arena,
            iso: ISO,
            runtime: null,
            seed: 5601,
            bossHallConfig: { bossId: id, difficulty: 'practice', formalMode: false },
            playerStats: { name: '王族', cls: 'royal', lv: 65, mhp: 3000, mmp: 1200, meleeDmg: 45, meleeHit: 80, wpnDmgS: 18, wpnDmgL: 18 }
        });
        eng.spawnMobs();
        const boss = eng.state.mobs[0];
        // 把王與玩家帶至第一座避雷碑附近觸發雷系招式
        boss.u = b0.u + 1.5;
        boss.v = b0.v + 1.5;
        eng.player.u = b0.u + 2.2;
        eng.player.v = b0.v + 2.2;
        eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
        let charged = null;
        for (let i = 0; i < 400 && !charged; i++) {
            eng.advance(50);
            const evs = eng.drainEvents();
            charged = evs.find((e) => e.type === 'terrain_beacon_charge');
        }
        assert.ok(charged, `${id} 在避雷碑附近施放雷系招式應觸發 terrain_beacon_charge`);
        assert.ok(charged.energy >= 12);
    }
});

test('v5.6.0: 巴風特／吉爾塔斯配置外緣熔岩裂縫帶、死騎王配置雙側聖水淺池', () => {
    const countGround = (arena, gt) => {
        let n = 0;
        for (let i = 0; i < arena.ground.length; i++) if (arena.ground[i] === gt && arena.blocked[i] === 0) n++;
        return n;
    };
    const bapho = MAPS.createBossHallArena('baphomet', 1);
    const giltas = MAPS.createBossHallArena('giltas', 1);
    const dk = MAPS.createBossHallArena('dk', 1);

    assert.ok(countGround(bapho, MAPS.GROUND.LAVA_EDGE) >= 12, '巴風特地穴應含可踩外緣熔岩裂縫帶');
    assert.ok(countGround(giltas, MAPS.GROUND.LAVA_EDGE) >= 10, '吉爾塔斯裂隙聖地應含外緣熔岩裂縫帶');
    assert.ok(countGround(dk, MAPS.GROUND.SHALLOW_WATER) >= 14, '死騎王古墓大殿應含雙側淨化聖水淺池');
});

test('v5.6.0: 三張重製 1920x1080 大底圖已更新 manifest 版號且零禁用詞／零 Emoji', () => {
    const mjs = readFileSync('rpg/rpg-bundle-manifest.js', 'utf8');
    assert.match(mjs, /arena_blackelder\.jpg\?v=[0-9a-f]{10}/);
    assert.match(mjs, /arena_baphomet\.jpg\?v=[0-9a-f]{10}/);
    assert.match(mjs, /arena_giltas\.jpg\?v=[0-9a-f]{10}/);

    const mp = readFileSync('rpg/map-prototype.js', 'utf8');
    assert.doesNotMatch(mp, /坯子|單抽|裸衝|概率|默認|詞條|拉滿|信息|界面/); // lint-allow-forbidden

    // 黑長者前景風化高柱柱身 (17,16) 與柱頂 (16,15) 皆不可站立，避免角色視覺踩上柱頂
    const be = MAPS.createBossHallArena('blackelder', 1);
    assert.equal(be.isWalkable(18, 17), false);
    assert.equal(be.isWalkable(17, 16), false);
    assert.equal(be.isWalkable(16, 15), false);
    assert.equal(be.isWalkable(16, 20), true);
});
