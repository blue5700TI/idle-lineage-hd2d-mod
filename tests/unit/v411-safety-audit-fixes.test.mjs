import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const { createRuntime, MODES } = require('../../mod/mod-writer-lock.js');
const SANDBOX = require('../../mod/mod-sandbox-rules.js');
const { createModeController } = require('../../core/mode-controller.js');

const flushMicro = async (n = 20) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

function memStorage(initial, hooks = {}) {
    const map = new Map(Object.entries(initial || {}));
    return {
        _map: map,
        get length() { return map.size; },
        key: (i) => [...map.keys()][i] ?? null,
        getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
        setItem(k, v) { if (hooks.onSet) hooks.onSet(String(k), String(v)); map.set(String(k), String(v)); },
        removeItem: (k) => { map.delete(String(k)); },
        clear() { if (hooks.onClear) hooks.onClear(); map.clear(); }
    };
}

/** 單一持有者的 Web Locks 替身（ifAvailable 語意），多個分頁共用同一個 */
function sharedLocks() {
    let held = false;
    return {
        isHeld: () => held,
        async request(name, opts, cb) {
            await Promise.resolve();
            if (held) return cb(null);
            held = true;
            try { return await cb({ name }); } finally { held = false; }
        }
    };
}

function twoTabs() {
    const storage = memStorage();
    const locks = sharedLocks();
    const mk = (role) => createRuntime({ storage, locks, BroadcastChannel: null, hasLoadedRole: () => role.loaded });
    const roleA = { loaded: true }, roleB = { loaded: true };
    return { storage, locks, roleA, roleB, A: mk(roleA), B: mk(roleB) };
}

/** 從原始碼切出一個頂層函式（到行首的 } 為止） */
function topFn(src, name) {
    const m = new RegExp('^(async )?function ' + name + '\\(', 'm').exec(src);
    assert.ok(m, `找不到 ${name}`);
    return src.slice(m.index, src.indexOf('\n}', m.index) + 2);
}

const denied = { canWriteNow: () => ({ ok: false, reason: 'not_active_writer', message: '唯讀測試' }) };
const allowed = { canWriteNow: () => ({ ok: true, reason: '' }) };

// ── 1. 寫入鎖 ─────────────────────────────────────────────────────────
test('v4.1.1 沒有持有鎖一律不可寫，且不看有沒有失鎖原因', async () => {
    const rt = createRuntime({ storage: memStorage(), locks: null, BroadcastChannel: null });
    assert.equal(rt.getStatus().readonlyReason, '');
    assert.deepEqual([rt.canWriteNow().ok, rt.canWriteNow().reason], [false, 'not_active_writer']);
    await rt.acquireWriterLock();
    assert.equal(rt.canWriteNow().ok, true);
    rt.releaseWriterLock();
    assert.equal(rt.canWriteNow().reason, 'not_active_writer');
});

test('v4.1.1 載入過角色的唯讀分頁，主分頁關閉後搶到鎖仍被拒（stale_tab_reload），且不佔鎖、不推進 epoch', async () => {
    const { A, B, locks, storage } = twoTabs();
    assert.equal(await A.acquireWriterLock(), true);
    assert.equal(await B.acquireWriterLock(), false);
    assert.equal(B.canWriteNow().reason, 'not_active_writer');
    assert.equal(B.isStaleAfterReadOnly(), false);

    A.releaseWriterLock();
    await flushMicro();
    const epoch = storage.getItem('mod_private_write_epoch_v1');
    assert.equal(await B.acquireWriterLock(), false);
    await flushMicro();
    assert.equal(B.isStaleAfterReadOnly(), true);
    assert.equal(B.canWriteNow().reason, 'stale_tab_reload');
    assert.match(B.canWriteNow().message, /重新整理頁面/);
    assert.equal((await B.switchMode(MODES.RPG)).reason, 'stale_tab_reload');
    assert.equal(storage.getItem('mod_private_write_epoch_v1'), epoch);
    assert.equal(locks.isHeld(), false, '陳舊分頁不可擋住其他分頁');
    assert.equal(await A.acquireWriterLock(), true);
});

