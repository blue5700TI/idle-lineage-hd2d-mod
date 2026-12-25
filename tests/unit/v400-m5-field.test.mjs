import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const core = read('js/03-combat-core.js');
const interval = core.slice(core.indexOf('function playerAttackIntervalTicks'), core.indexOf('function playerOffhandIntervalTicks'));
const progress = core.slice(core.indexOf('let aspdTicks = playerAttackIntervalTicks(true)'), core.indexOf('state._pStunCycle = false;', core.indexOf('let aspdTicks = playerAttackIntervalTicks(true)')));

// 直接執行正式 tick 的小數餘額分支，傷害用固定序列，逐擊比較時間與數值。
function trace(aspd, slow, onAttack) {
    let tick = 0, seed = 71, sum = 0;
    const hits = [];
    const step = vm.runInNewContext(interval + '\n(()=>{' + progress + '}})', {
        player: { d: { aspd }, statuses: { slowAtk: slow } }, state: {},
        bindSelfBlocked: () => false,
        playerAttack() {
            onAttack();
            seed = seed * 16807 % 2147483647;
            const damage = seed % 173;
            hits.push([tick, damage]);
            sum += damage;
        }
    });
    for (tick = 1; tick <= 600; tick++) step();
    return { hits, dps: sum / 60 };
}

test('原版 0.1 秒節拍保留小數餘額、減速與每分鐘 600 次上限', () => {
    for (const [speed, slow, count] of [[0.05,0,600],[0.19,0,315],[0.19,1,157],[0.8,0,75]]) {
        assert.equal(trace(speed, slow, () => {}).hits.length, count);
    }
});

function stageFixture() {
    const motions = [];
    const view = {
        dataset: {}, children: [], contains: () => true, removeAttribute() { delete this.dataset.m5; },
        appendChild(node) { this.children.push(node); },
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 })
    };
    const actor = Object.freeze({ d: Object.freeze({ aspd: .19 }) });
    const sprite = {
        isConnected: true,
        getBoundingClientRect: () => ({ left: 180, width: 200, bottom: 373 }),
        animate(frames) {
            const motion = { frames, cancel() { this.cancelled = true; } };
            motions.push(motion);
            return motion;
        }
    };
    const ctx = vm.createContext({
        document: {
            querySelector: () => view, addEventListener() {},
            createElement: () => ({ style: {}, dataset: {}, appendChild(child) { if (child.textContent) this.textContent = child.textContent; }, remove() {}, animate: sprite.animate })
        },
        state: {}, mapState: { current: 'zone_10' }, DB: { items: {} },
        _vfxSlotRect: () => ({ left: 400, top: 200, width: 100, height: 140 }),
        getComputedStyle: () => ({ translate: '123px 4px' }),
        getIconUrl: () => 'icon.png',
        L1_GAME_SETTINGS: { getQualityMode: () => ctx.quality }
    });
    ctx.window = ctx;
    vm.runInContext('Math.random = () => { throw Error("演出不得抽取戰鬥亂數"); };', ctx);
    for (const file of ['ui/l1-field-stage.js', 'ui/l1-field-fx.js']) vm.runInContext(read(file), ctx);
    const stage = ctx.L1_FIELD_STAGE;
    const set = mode => { ctx.quality = mode; stage.sync(); };
    set('classic_hd2d');
    return { ctx, stage, fx: ctx.L1_FIELD_FX, set, view, actor, sprite, motions };
}

test('任意前後排組合均有七個獨立站位，後排優先遠離怪物', () => {
    const { stage } = stageFixture();
    for (let mask = 0; mask < 128; mask++) {
        const team = Array.from({ length: 7 }, (_, i) => mask & (1 << i));
        const { P, A } = stage.formation(team, Boolean);
        assert.equal(new Set([P, ...A].map(p => p.x + '/' + p.b)).size, 8);
        if (mask === 1) assert.ok(parseFloat(A[0].x) < parseFloat(A[1].x));
    }
});

test('三檔逐擊時點與固定傷害序列對照，衝刺續接、換檔清理、背景與補跑不播放', () => {
    const { ctx, stage, actor, sprite, set, motions } = stageFixture();
    const attack = () => stage.attack(actor, sprite, 7, 0);
    const baseline = trace(.19, 0, () => {});
    for (const quality of ['classic_hd2d','classic','eco']) {
        set(quality);
        const start = motions.length;
        assert.deepEqual(trace(.19, 0, attack), baseline);
        assert.equal(motions.length - start, quality === 'eco' ? 0 : 315);
        if (quality !== 'eco') {
            assert.equal(motions.at(-1).frames[0].translate, '123px 4px');
            assert.equal(motions.at(-2).cancelled, true);
        }
    }
    assert.equal(motions.at(-1).cancelled, true);
    set('classic_hd2d');
    ctx.state.ff = true;
    attack();
    ctx.state.ff = false;
    ctx.document.hidden = true;
    attack();
    assert.equal(motions.length, 630);
});

