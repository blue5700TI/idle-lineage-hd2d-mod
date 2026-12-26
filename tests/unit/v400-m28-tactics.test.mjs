import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readRpgSceneBundleSource } from './_rpg-scene-source.mjs';

const require = createRequire(import.meta.url);
const MOD_SQUAD_CMD = require('../../mod/mod-squad-cmd.js');

function createMockStorage() {
    const store = new Map();
    return {
        getItem(k) { return store.has(k) ? store.get(k) : null; },
        setItem(k, v) { store.set(k, String(v)); },
        removeItem(k) { store.delete(k); },
        clear() { store.clear(); },
        _raw: store
    };
}

function makeBaseSnapshot(overrides = {}) {
    return {
        leader: { id: 'leader', hp: 1000, mhp: 1000, alive: true, targetMobId: 'mob_1' },
        members: [
            {
                id: 'merc:seed:k1',
                stableId: 'merc:seed:k1',
                kind: 'merc',
                cls: 'knight',
                isFrontline: true,
                hp: 900,
                mhp: 1000,
                mp: 200,
                mmp: 200,
                alive: true,
                downed: false,
                ccBlocked: false,
                castBlocked: false,
                hasHealSkill: false,
                hasSupportSkill: false,
                hasAttackSkill: true,
                hasGuardSkill: true,
                individualHealPct: 70
            },
            {
                id: 'merc:seed:m1',
                stableId: 'merc:seed:m1',
                kind: 'merc',
                cls: 'mage',
                isFrontline: false,
                hp: 600,
                mhp: 600,
                mp: 500,
                mmp: 500,
                alive: true,
                downed: false,
                ccBlocked: false,
                castBlocked: false,
                hasHealSkill: true,
                hasSupportSkill: true,
                hasAttackSkill: true,
                hasGuardSkill: false,
                individualHealPct: 70
            }
        ],
        mobs: [
            { id: 'mob_1', hp: 500, alive: true, isBoss: false, threateningMemberId: 'leader', threateningBackline: false },
            { id: 'mob_2', hp: 500, alive: true, isBoss: false, threateningMemberId: 'merc:seed:m1', threateningBackline: true },
            { id: 'mob_boss', hp: 5000, alive: true, isBoss: true, threateningMemberId: 'leader', threateningBackline: false }
        ],
        inSafeZone: false,
        ...overrides
    };
}

test('M2.8-A1: 五個模板與自訂設定之目標優先序、殿堂模式與建議治療線皆符合規格', () => {
    const snap = makeBaseSnapshot();
    const cases = [
        { id: 'balanced', mode: 'assist', heal: 55, knightTarget: 'mob_1', preferAtk: false },
        { id: 'burst', mode: 'assist', heal: 45, knightTarget: 'mob_1', preferAtk: true },
        { id: 'tank', mode: 'guard', heal: 55, knightTarget: 'mob_2', preferAtk: false },
        { id: 'sustain', mode: 'guard', heal: 70, knightTarget: 'mob_1', preferAtk: false },
        { id: 'boss', mode: 'guard', heal: 60, knightTarget: 'mob_boss', preferAtk: false }
    ];

    for (const c of cases) {
        const prefs = MOD_SQUAD_CMD.createDefaultPrefs(c.id);
        prefs.applyToIdle = true;
        prefs.healThresholdSource = 'template';
        const res = MOD_SQUAD_CMD.evaluateTacticsDecision({
            enabled: true,
            mode: 'idle',
            prefs,
            snapshot: snap,
            gameTimeSec: 10
        });
        assert.equal(res.active, true, `${c.id} should be active`);
        assert.equal(res.effectiveTemplateId, c.id);
        assert.equal(res.effectiveConfig.tacticMode, c.mode, `${c.id} tacticMode`);
        assert.equal(res.effectiveConfig.healThresholdPct, c.heal, `${c.id} healThresholdPct`);
        assert.equal(res.memberIntents['merc:seed:k1'].targetMobId, c.knightTarget, `${c.id} knight target`);
        assert.equal(res.memberIntents['merc:seed:k1'].preferAttackSkill, c.preferAtk, `${c.id} preferAttackSkill`);
        assert.equal(res.memberIntents['merc:seed:m1'].healThresholdPct, c.heal, `${c.id} mage heal threshold`);
    }

    // 自訂模式：可調整集火、救援、治療線 0（停用治療）與保留魔力
    const customPrefs = MOD_SQUAD_CMD.createDefaultPrefs('balanced');
    customPrefs.applyToIdle = true;
    customPrefs.templateId = 'custom';
    customPrefs.healThresholdSource = 'template';
    customPrefs.custom = {
        baseTemplateId: 'boss',
        focusLeader: false,
        priorityRescue: true,
        healThresholdPct: 0,
        reserveMpPct: 30
    };
    const customRes = MOD_SQUAD_CMD.evaluateTacticsDecision({
        enabled: true,
        mode: 'idle',
        prefs: customPrefs,
        snapshot: snap,
        gameTimeSec: 12
    });
    assert.equal(customRes.effectiveTemplateId, 'custom');
    assert.equal(customRes.memberIntents['merc:seed:m1'].healThresholdPct, 0);
    assert.equal(customRes.memberIntents['merc:seed:m1'].allowHeal, false);
    assert.equal(customRes.memberIntents['merc:seed:m1'].reserveMpPct, 30);
    assert.equal(customRes.memberIntents['merc:seed:k1'].targetMobId, 'mob_boss');
});