test('v4.1.1 還在選角畫面的唯讀分頁，主分頁關閉後可正常接手', async () => {
    const { A, B, roleB } = twoTabs();
    roleB.loaded = false;
    await A.acquireWriterLock();
    assert.equal(await B.acquireWriterLock(), false);
    A.releaseWriterLock();
    await flushMicro();
    assert.equal(await B.acquireWriterLock(), true);
    assert.equal(B.canWriteNow().ok, true);
});

test('v4.1.1 被較新 epoch 取代的分頁不可寫，再取鎖也是陳舊，不會把正在玩的分頁踢掉', async () => {
    const storage = memStorage();
    const mk = () => createRuntime({ storage, locks: null, BroadcastChannel: null, hasLoadedRole: () => true });
    const A = mk(), B = mk();
    await A.acquireWriterLock();
    await B.acquireWriterLock();
    assert.equal(A.canWriteNow().reason, 'not_active_writer');
    assert.equal(await A.acquireWriterLock(), false);
    assert.equal(A.canWriteNow().reason, 'stale_tab_reload');
    assert.equal(B.canWriteNow().ok, true);
});

test('v4.1.1 併發取鎖不會自己擋自己；Web Locks 被瀏覽器拒用時退回 epoch 而不是永遠不可寫', async () => {
    const rt = createRuntime({ storage: memStorage(), locks: sharedLocks(), BroadcastChannel: null });
    assert.deepEqual(await Promise.all([rt.acquireWriterLock(), rt.acquireWriterLock()]), [true, true]);
    assert.equal(rt.canWriteNow().ok, true);

    const rejecting = { request: () => Promise.reject(new Error('SecurityError')) };
    const rt2 = createRuntime({ storage: memStorage(), locks: rejecting, BroadcastChannel: null });
    assert.equal(await rt2.acquireWriterLock(), true);
    assert.equal(rt2.canWriteNow().ok, true);
});

function loadLockInBrowser(extra = {}) {
    const listeners = {};
    const nodes = new Map();
    const mkEl = () => ({
        style: {}, children: [], _t: '',
        get textContent() { return this._t; },
        set textContent(v) { this._t = v; this.children = []; },
        setAttribute() {}, addEventListener() {},
        appendChild(c) { this.children.push(c); return c; },
        remove() { nodes.delete(this.id); }
    });
    const ctx = {
        console, Promise, Set, Math, Date, JSON, Object, String, Number, parseInt,
        localStorage: memStorage(),
        navigator: { locks: extra.locks || null },
        player: extra.player || null,
        logs: [],
        saves: 0,
        ticks: 0,
        saveGame() { ctx.saves++; return true; },
        gameLoop() { ctx.ticks++; },
        logSys(m) { ctx.logs.push(m); },
        addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); },
        document: {
            body: { appendChild(el) { nodes.set(el.id, el); return el; } },
            createElement: mkEl,
            getElementById: (id) => nodes.get(id) || null,
            addEventListener() {},
            visibilityState: 'visible'
        }
    };
    ctx.window = ctx; ctx.globalThis = ctx;
    vm.runInNewContext(read('mod/mod-writer-lock.js'), ctx);
    return { ctx, nodes, listeners };
}

test('v4.1.1 瀏覽器守衛：唯讀時 saveGame／gameLoop 都被擋並顯示常駐提醒條，MOD_WRITER_LOCK 與 MOD_RUNTIME 為同一套', async () => {
    const locks = sharedLocks();
    let release;
    locks.request('x', {}, () => new Promise((r) => { release = r; }));   // 別的分頁先持有
    await flushMicro();
    const { ctx, nodes, listeners } = loadLockInBrowser({ locks, player: { cls: 'knight' } });
    assert.equal(ctx.MOD_WRITER_LOCK, ctx.MOD_RUNTIME);
    ctx.MOD_RUNTIME.startWriterProtection();
    await flushMicro();

    assert.equal(ctx.saveGame(), false);
    ctx.saveGame();
    ctx.gameLoop();
    assert.deepEqual([ctx.saves, ctx.ticks], [0, 0]);
    assert.equal(ctx.logs.length, 1, '同一原因只在日誌提示一次');
    const banner = nodes.get('mod-readonly-banner');
    assert.equal(banner.children[0].textContent, '目前為唯讀分頁（另一分頁正在寫入存檔），為保護進度已暫停自動存檔');
    assert.ok(listeners.pagehide && !listeners.beforeunload, '鎖在真正離開頁面時才釋放');

    release();
    await flushMicro();
    await ctx.MOD_RUNTIME.acquireWriterLock();
    assert.equal(ctx.saveGame(), false);
    assert.match(nodes.get('mod-readonly-banner').children[0].textContent, /請先重新整理頁面/);
});