test('只為同一隻怪顯示入袋物品，經典限稀有，省電限文字，換圖清空', () => {
    const { ctx, fx, stage, set, view } = stageFixture();
    const kill = () => fx.kill(1, ctx._vfxSlotRect(), { hc: .5, bc: .9 });
    const item = { n: '銀礦石' };
    kill();
    fx.loot(2, item, 1);
    assert.equal(view.children.length, 0);
    fx.loot(1, item, 3);
    assert.equal(view.children[0].textContent, '銀礦石 ×3');
    set('classic');
    kill();
    fx.loot(1, item, 1);
    assert.equal(view.children.length, 1);
    fx.loot(1, { ...item, relic: true }, 1);
    assert.equal(view.children[1].dataset.rank, 'relic');
    set('eco');
    ctx.getIconUrl = () => assert.fail('省電檔不應載入圖示');
    kill();
    fx.loot(1, item, 1);
    ctx.mapState.current = 'desert';
    stage.sync();
    fx.loot(1, item, 1);
    assert.equal(view.children.length, 3);
});

test('傭兵連射不擠占原版特效名額，省電時保留主角的特效計數且可清理', () => {
    const { ctx, set } = stageFixture();
    const native = read('js/09-vfx-render.js');
    function sourceOf(name) {
        const start = native.indexOf('function ' + name + '(');
        assert.ok(start >= 0);
        return native.slice(start, native.indexOf('\n}', start) + 2);
    }
    const layer = () => ({
        children: [], get childElementCount() { return this.children.length; },
        replaceChildren() { this.children = []; },
        appendChild(n) { this.children.push(n); n.parentElement = this; },
        remove() { this.parentElement.children = this.parentElement.children.filter(n => n !== this); },
        style: {}, animate: () => ({})
    });
    const base = layer();
    base.parentElement = layer();
    ctx.document.createElement = layer;
    ctx.DB.items.bow = { isBow: true };
    let expire;
    Object.assign(ctx, {
        _vfxLayer: () => base, _vfxMute: () => false, _partyMemberRect: ctx._vfxSlotRect,
        _arrowFxCache: [{ src: 'arrow' }], ARROW_FX_MS: 200,
        player: { eq: { wpn: { id: 'bow' } } },
        setTimeout(fn) { expire = fn; }, clearTimeout() {}, _vfxTrackCleanup: fn => fn
    });
    vm.runInContext(sourceOf('_reserveFieldFx') + '\n' + sourceOf('playArrowFx'), ctx);
    const ally = { eq: ctx.player.eq };
    for (let i = 0; i < 3; i++) ctx.playArrowFx(ally, { uid: 7 });
    assert.equal(base.childElementCount, 0);
    assert.equal(base.parentElement.children[0].childElementCount, 3);
    set('eco');
    ctx.playArrowFx(ally, { uid: 7 });
    assert.equal(base.parentElement.children[0].childElementCount, 0);
    ctx.playArrowFx(ctx.player, { uid: 7 });
    assert.equal(base.childElementCount, 1);
    assert.equal(base.children[0].hidden, true);
    expire();
    assert.equal(base.childElementCount, 0);
});

test('近戰分站、長距回程與命中閃光只讀取演出時間', () => {
    const { stage, actor, sprite, ctx, motions, set } = stageFixture();
    ctx._vfxSlotRect = () => ({ left: 680, top: 200, width: 100, height: 140 });
    const points = new Set();
    for (let lane = 0; lane < 8; lane++) {
        stage.attack(actor, sprite, 9, lane);
        const a = motions.at(-1);
        points.add(a.frames[1].translate);
        assert.ok(a.frames.every((f, i) => !i || f.offset > a.frames[i - 1].offset));
        a.currentTime = 0;
        assert.equal(stage.walking(sprite), false);
        assert.equal(stage.contactDelay(8), undefined);
        assert.ok(stage.contactDelay(9) > 0);
        assert.equal(stage.contactDelay(9), undefined);
        a.currentTime = a.contact.back;
        assert.equal(stage.walking(sprite), true);
    }
    assert.equal(points.size, 8);
    set('eco');
    assert.equal(stage.walking(sprite), false);
});

