import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRpgSceneBundleSource } from './_rpg-scene-source.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

const AudioEngine = require(join(ROOT, 'audio', 'audio-engine.js'));
const ModeController = require(join(ROOT, 'core', 'mode-controller.js'));
const WinMgr = require(join(ROOT, 'ui', 'l1-window-manager.js'));
const Dock = require(join(ROOT, 'ui', 'l1-dock.js'));

function createMemStorage(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('v4.0 M2: 統一音景引擎 JSON 讀寫、雙模式 BGM 嚴格互斥與 17 種合成音色', () => {
  const mem = createMemStorage({
    fb5_sfx: JSON.stringify({ on: false, vol: 50 }),
    fb5_bgm: JSON.stringify({ on: false, vol: 40 }),
  });
  let idleStopped = 0;
  let idleTicked = 0;
  let playedUrls = [];
  let pausedCount = 0;
  let oscCount = 0;
  const makeParam = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });

  function MockAudio() {
    this.src = '';
    this.paused = true;
    this.volume = 0;
    this.currentTime = 0;
    this.play = () => {
      this.paused = false;
      playedUrls.push(this.src);
      return Promise.resolve();
    };
    this.pause = () => {
      this.paused = true;
      pausedCount++;
    };
  }
  function MockAudioCtx() {
    this.currentTime = 0;
    this.sampleRate = 22050;
    this.state = 'running';
    this.destination = {};
    this.createOscillator = () => ({ type: 'sine', frequency: makeParam(), connect() {}, start() { oscCount++; }, stop() {} });
    this.createGain = () => ({ gain: makeParam(), connect() {} });
    this.createBiquadFilter = () => ({ type: 'lowpass', frequency: makeParam(), Q: makeParam(), connect() {} });
    this.createBuffer = (_c, len) => ({ sampleRate: 22050, getChannelData: () => new Float32Array(len) });
    this.createBufferSource = () => ({ buffer: null, connect() {}, start() {}, stop() {} });
  }

  const eng = AudioEngine.createAudioEngine({
    storage: mem,
    Audio: MockAudio,
    AudioContext: MockAudioCtx,
    stopIdleBgm: () => { idleStopped++; },
    tickIdleBgm: () => { idleTicked++; },
  });

  // 預設靜音保護
  assert.equal(eng.getSfxState().on, false);
  assert.equal(eng.getBgmState().on, false);
  assert.equal(eng.playCue('ui_click'), false);

  // 開啟音效與音樂：正確存為 JSON 並可觸發合成音色
  assert.equal(eng.toggleSfx(), true);
  assert.equal(JSON.parse(mem.getItem('fb5_sfx')).on, true);
  assert.ok(oscCount >= 1);

  assert.equal(eng.toggleBgm(), true);
  assert.equal(JSON.parse(mem.getItem('fb5_bgm')).on, true);

  // 進入 2D 殿堂鎖定 BGM 通道，停止放置曲目並播放專屬 BOSS 曲目
  const res = eng.enterRpgBgm('kurt');
  assert.equal(eng.isRpgBgmLocked(), true);
  assert.equal(res.track, 'music125');
  assert.ok(idleStopped >= 1);
  assert.ok(playedUrls.some((u) => u.endsWith('assets/bgm/music125.mp3')));

  // 離開 2D 解鎖並交還放置端 BGM
  eng.exitRpgBgm();
  assert.equal(eng.isRpgBgmLocked(), false);
  assert.ok(pausedCount >= 1);
  assert.ok(idleTicked >= 1);

  // 17 種古典 cue 完整保留
  assert.ok(eng.CUE_NAMES.length >= 17);
});

