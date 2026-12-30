import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const maps = require('../../rpg/map-prototype.js');
const iso = require('../../rpg/iso-math.js');
const combat = require('../../rpg/rpg-combat.js');
const bossHall = require('../../rpg/rpg-boss-hall.js');
const siegeApi = require('../../rpg/rpg-siege-defense.js');
const sceneData = require('../../rpg/rpg-scene-data.js');
const saveBridgeFactory = require('../../rpg/rpg-save-bridge.js');

function loadAnimManifest() {
    const sb = {};
    runInNewContext(readFileSync(join(ROOT, 'js/anim-manifest.js'), 'utf8') + '\n;__M = ANIM_MANIFEST;', sb);
    return sb.__M;
}

function loadDbItems() {
    const sb = { window: {} };
    sb.globalThis = sb;
    runInNewContext(readFileSync(join(ROOT, 'js/00-data.js'), 'utf8') + '\n;__DB = DB;', sb);
    return sb.__DB.items;
}

test('v5.9.0 肯特守城戰：資產、7 支原廠精靈 0-404、獎勵池 DB.items 與行數／零 Emoji 守門', () => {
    const arenaPath = join(ROOT, 'rpg/arenas/arena_kent_siege.jpg');
    const cardPath = join(ROOT, 'rpg/ui/l1_boss_kent_siege_hd.jpg');
    assert.equal(existsSync(arenaPath), true, '缺少 rpg/arenas/arena_kent_siege.jpg');
    assert.equal(existsSync(cardPath), true, '缺少 rpg/ui/l1_boss_kent_siege_hd.jpg');
    assert.ok(statSync(arenaPath).size > 100000, 'arena_kent_siege.jpg 檔案異常過小');
    assert.ok(statSync(cardPath).size > 15000, 'l1_boss_kent_siege_hd.jpg 檔案異常過小');

    const manifest = loadAnimManifest();
    for (const mobName of siegeApi.PRELOAD_MOBS) {
        const ent = manifest['assets/anim/' + mobName];
        assert.ok(ent, `ANIM_MANIFEST 找不到原廠精靈：${mobName}`);
        const d8 = sceneData.ANIM_8DIR_DEFS[mobName];
        const ds = sceneData.MOB_SINGLE_DIR_DEFS[mobName];
        assert.ok(d8 || ds, `rpg-scene-data.js 未註冊精靈：${mobName}`);
        if (d8) {
            for (let dir = 0; dir < 8; dir++) {
                assert.ok((d8.walk || 0) <= (ent[`d${dir}/walk_`] || 0), `${mobName} d${dir} walk 超出實檔`);
                assert.ok((d8.idle || 0) <= (ent[`d${dir}/idle_`] || 0), `${mobName} d${dir} idle 超出實檔`);
                assert.ok((d8.atk || 0) <= (ent[`d${dir}/attack_`] || 0), `${mobName} d${dir} attack 超出實檔`);
                assert.ok((d8.skill || 0) <= (ent[`d${dir}/skill_`] || 0), `${mobName} d${dir} skill 超出實檔`);
                assert.ok((d8.hurt || 0) <= (ent[`d${dir}/hurt_`] || 0), `${mobName} d${dir} hurt 超出實檔`);
                assert.ok((d8.death || 0) <= (ent[`d${dir}/death_`] || 0), `${mobName} d${dir} death 超出實檔`);
            }
        } else {
            const step = ds.stride || 1;
            const dStep = ds.deathStride || step;
            if (ds.idle > 0) assert.ok((ds.idle - 1) * step < (ent.idle_ || 0), `${mobName} idle 超出實檔`);
            if (ds.atk > 0) assert.ok((ds.atk - 1) * step < (ent.attack_ || 0), `${mobName} attack 超出實檔`);
            if (ds.sk > 0) assert.ok((ds.sk - 1) * step < (ent.skill_ || 0), `${mobName} skill 超出實檔`);
            if (ds.hurt > 0) assert.ok((ds.hurt - 1) * step < (ent.hurt_ || 0), `${mobName} hurt 超出實檔`);
            if (ds.death > 0) assert.ok((ds.death - 1) * dStep < (ent.death_ || 0), `${mobName} death 超出實檔`);
        }
    }

    // 獎勵池全部物品 ID 必須真實存在於 js/00-data.js DB.items
    const dbItems = loadDbItems();
    const allRewardIds = [
        ...siegeApi.SIEGE_REWARD_POOL.guaranteed.map((x) => x.id),
        ...siegeApi.SIEGE_REWARD_POOL.elite.map((x) => x.id),
        ...siegeApi.FOCUS_DROP_IDS
    ];
    for (const id of allRewardIds) {
        assert.ok(dbItems[id], `守城獎勵物品 ${id} 不存在於 DB.items`);
    }

    // 三檔行數上限與零 Emoji 守門
    const siegeSrc = readFileSync(join(ROOT, 'rpg/rpg-siege-defense.js'), 'utf8');
    assert.equal(/\p{Extended_Pictographic}/u.test(siegeSrc), false, 'rpg/rpg-siege-defense.js 不可包含 Emoji');
    assert.ok(readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8').split(/\r?\n/).length <= 1400);
    assert.ok(readFileSync(join(ROOT, 'rpg/rpg-scene-hud.js'), 'utf8').split(/\r?\n/).length <= 2200);
    assert.ok(readFileSync(join(ROOT, 'rpg/rpg-scene-entities.js'), 'utf8').split(/\r?\n/).length <= 1450);
});

test('v5.9.0 肯特守城地圖：雙城門、守護塔高台與我方集結點完全連通且無幾何方塊柱', () => {
    const map = maps.createBossHallArena('kent_siege', 42);
    assert.equal(map.isBossHall, true);
    assert.equal(map.isSiegeDefense, true);
    assert.equal(map.bossId, 'kent_siege');
    assert.equal(map.backdrop.urlKey, 'kent_siege');
    assert.equal(map.coverPillars.length, 0, '肯特守城大底圖不應疊放幾何方塊柱');
    assert.equal(map.monsterSpawns.length, 0, '守城模式應由波次管理器刷怪而非預設單王');

    const tw = siegeApi.TOWER_SPEC;
    const nw = siegeApi.GATE_SPAWNS.nw;
    const ne = siegeApi.GATE_SPAWNS.ne;
    const sp = map.spawnPoint;
    assert.equal(map.isWalkable(Math.floor(tw.u), Math.floor(tw.v)), true);
    assert.equal(map.isWalkable(Math.floor(nw.u), Math.floor(nw.v)), true);
    assert.equal(map.isWalkable(Math.floor(ne.u), Math.floor(ne.v)), true);
    assert.equal(map.isWalkable(Math.floor(sp.u), Math.floor(sp.v)), true);

    assert.equal(iso.findPath(map, sp.u, sp.v, Math.floor(tw.u), Math.floor(tw.v)).found, true, '出生點須可走到守護塔');
    assert.equal(iso.findPath(map, nw.u, nw.v, Math.floor(tw.u), Math.floor(tw.v)).found, true, '西北城門須可走到守護塔');
    assert.equal(iso.findPath(map, ne.u, ne.v, Math.floor(tw.u), Math.floor(tw.v)).found, true, '東北城門須可走到守護塔');
});

test('v5.9.0 可替換勝負引擎：3 波推進、第 3 波敵將死亡不提前結算、全滅勝利與原單王零退化', () => {
    // 1. 驗證原單王模式零退化
    const singleMap = maps.createBossHallArena('blackelder', 11);
    const singleEng = combat.createCombatEngine({
        map: singleMap,
        iso,
        bossHall,
        siegeApi,
        runtime: null,
        bossHallConfig: { bossId: 'blackelder', difficulty: 'practice', formalMode: false },
        seed: 101
    });
    assert.equal(singleEng.getSiegeState(), null, '一般單王場 getSiegeState 應為 null');
    assert.equal(singleEng.state.objective.mode, 'boss_kill');

    // 2. 啟動肯特守城戰
    const siegeMap = maps.createBossHallArena('kent_siege', 77);
    const eng = combat.createCombatEngine({
        map: siegeMap,
        iso,
        bossHall,
        siegeApi,
        runtime: null,
        bossHallConfig: { bossId: 'kent_siege', difficulty: 'authentic', formalMode: true },
        liveSyncMode: true,
        seed: 20260590,
        playerPreset: { name: '亞丁王族', cls: 'royal', lv: 82, mhp: 5000, mmp: 1200, ac: -70, dr: 20, meleeDmg: 65, meleeHit: 85 }
    });
    eng.spawnMobs();
    const st0 = eng.getSiegeState();
    assert.ok(st0);
    assert.equal(st0.waveNumber, 1);
    assert.equal(st0.totalWaves, 3);
    assert.equal(st0.aliveEnemies, 5);
    assert.equal(st0.tower.hp, siegeApi.TOWER_SPEC.authenticHp);

    // 清空第 1 波
    const initEvs = eng.drainEvents();
    assert.ok(initEvs.some((e) => e.type === 'siege_wave_spawned' && e.wave === 1));
    for (const m of eng.state.mobs.slice()) {
        eng.damageMob(m, m.hp + 9999, { hit: true, melee: true });
    }
    const w1Evs = eng.drainEvents();
    assert.ok(w1Evs.some((e) => e.type === 'siege_wave_cleared' && e.clearedWave === 1 && e.nextWave === 2));
    assert.equal(w1Evs.some((e) => e.type === 'boss_hall_cleared'), false, '第 1 波清光不可提前結束整場');

    // 經過 2.6 秒自動刷出第 2 波 6 敵
    for (let i = 0; i < 52; i++) eng.advance(50);
    const w2SpawnEvs = eng.drainEvents();
    assert.ok(w2SpawnEvs.some((e) => e.type === 'siege_wave_spawned' && e.wave === 2 && e.count === 6));
    assert.equal(eng.getSiegeState().waveNumber, 2);

    // 清空第 2 波並等第 3 波刷出
    for (const m of eng.state.mobs.slice()) {
        eng.damageMob(m, m.hp + 9999, { hit: true, melee: true });
    }
    eng.drainEvents();
    for (let i = 0; i < 52; i++) eng.advance(50);
    const w3SpawnEvs = eng.drainEvents();
    assert.ok(w3SpawnEvs.some((e) => e.type === 'siege_wave_spawned' && e.wave === 3 && e.count === 5));
    const slayerBoss = eng.state.mobs.find((m) => m.isSiegeBoss && m.name === '暗殺軍王史雷佛');
    assert.ok(slayerBoss, '第 3 波必須出現敵將【暗殺軍王史雷佛】');

    // 關鍵驗證：先擊殺敵將【暗殺軍王史雷佛】，場上還有其他 4 隻敵軍時絕不提前結算！
    eng.damageMob(slayerBoss, slayerBoss.hp + 99999, { hit: true, melee: true });
    const midW3Evs = eng.drainEvents();
    assert.equal(midW3Evs.some((e) => e.type === 'boss_hall_cleared'), false, '第 3 波仍有殘敵時，擊殺軍王不可提前結束');

    // 清光剩餘敵軍 → 觸發守城勝利結算
    for (const m of eng.state.mobs.slice()) {
        if (m.state !== combat.MOB_STATES.DEAD) eng.damageMob(m, m.hp + 99999, { hit: true, melee: true });
    }
    const winEvs = eng.drainEvents();
    const clearEv = winEvs.find((e) => e.type === 'boss_hall_cleared');
    assert.ok(clearEv, '3 波全滅後必須觸發 boss_hall_cleared');
    assert.equal(clearEv.report.isSiegeDefense, true);
    assert.equal(clearEv.report.siegeSummary.won, true);
    assert.equal(clearEv.report.siegeSummary.castleLost, false);
    assert.equal(clearEv.report.siegeSummary.kills, siegeApi.getTotalEnemyCount());
    assert.ok(clearEv.report.siegePayout && clearEv.report.siegePayout.gold > 0 && clearEv.report.siegePayout.drops.length >= 2);
});

test('v5.9.0 肯特守城戰：敵軍推進攻塔、騎士嘲諷轉火與塔毀敗退絕不丟城', () => {
    const siegeMap = maps.createBossHallArena('kent_siege', 99);
    const eng = combat.createCombatEngine({
        map: siegeMap,
        iso,
        bossHall,
        siegeApi,
        runtime: null,
        bossHallConfig: { bossId: 'kent_siege', difficulty: 'practice', formalMode: false },
        seed: 9981,
        playerPreset: { name: '指揮官', cls: 'royal', lv: 60, mhp: 2500, mmp: 500 }
    });
    eng.spawnMobs();
    // 先讓主角待在遠端安全區且暫不派同伴，確認無人攔截時敵軍會主動抵達並攻擊守護塔
    eng.dispatchCommand({ type: 'cancel' });
    eng.player.u = 25;
    eng.player.v = 24;
    eng.drainEvents();

    // 推進 15 秒：敵軍應主動抵達守護塔並造成傷害
    let towerHitCount = 0;
    for (let i = 0; i < 300; i++) {
        eng.advance(50);
        for (const ev of eng.drainEvents()) {
            if (ev.type === 'siege_tower_hit') towerHitCount++;
        }
    }
    assert.ok(towerHitCount > 0, '敵軍應主動朝守護塔推進並攻擊守護塔');
    assert.ok(eng.getSiegeState().tower.hp < eng.getSiegeState().tower.maxHp);

    // 主角與騎士靠近守護塔，騎士開啟嘲諷後敵軍應轉火鎖定騎士
    eng.player.u = 17.5;
    eng.player.v = 17.5;
    eng.setCompanions([
        { uid: 'merc_knight', kind: 'merc', cls: 'knight', name: '血盟騎士', lv: 60, mhp: 3200, hp: 3200, ac: -55, dr: 14, meleeDmg: 30, meleeHit: 50, u: 16.0, v: 16.0 }
    ]);
    const knight = eng.state.companions[0];
    knight.u = 16.0;
    knight.v = 16.0;
    knight.tauntUntil = eng.state.simTimeSec + 6.0;
    for (let i = 0; i < 20; i++) eng.advance(50);
    const aggroedKnight = eng.state.mobs.some((m) => m.state !== combat.MOB_STATES.DEAD && m.lastTargetType === 'companion');
    assert.equal(aggroedKnight, true, '騎士嘲諷後敵軍必須轉火迎戰騎士保護守護塔');

    // 直接將守護塔耐久打歸零 → 觸發 siege_tower_destroyed 與 boss_hall_failed（絕不丟城）
    eng.drainEvents();
    eng.damageSiegeTower(999999, eng.state.mobs[0]);
    const failEvs = eng.drainEvents();
    assert.ok(failEvs.some((e) => e.type === 'siege_tower_destroyed'));
    const failEv = failEvs.find((e) => e.type === 'boss_hall_failed');
    assert.ok(failEv, '守護塔歸零必須觸發 boss_hall_failed');
    assert.equal(failEv.report.siegeSummary.failReason, 'tower_destroyed');
    assert.equal(failEv.report.siegeSummary.castleLost, false, '守城敗退絕不可丟城');
});

test('v5.9.0 肯特守城帳本與原子領獎：純唯讀 peek、30 分鐘冷卻、去重與失敗回滾不改城主', async () => {
    const mem = new Map();
    const storage = {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => mem.set(k, String(v))
    };
    const ledger = siegeApi.createSiegeLedger({ storage, scopeKey: 'slot_4_royal' });
    assert.equal(mem.size, 0);
    const peek0 = ledger.peekState();
    assert.equal(peek0.totalWins, 0);
    assert.equal(mem.size, 0, 'peekState 必須純唯讀不寫入 storage');

    const now0 = 1_700_000_000_000;
    const mk = ledger.markFormalEntry(now0);
    assert.equal(mk.ok, true);
    assert.equal(ledger.getCooldownLeftSec(now0 + 600_000), 1200);
    assert.equal(ledger.getCooldownLeftSec(now0 + 1_800_000), 0);

    const rec = ledger.recordDefenseResult({ won: true, formalMode: true, towerHpPct: 86, elapsedSec: 42.3 }, now0 + 50_000);
    assert.equal(rec.ok, true);
    assert.equal(rec.state.formalWins, 1);
    assert.equal(rec.state.bestTowerPct, 86);

    // 驗證 saveBridge.commitSiegePayout 原子領獎＋重複去重＋失敗回滾（絕不改動 castle 欄位）
    const fakePlayer = { cls: 'royal', lv: 82, gold: 1000, exp: 0, inv: [], castle: 'kent', dead: false };
    let allowSave = true;
    const origPlayer = globalThis.player;
    const origDB = globalThis.DB;
    const origGain = globalThis.gainItem;
    const origSave = globalThis.saveGame;
    const origUpdateUI = globalThis.updateUI;
    try {
        globalThis.player = fakePlayer;
        globalThis.DB = { items: { scroll_weapon: { n: '對武器施法的卷軸' }, scroll_armor_b: { n: '祝福的 對盔甲施法的卷軸' } } };
        globalThis.gainItem = (id, cnt, _s, bl) => {
            fakePlayer.inv.push({ id, cnt, bl });
            return { id, cnt };
        };
        globalThis.saveGame = () => allowSave;
        globalThis.updateUI = () => {};
        const bridge = saveBridgeFactory.createSaveBridge({
            runtime: {
                getStatus: () => ({ isWriter: true, epoch: 1, epochCurrent: true, mode: 'RPG' }),
                isEpochCurrent: () => true,
                claimEventOnce: () => true,
                hasClaimedEvent: () => false
            },
            snapshots: { createSnapshot: async () => ({ ok: true, id: 1 }) }
        });
        assert.equal((await bridge.enableLiveSync()).ok, true);

        // 1. 存檔失敗時完整回滾
        allowSave = false;
        const rFail = bridge.commitSiegePayout('run_fail_1', { gold: 50000, exp: 20000, drops: [{ id: 'scroll_weapon', count: 1 }] });
        assert.equal(rFail.ok, false);
        assert.equal(fakePlayer.gold, 1000, '寫入失敗必須回滾金幣');
        assert.equal(fakePlayer.inv.length, 0, '寫入失敗必須回滾掉落');
        assert.equal(fakePlayer.castle, 'kent', '絕不可動到城主狀態');

        // 2. 存檔成功後入帳且同 runId 去重
        allowSave = true;
        const rOk = bridge.commitSiegePayout('run_ok_1', { gold: 50000, exp: 20000, drops: [{ id: 'scroll_weapon', count: 1 }, { id: 'scroll_armor_b', count: 1, blessed: true }] });
        assert.equal(rOk.ok, true);
        assert.equal(fakePlayer.gold, 51000);
        assert.equal(fakePlayer.inv.length, 2);
        assert.equal(fakePlayer.castle, 'kent');

        const rDup = bridge.commitSiegePayout('run_ok_1', { gold: 50000, exp: 20000, drops: [{ id: 'scroll_weapon', count: 1 }] });
        assert.equal(rDup.ok, false);
        assert.equal(rDup.reason, 'duplicate_run_id');
        assert.equal(fakePlayer.gold, 51000);
    } finally {
        globalThis.player = origPlayer;
        globalThis.DB = origDB;
        globalThis.gainItem = origGain;
        globalThis.saveGame = origSave;
        globalThis.updateUI = origUpdateUI;
    }
});

test('v5.9.1 Opus 紅隊回歸：演練與正式戰績分記、祝福卷不重複前綴、回城不可重置守城敵軍', () => {
    // 1. P2-8：祝福卷軸品名不含重複「祝福的 」前綴
    for (const item of siegeApi.SIEGE_REWARD_POOL.elite) {
        if (item.blessed) {
            assert.equal(item.name.startsWith('祝福的'), false, `blessed 獎勵 ${item.id} 不應重複帶「祝福的」前綴`);
        }
    }

    // 2. P2-7：演練與正式戰績各自獨立記錄
    const mem = new Map();
    const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
    const ledger = siegeApi.createSiegeLedger({ storage, scopeKey: 'slot_split' });
    ledger.recordDefenseResult({ won: true, formalMode: false, towerHpPct: 99, elapsedSec: 30.2 }, 1000);
    ledger.recordDefenseResult({ won: true, formalMode: true, towerHpPct: 72, elapsedSec: 58.4 }, 2000);
    const st = ledger.peekState();
    assert.equal(st.practiceWins, 1);
    assert.equal(st.practiceBestTowerPct, 99);
    assert.equal(st.practiceBestSec, 30.2);
    assert.equal(st.formalWins, 1);
    assert.equal(st.formalBestTowerPct, 72);
    assert.equal(st.formalBestSec, 58.4);

    // 3. P2-9：守城戰使用回城卷軸絕不將敵軍重置回城門（不可進 LEASH 拖延評級）
    const siegeMap = maps.createBossHallArena('kent_siege', 55);
    const eng = combat.createCombatEngine({
        map: siegeMap,
        iso,
        bossHall,
        siegeApi,
        runtime: null,
        bossHallConfig: { bossId: 'kent_siege', difficulty: 'practice', formalMode: false },
        seed: 5511
    });
    eng.spawnMobs();
    for (let i = 0; i < 60; i++) eng.advance(50);
    eng.dispatchCommand({ type: 'recall' });
    const leashed = eng.state.mobs.filter((m) => m.state === combat.MOB_STATES.LEASH);
    assert.equal(leashed.length, 0, '回城卷軸絕不可把守城敵軍送回城門補滿血');
});