test('v4.1.1 mod-bootstrap 關掉「私人雙模式」開關時仍安裝寫入鎖；取鎖模組在 bootstrap 沒跑時會自己補上', async () => {
    let started = 0;
    const ctx = { console, MOD_RUNTIME: { startWriterProtection: () => { started++; } }, AFK_TOGGLES: { register() {}, enabled: () => false } };
    ctx.window = ctx; ctx.globalThis = ctx;
    vm.runInNewContext(read('mod/mod-bootstrap.js'), ctx);
    assert.equal(started, 1);
    assert.equal(ctx.MOD_PRIVATE_HUB, undefined, '開關關掉時其餘功能維持停用');

    const b = loadLockInBrowser();
    b.listeners.load.forEach((f) => f());
    await flushMicro();
    assert.equal(b.ctx.saveGame(), true);
});

test('v4.1.1 P1-12 登入首頁不預熱 Phaser，進到遊戲主畫面才預熱一次', () => {
    let warm = 0, onMut = null, hidden = true;
    const gs = { classList: { contains: () => hidden } };
    const el = () => ({ style: {}, addEventListener() {}, querySelector: el, set innerHTML(v) {} });
    const ctx = {
        console, setTimeout, navigator: {},
        requestIdleCallback: (f) => f(),
        MutationObserver: class { constructor(f) { onMut = f; } observe() {} disconnect() { onMut = null; } },
        document: { readyState: 'complete', body: { appendChild() {} }, createElement: el, getElementById: (id) => (id === 'game-screen' ? gs : null), addEventListener() {} },
        MOD_RPG: { warmup: async () => { warm++; } }
    };
    ctx.window = ctx; ctx.globalThis = ctx;
    vm.runInNewContext(read('mod/mod-bootstrap.js'), ctx);
    assert.equal(warm, 0);
    onMut();
    assert.equal(warm, 0, '主畫面還藏著');
    hidden = false;
    onMut();
    assert.equal(warm, 1);
    assert.equal(onMut, null);
});

test('v4.1.1 模式控制器：陳舊唯讀分頁進 2D 殿堂被拒，不接管、不停計時器、不蓋離線錨點', async () => {
    const { A, B } = twoTabs();
    await A.acquireWriterLock();
    await B.acquireWriterLock();
    A.releaseWriterLock();
    await flushMicro();
    let stopped = 0, stamped = 0;
    const ctrl = createModeController({
        document: null, window: {}, runtime: B, audio: null, dock: null,
        isIdleRunning: () => true, stopTimers: () => { stopped++; }, startTimers() {}, stampOffline: () => { stamped++; }
    });
    const res = await ctrl.enterRpg({});
    assert.deepEqual([res.ok, res.reason], [false, 'stale_tab_reload']);
    assert.equal(ctrl.getMode(), 'IDLE');
    assert.deepEqual([stopped, stamped], [0, 0]);
});

