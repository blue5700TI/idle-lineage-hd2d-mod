import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const iso = require('../../rpg/iso-math.js');
const mapProto = require('../../rpg/map-prototype.js');
const bossHall = require('../../rpg/rpg-boss-hall.js');
const combat = require('../../rpg/rpg-combat.js');
const dpsMod = require('../../rpg/rpg-scene-dps.js');

test('v5.1.0 核心計量: 實傷防溢傷、5秒滑動瞬時 DPS、峰值 DPS 與普攻／技能／奧義三段構成', () => {
    const meter = dpsMod.createDpsMeter({ useSessionStorage: false, windowSec: 5.0 });
    meter.reset({ targetId: 'baphomet', targetName: '巴風特', difficultyLabel: '原版真身', isBossHall: true });
    meter.syncRoster({ name: '亞丁勇者' }, [{ uid: 'm1', name: '黑妖傭兵', kind: 'merc' }]);

    // 模擬 0s ~ 10s 戰鬥：含尾刀溢傷（dmg=5000 但 actualDmg=300）
    meter.ingestEvent({ type: 'damage_number', target: 'mob', sourceUid: 'player', dmg: 400, actualDmg: 400, hit: true, crit: false, dmgCat: 'basic', simTimeSec: 1.0 });
    meter.ingestEvent({ type: 'damage_number', target: 'mob', sourceUid: 'player', dmg: 600, actualDmg: 600, hit: true, crit: true, skillId: 'sk_fireball', dmgCat: 'skill', simTimeSec: 2.0 });
    meter.ingestEvent({ type: 'damage_number', target: 'mob', sourceUid: 'm1', dmg: 500, actualDmg: 500, hit: true, crit: false, dmgCat: 'basic', simTimeSec: 2.5 });
    // t=8s 釋放奧義爆發（1000 實傷）＋ 尾刀溢傷（dmg=5000, actualDmg=300）
    meter.ingestEvent({ type: 'damage_number', target: 'mob', sourceUid: 'player', dmg: 1000, actualDmg: 1000, hit: true, crit: true, skillId: 'sk_disintegrate', dmgCat: 'ult', simTimeSec: 8.0 });
    meter.ingestEvent({ type: 'damage_number', target: 'mob', sourceUid: 'm1', dmg: 5000, actualDmg: 300, hit: true, crit: false, dmgCat: 'basic', simTimeSec: 9.0 });

    const snap = meter.getSnapshot(11.0);
    assert.equal(snap.engaged, true);
    assert.equal(snap.elapsedSec, 10.0);
    // 總實傷 = 400 + 600 + 500 + 1000 + 300 = 2800（不被 5000 溢傷灌水）
    assert.equal(snap.totalDmg, 2800);
    assert.equal(snap.avgDps, 280.0);
    // 最近 5 秒（6.0 ~ 11.0s）只有 t=8.0 (1000) + t=9.0 (300) = 1300 → 1300 / 5 = 260.0
    assert.equal(snap.rollingDps, 260.0);
    assert.ok(snap.peakDps >= 500, `峰值 DPS 應反映前段高爆發，實得 ${snap.peakDps}`);

    // 主角傷害構成：400 basic (20%) / 600 skill (30%) / 1000 ult (50%)
    assert.equal(snap.player.dmg, 2000);
    assert.equal(snap.player.basicPct, 20.0);
    assert.equal(snap.player.skillPct, 30.0);
    assert.equal(snap.player.ultPct, 50.0);
    assert.equal(snap.player.critPct, 66.7);

    // 隊員排序與占比：主角 2000 (71.4%) > 黑妖傭兵 800 (28.6%)
    assert.equal(snap.members.length, 2);
    assert.equal(snap.members[0].uid, 'player');
    assert.equal(snap.members[0].sharePct, 71.4);
    assert.equal(snap.members[1].uid, 'm1');
    assert.equal(snap.members[1].dmg, 800);
    assert.equal(snap.members[1].sharePct, 28.6);
});