test('v4.0 M2: ModeController 原生編排 IDLE↔RPG 切換、寫入鎖與離線游標推進', async () => {
  const cls = new Set(['l1-v4-client']);
  const fakeDoc = {
    documentElement: {
      classList: {
        add: (c) => cls.add(c),
        remove: (c) => cls.delete(c),
        contains: (c) => cls.has(c),
      },
    },
    getElementById: (id) => (id === 'game-screen' ? { classList: { contains: () => false } } : null),
  };

  let timersRunning = true;
  let stamps = 0;
  let dockMode = 'idle';
  let bgmEntered = null;
  let bgmExited = 0;
  let rtMode = 'IDLE';

  const mockRuntime = {
    MODES: { IDLE: 'IDLE', RPG: 'RPG', TRANSITION: 'TRANSITION' },
    getStatus: () => ({ isWriter: true, mode: rtMode }),
    acquireWriterLock: async () => true,
    switchMode: async (target, hooks) => {
      if (hooks && hooks.onExit) await hooks.onExit(rtMode, target);
      rtMode = target;
      if (hooks && hooks.onEnter) await hooks.onEnter(target, rtMode);
      return { ok: true, mode: rtMode };
    },
  };

  const ctrl = ModeController.createModeController({
    document: fakeDoc,
    window: { innerWidth: 1280 },
    runtime: mockRuntime,
    audio: {
      enterRpgBgm: (b) => { bgmEntered = b; },
      exitRpgBgm: () => { bgmExited++; },
    },
    dock: {
      setMode: (m) => { dockMode = m; },
    },
    isIdleRunning: () => timersRunning,
    stopTimers: () => { timersRunning = false; },
    startTimers: () => { timersRunning = true; },
    stampOffline: () => { stamps++; },
  });

  assert.equal(ctrl.isEmbeddedClientReady(), true);
  assert.equal(ctrl.getMode(), 'IDLE');

  const ent = await ctrl.enterRpg({ embedded: true, bossId: 'dk', dockAdapter: { id: 'adp' } });
  assert.equal(ent.ok, true);
  assert.equal(ctrl.isRpgActive(), true);
  assert.equal(ctrl.isEmbeddedActive(), true);
  assert.equal(cls.has('l1-mode-rpg'), true);
  assert.equal(timersRunning, false);
  assert.equal(dockMode, 'rpg');
  assert.equal(bgmEntered, 'dk');
  assert.equal(stamps, 1);

  const ext = await ctrl.exitRpg();
  assert.equal(ext.ok, true);
  assert.equal(ctrl.getMode(), 'IDLE');
  assert.equal(cls.has('l1-mode-rpg'), false);
  assert.equal(timersRunning, true);
  assert.equal(dockMode, 'idle');
  assert.equal(bgmExited, 1);
  assert.equal(stamps, 2);
});

test('v4.0 M2: 領域視窗系統化重組、向後相容別名路由與 0 死按鈕／圖示資產實存驗證', () => {
  // 1. 領域視窗不再存在混裝「workbench」怪獸窗，並正確涵蓋 10 大領域
  const winIds = WinMgr.WINDOW_DEFS.map((d) => d.id);
  assert.deepEqual(winIds, ['stats', 'equip', 'bag', 'skill', 'community', 'journal', 'codex', 'assistant', 'settings', 'system']);

  // 2. workbench:* 別名自動正確導流至對應領域視窗與子分頁
  assert.deepEqual(WinMgr.resolveWindowTarget('workbench', 'enhance'), { winId: 'bag', subTab: 'enhance' });
  assert.deepEqual(WinMgr.resolveWindowTarget('workbench', 'sim_ab'), { winId: 'equip', subTab: 'sim_ab' });
  assert.deepEqual(WinMgr.resolveWindowTarget('workbench', 'sim_calc'), { winId: 'equip', subTab: 'sim_calc' });
  assert.deepEqual(WinMgr.resolveWindowTarget('workbench', 'analytics'), { winId: 'journal', subTab: 'analytics' });
  assert.deepEqual(WinMgr.resolveWindowTarget('workbench', 'smartafk'), { winId: 'settings', subTab: 'auto' });
  assert.deepEqual(WinMgr.resolveWindowTarget('workbench', 'legion'), { winId: 'community', subTab: 'legion' });
  assert.deepEqual(WinMgr.resolveWindowTarget('workbench', 'sandbox'), { winId: 'settings', subTab: 'sandbox' });
  assert.deepEqual(WinMgr.resolveWindowTarget('workbench', 'squad'), { winId: 'community', subTab: 'squad' });

  // 3. 修復了舊版的死 API / 死 DOM ID
  const winSrc = readFileSync(join(ROOT, 'ui', 'l1-window-manager.js'), 'utf8');
  assert.equal(winSrc.includes('MOD_BOOTSTRAP'), false, '不可再呼叫不存在的 MOD_BOOTSTRAP');
  assert.equal(winSrc.includes('afk-dex-btn'), false, '不可再呼叫不存在的 #afk-dex-btn');
  assert.equal(winSrc.includes('afk-wiki-btn'), false, '不可再呼叫不存在的 #afk-wiki-btn');
  assert.equal(winSrc.includes('afk-train-btn'), false, '不可再呼叫不存在的 #afk-train-btn');
  assert.equal(winSrc.includes('afk-dograce-btn'), false, '不可再呼叫不存在的 #afk-dograce-btn');
  assert.ok(winSrc.includes('MOD_PRIVATE_HUB'));
  assert.ok(winSrc.includes('m-afk-nav-dex'));
  assert.ok(winSrc.includes('m-afk-nav-wiki'));
  assert.ok(winSrc.includes('m-afk-nav-train'));
  assert.ok(winSrc.includes('m-afk-nav-dograce'));
  assert.ok(winSrc.includes('afk-isearch'));

  // 4. 驗證 F1/F2/F3 全 24 顆快捷圖示檔皆真實存在於磁碟
  for (const p of [1, 2, 3]) {
    for (const slot of Dock.QUICK_PAGES[p]) {
      assert.equal(existsSync(join(ROOT, slot.icon)), true, `遺失快捷圖示檔案: ${slot.icon}`);
    }
  }

  // 5. 嵌入式 2D 模式無重複底座與鏡頭補償檢查
  const sceneSrc = readRpgSceneBundleSource();
  assert.ok(sceneSrc.includes('is-embedded'));
  assert.ok(sceneSrc.includes('rpg-embedded-topbar'));
  assert.ok(sceneSrc.includes('l1-shared-buff-dock'));
  assert.ok(sceneSrc.includes('L1_MODE_CTRL'));
  assert.ok(sceneSrc.includes('L1_AUDIO'));

  // 6. index.html 與 afk-plugin-block.html 成對掛載 audio-engine.js 與 mode-controller.js
  for (const rel of ['index.html', 'scripts/afk-plugin-block.html']) {
    const html = readFileSync(join(ROOT, rel), 'utf8');
    assert.ok(html.includes('audio/audio-engine.js'), `${rel} 須載入 audio/audio-engine.js`);
    assert.ok(html.includes('core/mode-controller.js'), `${rel} 須載入 core/mode-controller.js`);
  }
});

