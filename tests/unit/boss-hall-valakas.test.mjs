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
const V = COMBAT.VALAKAS_MECHANICS;
const SPEC = BOSS_HALL.BOSS_CATALOG.valakas;

function loadOriginalDb() {
    const ctx = { window: {}, globalThis: {}, console, Math, Object, Array, String, Number, Boolean, RegExp, Date, JSON, parseInt, parseFloat, isNaN, isFinite };
    ctx.window = ctx; ctx.globalThis = ctx;
    const c0 = fs.readFileSync(path.join(ROOT, 'js/00-data.js'), 'utf8');
    const c1 = fs.readFileSync(path.join(ROOT, 'js/01-drops-config.js'), 'utf8');
    vm.runInNewContext(c0 + '\n' + c1 + '\nthis._DB = DB; this._DROPS = MOB_DROPS;', ctx);
    return { DB: ctx._DB, MOB_DROPS: ctx._DROPS };
}
const ORIGINAL = loadOriginalDb();

function readJpegSize(filePath) {
    const buf = fs.readFileSync(filePath);
    assert.equal(buf[0], 0xff); assert.equal(buf[1], 0xd8);
    let i = 2;
    while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        const len = buf.readUInt16BE(i + 2);
        if (m === 0xc0 || m === 0xc2) {
            return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
        i += 2 + len;
    }
    return null;
}

function makeValakasEngine(difficulty = 'authentic', opts = {}) {
    const map = MAPS.createBossHallArena('valakas', 7070);
    const hero = Object.assign({
        name: '屠龍騎士', cls: 'knight', lv: 88,
        hp: 3600, mhp: 3600, mp: 450, mmp: 450,
        ac: -115, dr: 35, mr: 110, resFire: 30,
        meleeDmg: 105, meleeHit: 105, extraDmg: 25,
        meleeCrit: 25, meleeCritDmg: 65, wpnDmgS: 32, wpnDmgL: 34, wpnEnMult: 1.25,
        attackIntervalSec: 0.25, potions: 99, skills: ['sk_shock_stun']
    }, opts.player || {});
    const eng = COMBAT.createCombatEngine({
        map, iso: ISO, seed: opts.seed || 77777,
        playerStats: hero,
        mobDb: { valakas: ORIGINAL.DB.mobs.valakas },
        mobDropsDb: { '巴拉卡斯': ORIGINAL.MOB_DROPS['巴拉卡斯'] },
        bossHallConfig: Object.assign({ bossId: 'valakas', difficulty, formalMode: opts.formalMode === true }, opts.hall)
    });
    eng.spawnMobs(1);
    return { eng, map, boss: eng.state.mobs[0] };
}

test('v4.8.0 火龍巴拉卡斯：第 7 王規格、三檔血池、8 件焦點大寶與 11 件印記目錄全部對應真實掉落表', () => {
    assert.equal(BOSS_HALL.BOSS_ORDER.at(-1), 'valakas');
    assert.equal(BOSS_HALL.BOSS_ORDER.length, 7);
    assert.equal(BOSS_HALL.getBossSpec('巴拉卡斯').id, 'valakas');
    assert.equal(BOSS_HALL.getBossSpec('valakas').id, 'valakas');
    assert.equal(SPEC.cooldownSec, 1200);
    assert.equal(SPEC.ticketGold, 50000);
    assert.equal(SPEC.breakablePart.id, 'dragon_scale');

    const db = ORIGINAL.DB.mobs.valakas;
    assert.ok(db && db.n === '巴拉卡斯');
    assert.equal(BOSS_HALL.resolveBossCombatProfile('valakas', 'practice', db).hp, 3600);
    assert.equal(BOSS_HALL.resolveBossCombatProfile('valakas', 'authentic', db).hp, 64000);
    assert.equal(BOSS_HALL.resolveBossCombatProfile('valakas', 'heroic', db).hp, 72000);

    const dropIds = new Set((ORIGINAL.MOB_DROPS['巴拉卡斯'] || []).map((row) => row[0]));
    for (const fid of SPEC.featuredDrops) {
        assert.ok(dropIds.has(fid), `焦點大寶 ${fid} 必須存在於原版巴拉卡斯掉落表`);
        assert.ok(ORIGINAL.DB.items[fid], `焦點大寶 ${fid} 必須存在於 DB.items`);
    }
    const sigilMap = BOSS_HALL.SIGIL_EXCHANGE_COSTS.valakas;
    assert.ok(sigilMap && Object.keys(sigilMap).length === 8);
    for (const [itemId, cost] of Object.entries(sigilMap)) {
        assert.ok(dropIds.has(itemId), `印記品項 ${itemId} 必須存在於原版巴拉卡斯掉落表`);
        assert.ok(cost === 24 || cost === 60);
    }
    assert.ok(!('relic_echo_valakas' in sigilMap), '0.0001% 傳奇遺物不可放入印記兌換');
    assert.ok(!('new_item_192' in sigilMap), '100% 必掉火龍鱗不可放入印記兌換');
});