test('v5.1.0 引擎事件整合: rpg-combat.js 普攻、主動技能與終極奧義皆正確標記 actualDmg 與 dmgCat', () => {
    const map = mapProto.createBossHallArena('baphomet');
    const eng = combat.createCombatEngine({
        iso,
        map,
        bossHallApi: bossHall,
        playerStats: {
            cls: 'mage', lv: 84, name: '大法師', mhp: 2000, mmp: 1200,
            ac: -90, mr: 120, int: 55, itemSp: 4, magicDmg: 25, magicCrit: 15, magicCritDmg: 50,
            attackIntervalSec: 0.4
        },
        seed: 510001
    });
    eng.setMap(map, null, { bossId: 'baphomet', difficulty: 'authentic', formalMode: false });
    eng.setCompanions([{ uid: 'c1', name: '分身騎士', kind: 'merc', cls: 'knight', hp: 1800, mhp: 1800, meleeDmg: 60, extraDmg: 15, wpnDmgL: 20 }]);
    const boss = eng.state.mobs.find((m) => m.role === 'boss');
    eng.player.u = boss.u + 3.2;
    eng.player.v = boss.v;
    eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

    const meter = dpsMod.createDpsMeter({ useSessionStorage: false });
    meter.reset({ targetId: 'baphomet', targetName: '巴風特', isBossHall: true });
    meter.syncRoster(eng.player, eng.getCompanions());

    // 1. 普攻（魔杖魔力彈）
    eng.advance(50);
    // 2. 主動技能（槽 6 烈炎術）
    eng.dispatchCommand({ type: 'use_hotbar', slot: 6 });
    // 3. 終極奧義（主角 + 同伴合擊）
    eng.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
    eng.dispatchCommand({ type: 'cast_synergy_ultimate' });

    const evs = eng.drainEvents();
    const dmgEvs = evs.filter((e) => e.type === 'damage_number' && e.target === 'mob' && e.hit);
    assert.ok(dmgEvs.length >= 4, '應產出普攻、技能、奧義與同伴合擊傷害事件');
    for (const ev of dmgEvs) {
        assert.equal(typeof ev.actualDmg, 'number');
        assert.ok(['basic', 'skill', 'ult'].includes(ev.dmgCat), `未預期 dmgCat: ${ev.dmgCat}`);
        meter.ingestEvent(ev);
    }

    const snap = meter.getSnapshot(eng.state.simTimeSec + 1.0);
    assert.ok(snap.player.basicDmg > 0, '應記錄到法師魔杖普攻傷害');
    assert.ok(snap.player.skillDmg > 0, '應記錄到法師主動技能傷害');
    assert.ok(snap.player.ultDmg > 0, '應記錄到法師終極奧義傷害');
    const compRow = snap.members.find((m) => m.uid === 'c1');
    assert.ok(compRow && compRow.ultDmg > 0, '應記錄到同伴合擊奧義傷害');
});

