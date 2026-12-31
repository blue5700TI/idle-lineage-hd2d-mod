import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const CompAI = require(join(ROOT, 'rpg', 'rpg-companion-ai.js'));
const Combat = require(join(ROOT, 'rpg', 'rpg-combat.js'));
const MapProto = require(join(ROOT, 'rpg', 'map-prototype.js'));
const SandboxRules = require(join(ROOT, 'mod', 'mod-sandbox-rules.js'));

function makeMemStorage(seed) {
    const map = new Map(Object.entries(seed || {}));
    return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { map.set(String(k), String(v)); },
        removeItem(k) { map.delete(String(k)); }
    };
}

test('v6.4.1 小隊戰術陣型（真引擎回歸）：陣亡可切陣、非法型別防護、RULE_PARITY 移速 1.0x 與巨型王法系不卡 CHASE', () => {
    assert.deepEqual(CompAI.SQUAD_FORMATION_ORDER, ['iron_guard', 'break_burst', 'agile_kite']);
    assert.equal(CompAI.getNextFormationId('iron_guard'), 'break_burst');
    assert.equal(CompAI.getNextFormationId('break_burst'), 'agile_kite');
    assert.equal(CompAI.getNextFormationId('agile_kite'), 'iron_guard');
    assert.equal(CompAI.normalizeFormationId(['agile_kite']), 'iron_guard');
    assert.equal(CompAI.normalizeFormationId({ toString: null }), 'iron_guard');

    // 持久化與 storage 拋錯安全降級
    const mem = makeMemStorage();
    CompAI.saveFormation('agile_kite', mem);
    assert.equal(CompAI.loadSavedFormation(mem), 'agile_kite');
    const brokenStore = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('QuotaExceeded'); } };
    assert.equal(CompAI.loadSavedFormation(brokenStore), 'iron_guard');
    assert.equal(CompAI.trySaveFormation('iron_guard', brokenStore), false, '即使為預設陣型 iron_guard，storage 寫入失敗時 trySaveFormation 必回傳 false');
    assert.equal(CompAI.trySaveFormation('iron_guard', mem), true);
    assert.equal(SandboxRules.isGameStateKey(CompAI.FORMATION_STORAGE_KEY), true);

    // P1-5：巨型王（吉爾塔斯 hitboxRadius=3.6）＋法師（atkRange=4.8）在靈活風箏下，退到射程內後不再卡 CHASE
    const mageComp = { kind: 'merc', cls: 'mage', form: '法師', attackKind: 'mage', u: 13.4, v: 10.0, atkRange: 4.8, slotIdx: 1 };
    const giltas = { u: 10.0, v: 10.0, hitboxRadius: 3.6 };
    const stepAt34 = CompAI.computeElfKiteStep(mageComp, giltas, null, () => true, 'agile_kite');
    assert.ok(stepAt34, '貼近巨型王（3.4 格）時可微退');
    const afterDist = Math.hypot(stepAt34.u - giltas.u, stepAt34.v - giltas.v);
    const mageAfter = { ...mageComp, u: stepAt34.u, v: stepAt34.v };
    assert.equal(CompAI.computeElfKiteStep(mageAfter, giltas, null, () => true, 'agile_kite'), null, '退至目標安全圈後須停止微退進入穩定攻擊，不可無限卡 CHASE');
    assert.ok(afterDist <= Math.max(3.6, 4.8), '安全圈必在 reachTo 真實射程 Math.max(3.6, 4.8) 內');

    // 真引擎驗證：非法型別拒收、RULE_PARITY 零隱藏攻防／移速加成、P0-2 陣亡狀態仍可切陣型
    const map = MapProto.createBossHallArena('baphomet');
    const engine = Combat.createCombatEngine({ map });
    engine.setCompanions([{ uid: 'm1', kind: 'merc', cls: 'mage', form: '法師', name: '分身法師', lv: 75, hp: 1500, mhp: 1500, dmg: 60, ac: -40, speed: 5.0, atkRange: 5.5, attackKind: 'mage' }]);
    const beforeDmg = engine.state.companions[0].dmg;
    const beforeAc = engine.state.companions[0].ac;

    assert.equal(engine.dispatchCommand({ type: 'set_squad_formation', formationId: 'constructor' }).ok, false);
    assert.equal(engine.dispatchCommand({ type: 'set_squad_formation', formationId: ['agile_kite'] }).ok, false);
    assert.equal(engine.dispatchCommand({ type: 'set_squad_formation', formationId: { toString: null } }).ok, false);

    // P0-2：主角陣亡時仍必須允許切換陣型（供敗退戰報「切陣型再戰」使用）
    engine.player.dead = true;
    engine.player.hp = 0;
    const rDeadSwitch = engine.dispatchCommand({ type: 'set_squad_formation', formationId: 'agile_kite', transient: true });
    assert.equal(rDeadSwitch.ok, true, '主角陣亡狀態下仍應允許 set_squad_formation');
    assert.equal(engine.getTacticalState().squadFormation, 'agile_kite');
    assert.equal(engine.state.companions[0].dmg, beforeDmg, 'RULE_PARITY：切換陣型絕不偷加攻擊力');
    assert.equal(engine.state.companions[0].ac, beforeAc, 'RULE_PARITY：切換陣型絕不偷加防禦力');
});

