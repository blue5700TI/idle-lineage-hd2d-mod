/**
 * rpg/rpg-siege-assault.js — v6.1.0《風木破門攻城戰》可替換攻城勝負引擎、城牆弓手壓制、內城援軍與獨立帳本
 *
 * - 建構於 v5.9.3 可替換勝負引擎（objectiveController）地基，登入頁 0 KB 按需載入
 * - 三階段破門攻城：階段 1 破門強攻（含城牆弓手箭雨壓制）→ 階段 2 破門突入與內城援軍 → 階段 3 擊破風木守護塔奪勝
 * - 絕不改動原版城堡歸屬／城主／稅率；練習演武永久免費，正式領獎獨立 30 分鐘冷卻（mod_* 鍵自動受沙盒隔離）
 * - 全部單位與建築 100% 採用 js/anim-manifest.js 核實存在之原廠精靈（零 404），0 Emoji、0 台灣禁用詞
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_RPG_SIEGE_ASSAULT = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-siege-assault] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var ASSAULT_CONFIG = Object.freeze({
        id: 'windwood_siege',
        castleId: 'windwood',
        castleName: '風木城',
        title: '風木破門攻城戰：破門奪塔演武',
        shortTitle: '風木破門攻城',
        arenaTitle: '風木沙漠城堡：外城門至內城守護塔',
        bgmTrack: 'boss',
        portraitPath: 'rpg/ui/l1_boss_windwood_siege_hd.jpg',
        backdropUrlKey: 'windwood_siege',
        cooldownSec: 1800, // 正式領獎獨立 30 分鐘冷卻（免費演練不限次數）
        volleyWarnSec: 1.65,
        volleyRadius: 2.45,
        volleyBaseIntervalSec: 6.2,
        reinforceTowerHpPct: 0.55
    });

    var GATE_SPEC = Object.freeze({
        mobId: 'windwood_gate',
        name: '風木城門',
        u: 15.6,
        v: 14.8,
        lv: 60,
        practiceHp: 4200,
        authenticHp: 14500,
        ac: -42,
        mr: 45,
        dr: 8
    });

    var TOWER_SPEC = Object.freeze({
        mobId: 'windwood_tower',
        name: '風木守護塔',
        u: 4.5,
        v: 14.2,
        lv: 68,
        practiceHp: 5600,
        authenticHp: 21000,
        ac: -50,
        mr: 58,
        dr: 10
    });

    // 全數經 js/anim-manifest.js 核實存在之原廠《天堂 1》精靈名稱
    var PRELOAD_MOBS = Object.freeze([
        '風木城門',
        '風木守護塔',
        '火焰弓箭手',
        '暗黑火焰弓箭手',
        '拉斯塔巴德守門人',
        '拉斯塔巴德近衛隊',
        '拉斯塔巴德近衛隊隊長',
        '血騎士',
        '闇黑的騎士范德',
        '冥法軍王海露拜'
    ]);

    // 開局門前守軍衛隊
    var GATE_GUARDS = Object.freeze([
        Object.freeze({ mobId: 'ww_gatekeeper_1', name: '拉斯塔巴德守門人', u: 17.6, v: 13.8, role: 'melee', lv: 55, practiceHp: 780, authenticHp: 2600, ac: -38, mr: 40, dr: 5, dmg: [15, 25], db: 9, hit: 48, atkSpd: 1.38, moveSpeed: 2.55 }),
        Object.freeze({ mobId: 'ww_gatekeeper_2', name: '拉斯塔巴德守門人', u: 17.6, v: 16.0, role: 'melee', lv: 55, practiceHp: 780, authenticHp: 2600, ac: -38, mr: 40, dr: 5, dmg: [15, 25], db: 9, hit: 48, atkSpd: 1.38, moveSpeed: 2.55 }),
        Object.freeze({ mobId: 'ww_royal_guard_1', name: '拉斯塔巴德近衛隊', u: 18.8, v: 14.9, role: 'melee', lv: 58, practiceHp: 940, authenticHp: 3200, ac: -44, mr: 46, dr: 6, dmg: [17, 28], db: 10, hit: 52, atkSpd: 1.32, moveSpeed: 2.65 })
    ]);

    // 城牆左右兩翼火焰弓手（內城箭樓女牆可達格：破門前以箭雨壓制外城，破門後可突入清剿解除壓制）
    var WALL_ARCHERS = Object.freeze([
        Object.freeze({ mobId: 'ww_wall_archer_l1', name: '火焰弓箭手', flank: 'sw', u: 10.6, v: 18.6, lv: 56, practiceHp: 620, authenticHp: 2100, ac: -34, mr: 42, dr: 4, dmg: [16, 26], db: 9, hit: 54, atkSpd: 1.55, moveSpeed: 0 }),
        Object.freeze({ mobId: 'ww_wall_archer_l2', name: '暗黑火焰弓箭手', flank: 'sw', u: 11.4, v: 17.4, lv: 58, practiceHp: 680, authenticHp: 2350, ac: -36, mr: 45, dr: 4, dmg: [18, 28], db: 10, hit: 56, atkSpd: 1.50, moveSpeed: 0 }),
        Object.freeze({ mobId: 'ww_wall_archer_r1', name: '火焰弓箭手', flank: 'ne', u: 11.4, v: 10.4, lv: 56, practiceHp: 620, authenticHp: 2100, ac: -34, mr: 42, dr: 4, dmg: [16, 26], db: 9, hit: 54, atkSpd: 1.55, moveSpeed: 0 }),
        Object.freeze({ mobId: 'ww_wall_archer_r2', name: '暗黑火焰弓箭手', flank: 'ne', u: 10.6, v: 9.0, lv: 58, practiceHp: 680, authenticHp: 2350, ac: -36, mr: 45, dr: 4, dmg: [18, 28], db: 10, hit: 56, atkSpd: 1.50, moveSpeed: 0 })
    ]);

    // 破門瞬間：第 1 批內城守備援軍
    var BREACH_REINFORCEMENTS = Object.freeze([
        Object.freeze({ mobId: 'ww_captain', name: '拉斯塔巴德近衛隊隊長', u: 8.6, v: 14.4, role: 'elite', lv: 64, practiceHp: 1550, authenticHp: 5600, ac: -52, mr: 55, dr: 8, dmg: [22, 36], db: 13, hit: 58, atkSpd: 1.28, moveSpeed: 2.75 }),
        Object.freeze({ mobId: 'ww_blood_knight_1', name: '血騎士', u: 7.4, v: 12.2, role: 'melee', lv: 62, practiceHp: 1150, authenticHp: 4000, ac: -48, mr: 50, dr: 7, dmg: [20, 32], db: 12, hit: 56, atkSpd: 1.32, moveSpeed: 2.70 }),
        Object.freeze({ mobId: 'ww_blood_knight_2', name: '血騎士', u: 7.4, v: 16.6, role: 'melee', lv: 62, practiceHp: 1150, authenticHp: 4000, ac: -48, mr: 50, dr: 7, dmg: [20, 32], db: 12, hit: 56, atkSpd: 1.32, moveSpeed: 2.70 })
    ]);

    // 守護塔耐久 <= 55%：第 2 批風木總督衛隊援軍
    var TOWER_REINFORCEMENTS = Object.freeze([
        Object.freeze({ mobId: 'ww_vander_boss', name: '闇黑的騎士范德', u: 3.0, v: 15.8, role: 'boss', isSiegeBoss: true, lv: 70, practiceHp: 2600, authenticHp: 11800, ac: -60, mr: 70, dr: 11, dmg: [26, 44], db: 16, hit: 64, atkSpd: 1.30, moveSpeed: 2.75, castBaseDmg: 320 }),
        Object.freeze({ mobId: 'ww_helvine_add', name: '冥法軍王海露拜', u: 4.8, v: 7.8, role: 'elite', lv: 66, practiceHp: 1650, authenticHp: 6200, ac: -52, mr: 72, dr: 8, dmg: [22, 36], db: 14, hit: 60, atkSpd: 1.36, moveSpeed: 2.65 })
    ]);

    // 100% 核實存在於 js/00-data.js DB.items 之風木破門攻城獎勵池
    var ASSAULT_REWARD_POOL = Object.freeze({
        guaranteed: Object.freeze([
            { id: 'scroll_weapon', name: '對武器施法的卷軸', rarity: 'rare', weight: 30 },
            { id: 'scroll_armor', name: '對盔甲施法的卷軸', rarity: 'rare', weight: 30 },
            { id: 'mat_legion_assassin', name: '暗殺軍團印記', rarity: 'rare', weight: 24 },
            { id: 'mat_crest_assassin', name: '暗殺軍王徽印', rarity: 'epic', weight: 16 }
        ]),
        elite: Object.freeze([
            { id: 'scroll_weapon_b', name: '對武器施法的卷軸', rarity: 'epic', weight: 24, blessed: true },
            { id: 'scroll_armor_b', name: '對盔甲施法的卷軸', rarity: 'epic', weight: 24, blessed: true },
            { id: 'scroll_acc', name: '對飾品施法的卷軸', rarity: 'epic', weight: 18 },
            { id: 'acc_royal_guard', name: '守護者的戒指', rarity: 'epic', weight: 12 },
            { id: 'armguard_guardian', name: '守護者臂甲', rarity: 'epic', weight: 10 },
            { id: 'wpn_assassin_mark', name: '暗殺軍王之痕', rarity: 'legendary', weight: 4 },
            { id: 'glv_kingassassin', name: '暗殺軍王手套', rarity: 'legendary', weight: 3 },
            { id: 'hlm_kurt', name: '克特頭盔', rarity: 'legendary', weight: 2 },
            { id: 'arm_97', name: '克特長靴', rarity: 'legendary', weight: 2 },
            { id: 'arm_101', name: '克特手套', rarity: 'legendary', weight: 1 }
        ])
    });

    var FOCUS_DROP_IDS = Object.freeze([
        'scroll_weapon_b',
        'scroll_armor_b',
        'scroll_acc',
        'armguard_guardian',
        'acc_royal_guard',
        'wpn_assassin_mark',
        'glv_kingassassin',
        'hlm_kurt'
    ]);

    function escapeHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function pickWeighted(pool, rngFn) {
        var r = typeof rngFn === 'function' ? rngFn : Math.random;
        var sum = 0;
        for (var i = 0; i < pool.length; i++) sum += (pool[i].weight || 1);
        var roll = r() * sum;
        for (var j = 0; j < pool.length; j++) {
            roll -= (pool[j].weight || 1);
            if (roll <= 0) return pool[j];
        }
        return pool[pool.length - 1];
    }

    function computeAssaultGrade(elapsedSec, archersCleared, totalArchers) {
        var sec = Math.max(1, Number(elapsedSec) || 999);
        var bonus = (totalArchers > 0 && archersCleared >= totalArchers) ? 25 : (archersCleared * 4);
        var effSec = Math.max(1, sec - bonus);
        if (effSec <= 120) return { rank: 'SSS', label: 'SSS 破竹神速', color: '#fde047', mult: 1.5, eliteRolls: 2 };
        if (effSec <= 185) return { rank: 'S', label: 'S 銳不可當', color: '#fb923c', mult: 1.25, eliteRolls: 2 };
        if (effSec <= 260) return { rank: 'A', label: 'A 浴血破城', color: '#38bdf8', mult: 1.05, eliteRolls: 1 };
        return { rank: 'B', label: 'B 苦戰奪塔', color: '#a3e635', mult: 0.9, eliteRolls: 1 };
    }

    function computeAssaultReward(opts) {
        var o = opts || {};
        var isFormal = !!o.formalMode;
        var elapsedSec = Math.max(1, Number(o.elapsedSec) || 90);
        var archersCleared = Math.max(0, Number(o.archersCleared) || 0);
        var totalArchers = Math.max(1, Number(o.totalArchers) || WALL_ARCHERS.length);
        var grade = computeAssaultGrade(elapsedSec, archersCleared, totalArchers);
        var rngFn = typeof o.rng === 'function' ? o.rng : Math.random;

        var baseGold = isFormal ? 92000 : 12000;
        var baseExp = isFormal ? 74000 : 9000;
        var gold = Math.round(baseGold * grade.mult);
        var exp = Math.round(baseExp * grade.mult);
        var drops = [];
        if (isFormal) {
            var gCount = grade.rank === 'SSS' ? 3 : 2;
            for (var gi = 0; gi < gCount; gi++) {
                var gp = pickWeighted(ASSAULT_REWARD_POOL.guaranteed, rngFn);
                drops.push({ id: gp.id, name: gp.name, rarity: gp.rarity, blessed: !!gp.blessed, count: 1 });
            }
            for (var ei = 0; ei < grade.eliteRolls; ei++) {
                var ep = pickWeighted(ASSAULT_REWARD_POOL.elite, rngFn);
                drops.push({ id: ep.id, name: ep.name, rarity: ep.rarity, blessed: !!ep.blessed, count: 1 });
            }
        }
        return {
            grade: grade,
            gold: gold,
            exp: exp,
            drops: drops,
            formalMode: isFormal
        };
    }

    // 獨立風木破門攻城帳本（鍵名前綴 mod_ 自動受 mod-sandbox-rules.js 隔離保護，絕不改動城主歸屬）
    function createAssaultLedger(opts) {
        var o = opts || {};
        var storage = o.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
        var scopeKey = String(o.scopeKey || 'default');
        var baseKey = 'mod_windwood_assault_ledger_v1';
        var mem = Object.create(null);

        function keyFor(sk) { return baseKey + '__' + String(sk || 'default'); }

        function emptyState() {
            return {
                totalRuns: 0,
                totalWins: 0,
                formalWins: 0,
                practiceWins: 0,
                bestSec: 0,
                formalBestSec: 0,
                practiceBestSec: 0,
                bestArchersCleared: 0,
                lastFormalEntryAt: 0,
                lastWinAt: 0
            };
        }

        function readStateStrict() {
            var k = keyFor(scopeKey);
            if (!storage || typeof storage.getItem !== 'function') {
                return { ok: false, reason: 'storage_unavailable', state: mem[k] ? JSON.parse(mem[k]) : emptyState() };
            }
            var raw;
            try {
                raw = storage.getItem(k);
            } catch (e) {
                return { ok: false, reason: 'ledger_read_failed', state: emptyState() };
            }
            if (raw === null || raw === undefined) {
                return { ok: true, isEmpty: true, state: emptyState() };
            }
            if (typeof raw !== 'string' || raw.trim() === '') {
                return { ok: false, reason: 'ledger_corrupted', state: emptyState() };
            }
            try {
                var parsed = JSON.parse(raw);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    return { ok: false, reason: 'ledger_corrupted', state: emptyState() };
                }
                if (parsed.lastFormalEntryAt != null) {
                    if (typeof parsed.lastFormalEntryAt !== 'number' || !Number.isFinite(parsed.lastFormalEntryAt) || parsed.lastFormalEntryAt < 0 || parsed.lastFormalEntryAt > (Date.now() + 86400000)) {
                        return { ok: false, reason: 'ledger_corrupted', state: emptyState() };
                    }
                }
                return { ok: true, isEmpty: false, state: Object.assign(emptyState(), parsed) };
            } catch (e2) {
                return { ok: false, reason: 'ledger_corrupted', state: emptyState() };
            }
        }

        function readState() {
            return readStateStrict().state;
        }

        function writeState(st) {
            var k = keyFor(scopeKey);
            mem[k] = JSON.stringify(st);
            if (!storage || typeof storage.setItem !== 'function') return { ok: false, reason: 'storage_unavailable', memoryOnly: true };
            try {
                storage.setItem(k, mem[k]);
                return { ok: true };
            } catch (e) {
                return { ok: false, reason: 'ledger_save_failed' };
            }
        }

        function setScopeKey(nextScope) {
            scopeKey = String(nextScope || 'default');
        }

        function peekState() {
            return readState();
        }

        function getCooldownLeftSec(nowMs) {
            var now = Number(nowMs) || Date.now();
            var st = readState();
            if (!st.lastFormalEntryAt) return 0;
            var elapsed = Math.floor((now - st.lastFormalEntryAt) / 1000);
            return Math.max(0, ASSAULT_CONFIG.cooldownSec - elapsed);
        }

        function markFormalEntry(nowMs) {
            var now = Number(nowMs) || Date.now();
            var rd = readStateStrict();
            if (!rd.ok) return { ok: false, reason: rd.reason || 'ledger_read_failed' };
            var prev = rd.state;
            var elapsed = prev.lastFormalEntryAt ? Math.floor((now - prev.lastFormalEntryAt) / 1000) : ASSAULT_CONFIG.cooldownSec;
            var cdLeft = prev.lastFormalEntryAt ? Math.max(0, ASSAULT_CONFIG.cooldownSec - elapsed) : 0;
            if (cdLeft > 0) return { ok: false, reason: 'cooldown_active', cooldownLeftSec: cdLeft };
            var next = Object.assign({}, prev, { lastFormalEntryAt: now });
            var w = writeState(next);
            if (!w.ok) return { ok: false, reason: w.reason || 'ledger_save_failed' };
            return { ok: true, prevSnapshot: prev };
        }

        function restoreSnapshot(snap) {
            if (!snap || typeof snap !== 'object') return { ok: false, reason: 'invalid_snapshot' };
            return writeState(Object.assign(emptyState(), snap));
        }

        function recordAssaultResult(res, nowMs) {
            var now = Number(nowMs) || Date.now();
            var r = res || {};
            var rd = readStateStrict();
            if (!rd.ok) return { ok: false, reason: rd.reason || 'ledger_read_failed', state: rd.state, isNewRecord: false };
            var prev = rd.state;
            var next = Object.assign({}, prev);
            next.totalRuns = (prev.totalRuns || 0) + 1;
            var isNewRec = false;
            if (r.won) {
                next.totalWins = (prev.totalWins || 0) + 1;
                next.lastWinAt = now;
                var sec = Math.max(1, Math.round(Number(r.elapsedSec) || 0));
                if (sec > 0 && (!prev.bestSec || sec < prev.bestSec)) {
                    next.bestSec = sec;
                    isNewRec = true;
                }
                if (r.formalMode) {
                    next.formalWins = (prev.formalWins || 0) + 1;
                    if (sec > 0 && (!prev.formalBestSec || sec < prev.formalBestSec)) next.formalBestSec = sec;
                } else {
                    next.practiceWins = (prev.practiceWins || 0) + 1;
                    if (sec > 0 && (!prev.practiceBestSec || sec < prev.practiceBestSec)) next.practiceBestSec = sec;
                }
                var ac = Math.max(0, Math.floor(Number(r.archersCleared) || 0));
                if (ac > (prev.bestArchersCleared || 0)) next.bestArchersCleared = ac;
            }
            var w = writeState(next);
            return { ok: w.ok, reason: w.reason || null, state: next, isNewRecord: isNewRec };
        }

        return {
            setScopeKey: setScopeKey,
            peekState: peekState,
            getCooldownLeftSec: getCooldownLeftSec,
            markFormalEntry: markFormalEntry,
            restoreSnapshot: restoreSnapshot,
            recordAssaultResult: recordAssaultResult
        };
    }

    // ─── 可替換攻城勝負引擎（對齊 rpg-combat.js objectiveController 介面契約）───
    function createAssaultObjectiveController(ctx) {
        var c = ctx || {};
        var state = c.state;
        var player = c.player;
        var map = c.map;
        var hallConfig = c.hallConfig || {};
        var MOB_STATES = c.MOB_STATES || { IDLE: 'idle', CHASE: 'chase', ATTACK: 'attack', DEAD: 'dead', LEASH: 'leash' };
        var COMPANION_STATES = c.COMPANION_STATES || { DOWNED: 'downed' };
        var rngFn = typeof c.rng === 'function' ? c.rng : Math.random;

        var active = false;
        var obj = null;

        function isFormalMode() {
            return !!(hallConfig.formalMode && typeof c.isLiveSyncMode === 'function' && c.isLiveSyncMode());
        }

        function partyScaleMult() {
            var mercs = typeof c.countMercs === 'function' ? c.countMercs() : 0;
            return Math.max(0.85, Math.min(1.85, 1 + Math.max(0, mercs - 2) * 0.14));
        }

        function makeUnitDef(sp, isPractice, hpScale) {
            var baseHp = isPractice ? sp.practiceHp : sp.authenticHp;
            var scaledHp = Math.max(120, Math.round(baseHp * hpScale));
            var lvVal = isPractice ? Math.max(36, (sp.lv || 55) - 12) : (sp.lv || 55);
            var acVal = isPractice ? Math.min(-18, Math.round((sp.ac || -35) * 0.65)) : (sp.ac || -35);
            var dmgVal = sp.dmg ? (isPractice ? [Math.max(4, Math.floor(sp.dmg[0] * 0.55)), Math.max(8, Math.floor(sp.dmg[1] * 0.55))] : sp.dmg.slice()) : [0, 0];
            var dbVal = isPractice ? Math.max(2, Math.floor((sp.db || 6) * 0.5)) : (sp.db || 6);
            var hitVal = isPractice ? Math.max(28, (sp.hit || 48) - 12) : (sp.hit || 48);
            return {
                mobId: sp.mobId,
                name: sp.name,
                role: sp.role || 'melee',
                isSiegeEnemy: true,
                isSiegeBoss: !!sp.isSiegeBoss,
                u: sp.u,
                v: sp.v,
                hpOverride: scaledHp,
                lvOverride: lvVal,
                acOverride: acVal,
                dmgOverride: dmgVal,
                dbOverride: dbVal,
                hitOverride: hitVal,
                mr: isPractice ? Math.round((sp.mr || 40) * 0.65) : (sp.mr || 40),
                dr: isPractice ? Math.max(1, Math.floor((sp.dr || 4) * 0.5)) : (sp.dr || 4),
                atkSpd: sp.atkSpd || 1.38,
                moveSpeed: sp.moveSpeed != null ? sp.moveSpeed : 2.6,
                castBaseDmg: sp.castBaseDmg ? (isPractice ? Math.round(sp.castBaseDmg * 0.45) : sp.castBaseDmg) : 0,
                respawnSec: 999999,
                noLoot: true
            };
        }

        function spawnUnit(def, extraFields) {
            if (!c.createMobInstance) return null;
            var m = c.createMobInstance(def, state.mobs.length);
            if (!m) return null;
            m.isSiegeEnemy = true;
            m.mr = def.mr;
            m.dr = def.dr;
            m.atkSpd = def.atkSpd;
            m.moveSpeed = def.moveSpeed;
            m.castBaseDmg = def.castBaseDmg || 0;
            m.respawnSec = 999999;
            m.noLoot = true;
            if (extraFields) {
                var keys = Object.keys(extraFields);
                for (var i = 0; i < keys.length; i++) m[keys[i]] = extraFields[keys[i]];
            }
            m.u = def.u;
            m.v = def.v;
            m.prevU = def.u;
            m.prevV = def.v;
            m.spawnU = def.u;
            m.spawnV = def.v;
            state.mobs.push(m);
            return m;
        }

        function findUnitByUid(uid) {
            if (!uid || !state || !Array.isArray(state.mobs)) return null;
            for (var i = 0; i < state.mobs.length; i++) {
                if (state.mobs[i] && state.mobs[i].uid === uid) return state.mobs[i];
            }
            return null;
        }

        function countAliveWallArchers() {
            var n = 0;
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m && m.isWallArcher && m.state !== MOB_STATES.DEAD) n++;
            }
            return n;
        }

        function countAliveDefenders() {
            var n = 0;
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (m && m.isSiegeEnemy && !m.isSiegeStructure && m.state !== MOB_STATES.DEAD) n++;
            }
            return n;
        }

        function init() {
            active = true;
            var formal = isFormalMode();
            var diff = formal ? 'authentic' : (hallConfig.difficulty === 'authentic' ? 'authentic' : 'practice');
            var runSeq = typeof c.getMapRunSeq === 'function' ? c.getMapRunSeq() : 1;
            obj = {
                mode: 'siege_assault',
                runId: (c.sessionTag || 'ww') + '_windwood_' + Date.now() + '_' + runSeq + '_' + Math.floor(rngFn() * 1000000),
                entryScope: hallConfig.siegeEntryScope || '',
                castleId: ASSAULT_CONFIG.castleId,
                castleName: ASSAULT_CONFIG.castleName,
                difficulty: diff,
                formalMode: formal,
                startedAtSec: state ? (state.simTimeSec || 0) : 0,
                phase: 1, // 1=破門強攻, 2=內城援軍, 3=奪塔總攻
                gateBreached: false,
                gateBreachedAtSec: 0,
                reinforce1Spawned: false,
                reinforce2Spawned: false,
                gateMobUid: null,
                towerMobUid: null,
                totalArchers: WALL_ARCHERS.length,
                archersCleared: 0,
                kills: 0,
                volleyTimer: 3.4,
                activeVolleys: [],
                settled: false
            };
            if (state) state.objective = obj;
            if (map && typeof map.setGateBlocked === 'function') map.setGateBlocked(true);
        }

        function start() {
            if (!active || !obj) return;
            obj.startedAtSec = state ? (state.simTimeSec || 0) : 0;
            state.mobs.length = 0;
            var isPractice = obj.difficulty !== 'authentic';
            var hpScale = partyScaleMult();

            // 1. 風木城門（階段 1 核心可攻擊建築）
            var gateDef = makeUnitDef(Object.assign({ role: 'boss', atkSpd: 99, moveSpeed: 0 }, GATE_SPEC), isPractice, hpScale);
            var gateMob = spawnUnit(gateDef, {
                isSiegeStructure: true,
                isSiegeGate: true,
                immobile: true,
                invulnerable: false
            });
            obj.gateMobUid = gateMob ? gateMob.uid : null;

            // 2. 風木守護塔（破門前受城門保護無敵，破門後開放攻堅）
            var towerDef = makeUnitDef(Object.assign({ role: 'boss', atkSpd: 99, moveSpeed: 0 }, TOWER_SPEC), isPractice, hpScale);
            var towerMob = spawnUnit(towerDef, {
                isSiegeStructure: true,
                isSiegeTower: true,
                immobile: true,
                invulnerable: true
            });
            obj.towerMobUid = towerMob ? towerMob.uid : null;

            // 3. 門前守軍衛隊
            for (var gi = 0; gi < GATE_GUARDS.length; gi++) {
                spawnUnit(makeUnitDef(GATE_GUARDS[gi], isPractice, hpScale), { siegeGroup: 'gate_guard' });
            }

            // 4. 城牆左右兩翼火焰弓手（破門前受城牆女牆掩護免傷，破門瞬間解除掩護供玩家突入清剿）
            for (var ai = 0; ai < WALL_ARCHERS.length; ai++) {
                var asp = WALL_ARCHERS[ai];
                spawnUnit(makeUnitDef(Object.assign({ role: 'elite' }, asp), isPractice, hpScale), {
                    isWallArcher: true,
                    wallFlank: asp.flank,
                    immobile: true,
                    invulnerable: true,
                    siegeGroup: 'wall_archer'
                });
            }

            if (map && typeof map.setGateBlocked === 'function') map.setGateBlocked(true);
            if (typeof c.emit === 'function') {
                c.emit({
                    type: 'siege_assault_phase',
                    phase: 1,
                    title: '階段 1：強攻風木城門',
                    banner: '強攻風木城門突破防線！閃避城牆火焰弓手的箭雨齊射！'
                });
            }
        }

        function spawnReinforcementBatch(list, batchNum, title, banner) {
            var isPractice = obj.difficulty !== 'authentic';
            var hpScale = partyScaleMult();
            for (var i = 0; i < list.length; i++) {
                var m = spawnUnit(makeUnitDef(list[i], isPractice, hpScale), {
                    siegeGroup: 'reinforce_' + batchNum,
                    state: MOB_STATES.CHASE
                });
                if (m) m.aggroTargetUid = 'player';
            }
            if (typeof c.emit === 'function') {
                c.emit({
                    type: 'siege_assault_reinforce',
                    batch: batchNum,
                    title: title,
                    banner: banner
                });
            }
        }

        function handleGateBreached() {
            if (!obj || obj.gateBreached) return;
            obj.gateBreached = true;
            obj.gateBreachedAtSec = +Math.max(0.1, (state.simTimeSec || 0) - (obj.startedAtSec || 0)).toFixed(1);
            obj.phase = 2;
            if (map && typeof map.setGateBlocked === 'function') map.setGateBlocked(false);

            // 解除風木守護塔與城牆火焰弓手掩護保護
            var tw = findUnitByUid(obj.towerMobUid);
            if (tw) tw.invulnerable = false;
            for (var wai = 0; wai < state.mobs.length; wai++) {
                if (state.mobs[wai] && state.mobs[wai].isWallArcher) state.mobs[wai].invulnerable = false;
            }

            if (typeof c.emit === 'function') {
                c.emit({
                    type: 'siege_gate_breached',
                    elapsedSec: obj.gateBreachedAtSec,
                    banner: '風木城門已轟然倒塌！衝入內城清剿弓手並擊破風木守護塔！'
                });
            }
            if (!obj.reinforce1Spawned) {
                obj.reinforce1Spawned = true;
                spawnReinforcementBatch(
                    BREACH_REINFORCEMENTS,
                    1,
                    '內城守備援軍出動',
                    '風木內城警報大響！拉斯塔巴德近衛隊隊長率血騎士出擊護塔！'
                );
            }
        }

        function finalizeAssaultReport(won, baseFailReport) {
            if (!obj || obj.settled) return null;
            obj.settled = true;
            var elapsedSec = +Math.max(0.1, (state.simTimeSec || 0) - (obj.startedAtSec || 0)).toFixed(1);
            var reward = won ? computeAssaultReward({
                formalMode: obj.formalMode && obj.difficulty === 'authentic',
                elapsedSec: elapsedSec,
                archersCleared: obj.archersCleared,
                totalArchers: obj.totalArchers,
                rng: rngFn
            }) : null;
            var gateMob = findUnitByUid(obj.gateMobUid);
            var twMob = findUnitByUid(obj.towerMobUid);
            var twPct = twMob ? (twMob.hp > 0 ? Math.max(1, Math.min(100, Math.round((twMob.hp / Math.max(1, twMob.maxHp)) * 100))) : 0) : 0;
            var tracker = (typeof c.getHallTracker === 'function' ? c.getHallTracker() : null) || {};
            var summary = {
                isAssault: true,
                castleName: obj.castleName,
                phase: obj.phase,
                gateBreached: obj.gateBreached,
                gateBreachedAtSec: obj.gateBreachedAtSec,
                gateHpPct: gateMob ? Math.max(0, Math.round((gateMob.hp / Math.max(1, gateMob.maxHp)) * 100)) : 0,
                towerHpPct: twPct,
                archersCleared: obj.archersCleared,
                totalArchers: obj.totalArchers,
                kills: obj.kills,
                grade: reward ? reward.grade : { rank: 'F', label: '攻城失利', color: '#f87171', mult: 0 }
            };
            var payout = (won && obj.formalMode && obj.difficulty === 'authentic' && reward) ? {
                runId: obj.runId,
                gold: reward.gold,
                exp: reward.exp,
                drops: reward.drops
            } : null;

            if (won) {
                // 清空剩餘敵方單位並鎖死 respawnTimer，杜絕下一 tick 復活打死玩家
                for (var mi = 0; mi < state.mobs.length; mi++) {
                    var rm = state.mobs[mi];
                    if (rm && rm.state !== MOB_STATES.DEAD) {
                        rm.hp = 0;
                        rm.state = MOB_STATES.DEAD;
                        rm.respawnTimer = rm.respawnSec || 999999;
                        rm.castState = null;
                    }
                }
                obj.activeVolleys.length = 0;
                if (typeof c.clearAilments === 'function' && player) c.clearAilments(player);

                // 透過 encounterTracker.finalizeReport 取得完整 members（damageDealt/damageTaken/healingDone/dmgSharePct）、mvp.title 與 teamDps
                var assaultLoot = reward ? { gold: reward.gold, exp: reward.exp, drops: reward.drops } : { gold: 0, exp: 0, drops: [] };
                var report = (tracker && typeof tracker.finalizeReport === 'function')
                    ? tracker.finalizeReport('victory', state.simTimeSec, assaultLoot)
                    : { outcome: 'victory', members: [], loot: assaultLoot, teamDps: 0 };
                report.bossId = ASSAULT_CONFIG.id;
                report.bossName = ASSAULT_CONFIG.title;
                report.difficulty = obj.difficulty;
                report.difficultyLabel = obj.formalMode ? '正式破門攻城' : '免費破門演練';
                report.formalMode = obj.formalMode;
                report.entryScope = obj.entryScope || '';
                report.isSiegeAssault = true;
                report.outcome = 'victory';
                report.won = true;
                report.grade = reward ? reward.grade : null;
                report.elapsedSec = elapsedSec;
                report.loot = assaultLoot;
                report.assaultSummary = summary;
                report.siegePayout = payout;
                if (typeof c.emit === 'function') {
                    c.emit({ type: 'boss_hall_cleared', report: report });
                }
                return report;
            }
            if (baseFailReport) {
                baseFailReport.bossId = ASSAULT_CONFIG.id;
                baseFailReport.bossName = ASSAULT_CONFIG.title;
                baseFailReport.difficulty = obj.difficulty;
                baseFailReport.difficultyLabel = obj.formalMode ? '正式破門攻城' : '免費破門演練';
                baseFailReport.formalMode = obj.formalMode;
                baseFailReport.entryScope = obj.entryScope || '';
                baseFailReport.isSiegeAssault = true;
                baseFailReport.assaultSummary = summary;
                baseFailReport.loot = { gold: 0, exp: 0, drops: [] };
            }
            return baseFailReport;
        }

        function onMobDamaged(mob) {
            if (!active || !obj || obj.settled || !mob) return;
            if (mob.uid === obj.towerMobUid && obj.gateBreached && !obj.reinforce2Spawned) {
                var ratio = mob.hp / Math.max(1, mob.maxHp);
                if (ratio <= ASSAULT_CONFIG.reinforceTowerHpPct) {
                    obj.reinforce2Spawned = true;
                    obj.phase = 3;
                    spawnReinforcementBatch(
                        TOWER_REINFORCEMENTS,
                        2,
                        '風木總督衛隊出擊',
                        '風木守護塔告急！闇黑的騎士范德與冥法軍王海露拜親率總督衛隊死守高台！'
                    );
                }
            }
        }

        function onMobKilled(mob) {
            if (!active || !obj || obj.settled || !mob) return;
            if (mob.isWallArcher) {
                obj.archersCleared++;
                obj.kills++;
                var leftA = countAliveWallArchers();
                if (typeof c.emit === 'function') {
                    c.emit({
                        type: 'siege_archer_down',
                        archersCleared: obj.archersCleared,
                        remainingArchers: leftA,
                        banner: leftA <= 0
                            ? '城牆火焰弓手已全數肅清！箭雨壓制完全解除！'
                            : ('擊破城牆火焰弓手！剩餘 ' + leftA + ' 名弓手壓制中。')
                    });
                }
                return;
            }
            if (mob.uid === obj.gateMobUid) {
                handleGateBreached();
                return;
            }
            if (mob.uid === obj.towerMobUid) {
                if (typeof c.claimHallSettlement === 'function') c.claimHallSettlement(false);
                finalizeAssaultReport(true, null);
                return;
            }
            if (mob.isSiegeEnemy && !mob.isSiegeStructure) {
                obj.kills++;
            }
        }

        function onPlayerDeath(failReport) {
            if (!active || !obj || obj.settled) return 'failed';
            finalizeAssaultReport(false, failReport);
            return 'failed';
        }

        function pickVolleyTargetPoint() {
            var cands = [];
            if (player && player.hp > 0 && !(typeof c.isInSafeZone === 'function' && c.isInSafeZone(player.u, player.v))) {
                cands.push({ u: player.u, v: player.v });
            }
            if (state && Array.isArray(state.companions)) {
                for (var i = 0; i < state.companions.length; i++) {
                    var cp = state.companions[i];
                    if (cp && cp.state !== COMPANION_STATES.DOWNED && cp.hp > 0) {
                        cands.push({ u: cp.u, v: cp.v });
                    }
                }
            }
            if (!cands.length) return { u: 17.5, v: 15.0 };
            return cands[Math.floor(rngFn() * cands.length)];
        }

        function resolveVolleyImpact(vol) {
            var isPractice = obj.difficulty !== 'authentic';
            var rawDmg = isPractice ? 65 : 195;
            var hitCount = 0;
            var calcMitigated = function (base, ent) {
                var mr = Math.max(0, Number(ent && ent.mr) || 0);
                var dr = Math.max(0, Number(ent && ent.dr) || 0);
                var mrMult = Math.max(0.45, 1 - Math.min(100, mr) * 0.0045);
                return Math.max(8, Math.round(base * mrMult - dr * 0.65));
            };
            if (player && player.hp > 0 && !(typeof c.isInSafeZone === 'function' && c.isInSafeZone(player.u, player.v))) {
                if (c.dist2D(player.u, player.v, vol.u, vol.v) <= vol.radius) {
                    if (typeof c.damagePlayer === 'function') c.damagePlayer(calcMitigated(rawDmg, player), { name: '城牆火焰弓手', isWallArcher: true });
                    hitCount++;
                }
            }
            if (state && Array.isArray(state.companions)) {
                for (var i = 0; i < state.companions.length; i++) {
                    var cp = state.companions[i];
                    if (!cp || cp.state === COMPANION_STATES.DOWNED || cp.hp <= 0) continue;
                    if (c.dist2D(cp.u, cp.v, vol.u, vol.v) <= vol.radius) {
                        if (typeof c.damageCompanion === 'function') c.damageCompanion(cp, calcMitigated(Math.round(rawDmg * 0.72), cp), { name: '城牆火焰弓手' });
                        hitCount++;
                    }
                }
            }
            if (typeof c.emit === 'function') {
                c.emit({
                    type: 'siege_arrow_volley_fire',
                    u: vol.u,
                    v: vol.v,
                    radius: vol.radius,
                    hitCount: hitCount
                });
            }
        }

        function step(dtSec) {
            if (!active || !obj || obj.settled) return;
            var aliveArchers = countAliveWallArchers();

            // 推進已排程的城牆箭雨落地結算
            for (var vi = obj.activeVolleys.length - 1; vi >= 0; vi--) {
                var vol = obj.activeVolleys[vi];
                vol.elapsed += dtSec;
                if (vol.elapsed >= vol.duration) {
                    obj.activeVolleys.splice(vi, 1);
                    resolveVolleyImpact(vol);
                }
            }

            // 尚有存活城牆弓手時，週期性發動箭雨壓制（弓手越少間隔越長）
            if (aliveArchers > 0) {
                obj.volleyTimer -= dtSec;
                if (obj.volleyTimer <= 0) {
                    var shots = aliveArchers >= 3 ? 2 : 1;
                    for (var si = 0; si < shots; si++) {
                        var pt = pickVolleyTargetPoint();
                        var jitterU = si === 0 ? 0 : ((rngFn() - 0.5) * 3.0);
                        var jitterV = si === 0 ? 0 : ((rngFn() - 0.5) * 3.0);
                        var vu = Math.max(3, Math.min(26, +(pt.u + jitterU).toFixed(2)));
                        var vv = Math.max(7, Math.min(20, +(pt.v + jitterV).toFixed(2)));
                        var vObj = { u: vu, v: vv, radius: ASSAULT_CONFIG.volleyRadius, elapsed: 0, duration: ASSAULT_CONFIG.volleyWarnSec };
                        obj.activeVolleys.push(vObj);
                        if (typeof c.emit === 'function') {
                            c.emit({ type: 'siege_arrow_volley_warn', u: vu, v: vv, radius: vObj.radius, duration: vObj.duration });
                        }
                    }
                    // 每清掉 1 名弓手，齊射冷卻顯著延長
                    obj.volleyTimer = ASSAULT_CONFIG.volleyBaseIntervalSec + (WALL_ARCHERS.length - aliveArchers) * 1.45;
                }
            }
        }

        function pickEnemyTarget(mob, maxDist) {
            if (!active || !obj || obj.settled || !mob) return null;
            if (mob.isSiegeStructure || mob.isWallArcher) return null;
            // 城門未破時，外城守軍只主動追擊門外目標，不穿牆
            var best = null;
            var bestD = maxDist || 14;
            if (player && player.hp > 0 && !(typeof c.isInSafeZone === 'function' && c.isInSafeZone(player.u, player.v))) {
                if (obj.gateBreached || player.u >= 15.2) {
                    var dp = c.dist2D(mob.u, mob.v, player.u, player.v);
                    if (dp <= bestD) { bestD = dp; best = { isPlayer: true, isCompanion: false, ent: player, dist: dp }; }
                }
            }
            if (state && Array.isArray(state.companions)) {
                for (var i = 0; i < state.companions.length; i++) {
                    var cp = state.companions[i];
                    if (!cp || cp.state === COMPANION_STATES.DOWNED || cp.hp <= 0) continue;
                    if (!obj.gateBreached && cp.u < 15.2) continue;
                    var dc = c.dist2D(mob.u, mob.v, cp.u, cp.v);
                    if (dc < bestD) { bestD = dc; best = { isPlayer: false, isCompanion: true, ent: cp, dist: dc }; }
                }
            }
            return best;
        }

        function pickDefenseTarget(comp) {
            if (!active || !obj || obj.settled || !comp) return null;
            // 自主攻堅優先序：破門前先清門前守軍與強攻風木城門；破門後先清鄰近敵軍／弓手並集火風木守護塔
            var gate = findUnitByUid(obj.gateMobUid);
            var tower = findUnitByUid(obj.towerMobUid);
            var best = null;
            var bestScore = Infinity;
            for (var i = 0; i < state.mobs.length; i++) {
                var m = state.mobs[i];
                if (!m || m.state === MOB_STATES.DEAD || m.invulnerable) continue;
                // 城門未破前，近戰傭兵無法穿牆打內城目標
                if (!obj.gateBreached && m.u < 14.5 && !comp.isRanged) continue;
                var d = c.dist2D(comp.u, comp.v, m.u, m.v);
                var score = d;
                if (!obj.gateBreached) {
                    if (m.siegeGroup === 'gate_guard') score -= 4.5;
                    if (gate && m.uid === gate.uid) score -= 2.5;
                } else {
                    if (m.isWallArcher && d <= 8.5) score -= 3.2;
                    if (m.isSiegeBoss) score -= 4.0;
                    if (tower && m.uid === tower.uid) score -= 1.8;
                }
                if (comp.targetMobUid && comp.targetMobUid === m.uid) score -= 1.5;
                if (score < bestScore) { bestScore = score; best = m; }
            }
            return best;
        }

        function isAutonomousDefenseActive() {
            if (!active || !obj || obj.settled) return false;
            if (player && typeof c.isInSafeZone === 'function' && c.isInSafeZone(player.u, player.v)) return false;
            return true;
        }

        function getChaseWaypoint(comp, tgt) {
            if (!active || !obj || !obj.gateBreached || !comp || !tgt) return null;
            // 破門後若傭兵在外城追擊內城目標，先導向城門拱洞中心再穿入內城，杜絕卡外城側牆發呆
            if (comp.u >= 15.2 && tgt.u <= 13.5) {
                if (comp.v < 13.4 || comp.v > 16.0) return { u: 16.4, v: 14.8 };
                return { u: 12.2, v: 14.8 };
            }
            return null;
        }

        function getState() {
            if (!active || !obj) return null;
            var gateMob = findUnitByUid(obj.gateMobUid);
            var twMob = findUnitByUid(obj.towerMobUid);
            var aliveArchers = countAliveWallArchers();
            return {
                mode: 'siege_assault',
                isAssault: true,
                runId: obj.runId,
                castleId: obj.castleId,
                castleName: obj.castleName,
                difficulty: obj.difficulty,
                formalMode: obj.formalMode,
                phase: obj.phase,
                gateBreached: obj.gateBreached,
                gateBreachedAtSec: obj.gateBreachedAtSec,
                reinforce1Spawned: obj.reinforce1Spawned,
                reinforce2Spawned: obj.reinforce2Spawned,
                aliveArchers: aliveArchers,
                totalArchers: obj.totalArchers,
                archersCleared: obj.archersCleared,
                aliveDefenders: countAliveDefenders(),
                kills: obj.kills,
                settled: obj.settled,
                activeVolleys: obj.activeVolleys.map(function (v) { return { u: v.u, v: v.v, radius: v.radius, elapsed: v.elapsed, duration: v.duration }; }),
                gate: gateMob ? {
                    uid: gateMob.uid,
                    name: gateMob.name,
                    hp: Math.max(0, Math.floor(gateMob.hp)),
                    maxHp: Math.max(1, Math.floor(gateMob.maxHp)),
                    hpPct: Math.max(0, Math.min(100, Math.round((gateMob.hp / Math.max(1, gateMob.maxHp)) * 100))),
                    destroyed: gateMob.state === MOB_STATES.DEAD || gateMob.hp <= 0
                } : null,
                assaultTower: twMob ? {
                    uid: twMob.uid,
                    name: twMob.name,
                    hp: Math.max(0, Math.floor(twMob.hp)),
                    maxHp: Math.max(1, Math.floor(twMob.maxHp)),
                    hpPct: Math.max(0, Math.min(100, Math.round((twMob.hp / Math.max(1, twMob.maxHp)) * 100))),
                    invulnerable: !!twMob.invulnerable,
                    destroyed: twMob.state === MOB_STATES.DEAD || twMob.hp <= 0
                } : null
            };
        }

        function cleanup() {
            if (map && typeof map.setGateBlocked === 'function') map.setGateBlocked(false);
            active = false;
            obj = null;
            if (state) state.objective = { mode: 'boss_kill' };
        }

        return {
            mode: 'siege_assault',
            init: init,
            start: start,
            step: step,
            onMobDamaged: onMobDamaged,
            onMobKilled: onMobKilled,
            onPlayerDeath: onPlayerDeath,
            pickEnemyTarget: pickEnemyTarget,
            pickDefenseTarget: pickDefenseTarget,
            getChaseWaypoint: getChaseWaypoint,
            isAutonomousDefenseActive: isAutonomousDefenseActive,
            getState: getState,
            cleanup: cleanup
        };
    }

    // ─── 討伐殿堂「風木破門攻城戰」子頁 HTML 渲染（委派呼叫以嚴守 rpg-scene-hall-modal.js 行數上限）───
    function buildHallPanelHtml(opts) {
        var o = opts || {};
        var rec = o.rec || {};
        var cdLeft = Math.max(0, Number(o.cdLeft) || 0);
        var hasLiveRole = !!o.hasLiveRole;
        var dbItems = o.dbItems || {};
        var dropChips = FOCUS_DROP_IDS.map(function (itemId) {
            var itDef = dbItems[itemId];
            return '<span class="rpg-hall-drop-chip is-legend">✦ ' + escapeHtml((itDef && itDef.n) || itemId) + '</span>';
        }).join('');
        var formalBtn = !hasLiveRole
            ? '<button type="button" class="rpg-hall-act-primary" disabled>正式破門攻城（需先載入角色）</button>'
            : (cdLeft > 0
                ? '<button type="button" class="rpg-hall-act-primary" disabled>正式攻城冷卻中（餘 ' + Math.ceil(cdLeft / 60) + ' 分・可免費演練）</button>'
                : '<button type="button" id="rpg-assault-windwood-formal" class="rpg-hall-act-primary">正式破門攻城（結算領獎・計 30 分冷卻）</button>');
        var bestTxt = rec.bestSec > 0 ? (rec.bestSec + ' 秒') : '尚無紀錄';
        var topNote = '風木攻城勝場 <strong>' + (rec.totalWins || 0) + '</strong>（正式 ' + (rec.formalWins || 0) + '・演練 ' + (rec.practiceWins || 0) + '）'
            + '｜最快破城 <strong>' + bestTxt + '</strong>｜演武模式絕不更動原版城堡歸屬';

        var leftCol = '<div style="display:flex;flex-direction:column;gap:6px">'
            + '<div style="padding:8px;background:rgba(28,21,14,0.92);border:1px solid #8a6c3a;font-size:11px;color:#d6c6a8;line-height:1.6">'
            + '  <div style="font-size:12px;font-weight:700;color:#fde68a;margin-bottom:4px">三階段破門攻城節奏</div>'
            + '  <div><strong>1. 破門強攻</strong>：掃蕩門前拉斯塔巴德衛隊並擊破【風木城門】，開啟內城通道。</div>'
            + '  <div><strong>2. 城牆壓制</strong>：左右箭樓 4 名火焰弓手齊射箭雨，破門後突入清剿即可解除壓制。</div>'
            + '  <div><strong>3. 奪塔總攻</strong>：擊退內城援軍與總督衛隊（闇黑的騎士范德），摧毀【風木守護塔】獲勝！</div>'
            + '</div>'
            + '<div style="padding:8px;background:rgba(22,17,12,0.9);border:1px solid rgba(138,108,58,0.45);font-size:11px;color:#cbbba0;line-height:1.55">'
            + '  <div style="font-weight:700;color:#fde68a;margin-bottom:3px">戰功評級與安全保障</div>'
            + '  <div>• 通關速度與清剿城牆弓手數決定 <strong>SSS／S／A／B</strong> 戰功倍率。</div>'
            + '  <div>• 練習演武永久免費無限次；正式攻城採獨立 30 分鐘冷卻，與肯特守城互不衝突。</div>'
            + '</div>'
            + '</div>';

        return '<div class="rpg-hall-power" style="justify-content:space-between;width:100%"><span class="rpg-hall-power-lbl" style="color:#fde68a">' + topNote + '</span></div>'
            + '<div class="rpg-hall-stage" id="rpg-assault-stage">'
            + '  <div class="rpg-hall-roster" style="max-height:none">' + leftCol + '</div>'
            + '  <div class="rpg-hall-detail">'
            + '    <div class="rpg-hall-hero-art" style="background-image:url(\'' + escapeHtml(ASSAULT_CONFIG.portraitPath) + '\')">'
            + '      <div class="rpg-hall-hero-head">'
            + '        <div class="rpg-hall-hero-sub">風木沙漠城堡 · 外城門至內城守護塔</div>'
            + '        <div class="rpg-hall-hero-name">' + escapeHtml(ASSAULT_CONFIG.title) + '</div>'
            + '        <div class="rpg-hall-hero-badges" style="flex-wrap:nowrap;white-space:nowrap">'
            + '          <span>破門開道</span><span>城牆箭雨壓制</span><span>兩批內城援軍</span>'
            + '        </div>'
            + '      </div>'
            + '    </div>'
            + '    <div class="rpg-hall-mech-box"><div class="rpg-hall-sec-lbl">破門攻堅戰術重點</div><div class="rpg-hall-mech-list">'
            + '      <span class="rpg-hall-mech-tag">✦ 城門未破前內城封鎖且守護塔免傷，請全隊集中火力強攻風木城門</span>'
            + '      <span class="rpg-hall-mech-tag">✦ 地面出現赤橙箭雨預警圈時即時走位閃避，破門後可順路清剿箭樓弓手</span>'
            + '      <span class="rpg-hall-mech-tag">✦ 守護塔低於 55% 耐久將觸發總督衛隊援軍，善用 [Z] 集火速斬奪塔</span>'
            + '    </div></div>'
            + '    <div class="rpg-hall-drop-box"><div class="rpg-hall-sec-lbl">正式攻城戰利品池</div><div class="rpg-hall-drop-grid">' + dropChips + '</div></div>'
            + '    <div class="rpg-hall-actions">'
            + '      <button type="button" id="rpg-assault-windwood-practice" class="rpg-hall-act-secondary">免費破門演練（無限次）</button>'
            + '      ' + formalBtn
            + '    </div>'
            + '  </div>'
            + '</div>';
    }

    return {
        ASSAULT_CONFIG: ASSAULT_CONFIG,
        GATE_SPEC: GATE_SPEC,
        TOWER_SPEC: TOWER_SPEC,
        PRELOAD_MOBS: PRELOAD_MOBS,
        GATE_GUARDS: GATE_GUARDS,
        WALL_ARCHERS: WALL_ARCHERS,
        BREACH_REINFORCEMENTS: BREACH_REINFORCEMENTS,
        TOWER_REINFORCEMENTS: TOWER_REINFORCEMENTS,
        ASSAULT_REWARD_POOL: ASSAULT_REWARD_POOL,
        FOCUS_DROP_IDS: FOCUS_DROP_IDS,
        computeAssaultGrade: computeAssaultGrade,
        computeAssaultReward: computeAssaultReward,
        createAssaultLedger: createAssaultLedger,
        createAssaultObjectiveController: createAssaultObjectiveController,
        buildHallPanelHtml: buildHallPanelHtml
    };
});
