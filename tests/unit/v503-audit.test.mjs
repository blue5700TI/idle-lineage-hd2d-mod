import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const iso = require('../../rpg/iso-math.js');
const maps = require('../../rpg/map-prototype.js');
const combat = require('../../rpg/rpg-combat.js');
const { createSaveBridge } = require('../../rpg/rpg-save-bridge.js');
const read = path => fs.readFileSync(path, 'utf8');
function section(file, start, end) {
    const src = read(file);
    const a = src.indexOf(start), b = src.indexOf(end, a + start.length);
    assert.ok(a >= 0 && b > a);
    return src.slice(a, b);
}

test('角色及寵物第二階段失敗時完整復原原始資料，不覆蓋其他分頁', async () => {
    const save = section('js/13-shop-save.js', 'function saveGame() {', '\n}');
    for (const original of [null, 'LZ1:old', 'other-tab']) {
        let raw = original;
        const ctx = {
            player: { cls: 'royal', gold: 200000 }, currentSlot: 1,
            _roleSaveAllowed: () => true, _uiConfigReady: false, _saveFailureNotified: false,
            _mercMonotonicExpGuard() {}, _saveWrap: x => x, saveStateJson: () => JSON.stringify(ctx.player),
            _lsGetStrict: () => raw, _lzGetStrict: () => raw,
            _lzSet: (_, value) => { raw = value; return true; },
            _lzRemoveStored: () => { raw = null; },
            _lzSetStoredRaw: (_, value) => { raw = value; return true; },
            petRosterSave: () => { if (original === 'other-tab') raw = 'newer'; return false; }
        };
        vm.runInNewContext(save + '\n}', ctx);
        const bridge = createSaveBridge({ getLivePlayer: () => ctx.player, saveGame: ctx.saveGame });
        assert.ok((await bridge.enableLiveSync()).ok);
        assert.equal(bridge.deductGoldForTicket(150000).reason, 'save_failed');
        assert.equal(ctx.player.gold, 200000);
        assert.equal(raw, original === 'other-tab' ? 'newer' : original);
    }
});

test('第二件掉落失敗時不落盤，同一場次可再領一次', async () => {
    const p = { cls: 'royal', gold: 5, exp: 0, inv: [] };
    let fail = true, saves = 0;
    const bridge = createSaveBridge({
        getLivePlayer: () => p,
        gainItem(id) { p.inv.push(id); return !fail || id === 'first'; },
        saveGame() { saves++; return true; }
    });
    assert.ok((await bridge.enableLiveSync()).ok);
    const claim = () => bridge.commitToiPayout('run', { gold: 5, drops: [{ id: 'first' }, { id: 'last' }] });
    assert.equal(claim().reason, 'grant_failed');
    assert.deepEqual([p.gold, p.inv, saves], [5, [], 0]);
    fail = false;
    assert.ok(claim().ok);
    assert.equal(claim().reason, 'duplicate_run_id');
    assert.deepEqual([p.gold, p.inv, saves], [10, ['first', 'last'], 1]);
});

test('遠征重試綁定角色，帳本補登不重發獎勵', async () => {
    const src = section('rpg/rpg-scene-hall-modal.js', 'function settleToiExpeditionPayout', 'function handleToiStageResult');
    let scope = 's1', awards = 0, records = 0;
    const ctx = { hallState: {}, resolveLedgerScopeKey: () => scope, appendLog() {}, translateSyncError() {},
        saveBridge: { commitToiPayout: () => ({ ok: ++awards > 1 }) } };
    vm.runInNewContext(src, ctx);
    const report = {};
    ctx.settleToiExpeditionPayout('extracted', {}, { formalMode: true, runId: 'run' },
        { recordExpeditionResult: () => ({ ok: ++records > 1 }) }, report);
    const retry = report.retryToi;
    scope = 's2';
    retry();
    assert.equal(awards, 1);
    scope = 's1';
    retry();
    assert.equal(report.writeSkipped, false);
    report.retryToi();
    retry();
    assert.deepEqual([awards, records, report.retryToi], [2, 2, null]);
});

