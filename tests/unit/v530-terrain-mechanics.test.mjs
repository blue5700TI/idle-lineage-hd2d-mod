import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const iso = require('../../rpg/iso-math.js');
const maps = require('../../rpg/map-prototype.js');
const bossHall = require('../../rpg/rpg-boss-hall.js');
const combat = require('../../rpg/rpg-combat.js');

const G = maps.GROUND;

function stepMs(eng, totalMs) {
    let rem = totalMs;
    const allEvs = [];
    while (rem > 0) {
        const chunk = Math.min(200, rem);
        eng.advance(chunk);
        allEvs.push(...eng.drainEvents());
        rem -= chunk;
    }
    return allEvs;
}

function makeCombatOnBoss(bossId, extraPlayer = {}) {
    const map = maps.createBossHallArena(bossId, 20260415);
    const eng = combat.createCombatEngine({
        iso,
        map,
        bossHallApi: bossHall,
        playerStats: Object.assign({
            cls: 'knight',
            lv: 84,
            name: '測試騎士',
            hp: 2400,
            mhp: 2400,
            mp: 400,
            mmp: 400,
            meleeDmg: 80,
            extraDmg: 20,
            weaponMin: 16,
            weaponMax: 22,
            hitRate: 120,
            ac: -90,
            mr: 80,
            dr: 10,
            speedTilesPerSec: 4.0,
            attackIntervalSec: 0.36
        }, extraPlayer),
        seed: 20260415
    });
    eng.setMap(map, null, { bossId, difficulty: 'authentic', formalMode: false });
    eng.drainEvents();
    return { map, eng };
}

function findTileOfGround(map, groundVal) {
    for (let u = 1; u < map.width - 1; u++) {
        for (let v = 1; v < map.height - 1; v++) {
            if (map.getGround(u, v) === groundVal && map.isWalkable(u, v)) {
                return { u: u + 0.5, v: v + 0.5 };
            }
        }
    }
    return null;
}

test('v5.3.0: 五座全新非圓壇地貌連通性與專屬互動地形定義完整', () => {
    const cases = [
        { id: 'antaras', expectCoverMin: 3, expectBeacons: 0 },
        { id: 'fafurion', expectCoverMin: 4, expectBeacons: 0 },
        { id: 'lindvior', expectCoverMin: 0, expectBeacons: 2 },
        { id: 'valakas', expectCoverMin: 2, expectBeacons: 0 },
        { id: 'toi_phantom', expectCoverMin: 6, expectBeacons: 0 },
        { id: 'toi_vander', expectCoverMin: 6, expectBeacons: 0 }
    ];
    for (const c of cases) {
        const m = maps.createBossHallArena(c.id, 20260415);
        const pathRes = iso.findPath(m, m.spawnPoint.u, m.spawnPoint.v, Math.floor(m.altarCenter.u), Math.floor(m.altarCenter.v));
        assert.ok(pathRes && Array.isArray(pathRes.path) && pathRes.path.length > 0, `${c.id} 出生點至王座必須連通`);
        const coverCount = (m.coverPillars || []).filter((p) => p && p.terrainCover).length;
        assert.ok(coverCount >= c.expectCoverMin, `${c.id} 掩體柱數不足：${coverCount} < ${c.expectCoverMin}`);
        assert.equal((m.terrainBeacons || []).length, c.expectBeacons, `${c.id} 地形信標數不符`);
        assert.ok(typeof m.terrainLabel === 'string' && m.terrainLabel.length > 8, `${c.id} 應含 terrainLabel`);
    }

    const faf = maps.createBossHallArena('fafurion', 20260415);
    assert.ok(findTileOfGround(faf, G.SHALLOW_WATER), '水龍殿堂須具可走靈泉浸水池格');
    assert.equal(faf.getGround(7, 7), G.SHALLOW_WATER);
    assert.equal(faf.getGround(23, 23), G.SHALLOW_WATER);

    const val = maps.createBossHallArena('valakas', 20260415);
    assert.ok(findTileOfGround(val, G.LAVA_EDGE), '火龍殿堂須具熔岩裂縫邊緣格');
    assert.equal(val.isWalkable(Math.floor(val.altarCenter.u - 3), Math.floor(val.altarCenter.v - 3)), true, '火龍繞背點 1 必可走');
    assert.equal(val.isWalkable(Math.floor(val.altarCenter.u + 3), Math.floor(val.altarCenter.v)), true, '火龍繞背點 2 必可走');
});

