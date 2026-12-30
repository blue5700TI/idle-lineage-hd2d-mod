/**
 * scripts/verify-endless-split-defense.mjs
 *
 * v6.0.0 硬性發版驗收：30 組同種子配對測試（分兵 vs. 集中）＋真實存檔校準
 * - 固定條件：相同裝備、技能、消耗品、敵軍配置、主角自動戰鬥設定與波間選擇（固定選修復城防）
 * - 唯一變數：傭兵部署（balanced 3/3/1 或 1/1/1 vs. concentrated 全集中中央守護塔）
 * - 嚴格門檻：
 *   1. 7 傭兵：分兵組通過波數中位數 >= 集中組 × 1.20（+20%）
 *   2. 3 傭兵：分兵組通過波數中位數 >= 集中組 × 1.10（+10%）
 *   3. 配對勝率：各組至少 70% 測次由分兵配置勝出
 *   4. 前 5 波攻城手塔傷：分兵組累計攻城手塔傷至少降低 25%
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const maps = require(join(ROOT, 'rpg/map-prototype.js'));
const iso = require(join(ROOT, 'rpg/iso-math.js'));
const combat = require(join(ROOT, 'rpg/rpg-combat.js'));
const bossHall = require(join(ROOT, 'rpg/rpg-boss-hall.js'));
const siegeApi = require(join(ROOT, 'rpg/rpg-siege-defense.js'));

function makeStandardRoster(mercCount) {
    const full = [
        { uid: 'merc_knight', stableId: 'merc_knight', kind: 'merc', cls: 'knight', name: '血盟騎士', lv: 82, mhp: 4200, hp: 4200, ac: -75, dr: 18, meleeDmg: 56, meleeHit: 82 },
        { uid: 'merc_elf', stableId: 'merc_elf', kind: 'merc', cls: 'elf', name: '精靈神射', lv: 82, mhp: 2900, hp: 2900, ac: -62, dr: 12, rangedDmg: 58, rangedHit: 86, attackKind: 'ranged', atkRange: 6.2 },
        { uid: 'merc_mage', stableId: 'merc_mage', kind: 'merc', cls: 'mage', name: '大法師', lv: 82, mhp: 2500, hp: 2500, ac: -55, dr: 10, magicDmg: 62, attackKind: 'mage', atkRange: 5.5, canHeal: true, healPower: 380 },
        { uid: 'merc_de', stableId: 'merc_de', kind: 'merc', cls: 'darkelf', name: '暗影刺客', lv: 82, mhp: 3200, hp: 3200, ac: -68, dr: 14, meleeDmg: 64, meleeHit: 84 },
        { uid: 'merc_dk', stableId: 'merc_dk', kind: 'merc', cls: 'dragonknight', name: '屠龍騎士', lv: 82, mhp: 3600, hp: 3600, ac: -70, dr: 15, meleeDmg: 62, meleeHit: 82 },
        { uid: 'merc_war', stableId: 'merc_war', kind: 'merc', cls: 'warrior', name: '狂戰士', lv: 82, mhp: 4600, hp: 4600, ac: -72, dr: 18, meleeDmg: 60, meleeHit: 82 },
        { uid: 'merc_ill', stableId: 'merc_ill', kind: 'merc', cls: 'illusionist', name: '幻術師', lv: 82, mhp: 2600, hp: 2600, ac: -58, dr: 11, magicDmg: 58, attackKind: 'mage', atkRange: 5.2 }
    ];
    return full.slice(0, mercCount).map((m) => Object.assign({}, m));
}

function runSingleTrial({ seed, mercCount, preset, difficulty = 'authentic', maxSimSec = 1500, playerStatsOverride = null, companionsOverride = null }) {
    const siegeMap = maps.createBossHallArena('kent_siege', seed);
    const eng = combat.createCombatEngine({
        map: siegeMap,
        iso,
        bossHall,
        siegeApi,
        runtime: null,
        bossHallConfig: {
            bossId: 'kent_siege',
            difficulty,
            formalMode: false,
            siegeVariant: 'endless',
            siegeDeploymentPreset: preset
        },
        seed,
        playerStats: playerStatsOverride || {
            name: '亞丁王族',
            cls: 'royal',
            lv: 84,
            mhp: 5800,
            mmp: 1400,
            ac: -82,
            dr: 22,
            wpnDmgS: 38,
            wpnDmgL: 42,
            meleeDmg: 56,
            meleeHit: 88,
            potions: 999,
            potHealAmount: 95,
            autoPotPct: 68
        }
    });
    eng.setCompanions(companionsOverride ? companionsOverride.map((c) => Object.assign({}, c)) : makeStandardRoster(mercCount));
    eng.spawnMobs();
    eng.setAutoCombat(true);

    const maxSteps = Math.ceil((maxSimSec * 1000) / 50);
    let finalReport = null;
    for (let s = 0; s < maxSteps; s++) {
        eng.advance(50);
        const evs = eng.drainEvents();
        for (const ev of evs) {
            if (ev.type === 'siege_intermission_open') {
                // 固定相同波間策略：一律修復城防
                eng.chooseSiegeIntermission('repair');
            } else if (ev.type === 'boss_hall_failed' || ev.type === 'boss_hall_cleared') {
                finalReport = ev.report;
            }
        }
        if (finalReport) break;
    }

    const st = eng.getSiegeState();
    const sum = (finalReport && finalReport.siegeSummary) || {};
    return {
        wavesCleared: sum.wavesCleared != null ? sum.wavesCleared : (st ? st.wavesCleared : 0),
        towerHpPct: st && st.tower ? st.tower.hpPct : 0,
        artilleryTowerDmg: sum.artilleryTowerDmg != null ? sum.artilleryTowerDmg : (st ? st.artilleryTowerDmg : 0),
        first5ArtilleryTowerDmg: sum.first5ArtilleryTowerDmg != null ? sum.first5ArtilleryTowerDmg : (st ? st.first5ArtilleryTowerDmg : 0),
        sapperTowerDmg: sum.sapperTowerDmg != null ? sum.sapperTowerDmg : (st ? st.sapperTowerDmg : 0),
        sappersExploded: (sum.laneStats && sum.laneStats.tower) ? (sum.laneStats.tower.sappersExploded || 0) : 0,
        simSec: +(eng.state.simTimeSec).toFixed(1),
        failReason: sum.failReason || (finalReport ? 'settled' : 'timeout')
    };
}

function median(arr) {
    const a = arr.slice().sort((x, y) => x - y);
    const mid = Math.floor(a.length / 2);
    return a.length % 2 === 1 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function mean(arr) {
    return arr.reduce((s, v) => s + v, 0) / Math.max(1, arr.length);
}

export function evaluatePairedCohort(mercCount, sampleCount = 30, baseSeed = 60000, customOpts = null) {
    const splitWaves = [];
    const concWaves = [];
    const splitF5 = [];
    const concF5 = [];
    let splitWinsStrict = 0;
    let splitWinsWithTiebreak = 0;
    let ties = 0;
    let splitTimeouts = 0;
    let splitPlayerDeaths = 0;
    const simSecs = [];

    for (let i = 0; i < sampleCount; i++) {
        const seed = baseSeed + mercCount * 100 + i;
        const extra = customOpts || {};
        const rSplit = runSingleTrial({ seed, mercCount, preset: 'balanced', playerStatsOverride: extra.playerStats, companionsOverride: extra.companions });
        const rConc = runSingleTrial({ seed, mercCount, preset: 'concentrated', playerStatsOverride: extra.playerStats, companionsOverride: extra.companions });
        splitWaves.push(rSplit.wavesCleared);
        concWaves.push(rConc.wavesCleared);
        splitF5.push(rSplit.first5ArtilleryTowerDmg);
        concF5.push(rConc.first5ArtilleryTowerDmg);
        simSecs.push(rSplit.simSec);
        if (rSplit.failReason === 'timeout') splitTimeouts++;
        if (rSplit.failReason === 'player_dead') splitPlayerDeaths++;

        if (rSplit.wavesCleared > rConc.wavesCleared) {
            splitWinsStrict++;
            splitWinsWithTiebreak++;
        } else if (rSplit.wavesCleared === rConc.wavesCleared) {
            ties++;
            if (rSplit.first5ArtilleryTowerDmg < rConc.first5ArtilleryTowerDmg || rSplit.simSec > rConc.simSec) {
                splitWinsWithTiebreak++;
            }
        }
    }

    const medSplit = median(splitWaves);
    const medConc = median(concWaves);
    const waveLiftPct = medConc > 0 ? ((medSplit - medConc) / medConc) * 100 : (medSplit > 0 ? 100 : 0);
    const avgSplitF5 = mean(splitF5);
    const avgConcF5 = mean(concF5);
    const artReductionPct = avgConcF5 > 0 ? ((avgConcF5 - avgSplitF5) / avgConcF5) * 100 : 0;
    const strictWinRatePct = (splitWinsStrict / sampleCount) * 100;
    const pairedWinRatePct = (splitWinsWithTiebreak / sampleCount) * 100;

    return {
        mercCount,
        sampleCount,
        medSplit,
        medConc,
        meanSplit: +mean(splitWaves).toFixed(2),
        meanConc: +mean(concWaves).toFixed(2),
        waveLiftPct: +waveLiftPct.toFixed(1),
        strictWinRatePct: +strictWinRatePct.toFixed(1),
        pairedWinRatePct: +pairedWinRatePct.toFixed(1),
        ties,
        splitTimeouts,
        splitPlayerDeaths,
        avgSplitF5: Math.round(avgSplitF5),
        avgConcF5: Math.round(avgConcF5),
        artReductionPct: +artReductionPct.toFixed(1),
        avgSimSec: +mean(simSecs).toFixed(1)
    };
}

// P1-4 + P1-C：若本機安裝 .testdata/ 真實存檔，直接透過正式 MOD_RPG_DATA.readSandboxPlayerPreset / readCompanionsFromPlayer 轉換（零推估、零手工 DR 下限）
export function evaluateRealSaveCalibration(sampleCount = 10) {
    const tdDir = join(ROOT, '.testdata');
    if (!existsSync(tdDir)) return null;
    const files = readdirSync(tdDir).filter((f) => f.endsWith('.json')).sort();
    const saves = [];
    for (const f of files) {
        try {
            const raw = readFileSync(join(tdDir, f), 'utf8');
            const b = raw.indexOf('{');
            if (b < 0) continue;
            const parsed = JSON.parse(raw.slice(b));
            const p = parsed.p || parsed.player;
            const m = f.match(/slot(\d+)/i);
            if (p && p.cls && m) {
                saves.push({ slot: Number(m[1]), p });
            }
        } catch (e) {}
    }
    if (saves.length < 4) return null;

    const vmCtx = {
        console: { log: () => {}, warn: () => {}, error: () => {} },
        Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Map, Set, Error, TypeError, RangeError, parseInt, parseFloat, isNaN, isFinite,
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
        window: null,
        globalThis: null
    };
    vmCtx.window = vmCtx;
    vmCtx.globalThis = vmCtx;
    vm.createContext(vmCtx);
    vm.runInContext(readFileSync(join(ROOT, 'js/00-data.js'), 'utf8'), vmCtx);
    vm.runInContext(readFileSync(join(ROOT, 'rpg/rpg-scene-data.js'), 'utf8'), vmCtx);

    const buildRealParty = (mainSlot, mercSlots) => {
        const main = saves.find((s) => s.slot === mainSlot) || saves[0];
        const pClone = JSON.parse(JSON.stringify(main.p));
        pClone.allies = mercSlots
            .map((sl) => saves.find((s) => s.slot === sl))
            .filter(Boolean)
            .map((ms) => {
                const a = JSON.parse(JSON.stringify(ms.p));
                a._slot = ms.slot;
                a._allyName = a.name || ('槽' + ms.slot);
                return a;
            });
        vmCtx.player = pClone;
        const ps = vmCtx.MOD_RPG_DATA.readSandboxPlayerPreset('lv80');
        const comps = vmCtx.MOD_RPG_DATA.readCompanionsFromPlayer();
        return { playerStats: ps, companions: comps };
    };

    const royalSave = saves.find((s) => s.p.cls === 'royal') || saves[0];
    const royalMercSlots = saves.filter((s) => s.slot !== royalSave.slot).slice(0, 6).map((s) => s.slot);
    const partyRoyal = buildRealParty(royalSave.slot, royalMercSlots);
    const resRoyal6 = evaluatePairedCohort(partyRoyal.companions.length, sampleCount, 64000, partyRoyal);

    const darkSave = saves.find((s) => s.p.cls === 'dark') || saves[saves.length - 1];
    // 黑妖實戰組隊（騎士前排＋法師＋妖精，符合正常玩家 3 傭兵編組）
    const preferDarkOrder = [3, 1, 2, 5, 4, 6];
    const darkMercSlots = preferDarkOrder.filter((sl) => sl !== darkSave.slot && saves.some((s) => s.slot === sl)).slice(0, 3);
    const partyDark = buildRealParty(darkSave.slot, darkMercSlots);
    const resDark3 = evaluatePairedCohort(partyDark.companions.length, sampleCount, 65000, partyDark);

    const knightSave = saves.find((s) => s.p.cls === 'knight');
    let resKnight3 = null;
    if (knightSave) {
        const kMercSlots = [1, 2, 7, 5, 6].filter((sl) => sl !== knightSave.slot && saves.some((s) => s.slot === sl)).slice(0, 3);
        const partyKnight = buildRealParty(knightSave.slot, kMercSlots);
        resKnight3 = evaluatePairedCohort(partyKnight.companions.length, sampleCount, 66000, partyKnight);
    }

    return { royal6: resRoyal6, dark3: resDark3, knight3: resKnight3 };
}

if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) {
    const n = Number(process.argv[2]) || 30;
    const t0 = Date.now();
    const res7 = evaluatePairedCohort(7, n, 60000);
    const res3 = evaluatePairedCohort(3, n, 61000);
    console.log('=== v6.0.1 無盡守城分兵配對測試（N=' + n + '，maxSimSec=1500s）===');
    console.log('7 傭兵 (3/3/1 vs 0/0/7):', JSON.stringify(res7));
    console.log('3 傭兵 (1/1/1 vs 0/0/3):', JSON.stringify(res3));
    const realCal = evaluateRealSaveCalibration(Math.min(10, n));
    let okReal = true;
    if (realCal) {
        console.log('=== .testdata/ 正式轉換真實存檔校準（N=' + Math.min(10, n) + '）===');
        console.log('槽 4 王族＋6 傭兵:', JSON.stringify(realCal.royal6));
        console.log('槽 7 黑妖＋3 傭兵:', JSON.stringify(realCal.dark3));
        if (realCal.knight3) console.log('槽 3 騎士＋3 傭兵:', JSON.stringify(realCal.knight3));
        const okRealRoyal = realCal.royal6.waveLiftPct >= 20 && realCal.royal6.strictWinRatePct >= 70;
        const okRealDark = realCal.dark3.waveLiftPct >= 10 && realCal.dark3.pairedWinRatePct >= 70 && realCal.dark3.artReductionPct >= 25;
        const okRealKnight = !realCal.knight3 || (realCal.knight3.waveLiftPct >= 10 && realCal.knight3.strictWinRatePct >= 70);
        okReal = okRealRoyal && okRealDark && okRealKnight;
        console.log('真實存檔門檻:', JSON.stringify({ okRealRoyal, okRealDark, okRealKnight }));
    }
    console.log('耗時:', ((Date.now() - t0) / 1000).toFixed(1) + 's');

    const ok7Wave = res7.waveLiftPct >= 20;
    const ok3Wave = res3.waveLiftPct >= 10;
    const ok7Win = res7.strictWinRatePct >= 70;
    const ok3Win = res3.strictWinRatePct >= 70;
    const ok7Art = res7.artReductionPct >= 25;
    const ok3Art = res3.artReductionPct >= 25;
    console.log('門檻檢核:', JSON.stringify({ ok7Wave, ok3Wave, ok7Win, ok3Win, ok7Art, ok3Art, okReal }));
    if (!(ok7Wave && ok3Wave && ok7Win && ok3Win && ok7Art && ok3Art && okReal)) {
        process.exitCode = 1;
    }
}
