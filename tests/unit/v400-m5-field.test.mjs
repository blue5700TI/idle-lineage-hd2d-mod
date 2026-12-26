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

test('全部 15 種放置端 8 向變身圖集均有完整八向行走幀、精準定位、狀態切換與失敗冷卻重試', async () => {
    const packFiles = {
        boot: 'rpg/rpg-boot-bundle.json',
        extra: 'rpg/rpg-extra-bundle.json',
        zoneBoss: 'rpg/rpg-zone-boss-bundle.json',
        zoneTi2f: 'rpg/rpg-zone-ti2f-bundle.json'
    };
    const packData = Object.fromEntries(Object.entries(packFiles).map(([k, p]) => [k, JSON.parse(read(p))]));

    function createWalkEnv({ customFetch, vecDirFn } = {}) {
        const fetches = [];
        const imgDecodes = [];
        const rafQueue = [];
        let rafId = 0;
        let nowMs = 100000;
        const ctx = vm.createContext({
            L1_FIELD_STAGE: { mode: 'classic_hd2d' },
            MOD_RPG_BUNDLES: {
                bootJson: 'boot.json', bootPng: 'boot.png',
                extraJson: 'extra.json', extraPng: 'extra.png',
                zoneBossJson: 'zoneBoss.json', zoneBossPng: 'zoneBoss.png',
                zoneTi2fJson: 'zoneTi2f.json', zoneTi2fPng: 'zoneTi2f.png'
            },
            Date: { now: () => nowMs },
            Image: class {
                set src(v) { this._src = v; }
                decode() { imgDecodes.push(this._src); return Promise.resolve(); }
            },
            fetch(url) {
                fetches.push(url);
                if (customFetch) return customFetch(url);
                const key = url.replace('.json', '');
                return Promise.resolve({ ok: true, json: () => Promise.resolve(packData[key]) });
            },
            _vec2dir: vecDirFn || ((vx, vy) => (vx >= 0 ? 2 : 6)),
            requestAnimationFrame(fn) { rafQueue.push(fn); return ++rafId; },
            cancelAnimationFrame() {},
            document: {
                createElement() {
                    const calls = [];
                    return {
                        style: {}, dataset: {}, hidden: true, width: 0, height: 0,
                        getContext: () => ({ clearRect(...a) { calls.push(['clear', ...a]); }, drawImage(...a) { calls.push(['draw', ...a]); } }),
                        remove() { this._removed = true; },
                        _calls: calls
                    };
                }
            }
        });
        ctx.window = ctx;
        vm.runInContext(read('ui/l1-field-walk.js'), ctx);
        const makeEl = () => {
            const props = {};
            return {
                isConnected: true, children: [], attrs: {},
                style: {
                    setProperty(k, v) { props[k] = v; },
                    getPropertyValue(k) { return props[k] || ''; },
                    removeProperty(k) { delete props[k]; },
                    _props: props
                },
                appendChild(c) { this.children.push(c); },
                setAttribute(k, v) { this.attrs[k] = v; },
                removeAttribute(k) { delete this.attrs[k]; }
            };
        };
        const flush = async () => {
            for (let i = 0; i < 4; i++) await new Promise(r => setImmediate(r));
        };
        return { ctx, walk: ctx.L1_FIELD_WALK, fetches, imgDecodes, rafQueue, makeEl, flush, advanceNow: ms => { nowMs += ms; } };
    }

    const env = createWalkEnv();
    const { ctx, walk, fetches, imgDecodes, rafQueue, makeEl, flush } = env;
    const keys = walk.supportedKeys();
    assert.equal(keys.length, 15);

    // 1. 全部 15 種變身之 8 向 × walkFrames 幀定位都在合法裁邊範圍內
    for (const key of keys) {
        const spec = walk.getSpec(key);
        assert.ok(spec && packData[spec.pack], key);
        const { frames, meta } = packData[spec.pack];
        for (let d = 0; d < 8; d++) {
            for (let i = 0; i < spec.walkFrames; i++) {
                const fk = `${spec.prefix}_d${d}_walk_${i}`;
                const entry = frames[fk];
                const m = meta.metrics[fk];
                assert.ok(entry && m, fk);
                const { frame, sourceSize: size, spriteSourceSize: trim } = entry;
                const x = m.originX * size.w - trim.x, y = m.originY * size.h - trim.y;
                assert.ok(x >= 0 && x <= frame.w && y > 0 && y <= frame.h + 1, fk);
            }
        }
    }

    // 2. 冷啟動未綁定前 0 請求；同包多隻變身僅 fetch 一次
    assert.equal(fetches.length, 0);
    const elBapho = makeEl();
    const elDarkk = makeEl();
    const elKurt = makeEl();
    const elZombie = makeEl();
    walk.bind(elBapho, 'morph:巴風特', 'idle');
    walk.bind(elDarkk, 'morph:黑騎士', 'idle');
    walk.bind(elKurt, 'morph:克特', 'idle');
    walk.bind(elZombie, 'morph:人形殭屍', 'idle');
    await flush();
    assert.equal(fetches.filter(u => u === 'extra.json').length, 1);
    assert.equal(imgDecodes.filter(u => u === 'extra.png').length, 1);
    assert.equal(fetches.filter(u => u === 'zoneBoss.json').length, 1);
    assert.equal(fetches.filter(u => u === 'zoneTi2f.json').length, 1);

    // 3. 克特定位精準驗證（獨立 footY=22, cxOff=-16 與腳圈 CSS 變數）+ 回程方向反轉
    assert.equal(elKurt.style.getPropertyValue('--m5-foot-y'), '15px');
    assert.equal(elKurt.style.getPropertyValue('--m5-foot-x'), '-16px');
    const kurtSpec = walk.getSpec('morph:克特');
    const kf0 = packData.zoneBoss.frames['kurt8_d2_walk_0'];
    const km0 = packData.zoneBoss.meta.metrics['kurt8_d2_walk_0'];
    const kOx = km0.originX * kf0.sourceSize.w - kf0.spriteSourceSize.x;
    const kOy = km0.originY * kf0.sourceSize.h - kf0.spriteSourceSize.y;
    const anim = { currentTime: 10, playState: 'running', contact: { approach: 200, back: 2500, dx: 80, dy: 10, x: 80, y: 10 } };
    walk.move(elKurt, anim);
    rafQueue.shift()();
    const kCanvas = elKurt.children[0];
    assert.equal(kCanvas.hidden, false);
    assert.equal(elKurt.attrs['data-stride'], '');
    assert.equal(kCanvas.dataset.frame, 'kurt8_d2_walk_0');
    assert.equal(kCanvas.style.left, `calc(50% - ${kOx - kurtSpec.cxOff}px)`);
    assert.equal(kCanvas.style.bottom, `${kurtSpec.footY - kf0.frame.h + kOy}px`);

    // 回程 t >= back 時向量應反轉（vx = -x < 0 → dir = 6）
    anim.currentTime = 2505;
    rafQueue.shift()();
    assert.equal(kCanvas.dataset.frame, 'kurt8_d6_walk_0');
    walk.stop(elKurt);
    rafQueue.length = 0;

    // 4. 人形殭屍 6 幀輪播（確認第 5、6 幀 walk_4 / walk_5 可播放）與同尺寸切幀 clearRect
    const zAnim = { currentTime: 64 * 4 + 2, playState: 'running', contact: { approach: 600, back: 2500, dx: 80, dy: 10, x: 80, y: 10 } };
    walk.move(elZombie, zAnim);
    rafQueue.shift()();
    const zCanvas = elZombie.children[0];
    assert.equal(zCanvas.dataset.frame, 'zombie8_d2_walk_4');
    // 預先把寬高對齊下一幀以驗證 clearRect 路徑
    const zf5 = packData.zoneTi2f.frames['zombie8_d2_walk_5'].frame;
    zCanvas.width = zf5.w;
    zCanvas.height = zf5.h;
    zCanvas._calls.length = 0;
    zAnim.currentTime = 64 * 5 + 2;
    rafQueue.shift()();
    assert.equal(zCanvas.dataset.frame, 'zombie8_d2_walk_5');
    assert.ok(zCanvas._calls.some(c => c[0] === 'clear'));

    // 節點從 DOM 移除後，下一個 rAF 應自動停止並隱藏畫布
    elZombie.isConnected = false;
    rafQueue.shift()();
    assert.equal(zCanvas.hidden, true);
    assert.equal(elZombie.attrs['data-stride'], undefined);
    rafQueue.length = 0;

    // 5. 同節點換變身（克特 → 巴風特）應立刻隱藏舊幀並改用新前綴與新腳圈座標
    walk.bind(elKurt, 'morph:巴風特', 'idle');
    assert.equal(kCanvas.hidden, true);
    assert.equal(elKurt.attrs['data-stride'], undefined);
    assert.equal(elKurt.style.getPropertyValue('--m5-foot-y'), '63px');
    assert.equal(elKurt.style.getPropertyValue('--m5-foot-x'), '0px');
    anim.currentTime = 10;
    walk.move(elKurt, anim);
    rafQueue.shift()();
    assert.equal(kCanvas.dataset.frame, 'bapho8_d2_walk_0');

    // 6. 死亡與切換省電皆應清理畫布與腳圈變數
    walk.bind(elDarkk, 'morph:黑騎士', 'death');
    assert.equal(elDarkk.children[0]._removed, true);
    assert.equal(elDarkk.style.getPropertyValue('--m5-foot-y'), '');

    ctx.L1_FIELD_STAGE.mode = 'eco';
    walk.bind(elKurt, 'morph:巴風特', 'idle');
    assert.equal(kCanvas._removed, true);
    assert.equal(elKurt.style.getPropertyValue('--m5-foot-y'), '');

    // 7. 邊界：_vec2dir 回傳越界（9 / NaN）不可設 data-stride 使角色隱形
    const badDirEnv = createWalkEnv({ vecDirFn: () => 9 });
    const elBadDir = badDirEnv.makeEl();
    badDirEnv.walk.bind(elBadDir, 'morph:死亡騎士', 'idle');
    await badDirEnv.flush();
    badDirEnv.walk.move(elBadDir, { currentTime: 10, playState: 'running', contact: { approach: 200, back: 2500, dx: 80, dy: 10, x: 80, y: 10 } });
    badDirEnv.rafQueue.shift()();
    assert.equal(elBadDir.children[0].hidden, true);
    assert.equal(elBadDir.attrs['data-stride'], undefined);

    // 8. 邊界：單一變身缺幀只跳過自己不影響同包其他變身
    const brokenExtra = structuredClone(packData.extra);
    delete brokenExtra.frames['bapho8_d0_walk_0'];
    const partialEnv = createWalkEnv({
        customFetch: url => Promise.resolve({ ok: true, json: () => Promise.resolve(url === 'extra.json' ? brokenExtra : packData[url.replace('.json', '')]) })
    });
    const elBadBapho = partialEnv.makeEl(), elGoodDarkk = partialEnv.makeEl();
    partialEnv.walk.bind(elBadBapho, 'morph:巴風特', 'idle');
    partialEnv.walk.bind(elGoodDarkk, 'morph:黑騎士', 'idle');
    await partialEnv.flush();
    partialEnv.walk.move(elBadBapho, { currentTime: 10, playState: 'running', contact: { approach: 200, back: 2500, dx: 80, dy: 10, x: 80, y: 10 } });
    partialEnv.walk.move(elGoodDarkk, { currentTime: 10, playState: 'running', contact: { approach: 200, back: 2500, dx: 80, dy: 10, x: 80, y: 10 } });
    partialEnv.rafQueue.shift()();
    partialEnv.rafQueue.shift()();
    assert.equal(elBadBapho.children[0].hidden, true);
    assert.equal(elGoodDarkk.children[0].hidden, false);
    assert.equal(elGoodDarkk.children[0].dataset.frame, 'darkk8_d2_walk_0');

    // 9. 邊界：網路失敗不拋錯、冷卻期內不狂刷、超過冷卻期恢復後自動重試成功
    let failNetwork = true;
    const retryEnv = createWalkEnv({
        customFetch: url => failNetwork
            ? Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) })
            : Promise.resolve({ ok: true, json: () => Promise.resolve(packData[url.replace('.json', '')]) })
    });
    const elRetry = retryEnv.makeEl();
    retryEnv.walk.bind(elRetry, 'morph:克特', 'idle');
    await retryEnv.flush();
    assert.equal(retryEnv.fetches.length, 1);
    // 冷卻期內不重複請求
    retryEnv.walk.bind(elRetry, 'morph:克特', 'idle');
    await retryEnv.flush();
    assert.equal(retryEnv.fetches.length, 1);
    // 超過 15s 冷卻期且網路恢復，應自動重試成功
    failNetwork = false;
    retryEnv.advanceNow(16000);
    retryEnv.walk.bind(elRetry, 'morph:克特', 'idle');
    await retryEnv.flush();
    assert.equal(retryEnv.fetches.length, 2);
    retryEnv.walk.move(elRetry, { currentTime: 10, playState: 'running', contact: { approach: 200, back: 2500, dx: 80, dy: 10, x: 80, y: 10 } });
    retryEnv.rafQueue.shift()();
    assert.equal(elRetry.children[0].hidden, false);
    assert.equal(elRetry.children[0].dataset.frame, 'kurt8_d2_walk_0');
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
