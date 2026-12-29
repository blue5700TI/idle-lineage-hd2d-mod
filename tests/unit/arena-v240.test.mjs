import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { readRpgSceneBundleSource } from './_rpg-scene-source.mjs';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');

/** 解析 JPEG SOF 區段取得真實寬高，驗證 1920×1080 真 2:1 斜角場景大底圖尺寸 */
function readJpegDimensions(buf) {
    assert.equal(buf[0], 0xff);
    assert.equal(buf[1], 0xd8);
    let off = 2;
    while (off + 4 < buf.length) {
        if (buf[off] !== 0xff) { off++; continue; }
        const marker = buf[off + 1];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
            return {
                height: buf.readUInt16BE(off + 5),
                width: buf.readUInt16BE(off + 7)
            };
        }
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x00) {
            off += 2;
            continue;
        }
        const segLen = buf.readUInt16BE(off + 2);
        off += 2 + segLen;
    }
    throw new Error('JPEG SOF header not found');
}

test('v2.4.1 Boss Hall arenas have distinct themes, 1:1 calibrated backdrops, spawn directions, coverPillars, and A* paths', () => {
    const elder = MAPS.createBossHallArena('blackelder', 20261202);
    const bapho = MAPS.createBossHallArena('baphomet', 20261202);
    const dk = MAPS.createBossHallArena('dk', 20261202);
    const kurt = MAPS.createBossHallArena('kurt', 20261202);

    assert.equal(elder.arenaTheme, 'thunder_spire');
    assert.equal(bapho.arenaTheme, 'blood_forge');
    assert.equal(dk.arenaTheme, 'undead_throne');
    assert.equal(kurt.arenaTheme, 'wind_citadel');

    // 四張殿堂實景進場方位各自獨立（黑長者東南雷峽石橋／巴風特西南石階／死騎王右側古墓拱門／克特東南石橋）
    assert.ok(elder.spawnPoint.u >= 24 && elder.spawnPoint.v >= 10 && elder.spawnPoint.v <= 24, `blackelder spawn should be on east-south bridge: ${JSON.stringify(elder.spawnPoint)}`);
    assert.ok(bapho.spawnPoint.u <= 15 && bapho.spawnPoint.v >= 25, `baphomet spawn should be on south-west steps: ${JSON.stringify(bapho.spawnPoint)}`);
    assert.ok(dk.spawnPoint.u >= 24 && dk.spawnPoint.v >= 14 && dk.spawnPoint.v < 23, `dk spawn should be on tomb arch steps: ${JSON.stringify(dk.spawnPoint)}`);
    assert.ok(kurt.spawnPoint.u >= 25 && kurt.spawnPoint.v >= 19 && kurt.spawnPoint.v <= 22, `kurt spawn should be on south-east wind bridge: ${JSON.stringify(kurt.spawnPoint)}`);

    assert.equal(elder.coverPillars.length, 6);
    assert.equal(bapho.coverPillars.length, 4);
    assert.equal(dk.coverPillars.length, 6);
    assert.equal(kurt.coverPillars.length, 6);

    for (const arena of [elder, bapho, dk, kurt]) {
        assert.equal(arena.width, 32);
        assert.equal(arena.height, 32);
        assert.equal(arena.isBossHall, true);
        assert.ok(arena.backdrop && arena.backdrop.key && arena.backdrop.urlKey, 'Arena must declare backdrop metadata');
        assert.ok(typeof arena.backdrop.anchorU === 'number' && typeof arena.backdrop.anchorV === 'number');
        assert.ok(arena.backdrop.scale > 0.5 && arena.backdrop.scale < 1.5);
        assert.ok(Array.isArray(arena.decorProps) && arena.decorProps.length >= 4);
        assert.ok(arena.atmosphere && Array.isArray(arena.atmosphere.lightPoints) && arena.atmosphere.lightPoints.length >= 6);
        assert.equal(arena.getGround(Math.floor(arena.spawnPoint.u), Math.floor(arena.spawnPoint.v)), MAPS.GROUND.SAFE);

        const pRes = ISO.findPath(arena, arena.spawnPoint.u, arena.spawnPoint.v, 16, 12);
        assert.equal(pRes.found, true, `${arena.arenaTheme} must keep A* path from spawn to boss`);
    }

    const kurtBossPath = ISO.findPath(kurt, kurt.spawnPoint.u, kurt.spawnPoint.v, kurt.monsterSpawns[0].u, kurt.monsterSpawns[0].v);
    assert.equal(kurtBossPath.found, true, 'wind_citadel must keep A* path to kurt bossSpawn');

    assert.equal(elder.isWalkable(16, 20), true);
    assert.equal(dk.isWalkable(16, 13), true);
    assert.equal(kurt.isWalkable(14, 15), true);
});

test('v2.4.1 pre-rendered 1920x1080 arena backdrops exist and match valid JPEG dimensions', () => {
    for (const id of ['blackelder', 'baphomet', 'dk', 'kurt']) {
        const jpgPath = `rpg/arenas/arena_${id}.jpg`;
        assert.equal(existsSync(jpgPath), true, `Missing backdrop file ${jpgPath}`);
        const dim = readJpegDimensions(readFileSync(jpgPath));
        assert.equal(dim.width, 1920, `${jpgPath} width must be 1920`);
        assert.equal(dim.height, 1080, `${jpgPath} height must be 1080`);
    }
});

test('v2.4.1 bundle manifest, rpg-scene.js, and sw.js register arenaBackdrops for versioned caching', () => {
    const manifestSrc = readFileSync('rpg/rpg-bundle-manifest.js', 'utf8');
    assert.match(manifestSrc, /arenaBackdrops:\s*\{/);
    assert.match(manifestSrc, /arena_blackelder\.jpg\?v=[0-9a-f]{10}/);
    assert.match(manifestSrc, /arena_baphomet\.jpg\?v=[0-9a-f]{10}/);
    assert.match(manifestSrc, /arena_dk\.jpg\?v=[0-9a-f]{10}/);
    assert.match(manifestSrc, /arena_kurt\.jpg\?v=[0-9a-f]{10}/);
    assert.doesNotMatch(manifestSrc, /zoneArenaHdPng/);

    const sceneSrc = readRpgSceneBundleSource();
    assert.match(sceneSrc, /BUNDLES\.arenaBackdrops/);
    assert.match(sceneSrc, /queueBossHallBackdrop/);
    assert.match(sceneSrc, /RPG v2\.4\.1 HD-2D/);
    assert.doesNotMatch(sceneSrc, /rpg_zone_arena_hd_bundle/);

    const swSrc = readFileSync('sw.js', 'utf8');
    assert.match(swSrc, /\\\/rpg\\\/arenas\\\//);
});
