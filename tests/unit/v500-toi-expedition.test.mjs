import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const iso = require('../../rpg/iso-math.js');
const mapProto = require('../../rpg/map-prototype.js');
const combat = require('../../rpg/rpg-combat.js');
const bossHall = require('../../rpg/rpg-boss-hall.js');
const toi = require('../../rpg/rpg-toi.js');
const manifest = require('../../rpg/rpg-bundle-manifest.js');
const sceneData = require('../../rpg/rpg-scene-data.js');

function readJpegSize(filePath) {
    const buf = fs.readFileSync(filePath);
    assert.equal(buf[0], 0xff);
    assert.equal(buf[1], 0xd8);
    let i = 2;
    while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
            return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
        const len = buf.readUInt16BE(i + 2);
        i += 2 + len;
    }
    return null;
}

function loadDb() {
    const code = fs.readFileSync('js/00-data.js', 'utf8');
    const ctx = { window: {}, console };
    vm.runInNewContext(code + '\nthis.__DB = DB;', ctx);
    return ctx.__DB;
}

test('v5.0.0: 傲慢之塔 7 巨頭資料、原廠動畫、焦點神裝、2 座 1920×1080 大底圖與 7 張 640×360 立繪完整納管', () => {
    const db = loadDb();
    assert.equal(toi.TOI_FLOOR_ORDER.length, 7);
    assert.equal(toi.TOI_FLOOR_ORDER[0], 'toi_phantom');
    assert.equal(toi.TOI_FLOOR_ORDER[6], 'toi_reaper');

    for (const arenaKey of ['toi_hall', 'toi_summit']) {
        const fp = path.join('rpg/arenas', `arena_${arenaKey}.jpg`);
        assert.ok(fs.existsSync(fp), `缺少大底圖 ${fp}`);
        const dim = readJpegSize(fp);
        assert.deepEqual(dim, { width: 1920, height: 1080 }, `${fp} 尺寸應為 1920×1080`);
        assert.ok(globalThis.MOD_RPG_BUNDLES.arenaBackdrops[arenaKey], `manifest 缺少 ${arenaKey}`);
    }

    let prevMult = 0;
    for (const fid of toi.TOI_FLOOR_ORDER) {
        const fl = toi.TOI_FLOORS[fid];
        assert.ok(fl);
        assert.ok(db.mobs[fl.mobId], `DB.mobs 缺少 ${fl.mobId}`);
        assert.ok(fs.existsSync(path.join('assets/anim', fl.name, 'idle_0.png')), `缺少原廠動畫 ${fl.name}`);
        assert.ok(fs.existsSync(path.join('assets/bgm', `${fl.bgmTrack}.mp3`)), `缺少 BGM ${fl.bgmTrack}.mp3`);
        assert.ok(fs.existsSync(fl.portraitPath), `缺少 HD 立繪 ${fl.portraitPath}`);
        const pDim = readJpegSize(fl.portraitPath);
        assert.deepEqual(pDim, { width: 640, height: 360 }, `${fl.portraitPath} 尺寸應為 640×360`);
        assert.ok(fl.lootRareMult > prevMult, `${fid} 掉寶倍率應嚴格遞增`);
        prevMult = fl.lootRareMult;
        for (const itemId of fl.focusDropIds) {
            assert.ok(db.items[itemId], `${fid} 焦點掉落 ${itemId} 不存在於 DB.items`);
        }
    }
    assert.equal(toi.TOI_FLOORS.toi_reaper.lootRareMult, 3.0);
});