test('v5.3.0 機制 1：掩體晶柱後方可抵擋首領範圍技 65% 傷害並免除暈眩', () => {
    const runTrial = (covered) => {
        const { map, eng } = makeCombatOnBoss('antaras', { hp: 3000, mhp: 3000, autoPotPct: 0 });
        const boss = eng.state.mobs.find((m) => m.role === 'boss');
        assert.ok(boss, '應生成地龍首領');
        const pillar = map.coverPillars.find((p) => p.terrainCover && p.u === 9 && p.v === 16);
        assert.ok(pillar, '應存在 (9,16) 翠綠晶柱');
        boss.u = 16.0;
        boss.v = 15.5;
        if (covered) {
            eng.player.u = 7.8;
            eng.player.v = 16.8;
            assert.ok(eng.findCoveringPillar(boss.u, boss.v, eng.player.u, eng.player.v), '應判定於掩體柱陰影錐內');
        } else {
            eng.player.u = 13.0;
            eng.player.v = 19.0;
            assert.equal(eng.findCoveringPillar(boss.u, boss.v, eng.player.u, eng.player.v), null, '空曠處不應判定有掩體');
        }
        eng.setCompanions([{
            uid: 'c_merc', name: '分身騎士', kind: 'merc', cls: 'knight',
            hp: 2000, mhp: 2000, maxHp: 2000, mr: 40, dr: 5
        }]);
        const comp = eng.state.companions[0];
        comp.u = covered ? 7.6 : 13.2;
        comp.v = covered ? 16.9 : 19.2;

        const hpBefore = eng.player.hp;
        const cHpBefore = comp.hp;
        boss.castState = {
            skn: '大地崩裂',
            fxKey: 'fx_earthquake',
            colorKind: 'earth',
            dmgMult: 3.0,
            elapsed: 1.95,
            duration: 2.0,
            castU: eng.player.u,
            castV: eng.player.v,
            radius: 3.5,
            stunOnHit: 2.0,
            stunKind: 'stun',
            zones: [{ u: eng.player.u, v: eng.player.v, radius: 3.5, fxKey: 'fx_earthquake', colorKind: 'earth' }]
        };
        const evs = stepMs(eng, 100);
        return {
            playerTaken: hpBefore - eng.player.hp,
            compTaken: cHpBefore - comp.hp,
            playerStunned: eng.player.stunUntil > eng.state.simTimeSec,
            compStunned: (comp.stunUntil || 0) > eng.state.simTimeSec,
            coverEvs: evs.filter((e) => e.type === 'terrain_cover_block')
        };
    };

    const exposed = runTrial(false);
    const covered = runTrial(true);
    assert.ok(exposed.playerTaken > 100, `暴露組應承受足量首領大招傷害：${exposed.playerTaken}`);
    assert.equal(exposed.playerStunned, true, '暴露組應遭到暈眩');
    assert.equal(covered.playerStunned, false, '掩體組玩家應免疫該招暈眩');
    assert.equal(covered.compStunned, false, '掩體組同伴應免疫該招暈眩');
    const ratio = covered.playerTaken / exposed.playerTaken;
    assert.ok(ratio >= 0.30 && ratio <= 0.40, `掩體減傷比例應約 0.35（減免 65%），實得 ${ratio.toFixed(3)}`);
    const cRatio = covered.compTaken / exposed.compTaken;
    assert.ok(cRatio >= 0.30 && cRatio <= 0.40, `同伴掩體減傷比例應約 0.35，實得 ${cRatio.toFixed(3)}`);
    assert.equal(covered.coverEvs.length, 2, '玩家與同伴均應觸發 terrain_cover_block 事件');
});

