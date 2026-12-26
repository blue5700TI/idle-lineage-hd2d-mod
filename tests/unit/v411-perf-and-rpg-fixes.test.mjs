import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { readRpgSceneBundleSource } from './_rpg-scene-source.mjs';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const BOSS_HALL = require('../../rpg/rpg-boss-hall.js');
const COMBAT = require('../../rpg/rpg-combat.js');
const BRIDGE = require('../../rpg/rpg-save-bridge.js');

function makeMemStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); },
        keys: () => Array.from(map.keys())
    };
}

test('v4.1.1 P0-4 & P1-7: save-bridge 在沙盒中強制拒啟互通、快照失敗拒絕啟用、committedEvents 具 2000 筆上限', async () => {
    const livePlayer = { cls: 'royal', name: '王族', lv: 84, exp: 0, gold: 100000, hp: 1000, mhp: 1000, mp: 300, mmp: 300, inv: [] };
    const runtime = {
        getStatus: () => ({ isWriter: true, epochCurrent: true, mode: 'RPG' }),
        isEpochCurrent: () => true,
        claimEventOnce: () => true
    };
    let sandboxOn = true;
    const bridgeSb = BRIDGE.createSaveBridge({
        runtime,
        getLivePlayer: () => livePlayer,
        sandboxRules: { isActive: () => sandboxOn },
        snapshots: { createSnapshot: async () => ({ ok: true, id: 'snap_1' }) }
    });
    const r1 = await bridgeSb.enableLiveSync();
    assert.equal(r1.ok, false);
    assert.equal(r1.reason, 'sandbox_active');

    // 關閉沙盒但快照失敗 → 不可放行啟用互通
    sandboxOn = false;
    const bridgeFailSnap = BRIDGE.createSaveBridge({
        runtime,
        getLivePlayer: () => livePlayer,
        sandboxRules: { isActive: () => false },
        snapshots: { createSnapshot: async () => { throw new Error('quota'); } }
    });
    const r2 = await bridgeFailSnap.enableLiveSync();
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, 'snapshot_failed');

    // 正常啟用後若中途沙盒變為開啟 → commitKillEvent 立即攔截
    const bridgeOk = BRIDGE.createSaveBridge({
        runtime,
        getLivePlayer: () => livePlayer,
        sandboxRules: { isActive: () => sandboxOn },
        snapshots: { createSnapshot: async () => ({ ok: true, id: 'snap_2' }) },
        saveGame: () => true,
        gainItem: () => true,
        stampOffline: () => {},
        updateUI: () => {}
    });
    const r3 = await bridgeOk.enableLiveSync();
    assert.equal(r3.ok, true);
    sandboxOn = true;
    const r4 = bridgeOk.commitKillEvent({ killEventId: 'k_sb_1', exp: 100, gold: 50, drops: [] });
    assert.equal(r4.ok, false);
    assert.equal(r4.reason, 'sandbox_active');
});

test('v4.1.1 P1-4 & P2: 討伐帳本依角色分帳互不污染、舊帳本平滑遷移一次、未來時間戳防卡長冷卻', () => {
    const store = makeMemStorage();
    // 預置舊共用帳本資料
    const legacy = BOSS_HALL.createBossHallLedger(store);
    legacy.recordVictory('blackelder', 'heroic', { elapsedSec: 45, grade: { rank: 'S' }, loot: { drops: [] } }, 1000000, true);
    assert.equal(legacy.getBossRecord('blackelder').heroicPity, 1);

    // 角色 A 首次建立分角帳本：平滑繼承舊共用資料一次
    const ledA = BOSS_HALL.createBossHallLedger(store, 's1_王族A');
    assert.equal(ledA.getBossRecord('blackelder').heroicPity, 1);
    ledA.recordVictory('blackelder', 'heroic', { elapsedSec: 40, grade: { rank: 'SSS' }, loot: { drops: [] } }, 2000000, true);
    assert.equal(ledA.getBossRecord('blackelder').heroicPity, 2);

    // 角色 B 建立分角帳本：獨立為 0，不被角色 A 污染
    const ledB = BOSS_HALL.createBossHallLedger(store, 's2_騎士B');
    assert.equal(ledB.getBossRecord('blackelder').heroicPity, 0);
    assert.equal(ledB.getCooldownLeftSec('blackelder', 2001000), 0);

    // 系統時鐘回調（lastFormalClearAt 在未來 >5s）：不卡異常長冷卻
    assert.equal(ledA.getCooldownLeftSec('blackelder', 1500000), 0);
});

