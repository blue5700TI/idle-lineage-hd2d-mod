/**
 * rpg/rpg-scene-renderer.js — 2D 斜角 RPG 地表烘焙、物件建置、氛圍光影與三段畫質混入
 *
 * 由 rpg/rpg-scene.js 抽離（零行為變更），透過 createMethods(ctx) 掛載至 IsoCombatScene。
 */
(function (root) {
    'use strict';

    function createMethods(ctx) {
        var D = ctx.D;
        var BUNDLES = ctx.BUNDLES;
        var drawDiamond = D.drawDiamond;
        var L1_PIXEL_FONT_STACK = D.L1_PIXEL_FONT_STACK;
        var embeddedClient = ctx.embeddedClient;
        var iso = ctx.iso;
        var maps = ctx.maps;
        var originX = ctx.originX;
        var originY = ctx.originY;
        var W = ctx.W;
        var H = ctx.H;
        var PhaserLib = ctx.PhaserLib;
        var engine = ctx.engine;
        var ui = ctx.ui;

        return {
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
                if (ctx.mapData && ctx.mapData.isBossHall && ctx.mapData.backdrop && ui.quality === 'hd2d') {
                    // 直接以確定幾何（anchorU/V 與 1920x1080 * scale）計算邊界，不等待大底圖非同步載入完成，
                    // 徹底消除「黑長者／死亡騎士大底圖載入完成當下畫面突襲跳動／位移」
                    var bd = ctx.mapData.backdrop;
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
                added += this.queueMapMonsters(ctx.mapData, { criticalOnly: false });
                // 僅按需預載當前殿堂場地大底圖，不再背景硬抓固定舊 4 王底圖
                if (ctx.mapData && ctx.mapData.isBossHall) {
                    added += this.queueBossHallBackdrop(ctx.mapData);
                }
                added += this.queueSpellFxAssets();
                if (added > 0) this._kickLoader();
            },

            rebuildMapScene: function () {
                if (ctx.mapData.theme === 'dungeon') {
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
                var added = this.queueMapMonsters(ctx.mapData, { criticalOnly: false });
                if (ctx.mapData.isBossHall) added += this.queueBossHallBackdrop(ctx.mapData);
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
                var camFocus2 = ctx.hud.computeOpeningCamFocus(engine.player.u, engine.player.v);
                if (this.cameras && this.cameras.main) this.cameras.main.setZoom(ui.zoom);
                this.centerCameraSafely(camFocus2.x, camFocus2.y);
            },

            bakeClassicGroundLayer: function () {
                if (this.groundImgClassic) { this.groundImgClassic.destroy(); this.groundImgClassic = null; }
                var mapPxW = Math.ceil((ctx.mapData.width + ctx.mapData.height) * (W / 2) + W);
                var mapPxH = Math.ceil((ctx.mapData.width + ctx.mapData.height) * (H / 2) + H);
                var padX = ctx.mapData.height * (W / 2) + W / 2;
                var padY = H / 2;
                var G = maps.GROUND;
                var isDungeon = ctx.mapData.theme === 'dungeon';
                var aTheme = ctx.mapData.isBossHall ? (ctx.mapData.arenaTheme || '') : '';

                var keyC = 'iso_ground_classic_' + ctx.mapData.sceneId;
                if (this._lastClassicGroundKey && this._lastClassicGroundKey !== keyC && this.textures.exists(this._lastClassicGroundKey)) {
                    this.textures.remove(this._lastClassicGroundKey);
                }
                if (this.textures.exists(keyC)) this.textures.remove(keyC);
                this._lastClassicGroundKey = keyC;
                var cTex = this.textures.createCanvas(keyC, mapPxW, mapPxH);
                var gctx = cTex.getContext();
                for (var u = 0; u < ctx.mapData.width; u++) {
                    for (var v = 0; v < ctx.mapData.height; v++) {
                        var center = iso.gridToWorld(u + 0.5, v + 0.5, padX, padY);
                        var gt = ctx.mapData.getGround(u, v);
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
                        } else if (aTheme === 'cursed_sanctuary') {
                            if (gt === G.WATER) { fill = checker ? '#16060c' : '#220810'; stroke = 'rgba(225,29,72,0.22)'; }
                            else if (gt === G.ALTAR) { fill = checker ? '#30101e' : '#250c17'; stroke = 'rgba(244,63,94,0.42)'; }
                            else if (gt === G.ROAD) { fill = checker ? '#312633' : '#281f2a'; stroke = 'rgba(192,132,252,0.32)'; }
                            else if (gt === G.SAFE) { fill = checker ? '#3b3328' : '#332b22'; stroke = 'rgba(217,119,6,0.55)'; }
                            else { fill = checker ? '#211c24' : '#1b171e'; stroke = 'rgba(147,51,234,0.30)'; }
                        } else {
                            if (gt === G.ROAD) { fill = isDungeon ? (checker ? '#443e37' : '#3d3730') : (checker ? '#57534e' : '#4e4a46'); stroke = 'rgba(107,101,95,0.45)'; }
                            else if (gt === G.SAFE) { fill = isDungeon ? (checker ? '#3b3328' : '#332b22') : (checker ? '#2d4a3e' : '#264136'); stroke = 'rgba(217,119,6,0.55)'; }
                            else if (gt === G.ALTAR) { fill = checker ? '#3a1219' : '#2b0d13'; stroke = 'rgba(239,68,68,0.42)'; }
                            else if (gt === G.SHALLOW_WATER) { fill = checker ? '#134e4a' : '#115e59'; stroke = 'rgba(45,212,191,0.52)'; }
                            else if (gt === G.LAVA_EDGE) { fill = checker ? '#7c2d12' : '#9a3412'; stroke = 'rgba(251,146,60,0.62)'; }
                            else if (gt === G.WATER) { fill = checker ? '#0c4a6e' : '#0a3f5e'; stroke = 'rgba(2,132,199,0.5)'; }
                            else if (gt === G.STONE) { fill = isDungeon ? (checker ? '#2f2b27' : '#292522') : (checker ? '#334155' : '#293548'); stroke = isDungeon ? 'rgba(92,83,74,0.45)' : 'rgba(71,85,105,0.5)'; }
                        }
                        gctx.beginPath();
                        gctx.moveTo(center.x, center.y - H / 2); gctx.lineTo(center.x + W / 2, center.y);
                        gctx.lineTo(center.x, center.y + H / 2); gctx.lineTo(center.x - W / 2, center.y);
                        gctx.closePath();
                        gctx.fillStyle = fill; gctx.fill();
                        gctx.strokeStyle = stroke; gctx.lineWidth = 1; gctx.stroke();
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
                if (ctx.mapData.isBossHall && ctx.mapData.backdrop && this.textures.exists(ctx.mapData.backdrop.key)) {
                    var bd = ctx.mapData.backdrop;
                    var anchorPos = iso.gridToWorld(bd.anchorU, bd.anchorV, originX, originY);
                    this.groundImgHd = this.add.image(anchorPos.x, anchorPos.y, bd.key)
                        .setOrigin(0.5, 0.5)
                        .setScale(bd.scale || 0.86)
                        .setDepth(-100000);
                    this._arenaHdBakedSceneId = ctx.mapData.sceneId;
                    return;
                }
                var hasHdGrass = this.textures.exists('hd_tile_grass');
                var hasHdCobble = this.textures.exists('hd_tile_cobble');
                var hasHdWater = this.textures.exists('hd_tile_water');
                var hasHdDungeon = this.textures.exists('hd_tile_dungeon_floor');
                if (!hasHdGrass && !hasHdCobble && !hasHdDungeon) return;

                var mapPxW = Math.ceil((ctx.mapData.width + ctx.mapData.height) * (W / 2) + W);
                var mapPxH = Math.ceil((ctx.mapData.width + ctx.mapData.height) * (H / 2) + H);
                var padX = ctx.mapData.height * (W / 2) + W / 2;
                var padY = H / 2;
                var G = maps.GROUND;
                var isDungeon = ctx.mapData.theme === 'dungeon';
                var atmos = (ctx.mapData.isBossHall && ctx.mapData.atmosphere) ? ctx.mapData.atmosphere : null;

                var keyH = 'iso_ground_hd_' + ctx.mapData.sceneId;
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

                for (var hu = 0; hu < ctx.mapData.width; hu++) {
                    for (var hv = 0; hv < ctx.mapData.height; hv++) {
                        var hc = iso.gridToWorld(hu + 0.5, hv + 0.5, padX, padY);
                        var hgt = ctx.mapData.getGround(hu, hv);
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
                                var walkN = hv > 0 && ctx.mapData.isWalkable(hu, hv - 1);
                                var walkW = hu > 0 && ctx.mapData.isWalkable(hu - 1, hv);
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
                                var isWalk = ctx.mapData.isWalkable(hu, hv) || ctx.mapData.getProp(hu, hv) === maps.PROP.PILLAR;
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
                if (atmos && ctx.mapData.altarCenter) {
                    var ac = iso.gridToWorld(ctx.mapData.altarCenter.u + 0.5, ctx.mapData.altarCenter.v + 0.5, padX, padY);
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
                var hasBossBackdrop = !!(ctx.mapData.isBossHall && ctx.mapData.backdrop && this.textures.exists(ctx.mapData.backdrop.key));
                if (useHd && (hasBossBackdrop || (!ctx.mapData.isBossHall && (this.textures.exists('hd_tile_grass') || this.textures.exists('hd_tile_cobble') || this.textures.exists('hd_tile_dungeon_floor'))))) {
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
                if (!this.textures.exists('arena_pillar_cursed')) {
                    var gc = this.make.graphics({ x: 0, y: 0, add: false });
                    var hC = 54, ccx = W / 2 + 2, ccy = hC + H / 2 + 2;
                    gc.fillStyle(0x2a1d32, 1);
                    gc.beginPath(); gc.moveTo(ccx - 16, ccy); gc.lineTo(ccx, ccy + 10); gc.lineTo(ccx, ccy + 10 - hC); gc.lineTo(ccx - 12, ccy - hC); gc.closePath(); gc.fillPath();
                    gc.fillStyle(0x1a1122, 1);
                    gc.beginPath(); gc.moveTo(ccx, ccy + 10); gc.lineTo(ccx + 16, ccy); gc.lineTo(ccx + 12, ccy - hC); gc.lineTo(ccx, ccy + 10 - hC); gc.closePath(); gc.fillPath();
                    gc.fillStyle(0xe11d48, 0.85); gc.fillCircle(ccx, ccy - hC - 4, 5);
                    gc.fillStyle(0xf0abfc, 0.72); gc.fillCircle(ccx, ccy - hC - 5, 2.5);
                    gc.generateTexture('arena_pillar_cursed', W + 4, hC + H + 8);
                    gc.destroy();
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
                for (var u = 0; u < ctx.mapData.width; u++) {
                    for (var v = 0; v < ctx.mapData.height; v++) {
                        var prop = ctx.mapData.getProp(u, v);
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
                            if (ctx.mapData.isBossHall) {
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
                            if (Array.isArray(ctx.mapData.portals)) {
                                for (var pmi = 0; pmi < ctx.mapData.portals.length; pmi++) {
                                    if (ctx.mapData.portals[pmi].u === u && ctx.mapData.portals[pmi].v === v) { portalMeta = ctx.mapData.portals[pmi]; break; }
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
                            if (u > 0 && v > 0 && u < ctx.mapData.width - 1 && v < ctx.mapData.height - 1) {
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
                            // 柔和多層焦暈＋鋸齒熔岩裂紋（避免硬邊純黑圓盤破壞實景大底圖質感）
                            dgGfx.fillStyle(0x120604, ga * 0.22);
                            dgGfx.fillEllipse(gd.x, gd.y, gd.radius * 1.55, gd.radius * 0.76);
                            dgGfx.fillStyle(0x0b0403, ga * 0.30);
                            dgGfx.fillEllipse(gd.x, gd.y, gd.radius * 0.96, gd.radius * 0.48);
                            dgGfx.fillStyle(gd.color, ga * 0.16);
                            dgGfx.fillEllipse(gd.x, gd.y, gd.radius * 0.54, gd.radius * 0.27);
                            dgGfx.lineStyle(1.4, gd.color, ga * 0.58);
                            for (var si = 0; si < 5; si++) {
                                var sang = gd.seed + si * 1.256;
                                var sx1 = gd.x + Math.cos(sang) * gd.radius * 0.14;
                                var sy1 = gd.y + Math.sin(sang) * gd.radius * 0.07;
                                var smx = gd.x + Math.cos(sang + 0.14) * gd.radius * 0.42;
                                var smy = gd.y + Math.sin(sang + 0.14) * gd.radius * 0.21;
                                var sx2 = gd.x + Math.cos(sang - 0.08) * gd.radius * 0.68;
                                var sy2 = gd.y + Math.sin(sang - 0.08) * gd.radius * 0.34;
                                dgGfx.lineBetween(sx1, sy1, smx, smy);
                                dgGfx.lineBetween(smx, smy, sx2, sy2);
                            }
                        }
                    }
                }

                if (isPowerSave || !isHd || !ctx.mapData || !ctx.mapData.isBossHall || !ctx.mapData.atmosphere) {
                    if (this.skyFlashRect) this.skyFlashRect.setAlpha(0);
                    return;
                }

                var atmos = ctx.mapData.atmosphere;
                var ag = this.atmosphereGfx;

                // 3. 靜態環境光源與溫潤火盆動態呼吸光暈（僅 hd2d 啟用，powersave 零開銷）
                if (this.arenaLightSprites) {
                    for (var li = 0; li < this.arenaLightSprites.length; li++) {
                        var al = this.arenaLightSprites[li];
                        var wave = Math.sin(time * 0.0036 + al.phase) * 0.58 + Math.sin(time * 0.0094 + al.phase * 1.9) * 0.42;
                        al.sprite.setAlpha(Math.max(0.08, al.baseAlpha * (0.80 + wave * 0.24)));
                        var scM = 0.93 + wave * 0.09;
                        al.sprite.setScale(al.baseScaleX * scM, al.baseScaleY * scM);
                        if (ag && al.warmHalo) {
                            var haloA = Math.max(0.04, 0.14 + wave * 0.06);
                            var haloR = al.haloRadius * (0.94 + wave * 0.10);
                            ag.fillStyle(al.color, haloA);
                            ag.fillEllipse(al.worldX, al.worldY + 4, haloR * 1.5, haloR * 0.85);
                            ag.fillStyle(0xfef3c7, haloA * 0.65);
                            ag.fillCircle(al.worldX, al.worldY + 2, 3.2 + wave * 1.1);
                        }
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
                    if (this._nextArcAt <= 0 && Array.isArray(ctx.mapData.coverPillars) && ctx.mapData.coverPillars.length >= 2) {
                        this._nextArcAt = 1.6 + Math.random() * 2.2;
                        var pA = ctx.mapData.coverPillars[Math.floor(Math.random() * ctx.mapData.coverPillars.length)];
                        var pB = ctx.mapData.coverPillars[Math.floor(Math.random() * ctx.mapData.coverPillars.length)];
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

                // 5. 全 11 座殿堂主題差異化環境飄浮微粒池（零 GC，上限嚴格 <= 36 顆保 60fps）
                if (ag && this.arenaEnvParticles) {
                    var themeId = atmos.theme || '';
                    var pStyle = 'spirit_mist';
                    if (themeId === 'blood_forge' || themeId === 'volcanic_lair' || themeId === 'toi_hall') pStyle = 'ember';
                    else if (themeId === 'water_lair') pStyle = 'bubble';
                    else if (themeId === 'thunder_spire' || themeId === 'wind_lair') pStyle = 'spark';
                    else if (themeId === 'earth_lair') pStyle = 'crystal';
                    else if (themeId === 'cursed_sanctuary') pStyle = 'void';
                    else if (themeId === 'toi_summit') pStyle = 'starlight';
                    else if (themeId === 'wind_citadel') pStyle = 'wind_gale';
                    else if (themeId === 'undead_throne') pStyle = 'spirit_mist';
                    else if (atmos.particleKind === 'ember') pStyle = 'ember';
                    else if (atmos.particleKind === 'lightning_spark' || atmos.particleKind === 'spark') pStyle = 'spark';
                    else if (atmos.particleKind === 'mist') pStyle = 'bubble';
                    else if (atmos.particleKind === 'spore') pStyle = 'crystal';
                    else if (atmos.particleKind === 'wind_gale') pStyle = 'wind_gale';

                    var pWPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                    var aCenter = ctx.mapData.altarCenter ? iso.gridToWorld(ctx.mapData.altarCenter.u + 0.5, ctx.mapData.altarCenter.v + 0.5, originX, originY) : pWPos;
                    var focusX = (pWPos.x + aCenter.x) * 0.5;
                    var focusY = (pWPos.y + aCenter.y) * 0.5;
                    var maxEnvCount = Math.min(36, this.arenaEnvParticles.length);
                    var isVolcanic = themeId === 'volcanic_lair';
                    var isToiHall = themeId === 'toi_hall';
                    var isWindLair = themeId === 'wind_lair';

                    for (var pi = 0; pi < maxEnvCount; pi++) {
                        var pt = this.arenaEnvParticles[pi];
                        if (!pt.active || pt.life <= 0) {
                            pt.active = true;
                            pt.x = focusX + (Math.random() - 0.5) * 760;
                            pt.y = focusY + (Math.random() - 0.5) * 440;
                            if (pStyle === 'ember') {
                                pt.vx = (Math.random() - 0.5) * (isVolcanic ? 24 : 18);
                                pt.vy = -(isToiHall ? 14 : 22) - Math.random() * (isVolcanic ? 34 : 26);
                                pt.maxLife = 1.5 + Math.random() * 1.4;
                                pt.size = (pi % 4 === 0) ? (1.2 + Math.random() * 1.1) : (1.6 + Math.random() * 1.5);
                                pt.color = isToiHall
                                    ? ((pi % 3 === 0) ? 0xfef08a : (pi % 3 === 1 ? 0xf59e0b : 0xfb7185))
                                    : ((pi % 4 === 0) ? 0x7c2d12 : ((pi % 3 === 0) ? 0xfef08a : 0xf97316));
                            } else if (pStyle === 'bubble') {
                                pt.vx = (Math.random() - 0.5) * 10;
                                pt.vy = -12 - Math.random() * 16;
                                pt.maxLife = 2.2 + Math.random() * 1.8;
                                pt.size = 2.2 + Math.random() * 2.4;
                                pt.color = (pi % 3 === 0) ? 0xe0f2fe : 0x7dd3fc;
                            } else if (pStyle === 'spark') {
                                pt.vx = isWindLair ? (-26 - Math.random() * 20) : ((Math.random() - 0.5) * 34);
                                pt.vy = isWindLair ? (6 + (Math.random() - 0.5) * 14) : (-12 - Math.random() * 22);
                                pt.maxLife = 0.65 + Math.random() * 0.75;
                                pt.size = 1.3 + Math.random() * 1.1;
                                pt.color = isWindLair
                                    ? ((pi % 2 === 0) ? 0xc4b5fd : 0xbae6fd)
                                    : ((pi % 2 === 0) ? 0x7dd3fc : 0xe0f2fe);
                            } else if (pStyle === 'crystal') {
                                pt.vx = (Math.random() - 0.5) * 12;
                                pt.vy = -8 - Math.random() * 12;
                                pt.maxLife = 2.2 + Math.random() * 1.6;
                                pt.size = 2.0 + Math.random() * 1.8;
                                pt.color = (pi % 3 === 0) ? 0xfacc15 : ((pi % 2 === 0) ? 0x4ade80 : 0x86efac);
                            } else if (pStyle === 'void') {
                                pt.vx = (Math.random() - 0.5) * 16;
                                pt.vy = -14 - Math.random() * 18;
                                pt.maxLife = 1.9 + Math.random() * 1.5;
                                pt.size = 1.8 + Math.random() * 2.0;
                                pt.color = (pi % 3 === 0) ? 0xf43f5e : ((pi % 2 === 0) ? 0xa855f7 : 0x7e22ce);
                            } else if (pStyle === 'starlight') {
                                pt.vx = (Math.random() - 0.5) * 10;
                                pt.vy = 6 + Math.random() * 10;
                                pt.maxLife = 2.4 + Math.random() * 1.8;
                                pt.size = 1.8 + Math.random() * 1.6;
                                pt.color = (pi % 3 === 0) ? 0xf8fafc : ((pi % 2 === 0) ? 0xd8b4fe : 0xcbd5e1);
                            } else if (pStyle === 'wind_gale') {
                                pt.vx = -32 - Math.random() * 24;
                                pt.vy = 8 + (Math.random() - 0.5) * 10;
                                pt.maxLife = 1.3 + Math.random() * 1.1;
                                pt.size = 1.3 + Math.random() * 1.3;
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
                        var swayAmp = (pStyle === 'bubble') ? 14 : ((pStyle === 'void') ? 16 : 9);
                        pt.x += (pt.vx + Math.sin(time * 0.003 + pt.phase) * swayAmp) * dtSec;
                        pt.y += pt.vy * dtSec;
                        var frac = Math.max(0, Math.min(1, pt.life / Math.max(0.1, pt.maxLife)));
                        var pa = Math.sin(frac * Math.PI) * 0.66;
                        if (pStyle === 'bubble') {
                            ag.lineStyle(1, pt.color, pa * 0.85);
                            ag.strokeCircle(pt.x, pt.y, pt.size);
                            ag.fillStyle(0xffffff, pa * 0.65);
                            ag.fillCircle(pt.x - pt.size * 0.3, pt.y - pt.size * 0.3, 0.8);
                        } else if (pStyle === 'spark') {
                            var spLen = 5 + pt.size * 2.8;
                            var spAng = pt.phase + time * 0.015;
                            var sx1 = pt.x + Math.cos(spAng) * spLen * 0.5;
                            var sy1 = pt.y + Math.sin(spAng) * spLen * 0.4;
                            var sx2 = sx1 + Math.cos(spAng + 0.9) * spLen * 0.55;
                            var sy2 = sy1 + Math.sin(spAng + 0.9) * spLen * 0.45;
                            ag.lineStyle(1.1, pt.color, pa * 0.9);
                            ag.lineBetween(pt.x, pt.y, sx1, sy1);
                            ag.lineBetween(sx1, sy1, sx2, sy2);
                            ag.fillStyle(0xffffff, pa * 0.75);
                            ag.fillCircle(pt.x, pt.y, pt.size * 0.75);
                        } else if (pStyle === 'crystal') {
                            var cr = pt.size * (0.85 + Math.sin(time * 0.006 + pt.phase) * 0.25);
                            ag.fillStyle(pt.color, pa * 0.88);
                            ag.beginPath();
                            ag.moveTo(pt.x, pt.y - cr);
                            ag.lineTo(pt.x + cr * 0.72, pt.y);
                            ag.lineTo(pt.x, pt.y + cr);
                            ag.lineTo(pt.x - cr * 0.72, pt.y);
                            ag.closePath();
                            ag.fillPath();
                        } else if (pStyle === 'void') {
                            ag.fillStyle(pt.color, pa * 0.26);
                            ag.fillCircle(pt.x, pt.y, pt.size * 2.1);
                            ag.fillStyle(pt.color, pa * 0.85);
                            ag.fillCircle(pt.x, pt.y, pt.size * 0.85);
                        } else if (pStyle === 'starlight') {
                            var tw = 0.55 + Math.sin(time * 0.008 + pt.phase * 2.3) * 0.45;
                            var sr = pt.size * 1.45;
                            ag.lineStyle(1, pt.color, pa * tw);
                            ag.lineBetween(pt.x - sr, pt.y, pt.x + sr, pt.y);
                            ag.lineBetween(pt.x, pt.y - sr, pt.x, pt.y + sr);
                            ag.fillStyle(0xffffff, pa * tw * 0.9);
                            ag.fillCircle(pt.x, pt.y, 1.1);
                        } else if (pStyle === 'wind_gale') {
                            ag.lineStyle(1, pt.color, pa * 0.65);
                            ag.lineBetween(pt.x, pt.y, pt.x + 9 + pt.size * 2, pt.y - 2.5);
                            ag.fillStyle(pt.color, pa * 0.5);
                            ag.fillCircle(pt.x, pt.y, pt.size * 0.65);
                        } else if (pStyle === 'ember') {
                            ag.fillStyle(pt.color, pa * 0.28);
                            ag.fillCircle(pt.x, pt.y, pt.size * 1.9);
                            ag.fillStyle(pt.color, pa * 0.9);
                            ag.fillCircle(pt.x, pt.y, pt.size);
                        } else {
                            ag.fillStyle(pt.color, pa * 0.22);
                            ag.fillCircle(pt.x, pt.y, pt.size * 2.0);
                            ag.fillStyle(pt.color, pa * 0.72);
                            ag.fillCircle(pt.x, pt.y, pt.size);
                        }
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
                if (!ctx.mapData || !ctx.mapData.isBossHall || !ctx.mapData.atmosphere || !Array.isArray(ctx.mapData.atmosphere.lightPoints)) return;
                if (!this.textures || !this.textures.exists('fx_soft_glow')) return;
                var lps = ctx.mapData.atmosphere.lightPoints;
                for (var li = 0; li < lps.length; li++) {
                    var lp = lps[li];
                    var lw = iso.gridToWorld(lp.u, lp.v, originX, originY);
                    var lpCol = lp.color || 0x38bdf8;
                    var sp = this.add.image(lw.x, lw.y - 16, 'fx_soft_glow')
                        .setBlendMode(PhaserLib.BlendModes.ADD)
                        .setTint(lpCol)
                        .setDepth(488000)
                        .setAlpha(lp.intensity || 0.30);
                    var baseScale = (lp.radius || 120) / 48;
                    sp.setScale(baseScale, baseScale * 0.62);
                    var rCh = (lpCol >> 16) & 255;
                    var gCh = (lpCol >> 8) & 255;
                    var bCh = lpCol & 255;
                    var isWarmBrazier = (rCh >= 200 && gCh >= 60 && bCh <= 150) || (rCh >= 220 && bCh <= 120);
                    this.arenaLightSprites.push({
                        sprite: sp,
                        color: lpCol,
                        warmHalo: isWarmBrazier,
                        haloRadius: Math.max(14, Math.min(34, (lp.radius || 120) * 0.16)),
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
                var isDungeon = ctx.mapData.theme === 'dungeon';
                var hasBackdrop = useHdEnv && !!(ctx.mapData.isBossHall && ctx.mapData.backdrop && this.textures.exists(ctx.mapData.backdrop.key));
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
                var hasHdWall = useHdEnv && !ctx.mapData.isBossHall && !!wallHdKey;
                var pillarHdKey = (isDungeon && this.hasTex('hd_prop_dungeon_pillar')) ? 'hd_prop_dungeon_pillar' : 'hd_prop_pillar';
                var hasHdPillar = useHdEnv && !ctx.mapData.isBossHall && this.hasTex(pillarHdKey);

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
                    this.vignetteImg.setAlpha(ctx.mapData.isBossHall ? 0.72 : 0.42);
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
            }
        };
    }

    var exported = { createMethods: createMethods };
    root.MOD_RPG_SCENE_RENDERER = exported;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