test('v5.3.0 機制 2：火龍熔岩裂縫每 1.5 秒灼傷，且 [Q] 瞬移優先避開熔岩格', () => {
    const { map, eng } = makeCombatOnBoss('valakas', { hp: 2000, mhp: 2000, autoPotPct: 0 });
    const lavaTile = findTileOfGround(map, G.LAVA_EDGE);
    assert.ok(lavaTile, '應找到可走熔岩邊緣格');
    // 讓首領遠離避免普攻干擾
    for (const m of eng.state.mobs) { m.u = 13.5; m.v = 13.5; m.aggroRange = 0; m.attackRange = 0; }
    eng.player.u = lavaTile.u;
    eng.player.v = lavaTile.v;
    const hpBefore = eng.player.hp;
    const evs = stepMs(eng, 1600);
    const lavaEvs = evs.filter((e) => e.type === 'terrain_lava_scorch' && e.targetType === 'player');
    assert.equal(lavaEvs.length, 1, '停留熔岩裂縫 1.6 秒應觸發 1 次灼傷');
    assert.equal(lavaEvs[0].dmg, Math.floor(2000 * 0.025), '單次熔岩灼傷應為 2.5% 最大血量');
    assert.equal(hpBefore - eng.player.hp, lavaEvs[0].dmg);

    // [Q] 瞬移在紅圈威脅下應優先避開熔岩邊緣格
    const boss = eng.state.mobs.find((m) => m.role === 'boss');
    eng.player.u = lavaTile.u;
    eng.player.v = lavaTile.v;
    boss.castState = {
        skn: '炎龍吐息',
        fxKey: 'fx_flame_quake',
        colorKind: 'fire',
        dmgMult: 2.5,
        elapsed: 0.4,
        duration: 2.0,
        castU: lavaTile.u,
        castV: lavaTile.v,
        radius: 2.0,
        zones: [{ u: lavaTile.u, v: lavaTile.v, radius: 2.0, fxKey: 'fx_flame_quake', colorKind: 'fire' }]
    };
    const tp = eng.dispatchCommand({ type: 'use_teleport_scroll' });
    assert.equal(tp.ok, true, '[Q] 瞬移應成功');
    const landedGround = map.getGround(Math.floor(eng.player.u), Math.floor(eng.player.v));
    assert.notEqual(landedGround, G.LAVA_EDGE, '[Q] 瞬移落點應優先避開熔岩裂縫格');
});

test('v5.3.0 機制 3：水龍靈泉浸水池可立即消灼燒、每 2 秒回 4 MP，且移速乘 0.88x', () => {
    const { map, eng } = makeCombatOnBoss('fafurion', { hp: 2000, mhp: 2000, mp: 100, mmp: 400, autoPotPct: 0 });
    for (const m of eng.state.mobs) { m.u = 15.0; m.v = 15.0; m.aggroRange = 0; }
    assert.equal(map.getGround(7, 7), G.SHALLOW_WATER);
    eng.player.u = 7.5;
    eng.player.v = 7.5;
    eng.player.burnUntil = eng.state.simTimeSec + 5.0;
    eng.player.mp = 100;
    const evs = stepMs(eng, 2100);
    assert.equal(eng.player.burnUntil, 0, '踏入靈泉池應立即撲滅灼燒');
    const waterEvs = evs.filter((e) => e.type === 'terrain_water_resonance');
    assert.ok(waterEvs.some((e) => e.cleansedBurn), '應發出消灼燒事件');
    assert.ok(waterEvs.some((e) => !e.cleansedBurn && e.amount >= 4), '每 2 秒應發出靈泉 +4 MP 事件');
    assert.ok(eng.player.mp >= 104, `玩家 MP 應至少增加 4：實得 ${eng.player.mp}`);

    const measureWalk = (startU, startV) => {
        const { eng: e2 } = makeCombatOnBoss('fafurion', { speedTilesPerSec: 4.0 });
        for (const m of e2.state.mobs) { m.u = 25.0; m.v = 15.0; m.aggroRange = 0; }
        e2.player.u = startU;
        e2.player.v = startV;
        e2.player.prevU = startU;
        e2.player.prevV = startV;
        e2.dispatchCommand({ type: 'set_move_vec', dx: 1, dy: 0 });
        stepMs(e2, 500);
        return Math.hypot(e2.player.u - startU, e2.player.v - startV);
    };
    const distStone = measureWalk(14.5, 14.5);
    const distWater = measureWalk(6.5, 7.5);
    const speedRatio = distWater / distStone;
    assert.ok(speedRatio >= 0.84 && speedRatio <= 0.92, `靈泉池移速比例應約 0.88x，實得 ${speedRatio.toFixed(3)}`);
});

