import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRpgSceneBundleSource } from './_rpg-scene-source.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

const Dock = require(join(ROOT, 'ui', 'l1-dock.js'));
const WinMgr = require(join(ROOT, 'ui', 'l1-window-manager.js'));
const Combat = require(join(ROOT, 'rpg', 'rpg-combat.js'));
const Maps = require(join(ROOT, 'rpg', 'map-prototype.js'));
const Iso = require(join(ROOT, 'rpg', 'iso-math.js'));
const BossHall = require(join(ROOT, 'rpg', 'rpg-boss-hall.js'));

test('M2.5 組隊預設高度隨隊員數增加，最多維持原視窗高度', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 10].map(WinMgr.partyHeight), [196, 180, 240, 324, 408, 430]);
});

test('M2.6 本尊使用正式經驗表，沙盒保留獨立門檻', t => {
  const original = globalThis.getExpReq;
  t.after(() => {
    if (original === undefined) delete globalThis.getExpReq;
    else globalThis.getExpReq = original;
  });
  const sandbox = Combat.nextLevelExp(85, false);
  globalThis.getExpReq = lv => lv === 100 ? Infinity : 123456789;
  assert.equal(Combat.nextLevelExp(85, true), 123456789);
  assert.equal(Combat.nextLevelExp(100, true), Infinity);
  assert.equal(Combat.nextLevelExp(85, false), sandbox);
});

test('M2.5 城鎮 CSS 陰影清單與本機缺圖目錄一致', () => {
  const dir = join(ROOT, 'assets', 'npc');
  const missing = readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !existsSync(join(dir, entry.name, 'idle_s_0.png')))
    .map(entry => entry.name);
  const src = readFileSync(join(ROOT, 'js', '11-world-map.js'), 'utf8');
  const ids = src.match(/TOWN_CSS_SHADOWS = new Set\('([^']+)'/)[1].split(' ');
  assert.deepEqual(ids.sort(), missing.sort());
});

test('v4.0 HUD: 全寬自適應底座、5 段零變形雙龍橫樑與聊天室 7–9 行規格', () => {
  const tokens = readFileSync(join(ROOT, 'styles', 'tokens.css'), 'utf8');
  const shellCss = readFileSync(join(ROOT, 'styles', 'client-shell.css'), 'utf8');
  const dockJs = readFileSync(join(ROOT, 'ui', 'l1-dock.js'), 'utf8');

  assert.ok(tokens.includes('--v4-dock-h: 246px;'), '底座高度須放大至 246px');
  assert.ok(tokens.includes('--v4-dock-stage-clear: 242px;'), '舞台底部保留高度須對齊 242px');

  assert.equal(Dock.DRAGON_SEGMENTS.length, 5, '雙龍橫樑須拆分為 5 段（三顆龍頭定寬＋兩側平直金樑伸縮）');
  assert.equal(Dock.DRAGON_SEGMENTS[0].viewBox, '0 0 260 176');
  assert.equal(Dock.DRAGON_SEGMENTS[2].viewBox, '530 0 476 176');
  assert.equal(Dock.DRAGON_SEGMENTS[4].viewBox, '1276 0 260 176');

  assert.ok(shellCss.includes('width: 100%;') && shellCss.includes('height: 199px;'), '底座須為全寬且聊天室須拉高至 199px');
  assert.equal(shellCss.includes('width: 1320px;'), false, '不可保留鎖死寬度 1320px 造成大螢幕左右留白');
  assert.ok(shellCss.includes('grid-template-columns: 130px 1fr 238px 1fr 130px;'), '雙龍橫樑 5 段 Grid 必須鎖定龍頭固定寬度避免拉伸變形');
  assert.ok(dockJs.includes('l1-chat-pause-btn') && dockJs.includes('l1-chat-jump-bottom'), '聊天室須提供上捲暫停與回最新控制');
});

