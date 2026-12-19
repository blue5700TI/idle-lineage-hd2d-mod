import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

const WinMgr = require(join(ROOT, 'ui', 'l1-window-manager.js'));

const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const IPAD_DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const ANDROID_TABLET_UA = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

function createMemStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function overlap(a, b) {
  const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return ox > 0 && oy > 0 ? ox * oy : 0;
}

// 與 afk-mobile.js detectMobile() 同一條判準的「手機」：殼只能在它判為非手機時啟用，否則兩套版面同時套上
function afkMobileDetect({ width, coarsePointer, userAgent }) {
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent || '');
  if (width >= 1024 && !isMobileUa) return false;
  return !!coarsePointer || isMobileUa || width <= 820;
}

test('v4.0 M2 收尾: 桌機客戶端判準與 afk-mobile 互斥（平板直拿／手機橫拿不再兩套版面混搭）', () => {
  const cases = [
    { name: '桌機 1280×800', env: { width: 1280, coarsePointer: false, userAgent: DESKTOP_UA }, want: true },
    { name: '桌機 4K 縮放後 2560', env: { width: 2560, coarsePointer: false, userAgent: DESKTOP_UA }, want: true },
    { name: '桌機窄視窗 900', env: { width: 900, coarsePointer: false, userAgent: DESKTOP_UA }, want: true },
    { name: '桌機窄視窗 800（afk-mobile 判手機）', env: { width: 800, coarsePointer: false, userAgent: DESKTOP_UA }, want: false },
    { name: '手機直式 390', env: { width: 390, coarsePointer: true, userAgent: IPHONE_UA }, want: false },
    { name: '手機橫拿 844', env: { width: 844, coarsePointer: true, userAgent: IPHONE_UA }, want: false },
    { name: 'iPad 直拿 820（桌面 UA）', env: { width: 820, coarsePointer: true, userAgent: IPAD_DESKTOP_UA }, want: false },
    { name: 'iPad 直拿 834（桌面 UA）', env: { width: 834, coarsePointer: true, userAgent: IPAD_DESKTOP_UA }, want: false },
    { name: 'iPad 橫拿 1180（桌面 UA）', env: { width: 1180, coarsePointer: true, userAgent: IPAD_DESKTOP_UA }, want: true },
    { name: 'Android 平板橫拿 1280', env: { width: 1280, coarsePointer: true, userAgent: ANDROID_TABLET_UA }, want: false },
  ];
  for (const c of cases) {
    assert.equal(WinMgr.shouldUseDesktopClient(c.env), c.want, c.name);
    if (c.want) {
      assert.equal(afkMobileDetect(c.env), false, c.name + '：殼啟用時 afk-mobile 不可同時判為手機');
    }
  }
});

test('v4.0 M2 收尾: 「全螢幕客戶端版面」可在外掛開關關掉（逃生門）', () => {
  // 關掉 → 任何裝置都走原本版面
  assert.equal(WinMgr.shouldUseDesktopClient({ width: 1920, coarsePointer: false, userAgent: DESKTOP_UA, shellOff: true }), false);
  assert.equal(WinMgr.shouldUseDesktopClient({ width: 1920, coarsePointer: false, userAgent: DESKTOP_UA, shellOff: false }), true);

  // 必須列在 afk-toggles 內建目錄：殼沒有自己的 afk-*.js 會 register，不在表上面板就找不到、開不回來
  const tog = readFileSync(join(ROOT, 'afk-toggles.js'), 'utf8');
  assert.ok(/\{\s*id:\s*'v4shell',[^}]*group:\s*'遊戲介面'/.test(tog), 'afk-toggles 內建目錄要有 v4shell');
  assert.ok(!/\{\s*id:\s*'v4shell',[^}]*def:\s*false/.test(tog), 'v4shell 預設開啟');

  const wm = readFileSync(join(ROOT, 'ui', 'l1-window-manager.js'), 'utf8');
  assert.ok(/AFK_TOGGLES\.enabled\('v4shell'\)/.test(wm), '殼要問 afk-toggles 的 v4shell');
});

