import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

const SHELL = require(path.join(ROOT, 'mod/mod-shell-integrate.js'));
const BOSS_HALL = require(path.join(ROOT, 'rpg/rpg-boss-hall.js'));

function makeMemStorage(init = {}) {
    const map = new Map(Object.entries(init));
    let setCalls = 0;
    let removeCalls = 0;
    return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { setCalls++; map.set(String(k), String(v)); },
        removeItem(k) { removeCalls++; map.delete(String(k)); },
        stats() { return { setCalls, removeCalls }; }
    };
}

test('v4.7.0：computeBossHallBridgeSummary 嚴格純唯讀零寫入，遇舊帳本也不遷移', () => {
    const legacy = {
        bosses: {
            blackelder: { lastFormalClearAt: 1000000, formalClears: 3 }
        },
        rushes: {}
    };
    const store = makeMemStorage({
        [BOSS_HALL.LEDGER_STORAGE_KEY]: JSON.stringify(legacy)
    });
    const ledger = BOSS_HALL.createBossHallLedger(store, 's4_royal');
    const nowMs = 1000000 + 60 * 1000;
    const p = {
        cls: 'royal',
        name: '王族',
        modBossIntel: { baphomet: 1, dk: 1 },
        modBossSigils: { counts: { blackelder: 5, baphomet: 3 } }
    };

    const sum = SHELL.computeBossHallBridgeSummary({
        bossHallApi: BOSS_HALL,
        ledger,
        player: p,
        currentSlot: 4,
        nowMs
    });

    assert.equal(store.stats().setCalls, 0, '純唯讀彙總不可呼叫 setItem');
    assert.equal(store.stats().removeCalls, 0, '純唯讀彙總不可呼叫 removeItem');
    assert.equal(sum.hasPlayer, true);
    assert.equal(sum.totalIntel, 2);
    assert.equal(sum.totalSigils, 8);
    assert.equal(sum.badge.kind, 'intel', '有情報時優先顯示青金情報徽章');
    assert.equal(sum.badge.text, '情報 2');
    assert.equal(sum.badge.focusBossId, 'baphomet');
    assert.equal(sum.badge.focusHallMode, 'single');
    const baph = sum.bosses.find((b) => b.id === 'baphomet');
    assert.equal(baph.intelCount, 1);
    assert.equal(baph.statusText, '情報×1');
});

test('v4.7.0：computeBossHallBridgeSummary 徽章優先序（情報 > 連戰就緒 > 單王就緒 > 冷卻中）', () => {
    const nowMs = 10_000_000;
    const baseStore = makeMemStorage();
    const ledger = BOSS_HALL.createBossHallLedger(baseStore, 's1_hero');
    const pNoIntel = { cls: 'knight', name: '騎士', modBossIntel: {}, modBossSigils: { byBoss: {} } };

    const sRush = SHELL.computeBossHallBridgeSummary({
        bossHallApi: BOSS_HALL,
        ledger,
        player: pNoIntel,
        currentSlot: 1,
        nowMs
    });
    assert.equal(sRush.badge.kind, 'rush', '無情報且連戰就緒應亮連戰徽章');
    assert.equal(sRush.badge.focusHallMode, 'rush');
    assert.equal(sRush.readyRushCount, BOSS_HALL.BOSS_RUSH_ORDER.length);

    // 雙連戰都進入冷卻，僅單王就緒
    const rushCdLedger = {
        peekState() {
            return {
                bosses: {},
                rush: {
                    trio: { lastFormalClearAt: nowMs - 60_000 },
                    hexad: { lastFormalClearAt: nowMs - 60_000 }
                }
            };
        }
    };
    const sSingle = SHELL.computeBossHallBridgeSummary({
        bossHallApi: BOSS_HALL,
        ledger: rushCdLedger,
        player: pNoIntel,
        currentSlot: 1,
        nowMs
    });
    assert.equal(sSingle.badge.kind, 'ready');
    assert.equal(sSingle.readyRushCount, 0);
    assert.equal(sSingle.readyBossCount, BOSS_HALL.BOSS_ORDER.length);

    // 全部冷卻中
    const allCdBosses = {};
    for (const bid of BOSS_HALL.BOSS_ORDER) {
        allCdBosses[bid] = { lastFormalClearAt: nowMs - 10_000 };
    }
    const sAllCd = SHELL.computeBossHallBridgeSummary({
        bossHallApi: BOSS_HALL,
        ledger: {
            peekState() {
                return {
                    bosses: allCdBosses,
                    rush: {
                        trio: { lastFormalClearAt: nowMs - 10_000 },
                        hexad: { lastFormalClearAt: nowMs - 10_000 }
                    }
                };
            }
        },
        player: pNoIntel,
        currentSlot: 1,
        nowMs
    });
    assert.equal(sAllCd.badge.kind, 'cd');
    assert.equal(sAllCd.badge.text, '');
});