// ── 2. 離線結算 ───────────────────────────────────────────────────────
function loadOffline({ runtime, saveResult = () => true, tick }) {
    const timers = [];
    const el = () => ({ style: {}, classList: { contains: () => false, add() {}, remove() {} }, addEventListener() {}, appendChild() {}, remove() {}, querySelector: () => null, setAttribute() {} });
    const gs = el();
    const T0 = Date.now() - 60_000;   // 離線 1 分鐘
    const ctx = {
        console: { log() {}, info() {}, warn() {}, error: console.error },
        performance, Promise, setTimeout, clearTimeout, URL, Blob,
        setInterval: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearInterval() {},
        requestAnimationFrame: (f) => setTimeout(f, 0),
        localStorage: memStorage({ afk_ts_1: String(T0), afk_map_1: 'hunt_a' }),
        document: { getElementById: (id) => (id === 'game-screen' ? gs : null), createElement: el, addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [], head: el(), body: el(), documentElement: el(), readyState: 'complete', visibilityState: 'visible' },
        addEventListener() {}, history: {}, location: { origin: 'x' },
        AFK_TOGGLES: { enabled: (id) => id === 'offline', register() {} },
        MOD_RUNTIME: runtime,
        TICK_MS: 100, currentSlot: 1, _itemTransaction: null,
        state: { running: true, ticks: 0, ff: false }, player: { cls: 'knight', name: 't', lv: 10, exp: 0, gold: 0, hp: 9, mhp: 9, inv: [], eq: {}, skills: [], allies: [] },
        mapState: { current: 'hunt_a', mobs: [] }, DB: { items: {}, maps: { hunt_a: [], town_x: [] } },
        saves: 0, ticksRun: 0
    };
    ctx.window = ctx; ctx.globalThis = ctx;
    ctx.saveGame = () => {
        // 比照核心 js/13：補跑期間(state.ff)一律延後並回 false，除非帶關頁旗標
        if (ctx.state.ff && !ctx.__fb5CloseFlush) return false;
        const ok = saveResult(ctx);
        if (ok) { ctx.saves++; ctx.savedTicks = ctx.ticksRun; }
        return ok;
    };
    ctx.loadGame = () => {};
    ctx.tick = () => { ctx.ticksRun++; if (tick) tick(ctx); };
    ctx.settleDeadMobs = ctx.startGameTimers = ctx.changeMap = () => {};
    vm.runInNewContext(read('core/offline-engine.js'), ctx);
    assert.ok(ctx.__afk, '離線模組須掛載');
    const heartbeat = timers.find((t) => t.ms === 5000).f;
    const settle = async () => {
        ctx.loadGame();
        const t0 = Date.now();
        await new Promise((r) => setTimeout(r, 5));
        while (ctx.__afk.busy() && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 5));
        assert.equal(ctx.__afk.busy(), false);
    };
    return { ctx, T0, heartbeat, settle, ts: () => Number(ctx.localStorage.getItem('afk_ts_1')), hist: () => ctx.localStorage.getItem('afk_hist_1') };
}

test('v4.1.1 唯讀分頁不啟動離線結算，心跳與所有蓋章點都不動錨點', async () => {
    const o = loadOffline({ runtime: denied });
    await o.settle();
    o.heartbeat();
    o.ctx.__afk.stamp();
    o.ctx.offlineStamp();
    o.ctx.changeMap();
    o.ctx.saveGame();
    assert.equal(o.ctx.ticksRun, 0);
    assert.equal(o.ts(), o.T0);
    assert.equal(o.ctx.localStorage.getItem('afk_map_1'), 'hunt_a');
    assert.equal(o.hist(), null);
});

test('v4.1.1 寫入分頁照常結算：存檔成功才推進錨點並寫紀錄', async () => {
    const o = loadOffline({ runtime: allowed });
    await o.settle();
    assert.ok(o.ctx.ticksRun >= 600);
    assert.ok(o.ctx.saves >= 1);
    assert.ok(o.ts() > o.T0);
    assert.ok(o.hist());
});

test('v4.1.1 結算尾存檔失敗：錨點停住、不寫紀錄、心跳也推不動，直到存檔成功才放行', async () => {
    let ok = false;
    const o = loadOffline({ runtime: allowed, saveResult: () => ok });
    await o.settle();
    o.heartbeat();
    assert.equal(o.ts(), o.T0);
    assert.equal(o.hist(), null);
    ok = true;
    o.ctx.saveGame();
    assert.ok(o.ts() > o.T0);
});

test('v4.1.1 檢查點真的有落盤（補跑中核心 saveGame 會延後），且錨點不超前已存檔的進度', async () => {
    const seen = [];
    const slow = (ctx) => { const e = performance.now() + 1; while (performance.now() < e); if (ctx.state.ff && ctx.saves && !seen.length) seen.push(Number(ctx.localStorage.getItem('afk_ts_1')), ctx.savedTicks); };
    const o = loadOffline({ runtime: allowed, tick: slow });
    o.ctx.__afk.setCkptMs(200);
    await o.settle();
    assert.ok(seen.length, '結算途中應有成功的檢查點');
    assert.equal(seen[0], o.T0 + seen[1] * 100);
});