test('v4.0 M2 收尾: 開窗避讓——裝備與背包同開不再整個疊在一起', () => {
  const defs = Object.fromEntries(WinMgr.WINDOW_DEFS.map((d) => [d.id, d]));
  for (const vp of [{ width: 1280, height: 614 }, { width: 2560, height: 1254 }]) {
    const equip = WinMgr.computeDefaultRect(defs.equip, vp);
    const bag = WinMgr.placeBesideOpenWindows(defs.bag, vp, [equip]);
    assert.equal(overlap(equip, bag), 0, `${vp.width}px：背包應貼在裝備旁邊`);

    // 反過來先開背包再開裝備也一樣
    const bagFirst = WinMgr.computeDefaultRect(defs.bag, vp);
    const equipNext = WinMgr.placeBesideOpenWindows(defs.equip, vp, [bagFirst]);
    assert.equal(overlap(bagFirst, equipNext), 0, `${vp.width}px：裝備應貼在背包旁邊`);
    assert.ok(equipNext.x >= 6 && equipNext.x + equipNext.width <= vp.width - 6, '避讓後仍在舞台內');
  }

  // 沒有已開視窗時維持原本的預設擺位
  const vp = { width: 1280, height: 614 };
  assert.deepEqual(WinMgr.placeBesideOpenWindows(defs.bag, vp, []), WinMgr.computeDefaultRect(defs.bag, vp));
  // 狀態（靠左）與裝備（靠右）本來就不重疊 → 不搬
  const stats = WinMgr.computeDefaultRect(defs.stats, vp);
  assert.deepEqual(WinMgr.placeBesideOpenWindows(defs.equip, vp, [stats]), WinMgr.computeDefaultRect(defs.equip, vp));
});

test('v4.0 M2 收尾: 避讓位置只活到關窗為止，不寫入位置記憶', () => {
  const mem = createMemStorage();
  const st = WinMgr.createWindowStateStore(WinMgr.WINDOW_DEFS, mem);
  st.open('bag');
  st.getState('bag').autoPos = { x: 300, y: 50 };
  st.close('bag');
  assert.equal(st.getState('bag').autoPos, null, '關窗清掉避讓位置');

  st.open('bag');
  st.getState('bag').autoPos = { x: 300, y: 50 };
  st.closeAll();
  assert.equal(st.getState('bag').autoPos, null, '全部關閉也清掉');

  st.open('bag');
  st.getState('bag').autoPos = { x: 300, y: 50 };
  st.resetPositions();
  assert.equal(st.getState('bag').autoPos, null, '重設版面清掉');
  assert.equal(mem.getItem('l1_v4_win_pos_v1'), '{}', '避讓位置不進位置記憶');
});

test('v4.0 M2 收尾: 立即存檔先確認角色已載入；村莊條列式不蓋住桌機 HD 城鎮', () => {
  // 🚨 CLAUDE.md 紅線：未載入角色時呼叫 saveGame() 會把存檔位蓋成空角色
  for (const f of ['ui/l1-dock.js', 'ui/l1-window-manager.js']) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    const m = src.match(/action === 'saveNow'[\s\S]{0,400}?window\.saveGame\(\)/);
    assert.ok(m, f + ' 應有 saveNow 處理');
    assert.ok(/\.cls\s*&&/.test(m[0]), f + ' 的 saveNow 必須先確認 player.cls 才存檔');
  }

  const npc = readFileSync(join(ROOT, 'core/world-systems.js'), 'utf8');
  assert.ok(npc.includes("'html:not(.l1-v4-client) body.afk-npclist #town-npc-map{display:none!important;}'"), '只在非桌機客戶端藏地圖');
  assert.ok(npc.includes("'html.l1-v4-client #afk-npclist{display:none;}'"), '桌機客戶端藏列表');
  assert.ok(/function isDesktopClient\(\)\s*\{\s*return document\.documentElement\.classList\.contains\('l1-v4-client'\);/.test(npc), '以 html.l1-v4-client 判桌機客戶端');
  assert.ok(/function freezeMapAnim\(\)\s*\{\s*if \(isDesktopClient\(\)\) return;/.test(npc), '桌機客戶端不凍結看得見的 NPC 動畫');
  assert.ok(/function thawMapAnim\(\)/.test(npc) && /isDesktopClient\(\)\) thawMapAnim\(\); else freezeMapAnim\(\);/.test(npc), '版面切回桌機客戶端時放回 NPC 動畫');
});