function cast(id, broken, aura = 0) {
    const map = maps.createBossHallArena(id);
    const eng = combat.createCombatEngine({ iso, map, seed: 20260500,
        playerStats: { cls: 'knight', lv: 84, hp: 3000, mhp: 3000, mp: 600, mmp: 600, ac: -95, mr: 110, dr: 2 } });
    eng.setMap(map, null, { bossId: id, difficulty: 'authentic', formalMode: false });
    const boss = eng.state.mobs.find(m => m.role === 'boss');
    boss.partBreak.broken = broken;
    boss.hp -= 1000;
    boss.attackCd = 99;
    eng.player.u = boss.u + 3;
    eng.player.v = boss.v;
    Object.assign(eng.state.synergy, { auraUntil: 10, auraDrBonus: aura });
    for (let i = 0; i < 100; i++) {
        eng.advance(100);
        const events = eng.drainEvents();
        const hit = events.find(e => e.type === 'boss_cast_hit');
        if (hit) return { dmg: hit.dmg, actual: events.find(e => e.type === 'damage_number' && e.target === 'player').dmg,
            heal: events.find(e => e.type === 'boss_vamp_heal')?.amount };
    }
    assert.fail(id);
}

test('同種子塔王破部位減傷、騎士光環及吸血依實傷結算', async () => {
    for (const id of ['toi_reaper', 'toi_panther', 'toi_phantom']) {
        assert.ok(Math.abs(cast(id, true).dmg - cast(id, false).dmg * 0.85) <= 1, id);
    }
    const hit = cast('toi_vampire', false, 0.3);
    assert.equal(hit.dmg, Math.round(cast('toi_vampire', false).dmg * 0.7));
    assert.equal(hit.dmg, hit.actual);
    assert.equal(hit.heal, Math.round(hit.actual * 0.45));
});

test('快取讀取異常時導覽與靜態資源各發一次網路請求', async () => {
    for (const fault of ['open', 'match', 'keys']) {
        let requests = 0;
        const error = async () => { throw Error(fault); };
        const cache = { match: fault === 'match' ? error : async () => null, put: async () => {} };
        const ctx = { self: { addEventListener() {} }, URL,
            caches: { open: fault === 'open' ? error : async () => cache, keys: error },
            fetch: async () => { requests++; return { ok: true, status: 200, clone() {} }; } };
        vm.runInNewContext(read('sw.js') + '\nthis.code = CODE_CACHE;', ctx);
        const event = { waitUntil() {} }, req = { url: 'https://example.org/index.html' };
        assert.ok((await ctx.navFirst(event, req)).ok);
        assert.ok((await ctx.cacheFirst(req, ctx.code, event)).ok);
        assert.equal(requests, 2);
    }
});

test('選配預載斷線後只重抓缺漏模組，並行進場共用下載', async () => {
    const src = section('rpg/rpg-scene.js', 'var SUBMODULE_DEFS', 'function drainFetch');
    const root = {};
    let attempts = 0;
    const ctx = { root, document: { createElement: () => ({ remove() {} }), head: { appendChild(s) {
        attempts++;
        if (attempts === 1) s.onerror();
        else { root.MOD_RPG_TOI = {}; s.onload(); }
    } } } };
    vm.runInNewContext(src, ctx);
    for (const d of ctx.SUBMODULE_DEFS) if (d.globalKey !== 'MOD_RPG_TOI') root[d.globalKey] = {};
    await ctx.ensureRpgSubmodulesLoaded();
    await Promise.all([ctx.ensureRpgSubmodulesLoaded(), ctx.ensureRpgSubmodulesLoaded()]);
    assert.equal(attempts, 2);
    assert.ok(root.MOD_RPG_TOI);
});