test('v4.1.1 結算途中被別的分頁接手：中止補跑，錨點與紀錄都不寫', async () => {
    let writable = true;
    const rt = { canWriteNow: () => (writable ? { ok: true } : { ok: false, reason: 'not_active_writer' }) };
    const o = loadOffline({ runtime: rt, saveResult: () => writable, tick: (ctx) => { if (ctx.ticksRun === 5) writable = false; } });
    await o.settle();
    o.heartbeat();
    assert.equal(o.ts(), o.T0);
    assert.equal(o.hist(), null);
});

test('v4.1.1 開頁取鎖尚未回覆時，離線結算等它而不是誤判唯讀', async () => {
    let settled, writable = false, pending = true;
    const p = new Promise((r) => { settled = r; });
    const o = loadOffline({ runtime: { canWriteNow: () => ({ ok: writable, reason: writable ? '' : 'not_active_writer' }), isAcquirePending: () => pending, whenAcquireSettled: () => p } });
    o.ctx.loadGame();
    await flushMicro();
    assert.equal(o.ctx.ticksRun, 0);
    writable = true; pending = false; settled(true);
    const t0 = Date.now();
    while (!o.hist() && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 5));
    assert.ok(o.hist());
});

// ── 3. 物品交易、倉庫、匯出 ────────────────────────────────────────────
function loadShop(runtime, opts = {}) {
    const src13 = read('js/13-shop-save.js'), src12 = read('js/12-npc-quests.js');
    const ctx = {
        console: { error() {}, warn() {}, log() {} }, Map, Set, JSON, Object, Array, Number, String, Error, Promise, Math,
        MOD_RUNTIME: runtime, MOD_SANDBOX_RULES: opts.sandbox ? { isActive: () => true } : undefined,
        logs: [], alerts: [], raw: new Map(opts.raw || []), commits: 0, restoredCount: 0,
        _itemTransaction: null, _itemTransactionLockHeld: true, _itemTransactionStorageBlocked: false,
        player: { cls: 'knight', gold: 10, inv: [{ id: 'a', cnt: 1, uid: 1 }] }, mapState: {}, currentSlot: 1,
        _audit: {}, MISC_ITEM_CAT: {}, MISC_CAT_ITEMS: {}, _craftBlessCount: 0, _lockMergeOff: 0, _tradLootCtx: null, _noAffixCtx: null,
        _forceBless: null, _forceSherineSet: null, _vfxLootCtx: null, _whLastSnapshot: null, _whLoadUids: null, _whLoadOk: true, _whSnapshots: new WeakMap(),
        _roleSaveAllowed: () => true, _mercMonotonicExpGuard() {}, saveStateJson: () => '{"p":{"cls":"knight"}}', _saveWrap: (x) => x,
        _saveUnwrap: (x) => ({ signed: false, ok: true, payload: x }), whKey: () => 'wh', _FS: null
    };
    ctx.window = ctx;
    ctx.logSys = (m) => ctx.logs.push(m);
    ctx.alert = (m) => ctx.alerts.push(m);
    ctx._lzGetStrict = ctx._lsGetStrict = (k) => ctx.raw.get(k) ?? null;
    ctx._lzSet = (k, v) => { if (ctx._itemTransaction) ctx._itemTransaction.pending.set(k, v); else ctx.raw.set(k, v); return true; };
    ctx._commitItemTransaction = (tx) => { ctx.commits++; for (const [k, v] of tx.pending) ctx.raw.set(k, v); return true; };
    ctx.saveGame = () => { ctx.saveGameCalled = true; return true; };
    vm.createContext(ctx);
    for (const n of ['saveWriteGate', 'saveWarehouse', '_whTombsWrite', '_whParseTombs', 'loadWarehouse', 'normalizeWarehouseData', '_warehouseNumber']) vm.runInContext(topFn(src12, n), ctx);
    for (const n of ['runItemTransaction', '_snapshotItemTransactionObjects', '_itemTransactionAbort', '_itemTransactionCount', 'exportSave']) vm.runInContext(topFn(src13, n), ctx);
    return ctx;
}
const pay = (ctx) => () => { ctx.player.gold = 0; ctx._itemTransaction.saveRequested = true; };

