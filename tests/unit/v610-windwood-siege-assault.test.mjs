import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const Assault = require(join(ROOT, 'rpg', 'rpg-siege-assault.js'));
const Maps = require(join(ROOT, 'rpg', 'map-prototype.js'));
const Combat = require(join(ROOT, 'rpg', 'rpg-combat.js'));
const SaveBridge = require(join(ROOT, 'rpg', 'rpg-save-bridge.js'));
const SandboxRules = require(join(ROOT, 'mod', 'mod-sandbox-rules.js'));

const animSrc = readFileSync(join(ROOT, 'js', 'anim-manifest.js'), 'utf8');
const animMatch = animSrc.match(/const ANIM_MANIFEST = (\{[\s\S]*?\});/);
const ANIM_MANIFEST = JSON.parse(animMatch[1]);
const dataSrc = readFileSync(join(ROOT, 'js', '00-data.js'), 'utf8');

function makeMemStorage() {
    const map = new Map();
    return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { map.set(String(k), String(v)); },
        removeItem(k) { map.delete(String(k)); }
    };
}

test('v6.1.0 資產與契約守門：精靈、獎勵、大底圖、無 Emoji 與核心單檔上限全數合規', () => {
    const src = readFileSync(join(ROOT, 'rpg', 'rpg-siege-assault.js'), 'utf8');
    assert.equal(/\p{Extended_Pictographic}/u.test(src), false, 'rpg-siege-assault.js 不可包含 Emoji');

    for (const mobName of Assault.PRELOAD_MOBS) {
        assert.ok(ANIM_MANIFEST['assets/anim/' + mobName], `精靈 assets/anim/${mobName} 須存在於 anim-manifest.js`);
    }
    const allRewardIds = [
        ...Assault.ASSAULT_REWARD_POOL.guaranteed.map((x) => x.id),
        ...Assault.ASSAULT_REWARD_POOL.elite.map((x) => x.id),
        ...Assault.FOCUS_DROP_IDS
    ];
    for (const id of allRewardIds) {
        assert.ok(dataSrc.includes(id + ':') || dataSrc.includes("'" + id + "'") || dataSrc.includes('"' + id + '"'), `獎勵道具 ${id} 須存在於 js/00-data.js`);
    }

    assert.ok(existsSync(join(ROOT, 'rpg', 'arenas', 'arena_windwood_siege.jpg')), 'arena_windwood_siege.jpg 須存在');
    assert.ok(existsSync(join(ROOT, 'rpg', 'ui', 'l1_boss_windwood_siege_hd.jpg')), 'l1_boss_windwood_siege_hd.jpg 須存在');
    const manifestSrc = readFileSync(join(ROOT, 'rpg', 'rpg-bundle-manifest.js'), 'utf8');
    assert.match(manifestSrc, /"windwood_siege":"rpg\/arenas\/arena_windwood_siege\.jpg\?v=[0-9a-f]{10}"/);

    // P0-1 靜態守門：戰報重試須分流 isSiegeAssault，單王入口須拒收攻守城專用 ID
    const reportSrc = readFileSync(join(ROOT, 'rpg', 'rpg-scene-report.js'), 'utf8');
    const hallSrc = readFileSync(join(ROOT, 'rpg', 'rpg-scene-hall-modal.js'), 'utf8');
    assert.ok(reportSrc.includes("report.isSiegeAssault ? 'windwood_assault'"), '戰報重試須分流風木破門攻城');
    assert.ok(hallSrc.includes("bId === 'windwood_siege' || bId === 'kent_siege'"), 'enterBossHall 須直接拒收攻守城專用 ID');
});

test('v6.1.0 風木城堡地圖：開局封門阻隔通道、破門後全面開通且座標合法', () => {
    const map = Maps.createBossHallArena('windwood_siege', 42);
    assert.equal(map.isSiegeAssault, true);
    assert.equal(map.isSiegeDefense, false);
    assert.equal(map.backdrop.urlKey, 'windwood_siege');
    assert.equal(map.isWalkable(23, 16), true);
    assert.equal(map.isWalkable(5, 14), true);

    map.setGateBlocked(true);
    assert.equal(map.isWalkable(14, 14), false);
    assert.equal(map.isWalkable(14, 15), false);

    map.setGateBlocked(false);
    assert.equal(map.isWalkable(14, 14), true);
    assert.equal(map.isWalkable(14, 15), true);
});