test('v5.3.0 機制 4：風龍雙側避雷晶碑吸收落雷為全隊充能 [R] 奧義 +12%', () => {
    const { map, eng } = makeCombatOnBoss('lindvior', { hp: 2500, mhp: 2500 });
    const boss = eng.state.mobs.find((m) => m.role === 'boss');
    assert.ok(boss);
    const northRod = map.terrainBeacons.find((b) => b.kind === 'lightning_rod');
    assert.ok(northRod);
    // 玩家位於非安全區長橋遠端（dist > 13.5，純驗避雷晶碑 +12% 而不混入閃避 +14%）
    eng.player.u = 3.5;
    eng.player.v = 18.5;
    eng.state.synergy.energy = 20;
    boss.u = northRod.u + 0.5;
    boss.v = northRod.v + 2.5;
    boss.leashRange = 24;
    boss.castState = {
        skn: '閃電風暴',
        fxKey: 'fx_thunder_storm',
        colorKind: 'lightning',
        dmgMult: 2.6,
        elapsed: 1.95,
        duration: 2.0,
        castU: northRod.u + 0.5,
        castV: northRod.v + 1.0,
        radius: 3.0,
        zones: [{ u: northRod.u + 0.5, v: northRod.v + 1.0, radius: 3.0, fxKey: 'fx_thunder_storm', colorKind: 'lightning' }]
    };
    const evs = stepMs(eng, 100);
    const bEvs = evs.filter((e) => e.type === 'terrain_beacon_charge');
    assert.equal(bEvs.length, 1, '每波落雷應觸發 1 次避雷晶碑吸雷充能');
    assert.equal(bEvs[0].energy, 12);
    assert.equal(eng.state.synergy.energy, 32, '奧義能量應由 20 充至 32 (+12%)');
});

test('v5.3.0 衛生守門：行數門檻、零 Emoji 文案與零禁用詞', () => {
    const hudLines = fs.readFileSync('rpg/rpg-scene-hud.js', 'utf8').split(/\r?\n/).length;
    assert.ok(hudLines <= 2200, `rpg-scene-hud.js 超出行數門檻：${hudLines} > 2200`);
    const FORBIDDEN = ['坯子', '單抽', '裸衝', '概率', '默認', '詞條', '拉滿', '信息', '界面']; // lint-allow-forbidden
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const rel of ['rpg/map-prototype.js', 'rpg/rpg-combat.js', 'rpg/rpg-scene-vfx.js', 'rpg/rpg-scene-renderer.js']) {
        const src = fs.readFileSync(rel, 'utf8');
        for (const w of FORBIDDEN) {
            assert.equal(src.includes(w), false, `${rel} 含禁用詞 ${w}`);
        }
    }
    for (const id of ['antaras', 'fafurion', 'lindvior', 'valakas', 'toi_phantom']) {
        const m = maps.createBossHallArena(id, 20260415);
        assert.equal(emojiRe.test(m.terrainLabel || ''), false, `${id} terrainLabel 不可含 Emoji`);
    }
    const hallSrc = fs.readFileSync('rpg/rpg-scene-hall-modal.js', 'utf8');
    const rushFnMatch = hallSrc.match(/function enterRushStage[\s\S]*?var activeMercCnt/);
    assert.ok(rushFnMatch && !rushFnMatch[0].includes('floorIdx'), 'enterRushStage 不可引用未定義之 floorIdx');
});