test('M2.8-A2: 關閉放置聯動或停用模組時完全不接管；個別治療線 0 與沿用隊員設定不被覆蓋', () => {
    const snap = makeBaseSnapshot();
    snap.members[1].individualHealPct = 0;

    // 預設 applyToIdle = false
    const defaultPrefs = MOD_SQUAD_CMD.createDefaultPrefs('sustain');
    assert.equal(defaultPrefs.applyToIdle, false);
    assert.equal(defaultPrefs.autoSwitch, false);
    assert.equal(defaultPrefs.healThresholdSource, 'member');

    const offRes = MOD_SQUAD_CMD.evaluateTacticsDecision({
        enabled: true,
        mode: 'idle',
        prefs: defaultPrefs,
        snapshot: snap,
        gameTimeSec: 5
    });
    assert.equal(offRes.active, false);
    assert.equal(offRes.source, 'disabled');

    // 模組停用
    const disabledRes = MOD_SQUAD_CMD.evaluateTacticsDecision({
        enabled: false,
        mode: 'boss_hall',
        prefs: { ...defaultPrefs, applyToIdle: true },
        snapshot: snap,
        gameTimeSec: 5
    });
    assert.equal(disabledRes.active, false);

    // 開啟放置聯動但 healThresholdSource='member'：個別設定 0 必須停用治療
    const memberSrcPrefs = { ...defaultPrefs, applyToIdle: true, healThresholdSource: 'member' };
    const memRes = MOD_SQUAD_CMD.evaluateTacticsDecision({
        enabled: true,
        mode: 'idle',
        prefs: memberSrcPrefs,
        snapshot: snap,
        gameTimeSec: 5
    });
    assert.equal(memRes.active, true);
    assert.equal(memRes.memberIntents['merc:seed:m1'].healThresholdPct, 0);
    assert.equal(memRes.memberIntents['merc:seed:m1'].allowHeal, false);
    // 不可寫回或修改原始輸入
    assert.equal(snap.members[1].individualHealPct, 0);
});

test('M2.8-A3: 保留魔力與優先救援（HP <= 25% 緊急救援例外）與 MP 不足判斷', () => {
    // 非緊急技能：MP 100 / 200，保留 40%（80 MP），消耗 25 → 剩 75 < 80，跳過
    assert.equal(MOD_SQUAD_CMD.canSpendMpForSkill({
        mp: 100, mmp: 200, cost: 25, reserveMpPct: 40, priorityRescue: true, isEmergencyHeal: false
    }), false);

    // 非緊急技能：消耗 20 → 剩 80 >= 80，允許
    assert.equal(MOD_SQUAD_CMD.canSpendMpForSkill({
        mp: 100, mmp: 200, cost: 20, reserveMpPct: 40, priorityRescue: true, isEmergencyHeal: false
    }), true);

    // 緊急治療（<= 25%）但未開優先救援：不可動用保留量
    assert.equal(MOD_SQUAD_CMD.canSpendMpForSkill({
        mp: 100, mmp: 200, cost: 40, reserveMpPct: 40, priorityRescue: false, isEmergencyHeal: true
    }), false);

    // 緊急治療（<= 25%）且開啟優先救援：可動用保留量，仍須足夠 MP
    assert.equal(MOD_SQUAD_CMD.canSpendMpForSkill({
        mp: 100, mmp: 200, cost: 40, reserveMpPct: 40, priorityRescue: true, isEmergencyHeal: true
    }), true);
    assert.equal(MOD_SQUAD_CMD.canSpendMpForSkill({
        mp: 30, mmp: 200, cost: 40, reserveMpPct: 40, priorityRescue: true, isEmergencyHeal: true
    }), false);
});

