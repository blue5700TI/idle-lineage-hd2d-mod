import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const fn = (src, name) => {
    const i = src.indexOf(`function ${name}(`);
    assert.ok(i >= 0, name);
    return src.slice(i, src.indexOf('\n}', i) + 2);
};

test('v6.6.11 省電：預覽面板沒開就不佔每一幀', () => {
    const calls = [];
    const ctx = vm.createContext({ requestAnimationFrame: () => calls.push('raf'), setTimeout: (_f, ms) => calls.push(ms), performance });
    vm.runInContext(fn(read('js/13-shop-save.js'), '_previewAnimNext'), ctx);
    ctx._previewAnimNext(() => {}, { closest: () => null });
    ctx._previewAnimNext(() => {}, { closest: () => ({}) });
    ctx._previewAnimNext(() => {}, null);
    assert.deepEqual(calls, ['raf', 400, 400]);
});

test('v6.6.11 省電：日誌同一幀只捲一次，期間被鎖定就不捲', () => {
    const q = [];
    const ctx = vm.createContext({ requestAnimationFrame: (f) => q.push(f) });
    const src = read('js/01-drops-config.js');
    vm.runInContext('var _logScrollPending = new Set();' + fn(src, '_logScrollBottom'), ctx);
    const el = { scrollTop: 0, scrollHeight: 500 };
    for (let i = 0; i < 5; i++) ctx._logScrollBottom(el, () => false);
    assert.equal(q.length, 1);
    q.pop()();
    assert.equal(el.scrollTop, 500);
    el.scrollTop = 100;
    ctx._logScrollBottom(el, () => true);
    q.pop()();
    assert.equal(el.scrollTop, 100);
    assert.equal(src.split('if (_logScrollPending.has(el)) return;').length - 1, 4, '三個捲動監聽都要略過程式自己的捲動');
});

test('v6.6.11 省電：2D 張數上限只影響觸控裝置與省電檔', () => {
    const src = read('rpg/rpg-scene-renderer.js');
    const i = src.indexOf('applyFrameCap: function'), body = src.slice(i + 'applyFrameCap: '.length, src.indexOf('\n            },', i) + 14);
    for (const [coarse, save, limit] of [[false, false, 0], [true, false, 92], [false, true, 36], [true, true, 36]]) {
        const loop = { fpsLimit: -1, raf: {}, step() { return 'step'; }, stepLimitFPS() { return 'limit'; } };
        const cap = vm.runInNewContext(`(${body})`, { matchMedia: () => ({ matches: coarse }) });
        cap.call({ game: { loop } }, save);
        assert.equal(loop.fpsLimit, limit);
        assert.equal(loop.hasFpsLimit, limit > 0);
        assert.equal(loop.raf.callback(), limit ? 'limit' : 'step');
    }
});

test('v6.6.11 省電：設定選省電，2D 進場就是省電檔且保留材質地面', () => {
    assert.match(read('rpg/rpg-scene.js'), /eco: 'powersave', classic: 'classic'/);
    assert.match(read('rpg/rpg-scene-renderer.js'), /useHdEnv = quality !== 'classic'/);
});

test('v6.6.11 省電：戰鬥畫面的共同外層不再掛 :has()', () => {
    const css = ['css/style.css', 'styles/l1-field-stage.css', 'styles/client-shell.css', 'core/world-systems.js'].map(read).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(css, /html:has\(#battle-view/);
    assert.doesNotMatch(css, /#game-screen:has\(/);
    assert.doesNotMatch(css, /#mob-list(:not\()?:has\(\.mob-back/);
    assert.match(read('js/09-vfx-render.js'), /classList\.toggle\('has-back', !!_back\)/);
    const stage = read('ui/l1-field-stage.js');
    assert.match(stage, /documentElement\?\.setAttribute\?\.\('data-m5', quality\)/);
    assert.match(stage, /documentElement\?\.removeAttribute\?\.\('data-m5'\)/);
});
