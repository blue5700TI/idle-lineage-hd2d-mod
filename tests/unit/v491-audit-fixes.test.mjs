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
const AUDIO = require(path.join(ROOT, 'audio/audio-engine.js'));
const SAVE_BRIDGE = require(path.join(ROOT, 'rpg/rpg-save-bridge.js'));
const SANDBOX = require(path.join(ROOT, 'mod/mod-sandbox-rules.js'));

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

function makeBossEngine(bossId, { difficulty = 'authentic', playerStats = {}, companions = [] } = {}) {
    const map = MAPS.createBossHallArena(bossId, 42);
    const dbMob = ORIGINAL.DB.mobs[BOSS_HALL.BOSS_CATALOG[bossId].mobId];
    const prof = BOSS_HALL.resolveBossCombatProfile(bossId, difficulty, dbMob);
    const hero = BOSS_HALL.buildSandboxHeroPreset('lv75');
    const eng = COMBAT.createCombatEngine({
        map,
        iso: ISO,
        seed: 20260491,
        mobDb: ORIGINAL.DB.mobs,
        itemDb: ORIGINAL.DB.items,
        mobDrops: ORIGINAL.MOB_DROPS,
        bossHallApi: BOSS_HALL,
        playerStats: Object.assign({}, hero, {
            mhp: 4500,
            mmp: 1200,
            dr: 25,
            mr: 60
        }, playerStats)
    });
    eng.setMap(map, null, {
        bossId,
        difficulty,
        formalMode: false
    });
    if (companions.length) eng.setCompanions(companions);
    const boss = eng.state.mobs.find((m) => m.role === 'boss');
    assert.ok(boss, `${bossId} 應生成首領`);
    return { eng, map, boss };
}

test('v4.9.1 P0-1 & P1-4: 10 王 BOSS_CATALOG SSOT 完整且全部 BGM 對應真實存在音檔、未知 ID 絕不拼出 404', () => {
    const prevHall = globalThis.MOD_BOSS_HALL;
    globalThis.MOD_BOSS_HALL = BOSS_HALL;
    try {
        assert.equal(BOSS_HALL.BOSS_ORDER.length, 10);
        for (const bid of BOSS_HALL.BOSS_ORDER) {
            const spec = BOSS_HALL.BOSS_CATALOG[bid];
            assert.ok(spec, `缺少 BOSS_CATALOG.${bid}`);
            assert.equal(typeof spec.arenaTitle, 'string', `${bid} 必須具備 arenaTitle`);
            assert.ok(spec.arenaTitle.length > 0, `${bid} arenaTitle 不可為空`);
            assert.equal(typeof spec.bgmTrack, 'string', `${bid} 必須具備 bgmTrack`);
            assert.equal(typeof spec.accentColor, 'string', `${bid} 必須具備 accentColor`);
            assert.equal(typeof spec.auraColor, 'number', `${bid} 必須具備 auraColor`);
            assert.ok(Number(spec.castBaseDmg) > 0, `${bid} 必須具備正數 castBaseDmg`);
            assert.ok(Array.isArray(spec.preloadMobs) && spec.preloadMobs.length > 0, `${bid} 必須具備 preloadMobs`);

            const track = AUDIO.resolveTrackForBoss(bid);
            assert.equal(track, spec.bgmTrack, `${bid} 解析音軌須對齊 BOSS_CATALOG.bgmTrack`);
            assert.equal(
                fs.existsSync(path.join(ROOT, 'assets/bgm', `${track}.mp3`)),
                true,
                `${bid} 的 BGM 檔案 assets/bgm/${track}.mp3 必須實體存在`
            );
        }

        // 未知首領 ID 必須安全退回 'boss'，嚴禁直接原樣回傳導致 404
        assert.equal(AUDIO.resolveTrackForBoss('unknown_future_boss_xyz'), 'boss');
        assert.equal(AUDIO.resolveTrackForBoss('town_talking'), 'town_talking');
    } finally {
        if (prevHall === undefined) delete globalThis.MOD_BOSS_HALL;
        else globalThis.MOD_BOSS_HALL = prevHall;
    }
});

