import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const COMBAT = require('../../rpg/rpg-combat.js');
const COMP_AI = require('../../rpg/rpg-companion-ai.js');

function makeEightClassMercs() {
    return [
        { uid: 'm_knight', kind: 'merc', name: '分身騎士', cls: '騎士', form: '男騎士', attackKind: 'melee', lv: 84, mhp: 2500, meleeDmg: 65, meleeHit: 100, ac: -80 },
        { uid: 'm_mage', kind: 'merc', name: '分身法師', cls: '法師', form: '女法師', attackKind: 'mage', lv: 84, mhp: 1500, int: 32, itemSp: 18, magicDmg: 15, canHeal: true, atkRange: 4.8 },
        { uid: 'm_elf', kind: 'merc', name: '分身妖精', cls: '妖精', form: '女妖精', attackKind: 'ranged', lv: 84, mhp: 1700, rangedDmg: 60, rangedHit: 105, atkRange: 5.5 },
        { uid: 'm_dark', kind: 'merc', name: '分身黑妖', cls: '黑暗妖精', form: '男黑暗妖精', attackKind: 'melee', lv: 84, mhp: 1900, meleeDmg: 75, meleeHit: 105 },
        { uid: 'm_royal', kind: 'merc', name: '分身王族', cls: '王族', form: '王子', attackKind: 'melee', lv: 84, mhp: 2000, meleeDmg: 60, meleeHit: 95 },
        { uid: 'm_dragon', kind: 'merc', name: '分身龍騎', cls: '龍騎士', form: '男龍騎士', attackKind: 'melee', lv: 84, mhp: 2200, meleeDmg: 72, meleeHit: 100 },
        { uid: 'm_illusion', kind: 'merc', name: '分身幻術', cls: '幻術士', form: '女幻術士', attackKind: 'mage', lv: 84, mhp: 1600, int: 30, itemSp: 16, magicDmg: 14, atkRange: 4.6 },
        { uid: 'm_warrior', kind: 'merc', name: '分身戰士', cls: '戰士', form: '男戰士', attackKind: 'melee', lv: 84, mhp: 2600, meleeDmg: 78, meleeHit: 100 }
    ];
}

test('v5.7.0: 八大職業分身傭兵全數觸發各自專屬招牌戰術技與團隊效果', () => {
    const map = MAPS.createBossHallArena('baphomet', 5701);
    const eng = COMBAT.createCombatEngine({
        map,
        iso: ISO,
        runtime: null,
        seed: 5701,
        bossHallConfig: { bossId: 'baphomet', difficulty: 'authentic', formalMode: false },
        playerStats: { name: '隊長', cls: 'royal', lv: 84, mhp: 4000, mmp: 800, meleeDmg: 70, meleeHit: 100, ac: -85 }
    });
    eng.setCompanions(makeEightClassMercs());
    eng.spawnMobs();
    const boss = eng.state.mobs[0];
    boss.hp = boss.maxHp = 500000;
    // 把主角帶到王前開始圍攻
    eng.player.u = boss.u;
    eng.player.v = boss.v + 2.0;
    for (const c of eng.getCompanions()) {
        c.u = boss.u + 1.0;
        c.v = boss.v + 1.0;
        c.classSkillCd = 0.2;
    }
    eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

    const seenClasses = new Set();
    for (let i = 0; i < 240; i++) {
        eng.advance(50);
        for (const ev of eng.drainEvents()) {
            if (ev.type === 'companion_class_skill') seenClasses.add(ev.cls);
        }
    }
    for (const clsKey of COMP_AI.CLASS_KEYS) {
        assert.ok(seenClasses.has(clsKey), `應觸發職業 ${clsKey} 的專屬招牌戰術技（實際觸發：${[...seenClasses].join(', ')}）`);
    }
    // 驗證黑妖破甲、王族戰歌、幻術心靈削弱曾實際生效
    assert.ok(boss.mercArmorBreakUntil > 0 || boss.mindWeakUntil > 0 || eng.state.royalBanner.until > 0, '應留下團隊戰術增益／減益狀態');
});

