/**
 * rpg/rpg-scene-assets.js — 2D 斜角 RPG 資產預載、預烘焙圖集度量與精靈錨點混入
 *
 * 由 rpg/rpg-scene.js 抽離（零行為變更），透過 createMethods(ctx) 掛載至 IsoCombatScene。
 */
(function (root) {
    'use strict';

    function createMethods(ctx) {
        var D = ctx.D;
        var BUNDLES = ctx.BUNDLES;
        var iso = ctx.iso;
        var originX = ctx.originX;
        var originY = ctx.originY;
        var bootLoaderEl = ctx.bootLoaderEl;
        var bootBarEl = ctx.bootBarEl;
        var bootPctEl = ctx.bootPctEl;
        var PhaserLib = ctx.PhaserLib;
        var engine = ctx.engine;
        var ui = ctx.ui;

        var AUTHENTIC_SPR_8DIR_DEFS = D.AUTHENTIC_SPR_8DIR_DEFS;
        var AUTHENTIC_DK_8DIR_MORPHS = D.AUTHENTIC_DK_8DIR_MORPHS;
        var EXTRA_BUNDLE_OWNED = D.EXTRA_BUNDLE_OWNED;
        var ZONE_TI2F_OWNED = D.ZONE_TI2F_OWNED;
        var ZONE_BOSS_OWNED = D.ZONE_BOSS_OWNED;
        var MORPH_FRONT_SW_DEFS = D.MORPH_FRONT_SW_DEFS;
        var ANIM_8DIR_DEFS = D.ANIM_8DIR_DEFS;
        var COMPANIONS_BUNDLE_ANIM_OWNED = D.COMPANIONS_BUNDLE_ANIM_OWNED;
        var COMPANIONS_BUNDLE_CLASS_OWNED = D.COMPANIONS_BUNDLE_CLASS_OWNED;
        var MOB_SINGLE_DIR_DEFS = D.MOB_SINGLE_DIR_DEFS;
        var isClassAnimMorph = D.isClassAnimMorph;
        var getClassSkillFrameCount = D.getClassSkillFrameCount;
        var getMorphFrameCounts = D.getMorphFrameCounts;

        return {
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
                    if (fileObj && selfScene._arenaBackdropQueued) selfScene._arenaBackdropQueued.delete(fileObj.key);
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
                var needExtraNow = (ctx.mapData.theme === 'dungeon') || !!(ui.appearance.morph && EXTRA_BUNDLE_OWNED[ui.appearance.morph]);
                if (needExtraNow) {
                    this.load.atlas('rpg_extra_bundle', BUNDLES.extraPng, BUNDLES.extraJson);
                    this._extraBundleQueued = true;
                }
                if (ctx.mapData.mapId === 'talking_island_dungeon_2f' && BUNDLES.zoneTi2fPng && BUNDLES.zoneTi2fJson) {
                    this.load.atlas('rpg_zone_ti2f_bundle', BUNDLES.zoneTi2fPng, BUNDLES.zoneTi2fJson);
                    this._zoneTi2fBundleQueued = true;
                }
                if ((ctx.mapData.isBossHall || (ui.appearance.morph && ZONE_BOSS_OWNED[ui.appearance.morph])) && BUNDLES.zoneBossPng && BUNDLES.zoneBossJson) {
                    this.load.atlas('rpg_zone_boss_bundle', BUNDLES.zoneBossPng, BUNDLES.zoneBossJson);
                    this._zoneBossBundleQueued = true;
                }
                if (ctx.mapData.isBossHall) {
                    this.queueBossHallBackdrop(ctx.mapData);
                }
                // 同伴圖集與自訂傭兵於進場建立場景後立即背景補載（透過 refreshLoadedTextures 無縫替換，不阻塞首屏進場）

                // 3. 僅載入「當前地圖」必要 HD 地磚與環境物件 WebP（其餘地圖地磚於進場後背景補齊）
                if (ctx.mapData.theme === 'dungeon') {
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
                var m = targetMap || ctx.mapData;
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
                var bhSpec = (targetMap && targetMap.isBossHall && root.MOD_BOSS_HALL && root.MOD_BOSS_HALL.BOSS_CATALOG)
                    ? root.MOD_BOSS_HALL.BOSS_CATALOG[targetMap.bossId]
                    : null;
                var bossDefaultMap = {
                    dk: ['死亡騎士', '黑騎士'],
                    blackelder: ['黑長者'],
                    elder: ['長老', '長老幻影'],
                    kurt: ['克特'],
                    giltas: ['吉爾塔斯'],
                    antaras: ['安塔瑞斯'],
                    fafurion: ['法利昂'],
                    lindvior: ['林德拜爾'],
                    valakas: ['巴拉卡斯'],
                    kent_siege: ['肯特守護塔', '暴風之刃', '暗黑黑騎士', '毒蛇之牙', '受詛咒的黑暗妖精騎士', '暗殺軍王史雷佛', '墳墓守護者騎士'],
                    windwood_siege: ['風木城門', '風木守護塔', '火焰弓箭手', '暗黑火焰弓箭手', '拉斯塔巴德守門人', '拉斯塔巴德近衛隊', '拉斯塔巴德近衛隊隊長', '血騎士', '闇黑的騎士范德', '冥法軍王海露拜']
                };
                var defaults = (targetMap && targetMap.isBossHall)
                    ? ((bhSpec && Array.isArray(bhSpec.preloadMobs) && bhSpec.preloadMobs.length) ? bhSpec.preloadMobs : (bossDefaultMap[targetMap.bossId] || ['巴風特']))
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
                        var step = sDef.stride || 1;
                        var dStep = sDef.deathStride || step;
                        var maxIdle = criticalOnly ? 1 : (sDef.idle || 3);
                        for (var ii = 0; ii < maxIdle; ii++) {
                            var ik = 'mob_' + mName + '_idle_' + ii;
                            if (!this.hasTex(ik)) { this.load.image(ik, mb + 'idle_' + (ii * step) + '.png'); added++; }
                        }
                        if (!criticalOnly) {
                            for (var ma = 0; ma < sDef.atk; ma++) {
                                var ak = 'mob_' + mName + '_atk_' + ma;
                                if (!this.hasTex(ak)) { this.load.image(ak, mb + 'attack_' + (ma * step) + '.png'); added++; }
                            }
                            if (sDef.sk > 0) {
                                for (var msk = 0; msk < sDef.sk; msk++) {
                                    var skk = 'mob_' + mName + '_sk_' + msk;
                                    if (!this.hasTex(skk)) { this.load.image(skk, mb + 'skill_' + (msk * step) + '.png'); added++; }
                                }
                            }
                            if (sDef.skFx > 0) {
                                var skFxStep = sDef.skFxStride || step;
                                for (var msf = 0; msf < sDef.skFx; msf++) {
                                    var sfk = 'mob_' + mName + '_skfx_' + msf;
                                    if (!this.hasTex(sfk)) { this.load.image(sfk, mb + 'skill_effect_' + (msf * skFxStep) + '.png'); added++; }
                                }
                            }
                            var hCnt = (sDef.hurt === 0) ? 0 : (sDef.giantBoss ? Math.max(1, sDef.hurt || 1) : 1);
                            for (var mh = 0; mh < hCnt; mh++) {
                                var hk = 'mob_' + mName + '_hurt_' + mh;
                                if (!this.hasTex(hk)) { this.load.image(hk, mb + 'hurt_' + (mh * step) + '.png'); added++; }
                            }
                            for (var md = 0; md < sDef.death; md++) {
                                var dk = 'mob_' + mName + '_death_' + md;
                                if (!this.hasTex(dk)) { this.load.image(dk, mb + 'death_' + (md * dStep) + '.png'); added++; }
                            }
                        }
                    }
                }, this);
                // 吉爾塔斯與四大龍專屬原廠法術特效按需載入（流星雨、劇毒漩渦）
                if (!criticalOnly && targetMap && targetMap.isBossHall && (targetMap.bossId === 'giltas' || targetMap.bossId === 'valakas' || targetMap.bossId === 'antaras')) {
                    if ((targetMap.bossId === 'giltas' || targetMap.bossId === 'valakas') && !this._meteorFxQueued) {
                        this._meteorFxQueued = true;
                        var meteorBase = 'assets/fx/' + encodeURIComponent('流星雨') + '/';
                        for (var mfi = 0; mfi < 8; mfi++) {
                            var mfk = 'fx_meteor_' + mfi;
                            if (!this.hasTex(mfk)) { this.load.image(mfk, meteorBase + '762-0_' + (mfi * 2) + '.png'); added++; }
                        }
                    }
                    if ((targetMap.bossId === 'giltas' || targetMap.bossId === 'antaras') && !this._poisonFxQueued) {
                        this._poisonFxQueued = true;
                        var poisBase = 'assets/fx/' + encodeURIComponent('劇毒漩渦') + '/';
                        for (var pfi = 0; pfi < 4; pfi++) {
                            var pfk = 'fx_poison_storm_' + pfi;
                            if (!this.hasTex(pfk)) { this.load.image(pfk, poisBase + 'jdxw_' + pfi + '.png'); added++; }
                        }
                    }
                }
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
                var bdKey = (ctx.mapData && ctx.mapData.isBossHall && ctx.mapData.backdrop) ? ctx.mapData.backdrop.key : null;
                if (bdKey && this.textures.exists(bdKey) && this._arenaHdBakedSceneId !== ctx.mapData.sceneId) {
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

            // 真 8 向精靈每格都是貼邊裁切：走路時以頭頂高度定垂直位置，避免逐格以腳底貼地造成上下彈跳；
            // 死亡騎士系的光劍會把質心拉偏，水平改對齊頭部（其餘變身含雙翼／坐騎，質心較穩）。
            getSpr8Origin: function (def, dir8, texKey, walkIdx) {
                var met = texKey ? this.getTextureMetrics(texKey) : null;
                if (!met) return { ox: 0.5, oy: 0.85 };
                if (walkIdx < 0) return { ox: met.originX, oy: met.originY };
                var cnt = def.walk || 4;
                var base = def.prefix + '_d' + dir8 + '_walk_';
                var seq = this.getWalkSeqOriginFast('spr8:' + base, walkIdx, function () {
                    var ks = [];
                    for (var i = 0; i < cnt; i++) ks.push(base + i);
                    return ks;
                });
                // 長槍、巨劍尖端可能垂得比腳低：預存錨點只算身體，取各格最高的身體高度當上限，避免以武器尖端貼地而整個人飄起
                if (!this._spr8LiftCache) this._spr8LiftCache = new Map();
                var lift = this._spr8LiftCache.get(base);
                if (lift == null) {
                    var sumH = 0, bodyH = 0, got = 0;
                    for (var li = 0; li < cnt; li++) {
                        var lm = this.getTextureMetrics(base + li);
                        if (!lm) continue;
                        got++;
                        sumH += lm.visH;
                        bodyH = Math.max(bodyH, lm.originY * lm.height - lm.minY);
                    }
                    lift = got ? Math.max(0, sumH / got - bodyH) : 0;
                    if (got === cnt) this._spr8LiftCache.set(base, lift);
                }
                var isDk = def.prefix === 'dk8' || def.prefix === 'fdk8';
                return { ox: isDk && met.headCenterX != null ? Math.max(0.05, Math.min(0.95, met.headCenterX / met.width)) : met.originX, oy: seq.oy - lift / met.height };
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
            }
        };
    }

    // v6.0.3 P1-1 + v6.0.6 P2-2/P2-3：僅追蹤 Phaser 啟動期註冊的系統監聽器，並安全處理極速／延遲啟動離場銷毀
    var PHASER_DOC_EV_RE = /^(visibilitychange|(webkit|moz|ms)?(pointerlock|fullscreen)(change|error)|mouse.*|pointer.*|touch.*|key.*)$/i;
    var PHASER_WIN_EV_RE = /^(blur|focus|resize|orientationchange|pagehide|pageshow|beforeunload|unload|mouse.*|pointer.*|touch.*|key.*|wheel|contextmenu)$/i;
    var PROJECT_SCRIPT_RE = /(?:^|[\s(/@\\])(?:mod|ui|core|js|styles)[\\/]/i;

    function isProjectScriptCaller() {
        try {
            var lines = String((new Error()).stack || '').split(/\r?\n/);
            var hitProject = false;
            for (var i = 1; i < lines.length; i++) {
                var ln = lines[i];
                if (!ln || /rpg-scene-assets\.js|isProjectScriptCaller/i.test(ln)) continue;
                if (/phaser/i.test(ln)) return false;
                if (PROJECT_SCRIPT_RE.test(ln)) hitProject = true;
            }
            return hitProject;
        } catch (e) { return false; }
    }

    function createPhaserTracked(PhaserLib, cfg) {
        var tracked = [];
        var restored = false;
        var origDocAdd = (typeof document !== 'undefined' && document.addEventListener) ? document.addEventListener : null;
        var origWinAdd = (typeof window !== 'undefined' && window.addEventListener) ? window.addEventListener : null;
        var restoreTimer = null;
        function restoreAddListeners() {
            if (restored) return;
            restored = true;
            if (restoreTimer) { clearTimeout(restoreTimer); restoreTimer = null; }
            if (origDocAdd) document.addEventListener = origDocAdd;
            if (origWinAdd) window.addEventListener = origWinAdd;
        }
        if (origDocAdd) {
            document.addEventListener = function (type, fn, opts) {
                if (PHASER_DOC_EV_RE.test(String(type || '')) && !isProjectScriptCaller()) {
                    tracked.push({ t: document, type: type, fn: fn, opts: opts });
                }
                return origDocAdd.call(document, type, fn, opts);
            };
        }
        if (origWinAdd) {
            window.addEventListener = function (type, fn, opts) {
                if (PHASER_WIN_EV_RE.test(String(type || '')) && !isProjectScriptCaller()) {
                    tracked.push({ t: window, type: type, fn: fn, opts: opts });
                }
                return origWinAdd.call(window, type, fn, opts);
            };
        }
        var game = null;
        try {
            game = new PhaserLib.Game(cfg);
            if (game && game.events && typeof game.events.once === 'function') {
                game.events.once('ready', restoreAddListeners);
            }
            if (typeof setTimeout === 'function') {
                restoreTimer = setTimeout(restoreAddListeners, 600);
            } else {
                restoreAddListeners();
            }
        } catch (err) {
            restoreAddListeners();
            throw err;
        }
        return { game: game, tracked: tracked, PhaserLib: PhaserLib, restoreAddListeners: restoreAddListeners };
    }

    function destroyPhaserClean(handle) {
        if (!handle) return;
        var gameObj = handle.game || null;
        var tracked = handle.tracked || null;
        var pLib = handle.PhaserLib || (typeof window !== 'undefined' ? window.Phaser : null);
        handle.game = null;
        var done = false;
        var deferTimer = null;

        function abortLoaders(g) {
            try {
                if (g && g.scene && Array.isArray(g.scene.scenes)) {
                    for (var si = 0; si < g.scene.scenes.length; si++) {
                        var scObj = g.scene.scenes[si];
                        if (scObj && scObj.load) {
                            if (scObj.load.inflight && typeof scObj.load.inflight.each === 'function') {
                                scObj.load.inflight.each(function (f) {
                                    try { if (f && f.xhrLoader && typeof f.xhrLoader.abort === 'function') f.xhrLoader.abort(); } catch (eAb) {}
                                    try { if (f && f.data && typeof f.data === 'object') { f.data.onload = null; f.data.onerror = null; } } catch (eImg) {}
                                });
                            }
                            if (typeof scObj.load.reset === 'function') scObj.load.reset();
                        }
                    }
                }
            } catch (eLd) {}
        }

        function teardownTrackedAndCamera() {
            if (Array.isArray(tracked)) {
                for (var li = tracked.length - 1; li >= 0; li--) {
                    var rec = tracked[li];
                    try { if (rec && rec.t && rec.t.removeEventListener) rec.t.removeEventListener(rec.type, rec.fn, rec.opts); } catch (eRm) {}
                }
                tracked.length = 0;
            }
            try {
                var tc = pLib && pLib.GameObjects && pLib.GameObjects.Graphics && pLib.GameObjects.Graphics.TargetCamera;
                if (tc) {
                    tc.scene = null;
                    tc.sceneManager = null;
                    tc.scaleManager = null;
                    if (Array.isArray(tc.renderList)) tc.renderList.length = 0;
                    if (Array.isArray(tc.culledObjects)) tc.culledObjects.length = 0;
                    if (typeof tc.removeAllListeners === 'function') tc.removeAllListeners();
                }
            } catch (eCam) {}
        }

        function finalizeDestroy(fromTimeout) {
            if (done) return;
            if (deferTimer) { clearTimeout(deferTimer); deferTimer = null; }
            abortLoaders(gameObj);
            var destroyFailed = false;
            try {
                if (gameObj && gameObj.loop && typeof gameObj.loop.stop === 'function') gameObj.loop.stop();
                if (gameObj && typeof gameObj.destroy === 'function') {
                    gameObj.destroy(true, false);
                    if (gameObj.pendingDestroy && typeof gameObj.step === 'function') {
                        try { gameObj.step(0, 0); } catch (eStep) {}
                    }
                }
            } catch (eD) {
                destroyFailed = true;
            }
            // v6.0.6 P2-3：逾時仍未啟動完成而 destroy 拋錯時不標記 done，保留 ready 回呼重試銷毀
            if (destroyFailed && fromTimeout && gameObj && gameObj.isBooted === false) {
                teardownTrackedAndCamera();
                return;
            }
            done = true;
            try { if (typeof handle.restoreAddListeners === 'function') handle.restoreAddListeners(); } catch (eRs) {}
            try {
                if (gameObj && gameObj.events && typeof gameObj.events.removeAllListeners === 'function') {
                    gameObj.events.removeAllListeners();
                }
            } catch (eEv) {}
            teardownTrackedAndCamera();
            gameObj = null;
        }

        if (gameObj && gameObj.isBooted === false && gameObj.events && typeof gameObj.events.once === 'function') {
            abortLoaders(gameObj);
            try { if (gameObj.loop && typeof gameObj.loop.stop === 'function') gameObj.loop.stop(); } catch (eLp) {}
            try { gameObj.events.once('ready', function () { finalizeDestroy(false); }); } catch (eEvOnce) { finalizeDestroy(false); return; }
            if (typeof setTimeout === 'function') deferTimer = setTimeout(function () { finalizeDestroy(true); }, 450);
            return;
        }
        finalizeDestroy(false);
    }

    var exported = {
        createMethods: createMethods,
        createPhaserTracked: createPhaserTracked,
        destroyPhaserClean: destroyPhaserClean
    };
    root.MOD_RPG_SCENE_ASSETS = exported;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
