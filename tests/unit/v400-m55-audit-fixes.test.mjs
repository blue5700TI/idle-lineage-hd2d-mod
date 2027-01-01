import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const GS = require('../../core/game-settings.js');
const TOWN_SCENES = require('../../data/db-town-scenes.js');
const FIELD_SCENES = require('../../data/db-field-scenes.js');

test('M5.5 SW reconcileCode 保留全部城鎮/野外/殿堂大底圖並淘汰舊 rpg/ui', async () => {
  const swSrc = read('sw.js');
  const start = swSrc.indexOf('async function reconcileCode(keep)');
  const end = swSrc.indexOf('// 舊制 code-<hash> 桶收尾:', start);
  assert.ok(start >= 0 && end > start, '找不到 reconcileCode');
  const fnSrc = swSrc.slice(start, end) + '\n}';

  const deleted = [];
  const entries = [];
  const origin = 'http://127.0.0.1:8766';
  const townUrls = [...new Set(Object.values(TOWN_SCENES.TOWN_HD_BACKDROPS))];
  const fieldUrls = [...new Set(Object.values(FIELD_SCENES.FIELD_THEME_ASSETS))];
  const keep = [
    ...townUrls,
    ...fieldUrls,
    'rpg/arenas/arena_baphomet.jpg?v=1',
    'rpg/ui/l1_btn_9slice_hd.png?v=l1hd3',
    'rpg/ui/fonts/Cubic_11.woff2?v=cubic11v1500',
  ];
  for (const u of keep) entries.push(origin + '/' + u);
  entries.push(origin + '/rpg/ui/l1_btn_9slice_hd.png?v=l1hd1');
  entries.push(origin + '/rpg/ui/fonts/Cubic_11.woff2?v=l1f1');

  const cache = {
    keys: async () => entries.map((url) => ({ url })),
    delete: async (req) => { deleted.push(req.url); },
  };
  const ctx = {
    self: { location: { origin, href: origin + '/sw.js' } },
    CODE_CACHE: 'code-fixed',
    openNamedCache: async () => cache,
    URL,
    Set,
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);
  await ctx.reconcileCode(keep);

  assert.equal(townUrls.length, 23, '應涵蓋全 23 張城鎮大底圖');
  assert.equal(fieldUrls.length, 16, '應涵蓋全 16 張野外大底圖');
  assert.deepEqual(
    deleted.sort(),
    [
      origin + '/rpg/ui/fonts/Cubic_11.woff2?v=l1f1',
      origin + '/rpg/ui/l1_btn_9slice_hd.png?v=l1hd1',
    ],
    '僅應刪除舊版 UI 與字型，不得誤刪任何大底圖'
  );

  // rpg-scene.js getKeepUrls 必須整合 TOWN_HD_BACKDROPS 與 FIELD_THEME_ASSETS
  const rpgSrc = read('rpg/rpg-scene.js');
  assert.ok(rpgSrc.includes('TOWN_HD_BACKDROPS') && rpgSrc.includes('FIELD_THEME_ASSETS'));
});

test('M5.5 沙盒 Storage.prototype.clear 與快照/備份/身分證防護', () => {
  const sbSrc = read('mod/mod-sandbox-rules.js');
  assert.ok(sbSrc.includes('var origClear = Storage.prototype.clear;'));
  assert.ok(sbSrc.includes('Storage.prototype.clear = function ()'));
  assert.ok(sbSrc.includes('SANDBOX_PREFIX'));

  const saveEng = read('core/save-engine.js');
  assert.ok(saveEng.includes("k.indexOf('mod_sandbox_v1') === 0"));
  assert.ok(saveEng.includes('window.__l1SuppressCloseFlush = true;'));
  assert.ok(saveEng.includes('window.AFK_STORAGE = { openModal: openModal, closeModal: closeModal };'));
  assert.ok(saveEng.includes('魔改沙盒進行中，請先退出沙盒再執行換發身分證。'));

  const snapSrc = read('mod/mod-snapshots.js');
  assert.ok(snapSrc.includes('window.__l1SuppressCloseFlush = true;'));
  assert.ok(snapSrc.includes("reason: 'write_failed'"));
  assert.ok(snapSrc.match(/async function deleteSnapshot[\s\S]{0,120}isSandboxActive\(\)/));
  assert.ok(snapSrc.match(/async function setLocked[\s\S]{0,120}isSandboxActive\(\)/));

  const bootSrc = read('mod/mod-bootstrap.js');
  const shellSrc = read('mod/mod-shell-integrate.js');
  assert.ok(bootSrc.includes('data-act="del"') && bootSrc.includes('if (isSandboxRunning())'));
  assert.ok(shellSrc.includes('openVaultModal') && shellSrc.includes('isSandboxRunning()'), '傳統右欄存檔分頁已統一委派保險箱彈窗並維持沙盒提醒');
});