test('v4.0 Hotbar: 右下 F1–F3 回歸消耗品／技能動態解析與系統鈕切換至裝備', () => {
  const pRoyal = {
    cls: 'royal',
    inv: [
      { id: 'potion_heal', cnt: 24 },
      { id: 'potion_ult', cnt: 1200 },
      { id: 'potion_haste', cnt: 12 },
      { id: 'potion_brave', cnt: 8 },
    ],
    buffs: { haste: 120, brave: 0 },
  };
  const vPot = Dock.resolveQuickSlotView(Dock.QUICK_PAGES[1][0], pRoyal, 'potion_ult');
  assert.equal(vPot.resolvedItemId, 'potion_ult');
  assert.equal(vPot.label, '白色藥水');
  assert.equal(vPot.qty, 1200);
  assert.equal(vPot.qtyText, '1.2k');

  const vHaste = Dock.resolveQuickSlotView(Dock.QUICK_PAGES[1][1], pRoyal);
  assert.equal(vHaste.activeBuff, true, '作用中藥水狀態應亮起發光框');

  const vRoyalSpd = Dock.resolveQuickSlotView(Dock.QUICK_PAGES[1][2], pRoyal);
  assert.equal(vRoyalSpd.resolvedItemId, 'potion_brave');
  assert.equal(vRoyalSpd.label, '勇敢藥水');

  const vElfSpd = Dock.resolveQuickSlotView(Dock.QUICK_PAGES[1][2], { cls: 'elf', inv: [{ id: 'new_item_139', cnt: 5 }], buffs: {} });
  assert.equal(vElfSpd.resolvedItemId, 'new_item_139');
  assert.equal(vElfSpd.label, '精靈餅乾');

  const vMageSpd = Dock.resolveQuickSlotView(Dock.QUICK_PAGES[1][2], { cls: 'mage', inv: [{ id: 'new_item_140', cnt: 3 }], buffs: {} });
  assert.equal(vMageSpd.resolvedItemId, 'new_item_140');
  assert.equal(vMageSpd.label, '慎重藥水');
});

test('v4.0 RPG Parity: 高練度 Lv.85 本尊＋協力隊伍純平 A 輕鬆斬殺原版真身克特／巴風特', () => {
  for (const bossId of ['baphomet', 'kurt']) {
    const arena = Maps.createBossHallArena(bossId, 20261212);
    const engine = Combat.createCombatEngine({
      map: arena,
      iso: Iso,
      bossHall: BossHall,
      seed: 20261212,
      autoCombat: true,
      bossHallConfig: { bossId, difficulty: 'authentic', formalMode: false },
      playerStats: {
        name: '亞丁王者',
        cls: 'royal',
        lv: 85,
        mhp: 1986,
        mmp: 309,
        ac: -86,
        dr: 24,
        mr: 70,
        er: 28,
        resFire: 45,
        resWind: 45,
        resEarth: 30,
        hpRegen: 18,
        mpRegen: 8,
        meleeDmg: 58,
        meleeHit: 82,
        extraHit: 18,
        extraDmg: 16,
        meleeCrit: 22,
        meleeCritDmg: 65,
        wpnDmgS: 26,
        wpnDmgL: 26,
        wpnEnMult: 1.5,
        finalDmgMult: 1.15,
        attackIntervalSec: 0.34,
        potions: 120,
        potId: 'potion_ult',
        potName: '白色藥水',
        potHealAmount: 110,
        potCdSec: 0.45,
        autoPotPct: 75,
        unlimitedPracticePot: true,
        liveBuffFlags: { braveChance: 0.15, braveMult: 1.5 },
      },
    });
    engine.spawnMobs(1);
    engine.setCompanions([
      {
        uid: 'ally_0', kind: 'merc', name: '協力騎士', cls: '騎士', attackKind: 'melee',
        lv: 82, hp: 1650, mhp: 1650, ac: -74, dr: 18, mr: 55, er: 18,
        meleeHit: 72, meleeDmg: 48, extraHit: 12, extraDmg: 10, wpnDmgS: 22, wpnDmgL: 22,
        wpnEnMult: 1.3, atkSpd: 0.44, aggroWeight: 4,
      },
      {
        uid: 'ally_1', kind: 'merc', name: '協力妖精', cls: '妖精', attackKind: 'ranged',
        lv: 82, hp: 1280, mhp: 1280, ac: -62, dr: 12, mr: 65, er: 22,
        rangedHit: 76, rangedDmg: 44, extraHit: 14, extraDmg: 10, wpnDmgS: 18, wpnDmgL: 18,
        wpnEnMult: 1.3, multiShotChance: 0.25, atkRange: 5.5, atkSpd: 0.48, aggroWeight: 2,
      },
      {
        uid: 'ally_2', kind: 'merc', name: '協力法師', cls: '法師', attackKind: 'mage',
        lv: 82, hp: 1120, mhp: 1120, ac: -55, dr: 10, mr: 80,
        int: 36, itemSp: 16, magicDmg: 22, healPower: 180, canHeal: true,
        atkRange: 4.8, atkSpd: 0.72, aggroWeight: 2,
      },
    ]);

    const boss = engine.state.mobs.find((m) => m.role === 'boss');
    assert.ok(boss, `${bossId} 應成功生成於討伐殿堂`);
    engine.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

    let cleared = false;
    for (let t = 0; t < 600; t++) {
      engine.advance(100);
      const evs = engine.drainEvents();
      if (evs.some((e) => e.type === 'boss_hall_cleared')) {
        cleared = true;
        break;
      }
      assert.equal(engine.player.dead, false, `Lv.85 高練度本尊純平 A 打原版真身 ${bossId} 不應陣亡`);
    }
    assert.equal(cleared, true, `Lv.85 高練度本尊＋隊伍應於 60 秒內純平 A 擊殺原版真身 ${bossId}`);
  }
});