test('v6.1.1 完整三階段破門攻城＋P1-1~P1-6 回歸：真實數值、免傷、不復活、獨立計時、安全區禁白嫖與穿門尋路', () => {
    globalThis.MOD_RPG_SIEGE_ASSAULT = Assault;
    const map = Maps.createBossHallArena('windwood_siege', 101);
    const engine = Combat.createCombatEngine({
        map,
        seed: 20260610,
        playerStats: { cls: 'knight', name: '破城先鋒', lv: 80, hp: 3200, mhp: 3200, mp: 500, mmp: 500, ac: -90, dr: 18, mr: 60, dmgMin: 60, dmgMax: 90, hit: 85, atkSpd: 0.7 }
    });
    engine.setCompanions([{ uid: 'c1', kind: 'merc', name: '血盟騎士', cls: '騎士', lv: 75, hp: 2400, mhp: 2400, ac: -70, dr: 12, dmgMin: 40, dmgMax: 60, hit: 70, atkSpd: 0.9, speed: 3.1 }]);
    const events = [];
    const stepMs = (totalMs) => {
        const steps = Math.max(1, Math.ceil(totalMs / 50));
        for (let i = 0; i < steps; i++) {
            engine.advance(50);
            for (const ev of engine.drainEvents()) events.push(ev);
        }
    };

    // 先空轉 100 秒模擬玩家先前已在 RPG 待很久（測 P1-3 通關秒數不累算工作階段時間）
    stepMs(100000);
    events.length = 0;

    engine.setMap(map, 1, { bossId: 'windwood_siege', difficulty: 'practice', formalMode: false, siegeEntryScope: 'slot_3' });
    for (const ev of engine.drainEvents()) events.push(ev);

    // P1-1：驗證全部單位真實數值已透過 *Override 生效（絕不再出現 6/150/1050 預設值）
    const gateMob = engine.state.mobs.find((m) => m.isSiegeGate);
    const twMob = engine.state.mobs.find((m) => m.isSiegeTower);
    const guardMob = engine.state.mobs.find((m) => m.siegeGroup === 'gate_guard');
    const archerMob = engine.state.mobs.find((m) => m.isWallArcher);
    assert.ok(gateMob.maxHp >= 3500, `演練風木城門 HP 應 >= 3500，實為 ${gateMob.maxHp}`);
    assert.ok(twMob.maxHp >= 4700, `演練風木守護塔 HP 應 >= 4700，實為 ${twMob.maxHp}`);
    assert.ok(guardMob.maxHp >= 650, `門前守軍 HP 應 >= 650，實為 ${guardMob.maxHp}`);
    assert.ok(archerMob.maxHp >= 520, `城牆弓手 HP 應 >= 520，實為 ${archerMob.maxHp}`);

    // P2-4：破門前守護塔與城牆弓手皆免疫傷害
    const twHp0 = twMob.hp;
    const arHp0 = archerMob.hp;
    engine.damageMob(twMob, 500, { sourceUid: 'player', melee: true });
    engine.damageMob(archerMob, 500, { sourceUid: 'player', melee: true });
    assert.equal(twMob.hp, twHp0, '破門前風木守護塔必須免疫傷害');
    assert.equal(archerMob.hp, arHp0, '破門前城牆弓手受女牆掩護必須免疫傷害');

    // P1-5：玩家站撤離安全格 (27.2, 17.2) 時，傭兵不應自主攻堅白嫖
    engine.player.u = 27.2;
    engine.player.v = 17.2;
    const comp = engine.state.companions[0];
    comp.u = 26.5; comp.v = 17.0;
    const gateHpSafe0 = gateMob.hp;
    stepMs(2500);
    assert.equal(gateMob.hp, gateHpSafe0, '玩家站安全區時傭兵不應自主出擊白打城門');

    // P3：破門前 cycle_target 不得鎖定無敵的守護塔或城牆弓手
    for (let cy = 0; cy < 12; cy++) {
        const cr = engine.dispatchCommand({ type: 'cycle_target', maxDist: 30 });
        if (cr && cr.ok) {
            const cm = engine.state.mobs.find((m) => m.uid === cr.mobUid);
            assert.equal(!!(cm && cm.invulnerable), false, 'cycle_target 不可鎖定無敵單位');
        }
    }
    // 離開安全區推進箭雨事件
    engine.player.u = 18.0; engine.player.v = 15.0;
    stepMs(5500);
    assert.ok(events.some((e) => e.type === 'siege_arrow_volley_warn'), '城牆弓手應觸發箭雨預警');
    assert.ok(events.some((e) => e.type === 'siege_arrow_volley_fire'), '城牆弓手應觸發箭雨落地');

    // P1-6：清完外城門前守軍後，將傭兵放於外城北側 (17.4, 9.6) 並破門 → 驗證傭兵沿門洞引導成功穿入內城（不卡外城牆）
    for (const g of engine.state.mobs.filter((m) => m.siegeGroup === 'gate_guard' && m.hp > 0)) {
        engine.damageMob(g, g.hp + 100, { sourceUid: 'player', melee: true });
    }
    comp.u = 17.4; comp.v = 9.6;
    engine.damageMob(gateMob, gateMob.hp + 100, { sourceUid: 'player', melee: true });
    for (const ev of engine.drainEvents()) events.push(ev);
    assert.equal(engine.getSiegeState().gateBreached, true);
    assert.equal(map.isWalkable(14, 14), true);
    assert.equal(archerMob.invulnerable, false, '破門後城牆弓手應解除免傷');
    stepMs(8000);
    assert.ok(comp.u < 14.5, `破門後外城側翼傭兵應順利穿門進入內城（實測 u=${comp.u.toFixed(2)}）`);

    // 清剿弓手 → 觸發 55% 二批援軍 → 擊破守護塔
    for (const a of engine.state.mobs.filter((m) => m.isWallArcher && m.hp > 0)) {
        engine.damageMob(a, a.hp + 100, { sourceUid: 'player', melee: true });
    }
    engine.damageMob(twMob, Math.ceil(twMob.maxHp * 0.50), { sourceUid: 'player', melee: true });
    assert.equal(engine.getSiegeState().reinforce2Spawned, true);
    engine.damageMob(twMob, twMob.hp + 100, { sourceUid: 'player', melee: true });
    for (const ev of engine.drainEvents()) events.push(ev);

    const clearEv = events.find((e) => e.type === 'boss_hall_cleared');
    assert.ok(clearEv && clearEv.report);
    assert.equal(clearEv.report.entryScope, 'slot_3');
    // P2-2：驗證戰報透過 encounterTracker.finalizeReport 產出完整 members、mvp.title 與 teamDps
    assert.ok(Array.isArray(clearEv.report.members) && clearEv.report.members.length > 0, '勝利戰報應含成員傷害列表');
    assert.ok(clearEv.report.members[0].damageDealt > 0 && clearEv.report.members[0].dmgSharePct > 0, '成員列須含正值 damageDealt 與 dmgSharePct');
    assert.ok(clearEv.report.mvp && clearEv.report.mvp.title, '勝利戰報須含 mvp.title');
    assert.ok(typeof clearEv.report.teamDps === 'number' && clearEv.report.teamDps > 0, '勝利戰報須含正值 teamDps');
    // P1-3：通關秒數為本場經過時間（約 16s），絕非累算先前 100s 工作階段時間
    assert.ok(clearEv.report.elapsedSec < 40, `通關秒數應不含先前 100s（實測 ${clearEv.report.elapsedSec}s）`);

    // P1-2：勝利清場後續跑 5 秒，所有敵人必須維持 DEAD 零復活
    stepMs(5000);
    const aliveAfterWin = engine.state.mobs.filter((m) => m.state !== Combat.MOB_STATES.DEAD);
    assert.equal(aliveAfterWin.length, 0, '勝利清場後續跑 5 秒不可有任何敵人復活');
});

