import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MOD_SQUAD_CMD = require('../../mod/mod-squad-cmd.js');
const MOD_BOSS_HALL = require('../../rpg/rpg-boss-hall.js');

const SAMPLE_DB = {
    wpn_knight_sword: { id: 'wpn_knight_sword', n: '騎士大劍', type: 'wpn', slot: 'wpn', req: 'knight', maxEn: 15 },
    wpn_mage_wand: { id: 'wpn_mage_wand', n: '巫師魔杖', type: 'wpn', slot: 'wpn', req: 'mage', maxEn: 15 },
    wpn_all_dagger: { id: 'wpn_all_dagger', n: '短劍', type: 'wpn', slot: 'wpn', req: 'all', maxEn: 15 },
    arm_plate: { id: 'arm_plate', n: '鋼鐵盔甲', type: 'arm', slot: 'arm', req: 'knight,royal', maxEn: 15 }
};

test('v2.1.0 MOD-07 provides 5 squad templates with valid tactics and heal thresholds', () => {
    assert.equal(MOD_SQUAD_CMD.TEMPLATE_ORDER.length, 5);
    for (const id of MOD_SQUAD_CMD.TEMPLATE_ORDER) {
        const tpl = MOD_SQUAD_CMD.SQUAD_TEMPLATES[id];
        assert.ok(tpl);
        assert.ok(MOD_SQUAD_CMD.VALID_TACTICS.includes(tpl.tacticMode));
        assert.ok(tpl.healThresholdPct > 0 && tpl.healThresholdPct < 100);
    }
});

test('v2.1.0 MOD-07 rejects cross-class equipment transfer', () => {
    const merc = { cls: 'knight', name: '巴爾騎士' };
    const wand = { uid: 'u_wand_1', id: 'wpn_mage_wand', en: 6 };
    const res = MOD_SQUAD_CMD.validateMercEquipTransfer(
        merc,
        wand,
        { inv: [wand], mercEq: {}, slot: 'wpn' },
        { itemDb: SAMPLE_DB }
    );
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'class_mismatch');
});

test('v2.1.0 MOD-07 rejects locked items for both lock and locked flags', () => {
    const merc = { cls: 'knight' };
    const it1 = { uid: 'u1', id: 'wpn_knight_sword', en: 7, lock: true };
    const it2 = { uid: 'u2', id: 'wpn_knight_sword', en: 7, locked: true };

    const r1 = MOD_SQUAD_CMD.validateMercEquipTransfer(merc, it1, { inv: [it1], mercEq: {}, slot: 'wpn' }, { itemDb: SAMPLE_DB });
    const r2 = MOD_SQUAD_CMD.validateMercEquipTransfer(merc, it2, { inv: [it2], mercEq: {}, slot: 'wpn' }, { itemDb: SAMPLE_DB });
    assert.equal(r1.ok, false);
    assert.equal(r1.reason, 'locked_item');
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, 'locked_item');
});

test('v2.1.0 MOD-07 detects duplicate UID in bag or already equipped on merc', () => {
    const merc = { cls: 'knight' };
    const sword = { uid: 'u_dup', id: 'wpn_knight_sword', en: 6 };

    const rDupBag = MOD_SQUAD_CMD.validateMercEquipTransfer(
        merc,
        sword,
        { inv: [sword, { uid: 'u_dup', id: 'wpn_knight_sword', en: 6 }], mercEq: {}, slot: 'wpn' },
        { itemDb: SAMPLE_DB }
    );
    assert.equal(rDupBag.ok, false);
    assert.equal(rDupBag.reason, 'duplicate_uid');

    const rDupEq = MOD_SQUAD_CMD.validateMercEquipTransfer(
        merc,
        sword,
        { inv: [sword], mercEq: { wpn: { uid: 'u_dup', id: 'wpn_knight_sword', en: 6 } }, slot: 'wpn' },
        { itemDb: SAMPLE_DB }
    );
    assert.equal(rDupEq.ok, false);
    assert.equal(rDupEq.reason, 'duplicate_uid');
});