test('M2.8-A4: 失效目標回退原選敵、無治療能力停用支援並附原因、倒地與硬控最優先', () => {
    const snap = makeBaseSnapshot({
        leader: { id: 'leader', hp: 1000, mhp: 1000, alive: true, targetMobId: 'mob_dead' },
        mobs: [
            { id: 'mob_dead', hp: 0, alive: false, isBoss: false },
            { id: 'mob_alive', hp: 300, alive: true, isBoss: false }
        ]
    });
    snap.members[0].ccBlocked = true;
    const prefs = MOD_SQUAD_CMD.createDefaultPrefs('balanced');
    prefs.applyToIdle = true;
    prefs.memberOrders['merc:seed:m1'] = 'support';

    const res = MOD_SQUAD_CMD.evaluateTacticsDecision({
        enabled: true,
        mode: 'idle',
        prefs,
        snapshot: snap,
        gameTimeSec: 1
    });
    // 硬控中的騎士完全不可行動
    assert.equal(res.memberIntents['merc:seed:k1'].allowAttack, false);
    assert.equal(res.memberIntents['merc:seed:k1'].blockedReason, 'cc_blocked');
    // 支援指令的法師不可轉成主動攻擊
    assert.equal(res.memberIntents['merc:seed:m1'].order, 'support');
    assert.equal(res.memberIntents['merc:seed:m1'].allowAttack, false);
    assert.equal(res.memberIntents['merc:seed:m1'].allowHeal, true);

    // 隊長目標失效時，跟隨模板的存活隊員應退回原選敵（useDefaultTargeting=true）
    snap.members[0].ccBlocked = false;
    const res2 = MOD_SQUAD_CMD.evaluateTacticsDecision({
        enabled: true,
        mode: 'idle',
        prefs,
        snapshot: snap,
        gameTimeSec: 2
    });
    assert.equal(res2.memberIntents['merc:seed:k1'].targetMobId, null);
    assert.equal(res2.memberIntents['merc:seed:k1'].useDefaultTargeting, true);

    // 無治療／輔助能力的寵物與戰士停用支援並顯示原因
    const petCaps = MOD_SQUAD_CMD.getMemberCapabilities({ uid: 'p1', form: '杜賓狗' }, 'pet');
    assert.ok(petCaps.disabledOrders.support);
    const knightCaps = MOD_SQUAD_CMD.getMemberCapabilities({ cls: 'knight', skills: [] }, 'merc');
    assert.ok(knightCaps.disabledOrders.support);
});