test('v5.0.0: 傲慢之塔 7 座殿堂地圖 A* 連通、頂層鐮刀死神招式輪轉與可破部位運作正確', () => {
    for (const fid of toi.TOI_FLOOR_ORDER) {
        const m = mapProto.createBossHallArena(fid);
        assert.equal(m.isBossHall, true);
        assert.equal(m.bossId, fid);
        const pathRes = iso.findPath(m, m.spawnPoint.u, m.spawnPoint.v, m.altarCenter.u, m.altarCenter.v);
        assert.equal(pathRes.found, true, `${fid} 安全區至祭壇應 A* 連通`);
    }

    // 100F 邪惡的鐮刀死神實戰驗證：3 招輪轉（扇形死神鐮斬、甜甜圈靈魂收割、可斷招絕望審判）＋破鐮刀縮角
    const map100 = mapProto.createBossHallArena('toi_reaper');
    const eng = combat.createCombatEngine({
        iso,
        map: map100,
        playerStats: { cls: 'royal', lv: 84, hp: 3000, mhp: 3000, mp: 600, mmp: 600, ac: -95, mr: 110 },
        seed: 20260500
    });
    eng.setMap(map100, null, { bossId: 'toi_reaper', difficulty: 'authentic', formalMode: false });
    const boss = eng.state.mobs.find((m) => m.role === 'boss');
    assert.ok(boss);
    assert.equal(boss.mobId, 'pride_reaper_boss');
    assert.equal(boss.toiRareMult, 3.0);
    assert.ok(boss.partBreak && boss.partBreak.id === 'reaper_scythe');

    // 移動至戰鬥區觸發招式輪轉
    eng.player.u = boss.u + 3.0;
    eng.player.v = boss.v;
    const seenSkills = new Set();
    for (let step = 0; step < 300 && seenSkills.size < 3; step++) {
        eng.advance(100);
        if (boss.castState && boss.castState.skn) {
            seenSkills.add(boss.castState.skn);
            boss.castState = null;
            boss.castCd = 0.05;
        }
    }
    assert.ok(seenSkills.has('死神鐮斬'), '應施放死神鐮斬');
    assert.ok(seenSkills.has('靈魂收割'), '應施放靈魂收割');
    assert.ok(seenSkills.has('絕望審判'), '應施放絕望審判');
});

test('v5.0.0: 攀塔遠征風險與報酬生命週期（撤離全額帶走 vs 中途陣亡 30% 保底 vs 100F 全通制霸）', () => {
    // 1. 撤離路線：打過 1–2 層選撤離，全額帶走
    const s1 = toi.createToiExpeditionSession({ difficulty: 'authentic', formalMode: true });
    const r1 = s1.recordFloorClear({ gold: 1000, exp: 2000, drops: [{ id: 'a' }, { id: 'b' }], elapsedSec: 12 });
    assert.equal(r1.ok, true);
    assert.equal(r1.canClimbNext, true);
    assert.equal(r1.nextFloorSpec.id, 'toi_vampire');
    s1.advanceToNextFloor('bless_blade');
    const r2 = s1.recordFloorClear({ gold: 2000, exp: 3000, drops: [{ id: 'c' }], elapsedSec: 15 });
    assert.equal(r2.clearedFloor, 2);
    const pay1 = s1.buildExtractionPayout();
    assert.equal(pay1.mode, 'extracted');
    assert.equal(pay1.clearedFloors, 2);
    assert.equal(pay1.drops.length, 3);
    assert.equal(pay1.gold, 1000 + toi.TOI_FLOORS.toi_phantom.clearGoldBonus + 2000 + toi.TOI_FLOORS.toi_vampire.clearGoldBonus);

    // 2. 中途陣亡路線：過 1 層後第 2 層陣亡 → 30% 金幣與經驗＋最多 1 件保底掉落
    const s2 = toi.createToiExpeditionSession({ difficulty: 'authentic', formalMode: true });
    s2.recordFloorClear({ gold: 1000, exp: 2000, drops: [{ id: 'x1' }, { id: 'x2' }, { id: 'x3' }], elapsedSec: 10 });
    s2.advanceToNextFloor('bless_blade');
    const defPay = s2.buildDefeatGuaranteePayout();
    assert.equal(defPay.mode, 'defeat_guarantee');
    assert.equal(defPay.gold, Math.floor((1000 + toi.TOI_FLOORS.toi_phantom.clearGoldBonus) * 0.3));
    assert.equal(defPay.drops.length, 1);
    assert.equal(defPay.lostDropsCount, 2);

    // 3. 全 7 層通關制霸 100F 鐮刀死神
    const s3 = toi.createToiExpeditionSession({ difficulty: 'authentic', formalMode: true });
    for (let f = 0; f < 7; f++) {
        const rf = s3.recordFloorClear({ gold: 500, exp: 500, drops: [{ id: 'd' + f }], elapsedSec: 10 });
        if (f < 6) {
            assert.equal(rf.isSummitClear, false);
            s3.advanceToNextFloor('bless_blade');
        } else {
            assert.equal(rf.isSummitClear, true);
        }
    }
    const sumPay = s3.buildExtractionPayout();
    assert.equal(sumPay.mode, 'summit_clear');
    assert.equal(sumPay.clearedFloors, 7);
    assert.equal(sumPay.drops.length, 7);
    assert.ok(sumPay.gold > toi.TOI_CONFIG.summitClearGoldBonus);
});

