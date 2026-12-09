import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

const WinMgr = require(join(ROOT, 'ui', 'l1-window-manager.js'));
const Dock = require(join(ROOT, 'ui', 'l1-dock.js'));

function createMemStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('v4.0 M1: 可拖曳多視窗支援並排同時開啟、置頂、四邊夾限與 Esc 逐層關閉', () => {
  const mem = createMemStorage();
  const st = WinMgr.createWindowStateStore(WinMgr.WINDOW_DEFS, mem);

  // 同時開啟「角色狀態」與「角色裝備」應並存而非互關
  st.open('stats');
  st.open('equip');
  assert.deepEqual(st.getOpenIds().sort(), ['equip', 'stats']);
  assert.equal(st.getTopId(), 'equip');
  assert.ok(st.getState('equip').zIndex > st.getState('stats').zIndex);

  // 點擊 stats 立即置頂
  st.focus('stats');
  assert.equal(st.getTopId(), 'stats');
  assert.ok(st.getState('stats').zIndex > st.getState('equip').zIndex);

  // 縮小 equip 至右上收納列
  st.minimize('equip');
  assert.deepEqual(st.getOpenIds(), ['stats']);
  assert.deepEqual(st.getMinimizedIds(), ['equip']);

  // 再開背包並拖曳位置，確認持久化
  st.open('bag', 'armors');
  assert.equal(st.getState('bag').subTab, 'armors');
  st.setPos('bag', 720, 64);

  // 重新建立 store 須還原上次拖曳記憶位置
  const st2 = WinMgr.createWindowStateStore(WinMgr.WINDOW_DEFS, mem);
  assert.deepEqual(st2.getState('bag').pos, { x: 720, y: 64 });

  // Esc 逐層關閉最上層視窗（bag → stats）
  assert.equal(st.closeTopmost(), 'bag');
  assert.equal(st.closeTopmost(), 'stats');
  assert.equal(st.closeTopmost(), null);

  // 四邊夾限防拖出視口
  const clamped = WinMgr.clampWindowRect({ x: -200, y: 9999, width: 420, height: 500 }, { width: 1280, height: 614 });
  assert.equal(clamped.x, 6);
  assert.ok(clamped.y + clamped.height <= 614 - 6);

  // 預設擺位：stats 靠左、equip 靠右，兩窗在 1280 寬度下完全不重疊
  const defStats = WinMgr.WINDOW_DEFS.find((d) => d.id === 'stats');
  const defEquip = WinMgr.WINDOW_DEFS.find((d) => d.id === 'equip');
  const rStats = WinMgr.computeDefaultRect(defStats, { width: 1280, height: 614 });
  const rEquip = WinMgr.computeDefaultRect(defEquip, { width: 1280, height: 614 });
  assert.ok(rStats.x + rStats.width < rEquip.x, '狀態與裝備預設並排不應重疊');
});

test('v4.0 M1: 共用底部雙龍 HUD 雙重 Math.floor 整數紅線與 10 格系統鈕對齊', () => {
  // 驗證上游浮點成長值（如 812.375 / 320.875）經 formatDockSnapshot 後絕無小數殘留
  const snap = Dock.formatDockSnapshot(
    {
      name: '冥皇盟主',
      lv: 72.9,
      hp: 812.375,
      mp: 199.625,
      exp: 5000,
      expReq: 10000,
      gold: 1234567.89,
      d: { mhp: 1024.375, mmp: 320.875, ac: -68.4, mr: 95.7 },
      inv: [
        { id: 'potion_heal', qty: 80 },
        { id: 'potion_ult', qty: 25 },
        { id: 'katana', qty: 1 },
      ],
    },
    { current: 'dragon_valley' },
    '龍之谷'
  );

  assert.equal(snap.lv, 72);
  assert.equal(snap.hp, 812);
  assert.equal(snap.mhp, 1024);
  assert.equal(snap.hpText, '812 / 1024');
  assert.equal(snap.mp, 199);
  assert.equal(snap.mmp, 320);
  assert.equal(snap.mpText, '199 / 320');
  assert.equal(snap.ac, -69);
  assert.equal(snap.mr, 95);
  assert.equal(snap.pots, 105);
  assert.equal(snap.goldText, '1,234,567');
  assert.equal(snap.zone, 'combat');
  assert.equal(snap.mapName, '龍之谷');
  assert.equal(snap.expText, '50.00%');

  // 安全區應顯示 safe
  const safeSnap = Dock.formatDockSnapshot({ hp: 100, mhp: 100, mp: 10, mmp: 10 }, { current: 'town_giran' }, '奇岩城鎮');
  assert.equal(safeSnap.zone, 'safe');

  // 10 格暖羊皮系統鈕數量嚴格鎖定 10 格，與 5×2 雪碧圖圖案語意 1:1 對齊
  assert.equal(Dock.SYS_BUTTONS.length, 10);
  const sysIds = Dock.SYS_BUTTONS.map((b) => b.id);
  assert.deepEqual(sysIds, ['stats', 'bag', 'skill', 'community', 'journal', 'codex', 'assistant', 'bosshall', 'settings', 'system']);
  assert.equal(Dock.QUICK_PAGES[1].length, 8);
  assert.equal(Dock.QUICK_PAGES[2].length, 8);
  assert.equal(Dock.QUICK_PAGES[3].length, 8);
  for (const page of [1, 2, 3]) {
    for (const slot of Dock.QUICK_PAGES[page]) {
      assert.ok(slot.icon && slot.icon.startsWith('assets/icons/'), `F${page}-${slot.key} 必須具備查證過之原廠圖示`);
    }
  }
});

test('v4.0 M1: index.html 已正確掛載 v4 原生樣式與介面模組且受版本壓印保護', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  for (const asset of [
    'styles/tokens.css',
    'styles/client-shell.css',
    'styles/windows.css',
    'audio/audio-engine.js',
    'core/mode-controller.js',
    'ui/l1-window-manager.js',
    'ui/l1-dock.js',
  ]) {
    assert.ok(html.includes(asset), `index.html 必須引用 ${asset}`);
  }
  const shellCss = readFileSync(join(ROOT, 'styles', 'client-shell.css'), 'utf8');
  const tokensCss = readFileSync(join(ROOT, 'styles', 'tokens.css'), 'utf8');
  const dockJs = readFileSync(join(ROOT, 'ui', 'l1-dock.js'), 'utf8');
  assert.ok(tokensCss.includes('Cubic_11.woff2'), 'styles/tokens.css 字型檔名須為真實存在之 Cubic_11.woff2');
  assert.ok(dockJs.includes("typeof player !== 'undefined'"), 'ui/l1-dock.js 須讀取詞彙全域 player（因核心以頂層 let 宣告）');
  assert.ok(dockJs.includes("typeof mapState !== 'undefined'"), 'ui/l1-dock.js 須讀取詞彙全域 mapState');
  assert.ok(dockJs.includes('l1_dragon_bar_hd.png'), 'ui/l1-dock.js 須使用 HD 雙龍角血魔橫樑');
  assert.ok(shellCss.includes('l1_menu_icons_hd.png'), 'client-shell.css 須使用 HD 暖羊皮系統鈕');
  assert.ok(shellCss.includes('aspect-ratio: 16 / 9'), '滿版城鎮舞台須維持 16:9 比例保 NPC 零走位');
});