test('v5.1.0 歷史紀錄與對比: 同王漲幅計算、battleId 去重、上限 10 筆、嚴格不寫 localStorage', () => {
    const sessStore = new Map();
    let localWrites = 0;
    const origSess = globalThis.sessionStorage;
    const origLocal = globalThis.localStorage;
    globalThis.sessionStorage = {
        getItem: (k) => (sessStore.has(k) ? sessStore.get(k) : null),
        setItem: (k, v) => { sessStore.set(k, String(v)); },
        removeItem: (k) => { sessStore.delete(k); }
    };
    globalThis.localStorage = {
        getItem: () => null,
        setItem: () => { localWrites += 1; },
        removeItem: () => { localWrites += 1; }
    };
    try {
        const meter = dpsMod.createDpsMeter({ scopeKey: 'slot4_royal', historyMax: 10 });
        meter.clearHistory();

        // 第 1 場巴風特：500 DPS
        meter.reset({ targetId: 'baphomet', targetName: '巴風特' });
        meter.ingestEvent({ type: 'damage_number', target: 'mob', sourceUid: 'player', dmg: 5000, actualDmg: 5000, hit: true, dmgCat: 'basic', simTimeSec: 1.0 });
        const r1 = meter.archiveEncounter({ battleId: 'b1', bossId: 'baphomet', bossName: '巴風特', outcome: 'victory', elapsedSec: 10, teamDps: 500 }, 11.0);
        assert.equal(r1.archived, true);
        assert.equal(r1.dpsDeltaPct, null);

        // 重複 battleId 不重複歸檔
        const rDup = meter.archiveEncounter({ battleId: 'b1', bossId: 'baphomet', bossName: '巴風特', outcome: 'victory', elapsedSec: 10, teamDps: 500 }, 11.0);
        assert.equal(rDup.archived, false);
        assert.equal(rDup.duplicate, true);

        // 第 2 場同王巴風特換裝後：600 DPS（+20.0%）
        meter.reset({ targetId: 'baphomet', targetName: '巴風特' });
        meter.ingestEvent({ type: 'damage_number', target: 'mob', sourceUid: 'player', dmg: 6000, actualDmg: 6000, hit: true, dmgCat: 'basic', simTimeSec: 1.0 });
        const r2 = meter.archiveEncounter({ battleId: 'b2', bossId: 'baphomet', bossName: '巴風特', outcome: 'victory', elapsedSec: 10, teamDps: 600 }, 11.0);
        assert.equal(r2.archived, true);
        assert.equal(r2.dpsDeltaPct, 20.0);

        // 連存 12 場，上限維持 10 筆
        for (let i = 3; i <= 14; i++) {
            meter.reset({ targetId: 'dk', targetName: '死亡騎士' });
            meter.ingestEvent({ type: 'damage_number', target: 'mob', sourceUid: 'player', dmg: 1000 * i, actualDmg: 1000 * i, hit: true, dmgCat: 'basic', simTimeSec: 1.0 });
            meter.archiveEncounter({ battleId: 'b' + i, bossId: 'dk', bossName: '死亡騎士', outcome: 'victory', elapsedSec: 10, teamDps: 100 * i }, 11.0);
        }
        assert.equal(meter.getHistory().length, 10);
        assert.equal(localWrites, 0, 'DPS 統計面板嚴禁寫入 localStorage 核心存檔');
    } finally {
        globalThis.sessionStorage = origSess;
        globalThis.localStorage = origLocal;
    }
});

test('v5.1.0 規範守門: rpg-scene-dps.js 零 Emoji、零台灣禁用詞且 HUD/主場景維持行數上限', () => {
    const dpsSrc = fs.readFileSync('rpg/rpg-scene-dps.js', 'utf8');
    assert.equal(/\p{Extended_Pictographic}/u.test(dpsSrc), false, 'rpg/rpg-scene-dps.js 不可含 Emoji');
    const banned = ['坯子', '單抽', '裸衝', '概率', '默認', '詞條', '拉滿', '信息', '界面']; // lint-allow-forbidden
    for (const w of banned) {
        assert.equal(dpsSrc.includes(w), false, `rpg/rpg-scene-dps.js 不可含禁用詞「${w}」`);
    }
    const hudLines = fs.readFileSync('rpg/rpg-scene-hud.js', 'utf8').split(/\r?\n/).length;
    const sceneLines = fs.readFileSync('rpg/rpg-scene.js', 'utf8').split(/\r?\n/).length;
    assert.ok(hudLines <= 2200, `rpg/rpg-scene-hud.js 須 <= 2200 行（目前 ${hudLines} 行）`);
    assert.ok(sceneLines <= 1400, `rpg/rpg-scene.js 須 <= 1400 行（目前 ${sceneLines} 行）`);
});
