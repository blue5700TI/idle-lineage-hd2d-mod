/**
 * rpg/rpg-scene.js — 2D 斜角 RPG／BOSS 討伐殿堂主入口與模組協調器
 * v4.10.0+ 按需子模組架構（map / boss-ai / companion-ai / combat / toi / siege-defense / hud / hall / report / dps / chronicle / assets / renderer / entities / vfx）。
 */
(function (root) {
    'use strict';

    var BUNDLES = root.MOD_RPG_BUNDLES || {
        arenaBackdrops: {}, phaserUrl: 'vendor/phaser.min.js?v=3.87.0',
        dkSpec: { idle: 6, walk: 4, atk: 6, sk: 7, hurt: 2, death: 5, deathBundle: 'zoneBoss' }
    };
    var PHASER_URL = BUNDLES.phaserUrl || 'vendor/phaser.min.js?v=3.87.0';
    var SUBMODULE_DEFS = [
        { url: 'rpg/map-prototype.js?v=1292d87d48', globalKey: 'MOD_MAPS' },
        { url: 'rpg/rpg-boss-ai.js?v=e03023b39e', globalKey: 'MOD_RPG_BOSS_AI' },
        { url: 'rpg/rpg-companion-ai.js?v=b425b01a9a', globalKey: 'MOD_RPG_COMPANION_AI' },
        { url: 'rpg/rpg-combat.js?v=730e0aa4f1', globalKey: 'MOD_COMBAT' },
        { url: 'rpg/dev-console.js?v=0993e83571', globalKey: 'MOD_DEV_CONSOLE', optional: true },
        { url: 'rpg/rpg-scene-data.js?v=68630c0960', globalKey: 'MOD_RPG_DATA' },
        { url: 'rpg/rpg-scene-hud.js?v=8474db99f0', globalKey: 'MOD_RPG_SCENE_HUD' },
        { url: 'rpg/rpg-scene-hall-modal.js?v=1f9a701893', globalKey: 'MOD_RPG_SCENE_HALL_MODAL' },
        { url: 'rpg/rpg-scene-report.js?v=188705c945', globalKey: 'MOD_RPG_SCENE_REPORT' },
        { url: 'rpg/rpg-scene-dps.js?v=64e470daba', globalKey: 'MOD_RPG_DPS', optional: true },
        { url: 'rpg/rpg-scene-chronicle.js?v=a8b4fd7eec', globalKey: 'MOD_RPG_CHRONICLE', optional: true },
        { url: 'rpg/rpg-toi.js?v=efb0fd32fd', globalKey: 'MOD_RPG_TOI', optional: true },
        { url: 'rpg/rpg-siege-defense.js?v=9792bff080', globalKey: 'MOD_RPG_SIEGE_DEFENSE', optional: true },
        { url: 'rpg/rpg-siege-assault.js?v=fcbf18db2f', globalKey: 'MOD_RPG_SIEGE_ASSAULT', optional: true },
        { url: 'rpg/rpg-siege-hud.js?v=7f7c0cfce6', globalKey: 'MOD_RPG_SIEGE_HUD', optional: true },
        { url: 'rpg/rpg-scene-assets.js?v=58aaf2bab0', globalKey: 'MOD_RPG_SCENE_ASSETS' },
        { url: 'rpg/rpg-scene-renderer.js?v=00ced49eb8', globalKey: 'MOD_RPG_SCENE_RENDERER' },
        { url: 'rpg/rpg-scene-entities.js?v=6ebf7bc4b7', globalKey: 'MOD_RPG_SCENE_ENTITIES' },
        { url: 'rpg/rpg-scene-vfx.js?v=ea20b867ac', globalKey: 'MOD_RPG_SCENE_VFX' }
    ];
    var phaserPromise = null;
    var submodulesPromise = null;
    var warmupPromise = null;

    function loadScriptOnce(url, globalKey) {
        if (globalKey && typeof root[globalKey] !== 'undefined') return Promise.resolve(root[globalKey]);
        return new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = url;
            s.async = true;
            s.onload = function () {
                if (!globalKey || typeof root[globalKey] !== 'undefined') resolve(globalKey ? root[globalKey] : true);
                else {
                    s.remove();
                    reject(new Error('Script loaded but global ' + globalKey + ' is undefined: ' + url));
                }
            };
            s.onerror = function () {
                s.remove();
                reject(new Error('Failed to load ' + url));
            };
            document.head.appendChild(s);
        });
    }

    function ensurePhaserLoaded() {
        if (typeof root.Phaser !== 'undefined') return Promise.resolve(root.Phaser);
        if (phaserPromise) return phaserPromise;
        phaserPromise = loadScriptOnce(PHASER_URL, 'Phaser').catch(function (err) {
            phaserPromise = null;
            throw err;
        });
        return phaserPromise;
    }

    function ensureRpgSubmodulesLoaded() {
        var allReady = true;
        for (var i = 0; i < SUBMODULE_DEFS.length; i++) {
            if (typeof root[SUBMODULE_DEFS[i].globalKey] === 'undefined') { allReady = false; break; }
        }
        if (allReady) return Promise.resolve(true);
        if (submodulesPromise) return submodulesPromise;
        submodulesPromise = Promise.all(SUBMODULE_DEFS.map(function (def) {
            var p = loadScriptOnce(def.url, def.globalKey);
            if (def.optional) {
                return p.catch(function (err) {
                    if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-scene] optional submodule failed:', def.url, err && err.message);
                    return null;
                });
            }
            return p;
        })).then(function () {
            submodulesPromise = null;
            return true;
        }).catch(function (err) {
            submodulesPromise = null;
            throw err;
        });
        return submodulesPromise;
    }

    function drainFetch(url) {
        if (!url || typeof fetch !== 'function') return Promise.resolve(null);
        return fetch(url, { credentials: 'same-origin' })
            .then(function (r) { return (r && r.ok) ? r.arrayBuffer() : null; })
            .catch(function () { return null; });
    }

    // 預熱 Phaser 主程式、RPG 子模組與預烘焙圖集（務必讀盡 ArrayBuffer 釋放 HTTP Cache 寫入鎖，並依序錯開頻寬）
    function warmupRpgAssets() {
        // 省電時不在放置畫面預載 RPG。實際進場仍由 start 路徑載入。
        if (root.L1_GAME_SETTINGS?.getQualityMode() === 'eco') return Promise.resolve(null);
        if (warmupPromise) return warmupPromise;
        var p = Promise.all([ensureRpgSubmodulesLoaded(), ensurePhaserLoaded()]);
        warmupPromise = p.then(function (res) {
            return res[1];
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
                    // 僅預熱共用擴充圖集與地監底磚；各王 1920x1080 大底圖（共 3+ MB）改於進場按需載入，避免放置閒置浪費流量
                    var extraPrefetch = [
                        BUNDLES.extraJson,
                        BUNDLES.extraPng,
                        'rpg/hd/tiles/dungeon_floor_hd.webp',
                        'rpg/hd/tiles/dungeon_pillar_hd.webp'
                    ];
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
        for (var si = 0; si < SUBMODULE_DEFS.length; si++) {
            if (SUBMODULE_DEFS[si] && SUBMODULE_DEFS[si].url) urls.push(SUBMODULE_DEFS[si].url);
        }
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
        ['phantom', 'vampire', 'panther', 'iris', 'vander', 'lich', 'reaper'].forEach(function (tk) {
            urls.push('rpg/ui/l1_boss_toi_' + tk + '_hd.jpg');
        });
        var hdAssets = [
            'rpg/ui/l1_dragon_bar_frame.png?v=l1pak1998b', 'rpg/ui/l1_dragon_bar_hd.png?v=l1hd1', 'rpg/ui/l1_hp_bar.png?v=l1pak1998', 'rpg/ui/l1_mp_bar.png?v=l1pak1998',
            'rpg/ui/l1_exp_bar.png?v=l1pak1998', 'rpg/ui/l1_dock_left.png?v=l1pak1998', 'rpg/ui/l1_dock_right_grid.png?v=l1pak1998', 'rpg/ui/l1_slate_tile.png?v=l1pak1998',
            'rpg/ui/l1_chat_slate_tile.png?v=l1pak1998', 'rpg/ui/l1_window_frame_9slice.png?v=l1pak1998', 'rpg/ui/l1_window_frame_thin_9slice.png?v=l1pak1998', 'rpg/ui/l1_close_ear.png?v=l1pak1998',
            'rpg/ui/l1_scroll_spear.png?v=l1pak1998', 'rpg/ui/l1_scroll_spear_gold.png?v=l1pak1998', 'rpg/ui/l1_stat_medallions.png?v=l1pak1998', 'rpg/ui/l1_menu_icons.png?v=l1pak1998',
            'rpg/ui/l1_buff_icons.png?v=l1pak1998', 'rpg/ui/l1_ime_zh.png?v=l1pak1998', 'rpg/ui/l1_day_night.png?v=l1pak1998', 'rpg/ui/l1_lawful_badge.png?v=l1pak1998',
            'rpg/ui/l1_parchment_bg.png?v=l1pak1998', 'rpg/ui/l1_btn_restart.png?v=l1pak1998', 'rpg/ui/l1_btn_quit.png?v=l1pak1998', 'rpg/ui/l1_btn_cancel.png?v=l1pak1998',
            'rpg/ui/l1_chat_up.png?v=l1pak1998', 'rpg/ui/l1_zone_safety.png?v=l1pak1998', 'rpg/ui/l1_zone_combat.png?v=l1pak1998', 'rpg/hd/tiles/grass_hd.webp',
            'rpg/hd/tiles/cobble_hd.webp', 'rpg/hd/tiles/water_hd.webp', 'rpg/hd/tiles/oak_tree_hd.webp', 'rpg/hd/tiles/ruin_pillar_hd.webp',
            'rpg/hd/tiles/stone_wall_hd.webp', 'rpg/hd/tiles/dungeon_floor_hd.webp', 'rpg/hd/tiles/dungeon_pillar_hd.webp', 'rpg/ui/l1_icon_autocombat.png?v=l1pak1998',
            'rpg/ui/l1_btn_9slice.png?v=l1pak1998', 'rpg/ui/l1_btn_active_9slice.png?v=l1pak1998', 'rpg/ui/l1_bag_cell.png?v=l1pak1998', 'rpg/ui/l1_bag_shell.png?v=l1pak1998',
            'rpg/ui/l1_dock_right_grid_hd.png?v=l1hd2', 'rpg/ui/l1_stat_medallions_hd.png?v=l1hd2', 'rpg/ui/l1_menu_icons_hd.png?v=l1hd2', 'rpg/ui/l1_buff_icons_hd.png?v=l1hd2',
            'rpg/ui/l1_window_frame_9slice_hd.png?v=l1hd2', 'rpg/ui/l1_window_frame_thin_9slice_hd.png?v=l1hd2', 'rpg/ui/l1_close_ear_hd.png?v=l1hd2', 'rpg/ui/l1_scroll_spear_hd.png?v=l1hd2',
            'rpg/ui/l1_scroll_spear_gold_hd.png?v=l1hd2', 'rpg/ui/l1_day_night_hd.png?v=l1hd2', 'rpg/ui/l1_parchment_bg_hd.png?v=l1hd2', 'rpg/ui/l1_bag_cell_hd.png?v=l1hd2',
            'rpg/ui/l1_bag_shell_hd.png?v=l1hd2', 'rpg/ui/l1_login_plaque_primary_hd.png?v=l1hd3', 'rpg/ui/l1_login_plaque_secondary_hd.png?v=l1hd3', 'rpg/ui/l1_btn_9slice_hd.png?v=l1hd3',
            'rpg/ui/l1_btn_active_9slice_hd.png?v=l1hd3', 'rpg/ui/l1_slate_tile_hd.png?v=l1hd3', 'rpg/ui/l1_chat_slate_tile_hd.png?v=l1hd3', 'rpg/ui/l1_hp_bar_hd.png?v=l1hd3',
            'rpg/ui/l1_mp_bar_hd.png?v=l1hd3', 'rpg/ui/l1_exp_bar_hd.png?v=l1hd3', 'rpg/ui/l1_zone_safety_hd.png?v=l1hd3', 'rpg/ui/l1_zone_combat_hd.png?v=l1hd3',
            'rpg/ui/l1_lawful_badge_hd.png?v=l1hd3', 'rpg/ui/l1_ime_zh_hd.png?v=l1hd3', 'rpg/ui/l1_btn_restart_hd.png?v=l1hd3', 'rpg/ui/l1_btn_quit_hd.png?v=l1hd3',
            'rpg/ui/l1_btn_cancel_hd.png?v=l1hd3', 'rpg/ui/l1_boss_blackelder_hd.jpg?v=l1boss8', 'rpg/ui/l1_boss_baphomet_hd.jpg?v=l1boss8', 'rpg/ui/l1_boss_dk_hd.jpg?v=l1boss8',
            'rpg/ui/l1_boss_elder_hd.jpg?v=l1boss8', 'rpg/ui/l1_boss_kurt_hd.jpg?v=l1boss8', 'rpg/ui/l1_boss_giltas_hd.jpg?v=l1boss8', 'rpg/ui/l1_boss_antaras_hd.jpg?v=l1boss8',
            'rpg/ui/l1_boss_fafurion_hd.jpg?v=l1boss8', 'rpg/ui/l1_boss_lindvior_hd.jpg?v=l1boss8', 'rpg/ui/l1_boss_valakas_hd.jpg?v=l1boss8', 'rpg/ui/fonts/Cubic_11.woff2?v=cubic11v1500'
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
    var openingPromise = null;

    async function openRpgScene(options) {
        options = options || {};
        if (activeSession) {
            if (activeSession.applyHallTargetOptions && (options.initialHallMode || options.selectedBossId)) {
                activeSession.applyHallTargetOptions({
                    hallMode: options.initialHallMode,
                    selectedBossId: options.selectedBossId
                });
            }
            if (options.autoOpenBossHall && activeSession.openBossHallModal) {
                activeSession.openBossHallModal();
            }
            return { ok: true, alreadyOpen: true };
        }
        if (openingPromise) {
            return await openingPromise;
        }
        openingPromise = openRpgSceneInternal(options).finally(function () {
            openingPromise = null;
        });
        return await openingPromise;
    }

    async function openRpgSceneInternal(options) {
        if (root.L1_DOCK && typeof root.L1_DOCK.closeBossBoard === 'function') {
            try { root.L1_DOCK.closeBossBoard(); } catch (eCb) {}
        }

        var runtime = root.MOD_RUNTIME;
        var modeCtrl = root.L1_MODE_CTRL || null;
        var embeddedClient = !!(modeCtrl && typeof modeCtrl.isEmbeddedClientReady === 'function' && modeCtrl.isEmbeddedClientReady() && root.L1_DOCK);
        var iso = root.MOD_ISO;
        if (!iso) {
            return { ok: false, reason: 'missing_rpg_modules' };
        }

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
        var directEntry = (options && options.directBossEntry && options.directBossEntry.bossId) ? options.directBossEntry : null;
        var shouldAutoOpenBossHall = directEntry ? false : (options.autoOpenBossHall !== undefined ? !!options.autoOpenBossHall : (!trialSpec && !options.mapId));
        var initBgmBossId = (directEntry && directEntry.bossId) || ((options.mapId === 'boss_hall') ? ((options.mapOpts && options.mapOpts.bossId) || options.selectedBossId || 'blackelder') : 'town_talking');
        var hallDestMap = { rush: '連戰試煉', toi: '傲慢之塔', siege: '肯特／風木攻守城', chronicle: '英靈名冊' };
        var loaderDestName = hallDestMap[options.initialHallMode] || '討伐殿堂';
        if (directEntry && directEntry.bossId && root.MOD_BOSS_HALL && typeof root.MOD_BOSS_HALL.getBossSpec === 'function') {
            var dSpec = root.MOD_BOSS_HALL.getBossSpec(directEntry.bossId);
            if (dSpec && dSpec.name) loaderDestName = dSpec.name;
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

        var hudLayer = document.createElement('div');
        hudLayer.id = 'mod-rpg-hud';
        hudLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:10;';
        host.appendChild(hudLayer);

        var bootLoaderEl = document.createElement('div');
        bootLoaderEl.id = 'rpg-boot-loader';
        bootLoaderEl.style.cssText = 'position:absolute;inset:0;z-index:25;background:rgba(10,8,6,0.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:#f5ebd4;transition:opacity .18s;pointer-events:auto;';
        bootLoaderEl.innerHTML = [
            '<div id="rpg-boot-title" style="font-size:16px;font-weight:700;letter-spacing:0.5px;color:#f5d57a"></div>',
            '<div style="width:240px;height:10px;background:#1c1610;border:1px solid #785c32;border-radius:2px;overflow:hidden">',
            '  <div id="rpg-boot-bar" style="width:8%;height:100%;background:linear-gradient(90deg,#8b5a1e,#d9a441,#fde68a);transition:width .08s linear"></div>',
            '</div>',
            '<div id="rpg-boot-pct" style="font-size:12px;color:#e2c383;font-family:ui-monospace,Consolas,monospace">0%</div>'
        ].join('');
        var bootTitleEl = bootLoaderEl.querySelector('#rpg-boot-title');
        if (bootTitleEl) bootTitleEl.textContent = '正在前往【' + loaderDestName + '】…';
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
                bossId: initBgmBossId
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

        var sharedBuffDockEl = null;
        var phaserGame = null;
        var phaserHandle = null;
        var hud = null;
        var ctx = null;
        function destroyCurrentPhaser() {
            if (phaserHandle && root.MOD_RPG_SCENE_ASSETS && typeof root.MOD_RPG_SCENE_ASSETS.destroyPhaserClean === 'function') {
                root.MOD_RPG_SCENE_ASSETS.destroyPhaserClean(phaserHandle);
            } else if (phaserGame && typeof phaserGame.destroy === 'function') {
                try { phaserGame.destroy(true); } catch (e2) {}
            }
            phaserHandle = null;
            phaserGame = null;
        }
        async function rollbackOpen() {
            try { if (hud && typeof hud.cleanupHud === 'function') hud.cleanupHud(); } catch (e0) {}
            try { if (ctx && ctx.devConsole && typeof ctx.devConsole.destroy === 'function') ctx.devConsole.destroy(); } catch (e1) {}
            destroyCurrentPhaser();
            try { if (sharedBuffDockEl) sharedBuffDockEl.innerHTML = ''; } catch (e3) {}
            try {
                if (typeof document !== 'undefined' && document.documentElement) {
                    document.documentElement.classList.remove('l1-rpg-live-buffs');
                    document.documentElement.classList.remove('l1-rpg-modal-open');
                }
            } catch (e4) {}
            try { if (host && host.parentNode) host.parentNode.removeChild(host); } catch (e5) {}
            try {
                if (modeCtrl && typeof modeCtrl.exitRpg === 'function') {
                    await modeCtrl.exitRpg({ idleWasRunning: idleWasRunning });
                } else if (runtime) {
                    await runtime.switchMode(runtime.MODES.IDLE, {
                        onEnter: function () {
                            if (idleWasRunning && typeof startGameTimers === 'function') startGameTimers();
                        }
                    });
                }
            } catch (e6) {}
        }

        try {
        var PhaserLib;
        var loaded = await Promise.all([ensureRpgSubmodulesLoaded(), ensurePhaserLoaded()]);
        PhaserLib = loaded[1];
        if (root.MOD_RPG_DATA && typeof root.MOD_RPG_DATA.ensureL1PixelFont === 'function') {
            await root.MOD_RPG_DATA.ensureL1PixelFont();
        }

        var maps = root.MOD_MAPS;
        var combatApi = root.MOD_COMBAT;
        var D = root.MOD_RPG_DATA;
        var HUD_MOD = root.MOD_RPG_SCENE_HUD;
        var HALL_MODAL_MOD = root.MOD_RPG_SCENE_HALL_MODAL;
        var REPORT_MOD = root.MOD_RPG_SCENE_REPORT;
        var ASSETS_MOD = root.MOD_RPG_SCENE_ASSETS;
        var RENDERER_MOD = root.MOD_RPG_SCENE_RENDERER;
        var ENTITIES_MOD = root.MOD_RPG_SCENE_ENTITIES;
        var VFX_MOD = root.MOD_RPG_SCENE_VFX;
        if (!maps || !combatApi || !root.MOD_RPG_BOSS_AI || !root.MOD_RPG_COMPANION_AI
            || !D || typeof D.readSandboxPlayerPreset !== 'function'
            || !HUD_MOD || typeof HUD_MOD.buildHudHtml !== 'function' || typeof HUD_MOD.createHudController !== 'function'
            || !HALL_MODAL_MOD || typeof HALL_MODAL_MOD.createHallModalController !== 'function'
            || !REPORT_MOD || typeof REPORT_MOD.createReportController !== 'function'
            || !ASSETS_MOD || typeof ASSETS_MOD.createMethods !== 'function'
            || !RENDERER_MOD || typeof RENDERER_MOD.createMethods !== 'function'
            || !ENTITIES_MOD || typeof ENTITIES_MOD.createMethods !== 'function'
            || !VFX_MOD || typeof VFX_MOD.createMethods !== 'function') {
            await rollbackOpen();
            return { ok: false, reason: 'missing_rpg_submodules', message: '2D 討伐殿堂模組版本不符或載入不完整，請重新整理頁面後再試' };
        }
        var mapData = maps.createMapById
            ? maps.createMapById(options.mapId || 'talking_island_outskirts', options.seed || 20261128, options.mapOpts)
            : maps.createTalkingIslandOutskirts(options.seed || 20261128);

        var preset = (trialSpec && trialSpec.hero)
            ? Object.assign({}, trialSpec.hero, { hasLivePlayer: false, isTrialLoadout: true })
            : D.readSandboxPlayerPreset(options.powerTier || 'lv55');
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
        var isLowLvNewbie = !!(hasLiveRole && !trialSpec && Number(preset.lv || 1) < 15);
        var initHallMode = (!isLowLvNewbie && (options.initialHallMode === 'rush' || options.initialHallMode === 'chronicle' || options.initialHallMode === 'single' || options.initialHallMode === 'toi' || options.initialHallMode === 'siege'))
            ? options.initialHallMode
            : 'single';
        var hallState = {
            hallMode: initHallMode,
            selectedBossId: (trialSpec && trialSpec.bossId) || options.selectedBossId || (options.mapOpts && options.mapOpts.bossId) || 'blackelder',
            selectedDifficulty: (trialSpec && trialSpec.difficulty) || options.difficulty || (hasLiveRole && !trialSpec && !isLowLvNewbie ? 'authentic' : 'practice'),
            formalEntry: false,
            trialLabel: trialSpec ? (trialSpec.label || '試穿配裝') : null,
            sandboxPowerTier: preset.powerTier || 'lv55',
            lastReport: null
        };
        var gs = root.L1_GAME_SETTINGS, rawInitialQuality = options.quality || (gs && gs.getQualityMode && { eco: 'powersave', classic: 'classic' }[gs.getQualityMode()]) || 'hd2d';
        var initialQuality = D.QUALITY_LABELS[rawInitialQuality] ? rawInitialQuality : 'hd2d';
        var initialMorph = options.morph !== undefined ? options.morph : (preset.morph || null);
        var initialWpnKey = options.wpnKey || preset.wpnKey || 'sword1';
        preset.speedTilesPerSec = initialMorph ? D.MORPH_WALK_SPEED : D.BASE_WALK_SPEED;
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

        hudLayer.innerHTML = HUD_MOD.buildHudHtml({
            embeddedClient: embeddedClient,
            mapData: mapData,
            initialQuality: initialQuality,
            initialMorph: initialMorph,
            QUALITY_LABELS: D.QUALITY_LABELS,
            options: options,
            hallState: hallState
        });

        var initialSeed = options.seed != null
            ? options.seed
            : (((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 20261128);
        var engine = combatApi.createCombatEngine({
            map: mapData,
            iso: iso,
            runtime: runtime,
            seed: initialSeed,
            playerStats: preset,
            autoCast: !!(root.MOD_RPG_COMPANION_AI && root.MOD_RPG_COMPANION_AI.loadAutoCast()),
            bossHallConfig: mapData.isBossHall ? {
                bossId: hallState.selectedBossId,
                difficulty: hallState.selectedDifficulty,
                formalMode: hallState.formalEntry
            } : null
        });
        engine.spawnMobs(options.mobCount || 12);

        // 本尊單人進場時也保留空隊伍。測試小隊只給沙盒。
        var liveCompList = D.readCompanionsFromPlayer();
        var initialPartyPreset = hasLiveRole ? 'live_party' : (options.partyPreset || 'royal_duo');
        var initialCompList = hasLiveRole ? liveCompList : D.buildPresetCompanions(initialPartyPreset, engine.player.lv);
        if (engine.setCompanions) engine.setCompanions(initialCompList);

        var saveBridge = root.MOD_SAVE_BRIDGE
            ? root.MOD_SAVE_BRIDGE.createSaveBridge({ runtime: runtime, snapshots: root.MOD_SNAPSHOTS })
            : null;
        if (options.syncLive && saveBridge) {
            await saveBridge.enableLiveSync({ skipSnapshot: !!options.skipSnapshot });
        }

        // 統一共享 Session 上下文（各子模組共用同一份可變狀態）
        ctx = {
            D: D,
            BUNDLES: BUNDLES,
            runtime: runtime,
            modeCtrl: modeCtrl,
            embeddedClient: embeddedClient,
            iso: iso,
            maps: maps,
            combatApi: combatApi,
            bossHallApi: bossHallApi,
            resolveLedgerScopeKey: resolveLedgerScopeKey,
            bossHallLedger: bossHallLedger,
            hallState: hallState,
            options: options,
            initialQuality: initialQuality,
            initialMorph: initialMorph,
            initialWpnKey: initialWpnKey,
            initialPartyPreset: initialPartyPreset,
            originX: originX,
            originY: originY,
            W: W,
            H: H,
            avatarName: avatarName,
            shouldAutoOpenBossHall: shouldAutoOpenBossHall,
            stageMountEl: stageMountEl,
            sharedBuffDockEl: sharedBuffDockEl,
            host: host,
            canvasWrap: canvasWrap,
            hudLayer: hudLayer,
            bootLoaderEl: bootLoaderEl,
            bootBarEl: bootBarEl,
            bootPctEl: bootPctEl,
            PhaserLib: PhaserLib,
            engine: engine,
            saveBridge: saveBridge,
            // 可變共享狀態
            mapData: mapData,
            hasLiveRole: hasLiveRole,
            sceneRef: null,
            devConsole: null,
            lastFormalCommitOk: true,
            hotbarEl: null,
            hallTacticState: null,
            ui: null,
            hud: null,
            getActiveSession: function () { return activeSession; },
            closeRpgScene: closeRpgScene
        };

        hud = HUD_MOD.createHudController(ctx);
        ctx.hud = hud;
        ctx.dpsCtrl = (root.MOD_RPG_DPS && typeof root.MOD_RPG_DPS.createDpsPanelController === 'function') ? root.MOD_RPG_DPS.createDpsPanelController(ctx) : null;
        ctx.siegeHudCtrl = (root.MOD_RPG_SIEGE_HUD && typeof root.MOD_RPG_SIEGE_HUD.createSiegeHudController === 'function') ? root.MOD_RPG_SIEGE_HUD.createSiegeHudController(ctx) : null;
        var ui = hud.ui;

        var sceneDef = Object.assign(
            {
                Extends: PhaserLib.Scene,
                initialize: function IsoCombatScene() {
                    PhaserLib.Scene.call(this, { key: 'IsoCombatScene' });
                }
            },
            ASSETS_MOD.createMethods(ctx),
            {
            create: function () {
                ctx.sceneRef = this;
                this._boundsCache = new Map(); this._ingestedBundles = new Set(); // 兩者必須同時清空，否則預載階段讀入的定位資料會遺失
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
                var initBossBg = !!(ctx.mapData && ctx.mapData.isBossHall);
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
                this.groundTelegraphGfx = this.add.graphics().setDepth(-40000);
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
                    var initFDef = D.AUTHENTIC_DK_8DIR_MORPHS[ui.appearance.morph];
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
                    font: '12px ' + D.L1_PIXEL_FONT_STACK,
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
                var camFocus = hud.computeOpeningCamFocus(engine.player.u, engine.player.v);
                if (!ui.manualZoomLocked) ui.zoom = hud.resolveOpeningZoom(ctx.mapData);
                this.cameras.main.setZoom(ui.zoom);
                this.centerCameraSafely(camFocus.x, camFocus.y);
                hud.syncHud();
                hud.renderMinimap();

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
                    var inMap = (tile.u >= 0 && tile.v >= 0 && tile.u < ctx.mapData.width && tile.v < ctx.mapData.height);
                    ui.hoverTile = inMap ? tile : null;
                    if (self.game && self.game.canvas) {
                        var prop = inMap ? ctx.mapData.getProp(tile.u, tile.v) : 0;
                        if (hoverMob) self.game.canvas.style.cursor = D.CURSOR_SWORD_ATTACK;
                        else if (inMap && (prop === maps.PROP.PORTAL || prop === maps.PROP.DUNGEON_PORTAL)) self.game.canvas.style.cursor = D.CURSOR_PORTAL;
                        else if (inMap && ctx.mapData.isWalkable(tile.u, tile.v)) self.game.canvas.style.cursor = D.CURSOR_GROUND_MOVE;
                        else self.game.canvas.style.cursor = 'not-allowed';
                    }
                });

                this.input.on('pointerdown', function (pointer) {
                    if (ui.rushModalOpen) return;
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
                        hud.syncHud();
                        return;
                    }
                    var gPos = iso.worldToGrid(wp.x, wp.y, originX, originY);
                    var tile = { u: Math.floor(gPos.u), v: Math.floor(gPos.v) };
                    if (tile.u >= 0 && tile.v >= 0 && tile.u < ctx.mapData.width && tile.v < ctx.mapData.height) {
                        ui.mouseHoldMove = true;
                        ui.mouseHoldActive = false;
                        ui.mouseDownTime = performance.now();
                        ui.mouseHoldTimer = 0;
                        var mr = engine.dispatchCommand({
                            type: 'move_tile', u: tile.u, v: tile.v,
                            exactU: gPos.u, exactV: gPos.v, cancelAuto: true
                        });
                        if (mr && mr.autoCombatDisabled) hud.showToast('已切換為手動移動', '#fbbf24');
                        if (mr.ok && mr.pathResult) {
                            var clickWorld = mr.pathResult.found
                                ? wp
                                : (engine.state.path.length ? iso.gridToWorld(engine.state.path[engine.state.path.length - 1].u, engine.state.path[engine.state.path.length - 1].v, originX, originY) : wp);
                            self.clickMarker = { x: clickWorld.x, y: clickWorld.y, color: mr.pathResult.found ? 0x38bdf8 : 0xf59e0b, ttl: 0.45, maxTtl: 0.45 };
                        }
                        hud.syncHud();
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
                    if (ui.rushModalOpen || (hud && hud.isAnyModalOpen && hud.isAnyModalOpen())) return;
                    if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
                    if (D.isTypingElement(document.activeElement)) return;
                    var k = ev.key;
                    if (k === 'F1' || k === 'F2' || k === 'F3') {
                        ev.preventDefault();
                        hud.switchHotbarPage(Number(k.slice(1)));
                        hud.showToast('快捷列切換至 ' + k, '#f3e5c2');
                        return;
                    }
                    if (/^F(?:[5-9]|1[0-2])$/.test(k)) {
                        ev.preventDefault();
                        hud.triggerHotbarFKey(k);
                        return;
                    }
                    if (k >= '1' && k <= '9') {
                        hud.triggerHotbarSlot(Number(k));
                    } else if (k === '0') {
                        hud.triggerHotbarSlot(10);
                    } else if (k === 'h' || k === 'H') {
                        hud.triggerRecallHome();
                    } else if (k === 'q' || k === 'Q') {
                        hud.triggerTeleportScrollAction();
                    } else if (k === 'e' || k === 'E') {
                        hud.triggerTacticalShieldAction();
                    } else if (k === 'v' || k === 'V') {
                        hud.triggerSquadScatterAction();
                    } else if (k === 'r' || k === 'R') {
                        hud.triggerSynergyUltimateAction();
                    } else if (k === 'z' || k === 'Z' || k === 'x' || k === 'X' || k === 'c' || k === 'C') {
                        var ordMap = { z: 'focus_burst', x: 'guard_leader', c: 'hold_cover' };
                        hud.triggerSquadOrderAction(ordMap[k.toLowerCase()]);
                    } else if (k === 'y' || k === 'Y') {
                        if (ctx.dpsCtrl) ctx.dpsCtrl.toggleOpen();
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
                function fadeOutBootLoader() {
                    if (!bootLoaderEl || !bootLoaderEl.parentNode) return;
                    if (bootBarEl) bootBarEl.style.width = '100%';
                    if (bootPctEl) bootPctEl.textContent = '100%';
                    bootLoaderEl.style.opacity = '0';
                    bootLoaderEl.style.pointerEvents = 'none';
                    setTimeout(function () { if (bootLoaderEl && bootLoaderEl.parentNode) bootLoaderEl.parentNode.removeChild(bootLoaderEl); }, 180);
                }
                if (directEntry && hud && typeof hud.enterBossHall === 'function') {
                    var directDone = false;
                    var finishDirect = function (enterRes) {
                        if (directDone) return;
                        directDone = true;
                        fadeOutBootLoader();
                        if (!enterRes || enterRes.ok === false) { hallState.hallMode = 'single'; hallState.selectedBossId = directEntry.bossId; hud.openBossHallModal(); }
                    };
                    var directTimer = setTimeout(function () { finishDirect({ ok: false, reason: 'timeout' }); }, 8000);
                    Promise.resolve(hud.enterBossHall(directEntry.bossId, directEntry.difficulty || 'authentic', !!directEntry.formalMode, false, null, !!directEntry.useIntel)).then(function (r) { clearTimeout(directTimer); finishDirect(r); }).catch(function () { clearTimeout(directTimer); finishDirect({ ok: false }); });
                } else {
                    if (bootLoaderEl && bootLoaderEl.parentNode) {
                        if (bootBarEl) bootBarEl.style.width = '100%';
                        if (bootPctEl) bootPctEl.textContent = '100%';
                        if (shouldAutoOpenBossHall) {
                            bootLoaderEl.style.display = 'none';
                            bootLoaderEl.parentNode.removeChild(bootLoaderEl);
                        } else {
                            fadeOutBootLoader();
                        }
                    }
                    if (shouldAutoOpenBossHall) {
                        hud.openBossHallModal();
                    }
                }
                this._postCreateTimer = setTimeout(function () {
                    self._postCreateTimer = null;
                    if (self && self.scheduleDeferredAssets) self.scheduleDeferredAssets();
                }, 16);
            }
            },
            RENDERER_MOD.createMethods(ctx),
            ENTITIES_MOD.createMethods(ctx),
            VFX_MOD.createMethods(ctx)
        );
        var IsoCombatScene = new PhaserLib.Class(sceneDef);

        var initGameW = Math.max(320, (embeddedClient && stageMountEl && stageMountEl.clientWidth > 0) ? stageMountEl.clientWidth : (window.innerWidth || 1280));
        var initGameH = Math.max(240, (embeddedClient && stageMountEl && stageMountEl.clientHeight > 0) ? stageMountEl.clientHeight : (window.innerHeight || 800));
        var gameCfg = {
            type: PhaserLib.AUTO, parent: canvasWrap, width: initGameW, height: initGameH, backgroundColor: '#090f1d',
            scale: { mode: PhaserLib.Scale.RESIZE, autoCenter: PhaserLib.Scale.CENTER_BOTH }, scene: [IsoCombatScene]
        };
        phaserHandle = (ASSETS_MOD && typeof ASSETS_MOD.createPhaserTracked === 'function')
            ? ASSETS_MOD.createPhaserTracked(PhaserLib, gameCfg)
            : { game: new PhaserLib.Game(gameCfg), tracked: [], PhaserLib: PhaserLib };
        phaserGame = phaserHandle.game;

        hud.bindOverlayChromeEvents();

        var rpgDockAdapter = embeddedClient ? {
            getSnapshot: function () {
                var p = engine.player;
                var curMap = ctx.mapData;
                var liveOn = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
                var mhp = Math.max(1, Math.floor(Number(p.mhp) || 1));
                var hp = Math.max(0, Math.floor(Number(p.hp) || 0));
                var mmp = Math.max(1, Math.floor(Number(p.mmp) || 1));
                var mp = Math.max(0, Math.floor(Number(p.mp) || 0));
                var expPct = Math.max(0, Math.min(100, (Number(p.exp || 0) / Math.max(1, Number(p.nextExp || 1))) * 100));
                var inSafe = !!(curMap && curMap.getGround && curMap.getGround(Math.floor(p.u), Math.floor(p.v)) === maps.GROUND.SAFE);
                var tgt = null;
                for (var mi = 0; mi < engine.state.mobs.length; mi++) {
                    if (engine.state.mobs[mi].uid === engine.state.targetMobUid) { tgt = engine.state.mobs[mi]; break; }
                }
                var targetTxt = (tgt && tgt.state !== combatApi.MOB_STATES.DEAD)
                    ? ('目標：' + tgt.name + ' Lv.' + tgt.lv + '｜HP ' + Math.floor(tgt.hp) + '/' + Math.floor(tgt.maxHp) + '｜狀態 ' + tgt.state + (tgt.preciseUntil > 0 ? ' [精準目標+25%]' : ''))
                    : '目標：無（左鍵移動／Tab 切怪／Space 攻擊／1-0 技能／H 回安全區）';
                return {
                    mapTitle: curMap ? curMap.title : '討伐殿堂',
                    lv: Math.max(1, Math.floor(Number(p.lv) || 1)),
                    expPct: expPct,
                    ac: Math.floor(Number(p.ac != null ? p.ac : -10)),
                    mr: Math.floor(Number(p.mr != null ? p.mr : 0)),
                    pots: Math.max(0, Math.floor(Number(p.potions) || 0)),
                    potsText: (p.unlimitedPracticePot && !(p.potions > 0)) ? '∞' : null,
                    kills: Math.max(0, Math.floor(Number(p.kills) || 0)),
                    gold: Math.max(0, Math.floor(Number(p.gold) || 0)),
                    roleText: String(p.name || '冒險者') + (liveOn ? ' · 正式' : (hallState.trialLabel ? ' · 試穿' : (ctx.hasLiveRole ? ' · 練習' : ' · 測試'))),
                    hp: hp,
                    mhp: mhp,
                    mp: mp,
                    mmp: mmp,
                    zone: inSafe ? 'safe' : 'combat',
                    autoCombat: !!(engine.state && engine.state.autoCombat),
                    showSandboxLvBtn: !(liveOn || hallState.trialLabel || ctx.hasLiveRole),
                    targetText: targetTxt
                };
            },
            renderHotbar: function (containerEl, page) {
                if (containerEl) ctx.hotbarEl = containerEl;
                ui.hotbarPage = Number(page) || 1;
                hud.rebuildHotbarButtons();
                hud.syncHud();
            },
            syncHotbar: function () {
                // 技能冷卻與藥水計數已在 syncHud() 內直接寫入 hotbarBtns 節點
            },
            switchHotbarPage: function (page) {
                hud.switchHotbarPage(page);
            },
            toggleAutoCombat: function () {
                hud.triggerHotbarSlot(10);
            },
            cycleSandboxTier: function () {
                var orderT = (bossHallApi && bossHallApi.SANDBOX_POWER_ORDER) ? bossHallApi.SANDBOX_POWER_ORDER : ['lv35', 'lv55', 'lv75'];
                var curIdx = orderT.indexOf(hallState.sandboxPowerTier || 'lv55');
                var nextTier = orderT[(curIdx + 1) % orderT.length];
                hud.applySandboxPowerTier(nextTier, false);
            }
        } : null;

        if (embeddedClient && root.L1_DOCK && typeof root.L1_DOCK.setMode === 'function') {
            root.L1_DOCK.setMode('rpg', rpgDockAdapter);
        }

        if (root.MOD_DEV_CONSOLE) {
            ctx.devConsole = root.MOD_DEV_CONSOLE.create({
                onDebugFlagsChange: function (nextFlags) { ui.debugFlags = nextFlags; },
                teleportToSpawn: function () { engine.dispatchCommand({ type: 'use_skill', skillId: 'item_home_scroll' }); },
                setMobCount: function (n) {
                    engine.spawnMobs(n);
                    if (ctx.sceneRef) { ctx.sceneRef.rebuildMobVisuals(); ctx.sceneRef.applyQualityVisuals(ui.quality); }
                }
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
                hud.applyPlayerStatsObj(spec.hero);
                if (spec.hero.wpnKey || spec.hero.avatar) {
                    hud.setAppearance({
                        avatar: spec.hero.avatar || ui.appearance.avatar,
                        wpnKey: spec.hero.wpnKey || ui.appearance.wpnKey,
                        morph: null
                    });
                }
            }
            var res = await hud.enterBossHall(spec.bossId || 'blackelder', spec.difficulty || 'practice', false, false);
            hud.syncHud();
            return res;
        }

        activeSession = {
            game: phaserGame,
            host: host,
            engine: engine,
            saveBridge: saveBridge,
            ui: ui,
            applyQuality: hud.applyQuality,
            setAppearance: hud.setAppearance,
            applyCompanionPreset: hud.applyCompanionPreset,
            switchMap: hud.switchMap,
            enterBossHall: hud.enterBossHall,
            startBossRush: hud.startBossRush,
            applyTrialLoadoutAndEnter: applyTrialLoadoutAndEnter,
            applyHallTargetOptions: function (opts) {
                if (!opts) return;
                if (opts.hallMode === 'single' || opts.hallMode === 'rush' || opts.hallMode === 'chronicle') {
                    hallState.hallMode = opts.hallMode;
                }
                if (opts.selectedBossId && bossHallApi && bossHallApi.BOSS_CATALOG && bossHallApi.BOSS_CATALOG[opts.selectedBossId]) {
                    hallState.selectedBossId = opts.selectedBossId;
                }
            },
            openBossHallModal: hud.openBossHallModal,
            applySandboxPowerTier: hud.applySandboxPowerTier,
            getLastBattleReport: function () { return hallState.lastReport; },
            getTrialLabel: function () { return hallState.trialLabel || null; },
            getMap: function () { return ctx.mapData; },
            cleanup: function () {
                ui.ready = false;
                ctx.sceneRef = null;
                ctx.hallTacticState = null;
                try { if (engine && typeof engine.dispatchCommand === 'function') engine.dispatchCommand({ type: 'clear_manual_tactic' }); } catch (eTac) {}
                if (sharedBuffDockEl) sharedBuffDockEl.innerHTML = '';
                if (typeof document !== 'undefined' && document.documentElement) {
                    document.documentElement.classList.remove('l1-rpg-live-buffs');
                    document.documentElement.classList.remove('l1-rpg-modal-open');
                }
                hud.cleanupHud();
                if (ui.toastTimer) { clearTimeout(ui.toastTimer); ui.toastTimer = null; }
            },
            embeddedClient: embeddedClient,
            devConsole: ctx.devConsole,
            idleWasRunning: idleWasRunning,
            destroyPhaserClean: destroyCurrentPhaser
        };

        return { ok: true, sceneId: ctx.mapData.sceneId, mapId: ctx.mapData.mapId, quality: ui.quality, embedded: embeddedClient };
        } catch (initErr) {
            await rollbackOpen();
            return { ok: false, reason: String(initErr && initErr.message || initErr) };
        }
    }

    var closingRpgScene = false;
    async function closeRpgScene(closeOpts) {
        if (closingRpgScene) return { ok: true, alreadyClosing: true };
        if (!activeSession) return { ok: true, alreadyClosed: true };
        closingRpgScene = true;
        closeOpts = closeOpts || {};
        var sess = activeSession;
        activeSession = null;
        try {
            var modeCtrl = root.L1_MODE_CTRL || null;
            // v6.0.3 P0-1：1) 凍結本次 2D 停留計時；2) 同步血魔與存檔；3) 清理 2D 實例；4) 切回 IDLE；5) 移交離線引擎統一結算
            var frozen = (modeCtrl && typeof modeCtrl.freezeRpgReturn === 'function') ? modeCtrl.freezeRpgReturn() : null;
            var returnMapId = (frozen && frozen.entryMap) || '';
            var returnMapName = '原掛機點';
            try {
                if (returnMapId && typeof mapDisplayName === 'function') returnMapName = mapDisplayName(returnMapId) || returnMapId;
                else if (typeof mapState !== 'undefined' && mapState && mapState.current && typeof mapDisplayName === 'function') {
                    returnMapName = mapDisplayName(mapState.current) || mapState.current;
                }
            } catch (eMapNm) {}
            var syncRes = { ok: true, synced: false, saved: true };
            try {
                if (sess.saveBridge) syncRes = sess.saveBridge.syncBeforeExit(sess.engine.player) || syncRes;
            } catch (eSync) { syncRes = { ok: false, synced: true, saved: false }; }

            try { if (sess.cleanup) sess.cleanup(); } catch (e) {}
            try { if (sess.devConsole) sess.devConsole.destroy(); } catch (e) {}
            try {
                var sc = sess.game && sess.game.scene && sess.game.scene.scenes && sess.game.scene.scenes[0];
                if (sc && sc._postCreateTimer) { clearTimeout(sc._postCreateTimer); sc._postCreateTimer = null; }
                if (sc && sc._onWindowBlur) window.removeEventListener('blur', sc._onWindowBlur);
                if (sc && sc._onWindowKeyDown) window.removeEventListener('keydown', sc._onWindowKeyDown);
            } catch (e) {}
            try {
                if (typeof sess.destroyPhaserClean === 'function') sess.destroyPhaserClean();
                else if (sess.game) sess.game.destroy(true);
            } catch (e) {}
            sess.game = null;
            try { if (sess.host && sess.host.parentNode) sess.host.parentNode.removeChild(sess.host); } catch (e) {}

            var syncOk = !syncRes || syncRes.ok !== false;
            var afkApi = root.__afk || (typeof window !== 'undefined' ? window.__afk : null);
            var wantSettle = !!(syncOk && frozen && frozen.eligible && frozen.pendingMs >= 100 && afkApi && typeof afkApi.settleRpgReturn === 'function');
            var keepPendingOnExit = !!(wantSettle || (!syncOk && frozen && frozen.eligible && frozen.pendingMs > 0));
            if (modeCtrl && typeof modeCtrl.exitRpg === 'function') {
                await modeCtrl.exitRpg({ idleWasRunning: sess.idleWasRunning, deferTimerStart: wantSettle, keepPending: keepPendingOnExit, skipStamp: !syncOk });
            } else {
                var runtime = root.MOD_RUNTIME;
                if (runtime) {
                    await runtime.switchMode(runtime.MODES.IDLE, {
                        onEnter: function () {
                            try {
                                if (!wantSettle && sess.idleWasRunning && typeof startGameTimers === 'function') startGameTimers();
                                if (typeof _bgmTick === 'function') _bgmTick();
                            } catch (e) {}
                        }
                    });
                }
            }
            var settleRes = null;
            if (wantSettle) {
                try { settleRes = await afkApi.settleRpgReturn(frozen); } catch (eSet) { settleRes = { ok: false, error: String(eSet) }; }
            } else if (syncOk && modeCtrl && typeof modeCtrl.clearRpgPending === 'function') {
                modeCtrl.clearRpgPending(frozen ? frozen.sessionId : undefined);
            }
            if (modeCtrl && typeof modeCtrl.emitAdventureLog === 'function') {
                var settledDurMs = settleRes && settleRes.ok ? Number(settleRes.ms || settleRes.settledMs || 0) : 0;
                if (settledDurMs >= 1000) {
                    var durTxt = settledDurMs >= 60000 ? ('約 ' + Math.round(settledDurMs / 60000) + ' 分鐘') : ('約 ' + Math.max(1, Math.round(settledDurMs / 1000)) + ' 秒');
                    modeCtrl.emitAdventureLog('【返回' + returnMapName + '】已接續掛機並補算停留期間（' + durTxt + '）收益。');
                } else {
                    modeCtrl.emitAdventureLog('【返回' + returnMapName + '】已回到' + returnMapName + '。');
                }
            }
            if (closeOpts.openBagAfter && typeof window !== 'undefined') {
                setTimeout(function () {
                    try {
                        var bagTab = (closeOpts.openBagTab === 'armors') ? 'armors' : 'weapons';
                        var isDesk = !!(window.L1_WIN_MGR && typeof window.L1_WIN_MGR.isDesktopActive === 'function' && window.L1_WIN_MGR.isDesktopActive());
                        if (isDesk && typeof window.L1_WIN_MGR.open === 'function') { window.L1_WIN_MGR.open('bag', bagTab); return; }
                        if (typeof document !== 'undefined') {
                            var navR = document.querySelector('#m-nav .m-nav-btn[data-view="right"]'); if (navR && navR.click) navR.click();
                            var tabB = document.querySelector('[onclick*="switchTab(\'' + bagTab + '\'"]') || document.querySelector('[onclick*="switchTab(\'weapons\'"]') || document.querySelector('[onclick*="switchTab(\'equip\'"]');
                            if (tabB && tabB.click) tabB.click(); else if (typeof window.switchTab === 'function') window.switchTab(bagTab, tabB || null);
                        }
                    } catch (eBag) {}
                }, 60);
            }
            return { ok: syncOk, sync: syncRes, rpgReturn: settleRes };
        } finally {
            closingRpgScene = false;
        }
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
        getSubmoduleUrls: function () { return SUBMODULE_DEFS.map(function (d) { return d.url; }); },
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
        enterBossHall: async function (bossId, difficulty, formalMode, payTicket, oathIdsOverride, useIntel) {
            return activeSession ? await activeSession.enterBossHall(bossId, difficulty, formalMode, payTicket, oathIdsOverride, useIntel) : { ok: false, reason: 'not_open' };
        },
        startBossRush: async function (rushId, difficulty, formalMode, payTicket, oathIdsOverride) {
            return (activeSession && activeSession.startBossRush) ? await activeSession.startBossRush(rushId, difficulty, formalMode, payTicket, oathIdsOverride) : { ok: false, reason: 'not_open' };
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
