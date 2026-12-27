import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const iso = require('../../rpg/iso-math.js');
const mapProto = require('../../rpg/map-prototype.js');
const bossHall = require('../../rpg/rpg-boss-hall.js');
const combat = require('../../rpg/rpg-combat.js');

const ALL_CLASSES = ['royal', 'knight', 'elf', 'mage', 'dark', 'dragon', 'illusion', 'warrior'];

function loadDbSkills() {
    const code = fs.readFileSync('js/00-data.js', 'utf8');
    const ctx = { window: {}, console };
    vm.runInNewContext(code + '\nthis.__SKILLS = DB.skills;', ctx);
    return ctx.__SKILLS;
}

function makeHallEngine(cls = 'royal', withComps = true) {
    const map = mapProto.createBossHallArena('antaras');
    const eng = combat.createCombatEngine({
        iso,
        map,
        bossHallApi: bossHall,
        playerStats: {
            cls,
            lv: 84,
            name: '測試角色',
            hp: 2400,
            maxHp: 2400,
            mp: 600,
            maxMp: 600,
            meleeDmg: 85,
            extraDmg: 25,
            weaponMin: 18,
            weaponMax: 24,
            hitRate: 120,
            ac: -95,
            mr: 110,
            int: 35,
            itemSp: 28,
            magicDmg: 15,
            magicCrit: 25,
            magicCritDmg: 65,
            attackIntervalSec: 0.32
        },
        seed: 20260412
    });
    eng.setMap(map, null, { bossId: 'antaras', difficulty: 'authentic', formalMode: false });
    if (withComps) {
        eng.setCompanions([
            { uid: 'c1', name: '分身騎士', kind: 'merc', cls: 'knight', hp: 1800, maxHp: 1800, meleeDmg: 60, extraDmg: 15, weaponMax: 20 },
            { uid: 'c2', name: '分身妖精', kind: 'merc', cls: 'elf', hp: 1400, maxHp: 1400, meleeDmg: 55, extraDmg: 12, weaponMax: 18 },
            { uid: 'c3', name: '分身法師', kind: 'merc', cls: 'mage', hp: 1100, maxHp: 1100, meleeDmg: 45, extraDmg: 10, weaponMax: 14 }
        ]);
    }
    return eng;
}

test('v4.12.0: 全 8 大職業終極奧義完整定義且 100% 對應 js/00-data.js DB.skills 真實鍵值', () => {
    const dbSkills = loadDbSkills();
    for (const cls of ALL_CLASSES) {
        const ult = combat.CLASS_ULTIMATES[cls];
        assert.ok(ult, `缺少職業 ${cls} 的終極奧義定義`);
        assert.ok(dbSkills[ult.id], `職業 ${cls} 奧義鍵 ${ult.id} 不存在於 DB.skills`);
        assert.ok(ult.partMult >= 2.2, `${cls} 破部位倍率應 >= 2.2`);
        assert.ok(ult.staggerSec >= 3.0, `${cls} 強制破綻秒數應 >= 3.0`);
        assert.equal(combat.getUltimateForClass(cls).id, ult.id);
    }
});

test('v4.12.0: 連攜能量由普攻與傭兵攻擊累積至 100 並發出 synergy_ready，liveSyncMode 禁直接補能', () => {
    const eng = makeHallEngine('royal', true);
    const boss = eng.state.mobs.find((m) => m.role === 'boss');
    assert.ok(boss);
    boss.hp = boss.maxHp = 200000;

    // 能量未滿時拒發
    const rLow = eng.dispatchCommand({ type: 'cast_synergy_ultimate' });
    assert.equal(rLow.ok, false);
    assert.equal(rLow.reason, 'not_enough_energy');

    // 透過真實傷害累積連攜能量至 100
    eng.drainEvents();
    for (let i = 0; i < 32; i++) {
        eng.damageMob(boss, 50, { sourceUid: 'player', hit: true, crit: false });
    }
    const tac = eng.getTacticalState();
    assert.equal(tac.synergy.energy, 100);
    assert.equal(tac.synergy.ready, true);
    const evs = eng.drainEvents();
    assert.ok(evs.some((e) => e.type === 'synergy_ready'), '滿 100 應發出 synergy_ready 事件');

    // liveSyncMode 下禁止 grant_synergy_energy 作弊指令
    eng.setLiveSyncMode(true);
    const cheatRes = eng.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
    assert.equal(cheatRes.ok, false);
    assert.equal(cheatRes.reason, 'forbidden_in_live_sync');
});