test('v4.0 Stage & Idle Dashboard: 全幅無黑邊延伸、村野常駐 Buff／隊伍 HUD、雙欄日誌與戰情儀表板', () => {
  const shellCss = readFileSync(join(ROOT, 'styles', 'client-shell.css'), 'utf8');
  const dockJs = readFileSync(join(ROOT, 'ui', 'l1-dock.js'), 'utf8');
  const sceneJs = readRpgSceneBundleSource();

  // 1. 全幅無黑邊舞台與村莊右側常駐狀態列
  assert.ok(shellCss.includes('#l1-stage-ambient') && shellCss.includes('.has-l1-ambient-field') && shellCss.includes('.has-l1-ambient-town'));
  assert.equal(shellCss.includes('html.l1-v4-client #col-center:has(#battle-view.hidden) #status-icon-bar'), false, '村莊內不得再隱藏右側 #status-icon-bar');
  assert.ok(shellCss.includes('#l1-buff-bar-win') && shellCss.includes('.is-dual-chat') && shellCss.includes('#l1-idle-dash'));
  assert.ok(dockJs.includes('syncStageAmbientBackdrop') && dockJs.includes('syncBuffBarVisibility') && dockJs.includes('syncChatLayoutMode'));
  assert.ok(sceneJs.includes('options.selectedBossId'), 'rpg-scene 應支援傳入 selectedBossId 鎖定指定 BOSS');

  // 2. extractBgUrl 純函式解析
  assert.equal(Dock.extractBgUrl('linear-gradient(rgba(0,0,0,0.2), rgba(0,0,0,0.4)), url("rpg/arenas/field_talking_outskirts_hd.jpg?v=l1field1")'), 'rpg/arenas/field_talking_outskirts_hd.jpg?v=l1field1');
  assert.equal(Dock.extractBgUrl("url('assets/area/說話之島港口.jpg')"), 'assets/area/說話之島港口.jpg');
  assert.equal(Dock.extractBgUrl('none'), '');

  // 3. buildPartyHudSnapshot 雙重 Math.floor 與陣營標籤
  const partySnap = Dock.buildPartyHudSnapshot(
    {
      allies: [
        { _slot: '1', _allyName: '血盟騎士', lv: 82.9, curHp: 1420.87, mhp: 1650.45, mp: 180.6, mmp: 240.9 },
        { _slot: '2', _allyName: '倒地法師', lv: 80, curHp: 0, mhp: 1100, _downed: true, _reviveCd: 95 },
      ],
    },
    [{ uid: 'p1', name: '杜賓狗', lv: 44.7, hp: 380.4, mhpEff: 450.9, mp: 42.3, mmp: 80.8 }],
    [{ uid: 's1', form: '肥肥王', lv: 36, hp: 700, mhp: 900 }],
    [{ uid: 'g1', name: '警衛', lv: 50, hp: 1200, mhp: 1200 }]
  );
  assert.equal(partySnap.total, 5);
  assert.equal(partySnap.items[0].tag, '盟');
  assert.equal(partySnap.items[0].lv, 82);
  assert.equal(partySnap.items[0].hp, 1420);
  assert.equal(partySnap.items[0].mhp, 1650);
  assert.equal(partySnap.items[1].downed, true);
  assert.equal(partySnap.items[1].reviveCd, 9);
  assert.equal(partySnap.items[2].tag, '寵');
  assert.equal(partySnap.items[2].mhp, 450);
  assert.equal(partySnap.items[3].tag, '召');
  assert.equal(partySnap.items[4].tag, '衛');

  // 4. formatIdleDashboardSnapshot 效率／戰利／5 王冷卻
  const dashSnap = Dock.formatIdleDashboardSnapshot({
    player: { lv: 84, exp: 500000, inv: [{ id: 'potion_ult', cnt: 15 }, { id: 'scroll_poly', cnt: 3 }] },
    expReq: 1500000,
    analytics15m: { totals: { expPerHrTotal: 2000000, netGoldPerHr: 125000, killsPerHr: 1800, totalSec: 300, combatSec: 280 } },
    analyticsSession: { totals: { kills: 620, goldDrop: 42000, goldSold: 85000, exp: 320000, drops: [{ name: '召喚控制戒指', cnt: 1, rare: true }, { name: '對武器施法的卷軸', cnt: 4 }] } },
    bagEval: { summary: { totalDisposeItems: 9 } },
    potId: 'potion_ult',
    potName: '白色藥水',
    potCount: 15,
    autoPotPct: 75,
    isRanged: true,
    arrowCount: 4500,
    bossList: [
      { id: 'blackelder', name: '黑長者', cdLeftSec: 0 },
      { id: 'kurt', name: '克特', cdLeftSec: 125 },
    ],
  });
  assert.equal(dashSnap.eff.expPerHourText, '2,000,000/時');
  assert.equal(dashSnap.eff.etaText, '30分');
  assert.equal(dashSnap.eff.killsPerMinText, '30.0/分');
  assert.equal(dashSnap.eff.bagUsed, 2);
  assert.equal(dashSnap.eff.bagDisposable, 9);
  assert.equal(dashSnap.eff.potWarn, true);
  assert.equal(dashSnap.eff.arrowText, '4,500 箭');
  assert.equal(dashSnap.loot.killsText, '620');
  assert.equal(dashSnap.loot.recentDrops[0].name, '召喚控制戒指');
  assert.equal(dashSnap.bosses[0].ready, true);
  assert.equal(dashSnap.bosses[1].statusText, '冷卻 2:05');
});

