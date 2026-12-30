import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const COMBAT = require('../../rpg/rpg-combat.js');

function mkMerc(uid, cls, form, extra = {}) {
    return Object.assign({
        uid, kind: 'merc', name: cls, cls, form, attackKind: cls === '妖精' ? 'ranged' : ((cls === '法師' || cls === '幻術士') ? 'mage' : 'melee'),
        lv: 84, mhp: 5000, meleeDmg: 65, meleeHit: 110, rangedDmg: 60, rangedHit: 110, ac: -85, int: 32, itemSp: 18, magicDmg: 15,
        canHeal: cls === '法師', atkRange: cls === '妖精' ? 5.5 : ((cls === '法師' || cls === '幻術士') ? 4.8 : 1.65)
    }, extra);
}

test('v5.7.1 P0-1: 騎士傭兵打四大龍與吉爾塔斯（1~8人隊伍）60秒內全程正常出手不卡 CHASE', () => {
    const giantBosses = ['antaras', 'fafurion', 'lindvior', 'valakas', 'giltas'];
    const sizes = [1, 2, 4, 6, 8];
    for (const bossId of giantBosses) {
        for (const n of sizes) {
            const map = MAPS.createBossHallArena(bossId, 5710 + n);
            const eng = COMBAT.createCombatEngine({
                map, iso: ISO, runtime: null, seed: 5710 + n,
                bossHallConfig: { bossId, difficulty: 'authentic', formalMode: false },
                playerStats: { name: '隊長', cls: 'royal', lv: 84, mhp: 90000, mmp: 1000, meleeDmg: 60, meleeHit: 100, ac: -90 }
            });
            const roster = [mkMerc('k0', '騎士', '男騎士')];
            for (let i = 1; i < n; i++) roster.push(mkMerc('m' + i, i % 2 ? '法師' : '妖精', i % 2 ? '女法師' : '女妖精'));
            eng.setCompanions(roster);
            eng.spawnMobs();
            const boss = eng.state.mobs[0];
            boss.hp = boss.maxHp = 1e8;
            eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });
            let kStrikes = 0;
            for (let step = 0; step < 1200; step++) {
                eng.advance(50);
                for (const ev of eng.drainEvents()) {
                    if (ev.type === 'companion_attack' && ev.compUid === 'k0') kStrikes++;
                }
            }
            assert.ok(kStrikes >= 25, `${bossId} (${n}人隊) 騎士 60 秒出手應 >= 25 次（實得 ${kStrikes}）`);
        }
    }
});