test('M2.8-B/C: 自動切換優先序、5 秒遲滯解除與安全區清除暫態（均衡 → 群怪 → 首領 → 低血 → 回穩仍有首領 → 清場回均衡）', () => {
    const prefs = MOD_SQUAD_CMD.createDefaultPrefs('balanced');
    prefs.applyToIdle = true;
    prefs.autoSwitch = true;

    const fiveMobs = [1, 2, 3, 4, 5].map((n) => ({ id: 'm' + n, hp: 100, alive: true, isBoss: false }));
    let st = MOD_SQUAD_CMD.createRuntimeState();

    // t=0：一般 2 隻怪 → 維持均衡
    let r = MOD_SQUAD_CMD.evaluateTacticsDecision({
        prefs, snapshot: makeBaseSnapshot({ mobs: fiveMobs.slice(0, 2) }), prevState: st, gameTimeSec: 0
    });
    assert.equal(r.effectiveTemplateId, 'balanced');
    st = r.nextState;

    // t=1：群怪 5 隻 → 自動切重裝坦克
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({
        prefs, snapshot: makeBaseSnapshot({ mobs: fiveMobs }), prevState: st, gameTimeSec: 1
    });
    assert.equal(r.effectiveTemplateId, 'tank');
    assert.equal(r.source, 'auto');
    st = r.nextState;

    // t=2：出現首領 → 立即搶優先切 BOSS 討伐專攻
    const bossMobs = fiveMobs.concat([{ id: 'b1', hp: 5000, alive: true, isBoss: true }]);
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({
        prefs, snapshot: makeBaseSnapshot({ mobs: bossMobs }), prevState: st, gameTimeSec: 2
    });
    assert.equal(r.effectiveTemplateId, 'boss');
    st = r.nextState;

    // t=3：隊長血量跌至 30% → 立即搶優先切高壓續航
    const lowHpSnap = makeBaseSnapshot({ mobs: bossMobs, leader: { id: 'leader', hp: 300, mhp: 1000, alive: true, targetMobId: 'b1' } });
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({
        prefs, snapshot: lowHpSnap, prevState: st, gameTimeSec: 3
    });
    assert.equal(r.effectiveTemplateId, 'sustain');
    st = r.nextState;

    // t=4~8：血量回到 60% 但未滿 5 秒 → 仍維持高壓續航
    const recoveredWithBoss = makeBaseSnapshot({ mobs: bossMobs, leader: { id: 'leader', hp: 600, mhp: 1000, alive: true, targetMobId: 'b1' } });
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({ prefs, snapshot: recoveredWithBoss, prevState: st, gameTimeSec: 4 });
    assert.equal(r.effectiveTemplateId, 'sustain');
    st = r.nextState;
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({ prefs, snapshot: recoveredWithBoss, prevState: st, gameTimeSec: 8 });
    assert.equal(r.effectiveTemplateId, 'sustain');
    st = r.nextState;

    // t=9：持續滿 5 秒回穩，但場上仍有首領 → 改切 BOSS 討伐專攻
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({ prefs, snapshot: recoveredWithBoss, prevState: st, gameTimeSec: 9 });
    assert.equal(r.effectiveTemplateId, 'boss');
    st = r.nextState;

    // t=10：清場只剩 2 隻一般怪 → 回到玩家原選均衡，且不覆寫 prefs.templateId
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({
        prefs, snapshot: makeBaseSnapshot({ mobs: fiveMobs.slice(0, 2) }), prevState: st, gameTimeSec: 10
    });
    assert.equal(r.effectiveTemplateId, 'balanced');
    assert.equal(prefs.templateId, 'balanced');
    st = r.nextState;

    // 群怪 5 秒抖動測試：降至 3 隻 → 第 3 秒又回到 4 隻 → 計時必須重置
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({ prefs, snapshot: makeBaseSnapshot({ mobs: fiveMobs }), prevState: st, gameTimeSec: 20 });
    assert.equal(r.effectiveTemplateId, 'tank');
    st = r.nextState;
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({ prefs, snapshot: makeBaseSnapshot({ mobs: fiveMobs.slice(0, 3) }), prevState: st, gameTimeSec: 21 });
    assert.equal(r.effectiveTemplateId, 'tank');
    st = r.nextState;
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({ prefs, snapshot: makeBaseSnapshot({ mobs: fiveMobs.slice(0, 4) }), prevState: st, gameTimeSec: 24 });
    assert.equal(r.effectiveTemplateId, 'tank');
    assert.equal(r.nextState.lowEnemySince, null);
    st = r.nextState;

    // 回安全區立即清除暫態
    r = MOD_SQUAD_CMD.evaluateTacticsDecision({
        prefs, snapshot: makeBaseSnapshot({ mobs: fiveMobs, inSafeZone: true }), prevState: st, gameTimeSec: 25
    });
    assert.equal(r.effectiveTemplateId, 'balanced');
    assert.equal(r.nextState.autoRule, null);
});