test('v5.0.0: 傲慢遠征帳本純唯讀 peekState 零寫入、冷卻防呆與快照回滾', () => {
    const store = new Map();
    let setCalls = 0;
    const fakeStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { setCalls++; store.set(k, String(v)); }
    };
    const led = toi.createToiLedger({ scopeKey: 'slot4', storage: fakeStorage });
    const peek0 = led.peekState();
    assert.equal(peek0.bestFloor, 0);
    assert.equal(setCalls, 0, 'peekState 必須嚴格零寫入');

    const now = 1790000000000;
    const mk = led.markFormalEntry(now, true);
    assert.equal(mk.ok, true);
    assert.equal(led.getCooldownLeftSec(now + 60000), toi.TOI_CONFIG.cooldownSec - 60);
    // 未來時間戳防呆
    assert.equal(led.getCooldownLeftSec(now - 10000), 0);
    // 回滾快照恢復
    led.restoreSnapshot(mk.prevSnapshot);
    assert.equal(led.peekState().dailyTicketCount, 0);

    // 寫入 100F 制霸結果
    led.recordExpeditionResult({ mode: 'summit_clear', clearedFloors: 7, totalElapsedSec: 88.4, formalMode: true }, now);
    const st = led.peekState();
    assert.equal(st.bestFloor, 7);
    assert.equal(st.summitClears, 1);
    assert.equal(st.bestSummitSec, 88.4);
});

test('v5.0.0: 7 位傲慢首領 MOB_SINGLE_DIR_DEFS 抽幀 0-404 守門與擊殺戰報名稱正確（不回退巴風特）', () => {
    const defs = sceneData.MOB_SINGLE_DIR_DEFS || {};
    for (const fid of toi.TOI_FLOOR_ORDER) {
        const fl = toi.TOI_FLOORS[fid];
        const cfg = defs[fl.name];
        assert.ok(cfg, `MOB_SINGLE_DIR_DEFS 缺少 ${fl.name}`);
        const stride = cfg.stride || 1;
        const checks = [
            ['idle', cfg.idle || 0, stride],
            ['attack', cfg.atk || 0, stride],
            ['skill', cfg.sk || 0, stride],
            ['skill_effect', cfg.skFx || 0, cfg.skFxStride || stride],
            ['hurt', cfg.hurt || 0, 1],
            ['death', cfg.death || 0, cfg.deathStride || stride]
        ];
        for (const [act, cnt, st] of checks) {
            for (let i = 0; i < cnt; i++) {
                const idx = i * st;
                const fp = path.join('assets/anim', fl.name, `${act}_${idx}.png`);
                assert.ok(fs.existsSync(fp), `404 守門失敗：缺少 ${fp}`);
            }
        }
    }

    // 擊殺 41F 幻象眼魔後 boss_hall_cleared 必須顯示真實傲慢首領名，且不誤發一般單王印記
    const map41 = mapProto.createBossHallArena('toi_phantom');
    const eng = combat.createCombatEngine({
        iso,
        map: map41,
        playerStats: { cls: 'royal', lv: 84, hp: 3000, mhp: 3000, mp: 600, mmp: 600, ac: -95, mr: 110, dmg: 99999 },
        seed: 20260501
    });
    eng.setMap(map41, null, { bossId: 'toi_phantom', difficulty: 'authentic', formalMode: false });
    const boss = eng.state.mobs.find((m) => m.role === 'boss');
    assert.ok(boss);
    boss.hp = 1;
    let clearedReport = null;
    eng.drainEvents();
    eng.player.u = boss.u + 1.0;
    eng.player.v = boss.v;
    eng.damageMob(boss, 10, { sourceUid: 'player', hit: true, crit: false });
    for (const ev of eng.drainEvents()) {
        if (ev.type === 'boss_hall_cleared') clearedReport = ev.report;
    }
    assert.ok(clearedReport, '擊殺 41F 幻象眼魔應觸發 boss_hall_cleared');
    assert.equal(clearedReport.bossId, 'toi_phantom');
    assert.equal(clearedReport.bossName, '41F 不幸的幻象眼魔');
    assert.equal(clearedReport.isToi, true);
    assert.equal(clearedReport.sigilReward, null);
});

