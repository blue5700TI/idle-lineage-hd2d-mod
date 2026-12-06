/**
 * rpg/rpg-boss-hall.js — v1.7.0 (RPG-06 / MOD-08) BOSS 討伐殿堂規格、經濟守門帳本與小隊戰報計算
 *
 * - 無 DOM 依賴，支援 Node.js 單元測試與瀏覽器 RPG 場景共用
 * - 嚴格對齊 js/00-data.js DB.mobs 與 js/01-drops-config.js MOB_DROPS 鍵值
 * - 經濟與紀錄帳本存於 localStorage（< 3 KB，相容 file:// 開啟）
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_BOSS_HALL = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-boss-hall] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var LEDGER_STORAGE_KEY = 'mod_boss_hall_ledger_v1';

    // 討伐殿堂四王規格表（數值基準嚴格核對 js/00-data.js DB.mobs）
    var BOSS_CATALOG = Object.freeze({
        blackelder: Object.freeze({
            id: 'blackelder',
            mobId: 'blackelder',
            name: '黑長者',
            displayName: '雷霆 黑長者',
            icon: '',
            arenaTitle: '討伐殿堂：黑長者雷霆祭壇',
            shortTitle: '殿堂：黑長者',
            cooldownSec: 600,
            ticketGold: 10000,
            summary: '極道落雷點名鎖定 ／ 半血三波雷霆風暴雷陣',
            fallbackDb: Object.freeze({
                n: '黑長者', lv: 50, s: 'S', hard: true,
                hp: 2500, ac: -45, mr: 90, exp: 2501,
                goldMin: 245, goldMax: 1121, atkSpd: 2.0,
                dmg: [3, 78], db: 59, hit: 73
            }),
            practiceStats: Object.freeze({
                lv: 26, hp: 900, ac: -15, mr: 30, dr: 2, exp: 750,
                goldMin: 180, goldMax: 520, atkSpd: 1.8, dmg: [2, 16], db: 6, hit: 14
            })
        }),
        baphomet: Object.freeze({
            id: 'baphomet',
            mobId: 'baphomet',
            name: '巴風特',
            displayName: '魔神 巴風特',
            icon: '',
            arenaTitle: '討伐殿堂：巴風特血色祭壇',
            shortTitle: '殿堂：巴風特',
            cooldownSec: 900,
            ticketGold: 15000,
            summary: '地裂術預警紅圈 ／ 半血狂暴震裂術雙環',
            fallbackDb: Object.freeze({
                n: '巴風特', lv: 61, s: 'S', hard: true,
                hp: 16000, ac: -65, mr: 80, exp: 2602,
                goldMin: 365, goldMax: 1354, atkSpd: 1.5,
                dmg: [3, 89], db: 27, hit: 73
            }),
            practiceStats: Object.freeze({
                lv: 28, hp: 1050, ac: -18, mr: 35, dr: 3, exp: 850,
                goldMin: 220, goldMax: 650, atkSpd: 1.5, dmg: [2, 20], db: 8, hit: 16
            })
        }),
        dk: Object.freeze({
            id: 'dk',
            mobId: 'dk',
            name: '死亡騎士',
            displayName: '死亡騎士王',
            icon: '',
            arenaTitle: '討伐殿堂：冥界死亡騎士王座',
            shortTitle: '殿堂：死亡騎士王',
            cooldownSec: 1200,
            ticketGold: 30000,
            summary: '熾焰地裂斬 ／ 吸血鬼之吻 ／ 半血召喚黑騎士護衛',
            fallbackDb: Object.freeze({
                n: '死亡騎士', lv: 75, s: 'S', hard: true,
                hp: 6000, ac: -72, mr: 100, exp: 6185,
                goldMin: 521, goldMax: 3155, atkSpd: 0.8,
                dmg: [2, 91], db: 18, hit: 76
            }),
            practiceStats: Object.freeze({
                lv: 30, hp: 1250, ac: -22, mr: 40, dr: 4, exp: 1050,
                goldMin: 280, goldMax: 780, atkSpd: 1.15, dmg: [3, 18], db: 10, hit: 18
            })
        }),
        // 第 4 王：長老（DB.mobs.elder 原本只是 Lv.21 / HP 250 的一般怪 → 殿堂首領化：攻防對齊 DB、HP ×8）
        elder: Object.freeze({
            id: 'elder',
            mobId: 'elder',
            name: '長老',
            displayName: '雷電 長老',
            icon: '',
            arenaTitle: '討伐殿堂：長老議會高台',
            shortTitle: '殿堂：長老',
            cooldownSec: 300,
            ticketGold: 5000,
            summary: '雷電能量蓄力可斷招 ／ 半血召喚長老幻影',
            authenticHpMult: 8,
            castDmgScale: 0.55,
            recommendedTiers: Object.freeze({ practice: 'lv35', authentic: 'lv35', heroic: 'lv55' }),
            fallbackDb: Object.freeze({
                n: '長老', lv: 21, s: 'S',
                hp: 250, ac: -5, mr: 30, exp: 442,
                goldMin: 80, goldMax: 140, atkSpd: 2.0,
                dmg: [2, 18], db: 9, hit: 0
            }),
            practiceStats: Object.freeze({
                lv: 20, hp: 700, ac: -10, mr: 25, dr: 1, exp: 520,
                goldMin: 120, goldMax: 360, atkSpd: 2.0, dmg: [2, 12], db: 4, hit: 10
            })
        }),
        // 第 5 王：克特（DB.mobs.kurt 本身就是王，原版真身照 DB 不放大）
        kurt: Object.freeze({
            id: 'kurt',
            mobId: 'kurt',
            name: '克特',
            displayName: '風洞之主 克特',
            icon: '',
            arenaTitle: '討伐殿堂：風洞騎士審判殿堂',
            shortTitle: '殿堂：克特',
            cooldownSec: 1050,
            ticketGold: 20000,
            summary: '盾擊暈眩 ／ 架勢反彈要停手 ／ 半血審判落雷要散開',
            recommendedTiers: Object.freeze({ practice: 'lv35', authentic: 'lv55', heroic: 'lv75' }),
            fallbackDb: Object.freeze({
                n: '克特', lv: 65, s: 'S', hard: true,
                hp: 4500, ac: -67, mr: 65, exp: 5185,
                goldMin: 426, goldMax: 2155, atkSpd: 1.0,
                dmg: [3, 75], db: 23, hit: 74
            }),
            practiceStats: Object.freeze({
                lv: 29, hp: 1150, ac: -20, mr: 35, dr: 3, exp: 950,
                goldMin: 250, goldMax: 700, atkSpd: 1.3, dmg: [3, 16], db: 8, hit: 16
            })
        })
    });

    var BOSS_ORDER = Object.freeze(['blackelder', 'baphomet', 'dk', 'elder', 'kurt']);

    var DIFFICULTY_TIERS = Object.freeze({
        practice: Object.freeze({
            id: 'practice',
            label: '體驗版',
            badgeColor: '#0369a1',
            allowFormalLoot: false,
            hpMult: 1,
            dmgMult: 1,
            cdMult: 1
        }),
        authentic: Object.freeze({
            id: 'authentic',
            label: '原版真身',
            badgeColor: '#6d28d9',
            allowFormalLoot: true,
            hpMult: 1,
            dmgMult: 1,
            cdMult: 1
        }),
        heroic: Object.freeze({
            id: 'heroic',
            label: '英雄強化',
            badgeColor: '#b91c1c',
            allowFormalLoot: true,
            hpMult: 1.5,
            dmgMult: 1.25,
            cdMult: 0.78
        })
    });

    var DIFFICULTY_ORDER = Object.freeze(['practice', 'authentic', 'heroic']);

    // 測試副本專用練手戰力檔位（絕不反向影響正式存檔角色）
    var SANDBOX_POWER_PRESETS = Object.freeze({
        lv35: Object.freeze({
            id: 'lv35', label: 'Lv.35 銀騎王族', shortLabel: 'Lv.35',
            lv: 35, mhp: 680, mmp: 240, ac: -24, dr: 8, mr: 30,
            meleeDmg: 28, meleeHit: 36, extraDmg: 6, meleeCrit: 12,
            int: 18, wpnDmgS: 16, wpnDmgL: 16, potions: 60, attackIntervalSec: 0.58
        }),
        lv55: Object.freeze({
            id: 'lv55', label: 'Lv.55 死騎盟主', shortLabel: 'Lv.55',
            lv: 55, mhp: 1280, mmp: 380, ac: -54, dr: 14, mr: 55,
            meleeDmg: 46, meleeHit: 62, extraDmg: 10, meleeCrit: 16,
            int: 22, wpnDmgS: 20, wpnDmgL: 20, potions: 99, attackIntervalSec: 0.48
        }),
        lv75: Object.freeze({
            id: 'lv75', label: 'Lv.75 亞丁盟主', shortLabel: 'Lv.75',
            lv: 75, mhp: 2100, mmp: 560, ac: -78, dr: 22, mr: 80,
            meleeDmg: 72, meleeHit: 86, extraDmg: 16, meleeCrit: 22,
            int: 26, wpnDmgS: 24, wpnDmgL: 24, potions: 99, attackIntervalSec: 0.40
        })
    });

    var SANDBOX_POWER_ORDER = Object.freeze(['lv35', 'lv55', 'lv75']);

    function buildSandboxHeroPreset(tierId) {
        var key = SANDBOX_POWER_PRESETS[tierId] ? tierId : 'lv55';
        var p = SANDBOX_POWER_PRESETS[key];
        return {
            powerTier: key,
            name: '亞丁王族',
            avatar: '王子',
            cls: 'royal',
            mastery: '',
            wpnKey: 'sword1',
            morph: null,
            lv: p.lv,
            mhp: p.mhp,
            mmp: p.mmp,
            ac: p.ac,
            dr: p.dr,
            mr: p.mr,
            meleeDmg: p.meleeDmg,
            meleeHit: p.meleeHit,
            extraDmg: p.extraDmg,
            meleeCrit: p.meleeCrit,
            int: p.int,
            wpnDmgS: p.wpnDmgS,
            wpnDmgL: p.wpnDmgL,
            potions: p.potions,
            attackIntervalSec: p.attackIntervalSec
        };
    }

    function recommendedSandboxTier(difficulty, bossId) {
        var bSpec = bossId ? BOSS_CATALOG[bossId] : null;
        if (bSpec && bSpec.recommendedTiers && bSpec.recommendedTiers[difficulty]) return bSpec.recommendedTiers[difficulty];
        if (difficulty === 'heroic') return 'lv75';
        if (difficulty === 'authentic') return 'lv55';
        return 'lv35';
    }

    function getBossSpec(bossIdOrMobId) {
        if (BOSS_CATALOG[bossIdOrMobId]) return BOSS_CATALOG[bossIdOrMobId];
        for (var i = 0; i < BOSS_ORDER.length; i++) {
            var sp = BOSS_CATALOG[BOSS_ORDER[i]];
            if (sp.mobId === bossIdOrMobId || sp.name === bossIdOrMobId) return sp;
        }
        return BOSS_CATALOG.baphomet;
    }

    function resolveBossCombatProfile(bossIdOrMobId, difficulty, dbMob) {
        var spec = getBossSpec(bossIdOrMobId);
        var tier = DIFFICULTY_TIERS[difficulty] || DIFFICULTY_TIERS.practice;
        if (tier.id === 'practice') {
            var ps = spec.practiceStats;
            return {
                bossId: spec.id,
                mobId: spec.mobId,
                name: spec.name,
                displayName: spec.displayName,
                lv: ps.lv,
                hp: ps.hp,
                ac: ps.ac,
                mr: ps.mr,
                dr: ps.dr,
                exp: ps.exp,
                goldMin: ps.goldMin,
                goldMax: ps.goldMax,
                atkSpd: ps.atkSpd,
                dmg: ps.dmg.slice(),
                db: ps.db,
                hit: ps.hit,
                hard: true,
                cdMult: 1,
                castDmgScale: spec.castDmgScale || 1,
                difficultyTag: 'practice',
                difficultyLabel: tier.label
            };
        }
        var src = dbMob || spec.fallbackDb;
        var baseDmg = Array.isArray(src.dmg) ? src.dmg : spec.fallbackDb.dmg;
        var isHeroic = tier.id === 'heroic';
        return {
            bossId: spec.id,
            mobId: spec.mobId,
            name: (src && src.n) || spec.name,
            displayName: spec.displayName,
            lv: (src && src.lv) || spec.fallbackDb.lv,
            hp: Math.max(100, Math.round(((src && src.hp) || spec.fallbackDb.hp) * tier.hpMult * (spec.authenticHpMult || 1))),
            ac: (src && src.ac != null) ? src.ac : spec.fallbackDb.ac,
            mr: (src && src.mr != null) ? src.mr : spec.fallbackDb.mr,
            dr: (isHeroic ? 11 : 8),
            exp: Math.round(((src && src.exp) || spec.fallbackDb.exp) * (isHeroic ? 1.35 : 1)),
            goldMin: (src && src.goldMin) || spec.fallbackDb.goldMin,
            goldMax: (src && src.goldMax) || spec.fallbackDb.goldMax,
            atkSpd: (src && src.atkSpd) || spec.fallbackDb.atkSpd,
            dmg: [baseDmg[0], Math.max(baseDmg[1], Math.round(baseDmg[1] * tier.dmgMult))],
            db: Math.round(((src && src.db != null) ? src.db : spec.fallbackDb.db) * tier.dmgMult),
            hit: ((src && src.hit != null) ? src.hit : spec.fallbackDb.hit) + (isHeroic ? 8 : 0),
            hard: true,
            cdMult: tier.cdMult,
            castDmgScale: spec.castDmgScale || 1,
            difficultyTag: tier.id,
            difficultyLabel: tier.label
        };
    }

    /**
     * 經濟冷卻與個人通關紀錄帳本（寫入 localStorage，極輕量且異常安全）
     */
    function createBossHallLedger(storageArg) {
        var storage = storageArg !== undefined ? storageArg : (typeof localStorage !== 'undefined' ? localStorage : null);

        function createEmptyState() {
            var bosses = {};
            for (var i = 0; i < BOSS_ORDER.length; i++) {
                bosses[BOSS_ORDER[i]] = {
                    lastFormalClearAt: 0,
                    formalClears: 0,
                    practiceClears: 0,
                    heroicClears: 0,
                    bestClearSec: {}
                };
            }
            return { version: 1, bosses: bosses, history: [] };
        }

        function loadState() {
            var base = createEmptyState();
            if (!storage || typeof storage.getItem !== 'function') return base;
            try {
                var raw = storage.getItem(LEDGER_STORAGE_KEY);
                if (!raw) return base;
                var parsed = JSON.parse(raw);
                if (!parsed || typeof parsed !== 'object') return base;
                if (parsed.bosses && typeof parsed.bosses === 'object') {
                    for (var i = 0; i < BOSS_ORDER.length; i++) {
                        var bid = BOSS_ORDER[i];
                        var src = parsed.bosses[bid];
                        if (src && typeof src === 'object') {
                            base.bosses[bid] = {
                                lastFormalClearAt: Number(src.lastFormalClearAt) || 0,
                                formalClears: Number(src.formalClears) || 0,
                                practiceClears: Number(src.practiceClears) || 0,
                                heroicClears: Number(src.heroicClears) || 0,
                                bestClearSec: (src.bestClearSec && typeof src.bestClearSec === 'object') ? Object.assign({}, src.bestClearSec) : {}
                            };
                        }
                    }
                }
                if (Array.isArray(parsed.history)) {
                    base.history = parsed.history.slice(0, 10);
                }
            } catch (e) {}
            return base;
        }

        function saveState(st) {
            if (!storage || typeof storage.setItem !== 'function') return false;
            try {
                storage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(st));
                return true;
            } catch (e) {
                return false;
            }
        }

        function getBossRecord(bossId) {
            var st = loadState();
            var spec = getBossSpec(bossId);
            return st.bosses[spec.id] || createEmptyState().bosses[spec.id];
        }

        function getCooldownLeftSec(bossId, nowMs) {
            var spec = getBossSpec(bossId);
            var rec = getBossRecord(spec.id);
            if (!rec.lastFormalClearAt) return 0;
            var now = nowMs != null ? Number(nowMs) : Date.now();
            var elapsedSec = Math.max(0, (now - rec.lastFormalClearAt) / 1000);
            return Math.max(0, Math.ceil(spec.cooldownSec - elapsedSec));
        }

        function canEnterFormal(bossId, difficulty, nowMs, playerGold) {
            var spec = getBossSpec(bossId);
            var tier = DIFFICULTY_TIERS[difficulty] || DIFFICULTY_TIERS.practice;
            if (!tier.allowFormalLoot) {
                return {
                    ok: false,
                    reason: 'practice_tier_no_formal_loot',
                    cooldownLeftSec: 0,
                    ticketGold: spec.ticketGold,
                    canPayTicket: false
                };
            }
            var cdLeft = getCooldownLeftSec(spec.id, nowMs);
            var gold = Number(playerGold) || 0;
            if (cdLeft > 0) {
                return {
                    ok: false,
                    reason: 'cooldown_active',
                    cooldownLeftSec: cdLeft,
                    ticketGold: spec.ticketGold,
                    canPayTicket: gold >= spec.ticketGold
                };
            }
            return {
                ok: true,
                reason: 'ready',
                cooldownLeftSec: 0,
                ticketGold: spec.ticketGold,
                canPayTicket: gold >= spec.ticketGold
            };
        }

        function recordVictory(bossId, difficulty, report, nowMs, isFormal) {
            var spec = getBossSpec(bossId);
            var tier = DIFFICULTY_TIERS[difficulty] || DIFFICULTY_TIERS.practice;
            var st = loadState();
            var rec = st.bosses[spec.id];
            var now = nowMs != null ? Number(nowMs) : Date.now();
            var sec = Math.max(0.5, Number(report && report.elapsedSec) || 0.5);
            var prevBest = rec.bestClearSec[tier.id] != null ? Number(rec.bestClearSec[tier.id]) : null;
            var isNewRecord = (prevBest == null || sec < prevBest);
            if (isNewRecord) {
                rec.bestClearSec[tier.id] = +sec.toFixed(2);
            }
            if (isFormal && tier.allowFormalLoot) {
                rec.lastFormalClearAt = now;
                rec.formalClears += 1;
                if (tier.id === 'heroic') rec.heroicClears += 1;
            } else {
                rec.practiceClears += 1;
            }
            st.history.unshift({
                bossId: spec.id,
                bossName: spec.displayName,
                difficulty: tier.id,
                formal: !!(isFormal && tier.allowFormalLoot),
                elapsedSec: +sec.toFixed(2),
                mvpName: report && report.mvp ? report.mvp.name : '',
                at: now
            });
            st.history = st.history.slice(0, 10);
            saveState(st);
            return {
                isNewRecord: isNewRecord,
                prevBestSec: prevBest,
                bestSec: rec.bestClearSec[tier.id],
                cooldownLeftSec: (isFormal && tier.allowFormalLoot) ? spec.cooldownSec : 0
            };
        }

        function clearForTest() {
            if (storage && typeof storage.removeItem === 'function') {
                storage.removeItem(LEDGER_STORAGE_KEY);
            }
        }

        return {
            getState: loadState,
            getBossRecord: getBossRecord,
            getCooldownLeftSec: getCooldownLeftSec,
            canEnterFormal: canEnterFormal,
            recordVictory: recordVictory,
            clearForTest: clearForTest
        };
    }

    var battleSeq = 0;

    /**
     * 小隊戰報即時記帳器：依戰鬥事件流統計主角與每位同伴的貢獻與 MVP
     */
    function createEncounterTracker(opts) {
        opts = opts || {};
        var bossSpec = getBossSpec(opts.bossId || 'baphomet');
        var tier = DIFFICULTY_TIERS[opts.difficulty] || DIFFICULTY_TIERS.practice;
        var formalMode = !!opts.formalMode;
        var members = new Map();
        var memberOrder = [];
        var engagedAtSec = null;
        var finalized = false;
        // 王專屬機制統計（長老：雷電能量斷招／蓄滿、幻影擊破；其他王的召喚護衛也一併計入）
        var mech = {
            channels: 0, channelInterrupts: 0, channelReleased: 0, addsSummoned: 0, addsKilled: 0,
            // 克特：盾擊命中／閃開、架勢反彈總量、審判落雷波及人次
            shieldBashHits: 0, shieldBashDodged: 0, stanceReflectDmg: 0, judgmentVictims: 0
        };
        var addUidSet = {};
        var battleId = String(opts.battleId || (bossSpec.id + '_' + Date.now().toString(36) + '_' + (++battleSeq)));

        function ensureMember(uid, info) {
            var k = String(uid || 'player');
            if (!members.has(k)) {
                members.set(k, {
                    uid: k,
                    isPlayer: k === 'player',
                    kind: (info && info.kind) || (k === 'player' ? 'player' : 'merc'),
                    name: (info && info.name) || (k === 'player' ? '主角' : k),
                    damageDealt: 0,
                    damageTaken: 0,
                    healingDone: 0,
                    interrupts: 0,
                    dodges: 0,
                    downedCount: 0,
                    potionsUsed: 0,
                    hits: 0,
                    crits: 0
                });
                memberOrder.push(k);
            } else if (info && info.name) {
                members.get(k).name = info.name;
            }
            return members.get(k);
        }

        function syncRoster(playerObj, companionsList) {
            if (playerObj) {
                ensureMember('player', { kind: 'player', name: playerObj.name || '主角' });
            }
            if (Array.isArray(companionsList)) {
                for (var i = 0; i < companionsList.length; i++) {
                    var c = companionsList[i];
                    if (c && c.uid) {
                        ensureMember(c.uid, { kind: c.kind || 'merc', name: c.name || ('夥伴' + (i + 1)) });
                    }
                }
            }
        }

        syncRoster(opts.player, opts.companions);

        function markEngaged(simTimeSec) {
            if (engagedAtSec == null) {
                engagedAtSec = Number(simTimeSec) || 0;
            }
        }

        function ingestEvent(ev) {
            if (!ev || finalized) return;
            var t = Number(ev.simTimeSec) || 0;

            if (ev.type === 'damage_number') {
                if (ev.target === 'mob' && ev.hit && ev.dmg > 0) {
                    markEngaged(t);
                    var srcUid = ev.sourceUid || 'player';
                    var srcMem = ensureMember(srcUid);
                    srcMem.damageDealt += Math.max(0, Math.floor(ev.dmg));
                    srcMem.hits += 1;
                    if (ev.crit || ev.heavy) srcMem.crits += 1;
                } else if (ev.target === 'player' && ev.dmg > 0) {
                    markEngaged(t);
                    ensureMember('player').damageTaken += Math.max(0, Math.floor(ev.dmg));
                } else if (ev.target === 'companion' && ev.compUid && ev.dmg > 0) {
                    markEngaged(t);
                    ensureMember(ev.compUid).damageTaken += Math.max(0, Math.floor(ev.dmg));
                }
            } else if (ev.type === 'companion_heal') {
                if (ev.compUid && ev.amount > 0) {
                    ensureMember(ev.compUid, { name: ev.compName }).healingDone += Math.max(0, Math.floor(ev.amount));
                }
            } else if (ev.type === 'player_heal') {
                if (ev.source === '紅色藥水') {
                    ensureMember('player').potionsUsed += 1;
                } else if (ev.amount > 0 && (!ev.source || String(ev.source).indexOf('治癒術') === 0 || ev.source === '初級治癒術')) {
                    ensureMember('player').healingDone += Math.max(0, Math.floor(ev.amount));
                }
            } else if (ev.type === 'boss_cast_interrupted') {
                markEngaged(t);
                if (ev.skn === '雷電能量') mech.channelInterrupts += 1;
                ensureMember(ev.sourceUid || 'player').interrupts += 1;
            } else if (ev.type === 'boss_cast_dodged') {
                markEngaged(t);
                if (ev.skn === '盾擊' && ev.targetedPlayer && Array.isArray(ev.dodgedUids) && ev.dodgedUids.indexOf('player') >= 0) mech.shieldBashDodged += 1;
                if (Array.isArray(ev.dodgedUids) && ev.dodgedUids.length > 0) {
                    for (var i = 0; i < ev.dodgedUids.length; i++) {
                        ensureMember(ev.dodgedUids[i]).dodges += 1;
                    }
                } else {
                    ensureMember('player').dodges += 1;
                }
            } else if (ev.type === 'companion_downed') {
                if (ev.compUid) {
                    ensureMember(ev.compUid, { name: ev.name, kind: ev.kind }).downedCount += 1;
                }
            } else if (ev.type === 'player_death') {
                ensureMember('player').downedCount += 1;
            } else if (ev.type === 'boss_cast_start' || ev.type === 'boss_summon_adds') {
                markEngaged(t);
                if (ev.type === 'boss_cast_start' && ev.skn === '雷電能量' && !ev.isAdd) mech.channels += 1;
                if (ev.type === 'boss_summon_adds' && Array.isArray(ev.addUids)) {
                    for (var ai = 0; ai < ev.addUids.length; ai++) {
                        if (!addUidSet[ev.addUids[ai]]) {
                            addUidSet[ev.addUids[ai]] = true;
                            mech.addsSummoned += 1;
                        }
                    }
                }
            } else if (ev.type === 'boss_channel_released') {
                mech.channelReleased += 1;
            } else if (ev.type === 'boss_cast_hit' && ev.skn === '盾擊') {
                mech.shieldBashHits += 1;
            } else if (ev.type === 'boss_stance_reflect' && ev.dmg > 0) {
                mech.stanceReflectDmg += Math.floor(ev.dmg);
            } else if (ev.type === 'boss_judgment_strike') {
                mech.judgmentVictims += Math.max(0, Number(ev.victims) || 0);
            } else if (ev.type === 'mob_killed') {
                if (ev.mobUid && addUidSet[ev.mobUid] === true) {
                    addUidSet[ev.mobUid] = 'dead';
                    mech.addsKilled += 1;
                }
            }
        }

        function computeMvp(rows) {
            if (!rows.length) return null;
            var best = null;
            var bestScore = -1;
            for (var i = 0; i < rows.length; i++) {
                var r = rows[i];
                var score = r.damageDealt + r.healingDone * 1.45 + r.damageTaken * 0.35 + r.interrupts * 220 + r.dodges * 90;
                if (score > bestScore) {
                    bestScore = score;
                    best = r;
                }
            }
            if (!best) return null;
            var title = '輸出 MVP';
            if (best.healingDone > best.damageDealt && best.healingDone > 0) title = '守護神醫';
            else if (best.interrupts >= 2 && best.damageDealt < rows[0].damageDealt * 0.5) title = '斷招大師';
            else if (best.damageTaken > best.damageDealt * 1.6 && best.damageTaken > 0) title = '鐵壁前鋒';
            return {
                uid: best.uid,
                name: best.name,
                title: title,
                score: Math.round(bestScore)
            };
        }

        function finalizeReport(outcome, currentSimTimeSec, lootInfo) {
            finalized = true;
            var nowT = Number(currentSimTimeSec) || 0;
            var rawElapsed = engagedAtSec != null ? Math.max(0, nowT - engagedAtSec) : nowT;
            var safeElapsed = Math.max(0.5, rawElapsed);

            var totalDmg = 0;
            var totalHeal = 0;
            var totalTaken = 0;
            var rows = [];
            for (var i = 0; i < memberOrder.length; i++) {
                var m = members.get(memberOrder[i]);
                totalDmg += m.damageDealt;
                totalHeal += m.healingDone;
                totalTaken += m.damageTaken;
                rows.push(Object.assign({}, m));
            }
            for (var j = 0; j < rows.length; j++) {
                var row = rows[j];
                row.dps = +(row.damageDealt / safeElapsed).toFixed(1);
                row.dmgSharePct = totalDmg > 0 ? +((row.damageDealt / totalDmg) * 100).toFixed(1) : 0;
            }
            rows.sort(function (a, b) {
                if (b.damageDealt !== a.damageDealt) return b.damageDealt - a.damageDealt;
                return b.healingDone - a.healingDone;
            });

            var mvp = computeMvp(rows);
            return {
                battleId: battleId,
                outcome: outcome || 'victory',
                bossId: bossSpec.id,
                bossName: bossSpec.displayName,
                bossIcon: bossSpec.icon,
                difficulty: tier.id,
                difficultyLabel: tier.label,
                formalMode: !!(formalMode && tier.allowFormalLoot),
                elapsedSec: +safeElapsed.toFixed(2),
                totalDamage: totalDmg,
                teamDps: +(totalDmg / safeElapsed).toFixed(1),
                totalHealing: totalHeal,
                totalTaken: totalTaken,
                mvp: mvp,
                members: rows,
                mechanics: Object.assign({}, mech),
                loot: lootInfo || { exp: 0, gold: 0, drops: [] }
            };
        }

        return {
            syncRoster: syncRoster,
            ingestEvent: ingestEvent,
            finalizeReport: finalizeReport,
            getEngagedAtSec: function () { return engagedAtSec; }
        };
    }

    return {
        LEDGER_STORAGE_KEY: LEDGER_STORAGE_KEY,
        BOSS_CATALOG: BOSS_CATALOG,
        BOSS_ORDER: BOSS_ORDER,
        DIFFICULTY_TIERS: DIFFICULTY_TIERS,
        DIFFICULTY_ORDER: DIFFICULTY_ORDER,
        SANDBOX_POWER_PRESETS: SANDBOX_POWER_PRESETS,
        SANDBOX_POWER_ORDER: SANDBOX_POWER_ORDER,
        buildSandboxHeroPreset: buildSandboxHeroPreset,
        recommendedSandboxTier: recommendedSandboxTier,
        getBossSpec: getBossSpec,
        resolveBossCombatProfile: resolveBossCombatProfile,
        createBossHallLedger: createBossHallLedger,
        createEncounterTracker: createEncounterTracker
    };
});