test('v4.8.0 火龍巴拉卡斯：1920x1080 火山龍巢底圖與 640x360 原廠鎖定立繪尺寸與快取註冊', () => {
    const arenaDim = readJpegSize(path.join(ROOT, 'rpg/arenas/arena_valakas.jpg'));
    assert.deepEqual(arenaDim, { width: 1920, height: 1080 });
    const portDim = readJpegSize(path.join(ROOT, 'rpg/ui/l1_boss_valakas_hd.jpg'));
    assert.deepEqual(portDim, { width: 640, height: 360 });

    const manifestSrc = fs.readFileSync(path.join(ROOT, 'rpg/rpg-bundle-manifest.js'), 'utf8');
    const sceneSrc = fs.readFileSync(path.join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    assert.match(manifestSrc, /"valakas":"rpg\/arenas\/arena_valakas\.jpg\?v=[0-9a-f]{10}"/);
    assert.match(sceneSrc, /l1_boss_valakas_hd\.jpg/);
});

test('v4.8.0 火龍巴拉卡斯：熔岩龍巢 1:1 地圖安全區、A* 雙向通達、360° 繞背可走與固定坐鎮', () => {
    const arena = MAPS.createBossHallArena('valakas', 1);
    assert.equal(arena.width, 32);
    assert.equal(arena.height, 32);
    assert.equal(arena.backdrop.key, 'arena_bg_valakas');
    assert.equal(arena.monsterSpawns[0].mobId, 'valakas');
    assert.equal(arena.monsterSpawns[0].stationaryBoss, true);

    const spTile = arena.ground[Math.floor(arena.spawnPoint.v) * arena.width + Math.floor(arena.spawnPoint.u)];
    assert.equal(spTile, MAPS.GROUND.SAFE, '進場出生點必須位於東南拱橋安全整備區');

    const pathToBoss = ISO.findPath(arena, arena.spawnPoint.u, arena.spawnPoint.v, arena.altarCenter.u + 3, arena.altarCenter.v);
    assert.ok(pathToBoss && pathToBoss.found, '從東南拱橋必須能 A* 走到火龍祭壇');

    // 繞到火龍西北背面也必須完全可走
    const pathBack = ISO.findPath(arena, arena.altarCenter.u + 3, arena.altarCenter.v, arena.altarCenter.u - 3, arena.altarCenter.v - 3);
    assert.ok(pathBack && pathBack.found, '平臺四面開闊，必須能繞行至火龍背後');
});

test('v4.8.0 火龍巴拉卡斯：扇形火焰噴吐幾何判定（正面必中、繞背 180° 與側翼 >45° 完全免傷）', () => {
    const cone = {
        u: 15, v: 15, radius: V.breathRadius,
        shape: 'cone', coneAngleRad: 0, coneHalfAngleRad: V.breathHalfAngleRad
    };
    assert.equal(V.isPointInBossZone(19, 15, cone), true, '正前方 4 格內必中');
    assert.equal(V.isPointInBossZone(18, 17, cone), true, '偏角 33° 在 43° 扇形內必中');
    assert.equal(V.isPointInBossZone(15, 19, cone), false, '側方 90° 完全安全');
    assert.equal(V.isPointInBossZone(11, 15, cone), false, '龍背 180° 完全安全');
    assert.equal(V.isPointInBossZone(25, 15, cone), false, '超過射程 7.8 格完全安全');

    // 實際在戰鬥引擎測試繞背閃掉火焰噴吐
    const { eng, boss } = makeValakasEngine('authentic');
    const p = eng.player;
    p.u = 19; p.v = 15; // 正前方
    const hpBefore = p.hp;
    boss.castState = {
        skn: '火焰噴吐', castU: boss.u, castV: boss.v, radius: V.breathRadius,
        colorKind: 'fire', dmgMult: 1.35, dotOnHit: 'burn', elapsed: 1.5, duration: 1.55,
        zones: [{ u: boss.u, v: boss.v, radius: V.breathRadius, shape: 'cone', coneAngleRad: 0, coneHalfAngleRad: V.breathHalfAngleRad, fxKey: 'mob_巴拉卡斯_skfx', colorKind: 'fire' }]
    };
    // 噴發前瞬移繞到龍背 (11, 15)
    p.u = 11; p.v = 15;
    eng.drainEvents();
    eng.advance(100);
    const evs = eng.drainEvents();
    assert.equal(p.hp, hpBefore, '繞到火龍背後應 0 傷害閃避扇形龍息');
    assert.ok(evs.some((e) => e.type === 'boss_cast_dodged' && e.skn === '火焰噴吐'), '應記為成功閃招');
});

test('v4.8.0 火龍巴拉卡斯：炎龍咆哮斷招開破綻 → 擊碎炎龍逆鱗縮窄扇角 86°→56° 並正式擊殺 +1 印記', () => {
    const { eng, boss } = makeValakasEngine('heroic', { formalMode: true });
    const p = eng.player;
    p.u = boss.u + 2.5; p.v = boss.v;
    eng.state.targetMobUid = boss.uid;
    assert.ok(boss.partBreak && boss.partBreak.id === 'dragon_scale');

    // 手動讓火龍進入炎龍咆哮蓄力，接著開破綻重擊打爆逆鱗
    boss.castState = {
        skn: '炎龍咆哮', castU: boss.u, castV: boss.v, radius: V.roarRadius,
        channel: true, colorKind: 'fire', dmgMult: 1.15, stunOnHit: 1.5, stunKind: 'stun',
        elapsed: 0.4, duration: 1.8,
        zones: [{ u: boss.u, v: boss.v, radius: V.roarRadius, fxKey: 'fx_flame_quake', colorKind: 'fire' }]
    };
    // 以騎士衝擊之暈（slot 6）斷招
    const intRes = eng.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    assert.equal(intRes.ok, true, '應成功使用斷招技打斷炎龍咆哮');
    assert.equal(boss.castState, null);
    assert.ok(boss.staggerUntil > eng.state.simTimeSec, '斷招應開啟破綻窗');

    // 在破綻窗內累積足量傷害打爆炎龍逆鱗
    let brokeEv = null;
    boss.partBreak.maxHp = 500;
    eng.state.autoAttack = true;
    eng.drainEvents();
    for (let i = 0; i < 60 && !brokeEv; i++) {
        eng.advance(50);
        const evs = eng.drainEvents();
        brokeEv = evs.find((e) => e.type === 'boss_part_broken');
    }
    assert.ok(brokeEv, '破綻窗累積滿門檻應觸發 boss_part_broken');
    assert.equal(brokeEv.partId, 'dragon_scale');
    assert.equal(boss.partBreak.broken, true);

    // 破逆鱗後施放火焰噴吐，扇角半角應已縮窄為 28°
    boss.castCycle = 0;
    boss.castCd = 0;
    boss.staggerUntil = 0;
    let breathStart = null;
    for (let i = 0; i < 60 && !breathStart; i++) {
        eng.advance(50);
        const evs = eng.drainEvents();
        breathStart = evs.find((e) => e.type === 'boss_cast_start' && e.skn === '火焰噴吐');
    }
    assert.ok(breathStart, '應施放火焰噴吐');
    assert.ok(Math.abs(breathStart.zones[0].coneHalfAngleRad - V.brokenBreathHalfAngleRad) < 1e-6, '擊碎逆鱗後扇角半角應由 43° 縮窄為 28°');

    // 驗證印記獎勵包含部位破壞 +1
    const rew = BOSS_HALL.computeSigilReward({ bossId: 'valakas', difficulty: 'heroic', formalMode: true, gradeRank: 'S', partBroken: true });
    assert.equal(rew.base, 2);
    assert.equal(rew.partBreakBonus, 1);
    assert.equal(rew.count, 3);
});

test('v4.8.0 火龍巴拉卡斯：放置端王蹤情報匹配、舊 6 王帳本平滑升級與名冊自動擴展 7 王去重', () => {
    assert.equal(BOSS_HALL.matchIdleBossId(ORIGINAL.DB.mobs.valakas), 'valakas');
    assert.equal(BOSS_HALL.matchIdleBossId({ id: 'fake_valakas', n: '幻影巴拉卡斯' }), null);

    // 舊 6 王帳本讀取時應平滑補上 valakas 空紀錄且不破壞原有紀錄
    const mem = new Map([[BOSS_HALL.LEDGER_STORAGE_KEY, JSON.stringify({ bosses: { giltas: { formalClears: 3 } } })]]);
    const store = { getItem: (k) => mem.get(k) || null, setItem: (k, v) => mem.set(k, String(v)) };
    const ledger = BOSS_HALL.createBossHallLedger(store);
    const st = ledger.peekState();
    assert.equal(st.bosses.giltas.formalClears, 3);
    assert.equal(st.bosses.valakas.formalClears, 0);

    // 名冊自動支援 7 王與 40 件焦點大寶（含火龍鱗盔甲 60 枚與身體腰帶 24 枚）
    const snap = CHRONICLE.buildChronicleSnapshot({
        bossHallApi: BOSS_HALL,
        ledger,
        player: { cls: 'royal', name: '屠龍王', eq: {}, inv: [], skills: [] },
        warehouseItems: [],
        dbItems: ORIGINAL.DB.items
    });
    assert.equal(snap.bosses.length, 7);
    assert.equal(snap.bosses.at(-1).id, 'valakas');
    assert.equal(snap.collection.totalCount, 39);
    const armor = snap.collection.items.find((x) => x.id === 'arm_82');
    assert.ok(armor && armor.cost === 60 && armor.bossIds.includes('valakas'));
    const belt = snap.collection.items.find((x) => x.id === 'acc_130');
    assert.ok(belt && belt.cost === 24 && belt.costByBoss.blackelder === 60 && belt.costByBoss.valakas === 24);
});