test('v4.1.1 runItemTransaction：唯讀直接拒絕、不執行動作；可寫照常提交', () => {
    const ro = loadShop(denied);
    let ran = false;
    assert.equal(ro.runItemTransaction('製作', () => { ran = true; }), false);
    assert.deepEqual([ran, ro.commits, ro.raw.size], [false, 0, 0]);
    assert.match(ro.logs[0], /製作已取消：唯讀測試/);

    const rw = loadShop(allowed);
    let notified = 0;
    rw.__afk = { noteSaved: () => { notified++; } };
    assert.equal(rw.runItemTransaction('製作', pay(rw)), true);
    assert.deepEqual([rw.commits, rw.player.gold, notified], [1, 0, 1]);

    const vanilla = loadShop(undefined);
    assert.equal(vanilla.runItemTransaction('製作', pay(vanilla)), true, '沒有寫入鎖模組時維持原版行為');
});

test('v4.1.1 runItemTransaction：動作中途失去寫入權 → 不提交並回復材料', () => {
    let writable = true;
    const ctx = loadShop({ canWriteNow: () => (writable ? { ok: true } : { ok: false, reason: 'not_active_writer', message: 'x' }) });
    const res = ctx.runItemTransaction('製作', () => { pay(ctx)(); writable = false; });
    assert.equal(res, false);
    assert.deepEqual([ctx.commits, ctx.player.gold, ctx.raw.size], [0, 10, 0]);
});

test('v4.1.1 saveWarehouse 尊重寫入鎖，拒絕時磁碟原封不動', () => {
    const raw = [['wh', '{"items":[],"gold":5}']];
    const ro = loadShop(denied, { raw });
    const w = ro.loadWarehouse();
    w.gold = 99;
    assert.equal(ro.saveWarehouse(w), false);
    assert.equal(ro.raw.get('wh'), raw[0][1]);

    const rw = loadShop(allowed, { raw });
    const w2 = rw.loadWarehouse();
    w2.gold = 99;
    assert.equal(rw.saveWarehouse(w2), true);
    assert.equal(JSON.parse(rw.raw.get('wh')).gold, 99);
});

test('v4.1.1 沙盒期間禁止單一角色匯出，且不觸發存檔', async () => {
    const ctx = loadShop(allowed, { sandbox: true });
    await ctx.exportSave(1);
    assert.deepEqual([...ctx.alerts], ['請先退出魔改沙盒再匯出存檔。']);
    assert.equal(ctx.saveGameCalled, undefined);
});

// ── 4. 沙盒隔離 ───────────────────────────────────────────────────────
test('v4.1.1 沙盒重導向涵蓋討伐帳本與離線鍵，退出後正式值逐字不變', () => {
    const formal = {
        mod_boss_hall_ledger_v1: 'L1', mod_boss_hall_ledger_v2_slot1: 'L2', mod_boss_hall_ledger_migrated_v2: 'slot1',
        afk_ts_1: '100', afk_map_1: 'hunt', afk_pride_1: '{}', afk_obl_1: '{}', afk_hist_1: '[]', lineage_idle_save_1: 's'
    };
    const st = memStorage({ ...formal, afk_toggles_v1: 't', afk_ps_noanim: '1', mod_smart_afk_cfg_v1: 'c' });
    for (const k of Object.keys(formal)) assert.equal(SANDBOX.isGameStateKey(k), true, k);
    for (const k of ['afk_toggles_v1', 'afk_ps_noanim', 'mod_smart_afk_cfg_v1', SANDBOX.STATE_KEY, SANDBOX.RULES_KEY, 'mod_private_write_epoch_v1']) assert.equal(SANDBOX.isGameStateKey(k), false, k);

    assert.equal(SANDBOX.enterSandbox(st, 1, 1).ok, true);
    const g = SANDBOX.createGuardedStorage(st);
    for (const k of Object.keys(formal)) g.setItem(k, 'dirty');
    g.setItem('mod_boss_hall_ledger_v2_slot2', 'new');
    assert.equal(g.getItem('afk_ts_1'), 'dirty');
    SANDBOX.exitSandbox(st);
    for (const [k, v] of Object.entries(formal)) assert.equal(st.getItem(k), v, k);
    assert.equal(st.getItem('mod_boss_hall_ledger_v2_slot2'), null);
});