test('v4.0 HUD Refactor: 右側預設經典 32px 單排狀態列切換尺寸與左側常駐三向縮放原地收折組隊窗', () => {
  const shellCss = readFileSync(join(ROOT, 'styles', 'client-shell.css'), 'utf8');
  const winCss = readFileSync(join(ROOT, 'styles', 'windows.css'), 'utf8');
  const dockJs = readFileSync(join(ROOT, 'ui', 'l1-dock.js'), 'utf8');
  const winMgrJs = readFileSync(join(ROOT, 'ui', 'l1-window-manager.js'), 'utf8');

  assert.equal(Dock.HUD_POS_STORAGE_KEY, 'l1_v4_hud_pos_v1');
  assert.equal(typeof Dock.resetHudPositions, 'function');
  assert.equal(typeof Dock.restoreSquadSkill, 'function');
  assert.equal(typeof Dock.formatBuffCountdown, 'function');
  assert.deepEqual(Dock.BUFF_ICON_SIZES, { classic: 32, md: 36, lg: 42, xl: 48 });

  // 1. formatBuffCountdown 秒數格式
  assert.equal(Dock.formatBuffCountdown(0), '');
  assert.equal(Dock.formatBuffCountdown(-3), '');
  assert.equal(Dock.formatBuffCountdown(9), '9s');
  assert.equal(Dock.formatBuffCountdown(59), '59s');
  assert.equal(Dock.formatBuffCountdown(60), '1m');
  assert.equal(Dock.formatBuffCountdown(840), '14m');
  assert.equal(Dock.formatBuffCountdown(3600), '1h');
  assert.equal(Dock.formatBuffCountdown(7200), '2h');

  // 2. clampHudPosition 邊界夾限
  assert.deepEqual(Dock.clampHudPosition(-50, 10, 216, 180, 1920, 1080), { x: 6, y: 44 });
  assert.deepEqual(Dock.clampHudPosition(1900, 950, 216, 180, 1920, 1080), { x: 1698, y: 648 });
  assert.deepEqual(Dock.clampHudPosition(320.4, 240.6, 216, 180, 1920, 1080), { x: 320, y: 241 });

  // 3. 視窗三向縮放夾限、左側常駐 pinned/shaded 記憶與 Esc 不誤關常駐窗
  assert.equal(typeof WinMgr.clampWindowSize, 'function');
  assert.equal(typeof WinMgr.syncPinnedWindows, 'function');
  assert.deepEqual(WinMgr.clampWindowSize(120, 90, 236, 180, 900, 700), { width: 236, height: 180 });
  assert.deepEqual(WinMgr.clampWindowSize(1400, 1100, 236, 180, 900, 700), { width: 900, height: 700 });
  const shadedClamp = WinMgr.clampWindowRect({ x: 12, y: 48, width: 288, height: 26, shaded: true }, { width: 1920, height: 838 });
  assert.equal(shadedClamp.height, 26, '原地收折時高度應維持 26px 而不被夾高回 180px');

  const commDef = WinMgr.WINDOW_DEFS.find((d) => d.id === 'community');
  assert.ok(commDef, '必須存在 community 組隊視窗');
  assert.equal(commDef.defaultPinned, true);
  assert.equal(commDef.allowShade, true);
  assert.equal(commDef.width, 288);
  assert.equal(commDef.height, 430);
  assert.deepEqual(commDef.subTabs.map((s) => s.id), ['squad', 'recruit', 'skill', 'tactic', 'legion']);
  const journal = WinMgr.WINDOW_DEFS.find(d => d.id === 'journal');
  for (const subTab of ['clan', 'pvp']) {
    assert.ok(journal.subTabs.some(t => t.id === subTab));
    for (const id of ['social', 'community']) {
      assert.deepEqual(WinMgr.resolveWindowTarget(id, subTab), { winId: 'journal', subTab });
    }
  }
  assert.deepEqual(WinMgr.resolveWindowTarget('workbench', 'squad'), { winId: 'community', subTab: 'squad' });

  const memMap = new Map();
  const mem = {
    getItem: (k) => (memMap.has(k) ? memMap.get(k) : null),
    setItem: (k, v) => memMap.set(k, String(v)),
    removeItem: (k) => memMap.delete(k),
  };
  const st = WinMgr.createWindowStateStore(WinMgr.WINDOW_DEFS, mem);
  assert.equal(st.getState('community').open, false, '未進遊戲登入前 store 初始 open 應維持 false');
  assert.equal(st.getState('community').pinned, true, 'community 預設為常駐釘選狀態');

  st.open('community');
  st.open('bag');
  assert.equal(st.closeTopmostNonPinned(), 'bag', 'Esc 關閉應先關閉非固定視窗 bag');
  assert.equal(st.closeTopmostNonPinned(), null, '不可誤關常駐中的 community 組隊視窗');
  assert.equal(st.getState('community').open, true);

  st.setPos('community', 120, 88);
  st.setSize('community', 380, 440);
  st.setShaded('community', true);
  st.setPinned('community', false);

  const stReload = WinMgr.createWindowStateStore(WinMgr.WINDOW_DEFS, mem);
  assert.deepEqual(stReload.getState('community').pos, { x: 120, y: 88 });
  assert.deepEqual(stReload.getState('community').size, { w: 380, h: 440 });
  assert.equal(stReload.getState('community').shaded, true);
  assert.equal(stReload.getState('community').pinned, false);

  stReload.resetPositions();
  assert.equal(stReload.getState('community').pos, null);
  assert.equal(stReload.getState('community').size, null);
  assert.equal(stReload.getState('community').shaded, false);
  assert.equal(stReload.getState('community').pinned, true);

  // 4. 樣式與消除重複結構契約
  assert.ok(shellCss.includes('#l1-buff-bar-win') && shellCss.includes('--l1-buff-size: 32px;'), '右側狀態列預設應為經典 32px 原圖尺寸');
  assert.equal(shellCss.includes('max-width: 338px;'), false, '經典模式狀態列不可寫死 338px 迫使提早換行');
  assert.ok(shellCss.includes('flex-flow: column wrap-reverse;'), '經典縱向狀態列應由右上往下延伸並向左換欄');
  assert.ok(shellCss.includes('flex-flow: row-reverse wrap;'), '切換為橫向排列時須支援由右至左換列');
  assert.ok(dockJs.includes('vertical: true') && dockJs.includes('orientExplicit'), '增益狀態列預設應為縱向並保留明確切換旗標');
  assert.ok(shellCss.includes('#l1-stage-ambient[data-ambient-mode="town"]') && shellCss.includes('l1_slate_tile_hd.png'), '城鎮舞台留白底紋須使用原廠深色板岩紋理');
  assert.ok(winCss.includes('right: 52px;'), '縮小視窗收納列須避開右上縱向增益列');
  assert.ok(shellCss.includes('.l1-buff-cd') && shellCss.includes('.l1-buff-ctx-size-btn'), '須提供切換尺寸與倒數角標樣式（經典原寸隱藏文字）');
  assert.equal(shellCss.includes('#l1-buff-bar-head'), false, '不應保留突出狀態列握把方塊');
  assert.equal(shellCss.includes('#l1-stage-party-hud'), false, '不應保留舊的重複固定組隊窗');
  assert.equal(dockJs.includes('attachPartyHudToStage'), false, 'l1-dock 不應再掛載重複左浮組隊窗');

  assert.ok(winCss.includes('.l1-win-resize-e') && winCss.includes('.l1-win-resize-s') && winCss.includes('.l1-win-resize'), '所有浮動視窗須提供三向縮放手把');
  assert.ok(winCss.includes('#l1-win-community.is-shaded'), '左側常駐組隊視窗須支援原地收折細標題列');
  assert.ok(winCss.includes('#squad-panel > .panel-header') && winCss.includes('#squad-body > div:first-child'), '須隱藏重複「隊伍與夥伴」內標題與重複按鈕列');
  assert.ok(winCss.includes('.compact-dual-vitals') && winCss.includes('15px !important'), '#squad-panel 血魔條須強制垂直堆疊與 15px 高度避免字體溢出');
  assert.ok(winCss.includes('l1_hp_bar_hd.png') && winCss.includes('l1_mp_bar_hd.png'), '#squad-panel 血魔條須改用天堂原廠貼圖');
  assert.ok(winMgrJs.includes('l1-squad-empty-hint') && winMgrJs.includes('renderTacticBody') && winMgrJs.includes('resetHudPositions'));
});