test('v6.1.1 敗退戰報 bossId 分流（P1-4）與正式難度強制 authentic（GPT P1-5）', () => {
    globalThis.MOD_RPG_SIEGE_ASSAULT = Assault;
    const map = Maps.createBossHallArena('windwood_siege', 202);
    const engine = Combat.createCombatEngine({
        map,
        seed: 99,
        playerStats: { cls: 'mage', name: '脆皮法師', lv: 50, hp: 100, mhp: 100, mp: 100, mmp: 100, ac: 0, dr: 0 }
    });
    engine.setLiveSyncMode(true);
    // 惡意注入 practice + formalMode: true → 引擎必須強制鎖定 authentic
    engine.setMap(map, 1, { bossId: 'windwood_siege', difficulty: 'practice', formalMode: true, siegeEntryScope: 'slot_4' });
    const st = engine.getSiegeState();
    assert.equal(st.difficulty, 'authentic', '正式模式必須強制 authentic 難度');

    // 觸發主角陣亡並檢查敗退戰報 bossId 絕非 baphomet
    engine.player.u = 18.0; engine.player.v = 15.0;
    let failRep = null;
    for (let i = 0; i < 200 && !failRep; i++) {
        engine.advance(50);
        for (const ev of engine.drainEvents()) {
            if (ev.type === 'boss_hall_failed') failRep = ev.report;
        }
    }
    assert.ok(failRep, '主角陣亡應觸發 boss_hall_failed');
    assert.equal(failRep.bossId, 'windwood_siege', '敗退戰報 bossId 須為 windwood_siege');
    assert.equal(failRep.isSiegeAssault, true);
    assert.equal(failRep.entryScope, 'slot_4');
});

