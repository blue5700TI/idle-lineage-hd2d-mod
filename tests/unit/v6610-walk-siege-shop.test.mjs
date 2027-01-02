import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const Combat = require(join(ROOT, 'rpg', 'rpg-combat.js'));
const Iso = require(join(ROOT, 'rpg', 'iso-math.js'));
const Maps = require(join(ROOT, 'rpg', 'map-prototype.js'));

const fn = (src, name) => {
    const i = src.indexOf(`function ${name}(`);
    assert.ok(i >= 0, name);
    return src.slice(i, src.indexOf('\n}', i) + 2);
};

// 村外地圖：沿階梯狀牆面斜走
function walker(blocked, u, v) {
    const map = Object.assign(Maps.createMapById('talking_island_outskirts', 7), { width: 20, height: 20, isWalkable: (a, b) => a >= 0 && b >= 0 && a < 20 && b < 20 && !blocked(a, b) });
    const e = Combat.createCombatEngine({ map, iso: Iso, runtime: null, seed: 7, playerStats: { cls: 'knight', name: '測試', lv: 50, mhp: 900, mmp: 50 } });
    e.state.mobs.length = 0;
    Object.assign(e.player, { u, v, prevU: u, prevV: v });
    return e;
}
const hold = (e, dx, dy, ms) => { e.dispatchCommand({ type: 'set_move_vec', dx, dy }); for (let t = 0; t < ms; t += 50) e.advance(50); };

test('v6.6.10 走路：斜推階梯牆會順著滑開，正面頂牆照常停住', () => {
    const stair = (a, b) => a + b >= 20; // 螢幕上是一道水平牆，實際是階梯
    for (const dx of [-1, 1]) {
        const e = walker(stair, 9.85, 9.85);
        hold(e, dx, 1, 1500);
        assert.ok((e.player.u - e.player.v) * dx > 4, `往${dx < 0 ? '左' : '右'}下應滑開：${e.player.u},${e.player.v}`);
        assert.equal(stair(Math.floor(e.player.u), Math.floor(e.player.v)), false);
    }
    const head = walker(stair, 9.85, 9.85);
    hold(head, 0, 1, 1500);
    const at = [head.player.u, head.player.v];
    assert.ok(Math.hypot(at[0] - 9.85, at[1] - 9.85) < 1.5);
    hold(head, 0, 1, 1500);
    assert.deepEqual([head.player.u, head.player.v], at, '正面頂牆不可自己沿牆亂跑');
});

test('v6.6.10 走路：停在貼牆緩衝區內仍能離開，放手就停', () => {
    const e = walker((a) => a <= 2, 3.05, 5.5);
    hold(e, 1, -1, 500);
    assert.ok(Math.hypot(e.player.u - 3.05, e.player.v - 5.5) > 1);
    hold(e, 0, 0, 100);
    const at = [e.player.u, e.player.v];
    hold(e, 0, 0, 500);
    assert.deepEqual([e.player.u, e.player.v], at);
});

test('v6.6.10 走路：定位資料與已匯入記錄一起清空，步頻不再快轉', () => {
    assert.match(read('rpg/rpg-scene.js'), /this\._boundsCache = new Map\(\); this\._ingestedBundles = new Set\(\);/);
    const data = read('rpg/rpg-scene-data.js');
    for (const k of ['PLAYER', 'MORPH']) {
        const rate = Number(data.match(new RegExp(`var ${k}_WALK_FRAMES_PER_TILE = ([\\d.]+)`))[1]) * 4.6;
        assert.ok(rate >= 8 && rate <= 11, `${k} 每秒 ${rate} 張`);
    }
});

function siege() {
    const Siege = require(join(ROOT, 'rpg', 'rpg-siege-defense.js'));
    assert.ok(Siege);
    const e = Combat.createCombatEngine({
        map: Maps.createBossHallArena('blackelder', 7), iso: Iso, runtime: null, seed: 7, autoCombat: true, autoCast: true,
        bossHallConfig: { bossId: 'blackelder', difficulty: 'practice', formalMode: false },
        playerStats: { cls: 'mage', name: '測試', lv: 70, mhp: 6000, mmp: 800, int: 25, meleeDmg: 50, meleeHit: 90, ac: -60 }
    });
    e.spawnMobs();
    const near = e.state.mobs[0];
    near.hp = near.maxHp = 500000;
    near.role = 'melee';
    near.siegeRole = 'raider';
    const art = Object.assign({}, near, { uid: 'mob_art', siegeRole: 'artillery', artilleryCast: { elapsed: 0, duration: 99 } });
    e.state.mobs.push(art);
    e.player.u = near.u; e.player.v = near.v + 2;
    art.u = near.u; art.v = near.v + 6;
    return { e, near, art };
}

test('v6.6.10 守城：自動戰鬥先轉火蓄力中的攻城砲，奧義對守城敵軍也會放', () => {
    const { e, near, art } = siege();
    e.dispatchCommand({ type: 'select_mob', mobUid: near.uid });
    e.state.synergy.energy = 100;
    let ult = false;
    for (let i = 0; i < 60; i++) {
        e.player.hp = e.player.mhp;
        e.advance(50);
        if (i === 2) assert.equal(e.state.targetMobUid, art.uid);
        if (e.state.synergy.cdUntil > 0) ult = true;
    }
    assert.ok(ult, '奧義應施放');
});