test('v4.0 Town Cover: 原畫不超限放大且動態避讓浮動視窗，所有 NPC 留在可視區', () => {
  assert.equal(typeof Dock.computeTownCoverLayout, 'function');
  assert.equal(typeof Dock.chooseTownLayoutAvoiding, 'function');

  // 1. 1920×838（1080p 全螢幕舞台）說話之島：鎖定原生 1600px 不超限放大，維持 16:9 清晰居中
  const talkingBounds = { xMin: 16, xMax: 90, yTop: 33, yBot: 91.5 };
  const fhd = Dock.computeTownCoverLayout({ stageW: 1920, stageH: 838, bounds: talkingBounds });
  assert.equal(fhd.bandX, true);
  assert.equal(fhd.bandY, false);
  assert.equal(fhd.mapW, 1600);
  assert.equal(fhd.mapH, 900);
  assert.ok(Math.abs(fhd.mapW / fhd.mapH - 16 / 9) < 0.01);

  // 2. 1920×735（常見桌機視窗）說話之島與古魯丁：皆上限鎖在 1600×900 不糊化
  const ultraTalking = Dock.computeTownCoverLayout({ stageW: 1920, stageH: 735, bounds: talkingBounds });
  assert.equal(ultraTalking.bandX, true);
  assert.equal(ultraTalking.bandY, false);
  assert.ok(ultraTalking.mapW <= 1600);

  const gludinBounds = { xMin: 27, xMax: 72, yTop: 42, yBot: 82.5 };
  const ultraGludin = Dock.computeTownCoverLayout({ stageW: 1920, stageH: 735, bounds: gludinBounds });
  assert.equal(ultraGludin.bandX, true);
  assert.equal(ultraGludin.bandY, false);
  assert.equal(ultraGludin.mapW, 1600);

  // 3. 1150×808 說話之島：左右極值 NPC 與上下極值 NPC 皆留在可視區內，且保持 16:9 不變形
  const sqTalking = Dock.computeTownCoverLayout({ stageW: 1150, stageH: 808, bounds: talkingBounds });
  assert.equal(sqTalking.bandX, false);
  assert.equal(sqTalking.bandY, false);
  assert.ok(Math.abs(sqTalking.mapW / sqTalking.mapH - 16 / 9) < 0.01);
  assert.ok(sqTalking.x + (talkingBounds.xMin / 100) * sqTalking.mapW - 44 >= -1, '最左 NPC 不得被左緣裁切');
  assert.ok(sqTalking.x + (talkingBounds.xMax / 100) * sqTalking.mapW + 44 <= 1150 + 1, '最右 NPC 不得被右緣裁切');
  assert.ok(sqTalking.y + (talkingBounds.yTop / 100) * sqTalking.mapH - 80 >= Math.min(0, sqTalking.y), '最上 NPC 名牌不得超過安全區');
  assert.ok(sqTalking.y + (talkingBounds.yBot / 100) * sqTalking.mapH <= 808, '最下 NPC 腳底不得落出視窗');
});

