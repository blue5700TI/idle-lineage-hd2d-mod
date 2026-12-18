import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function loadSaveSignerFromCore() {
  const src = readFileSync(join(ROOT, 'js', '00-data.js'), 'utf8');
  const hashStart = src.indexOf('function _seedHash(');
  const unwrapEnd = src.indexOf('const EXP_T =');
  assert.ok(hashStart >= 0 && unwrapEnd > hashStart, '應能在 js/00-data.js 找到 _seedHash 至 _saveUnwrap 區段');
  const snippet = src.slice(hashStart, unwrapEnd);
  const ctx = vm.createContext({
    _FS: null,
    Math,
    String,
    Number,
    RegExp,
    Error,
  });
  vm.runInContext(snippet, ctx);
  return ctx;
}

test('M2.6 本機七格 SIG1 真實存檔通過匯入檢查與完整欄位往復', t => {
  const files = Array.from({ length: 7 }, (_, i) =>
    join(ROOT, '.testdata', `fable5_save_${i + 1}_slot${i + 1}.json`));
  if (!files.some(f => existsSync(f))) return t.skip('未安裝本機私有存檔');
  const ctx = loadSaveSignerFromCore();
  const core = readFileSync(join(ROOT, 'js', '13-shop-save.js'), 'utf8');
  const config = readFileSync(join(ROOT, 'js', '01-drops-config.js'), 'utf8');
  ctx.SAVE_VERSION = Number(config.match(/const SAVE_VERSION\s*=\s*(\d+)/)[1]);
  const start = core.indexOf('function _validatePortableSave(');
  assert.ok(start >= 0);
  vm.runInContext(core.slice(start, core.indexOf('\n}', start) + 2), ctx);
  for (const file of files) {
    const raw = readFileSync(file, 'utf8');
    const decoded = ctx._saveUnwrap(raw);
    assert.ok(decoded.signed && decoded.ok);
    const data = JSON.parse(decoded.payload);
    ctx._validatePortableSave(data);
    assert.ok(Array.isArray(data.wh.items) && Array.isArray(data.pets));
    const restored = ctx._saveUnwrap(ctx._saveWrapPortable(JSON.stringify(data)));
    assert.ok(restored.ok && restored.payload === decoded.payload, '驗證及重簽後內容不可改變');
  }
});

function buildCanonicalV3SaveFixture() {
  return {
    name: '冥皇盟主',
    cls: 'royal_m',
    lv: 72,
    exp: 123456789,
    gold: 8888888,
    hp: 920,
    mp: 310,
    enSeed: 'seed-v3-compat',
    lootSeq: 42,
    map: 'town_giran',
    eq: {
      weapon: { id: 'katana', en: 9, b: true, anc: true, attr: { type: 'fire', lv: 3 }, uid: 'u-wpn-1' },
      armor: { id: 'armor_plate', en: 7, b: false, anc: false, uid: 'u-arm-1' },
      ring1: { id: 'ring_giant', en: 4, locked: true, uid: 'u-r1' },
      ring2: { id: 'ring_summon', en: 3, uid: 'u-r2' },
    },
    inv: [
      { id: 'potion_heal', qty: 120 },
      { id: 'scroll_wpn', b: true, qty: 8 },
      { id: 'sword_dk', en: 10, b: true, locked: true, uid: 'u-inv-1' },
    ],
    relicBook: { relic_dk: 1, relic_bapho: 1 },
    allies: [{ _slot: 2, name: '銀騎護衛', cls: 'knight_m', lv: 68 }],
    pets: [{ id: 'doberman', lv: 45, hp: 380, out: true }],
    clan: { id: 'clan-1', name: '亞丁皇室', rank: 'leader' },
    offlineCursorAt: 1733683200000,
    warehouseSample: [{ id: 'katana', en: 20, b: true, uid: 'u-wh-20' }],
  };
}