test('M5.5 關頁抑制、回選角清浮窗、攻城開戰防彈窗與設定接線', () => {
  const shopSrc = read('js/13-shop-save.js');
  assert.ok(shopSrc.includes('window.__l1SuppressCloseFlush'));
  const retIdx = shopSrc.indexOf('function returnToCharacterSelect()');
  const retBody = shopSrc.slice(retIdx, shopSrc.indexOf('function renderLoadSelect()', retIdx));
  assert.ok(retBody.includes('clanSiegeEndSession(false)'));
  assert.ok(retBody.includes('closeNpcInteraction()'));
  assert.ok(retBody.includes('closeWarehouseWindow()'));
  assert.ok(retBody.includes('_mapLockClosePop(false)'));

  const worldSrc = read('js/11-world-map.js');
  const siegeIdx = worldSrc.indexOf('function startSiege(');
  const siegeBody = worldSrc.slice(siegeIdx, worldSrc.indexOf('function endSiege(', siegeIdx));
  assert.ok(siegeBody.indexOf('clanSiegeEndSession(false)') < siegeBody.indexOf('changeMap(true)'));

  const item7 = GS.SETTINGS_SPEC.find((s) => s.num === 7);
  assert.deepEqual(item7.toggles, ['modalguard', 'sellconfirm', 'locksafe', 'buyercompat']);

  const blockHtml = read('scripts/afk-plugin-block.html');
  assert.ok(blockHtml.includes('ui/l1-field-fx.js'));
  assert.ok(blockHtml.includes('ui/l1-field-walk.js'));
  assert.ok(blockHtml.includes('ui/l1-field-stage.js'));

  const offlineSrc = read('core/offline-engine.js');
  assert.equal(offlineSrc.includes('proto.getItem = function'), false, '離線剖析不得再二次覆寫 Storage.prototype');
});

test('M5.5 手機讓位、NPC 浮窗層級、Escape 鏈與效能守衛', () => {
  const mobSrc = read('ui/mobile-compact.js');
  assert.equal(mobSrc.includes('#afk-no-such-element'), false, '不得再退化為假選擇器');
  assert.ok(mobSrc.includes('#autosell-rule-modal'));
  assert.ok(mobSrc.includes('button:not(#map-lock-hint)'));

  const loginCss = read('styles/login-shrine.css');
  assert.ok(loginCss.includes('#main-menu:not(.hidden)'));

  const shellCss = read('styles/client-shell.css');
  assert.ok(shellCss.includes('body.m-mobile #map-lock-pop'));
  assert.ok(shellCss.includes('z-index: 9650;'));
  assert.ok(shellCss.includes(':has(#town-interaction-container:not(.hidden))'));

  const winCss = read('styles/windows.css');
  assert.equal(winCss.includes('l1_hp_bar_hd.png?v=l1hd1'), false);
  assert.equal(winCss.includes('l1_mp_bar_hd.png?v=l1hd1'), false);
  assert.equal(winCss.includes('url("../rpg/ui/l1_btn_9slice_hd.png")'), false);

  const tokCss = read('styles/tokens.css');
  assert.ok(tokCss.includes('Cubic_11.woff2?v=cubic11v1500'));

  const dockSrc = read('ui/l1-dock.js');
  assert.equal(dockSrc.includes('data-open-sub="eff"'), false, '戰情儀表板不可再指向不存在的 eff 子分頁');
  assert.ok(dockSrc.includes('document.hidden) return;'));
  assert.ok(dockSrc.includes('ambientObserver.disconnect()'));
  assert.ok(dockSrc.includes('lastTownCoverKey'));
  assert.ok(dockSrc.includes('lastBuffVisKey'));

  const fsSrc = read('ui/l1-field-stage.js');
  assert.ok(fsSrc.includes('cancelAnimationFrame(pendingAlign)'));
  assert.ok(fsSrc.includes("quality === 'eco'"));
});

