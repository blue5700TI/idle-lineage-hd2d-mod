import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');

const modeCtrlMod = require(path.join(ROOT, 'core/mode-controller.js'));
const dockMod = require(path.join(ROOT, 'ui/l1-dock.js'));
const bossHallMod = require(path.join(ROOT, 'rpg/rpg-boss-hall.js'));
const reportMod = require(path.join(ROOT, 'rpg/rpg-scene-report.js'));

function loadRealGameEnv() {
    const ctx = {
        console,
        Math,
        Date,
        JSON,
        Object,
        Array,
        String,
        Number,
        Boolean,
        Set,
        Map,
        RegExp,
        Error,
        window: null,
        globalThis: null,
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    for (const rel of ['js/00-data.js', 'js/01-drops-config.js', 'mod/mod-legion-prep.js']) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
    }
    return ctx;
}

test('v6.6.1-1: 原地佈告欄 100% 唯讀（不觸發遷移）、真實冷卻 cooldownLeftSec、modBossIntel、fallbackDb.lv 與損毀帳本拒進', () => {
    const now = 1700000000000;
    const writes = [];
    const mem = new Map();
    // 預埋舊共用帳本，驗證唯讀佈告欄不會偷遷移寫入
    mem.set('mod_boss_hall_ledger_v1', JSON.stringify({
        version: 2,
        bosses: { baphomet: { lastFormalClearAt: now - 60 * 1000 } },
        rush: {},
        history: []
    }));
    const fakeStorage = {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => { writes.push([k, v]); mem.set(k, v); },
        removeItem: (k) => { mem.delete(k); }
    };

    const snap = dockMod.buildBossBoardSnapshot({
        bossHallApi: bossHallMod,
        storage: fakeStorage,
        player: { cls: 'knight', name: '亞丁勇者', lv: 65, modBossIntel: { baphomet: 2 } },
        mapName: '龍之谷',
        bossId: 'baphomet',
        nowMs: now
    });

    assert.equal(writes.length, 0, '開啟佈告欄必須 100% 唯讀，不得觸發舊帳本遷移寫入');
    assert.equal(snap.items.length, 10);
    const baph = snap.items.find((x) => x.id === 'baphomet');
    const dk = snap.items.find((x) => x.id === 'dk');
    assert.equal(baph.ready, false, '剛打完 1 分鐘的巴風特必須顯示冷卻中而非可討伐');
    assert.ok(baph.cdSec > 800, '冷卻秒數應讀真實 cooldownLeftSec');
    assert.equal(baph.intelCount, 2, '應讀真實 player.modBossIntel');
    assert.equal(baph.statusText, '情報×2');
    assert.equal(baph.recLv, 61, '巴風特等級應對齊 fallbackDb.lv=61');
    assert.equal(dk.recLv, 75, '死亡騎士等級應對齊 fallbackDb.lv=75');

    // GPT P0-2：storage 拋錯或 JSON 損毀時，正式入場帳本必須拒絕而非退回空帳本放行
    const throwingLedger = bossHallMod.createBossHallLedger({
        getItem() { throw new Error('SecurityError'); },
        setItem() { throw new Error('SecurityError'); }
    }, 's1_test');
    const gateErr = throwingLedger.canEnterFormal('baphomet', 'authentic', now, 999999);
    assert.equal(gateErr.ok, false);
    assert.equal(gateErr.reason, 'ledger_unreadable');

    const corruptLedger = bossHallMod.createBossHallLedger({
        getItem: () => '{broken_json',
        setItem: () => {}
    }, 's1_test');
    const gateCorrupt = corruptLedger.canEnterFormal('baphomet', 'authentic', now, 999999);
    assert.equal(gateCorrupt.ok, false);
    assert.equal(gateCorrupt.reason, 'ledger_unreadable');
    const gateRushCorrupt = corruptLedger.canEnterRushFormal('classic_six', 'authentic', now, 999999);
    assert.equal(gateRushCorrupt.ok, false);
    assert.equal(gateRushCorrupt.reason, 'ledger_unreadable');

    // 損毀帳本時佈告欄應顯示「帳本異常」而非「可討伐」
    const badSnap = dockMod.buildBossBoardSnapshot({
        bossHallApi: bossHallMod,
        storage: { getItem: () => '{broken_json', setItem: () => {} },
        player: { cls: 'knight', name: '測試', lv: 65 },
        mapName: '龍之谷',
        nowMs: now
    });
    assert.equal(badSnap.items[0].ready, false);
    assert.equal(badSnap.items[0].statusText, '帳本異常');
});

