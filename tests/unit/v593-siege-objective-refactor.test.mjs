import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const maps = require('../../rpg/map-prototype.js');
const iso = require('../../rpg/iso-math.js');
const combat = require('../../rpg/rpg-combat.js');
const bossHall = require('../../rpg/rpg-boss-hall.js');
const siegeApi = require('../../rpg/rpg-siege-defense.js');

function makeMercTeam(count) {
    const roster = [
        { uid: 'm_knight', stableId: 'm_knight', kind: 'merc', cls: 'knight', name: '血盟騎士', lv: 82, mhp: 4200, hp: 4200, ac: -75, dr: 18, meleeDmg: 58, meleeHit: 82 },
        { uid: 'm_elf', stableId: 'm_elf', kind: 'merc', cls: 'elf', name: '精靈神射', lv: 82, mhp: 2900, hp: 2900, ac: -62, dr: 12, rangedDmg: 62, rangedHit: 88, attackKind: 'ranged', atkRange: 6.2 },
        { uid: 'm_mage', stableId: 'm_mage', kind: 'merc', cls: 'mage', name: '大法師', lv: 82, mhp: 2400, hp: 2400, ac: -55, dr: 10, magicDmg: 68, attackKind: 'mage', atkRange: 5.5, canHeal: true, healPower: 380 },
        { uid: 'm_de', stableId: 'm_de', kind: 'merc', cls: 'darkelf', name: '暗影刺客', lv: 82, mhp: 3200, hp: 3200, ac: -68, dr: 14, meleeDmg: 72, meleeHit: 86 },
        { uid: 'm_dk', stableId: 'm_dk', kind: 'merc', cls: 'dragonknight', name: '屠龍騎士', lv: 82, mhp: 3600, hp: 3600, ac: -70, dr: 15, meleeDmg: 68, meleeHit: 84 },
        { uid: 'm_war', stableId: 'm_war', kind: 'merc', cls: 'warrior', name: '狂戰士', lv: 82, mhp: 4600, hp: 4600, ac: -72, dr: 18, meleeDmg: 66, meleeHit: 82 },
        { uid: 'm_ill', stableId: 'm_ill', kind: 'merc', cls: 'illusionist', name: '幻術師', lv: 82, mhp: 2600, hp: 2600, ac: -58, dr: 11, magicDmg: 62, attackKind: 'mage', atkRange: 5.2 }
    ];
    return roster.slice(0, count).map((c) => Object.assign({}, c));
}

function createSiegeEngine(seed, mercCount, difficulty = 'practice') {
    const siegeMap = maps.createBossHallArena('kent_siege', seed);
    const eng = combat.createCombatEngine({
        map: siegeMap,
        iso,
        bossHall,
        siegeApi,
        runtime: null,
        bossHallConfig: { bossId: 'kent_siege', difficulty, formalMode: false },
        seed,
        playerPreset: { name: '亞丁王族', cls: 'royal', lv: 84, mhp: 5500, mmp: 1400, ac: -80, dr: 22, meleeDmg: 70, meleeHit: 90 }
    });
    eng.setCompanions(makeMercTeam(mercCount));
    eng.spawnMobs();
    return eng;
}

test('v5.9.3 P0：關閉自動戰鬥且取消選敵，3/7 傭兵皆須於 1 秒內自主鎖敵追擊，且絕不偷開主角自動戰鬥', () => {
    for (const mercCount of [3, 7]) {
        const eng = createSiegeEngine(59300 + mercCount, mercCount, 'authentic');
        eng.setAutoCombat(false);
        eng.dispatchCommand({ type: 'cancel' });
        // 將主角與全隊停於遠端東南防線，製造與西北／東北門超過 14 格距離
        eng.player.u = 23.0;
        eng.player.v = 23.0;
        eng.player.prevU = 23.0;
        eng.player.prevV = 23.0;
        const startPlayerU = eng.player.u;
        const startPlayerV = eng.player.v;
        for (const c of eng.state.companions) {
            c.u = 22.5;
            c.v = 22.5;
            c.prevU = 22.5;
            c.prevV = 22.5;
        }
        eng.drainEvents();

        // 推進剛好 1.0 秒（20 步 × 50ms）
        let firstAcquireSec = null;
        for (let i = 0; i < 20; i++) {
            eng.advance(50);
            const acquiredAll = eng.state.companions.every((c) => !!c.targetMobUid && (c.state === combat.COMPANION_STATES.CHASE || c.state === combat.COMPANION_STATES.ATTACK));
            if (acquiredAll && firstAcquireSec === null) {
                firstAcquireSec = +(eng.state.simTimeSec).toFixed(2);
            }
        }

        assert.ok(firstAcquireSec !== null && firstAcquireSec <= 1.0, `${mercCount} 傭兵應於 1 秒內全部鎖定攻塔敵軍（實測=${firstAcquireSec}）`);
        assert.equal(eng.state.autoCombat, false, '嚴禁偷偷重新開啟主角 autoCombat');
        assert.equal(eng.state.targetMobUid, null, '主角未主動點怪時應保持未選敵');
        assert.equal(Math.hypot(eng.player.u - startPlayerU, eng.player.v - startPlayerV) < 0.01, true, '主角在手動停機狀態應維持原地不動');

        // 驗證傭兵確實實際往敵軍移動（不被 11.5 格或 7.8 格強拉回主角腳邊）
        const movedCount = eng.state.companions.filter((c) => Math.hypot(c.u - 22.5, c.v - 22.5) > 0.5).length;
        assert.equal(movedCount, mercCount, `${mercCount} 名傭兵皆應實際踏出防線迎擊敵軍`);

        // 繼續推進至 10 秒，確認能實際交火造成傷害並保護守護塔，不會卡死發呆
        let compDmgEvents = 0;
        for (let i = 0; i < 180; i++) {
            eng.advance(50);
            for (const ev of eng.drainEvents()) {
                if (ev.type === 'companion_attack' || ev.type === 'companion_skill') compDmgEvents++;
            }
        }
        assert.ok(compDmgEvents >= mercCount * 2, `${mercCount} 傭兵於 10 秒內應持續交戰攔截敵軍（實測出手=${compDmgEvents}）`);
        assert.equal(eng.state.autoCombat, false, '持續交戰後仍不可偷開主角 autoCombat');
    }
});