test('v4.7.0：scanAccountMercenarySlots 排除本尊槽、跨模式、空槽，並依戰力排序計算上限與掉寶倍率', () => {
    const pRoyal = {
        cls: 'royal',
        name: '藍王',
        classicMode: false,
        d: { cha: 45 },
        allies: [{ _slot: '2', _allyName: '黑妖二號', lv: 80 }]
    };
    const slotMap = {
        '1': { cls: 'knight', name: '騎士一號', lv: 82, classicMode: false, eq: { wpn: { id: 'wpn_dk_sword', en: 9 } } },
        '2': { cls: 'darkelf', name: '黑妖二號', lv: 80, classicMode: false, eq: { wpn: { id: 'wpn_claw', en: 8 } } },
        '3': { cls: 'elf', name: '經典妖精', lv: 90, classicMode: true, eq: {} },
        '4': pRoyal, // 本尊槽必須排除
        '5': { cls: 'mage', name: '法師五號', lv: 85, classicMode: false, eq: { wpn: { id: 'wpn_baph_staff', en: 9 } } },
        '6': { cls: 'dragonknight', name: '被借走龍騎', lv: 83, classicMode: false, eq: {} },
        '7': { cls: 'illusionist', name: '龍穴助戰幻術', lv: 81, classicMode: false, eq: {} },
        '8': null
    };

    const scan = SHELL.scanAccountMercenarySlots({
        player: pRoyal,
        currentSlot: 4,
        maxSlots: 16,
        readSlotPlayer: (s) => slotMap[s] || null,
        isHiredByOther: (s) => (s === '6' ? { employerName: '他角A' } : null),
        antharasHelpers: ['7'],
        dbItems: {
            wpn_dk_sword: { n: '真冥皇執行劍', dm: 35 },
            wpn_baph_staff: { n: '巴風特魔杖', dm: 24 },
            wpn_claw: { n: '破壞鋼爪', dm: 28 }
        }
    });

    assert.equal(scan.ok, true);
    assert.equal(scan.cap, 6, '王族魅力 45 應可帶 6 名傭兵');
    assert.equal(scan.activeCount, 1);
    assert.equal(scan.openSlots, 5);
    assert.equal(scan.dropMult, 2);
    assert.equal(scan.maxDropMult, 7);
    assert.equal(scan.availableCount, 2, '僅槽 1 與槽 5 為可招募');
    assert.ok(!scan.slots.some((s) => s.slot === '4'), '不可列出本尊槽');
    assert.ok(!scan.slots.some((s) => s.slot === '3'), '不可列出不同模式存檔');
    assert.equal(scan.slots[0].slot, '2', '已出戰傭兵置頂');
    assert.equal(scan.slots[1].slot, '5', '可用候選應依高等級高強化排序（Lv.85 優先於 Lv.82）');
    assert.equal(scan.slots[1].weaponText, '+9 巴風特魔杖');
    assert.equal(scan.slots.find((s) => s.slot === '6').status, 'hired_other');
    assert.equal(scan.slots.find((s) => s.slot === '7').status, 'antharas_helper');
});