test('v4.1.1 沙盒啟動中關掉開關：isActive 仍為 true、重導向與退出條仍在、倍率回到 1×', () => {
    class Storage {
        constructor(init) { this.m = new Map(Object.entries(init)); }
        get length() { return this.m.size; }
        key(i) { return [...this.m.keys()][i] ?? null; }
        getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
        setItem(k, v) { this.m.set(k, String(v)); }
        removeItem(k) { this.m.delete(k); }
        clear() { this.m.clear(); }
    }
    const nodes = [];
    const ls = new Storage({ [SANDBOX.STATE_KEY]: '{"active":true}', [SANDBOX.RULES_KEY]: '{"enabled":true,"expMult":10}', afk_ts_1: '100', mod_sandbox_v1__afk_ts_1: '100' });
    const el = () => ({ style: {}, addEventListener() {}, querySelector: el });
    const ctx = {
        console, Storage, localStorage: ls, getExpGainMult: () => 1,
        AFK_TOGGLES: { register() {}, enabled: (id) => id !== 'mod_sandbox_rules' },
        document: { readyState: 'complete', body: { appendChild: (n) => nodes.push(n.id) }, createElement: el, getElementById: () => null, addEventListener() {} }
    };
    ctx.window = ctx; ctx.globalThis = ctx;
    vm.runInNewContext(read('mod/mod-sandbox-rules.js'), ctx);
    assert.equal(ctx.MOD_SANDBOX_RULES.isActive(), true);
    assert.ok(nodes.includes('mod-sandbox-banner'));
    ls.setItem('afk_ts_1', '999');
    assert.equal(ls.m.get('afk_ts_1'), '100');
    assert.equal(ls.m.get('mod_sandbox_v1__afk_ts_1'), '999');
    assert.equal(ctx.getExpGainMult(), 1);
});

// ── 5. 快照 ───────────────────────────────────────────────────────────
function loadSnapshots(opts = {}) {
    const records = opts.records || new Map();
    let closed = 0;
    const idb = {
        open() {
            const req = {};
            queueMicrotask(() => {
                req.result = {
                    close() { closed++; },
                    transaction(_n, mode) {
                        const tx = { error: null, abort() { if (tx.onabort) tx.onabort(); } };
                        const wrap = (fn) => { const r = {}; queueMicrotask(() => { r.result = fn(); }); return r; };
                        tx.objectStore = () => ({
                            put: (rec) => wrap(() => { if (!opts.abortWrites && !opts.hangWrites) records.set(rec.id, rec); }),
                            get: (id) => wrap(() => records.get(id)),
                            getAll: () => wrap(() => [...records.values()]),
                            delete: (id) => wrap(() => { records.delete(id); })
                        });
                        setTimeout(() => {
                            if (mode === 'readwrite' && opts.hangWrites) return;
                            if (mode === 'readwrite' && opts.abortWrites) { tx.error = new Error('QuotaExceededError'); tx.onabort(); } else tx.oncomplete();
                        }, 0);
                        return tx;
                    }
                };
                req.onsuccess();
            });
            return req;
        }
    };
    const ctx = {
        console: { warn() {} }, Promise, Set, Map, Math, Date, JSON, Object, String, Error, parseInt, clearTimeout,
        // 12 秒逾時縮成 30ms，其餘照舊
        setTimeout: (f, ms) => setTimeout(f, ms >= 1000 ? 30 : ms),
        indexedDB: idb, localStorage: opts.storage || memStorage({ a: '1' }), MOD_RUNTIME: opts.runtime,
        state: { running: true }, stops: 0, starts: 0
    };
    ctx.stopGameTimers = () => { ctx.stops++; };
    ctx.startGameTimers = () => { ctx.starts++; };
    ctx.window = ctx; ctx.globalThis = ctx;
    vm.runInNewContext(read('mod/mod-snapshots.js'), ctx);
    return { ctx, S: ctx.MOD_SNAPSHOTS, records, closed: () => closed };
}
const EPOCH = 'mod_private_write_epoch_v1';