test('v5.9.3 P0：手動關閉自動戰鬥下，第 1 波清空後刷出第 2 波時傭兵自動續戰，主角仍維持手動未選敵', () => {
    const eng = createSiegeEngine(59311, 5, 'practice');
    eng.setAutoCombat(false);
    eng.dispatchCommand({ type: 'cancel' });
    eng.player.u = 23.0;
    eng.player.v = 23.0;

    // 瞬間清空第 1 波
    for (const m of eng.state.mobs.slice()) {
        eng.damageMob(m, m.hp + 99999, { hit: true, melee: true });
    }
    eng.drainEvents();
    // 推進 2.6 秒等第 2 波刷出，再推進 0.5 秒確認全隊 1 秒內再度鎖敵
    for (let i = 0; i < 62; i++) eng.advance(50);
    assert.equal(eng.getSiegeState().waveNumber, 2);
    assert.equal(eng.state.autoCombat, false);
    assert.equal(eng.state.targetMobUid, null, '第 2 波刷出時不可在手動模式替主角塞入 targetMobUid');
    assert.equal(eng.state.companions.every((c) => !!c.targetMobUid), true, '第 2 波刷出後 1 秒內全體傭兵應自主鎖敵');
});

test('v5.9.3 P0 指令語意保護：待命（HOLD）、支援（support）與禁止攻擊（allowAttack:false）絕不被自主索敵覆蓋', () => {
    // 1. 全隊手動待命（HOLD）
    const engHold = createSiegeEngine(59321, 3, 'practice');
    engHold.setAutoCombat(false);
    engHold.dispatchCommand({ type: 'cancel' });
    engHold.setTacticMode(combat.TACTIC_MODES.HOLD);
    engHold.drainEvents();
    for (let i = 0; i < 30; i++) engHold.advance(50);
    assert.equal(engHold.state.companions.every((c) => c.targetMobUid === null), true, 'HOLD 待命模式不可被守城自主索敵覆蓋');

    // 2. 個別戰術意圖：m_mage 設為 support、m_elf 設為 allowAttack: false，僅 m_knight 允許出擊
    const engIntent = createSiegeEngine(59322, 3, 'practice');
    engIntent.setAutoCombat(false);
    engIntent.dispatchCommand({ type: 'cancel' });
    engIntent.state.manualTacticOverride = false;
    engIntent.state.tacticProfile.active = true;
    engIntent.state.tacticProfile.memberIntents = {
        m_knight: { order: 'free', allowAttack: true, effectiveActionMode: combat.TACTIC_MODES.ASSIST },
        m_elf: { order: 'hold', allowAttack: false, effectiveActionMode: combat.TACTIC_MODES.HOLD },
        m_mage: { order: 'support', allowAttack: false, allowHeal: true, effectiveActionMode: combat.TACTIC_MODES.GUARD }
    };
    for (let i = 0; i < 20; i++) engIntent.advance(50);
    const byUid = Object.fromEntries(engIntent.state.companions.map((c) => [c.uid, c]));
    assert.ok(byUid.m_knight.targetMobUid, '合法出戰的騎士應自主攔截敵軍');
    assert.equal(byUid.m_elf.targetMobUid, null, '設為 hold / allowAttack:false 的妖精絕不可自主出擊');
    assert.equal(byUid.m_mage.targetMobUid, null, '設為 support 的法師絕不可自主出擊');
});