test('v6.4.1 真引擎 P0-1 bossHpPct（讀真實 maxHp）：殘血 10% 陣亡正確寫入 failReport.bossHpPct', () => {
    const map = MapProto.createBossHallArena('baphomet');
    const engine = Combat.createCombatEngine({ map });
    engine.spawnMobs(map.spawns);
    engine.configureBossHall({ bossId: 'baphomet', difficulty: 'practice', formalMode: false });
    const boss = engine.state.mobs.find((m) => m && m.role === 'boss');
    assert.ok(boss && boss.maxHp > 0, '場上應有具真實 maxHp 之首領');

    // 將王壓到 10% 血，讓主角瀕死被王擊殺觸發真實 boss_hall_failed
    boss.hp = Math.max(1, Math.floor(boss.maxHp * 0.10));
    engine.player.u = boss.u + 1.0;
    engine.player.v = boss.v;
    engine.player.hp = 1;
    engine.player.potions = 0;
    engine.drainEvents();

    let failReport = null;
    for (let i = 0; i < 120 && !failReport; i++) {
        engine.advance(100);
        const evs = engine.drainEvents();
        const fEv = evs.find((e) => e && e.type === 'boss_hall_failed');
        if (fEv) failReport = fEv.report;
    }
    assert.ok(failReport, '應觸發真實 boss_hall_failed 敗退戰報');
    assert.equal(failReport.bossHpPct, 10, 'failReport.bossHpPct 應以真實 maxHp 正確計算為 10%');
});