test('v4.1.1 IndexedDB 交易 onabort 會 reject 並關閉連線；沒有任何回應時逾時 reject', async () => {
    const a = loadSnapshots({ abortWrites: true });
    await assert.rejects(a.S.createSnapshot('x'), /QuotaExceeded/);
    assert.ok(a.closed() >= 1);
    const h = loadSnapshots({ hangWrites: true });
    await assert.rejects(h.S.createSnapshot('x'), /timeout/);
    assert.ok(h.closed() >= 1);
});

test('v4.1.1 非寫入者不可還原，資料與計時器都不動', async () => {
    const storage = memStorage({ a: '1' });
    const w = loadSnapshots({ storage });
    const snap = await w.S.createSnapshot('x');
    storage.setItem('a', '2');
    const r = loadSnapshots({ storage, records: w.records, runtime: denied });
    const res = await r.S.restoreSnapshot(snap.id);
    assert.deepEqual([res.ok, res.reason], [false, 'not_active_writer']);
    assert.match(res.message, /關閉其他遊戲分頁/);
    assert.equal(storage.getItem('a'), '2');
    assert.equal(r.ctx.stops, 0);
    assert.equal(w.records.size, 1);
});

test('v4.1.1 還原成功：整包換回、先建還原前備份，寫入序號不倒退', async () => {
    const storage = memStorage({ a: '1', [EPOCH]: '3' });
    const t = loadSnapshots({ storage, runtime: allowed });
    const snap = await t.S.createSnapshot('x');
    storage.setItem('a', '2'); storage.setItem('b', 'later'); storage.setItem(EPOCH, '9');
    const res = await t.S.restoreSnapshot(snap.id);
    assert.equal(res.ok, true);
    assert.deepEqual([storage.getItem('a'), storage.getItem('b'), storage.getItem(EPOCH)], ['1', null, '9']);
    assert.ok([...t.records.values()].some((r) => r.label === '還原前自動備份'));
});

test('v4.1.1 還原寫到一半配額不足：自動回滾原資料並恢復遊戲；回滾也失敗則指引使用還原前備份', async () => {
    for (const rollbackOk of [true, false]) {
        let cleared = 0;
        const storage = memStorage({ a: '1', b: '1' }, {
            onClear: () => { cleared++; },
            onSet: (k) => { if (k === 'b' && (cleared === 1 || (cleared === 2 && !rollbackOk))) throw new Error('QuotaExceededError'); }
        });
        const t = loadSnapshots({ storage, runtime: allowed });
        const snap = await t.S.createSnapshot('x');
        storage.setItem('a', '2'); storage.setItem('b', '2');
        const res = await t.S.restoreSnapshot(snap.id);
        assert.equal(res.ok, false);
        assert.equal(res.rolledBack, rollbackOk);
        if (rollbackOk) {
            assert.equal(res.reason, 'write_failed');
            assert.deepEqual([storage.getItem('a'), storage.getItem('b')], ['2', '2']);
            assert.deepEqual([t.ctx.__l1SuppressCloseFlush, t.ctx.starts], [false, 1]);
        } else {
            assert.equal(res.reason, 'rollback_failed');
            assert.match(res.message, /請使用還原前自動備份復原/);
            assert.deepEqual([t.ctx.__l1SuppressCloseFlush, t.ctx.starts], [true, 0]);
        }
    }
});

test('v4.1.1 還原前備份存不進去：取消還原，資料不動並恢復遊戲', async () => {
    const storage = memStorage({ a: '1' });
    const w = loadSnapshots({ storage });
    const snap = await w.S.createSnapshot('x');
    storage.setItem('a', '2');
    const t = loadSnapshots({ storage, records: w.records, abortWrites: true, runtime: allowed });
    const res = await t.S.restoreSnapshot(snap.id);
    assert.equal(res.reason, 'pre_backup_failed');
    assert.equal(storage.getItem('a'), '2');
    assert.equal(t.ctx.starts, 1);
});
