/**
 * rpg/rpg-scene-chronicle.js — v4.6.0 亞丁英靈名冊：唯讀資料聚合核心
 *
 * - 無 DOM 依賴，支援 Node.js 單元測試與瀏覽器共用
 * - 純展示：即時讀取討伐帳本、角色與倉庫後聚合，不寫入任何存檔，也不提供任何數值加成
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root) root.MOD_RPG_CHRONICLE = api;
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-scene-chronicle] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var SPEED_SLAYER_SEC = 60;
    var VETERAN_CLEARS = 30;
    var DEFAULT_BOSS_TOTAL = 10;

    var CHRONICLE_MEDALS = Object.freeze([
        Object.freeze({ id: 'first_blood', name: '初試鋒芒', tier: 'bronze', desc: '完成任意 1 場正式討伐，單王或連戰皆可' }),
        Object.freeze({ id: 'six_boss_clear', name: '亞丁全王制霸', tier: 'silver', desc: '殿堂全部首領各完成至少 1 場正式討伐' }),
        Object.freeze({ id: 'sss_master', name: '完美無瑕', tier: 'silver', desc: '討伐任意首領獲得 SSS 評級' }),
        Object.freeze({ id: 'six_heroic', name: '英雄破曉', tier: 'gold', desc: '殿堂全部首領各完成至少 1 場英雄難度正式討伐' }),
        Object.freeze({ id: 'speed_slayer', name: '極速斬首', tier: 'gold', desc: '以英雄難度在 60 秒內擊敗任意首領' }),
        Object.freeze({ id: 'trio_rush', name: '三王連戰制霸', tier: 'silver', desc: '正式全通《三王初試煉》' }),
        Object.freeze({ id: 'hexad_rush', name: '亞丁終極傳奇', tier: 'mythic', desc: '正式全通《六王終極連戰》' }),
        Object.freeze({ id: 'dragons_rush', name: '四龍獵手', tier: 'mythic', desc: '正式全通《亞丁四大龍終極連戰》' }),
        Object.freeze({ id: 'veteran_30', name: '百戰老將', tier: 'gold', desc: '累計完成 30 場正式討伐，單王與連戰合計' }),
        Object.freeze({ id: 'collector_half', name: '神裝收藏家', tier: 'silver', desc: '持有半數以上的焦點大寶' }),
        Object.freeze({ id: 'collector_all', name: '亞丁大滿貫', tier: 'mythic', desc: '持有全部焦點大寶' })
    ]);

    // minMedals 為晉升所需的最少勳章數，由低到高排列
    var CHRONICLE_TITLES = Object.freeze([
        Object.freeze({ name: '亞丁旅者', tier: 'common', minMedals: 0 }),
        Object.freeze({ name: '討伐新銳', tier: 'bronze', minMedals: 1 }),
        Object.freeze({ name: '破陣先鋒', tier: 'silver', minMedals: 3 }),
        Object.freeze({ name: '殿堂征服者', tier: 'gold', minMedals: 5 }),
        Object.freeze({ name: '亞丁英靈', tier: 'epic', minMedals: 8 }),
        Object.freeze({ name: '不朽傳奇', tier: 'mythic', minMedals: 10 })
    ]);

    // ---- 髒資料防護 ----

    function isObj(v) {
        return !!v && typeof v === 'object';
    }

    function hasOwn(obj, key) {
        return isObj(obj) && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function asObj(v) {
        return isObj(v) ? v : {};
    }

    function toCount(v) {
        var n = Math.floor(Number(v));
        return Number.isSafeInteger(n) && n > 0 ? n : 0;
    }

    /** 沒有紀錄或時間不合理一律回 0 */
    function toSec(v) {
        var n = Number(v);
        return Number.isFinite(n) && n > 0 ? n : 0;
    }

    function sumBy(rows, key) {
        return rows.reduce(function (sum, row) { return sum + row[key]; }, 0);
    }

    function countBy(rows, key) {
        return rows.filter(function (row) { return row[key]; }).length;
    }

    // ---- 持有判定 ----

    function addItemIds(set, items) {
        if (!isObj(items)) return;
        // 裝備欄是物件、背包與倉庫是陣列，Object.keys 兩者都能走
        Object.keys(items).forEach(function (k) {
            var it = items[k];
            if (it && typeof it.id === 'string' && it.id) set.add(it.id);
        });
    }

    function addSkillIds(set, skills) {
        if (Array.isArray(skills)) {
            skills.forEach(function (sk) { if (typeof sk === 'string' && sk) set.add(sk); });
        } else if (isObj(skills)) {
            Object.keys(skills).forEach(function (sk) { if (skills[sk]) set.add(sk); });
        }
    }

    /**
     * 掃描裝備欄、背包、倉庫與已學技能。學會技能後技能書會消耗掉，所以已學的技能書也算進 ownedItemIds。
     * 判定結果與殿堂「已持有」一致（rpg-boss-hall.js getBossFeaturedDrops）；
     * 兌換紀錄另外放在 exchangedByBoss，換過但已不在身上的物品不算持有。
     */
    function collectOwnedCatalog(playerObj, warehouseItems, dbItems) {
        var pl = asObj(playerObj);
        var ownedItemIds = new Set();
        var learnedSkillIds = new Set();
        var exchangedByBoss = {};

        addItemIds(ownedItemIds, pl.eq);
        addItemIds(ownedItemIds, pl.inv);
        addItemIds(ownedItemIds, warehouseItems);
        addSkillIds(learnedSkillIds, pl.skills);
        addSkillIds(learnedSkillIds, pl.learnedSkills);

        if (isObj(dbItems)) {
            Object.keys(dbItems).forEach(function (id) {
                var def = dbItems[id];
                if (def && def.sk && learnedSkillIds.has(def.sk)) ownedItemIds.add(id);
            });
        }
        // 資料表沒有這本書時，才用 bk_* 對 sk_* 的命名規則推回去
        learnedSkillIds.forEach(function (sk) {
            var bookId = sk.indexOf('sk_') === 0 ? 'bk_' + sk.slice(3) : '';
            if (bookId && !hasOwn(dbItems, bookId)) ownedItemIds.add(bookId);
        });

        var exchanged = asObj(asObj(pl.modBossSigils).exchanged);
        Object.keys(exchanged).forEach(function (bossId) {
            if (Array.isArray(exchanged[bossId])) exchangedByBoss[bossId] = exchanged[bossId].slice();
        });

        return { ownedItemIds: ownedItemIds, learnedSkillIds: learnedSkillIds, exchangedByBoss: exchangedByBoss };
    }

    // ---- 帳本讀取 ----

    /**
     * ledger.getState() 並非純讀取：遇到舊版共用帳本會搬移寫檔，也會把待補償的紀錄落盤。
     * 帳本存在 localStorage 時，改用同一個鍵另開一份只有 getItem 的唯讀帳本來讀，確保開名冊不會寫檔。
     */
    function openReadOnlyLedger(hall, ledger) {
        try {
            var store = root && root.localStorage;
            if (!store || typeof hall.createBossHallLedger !== 'function' || typeof ledger.getStorageKey !== 'function') return null;
            var key = ledger.getStorageKey();
            // 兩個鍵都不在 localStorage，代表帳本用的是別的儲存空間，或根本還沒有紀錄
            if (store.getItem(key) == null && store.getItem(hall.LEDGER_STORAGE_KEY) == null) return null;
            var scope = String(key).replace(/^mod_boss_hall_ledger_v2_/, '');
            var twin = hall.createBossHallLedger(
                { getItem: function (k) { return store.getItem(k); } },
                scope === key ? '' : scope
            );
            return twin.getStorageKey() === key ? twin : null;
        } catch (e) {
            return null; // file:// 下存取 localStorage 可能直接拋例外
        }
    }

    /** 可傳帳本實例，也可直接傳 getState() 的結果；嚴格 0 寫入，絕不觸發遷移或補償落盤 */
    function readLedgerState(hall, ledger) {
        if (!isObj(ledger)) return {};
        if (typeof ledger.peekState === 'function') {
            try { return asObj(ledger.peekState()); } catch (e0) { return {}; }
        }
        if (typeof ledger.getState !== 'function') return ledger;
        try {
            var roTwin = openReadOnlyLedger(hall, ledger);
            if (roTwin) return asObj(roTwin.getState());
            // 若帳本帶 getStorageKey（實機正式帳本）且 localStorage 雙鍵皆空，絕不退回呼叫可能寫檔的正式 getState()
            if (typeof ledger.getStorageKey === 'function') return {};
            return asObj(ledger.getState());
        } catch (e) {
            return {};
        }
    }

    function pickBestGrade(grades, gradeRank) {
        return grades.reduce(function (best, g) {
            return hasOwn(gradeRank, g) && (!best || gradeRank[g] > gradeRank[best]) ? g : best;
        }, '');
    }

    // ---- 各區塊聚合 ----

    function buildBossRows(hall, bossRecords, playerObj, dbItems, catalog, gradeRank) {
        var order = Array.isArray(hall.BOSS_ORDER) ? hall.BOSS_ORDER : [];
        var sigils = typeof hall.getSigilState === 'function' ? hall.getSigilState(playerObj).counts : {};
        var intel = typeof hall.getBossIntelState === 'function' ? hall.getBossIntelState(playerObj).counts : {};

        return order.map(function (id) {
            var spec = asObj(asObj(hall.BOSS_CATALOG)[id]);
            var rec = asObj(asObj(bossRecords)[id]);
            var best = asObj(rec.bestClearSec);
            var grades = asObj(rec.bestGrade);
            var exchangedIds = hasOwn(catalog.exchangedByBoss, id) ? catalog.exchangedByBoss[id] : [];
            // 只取名稱、稀有度與兌換價；持有狀態由 catalog 判定，髒背包才不會讓整筆判定中斷
            var focus = typeof hall.getBossSigilCatalog === 'function' ? hall.getBossSigilCatalog(id, dbItems, null, null) : [];
            var focusItems = focus.map(function (it) {
                return {
                    id: it.id,
                    name: it.name,
                    rarity: it.rarity,
                    cost: it.cost,
                    owned: catalog.ownedItemIds.has(it.id),
                    exchanged: exchangedIds.indexOf(it.id) >= 0
                };
            });
            var formalClears = toCount(rec.formalClears);
            var heroicClears = toCount(rec.heroicClears);
            return {
                id: id,
                name: spec.name || id,
                displayName: spec.displayName || spec.name || id,
                arenaName: String(spec.arenaTitle || '').replace(/^討伐殿堂：/, ''),
                formalClears: formalClears,
                practiceClears: toCount(rec.practiceClears),
                heroicClears: heroicClears,
                bestAuthenticSec: toSec(best.authentic),
                bestHeroicSec: toSec(best.heroic),
                bestGrade: pickBestGrade(Object.keys(grades).map(function (k) { return grades[k]; }), gradeRank),
                sigilCount: toCount(sigils[id]),
                hasIntel: toCount(intel[id]) > 0,
                conquered: formalClears > 0,
                heroicConquered: heroicClears > 0,
                focusItems: focusItems,
                ownedCount: countBy(focusItems, 'owned'),
                totalCount: focusItems.length
            };
        });
    }

    function buildRushRows(hall, rushRecords) {
        var order = Array.isArray(hall.BOSS_RUSH_ORDER) ? hall.BOSS_RUSH_ORDER : [];
        return order.map(function (id) {
            var spec = asObj(asObj(hall.BOSS_RUSH_CATALOG)[id]);
            var rec = asObj(asObj(rushRecords)[id]);
            var best = asObj(rec.bestClearSec);
            var formalClears = toCount(rec.formalClears);
            var bestHeroicSec = toSec(best.heroic);
            return {
                id: id,
                name: spec.name || id,
                shortName: spec.shortName || spec.name || id,
                stageTotal: Array.isArray(spec.bosses) ? spec.bosses.length : 0,
                formalClears: formalClears,
                practiceClears: toCount(rec.practiceClears),
                bestAuthenticSec: toSec(best.authentic),
                bestHeroicSec: bestHeroicSec,
                conquered: formalClears > 0,
                // 連戰帳本沒有分難度記正式場次，只能以「曾正式全通」且「有英雄難度紀錄」推定
                heroicConquered: formalClears > 0 && bestHeroicSec > 0,
                clearBonusPerBoss: toCount(spec.clearBonusPerBoss)
            };
        });
    }

    /** 六王可定向兌換的焦點大寶，以物品 id 去重；多王都有的品項 cost 取最低價，各王價格看 costByBoss */
    function buildCollection(bossRows) {
        var items = [];
        var byId = new Map();
        bossRows.forEach(function (boss) {
            boss.focusItems.forEach(function (it) {
                var row = byId.get(it.id);
                if (!row) {
                    row = {
                        id: it.id, name: it.name, rarity: it.rarity, cost: it.cost, costByBoss: {},
                        bossIds: [], bossNames: [], owned: it.owned, exchanged: false
                    };
                    byId.set(it.id, row);
                    items.push(row);
                }
                row.cost = Math.min(row.cost, it.cost);
                row.costByBoss[boss.id] = it.cost;
                row.bossIds.push(boss.id);
                row.bossNames.push(boss.name);
                row.exchanged = row.exchanged || it.exchanged;
            });
        });
        var ownedCount = countBy(items, 'owned');
        return {
            items: items,
            ownedCount: ownedCount,
            totalCount: items.length,
            // 無條件捨去：差一件時不可顯示成 100%
            pct: items.length ? Math.floor(ownedCount * 100 / items.length) : 0
        };
    }

    function buildMedals(facts) {
        var goal = function (current, target, unit) {
            var shown = Math.min(current, target);
            return { unlocked: target > 0 && current >= target, current: shown, target: target, progressText: shown + ' / ' + target + ' ' + unit };
        };
        var flag = function (unlocked, progressText) {
            return { unlocked: unlocked, current: unlocked ? 1 : 0, target: 1, progressText: progressText };
        };
        var col = facts.collection;
        var fastest = facts.fastestHeroicSec;
        var progress = {
            first_blood: goal(facts.totalFormalClears, 1, '場'),
            six_boss_clear: goal(facts.bossesConquered, facts.bossTotal || DEFAULT_BOSS_TOTAL, '位'),
            sss_master: flag(facts.bestGrade === 'SSS', facts.bestGrade ? '最高評級 ' + facts.bestGrade : '尚無評級'),
            six_heroic: goal(facts.heroicBossesConquered, facts.bossTotal || DEFAULT_BOSS_TOTAL, '位'),
            speed_slayer: flag(fastest > 0 && fastest <= SPEED_SLAYER_SEC, fastest > 0 ? '最快 ' + fastest + ' 秒' : '尚無紀錄'),
            trio_rush: goal(facts.rushClears.trio || 0, 1, '次'),
            hexad_rush: goal(facts.rushClears.hexad || 0, 1, '次'),
            dragons_rush: goal(facts.rushClears.dragons || 0, 1, '次'),
            veteran_30: goal(facts.totalFormalClears, VETERAN_CLEARS, '場'),
            collector_half: goal(col.ownedCount, Math.ceil(col.totalCount / 2), '件'),
            collector_all: goal(col.ownedCount, col.totalCount, '件')
        };
        return CHRONICLE_MEDALS.map(function (def) {
            var p = progress[def.id];
            return {
                id: def.id,
                name: def.name,
                tier: def.tier,
                desc: def.desc,
                unlocked: p.unlocked,
                progressText: p.progressText,
                current: p.current,
                target: p.target
            };
        });
    }

    function resolveTitle(medalsUnlocked) {
        return CHRONICLE_TITLES.reduce(function (cur, t) {
            return medalsUnlocked >= t.minMedals ? t : cur;
        }, CHRONICLE_TITLES[0]);
    }

    /**
     * 產生名冊快照（純資料物件）。最快秒數為 0、最高評級為空字串代表尚無紀錄。
     */
    function buildChronicleSnapshot(opts) {
        opts = asObj(opts);
        var hall = asObj(opts.bossHallApi || (root && root.MOD_BOSS_HALL));
        var pl = isObj(opts.player) ? opts.player : null;
        var dbItems = isObj(opts.dbItems) ? opts.dbItems : null;
        var gradeRank = { SSS: 4, S: 3, A: 2, B: 1 }; // 與 rpg-boss-hall.js GRADE_ORDER 同序（該表未匯出）

        var state = readLedgerState(hall, opts.ledger);
        var catalog = collectOwnedCatalog(pl, opts.warehouseItems, dbItems);
        var bosses = buildBossRows(hall, state.bosses, pl, dbItems, catalog, gradeRank);
        var rushes = buildRushRows(hall, state.rush);
        var collection = buildCollection(bosses);

        var rushClears = {};
        rushes.forEach(function (r) { rushClears[r.id] = r.formalClears; });
        var totalRushFormalClears = sumBy(rushes, 'formalClears');
        // 連戰全通不會同時計入單王場次，兩邊相加不會重複
        var totalFormalClears = sumBy(bosses, 'formalClears') + totalRushFormalClears;
        var bossesConquered = countBy(bosses, 'conquered');
        var heroicBossesConquered = countBy(bosses, 'heroicConquered');
        var bestOverallGrade = pickBestGrade(bosses.map(function (b) { return b.bestGrade; }), gradeRank);
        var fastestHeroicSec = bosses.reduce(function (best, b) {
            return b.bestHeroicSec > 0 && (!best || b.bestHeroicSec < best) ? b.bestHeroicSec : best;
        }, 0);

        var medals = buildMedals({
            bossTotal: bosses.length,
            totalFormalClears: totalFormalClears,
            bossesConquered: bossesConquered,
            heroicBossesConquered: heroicBossesConquered,
            bestGrade: bestOverallGrade,
            fastestHeroicSec: fastestHeroicSec,
            rushClears: rushClears,
            collection: collection
        });
        var medalsUnlocked = countBy(medals, 'unlocked');
        var title = resolveTitle(medalsUnlocked);
        var hasLiveRole = !!(pl && pl.cls);

        var toiRec = null;
        try {
            if (opts.toiLedger && typeof opts.toiLedger.peekState === 'function') {
                toiRec = opts.toiLedger.peekState();
            } else {
                var toiApi = opts.toiApi || (root && root.MOD_RPG_TOI);
                if (toiApi && typeof toiApi.createToiLedger === 'function') {
                    var tScope = 'default';
                    if (opts.ledger && typeof opts.ledger.getScopeKey === 'function') {
                        tScope = opts.ledger.getScopeKey() || 'default';
                    } else if (opts.ledger && typeof opts.ledger.getStorageKey === 'function') {
                        var rawK = String(opts.ledger.getStorageKey() || '');
                        var mSc = rawK.match(/^mod_boss_hall_ledger_v\d+_(.+)$/);
                        if (mSc && mSc[1]) tScope = mSc[1];
                    }
                    var tLed = toiApi.createToiLedger({ scopeKey: tScope, storage: opts.storage });
                    toiRec = tLed.peekState();
                }
            }
        } catch (eToi) {}

        return {
            summary: {
                title: title.name,
                titleTier: title.tier,
                totalFormalClears: totalFormalClears,
                totalPracticeClears: sumBy(bosses, 'practiceClears') + sumBy(rushes, 'practiceClears'),
                totalHeroicClears: sumBy(bosses, 'heroicClears'),
                totalRushFormalClears: totalRushFormalClears,
                bossesConquered: bossesConquered,
                bossTotal: bosses.length,
                heroicBossesConquered: heroicBossesConquered,
                bestOverallGrade: bestOverallGrade,
                medalsUnlocked: medalsUnlocked,
                medalsTotal: medals.length,
                collectionOwned: collection.ownedCount,
                collectionTotal: collection.totalCount,
                collectionPct: collection.pct,
                hasLiveRole: hasLiveRole,
                roleName: hasLiveRole && typeof pl.name === 'string' ? pl.name : '',
                roleLv: hasLiveRole ? toCount(pl.lv) : 0,
                totalSigils: sumBy(bosses, 'sigilCount'),
                totalIntel: countBy(bosses, 'hasIntel')
            },
            bosses: bosses,
            rushes: rushes,
            collection: collection,
            medals: medals,
            toi: toiRec
        };
    }

    return {
        CHRONICLE_MEDALS: CHRONICLE_MEDALS,
        CHRONICLE_TITLES: CHRONICLE_TITLES,
        collectOwnedCatalog: collectOwnedCatalog,
        buildChronicleSnapshot: buildChronicleSnapshot
    };
});