test('v4.0 M0: SIG1 存檔簽章格式、驗章與 100% 欄位往復相容守門', () => {
  const ctx = loadSaveSignerFromCore();
  const fixture = buildCanonicalV3SaveFixture();
  const payload = JSON.stringify(fixture);

  const wrapped = ctx._saveWrapPortable(payload);
  assert.ok(wrapped.startsWith('SIG1:'), '網頁版存檔須維持 SIG1 前綴');

  const okRes = ctx._saveUnwrap(wrapped);
  assert.equal(okRes.signed, true);
  assert.equal(okRes.ok, true);
  assert.deepEqual(JSON.parse(okRes.payload), fixture, '解封後全部欄位必須 100% 無損還原');

  // 竄改金幣一個位元須即時驗章失敗
  const tampered = wrapped.replace('"gold":8888888', '"gold":9999999');
  const badRes = ctx._saveUnwrap(tampered);
  assert.equal(badRes.signed, true);
  assert.equal(badRes.ok, false, '竄改 payload 後 SIG1 驗章必須拒絕');

  // 舊版明文存檔須維持向後相容
  const legacyRes = ctx._saveUnwrap(payload);
  assert.equal(legacyRes.signed, false);
  assert.equal(legacyRes.ok, true);
  assert.equal(legacyRes.payload, payload);

  // _SAVE_SALT 與鍵名慣例不可被意外變動
  const dataSrc = readFileSync(join(ROOT, 'js', '00-data.js'), 'utf8');
  assert.ok(
    dataSrc.includes("const _SAVE_SALT = 'fb5#9c3a7e1d-save-integrity-salt-do-not-edit#a1b2c3';"),
    '_SAVE_SALT 必須與 v3.0 正式存檔一致'
  );
  const saveSrc = readFileSync(join(ROOT, 'js', '13-shop-save.js'), 'utf8');
  assert.ok(saveSrc.includes("'lineage_idle_save_'"), '存檔槽鍵名前綴 lineage_idle_save_ 不可變更');
});

test('v4.0 M0: 一體化分家守門（解鎖核心檔、保留資產邊界、擴充簽章目錄）', () => {
  const guardSrc = readFileSync(join(ROOT, '.claude', 'hooks', 'core-file-guard.mjs'), 'utf8');
  assert.ok(guardSrc.includes('^(assets|public)\\/'), 'core-file-guard 須持續守護 assets/ 與 public/ 邊界');
  assert.ok(!guardSrc.includes('是上游核心 js 的鏡像'), 'v4.0 應已解除 js/*.js 唯讀鏡像鎖');

  const codeStamp = readFileSync(join(ROOT, 'scripts', 'stamp-code-versions.mjs'), 'utf8');
  assert.ok(codeStamp.includes('styles|data|core|ui|audio'), 'stamp-code-versions 須涵蓋 v4.0 原生目錄');

  const swStamp = readFileSync(join(ROOT, 'scripts', 'stamp-sw-version.mjs'), 'utf8');
  assert.ok(
    swStamp.includes("['js', 'css', 'styles', 'data', 'core', 'ui', 'audio', 'mod', 'rpg']"),
    'stamp-sw-version 須涵蓋 v4.0 全目錄'
  );
});

test('v4.0 M3.1: mod-theme-lineage 退役、sync-upstream 封存、真實存檔完整結構與新模組零存檔污染守門', t => {
  assert.equal(existsSync(join(ROOT, 'mod', 'mod-theme-lineage.js')), false, 'mod/mod-theme-lineage.js 應已退役');
  assert.equal(existsSync(join(ROOT, 'scripts', 'sync-upstream.mjs')), false, 'scripts/sync-upstream.mjs 應已封存');
  assert.equal(existsSync(join(ROOT, 'scripts', 'legacy-upstream', 'sync-upstream.mjs')), true, '應封存於 scripts/legacy-upstream/sync-upstream.mjs');

  for (const rel of ['data/db-town-scenes.js', 'data/db-field-scenes.js', 'ui/l1-stage-idle.js']) {
    const src = readFileSync(join(ROOT, rel), 'utf8');
    assert.equal(src.includes('localStorage'), false, `${rel} 不可直接存取 localStorage`);
    assert.equal(src.includes('lineage_idle_save_'), false, `${rel} 不可碰觸正式存檔鍵`);
  }

  const files = Array.from({ length: 7 }, (_, i) =>
    join(ROOT, '.testdata', `fable5_save_${i + 1}_slot${i + 1}.json`));
  if (!files.some(f => existsSync(f))) return t.skip('未安裝本機私有存檔');

  const ctx = loadSaveSignerFromCore();
  for (const file of files) {
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, 'utf8');
    const decoded = ctx._saveUnwrap(raw);
    assert.ok(decoded.signed && decoded.ok, `${file} SIG1 驗章須通過`);
    const data = JSON.parse(decoded.payload);
    assert.ok(data && typeof data === 'object' && data.p && typeof data.p.cls === 'string', `${file} 須含合法角色職業`);
    assert.ok(typeof data.p.lv === 'number' && data.p.lv >= 1, `${file} 須含合法等級`);
    assert.ok(data.p.eq && typeof data.p.eq === 'object', `${file} 須含裝備結構`);
    assert.ok(Array.isArray(data.p.inv), `${file} 須含背包陣列`);
    assert.ok(data.wh && Array.isArray(data.wh.items), `${file} 須含倉庫陣列`);
    assert.ok(Array.isArray(data.pets), `${file} 須含寵物陣列`);
  }
});