test('v5.9.3 P1 勝負引擎解耦：競態單次結算、非守城零退化與切圖清理無殘留', () => {
    // 1. 塔毀與末敵死亡競態：合計只結算 1 次
    const engRace = createSiegeEngine(59331, 3, 'practice');
    // 清掉前 2 波直達第 3 波最後 1 隻
    for (let w = 0; w < 2; w++) {
        for (const m of engRace.state.mobs.slice()) engRace.damageMob(m, m.hp + 99999, { hit: true, melee: true });
        for (let i = 0; i < 55; i++) engRace.advance(50);
    }
    const aliveW3 = engRace.state.mobs.filter((m) => m.state !== combat.MOB_STATES.DEAD);
    for (let i = 0; i < aliveW3.length - 1; i++) {
        engRace.damageMob(aliveW3[i], aliveW3[i].hp + 99999, { hit: true, melee: true });
    }
    const lastEnemy = aliveW3[aliveW3.length - 1];
    engRace.drainEvents();

    // 同一刻先摧毀守護塔，再擊殺最後一隻敵軍 → 必須只發 1 次敗退，絕不補發勝利
    engRace.damageSiegeTower(999999, lastEnemy);
    engRace.damageMob(lastEnemy, lastEnemy.hp + 99999, { hit: true, melee: true });
    const raceEvs = engRace.drainEvents();
    const clears = raceEvs.filter((e) => e.type === 'boss_hall_cleared');
    const fails = raceEvs.filter((e) => e.type === 'boss_hall_failed');
    assert.equal(fails.length, 1, '塔毀應只觸發 1 次敗退結算');
    assert.equal(clears.length, 0, '塔毀後擊殺殘敵不可再補發勝利');

    // 2. 守城切換到一般單王殿堂：controller 完整清理、getSiegeState 為 null、非守城索敵零退化
    const bossMap = maps.createBossHallArena('baphomet', 12);
    engRace.setMap(bossMap, undefined, { bossId: 'baphomet', difficulty: 'practice', formalMode: false });
    assert.equal(engRace.getSiegeState(), null, '切出守城後 getSiegeState 必須回到 null');
    assert.equal(engRace.state.objective.mode, 'boss_kill');

    // 非守城模式下把主角放遠處 (> 15 格) 並關閉 autoCombat，傭兵維持原本跟隨主角不越距單飛
    engRace.setAutoCombat(false);
    engRace.dispatchCommand({ type: 'cancel' });
    engRace.player.u = bossMap.spawnPoint.u;
    engRace.player.v = bossMap.spawnPoint.v;
    const bapho = engRace.state.mobs[0];
    if (bapho) {
        bapho.u = Math.max(2, engRace.player.u - 12);
        bapho.v = Math.max(2, engRace.player.v - 12);
    }
    for (let i = 0; i < 10; i++) engRace.advance(50);
    assert.equal(engRace.state.companions.every((c) => c.targetMobUid === null), true, '非守城模式必須維持原有距離規則，不受守城自主索敵影響');
});

test('v5.9.3 P1 架構守門：rpg-combat.js 淨減行數、無肯特硬編碼、三檔與 script 數量守門', () => {
    const combatSrc = readFileSync(join(ROOT, 'rpg/rpg-combat.js'), 'utf8');
    const combatLines = combatSrc.split(/\r?\n/).length;
    assert.ok(combatLines < 6370, `rpg/rpg-combat.js 行數應較 v5.9.2 基準 6370 淨減少（目前=${combatLines}）`);
    assert.equal(combatSrc.includes("'kent_siege'"), false, 'rpg/rpg-combat.js 不應硬編碼 kent_siege');
    assert.equal(combatSrc.includes('肯特守城戰'), false, 'rpg/rpg-combat.js 不應硬編碼 肯特守城戰');
    assert.equal(combatSrc.includes("'kent_tower'"), false, 'rpg/rpg-combat.js 不應硬編碼 kent_tower');

    const siegeSrc = readFileSync(join(ROOT, 'rpg/rpg-siege-defense.js'), 'utf8');
    assert.equal(/\p{Extended_Pictographic}/u.test(siegeSrc), false, 'rpg/rpg-siege-defense.js 嚴禁 Emoji');
    assert.equal(typeof siegeApi.createSiegeObjectiveController, 'function');

    // 三支核心檔行數與 index.html script 數量上限不得放寬
    assert.ok(readFileSync(join(ROOT, 'rpg/rpg-scene.js'), 'utf8').split(/\r?\n/).length <= 1400);
    assert.ok(readFileSync(join(ROOT, 'rpg/rpg-scene-hud.js'), 'utf8').split(/\r?\n/).length <= 2200);
    assert.ok(readFileSync(join(ROOT, 'rpg/rpg-scene-entities.js'), 'utf8').split(/\r?\n/).length <= 1450);
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const scripts = (html.match(/<script\s+src=/gi) || []).length;
    assert.ok(scripts <= 75, `index.html <script src> 不可超過 75（目前=${scripts}）`);
});
