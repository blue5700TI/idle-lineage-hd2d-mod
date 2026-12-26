/**
 * rpg/rpg-scene.js — v0.4 + v0.5 Phaser 3 零建置 2:1 菱形斜角雙模式 HD RPG 場景
 *
 * 對應規格：MOD_PLAN.md §5 (RPG-01/02/03), §6 (HD-01/02/03), §9.2
 * - v0.4：整合 MOD_SAVE_BRIDGE（預設隔離測試副本；可明確開啟正式進度互通，寫回前自動建 IndexedDB 快照並推進離線游標）
 * - v0.5：整合雲端 AI HD 樣板套件（rpg/hd/）與「省電 / 經典 / HD」三段即時熱切換、L0 混合程式動畫、缺檔自動回退經典素材
 */
(function (root) {
    'use strict';

    var BUNDLES = root.MOD_RPG_BUNDLES || {
        bootPng: 'rpg/rpg-boot-bundle.png',
        bootJson: 'rpg/rpg-boot-bundle.json',
        extraPng: 'rpg/rpg-extra-bundle.png',
        extraJson: 'rpg/rpg-extra-bundle.json',
        zoneTi2fPng: 'rpg/rpg-zone-ti2f-bundle.png',
        zoneTi2fJson: 'rpg/rpg-zone-ti2f-bundle.json',
        companionsPng: 'rpg/rpg-companions-bundle.png',
        companionsJson: 'rpg/rpg-companions-bundle.json',
        zoneBossPng: 'rpg/rpg-zone-boss-bundle.png',
        zoneBossJson: 'rpg/rpg-zone-boss-bundle.json',
        arenaBackdrops: {
            blackelder: 'rpg/arenas/arena_blackelder.jpg',
            baphomet: 'rpg/arenas/arena_baphomet.jpg',
            dk: 'rpg/arenas/arena_dk.jpg',
            kurt: 'rpg/arenas/arena_kurt.jpg'
        },
        phaserUrl: 'vendor/phaser.min.js?v=3.87.0',
        dkSpec: { idle: 6, walk: 4, atk: 6, sk: 7, hurt: 2, death: 5, deathBundle: 'zoneBoss' }
    };
    var PHASER_URL = BUNDLES.phaserUrl || 'vendor/phaser.min.js?v=3.87.0';
    var phaserPromise = null;
    var warmupPromise = null;

    function ensurePhaserLoaded() {
        if (typeof root.Phaser !== 'undefined') return Promise.resolve(root.Phaser);
        if (phaserPromise) return phaserPromise;
        phaserPromise = new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = PHASER_URL;
            s.async = true;
            s.onload = function () {
                if (typeof root.Phaser !== 'undefined') resolve(root.Phaser);
                else reject(new Error('Phaser loaded but global Phaser is undefined'));
            };
            s.onerror = function () {
                phaserPromise = null;
                reject(new Error('Failed to load ' + PHASER_URL));
            };
            document.head.appendChild(s);
        });
        return phaserPromise;
    }

    function drainFetch(url) {
        if (!url || typeof fetch !== 'function') return Promise.resolve(null);
        return fetch(url, { credentials: 'same-origin' })
            .then(function (r) { return (r && r.ok) ? r.arrayBuffer() : null; })
            .catch(function () { return null; });
    }

    // 預熱 Phaser 主程式與預烘焙圖集（務必讀盡 ArrayBuffer 釋放 HTTP Cache 寫入鎖，並依序錯開頻寬）
    function warmupRpgAssets() {
        // 省電時不在放置畫面預載 RPG。實際進場仍由 start 路徑載入。
        if (root.L1_GAME_SETTINGS?.getQualityMode() === 'eco') return Promise.resolve(null);
        if (warmupPromise) return warmupPromise;
        var p = ensurePhaserLoaded();
        warmupPromise = p.then(function (lib) {
            return lib;
        });
        if (typeof fetch === 'function') {
            var bootPrefetch = [
                BUNDLES.bootJson,
                BUNDLES.bootPng,
                'rpg/hd/tiles/grass_hd.webp',
                'rpg/hd/tiles/cobble_hd.webp',
                'rpg/hd/tiles/water_hd.webp',
                'rpg/hd/tiles/oak_tree_hd.webp',
                'rpg/hd/tiles/ruin_pillar_hd.webp',
                'rpg/hd/tiles/stone_wall_hd.webp'
            ];
            Promise.all(bootPrefetch.map(drainFetch)).then(function () {
                if (activeSession || root.L1_GAME_SETTINGS?.getQualityMode() === 'eco') return null;
                var compPrefetch = [];
                if (BUNDLES.companionsJson) compPrefetch.push(BUNDLES.companionsJson);
                if (BUNDLES.companionsPng) compPrefetch.push(BUNDLES.companionsPng);
                return Promise.all(compPrefetch.map(drainFetch));
            }).then(function () {
                if (activeSession) return;
                setTimeout(function () {
                    if (activeSession || root.L1_GAME_SETTINGS?.getQualityMode() === 'eco') return;
                    var extraPrefetch = [
                        BUNDLES.extraJson,
                        BUNDLES.extraPng,
                        'rpg/hd/tiles/dungeon_floor_hd.webp',
                        'rpg/hd/tiles/dungeon_pillar_hd.webp'
                    ];
                    if (BUNDLES.arenaBackdrops) {
                        Object.keys(BUNDLES.arenaBackdrops).forEach(function (bk) {
                            if (BUNDLES.arenaBackdrops[bk]) extraPrefetch.push(BUNDLES.arenaBackdrops[bk]);
                        });
                    }
                    Promise.all(extraPrefetch.map(drainFetch));
                }, 1200);
            });
        }
        return warmupPromise;
    }

    function getKeepUrls() {
        var urls = [
            PHASER_URL,
            BUNDLES.bootPng,
            BUNDLES.bootJson,
            BUNDLES.extraPng,
            BUNDLES.extraJson
        ];
        if (BUNDLES.zoneTi2fPng) urls.push(BUNDLES.zoneTi2fPng);
        if (BUNDLES.zoneTi2fJson) urls.push(BUNDLES.zoneTi2fJson);
        if (BUNDLES.companionsPng) urls.push(BUNDLES.companionsPng);
        if (BUNDLES.companionsJson) urls.push(BUNDLES.companionsJson);
        if (BUNDLES.zoneBossPng) urls.push(BUNDLES.zoneBossPng);
        if (BUNDLES.zoneBossJson) urls.push(BUNDLES.zoneBossJson);
        if (BUNDLES.arenaBackdrops) {
            Object.keys(BUNDLES.arenaBackdrops).forEach(function (bk) {
                if (BUNDLES.arenaBackdrops[bk]) urls.push(BUNDLES.arenaBackdrops[bk]);
            });
        }
        var hdAssets = [
            'rpg/ui/l1_dragon_bar_frame.png?v=l1pak1998b',
            'rpg/ui/l1_dragon_bar_hd.png?v=l1hd1',
            'rpg/ui/l1_hp_bar.png?v=l1pak1998',
            'rpg/ui/l1_mp_bar.png?v=l1pak1998',
            'rpg/ui/l1_exp_bar.png?v=l1pak1998',
            'rpg/ui/l1_dock_left.png?v=l1pak1998',
            'rpg/ui/l1_dock_right_grid.png?v=l1pak1998',
            'rpg/ui/l1_slate_tile.png?v=l1pak1998',
            'rpg/ui/l1_chat_slate_tile.png?v=l1pak1998',
            'rpg/ui/l1_window_frame_9slice.png?v=l1pak1998',
            'rpg/ui/l1_window_frame_thin_9slice.png?v=l1pak1998',
            'rpg/ui/l1_close_ear.png?v=l1pak1998',
            'rpg/ui/l1_scroll_spear.png?v=l1pak1998',
            'rpg/ui/l1_scroll_spear_gold.png?v=l1pak1998',
            'rpg/ui/l1_stat_medallions.png?v=l1pak1998',
            'rpg/ui/l1_menu_icons.png?v=l1pak1998',
            'rpg/ui/l1_buff_icons.png?v=l1pak1998',
            'rpg/ui/l1_ime_zh.png?v=l1pak1998',
            'rpg/ui/l1_day_night.png?v=l1pak1998',
            'rpg/ui/l1_lawful_badge.png?v=l1pak1998',
            'rpg/ui/l1_parchment_bg.png?v=l1pak1998',
            'rpg/ui/l1_btn_restart.png?v=l1pak1998',
            'rpg/ui/l1_btn_quit.png?v=l1pak1998',
            'rpg/ui/l1_btn_cancel.png?v=l1pak1998',
            'rpg/ui/l1_chat_up.png?v=l1pak1998',
            'rpg/ui/l1_zone_safety.png?v=l1pak1998',
            'rpg/ui/l1_zone_combat.png?v=l1pak1998',
            'rpg/hd/tiles/grass_hd.webp',
            'rpg/hd/tiles/cobble_hd.webp',
            'rpg/hd/tiles/water_hd.webp',
            'rpg/hd/tiles/oak_tree_hd.webp',
            'rpg/hd/tiles/ruin_pillar_hd.webp',
            'rpg/hd/tiles/stone_wall_hd.webp',
            'rpg/hd/tiles/dungeon_floor_hd.webp',
            'rpg/hd/tiles/dungeon_pillar_hd.webp',
            'rpg/ui/l1_icon_autocombat.png?v=l1pak1998',
            'rpg/ui/l1_btn_9slice.png?v=l1pak1998',
            'rpg/ui/l1_btn_active_9slice.png?v=l1pak1998',
            'rpg/ui/l1_bag_cell.png?v=l1pak1998',
            'rpg/ui/l1_bag_shell.png?v=l1pak1998',
            'rpg/ui/l1_dock_right_grid_hd.png?v=l1hd2',
            'rpg/ui/l1_stat_medallions_hd.png?v=l1hd2',
            'rpg/ui/l1_menu_icons_hd.png?v=l1hd2',
            'rpg/ui/l1_buff_icons_hd.png?v=l1hd2',
            'rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2',
            'rpg/ui/l1_window_frame_thin_9slice_hd.png?v=l1hd2',
            'rpg/ui/l1_close_ear_hd.png?v=l1hd2',
            'rpg/ui/l1_scroll_spear_hd.png?v=l1hd2',
            'rpg/ui/l1_scroll_spear_gold_hd.png?v=l1hd2',
            'rpg/ui/l1_day_night_hd.png?v=l1hd2',
            'rpg/ui/l1_parchment_bg_hd.png?v=l1hd2',
            'rpg/ui/l1_bag_cell_hd.png?v=l1hd2',
            'rpg/ui/l1_bag_shell_hd.png?v=l1hd2',
            'rpg/ui/l1_login_plaque_primary_hd.png?v=l1hd3',
            'rpg/ui/l1_login_plaque_secondary_hd.png?v=l1hd3',
            'rpg/ui/l1_btn_9slice_hd.png?v=l1hd3',
            'rpg/ui/l1_btn_active_9slice_hd.png?v=l1hd3',
            'rpg/ui/l1_slate_tile_hd.png?v=l1hd3',
            'rpg/ui/l1_chat_slate_tile_hd.png?v=l1hd3',
            'rpg/ui/l1_hp_bar_hd.png?v=l1hd3',
            'rpg/ui/l1_mp_bar_hd.png?v=l1hd3',
            'rpg/ui/l1_exp_bar_hd.png?v=l1hd3',
            'rpg/ui/l1_zone_safety_hd.png?v=l1hd3',
            'rpg/ui/l1_zone_combat_hd.png?v=l1hd3',
            'rpg/ui/l1_lawful_badge_hd.png?v=l1hd3',
            'rpg/ui/l1_ime_zh_hd.png?v=l1hd3',
            'rpg/ui/l1_btn_restart_hd.png?v=l1hd3',
            'rpg/ui/l1_btn_quit_hd.png?v=l1hd3',
            'rpg/ui/l1_btn_cancel_hd.png?v=l1hd3',
            'rpg/ui/l1_boss_blackelder_hd.jpg?v=l1boss8',
            'rpg/ui/l1_boss_baphomet_hd.jpg?v=l1boss8',
            'rpg/ui/l1_boss_dk_hd.jpg?v=l1boss8',
            'rpg/ui/l1_boss_elder_hd.jpg?v=l1boss8',
            'rpg/ui/l1_boss_kurt_hd.jpg?v=l1boss8',
            'rpg/ui/fonts/Cubic_11.woff2?v=cubic11v1500'
        ];
        var seen = new Set();
        var merged = [];
        var addUrl = function (u) {
            if (!u || seen.has(u)) return;
            seen.add(u);
            merged.push(u);
        };
        for (var ui = 0; ui < urls.length; ui++) addUrl(urls[ui]);
        for (var hi = 0; hi < hdAssets.length; hi++) addUrl(hdAssets[hi]);
        // 一併納入全 23 張城鎮與全 16 張野外大底圖，防止 SW reconcileCode() 開頁 1.5s 後誤刪
        try {
            var townSrc = (typeof window !== 'undefined' && window.L1_TOWN_SCENES && window.L1_TOWN_SCENES.TOWN_HD_BACKDROPS) || null;
            if (townSrc) {
                Object.keys(townSrc).forEach(function (k) { addUrl(townSrc[k]); });
            }
            var fieldScenes = (typeof window !== 'undefined' && window.L1_FIELD_SCENES) || null;
            var fieldSrc = fieldScenes && (fieldScenes.FIELD_THEME_ASSETS || fieldScenes.FIELD_HD_BACKDROPS || null);
            if (fieldSrc) {
                Object.keys(fieldSrc).forEach(function (k) { addUrl(fieldSrc[k]); });
            }
        } catch (eSc) {}
        return merged;
    }

    var activeSession = null;

    function isTypingElement(el) {
        if (!el) return false;
        var tag = el.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable;
    }

    function createIsoTilePolygon(cx, cy, W, H) {
        return [
            { x: cx, y: cy - H / 2 },
            { x: cx + W / 2, y: cy },
            { x: cx, y: cy + H / 2 },
            { x: cx - W / 2, y: cy }
        ];
    }

    function drawDiamond(gfx, cx, cy, W, H, fillColor, fillAlpha, lineColor, lineAlpha) {
        var pts = createIsoTilePolygon(cx, cy, W, H);
        if (fillColor !== null && fillColor !== undefined) {
            gfx.fillStyle(fillColor, fillAlpha !== undefined ? fillAlpha : 1);
            gfx.beginPath();
            gfx.moveTo(pts[0].x, pts[0].y);
            gfx.lineTo(pts[1].x, pts[1].y);
            gfx.lineTo(pts[2].x, pts[2].y);
            gfx.lineTo(pts[3].x, pts[3].y);
            gfx.closePath();
            gfx.fillPath();
        }
        if (lineColor !== null && lineColor !== undefined) {
            gfx.lineStyle(1, lineColor, lineAlpha !== undefined ? lineAlpha : 0.4);
            gfx.beginPath();
            gfx.moveTo(pts[0].x, pts[0].y);
            gfx.lineTo(pts[1].x, pts[1].y);
            gfx.lineTo(pts[2].x, pts[2].y);
            gfx.lineTo(pts[3].x, pts[3].y);
            gfx.closePath();
            gfx.strokePath();
        }
    }

    function readSandboxPlayerPreset(powerTierId) {
        try {
            if (typeof player !== 'undefined' && player && player.cls) {
                var d = player.d || {};
                var eqWpn = (player.eq && player.eq.wpn) ? player.eq.wpn : null;
                var wpnDef = (eqWpn && typeof DB !== 'undefined' && DB.items) ? DB.items[eqWpn.id] : null;
                var isRanged = !!(wpnDef && (wpnDef.ranged || wpnDef.isBow));
                var arrowDef = (isRanged && player.eq && player.eq.arrow && typeof DB !== 'undefined' && DB.items) ? DB.items[player.eq.arrow.id] : null;
                var wpnKey = 'sword1';
                try {
                    if (typeof _classAnimWpnKey === 'function' && typeof CLASS_ANIM_SETS !== 'undefined' && CLASS_ANIM_SETS[player.avatar]) {
                        wpnKey = _classAnimWpnKey(player, CLASS_ANIM_SETS[player.avatar]) || 'sword1';
                    }
                } catch (e2) {}
                var morphName = null;
                try {
                    if (typeof _actorMorphName === 'function') morphName = _actorMorphName(player) || null;
                } catch (e3) {}

                var wpnEnMult = 1;
                try { if (typeof wpnEnFinalMult === 'function') wpnEnMult = Math.max(1, Number(wpnEnFinalMult(eqWpn)) || 1); } catch (eWpnM) {}
                var finalMult = 1;
                try { if (typeof rlFuryMult === 'function') finalMult = Math.max(0.5, Number(rlFuryMult()) || 1); } catch (eFl) {}

                var wpnEle = '';
                try {
                    var aff = (eqWpn && eqWpn.attr && typeof getAttrAffix === 'function') ? getAttrAffix(eqWpn.attr) : null;
                    wpnEle = aff ? (aff.ele || '') : (wpnDef && wpnDef.ele ? wpnDef.ele : '');
                } catch (eEle) {}

                var offhandRatio = 0;
                try {
                    if (player.eq && player.eq.offwpn && d.aspd > 0 && d.aspdOff > 0) {
                        offhandRatio = Math.max(0.1, Math.min(1.0, d.aspd / d.aspdOff));
                    }
                } catch (eOff) {}

                var dmgReduceMult = 1;
                try {
                    var pb = player.buffs || {};
                    // v4.1 V2：sk_holy_barrier（聖結界）改由 2D 殿堂限時主動護盾 [E] 觸發，不再進場寫死整場常駐減傷
                    if (pb.sk_set_dragonscion > 0) dmgReduceMult *= 0.85;
                    if (player._setFury5 && typeof furyRageRatio === 'function') dmgReduceMult *= Math.max(0.85, 1 - furyRageRatio());
                    if (player._antHelperDr > 0) dmgReduceMult *= Math.max(0.8, 1 - player._antHelperDr / 100);
                } catch (eDr) {}

                // 真實背包藥水與放置版自動喝水門檻
                var setPotSel = typeof document !== 'undefined' ? document.getElementById('set-pot') : null;
                var setPotThrEl = typeof document !== 'undefined' ? document.getElementById('set-hp-pot') : null;
                var invList = Array.isArray(player.inv) ? player.inv : [];
                var countInv = function (pid) {
                    var sum = 0;
                    for (var ii = 0; ii < invList.length; ii++) {
                        if (invList[ii] && invList[ii].id === pid) sum += Math.max(0, Math.floor(Number(invList[ii].cnt != null ? invList[ii].cnt : invList[ii].qty) || 1));
                    }
                    return sum;
                };
                var potId = (setPotSel && setPotSel.value) ? setPotSel.value : '';
                if (!potId || countInv(potId) <= 0) {
                    var potOrder = ['potion_ult', 'potion_strong', 'potion_heal'];
                    for (var pi = 0; pi < potOrder.length; pi++) {
                        if (countInv(potOrder[pi]) > 0) { potId = potOrder[pi]; break; }
                    }
                    if (!potId) potId = (setPotSel && setPotSel.value) ? setPotSel.value : 'potion_heal';
                }
                var potCount = countInv(potId);
                var totalPotCount = countInv('potion_ult') + countInv('potion_strong') + countInv('potion_heal');
                var potDef = (typeof DB !== 'undefined' && DB.items) ? DB.items[potId] : null;
                var potBase = potDef ? (potDef.val || ((potDef.valMin + potDef.valMax) / 2) || 25) : 25;
                var potHealBonusPct = 0;
                try {
                    if (typeof getConPotionPct === 'function') potHealBonusPct += getConPotionPct(d.con || 10);
                    if (typeof dollFieldVal === 'function') potHealBonusPct += dollFieldVal('potionBonus');
                    if (typeof playerEquipPotionBonusPct === 'function') potHealBonusPct += playerEquipPotionBonusPct();
                    potHealBonusPct += (player._miscPotionBonus || 0);
                } catch (ePb) {}
                var potHealAmt = Math.max(25, Math.floor(potBase * (1 + potHealBonusPct / 100)));
                try {
                    if (typeof hasMastery === 'function') {
                        if (hasMastery('k_survive')) potHealAmt = Math.floor(potHealAmt * 1.25);
                        if (hasMastery('k_dragonblood')) potHealAmt = Math.floor(potHealAmt * 1.15);
                    }
                } catch (ePm) {}
                var rawThr = setPotThrEl ? parseInt(setPotThrEl.value, 10) : NaN;
                var autoPotPct = (Number.isFinite(rawThr) && rawThr > 0) ? Math.min(95, rawThr) : 70;

                var pbLive = player.buffs || {};
                var liveBuffFlags = {
                    braveChance: (pbLive.sk_royal_bravewill > 0) ? 0.15 : 0,
                    braveMult: 1.5,
                    doubleChance: (pbLive.sk_dark_double > 0) ? 0.25 : 0,
                    flameSoulMax: !!(pbLive.sk_elf_flamesoul > 0),
                    preciseShot: !!(pbLive.sk_elf_preciseshot > 0),
                    outlawFloor: !!(pbLive.sk_warrior_outlaw > 0)
                };

                var dmgS = (wpnDef && wpnDef.dmgS ? wpnDef.dmgS : 10) + (arrowDef && arrowDef.dmgS ? arrowDef.dmgS : 0);
                var dmgL = (wpnDef && wpnDef.dmgL ? wpnDef.dmgL : 9) + (arrowDef && arrowDef.dmgL ? arrowDef.dmgL : 0);
                var atkItv = (d.aspd && d.aspd > 0) ? Math.max(0.18, Math.min(1.5, d.aspd)) : 0.65;
                var learnedSkills = [];
                try {
                    if (Array.isArray(player.skills)) {
                        for (var ski = 0; ski < player.skills.length; ski++) {
                            if (player.skills[ski]) learnedSkills.push(player.skills[ski]);
                        }
                    } else if (player.skills && typeof player.skills === 'object') {
                        Object.keys(player.skills).forEach(function (skk) { if (player.skills[skk]) learnedSkills.push(skk); });
                    }
                    ['sk_holy_barrier', 'sk_counter_barrier', 'sk_abs_barrier'].forEach(function (bsk) {
                        if (pbLive[bsk] > 0 && learnedSkills.indexOf(bsk) === -1) learnedSkills.push(bsk);
                    });
                } catch (eSk) {}
                var teleScrollCount = countInv('scroll_teleport');

                return {
                    hasLivePlayer: true,
                    name: player.name || '冒險者',
                    avatar: player.avatar || '王子',
                    cls: player.cls || 'royal',
                    mastery: player.mastery || '',
                    wpnKey: wpnKey,
                    morph: morphName,
                    lv: Math.max(1, Math.floor(Number(player.lv) || 10)),
                    exp: Math.max(0, Math.floor(Number(player.exp) || 0)),
                    gold: Math.max(0, Math.floor(Number(player.gold != null ? player.gold : 1000) || 0)),
                    mhp: Math.max(180, Math.floor(Number(player.mhp) || 260)),
                    mmp: Math.max(80, Math.floor(Number(player.mmp) || 95)),
                    ac: d.ac != null ? Math.floor(d.ac) : 4,
                    dr: Math.floor(d.dr || 2),
                    mr: Math.floor(d.mr || 10),
                    er: Math.floor(d.er || 0),
                    resFire: Math.floor(d.resFire || 0),
                    resWater: Math.floor(d.resWater || 0),
                    resEarth: Math.floor(d.resEarth || 0),
                    resWind: Math.floor(d.resWind || 0),
                    resNone: Math.floor(d.resNone || 0),
                    hpRegen: Math.max(3, Math.floor(d.hpR || 3)),
                    mpRegen: Math.max(2, Math.floor(d.mpR || 2)),
                    isRanged: isRanged,
                    meleeDmg: d.meleeDmg != null ? Math.floor(d.meleeDmg) : 8,
                    meleeHit: d.meleeHit != null ? Math.floor(d.meleeHit) : 10,
                    meleeCrit: d.meleeCrit != null ? d.meleeCrit : 8,
                    meleeCritDmg: d.meleeCritDmg != null ? d.meleeCritDmg : 50,
                    rangedDmg: d.rangedDmg != null ? Math.floor(d.rangedDmg) : null,
                    rangedHit: d.rangedHit != null ? Math.floor(d.rangedHit) : null,
                    rangedCrit: d.rangedCrit != null ? d.rangedCrit : null,
                    rangedCritDmg: d.rangedCritDmg != null ? d.rangedCritDmg : null,
                    extraHit: Math.floor(d.extraHit || 0),
                    extraDmg: Math.floor(d.extraDmg || 2),
                    int: Math.floor(d.int || 14),
                    itemSp: Math.floor(d.itemSp != null ? d.itemSp : (d.extraMp || 0)),
                    magicDmg: Math.floor(d.magicDmg || 0),
                    magicCrit: d.magicCrit || 0,
                    magicCritDmg: d.magicCritDmg || 50,
                    wpnDmgS: dmgS,
                    wpnDmgL: dmgL,
                    wpnEnMult: wpnEnMult,
                    finalDmgMult: finalMult,
                    wpnEle: wpnEle,
                    unBonus: !!((wpnDef && wpnDef.unBonus) || (arrowDef && arrowDef.unBonus)),
                    isDualBlade: !!(wpnDef && typeof getWeaponTags === 'function' && getWeaponTags(eqWpn.id).includes('雙刀')),
                    isClaw: !!(wpnDef && typeof getWeaponTags === 'function' && getWeaponTags(eqWpn.id).includes('鋼爪')),
                    isCrush: !!(wpnDef && wpnDef.eff === 'crush'),
                    equipExtraAtk: Math.floor(d.equipExtraAtk || 0),
                    offhandRatio: offhandRatio,
                    dmgReduceMult: dmgReduceMult,
                    liveBuffFlags: liveBuffFlags,
                    learnedSkills: learnedSkills,
                    teleportScrolls: teleScrollCount,
                    potions: potCount > 0 ? potCount : totalPotCount,
                    potId: potId,
                    potName: potDef ? potDef.n : '紅色藥水',
                    potHealAmount: potHealAmt,
                    potCdSec: 1.0,
                    autoPotPct: autoPotPct,
                    attackRange: isRanged ? 5.5 : 1.65,
                    attackIntervalSec: atkItv
                };
            }
        } catch (e) {}
        if (root.MOD_BOSS_HALL && typeof root.MOD_BOSS_HALL.buildSandboxHeroPreset === 'function') {
            return root.MOD_BOSS_HALL.buildSandboxHeroPreset(powerTierId || 'lv55');
        }
        return {
            powerTier: 'lv55', name: '亞丁王族', avatar: '王子', cls: 'royal', mastery: '', wpnKey: 'sword1', morph: null,
            lv: 55, mhp: 1280, mmp: 380, ac: -54, dr: 14, mr: 55, meleeDmg: 46, meleeHit: 62, extraDmg: 10, meleeCrit: 16,
            int: 22, wpnDmgS: 20, wpnDmgL: 20, potions: 99, attackIntervalSec: 0.48
        };
    }

    // 沙盒離線試玩快速編隊預設（無存檔隊伍時預設為 royal_duo，依角色等級等比強化）
    var COMPANION_PRESET_ORDER = ['royal_duo', 'royal_squad', 'summon_pack', 'solo'];
    var COMPANION_PRESET_LABELS = {
        live_party: '正式存檔隊伍',
        royal_duo: '隊伍：血盟騎士+杜賓狗',
        royal_squad: '隊伍：血盟滿編小隊(4)',
        summon_pack: '隊伍：魔熊召喚隊(3)',
        solo: '隊伍：單人獨行'
    };
    var TACTIC_MODE_LABELS = {
        assist: '圍攻',
        guard: '護衛',
        hold: '待命'
    };

    function buildPresetCompanions(presetId, baseLv) {
        var lv = Math.max(10, Number(baseLv) || 55);
        var scale = Math.max(1, lv / 12);
        var tankHp = Math.round(180 + lv * 18);
        var dpsHp = Math.round(140 + lv * 14);
        var petHp = Math.round(130 + lv * 13);
        var acFront = Math.round(8 - lv * 0.9);
        var acBack = Math.round(10 - lv * 0.72);
        var drFront = Math.max(2, Math.round(lv * 0.2));
        var drBack = Math.max(1, Math.round(lv * 0.12));
        var mrBase = Math.round(10 + lv * 0.75);
        var hitBase = Math.round(8 + lv * 0.95);
        var dmgFront = Math.round(6 + lv * 0.55);
        var dmgBack = Math.round(5 + lv * 0.48);
        var wpnDice = Math.min(24, Math.max(9, Math.round(7 + scale * 2.4)));
        if (presetId === 'royal_duo') {
            return [
                { uid: 'preset_knight_1', kind: 'merc', name: '血盟騎士', cls: '騎士', form: '男騎士', formType: 'class', wpnKey: 'sword1', attackKind: 'melee', lv: lv, hp: tankHp, mhp: tankHp, ac: acFront, dr: drFront, mr: mrBase, meleeHit: hitBase, meleeDmg: dmgFront, wpnDmgS: wpnDice, wpnDmgL: wpnDice, aggroWeight: 4 },
                { uid: 'preset_dog_1', kind: 'pet', name: '杜賓狗', cls: '', form: '杜賓狗', formType: 'anim', attackKind: 'melee', lv: Math.max(8, lv - 1), hp: petHp, mhp: petHp, ac: acBack, dr: drBack, mr: mrBase, meleeHit: hitBase - 2, meleeDmg: dmgBack, wpnDmgS: wpnDice - 2, wpnDmgL: wpnDice - 2, atkSpd: 0.72, speed: 4.8, aggroWeight: 4 }
            ];
        }
        if (presetId === 'royal_squad') {
            return [
                { uid: 'preset_knight_1', kind: 'merc', name: '血盟騎士', cls: '騎士', form: '男騎士', formType: 'class', wpnKey: 'sword1', attackKind: 'melee', lv: lv, hp: tankHp, mhp: tankHp, ac: acFront, dr: drFront, mr: mrBase, meleeHit: hitBase, meleeDmg: dmgFront, wpnDmgS: wpnDice, wpnDmgL: wpnDice, aggroWeight: 4 },
                { uid: 'preset_elf_1', kind: 'merc', name: '血盟妖精', cls: '妖精', form: '女妖精', formType: 'class', wpnKey: 'bow', attackKind: 'ranged', lv: lv, hp: dpsHp, mhp: dpsHp, ac: acBack, dr: drBack, mr: mrBase, meleeHit: hitBase + 4, meleeDmg: dmgBack, wpnDmgS: wpnDice - 1, wpnDmgL: wpnDice - 1, atkRange: 5.5, atkSpd: 0.78, aggroWeight: 2 },
                { uid: 'preset_mage_1', kind: 'merc', name: '血盟法師', cls: '法師', form: '女法師', formType: 'class', wpnKey: 'wand', attackKind: 'mage', lv: lv, hp: dpsHp, mhp: dpsHp, ac: acBack, dr: drBack, mr: mrBase + 12, meleeHit: hitBase, meleeDmg: Math.max(8, Math.round(dmgBack * 0.85)), wpnDmgS: wpnDice - 3, wpnDmgL: wpnDice - 3, atkRange: 4.8, atkSpd: 1.05, canHeal: true, aggroWeight: 2 },
                { uid: 'preset_dog_1', kind: 'pet', name: '杜賓狗', cls: '', form: '杜賓狗', formType: 'anim', attackKind: 'melee', lv: Math.max(8, lv - 1), hp: petHp, mhp: petHp, ac: acBack, dr: drBack, mr: mrBase, meleeHit: hitBase - 2, meleeDmg: dmgBack, wpnDmgS: wpnDice - 2, wpnDmgL: wpnDice - 2, atkSpd: 0.72, speed: 4.8, aggroWeight: 4 }
            ];
        }
        if (presetId === 'summon_pack') {
            return [
                { uid: 'preset_magicbear_1', kind: 'summon', name: '魔熊', cls: '', form: '魔熊', formType: 'anim', attackKind: 'melee', lv: lv + 2, hp: Math.round(tankHp * 1.15), mhp: Math.round(tankHp * 1.15), ac: acFront - 4, dr: drFront + 2, mr: mrBase, meleeHit: hitBase + 3, meleeDmg: Math.round(dmgFront * 1.08), wpnDmgS: wpnDice + 1, wpnDmgL: wpnDice + 1, atkSpd: 0.86, speed: 4.2, aggroWeight: 4 },
                { uid: 'preset_bugbear_1', kind: 'summon', name: '食人妖精', cls: '', form: '食人妖精', formType: 'anim', attackKind: 'melee', lv: lv + 1, hp: tankHp, mhp: tankHp, ac: acFront, dr: drFront, mr: mrBase, meleeHit: hitBase + 1, meleeDmg: dmgFront, wpnDmgS: wpnDice, wpnDmgL: wpnDice, atkSpd: 0.82, speed: 4.3, aggroWeight: 4 },
                { uid: 'preset_wolf_1', kind: 'pet', name: '狼', cls: '', form: '狼', formType: 'anim', attackKind: 'melee', lv: lv, hp: petHp, mhp: petHp, ac: acBack, dr: drBack, mr: mrBase, meleeHit: hitBase, meleeDmg: dmgBack, wpnDmgS: wpnDice - 2, wpnDmgL: wpnDice - 2, atkSpd: 0.72, speed: 4.9, aggroWeight: 4 }
            ];
        }
        return [];
    }

    /**
     * 唯讀讀取原版存檔中的傭兵（依原版 allyActiveCap()：非王族 <=3、王族最高 <=7）、出戰寵物（<=2）與召喚獸（<=3），總上限 12 名
     */
    function readCompanionsFromPlayer() {
        var list = [];
        try {
            var royalMult = 1;
            try { if (typeof royalAllyMult === 'function') royalMult = Math.max(1, Number(royalAllyMult()) || 1); } catch (eRm) {}

            if (typeof player !== 'undefined' && player && Array.isArray(player.allies)) {
                var mercCap = 3;
                try {
                    if (typeof allyActiveCap === 'function') mercCap = Math.max(3, Math.min(7, Number(allyActiveCap()) || 3));
                    else if (player.cls === 'royal' || player.cls === '王族') mercCap = 7;
                } catch (eCap) {}
                var mercCount = 0;
                for (var ai = 0; ai < player.allies.length && mercCount < mercCap; ai++) {
                    var a = player.allies[ai];
                    if (!a) continue;
                    var aCls = String(a.cls || '');
                    var isMage = aCls === '法師' || aCls === 'mage' || aCls === '幻術師' || aCls === 'illusion';
                    var isElf = aCls === '妖精' || aCls === 'elf';
                    var av = a.avatar || (isMage ? '女法師' : (isElf ? '女妖精' : '男騎士'));
                    var wpnKey = isMage ? 'wand' : (isElf ? 'bow' : 'sword1');
                    try {
                        if (typeof _classAnimWpnKey === 'function' && typeof CLASS_ANIM_SETS !== 'undefined' && CLASS_ANIM_SETS[av]) {
                            wpnKey = _classAnimWpnKey(a, CLASS_ANIM_SETS[av]) || wpnKey;
                        }
                    } catch (eWpn) {}
                    if (isMage && wpnKey !== 'wand') wpnKey = 'wand';
                    var ad = a.d || {};
                    var aWpnInst = (a.eq && a.eq.wpn) ? a.eq.wpn : null;
                    var aWpnDef = (aWpnInst && typeof DB !== 'undefined' && DB.items) ? DB.items[aWpnInst.id] : null;
                    var aArrowDef = ((isElf || wpnKey === 'bow') && a.eq && a.eq.arrow && typeof DB !== 'undefined' && DB.items) ? DB.items[a.eq.arrow.id] : null;
                    var aWpnEn = 1;
                    try { if (typeof wpnEnFinalMult === 'function') aWpnEn = Math.max(1, Number(wpnEnFinalMult(aWpnInst)) || 1); } catch (eAe) {}
                    var aRlMult = royalMult;
                    try { if (typeof allyRlFuryMult === 'function') aRlMult *= Math.max(1, Number(allyRlFuryMult(a)) || 1); } catch (eAr) {}
                    var aDrMult = 1;
                    try { if (typeof allyBuffDmgReduceMult === 'function') aDrMult = Math.max(0.25, Number(allyBuffDmgReduceMult(a)) || 1); } catch (eAd) {}
                    var aSpd = (ad.aspd && ad.aspd > 0) ? Math.max(0.22, Math.min(1.5, ad.aspd)) : (isMage ? 1.05 : (isElf ? 0.72 : 0.78));
                    var aInt = Math.floor(ad.int || 16);
                    var aMagicDmg = Math.floor(ad.magicDmg || 0);
                    var healPow = isMage ? Math.max(30, Math.floor((24 + (aInt + aMagicDmg) * 2.2) * royalMult)) : 0;

                    var aStableId = (root.MOD_SQUAD_CMD && typeof root.MOD_SQUAD_CMD.resolveMemberStableId === 'function')
                        ? root.MOD_SQUAD_CMD.resolveMemberStableId(a, 'merc')
                        : ('ally_' + (a._slot != null ? a._slot : ai));
                    list.push({
                        uid: 'ally_' + (a._slot != null ? a._slot : ai),
                        stableId: aStableId,
                        sourceHealHpPct: (a._healHpPct != null && Number.isFinite(Number(a._healHpPct))) ? Number(a._healHpPct) : null,
                        kind: 'merc',
                        name: a._allyName || av || ('傭兵' + (mercCount + 1)),
                        cls: aCls,
                        form: av,
                        formType: 'class',
                        wpnKey: wpnKey,
                        attackKind: isMage ? 'mage' : ((isElf || wpnKey === 'bow') ? 'ranged' : 'melee'),
                        lv: Math.max(1, Math.floor(Number(a.lv) || 10)),
                        hp: Math.max(1, Math.floor(Number(a.curHp != null ? a.curHp : (a.mhp || 180)) || 180)),
                        mhp: Math.max(80, Math.floor(Number(a.mhp) || 180)),
                        ac: ad.ac != null ? Math.floor(ad.ac) : (isMage ? 6 : 3),
                        dr: ad.dr != null ? Math.floor(ad.dr) : 2,
                        mr: ad.mr != null ? Math.floor(ad.mr) : 10,
                        er: ad.er != null ? Math.floor(ad.er) : 0,
                        meleeHit: ad.meleeHit != null ? Math.floor(ad.meleeHit) : 12,
                        meleeDmg: ad.meleeDmg != null ? Math.floor(ad.meleeDmg) : 9,
                        rangedHit: ad.rangedHit != null ? Math.floor(ad.rangedHit) : null,
                        rangedDmg: ad.rangedDmg != null ? Math.floor(ad.rangedDmg) : null,
                        rangedCrit: ad.rangedCrit != null ? ad.rangedCrit : null,
                        rangedCritDmg: ad.rangedCritDmg != null ? ad.rangedCritDmg : null,
                        extraHit: Math.floor(ad.extraHit || 0),
                        extraDmg: Math.floor(ad.extraDmg || 1),
                        meleeCrit: ad.meleeCrit != null ? ad.meleeCrit : 8,
                        meleeCritDmg: ad.meleeCritDmg != null ? ad.meleeCritDmg : 50,
                        wpnDmgS: (aWpnDef && aWpnDef.dmgS ? aWpnDef.dmgS : (isMage ? 8 : 10)) + (aArrowDef && aArrowDef.dmgS ? aArrowDef.dmgS : 0),
                        wpnDmgL: (aWpnDef && aWpnDef.dmgL ? aWpnDef.dmgL : (isMage ? 8 : 9)) + (aArrowDef && aArrowDef.dmgL ? aArrowDef.dmgL : 0),
                        wpnEnMult: aWpnEn,
                        finalDmgMult: aRlMult,
                        unBonus: !!((aWpnDef && aWpnDef.unBonus) || (aArrowDef && aArrowDef.unBonus)),
                        dmgReduceMult: aDrMult,
                        int: aInt,
                        itemSp: Math.floor(ad.itemSp != null ? ad.itemSp : (ad.extraMp || 0)),
                        magicDmg: aMagicDmg,
                        magicCrit: ad.magicCrit || 8,
                        magicCritDmg: ad.magicCritDmg || 50,
                        healPower: healPow,
                        multiShotChance: isElf ? 0.25 : 0,
                        atkSpd: aSpd,
                        atkRange: isMage ? 4.8 : ((isElf || wpnKey === 'bow') ? 5.5 : 1.65),
                        canHeal: (aCls === '法師' || aCls === 'mage'),
                        aggroWeight: (isMage || isElf || wpnKey === 'bow') ? 2 : 4,
                        downed: !!a._downed
                    });
                    mercCount++;
                }
            }
            if (typeof petsOutList === 'function') {
                var pOut = petsOutList() || [];
                var pGear = { dmg: 0, hit: 0 };
                try { if (typeof petGearBonus === 'function') pGear = petGearBonus(player) || pGear; } catch (ePg) {}
                var pTaken = 1;
                try { if (typeof petMasteryTakenMult === 'function') pTaken = Number(petMasteryTakenMult()) || 1; } catch (ePt) {}
                for (var pi = 0; pi < pOut.length && pi < 2 && list.length < 12; pi++) {
                    var pt = pOut[pi];
                    if (!pt) continue;
                    var pForm = pt.form || '杜賓狗';
                    var pDer = null;
                    try { if (typeof petDerive === 'function') pDer = petDerive(pt); } catch (ePd) {}
                    var pMhp = Math.max(60, Math.floor((typeof petMhpEff === 'function' ? petMhpEff(pt) : Number(pt.mhp)) || 160));
                    var pArmDr = 1;
                    try { if (typeof petArmorDmgReduceMult === 'function') pArmDr = Number(petArmorDmgReduceMult(pt)) || 1; } catch (ePa) {}
                    var pDmg = pDer ? Math.max(7, Math.floor((pDer.avgAtk * pDer.damageMult * pDer.attackMult) + (pGear.dmg || 0))) : Math.max(7, Math.floor((pt.lv || 8) * 1.15));
                    var pHit = pDer ? Math.floor((pDer.hit || 11) + (pGear.hit || 0)) : Math.max(11, Math.floor((pt.lv || 8) * 1.1));
                    var pSpd = (pDer && pDer.aspd > 0) ? Math.max(0.28, Math.min(1.4, pDer.aspd / 10)) : 0.72;
                    var pStableId = (root.MOD_SQUAD_CMD && typeof root.MOD_SQUAD_CMD.resolveMemberStableId === 'function')
                        ? root.MOD_SQUAD_CMD.resolveMemberStableId(pt, 'pet')
                        : ('pet_' + (pt.uid != null ? pt.uid : pi));
                    list.push({
                        uid: 'pet_' + (pt.uid != null ? pt.uid : pi),
                        stableId: pStableId,
                        kind: 'pet',
                        name: pt.name || pForm,
                        cls: '',
                        form: pForm,
                        formType: 'anim',
                        attackKind: 'melee',
                        lv: Math.max(1, Math.floor(Number(pt.lv) || 8)),
                        hp: Math.max(1, Math.min(pMhp, Math.floor(Number(pt.hp != null ? pt.hp : pMhp) || pMhp))),
                        mhp: pMhp,
                        ac: pDer && pDer.ac != null ? Math.floor(pDer.ac) : (pt.ac != null ? pt.ac : 4),
                        dr: pDer && pDer.dr != null ? Math.floor(pDer.dr) : (pt.dr != null ? pt.dr : 2),
                        mr: pDer && pDer.mr != null ? Math.floor(pDer.mr) : 15,
                        er: pDer && pDer.er != null ? Math.floor(pDer.er) : 0,
                        meleeHit: pHit,
                        meleeDmg: pDmg,
                        dmgReduceMult: Math.max(0.2, pTaken * pArmDr),
                        atkSpd: pSpd,
                        speed: 4.8,
                        aggroWeight: 4,
                        downed: !!pt._downed
                    });
                }
            }
            if (typeof summonRenderList === 'function') {
                var sOut = summonRenderList() || [];
                for (var si = 0; si < sOut.length && si < 3 && list.length < 12; si++) {
                    var sm = sOut[si];
                    if (!sm || sm._downed || sm.hp <= 0) continue;
                    var sForm = sm.form || '魔熊';
                    var sDer = null;
                    try { if (typeof _sumDeriveAny === 'function') sDer = _sumDeriveAny(sm, player); } catch (eSd) {}
                    var sDmg = sDer ? Math.max(9, Math.floor((sDer.flat + (sDer.dice || 4) * 0.6) * (sDer.dmgMult || 1))) : Math.max(11, Math.floor((sm.lv || 15) * 1.25));
                    var sSpd = (sDer && sDer.aspd > 0) ? Math.max(0.35, Math.min(1.5, sDer.aspd / 10)) : 0.85;
                    var sStableId = (root.MOD_SQUAD_CMD && typeof root.MOD_SQUAD_CMD.resolveMemberStableId === 'function')
                        ? root.MOD_SQUAD_CMD.resolveMemberStableId(sm, 'summon')
                        : ('session:sum_' + (sm.uid != null ? sm.uid : si));
                    list.push({
                        uid: 'sum_' + (sm.uid != null ? sm.uid : si),
                        stableId: sStableId,
                        kind: 'summon',
                        name: sm.name || sForm,
                        cls: '',
                        form: sForm,
                        formType: 'anim',
                        attackKind: 'melee',
                        lv: Math.max(1, Math.floor(Number(sm.lv) || 15)),
                        hp: Math.max(1, Math.floor(Number(sm.hp != null ? sm.hp : (sm.mhp || 260)) || 260)),
                        mhp: Math.max(100, Math.floor(Number(sm.mhp) || 260)),
                        ac: sDer && sDer.ac != null ? Math.floor(sDer.ac) : 2,
                        dr: sDer && sDer.dr != null ? Math.floor(sDer.dr) : 4,
                        mr: 20,
                        meleeHit: sDer && sDer.hit != null ? Math.floor(sDer.hit) : 14,
                        meleeDmg: sDmg,
                        atkSpd: sSpd,
                        speed: 4.3,
                        aggroWeight: 4,
                        downed: !!sm._downed
                    });
                }
            }
        } catch (eReadComp) {}
        return list.slice(0, 12);
    }

    var QUALITY_ORDER = ['hd2d', 'classic', 'powersave'];
    var QUALITY_LABELS = {
        hd2d: '畫質：HD-2D 原味',
        classic: '畫質：純經典',
        powersave: '畫質：省電'
    };

    var CLASSIC_HOTBAR_ICONS = {
        act_attack: 'assets/icons/weapons/長劍.png',
        sk_lightarrow: 'assets/icons/skills/光箭.png',
        sk_hell_fang: 'assets/icons/skills/地獄之牙.png',
        sk_fireball: 'assets/icons/skills/燃燒的火球.png',
        sk_heal1: 'assets/icons/skills/初級治癒術.png',
        sk_shield: 'assets/icons/skills/保護罩.png',
        sk_royal_precise: 'assets/icons/skills/精準目標.png',
        sk_royal_callally: 'assets/icons/skills/呼喚盟友.png',
        sk_royal_burnweapon: 'assets/icons/skills/灼熱武器.png',
        sk_royal_bravewill: 'assets/icons/skills/勇猛意志.png',
        sk_royal_shield: 'assets/icons/skills/閃亮之盾.png',
        sk_shock_stun: 'assets/icons/skills/衝擊之暈.png',
        sk_reduction_armor: 'assets/icons/skills/增幅防禦.png',
        sk_elf_triple: 'assets/icons/skills/三重矢.png',
        sk_elf_stormshot: 'assets/icons/skills/暴風神射.png',
        sk_blaze: 'assets/icons/skills/烈炎術.png',
        sk_str_up: 'assets/icons/skills/體魄強健術.png',
        sk_dark_double: 'assets/icons/skills/雙重破壞.png',
        sk_dark_crit: 'assets/icons/skills/會心一擊.png',
        sk_dark_walkhaste: 'assets/icons/skills/行走加速.png',
        sk_dragon_guardbreak: 'assets/icons/skills/護衛毀滅.png',
        sk_dragon_foeslayer: 'assets/icons/skills/屠宰者.png',
        sk_dragon_armor: 'assets/icons/skills/龍之護鎧.png',
        sk_illu_confuse: 'assets/icons/skills/混亂.png',
        sk_illu_mirror: 'assets/icons/skills/鏡像.png',
        sk_warrior_roar: 'assets/icons/skills/咆哮.png',
        sk_warrior_endurance: 'assets/icons/skills/體能強化.png',
        item_red_pot: 'assets/icons/items/紅色藥水.png',
        item_home_scroll: 'assets/icons/items/瞬間移動卷軸.png',
        item_speed_pot: 'assets/icons/items/自我加速藥水.png',
        act_auto: 'rpg/ui/l1_icon_autocombat.png?v=l1pak1998'
    };

    // 天堂風 SVG 自訂游標（攻擊寶劍 / 移動指標 / 傳送星芒）
    var CURSOR_SWORD_ATTACK = 'url("data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
        + '<path d="M3 3 L14 8 L24 18 L27 15 L29 17 L24 22 L28 26 L26 28 L22 24 L17 29 L15 27 L18 24 L8 14 Z" fill="#090d16" stroke="#090d16" stroke-width="2" stroke-linejoin="round"/>'
        + '<path d="M4 4 L13 9 L22 18 L18 22 L9 13 Z" fill="#f8fafc"/>'
        + '<path d="M4 4 L13 9 L20 16 L18 18 Z" fill="#fca5a5"/>'
        + '<path d="M16 20 L20 16 M16 25 L25 16" stroke="#fbbf24" stroke-width="2.6" stroke-linecap="round"/>'
        + '<path d="M21 21 L27 27" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>'
        + '<circle cx="27" cy="27" r="2" fill="#fde047"/>'
        + '</svg>'
    ) + '") 2 2, crosshair';

    var CURSOR_GROUND_MOVE = 'url("data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">'
        + '<polygon points="3,3 21,10 13,13 10,21" fill="#fde68a" stroke="#090d16" stroke-width="2" stroke-linejoin="round"/>'
        + '<polygon points="4.5,4.5 18,10 12.2,12.2" fill="#ffffff" opacity="0.65"/>'
        + '</svg>'
    ) + '") 2 2, pointer';

    var CURSOR_PORTAL = 'url("data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">'
        + '<circle cx="14" cy="14" r="10" fill="none" stroke="#c084fc" stroke-width="2.4"/>'
        + '<circle cx="14" cy="14" r="5" fill="#38bdf8" stroke="#090d16" stroke-width="1.5"/>'
        + '<path d="M14 1 L14 6 M14 22 L14 27 M1 14 L6 14 M22 14 L27 14" stroke="#f5d0fe" stroke-width="2" stroke-linecap="round"/>'
        + '</svg>'
    ) + '") 14 14, pointer';

    // 爽快流暢的角色移動速度（格/秒），搭配與真實移速同步之踏實步頻（約 12.8~14.7 FPS，杜絕腳底打滑）
    // 原廠點陣字感：俐方體 11 號（Cubic 11，OFL），缺字或未載入時回退微軟正黑體
    var L1_PIXEL_FONT_URL = 'rpg/ui/fonts/Cubic_11.woff2?v=cubic11v1500';
    var L1_PIXEL_FONT_STACK = '"L1Pixel", "Microsoft JhengHei", serif';
    var l1FontPromise = null;
    function ensureL1PixelFont() {
        if (l1FontPromise) return l1FontPromise;
        if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') {
            l1FontPromise = Promise.resolve(false);
            return l1FontPromise;
        }
        var loadP = document.fonts.load('12px "L1Pixel"', '天堂Lv').then(function (list) {
            return !!(list && list.length);
        }).catch(function () { return false; });
        // 最多等 1.5 秒，慢網路不擋開場（未載入則暫用回退字型）
        var timeoutP = new Promise(function (resolve) { setTimeout(function () { resolve(false); }, 1500); });
        l1FontPromise = Promise.race([loadP, timeoutP]);
        return l1FontPromise;
    }

    var BASE_WALK_SPEED = 4.0;
    var MORPH_WALK_SPEED = 4.6;
    var PLAYER_WALK_FRAMES_PER_TILE = 3.2;
    var MORPH_WALK_FRAMES_PER_TILE = 3.2;
    var MOB_WALK_FRAMES_PER_TILE = 3.4;
    var MORPH_PRESETS = [null, '死亡騎士', '烈焰的死亡騎士', '黑長者', '巴風特', '思克巴', '黑騎士', '石頭高崙', '骷髏弓箭手', '夏洛伯', '真夏納男騎士', '骷髏', '妖魔巡守', '食人妖精'];
    var ANIM_DIR_SFX3 = ['2', 'F', '', '', '', '', '2', '2'];
    // 原廠《天堂》Sprite.pak 真 8 向精靈表（#240/#242 死騎、#49 石頭高崙、#95 夏洛伯、#1096 骷髏弓箭手、#53 巴風特、#1112+#1114 思克巴、#110 黑騎士、#183+#184 黑長者）
    var AUTHENTIC_SPR_8DIR_DEFS = {
        '死亡騎士': Object.assign({ prefix: 'dk8', idle: 6, walk: 4, atk: 6, sk: 7, skTag: 'sk', hurt: 2, death: 5, deathBundle: 'zoneBoss' }, BUNDLES && BUNDLES.dkSpec ? BUNDLES.dkSpec : {}),
        '烈焰的死亡騎士': { prefix: 'fdk8', idle: 6, walk: 4, atk: 6, sk: 7, skTag: 'sk', hurt: 2, death: 0 },
        '真死亡騎士 冥皇丹特斯': { prefix: 'fdk8', idle: 6, walk: 4, atk: 6, sk: 7, skTag: 'sk', hurt: 2, death: 0 },
        '石頭高崙': { prefix: 'golem8', idle: 2, walk: 4, atk: 6, sk: 6, skTag: 'atk', hurt: 1, death: 4 },
        '夏洛伯': { prefix: 'shelob8', idle: 2, walk: 4, atk: 4, sk: 4, skTag: 'atk', hurt: 1, death: 4 },
        '骷髏弓箭手': { prefix: 'skelarch8', idle: 2, walk: 4, atk: 4, sk: 4, skTag: 'sk', hurt: 1, death: 4 },
        '巴風特': { prefix: 'bapho8', idle: 2, walk: 4, atk: 5, sk: 5, skTag: 'sk', hurt: 1, death: 0 },
        '思克巴': { prefix: 'succ8', idle: 2, walk: 4, atk: 5, sk: 5, skTag: 'sk', hurt: 1, death: 0 },
        '黑騎士': { prefix: 'darkk8', idle: 2, walk: 4, atk: 5, sk: 4, skTag: 'sk', hurt: 1, death: 5, deathBundle: 'zoneBoss' },
        '黑長者': { prefix: 'blackelder8', idle: 3, walk: 4, atk: 6, sk: 5, skTag: 'sk', hurt: 0, death: 7, deathSharedDir: true, deathBundle: 'zoneBoss' },
        '長老': { prefix: 'elder8', idle: 2, walk: 4, atk: 4, sk: 5, skTag: 'sk', hurt: 0, death: 4, bundle: 'zoneBoss' },
        '克特': { prefix: 'kurt8', idle: 2, walk: 4, atk: 4, sk: 6, skTag: 'sk', hurt: 1, death: 4, bundle: 'zoneBoss' }
    };
    if (BUNDLES && BUNDLES.sprUnits) {
        Object.keys(BUNDLES.sprUnits).forEach(function (uName) {
            if (BUNDLES.sprUnits[uName]) AUTHENTIC_SPR_8DIR_DEFS[uName] = BUNDLES.sprUnits[uName];
        });
    }
    // 長老幻影（殿堂第 4 王半血召喚）共用 #32 長老精靈，渲染時另上淡青半透明
    if (AUTHENTIC_SPR_8DIR_DEFS['長老']) AUTHENTIC_SPR_8DIR_DEFS['長老幻影'] = AUTHENTIC_SPR_8DIR_DEFS['長老'];
    var AUTHENTIC_DK_8DIR_MORPHS = AUTHENTIC_SPR_8DIR_DEFS;
    var EXTRA_BUNDLE_OWNED = {
        '烈焰的死亡騎士': true, '真死亡騎士 冥皇丹特斯': true,
        '巴風特': true, '思克巴': true, '黑騎士': true,
        '真夏納男騎士': true, '骷髏': true, '骷髏召喚物': true,
        '食人妖精': true
    };
    var ZONE_TI2F_OWNED = {
        '人形殭屍': true,
        '骷髏斧手': true,
        '骷髏槍兵': true,
        '史巴托': true
    };
    var ZONE_BOSS_OWNED = {
        '黑長者': true,
        '長老': true,
        '克特': true
    };
    if (BUNDLES && BUNDLES.sprUnits) {
        Object.keys(BUNDLES.sprUnits).forEach(function (uName) {
            var sp = BUNDLES.sprUnits[uName];
            if (!sp) return;
            if (sp.bundle === 'extra') EXTRA_BUNDLE_OWNED[uName] = true;
            else delete EXTRA_BUNDLE_OWNED[uName];
            if (sp.bundle === 'zoneTi2f') ZONE_TI2F_OWNED[uName] = true;
            else delete ZONE_TI2F_OWNED[uName];
            if (sp.bundle === 'zoneBoss') ZONE_BOSS_OWNED[uName] = true;
            else delete ZONE_BOSS_OWNED[uName];
        });
    }
    if (ZONE_BOSS_OWNED['長老']) ZONE_BOSS_OWNED['長老幻影'] = true;
    var KNIGHT_LEG_MORPHS = {
        '白金騎士': 'silver',
        '黃金騎士': 'gold',
        '黑暗騎士': 'dk'
    };
    // 已由 Sprite.pak 真 8 向取代 3 向／正背面 fallback，保留空表兼容舊欄位檢查
    var MORPH_FRONT_SW_DEFS = {};
    function resolveMorphDirSpec(morphName, dir8, lastRight) {
        var d = ((dir8 | 0) % 8 + 8) % 8;
        if (MORPH_FRONT_SW_DEFS[morphName]) {
            if (d === 0) return { sfx: '2', flipX: false };
            if (d === 1) return { sfx: 'F', flipX: false };
            if (d === 2) return { sfx: '', flipX: false };
            if (d === 3 || d === 4) return { sfx: 'SW', flipX: true };
            if (d === 5) return { sfx: 'SW', flipX: !!lastRight };
            return { sfx: 'SW', flipX: false };
        }
        return { sfx: ANIM_DIR_SFX3[d] != null ? ANIM_DIR_SFX3[d] : '', flipX: false };
    }
    // 對應 assets/anim/<folder>/d0..d7/ 內建 100% 原版天堂 8 方向手繪 walk/idle/attack/skill/hurt/death 動畫
    var ANIM_8DIR_DEFS = {
        '妖魔': { folder: '甘地妖魔', walk: 4, idle: 6, atk: 4, skill: 0, hurt: 2, death: 6 },
        '甘地妖魔': { folder: '甘地妖魔', walk: 4, idle: 6, atk: 4, skill: 0, hurt: 2, death: 6 },
        '都達瑪拉妖魔': { folder: '都達瑪拉妖魔', walk: 4, idle: 6, atk: 6, skill: 0, hurt: 2, death: 6 },
        '妖魔弓箭手': { folder: '妖魔巡守', walk: 4, idle: 6, atk: 4, skill: 0, hurt: 2, death: 6 },
        '妖魔巡守': { folder: '妖魔巡守', walk: 4, idle: 6, atk: 4, skill: 0, hurt: 2, death: 6 },
        '骷髏': { folder: '骷髏召喚物', walk: 4, idle: 3, atk: 4, skill: 4, hurt: 1, death: 6 },
        '骷髏召喚物': { folder: '骷髏召喚物', walk: 4, idle: 3, atk: 4, skill: 4, hurt: 1, death: 6 },
        '食人妖精': { folder: '食人妖精', walk: 4, idle: 6, atk: 5, skill: 8, hurt: 2, death: 5 },
        '巨大牛人': { folder: '巨大牛人', walk: 4, idle: 6, atk: 5, skill: 0, hurt: 2, death: 6 },
        '杜賓狗': { folder: '杜賓狗', walk: 4, idle: 2, atk: 4, skill: 0, hurt: 1, death: 4 },
        '狼': { folder: '狼', walk: 4, idle: 2, atk: 4, skill: 0, hurt: 1, death: 4 },
        '熊': { folder: '熊', walk: 4, idle: 2, atk: 4, skill: 0, hurt: 1, death: 4 },
        '魔熊': { folder: '魔熊', walk: 4, idle: 2, atk: 4, skill: 0, hurt: 1, death: 4 }
    };
    var COMPANIONS_BUNDLE_ANIM_OWNED = {
        '杜賓狗': true, '狼': true, '熊': true, '魔熊': true
    };
    var COMPANIONS_BUNDLE_CLASS_OWNED = {
        '男騎士:sword1': true,
        '女妖精:bow': true,
        '女法師:wand': true
    };
    // 單向經典怪物完整幀數表（無 d0..d7/walk 者載入完整原版 idle/attack/hurt/death，不做像素切腿變形）
    var MOB_SINGLE_DIR_DEFS = {
        '石頭高崙': { idle: 3, atk: 8, hurt: 2, death: 4 },
        '骷髏弓箭手': { idle: 8, atk: 6, hurt: 2, death: 7 },
        '夏洛伯': { idle: 3, atk: 4, hurt: 1, death: 4 }
    };
    var MORPHS_WITH_WEAPON_LAYER = {
        '死亡騎士': true, '烈焰的死亡騎士': true, '真死亡騎士 冥皇丹特斯': true,
        '白金騎士': true, '黃金騎士': true, '黑暗騎士': true, '黑長者': true
    };
    function isClassAnimMorph(morphName) {
        return !!morphName && /^真夏納/.test(morphName);
    }
    function getClassSkillFrameCount(avName, dir8) {
        if (typeof ANIM_MANIFEST !== 'undefined' && ANIM_MANIFEST) {
            var suffixes = ['2', 'F', '', 'd3', 'd4', 'd5', 'd6', 'd7'];
            var d = ((dir8 | 0) % 8 + 8) % 8;
            var folder = avName + suffixes[d];
            var ent = ANIM_MANIFEST['assets/classanim/' + folder];
            if (ent && ent.skill_ > 0) return Math.min(10, ent.skill_);
        }
        return 6;
    }
    function getMorphAnimEntry(morphName, sfx) {
        if (typeof ANIM_MANIFEST === 'undefined' || !ANIM_MANIFEST) return null;
        return ANIM_MANIFEST['assets/morphanim/' + morphName + (sfx || '')] || ANIM_MANIFEST['assets/morphanim/' + morphName] || null;
    }
    function getMorphFrameCounts(morphName, sfx) {
        if (sfx === 'SW' && MORPH_FRONT_SW_DEFS[morphName]) {
            var fd = MORPH_FRONT_SW_DEFS[morphName];
            return {
                idle: fd.idle,
                atk: fd.atk,
                skill: fd.skill,
                hurt: fd.hurt,
                hasWeapon: !!fd.hasWeapon,
                hasSkillWeapon: !!fd.hasSkillWeapon
            };
        }
        var ent = getMorphAnimEntry(morphName, sfx);
        if (ent) {
            return {
                idle: Math.max(1, ent.idle_ || 3),
                atk: Math.max(1, ent.attack_ || 4),
                skill: Math.max(0, ent.skill_ || 0),
                hurt: Math.max(1, ent.hurt_ || 1),
                hasWeapon: !!(ent.idle_w_ || ent.attack_w_),
                hasSkillWeapon: !!ent.skill_w_
            };
        }
        var isDk = !!(morphName && morphName.indexOf('死亡騎士') >= 0);
        return {
            idle: isDk ? 6 : 3,
            atk: isDk ? 6 : 4,
            skill: isDk ? 5 : 0,
            hurt: 1,
            hasWeapon: !!(morphName && MORPHS_WITH_WEAPON_LAYER[morphName]),
            hasSkillWeapon: isDk
        };
    }
    // 原版怪物預設貼圖朝向表（true = 原圖天生朝右 SE/E；false = 天生朝左 SW/W）
    var MOB_SYMMETRIC = { '夏洛伯': true };
    var MOB_CLASSIC_NATIVE_RIGHT = { '妖魔弓箭手': true, '石頭高崙': true, '骷髏弓箭手': true };
    var MOB_ATK_FRAME_COUNTS = { '妖魔': 5, '妖魔弓箭手': 5, '石頭高崙': 8, '骷髏': 4, '骷髏弓箭手': 6, '夏洛伯': 4 };

    async function openRpgScene(options) {
        options = options || {};
        if (activeSession) {
            if (options.autoOpenBossHall && activeSession.openBossHallModal) {
                activeSession.openBossHallModal();
            }
            return { ok: true, alreadyOpen: true };
        }

        var runtime = root.MOD_RUNTIME;
        var modeCtrl = root.L1_MODE_CTRL || null;
        var embeddedClient = !!(modeCtrl && typeof modeCtrl.isEmbeddedClientReady === 'function' && modeCtrl.isEmbeddedClientReady() && root.L1_DOCK);
        var iso = root.MOD_ISO;
        var maps = root.MOD_MAPS;
        var combatApi = root.MOD_COMBAT;
        if (!iso || !maps || !combatApi) {
            return { ok: false, reason: 'missing_rpg_modules' };
        }

        // 先同步備妥設定與 HUD DOM 並立即掛載載入遮罩，讓玩家點擊後 <16ms 立刻看到場景切換
        var trialSpec = options.trialLoadout || null;
        if (trialSpec) {
            options.formalMode = false;
            options.syncLive = false;
            if (trialSpec.bossId) {
                options.mapId = 'boss_hall';
                options.difficulty = trialSpec.difficulty || 'practice';
                options.mapOpts = Object.assign({}, options.mapOpts || {}, {
                    bossId: trialSpec.bossId,
                    difficulty: trialSpec.difficulty || 'practice',
                    formalMode: false
                });
            }
        }
        var shouldAutoOpenBossHall = options.autoOpenBossHall !== undefined
            ? !!options.autoOpenBossHall
            : (!trialSpec && !options.mapId);
        var mapData = maps.createMapById ? maps.createMapById(options.mapId || 'talking_island_outskirts', options.seed || 20261128, options.mapOpts) : maps.createTalkingIslandOutskirts(options.seed || 20261128);
        var preset = (trialSpec && trialSpec.hero)
            ? Object.assign({}, trialSpec.hero, { hasLivePlayer: false, isTrialLoadout: true })
            : readSandboxPlayerPreset(options.powerTier || 'lv55');
        var hasLiveRole = !!(preset && preset.hasLivePlayer);
        if (hasLiveRole && embeddedClient && typeof document !== 'undefined' && document.documentElement) {
            document.documentElement.classList.add('l1-rpg-live-buffs');
            try { if (typeof renderStatusIconBar === 'function') renderStatusIconBar(); } catch (eBar) {}
        }
        var bossHallApi = root.MOD_BOSS_HALL || null;
        function resolveLedgerScopeKey() {
            try {
                if (typeof player !== 'undefined' && player && player.cls) {
                    var sl = (typeof currentSlot !== 'undefined' && currentSlot != null) ? ('s' + currentSlot) : 's0';
                    return sl + '_' + (player.name || player.cls || 'hero');
                }
            } catch (eSc) {}
            return '';
        }
        var bossHallLedger = (bossHallApi && typeof bossHallApi.createBossHallLedger === 'function')
            ? bossHallApi.createBossHallLedger(undefined, resolveLedgerScopeKey())
            : null;
        var hallState = {
            selectedBossId: (trialSpec && trialSpec.bossId) || options.selectedBossId || (options.mapOpts && options.mapOpts.bossId) || 'blackelder',
            selectedDifficulty: (trialSpec && trialSpec.difficulty) || options.difficulty || (hasLiveRole && !trialSpec ? 'authentic' : 'practice'),
            formalEntry: false,
            trialLabel: trialSpec ? (trialSpec.label || '試穿配裝') : null,
            sandboxPowerTier: preset.powerTier || 'lv55',
            lastReport: null
        };
        var rawInitialQuality = options.quality || 'hd2d';
        var initialQuality = QUALITY_LABELS[rawInitialQuality] ? rawInitialQuality : 'hd2d';
        var initialMorph = options.morph !== undefined ? options.morph : (preset.morph || null);
        var initialWpnKey = options.wpnKey || preset.wpnKey || 'sword1';
        preset.speedTilesPerSec = initialMorph ? MORPH_WALK_SPEED : BASE_WALK_SPEED;
        var originX = 0;
        var originY = 120;
        var W = iso.TILE_W;
        var H = iso.TILE_H;
        var avatarName = options.avatar || preset.avatar || '王子';
        if (root.L1_AUDIO && typeof root.L1_AUDIO.enterRpgBgm === 'function') {
            try { root.L1_AUDIO.enterRpgBgm(mapData && mapData.isBossHall ? (mapData.bossId || 'blackelder') : 'town_talking'); } catch (e) {}
        } else {
            try { if (typeof _bgmStopAll === 'function') _bgmStopAll(); } catch (e) {}
        }

        var stageMountEl = null;
        if (embeddedClient) {
            var colCenterEl = document.getElementById('col-center');
            if (colCenterEl) {
                stageMountEl = document.getElementById('l1-rpg-stage');
                if (!stageMountEl) {
                    stageMountEl = document.createElement('div');
                    stageMountEl.id = 'l1-rpg-stage';
                    colCenterEl.appendChild(stageMountEl);
                }
            } else {
                embeddedClient = false;
            }
        }

        var sharedBuffDockEl = null;
        if (embeddedClient) {
            var gsEl = document.getElementById('game-screen');
            if (gsEl) {
                sharedBuffDockEl = document.getElementById('l1-shared-buff-dock');
                if (!sharedBuffDockEl) {
                    sharedBuffDockEl = document.createElement('div');
                    sharedBuffDockEl.id = 'l1-shared-buff-dock';
                    sharedBuffDockEl.setAttribute('aria-label', '討伐殿堂狀態列');
                    gsEl.appendChild(sharedBuffDockEl);
                }
                sharedBuffDockEl.innerHTML = '';
            }
        }

        var host = document.createElement('div');
        host.id = 'mod-rpg-overlay';
        if (embeddedClient) {
            host.className = 'is-embedded';
            host.style.cssText = 'position:absolute;inset:0;z-index:1;background:#070b14;overflow:hidden;user-select:none;font-family:system-ui,-apple-system,sans-serif;';
        } else {
            host.style.cssText = 'position:fixed;top:var(--orig-bar-h,0px);left:0;right:0;bottom:0;z-index:150000;background:#070b14;overflow:hidden;user-select:none;font-family:system-ui,-apple-system,sans-serif;';
        }

        var canvasWrap = document.createElement('div');
        canvasWrap.id = 'mod-rpg-canvas-wrap';
        canvasWrap.style.cssText = 'position:absolute;inset:0;';
        host.appendChild(canvasWrap);

        // 高清 1536x176 忠實還原官方《天堂：經典版》雙龍角血魔橫樑（2x Retina，去背雙槽並保留垂墜金色龍鬚）
        var DRAGON_BAR_FRAME_HTML = '<img id="rpg-dragon-bar-img" src="rpg/ui/l1_dragon_bar_hd.png?v=l1hd1" alt="" draggable="false">';

        var hudLayer = document.createElement('div');
        hudLayer.id = 'mod-rpg-hud';
        hudLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:10;';
        hudLayer.innerHTML = [
            '<style id="mod-rpg-responsive-style">',
            '  @font-face{font-family:"L1Pixel";src:url("' + L1_PIXEL_FONT_URL + '") format("woff2");font-display:swap;}',
            '  #mod-rpg-hud{font-family:' + L1_PIXEL_FONT_STACK.replace(/"/g, "'") + ';}',
            '  #mod-rpg-hud button,#mod-rpg-hud input{font-family:inherit;}',
            '  #mod-rpg-hud,#mod-rpg-hud *{font-synthesis:none;-webkit-font-smoothing:none;}',
            '  #rpg-boss-bar-wrap{position:absolute;top:12px;left:50%;transform:translateX(-50%);width:340px;z-index:20;}',
            '  #rpg-mobile-drawer-btn{display:none;}',
            '  #rpg-top-tools::-webkit-scrollbar{display:none;}',
            /* === 100% 原廠 1998《天堂 1》Sprite.pak (406/431/562/766/468/460/392-405/670) 原像素一體式控制座 === */
            '  #rpg-classic-dock{position:absolute;left:50%;right:auto;bottom:0;transform:translateX(-50%);width:100%;max-width:1280px;z-index:16;pointer-events:none;display:grid;grid-template-columns:228px 768px 284px;align-items:end;background:transparent;padding:0;gap:0;box-sizing:border-box;}',
            '  #rpg-dock-left,#rpg-dock-center,#rpg-dock-right{pointer-events:auto;position:relative;min-width:0;box-sizing:border-box;}',
            '  #rpg-classic-dock img,.rpg-l1-sc-thumb,.rpg-l1-chat-up{image-rendering:crisp-edges;image-rendering:pixelated;}',

            /* 左側：無框浮動地圖名 + 原廠 406.img 細金槽狀態座（原廠斑駁暗石板＋766.img 編織古銅金絲邊＋709.img 星空月徽條） */
            '  #rpg-dock-left{display:flex;flex-direction:column;justify-content:flex-end;}',
            '  #rpg-loc-bar{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:2px 10px 3px 8px;background:linear-gradient(90deg,rgba(8,8,8,0.84) 0%,rgba(8,8,8,0.45) 75%,transparent 100%);pointer-events:none;}',
            '  #rpg-map-title{font-size:12px;font-weight:700;color:#efeae0;letter-spacing:0.3px;text-shadow:0 1px 2px #000,0 0 4px #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '  #rpg-badge-mode{position:absolute;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;}',
            '  #rpg-status-card{position:relative;height:190px;display:flex;flex-direction:column;justify-content:space-between;gap:3px;padding:6px 7px 6px 6px;background:url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #1c1b1d;border:5px solid #8a6a38;border-image:url("rpg/ui/l1_window_frame_thin_9slice_hd.png?v=l1hd2") 20 / 5px repeat;box-shadow:inset 0 0 0 1px #080706,0 -4px 16px rgba(0,0,0,0.92);color:#ece7dc;box-sizing:border-box;}',
            '  .rpg-l1-lev-row{display:flex;align-items:center;justify-content:space-between;gap:4px;background:linear-gradient(180deg,#08080a 0%,#141418 55%,#09090b 100%);border:1px solid #c69a5c;border-top-color:#694a24;border-left-color:#694a24;border-radius:0 7px 7px 0;padding:1px 8px;height:25px;box-sizing:border-box;box-shadow:inset 0 2px 4px #000,0 0 0 1px #19130b;}',
            '  .rpg-l1-exp-track{height:6px;background:#070606;border:1px solid #6e5229;overflow:hidden;margin-top:-1px;box-shadow:inset 0 1px 2px #000;}',
            '  #rpg-bar-exp{height:100%;background:url("rpg/ui/l1_exp_bar_hd.png?v=l1hd3") left center / auto 100% repeat-x !important;width:0%;image-rendering:auto;}',
            '  .rpg-l1-stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 5px;}',
            '  .rpg-l1-cell{position:relative;display:flex;align-items:center;height:29px;padding-left:26px;box-sizing:border-box;}',
            '  .rpg-l1-med{position:absolute;left:0;top:50%;transform:translateY(-50%);width:28px;height:28px;z-index:2;background-image:url("rpg/ui/l1_stat_medallions_hd.png?v=l1hd2");background-repeat:no-repeat;background-size:300% 200%;image-rendering:auto;flex-shrink:0;}',
            '  .rpg-l1-med.m-ac{background-position:0% 0%;}',
            '  .rpg-l1-med.m-pot{background-position:0% 100%;}',
            '  .rpg-l1-med.m-kill{background-position:50% 0%;}',
            '  .rpg-l1-med.m-gold{background-position:100% 0%;}',
            '  .rpg-l1-med.m-law{background-position:50% 100%;}',
            '  .rpg-l1-med.m-moon{background-position:100% 100%;width:26px;height:26px;}',
            '  .rpg-l1-slot-box{flex:1;height:21px;display:flex;align-items:center;justify-content:flex-end;padding:0 5px 0 6px;background:linear-gradient(180deg,#080809 0%,#16161a 52%,#0b0b0d 100%);border:1px solid #c69a5c;border-top-color:#5a3e1c;border-left-color:#5a3e1c;border-radius:0 7px 7px 0;box-shadow:inset 0 2px 4px #000,0 0 0 1px #140f08;}',
            '  .rpg-l1-slot-box.s-pot{background:linear-gradient(90deg,rgba(110,24,18,0.58) 0%,rgba(16,14,15,0.96) 72%);}',
            '  .rpg-l1-slot-box.s-kill{background:linear-gradient(90deg,rgba(72,76,92,0.52) 0%,rgba(16,16,18,0.96) 65%);}',
            '  .rpg-l1-slot-box.s-gold{background:linear-gradient(90deg,rgba(136,80,22,0.56) 0%,rgba(16,14,12,0.96) 68%);}',
            '  .rpg-l1-cell-v{color:#f4efe4;font-size:12px;text-shadow:0 1px 2px #000;}',
            '  #rpg-stat-gold{font-size:11px;letter-spacing:-0.2px;}',
            '  .rpg-l1-align-bar{position:relative;display:flex;align-items:center;height:26px;padding-left:26px;box-sizing:border-box;}',
            '  .rpg-l1-align-well{flex:1;height:22px;display:flex;align-items:center;justify-content:space-between;gap:4px;padding:0 5px 0 4px;background:linear-gradient(180deg,#254270 0%,#162b4d 55%,#0e1d36 100%);border:1px solid #c69a5c;border-top-color:#4d3b22;border-left-color:#4d3b22;border-radius:0 7px 7px 0;box-shadow:inset 0 1px 3px rgba(0,0,0,0.85),0 0 0 1px #140f08;overflow:hidden;}',
            '  .rpg-l1-lawful-img{display:inline-block;width:46px;height:16px;flex-shrink:0;background:url("rpg/ui/l1_lawful_badge_hd.png?v=l1hd3") left center / contain no-repeat;color:transparent;font-size:0;overflow:hidden;image-rendering:auto;}',
            '  .rpg-l1-day-wrap{position:relative;display:flex;align-items:center;height:24px;padding-left:0;box-sizing:border-box;}',
            '  .rpg-l1-day-bar{width:100%;height:22px;border:0;border-radius:0;background:url("rpg/ui/l1_day_night_hd.png?v=l1hd2") left center / 100% 100% no-repeat;image-rendering:auto;}',

            /* 中央：官方《天堂：經典版》高清雙龍角橫樑 (1536x176 -> 768x88) + 468/460 原廠金屬血魔管 + 431.img 斑駁冷灰石板聊天室 + 銀灰長矛捲軸 */
            '  #rpg-dock-center{display:flex;flex-direction:column;justify-content:flex-end;overflow:visible;}',
            '  #rpg-vitals-bar{position:relative;width:768px;height:88px;margin:0 auto -11px auto;z-index:6;pointer-events:none;user-select:none;overflow:visible;}',
            '  #rpg-dragon-crest{position:absolute;inset:0;z-index:3;pointer-events:none;}',
            '  #rpg-dragon-bar-img{display:block;width:100%;height:100%;object-fit:fill;image-rendering:auto;}',
            '  #rpg-dragon-pvp-btn{position:absolute;left:44.5%;top:4%;width:11%;height:94%;z-index:5;pointer-events:auto;background:transparent;border:0;cursor:pointer;padding:0;border-radius:50%;}',
            '  #rpg-vitals-bar.is-berserk #rpg-dragon-pvp-btn{background:radial-gradient(circle at 50% 52%,rgba(255,70,48,0.82) 0%,rgba(220,28,28,0.46) 44%,rgba(185,16,16,0.12) 68%,transparent 80%);box-shadow:0 0 22px rgba(239,68,68,0.85);}',
            '  .rpg-tube-slot{position:absolute;top:48.30%;height:39.20%;z-index:1;background:#070606;overflow:hidden;box-shadow:inset 0 2px 5px rgba(0,0,0,0.98);}',
            '  .rpg-tube-slot.hp-slot{left:4.56%;width:40.89%;}',
            '  .rpg-tube-slot.mp-slot{left:54.56%;width:40.82%;background:#07070c;}',
            '  #rpg-bar-hp{height:100%;background:url("rpg/ui/l1_hp_bar_hd.png?v=l1hd3") left center / auto 100% repeat-x !important;width:100%;transition:width .1s;image-rendering:auto;}',
            '  #rpg-bar-mp{height:100%;background:url("rpg/ui/l1_mp_bar_hd.png?v=l1hd3") left center / auto 100% repeat-x !important;width:100%;transition:width .1s;image-rendering:auto;}',
            '  #rpg-txt-hp,#rpg-txt-mp{position:absolute;inset:0;z-index:4;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;letter-spacing:0.4px;color:#fff7e8;text-shadow:1px 1px 0 #000,-1px -1px 0 #000,0 1px 3px #000;pointer-events:none;}',
            '  #rpg-chat-shell{position:relative;height:143px;display:flex;flex-direction:column;padding-top:4px;background:url("rpg/ui/l1_chat_slate_tile_hd.png?v=l1hd3") repeat #3c3c44;border:1px solid #161518;border-top:1px solid #121114;border-bottom:2px solid #0e0d10;box-shadow:inset 0 2px 6px rgba(0,0,0,0.72),0 -2px 14px rgba(0,0,0,0.85);box-sizing:border-box;z-index:2;}',
            '  #rpg-chat-main{flex:1;min-height:0;display:grid;grid-template-columns:1fr 24px;overflow:hidden;}',
            '  #rpg-combat-log{pointer-events:auto;height:100%;overflow-y:auto;padding:2px 10px 5px 10px;font-size:12px;line-height:1.5;color:#f2efe8;background:transparent;border:0;box-sizing:border-box;text-shadow:1px 1px 0 rgba(0,0,0,0.95);}',
            '  #rpg-combat-log::-webkit-scrollbar{width:0;height:0;}',
            '  .rpg-l1-scrollrail{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:space-between;background:url("rpg/ui/l1_scroll_spear_hd.png?v=l1hd2") center / 100% 100% no-repeat #242328;border-left:1px solid #151418;padding:1px 0;box-sizing:border-box;image-rendering:auto;}',
            '  .rpg-l1-sc-btn{width:22px;height:18px;padding:0;border:0;background:transparent;color:transparent;font-size:0;cursor:pointer;z-index:2;}',
            '  .rpg-l1-sc-btn:hover{background:rgba(255,248,220,0.16);}',
            '  .rpg-l1-sc-track{position:relative;width:18px;flex:1;margin:2px 0;display:flex;align-items:center;justify-content:center;overflow:hidden;}',
            '  .rpg-l1-sc-thumb{width:14px;height:44px;background:linear-gradient(90deg,rgba(60,58,66,0.5) 0%,rgba(220,218,228,0.82) 48%,rgba(44,42,48,0.6) 100%);border:1px solid rgba(255,255,255,0.4);box-shadow:0 1px 3px rgba(0,0,0,0.9);opacity:0.45;transition:transform .08s ease-out;}',
            '  #rpg-chat-input-bar{height:24px;display:flex;align-items:center;gap:6px;padding:0 3px 0 3px;background:linear-gradient(180deg,#1a1a1f 0%,#282830 100%);border-top:2px solid #121216;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08);box-sizing:border-box;flex-shrink:0;}',
            '  .rpg-l1-ime-tag{width:19px;height:19px;flex-shrink:0;display:inline-block;background:url("rpg/ui/l1_ime_zh_hd.png?v=l1hd3") center / 100% 100% no-repeat;color:transparent;font-size:0;overflow:hidden;border:0;image-rendering:auto;}',
            '  .rpg-l1-chat-up{width:19px;height:19px;flex-shrink:0;display:inline-block;background:url("rpg/ui/l1_chat_up.png?v=l1pak1998") center / 100% 100% no-repeat;border:0;}',
            '  #rpg-hud-target{flex:1;min-width:0;font-size:12px;color:#e0dcd3;background:transparent;border:0;padding:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:1px 1px 0 #000;}',

            /* 右側：695/691.img Safety/Combat zone 原圖 + [F1][F2][F3] 頁籤 + 406.img 原廠 2x4 編織古銅快捷鍵盤 + 392-405.img 暖羊皮系統鈕 */
            '  #rpg-dock-right{display:flex;flex-direction:column;justify-content:flex-end;}',
            '  .rpg-right-top-row{display:flex;align-items:flex-end;justify-content:space-between;padding:0 4px 0 4px;height:30px;pointer-events:none;}',
            '  .rpg-l1-ftabs{display:flex;align-items:flex-end;gap:2px;pointer-events:auto;}',
            '  .rpg-l1-ftab{padding:1px 8px;height:20px;font:12px "L1Pixel","Microsoft JhengHei",serif;color:#a89b84;background:linear-gradient(180deg,#3d352a 0%,#1a1612 100%);border:1px solid #967746;border-bottom:0;border-radius:2px 2px 0 0;cursor:pointer;line-height:16px;text-shadow:0 1px 1px #000;}',
            '  .rpg-l1-ftab.is-on{color:#fff2ce;background:linear-gradient(180deg,#6e5430 0%,#302414 100%);border-color:#e8c98a;box-shadow:inset 0 1px 0 rgba(255,245,210,0.35);}',
            '  .rpg-l1-bgm-btn{margin-left:4px;padding:1px 7px;height:20px;font:11px "L1Pixel","Microsoft JhengHei",serif;letter-spacing:0.4px;color:#9d927e;background:linear-gradient(180deg,#2c2824 0%,#151311 100%);border:1px solid #6b5e4b;border-bottom:0;border-radius:2px 2px 0 0;cursor:pointer;line-height:16px;text-shadow:0 1px 1px #000;transition:filter .1s,border-color .1s,color .1s;}',
            '  .rpg-l1-bgm-btn:hover{filter:brightness(1.18);border-color:#d4b375;color:#f5e6c0;}',
            '  .rpg-l1-bgm-btn.is-on{color:#fff3cf;background:linear-gradient(180deg,#5c4420 0%,#2b1f0e 100%);border-color:#e8c67e;box-shadow:inset 0 1px 0 rgba(255,244,210,0.3),0 0 6px rgba(232,198,126,0.28);}',
            '  .rpg-l1-bgm-btn.is-muted{opacity:0.78;text-decoration:line-through;}',
            '  #rpg-zone-flag{pointer-events:none;width:136px;height:30px;background:url("rpg/ui/l1_zone_safety_hd.png?v=l1hd3") right center / contain no-repeat;color:transparent;font-size:0;line-height:0;overflow:hidden;user-select:none;image-rendering:auto;}',
            '  #rpg-zone-flag[data-zone="combat"]{background-image:url("rpg/ui/l1_zone_combat_hd.png?v=l1hd3");}',
            '  #rpg-right-frame{height:190px;display:flex;flex-direction:column;justify-content:space-between;gap:2px;padding:0;background:#120f0c;border:0;box-shadow:0 -4px 16px rgba(0,0,0,0.92);box-sizing:border-box;}',
            '  #rpg-hotbar{pointer-events:auto;flex:1;display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(2,1fr);gap:2px;background:url("rpg/ui/l1_dock_right_grid_hd.png?v=l1hd2") center / 100% 100% no-repeat #0b0908;border:0;padding:8px 8px 9px 8px;box-sizing:border-box;image-rendering:auto;}',
            '  #rpg-hotbar .rpg-slot-btn{position:relative;width:100% !important;min-width:0 !important;height:100% !important;min-height:54px !important;padding:2px !important;gap:0 !important;border-radius:0 !important;background:transparent !important;border:1px solid transparent !important;box-shadow:none !important;}',
            '  #rpg-hotbar .rpg-slot-btn:not(.is-empty){background:rgba(8,7,6,0.58) !important;}',
            '  #rpg-hotbar .rpg-slot-btn:hover{border-color:#e6c47e !important;background:rgba(230,196,126,0.14) !important;}',
            '  #rpg-hotbar .rpg-slot-btn.is-empty{cursor:default;}',
            '  #rpg-hotbar .rpg-slot-btn.is-empty:hover{border-color:rgba(212,180,114,0.45) !important;background:transparent !important;}',
            '  #rpg-hotbar .rpg-slot-btn .rpg-slot-fmark{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:700 18px Georgia,"Times New Roman",serif;color:transparent;pointer-events:none;z-index:1;}',
            '  #rpg-hotbar .rpg-slot-btn .rpg-slot-key{position:absolute;top:1px;left:3px;z-index:2;background:transparent !important;border:0 !important;padding:0 !important;color:rgba(232,216,180,0.72) !important;font:12px "L1Pixel","Microsoft JhengHei",serif !important;text-shadow:1px 1px 0 #000;line-height:11px;}',
            '  #rpg-hotbar .rpg-slot-btn.is-empty .rpg-slot-key{display:none !important;}',
            '  #rpg-hotbar .rpg-slot-btn .rpg-slot-mp{display:none !important;}',
            '  #rpg-hotbar .rpg-slot-icon-box{position:relative;z-index:2;width:44px !important;height:44px !important;padding:1px !important;background:transparent !important;border:0 !important;border-radius:0 !important;}',
            '  #rpg-hotbar .rpg-slot-name{display:none;}',
            '  #rpg-hotbar .rpg-slot-btn .rpg-slot-tag{position:absolute;right:2px;bottom:1px;z-index:3;font:12px "L1Pixel","Microsoft JhengHei",serif;color:#fff6dc;text-shadow:1px 1px 0 #000,0 0 3px #000;pointer-events:none;line-height:12px;}',
            '  #rpg-top-tools{pointer-events:auto;flex-shrink:0;display:grid;grid-template-columns:repeat(10,1fr);gap:1px;padding:2px 3px 3px 3px;background:#100d0a;border-top:1px solid #6b522c;border-radius:0;}',
            '  #rpg-top-tools button.l1-ico-btn{position:relative;padding:0 !important;height:34px !important;min-width:0;border:0 !important;border-radius:0 !important;cursor:pointer;background-color:#d8bc7d !important;background-image:url("rpg/ui/l1_menu_icons_hd.png?v=l1hd2") !important;background-repeat:no-repeat !important;background-size:500% 200% !important;image-rendering:auto;box-shadow:0 1px 2px rgba(0,0,0,0.92) !important;transition:filter .08s,transform .06s;}',
            '  #rpg-top-tools button.l1-ico-btn:hover{filter:brightness(1.16) contrast(1.06);}',
            '  #rpg-top-tools button.l1-ico-btn:active{transform:translateY(1px);filter:brightness(0.92);}',
            '  #rpg-top-tools button.l1-ico-btn.is-active{box-shadow:inset 0 0 0 2px #ef4444,0 0 6px rgba(248,113,113,0.7) !important;filter:brightness(1.08);}',
            '  #rpg-top-tools button.l1-ico-btn.is-muted{filter:grayscale(0.68) brightness(0.72);}',
            '  #rpg-top-tools button.l1-ico-btn.is-muted::after{content:"";position:absolute;left:3px;right:3px;top:50%;height:2px;background:#dc2626;transform:rotate(-35deg);box-shadow:0 0 2px #fff;pointer-events:none;}',
            '  #rpg-btn-boss-hall{background-position:0% 0% !important;}',
            '  #rpg-btn-recall{background-position:25% 0% !important;}',
            '  #rpg-btn-morph{background-position:50% 0% !important;}',
            '  #rpg-btn-toggle-party{background-position:75% 0% !important;}',
            '  #rpg-btn-toggle-mm{background-position:100% 0% !important;}',
            '  #rpg-btn-quality{background-position:0% 100% !important;}',
            '  #rpg-btn-sync{background-position:25% 100% !important;}',
            '  #rpg-btn-sfx{background-position:50% 100% !important;}',
            '  #rpg-btn-reset-cam{background-position:75% 100% !important;}',
            '  #rpg-btn-exit{background-position:100% 100% !important;}',

            /* ⑧ 原廠右上角直排「方形發光魔法狀態圖示列」（Sprite.pak 783/738/880/882.tbt 原像素真品！） */
            '  #rpg-buff-dock{position:absolute;top:10px;right:10px;z-index:18;display:flex;flex-direction:column;align-items:flex-end;gap:4px;pointer-events:none;}',
            '  #rpg-buff-strip{pointer-events:auto;display:flex;flex-direction:column;align-items:flex-end;gap:4px;}',
            '  .rpg-l1-buff-ico{position:relative;width:40px;height:40px;background-color:transparent;background-image:url("rpg/ui/l1_buff_icons_hd.png?v=l1hd2");background-repeat:no-repeat;background-size:200% 200%;border:0;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.95));border-radius:0;box-sizing:border-box;cursor:help;image-rendering:auto;}',
            '  .rpg-l1-buff-ico.b-shield{background-position:0% 0%;}',
            '  .rpg-l1-buff-ico.b-wings{background-position:100% 0%;}',
            '  .rpg-l1-buff-ico.b-fire{background-position:0% 100%;}',
            '  .rpg-l1-buff-ico.b-aura{background-position:100% 100%;}',
            '  .rpg-l1-buff-sec{position:absolute;right:1px;bottom:0;padding:0 2px;background:rgba(6,6,8,0.85);color:#fff6dc;font:12px "L1Pixel","Microsoft JhengHei",serif;line-height:12px;text-shadow:1px 1px 0 #000;pointer-events:none;}',
            '  #rpg-buff-toggle{pointer-events:auto;width:22px;height:16px;background:linear-gradient(180deg,#3d3a36 0%,#1a1816 100%);border:1px solid #b5ada0;border-bottom-color:#2b2824;border-right-color:#2b2824;border-radius:0;color:#efe6d4;font:700 10px Georgia,serif;line-height:1;cursor:pointer;box-shadow:0 2px 5px rgba(0,0,0,0.88);display:flex;align-items:center;justify-content:center;opacity:0.86;}',
            '  #rpg-buff-toggle:hover{opacity:1;border-color:#fff;}',

            /* 附屬浮窗、原廠 670.img 羊皮紙戰術圖、黑底細白框懸停氣泡與 562/766.img 石板視窗結束選單 */
            '  #rpg-party-panel{position:absolute;left:10px;bottom:226px;z-index:17;pointer-events:auto;width:258px;max-height:224px;overflow-y:auto;background:url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #222126;border:14px solid #7d643d;border-image:url("rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2") 64 / 14px repeat;border-radius:0;padding:6px 8px;color:#ece7dc;box-shadow:0 10px 26px rgba(0,0,0,0.94);box-sizing:border-box;}',
            '  #rpg-minimap-box{position:absolute;right:10px;bottom:226px;z-index:17;pointer-events:auto;width:196px;background:url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #222126;border:14px solid #7d643d;border-image:url("rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2") 64 / 14px repeat;border-radius:0;padding:4px 5px;box-shadow:0 10px 26px rgba(0,0,0,0.94);box-sizing:border-box;transition:width .14s ease;}',
            '  #rpg-minimap-box.is-parchment{width:256px;background:url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #26221c;}',
            '  #rpg-minimap-box.is-parchment #rpg-minimap-canvas{width:218px !important;height:228px !important;border-color:#69502c !important;background:#c9b180 !important;}',
            '  #rpg-mm-mode{background:linear-gradient(180deg,#4a3e2e 0%,#241d15 100%);color:#f3e5c2;border:1px solid #b89862;border-radius:0;padding:0 5px;cursor:pointer;font-size:9.5px;font-weight:700;line-height:16px;white-space:nowrap;}',
            '  #rpg-mm-mode:hover{border-color:#fff;filter:brightness(1.14);}',
            '  #rpg-mm-mode.is-on{background:linear-gradient(180deg,#7c5e2c 0%,#463216 100%);border-color:#f2d699;color:#fff7e0;}',
            '  #rpg-l1-tooltip{display:none;position:absolute;left:0;top:0;z-index:45;pointer-events:none;background:rgba(6,6,8,0.96);border:1px solid #e0dad0;border-radius:0;padding:3px 8px;color:#f8f5ee;font:12px/1.4 "L1Pixel","Microsoft JhengHei",serif;letter-spacing:0.25px;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.95);text-shadow:1px 1px 0 #000;}',
            '  #rpg-exit-modal{display:none;pointer-events:auto;position:absolute;inset:0;z-index:26;background:rgba(4,4,4,0.74);align-items:center;justify-content:center;padding:16px;box-sizing:border-box;}',
            '  #rpg-exit-card{position:relative;width:min(320px,90vw);max-height:calc(100% - 8px);overflow-y:auto;background:url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #202026;border:16px solid #7d643d;border-image:url("rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2") 64 / 16px repeat;padding:12px 14px 12px;color:#ece7dc;box-shadow:0 22px 54px rgba(0,0,0,0.96);box-sizing:border-box;}',
            '  .rpg-l1-close-ear{position:relative;width:44px;height:30px;background:url("rpg/ui/l1_close_ear_hd.png?v=l1hd2") center / contain no-repeat !important;border:0 !important;border-radius:0 !important;color:transparent !important;font-size:0 !important;padding:0 !important;cursor:pointer;image-rendering:auto;filter:drop-shadow(0 2px 3px rgba(0,0,0,0.9));}',
            '  .rpg-l1-close-ear:hover{filter:brightness(1.25) drop-shadow(0 2px 4px rgba(0,0,0,0.95));}',
            '  .rpg-exit-btn{width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 12px;text-align:left;font:12px "L1Pixel","Microsoft JhengHei",serif;letter-spacing:0.6px;color:#f2ede2;background:linear-gradient(180deg,#3b3a40 0%,#222227 55%,#131317 100%);border:1px solid #a8997c;border-top-color:#d4c4a2;border-bottom-color:#2a251d;border-right-color:#2a251d;border-radius:0;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,248,232,0.16),0 2px 6px rgba(0,0,0,0.9);text-shadow:1px 1px 0 #000;}',
            '  .rpg-exit-btn:hover{border-color:#f5ebd4;background:linear-gradient(180deg,#524c44 0%,#2c2824 100%);color:#fff7e0;}',
            '  .rpg-exit-btn.is-primary{background:linear-gradient(180deg,#644f30 0%,#3a2c19 58%,#22190e 100%);border-color:#dec799;color:#fff4d6;}',
            '  .rpg-exit-btn.is-danger{background:linear-gradient(180deg,#64241e 0%,#381310 58%,#210a08 100%);border-color:#c28773;color:#fde8df;}',
            '  .rpg-exit-btn img{display:block;height:21px;width:auto;flex-shrink:0;image-rendering:auto;filter:drop-shadow(0 1px 2px #000);}',
            '  #rpg-toast{pointer-events:none;position:absolute;left:50%;bottom:244px;transform:translateX(-50%);background:url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #1d1c20;border:5px solid #8a6a38;border-image:url("rpg/ui/l1_window_frame_thin_9slice_hd.png?v=l1hd2") 20 / 5px repeat;border-radius:0;padding:5px 15px;font-size:13px;font-weight:700;color:#f5ebd4;box-shadow:0 6px 18px rgba(0,0,0,0.92);opacity:0;transition:opacity .15s;white-space:nowrap;z-index:21;text-shadow:1px 1px 0 #000;}',
            '  #mod-dev-console{top:10px !important;left:10px !important;bottom:auto !important;right:auto !important;}',

            /* BOSS 討伐殿堂：雙欄選王大舞台（左欄名錄 + 右欄 HD 頭目立繪與雙牌匾行動區） */
            '  .rpg-hall-topbar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;color:#b8ad96;}',
            '  .rpg-hall-gold-pill{padding:3px 10px;background:rgba(18,14,10,0.88);border:1px solid #7d6338;color:#f5dda0;font-weight:700;font-size:12px;}',
            '  .rpg-hall-controls{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:5px 8px;background:rgba(12,11,10,0.78);border:1px solid #594b36;}',
            '  .rpg-hall-diffs{display:flex;gap:6px;flex:1.4 1 450px;}',
            '  .rpg-hall-diffs > button{flex:1;padding:5px 6px;cursor:pointer;font-size:11.5px;font-weight:700;white-space:nowrap;color:#d6cebe;background:#1c1a18;border:1px solid #5c5347;}',
            '  .rpg-hall-diffs > button.is-on{background:#1d4ed8;border-color:#facc15;color:#fff;}',
            '  .rpg-hall-power{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
            '  .rpg-hall-power-lbl{font-size:11px;color:#c7bba4;font-weight:700;}',
            '  .rpg-hall-power button{padding:4px 8px;cursor:pointer;font-size:11px;font-weight:700;color:#d6cebe;background:#1c1a18;border:1px solid #5c5347;}',
            '  .rpg-hall-power button.is-on{background:#1d4ed8;border-color:#38bdf8;color:#fff;}',
            '  .rpg-hall-stage{display:grid;grid-template-columns:minmax(204px,242px) 1fr;gap:10px;align-items:stretch;}',
            '  .rpg-hall-roster{display:flex;flex-direction:column;gap:4px;}',
            '  .rpg-hall-roster-item{position:relative;display:flex;align-items:center;gap:8px;padding:4px 7px 4px 9px;text-align:left;cursor:pointer;background:linear-gradient(180deg,rgba(30,27,25,0.92) 0%,rgba(16,14,13,0.96) 100%);border:1px solid #4c4336;color:#dcd5c6;transition:border-color .12s,transform .08s,background .12s;}',
            '  .rpg-hall-roster-item::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--boss-accent,#b8924e);opacity:0.65;}',
            '  .rpg-hall-roster-item:hover{border-color:#b89758;background:linear-gradient(180deg,rgba(44,36,28,0.94) 0%,rgba(22,18,14,0.98) 100%);}',
            '  .rpg-hall-roster-item.is-selected{border-color:#eab962;background:linear-gradient(90deg,rgba(82,58,28,0.68) 0%,rgba(28,22,16,0.96) 100%);box-shadow:inset 0 1px 0 rgba(255,232,168,0.22),0 0 12px rgba(212,162,72,0.24);color:#fff4d6;}',
            '  .rpg-hall-roster-item.is-selected::before{width:4px;opacity:1;}',
            '  .rpg-hall-thumb{width:58px;height:38px;flex-shrink:0;background-size:185%;background-position:86% 48%;border:1px solid #6b5b42;box-shadow:inset 0 0 8px rgba(0,0,0,0.65);}',
            '  .rpg-hall-rinfo{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;}',
            '  .rpg-hall-rname{font-size:12.5px;font-weight:700;color:#f5e4b4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '  .rpg-hall-rstats{font-size:10.5px;color:#b2a793;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '  .rpg-hall-rmeta{display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:10px;color:#8cc8e6;}',
            '  .rpg-hall-hero{display:flex;flex-direction:column;justify-content:space-between;background:linear-gradient(180deg,rgba(20,18,16,0.95) 0%,rgba(12,11,10,0.98) 100%);border:1px solid #725d3c;box-shadow:inset 0 0 0 1px #090807,0 10px 26px rgba(0,0,0,0.8);overflow:hidden;}',
            '  .rpg-hall-hero-art{position:relative;height:clamp(92px,13.5vh,144px);background-size:cover;background-position:center center;border-bottom:1px solid #6e5938;display:flex;flex-direction:column;justify-content:space-between;padding:7px 12px;box-sizing:border-box;}',
            '  .rpg-hall-hero-scrim{position:absolute;inset:0;background:linear-gradient(90deg,rgba(9,8,7,0.95) 0%,rgba(10,8,7,0.72) 44%,rgba(10,8,7,0.14) 76%,rgba(10,8,7,0.28) 100%),linear-gradient(180deg,rgba(8,7,6,0.32) 0%,transparent 42%,rgba(9,8,7,0.94) 100%);pointer-events:none;}',
            '  .rpg-hall-hero-top{position:relative;z-index:2;display:flex;justify-content:flex-end;align-items:center;gap:6px;flex-wrap:wrap;}',
            '  .rpg-hall-hero-pill{padding:2px 8px;background:rgba(12,10,8,0.84);border:1px solid #7c6744;font-size:11px;color:#efe3c4;text-shadow:0 1px 2px #000;}',
            '  .rpg-hall-hero-pill.is-cd{border-color:#b45309;color:#fed7aa;background:rgba(67,20,7,0.88);}',
            '  .rpg-hall-hero-head{position:relative;z-index:2;max-width:64%;display:flex;flex-direction:column;gap:3px;}',
            '  .rpg-hall-hero-arena{font-size:10.5px;color:#d6c39a;letter-spacing:0.5px;text-shadow:0 1px 3px #000;}',
            '  .rpg-hall-hero-title{font-size:19px;font-weight:700;color:#ffeab0;line-height:1.12;text-shadow:0 2px 6px #000,0 0 10px rgba(0,0,0,0.95);}',
            '  .rpg-hall-hero-badges{display:flex;gap:5px;flex-wrap:wrap;margin-top:1px;}',
            '  .rpg-hall-hero-badges span{padding:1px 7px;background:rgba(14,12,10,0.86);border:1px solid rgba(196,158,86,0.58);font-size:11px;color:#f3e5c0;}',
            '  .rpg-hall-hero-body{padding:8px 12px 10px;display:flex;flex-direction:column;gap:6px;flex:1;justify-content:space-between;}',
            '  .rpg-hall-mech-title{font-size:10.5px;color:#b8aa90;letter-spacing:0.4px;}',
            '  .rpg-hall-mech-list{display:flex;flex-wrap:wrap;gap:5px;}',
            '  .rpg-hall-mech-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;background:rgba(28,22,16,0.9);border:1px solid #6b583a;font-size:11.5px;color:#efe5cf;}',
            '  .rpg-hall-mech-chip::before{content:"◆";font-size:9px;color:#e5b963;}',
            '  .rpg-hall-loot-chips{display:flex;flex-wrap:wrap;gap:4px;}',
            '  .rpg-hall-drop-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 6px;background:rgba(36,24,14,0.92);border:1px solid #9e7e42;font-size:10.5px;color:#fde68a;}',
            '  .rpg-hall-drop-chip.is-legend{border-color:#d946ef;background:rgba(56,18,64,0.72);color:#f5d0fe;}',
            '  .rpg-hall-drop-chip.is-owned{border-color:#4b5563;background:rgba(24,26,24,0.85);color:#9ca3af;}',
            '  .rpg-hall-pity{display:inline-flex;align-items:center;gap:6px;padding:2px 8px;background:rgba(44,24,12,0.88);border:1px solid #b45309;font-size:10.5px;color:#fed7aa;font-weight:700;}',
            '  .rpg-hall-pity.is-ready{border-color:#facc15;background:linear-gradient(90deg,rgba(146,64,14,0.9),rgba(126,34,206,0.75));color:#fef08a;box-shadow:0 0 10px rgba(250,204,21,0.35);}',
            '  .rpg-hall-rule-note{font-size:10.5px;color:#a89b84;line-height:1.35;}',
            '  .rpg-hall-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:2px;align-items:center;}',
            '  .rpg-hall-act-primary,.rpg-hall-act-secondary{min-height:38px;width:100%;max-width:276px;justify-self:center;padding:5px 10px;cursor:pointer;font-size:13px;font-weight:700;letter-spacing:0.8px;color:#fff4d6;text-shadow:0 1px 2px #000;}',
            '  .rpg-hall-act-primary[disabled]{cursor:not-allowed;opacity:0.58;}',
            '  .rpg-hall-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding-top:8px;border-top:1px solid #493e2e;}',
            /* 2D 討伐殿堂：古典戰功捲軸結算卡（對齊選王大舞台美學，0 現代冷藍灰） */
            '  .rpg-rep-banner{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 13px;border:1px solid #9e7e42;background:linear-gradient(90deg,rgba(128,92,34,0.38) 0%,rgba(28,22,15,0.92) 60%,rgba(16,13,10,0.96) 100%);box-shadow:inset 0 1px 0 rgba(255,236,178,0.22),0 4px 12px rgba(0,0,0,0.72);}',
            '  .rpg-rep-banner.is-loss{border-color:#8f3c33;background:linear-gradient(90deg,rgba(116,28,22,0.42) 0%,rgba(26,16,14,0.94) 60%,rgba(15,11,10,0.96) 100%);}',
            '  .rpg-rep-mvp-tag{display:inline-block;padding:1px 7px;background:linear-gradient(180deg,#6b4e1e 0%,#3a280d 100%);border:1px solid #e0bc6c;color:#fff2c9;font-size:11px;font-weight:700;letter-spacing:0.4px;}',
            '  .rpg-rep-mvp-name{font-size:15px;font-weight:700;color:#fff6dc;margin-left:6px;text-shadow:0 1px 3px #000;}',
            '  .rpg-rep-meta{font-size:12px;color:#d6cbb4;display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
            '  .rpg-rep-meta strong{color:#f5d58c;}',
            '  .rpg-rep-meta .rpg-rep-dps{color:#9fd89b;}',
            '  .rpg-rep-newrec{background:linear-gradient(180deg,#991b1b 0%,#5f1010 100%);border:1px solid #f0a195;color:#fff2eb;font-size:10px;padding:1px 6px;font-weight:700;letter-spacing:0.5px;}',
            '  .rpg-rep-mech{padding:8px 11px;background:rgba(24,19,13,0.92);border:1px solid #8a6c37;border-left:3px solid #d4a84e;font-size:12px;color:#eed9a4;line-height:1.45;}',
            '  .rpg-rep-mech strong{color:#fff5d6;}',
            '  .rpg-rep-list{display:grid;gap:6px;max-height:42vh;overflow-y:auto;padding-right:2px;}',
            '  .rpg-rep-row{padding:8px 10px;background:linear-gradient(180deg,rgba(26,23,20,0.94) 0%,rgba(15,13,11,0.96) 100%);border:1px solid #594d3c;display:grid;gap:5px;box-shadow:inset 0 1px 0 rgba(255,244,218,0.06);}',
            '  .rpg-rep-row.is-mvp{border-color:#cfa24c;background:linear-gradient(180deg,rgba(48,37,20,0.92) 0%,rgba(20,16,11,0.96) 100%);box-shadow:inset 0 1px 0 rgba(255,236,178,0.16),0 0 8px rgba(207,162,76,0.16);}',
            '  .rpg-rep-row-head{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;}',
            '  .rpg-rep-row-name{font-weight:700;color:#efe5ce;}',
            '  .rpg-rep-row.is-mvp .rpg-rep-row-name{color:#ffe69b;}',
            '  .rpg-rep-row-dmg{color:#d8c49a;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;}',
            '  .rpg-rep-bar-track{height:6px;background:#0d0b09;border:1px solid #5c503e;overflow:hidden;box-shadow:inset 0 1px 2px rgba(0,0,0,0.9);}',
            '  .rpg-rep-bar-fill{height:100%;background:linear-gradient(90deg,#8d6738 0%,#c79f62 100%);}',
            '  .rpg-rep-row.is-mvp .rpg-rep-bar-fill{background:linear-gradient(90deg,#b88222 0%,#f6d06a 100%);}',
            '  .rpg-rep-row-stats{display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:#b2a68f;}',
            '  .rpg-rep-downed{color:#f0a398;font-weight:700;}',
            '  .rpg-rep-loot{padding:9px 11px;background:rgba(18,15,12,0.94);border:1px solid #6b593e;font-size:12px;color:#dfd4be;line-height:1.5;}',
            '  .rpg-rep-loot-drops{color:#f8d984;font-weight:700;}',
            '  .rpg-rep-grade{display:inline-flex;align-items:center;padding:2px 8px;border:1px solid currentColor;background:rgba(18,14,10,0.88);font-size:12px;font-weight:800;letter-spacing:0.6px;}',
            '  .rpg-rep-jackpot{padding:9px 12px;border:1px solid #f0abfc;background:linear-gradient(90deg,rgba(107,33,168,0.68) 0%,rgba(146,64,14,0.62) 55%,rgba(28,18,12,0.92) 100%);color:#fef08a;font-size:12.5px;font-weight:700;letter-spacing:0.5px;box-shadow:0 0 18px rgba(217,70,239,0.28);}',
            '  #rpg-frost-banner{display:none;pointer-events:none;margin-top:4px;padding:3px 8px;background:rgba(12,38,64,0.92);border:1px solid #38bdf8;border-radius:3px;color:#bae6fd;font-size:11px;font-weight:700;text-align:center;}',
            '  #rpg-tactical-bar{display:flex;gap:5px;margin-top:5px;pointer-events:auto;justify-content:center;}',
            '  .rpg-tac-btn{flex:1;min-width:0;padding:3px 5px;cursor:pointer;font-size:10.5px;font-weight:700;color:#efe5cf;background:linear-gradient(180deg,rgba(44,36,26,0.94) 0%,rgba(20,16,12,0.96) 100%);border:1px solid #8a734a;border-radius:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 2px #000;}',
            '  .rpg-tac-btn:hover{border-color:#f5d58c;filter:brightness(1.14);}',
            '  .rpg-tac-btn.is-active{border-color:#fde047;background:linear-gradient(180deg,rgba(120,82,20,0.95) 0%,rgba(68,44,10,0.96) 100%);color:#fef08a;box-shadow:0 0 8px rgba(250,204,21,0.35);}',
            '  .rpg-tac-btn.is-scatter{border-color:#38bdf8;background:linear-gradient(180deg,rgba(14,74,110,0.95) 0%,rgba(12,38,64,0.96) 100%);color:#bae6fd;box-shadow:0 0 8px rgba(56,189,248,0.35);}',
            '  .rpg-tac-btn.is-cd,.rpg-tac-btn:disabled{opacity:0.58;cursor:not-allowed;}',
            '  .rpg-rep-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:4px;padding-top:6px;border-top:1px solid #4d4131;}',
            '  .rpg-rep-btn{padding:7px 15px;cursor:pointer;font-size:12px;font-weight:700;letter-spacing:0.5px;color:#efe5cf;background:linear-gradient(180deg,#3d362c 0%,#211d18 100%);border:1px solid #96825f;text-shadow:0 1px 2px #000;}',
            '  .rpg-rep-btn:hover{filter:brightness(1.16);border-color:#ebd098;color:#fff7e0;}',
            '  .rpg-rep-btn.is-primary{background:linear-gradient(180deg,#6e5122 0%,#3c2a10 100%);border-color:#e8c477;color:#fff4d6;}',
            '  @media (max-width:640px){',
            '    #rpg-hall-body{padding:8px 10px !important;overflow-x:hidden;}',
            '    .rpg-hall-controls{padding:6px;gap:6px;}',
            '    .rpg-hall-diffs{flex:1 1 100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;}',
            '    .rpg-hall-diffs > button{white-space:normal;line-height:1.25;padding:5px 3px;font-size:10.5px;min-width:0;}',
            '    .rpg-hall-stage{grid-template-columns:minmax(0,1fr);}',
            '    .rpg-hall-roster{flex-direction:row;overflow-x:auto;max-width:100%;padding-bottom:4px;}',
            '    .rpg-hall-roster-item{min-width:162px;max-width:190px;flex-shrink:0;}',
            '    .rpg-hall-hero{min-width:0;max-width:100%;}',
            '    .rpg-hall-hero-art{height:132px;}',
            '    .rpg-hall-hero-head{max-width:92%;}',
            '    .rpg-hall-actions{grid-template-columns:1fr;gap:6px;}',
            '    .rpg-hall-act-primary,.rpg-hall-act-secondary{max-width:none;}',
            '  }',

            /* 寬螢幕（1320px 以上如 1440x900、1920x1080）：置中展開左右兩欄，中央雙龍橫樑嚴格維持 768x88 零拉扁 */
            '  @media (min-width:1320px){',
            '    #rpg-classic-dock{max-width:1320px;grid-template-columns:252px 768px 300px;}',
            '    #rpg-stat-gold{font-size:12px;letter-spacing:0;}',
            '  }',

            /* 高螢幕／大螢幕（1280x1080 等 >=940px 高、1920x1080 等）：精確 2.0x 原廠 406.img (640x125 -> 1280x250) 整數像素黃金比例！ */
            '  @media (min-width:1200px) and (min-height:940px), (min-width:1440px) and (min-height:860px){',
            '    #rpg-status-card,#rpg-right-frame{height:206px;}',
            '    #rpg-vitals-bar{height:88px;margin-bottom:-11px;}',
            '    #rpg-chat-shell{height:162px;padding-top:4px;}',
            '    #rpg-txt-hp,#rpg-txt-mp{font-size:12px;}',
            '    #rpg-combat-log{padding-top:3px;font-size:12px;}',
            '    .rpg-l1-lev-row{height:28px;}',
            '    .rpg-l1-cell{height:32px;padding-left:29px;}',
            '    .rpg-l1-med{width:32px;height:32px;}',
            '    .rpg-l1-slot-box{height:23px;}',
            '    .rpg-l1-cell-v{font-size:12px;}',
            '    .rpg-l1-align-bar{height:29px;padding-left:29px;}',
            '    .rpg-l1-align-well{height:24px;}',
            '    .rpg-l1-day-wrap{height:26px;}',
            '    .rpg-l1-day-bar{height:24px;}',
            '    #rpg-hotbar{padding:9px 9px 10px 9px;}',
            '    #rpg-hotbar .rpg-slot-btn{min-height:60px !important;}',
            '    #rpg-hotbar .rpg-slot-icon-box{width:50px !important;height:50px !important;}',
            '    #rpg-top-tools button.l1-ico-btn{height:38px !important;}',
            '    .rpg-l1-buff-ico{width:44px;height:44px;}',
            '    #rpg-party-panel,#rpg-minimap-box{bottom:248px;}',
            '    #rpg-toast{bottom:266px;}',
            '  }',

            '  @media (max-width:1199px){',
            '    #rpg-classic-dock{left:0;right:0;transform:none;max-width:none;grid-template-columns:210px minmax(300px,1fr) 280px;}',
            '    #rpg-status-card,#rpg-right-frame{height:168px;padding:4px;}',
            '    #rpg-vitals-bar{width:100%;height:auto;aspect-ratio:768 / 88;margin:0 0 -10px 0;}',
            '    #rpg-chat-shell{height:132px;padding-top:3px;}',
            '    .rpg-l1-cell{height:25px;padding-left:22px;}',
            '    .rpg-l1-med{width:24px;height:24px;}',
            '    #rpg-hotbar{padding:6px 6px 7px 6px;}',
            '    #rpg-hotbar .rpg-slot-btn{min-height:46px !important;}',
            '    #rpg-hotbar .rpg-slot-icon-box{width:36px !important;height:36px !important;}',
            '    #rpg-top-tools button.l1-ico-btn{height:28px !important;}',
            '    #rpg-party-panel,#rpg-minimap-box{bottom:206px;}',
            '    #rpg-boss-bar-wrap{top:10px !important;left:50% !important;right:auto !important;transform:translateX(-50%) !important;width:270px !important;}',
            '  }',
            '  @media (max-width:768px){',
            '    #rpg-classic-dock{left:0 !important;right:0 !important;transform:none !important;max-width:none !important;grid-template-columns:1fr !important;background:url("rpg/ui/l1_slate_tile.png?v=l1pak1998") repeat #1c1b1d !important;border-top:4px solid #8a6a38 !important;border-image:url("rpg/ui/l1_window_frame_thin_9slice_hd.png?v=l1hd2") 20 / 4px 0 0 0 repeat !important;padding:4px 5px 5px !important;gap:4px !important;}',
            '    #rpg-dock-left{order:1 !important;}',
            '    #rpg-dock-center{order:2 !important;}',
            '    #rpg-dock-right{order:3 !important;}',
            '    #rpg-status-card{height:auto !important;padding:4px 6px !important;}',
            '    #rpg-status-card .rpg-l1-stat-grid,#rpg-status-card .rpg-l1-day-wrap{display:none !important;}',
            '    #rpg-vitals-bar{width:100% !important;height:auto !important;aspect-ratio:768 / 88;margin:0 !important;}',
            '    #rpg-txt-hp,#rpg-txt-mp{font-size:10px !important;}',
            '    #rpg-chat-shell{display:none !important;}',
            '    #rpg-combat-log{display:none !important;position:fixed !important;left:8px !important;top:48px !important;bottom:auto !important;width:min(320px,calc(100vw - 16px)) !important;height:106px !important;background:url("rpg/ui/l1_chat_slate_tile_hd.png?v=l1hd3") repeat #36363e !important;border:5px solid #8a6a38 !important;border-image:url("rpg/ui/l1_window_frame_thin_9slice_hd.png?v=l1hd2") 20 / 5px repeat !important;z-index:19 !important;padding:6px 8px !important;}',
            '    .rpg-right-top-row{display:none !important;}',
            '    #rpg-right-frame{height:auto !important;padding:2px !important;}',
            '    #rpg-hotbar{padding:6px !important;}',
            '    #rpg-top-tools{display:flex !important;justify-content:flex-start !important;gap:3px !important;overflow-x:auto !important;flex-wrap:nowrap !important;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:2px 18px 2px 2px !important;-webkit-mask-image:linear-gradient(90deg,#000 0%,#000 calc(100% - 22px),transparent 100%);mask-image:linear-gradient(90deg,#000 0%,#000 calc(100% - 22px),transparent 100%);}',
            '    #rpg-top-tools button.l1-ico-btn{width:28px !important;height:30px !important;flex-shrink:0 !important;}',
            '    .rpg-l1-buff-ico{width:32px;height:32px;}',
            '    #rpg-minimap-box{top:124px !important;bottom:auto !important;right:6px !important;width:158px !important;padding:3px 4px !important;border-width:10px !important;border-image-width:10px !important;}',
            '    #rpg-minimap-box.is-parchment{width:202px !important;}',
            '    #rpg-minimap-canvas{width:130px !important;height:130px !important;}',
            '    #rpg-minimap-box.is-parchment #rpg-minimap-canvas{width:172px !important;height:180px !important;}',
            '    #rpg-boss-bar-wrap{top:46px !important;width:calc(100vw - 24px) !important;max-width:300px !important;padding:5px 8px !important;}',
            '    #rpg-mobile-drawer-btn{display:inline-flex !important;pointer-events:auto;position:absolute;left:8px;top:10px;bottom:auto;z-index:18;background:url("rpg/ui/l1_slate_tile_hd.png?v=l1hd3") repeat #222126;color:#f5ebd4;border:1px solid #c69a5c;border-radius:0;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;}',
            '    #mod-dev-console{top:10px !important;left:108px !important;bottom:auto !important;right:auto !important;}',
            '    #rpg-party-panel{display:none !important;left:8px !important;top:162px !important;bottom:auto !important;width:min(240px,calc(100vw - 16px)) !important;max-height:130px !important;border-width:10px !important;border-image-width:10px !important;}',
            '    #mod-rpg-hud[data-mobile-open="1"] #rpg-party-panel{display:block !important;}',
            '    #mod-rpg-hud[data-mobile-open="1"] #rpg-combat-log{display:block !important;}',
            '    #rpg-hotbar .rpg-slot-btn{height:42px !important;min-height:42px !important;}',
            '    #rpg-hotbar .rpg-slot-icon-box{width:34px !important;height:34px !important;}',
            '    #rpg-toast{top:96px !important;bottom:auto !important;max-width:calc(100vw - 24px);white-space:normal !important;text-align:center;}',
            '  }',
            '</style>',

            /* 上方中央 BOSS 威壓血條（遇王才顯現，平時上方完全清淨開闊） */
            '<div id="rpg-embedded-topbar" style="display:' + (embeddedClient ? 'flex' : 'none') + '">',
            '  <span id="rpg-etb-title" class="rpg-etb-title">' + mapData.title + '</span>',
            '  <button type="button" id="rpg-etb-hall" title="開啟 BOSS 討伐殿堂選王大舞台">選王</button>',
            '  <button type="button" id="rpg-etb-recall" title="使用回城卷軸返回安全入口 [H]">回村</button>',
            '  <button type="button" id="rpg-etb-morph" title="切換變身外觀">變身</button>',
            '  <button type="button" id="rpg-etb-party" title="顯示／隱藏同行隊伍面板">隊伍</button>',
            '  <button type="button" id="rpg-etb-mm" title="切換雷達與古羊皮紙戰術圖">雷達</button>',
            '  <button type="button" id="rpg-etb-quality" title="切換畫質模式">HD-2D</button>',
            '  <button type="button" id="rpg-etb-zoom" title="切換鏡頭倍率">1.25x</button>',
            '  <button type="button" id="rpg-etb-sync" title="切換正式存檔雙模式互通">副本</button>',
            '  <button type="button" id="rpg-etb-exit" class="is-exit" title="結算並切回經典放置模式">返回放置</button>',
            '</div>',
            '<div id="rpg-boss-bar-wrap" style="display:none;pointer-events:none;background:rgba(15,10,18,0.92);border:1px solid #ef4444;border-radius:4px;padding:6px 10px;color:#fef2f2;box-shadow:0 8px 24px rgba(0,0,0,0.75)">',
            '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;font-weight:700">',
            '    <span id="rpg-boss-name" style="color:#fde047">巴風特 Lv.28</span>',
            '    <span id="rpg-boss-tag" style="font-size:10px;background:#7f1d1d;color:#fecaca;border:1px solid #f87171;padding:1px 6px;border-radius:2px">挑戰版</span>',
            '  </div>',
            '  <div style="margin-top:4px;background:#1e293b;border-radius:2px;height:11px;position:relative;overflow:hidden">',
            '    <div id="rpg-boss-hp" style="height:100%;background:linear-gradient(90deg,#b91c1c,#f43f5e);width:100%;transition:width .08s"></div>',
            '    <span id="rpg-boss-hp-txt" style="position:absolute;inset:0;font-size:9px;line-height:11px;text-align:center;color:#fff;text-shadow:0 1px 2px #000"></span>',
            '  </div>',
            '  <div id="rpg-boss-cast-wrap" style="display:none;margin-top:4px">',
            '    <div id="rpg-boss-cast-label" style="font-size:10px;font-weight:700;color:#fca5a5;margin-bottom:2px">正在蓄力詠唱！請立即跑出紅圈閃避</div>',
            '    <div style="background:#3f1018;border-radius:2px;height:7px;overflow:hidden"><div id="rpg-boss-cast-bar" style="height:100%;background:linear-gradient(90deg,#f97316,#ef4444);width:0%"></div></div>',
            '  </div>',
            '  <div id="rpg-boss-stagger-wrap" style="display:none;margin-top:4px">',
            '    <div id="rpg-boss-stagger-label" style="font-size:10px;font-weight:700;color:#fde047;margin-bottom:2px">破綻爆發！全隊增傷 ×1.5</div>',
            '    <div style="background:#3b2b0a;border-radius:2px;height:7px;overflow:hidden"><div id="rpg-boss-stagger-bar" style="height:100%;background:linear-gradient(90deg,#f59e0b,#fef08a);width:100%"></div></div>',
            '  </div>',
            '  <div id="rpg-frost-banner">藥水霜化中：喝水恢復減半</div>',
            '  <div id="rpg-tactical-bar">',
            '    <button type="button" id="rpg-tac-tele" class="rpg-tac-btn" title="消耗瞬間移動卷軸短距閃招（無無敵幀，4 秒冷卻）[Q]">[Q] 瞬移</button>',
            '    <button type="button" id="rpg-tac-shield" class="rpg-tac-btn" title="施放職業專屬限時護盾（聖結界／反擊屏障／絕對屏障）[E]">[E] 護盾</button>',
            '    <button type="button" id="rpg-tac-scatter" class="rpg-tac-btn" title="命令同行夥伴立即散開躲避紅圈（再次按下歸位）[V]">[V] 散開</button>',
            '  </div>',
            '</div>',

            /* ⑧ 原廠右上角直排方形魔法狀態圖示列 + 精緻收合小耳翼 */
            '<div id="rpg-buff-dock">',
            '  <div id="rpg-buff-strip"></div>',
            '  <button id="rpg-buff-toggle" type="button" title="收合／展開右上角狀態列">&#9652;</button>',
            '</div>',

            /* 可開關之附屬浮窗：同行隊伍（左底上方）與古銅雷達（右底上方），預設收合以還原純淨戰場 */
            '<div id="rpg-party-panel" style="display:none">',
            '  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px">',
            '    <span style="font-size:11px;font-weight:700;color:#edd6a0;white-space:nowrap">同行隊伍</span>',
            '    <div style="display:flex;gap:4px;align-items:center">',
            '      <button id="rpg-btn-tactic" style="background:#1e293b;color:#fde68a;border:1px solid #ca8a04;border-radius:2px;padding:2px 6px;cursor:pointer;font-size:10px;font-weight:700;white-space:nowrap">圍攻</button>',
            '      <button id="rpg-btn-party" style="background:#0f172a;color:#bae6fd;border:1px solid #38bdf8;border-radius:2px;padding:2px 6px;cursor:pointer;font-size:10px;font-weight:700;white-space:nowrap">換隊</button>',
            '    </div>',
            '  </div>',
            '  <div id="rpg-party-list" style="display:grid;gap:4px;font-size:11px"></div>',
            '</div>',

            '<div id="rpg-minimap-box" style="display:none">',
            '  <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">',
            '    <span id="rpg-mm-title" style="font-size:11px;font-weight:700;color:#edd6a0;white-space:nowrap">雷達</span>',
            '    <span id="rpg-mm-coord" style="font-size:12px;color:#d6c08f">5, 5</span>',
            '    <div style="display:flex;gap:3px;align-items:center">',
            '      <button id="rpg-mm-mode" type="button" title="切換半透明雷達／經典古羊皮紙戰術圖">羊皮圖</button>',
            '      <button id="rpg-mm-toggle" type="button" title="收合／展開地圖" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:2px;padding:0 5px;cursor:pointer;font-size:10px;line-height:16px">—</button>',
            '    </div>',
            '  </div>',
            '  <div id="rpg-mm-body">',
            '    <canvas id="rpg-minimap-canvas" width="222" height="222" title="點擊地圖可直接導航移動" style="display:block;width:162px;height:162px;border-radius:1px;border:1px solid #756e64;cursor:pointer;margin-top:4px;background:#0d0c0d"></canvas>',
            '    <div id="rpg-mm-legend" style="display:flex;justify-content:space-between;font-size:9px;color:#b8b0a3;margin-top:4px;white-space:nowrap">',
            '      <span><span style="color:#38bdf8">●</span>你</span>',
            '      <span><span style="color:#4ade80">●</span>隊</span>',
            '      <span><span style="color:#ef4444">●</span>怪</span>',
            '      <span><span style="color:#facc15">●</span>王位</span>',
            '      <span><span style="color:#c084fc">●</span>傳點</span>',
            '    </div>',
            '  </div>',
            '</div>',

            /* ②～⑦ 1:1 復刻《天堂：經典版》冷銀鋼雙龍角一體式底座 */
            '<div id="rpg-classic-dock">',
            '  <div id="rpg-dock-left">',
            '    <div id="rpg-loc-bar">',
            '      <strong id="rpg-map-title">' + mapData.title + '</strong>',
            '      <span id="rpg-badge-mode">RPG v2.4.1 HD-2D</span>',
            '    </div>',
            '    <div id="rpg-status-card">',
            '      <div class="rpg-l1-lev-row">',
            '        <strong id="rpg-txt-lv" style="font-size:12px;color:#f5e5ba;letter-spacing:0.3px">LEV: 55</strong>',
            '        <span id="rpg-txt-exp" style="color:#eef2f7;font-size:12px">0.0000%</span>',
            '      </div>',
            '      <div class="rpg-l1-exp-track"><div id="rpg-bar-exp"></div></div>',
            '      <div class="rpg-l1-stat-grid">',
            '        <div class="rpg-l1-cell" title="防禦力 AC"><span class="rpg-l1-med m-ac" aria-hidden="true"></span><span class="rpg-l1-slot-box"><span id="rpg-stat-ac" class="rpg-l1-cell-v">-10</span></span></div>',
            '        <div class="rpg-l1-cell" title="剩餘紅水"><span class="rpg-l1-med m-pot" aria-hidden="true"></span><span class="rpg-l1-slot-box s-pot"><span id="rpg-stat-pots" class="rpg-l1-cell-v">99</span></span></div>',
            '        <div class="rpg-l1-cell" title="本場擊殺數"><span class="rpg-l1-med m-kill" aria-hidden="true"></span><span class="rpg-l1-slot-box s-kill"><span id="rpg-stat-kills" class="rpg-l1-cell-v">0</span></span></div>',
            '        <div class="rpg-l1-cell" title="持有金幣"><span class="rpg-l1-med m-gold" aria-hidden="true"></span><span class="rpg-l1-slot-box s-gold"><span id="rpg-stat-gold" class="rpg-l1-cell-v">0</span></span></div>',
            '      </div>',
            '      <div class="rpg-l1-align-bar" title="正義陣營與角色名稱">',
            '        <span class="rpg-l1-med m-law" aria-hidden="true"></span>',
            '        <div class="rpg-l1-align-well">',
            '          <span class="rpg-l1-lawful-img">Lawful</span>',
            '          <div id="rpg-hud-role" style="flex:1;min-width:0;text-align:right;font-size:11px;color:#e6f2ff;font-weight:600;text-shadow:0 1px 1px #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div>',
            '          <button id="rpg-btn-sandbox-lv" title="切換測試副本體驗等級（僅隔離練習有效）" style="display:' + ((options.syncLive || hallState.trialLabel) ? 'none' : 'inline-block') + ';background:#1e3a8a;color:#dbeafe;border:1px solid #93c5fd;border-radius:1px;padding:0 4px;cursor:pointer;font-size:9.5px;font-weight:700;white-space:nowrap;line-height:15px">Lv.55↻</button>',
            '        </div>',
            '      </div>',
            '      <div class="rpg-l1-day-wrap" title="亞丁晝夜星象">',
            '        <div class="rpg-l1-day-bar" aria-hidden="true"></div>',
            '      </div>',
            '      <div id="rpg-hud-stats" style="display:none"></div>',
            '    </div>',
            '  </div>',

            '  <div id="rpg-dock-center">',
            '    <div id="rpg-vitals-bar">',
            '      <div class="rpg-tube-slot hp-slot"><div id="rpg-bar-hp"></div><span id="rpg-txt-hp"></span></div>',
            '      <div class="rpg-tube-slot mp-slot"><div id="rpg-bar-mp"></div><span id="rpg-txt-mp"></span></div>',
            '      <div id="rpg-dragon-crest">' + DRAGON_BAR_FRAME_HTML + '</div>',
            '      <button id="rpg-dragon-pvp-btn" type="button" title="點擊魔龍頭：切換強攻／自動鎖王模式（發紅光即啟動）" aria-label="切換魔龍頭強攻模式"></button>',
            '    </div>',
            '    <div id="rpg-chat-shell">',
            '      <div id="rpg-chat-main">',
            '        <div id="rpg-combat-log"></div>',
            '        <div class="rpg-l1-scrollrail" aria-hidden="true">',
            '          <button id="rpg-chat-up" class="rpg-l1-sc-btn" type="button" tabindex="-1">&#9650;</button>',
            '          <div class="rpg-l1-sc-track"><div id="rpg-chat-spear" class="rpg-l1-sc-thumb"></div></div>',
            '          <button id="rpg-chat-dn" class="rpg-l1-sc-btn" type="button" tabindex="-1">&#9660;</button>',
            '        </div>',
            '      </div>',
            '      <div id="rpg-chat-input-bar">',
            '        <span class="rpg-l1-ime-tag" aria-hidden="true">中</span>',
            '        <div id="rpg-hud-target">目標：無（左鍵移動／Tab 切怪／Space 攻擊／1-0 技能／H 回安全區）</div>',
            '        <span class="rpg-l1-chat-up" aria-hidden="true"></span>',
            '      </div>',
            '    </div>',
            '  </div>',

            '  <div id="rpg-dock-right">',
            '    <div class="rpg-right-top-row">',
            '      <div class="rpg-l1-ftabs">',
            '        <button type="button" class="rpg-l1-ftab is-on" data-ftab="1" title="快捷列 F1（主力戰鬥）">F1</button>',
            '        <button type="button" class="rpg-l1-ftab" data-ftab="2" title="快捷列 F2（補給與自動強攻）">F2</button>',
            '        <button type="button" class="rpg-l1-ftab" data-ftab="3" title="快捷列 F3（隊伍號令與變身）">F3</button>',
            '        <button type="button" id="rpg-btn-bgm" class="rpg-l1-bgm-btn is-muted" title="背景音樂：靜音（點擊開啟 2D 討伐專屬曲目）" aria-label="切換背景音樂">BGM</button>',
            '      </div>',
            '      <div id="rpg-zone-flag" data-zone="safe">Safety zone</div>',
            '    </div>',
            '    <div id="rpg-right-frame">',
            '      <div id="rpg-hotbar"></div>',
            '      <div id="rpg-top-tools">',
            '        <button id="rpg-btn-boss-hall" class="l1-ico-btn" type="button" title="討伐殿堂（選王開戰）" aria-label="討伐殿堂"></button>',
            '        <button id="rpg-btn-recall" class="l1-ico-btn" type="button" title="回安全區 [H]" aria-label="回安全區"></button>',
            '        <button id="rpg-btn-morph" class="l1-ico-btn" type="button" title="切換變身外觀：' + (initialMorph || '本尊') + '" aria-label="切換變身外觀"></button>',
            '        <button id="rpg-btn-toggle-party" class="l1-ico-btn" type="button" title="同行隊伍面板" aria-label="同行隊伍"></button>',
            '        <button id="rpg-btn-toggle-mm" class="l1-ico-btn" type="button" title="雷達地圖／羊皮紙戰術圖" aria-label="雷達地圖"></button>',
            '        <button id="rpg-btn-quality" class="l1-ico-btn" type="button" title="' + (QUALITY_LABELS[initialQuality] || QUALITY_LABELS.hd2d) + '" aria-label="切換畫質"></button>',
            '        <button id="rpg-btn-sync" class="l1-ico-btn" type="button" title="測試副本（點擊切換正式互通）" aria-label="切換正式互通"></button>',
            '        <button id="rpg-btn-sfx" class="l1-ico-btn is-muted" type="button" title="靜音（點擊開啟戰鬥音效）" aria-label="切換戰鬥音效"></button>',
            '        <button id="rpg-btn-reset-cam" class="l1-ico-btn" type="button" title="切換鏡頭倍率（' + ((mapData && mapData.isBossHall) ? 1.25 : 1.0).toFixed(2) + 'x）" aria-label="切換鏡頭倍率"></button>',
            '        <button id="rpg-btn-exit" class="l1-ico-btn" type="button" title="結束選單（重戰／返回放置）" aria-label="結束選單"></button>',
            '      </div>',
            '    </div>',
            '  </div>',
            '</div>',

            '<div id="rpg-l1-tooltip" role="tooltip"></div>',
            '<button id="rpg-mobile-drawer-btn" title="展開／收合隊伍與戰鬥日誌">隊伍／日誌</button>',
            '<div id="rpg-toast"></div>',
            '<div id="rpg-exit-modal">',
            '  <div id="rpg-exit-card">',
            '    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid #6b6459">',
            '      <strong style="font-size:14px;color:#f3e5c2;letter-spacing:0.6px">離開／討伐選項</strong>',
            '      <button id="rpg-exit-close" class="rpg-l1-close-ear" type="button">Close</button>',
            '    </div>',
            '    <div style="display:grid;gap:8px">',
            '      <button id="rpg-exit-retry" class="rpg-exit-btn is-primary" type="button"><img src="rpg/ui/l1_btn_restart_hd.png?v=l1hd3" alt=""><span>重新挑戰本王</span></button>',
            '      <button id="rpg-exit-idle" class="rpg-exit-btn is-danger" type="button"><img src="rpg/ui/l1_btn_quit_hd.png?v=l1hd3" alt=""><span>切回經典放置模式</span></button>',
            '      <button id="rpg-exit-cancel" class="rpg-exit-btn" type="button"><img src="rpg/ui/l1_btn_cancel_hd.png?v=l1hd3" alt=""><span>取消返回戰場</span></button>',
            '    </div>',
            '  </div>',
            '</div>',
            '<div id="rpg-death-banner" style="display:none;pointer-events:auto;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(15,23,42,0.95);border:2px solid #ef4444;border-radius:12px;padding:18px 28px;text-align:center;color:#fecaca;box-shadow:0 12px 36px rgba(0,0,0,0.8)">',
            '  <div style="font-size:18px;font-weight:700;margin-bottom:8px">角色陣亡</div>',
            '  <div id="rpg-death-msg" style="font-size:12px;color:#cbd5e1;margin-bottom:14px"></div>',
            '  <button id="rpg-btn-revive" style="background:#0284c7;color:#fff;border:1px solid #38bdf8;border-radius:8px;padding:8px 18px;cursor:pointer;font-weight:700">返回安全入口復活</button>',
            '</div>',
            '<div id="rpg-boss-hall-modal" style="display:none;pointer-events:auto;position:absolute;inset:0;z-index:22;background:rgba(2,6,23,0.78);backdrop-filter:blur(4px);align-items:center;justify-content:center;padding:12px;box-sizing:border-box">',
            '  <div style="background:#0f172a;border:1px solid #475569;border-radius:0;width:min(920px,95vw);max-height:calc(100% - 8px);display:flex;flex-direction:column;color:#f1f5f9;box-shadow:0 20px 50px rgba(0,0,0,0.8);box-sizing:border-box">',
            '    <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid #1e293b">',
            '      <strong style="font-size:16px;color:#fde68a;letter-spacing:0.8px">BOSS 討伐殿堂</strong>',
            '      <button id="rpg-hall-close" class="rpg-l1-close-ear" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:0;padding:4px 10px;cursor:pointer;font-size:12px">Close</button>',
            '    </div>',
            '    <div id="rpg-hall-body" style="padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:10px"></div>',
            '  </div>',
            '</div>',
            '<div id="rpg-battle-report-modal" style="display:none;pointer-events:auto;position:absolute;inset:0;z-index:24;background:rgba(2,6,23,0.82);backdrop-filter:blur(4px);align-items:center;justify-content:center;padding:16px;box-sizing:border-box">',
            '  <div style="background:#0f172a;border:1px solid #ca8a04;border-radius:0;width:min(700px,96vw);max-height:calc(100% - 8px);display:flex;flex-direction:column;color:#f1f5f9;box-shadow:0 22px 54px rgba(0,0,0,0.85);box-sizing:border-box">',
            '    <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid #1e293b">',
            '      <strong id="rpg-report-title" style="font-size:15px;color:#fde047">討伐戰報結算</strong>',
            '      <button id="rpg-report-close" class="rpg-l1-close-ear" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:0;padding:4px 10px;cursor:pointer;font-size:12px">Close</button>',
            '    </div>',
            '    <div id="rpg-report-body" style="padding:14px 16px;overflow-y:auto;display:grid;gap:10px"></div>',
            '  </div>',
            '</div>'
        ].join('');
        host.appendChild(hudLayer);

        var bootLoaderEl = document.createElement('div');
        bootLoaderEl.id = 'rpg-boot-loader';
        bootLoaderEl.style.cssText = 'position:absolute;inset:0;z-index:25;background:rgba(7,11,20,0.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:#f8fafc;transition:opacity .18s;pointer-events:auto;';
        bootLoaderEl.innerHTML = [
            '<div style="font-size:16px;font-weight:700;letter-spacing:0.5px;color:#fde68a">正在準備 2D 討伐殿堂…</div>',
            '<div style="width:240px;height:10px;background:#1e293b;border:1px solid #334155;border-radius:999px;overflow:hidden">',
            '  <div id="rpg-boot-bar" style="width:8%;height:100%;background:linear-gradient(90deg,#0284c7,#38bdf8,#facc15);transition:width .08s linear"></div>',
            '</div>',
            '<div id="rpg-boot-pct" style="font-size:12px;color:#93c5fd;font-family:ui-monospace,Consolas,monospace">0%</div>'
        ].join('');
        host.appendChild(bootLoaderEl);
        var bootBarEl = bootLoaderEl.querySelector('#rpg-boot-bar');
        var bootPctEl = bootLoaderEl.querySelector('#rpg-boot-pct');

        if (embeddedClient && stageMountEl) {
            stageMountEl.appendChild(host);
        } else {
            document.body.appendChild(host);
        }
        await new Promise(function (resolve) {
            if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { resolve(); });
            else setTimeout(resolve, 0);
        });

        var idleWasRunning = false;
        if (modeCtrl && typeof modeCtrl.enterRpg === 'function') {
            var mcRes = await modeCtrl.enterRpg({
                embedded: embeddedClient,
                bossId: mapData && mapData.isBossHall ? (mapData.bossId || 'blackelder') : 'town_talking'
            });
            if (mcRes && !mcRes.ok) {
                if (host && host.parentNode) host.parentNode.removeChild(host);
                return mcRes;
            }
            idleWasRunning = !!(mcRes && mcRes.idleWasRunning);
        } else {
            if (runtime) {
                var st = runtime.getStatus();
                if (!st.isWriter) await runtime.acquireWriterLock();
            }
            if (runtime) {
                var sw = await runtime.switchMode(runtime.MODES.RPG, {
                    onExit: function () {
                        try {
                            idleWasRunning = !!(typeof state !== 'undefined' && state && state.running);
                            if (typeof stopGameTimers === 'function') stopGameTimers();
                        } catch (e) {}
                    },
                    onRollback: function () {
                        try {
                            if (idleWasRunning && typeof startGameTimers === 'function') startGameTimers();
                        } catch (e) {}
                    }
                });
                if (!sw.ok) {
                    if (host && host.parentNode) host.parentNode.removeChild(host);
                    return sw;
                }
            }
        }

        var PhaserLib;
        try {
            await ensureL1PixelFont();
            PhaserLib = await ensurePhaserLoaded();
        } catch (err) {
            if (host && host.parentNode) host.parentNode.removeChild(host);
            if (modeCtrl && typeof modeCtrl.exitRpg === 'function') {
                await modeCtrl.exitRpg({ idleWasRunning: idleWasRunning });
            } else if (runtime) {
                await runtime.switchMode(runtime.MODES.IDLE, {
                    onEnter: function () {
                        if (idleWasRunning && typeof startGameTimers === 'function') startGameTimers();
                    }
                });
            }
            return { ok: false, reason: String(err && err.message || err) };
        }

        var initialSeed = options.seed != null
            ? options.seed
            : (((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 20261128);
        var engine = combatApi.createCombatEngine({
            map: mapData,
            iso: iso,
            runtime: runtime,
            seed: initialSeed,
            playerStats: preset,
            bossHallConfig: mapData.isBossHall ? {
                bossId: hallState.selectedBossId,
                difficulty: hallState.selectedDifficulty,
                formalMode: hallState.formalEntry
            } : null
        });
        engine.spawnMobs(options.mobCount || 12);

        // 本尊單人進場時也保留空隊伍。測試小隊只給沙盒。
        var liveCompList = readCompanionsFromPlayer();
        var initialPartyPreset = hasLiveRole ? 'live_party' : (options.partyPreset || 'royal_duo');
        var initialCompList = hasLiveRole ? liveCompList : buildPresetCompanions(initialPartyPreset, engine.player.lv);
        if (engine.setCompanions) engine.setCompanions(initialCompList);

        var saveBridge = root.MOD_SAVE_BRIDGE
            ? root.MOD_SAVE_BRIDGE.createSaveBridge({ runtime: runtime, snapshots: root.MOD_SNAPSHOTS })
            : null;
        if (options.syncLive && saveBridge) {
            await saveBridge.enableLiveSync({ skipSnapshot: !!options.skipSnapshot });
        }

        var mapTitleEl = hudLayer.querySelector('#rpg-map-title');
        var badgeModeEl = hudLayer.querySelector('#rpg-badge-mode');
        var bossHallBtnEl = hudLayer.querySelector('#rpg-btn-boss-hall');
        var bossHallModalEl = hudLayer.querySelector('#rpg-boss-hall-modal');
        var bossHallBodyEl = hudLayer.querySelector('#rpg-hall-body');
        var battleReportModalEl = hudLayer.querySelector('#rpg-battle-report-modal');
        var battleReportTitleEl = hudLayer.querySelector('#rpg-report-title');
        var battleReportBodyEl = hudLayer.querySelector('#rpg-report-body');
        var morphBtnEl = hudLayer.querySelector('#rpg-btn-morph');
        var hpBarEl = hudLayer.querySelector('#rpg-bar-hp');
        var hpTxtEl = hudLayer.querySelector('#rpg-txt-hp');
        var mpBarEl = hudLayer.querySelector('#rpg-bar-mp');
        var mpTxtEl = hudLayer.querySelector('#rpg-txt-mp');
        var expBarEl = hudLayer.querySelector('#rpg-bar-exp');
        var lvTxtEl = hudLayer.querySelector('#rpg-txt-lv');
        var expTxtEl = hudLayer.querySelector('#rpg-txt-exp');
        var statAcEl = hudLayer.querySelector('#rpg-stat-ac');
        var statPotsEl = hudLayer.querySelector('#rpg-stat-pots');
        var statKillsEl = hudLayer.querySelector('#rpg-stat-kills');
        var statGoldEl = hudLayer.querySelector('#rpg-stat-gold');
        var zoneFlagEl = hudLayer.querySelector('#rpg-zone-flag');
        var togglePartyBtnEl = hudLayer.querySelector('#rpg-btn-toggle-party');
        var toggleMmBtnEl = hudLayer.querySelector('#rpg-btn-toggle-mm');
        var buffToggleBtnEl = hudLayer.querySelector('#rpg-buff-toggle');
        var roleEl = hudLayer.querySelector('#rpg-hud-role');
        var sandboxLvBtnEl = hudLayer.querySelector('#rpg-btn-sandbox-lv');
        var statsEl = hudLayer.querySelector('#rpg-hud-stats');
        var targetEl = hudLayer.querySelector('#rpg-hud-target');
        var logEl = hudLayer.querySelector('#rpg-combat-log');
        var toastEl = hudLayer.querySelector('#rpg-toast');
        var hotbarEl = (embeddedClient && root.L1_DOCK && typeof root.L1_DOCK.getHotbarElement === 'function' && root.L1_DOCK.getHotbarElement()) || hudLayer.querySelector('#rpg-hotbar');
        var etbTitleEl = hudLayer.querySelector('#rpg-etb-title');
        var etbHallBtnEl = hudLayer.querySelector('#rpg-etb-hall');
        var etbRecallBtnEl = hudLayer.querySelector('#rpg-etb-recall');
        var etbMorphBtnEl = hudLayer.querySelector('#rpg-etb-morph');
        var etbPartyBtnEl = hudLayer.querySelector('#rpg-etb-party');
        var etbMmBtnEl = hudLayer.querySelector('#rpg-etb-mm');
        var etbQualityBtnEl = hudLayer.querySelector('#rpg-etb-quality');
        var etbZoomBtnEl = hudLayer.querySelector('#rpg-etb-zoom');
        var etbSyncBtnEl = hudLayer.querySelector('#rpg-etb-sync');
        var etbExitBtnEl = hudLayer.querySelector('#rpg-etb-exit');
        var deathBannerEl = hudLayer.querySelector('#rpg-death-banner');
        var deathMsgEl = hudLayer.querySelector('#rpg-death-msg');
        var syncBtnEl = hudLayer.querySelector('#rpg-btn-sync');
        var recallBtnEl = hudLayer.querySelector('#rpg-btn-recall');
        var buffStripEl = hudLayer.querySelector('#rpg-buff-strip');
        var partyPanelEl = hudLayer.querySelector('#rpg-party-panel');
        var partyListEl = hudLayer.querySelector('#rpg-party-list');
        var tacticBtnEl = hudLayer.querySelector('#rpg-btn-tactic');
        var partyBtnEl = hudLayer.querySelector('#rpg-btn-party');
        var bossBarWrapEl = hudLayer.querySelector('#rpg-boss-bar-wrap');
        var bossNameEl = hudLayer.querySelector('#rpg-boss-name');
        var bossTagEl = hudLayer.querySelector('#rpg-boss-tag');
        var bossHpEl = hudLayer.querySelector('#rpg-boss-hp');
        var bossHpTxtEl = hudLayer.querySelector('#rpg-boss-hp-txt');
        var bossCastWrapEl = hudLayer.querySelector('#rpg-boss-cast-wrap');
        var bossCastLabelEl = hudLayer.querySelector('#rpg-boss-cast-label');
        var bossCastBarEl = hudLayer.querySelector('#rpg-boss-cast-bar');
        var bossStaggerWrapEl = hudLayer.querySelector('#rpg-boss-stagger-wrap');
        var bossStaggerLabelEl = hudLayer.querySelector('#rpg-boss-stagger-label');
        var bossStaggerBarEl = hudLayer.querySelector('#rpg-boss-stagger-bar');
        var frostBannerEl = hudLayer.querySelector('#rpg-frost-banner');
        var tacBarEl = hudLayer.querySelector('#rpg-tactical-bar');
        var tacTeleBtnEl = hudLayer.querySelector('#rpg-tac-tele');
        var tacShieldBtnEl = hudLayer.querySelector('#rpg-tac-shield');
        var tacScatterBtnEl = hudLayer.querySelector('#rpg-tac-scatter');
        var lastFormalCommitOk = true;
        var sfxBtnEl = hudLayer.querySelector('#rpg-btn-sfx');
        var bgmBtnEl = hudLayer.querySelector('#rpg-btn-bgm');
        if (options.syncLive && engine.setLiveSyncMode) engine.setLiveSyncMode(true);
        var qualityBtnEl = hudLayer.querySelector('#rpg-btn-quality');
        var mmBoxEl = hudLayer.querySelector('#rpg-minimap-box');
        var mmBodyEl = hudLayer.querySelector('#rpg-mm-body');
        var mmTitleEl = hudLayer.querySelector('#rpg-mm-title');
        var mmCoordEl = hudLayer.querySelector('#rpg-mm-coord');
        var mmModeEl = hudLayer.querySelector('#rpg-mm-mode');
        var mmToggleEl = hudLayer.querySelector('#rpg-mm-toggle');
        var mmCanvas = hudLayer.querySelector('#rpg-minimap-canvas');
        var mmCtx = mmCanvas ? mmCanvas.getContext('2d') : null;
        var chatSpearEl = hudLayer.querySelector('#rpg-chat-spear');
        var l1TooltipEl = hudLayer.querySelector('#rpg-l1-tooltip');
        var exitModalEl = hudLayer.querySelector('#rpg-exit-modal');
        var exitRetryBtnEl = hudLayer.querySelector('#rpg-exit-retry');
        var exitIdleBtnEl = hudLayer.querySelector('#rpg-exit-idle');
        var exitCancelBtnEl = hudLayer.querySelector('#rpg-exit-cancel');
        var exitCloseBtnEl = hudLayer.querySelector('#rpg-exit-close');

        // 原廠黑底細白框懸停提示氣泡（Classic Tooltip）統一代理，完全取代瀏覽器白底原生 title
        var activeTipTarget = null;
        function hideClassicTooltip() {
            if (activeTipTarget) {
                var savedNative = activeTipTarget.getAttribute('data-l1-native-title');
                if (savedNative !== null && !activeTipTarget.getAttribute('title')) {
                    activeTipTarget.setAttribute('title', savedNative);
                }
                activeTipTarget.removeAttribute('data-l1-native-title');
                activeTipTarget = null;
            }
            if (l1TooltipEl) l1TooltipEl.style.display = 'none';
        }
        function showClassicTooltipFor(el) {
            if (!l1TooltipEl || !el) return;
            var tipText = el.getAttribute('data-l1-tip') || el.getAttribute('title') || el.getAttribute('data-l1-native-title') || '';
            if (!tipText) { hideClassicTooltip(); return; }
            if (activeTipTarget && activeTipTarget !== el) hideClassicTooltip();
            activeTipTarget = el;
            if (el.hasAttribute('title')) {
                el.setAttribute('data-l1-native-title', el.getAttribute('title'));
                el.removeAttribute('title');
            }
            l1TooltipEl.textContent = tipText;
            l1TooltipEl.style.display = 'block';
            var hRect = hudLayer.getBoundingClientRect();
            var tRect = el.getBoundingClientRect();
            var tipW = l1TooltipEl.offsetWidth || 90;
            var tipH = l1TooltipEl.offsetHeight || 24;
            var left = (tRect.left - hRect.left) + (tRect.width - tipW) * 0.5;
            var top = (tRect.top - hRect.top) - tipH - 6;
            if (top < 6) top = (tRect.bottom - hRect.top) + 6;
            left = Math.max(6, Math.min(Math.max(6, hRect.width - tipW - 6), left));
            l1TooltipEl.style.left = Math.round(left) + 'px';
            l1TooltipEl.style.top = Math.round(top) + 'px';
        }
        var TIP_SELECTOR = '.rpg-slot-btn, #rpg-top-tools .l1-ico-btn, .rpg-l1-cell, .rpg-l1-align-bar, .rpg-l1-day-wrap, #rpg-dragon-pvp-btn, .rpg-l1-ftab, .rpg-l1-buff-ico, #rpg-buff-toggle, #rpg-mm-mode, #rpg-mm-toggle, #rpg-btn-sandbox-lv';
        hudLayer.addEventListener('mouseover', function (ev) {
            var tgt = ev.target && ev.target.closest ? ev.target.closest(TIP_SELECTOR) : null;
            if (tgt) showClassicTooltipFor(tgt);
            else if (activeTipTarget) hideClassicTooltip();
        });
        hudLayer.addEventListener('mouseout', function (ev) {
            if (!activeTipTarget) return;
            var rel = ev.relatedTarget;
            if (rel && activeTipTarget.contains && activeTipTarget.contains(rel)) return;
            hideClassicTooltip();
        });
        hudLayer.addEventListener('mousedown', function () {
            hideClassicTooltip();
        });

        function syncChatSpear() {
            if (!chatSpearEl || !logEl) return;
            var maxScroll = Math.max(0, logEl.scrollHeight - logEl.clientHeight);
            if (maxScroll <= 2) {
                chatSpearEl.style.transform = 'translateY(0px)';
                return;
            }
            var ratio = Math.max(0, Math.min(1, logEl.scrollTop / maxScroll));
            var trackH = chatSpearEl.parentNode ? chatSpearEl.parentNode.clientHeight : 100;
            var spearH = chatSpearEl.clientHeight || 80;
            var travel = Math.max(0, trackH - spearH);
            chatSpearEl.style.transform = 'translateY(' + Math.round((ratio - 0.5) * travel) + 'px)';
        }
        if (logEl) {
            logEl.addEventListener('scroll', syncChatSpear, { passive: true });
        }

        var mobileDrawerBtnEl = hudLayer.querySelector('#rpg-mobile-drawer-btn');
        if (mobileDrawerBtnEl) {
            mobileDrawerBtnEl.addEventListener('click', function () {
                this.blur();
                var opened = hudLayer.getAttribute('data-mobile-open') === '1';
                hudLayer.setAttribute('data-mobile-open', opened ? '0' : '1');
                mobileDrawerBtnEl.textContent = opened ? '隊伍／日誌' : '收合隊伍／日誌';
            });
        }
        if (togglePartyBtnEl && partyPanelEl) {
            togglePartyBtnEl.addEventListener('click', function () {
                this.blur();
                var show = partyPanelEl.style.display === 'none';
                partyPanelEl.style.display = show ? 'block' : 'none';
                togglePartyBtnEl.classList.toggle('is-active', show);
            });
        }
        function setMinimapMode(nextMode) {
            ui.minimapMode = nextMode === 'parchment' ? 'parchment' : 'radar';
            var isParch = ui.minimapMode === 'parchment';
            if (mmBoxEl) mmBoxEl.classList.toggle('is-parchment', isParch);
            if (mmTitleEl) mmTitleEl.textContent = isParch ? '戰術羊皮圖' : '雷達';
            if (mmModeEl) {
                mmModeEl.textContent = isParch ? '雷達' : '羊皮圖';
                mmModeEl.classList.toggle('is-on', isParch);
                mmModeEl.setAttribute('title', isParch ? '切回半透明雷達' : '切換經典古羊皮紙副本戰術圖');
            }
            bakeMinimapBase();
            renderMinimap();
        }
        if (toggleMmBtnEl && mmBoxEl) {
            toggleMmBtnEl.addEventListener('click', function () {
                this.blur();
                if (mmBoxEl.style.display === 'none') {
                    mmBoxEl.style.display = 'block';
                    setMinimapMode('radar');
                    toggleMmBtnEl.classList.add('is-active');
                } else if (ui.minimapMode === 'radar') {
                    setMinimapMode('parchment');
                    toggleMmBtnEl.classList.add('is-active');
                    showToast('已切換經典古羊皮紙副本戰術圖', '#f3e5c2');
                } else {
                    mmBoxEl.style.display = 'none';
                    toggleMmBtnEl.classList.remove('is-active');
                }
            });
        }
        if (mmModeEl) {
            mmModeEl.addEventListener('click', function () {
                this.blur();
                setMinimapMode(ui.minimapMode === 'parchment' ? 'radar' : 'parchment');
            });
        }
        if (buffToggleBtnEl && buffStripEl) {
            buffToggleBtnEl.addEventListener('click', function () {
                this.blur();
                var hidden = buffStripEl.style.display === 'none';
                buffStripEl.style.display = hidden ? 'flex' : 'none';
                buffToggleBtnEl.innerHTML = hidden ? '&#9652;' : '&#9662;';
            });
        }
        var mmBaseCanvas = document.createElement('canvas');
        mmBaseCanvas.width = 222;
        mmBaseCanvas.height = 222;
        var mmBaseCtx = mmBaseCanvas.getContext('2d');

        var ui = {
            quality: initialQuality, // 'hd2d' | 'classic' | 'powersave'
            appearance: { avatar: avatarName, wpnKey: initialWpnKey, morph: initialMorph },
            partyPreset: initialPartyPreset,
            hotbarPage: 1, // 原廠三頁快捷列：1 (F1 主力戰鬥) | 2 (F2 補給與強攻) | 3 (F3 隊伍號令與變身)
            minimapMode: 'radar', // 'radar' | 'parchment'
            zoom: (mapData && mapData.isBossHall) ? 1.25 : 1.0,
            manualZoomLocked: false,
            lockOpeningFocus: !!(mapData && mapData.isBossHall),
            openingCamBlend: (mapData && mapData.isBossHall) ? 1.0 : 0,
            sfxEnabled: options.sfxEnabled !== undefined
                ? (options.sfxEnabled === true)
                : !!(root.L1_AUDIO && typeof root.L1_AUDIO.getSfxState === 'function' && root.L1_AUDIO.getSfxState().on),
            bgmEnabled: options.bgmEnabled !== undefined
                ? (options.bgmEnabled === true)
                : !!(root.L1_AUDIO && typeof root.L1_AUDIO.getBgmState === 'function' && root.L1_AUDIO.getBgmState().on),
            minimapCollapsed: false,
            hoverTile: null,
            hoverMobUid: null,
            mouseHoldMove: false,
            mouseHoldActive: false,
            mouseDownTime: 0,
            mouseHoldTimer: 0,
            lastKbVecKey: '0,0',
            toastTimer: null,
            debugFlags: { showGrid: false, showCollision: false, showPath: false, showAnchors: false, showTopDown: false },
            frameIntervals: [],
            lastFrameTime: 0,
            perf: { fps: 60, p50: 16.7, p95: 16.7 },
            ready: false,
            playerAnimTimer: 0,
            playerFrameIdx: 0,
            playerAttackAnimTtl: 0,
            playerSkillAnimTtl: 0,
            playerSkillAnimDur: 0.46,
            playerHurtTtl: 0,
            playerLastMorphRight: true,
            playerRecoilX: 0,
            playerRecoilY: 0,
            playerWalkBobPhase: 0,
            renderWalkDist: 0,
            prevRenderX: null,
            prevRenderY: null,
            gridWalkDist: 0,
            prevGridU: null,
            prevGridV: null,
            portalCooldownSec: 0
        };

        function showToast(text, color) {
            if (!toastEl) return;
            toastEl.textContent = text;
            toastEl.style.color = color || '#f8fafc';
            toastEl.style.borderColor = color || '#475569';
            toastEl.style.opacity = '1';
            if (ui.toastTimer) clearTimeout(ui.toastTimer);
            ui.toastTimer = setTimeout(function () {
                if (toastEl) toastEl.style.opacity = '0';
            }, 1350);
        }

        function resolveHotbarIconSrc(skId) {
            // 所有畫質模式一律使用原廠圖示（不再混用 AI 高清圖示與自製 SVG）
            if (skId === 'act_auto') return 'rpg/ui/l1_icon_autocombat.png?v=l1pak1998';
            if (skId === 'item_red_pot') {
                var pPotId = (engine && engine.player && engine.player.potId) || 'potion_heal';
                if (pPotId === 'potion_ult') return 'assets/icons/items/白色藥水.png';
                if (pPotId === 'potion_strong') return 'assets/icons/items/橙色藥水.png';
                return 'assets/icons/items/紅色藥水.png';
            }
            if (skId === 'item_speed_pot') {
                var pCls = (engine && engine.player && engine.player.cls) || 'royal';
                if (pCls === 'elf') return 'assets/icons/items/精靈餅乾.png';
                if (pCls === 'mage' || pCls === 'illusion') return 'assets/icons/items/慎重藥水.png';
                if (pCls === 'dark') return 'assets/icons/skills/行走加速.png';
                return 'assets/icons/items/勇敢藥水.png';
            }
            return CLASSIC_HOTBAR_ICONS[skId] || 'assets/icons/weapons/長劍.png';
        }

        var hotbarBtns = {};
        var hotbarFSlots = {}; // 'F5'..'F12' -> { btn, entry }
        var FKEY_LABELS = ['F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'];
        var ACTION_HOTBAR_ICONS = {
            recall: 'assets/icons/items/瞬間移動卷軸.png',
            cycle_tactic: 'assets/icons/skills/勇猛意志.png',
            cycle_party: 'assets/icons/skills/呼喚盟友.png',
            cycle_morph: 'assets/icons/items/變形卷軸.png',
            open_hall: 'assets/icons/skills/衝擊之暈.png',
            toggle_parchment: 'assets/icons/items/傲慢之塔傳送符(11F).png'
        };

        function resolveActionIconSrc(actionId) {
            return ACTION_HOTBAR_ICONS[actionId] || 'assets/icons/weapons/長劍.png';
        }

        function getActiveHotbarPageEntries() {
            var list = (engine.getHotbarSkills ? engine.getHotbarSkills() : combatApi.HOTBAR_SKILLS);
            var bySlot = {};
            for (var si = 0; si < list.length; si++) bySlot[list[si].slot] = list[si];
            var pNum = ui.hotbarPage || 1;
            var raw;
            if (pNum === 2) {
                // F2 頁：範圍法術、雙藥水、光環、回城、魔龍強攻 + 兩格原廠空槽（F11/F12 襯線浮水印）
                raw = [
                    { kind: 'skill', slot: 3 },
                    { kind: 'skill', slot: 8 },
                    { kind: 'skill', slot: 9 },
                    { kind: 'skill', slot: 7 },
                    { kind: 'action', actionId: 'recall', name: '回城卷軸', keyHint: 'H', icon: '卷' },
                    { kind: 'skill', slot: 10 },
                    { kind: 'empty' },
                    { kind: 'empty' }
                ];
            } else if (pNum === 3) {
                // F3 頁：隊伍戰術、編隊、變身、討伐殿堂、羊皮紙地圖、魔龍強攻 + 兩格原廠空槽
                raw = [
                    { kind: 'action', actionId: 'cycle_tactic', name: '切換隊伍戰術', keyHint: 'F5', icon: '陣' },
                    { kind: 'action', actionId: 'cycle_party', name: '切換同行編隊', keyHint: 'F6', icon: '隊' },
                    { kind: 'action', actionId: 'cycle_morph', name: '切換變身外觀', keyHint: 'F7', icon: '變' },
                    { kind: 'action', actionId: 'open_hall', name: '討伐殿堂選王', keyHint: 'F8', icon: '殿' },
                    { kind: 'action', actionId: 'toggle_parchment', name: '古羊皮紙戰術圖', keyHint: 'F9', icon: '圖' },
                    { kind: 'skill', slot: 10 },
                    { kind: 'empty' },
                    { kind: 'empty' }
                ];
            } else {
                // F1 頁（預設 2×4 主力戰鬥）：普攻、遠攻、治癒、精準/核心技、斷招必殺、職業光環、紅水、綠水＋勇水
                raw = [
                    { kind: 'skill', slot: 1 },
                    { kind: 'skill', slot: 2 },
                    { kind: 'skill', slot: 4 },
                    { kind: 'skill', slot: 5 },
                    { kind: 'skill', slot: 6 },
                    { kind: 'skill', slot: 7 },
                    { kind: 'skill', slot: 8 },
                    { kind: 'skill', slot: 9 }
                ];
            }
            return raw.map(function (ent, idx) {
                var fKey = FKEY_LABELS[idx];
                if (ent.kind === 'skill') {
                    var sk = bySlot[ent.slot] || null;
                    if (!sk) return { kind: 'empty', fKey: fKey };
                    return { kind: 'skill', fKey: fKey, slot: sk.slot, skill: sk };
                }
                return Object.assign({ fKey: fKey }, ent);
            });
        }

        function triggerHotbarAction(actionId) {
            if (actionId === 'recall') return triggerRecallHome();
            if (actionId === 'cycle_tactic') {
                return cycleHallTacticManualOrAuto();
            }
            if (actionId === 'cycle_party') return applyCompanionPreset();
            if (actionId === 'cycle_morph') {
                var idx = MORPH_PRESETS.indexOf(ui.appearance.morph);
                return setAppearance({ morph: MORPH_PRESETS[(idx + 1) % MORPH_PRESETS.length] });
            }
            if (actionId === 'open_hall') { openBossHallModal(); return { ok: true }; }
            if (actionId === 'toggle_parchment') {
                if (mmBoxEl) {
                    if (mmBoxEl.style.display === 'none' || ui.minimapMode !== 'parchment') {
                        mmBoxEl.style.display = 'block';
                        setMinimapMode('parchment');
                        if (toggleMmBtnEl) toggleMmBtnEl.classList.add('is-active');
                    } else {
                        mmBoxEl.style.display = 'none';
                        if (toggleMmBtnEl) toggleMmBtnEl.classList.remove('is-active');
                    }
                }
                return { ok: true };
            }
            return { ok: false };
        }

        function triggerHotbarFKey(fKey) {
            var item = hotbarFSlots[fKey];
            if (!item || !item.entry) return { ok: false };
            var ent = item.entry;
            if (ent.kind === 'skill') return triggerHotbarSlot(ent.slot);
            if (ent.kind === 'action') {
                if (item.btn) {
                    item.btn.style.transform = 'scale(0.94)';
                    setTimeout(function () { if (item.btn) item.btn.style.transform = ''; }, 90);
                }
                return triggerHotbarAction(ent.actionId);
            }
            showToast('快捷槽 ' + fKey + ' 目前為空（可切換 F1／F2／F3 頁籤）', '#d6d0c4');
            return { ok: false, reason: 'empty_slot' };
        }

        function switchHotbarPage(pageNum) {
            var p = Number(pageNum) || 1;
            if (p < 1 || p > 3) p = 1;
            ui.hotbarPage = p;
            var tabs = hudLayer.querySelectorAll('.rpg-l1-ftab');
            for (var i = 0; i < tabs.length; i++) {
                tabs[i].classList.toggle('is-on', Number(tabs[i].getAttribute('data-ftab')) === p);
            }
            rebuildHotbarButtons();
            syncHud();
        }

        function triggerRecallHome() {
            var r = engine.dispatchCommand({ type: 'use_skill', skillId: 'item_home_scroll' });
            if (r && r.ok) {
                if (bossStaggerWrapEl) bossStaggerWrapEl.style.display = 'none';
                if (frostBannerEl) frostBannerEl.style.display = 'none';
                showToast('使用回城卷軸返回安全入口', '#7dd3fc');
                appendLog('使用【回城卷軸】返回安全入口', '#7dd3fc');
            } else if (r && r.reason === 'cooldown') {
                showToast('回城卷軸冷卻中（' + r.cdLeft + 's）', '#fde047');
            }
            syncHud();
            return r;
        }

        function triggerTeleportScrollAction() {
            var r = engine.dispatchCommand({ type: 'use_teleport_scroll' });
            if (r && !r.ok) {
                if (r.reason === 'no_teleport_scroll') showToast('背包缺少瞬間移動卷軸！', '#fca5a5');
                else if (r.reason === 'blocked') showToast('前方受阻，瞬移未消耗卷軸', '#fde047');
                else if (r.reason === 'cooldown') showToast('瞬移卷軸冷卻中（' + (r.cdLeft || 0) + 's）', '#fde047');
                else if (r.reason === 'abs_barrier' || r.reason === 'stunned') showToast('目前狀態無法使用瞬移卷軸', '#fca5a5');
            }
            syncHud();
            return r;
        }

        function triggerTacticalShieldAction() {
            var r = engine.dispatchCommand({ type: 'cast_tactical_shield' });
            if (r && !r.ok) {
                if (r.reason === 'no_shield_skill') showToast('尚未習得聖結界／反擊屏障／絕對屏障', '#cbd5e1');
                else if (r.reason === 'cooldown') showToast('護盾冷卻中（' + (r.cdLeft || 0) + 's）', '#fde047');
                else if (r.reason === 'no_mp') showToast('魔力不足，無法施放護盾', '#93c5fd');
            }
            syncHud();
            return r;
        }

        function triggerSquadScatterAction() {
            var r = engine.dispatchCommand({ type: 'squad_scatter' });
            if (r && !r.ok) {
                if (r.reason === 'no_companions') showToast('目前沒有同行夥伴可下達散開指令', '#cbd5e1');
                else if (r.reason === 'cooldown') showToast('散開指令冷卻中（' + (r.cdLeft || 0) + 's）', '#fde047');
            }
            syncHud();
            return r;
        }

        if (tacTeleBtnEl) tacTeleBtnEl.addEventListener('click', function () { this.blur(); triggerTeleportScrollAction(); });
        if (tacShieldBtnEl) tacShieldBtnEl.addEventListener('click', function () { this.blur(); triggerTacticalShieldAction(); });
        if (tacScatterBtnEl) tacScatterBtnEl.addEventListener('click', function () { this.blur(); triggerSquadScatterAction(); });

        if (recallBtnEl) {
            recallBtnEl.addEventListener('click', function () {
                this.blur();
                triggerRecallHome();
            });
        }

        function triggerHotbarSlot(slot) {
            var item = hotbarBtns[slot];
            if (item && item.btn) {
                item.btn.style.transform = 'scale(0.94)';
                setTimeout(function () { if (item.btn) item.btn.style.transform = ''; }, 90);
            }
            var r = engine.dispatchCommand({ type: 'use_hotbar', slot: slot, smartApproach: true });
            if (r.ok) {
                if (r.queued) {
                    showToast('接近目標並施放【' + r.skillName + '】', '#7dd3fc');
                } else if (r.type === 'toggle_auto') {
                    showToast(r.autoCombat ? '已開啟自動戰鬥' : '已關閉自動戰鬥', r.autoCombat ? '#4ade80' : '#fbbf24');
                    appendLog(r.autoCombat ? '已開啟自動戰鬥' : '已關閉自動戰鬥', r.autoCombat ? '#4ade80' : '#fbbf24');
                } else if (r.type === 'toggle_attack') {
                    showToast(r.autoAttack ? '已開啟自動普攻' : '已暫停自動普攻', '#7dd3fc');
                } else if (r.buffName) {
                    showToast('啟動【' + r.buffName + '】（' + r.durSec + 's）', '#fde047');
                    appendLog('啟動增益【' + r.buffName + '】（' + r.durSec + ' 秒）', '#fde047');
                }
            } else {
                if (r.reason === 'no_target') {
                    showToast('附近沒有可施放目標', '#fbbf24');
                    appendLog('附近沒有可施放目標', '#fbbf24');
                } else if (r.reason === 'out_of_range') {
                    showToast('目標超出技能射程', '#fbbf24');
                    appendLog('目標超出技能射程', '#fbbf24');
                } else if (r.reason === 'insufficient_mp') {
                    showToast('MP 不足', '#60a5fa');
                    appendLog('MP 不足', '#60a5fa');
                } else if (r.reason === 'cooldown') {
                    showToast('技能冷卻中（' + r.cdLeft + 's）', '#fde047');
                } else if (r.reason === 'no_potions') {
                    showToast(((engine && engine.player && engine.player.potName) || '治癒藥水') + '已用完', '#f87171');
                } else if (r.reason === 'stunned') {
                    showToast('暈眩中，只能喝藥水', '#a5b4fc');
                }
            }
            syncHud();
            return r;
        }

        function rebuildHotbarButtons() {
            hotbarEl.innerHTML = '';
            hotbarBtns = {};
            hotbarFSlots = {};
            var entries = getActiveHotbarPageEntries();
            var showImg = true;
            entries.forEach(function (ent) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'rpg-slot-btn' + (ent.kind === 'empty' ? ' is-empty' : '');
                btn.setAttribute('data-fkey', ent.fKey);
                btn.style.cssText = 'position:relative;width:54px;height:62px;background:linear-gradient(180deg,#121110 0%,#080808 100%);border:1px solid #5c4e38;border-radius:1px;color:#ece7dc;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;padding:2px;font-size:10px;overflow:hidden;flex-shrink:0;transition:transform .08s,border-color .12s;';

                if (ent.kind === 'empty') {
                    btn.title = ent.fKey + ' 空白快捷槽（切換 F1／F2／F3 頁籤）';
                    btn.innerHTML = '<span class="rpg-slot-fmark">' + ent.fKey + '</span>';
                    btn.addEventListener('click', function () {
                        btn.blur();
                        triggerHotbarFKey(ent.fKey);
                    });
                    hotbarEl.appendChild(btn);
                    hotbarFSlots[ent.fKey] = { btn: btn, entry: ent };
                    return;
                }

                if (ent.kind === 'action') {
                    btn.setAttribute('data-action', ent.actionId);
                    btn.title = ent.fKey + ' ' + ent.name + (ent.keyHint && ent.keyHint !== ent.fKey ? ' [' + ent.keyHint + ']' : '');
                    btn.innerHTML = '<span class="rpg-slot-fmark">' + ent.fKey + '</span>'
                        + '<span class="rpg-slot-key">' + ent.fKey + '</span>'
                        + '<div class="rpg-slot-icon-box" style="width:46px;height:46px;padding:1px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0">'
                        + '  <img class="rpg-hd-icon" src="' + resolveActionIconSrc(ent.actionId) + '" alt="" style="width:100%;height:100%;object-fit:contain;image-rendering:auto;display:' + (showImg ? 'block' : 'none') + '">'
                        + '  <span class="rpg-emoji-icon" style="font-size:12px;color:#f3e5c2;line-height:1.1;display:' + (showImg ? 'none' : 'block') + '">' + ent.name.charAt(0) + '</span>'
                        + '</div>'
                        + '<span class="rpg-slot-name">' + ent.name.slice(0, 4) + '</span>'
                        + '<span class="rpg-cd-mask" style="display:none;position:absolute;inset:0;z-index:3;background:rgba(8,8,8,0.78);color:#fde047;font-weight:700;font-size:13px;align-items:center;justify-content:center"></span>';
                    var aImg = btn.querySelector('.rpg-hd-icon');
                    var aTxt = btn.querySelector('.rpg-emoji-icon');
                    aImg.onerror = function () { aImg.style.display = 'none'; aTxt.style.display = 'block'; aImg.dataset.failed = '1'; };
                    btn.addEventListener('click', function () {
                        btn.blur();
                        triggerHotbarFKey(ent.fKey);
                    });
                    hotbarEl.appendChild(btn);
                    hotbarFSlots[ent.fKey] = { btn: btn, entry: ent, img: aImg, emoji: aTxt };
                    return;
                }

                var sk = ent.skill;
                var keyLbl = sk.keyLabel || (sk.slot === 10 ? '0' : String(sk.slot));
                btn.setAttribute('data-slot', String(sk.slot));
                btn.title = ent.fKey + ' / [' + keyLbl + '] ' + sk.name + (sk.mp ? '（MP ' + sk.mp + '）' : '');
                var extraImgFilter = sk.id === 'act_attack' ? 'filter:brightness(1.22) contrast(1.08);' : '';
                btn.innerHTML = '<span class="rpg-slot-fmark">' + ent.fKey + '</span>'
                    + '<span class="rpg-slot-key">' + ent.fKey + '</span>'
                    + (sk.mp ? '<span class="rpg-slot-mp">' + sk.mp + '</span>' : '')
                    + '<div class="rpg-slot-icon-box" style="width:46px;height:46px;padding:1px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0">'
                    + '  <img class="rpg-hd-icon" src="' + resolveHotbarIconSrc(sk.id) + '" alt="" style="width:100%;height:100%;object-fit:contain;image-rendering:auto;' + extraImgFilter + 'display:' + (showImg ? 'block' : 'none') + '">'
                    + '  <span class="rpg-emoji-icon" style="font-size:12px;color:#f3e5c2;line-height:1.1;display:' + (showImg ? 'none' : 'block') + '">' + String(sk.name || '').charAt(0) + '</span>'
                    + '</div>'
                    + '<span class="rpg-slot-name">' + sk.name.slice(0, 4) + '</span>'
                    + (sk.id === 'item_red_pot' ? '<span class="rpg-slot-tag" data-pot-qty="1"></span>' : '')
                    + (sk.cycleGroup && sk.cycleGroup.length > 1 ? '<span class="rpg-aura-cycle" title="切換職業光環" style="position:absolute;bottom:2px;right:2px;z-index:4;width:15px;height:15px;border-radius:1px;background:#3a3630;border:1px solid #b5ada0;color:#f5ebd4;font-size:9px;line-height:13px;text-align:center;cursor:pointer">↻</span>' : '')
                    + '<span class="rpg-cd-mask" style="display:none;position:absolute;inset:0;z-index:3;background:rgba(8,8,8,0.78);color:#fde047;font-weight:700;font-size:13px;align-items:center;justify-content:center"></span>';

                var imgEl = btn.querySelector('.rpg-hd-icon');
                var emojiEl = btn.querySelector('.rpg-emoji-icon');
                imgEl.onerror = function () { imgEl.style.display = 'none'; emojiEl.style.display = 'block'; imgEl.dataset.failed = '1'; };

                var cycleBadge = btn.querySelector('.rpg-aura-cycle');
                if (cycleBadge) {
                    cycleBadge.addEventListener('click', function (ev) {
                        ev.stopPropagation();
                        btn.blur();
                        var cr = engine.dispatchCommand({ type: 'cycle_aura_skill' });
                        if (cr && cr.ok) {
                            rebuildHotbarButtons();
                            showToast('切換光環：【' + cr.skill.name + '】', '#f3e5c2');
                            syncHud();
                        }
                    });
                }

                btn.addEventListener('click', function () {
                    btn.blur();
                    triggerHotbarSlot(sk.slot);
                });
                hotbarEl.appendChild(btn);
                var rec = { btn: btn, mask: btn.querySelector('.rpg-cd-mask'), img: imgEl, emoji: emojiEl, skill: sk, potTag: btn.querySelector('[data-pot-qty]'), entry: ent };
                hotbarBtns[sk.slot] = rec;
                hotbarFSlots[ent.fKey] = rec;
            });
        }
        rebuildHotbarButtons();

        function syncHotbarIcons() {
            var showImg = true;
            Object.keys(hotbarFSlots).forEach(function (fk) {
                var it = hotbarFSlots[fk];
                if (!it || !it.img || !it.entry || it.entry.kind === 'empty') return;
                var targetSrc = it.entry.kind === 'skill' ? resolveHotbarIconSrc(it.skill.id) : resolveActionIconSrc(it.entry.actionId);
                if (it.img.getAttribute('src') !== targetSrc) {
                    it.img.dataset.failed = '';
                    it.img.setAttribute('src', targetSrc);
                }
                it.img.style.imageRendering = 'auto';
                var okImg = showImg && it.img.dataset.failed !== '1';
                it.img.style.display = okImg ? 'block' : 'none';
                it.emoji.style.display = okImg ? 'none' : 'block';
            });
        }

        function appendLog(text, color) {
            var line = document.createElement('div');
            line.style.color = color || '#ede9df';
            line.textContent = text;
            logEl.appendChild(line);
            while (logEl.childNodes.length > 40) logEl.removeChild(logEl.firstChild);
            logEl.scrollTop = logEl.scrollHeight;
            syncChatSpear();
        }
        appendLog('已進入 HD-2D 原味模式（F1-F3 切換快捷頁籤／F5-F12 或 1-0 施放技能／H 回安全區）', '#f3e5c2');

        hudLayer.querySelector('#rpg-btn-revive').addEventListener('click', function () {
            engine.dispatchCommand({ type: 'revive' });
            deathBannerEl.style.display = 'none';
            appendLog('已在安全入口復活', '#86efac');
            syncHud();
        });

        function applyPlayerStatsObj(stObj) {
            if (!stObj || !engine || !engine.player) return;
            var p = engine.player;
            p.name = stObj.name || p.name;
            p.avatar = stObj.avatar || p.avatar;
            p.cls = stObj.cls || p.cls;
            p.mastery = stObj.mastery !== undefined ? stObj.mastery : p.mastery;
            p.lv = Math.max(1, Math.floor(Number(stObj.lv) || p.lv));
            p.gold = stObj.gold !== undefined ? Math.max(0, Math.floor(Number(stObj.gold) || 0)) : p.gold;
            p.mhp = Math.max(100, Math.floor(Number(stObj.mhp) || p.mhp));
            p.hp = p.mhp;
            p.mmp = Math.max(40, Math.floor(Number(stObj.mmp) || p.mmp));
            p.mp = p.mmp;
            p.ac = stObj.ac !== undefined ? stObj.ac : p.ac;
            p.dr = stObj.dr !== undefined ? stObj.dr : p.dr;
            p.mr = stObj.mr !== undefined ? stObj.mr : p.mr;
            p.er = stObj.er !== undefined ? stObj.er : (p.er || 0);
            p.resFire = stObj.resFire !== undefined ? stObj.resFire : (p.resFire || 0);
            p.resWater = stObj.resWater !== undefined ? stObj.resWater : (p.resWater || 0);
            p.resEarth = stObj.resEarth !== undefined ? stObj.resEarth : (p.resEarth || 0);
            p.resWind = stObj.resWind !== undefined ? stObj.resWind : (p.resWind || 0);
            p.resNone = stObj.resNone !== undefined ? stObj.resNone : (p.resNone || 0);
            p.hpRegen = stObj.hpRegen !== undefined ? stObj.hpRegen : (p.hpRegen || 3);
            p.mpRegen = stObj.mpRegen !== undefined ? stObj.mpRegen : (p.mpRegen || 2);
            p.isRanged = !!stObj.isRanged;
            p.meleeDmg = stObj.meleeDmg !== undefined ? stObj.meleeDmg : p.meleeDmg;
            p.meleeHit = stObj.meleeHit !== undefined ? stObj.meleeHit : p.meleeHit;
            p.extraHit = stObj.extraHit !== undefined ? stObj.extraHit : (p.extraHit || 0);
            p.extraDmg = stObj.extraDmg !== undefined ? stObj.extraDmg : p.extraDmg;
            p.meleeCrit = stObj.meleeCrit !== undefined ? stObj.meleeCrit : p.meleeCrit;
            p.meleeCritDmg = stObj.meleeCritDmg !== undefined ? stObj.meleeCritDmg : (p.meleeCritDmg || 50);
            p.rangedDmg = stObj.rangedDmg !== undefined ? stObj.rangedDmg : p.rangedDmg;
            p.rangedHit = stObj.rangedHit !== undefined ? stObj.rangedHit : p.rangedHit;
            p.rangedCrit = stObj.rangedCrit !== undefined ? stObj.rangedCrit : p.rangedCrit;
            p.rangedCritDmg = stObj.rangedCritDmg !== undefined ? stObj.rangedCritDmg : p.rangedCritDmg;
            p.int = stObj.int !== undefined ? stObj.int : p.int;
            p.itemSp = stObj.itemSp !== undefined ? stObj.itemSp : (p.itemSp || 0);
            p.magicDmg = stObj.magicDmg !== undefined ? stObj.magicDmg : (p.magicDmg || 0);
            p.magicCrit = stObj.magicCrit !== undefined ? stObj.magicCrit : (p.magicCrit || 0);
            p.magicCritDmg = stObj.magicCritDmg !== undefined ? stObj.magicCritDmg : (p.magicCritDmg || 50);
            p.wpnDmgS = stObj.wpnDmgS !== undefined ? stObj.wpnDmgS : p.wpnDmgS;
            p.wpnDmgL = stObj.wpnDmgL !== undefined ? stObj.wpnDmgL : p.wpnDmgL;
            p.wpnEnMult = stObj.wpnEnMult !== undefined ? stObj.wpnEnMult : (p.wpnEnMult || 1);
            p.finalDmgMult = stObj.finalDmgMult !== undefined ? stObj.finalDmgMult : (p.finalDmgMult || 1);
            p.wpnEle = stObj.wpnEle !== undefined ? stObj.wpnEle : (p.wpnEle || '');
            p.unBonus = !!stObj.unBonus;
            p.isDualBlade = !!stObj.isDualBlade;
            p.isClaw = !!stObj.isClaw;
            p.isCrush = !!stObj.isCrush;
            p.equipExtraAtk = stObj.equipExtraAtk !== undefined ? stObj.equipExtraAtk : (p.equipExtraAtk || 0);
            p.offhandRatio = stObj.offhandRatio !== undefined ? stObj.offhandRatio : (p.offhandRatio || 0);
            p.dmgReduceMult = stObj.dmgReduceMult !== undefined ? stObj.dmgReduceMult : (p.dmgReduceMult || 1);
            p.liveBuffFlags = stObj.liveBuffFlags ? Object.assign({}, stObj.liveBuffFlags) : {};
            p.attackRange = stObj.attackRange !== undefined ? stObj.attackRange : (p.isRanged ? 5.5 : 1.65);
            p.attackIntervalSec = stObj.attackIntervalSec !== undefined ? stObj.attackIntervalSec : p.attackIntervalSec;
            if (stObj.potions !== undefined) p.potions = stObj.potions;
            if (stObj.potId !== undefined) p.potId = stObj.potId;
            if (stObj.potName !== undefined) p.potName = stObj.potName;
            if (stObj.potHealAmount !== undefined) p.potHealAmount = stObj.potHealAmount;
            if (stObj.potCdSec !== undefined) p.potCdSec = stObj.potCdSec;
            if (stObj.autoPotPct !== undefined) p.autoPotPct = stObj.autoPotPct;
            if (typeof engine.applyPlayerProfile === 'function') engine.applyPlayerProfile(stObj);
            if (stObj.hasLivePlayer) p.exp = Math.max(0, Math.floor(Number(stObj.exp) || 0));
            p.nextExp = stObj.hasLivePlayer ? combatApi.nextLevelExp(p.lv, true) : Math.max(100, p.lv * 200);
            p.dead = false;
            if (deathBannerEl) deathBannerEl.style.display = 'none';
            var livePartyNow = stObj.hasLivePlayer ? readCompanionsFromPlayer() : [];
            if (stObj.hasLivePlayer && engine.setCompanions) {
                ui.partyPreset = 'live_party';
                engine.setCompanions(livePartyNow);
                if (sceneRef) {
                    if (sceneRef.queueCompanionAssets) {
                        var addedLive = sceneRef.queueCompanionAssets(livePartyNow, { criticalOnly: false });
                        if (addedLive > 0 && sceneRef._kickLoader) sceneRef._kickLoader();
                    }
                    if (sceneRef.rebuildCompanionVisuals) sceneRef.rebuildCompanionVisuals();
                    if (sceneRef.applyQualityVisuals) sceneRef.applyQualityVisuals(ui.quality);
                }
            } else if (ui.partyPreset !== 'live_party' && engine.setCompanions) {
                var scaledComps = buildPresetCompanions(ui.partyPreset, p.lv);
                engine.setCompanions(scaledComps);
                if (sceneRef) {
                    if (sceneRef.queueCompanionAssets) {
                        var added = sceneRef.queueCompanionAssets(scaledComps, { criticalOnly: false });
                        if (added > 0 && sceneRef._kickLoader) sceneRef._kickLoader();
                    }
                    if (sceneRef.rebuildCompanionVisuals) sceneRef.rebuildCompanionVisuals();
                    if (sceneRef.applyQualityVisuals) sceneRef.applyQualityVisuals(ui.quality);
                }
            }
        }

        function applySandboxPowerTier(tierId, silent) {
            if (saveBridge && saveBridge.getStats().liveSyncEnabled) {
                if (!silent) showToast('正式互通中不可切換測試等級', '#fbbf24');
                return { ok: false, reason: 'live_sync_active' };
            }
            var targetTier = tierId || 'lv55';
            var nextPreset = readSandboxPlayerPreset(targetTier);
            hallState.sandboxPowerTier = nextPreset.powerTier || targetTier;
            applyPlayerStatsObj(nextPreset);
            syncHud();
            if (!silent) {
                var tierDesc = (bossHallApi && bossHallApi.SANDBOX_POWER_PRESETS && bossHallApi.SANDBOX_POWER_PRESETS[hallState.sandboxPowerTier])
                    ? bossHallApi.SANDBOX_POWER_PRESETS[hallState.sandboxPowerTier].label
                    : ('Lv.' + nextPreset.lv);
                showToast('測試戰力已切換為 ' + tierDesc, '#7dd3fc');
                appendLog('已切換測試副本戰力：【' + tierDesc + '】（玩家 Lv.' + nextPreset.lv + ' / HP ' + nextPreset.mhp + '，同行隊伍同步強化）', '#7dd3fc');
            }
            return { ok: true, tier: hallState.sandboxPowerTier, lv: nextPreset.lv };
        }

        if (sandboxLvBtnEl) {
            sandboxLvBtnEl.addEventListener('click', function () {
                this.blur();
                var orderT = (bossHallApi && bossHallApi.SANDBOX_POWER_ORDER) ? bossHallApi.SANDBOX_POWER_ORDER : ['lv35', 'lv55', 'lv75'];
                var curIdx = orderT.indexOf(hallState.sandboxPowerTier || 'lv55');
                var nextTier = orderT[(curIdx + 1) % orderT.length];
                applySandboxPowerTier(nextTier, false);
            });
        }

        syncBtnEl.addEventListener('click', async function () {
            if (!saveBridge) return;
            if (hallState.trialLabel) {
                showToast('試穿沙盒模式固定隔離，無法切為正式互通', '#fbbf24');
                appendLog('試穿打王沙盒已強制隔離，絕不影響正式存檔。', '#fbbf24');
                return;
            }
            var cur = saveBridge.getStats();
            if (cur.liveSyncEnabled) {
                saveBridge.disableLiveSync();
                if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                applySandboxPowerTier(hallState.sandboxPowerTier || 'lv55', true);
                appendLog('已切回隔離測試副本模式（後續戰鬥不寫正式存檔）', '#fde68a');
            } else {
                var res = await saveBridge.enableLiveSync();
                if (res.ok) {
                    if (engine.setLiveSyncMode) engine.setLiveSyncMode(true);
                    var liveStat = readSandboxPlayerPreset();
                    applyPlayerStatsObj(liveStat);
                    appendLog('已啟用正式進度雙模式互通（已自動建立快照 #' + (res.snapshotId || 'N/A') + '）', '#4ade80');
                } else {
                    if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-scene] enableLiveSync failed:', res && res.reason);
                    appendLog('無法啟用正式互通：' + translateSyncError(res && res.reason), '#fbbf24');
                }
            }
            syncHud();
        });

        function translateSyncError(reason, needGold) {
            var map = {
                no_loaded_character: '請先於經典模式載入角色',
                not_active_writer: '其他分頁正持有存檔寫入權，請關閉其他分頁後再試',
                stale_tab_reload: '其他分頁可能已更新存檔，請先重新整理頁面再繼續',
                sandbox_active: '魔改沙盒進行中禁止寫入正式存檔，請先退出沙盒',
                snapshot_failed: '建立安全備份失敗，已保持測試副本模式',
                live_player_dead: '正式角色目前為陣亡狀態，請先復活再操作',
                mode_not_rpg: '目前不在 2D 殿堂模式中',
                insufficient_gold: needGold ? ('金幣不足（需 ' + Number(needGold).toLocaleString() + ' 金幣）') : '金幣不足',
                already_committed: '此筆擊殺紀錄已寫入過',
                duplicate_runtime_bridge: '此筆擊殺紀錄已寫入過',
                no_bridge: '正式存檔橋接模組尚未就緒'
            };
            return (reason && map[reason]) || '寫入權限受限或尚未載入角色，請稍後再試';
        }

        var sceneRef = null;
        var devConsole = null;

        // 複用原版 js/17-audio.js 與 SFX_INDEX 播放天堂正宗戰鬥音效（缺檔不報錯、零 404）
        var rpgSfx = {
            warmed: false,
            hasSfxFile: function (name) {
                return typeof SFX_INDEX !== 'undefined' && SFX_INDEX && Object.prototype.hasOwnProperty.call(SFX_INDEX, String(name));
            },
            warmup: function () {
                if (this.warmed) return;
                this.warmed = true;
                try {
                    if (typeof _sfxInit === 'function') _sfxInit();
                    if (typeof _sfxDynLoad === 'function') {
                        var preloadNums = [['wpnatk_248', '248'], ['spell_97', '97'], ['spell_99', '99'], ['spell_109', '109'], ['spell_119', '119'], ['spell_832', '832']];
                        for (var i = 0; i < preloadNums.length; i++) {
                            var pair = preloadNums[i];
                            if (this.hasSfxFile(pair[1]) && typeof _sfxPool !== 'undefined' && _sfxPool[pair[0]] === undefined) {
                                _sfxDynLoad(pair[0], pair[1]);
                            }
                        }
                    }
                } catch (e) {}
            },
            canPlay: function () {
                return !!ui.sfxEnabled;
            },
            playAttack: function (isCrit) {
                if (!this.canPlay()) return;
                try {
                    if (isCrit && typeof playSfx === 'function') playSfx('crit');
                    if (typeof _sfxPool !== 'undefined' && _sfxPool['wpnatk_248'] && _sfxPool['wpnatk_248'].length && typeof _sfxPlayPool === 'function') {
                        _sfxPlayPool('wpnatk_248', 0.45);
                    } else if (typeof playSfx === 'function') {
                        playSfx('attack');
                    }
                } catch (e) {}
            },
            playSpell: function (spellName) {
                if (!this.canPlay()) return;
                try {
                    if (typeof playSpellCast === 'function') playSpellCast(spellName);
                    else if (typeof playSfx === 'function') playSfx('magic');
                } catch (e) {}
            },
            playMobHurt: function (mobName) {
                if (!this.canPlay() || !mobName) return;
                try {
                    if (typeof playMobHurt === 'function') playMobHurt({ n: mobName });
                } catch (e) {}
            },
            playMobAttack: function (mobName) {
                if (!this.canPlay() || !mobName) return;
                try {
                    if (typeof playMobAttack === 'function') playMobAttack({ n: mobName });
                } catch (e) {}
            },
            playMobKill: function (mobName) {
                if (!this.canPlay()) return;
                try {
                    if (typeof playMobKill === 'function') playMobKill({ n: mobName || '' });
                    else if (typeof playSfx === 'function') playSfx('kill');
                } catch (e) {}
            },
            playPlayerHurt: function () {
                if (!this.canPlay()) return;
                try {
                    if (typeof playSfx === 'function') playSfx('hurt');
                } catch (e) {}
            },
            playLevelUp: function () {
                if (!this.canPlay()) return;
                try {
                    if (typeof playSfx === 'function') playSfx('levelup');
                } catch (e) {}
            },
            playCue: function (cueName) {
                if (!this.canPlay() || !cueName) return;
                try {
                    if (root.L1_AUDIO && typeof root.L1_AUDIO.playCue === 'function') {
                        root.L1_AUDIO.playCue(cueName, { force: true });
                    } else if (root.MOD_AUDIO_FX && typeof root.MOD_AUDIO_FX.playCue === 'function') {
                        root.MOD_AUDIO_FX.playCue(cueName, { force: true });
                    }
                } catch (e) {}
            },
            playBossHitByFx: function (fxKey) {
                if (!this.canPlay()) return;
                var fxToSpell = {
                    fx_lightning_strike: '極道落雷',
                    fx_thunder_storm: '雷霆風暴',
                    fx_judgment: '極光雷電',
                    fx_flame_quake: '火風暴',
                    fx_quake_burst: '震裂術',
                    fx_earthquake: '地裂術',
                    fx_tornado: '龍捲風',
                    fx_hell_fang: '地獄之牙',
                    fx_stun: '衝擊之暈'
                };
                var sp = fxToSpell[fxKey] || '地裂術';
                this.playSpell(sp);
            }
        };

        // 2D 討伐殿堂專屬原廠 BGM 管理器（複用 assets/bgm/ 既有曲目，與放置端嚴格互斥防雙重播放）
        var BOSS_HALL_BGM_MAP = {
            blackelder: 'music153',
            baphomet: 'boss',
            dk: 'music162',
            elder: 'music153',
            kurt: 'music125'
        };
        var rpgBgm = {
            audioEl: null,
            curTrack: null,
            fadeTimer: null,
            resolveTrackForMap: function (mData) {
                if (mData && mData.isBossHall) {
                    var bId = mData.bossId || (hallState && hallState.selectedBossId) || 'blackelder';
                    return BOSS_HALL_BGM_MAP[bId] || 'boss';
                }
                return 'town_talking';
            },
            targetVol: function () {
                try {
                    if (typeof _bgmCfg !== 'undefined' && _bgmCfg && typeof _bgmCfg.vol === 'number') {
                        return Math.max(0, Math.min(1, _bgmCfg.vol / 100));
                    }
                } catch (e) {}
                return 0.35;
            },
            clearFade: function () {
                if (this.fadeTimer) { clearInterval(this.fadeTimer); this.fadeTimer = null; }
            },
            stop: function () {
                this.clearFade();
                if (this.audioEl) {
                    try { this.audioEl.pause(); this.audioEl.currentTime = 0; } catch (e) {}
                }
                this.curTrack = null;
                if (root.L1_AUDIO && typeof root.L1_AUDIO.exitRpgBgm === 'function' && !activeSession) {
                    try { root.L1_AUDIO.exitRpgBgm(); } catch (e) {}
                }
            },
            playForMap: function (mData) {
                var track = this.resolveTrackForMap(mData || mapData);
                if (root.L1_AUDIO && typeof root.L1_AUDIO.enterRpgBgm === 'function') {
                    this.curTrack = track;
                    try { root.L1_AUDIO.enterRpgBgm((mData && mData.isBossHall) ? (mData.bossId || track) : track); } catch (e) {}
                    return;
                }
                if (!ui.bgmEnabled) { this.stop(); return; }
                try { if (typeof _bgmStopAll === 'function') _bgmStopAll(); } catch (e) {}
                if (this.curTrack === track && this.audioEl && !this.audioEl.paused) {
                    this.audioEl.volume = this.targetVol();
                    return;
                }
                this.clearFade();
                if (!this.audioEl && typeof Audio === 'function') {
                    this.audioEl = new Audio();
                    this.audioEl.loop = true;
                    this.audioEl.preload = 'auto';
                }
                if (!this.audioEl) return;
                this.curTrack = track;
                var url = 'assets/bgm/' + track + '.mp3';
                try {
                    if (!this.audioEl.src || this.audioEl.src.indexOf(url) === -1) {
                        this.audioEl.src = url;
                    }
                    this.audioEl.currentTime = 0;
                    this.audioEl.volume = 0;
                    var p = this.audioEl.play();
                    if (p && p.catch) p.catch(function () {});
                    var selfBgm = this;
                    var step = 0, total = 12, tv = this.targetVol();
                    this.fadeTimer = setInterval(function () {
                        step++;
                        if (!selfBgm.audioEl || !ui.bgmEnabled) { selfBgm.clearFade(); return; }
                        selfBgm.audioEl.volume = Math.max(0, Math.min(1, tv * (step / total)));
                        if (step >= total) selfBgm.clearFade();
                    }, 50);
                } catch (e) {}
            }
        };

        function syncSfxButton() {
            if (!sfxBtnEl) return;
            sfxBtnEl.classList.toggle('is-muted', !ui.sfxEnabled);
            sfxBtnEl.classList.toggle('is-active', !!ui.sfxEnabled);
            sfxBtnEl.title = ui.sfxEnabled ? '音效開啟（點擊靜音）' : '靜音（點擊開啟戰鬥音效）';
            sfxBtnEl.setAttribute('aria-label', ui.sfxEnabled ? '音效開啟' : '靜音');
        }
        function syncBgmButton() {
            if (!bgmBtnEl) return;
            bgmBtnEl.classList.toggle('is-muted', !ui.bgmEnabled);
            bgmBtnEl.classList.toggle('is-on', !!ui.bgmEnabled);
            bgmBtnEl.title = ui.bgmEnabled ? '背景音樂開啟（點擊靜音）' : '背景音樂靜音（點擊開啟 2D 專屬曲目）';
            bgmBtnEl.setAttribute('aria-label', ui.bgmEnabled ? '背景音樂開啟' : '背景音樂靜音');
        }
        syncSfxButton();
        syncBgmButton();

        if (sfxBtnEl) {
            sfxBtnEl.addEventListener('click', function () {
                this.blur();
                if (root.L1_AUDIO && typeof root.L1_AUDIO.toggleSfx === 'function') {
                    ui.sfxEnabled = !!root.L1_AUDIO.toggleSfx();
                    if (ui.sfxEnabled) { rpgSfx.warmup(); rpgSfx.playCue('ui_click'); }
                } else {
                    ui.sfxEnabled = !ui.sfxEnabled;
                    try {
                        if (typeof setSfxOn === 'function') setSfxOn(ui.sfxEnabled);
                        if (ui.sfxEnabled) { rpgSfx.warmup(); rpgSfx.playCue('ui_click'); }
                        if (root.MOD_AUDIO_FX && typeof root.MOD_AUDIO_FX.syncQuickBar === 'function') root.MOD_AUDIO_FX.syncQuickBar();
                    } catch (e) {}
                }
                syncSfxButton();
                showToast(ui.sfxEnabled ? '已開啟戰鬥音效' : '已切換為靜音', ui.sfxEnabled ? '#f5d58c' : '#94a3b8');
            });
        }
        if (bgmBtnEl) {
            bgmBtnEl.addEventListener('click', function () {
                this.blur();
                if (root.L1_AUDIO && typeof root.L1_AUDIO.toggleBgm === 'function') {
                    ui.bgmEnabled = !!root.L1_AUDIO.toggleBgm();
                } else {
                    ui.bgmEnabled = !ui.bgmEnabled;
                    try {
                        if (typeof setBgmOn === 'function') setBgmOn(ui.bgmEnabled);
                        if (ui.bgmEnabled) rpgBgm.playForMap(mapData);
                        else rpgBgm.stop();
                        if (root.MOD_AUDIO_FX && typeof root.MOD_AUDIO_FX.syncQuickBar === 'function') root.MOD_AUDIO_FX.syncQuickBar();
                    } catch (e) {}
                }
                syncBgmButton();
                showToast(ui.bgmEnabled ? '已開啟 2D 專屬背景音樂' : '已關閉背景音樂', ui.bgmEnabled ? '#f5d58c' : '#94a3b8');
            });
        }
        var unsubAudio = null;
        if (root.L1_AUDIO && typeof root.L1_AUDIO.subscribe === 'function') {
            unsubAudio = root.L1_AUDIO.subscribe(function (st) {
                if (!st) return;
                ui.sfxEnabled = !!(st.sfx && st.sfx.on);
                ui.bgmEnabled = !!(st.bgm && st.bgm.on);
                if (ui.sfxEnabled) rpgSfx.warmup();
                syncSfxButton();
                syncBgmButton();
            });
        }

        // 預載 1998 原廠 670.img 空白古羊皮捲軸底圖，載入完成若正開啟羊皮戰術圖即無縫重繪
        var parchmentBgImg = null;
        if (typeof Image === 'function') {
            parchmentBgImg = new Image();
            parchmentBgImg.onload = function () {
                if (ui && ui.minimapMode === 'parchment') {
                    bakeMinimapBase();
                    renderMinimap();
                }
            };
            parchmentBgImg.src = 'rpg/ui/l1_parchment_bg_hd.png?v=l1hd2';
        }

        function bakeMinimapBase() {
            if (!mmBaseCtx || !mapData) return;
            var cw = mmBaseCanvas.width;
            var ch = mmBaseCanvas.height;
            var cellW = cw / mapData.width;
            var cellH = ch / mapData.height;
            var G = maps.GROUND;
            var P = maps.PROP;
            var isDungeon = mapData.theme === 'dungeon';
            var arenaTheme = mapData.isBossHall ? (mapData.arenaTheme || '') : '';
            var isParch = ui.minimapMode === 'parchment';
            mmBaseCtx.clearRect(0, 0, cw, ch);
            if (isParch) {
                // 1998 原廠 Sprite.pak 670.img 空白古羊皮捲軸底圖＋淡墨格線（載入中先以暖羊皮底色回退）
                if (parchmentBgImg && parchmentBgImg.complete && parchmentBgImg.naturalWidth > 0) {
                    mmBaseCtx.imageSmoothingEnabled = false;
                    mmBaseCtx.drawImage(parchmentBgImg, 0, 0, cw, ch);
                    mmBaseCtx.imageSmoothingEnabled = true;
                } else {
                    var pg = mmBaseCtx.createRadialGradient(cw * 0.5, ch * 0.48, cw * 0.12, cw * 0.5, ch * 0.5, cw * 0.72);
                    pg.addColorStop(0, '#dfd0ab');
                    pg.addColorStop(0.68, '#ccb687');
                    pg.addColorStop(1, '#9f8252');
                    mmBaseCtx.fillStyle = pg;
                    mmBaseCtx.fillRect(0, 0, cw, ch);
                }
                mmBaseCtx.strokeStyle = 'rgba(72,50,24,0.16)';
                mmBaseCtx.lineWidth = 0.7;
                for (var gl = 1; gl < 8; gl++) {
                    var posG = Math.round((cw / 8) * gl) + 0.5;
                    mmBaseCtx.beginPath(); mmBaseCtx.moveTo(posG, 0); mmBaseCtx.lineTo(posG, ch); mmBaseCtx.stroke();
                    mmBaseCtx.beginPath(); mmBaseCtx.moveTo(0, posG); mmBaseCtx.lineTo(cw, posG); mmBaseCtx.stroke();
                }
            }
            for (var u = 0; u < mapData.width; u++) {
                for (var v = 0; v < mapData.height; v++) {
                    var g = mapData.getGround(u, v);
                    var p = mapData.getProp(u, v);
                    var blocked = !mapData.isWalkable(u, v);
                    if (isParch) {
                        var pCol = null;
                        if (g === G.WATER) pCol = 'rgba(72,52,32,0.28)';
                        else if (p === P.PILLAR) pCol = '#4a351c';
                        else if (blocked || p === P.WALL) pCol = 'rgba(62,44,24,0.44)';
                        else if (g === G.SAFE) pCol = 'rgba(130,96,38,0.34)';
                        else if (g === G.ALTAR) pCol = 'rgba(138,42,30,0.26)';
                        else if (g === G.ROAD) pCol = 'rgba(150,118,68,0.32)';
                        else if (g === G.STONE) pCol = 'rgba(116,92,56,0.14)';
                        if (pCol) {
                            mmBaseCtx.fillStyle = pCol;
                            mmBaseCtx.fillRect(u * cellW, v * cellH, Math.ceil(cellW), Math.ceil(cellH));
                        }
                        if (p === P.PILLAR) {
                            mmBaseCtx.strokeStyle = '#24170a';
                            mmBaseCtx.lineWidth = 1;
                            mmBaseCtx.strokeRect(u * cellW + 0.5, v * cellH + 0.5, Math.max(3, cellW - 1), Math.max(3, cellH - 1));
                        }
                        continue;
                    }
                    var col = isDungeon ? '#292420' : '#1b3524';
                    if (arenaTheme === 'thunder_spire') {
                        col = '#1e293b';
                        if (g === G.WATER) col = '#071121';
                        else if (p === P.PILLAR) col = '#38bdf8';
                        else if (blocked || p === P.WALL) col = '#334155';
                        else if (g === G.SAFE) col = '#854d0e';
                        else if (g === G.ROAD) col = '#4a607a';
                        else if (g === G.ALTAR) col = '#1d3b5c';
                        else if (g === G.STONE) col = '#2b4159';
                    } else if (arenaTheme === 'blood_forge') {
                        col = '#292120';
                        if (g === G.WATER) col = '#b91c1c';
                        else if (p === P.PILLAR) col = '#f97316';
                        else if (blocked || p === P.WALL) col = '#1c1917';
                        else if (g === G.SAFE) col = '#854d0e';
                        else if (g === G.ROAD) col = '#57463d';
                        else if (g === G.ALTAR) col = '#5c191e';
                        else if (g === G.STONE) col = '#322926';
                    } else if (arenaTheme === 'undead_throne') {
                        col = '#1e293b';
                        if (g === G.WATER) col = '#09141d';
                        else if (p === P.PILLAR) col = '#2dd4bf';
                        else if (blocked || p === P.WALL) col = '#141b24';
                        else if (g === G.SAFE) col = '#854d0e';
                        else if (g === G.ROAD) col = '#6b2128';
                        else if (g === G.ALTAR) col = '#1e3f49';
                        else if (g === G.STONE) col = '#2c3746';
                    } else if (arenaTheme === 'wind_citadel') {
                        col = '#1c2633';
                        if (g === G.WATER) col = '#060d18';
                        else if (p === P.PILLAR) col = '#e2e8f0';
                        else if (blocked || p === P.WALL) col = '#182230';
                        else if (g === G.SAFE) col = '#854d0e';
                        else if (g === G.ROAD) col = '#3d4f66';
                        else if (g === G.ALTAR) col = '#1b384d';
                        else if (g === G.STONE) col = '#263242';
                    } else {
                        if (g === G.WATER) col = '#0c4a6e';
                        else if (blocked || p === P.WALL || p === P.PILLAR || p === P.TREE) col = p === P.TREE ? '#14331d' : '#475569';
                        else if (g === G.SAFE) col = '#854d0e';
                        else if (g === G.ROAD) col = isDungeon ? '#574f47' : '#78716c';
                        else if (g === G.ALTAR) col = '#4c1d24';
                        else if (g === G.STONE) col = isDungeon ? '#36302a' : '#334155';
                    }
                    mmBaseCtx.fillStyle = col;
                    mmBaseCtx.fillRect(u * cellW, v * cellH, Math.ceil(cellW), Math.ceil(cellH));
                }
            }
            if (isParch) {
                // 羊皮紙副本戰術標註：祭壇王位、石柱掩體圈、古墨羅盤 N 與外框壓痕
                if (mapData.altarCenter) {
                    var ax = (mapData.altarCenter.u + 0.5) * cellW;
                    var ay = (mapData.altarCenter.v + 0.5) * cellH;
                    mmBaseCtx.strokeStyle = 'rgba(138,28,22,0.78)';
                    mmBaseCtx.lineWidth = 1.4;
                    mmBaseCtx.beginPath(); mmBaseCtx.arc(ax, ay, 14, 0, Math.PI * 2); mmBaseCtx.stroke();
                    mmBaseCtx.font = '12px ' + L1_PIXEL_FONT_STACK;
                    mmBaseCtx.fillStyle = '#5e1610';
                    mmBaseCtx.textAlign = 'center';
                    mmBaseCtx.fillText('王位', ax, Math.max(13, ay - 16));
                }
                if (Array.isArray(mapData.coverPillars) && mapData.coverPillars.length) {
                    mmBaseCtx.fillStyle = '#332312';
                    mmBaseCtx.strokeStyle = '#efe2c0';
                    mmBaseCtx.lineWidth = 0.8;
                    for (var cpi = 0; cpi < mapData.coverPillars.length; cpi++) {
                        var cp = mapData.coverPillars[cpi];
                        var cxP = (cp.u + 0.5) * cellW;
                        var cyP = (cp.v + 0.5) * cellH;
                        mmBaseCtx.fillRect(cxP - 3, cyP - 3, 6, 6);
                        mmBaseCtx.strokeRect(cxP - 3, cyP - 3, 6, 6);
                    }
                }
                // 古典羅盤指標（右上角）
                mmBaseCtx.strokeStyle = '#473018';
                mmBaseCtx.lineWidth = 1.1;
                mmBaseCtx.beginPath(); mmBaseCtx.arc(cw - 18, 18, 11, 0, Math.PI * 2); mmBaseCtx.stroke();
                mmBaseCtx.fillStyle = '#5e1610';
                mmBaseCtx.beginPath(); mmBaseCtx.moveTo(cw - 18, 8); mmBaseCtx.lineTo(cw - 15, 18); mmBaseCtx.lineTo(cw - 21, 18); mmBaseCtx.closePath(); mmBaseCtx.fill();
                mmBaseCtx.font = '12px ' + L1_PIXEL_FONT_STACK;
                mmBaseCtx.fillStyle = '#2e1d0d';
                mmBaseCtx.textAlign = 'center';
                mmBaseCtx.fillText('N', cw - 18, 37);
                mmBaseCtx.strokeStyle = 'rgba(66,44,20,0.65)';
                mmBaseCtx.lineWidth = 2;
                mmBaseCtx.strokeRect(1, 1, cw - 2, ch - 2);
            }
        }

        function renderMinimap() {
            if (!mmCtx || ui.minimapCollapsed || !mapData) return;
            var cw = mmCanvas.width;
            var ch = mmCanvas.height;
            var cellW = cw / mapData.width;
            var cellH = ch / mapData.height;
            var isParch = ui.minimapMode === 'parchment';
            mmCtx.drawImage(mmBaseCanvas, 0, 0);

            if (mapData.portalPoint) {
                var ptx = (mapData.portalPoint.u + 0.5) * cellW;
                var pty = (mapData.portalPoint.v + 0.5) * cellH;
                mmCtx.fillStyle = isParch ? '#3b5998' : '#38bdf8';
                mmCtx.beginPath();
                mmCtx.arc(ptx, pty, isParch ? 4.2 : 3.4, 0, Math.PI * 2);
                mmCtx.fill();
            }
            var portalList = Array.isArray(mapData.portals) && mapData.portals.length
                ? mapData.portals
                : (mapData.dungeonPortal ? [mapData.dungeonPortal] : []);
            for (var dpli = 0; dpli < portalList.length; dpli++) {
                var dpItem = portalList[dpli];
                var dpx = (dpItem.u + 0.5) * cellW;
                var dpy = (dpItem.v + 0.5) * cellH;
                mmCtx.fillStyle = isParch ? '#6d28d9' : '#c084fc';
                mmCtx.beginPath();
                mmCtx.arc(dpx, dpy, isParch ? 4.8 : 4.0, 0, Math.PI * 2);
                mmCtx.fill();
                mmCtx.strokeStyle = isParch ? '#fff4d6' : '#fde047';
                mmCtx.lineWidth = 1.2;
                mmCtx.stroke();
                if (isParch) {
                    mmCtx.font = '12px ' + L1_PIXEL_FONT_STACK;
                    mmCtx.fillStyle = '#3b1566';
                    mmCtx.textAlign = 'center';
                    mmCtx.fillText('傳點', Math.max(16, Math.min(cw - 16, dpx)), Math.max(11, dpy - 7));
                }
            }

            if (engine.state.path && engine.state.path.length > 0) {
                mmCtx.strokeStyle = isParch ? 'rgba(30,64,130,0.85)' : 'rgba(125,211,252,0.75)';
                mmCtx.lineWidth = 1.6;
                mmCtx.beginPath();
                mmCtx.moveTo(engine.player.u * cellW, engine.player.v * cellH);
                for (var pi = 0; pi < engine.state.path.length; pi++) {
                    var wp = engine.state.path[pi];
                    var pu = wp.exact ? wp.u : (wp.u + 0.5);
                    var pv = wp.exact ? wp.v : (wp.v + 0.5);
                    mmCtx.lineTo(pu * cellW, pv * cellH);
                }
                mmCtx.stroke();
            }

            for (var mi = 0; mi < engine.state.mobs.length; mi++) {
                var mb = engine.state.mobs[mi];
                if (mb.state === combatApi.MOB_STATES.DEAD) continue;
                var mx = mb.u * cellW;
                var my = mb.v * cellH;
                mmCtx.fillStyle = mb.role === 'boss' ? (isParch ? '#991b1b' : '#facc15') : (mb.role === 'elite' ? '#d97706' : '#dc2626');
                mmCtx.beginPath();
                mmCtx.arc(mx, my, mb.role === 'boss' ? 5.2 : (mb.role === 'elite' ? 3.5 : 2.6), 0, Math.PI * 2);
                mmCtx.fill();
                if (mb.role === 'boss') {
                    mmCtx.strokeStyle = isParch ? '#fef08a' : '#ef4444';
                    mmCtx.lineWidth = 1.8;
                    mmCtx.beginPath();
                    mmCtx.arc(mx, my, 6.4, 0, Math.PI * 2);
                    mmCtx.stroke();
                }
                if (engine.state.targetMobUid === mb.uid) {
                    mmCtx.strokeStyle = '#ffffff';
                    mmCtx.lineWidth = 1.4;
                    mmCtx.beginPath();
                    mmCtx.arc(mx, my, 5.4, 0, Math.PI * 2);
                    mmCtx.stroke();
                }
            }

            var compListMm = engine.state.companions || [];
            for (var cmi = 0; cmi < compListMm.length; cmi++) {
                var cm = compListMm[cmi];
                var cmx = cm.u * cellW;
                var cmy = cm.v * cellH;
                mmCtx.fillStyle = cm.state === 'DOWNED' ? '#64748b' : (isParch ? '#15803d' : '#4ade80');
                mmCtx.beginPath();
                mmCtx.arc(cmx, cmy, 3.0, 0, Math.PI * 2);
                mmCtx.fill();
            }

            var px = engine.player.u * cellW;
            var py = engine.player.v * cellH;
            mmCtx.fillStyle = isParch ? '#1d4ed8' : '#38bdf8';
            mmCtx.strokeStyle = '#ffffff';
            mmCtx.lineWidth = 1.5;
            mmCtx.beginPath();
            mmCtx.arc(px, py, 4.4, 0, Math.PI * 2);
            mmCtx.fill();
            mmCtx.stroke();

            if (mmCoordEl) {
                mmCoordEl.textContent = Math.floor(engine.player.u) + ', ' + Math.floor(engine.player.v);
            }
        }

        if (mmToggleEl && mmBodyEl) {
            mmToggleEl.addEventListener('click', function () {
                this.blur();
                ui.minimapCollapsed = !ui.minimapCollapsed;
                mmBodyEl.style.display = ui.minimapCollapsed ? 'none' : '';
                mmToggleEl.textContent = ui.minimapCollapsed ? '＋' : '—';
                if (!ui.minimapCollapsed) renderMinimap();
            });
        }

        if (mmCanvas) {
            mmCanvas.addEventListener('click', function (ev) {
                if (engine.player.dead) return;
                var rect = mmCanvas.getBoundingClientRect();
                var rx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
                var ry = Math.max(0, Math.min(1, (ev.clientY - rect.top) / Math.max(1, rect.height)));
                var gu = Math.max(0.5, Math.min(mapData.width - 0.5, rx * mapData.width));
                var gv = Math.max(0.5, Math.min(mapData.height - 0.5, ry * mapData.height));
                var tu = Math.floor(gu);
                var tv = Math.floor(gv);
                var mr = engine.dispatchCommand({ type: 'move_tile', u: tu, v: tv, exactU: gu, exactV: gv, cancelAuto: true });
                if (mr && mr.ok) {
                    showToast('雷達導航至 (' + tu + ', ' + tv + ')', '#7dd3fc');
                }
                renderMinimap();
                syncHud();
            });
        }

        bakeMinimapBase();
        if (ui.sfxEnabled) rpgSfx.warmup();

        function applyQuality(nextQuality) {
            if (nextQuality === 'hd') nextQuality = 'hd2d';
            if (!QUALITY_LABELS[nextQuality]) return false;
            ui.quality = nextQuality;
            qualityBtnEl.title = QUALITY_LABELS[nextQuality];
            qualityBtnEl.setAttribute('data-quality', nextQuality);
            qualityBtnEl.classList.toggle('is-active', nextQuality === 'hd2d');
            syncHotbarIcons();
            if (sceneRef && sceneRef.applyQualityVisuals) {
                sceneRef.applyQualityVisuals(nextQuality);
            }
            var desc = nextQuality === 'hd2d' ? 'HD-2D 原味混搭（高清場景＋原版精靈）'
                : (nextQuality === 'classic' ? '純經典模式' : '省電模式');
            appendLog('畫質已切換為【' + desc + '】', '#c4b5fd');
            return true;
        }

        function setAppearance(spec) {
            spec = spec || {};
            if (spec.avatar) ui.appearance.avatar = spec.avatar;
            if (spec.wpnKey) ui.appearance.wpnKey = spec.wpnKey;
            if (spec.morph !== undefined) ui.appearance.morph = spec.morph || null;
            engine.player.speedTilesPerSec = ui.appearance.morph ? MORPH_WALK_SPEED : BASE_WALK_SPEED;
            if (morphBtnEl) {
                morphBtnEl.title = '切換變身外觀：' + (ui.appearance.morph || '本尊');
                morphBtnEl.classList.toggle('is-active', !!ui.appearance.morph);
            }
            if (sceneRef) {
                if (sceneRef.playerLabel) {
                    sceneRef.playerLabel.setText(ui.appearance.morph ? String(ui.appearance.morph) : String(ui.appearance.avatar));
                }
                if (sceneRef.ensureAppearanceLoaded) {
                    sceneRef.ensureAppearanceLoaded(ui.appearance);
                }
                if (sceneRef.spawnSpriteFx && ui.quality !== 'powersave') {
                    var pp = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                    sceneRef.spawnSpriteFx('fx_teleport', 7, pp.x, pp.y - 18, { scale: 1.15, fps: 16 });
                }
                rpgSfx.playSpell('傳送術');
            }
            appendLog('外觀已切換為【' + (ui.appearance.morph ? ('變身：' + ui.appearance.morph) : (ui.appearance.avatar + ' / ' + ui.appearance.wpnKey)) + '】', '#fde68a');
            return Object.assign({}, ui.appearance);
        }

        function applyCompanionPreset(presetId) {
            var nextId = presetId;
            var liveNow = readCompanionsFromPlayer();
            if (hasLiveRole) nextId = 'live_party';
            if (!nextId) {
                var orderP = liveNow.length > 0 ? ['live_party'].concat(COMPANION_PRESET_ORDER) : COMPANION_PRESET_ORDER;
                var curPIdx = orderP.indexOf(ui.partyPreset);
                nextId = orderP[(curPIdx + 1) % orderP.length];
            }
            ui.partyPreset = nextId;
            var nextList = nextId === 'live_party' ? liveNow : buildPresetCompanions(nextId, engine.player.lv);
            if (engine.setCompanions) engine.setCompanions(nextList);
            if (sceneRef) {
                if (sceneRef.queueCompanionAssets) {
                    var cAdded = sceneRef.queueCompanionAssets(nextList, { criticalOnly: false });
                    if (cAdded > 0 && sceneRef._kickLoader) sceneRef._kickLoader();
                }
                if (sceneRef.rebuildCompanionVisuals) sceneRef.rebuildCompanionVisuals();
                if (sceneRef.applyQualityVisuals) sceneRef.applyQualityVisuals(ui.quality);
            }
            var lbl = COMPANION_PRESET_LABELS[nextId] || nextId;
            showToast(lbl, '#86efac');
            appendLog('切換同行編隊：【' + lbl + '】', '#86efac');
            renderMinimap();
            syncHud();
            return nextId;
        }

        function resolveOpeningZoom(mData) {
            if (!mData || !mData.isBossHall) return 1.0;
            // 黑長者雷霆高台跨距較長：在標準桌機矮螢幕（<880px，如 1280x800）採 1.06x 讓頭目全身落於 BOSS 血條下、主角隊伍站穩石橋；高螢幕維持 1.25x
            if ((mData.bossId === 'blackelder' || mData.bossId === 'elder') && typeof window !== 'undefined' && window.innerHeight > 600 && window.innerHeight < 880) {
                return 1.06;
            }
            return 1.25;
        }

        function computeOpeningCamFocus(pu, pv) {
            var w = ui.lockOpeningFocus ? 1 : Math.max(0, ui.openingCamBlend || 0);
            if (w > 0.001 && mapData && mapData.isBossHall && mapData.altarCenter) {
                // 鎖定靜態祭壇圓心（不追蹤會晃動的 BOSS 活體座標），兼顧王的完整身影與石橋主角，並杜絕載入漂移
                var isThunderSpire = (mapData.bossId === 'blackelder' || mapData.bossId === 'elder');
                var isShortBlackElder = (isThunderSpire && typeof window !== 'undefined' && window.innerHeight > 600 && window.innerHeight < 880);
                var baseWeight = isShortBlackElder ? 0.65 : (isThunderSpire ? 0.54 : 0.58);
                var bw = baseWeight * w;
                return iso.gridToWorld(
                    pu * (1 - bw) + mapData.altarCenter.u * bw,
                    pv * (1 - bw) + mapData.altarCenter.v * bw,
                    originX,
                    originY
                );
            }
            return iso.gridToWorld(pu, pv, originX, originY);
        }

        function syncModalOpenClass() {
            if (typeof document === 'undefined' || !document.documentElement) return;
            var anyOpen = !!(
                (bossHallModalEl && bossHallModalEl.style.display === 'flex')
                || (battleReportModalEl && battleReportModalEl.style.display === 'flex')
                || (exitModalEl && exitModalEl.style.display === 'flex')
            );
            document.documentElement.classList.toggle('l1-rpg-modal-open', anyOpen);
        }

        function switchMap(nextMapId, mobCountOverride, spawnU, spawnV, mapOpts) {
            if (!maps.createMapById) return false;
            var targetId = nextMapId || 'talking_island_outskirts';
            if (bossHallModalEl) bossHallModalEl.style.display = 'none';
            if (battleReportModalEl) battleReportModalEl.style.display = 'none';
            syncModalOpenClass();
            mapData = maps.createMapById(targetId, options.seed || 20261128, mapOpts);
            hallTacticState = null;
            lastHallTacticSyncSec = -999;
            if (engine && typeof engine.dispatchCommand === 'function') {
                engine.dispatchCommand({ type: 'clear_manual_tactic' });
            }
            var bhCfg = (targetId === 'boss_hall' && mapOpts) ? {
                bossId: mapOpts.bossId || 'blackelder',
                difficulty: mapOpts.difficulty || 'practice',
                formalMode: !!mapOpts.formalMode,
                lootOpts: mapOpts.lootOpts || null
            } : null;
            engine.setMap(mapData, mobCountOverride || 12, bhCfg);
            if (spawnU != null && spawnV != null) {
                engine.player.u = spawnU;
                engine.player.v = spawnV;
                engine.player.prevU = spawnU;
                engine.player.prevV = spawnV;
                var comMove = engine.state.companions || [];
                for (var cpi = 0; cpi < comMove.length; cpi++) {
                    comMove[cpi].u = spawnU + ((cpi % 2 === 0 ? -1 : 1) * 0.75);
                    comMove[cpi].v = spawnV + 0.6 + Math.floor(cpi / 2) * 0.6;
                    comMove[cpi].prevU = comMove[cpi].u;
                    comMove[cpi].prevV = comMove[cpi].v;
                }
            }
            ui.portalCooldownSec = 2.0;
            ui.lockOpeningFocus = !!(mapData && mapData.isBossHall);
            ui.openingCamBlend = (mapData && mapData.isBossHall) ? 1.0 : 0;
            if (!ui.manualZoomLocked) {
                ui.zoom = resolveOpeningZoom(mapData);
                var zBtn = hudLayer.querySelector('#rpg-btn-reset-cam');
                if (zBtn) {
                    zBtn.title = '切換鏡頭倍率（目前 ' + ui.zoom.toFixed(2) + 'x）';
                }
            }
            if (mapTitleEl) mapTitleEl.textContent = mapData.title;
            if (sceneRef && sceneRef.rebuildMapScene) {
                sceneRef.rebuildMapScene();
            }
            bakeMinimapBase();
            renderMinimap();
            rpgSfx.playSpell('傳送術');
            rpgBgm.playForMap(mapData);
            appendLog('已傳送至【' + mapData.title + '】', '#c084fc');
            syncHud();
            return true;
        }

        function formatSecLabel(sec) {
            var s = Math.max(0, Math.ceil(Number(sec) || 0));
            if (s >= 60) return Math.floor(s / 60) + 'm' + (s % 60 > 0 ? (s % 60) + 's' : '');
            return s + 's';
        }

        var hallEntering = false;
        async function enterBossHall(bossId, difficulty, formalMode, payTicket) {
            if (hallEntering) return { ok: false, reason: 'entering_in_progress' };
            hallEntering = true;
            try {
                var bId = bossId || hallState.selectedBossId || 'blackelder';
                var diff = difficulty || hallState.selectedDifficulty || 'practice';
                var wantFormal = !!formalMode;
                if (wantFormal && hallState.trialLabel) {
                    showToast('試穿沙盒僅限隔離練習，不可正式領獎', '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, reason: 'trial_mode_isolated' };
                }
                var hasLiveRole = !!(typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel);

                // P0 守衛：先驗冷卻與門票扣款，未通過前絕不套用角色數值或清掉陣亡狀態，防止免費原地復活！
                if (wantFormal) {
                    if (diff === 'practice') {
                        showToast('體驗版限免費練習，正式討伐請選原版真身或英雄強化', '#fbbf24');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'practice_tier_no_formal_loot' };
                    }
                    if (bossHallLedger && typeof bossHallLedger.setScopeKey === 'function') {
                        bossHallLedger.setScopeKey(resolveLedgerScopeKey());
                    }
                    if (!saveBridge || !saveBridge.getStats().liveSyncEnabled) {
                        if (saveBridge) {
                            var enRes = await saveBridge.enableLiveSync();
                            if (!enRes.ok) {
                                showToast(translateSyncError(enRes.reason), '#fbbf24');
                                reshowDefeatReportIfDead();
                                return enRes;
                            }
                            if (engine.setLiveSyncMode) engine.setLiveSyncMode(true);
                        }
                    }
                    if (bossHallLedger) {
                        var lpGold = (typeof player !== 'undefined' && player && player.cls) ? (Number(player.gold) || 0) : 0;
                        var gate = bossHallLedger.canEnterFormal(bId, diff, Date.now(), lpGold);
                        if (!gate.ok && gate.reason === 'cooldown_active') {
                            var rushCost = gate.rushTicketGold || gate.ticketGold;
                            if (!payTicket) {
                                showToast('冷卻尚餘 ' + formatSecLabel(gate.cooldownLeftSec) + '（可付 ' + rushCost.toLocaleString() + ' 金急襲或免費練習）', '#fbbf24');
                                reshowDefeatReportIfDead();
                                return gate;
                            }
                            var ded = saveBridge ? saveBridge.deductGoldForTicket(rushCost, 'boss_hall_' + bId) : { ok: false, reason: 'no_bridge' };
                            if (!ded.ok) {
                                showToast(translateSyncError(ded.reason, rushCost), '#f87171');
                                reshowDefeatReportIfDead();
                                return ded;
                            }
                            if (typeof bossHallLedger.consumeRushTicket === 'function') bossHallLedger.consumeRushTicket(bId, Date.now());
                            appendLog('已支付 ' + rushCost.toLocaleString() + ' 金幣急襲門票進入正式討伐！', '#fde047');
                        }
                    }
                } else if (saveBridge && saveBridge.getStats().liveSyncEnabled && hasLiveRole) {
                    saveBridge.disableLiveSync();
                    if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                }

                // 通過全部閘門後才套用本尊數值、外觀與血量
                if (hasLiveRole) {
                    var syncedNow = readSandboxPlayerPreset();
                    applyPlayerStatsObj(syncedNow);
                    if (syncedNow.avatar || syncedNow.wpnKey || syncedNow.morph !== undefined) {
                        ui.appearance.avatar = syncedNow.avatar || ui.appearance.avatar;
                        ui.appearance.wpnKey = syncedNow.wpnKey || ui.appearance.wpnKey;
                        ui.appearance.morph = syncedNow.morph || null;
                    }
                    if (embeddedClient && typeof document !== 'undefined' && document.documentElement) {
                        document.documentElement.classList.add('l1-rpg-live-buffs');
                        try { if (typeof renderStatusIconBar === 'function') renderStatusIconBar(); } catch (eBar2) {}
                    }
                }
                hallState.selectedBossId = bId;
                hallState.selectedDifficulty = diff;
                hallState.formalEntry = wantFormal;
                engine.player.unlimitedPracticePot = !wantFormal && hasLiveRole;
                var liveNow = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
                if (!wantFormal && !liveNow && !hasLiveRole && !hallState.trialLabel) {
                    if (bossHallApi && bossHallApi.recommendedSandboxTier && bossHallApi.SANDBOX_POWER_ORDER) {
                        var orderT = bossHallApi.SANDBOX_POWER_ORDER;
                        var recTier = bossHallApi.recommendedSandboxTier(diff, bId);
                        if (orderT.indexOf(hallState.sandboxPowerTier || 'lv55') < orderT.indexOf(recTier)) {
                            applySandboxPowerTier(recTier, true);
                            var rPreset = bossHallApi.SANDBOX_POWER_PRESETS[recTier];
                            if (rPreset) showToast('已自動調整測試戰力至 ' + rPreset.label, '#7dd3fc');
                        }
                    }
                    if (engine.player.dead || engine.player.hp < engine.player.mhp * 0.6) {
                        engine.player.dead = false;
                        engine.player.hp = engine.player.mhp;
                        engine.player.mp = engine.player.mmp;
                    }
                } else if (engine.player.dead || !wantFormal) {
                    engine.player.dead = false;
                    engine.player.hp = engine.player.mhp;
                    engine.player.mp = engine.player.mmp;
                }
                var enterGate = bossHallLedger ? bossHallLedger.canEnterFormal(bId, diff, Date.now(), 0) : null;
                // 與原版對齊：掉寶人數倍率只計存活傭兵（不含寵物／召喚獸）
                var activeMercCnt = (engine && engine.state && Array.isArray(engine.state.companions))
                    ? engine.state.companions.filter(function (c) { return c && c.kind === 'merc' && c.state !== combatApi.COMPANION_STATES.DOWNED; }).length
                    : 0;
                var bossLootOpts = {
                    difficulty: diff,
                    heroicBonusRoll: diff === 'heroic',
                    pityTriggered: !!(wantFormal && diff === 'heroic' && enterGate && enterGate.pityReady),
                    partyDropMult: Math.min(8, 1 + activeMercCnt),
                    relicDropX2: !!(typeof mainPlayerHasEquippedEffect === 'function' && mainPlayerHasEquippedEffect('relicDropX2'))
                };
                switchMap('boss_hall', 1, null, null, { bossId: bId, difficulty: diff, formalMode: wantFormal, lootOpts: bossLootOpts });
                // 開戰進殿堂預設自動鎖王平 A（可隨時點魔龍頭或按 0／WASD 接管）
                if (engine.setAutoCombat) engine.setAutoCombat(true);
                var bossSpawned = (engine.state && engine.state.mobs || []).find(function (mm) { return mm && mm.role === 'boss' && mm.state !== combatApi.MOB_STATES.DEAD; });
                if (bossSpawned) engine.dispatchCommand({ type: 'select_mob', mobUid: bossSpawned.uid });
                try {
                    hallTacticState = null;
                    lastHallTacticSyncSec = -999;
                    if (engine && typeof engine.dispatchCommand === 'function') {
                        engine.dispatchCommand({ type: 'clear_manual_tactic' });
                    }
                    syncBossHallTactics(true);
                } catch (e) {}
                syncHud();
                return { ok: true, bossId: bId, difficulty: diff, formalMode: wantFormal };
            } finally {
                hallEntering = false;
            }
        }

        var BOSS_ACCENTS = {
            blackelder: '#a855f7',
            baphomet: '#ef4444',
            dk: '#f97316',
            elder: '#38bdf8',
            kurt: '#cbd5e1'
        };

        function renderBossHallModal() {
            if (!bossHallBodyEl || !bossHallApi) return;
            if (bossHallLedger && typeof bossHallLedger.setScopeKey === 'function') {
                bossHallLedger.setScopeKey(resolveLedgerScopeKey());
            }
            var hasLiveRole = !!(typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel);
            // P1 修正：選王面板僅做唯讀快照展示，絕不在此呼叫 applyPlayerStatsObj，避免開面板就免費回滿血魔或復活！
            var displaySnap = hasLiveRole ? readSandboxPlayerPreset() : engine.player;
            var order = bossHallApi.BOSS_ORDER || ['blackelder', 'baphomet', 'dk'];
            var diffs = bossHallApi.DIFFICULTY_ORDER || ['practice', 'authentic', 'heroic'];
            var curDiff = hallState.selectedDifficulty || (hasLiveRole ? 'authentic' : 'practice');
            var curBoss = (hallState.selectedBossId && bossHallApi.BOSS_CATALOG[hallState.selectedBossId]) ? hallState.selectedBossId : order[0];
            hallState.selectedBossId = curBoss;
            var lpGold = (typeof player !== 'undefined' && player && player.cls) ? (Number(player.gold) || 0) : null;
            var liveSyncOn = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
            var tierOrder = bossHallApi.SANDBOX_POWER_ORDER || ['lv35', 'lv55', 'lv75'];
            var tierPresets = bossHallApi.SANDBOX_POWER_PRESETS || {};
            var curTier = hallState.sandboxPowerTier || 'lv55';
            var compCount = hasLiveRole ? readCompanionsFromPlayer().length : ((engine && engine.state && engine.state.companions) ? engine.state.companions.length : 0);

            var powerHtml = hallState.trialLabel
                ? '<div class="rpg-hall-power"><span class="rpg-hall-power-lbl" style="color:#ddd6fe">試穿配裝隔離演習中（套用選定配裝能力）</span></div>'
                : (hasLiveRole
                    ? '<div class="rpg-hall-power"><span class="rpg-hall-power-lbl" style="color:#86efac">本尊上陣：Lv.' + Math.floor(displaySnap.lv) + ' ' + (displaySnap.name || '冒險者') + '｜AC ' + Math.floor(displaySnap.ac) + ' · MR ' + Math.floor(displaySnap.mr) + ' · 同行隊伍 ' + compCount + ' 名（完整繼承裝備／Buff／藥水）</span></div>'
                    : ('<div class="rpg-hall-power">'
                        + '<span class="rpg-hall-power-lbl">測試戰力</span>'
                        + tierOrder.map(function (tid) {
                            var tp = tierPresets[tid];
                            if (!tp) return '';
                            var act = curTier === tid;
                            return '<button type="button" data-sandbox-tier="' + tid + '" class="' + (act ? 'is-on' : '') + '">' + tp.label + '</button>';
                        }).join('')
                        + '</div>'));

            var diffBtnsHtml = '<div class="rpg-hall-diffs">' + diffs.map(function (did) {
                var td = bossHallApi.DIFFICULTY_TIERS[did];
                var active = curDiff === did;
                return '<button type="button" data-hall-diff="' + did + '" class="' + (active ? 'is-on' : '') + '">'
                    + td.label + (td.allowFormalLoot ? '（可領真掉寶）' : '（僅練習）')
                    + '</button>';
            }).join('') + '</div>';

            var rosterHtml = order.map(function (bid) {
                var sp = bossHallApi.BOSS_CATALOG[bid];
                var rec = bossHallLedger ? bossHallLedger.getBossRecord(bid) : { bestClearSec: {}, formalClears: 0, practiceClears: 0 };
                var bestSec = rec.bestClearSec && rec.bestClearSec[curDiff] != null ? (rec.bestClearSec[curDiff].toFixed(1) + 's') : '—';
                var cdLeft = bossHallLedger ? bossHallLedger.getCooldownLeftSec(bid, Date.now()) : 0;
                var tierProf = bossHallApi.resolveBossCombatProfile(bid, curDiff, (typeof DB !== 'undefined' && DB.mobs) ? DB.mobs[sp.mobId] : null);
                var cdTxt = cdLeft > 0 ? ('冷卻 ' + formatSecLabel(cdLeft)) : '可正式討伐';
                var isSel = bid === curBoss;
                var artUrl = 'rpg/ui/l1_boss_' + bid + '_hd.jpg?v=l1boss8';
                var accent = BOSS_ACCENTS[bid] || '#d9a441';
                return '<button type="button" data-hall-select="' + bid + '" class="rpg-hall-roster-item' + (isSel ? ' is-selected' : '') + '" style="--boss-accent:' + accent + '">'
                    + '<div class="rpg-hall-thumb" style="background-image:url(\'' + artUrl + '\')"></div>'
                    + '<div class="rpg-hall-rinfo">'
                    + '  <div class="rpg-hall-rname">' + sp.displayName + '</div>'
                    + '  <div class="rpg-hall-rstats">Lv.' + tierProf.lv + ' · HP ' + tierProf.hp.toLocaleString() + '</div>'
                    + '  <div class="rpg-hall-rmeta"><span>最快 ' + bestSec + '</span><span style="color:' + (cdLeft > 0 ? '#fbbf24' : '#86efac') + '">' + cdTxt + '</span></div>'
                    + '</div>'
                    + '</button>';
            }).join('');

            var selSp = bossHallApi.BOSS_CATALOG[curBoss];
            var selRec = bossHallLedger ? bossHallLedger.getBossRecord(curBoss) : { bestClearSec: {}, formalClears: 0, practiceClears: 0 };
            var selBest = selRec.bestClearSec && selRec.bestClearSec[curDiff] != null ? (selRec.bestClearSec[curDiff].toFixed(1) + 's') : '—';
            var selCd = bossHallLedger ? bossHallLedger.getCooldownLeftSec(curBoss, Date.now()) : 0;
            var selProf = bossHallApi.resolveBossCombatProfile(curBoss, curDiff, (typeof DB !== 'undefined' && DB.mobs) ? DB.mobs[selSp.mobId] : null);
            var selCdTxt = selCd > 0 ? ('冷卻剩餘 ' + formatSecLabel(selCd)) : '可正式討伐';
            var selDiffObj = bossHallApi.DIFFICULTY_TIERS[curDiff];
            var formalDisabled = curDiff === 'practice';
            var needTicket = selCd > 0 && !formalDisabled;
            var selGate = bossHallLedger ? bossHallLedger.canEnterFormal(curBoss, curDiff, Date.now(), lpGold || 0) : null;
            var selRushCost = (selGate && selGate.rushTicketGold) ? selGate.rushTicketGold : (selSp.ticketGold || 10000);
            var selPityCnt = (selGate && selGate.pityCount != null) ? selGate.pityCount : 0;
            var selPityMax = (selGate && selGate.pityThreshold) || (bossHallApi.PITY_THRESHOLD || 10);
            var selPityReady = !!(selGate && selGate.pityReady);
            var selBestGrade = (selRec.bestGrade && selRec.bestGrade[curDiff]) ? selRec.bestGrade[curDiff] : '';
            var selArtUrl = 'rpg/ui/l1_boss_' + curBoss + '_hd.jpg?v=l1boss8';
            var mechs = String(selSp.summary || '').split(/\s*[／/]\s*/).filter(Boolean);
            var mechHtml = mechs.map(function (m) {
                return '<span class="rpg-hall-mech-chip">' + m + '</span>';
            }).join('');
            var whItems = null;
            try {
                if (typeof loadWarehouse === 'function') {
                    var whObj = loadWarehouse();
                    if (whObj && Array.isArray(whObj.items)) whItems = whObj.items;
                } else if (typeof warehouse !== 'undefined' && warehouse && Array.isArray(warehouse.items)) {
                    whItems = warehouse.items;
                }
            } catch (eWh) {}
            var curMercCnt = 0;
            try {
                if (engine && engine.state && Array.isArray(engine.state.companions)) {
                    curMercCnt = engine.state.companions.filter(function (c) { return c && c.kind === 'merc'; }).length;
                } else if (hasLiveRole && Array.isArray(player.allies)) {
                    var mcCap = (typeof allyActiveCap === 'function') ? Math.min(7, Number(allyActiveCap()) || 3) : ((player.cls === 'royal' || player.cls === '王族') ? 7 : 3);
                    curMercCnt = Math.min(mcCap, player.allies.filter(Boolean).length);
                }
            } catch (eMc) {}
            var heroicHpMult = (curDiff === 'heroic' && typeof bossHallApi.computeHeroicPartyHpMult === 'function')
                ? bossHallApi.computeHeroicPartyHpMult(curMercCnt)
                : 1;
            var shownBossHp = curDiff === 'heroic' ? Math.round(selProf.hp * heroicHpMult) : selProf.hp;
            var featDrops = (typeof bossHallApi.getBossFeaturedDrops === 'function' && typeof DB !== 'undefined' && DB.items)
                ? bossHallApi.getBossFeaturedDrops(curBoss, DB.items, hasLiveRole ? player : null, whItems)
                : [];
            var featHtml = featDrops.length
                ? ('<div style="display:flex;flex-direction:column;gap:4px">'
                    + '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">'
                    + '  <span class="rpg-hall-mech-title">焦點大寶池（完整原版掉落＋頭目祝福／萬能藥）</span>'
                    + (curDiff === 'heroic'
                        ? ('<span class="rpg-hall-pity' + (selPityReady ? ' is-ready' : '') + '">'
                            + (selPityReady ? '本場英雄保底必出大寶！' : ('英雄大寶保底 ' + selPityCnt + ' / ' + selPityMax))
                            + '</span>')
                        : '')
                    + '</div>'
                    + '<div class="rpg-hall-loot-chips">'
                    + featDrops.map(function (fd) {
                        var cls = 'rpg-hall-drop-chip' + (fd.owned ? ' is-owned' : (fd.isLegend || fd.isRelic ? ' is-legend' : ''));
                        return '<span class="' + cls + '">' + (fd.owned ? '✓ ' : '✦ ') + fd.name + (fd.owned ? '（已持有）' : '') + '</span>';
                    }).join('')
                    + '</div></div>')
                : '';
            var ruleNote = formalDisabled
                ? '體驗版不耗水、不計冷卻，適合演練機制；切至「原版真身」或「英雄強化」可領真實掉寶。'
                : (curDiff === 'heroic'
                    ? ('英雄雙重掉寶＋S/SSS 最高 1.75× 稀有加成與 10 場保底；冷卻 ' + Math.round((selSp.cooldownSec || 600) / 60) + ' 分（急襲 ' + selRushCost.toLocaleString() + ' 金）。')
                    : ('原版掉落＋同行傭兵倍率，通關冷卻 ' + Math.round((selSp.cooldownSec || 600) / 60) + ' 分（急襲 ' + selRushCost.toLocaleString() + ' 金，每日遞增）。'));

            var heroHtml = '<div class="rpg-hall-hero">'
                + '  <div class="rpg-hall-hero-art" style="background-image:url(\'' + selArtUrl + '\')">'
                + '    <div class="rpg-hall-hero-scrim"></div>'
                + '    <div class="rpg-hall-hero-top">'
                + (selBestGrade ? ('<span class="rpg-hall-hero-pill">最高評級：<strong>' + selBestGrade + '</strong></span>') : '')
                + '      <span class="rpg-hall-hero-pill">最快通關：<strong>' + selBest + '</strong></span>'
                + '      <span class="rpg-hall-hero-pill' + (selCd > 0 ? ' is-cd' : '') + '">' + selCdTxt + '</span>'
                + '    </div>'
                + '    <div class="rpg-hall-hero-head">'
                + '      <div class="rpg-hall-hero-arena">' + (selSp.arenaTitle || '') + '</div>'
                + '      <div class="rpg-hall-hero-title">' + selSp.displayName + '</div>'
                + '      <div class="rpg-hall-hero-badges">'
                + '        <span>Lv.' + selProf.lv + '</span>'
                + '        <span>HP ' + shownBossHp.toLocaleString() + (curDiff === 'heroic' && curMercCnt > 0 ? ('（同行 ×' + heroicHpMult.toFixed(2) + '）') : '') + '</span>'
                + '        <span>' + selDiffObj.label + '</span>'
                + '      </div>'
                + '    </div>'
                + '  </div>'
                + '  <div class="rpg-hall-hero-body">'
                + '    <div style="display:flex;flex-direction:column;gap:6px">'
                + '      <div class="rpg-hall-mech-title">頭目核心機制與警戒</div>'
                + '      <div class="rpg-hall-mech-list">' + mechHtml + '</div>'
                +        featHtml
                + '      <div class="rpg-hall-rule-note">' + ruleNote + '</div>'
                + '    </div>'
                + '    <div class="rpg-hall-actions">'
                + '      <button type="button" data-hall-go="' + curBoss + '" data-formal="0" class="rpg-hall-act-secondary">' + (hasLiveRole ? '免費練習（同本尊・不耗水）' : '免費練習') + '</button>'
                + (needTicket
                    ? '<button type="button" data-hall-go="' + curBoss + '" data-formal="1" data-ticket="1" class="rpg-hall-act-primary">付 ' + selRushCost.toLocaleString() + ' 金急襲</button>'
                    : '<button type="button" data-hall-go="' + curBoss + '" data-formal="1" ' + (formalDisabled ? 'disabled ' : '') + 'class="rpg-hall-act-primary">' + (formalDisabled ? '正式討伐（需切換難度）' : '正式討伐（領真掉寶）') + '</button>')
                + '    </div>'
                + '  </div>'
                + '</div>';

            bossHallBodyEl.innerHTML = '<div class="rpg-hall-topbar">'
                + '  <span>點選左側首領切換殿堂焦點，設定難度與戰力後立即開戰</span>'
                + '  <span class="rpg-hall-gold-pill">' + (lpGold != null ? ('正式角色金幣：' + lpGold.toLocaleString()) : '未載入正式角色（僅可免費練習）') + '</span>'
                + '</div>'
                + '<div class="rpg-hall-controls">' + diffBtnsHtml + powerHtml + '</div>'
                + '<div class="rpg-hall-stage">'
                + '  <div class="rpg-hall-roster">' + rosterHtml + '</div>'
                +    heroHtml
                + '</div>'
                + '<div class="rpg-hall-footer">'
                + '  <span style="font-size:11px;color:#9c907b">想散步、測試變身外觀或技能特效？</span>'
                + '  <button type="button" id="rpg-hall-free-roam" style="background:#14532d;color:#dcfce7;border:1px solid #4ade80;border-radius:0;padding:6px 14px;cursor:pointer;font-size:12px;font-weight:700">自由試跑／變身展示（說話之島村外）</button>'
                + '</div>';

            bossHallBodyEl.querySelectorAll('[data-hall-select]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    hallState.selectedBossId = btn.getAttribute('data-hall-select') || order[0];
                    renderBossHallModal();
                });
            });

            bossHallBodyEl.querySelectorAll('[data-sandbox-tier]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var tid = btn.getAttribute('data-sandbox-tier');
                    applySandboxPowerTier(tid, false);
                    renderBossHallModal();
                });
            });

            bossHallBodyEl.querySelectorAll('[data-hall-diff]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    hallState.selectedDifficulty = btn.getAttribute('data-hall-diff') || 'practice';
                    renderBossHallModal();
                });
            });
            bossHallBodyEl.querySelectorAll('[data-hall-go]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var bid = btn.getAttribute('data-hall-go');
                    var isFormal = btn.getAttribute('data-formal') === '1';
                    var useTicket = btn.getAttribute('data-ticket') === '1';
                    enterBossHall(bid, hallState.selectedDifficulty, isFormal, useTicket);
                });
            });
            var freeRoamBtn = bossHallBodyEl.querySelector('#rpg-hall-free-roam');
            if (freeRoamBtn) {
                freeRoamBtn.addEventListener('click', function () {
                    if (mapData && mapData.mapId === 'talking_island_outskirts') {
                        if (bossHallModalEl) bossHallModalEl.style.display = 'none';
                        syncModalOpenClass();
                        showToast('已進入自由試跑／變身展示（說話之島村外）', '#86efac');
                    } else {
                        switchMap('talking_island_outskirts');
                    }
                });
            }
        }

        function openBossHallModal() {
            if (!bossHallModalEl) return;
            renderBossHallModal();
            if (bossHallBodyEl) bossHallBodyEl.scrollTop = 0;
            bossHallModalEl.style.display = 'flex';
            syncModalOpenClass();
        }

        // 殿堂內陣亡不顯示 #rpg-death-banner，改由敗退報告三顆按鈕負責復活；
        // 因此陣亡期間報告不可被關掉（Close/Esc），從「切換目標王」選單退出時要回到報告，否則會卡在死亡狀態無入口。
        function isDeadInBossHall() {
            return !!(engine && engine.player && engine.player.dead && mapData && mapData.isBossHall);
        }
        function reshowDefeatReportIfDead() {
            if (isDeadInBossHall() && hallState.lastReport && battleReportModalEl) battleReportModalEl.style.display = 'flex';
            syncModalOpenClass();
        }

        function showBattleReportModal(report, recInfo) {
            if (!battleReportModalEl || !battleReportBodyEl || !report) return;
            hallState.lastReport = report;
            var repCloseEl = hudLayer.querySelector('#rpg-report-close');
            if (repCloseEl) repCloseEl.style.visibility = isDeadInBossHall() ? 'hidden' : '';
            var isWin = report.outcome === 'victory';
            if (battleReportTitleEl) {
                battleReportTitleEl.textContent = (isWin ? '討伐勝利｜' : '討伐敗退｜') + report.bossName + '（' + (report.difficultyLabel || report.difficulty) + '）';
                battleReportTitleEl.style.color = isWin ? '#f8dc92' : '#f2a298';
            }
            var gradeObj = report.grade || null;
            var gradeHtml = gradeObj
                ? '<span class="rpg-rep-grade" style="color:' + (gradeObj.color || '#fde047') + '">' + gradeObj.label + '</span>'
                : '';
            var mvpHtml = report.mvp
                ? '<div class="rpg-rep-banner' + (isWin ? ' is-win' : ' is-loss') + '">'
                + '  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' + gradeHtml + '<span class="rpg-rep-mvp-tag">' + report.mvp.title + '</span><strong class="rpg-rep-mvp-name">' + report.mvp.name + '</strong></div>'
                + '  <div class="rpg-rep-meta"><span>' + (isWin ? '通關耗時' : '戰鬥耗時') + ' <strong>' + Number(report.elapsedSec || 0).toFixed(1) + 's</strong></span>'
                + (recInfo && recInfo.isNewRecord ? ' <span class="rpg-rep-newrec">新紀錄</span>' : '')
                + ' <span>｜ 團隊 DPS <strong class="rpg-rep-dps">' + report.teamDps + '</strong></span></div>'
                + '</div>'
                : '';

            var rows = (report.members || []).map(function (m) {
                var isMvp = report.mvp && report.mvp.uid === m.uid;
                return '<div class="rpg-rep-row' + (isMvp ? ' is-mvp' : '') + '">'
                    + '<div class="rpg-rep-row-head">'
                    + '  <strong class="rpg-rep-row-name">' + m.name + (isMvp ? ' [MVP]' : '') + '</strong>'
                    + '  <span class="rpg-rep-row-dmg">' + m.damageDealt.toLocaleString() + ' 傷 (' + m.dps + ' DPS · ' + m.dmgSharePct + '%)</span>'
                    + '</div>'
                    + '<div class="rpg-rep-bar-track"><div class="rpg-rep-bar-fill" style="width:' + Math.max(2, Math.min(100, m.dmgSharePct)) + '%"></div></div>'
                    + '<div class="rpg-rep-row-stats">'
                    + '  <span>承傷 ' + m.damageTaken.toLocaleString() + '</span>'
                    + '  <span>治療 ' + m.healingDone.toLocaleString() + '</span>'
                    + '  <span>斷招 ' + m.interrupts + '</span>'
                    + '  <span>閃招 ' + m.dodges + '</span>'
                    + (m.downedCount > 0 ? '<span class="rpg-rep-downed">重傷 ' + m.downedCount + '</span>' : '')
                    + '</div>'
                    + '</div>';
            }).join('');

            var loot = report.loot || { exp: 0, gold: 0, drops: [] };
            var dropsArr = Array.isArray(loot.drops) ? loot.drops : [];
            var majorDrops = dropsArr.filter(function (d) {
                return bossHallApi && typeof bossHallApi.isMajorLootDrop === 'function'
                    ? bossHallApi.isMajorLootDrop(d)
                    : !!(d && (d.rarity === 'epic' || d.rarity === 'legendary' || d.blessed || d.isPity || d.isPanacea));
            });
            var formatDropLabel = function (d) {
                if (!d) return '';
                var tags = [];
                if (d.blessed) tags.push('祝福');
                if (d.isPanacea) tags.push('萬能藥');
                if (d.isPity) tags.push('保底');
                if (d.isHeroicBonus) tags.push('英雄加碼');
                return (d.blessed ? '祝福的 ' : '') + d.name + (tags.length ? ' [' + tags.join('·') + ']' : '');
            };
            var jackpotHtml = (isWin && majorDrops.length > 0)
                ? '<div class="rpg-rep-jackpot">✦ 傳說出貨！' + majorDrops.map(formatDropLabel).join('、') + '</div>'
                : '';
            var dropsStr = dropsArr.length ? dropsArr.map(formatDropLabel).join('、') : '無';
            var pityNote = (isWin && report.formalMode && report.difficulty === 'heroic' && recInfo && recInfo.pityThreshold)
                ? (' ｜ ' + (recInfo.pityReset ? '英雄保底已重置' : ('英雄保底 ' + recInfo.pityCount + '/' + recInfo.pityThreshold)))
                : '';
            var lootHtml = '<div class="rpg-rep-loot">'
                + '<strong>戰利品（' + (!isWin ? '敗退無獎勵' : (report.writeSkipped ? '寫入權已轉移・未寫入存檔' : (report.formalMode ? '已寫入正式存檔' : '測試練習模擬'))) + '）：</strong>'
                + 'EXP +' + (loot.exp || 0).toLocaleString() + '｜金幣 +' + (loot.gold || 0).toLocaleString() + pityNote
                + '<br>掉落：<span class="rpg-rep-loot-drops">' + dropsStr + '</span>'
                + '</div>';

            var mech = report.mechanics;
            var mechInner = '';
            if (mech && report.bossId === 'elder') {
                mechInner = '雷電能量 斷招 <strong>' + (mech.channelInterrupts || 0) + '</strong>／蓄滿 <strong>' + (mech.channelReleased || 0) + '</strong>'
                    + ' ｜ 幻影擊破 <strong>' + (mech.addsKilled || 0) + '/' + (mech.addsSummoned || 0) + '</strong>';
            } else if (mech && report.bossId === 'kurt') {
                mechInner = '盾擊 命中 <strong>' + (mech.shieldBashHits || 0) + '</strong>／閃開 <strong>' + (mech.shieldBashDodged || 0) + '</strong>'
                    + ' ｜ 架勢反彈 <strong>' + (mech.stanceReflectDmg || 0).toLocaleString() + '</strong>'
                    + ' ｜ 審判落雷 波及 <strong>' + (mech.judgmentVictims || 0) + '</strong> 人次';
            }
            var mechHtml = mechInner
                ? '<div id="rpg-rep-mech" class="rpg-rep-mech">' + mechInner + '</div>'
                : '';
            battleReportBodyEl.innerHTML = jackpotHtml
                + mvpHtml
                + mechHtml
                + '<div class="rpg-rep-list">' + rows + '</div>'
                + lootHtml
                + '<div class="rpg-rep-actions">'
                + '  <button id="rpg-rep-retry" class="rpg-rep-btn is-primary" type="button">再戰一場</button>'
                + '  <button id="rpg-rep-hall" class="rpg-rep-btn" type="button">切換目標王</button>'
                + '  <button id="rpg-rep-home" class="rpg-rep-btn" type="button">自由試跑（村外）</button>'
                + '</div>';

            battleReportBodyEl.querySelector('#rpg-rep-retry').addEventListener('click', function () {
                rpgSfx.playCue('ui_click');
                battleReportModalEl.style.display = 'none';
                syncModalOpenClass();
                enterBossHall(report.bossId, report.difficulty, report.formalMode, false);
            });
            battleReportBodyEl.querySelector('#rpg-rep-hall').addEventListener('click', function () {
                rpgSfx.playCue('ui_click');
                battleReportModalEl.style.display = 'none';
                syncModalOpenClass();
                openBossHallModal();
            });
            battleReportBodyEl.querySelector('#rpg-rep-home').addEventListener('click', function () {
                rpgSfx.playCue('ui_click');
                battleReportModalEl.style.display = 'none';
                syncModalOpenClass();
                if (engine.player.dead) engine.dispatchCommand({ type: 'revive' }); // switchMap 本身不復活
                switchMap('talking_island_outskirts');
            });

            battleReportModalEl.style.display = 'flex';
            syncModalOpenClass();
        }

        if (bossHallBtnEl) {
            bossHallBtnEl.addEventListener('click', function () {
                this.blur();
                openBossHallModal();
            });
        }
        var hallCloseBtn = hudLayer.querySelector('#rpg-hall-close');
        if (hallCloseBtn) hallCloseBtn.addEventListener('click', function () { if (bossHallModalEl) bossHallModalEl.style.display = 'none'; reshowDefeatReportIfDead(); syncModalOpenClass(); });
        var repCloseBtn = hudLayer.querySelector('#rpg-report-close');
        if (repCloseBtn) repCloseBtn.addEventListener('click', function () { if (isDeadInBossHall()) return; if (battleReportModalEl) battleReportModalEl.style.display = 'none'; syncModalOpenClass(); });

        qualityBtnEl.addEventListener('click', function () {
            this.blur();
            var idx = QUALITY_ORDER.indexOf(ui.quality);
            applyQuality(QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length]);
        });

        if (morphBtnEl) {
            morphBtnEl.addEventListener('click', function () {
                this.blur();
                var idx = MORPH_PRESETS.indexOf(ui.appearance.morph);
                var nextMorph = MORPH_PRESETS[(idx + 1) % MORPH_PRESETS.length];
                setAppearance({ morph: nextMorph });
            });
        }

        function cycleHallTacticManualOrAuto(forceRestoreAuto) {
            if (!engine || typeof engine.dispatchCommand !== 'function') return { ok: false };
            var isManualNow = !!(engine.state && engine.state.manualTacticOverride);
            var curModeNow = engine.state ? engine.state.tacticMode : 'assist';
            if ((forceRestoreAuto && isManualNow) || (isManualNow && curModeNow === 'hold')) {
                engine.dispatchCommand({ type: 'clear_manual_tactic' });
                lastHallTacticSyncSec = -999;
                if (mapData && mapData.isBossHall) {
                    syncBossHallTactics(true);
                } else {
                    engine.dispatchCommand({ type: 'set_tactic', mode: 'assist', manual: false });
                    appendLog('已恢復自動隊伍戰術', '#fde68a');
                }
                showToast('已恢復自動戰術（跟隨模板）', '#fde68a');
                syncHud();
                return { ok: true, restoredAuto: true };
            }
            var tr = engine.dispatchCommand({ type: 'cycle_tactic', manual: true });
            if (tr && tr.ok) {
                var tLbl = TACTIC_MODE_LABELS[tr.tacticMode] || tr.tacticMode;
                showToast('手動戰術：【' + tLbl + '】', '#fde68a');
                appendLog('手動即時戰術切換為【' + tLbl + '】（切過待命後再點或右鍵可恢復自動）', '#fde68a');
                syncHud();
            }
            return tr;
        }

        if (tacticBtnEl) {
            tacticBtnEl.addEventListener('click', function () {
                this.blur();
                cycleHallTacticManualOrAuto(false);
            });
            tacticBtnEl.addEventListener('contextmenu', function (ev) {
                ev.preventDefault();
                this.blur();
                cycleHallTacticManualOrAuto(true);
            });
        }

        if (partyBtnEl) {
            partyBtnEl.addEventListener('click', function () {
                this.blur();
                applyCompanionPreset(null);
            });
        }

        var lastBuffHtml = '';
        function resolveBuffIconClass(bf) {
            if (!bf) return 'b-aura';
            var id = String(bf.id || '');
            var nm = String(bf.name || '');
            if (id === 'item_speed_pot' || id === 'sk_dark_walkhaste' || /加速|綠水|勇水|餅乾|慎重|行走/.test(nm)) return 'b-wings';
            if (id === 'sk_royal_burnweapon' || id === 'sk_elf_stormshot' || id === 'sk_str_up' || id === 'sk_dark_double' || /灼熱|武器|烈焰|暴風|體魄|雙重|破壞/.test(nm)) return 'b-fire';
            if (id === 'sk_shield' || id === 'sk_royal_shield' || id === 'sk_reduction_armor' || id === 'sk_dragon_armor' || id === 'sk_illu_mirror' || id === 'sk_warrior_endurance' || /護盾|保護|閃亮|防禦|護鎧|鏡像|強化/.test(nm)) return 'b-shield';
            return 'b-aura';
        }

        var hallTacticState = null;
        var lastHallTacticSyncSec = -999;

        function syncBossHallTactics(forceLog) {
            if (!engine || !engine.state || !root.MOD_SQUAD_CMD || typeof root.MOD_SQUAD_CMD.evaluateTacticsDecision !== 'function') return;
            var curSec = Number(engine.state.simTimeSec) || 0;
            if (!forceLog && (curSec - lastHallTacticSyncSec) < 0.95 && curSec >= lastHallTacticSyncSec) return;
            lastHallTacticSyncSec = curSec;

            var enabled = typeof root.MOD_SQUAD_CMD.isEnabled === 'function' ? root.MOD_SQUAD_CMD.isEnabled() : true;
            if (!enabled) {
                engine.dispatchCommand({ type: 'set_tactic_profile', profile: null });
                return;
            }
            var isSandbox = !(hallState && hallState.formalEntry && !hallState.trialLabel)
                || !!(root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function' && root.MOD_SANDBOX_RULES.isActive());
            var scopeOpts = { sandbox: isSandbox };
            var prefs = root.MOD_SQUAD_CMD.loadPrefs(scopeOpts);
            var p = engine.player || {};
            var comps = Array.isArray(engine.state.companions) ? engine.state.companions : [];
            var mobs = Array.isArray(engine.state.mobs) ? engine.state.mobs : [];
            var backlineIds = Object.create(null);
            var uidToStableId = Object.create(null);
            var members = [];
            for (var ci = 0; ci < comps.length; ci++) {
                var c = comps[ci];
                if (!c) continue;
                var sid = c.stableId || c.uid;
                if (c.uid) uidToStableId[String(c.uid)] = sid;
                var isFront = c.attackKind === 'melee';
                if (!isFront) {
                    backlineIds[sid] = true;
                    backlineIds[c.uid] = true;
                }
                members.push({
                    id: sid,
                    stableId: sid,
                    kind: c.kind || 'merc',
                    cls: c.cls || '',
                    isFrontline: isFront,
                    hp: Math.floor(c.hp || 0),
                    mhp: Math.max(1, Math.floor(c.mhp || 1)),
                    mp: 100,
                    mmp: 100,
                    alive: c.state !== combatApi.COMPANION_STATES.DOWNED && (c.hp || 0) > 0,
                    downed: c.state === combatApi.COMPANION_STATES.DOWNED,
                    ccBlocked: (c.stunUntil || 0) > curSec,
                    castBlocked: false,
                    hasHealSkill: !!c.canHeal,
                    hasSupportSkill: !!c.canHeal,
                    hasAttackSkill: true,
                    hasGuardSkill: c.kind === 'merc' && isFront,
                    individualHealPct: c.sourceHealHpPct != null ? c.sourceHealHpPct : 55
                });
            }
            var mobSnap = [];
            for (var mi = 0; mi < mobs.length; mi++) {
                var m = mobs[mi];
                if (!m || m.state === combatApi.MOB_STATES.DEAD || m.state === combatApi.MOB_STATES.LEASH) continue;
                var rawThreatUid = m.lastTargetUid != null ? String(m.lastTargetUid) : null;
                var threatId = m.lastTargetType === 'player' ? 'leader' : (rawThreatUid ? (uidToStableId[rawThreatUid] || rawThreatUid) : null);
                mobSnap.push({
                    id: String(m.uid),
                    hp: Math.floor(m.hp || 0),
                    alive: true,
                    isBoss: m.role === 'boss',
                    threateningMemberId: threatId,
                    threateningBackline: !!(threatId && backlineIds[threatId])
                });
            }
            var dec = root.MOD_SQUAD_CMD.evaluateTacticsDecision({
                enabled: true,
                mode: 'boss_hall',
                prefs: prefs,
                snapshot: {
                    leader: {
                        id: 'leader',
                        hp: Math.floor(p.hp || 0),
                        mhp: Math.max(1, Math.floor(p.mhp || 1)),
                        alive: !p.dead && (p.hp || 0) > 0,
                        targetMobId: engine.state.targetMobUid ? String(engine.state.targetMobUid) : null
                    },
                    members: members,
                    mobs: mobSnap,
                    inSafeZone: false,
                    manualHallOverride: {
                        active: !!engine.state.manualTacticOverride,
                        tacticMode: engine.state.tacticMode
                    }
                },
                prevState: hallTacticState,
                gameTimeSec: curSec
            });
            hallTacticState = dec.nextState;
            engine.dispatchCommand({
                type: 'set_tactic_profile',
                profile: {
                    active: dec.active,
                    effectiveTemplateId: dec.effectiveTemplateId,
                    tacticMode: dec.effectiveConfig.tacticMode,
                    targetPriority: dec.effectiveConfig.targetPriority,
                    healThresholdPct: dec.effectiveConfig.healThresholdPct,
                    priorityRescue: dec.effectiveConfig.priorityRescue,
                    memberIntents: dec.memberIntents
                }
            });
            if (forceLog || dec.templateChanged) {
                var tLbl = TACTIC_MODE_LABELS[dec.effectiveConfig.tacticMode] || dec.effectiveConfig.tacticMode;
                appendLog('已套用隊伍戰術：' + dec.effectiveConfig.label + '（' + tLbl + '｜' + dec.reason + '）', '#fde68a');
                if (hallTacticState) hallTacticState.lastLoggedTemplateId = dec.effectiveTemplateId;
            }
        }

        function syncHud() {
            try { if (mapData && mapData.isBossHall) syncBossHallTactics(false); } catch (eTacSync) {}
            var p = engine.player;
            var liveOn = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
            if (badgeModeEl) {
                if (hallState.trialLabel && !liveOn) {
                    badgeModeEl.textContent = '試穿沙盒';
                    badgeModeEl.style.background = '#7c3aed';
                } else {
                    badgeModeEl.textContent = 'RPG v2.4.1 HD-2D';
                    badgeModeEl.style.background = '#0284c7';
                }
            }
            roleEl.textContent = p.name + (liveOn ? ' · 正式' : (hallState.trialLabel ? (' · 試穿') : (hasLiveRole ? ' · 練習' : ' · 測試')));
            if (sandboxLvBtnEl) {
                sandboxLvBtnEl.style.display = (liveOn || hallState.trialLabel || hasLiveRole) ? 'none' : 'inline-block';
                sandboxLvBtnEl.textContent = 'Lv.' + p.lv + ' ↻';
            }
            syncBtnEl.classList.toggle('is-active', liveOn);
            syncBtnEl.title = liveOn ? '正式互通中（點擊切回測試副本）' : '測試副本（點擊切換正式互通）';
            syncBtnEl.setAttribute('aria-label', liveOn ? '正式互通中' : '測試副本');

            var hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.mhp)) * 100));
            var mpPct = Math.max(0, Math.min(100, (p.mp / Math.max(1, p.mmp)) * 100));
            var expPct = Math.max(0, Math.min(100, (p.exp / Math.max(1, p.nextExp)) * 100));
            hpBarEl.style.width = hpPct.toFixed(1) + '%';
            hpTxtEl.textContent = 'HP: ' + Math.floor(p.hp) + ' / ' + Math.floor(p.mhp);
            mpBarEl.style.width = mpPct.toFixed(1) + '%';
            mpTxtEl.textContent = 'MP: ' + Math.floor(p.mp) + ' / ' + Math.floor(p.mmp);
            expBarEl.style.width = expPct.toFixed(1) + '%';
            if (lvTxtEl) lvTxtEl.textContent = 'LEV: ' + Math.floor(p.lv);
            if (expTxtEl) expTxtEl.textContent = expPct.toFixed(4) + '%';
            if (statAcEl) statAcEl.textContent = String(p.ac != null ? p.ac : -10);
            var potDisplay = (p.unlimitedPracticePot && !(p.potions > 0)) ? '∞' : String(p.potions != null ? p.potions : 0);
            if (statPotsEl) statPotsEl.textContent = potDisplay;
            if (statKillsEl) statKillsEl.textContent = String(p.kills != null ? p.kills : 0);
            if (statGoldEl) statGoldEl.textContent = Math.floor(Number(p.gold || 0)).toLocaleString();
            if (zoneFlagEl && mapData && mapData.getGround) {
                var curGround = mapData.getGround(Math.floor(p.u), Math.floor(p.v));
                var inSafeZone = curGround === maps.GROUND.SAFE;
                zoneFlagEl.textContent = inSafeZone ? 'Safety zone' : 'Combat zone';
                zoneFlagEl.setAttribute('data-zone', inSafeZone ? 'safe' : 'combat');
            }
            var vitalsBarEl = hudLayer.querySelector('#rpg-vitals-bar');
            if (vitalsBarEl) vitalsBarEl.classList.toggle('is-berserk', !!(engine.state && engine.state.autoCombat));
            statsEl.textContent = '金幣 ' + Math.floor(Number(p.gold || 0)) + '｜擊殺 ' + p.kills + '｜掉寶 ' + p.totalLootCount + '｜' + (p.potName || '治癒藥水') + ' ' + potDisplay + '｜EXP ' + Math.floor(Number(p.exp || 0)) + '/' + Math.floor(Number(p.nextExp || 1));

            var tgt = null;
            for (var i = 0; i < engine.state.mobs.length; i++) {
                if (engine.state.mobs[i].uid === engine.state.targetMobUid) { tgt = engine.state.mobs[i]; break; }
            }
            if (tgt && tgt.state !== combatApi.MOB_STATES.DEAD) {
                targetEl.textContent = '目標：' + tgt.name + ' Lv.' + tgt.lv + '｜HP ' + Math.floor(tgt.hp) + '/' + Math.floor(tgt.maxHp) + '｜狀態 ' + tgt.state + (tgt.preciseUntil > 0 ? ' [精準目標+25%]' : '');
            } else {
                targetEl.textContent = '目標：無（按住左鍵移動／Tab 切怪／Space 攻擊／1-0 技能／H 回村）';
            }

            if (buffStripEl) {
                var bKeys = p.buffs ? Object.keys(p.buffs) : [];
                var tiles = [];
                var hasLiveBuffDom = embeddedClient && typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('l1-rpg-live-buffs');
                if (!hasLiveBuffDom) {
                    // 原廠右上角經典常駐守護方格（無放置角色時才顯示預設守護與同行人數）
                    tiles.push('<div class="rpg-l1-buff-ico b-shield" data-l1-tip="亞丁守護祝福：防禦 AC ' + (p.ac != null ? p.ac : -10) + '（常駐）"></div>');
                }
                var hasSpeedBuff = false;
                for (var bi = 0; bi < bKeys.length; bi++) {
                    var bf = p.buffs[bKeys[bi]];
                    if (!bf || bf.remainingSec <= 0) continue;
                    var sec = Math.ceil(bf.remainingSec);
                    var cls = resolveBuffIconClass(bf);
                    if (cls === 'b-wings') hasSpeedBuff = true;
                    tiles.push('<div class="rpg-l1-buff-ico ' + cls + '" data-l1-tip="' + (bf.name || bf.shortLabel || '增益狀態') + '（剩餘 ' + sec + ' 秒）"><span class="rpg-l1-buff-sec">' + sec + '</span></div>');
                }
                // 若藥水正處冷卻期，補顯示冷卻計時方格
                var potCd = (p.skillCds && p.skillCds.item_red_pot) ? p.skillCds.item_red_pot : 0;
                if (potCd > 0.05) {
                    tiles.push('<div class="rpg-l1-buff-ico b-fire" data-l1-tip="' + (p.potName || '治癒藥水') + '冷卻中（' + potCd.toFixed(1) + ' 秒）"><span class="rpg-l1-buff-sec">' + Math.ceil(potCd) + '</span></div>');
                }
                // 若未喝加速水但已變身，補上變身疾走方格（金白羽翼）
                if (!hasLiveBuffDom && !hasSpeedBuff && ui.appearance && ui.appearance.morph) {
                    tiles.push('<div class="rpg-l1-buff-ico b-wings" data-l1-tip="變身疾走：' + ui.appearance.morph + '（攻速與移速強化）"></div>');
                }
                var activeCompCnt = (engine.state && engine.state.companions) ? engine.state.companions.length : 0;
                if (!hasLiveBuffDom && activeCompCnt > 0) {
                    tiles.push('<div class="rpg-l1-buff-ico b-aura" data-l1-tip="同行血盟光環：' + activeCompCnt + ' 位夥伴協同作戰"><span class="rpg-l1-buff-sec">' + activeCompCnt + '</span></div>');
                }
                var nextBuffHtml = tiles.join('');
                if (nextBuffHtml !== lastBuffHtml) {
                    lastBuffHtml = nextBuffHtml;
                    if (embeddedClient && sharedBuffDockEl) {
                        sharedBuffDockEl.innerHTML = nextBuffHtml;
                    } else {
                        buffStripEl.innerHTML = nextBuffHtml;
                    }
                }
            }
            if (embeddedClient) {
                if (etbTitleEl && mapData) etbTitleEl.textContent = mapData.title + (liveOn ? ' [正式]' : (hallState.trialLabel ? ' [試穿]' : ''));
                if (etbMorphBtnEl) {
                    etbMorphBtnEl.textContent = ui.appearance.morph ? ('變身:' + String(ui.appearance.morph).slice(0, 4)) : '變身';
                    etbMorphBtnEl.classList.toggle('is-on', !!ui.appearance.morph);
                }
                if (etbPartyBtnEl && partyPanelEl) etbPartyBtnEl.classList.toggle('is-on', partyPanelEl.style.display !== 'none');
                if (etbMmBtnEl && mmBoxEl) etbMmBtnEl.classList.toggle('is-on', mmBoxEl.style.display !== 'none');
                if (etbQualityBtnEl) {
                    etbQualityBtnEl.textContent = ui.quality === 'hd2d' ? 'HD-2D' : (ui.quality === 'classic' ? '經典' : '省電');
                }
                if (etbZoomBtnEl) etbZoomBtnEl.textContent = ui.zoom.toFixed(2) + 'x';
                if (etbSyncBtnEl) {
                    etbSyncBtnEl.textContent = liveOn ? '正式互通' : '測試副本';
                    etbSyncBtnEl.classList.toggle('is-on', liveOn);
                }
            }

            if (tacticBtnEl) {
                var curTac = (engine.state && engine.state.tacticMode) || 'assist';
                var manualTac = !!(engine.state && engine.state.manualTacticOverride);
                var tacTxt = TACTIC_MODE_LABELS[curTac] || '圍攻';
                tacticBtnEl.textContent = manualTac ? ('手·' + tacTxt) : tacTxt;
                tacticBtnEl.title = manualTac
                    ? '手動即時戰術優先中（切過待命再點一次或右鍵可恢復自動）'
                    : '點擊切換手動戰術（跟隨模板自動同步中）';
            }
            if (partyBtnEl) {
                var compsCount = (engine.state && engine.state.companions) ? engine.state.companions.length : 0;
                partyBtnEl.textContent = '' + (compsCount > 0 ? (compsCount + '員') : '單人');
            }
            if (partyListEl) {
                var compRows = engine.state.companions || [];
                var nextPartySig = compRows.length
                    ? compRows.map(function (ci) {
                        var isD = ci.state === 'DOWNED';
                        return ci.uid + ':' + Math.floor(ci.hp) + ':' + Math.floor(ci.mhp) + ':' + (isD ? Math.ceil(ci.downedTimer || 0) : 'A');
                    }).join('|')
                    : 'EMPTY';
                if (nextPartySig !== ui._lastPartyListSig) {
                    ui._lastPartyListSig = nextPartySig;
                    if (!compRows.length) {
                        partyListEl.innerHTML = '<div style="color:#94a3b8;font-size:10px">目前無同行夥伴（點擊右上「單人」切換編隊）</div>';
                    } else {
                        var rowsHtml = [];
                        for (var pci = 0; pci < compRows.length; pci++) {
                            var compItem = compRows[pci];
                            var cRatio = Math.max(0, Math.min(100, (compItem.hp / Math.max(1, compItem.mhp)) * 100));
                            var roleIcon = compItem.kind === 'pet' ? '［寵］' : (compItem.kind === 'summon' ? '［召］' : (compItem.canHeal ? '［醫］' : (compItem.attackKind === 'ranged' ? '［弓］' : '［戰］')));
                            var isDown = compItem.state === 'DOWNED';
                            var barColor = isDown ? '#64748b' : (compItem.canHeal ? '#38bdf8' : (compItem.kind === 'summon' ? '#c084fc' : '#22c55e'));
                            var stTag = isDown ? ('' + Math.ceil(compItem.downedTimer || 0) + 's') : (Math.floor(compItem.hp) + '/' + Math.floor(compItem.mhp));
                            rowsHtml.push(
                                '<div style="background:rgba(15,23,42,0.78);border:1px solid ' + (isDown ? '#475569' : '#334155') + ';border-radius:6px;padding:3px 6px;opacity:' + (isDown ? '0.68' : '1') + '">'
                                + '<div style="display:flex;justify-content:space-between;align-items:center;gap:4px">'
                                + '<span style="color:' + (isDown ? '#94a3b8' : '#e2e8f0') + ';font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + roleIcon + compItem.name + ' <span style="color:#94a3b8;font-size:10px">Lv.' + compItem.lv + '</span></span>'
                                + '<span style="color:' + (isDown ? '#fca5a5' : '#86efac') + ';font-size:10px;font-family:ui-monospace,Consolas,monospace;white-space:nowrap">' + stTag + '</span>'
                                + '</div>'
                                + '<div style="margin-top:2px;background:#1e293b;border-radius:3px;height:4px;overflow:hidden"><div style="height:100%;background:' + barColor + ';width:' + cRatio.toFixed(1) + '%"></div></div>'
                                + '</div>'
                            );
                        }
                        partyListEl.innerHTML = rowsHtml.join('');
                    }
                }
            }

            if (bossBarWrapEl) {
                var bossMob = null;
                for (var bmi = 0; bmi < engine.state.mobs.length; bmi++) {
                    if (engine.state.mobs[bmi].role === 'boss') { bossMob = engine.state.mobs[bmi]; break; }
                }
                var showBoss = !!(bossMob && bossMob.state !== combatApi.MOB_STATES.DEAD && (bossMob.state !== combatApi.MOB_STATES.IDLE || bossMob.hp < bossMob.maxHp || Math.hypot(bossMob.u - p.u, bossMob.v - p.v) < 11));
                if (showBoss) {
                    bossBarWrapEl.style.display = 'block';
                        bossNameEl.textContent = bossMob.name + ' Lv.' + bossMob.lv;
                    var tagTxt = bossMob.difficultyTag === 'heroic' ? '英雄強化' : (bossMob.difficultyTag === 'authentic' ? '原版真身' : (bossMob.difficultyTag === 'practice' ? '體驗版' : '挑戰版'));
                    bossTagEl.textContent = tagTxt;
                    bossTagEl.style.background = bossMob.difficultyTag === 'heroic' ? '#b91c1c' : (bossMob.difficultyTag === 'authentic' ? '#581c87' : '#0369a1');
                    var bPct = Math.max(0, Math.min(100, (bossMob.hp / Math.max(1, bossMob.maxHp)) * 100));
                    bossHpEl.style.width = bPct.toFixed(1) + '%';
                    bossHpTxtEl.textContent = 'HP ' + bossMob.hp + ' / ' + bossMob.maxHp;
                    if (bossMob.castState) {
                        bossCastWrapEl.style.display = 'block';
                        var cPct = Math.max(0, Math.min(100, (bossMob.castState.elapsed / Math.max(0.05, bossMob.castState.duration)) * 100));
                        bossCastBarEl.style.width = cPct.toFixed(1) + '%';
                        var intrSlot = (combatApi && typeof combatApi.getInterruptSlotForClass === 'function')
                            ? combatApi.getInterruptSlotForClass(engine.getHotbarSkills ? engine.getHotbarSkills() : combatApi.HOTBAR_SKILLS)
                            : null;
                        bossCastLabelEl.textContent = intrSlot
                            ? ('蓄力【' + bossMob.castState.skn + '】跑出紅圈或按 [' + intrSlot.keyLabel + '] 斷招！')
                            : ('蓄力【' + bossMob.castState.skn + '】請立即跑出紅圈閃避！');
                    } else {
                        bossCastWrapEl.style.display = 'none';
                    }
                    var stgLeft = Math.max(0, (bossMob.staggerUntil || 0) - (engine.state.simTimeSec || 0));
                    if (bossStaggerWrapEl) {
                        if (stgLeft > 0.05) {
                            bossStaggerWrapEl.style.display = 'block';
                            bossStaggerLabelEl.textContent = '破綻爆發！全隊增傷 ×1.5（' + stgLeft.toFixed(1) + 's）';
                            bossStaggerBarEl.style.width = Math.min(100, (stgLeft / 3.0) * 100).toFixed(1) + '%';
                        } else {
                            bossStaggerWrapEl.style.display = 'none';
                        }
                    }
                    if (frostBannerEl) {
                        var frostLeft = (!p.dead) ? Math.max(0, (p.potFrostUntil || 0) - (engine.state.simTimeSec || 0)) : 0;
                        if (frostLeft > 0.05) {
                            frostBannerEl.style.display = 'block';
                            frostBannerEl.textContent = '藥水霜化中：喝水恢復減半（' + frostLeft.toFixed(1) + 's）';
                        } else {
                            frostBannerEl.style.display = 'none';
                        }
                    }
                    if (tacBarEl && (engine.getTacticalState || engine.getSnapshot)) {
                        var snapTac = engine.getTacticalState ? engine.getTacticalState() : engine.getSnapshot();
                        if (tacTeleBtnEl && snapTac.teleportScroll) {
                            var ts = snapTac.teleportScroll;
                            var tsCd = Number(ts.cdSec) || 0;
                            var tsCntStr = ts.unlimited ? '∞' : String(ts.count || 0);
                            tacTeleBtnEl.textContent = tsCd > 0.05 ? ('[Q] 瞬移 ' + tsCd.toFixed(1) + 's') : ('[Q] 瞬移(' + tsCntStr + ')');
                            tacTeleBtnEl.classList.toggle('is-cd', tsCd > 0.05 || (!ts.unlimited && (ts.count || 0) <= 0));
                            tacTeleBtnEl.disabled = !!(p.dead || (!ts.unlimited && (ts.count || 0) <= 0));
                        }
                        if (tacShieldBtnEl && snapTac.tacticalShield) {
                            var sh = snapTac.tacticalShield;
                            var shName = sh.name || '護盾';
                            var shRem = Number(sh.remainingSec) || 0;
                            var shCd = Number(sh.cdSec) || 0;
                            if (!sh.id) {
                                tacShieldBtnEl.textContent = '[E] 未習護盾';
                                tacShieldBtnEl.classList.remove('is-active');
                                tacShieldBtnEl.classList.add('is-cd');
                                tacShieldBtnEl.disabled = true;
                            } else {
                                tacShieldBtnEl.disabled = !!p.dead;
                                tacShieldBtnEl.classList.toggle('is-active', !!sh.active);
                                tacShieldBtnEl.classList.toggle('is-cd', !sh.active && shCd > 0.05);
                                tacShieldBtnEl.textContent = sh.active
                                    ? ('[E] ' + shName.slice(0, 3) + ' ' + shRem.toFixed(1) + 's')
                                    : (shCd > 0.05 ? ('[E] ' + shName.slice(0, 3) + ' ' + Math.ceil(shCd) + 's') : ('[E] ' + shName));
                            }
                        }
                        if (tacScatterBtnEl && snapTac.squadScatter) {
                            var sc = snapTac.squadScatter;
                            var hasAliveComp = (engine.state.companions || []).some(function (c) { return c && c.state !== combatApi.COMPANION_STATES.DOWNED; });
                            var scRem = Number(sc.remainingSec) || 0;
                            var scCd = Number(sc.cdSec) || 0;
                            tacScatterBtnEl.disabled = !!(p.dead || !hasAliveComp);
                            tacScatterBtnEl.classList.toggle('is-scatter', !!sc.active);
                            tacScatterBtnEl.classList.toggle('is-cd', !sc.active && (scCd > 0.05 || !hasAliveComp));
                            tacScatterBtnEl.textContent = sc.active
                                ? ('[V] 歸位 ' + scRem.toFixed(1) + 's')
                                : (scCd > 0.05 ? ('[V] 散開 ' + Math.ceil(scCd) + 's') : '[V] 散開躲圈');
                        }
                    }
                } else {
                    bossBarWrapEl.style.display = 'none';
                    if (bossStaggerWrapEl) bossStaggerWrapEl.style.display = 'none';
                    if (frostBannerEl) frostBannerEl.style.display = 'none';
                }
            }

            Object.keys(hotbarBtns).forEach(function (slotKey) {
                var item = hotbarBtns[slotKey];
                var sk = item.skill;
                var cd = p.skillCds[sk.id] || 0;
                if (cd > 0.05) {
                    item.mask.style.display = 'flex';
                    item.mask.textContent = cd.toFixed(1);
                } else {
                    item.mask.style.display = 'none';
                }
                if (item.potTag) {
                    item.potTag.textContent = (p.unlimitedPracticePot && !(p.potions > 0)) ? '∞' : String(p.potions != null ? p.potions : 0);
                }
                if (sk.id === 'act_attack') {
                    item.btn.style.borderColor = engine.state.autoAttack ? '#d4bc88' : '#5c4e38';
                } else if (sk.id === 'act_auto') {
                    item.btn.style.borderColor = engine.state.autoCombat ? '#ef4444' : '#5c4e38';
                    item.btn.style.background = engine.state.autoCombat ? 'linear-gradient(180deg,#3d1311 0%,#1d0807 100%)' : 'linear-gradient(180deg,#121110 0%,#080808 100%)';
                } else if (p.buffs && p.buffs[sk.id] && p.buffs[sk.id].remainingSec > 0) {
                    item.btn.style.borderColor = '#e6cc8a';
                } else {
                    item.btn.style.borderColor = '#5c4e38';
                }
            });

            syncHotbarIcons();
            deathBannerEl.style.display = (p.dead && !(mapData && mapData.isBossHall)) ? 'block' : 'none';
        }

        var IsoCombatScene = new PhaserLib.Class({
            Extends: PhaserLib.Scene,
            initialize: function IsoCombatScene() {
                PhaserLib.Scene.call(this, { key: 'IsoCombatScene' });
            },
            getTexFrameInfo: function (key) {
                if (!key || !this.textures) return null;
                if (this.textures.exists(key) && key !== '__DEFAULT' && key !== '__MISSING') {
                    return { texKey: key, frameKey: undefined };
                }
                var bundles = ['rpg_boot_bundle', 'rpg_extra_bundle', 'rpg_zone_ti2f_bundle', 'rpg_companions_bundle', 'rpg_zone_boss_bundle'];
                for (var bi = 0; bi < bundles.length; bi++) {
                    var bk = bundles[bi];
                    if (this.textures.exists(bk)) {
                        var bTex = this.textures.get(bk);
                        if (bTex && typeof bTex.has === 'function' && bTex.has(key)) {
                            return { texKey: bk, frameKey: key };
                        }
                    }
                }
                return null;
            },

            hasTex: function (key) {
                return !!this.getTexFrameInfo(key);
            },

            setSpriteTex: function (sprite, key) {
                if (!sprite || !sprite.setTexture) return false;
                var info = this.getTexFrameInfo(key);
                if (!info) return false;
                if (info.frameKey) sprite.setTexture(info.texKey, info.frameKey);
                else sprite.setTexture(info.texKey);
                return true;
            },

            createSprite: function (x, y, key) {
                var info = this.getTexFrameInfo(key);
                if (!info) return this.add.image(x, y, '__DEFAULT');
                if (info.frameKey) return this.add.image(x, y, info.texKey, info.frameKey);
                return this.add.image(x, y, info.texKey);
            },

            // 從 Phaser Atlas customData.meta.metrics 匯入離線預先算好之精靈尺寸與重心座標，免除執行期掃描卡頓
            ingestBundleMetrics: function (bundleKey) {
                if (!this._boundsCache) this._boundsCache = new Map();
                if (!this._ingestedBundles) this._ingestedBundles = new Set();
                if (this._ingestedBundles.has(bundleKey)) return;
                if (!this.textures || !this.textures.exists(bundleKey)) return;
                var bTex = this.textures.get(bundleKey);
                var mMap = bTex && bTex.customData && bTex.customData.meta && bTex.customData.meta.metrics;
                if (!mMap) return;
                var keys = Object.keys(mMap);
                for (var i = 0; i < keys.length; i++) {
                    this._boundsCache.set(keys[i], mMap[keys[i]]);
                }
                this._ingestedBundles.add(bundleKey);
            },

            preload: function () {
                var selfScene = this;
                this.load.maxParallelDownloads = 32;
                this.load.on('loaderror', function (fileObj) {
                    try {
                        if (typeof console !== 'undefined' && console.warn && fileObj) {
                            console.warn('[MOD-RPG] 資源載入略過（自動降級回退）:', fileObj.key || '', fileObj.src || '');
                        }
                    } catch (e) {}
                });
                this.load.on('progress', function (p) {
                    if (!ui.ready && bootLoaderEl && bootLoaderEl.parentNode) {
                        var pct = Math.max(8, Math.min(99, Math.round((p || 0) * 100)));
                        if (bootBarEl) bootBarEl.style.width = pct + '%';
                        if (bootPctEl) bootPctEl.textContent = pct + '%';
                    }
                });
                this.load.on('complete', function () {
                    selfScene.ingestBundleMetrics('rpg_boot_bundle');
                    selfScene.ingestBundleMetrics('rpg_extra_bundle');
                    selfScene.ingestBundleMetrics('rpg_zone_ti2f_bundle');
                    selfScene.ingestBundleMetrics('rpg_companions_bundle');
                    selfScene.ingestBundleMetrics('rpg_zone_boss_bundle');
                    if (selfScene._needReloadStart) {
                        selfScene._needReloadStart = false;
                        if (selfScene.load && !selfScene.load.isLoading()) {
                            selfScene.load.start();
                        }
                    }
                    if (ui.ready && selfScene.refreshLoadedTextures) {
                        selfScene.refreshLoadedTextures();
                    }
                });

                this._loaded8DirCore = new Set();
                this._loaded8DirFull = new Set();
                this._loadedClassCore = new Set();
                this._loadedClassFull = new Set();
                this._loadedMorphCore = new Set();
                this._loadedMorphFull = new Set();
                this._loadedSingleMobCore = new Set();
                this._loadedSingleMobFull = new Set();
                this._fxQueued = false;
                this._hdActorsQueued = false;
                this._needReloadStart = false;
                this._extraBundleQueued = false;
                this._zoneTi2fBundleQueued = false;
                this._companionsBundleQueued = false;
                this._zoneBossBundleQueued = false;
                this._arenaBackdropQueued = new Set();
                this._arenaHdBakedSceneId = null;
                this._dungeonTilesQueued = false;
                this._outskirtsTilesQueued = false;

                // 1. 單一請求載入預烘焙首屏圖集（原廠 8 向死騎 dk8 + 王子 sword1 + 村外 3 怪 + 全部法術箭矢）
                this.load.atlas('rpg_boot_bundle', BUNDLES.bootPng, BUNDLES.bootJson);

                // 2. 若初始地圖為地監或初始外觀屬於擴充圖集（烈焰死騎／真夏納／骷髏等），同步併發預載擴充包
                var needExtraNow = (mapData.theme === 'dungeon') || !!(ui.appearance.morph && EXTRA_BUNDLE_OWNED[ui.appearance.morph]);
                if (needExtraNow) {
                    this.load.atlas('rpg_extra_bundle', BUNDLES.extraPng, BUNDLES.extraJson);
                    this._extraBundleQueued = true;
                }
                if (mapData.mapId === 'talking_island_dungeon_2f' && BUNDLES.zoneTi2fPng && BUNDLES.zoneTi2fJson) {
                    this.load.atlas('rpg_zone_ti2f_bundle', BUNDLES.zoneTi2fPng, BUNDLES.zoneTi2fJson);
                    this._zoneTi2fBundleQueued = true;
                }
                if ((mapData.isBossHall || (ui.appearance.morph && ZONE_BOSS_OWNED[ui.appearance.morph])) && BUNDLES.zoneBossPng && BUNDLES.zoneBossJson) {
                    this.load.atlas('rpg_zone_boss_bundle', BUNDLES.zoneBossPng, BUNDLES.zoneBossJson);
                    this._zoneBossBundleQueued = true;
                }
                if (mapData.isBossHall) {
                    this.queueBossHallBackdrop(mapData);
                }
                // 同伴圖集與自訂傭兵於進場建立場景後立即背景補載（透過 refreshLoadedTextures 無縫替換，不阻塞首屏進場）

                // 3. 僅載入「當前地圖」必要 HD 地磚與環境物件 WebP（其餘地圖地磚於進場後背景補齊）
                if (mapData.theme === 'dungeon') {
                    this.load.image('hd_tile_dungeon_floor', 'rpg/hd/tiles/dungeon_floor_hd.webp');
                    this.load.image('hd_tile_water', 'rpg/hd/tiles/water_hd.webp');
                    this.load.image('hd_prop_wall', 'rpg/hd/tiles/stone_wall_hd.webp');
                    this.load.image('hd_prop_dungeon_pillar', 'rpg/hd/tiles/dungeon_pillar_hd.webp');
                    this._dungeonTilesQueued = true;
                } else {
                    this.load.image('hd_tile_grass', 'rpg/hd/tiles/grass_hd.webp');
                    this.load.image('hd_tile_cobble', 'rpg/hd/tiles/cobble_hd.webp');
                    this.load.image('hd_tile_water', 'rpg/hd/tiles/water_hd.webp');
                    this.load.image('hd_prop_tree', 'rpg/hd/tiles/oak_tree_hd.webp');
                    this.load.image('hd_prop_pillar', 'rpg/hd/tiles/ruin_pillar_hd.webp');
                    this.load.image('hd_prop_wall', 'rpg/hd/tiles/stone_wall_hd.webp');
                    this._outskirtsTilesQueued = true;
                }

                // 4. 若目前選用非圖集自訂外觀（如其他職業或冷門變身），按需排入最小幀
                var isBundledPlayer = (ui.appearance.morph && (AUTHENTIC_DK_8DIR_MORPHS[ui.appearance.morph] || EXTRA_BUNDLE_OWNED[ui.appearance.morph]))
                    || (!ui.appearance.morph && (ui.appearance.avatar || '王子') === '王子' && (ui.appearance.wpnKey || 'sword1') === 'sword1');
                if (!isBundledPlayer) {
                    this.queueAppearanceAssets(ui.appearance, { criticalOnly: true });
                }
            },

            _kickLoader: function () {
                if (!this.load) return;
                if (this.load.isLoading()) {
                    this._needReloadStart = true;
                } else if (this.load.list && this.load.list.size > 0) {
                    this.load.start();
                }
            },

            queueSpellFxAssets: function () {
                if (this._fxQueued) return 0;
                this._fxQueued = true;
                if (this.textures && this.textures.exists('rpg_boot_bundle')) return 0;
                var added = 0;
                for (var fl = 0; fl < 4; fl++) if (!this.hasTex('fx_lightarrow_' + fl)) { this.load.image('fx_lightarrow_' + fl, 'assets/fx/' + encodeURIComponent('光箭') + '/167-0_' + fl + '.png'); added++; }
                for (var ff = 0; ff < 5; ff++) if (!this.hasTex('fx_fireball_' + ff)) { this.load.image('fx_fireball_' + ff, 'assets/fx/' + encodeURIComponent('燃燒的火球') + '/171-0_' + ff + '.png'); added++; }
                for (var fh = 0; fh < 6; fh++) if (!this.hasTex('fx_fireball_hit_' + fh)) { this.load.image('fx_fireball_hit_' + fh, 'assets/fx/' + encodeURIComponent('燃燒的火球') + '/1669-1_' + fh + '.png'); added++; }
                for (var fhe = 0; fhe < 11; fhe++) if (!this.hasTex('fx_heal_' + fhe)) { this.load.image('fx_heal_' + fhe, 'assets/fx/' + encodeURIComponent('初級治癒術') + '/744-0_' + (fhe * 2) + '.png'); added++; }
                for (var fp = 0; fp < 11; fp++) if (!this.hasTex('fx_precise_' + fp)) { this.load.image('fx_precise_' + fp, 'assets/fx/' + encodeURIComponent('精準目標') + '/1765-0_' + (fp * 3) + '.png'); added++; }
                for (var ft = 0; ft < 7; ft++) if (!this.hasTex('fx_teleport_' + ft)) { this.load.image('fx_teleport_' + ft, 'assets/fx/' + encodeURIComponent('傳送術') + '/169-0_' + ft + '.png'); added++; }
                for (var ar = 0; ar < 8; ar++) if (!this.hasTex('fx_arrow_' + ar)) { this.load.image('fx_arrow_' + ar, 'assets/fx/' + encodeURIComponent('箭矢') + '/arrow_d' + ar + '.png'); added++; }
                return added;
            },

            queueZoneTi2fBundle: function () {
                if (this._zoneTi2fBundleQueued || (this.textures && this.textures.exists('rpg_zone_ti2f_bundle'))) {
                    return 0;
                }
                if (BUNDLES.zoneTi2fPng && BUNDLES.zoneTi2fJson) {
                    this.load.atlas('rpg_zone_ti2f_bundle', BUNDLES.zoneTi2fPng, BUNDLES.zoneTi2fJson);
                    this._zoneTi2fBundleQueued = true;
                    return 2;
                }
                return 0;
            },

            queueZoneBossBundle: function () {
                if (this._zoneBossBundleQueued || (this.textures && this.textures.exists('rpg_zone_boss_bundle'))) {
                    return 0;
                }
                if (BUNDLES.zoneBossPng && BUNDLES.zoneBossJson) {
                    this.load.atlas('rpg_zone_boss_bundle', BUNDLES.zoneBossPng, BUNDLES.zoneBossJson);
                    this._zoneBossBundleQueued = true;
                    return 2;
                }
                return 0;
            },

            queueBossHallBackdrop: function (targetMap) {
                var m = targetMap || mapData;
                if (!m || !m.isBossHall || !m.backdrop) return 0;
                var bd = m.backdrop;
                if (!this._arenaBackdropQueued) this._arenaBackdropQueued = new Set();
                if (this._arenaBackdropQueued.has(bd.key) || (this.textures && this.textures.exists(bd.key))) {
                    return 0;
                }
                var url = (BUNDLES.arenaBackdrops && BUNDLES.arenaBackdrops[bd.urlKey])
                    || ('rpg/arenas/arena_' + bd.urlKey + '.jpg');
                this.load.image(bd.key, url);
                this._arenaBackdropQueued.add(bd.key);
                return 1;
            },

            queueCompanionsBundle: function () {
                if (this._companionsBundleQueued || (this.textures && this.textures.exists('rpg_companions_bundle'))) {
                    return 0;
                }
                if (BUNDLES.companionsPng && BUNDLES.companionsJson) {
                    this.load.atlas('rpg_companions_bundle', BUNDLES.companionsPng, BUNDLES.companionsJson);
                    this._companionsBundleQueued = true;
                    return 2;
                }
                return 0;
            },

            queueCompanionAssets: function (list, opts) {
                var arr = Array.isArray(list) ? list : ((engine && engine.state && engine.state.companions) || []);
                if (!arr.length) return 0;
                var added = 0;
                var needCompBundle = false;
                var needExtra = false;
                for (var i = 0; i < arr.length; i++) {
                    var c = arr[i];
                    if (!c) continue;
                    var fType = c.formType || (c.kind === 'merc' ? 'class' : 'anim');
                    var form = c.form || '男騎士';
                    if (fType === 'class') {
                        var wk = c.wpnKey || (c.canHeal ? 'wand' : (c.attackKind === 'ranged' ? 'bow' : 'sword1'));
                        var tk = form + ':' + wk;
                        if (COMPANIONS_BUNDLE_CLASS_OWNED[tk] || (form === '王子' && wk === 'sword1')) {
                            if (COMPANIONS_BUNDLE_CLASS_OWNED[tk]) needCompBundle = true;
                        } else if (form === '真夏納男騎士' && wk === 'sword1') {
                            needExtra = true;
                        } else {
                            added += this.queueClassAnimSet(form, wk, opts);
                        }
                    } else {
                        if (COMPANIONS_BUNDLE_ANIM_OWNED[form]) {
                            needCompBundle = true;
                        } else if (EXTRA_BUNDLE_OWNED[form]) {
                            needExtra = true;
                        } else if (ANIM_8DIR_DEFS[form]) {
                            var d8 = ANIM_8DIR_DEFS[form];
                            added += this.load8DirAnimSet(d8.folder, d8, opts);
                        } else {
                            // 未知寵物/召喚備援至少納入杜賓狗或狼所在之同伴圖集
                            needCompBundle = true;
                        }
                    }
                }
                if (needCompBundle) added += this.queueCompanionsBundle();
                if (needExtra && !this._extraBundleQueued && !this.textures.exists('rpg_extra_bundle')) {
                    this.load.atlas('rpg_extra_bundle', BUNDLES.extraPng, BUNDLES.extraJson);
                    this._extraBundleQueued = true;
                    added += 2;
                }
                return added;
            },

            queueMapMonsters: function (targetMap, opts) {
                var criticalOnly = !!(opts && opts.criticalOnly);
                if (!this._loadedSingleMobCore) this._loadedSingleMobCore = new Set();
                if (!this._loadedSingleMobFull) this._loadedSingleMobFull = new Set();
                var nameSet = new Set();
                if (engine && engine.state && Array.isArray(engine.state.mobs)) {
                    for (var mi = 0; mi < engine.state.mobs.length; mi++) {
                        if (engine.state.mobs[mi] && engine.state.mobs[mi].name) nameSet.add(engine.state.mobs[mi].name);
                    }
                }
                var defaults = (targetMap && targetMap.isBossHall)
                    ? ((targetMap.bossId === 'dk') ? ['死亡騎士', '黑騎士'] : ((targetMap.bossId === 'blackelder') ? ['黑長者'] : ((targetMap.bossId === 'elder') ? ['長老', '長老幻影'] : ((targetMap.bossId === 'kurt') ? ['克特'] : ['巴風特']))))
                    : ((targetMap && targetMap.mapId === 'talking_island_dungeon_2f')
                        ? ['人形殭屍', '骷髏斧手', '骷髏槍兵', '史巴托', '巴風特']
                        : ((targetMap && targetMap.mapId === 'talking_island_dungeon_1f')
                            ? ['骷髏', '骷髏弓箭手', '夏洛伯']
                            : ['妖魔', '妖魔弓箭手', '石頭高崙']));
                for (var di = 0; di < defaults.length; di++) nameSet.add(defaults[di]);

                var added = 0;
                var needExtra = !!(targetMap && targetMap.isBossHall);
                var needZoneTi2f = (targetMap && targetMap.mapId === 'talking_island_dungeon_2f');
                var needZoneBoss = !!(targetMap && targetMap.isBossHall);
                nameSet.forEach(function (mName) {
                    if (ZONE_BOSS_OWNED[mName]) {
                        needZoneBoss = true;
                        return;
                    }
                    if (ZONE_TI2F_OWNED[mName]) {
                        needZoneTi2f = true;
                        return;
                    }
                    if (EXTRA_BUNDLE_OWNED[mName]) {
                        if (!this._extraBundleQueued && !this.textures.exists('rpg_extra_bundle')) needExtra = true;
                        return;
                    }
                    // 村外與已納入 rpg_boot_bundle 之 8 向精靈免重複請求散檔
                    if ((mName === '妖魔' || mName === '妖魔弓箭手' || AUTHENTIC_SPR_8DIR_DEFS[mName]) && this.textures.exists('rpg_boot_bundle')) {
                        return;
                    }
                    var def8 = ANIM_8DIR_DEFS[mName];
                    if (def8) {
                        added += this.load8DirAnimSet(def8.folder, def8, { criticalOnly: criticalOnly });
                    } else if (MOB_SINGLE_DIR_DEFS[mName]) {
                        var sDef = MOB_SINGLE_DIR_DEFS[mName];
                        var trackSet = criticalOnly ? this._loadedSingleMobCore : this._loadedSingleMobFull;
                        if (trackSet.has(mName)) return;
                        trackSet.add(mName);
                        if (!criticalOnly) this._loadedSingleMobCore.add(mName);
                        var mb = 'assets/anim/' + encodeURIComponent(mName) + '/';
                        var maxIdle = criticalOnly ? 1 : (sDef.idle || 3);
                        for (var ii = 0; ii < maxIdle; ii++) {
                            var ik = 'mob_' + mName + '_idle_' + ii;
                            if (!this.hasTex(ik)) { this.load.image(ik, mb + 'idle_' + ii + '.png'); added++; }
                        }
                        if (!criticalOnly) {
                            for (var ma = 0; ma < sDef.atk; ma++) {
                                var ak = 'mob_' + mName + '_atk_' + ma;
                                if (!this.hasTex(ak)) { this.load.image(ak, mb + 'attack_' + ma + '.png'); added++; }
                            }
                            var hk = 'mob_' + mName + '_hurt_0';
                            if (!this.hasTex(hk)) { this.load.image(hk, mb + 'hurt_0.png'); added++; }
                            for (var md = 0; md < sDef.death; md++) {
                                var dk = 'mob_' + mName + '_death_' + md;
                                if (!this.hasTex(dk)) { this.load.image(dk, mb + 'death_' + md + '.png'); added++; }
                            }
                        }
                    }
                }, this);
                if (needExtra && !this._extraBundleQueued && !this.textures.exists('rpg_extra_bundle')) {
                    this.load.atlas('rpg_extra_bundle', BUNDLES.extraPng, BUNDLES.extraJson);
                    this._extraBundleQueued = true;
                    added += 2;
                }
                if (needZoneTi2f) {
                    added += this.queueZoneTi2fBundle();
                }
                if (needZoneBoss) {
                    added += this.queueZoneBossBundle();
                    added += this.queueBossHallBackdrop(targetMap);
                }
                return added;
            },

            load8DirAnimSet: function (folderName, spec, opts) {
                var criticalOnly = !!(opts && opts.criticalOnly);
                if (!this._loaded8DirCore) this._loaded8DirCore = new Set();
                if (!this._loaded8DirFull) this._loaded8DirFull = new Set();
                var trackSet = criticalOnly ? this._loaded8DirCore : this._loaded8DirFull;
                if (!folderName || !spec || trackSet.has(folderName)) return 0;
                if ((folderName === '甘地妖魔' || folderName === '妖魔巡守') && this.textures.exists('rpg_boot_bundle')) {
                    trackSet.add(folderName);
                    return 0;
                }
                if ((folderName === '骷髏召喚物' || folderName === '食人妖精') && (this._extraBundleQueued || this.textures.exists('rpg_extra_bundle'))) {
                    trackSet.add(folderName);
                    return 0;
                }
                if (COMPANIONS_BUNDLE_ANIM_OWNED[folderName] && (this._companionsBundleQueued || this.textures.exists('rpg_companions_bundle'))) {
                    trackSet.add(folderName);
                    return 0;
                }
                trackSet.add(folderName);
                if (!criticalOnly) this._loaded8DirCore.add(folderName);

                var added = 0;
                var deathCnt = Math.min(6, spec.death || 4);
                var baseDir = 'assets/anim/' + encodeURIComponent(folderName) + '/';
                for (var d = 0; d < 8; d++) {
                    var sub = baseDir + 'd' + d + '/';
                    var idleCnt = criticalOnly ? 1 : (spec.idle || 3);
                    for (var i = 0; i < idleCnt; i++) {
                        var ki = 'a8_' + folderName + '_d' + d + '_idle_' + i;
                        if (!this.hasTex(ki)) { this.load.image(ki, sub + 'idle_' + i + '.png'); added++; }
                    }
                    for (var w = 0; w < (spec.walk || 4); w++) {
                        var kw = 'a8_' + folderName + '_d' + d + '_walk_' + w;
                        if (!this.hasTex(kw)) { this.load.image(kw, sub + 'walk_' + w + '.png'); added++; }
                    }
                    if (!criticalOnly) {
                        for (var a = 0; a < (spec.atk || 4); a++) {
                            var ka = 'a8_' + folderName + '_d' + d + '_atk_' + a;
                            if (!this.hasTex(ka)) { this.load.image(ka, sub + 'attack_' + a + '.png'); added++; }
                        }
                        if (spec.skill > 0) {
                            for (var s = 0; s < spec.skill; s++) {
                                var ks = 'a8_' + folderName + '_d' + d + '_sk_' + s;
                                if (!this.hasTex(ks)) { this.load.image(ks, sub + 'skill_' + s + '.png'); added++; }
                            }
                        }
                        var kh = 'a8_' + folderName + '_d' + d + '_hurt_0';
                        if (!this.hasTex(kh)) { this.load.image(kh, sub + 'hurt_0.png'); added++; }
                        for (var k = 0; k < deathCnt; k++) {
                            var kd = 'a8_' + folderName + '_d' + d + '_death_' + k;
                            if (!this.hasTex(kd)) { this.load.image(kd, sub + 'death_' + k + '.png'); added++; }
                        }
                    }
                }
                return added;
            },

            queueClassAnimSet: function (avName, wkName, opts) {
                var criticalOnly = !!(opts && opts.criticalOnly);
                if (!this._loadedClassCore) this._loadedClassCore = new Set();
                if (!this._loadedClassFull) this._loadedClassFull = new Set();
                if (!this._loadedClassSkills) this._loadedClassSkills = new Set();
                var trackKey = avName + ':' + wkName;
                var trackSet = criticalOnly ? this._loadedClassCore : this._loadedClassFull;
                if (trackSet.has(trackKey)) return 0;
                if (avName === '王子' && wkName === 'sword1' && this.hasTex('cls_王子_sword1_idle_4')) {
                    trackSet.add(trackKey);
                    return 0;
                }
                if (avName === '真夏納男騎士' && wkName === 'sword1' && (this._extraBundleQueued || this.hasTex('cls_真夏納男騎士_sword1_idle_4'))) {
                    trackSet.add(trackKey);
                    return 0;
                }
                if (COMPANIONS_BUNDLE_CLASS_OWNED[trackKey] && (this._companionsBundleQueued || this.textures.exists('rpg_companions_bundle'))) {
                    trackSet.add(trackKey);
                    return 0;
                }
                trackSet.add(trackKey);
                if (!criticalOnly) this._loadedClassCore.add(trackKey);

                var added = 0;
                var loadSkill = !criticalOnly && !this._loadedClassSkills.has(avName);
                if (loadSkill) this._loadedClassSkills.add(avName);
                for (var d = 0; d < 8; d++) {
                    var folder = iso.classAnimFolder(avName, d);
                    var base = 'assets/classanim/' + encodeURIComponent(folder) + '/';
                    var ik = 'cls_' + avName + '_' + wkName + '_idle_' + d;
                    if (!this.hasTex(ik)) { this.load.image(ik, base + wkName + '_idle_0.png'); added++; }
                    for (var f = 0; f < 4; f++) {
                        var wtk = 'cls_' + avName + '_' + wkName + '_walk_' + d + '_' + f;
                        if (!this.hasTex(wtk)) { this.load.image(wtk, base + wkName + '_walk_' + f + '.png'); added++; }
                    }
                    if (!criticalOnly) {
                        for (var a = 0; a < 4; a++) {
                            var ak = 'cls_' + avName + '_' + wkName + '_atk_' + d + '_' + a;
                            if (!this.hasTex(ak)) { this.load.image(ak, base + wkName + '_attack_' + a + '.png'); added++; }
                        }
                        if (loadSkill) {
                            var skCnt = getClassSkillFrameCount(avName, d);
                            for (var s = 0; s < skCnt; s++) {
                                var skKey = 'cls_sk_' + avName + '_' + d + '_' + s;
                                if (!this.hasTex(skKey)) { this.load.image(skKey, base + 'skill_' + s + '.png'); added++; }
                            }
                        }
                        var hk = 'cls_' + avName + '_' + wkName + '_hurt_' + d;
                        if (!this.hasTex(hk)) { this.load.image(hk, base + wkName + '_hurt_0.png'); added++; }
                    }
                }
                return added;
            },

            queueAppearanceAssets: function (app, opts) {
                var criticalOnly = !!(opts && opts.criticalOnly);
                if (!this._loadedMorphCore) this._loadedMorphCore = new Set();
                if (!this._loadedMorphFull) this._loadedMorphFull = new Set();
                var added = 0;
                if (app && app.morph) {
                    if (AUTHENTIC_DK_8DIR_MORPHS[app.morph]) {
                        if (ZONE_BOSS_OWNED[app.morph]) {
                            return this.queueZoneBossBundle();
                        }
                        if (EXTRA_BUNDLE_OWNED[app.morph] && !this._extraBundleQueued && !this.textures.exists('rpg_extra_bundle')) {
                            this.load.atlas('rpg_extra_bundle', BUNDLES.extraPng, BUNDLES.extraJson);
                            this._extraBundleQueued = true;
                            return 2;
                        }
                        return 0;
                    }
                    if (EXTRA_BUNDLE_OWNED[app.morph]) {
                        if (!this._extraBundleQueued && !this.textures.exists('rpg_extra_bundle')) {
                            this.load.atlas('rpg_extra_bundle', BUNDLES.extraPng, BUNDLES.extraJson);
                            this._extraBundleQueued = true;
                            return 2;
                        }
                        return 0;
                    }
                    if (isClassAnimMorph(app.morph)) {
                        added += this.queueClassAnimSet(app.morph, 'sword1', { criticalOnly: criticalOnly });
                    } else if (ANIM_8DIR_DEFS[app.morph]) {
                        var def8 = ANIM_8DIR_DEFS[app.morph];
                        added += this.load8DirAnimSet(def8.folder, def8, { criticalOnly: criticalOnly });
                    } else {
                        var trackSet = criticalOnly ? this._loadedMorphCore : this._loadedMorphFull;
                        if (!trackSet.has(app.morph)) {
                            trackSet.add(app.morph);
                            if (!criticalOnly) this._loadedMorphCore.add(app.morph);
                            var sfxList = MORPH_FRONT_SW_DEFS[app.morph] ? ['2', 'F', '', 'SW'] : ['2', 'F', ''];
                            sfxList.forEach(function (sfx) {
                                var frontDef = sfx === 'SW' ? MORPH_FRONT_SW_DEFS[app.morph] : null;
                                var mb = frontDef
                                    ? ('assets/anim/' + encodeURIComponent(frontDef.folder) + '/')
                                    : ('assets/morphanim/' + encodeURIComponent(app.morph + sfx) + '/');
                                var fc = getMorphFrameCounts(app.morph, sfx);
                                var idleLim = criticalOnly ? 1 : fc.idle;
                                for (var fi = 0; fi < idleLim; fi++) {
                                    var k1 = 'mrp_' + app.morph + '_' + sfx + '_idle_' + fi;
                                    if (!this.hasTex(k1)) { this.load.image(k1, mb + 'idle_' + fi + '.png'); added++; }
                                    if (fc.hasWeapon) {
                                        var kw1 = 'mrp_' + app.morph + '_' + sfx + '_idle_w_' + fi;
                                        if (!this.hasTex(kw1)) { this.load.image(kw1, mb + 'idle_w_' + fi + '.png'); added++; }
                                    }
                                }
                                if (!criticalOnly) {
                                    for (var fa = 0; fa < fc.atk; fa++) {
                                        var k2 = 'mrp_' + app.morph + '_' + sfx + '_atk_' + fa;
                                        if (!this.hasTex(k2)) { this.load.image(k2, mb + 'attack_' + fa + '.png'); added++; }
                                        if (fc.hasWeapon) {
                                            var kw2 = 'mrp_' + app.morph + '_' + sfx + '_atk_w_' + fa;
                                            if (!this.hasTex(kw2)) { this.load.image(kw2, mb + 'attack_w_' + fa + '.png'); added++; }
                                        }
                                    }
                                    for (var fs = 0; fs < fc.skill; fs++) {
                                        var ksk = 'mrp_' + app.morph + '_' + sfx + '_sk_' + fs;
                                        if (!this.hasTex(ksk)) { this.load.image(ksk, mb + 'skill_' + fs + '.png'); added++; }
                                        if (fc.hasSkillWeapon) {
                                            var kws = 'mrp_' + app.morph + '_' + sfx + '_sk_w_' + fs;
                                            if (!this.hasTex(kws)) { this.load.image(kws, mb + 'skill_w_' + fs + '.png'); added++; }
                                        }
                                    }
                                    var kh = 'mrp_' + app.morph + '_' + sfx + '_hurt_0';
                                    if (!this.hasTex(kh)) { this.load.image(kh, mb + 'hurt_0.png'); added++; }
                                    if (fc.hasWeapon) {
                                        var kwh = 'mrp_' + app.morph + '_' + sfx + '_hurt_w_0';
                                        if (!this.hasTex(kwh)) { this.load.image(kwh, mb + 'hurt_w_0.png'); added++; }
                                    }
                                }
                            }, this);
                        }
                    }
                    return added;
                }
                var av = (app && app.avatar) ? app.avatar : '王子';
                var wk = (app && app.wpnKey) ? app.wpnKey : 'sword1';
                added += this.queueClassAnimSet(av, wk, { criticalOnly: criticalOnly });
                return added;
            },

            refreshLoadedTextures: function () {
                if (!ui.ready || !this.mobVisuals) return;
                this.ingestBundleMetrics('rpg_boot_bundle');
                this.ingestBundleMetrics('rpg_extra_bundle');
                this.ingestBundleMetrics('rpg_zone_ti2f_bundle');
                this.ingestBundleMetrics('rpg_companions_bundle');
                this.ingestBundleMetrics('rpg_zone_boss_bundle');
                if (this._baseAnchorCache) this._baseAnchorCache.clear();
                var bdKey = (mapData && mapData.isBossHall && mapData.backdrop) ? mapData.backdrop.key : null;
                if (bdKey && this.textures.exists(bdKey) && this._arenaHdBakedSceneId !== mapData.sceneId) {
                    this.bakeGroundLayers();
                    this.buildProps();
                    this.applyQualityVisuals(ui.quality);
                }
                var selfScene = this;
                if (this.companionVisuals && engine && engine.state && Array.isArray(engine.state.companions)) {
                    engine.state.companions.forEach(function (c) {
                        var cvis = selfScene.companionVisuals.get(c.uid);
                        if (!cvis || !cvis.sprite || cvis.sprite.setTexture) return;
                        var ck = selfScene.resolveCompanionInitKey(c);
                        if (ck && selfScene.hasTex(ck)) {
                            var oldCSp = cvis.sprite;
                            cvis.sprite = selfScene.createSprite(oldCSp.x || 0, oldCSp.y || 0, ck);
                            try { oldCSp.destroy(); } catch (e) {}
                        }
                    });
                }
                if (engine && engine.state && Array.isArray(engine.state.mobs)) {
                    engine.state.mobs.forEach(function (m) {
                        var vis = selfScene.mobVisuals.get(m.uid);
                        if (!vis || !vis.sprite || vis.sprite.setTexture) return;
                        var sprDef = AUTHENTIC_SPR_8DIR_DEFS[m.name];
                        var def8 = ANIM_8DIR_DEFS[m.name];
                        var initMobKey = 'mob_' + m.name + '_idle_0';
                        if (sprDef) {
                            var s8k = sprDef.prefix + '_d' + (m.dir8 != null ? m.dir8 : 5) + '_idle_0';
                            if (selfScene.hasTex(s8k)) initMobKey = s8k;
                        } else if (def8) {
                            var a8k = 'a8_' + def8.folder + '_d' + (m.dir8 != null ? m.dir8 : 5) + '_idle_0';
                            if (selfScene.hasTex(a8k)) initMobKey = a8k;
                        }
                        var texKey = initMobKey;
                        if (selfScene.hasTex(texKey)) {
                            var oldSp = vis.sprite;
                            vis.sprite = selfScene.createSprite(oldSp.x || 0, oldSp.y || 0, texKey);
                            try { oldSp.destroy(); } catch (e) {}
                        }
                    });
                }
                if (this.playerSprite && !this.playerSprite.setTexture) {
                    var initKey = null;
                    if (ui.appearance && ui.appearance.morph) {
                        var fDef = AUTHENTIC_DK_8DIR_MORPHS[ui.appearance.morph];
                        if (fDef) {
                            var fk = fDef.prefix + '_d' + (engine.player.dir8 != null ? engine.player.dir8 : 4) + '_idle_0';
                            if (this.hasTex(fk)) initKey = fk;
                        } else {
                            initKey = this.hasTex('mrp_' + ui.appearance.morph + '_SW_idle_0')
                                ? ('mrp_' + ui.appearance.morph + '_SW_idle_0')
                                : (this.hasTex('mrp_' + ui.appearance.morph + '__idle_0') ? ('mrp_' + ui.appearance.morph + '__idle_0') : null);
                        }
                    } else {
                        var ck = 'cls_' + ui.appearance.avatar + '_' + ui.appearance.wpnKey + '_idle_' + engine.player.dir8;
                        if (this.hasTex(ck)) initKey = ck;
                    }
                    if (initKey) {
                        var oldP = this.playerSprite;
                        this.playerSprite = this.createSprite(oldP.x || 0, oldP.y || 0, initKey);
                        try { oldP.destroy(); } catch (e) {}
                    }
                }
                this.syncPlayerVisual(0, 1);
            },

            ensureAppearanceLoaded: function (app) {
                var a1 = this.queueAppearanceAssets(app, { criticalOnly: true });
                var a2 = this.queueAppearanceAssets(app, { criticalOnly: false });
                if (a1 + a2 > 0) this._kickLoader();
            },

            spawnSpriteFx: function (prefix, frameCount, wx, wy, opts) {
                opts = opts || {};
                var initKey = opts.fixedKey || (prefix + '_0');
                if (!this.hasTex(initKey)) return;
                var img = this.createSprite(wx, wy, initKey)
                    .setOrigin(opts.ox != null ? opts.ox : 0.5, opts.oy != null ? opts.oy : 0.65)
                    .setScale(opts.scale || 1.0)
                    .setDepth(opts.depth || 506000);
                if (opts.useMetricsOrigin) {
                    var initMet = this.getTextureMetrics(initKey);
                    if (initMet) this.applySpriteOrigin(img, initMet.originX, initMet.originY, false);
                }
                if (opts.addBlend !== false) img.setBlendMode(PhaserLib.BlendModes.ADD);
                this.spriteFxList.push({
                    img: img,
                    prefix: prefix,
                    fixedKey: opts.fixedKey || null,
                    useMetricsOrigin: !!opts.useMetricsOrigin,
                    fadeStart: opts.fadeStart != null ? opts.fadeStart : 0.78,
                    frameCount: frameCount,
                    fps: opts.fps || 14,
                    elapsed: 0,
                    sx: opts.sx != null ? opts.sx : wx,
                    sy: opts.sy != null ? opts.sy : wy,
                    tx: opts.tx != null ? opts.tx : wx,
                    ty: opts.ty != null ? opts.ty : wy,
                    duration: opts.duration || (frameCount / (opts.fps || 14))
                });
            },

            getRenderGridPos: function (ent, alpha) {
                var a = alpha != null ? alpha : 1;
                var pu = ent.prevU != null ? ent.prevU : ent.u;
                var pv = ent.prevV != null ? ent.prevV : ent.v;
                return {
                    u: pu + (ent.u - pu) * a,
                    v: pv + (ent.v - pv) * a
                };
            },

            // 自動量測精靈實際非透明像素邊界（先排除地面純黑斜影），計算身體質心與視覺中線，避免影子把血條／名牌拉偏
            getTextureMetrics: function (texKey) {
                if (!this._boundsCache) this._boundsCache = new Map();
                if (this._boundsCache.has(texKey)) return this._boundsCache.get(texKey);
                this.ingestBundleMetrics('rpg_boot_bundle');
                this.ingestBundleMetrics('rpg_extra_bundle');
                this.ingestBundleMetrics('rpg_zone_ti2f_bundle');
                this.ingestBundleMetrics('rpg_companions_bundle');
                this.ingestBundleMetrics('rpg_zone_boss_bundle');
                if (this._boundsCache.has(texKey)) return this._boundsCache.get(texKey);
                if (!this.textures || !this.textures.exists(texKey)) return null;
                var tex = this.textures.get(texKey);
                var img = tex && tex.getSourceImage ? tex.getSourceImage() : null;
                if (!img || !img.width || !img.height) return null;

                var w = img.width;
                var h = img.height;
                var fallback = {
                    width: w, height: h, minY: 0, maxY: h - 1, midY: (h - 1) * 0.5,
                    footFromMidY: h * 0.5, visW: w, visH: h,
                    bodyCenterX: w * 0.5, torsoCenterX: w * 0.5, originX: 0.5, originY: 0.88
                };
                try {
                    if (!this._probeCanvas) this._probeCanvas = document.createElement('canvas');
                    this._probeCanvas.width = w;
                    this._probeCanvas.height = h;
                    var pctx = this._probeCanvas.getContext('2d', { willReadFrequently: true });
                    pctx.clearRect(0, 0, w, h);
                    pctx.drawImage(img, 0, 0);
                    var data = pctx.getImageData(0, 0, w, h).data;
                    var minX = w, minY = h, maxX = -1, maxY = -1;
                    var sumX = 0, cnt = 0;
                    for (var y = 0; y < h; y++) {
                        for (var x = 0; x < w; x++) {
                            var idx = (y * w + x) * 4;
                            if (data[idx + 3] > 20 && (data[idx] + data[idx + 1] + data[idx + 2]) >= 34) {
                                if (x < minX) minX = x;
                                if (x > maxX) maxX = x;
                                if (y < minY) minY = y;
                                if (y > maxY) maxY = y;
                                sumX += x;
                                cnt++;
                            }
                        }
                    }
                    // 若整張圖極暗（無高於黑影門檻像素），回退純透明度掃描
                    if (maxY < minY) {
                        minX = w; minY = h; maxX = -1; maxY = -1;
                        sumX = 0; cnt = 0;
                        for (var y2 = 0; y2 < h; y2++) {
                            for (var x2 = 0; x2 < w; x2++) {
                                if (data[(y2 * w + x2) * 4 + 3] > 16) {
                                    if (x2 < minX) minX = x2;
                                    if (x2 > maxX) maxX = x2;
                                    if (y2 < minY) minY = y2;
                                    if (y2 > maxY) maxY = y2;
                                    sumX += x2;
                                    cnt++;
                                }
                            }
                        }
                    }
                    if (maxY >= minY) {
                        var vW = Math.max(1, maxX - minX + 1);
                        var vH = Math.max(1, maxY - minY + 1);
                        var bodyCenterX = cnt > 0 ? (sumX / cnt) : ((minX + maxX) * 0.5);
                        var midY = (minY + maxY) * 0.5;
                        var footFromMidY = (maxY + 1) - midY;
                        var tEndY = Math.min(maxY, minY + Math.max(10, Math.round(vH * 0.52)));
                        var sumTx = 0, cntTx = 0;
                        for (var ty = minY; ty <= tEndY; ty++) {
                            for (var tx = minX; tx <= maxX; tx++) {
                                var tidx = (ty * w + tx) * 4;
                                if (data[tidx + 3] > 20 && (data[tidx] + data[tidx + 1] + data[tidx + 2]) >= 34) {
                                    sumTx += tx;
                                    cntTx++;
                                }
                            }
                        }
                        var tCx = cntTx > 0 ? (sumTx / cntTx) : bodyCenterX;
                        var fStartY = Math.max(minY, maxY - 10);
                        var sumFx = 0, cntFx = 0;
                        var footXs = [];
                        for (var fy = fStartY; fy <= maxY; fy++) {
                            for (var fx = minX; fx <= maxX; fx++) {
                                var fidx = (fy * w + fx) * 4;
                                if (data[fidx + 3] > 20 && (data[fidx] + data[fidx + 1] + data[fidx + 2]) >= 34) {
                                    sumFx += fx;
                                    cntFx++;
                                    footXs.push(fx);
                                }
                            }
                        }
                        var fCx = cntFx > 0 ? (sumFx / cntFx) : bodyCenterX;
                        // 穩健雙腳中心：剔除距離底部質心超過 13px 的垂地長武器尖端像素
                        var sumCoreFx = 0, cntCoreFx = 0;
                        for (var fxi = 0; fxi < footXs.length; fxi++) {
                            if (Math.abs(footXs[fxi] - fCx) <= 13) {
                                sumCoreFx += footXs[fxi];
                                cntCoreFx++;
                            }
                        }
                        var footCoreX = cntCoreFx > 0 ? (sumCoreFx / cntCoreFx) : fCx;

                        // 頭部中心：不受雙手與武器影響的純淨脊椎頂點
                        var hEndY = Math.min(maxY, minY + Math.min(10, Math.floor(vH * 0.22)));
                        var sumHx = 0, cntHx = 0;
                        for (var hy = minY; hy <= hEndY; hy++) {
                            for (var hx = minX; hx <= maxX; hx++) {
                                var hidx = (hy * w + hx) * 4;
                                if (data[hidx + 3] > 20 && (data[hidx] + data[hidx + 1] + data[hidx + 2]) >= 34) {
                                    sumHx += hx;
                                    cntHx++;
                                }
                            }
                        }
                        var headCenterX = cntHx > 0 ? (sumHx / cntHx) : tCx;

                        var res = {
                            width: w,
                            height: h,
                            minY: minY,
                            maxY: maxY,
                            midY: midY,
                            footFromMidY: footFromMidY,
                            visW: vW,
                            visH: vH,
                            bodyCenterX: bodyCenterX,
                            torsoCenterX: tCx,
                            headCenterX: headCenterX,
                            footCoreX: footCoreX,
                            footOriginX: Math.max(0.12, Math.min(0.88, footCoreX / w)),
                            originX: Math.max(0.12, Math.min(0.88, bodyCenterX / w)),
                            originY: Math.max(0.45, Math.min(0.98, (maxY + 1) / h))
                        };
                        this._boundsCache.set(texKey, res);
                        return res;
                    }
                } catch (e) {}
                this._boundsCache.set(texKey, fallback);
                return fallback;
            },

            // 取得同一組精靈共畫布的固定基準錨點，避免走路每一幀重算 originY 造成角色上下抽跳
            getBaseAnchorMetrics: function (cacheKey, candidateTexKeys) {
                if (!this._baseAnchorCache) this._baseAnchorCache = new Map();
                if (this._baseAnchorCache.has(cacheKey)) return this._baseAnchorCache.get(cacheKey);
                for (var i = 0; i < candidateTexKeys.length; i++) {
                    var tk = candidateTexKeys[i];
                    if (tk && this.hasTex(tk)) {
                        var met = this.getTextureMetrics(tk);
                        if (met) {
                            this._baseAnchorCache.set(cacheKey, met);
                            return met;
                        }
                    }
                }
                return null;
            },

            // Phaser 3 啟用水平翻轉（flipX）時，必須將非對稱 originX 鏡像為 (1 - originX)，否則精靈會偏離血條／紅圈中心
            applySpriteOrigin: function (sprite, rawOx, rawOy, isFlipped) {
                var ox = rawOx != null ? rawOx : 0.5;
                var oy = rawOy != null ? rawOy : 0.85;
                sprite.setOrigin(isFlipped ? (1 - ox) : ox, oy);
            },

            // 熱路徑先查快取；命中時零陣列配置與零字串拼接
            getWalkSeqOriginFast: function (seqId, frameIdx, buildKeysFn) {
                if (this._walkSeqCache && this._walkSeqCache.has(seqId)) {
                    var cachedSeq = this._walkSeqCache.get(seqId);
                    if (cachedSeq && cachedSeq.length > 0) {
                        var fIdx = ((frameIdx | 0) % cachedSeq.length + cachedSeq.length) % cachedSeq.length;
                        if (cachedSeq[fIdx]) return cachedSeq[fIdx];
                    }
                }
                var keys = typeof buildKeysFn === 'function' ? buildKeysFn() : [];
                return this.getWalkSeqOrigin(seqId, frameIdx, keys, null);
            },

            // 多幀走路序列線性 Root Motion 與真實靴底錨點計算：消除武器拉偏與蹲姿浮沉，並抵消跨步水平抖動
            getWalkSeqOrigin: function (seqId, frameIdx, walkTexKeys, unarmedWalkTexKeys) {
                if (!this._walkSeqCache) this._walkSeqCache = new Map();
                var n = walkTexKeys ? walkTexKeys.length : 0;
                if (n <= 0) return { ox: 0.5, oy: 0.85 };
                var fClamped = ((frameIdx | 0) % n + n) % n;

                if (this._walkSeqCache.has(seqId)) {
                    var cachedSeq = this._walkSeqCache.get(seqId);
                    if (cachedSeq && cachedSeq[fClamped]) return cachedSeq[fClamped];
                }

                var wMets = [];
                var uMets = [];
                var allWalkReady = true;
                var allUnarmedReady = !!(unarmedWalkTexKeys && unarmedWalkTexKeys.length === n);
                for (var i = 0; i < n; i++) {
                    var wm = this.getTextureMetrics(walkTexKeys[i]);
                    if (!wm) { allWalkReady = false; break; }
                    wMets.push(wm);
                    if (allUnarmedReady) {
                        var um = this.getTextureMetrics(unarmedWalkTexKeys[i]);
                        if (!um) allUnarmedReady = false;
                        else uMets.push(um);
                    }
                }

                if (!allWalkReady) {
                    var curFallback = this.getTextureMetrics(walkTexKeys[fClamped]);
                    return curFallback
                        ? { ox: curFallback.footOriginX != null ? curFallback.footOriginX : curFallback.originX, oy: curFallback.originY }
                        : { ox: 0.5, oy: 0.85 };
                }

                var fitHeadsX = [];
                var fitTopsY = [];
                var bootHeights = [];
                if (allUnarmedReady) {
                    var sumUH = 0;
                    for (var iu = 0; iu < n; iu++) sumUH += uMets[iu].visH;
                    var meanBootVisH = sumUH / n;
                    for (var ju = 0; ju < n; ju++) {
                        var dxHead = wMets[ju].headCenterX - uMets[ju].headCenterX;
                        fitHeadsX.push(uMets[ju].headCenterX + dxHead);
                        fitTopsY.push(uMets[ju].minY);
                        bootHeights.push(meanBootVisH);
                    }
                } else {
                    var sumWH = 0;
                    for (var iw = 0; iw < n; iw++) sumWH += wMets[iw].visH;
                    var meanWalkVisH = sumWH / n;
                    for (var jw = 0; jw < n; jw++) {
                        fitHeadsX.push(wMets[jw].headCenterX != null ? wMets[jw].headCenterX : wMets[jw].bodyCenterX);
                        fitTopsY.push(wMets[jw].minY);
                        bootHeights.push(meanWalkVisH);
                    }
                }

                // 以不受抬腳與長劍擺動污染之頭部質心與頭頂高度做最小平方法線性擬合，徹底消除原版 4 幀橫/縱向抽抖
                var meanF = (n - 1) * 0.5;
                var meanHX = 0, meanTY = 0;
                for (var mi = 0; mi < n; mi++) { meanHX += fitHeadsX[mi]; meanTY += fitTopsY[mi]; }
                meanHX /= n; meanTY /= n;
                var numX = 0, numY = 0, denF = 0;
                for (var ri = 0; ri < n; ri++) {
                    var df = ri - meanF;
                    denF += df * df;
                    numX += df * (fitHeadsX[ri] - meanHX);
                    numY += df * (fitTopsY[ri] - meanTY);
                }
                var slopeX = denF > 0 ? (numX / denF) : 0;
                var slopeY = denF > 0 ? (numY / denF) : 0;
                var baseX0 = meanHX - slopeX * meanF;
                var baseY0 = meanTY - slopeY * meanF;

                var origins = [];
                for (var f = 0; f < n; f++) {
                    var fitX = baseX0 + f * slopeX;
                    var fitBootY = baseY0 + f * slopeY + bootHeights[f];
                    origins.push({
                        ox: Math.max(0.12, Math.min(0.88, fitX / wMets[f].width)),
                        oy: Math.max(0.40, Math.min(0.98, Math.min(wMets[f].maxY + 2, fitBootY) / wMets[f].height))
                    });
                }
                if (allUnarmedReady || !unarmedWalkTexKeys) {
                    this._walkSeqCache.set(seqId, origins);
                }
                return origins[fClamped];
            },

            // 取得職業待機真實靴底錨點（自動扣除 d2/d3 單手垂劍向下超出靴底之高度）
            getClassIdleAnchor: function (avName, wkName, dir8) {
                var wKey = 'cls_' + avName + '_' + wkName + '_idle_' + dir8;
                var wMet = this.getTextureMetrics(wKey);
                if (!wMet) return null;
                if (wkName !== 'unarmed') {
                    var uKey = 'cls_' + avName + '_unarmed_idle_' + dir8;
                    var uMet = this.getTextureMetrics(uKey);
                    if (uMet) {
                        var dxHead = wMet.headCenterX - uMet.headCenterX;
                        var bootBottom = Math.min(wMet.maxY + 1, wMet.minY + uMet.visH);
                        return {
                            ox: Math.max(0.12, Math.min(0.88, (uMet.footCoreX + dxHead) / wMet.width)),
                            oy: Math.max(0.40, Math.min(0.98, bootBottom / wMet.height)),
                            visH: uMet.visH
                        };
                    }
                }
                return {
                    ox: wMet.footOriginX != null ? wMet.footOriginX : wMet.originX,
                    oy: wMet.originY,
                    visH: wMet.visH
                };
            },

            // 驗證 _w_ 發光武器圖層核心亮部是否確實貼合本體（過濾 F/2 等方向體外飄浮錯位雜點）
            isWeaponTexAligned: function (bodyKey, wpnKey) {
                if (!this.hasTex(bodyKey) || !this.hasTex(wpnKey)) return false;
                if (!this._wpnAlignCache) this._wpnAlignCache = new Map();
                var ck = bodyKey + '|' + wpnKey;
                if (this._wpnAlignCache.has(ck)) return this._wpnAlignCache.get(ck);
                var okAlign = true;
                try {
                    var bBuf = this._readTexPixels(bodyKey);
                    var wBuf = this._readTexPixels(wpnKey);
                    if (bBuf && wBuf && bBuf.w === wBuf.w && bBuf.h === wBuf.h) {
                        var bd = bBuf.data;
                        var wd = wBuf.data;
                        var wCnt = 0, wOnBody = 0;
                        for (var i = 0; i < wd.length; i += 4) {
                            if (wd[i + 3] > 65) {
                                wCnt++;
                                if (bd[i + 3] > 22 && (bd[i] + bd[i + 1] + bd[i + 2]) >= 34) wOnBody++;
                            }
                        }
                        okAlign = (wCnt >= 8 && (wOnBody / wCnt) >= 0.55);
                    }
                } catch (e) {}
                this._wpnAlignCache.set(ck, okAlign);
                return okAlign;
            },

            // 共用工具：由 Phaser 紋理安全讀取離屏像素資料（支援預烘焙裁邊圖集還原完整原圖尺寸）
            _readTexPixels: function (key) {
                var info = this.getTexFrameInfo(key);
                if (!info) return null;
                var tex = this.textures.get(info.texKey);
                var im = tex && tex.getSourceImage ? tex.getSourceImage() : null;
                if (!im || !im.width || !im.height) return null;
                if (!this._probeCanvas) this._probeCanvas = document.createElement('canvas');
                var pctx = this._probeCanvas.getContext('2d', { willReadFrequently: true });
                if (info.frameKey) {
                    var fr = tex.get(info.frameKey);
                    if (!fr) return null;
                    var fw = fr.realWidth || fr.width || im.width;
                    var fh = fr.realHeight || fr.height || im.height;
                    this._probeCanvas.width = fw;
                    this._probeCanvas.height = fh;
                    pctx.clearRect(0, 0, fw, fh);
                    pctx.drawImage(im, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight, fr.x || 0, fr.y || 0, fr.cutWidth, fr.cutHeight);
                    return { w: fw, h: fh, data: new Uint8ClampedArray(pctx.getImageData(0, 0, fw, fh).data) };
                }
                this._probeCanvas.width = im.width;
                this._probeCanvas.height = im.height;
                pctx.clearRect(0, 0, im.width, im.height);
                pctx.drawImage(im, 0, 0);
                return { w: im.width, h: im.height, data: new Uint8ClampedArray(pctx.getImageData(0, 0, im.width, im.height).data) };
            },

            _computePixelBounds: function (buf, ignoreShadow) {
                var minX = buf.w, maxX = -1, minY = buf.h, maxY = -1;
                for (var y = 0; y < buf.h; y++) {
                    for (var x = 0; x < buf.w; x++) {
                        var i = (y * buf.w + x) * 4;
                        var a = buf.data[i + 3];
                        if (a <= 20) continue;
                        if (ignoreShadow && (buf.data[i] + buf.data[i + 1] + buf.data[i + 2]) < 36) continue;
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
                if (maxY <= minY + 10) return null;
                return { minX: minX, maxX: maxX, minY: minY, maxY: maxY, visW: maxX - minX + 1, visH: maxY - minY + 1, footY: maxY, cx: Math.round((minX + maxX) / 2) };
            },

            // v1.1.0 無行走幀怪物／變身通用邁步合成器（高崙沉重踏步擺臂 / 夏洛伯 8 連通蜘蛛腳交替爬行 / 雙足怪過中線跨步）
            getOrBuildMonsterWalk: function (cacheId, baseTexKey, kind) {
                if (!this.textures || !this.hasTex(baseTexKey)) return null;
                if (!this._mobWalkCache) this._mobWalkCache = new Map();
                var fullKey = cacheId + ':' + baseTexKey + ':' + kind;
                if (this._mobWalkCache.has(fullKey)) return this._mobWalkCache.get(fullKey);

                var srcImg = this._readTexPixels(baseTexKey);
                if (!srcImg) return null;
                var bnd = this._computePixelBounds(srcImg, false);
                var bndSolid = this._computePixelBounds(srcImg, true);
                if (!bnd || !bndSolid) return null;

                var CW = Math.max(96, bnd.visW + 28);
                var CH = Math.max(96, bnd.visH + 24);
                var OCX = Math.round(CW / 2);
                var OGY = CH - 12;
                var srcCx = bndSolid.cx;
                var srcFootY = bndSolid.maxY;
                var shiftX = OCX - srcCx;
                var shiftY = OGY - srcFootY;

                var putM = function (buf, x, y, r, g, b, a) {
                    var ix = Math.round(x), iy = Math.round(y);
                    if (ix < 0 || ix >= CW || iy < 0 || iy >= CH || a <= 0) return;
                    var idx = (iy * CW + ix) * 4;
                    if (a >= 254) { buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = 255; return; }
                    var sa = a / 255, da = buf[idx + 3] / 255, outA = sa + da * (1 - sa);
                    if (outA <= 0) return;
                    buf[idx] = Math.round((r * sa + buf[idx] * da * (1 - sa)) / outA);
                    buf[idx + 1] = Math.round((g * sa + buf[idx + 1] * da * (1 - sa)) / outA);
                    buf[idx + 2] = Math.round((b * sa + buf[idx + 2] * da * (1 - sa)) / outA);
                    buf[idx + 3] = Math.round(outA * 255);
                };

                var walkFrames = [];
                var ctxM = this._probeCanvas.getContext('2d');

                if (kind === 'golem') {
                    var waistY = bndSolid.minY + Math.round(bndSolid.visH * 0.44);
                    var armGapX = Math.round(bndSolid.visW * 0.28);
                    var gStates = [
                        { bob: 1.8, tilt: -1.5, lArmY: 4.8,  rArmY: -4.8, lLegX: -4.5, lLegY: 0.5,  lSh: 1.0,  rLegX: 4.5,  rLegY: -5.5, rSh: 0.74 },
                        { bob: 0.0, tilt: 0.0,  lArmY: 0.8,  rArmY: -0.8, lLegX: 0.6,  lLegY: 0.0,  lSh: 1.0,  rLegX: -0.5, rLegY: -6.5, rSh: 0.82 },
                        { bob: 1.8, tilt: 1.5,  lArmY: -4.8, rArmY: 4.8,  lLegX: 4.5,  lLegY: -5.5, lSh: 0.74, rLegX: -4.5, rLegY: 0.5,  rSh: 1.0 },
                        { bob: 0.0, tilt: 0.0,  lArmY: -0.8, rArmY: 0.8,  lLegX: -0.5, lLegY: -6.5, lSh: 0.82, rLegX: 0.6,  rLegY: 0.0,  rSh: 1.0 }
                    ];
                    for (var gi = 0; gi < 4; gi++) {
                        var gst = gStates[gi];
                        var gImg = ctxM.createImageData(CW, CH);
                        var gOut = gImg.data;
                        var stampG = function (flt, dxf, dyf, sh) {
                            for (var gy = bndSolid.minY; gy <= bndSolid.maxY; gy++) {
                                for (var gx = bndSolid.minX; gx <= bndSolid.maxX; gx++) {
                                    var gsi = (gy * srcImg.w + gx) * 4;
                                    var ga = srcImg.data[gsi + 3];
                                    if (ga <= 24 || !flt(gx, gy)) continue;
                                    var px = gx + shiftX + dxf(gx, gy), py = gy + shiftY + dyf(gx, gy);
                                    var rr = Math.round(srcImg.data[gsi] * sh), gg = Math.round(srcImg.data[gsi + 1] * sh), bb = Math.round(srcImg.data[gsi + 2] * sh);
                                    putM(gOut, px, py, rr, gg, bb, ga);
                                    putM(gOut, px + 0.5, py, rr, gg, bb, Math.round(ga * 0.7));
                                    putM(gOut, px, py + 0.5, rr, gg, bb, Math.round(ga * 0.7));
                                }
                            }
                        };
                        var drawGLeg = function (isLeft) {
                            var dx0 = isLeft ? gst.lLegX : gst.rLegX;
                            var dy0 = isLeft ? gst.lLegY : gst.rLegY;
                            var sh0 = isLeft ? gst.lSh : gst.rSh;
                            stampG(
                                function (x, y) { return y >= waistY - 2 && Math.abs(x - srcCx) <= armGapX && (isLeft ? x <= srcCx : x > srcCx); },
                                function (x, y) { var tb = Math.max(0, Math.min(1, (y - (waistY - 2)) / Math.max(1, srcFootY - waistY))); return dx0 * tb; },
                                function (x, y) { var tb = Math.max(0, Math.min(1, (y - (waistY - 2)) / Math.max(1, srcFootY - waistY))); return gst.bob * (1 - tb) + dy0 * tb; },
                                sh0
                            );
                        };
                        if (gst.lSh >= gst.rSh) { drawGLeg(false); drawGLeg(true); }
                        else { drawGLeg(true); drawGLeg(false); }
                        stampG(function (x, y) { return y <= waistY + 5 && Math.abs(x - srcCx) <= armGapX + 2; }, function () { return gst.tilt; }, function () { return gst.bob; }, 1.0);
                        stampG(
                            function (x) { return (x - srcCx) < -armGapX; },
                            function (x, y) { var ab = Math.max(0, Math.min(1, (y - (bndSolid.minY + 10)) / Math.max(1, bndSolid.visH - 12))); return gst.tilt * 0.5 + gst.lArmY * 0.35 * ab; },
                            function (x, y) { var ab = Math.max(0, Math.min(1, (y - (bndSolid.minY + 10)) / Math.max(1, bndSolid.visH - 12))); return gst.bob + gst.lArmY * ab; },
                            gst.lSh >= 1 ? 1.0 : 0.90
                        );
                        stampG(
                            function (x) { return (x - srcCx) > armGapX; },
                            function (x, y) { var ab = Math.max(0, Math.min(1, (y - (bndSolid.minY + 10)) / Math.max(1, bndSolid.visH - 12))); return gst.tilt * 0.5 + gst.rArmY * 0.35 * ab; },
                            function (x, y) { var ab = Math.max(0, Math.min(1, (y - (bndSolid.minY + 10)) / Math.max(1, bndSolid.visH - 12))); return gst.bob + gst.rArmY * ab; },
                            gst.rSh >= 1 ? 1.0 : 0.90
                        );
                        var gCan = document.createElement('canvas'); gCan.width = CW; gCan.height = CH;
                        gCan.getContext('2d').putImageData(gImg, 0, 0);
                        var gk = 'mwk_' + cacheId + '_' + gi;
                        if (this.textures.exists(gk)) this.textures.remove(gk);
                        this.textures.addCanvas(gk, gCan);
                        walkFrames.push(gk);
                    }
                } else if (kind === 'spider') {
                    var headCy = Math.round(bndSolid.minY + bndSolid.visH * 0.56);
                    var coreR = Math.max(11, Math.round(bndSolid.visH * 0.16));
                    var W0 = srcImg.w, H0 = srcImg.h;
                    var lblMap = new Int16Array(W0 * H0);
                    var nextComp = 1;
                    var compGrp = new Map();
                    for (var sy0 = 0; sy0 < H0; sy0++) {
                        for (var sx0 = 0; sx0 < W0; sx0++) {
                            var sidx = sy0 * W0 + sx0;
                            if (srcImg.data[sidx * 4 + 3] <= 22 || lblMap[sidx] !== 0) continue;
                            if (Math.hypot(sx0 - srcCx, sy0 - headCy) <= coreR) { lblMap[sidx] = -1; continue; }
                            var cid = nextComp++;
                            var q = [sidx];
                            lblMap[sidx] = cid;
                            var sumX = 0, sumY = 0, cnt = 0;
                            for (var qi = 0; qi < q.length; qi++) {
                                var cur = q[qi], cy = Math.floor(cur / W0), cx2 = cur % W0;
                                sumX += cx2; sumY += cy; cnt++;
                                for (var ddy = -1; ddy <= 1; ddy++) {
                                    for (var ddx = -1; ddx <= 1; ddx++) {
                                        if (!ddx && !ddy) continue;
                                        var nx = cx2 + ddx, ny = cy + ddy;
                                        if (nx < 0 || nx >= W0 || ny < 0 || ny >= H0) continue;
                                        var nIdx = ny * W0 + nx;
                                        if (lblMap[nIdx] !== 0 || srcImg.data[nIdx * 4 + 3] <= 22) continue;
                                        if (Math.hypot(nx - srcCx, ny - headCy) <= coreR) continue;
                                        lblMap[nIdx] = cid;
                                        q.push(nIdx);
                                    }
                                }
                            }
                            var mAng = Math.atan2(sumY / cnt - headCy, sumX / cnt - srcCx);
                            var sec = Math.floor((mAng + Math.PI) / (Math.PI / 4)) % 8;
                            compGrp.set(cid, (sec % 2 === 0) ? 'A' : 'B');
                        }
                    }
                    var spStates = [
                        { aRot: 0.23,  aLift: -4.2, aSh: 1.0,  bRot: -0.23, bLift: 0.8,  bSh: 0.84, bob: 0 },
                        { aRot: 0.04,  aLift: -0.6, aSh: 0.96, bRot: -0.04, bLift: -4.2, bSh: 0.90, bob: -1 },
                        { aRot: -0.23, aLift: 0.8,  aSh: 0.84, bRot: 0.23,  bLift: -4.2, bSh: 1.0,  bob: 0 },
                        { aRot: -0.04, aLift: -4.2, aSh: 0.90, bRot: 0.04,  bLift: -0.6, bSh: 0.96, bob: -1 }
                    ];
                    for (var si = 0; si < 4; si++) {
                        var sst = spStates[si];
                        var spImg = ctxM.createImageData(CW, CH);
                        var spOut = spImg.data;
                        for (var sy1 = 0; sy1 < H0; sy1++) {
                            for (var sx1 = 0; sx1 < W0; sx1++) {
                                var pIdx = (sy1 * W0 + sx1) * 4;
                                var pa = srcImg.data[pIdx + 3];
                                if (pa <= 22) continue;
                                var lb = lblMap[sy1 * W0 + sx1];
                                var pr = srcImg.data[pIdx], pg = srcImg.data[pIdx + 1], pb = srcImg.data[pIdx + 2];
                                if (lb === -1) {
                                    putM(spOut, sx1 + shiftX, sy1 + shiftY + sst.bob, pr, pg, pb, pa);
                                } else if (lb > 0) {
                                    var grp = compGrp.get(lb);
                                    var rx = sx1 - srcCx, ry = sy1 - headCy;
                                    var blend = Math.max(0, Math.min(1, (Math.hypot(rx, ry) - (coreR - 0.5)) / Math.max(8, coreR)));
                                    var rot = (grp === 'A' ? sst.aRot : sst.bRot) * blend;
                                    var lift = (grp === 'A' ? sst.aLift : sst.bLift) * blend;
                                    var lsh = (grp === 'A' ? sst.aSh : sst.bSh);
                                    var cosR = Math.cos(rot), sinR = Math.sin(rot);
                                    var px2 = srcCx + (rx * cosR - ry * sinR) + shiftX;
                                    var py2 = headCy + (rx * sinR + ry * cosR) + lift + shiftY;
                                    var prr = Math.round(pr * lsh), pgg = Math.round(pg * lsh), pbb = Math.round(pb * lsh);
                                    putM(spOut, px2, py2, prr, pgg, pbb, pa);
                                    putM(spOut, px2 + 0.5, py2, prr, pgg, pbb, Math.round(pa * 0.65));
                                    putM(spOut, px2, py2 + 0.5, prr, pgg, pbb, Math.round(pa * 0.65));
                                }
                            }
                        }
                        var spCan = document.createElement('canvas'); spCan.width = CW; spCan.height = CH;
                        spCan.getContext('2d').putImageData(spImg, 0, 0);
                        var spk = 'mwk_' + cacheId + '_' + si;
                        if (this.textures.exists(spk)) this.textures.remove(spk);
                        this.textures.addCanvas(spk, spCan);
                        walkFrames.push(spk);
                    }
                } else {
                    // 通用雙足（骷髏弓箭手、HD 雙足與其餘 3 向變身）：保護上身，對腰下雙腿交錯跨步
                    var bHipY = bndSolid.minY + Math.round(bndSolid.visH * 0.56);
                    var bStepAmp = Math.max(6.2, Math.min(9.5, bndSolid.visH * 0.095));
                    var bLiftAmp = Math.max(4.8, Math.min(7.5, bndSolid.visH * 0.075));
                    var bStates = [
                        { lDx: -bStepAmp, lDy: 0.7, lSh: 1.0, rDx: bStepAmp, rDy: -bLiftAmp * 0.85, rSh: 0.76, bob: 0 },
                        { lDx: 0.8, lDy: 0.0, lSh: 1.0, rDx: -0.8, rDy: -bLiftAmp, rSh: 0.84, bob: -1 },
                        { lDx: bStepAmp, lDy: -bLiftAmp * 0.85, lSh: 0.76, rDx: -bStepAmp, rDy: 0.7, rSh: 1.0, bob: 0 },
                        { lDx: -0.8, lDy: -bLiftAmp, lSh: 0.84, rDx: 0.8, rDy: 0.0, rSh: 1.0, bob: -1 }
                    ];
                    for (var bi = 0; bi < 4; bi++) {
                        var bst = bStates[bi];
                        var bImg = ctxM.createImageData(CW, CH);
                        var bOut = bImg.data;
                        var drawBLeg = function (isL, dx, dy, sh) {
                            for (var ly = bHipY; ly <= srcFootY; ly++) {
                                var lt = (ly - bHipY) / Math.max(1, srcFootY - bHipY);
                                for (var lx = bndSolid.minX; lx <= bndSolid.maxX; lx++) {
                                    if (isL && lx > srcCx) continue;
                                    if (!isL && lx <= srcCx) continue;
                                    var li = (ly * srcImg.w + lx) * 4;
                                    var la = srcImg.data[li + 3];
                                    if (la <= 24) continue;
                                    var lr = Math.round(srcImg.data[li] * sh), lg = Math.round(srcImg.data[li + 1] * sh), lb = Math.round(srcImg.data[li + 2] * sh);
                                    var ox = lx + shiftX + dx * lt, oy = ly + shiftY + bst.bob * (1 - lt) + dy * lt;
                                    putM(bOut, ox, oy, lr, lg, lb, la);
                                    putM(bOut, ox + 0.5, oy, lr, lg, lb, Math.round(la * 0.65));
                                    putM(bOut, ox, oy + 0.5, lr, lg, lb, Math.round(la * 0.65));
                                }
                            }
                        };
                        if (bst.lSh >= bst.rSh) { drawBLeg(false, bst.rDx, bst.rDy, bst.rSh); drawBLeg(true, bst.lDx, bst.lDy, bst.lSh); }
                        else { drawBLeg(true, bst.lDx, bst.lDy, bst.lSh); drawBLeg(false, bst.rDx, bst.rDy, bst.rSh); }
                        for (var uy = bndSolid.minY; uy < bHipY; uy++) {
                            for (var ux = bndSolid.minX; ux <= bndSolid.maxX; ux++) {
                                var ui2 = (uy * srcImg.w + ux) * 4;
                                var ua = srcImg.data[ui2 + 3];
                                if (ua <= 24) continue;
                                putM(bOut, ux + shiftX, uy + shiftY + bst.bob, srcImg.data[ui2], srcImg.data[ui2 + 1], srcImg.data[ui2 + 2], ua);
                            }
                        }
                        var bCan = document.createElement('canvas'); bCan.width = CW; bCan.height = CH;
                        bCan.getContext('2d').putImageData(bImg, 0, 0);
                        var bk = 'mwk_' + cacheId + '_' + bi;
                        if (this.textures.exists(bk)) this.textures.remove(bk);
                        this.textures.addCanvas(bk, bCan);
                        walkFrames.push(bk);
                    }
                }

                var mPack = {
                    frames: walkFrames,
                    ox: 0.5,
                    oy: (OGY + 1) / CH,
                    baseVisH: bnd.visH
                };
                this._mobWalkCache.set(fullKey, mPack);
                return mPack;
            },

            create: function () {
                sceneRef = this;
                this._boundsCache = new Map();
                this._baseAnchorCache = new Map();
                this._walkSeqCache = new Map();
                this._mobWalkCache = new Map();
                this._wpnAlignCache = new Map();
                this._probeCanvas = null;
                this.ingestBundleMetrics('rpg_boot_bundle');
                this.ingestBundleMetrics('rpg_extra_bundle');
                this.ingestBundleMetrics('rpg_zone_ti2f_bundle');
                this.ingestBundleMetrics('rpg_companions_bundle');
                this.ingestBundleMetrics('rpg_zone_boss_bundle');
                var initBossBg = !!(mapData && mapData.isBossHall);
                this.cameras.main.setBackgroundColor(initBossBg ? '#070a10' : '#090f1d');

                // 建立 64x32 徑向漸層柔和半透明落地影貼圖（絕無硬邊框）
                if (!this.textures.exists('soft_ground_shadow')) {
                    var shCanvas = document.createElement('canvas');
                    shCanvas.width = 64;
                    shCanvas.height = 32;
                    var shCtx = shCanvas.getContext('2d');
                    shCtx.save();
                    shCtx.translate(32, 16);
                    shCtx.scale(1, 0.5);
                    var shGrad = shCtx.createRadialGradient(0, 0, 2, 0, 0, 30);
                    shGrad.addColorStop(0, 'rgba(0,0,0,0.36)');
                    shGrad.addColorStop(0.55, 'rgba(0,0,0,0.20)');
                    shGrad.addColorStop(1, 'rgba(0,0,0,0)');
                    shCtx.fillStyle = shGrad;
                    shCtx.beginPath();
                    shCtx.arc(0, 0, 30, 0, Math.PI * 2);
                    shCtx.fill();
                    shCtx.restore();
                    this.textures.addCanvas('soft_ground_shadow', shCanvas);
                }
                // v2.4.0 預生成 96x96 柔和放射白光斑（配合 ADD 混合＋動態著色當動態點光源與環境呼吸光）
                if (!this.textures.exists('fx_soft_glow')) {
                    var glCanvas = document.createElement('canvas');
                    glCanvas.width = 96;
                    glCanvas.height = 96;
                    var glCtx = glCanvas.getContext('2d');
                    var glGrad = glCtx.createRadialGradient(48, 48, 2, 48, 48, 46);
                    glGrad.addColorStop(0, 'rgba(255,255,255,0.92)');
                    glGrad.addColorStop(0.32, 'rgba(255,255,255,0.44)');
                    glGrad.addColorStop(0.7, 'rgba(255,255,255,0.10)');
                    glGrad.addColorStop(1, 'rgba(255,255,255,0)');
                    glCtx.fillStyle = glGrad;
                    glCtx.fillRect(0, 0, 96, 96);
                    this.textures.addCanvas('fx_soft_glow', glCanvas);
                }
                // v2.4.0 預生成 512x512 螢幕柔光暗角疊圖
                if (!this.textures.exists('fx_vignette_overlay')) {
                    var vgCanvas = document.createElement('canvas');
                    vgCanvas.width = 512;
                    vgCanvas.height = 512;
                    var vgCtx = vgCanvas.getContext('2d');
                    var vgGrad = vgCtx.createRadialGradient(256, 256, 128, 256, 256, 360);
                    vgGrad.addColorStop(0, 'rgba(0,0,0,0)');
                    vgGrad.addColorStop(0.62, 'rgba(0,0,0,0.16)');
                    vgGrad.addColorStop(1, 'rgba(0,0,0,0.68)');
                    vgCtx.fillStyle = vgGrad;
                    vgCtx.fillRect(0, 0, 512, 512);
                    this.textures.addCanvas('fx_vignette_overlay', vgCanvas);
                }
                // v2.4.0 預生成 128x64 2:1 斜角 BOSS 威壓符文光環
                if (!this.textures.exists('fx_boss_aura_ring')) {
                    var auCanvas = document.createElement('canvas');
                    auCanvas.width = 128;
                    auCanvas.height = 64;
                    var auCtx = auCanvas.getContext('2d');
                    auCtx.save();
                    auCtx.translate(64, 32);
                    auCtx.scale(1, 0.5);
                    var auGlow = auCtx.createRadialGradient(0, 0, 14, 0, 0, 58);
                    auGlow.addColorStop(0, 'rgba(255,255,255,0.04)');
                    auGlow.addColorStop(0.68, 'rgba(255,255,255,0.34)');
                    auGlow.addColorStop(0.84, 'rgba(255,255,255,0.55)');
                    auGlow.addColorStop(1, 'rgba(255,255,255,0)');
                    auCtx.fillStyle = auGlow;
                    auCtx.beginPath();
                    auCtx.arc(0, 0, 58, 0, Math.PI * 2);
                    auCtx.fill();
                    auCtx.strokeStyle = 'rgba(255,255,255,0.82)';
                    auCtx.lineWidth = 2.2;
                    auCtx.beginPath();
                    auCtx.arc(0, 0, 48, 0, Math.PI * 2);
                    auCtx.stroke();
                    auCtx.strokeStyle = 'rgba(255,255,255,0.52)';
                    auCtx.lineWidth = 1.4;
                    auCtx.beginPath();
                    auCtx.arc(0, 0, 36, 0, Math.PI * 2);
                    auCtx.stroke();
                    for (var rk = 0; rk < 8; rk++) {
                        var rang = rk * (Math.PI / 4);
                        auCtx.beginPath();
                        auCtx.moveTo(Math.cos(rang) * 36, Math.sin(rang) * 36);
                        auCtx.lineTo(Math.cos(rang) * 48, Math.sin(rang) * 48);
                        auCtx.stroke();
                    }
                    auCtx.restore();
                    this.textures.addCanvas('fx_boss_aura_ring', auCanvas);
                }

                this.groundImgClassic = null;
                this.groundImgHd = null;
                this.occluders = [];
                this.propInstances = [];
                this.propObjs = [];
                this.spriteFxList = [];
                this.arenaLightSprites = [];
                this.arenaEnvParticles = [];
                this.physicsSparks = [];
                this.dynamicLights = [];
                this.groundDecals = [];
                this._skyFlashTtl = 0;
                this._nextSkyFlashAt = 4.2;
                this._nextArcAt = 2.4;
                for (var epi = 0; epi < 48; epi++) {
                    this.arenaEnvParticles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: 0xffffff, phase: epi * 0.7 });
                }

                this.bakeGroundLayers();
                this.buildProps();

                this.groundDecalGfx = this.add.graphics().setDepth(-50000);
                this.atmosphereGfx = this.add.graphics().setDepth(490000);
                this.overlayGfx = this.add.graphics().setDepth(500000);
                this.vfxGfx = this.add.graphics().setDepth(505000);
                this.debugGfx = this.add.graphics().setDepth(510000);
                this.vignetteImg = this.add.image(this.scale.width * 0.5, this.scale.height * 0.5, 'fx_vignette_overlay')
                    .setScrollFactor(0)
                    .setDepth(495000)
                    .setDisplaySize(this.scale.width * 1.05, this.scale.height * 1.05)
                    .setAlpha(0.72)
                    .setVisible(false);
                this.skyFlashRect = this.add.rectangle(this.scale.width * 0.5, this.scale.height * 0.5, this.scale.width + 60, this.scale.height + 60, 0xbae6fd, 0)
                    .setScrollFactor(0)
                    .setBlendMode(PhaserLib.BlendModes.ADD)
                    .setDepth(496000);
                this.rebuildArenaAtmosphereLights();
                this.clickMarker = null;
                this.activeVfx = [];

                this.playerShadow = this.add.image(0, 0, 'soft_ground_shadow').setScale(0.62, 0.54);
                var initClsKey = 'cls_' + ui.appearance.avatar + '_' + ui.appearance.wpnKey + '_idle_4';
                var initMorphKey = null;
                if (ui.appearance.morph) {
                    var initFDef = AUTHENTIC_DK_8DIR_MORPHS[ui.appearance.morph];
                    if (initFDef) {
                        initMorphKey = initFDef.prefix + '_d' + (engine.player.dir8 != null ? engine.player.dir8 : 4) + '_idle_0';
                    } else {
                        initMorphKey = 'mrp_' + ui.appearance.morph + '_SW_idle_0';
                    }
                }
                var initTex = (initMorphKey && this.hasTex(initMorphKey)) ? initMorphKey
                    : (this.hasTex(initClsKey) ? initClsKey : '__DEFAULT');
                this.playerSprite = this.createSprite(0, 0, initTex);
                this.playerWeaponSprite = this.createSprite(0, 0, initTex || '__DEFAULT')
                    .setBlendMode(PhaserLib.BlendModes.ADD)
                    .setVisible(false);
                this.playerLabel = this.add.text(0, 0, ui.appearance.morph ? String(ui.appearance.morph) : String(ui.appearance.avatar), {
                    font: '12px ' + L1_PIXEL_FONT_STACK,
                    color: '#c2e3ff',
                    stroke: '#050505',
                    strokeThickness: 2.5
                }).setOrigin(0.5, 1);

                this.mobVisuals = new Map();
                this.companionVisuals = new Map();
                this.targetArrow = this.add.triangle(0, 0, -7, -11, 7, -11, 0, 0, 0xef4444)
                    .setStrokeStyle(1.5, 0xfef08a, 1)
                    .setDepth(485000)
                    .setVisible(false);
                this.rebuildMobVisuals();
                this.rebuildCompanionVisuals();
                this.applyQualityVisuals(ui.quality);

                this.syncPlayerVisual(0, 1);
                this.syncCompanionVisuals(0, 0, 1);
                var camFocus = computeOpeningCamFocus(engine.player.u, engine.player.v);
                if (!ui.manualZoomLocked) ui.zoom = resolveOpeningZoom(mapData);
                this.cameras.main.setZoom(ui.zoom);
                this.centerCameraSafely(camFocus.x, camFocus.y);
                syncHud();
                renderMinimap();

                this.keys = this.input.keyboard.addKeys({
                    W: PhaserLib.Input.Keyboard.KeyCodes.W, A: PhaserLib.Input.Keyboard.KeyCodes.A,
                    S: PhaserLib.Input.Keyboard.KeyCodes.S, D: PhaserLib.Input.Keyboard.KeyCodes.D,
                    UP: PhaserLib.Input.Keyboard.KeyCodes.UP, DOWN: PhaserLib.Input.Keyboard.KeyCodes.DOWN,
                    LEFT: PhaserLib.Input.Keyboard.KeyCodes.LEFT, RIGHT: PhaserLib.Input.Keyboard.KeyCodes.RIGHT,
                    ESC: PhaserLib.Input.Keyboard.KeyCodes.ESC,
                    TAB: PhaserLib.Input.Keyboard.KeyCodes.TAB,
                    SPACE: PhaserLib.Input.Keyboard.KeyCodes.SPACE,
                    ONE: PhaserLib.Input.Keyboard.KeyCodes.ONE, TWO: PhaserLib.Input.Keyboard.KeyCodes.TWO,
                    THREE: PhaserLib.Input.Keyboard.KeyCodes.THREE, FOUR: PhaserLib.Input.Keyboard.KeyCodes.FOUR,
                    FIVE: PhaserLib.Input.Keyboard.KeyCodes.FIVE, SIX: PhaserLib.Input.Keyboard.KeyCodes.SIX,
                    SEVEN: PhaserLib.Input.Keyboard.KeyCodes.SEVEN, EIGHT: PhaserLib.Input.Keyboard.KeyCodes.EIGHT,
                    NINE: PhaserLib.Input.Keyboard.KeyCodes.NINE, ZERO: PhaserLib.Input.Keyboard.KeyCodes.ZERO,
                    NUM1: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_ONE, NUM2: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_TWO,
                    NUM3: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_THREE, NUM4: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_FOUR,
                    NUM5: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_FIVE, NUM6: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_SIX,
                    NUM7: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_SEVEN, NUM8: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_EIGHT,
                    NUM9: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_NINE, NUM0: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_ZERO,
                    H: PhaserLib.Input.Keyboard.KeyCodes.H
                });
                this.input.keyboard.addCapture([PhaserLib.Input.Keyboard.KeyCodes.TAB, PhaserLib.Input.Keyboard.KeyCodes.SPACE]);

                var self = this;
                this.input.on('pointermove', function (pointer) {
                    var wp = self.cameras.main.getWorldPoint(pointer.x, pointer.y);
                    var hoverMob = self.pickMobAtWorld(wp.x, wp.y);
                    ui.hoverMobUid = hoverMob ? hoverMob.uid : null;
                    var tile = iso.worldToTile(wp.x, wp.y, originX, originY);
                    var inMap = (tile.u >= 0 && tile.v >= 0 && tile.u < mapData.width && tile.v < mapData.height);
                    ui.hoverTile = inMap ? tile : null;
                    if (self.game && self.game.canvas) {
                        var prop = inMap ? mapData.getProp(tile.u, tile.v) : 0;
                        if (hoverMob) self.game.canvas.style.cursor = CURSOR_SWORD_ATTACK;
                        else if (inMap && (prop === maps.PROP.PORTAL || prop === maps.PROP.DUNGEON_PORTAL)) self.game.canvas.style.cursor = CURSOR_PORTAL;
                        else if (inMap && mapData.isWalkable(tile.u, tile.v)) self.game.canvas.style.cursor = CURSOR_GROUND_MOVE;
                        else self.game.canvas.style.cursor = 'not-allowed';
                    }
                });

                this.input.on('pointerdown', function (pointer) {
                    if (pointer.button !== 0 || engine.player.dead) return;
                    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
                    var wp = self.cameras.main.getWorldPoint(pointer.x, pointer.y);
                    var hitMob = self.pickMobAtWorld(wp.x, wp.y);
                    if (hitMob) {
                        ui.mouseHoldMove = false;
                        ui.mouseHoldActive = false;
                        engine.dispatchCommand({ type: 'select_mob', mobUid: hitMob.uid });
                        var mPos = iso.gridToWorld(hitMob.u, hitMob.v, originX, originY);
                        self.clickMarker = { x: mPos.x, y: mPos.y, color: 0xef4444, ttl: 0.35, maxTtl: 0.35 };
                        syncHud();
                        return;
                    }
                    var gPos = iso.worldToGrid(wp.x, wp.y, originX, originY);
                    var tile = { u: Math.floor(gPos.u), v: Math.floor(gPos.v) };
                    if (tile.u >= 0 && tile.v >= 0 && tile.u < mapData.width && tile.v < mapData.height) {
                        ui.mouseHoldMove = true;
                        ui.mouseHoldActive = false;
                        ui.mouseDownTime = performance.now();
                        ui.mouseHoldTimer = 0;
                        var mr = engine.dispatchCommand({
                            type: 'move_tile', u: tile.u, v: tile.v,
                            exactU: gPos.u, exactV: gPos.v, cancelAuto: true
                        });
                        if (mr && mr.autoCombatDisabled) showToast('已切換為手動移動', '#fbbf24');
                        if (mr.ok && mr.pathResult) {
                            var clickWorld = mr.pathResult.found
                                ? wp
                                : (engine.state.path.length ? iso.gridToWorld(engine.state.path[engine.state.path.length - 1].u, engine.state.path[engine.state.path.length - 1].v, originX, originY) : wp);
                            self.clickMarker = { x: clickWorld.x, y: clickWorld.y, color: mr.pathResult.found ? 0x38bdf8 : 0xf59e0b, ttl: 0.45, maxTtl: 0.45 };
                        }
                        syncHud();
                    }
                });

                this.input.on('pointerup', function () {
                    if (ui.mouseHoldActive) {
                        engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });
                    }
                    ui.mouseHoldMove = false;
                    ui.mouseHoldActive = false;
                });
                this._onWindowBlur = function () {
                    if (ui.mouseHoldActive || ui.lastKbVecKey !== '0,0') {
                        engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });
                    }
                    ui.mouseHoldMove = false;
                    ui.mouseHoldActive = false;
                    ui.lastKbVecKey = '0,0';
                };
                window.addEventListener('blur', this._onWindowBlur);
                this._onWindowKeyDown = function (ev) {
                    if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
                    if (isTypingElement(document.activeElement)) return;
                    var k = ev.key;
                    if (k === 'F1' || k === 'F2' || k === 'F3') {
                        ev.preventDefault();
                        switchHotbarPage(Number(k.slice(1)));
                        showToast('快捷列切換至 ' + k, '#f3e5c2');
                        return;
                    }
                    if (/^F(?:[5-9]|1[0-2])$/.test(k)) {
                        ev.preventDefault();
                        triggerHotbarFKey(k);
                        return;
                    }
                    if (k >= '1' && k <= '9') {
                        triggerHotbarSlot(Number(k));
                    } else if (k === '0') {
                        triggerHotbarSlot(10);
                    } else if (k === 'h' || k === 'H') {
                        triggerRecallHome();
                    } else if (k === 'q' || k === 'Q') {
                        triggerTeleportScrollAction();
                    } else if (k === 'e' || k === 'E') {
                        triggerTacticalShieldAction();
                    } else if (k === 'v' || k === 'V') {
                        triggerSquadScatterAction();
                    }
                };
                window.addEventListener('keydown', this._onWindowKeyDown);

                this.input.on('wheel', function (pointer, gameObjects, deltaX, deltaY) {
                    var next = ui.zoom + (deltaY > 0 ? -0.12 : 0.12);
                    ui.zoom = Math.max(0.55, Math.min(2.2, +next.toFixed(2)));
                    ui.manualZoomLocked = true;
                    self.cameras.main.setZoom(ui.zoom);
                    var btn = hudLayer.querySelector('#rpg-btn-reset-cam');
                    if (btn) {
                        btn.title = '切換鏡頭倍率（目前 ' + ui.zoom.toFixed(2) + 'x）';
                    }
                });
                this.scale.on('resize', function (gameSize) {
                    var sw = (gameSize && gameSize.width) || self.scale.width;
                    var sh = (gameSize && gameSize.height) || self.scale.height;
                    if (!sw || sw < 16 || !sh || sh < 16) return;
                    if (self.vignetteImg) {
                        self.vignetteImg.setPosition(sw * 0.5, sh * 0.5).setDisplaySize(sw * 1.05, sh * 1.05);
                    }
                    if (self.skyFlashRect) {
                        self.skyFlashRect.setPosition(sw * 0.5, sh * 0.5).setSize(sw + 60, sh + 60);
                    }
                });

                if (embeddedClient && stageMountEl && self.scale) {
                    var swNow = stageMountEl.clientWidth || 0;
                    var shNow = stageMountEl.clientHeight || 0;
                    if (swNow > 0 && shNow > 0 && (Math.abs(self.scale.width - swNow) > 2 || Math.abs(self.scale.height - shNow) > 2)) {
                        self.scale.resize(swNow, shNow);
                    }
                }
                ui.ready = true;
                if (bootLoaderEl && bootLoaderEl.parentNode) {
                    if (bootBarEl) bootBarEl.style.width = '100%';
                    if (bootPctEl) bootPctEl.textContent = '100%';
                    bootLoaderEl.style.opacity = '0';
                    bootLoaderEl.style.pointerEvents = 'none';
                    setTimeout(function () {
                        if (bootLoaderEl && bootLoaderEl.parentNode) bootLoaderEl.parentNode.removeChild(bootLoaderEl);
                    }, 180);
                }
                if (shouldAutoOpenBossHall) {
                    openBossHallModal();
                }
                this._postCreateTimer = setTimeout(function () {
                    self._postCreateTimer = null;
                    if (self && self.scheduleDeferredAssets) self.scheduleDeferredAssets();
                }, 16);
            },

            centerCameraSafely: function (tx, ty) {
                var cam = this.cameras && this.cameras.main;
                if (!cam) return;
                var zoomNow = Math.max(0.25, cam.zoom || 1);
                // 嵌入式主舞台已扣除底座高度，僅保留 24px 微補探出的雙龍角尖；全螢幕模式依底座高度動態補償
                var dockPx = embeddedClient
                    ? 24
                    : ((cam.width > 768) ? ((cam.height >= 940 || (cam.width >= 1440 && cam.height >= 860)) ? 246 : (cam.width < 1100 ? 186 : 216)) : 0);
                var dockShiftY = dockPx ? ((dockPx * 0.5) / zoomNow) : 0;
                var targetCy = ty + dockShiftY;
                var cx = tx;
                var cy = targetCy;
                if (mapData && mapData.isBossHall && mapData.backdrop && ui.quality === 'hd2d') {
                    // 直接以確定幾何（anchorU/V 與 1920x1080 * scale）計算邊界，不等待大底圖非同步載入完成，
                    // 徹底消除「黑長者／死亡騎士大底圖載入完成當下畫面突襲跳動／位移」
                    var bd = mapData.backdrop;
                    var anchorPos = iso.gridToWorld(bd.anchorU, bd.anchorV, originX, originY);
                    var bdScale = bd.scale || 0.86;
                    var imgX = (this.groundImgHd && this.groundImgHd.visible) ? this.groundImgHd.x : anchorPos.x;
                    var imgY = (this.groundImgHd && this.groundImgHd.visible) ? this.groundImgHd.y : anchorPos.y;
                    var dw = (this.groundImgHd && this.groundImgHd.visible && this.groundImgHd.displayWidth)
                        ? this.groundImgHd.displayWidth
                        : (1920 * bdScale);
                    var dh = (this.groundImgHd && this.groundImgHd.visible && this.groundImgHd.displayHeight)
                        ? this.groundImgHd.displayHeight
                        : (1080 * bdScale);
                    if (dw > 0 && dh > 0) {
                        var halfW = (cam.width / zoomNow) * 0.5;
                        var halfH = (cam.height / zoomNow) * 0.5;
                        var inset = 36;
                        var bdLeft = imgX - dw * 0.5 + inset;
                        var bdRight = imgX + dw * 0.5 - inset;
                        var bdTop = imgY - dh * 0.5 + inset;
                        // 下方有不透明底座遮擋，允許鏡頭多往下捲半個底座高度，避免底部強行把祭壇往上頂歪
                        var bdBottom = imgY + dh * 0.5 - inset + dockShiftY * 2;

                        if (bdRight - bdLeft <= halfW * 2) {
                            cx = imgX;
                        } else {
                            cx = Math.max(bdLeft + halfW, Math.min(bdRight - halfW, tx));
                        }
                        var maxDx = halfW * 0.78;
                        if (Math.abs(cx - tx) > maxDx) {
                            cx = tx + (cx > tx ? maxDx : -maxDx);
                        }

                        if (bdBottom - bdTop <= halfH * 2) {
                            cy = imgY + dockShiftY;
                        } else {
                            cy = Math.max(bdTop + halfH, Math.min(bdBottom - halfH, targetCy));
                        }
                        var maxDy = halfH * 0.78;
                        if (Math.abs(cy - targetCy) > maxDy) {
                            cy = targetCy + (cy > targetCy ? maxDy : -maxDy);
                        }
                    }
                }
                cam.centerOn(cx, cy);
            },

            scheduleDeferredAssets: function () {
                if (!this.load || !ui.ready) return;
                var added = 0;
                added += this.queueCompanionAssets(engine.state.companions, { criticalOnly: false });
                if (!this._extraBundleQueued && !this.textures.exists('rpg_extra_bundle')) {
                    this.load.atlas('rpg_extra_bundle', BUNDLES.extraPng, BUNDLES.extraJson);
                    this._extraBundleQueued = true;
                    added += 2;
                }
                if (!this._dungeonTilesQueued) {
                    this._dungeonTilesQueued = true;
                    if (!this.textures.exists('hd_tile_dungeon_floor')) { this.load.image('hd_tile_dungeon_floor', 'rpg/hd/tiles/dungeon_floor_hd.webp'); added++; }
                    if (!this.textures.exists('hd_prop_dungeon_pillar')) { this.load.image('hd_prop_dungeon_pillar', 'rpg/hd/tiles/dungeon_pillar_hd.webp'); added++; }
                }
                if (!this._outskirtsTilesQueued) {
                    this._outskirtsTilesQueued = true;
                    if (!this.textures.exists('hd_tile_grass')) { this.load.image('hd_tile_grass', 'rpg/hd/tiles/grass_hd.webp'); added++; }
                    if (!this.textures.exists('hd_tile_cobble')) { this.load.image('hd_tile_cobble', 'rpg/hd/tiles/cobble_hd.webp'); added++; }
                    if (!this.textures.exists('hd_prop_tree')) { this.load.image('hd_prop_tree', 'rpg/hd/tiles/oak_tree_hd.webp'); added++; }
                    if (!this.textures.exists('hd_prop_pillar')) { this.load.image('hd_prop_pillar', 'rpg/hd/tiles/ruin_pillar_hd.webp'); added++; }
                }
                added += this.queueAppearanceAssets(ui.appearance, { criticalOnly: false });
                added += this.queueMapMonsters(mapData, { criticalOnly: false });
                if (BUNDLES.arenaBackdrops) {
                    var abKeys = ['blackelder', 'baphomet', 'dk', 'kurt'];
                    for (var abi = 0; abi < abKeys.length; abi++) {
                        var abk = abKeys[abi];
                        var texKey = 'arena_bg_' + abk;
                        if (BUNDLES.arenaBackdrops[abk] && (!this._arenaBackdropQueued || !this._arenaBackdropQueued.has(texKey)) && !this.textures.exists(texKey)) {
                            if (!this._arenaBackdropQueued) this._arenaBackdropQueued = new Set();
                            this.load.image(texKey, BUNDLES.arenaBackdrops[abk]);
                            this._arenaBackdropQueued.add(texKey);
                            added++;
                        }
                    }
                }
                added += this.queueSpellFxAssets();
                if (added > 0) this._kickLoader();
            },

            rebuildMapScene: function () {
                if (mapData.theme === 'dungeon') {
                    if (!this._dungeonTilesQueued) {
                        this._dungeonTilesQueued = true;
                        if (!this.textures.exists('hd_tile_dungeon_floor')) this.load.image('hd_tile_dungeon_floor', 'rpg/hd/tiles/dungeon_floor_hd.webp');
                        if (!this.textures.exists('hd_prop_dungeon_pillar')) this.load.image('hd_prop_dungeon_pillar', 'rpg/hd/tiles/dungeon_pillar_hd.webp');
                    }
                } else if (!this._outskirtsTilesQueued) {
                    this._outskirtsTilesQueued = true;
                    if (!this.textures.exists('hd_tile_grass')) this.load.image('hd_tile_grass', 'rpg/hd/tiles/grass_hd.webp');
                    if (!this.textures.exists('hd_tile_cobble')) this.load.image('hd_tile_cobble', 'rpg/hd/tiles/cobble_hd.webp');
                    if (!this.textures.exists('hd_prop_tree')) this.load.image('hd_prop_tree', 'rpg/hd/tiles/oak_tree_hd.webp');
                    if (!this.textures.exists('hd_prop_pillar')) this.load.image('hd_prop_pillar', 'rpg/hd/tiles/ruin_pillar_hd.webp');
                }
                this._arenaHdBakedSceneId = null;
                var added = this.queueMapMonsters(mapData, { criticalOnly: false });
                if (mapData.isBossHall) added += this.queueBossHallBackdrop(mapData);
                if (added > 0 || (this.load && this.load.list && this.load.list.size > 0)) this._kickLoader();
                this.bakeGroundLayers();
                this.buildProps();
                this.rebuildMobVisuals();
                this.rebuildCompanionVisuals();
                if (this.rebuildArenaAtmosphereLights) this.rebuildArenaAtmosphereLights();
                this.applyQualityVisuals(ui.quality);
                this.activeVfx = [];
                this.physicsSparks = [];
                if (Array.isArray(this.spriteFxList) && this.spriteFxList.length) {
                    for (var sfi = 0; sfi < this.spriteFxList.length; sfi++) {
                        try { if (this.spriteFxList[sfi] && this.spriteFxList[sfi].img) this.spriteFxList[sfi].img.destroy(); } catch (eSfx) {}
                    }
                    this.spriteFxList = [];
                }
                if (Array.isArray(this.activeFloatingTexts) && this.activeFloatingTexts.length) {
                    for (var fti = 0; fti < this.activeFloatingTexts.length; fti++) {
                        try {
                            if (this.tweens && this.activeFloatingTexts[fti]) this.tweens.killTweensOf(this.activeFloatingTexts[fti]);
                            if (this.activeFloatingTexts[fti] && this.activeFloatingTexts[fti].destroy) this.activeFloatingTexts[fti].destroy();
                        } catch (eFt) {}
                    }
                    this.activeFloatingTexts = [];
                }
                if (this.clearDynamicLights) this.clearDynamicLights();
                this.groundDecals = [];
                if (this.groundDecalGfx) this.groundDecalGfx.clear();
                if (this.atmosphereGfx) this.atmosphereGfx.clear();
                if (this.arenaEnvParticles) {
                    for (var epi2 = 0; epi2 < this.arenaEnvParticles.length; epi2++) this.arenaEnvParticles[epi2].active = false;
                }
                this.clickMarker = null;
                ui.prevGridU = null;
                ui.prevGridV = null;
                this.syncPlayerVisual(0, 1);
                this.syncCompanionVisuals(0, 0, 1);
                var camFocus2 = computeOpeningCamFocus(engine.player.u, engine.player.v);
                if (this.cameras && this.cameras.main) this.cameras.main.setZoom(ui.zoom);
                this.centerCameraSafely(camFocus2.x, camFocus2.y);
            },

            bakeClassicGroundLayer: function () {
                if (this.groundImgClassic) { this.groundImgClassic.destroy(); this.groundImgClassic = null; }
                var mapPxW = Math.ceil((mapData.width + mapData.height) * (W / 2) + W);
                var mapPxH = Math.ceil((mapData.width + mapData.height) * (H / 2) + H);
                var padX = mapData.height * (W / 2) + W / 2;
                var padY = H / 2;
                var G = maps.GROUND;
                var isDungeon = mapData.theme === 'dungeon';
                var aTheme = mapData.isBossHall ? (mapData.arenaTheme || '') : '';

                var keyC = 'iso_ground_classic_' + mapData.sceneId;
                if (this._lastClassicGroundKey && this._lastClassicGroundKey !== keyC && this.textures.exists(this._lastClassicGroundKey)) {
                    this.textures.remove(this._lastClassicGroundKey);
                }
                if (this.textures.exists(keyC)) this.textures.remove(keyC);
                this._lastClassicGroundKey = keyC;
                var cTex = this.textures.createCanvas(keyC, mapPxW, mapPxH);
                var ctx = cTex.getContext();
                for (var u = 0; u < mapData.width; u++) {
                    for (var v = 0; v < mapData.height; v++) {
                        var center = iso.gridToWorld(u + 0.5, v + 0.5, padX, padY);
                        var gt = mapData.getGround(u, v);
                        var checker = (u + v) % 2 === 0;
                        var fill = isDungeon ? (checker ? '#2d2926' : '#26221f') : (checker ? '#1e3a28' : '#1a3323');
                        var stroke = isDungeon ? 'rgba(92,83,74,0.42)' : 'rgba(38,75,51,0.45)';
                        if (aTheme === 'thunder_spire') {
                            if (gt === G.WATER) { fill = checker ? '#060d1c' : '#081226'; stroke = 'rgba(56,189,248,0.08)'; }
                            else if (gt === G.ALTAR) { fill = checker ? '#192f4a' : '#15273f'; stroke = 'rgba(56,189,248,0.34)'; }
                            else if (gt === G.ROAD) { fill = checker ? '#364a63' : '#2e4057'; stroke = 'rgba(125,211,252,0.32)'; }
                            else if (gt === G.SAFE) { fill = checker ? '#3b3328' : '#332b22'; stroke = 'rgba(217,119,6,0.55)'; }
                            else { fill = checker ? '#243447' : '#1f2d3e'; stroke = 'rgba(100,116,139,0.40)'; }
                        } else if (aTheme === 'blood_forge') {
                            if (gt === G.WATER) { fill = checker ? '#7f1d1d' : '#9a3412'; stroke = 'rgba(251,146,60,0.42)'; }
                            else if (gt === G.ALTAR) { fill = checker ? '#451217' : '#380e12'; stroke = 'rgba(248,113,113,0.42)'; }
                            else if (gt === G.ROAD) { fill = checker ? '#443630' : '#3b2e28'; stroke = 'rgba(249,115,22,0.34)'; }
                            else if (gt === G.SAFE) { fill = checker ? '#3b3328' : '#332b22'; stroke = 'rgba(217,119,6,0.55)'; }
                            else { fill = checker ? '#26201f' : '#1f1a19'; stroke = 'rgba(120,113,108,0.38)'; }
                        } else if (aTheme === 'undead_throne') {
                            if (gt === G.WATER) { fill = '#071018'; stroke = 'rgba(45,212,191,0.12)'; }
                            else if (gt === G.ALTAR) { fill = checker ? '#18303b' : '#132630'; stroke = 'rgba(45,212,191,0.36)'; }
                            else if (gt === G.ROAD) { fill = checker ? '#4c1922' : '#40141c'; stroke = 'rgba(251,191,36,0.32)'; }
                            else if (gt === G.SAFE) { fill = checker ? '#3b3328' : '#332b22'; stroke = 'rgba(217,119,6,0.55)'; }
                            else { fill = checker ? '#25303d' : '#1f2834'; stroke = 'rgba(100,116,139,0.38)'; }
                        } else if (aTheme === 'wind_citadel') {
                            if (gt === G.WATER) { fill = checker ? '#060c16' : '#08101c'; stroke = 'rgba(148,163,184,0.10)'; }
                            else if (gt === G.ALTAR) { fill = checker ? '#192b3b' : '#142331'; stroke = 'rgba(226,232,240,0.34)'; }
                            else if (gt === G.ROAD) { fill = checker ? '#2d3b4d' : '#263242'; stroke = 'rgba(186,230,253,0.32)'; }
                            else if (gt === G.SAFE) { fill = checker ? '#3b3328' : '#332b22'; stroke = 'rgba(217,119,6,0.55)'; }
                            else { fill = checker ? '#212b38' : '#1b2430'; stroke = 'rgba(148,163,184,0.34)'; }
                        } else {
                            if (gt === G.ROAD) { fill = isDungeon ? (checker ? '#443e37' : '#3d3730') : (checker ? '#57534e' : '#4e4a46'); stroke = 'rgba(107,101,95,0.45)'; }
                            else if (gt === G.SAFE) { fill = isDungeon ? (checker ? '#3b3328' : '#332b22') : (checker ? '#2d4a3e' : '#264136'); stroke = 'rgba(217,119,6,0.55)'; }
                            else if (gt === G.ALTAR) { fill = checker ? '#3a1219' : '#2b0d13'; stroke = 'rgba(239,68,68,0.42)'; }
                            else if (gt === G.WATER) { fill = checker ? '#0c4a6e' : '#0a3f5e'; stroke = 'rgba(2,132,199,0.5)'; }
                            else if (gt === G.STONE) { fill = isDungeon ? (checker ? '#2f2b27' : '#292522') : (checker ? '#334155' : '#293548'); stroke = isDungeon ? 'rgba(92,83,74,0.45)' : 'rgba(71,85,105,0.5)'; }
                        }
                        ctx.beginPath();
                        ctx.moveTo(center.x, center.y - H / 2); ctx.lineTo(center.x + W / 2, center.y);
                        ctx.lineTo(center.x, center.y + H / 2); ctx.lineTo(center.x - W / 2, center.y);
                        ctx.closePath();
                        ctx.fillStyle = fill; ctx.fill();
                        ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke();
                    }
                }
                cTex.refresh();
                this.groundImgClassic = this.add.image(originX - padX, originY - padY, keyC).setOrigin(0, 0).setDepth(-100000);
            },

            extractAtlasTilePattern: function (targetCtx, frameKey) {
                var info = this.getTexFrameInfo(frameKey);
                if (!info || !this.textures || !this.textures.exists(info.texKey)) return null;
                var tex = this.textures.get(info.texKey);
                var srcImg = tex && tex.getSourceImage ? tex.getSourceImage() : null;
                if (!srcImg) return null;
                if (!info.frameKey) return targetCtx.createPattern(srcImg, 'repeat');
                var fr = tex.get(info.frameKey);
                if (!fr || !fr.cutWidth || !fr.cutHeight) return null;
                var tileC = document.createElement('canvas');
                tileC.width = fr.cutWidth;
                tileC.height = fr.cutHeight;
                var tctx = tileC.getContext('2d');
                tctx.drawImage(srcImg, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight, 0, 0, fr.cutWidth, fr.cutHeight);
                return targetCtx.createPattern(tileC, 'repeat');
            },

            bakeHdGroundLayer: function () {
                if (this.groundImgHd) { this.groundImgHd.destroy(); this.groundImgHd = null; }
                // v2.4.1 BOSS 討伐殿堂：整幅載入 1920x1080 真 2:1 斜角寫實暗黑大底圖，與 32x32 碰撞格 1:1 對位
                if (mapData.isBossHall && mapData.backdrop && this.textures.exists(mapData.backdrop.key)) {
                    var bd = mapData.backdrop;
                    var anchorPos = iso.gridToWorld(bd.anchorU, bd.anchorV, originX, originY);
                    this.groundImgHd = this.add.image(anchorPos.x, anchorPos.y, bd.key)
                        .setOrigin(0.5, 0.5)
                        .setScale(bd.scale || 0.86)
                        .setDepth(-100000);
                    this._arenaHdBakedSceneId = mapData.sceneId;
                    return;
                }
                var hasHdGrass = this.textures.exists('hd_tile_grass');
                var hasHdCobble = this.textures.exists('hd_tile_cobble');
                var hasHdWater = this.textures.exists('hd_tile_water');
                var hasHdDungeon = this.textures.exists('hd_tile_dungeon_floor');
                if (!hasHdGrass && !hasHdCobble && !hasHdDungeon) return;

                var mapPxW = Math.ceil((mapData.width + mapData.height) * (W / 2) + W);
                var mapPxH = Math.ceil((mapData.width + mapData.height) * (H / 2) + H);
                var padX = mapData.height * (W / 2) + W / 2;
                var padY = H / 2;
                var G = maps.GROUND;
                var isDungeon = mapData.theme === 'dungeon';
                var atmos = (mapData.isBossHall && mapData.atmosphere) ? mapData.atmosphere : null;

                var keyH = 'iso_ground_hd_' + mapData.sceneId;
                if (this._lastHdGroundKey && this._lastHdGroundKey !== keyH && this.textures.exists(this._lastHdGroundKey)) {
                    this.textures.remove(this._lastHdGroundKey);
                }
                if (this.textures.exists(keyH)) this.textures.remove(keyH);
                this._lastHdGroundKey = keyH;
                var hTex = this.textures.createCanvas(keyH, mapPxW, mapPxH);
                var hctx = hTex.getContext();
                var patGrass = hasHdGrass ? hctx.createPattern(this.textures.get('hd_tile_grass').getSourceImage(), 'repeat') : null;
                var patCobble = hasHdCobble ? hctx.createPattern(this.textures.get('hd_tile_cobble').getSourceImage(), 'repeat') : null;
                var patWater = hasHdWater ? hctx.createPattern(this.textures.get('hd_tile_water').getSourceImage(), 'repeat') : null;
                var patDungeon = hasHdDungeon ? hctx.createPattern(this.textures.get('hd_tile_dungeon_floor').getSourceImage(), 'repeat') : null;
                var patArenaFloor = (atmos && atmos.floorTexKey) ? this.extractAtlasTilePattern(hctx, atmos.floorTexKey) : null;
                var patArenaAltar = (atmos && atmos.altarTexKey) ? this.extractAtlasTilePattern(hctx, atmos.altarTexKey) : null;
                var arenaReady = !!(atmos && (patArenaFloor || patArenaAltar));

                // 若為熔岩主題，先整片鋪設連續無縫流動熔岩海於底層，避免單格菱形重複棋盤感
                if (atmos && atmos.hazardKind === 'lava') {
                    var bgLava = hctx.createLinearGradient(0, 0, mapPxW, mapPxH);
                    bgLava.addColorStop(0, '#1e0504');
                    bgLava.addColorStop(0.5, '#3b0b07');
                    bgLava.addColorStop(1, '#180403');
                    hctx.fillStyle = bgLava;
                    hctx.fillRect(0, 0, mapPxW, mapPxH);
                    for (var lv = 0; lv < 22; lv++) {
                        var ly = (lv + 0.5) * (mapPxH / 22);
                        var lx0 = ((lv * 173) % mapPxW) * 0.25;
                        hctx.save();
                        hctx.strokeStyle = (lv % 3 === 0) ? 'rgba(249, 115, 22, 0.34)' : 'rgba(185, 28, 28, 0.38)';
                        hctx.lineWidth = (lv % 3 === 0) ? 16 : 28;
                        hctx.lineCap = 'round';
                        hctx.beginPath();
                        hctx.moveTo(lx0 - 120, ly + 85);
                        hctx.bezierCurveTo(mapPxW * 0.32, ly - 55, mapPxW * 0.68, ly + 65, mapPxW + 120, ly - 75);
                        hctx.stroke();
                        if (lv % 2 === 0) {
                            hctx.strokeStyle = 'rgba(253, 186, 116, 0.26)';
                            hctx.lineWidth = 4;
                            hctx.stroke();
                        }
                        hctx.restore();
                    }
                    // 隨機散佈冷卻黑曜浮岩斑塊增加寫實層次
                    for (var rk = 0; rk < 45; rk++) {
                        var rx = ((rk * 397 + 91) % (mapPxW - 80)) + 40;
                        var ry = ((rk * 263 + 53) % (mapPxH - 60)) + 30;
                        hctx.fillStyle = 'rgba(16, 8, 8, 0.58)';
                        hctx.beginPath();
                        hctx.ellipse(rx, ry, 24 + (rk % 4) * 9, 12 + (rk % 3) * 4, (rk % 5) * 0.3, 0, Math.PI * 2);
                        hctx.fill();
                    }
                }

                for (var hu = 0; hu < mapData.width; hu++) {
                    for (var hv = 0; hv < mapData.height; hv++) {
                        var hc = iso.gridToWorld(hu + 0.5, hv + 0.5, padX, padY);
                        var hgt = mapData.getGround(hu, hv);
                        hctx.beginPath();
                        hctx.moveTo(hc.x, hc.y - H / 2); hctx.lineTo(hc.x + W / 2, hc.y);
                        hctx.lineTo(hc.x, hc.y + H / 2); hctx.lineTo(hc.x - W / 2, hc.y);
                        hctx.closePath();

                        if (atmos) {
                            if (hgt === G.WATER) {
                                if (atmos.hazardKind !== 'lava') {
                                    // 深淵雷雲海／冥界幽暗虛空（低亮度深邃底色＋柔和冷霧）
                                    var abVar = ((hu * 5 + hv * 11) % 7) / 7;
                                    var isVoid = atmos.hazardKind === 'void';
                                    hctx.fillStyle = isVoid ? (abVar > 0.6 ? '#060c13' : '#04080e') : (abVar > 0.6 ? '#071122' : '#050c19');
                                    hctx.fill();
                                    if ((hu + hv) % 3 === 0) {
                                        hctx.fillStyle = isVoid ? 'rgba(20, 83, 95, 0.08)' : 'rgba(30,58,138,0.14)';
                                        hctx.fill();
                                    }
                                }
                                // 若北側或西側相鄰可走石台，繪製 2:1 斷崖石壁厚度邊緣（強化懸空/熔岩岸立體感）
                                var walkN = hv > 0 && mapData.isWalkable(hu, hv - 1);
                                var walkW = hu > 0 && mapData.isWalkable(hu - 1, hv);
                                if (walkN || walkW) {
                                    hctx.save();
                                    hctx.fillStyle = atmos.hazardKind === 'lava' ? 'rgba(22,10,8,0.94)' : 'rgba(16,24,40,0.92)';
                                    if (walkN) {
                                        hctx.beginPath();
                                        hctx.moveTo(hc.x - W / 2, hc.y);
                                        hctx.lineTo(hc.x, hc.y - H / 2);
                                        hctx.lineTo(hc.x, hc.y - H / 2 + 11);
                                        hctx.lineTo(hc.x - W / 2, hc.y + 11);
                                        hctx.closePath();
                                        hctx.fill();
                                    }
                                    if (walkW) {
                                        hctx.beginPath();
                                        hctx.moveTo(hc.x, hc.y - H / 2);
                                        hctx.lineTo(hc.x + W / 2, hc.y);
                                        hctx.lineTo(hc.x + W / 2, hc.y + 11);
                                        hctx.lineTo(hc.x, hc.y - H / 2 + 11);
                                        hctx.closePath();
                                        hctx.fill();
                                    }
                                    if (atmos.hazardKind === 'lava') {
                                        hctx.strokeStyle = 'rgba(249,115,22,0.52)';
                                        hctx.lineWidth = 1.5;
                                        hctx.beginPath();
                                        if (walkN) { hctx.moveTo(hc.x - W / 2, hc.y + 11); hctx.lineTo(hc.x, hc.y - H / 2 + 11); }
                                        if (walkW) { hctx.moveTo(hc.x, hc.y - H / 2 + 11); hctx.lineTo(hc.x + W / 2, hc.y + 11); }
                                        hctx.stroke();
                                    }
                                    hctx.restore();
                                }
                            } else {
                                var isWalk = mapData.isWalkable(hu, hv) || mapData.getProp(hu, hv) === maps.PROP.PILLAR;
                                var useAltarPat = (hgt === G.ALTAR) && patArenaAltar;
                                hctx.fillStyle = useAltarPat ? patArenaAltar : (patArenaFloor || patDungeon || '#2d2825');
                                hctx.fill();
                                if (!isWalk) {
                                    hctx.fillStyle = 'rgba(4,7,14,0.68)';
                                    hctx.fill();
                                } else if (hgt === G.SAFE) {
                                    hctx.fillStyle = 'rgba(217,119,6,0.18)';
                                    hctx.fill();
                                    hctx.strokeStyle = 'rgba(251,191,36,0.48)';
                                    hctx.lineWidth = 1;
                                    hctx.stroke();
                                } else if (hgt === G.ROAD) {
                                    if (atmos.theme === 'undead_throne') {
                                        // 死騎王聖堂中殿暗紅皇家地毯＋金銅邊飾
                                        hctx.fillStyle = 'rgba(115, 18, 28, 0.56)';
                                        hctx.fill();
                                        hctx.strokeStyle = 'rgba(217, 179, 108, 0.35)';
                                        hctx.lineWidth = 1;
                                        hctx.stroke();
                                    } else {
                                        hctx.fillStyle = 'rgba(255,244,214,0.07)';
                                        hctx.fill();
                                        hctx.strokeStyle = atmos.theme === 'thunder_spire'
                                            ? 'rgba(125,211,252,0.20)'
                                            : (atmos.theme === 'wind_citadel' ? 'rgba(226,232,240,0.24)' : 'rgba(251,146,60,0.18)');
                                        hctx.lineWidth = 1;
                                        hctx.stroke();
                                    }
                                } else if (hgt === G.ALTAR) {
                                    hctx.fillStyle = atmos.theme === 'thunder_spire'
                                        ? 'rgba(14, 116, 144, 0.12)'
                                        : (atmos.theme === 'blood_forge'
                                            ? 'rgba(127, 29, 29, 0.16)'
                                            : (atmos.theme === 'wind_citadel' ? 'rgba(148, 163, 184, 0.13)' : 'rgba(20, 83, 95, 0.15)'));
                                    hctx.fill();
                                } else {
                                    hctx.fillStyle = 'rgba(5,8,14,0.16)';
                                    hctx.fill();
                                }
                            }
                        } else if (hgt === G.WATER) {
                            hctx.fillStyle = patWater || ((hu + hv) % 2 === 0 ? '#0c4a6e' : '#083a57');
                            hctx.fill();
                            if (isDungeon) {
                                hctx.fillStyle = 'rgba(4,12,24,0.42)';
                                hctx.fill();
                            }
                            hctx.strokeStyle = 'rgba(14,116,144,0.22)';
                            hctx.lineWidth = 1;
                            hctx.stroke();
                        } else if (isDungeon) {
                            hctx.fillStyle = patDungeon || '#3b352f';
                            hctx.fill();
                            if (hgt === G.SAFE) {
                                hctx.fillStyle = 'rgba(217,119,6,0.16)';
                                hctx.fill();
                                hctx.strokeStyle = 'rgba(251,191,36,0.42)';
                                hctx.lineWidth = 1;
                                hctx.stroke();
                            } else if (hgt === G.ALTAR) {
                                hctx.fillStyle = (hu + hv) % 2 === 0 ? 'rgba(127,29,29,0.44)' : 'rgba(69,10,10,0.48)';
                                hctx.fill();
                                hctx.strokeStyle = 'rgba(248,113,113,0.34)';
                                hctx.lineWidth = 1;
                                hctx.stroke();
                            } else if (hgt === G.ROAD) {
                                hctx.fillStyle = 'rgba(255,244,214,0.06)';
                                hctx.fill();
                            } else {
                                hctx.fillStyle = 'rgba(15,12,10,0.26)';
                                hctx.fill();
                            }
                        } else if (hgt === G.ROAD || hgt === G.STONE) {
                            hctx.fillStyle = patCobble || '#57534e';
                            hctx.fill();
                            if (hgt === G.STONE) {
                                hctx.fillStyle = 'rgba(15,23,42,0.35)';
                                hctx.fill();
                            }
                        } else if (hgt === G.SAFE) {
                            hctx.fillStyle = patCobble || '#3f3f46';
                            hctx.fill();
                            hctx.fillStyle = 'rgba(217,119,6,0.16)';
                            hctx.fill();
                            hctx.strokeStyle = 'rgba(251,191,36,0.45)';
                            hctx.lineWidth = 1;
                            hctx.stroke();
                        } else {
                            hctx.fillStyle = patGrass || '#1e3a28';
                            hctx.fill();
                        }
                    }
                }

                // 疊繪三王祭壇專屬低對比石刻地紋（純地形彫刻，不搶紅圈預警辨識度）
                if (atmos && mapData.altarCenter) {
                    var ac = iso.gridToWorld(mapData.altarCenter.u + 0.5, mapData.altarCenter.v + 0.5, padX, padY);
                    hctx.save();
                    hctx.translate(ac.x, ac.y);
                    hctx.scale(1, 0.5);
                    if (atmos.theme === 'thunder_spire') {
                        hctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
                        hctx.lineWidth = 2.5;
                        hctx.beginPath(); hctx.arc(0, 0, 175, 0, Math.PI * 2); hctx.stroke();
                        hctx.strokeStyle = 'rgba(125, 211, 252, 0.16)';
                        hctx.lineWidth = 1.5;
                        hctx.beginPath(); hctx.arc(0, 0, 128, 0, Math.PI * 2); hctx.stroke();
                        for (var r8 = 0; r8 < 8; r8++) {
                            var ang8 = r8 * (Math.PI / 4);
                            hctx.beginPath();
                            hctx.moveTo(Math.cos(ang8) * 128, Math.sin(ang8) * 128);
                            hctx.lineTo(Math.cos(ang8) * 175, Math.sin(ang8) * 175);
                            hctx.stroke();
                        }
                    } else if (atmos.theme === 'blood_forge') {
                        hctx.strokeStyle = 'rgba(248, 113, 113, 0.24)';
                        hctx.lineWidth = 2.5;
                        hctx.beginPath(); hctx.arc(0, 0, 148, 0, Math.PI * 2); hctx.stroke();
                        hctx.strokeStyle = 'rgba(251, 146, 60, 0.20)';
                        hctx.lineWidth = 1.6;
                        hctx.beginPath();
                        for (var p8 = 0; p8 <= 8; p8++) {
                            var a8 = p8 * (Math.PI * 3 / 4);
                            if (p8 === 0) hctx.moveTo(Math.cos(a8) * 142, Math.sin(a8) * 142);
                            else hctx.lineTo(Math.cos(a8) * 142, Math.sin(a8) * 142);
                        }
                        hctx.stroke();
                    } else if (atmos.theme === 'undead_throne') {
                        hctx.strokeStyle = 'rgba(45, 212, 191, 0.20)';
                        hctx.lineWidth = 2.2;
                        hctx.beginPath(); hctx.arc(0, 0, 136, 0, Math.PI * 2); hctx.stroke();
                        hctx.strokeStyle = 'rgba(217, 179, 108, 0.18)';
                        hctx.lineWidth = 1.5;
                        hctx.strokeRect(-92, -92, 184, 184);
                    } else if (atmos.theme === 'wind_citadel') {
                        hctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
                        hctx.lineWidth = 2.2;
                        hctx.beginPath(); hctx.arc(0, 0, 144, 0, Math.PI * 2); hctx.stroke();
                        hctx.strokeStyle = 'rgba(125, 211, 252, 0.18)';
                        hctx.lineWidth = 1.4;
                        hctx.strokeRect(-96, -96, 192, 192);
                        hctx.save();
                        hctx.rotate(Math.PI / 4);
                        hctx.strokeRect(-96, -96, 192, 192);
                        hctx.restore();
                    }
                    hctx.restore();
                }

                this._arenaHdBakedSceneId = null;
                hTex.refresh();
                this.groundImgHd = this.add.image(originX - padX, originY - padY, keyH).setOrigin(0, 0).setDepth(-100000);
            },

            // 僅烘焙當前畫質需要的單一地表圖層，另層於玩家切換畫質時惰性補烘焙，進場繪製耗時減半
            bakeGroundLayers: function () {
                if (this.groundImgClassic) { this.groundImgClassic.destroy(); this.groundImgClassic = null; }
                if (this.groundImgHd) { this.groundImgHd.destroy(); this.groundImgHd = null; }
                var useHd = (ui.quality === 'hd2d');
                var hasBossBackdrop = !!(mapData.isBossHall && mapData.backdrop && this.textures.exists(mapData.backdrop.key));
                if (useHd && (hasBossBackdrop || (!mapData.isBossHall && (this.textures.exists('hd_tile_grass') || this.textures.exists('hd_tile_cobble') || this.textures.exists('hd_tile_dungeon_floor'))))) {
                    this.bakeHdGroundLayer();
                } else {
                    this.bakeClassicGroundLayer();
                }
            },

            buildPropTextures: function () {
                if (!this.textures.exists('tex_prop_wall')) {
                    var gw = this.make.graphics({ x: 0, y: 0, add: false });
                    var hW = 24, cx = W / 2 + 2, cy = hW + H / 2 + 2;
                    gw.fillStyle(0x334155, 1);
                    gw.beginPath(); gw.moveTo(cx - W / 2, cy); gw.lineTo(cx, cy + H / 2); gw.lineTo(cx, cy + H / 2 - hW); gw.lineTo(cx - W / 2, cy - hW); gw.closePath(); gw.fillPath();
                    gw.fillStyle(0x1e293b, 1);
                    gw.beginPath(); gw.moveTo(cx, cy + H / 2); gw.lineTo(cx + W / 2, cy); gw.lineTo(cx + W / 2, cy - hW); gw.lineTo(cx, cy + H / 2 - hW); gw.closePath(); gw.fillPath();
                    drawDiamond(gw, cx, cy - hW, W, H, 0x475569, 1, 0x94a3b8, 0.5);
                    gw.generateTexture('tex_prop_wall', W + 4, hW + H + 4);
                    gw.destroy();
                }
                if (!this.textures.exists('tex_prop_pillar')) {
                    var gp = this.make.graphics({ x: 0, y: 0, add: false });
                    var hP = 42, pcx = W / 2 + 2, pcy = hP + H / 2 + 2;
                    gp.fillStyle(0x475569, 1);
                    gp.beginPath(); gp.moveTo(pcx - W / 2, pcy); gp.lineTo(pcx, pcy + H / 2); gp.lineTo(pcx, pcy + H / 2 - hP); gp.lineTo(pcx - W / 2, pcy - hP); gp.closePath(); gp.fillPath();
                    gp.fillStyle(0x334155, 1);
                    gp.beginPath(); gp.moveTo(pcx, pcy + H / 2); gp.lineTo(pcx + W / 2, pcy); gp.lineTo(pcx + W / 2, pcy - hP); gp.lineTo(pcx, pcy + H / 2 - hP); gp.closePath(); gp.fillPath();
                    drawDiamond(gp, pcx, pcy - hP, W, H, 0x64748b, 1, 0x94a3b8, 0.5);
                    gp.generateTexture('tex_prop_pillar', W + 4, hP + H + 4);
                    gp.destroy();
                }
                if (!this.textures.exists('tex_prop_tree')) {
                    var gt = this.make.graphics({ x: 0, y: 0, add: false });
                    var tcx = 30, tcy = 68;
                    gt.fillStyle(0x000000, 0.32); gt.fillEllipse(tcx, tcy + 2, 42, 18);
                    gt.fillStyle(0x5c3a21, 1); gt.fillRect(tcx - 5, tcy - 26, 10, 26);
                    gt.fillStyle(0x14532d, 1); gt.fillCircle(tcx, tcy - 36, 22);
                    gt.fillStyle(0x166534, 1); gt.fillCircle(tcx - 8, tcy - 42, 16);
                    gt.fillStyle(0x15803d, 0.95); gt.fillCircle(tcx + 7, tcy - 46, 15);
                    gt.generateTexture('tex_prop_tree', 60, 82);
                    gt.destroy();
                }
            },

            buildProps: function () {
                if (this.propObjs && this.propObjs.length) {
                    for (var k = 0; k < this.propObjs.length; k++) {
                        try { this.propObjs[k].destroy(); } catch (e) {}
                    }
                }
                this.propObjs = [];
                this.occluders = [];
                this.propInstances = [];
                this.portalLabels = [];

                this.buildPropTextures();
                var P = maps.PROP;
                var order = 0;
                for (var u = 0; u < mapData.width; u++) {
                    for (var v = 0; v < mapData.height; v++) {
                        var prop = mapData.getProp(u, v);
                        if (prop === P.NONE) continue;
                        var c = iso.gridToWorld(u + 0.5, v + 0.5, originX, originY);
                        order++;
                        var dKey = iso.depthKey(c.y, 1, order);

                        if (prop === P.PORTAL) {
                            var gfx = this.add.graphics().setDepth(dKey);
                            drawDiamond(gfx, c.x, c.y, W * 0.78, H * 0.78, 0x38bdf8, 0.28, 0x7dd3fc, 0.92);
                            gfx.lineStyle(2, 0xbae6fd, 0.75);
                            gfx.strokeEllipse(c.x, c.y, 34, 17);
                            var txtP = this.add.text(c.x, c.y + 18, '說話之島安全區\n【祝福傳送陣】', {
                                font: '12px ' + L1_PIXEL_FONT_STACK,
                                color: '#e6eef8',
                                stroke: '#050505',
                                strokeThickness: 2.5,
                                align: 'center',
                                lineSpacing: 1
                            }).setOrigin(0.5, 0).setDepth(dKey + 1);
                            this.propObjs.push(gfx, txtP);
                        } else if (prop === P.DUNGEON_PORTAL) {
                            var dgfx = this.add.graphics().setDepth(dKey);
                            if (mapData.isBossHall) {
                                dgfx.fillStyle(0x785935, 0.14);
                                dgfx.fillEllipse(c.x, c.y, 44, 22);
                                dgfx.lineStyle(1.8, 0xa8844c, 0.55);
                                dgfx.strokeEllipse(c.x, c.y, 44, 22);
                                dgfx.lineStyle(1.2, 0xe5c481, 0.42);
                                dgfx.strokeEllipse(c.x, c.y, 30, 15);
                            } else {
                                drawDiamond(dgfx, c.x, c.y, W * 0.85, H * 0.85, 0x9333ea, 0.34, 0xe879f9, 0.95);
                                dgfx.lineStyle(2, 0xfde047, 0.9);
                                dgfx.strokeEllipse(c.x, c.y, 40, 20);
                            }
                            var portalMeta = null;
                            if (Array.isArray(mapData.portals)) {
                                for (var pmi = 0; pmi < mapData.portals.length; pmi++) {
                                    if (mapData.portals[pmi].u === u && mapData.portals[pmi].v === v) { portalMeta = mapData.portals[pmi]; break; }
                                }
                            }
                            var isLegacyDungeonPortal = portalMeta && (portalMeta.targetMapId === 'talking_island_dungeon_1f' || portalMeta.targetMapId === 'talking_island_dungeon_2f');
                            var rawLabel = isLegacyDungeonPortal ? '往討伐殿堂' : (portalMeta ? portalMeta.label : '往討伐殿堂');
                            var labelTxt = rawLabel === '返回說話之島村外'
                                ? '說話之島傳送陣\n【返回村外】'
                                : (rawLabel === '往討伐殿堂' ? '討伐殿堂傳送師\n【挑戰魔頭】' : (rawLabel + '\n【傳送陣】'));
                            var txtD = this.add.text(c.x, c.y + 18, labelTxt, {
                                font: '12px ' + L1_PIXEL_FONT_STACK,
                                color: '#ece9e2',
                                stroke: '#050505',
                                strokeThickness: 2.5,
                                align: 'center',
                                lineSpacing: 1
                            }).setOrigin(0.5, 0).setDepth(dKey + 1);
                            this.propObjs.push(dgfx, txtD);
                            if (this.portalLabels) this.portalLabels.push({ u: u + 0.5, v: v + 0.5, obj: txtD });
                        } else if (prop === P.WALL) {
                            var imgW = this.add.image(c.x, c.y + H / 2 + 2, 'tex_prop_wall').setOrigin(0.5, 1).setDepth(dKey);
                            this.propObjs.push(imgW);
                            this.propInstances.push({ kind: 'wall', obj: imgW, baseX: c.x, baseY: c.y });
                            if (u > 0 && v > 0 && u < mapData.width - 1 && v < mapData.height - 1) {
                                this.occluders.push({ u: u + 0.5, v: v + 0.5, footY: c.y, obj: imgW });
                            }
                        } else if (prop === P.PILLAR) {
                            var imgP = this.add.image(c.x, c.y + H / 2 + 2, 'tex_prop_pillar').setOrigin(0.5, 1).setDepth(dKey);
                            this.propObjs.push(imgP);
                            this.propInstances.push({ kind: 'pillar', obj: imgP, baseX: c.x, baseY: c.y });
                            this.occluders.push({ u: u + 0.5, v: v + 0.5, footY: c.y, obj: imgP });
                        } else if (prop === P.TREE) {
                            var imgT = this.add.image(c.x, c.y + 14, 'tex_prop_tree').setOrigin(0.5, 1).setDepth(dKey);
                            this.propObjs.push(imgT);
                            this.propInstances.push({ kind: 'tree', obj: imgT, baseX: c.x, baseY: c.y });
                            this.occluders.push({ u: u + 0.5, v: v + 0.5, footY: c.y, obj: imgT });
                        }
                    }
                }
            },

            clearDynamicLights: function () {
                if (this.dynamicLights && this.dynamicLights.length) {
                    for (var i = 0; i < this.dynamicLights.length; i++) {
                        try { this.dynamicLights[i].sprite.destroy(); } catch (e) {}
                    }
                }
                this.dynamicLights = [];
            },

            spawnDynamicLight: function (wx, wy, color, radius, duration, opts) {
                if (ui.quality === 'powersave' || !this.textures || !this.textures.exists('fx_soft_glow')) return;
                opts = opts || {};
                if (!this.dynamicLights) this.dynamicLights = [];
                if (this.dynamicLights.length >= 24) {
                    var oldL = this.dynamicLights.shift();
                    try { oldL.sprite.destroy(); } catch (e) {}
                }
                var sp = this.add.image(wx, wy, 'fx_soft_glow')
                    .setBlendMode(PhaserLib.BlendModes.ADD)
                    .setTint(color || 0xf97316)
                    .setDepth(opts.depth || 489500)
                    .setAlpha(opts.intensity != null ? opts.intensity : 0.48);
                var baseScale = (radius || 110) / 48;
                sp.setScale(baseScale, baseScale * 0.65);
                this.dynamicLights.push({
                    sprite: sp,
                    sx: opts.sx != null ? opts.sx : wx,
                    sy: opts.sy != null ? opts.sy : wy,
                    tx: opts.tx != null ? opts.tx : wx,
                    ty: opts.ty != null ? opts.ty : wy,
                    baseScaleX: baseScale,
                    baseScaleY: baseScale * 0.65,
                    baseAlpha: opts.intensity != null ? opts.intensity : 0.48,
                    ttl: duration || 0.45,
                    maxTtl: duration || 0.45
                });
            },

            spawnPhysicsSparks: function (wx, wy, color, count, opts) {
                if (ui.quality === 'powersave') return;
                opts = opts || {};
                if (!this.physicsSparks) this.physicsSparks = [];
                var speed = opts.speed || 110;
                var grav = opts.gravity || 320;
                var maxLife = opts.ttl || 0.34;
                var n = Math.min(32, count || 6);
                for (var i = 0; i < n; i++) {
                    if (this.physicsSparks.length >= 96) this.physicsSparks.shift();
                    var ang = (opts.baseAng != null ? opts.baseAng + (Math.random() - 0.5) * 1.6 : Math.random() * Math.PI * 2);
                    var spd = speed * (0.45 + Math.random() * 0.85);
                    this.physicsSparks.push({
                        x: wx + (Math.random() - 0.5) * 6,
                        y: wy + (Math.random() - 0.5) * 4,
                        z: opts.startZ != null ? opts.startZ : (10 + Math.random() * 14),
                        vx: Math.cos(ang) * spd,
                        vy: Math.sin(ang) * spd * 0.55,
                        vz: (opts.upVel || 75) + Math.random() * 70,
                        grav: grav,
                        color: (i % 3 === 0) ? 0xffffff : (color || 0xfef08a),
                        size: opts.size || (1.6 + Math.random() * 1.4),
                        ttl: maxLife * (0.75 + Math.random() * 0.45),
                        maxTtl: maxLife
                    });
                }
            },

            spawnGroundDecal: function (wx, wy, kind, color, radiusPx) {
                if (ui.quality === 'powersave') return;
                if (!this.groundDecals) this.groundDecals = [];
                if (this.groundDecals.length >= 14) this.groundDecals.shift();
                this.groundDecals.push({
                    x: wx, y: wy,
                    kind: kind || 'scorch',
                    color: color || 0xf97316,
                    radius: radiusPx || 44,
                    seed: Math.random() * 10,
                    ttl: 1.85,
                    maxTtl: 1.85
                });
            },

            renderArenaAtmosphere: function (time, dtSec) {
                var isPowerSave = ui.quality === 'powersave';
                var isHd = ui.quality === 'hd2d';
                if (this.atmosphereGfx) this.atmosphereGfx.clear();
                if (this.groundDecalGfx) this.groundDecalGfx.clear();

                // 1. 更新與繪製動態點光源反彈（即使非 boss_hall 施法也會照亮地面）
                if (this.dynamicLights && this.dynamicLights.length) {
                    for (var dli = this.dynamicLights.length - 1; dli >= 0; dli--) {
                        var dl = this.dynamicLights[dli];
                        dl.ttl -= dtSec;
                        if (dl.ttl <= 0 || isPowerSave) {
                            try { dl.sprite.destroy(); } catch (e) {}
                            this.dynamicLights.splice(dli, 1);
                            continue;
                        }
                        var dlFrac = 1 - dl.ttl / dl.maxTtl;
                        var dlAlpha = dl.baseAlpha * Math.sin((1 - dlFrac) * Math.PI * 0.5);
                        dl.sprite.setPosition(dl.sx + (dl.tx - dl.sx) * dlFrac, dl.sy + (dl.ty - dl.sy) * dlFrac);
                        dl.sprite.setAlpha(dlAlpha);
                        dl.sprite.setScale(dl.baseScaleX * (0.85 + 0.25 * (1 - dlFrac)), dl.baseScaleY * (0.85 + 0.25 * (1 - dlFrac)));
                    }
                }

                // 2. 繪製大招落地焦痕／電弧殘留（1.8s 平滑淡出）
                if (!isPowerSave && this.groundDecalGfx && this.groundDecals && this.groundDecals.length) {
                    var dgGfx = this.groundDecalGfx;
                    for (var gdi = this.groundDecals.length - 1; gdi >= 0; gdi--) {
                        var gd = this.groundDecals[gdi];
                        gd.ttl -= dtSec;
                        if (gd.ttl <= 0) { this.groundDecals.splice(gdi, 1); continue; }
                        var ga = Math.min(1, gd.ttl / (gd.maxTtl * 0.65));
                        if (gd.kind === 'arc') {
                            dgGfx.fillStyle(0x0c4a6e, ga * 0.28);
                            dgGfx.fillEllipse(gd.x, gd.y, gd.radius * 1.4, gd.radius * 0.7);
                            dgGfx.lineStyle(1.6, 0x7dd3fc, ga * 0.72);
                            for (var ai = 0; ai < 4; ai++) {
                                var ang0 = gd.seed + ai * 1.57 + time * 0.012;
                                var mx = gd.x + Math.cos(ang0) * gd.radius * 0.42;
                                var my = gd.y + Math.sin(ang0) * gd.radius * 0.21;
                                var ex = gd.x + Math.cos(ang0 + 0.35) * gd.radius * 0.85;
                                var ey = gd.y + Math.sin(ang0 + 0.35) * gd.radius * 0.42;
                                dgGfx.lineBetween(gd.x, gd.y, mx, my);
                                dgGfx.lineBetween(mx, my, ex, ey);
                            }
                        } else {
                            dgGfx.fillStyle(0x090505, ga * 0.56);
                            dgGfx.fillEllipse(gd.x, gd.y, gd.radius * 1.65, gd.radius * 0.82);
                            dgGfx.lineStyle(2.0, gd.color, ga * 0.68);
                            for (var si = 0; si < 5; si++) {
                                var sang = gd.seed + si * 1.256;
                                var sx1 = gd.x + Math.cos(sang) * gd.radius * 0.22;
                                var sy1 = gd.y + Math.sin(sang) * gd.radius * 0.11;
                                var sx2 = gd.x + Math.cos(sang + 0.25) * gd.radius * 0.78;
                                var sy2 = gd.y + Math.sin(sang + 0.25) * gd.radius * 0.39;
                                dgGfx.lineBetween(sx1, sy1, sx2, sy2);
                            }
                        }
                    }
                }

                if (isPowerSave || !isHd || !mapData || !mapData.isBossHall || !mapData.atmosphere) {
                    if (this.skyFlashRect) this.skyFlashRect.setAlpha(0);
                    return;
                }

                var atmos = mapData.atmosphere;
                var ag = this.atmosphereGfx;

                // 3. 靜態環境光源呼吸（火盆暖焰／避雷晶塔電藍脈衝／幽青靈火）
                if (this.arenaLightSprites) {
                    for (var li = 0; li < this.arenaLightSprites.length; li++) {
                        var al = this.arenaLightSprites[li];
                        var wave = Math.sin(time * 0.0042 + al.phase) * 0.5 + Math.sin(time * 0.011 + al.phase * 1.7) * 0.5;
                        al.sprite.setAlpha(Math.max(0.08, al.baseAlpha * (0.82 + wave * 0.22)));
                        var scM = 0.94 + wave * 0.08;
                        al.sprite.setScale(al.baseScaleX * scM, al.baseScaleY * scM);
                    }
                }

                // 4. 黑長者高台遠雷微閃與避雷塔間短電弧
                if (atmos.skyFlash && this.skyFlashRect) {
                    this._nextSkyFlashAt -= dtSec;
                    if (this._nextSkyFlashAt <= 0) {
                        this._skyFlashTtl = 0.24;
                        this._nextSkyFlashAt = 4.2 + Math.random() * 3.8;
                    }
                    if (this._skyFlashTtl > 0) {
                        this._skyFlashTtl = Math.max(0, this._skyFlashTtl - dtSec);
                        var flP = this._skyFlashTtl / 0.24;
                        this.skyFlashRect.setAlpha(Math.sin(flP * Math.PI) * 0.13);
                    } else {
                        this.skyFlashRect.setAlpha(0);
                    }
                    this._nextArcAt -= dtSec;
                    if (this._nextArcAt <= 0 && Array.isArray(mapData.coverPillars) && mapData.coverPillars.length >= 2) {
                        this._nextArcAt = 1.6 + Math.random() * 2.2;
                        var pA = mapData.coverPillars[Math.floor(Math.random() * mapData.coverPillars.length)];
                        var pB = mapData.coverPillars[Math.floor(Math.random() * mapData.coverPillars.length)];
                        if (pA !== pB && Math.hypot(pA.u - pB.u, pA.v - pB.v) < 12) {
                            var wa = iso.gridToWorld(pA.u + 0.5, pA.v + 0.5, originX, originY);
                            var wb = iso.gridToWorld(pB.u + 0.5, pB.v + 0.5, originX, originY);
                            var midX = (wa.x + wb.x) * 0.5 + (Math.random() - 0.5) * 28;
                            var midY = (wa.y + wb.y) * 0.5 - 52 + (Math.random() - 0.5) * 18;
                            ag.lineStyle(1.8, 0x7dd3fc, 0.72);
                            ag.lineBetween(wa.x, wa.y - 54, midX, midY);
                            ag.lineBetween(midX, midY, wb.x, wb.y - 54);
                        }
                    }
                } else if (this.skyFlashRect) {
                    this.skyFlashRect.setAlpha(0);
                }

                // 5. 48 顆零 GC 環境微粒池（電火花／餘燼火星／冥界冷霧）
                if (ag && this.arenaEnvParticles) {
                    var pWPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                    var aCenter = mapData.altarCenter ? iso.gridToWorld(mapData.altarCenter.u + 0.5, mapData.altarCenter.v + 0.5, originX, originY) : pWPos;
                    var focusX = (pWPos.x + aCenter.x) * 0.5;
                    var focusY = (pWPos.y + aCenter.y) * 0.5;
                    for (var pi = 0; pi < this.arenaEnvParticles.length; pi++) {
                        var pt = this.arenaEnvParticles[pi];
                        if (!pt.active || pt.life <= 0) {
                            pt.active = true;
                            pt.x = focusX + (Math.random() - 0.5) * 760;
                            pt.y = focusY + (Math.random() - 0.5) * 440;
                            if (atmos.particleKind === 'ember') {
                                pt.vx = (Math.random() - 0.5) * 18;
                                pt.vy = -22 - Math.random() * 28;
                                pt.maxLife = 1.6 + Math.random() * 1.4;
                                pt.size = 1.6 + Math.random() * 1.6;
                                pt.color = (pi % 3 === 0) ? 0xfef08a : 0xf97316;
                            } else if (atmos.particleKind === 'lightning_spark') {
                                pt.vx = (Math.random() - 0.5) * 34;
                                pt.vy = -12 - Math.random() * 24;
                                pt.maxLife = 0.7 + Math.random() * 0.8;
                                pt.size = 1.4 + Math.random() * 1.2;
                                pt.color = (pi % 2 === 0) ? 0x7dd3fc : 0xbae6fd;
                            } else if (atmos.particleKind === 'wind_gale') {
                                pt.vx = -28 - Math.random() * 22;
                                pt.vy = 8 + (Math.random() - 0.5) * 10;
                                pt.maxLife = 1.5 + Math.random() * 1.2;
                                pt.size = 1.3 + Math.random() * 1.4;
                                pt.color = (pi % 3 === 0) ? 0xe2e8f0 : 0xbae6fd;
                            } else {
                                pt.vx = (Math.random() - 0.5) * 14;
                                pt.vy = -9 - Math.random() * 14;
                                pt.maxLife = 2.0 + Math.random() * 1.6;
                                pt.size = 1.8 + Math.random() * 1.8;
                                pt.color = (pi % 2 === 0) ? 0x2dd4bf : 0x99f6e4;
                            }
                            pt.life = pt.maxLife * Math.random();
                        }
                        pt.life -= dtSec;
                        pt.x += (pt.vx + Math.sin(time * 0.003 + pt.phase) * 9) * dtSec;
                        pt.y += pt.vy * dtSec;
                        var frac = Math.max(0, Math.min(1, pt.life / Math.max(0.1, pt.maxLife)));
                        var pa = Math.sin(frac * Math.PI) * 0.68;
                        ag.fillStyle(pt.color, pa);
                        ag.fillCircle(pt.x, pt.y, pt.size);
                    }
                }
            },

            rebuildArenaAtmosphereLights: function () {
                if (this.arenaLightSprites && this.arenaLightSprites.length) {
                    for (var i = 0; i < this.arenaLightSprites.length; i++) {
                        try { this.arenaLightSprites[i].sprite.destroy(); } catch (e) {}
                    }
                }
                this.arenaLightSprites = [];
                if (!mapData || !mapData.isBossHall || !mapData.atmosphere || !Array.isArray(mapData.atmosphere.lightPoints)) return;
                if (!this.textures || !this.textures.exists('fx_soft_glow')) return;
                var lps = mapData.atmosphere.lightPoints;
                for (var li = 0; li < lps.length; li++) {
                    var lp = lps[li];
                    var lw = iso.gridToWorld(lp.u, lp.v, originX, originY);
                    var sp = this.add.image(lw.x, lw.y - 16, 'fx_soft_glow')
                        .setBlendMode(PhaserLib.BlendModes.ADD)
                        .setTint(lp.color || 0x38bdf8)
                        .setDepth(488000)
                        .setAlpha(lp.intensity || 0.30);
                    var baseScale = (lp.radius || 120) / 48;
                    sp.setScale(baseScale, baseScale * 0.62);
                    this.arenaLightSprites.push({
                        sprite: sp,
                        baseScaleX: baseScale,
                        baseScaleY: baseScale * 0.62,
                        baseAlpha: lp.intensity || 0.30,
                        phase: lp.phase || (li * 0.9),
                        worldX: lw.x,
                        worldY: lw.y - 16
                    });
                }
            },

            applyQualityVisuals: function (quality) {
                var useHdEnv = (quality === 'hd2d');
                var isPowerSave = quality === 'powersave';
                var isDungeon = mapData.theme === 'dungeon';
                var hasBackdrop = useHdEnv && !!(mapData.isBossHall && mapData.backdrop && this.textures.exists(mapData.backdrop.key));
                if (this.cameras && this.cameras.main) {
                    this.cameras.main.setBackgroundColor(hasBackdrop ? '#070a10' : '#090f1d');
                }
                if (useHdEnv && !this.groundImgHd) this.bakeHdGroundLayer();
                if (!useHdEnv && !this.groundImgClassic) this.bakeClassicGroundLayer();

                // 1. 靜態地表無縫切換（HD-2D 討伐殿堂採用 1920x1080 寫實大底圖，純經典／省電回退幾何格網）
                if (this.groundImgHd) {
                    this.groundImgHd.setVisible(useHdEnv);
                    if (this.groundImgClassic) this.groundImgClassic.setVisible(!useHdEnv);
                } else if (this.groundImgClassic) {
                    this.groundImgClassic.setVisible(true);
                }

                // 2. 環境物件切換（實景大底圖啟用時隱藏方塊牆柱，保留純經典／省電模式之障礙物指示）
                var hasHdTree = useHdEnv && this.hasTex('hd_prop_tree');
                var wallHdKey = this.hasTex('hd_prop_wall') ? 'hd_prop_wall' : null;
                var hasHdWall = useHdEnv && !mapData.isBossHall && !!wallHdKey;
                var pillarHdKey = (isDungeon && this.hasTex('hd_prop_dungeon_pillar')) ? 'hd_prop_dungeon_pillar' : 'hd_prop_pillar';
                var hasHdPillar = useHdEnv && !mapData.isBossHall && this.hasTex(pillarHdKey);

                for (var i = 0; i < this.propInstances.length; i++) {
                    var pr = this.propInstances[i];
                    if (pr.kind === 'tree') {
                        if (hasHdTree) {
                            this.setSpriteTex(pr.obj, 'hd_prop_tree');
                            pr.obj.setOrigin(0.5, 0.92).setScale(0.54).setPosition(pr.baseX, pr.baseY + 4).setVisible(true);
                        } else {
                            this.setSpriteTex(pr.obj, 'tex_prop_tree');
                            pr.obj.setOrigin(0.5, 1).setScale(1).setPosition(pr.baseX, pr.baseY + 14).setVisible(true);
                        }
                    } else if (pr.kind === 'wall') {
                        if (hasBackdrop) {
                            pr.obj.setVisible(false);
                        } else if (hasHdWall) {
                            this.setSpriteTex(pr.obj, wallHdKey);
                            if (pr.obj.clearTint) pr.obj.clearTint();
                            pr.obj.setOrigin(0.5, 0.86).setScale(0.46).setPosition(pr.baseX, pr.baseY + 9).setVisible(true);
                        } else {
                            this.setSpriteTex(pr.obj, 'tex_prop_wall');
                            if (pr.obj.clearTint) pr.obj.clearTint();
                            pr.obj.setOrigin(0.5, 1).setScale(1).setPosition(pr.baseX, pr.baseY + H / 2 + 2).setVisible(true);
                        }
                    } else if (pr.kind === 'pillar') {
                        if (hasBackdrop) {
                            pr.obj.setVisible(false);
                        } else if (hasHdPillar) {
                            this.setSpriteTex(pr.obj, pillarHdKey);
                            var pScale = (pillarHdKey === 'hd_prop_dungeon_pillar' ? 0.50 : 0.52);
                            pr.obj.setOrigin(0.5, 0.89).setScale(pScale).setPosition(pr.baseX, pr.baseY + 6).setVisible(true);
                        } else {
                            this.setSpriteTex(pr.obj, 'tex_prop_pillar');
                            pr.obj.setOrigin(0.5, 1).setScale(1).setPosition(pr.baseX, pr.baseY + H / 2 + 2).setVisible(true);
                        }
                    }
                }

                // 3. 環境光源與暗角（省電模式全面關閉）
                if (this.vignetteImg) {
                    this.vignetteImg.setVisible(!isPowerSave && useHdEnv);
                    this.vignetteImg.setAlpha(mapData.isBossHall ? 0.72 : 0.42);
                }
                if (this.skyFlashRect && isPowerSave) this.skyFlashRect.setAlpha(0);
                if (this.arenaLightSprites) {
                    for (var li = 0; li < this.arenaLightSprites.length; li++) {
                        this.arenaLightSprites[li].sprite.setVisible(!isPowerSave && useHdEnv);
                    }
                }
                if (isPowerSave) {
                    if (this.atmosphereGfx) this.atmosphereGfx.clear();
                    if (this.groundDecalGfx) this.groundDecalGfx.clear();
                }

                // 4. 玩家與怪物陰影／光環／貼圖切換
                if (this.playerShadow) this.playerShadow.setVisible(!isPowerSave);
                if (this.playerSprite && this.playerSprite.setTexture && this.mobVisuals) {
                    this.syncPlayerVisual(0, 1);
                }

                this.mobVisuals.forEach(function (vis) {
                    vis.shadow.setVisible(!isPowerSave);
                    if (vis.auraRing) vis.auraRing.setVisible(!isPowerSave);
                });
                if (this.companionVisuals) {
                    this.companionVisuals.forEach(function (cvis) {
                        if (cvis && cvis.shadow) cvis.shadow.setVisible(!isPowerSave);
                    });
                }
            },

            createMobVisual: function (m) {
                if (!m || !this.mobVisuals) return null;
                if (this.mobVisuals.has(m.uid)) return this.mobVisuals.get(m.uid);
                var isBossMob = m.role === 'boss';
                var shadow = this.add.image(0, 0, 'soft_ground_shadow').setScale(isBossMob ? 0.84 : 0.56, isBossMob ? 0.68 : 0.48);
                var auraRing = null;
                if (isBossMob && this.textures && this.textures.exists('fx_boss_aura_ring')) {
                    var auraCol = (mapData.isBossHall && mapData.atmosphere && mapData.atmosphere.bossAuraColor)
                        ? mapData.atmosphere.bossAuraColor
                        : (m.mobId === 'blackelder' ? 0x38bdf8 : (m.mobId === 'baphomet' ? 0xf97316 : 0x2dd4bf));
                    auraRing = this.add.image(0, 0, 'fx_boss_aura_ring')
                        .setScale(0.95, 0.95)
                        .setTint(auraCol)
                        .setBlendMode(PhaserLib.BlendModes.ADD)
                        .setAlpha(0.42);
                }
                var hoverRing = this.add.ellipse(0, 0, isBossMob ? 64 : 48, isBossMob ? 30 : 23, 0xfde047, 0.08).setStrokeStyle(1.5, 0xfde047, 0.78).setVisible(false);
                var ring = this.add.ellipse(0, 0, isBossMob ? 60 : 44, isBossMob ? 28 : 21, 0xef4444, 0.16).setStrokeStyle(2, 0xef4444, 0.95).setVisible(false);
                var preciseRing = this.add.ellipse(0, 0, isBossMob ? 68 : 52, isBossMob ? 32 : 25, 0xfacc15, 0.08).setStrokeStyle(2, 0xfacc15, 0.95).setVisible(false);
                var sprDef = AUTHENTIC_SPR_8DIR_DEFS[m.name];
                var def8 = ANIM_8DIR_DEFS[m.name];
                var initMobKey = 'mob_' + m.name + '_idle_0';
                if (sprDef) {
                    var s8k = sprDef.prefix + '_d' + (m.dir8 != null ? m.dir8 : 5) + '_idle_0';
                    if (this.hasTex(s8k)) initMobKey = s8k;
                } else if (def8) {
                    var a8k = 'a8_' + def8.folder + '_d' + (m.dir8 != null ? m.dir8 : 5) + '_idle_0';
                    if (this.hasTex(a8k)) initMobKey = a8k;
                }
                var texKey = initMobKey;
                var sprite;
                if (this.hasTex(texKey)) {
                    sprite = this.createSprite(0, 0, texKey);
                } else {
                    var col = isBossMob ? 0xdc2626 : (m.role === 'elite' ? 0xf59e0b : (m.role === 'ranged' ? 0xa855f7 : 0xef4444));
                    sprite = this.add.circle(0, 0, isBossMob ? 18 : (m.role === 'elite' ? 14 : 10), col);
                }
                var hpBg = this.add.rectangle(0, 0, isBossMob ? 56 : 42, 5, 0x080706, 0.92).setStrokeStyle(1, 0x6b5031, 0.95);
                var hpFill = this.add.rectangle(0, 0, isBossMob ? 54 : 40, 3, isBossMob ? 0xc82820 : (m.role === 'elite' ? 0xc9922b : 0xb82e26), 1).setOrigin(0, 0.5);
                var label = this.add.text(0, 0, m.name + ' Lv.' + m.lv, {
                    font: '12px ' + L1_PIXEL_FONT_STACK,
                    color: isBossMob ? '#f4d58d' : (m.isSummonAdd ? '#f0b3a8' : (m.role === 'elite' ? '#e8c978' : '#f0b3a8')),
                    stroke: '#070605', strokeThickness: 3
                }).setOrigin(0.5, 1);

                var visObj = {
                    sprite: sprite, shadow: shadow, auraRing: auraRing, hoverRing: hoverRing, ring: ring, preciseRing: preciseRing,
                    hpBg: hpBg, hpFill: hpFill, label: label, atkAnimTtl: 0, atkAnimDur: 0.28,
                    hurtAnimTtl: 0, recoilX: 0, recoilY: 0, lastWantRight: false,
                    prevWorldX: null, prevWorldY: null, walkDistAccum: 0,
                    prevGridU: null, prevGridV: null, gridWalkDist: 0, movingGraceTtl: 0,
                    lastHeadOffset: 56
                };
                this.mobVisuals.set(m.uid, visObj);
                return visObj;
            },

            rebuildMobVisuals: function () {
                this.mobVisuals.forEach(function (vis) {
                    vis.sprite.destroy(); vis.shadow.destroy(); vis.ring.destroy();
                    if (vis.auraRing) vis.auraRing.destroy();
                    if (vis.hoverRing) vis.hoverRing.destroy();
                    vis.preciseRing.destroy(); vis.hpBg.destroy(); vis.hpFill.destroy(); vis.label.destroy();
                });
                this.mobVisuals.clear();

                engine.state.mobs.forEach(function (m) {
                    this.createMobVisual(m);
                }, this);
            },

            resolveCompanionInitKey: function (c) {
                if (!c) return null;
                var dir = c.dir8 != null ? c.dir8 : 4;
                if (c.formType === 'class') {
                    var wk = c.wpnKey || (c.canHeal ? 'wand' : (c.attackKind === 'ranged' ? 'bow' : 'sword1'));
                    var ck = 'cls_' + (c.form || '男騎士') + '_' + wk + '_idle_' + dir;
                    if (this.hasTex(ck)) return ck;
                }
                var d8 = ANIM_8DIR_DEFS[c.form];
                if (d8) {
                    var ak = 'a8_' + d8.folder + '_d' + dir + '_idle_0';
                    if (this.hasTex(ak)) return ak;
                }
                return null;
            },

            rebuildCompanionVisuals: function () {
                if (!this.companionVisuals) this.companionVisuals = new Map();
                this.companionVisuals.forEach(function (cvis) {
                    try { cvis.sprite.destroy(); } catch (e) {}
                    try { cvis.shadow.destroy(); } catch (e2) {}
                    try { cvis.hpBg.destroy(); } catch (e3) {}
                    try { cvis.hpFill.destroy(); } catch (e4) {}
                    try { cvis.label.destroy(); } catch (e5) {}
                });
                this.companionVisuals.clear();

                var compList = (engine && engine.state && Array.isArray(engine.state.companions)) ? engine.state.companions : [];
                for (var i = 0; i < compList.length; i++) {
                    var c = compList[i];
                    var shadowScale = (c.form === '杜賓狗' || c.form === '狼') ? 0.44 : 0.54;
                    var shadow = this.add.image(0, 0, 'soft_ground_shadow').setScale(shadowScale, shadowScale * 0.85);
                    var initKey = this.resolveCompanionInitKey(c);
                    var sprite;
                    if (initKey && this.hasTex(initKey)) {
                        sprite = this.createSprite(0, 0, initKey);
                    } else {
                        var fbCol = c.kind === 'pet' ? 0x22c55e : (c.kind === 'summon' ? 0xa855f7 : 0x38bdf8);
                        sprite = this.add.circle(0, 0, 10, fbCol);
                    }
                    var hpCol = c.canHeal ? 0x6ea8d6 : (c.kind === 'summon' ? 0xb496d8 : 0x6cb868);
                    var hpBg = this.add.rectangle(0, 0, 38, 4, 0x080706, 0.9).setStrokeStyle(1, 0x5c4428, 0.92);
                    var hpFill = this.add.rectangle(0, 0, 36, 2.5, hpCol, 1).setOrigin(0, 0.5);
                    var label = this.add.text(0, 0, c.name, {
                        font: '12px ' + L1_PIXEL_FONT_STACK,
                        color: c.canHeal ? '#cfe3f5' : (c.kind === 'summon' ? '#dfd0f2' : '#cfe8c7'),
                        stroke: '#070605', strokeThickness: 3
                    }).setOrigin(0.5, 1);

                    this.companionVisuals.set(c.uid, {
                        sprite: sprite, shadow: shadow, hpBg: hpBg, hpFill: hpFill, label: label,
                        atkAnimTtl: 0, atkAnimDur: 0.28, skillAnimTtl: 0, skillAnimDur: 0.44,
                        hurtAnimTtl: 0, prevGridU: null, prevGridV: null, gridWalkDist: 0,
                        movingGraceTtl: 0, phase: i * 1.4, lastHeadOffset: 52
                    });
                }
            },

            syncCompanionVisuals: function (time, dtSec, interpAlpha) {
                if (!this.companionVisuals || !engine || !engine.state || !Array.isArray(engine.state.companions)) return;
                var isPowerSave = ui.quality === 'powersave';
                var list = engine.state.companions;
                for (var i = 0; i < list.length; i++) {
                    var c = list[i];
                    var cvis = this.companionVisuals.get(c.uid);
                    if (!cvis) continue;
                    var isDowned = c.state === 'DOWNED';
                    var gp = this.getRenderGridPos(c, interpAlpha);
                    var pos = iso.gridToWorld(gp.u, gp.v, originX, originY);
                    var depth = iso.depthKey(pos.y, 2, 10 + i);

                    if (cvis.prevGridU !== null && cvis.prevGridV !== null) {
                        var cgMove = Math.hypot(gp.u - cvis.prevGridU, gp.v - cvis.prevGridV);
                        if (cgMove > 0.0005 && cgMove < 3.0) {
                            cvis.gridWalkDist += cgMove;
                            cvis.movingGraceTtl = 0.075;
                        } else if (cvis.movingGraceTtl > 0) {
                            cvis.movingGraceTtl = Math.max(0, cvis.movingGraceTtl - dtSec);
                        }
                    }
                    cvis.prevGridU = gp.u;
                    cvis.prevGridV = gp.v;
                    var isMoving = !isDowned && (!!c.moving || cvis.movingGraceTtl > 0);
                    if (cvis.atkAnimTtl > 0) cvis.atkAnimTtl = Math.max(0, cvis.atkAnimTtl - dtSec);
                    if (cvis.skillAnimTtl > 0) cvis.skillAnimTtl = Math.max(0, cvis.skillAnimTtl - dtSec);
                    if (cvis.hurtAnimTtl > 0) cvis.hurtAnimTtl = Math.max(0, cvis.hurtAnimTtl - dtSec);

                    cvis.shadow.setPosition(pos.x, pos.y + 1).setDepth(iso.depthKey(pos.y, 0, -2)).setVisible(!isPowerSave && !isDowned);

                    var headOff = 52;
                    var cDir8 = c.dir8 != null ? c.dir8 : 4;
                    var activeTexKey = null;
                    if (cvis.sprite && cvis.sprite.setTexture) {
                        if (c.formType === 'class') {
                            var av = c.form || '男騎士';
                            var wk = c.wpnKey || 'sword1';
                            var cScale = ui.quality === 'hd2d' ? 1.06 : 0.92;
                            var isWalkFrame = false;
                            var cwf = 0;
                            if (cvis.hurtAnimTtl > 0 && !isDowned) {
                                var hk = 'cls_' + av + '_' + wk + '_hurt_' + cDir8;
                                if (this.hasTex(hk)) activeTexKey = hk;
                            } else if (cvis.skillAnimTtl > 0 && !isDowned) {
                                var skProg = 1 - (cvis.skillAnimTtl / Math.max(0.05, cvis.skillAnimDur));
                                var skCnt = getClassSkillFrameCount(av, cDir8);
                                var skIdx = Math.min(skCnt - 1, Math.floor(skProg * skCnt));
                                var skKey = 'cls_sk_' + av + '_' + cDir8 + '_' + skIdx;
                                if (this.hasTex(skKey)) activeTexKey = skKey;
                            } else if (cvis.atkAnimTtl > 0 && !isDowned) {
                                var af = Math.min(3, Math.floor((1 - cvis.atkAnimTtl / Math.max(0.05, cvis.atkAnimDur)) * 4));
                                var ak = 'cls_' + av + '_' + wk + '_atk_' + cDir8 + '_' + af;
                                if (this.hasTex(ak)) activeTexKey = ak;
                            } else if (isMoving) {
                                isWalkFrame = true;
                                cwf = Math.floor(cvis.gridWalkDist * PLAYER_WALK_FRAMES_PER_TILE) % 4;
                                var wkk = 'cls_' + av + '_' + wk + '_walk_' + cDir8 + '_' + cwf;
                                if (this.hasTex(wkk)) activeTexKey = wkk;
                            } else {
                                var ik = 'cls_' + av + '_' + wk + '_idle_' + cDir8;
                                if (this.hasTex(ik)) activeTexKey = ik;
                            }
                            if (!activeTexKey) {
                                var fbCls = 'cls_' + av + '_' + wk + '_idle_' + cDir8;
                                if (this.hasTex(fbCls)) activeTexKey = fbCls;
                            }
                            cvis.sprite.setFlipX(false);
                            if (activeTexKey) this.setSpriteTex(cvis.sprite, activeTexKey);
                            var cBaseMet = this.getBaseAnchorMetrics('cls:' + av + ':' + wk, ['cls_' + av + '_' + wk + '_idle_4', 'cls_' + av + '_' + wk + '_idle_5', activeTexKey]);
                            var cIdleMet = this.getTextureMetrics('cls_' + av + '_' + wk + '_idle_' + cDir8) || cBaseMet;
                            var cCurMet = activeTexKey ? (this.getTextureMetrics(activeTexKey) || cIdleMet) : cIdleMet;
                            if (isWalkFrame) {
                                var cOrig = this.getWalkSeqOriginFast('cls:' + av + ':' + wk + ':d' + cDir8, cwf, function () {
                                    var ks = [];
                                    for (var wi = 0; wi < 4; wi++) ks.push('cls_' + av + '_' + wk + '_walk_' + cDir8 + '_' + wi);
                                    return ks;
                                });
                                this.applySpriteOrigin(cvis.sprite, cOrig.ox, cOrig.oy, false);
                            } else {
                                var cUseMet = cCurMet || cIdleMet;
                                this.applySpriteOrigin(
                                    cvis.sprite,
                                    cUseMet ? (cUseMet.footOriginX != null ? cUseMet.footOriginX : cUseMet.originX) : 0.5,
                                    cUseMet ? cUseMet.originY : 0.72,
                                    false
                                );
                            }
                            var cBreath = (isMoving || isDowned || isPowerSave || cvis.atkAnimTtl > 0) ? cScale : (cScale + Math.sin(time * 0.004 + cvis.phase) * 0.01);
                            cvis.sprite.setScale(cScale, cBreath);
                            headOff = Math.round((cBaseMet ? cBaseMet.visH : 60) * cScale) + 8;
                        } else {
                            var a8Def = ANIM_8DIR_DEFS[c.form] || ANIM_8DIR_DEFS['杜賓狗'];
                            var isA8Walk = false;
                            var a8wf = 0;
                            if (cvis.hurtAnimTtl > 0 && !isDowned) {
                                var a8hk = 'a8_' + a8Def.folder + '_d' + cDir8 + '_hurt_0';
                                if (this.hasTex(a8hk)) activeTexKey = a8hk;
                            } else if (cvis.atkAnimTtl > 0 && !isDowned) {
                                var a8aCnt = a8Def.atk || 4;
                                var a8af = Math.min(a8aCnt - 1, Math.floor((1 - cvis.atkAnimTtl / Math.max(0.05, cvis.atkAnimDur)) * a8aCnt));
                                var a8ak = 'a8_' + a8Def.folder + '_d' + cDir8 + '_atk_' + a8af;
                                if (this.hasTex(a8ak)) activeTexKey = a8ak;
                            } else if (isMoving) {
                                isA8Walk = true;
                                var a8wCnt = a8Def.walk || 4;
                                a8wf = Math.floor(cvis.gridWalkDist * MOB_WALK_FRAMES_PER_TILE) % a8wCnt;
                                var a8wk = 'a8_' + a8Def.folder + '_d' + cDir8 + '_walk_' + a8wf;
                                if (this.hasTex(a8wk)) activeTexKey = a8wk;
                            } else {
                                var a8iCnt = a8Def.idle || 2;
                                var a8if = (isPowerSave || isDowned) ? 0 : (Math.floor(time * 0.0045 + cvis.phase) % a8iCnt);
                                var a8ik = 'a8_' + a8Def.folder + '_d' + cDir8 + '_idle_' + a8if;
                                if (this.hasTex(a8ik)) activeTexKey = a8ik;
                            }
                            if (!activeTexKey) {
                                var a8Fb = 'a8_' + a8Def.folder + '_d' + cDir8 + '_idle_0';
                                if (this.hasTex(a8Fb)) activeTexKey = a8Fb;
                            }
                            cvis.sprite.setFlipX(false);
                            if (activeTexKey) this.setSpriteTex(cvis.sprite, activeTexKey);
                            var mBase = this.getBaseAnchorMetrics('a8:' + a8Def.folder, ['a8_' + a8Def.folder + '_d5_walk_0', 'a8_' + a8Def.folder + '_d5_idle_0', activeTexKey]);
                            var mCur = activeTexKey ? (this.getTextureMetrics(activeTexKey) || mBase) : mBase;
                            var targetH = (c.form === '杜賓狗' || c.form === '狼') ? 46 : 62;
                            var mScale = mBase ? Math.max(0.84, Math.min(1.16, targetH / Math.max(24, mBase.visH))) : 1.0;
                            if (ui.quality !== 'hd2d') mScale *= 0.88;
                            if (isA8Walk) {
                                var m8WalkCnt = a8Def.walk || 4;
                                var mOrig = this.getWalkSeqOriginFast('a8:' + a8Def.folder + ':d' + cDir8, a8wf, function () {
                                    var ks = [];
                                    for (var mwi = 0; mwi < m8WalkCnt; mwi++) ks.push('a8_' + a8Def.folder + '_d' + cDir8 + '_walk_' + mwi);
                                    return ks;
                                });
                                this.applySpriteOrigin(cvis.sprite, mOrig.ox, mOrig.oy, false);
                            } else {
                                var mUse = mCur || mBase;
                                this.applySpriteOrigin(
                                    cvis.sprite,
                                    mUse ? (mUse.footOriginX != null ? mUse.footOriginX : mUse.originX) : 0.5,
                                    mUse ? mUse.originY : 0.85,
                                    false
                                );
                            }
                            cvis.sprite.setScale(mScale);
                            headOff = Math.round((mBase ? mBase.visH : 46) * mScale) + 8;
                        }
                        if (cvis.sprite.setTint && cvis.sprite.clearTint) {
                            if (isDowned) cvis.sprite.setTint(0x94a3b8);
                            else if (cvis.hurtAnimTtl > 0.1) cvis.sprite.setTint(0xffd8d8);
                            else cvis.sprite.clearTint();
                        }
                    }

                    cvis.lastHeadOffset = headOff;
                    cvis.sprite.setPosition(pos.x, pos.y).setDepth(depth).setAlpha(isDowned ? 0.42 : 1);
                    var uiDepth = 480000 + Math.round(pos.y);
                    var ratio = Math.max(0, Math.min(1, c.hp / Math.max(1, c.mhp)));
                    cvis.hpBg.setPosition(pos.x, pos.y - headOff).setDepth(uiDepth).setVisible(!isDowned);
                    cvis.hpFill.setPosition(pos.x - 18, pos.y - headOff).setScale(ratio, 1).setDepth(uiDepth + 0.05).setVisible(!isDowned);
                    var nextLabelText = isDowned ? (c.name + ' (重傷 ' + Math.ceil(c.downedTimer || 0) + 's)') : c.name;
                    var nextLabelColor = isDowned ? '#9e917b' : (c.canHeal ? '#cfe3f5' : (c.kind === 'summon' ? '#dfd0f2' : '#cfe8c7'));
                    if (cvis._lastLabelText !== nextLabelText) {
                        cvis._lastLabelText = nextLabelText;
                        cvis.label.setText(nextLabelText);
                    }
                    if (cvis._lastLabelColor !== nextLabelColor) {
                        cvis._lastLabelColor = nextLabelColor;
                        cvis.label.setColor(nextLabelColor);
                    }
                    cvis.label.setPosition(pos.x, pos.y - headOff - (isDowned ? 2 : 5)).setDepth(uiDepth + 0.1);
                }
            },

            pickMobAtWorld: function (wx, wy) {
                var alpha = engine.getInterpAlpha ? engine.getInterpAlpha() : 1;
                var best = null, bestScore = Infinity;
                for (var i = 0; i < engine.state.mobs.length; i++) {
                    var m = engine.state.mobs[i];
                    if (m.state === combatApi.MOB_STATES.DEAD) continue;
                    var gp = this.getRenderGridPos(m, alpha);
                    var pos = iso.gridToWorld(gp.u, gp.v, originX, originY);
                    var vis = this.mobVisuals.get(m.uid);
                    var hOff = vis && vis.lastHeadOffset ? vis.lastHeadOffset : 58;
                    // 以怪物實際腳底至頭頂建立寬容點擊外框，兼顧遠近與重疊距離判斷
                    if (Math.abs(wx - pos.x) <= 36 && wy >= pos.y - hOff - 8 && wy <= pos.y + 18) {
                        var score = Math.hypot(wx - pos.x, wy - (pos.y - hOff * 0.5));
                        if (score < bestScore) { bestScore = score; best = m; }
                    }
                }
                return best;
            },

            spawnFloatingText: function (wx, wy, text, color, fontSize) {
                if (!this.activeFloatingTexts) this.activeFloatingTexts = [];
                var MAX_FLOAT_TEXTS = 28;
                while (this.activeFloatingTexts.length >= MAX_FLOAT_TEXTS) {
                    var oldest = this.activeFloatingTexts.shift();
                    if (oldest) {
                        try { if (this.tweens) this.tweens.killTweensOf(oldest); oldest.destroy(); } catch (eOld) {}
                    }
                }
                var selfScene = this;
                var txt = this.add.text(wx + (Math.random() * 14 - 7), wy, text, {
                    font: 'bold ' + (fontSize || 15) + 'px system-ui, sans-serif',
                    color: color || '#ffffff', stroke: '#020617', strokeThickness: 4
                }).setOrigin(0.5, 1).setDepth(520000);
                this.activeFloatingTexts.push(txt);
                this.tweens.add({
                    targets: txt, y: wy - 34, alpha: 0, duration: 850, ease: 'Cubic.easeOut',
                    onComplete: function () {
                        var idxF = selfScene.activeFloatingTexts ? selfScene.activeFloatingTexts.indexOf(txt) : -1;
                        if (idxF >= 0) selfScene.activeFloatingTexts.splice(idxF, 1);
                        txt.destroy();
                    }
                });
            },

            consumeCombatEvents: function () {
                var events = engine.drainEvents();
                if (!events.length) return;
                var allowVfx = ui.quality !== 'powersave';
                var lastMobAtkWorld = null;
                var findMobName = function (mobUid) {
                    for (var mi = 0; mi < engine.state.mobs.length; mi++) {
                        if (engine.state.mobs[mi].uid === mobUid) return engine.state.mobs[mi].name;
                    }
                    return '';
                };
                for (var i = 0; i < events.length; i++) {
                    var ev = events[i];
                    if (ev.type === 'player_attack') {
                        ui.playerAttackAnimTtl = 0.26;
                        rpgSfx.playAttack(!!ev.crit);
                        if (allowVfx) {
                            var sp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            var tp = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                            var atkAng = Math.atan2(tp.y - sp.y, tp.x - sp.x);
                            this.activeVfx.push({
                                kind: 'slash',
                                x: tp.x, y: tp.y - 22,
                                sx: sp.x, sy: sp.y - 20,
                                ang: atkAng,
                                crit: !!ev.crit,
                                heavy: !!ev.heavy,
                                color: ev.crit ? 0xf59e0b : (ev.heavy ? 0xfacc15 : 0x7dd3fc),
                                ttl: 0.22, maxTtl: 0.22
                            });
                        }
                    } else if (ev.type === 'mob_attack') {
                        var mv = this.mobVisuals.get(ev.mobUid);
                        var ms = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var mtAll = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                        var atkMobName = findMobName(ev.mobUid);
                        lastMobAtkWorld = ms;
                        if (mv) {
                            var atkDur = atkMobName === '石頭高崙' ? 0.42 : 0.28;
                            mv.atkAnimDur = atkDur;
                            mv.atkAnimTtl = atkDur;
                            if (Math.abs(mtAll.x - ms.x) > 1) mv.lastWantRight = (mtAll.x > ms.x);
                        }
                        rpgSfx.playMobAttack(atkMobName);
                        if (allowVfx && ev.isPhantom) {
                            // 長老幻影：杖端放出淡青法球（不是箭）
                            this.activeVfx.push({ kind: 'projectile', sx: ms.x, sy: ms.y - 40, tx: mtAll.x, ty: mtAll.y - 24, color: 0x7dd3fc, ttl: 0.24, maxTtl: 0.24 });
                        } else if (allowVfx && ev.role === 'ranged') {
                            var arrowSx = ms.x, arrowSy = ms.y - 26;
                            var arrowTx = mtAll.x, arrowTy = mtAll.y - 24;
                            var arrowDir = iso.screenVecToDir8(arrowTx - arrowSx, arrowTy - arrowSy);
                            var arrowKey = 'fx_arrow_' + arrowDir;
                            if (this.hasTex(arrowKey)) {
                                this.spawnSpriteFx('', 1, arrowSx, arrowSy, {
                                    fixedKey: arrowKey,
                                    sx: arrowSx, sy: arrowSy, tx: arrowTx, ty: arrowTy,
                                    ox: 0.5, oy: 0.5, scale: 1.15, duration: 0.21,
                                    addBlend: false, fadeStart: 0.9, depth: 506500
                                });
                                this.activeVfx.push({ kind: 'arrow_trail', sx: arrowSx, sy: arrowSy, tx: arrowTx, ty: arrowTy, ttl: 0.21, maxTtl: 0.21 });
                            } else {
                                this.activeVfx.push({ kind: 'projectile', sx: arrowSx, sy: arrowSy, tx: arrowTx, ty: arrowTy, color: 0xe2e8f0, ttl: 0.21, maxTtl: 0.21 });
                            }
                        }
                    } else if (ev.type === 'skill_cast') {
                        ui.playerSkillAnimDur = 0.46;
                        ui.playerSkillAnimTtl = 0.46;
                        if (ev.ele === 'magic') rpgSfx.playSpell('光箭');
                        else if (ev.ele === 'fire') rpgSfx.playSpell('燃燒的火球');
                        else if (ev.ele === 'precise') rpgSfx.playSpell('精準目標');
                        else rpgSfx.playSpell(ev.skillName);
                        if (allowVfx) {
                            var s0 = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            var t0 = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                            if (ev.fxId === 'fx_hell_fang') {
                                this.spawnSpriteFx('fx_hell_fang', 6, t0.x, t0.y - 16, { duration: 0.48, fps: 12, scale: 1.55 });
                                this.spawnDynamicLight(t0.x, t0.y - 10, 0xc084fc, 120, 0.45, { intensity: 0.50 });
                            } else if (ev.fxId === 'fx_call_ally') {
                                this.spawnSpriteFx('fx_call_ally', 7, t0.x, t0.y - 24, { duration: 0.56, fps: 12, scale: 1.85 });
                                this.activeVfx.push({ kind: 'shock_ring', x: t0.x, y: t0.y, radiusPx: 58, color: 0xfacc15, ttl: 0.42, maxTtl: 0.42 });
                                this.spawnDynamicLight(t0.x, t0.y - 8, 0xfacc15, 165, 0.52, { intensity: 0.58 });
                                if (this.cameras && this.cameras.main) this.cameras.main.shake(80, 0.0022);
                            } else if (ev.fxId === 'fx_blaze') {
                                this.spawnSpriteFx('fx_blaze', 5, t0.x, t0.y - 18, { duration: 0.50, fps: 10, scale: 1.85 });
                                this.spawnDynamicLight(t0.x, t0.y - 12, 0xf97316, 155, 0.50, { intensity: 0.58 });
                                this.spawnPhysicsSparks(t0.x, t0.y - 18, 0xf97316, 10, { speed: 125, upVel: 95, ttl: 0.36 });
                            } else if (ev.fxId === 'fx_stun') {
                                this.spawnSpriteFx('fx_stun', 4, t0.x, t0.y - 44, { duration: 0.52, fps: 8, scale: 1.35 });
                                this.spawnDynamicLight(t0.x, t0.y - 20, 0xfef08a, 130, 0.42, { intensity: 0.52 });
                            } else if (ev.ele === 'arrow') {
                                var arDir = iso.screenVecToDir8(t0.x - s0.x, t0.y - s0.y);
                                var arKey = 'fx_arrow_' + arDir;
                                for (var ai = 0; ai < (ev.hits || 3); ai++) {
                                    var off = (ai - 1) * 7;
                                    if (this.hasTex(arKey)) {
                                        this.spawnSpriteFx('', 1, s0.x + off, s0.y - 26, { fixedKey: arKey, sx: s0.x + off, sy: s0.y - 26, tx: t0.x + off * 0.4, ty: t0.y - 22, ox: 0.5, oy: 0.5, scale: 1.15, duration: 0.22 + ai * 0.04, addBlend: false });
                                    }
                                }
                            } else if (ev.ele === 'magic') {
                                this.spawnSpriteFx('fx_lightarrow', 4, s0.x, s0.y - 24, { sx: s0.x, sy: s0.y - 24, tx: t0.x, ty: t0.y - 22, duration: 0.28, fps: 14, scale: 1.25 });
                                this.spawnDynamicLight(s0.x, s0.y - 8, 0x38bdf8, 125, 0.32, { sx: s0.x, sy: s0.y - 8, tx: t0.x, ty: t0.y - 6, intensity: 0.52 });
                            } else if (ev.ele === 'fire') {
                                this.spawnSpriteFx('fx_fireball', 5, s0.x, s0.y - 26, { sx: s0.x, sy: s0.y - 26, tx: t0.x, ty: t0.y - 18, duration: 0.30, fps: 14, scale: 1.3 });
                                this.spawnSpriteFx('fx_fireball_hit', 6, t0.x, t0.y - 14, { duration: 0.48, fps: 12, scale: 1.45 });
                                this.activeVfx.push({ kind: 'aoe', x: t0.x, y: t0.y, radiusPx: (ev.radius || 2.5) * 32, color: 0xf97316, ttl: 0.45, maxTtl: 0.45 });
                                this.spawnDynamicLight(s0.x, s0.y - 10, 0xfb923c, 150, 0.32, { sx: s0.x, sy: s0.y - 10, tx: t0.x, ty: t0.y - 8, intensity: 0.52 });
                                this.spawnDynamicLight(t0.x, t0.y - 8, 0xf97316, 175, 0.55, { intensity: 0.62 });
                                this.spawnPhysicsSparks(t0.x, t0.y - 16, 0xfb923c, 10, { speed: 130, upVel: 95, ttl: 0.38 });
                                if (this.cameras && this.cameras.main) this.cameras.main.shake(65, 0.0018);
                            } else if (ev.ele === 'precise') {
                                this.spawnSpriteFx('fx_precise', 11, t0.x, t0.y - 54, { duration: 0.65, fps: 16, scale: 1.05 });
                                this.spawnDynamicLight(t0.x, t0.y - 12, 0xfacc15, 115, 0.45, { intensity: 0.42 });
                            }
                        }
                        appendLog('施放【' + ev.skillName + '】', '#93c5fd');
                    } else if (ev.type === 'buff_applied') {
                        ui.playerSkillAnimDur = 0.38;
                        ui.playerSkillAnimTtl = 0.38;
                        rpgSfx.playSpell(ev.skillId === 'item_speed_pot' ? '加速術' : '保護罩');
                        if (allowVfx) {
                            var bfPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            if (ev.fxId === 'fx_haste' && this.hasTex('fx_haste_0')) {
                                this.spawnSpriteFx('fx_haste', 6, bfPos.x, bfPos.y - 18, { duration: 0.55, fps: 11, scale: 1.35 });
                            } else if (this.hasTex('fx_shield_buff_0')) {
                                this.spawnSpriteFx('fx_shield_buff', 5, bfPos.x, bfPos.y - 22, { duration: 0.50, fps: 10, scale: 1.3 });
                            }
                            if (ev.teamShared && engine && engine.state && Array.isArray(engine.state.companions)) {
                                for (var tbi = 0; tbi < engine.state.companions.length; tbi++) {
                                    var tc = engine.state.companions[tbi];
                                    if (!tc || tc.state === 'DOWNED') continue;
                                    var tPos = iso.gridToWorld(tc.u, tc.v, originX, originY);
                                    if (this.hasTex('fx_shield_buff_0')) {
                                        this.spawnSpriteFx('fx_shield_buff', 5, tPos.x, tPos.y - 20, { duration: 0.45, fps: 10, scale: 1.1 });
                                    } else {
                                        this.activeVfx.push({ kind: 'aoe', x: tPos.x, y: tPos.y, radiusPx: 24, color: 0xf59e0b, ttl: 0.32, maxTtl: 0.32 });
                                    }
                                }
                            }
                        }
                        if (ev.teamShared && engine && engine.state && engine.state.companions && engine.state.companions.length > 0) {
                            appendLog('團隊光環【' + ev.skillName + '】已共享給全體同行夥伴！', '#fde047');
                        }
                    } else if (ev.type === 'companion_attack') {
                        var atkCvis = this.companionVisuals ? this.companionVisuals.get(ev.compUid) : null;
                        if (atkCvis) {
                            atkCvis.atkAnimDur = 0.28;
                            atkCvis.atkAnimTtl = 0.28;
                        }
                        if (allowVfx) {
                            var cs0 = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            var ct0 = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                            if (ev.attackKind === 'ranged') {
                                var caDir = iso.screenVecToDir8(ct0.x - cs0.x, ct0.y - cs0.y);
                                var caKey = 'fx_arrow_' + caDir;
                                if (this.hasTex(caKey)) {
                                    this.spawnSpriteFx('', 1, cs0.x, cs0.y - 24, { fixedKey: caKey, sx: cs0.x, sy: cs0.y - 24, tx: ct0.x, ty: ct0.y - 22, ox: 0.5, oy: 0.5, scale: 1.12, duration: 0.20, addBlend: false });
                                }
                                this.activeVfx.push({ kind: 'arrow_trail', sx: cs0.x, sy: cs0.y - 24, tx: ct0.x, ty: ct0.y - 22, ttl: 0.20, maxTtl: 0.20 });
                            } else if (ev.attackKind === 'mage') {
                                if (this.hasTex('fx_lightarrow_0')) {
                                    this.spawnSpriteFx('fx_lightarrow', 4, cs0.x, cs0.y - 24, { sx: cs0.x, sy: cs0.y - 24, tx: ct0.x, ty: ct0.y - 22, duration: 0.24, fps: 14, scale: 1.1 });
                                } else {
                                    this.activeVfx.push({ kind: 'projectile', sx: cs0.x, sy: cs0.y - 24, tx: ct0.x, ty: ct0.y - 22, color: 0x38bdf8, ttl: 0.22, maxTtl: 0.22 });
                                }
                            } else {
                                var cCol = ev.rally ? 0xfacc15 : 0x4ade80;
                                this.activeVfx.push({ kind: 'slash', sx: cs0.x, sy: cs0.y - 20, tx: ct0.x, ty: ct0.y - 20, color: cCol, heavy: !!ev.rally, ttl: 0.16, maxTtl: 0.16 });
                            }
                            if (ev.rally) {
                                this.activeVfx.push({ kind: 'hit_spark', x: ct0.x, y: ct0.y - 22, color: 0xfacc15, ttl: 0.22, maxTtl: 0.22, crit: true, seed: performance.now() * 0.01 });
                            }
                        }
                    } else if (ev.type === 'companion_rally') {
                        rpgSfx.playSpell('勇猛意志');
                        var rpPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(rpPos.x, rpPos.y - 76, '盟友合擊 x' + (ev.count || 1) + '！', '#fde047', 16);
                        appendLog('發號施令！' + (ev.count || 1) + ' 名同行夥伴對【' + (ev.mobName || '目標') + '】發動協戰合擊！', '#fde047');
                    } else if (ev.type === 'companion_heal') {
                        var healCvis = this.companionVisuals ? this.companionVisuals.get(ev.compUid) : null;
                        if (healCvis) {
                            healCvis.skillAnimDur = 0.44;
                            healCvis.skillAnimTtl = 0.44;
                        }
                        rpgSfx.playSpell('初級治癒術');
                        var chPos = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                        if (allowVfx) {
                            this.spawnSpriteFx('fx_heal', 11, chPos.x, chPos.y - 18, { duration: 0.58, fps: 16, scale: 1.05 });
                        }
                        if (ev.targetType !== 'player') {
                            this.spawnFloatingText(chPos.x, chPos.y - 50, '+' + ev.amount, '#4ade80', 14);
                        }
                        appendLog('' + ev.compName + ' 對【' + ev.targetName + '】施放治癒術 +' + ev.amount + ' HP', '#86efac');
                    } else if (ev.type === 'companion_downed') {
                        rpgSfx.playCue('companion_down');
                        var cdPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(cdPos.x, cdPos.y - 54, '重傷休養！', '#fca5a5', 14);
                        appendLog('同伴【' + ev.name + '】重傷暫退（回安全區或 12 秒後自動重返戰線）', '#fbbf24');
                    } else if (ev.type === 'companion_revive') {
                        rpgSfx.playSpell('初級治癒術');
                        var crPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(crPos.x, crPos.y - 54, '重返戰線！', '#86efac', 14);
                        if (allowVfx && this.hasTex('fx_heal_0')) {
                            this.spawnSpriteFx('fx_heal', 11, crPos.x, crPos.y - 18, { duration: 0.52, fps: 16, scale: 1.0 });
                        }
                        appendLog('同伴【' + ev.name + '】已恢復並重新歸隊！', '#4ade80');
                    } else if (ev.type === 'boss_cast_start') {
                        rpgSfx.playCue('boss_warn');
                        var bcPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(bcPos.x, bcPos.y - 76, '' + ev.skn + '！', ev.colorKind === 'cancel' ? '#e879f9' : (ev.colorKind === 'lightning' ? '#7dd3fc' : (ev.enraged ? '#fb7185' : '#fde047')), 16);
                        if (ev.skn === '審判落雷' && ev.followName) {
                            appendLog(ev.mobName + ' 用【審判落雷】點名 ' + ev.followName + '！紅圈會跟著他，快離開隊友！', '#fca5a5');
                        } else if (ev.skn === '盾擊') {
                            appendLog(ev.mobName + ' 舉盾衝撞【盾擊】！往後退閃開，被打中會暈眩！', '#e2e8f0');
                        } else if (ev.colorKind === 'cancel' || ev.castKind === 'mass_cancel') {
                            appendLog(ev.mobName + ' 開始詠唱【' + ev.skn + '】！未打斷或未閃離將驅散增益！', '#e879f9');
                        } else {
                            appendLog('' + ev.mobName + ' 開始詠唱【' + ev.skn + '】！請閃避警戒圈或使用斷招技！', ev.colorKind === 'lightning' ? '#7dd3fc' : '#fca5a5');
                        }
                    } else if (ev.type === 'boss_stance_start') {
                        rpgSfx.playCue('boss_stance');
                        var stPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(stPos.x, stPos.y - 84, '架勢！', '#e2e8f0', 17);
                        if (allowVfx) this.activeVfx.push({ kind: 'shock_ring', x: stPos.x, y: stPos.y, radiusPx: 70, color: 0xe2e8f0, ttl: 0.5, maxTtl: 0.5 });
                        appendLog(ev.mobName + ' 舉盾架勢 ' + ev.duration + ' 秒：近戰會被反彈，先停手或改用法術！', '#e2e8f0');
                    } else if (ev.type === 'party_stunned') {
                        rpgSfx.playCue('boss_stun');
                        var psW = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var psLbl = ev.kind === 'paralyze' ? '麻痺！' : '暈眩！';
                        this.spawnFloatingText(psW.x, psW.y - 70, psLbl, '#a5b4fc', 16);
                        if (allowVfx && this.hasTex('fx_stun_0')) {
                            this.spawnSpriteFx('fx_stun', 4, psW.x, psW.y - 52, { duration: Math.min(1.2, ev.sec), fps: 8, scale: 1.2 });
                        }
                        if (ev.targetType === 'player') appendLog('你' + (ev.kind === 'paralyze' ? '被麻痺' : '被暈眩') + ' ' + ev.sec + ' 秒，暫時無法行動（藥水仍可使用）', '#a5b4fc');
                    } else if (ev.type === 'boss_summon_adds') {
                        rpgSfx.playSpell('召喚術');
                        var bsPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(bsPos.x, bsPos.y - 84, '召喚' + (ev.addName || '黑騎士') + '！', '#fb923c', 16);
                        if (allowVfx) {
                            if (this.hasTex('fx_call_ally_0')) {
                                this.spawnSpriteFx('fx_call_ally', 7, bsPos.x, bsPos.y - 18, { duration: 0.6, fps: 12, scale: 1.25 });
                            }
                            this.spawnDynamicLight(bsPos.x, bsPos.y - 10, 0x2dd4bf, 175, 0.72, { intensity: 0.56 });
                            if (Array.isArray(ev.addUids)) {
                                for (var sai = 0; sai < ev.addUids.length; sai++) {
                                    for (var smi = 0; smi < engine.state.mobs.length; smi++) {
                                        if (engine.state.mobs[smi].uid === ev.addUids[sai]) {
                                            var addW = iso.gridToWorld(engine.state.mobs[smi].u, engine.state.mobs[smi].v, originX, originY);
                                            this.activeVfx.push({ kind: 'pillar', x: addW.x, y: addW.y, color: 0x2dd4bf, ttl: 0.95, maxTtl: 0.95 });
                                            this.activeVfx.push({ kind: 'shock_ring', x: addW.x, y: addW.y, radiusPx: 48, color: 0x2dd4bf, ttl: 0.55, maxTtl: 0.55 });
                                            this.spawnDynamicLight(addW.x, addW.y - 6, 0x2dd4bf, 120, 0.65, { intensity: 0.52 });
                                            break;
                                        }
                                    }
                                }
                            }
                        }
                        appendLog('' + ev.mobName + ' 召喚了 ' + ev.count + ' 名【' + (ev.addName || '黑騎士') + '】' + (ev.addName === '長老幻影' ? '，幻影存活時長老受到的傷害降低，先打幻影！' : '護衛包夾！'), '#fb923c');
                    } else if (ev.type === 'boss_cast_interrupted') {
                        rpgSfx.playCue('boss_break');
                        var biPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var stgMultTxt = ev.staggerMult ? (' ×' + ev.staggerMult) : '';
                        this.spawnFloatingText(biPos.x, biPos.y - 84, ev.staggerSec > 0 ? ('斷招破綻！' + stgMultTxt) : '斷招成功！', '#fde047', 19);
                        if (allowVfx) {
                            if (this.hasTex('fx_stun_0')) {
                                this.spawnSpriteFx('fx_stun', 4, biPos.x, biPos.y - 52, { duration: 0.65, fps: 8, scale: 1.5 });
                            }
                            this.activeVfx.push({ kind: 'shock_ring', x: biPos.x, y: biPos.y, radiusPx: 108, color: 0xfef08a, ttl: 0.50, maxTtl: 0.50 });
                            this.activeVfx.push({ kind: 'lens_flare', x: biPos.x, y: biPos.y - 34, color: 0xfef08a, size: 40, ttl: 0.32, maxTtl: 0.32 });
                            this.spawnPhysicsSparks(biPos.x, biPos.y - 30, 0xfef08a, 18, { speed: 175, upVel: 120, ttl: 0.48 });
                            this.spawnDynamicLight(biPos.x, biPos.y - 16, 0xfacc15, 220, 0.65, { intensity: 0.72 });
                            if (this.cameras && this.cameras.main) {
                                this.cameras.main.shake(110, 0.0032);
                                this.cameras.main.flash(90, 255, 240, 180, false);
                            }
                        }
                        appendLog('以【' + ev.skillName + '】成功打斷 ' + ev.mobName + ' 的 ' + ev.skn + '（暈眩 ' + ev.stunSec + 's）！' + (ev.staggerSec > 0 ? ' ' + ev.mobName + ' 露出破綻 ' + ev.staggerSec + 's，全隊傷害提高' + stgMultTxt + '！' : ''), '#fde047');
                    } else if (ev.type === 'player_status_applied' && ev.status === 'pot_frost') {
                        var frPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                        this.spawnFloatingText(frPos.x, frPos.y - 64, '藥水霜化！補血減半', '#7dd3fc', 15);
                        appendLog('遭到頭目大招侵蝕：【藥水霜化】持續 ' + (ev.durSec || 8) + ' 秒（喝水恢復減半）！', '#7dd3fc');
                    } else if (ev.type === 'boss_cast_dodged' || ev.type === 'boss_cast_hit') {
                        var isHitEv = ev.type === 'boss_cast_hit';
                        if (isHitEv) rpgSfx.playBossHitByFx(ev.fxKey || (ev.zones && ev.zones[0] && ev.zones[0].fxKey));
                        else rpgSfx.playCue('boss_dodge');
                        var zList = (Array.isArray(ev.zones) && ev.zones.length > 0)
                            ? ev.zones
                            : [{ u: ev.castU, v: ev.castV, fxKey: ev.fxKey }];
                        if (!isHitEv) {
                            var bdPos = iso.gridToWorld(zList[0].u, zList[0].v, originX, originY);
                            this.spawnFloatingText(bdPos.x, bdPos.y - 44, '閃避成功！', '#4ade80', 15);
                        }
                        if (allowVfx) {
                            for (var zfi = 0; zfi < zList.length; zfi++) {
                                var zp = iso.gridToWorld(zList[zfi].u, zList[zfi].v, originX, originY);
                                var fxKeyZ = zList[zfi].fxKey || ev.fxKey || (ev.enraged ? 'fx_quake_burst' : 'fx_earthquake');
                                var fxMeta = fxKeyZ === 'fx_judgment' ? { cnt: 8, scale: 1.25, dur: 0.66 }
                                    : fxKeyZ === 'fx_stun' ? { cnt: 4, scale: 1.4, dur: 0.5 }
                                    : fxKeyZ === 'fx_lightning_strike' ? { cnt: 6, scale: 1.15, dur: 0.55 }
                                    : (fxKeyZ === 'fx_thunder_storm' ? { cnt: 7, scale: 1.2, dur: 0.62 }
                                        : (fxKeyZ === 'fx_flame_quake' ? { cnt: 8, scale: 1.45, dur: 0.62 }
                                            : (fxKeyZ === 'fx_tornado' ? { cnt: 8, scale: 1.15, dur: 0.65 }
                                                : (fxKeyZ === 'fx_hell_fang' ? { cnt: 6, scale: 1.15, dur: 0.5 }
                                                    : (fxKeyZ === 'fx_quake_burst' ? { cnt: 9, scale: 1.48, dur: 0.62 } : { cnt: 6, scale: 1.35, dur: 0.6 })))));
                                if (!this.hasTex(fxKeyZ + '_0')) {
                                    fxKeyZ = (ev.enraged && this.hasTex('fx_quake_burst_0')) ? 'fx_quake_burst' : 'fx_earthquake';
                                    fxMeta = fxKeyZ === 'fx_quake_burst' ? { cnt: 9, scale: 1.48, dur: 0.62 } : { cnt: 6, scale: 1.35, dur: 0.6 };
                                }
                                if (this.hasTex(fxKeyZ + '_0')) {
                                    this.spawnSpriteFx(fxKeyZ, fxMeta.cnt, zp.x, zp.y - 12, { duration: fxMeta.dur, fps: 12, scale: fxMeta.scale });
                                }
                                var isLightZ = (fxKeyZ === 'fx_lightning_strike' || fxKeyZ === 'fx_thunder_storm' || ev.colorKind === 'lightning');
                                var zCol = ev.colorKind === 'cancel' ? 0xc026d3 : (isLightZ ? 0x38bdf8 : (ev.colorKind === 'vamp' ? 0xf43f5e : 0xf97316));
                                var zRadPx = ((zList[zfi].radius || 2.3) * 34);
                                this.activeVfx.push({ kind: 'shock_ring', x: zp.x, y: zp.y, radiusPx: zRadPx, color: zCol, ttl: 0.44, maxTtl: 0.44 });
                                this.activeVfx.push({ kind: 'lens_flare', x: zp.x, y: zp.y - 10, color: isLightZ ? 0xbae6fd : 0xfef08a, size: 28, ttl: 0.22, maxTtl: 0.22 });
                                this.spawnDynamicLight(zp.x, zp.y - 8, zCol, 195, 0.58, { intensity: 0.66 });
                                this.spawnGroundDecal(zp.x, zp.y, isLightZ ? 'arc' : 'scorch', zCol, zRadPx * 0.72);
                                if (zfi < 3) {
                                    this.spawnPhysicsSparks(zp.x, zp.y - 6, isLightZ ? 0x7dd3fc : 0xfb923c, zfi === 0 ? 18 : 10, { speed: 165, upVel: 120, ttl: 0.44 });
                                }
                            }
                            if (this.cameras && this.cameras.main) {
                                if (isHitEv) this.cameras.main.shake(150, 0.0042);
                                else this.cameras.main.shake(105, 0.0030);
                            }
                        }
                        if (isHitEv) {
                            appendLog('遭到 ' + ev.mobName + ' 的【' + ev.skn + '】重創 -' + ev.dmg + ' HP！', '#f87171');
                        }
                    } else if (ev.type === 'player_heal') {
                        if (ev.source !== '紅色藥水') {
                            ui.playerSkillAnimDur = 0.46;
                            ui.playerSkillAnimTtl = 0.46;
                            rpgSfx.playSpell('初級治癒術');
                        } else {
                            rpgSfx.playCue('potion_drink');
                        }
                        var hpPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(hpPos.x, hpPos.y - 52, '+' + ev.amount, '#4ade80', 16);
                        if (allowVfx) {
                            this.spawnSpriteFx('fx_heal', 11, hpPos.x, hpPos.y - 20, { duration: 0.65, fps: 16, scale: 1.15 });
                            this.spawnDynamicLight(hpPos.x, hpPos.y - 12, 0x4ade80, 125, 0.46, { intensity: 0.44 });
                        }
                    } else if (ev.type === 'player_recall') {
                        rpgSfx.playSpell('傳送術');
                        if (allowVfx) {
                            var rcPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            this.spawnSpriteFx('fx_teleport', 7, rcPos.x, rcPos.y - 18, { scale: 1.15, fps: 16 });
                        }
                    } else if (ev.type === 'damage_number') {
                        var dp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        if (!ev.hit) this.spawnFloatingText(dp.x, dp.y - 50, 'MISS', '#94a3b8', 12);
                        else if (ev.target === 'player') {
                            rpgSfx.playPlayerHurt();
                            ui.playerHurtTtl = 0.12;
                            var rdx = lastMobAtkWorld ? (dp.x - lastMobAtkWorld.x) : -1;
                            var rdy = lastMobAtkWorld ? (dp.y - lastMobAtkWorld.y) : 0.3;
                            var rlen = Math.hypot(rdx, rdy);
                            var rnx = rlen > 1 ? (rdx / rlen) : -0.9;
                            var rny = rlen > 1 ? (rdy / rlen) : 0.3;
                            ui.playerRecoilX = rnx * 6.5;
                            ui.playerRecoilY = rny * 3.8;
                            if (allowVfx) {
                                this.activeVfx.push({ kind: 'hit_spark', x: dp.x, y: dp.y - 24, color: 0xff6b6b, ttl: 0.18, maxTtl: 0.18, seed: i * 1.7 + performance.now() * 0.01 });
                            }
                            this.spawnFloatingText(dp.x, dp.y - 52, '-' + ev.dmg, '#f87171', 15);
                        } else if (ev.target === 'companion') {
                            var compHvis = this.companionVisuals ? this.companionVisuals.get(ev.compUid) : null;
                            if (compHvis) compHvis.hurtAnimTtl = 0.22;
                            if (allowVfx) {
                                this.activeVfx.push({ kind: 'hit_spark', x: dp.x, y: dp.y - 22, color: 0xfb7185, ttl: 0.16, maxTtl: 0.16, seed: i * 1.9 + performance.now() * 0.01 });
                            }
                            this.spawnFloatingText(dp.x, dp.y - 48, '-' + ev.dmg, '#fb7185', 14);
                        } else if (ev.target === 'mob') {
                            rpgSfx.playMobHurt(findMobName(ev.mobUid));
                            var mvis = this.mobVisuals.get(ev.mobUid);
                            if (mvis) {
                                mvis.hurtAnimTtl = ev.crit ? 0.28 : 0.22;
                                var pW = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                                var kdx = dp.x - pW.x;
                                var kdy = dp.y - pW.y;
                                var klen = Math.hypot(kdx, kdy);
                                var krx = klen > 1 ? (kdx / klen) : 0.9;
                                var kry = klen > 1 ? (kdy / klen) : -0.3;
                                var kMag = ev.crit ? 10 : (ev.heavy ? 8.5 : 6.5);
                                mvis.recoilX = krx * kMag;
                                mvis.recoilY = kry * (kMag * 0.55);
                            }
                            if (allowVfx) {
                                var sparkCol = ev.crit ? 0xfef08a : (ev.ele === 'fire' ? 0xf97316 : (ev.ele === 'magic' ? 0x38bdf8 : 0xe2e8f0));
                                this.activeVfx.push({
                                    kind: 'hit_spark',
                                    x: dp.x, y: dp.y - 24,
                                    color: sparkCol,
                                    ttl: 0.19, maxTtl: 0.19, crit: !!ev.crit,
                                    seed: i * 2.3 + performance.now() * 0.01
                                });
                                var hitAng = (typeof kdx === 'number' && typeof kdy === 'number') ? Math.atan2(kdy, kdx) : 0;
                                this.spawnPhysicsSparks(dp.x, dp.y - 24, sparkCol, ev.crit ? 10 : 6, {
                                    baseAng: hitAng,
                                    speed: ev.crit ? 145 : 105,
                                    upVel: ev.crit ? 105 : 75,
                                    ttl: ev.crit ? 0.36 : 0.28
                                });
                                if (ev.crit) {
                                    this.activeVfx.push({ kind: 'lens_flare', x: dp.x, y: dp.y - 26, color: 0xfef08a, size: 22, ttl: 0.18, maxTtl: 0.18 });
                                    this.activeVfx.push({ kind: 'shock_ring', x: dp.x, y: dp.y, radiusPx: 42, color: 0xfacc15, ttl: 0.24, maxTtl: 0.24 });
                                    this.spawnDynamicLight(dp.x, dp.y - 10, 0xfacc15, 115, 0.24, { intensity: 0.45 });
                                }
                            }
                            var col = ev.crit ? '#ff3b30' : (ev.heavy ? '#fde047' : (ev.ele === 'fire' ? '#fb923c' : (ev.ele === 'magic' ? '#38bdf8' : '#ffffff')));
                            var prefix = ev.crit ? '爆擊 ' : (ev.heavy ? '重擊 ' : '');
                            this.spawnFloatingText(dp.x, dp.y - 50, prefix + ev.dmg, col, ev.crit || ev.heavy ? 18 : 14);
                        }
                    } else if (ev.type === 'player_potion_used') {
                        if (!ev.unlimited && saveBridge && saveBridge.getStats().liveSyncEnabled) {
                            var autoBuyEl = typeof document !== 'undefined' ? document.getElementById('set-auto-buy-pot') : null;
                            var allowAutoBuy = !!(autoBuyEl && autoBuyEl.checked);
                            var potRes = saveBridge.consumePotion(ev.potId, allowAutoBuy);
                            if (potRes && potRes.ok) {
                                engine.player.potions = potRes.remaining;
                            }
                        }
                    } else if (ev.type === 'consume_teleport_scroll') {
                        if (saveBridge && saveBridge.getStats().liveSyncEnabled && typeof saveBridge.consumeTeleportScroll === 'function') {
                            var teleRes = saveBridge.consumeTeleportScroll();
                            if (teleRes && teleRes.ok) {
                                engine.player.teleportScrolls = teleRes.remaining;
                            }
                        }
                    } else if (ev.type === 'player_teleport') {
                        rpgSfx.playCue('teleport');
                        if (allowVfx) {
                            var tpFrom = iso.gridToWorld(ev.fromU, ev.fromV, originX, originY);
                            var tpTo = iso.gridToWorld(ev.toU, ev.toV, originX, originY);
                            this.activeVfx.push({ kind: 'shock_ring', x: tpFrom.x, y: tpFrom.y, radiusPx: 44, color: 0x38bdf8, ttl: 0.28, maxTtl: 0.28 });
                            this.activeVfx.push({ kind: 'shock_ring', x: tpTo.x, y: tpTo.y, radiusPx: 54, color: 0x7dd3fc, ttl: 0.34, maxTtl: 0.34 });
                            this.spawnPhysicsSparks(tpTo.x, tpTo.y - 20, 0xbae6fd, 12, { speed: 120, upVel: 95, ttl: 0.32 });
                        }
                        appendLog('使用【瞬間移動卷軸】閃離警戒區！', '#7dd3fc');
                    } else if (ev.type === 'player_shield') {
                        var shPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                        if (ev.active) {
                            rpgSfx.playCue('buff');
                            if (allowVfx) {
                                var shCol = ev.id === 'sk_abs_barrier' ? 0xe0f2fe : (ev.id === 'sk_counter_barrier' ? 0xf97316 : 0xfde047);
                                this.activeVfx.push({ kind: 'shock_ring', x: shPos.x, y: shPos.y, radiusPx: 58, color: shCol, ttl: 0.42, maxTtl: 0.42 });
                            }
                            this.spawnFloatingText(shPos.x, shPos.y - 68, '✦ ' + (ev.name || '護盾') + '！', '#fef08a', 15);
                            appendLog('施放【' + (ev.name || '護盾') + '】持續 ' + (ev.durationSec || 6) + ' 秒！', '#fde047');
                        } else {
                            appendLog('【' + (ev.name || '護盾') + '】效果結束。', '#94a3b8');
                        }
                    } else if (ev.type === 'player_shield_absorb') {
                        var abPos = iso.gridToWorld(ev.u != null ? ev.u : engine.player.u, ev.v != null ? ev.v : engine.player.v, originX, originY);
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: abPos.x, y: abPos.y, radiusPx: 64, color: 0xe0f2fe, ttl: 0.36, maxTtl: 0.36 });
                        }
                        this.spawnFloatingText(abPos.x, abPos.y - 66, (ev.name || '絕對屏障') + ' 免疫！', '#bae6fd', 15);
                        appendLog('【' + (ev.name || '絕對屏障') + '】完全隔絕了 ' + (ev.mobName || '首領') + ' 的【' + (ev.skn || '大招') + '】！', '#bae6fd');
                    } else if (ev.type === 'player_counter') {
                        var ctPos = iso.gridToWorld(ev.u != null ? ev.u : engine.player.u, ev.v != null ? ev.v : engine.player.v, originX, originY);
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: ctPos.x, y: ctPos.y, radiusPx: 52, color: 0xfb923c, ttl: 0.26, maxTtl: 0.26 });
                            this.spawnPhysicsSparks(ctPos.x, ctPos.y - 24, 0xfde047, 10, { speed: 135, upVel: 90, ttl: 0.3 });
                        }
                        this.spawnFloatingText(ctPos.x, ctPos.y - 62, '反擊屏障 ' + (ev.dmg || 0), '#fb923c', 16);
                    } else if (ev.type === 'boss_mass_cancel') {
                        var mcPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: mcPos.x, y: mcPos.y, radiusPx: 96, color: 0xa855f7, ttl: 0.55, maxTtl: 0.55 });
                        }
                        this.spawnFloatingText(mcPos.x, mcPos.y - 68, '魔法相消！增益解除', '#d8b4fe', 15);
                        appendLog('你全身上下感到涼意。（' + (ev.mobName || '首領') + '施放【集體相消術】' + (ev.dispelled && ev.dispelled.length ? ('，解除：' + ev.dispelled.join('、')) : '') + '）', '#d8b4fe');
                        showToast('增益已被集體相消，請伺機重補！', '#d8b4fe');
                    } else if (ev.type === 'squad_scatter') {
                        var scPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                        this.spawnFloatingText(scPos.x, scPos.y - 68, ev.active ? '全隊散開躲圈！' : '全隊歸位圍攻！', '#7dd3fc', 14);
                        showToast(ev.active ? '已下令全隊散開躲避紅圈！' : '隊伍已歸位繼續作戰', '#7dd3fc');
                    } else if (ev.type === 'mob_killed') {
                        rpgSfx.playMobKill(ev.mobName);
                        lastFormalCommitOk = true;
                        if (!ev.noLoot && saveBridge && saveBridge.getStats().liveSyncEnabled) {
                            var commitRes = saveBridge.commitKillEvent(Object.assign({}, ev, {
                                mapId: mapData ? mapData.mapId : 'rpg',
                                mapName: mapData ? (mapData.shortTitle || mapData.title) : '2D RPG'
                            }));
                            if (!commitRes || !commitRes.ok) {
                                lastFormalCommitOk = false;
                                appendLog('警告：寫入正式存檔未成功（' + translateSyncError(commitRes && commitRes.reason) + '），不記入冷卻與保底。', '#f87171');
                            }
                        }
                        var kp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var isBossKill = false;
                        // 播放原版怪物死亡倒地逐幀動畫（Sprite.pak 真 8 向優先，其次 a8 手繪 8 向與單向 fallback）
                        if (allowVfx && ui.quality !== 'hd') {
                            var dDir = 5;
                            for (var dmi = 0; dmi < engine.state.mobs.length; dmi++) {
                                if (engine.state.mobs[dmi].uid === ev.mobUid) {
                                    dDir = engine.state.mobs[dmi].dir8 != null ? engine.state.mobs[dmi].dir8 : 5;
                                    isBossKill = engine.state.mobs[dmi].role === 'boss';
                                    break;
                                }
                            }
                            if (isBossKill) {
                                this.activeVfx.push({ kind: 'pillar', x: kp.x, y: kp.y, color: 0xfef08a, ttl: 1.65, maxTtl: 1.65 });
                                this.activeVfx.push({ kind: 'shock_ring', x: kp.x, y: kp.y, radiusPx: 110, color: 0xfde047, ttl: 0.60, maxTtl: 0.60 });
                                this.spawnPhysicsSparks(kp.x, kp.y - 26, 0xfef08a, 24, { speed: 175, upVel: 145, ttl: 0.62 });
                                this.spawnDynamicLight(kp.x, kp.y - 16, 0xfde047, 220, 0.85, { intensity: 0.68 });
                            }
                            var s8Kill = AUTHENTIC_SPR_8DIR_DEFS[ev.mobName];
                            var dDef8 = ANIM_8DIR_DEFS[ev.mobName];
                            if (s8Kill && s8Kill.death > 0) {
                                var dKeyPref = s8Kill.deathSharedDir ? (s8Kill.prefix + '_death') : (s8Kill.prefix + '_d' + dDir + '_death');
                                this.spawnSpriteFx(dKeyPref, s8Kill.death, kp.x, kp.y, { useMetricsOrigin: true, scale: 1.06, fps: 8, duration: s8Kill.death / 8 + 0.12, addBlend: false, depth: iso.depthKey(kp.y, 2, 50) });
                            } else if (dDef8) {
                                var dCnt8 = Math.min(6, dDef8.death || 4);
                                this.spawnSpriteFx('a8_' + dDef8.folder + '_d' + dDir + '_death', dCnt8, kp.x, kp.y, { ox: 0.5, oy: 0.84, scale: 1.04, fps: 8, duration: dCnt8 / 8, addBlend: false, depth: iso.depthKey(kp.y, 2, 50) });
                            } else {
                                var dCntS = (MOB_SINGLE_DIR_DEFS[ev.mobName] && MOB_SINGLE_DIR_DEFS[ev.mobName].death) || 4;
                                this.spawnSpriteFx('mob_' + ev.mobName + '_death', dCntS, kp.x, kp.y, { ox: 0.5, oy: 0.84, scale: 1.08, fps: 8, duration: dCntS / 8, addBlend: false, depth: iso.depthKey(kp.y, 2, 50) });
                            }
                        }
                        if (ev.noLoot) {
                            appendLog('擊退護衛 ' + ev.mobName, '#94a3b8');
                        } else {
                            var dropStr = ev.drops.map(function (d) { return (d.blessed ? '祝福的 ' : '') + d.name; }).join('、');
                            var hasMajorLoot = !!ev.hasMajorLoot || ev.drops.some(function (d) {
                                return d && (d.rarity === 'legendary' || d.rarity === 'epic' || d.blessed || d.isPity || d.isPanacea);
                            });
                            appendLog('擊敗 ' + ev.mobName + '（+' + ev.exp + ' EXP, +' + ev.gold + ' 金幣' + (dropStr ? '｜掉落：' + dropStr : '') + '）', hasMajorLoot ? '#f5d0fe' : (dropStr ? '#fde047' : '#cbd5e1'));
                            if (ev.drops.length > 0) {
                                if (allowVfx) {
                                    // 噴泉式散落多道分級光柱（最多 8 道，紫金巨柱凸顯大寶出貨儀式感）
                                    var showDrops = ev.drops.slice(0, 8);
                                    for (var di = 0; di < showDrops.length; di++) {
                                        var drItem = showDrops[di];
                                        var angD = (showDrops.length === 1) ? 0 : (-Math.PI * 0.85 + (di / Math.max(1, showDrops.length - 1)) * Math.PI * 1.7);
                                        var distD = (showDrops.length === 1) ? 0 : (24 + (di % 2) * 18);
                                        var lx = kp.x + Math.cos(angD) * distD;
                                        var ly = kp.y + Math.sin(angD) * (distD * 0.52);
                                        var isLeg = !!(drItem.rarity === 'legendary' || drItem.isPanacea || drItem.isPity);
                                        var isEp = !!(drItem.rarity === 'epic' || drItem.blessed);
                                        var pCol = isLeg ? 0xd946ef : (isEp ? 0xfacc15 : (drItem.rarity === 'rare' ? 0x38bdf8 : 0x94a3b8));
                                        var pTtl = isLeg ? 2.8 : (isEp ? 2.4 : 1.9);
                                        this.activeVfx.push({ kind: 'pillar', x: lx, y: ly, color: pCol, ttl: pTtl, maxTtl: pTtl });
                                    }
                                    if (hasMajorLoot) {
                                        this.activeVfx.push({ kind: 'shock_ring', x: kp.x, y: kp.y, radiusPx: 145, color: 0xe879f9, ttl: 0.72, maxTtl: 0.72 });
                                        this.activeVfx.push({ kind: 'lens_flare', x: kp.x, y: kp.y - 36, color: 0xfef08a, size: 52, ttl: 0.42, maxTtl: 0.42 });
                                        this.spawnPhysicsSparks(kp.x, kp.y - 28, 0xf0abfc, 28, { speed: 190, upVel: 165, ttl: 0.72 });
                                        if (this.cameras && this.cameras.main) {
                                            this.cameras.main.flash(220, 255, 224, 150, false);
                                        }
                                    }
                                }
                                // 浮字只列大寶或最多 3 件防超寬洗版
                                var majorNames = ev.drops.filter(function (d) {
                                    return d && (d.rarity === 'legendary' || d.rarity === 'epic' || d.isPity || d.isPanacea);
                                }).map(function (d) { return (d.blessed ? '祝福的 ' : '') + d.name; });
                                var floatList = majorNames.length ? majorNames : ev.drops.map(function (d) { return d.name; });
                                var floatTxt = floatList.slice(0, 3).join('、') + (floatList.length > 3 ? (' 等' + floatList.length + '件') : '');
                                this.spawnFloatingText(kp.x, kp.y - 72, (hasMajorLoot ? '✦ 傳說出貨！' : '✦ ') + floatTxt, hasMajorLoot ? '#f5d0fe' : '#fde047', hasMajorLoot ? 16 : 13);
                            }
                        }
                    } else if (ev.type === 'boss_hall_cleared') {
                        rpgSfx.playCue('victory_fanfare');
                        rpgSfx.playLevelUp();
                        var canRecordFormal = !ev.report.formalMode || lastFormalCommitOk;
                        var recRes = (bossHallLedger && canRecordFormal) ? bossHallLedger.recordVictory(ev.report.bossId, ev.report.difficulty, ev.report, Date.now(), ev.report.formalMode) : null;
                        if (ev.report.formalMode && !canRecordFormal) {
                            ev.report.writeSkipped = true;
                        }
                        try { if (root.MOD_SQUAD_CMD) root.MOD_SQUAD_CMD.recordBattleReport(ev.report); } catch (e) {}
                        if (allowVfx) {
                            var pWClear = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                            this.activeVfx.push({ kind: 'pillar', x: pWClear.x, y: pWClear.y, color: 0xfde047, ttl: 2.0, maxTtl: 2.0 });
                        }
                        appendLog('討伐成功！【' + ev.report.bossName + '】耗時 ' + ev.report.elapsedSec.toFixed(1) + 's｜MVP：' + (ev.report.mvp ? ev.report.mvp.name : '主角'), '#fde047');
                        hallTacticState = null;
                        engine.dispatchCommand({ type: 'clear_manual_tactic' });
                        showBattleReportModal(ev.report, recRes);
                    } else if (ev.type === 'boss_hall_failed') {
                        rpgSfx.playCue('defeat_toll');
                        appendLog('討伐敗退：全隊已撤離戰線，請檢視戰報調整配裝或戰術', '#f87171');
                        try { if (root.MOD_SQUAD_CMD) root.MOD_SQUAD_CMD.recordBattleReport(ev.report); } catch (e) {}
                        hallTacticState = null;
                        engine.dispatchCommand({ type: 'clear_manual_tactic' });
                        showBattleReportModal(ev.report, null);
                    } else if (ev.type === 'level_up') {
                        rpgSfx.playLevelUp();
                        var lp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        if (allowVfx) this.activeVfx.push({ kind: 'pillar', x: lp.x, y: lp.y, color: 0xfde047, ttl: 1.8, maxTtl: 1.8 });
                        this.spawnFloatingText(lp.x, lp.y - 78, 'LEVEL UP! Lv.' + ev.lv, '#fde047', 18);
                        appendLog('升級！目前等級 Lv.' + ev.lv + '（HP/MP 全滿）', '#fde047');
                    } else if (ev.type === 'player_death') {
                        deathMsgEl.textContent = '被 ' + (ev.killer || '怪物') + ' 擊敗，已停止所有戰鬥動作。';
                        appendLog('角色陣亡（被 ' + (ev.killer || '怪物') + ' 擊敗）', '#f87171');
                    }
                }
                syncHud();
            },

            syncPlayerVisual: function (dtSec, interpAlpha) {
                var p = engine.player;
                var gp = this.getRenderGridPos(p, interpAlpha);
                var pos = iso.gridToWorld(gp.u, gp.v, originX, originY);
                var depth = iso.depthKey(pos.y, 2, 1);

                this.playerShadow.setPosition(pos.x, pos.y + 2).setDepth(depth - 0.5).setVisible(ui.quality !== 'powersave').setScale(0.62, 0.54);

                if (p.moving && ui.prevRenderX != null) {
                    var dStep = Math.hypot(pos.x - ui.prevRenderX, pos.y - ui.prevRenderY);
                    if (dStep > 0.02 && dStep < 40) ui.renderWalkDist += dStep / 36;
                }
                ui.prevRenderX = pos.x;
                ui.prevRenderY = pos.y;

                if (p.moving && ui.prevGridU != null) {
                    var dg = Math.hypot(gp.u - ui.prevGridU, gp.v - ui.prevGridV);
                    if (dg > 0.0002 && dg < 1.5) ui.gridWalkDist += dg;
                }
                ui.prevGridU = gp.u;
                ui.prevGridV = gp.v;

                var walkStepIdx = Math.floor(ui.gridWalkDist * PLAYER_WALK_FRAMES_PER_TILE) % 4;
                var app = ui.appearance;
                var bobY = 0;
                var tiltDeg = 0;
                var lungeX = 0;
                var activeTexKey = null;
                var weaponTexKey = null;
                var wpnOx = 0.5, wpnOy = 0.72, wpnScale = 1, wpnAngle = 0, wpnFlipX = false;
                var mBreathScale = 1.0;
                var labelOffset = 68;
                if (p.dir8 === 2 || p.dir8 === 3 || p.dir8 === 4) ui.playerLastMorphRight = true;
                else if (p.dir8 === 0 || p.dir8 === 6 || p.dir8 === 7) ui.playerLastMorphRight = false;

                if (ui.playerAttackAnimTtl > 0) {
                    ui.playerAttackAnimTtl = Math.max(0, ui.playerAttackAnimTtl - dtSec);
                }
                if (ui.playerSkillAnimTtl > 0) {
                    ui.playerSkillAnimTtl = Math.max(0, ui.playerSkillAnimTtl - dtSec);
                }
                if (ui.playerHurtTtl > 0) {
                    ui.playerHurtTtl = Math.max(0, ui.playerHurtTtl - dtSec);
                }
                var isSkillCasting = ui.playerSkillAnimTtl > 0;
                var skillProgress = isSkillCasting ? Math.min(0.999, Math.max(0, 1 - ui.playerSkillAnimTtl / Math.max(0.1, ui.playerSkillAnimDur))) : 0;
                var pHurtRatio = ui.playerHurtTtl > 0 ? Math.min(1, ui.playerHurtTtl / 0.24) : 0;
                var pHurtBounce = pHurtRatio > 0 ? Math.sin(pHurtRatio * Math.PI) : 0;
                var pRecoilX = pHurtBounce > 0 ? (ui.playerRecoilX * pHurtBounce + (pHurtRatio > 0.55 ? Math.sin(performance.now() * 0.11) * 2.0 : 0)) : 0;
                var pRecoilY = pHurtBounce > 0 ? (ui.playerRecoilY * pHurtBounce) : 0;

                if (this.playerSprite.setTexture) {
                    if (app.morph && AUTHENTIC_DK_8DIR_MORPHS[app.morph]) {
                        // 原廠《天堂》Sprite.pak 真 8 向精靈變身（死騎／烈焰死騎／巴風特／思克巴／黑騎士／高崙／骷髏弓箭手／夏洛伯，零人工切腿，零腳下光環）
                        var fDef = AUTHENTIC_DK_8DIR_MORPHS[app.morph];
                        var fDir = p.dir8 != null ? p.dir8 : 4;
                        var fAngle = 0;
                        if (ui.playerHurtTtl > 0 && !p.moving && (fDef.hurt || 0) > 0) {
                            var fhIdx = Math.min(fDef.hurt - 1, Math.floor((1 - ui.playerHurtTtl / 0.24) * fDef.hurt));
                            var fhKey = fDef.prefix + '_d' + fDir + '_hurt_' + fhIdx;
                            if (this.hasTex(fhKey)) activeTexKey = fhKey;
                            fAngle = (ui.playerRecoilX >= 0 ? 1 : -1) * pHurtBounce * 4;
                        } else if (isSkillCasting) {
                            var fskTag = fDef.skTag || 'sk';
                            var fskIdx = Math.min(fDef.sk - 1, Math.floor(skillProgress * fDef.sk));
                            var fskKey = fDef.prefix + '_d' + fDir + '_' + fskTag + '_' + fskIdx;
                            if (this.hasTex(fskKey)) activeTexKey = fskKey;
                        } else if (ui.playerAttackAnimTtl > 0) {
                            var fatkIdx = Math.min(fDef.atk - 1, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * fDef.atk));
                            var fatkKey = fDef.prefix + '_d' + fDir + '_atk_' + fatkIdx;
                            if (this.hasTex(fatkKey)) activeTexKey = fatkKey;
                        } else if (p.moving) {
                            var fWalkRate = fDef.prefix === 'shelob8' ? (MORPH_WALK_FRAMES_PER_TILE * 1.35) : MORPH_WALK_FRAMES_PER_TILE;
                            var fwIdx = Math.floor(ui.gridWalkDist * fWalkRate) % fDef.walk;
                            var fwKey = fDef.prefix + '_d' + fDir + '_walk_' + fwIdx;
                            if (this.hasTex(fwKey)) activeTexKey = fwKey;
                        } else {
                            var fiIdx = ui.quality === 'powersave' ? 0 : (Math.floor(performance.now() * 0.0055) % fDef.idle);
                            var fiKey = fDef.prefix + '_d' + fDir + '_idle_' + fiIdx;
                            if (this.hasTex(fiKey)) activeTexKey = fiKey;
                        }
                        if (!activeTexKey) {
                            var fSelfIdle = fDef.prefix + '_d' + fDir + '_idle_0';
                            if (this.hasTex(fSelfIdle)) activeTexKey = fSelfIdle;
                            else {
                                var fFallbackDk = 'dk8_d' + fDir + '_idle_0';
                                if (this.hasTex(fFallbackDk)) activeTexKey = fFallbackDk;
                                else {
                                    var fFallbackCls = 'cls_' + (app.avatar || '王子') + '_' + (app.wpnKey || 'sword1') + '_idle_' + fDir;
                                    if (this.hasTex(fFallbackCls)) activeTexKey = fFallbackCls;
                                }
                            }
                        }
                        this.playerSprite.setFlipX(false).setAngle(fAngle);
                        if (activeTexKey) this.setSpriteTex(this.playerSprite, activeTexKey);
                        var fMet = activeTexKey ? this.getTextureMetrics(activeTexKey) : null;
                        this.applySpriteOrigin(this.playerSprite, fMet ? fMet.originX : 0.5, fMet ? fMet.originY : 0.85, false);
                        var fScale = ui.quality === 'hd2d' ? 1.12 : 0.98;
                        this.playerSprite.setScale(fScale);
                        var fIdleMet = this.getTextureMetrics(fDef.prefix + '_d' + fDir + '_idle_0') || fMet;
                        labelOffset = Math.round((fIdleMet ? fIdleMet.visH : 62) * fScale) + 10;
                    } else if (app.morph && isClassAnimMorph(app.morph)) {
                        // 原版 8 方向高階變身（如真夏納男騎士／真夏納男妖精，直接使用官方 hand-drawn 8 向 walk_0..3.png 與 skill_0..N.png）
                        var cmScale = ui.quality === 'hd2d' ? 1.04 : 0.92;
                        var cmHurtAngle = 0;
                        var cmWalking = false;
                        var cmAv = app.morph;
                        var cmWk = 'sword1';
                        if (ui.playerHurtTtl > 0) {
                            var cmhk = 'cls_' + cmAv + '_' + cmWk + '_hurt_' + p.dir8;
                            if (this.hasTex(cmhk)) activeTexKey = cmhk;
                            cmHurtAngle = (ui.playerRecoilX >= 0 ? 1 : -1) * pHurtBounce * 5;
                        } else if (isSkillCasting) {
                            var cmSkCnt = getClassSkillFrameCount(cmAv, p.dir8);
                            var cmSkIdx = Math.min(cmSkCnt - 1, Math.floor(skillProgress * cmSkCnt));
                            var cmsk = 'cls_sk_' + cmAv + '_' + p.dir8 + '_' + cmSkIdx;
                            if (this.hasTex(cmsk)) activeTexKey = cmsk;
                        } else if (ui.playerAttackAnimTtl > 0) {
                            var cmaf = Math.min(3, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * 4));
                            var cmak = 'cls_' + cmAv + '_' + cmWk + '_atk_' + p.dir8 + '_' + cmaf;
                            if (this.hasTex(cmak)) activeTexKey = cmak;
                        } else if (p.moving) {
                            cmWalking = true;
                            var cmwk = 'cls_' + cmAv + '_' + cmWk + '_walk_' + p.dir8 + '_' + walkStepIdx;
                            if (this.hasTex(cmwk)) activeTexKey = cmwk;
                        } else {
                            var cmik = 'cls_' + cmAv + '_' + cmWk + '_idle_' + p.dir8;
                            if (this.hasTex(cmik)) activeTexKey = cmik;
                        }
                        this.playerSprite.setFlipX(false).setAngle(cmHurtAngle);
                        if (activeTexKey) this.setSpriteTex(this.playerSprite, activeTexKey);
                        var cmBaseMet = this.getBaseAnchorMetrics('cls:' + cmAv + ':' + cmWk, [
                            'cls_' + cmAv + '_' + cmWk + '_idle_4',
                            'cls_' + cmAv + '_' + cmWk + '_idle_5',
                            'cls_' + cmAv + '_' + cmWk + '_idle_0',
                            activeTexKey
                        ]);
                        var cmIdleAnchor = this.getClassIdleAnchor(cmAv, cmWk, p.dir8);
                        var cmCurMet = activeTexKey ? this.getTextureMetrics(activeTexKey) : null;
                        if (cmWalking) {
                            var cmOrig = this.getWalkSeqOriginFast('cls:' + cmAv + ':' + cmWk + ':d' + p.dir8, walkStepIdx, function () {
                                var ks = [];
                                for (var cmwi = 0; cmwi < 4; cmwi++) {
                                    ks.push('cls_' + cmAv + '_' + cmWk + '_walk_' + p.dir8 + '_' + cmwi);
                                }
                                return ks;
                            });
                            this.applySpriteOrigin(this.playerSprite, cmOrig.ox, cmOrig.oy, false);
                        } else if ((isSkillCasting || ui.playerAttackAnimTtl > 0 || ui.playerHurtTtl > 0) && cmCurMet) {
                            var cmActOx = cmCurMet.footOriginX != null ? cmCurMet.footOriginX : cmCurMet.originX;
                            var cmActOy = (cmIdleAnchor && cmCurMet.visH > cmIdleAnchor.visH + 8)
                                ? Math.max(0.40, Math.min(0.98, Math.min(cmCurMet.maxY + 1, cmCurMet.minY + cmIdleAnchor.visH) / cmCurMet.height))
                                : cmCurMet.originY;
                            this.applySpriteOrigin(this.playerSprite, cmActOx, cmActOy, false);
                        } else {
                            this.applySpriteOrigin(
                                this.playerSprite,
                                cmIdleAnchor ? cmIdleAnchor.ox : (cmBaseMet ? cmBaseMet.originX : 0.5),
                                cmIdleAnchor ? cmIdleAnchor.oy : (cmBaseMet ? cmBaseMet.originY : 0.72),
                                false
                            );
                        }
                        var cmBreath = (isSkillCasting || ui.playerAttackAnimTtl > 0 || ui.playerHurtTtl > 0 || p.moving || ui.quality === 'powersave') ? cmScale : (cmScale + Math.sin(performance.now() * 0.004) * 0.012);
                        this.playerSprite.setScale(cmScale, cmBreath);
                        labelOffset = Math.round((cmIdleAnchor ? cmIdleAnchor.visH : (cmBaseMet ? cmBaseMet.visH : 68)) * cmScale) + 10;
                    } else if (app.morph && ANIM_8DIR_DEFS[app.morph]) {
                        // 原版 8 方向怪物型態變身（如骷髏／妖魔巡守／食人妖精，100% 播放官方 d0..d7/walk_0..3.png 與 skill_0..N.png）
                        var m8Def = ANIM_8DIR_DEFS[app.morph];
                        var m8Dir = p.dir8 != null ? p.dir8 : 5;
                        var m8Walking = false;
                        var m8Angle = 0;
                        if (ui.playerHurtTtl > 0) {
                            var m8hk = 'a8_' + m8Def.folder + '_d' + m8Dir + '_hurt_0';
                            if (this.hasTex(m8hk)) activeTexKey = m8hk;
                            m8Angle = (ui.playerRecoilX >= 0 ? 1 : -1) * pHurtBounce * 5;
                        } else if (isSkillCasting) {
                            if (m8Def.skill > 0) {
                                var m8sf = Math.min(m8Def.skill - 1, Math.floor(skillProgress * m8Def.skill));
                                var m8sk = 'a8_' + m8Def.folder + '_d' + m8Dir + '_sk_' + m8sf;
                                if (this.hasTex(m8sk)) activeTexKey = m8sk;
                            } else {
                                var m8AtkFbCnt = m8Def.atk || 4;
                                var m8afFb = Math.min(m8AtkFbCnt - 1, Math.floor(skillProgress * m8AtkFbCnt));
                                var m8akFb = 'a8_' + m8Def.folder + '_d' + m8Dir + '_atk_' + m8afFb;
                                if (this.hasTex(m8akFb)) activeTexKey = m8akFb;
                            }
                        } else if (ui.playerAttackAnimTtl > 0) {
                            var m8AtkCnt = m8Def.atk || 4;
                            var m8af = Math.min(m8AtkCnt - 1, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * m8AtkCnt));
                            var m8ak = 'a8_' + m8Def.folder + '_d' + m8Dir + '_atk_' + m8af;
                            if (this.hasTex(m8ak)) activeTexKey = m8ak;
                        } else if (p.moving) {
                            m8Walking = true;
                            var m8wf = Math.floor(ui.gridWalkDist * MORPH_WALK_FRAMES_PER_TILE) % (m8Def.walk || 4);
                            var m8wk = 'a8_' + m8Def.folder + '_d' + m8Dir + '_walk_' + m8wf;
                            if (this.hasTex(m8wk)) activeTexKey = m8wk;
                        } else {
                            var m8IdleCnt = m8Def.idle || 3;
                            var m8if = ui.quality === 'powersave' ? 0 : (Math.floor(performance.now() * 0.0045) % m8IdleCnt);
                            var m8ik = 'a8_' + m8Def.folder + '_d' + m8Dir + '_idle_' + m8if;
                            if (this.hasTex(m8ik)) activeTexKey = m8ik;
                        }
                        this.playerSprite.setFlipX(false).setAngle(m8Angle);
                        if (activeTexKey) this.setSpriteTex(this.playerSprite, activeTexKey);
                        var m8BaseMet = this.getBaseAnchorMetrics('a8:' + m8Def.folder, [
                            'a8_' + m8Def.folder + '_d5_walk_0',
                            'a8_' + m8Def.folder + '_d5_idle_0',
                            'a8_' + m8Def.folder + '_d6_idle_0',
                            activeTexKey
                        ]);
                        var m8DirIdleMet = this.getTextureMetrics('a8_' + m8Def.folder + '_d' + m8Dir + '_idle_0') || m8BaseMet;
                        var m8CurMet = activeTexKey ? (this.getTextureMetrics(activeTexKey) || m8DirIdleMet) : m8DirIdleMet;
                        var m8Scale = m8BaseMet ? Math.max(0.88, Math.min(1.18, 68 / m8BaseMet.visH)) : 1.02;
                        if (m8Walking) {
                            var m8CntW = m8Def.walk || 4;
                            var m8Orig = this.getWalkSeqOriginFast('a8:' + m8Def.folder + ':d' + m8Dir, m8wf, function () {
                                var ks = [];
                                for (var m8wi = 0; m8wi < m8CntW; m8wi++) ks.push('a8_' + m8Def.folder + '_d' + m8Dir + '_walk_' + m8wi);
                                return ks;
                            });
                            this.applySpriteOrigin(this.playerSprite, m8Orig.ox, m8Orig.oy, false);
                        } else {
                            var m8UseMet = m8CurMet || m8DirIdleMet;
                            this.applySpriteOrigin(
                                this.playerSprite,
                                m8UseMet ? (m8UseMet.footOriginX != null ? m8UseMet.footOriginX : m8UseMet.originX) : 0.5,
                                m8UseMet ? m8UseMet.originY : 0.85,
                                false
                            );
                        }
                        this.playerSprite.setScale(m8Scale);
                        labelOffset = Math.round((m8BaseMet ? m8BaseMet.visH : 62) * m8Scale) + 10;
                    } else if (app.morph) {
                        // 其餘經典正背面 3 向變身（黑騎士等）
                        var pDir8 = p.dir8 != null ? p.dir8 : 4;
                        var mSpec = resolveMorphDirSpec(app.morph, pDir8, ui.playerLastMorphRight);
                        var sfx3 = mSpec.sfx;
                        var morphFlipX = !!mSpec.flipX;
                        var morphAngle = 0;
                        var useSelfWalk = false;
                        var selfWalkPack = null;
                        var mfc = getMorphFrameCounts(app.morph, sfx3);

                        var actSfx = (sfx3 === 'SW' && !MORPH_FRONT_SW_DEFS[app.morph]) ? (morphFlipX ? '' : '2') : sfx3;
                        var actFc = actSfx === sfx3 ? mfc : getMorphFrameCounts(app.morph, actSfx);

                        if (ui.playerHurtTtl > 0 && !p.moving) {
                            var mhk = 'mrp_' + app.morph + '_' + actSfx + '_hurt_0';
                            if (this.hasTex(mhk)) activeTexKey = mhk;
                            var mwhk = 'mrp_' + app.morph + '_' + actSfx + '_hurt_w_0';
                            if (actFc.hasWeapon && this.hasTex(mwhk)) weaponTexKey = mwhk;
                            morphAngle = (ui.playerRecoilX >= 0 ? 1 : -1) * pHurtBounce * 4;
                        } else if (isSkillCasting) {
                            if (actFc.skill > 0) {
                                var msf = Math.min(actFc.skill - 1, Math.floor(skillProgress * actFc.skill));
                                var msk = 'mrp_' + app.morph + '_' + actSfx + '_sk_' + msf;
                                if (this.hasTex(msk)) activeTexKey = msk;
                                var mwsk = 'mrp_' + app.morph + '_' + actSfx + '_sk_w_' + msf;
                                if (actFc.hasSkillWeapon && this.hasTex(mwsk)) weaponTexKey = mwsk;
                            } else {
                                var mafFb = Math.min(actFc.atk - 1, Math.floor(skillProgress * actFc.atk));
                                var makFb = 'mrp_' + app.morph + '_' + actSfx + '_atk_' + mafFb;
                                if (this.hasTex(makFb)) activeTexKey = makFb;
                                var mwakFb = 'mrp_' + app.morph + '_' + actSfx + '_atk_w_' + mafFb;
                                if (actFc.hasWeapon && this.hasTex(mwakFb)) weaponTexKey = mwakFb;
                            }
                        } else if (ui.playerAttackAnimTtl > 0) {
                            var maf = Math.min(actFc.atk - 1, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * actFc.atk));
                            var mak = 'mrp_' + app.morph + '_' + actSfx + '_atk_' + maf;
                            if (this.hasTex(mak)) activeTexKey = mak;
                            var mwak = 'mrp_' + app.morph + '_' + actSfx + '_atk_w_' + maf;
                            if (actFc.hasWeapon && this.hasTex(mwak)) weaponTexKey = mwak;
                        } else if (p.moving && ui.quality !== 'powersave') {
                            var genKind = (app.morph === '夏洛伯') ? 'spider' : 'biped';
                            var mrpBase = 'mrp_' + app.morph + '_' + sfx3 + '_idle_0';
                            selfWalkPack = this.getOrBuildMonsterWalk('mrp:' + app.morph + ':' + sfx3, mrpBase, genKind);
                            if (selfWalkPack && selfWalkPack.frames && selfWalkPack.frames.length === 4) {
                                useSelfWalk = true;
                                var gmIdx = Math.floor(ui.gridWalkDist * MORPH_WALK_FRAMES_PER_TILE) % 4;
                                activeTexKey = selfWalkPack.frames[gmIdx];
                            }
                        }
                        if (!activeTexKey) {
                            var idleSfx = actSfx;
                            var mRate = p.moving ? 0.0085 : 0.004;
                            var mFrame = ui.quality === 'powersave' ? 0 : (Math.floor(performance.now() * mRate) % actFc.idle);
                            var mik = 'mrp_' + app.morph + '_' + idleSfx + '_idle_' + mFrame;
                            var mwik = 'mrp_' + app.morph + '_' + idleSfx + '_idle_w_' + mFrame;
                            if (!this.hasTex(mik)) {
                                mik = 'mrp_' + app.morph + '_' + idleSfx + '_idle_0';
                                mwik = 'mrp_' + app.morph + '_' + idleSfx + '_idle_w_0';
                            }
                            if (this.hasTex(mik)) activeTexKey = mik;
                            if (actFc.hasWeapon && this.hasTex(mwik) && (!KNIGHT_LEG_MORPHS[app.morph] || this.isWeaponTexAligned(mik, mwik))) {
                                weaponTexKey = mwik;
                            }
                        }
                        var mAppliedAngle = morphFlipX ? -morphAngle : morphAngle;
                        this.playerSprite.setFlipX(morphFlipX).setAngle(mAppliedAngle);
                        if (activeTexKey) this.setSpriteTex(this.playerSprite, activeTexKey);
                        var mPrimaryKey = 'mrp_' + app.morph + '_' + sfx3 + '_idle_0';
                        var mMet = this.hasTex(mPrimaryKey)
                            ? this.getBaseAnchorMetrics('mrp:' + app.morph + ':' + sfx3, [mPrimaryKey])
                            : (activeTexKey ? this.getTextureMetrics(activeTexKey) : null);
                        var mBackKey = 'mrp_' + app.morph + '__idle_0';
                        var mBaseH = this.hasTex(mBackKey)
                            ? this.getBaseAnchorMetrics('mrp:' + app.morph, [mBackKey])
                            : (this.hasTex('mrp_' + app.morph + '_F_idle_0')
                                ? this.getTextureMetrics('mrp_' + app.morph + '_F_idle_0')
                                : mMet);
                        var mActMet = (!useSelfWalk && activeTexKey && (isSkillCasting || ui.playerAttackAnimTtl > 0 || (ui.playerHurtTtl > 0 && !p.moving)))
                            ? (this.getTextureMetrics(activeTexKey) || mMet)
                            : mMet;
                        var mScale = mBaseH ? Math.max(0.88, Math.min(1.22, 74 / mBaseH.visH)) : 1.08;
                        wpnOx = useSelfWalk
                            ? selfWalkPack.ox
                            : (mActMet && mActMet.footOriginX != null
                                ? mActMet.footOriginX
                                : (mActMet ? mActMet.originX : 0.5));
                        wpnOy = useSelfWalk ? selfWalkPack.oy : (mActMet ? mActMet.originY : 0.72);
                        wpnScale = mScale;
                        wpnAngle = mAppliedAngle;
                        wpnFlipX = morphFlipX;
                        this.applySpriteOrigin(this.playerSprite, wpnOx, wpnOy, morphFlipX);
                        this.playerSprite.setScale(mScale, mScale * mBreathScale);
                        labelOffset = Math.round((mBaseH ? mBaseH.visH : 62) * mScale) + 10;
                    } else {
                        // 原版 16 職業 × 全武器 8 方向逐幀精靈（受擊 > 舉手施法 skill_0..N > 普攻 > 移動邁步 > 待機）
                        var pScale = ui.quality === 'hd2d' ? 1.12 : 0.96;
                        var clsHurtAngle = 0;
                        var av = app.avatar || '王子';
                        var wk = app.wpnKey || 'sword1';
                        var isClsWalking = false;
                        if (ui.playerHurtTtl > 0) {
                            var chk = 'cls_' + av + '_' + wk + '_hurt_' + p.dir8;
                            if (this.hasTex(chk)) activeTexKey = chk;
                            clsHurtAngle = (ui.playerRecoilX >= 0 ? 1 : -1) * pHurtBounce * 5;
                        } else if (isSkillCasting) {
                            var clsSkCnt = getClassSkillFrameCount(av, p.dir8);
                            var clsSkIdx = Math.min(clsSkCnt - 1, Math.floor(skillProgress * clsSkCnt));
                            var csk = 'cls_sk_' + av + '_' + p.dir8 + '_' + clsSkIdx;
                            if (this.hasTex(csk)) activeTexKey = csk;
                        } else if (ui.playerAttackAnimTtl > 0) {
                            var af = Math.min(3, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * 4));
                            var ak = 'cls_' + av + '_' + wk + '_atk_' + p.dir8 + '_' + af;
                            if (this.hasTex(ak)) activeTexKey = ak;
                        } else if (p.moving) {
                            isClsWalking = true;
                            var wkKey = 'cls_' + av + '_' + wk + '_walk_' + p.dir8 + '_' + walkStepIdx;
                            if (this.hasTex(wkKey)) activeTexKey = wkKey;
                        } else {
                            var ik = 'cls_' + av + '_' + wk + '_idle_' + p.dir8;
                            if (this.hasTex(ik)) activeTexKey = ik;
                        }
                        this.playerSprite.setFlipX(false).setAngle(clsHurtAngle);
                        if (activeTexKey) this.setSpriteTex(this.playerSprite, activeTexKey);
                        var cMet = this.getBaseAnchorMetrics('cls:' + av + ':' + wk, [
                            'cls_' + av + '_' + wk + '_idle_4',
                            'cls_' + av + '_' + wk + '_idle_5',
                            'cls_' + av + '_' + wk + '_idle_0',
                            activeTexKey
                        ]);
                        var clsIdleAnchor = this.getClassIdleAnchor(av, wk, p.dir8);
                        var curClsMet = activeTexKey ? this.getTextureMetrics(activeTexKey) : null;
                        if (isClsWalking) {
                            var clsOrig = this.getWalkSeqOriginFast('cls:' + av + ':' + wk + ':d' + p.dir8, walkStepIdx, function () {
                                var ks = [];
                                for (var cwi = 0; cwi < 4; cwi++) {
                                    ks.push('cls_' + av + '_' + wk + '_walk_' + p.dir8 + '_' + cwi);
                                }
                                return ks;
                            });
                            this.applySpriteOrigin(this.playerSprite, clsOrig.ox, clsOrig.oy, false);
                        } else if ((isSkillCasting || ui.playerAttackAnimTtl > 0 || ui.playerHurtTtl > 0) && curClsMet) {
                            var actClsOx = curClsMet.footOriginX != null ? curClsMet.footOriginX : curClsMet.originX;
                            var actClsOy = (clsIdleAnchor && curClsMet.visH > clsIdleAnchor.visH + 8)
                                ? Math.max(0.40, Math.min(0.98, Math.min(curClsMet.maxY + 1, curClsMet.minY + clsIdleAnchor.visH) / curClsMet.height))
                                : curClsMet.originY;
                            this.applySpriteOrigin(this.playerSprite, actClsOx, actClsOy, false);
                        } else {
                            this.applySpriteOrigin(
                                this.playerSprite,
                                clsIdleAnchor ? clsIdleAnchor.ox : (cMet ? cMet.originX : 0.5),
                                clsIdleAnchor ? clsIdleAnchor.oy : (cMet ? cMet.originY : 0.72),
                                false
                            );
                        }
                        var cBreath = (isSkillCasting || ui.playerAttackAnimTtl > 0 || ui.playerHurtTtl > 0 || p.moving || ui.quality === 'powersave') ? pScale : (pScale + Math.sin(performance.now() * 0.004) * 0.012);
                        this.playerSprite.setScale(pScale, cBreath);
                        labelOffset = Math.round((clsIdleAnchor ? clsIdleAnchor.visH : (cMet ? cMet.visH : 62)) * pScale) + 10;
                    }
                    if (this.playerSprite.setTint && this.playerSprite.clearTint) {
                        this.playerSprite.clearTint();
                    }
                }

                this.playerSprite.setPosition(pos.x + lungeX + pRecoilX, pos.y + bobY + pRecoilY).setDepth(depth).setAlpha(p.dead ? 0.35 : 1);
                if (!p.dead && p.stunUntil > engine.state.simTimeSec && this.playerSprite.setTint) this.playerSprite.setTint(0xa5b4fc); // 暈眩／麻痺
                if (this.playerWeaponSprite) {
                    if (weaponTexKey && this.hasTex(weaponTexKey)) {
                        this.setSpriteTex(this.playerWeaponSprite, weaponTexKey);
                        this.playerWeaponSprite
                            .setScale(wpnScale, wpnScale * (mBreathScale || 1.0))
                            .setAngle(wpnAngle)
                            .setFlipX(wpnFlipX)
                            .setPosition(pos.x + lungeX + pRecoilX, pos.y + bobY + pRecoilY)
                            .setDepth(depth + 0.02)
                            .setAlpha(p.dead ? 0.35 : 1)
                            .setVisible(true);
                        this.applySpriteOrigin(this.playerWeaponSprite, wpnOx, wpnOy, wpnFlipX);
                        if (this.playerWeaponSprite.clearTint) this.playerWeaponSprite.clearTint();
                    } else {
                        this.playerWeaponSprite.setVisible(false);
                    }
                }
                // 名牌與血條永遠浮於樹冠與石牆上方（480000 層）
                this.playerLabel.setPosition(pos.x, pos.y - labelOffset).setDepth(480000 + Math.round(pos.y));

                var activeMobPositions = [];
                for (var am = 0; am < engine.state.mobs.length; am++) {
                    var mobEnt = engine.state.mobs[am];
                    if (mobEnt.state === combatApi.MOB_STATES.DEAD) continue;
                    var isActiveMob = mobEnt.uid === engine.state.targetMobUid
                        || mobEnt.state === combatApi.MOB_STATES.CHASE
                        || mobEnt.state === combatApi.MOB_STATES.ATTACK
                        || Math.hypot(mobEnt.u - gp.u, mobEnt.v - gp.v) < 8.5;
                    if (isActiveMob) {
                        var mGp = this.getRenderGridPos(mobEnt, interpAlpha);
                        var mPos = iso.gridToWorld(mGp.u, mGp.v, originX, originY);
                        activeMobPositions.push({ u: mGp.u, v: mGp.v, y: mPos.y });
                    }
                }
                var compListOcc = engine.state.companions || [];
                for (var ac = 0; ac < compListOcc.length; ac++) {
                    var compEnt = compListOcc[ac];
                    if (!compEnt || compEnt.downed) continue;
                    var cGp = this.getRenderGridPos(compEnt, interpAlpha);
                    var cPos = iso.gridToWorld(cGp.u, cGp.v, originX, originY);
                    activeMobPositions.push({ u: cGp.u, v: cGp.v, y: cPos.y });
                }
                for (var i = 0; i < this.occluders.length; i++) {
                    var oc = this.occluders[i];
                    if (!oc.obj || !oc.obj.visible) continue;
                    var behindAny = (oc.footY > pos.y) && Math.abs(oc.u - gp.u) < 1.8 && Math.abs(oc.v - gp.v) < 1.8;
                    if (!behindAny) {
                        for (var ai = 0; ai < activeMobPositions.length; ai++) {
                            var mp = activeMobPositions[ai];
                            if (oc.footY > mp.y && Math.abs(oc.u - mp.u) < 1.5 && Math.abs(oc.v - mp.v) < 1.5) {
                                behindAny = true;
                                break;
                            }
                        }
                    }
                    oc.obj.setAlpha(behindAny ? 0.42 : 1.0);
                }
            },

            syncMobVisuals: function (time, dtSec, interpAlpha) {
                var tNow = time * 0.003;
                var isPowerSave = ui.quality === 'powersave';
                var lockedPos = null;
                var lockedHeadOff = 58;
                var playerGp = this.getRenderGridPos(engine.player, interpAlpha);
                var playerWorldPos = iso.gridToWorld(playerGp.u, playerGp.v, originX, originY);

                for (var i = 0; i < engine.state.mobs.length; i++) {
                    var m = engine.state.mobs[i];
                    var vis = this.mobVisuals.get(m.uid) || this.createMobVisual(m);
                    if (!vis) continue;
                    var alive = m.state !== combatApi.MOB_STATES.DEAD;
                    var isLocked = alive && engine.state.targetMobUid === m.uid;
                    var isHovered = alive && ui.hoverMobUid === m.uid;
                    vis.sprite.setVisible(alive);
                    vis.shadow.setVisible(alive && !isPowerSave);
                    if (vis.auraRing) vis.auraRing.setVisible(alive && !isPowerSave);
                    vis.hpBg.setVisible(alive);
                    vis.hpFill.setVisible(alive);
                    vis.label.setVisible(alive);
                    vis.ring.setVisible(isLocked);
                    if (vis.hoverRing) vis.hoverRing.setVisible(isHovered && !isLocked);
                    vis.preciseRing.setVisible(alive && m.preciseUntil > 0);
                    if (!alive) {
                        vis.prevWorldX = null;
                        vis.prevWorldY = null;
                        vis.prevGridU = null;
                        vis.prevGridV = null;
                        vis.movingGraceTtl = 0;
                        continue;
                    }

                    var gp = this.getRenderGridPos(m, interpAlpha);
                    var pos = iso.gridToWorld(gp.u, gp.v, originX, originY);
                    var movedPx = (vis.prevWorldX != null) ? Math.hypot(pos.x - vis.prevWorldX, pos.y - vis.prevWorldY) : 0;
                    vis.prevWorldX = pos.x;
                    vis.prevWorldY = pos.y;
                    var dGrid = (vis.prevGridU != null) ? Math.hypot(gp.u - vis.prevGridU, gp.v - vis.prevGridV) : 0;
                    vis.prevGridU = gp.u;
                    vis.prevGridV = gp.v;
                    if (dGrid > 0.0003 && dGrid < 1.5) {
                        vis.gridWalkDist += dGrid;
                        vis.movingGraceTtl = 0.12;
                    } else if (movedPx > 0.15) {
                        vis.walkDistAccum += movedPx / 36;
                        vis.movingGraceTtl = 0.12;
                    } else if (vis.movingGraceTtl > 0) {
                        vis.movingGraceTtl = Math.max(0, vis.movingGraceTtl - dtSec);
                    }
                    var depth = iso.depthKey(pos.y, 2, 100 + i);
                    vis.shadow.setPosition(pos.x, pos.y + 2).setDepth(depth - 0.5);
                    if (vis.auraRing && !isPowerSave) {
                        var auWave = Math.sin(time * 0.0032);
                        vis.auraRing.setPosition(pos.x, pos.y + 2)
                            .setDepth(depth - 0.55)
                            .setScale(0.92 + auWave * 0.06, 0.92 + auWave * 0.06)
                            .setAlpha(0.36 + auWave * 0.08);
                    }
                    if (vis.hoverRing) {
                        var hPulse = 1 + Math.sin(time * 0.008) * 0.08;
                        vis.hoverRing.setPosition(pos.x, pos.y + 2).setScale(hPulse).setDepth(depth - 0.45);
                    }
                    if (isLocked) {
                        var rPulse = 1 + Math.sin(time * 0.007) * 0.06;
                        vis.ring.setPosition(pos.x, pos.y + 2).setScale(rPulse).setDepth(depth - 0.4);
                    } else {
                        vis.ring.setPosition(pos.x, pos.y + 2).setDepth(depth - 0.4);
                    }
                    vis.preciseRing.setPosition(pos.x, pos.y + 2).setDepth(depth - 0.35);

                    var lungeY = 0;
                    var headOffset = 58;

                    if (vis.atkAnimTtl > 0) vis.atkAnimTtl = Math.max(0, vis.atkAnimTtl - dtSec);
                    if (vis.hurtAnimTtl > 0) vis.hurtAnimTtl = Math.max(0, vis.hurtAnimTtl - dtSec);

                    var isMobMoving = vis.movingGraceTtl > 0 && vis.atkAnimTtl <= 0.08 && vis.hurtAnimTtl <= 0;
                    var mHurtRatio = vis.hurtAnimTtl > 0 ? Math.min(1, vis.hurtAnimTtl / 0.22) : 0;
                    var mHurtBounce = mHurtRatio > 0 ? Math.sin(mHurtRatio * Math.PI) : 0;
                    var mRecoilX = mHurtBounce > 0 ? (vis.recoilX * mHurtBounce + (mHurtRatio > 0.55 ? Math.sin(time * 0.12 + i) * 1.8 : 0)) : 0;
                    var mRecoilY = mHurtBounce > 0 ? (vis.recoilY * mHurtBounce) : 0;

                    var wantRight = !!vis.lastWantRight;
                    var isEngaged = (m.state === combatApi.MOB_STATES.CHASE || m.state === combatApi.MOB_STATES.ATTACK || vis.atkAnimTtl > 0 || vis.hurtAnimTtl > 0);
                    if (isEngaged) {
                        var dxToP = playerWorldPos.x - pos.x;
                        if (Math.abs(dxToP) > 1) wantRight = dxToP > 0;
                    } else {
                        if (m.dir8 === 2 || m.dir8 === 3 || m.dir8 === 4) wantRight = true;
                        else if (m.dir8 === 0 || m.dir8 === 6 || m.dir8 === 7) wantRight = false;
                    }
                    vis.lastWantRight = wantRight;

                    var faceDir8 = isEngaged ? iso.screenVecToDir8(playerWorldPos.x - pos.x, playerWorldPos.y - pos.y) : (m.dir8 != null ? m.dir8 : 5);
                    var mobAtkDur = vis.atkAnimDur || 0.28;

                    if (vis.sprite.setTexture) {
                        if (AUTHENTIC_SPR_8DIR_DEFS[m.name]) {
                            // 原廠《天堂》Sprite.pak 真 8 向怪物（石頭高崙／骷髏弓箭手／夏洛伯，零人工切腿與合成步態）
                            var sDef8 = AUTHENTIC_SPR_8DIR_DEFS[m.name];
                            var s8Dir = isMobMoving ? (m.dir8 != null ? m.dir8 : faceDir8) : faceDir8;
                            var s8TexKey = null;
                            if (vis.atkAnimTtl > 0.06) {
                                var s8aCnt = sDef8.atk || 4;
                                var s8aIdx = Math.min(s8aCnt - 1, Math.floor((1 - vis.atkAnimTtl / mobAtkDur) * s8aCnt));
                                var s8aKey = sDef8.prefix + '_d' + faceDir8 + '_atk_' + s8aIdx;
                                if (this.hasTex(s8aKey)) s8TexKey = s8aKey;
                            } else if (vis.hurtAnimTtl > 0) {
                                var s8hCnt = Math.max(1, sDef8.hurt || 1);
                                var s8hIdx = Math.min(s8hCnt - 1, Math.floor((1 - Math.min(1, vis.hurtAnimTtl / 0.22)) * s8hCnt));
                                var s8hKey = sDef8.prefix + '_d' + faceDir8 + '_hurt_' + s8hIdx;
                                if (this.hasTex(s8hKey)) s8TexKey = s8hKey;
                            } else if (isMobMoving) {
                                var s8wCnt = sDef8.walk || 4;
                                var s8Cad = (m.name === '夏洛伯') ? (MOB_WALK_FRAMES_PER_TILE * 1.35) : MOB_WALK_FRAMES_PER_TILE;
                                var s8wIdx = Math.floor(vis.gridWalkDist * s8Cad) % s8wCnt;
                                var s8wKey = sDef8.prefix + '_d' + s8Dir + '_walk_' + s8wIdx;
                                if (this.hasTex(s8wKey)) s8TexKey = s8wKey;
                            } else {
                                var s8iCnt = sDef8.idle || 2;
                                var s8iIdx = isPowerSave ? 0 : (Math.floor((time * 0.0048) + m.phase) % s8iCnt);
                                var s8iKey = sDef8.prefix + '_d' + s8Dir + '_idle_' + s8iIdx;
                                if (this.hasTex(s8iKey)) s8TexKey = s8iKey;
                            }
                            if (!s8TexKey) {
                                var s8Fb = sDef8.prefix + '_d' + s8Dir + '_idle_0';
                                if (this.hasTex(s8Fb)) s8TexKey = s8Fb;
                            }
                            vis.sprite.setFlipX(false);
                            if (s8TexKey) this.setSpriteTex(vis.sprite, s8TexKey);
                            var s8Met = s8TexKey ? this.getTextureMetrics(s8TexKey) : null;
                            this.applySpriteOrigin(vis.sprite, s8Met ? s8Met.originX : 0.5, s8Met ? s8Met.originY : 0.85, false);
                            var s8Scale = ui.quality === 'hd2d' ? (m.role === 'boss' ? 1.22 : (m.role === 'elite' ? 1.12 : 1.04)) : (m.role === 'boss' ? 1.06 : (m.role === 'elite' ? 0.96 : 0.88));
                            vis.sprite.setScale(s8Scale);
                            vis.sprite.setAngle(mHurtBounce > 0 ? ((vis.recoilX >= 0 ? 1 : -1) * mHurtBounce * 6) : 0);
                            var s8IdleMet = this.getTextureMetrics(sDef8.prefix + '_d' + s8Dir + '_idle_0') || s8Met;
                            headOffset = Math.round((s8IdleMet ? s8IdleMet.visH : 58) * s8Scale) + 10;
                        } else if (ANIM_8DIR_DEFS[m.name]) {
                            // 原版 8 方向手繪走路／攻擊／受擊怪物（妖魔＝甘地妖魔、妖魔弓箭手＝妖魔巡守、骷髏＝骷髏召喚物）
                            var mDef8 = ANIM_8DIR_DEFS[m.name];
                            var useDir8 = isMobMoving ? (m.dir8 != null ? m.dir8 : faceDir8) : faceDir8;
                            var m8TexKey = null;
                            if (vis.atkAnimTtl > 0.06) {
                                var a8Cnt = mDef8.atk || 4;
                                var a8Idx = Math.min(a8Cnt - 1, Math.floor((1 - vis.atkAnimTtl / mobAtkDur) * a8Cnt));
                                var a8Key = 'a8_' + mDef8.folder + '_d' + faceDir8 + '_atk_' + a8Idx;
                                if (this.hasTex(a8Key)) m8TexKey = a8Key;
                            } else if (vis.hurtAnimTtl > 0) {
                                var h8Key = 'a8_' + mDef8.folder + '_d' + faceDir8 + '_hurt_0';
                                if (this.hasTex(h8Key)) m8TexKey = h8Key;
                            } else if (isMobMoving) {
                                var w8Cnt = mDef8.walk || 4;
                                var w8Idx = Math.floor(vis.gridWalkDist * MOB_WALK_FRAMES_PER_TILE) % w8Cnt;
                                var w8Key = 'a8_' + mDef8.folder + '_d' + useDir8 + '_walk_' + w8Idx;
                                if (this.hasTex(w8Key)) m8TexKey = w8Key;
                            } else {
                                var i8Cnt = mDef8.idle || 3;
                                var i8Idx = isPowerSave ? 0 : (Math.floor((time * 0.0045) + m.phase) % i8Cnt);
                                var i8Key = 'a8_' + mDef8.folder + '_d' + useDir8 + '_idle_' + i8Idx;
                                if (this.hasTex(i8Key)) m8TexKey = i8Key;
                            }
                            if (!m8TexKey) {
                                var fb8Key = 'a8_' + mDef8.folder + '_d' + useDir8 + '_idle_0';
                                if (this.hasTex(fb8Key)) m8TexKey = fb8Key;
                            }
                            vis.sprite.setFlipX(false);
                            if (m8TexKey) this.setSpriteTex(vis.sprite, m8TexKey);
                            var m8DirIdleMet = this.getTextureMetrics('a8_' + mDef8.folder + '_d' + useDir8 + '_idle_0');
                            var m8BaseMet = this.getBaseAnchorMetrics('mob8:' + mDef8.folder, [
                                'a8_' + mDef8.folder + '_d5_walk_0',
                                'a8_' + mDef8.folder + '_d5_idle_0',
                                'a8_' + mDef8.folder + '_d6_idle_0',
                                m8TexKey
                            ]);
                            var m8CurMet = m8TexKey ? (this.getTextureMetrics(m8TexKey) || m8DirIdleMet) : (m8DirIdleMet || m8BaseMet);
                            if (isMobMoving) {
                                var m8WCnt = mDef8.walk || 4;
                                var m8Orig = this.getWalkSeqOriginFast('mob8:' + mDef8.folder + ':d' + useDir8, w8Idx, function () {
                                    var ks = [];
                                    for (var m8wi = 0; m8wi < m8WCnt; m8wi++) ks.push('a8_' + mDef8.folder + '_d' + useDir8 + '_walk_' + m8wi);
                                    return ks;
                                });
                                this.applySpriteOrigin(vis.sprite, m8Orig.ox, m8Orig.oy, false);
                            } else {
                                var refMet = m8CurMet || m8DirIdleMet || m8BaseMet;
                                this.applySpriteOrigin(
                                    vis.sprite,
                                    refMet ? (refMet.footOriginX != null ? refMet.footOriginX : refMet.originX) : 0.5,
                                    refMet ? refMet.originY : 0.85,
                                    false
                                );
                            }
                            var m8Scale = ui.quality === 'hd2d' ? 1.02 : 0.86;
                            vis.sprite.setScale(m8Scale);
                            vis.sprite.setAngle(mHurtBounce > 0 ? ((vis.recoilX >= 0 ? 1 : -1) * mHurtBounce * 6) : 0);
                            headOffset = Math.round((m8BaseMet ? m8BaseMet.visH : 54) * m8Scale) + 10;
                        } else {
                            // 單向原版經典怪（石頭高崙／骷髏弓箭手／夏洛伯）：v1.1.0 真實 4 幀跨步・擺臂・八足交替爬行（杜絕冰壺漂移，0px 跳動）
                            var mobTexKey = null;
                            var useMobSynthWalk = false;
                            var mobWalkPack = null;
                            var sFlipX = MOB_SYMMETRIC[m.name] ? false : (wantRight !== !!MOB_CLASSIC_NATIVE_RIGHT[m.name]);
                            var sDef = MOB_SINGLE_DIR_DEFS[m.name] || { idle: 3, atk: MOB_ATK_FRAME_COUNTS[m.name] || 4 };
                            vis.sprite.setFlipX(sFlipX);
                            if (vis.atkAnimTtl > 0.06) {
                                var atkCnt = sDef.atk || 4;
                                var maf = Math.min(atkCnt - 1, Math.floor((1 - vis.atkAnimTtl / mobAtkDur) * atkCnt));
                                var mak = 'mob_' + m.name + '_atk_' + maf;
                                if (this.hasTex(mak)) mobTexKey = mak;
                            } else if (vis.hurtAnimTtl > 0 && this.hasTex('mob_' + m.name + '_hurt_0')) {
                                mobTexKey = 'mob_' + m.name + '_hurt_0';
                            } else if (isMobMoving && !isPowerSave) {
                                var mWalkKind = (m.name === '石頭高崙') ? 'golem' : ((m.name === '夏洛伯') ? 'spider' : 'biped');
                                mobWalkPack = this.getOrBuildMonsterWalk('mob:' + m.name, 'mob_' + m.name + '_idle_0', mWalkKind);
                                if (mobWalkPack && mobWalkPack.frames && mobWalkPack.frames.length === 4) {
                                    useMobSynthWalk = true;
                                    var mobCadence = (m.name === '夏洛伯') ? MOB_WALK_FRAMES_PER_TILE * 1.75 : MOB_WALK_FRAMES_PER_TILE;
                                    var mwIdx = Math.floor(vis.gridWalkDist * mobCadence) % 4;
                                    mobTexKey = mobWalkPack.frames[mwIdx];
                                }
                            }
                            if (!mobTexKey) {
                                var idleCnt = sDef.idle || 3;
                                var idleIdx = isPowerSave ? 0 : (Math.floor((time * 0.0045) + m.phase) % idleCnt);
                                var mik = 'mob_' + m.name + '_idle_' + idleIdx;
                                if (this.hasTex(mik)) mobTexKey = mik;
                                else if (this.hasTex('mob_' + m.name + '_idle_0')) mobTexKey = 'mob_' + m.name + '_idle_0';
                            }
                            if (mobTexKey) this.setSpriteTex(vis.sprite, mobTexKey);
                            var mobMet = this.getBaseAnchorMetrics('mob:' + m.name, ['mob_' + m.name + '_idle_0', mobTexKey]);
                            if (useMobSynthWalk && mobWalkPack) {
                                this.applySpriteOrigin(vis.sprite, mobWalkPack.ox, mobWalkPack.oy, sFlipX);
                            } else {
                                var curMobMet = mobTexKey ? (this.getTextureMetrics(mobTexKey) || mobMet) : mobMet;
                                this.applySpriteOrigin(
                                    vis.sprite,
                                    curMobMet ? (curMobMet.footOriginX != null ? curMobMet.footOriginX : curMobMet.originX) : 0.5,
                                    curMobMet ? curMobMet.originY : 0.85,
                                    sFlipX
                                );
                            }
                            var baseScale = ui.quality === 'hd2d' ? (m.role === 'elite' ? 1.12 : 1.02) : (m.role === 'elite' ? 0.94 : 0.84);
                            vis.sprite.setScale(baseScale);
                            vis.sprite.setAngle(mHurtBounce > 0 ? ((vis.recoilX >= 0 ? 1 : -1) * mHurtBounce * 6) : 0);
                            headOffset = Math.round((mobMet ? mobMet.visH : 54) * baseScale) + 10;
                        }
                        if (vis.sprite.setTint && vis.sprite.clearTint) {
                            if (m.isPhantom) vis.sprite.setTint(mHurtRatio > 0.45 ? 0xe0f7ff : 0x9be7ff); // 長老幻影受擊時仍保持淡青
                            else if (mHurtRatio > 0.72) vis.sprite.setTint(0xffffff);
                            else if (mHurtRatio > 0.45) vis.sprite.setTint(0xffd8d8);
                            else if (m.staggerUntil > engine.state.simTimeSec) vis.sprite.setTint(0xfde68a); // 長老破綻
                            else if (m.guardUntil > engine.state.simTimeSec) vis.sprite.setTint(0xbfdbfe); // 克特架勢
                            else if (isHovered) vis.sprite.setTint(0xfff1c9);
                            else vis.sprite.clearTint();
                        }
                        if (m.isPhantom && vis.sprite.setAlpha) vis.sprite.setAlpha(0.72);
                    }

                    vis.lastHeadOffset = headOffset;
                    vis.sprite.setPosition(pos.x + mRecoilX, pos.y + lungeY + mRecoilY).setDepth(depth);
                    var ratio = Math.max(0, Math.min(1, m.hp / Math.max(1, m.maxHp)));
                    // 血條與名稱永遠浮在樹冠上方，避免被樹木遮擋
                    var uiDepth = 480000 + Math.round(pos.y);
                    if (vis._lastLocked !== isLocked) {
                        vis._lastLocked = isLocked;
                        vis.hpBg.setStrokeStyle(isLocked ? 1.5 : 1, isLocked ? 0xf87171 : 0x334155, isLocked ? 1 : 0.9);
                    }
                    vis.hpBg.setPosition(pos.x, pos.y - headOffset).setDepth(uiDepth);
                    vis.hpFill.setPosition(pos.x - (m.role === 'boss' ? 27 : 20), pos.y - headOffset).setScale(ratio, 1).setDepth(uiDepth + 0.05);
                    vis.label.setPosition(pos.x, pos.y - headOffset - 6).setDepth(uiDepth + 0.1);
                    if (isLocked) {
                        lockedPos = pos;
                        lockedHeadOff = headOffset;
                    }
                }
                if (this.targetArrow) {
                    if (lockedPos) {
                        var bobArr = Math.sin(time * 0.01) * 3;
                        this.targetArrow.setPosition(lockedPos.x, lockedPos.y - lockedHeadOff - 22 + bobArr).setVisible(true);
                    } else {
                        this.targetArrow.setVisible(false);
                    }
                }
            },

            update: function (time, deltaMs) {
                var realDtMs = deltaMs;
                if (ui.lastFrameTime > 0) {
                    var rawDt = time - ui.lastFrameTime;
                    if (rawDt > 0 && rawDt < 2000) {
                        realDtMs = Math.min(rawDt, 250);
                        ui.frameIntervals.push(rawDt);
                        if (ui.frameIntervals.length > 180) ui.frameIntervals.shift();
                    }
                }
                ui.lastFrameTime = time;

                var dtSec = Math.min(realDtMs, 100) / 1000;
                var typing = isTypingElement(document.activeElement);

                if (!typing) {
                    if (PhaserLib.Input.Keyboard.JustDown(this.keys.ESC)) {
                        if (exitModalEl && exitModalEl.style.display === 'flex') {
                            closeExitModal();
                        } else if (bossHallModalEl && bossHallModalEl.style.display === 'flex') {
                            bossHallModalEl.style.display = 'none';
                            reshowDefeatReportIfDead();
                        } else if (battleReportModalEl && battleReportModalEl.style.display === 'flex') {
                            if (!isDeadInBossHall()) battleReportModalEl.style.display = 'none';
                        } else {
                            ui.mouseHoldMove = false;
                            engine.dispatchCommand({ type: 'cancel' });
                            syncHud();
                        }
                    }
                    if (PhaserLib.Input.Keyboard.JustDown(this.keys.TAB)) {
                        var cyc = engine.dispatchCommand({ type: 'cycle_target' });
                        if (cyc.ok) showToast('鎖定：' + cyc.mobName, '#fca5a5');
                        else showToast('附近沒有可鎖定怪物', '#fbbf24');
                        syncHud();
                    }
                    if (PhaserLib.Input.Keyboard.JustDown(this.keys.SPACE) && !engine.player.dead) {
                        if (!engine.state.targetMobUid) {
                            var cyc2 = engine.dispatchCommand({ type: 'cycle_target', maxDist: 12 });
                            if (!cyc2.ok) showToast('附近沒有可攻擊怪物', '#fbbf24');
                        }
                        if (engine.state.targetMobUid) {
                            if (!engine.state.autoAttack) engine.dispatchCommand({ type: 'use_hotbar', slot: 1 });
                            engine.dispatchCommand({ type: 'select_mob', mobUid: engine.state.targetMobUid });
                        }
                        syncHud();
                    }

                    var kbDx = 0, kbDy = 0;
                    if (this.keys.W.isDown || this.keys.UP.isDown) kbDy -= 1;
                    if (this.keys.S.isDown || this.keys.DOWN.isDown) kbDy += 1;
                    if (this.keys.A.isDown || this.keys.LEFT.isDown) kbDx -= 1;
                    if (this.keys.D.isDown || this.keys.RIGHT.isDown) kbDx += 1;
                    var vecKey = kbDx + ',' + kbDy;
                    if (vecKey !== ui.lastKbVecKey) {
                        ui.lastKbVecKey = vecKey;
                        var mvRes = engine.dispatchCommand({ type: 'set_move_vec', dx: kbDx, dy: kbDy });
                        if (mvRes && mvRes.autoCombatDisabled) showToast('已切換為手動走位', '#fbbf24');
                    }
                    if (kbDx !== 0 || kbDy !== 0) ui.mouseHoldMove = false;
                } else if (ui.lastKbVecKey !== '0,0') {
                    ui.lastKbVecKey = '0,0';
                    engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });
                }

                // 按住左鍵超過 160ms 進入天堂連續跟游標移動（使用連續向量 set_move_vec，不走離散格心重算）
                if (ui.mouseHoldMove) {
                    if (!this.input.activePointer.leftButtonDown() || engine.player.dead) {
                        if (ui.mouseHoldActive) engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });
                        ui.mouseHoldMove = false;
                        ui.mouseHoldActive = false;
                    } else if (ui.mouseHoldActive || (performance.now() - ui.mouseDownTime >= 160)) {
                        ui.mouseHoldActive = true;
                        var hwp = this.cameras.main.getWorldPoint(this.input.activePointer.x, this.input.activePointer.y);
                        var curAlpha = engine.getInterpAlpha ? engine.getInterpAlpha() : 1;
                        var curGp = this.getRenderGridPos(engine.player, curAlpha);
                        var pWorld = iso.gridToWorld(curGp.u, curGp.v, originX, originY);
                        var vdx = hwp.x - pWorld.x;
                        var vdy = hwp.y - pWorld.y;
                        if (Math.hypot(vdx, vdy) > 16) {
                            engine.dispatchCommand({ type: 'set_move_vec', dx: vdx, dy: vdy });
                        } else {
                            engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });
                        }
                    }
                }

                engine.advance(realDtMs);
                this.consumeCombatEvents();

                if (ui.portalCooldownSec > 0) {
                    ui.portalCooldownSec = Math.max(0, ui.portalCooldownSec - dtSec);
                } else if (!engine.player.dead) {
                    var portalsList = Array.isArray(mapData.portals) && mapData.portals.length
                        ? mapData.portals
                        : (mapData.dungeonPortal ? [mapData.dungeonPortal] : []);
                    for (var pi3 = 0; pi3 < portalsList.length; pi3++) {
                        var dpInfo = portalsList[pi3];
                        if (Math.hypot(engine.player.u - (dpInfo.u + 0.5), engine.player.v - (dpInfo.v + 0.5)) < 0.72) {
                            if (dpInfo.targetMapId === 'talking_island_dungeon_1f' || dpInfo.targetMapId === 'talking_island_dungeon_2f') {
                                ui.portalCooldownSec = 3.0;
                                ui.mouseHoldMove = false;
                                ui.mouseHoldActive = false;
                                engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });
                                if (engine.state && Array.isArray(engine.state.path)) engine.state.path.length = 0;
                                openBossHallModal();
                                showToast('傳送門已導向 BOSS 討伐殿堂！', '#fde68a');
                                return;
                            }
                            switchMap(dpInfo.targetMapId, null, dpInfo.spawnU, dpInfo.spawnV);
                            return;
                        }
                    }
                }

                var interpAlpha = engine.getInterpAlpha ? engine.getInterpAlpha() : 1;
                this.syncPlayerVisual(dtSec, interpAlpha);
                if (this.syncCompanionVisuals) this.syncCompanionVisuals(time, dtSec, interpAlpha);
                this.syncMobVisuals(time, dtSec, interpAlpha);

                var pgp = this.getRenderGridPos(engine.player, interpAlpha);
                if (ui.lockOpeningFocus) {
                    var movedFromSpawn = !!(mapData && mapData.spawnPoint && Math.hypot(pgp.u - mapData.spawnPoint.u, pgp.v - mapData.spawnPoint.v) > 0.25);
                    var manualMove = !!((engine.state.path && engine.state.path.length > 0) || ui.mouseHoldActive);
                    if (movedFromSpawn || manualMove) ui.lockOpeningFocus = false;
                } else if (ui.openingCamBlend > 0) {
                    ui.openingCamBlend = Math.max(0, ui.openingCamBlend - dtSec * 2.2);
                }
                var targetPos = computeOpeningCamFocus(pgp.u, pgp.v);
                this.centerCameraSafely(targetPos.x, targetPos.y);

                if (this.portalLabels && this.portalLabels.length) {
                    var hideFarPortalLabel = !!(mapData && mapData.isBossHall);
                    for (var pli = 0; pli < this.portalLabels.length; pli++) {
                        var plItem = this.portalLabels[pli];
                        if (!plItem || !plItem.obj) continue;
                        var showPl = !hideFarPortalLabel || (Math.hypot(pgp.u - plItem.u, pgp.v - plItem.v) <= 6.5);
                        if (plItem.obj.visible !== showPl) plItem.obj.setVisible(showPl);
                    }
                }

                if (this.renderArenaAtmosphere) this.renderArenaAtmosphere(time, dtSec);
                this.renderOverlaysAndVfx(dtSec);

                if (Math.floor(time / 200) !== this._lastHudBucket) {
                    this._lastHudBucket = Math.floor(time / 200);
                    syncHud();
                    renderMinimap();
                    if (ui.frameIntervals.length >= 10 && root.MOD_DIAG && root.MOD_DIAG.computePercentiles) {
                        var stPerf = root.MOD_DIAG.computePercentiles(ui.frameIntervals);
                        ui.perf = { fps: stPerf.mean > 0 ? +(1000 / stPerf.mean).toFixed(1) : 0, p50: stPerf.p50, p95: stPerf.p95 };
                    }
                    if (devConsole) {
                        devConsole.update({
                            map: mapData, player: engine.player, path: engine.state.path,
                            mobs: engine.state.mobs, zoom: ui.zoom, perf: ui.perf
                        });
                    }
                    if (Math.floor(time / 5000) !== this._lastAnaBucket) {
                        this._lastAnaBucket = Math.floor(time / 5000);
                        if (root.MOD_ANALYTICS && typeof root.MOD_ANALYTICS.recordTick === 'function' && saveBridge && saveBridge.getStats().liveSyncEnabled) {
                            var curG = mapData && mapData.getGround ? mapData.getGround(Math.floor(engine.player.u), Math.floor(engine.player.v)) : null;
                            var inSafe = curG === maps.GROUND.SAFE;
                            root.MOD_ANALYTICS.recordTick({
                                sourceMode: 'rpg',
                                roleName: engine.player.name || '未命名',
                                mapId: mapData ? mapData.mapId : 'rpg',
                                mapName: mapData ? (mapData.shortTitle || mapData.title) : '2D RPG',
                                ruleMode: (typeof player !== 'undefined' && player && player.classicMode) ? 'classic' : 'normal',
                                totalSec: 5,
                                combatSec: (!inSafe && !engine.player.dead) ? 5 : 0
                            });
                        }
                    }
                }
            },

            renderOverlaysAndVfx: function (dtSec) {
                var og = this.overlayGfx, vg = this.vfxGfx, dg = this.debugGfx;
                og.clear(); vg.clear(); dg.clear();

                // 繪製 BOSS 地面預警圈：統一高辨識亮紅外環＋脈衝高光，內圈保留各王主題色（電紫／烈焰橘／血紅）
                var nowMs = performance.now();
                for (var bci = 0; bci < engine.state.mobs.length; bci++) {
                    var bm = engine.state.mobs[bci];
                    if (bm.state === combatApi.MOB_STATES.DEAD || !bm.castState) continue;
                    var cs = bm.castState;
                    var cp = Math.max(0.05, Math.min(1, cs.elapsed / Math.max(0.05, cs.duration)));
                    var zDrawList = (Array.isArray(cs.zones) && cs.zones.length > 0)
                        ? cs.zones
                        : [{ u: cs.castU, v: cs.castV, radius: cs.radius, colorKind: cs.colorKind }];
                    for (var zdi = 0; zdi < zDrawList.length; zdi++) {
                        var zd = zDrawList[zdi];
                        var cw = iso.gridToWorld(zd.u, zd.v, originX, originY);
                        var rx = zd.radius * W * 0.52;
                        var ry = zd.radius * H * 0.52;
                        var cKind = zd.colorKind || cs.colorKind;
                        var pulse = 0.6 + 0.4 * Math.sin(nowMs * 0.012 + zdi);
                        var isDkFire = (bm.mobId === 'dk' && cKind === 'fire');
                        var fillCol = cKind === 'cancel' ? 0xc026d3 : (cKind === 'lightning' ? 0x8b5cf6 : (cKind === 'vamp' ? 0xe11d48 : (cKind === 'shield' ? 0x94a3b8 : (isDkFire ? 0xf97316 : 0xdc2626))));
                        var innerStrokeCol = cKind === 'cancel' ? 0xf0abfc : (cKind === 'lightning' ? 0xc4b5fd : (cKind === 'vamp' ? 0xfda4af : (cKind === 'shield' ? 0xf1f5f9 : (isDkFire ? 0xfdba74 : 0xfca5a5))));
                        var runeCol = cKind === 'cancel' ? 0xf5d0fe : (cKind === 'lightning' ? 0xbae6fd : (isDkFire ? 0xfdba74 : 0xfef08a));

                        // 1. 全範圍淡紅警戒底＋隨蓄力擴張的各王主題色內圈
                        vg.fillStyle(0xef4444, 0.14);
                        vg.fillEllipse(cw.x, cw.y, rx * 2, ry * 2);
                        vg.fillStyle(fillCol, 0.22 + cp * 0.28);
                        vg.fillEllipse(cw.x, cw.y, rx * 2 * cp, ry * 2 * cp);
                        vg.lineStyle(1.8, innerStrokeCol, 0.85);
                        vg.strokeEllipse(cw.x, cw.y, rx * 2 * cp, ry * 2 * cp);

                        // 2. 統一雙層亮紅警戒外環＋脈衝高光邊緣
                        vg.lineStyle(6.0, 0xef4444, 0.32 + 0.18 * pulse);
                        vg.strokeEllipse(cw.x, cw.y, rx * 2, ry * 2);
                        vg.lineStyle(3.2, 0xff2d2d, 0.98);
                        vg.strokeEllipse(cw.x, cw.y, rx * 2, ry * 2);
                        vg.lineStyle(1.5, 0xfef08a, 0.72 * pulse);
                        vg.strokeEllipse(cw.x, cw.y, rx * 1.94, ry * 1.94);

                        if (ui.quality !== 'powersave') {
                            var spin = nowMs * 0.004 + zdi;
                            vg.lineStyle(1.5, runeCol, 0.65);
                            for (var rk = 0; rk < 6; rk++) {
                                var ra = spin + rk * (Math.PI / 3);
                                var r1x = cw.x + Math.cos(ra) * rx * 0.60;
                                var r1y = cw.y + Math.sin(ra) * ry * 0.60;
                                var r2x = cw.x + Math.cos(ra) * rx * 0.94;
                                var r2y = cw.y + Math.sin(ra) * ry * 0.94;
                                vg.lineBetween(r1x, r1y, r2x, r2y);
                            }
                            if (zdi === 0) {
                                var bossW = iso.gridToWorld(bm.u, bm.v, originX, originY);
                                for (var ci = 0; ci < 5; ci++) {
                                    var cFrac = ((nowMs * 0.002 + ci * 0.2) % 1);
                                    var cRad = (1 - cFrac) * 46 + 6;
                                    var ca = spin * 1.4 + ci * 1.256;
                                    vg.fillStyle(cKind === 'lightning' ? 0x7dd3fc : 0xfb923c, 0.72 * (1 - cFrac * 0.5));
                                    vg.fillCircle(bossW.x + Math.cos(ca) * cRad, (bossW.y - 24) + Math.sin(ca) * cRad * 0.55, 2.2);
                                }
                            }
                        }
                        if (cs.enraged) {
                            vg.lineStyle(1.8, cKind === 'lightning' ? 0xc084fc : 0xfef08a, 0.80);
                            vg.strokeEllipse(cw.x, cw.y, rx * 2.12, ry * 2.12);
                        }
                    }
                }

                if (ui.hoverTile && !ui.hoverMobUid) {
                    var hc = iso.gridToWorld(ui.hoverTile.u + 0.5, ui.hoverTile.v + 0.5, originX, originY);
                    var ok = mapData.isWalkable(ui.hoverTile.u, ui.hoverTile.v);
                    drawDiamond(og, hc.x, hc.y, W, H, ok ? 0x38bdf8 : 0xef4444, ok ? 0.07 : 0.14, ok ? 0x7dd3fc : 0xf87171, ok ? 0.25 : 0.55);
                }

                if (this.clickMarker) {
                    this.clickMarker.ttl -= dtSec;
                    if (this.clickMarker.ttl <= 0) this.clickMarker = null;
                    else {
                        var r = 1 - this.clickMarker.ttl / this.clickMarker.maxTtl;
                        og.lineStyle(2, this.clickMarker.color, 1 - r);
                        og.strokeEllipse(this.clickMarker.x, this.clickMarker.y, 14 + r * 38, 7 + r * 19);
                    }
                }

                if (ui.debugFlags.showPath && engine.state.path.length > 0) {
                    og.lineStyle(2, 0xfacc15, 0.78);
                    og.beginPath();
                    var startW = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                    og.moveTo(startW.x, startW.y);
                    for (var i = 0; i < engine.state.path.length; i++) {
                        var wp = engine.state.path[i];
                        var pw = iso.gridToWorld(wp.exact ? wp.u : (wp.u + 0.5), wp.exact ? wp.v : (wp.v + 0.5), originX, originY);
                        og.lineTo(pw.x, pw.y);
                    }
                    og.strokePath();
                    for (var j = 0; j < engine.state.path.length; j++) {
                        var wp2 = engine.state.path[j];
                        var dw = iso.gridToWorld(wp2.exact ? wp2.u : (wp2.u + 0.5), wp2.exact ? wp2.v : (wp2.v + 0.5), originX, originY);
                        og.fillStyle(0xfef08a, 0.9);
                        og.fillCircle(dw.x, dw.y, 3);
                    }
                }

                for (var vi = this.activeVfx.length - 1; vi >= 0; vi--) {
                    var fx = this.activeVfx[vi];
                    fx.ttl -= dtSec;
                    if (fx.ttl <= 0) { this.activeVfx.splice(vi, 1); continue; }
                    var p = 1 - fx.ttl / fx.maxTtl;
                    var alpha = Math.max(0, 1 - p);

                    if (fx.kind === 'slash') {
                        var slBaseAng = fx.ang != null ? fx.ang : 0;
                        var slRad = (fx.crit ? 22 : (fx.heavy ? 19 : 16)) + p * 12;
                        var slStart = slBaseAng - 0.95 + p * 0.65;
                        var slEnd = slBaseAng + 0.95 + p * 0.65;
                        var slX = fx.x != null ? fx.x : fx.tx;
                        var slY = fx.y != null ? fx.y : fx.ty;
                        vg.lineStyle(fx.crit ? 6.5 : 4.5, fx.color, alpha * 0.42);
                        vg.beginPath(); vg.arc(slX, slY, slRad, slStart, slEnd, false); vg.strokePath();
                        vg.lineStyle(fx.crit ? 2.4 : 1.8, 0xffffff, alpha * 0.95);
                        vg.beginPath(); vg.arc(slX, slY, slRad + 1, slStart + 0.12, slEnd - 0.08, false); vg.strokePath();
                    } else if (fx.kind === 'shock_ring') {
                        var srScale = 0.25 + p * 0.85;
                        vg.lineStyle(3.2 * (1 - p * 0.5), fx.color, alpha * 0.85);
                        vg.strokeEllipse(fx.x, fx.y, fx.radiusPx * 2 * srScale, fx.radiusPx * srScale);
                        vg.lineStyle(1.4, 0xffffff, alpha * 0.68);
                        vg.strokeEllipse(fx.x, fx.y, fx.radiusPx * 1.45 * srScale, fx.radiusPx * 0.72 * srScale);
                    } else if (fx.kind === 'lens_flare') {
                        var lfLen = (fx.size || 24) * (1 - p * 0.65);
                        var lfCross = lfLen * 0.45;
                        vg.lineStyle(2.6, fx.color || 0xfef08a, alpha * 0.85);
                        vg.lineBetween(fx.x - lfLen, fx.y, fx.x + lfLen, fx.y);
                        vg.lineBetween(fx.x, fx.y - lfLen * 0.72, fx.x, fx.y + lfLen * 0.72);
                        vg.lineStyle(1.8, 0xffffff, alpha);
                        vg.lineBetween(fx.x - lfCross, fx.y - lfCross, fx.x + lfCross, fx.y + lfCross);
                        vg.lineBetween(fx.x - lfCross, fx.y + lfCross, fx.x + lfCross, fx.y - lfCross);
                        vg.fillStyle(0xffffff, alpha * 0.9);
                        vg.fillCircle(fx.x, fx.y, Math.max(1.5, 4.5 * (1 - p)));
                    } else if (fx.kind === 'projectile') {
                        var px = fx.sx + (fx.tx - fx.sx) * p, py = fx.sy + (fx.ty - fx.sy) * p;
                        var adx = fx.tx - fx.sx, ady = fx.ty - fx.sy;
                        var alen = Math.max(1, Math.hypot(adx, ady));
                        var ux = adx / alen, uy = ady / alen;
                        var nx = -uy, ny = ux;
                        // 幾何備援實體木桿羽箭（深木箭桿＋銀白箭尖＋羽尾，不畫火球圓）
                        vg.lineStyle(2.2, 0xd6b07c, 0.96);
                        vg.lineBetween(px - ux * 15, py - uy * 15, px + ux * 3, py + uy * 3);
                        vg.fillStyle(0xf8fafc, 1);
                        vg.fillTriangle(
                            px + ux * 9, py + uy * 9,
                            px + ux * 1 + nx * 3, py + uy * 1 + ny * 3,
                            px + ux * 1 - nx * 3, py + uy * 1 - ny * 3
                        );
                        vg.lineStyle(1.4, 0xcbd5e1, 0.85);
                        vg.lineBetween(px - ux * 15, py - uy * 15, px - ux * 19 + nx * 3, py - uy * 19 + ny * 3);
                        vg.lineBetween(px - ux * 15, py - uy * 15, px - ux * 19 - nx * 3, py - uy * 19 - ny * 3);
                    } else if (fx.kind === 'arrow_trail') {
                        var tStart = Math.max(0, p - 0.22);
                        vg.lineStyle(1.4, 0xf1f5f9, 0.45 * alpha);
                        vg.lineBetween(
                            fx.sx + (fx.tx - fx.sx) * tStart, fx.sy + (fx.ty - fx.sy) * tStart,
                            fx.sx + (fx.tx - fx.sx) * p, fx.sy + (fx.ty - fx.sy) * p
                        );
                    } else if (fx.kind === 'hit_spark') {
                        var rayCount = fx.crit ? 6 : 5;
                        var seedBase = fx.seed || 0.7;
                        var rInner = 2 + p * 5;
                        var rOuter = (fx.crit ? 10 : 6) + p * (fx.crit ? 18 : 13);
                        vg.lineStyle(fx.crit ? 2.4 : 1.8, fx.color, alpha);
                        for (var ri = 0; ri < rayCount; ri++) {
                            var ang = seedBase + (ri * (Math.PI * 2 / rayCount));
                            vg.lineBetween(
                                fx.x + Math.cos(ang) * rInner, fx.y + Math.sin(ang) * rInner,
                                fx.x + Math.cos(ang) * rOuter, fx.y + Math.sin(ang) * rOuter
                            );
                        }
                        if (p < 0.45) {
                            var cSize = (fx.crit ? 7 : 5) * (1 - p / 0.45);
                            vg.lineStyle(2, 0xffffff, alpha);
                            vg.lineBetween(fx.x - cSize, fx.y, fx.x + cSize, fx.y);
                            vg.lineBetween(fx.x, fx.y - cSize, fx.x, fx.y + cSize);
                        }
                    } else if (fx.kind === 'aoe') {
                        vg.fillStyle(fx.color, alpha * 0.22);
                        vg.fillEllipse(fx.x, fx.y, fx.radiusPx * 2 * (0.4 + p * 0.6), fx.radiusPx * (0.4 + p * 0.6));
                        vg.lineStyle(2, fx.color, alpha);
                        vg.strokeEllipse(fx.x, fx.y, fx.radiusPx * 2 * (0.4 + p * 0.6), fx.radiusPx * (0.4 + p * 0.6));
                    } else if (fx.kind === 'pillar') {
                        var hgt = 126 * (1 - p * 0.25);
                        vg.fillStyle(fx.color, alpha * 0.38); vg.fillRect(fx.x - 10, fx.y - hgt, 20, hgt);
                        vg.fillStyle(0xffffff, alpha * 0.72); vg.fillRect(fx.x - 3, fx.y - hgt, 6, hgt);
                        vg.lineStyle(2, fx.color, alpha);
                        vg.strokeEllipse(fx.x, fx.y, 36 * (0.7 + p * 0.5), 17 * (0.7 + p * 0.5));
                    }
                }

                // 物理彈跳金屬火星池更新與繪製（零頓幀 2026 打擊質感）
                if (this.physicsSparks && this.physicsSparks.length) {
                    var allowSparks = ui.quality !== 'powersave';
                    for (var psi = this.physicsSparks.length - 1; psi >= 0; psi--) {
                        var spk = this.physicsSparks[psi];
                        spk.ttl -= dtSec;
                        if (spk.ttl <= 0 || !allowSparks) { this.physicsSparks.splice(psi, 1); continue; }
                        spk.x += spk.vx * dtSec;
                        spk.y += spk.vy * dtSec;
                        spk.vz -= spk.grav * dtSec;
                        spk.z += spk.vz * dtSec;
                        if (spk.z <= 0) {
                            spk.z = 0;
                            spk.vz = Math.abs(spk.vz) * 0.42;
                            spk.vx *= 0.76;
                            spk.vy *= 0.76;
                        }
                        var sa = Math.max(0, Math.min(1, spk.ttl / Math.max(0.05, spk.maxTtl * 0.7)));
                        var sy = spk.y - spk.z * 0.65;
                        vg.lineStyle(spk.size, spk.color, sa);
                        vg.lineBetween(spk.x, sy, spk.x - spk.vx * 0.025, sy - (spk.vy - spk.vz * 0.4) * 0.025);
                    }
                }

                for (var sfi = this.spriteFxList.length - 1; sfi >= 0; sfi--) {
                    var sfx = this.spriteFxList[sfi];
                    sfx.elapsed += dtSec;
                    if (sfx.elapsed >= sfx.duration) {
                        try { sfx.img.destroy(); } catch (e) {}
                        this.spriteFxList.splice(sfi, 1);
                        continue;
                    }
                    var frac = Math.min(1, sfx.elapsed / Math.max(0.01, sfx.duration));
                    if (!sfx.fixedKey) {
                        var fIdx = Math.min(sfx.frameCount - 1, Math.floor(sfx.elapsed * sfx.fps));
                        var fKey = sfx.prefix + '_' + fIdx;
                        if (this.hasTex(fKey)) {
                            this.setSpriteTex(sfx.img, fKey);
                            if (sfx.useMetricsOrigin) {
                                var dMet = this.getTextureMetrics(fKey);
                                if (dMet) this.applySpriteOrigin(sfx.img, dMet.originX, dMet.originY, false);
                            }
                        }
                    }
                    sfx.img.setPosition(sfx.sx + (sfx.tx - sfx.sx) * frac, sfx.sy + (sfx.ty - sfx.sy) * frac);
                    var fs = sfx.fadeStart != null ? sfx.fadeStart : 0.78;
                    if (frac > fs) sfx.img.setAlpha(Math.max(0, 1 - (frac - fs) / Math.max(0.01, 1 - fs)));
                }

                if (ui.debugFlags.showGrid || ui.debugFlags.showCollision) {
                    for (var u = 0; u < mapData.width; u++) {
                        for (var v = 0; v < mapData.height; v++) {
                            var blocked = !mapData.isWalkable(u, v);
                            if (ui.debugFlags.showCollision && blocked) {
                                var bc = iso.gridToWorld(u + 0.5, v + 0.5, originX, originY);
                                drawDiamond(dg, bc.x, bc.y, W, H, 0xef4444, 0.25, 0xef4444, 0.75);
                            } else if (ui.debugFlags.showGrid) {
                                var gc = iso.gridToWorld(u + 0.5, v + 0.5, originX, originY);
                                drawDiamond(dg, gc.x, gc.y, W, H, null, 0, 0x38bdf8, 0.22);
                            }
                        }
                    }
                }

                if (ui.debugFlags.showAnchors) {
                    var pp = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                    dg.lineStyle(2, 0x22d3ee, 1);
                    dg.lineBetween(pp.x - 8, pp.y, pp.x + 8, pp.y);
                    dg.lineBetween(pp.x, pp.y - 8, pp.x, pp.y + 8);
                }
            }
        });

        var initGameW = Math.max(320, (embeddedClient && stageMountEl && stageMountEl.clientWidth > 0) ? stageMountEl.clientWidth : (window.innerWidth || 1280));
        var initGameH = Math.max(240, (embeddedClient && stageMountEl && stageMountEl.clientHeight > 0) ? stageMountEl.clientHeight : (window.innerHeight || 800));
        var phaserGame = new PhaserLib.Game({
            type: PhaserLib.AUTO,
            parent: canvasWrap,
            width: initGameW,
            height: initGameH,
            backgroundColor: '#090f1d',
            scale: { mode: PhaserLib.Scale.RESIZE, autoCenter: PhaserLib.Scale.CENTER_BOTH },
            scene: [IsoCombatScene]
        });

        function cycleZoom() {
            if (mapData && mapData.isBossHall) {
                ui.zoom = (Math.abs(ui.zoom - 1.0) < 0.08) ? 1.25 : 1.0;
            } else {
                ui.zoom = 1.0;
            }
            ui.manualZoomLocked = true;
            if (sceneRef && sceneRef.cameras && sceneRef.cameras.main) sceneRef.cameras.main.setZoom(ui.zoom);
            var zBtn = hudLayer.querySelector('#rpg-btn-reset-cam');
            if (zBtn) zBtn.title = '切換鏡頭倍率（目前 ' + ui.zoom.toFixed(2) + 'x）';
            if (etbZoomBtnEl) etbZoomBtnEl.textContent = ui.zoom.toFixed(2) + 'x';
            showToast('鏡頭倍率：' + ui.zoom.toFixed(2) + 'x', '#edd6a0');
        }

        if (embeddedClient) {
            if (etbHallBtnEl) etbHallBtnEl.addEventListener('click', function () { this.blur(); openBossHallModal(); });
            if (etbRecallBtnEl) etbRecallBtnEl.addEventListener('click', function () { this.blur(); triggerRecallHome(); });
            if (etbMorphBtnEl) etbMorphBtnEl.addEventListener('click', function () {
                this.blur();
                var idx = MORPH_PRESETS.indexOf(ui.appearance.morph);
                setAppearance({ morph: MORPH_PRESETS[(idx + 1) % MORPH_PRESETS.length] });
                syncHud();
            });
            if (etbPartyBtnEl && partyPanelEl) etbPartyBtnEl.addEventListener('click', function () {
                this.blur();
                var show = partyPanelEl.style.display === 'none';
                partyPanelEl.style.display = show ? 'block' : 'none';
                if (togglePartyBtnEl) togglePartyBtnEl.classList.toggle('is-active', show);
                syncHud();
            });
            if (etbMmBtnEl && mmBoxEl) etbMmBtnEl.addEventListener('click', function () {
                this.blur();
                if (mmBoxEl.style.display === 'none') {
                    mmBoxEl.style.display = 'block';
                    setMinimapMode('radar');
                    if (toggleMmBtnEl) toggleMmBtnEl.classList.add('is-active');
                } else if (ui.minimapMode === 'radar') {
                    setMinimapMode('parchment');
                    if (toggleMmBtnEl) toggleMmBtnEl.classList.add('is-active');
                    showToast('已切換經典古羊皮紙副本戰術圖', '#f3e5c2');
                } else {
                    mmBoxEl.style.display = 'none';
                    if (toggleMmBtnEl) toggleMmBtnEl.classList.remove('is-active');
                }
                syncHud();
            });
            if (etbQualityBtnEl) etbQualityBtnEl.addEventListener('click', function () {
                this.blur();
                var idx = QUALITY_ORDER.indexOf(ui.quality);
                applyQuality(QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length]);
                syncHud();
            });
            if (etbZoomBtnEl) etbZoomBtnEl.addEventListener('click', function () { this.blur(); cycleZoom(); });
            if (etbSyncBtnEl && syncBtnEl) etbSyncBtnEl.addEventListener('click', function () { this.blur(); syncBtnEl.click(); });
            if (etbExitBtnEl) etbExitBtnEl.addEventListener('click', function () { this.blur(); openExitModal(); });
        }

        var rpgDockAdapter = embeddedClient ? {
            getSnapshot: function () {
                var p = engine.player;
                var liveOn = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
                var mhp = Math.max(1, Math.floor(Number(p.mhp) || 1));
                var hp = Math.max(0, Math.floor(Number(p.hp) || 0));
                var mmp = Math.max(1, Math.floor(Number(p.mmp) || 1));
                var mp = Math.max(0, Math.floor(Number(p.mp) || 0));
                var expPct = Math.max(0, Math.min(100, (Number(p.exp || 0) / Math.max(1, Number(p.nextExp || 1))) * 100));
                var inSafe = !!(mapData && mapData.getGround && mapData.getGround(Math.floor(p.u), Math.floor(p.v)) === maps.GROUND.SAFE);
                var tgt = null;
                for (var mi = 0; mi < engine.state.mobs.length; mi++) {
                    if (engine.state.mobs[mi].uid === engine.state.targetMobUid) { tgt = engine.state.mobs[mi]; break; }
                }
                var targetTxt = (tgt && tgt.state !== combatApi.MOB_STATES.DEAD)
                    ? ('目標：' + tgt.name + ' Lv.' + tgt.lv + '｜HP ' + Math.floor(tgt.hp) + '/' + Math.floor(tgt.maxHp) + '｜狀態 ' + tgt.state + (tgt.preciseUntil > 0 ? ' [精準目標+25%]' : ''))
                    : '目標：無（左鍵移動／Tab 切怪／Space 攻擊／1-0 技能／H 回安全區）';
                return {
                    mapTitle: mapData ? mapData.title : '討伐殿堂',
                    lv: Math.max(1, Math.floor(Number(p.lv) || 1)),
                    expPct: expPct,
                    ac: Math.floor(Number(p.ac != null ? p.ac : -10)),
                    pots: Math.max(0, Math.floor(Number(p.potions) || 0)),
                    potsText: (p.unlimitedPracticePot && !(p.potions > 0)) ? '∞' : null,
                    kills: Math.max(0, Math.floor(Number(p.kills) || 0)),
                    gold: Math.max(0, Math.floor(Number(p.gold) || 0)),
                    roleText: String(p.name || '冒險者') + (liveOn ? ' · 正式' : (hallState.trialLabel ? ' · 試穿' : (hasLiveRole ? ' · 練習' : ' · 測試'))),
                    hp: hp,
                    mhp: mhp,
                    mp: mp,
                    mmp: mmp,
                    zone: inSafe ? 'safe' : 'combat',
                    autoCombat: !!(engine.state && engine.state.autoCombat),
                    showSandboxLvBtn: !(liveOn || hallState.trialLabel || hasLiveRole),
                    targetText: targetTxt
                };
            },
            renderHotbar: function (containerEl, page) {
                if (containerEl) hotbarEl = containerEl;
                ui.hotbarPage = Number(page) || 1;
                rebuildHotbarButtons();
                syncHud();
            },
            syncHotbar: function () {
                // 技能冷卻與藥水計數已在 syncHud() 內直接寫入 hotbarBtns 節點
            },
            switchHotbarPage: function (page) {
                switchHotbarPage(page);
            },
            toggleAutoCombat: function () {
                triggerHotbarSlot(10);
            },
            cycleSandboxTier: function () {
                var orderT = (bossHallApi && bossHallApi.SANDBOX_POWER_ORDER) ? bossHallApi.SANDBOX_POWER_ORDER : ['lv35', 'lv55', 'lv75'];
                var curIdx = orderT.indexOf(hallState.sandboxPowerTier || 'lv55');
                var nextTier = orderT[(curIdx + 1) % orderT.length];
                applySandboxPowerTier(nextTier, false);
            }
        } : null;

        if (embeddedClient && root.L1_DOCK && typeof root.L1_DOCK.setMode === 'function') {
            root.L1_DOCK.setMode('rpg', rpgDockAdapter);
        }

        if (root.MOD_DEV_CONSOLE) {
            devConsole = root.MOD_DEV_CONSOLE.create({
                onDebugFlagsChange: function (nextFlags) { ui.debugFlags = nextFlags; },
                teleportToSpawn: function () { engine.dispatchCommand({ type: 'use_skill', skillId: 'item_home_scroll' }); },
                setMobCount: function (n) {
                    engine.spawnMobs(n);
                    if (sceneRef) { sceneRef.rebuildMobVisuals(); sceneRef.applyQualityVisuals(ui.quality); }
                }
            });
        }

        hudLayer.querySelector('#rpg-btn-reset-cam').addEventListener('click', function () {
            this.blur();
            cycleZoom();
        });

        function openExitModal() {
            if (!exitModalEl) { closeRpgScene(); return; }
            if (exitRetryBtnEl) {
                var retryLbl = exitRetryBtnEl.querySelector('span');
                var retryTxt = (mapData && mapData.isBossHall) ? '重新挑戰本王' : '前往 BOSS 討伐殿堂';
                if (retryLbl) retryLbl.textContent = retryTxt;
                else exitRetryBtnEl.textContent = retryTxt;
            }
            exitModalEl.style.display = 'flex';
            syncModalOpenClass();
        }
        function closeExitModal() {
            if (exitModalEl) exitModalEl.style.display = 'none';
            syncModalOpenClass();
        }
        hudLayer.querySelector('#rpg-btn-exit').addEventListener('click', function () {
            this.blur();
            if (exitModalEl && exitModalEl.style.display === 'flex') closeExitModal();
            else openExitModal();
        });
        if (exitRetryBtnEl) {
            exitRetryBtnEl.addEventListener('click', function () {
                this.blur();
                closeExitModal();
                if (mapData && mapData.isBossHall) {
                    enterBossHall(hallState.selectedBossId, hallState.selectedDifficulty, hallState.formalEntry, false);
                } else {
                    openBossHallModal();
                }
            });
        }
        if (exitIdleBtnEl) {
            exitIdleBtnEl.addEventListener('click', function () {
                this.blur();
                closeExitModal();
                closeRpgScene();
            });
        }
        if (exitCancelBtnEl) exitCancelBtnEl.addEventListener('click', function () { this.blur(); closeExitModal(); });
        if (exitCloseBtnEl) exitCloseBtnEl.addEventListener('click', function () { this.blur(); closeExitModal(); });
        if (exitModalEl) {
            exitModalEl.addEventListener('click', function (ev) {
                if (ev.target === exitModalEl) closeExitModal();
            });
        }

        var dragonPvpBtnEl = hudLayer.querySelector('#rpg-dragon-pvp-btn');
        if (dragonPvpBtnEl) {
            dragonPvpBtnEl.addEventListener('click', function () {
                this.blur();
                triggerHotbarSlot(10);
            });
        }
        var chatUpBtn = hudLayer.querySelector('#rpg-chat-up');
        var chatDnBtn = hudLayer.querySelector('#rpg-chat-dn');
        if (chatUpBtn && logEl) chatUpBtn.addEventListener('click', function () { logEl.scrollTop = Math.max(0, logEl.scrollTop - 42); syncChatSpear(); });
        if (chatDnBtn && logEl) chatDnBtn.addEventListener('click', function () { logEl.scrollTop = logEl.scrollTop + 42; syncChatSpear(); });
        var fTabBtns = hudLayer.querySelectorAll('.rpg-l1-ftab');
        for (var fti = 0; fti < fTabBtns.length; fti++) {
            fTabBtns[fti].addEventListener('click', function () {
                this.blur();
                var pIdx = Number(this.getAttribute('data-ftab') || '1');
                switchHotbarPage(pIdx);
                var pageNames = { 1: 'F1 主力戰鬥', 2: 'F2 補給與強攻', 3: 'F3 隊伍號令與變身' };
                showToast('已切換快捷列 ' + (pageNames[pIdx] || ('F' + pIdx)), '#f3e5c2');
            });
        }

        async function applyTrialLoadoutAndEnter(trialLoadout) {
            var spec = trialLoadout || {};
            if (saveBridge && saveBridge.getStats().liveSyncEnabled) {
                saveBridge.disableLiveSync();
                if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
            }
            hallState.trialLabel = spec.label || '試穿配裝';
            hallState.formalEntry = false;
            if (spec.hero) {
                applyPlayerStatsObj(spec.hero);
                if (spec.hero.wpnKey || spec.hero.avatar) {
                    setAppearance({
                        avatar: spec.hero.avatar || ui.appearance.avatar,
                        wpnKey: spec.hero.wpnKey || ui.appearance.wpnKey,
                        morph: null
                    });
                }
            }
            var res = await enterBossHall(spec.bossId || 'blackelder', spec.difficulty || 'practice', false, false);
            syncHud();
            return res;
        }

        activeSession = {
            game: phaserGame,
            host: host,
            engine: engine,
            saveBridge: saveBridge,
            ui: ui,
            applyQuality: applyQuality,
            setAppearance: setAppearance,
            applyCompanionPreset: applyCompanionPreset,
            switchMap: switchMap,
            enterBossHall: enterBossHall,
            applyTrialLoadoutAndEnter: applyTrialLoadoutAndEnter,
            openBossHallModal: openBossHallModal,
            applySandboxPowerTier: applySandboxPowerTier,
            getLastBattleReport: function () { return hallState.lastReport; },
            getTrialLabel: function () { return hallState.trialLabel || null; },
            getMap: function () { return mapData; },
            cleanup: function () {
                ui.ready = false;
                sceneRef = null;
                hallTacticState = null;
                try { if (engine && typeof engine.dispatchCommand === 'function') engine.dispatchCommand({ type: 'clear_manual_tactic' }); } catch (eTac) {}
                if (typeof unsubAudio === 'function') {
                    try { unsubAudio(); } catch (e) {}
                    unsubAudio = null;
                }
                if (sharedBuffDockEl) sharedBuffDockEl.innerHTML = '';
                if (typeof document !== 'undefined' && document.documentElement) {
                    document.documentElement.classList.remove('l1-rpg-live-buffs');
                    document.documentElement.classList.remove('l1-rpg-modal-open');
                }
                rpgBgm.stop();
                if (ui.toastTimer) { clearTimeout(ui.toastTimer); ui.toastTimer = null; }
            },
            embeddedClient: embeddedClient,
            devConsole: devConsole,
            idleWasRunning: idleWasRunning
        };

        return { ok: true, sceneId: mapData.sceneId, mapId: mapData.mapId, quality: ui.quality, embedded: embeddedClient };
    }

    async function closeRpgScene() {
        if (!activeSession) return { ok: true, alreadyClosed: true };
        var sess = activeSession;
        activeSession = null;

        // v0.4：離場前同步血魔、推進離線時間游標並安全落盤
        try {
            if (sess.saveBridge) sess.saveBridge.syncBeforeExit(sess.engine.player);
        } catch (e) {}

        try { if (sess.cleanup) sess.cleanup(); } catch (e) {}
        try { if (sess.devConsole) sess.devConsole.destroy(); } catch (e) {}
        try {
            var sc = sess.game && sess.game.scene && sess.game.scene.scenes && sess.game.scene.scenes[0];
            if (sc && sc._postCreateTimer) { clearTimeout(sc._postCreateTimer); sc._postCreateTimer = null; }
            if (sc && sc._onWindowBlur) window.removeEventListener('blur', sc._onWindowBlur);
            if (sc && sc._onWindowKeyDown) window.removeEventListener('keydown', sc._onWindowKeyDown);
        } catch (e) {}
        try { if (sess.game) sess.game.destroy(true); } catch (e) {}
        try { if (sess.host && sess.host.parentNode) sess.host.parentNode.removeChild(sess.host); } catch (e) {}

        var modeCtrl = root.L1_MODE_CTRL || null;
        if (modeCtrl && typeof modeCtrl.exitRpg === 'function') {
            await modeCtrl.exitRpg({ idleWasRunning: sess.idleWasRunning });
        } else {
            var runtime = root.MOD_RUNTIME;
            if (runtime) {
                await runtime.switchMode(runtime.MODES.IDLE, {
                    onEnter: function () {
                        try {
                            if (sess.idleWasRunning && typeof startGameTimers === 'function') startGameTimers();
                            if (typeof _bgmTick === 'function') _bgmTick();
                        } catch (e) {}
                    }
                });
            }
        }
        return { ok: true };
    }

    function getState() {
        if (!activeSession) return { open: false };
        var snap = activeSession.engine.getSnapshot();
        var curMap = activeSession.getMap ? activeSession.getMap() : null;
        return {
            open: true,
            ready: activeSession.ui.ready,
            quality: activeSession.ui.quality,
            hotbarPage: activeSession.ui.hotbarPage || 1,
            minimapMode: activeSession.ui.minimapMode || 'radar',
            appearance: Object.assign({}, activeSession.ui.appearance),
            mapId: curMap ? curMap.mapId : 'talking_island_outskirts',
            sceneId: curMap ? curMap.sceneId : 'rpg_talking_island_outskirts',
            player: snap.player,
            partyPreset: activeSession.ui.partyPreset,
            tacticMode: snap.tacticMode,
            companionCount: Array.isArray(snap.companions) ? snap.companions.length : 0,
            companions: snap.companions || [],
            zoom: activeSession.ui.zoom,
            mobCount: snap.mobs.length,
            pathLength: snap.path.length,
            targetMobUid: snap.targetMobUid,
            autoAttack: snap.autoAttack,
            autoCombat: snap.autoCombat,
            settledKillsCount: snap.settledKillsCount,
            saveBridge: activeSession.saveBridge ? activeSession.saveBridge.getStats() : null,
            perf: Object.assign({}, activeSession.ui.perf),
            trialLabel: activeSession.getTrialLabel ? activeSession.getTrialLabel() : null,
            devConsoleActive: !!activeSession.devConsole
        };
    }

    async function launchTrialBoss(trialLoadout) {
        var spec = Object.assign({}, trialLoadout || {}, { trialMode: true, formalMode: false });
        if (activeSession && activeSession.applyTrialLoadoutAndEnter) {
            return await activeSession.applyTrialLoadoutAndEnter(spec);
        }
        return await openRpgScene({
            mapId: 'boss_hall',
            mapOpts: {
                bossId: spec.bossId || 'blackelder',
                difficulty: spec.difficulty || 'practice',
                formalMode: false
            },
            difficulty: spec.difficulty || 'practice',
            formalMode: false,
            mobCount: 1,
            trialLoadout: spec
        });
    }

    root.MOD_RPG = {
        warmup: warmupRpgAssets,
        getKeepUrls: getKeepUrls,
        open: openRpgScene,
        close: closeRpgScene,
        isOpen: function () { return !!activeSession; },
        launchTrialBoss: launchTrialBoss,
        getState: getState,
        setQuality: function (q) {
            return activeSession ? activeSession.applyQuality(q) : false;
        },
        setAppearance: function (spec) {
            return activeSession ? activeSession.setAppearance(spec) : null;
        },
        setPartyPreset: function (presetId) {
            return activeSession ? activeSession.applyCompanionPreset(presetId) : null;
        },
        setTactic: function (mode) {
            return activeSession ? activeSession.engine.dispatchCommand({ type: 'set_tactic', mode: mode }) : { ok: false, reason: 'not_open' };
        },
        switchMap: function (mapId, mobCount) {
            return activeSession ? activeSession.switchMap(mapId, mobCount) : false;
        },
        enterBossHall: async function (bossId, difficulty, formalMode, payTicket) {
            return activeSession ? await activeSession.enterBossHall(bossId, difficulty, formalMode, payTicket) : { ok: false, reason: 'not_open' };
        },
        openBossHallModal: function () {
            if (activeSession && activeSession.openBossHallModal) activeSession.openBossHallModal();
        },
        setSandboxPowerTier: function (tierId) {
            return activeSession && activeSession.applySandboxPowerTier ? activeSession.applySandboxPowerTier(tierId, false) : { ok: false, reason: 'not_open' };
        },
        getLastBattleReport: function () {
            return activeSession && activeSession.getLastBattleReport ? activeSession.getLastBattleReport() : null;
        },
        enableLiveSync: async function (opts) {
            if (!activeSession || !activeSession.saveBridge) return { ok: false, reason: 'not_open' };
            return await activeSession.saveBridge.enableLiveSync(opts);
        },
        dispatchCommand: function (cmd) {
            if (!activeSession) return { ok: false, reason: 'not_open' };
            return activeSession.engine.dispatchCommand(cmd);
        },
        moveToTile: function (u, v) {
            if (!activeSession) return { found: false, reason: 'not_open' };
            var res = activeSession.engine.dispatchCommand({ type: 'move_tile', u: u, v: v });
            return (res && res.pathResult) ? res.pathResult : { found: false };
        },
        setDevFlags: function (flags) {
            if (activeSession && activeSession.devConsole) activeSession.devConsole.setFlags(flags);
            else if (activeSession) Object.assign(activeSession.ui.debugFlags, flags);
        },
        setMobCount: function (n) {
            if (activeSession) {
                activeSession.engine.spawnMobs(n);
                if (activeSession.game && activeSession.game.scene.scenes[0]) {
                    activeSession.game.scene.scenes[0].rebuildMobVisuals();
                    activeSession.game.scene.scenes[0].applyQualityVisuals(activeSession.ui.quality);
                }
            }
        }
    };
})(typeof globalThis !== 'undefined' ? globalThis : window);
