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
                            var pMeta = Array.isArray(ctx.mapData.coverPillars)
                                ? ctx.mapData.coverPillars.find(function (cp) { return cp && cp.u === u && cp.v === v; })
                                : null;
                            this.propObjs.push(imgP);
                            this.propInstances.push({
                                kind: 'pillar',
                                obj: imgP,
                                baseX: c.x,
                                baseY: c.y,
                                standaloneVisual: !!(pMeta && pMeta.standaloneVisual),
                                visualTint: pMeta && pMeta.visualTint ? pMeta.visualTint : null
                            });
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
                    if (this.setCinemaAtmosVisible) this.setCinemaAtmosVisible(false);
                    return;
                }

                var atmos = ctx.mapData.atmosphere;
                var ag = this.atmosphereGfx;
                var themeId = atmos.theme || '';
                var deadMobSt = (ctx.combatApi && ctx.combatApi.MOB_STATES) ? ctx.combatApi.MOB_STATES.DEAD : 'DEAD';

                // 3.0 偵測首領即時狀態，驅動全場大氣環境呼吸聯動（蓄力壓暗＋半血狂暴加速）
                var bossCasting = false;
                var bossCastProg = 0;
                var bossCastKind = '';
                var bossEnraged = false;
                if (engine && engine.state && Array.isArray(engine.state.mobs)) {
                    for (var bmi = 0; bmi < engine.state.mobs.length; bmi++) {
                        var bm = engine.state.mobs[bmi];
                        if (!bm || bm.role !== 'boss' || bm.state === deadMobSt || !(bm.hp > 0)) continue;
                        if (bm.hp / Math.max(1, bm.maxHp) <= 0.50) bossEnraged = true;
                        if (bm.castState) {
                            bossCasting = true;
                            bossCastProg = Math.max(bossCastProg, Math.min(1, bm.castState.elapsed / Math.max(0.05, bm.castState.duration)));
                            bossCastKind = bm.castState.colorKind || '';
                        }
                    }
                }
                var moodSpeed = bossEnraged ? 1.55 : (bossCasting ? 1.25 : 1.0);
                var moodIntensity = bossCasting ? (1.0 + 0.34 * bossCastProg) : (bossEnraged ? 1.22 : 1.0);
                if (this.vignetteImg && this.vignetteImg.visible) {
                    var targetVigA = bossCasting ? (0.74 + 0.14 * bossCastProg) : (bossEnraged ? 0.78 : 0.68);
                    this.vignetteImg.setAlpha(targetVigA);
                }

                // 3.1 靜態環境光源與火盆動態呼吸光暈（隨首領蓄力同步提亮）
                if (this.arenaLightSprites) {
                    for (var li = 0; li < this.arenaLightSprites.length; li++) {
                        var al = this.arenaLightSprites[li];
                        var wave = Math.sin(time * 0.0036 * moodSpeed + al.phase) * 0.58 + Math.sin(time * 0.0094 * moodSpeed + al.phase * 1.9) * 0.42;
                        al.sprite.setAlpha(Math.min(0.85, Math.max(0.08, al.baseAlpha * (0.80 + wave * 0.24) * moodIntensity)));
                        var scM = 0.93 + wave * 0.09 + (bossCasting ? 0.06 * bossCastProg : 0);
                        al.sprite.setScale(al.baseScaleX * scM, al.baseScaleY * scM);
                        if (ag && al.warmHalo) {
                            var haloA = Math.min(0.32, Math.max(0.04, (0.13 + wave * 0.05) * moodIntensity));
                            var haloR = al.haloRadius * (0.94 + wave * 0.10);
                            ag.fillStyle(al.color, haloA);
                            ag.fillEllipse(al.worldX, al.worldY + 4, haloR * 1.5, haloR * 0.85);
                        }
                    }
                }

                // 3.2 v5.4.0 HD-2D 電影級體積光束（God Rays）、貼地流霧（Layered Fog）與前景散景（Parallax Bokeh）
                if (this.arenaCinema) {
                    var cin = this.arenaCinema;
                    var rayTime = time * 0.00075 * moodSpeed;
                    for (var ri = 0; ri < cin.rays.length; ri++) {
                        var ray = cin.rays[ri];
                        var rWave = 0.5 + 0.5 * Math.sin(rayTime + ray.phase);
                        ray.sp.setVisible(true);
                        ray.sp.setAlpha(Math.min(0.34, ray.baseAlpha * (0.72 + 0.48 * rWave) * moodIntensity));
                        ray.sp.setAngle(ray.baseAngle + Math.sin(rayTime * 0.7 + ray.phase) * 1.8);
                    }
                    for (var fi = 0; fi < cin.fogs.length; fi++) {
                        var fg = cin.fogs[fi];
                        fg.offsetX += fg.vx * moodSpeed * dtSec;
                        fg.offsetY += fg.vy * moodSpeed * dtSec;
                        if (fg.offsetX > fg.spanX) fg.offsetX -= fg.spanX * 2;
                        if (fg.offsetX < -fg.spanX) fg.offsetX += fg.spanX * 2;
                        if (fg.offsetY > fg.spanY) fg.offsetY -= fg.spanY * 2;
                        if (fg.offsetY < -fg.spanY) fg.offsetY += fg.spanY * 2;
                        var fBreath = 0.78 + 0.22 * Math.sin(time * 0.0011 + fg.phase);
                        fg.sp.setVisible(true);
                        fg.sp.setPosition(fg.anchorX + fg.offsetX, fg.anchorY + fg.offsetY);
                        fg.sp.setAlpha(Math.min(0.28, fg.baseAlpha * fBreath * (bossEnraged ? 1.24 : 1.0)));
                    }
                    for (var bki = 0; bki < cin.bokehs.length; bki++) {
                        var bk = cin.bokehs[bki];
                        bk.offsetX += bk.vx * moodSpeed * dtSec;
                        bk.offsetY += bk.vy * moodSpeed * dtSec;
                        if (bk.offsetY < -bk.spanY) { bk.offsetY = bk.spanY; bk.offsetX = (Math.random() - 0.5) * bk.spanX * 1.6; }
                        if (bk.offsetY > bk.spanY) { bk.offsetY = -bk.spanY; bk.offsetX = (Math.random() - 0.5) * bk.spanX * 1.6; }
                        if (bk.offsetX < -bk.spanX) bk.offsetX = bk.spanX;
                        if (bk.offsetX > bk.spanX) bk.offsetX = -bk.spanX;
                        var bPulse = 0.65 + 0.35 * Math.sin(time * 0.0018 + bk.phase);
                        bk.sp.setVisible(true);
                        bk.sp.setPosition(bk.anchorX + bk.offsetX + Math.sin(time * 0.001 + bk.phase) * 18, bk.anchorY + bk.offsetY);
                        bk.sp.setAlpha(Math.min(0.18, bk.baseAlpha * bPulse * moodIntensity));
                    }
                }

                // 4. 暴風雷閃（黑長者高台、風龍暴風雷崖與雷電系蓄力聯動）＋ 避雷晶碑真實分岔靜電弧
                var hasStormSky = !!(atmos.skyFlash || themeId === 'wind_lair' || (bossCasting && bossCastKind === 'lightning'));
                if (hasStormSky && this.skyFlashRect) {
                    this._nextSkyFlashAt -= dtSec * (bossEnraged ? 1.55 : (bossCasting ? 1.8 : 1.0));
                    if (this._nextSkyFlashAt <= 0) {
                        this._skyFlashTtl = 0.22;
                        this._nextSkyFlashAt = (themeId === 'wind_lair' ? 3.4 : 4.2) + Math.random() * 3.4;
                    }
                    if (this._skyFlashTtl > 0) {
                        this._skyFlashTtl = Math.max(0, this._skyFlashTtl - dtSec);
                        var flP = this._skyFlashTtl / 0.22;
                        if (this.skyFlashRect.setFillStyle) this.skyFlashRect.setFillStyle(0xbae6fd, 1);
                        this.skyFlashRect.setAlpha(Math.sin(flP * Math.PI) * 0.12);
                    } else {
                        this.skyFlashRect.setAlpha(0);
                    }
                    this._nextArcAt -= dtSec * moodSpeed;
                    var arcNodes = (Array.isArray(ctx.mapData.terrainBeacons) && ctx.mapData.terrainBeacons.length)
                        ? ctx.mapData.terrainBeacons
                        : (Array.isArray(ctx.mapData.coverPillars) ? ctx.mapData.coverPillars : []);
                    if (this._nextArcAt <= 0 && arcNodes.length >= 1) {
                        this._nextArcAt = 1.2 + Math.random() * 1.8;
                        var pA = arcNodes[Math.floor(Math.random() * arcNodes.length)];
                        var wa = iso.gridToWorld(pA.u + 0.5, pA.v + 0.5, originX, originY);
                        if (themeId === 'wind_lair') {
                            // 避雷晶碑向高空雲層跳躍分岔靜電電弧
                            var tx = wa.x + (Math.random() - 0.5) * 90;
                            var ty = wa.y - 115 - Math.random() * 55;
                            var mx1 = (wa.x + tx) * 0.5 + (Math.random() - 0.5) * 24;
                            var my1 = (wa.y - 42 + ty) * 0.5;
                            ag.lineStyle(2.4, 0x38bdf8, 0.36);
                            ag.lineBetween(wa.x, wa.y - 48, mx1, my1);
                            ag.lineBetween(mx1, my1, tx, ty);
                            ag.lineStyle(1.1, 0xe0f2fe, 0.85);
                            ag.lineBetween(wa.x, wa.y - 48, mx1, my1);
                            ag.lineBetween(mx1, my1, tx, ty);
                        } else if (arcNodes.length >= 2) {
                            var pB = arcNodes[Math.floor(Math.random() * arcNodes.length)];
                            if (pA !== pB && Math.hypot(pA.u - pB.u, pA.v - pB.v) < 12) {
                                var wb = iso.gridToWorld(pB.u + 0.5, pB.v + 0.5, originX, originY);
                                var midX = (wa.x + wb.x) * 0.5 + (Math.random() - 0.5) * 28;
                                var midY = (wa.y + wb.y) * 0.5 - 52 + (Math.random() - 0.5) * 18;
                                ag.lineStyle(1.6, 0x7dd3fc, 0.68);
                                ag.lineBetween(wa.x, wa.y - 54, midX, midY);
                                ag.lineBetween(midX, midY, wb.x, wb.y - 54);
                            }
                        }
                    }
                } else if (this.skyFlashRect) {
                    // 火焰／寒冰蓄力邊緣微弱環境反光（壓低 alpha <= 0.06，烘托壓迫感）
                    if (bossCasting && (bossCastKind === 'fire' || bossCastKind === 'water')) {
                        if (this.skyFlashRect.setFillStyle) this.skyFlashRect.setFillStyle(bossCastKind === 'water' ? 0x0284c7 : 0xb91c1c, 1);
                        this.skyFlashRect.setAlpha(0.025 + 0.035 * bossCastProg);
                    } else {
                        this.skyFlashRect.setAlpha(0);
                    }
                }

                // 5. v5.4.0 源頭驅動電影微光粒子（徹底淘汰空心氣泡圈與無源圓點，僅從火盆／熔岩／靈泉池／晶柱／避雷碑湧出）
                if (ag && this.arenaEnvParticles) {
                    var pStyle = 'spirit_mist';
                    if (themeId === 'blood_forge' || themeId === 'volcanic_lair' || themeId === 'toi_hall') pStyle = 'ember';
                    else if (themeId === 'water_lair') pStyle = 'caustic_ripple';
                    else if (themeId === 'thunder_spire' || themeId === 'wind_lair') pStyle = 'wind_spark';
                    else if (themeId === 'earth_lair') pStyle = 'crystal_mote';
                    else if (themeId === 'cursed_sanctuary') pStyle = 'void';
                    else if (themeId === 'toi_summit') pStyle = 'starlight';
                    else if (themeId === 'wind_citadel') pStyle = 'wind_gale';
                    else if (themeId === 'undead_throne') pStyle = 'spirit_mist';
                    else if (atmos.particleKind === 'ember') pStyle = 'ember';
                    else if (atmos.particleKind === 'lightning_spark' || atmos.particleKind === 'spark') pStyle = 'wind_spark';
                    else if (atmos.particleKind === 'mist') pStyle = 'caustic_ripple';
                    else if (atmos.particleKind === 'spore') pStyle = 'crystal_mote';
                    else if (atmos.particleKind === 'wind_gale') pStyle = 'wind_gale';

                    var pWPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                    var aCenter = ctx.mapData.altarCenter ? iso.gridToWorld(ctx.mapData.altarCenter.u + 0.5, ctx.mapData.altarCenter.v + 0.5, originX, originY) : pWPos;
                    var focusX = (pWPos.x + aCenter.x) * 0.5;
                    var focusY = (pWPos.y + aCenter.y) * 0.5;
                    var srcAnchors = (this.arenaCinema && this.arenaCinema.sourceAnchors && this.arenaCinema.sourceAnchors.length)
                        ? this.arenaCinema.sourceAnchors
                        : null;
                    var maxEnvCount = Math.min(26, this.arenaEnvParticles.length);
                    var isVolcanic = themeId === 'volcanic_lair';
                    var isToiHall = themeId === 'toi_hall';
                    var isWindLair = themeId === 'wind_lair';

                    for (var pi = 0; pi < maxEnvCount; pi++) {
                        var pt = this.arenaEnvParticles[pi];
                        if (!pt.active || pt.life <= 0) {
                            pt.active = true;
                            if (srcAnchors && (pStyle === 'caustic_ripple' || pStyle === 'crystal_mote' || (pi % 3 !== 0))) {
                                var anc = srcAnchors[pi % srcAnchors.length];
                                var spread = pStyle === 'caustic_ripple' ? 76 : (pStyle === 'crystal_mote' ? 68 : 140);
                                pt.x = anc.x + (Math.random() - 0.5) * spread * 2;
                                pt.y = anc.y + (Math.random() - 0.5) * spread;
                            } else {
                                pt.x = focusX + (Math.random() - 0.5) * 760;
                                pt.y = focusY + (Math.random() - 0.5) * 440;
                            }
                            if (pStyle === 'ember') {
                                pt.vx = (Math.random() - 0.5) * (isVolcanic ? 26 : 16);
                                pt.vy = -(isToiHall ? 18 : 26) - Math.random() * (isVolcanic ? 38 : 28);
                                pt.maxLife = 1.4 + Math.random() * 1.4;
                                pt.size = 1.3 + Math.random() * 1.3;
                                pt.color = isToiHall
                                    ? ((pi % 3 === 0) ? 0xfef3c7 : 0xf59e0b)
                                    : ((pi % 3 === 0) ? 0xfef08a : 0xf97316);
                            } else if (pStyle === 'caustic_ripple') {
                                // 水龍靈泉池面焦散光紋與微浮冰晶光絲（零空心小圓圈！）
                                pt.vx = (Math.random() - 0.5) * 6;
                                pt.vy = -4 - Math.random() * 6;
                                pt.maxLife = 2.0 + Math.random() * 1.6;
                                pt.size = 10 + Math.random() * 16;
                                pt.color = (pi % 2 === 0) ? 0x2dd4bf : 0x7dd3fc;
                            } else if (pStyle === 'wind_spark') {
                                // 暴風長橋斜掠風紋＋偶發晶碑細電絲
                                pt.vx = isWindLair ? (-52 - Math.random() * 38) : ((Math.random() - 0.5) * 32);
                                pt.vy = isWindLair ? (14 + (Math.random() - 0.5) * 12) : (-14 - Math.random() * 20);
                                pt.maxLife = 0.75 + Math.random() * 0.75;
                                pt.size = 1.2 + Math.random() * 1.2;
                                pt.color = (pi % 2 === 0) ? 0xbae6fd : 0xe0f2fe;
                            } else if (pStyle === 'crystal_mote') {
                                pt.vx = (Math.random() - 0.5) * 10;
                                pt.vy = -9 - Math.random() * 11;
                                pt.maxLife = 2.2 + Math.random() * 1.6;
                                pt.size = 1.5 + Math.random() * 1.4;
                                pt.color = (pi % 3 === 0) ? 0xa7f3d0 : 0x34d399;
                            } else if (pStyle === 'void') {
                                pt.vx = (Math.random() - 0.5) * 14;
                                pt.vy = -14 - Math.random() * 16;
                                pt.maxLife = 1.9 + Math.random() * 1.5;
                                pt.size = 1.6 + Math.random() * 1.6;
                                pt.color = (pi % 3 === 0) ? 0xf43f5e : 0xa855f7;
                            } else if (pStyle === 'starlight') {
                                pt.vx = (Math.random() - 0.5) * 8;
                                pt.vy = 5 + Math.random() * 9;
                                pt.maxLife = 2.4 + Math.random() * 1.8;
                                pt.size = 1.5 + Math.random() * 1.3;
                                pt.color = (pi % 2 === 0) ? 0xf8fafc : 0xd8b4fe;
                            } else if (pStyle === 'wind_gale') {
                                pt.vx = -46 - Math.random() * 28;
                                pt.vy = 11 + (Math.random() - 0.5) * 8;
                                pt.maxLife = 1.1 + Math.random() * 0.9;
                                pt.size = 1.2 + Math.random() * 1.1;
                                pt.color = 0xcbd5e1;
                            } else {
                                pt.vx = (Math.random() - 0.5) * 12;
                                pt.vy = -8 - Math.random() * 12;
                                pt.maxLife = 2.0 + Math.random() * 1.6;
                                pt.size = 1.6 + Math.random() * 1.4;
                                pt.color = 0x5eead4;
                            }
                            pt.life = pt.maxLife * Math.random();
                        }
                        pt.life -= dtSec * moodSpeed;
                        var swayAmp = (pStyle === 'ember') ? 14 : 8;
                        pt.x += (pt.vx * moodSpeed + Math.sin(time * 0.003 + pt.phase) * swayAmp) * dtSec;
                        pt.y += pt.vy * moodSpeed * dtSec;
                        var frac = Math.max(0, Math.min(1, pt.life / Math.max(0.1, pt.maxLife)));
                        var pa = Math.sin(frac * Math.PI) * 0.58 * Math.min(1.3, moodIntensity);
                        if (pStyle === 'caustic_ripple') {
                            // 靈泉水面柔光擴散波紋（壓扁 2:1 斜角漣漪，無空心小氣泡！）
                            var ripScale = 0.45 + (1 - frac) * 0.95;
                            ag.lineStyle(1.2, pt.color, pa * 0.36);
                            ag.strokeEllipse(pt.x, pt.y, pt.size * 2 * ripScale, pt.size * ripScale);
                            ag.fillStyle(pt.color, pa * 0.08);
                            ag.fillEllipse(pt.x, pt.y, pt.size * 1.4 * ripScale, pt.size * 0.7 * ripScale);
                        } else if (pStyle === 'wind_spark') {
                            // 高空疾風拖尾流絲＋靜電亮核
                            ag.lineStyle(1.1, pt.color, pa * 0.52);
                            ag.lineBetween(pt.x, pt.y, pt.x - pt.vx * 0.24, pt.y - pt.vy * 0.24);
                            if (!isWindLair || pi % 4 === 0) {
                                ag.fillStyle(0xffffff, pa * 0.65);
                                ag.fillCircle(pt.x, pt.y, 1.1);
                            }
                        } else if (pStyle === 'ember') {
                            // 拖尾炙熱餘燼（外暖暈＋動態尾焰＋白熱亮核）
                            ag.lineStyle(pt.size * 1.1, pt.color, pa * 0.45);
                            ag.lineBetween(pt.x, pt.y, pt.x - pt.vx * 0.14, pt.y - pt.vy * 0.14);
                            ag.fillStyle(pt.color, pa * 0.26);
                            ag.fillCircle(pt.x, pt.y, pt.size * 2.2);
                            ag.fillStyle(0xfffbeb, pa * 0.85);
                            ag.fillCircle(pt.x, pt.y, Math.max(0.8, pt.size * 0.65));
                        } else if (pStyle === 'crystal_mote' || pStyle === 'starlight') {
                            var tw = 0.55 + Math.sin(time * 0.007 + pt.phase * 2.1) * 0.45;
                            var sr = pt.size * 1.5;
                            ag.lineStyle(1, pt.color, pa * tw * 0.75);
                            ag.lineBetween(pt.x - sr, pt.y, pt.x + sr, pt.y);
                            ag.lineBetween(pt.x, pt.y - sr, pt.x, pt.y + sr);
                            ag.fillStyle(0xffffff, pa * tw * 0.78);
                            ag.fillCircle(pt.x, pt.y, 0.9);
                        } else if (pStyle === 'wind_gale') {
                            ag.lineStyle(1.1, pt.color, pa * 0.50);
                            ag.lineBetween(pt.x, pt.y, pt.x + 22 + pt.size * 6, pt.y - 5);
                        } else {
                            ag.fillStyle(pt.color, pa * 0.20);
                            ag.fillCircle(pt.x, pt.y, pt.size * 2.4);
                            ag.fillStyle(pt.color, pa * 0.65);
                            ag.fillCircle(pt.x, pt.y, pt.size * 0.75);
                        }
                    }
                }
            },

            // v5.4.0 一次性離線 Canvas 烘焙電影體積光束、有機流霧與前景散景貼圖（0 外部資源）
            ensureCinemaAtmosTextures: function () {
                if (this._cinemaAtmosTexReady) return true;
                if (!this.textures || typeof this.textures.createCanvas !== 'function') return false;
                var makeTex = function (scene, key, w, h, fn) {
                    if (scene.textures.exists(key)) return;
                    var tex = scene.textures.createCanvas(key, w, h);
                    var c = tex.getContext();
                    c.clearRect(0, 0, w, h);
                    fn(c, w, h);
                    tex.refresh();
                };
                // 1. 體積斜射光束（God Ray：上窄下散＋多束空氣光絲＋四邊平滑羽化）
                makeTex(this, 'fx_cinema_godray', 256, 512, function (c, w, h) {
                    var drawShaft = function (xTop, xBot, halfWTop, halfWBot, peakA) {
                        var gY = c.createLinearGradient(0, 0, 0, h);
                        gY.addColorStop(0.00, 'rgba(255,255,255,0.00)');
                        gY.addColorStop(0.16, 'rgba(255,255,255,' + peakA.toFixed(3) + ')');
                        gY.addColorStop(0.62, 'rgba(255,255,255,' + (peakA * 0.55).toFixed(3) + ')');
                        gY.addColorStop(1.00, 'rgba(255,255,255,0.00)');
                        c.save();
                        c.beginPath();
                        c.moveTo(xTop - halfWTop, 0);
                        c.lineTo(xTop + halfWTop, 0);
                        c.lineTo(xBot + halfWBot, h);
                        c.lineTo(xBot - halfWBot, h);
                        c.closePath();
                        c.fillStyle = gY;
                        c.fill();
                        c.restore();
                    };
                    drawShaft(128, 128, 38, 112, 0.24);
                    drawShaft(112, 102, 16, 46, 0.20);
                    drawShaft(148, 158, 14, 42, 0.18);
                    drawShaft(128, 128, 8, 22, 0.22);
                    c.globalCompositeOperation = 'destination-in';
                    var maskX = c.createLinearGradient(0, 0, w, 0);
                    maskX.addColorStop(0.00, 'rgba(255,255,255,0)');
                    maskX.addColorStop(0.28, 'rgba(255,255,255,1)');
                    maskX.addColorStop(0.72, 'rgba(255,255,255,1)');
                    maskX.addColorStop(1.00, 'rgba(255,255,255,0)');
                    c.fillStyle = maskX;
                    c.fillRect(0, 0, w, h);
                    c.globalCompositeOperation = 'source-over';
                });
                // 2. 多層有機貼地流霧雲團（18 團重疊柔霧，零圓硬邊）
                makeTex(this, 'fx_cinema_fog', 256, 256, function (c, w, h) {
                    var s = 4219;
                    var rnd = function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
                    for (var i = 0; i < 18; i++) {
                        var px = 56 + rnd() * 144;
                        var py = 64 + rnd() * 128;
                        var pr = 34 + rnd() * 52;
                        var g = c.createRadialGradient(px, py, 0, px, py, pr);
                        g.addColorStop(0.0, 'rgba(255,255,255,0.16)');
                        g.addColorStop(0.5, 'rgba(255,255,255,0.06)');
                        g.addColorStop(1.0, 'rgba(255,255,255,0.00)');
                        c.fillStyle = g;
                        c.beginPath();
                        c.arc(px, py, pr, 0, Math.PI * 2);
                        c.fill();
                    }
                    c.globalCompositeOperation = 'destination-in';
                    var rg = c.createRadialGradient(128, 128, 18, 128, 128, 124);
                    rg.addColorStop(0.0, 'rgba(255,255,255,1)');
                    rg.addColorStop(0.65, 'rgba(255,255,255,0.7)');
                    rg.addColorStop(1.0, 'rgba(255,255,255,0)');
                    c.fillStyle = rg;
                    c.fillRect(0, 0, w, h);
                    c.globalCompositeOperation = 'source-over';
                });
                // 3. 前景電影失焦散景光斑（Bokeh）
                makeTex(this, 'fx_cinema_bokeh', 128, 128, function (c, w, h) {
                    var g = c.createRadialGradient(64, 64, 4, 64, 64, 60);
                    g.addColorStop(0.00, 'rgba(255,255,255,0.42)');
                    g.addColorStop(0.52, 'rgba(255,255,255,0.22)');
                    g.addColorStop(0.84, 'rgba(255,255,255,0.07)');
                    g.addColorStop(1.00, 'rgba(255,255,255,0.00)');
                    c.fillStyle = g;
                    c.fillRect(0, 0, w, h);
                });
                this._cinemaAtmosTexReady = true;
                return true;
            },

            setCinemaAtmosVisible: function (vis) {
                if (!this.arenaCinema) return;
                var list = [].concat(this.arenaCinema.rays || [], this.arenaCinema.fogs || [], this.arenaCinema.bokehs || []);
                for (var i = 0; i < list.length; i++) {
                    if (list[i] && list[i].sp && list[i].sp.setVisible) list[i].sp.setVisible(!!vis);
                }
            },

            rebuildArenaCinemaAtmos: function () {
                if (this.arenaCinema) {
                    var oldAll = [].concat(this.arenaCinema.rays || [], this.arenaCinema.fogs || [], this.arenaCinema.bokehs || []);
                    for (var oi = 0; oi < oldAll.length; oi++) {
                        try { if (oldAll[oi] && oldAll[oi].sp) oldAll[oi].sp.destroy(); } catch (e) {}
                    }
                }
                this.arenaCinema = { rays: [], fogs: [], bokehs: [], sourceAnchors: [] };
                if (!ctx.mapData || !ctx.mapData.isBossHall || !ctx.mapData.atmosphere) return;
                if (!this.ensureCinemaAtmosTextures() || !this.add || typeof this.add.image !== 'function') return;

                var atmos = ctx.mapData.atmosphere;
                var themeId = atmos.theme || '';
                var ac = ctx.mapData.altarCenter || { u: 15.5, v: 15.5 };
                var acW = iso.gridToWorld(ac.u + 0.5, ac.v + 0.5, originX, originY);

                // 1. 收集源頭錨點（靈泉池／火盆／避雷晶碑／翠綠晶柱），讓微光粒子真正從場景物件長出來
                var lps = Array.isArray(atmos.lightPoints) ? atmos.lightPoints : [];
                for (var si = 0; si < lps.length; si++) {
                    if (themeId === 'water_lair' && si === 0) continue;
                    var sw = iso.gridToWorld(lps[si].u, lps[si].v, originX, originY);
                    this.arenaCinema.sourceAnchors.push({ x: sw.x, y: sw.y });
                }
                if (themeId === 'earth_lair' && Array.isArray(ctx.mapData.coverPillars)) {
                    for (var epi = 0; epi < ctx.mapData.coverPillars.length; epi++) {
                        var ep = ctx.mapData.coverPillars[epi];
                        var epw = iso.gridToWorld(ep.u + 0.5, ep.v + 0.5, originX, originY);
                        this.arenaCinema.sourceAnchors.push({ x: epw.x, y: epw.y - 16 });
                    }
                }
                if ((themeId === 'wind_lair' || themeId === 'thunder_spire' || themeId === 'wind_citadel') && Array.isArray(ctx.mapData.terrainBeacons)) {
                    for (var wbi = 0; wbi < ctx.mapData.terrainBeacons.length; wbi++) {
                        var wb = ctx.mapData.terrainBeacons[wbi];
                        var wbw = iso.gridToWorld(wb.u + 0.5, wb.v + 0.5, originX, originY);
                        this.arenaCinema.sourceAnchors.push({ x: wbw.x, y: wbw.y - 24 });
                    }
                }

                // 2. 各殿堂專屬體積光束（God Rays）＋ 貼地流霧（Layered Fog）＋ 前景散景（Bokeh）配置
                var cfg = {
                    rayCol: 0xfde68a, rayAlpha: 0.16, rayAngle: -24, rayCount: 3,
                    fogCol: 0x94a3b8, fogAlpha: 0.11, fogVx: 14, fogVy: 4, fogCount: 5,
                    bokehCol: 0xfef3c7, bokehAlpha: 0.08, bokehVx: 8, bokehVy: -10
                };
                if (themeId === 'toi_hall') {
                    cfg = { rayCol: 0xfbbf24, rayAlpha: 0.22, rayAngle: -28, rayCount: 4, fogCol: 0x7f1d1d, fogAlpha: 0.10, fogVx: 10, fogVy: 3, fogCount: 4, bokehCol: 0xfde68a, bokehAlpha: 0.10, bokehVx: 6, bokehVy: -12 };
                } else if (themeId === 'water_lair') {
                    cfg = { rayCol: 0x38bdf8, rayAlpha: 0.21, rayAngle: -20, rayCount: 4, fogCol: 0x2dd4bf, fogAlpha: 0.15, fogVx: 12, fogVy: 5, fogCount: 6, bokehCol: 0xbae6fd, bokehAlpha: 0.09, bokehVx: 5, bokehVy: -8 };
                } else if (themeId === 'wind_lair' || themeId === 'wind_citadel') {
                    cfg = { rayCol: 0x93c5fd, rayAlpha: 0.18, rayAngle: -32, rayCount: 3, fogCol: 0xcbd5e1, fogAlpha: 0.18, fogVx: -44, fogVy: 12, fogCount: 6, bokehCol: 0xe0f2fe, bokehAlpha: 0.08, bokehVx: -34, bokehVy: 9 };
                } else if (themeId === 'volcanic_lair' || themeId === 'blood_forge') {
                    cfg = { rayCol: 0xea580c, rayAlpha: 0.18, rayAngle: 16, rayCount: 3, fogCol: 0xb91c1c, fogAlpha: 0.16, fogVx: 14, fogVy: -14, fogCount: 6, bokehCol: 0xfb923c, bokehAlpha: 0.11, bokehVx: 10, bokehVy: -20 };
                } else if (themeId === 'earth_lair') {
                    cfg = { rayCol: 0x34d399, rayAlpha: 0.19, rayAngle: -22, rayCount: 3, fogCol: 0x065f46, fogAlpha: 0.15, fogVx: 9, fogVy: 3, fogCount: 5, bokehCol: 0x6ee7b7, bokehAlpha: 0.09, bokehVx: 5, bokehVy: -8 };
                } else if (themeId === 'toi_summit' || themeId === 'cursed_sanctuary') {
                    cfg = { rayCol: 0xc084fc, rayAlpha: 0.19, rayAngle: -24, rayCount: 3, fogCol: 0x6b21a8, fogAlpha: 0.14, fogVx: 11, fogVy: -5, fogCount: 5, bokehCol: 0xe9d5ff, bokehAlpha: 0.09, bokehVx: 6, bokehVy: 8 };
                } else if (themeId === 'thunder_spire') {
                    cfg = { rayCol: 0x7dd3fc, rayAlpha: 0.17, rayAngle: -26, rayCount: 3, fogCol: 0x1e3a8a, fogAlpha: 0.14, fogVx: -20, fogVy: 6, fogCount: 5, bokehCol: 0xbae6fd, bokehAlpha: 0.08, bokehVx: -14, bokehVy: 5 };
                }

                var addBlend = (PhaserLib && PhaserLib.BlendModes) ? PhaserLib.BlendModes.ADD : 0;
                var showNow = ui.quality === 'hd2d';

                for (var ri = 0; ri < cfg.rayCount; ri++) {
                    var rxOff = (ri - (cfg.rayCount - 1) * 0.5) * 260;
                    var ryOff = -150 + (ri % 2) * 55;
                    var rsp = this.add.image(acW.x + rxOff, acW.y + ryOff, 'fx_cinema_godray')
                        .setOrigin(0.5, 0.22)
                        .setDisplaySize(230 + (ri % 2) * 60, 560 + (ri % 2) * 90)
                        .setAngle(cfg.rayAngle + (ri - 1) * 3)
                        .setTint(cfg.rayCol)
                        .setAlpha(cfg.rayAlpha)
                        .setDepth(486500)
                        .setBlendMode(addBlend)
                        .setVisible(showNow);
                    this.arenaCinema.rays.push({ sp: rsp, baseAlpha: cfg.rayAlpha, baseAngle: cfg.rayAngle + (ri - 1) * 3, phase: ri * 1.7 });
                }

                for (var fi = 0; fi < cfg.fogCount; fi++) {
                    var fAnc = this.arenaCinema.sourceAnchors.length
                        ? this.arenaCinema.sourceAnchors[fi % this.arenaCinema.sourceAnchors.length]
                        : { x: acW.x + (fi - 2) * 190, y: acW.y + ((fi % 2 === 0) ? -90 : 100) };
                    var fw = 340 + (fi % 3) * 110;
                    var fh = Math.round(fw * 0.52);
                    var fsp = this.add.image(fAnc.x, fAnc.y, 'fx_cinema_fog')
                        .setOrigin(0.5, 0.5)
                        .setDisplaySize(fw, fh)
                        .setTint(cfg.fogCol)
                        .setAlpha(cfg.fogAlpha)
                        .setDepth(-44000)
                        .setBlendMode(addBlend)
                        .setVisible(showNow);
                    this.arenaCinema.fogs.push({
                        sp: fsp,
                        anchorX: fAnc.x,
                        anchorY: fAnc.y,
                        offsetX: ((fi * 97) % 240) - 120,
                        offsetY: ((fi * 53) % 120) - 60,
                        spanX: 260,
                        spanY: 130,
                        vx: cfg.fogVx * (0.75 + (fi % 3) * 0.22),
                        vy: cfg.fogVy * (0.75 + (fi % 3) * 0.22),
                        baseAlpha: cfg.fogAlpha,
                        phase: fi * 1.3
                    });
                }

                for (var bi = 0; bi < 5; bi++) {
                    var bSize = 46 + (bi % 3) * 24;
                    var bsp = this.add.image(acW.x, acW.y, 'fx_cinema_bokeh')
                        .setOrigin(0.5, 0.5)
                        .setDisplaySize(bSize, bSize)
                        .setTint(cfg.bokehCol)
                        .setAlpha(cfg.bokehAlpha)
                        .setDepth(492000)
                        .setBlendMode(addBlend)
                        .setVisible(showNow);
                    this.arenaCinema.bokehs.push({
                        sp: bsp,
                        anchorX: acW.x,
                        anchorY: acW.y,
                        offsetX: (bi - 2) * 190,
                        offsetY: ((bi * 89) % 360) - 180,
                        spanX: 460,
                        spanY: 260,
                        vx: cfg.bokehVx * (0.8 + (bi % 3) * 0.2),
                        vy: cfg.bokehVy * (0.8 + (bi % 3) * 0.2),
                        baseAlpha: cfg.bokehAlpha,
                        phase: bi * 1.5
                    });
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
                if (this.rebuildArenaCinemaAtmos) this.rebuildArenaCinemaAtmos();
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
                        if (hasBackdrop && !pr.standaloneVisual) {
                            pr.obj.setVisible(false);
                        } else if (hasHdPillar) {
                            this.setSpriteTex(pr.obj, pillarHdKey);
                            var pScale = (pillarHdKey === 'hd_prop_dungeon_pillar' ? 0.50 : 0.52);
                            if (pr.visualTint && pr.obj.setTint) pr.obj.setTint(pr.visualTint);
                            else if (pr.obj.clearTint) pr.obj.clearTint();
                            pr.obj.setOrigin(0.5, 0.89).setScale(pScale).setPosition(pr.baseX, pr.baseY + 6).setVisible(true);
                        } else {
                            this.setSpriteTex(pr.obj, 'tex_prop_pillar');
                            if (pr.visualTint && pr.obj.setTint) pr.obj.setTint(pr.visualTint);
                            else if (pr.obj.clearTint) pr.obj.clearTint();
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
                if (this.setCinemaAtmosVisible) {
                    this.setCinemaAtmosVisible(!isPowerSave && useHdEnv);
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
