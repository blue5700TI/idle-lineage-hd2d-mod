import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);
const FIELD_DB = require('../../data/db-field-scenes.js');
const STAGE_IDLE = require('../../ui/l1-stage-idle.js');

function readJpegDimensions(buf) {
    assert.equal(buf[0], 0xff);
    assert.equal(buf[1], 0xd8);
    let pos = 2;
    while (pos + 9 < buf.length) {
        if (buf[pos] !== 0xff) { pos++; continue; }
        const marker = buf[pos + 1];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
            return { height: buf.readUInt16BE(pos + 5), width: buf.readUInt16BE(pos + 7) };
        }
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
            pos += 2; continue;
        }
        const segLen = buf.readUInt16BE(pos + 2);
        pos += 2 + segLen;
    }
    throw new Error('SOF marker not found in JPEG');
}

test('v4.0 M4: 全 16 張分區 HD-2D 野外大底圖實存於 rpg/arenas/ 且皆為精準 1600×900 JPEG', () => {
    const themes = FIELD_DB.FIELD_THEME_ASSETS;
    const keys = Object.keys(themes);
    assert.equal(keys.length, 16, '應具備既有 6 張＋M4 新增 10 張共 16 張主題大底圖');

    for (const k of keys) {
        const url = themes[k];
        assert.ok(url.startsWith('rpg/arenas/field_') && url.includes('_hd.jpg'), `${k} 須存放於 rpg/arenas/ 命名空間`);
        const rel = url.split('?')[0];
        const full = join(ROOT, rel);
        assert.equal(existsSync(full), true, `找不到野外大底圖：${rel}`);
        const dim = readJpegDimensions(readFileSync(full));
        assert.equal(dim.width, 1600, `${rel} 寬度須為 1600`);
        assert.equal(dim.height, 900, `${rel} 高度須為 900`);
    }
});

test('v4.0 M4: db-field-scenes 覆蓋 130+ 高頻野外與地監鍵名，且 syncBattleViewBackdrop 精準 O(1) 匹配並可逆還原', () => {
    const map = FIELD_DB.FIELD_HD_BACKDROPS;
    const allKeys = Object.keys(map);
    assert.ok(allKeys.length >= 130, `應覆蓋至少 130 個野外／地監檔名鍵（目前 ${allKeys.length}）`);

    // 每筆映射目標檔案均必須實存
    for (const fname of allKeys) {
        const rel = map[fname].split('?')[0];
        assert.equal(existsSync(join(ROOT, rel)), true, `${fname} 對應之底圖 ${rel} 不存在`);
    }

    // 抽測 10 大新區域主題的精準映射、URL 編碼支援、冪等性與可逆還原
    const probes = [
        ['古魯丁地監6樓.jpg', 'field_deep_dungeon_hd.jpg'],
        ['象牙塔7樓.jpg', 'field_ivory_tower_hd.jpg'],
        ['伊娃王國.jpg', 'field_heine_water_hd.jpg'],
        ['龍之谷地監5樓.jpg', 'field_dragon_dungeon_hd.jpg'],
        ['傲慢之塔51~60樓.jpg', 'field_pride_upper_hd.jpg'],
        ['歐瑞雪原.jpg', 'field_oren_snow_hd.jpg'],
        ['底比斯 沙漠.jpg', 'field_desert_ant_hd.jpg'],
        ['夢幻之島.jpg', 'field_dream_island_hd.jpg'],
        ['遺忘之島.jpg', 'field_forgotten_island_hd.jpg'],
        ['魔族神殿.jpg', 'field_dark_citadel_hd.jpg'],
    ];

    for (const [fname, expectedFile] of probes) {
        const attrs = {};
        const rawBg = `url("assets/area/1920x1080/${encodeURIComponent(fname)}")`;
        const bvEl = {
            style: { backgroundImage: rawBg },
            getAttribute: (k) => (k in attrs ? attrs[k] : null),
            setAttribute: (k, v) => { attrs[k] = String(v); },
            removeAttribute: (k) => { delete attrs[k]; }
        };
        const fakeDoc = { getElementById: (id) => (id === 'battle-view' ? bvEl : null) };
        assert.equal(STAGE_IDLE.syncBattleViewBackdrop(fakeDoc), true, `${fname} 應觸發 HD 置換`);
        assert.ok(bvEl.style.backgroundImage.includes(expectedFile), `${fname} 應對應 ${expectedFile}`);
        assert.equal(bvEl.getAttribute('data-l1-field'), fname);
        assert.equal(STAGE_IDLE.syncBattleViewBackdrop(fakeDoc), false, `${fname} 重複同步須冪等`);
        assert.equal(STAGE_IDLE.restoreBattleViewBackdrop(fakeDoc), true, `${fname} 須可完整還原`);
        assert.equal(bvEl.style.backgroundImage, rawBg);
    }
});