test('v5.7.1 P1-2 & P1-3: 法師自動套聖結界（不靠按 [X]）且王族戰歌真正提升主角與同伴實傷', () => {
    const map = MAPS.createBossHallArena('dk', 5712);
    const eng = COMBAT.createCombatEngine({
        map, iso: ISO, runtime: null, seed: 5712,
        bossHallConfig: { bossId: 'dk', difficulty: 'authentic', formalMode: false },
        playerStats: { name: '隊長', cls: 'royal', lv: 84, mhp: 4000, mmp: 800, meleeDmg: 60, meleeHit: 110, ac: -85 }
    });
    eng.setCompanions([mkMerc('m_mage', '法師', '女法師')]);
    eng.spawnMobs();
    const boss = eng.state.mobs[0];
    boss.hp = boss.maxHp = 1e7;
    eng.player.u = boss.u; eng.player.v = boss.v + 1.5;
    eng.player.hp = 1000; // 25% 殘血
    eng.getCompanions()[0].u = boss.u + 1.5; eng.getCompanions()[0].v = boss.v + 2.0;
    eng.getCompanions()[0].classSkillCd = 0.1;
    eng.getCompanions()[0].healCd = 99; // 強制進聖結界判斷
    eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

    let barrierCast = false;
    for (let i = 0; i < 80 && !barrierCast; i++) {
        eng.advance(50);
        for (const ev of eng.drainEvents()) {
            if (ev.type === 'companion_class_skill' && ev.skillName === '聖結界') barrierCast = true;
        }
    }
    assert.equal(barrierCast, true, '主角殘血時法師無需先按 [X] 即應自動施放聖結界');
    assert.ok(eng.player.mercBarrierUntil > eng.state.simTimeSec, 'player.mercBarrierUntil 應正確初始化並生效');

    // P1-3 王族戰歌實傷對照（無戰歌 vs 戰歌 +500 傷）
    function runWithBanner(extraDmg) {
        const m2 = MAPS.createBossHallArena('dk', 5713);
        const e2 = COMBAT.createCombatEngine({
            map: m2, iso: ISO, runtime: null, seed: 5713,
            bossHallConfig: { bossId: 'dk', difficulty: 'authentic', formalMode: false },
            playerStats: { name: '隊長', cls: 'royal', lv: 84, mhp: 9000, mmp: 800, meleeDmg: 60, meleeHit: 120, ac: -90 }
        });
        e2.setCompanions([mkMerc('k1', '騎士', '男騎士')]);
        e2.spawnMobs();
        const b2 = e2.state.mobs[0];
        b2.hp = b2.maxHp = 1e7;
        e2.player.u = b2.u; e2.player.v = b2.v + 1.3;
        e2.getCompanions()[0].u = b2.u + 1.0; e2.getCompanions()[0].v = b2.v + 1.0;
        e2.getCompanions()[0].classSkillCd = 999;
        if (extraDmg > 0) e2.state.royalBanner = { until: 999, extraDmg, hitBonus: 50 };
        e2.dispatchCommand({ type: 'select_mob', mobUid: b2.uid });
        let pSum = 0, cSum = 0;
        for (let i = 0; i < 160; i++) {
            e2.advance(50);
            for (const ev of e2.drainEvents()) {
                if (ev.type === 'damage_number' && ev.target === 'mob' && ev.hit) {
                    if (ev.sourceUid === 'player') pSum += ev.dmg;
                    else cSum += ev.dmg;
                }
            }
        }
        return { pSum, cSum };
    }
    const base = runWithBanner(0);
    const buffed = runWithBanner(500);
    assert.ok(buffed.pSum > base.pSum * 3, `王族戰歌應顯著提高主角傷害（${base.pSum} → ${buffed.pSum}）`);
    assert.ok(buffed.cSum > base.cSum * 3, `王族戰歌應顯著提高同伴傷害（${base.cSum} → ${buffed.cSum}）`);
});

