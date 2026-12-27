import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

const ISO = require(path.join(ROOT, 'rpg/iso-math.js'));
const MAPS = require(path.join(ROOT, 'rpg/map-prototype.js'));
const BOSS_HALL = require(path.join(ROOT, 'rpg/rpg-boss-hall.js'));
const COMBAT = require(path.join(ROOT, 'rpg/rpg-combat.js'));
const CHRONICLE = require(path.join(ROOT, 'rpg/rpg-scene-chronicle.js'));

function loadBundles() {
    const ctx = {};
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'rpg/rpg-bundle-manifest.js'), 'utf8'), ctx);
    return ctx.MOD_RPG_BUNDLES;
}
const BUNDLES = loadBundles();

function loadOriginalData() {
    const ctx = { window: {} };
    vm.runInNewContext(
        fs.readFileSync(path.join(ROOT, 'js/00-data.js'), 'utf8') +
        '\n' + fs.readFileSync(path.join(ROOT, 'js/01-drops-config.js'), 'utf8') +
        '\nwindow.__DB = DB; window.__MOB_DROPS = MOB_DROPS;',
        ctx
    );
    return { DB: ctx.window.__DB, MOB_DROPS: ctx.window.__MOB_DROPS };
}

const ORIGINAL = loadOriginalData();

function readJpegSize(filePath) {
    const buf = fs.readFileSync(filePath);
    assert.equal(buf[0], 0xff);
    assert.equal(buf[1], 0xd8);
    let i = 2;
    while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        if (marker === 0xc0 || marker === 0xc2) {
            return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
        const len = buf.readUInt16BE(i + 2);
        i += 2 + len;
    }
    throw new Error('找不到 JPEG SOF 標記：' + filePath);
}

function makeDragonEngine(bossId, { difficulty = 'heroic', companions = [] } = {}) {
    const map = MAPS.createBossHallArena(bossId, 17);
    const dbMob = ORIGINAL.DB.mobs[bossId];
    const prof = BOSS_HALL.resolveBossCombatProfile(bossId, difficulty, dbMob);
    const hero = BOSS_HALL.buildSandboxHeroPreset('lv75');
    const eng = COMBAT.createCombatEngine({
        map,
        iso: ISO,
        seed: 202604,
        mobDb: ORIGINAL.DB.mobs,
        itemDb: ORIGINAL.DB.items,
        mobDrops: ORIGINAL.MOB_DROPS,
        bossHallApi: BOSS_HALL,
        playerStats: Object.assign({}, hero, {
            mhp: 4200,
            mmp: 1200,
            dr: 35,
            teleportScrolls: 10
        })
    });
    eng.setMap(map, {
        bossHall: {
            bossId,
            difficulty,
            formalMode: false,
            bossProfile: prof
        }
    });
    if (companions.length) eng.setCompanions(companions);
    const boss = eng.state.mobs.find((m) => m.role === 'boss');
    assert.ok(boss, `${bossId} 必須成功生成首領`);
    return { eng, map, boss };
}

test('v4.9.0 四大龍殿堂：10 王目錄、經典六王／亞丁四大龍分組、大底圖 1920×1080 與立繪 640×360 完整納管', () => {
    assert.equal(BOSS_HALL.BOSS_ORDER.length, 10);
    assert.equal(BOSS_HALL.BOSS_GROUPS.length, 2);
    assert.deepEqual(BOSS_HALL.BOSS_GROUPS[0].bosses, ['blackelder', 'baphomet', 'dk', 'elder', 'kurt', 'giltas']);
    assert.deepEqual(BOSS_HALL.BOSS_GROUPS[1].bosses, ['antaras', 'fafurion', 'lindvior', 'valakas']);

    for (const id of ['antaras', 'fafurion', 'lindvior', 'valakas']) {
        const sp = BOSS_HALL.BOSS_CATALOG[id];
        assert.ok(sp && sp.group === 'dragons');
        assert.ok(ORIGINAL.DB.mobs[sp.mobId], `DB.mobs 必須存在 ${sp.mobId}`);
        assert.ok(BUNDLES.arenaBackdrops[id], `arenaBackdrops 必須納管 ${id}`);

        const arenaDim = readJpegSize(path.join(ROOT, `rpg/arenas/arena_${id}.jpg`));
        assert.deepEqual(arenaDim, { width: 1920, height: 1080 }, `${id} 大底圖必須為 1920×1080`);
        const portDim = readJpegSize(path.join(ROOT, `rpg/ui/l1_boss_${id}_hd.jpg`));
        assert.deepEqual(portDim, { width: 640, height: 360 }, `${id} 立繪必須為 640×360`);

        const map = MAPS.createBossHallArena(id, 1);
        assert.equal(map.isWalkable(Math.floor(map.spawnPoint.u), Math.floor(map.spawnPoint.v)), true);
        const pathA = ISO.findPath(map, Math.floor(map.spawnPoint.u), Math.floor(map.spawnPoint.v), Math.floor(map.altarCenter.u), Math.floor(map.altarCenter.v));
        assert.ok(pathA && pathA.found && pathA.path.length > 0, `${id} 進場點到祭壇必須可通行`);
    }
});