test('v4.9.1 P1-1 & P1-2: 水龍治療水珠零移動、脫戰全清除並重置 summonedAdds、BOSS 專攻傭兵與自動戰鬥優先轉火', () => {
    const { eng, boss } = makeBossEngine('fafurion', {
        difficulty: 'authentic',
        companions: [
            { uid: 'c_merc1', name: '主力騎士', cls: 'knight', lv: 80, mhp: 3000, hp: 3000, ac: -70, dr: 20, meleeDmg: 75, attackKind: 'melee' }
        ]
    });
    // 設定 BOSS 討伐專攻，驗證原本只打 Boss 的傭兵仍會優先轉火水珠
    eng.state.tacticProfile.active = true;
    eng.state.tacticProfile.targetPriority = 'boss';
    eng.setTacticMode('assist');
    eng.player.u = boss.u + 2.2;
    eng.player.v = boss.v;
    eng.state.companions[0].u = boss.u + 2.0;
    eng.state.companions[0].v = boss.v + 0.5;
    eng.dispatchCommand({ type: 'use_hotbar', skillId: 'act_auto' });

    // 打到半血以下並推進，觸發水龍召喚治療水珠
    boss.hp = Math.floor(boss.maxHp * 0.45);
    boss.castCd = 0;
    eng.advance(200);
    const orbs = eng.state.mobs.filter((m) => m.isHealOrb);
    assert.ok(orbs.length >= 1, '水龍半血應召喚治療水珠');
    for (const orb of orbs) {
        assert.equal(orb.moveSpeed, 0, '水珠 moveSpeed 必須為 0，不可漂移');
    }

    // 推進數 tick：自動戰鬥與 BOSS 專攻傭兵皆應立刻轉火水珠
    eng.advance(400);
    const playerTarget = eng.state.mobs.find((m) => m.uid === eng.state.targetMobUid);
    assert.ok(playerTarget && playerTarget.isHealOrb, '自動戰鬥出現水珠時必須優先轉火水珠');
    const mercTarget = eng.state.mobs.find((m) => m.uid === eng.state.companions[0].targetMobUid);
    assert.ok(mercTarget && mercTarget.isHealOrb, 'BOSS 討伐專攻傭兵在場上有水珠時必須優先轉火水珠');

    // 使用回捲脫戰：水珠全數清除、水龍 summonedAdds 重置為 false
    eng.dispatchCommand({ type: 'recall' });
    assert.equal(eng.state.mobs.filter((m) => m.isHealOrb).length, 0, '回村脫戰後場上不可殘留治療水珠');
    assert.equal(boss.summonedAdds, false, '脫戰後水龍 summonedAdds 必須重置，下輪可重新觸發');
});

test('v4.9.1 P1-3: 地龍 earth 與水龍 water 大招正確套用 resEarth / resWater 屬性抗性減傷', () => {
    function measureFirstCastDamage(bossId, extraStats, forceCycle) {
        const { eng, boss } = makeBossEngine(bossId, {
            difficulty: 'authentic',
            playerStats: Object.assign({ mr: 0, dr: 0, mhp: 9000, hp: 9000 }, extraStats)
        });
        // 地龍首招為甜甜圈環（3.0..8.4 格），站 4.5 格必中；水龍首招為正面扇形，站 3.0 格必中
        eng.player.u = boss.u + (bossId === 'antaras' ? 4.5 : 3.0);
        eng.player.v = boss.v;
        boss.attackCd = 99;
        boss.castCd = 0;
        boss.castCycle = forceCycle;
        let castDmg = 0;
        for (let i = 0; i < 60; i++) {
            eng.advance(100);
            const evs = eng.drainEvents();
            const hit = evs.find((e) => e.type === 'boss_cast_hit');
            if (hit) {
                castDmg = Number(hit.dmg) || 0;
                break;
            }
        }
        return castDmg;
    }

    const earthDmg0 = measureFirstCastDamage('antaras', { resEarth: 0 }, 0);
    const earthDmgHigh = measureFirstCastDamage('antaras', { resEarth: 80 }, 0);
    assert.ok(earthDmg0 > 100, `地龍 0 抗應造成顯著傷害（實得 ${earthDmg0}）`);
    assert.ok(earthDmgHigh < earthDmg0 * 0.65, `高地抗（80%）應顯著降低地龍大招傷害（${earthDmg0} → ${earthDmgHigh}）`);

    const waterDmg0 = measureFirstCastDamage('fafurion', { resWater: 0 }, 0);
    const waterDmgHigh = measureFirstCastDamage('fafurion', { resWater: 80 }, 0);
    assert.ok(waterDmg0 > 100, `水龍 0 抗應造成顯著傷害（實得 ${waterDmg0}）`);
    assert.ok(waterDmgHigh < waterDmg0 * 0.65, `高水抗（80%）應顯著降低水龍大招傷害（${waterDmg0} → ${waterDmgHigh}）`);
});