test('v2.1.0 MOD-07 validates normal gear swap with symmetric enhance-cap conservation', () => {
    const merc = { cls: 'knight' };
    const newSword = { uid: 'u_new', id: 'wpn_knight_sword', en: 20 }; // 超過 +15 上限，應對稱夾後守恆
    const oldSword = { uid: 'u_old', id: 'wpn_all_dagger', en: 6 };
    const inv = [newSword];
    const mercEq = { wpn: oldSword };

    const res = MOD_SQUAD_CMD.validateMercEquipTransfer(
        merc,
        newSword,
        { inv, mercEq, slot: 'wpn' },
        { itemDb: SAMPLE_DB }
    );
    assert.equal(res.ok, true);
    assert.equal(res.reason, 'ok');
    assert.equal(res.before.count, 2);
    assert.equal(res.after.count, 2);
    // 確保輸入物件未被改動
    assert.equal(inv.length, 1);
    assert.equal(mercEq.wpn.uid, 'u_old');
});

test('v2.1.0 MOD-07 squad ledger deduplicates battleId on replay', () => {
    const ledger = MOD_SQUAD_CMD.createSquadLedger();
    const report = {
        battleId: 'baphomet_test_1',
        elapsedSec: 20,
        mvp: { uid: 'merc_1', name: '護衛騎士' },
        members: [
            { uid: 'player', name: '王族', damageDealt: 1000, damageTaken: 200, healingDone: 0, downedCount: 0 },
            { uid: 'merc_1', name: '護衛騎士', damageDealt: 1200, damageTaken: 800, healingDone: 0, downedCount: 1 }
        ]
    };

    const r1 = ledger.recordBattleReport(report);
    const r2 = ledger.recordBattleReport(report);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, 'duplicate_battle');

    const rows = ledger.getRows();
    assert.equal(rows.length, 2);
    assert.equal(rows[0].uid, 'merc_1');
    assert.equal(rows[0].battles, 1);
    assert.equal(rows[0].totalDamage, 1200);
    assert.equal(rows[0].mvpCount, 1);
});

test('v2.1.0 MOD-07 ledger guards against 0/NaN elapsedSec and empty members', () => {
    const ledger = MOD_SQUAD_CMD.createSquadLedger();
    const res = ledger.recordBattleReport({
        battleId: 'zero_sec_case',
        elapsedSec: 0,
        members: [
            { uid: 'm1', name: '女法師', damageDealt: 0, damageTaken: NaN, healingDone: 300, downedCount: 0 }
        ]
    });
    assert.equal(res.ok, true);
    const rows = ledger.getRows();
    assert.equal(rows.length, 1);
    assert.equal(Number.isFinite(rows[0].avgDps), true);
    assert.equal(rows[0].avgDps, 0);
    assert.equal(rows[0].totalTaken, 0);

    const resEmpty = ledger.recordBattleReport({ battleId: 'empty_m', elapsedSec: NaN, members: [] });
    assert.equal(resEmpty.ok, true);
});

test('v2.1.0 MOD-07 returns null template & disabled record when AFK_TOGGLES disables mod_squad_cmd', () => {
    const prevToggles = globalThis.AFK_TOGGLES;
    globalThis.AFK_TOGGLES = { enabled: (id) => id !== 'mod_squad_cmd' };
    try {
        assert.equal(MOD_SQUAD_CMD.getActiveTemplate(), null);
        const recRes = MOD_SQUAD_CMD.recordBattleReport({ battleId: 'off_case', elapsedSec: 10, members: [] });
        assert.equal(recRes.ok, false);
        assert.equal(recRes.reason, 'disabled');
    } finally {
        if (prevToggles === undefined) delete globalThis.AFK_TOGGLES;
        else globalThis.AFK_TOGGLES = prevToggles;
    }
});

test('v2.1.0 MOD-07 boss hall tracker attaches unique battleId to finalized reports', () => {
    const t1 = MOD_BOSS_HALL.createEncounterTracker({ bossId: 'blackelder', difficulty: 'practice' });
    const t2 = MOD_BOSS_HALL.createEncounterTracker({ bossId: 'blackelder', difficulty: 'practice' });
    const r1 = t1.finalizeReport('victory', 12, { exp: 0, gold: 0, drops: [] });
    const r2 = t2.finalizeReport('victory', 12, { exp: 0, gold: 0, drops: [] });
    assert.ok(r1.battleId && typeof r1.battleId === 'string');
    assert.ok(r2.battleId && typeof r2.battleId === 'string');
    assert.notEqual(r1.battleId, r2.battleId);
});
