import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const Combat = require(join(ROOT, 'rpg', 'rpg-combat.js'));
const AI = require(join(ROOT, 'rpg', 'rpg-companion-ai.js'));
const Iso = require(join(ROOT, 'rpg', 'iso-math.js'));
const Maps = require(join(ROOT, 'rpg', 'map-prototype.js'));
const Analytics = require(join(ROOT, 'mod', 'mod-analytics.js'));
const Legion = require(join(ROOT, 'mod', 'mod-legion-prep.js'));

function fight(autoCast, cls = 'mage', bossId = 'blackelder') {
    const e = Combat.createCombatEngine({
        map: Maps.createBossHallArena(bossId, 7), iso: Iso, runtime: null, seed: 7, autoCombat: true, autoCast,
        bossHallConfig: { bossId, difficulty: 'authentic', formalMode: false },
        playerStats: { cls, name: '測試', lv: 70, mhp: 6000, mmp: 800, int: 25, meleeDmg: 50, meleeHit: 90, ac: -60 }
    });
    e.spawnMobs();
    const boss = e.state.mobs[0];
    boss.hp = boss.maxHp = 500000;
    e.player.u = boss.u;
    e.player.v = boss.v + 2;
    return { e, boss };
}

test('v6.6.9 自動放技能：預設關閉，選擇記得住，開啟時一併開自動戰鬥', () => {
    const mem = {};
    const st = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
    assert.equal(AI.loadAutoCast(st), false);
    const { e } = fight(undefined);
    assert.equal(e.state.autoCast, false);
    e.setAutoCombat(false);
    assert.equal(AI.toggleAutoCast(e, null, st), true);
    assert.equal(e.state.autoCombat, true);
    assert.equal(AI.loadAutoCast(st), true);
    AI.toggleAutoCast(e, null, st);
    assert.equal(AI.loadAutoCast(st), false);
});

test('v6.6.9 自動放技能：八職業都會施放並斷招、不誤按回城，關閉時完全不出手', () => {
    for (const cls of AI.CLASS_KEYS) {
        const dmg = {};
        for (const on of [false, true]) {
            const { e, boss } = fight(on, cls);
            const seen = new Set();
            for (let i = 0; i < 600; i++) {
                e.player.hp = Math.max(e.player.hp, 3000);
                e.advance(50);
                for (const ev of e.drainEvents()) {
                    if (ev.type === 'skill_cast' || ev.type === 'buff_applied' || ev.type === 'boss_cast_interrupted') seen.add(ev.type);
                }
            }
            dmg[on] = 500000 - boss.hp;
            if (on) assert.ok(seen.has('skill_cast') && seen.has('buff_applied'), cls + ' 應施放攻擊技與增益：' + [...seen]);
            else assert.equal(seen.size, 0, cls + ' 關閉時不應施放：' + [...seen]);
            if (on && (cls === 'mage' || cls === 'elf')) assert.ok(e.state.bossPerf.interrupts > 0, cls + ' 應斷招');
            assert.equal(e.player.skillCds.item_home_scroll || 0, 0, cls + ' 不可自動回城');
            assert.equal(e.state.autoAttack, true, cls + ' 不可誤關普攻');
        }
        if (process.env.SHOW) console.log(cls, dmg[false], dmg[true]);
        assert.ok(dmg[true] > dmg[false], cls + ' 開啟後總傷害應更高：' + JSON.stringify(dmg));
    }
});

test('v6.6.9 自動放技能：反傷架勢期間不放攻擊技與奧義', () => {
    const { e, boss } = fight(true);
    e.state.synergy.energy = 100;
    for (let i = 0; i < 100; i++) {
        boss.guardUntil = e.state.simTimeSec + 1;
        boss.castState = null;
        e.advance(50);
        for (const ev of e.drainEvents()) assert.ok(ev.type !== 'skill_cast' && ev.type !== 'synergy_ultimate', ev.type);
    }
    assert.ok(e.state.synergy.energy >= 100);
});

test('v6.6.9 離線收益不算進線上每小時效率，累計戰利仍看得到', () => {
    const now = 1_800_000_000_000;
    const t = Analytics.createEfficiencyTracker({ nowFn: () => now });
    t.recordTick({ roleName: 'A', mapId: 'm', sourceMode: 'idle', totalSec: 60, combatSec: 60, exp: 100, kills: 5 });
    t.recordTick({ roleName: 'A', mapId: 'm', sourceMode: 'offline', totalSec: 3600, combatSec: 3600, exp: 90000, kills: 900 });
    t.recordTick({ roleName: 'A', mapId: 'm', sourceMode: 'rpg', totalSec: 60, combatSec: 60, exp: 7, kills: 1 });
    assert.equal(t.summarize({ windowKey: '15m', sourceMode: 'idle' }).totals.expPerHrTotal, 6000);
    assert.equal(t.summarize({ windowKey: '15m', sourceMode: 'field' }).totals.kills, 905);
    assert.match(read('mod/mod-analytics.js'), /afk\.busy\(\) \? 'offline' : 'idle'/);
});

test('v6.6.9 背包提醒用完整名稱，同款祝福裝另算一件', () => {
    const inv = [{ uid: 'h', id: 'helm', en: 0, cnt: 3, bless: true }];
    const r = Legion.collectBagHints({
        player: { cls: 'mage', lv: 11, skills: [], eq: {}, inv }, dbSkills: {}, currentSlot: 1, classicMode: false,
        dbItems: { helm: { n: '歐西斯頭盔', type: 'arm', slot: 'helm', ac: 2, req: 'all' } },
        enhanceCap: () => 15, whNoStore: [], skillReqLv: () => 1, isEnabled: () => true, readSlot: () => null,
        fullName: (it) => (it.bless ? '祝福的 ' : '') + '歐西斯頭盔' + (it.cnt > 1 ? '(' + it.cnt + ')' : '')
    });
    assert.equal(r.gear[0].name, '祝福的 歐西斯頭盔');
    assert.match(r.gear[0].key, /true/);
});

test('v6.6.9 手機「主技」在蓄力時改放斷招技，其餘放第 2 格', () => {
    const { e, boss } = fight(false);
    boss.castState = null;
    e.state.targetMobUid = boss.uid;
    assert.equal(AI.getMobileMainSlot(e, Combat), 2);
    boss.castState = { duration: 2, elapsed: 0 };
    assert.equal(AI.getMobileMainSlot(e, Combat), 3);
});

test('v6.6.9 版面：排序鈕在條列模式進工具列、進場時隱藏放置端特效、打王回來不強開日誌', () => {
    assert.match(read('js/10-ui-tabs.js'), /quick\.firstElementChild\.appendChild\(sortWrap\)/);
    assert.match(read('styles/client-shell.css'), /l1-mode-rpg #vfx-layer,\n[^{]*\{\n\s*visibility: hidden/);
    const off = read('core/offline-engine.js');
    assert.match(off, /!isRpgReturn \|\| died \|\| _runErr/);
    assert.match(off, /preciseMin >= 1/);
});