test('v4.0 M2: 嵌入式 2D 殿堂彈窗採舞台內安全區定位（避開 38px 雙龍底座探出）', () => {
  const shellCss = readFileSync(join(ROOT, 'styles', 'client-shell.css'), 'utf8');
  const modalBlockMatch = shellCss.match(/#mod-rpg-overlay\.is-embedded\s+#rpg-boss-hall-modal[\s\S]*?\{([\s\S]*?)\}/);
  assert.ok(modalBlockMatch, 'styles/client-shell.css 須定義 #mod-rpg-overlay.is-embedded #rpg-boss-hall-modal 規則');
  const block = modalBlockMatch[1];
  assert.ok(block.includes('position: absolute !important;'), '嵌入選王彈窗須採 position: absolute !important; 才不會因 #col-center 堆疊上下文被 #l1-shared-dock 蓋住');
  assert.equal(block.includes('position: fixed !important;'), false, '不可退回被底部雙龍座蓋住的 position: fixed !important;');
  assert.ok(block.includes('bottom: 38px !important;'), '嵌入選王彈窗須保留 bottom: 38px !important; 避開探出的雙龍頭與 F1-F3 頁籤');
});

test('v4.0 M2: 野外 16:9 等比縮放舞台、右上橫排 Buff、右下金磚物理鎖高與大額金幣精簡守門', () => {
  assert.equal(Dock.formatCompactGold(30366405775), '303.7億');
  assert.equal(Dock.formatCompactGold(932436), '932,436');
  assert.equal(Dock.formatCompactGold(12500000), '1,250萬');
  assert.equal(Dock.computeBattleStageZoom(1280, 568), 1.262);
  assert.equal(Dock.computeBattleStageZoom(1440, 768), 1.707);

  const merged = Dock.mergeIdleHotbarSlots(Dock.QUICK_PAGES[1], [
    { label: '傳送術', tip: '傳送術', action: 'manual:sk_teleport', icon: 'assets/icons/skills/瞬間移動.png' },
    { label: '大地屏障', tip: '大地屏障', action: 'manual:sk_earth_skin', icon: 'assets/icons/skills/大地屏障.png' },
  ]);
  assert.equal(merged.length, 8);
  assert.equal(merged.filter((s) => String(s.label).includes('傳送') || s.action === 'teleport').length, 1, '傳送術應原地取代瞬間移動，不可重複出現兩顆瞬移');
  assert.equal(merged[3].action, 'manual:sk_teleport', '第 4 格瞬移應被傳送術原地取代');
  assert.equal(merged[5].action, 'manual:sk_earth_skin', '其餘手動技應進第 6 格技能預留槽，不覆蓋藥水消耗品');
  assert.equal(merged[0].action, 'item:pot_best', '第 1 格應保留治癒藥水');

  const shellCss = readFileSync(join(ROOT, 'styles', 'client-shell.css'), 'utf8');
  assert.ok(shellCss.includes('width: 800px !important;') && shellCss.includes('height: 450px !important;'));
  assert.ok(shellCss.includes('zoom: var(--v4-battle-zoom, 1);'));
  assert.ok(shellCss.includes('grid-template-rows: 1fr 44px;'));
  assert.ok(shellCss.includes('grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);'));
  assert.ok(shellCss.includes('flex-flow: row-reverse wrap;'));
});