test('M2.8-C2: 模式與角色隔離儲存、沙盒獨立、臨時召喚不落盤與設定損毀安全回退', () => {
    const prevLs = globalThis.localStorage;
    const mockLs = createMockStorage();
    globalThis.localStorage = mockLs;
    MOD_SQUAD_CMD.clearPrefsCache();

    try {
        const roleA = { cls: 'royal', enSeed: 'SEED_A', name: '王族A', classicMode: false };
        const roleB = { cls: 'knight', enSeed: 'SEED_B', name: '騎士B', classicMode: false };

        // 角色 A 存成 burst + 開啟放置聯動
        MOD_SQUAD_CMD.updatePrefs({ templateId: 'burst', applyToIdle: true }, { player: roleA, sandbox: false });
        // 沙盒改存 sustain，不得污染角色 A 正式偏好
        MOD_SQUAD_CMD.updatePrefs({ templateId: 'sustain', applyToIdle: false }, { player: roleA, sandbox: true });

        MOD_SQUAD_CMD.clearPrefsCache();
        const loadedA = MOD_SQUAD_CMD.loadPrefs({ player: roleA, sandbox: false });
        const loadedASandbox = MOD_SQUAD_CMD.loadPrefs({ player: roleA, sandbox: true });
        const loadedB = MOD_SQUAD_CMD.loadPrefs({ player: roleB, sandbox: false });

        assert.equal(loadedA.templateId, 'burst');
        assert.equal(loadedA.applyToIdle, true);
        assert.equal(loadedASandbox.templateId, 'sustain');
        assert.equal(loadedASandbox.applyToIdle, false);
        assert.equal(loadedB.applyToIdle, false);

        // 臨時召喚指令只留記憶體，不寫入 localStorage
        const sumId = MOD_SQUAD_CMD.resolveMemberStableId({ uid: 's99', form: '魔熊' }, 'summon');
        assert.ok(MOD_SQUAD_CMD.isSessionMemberId(sumId));
        const setSumRes = MOD_SQUAD_CMD.setMemberOrder(sumId, 'hold', { player: roleA, sandbox: false });
        assert.equal(setSumRes.persistent, false);
        assert.equal(MOD_SQUAD_CMD.getMemberOrder(sumId, { player: roleA, sandbox: false }), 'hold');
        MOD_SQUAD_CMD.pruneSessionMemberOrders([], { player: roleA, sandbox: false });
        assert.equal(MOD_SQUAD_CMD.getMemberOrder(sumId, { player: roleA, sandbox: false }), 'template');

        // 設定損毀安全回退
        const scopeB = MOD_SQUAD_CMD.resolveRoleStorageScope({ player: roleB, sandbox: false });
        mockLs.setItem(scopeB.storageKey, '{corrupted json');
        MOD_SQUAD_CMD.clearPrefsCache();
        const recoveredB = MOD_SQUAD_CMD.loadPrefs({ player: roleB, sandbox: false });
        assert.equal(recoveredB.templateId, 'balanced');
        assert.equal(recoveredB.applyToIdle, false);
        assert.equal(MOD_SQUAD_CMD.getLastPersistStatus().degraded, true);
    } finally {
        MOD_SQUAD_CMD.clearPrefsCache();
        if (prevLs === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prevLs;
    }
});

test('M2.8-B2: 2D 討伐殿堂戰鬥引擎接受 set_tactic_profile，驗證待命、支援不攻擊、等值治療線、0 停用與手動覆蓋優先', () => {
    const mapProto = require('../../rpg/map-prototype.js');
    const isoMath = require('../../rpg/iso-math.js');
    const combatApi = require('../../rpg/rpg-combat.js');
    const map = mapProto.createTalkingIslandOutskirts(20261213);
    const engine = combatApi.createCombatEngine({
        map,
        iso: isoMath,
        runtime: null,
        seed: 20261213,
        playerStats: { name: '測試王族', cls: 'royal', lv: 55, mhp: 1000, mmp: 300 }
    });
    engine.spawnMobs(3);
    engine.setCompanions([
        { uid: 'c_knight', stableId: 'merc:seed:k1', kind: 'merc', name: '血盟騎士', cls: '騎士', attackKind: 'melee', lv: 55, hp: 800, mhp: 800, canHeal: false, atkRange: 2.0 },
        { uid: 'c_mage', stableId: 'merc:seed:m1', kind: 'merc', name: '血盟法師', cls: '法師', attackKind: 'mage', lv: 55, hp: 600, mhp: 600, canHeal: true, healPower: 120, atkRange: 5.0 }
    ]);
    // 把玩家與同伴移動到非安全區，並在旁邊放一隻敵人
    engine.player.u = 28;
    engine.player.v = 28;
    for (const c of engine.state.companions) { c.u = 28.5; c.v = 28.5; }
    const mob = engine.state.mobs.find((m) => m && m.state !== combatApi.MOB_STATES.DEAD);
    assert.ok(mob, 'should have alive mob');
    mob.u = 29.2;
    mob.v = 28.5;
    mob.hp = 5000;
    mob.maxHp = 5000;
    mob.spawnU = 29.2;
    mob.spawnV = 28.5;
    engine.state.targetMobUid = mob.uid;

    // 1. 騎士待命、法師純支援＋治療線 70%（玩家 HP 剛好等於 70% 應觸發治療，但兩者皆不可主動攻擊）
    engine.player.hp = 700; // 剛好 70%
    const res1 = engine.dispatchCommand({
        type: 'set_tactic_profile',
        profile: {
            active: true,
            effectiveTemplateId: 'sustain',
            tacticMode: 'guard',
            targetPriority: 'leader',
            healThresholdPct: 70,
            priorityRescue: true,
            memberIntents: {
                'merc:seed:k1': { order: 'hold', effectiveActionMode: 'hold', allowAttack: false, allowHeal: false, healThresholdPct: 70 },
                'merc:seed:m1': { order: 'support', effectiveActionMode: 'support', allowAttack: false, allowHeal: true, healThresholdPct: 70 }
            }
        }
    });
    assert.equal(res1.ok, true);
    engine.advance(100);
    assert.equal(engine.state.companions[0].targetMobUid, null, '待命騎士不可鎖定目標');
    assert.equal(engine.state.companions[1].targetMobUid, null, '純支援法師不可轉成主動攻擊');
    assert.ok(engine.player.hp > 700, 'HP 等於治療門檻 70% 時法師應觸發治療');

    // 2. 治療線設為 0 時停用自動治療
    engine.state.companions[1].healCd = 0;
    engine.player.hp = 200; // 20%
    engine.dispatchCommand({
        type: 'set_tactic_profile',
        profile: {
            active: true,
            effectiveTemplateId: 'custom',
            tacticMode: 'assist',
            targetPriority: 'leader',
            healThresholdPct: 0,
            priorityRescue: false,
            memberIntents: {
                'merc:seed:m1': { order: 'support', effectiveActionMode: 'support', allowAttack: false, allowHeal: false, healThresholdPct: 0 }
            }
        }
    });
    engine.advance(100);
    assert.equal(engine.player.hp, 200, '治療線 0 時不可自動治療');

    // 3. 殿堂手動覆蓋優先於 set_tactic_profile，直到 clear_manual_tactic
    engine.dispatchCommand({ type: 'set_tactic', mode: 'hold', manual: true });
    assert.equal(engine.state.manualTacticOverride, true);
    assert.equal(engine.state.tacticMode, 'hold');
    engine.dispatchCommand({
        type: 'set_tactic_profile',
        profile: { active: true, effectiveTemplateId: 'burst', tacticMode: 'assist', healThresholdPct: 45, memberIntents: {} }
    });
    assert.equal(engine.state.tacticMode, 'hold', '手動即時指令期間不應被 profile 覆蓋');
    engine.dispatchCommand({ type: 'clear_manual_tactic' });
    engine.dispatchCommand({
        type: 'set_tactic_profile',
        profile: { active: true, effectiveTemplateId: 'burst', tacticMode: 'assist', healThresholdPct: 45, memberIntents: {} }
    });
    assert.equal(engine.state.tacticMode, 'assist', '解除手動覆蓋後應恢復套用 profile');
});

test('M2.8-C3: UI 戰術頁與核心檔案接線完整、不寫入 SIG1 暫存欄位', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const rootDir = path.resolve(import.meta.dirname, '..', '..');

    const winMgr = fs.readFileSync(path.join(rootDir, 'ui', 'l1-window-manager.js'), 'utf8');
    assert.ok(winMgr.includes('data-tactic-pref="applyToIdle"'));
    assert.ok(winMgr.includes('data-tactic-pref="autoSwitch"'));
    assert.ok(winMgr.includes('data-tactic-pref="priorityRescue"'));
    assert.ok(winMgr.includes('data-tactic-pref="healThresholdSource"'));
    assert.ok(winMgr.includes('data-tactic-pref="reserveMpPct"'));
    assert.ok(winMgr.includes('data-member-order='));
    assert.ok(winMgr.includes('等待隊員加入'));
    assert.equal(winMgr.includes('即時同步至全體傭兵與夥伴'), false, '應移除不實的即時同步文案');

    const saveJs = fs.readFileSync(path.join(rootDir, 'js', '13-shop-save.js'), 'utf8');
    assert.ok(saveJs.includes('delete savedMob._lastVictimId;'), 'SIG1 存檔副本須剝除 _lastVictimId');
});