test('v6.6.1-2: 戰報升級標籤接真實 js/00-data.js + mod-legion-prep.js（真實 outcome/id/byUid/tag）與城鎮／野外回程', () => {
    const env = loadRealGameEnv();
    const realLp = env.MOD_LEGION_PREP;
    assert.ok(realLp && typeof realLp.evaluateBagItemUpgrades === 'function');

    const liveKnight = { cls: 'knight', lv: 65, name: '亞丁騎士', eq: {}, inv: [] };
    const invBefore = JSON.stringify(liveKnight.inv);
    const realDrops = [{ id: 'wpn_dk_flameblade', name: '死亡騎士的烈焰之劍', en: 0 }];

    // 正式勝利且未跳過寫入 → 真實評估必須判定本尊升級
    const formalUpg = reportMod.evaluateReportDropUpgrades(
        realDrops,
        { outcome: 'victory', formalMode: true, writeSkipped: false },
        { legionPrep: realLp, player: liveKnight }
    );
    assert.equal(formalUpg.hasSelfUpgrade, true, '空手騎士掉落死騎劍必須觸發本尊升級與開背包鈕');
    assert.ok(formalUpg.badgesByIndex[0] && formalUpg.badgesByIndex[0].tag === 'self');
    assert.equal(JSON.stringify(liveKnight.inv), invBefore, '評估過程必須 100% 唯讀不動真實背包');

    // 練習／寫入跳過／敗退一律不顯示升級與開背包鈕
    assert.equal(reportMod.evaluateReportDropUpgrades(realDrops, { outcome: 'victory', formalMode: false }, { legionPrep: realLp, player: liveKnight }).hasSelfUpgrade, false);
    assert.equal(reportMod.evaluateReportDropUpgrades(realDrops, { outcome: 'victory', formalMode: true, writeSkipped: true }, { legionPrep: realLp, player: liveKnight }).hasSelfUpgrade, false);
    assert.equal(reportMod.evaluateReportDropUpgrades(realDrops, { outcome: 'defeat', formalMode: true }, { legionPrep: realLp, player: liveKnight }).hasSelfUpgrade, false);

    // 城鎮 vs 野外回程語意
    const fieldRet = reportMod.resolveReturnContext({ getRpgSession: () => ({ entryMap: 'dragon_valley', eligible: true }) }, { mapName: '龍之谷' });
    assert.equal(fieldRet.isTown, false);
    assert.equal(fieldRet.willSettle, true);
    assert.equal(fieldRet.btnLabel, '返回【龍之谷】繼續掛機');

    const townRet = reportMod.resolveReturnContext({ getRpgSession: () => ({ entryMap: 'town_talking', eligible: false }) }, { mapName: '說話之島村莊' });
    assert.equal(townRet.isTown, true);
    assert.equal(townRet.willSettle, false);
    assert.equal(townRet.btnLabel, '返回【說話之島村莊】');
});

test('v6.6.1-3: 共用冒險日誌防 XSS 跳脫、沙盒標記、無敗退滿血復活、全入口與 Lv.15 後端守衛接線', () => {
    const logs = [];
    let sandboxFlag = false;
    const ctrl = modeCtrlMod.createModeController({
        window: { logSys: (m) => logs.push(m) },
        isSandboxActive: () => sandboxFlag
    });

    assert.equal(ctrl.emitAdventureLog('   '), false);
    assert.equal(ctrl.emitAdventureLog('【討伐出發】<img src=x onerror=alert(1)>'), true);
    sandboxFlag = true;
    assert.equal(ctrl.emitAdventureLog('【討伐凱旋】擊破巴風特'), true);
    assert.equal(ctrl.emitAdventureLog('[沙盒] 已標註不再重複'), true);

    assert.equal(logs[0].includes('<img'), false, '共用日誌傳入 logSys 前必須跳脫 HTML 防止 XSS');
    assert.ok(logs[0].includes('&lt;img'));
    assert.equal(logs[1], '[沙盒] 【討伐凱旋】擊破巴風特');
    assert.equal(logs[2], '[沙盒] 已標註不再重複');

    const sceneSrc = fs.readFileSync(path.join(ROOT, 'rpg/rpg-scene.js'), 'utf8');
    const reportSrc = fs.readFileSync(path.join(ROOT, 'rpg/rpg-scene-report.js'), 'utf8');
    const hallSrc = fs.readFileSync(path.join(ROOT, 'rpg/rpg-scene-hall-modal.js'), 'utf8');
    const dockSrc = fs.readFileSync(path.join(ROOT, 'ui/l1-dock.js'), 'utf8');
    const shellSrc = fs.readFileSync(path.join(ROOT, 'mod/mod-shell-integrate.js'), 'utf8');

    assert.ok(sceneSrc.includes('settleRes.ms || settleRes.settledMs'), '離場補算日誌應讀取真實 settleRes.ms');
    assert.ok(sceneSrc.includes('hud.enterBossHall(directEntry.bossId, directEntry.difficulty || \'authentic\', !!directEntry.formalMode, false, null, !!directEntry.useIntel)'), 'useIntel 必須傳入第 6 參數而非第 4 參數 payTicket，避免情報直進誤扣金幣');
    assert.ok(sceneSrc.includes('isDesktopActive'), 'openBagAfter 應區分桌機浮動窗與手機頁籤');
    assert.ok(sceneSrc.includes('#m-nav .m-nav-btn[data-view="right"]'), '手機返回開背包必須先切換至右側頁籤檢視');
    assert.ok(!reportSrc.includes("engine.dispatchCommand({ type: 'revive' })"), '戰報離場回放置嚴禁自動滿血復活');
    assert.ok(reportSrc.includes('report.grade.label'), '勝利日誌應取 report.grade.label 避免印出 [object Object]');
    assert.ok(reportSrc.includes('tsLog.clearedFloors') && reportSrc.includes("tsLog.outcome === 'extracted'"), '傲慢之塔日誌應對齊真實 outcome 與 clearedFloors 欄位');
    assert.ok(hallSrc.includes("reason: 'level_too_low'"), '正式進場後端應守衛角色等級 >= 15');
    assert.ok(dockSrc.includes('is-disabled-in-rpg'), '2D 模式組隊鈕應標示停用');
    assert.ok(dockSrc.includes('Escape'), '佈告欄應支援 ESC 關閉');
    assert.ok(shellSrc.includes('openBossBoard'), '標題列討伐殿堂按鈕應優先開原地佈告欄');
});
