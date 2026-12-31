import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const SceneVfx = require(join(ROOT, 'rpg', 'rpg-scene-vfx.js'));
const SceneData = require(join(ROOT, 'rpg', 'rpg-scene-data.js'));
const CompAI = require(join(ROOT, 'rpg', 'rpg-companion-ai.js'));
const Combat = require(join(ROOT, 'rpg', 'rpg-combat.js'));
const MapProto = require(join(ROOT, 'rpg', 'map-prototype.js'));

test('v6.5.1 2D 四大關鍵高光：對齊真實 QUALITY_ORDER（powersave 省電全關）與模擬零耦合守門', () => {
    assert.ok(SceneData.QUALITY_ORDER.includes('powersave'), '真實三段畫質鍵應含 powersave');
    const kinds = ['interrupt', 'part_break', 'gate_breach', 'boss_kill'];
    for (const k of kinds) {
        const hd = SceneVfx.computeHighlightPlan(k, 'hd2d', '自訂副標');
        assert.equal(hd.active, true, `${k} 在 HD-2D 模式應啟用高光`);
        assert.ok(hd.hitstopMs > 0 && hd.hitstopMs <= 95, `${k} 視覺頓幀應 <= 95ms`);
        assert.ok(hd.shakeMs > 0 && hd.shakeIntensity > 0, `${k} 應含微幅震鏡`);
        assert.equal(hd.sub, '自訂副標');

        // 真實省電鍵 powersave 必完全關閉（相容 eco）
        const ps = SceneVfx.computeHighlightPlan(k, 'powersave', '自訂副標');
        assert.equal(ps.active, false, `${k} 在 powersave 省電模式必關閉高光`);
        assert.equal(ps.hitstopMs, 0);
        assert.equal(ps.shakeMs, 0);
    }

    assert.equal(SceneVfx.computeHighlightPlan('constructor', 'hd2d').active, false);

    // 確認 engine.advance(realDtMs) 在 renderHitstopMs 之前且 entities 認得 powersave
    const entSrc = readFileSync(join(ROOT, 'rpg', 'rpg-scene-entities.js'), 'utf8');
    const advIdx = entSrc.indexOf('engine.advance(realDtMs)');
    const hitIdx = entSrc.indexOf('ui.renderHitstopMs');
    assert.ok(advIdx > 0 && hitIdx > advIdx, 'engine.advance(realDtMs) 必於純渲染頓幀之前執行');
    assert.match(entSrc, /ui\.quality\s*!==\s*'powersave'/, '純渲染頓幀必檢查真實省電鍵 powersave');
});

test('v6.5.1 手機單手操作列、Infinity/NaN 藥水防護、練習無限藥水與高光橫幅防 XSS', () => {
    const makeBtn = (act) => ({
        act, disabled: false, textContent: '', classes: new Set(),
        classList: { toggle(c, on) { if (on) this._s.add(c); else this._s.delete(c); }, _s: null },
        blur() {}
    });
    const btns = { pot: makeBtn('pot'), focus: makeBtn('focus'), scatter: makeBtn('scatter'), ult: makeBtn('ult') };
    Object.values(btns).forEach((b) => { b.classList._s = b.classes; });
    const barEl = { querySelector(sel) { const m = sel.match(/data-m-act="([^"]+)"/); return m ? btns[m[1]] || null : null; } };

    // 1. 練習無限藥水（unlimitedPracticePot=true, potions=0）→ 顯示「補水 ∞」且可用
    CompAI.syncMobileTouchBarDom(barEl, {
        squadOrder: { activeId: 'focus_burst', remainingSec: 4.2, cds: { focus_burst: 12 } },
        squadScatter: { active: true, cdSec: 0 },
        synergy: { pct: 100, ready: true }
    }, { dead: false, potions: 0, unlimitedPracticePot: true }, true);
    assert.equal(btns.pot.textContent, '補水 ∞');
    assert.equal(btns.pot.disabled, false);

    // 2. 非有限藥水（Infinity / NaN）→ 按鈕停用且真引擎拒補血
    CompAI.syncMobileTouchBarDom(barEl, null, { dead: false, potions: Infinity, unlimitedPracticePot: false }, false);
    assert.equal(btns.pot.disabled, true);
    assert.equal(btns.pot.textContent, '補水 0');

    const map = MapProto.createBossHallArena('baphomet');
    const engine = Combat.createCombatEngine({ map });
    engine.player.unlimitedPracticePot = false;
    engine.player.hp = 100;
    engine.player.potions = Infinity;
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', skillId: 'item_red_pot' }).reason, 'no_potions');
    engine.player.potions = NaN;
    assert.equal(engine.dispatchCommand({ type: 'use_hotbar', skillId: 'item_red_pot' }).reason, 'no_potions');

    // 3. 高光橫幅純 textContent 防 XSS（絕不使用 innerHTML，非法 color 退回預設 #fde047）
    const tEl = { textContent: '', style: {} };
    const sEl = { textContent: '' };
    const hlEl = {
        style: {},
        querySelector: (s) => (s === '.rpg-hl-t' ? tEl : (s === '.rpg-hl-s' ? sEl : null)),
        classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); } }
    };
    const hudLayer = { querySelector: (s) => (s === '#rpg-highlight-banner' ? hlEl : null) };
    CompAI.showHighlightBannerDom(hudLayer, '<img src=x onerror=alert(1)>', '<b>sub</b>', 'red" onclick="alert(1)');
    assert.equal(tEl.textContent, '<img src=x onerror=alert(1)>');
    assert.equal(sEl.textContent, '<b>sub</b>');
    assert.equal(hlEl.style.borderColor, '#fde047', '非法顏色注入應回退安全 hex 色碼');
    CompAI.clearHighlightBannerTimer(hudLayer);
    assert.equal(hlEl.classList._s.has('is-show'), false, 'clearHighlightBannerTimer 須同步移除 is-show 避免切圖殘留');
});

test('v6.5.1 CSS 與 HUD 排版流守門：不寫死 fixed 遮擋技能欄、非 Boss 戰共用同步與切圖歸零', () => {
    const cssSrc = readFileSync(join(ROOT, 'styles', 'rpg-scene.css'), 'utf8');
    const hudSrc = readFileSync(join(ROOT, 'rpg', 'rpg-scene-hud.js'), 'utf8');
    assert.match(cssSrc, /#rpg-highlight-banner\{[^}]*pointer-events:none[^}]*z-index:20/, '高光橫幅不擋點擊且 z-index 20 低於戰報');
    assert.match(cssSrc, /#rpg-mobile-touch-bar\{[^}]*display:none/, '手機單手操作列桌機預設隱藏');
    const mBlock = cssSrc.slice(cssSrc.lastIndexOf('@media (max-width:768px)'));
    assert.equal(mBlock.includes('position:fixed'), false, '手機單手操作列應位於排版流中，禁止 position:fixed 遮擋 F5-F12 技能欄');
    assert.match(hudSrc, /id="rpg-dock-right"><div id="rpg-mobile-touch-bar"/, '操作列須位於 #rpg-dock-right 排版流內');
    assert.match(hudSrc, /syncModalOpenClass\(\); ui\.renderHitstopMs = 0;/, 'switchMap 須歸零頓幀並清除橫幅');
});