test('M5.5-A 近戰常駐前線、自然步行節奏與前進邁步狀態', () => {
  const motions = [];
  let curFrom = 'none';
  const view = {
    dataset: {}, children: [], contains: () => true, removeAttribute() { delete this.dataset.m5; },
    appendChild(n) { this.children.push(n); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }),
  };
  const sprite = {
    isConnected: true,
    getBoundingClientRect: () => ({ left: 260, width: 100, bottom: 373 }),
    animate(frames, opts) {
      const m = { frames, duration: opts.duration, currentTime: 0, cancel() { this.cancelled = true; } };
      motions.push(m);
      return m;
    },
  };
  const ctx = vm.createContext({
    document: { querySelector: () => view, addEventListener() {} },
    state: {}, mapState: { current: 'zone_10' }, DB: { items: {} },
    _vfxSlotRect: () => ({ left: 560, top: 200, width: 100, height: 140 }),
    getComputedStyle: () => ({ translate: curFrom }),
    L1_GAME_SETTINGS: { getQualityMode: () => 'classic_hd2d' },
  });
  ctx.window = ctx;
  vm.runInContext(read('ui/l1-field-stage.js'), ctx);
  const stage = ctx.L1_FIELD_STAGE;
  stage.sync();
  const actor = { d: { aspd: 0.25 } };

  // 長距離接敵：均速步行、常駐前線 >= 2000ms、前進中 approaching === true
  stage.attack(actor, sprite, 1, 0);
  const mLong = motions.at(-1);
  assert.ok(mLong.contact.approach >= 150, '長距離 approach 應 >= 150ms');
  assert.ok(mLong.contact.back - mLong.contact.approach >= 2000, '近戰打完應常駐前線 >= 2000ms');
  assert.equal(mLong.frames[0].easing, 'linear', '前進段應採線性均速步行');
  mLong.currentTime = 20;
  assert.equal(stage.approaching(sprite), true);
  mLong.currentTime = mLong.contact.approach;
  assert.equal(stage.approaching(sprite), false);

  // 景深跟著實際腳底位置走：出發＝站位層級、抵達＝接敵點層級、走回後復原
  const layer = (b) => Math.max(1, Math.min(28, 25 - Math.floor(b / 9)));
  const { approach, back, end, y } = mLong.contact;
  assert.notEqual(layer(140 - y), layer(140), '此情境的接敵點應與站位不同層，才驗得到景深');
  for (const [t, dy] of [[0, 0], [approach / 2, y / 2], [approach, y], [back - 1, y], [end, 0]]) {
    mLong.currentTime = t;
    assert.equal(stage.depth(sprite, 140), layer(140 - dy), `t=${t} 的景深`);
  }
  assert.equal(stage.depth({}, 77), 17, '沒有動作的角色維持站位層級');
  assert.equal((read('js/09-vfx-render.js').match(/L1_FIELD_STAGE\.depth\(/g) || []).length, 2, '玩家與傭兵都須由 depth() 決定層級');
  assert.ok(!read('ui/l1-field-stage.js').includes('style.zIndex'), '舞台不可自行寫 zIndex，會與 js/09 每輪更新互蓋');

  // 原地貼怪連砍（距離 <= 18px）：approach <= 30ms、lunge === 0 不前後抽搐、不觸發邁步
  curFrom = mLong.contact.x + 'px ' + mLong.contact.y + 'px';
  stage.attack(actor, sprite, 1, 0);
  const mStay = motions.at(-1);
  assert.ok(mStay.contact.approach <= 30, '原地續砍 approach 應 <= 30ms');
  assert.equal(mStay.frames[2].translate, mStay.frames[1].translate, '原地續砍 lunge 應為 0 不抽搐');
  assert.equal(stage.approaching(sprite), false);
});