test('v5.7.0: 黑暗妖精繞背站位與妖精貼王自動風箏拉距', () => {
    const map = MAPS.createBossHallArena('dk', 5702);
    const tgt = { u: 14.5, v: 15.5, hitboxRadius: 0 };
    const player = { u: 14.5, v: 18.5 };
    const darkMerc = { uid: 'd1', kind: 'merc', cls: '黑暗妖精', form: '男黑暗妖精', attackKind: 'melee', slotIdx: 0, atkRange: 1.65 };
    const spot = COMP_AI.resolveClassSiegeSpot(darkMerc, tgt, player, map, (u, v) => map.isWalkable(Math.floor(u), Math.floor(v)), { u: 15, v: 16 });
    // 主角在南側 (v=18.5)，黑妖應繞到王北側 (v < tgt.v)
    assert.ok(spot.v < tgt.v, `黑暗妖精應繞至首領背後（主角 v=${player.v}，王 v=${tgt.v}，黑妖站位 v=${spot.v.toFixed(2)}）`);

    const elfMerc = { uid: 'e1', kind: 'merc', cls: '妖精', form: '女妖精', attackKind: 'ranged', slotIdx: 1, atkRange: 5.5, u: 15.2, v: 16.0 };
    const kite = COMP_AI.computeElfKiteStep(elfMerc, tgt, map, (u, v) => map.isWalkable(Math.floor(u), Math.floor(v)));
    assert.ok(kite, '妖精貼王過近 (<2.6格) 應產生風箏後撤目標點');
    assert.ok(Math.hypot(kite.u - tgt.u, kite.v - tgt.v) >= 4.2, '風箏目標點應拉回 4.2 格以上安全射程');
});

test('v5.7.0: 三條一鍵戰術指令 [Z]集火 / [X]護主 / [C]掩體 即時生效與冷卻守門', () => {
    const map = MAPS.createBossHallArena('antaras', 5703);
    const eng = COMBAT.createCombatEngine({
        map,
        iso: ISO,
        runtime: null,
        seed: 5703,
        bossHallConfig: { bossId: 'antaras', difficulty: 'authentic', formalMode: false },
        playerStats: { name: '王族', cls: 'royal', lv: 84, mhp: 3000, mmp: 600, meleeDmg: 65, meleeHit: 95, ac: -80 }
    });
    eng.setCompanions(makeEightClassMercs().slice(0, 4));
    eng.spawnMobs();
    eng.player.u = 16;
    eng.player.v = 19;
    eng.player.hp = 2000;
    for (const c of eng.getCompanions()) {
        c.u = 16;
        c.v = 19;
        c.hp = Math.floor(c.mhp * 0.7);
        c.classSkillCd = 10.0;
    }

    // 1. [Z] 集火強攻：冷卻減半、狀態啟動、重按拒發
    const zRes = eng.dispatchCommand({ type: 'squad_order', orderId: 'focus_burst' });
    assert.equal(zRes.ok, true);
    assert.ok(eng.getCompanions()[0].classSkillCd <= 5.1, '集火強攻應立即縮短職業技冷卻 50%');
    const zDup = eng.dispatchCommand({ type: 'squad_order', orderId: 'focus_burst' });
    assert.equal(zDup.ok, false);
    assert.equal(zDup.reason, 'cooldown');

    // 2. [X] 護主防守：騎士嘲諷＋法師為主角套聖結界
    const xRes = eng.dispatchCommand({ type: 'squad_order', orderId: 'guard_leader' });
    assert.equal(xRes.ok, true);
    const knight = eng.getCompanions().find((c) => c.uid === 'm_knight');
    assert.ok(knight.tauntUntil > eng.state.simTimeSec + 4, '護主防守應令騎士立即嘲諷');
    assert.ok(eng.player.mercBarrierUntil > eng.state.simTimeSec + 3, '護主防守應令法師為主角套上聖結界');

    // 3. [C] 掩體保命：立即回復 8% HP 且全隊朝掩體柱移動
    const hpBefore = eng.player.hp;
    const cRes = eng.dispatchCommand({ type: 'squad_order', orderId: 'hold_cover' });
    assert.equal(cRes.ok, true);
    assert.ok(eng.player.hp > hpBefore, '掩體保命指令應立即回復主角生命');
    const tac = eng.getTacticalState();
    assert.equal(tac.squadOrder.activeId, 'hold_cover');
    assert.ok(tac.squadOrder.remainingSec > 5.0);
});

test('v5.7.0: rpg-companion-ai.js 零 Emoji、零台灣禁用詞與模組行數守門', () => {
    const src = readFileSync('rpg/rpg-companion-ai.js', 'utf8');
    assert.equal(/\p{Extended_Pictographic}/u.test(src), false, 'rpg-companion-ai.js 不可含 Emoji');
    assert.doesNotMatch(src, /坯子|單抽|裸衝|概率|默認|詞條|拉滿|信息|界面/); // lint-allow-forbidden

    assert.ok(readFileSync('rpg/rpg-scene.js', 'utf8').split(/\r?\n/).length <= 1400);
    assert.ok(readFileSync('rpg/rpg-scene-hud.js', 'utf8').split(/\r?\n/).length <= 2200);
});
