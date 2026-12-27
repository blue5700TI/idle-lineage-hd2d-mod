/**
 * rpg/rpg-scene-entities.js — 2D 斜角 RPG 實體視覺同步、戰鬥事件消費與疊層 VFX 混入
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
                var isGiantBoss = !!(MOB_SINGLE_DIR_DEFS[m.name] && MOB_SINGLE_DIR_DEFS[m.name].giantBoss);
                var shadow = this.add.image(0, 0, 'soft_ground_shadow').setScale(isGiantBoss ? 1.85 : (isBossMob ? 0.84 : 0.56), isGiantBoss ? 1.35 : (isBossMob ? 0.68 : 0.48));
                var auraRing = null;
                if (isBossMob && this.textures && this.textures.exists('fx_boss_aura_ring')) {
                    var bhCat = (root.MOD_BOSS_HALL && root.MOD_BOSS_HALL.BOSS_CATALOG) || null;
                    var bhSpecAura = bhCat && (bhCat[m.bossId] || bhCat[m.mobId] || (m.mobId === 'sanct_giltas' ? bhCat.giltas : null));
                    var auraCol = (ctx.mapData.isBossHall && ctx.mapData.atmosphere && ctx.mapData.atmosphere.bossAuraColor)
                        ? ctx.mapData.atmosphere.bossAuraColor
                        : ((bhSpecAura && bhSpecAura.auraColor != null) ? bhSpecAura.auraColor : 0x2dd4bf);
                    auraRing = this.add.image(0, 0, 'fx_boss_aura_ring')
                        .setScale(isGiantBoss ? 2.15 : 0.95, isGiantBoss ? 1.65 : 0.95)
                        .setTint(auraCol)
                        .setBlendMode(PhaserLib.BlendModes.ADD)
                        .setAlpha(0.42);
                }
                var reflectWallRing = isGiantBoss
                    ? this.add.ellipse(0, 0, 230, 118, 0xe11d48, 0.14).setStrokeStyle(3.5, 0xf43f5e, 0.95).setVisible(false)
                    : null;
                var hoverRing = this.add.ellipse(0, 0, isGiantBoss ? 185 : (isBossMob ? 64 : 48), isGiantBoss ? 92 : (isBossMob ? 30 : 23), 0xfde047, 0.08).setStrokeStyle(1.5, 0xfde047, 0.78).setVisible(false);
                var ring = this.add.ellipse(0, 0, isGiantBoss ? 175 : (isBossMob ? 60 : 44), isGiantBoss ? 86 : (isBossMob ? 28 : 21), 0xef4444, 0.16).setStrokeStyle(2, 0xef4444, 0.95).setVisible(false);
                var preciseRing = this.add.ellipse(0, 0, isGiantBoss ? 196 : (isBossMob ? 68 : 52), isGiantBoss ? 98 : (isBossMob ? 32 : 25), 0xfacc15, 0.08).setStrokeStyle(2, 0xfacc15, 0.95).setVisible(false);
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
                        ctx.hud.rpgSfx.playAttack(!!ev.crit);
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
                        ctx.hud.rpgSfx.playMobAttack(atkMobName);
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
                        if (ev.ele === 'magic') ctx.hud.rpgSfx.playSpell('光箭');
                        else if (ev.ele === 'fire') ctx.hud.rpgSfx.playSpell('燃燒的火球');
                        else if (ev.ele === 'precise') ctx.hud.rpgSfx.playSpell('精準目標');
                        else ctx.hud.rpgSfx.playSpell(ev.skillName);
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
                        ctx.hud.appendLog('施放【' + ev.skillName + '】', '#93c5fd');
                    } else if (ev.type === 'buff_applied') {
                        ui.playerSkillAnimDur = 0.38;
                        ui.playerSkillAnimTtl = 0.38;
                        ctx.hud.rpgSfx.playSpell(ev.skillId === 'item_speed_pot' ? '加速術' : '保護罩');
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
                            ctx.hud.appendLog('團隊光環【' + ev.skillName + '】已共享給全體同行夥伴！', '#fde047');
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
                        ctx.hud.rpgSfx.playSpell('勇猛意志');
                        var rpPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(rpPos.x, rpPos.y - 76, '盟友合擊 x' + (ev.count || 1) + '！', '#fde047', 16);
                        ctx.hud.appendLog('發號施令！' + (ev.count || 1) + ' 名同行夥伴對【' + (ev.mobName || '目標') + '】發動協戰合擊！', '#fde047');
                    } else if (ev.type === 'companion_heal') {
                        var healCvis = this.companionVisuals ? this.companionVisuals.get(ev.compUid) : null;
                        if (healCvis) {
                            healCvis.skillAnimDur = 0.44;
                            healCvis.skillAnimTtl = 0.44;
                        }
                        ctx.hud.rpgSfx.playSpell('初級治癒術');
                        var chPos = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                        if (allowVfx) {
                            this.spawnSpriteFx('fx_heal', 11, chPos.x, chPos.y - 18, { duration: 0.58, fps: 16, scale: 1.05 });
                        }
                        if (ev.targetType !== 'player') {
                            this.spawnFloatingText(chPos.x, chPos.y - 50, '+' + ev.amount, '#4ade80', 14);
                        }
                        ctx.hud.appendLog('' + ev.compName + ' 對【' + ev.targetName + '】施放治癒術 +' + ev.amount + ' HP', '#86efac');
                    } else if (ev.type === 'companion_downed') {
                        ctx.hud.rpgSfx.playCue('companion_down');
                        var cdPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(cdPos.x, cdPos.y - 54, '重傷休養！', '#fca5a5', 14);
                        ctx.hud.appendLog('同伴【' + ev.name + '】重傷暫退（回安全區或 12 秒後自動重返戰線）', '#fbbf24');
                    } else if (ev.type === 'companion_revive') {
                        ctx.hud.rpgSfx.playSpell('初級治癒術');
                        var crPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(crPos.x, crPos.y - 54, '重返戰線！', '#86efac', 14);
                        if (allowVfx && this.hasTex('fx_heal_0')) {
                            this.spawnSpriteFx('fx_heal', 11, crPos.x, crPos.y - 18, { duration: 0.52, fps: 16, scale: 1.0 });
                        }
                        ctx.hud.appendLog('同伴【' + ev.name + '】已恢復並重新歸隊！', '#4ade80');
                    } else if (ev.type === 'boss_cast_start') {
                        ctx.hud.rpgSfx.playCue('boss_warn');
                        var bcPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var isGiantCast = !!(MOB_SINGLE_DIR_DEFS[ev.mobName] && MOB_SINGLE_DIR_DEFS[ev.mobName].giantBoss);
                        var bcCol = ev.colorKind === 'cancel' ? '#e879f9'
                            : (ev.colorKind === 'blood_wall' ? '#fb7185'
                                : (ev.colorKind === 'sand' ? '#fbbf24'
                                    : (ev.colorKind === 'poison' || ev.colorKind === 'earth' ? '#4ade80'
                                        : (ev.colorKind === 'water' || ev.colorKind === 'lightning' ? '#7dd3fc' : (ev.enraged ? '#fb7185' : '#fde047')))));
                        this.spawnFloatingText(bcPos.x, bcPos.y - (isGiantCast ? 148 : 76), '' + ev.skn + '！', bcCol, 16);
                        if (allowVfx && ev.mobName === '吉爾塔斯' && this.hasTex('mob_吉爾塔斯_skfx_0')) {
                            this.spawnSpriteFx('mob_吉爾塔斯_skfx', 6, bcPos.x, bcPos.y - 36, { duration: 0.72, fps: 10, scale: 0.76, addBlend: true });
                        } else if (allowVfx && ev.mobName === '安塔瑞斯' && this.hasTex('mob_安塔瑞斯_skfx_0')) {
                            this.spawnSpriteFx('mob_安塔瑞斯_skfx', 9, bcPos.x, bcPos.y - 26, { duration: 0.85, fps: 11, scale: 1.15, addBlend: true });
                        } else if (allowVfx && ev.mobName === '法利昂' && this.hasTex('mob_法利昂_skfx_0')) {
                            this.spawnSpriteFx('mob_法利昂_skfx', 11, bcPos.x, bcPos.y - 26, { duration: 0.88, fps: 12, scale: 1.12, addBlend: true });
                        } else if (allowVfx && ev.mobName === '林德拜爾' && this.hasTex('mob_林德拜爾_skfx_0')) {
                            this.spawnSpriteFx('mob_林德拜爾_skfx', 3, bcPos.x, bcPos.y - 34, { duration: 0.65, fps: 8, scale: 1.15, addBlend: true });
                        } else if (allowVfx && ev.mobName === '巴拉卡斯' && this.hasTex('mob_巴拉卡斯_skfx_0')) {
                            this.spawnSpriteFx('mob_巴拉卡斯_skfx', 8, bcPos.x, bcPos.y - 26, { duration: 0.85, fps: 10, scale: 1.18, addBlend: true });
                        }
                        if (ev.castKind === 'reflect_wall' || ev.colorKind === 'blood_wall') {
                            ctx.hud.appendLog(ev.mobName + ' 正在詠唱【血壁空間】！立刻使用斷招技可阻止反傷結界並開啟破綻！', '#fb7185');
                        } else if (ev.castKind === 'earth_ring') {
                            ctx.hud.appendLog(ev.mobName + ' 蓄力【大地怒吼】外環震地！衝進地龍身邊內圈即可安全閃避！', '#4ade80');
                        } else if (ev.castKind === 'frost_breath') {
                            ctx.hud.appendLog(ev.mobName + ' 蓄力【寒冰噴吐】扇形吐息！請往側面或龍背繞行閃避！', '#7dd3fc');
                        } else if (ev.castKind === 'seal_domain') {
                            ctx.hud.appendLog(ev.mobName + ' 詠唱【封印禁地】！快斷招阻止大範圍沉默並開啟破綻！', '#c4b5fd');
                        } else if (ev.castKind === 'sandstorm' || ev.colorKind === 'sand') {
                            ctx.hud.appendLog(ev.mobName + ' 掀起【沙塵暴】！閃離土黃警戒圈或斷招，命中將沉默無法施法！', '#fbbf24');
                        } else if (ev.castKind === 'poison_storm' || ev.colorKind === 'poison') {
                            ctx.hud.appendLog(ev.mobName + ' 釋放【毒氣風暴】！避開墨綠劇毒雙環防止劇毒侵蝕！', '#4ade80');
                        } else if (ev.skn === '審判落雷' && ev.followName) {
                            ctx.hud.appendLog(ev.mobName + ' 用【審判落雷】點名 ' + ev.followName + '！紅圈會跟著他，快離開隊友！', '#fca5a5');
                        } else if (ev.skn === '盾擊') {
                            ctx.hud.appendLog(ev.mobName + ' 舉盾衝撞【盾擊】！往後退閃開，被打中會暈眩！', '#e2e8f0');
                        } else if (ev.colorKind === 'cancel' || ev.castKind === 'mass_cancel') {
                            ctx.hud.appendLog(ev.mobName + ' 開始詠唱【' + ev.skn + '】！未打斷或未閃離將驅散增益！', '#e879f9');
                        } else {
                            ctx.hud.appendLog('' + ev.mobName + ' 開始詠唱【' + ev.skn + '】！請閃避警戒圈或使用斷招技！', ev.colorKind === 'lightning' ? '#7dd3fc' : '#fca5a5');
                        }
                    } else if (ev.type === 'boss_orb_heal') {
                        var ohFrom = iso.gridToWorld(ev.fromU, ev.fromV, originX, originY);
                        var ohTo = iso.gridToWorld(ev.toU, ev.toV, originX, originY);
                        this.spawnFloatingText(ohTo.x, ohTo.y - 135, '生命之泉 +' + Math.floor(ev.amount || 0), '#7dd3fc', 15);
                        if (allowVfx) {
                            this.vfxEffects.push({
                                kind: 'bolt', x1: ohFrom.x, y1: ohFrom.y - 16, x2: ohTo.x, y2: ohTo.y - 42,
                                color: 0x38bdf8, ttl: 0.42, maxTtl: 0.42
                            });
                        }
                        ctx.hud.appendLog('【生命之泉水珠】為 ' + (ev.bossName || '法利昂') + ' 回復 ' + Math.floor(ev.amount || 0) + ' HP！請優先擊碎水珠！', '#7dd3fc');
                    } else if (ev.type === 'boss_reflect_wall_start') {
                        ctx.hud.rpgSfx.playCue('boss_stance');
                        var rwPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var rwHex = ev.kind === 'melee' ? 0xef4444 : (ev.kind === 'ranged' ? 0xf59e0b : 0xa855f7);
                        var rwTxtCol = ev.kind === 'melee' ? '#fca5a5' : (ev.kind === 'ranged' ? '#fde68a' : '#e9d5ff');
                        var rwLbl = ev.kindLabel || (ev.kind === 'melee' ? '近距離' : (ev.kind === 'ranged' ? '遠距離' : '魔法'));
                        this.spawnFloatingText(rwPos.x, rwPos.y - 156, '血壁空間：反彈' + rwLbl + '！', rwTxtCol, 18);
                        if (allowVfx) {
                            if (this.hasTex('mob_吉爾塔斯_skfx_0')) {
                                this.spawnSpriteFx('mob_吉爾塔斯_skfx', 6, rwPos.x, rwPos.y - 36, { duration: 0.78, fps: 10, scale: 0.85, addBlend: true });
                            }
                            this.activeVfx.push({ kind: 'shock_ring', x: rwPos.x, y: rwPos.y, radiusPx: 125, color: rwHex, ttl: 0.56, maxTtl: 0.56 });
                            this.spawnDynamicLight(rwPos.x, rwPos.y - 18, rwHex, 240, 0.72, { intensity: 0.68 });
                        }
                        ctx.hud.appendLog('【血壁空間】' + (ev.mobName || '吉爾塔斯') + ' 展開「' + rwLbl + '反射」' + (ev.duration || 6.5) + ' 秒！請切換攻擊方式、停手或開絕對屏障！', rwTxtCol);
                    } else if (ev.type === 'boss_reflect_wall_hit') {
                        var rwhPos = iso.gridToWorld(ev.u != null ? ev.u : engine.player.u, ev.v != null ? ev.v : engine.player.v, originX, originY);
                        var rwhHex = ev.kind === 'melee' ? 0xef4444 : (ev.kind === 'ranged' ? 0xf59e0b : 0xa855f7);
                        if (allowVfx) {
                            this.spawnPhysicsSparks(rwhPos.x, rwhPos.y - 26, rwhHex, 6, { speed: 120, upVel: 85, ttl: 0.28 });
                        }
                        if (ev.sourceUid === 'player') {
                            this.spawnFloatingText(rwhPos.x, rwhPos.y - 60, '血壁反傷 -' + ev.dmg, '#fb7185', 16);
                        }
                    } else if (ev.type === 'boss_reflect_wall_end') {
                        if (ev.reason === 'expired') {
                            ctx.hud.appendLog((ev.mobName || '吉爾塔斯') + ' 的【血壁空間】已消散，全力進攻！', '#86efac');
                        }
                    } else if (ev.type === 'boss_stance_start') {
                        ctx.hud.rpgSfx.playCue('boss_stance');
                        var stPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(stPos.x, stPos.y - 84, '架勢！', '#e2e8f0', 17);
                        if (allowVfx) this.activeVfx.push({ kind: 'shock_ring', x: stPos.x, y: stPos.y, radiusPx: 70, color: 0xe2e8f0, ttl: 0.5, maxTtl: 0.5 });
                        ctx.hud.appendLog(ev.mobName + ' 舉盾架勢 ' + ev.duration + ' 秒：近戰會被反彈，先停手或改用法術！', '#e2e8f0');
                    } else if (ev.type === 'party_stunned') {
                        ctx.hud.rpgSfx.playCue('boss_stun');
                        var psW = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var psLbl = ev.kind === 'paralyze' ? '麻痺！' : '暈眩！';
                        this.spawnFloatingText(psW.x, psW.y - 70, psLbl, '#a5b4fc', 16);
                        if (allowVfx && this.hasTex('fx_stun_0')) {
                            this.spawnSpriteFx('fx_stun', 4, psW.x, psW.y - 52, { duration: Math.min(1.2, ev.sec), fps: 8, scale: 1.2 });
                        }
                        if (ev.targetType === 'player') ctx.hud.appendLog('你' + (ev.kind === 'paralyze' ? '被麻痺' : '被暈眩') + ' ' + ev.sec + ' 秒，暫時無法行動（藥水仍可使用）', '#a5b4fc');
                    } else if (ev.type === 'boss_summon_adds') {
                        ctx.hud.rpgSfx.playSpell('召喚術');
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
                        ctx.hud.appendLog('' + ev.mobName + ' 召喚了 ' + ev.count + ' 名【' + (ev.addName || '黑騎士') + '】' + (ev.addName === '長老幻影' ? '，幻影存活時長老受到的傷害降低，先打幻影！' : '護衛包夾！'), '#fb923c');
                    } else if (ev.type === 'boss_cast_interrupted') {
                        ctx.hud.rpgSfx.playCue('boss_break');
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
                        ctx.hud.appendLog('以【' + ev.skillName + '】成功打斷 ' + ev.mobName + ' 的 ' + ev.skn + '（暈眩 ' + ev.stunSec + 's）！' + (ev.staggerSec > 0 ? ' ' + ev.mobName + ' 露出破綻 ' + ev.staggerSec + 's，全隊傷害提高' + stgMultTxt + '！' : ''), '#fde047');
                    } else if (ev.type === 'boss_part_broken') {
                        ctx.hud.rpgSfx.playCue('boss_break');
                        ctx.hud.rpgSfx.playCue('victory_fanfare');
                        var pbPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var pbTitle = ev.actionLabel || ('破壞' + (ev.partName || '弱點部位'));
                        this.spawnFloatingText(pbPos.x, pbPos.y - 104, '✦ 部位破壞！【' + pbTitle + '】', '#fef08a', 20);
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: pbPos.x, y: pbPos.y, radiusPx: 148, color: 0xfacc15, ttl: 0.65, maxTtl: 0.65 });
                            this.activeVfx.push({ kind: 'shock_ring', x: pbPos.x, y: pbPos.y, radiusPx: 92, color: 0xfef08a, ttl: 0.45, maxTtl: 0.45 });
                            this.activeVfx.push({ kind: 'lens_flare', x: pbPos.x, y: pbPos.y - 42, color: 0xfef08a, size: 54, ttl: 0.42, maxTtl: 0.42 });
                            this.spawnPhysicsSparks(pbPos.x, pbPos.y - 34, 0xfde047, 28, { speed: 210, upVel: 165, ttl: 0.62 });
                            this.spawnDynamicLight(pbPos.x, pbPos.y - 18, 0xfacc15, 260, 0.85, { intensity: 0.82 });
                            if (this.cameras && this.cameras.main) {
                                this.cameras.main.shake(180, 0.0052);
                                this.cameras.main.flash(140, 255, 244, 180, false);
                            }
                        }
                        ctx.hud.showToast('✦ 部位破壞！' + pbTitle + '（' + (ev.effectDesc || '') + '）', '#fde047');
                        ctx.hud.appendLog('✦ 部位破壞！【' + pbTitle + '】生效：' + (ev.effectDesc || '') + (ev.bonusSigil > 0 ? '（擊殺時額外獲得討伐印記 +' + ev.bonusSigil + '）' : ''), '#fef08a');
                    } else if (ev.type === 'player_status_applied') {
                        var stAppPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                        if (ev.status === 'pot_frost') {
                            this.spawnFloatingText(stAppPos.x, stAppPos.y - 64, '藥水霜化！補血減半', '#7dd3fc', 15);
                            ctx.hud.appendLog('遭到頭目大招侵蝕：【藥水霜化】持續 ' + (ev.durSec || 8) + ' 秒（喝水恢復減半）！', '#7dd3fc');
                        } else if (ev.status === 'silence') {
                            this.spawnFloatingText(stAppPos.x, stAppPos.y - 68, '沉默！無法施法', '#e879f9', 16);
                            ctx.hud.appendLog('遭到【' + (ev.skn || '沙塵暴') + '】侵襲：【沉默】持續 ' + (ev.durSec || 3.5) + ' 秒（暫時無法施放法術）！', '#e879f9');
                        } else if (ev.status === 'burn') {
                            this.spawnFloatingText(stAppPos.x, stAppPos.y - 62, '灼燒！', '#fb923c', 15);
                            ctx.hud.appendLog('遭到【' + (ev.skn || '岩漿流星雨') + '】灼傷：持續灼燒 ' + (ev.durSec || 6) + ' 秒！', '#fb923c');
                        } else if (ev.status === 'poison') {
                            this.spawnFloatingText(stAppPos.x, stAppPos.y - 62, '劇毒！', '#4ade80', 15);
                            ctx.hud.appendLog('遭到【' + (ev.skn || '毒氣風暴') + '】感染：劇毒持續 ' + (ev.durSec || 8) + ' 秒！', '#4ade80');
                        }
                    } else if (ev.type === 'boss_cast_dodged' || ev.type === 'boss_cast_hit') {
                        var isHitEv = ev.type === 'boss_cast_hit';
                        var playerDodgedEv = !isHitEv && (!Array.isArray(ev.dodgedUids) || ev.dodgedUids.indexOf('player') >= 0);
                        if (isHitEv) ctx.hud.rpgSfx.playBossHitByFx(ev.fxKey || (ev.zones && ev.zones[0] && ev.zones[0].fxKey));
                        else if (playerDodgedEv) ctx.hud.rpgSfx.playCue('boss_dodge');
                        var zList = (Array.isArray(ev.zones) && ev.zones.length > 0)
                            ? ev.zones
                            : [{ u: ev.castU, v: ev.castV, fxKey: ev.fxKey }];
                        if (playerDodgedEv) {
                            var bdPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                            this.spawnFloatingText(bdPos.x, bdPos.y - 44, '閃避成功！', '#4ade80', 15);
                        }
                        if (allowVfx) {
                            for (var zfi = 0; zfi < zList.length; zfi++) {
                                var zp = iso.gridToWorld(zList[zfi].u, zList[zfi].v, originX, originY);
                                var fxKeyZ = zList[zfi].fxKey || ev.fxKey || (ev.enraged ? 'fx_quake_burst' : 'fx_earthquake');
                                var fxMeta = fxKeyZ === 'fx_judgment' ? { cnt: 8, scale: 1.25, dur: 0.66 }
                                    : fxKeyZ === 'fx_meteor' ? { cnt: 8, scale: 1.38, dur: 0.68 }
                                    : fxKeyZ === 'fx_poison_storm' ? { cnt: 4, scale: 1.50, dur: 0.58 }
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
                                var zCol = ev.colorKind === 'cancel' ? 0xc026d3
                                    : (ev.colorKind === 'sand' ? 0xf59e0b
                                        : (ev.colorKind === 'poison' ? 0x22c55e
                                            : (ev.colorKind === 'blood_wall' ? 0xe11d48
                                                : (isLightZ ? 0x38bdf8 : (ev.colorKind === 'vamp' ? 0xf43f5e : 0xf97316)))));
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
                            ctx.hud.appendLog('遭到 ' + ev.mobName + ' 的【' + ev.skn + '】重創 -' + ev.dmg + ' HP！', '#f87171');
                        }
                    } else if (ev.type === 'player_heal') {
                        if (ev.source !== '紅色藥水') {
                            ui.playerSkillAnimDur = 0.46;
                            ui.playerSkillAnimTtl = 0.46;
                            ctx.hud.rpgSfx.playSpell('初級治癒術');
                        } else {
                            ctx.hud.rpgSfx.playCue('potion_drink');
                        }
                        var hpPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(hpPos.x, hpPos.y - 52, '+' + ev.amount, '#4ade80', 16);
                        if (allowVfx) {
                            this.spawnSpriteFx('fx_heal', 11, hpPos.x, hpPos.y - 20, { duration: 0.65, fps: 16, scale: 1.15 });
                            this.spawnDynamicLight(hpPos.x, hpPos.y - 12, 0x4ade80, 125, 0.46, { intensity: 0.44 });
                        }
                    } else if (ev.type === 'player_lifesteal') {
                        var lsNow = performance.now();
                        if (!this._lastLifestealFloatAt || lsNow - this._lastLifestealFloatAt >= 260) {
                            this._lastLifestealFloatAt = lsNow;
                            var lsPos = iso.gridToWorld(ev.u != null ? ev.u : engine.player.u, ev.v != null ? ev.v : engine.player.v, originX, originY);
                            this.spawnFloatingText(lsPos.x + 14, lsPos.y - 46, '+' + (ev.amount || 0), '#fb7185', 13);
                        }
                    } else if (ev.type === 'player_recall') {
                        ctx.hud.rpgSfx.playSpell('傳送術');
                        if (allowVfx) {
                            var rcPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            this.spawnSpriteFx('fx_teleport', 7, rcPos.x, rcPos.y - 18, { scale: 1.15, fps: 16 });
                        }
                    } else if (ev.type === 'damage_number') {
                        var dp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        if (!ev.hit) this.spawnFloatingText(dp.x, dp.y - 50, 'MISS', '#94a3b8', 12);
                        else if (ev.target === 'player') {
                            if (ev.dotKind === 'burn' || ev.dotKind === 'poison') {
                                var dotCol = ev.dotKind === 'burn' ? '#fb923c' : '#4ade80';
                                var dotLbl = ev.dotKind === 'burn' ? ('灼燒 -' + ev.dmg) : ('劇毒 -' + ev.dmg);
                                this.spawnFloatingText(dp.x, dp.y - 54, dotLbl, dotCol, 13);
                            } else {
                                ctx.hud.rpgSfx.playPlayerHurt();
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
                            }
                        } else if (ev.target === 'companion') {
                            var compHvis = this.companionVisuals ? this.companionVisuals.get(ev.compUid) : null;
                            if (compHvis) compHvis.hurtAnimTtl = 0.22;
                            if (allowVfx) {
                                this.activeVfx.push({ kind: 'hit_spark', x: dp.x, y: dp.y - 22, color: 0xfb7185, ttl: 0.16, maxTtl: 0.16, seed: i * 1.9 + performance.now() * 0.01 });
                            }
                            this.spawnFloatingText(dp.x, dp.y - 48, '-' + ev.dmg, '#fb7185', 14);
                        } else if (ev.target === 'mob') {
                            ctx.hud.rpgSfx.playMobHurt(findMobName(ev.mobUid));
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
                        ctx.hud.rpgSfx.playCue('teleport');
                        if (allowVfx) {
                            var tpFrom = iso.gridToWorld(ev.fromU, ev.fromV, originX, originY);
                            var tpTo = iso.gridToWorld(ev.toU, ev.toV, originX, originY);
                            this.activeVfx.push({ kind: 'shock_ring', x: tpFrom.x, y: tpFrom.y, radiusPx: 44, color: 0x38bdf8, ttl: 0.28, maxTtl: 0.28 });
                            this.activeVfx.push({ kind: 'shock_ring', x: tpTo.x, y: tpTo.y, radiusPx: 54, color: 0x7dd3fc, ttl: 0.34, maxTtl: 0.34 });
                            this.spawnPhysicsSparks(tpTo.x, tpTo.y - 20, 0xbae6fd, 12, { speed: 120, upVel: 95, ttl: 0.32 });
                        }
                        ctx.hud.appendLog('使用【瞬間移動卷軸】閃離警戒區！', '#7dd3fc');
                    } else if (ev.type === 'player_shield') {
                        var shPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                        if (ev.active) {
                            ctx.hud.rpgSfx.playCue('buff');
                            if (allowVfx) {
                                var shCol = ev.id === 'sk_abs_barrier' ? 0xe0f2fe : (ev.id === 'sk_counter_barrier' ? 0xf97316 : 0xfde047);
                                this.activeVfx.push({ kind: 'shock_ring', x: shPos.x, y: shPos.y, radiusPx: 58, color: shCol, ttl: 0.42, maxTtl: 0.42 });
                            }
                            this.spawnFloatingText(shPos.x, shPos.y - 68, '✦ ' + (ev.name || '護盾') + '！', '#fef08a', 15);
                            ctx.hud.appendLog('施放【' + (ev.name || '護盾') + '】持續 ' + (ev.durationSec || 6) + ' 秒！', '#fde047');
                        } else {
                            ctx.hud.appendLog('【' + (ev.name || '護盾') + '】效果結束。', '#94a3b8');
                        }
                    } else if (ev.type === 'player_shield_absorb') {
                        var abPos = iso.gridToWorld(ev.u != null ? ev.u : engine.player.u, ev.v != null ? ev.v : engine.player.v, originX, originY);
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: abPos.x, y: abPos.y, radiusPx: 64, color: 0xe0f2fe, ttl: 0.36, maxTtl: 0.36 });
                        }
                        this.spawnFloatingText(abPos.x, abPos.y - 66, (ev.name || '絕對屏障') + ' 免疫！', '#bae6fd', 15);
                        ctx.hud.appendLog('【' + (ev.name || '絕對屏障') + '】完全隔絕了 ' + (ev.mobName || '首領') + ' 的【' + (ev.skn || '大招') + '】！', '#bae6fd');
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
                        ctx.hud.appendLog('你全身上下感到涼意。（' + (ev.mobName || '首領') + '施放【集體相消術】' + (ev.dispelled && ev.dispelled.length ? ('，解除：' + ev.dispelled.join('、')) : '') + '）', '#d8b4fe');
                        ctx.hud.showToast('增益已被集體相消，請伺機重補！', '#d8b4fe');
                    } else if (ev.type === 'squad_scatter') {
                        var scPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                        this.spawnFloatingText(scPos.x, scPos.y - 68, ev.active ? '全隊散開躲圈！' : '全隊歸位圍攻！', '#7dd3fc', 14);
                        ctx.hud.showToast(ev.active ? '已下令全隊散開躲避紅圈！' : '隊伍已歸位繼續作戰', '#7dd3fc');
                    } else if (ev.type === 'mob_killed') {
                        ctx.hud.rpgSfx.playMobKill(ev.mobName);
                        ctx.lastFormalCommitOk = true;
                        var isBossHallMap = !!(ctx.mapData && ctx.mapData.isBossHall);
                        var activeRushNow = ctx.hallState && ctx.hallState.activeRush;
                        var formalAllowedNow = !isBossHallMap
                            || (activeRushNow ? !!activeRushNow.formalMode : !!(ctx.hallState && ctx.hallState.formalEntry));
                        if (!ev.noLoot && formalAllowedNow && saveBridge && saveBridge.getStats().liveSyncEnabled) {
                            // P0-1 雙向原子保護：正式連戰首次領獎時先鎖帳本冷卻；帳本寫入失敗就拒絕發獎，存檔寫入失敗就還原冷卻！
                            var claimRes = null;
                            var needRushClaim = !!(activeRushNow && activeRushNow.formalMode && !activeRushNow.cooldownStarted
                                && bossHallLedger && typeof bossHallLedger.recordRushStageClaim === 'function');
                            if (needRushClaim) {
                                claimRes = bossHallLedger.recordRushStageClaim(activeRushNow.rushId, Date.now());
                                if (!claimRes || !claimRes.ok) {
                                    ctx.lastFormalCommitOk = false;
                                    activeRushNow.hadCommitFailure = true;
                                    activeRushNow.hadLedgerFailure = true;
                                    ctx.hud.appendLog('警告：連戰冷卻帳本寫入失敗，已阻擋本關正式領獎以防資格異常。', '#f87171');
                                }
                            }
                            if (ctx.lastFormalCommitOk) {
                                var commitRes = saveBridge.commitKillEvent(Object.assign({}, ev, {
                                    mapId: ctx.mapData ? ctx.mapData.mapId : 'rpg',
                                    mapName: ctx.mapData ? (ctx.mapData.shortTitle || ctx.mapData.title) : '2D RPG'
                                }));
                                if (!commitRes || !commitRes.ok) {
                                    ctx.lastFormalCommitOk = false;
                                    if (needRushClaim && claimRes && claimRes.ok && bossHallLedger && typeof bossHallLedger.restoreRushStageClaim === 'function') {
                                        bossHallLedger.restoreRushStageClaim(activeRushNow.rushId, claimRes.prevLastFormalClearAt);
                                    }
                                    if (activeRushNow && activeRushNow.formalMode) activeRushNow.hadCommitFailure = true;
                                    ctx.hud.appendLog('警告：寫入正式存檔未成功（' + ctx.hud.translateSyncError(commitRes && commitRes.reason) + '），不記入冷卻與保底。', '#f87171');
                                } else {
                                    if (needRushClaim && claimRes && claimRes.ok) {
                                        activeRushNow.cooldownStarted = true;
                                    }
                                    if (commitRes.sigilsGranted > 0) {
                                        var sgPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                                        this.spawnFloatingText(sgPos.x, sgPos.y - 102, '✦ 討伐印記 +' + commitRes.sigilsGranted, '#fde047', 16);
                                        ctx.hud.appendLog('獲得【' + ev.mobName + '】討伐印記 +' + commitRes.sigilsGranted + ' 枚（現有 ' + (commitRes.sigilTotal || commitRes.sigilsGranted) + ' 枚）', '#fde047');
                                    }
                                }
                            }
                        } else if (!ev.noLoot && isBossHallMap && !formalAllowedNow) {
                            ctx.lastFormalCommitOk = false;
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
                                var sDefKill = MOB_SINGLE_DIR_DEFS[ev.mobName];
                                var dCntS = (sDefKill && sDefKill.death) || 4;
                                var dScale = (sDefKill && sDefKill.giantBoss) ? (ui.quality === 'hd2d' ? (sDefKill.scaleHd || 0.62) : (sDefKill.scaleClassic || 0.54)) : 1.08;
                                var dOx = (sDefKill && sDefKill.anchorOx != null) ? sDefKill.anchorOx : 0.5;
                                var dOy = (sDefKill && sDefKill.anchorOy != null) ? sDefKill.anchorOy : 0.84;
                                this.spawnSpriteFx('mob_' + ev.mobName + '_death', dCntS, kp.x, kp.y, { ox: dOx, oy: dOy, scale: dScale, fps: 8, duration: dCntS / 8, addBlend: false, depth: iso.depthKey(kp.y, 2, 50) });
                            }
                        }
                        if (ev.noLoot) {
                            ctx.hud.appendLog('擊退護衛 ' + ev.mobName, '#94a3b8');
                        } else {
                            var dropStr = ev.drops.map(function (d) { return (d.blessed ? '祝福的 ' : '') + d.name; }).join('、');
                            var hasMajorLoot = !!ev.hasMajorLoot || ev.drops.some(function (d) {
                                return d && (d.rarity === 'legendary' || d.rarity === 'epic' || d.blessed || d.isPity || d.isPanacea);
                            });
                            ctx.hud.appendLog('擊敗 ' + ev.mobName + '（+' + ev.exp + ' EXP, +' + ev.gold + ' 金幣' + (dropStr ? '｜掉落：' + dropStr : '') + '）', hasMajorLoot ? '#f5d0fe' : (dropStr ? '#fde047' : '#cbd5e1'));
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
                        ctx.hud.rpgSfx.playCue('victory_fanfare');
                        ctx.hud.rpgSfx.playLevelUp();
                        if (allowVfx) {
                            var pWClear = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                            this.activeVfx.push({ kind: 'pillar', x: pWClear.x, y: pWClear.y, color: 0xfde047, ttl: 2.0, maxTtl: 2.0 });
                        }
                        ctx.hud.appendLog('討伐成功！【' + ev.report.bossName + '】耗時 ' + ev.report.elapsedSec.toFixed(1) + 's｜MVP：' + (ev.report.mvp ? ev.report.mvp.name : '主角'), '#fde047');
                        ctx.hallTacticState = null;
                        engine.dispatchCommand({ type: 'clear_manual_tactic' });
                        if (typeof ctx.hud.handleBossHallCleared === 'function') {
                            ctx.hud.handleBossHallCleared(ev.report);
                        } else {
                            var canRecordFormal = !ev.report.formalMode || ctx.lastFormalCommitOk;
                            var recRes = (bossHallLedger && canRecordFormal) ? bossHallLedger.recordVictory(ev.report.bossId, ev.report.difficulty, ev.report, Date.now(), ev.report.formalMode) : null;
                            if (ev.report.formalMode && !canRecordFormal) ev.report.writeSkipped = true;
                            try { if (root.MOD_SQUAD_CMD) root.MOD_SQUAD_CMD.recordBattleReport(ev.report); } catch (e) {}
                            ctx.hud.showBattleReportModal(ev.report, recRes);
                        }
                    } else if (ev.type === 'boss_hall_failed') {
                        ctx.hud.rpgSfx.playCue('defeat_toll');
                        ctx.hud.appendLog('討伐敗退：全隊已撤離戰線，請檢視戰報調整配裝或戰術', '#f87171');
                        try { if (root.MOD_SQUAD_CMD) root.MOD_SQUAD_CMD.recordBattleReport(ev.report); } catch (e) {}
                        ctx.hallTacticState = null;
                        engine.dispatchCommand({ type: 'clear_manual_tactic' });
                        if (typeof ctx.hud.handleBossHallFailed === 'function') {
                            ctx.hud.handleBossHallFailed(ev.report);
                        } else {
                            ctx.hud.showBattleReportModal(ev.report, null);
                        }
                    } else if (ev.type === 'level_up') {
                        ctx.hud.rpgSfx.playLevelUp();
                        var lp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        if (allowVfx) this.activeVfx.push({ kind: 'pillar', x: lp.x, y: lp.y, color: 0xfde047, ttl: 1.8, maxTtl: 1.8 });
                        this.spawnFloatingText(lp.x, lp.y - 78, 'LEVEL UP! Lv.' + ev.lv, '#fde047', 18);
                        ctx.hud.appendLog('升級！目前等級 Lv.' + ev.lv + '（HP/MP 全滿）', '#fde047');
                    } else if (ev.type === 'player_death') {
                        ctx.hud.deathMsgEl.textContent = '被 ' + (ev.killer || '怪物') + ' 擊敗，已停止所有戰鬥動作。';
                        ctx.hud.appendLog('角色陣亡（被 ' + (ev.killer || '怪物') + ' 擊敗）', '#f87171');
                    }
                }
                ctx.hud.syncHud();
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
                        var isGiantAu = !!(MOB_SINGLE_DIR_DEFS[m.name] && MOB_SINGLE_DIR_DEFS[m.name].giantBoss);
                        vis.auraRing.setPosition(pos.x, pos.y + 2)
                            .setDepth(depth - 0.55)
                            .setScale((isGiantAu ? 2.15 : 0.92) + auWave * 0.06, (isGiantAu ? 1.65 : 0.92) + auWave * 0.06)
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
                                ? (ui.quality === 'hd2d' ? (sDef.scaleHd || 0.62) : (sDef.scaleClassic || 0.54))
                                : (ui.quality === 'hd2d' ? (m.role === 'elite' ? 1.12 : 1.02) : (m.role === 'elite' ? 0.94 : 0.84));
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
                        vis.hpBg.setStrokeStyle(isLocked ? 1.5 : 1, isLocked ? 0xf87171 : 0x334155, isLocked ? 1 : 0.9);
                    }
                    vis.hpBg.setVisible(!hideWorldBossPlate).setPosition(pos.x, pos.y - headOffset).setDepth(uiDepth);
                    vis.hpFill.setVisible(!hideWorldBossPlate).setPosition(pos.x - (m.role === 'boss' ? 27 : 20), pos.y - headOffset).setScale(ratio, 1).setDepth(uiDepth + 0.05);
                    vis.label.setVisible(!hideWorldBossPlate).setPosition(pos.x, pos.y - headOffset - 6).setDepth(uiDepth + 0.1);
                    if (isLocked) {
                        lockedPos = pos;
                        lockedHeadOff = hideWorldBossPlate ? Math.max(84, headOffset - 46) : headOffset;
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

                if (!ui.rushModalOpen) {
                    engine.advance(realDtMs);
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

                var interpAlpha = engine.getInterpAlpha ? engine.getInterpAlpha() : 1;
                this.syncPlayerVisual(dtSec, interpAlpha);
                if (this.syncCompanionVisuals) this.syncCompanionVisuals(time, dtSec, interpAlpha);
                this.syncMobVisuals(time, dtSec, interpAlpha);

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
                        var isHarmlessChannel = !!(cs.harmless || zd.harmless || cKind === 'blood_wall');
                        var fillCol = cKind === 'cancel' ? 0xc026d3
                            : (cKind === 'blood_wall' ? 0xbe123c
                                : (cKind === 'sand' ? 0xd97706
                                    : (cKind === 'poison' || cKind === 'earth' ? 0x16a34a
                                        : (cKind === 'water' ? 0x0284c7
                                            : (cKind === 'lightning' ? 0x8b5cf6 : (cKind === 'vamp' ? 0xe11d48 : (cKind === 'shield' ? 0x94a3b8 : (isDkFire ? 0xf97316 : 0xdc2626))))))));
                        var innerStrokeCol = cKind === 'cancel' ? 0xf0abfc
                            : (cKind === 'blood_wall' ? 0xfda4af
                                : (cKind === 'sand' ? 0xfde68a
                                    : (cKind === 'poison' || cKind === 'earth' ? 0x86efac
                                        : (cKind === 'water' ? 0x7dd3fc
                                            : (cKind === 'lightning' ? 0xc4b5fd : (cKind === 'vamp' ? 0xfda4af : (cKind === 'shield' ? 0xf1f5f9 : (isDkFire ? 0xfdba74 : 0xfca5a5))))))));
                        var runeCol = cKind === 'cancel' ? 0xf5d0fe
                            : (cKind === 'blood_wall' ? 0xfda4af
                                : (cKind === 'sand' ? 0xfef08a
                                    : (cKind === 'poison' || cKind === 'earth' ? 0x86efac
                                        : (cKind === 'water' || cKind === 'lightning' ? 0xbae6fd : (isDkFire ? 0xfdba74 : 0xfef08a)))));

                        var isCone = zd.shape === 'cone';
                        var isRing = zd.shape === 'ring';
                        var coneOuterPts = null;
                        if (isRing) {
                            // 甜甜圈外環震地預警（地龍安塔瑞斯）：外環亮紅警戒＋內圈翡翠綠提示「貼身安全」
                            var inR = Math.max(0.5, Number(zd.innerRadius) || 3.0);
                            var outR = Math.max(inR + 1.0, Number(zd.radius) || 8.4);
                            var inRx = inR * (W * 0.5);
                            var inRy = inR * (H * 0.5);
                            var progR = inR + (outR - inR) * cp;
                            var progRx = progR * (W * 0.5);
                            var progRy = progR * (H * 0.5);
                            // 分段四邊形環帶填色，確保內圈完全透明不被紅底蓋住
                            var ringSegs = 28;
                            for (var rsi = 0; rsi < ringSegs; rsi++) {
                                var ra0 = (rsi / ringSegs) * Math.PI * 2;
                                var ra1 = ((rsi + 1) / ringSegs) * Math.PI * 2;
                                var qFull = [
                                    { x: cw.x + Math.cos(ra0) * inRx, y: cw.y + Math.sin(ra0) * inRy },
                                    { x: cw.x + Math.cos(ra0) * rx,   y: cw.y + Math.sin(ra0) * ry },
                                    { x: cw.x + Math.cos(ra1) * rx,   y: cw.y + Math.sin(ra1) * ry },
                                    { x: cw.x + Math.cos(ra1) * inRx, y: cw.y + Math.sin(ra1) * inRy }
                                ];
                                vg.fillStyle(0xef4444, 0.16);
                                vg.fillPoints(qFull, true);
                                var qProg = [
                                    { x: cw.x + Math.cos(ra0) * inRx,   y: cw.y + Math.sin(ra0) * inRy },
                                    { x: cw.x + Math.cos(ra0) * progRx, y: cw.y + Math.sin(ra0) * progRy },
                                    { x: cw.x + Math.cos(ra1) * progRx, y: cw.y + Math.sin(ra1) * progRy },
                                    { x: cw.x + Math.cos(ra1) * inRx,   y: cw.y + Math.sin(ra1) * inRy }
                                ];
                                vg.fillStyle(fillCol, 0.22 + cp * 0.28);
                                vg.fillPoints(qProg, true);
                            }
                            vg.lineStyle(4.8, 0xef4444, 0.34 + 0.18 * pulse);
                            vg.strokeEllipse(cw.x, cw.y, rx * 2, ry * 2);
                            vg.lineStyle(2.8, 0xff2d2d, 0.96);
                            vg.strokeEllipse(cw.x, cw.y, rx * 2, ry * 2);
                            vg.lineStyle(1.8, 0x86efac, 0.90);
                            vg.strokeEllipse(cw.x, cw.y, progRx * 2, progRy * 2);
                            // 內圈安全帶提示（柔綠光環）
                            vg.fillStyle(0x22c55e, 0.10 + 0.04 * pulse);
                            vg.fillEllipse(cw.x, cw.y, inRx * 2, inRy * 2);
                            vg.lineStyle(2.4, 0x4ade80, 0.92);
                            vg.strokeEllipse(cw.x, cw.y, inRx * 2, inRy * 2);
                        } else if (isCone) {
                            // 扇形火焰龍息預警：以真 2:1 斜角頂點多邊形繪製（讓玩家 0.1s 看懂往側面或龍背繞）
                            var cAng = Number(zd.coneAngleRad) || 0;
                            var cHalf = Math.max(0.1, Number(zd.coneHalfAngleRad) || 0.75);
                            var cRad = Math.max(1, Number(zd.radius) || 7.5);
                            var segs = 16;
                            var buildConePts = function (rScale) {
                                var pts = [{ x: cw.x, y: cw.y }];
                                for (var si = 0; si <= segs; si++) {
                                    var a = (cAng - cHalf) + (2 * cHalf) * (si / segs);
                                    var wp = iso.gridToWorld(zd.u + Math.cos(a) * cRad * rScale, zd.v + Math.sin(a) * cRad * rScale, originX, originY);
                                    pts.push({ x: wp.x, y: wp.y });
                                }
                                return pts;
                            };
                            var fullPts = buildConePts(1.0);
                            coneOuterPts = fullPts;
                            var progPts = buildConePts(cp);
                            vg.fillStyle(0xef4444, 0.16);
                            vg.fillPoints(fullPts, true);
                            vg.fillStyle(0xf97316, 0.24 + cp * 0.30);
                            vg.fillPoints(progPts, true);
                            vg.lineStyle(5.2, 0xef4444, 0.36 + 0.20 * pulse);
                            vg.strokePoints(fullPts, true);
                            vg.lineStyle(2.8, 0xff2d2d, 0.96);
                            vg.strokePoints(fullPts, true);
                            vg.lineStyle(1.6, 0xfef08a, 0.84 * pulse);
                            vg.strokePoints(progPts, true);
                            var midTip = iso.gridToWorld(zd.u + Math.cos(cAng) * cRad * 0.94, zd.v + Math.sin(cAng) * cRad * 0.94, originX, originY);
                            vg.lineStyle(1.5, 0xfde047, 0.60);
                            vg.lineBetween(cw.x, cw.y, midTip.x, midTip.y);
                        } else if (isHarmlessChannel) {
                            // 血壁空間蓄力：圈內不扣血，改畫紫紅旋轉魔陣環提示「快斷招阻止反傷」而非紅圈閃避
                            vg.fillStyle(fillCol, 0.10 + cp * 0.14);
                            vg.fillEllipse(cw.x, cw.y, rx * 2 * cp, ry * 2 * cp);
                            vg.lineStyle(3.0, 0xf43f5e, 0.55 + 0.35 * pulse);
                            vg.strokeEllipse(cw.x, cw.y, rx * 2, ry * 2);
                            vg.lineStyle(1.8, 0xfda4af, 0.85);
                            vg.strokeEllipse(cw.x, cw.y, rx * 2 * cp, ry * 2 * cp);
                        } else {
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
                        }

                        if (ui.quality !== 'powersave') {
                            var spin = nowMs * 0.004 + zdi;
                            if (!isCone && !isRing) {
                                vg.lineStyle(1.5, runeCol, 0.65);
                                for (var rk = 0; rk < 6; rk++) {
                                    var ra = spin + rk * (Math.PI / 3);
                                    var r1x = cw.x + Math.cos(ra) * rx * 0.60;
                                    var r1y = cw.y + Math.sin(ra) * ry * 0.60;
                                    var r2x = cw.x + Math.cos(ra) * rx * 0.94;
                                    var r2y = cw.y + Math.sin(ra) * ry * 0.94;
                                    vg.lineBetween(r1x, r1y, r2x, r2y);
                                }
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
                            if (isCone && coneOuterPts) {
                                // 扇形狂暴僅勾勒扇形金焰外緣，絕不疊畫圓形橢圓干擾龍背安全角辨識
                                vg.lineStyle(2.0, 0xfef08a, 0.85);
                                vg.strokePoints(coneOuterPts, true);
                            } else {
                                vg.lineStyle(1.8, cKind === 'lightning' ? 0xc084fc : 0xfef08a, 0.80);
                                vg.strokeEllipse(cw.x, cw.y, rx * 2.12, ry * 2.12);
                            }
                        }
                    }
                }

                if (ui.hoverTile && !ui.hoverMobUid) {
                    var hc = iso.gridToWorld(ui.hoverTile.u + 0.5, ui.hoverTile.v + 0.5, originX, originY);
                    var ok = ctx.mapData.isWalkable(ui.hoverTile.u, ui.hoverTile.v);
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
                    for (var u = 0; u < ctx.mapData.width; u++) {
                        for (var v = 0; v < ctx.mapData.height; v++) {
                            var blocked = !ctx.mapData.isWalkable(u, v);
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
        };
    }

    var exported = { createMethods: createMethods };
    root.MOD_RPG_SCENE_ENTITIES = exported;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
