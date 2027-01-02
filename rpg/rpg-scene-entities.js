/**
 * rpg/rpg-scene-entities.js — 2D 斜角 RPG 實體視覺同步與主迴圈更新混入（VFX 已抽離至 rpg-scene-vfx.js）
 *
 * 由 rpg/rpg-scene.js 抽離（零行為變更），透過 createMethods(ctx) 掛載至 IsoCombatScene。
 */
(function (root) {
    'use strict';

    function createMethods(ctx) {
        var D = ctx.D;
        var isTypingElement = D.isTypingElement;
        var drawDiamond = D.drawDiamond;
        var L1_PIXEL_FONT_STACK = D.L1_PIXEL_FONT_STACK;
        var PLAYER_WALK_FRAMES_PER_TILE = D.PLAYER_WALK_FRAMES_PER_TILE;
        var MORPH_WALK_FRAMES_PER_TILE = D.MORPH_WALK_FRAMES_PER_TILE;
        var MOB_WALK_FRAMES_PER_TILE = D.MOB_WALK_FRAMES_PER_TILE;
        var AUTHENTIC_SPR_8DIR_DEFS = D.AUTHENTIC_SPR_8DIR_DEFS;
        var AUTHENTIC_DK_8DIR_MORPHS = D.AUTHENTIC_DK_8DIR_MORPHS;
        var KNIGHT_LEG_MORPHS = D.KNIGHT_LEG_MORPHS;
        var MORPH_FRONT_SW_DEFS = D.MORPH_FRONT_SW_DEFS;
        var resolveMorphDirSpec = D.resolveMorphDirSpec;
        var ANIM_8DIR_DEFS = D.ANIM_8DIR_DEFS;
        var MOB_SINGLE_DIR_DEFS = D.MOB_SINGLE_DIR_DEFS;
        var isClassAnimMorph = D.isClassAnimMorph;
        var getClassSkillFrameCount = D.getClassSkillFrameCount;
        var getMorphFrameCounts = D.getMorphFrameCounts;
        var MOB_SYMMETRIC = D.MOB_SYMMETRIC;
        var MOB_CLASSIC_NATIVE_RIGHT = D.MOB_CLASSIC_NATIVE_RIGHT;
        var MOB_ATK_FRAME_COUNTS = D.MOB_ATK_FRAME_COUNTS;

        var iso = ctx.iso;
        var maps = ctx.maps;
        var combatApi = ctx.combatApi;
        var bossHallLedger = ctx.bossHallLedger;
        var originX = ctx.originX;
        var originY = ctx.originY;
        var W = ctx.W;
        var H = ctx.H;
        var PhaserLib = ctx.PhaserLib;
        var engine = ctx.engine;
        var saveBridge = ctx.saveBridge;
        var ui = ctx.ui;

        return {
            createMobVisual: function (m) {
                if (!m || !this.mobVisuals) return null;
                if (this.mobVisuals.has(m.uid)) return this.mobVisuals.get(m.uid);
                var isBossMob = m.role === 'boss';
                var singleMobDef = MOB_SINGLE_DIR_DEFS[m.name] || null;
                var isGiantBoss = !!(singleMobDef && singleMobDef.giantBoss);
                var isColossal = !!(singleMobDef && singleMobDef.colossal);
                var shadow = this.add.image(0, 0, 'soft_ground_shadow').setScale(isColossal ? 2.65 : (isGiantBoss ? 1.55 : (isBossMob ? 0.84 : 0.56)), isColossal ? 1.92 : (isGiantBoss ? 1.15 : (isBossMob ? 0.68 : 0.48)));
                var auraRing = null;
                if (isBossMob && this.textures && this.textures.exists('fx_boss_aura_ring')) {
                    var bhCat = (root.MOD_BOSS_HALL && root.MOD_BOSS_HALL.BOSS_CATALOG) || null;
                    var bhSpecAura = bhCat && (bhCat[m.bossId] || bhCat[m.mobId] || (m.mobId === 'sanct_giltas' ? bhCat.giltas : null));
                    var auraCol = (ctx.mapData.isBossHall && ctx.mapData.atmosphere && ctx.mapData.atmosphere.bossAuraColor)
                        ? ctx.mapData.atmosphere.bossAuraColor
                        : ((bhSpecAura && bhSpecAura.auraColor != null) ? bhSpecAura.auraColor : 0x2dd4bf);
                    auraRing = this.add.image(0, 0, 'fx_boss_aura_ring')
                        .setScale(isColossal ? 2.80 : (isGiantBoss ? 1.65 : 0.95), isColossal ? 2.10 : (isGiantBoss ? 1.28 : 0.95))
                        .setTint(auraCol)
                        .setBlendMode(PhaserLib.BlendModes.ADD)
                        .setAlpha(0.42);
                }
                var reflectWallRing = isGiantBoss
                    ? this.add.ellipse(0, 0, isColossal ? 295 : 200, isColossal ? 152 : 104, 0xe11d48, 0.14).setStrokeStyle(3.5, 0xf43f5e, 0.95).setVisible(false)
                    : null;
                var hoverRing = this.add.ellipse(0, 0, isColossal ? 245 : (isGiantBoss ? 136 : (isBossMob ? 64 : 48)), isColossal ? 122 : (isGiantBoss ? 68 : (isBossMob ? 30 : 23)), 0xfde047, 0.08).setStrokeStyle(1.5, 0xfde047, 0.78).setVisible(false);
                var ring = this.add.ellipse(0, 0, isColossal ? 176 : (isGiantBoss ? 112 : (isBossMob ? 56 : 42)), isColossal ? 84 : (isGiantBoss ? 56 : (isBossMob ? 26 : 20)), 0x7f1d1d, isColossal ? 0.03 : 0.08).setStrokeStyle(1.2, 0xb45309, isColossal ? 0.24 : 0.52).setVisible(false);
                var preciseRing = this.add.ellipse(0, 0, isColossal ? 258 : (isGiantBoss ? 146 : (isBossMob ? 68 : 52)), isColossal ? 128 : (isGiantBoss ? 72 : (isBossMob ? 32 : 25)), 0xfacc15, 0.08).setStrokeStyle(2, 0xfacc15, 0.95).setVisible(false);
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
                if (m.isHealOrb) {
                    sprite = this.add.circle(0, 0, 15, 0x38bdf8, 0.86).setStrokeStyle(3, 0xe0f2fe, 0.96);
                } else if (this.hasTex(texKey)) {
                    sprite = this.createSprite(0, 0, texKey);
                } else {
                    var col = isBossMob ? 0xdc2626 : (m.role === 'elite' ? 0xf59e0b : (m.role === 'ranged' ? 0xa855f7 : 0xef4444));
                    sprite = this.add.circle(0, 0, isBossMob ? 18 : (m.role === 'elite' ? 14 : 10), col);
                }
                var hpBg = this.add.rectangle(0, 0, isBossMob ? 56 : 42, 5, 0x080706, 0.92).setStrokeStyle(1, 0x6b5031, 0.95);
                var hpFill = this.add.rectangle(0, 0, isBossMob ? 54 : 40, 3, m.isHealOrb ? 0x38bdf8 : (isBossMob ? 0xc82820 : (m.role === 'elite' ? 0xc9922b : 0xb82e26)), 1).setOrigin(0, 0.5);
                var label = this.add.text(0, 0, m.isHealOrb ? m.name : (m.name + ' Lv.' + m.lv), {
                    font: '12px ' + L1_PIXEL_FONT_STACK,
                    color: m.isHealOrb ? '#7dd3fc' : (isBossMob ? '#f4d58d' : (m.isSummonAdd ? '#f0b3a8' : (m.role === 'elite' ? '#e8c978' : '#f0b3a8'))),
                    stroke: '#070605', strokeThickness: 3
                }).setOrigin(0.5, 1);

                var visObj = {
                    sprite: sprite, shadow: shadow, auraRing: auraRing, reflectWallRing: reflectWallRing, hoverRing: hoverRing, ring: ring, preciseRing: preciseRing,
                    hpBg: hpBg, hpFill: hpFill, label: label, atkAnimTtl: 0, atkAnimDur: 0.28,
                    hurtAnimTtl: 0, recoilX: 0, recoilY: 0, lastWantRight: false,
                    prevWorldX: null, prevWorldY: null, walkDistAccum: 0,
                    prevGridU: null, prevGridV: null, gridWalkDist: 0, movingGraceTtl: 0,
                    lastHeadOffset: isGiantBoss ? 148 : 56
                };
                this.mobVisuals.set(m.uid, visObj);
                return visObj;
            },

            rebuildMobVisuals: function () {
                this.mobVisuals.forEach(function (vis) {
                    vis.sprite.destroy(); vis.shadow.destroy(); vis.ring.destroy();
                    if (vis.auraRing) vis.auraRing.destroy();
                    if (vis.reflectWallRing) vis.reflectWallRing.destroy();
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
                        font: '10.5px ' + L1_PIXEL_FONT_STACK,
                        color: c.canHeal ? '#cfe3f5' : (c.kind === 'summon' ? '#dfd0f2' : '#cfe8c7'),
                        stroke: '#070605', strokeThickness: 2.5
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
                            var cScale = ui.quality !== 'classic' ? 1.06 : 0.92;
                            var isWalkFrame = false;
                            var cwf = 0;
                            if (cvis.hurtAnimTtl > 0 && !isDowned && !isMoving) {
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
                            if (cvis.hurtAnimTtl > 0 && !isDowned && !isMoving) {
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
                    var compLabelAlpha = (isDowned || ratio < 0.9) ? 1.0 : 0.78;
                    cvis.label.setPosition(pos.x, pos.y - headOff - (isDowned ? 2 : 5)).setDepth(uiDepth + 0.1).setAlpha(compLabelAlpha);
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
                    var isGiantPick = !!(MOB_SINGLE_DIR_DEFS[m.name] && MOB_SINGLE_DIR_DEFS[m.name].giantBoss);
                    var halfW = isGiantPick ? 105 : 36;
                    var padBot = isGiantPick ? 36 : 18;
                    // 以怪物實際腳底至頭頂建立寬容點擊外框，兼顧遠近與重疊距離判斷
                    if (Math.abs(wx - pos.x) <= halfW && wy >= pos.y - hOff - 10 && wy <= pos.y + padBot) {
                        var score = Math.hypot(wx - pos.x, wy - (pos.y - hOff * 0.5));
                        if (score < bestScore) { bestScore = score; best = m; }
                    }
                }
                return best;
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
                        var fWalkIdx = -1;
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
                            if (this.hasTex(fwKey)) { activeTexKey = fwKey; fWalkIdx = fwIdx; }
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
                        var fOrig = this.getSpr8Origin(fDef, fDir, activeTexKey, fWalkIdx);
                        this.applySpriteOrigin(this.playerSprite, fOrig.ox, fOrig.oy, false);
                        var fScale = ui.quality !== 'classic' ? 1.12 : 0.98;
                        this.playerSprite.setScale(fScale);
                        var fIdleMet = this.getTextureMetrics(fDef.prefix + '_d' + fDir + '_idle_0') || fMet;
                        labelOffset = Math.round((fIdleMet ? fIdleMet.visH : 62) * fScale) + 10;
                    } else if (app.morph && isClassAnimMorph(app.morph)) {
                        // 原版 8 方向高階變身（如真夏納男騎士／真夏納男妖精，直接使用官方 hand-drawn 8 向 walk_0..3.png 與 skill_0..N.png）
                        var cmScale = ui.quality !== 'classic' ? 1.04 : 0.92;
                        var cmHurtAngle = 0;
                        var cmWalking = false;
                        var cmAv = app.morph;
                        var cmWk = 'sword1';
                        if (ui.playerHurtTtl > 0 && !p.moving) {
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
                        if (ui.playerHurtTtl > 0 && !p.moving) {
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
                        var pScale = ui.quality !== 'classic' ? 1.12 : 0.96;
                        var clsHurtAngle = 0;
                        var av = app.avatar || '王子';
                        var wk = app.wpnKey || 'sword1';
                        var isClsWalking = false;
                        if (ui.playerHurtTtl > 0 && !p.moving) {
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
                    if (vis.reflectWallRing) vis.reflectWallRing.setVisible(false);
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
                        var auDef = MOB_SINGLE_DIR_DEFS[m.name] || null;
                        var isColossalAu = !!(auDef && auDef.colossal);
                        var isGiantAu = !!(auDef && auDef.giantBoss);
                        vis.auraRing.setPosition(pos.x, pos.y + 2)
                            .setDepth(depth - 0.55)
                            .setScale((isColossalAu ? 2.80 : (isGiantAu ? 1.65 : 0.92)) + auWave * 0.06, (isColossalAu ? 2.10 : (isGiantAu ? 1.28 : 0.92)) + auWave * 0.06)
                            .setAlpha(0.36 + auWave * 0.08);
                    }
                    if (vis.reflectWallRing) {
                        var rwActive = !!(m.reflectWall && m.reflectWall.until > (engine.state.simTimeSec || 0));
                        if (rwActive) {
                            var rwKind = m.reflectWall.kind;
                            var rwCol = rwKind === 'melee' ? 0xef4444 : (rwKind === 'ranged' ? 0xf59e0b : 0xa855f7);
                            var rwPulse = 1 + Math.sin(time * 0.011) * 0.05;
                            vis.reflectWallRing
                                .setPosition(pos.x, pos.y - 6)
                                .setScale(rwPulse)
                                .setDepth(depth + 0.2)
                                .setFillStyle(rwCol, 0.14)
                                .setStrokeStyle(3.6, rwCol, 0.95)
                                .setVisible(true);
                        } else {
                            vis.reflectWallRing.setVisible(false);
                        }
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
                            var s8WalkIdx = -1;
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
                                if (this.hasTex(s8wKey)) { s8TexKey = s8wKey; s8WalkIdx = s8wIdx; }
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
                            var s8Orig = this.getSpr8Origin(sDef8, s8Dir, s8TexKey, s8WalkIdx);
                            this.applySpriteOrigin(vis.sprite, s8Orig.ox, s8Orig.oy, false);
                            var s8Scale = ui.quality !== 'classic' ? (m.role === 'boss' ? 1.22 : (m.role === 'elite' ? 1.12 : 1.04)) : (m.role === 'boss' ? 1.06 : (m.role === 'elite' ? 0.96 : 0.88));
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
                            var m8Scale = ui.quality !== 'classic' ? 1.02 : 0.86;
                            vis.sprite.setScale(m8Scale);
                            vis.sprite.setAngle(mHurtBounce > 0 ? ((vis.recoilX >= 0 ? 1 : -1) * mHurtBounce * 6) : 0);
                            headOffset = Math.round((m8BaseMet ? m8BaseMet.visH : 54) * m8Scale) + 10;
                        } else {
                            // 單向原版經典怪與半身破地巨型魔王（吉爾塔斯）：完整原廠序列渲染
                            var mobTexKey = null;
                            var useMobSynthWalk = false;
                            var mobWalkPack = null;
                            var sDef = MOB_SINGLE_DIR_DEFS[m.name] || { idle: 3, atk: MOB_ATK_FRAME_COUNTS[m.name] || 4 };
                            var isGiantM = !!sDef.giantBoss;
                            var sFlipX = (isGiantM || MOB_SYMMETRIC[m.name]) ? false : (wantRight !== !!MOB_CLASSIC_NATIVE_RIGHT[m.name]);
                            vis.sprite.setFlipX(sFlipX);
                            if (isGiantM && m.castState && sDef.sk > 0) {
                                var skIdxG = Math.floor((time * 0.009) + m.phase) % sDef.sk;
                                var skKeyG = 'mob_' + m.name + '_sk_' + skIdxG;
                                if (this.hasTex(skKeyG)) mobTexKey = skKeyG;
                            } else if (vis.atkAnimTtl > 0.06) {
                                var atkCnt = sDef.atk || 4;
                                var maf = Math.min(atkCnt - 1, Math.floor((1 - vis.atkAnimTtl / mobAtkDur) * atkCnt));
                                var mak = 'mob_' + m.name + '_atk_' + maf;
                                if (this.hasTex(mak)) mobTexKey = mak;
                            } else if (vis.hurtAnimTtl > 0) {
                                var hCntG = isGiantM ? Math.max(1, sDef.hurt || 1) : 1;
                                var hIdxG = Math.min(hCntG - 1, Math.floor((1 - Math.min(1, vis.hurtAnimTtl / 0.22)) * hCntG));
                                var hKeyG = 'mob_' + m.name + '_hurt_' + hIdxG;
                                if (this.hasTex(hKeyG)) mobTexKey = hKeyG;
                                else if (this.hasTex('mob_' + m.name + '_hurt_0')) mobTexKey = 'mob_' + m.name + '_hurt_0';
                            } else if (!isGiantM && isMobMoving && !isPowerSave) {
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
                            var baseScale = isGiantM
                                ? (ui.quality !== 'classic' ? (sDef.scaleHd || 0.62) : (sDef.scaleClassic || 0.54))
                                : (ui.quality !== 'classic' ? (m.role === 'elite' ? 1.12 : 1.02) : (m.role === 'elite' ? 0.94 : 0.84));
                            if (isGiantM) {
                                this.applySpriteOrigin(vis.sprite, sDef.anchorOx != null ? sDef.anchorOx : 0.54, sDef.anchorOy != null ? sDef.anchorOy : 0.78, false);
                                vis.sprite.setScale(baseScale);
                                vis.sprite.setAngle(0);
                                mRecoilX = 0; mRecoilY = 0;
                                headOffset = Math.round(235 * baseScale) + 12;
                            } else {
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
                                vis.sprite.setScale(baseScale);
                                vis.sprite.setAngle(mHurtBounce > 0 ? ((vis.recoilX >= 0 ? 1 : -1) * mHurtBounce * 6) : 0);
                                headOffset = Math.round((mobMet ? mobMet.visH : 54) * baseScale) + 10;
                            }
                        }
                        if (vis.sprite.setTint && vis.sprite.clearTint) {
                            var rwTint = (m.reflectWall && m.reflectWall.until > engine.state.simTimeSec)
                                ? (m.reflectWall.kind === 'melee' ? 0xffb3b3 : (m.reflectWall.kind === 'ranged' ? 0xffe4a3 : 0xd8b4fe))
                                : 0;
                            if (m.isPhantom) vis.sprite.setTint(mHurtRatio > 0.45 ? 0xe0f7ff : 0x9be7ff); // 長老幻影受擊時仍保持淡青
                            else if (mHurtRatio > 0.72) vis.sprite.setTint(0xffffff);
                            else if (mHurtRatio > 0.45) vis.sprite.setTint(0xffd8d8);
                            else if (m.staggerUntil > engine.state.simTimeSec) vis.sprite.setTint(0xfde68a); // 斷招破綻
                            else if (rwTint) vis.sprite.setTint(rwTint); // 吉爾塔斯血壁空間三色結界提示
                            else if (m.guardUntil > engine.state.simTimeSec) vis.sprite.setTint(0xbfdbfe); // 克特架勢
                            else if (isHovered) vis.sprite.setTint(0xfff1c9);
                            else vis.sprite.clearTint();
                        }
                        if (m.isPhantom && vis.sprite.setAlpha) vis.sprite.setAlpha(0.72);
                    }

                    vis.lastHeadOffset = headOffset;
                    vis.sprite.setPosition(pos.x + mRecoilX, pos.y + lungeY + mRecoilY).setDepth(depth);
                    var ratio = Math.max(0, Math.min(1, m.hp / Math.max(1, m.maxHp)));
                    // 血條與名稱永遠浮在樹冠上方，避免被樹木遮擋；巨型殿堂主王（如吉爾塔斯）由頂部專屬大血條呈現，隱藏重疊世界浮動名牌避免撞入頂部 HUD
                    var hideWorldBossPlate = !!(ctx.mapData && ctx.mapData.isBossHall && m.role === 'boss' && MOB_SINGLE_DIR_DEFS[m.name] && MOB_SINGLE_DIR_DEFS[m.name].giantBoss);
                    var uiDepth = 480000 + Math.round(pos.y);
                    if (vis._lastLocked !== isLocked) {
                        vis._lastLocked = isLocked;
                        vis.hpBg.setStrokeStyle(isLocked ? 1.5 : 1, isLocked ? 0xf87171 : 0x6b5031, isLocked ? 1 : 0.95);
                    }
                    vis.hpBg.setVisible(!hideWorldBossPlate).setPosition(pos.x, pos.y - headOffset).setDepth(uiDepth);
                    vis.hpFill.setVisible(!hideWorldBossPlate).setPosition(pos.x - (m.role === 'boss' ? 27 : 20), pos.y - headOffset).setScale(ratio, 1).setDepth(uiDepth + 0.05);
                    vis.label.setVisible(!hideWorldBossPlate).setPosition(pos.x, pos.y - headOffset - 6).setDepth(uiDepth + 0.1);
                    if (isLocked) {
                        lockedPos = pos;
                        lockedHeadOff = hideWorldBossPlate ? Math.max(110, headOffset - 26) : headOffset;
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

            resolveNameplateOverlaps: function () {
                // 每幀零配置名牌避讓：boss(固定) > player(固定) > normal mob > companion
                var slots = this._plateSlots;
                if (!slots) { slots = []; this._plateSlots = slots; }
                var z = (this.cameras && this.cameras.main && this.cameras.main.zoom) ? this.cameras.main.zoom : 1;
                var invZ = 1 / Math.max(0.25, z);
                var n = 0;
                function pushSlot(lbl, fixed) {
                    if (!lbl || !lbl.visible) return;
                    var s = slots[n];
                    if (!s) { s = { label: null, sx: 0, sy: 0, baseY: 0, fixed: false }; slots[n] = s; }
                    s.label = lbl;
                    s.sx = lbl.x * z;
                    s.sy = lbl.y * z;
                    s.baseY = lbl.y;
                    s.fixed = fixed;
                    n++;
                }
                var mobs = engine && engine.state ? engine.state.mobs : null;
                if (mobs && this.mobVisuals) {
                    for (var bi = 0; bi < mobs.length; bi++) {
                        if (mobs[bi].role !== 'boss') continue;
                        var bvis = this.mobVisuals.get(mobs[bi].uid);
                        if (bvis) pushSlot(bvis.label, true);
                    }
                }
                if (this.playerLabel) pushSlot(this.playerLabel, true);
                if (mobs && this.mobVisuals) {
                    for (var mi = 0; mi < mobs.length; mi++) {
                        if (mobs[mi].role === 'boss') continue;
                        var mvis = this.mobVisuals.get(mobs[mi].uid);
                        if (mvis) pushSlot(mvis.label, false);
                    }
                }
                var comps = engine && engine.state ? engine.state.companions : null;
                if (comps && this.companionVisuals) {
                    for (var ci = 0; ci < comps.length; ci++) {
                        var cvis = this.companionVisuals.get(comps[ci].uid);
                        if (cvis) pushSlot(cvis.label, false);
                    }
                }
                for (var i = 0; i < n; i++) {
                    var cur = slots[i];
                    if (cur.fixed) continue;
                    var shiftPx = 0;
                    for (var pass = 0; pass < 2; pass++) {
                        var hit = false;
                        for (var j = 0; j < i; j++) {
                            var oth = slots[j];
                            if (Math.abs(cur.sx - oth.sx) < 56 && Math.abs((cur.sy - shiftPx) - oth.sy) < 13) {
                                hit = true;
                                break;
                            }
                        }
                        if (!hit) break;
                        shiftPx = Math.min(26, shiftPx + 13);
                    }
                    if (shiftPx > 0) {
                        cur.sy -= shiftPx;
                        cur.label.setY(cur.baseY - shiftPx * invZ);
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

                if (!typing && !ui.rushModalOpen) {
                    if (PhaserLib.Input.Keyboard.JustDown(this.keys.ESC)) {
                        if (ctx.hud.exitModalEl && ctx.hud.exitModalEl.style.display === 'flex') {
                            ctx.hud.closeExitModal();
                        } else if (ctx.hud.bossHallModalEl && ctx.hud.bossHallModalEl.style.display === 'flex') {
                            ctx.hud.bossHallModalEl.style.display = 'none';
                            ctx.hud.reshowDefeatReportIfDead();
                        } else if (ctx.hud.battleReportModalEl && ctx.hud.battleReportModalEl.style.display === 'flex') {
                            if (!ctx.hud.isDeadInBossHall()) ctx.hud.battleReportModalEl.style.display = 'none';
                        } else {
                            ui.mouseHoldMove = false;
                            engine.dispatchCommand({ type: 'cancel' });
                            ctx.hud.syncHud();
                        }
                    }
                    if (PhaserLib.Input.Keyboard.JustDown(this.keys.TAB)) {
                        var cyc = engine.dispatchCommand({ type: 'cycle_target' });
                        if (cyc.ok) ctx.hud.showToast('鎖定：' + cyc.mobName, '#fca5a5');
                        else ctx.hud.showToast('附近沒有可鎖定怪物', '#fbbf24');
                        ctx.hud.syncHud();
                    }
                    if (PhaserLib.Input.Keyboard.JustDown(this.keys.SPACE) && !engine.player.dead) {
                        if (!engine.state.targetMobUid) {
                            var cyc2 = engine.dispatchCommand({ type: 'cycle_target', maxDist: 12 });
                            if (!cyc2.ok) ctx.hud.showToast('附近沒有可攻擊怪物', '#fbbf24');
                        }
                        if (engine.state.targetMobUid) {
                            if (!engine.state.autoAttack) engine.dispatchCommand({ type: 'use_hotbar', slot: 1 });
                            engine.dispatchCommand({ type: 'select_mob', mobUid: engine.state.targetMobUid });
                        }
                        ctx.hud.syncHud();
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
                        if (mvRes && mvRes.autoCombatDisabled) ctx.hud.showToast('已切換為手動走位', '#fbbf24');
                    }
                    if (kbDx !== 0 || kbDy !== 0) ui.mouseHoldMove = false;
                } else if (ui.lastKbVecKey !== '0,0') {
                    ui.lastKbVecKey = '0,0';
                    engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });
                }

                // 按住左鍵超過 160ms 進入天堂連續跟游標移動（使用連續向量 set_move_vec，不走離散格心重算）
                if (ui.rushModalOpen) {
                    if (ui.mouseHoldActive) engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });
                    ui.mouseHoldMove = false;
                    ui.mouseHoldActive = false;
                } else if (ui.mouseHoldMove) {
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

                if (!ui.rushModalOpen && !(ctx.hud && ctx.hud.isAnyModalOpen && ctx.hud.isAnyModalOpen())) {
                    var advSteps = engine.advance(realDtMs);
                    if (advSteps > 0 && ctx.hallState && ctx.hallState.formalEntry && ctx.mapData && ctx.mapData.isBossHall && !(engine.state && engine.state.bossHall && engine.state.bossHall.settled)) {
                        var mcRef = root.L1_MODE_CTRL;
                        if (mcRef && typeof mcRef.recordFormalCombatMs === 'function') mcRef.recordFormalCombatMs(advSteps * 50);
                    }
                    this.consumeCombatEvents();
                }

                if (ui.portalCooldownSec > 0) {
                    ui.portalCooldownSec = Math.max(0, ui.portalCooldownSec - dtSec);
                } else if (!engine.player.dead) {
                    var portalsList = Array.isArray(ctx.mapData.portals) && ctx.mapData.portals.length
                        ? ctx.mapData.portals
                        : (ctx.mapData.dungeonPortal ? [ctx.mapData.dungeonPortal] : []);
                    for (var pi3 = 0; pi3 < portalsList.length; pi3++) {
                        var dpInfo = portalsList[pi3];
                        if (Math.hypot(engine.player.u - (dpInfo.u + 0.5), engine.player.v - (dpInfo.v + 0.5)) < 0.72) {
                            if (dpInfo.targetMapId === 'talking_island_dungeon_1f' || dpInfo.targetMapId === 'talking_island_dungeon_2f') {
                                ui.portalCooldownSec = 3.0;
                                ui.mouseHoldMove = false;
                                ui.mouseHoldActive = false;
                                engine.dispatchCommand({ type: 'set_move_vec', dx: 0, dy: 0 });
                                if (engine.state && Array.isArray(engine.state.path)) engine.state.path.length = 0;
                                ctx.hud.openBossHallModal();
                                ctx.hud.showToast('傳送門已導向 BOSS 討伐殿堂！', '#fde68a');
                                return;
                            }
                            ctx.hud.switchMap(dpInfo.targetMapId, null, dpInfo.spawnU, dpInfo.spawnV);
                            return;
                        }
                    }
                }

                // v6.5.0 純渲染層極短視覺頓幀（僅凍結該幀動畫表現 visDtSec，engine.advance 模擬步長完全不受影響；powersave 省電停用）
                var visDtSec = dtSec;
                if (ui.renderHitstopMs > 0 && ui.quality !== 'powersave' && ui.quality !== 'eco') {
                    ui.renderHitstopMs = Math.max(0, ui.renderHitstopMs - realDtMs);
                    visDtSec = 0;
                } else if (ui.renderHitstopMs > 0) {
                    ui.renderHitstopMs = 0;
                }
                var interpAlpha = engine.getInterpAlpha ? engine.getInterpAlpha() : 1;
                this.syncPlayerVisual(visDtSec, interpAlpha);
                if (this.syncCompanionVisuals) this.syncCompanionVisuals(time, visDtSec, interpAlpha);
                this.syncMobVisuals(time, visDtSec, interpAlpha);

                var pgp = this.getRenderGridPos(engine.player, interpAlpha);
                if (ui.lockOpeningFocus) {
                    var movedFromSpawn = !!(ctx.mapData && ctx.mapData.spawnPoint && Math.hypot(pgp.u - ctx.mapData.spawnPoint.u, pgp.v - ctx.mapData.spawnPoint.v) > 0.25);
                    var manualMove = !!((engine.state.path && engine.state.path.length > 0) || ui.mouseHoldActive);
                    if (movedFromSpawn || manualMove) ui.lockOpeningFocus = false;
                } else if (ui.openingCamBlend > 0) {
                    ui.openingCamBlend = Math.max(0, ui.openingCamBlend - dtSec * 2.2);
                }
                var targetPos = ctx.hud.computeOpeningCamFocus(pgp.u, pgp.v);
                this.centerCameraSafely(targetPos.x, targetPos.y);
                if (this.resolveNameplateOverlaps) this.resolveNameplateOverlaps();

                if (this.portalLabels && this.portalLabels.length) {
                    var hideFarPortalLabel = !!(ctx.mapData && ctx.mapData.isBossHall);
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
                    ctx.hud.syncHud();
                    ctx.hud.renderMinimap();
                    if (ui.frameIntervals.length >= 10 && root.MOD_DIAG && root.MOD_DIAG.computePercentiles) {
                        var stPerf = root.MOD_DIAG.computePercentiles(ui.frameIntervals);
                        ui.perf = { fps: stPerf.mean > 0 ? +(1000 / stPerf.mean).toFixed(1) : 0, p50: stPerf.p50, p95: stPerf.p95 };
                    }
                    if (ctx.devConsole) {
                        ctx.devConsole.update({
                            map: ctx.mapData, player: engine.player, path: engine.state.path,
                            mobs: engine.state.mobs, zoom: ui.zoom, perf: ui.perf
                        });
                    }
                    if (Math.floor(time / 5000) !== this._lastAnaBucket) {
                        this._lastAnaBucket = Math.floor(time / 5000);
                        if (root.MOD_ANALYTICS && typeof root.MOD_ANALYTICS.recordTick === 'function' && saveBridge && saveBridge.getStats().liveSyncEnabled) {
                            var curG = ctx.mapData && ctx.mapData.getGround ? ctx.mapData.getGround(Math.floor(engine.player.u), Math.floor(engine.player.v)) : null;
                            var inSafe = curG === maps.GROUND.SAFE;
                            root.MOD_ANALYTICS.recordTick({
                                sourceMode: 'rpg',
                                roleName: engine.player.name || '未命名',
                                mapId: ctx.mapData ? ctx.mapData.mapId : 'rpg',
                                mapName: ctx.mapData ? (ctx.mapData.shortTitle || ctx.mapData.title) : '2D RPG',
                                ruleMode: (typeof player !== 'undefined' && player && player.classicMode) ? 'classic' : 'normal',
                                totalSec: 5,
                                combatSec: (!inSafe && !engine.player.dead) ? 5 : 0
                            });
                        }
                    }
                }
            }

        };
    }

    var exported = { createMethods: createMethods };
    root.MOD_RPG_SCENE_ENTITIES = exported;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
