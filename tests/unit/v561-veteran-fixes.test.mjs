import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ISO = require('../../rpg/iso-math.js');
const MAPS = require('../../rpg/map-prototype.js');
const COMBAT = require('../../rpg/rpg-combat.js');

test('v5.6.1: Lv.84 近戰王族打原版真身水龍享頭目命中軟下限，且按熱鍵 1 不誤關自動普攻', () => {
    const map = MAPS.createBossHallArena('fafurion', 20261230);
    const eng = COMBAT.createCombatEngine({
        map,
        iso: ISO,
        runtime: null,
        seed: 20261230,
        bossHallConfig: { bossId: 'fafurion', difficulty: 'authentic', formalMode: false },
        playerStats: {
            name: '王族', cls: 'royal', lv: 84,
            mhp: 1963, mmp: 306,
            meleeDmg: 80, meleeHit: 65,
            ac: -85, mr: 70, wpnDmgS: 20, wpnDmgL: 24
        }
    });
    eng.spawnMobs();
    const boss = eng.state.mobs[0];
    eng.dispatchCommand({ type: 'select_mob', mobUid: boss.uid });

    // 先跑 2.5 秒接近水龍後按下熱鍵 1（F5 普攻鎖定），不應將 autoAttack 關成 false
    for (let i = 0; i < 50; i++) eng.advance(50);
    const r1 = eng.dispatchCommand({ type: 'use_hotbar', slot: 1 });
    assert.equal(r1.ok, true);
    assert.equal(eng.state.autoAttack, true, '按熱鍵 1 必須保持自動普攻開啟，不可害角色站著發呆');

    // 再持續 10 秒，確認近戰主角在頭目軟下限下能穩定命中造成實傷
    let playerDmg = 0;
    let playerHits = 0;
    for (let i = 0; i < 200; i++) {
        eng.advance(50);
        for (const ev of eng.drainEvents()) {
            if (ev.type === 'damage_number' && ev.target === 'mob' && ev.hit !== false && (ev.sourceUid === 'player' || !ev.sourceUid)) {
                playerDmg += (ev.actualDmg || ev.dmg || 0);
                playerHits++;
            }
        }
    }
    assert.ok(playerHits >= 3 && playerDmg >= 200, `水龍實戰近戰主角應穩定命中造成實傷（實得 hits=${playerHits}, dmg=${playerDmg}）`);
});

test('v5.6.1: 2D 右側 Buff 避讓 DPS 面板、左下角維持真實 MR、載入條零壓彈窗與傲慢重試文案', () => {
    const rpgCss = readFileSync('styles/rpg-scene.css', 'utf8');
    assert.match(rpgCss, /l1-buff-bar-visible[\s\S]*#rpg-dps-dock\{right:calc\(/, '有右側 Buff 列時 DPS 面板應左移避讓');

    const dockJs = readFileSync('ui/l1-dock.js', 'utf8');
    assert.match(dockJs, /l1-buff-bar-visible/, 'syncBuffBarVisibility 應同步 l1-buff-bar-visible');
    assert.match(dockJs, /setTextIfChanged\('l1-dock-mr', String\(mrVal\)\)/, '2D 模式下左下 MR 欄應維持顯示真實魔防而非擊殺數');
    assert.match(dockJs, /10 大 BOSS 冷卻狀態與一鍵進王房/, '殿堂頁籤提示應更新為 10 大 BOSS');
    assert.match(dockJs, /itemsDb: \(typeof DB !== 'undefined'/, 'HUD 背包清倉評估應傳入 itemsDb 與助手同口徑');

    const sceneJs = readFileSync('rpg/rpg-scene.js', 'utf8');
    assert.ok(sceneJs.split('\n').length <= 1400, 'rpg-scene.js 維持 <= 1400 行');
    assert.match(sceneJs, /if \(shouldAutoOpenBossHall\) \{\s*bootLoaderEl\.style\.display = 'none';/, '自動彈出選王前應立即移除載入進度條');
    assert.match(sceneJs, /mr: Math\.floor\(Number\(p\.mr/, 'RPG 底座快照應輸出真實 mr');

    const hudJs = readFileSync('rpg/rpg-scene-hud.js', 'utf8');
    assert.ok(hudJs.split('\n').length <= 2200, 'rpg-scene-hud.js 維持 <= 2200 行');
    assert.match(hudJs, /重新挑戰本層/, '傲慢之塔離開彈窗應顯示重新挑戰本層');

    const hallJs = readFileSync('rpg/rpg-scene-hall-modal.js', 'utf8');
    assert.match(hallJs, /hallState\.hallMode === 'single' && localHasLiveRole/, '右上抗性快換鈕僅在單王分頁顯示');
});

test('v5.6.1: 共用倉庫千分位與滿高清單、組隊不壓地名與技能卡不截斷、系統選單免捲動與 10 王配裝比較', () => {
    const npcJs = readFileSync('js/12-npc-quests.js', 'utf8');
    assert.match(npcJs, /Number\(player\.gold \|\| 0\)\.toLocaleString\(\)/, '共用倉庫背包金幣須千分位格式化');
    assert.match(npcJs, /Number\(w\.gold \|\| 0\)\.toLocaleString\(\)/, '共用倉庫金幣須千分位格式化');

    const econJs = readFileSync('core/items-economy.js', 'utf8');
    assert.match(econJs, /'afk-wh-allin', '全存'/, '全存金幣鈕應具備明確中文標籤');
    assert.match(econJs, /'afk-wh-allout', '全取'/, '全取金幣鈕應具備明確中文標籤');

    const winMgrJs = readFileSync('ui/l1-window-manager.js', 'utf8');
    assert.match(winMgrJs, /wideHeight: 472/, '組隊展開頁籤高度應讓開左下地名條');
    assert.match(winMgrJs, /height: 478/, '系統選單高度應容納全部 7 個項目免捲動');
    assert.match(winMgrJs, /其餘 15 個存檔槽/, '組隊空狀態文案應修正為其餘 15 個存檔槽');

    const winCss = readFileSync('styles/windows.css', 'utf8');
    assert.match(winCss, /l1-ally-skill-card[\s\S]*flex:\s*0 0 auto !important/, '技能手風琴卡片須設 flex: 0 0 auto 防止展開截斷');
    assert.match(winCss, /#m-bav-entry/, '設定頁迴避對象鈕須套用古典暗棕覆寫');

    const wbJs = readFileSync('mod/mod-workbench.js', 'utf8');
    assert.match(wbJs, /hall:giltas/, '配裝比較應包含吉爾塔斯');
    assert.match(wbJs, /hall:valakas/, '配裝比較應包含亞丁四大龍');
    assert.doesNotMatch(wbJs, /background:#172554/, '清倉試跑卡不得殘留現代深藍底');
    assert.doesNotMatch(wbJs, /background:#7e22ce/, '魔改沙盒按鈕不得殘留高飽和亮紫');

    const shellJs = readFileSync('mod/mod-shell-integrate.js', 'utf8');
    assert.doesNotMatch(shellJs, /#155e75/, '快速戰況彈窗單王討伐鈕不得殘留現代青藍底');

    const saveJs = readFileSync('core/save-engine.js', 'utf8');
    assert.match(saveJs, /function _compressIfNeededForRestore/, '整包備份還原須支援大型明文主存檔鍵自動 LZ1 壓縮防爆配額');
});