test('v4.12.0: 全 8 大職業實戰釋放 [R] 終極奧義＋全員合擊、強斷詠唱並高速打破部位', () => {
    for (const cls of ALL_CLASSES) {
        const eng = makeHallEngine(cls, true);
        const boss = eng.state.mobs.find((m) => m.role === 'boss');
        boss.hp = boss.maxHp = 120000;
        boss.castState = { skn: '毒氣風暴', duration: 2.0, elapsed: 0.5, castU: boss.u, castV: boss.v, radius: 5 };
        if (cls === 'dragon') eng.player.hp = Math.floor(eng.player.mhp * 0.5);

        const gRes = eng.dispatchCommand({ type: 'grant_synergy_energy', amount: 100 });
        assert.equal(gRes.ok, true);
        eng.drainEvents();

        const res = eng.dispatchCommand({ type: 'cast_synergy_ultimate' });
        assert.equal(res.ok, true, `${cls} 釋放奧義失敗: ${JSON.stringify(res)}`);
        assert.equal(res.interrupted, true, `${cls} 應強制打斷蓄力中的首領`);
        assert.ok(res.totalPlayerDmg > 150, `${cls} 主角奧義傷害應具實感（實得 ${res.totalPlayerDmg}）`);
        assert.equal(res.allyCount, 3, `${cls} 3 名存活同伴應全員合擊`);
        assert.ok(res.totalAllyDmg > 150, `${cls} 3 名同伴合擊總傷害應 > 150`);
        assert.ok(res.partDmgAdded > 0, `${cls} 奧義合擊應直接累積大量部位傷害`);

        const evs = eng.drainEvents();
        const castEv = evs.find((e) => e.type === 'synergy_ultimate_cast');
        assert.ok(castEv, `${cls} 應發出 synergy_ultimate_cast 事件`);
        assert.equal(castEv.allyOrigins.length, 3);

        // 檢驗職業獨有戰術機制
        if (cls === 'royal' || cls === 'illusion') {
            assert.ok(eng.state.synergy.auraUntil > eng.state.simTimeSec && eng.state.synergy.auraDmgBonus > 0);
        } else if (cls === 'knight' || cls === 'warrior') {
            assert.ok(eng.state.synergy.auraUntil > eng.state.simTimeSec && eng.state.synergy.auraDrBonus >= 0.25);
        } else if (cls === 'dark') {
            assert.ok(boss.armorBreakUntil > eng.state.simTimeSec, '黑妖奧義應附加破甲易傷');
        } else if (cls === 'dragon') {
            assert.ok(eng.player.hp > Math.floor(eng.player.mhp * 0.5), '龍騎奧義應觸發 15% 最大生命吸血');
        }

        // 釋放後能量歸零且進入 8s 冷卻
        const afterTac = eng.getTacticalState();
        assert.equal(afterTac.synergy.energy, 0);
        assert.ok(afterTac.synergy.cdSec > 7.5);
        const cdRes = eng.dispatchCommand({ type: 'cast_synergy_ultimate' });
        assert.equal(cdRes.ok, false);
        assert.equal(cdRes.reason, 'cooldown');
    }
});

test('v4.12.0: 連戰關間保留最多 50 連攜能量、單王或第一關重置為 0', () => {
    const eng = makeHallEngine('royal', false);
    eng.dispatchCommand({ type: 'grant_synergy_energy', amount: 90 });
    assert.equal(eng.getTacticalState().synergy.energy, 90);

    // 切至連戰第 2 關應保留 50
    const map2 = mapProto.createBossHallArena('fafurion');
    eng.setMap(map2, null, { bossId: 'fafurion', difficulty: 'authentic', formalMode: false, rush: { modeId: 'four_dragons', stageIndex: 1, totalStages: 4 } });
    assert.equal(eng.getTacticalState().synergy.energy, 50);

    // 切回一般單王場歸零
    const map3 = mapProto.createBossHallArena('valakas');
    eng.setMap(map3, null, { bossId: 'valakas', difficulty: 'authentic', formalMode: false });
    assert.equal(eng.getTacticalState().synergy.energy, 0);
});

test('v4.12.0: 結構守門 — 戰術列 [R] 奧義鈕與 VFX 接通、零 Emoji', () => {
    const hudSrc = fs.readFileSync('rpg/rpg-scene-hud.js', 'utf8');
    const vfxSrc = fs.readFileSync('rpg/rpg-scene-vfx.js', 'utf8');
    const sceneSrc = fs.readFileSync('rpg/rpg-scene.js', 'utf8');
    assert.ok(hudSrc.includes('id="rpg-tac-ult"'));
    assert.ok(hudSrc.includes('triggerSynergyUltimateAction'));
    assert.ok(sceneSrc.includes('hud.triggerSynergyUltimateAction()'));
    assert.ok(vfxSrc.includes("ev.type === 'synergy_ultimate_cast'"));
    assert.ok(vfxSrc.includes("fx.kind === 'synergy_beam'"));
    const emojiRe = /[\u{1F300}-\u{1FAFF}]/u;
    assert.equal(emojiRe.test(vfxSrc), false, 'rpg-scene-vfx.js 不可含 Emoji');
});