test('v6.1.1 帳本故障注入（GPT P1-1）與跨重整持久化防雙領（GPT P1-2）＋沙盒隔離', () => {
    // 1. 讀取拋錯／JSON 損毀／無 storage 時，markFormalEntry 一律拒絕
    const brokenReadStorage = {
        getItem() { throw new Error('quota_read_err'); },
        setItem() {}
    };
    const lBroken = Assault.createAssaultLedger({ storage: brokenReadStorage, scopeKey: 'slot_3' });
    assert.equal(lBroken.markFormalEntry(Date.now()).ok, false, 'getItem 拋錯時必須拒絕正式入場');

    const corruptStorage = makeMemStorage();
    corruptStorage.setItem('mod_windwood_assault_ledger_v1__slot_3', '{not-json');
    const lCorrupt = Assault.createAssaultLedger({ storage: corruptStorage, scopeKey: 'slot_3' });
    assert.equal(lCorrupt.markFormalEntry(Date.now()).ok, false, 'JSON 損毀時必須拒絕正式入場');

    for (const badVal of ['', '[]', JSON.stringify({ lastFormalEntryAt: '' }), JSON.stringify({ lastFormalEntryAt: [] }), JSON.stringify({ lastFormalEntryAt: false }), JSON.stringify({ lastFormalEntryAt: -5 }), JSON.stringify({ lastFormalEntryAt: Date.now() + 9e8 })]) {
        const sBad = makeMemStorage();
        sBad.setItem('mod_windwood_assault_ledger_v1__slot_3', badVal);
        assert.equal(Assault.createAssaultLedger({ storage: sBad, scopeKey: 'slot_3' }).markFormalEntry(Date.now()).ok, false, `異常內容 ${badVal} 必須拒絕正式入場`);
    }

    // GPT P1-1 進階：正式入場後注入讀取例外，recordAssaultResult 絕不可覆蓋既有冷卻
    const realStore = makeMemStorage();
    let failRead = false;
    const flakyStore = {
        getItem(k) { if (failRead) throw new Error('read_err'); return realStore.getItem(k); },
        setItem(k, v) { realStore.setItem(k, v); }
    };
    const lFlaky = Assault.createAssaultLedger({ storage: flakyStore, scopeKey: 'slot_3' });
    const tEntry = Date.now();
    assert.equal(lFlaky.markFormalEntry(tEntry).ok, true);
    failRead = true;
    const recFail = lFlaky.recordAssaultResult({ won: false, formalMode: true, elapsedSec: 30, archersCleared: 0 }, tEntry + 5000);
    assert.equal(recFail.ok, false, '讀取例外時 recordAssaultResult 應拒絕寫入以保護既有冷卻');
    failRead = false;
    assert.ok(lFlaky.getCooldownLeftSec(tEntry + 6000) > 1700, '既有正式冷卻絕不可被讀取例外覆蓋');

    const lMemOnly = Assault.createAssaultLedger({ storage: null, scopeKey: 'slot_3' });
    assert.equal(lMemOnly.markFormalEntry(Date.now()).ok, false, '無實體 storage 時必須拒絕正式入場');

    // 2. GPT P1-2：攻城領獎後塞入 205 筆傲塔結算並重建橋接，攻城 runId 因獨立 committedSiegeRuns 桶仍 100% 攔截防雙領
    const livePlayer = { cls: 'knight', name: '王族測試', lv: 80, hp: 2000, mhp: 2000, mp: 400, mmp: 400, gold: 10000, exp: 0, inv: [], eq: {} };
    const bridgeDeps = {
        getLivePlayer: () => livePlayer,
        saveGame: () => true,
        gainItem: () => ({ cnt: 1 }),
        checkLevelUp: () => {},
        updateUI: () => {},
        canWriteNow: () => ({ ok: true })
    };
    const b1 = SaveBridge.createSaveBridge(bridgeDeps);
    b1.enableLiveSync();
    const r1 = b1.commitSiegePayout('ww_persist_test_1', { gold: 50000, exp: 1000, drops: [] });
    assert.equal(r1.ok, true);
    assert.equal(livePlayer.gold, 60000);
    for (let ti = 0; ti < 205; ti++) {
        assert.equal(b1.commitToiPayout('toi_flood_' + ti, { gold: 1, exp: 0, drops: [] }).ok, true);
    }

    // 模擬頁面重整：建立全新 SaveBridge 實例（不共用記憶體 Set 與 runtime）
    const b2 = SaveBridge.createSaveBridge(bridgeDeps);
    b2.enableLiveSync();
    const r2 = b2.commitSiegePayout('ww_persist_test_1', { gold: 50000, exp: 1000, drops: [] });
    assert.equal(r2.ok, false, '塞入 205 筆傲塔後重建橋接，同攻城 runId 仍須被獨立持久化桶攔截');
    assert.equal(r2.reason, 'duplicate_run_id');
    assert.equal(livePlayer.gold, 60205, '不可重複發放攻城金幣');

    // 3. 沙盒全隔離確認
    assert.equal(SandboxRules.isGameStateKey('mod_windwood_assault_ledger_v1__slot_3'), true);
});
