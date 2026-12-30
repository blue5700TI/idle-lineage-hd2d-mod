import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MOD_SANDBOX = require('../../mod/mod-sandbox-rules.js');

function createMockStorage(initialEntries, failSetAfter) {
    const map = new Map(Object.entries(initialEntries || {}));
    let setCalls = 0;
    return {
        _map: map,
        get length() { return map.size; },
        key(i) {
            const keys = Array.from(map.keys());
            return i >= 0 && i < keys.length ? keys[i] : null;
        },
        getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
        setItem(k, v) {
            setCalls += 1;
            if (failSetAfter && setCalls >= failSetAfter) {
                throw new Error('QuotaExceededError');
            }
            map.set(String(k), String(v));
        },
        removeItem(k) { map.delete(String(k)); }
    };
}

test('v2.2.0 MOD-09 returns strict 1x baseline rates when disabled or sandbox inactive', () => {
    const base = MOD_SANDBOX.BASELINE_RATES;
    assert.deepEqual(MOD_SANDBOX.getEffectiveRates(MOD_SANDBOX.DEFAULT_RULES), base);
    assert.deepEqual(MOD_SANDBOX.getEffectiveRates({ enabled: false, expMult: 5, goldMult: 10, dropMult: 4, enhanceBonusPct: 30 }), base);
    assert.deepEqual(MOD_SANDBOX.getEffectiveRates({ enabled: true, expMult: 5 }, { sandboxActive: false }), base);
});

test('v2.2.0 MOD-09 clamps extreme, negative, Infinity, NaN and string rule inputs', () => {
    const c = MOD_SANDBOX.clampRules({
        enabled: true,
        expMult: -5,
        goldMult: 1e9,
        dropMult: Infinity,
        enhanceBonusPct: 999,
        mobPowerMult: NaN,
        offlineCapHours: '300'
    });
    assert.equal(c.enabled, true);
    assert.equal(c.expMult, 0.5);
    assert.equal(c.goldMult, 20.0);
    assert.equal(c.dropMult, 1.0); // Infinity 回退預設值
    assert.equal(c.enhanceBonusPct, 50);
    assert.equal(c.mobPowerMult, 1.0); // NaN 回退預設值
    assert.equal(c.offlineCapHours, 168);
});

test('v2.2.0 MOD-09 enter -> mutate in sandbox -> exit keeps formal saves byte-for-byte identical', () => {
    const origSave = '{"lv":55,"gold":12345,"eq":{"wpn":{"id":"wpn_1","en":7}}}';
    const origWh = '{"items":[{"id":"arm_1","en":6}],"gold":50000}';
    const origClan = '{"clanName":"亞丁騎士團"}';
    const st = createMockStorage({
        lineage_idle_save_1: origSave,
        lineage_idle_warehouse: origWh,
        fb5_clan_state_v1: origClan,
        fb5_sfx: '{"on":false}'
    });

    const enterRes = MOD_SANDBOX.enterSandbox(st, 1, 1_700_000_000_000);
    assert.equal(enterRes.ok, true);
    assert.equal(enterRes.keyCount, 3);
    assert.equal(MOD_SANDBOX.isSandboxActive(st), true);

    // 透過隔離轉接器在沙盒內大幅改動等級、金幣與倉庫
    const guarded = MOD_SANDBOX.createGuardedStorage(st);
    guarded.setItem('lineage_idle_save_1', '{"lv":99,"gold":999999999,"eq":{}}');
    guarded.setItem('lineage_idle_warehouse', '{"items":[],"gold":0}');
    guarded.removeItem('fb5_clan_state_v1');

    assert.equal(JSON.parse(guarded.getItem('lineage_idle_save_1')).lv, 99);
    assert.equal(guarded.getItem('fb5_clan_state_v1'), null);

    // 退出沙盒：正式存檔逐位元組完全一致，且無任何沙盒鍵殘留
    const exitRes = MOD_SANDBOX.exitSandbox(st);
    assert.equal(exitRes.ok, true);
    assert.equal(exitRes.wasActive, true);
    assert.equal(MOD_SANDBOX.isSandboxActive(st), false);

    assert.strictEqual(st.getItem('lineage_idle_save_1'), origSave);
    assert.strictEqual(st.getItem('lineage_idle_warehouse'), origWh);
    assert.strictEqual(st.getItem('fb5_clan_state_v1'), origClan);

    const remainingSandboxKeys = Array.from(st._map.keys()).filter((k) => k.startsWith(MOD_SANDBOX.SANDBOX_PREFIX) || k === MOD_SANDBOX.STATE_KEY);
    assert.equal(remainingSandboxKeys.length, 0);
});