test('v6.6.2 回歸（Opus P0/P1）：傲慢之塔 toi_expedition 必須保留 rush 資訊供過層撤離結算，且 recordVictory 嚴禁將未知王寫入巴風特', () => {
    const map41 = mapProto.createBossHallArena('toi_phantom');
    const eng = combat.createCombatEngine({
        iso,
        map: map41,
        playerStats: { cls: 'royal', lv: 84, hp: 3000, mhp: 3000, mp: 600, mmp: 600, ac: -95, mr: 110, dmg: 99999 },
        seed: 20260662
    });
    eng.setMap(map41, null, {
        bossId: 'toi_phantom',
        difficulty: 'authentic',
        formalMode: true,
        rush: { runId: 'toi_run_p0', rushId: 'toi_expedition', stageIndex: 0, stageTotal: 7, blessings: [] }
    });
    const boss = eng.state.mobs.find((m) => m.role === 'boss');
    assert.ok(boss);
    boss.hp = 1;
    let clearedReport = null;
    eng.drainEvents();
    eng.player.u = boss.u + 1.0;
    eng.player.v = boss.v;
    eng.damageMob(boss, 10, { sourceUid: 'player', hit: true, crit: false });
    for (const ev of eng.drainEvents()) {
        if (ev.type === 'boss_hall_cleared') clearedReport = ev.report;
    }
    assert.ok(clearedReport && clearedReport.rush, 'P0 回歸：傲慢之塔戰報必須保留 rush 物件');
    assert.equal(clearedReport.rush.rushId, 'toi_expedition');
    assert.equal(clearedReport.rush.runId, 'toi_run_p0');
    assert.equal(clearedReport.rush.stageIndex, 0);
    assert.equal(clearedReport.rush.stageTotal, 7);
    assert.equal(clearedReport.rush.isFinalStage, false);

    // P1 回歸：未知 bossId（如 toi_phantom）呼叫 recordVictory 不得污染巴風特冷卻與紀錄
    const mem = {};
    const store = {
        getItem: (k) => (k in mem ? mem[k] : null),
        setItem: (k, v) => { mem[k] = String(v); }
    };
    const ledger = bossHall.createBossHallLedger(store, 'test_p1_guard');
    const res = ledger.recordVictory('toi_phantom', 'authentic', { elapsedSec: 9.55 }, 1700000000000, true);
    assert.equal(res.skipped, true);
    assert.equal(res.reason, 'unknown_boss');
    const baphRec = ledger.getBossRecord('baphomet');
    assert.equal(baphRec.formalClears, 0, '巴風特正式通關數不得被傲塔污染');
    assert.equal(baphRec.lastFormalClearAt, 0, '巴風特冷卻時間不得被傲塔污染');
    assert.equal(baphRec.bestClearSec.authentic, undefined, '巴風特最佳通關秒數不得被傲塔污染');
});

test('v5.0.0: 零 Emoji 結構守門', () => {
    const emojiRe = /\p{Extended_Pictographic}/u;
    assert.equal(emojiRe.test(fs.readFileSync('rpg/rpg-toi.js', 'utf8')), false);
    assert.equal(emojiRe.test(fs.readFileSync('rpg/rpg-scene-hall-modal.js', 'utf8')), false);
    assert.equal(emojiRe.test(fs.readFileSync('rpg/rpg-scene-report.js', 'utf8')), false);
});