test('v4.0 Town Avoid: chooseTownLayoutAvoiding 實測說話之島真實 NPC 點位避讓左側隊伍窗與右上增益列', () => {
  const talkingBounds = { xMin: 16, xMax: 90, yTop: 33, yBot: 91.5 };
  const themeSrc = readFileSync(join(ROOT, 'data', 'db-town-scenes.js'), 'utf8');
  const talkingBlock = themeSrc.match(/town_talking:\s*\{([\s\S]*?)\n\s*\}/);
  assert.ok(talkingBlock, '須能從 data/db-town-scenes.js 解析 town_talking NPC 座標');
  const talkingPoints = [];
  const ptRe = /:\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/g;
  let pm;
  while ((pm = ptRe.exec(talkingBlock[1])) !== null) {
    talkingPoints.push({ lx: parseFloat(pm[1]), ty: parseFloat(pm[2]) });
  }
  assert.ok(talkingPoints.length >= 10);

  for (const [sw, sh] of [[1920, 735], [1150, 808]]) {
    const obstacles = [
      { left: 6, top: 42, right: 306, bottom: 484 },
      { left: sw - 82, top: 4, right: sw - 4, bottom: 320 },
      { left: sw / 2 - 220, top: 0, right: sw / 2 + 220, bottom: 48 },
    ];
    const avoided = Dock.chooseTownLayoutAvoiding({
      stageW: sw,
      stageH: sh,
      nativeW: 1600,
      bounds: talkingBounds,
      points: talkingPoints,
      obstacles,
    });
    assert.equal(avoided.violations, 0, `${sw}×${sh} 說話之島避讓後不應有 NPC 遮擋或裁切（violations=${avoided.violations}）`);
    assert.ok(avoided.mapW <= 1600, `${sw}×${sh} 寬度不得超過 1600px`);
  }
});
