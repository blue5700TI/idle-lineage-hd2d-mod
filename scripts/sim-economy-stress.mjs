#!/usr/bin/env node
/**
 * scripts/sim-economy-stress.mjs
 * 《放置天堂（HD-2D 斜角 RPG 雙模式版）》全遊戲經濟壓力測試引擎
 *
 * 直接動態讀取遊戲真實資料庫（DB / MOB_DROPS / SHOP_LISTS / CRAFT_RECIPES /
 * MOD_BOSS_HALL / MOD_RPG_TOI / MOD_SIMULATOR 與 .testdata/ 真實存檔），
 * 以固定種子 Mulberry32 PRNG 執行可重現的四大經濟模組建模與蒙地卡羅壓測：
 *   模組 A｜全階段放置掛機時薪與消耗曲線 + .testdata/ 7 份真實存檔體檢
 *   模組 B｜2D 討伐殿堂（10 王急襲、印記兌換、3 連戰）與傲慢之塔 ROI 壓測
 *   模組 C｜核心金幣黑洞（強化／祝福跳階／飾品／屬性賦予／黑市）10,000 次蒙地卡羅壓測
 *   模組 D｜套利、價格倒掛掃描與 30 天／365 天長掛數值及存檔邊界健檢
 *
 * 用法：
 *   node scripts/sim-economy-stress.mjs
 *   node scripts/sim-economy-stress.mjs --json
 *   node scripts/sim-economy-stress.mjs --trials 10000 --seed 20260503
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

// ── 命令列參數 ────────────────────────────────────────────────────────────────
function getArg(name, fallback) {
  const idx = process.argv.indexOf('--' + name);
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('--')) {
    return process.argv[idx + 1];
  }
  return fallback;
}
const JSON_OUT = process.argv.includes('--json');
const TRIALS = Math.max(1000, parseInt(getArg('trials', '10000'), 10) || 10000);
const SEED = parseInt(getArg('seed', '20260503'), 10) || 20260503;

// ── 固定種子 PRNG（Mulberry32）────────────────────────────────────────────────
function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return function nextFloat() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── 載入遊戲真實資料（零硬編碼，不修改任何遊戲檔案）───────────────────────────
function loadGameEnvironment() {
  const noop = () => {};
  const ctx = {
    console: { log: noop, warn: noop, error: noop, info: noop },
    window: {},
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: noop,
      createElement: () => ({
        style: {},
        classList: { add: noop, remove: noop, toggle: noop },
        appendChild: noop,
        setAttribute: noop
      })
    },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    navigator: { userAgent: 'node-sim' },
    location: { href: 'http://127.0.0.1:8766/' },
    setInterval: () => 0,
    setTimeout: () => 0,
    clearInterval: noop,
    clearTimeout: noop,
    Math, Date, Object, Array, Set, Map, JSON, Number, String, Boolean,
    RegExp, Error, Promise, parseInt, parseFloat, isFinite, isNaN,
    encodeURIComponent, decodeURIComponent
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);

  const src00 = fs.readFileSync(path.join(ROOT, 'js/00-data.js'), 'utf8');
  const src01 = fs.readFileSync(path.join(ROOT, 'js/01-drops-config.js'), 'utf8');
  const src11 = fs.readFileSync(path.join(ROOT, 'js/11-world-map.js'), 'utf8');
  const src13 = fs.readFileSync(path.join(ROOT, 'js/13-shop-save.js'), 'utf8');
  const src14 = fs.readFileSync(path.join(ROOT, 'js/14-craft-pandora.js'), 'utf8');

  vm.runInContext(src00 + '\n;globalThis.__DB = DB;', ctx, { filename: 'js/00-data.js' });
  vm.runInContext(
    src01 +
      '\n;globalThis.__CFG = {' +
      'MOB_DROPS,' +
      'DARK_WEAPON_DROPS: typeof DARK_WEAPON_DROPS!=="undefined"?DARK_WEAPON_DROPS:{},' +
      'DARK_CRYSTAL_DROPS: typeof DARK_CRYSTAL_DROPS!=="undefined"?DARK_CRYSTAL_DROPS:{},' +
      'DRAGON_DROPS: typeof DRAGON_DROPS!=="undefined"?DRAGON_DROPS:{},' +
      'WARRIOR_DROPS: typeof WARRIOR_DROPS!=="undefined"?WARRIOR_DROPS:{},' +
      'MEM_DROPS: typeof MEM_DROPS!=="undefined"?MEM_DROPS:{},' +
      'enhanceOutcomeFromRoll, blessEnhanceGainFromRoll, ENHANCE_CAP,' +
      'getExpReq: typeof getExpReq!=="undefined"?getExpReq:null' +
      '};',
    ctx,
    { filename: 'js/01-drops-config.js' }
  );

  const mCat = src11.match(/const MAP_CATEGORIES = \{[\s\S]*?\n\};/);
  if (mCat) vm.runInContext(mCat[0] + '\n;globalThis.__MAP_CATEGORIES = MAP_CATEGORIES;', ctx);

  const shopMatch = src13.match(/const SHOP_LISTS = \{[\s\S]*?\n\};/);
  if (shopMatch) vm.runInContext(shopMatch[0] + '\n;globalThis.__SHOP_LISTS = SHOP_LISTS;', ctx);

  const craftStart = src14.indexOf('const CRAFT_RECIPES = {');
  const craftEnd = src14.indexOf('\n// 2.', craftStart);
  if (craftStart >= 0 && craftEnd > craftStart) {
    vm.runInContext(src14.slice(craftStart, craftEnd) + '\n;globalThis.__CRAFT_RECIPES = CRAFT_RECIPES;', ctx);
  }

  // 依照 js/14-craft-pandora.js initGachaWeights (line 1254) 正規化真實 gachaWeight
  const DB = ctx.__DB;
  const SHOP_LISTS = ctx.__SHOP_LISTS || {};
  const shopSet = new Set();
  for (const k in SHOP_LISTS) {
    for (const id of SHOP_LISTS[k] || []) shopSet.add(id);
  }
  for (const id in DB.items) {
    const item = DB.items[id];
    if (!item) continue;
    if (item.gachaWeight === undefined) {
      if (shopSet.has(id)) {
        if (!item.p || item.p <= 1 || (item.n && (item.n.includes('鑰匙') || item.n.includes('地圖')))) {
          item.gachaWeight = 0;
        } else if (item.p > 100000) item.gachaWeight = 1;
        else if (item.p > 30000) item.gachaWeight = 10;
        else if (item.p > 10000) item.gachaWeight = 20;
        else if (item.p > 1000) item.gachaWeight = 50;
        else item.gachaWeight = 100;
      } else {
        item.gachaWeight = 0;
      }
    }
    if (item.relic) item.gachaWeight = 0;
  }

  const bossHall = require(path.join(ROOT, 'rpg/rpg-boss-hall.js'));
  const toi = require(path.join(ROOT, 'rpg/rpg-toi.js'));
  const simulator = require(path.join(ROOT, 'mod/mod-simulator.js'));

  const mapNameMap = {};
  const MC = ctx.__MAP_CATEGORIES || {};
  for (const c in MC) {
    for (const x of MC[c]) mapNameMap[x.v] = x.t;
  }
  mapNameMap.oblivion_island = '遺忘之島';
  mapNameMap.dark_elf_sanctuary = '黑暗妖精聖地';
  mapNameMap.cursed_dark_elf_sanctuary = '受詛咒的黑暗妖精聖地';
  mapNameMap.collapsed_elder_council_hall = '崩壞的長老會議廳';

  return {
    DB,
    CFG: ctx.__CFG,
    SHOP_LISTS,
    shopSet,
    CRAFT_RECIPES: ctx.__CRAFT_RECIPES || {},
    mapNameMap,
    bossHall,
    toi,
    simulator
  };
}

// ── 共用經濟基礎公式（對齊遊戲核心單一來源）────────────────────────────────────

// 對齊 js/10-ui-tabs.js:1830 getSellPrice
function baseSellPrice(DB, id) {
  const d = DB.items[id];
  if (!d) return 0;
  return Math.floor((d.p || 0) * 0.3);
}

function itemInstanceSellPrice(DB, inst) {
  if (!inst || !inst.id) return 0;
  const d = DB.items[inst.id];
  if (!d) return 0;
  let price = Math.floor((d.p || 0) * 0.3);
  let mult = 1;
  if (inst.bless === true) mult *= 10;
  if (inst.anc) mult *= 10;
  price *= mult;
  if (inst.attr) price = Math.min(Math.floor(price * (mult > 1 ? 1.5 : 10)), price + 1000000);
  return price;
}

// 裝備掉落期望賣價（含祝福機率：一般怪 1% / 頭目 10%，席琳一般 ×3/×5，席琳頭目 20%/30%）
function expectedDropSellValue(DB, id, isBoss, worldMode = 'normal') {
  const d = DB.items[id];
  if (!d) return 0;
  if (d.noSell) return 0;
  const base = Math.floor((d.p || 0) * 0.3);
  if (base <= 0) return 0;
  const canBless = !d.relic && !d.isArrow && (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc');
  if (!canBless) return base;
  let blessRate = isBoss ? 0.10 : 0.01;
  if (worldMode === 'sherine') blessRate = isBoss ? 0.20 : 0.03;
  else if (worldMode === 'sherineMad') blessRate = isBoss ? 0.30 : 0.05;
  return base * ((1 - blessRate) * 1 + blessRate * 10);
}

// 對齊 js/05-kill-progression.js:310 monsterGoldRange + 70%/100% 掉金率
function expectedMobGold(mob, worldMode = 'normal', partyMult = 1, dollGoldBonusPct = 0) {
  if (!mob || mob.noGold) return 0;
  const lv = Math.max(1, Number(mob.lv) || 1);
  const mean = 20 + 3 * lv + 0.06 * lv * lv;
  const diffMult = (mob.hard && !mob.boss) ? 1.25 : 1;
  const cfgMin = Number(mob.goldMin);
  const cfgMax = Number(mob.goldMax);
  const bossConfigured = !!(mob.boss && Number.isFinite(cfgMin) && Number.isFinite(cfgMax) && cfgMin > 0 && cfgMax >= cfgMin);

  let worldMult = 1;
  if (worldMode === 'sherine') worldMult = 5;
  else if (worldMode === 'sherineMad') worldMult = 10;

  let avgRaw;
  if (bossConfigured) {
    avgRaw = ((cfgMin + cfgMax) / 2) * worldMult;
  } else {
    const gMin = Math.round(mean * 0.65 * diffMult * worldMult);
    const gMax = Math.round(mean * 1.35 * diffMult * worldMult);
    avgRaw = (gMin + gMax) / 2;
  }
  const dropRate = mob.boss ? 1.0 : 0.7;
  return avgRaw * dropRate * (1 + dollGoldBonusPct / 100) * partyMult;
}

// 彙總單隻怪全部掉落表的期望賣店變現值（對齊 js/05-kill-progression.js:489-550）
function getCombinedMobDrops(CFG, mobName) {
  const tables = [
    CFG.MOB_DROPS,
    CFG.DARK_WEAPON_DROPS,
    CFG.DARK_CRYSTAL_DROPS,
    CFG.DRAGON_DROPS,
    CFG.WARRIOR_DROPS,
    CFG.MEM_DROPS
  ];
  const merged = [];
  for (const tbl of tables) {
    const rows = tbl && tbl[mobName];
    if (Array.isArray(rows)) {
      for (const e of rows) merged.push(e);
    }
  }
  return merged;
}

function expectedMobDropGold(DB, CFG, mob, worldMode = 'normal', partyMult = 1) {
  if (!mob) return { totalSellEv: 0, scrollWpnEv: 0, scrollArmEv: 0, scrollAccEv: 0, panaceaEv: 0 };
  const dropBase = worldMode === 'sherineMad' ? 5 : (worldMode === 'sherine' ? 3 : 1);
  const rows = getCombinedMobDrops(CFG, mob.n);
  let totalSellEv = 0;
  let scrollWpnEv = 0;
  let scrollArmEv = 0;
  let scrollAccEv = 0;
  for (const [id, ratePct] of rows) {
    const d = DB.items[id];
    if (!d) continue;
    const p = Math.min(1, ((ratePct * dropBase) / 100) * partyMult);
    const evUnit = expectedDropSellValue(DB, id, !!mob.boss, worldMode);
    totalSellEv += p * evUnit;
    if (id === 'scroll_weapon') scrollWpnEv += p;
    if (id === 'scroll_armor') scrollArmEv += p;
    if (id === 'scroll_acc') scrollAccEv += p;
  }
  // Lv>=40 萬能藥獨立掉落（一般怪 0.01%、頭目 1%）
  let panaceaEv = 0;
  if ((mob.lv || 0) >= 40 && mob.race !== '血盟') {
    const panRate = Math.min(1, (mob.boss ? 0.01 : 0.0001) * partyMult);
    panaceaEv = panRate;
  }
  return { totalSellEv, scrollWpnEv, scrollArmEv, scrollAccEv, panaceaEv };
}

// ── 模組 A：全階段放置掛機時薪與消耗曲線 + 7 份真實存檔體檢 ────────────────────
function runModuleA(env) {
  const { DB, CFG, mapNameMap } = env;

  // 消耗品單價與持續時間（實讀 DB.items）
  const pots = {
    heal: DB.items.potion_heal?.p || 37,
    strong: DB.items.potion_strong?.p || 200,
    ult: DB.items.potion_ult?.p || 600,
    haste: DB.items.potion_haste?.p || 200,
    hasteDur: DB.items.potion_haste?.dur || 300,
    brave: DB.items.potion_brave?.p || 880,
    braveDur: DB.items.potion_brave?.dur || 300,
    blue: DB.items.potion_blue?.p || 1046,
    blueDur: DB.items.potion_blue?.dur || 600,
    cookie: DB.items.new_item_139?.p || 1980,
    cookieDur: DB.items.new_item_139?.dur || 300,
    cautious: DB.items.new_item_140?.p || 600,
    cautiousDur: DB.items.new_item_140?.dur || 300,
    poly: DB.items.scroll_poly?.p || 1300,
    polyDur: DB.items.scroll_poly?.dur || 1800,
    tp: DB.items.scroll_teleport?.p || 82
  };

  // 每小時常駐加速／增益耗材成本基準
  const buffCostPerHour = {
    early: Math.round((3600 / pots.hasteDur) * pots.haste), // 僅綠水 = 2,400/h
    mid: Math.round((3600 / pots.hasteDur) * pots.haste + (3600 / pots.polyDur) * pots.poly + (3600 / pots.blueDur) * pots.blue), // 綠水+變捲+藍水 = 11,276/h
    late: Math.round((3600 / pots.hasteDur) * pots.haste + (3600 / pots.braveDur) * pots.brave + (3600 / pots.blueDur) * pots.blue + (3600 / pots.polyDur) * pots.poly), // 綠+勇+藍+變 = 21,836/h
    endgame: Math.round((3600 / pots.hasteDur) * pots.haste + (3600 / pots.braveDur) * pots.brave + (3600 / pots.blueDur) * pots.blue + (3600 / pots.cautiousDur) * pots.cautious + (3600 / pots.polyDur) * pots.poly) // +慎重 = 29,036/h
  };

  // 代表地圖清單（涵蓋早／中／後／終局與席琳模式）
  // killsPerHour 依 5 格出怪冷卻（基準 5s、加速/日光/席琳下壓至 ~0.8–2.2s）與同級角色清怪效率推算
  const stageMaps = [
    { stage: '前期 Lv.1-15', mapId: 'talking_island', killsPerHour: 1100, potId: 'potion_heal', potsPerHour: 120, buffTier: 'early', worldMode: 'normal', partyMult: 1 },
    { stage: '前期 Lv.15-28', mapId: 'zone_06', killsPerHour: 1350, potId: 'potion_heal', potsPerHour: 240, buffTier: 'early', worldMode: 'normal', partyMult: 1 },
    { stage: '中期 Lv.28-45', mapId: 'zone_32', killsPerHour: 1500, potId: 'potion_strong', potsPerHour: 200, buffTier: 'mid', worldMode: 'normal', partyMult: 1 },
    { stage: '中期 Lv.40-55', mapId: 'zone_37', killsPerHour: 1650, potId: 'potion_strong', potsPerHour: 320, buffTier: 'mid', worldMode: 'normal', partyMult: 1 },
    { stage: '中後期 Lv.50-65', mapId: 'dragon_valley', killsPerHour: 1850, potId: 'potion_ult', potsPerHour: 180, buffTier: 'late', worldMode: 'normal', partyMult: 1 },
    { stage: '後期 Lv.60-75', mapId: 'fire_dragon', killsPerHour: 1900, potId: 'potion_ult', potsPerHour: 260, buffTier: 'late', worldMode: 'normal', partyMult: 1 },
    { stage: '後期 Lv.65-80', mapId: 'oblivion_island', killsPerHour: 1750, potId: 'potion_ult', potsPerHour: 320, buffTier: 'late', worldMode: 'normal', partyMult: 1 },
    { stage: '終局 Lv.75-85', mapId: 'pride_41_50', killsPerHour: 1700, potId: 'potion_ult', potsPerHour: 360, buffTier: 'endgame', worldMode: 'normal', partyMult: 1 },
    { stage: '終局 Lv.80-90', mapId: 'pride_91_100', killsPerHour: 1400, potId: 'potion_ult', potsPerHour: 480, buffTier: 'endgame', worldMode: 'normal', partyMult: 1 },
    { stage: '終局 Lv.85+', mapId: 'sunrise_north', killsPerHour: 1500, potId: 'potion_ult', potsPerHour: 520, buffTier: 'endgame', worldMode: 'normal', partyMult: 1 },
    // 進階倍率對照（席琳世界 & 滿隊 8 人）
    { stage: '席琳・龍之谷 (單刷)', mapId: 'dragon_valley', killsPerHour: 1600, potId: 'potion_ult', potsPerHour: 320, buffTier: 'endgame', worldMode: 'sherine', partyMult: 1 },
    { stage: '席琳・傲慢91-100 (單刷)', mapId: 'pride_91_100', killsPerHour: 1150, potId: 'potion_ult', potsPerHour: 540, buffTier: 'endgame', worldMode: 'sherine', partyMult: 1 },
    { stage: '席琳・傲慢91-100 (8人滿隊)', mapId: 'pride_91_100', killsPerHour: 1550, potId: 'potion_ult', potsPerHour: 900, buffTier: 'endgame', worldMode: 'sherine', partyMult: 8 },
    { stage: '瘋狂席琳・日出北 (8人滿隊)', mapId: 'sunrise_north', killsPerHour: 1450, potId: 'potion_ult', potsPerHour: 1200, buffTier: 'endgame', worldMode: 'sherineMad', partyMult: 8 }
  ];

  const mapCurves = stageMaps.map((cfg) => {
    const pool = DB.maps[cfg.mapId] || [];
    const mobs = pool.map((id) => DB.mobs[id]).filter(Boolean);
    const normals = mobs.filter((m) => !m.boss);
    const bosses = mobs.filter((m) => m.boss);
    const bossChance = bosses.length > 0 ? 0.01 : 0; // 對齊 js/03-combat-core.js:2002 _normalBossChance = 1%

    const avgNormalGold = normals.length
      ? normals.reduce((s, m) => s + expectedMobGold(m, cfg.worldMode, cfg.partyMult), 0) / normals.length
      : 0;
    const avgBossGold = bosses.length
      ? bosses.reduce((s, m) => s + expectedMobGold(m, cfg.worldMode, cfg.partyMult), 0) / bosses.length
      : 0;
    const goldPerKill = (1 - bossChance) * avgNormalGold + bossChance * avgBossGold;

    const avgNormalDrop = normals.length
      ? normals.reduce((s, m) => s + expectedMobDropGold(DB, CFG, m, cfg.worldMode, cfg.partyMult).totalSellEv, 0) / normals.length
      : 0;
    const avgBossDrop = bosses.length
      ? bosses.reduce((s, m) => s + expectedMobDropGold(DB, CFG, m, cfg.worldMode, cfg.partyMult).totalSellEv, 0) / bosses.length
      : 0;
    const dropSellPerKill = (1 - bossChance) * avgNormalDrop + bossChance * avgBossDrop;

    const avgNormalExp = normals.length
      ? normals.reduce((s, m) => s + (m.exp || 0) * (cfg.worldMode === 'sherineMad' ? 10 : cfg.worldMode === 'sherine' ? 5 : 1), 0) / normals.length
      : 0;
    const avgBossExp = bosses.length
      ? bosses.reduce((s, m) => s + (m.exp || 0) * (cfg.worldMode === 'sherineMad' ? 10 : cfg.worldMode === 'sherine' ? 5 : 1), 0) / bosses.length
      : 0;
    const expPerKill = (1 - bossChance) * avgNormalExp + bossChance * avgBossExp;

    const goldPerHour = Math.round(goldPerKill * cfg.killsPerHour);
    const dropSellPerHour = Math.round(dropSellPerKill * cfg.killsPerHour);
    const grossPerHour = goldPerHour + dropSellPerHour;
    const potUnit = DB.items[cfg.potId]?.p || 37;
    const potCostPerHour = Math.round(cfg.potsPerHour * potUnit);
    const buffCost = buffCostPerHour[cfg.buffTier];
    const totalCostPerHour = potCostPerHour + buffCost;
    const netCashPerHour = goldPerHour - totalCostPerHour;
    const netTotalPerHour = grossPerHour - totalCostPerHour;

    return {
      stage: cfg.stage,
      mapId: cfg.mapId,
      mapName: mapNameMap[cfg.mapId] || cfg.mapId,
      worldMode: cfg.worldMode,
      partyMult: cfg.partyMult,
      killsPerHour: cfg.killsPerHour,
      goldPerHour,
      dropSellPerHour,
      grossPerHour,
      potCostPerHour,
      buffCostPerHour: buffCost,
      totalCostPerHour,
      netCashPerHour,
      netTotalPerHour,
      expPerHour: Math.round(expPerKill * cfg.killsPerHour)
    };
  });

  // ── 7 份 .testdata/ 真實存檔深度體檢 ────────────────────────────────────────
  const testDataDir = path.join(ROOT, '.testdata');
  const saveFiles = fs.existsSync(testDataDir)
    ? fs.readdirSync(testDataDir).filter((f) => f.endsWith('.json')).sort()
    : [];

  // 龍之谷危險威脅基準（一般 vs 席琳世界）
  const dvBlackElder = DB.mobs.blackelder;
  const dvWyvern = DB.mobs.wyvern;
  function estimateMobThreatDps(mob, playerStats, isSherine) {
    if (!mob) return { hitPct: 0, dmgPerHit: 0, dtps: 0 };
    const mLv = mob.lv || 1;
    const mHit = Math.floor((mob.hit || 0) * (isSherine ? 1.5 : 1));
    const pLv = playerStats.lv || 1;
    const pAc = playerStats.ac || 0;
    const pDr = playerStats.dr || 0;
    const pEr = playerStats.er || 0;
    const rawHit = mLv + mHit - pLv + pAc;
    const hv = rawHit >= 8 ? Math.min(20, rawHit) : (() => {
      const e = Math.min(30, 8 - rawHit);
      const f = e / 30;
      return 8 - 7 * (2 * f - f * f);
    })();
    const rollHit = (1 + Math.max(0, Math.min(18, hv - 1))) / 20;
    const erDodge = Math.min(55, Math.max(0, pEr <= 50 ? pEr : 50 + Math.floor((pEr - 50) / 5)));
    const hitPct = rollHit * (1 - erDodge / 100);
    const dice = Array.isArray(mob.dmg) ? mob.dmg : [2, 20];
    const baseDmg = (dice[0] * (1 + dice[1]) / 2 + (mob.db || 0)) * (isSherine ? 2 : 1);
    const dmgPerHit = Math.max(1, baseDmg - pDr);
    const atkSpd = Math.max(0.5, mob.atkSpd || 1.5);
    return { hitPct: +(hitPct * 100).toFixed(1), dmgPerHit: Math.round(dmgPerHit), dtps: +(dmgPerHit * hitPct / atkSpd).toFixed(1) };
  }

  const realSavesAudit = saveFiles.map((file, idx) => {
    const raw = fs.readFileSync(path.join(testDataDir, file), 'utf8');
    const s = raw.trim();
    const obj = s.startsWith('SIG1:') ? JSON.parse(s.slice(s.indexOf('{'))) : JSON.parse(s);
    const p = obj.p || obj;
    const cfg = p.config || {};
    const inv = p.inv || [];
    const eq = p.eq || {};
    const whItems = (obj.wh && Array.isArray(obj.wh.items)) ? obj.wh.items : [];

    // 背包與裝備賣店估值
    let invSellVal = 0;
    let invScrollCount = 0;
    let healPotStock = 0;
    let tpScrollStock = 0;
    for (const it of inv) {
      if (!it || !it.id) continue;
      const cnt = Math.max(1, Number(it.cnt) || 1);
      invSellVal += itemInstanceSellPrice(DB, it) * cnt;
      if (/^scroll_(weapon|armor|acc)/.test(it.id)) invScrollCount += cnt;
      if (/^potion_(heal|strong|ult)$/.test(it.id)) healPotStock += cnt;
      if (it.id === 'scroll_teleport') tpScrollStock += cnt;
    }

    let eqEnSum = 0;
    let eqEnhanceableCnt = 0;
    let eqRelicCnt = 0;
    let eqBlessedCnt = 0;
    let wpnLabel = '無';
    for (const [slotK, it] of Object.entries(eq)) {
      if (!it || !it.id) continue;
      const d = DB.items[it.id];
      if (!d) continue;
      if (d.relic) eqRelicCnt++;
      else if (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc') {
        eqEnhanceableCnt++;
        eqEnSum += Number(it.en) || 0;
      }
      if (it.bless === true) eqBlessedCnt++;
      if (slotK === 'wpn') wpnLabel = `${d.n}+${it.en || 0}${it.bless ? '(祝)' : ''}`;
    }

    const potDef = DB.items[cfg.setPot || 'potion_heal'];
    const potHealAvg = potDef ? ((potDef.valMin + potDef.valMax) / 2 || potDef.val || 15) : 15;
    const potHps = potHealAvg; // 藥水冷卻 1 秒 → 約 potHealAvg HP/s（未計 CON 加成）
    const pStats = { lv: p.lv, ac: p.d?.ac ?? 0, dr: p.d?.dr ?? 0, er: p.d?.er ?? 0, mr: p.d?.mr ?? 0 };
    const elderThreat = estimateMobThreatDps(dvBlackElder, pStats, !!p.sherineWorld);
    const wyvernThreat = estimateMobThreatDps(dvWyvern, pStats, !!p.sherineWorld);
    // 黑長者極道落雷等魔法傷害估計（席琳 ×2，受 MR 減傷）
    const mr = p.d?.mr || 0;
    const mrMult = mr <= 100 ? (100 - mr / 2) / 100 : mr <= 200 ? 0.5 - (mr - 100) / 1000 : 0.4 - (mr - 200) * 0.00075;
    const elderBurstSpell = Math.round(285 * (p.sherineWorld ? 2 : 1) * Math.max(0.01, mrMult));

    // 診斷為何龍之谷 1h 離線會提前陣亡或虧錢
    const riskFlags = [];
    if (healPotStock === 0 && !cfg.setAutoBuyPot) riskFlags.push('零藥水且關閉自動買水（必死無續航）');
    else if (healPotStock === 0 && cfg.setAutoBuyPot) {
      const batchCost = 100 * (potDef?.p || 37);
      riskFlags.push(`進場 0 瓶藥水（首輪觸發自動買 100 瓶 ${potDef?.n || ''} = -${batchCost.toLocaleString()} 金）`);
    }
    if (!cfg.setTeleport) riskFlags.push('未勾遇王自動瞬移（硬扛龍之谷飛龍／黑長者）');
    if (p.sherineWorld) riskFlags.push('開啟席琳世界（怪物傷害 ×2、HP ×3、AC -10/-20）');
    if (p.pvpOn) riskFlags.push('開啟野外 PVP（每次出怪 1% 遭遇同級 ±10 玩家 NPC 爆發＋汙濁之水）');
    if (cfg.setPot === 'potion_heal' && p.lv >= 70) riskFlags.push('Lv.84 仍喝紅水（均補 15 HP/s 遠低於飛龍／PVP 傷害）');
    if (!cfg.selHealSkill && (p.d?.dr || 0) <= 6) riskFlags.push('無自動治癒術且減傷偏低（DR <= 6）');

    const clanBytes = obj.clanState ? JSON.stringify(obj.clanState).length : 0;
    const whBytes = obj.wh ? JSON.stringify(obj.wh).length : 0;
    const pBytes = JSON.stringify(p).length;
    const npcMembershipsCount = Object.keys(obj.clanState?.npcWorlds?.normal?.memberships || {}).length;

    return {
      slot: idx + 1,
      file,
      cls: p.cls,
      lv: p.lv,
      gold: Math.floor(Number(p.gold) || 0),
      invSellVal: Math.round(invSellVal),
      invStacks: inv.length,
      invScrollCount,
      whCount: whItems.length,
      hp: Math.floor(p.mhp || 0),
      mp: Math.floor(p.mmp || 0),
      ac: p.d?.ac ?? 0,
      dr: p.d?.dr ?? 0,
      mr: p.d?.mr ?? 0,
      er: p.d?.er ?? 0,
      weightPct: p.d?.weightPct ?? 0,
      wpnLabel,
      eqAvgEn: eqEnhanceableCnt > 0 ? +(eqEnSum / eqEnhanceableCnt).toFixed(1) : 0,
      eqRelicCnt,
      eqBlessedCnt,
      sherineWorld: !!p.sherineWorld,
      pvpOn: !!p.pvpOn,
      setPot: cfg.setPot || 'none',
      setHpPot: Number(cfg.setHpPot) || 0,
      setAutoBuyPot: !!cfg.setAutoBuyPot,
      setTeleport: !!cfg.setTeleport,
      selHealSkill: cfg.selHealSkill || '',
      healPotStock,
      tpScrollStock,
      potHps,
      elderThreat,
      wyvernThreat,
      elderBurstSpell,
      riskFlags,
      saveSizeKB: +(raw.length / 1024).toFixed(1),
      clanSizeKB: +(clanBytes / 1024).toFixed(1),
      whSizeKB: +(whBytes / 1024).toFixed(1),
      playerSizeKB: +(pBytes / 1024).toFixed(1),
      npcMembershipsCount
    };
  });

  return { pots, buffCostPerHour, mapCurves, realSavesAudit };
}

// ── 模組 B：2D 討伐殿堂、連戰試煉與傲慢之塔 ROI 壓測 ───────────────────────────
function runModuleB(env, rng) {
  const { DB, CFG, bossHall, toi } = env;

  // 對齊 rpg/rpg-combat.js:1652 rollLootTable & rollLootForMob 計算期望掉落變現值
  function calcBossExpectedLoot(mobName, mobLv, difficulty, partyMult = 1, rareMult = 1) {
    const rawList = CFG.MOB_DROPS[mobName] || [];
    const isRare = (id, ratePct) => {
      const d = DB.items[id];
      return ratePct <= 5 || !!(d && (d.relic || d.legend));
    };
    const rollOnceEv = (rMult) => {
      let ev = 0;
      let majorRateSum = 0;
      for (const [id, ratePct] of rawList) {
        const d = DB.items[id];
        if (!d) continue;
        let p = (ratePct / 100) * partyMult;
        if (rMult !== 1 && isRare(id, ratePct)) p *= rMult;
        p = Math.min(1, p);
        ev += p * expectedDropSellValue(DB, id, true, 'normal');
        if (d.relic || d.legend || (ratePct <= 1 && (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc' || d.type === 'skillbk'))) {
          majorRateSum += p;
        }
      }
      return { ev, majorRateSum };
    };
    const base = rollOnceEv(difficulty === 'toi' ? rareMult : 1);
    let totalEv = base.ev;
    // 頭目 1% 萬能藥（賣價以原價 30% 計，若無定價則額外列計）
    const panaceaProb = Math.min(1, 0.01 * partyMult);
    if (difficulty === 'heroic') {
      const heroicBonus = rollOnceEv(rareMult);
      totalEv += heroicBonus.ev;
    }
    return { dropSellEv: Math.round(totalEv), panaceaProb };
  }

  // 1. 10 王單王急襲表（含每日 2^n 門票遞增與印記兌換精算）
  const singleBosses = bossHall.BOSS_ORDER.map((bid) => {
    const spec = bossHall.BOSS_CATALOG[bid];
    const dbMob = DB.mobs[spec.mobId] || spec.fallbackDb;
    const profAuth = bossHall.resolveBossCombatProfile(bid, 'authentic', dbMob);
    const profHero = bossHall.resolveBossCombatProfile(bid, 'heroic', dbMob);

    const avgGold = Math.round((profAuth.goldMin + profAuth.goldMax) / 2);
    const authSolo = calcBossExpectedLoot(spec.name, profAuth.lv, 'authentic', 1, 1);
    const heroSoloA = calcBossExpectedLoot(spec.name, profHero.lv, 'heroic', 1, 1.0);
    const heroSoloSSS = calcBossExpectedLoot(spec.name, profHero.lv, 'heroic', 1, 1.75);
    const heroParty8SSS = calcBossExpectedLoot(spec.name, profHero.lv, 'heroic', 8, 1.75);

    const baseTicket = spec.ticketGold;
    // 每日第 k 次急襲門票 = ticketGold * 2^(min(8, k-1))（k=1 為第 1 次急襲）
    const rushCosts = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((cnt) => Math.round(baseTicket * Math.pow(2, cnt)));
    const heroSoloSssTotal = avgGold + heroSoloSSS.dropSellEv;
    const heroParty8SssTotal = avgGold + heroParty8SSS.dropSellEv;

    // 印記兌換：60 枚大寶（如火龍甲、吉爾塔斯之劍）與 24 枚裝
    const sigilCosts = bossHall.SIGIL_EXCHANGE_COSTS[bid] || {};
    const maxSigilCost = Math.max(0, ...Object.values(sigilCosts));
    // 三種打法每次印記產出：原版真身不破部位=1、英雄A破部位=3、英雄SSS破部位+3誓約=7
    const runs60_auth = Math.ceil(60 / 1);
    const runs60_heroA_pb = Math.ceil(60 / 3);
    const runs60_heroSSS_3oath_pb = Math.ceil(60 / 7);
    const freeHours60_heroSSS = +((runs60_heroSSS_3oath_pb - 1) * spec.cooldownSec / 3600).toFixed(2);
    const freeHours60_auth = +((runs60_auth - 1) * spec.cooldownSec / 3600).toFixed(2);
    // 若靠急襲一天打滿 9 場（1 免費 + 8 急襲）拿 60 枚（英雄 SSS+3誓約+破部位 = 9 場 × 7 = 63 枚）：需付前 8 次急襲門票總和
    const rushAllInOneDayCost = rushCosts.slice(0, 8).reduce((a, b) => a + b, 0);
    // 若每天只付第 1 張急襲門票（1×）＋ 1 免費 = 每天 2 場，拿到 60 枚（9 場）只需 5 天、付 4 次 1× 門票
    const smartRushCost9Runs = 4 * baseTicket;

    return {
      bossId: bid,
      name: spec.name,
      group: spec.group || 'classic',
      cooldownMin: Math.round(spec.cooldownSec / 60),
      baseTicket,
      rushTicket2nd: rushCosts[1],
      rushTicket5th: rushCosts[4],
      rushTicketMax: rushCosts[8],
      avgGold,
      authSoloDropEv: authSolo.dropSellEv,
      heroSoloADropEv: heroSoloA.dropSellEv,
      heroSoloSSSDropEv: heroSoloSSS.dropSellEv,
      heroParty8SSSDropEv: heroParty8SSS.dropSellEv,
      roi1stTicketHeroSoloPct: +(((heroSoloSssTotal - baseTicket) / baseTicket) * 100).toFixed(1),
      roi1stTicketHero8Pct: +(((heroParty8SssTotal - baseTicket) / baseTicket) * 100).toFixed(1),
      maxSigilCost,
      runs60: { auth: runs60_auth, heroA_pb: runs60_heroA_pb, heroSSS_3oath_pb: runs60_heroSSS_3oath_pb },
      freeHours60_auth,
      freeHours60_heroSSS,
      rushAllInOneDayCost,
      smartRushCost9Runs
    };
  });

  // 2. 三大連戰試煉 ROI（三王／六王／四龍）
  const rushTrials = bossHall.BOSS_RUSH_ORDER.map((rid) => {
    const spec = bossHall.BOSS_RUSH_CATALOG[rid];
    let totalGold = 0;
    let totalHeroSoloDropEv = 0;
    let totalHero8DropEv = 0;
    for (const bid of spec.bosses) {
      const b = singleBosses.find((x) => x.bossId === bid);
      if (!b) continue;
      totalGold += b.avgGold;
      totalHeroSoloDropEv += b.heroSoloSSSDropEv;
      totalHero8DropEv += b.heroParty8SSSDropEv;
    }
    // 印記產出（全通英雄 SSS 破部位無誓約 = 每王 4 + 全通 bonus；全開 3 誓約 = 每王 7 + 全通 bonus）
    const sigilsHeroNoOath = spec.bosses.length * (4 + spec.clearBonusPerBoss);
    const sigilsHero3Oath = spec.bosses.length * (7 + spec.clearBonusPerBoss);
    const baseTicket = spec.ticketGold;
    return {
      rushId: rid,
      name: spec.name,
      bossCount: spec.bosses.length,
      cooldownMin: Math.round(spec.cooldownSec / 60),
      baseTicket,
      rushTicketMax: baseTicket * 256,
      totalGold,
      totalHeroSoloDropEv,
      totalHero8DropEv,
      roi1stTicketSoloPct: +((((totalGold + totalHeroSoloDropEv) - baseTicket) / baseTicket) * 100).toFixed(1),
      roi1stTicket8Pct: +((((totalGold + totalHero8DropEv) - baseTicket) / baseTicket) * 100).toFixed(1),
      sigilsHeroNoOath,
      sigilsHero3Oath,
      goldPerSigil1stTicket: Math.round(baseTicket / sigilsHero3Oath)
    };
  });

  // 3. 傲慢之塔（rpg/rpg-toi.js）各層撤離 vs 拼 100F 風險報酬與蒙地卡羅壓測
  const toiTicket = toi.TOI_CONFIG.ticketGold; // 150,000（無每日遞增倍數！）
  const toiSummitBonus = toi.TOI_CONFIG.summitClearGoldBonus; // 250,000
  const toiDefeatRatio = toi.TOI_CONFIG.defeatGuaranteeRatio; // 0.50

  // 先建立各層精確掉落與金幣模型（單刷 vs 8 人滿隊）
  const toiFloorsData = toi.TOI_FLOOR_ORDER.map((fid) => {
    const sp = toi.TOI_FLOORS[fid];
    const prof = toi.buildToiCombatProfile(sp, 'authentic');
    const mobGoldAvg = Math.round((prof.goldMin + prof.goldMax) / 2);
    const floorCash = sp.clearGoldBonus + mobGoldAvg;
    const dropSolo = calcBossExpectedLoot(sp.name, sp.lv, 'toi', 1, sp.lootRareMult);
    const dropParty8 = calcBossExpectedLoot(sp.name, sp.lv, 'toi', 8, sp.lootRareMult);
    return {
      floor: sp.floor,
      floorLabel: sp.floorLabel,
      id: sp.id,
      name: sp.name,
      rareMult: sp.lootRareMult,
      clearGoldBonus: sp.clearGoldBonus,
      mobGoldAvg,
      floorCash,
      dropSoloEv: dropSolo.dropSellEv,
      dropParty8Ev: dropParty8.dropSellEv
    };
  });

  // 逐層「安全撤離」累積收益表（假設通關到該層 100% 存活撤離）
  const toiExtractCurve = [];
  let cumFixedGold = 0;
  let cumMobGold = 0;
  let cumDropSolo = 0;
  let cumDrop8 = 0;
  for (const f of toiFloorsData) {
    cumFixedGold += f.clearGoldBonus;
    cumMobGold += f.mobGoldAvg;
    cumDropSolo += f.dropSoloEv;
    cumDrop8 += f.dropParty8Ev;
    const isSummit = f.floor === 7;
    const totalCash = cumFixedGold + cumMobGold + (isSummit ? toiSummitBonus : 0);
    const totalSolo = totalCash + cumDropSolo;
    const total8 = totalCash + cumDrop8;
    toiExtractCurve.push({
      stopFloor: f.floor,
      floorLabel: f.floorLabel,
      rareMult: f.rareMult,
      cumFixedGold: cumFixedGold + (isSummit ? toiSummitBonus : 0),
      totalCash,
      cumDropSolo,
      cumDrop8,
      netCashAfterTicket: totalCash - toiTicket,
      netSoloAfterTicket: totalSolo - toiTicket,
      net8AfterTicket: total8 - toiTicket,
      cashRoiPct: +(((totalCash - toiTicket) / toiTicket) * 100).toFixed(1),
      soloRoiPct: +(((totalSolo - toiTicket) / toiTicket) * 100).toFixed(1)
    });
  }

  // 傲慢之塔蒙地卡羅壓測（模擬不同戰力檔位之「各層陣亡率」下：策略「打到第 k 層撤離」的真實 EV）
  const toiRiskScenarios = [
    { name: '終局滿裝（0% 陣亡）', failProbs: [0, 0, 0, 0, 0, 0, 0] },
    { name: '熟練手操（高層 5-15% 陣亡）', failProbs: [0.00, 0.01, 0.02, 0.04, 0.08, 0.12, 0.15] },
    { name: '中階越級（高層 15-35% 陣亡）', failProbs: [0.02, 0.05, 0.08, 0.15, 0.22, 0.30, 0.35] },
    { name: '高壓開荒（高層 30-55% 陣亡）', failProbs: [0.05, 0.10, 0.18, 0.28, 0.38, 0.48, 0.55] }
  ];

  const toiMonteCarlo = toiRiskScenarios.map((sc) => {
    const byTarget = [];
    for (let targetF = 1; targetF <= 7; targetF++) {
      let sumCash = 0;
      let sumSoloTotal = 0;
      let wins = 0;
      for (let t = 0; t < TRIALS; t++) {
        let bagCash = 0;
        let bagDrop = 0;
        let dead = false;
        let firstDropVal = 0;
        for (let fIdx = 0; fIdx < targetF; fIdx++) {
          if (rng() < sc.failProbs[fIdx]) {
            dead = true;
            break;
          }
          const fd = toiFloorsData[fIdx];
          bagCash += fd.floorCash;
          bagDrop += fd.dropSoloEv;
          if (fIdx === 0) firstDropVal = fd.dropSoloEv;
        }
        if (dead) {
          // 陣亡僅發放已通關樓層 50% 金幣保底與第 1 件掉落（rpg-toi.js:317）
          sumCash += Math.floor(bagCash * toiDefeatRatio);
          sumSoloTotal += Math.floor(bagCash * toiDefeatRatio) + firstDropVal * 0.25;
        } else {
          wins++;
          const summit = targetF === 7 ? toiSummitBonus : 0;
          sumCash += bagCash + summit;
          sumSoloTotal += bagCash + summit + bagDrop;
        }
      }
      const avgCash = Math.round(sumCash / TRIALS);
      const avgSolo = Math.round(sumSoloTotal / TRIALS);
      byTarget.push({
        targetFloor: targetF,
        floorLabel: toiFloorsData[targetF - 1].floorLabel,
        survivalPct: +((wins / TRIALS) * 100).toFixed(1),
        evCash: avgCash,
        evNetCash: avgCash - toiTicket,
        evNetSolo: avgSolo - toiTicket,
        cashRoiPct: +(((avgCash - toiTicket) / toiTicket) * 100).toFixed(1)
      });
    }
    // 找出該情境最佳撤離點
    const bestCash = byTarget.reduce((a, b) => (b.evNetCash > a.evNetCash ? b : a));
    return { scenario: sc.name, bestStopFloor: bestCash.floorLabel, bestNetCash: bestCash.evNetCash, byTarget };
  });

  return { singleBosses, rushTrials, toiTicket, toiFloorsData, toiExtractCurve, toiMonteCarlo };
}

// ── 模組 C：核心金幣黑洞 10,000 次蒙地卡羅壓測 ─────────────────────────────────
function runModuleC(env, rng, hourlyRef) {
  const { CFG, simulator } = env;
  const { enhanceOutcomeFromRoll, blessEnhanceGainFromRoll } = CFG;

  const PRICE_SCROLL = {
    wpnNorm: 22500,
    wpnBlessMarket: 67500,      // mod-simulator 預設 3× 估值
    wpnBlessIsmael: 2250000,    // 伊賽馬利 100 張普武卷換 1 張祝武之真實替換成本
    armNorm: 9000,
    armBlessMarket: 27000,
    armBlessIsmael: 900000,
    accIsmael: 1000000,         // 伊賽馬利每日限購 1 張（100 萬金）
    accDbBase: 50000,           // DB.items.scroll_acc.p 基礎定價
    attrScroll: 100000          // DB.items.scroll_attr_*.p
  };

  function percentile(sortedArr, p) {
    if (!sortedArr.length) return 0;
    const idx = Math.min(sortedArr.length - 1, Math.floor(sortedArr.length * p));
    return sortedArr[idx];
  }

  // 蒙地卡羅模擬「從 +0 衝到 +goal，爆裝就重買一件繼續衝，直到成功產出 1 件目標裝備」
  function mcEnhance({ label, type, safe, goalEn, strategy, basePieceGold, normScrollGold, blessScrollGold }) {
    const golds = new Float64Array(TRIALS);
    const breaks = new Float64Array(TRIALS);
    const normUsed = new Float64Array(TRIALS);
    const blessUsed = new Float64Array(TRIALS);
    const cap = type === 'acc' ? 5 : 15;

    for (let t = 0; t < TRIALS; t++) {
      let spentGold = 0;
      let broken = 0;
      let nSc = 0;
      let bSc = 0;
      while (true) {
        let en = 0;
        spentGold += basePieceGold;
        let okPiece = false;
        while (en < goalEn) {
          const useBless = type !== 'acc' && (
            strategy === 'bless' ||
            (strategy === 'smart_bless' && en === safe - 1 && en <= 5)
          );
          if (useBless) { bSc++; spentGold += blessScrollGold; }
          else { nSc++; spentGold += normScrollGold; }

          const outcome = enhanceOutcomeFromRoll(type, safe, en, en < safe ? 0 : rng());
          if (outcome === 'ok') {
            const gain = useBless ? blessEnhanceGainFromRoll(en, en <= 5 ? rng() : 0) : 1;
            en = Math.min(cap, en + gain);
            if (en >= goalEn) { okPiece = true; break; }
          } else if (outcome === 'break') {
            broken++;
            break;
          }
          // outcome === 'none'：武器 +9 起 1/6 無事，續點
        }
        if (okPiece) break;
      }
      golds[t] = spentGold;
      breaks[t] = broken;
      normUsed[t] = nSc;
      blessUsed[t] = bSc;
    }

    const sortGold = Array.from(golds).sort((a, b) => a - b);
    const sortBreaks = Array.from(breaks).sort((a, b) => a - b);
    const mean = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;

    const meanGold = Math.round(mean(golds));
    const p50Gold = Math.round(percentile(sortGold, 0.50));
    const p90Gold = Math.round(percentile(sortGold, 0.90));
    const p99Gold = Math.round(percentile(sortGold, 0.99));
    const meanBreaks = +mean(breaks).toFixed(2);
    const p90Breaks = Math.round(percentile(sortBreaks, 0.90));
    const meanNorm = +mean(normUsed).toFixed(1);
    const meanBless = +mean(blessUsed).toFixed(1);

    // 與 mod-simulator 馬可夫鏈精確理論值交叉驗算
    const dp = simulator.simulateEnhancePlan({
      type, safe, startEn: 0, goalEn, strategy,
      basePieceGold, normScrollGold, blessScrollGold
    });
    const theoryGold = dp && dp.ok ? Math.round(dp.expectedTotalGold) : null;
    const mcErrPct = theoryGold ? +(((meanGold - theoryGold) / theoryGold) * 100).toFixed(2) : null;

    return {
      label, type, safe, goalEn, strategy, basePieceGold,
      meanGold, p50Gold, p90Gold, p99Gold,
      theoryGold, mcErrPct,
      meanBreaks, p90Breaks, meanNorm, meanBless,
      hoursLateSolo: +(meanGold / Math.max(1, hourlyRef.lateSolo)).toFixed(1),
      hoursEndgameSherineSolo: +(meanGold / Math.max(1, hourlyRef.endgameSherineSolo)).toFixed(1),
      hoursEndgameParty8: +(meanGold / Math.max(1, hourlyRef.endgameParty8)).toFixed(1)
    };
  }

  const enhancePlans = [
    // 武器（安定 +6）：中階白裝 30,000 金 vs 終局白裝 500,000 金
    { label: '武器(白裝3萬) +7 一般卷', type: 'wpn', safe: 6, goalEn: 7, strategy: 'norm', basePieceGold: 30000, normScrollGold: PRICE_SCROLL.wpnNorm, blessScrollGold: PRICE_SCROLL.wpnBlessMarket },
    { label: '武器(白裝3萬) +7 智慧祝武(3×估值)', type: 'wpn', safe: 6, goalEn: 7, strategy: 'smart_bless', basePieceGold: 30000, normScrollGold: PRICE_SCROLL.wpnNorm, blessScrollGold: PRICE_SCROLL.wpnBlessMarket },
    { label: '武器(白裝3萬) +8 一般卷', type: 'wpn', safe: 6, goalEn: 8, strategy: 'norm', basePieceGold: 30000, normScrollGold: PRICE_SCROLL.wpnNorm, blessScrollGold: PRICE_SCROLL.wpnBlessMarket },
    { label: '武器(白裝3萬) +9 一般卷', type: 'wpn', safe: 6, goalEn: 9, strategy: 'norm', basePieceGold: 30000, normScrollGold: PRICE_SCROLL.wpnNorm, blessScrollGold: PRICE_SCROLL.wpnBlessMarket },
    { label: '武器(白裝3萬) +10 一般卷', type: 'wpn', safe: 6, goalEn: 10, strategy: 'norm', basePieceGold: 30000, normScrollGold: PRICE_SCROLL.wpnNorm, blessScrollGold: PRICE_SCROLL.wpnBlessMarket },
    { label: '終局武器(50萬) +9 一般卷', type: 'wpn', safe: 6, goalEn: 9, strategy: 'norm', basePieceGold: 500000, normScrollGold: PRICE_SCROLL.wpnNorm, blessScrollGold: PRICE_SCROLL.wpnBlessMarket },
    { label: '終局武器(50萬) +9 智慧祝武(3×)', type: 'wpn', safe: 6, goalEn: 9, strategy: 'smart_bless', basePieceGold: 500000, normScrollGold: PRICE_SCROLL.wpnNorm, blessScrollGold: PRICE_SCROLL.wpnBlessMarket },
    { label: '終局武器(50萬) +9 智慧祝武(百換1)', type: 'wpn', safe: 6, goalEn: 9, strategy: 'smart_bless', basePieceGold: 500000, normScrollGold: PRICE_SCROLL.wpnNorm, blessScrollGold: PRICE_SCROLL.wpnBlessIsmael },
    { label: '終局武器(50萬) +10 一般卷', type: 'wpn', safe: 6, goalEn: 10, strategy: 'norm', basePieceGold: 500000, normScrollGold: PRICE_SCROLL.wpnNorm, blessScrollGold: PRICE_SCROLL.wpnBlessMarket },
    { label: '終局武器(50萬) +10 智慧祝武(3×)', type: 'wpn', safe: 6, goalEn: 10, strategy: 'smart_bless', basePieceGold: 500000, normScrollGold: PRICE_SCROLL.wpnNorm, blessScrollGold: PRICE_SCROLL.wpnBlessMarket },
    // 防具（安定 +4）：衝 +5/+6/+7/+8
    { label: '防具(安定4/白裝5萬) +5 一般卷', type: 'arm', safe: 4, goalEn: 5, strategy: 'norm', basePieceGold: 50000, normScrollGold: PRICE_SCROLL.armNorm, blessScrollGold: PRICE_SCROLL.armBlessMarket },
    { label: '防具(安定4/白裝5萬) +6 一般卷', type: 'arm', safe: 4, goalEn: 6, strategy: 'norm', basePieceGold: 50000, normScrollGold: PRICE_SCROLL.armNorm, blessScrollGold: PRICE_SCROLL.armBlessMarket },
    { label: '防具(安定4/白裝5萬) +6 智慧祝防(3×)', type: 'arm', safe: 4, goalEn: 6, strategy: 'smart_bless', basePieceGold: 50000, normScrollGold: PRICE_SCROLL.armNorm, blessScrollGold: PRICE_SCROLL.armBlessMarket },
    { label: '防具(安定4/白裝5萬) +7 一般卷', type: 'arm', safe: 4, goalEn: 7, strategy: 'norm', basePieceGold: 50000, normScrollGold: PRICE_SCROLL.armNorm, blessScrollGold: PRICE_SCROLL.armBlessMarket },
    { label: '防具(安定4/白裝5萬) +8 一般卷', type: 'arm', safe: 4, goalEn: 8, strategy: 'norm', basePieceGold: 50000, normScrollGold: PRICE_SCROLL.armNorm, blessScrollGold: PRICE_SCROLL.armBlessMarket },
    { label: '防具(安定4/白裝5萬) +8 智慧祝防(3×)', type: 'arm', safe: 4, goalEn: 8, strategy: 'smart_bless', basePieceGold: 50000, normScrollGold: PRICE_SCROLL.armNorm, blessScrollGold: PRICE_SCROLL.armBlessMarket },
    { label: '防具(安定6/白裝30萬) +8 一般卷', type: 'arm', safe: 6, goalEn: 8, strategy: 'norm', basePieceGold: 300000, normScrollGold: PRICE_SCROLL.armNorm, blessScrollGold: PRICE_SCROLL.armBlessMarket },
    // 飾品（安定 0）：以伊賽馬利 100 萬/張 實購價計算
    { label: '飾品(白裝10萬) +1 飾品卷(100萬)', type: 'acc', safe: 0, goalEn: 1, strategy: 'norm', basePieceGold: 100000, normScrollGold: PRICE_SCROLL.accIsmael, blessScrollGold: PRICE_SCROLL.accIsmael },
    { label: '飾品(白裝10萬) +2 飾品卷(100萬)', type: 'acc', safe: 0, goalEn: 2, strategy: 'norm', basePieceGold: 100000, normScrollGold: PRICE_SCROLL.accIsmael, blessScrollGold: PRICE_SCROLL.accIsmael },
    { label: '飾品(白裝10萬) +3 飾品卷(100萬)', type: 'acc', safe: 0, goalEn: 3, strategy: 'norm', basePieceGold: 100000, normScrollGold: PRICE_SCROLL.accIsmael, blessScrollGold: PRICE_SCROLL.accIsmael },
    { label: '飾品(白裝10萬) +4 飾品卷(100萬)', type: 'acc', safe: 0, goalEn: 4, strategy: 'norm', basePieceGold: 100000, normScrollGold: PRICE_SCROLL.accIsmael, blessScrollGold: PRICE_SCROLL.accIsmael },
    { label: '飾品(白裝10萬) +5 飾品卷(100萬)', type: 'acc', safe: 0, goalEn: 5, strategy: 'norm', basePieceGold: 100000, normScrollGold: PRICE_SCROLL.accIsmael, blessScrollGold: PRICE_SCROLL.accIsmael }
  ].map(mcEnhance);

  // 碧恩武器屬性賦予（7% 升階至 5 階 + 1% 附加屬性魔法）蒙地卡羅 10,000 次
  const attrScrollsTo5 = new Float64Array(TRIALS);
  const attrScrollsToMagic1 = new Float64Array(TRIALS);
  for (let t = 0; t < TRIALS; t++) {
    let used5 = 0;
    for (let tier = 0; tier < 5; tier++) {
      while (true) { used5++; if (rng() < 0.07) break; }
    }
    attrScrollsTo5[t] = used5;
    let usedM = 0;
    while (true) { usedM++; if (rng() < 0.01) break; }
    attrScrollsToMagic1[t] = usedM;
  }
  const s5 = Array.from(attrScrollsTo5).sort((a, b) => a - b);
  const sM = Array.from(attrScrollsToMagic1).sort((a, b) => a - b);
  const attrSummary = {
    toTier5: {
      meanScrolls: +(s5.reduce((a, b) => a + b, 0) / TRIALS).toFixed(1),
      p50Scrolls: Math.round(percentile(s5, 0.50)),
      p90Scrolls: Math.round(percentile(s5, 0.90)),
      meanGoldAt100k: Math.round((s5.reduce((a, b) => a + b, 0) / TRIALS) * PRICE_SCROLL.attrScroll)
    },
    toMagic1Star: {
      meanScrolls: +(sM.reduce((a, b) => a + b, 0) / TRIALS).toFixed(1),
      p50Scrolls: Math.round(percentile(sM, 0.50)),
      p90Scrolls: Math.round(percentile(sM, 0.90)),
      meanGoldAt100k: Math.round((sM.reduce((a, b) => a + b, 0) / TRIALS) * PRICE_SCROLL.attrScroll)
    }
  };

  // 其他主要金幣回收黑洞盤點（直接來自程式碼常數）
  const otherSinks = [
    { name: '潘朵拉黑市・珍稀商品 (權重=1)', source: 'js/14-craft-pandora.js:1331', minGold: 1100000, maxGold: 990000000, note: '基準價 max(p,100000) × [11..1000]' },
    { name: '潘朵拉黑市・怪物金卡 (Tier 3)', source: 'js/14-craft-pandora.js:1320', minGold: 10000000, maxGold: 10000000000, note: '1,000 萬～100 億金幣，單筆最大黑洞' },
    { name: '潘朵拉黑市・傳說/魔法書指定收購單', source: 'js/14-craft-pandora.js:1372', minGold: 10000000, maxGold: 1980000000, note: '基準價 × [100..2000]，全額吞吐' },
    { name: '奇岩賽巴斯・四屬性戒指鍛造', source: 'js/14-craft-pandora.js:6', minGold: 2000000, maxGold: 2000000, note: '單件固定 200 萬金幣＋高階素材' },
    { name: '貝希摩斯・皮爾 武器／臂甲鍛造', source: 'js/14-craft-pandora.js:244', minGold: 1000000, maxGold: 1000000, note: '破滅者鎖鏈劍／戰士臂甲各 100 萬' },
    { name: '寵物終極裝備（毀滅／勝利之牙＋米索莉甲）', source: 'js/14-craft-pandora.js:68', minGold: 1000000, maxGold: 1760000, note: '每隻寵物整套鍛造約 176 萬金幣' },
    { name: '肯特攻城戰 V2 宣戰門票', source: 'js/30-siege-v2.js:410', minGold: 1000000, maxGold: 1000000, note: '單次宣戰 100 萬（勝後獲商店 8 折）' },
    { name: '伊賽馬利・飾品強化卷軸（24h 限購 1）', source: 'js/11-world-map.js:1382', minGold: 1000000, maxGold: 1000000, note: '每日硬限制 1 張 = 100 萬金' },
    { name: '妖精轉換屬性（艾利溫）', source: 'js/13-shop-save.js:8', minGold: 500000, maxGold: 500000, note: '單次 50 萬金幣' },
    { name: '血盟金幣捐獻（1 萬金 = 1 貢獻/血盟經驗）', source: 'js/25-clan-system.js:1679', minGold: 10000, maxGold: Infinity, note: '無上限彈性金幣回收管道' }
  ];

  return { PRICE_SCROLL, enhancePlans, attrSummary, otherSinks };
}

// ── 模組 D：套利、價格倒掛與 30 天／365 天數值及存檔邊界健檢 ───────────────────
function runModuleD(env, moduleA) {
  const { DB, SHOP_LISTS, shopSet, CRAFT_RECIPES } = env;

  // 1. 商店直買 vs 賣店價掃描（一般價 & 攻城 8 折價）
  const shopInversions = [];
  for (const id of shopSet) {
    const d = DB.items[id];
    if (!d) continue;
    let buyNorm = d.p || 0;
    let yieldCnt = 1;
    if (id === 'wpn_5') { buyNorm = 100; yieldCnt = 1000; }
    if (id === 'wpn_22') { buyNorm = 200; yieldCnt = 1000; }
    const buySiege = Math.floor(buyNorm * 0.8);
    const sellTotal = baseSellPrice(DB, id) * yieldCnt;
    if (buyNorm > 0 && sellTotal >= buySiege) {
      shopInversions.push({ id, name: d.n, buyNorm, buySiege, sellTotal, profitSiege: sellTotal - buySiege });
    }
  }

  // 2. 全製作配方掃描（含商店直購原料套利 & 原料賣價 vs 成品賣價躍升）
  const craftShopArb = [];
  const craftValueJumps = [];
  for (const [npc, list] of Object.entries(CRAFT_RECIPES)) {
    for (const r of list || []) {
      const d = DB.items[r.result];
      if (!d) continue;
      const y = r.yield || 1;
      const baseSell = baseSellPrice(DB, r.result) * y;
      const isEquip = !d.relic && !d.isArrow && !['petwpn', 'petarm'].includes(d.slot) &&
        (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc');
      // 製作裝備每件有 10% 祝福率（賣店 ×10）→ 期望賣價 = baseSell × 1.9
      const evSell = isEquip ? Math.round(baseSell * 1.9) : baseSell;

      let reqSellSum = 0;
      let reqShopNorm = 0;
      let reqShopSiege = 0;
      let allShopBuyable = true;
      for (const q of r.req || []) {
        if (q.id === 'gold') {
          reqSellSum += q.cnt;
          reqShopNorm += q.cnt;
          reqShopSiege += q.cnt;
        } else {
          reqSellSum += baseSellPrice(DB, q.id) * q.cnt;
          if (!shopSet.has(q.id)) {
            allShopBuyable = false;
          } else {
            const p = q.id === 'wpn_5' ? 0.1 : q.id === 'wpn_22' ? 0.2 : (DB.items[q.id]?.p || 0);
            reqShopNorm += p * q.cnt;
            reqShopSiege += Math.floor(p * 0.8) * q.cnt;
          }
        }
      }
      if (allShopBuyable && evSell > reqShopSiege) {
        craftShopArb.push({ npc, result: r.result, name: d.n, reqShopNorm, reqShopSiege, baseSell, evSell, profitSiege: evSell - reqShopSiege });
      }
      if (baseSell > 0 && evSell > reqSellSum) {
        craftValueJumps.push({
          npc, result: r.result, name: d.n,
          reqSellSum, baseSell, evSell,
          evGain: evSell - reqSellSum,
          evRatio: +(evSell / Math.max(1, reqSellSum)).toFixed(2)
        });
      }
    }
  }
  craftValueJumps.sort((a, b) => b.evGain - a.evGain);

  // 3. 安全區「金幣收購 NPC」（js/24-pandora-relic-market.js）商店套利與高價印鈔掃描
  // v5.0.4 起正式收購池排除常駐商店商品；仍從原始碼確認守門還在，被拿掉就會重新亮燈
  const src24 = fs.readFileSync(path.join(ROOT, 'js/24-pandora-relic-market.js'), 'utf8');
  const shopExcluded = /if \(shopIds && shopIds\.has\(id\)\) return false;/.test(src24);
  const goldWandererShopArb = [];
  for (const id of (shopExcluded ? [] : shopSet)) {
    const d = DB.items[id];
    if (!d || d.relic) continue;
    const w = Math.floor(Number(d.gachaWeight) || 0);
    if (w < 1 || w > 80 || !(d.p > 0)) continue;
    const buyPrice = id === 'wpn_5' ? 100 : id === 'wpn_22' ? 200 : d.p;
    const enhanceable = (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc') && !d.noEnhance && !d.isArrow && Number.isFinite(Number(d.safe));
    // 非邪惡（約 65%）時收購價為 1..50× basePrice（均 25.5×），超安定值最高再 ×2（100×）
    const avgOfferSafe = Math.round(d.p * 25.5);
    const maxOffer = Math.round(d.p * 50 * (enhanceable ? 2 : 1));
    goldWandererShopArb.push({
      id, name: d.n, shopPrice: buyPrice, gachaWeight: w,
      avgOfferSafe, maxOffer,
      avgRoiMult: +(avgOfferSafe / buyPrice).toFixed(1)
    });
  }
  goldWandererShopArb.sort((a, b) => b.maxOffer - a.maxOffer);

  // 全庫金幣收購 NPC 最高單筆印鈔金額（w <= 80）
  const goldWandererTopPayouts = Object.entries(DB.items)
    .filter(([, d]) => d && !d.relic && (d.p || 0) > 0 && Math.floor(Number(d.gachaWeight) || 0) >= 1 && Math.floor(Number(d.gachaWeight) || 0) <= 80)
    .map(([id, d]) => ({
      id, name: d.n, baseP: d.p, w: d.gachaWeight,
      maxOffer: Math.round(d.p * 50 * ((d.type === 'wpn' || d.type === 'arm' || d.type === 'acc') && !d.noEnhance ? 2 : 1))
    }))
    .sort((a, b) => b.maxOffer - a.maxOffer)
    .slice(0, 10);

  // 4. 潘朵拉黑市「祝福裝備」倒掛（lo * p < floor(p*0.3)*10）
  const pandoraBlessArb = [];
  for (const [id, d] of Object.entries(DB.items)) {
    if (!d || d.relic || d.isArrow || !(d.p > 0)) continue;
    if (!(d.type === 'wpn' || d.type === 'arm' || d.type === 'acc')) continue;
    const w = Math.floor(Number(d.gachaWeight) || 0);
    if (w <= 0) continue;
    const lo = w === 1 ? 11 : Math.max(1, 11 - 0.1 * w);
    const minMarketPrice = Math.max(1, Math.round(d.p * lo));
    const blessSell = Math.floor(d.p * 0.3) * 10;
    if (blessSell > minMarketPrice) {
      pandoraBlessArb.push({ id, name: d.n, p: d.p, w, lo: +lo.toFixed(2), minMarketPrice, blessSell, maxProfit: blessSell - minMarketPrice });
    }
  }
  pandoraBlessArb.sort((a, b) => b.maxProfit - a.maxProfit);

  // 5. 碧恩屬性賦予 × 祝福高價武器賣店套利檢查
  // 期望耗費 1/0.07 = 14.286 張屬性卷（賣店價值 30,000 × 14.286 = 428,571；商店定價 100,000 × 14.286 = 1,428,571）
  const attrCostSellBasis = Math.round((1 / 0.07) * 30000);
  const attrCostBaseBasis = Math.round((1 / 0.07) * 100000);
  const attrBlessFlipList = Object.entries(DB.items)
    .filter(([, d]) => d && d.type === 'wpn' && !d.relic && !d.isArrow && (d.p || 0) >= 50000)
    .map(([id, d]) => {
      const sellBless = Math.floor(d.p * 0.3) * 10;
      const sellBlessAttr = itemInstanceSellPrice(DB, { id, bless: true, attr: 'fr1' });
      // 白裝與祝福兩種底都要檢查，取獲利較高者
      const delta = Math.max(sellBlessAttr - sellBless, itemInstanceSellPrice(DB, { id, attr: 'fr1' }) - baseSellPrice(DB, id));
      return {
        id, name: d.n, p: d.p, sellBless, sellBlessAttr,
        netGainVsSellBasis: delta - attrCostSellBasis,
        netGainVsBaseBasis: delta - attrCostBaseBasis
      };
    })
    .filter((x) => x.netGainVsBaseBasis > 0)
    .sort((a, b) => b.netGainVsBaseBasis - a.netGainVsBaseBasis);

  // 6. 30 天 / 365 天 24 小時終局掛機數值與存檔邊界模擬
  const refCurves = [
    { label: '終局單刷（傲慢 91-100F 一般）', curve: moduleA.mapCurves.find((c) => c.mapId === 'pride_91_100' && c.worldMode === 'normal') },
    { label: '席琳單刷（傲慢 91-100F 席琳）', curve: moduleA.mapCurves.find((c) => c.mapId === 'pride_91_100' && c.worldMode === 'sherine' && c.partyMult === 1) },
    { label: '席琳滿隊（傲慢 91-100F 8人）', curve: moduleA.mapCurves.find((c) => c.mapId === 'pride_91_100' && c.partyMult === 8) },
    { label: '極限瘋狂席琳（日出北 8人）', curve: moduleA.mapCurves.find((c) => c.mapId === 'sunrise_north' && c.worldMode === 'sherineMad') }
  ];

  const I32_MAX = 2147483647;
  const BILLION_CAP = 999999999;
  const longRunProjections = refCurves.map(({ label, curve }) => {
    const hNet = Math.max(0, curve.netTotalPerHour);
    const hExp = curve.expPerHour;
    const hKills = curve.killsPerHour;
    // 卷軸最大堆疊量（以每殺 0.03 捲估計終局常見堆疊）
    const g30 = hNet * 24 * 30;
    const g365 = hNet * 24 * 365;
    const exp30 = hExp * 24 * 30;
    const exp365 = hExp * 24 * 365;
    const kills365 = hKills * 24 * 365;
    return {
      label,
      netPerHour: hNet,
      gold30d: g30,
      gold365d: g365,
      exceeds1B_30d: g30 > BILLION_CAP,
      exceedsI32_30d: g30 > I32_MAX,
      exceedsI32_365d: g365 > I32_MAX,
      exceedsSafeInt_365d: g365 > Number.MAX_SAFE_INTEGER,
      exp30d: exp30,
      exp365d: exp365,
      kills365d: kills365,
      estMaxStack365d: Math.round(kills365 * 0.05) // 例如高掉率素材/寶石堆疊
    };
  });

  // 7. SIG1 存檔體積與 localStorage 5MB 配額推估（基於 .testdata/ 真實基線）
  const sampleSave = moduleA.realSavesAudit[0] || { saveSizeKB: 842.4, clanSizeKB: 702.4, whSizeKB: 83.8, playerSizeKB: 53.5, npcMembershipsCount: 4807 };
  const bytesPerNpcMembership = sampleSave.npcMembershipsCount > 0 ? (sampleSave.clanSizeKB * 1024) / sampleSave.npcMembershipsCount : 150;
  const maxClanMemberships = 10000; // js/25-clan-system.js:324 slice(0, 10000)
  const projectedMaxClanKB = +((maxClanMemberships * bytesPerNpcMembership) / 1024).toFixed(1);
  // 假設 7 格存檔 + 共用倉庫 + 共用血盟（單檔匯出會內嵌 clanState，localStorage 則分 key 儲存，但 LZ 壓縮未消化時會有原文字串倍增）
  const saveBloatAnalysis = {
    currentAvgSingleExportKB: +(moduleA.realSavesAudit.reduce((s, r) => s + r.saveSizeKB, 0) / Math.max(1, moduleA.realSavesAudit.length)).toFixed(1),
    currentClanStateKB: sampleSave.clanSizeKB,
    currentNpcMemberships: sampleSave.npcMembershipsCount,
    clanMembershipCap: maxClanMemberships,
    bytesPerMembership: Math.round(bytesPerNpcMembership),
    projectedMaxClanKB,
    projectedSingleExportAtCapKB: +(projectedMaxClanKB + sampleSave.whSizeKB + sampleSave.playerSizeKB).toFixed(1),
    safari5MBQuotaRisk: projectedMaxClanKB > 1000 ? '高（達 10,000 筆上限時單份血盟資料即達 ~1.5MB，疊加 16 存檔位與壓縮暫存易觸及 5MB 配額）' : '中'
  };

  return {
    shopInversions,
    craftShopArb,
    craftValueJumpsTop10: craftValueJumps.slice(0, 10),
    goldWandererShopArbCount: goldWandererShopArb.length,
    goldWandererShopArbTop10: goldWandererShopArb.slice(0, 10),
    goldWandererTopPayouts,
    pandoraBlessArbCount: pandoraBlessArb.length,
    pandoraBlessArbTop8: pandoraBlessArb.slice(0, 8),
    attrBlessFlipCount: attrBlessFlipList.length,
    attrBlessFlipTop8: attrBlessFlipList.slice(0, 8),
    longRunProjections,
    saveBloatAnalysis
  };
}

// ── 終端報表印製 ──────────────────────────────────────────────────────────────
function fmt(n) {
  if (n == null || !Number.isFinite(n)) return '∞';
  return Math.round(n).toLocaleString('en-US');
}

function printReport(res) {
  console.log('================================================================================');
  console.log(`《放置天堂 v5.0.3》全遊戲經濟壓力測試報表  |  Trials=${TRIALS}  Seed=${SEED}`);
  console.log('================================================================================\n');

  console.log('【模組 A-1】全階段放置掛機時薪與消耗曲線（單位：金幣／小時）');
  console.log('階段                     | 地圖               | 殺/時 | 現金時薪   | 掉寶變現   | 水+增益耗 | 淨時薪(含掉寶)');
  console.log('-------------------------+--------------------+-------+------------+------------+-----------+---------------');
  for (const r of res.moduleA.mapCurves) {
    console.log(
      `${r.stage.padEnd(22)} | ${r.mapName.padEnd(16)} | ${String(r.killsPerHour).padStart(5)} | ` +
      `${fmt(r.goldPerHour).padStart(10)} | ${fmt(r.dropSellPerHour).padStart(10)} | ${fmt(r.totalCostPerHour).padStart(9)} | ${fmt(r.netTotalPerHour).padStart(13)}`
    );
  }

  console.log('\n【模組 A-2】.testdata/ 7 份真實存檔體檢與龍之谷離線早停歸因');
  console.log('格 | 職業     | Lv | 現金金幣          | 背包賣值   | AC/DR/MR   | 藥水/門檻/自動買 | 席琳/PVP/瞬移 | 存檔KB | 瓶頸診斷');
  console.log('---+----------+----+-------------------+------------+------------+------------------+---------------+--------+---------');
  for (const s of res.moduleA.realSavesAudit) {
    console.log(
      `S${s.slot} | ${s.cls.padEnd(8)} | ${s.lv} | ${fmt(s.gold).padStart(17)} | ${fmt(s.invSellVal).padStart(10)} | ` +
      `${String(s.ac).padStart(4)}/${String(s.dr).padStart(2)}/${String(s.mr).padStart(3)} | ` +
      `${s.setPot.replace('potion_', '').padEnd(6)} ${String(s.setHpPot).padStart(2)}% ${s.setAutoBuyPot ? '買Y' : '買N'} (庫${s.healPotStock}) | ` +
      `${s.sherineWorld ? '席Y' : '席N'}/${s.pvpOn ? 'PY' : 'PN'}/${s.setTeleport ? '瞬Y' : '瞬N'}  | ${String(s.saveSizeKB).padStart(6)} | ${s.riskFlags.slice(0, 2).join('；')}`
    );
  }

  console.log('\n【模組 B-1】2D 討伐殿堂 10 王單王急襲 ROI 與 60 枚印記兌換成本');
  console.log('王名       | CD分 | 1×門票  | 8次封頂    | 均掉金  | 英雄SSS單刷EV | 英雄SSS滿隊EV | 1×門票ROI(單/8) | 60印記(SSS3誓/全急襲1天)');
  console.log('-----------+------+---------+------------+---------+---------------+---------------+-----------------+-------------------------');
  for (const b of res.moduleB.singleBosses) {
    console.log(
      `${b.name.padEnd(8)} | ${String(b.cooldownMin).padStart(4)} | ${fmt(b.baseTicket).padStart(7)} | ${fmt(b.rushTicketMax).padStart(10)} | ` +
      `${fmt(b.avgGold).padStart(7)} | ${fmt(b.avgGold + b.heroSoloSSSDropEv).padStart(13)} | ${fmt(b.avgGold + b.heroParty8SSSDropEv).padStart(13)} | ` +
      `${(b.roi1stTicketHeroSoloPct + '%').padStart(7)} / ${(b.roi1stTicketHero8Pct + '%').padStart(7)} | ${b.runs60.heroSSS_3oath_pb}場 (${b.freeHours60_heroSSS}h免費 / ${fmt(b.rushAllInOneDayCost)}金)`
    );
  }

  console.log('\n【模組 B-2】連戰試煉 ROI（三王／六王／四龍）');
  for (const r of res.moduleB.rushTrials) {
    console.log(
      `  ${r.name}（${r.bossCount}王，CD ${r.cooldownMin}分）| 1×門票 ${fmt(r.baseTicket)} → 封頂 ${fmt(r.rushTicketMax)} | ` +
      `純金 ${fmt(r.totalGold)} | 英雄SSS單刷總EV ${fmt(r.totalGold + r.totalHeroSoloDropEv)} (ROI ${r.roi1stTicketSoloPct}%) | ` +
      `8人總EV ${fmt(r.totalGold + r.totalHero8DropEv)} (ROI ${r.roi1stTicket8Pct}%) | 全通3誓約 ${r.sigilsHero3Oath}枚 (${fmt(r.goldPerSigil1stTicket)}金/枚)`
    );
  }

  console.log('\n【模組 B-3】傲慢之塔（固定門票 150,000 金，無每日翻倍！）各層撤離收益曲線');
  console.log('撤離層 | 掉寶倍率 | 累積固定獎金 | 累積總現金 | 扣門票淨現金 | 純現金ROI | 含掉寶單刷淨利');
  console.log('-------+----------+--------------+------------+--------------+-----------+---------------');
  for (const f of res.moduleB.toiExtractCurve) {
    console.log(
      `F${f.stopFloor} ${f.floorLabel.padEnd(4)} | ${(f.rareMult + '×').padStart(8)} | ${fmt(f.cumFixedGold).padStart(12)} | ` +
      `${fmt(f.totalCash).padStart(10)} | ${fmt(f.netCashAfterTicket).padStart(12)} | ${(f.cashRoiPct + '%').padStart(9)} | ${fmt(f.netSoloAfterTicket).padStart(14)}`
    );
  }
  console.log('  [蒙地卡羅風險壓測，各情境最佳撤離層]：');
  for (const sc of res.moduleB.toiMonteCarlo) {
    const f4 = sc.byTarget[3];
    const f7 = sc.byTarget[6];
    console.log(
      `    ${sc.scenario.padEnd(26)} → 最佳撤離：${sc.bestStopFloor}（淨現金 ${fmt(sc.bestNetCash)}）| ` +
      `拼100F存活 ${f7.survivalPct}% 淨現金 ${fmt(f7.evNetCash)} (ROI ${f7.cashRoiPct}%) vs 71F撤離 存活 ${f4.survivalPct}% 淨現金 ${fmt(f4.evNetCash)}`
    );
  }

  console.log(`\n【模組 C】核心金幣黑洞強化蒙地卡羅壓測（${TRIALS} 次模擬 vs 馬可夫鏈理論驗算）`);
  console.log('目標方案                          | 期望成本      | 中位數(P50)   | 非酋(P90)     | 理論誤差 | 均爆裝 | 終局單刷(h) | 滿隊(h)');
  console.log('----------------------------------+---------------+---------------+---------------+----------+--------+-------------+--------');
  for (const p of res.moduleC.enhancePlans) {
    console.log(
      `${p.label.padEnd(32)} | ${fmt(p.meanGold).padStart(13)} | ${fmt(p.p50Gold).padStart(13)} | ${fmt(p.p90Gold).padStart(13)} | ` +
      `${((p.mcErrPct >= 0 ? '+' : '') + p.mcErrPct + '%').padStart(8)} | ${String(p.meanBreaks).padStart(6)} | ${String(p.hoursEndgameSherineSolo).padStart(11)} | ${String(p.hoursEndgameParty8).padStart(7)}`
    );
  }
  console.log(
    `  [碧恩屬性賦予] 0→5階：均 ${res.moduleC.attrSummary.toTier5.meanScrolls} 張（P90=${res.moduleC.attrSummary.toTier5.p90Scrolls}張，均 ${fmt(res.moduleC.attrSummary.toTier5.meanGoldAt100k)} 金）；` +
    `5階附加1★魔法：均 ${res.moduleC.attrSummary.toMagic1Star.meanScrolls} 張（P90=${res.moduleC.attrSummary.toMagic1Star.p90Scrolls}張，均 ${fmt(res.moduleC.attrSummary.toMagic1Star.meanGoldAt100k)} 金）`
  );

  console.log('\n【模組 D】套利掃描、價格倒掛與 30 天／365 天數值及存檔邊界健檢');
  console.log(`  1. 商店直買賣店倒掛（含攻城 8 折）：${res.moduleD.shopInversions.length} 件`);
  console.log(`  2. 商店全買原料→製作賣店（含 10% 祝福）：${res.moduleD.craftShopArb.length} 件`);
  console.log(`  3. 安全區「金幣收購 NPC」與商店常駐池重疊套利：${res.moduleD.goldWandererShopArbCount} 件（最高單筆 ${res.moduleD.goldWandererShopArbTop10[0]?.name} 店價 ${fmt(res.moduleD.goldWandererShopArbTop10[0]?.shopPrice)} → 最高收購 ${fmt(res.moduleD.goldWandererShopArbTop10[0]?.maxOffer)} 金）`);
  console.log(`  4. 潘朵拉黑市「祝福裝備」倒掛（lo*p < 3.0*p）：${res.moduleD.pandoraBlessArbCount} 件（最高單件差價 ${fmt(res.moduleD.pandoraBlessArbTop8[0]?.maxProfit)} 金）`);
  console.log(`  5. 碧恩 1 階屬性做在白裝／祝福武器上賣店正利潤：${res.moduleD.attrBlessFlipCount} 把（最高 ${res.moduleD.attrBlessFlipTop8[0]?.name} 賣價 ${fmt(res.moduleD.attrBlessFlipTop8[0]?.sellBless)} → ${fmt(res.moduleD.attrBlessFlipTop8[0]?.sellBlessAttr)} 金）`);
  console.log('  6. 連續 30 天 / 365 天 24h 掛機累積模擬：');
  for (const lr of res.moduleD.longRunProjections) {
    console.log(
      `     ${lr.label.padEnd(28)} | 30天=${fmt(lr.gold30d).padStart(14)}金 ${lr.exceedsI32_30d ? '(超Int32!)' : '         '} | ` +
      `365天=${fmt(lr.gold365d).padStart(16)}金 ${lr.exceedsI32_365d ? '(超Int32!)' : ''} | 365天估算堆疊=${fmt(lr.estMaxStack365d)}`
    );
  }
  const sb = res.moduleD.saveBloatAnalysis;
  console.log(
    `  7. SIG1 存檔體積膨脹：現行均 ${sb.currentAvgSingleExportKB}KB（其中 clanState.npcWorlds 佔 ${sb.currentClanStateKB}KB / ${sb.currentNpcMemberships} 筆），` +
    `達 ${sb.clanMembershipCap} 筆上限時單份血盟將膨脹至 ${sb.projectedMaxClanKB}KB（單檔匯出約 ${sb.projectedSingleExportAtCapKB}KB）`
  );
}

// ── 主入口 ────────────────────────────────────────────────────────────────────
const env = loadGameEnvironment();
const rng = createRng(SEED);
const moduleA = runModuleA(env);

// 供模組 C 換算掛機小時數的基準時薪
const lateSolo = moduleA.mapCurves.find((c) => c.mapId === 'fire_dragon')?.netTotalPerHour || 300000;
const endgameSherineSolo = moduleA.mapCurves.find((c) => c.mapId === 'pride_91_100' && c.worldMode === 'sherine' && c.partyMult === 1)?.netTotalPerHour || 1500000;
const endgameParty8 = moduleA.mapCurves.find((c) => c.mapId === 'pride_91_100' && c.partyMult === 8)?.netTotalPerHour || 15000000;

const moduleB = runModuleB(env, rng);
const moduleC = runModuleC(env, rng, { lateSolo, endgameSherineSolo, endgameParty8 });
const moduleD = runModuleD(env, moduleA);

const output = {
  meta: {
    trials: TRIALS,
    seed: SEED,
    dbCounts: {
      items: Object.keys(env.DB.items).length,
      mobs: Object.keys(env.DB.mobs).length,
      maps: Object.keys(env.DB.maps).length,
      mobDrops: Object.keys(env.CFG.MOB_DROPS).length,
      craftNpcs: Object.keys(env.CRAFT_RECIPES).length
    }
  },
  moduleA,
  moduleB,
  moduleC,
  moduleD
};

if (JSON_OUT) {
  console.log(JSON.stringify(output, null, 2));
} else {
  printReport(output);
}