test('M2.8-Audit1: 技能能力改讀真實鍵名與自動啟用開關，排除未勾選技能與吸血攻擊技', () => {
    const fakeDb = {
        sk_cancel: { n: '魔法相消術', type: 'heal' },
        sk_cold_shiver: { n: '寒冷戰慄', type: 'atk', healSlot: true },
        sk_heal1: { n: '初級治癒術', type: 'heal' },
        sk_royal_shield: { n: '閃亮之盾', type: 'buff' },
        sk_solid_shield: { n: '堅固防護', type: 'buff' }
    };
    // 僅學了淨化與光環但未勾選自動啟用、治療欄選了吸血攻擊技 → 不可開啟「支援」
    const unenabledCaps = MOD_SQUAD_CMD.getMemberCapabilities({
        cls: 'royal',
        _healSkill: 'sk_cold_shiver',
        skills: ['sk_cancel', 'sk_royal_shield'],
        _autoBuff: { sk_cancel: false, sk_royal_shield: false }
    }, 'merc', fakeDb);
    assert.equal(unenabledCaps.hasHealSkill, false);
    assert.equal(unenabledCaps.hasSupportSkill, false);
    assert.ok(unenabledCaps.disabledOrders.support);

    // 勾選任一團隊光環或淨化後才允許「支援」
    const enabledAuraCaps = MOD_SQUAD_CMD.getMemberCapabilities({
        cls: 'royal',
        skills: ['sk_royal_shield'],
        config: { autoBuffSkills: { sk_royal_shield: true } }
    }, 'merc', fakeDb);
    assert.equal(enabledAuraCaps.hasSupportSkill, true);
    assert.equal(enabledAuraCaps.disabledOrders.support, undefined);

    // 真實護衛技能（堅固防護）須勾選自動啟用才算 hasGuardSkill
    const guardOff = MOD_SQUAD_CMD.getMemberCapabilities({
        cls: 'knight',
        skills: ['sk_solid_shield'],
        _autoBuff: { sk_solid_shield: false }
    }, 'merc', fakeDb);
    const guardOn = MOD_SQUAD_CMD.getMemberCapabilities({
        cls: 'knight',
        skills: ['sk_solid_shield'],
        _autoBuff: { sk_solid_shield: true }
    }, 'merc', fakeDb);
    assert.equal(guardOff.hasGuardSkill, false);
    assert.equal(guardOn.hasGuardSkill, true);
});

