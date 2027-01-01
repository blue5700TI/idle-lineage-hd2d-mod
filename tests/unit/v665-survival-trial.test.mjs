import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const Trial = require(join(ROOT, 'core', 'survival-trial.js'));
const Legion = require(join(ROOT, 'mod', 'mod-legion-prep.js'));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

const NOW = 1800000000000;

test('v6.6.5 存活試算：副本略過分頁鎖與離線紀錄、錨點撥回，且不動來源', () => {
    const src = Trial.makeMemStorage({
        lineage_idle_save_2: 'SIG1:x', afk_ts_2: '5', afk_map_2: 'dragon_valley', afk_hist_2: '[]', afk_trial_2: '{}',
        fb5_active_role_sessions_v1: '{}', mod_private_write_epoch_v1: '9', mod_private_mode_meta_v1: '{}'
    });
    const before = JSON.stringify(Object.entries(src));
    const keys = Trial.buildTrialKeys(src, 2, 8, NOW);
    assert.deepEqual(Object.keys(keys).sort(), ['afk_map_2', 'afk_ts_2', 'lineage_idle_save_2']);
    assert.equal(keys.afk_ts_2, String(NOW - 8 * 3600000));
    assert.equal(keys.lineage_idle_save_2, 'SIG1:x');
    assert.equal(JSON.stringify(Object.entries(src)), before);
});

test('v6.6.5 存活試算：記憶體版 localStorage 與原生介面行為一致（遊戲會用 for…in 走訪）', () => {
    const m = Trial.makeMemStorage({ a: '1' });
    m.setItem('b', 2);
    assert.equal(m.getItem('b'), '2');
    assert.equal(m.getItem('無'), null);
    assert.equal(m.length, 2);
    const seen = [];
    for (const k in m) if (Object.prototype.hasOwnProperty.call(m, k)) seen.push(k);
    assert.deepEqual(seen, ['a', 'b']);
    assert.deepEqual(Object.keys(m), ['a', 'b']);
    m.removeItem('a');
    assert.equal(m.key(0), 'b');
    m.clear();
    assert.equal(m.length, 0);
});

test('v6.6.5 存活試算：隔離 iframe 不可取得同源權限，且是第一支外部腳本', () => {
    const src = read('core/survival-trial.js');
    const sandboxes = [...src.matchAll(/setAttribute\('sandbox',\s*'([^']*)'\)/g)].map((m) => m[1]);
    assert.deepEqual(sandboxes, ['allow-scripts']);
    const first = read('index.html').match(/<script\b[^>]*src="([^"?]+)/);
    assert.equal(first[1], 'core/survival-trial.js');
});

test('v6.6.5 存活試算：已知陣亡判定（試算／上次離線、換圖、升級、過期、較新的存活試算）', () => {
    const q = { slot: 2, cls: 'elf', lv: 84, mapId: 'dragon_valley', mapLabel: '龍之谷', nowMs: NOW };
    const trial = (o) => JSON.stringify({ v: 1, map: 'dragon_valley', cls: 'elf', lv: 84, died: true, ms: 240000, ts: NOW - 1000, ...o });
    const hist = (o) => JSON.stringify([{ died: true, map: '龍之谷', settledMs: 480000, loginTs: NOW - 5000, ...o }]);
    const kd = (seed, over) => Trial.knownDeath(Trial.makeMemStorage(seed), { ...q, ...over });
    assert.deepEqual(kd({ afk_trial_2: trial() }), { ms: 240000, source: 'trial' });
    assert.equal(kd({ afk_trial_2: trial() }, { mapId: 'zone_32' }), null);
    assert.equal(kd({ afk_trial_2: trial() }, { lv: 85 }), null);
    assert.equal(kd({ afk_trial_2: trial({ ts: NOW - 25 * 3600000 }) }), null);
    assert.deepEqual(kd({ afk_hist_2: hist() }), { ms: 480000, source: 'hist' });
    assert.equal(kd({ afk_hist_2: hist({ died: false }) }), null);
    assert.equal(kd({ afk_hist_2: hist(), afk_trial_2: trial({ died: false }) }), null);
    assert.equal(kd({ afk_hist_2: '壞掉的資料' }), null);
});

test('v6.6.5 離線雷達：試算會死的角色列為警示，不再顯示穩定掛機中', () => {
    const store = Trial.makeMemStorage({
        afk_map_1: 'dragon_valley', afk_ts_1: String(NOW - 60000)
    });
    const saved = { p: { cls: 'elf', lv: 84, name: '甲', inv: [{ id: 'potion_ult', cnt: 500 }] }, ms: { current: 'dragon_valley' } };
    const scan = () => Legion.computeLegionOfflineRadar({
        storage: store, survivalTrial: Trial, nowMs: NOW, player: null, currentSlot: 0, classicMode: false,
        readSlot: (s) => (s === 1 ? saved : null)
    }).rows.find((r) => r.slot === 1);
    assert.equal(scan().severity, 'ok');
    store.setItem('afk_trial_1', JSON.stringify({ v: 1, map: 'dragon_valley', cls: 'elf', lv: 84, died: true, ms: 40000, ts: NOW - 1000 }));
    assert.equal(scan().severity, 'danger');
    assert.equal(scan().statusText, '試算離線約 40 秒就會陣亡');
});

test('v6.6.5 賣價：單一詞綴 ×10 不變，屬性疊祝福／遠古只算 ×1.5', () => {
    const src = read('js/10-ui-tabs.js').match(/const ATTR_SELL_BONUS_CAP[\s\S]*?function getSellPrice\(item\) \{[\s\S]*?\n\}/)[0];
    const ctx = { DB: { items: { w: { p: 1000 }, top: { p: 990000 } } }, getAttrAffix: (a) => (a ? { tier: 1 } : null), Math };
    vm.createContext(ctx);
    vm.runInContext(src, ctx);
    const price = (o) => ctx.getSellPrice({ id: 'w', ...o });
    assert.equal(price({}), 300);
    assert.equal(price({ attr: 'fr1' }), 3000);
    assert.equal(price({ bless: true }), 3000);
    assert.equal(price({ bless: 'cursed' }), 300);
    assert.equal(price({ bless: true, attr: 'fr1' }), 4500);
    assert.equal(price({ anc: true, attr: 'fr1' }), 4500);
    assert.equal(price({ bless: true, anc: true }), 30000);
    // 高價武器：屬性加價封頂 100 萬，低於平均製作成本 143 萬
    const top = (o) => ctx.getSellPrice({ id: 'top', ...o });
    assert.equal(top({ attr: 'fr1' }) - top({}), 1000000);
    assert.equal(top({ bless: true, attr: 'fr1' }) - top({ bless: true }), 1000000);
});
