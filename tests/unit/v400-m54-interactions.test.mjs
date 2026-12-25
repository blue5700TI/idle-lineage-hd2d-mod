import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const WM = require('../../ui/l1-window-manager.js');

function sliceFn(src, sig, nextSig) {
  const start = src.indexOf(sig);
  assert.ok(start >= 0, 'missing signature: ' + sig);
  const end = src.indexOf(nextSig, start + sig.length);
  assert.ok(end > start, 'missing end signature: ' + nextSig);
  return src.slice(start, end);
}

test('M5.4 視窗暫收與還原（suspend / resume / release）', () => {
  const store = WM.createWindowStateStore(WM.WINDOW_DEFS, null);
  store.open('journal', 'clan');
  store.open('bag');
  store.focus('journal');
  assert.equal(store.getTopId(), 'journal');

  const snap1 = store.suspend('journal', 'siege');
  assert.ok(snap1);
  assert.equal(store.getOpenIds().includes('journal'), false);
  assert.equal(store.getMinimizedIds().includes('journal'), true);
  assert.equal(store.getState('journal').suspendedBy, 'siege');
  assert.equal(store.getTopId(), 'bag');

  assert.equal(store.resume(snap1), true);
  assert.equal(store.getOpenIds().includes('journal'), true);
  assert.equal(store.getState('journal').suspendedBy, null);
  assert.equal(store.getState('journal').subTab, 'clan');
  assert.equal(store.getTopId(), 'journal');

  // bag 原在最上層時，resume 後 bag 須維持最上層
  store.focus('bag');
  const snap2 = store.suspend('journal', 'siege');
  assert.equal(snap2.wasTop, false);
  assert.equal(store.resume(snap2), true);
  assert.equal(store.getTopId(), 'bag');
  assert.equal(store.getOpenIds().includes('journal'), true);

  // 暫收期間自行關閉 → resume 回 false，視窗維持關閉
  const snap3 = store.suspend('journal', 'siege');
  store.close('journal');
  assert.equal(store.getState('journal').suspendedBy, null);
  assert.equal(store.resume(snap3), false);
  assert.equal(store.getOpenIds().includes('journal'), false);

  // release → 維持縮小，但清掉 suspendedBy（收納列恢復顯示）
  store.open('journal', 'clan');
  const snap4 = store.suspend('journal', 'siege');
  store.release(snap4);
  assert.equal(store.getMinimizedIds().includes('journal'), true);
  assert.equal(store.getState('journal').suspendedBy, null);
});