test('傷害分流、固定合計窗口及舊節點清理不影響新數字', () => {
    const { fx, ctx } = stageFixture();
    let now = 0;
    ctx.performance = { now: () => now };
    const show = (ele, dmg) => {
        const el = { style: {}, textContent: String(dmg), querySelector: () => null };
        el.release = fx.number(el, { uid: 7, cx: 600, top: 220, h: 100 }, dmg, ele, false);
        return el;
    };
    const first = show('normal', 100);
    now = 200;
    const sum = show('normal', 70);
    assert.equal(first.style.visibility, 'hidden');
    assert.equal(sum.textContent, '170 (2)');
    assert.notEqual(show('fire', 40).style.top, sum.style.top);
    first.release();
    now = 320;
    assert.equal(show('normal', 90).textContent, '90');
    assert.equal(sum.style.visibility, 'hidden');
});

test('連續掉寶十二格不重疊且一般物品不擠掉稀有物', () => {
    const { fx, view } = stageFixture();
    fx.kill(7, { left: 430, top: 220, width: 80, height: 120 }, { hc: .5, bc: .8 });
    for (let i = 0; i < 12; i++) fx.loot(7, { n: '寶物', legend: true }, 1);
    fx.loot(7, { n: '普通', gachaWeight: 10 }, 1);
    assert.equal(view.children.length, 12);
    assert.equal(new Set(view.children.map(n => n.style.left + '/' + n.style.top)).size, 12);
});

test('兩套死騎圖集均有完整八向四幀及裁邊定位', () => {
    for (const [pack, prefix] of [['boot', 'dk8'], ['extra', 'fdk8']]) {
        const { frames, meta } = JSON.parse(read('rpg/rpg-' + pack + '-bundle.json'));
        for (let d = 0; d < 8; d++) for (let i = 0; i < 4; i++) {
            const key = prefix + '_d' + d + '_walk_' + i;
            const { frame, sourceSize: size, spriteSourceSize: trim } = frames[key];
            const m = meta.metrics[key];
            const x = m.originX * size.w - trim.x, y = m.originY * size.h - trim.y;
            assert.ok(x >= 0 && x <= frame.w && y > 0 && y <= frame.h + 1, key);
        }
    }
});

test('狀態重繪解碼空檔仍沿用腳底定位，傷害避開整列名稱與徽章', () => {
    const { ctx, stage, view, fx } = stageFixture();
    const body = { complete: true, naturalWidth: 100, naturalHeight: 100, src: 'idle_0.png',
        getBoundingClientRect: () => ({ left: 400, top: 200, width: 108, height: 108 }) };
    ctx._mobImgAnchor = () => ({ hc: .5, vc: .5, bc: .8 });
    const slot = { dataset: { uid: '9' }, style: { getPropertyValue() {}, setProperty(k, v) { this[k] = v; } },
        getBoundingClientRect: () => ({ left: 400, top: 135, width: 108 }),
        querySelector: () => ({ querySelector: () => body }) };
    view.querySelectorAll = () => [slot];
    stage.align();
    assert.equal(stage.point(9).foot, 284);
    body.complete = false;
    stage.align();
    assert.equal(slot.style['--mob-foot'], '149px');
    ctx.performance = { now: () => 0 };
    const el = { style: {} };
    fx.number(el, { uid: 9, top: 200 }, 100, 'normal', false);
    assert.ok(parseFloat(el.style.top) < 135);
    stage.clear();
    assert.equal(stage.point(9), undefined);
});

test('補跑擊殺速率以相同期間的遊戲 Tick 為準，重置統計後重新取樣', () => {
    const dock = read('ui/l1-dock.js');
    const start = dock.indexOf('  function sampleIdleRates(');
    const ctx = vm.createContext({ state: { ticks: 40 }, _audit: { kills: 0, start: 1 },
        safeFloor: Math.floor, Date: { now: () => ctx.now }, now: 1000 });
    vm.runInContext('let idleRateSamples = [], lastRateRoleKey;\n' + dock.slice(start, dock.indexOf('\n  }', start) + 4), ctx);
    const p = { cls: 'knight', lv: 80, exp: 1, gold: 2 };
    assert.equal(ctx.sampleIdleRates(p, 100), null);
    ctx.now += 4000;
    ctx.state.ticks += 600;
    ctx._audit.kills += 90;
    assert.equal(ctx.sampleIdleRates(p, 100).tickKillsPerMin, 90);
    ctx._audit.start++;
    assert.equal(ctx.sampleIdleRates(p, 100), null);
});