test('M2.8-Audit2: 手動切換不重複觸發日誌，首次啟用自動切換亦不誤判變動', () => {
    const prevLs = globalThis.localStorage;
    const mockLs = createMockStorage();
    globalThis.localStorage = mockLs;
    MOD_SQUAD_CMD.clearPrefsCache();
    MOD_SQUAD_CMD.resetRuntimeState();
    try {
        const role = { cls: 'royal', enSeed: 'AUDIT_LOG_1', name: '日誌驗證', classicMode: false };
        MOD_SQUAD_CMD.updatePrefs({ templateId: 'burst', applyToIdle: true, autoSwitch: true }, { player: role });
        MOD_SQUAD_CMD.markManualTemplateLogged('burst', { player: role });

        const scope = MOD_SQUAD_CMD.resolveRoleStorageScope({ player: role });
        const rt = MOD_SQUAD_CMD.getRuntimeState(scope.scopeKey);
        const prefs = MOD_SQUAD_CMD.loadPrefs({ player: role });
        const calmDec = MOD_SQUAD_CMD.evaluateTacticsDecision({
            enabled: true,
            mode: 'idle',
            prefs,
            snapshot: makeBaseSnapshot({ mobs: [{ id: 'm1', hp: 100, alive: true, isBoss: false }] }),
            prevState: rt,
            gameTimeSec: 5
        });
        assert.equal(calmDec.effectiveTemplateId, 'burst');
        assert.equal(calmDec.templateChanged, false, '手動切換後同模板首次評估不應重發日誌');

        // 切換進「自訂戰術」應繼承既有 priorityRescue / reserveMpPct，且更新頂層策略同步生效
        MOD_SQUAD_CMD.updatePrefs({ priorityRescue: true, reserveMpPct: 25 }, { player: role });
        MOD_SQUAD_CMD.setActiveTemplateId('custom', { player: role });
        MOD_SQUAD_CMD.updatePrefs({ reserveMpPct: 35, priorityRescue: false }, { player: role });
        const customLoaded = MOD_SQUAD_CMD.loadPrefs({ player: role });
        assert.equal(customLoaded.custom.reserveMpPct, 35);
        assert.equal(customLoaded.custom.priorityRescue, false);
    } finally {
        MOD_SQUAD_CMD.clearPrefsCache();
        MOD_SQUAD_CMD.resetRuntimeState();
        if (prevLs === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prevLs;
    }
});

test('M2.8-Audit3: 儲存降級提示依角色隔離，換角不殘留上一角色損毀警告', () => {
    const prevLs = globalThis.localStorage;
    const mockLs = createMockStorage();
    globalThis.localStorage = mockLs;
    MOD_SQUAD_CMD.clearPrefsCache();
    try {
        const roleA = { cls: 'royal', enSeed: 'ISO_A', name: '王族A', classicMode: false };
        const roleB = { cls: 'knight', enSeed: 'ISO_B', name: '騎士B', classicMode: false };
        const scopeB = MOD_SQUAD_CMD.resolveRoleStorageScope({ player: roleB });
        mockLs.setItem(scopeB.storageKey, '{bad_json');

        MOD_SQUAD_CMD.loadPrefs({ player: roleB });
        assert.equal(MOD_SQUAD_CMD.getLastPersistStatus({ player: roleB }).degraded, true);

        MOD_SQUAD_CMD.loadPrefs({ player: roleA });
        assert.equal(MOD_SQUAD_CMD.getLastPersistStatus({ player: roleA }).degraded, false);
        assert.equal(MOD_SQUAD_CMD.getLastPersistStatus({ player: roleA }).persistent, true);
    } finally {
        MOD_SQUAD_CMD.clearPrefsCache();
        if (prevLs === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prevLs;
    }
});

test('M2.8-Audit4: 2D 殿堂手動待命停止補血、且既有合法目標不被戰術刷新無故重設', () => {
    const mapProto = require('../../rpg/map-prototype.js');
    const isoMath = require('../../rpg/iso-math.js');
    const combatApi = require('../../rpg/rpg-combat.js');
    const map = mapProto.createTalkingIslandOutskirts(20261213);
    const engine = combatApi.createCombatEngine({
        map,
        iso: isoMath,
        runtime: null,
        seed: 20261213,
        playerStats: { name: '殿堂驗證', cls: 'royal', lv: 55, mhp: 1000, mmp: 300 }
    });
    engine.spawnMobs(4);
    engine.setCompanions([
        { uid: 'c_mage', stableId: 'merc:seed:m1', kind: 'merc', name: '血盟法師', cls: '法師', attackKind: 'mage', lv: 55, hp: 600, mhp: 600, canHeal: true, healPower: 120, atkRange: 5.0 },
        { uid: 'c_knight', stableId: 'merc:seed:k1', kind: 'merc', name: '血盟騎士', cls: '騎士', attackKind: 'melee', lv: 55, hp: 800, mhp: 800, canHeal: false, atkRange: 2.0 }
    ]);
    engine.player.u = 28;
    engine.player.v = 28;
    engine.player.hp = 300;
    const mobs = engine.state.mobs.filter((m) => m && m.state !== combatApi.MOB_STATES.DEAD).slice(0, 2);
    mobs[0].u = 29; mobs[0].v = 28; mobs[0].hp = 5000; mobs[0].maxHp = 5000; mobs[0].spawnU = 29; mobs[0].spawnV = 28;
    mobs[1].u = 29.5; mobs[1].v = 28.5; mobs[1].hp = 5000; mobs[1].maxHp = 5000; mobs[1].spawnU = 29.5; mobs[1].spawnV = 28.5;
    engine.state.companions[0].u = 28.2; engine.state.companions[0].v = 28.2;
    engine.state.companions[1].u = 28.3; engine.state.companions[1].v = 28.3;
    engine.state.companions[1].targetMobUid = mobs[1].uid;

    // 1. 護衛模式下刷新戰術設定，只要既有目標仍合法且在距離內就應維持原目標
    engine.dispatchCommand({
        type: 'set_tactic_profile',
        profile: { active: true, effectiveTemplateId: 'balanced', tacticMode: 'guard', healThresholdPct: 70, memberIntents: {} }
    });
    engine.advance(100);
    assert.equal(engine.state.companions[1].targetMobUid, mobs[1].uid, '刷新戰術設定不應無故重設既有合法目標');

    // 2. 手動切換至待命後，法師應停止新主動補血
    engine.state.companions[0].healCd = 0;
    engine.player.hp = 300;
    engine.dispatchCommand({ type: 'set_tactic', mode: 'hold', manual: true });
    engine.advance(100);
    assert.equal(engine.player.hp, 300, '手動待命期間不可發動新主動補血');
});

test('M2.8-Audit5: 原始碼守門——無漏網 getTarget、無假技能鍵、具手機戰術頁與換角／切圖清理', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const rootDir = path.resolve(import.meta.dirname, '..', '..');

    const modSrc = fs.readFileSync(path.join(rootDir, 'mod', 'mod-squad-cmd.js'), 'utf8');
    assert.equal(modSrc.includes('sk_knight_iron_guard'), false, '不可保留虛構技能鍵 sk_knight_iron_guard');
    assert.equal(modSrc.includes('sk_warrior_taunt'), false, '不可保留虛構技能鍵 sk_warrior_taunt');

    const alliesSrc = fs.readFileSync(path.join(rootDir, 'js', '06-status-allies.js'), 'utf8');
    const rawGetTargets = alliesSrc.split('\n').filter((line, idx) => {
        const ln = idx + 1;
        if (ln >= 932 && ln <= 938) return false;
        const codePart = line.split('//')[0];
        return /\bgetTarget\s*\(/.test(codePart);
    });
    assert.equal(rawGetTargets.length, 0, 'js/06-status-allies.js 不可殘留未透過 _allyGetTarget 的 getTarget()');
    assert.equal(alliesSrc.includes('if (!_isHold) allyMaintainBuffs'), false, '待命不可凍結傭兵 Buff 倒數');

    const mapSrc = fs.readFileSync(path.join(rootDir, 'js', '11-world-map.js'), 'utf8');
    const saveSrc = fs.readFileSync(path.join(rootDir, 'js', '13-shop-save.js'), 'utf8');
    const idxHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
    const sceneSrc = readRpgSceneBundleSource();
    assert.ok(mapSrc.includes('clearIdleRuntimeState'), 'changeMap 須清除自動切換暫態');
    assert.ok(saveSrc.includes('clearPrefsCache') && saveSrc.includes('clearIdleRuntimeState'), 'loadGame 換角須清快取與暫態');
    assert.ok(idxHtml.includes('id="squad-tab-btn-tactic"') && idxHtml.includes('id="squad-tab-tactic"'), '手機／傳統版須具戰術頁籤');
    assert.ok(sceneSrc.includes('uidToStableId') && sceneSrc.includes('cycleHallTacticManualOrAuto'), '2D 殿堂須有 uid 對照與恢復自動操作');
});