test('v4.7.0：quickFillBestMercenaries 依戰力補滿至上限、不覆蓋已上陣、唯讀分頁嚴格拒寫', () => {
    const pRoyal = {
        cls: 'royal',
        name: '藍王',
        classicMode: false,
        d: { cha: 45 },
        allies: [{ _slot: '1', _allyName: '原本在隊', lv: 70 }]
    };
    const slotMap = {};
    for (let i = 1; i <= 10; i++) {
        if (i === 4) continue;
        slotMap[String(i)] = { cls: 'knight', name: '分身' + i, lv: 70 + i, classicMode: false, eq: {} };
    }

    // 唯讀分頁必須拒寫
    const blocked = SHELL.quickFillBestMercenaries({
        player: pRoyal,
        currentSlot: 4,
        readSlotPlayer: (s) => slotMap[s] || null,
        writerLock: {
            canWriteNow() {
                return { ok: false, reason: 'not_active_writer', message: '唯讀分頁不可寫入' };
            }
        }
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'not_active_writer');
    assert.equal(pRoyal.allies.length, 1, '唯讀拒寫不可改動 allies');

    // 正常寫入：王族魅力 45 上限 6，已有 1 名 → 應精準補 5 名最強（槽 10,9,8,7,6）
    let savedCnt = 0;
    let regCnt = 0;
    const filled = SHELL.quickFillBestMercenaries({
        player: pRoyal,
        currentSlot: 4,
        maxSlots: 16,
        readSlotPlayer: (s) => slotMap[s] || null,
        writerLock: { canWriteNow() { return { ok: true }; } },
        buildAllyFn: (s) => ({ _slot: String(s), _allyName: slotMap[s].name, lv: slotMap[s].lv }),
        saveGameFn: () => { savedCnt++; return true; },
        syncRegistryFn: () => { regCnt++; },
        updateUiFn: () => {},
        renderSquadFn: () => {},
        silentLog: true
    });

    assert.equal(filled.ok, true);
    assert.equal(filled.added.length, 5);
    assert.deepEqual(filled.added.map((x) => x.slot), ['10', '9', '8', '7', '6']);
    assert.equal(pRoyal.allies.length, 6);
    assert.equal(filled.dropMult, 7);
    assert.ok(savedCnt >= 1, '補編後必須落盤');
    assert.equal(regCnt, 1, '補編後必須同步僱傭註冊表');

    // 再次呼叫應安全回傳 alreadyFull
    const again = SHELL.quickFillBestMercenaries({
        player: pRoyal,
        currentSlot: 4,
        maxSlots: 16,
        readSlotPlayer: (s) => slotMap[s] || null,
        writerLock: { canWriteNow() { return { ok: true }; } },
        silentLog: true
    });
    assert.equal(again.ok, true);
    assert.equal(again.alreadyFull, true);
    assert.equal(again.added.length, 0);
});

test('v4.7.0：非王族上限 3 名限制與 quickToggleMercenarySlot 唯讀守門', () => {
    const pKnight = { cls: 'knight', name: '騎士', classicMode: false, d: { cha: 60 }, allies: [] };
    const slotMap = {
        '2': { cls: 'elf', name: '妖精2', lv: 80, classicMode: false, eq: {} },
        '3': { cls: 'mage', name: '法師3', lv: 82, classicMode: false, eq: {} },
        '4': { cls: 'darkelf', name: '黑妖4', lv: 85, classicMode: false, eq: {} },
        '5': { cls: 'royal', name: '王族5', lv: 88, classicMode: false, eq: {} }
    };
    const res = SHELL.quickFillBestMercenaries({
        player: pKnight,
        currentSlot: 1,
        maxSlots: 16,
        readSlotPlayer: (s) => slotMap[s] || null,
        writerLock: { canWriteNow() { return { ok: true }; } },
        buildAllyFn: (s) => ({ _slot: String(s), _allyName: slotMap[s].name, lv: slotMap[s].lv }),
        saveGameFn: () => true,
        syncRegistryFn: () => {},
        updateUiFn: () => {},
        renderSquadFn: () => {},
        silentLog: true
    });
    assert.equal(res.ok, true);
    assert.equal(res.cap, 3, '非王族即使魅力 60 也嚴格上限 3 名');
    assert.equal(pKnight.allies.length, 3);
    assert.deepEqual(res.added.map((x) => x.slot), ['5', '4', '3']);

    // 唯讀切換單槽應拒寫
    const roToggle = SHELL.quickToggleMercenarySlot('5', {
        player: pKnight,
        writerLock: { canWriteNow() { return { ok: false, reason: 'stale_tab_reload', message: '請先重整' }; } }
    });
    assert.equal(roToggle.ok, false);
    assert.equal(roToggle.reason, 'stale_tab_reload');
});

test('v4.7.0：rpg-scene 與 l1-window-manager 結構守門（直飛分頁＋隊伍招募分頁＋無 Emoji）', () => {
    const rpgSceneSrc = fs.readFileSync(path.join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    const hallModalSrc = fs.readFileSync(path.join(ROOT, 'rpg/rpg-scene-hall-modal.js'), 'utf8');
    const winMgrSrc = fs.readFileSync(path.join(ROOT, 'ui/l1-window-manager.js'), 'utf8');
    const dockSrc = fs.readFileSync(path.join(ROOT, 'ui/l1-dock.js'), 'utf8');

    assert.match(rpgSceneSrc, /initialHallMode/, 'rpg-scene.js 須支援 initialHallMode 直飛分頁');
    assert.match(rpgSceneSrc, /applyHallTargetOptions/, 'rpg-scene.js 已開啟狀態再次 open 也須切分頁');
    assert.match(hallModalSrc, /open\('community',\s*'recruit'\)/, '選王本尊列招募鈕須直達 community -> recruit');
    assert.match(winMgrSrc, /id:\s*'recruit'[\s\S]*customRender:\s*'recruit'/, 'community 視窗須內建 recruit 分頁');
    assert.match(dockSrc, /l1-dragon-status-pill/, '底部魔龍鈕須內建戰況提示小標');
    assert.match(dockSrc, /data-dash-hall="rush"/, '底部殿堂儀表須支援一鍵直飛連戰試煉');
    assert.match(dockSrc, /data-dash-hall="chronicle"/, '底部殿堂儀表須支援一鍵直飛亞丁英靈名冊');
});