test('v4.9.1 P1-5: 唯讀分頁不可透過 enterSandboxInBrowser / exitSandboxInBrowser 改寫沙盒狀態', async () => {
    const prevRt = globalThis.MOD_RUNTIME;
    const prevLs = globalThis.localStorage;
    let writes = 0;
    globalThis.localStorage = {
        getItem: () => null,
        setItem: () => { writes++; },
        removeItem: () => { writes++; }
    };
    globalThis.MOD_RUNTIME = {
        canWriteNow: () => ({ ok: false, reason: 'read_only_tab' })
    };
    try {
        const resIn = await SANDBOX.enterSandboxInBrowser();
        assert.equal(resIn.ok, false);
        assert.equal(resIn.reason, 'read_only_tab');
        const resOut = SANDBOX.exitSandboxInBrowser();
        assert.equal(resOut.ok, false);
        assert.equal(resOut.reason, 'read_only_tab');
        assert.equal(writes, 0, '唯讀分頁拒寫時不可寫入 localStorage');
    } finally {
        if (prevRt === undefined) delete globalThis.MOD_RUNTIME;
        else globalThis.MOD_RUNTIME = prevRt;
        if (prevLs === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prevLs;
    }
});

test('v4.9.1 P1-6 & P2: 頭目擊殺落盤失敗不提早鎖死 runtime.claimEventOnce，修復後可重試成功且沙盒擋住 flushToDisk', async () => {
    const claimed = new Set();
    let allowSave = false;
    let sandboxActive = false;
    const lp = {
        cls: 'royal',
        name: '亞丁王',
        lv: 80,
        exp: 1000,
        gold: 50000,
        hp: 3000,
        mhp: 3000,
        mp: 800,
        mmp: 800,
        inv: [],
        dead: false
    };
    const rt = {
        canWriteNow: () => ({ ok: true }),
        getStatus: () => ({ isWriter: true, epochCurrent: true, mode: 'RPG' }),
        isEpochCurrent: () => true,
        claimEventOnce: (id) => {
            if (claimed.has(id)) return false;
            claimed.add(id);
            return true;
        }
    };
    const bridge = SAVE_BRIDGE.createSaveBridge({
        runtime: rt,
        sandboxRules: { isActive: () => sandboxActive },
        getLivePlayer: () => lp,
        saveGame: () => allowSave,
        stampOffline: () => {},
        updateUI: () => {},
        gainItem: () => true
    });

    const en = await bridge.enableLiveSync({ skipSnapshot: true });
    assert.equal(en.ok, true);

    // 1. 第一次頭目擊殺遭遇存檔失敗 → 完整還原、且不可提早鎖死 runtime.claimEventOnce
    const ev = { killEventId: 'kill_antaras_001', boss: true, mobId: 'antaras', mobName: '安塔瑞斯', exp: 9200, gold: 20000, drops: [] };
    const r1 = bridge.commitKillEvent(ev);
    assert.equal(r1.ok, false);
    assert.equal(r1.reason, 'save_failed');
    assert.equal(lp.gold, 50000, '落盤失敗金幣必須完整還原');
    assert.equal(claimed.has('bridge:kill_antaras_001'), false, '落盤失敗不可提前寫入不可撤銷的 claimEventOnce');

    // 2. 存檔恢復後重送同一筆 killEventId → 必須能成功寫入並登記去重
    allowSave = true;
    const r2 = bridge.commitKillEvent(ev);
    assert.equal(r2.ok, true);
    assert.equal(lp.gold, 70000);
    assert.equal(claimed.has('bridge:kill_antaras_001'), true);

    // 3. 第三次重複送單 → 正常擋下
    const r3 = bridge.commitKillEvent(ev);
    assert.equal(r3.ok, false);
    assert.equal(r3.reason, 'already_committed');

    // 4. P2 縱深防禦：沙盒啟用時 flushToDisk 必擋
    sandboxActive = true;
    assert.equal(bridge.flushToDisk(true), false);
});