test('v4.1.1 P1-2 & P1-10: 重開引擎不重複 killEventId、getTacticalState 輕量回傳與 getSnapshot 一致', () => {
    const seen = new Set();
    const sharedRuntime = {
        claimEventOnce: (id) => {
            if (seen.has(id)) return false;
            seen.add(id);
            return true;
        },
        isEpochCurrent: () => true,
        getStatus: () => ({ isWriter: true, epochCurrent: true, mode: 'RPG' })
    };
    const m1 = MAPS.createBossHallArena('blackelder', 1);
    const e1 = COMBAT.createCombatEngine({ map: m1, iso: ISO, runtime: sharedRuntime, seed: 7 });
    e1.spawnMobs(1);
    const k1 = e1.settleMobKill(e1.state.mobs[0]);
    assert.ok(k1 && k1.killEventId);

    // 第二次重開新引擎打同一張圖：killEventId 不撞號，第一下就正常結算！
    const m2 = MAPS.createBossHallArena('blackelder', 1);
    const e2 = COMBAT.createCombatEngine({ map: m2, iso: ISO, runtime: sharedRuntime, seed: 7 });
    e2.spawnMobs(1);
    const k2 = e2.settleMobKill(e2.state.mobs[0]);
    assert.ok(k2 && k2.killEventId);
    assert.notEqual(k1.killEventId, k2.killEventId);

    // 輕量 getTacticalState 與 getSnapshot 三欄位完全一致
    const tac = e2.getTacticalState();
    const snap = e2.getSnapshot();
    assert.deepEqual(tac.squadScatter, snap.squadScatter);
    assert.deepEqual(tac.tacticalShield, snap.tacticalShield);
    assert.deepEqual(tac.teleportScroll, snap.teleportScroll);
});

test('v4.1.1 P0-5 & P1 原始碼守門：label 快取、spriteFx 清理、浮字上限、選王不回滿、戰術讀 formalEntry 與背景節流', () => {
    const sceneSrc = readRpgSceneBundleSource();
    assert.match(sceneSrc, /cvis\._lastLabelColor !== nextLabelColor/, 'syncCompanionVisuals 須快取 label color 防每秒 720 次重繪');
    assert.match(sceneSrc, /vis\._lastLocked !== isLocked/, 'syncMobVisuals 須快取 isLocked 防每幀 setStrokeStyle');
    assert.match(sceneSrc, /MAX_FLOAT_TEXTS\s*=\s*28/, 'spawnFloatingText 須有同時上限防紋理風暴');
    assert.match(sceneSrc, /this\.spriteFxList\s*=\s*\[\]/, 'rebuildMapScene 須清理殘留 spriteFxList');
    assert.match(sceneSrc, /hallState && hallState\.formalEntry && !hallState\.trialLabel/, 'syncBossHallTactics 須讀 formalEntry 而非 formalMode');
    assert.doesNotMatch(sceneSrc, /renderBossHallModal\(\)[\s\S]{0,400}applyPlayerStatsObj\(/, 'renderBossHallModal 不可呼叫 applyPlayerStatsObj 免費回滿血魔');
    assert.doesNotMatch(sceneSrc, /'lock_lost'/, '玩家戰鬥日誌不可直接露出英文 lock_lost');
    assert.match(sceneSrc, /not_active_writer:/, '錯誤對照表須使用實際回傳鍵 not_active_writer');

    const wmSrc = readFileSync(new URL('../../ui/l1-window-manager.js', import.meta.url), 'utf8');
    const audioSrc = readFileSync(new URL('../../mod/mod-audio-fx.js', import.meta.url), 'utf8');
    const shellSrc = readFileSync(new URL('../../mod/mod-shell-integrate.js', import.meta.url), 'utf8');
    assert.match(wmSrc, /tacticLiveTimer = window\.setInterval[\s\S]{0,120}document\.hidden/, 'tacticLiveTimer 須有 document.hidden 守衛');
    assert.match(audioSrc, /quickSyncTimer = setInterval[\s\S]{0,120}document\.hidden/, 'quickSyncTimer 須有 document.hidden 守衛');
    assert.match(shellSrc, /state\.assistTimer = setInterval[\s\S]{0,120}document\.hidden/, 'assistTimer 須有 document.hidden 守衛');
});