test('v5.7.1 P1-4 & P1-5 & P1-7 & P2: 熱鍵1防暈眩與反傷停手、黑妖繞背、騎士真暈眩、龍騎倒地不吸血、[C]照常補血、切圖清殘留', () => {
    const map = MAPS.createBossHallArena('kurt', 5714);
    const eng = COMBAT.createCombatEngine({
        map, iso: ISO, runtime: null, seed: 5714,
        bossHallConfig: { bossId: 'kurt', difficulty: 'authentic', formalMode: false },
        playerStats: { name: '隊長', cls: 'royal', lv: 84, mhp: 9000, mmp: 800, meleeDmg: 80, meleeHit: 120, ac: -90 }
    });
    eng.setCompanions([mkMerc('d1', '黑暗妖精', '男黑暗妖精'), mkMerc('m1', '法師', '女法師'), mkMerc('dr1', '龍騎士', '男龍騎士')]);
    eng.spawnMobs();
    const boss = eng.state.mobs[0];
    boss.hp = boss.maxHp = 1e7;
    eng.player.u = boss.u; eng.player.v = boss.v + 1.4;
    eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

    // P1-4a: 暈眩中連按熱鍵 1 絕不出刀
    eng.player.stunUntil = eng.state.simTimeSec + 3.0;
    eng.drainEvents();
    for (let i = 0; i < 6; i++) {
        eng.dispatchCommand({ type: 'use_hotbar', slot: 1 });
        eng.advance(50);
    }
    const stunnedHits = eng.drainEvents().filter((e) => e.type === 'player_attack');
    assert.equal(stunnedHits.length, 0, '暈眩期間按熱鍵 1 絕不可繞過暈眩出刀');

    // P1-4b: 克特架勢反傷期間按熱鍵 1 立刻停手
    eng.player.stunUntil = 0;
    boss.guardUntil = eng.state.simTimeSec + 5.0;
    const stopRes = eng.dispatchCommand({ type: 'use_hotbar', slot: 1 });
    assert.equal(stopRes.autoAttack, false, '反傷架勢期間按熱鍵 1 應立即停手');
    assert.equal(stopRes.stoppedForReflect, true);
    boss.guardUntil = 0;
    eng.dispatchCommand({ type: 'use_hotbar', slot: 1 });

    // P1-5: 黑暗妖精繞背實測（30 秒內背側佔比 >= 40%）
    const dark = eng.getCompanions().find((c) => c.uid === 'd1');
    dark.u = boss.u; dark.v = boss.v + 1.4; // 故意放正面起手
    let backTicks = 0;
    for (let i = 0; i < 300; i++) {
        eng.advance(50);
        eng.drainEvents();
        const px = eng.player.u - boss.u, py = eng.player.v - boss.v;
        const dx = dark.u - boss.u, dy = dark.v - boss.v;
        const dot = (px * dx + py * dy) / (Math.hypot(px, py) * Math.hypot(dx, dy) || 1);
        if (dot < -0.15) backTicks++;
    }
    assert.ok(backTicks / 300 >= 0.4, `黑暗妖精應主動繞至首領背後（背側佔比 ${((backTicks / 300) * 100).toFixed(1)}%）`);

    // P2: [C] 掩體保命期間法師仍照常補血
    eng.player.hp = Math.floor(eng.player.mhp * 0.4);
    const mage = eng.getCompanions().find((c) => c.uid === 'm1');
    mage.healCd = 0;
    mage.u = eng.player.u + 1; mage.v = eng.player.v + 1;
    eng.dispatchCommand({ type: 'squad_order', orderId: 'hold_cover' });
    let healedDuringCover = false;
    for (let i = 0; i < 20 && !healedDuringCover; i++) {
        eng.advance(50);
        if (eng.drainEvents().some((e) => e.type === 'companion_heal')) healedDuringCover = true;
    }
    assert.equal(healedDuringCover, true, '[C] 掩體保命期間法師應照常治療低血隊友');

    // P2: setMap 切圖後徹底清空 squadOrder 冷卻、royalBanner 與 mercBarrierUntil
    eng.setMap(MAPS.createBossHallArena('baphomet', 5715), 1, { bossId: 'baphomet', difficulty: 'practice', formalMode: false });
    const tacAfter = eng.getTacticalState();
    assert.equal(tacAfter.squadOrder.activeId, null);
    assert.equal(tacAfter.squadOrder.cds.hold_cover, 0);
    assert.equal(eng.player.mercBarrierUntil, 0);
    assert.equal(eng.state.royalBanner.until, 0);
});

test('v5.7.1 P1-1 & P1-6: 整包還原壓縮白名單對齊真實鍵名且吉爾塔斯／黑長者掩體柱背後皆有真實可躲格', () => {
    const saveSrc = readFileSync('core/save-engine.js', 'utf8');
    assert.match(saveSrc, /RESTORE_LZ_WHITELIST\s*=\s*\/\^\(lineage_idle_save_\|fb5_pet_roster\|lineage_idle_warehouse\|fb5_clan_state_v1\)\//, '白名單須對齊真實主存檔鍵名');
    assert.doesNotMatch(saveSrc, /val\.length > 512.*LZString\.compressToUTF16/, '不得存在無白名單之明文壓縮後備');

    // P1-6: 驗證吉爾塔斯與黑長者的所有 terrainCover 柱背後皆存在至少 1 格真實可行走掩體格
    for (const bid of ['giltas', 'blackelder', 'elder']) {
        const arena = MAPS.createBossHallArena(bid, 5716);
        const boss = arena.altarCenter;
        const coverPillars = arena.coverPillars.filter((p) => p && p.terrainCover);
        assert.ok(coverPillars.length >= 4, `${bid} 應有 4 座可躲掩體柱`);
        let usable = 0;
        for (const p of coverPillars) {
            const ang = Math.atan2(p.v - boss.v, p.u - boss.u);
            let foundBehind = false;
            for (const r of [1.5, 2.0, 2.5]) {
                const su = Math.floor(p.u + Math.cos(ang) * r);
                const sv = Math.floor(p.v + Math.sin(ang) * r);
                if (arena.isWalkable(su, sv)) { foundBehind = true; break; }
            }
            if (foundBehind) usable++;
        }
        assert.equal(usable, coverPillars.length, `${bid} 全部 ${coverPillars.length} 座 terrainCover 掩體柱背後皆須存在可行走掩體格（僅 ${usable} 座有效）`);
    }
});