test('v2.2.0 MOD-09 guarded storage passes through when inactive & exitSandbox is no-op', () => {
    const st = createMockStorage({ lineage_idle_save_1: 'formal_v1' });
    const guarded = MOD_SANDBOX.createGuardedStorage(st);
    assert.equal(guarded.getItem('lineage_idle_save_1'), 'formal_v1');

    const exitRes = MOD_SANDBOX.exitSandbox(st);
    assert.equal(exitRes.ok, true);
    assert.equal(exitRes.wasActive, false);
    assert.strictEqual(st.getItem('lineage_idle_save_1'), 'formal_v1');
});

test('v2.2.0 MOD-09 clamps enhance probability & roll adjustment within [0, 1] and +50% cap', () => {
    assert.equal(MOD_SANDBOX.effectiveSuccessProb(0.33, 50), 0.83);
    assert.equal(MOD_SANDBOX.effectiveSuccessProb(0.8, 999), 1);
    assert.equal(MOD_SANDBOX.effectiveSuccessProb(-0.5, 0), 0);
    assert.equal(MOD_SANDBOX.adjustEnhanceRoll(0.4, 50), 0);
    assert.ok(Math.abs(MOD_SANDBOX.adjustEnhanceRoll(0.6, 20) - 0.4) < 1e-9);
});

test('v2.2.0 MOD-09 reverts rates to 1x immediately when AFK_TOGGLES disables mod_sandbox_rules', () => {
    const prevToggles = globalThis.AFK_TOGGLES;
    globalThis.AFK_TOGGLES = { enabled: (id) => id !== 'mod_sandbox_rules' };
    try {
        const rates = MOD_SANDBOX.getEffectiveRates({
            enabled: true, expMult: 10, goldMult: 10, dropMult: 5, enhanceBonusPct: 40, mobPowerMult: 2
        });
        assert.deepEqual(rates, MOD_SANDBOX.BASELINE_RATES);
    } finally {
        if (prevToggles === undefined) delete globalThis.AFK_TOGGLES;
        else globalThis.AFK_TOGGLES = prevToggles;
    }
});

test('v2.2.0 MOD-09 rolls back partial sandbox keys cleanly on quota error', () => {
    const st = createMockStorage({
        lineage_idle_save_1: 's1',
        lineage_idle_warehouse: 'w1',
        fb5_clan_state_v1: 'c1'
    }, 3); // 第 3 次寫入拋錯

    const res = MOD_SANDBOX.enterSandbox(st, 1, 1_700_000_000_000);
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'quota');
    assert.equal(MOD_SANDBOX.isSandboxActive(st), false);

    const leaked = Array.from(st._map.keys()).filter((k) => k.startsWith(MOD_SANDBOX.SANDBOX_PREFIX) || k === MOD_SANDBOX.STATE_KEY);
    assert.equal(leaked.length, 0);
});

test('v2.2.0 MOD-09 isGameStateKey isolates audio/mod/afk keys and matches save keys', () => {
    assert.equal(MOD_SANDBOX.isGameStateKey('lineage_idle_save_2'), true);
    assert.equal(MOD_SANDBOX.isGameStateKey('fb5_clan_state_v1'), true);
    assert.equal(MOD_SANDBOX.isGameStateKey('fb5_sfx'), false);
    assert.equal(MOD_SANDBOX.isGameStateKey('fb5_bgm'), false);
    assert.equal(MOD_SANDBOX.isGameStateKey('mod_wb_last_tab_v1'), false);
    assert.equal(MOD_SANDBOX.isGameStateKey('mod_smart_afk_cfg_v1'), true);
    assert.equal(MOD_SANDBOX.isGameStateKey('afk_toggles_v1'), false);
});

test('v2.2.0 MOD-09 prevents re-entering sandbox when already active', () => {
    const st = createMockStorage({ lineage_idle_save_1: 's1' });
    const r1 = MOD_SANDBOX.enterSandbox(st, 1, 1_700_000_000_000);
    const r2 = MOD_SANDBOX.enterSandbox(st, 1, 1_700_000_001_000);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, 'already_active');
});

test('v2.2.0 MOD-09 isActive stays true while storage holds STATE_KEY even if AFK_TOGGLES disables mod_sandbox_rules', () => {
    const prevToggles = globalThis.AFK_TOGGLES;
    const prevLs = globalThis.localStorage;
    const st = createMockStorage({ lineage_idle_save_1: 's1' });
    MOD_SANDBOX.enterSandbox(st, 1, 1_700_000_000_000);
    globalThis.localStorage = st;
    try {
        globalThis.AFK_TOGGLES = { enabled: () => true };
        assert.equal(MOD_SANDBOX.isActive(), true);
        globalThis.AFK_TOGGLES = { enabled: (id) => id !== 'mod_sandbox_rules' };
        // v4.1.1：沙盒實際啟動中關閉開關時 isActive 仍維持 true，防止匯出／還原守衛漏放造成狀態分裂
        assert.equal(MOD_SANDBOX.isActive(), true);
    } finally {
        if (prevToggles === undefined) delete globalThis.AFK_TOGGLES;
        else globalThis.AFK_TOGGLES = prevToggles;
        if (prevLs === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prevLs;
    }
});