function buildMapSandbox(overrides = {}) {
  const worldSrc = read('js/11-world-map.js');
  const code = [
    sliceFn(worldSrc, 'function prideHasTalisman(', 'function mapOptDisabled('),
    sliceFn(worldSrc, 'function mapOptDisabled(', 'function _mapItemName('),
    sliceFn(worldSrc, 'function _mapItemName(', 'let _mapLockPopSig ='),
    sliceFn(worldSrc, 'function syncMapSelectAvailability(', 'function onMapCategoryChange('),
  ].join('\n');

  const logs = [];
  let changeMapCalls = 0;
  const ctx = {
    MAP_CATEGORIES: {
      village: [{ v: 'town_flame_audience', t: '炎魔謁見所', questReq: 'demonTemple', affinityReq: 1000, c: '#ff6b35' }],
      special: [{ v: 'king_baranka_room', t: '魔獸軍王之室', needKey: 'item_king_key', c: '#f87171' }],
      tower: [
        { v: 'pride_2_10', t: '傲慢之塔2~10樓', prideReq: 'jenis', c: '#fca5a5' },
        { v: 'pride_11_20', t: '傲慢之塔11~20樓', prideReq: 11, c: '#fca5a5' },
      ],
    },
    MAP_REGIONS: [
      { key: 'rastabad', label: '拉斯塔巴德', maps: [{ v: 'town_flame_audience', t: '炎魔謁見所' }, { v: 'demon_temple', t: '魔族神殿' }] },
      { key: 'tower', label: '傲慢之塔', maps: [{ v: 'pride_2_10', t: '傲慢之塔2~10樓' }, { v: 'pride_11_20', t: '傲慢之塔11~20樓' }] },
    ],
    DB: {
      items: {
        item_king_key: { n: '軍王的鑰匙' },
        item_shadow_temple_key: { n: '暗影神殿鑰匙' },
        pass_11: { n: '傲慢之塔傳送符(11F)', prideTier: 11, prideKind: 'pass' },
      },
    },
    TRIAL_50_CFG: {
      mage: { npc: '迪嘉勒廷', stages: [{ id: 'item_spy_report', nm: '間諜報告書', cnt: 1, hint: '於大洞穴隱遁者村莊地區擊殺魔族暗殺團' }] },
    },
    player: { cls: 'mage', lv: 85, trialStage: 1, demonTempleOpen: false, flameAffinity: 500, inv: [], prideBeatJenis: false, classicMode: false },
    mercRoleSafeAreaOnly: () => false,
    regionMapList: (cat) => ctx.MAP_CATEGORIES[cat === 'rastabad' ? 'village' : cat] || [],
    mapEntryOf: (v) => {
      for (const c in ctx.MAP_CATEGORIES) {
        const hit = ctx.MAP_CATEGORIES[c].find((x) => x.v === v);
        if (hit) return hit;
      }
      return null;
    },
    updateMapLockHint: () => {},
    logSys: (msg) => logs.push(String(msg)),
    changeMap: () => { changeMapCalls += 1; throw new Error('不得觸發 changeMap'); },
    document: { getElementById: () => null },
    ...overrides,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { ctx, logs, getChangeMapCalls: () => changeMapCalls };
}

test('M5.4 mapLockReasons 與 mapOptDisabled 完全一致且包含進度', () => {
  const { ctx } = buildMapSandbox();
  const flame = ctx.MAP_CATEGORIES.village[0];
  const king = ctx.MAP_CATEGORIES.special[0];
  const p2 = ctx.MAP_CATEGORIES.tower[0];
  const p11 = ctx.MAP_CATEGORIES.tower[1];

  const rFlame = ctx.mapLockReasons(flame);
  assert.equal(ctx.mapOptDisabled(flame), true);
  assert.equal(rFlame.length, 2);
  assert.ok(rFlame[0].includes('間諜報告書'));
  assert.ok(rFlame[1].includes('500/1000'));

  const rKing = ctx.mapLockReasons(king);
  assert.equal(ctx.mapOptDisabled(king), rKing.length > 0);
  assert.ok(rKing[0].includes('軍王的鑰匙'));

  const rP2 = ctx.mapLockReasons(p2);
  assert.equal(ctx.mapOptDisabled(p2), rP2.length > 0);
  assert.ok(rP2[0].includes('潔尼斯女王'));

  const rP11 = ctx.mapLockReasons(p11);
  assert.equal(ctx.mapOptDisabled(p11), rP11.length > 0);
  assert.ok(rP11[0].includes('11~20 樓'));

  // 全數解鎖
  ctx.player.demonTempleOpen = true;
  ctx.player.flameAffinity = 1005;
  ctx.player.inv = [{ id: 'item_king_key', cnt: 1 }, { id: 'pass_11', cnt: 1 }];
  ctx.player.prideBeatJenis = true;
  for (const m of [flame, king, p2, p11]) {
    const rs = ctx.mapLockReasons(m);
    assert.equal(rs.length, 0);
    assert.equal(ctx.mapOptDisabled(m), false);
  }
});

test('M5.4 syncMapSelectAvailability 原位翻轉不重建不換圖', () => {
  const opts = [
    { value: 'demon_temple', disabled: false, style: { color: '#9b2c2c' }, title: '' },
    { value: 'town_flame_audience', disabled: true, style: { color: '#64748b' }, title: 'old' },
  ];
  const sel = { value: 'demon_temple', options: opts };
  const catSel = { value: 'rastabad' };
  const { ctx, logs, getChangeMapCalls } = buildMapSandbox({
    player: { cls: 'mage', lv: 85, trialStage: 2, demonTempleOpen: true, flameAffinity: 999, inv: [], prideBeatJenis: false, classicMode: false },
    document: { getElementById: (id) => id === 'map-select' ? sel : (id === 'map-category' ? catSel : null) },
  });

  // 999 仍停用
  ctx.syncMapSelectAvailability();
  assert.equal(opts[1].disabled, true);
  assert.ok(opts[1].title.includes('999/1000'));
  assert.equal(sel.value, 'demon_temple');
  assert.equal(sel.options, opts);

  // 999 → 1000 立即放行並通知一次
  ctx.player.flameAffinity = 1000;
  ctx.mapAccessOnAffinity(999, 1000);
  assert.equal(opts[1].disabled, false);
  assert.equal(opts[1].style.color, '#ff6b35');
  assert.equal(opts[1].title, '');
  assert.equal(sel.value, 'demon_temple');
  assert.equal(sel.options, opts);
  assert.equal(logs.length, 1);
  assert.ok(logs[0].includes('1000') && logs[0].includes('炎魔謁見所'));

  // 1000 → 1001 不再重複通知
  ctx.player.flameAffinity = 1001;
  ctx.mapAccessOnAffinity(1000, 1001);
  assert.equal(logs.length, 1);
  assert.equal(getChangeMapCalls(), 0);
});

test('M5.4 原始碼守門（倉庫收合、宣戰還原、友好度、NPC 光圈與 HTML）', () => {
  const world = read('js/11-world-map.js');
  const kill = read('js/05-kill-progression.js');
  const css = read('styles/client-shell.css');
  const html = read('index.html');
  const clan = read('js/25-clan-system.js');

  assert.match(world, /if\s*\(_prevMapForWh\s*!==\s*mapState\.current\)\s*\{\s*try\s*\{\s*if\s*\(typeof closeWarehouseWindow === 'function'\)\s*closeWarehouseWindow\(\);/);
  const closeNpcBody = sliceFn(world, 'function closeNpcInteraction()', 'const NPC_SPR =');
  assert.ok(closeNpcBody.includes('clanSiegeEndSession(true)'), 'closeNpcInteraction 須還原宣戰暫收');
  assert.equal(/closeWarehouseWindow\s*\(/.test(closeNpcBody), false, 'closeNpcInteraction 不得無條件關倉');

  assert.ok(clan.includes('suspendWindow(') && clan.includes('resumeWindow(') && clan.includes('releaseWindow('));
  assert.match(kill, /if\s*\(mapState\.current === 'demon_temple'\)\s*\{\s*let _fa0 = player\.flameAffinity \|\| 0;\s*player\.flameAffinity = _fa0 \+ 1;\s*if\s*\(typeof mapAccessOnAffinity === 'function'\)\s*mapAccessOnAffinity\(_fa0, player\.flameAffinity\);\s*\}/);

  const beforeBlock = css.slice(css.indexOf('#town-npc-map .town-npc::before'));
  assert.ok(beforeBlock.includes('pointer-events: none;'), '指向光圈不得攔截滑鼠');
  const hoverRule = css.slice(css.indexOf('#town-npc-map .town-npc:hover,'));
  const hoverEnd = hoverRule.indexOf('}');
  assert.equal(/scale\s*\(/.test(hoverRule.slice(0, hoverEnd)), false, 'hover 規則不得再套用 scale 位移');
  assert.ok(html.includes('id="map-lock-hint"'), 'index.html 須包含 #map-lock-hint');
});