test('v6.6.10 攻城畫面：進場有遮幕，面板讓開血條與狀態圖示', () => {
    const hud = read('rpg/rpg-siege-hud.js');
    assert.match(hud, /function coverEntry/);
    assert.match(read('rpg/rpg-scene-hall-modal.js'), /await scene\.siegeHudCtrl\.coverEntry\(modeLabel\)/);
    assert.match(hud, /top:64px;right:160px/);
    assert.match(hud, /max-width:768px\)\{#rpg-siege-lane-hud\{top:146px/);
});

test('v6.6.10 商店：數量 0／負數／空白不購買，正常數量與單件照買', () => {
    const logs = [];
    const player = { gold: 1000 };
    const got = [];
    const buy = new Function('player', 'DB', 'shopPrice', 'gainItem', 'logSys', 'updateUI', 'refreshShopHoldings',
        fn(read('js/08-items-equip.js'), 'shopNotice') + fn(read('js/08-items-equip.js'), 'buyItem') + 'return buyItem;')(
        player, { items: { a: { n: '紅水', p: 10 } } }, (p) => p, (id, n) => got.push(n), (m) => logs.push(m), () => {}, () => {});
    for (const q of ['0', '-3', '', 'x']) buy('a', q);
    assert.deepEqual(got, []);
    assert.equal(player.gold, 1000);
    buy('a', '5'); buy('a');
    assert.deepEqual(got, [5, 1]);
    assert.equal(player.gold, 940);
    buy('a', 999);
    assert.equal(logs.at(-1), '金幣不足。');
});

test('v6.6.10 快速強化：超過安定值要先確認，取消不動裝備、安定值內直接做', async () => {
    for (const [goal, answer, asks, runs] of [[9, false, 1, 0], [9, true, 1, 1], [6, false, 0, 1]]) {
        let asked = 0, used = 0;
        const items = [{ id: 'w', uid: 'u1', en: 0, cnt: 2 }];
        const player = { inv: items.slice() };
        const win = { AFK_UI: { confirmAsync: async (o) => { asked++; assert.match(o.message, /有 2 件/); return answer; } } };
        const run = new Function('window', 'AFK_UI', 'player', 'quickEnh', 'document', '_qeEligibleItems', 'logSys', 'DB', 'enhanceCap', '_quickEnhanceUnit', 'sameItemSig', 'uid', 'calcStats', 'renderTabs', 'saveGame',
            fn(read('js/10-ui-tabs.js'), 'runQuickEnhance') + 'return runQuickEnhance;')(
            win, win.AFK_UI, player, { wpn: { active: true, sel: { u1: true }, target: goal } }, { getElementById: () => null }, () => items, () => {}, { items: { w: { safe: 6 } } }, () => 15,
            () => { used++; return { en: goal, used: 1 }; }, () => false, () => Math.random(), () => {}, () => {}, () => {});
        run('wpn');
        await new Promise((r) => setTimeout(r, 5));
        assert.equal(asked, asks);
        assert.equal(used, runs * 2);
    }
});

test('v6.6.10 走路：長武器垂地的變身腳要踩地，走路中被打照樣邁步', () => {
    const src = read('rpg/rpg-scene-assets.js');
    const at = (name) => { const i = src.indexOf(`            ${name}: function (`); return src.slice(src.indexOf('function', i), src.indexOf('\n            }', i) + 14); };
    const atlas = (b) => JSON.parse(read(`rpg/${b}.json`)).meta.metrics;
    const M = Object.assign({}, atlas('rpg-extra-bundle'), atlas('rpg-zone-boss-bundle'));
    const ctx = { getTextureMetrics: (k) => M[k] || null };
    for (const n of ['getWalkSeqOriginFast', 'getWalkSeqOrigin', 'getSpr8Origin']) ctx[n] = new Function(`return ${at(n)}`)();
    for (const [prefix, dir] of [['darkk8', 4], ['kurt8', 4]]) {
        const keys = [0, 1, 2, 3].map((i) => `${prefix}_d${dir}_walk_${i}`);
        const top = Math.max(...keys.map((k) => M[k].originY * M[k].height - M[k].minY));
        keys.forEach((k, i) => {
            const o = ctx.getSpr8Origin({ prefix, walk: 4 }, dir, k, i);
            assert.ok(o.oy * M[k].height - M[k].minY <= top + 4, `${k} 不可用武器尖端貼地`);
        });
    }
    const ent = read('rpg/rpg-scene-entities.js');
    assert.equal((ent.match(/if \(ui\.playerHurtTtl > 0\) \{\n\s+var \w*hk /g) || []).length, 0);
    assert.equal((ent.match(/cvis\.hurtAnimTtl > 0 && !isDowned && !isMoving/g) || []).length, 2);
});
