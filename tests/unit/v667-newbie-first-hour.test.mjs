import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const Legion = require(join(ROOT, 'mod', 'mod-legion-prep.js'));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

const dbItems = {
    dagger: { n: '匕首', type: 'wpn', dmgS: 4, dmgL: 3, req: 'all' },
    club: { n: '木棒', type: 'wpn', dmgS: 12, dmgL: 12, req: 'all' },
    bow: { n: '弓', type: 'wpn', isBow: true, dmgS: 40, dmgL: 40, req: 'all' },
    helm: { n: '頭盔', type: 'arm', slot: 'helm', ac: 1, req: 'all' },
    helm2: { n: '抗魔法頭盔', type: 'arm', slot: 'helm', ac: 2, req: 'all' },
    plate: { n: '鏈甲', type: 'arm', slot: 'armor', ac: 4, req: 'knight' },
    bk1: { n: '魔法書(光箭)', type: 'skillbk', sk: 's1' },
    bk2: { n: '魔法書(高階)', type: 'skillbk', sk: 's2' },
    bk3: { n: '魔法書(他職)', type: 'skillbk', sk: 's3' }
};
const dbSkills = { s1: { n: '光箭', lv: 4 }, s2: { n: '高階', lv: 40 }, s3: { n: '他職' } };
const mage = (o = {}) => ({
    cls: 'mage', lv: 11, skills: [], eq: { wpn: { uid: 'w', id: 'dagger', en: 0 } },
    inv: ['club', 'bow', 'helm', 'helm2', 'plate', 'bk1', 'bk2', 'bk3'].map((id) => ({ uid: 'u_' + id, id, en: 0, cnt: 1 })), ...o
});
const run = (player) => Legion.collectBagHints({
    player, dbItems, dbSkills, currentSlot: 1, classicMode: false, enhanceCap: () => 15, whNoStore: [],
    skillReqLv: (sk) => sk.lv, isEnabled: () => true,
    readSlot: () => { throw new Error('提醒不該讀分身存檔'); }
});

test('v6.6.7 背包提醒：只列現在能學的魔法與各欄最佳裝備，弓不推給近戰，且不改玩家資料', () => {
    const p = mage();
    const before = JSON.stringify(p);
    const r = run(p);
    assert.deepEqual(r.books.map((b) => b.name), ['光箭']);
    assert.deepEqual(r.gear.map((g) => g.name), ['木棒', '抗魔法頭盔']);
    assert.equal(JSON.stringify(p), before);
});

test('v6.6.7 背包提醒：已學、等級不足、上鎖、高等角色都不提', () => {
    assert.deepEqual(run(mage({ skills: ['s1'] })).books, []);
    assert.deepEqual(run(mage({ lv: 3 })).books, []);
    assert.deepEqual(run(mage({ inv: mage().inv.map((i) => ({ ...i, lock: true })) })), { books: [], gear: [] });
    assert.deepEqual(run(mage({ lv: 31 })).gear, []);
});

test('v6.6.7 指引卡樣式不可放回 min-width:769px；離線結算解旗標後要補刷畫面', () => {
    const css = read('styles/windows.css');
    const at = css.indexOf('.l1-newbie-guide-card {');
    const head = css.slice(0, at).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.equal((head.match(/{/g) || []).length, (head.match(/}/g) || []).length, '指引卡必須在最外層');
    assert.match(read('core/offline-engine.js'), /catchingUp = false;[^\n]*\n\s*stamp\(\);[\s\S]{0,200}?updateUI\(\)/);
});