test('v4.9.0 地龍安塔瑞斯：大地怒吼甜甜圈內圈安全／外環危險、[V] 散開與 [Q] 瞬移避環、震碎岩甲縮減外環', () => {
    const { isPointInBossZone } = COMBAT.DRAGON_MECHANICS;
    const zone = { u: 16, v: 16, shape: 'ring', innerRadius: 3.0, radius: 8.4 };

    // 內圈（貼身 <= 2.9 格）安全、環帶（3.0..8.4 格）危險、環外（> 8.4 格）安全
    assert.equal(isPointInBossZone(16 + 2.2, 16, zone), false, '內圈 2.2 格必須安全');
    assert.equal(isPointInBossZone(16 + 3.0, 16, zone), true, '邊界 3.0 格進入外環');
    assert.equal(isPointInBossZone(16 + 5.5, 16, zone), true, '外環 5.5 格必須危險');
    assert.equal(isPointInBossZone(16 + 8.4, 16, zone), true, '外環外緣 8.4 格必須命中');
    assert.equal(isPointInBossZone(16 + 8.6, 16, zone), false, '外環外 8.6 格必須安全');

    // 實戰驗證：同伴在內圈不亂跑，在危險外環按 V 會撤離危險環；主角在危險外環按無方向 Q 會安全閃避
    const { eng, boss } = makeDragonEngine('antaras', {
        difficulty: 'heroic',
        companions: [
            { uid: 'c_safe', name: '貼背騎士', cls: 'knight', lv: 80, mhp: 3000, hp: 3000, ac: -70, dr: 20, meleeDmg: 70, attackKind: 'melee' },
            { uid: 'c_ring', name: '外環妖精', cls: 'elf', lv: 80, mhp: 2500, hp: 2500, ac: -60, dr: 15, meleeDmg: 65, attackKind: 'ranged' }
        ]
    });
    eng.player.u = 16 + 4.4;
    eng.player.v = 16;
    eng.state.companions[0].u = 16 + 1.8;
    eng.state.companions[0].v = 16;
    eng.state.companions[1].u = 16 + 4.8;
    eng.state.companions[1].v = 16;

    // 強制進首招（earth_ring）
    boss.castCd = 0;
    boss.castCycle = 0;
    eng.advance(100);
    assert.ok(boss.castState && boss.castState.zones[0].shape === 'ring', '地龍首招應為大地怒吼甜甜圈環');
    assert.equal(boss.castState.zones[0].radius, 8.4);

    // 主角在 4.4 格無方向按 Q 瞬移：必安全落在環外或內圈
    const qRes = eng.dispatchCommand({ type: 'use_teleport_scroll' });
    assert.equal(qRes.ok, true);
    assert.equal(isPointInBossZone(eng.player.u, eng.player.v, boss.castState.zones[0]), false, '無方向 Q 必須避開地龍甜甜圈危險環');

    // 同伴散開 [V]：貼背內圈同伴不亂跑，外環同伴往內圈或環外撤離
    const scRes = eng.dispatchCommand({ type: 'squad_scatter' });
    assert.equal(scRes.ok, true);
    for (let s = 0; s < 14; s++) eng.advance(100);
    assert.equal(isPointInBossZone(eng.state.companions[0].u, eng.state.companions[0].v, boss.castState.zones[0]), false, '內圈安全同伴按 V 仍安全');
    assert.equal(isPointInBossZone(eng.state.companions[1].u, eng.state.companions[1].v, boss.castState.zones[0]), false, '外環危險同伴按 V 必須撤離危險環');

    // 破綻期間打爆地龍岩甲 → 下次大地怒吼外環縮減至 6.8 格
    boss.castState = null;
    boss.staggerUntil = eng.state.simTimeSec + 10;
    eng.damageMob(boss, boss.partBreak.maxHp + 100, 'player');
    assert.equal(boss.partBreak.broken, true);
    boss.castCd = 0;
    boss.castCycle = 0;
    eng.advance(100);
    assert.equal(boss.castState.zones[0].radius, 6.8, '震碎地龍岩甲後大地怒吼外環須縮減為 6.8 格');
});