test('M5.5-B 高攻速續接不降速、engage 主動接敵與微補跑不清場守門', () => {
  const motions = [];
  let curFrom = 'none';
  const liveSlots = [{ dataset: { uid: '1' } }];
  const view = {
    dataset: {}, children: [], contains: () => true, removeAttribute() { delete this.dataset.m5; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }),
    querySelectorAll: (sel) => (sel === '.mob-target[data-uid]' ? liveSlots : []),
  };
  const sprite = {
    isConnected: true,
    getBoundingClientRect: () => ({ left: 260, width: 100, bottom: 373 }),
    animate(frames) {
      const m = { frames, currentTime: 0, playState: 'running', cancel() { this.cancelled = true; } };
      motions.push(m);
      return m;
    },
  };
  const ctx = vm.createContext({
    document: { querySelector: () => view, addEventListener() {} },
    state: {}, mapState: { current: 'zone_39' }, DB: { items: {} },
    _vfxSlotRect: () => ({ left: 660, top: 200, width: 100, height: 140 }),
    getComputedStyle: () => ({ translate: curFrom }),
    L1_GAME_SETTINGS: { getQualityMode: () => 'classic_hd2d' },
  });
  ctx.window = ctx;
  vm.runInContext(read('ui/l1-field-stage.js'), ctx);
  const stage = ctx.L1_FIELD_STAGE;
  stage.sync();
  const actor = { d: { aspd: 0.15 } };

  // 1) 同目標高攻速續接：沿用剩餘抵達時間，絕不拖慢成阿基里斯效應，且步行速度維持自然不瞬閃（220–480ms）
  stage.attack(actor, sprite, 1, 0);
  const m1 = motions.at(-1);
  assert.ok(m1.contact.approach >= 220 && m1.contact.approach <= 480, '長距離 approach 應介於 220–480ms（自然步行防閃現）');
  m1.currentTime = 140;
  curFrom = '120px -20px';
  stage.attack(actor, sprite, 1, 0);
  const m2 = motions.at(-1);
  assert.ok(
    Math.abs(m2.contact.approach - (m1.contact.approach - 140)) <= 2,
    `續接 approach(${m2.contact.approach}) 應等於剩餘抵達時間(${m1.contact.approach - 140})`
  );
  // 1b) 若 getComputedStyle 瞬間回傳 none，仍以數學插值接續當前座標不閃回原點
  m2.currentTime = 50;
  curFrom = 'none';
  stage.attack(actor, sprite, 1, 0);
  const m3 = motions.at(-1);
  assert.notEqual(m3.frames[0].translate, 'none', '進行中動畫即使 getComputedStyle 回傳 none 亦不可閃回原點');

  // 2) engage()：未追蹤或換目標時主動接敵；已在追蹤同目標時不重複重置
  const beforeEngage = motions.length;
  stage.engage([{ actor, el: sprite, uid: '1', lane: 0 }]);
  assert.equal(motions.length, beforeEngage, '已在追蹤同目標時 engage 不應重置動畫');
  liveSlots.push({ dataset: { uid: '2' } });
  stage.engage([{ actor, el: sprite, uid: '2', lane: 0 }]);
  assert.equal(motions.length, beforeEngage + 1, '目標切換時 engage 應立即主動接敵');

  // 3) 源碼守門：js/03-combat-core.js 僅於背景或長補跑(>=1s)才執行 _vfxClearAll()
  const core = read('js/03-combat-core.js');
  assert.match(core, /if \(_hidden \|\| owed >= 10\)\s*\{\s*try\s*\{\s*if \(typeof _vfxClearAll === 'function'\) _vfxClearAll\(\)/);

  // 4) 大體型 boss-zoom（如克特 size=90）貼身三角包圍圈：不退距膨脹、lane 0..2 兩兩間距 >= 22px 且皆在左側
  const body = {
    complete: true, naturalWidth: 100, naturalHeight: 120, src: 'idle_0.png',
    alt: '克特',
    getBoundingClientRect: () => ({ left: 500, top: 180, width: 100, height: 120 }),
  };
  ctx._mobImgAnchor = () => ({ hc: .5, vc: .1, bc: .85 });
  const bossSlot = {
    dataset: { uid: '99' },
    style: { getPropertyValue() {}, setProperty() {} },
    getBoundingClientRect: () => ({ left: 500, top: 180, width: 100 }),
    querySelector: () => ({ classList: { contains: () => false }, querySelector: () => body }),
  };
  view.querySelectorAll = (sel) => (sel === '.mob-target[data-uid]' ? [bossSlot] : []);
  ctx._vfxSlotRect = () => ({ left: 500, top: 180, width: 100, height: 120 });
  stage.align();
  const bp = stage.point(99);
  assert.ok(bp && bp.size >= 80, 'boss-zoom 樣本高度應 >= 80px');
  const lanePos = [];
  for (const lane of [0, 1, 2]) {
    curFrom = 'none';
    const laneEl = {
      isConnected: true, style: { bottom: '77px' },
      getBoundingClientRect: () => ({ left: 260, width: 100, bottom: 373 }),
      animate(frames) {
        const m = { frames, currentTime: 0, playState: 'running', cancel() { this.cancelled = true; } };
        motions.push(m);
        return m;
      },
    };
    stage.attack(actor, laneEl, 99, lane);
    const m = motions.at(-1);
    const finalCx = 310 + m.contact.x;
    const finalY = m.contact.y;
    lanePos.push({ lane, finalCx, finalY });
    assert.ok(finalCx < bp.cx, `lane ${lane} 應在怪物左側維持 3 向變身正向揮刀`);
  }
  const leadGap = bp.cx - lanePos[0].finalCx;
  assert.ok(leadGap >= 35 && leadGap <= 52, `主角對 boss-zoom 刀距應在 35–52px，實際 ${leadGap}`);
  for (let i = 0; i < lanePos.length; i++) {
    for (let j = i + 1; j < lanePos.length; j++) {
      const d = Math.hypot(lanePos[i].finalCx - lanePos[j].finalCx, lanePos[i].finalY - lanePos[j].finalY);
      assert.ok(d >= 22, `lane ${i} 與 lane ${j} 間距應 >= 22px，實際 ${d.toFixed(1)}`);
    }
  }
});

test('橫幅讓位：彈窗清單與手機層一致、基礎設施不可關', () => {
    const css = read('styles/banner-offset.css');
    const mobile = read('ui/mobile-compact.js');
    for (const name of ['DEFAULT_MODAL_HOSTS', 'DEFAULT_MODAL_BOXES']) {
        const list = mobile.match(new RegExp(`var ${name} = '([^']+)'`))[1];
        assert.ok(css.includes(`:is(${list})`), `styles/banner-offset.css 的彈窗清單須與 ${name} 一致`);
    }
    const base = read('afk-toggles.js');
    assert.ok(base.includes('window.AFK_BANNER = {') && !mobile.includes('window.AFK_BANNER = {'), '橫幅讓位須留在不可停用的 afk-toggles.js');
    assert.match(read('js/00-data.js'), /appendChild\(bar\);\s+if \(window\.AFK_BANNER\)/, '橫幅掛上後須立刻重量高度');
    assert.ok(!base.includes("id: 'nobanner'"), '已退役的開關不可留在面板');
});
