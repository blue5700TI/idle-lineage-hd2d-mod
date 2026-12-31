import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dock = require('../../ui/l1-dock.js');
const winMgr = require('../../ui/l1-window-manager.js');
const shellIntegrate = require('../../mod/mod-shell-integrate.js');

test('v5.5.0: 銀騎士村下拉排序將新兵修練場排於村莊之後，且出發無歷史圖預設導往新兵修練場（保留原版銀騎士村周邊生態）', () => {
    const mapSrc = fs.readFileSync('js/11-world-map.js', 'utf8');
    const regMatch = mapSrc.match(/key:\s*'silverknight'[\s\S]*?maps:\s*\[([\s\S]*?)\]/);
    assert.ok(regMatch, '應找到 silverknight 地區定義');
    const idxTown = regMatch[1].indexOf("'town_silver_knight'");
    const idxTrain = regMatch[1].indexOf("'training'");
    const idxWild = regMatch[1].indexOf("'silver_knight'");
    assert.ok(idxTown >= 0 && idxTrain > idxTown && idxWild > idxTrain, '銀騎士村順序應為 銀騎士村莊 → 新兵修練場 → 銀騎士村周邊');

    assert.match(mapSrc, /if\s*\(!tgt\s*&&\s*DB\.maps\s*&&\s*DB\.maps\.training\)\s*\{[\s\S]*?tgt\s*=\s*'training';/, '首次無上一張戰鬥地圖按下出發應預設導往 training');

    // 確認未篡改原版 silver_knight 龍龜生態
    const dataSrc = fs.readFileSync('js/00-data.js', 'utf8');
    const skBlock = dataSrc.match(/"silver_knight"\s*:\s*\[[^\]]+\]/);
    assert.ok(skBlock && skBlock[0].includes('"dragon_turtle"'), '原版 silver_knight 必須完整保留 dragon_turtle（龍龜）生態');
});

