import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import vm from 'node:vm';

const ROOT = resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);
const SHELL = require('../../mod/mod-shell-integrate.js');
const ASSISTANT = require('../../mod/mod-assistant.js');

function makeMiniEl(id, tag = 'DIV') {
    const cls = new Set();
    const attrs = new Map();
    const listeners = {};
    const el = {
        id: id || '',
        tagName: tag,
        style: {},
        children: [],
        parentNode: null,
        isConnected: true,
        _html: '',
        get innerHTML() { return this._html; },
        set innerHTML(v) { this._html = String(v); },
        textContent: '',
        className: '',
        classList: {
            add: (...xs) => xs.forEach((x) => cls.add(x)),
            remove: (...xs) => xs.forEach((x) => cls.delete(x)),
            toggle: (x, force) => {
                if (force === undefined) {
                    if (cls.has(x)) { cls.delete(x); return false; }
                    cls.add(x); return true;
                }
                if (force) cls.add(x); else cls.delete(x);
                return !!force;
            },
            contains: (x) => cls.has(x)
        },
        setAttribute: (k, v) => attrs.set(k, String(v)),
        getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
        removeAttribute: (k) => attrs.delete(k),
        addEventListener: (ev, fn) => {
            if (!listeners[ev]) listeners[ev] = [];
            listeners[ev].push(fn);
        },
        click: () => { (listeners.click || []).forEach((fn) => fn({ target: el, stopPropagation() {} })); },
        appendChild: (ch) => { ch.parentNode = el; el.children.push(ch); return ch; },
        insertBefore: (ch, ref) => {
            ch.parentNode = el;
            const idx = el.children.indexOf(ref);
            if (idx >= 0) el.children.splice(idx, 0, ch);
            else el.children.push(ch);
            return ch;
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        get firstChild() { return el.children[0] || null; }
    };
    return el;
}

test('v3.0-Phase2: mod_shell_integrate registers before enabled() and gates mod-bootstrap floating bar', () => {
    const shellSrc = readFileSync(join(ROOT, 'mod/mod-shell-integrate.js'), 'utf8');
    const regIdx = shellSrc.indexOf('AFK_TOGGLES.register(');
    const bodyEnabledIdx = shellSrc.indexOf('AFK_TOGGLES.enabled(');
    assert.ok(regIdx >= 0 && bodyEnabledIdx > regIdx, 'register must appear before enabled()');

    const bootSrc = readFileSync(join(ROOT, 'mod/mod-bootstrap.js'), 'utf8');
    assert.match(bootSrc, /MOD_SHELL_INTEGRATE[\s\S]{0,160}isEnabled\(\)/, 'mod-bootstrap must respect MOD_SHELL_INTEGRATE.isEnabled()');

    // 停用開關時：不掛 l1-integrated，且 bootstrap 建立 #mod-private-bar
    const nodes = new Map();
    const docOff = {
        readyState: 'complete',
        documentElement: makeMiniEl('html', 'HTML'),
        head: makeMiniEl('head', 'HEAD'),
        body: makeMiniEl('body', 'BODY'),
        createElement: (tag) => {
            const el = makeMiniEl('', tag.toUpperCase());
            el.querySelector = () => makeMiniEl('sub', 'BUTTON');
            return el;
        },
        getElementById: (id) => nodes.get(id) || null,
        querySelector: () => null,
        addEventListener: () => {}
    };
    docOff.body.appendChild = (ch) => { if (ch.id) nodes.set(ch.id, ch); return makeMiniEl().appendChild.call(docOff.body, ch); };
    const ctxOff = {
        console,
        setTimeout,
        clearTimeout,
        setInterval: () => 0,
        document: docOff,
        AFK_TOGGLES: { register: () => {}, enabled: (id) => id !== 'mod_shell_integrate' }
    };
    ctxOff.window = ctxOff;
    ctxOff.globalThis = ctxOff;
    vm.runInNewContext(shellSrc, ctxOff);
    assert.equal(docOff.documentElement.classList.contains('l1-integrated'), false);
    vm.runInNewContext(bootSrc, ctxOff);
    assert.ok(nodes.has('mod-private-bar'), 'disabling mod_shell_integrate must restore #mod-private-bar');

    // 啟用開關時：掛上 l1-integrated，且 bootstrap 不再建立 #mod-private-bar
    const nodesOn = new Map();
    const docOn = {
        readyState: 'complete',
        documentElement: makeMiniEl('html', 'HTML'),
        head: makeMiniEl('head', 'HEAD'),
        body: makeMiniEl('body', 'BODY'),
        createElement: (tag) => {
            const el = makeMiniEl('', tag.toUpperCase());
            el.querySelector = () => makeMiniEl('sub', 'BUTTON');
            return el;
        },
        getElementById: (id) => nodesOn.get(id) || null,
        querySelector: () => null,
        addEventListener: () => {}
    };
    docOn.head.appendChild = (ch) => { if (ch.id) nodesOn.set(ch.id, ch); return ch; };
    docOn.body.appendChild = (ch) => { if (ch.id) nodesOn.set(ch.id, ch); return ch; };
    const ctxOn = {
        console,
        setTimeout,
        clearTimeout,
        setInterval: () => 0,
        document: docOn,
        AFK_TOGGLES: { register: () => {}, enabled: () => true }
    };
    ctxOn.window = ctxOn;
    ctxOn.globalThis = ctxOn;
    vm.runInNewContext(shellSrc, ctxOn);
    assert.equal(docOn.documentElement.classList.contains('l1-integrated'), true);
    vm.runInNewContext(bootSrc, ctxOn);
    assert.equal(nodesOn.has('mod-private-bar'), false, 'enabling mod_shell_integrate must suppress #mod-private-bar');
});

test('v3.0-Phase2: MOD_WORKBENCH mounts/unmounts sections cleanly and pauses on open()/restores on close()', () => {
    const wbSrc = readFileSync(join(ROOT, 'mod/mod-workbench.js'), 'utf8');
    const host = makeMiniEl('test-host');
    const slot = makeMiniEl('slot');
    host.querySelector = (sel) => {
        if (sel === '.mod-wb-body-slot') return slot;
        if (sel === '.mod-wb-host-bar') return host._hasBar ? makeMiniEl('bar') : null;
        return null;
    };
    const origSetInner = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(host), 'innerHTML');
    void origSetInner;
    let bodyInner = '';
    const hostProxy = makeMiniEl('inline-host');
    const expBtn = makeMiniEl('exp-btn', 'BUTTON');
    const bodySlot = makeMiniEl('body-slot');
    Object.defineProperty(bodySlot, 'innerHTML', {
        get: () => bodyInner,
        set: (v) => { bodyInner = String(v); }
    });
    let hostHtml = '';
    Object.defineProperty(hostProxy, 'innerHTML', {
        get: () => hostHtml,
        set: (v) => {
            hostHtml = String(v);
            if (!v) { bodyInner = ''; }
        }
    });
    hostProxy.querySelector = (sel) => {
        if (sel === '.mod-wb-body-slot') return hostHtml.includes('mod-wb-body-slot') ? bodySlot : null;
        if (sel === '.mod-wb-host-bar') return hostHtml.includes('mod-wb-host-bar') ? makeMiniEl('bar') : null;
        if (sel === '[data-wb-expand]') return hostHtml.includes('data-wb-expand') ? expBtn : null;
        return null;
    };

    const modalBody = makeMiniEl('mod-wb-body');
    const modalRoot = makeMiniEl('mod-workbench-modal');
    modalRoot.querySelector = (sel) => {
        if (sel === '#mod-wb-body') return modalBody;
        if (sel === '#mod-wb-close') return makeMiniEl('mod-wb-close', 'BUTTON');
        return null;
    };
    modalRoot.querySelectorAll = () => [];

    const ctx = {
        console,
        setTimeout,
        clearTimeout,
        document: {
            head: makeMiniEl('head', 'HEAD'),
            body: makeMiniEl('body', 'BODY'),
            createElement: () => modalRoot,
            addEventListener: () => {}
        },
        MOD_BAG_CORE: {
            filterItems: (x) => x || [],
            evaluateDisposition: () => ({ dispose: [], summary: { totalDisposeItems: 0, estGold: 0, protectedCounts: { equipped: 0, lockedOrSpecial: 0, value: 0, keepCap: 0 } } })
        },
        MOD_ANALYTICS: { summarize: () => ({ totals: { expPerHrTotal: 0, expPerHrCombat: 0, netGoldPerHr: 0, killsPerHr: 0, kills: 0, deaths: 0, lowSample: true }, rows: [] }) },
        MOD_SIMULATOR: require('../../mod/mod-simulator.js'),
        MOD_SMART_AFK: { getConfig: () => ({ goal: 'exp', autoExecute: false, minStaySec: 300, switchCooldownSec: 600, maxSwitchesPerDay: 8, minGoldReserve: 50000, minPotions: 30, deathThreshold: 2 }), getRecommendations: () => [], getLog: () => [] },
        MOD_SQUAD_CMD: { TEMPLATE_ORDER: ['balanced'], SQUAD_TEMPLATES: { balanced: { id: 'balanced', label: '攻守平衡', tacticMode: 'assist', healThresholdPct: 60, desc: '預設' } }, getActiveTemplateId: () => 'balanced', getLedgerRows: () => [], getLiveContext: () => ({ loaded: false, allies: [], gearInv: [], itemDb: {} }) },
        MOD_SANDBOX_RULES: { isActive: () => false, getRules: () => ({ enabled: false, expMult: 1, goldMult: 1, dropMult: 1, enhanceBonusPct: 0, mobPowerMult: 1 }), RULE_LIMITS: { expMult: [0.5, 5], goldMult: [0.5, 5], dropMult: [0.5, 5], enhanceBonusPct: [0, 30], mobPowerMult: [0.5, 3] } },
        AFK_TOGGLES: { enabled: () => true }
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.runInNewContext(wbSrc, ctx);

    const ok = ctx.MOD_WORKBENCH.mountSection('sim', hostProxy, { compact: true, subTab: 'calc', hideSimSubTabs: true, showExpandBtn: true });
    assert.equal(ok, true);
    assert.equal(hostProxy.classList.contains('mod-wb-compact'), true);
    assert.ok(hostHtml.includes('data-wb-expand="sim"'));
    assert.ok(bodyInner.includes('mod-calc-type'), 'mounting sim calc should render calculator inputs');
    assert.equal(bodyInner.includes('data-sim-sub="ab"'), false, 'hideSimSubTabs must omit duplicate top sim switcher');

    // open() 應暫停並清空內嵌宿主避免重複 DOM ID，close() 應恢復渲染
    ctx.MOD_WORKBENCH.open('enhance');
    assert.equal(hostHtml, '', 'open() must temporarily clear mounted host');
    ctx.MOD_WORKBENCH.close();
    assert.ok(bodyInner.includes('mod-calc-type'), 'close() must restore mounted host');

    ctx.MOD_WORKBENCH.unmountSection(hostProxy);
    assert.equal(hostHtml, '');
});

test('v3.0-Phase2: MOD_ASSISTANT.runAction routes all ACTION_TARGETS natively when integrated and falls back when disabled', () => {
    const shellSrc = readFileSync(join(ROOT, 'mod/mod-shell-integrate.js'), 'utf8');
    const astSrc = readFileSync(join(ROOT, 'mod/mod-assistant.js'), 'utf8');

    const colRight = makeMiniEl('col-right');
    const contentPanel = makeMiniEl('tab-content-panel');
    const tabMap = {};
    ['stats', 'equip', 'weapons', 'armors', 'items', 'audit', 'automation'].forEach((k) => {
        tabMap[k] = makeMiniEl('tab-' + k);
        tabMap[k].classList.add('hidden');
        contentPanel.appendChild(tabMap[k]);
    });
    const squadPanel = makeMiniEl('squad-panel');
    squadPanel.style.display = 'none';
    const subbar = makeMiniEl('mod-right-subbar');
    const pane = makeMiniEl('mod-inline-pane');
    colRight.appendChild(subbar);
    colRight.appendChild(contentPanel);

    const nodes = new Map([
        ['col-right', colRight],
        ['tab-content-panel', contentPanel],
        ['squad-panel', squadPanel],
        ['mod-right-subbar', subbar],
        ['mod-inline-pane', pane],
        ...Object.entries(tabMap).map(([k, v]) => ['tab-' + k, v])
    ]);
    subbar.querySelectorAll = () => [];
    pane.querySelectorAll = () => [];

    const switchedTabs = [];
    const mountedCalls = [];
    const wbOpened = [];
    const rpgOpened = [];
    let equipEmb = null;
    let squadTab = 'team';

    const ctx = {
        console,
        setTimeout,
        clearTimeout,
        setInterval: () => 0,
        AFK_TOGGLES: { register: () => {}, enabled: () => true, list: () => [] },
        document: {
            readyState: 'loading',
            documentElement: makeMiniEl('html', 'HTML'),
            head: makeMiniEl('head', 'HEAD'),
            body: makeMiniEl('body', 'BODY'),
            createElement: (tag) => {
            const el = makeMiniEl('', tag.toUpperCase());
            el.querySelector = () => makeMiniEl('sub', 'BUTTON');
            return el;
        },
            getElementById: (id) => nodes.get(id) || null,
            querySelector: (sel) => {
                const m = sel.match(/switchTab\('([^']+)'/);
                if (m) return makeMiniEl('tabbtn-' + m[1], 'BUTTON');
                return null;
            },
            addEventListener: () => {}
        },
        switchTab: (t) => { switchedTabs.push(t); },
        switchSquadTab: (t) => { squadTab = t; },
        setEquipmentPanelEmbedded: (v) => { equipEmb = !!v; },
        renderAuditTab: () => {},
        syncNpcLanguageSetting: () => {},
        MOD_WORKBENCH: {
            mountSection: (sec, _el, o) => { mountedCalls.push({ sec, subTab: o && o.subTab }); return true; },
            unmountSection: () => true,
            open: (t) => wbOpened.push(t)
        },
        MOD_RPG: { open: (o) => rpgOpened.push(o), warmup: async () => {} },
        MOD_PRIVATE_HUB: { openVaultModal: () => {} }
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;

    vm.runInNewContext(shellSrc, ctx);
    vm.runInNewContext(astSrc, ctx);

    // 驗證全數 ACTION_TARGETS 加上設定頁捷徑
    for (const tgt of [...ASSISTANT.ACTION_TARGETS, 'workbench:sim:calc', 'settings:plugins']) {
        assert.equal(ctx.MOD_ASSISTANT.runAction(tgt), true, `target ${tgt} must succeed`);
    }
    assert.ok(switchedTabs.includes('weapons'));
    assert.ok(switchedTabs.includes('equip'));
    assert.ok(switchedTabs.includes('audit'));
    assert.ok(switchedTabs.includes('automation'));
    assert.equal(equipEmb, false, 'switching to sim must turn off embedded equipment paperdoll');
    assert.equal(rpgOpened.length, 1);
    assert.equal(rpgOpened[0].autoOpenBossHall, true);
    // 單人隱藏 squad-panel 時，workbench:squad 應平滑退回寬版工作台而非靜默失敗
    assert.deepEqual([...wbOpened], ['squad']);
    assert.equal(squadTab, 'team');

    // 有傭兵顯示 #squad-panel 時，workbench:squad 直接切換至戰術指揮第 3 分頁
    squadPanel.style.display = '';
    assert.equal(ctx.MOD_ASSISTANT.runAction('workbench:squad'), true);
    assert.equal(squadTab, 'cmd');

    // 驗證停用 mod_shell_integrate 時回退舊行為
    ctx.AFK_TOGGLES.enabled = (id) => id !== 'mod_shell_integrate';
    wbOpened.length = 0;
    assert.equal(ctx.MOD_ASSISTANT.runAction('workbench:bag'), true);
    assert.deepEqual([...wbOpened], ['bag']);
});

test('v3.0-Phase2: index.html and afk-plugin-block.html pair mod-shell-integrate.js before mod-bootstrap.js', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const block = readFileSync(join(ROOT, 'scripts/afk-plugin-block.html'), 'utf8');
    for (const [label, src] of [['index.html', html], ['afk-plugin-block.html', block]]) {
        const idxTheme = src.indexOf('mod/mod-theme-lineage.js');
        const idxShell = src.indexOf('mod/mod-shell-integrate.js');
        const idxBoot = src.indexOf('mod/mod-bootstrap.js');
        assert.ok(idxTheme >= 0 && idxShell > idxTheme && idxBoot > idxShell, `${label} must load mod-theme-lineage -> mod-shell-integrate -> mod-bootstrap`);
    }
    assert.ok(SHELL && typeof SHELL.navigate === 'function');
    assert.ok(SHELL.SUBBAR_GROUPS.equip && SHELL.SUBBAR_GROUPS.audit && SHELL.SUBBAR_GROUPS.automation);
});

test('v3.0-Phase2: mod-shell-integrate follows UMD dual-mount, try/catch, and zero forbidden terms', () => {
    const src = readFileSync(join(ROOT, 'mod/mod-shell-integrate.js'), 'utf8');
    assert.ok(src.includes('module.exports = api') && src.includes('root.MOD_SHELL_INTEGRATE = api'));
    assert.ok(src.includes('try {') && src.includes('} catch (e)'));
    const FORBIDDEN = ['坯子', '單抽', '裸衝', '概率', '默認', '詞條', '拉滿', '信息', '界面']; // lint-allow-forbidden
    for (const w of FORBIDDEN) {
        assert.equal(src.includes(w), false, `forbidden term "${w}" must not appear in mod-shell-integrate.js`);
    }
});

test('v3.0: syncLoadSelectedMeta renders emoji-free classical plaque, toggles AFK_TRAD and hides on empty slot', () => {
    const shellSrc = readFileSync(join(ROOT, 'mod/mod-shell-integrate.js'), 'utf8');
    const nodes = new Map();
    let tradOn = false;
    let hiddenCb = { checked: false };
    let isSelectedFilled = true;
    let selectedSlot = '1';

    function makeNode(id, tag = 'DIV') {
        const cls = new Set();
        let htmlVal = '';
        const listeners = {};
        const el = {
            id,
            tagName: tag,
            style: { display: '' },
            classList: {
                add: (c) => cls.add(c),
                remove: (c) => cls.delete(c),
                contains: (c) => cls.has(c)
            },
            children: [],
            appendChild: (c) => {
                el.children.push(c);
                if (c && c.id) nodes.set(c.id, c);
                return c;
            },
            addEventListener: (ev, fn) => { listeners[ev] = fn; },
            trigger: (ev) => { if (listeners[ev]) listeners[ev]({ stopPropagation() {} }); },
            querySelector: (sel) => {
                if (sel === '.afk-trad-cb input[type="checkbox"]') return hiddenCb;
                return null;
            },
            getAttribute: (k) => (k === 'data-slot' ? selectedSlot : ''),
            contains: () => false
        };
        Object.defineProperty(el, 'innerHTML', {
            get: () => htmlVal,
            set: (v) => {
                htmlVal = String(v);
                if (htmlVal.includes('id="mod-load-trad-btn"')) {
                    const btn = makeNode('mod-load-trad-btn', 'BUTTON');
                    nodes.set('mod-load-trad-btn', btn);
                } else {
                    nodes.delete('mod-load-trad-btn');
                }
            }
        });
        if (id) nodes.set(id, el);
        return el;
    }

    const actionPanel = makeNode('load-action-panel', 'DIV');
    const selectedCard = {
        getAttribute: (k) => (k === 'data-slot' ? selectedSlot : ''),
        classList: { contains: (c) => c === 'filled' && isSelectedFilled },
        querySelector: (sel) => (sel === '.afk-trad-cb input[type="checkbox"]' ? hiddenCb : null)
    };

    const doc = {
        readyState: 'complete',
        head: { appendChild: () => {} },
        documentElement: { classList: { add: () => {}, remove: () => {}, contains: () => true } },
        body: { classList: { contains: () => false } },
        getElementById: (id) => nodes.get(id) || null,
        querySelector: (sel) => {
            if (sel === '#load-slot-grid .load-slot-card.selected') return selectedCard;
            return null;
        },
        querySelectorAll: () => [],
        createElement: (tag) => makeNode('', tag.toUpperCase()),
        addEventListener: () => {}
    };

    const ctx = {
        console,
        setInterval: () => 0,
        document: doc,
        AFK_TOGGLES: { register: () => {}, enabled: () => true },
        MOD_LINEAGE_THEME: { isEnabled: () => true },
        AFK_SLOTINFO: {
            read: () => ({ mapName: '說話之島村莊', idleText: '⏱ 已掛機 52 分鐘', sherine: '' })
        },
        AFK_TRAD: {
            isOn: () => tradOn,
            setOn: (_slot, val) => { tradOn = !!val; }
        }
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;

    vm.runInNewContext(shellSrc, ctx);
    assert.ok(ctx.MOD_SHELL_INTEGRATE.syncLoadSelectedMeta() === true);
    const meta = nodes.get('mod-load-slot-meta');
    assert.ok(meta && meta.style.display === 'block');
    assert.ok(meta.innerHTML.includes('所在：說話之島村莊'));
    assert.ok(meta.innerHTML.includes('離線：52 分鐘'));
    assert.equal(meta.innerHTML.includes('📍'), false, 'Must not contain pin emoji');
    assert.equal(meta.innerHTML.includes('⏱'), false, 'Must not contain clock emoji');
    assert.ok(meta.innerHTML.includes('◇ 傳統掉裝：關'));

    // 點擊傳統開關應寫入 AFK_TRAD 並同步隱藏 checkbox 與文字
    nodes.get('mod-load-trad-btn').trigger('click');
    assert.equal(tradOn, true);
    assert.equal(hiddenCb.checked, true);
    assert.ok(meta.innerHTML.includes('◆ 傳統掉裝：開'));

    // 切至空槽位時必須完全隱藏
    isSelectedFilled = false;
    assert.equal(ctx.MOD_SHELL_INTEGRATE.syncLoadSelectedMeta(), false);
    assert.equal(meta.style.display, 'none');
});