test('v6.4.1 戰報敗因與亮點白話診斷：真實 playerCastHitsTaken、全王斷招、排除主角重傷、單人不推切陣與畸形數值防護', () => {
    // P1-1：通用全 10 王之 playerCastHitsTaken 觸發 aoe_heavy
    const dCast = CompAI.diagnoseBattleReport({
        outcome: 'defeat',
        bossId: 'valakas',
        mechanics: { playerCastHitsTaken: 4 },
        members: [
            { uid: 'player', isPlayer: true, damageTaken: 3000, interrupts: 0, dodges: 0, downedCount: 1 },
            { uid: 'm1', damageTaken: 1000, interrupts: 0, dodges: 0, downedCount: 0 }
        ]
    }, 'iron_guard');
    assert.equal(dCast.code, 'aoe_heavy');
    assert.equal(dCast.suggestedFormation, 'agile_kite');
    assert.equal(dCast.canSwitchFormation, true);

    // P1-2：安塔瑞斯斷招 3 次（記在 members[].interrupts，channelInterrupts 為 0）絕不可誤報「斷招 0 次」
    const dAntaras = CompAI.diagnoseBattleReport({
        outcome: 'defeat',
        bossId: 'antaras',
        bossHpPct: 60,
        mechanics: { channelReleased: 2, channelInterrupts: 0 },
        members: [{ uid: 'player', isPlayer: true, interrupts: 3, dodges: 1, downedCount: 1, damageTaken: 1200 }]
    }, 'iron_guard');
    assert.equal(dAntaras, null, '實際已斷招 3 次時不可誤報 missed_interrupt');

    // P1-3：單一傭兵倒地 1 次＋主角陣亡 1 次 → 夥伴重傷為 1 次，不可誤寫 2 次
    const dOneDown = CompAI.diagnoseBattleReport({
        outcome: 'defeat',
        bossId: 'baphomet',
        bossHpPct: 65,
        members: [
            { uid: 'player', isPlayer: true, damageTaken: 1000, downedCount: 1 },
            { uid: 'm1', damageTaken: 1000, downedCount: 1 }
        ]
    }, 'break_burst');
    assert.equal(dOneDown, null, '單一傭兵倒地 1 次不應誤算主角死亡為夥伴 2 次重傷');

    // 單人（無傭兵）不建議切換小隊陣型
    const dSolo = CompAI.diagnoseBattleReport({
        outcome: 'defeat',
        bossId: 'baphomet',
        bossHpPct: 0.4,
        members: [{ uid: 'player', isPlayer: true, damageTaken: 1000, downedCount: 1 }]
    }, 'iron_guard');
    assert.equal(dSolo.code, 'close_call', '0.4% 殘血應進位為 1% 而非捨成 0');
    assert.ok(dSolo.headline.includes('1%'));
    assert.equal(dSolo.canSwitchFormation, false, '無傭兵時不可建議切換小隊陣型');

    // 畸形數值（負數、Infinity、NaN、{toString:null}）防護：不拋錯、不輸出 NaN/Infinity
    const dPoison = CompAI.diagnoseBattleReport({
        outcome: 'defeat',
        bossHpPct: Infinity,
        mechanics: { playerCastHitsTaken: -5, channelReleased: { toString: null } },
        members: [
            { uid: 'player', isPlayer: true, damageTaken: -100, downedCount: NaN },
            { uid: 'm1', damageTaken: Infinity, downedCount: 3 }
        ]
    }, 'break_burst');
    assert.ok(dPoison && !JSON.stringify(dPoison).includes('NaN') && !JSON.stringify(dPoison).includes('Infinity'));
});

test('v6.4.1 UI 接線與彈窗守衛：HUD 彈窗攔截、4 欄樣式、戰報切陣型防連點重入', () => {
    // handleOrderBarClick 在彈窗開啟時必回傳 false 不派送命令
    let dispatched = 0;
    const fakeEv = { target: { closest: (sel) => (sel === '[data-squad-formation]' ? { disabled: false, blur() {} } : null) } };
    const fakeEng = { state: { squadFormation: 'iron_guard' }, dispatchCommand() { dispatched++; return { ok: true }; } };
    assert.equal(CompAI.handleOrderBarClick(fakeEv, fakeEng, null, null, null, () => true), false);
    assert.equal(dispatched, 0, '彈窗開啟時不可觸發陣型切換');
    assert.equal(CompAI.handleOrderBarClick(fakeEv, fakeEng, null, null, null, () => false), true);
    assert.equal(dispatched, 1);

    const cssSrc = readFileSync(join(ROOT, 'styles', 'rpg-scene.css'), 'utf8');
    const repSrc = readFileSync(join(ROOT, 'rpg', 'rpg-scene-report.js'), 'utf8');
    assert.match(cssSrc, /#rpg-order-bar\{[^}]*repeat\(4,/, '#rpg-order-bar 應為 4 欄對齊不折行');
    assert.match(repSrc, /retryBusy/, '戰報再戰與切陣型再戰應具防連點重入保護');
});