test('v5.5.0: 2D 討伐殿堂戰報提供一鍵返回放置鈕、彈窗開啟自動暫停戰鬥步進、三處 Close 全中文化', () => {
    const reportSrc = fs.readFileSync('rpg/rpg-scene-report.js', 'utf8');
    assert.match(reportSrc, /id="rpg-rep-exit-idle"[^>]*>(?:返回放置|' \+ retBtnTxt \+ ')<\/button>/, '戰報動作列應含一鍵返回放置／原地圖按鈕');
    assert.match(reportSrc, /exitIdleBtn\.addEventListener\('click'/, '點擊返回放置鈕應綁定事件直接離開 2D 殿堂');

    const hudSrc = fs.readFileSync('rpg/rpg-scene-hud.js', 'utf8');
    assert.doesNotMatch(hudSrc, />Close<\/button>/, '2D 討伐殿堂 HUD 不應殘留英文 Close 關閉鈕');

    const entSrc = fs.readFileSync('rpg/rpg-scene-entities.js', 'utf8');
    assert.match(entSrc, /isAnyModalOpen\s*&&\s*ctx\.hud\.isAnyModalOpen\(\)/, '任一 2D 彈窗開啟時應暫停 engine.advance');

    const sceneSrc = fs.readFileSync('rpg/rpg-scene.js', 'utf8');
    assert.match(sceneSrc, /isLowLvNewbie[\s\S]*?Number\(preset\.lv\s*\|\|\s*1\)\s*<\s*15/, 'Lv.<15 新手進入 2D 討伐殿堂應鎖定單王體驗版預設');

    const dockSrc = fs.readFileSync('ui/l1-dock.js', 'utf8');
    assert.match(dockSrc, /dockMode\s*===\s*'rpg'\s*&&\s*document\.documentElement\.classList\.contains\('l1-rpg-modal-open'\)/, '2D 彈窗開啟時應攔截底欄系統鈕點擊穿透');
});

test('v5.5.0: Lv.<15 新手隱藏討伐殿堂誤導性連戰紅標', () => {
    const prevPlayer = globalThis.player;
    const prevHall = globalThis.MOD_BOSS_HALL;
    try {
        globalThis.player = { cls: 'knight', lv: 1 };
        globalThis.MOD_BOSS_HALL = {
            BOSS_ORDER: ['blackelder', 'baphomet'],
            BOSS_DEFS: {
                blackelder: { id: 'blackelder', name: '黑長者' },
                baphomet: { id: 'baphomet', name: '巴風特' }
            }
        };
        const sum = shellIntegrate.computeBossHallBridgeSummary();
        assert.equal(sum.badge.text, '', 'Lv.1 新手不應顯示連戰就緒或可討伐紅標文字');
        assert.equal(sum.badge.shortText, '', 'Lv.1 新手不應顯示連戰短標籤');
        assert.equal(sum.badge.focusHallMode, 'single', 'Lv.1 新手預設焦點應為單王模式');
    } finally {
        if (prevPlayer === undefined) delete globalThis.player;
        else globalThis.player = prevPlayer;
        if (prevHall === undefined) delete globalThis.MOD_BOSS_HALL;
        else globalThis.MOD_BOSS_HALL = prevHall;
    }
});

test('v5.5.0: 剛進村未開戰（0 擊殺且未滿 30 秒）金幣淨收顯示「統計中」而非負數暴衝', () => {
    const snap = dock.formatIdleDashboardSnapshot({
        player: { lv: 1, exp: 0, inv: [] },
        analytics15m: { totals: { totalSec: 5, netGoldPerHr: -26640, expPerHrTotal: 0, killsPerHr: 0 } },
        analyticsSession: { totals: { kills: 0, goldDrop: 0, goldSold: 0, exp: 0, drops: [] } },
        expReq: 100,
        potCount: 101
    });
    assert.equal(snap.eff.goldPerHourText, '統計中', '未滿 30 秒且 0 擊殺時金幣淨收應顯示統計中');
    assert.equal(snap.eff.goldPerHour, 0);

    const activeSnap = dock.formatIdleDashboardSnapshot({
        player: { lv: 4, exp: 50, inv: [] },
        analytics15m: { totals: { totalSec: 120, netGoldPerHr: 9931, expPerHrTotal: 13283, killsPerHr: 888 } },
        analyticsSession: { totals: { kills: 20, goldDrop: 500, goldSold: 0, exp: 1200, drops: [] } },
        expReq: 1000,
        potCount: 95
    });
    assert.equal(activeSnap.eff.goldPerHourText, '9,931/時', '正常開戰累計後應照常呈現真實金幣淨收');
});

test('v5.5.0: 單人新手首次進村不自動強開左上角組隊浮窗，多角色或有夥伴時仍正常自動展開', () => {
    assert.equal(winMgr.shouldAutoOpenPinnedWindow('community', { partyCount: 0, savedRoleCount: 1 }), false);
    assert.equal(winMgr.shouldAutoOpenPinnedWindow('community', { partyCount: 1, savedRoleCount: 1 }), true);
    assert.equal(winMgr.shouldAutoOpenPinnedWindow('community', { partyCount: 0, savedRoleCount: 2 }), true);
});

test('v5.5.0: 登入頁清理上游口語、創角 8 職含中文職稱、倉庫 Close 改關閉、無現代亮藍殘留', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    assert.doesNotMatch(html, /Astra 6/, '登入頁公告不應再殘留 Astra 6 上游口語');
    assert.match(html, /id="warehouse-window-close"[^>]*>關閉<\/button>/, '共用倉庫關閉鈕應改為中文關閉');
    for (const lbl of ['王族', '騎士', '法師', '妖精', '黑妖', '幻術士', '龍騎士', '戰士']) {
        assert.ok(html.includes(`<span class="creation-class-label">${lbl}</span>`), `創角按鈕缺少中文職稱：${lbl}`);
    }

    const shopSave = fs.readFileSync('js/13-shop-save.js', 'utf8');
    assert.match(shopSave, /尚餘 \$\{left\} 點未分配/, '創角未配完點數時開始按鈕應明確顯示尚餘點數');
    assert.match(shopSave, /單項上限 20/, '創角配點應提示單項上限 20');

    const mobileJs = fs.readFileSync('ui/mobile-compact.js', 'utf8');
    assert.match(mobileJs, /justEntered\s*&&\s*window\.__afk\s*&&\s*window\.__afk\.last/, '手機進村僅於有離線結算摘要時自動展開日誌');

    const styleCss = fs.readFileSync('css/style.css', 'utf8');
    for (const enStat of ['Strength', 'Dexterity', 'Constitution', 'Wisdom', 'Charisma', 'Intelligence']) {
        assert.ok(styleCss.includes(`content: "${enStat}"`), `手機直式創角應保留原版燙金英文屬性名：${enStat}`);
    }
    assert.match(styleCss, /#stat-allocation\s*\{[\s\S]*?display:\s*grid;[\s\S]*?grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/, '手機創角配點應採 2 欄 Grid 正常文流');
});