test('v4.9.0 水龍法利昂：寒冰扇形噴吐縮角、半血召喚 2 顆生命之泉水珠回血、擊碎停止回血、水龍死亡清場', () => {
    const { eng, boss } = makeDragonEngine('fafurion', { difficulty: 'heroic' });
    eng.player.u = 16 + 2.6;
    eng.player.v = 16;

    // 1. 首招寒冰扇形噴吐（84°），破冰心後縮窄至 54°
    boss.castCd = 0;
    boss.castCycle = 0;
    eng.advance(100);
    assert.ok(boss.castState && boss.castState.zones[0].shape === 'cone', '水龍首招應為寒冰扇形噴吐');
    assert.ok(Math.abs(boss.castState.zones[0].coneHalfAngleRad - (42 * Math.PI) / 180) < 1e-6);

    boss.castState = null;
    boss.staggerUntil = eng.state.simTimeSec + 10;
    eng.damageMob(boss, boss.partBreak.maxHp + 100, 'player');
    assert.equal(boss.partBreak.broken, true);
    boss.castCd = 0;
    boss.castCycle = 0;
    eng.advance(100);
    assert.ok(Math.abs(boss.castState.zones[0].coneHalfAngleRad - (27 * Math.PI) / 180) < 1e-6, '擊碎水龍冰心後寒冰噴吐半角須縮至 27°');

    // 2. 降至 55% HP 召喚 2 顆無掉落生命之泉水珠，4 秒後觸發 boss_orb_heal 替水龍回血
    boss.castState = null;
    boss.castCd = 99;
    boss.hp = Math.floor(boss.maxHp * 0.55);
    eng.drainEvents();
    eng.advance(100);
    const orbs = eng.state.mobs.filter((m) => m.isHealOrb && m.state !== 'DEAD');
    assert.equal(orbs.length, 2, '法利昂 <=60% HP 須召喚 2 顆生命之泉水珠');
    assert.ok(orbs.every((o) => o.noLoot === true && o.isSummonAdd === true));

    const hpBeforeHeal = boss.hp;
    for (let i = 0; i < 45; i++) eng.advance(100);
    const evs = eng.drainEvents();
    assert.ok(evs.some((e) => e.type === 'boss_orb_heal'), '存活水珠須定期觸發 boss_orb_heal');
    assert.ok(boss.hp > hpBeforeHeal, '水珠必須確實替水龍回血');

    // 3. 水龍死亡自動清除所有殘存水珠
    boss.hp = 10;
    eng.damageMob(boss, 500, 'player');
    const aliveOrbs = eng.state.mobs.filter((m) => m.isHealOrb && m.state !== 'DEAD');
    assert.equal(aliveOrbs.length, 0, '水龍死亡後殘存水珠必須全數清除');
});

test('v4.9.0 風龍林德拜爾：閃電風暴破翼縮減至 3 區、封印禁地可斷招開破綻', () => {
    const { eng, boss } = makeDragonEngine('lindvior', { difficulty: 'heroic' });
    eng.player.u = 16 + 2.8;
    eng.player.v = 16;

    // 1. 半血狂暴下閃電風暴預設 5 區
    boss.hp = Math.floor(boss.maxHp * 0.45);
    boss.castCd = 0;
    boss.castCycle = 0;
    eng.advance(100);
    assert.equal(boss.castState.skn, '閃電風暴');
    assert.equal(boss.castState.zones.length, 5);

    // 2. 撕裂風龍雷翼後縮減為 3 區
    boss.castState = null;
    boss.staggerUntil = eng.state.simTimeSec + 10;
    eng.damageMob(boss, boss.partBreak.maxHp + 100, 'player');
    assert.equal(boss.partBreak.broken, true);
    boss.castCd = 0;
    boss.castCycle = 0;
    eng.advance(100);
    assert.equal(boss.castState.zones.length, 3, '撕裂風龍雷翼後閃電風暴須降為 3 區');
});

test('v4.9.0 亞丁四大龍終極連戰與《四龍獵手》榮譽勳章', () => {
    const rush = BOSS_HALL.BOSS_RUSH_CATALOG.dragons;
    assert.ok(rush);
    assert.deepEqual([...rush.bosses], ['antaras', 'fafurion', 'lindvior', 'valakas']);
    assert.deepEqual(
        BOSS_HALL.computeRushClearBonusMap('dragons', 'heroic', true),
        { antaras: 3, fafurion: 3, lindvior: 3, valakas: 3 }
    );

    const mem = new Map();
    const store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
    const ledger = BOSS_HALL.createBossHallLedger(store, 's4_dragon_slayer');
    ledger.recordRushVictory('dragons', 'heroic', 320, Date.now(), true);
    const snap = CHRONICLE.buildChronicleSnapshot({
        bossHallApi: BOSS_HALL,
        ledger,
        player: { cls: 'royal', name: '屠龍王', eq: {}, inv: [], skills: [] },
        warehouseItems: [],
        dbItems: ORIGINAL.DB.items
    });
    const medal = snap.medals.find((m) => m.id === 'dragons_rush');
    assert.ok(medal && medal.name === '四龍獵手' && medal.unlocked === true);
});
