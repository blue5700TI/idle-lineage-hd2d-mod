/**
 * rpg/rpg-scene-vfx.js — v5.2.0 2D 斜角 RPG 戰鬥事件消費、浮字與疊層 VFX 渲染混入
 *
 * 由 rpg/rpg-scene-entities.js 抽離，透過 createMethods(ctx) 掛載至 IsoCombatScene。
 * v5.2.0：法系普攻／高階強化屬性斬擊分流、八職 [R] 終極奧義差異化演出、
 *         傷害浮字層次彈跳重做、首領半血狂暴地面威壓脈衝。
 */
(function (root) {
    'use strict';

    function createMethods(ctx) {
        var D = ctx.D;
        var drawDiamond = D.drawDiamond;
        var L1_PIXEL_FONT_STACK = D.L1_PIXEL_FONT_STACK;
        var AUTHENTIC_SPR_8DIR_DEFS = D.AUTHENTIC_SPR_8DIR_DEFS;
        var ANIM_8DIR_DEFS = D.ANIM_8DIR_DEFS;
        var MOB_SINGLE_DIR_DEFS = D.MOB_SINGLE_DIR_DEFS;
        var iso = ctx.iso;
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
            spawnFloatingText: function (wx, wy, text, color, fontSize, opts) {
                if (!this.activeFloatingTexts) this.activeFloatingTexts = [];
                var MAX_FLOAT_TEXTS = 28;
                while (this.activeFloatingTexts.length >= MAX_FLOAT_TEXTS) {
                    var oldest = this.activeFloatingTexts.shift();
                    if (oldest) {
                        try { if (this.tweens) this.tweens.killTweensOf(oldest); oldest.destroy(); } catch (eOld) {}
                    }
                }
                var selfScene = this;
                var o = opts || {};
                var styleKind = o.style ? String(o.style) : 'normal';
                var isPopStyle = (styleKind === 'crit' || styleKind === 'ult');
                var isSkillStyle = (styleKind === 'skill');
                var isHealStyle = (styleKind === 'heal');
                var fontStack = L1_PIXEL_FONT_STACK || '"L1Pixel", "Microsoft JhengHei", serif';
                var baseSize = fontSize || (styleKind === 'ult' ? 20 : (styleKind === 'crit' ? 18 : (isSkillStyle ? 16 : 14)));
                var jitterX = isHealStyle ? (Math.random() * 8 - 4) : (isPopStyle ? (Math.random() * 12 - 6) : (Math.random() * 18 - 9));
                var strokeW = isPopStyle ? 5 : 4;
                var txt = this.add.text(wx + jitterX, wy, text, {
                    font: 'bold ' + baseSize + 'px ' + fontStack,
                    color: color || '#f8f4e8',
                    stroke: '#040507',
                    strokeThickness: strokeW,
                    shadow: { offsetX: 1, offsetY: 2, color: '#000000', blur: 3, stroke: true, fill: true }
                }).setOrigin(0.5, 1).setDepth(isPopStyle ? 520200 : 520000);
                this.activeFloatingTexts.push(txt);

                var riseDist = styleKind === 'ult' ? 62 : (styleKind === 'crit' ? 52 : (isSkillStyle ? 44 : (isHealStyle ? 38 : 34)));
                var durationMs = styleKind === 'ult' ? 1120 : (styleKind === 'crit' ? 980 : (isSkillStyle ? 900 : (isHealStyle ? 1020 : 840)));
                var easeName = isHealStyle ? 'Sine.easeOut' : 'Cubic.easeOut';

                if (isPopStyle) {
                    if (typeof txt.setScale === 'function') txt.setScale(0.62);
                    this.tweens.add({
                        targets: txt, scaleX: 1.28, scaleY: 1.28, duration: 110, ease: 'Back.easeOut',
                        onComplete: function () {
                            if (!selfScene.tweens || !txt || txt.active === false) return;
                            selfScene.tweens.add({
                                targets: txt, scaleX: 1.0, scaleY: 1.0, duration: 140, ease: 'Quad.easeOut'
                            });
                        }
                    });
                } else if (isSkillStyle) {
                    if (typeof txt.setScale === 'function') txt.setScale(0.84);
                    this.tweens.add({
                        targets: txt, scaleX: 1.12, scaleY: 1.12, duration: 95, ease: 'Back.easeOut',
                        onComplete: function () {
                            if (!selfScene.tweens || !txt || txt.active === false) return;
                            selfScene.tweens.add({
                                targets: txt, scaleX: 1.0, scaleY: 1.0, duration: 120, ease: 'Quad.easeOut'
                            });
                        }
                    });
                }

                this.tweens.add({
                    targets: txt, y: wy - riseDist, alpha: 0, duration: durationMs, ease: easeName,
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
                    if (ctx.dpsCtrl) ctx.dpsCtrl.ingestEvent(ev);
                    if (ev.type === 'player_attack') {
                        ui.playerAttackAnimTtl = 0.26;
                        ctx.hud.rpgSfx.playAttack(!!ev.crit);
                        if (allowVfx) {
                            var sp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            var tp = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                            var atkAng = Math.atan2(tp.y - sp.y, tp.x - sp.x);
                            if (ev.magic && ev.ranged) {
                                // 法師 4.8 格遠程魔杖魔力彈：優先複用 fx_lightarrow 並輔以青金拖尾／核心奧術光彈
                                var mbSx = sp.x, mbSy = sp.y - 24;
                                var mbTx = tp.x, mbTy = tp.y - 22;
                                var hasLightArrowTex = (typeof this.hasTex === 'function') && this.hasTex('fx_lightarrow_0');
                                if (hasLightArrowTex && typeof this.spawnSpriteFx === 'function') {
                                    this.spawnSpriteFx('fx_lightarrow', 4, mbSx, mbSy, {
                                        sx: mbSx, sy: mbSy, tx: mbTx, ty: mbTy,
                                        duration: 0.24, fps: 16, scale: ev.crit ? 1.24 : 1.06
                                    });
                                }
                                this.activeVfx.push({
                                    kind: 'magic_bolt',
                                    sx: mbSx, sy: mbSy, tx: mbTx, ty: mbTy,
                                    color: ev.crit ? 0xfde047 : 0x38bdf8,
                                    outerColor: ev.crit ? 0xf59e0b : 0xfacc15,
                                    withCore: !hasLightArrowTex,
                                    crit: !!ev.crit,
                                    ttl: 0.24, maxTtl: 0.24
                                });
                                if (typeof this.spawnDynamicLight === 'function') {
                                    this.spawnDynamicLight(mbSx, mbSy + 14, ev.crit ? 0xfde047 : 0x38bdf8, 96, 0.26, {
                                        sx: mbSx, sy: mbSy + 14, tx: mbTx, ty: mbTy + 14, intensity: 0.44
                                    });
                                }
                                this.activeVfx.push({
                                    kind: 'hit_spark',
                                    x: mbTx, y: mbTy,
                                    color: ev.crit ? 0xfef08a : 0x7dd3fc,
                                    crit: !!ev.crit,
                                    ttl: 0.18, maxTtl: 0.18,
                                    seed: i * 1.3 + performance.now() * 0.01
                                });
                            } else if (ev.magic && ev.melee) {
                                // 幻術師奇古獸魔攻普攻：紫金靈能震波弧＋紫金點光源＋細碎火星
                                this.activeVfx.push({
                                    kind: 'qigu_wave',
                                    x: tp.x, y: tp.y - 22,
                                    sx: sp.x, sy: sp.y - 20,
                                    ang: atkAng,
                                    color: 0xa855f7,
                                    accentColor: 0xfde047,
                                    crit: !!ev.crit,
                                    ttl: 0.26, maxTtl: 0.26
                                });
                                if (typeof this.spawnDynamicLight === 'function') {
                                    this.spawnDynamicLight(tp.x, tp.y - 12, 0xa855f7, 118, 0.28, { intensity: 0.48 });
                                }
                                if (typeof this.spawnPhysicsSparks === 'function') {
                                    this.spawnPhysicsSparks(tp.x, tp.y - 20, 0xc084fc, 5, {
                                        baseAng: atkAng, speed: 98, upVel: 72, ttl: 0.26
                                    });
                                }
                            } else {
                                // 物理普攻：唯讀武器屬性與強化階，賦予專屬劍氣色、高強化殘光弧與物理火星
                                var plSnap = (engine && engine.player) ? engine.player : null;
                                var wpnEle = (plSnap && plSnap.wpnEle) ? String(plSnap.wpnEle).toLowerCase() : '';
                                var wpnEnVal = 0;
                                if (plSnap && plSnap.wpnEn != null && isFinite(Number(plSnap.wpnEn))) {
                                    wpnEnVal = Number(plSnap.wpnEn);
                                } else if (root && root.player && root.player.eq && root.player.eq.wpn && root.player.eq.wpn.en != null) {
                                    wpnEnVal = Number(root.player.eq.wpn.en) || 0;
                                }
                                var wpnEnMultVal = (plSnap && plSnap.wpnEnMult != null) ? Number(plSnap.wpnEnMult) : 1;
                                var isHighEnchant = (wpnEnVal >= 7) || (wpnEnMultVal >= 1.19);
                                var eleColorMap = {
                                    fire: 0xf97316,
                                    water: 0x38bdf8,
                                    wind: 0x34d399,
                                    earth: 0xd97706
                                };
                                var eleHex = eleColorMap[wpnEle] || 0;
                                var slashCol = ev.crit ? 0xf59e0b : (eleHex || (ev.heavy ? 0xfacc15 : 0x7dd3fc));
                                var outerSlashCol = eleHex || (ev.crit ? 0xfde047 : 0xbae6fd);
                                this.activeVfx.push({
                                    kind: 'slash',
                                    x: tp.x, y: tp.y - 22,
                                    sx: sp.x, sy: sp.y - 20,
                                    ang: atkAng,
                                    crit: !!ev.crit,
                                    heavy: !!ev.heavy,
                                    highEnchant: isHighEnchant,
                                    ele: wpnEle,
                                    color: slashCol,
                                    outerColor: outerSlashCol,
                                    ttl: 0.22, maxTtl: 0.22
                                });
                                if (isHighEnchant && typeof this.spawnPhysicsSparks === 'function') {
                                    this.spawnPhysicsSparks(tp.x, tp.y - 22, slashCol, ev.crit ? 6 : 4, {
                                        baseAng: atkAng, speed: 118, upVel: 82, ttl: 0.28
                                    });
                                }
                            }
                            if (ev.crit && ui.quality === 'hd2d' && this.cameras && this.cameras.main) {
                                this.cameras.main.shake(45, 0.0014);
                            }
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
                        if (allowVfx && !ev.classSkill) {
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
                    } else if (ev.type === 'synergy_ready') {
                        ctx.hud.rpgSfx.playCue('victory_fanfare');
                        var srPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(srPos.x, srPos.y - 78, '[R] ' + (ev.shortLabel || '終極奧義') + ' 就緒！', ev.color || '#fde047', 16);
                        ctx.hud.appendLog('血盟連攜能量蓄滿！按下 [R] 釋放【' + (ev.ultName || '終極奧義') + '】並發動全隊合擊！', ev.color || '#fde047');
                    } else if (ev.type === 'synergy_ultimate_cast') {
                        ctx.hud.rpgSfx.playCue('boss_break');
                        ctx.hud.rpgSfx.playCue('victory_fanfare');
                        var uSrc = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var uDst = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                        var uHex = ev.hex || 0xfde047;
                        var uCol = ev.color || '#fde047';
                        if (this.cameras && this.cameras.main && ui.quality !== 'powersave') {
                            this.cameras.main.shake(220, 0.0075);
                        }
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'synergy_ring', x: uSrc.x, y: uSrc.y - 10, radiusPx: 120, color: uHex, ttl: 0.62, maxTtl: 0.62 });
                            this.activeVfx.push({ kind: 'synergy_ring', x: uDst.x, y: uDst.y - 14, radiusPx: 145, color: uHex, ttl: 0.72, maxTtl: 0.72 });
                            this.activeVfx.push({ kind: 'synergy_beam', sx: uSrc.x, sy: uSrc.y - 26, tx: uDst.x, ty: uDst.y - 24, color: uHex, width: 5.0, ttl: 0.45, maxTtl: 0.45 });
                            this.activeVfx.push({ kind: 'pillar', x: uDst.x, y: uDst.y, color: uHex, ttl: 0.56, maxTtl: 0.56 });
                            var origins = Array.isArray(ev.allyOrigins) ? ev.allyOrigins : [];
                            for (var uoi = 0; uoi < origins.length; uoi++) {
                                var ao = iso.gridToWorld(origins[uoi].u, origins[uoi].v, originX, originY);
                                this.activeVfx.push({ kind: 'synergy_beam', sx: ao.x, sy: ao.y - 22, tx: uDst.x, ty: uDst.y - 22, color: 0xfef08a, width: 3.0, ttl: 0.40, maxTtl: 0.40 });
                            }
                            // v5.2.0 八職專屬 [R] 終極奧義差異化演出（全原生 Phaser Graphics，零額外外部素材）
                            var ultCls = ev.cls || (engine && engine.player ? engine.player.cls : 'royal');
                            if (ultCls === 'royal') {
                                this.activeVfx.push({ kind: 'synergy_ring', x: uSrc.x, y: uSrc.y - 10, radiusPx: 158, color: 0xfacc15, ttl: 0.78, maxTtl: 0.78 });
                                this.activeVfx.push({ kind: 'synergy_ring', x: uDst.x, y: uDst.y - 14, radiusPx: 186, color: 0xfef08a, ttl: 0.84, maxTtl: 0.84 });
                                this.activeVfx.push({ kind: 'shock_ring', x: uDst.x, y: uDst.y, radiusPx: 112, color: 0xfde047, ttl: 0.54, maxTtl: 0.54 });
                                if (typeof this.spawnPhysicsSparks === 'function') {
                                    this.spawnPhysicsSparks(uDst.x, uDst.y - 24, 0xfde047, 16, { speed: 165, upVel: 135, ttl: 0.54 });
                                }
                                if (typeof this.spawnDynamicLight === 'function') {
                                    this.spawnDynamicLight(uDst.x, uDst.y - 16, 0xfde047, 215, 0.68, { intensity: 0.66 });
                                }
                            } else if (ultCls === 'knight') {
                                this.activeVfx.push({
                                    kind: 'cross_slash',
                                    x: uDst.x, y: uDst.y - 26,
                                    size: 78, angle: 0.785, dual: true,
                                    color: 0x93c5fd, coreColor: 0xffffff, width: 6.5,
                                    ttl: 0.46, maxTtl: 0.46
                                });
                                this.activeVfx.push({ kind: 'shock_ring', x: uDst.x, y: uDst.y, radiusPx: 132, color: 0x60a5fa, ttl: 0.52, maxTtl: 0.52 });
                                if (typeof this.spawnDynamicLight === 'function') {
                                    this.spawnDynamicLight(uDst.x, uDst.y - 16, 0x60a5fa, 200, 0.56, { intensity: 0.62 });
                                }
                            } else if (ultCls === 'elf') {
                                var elfDir = iso.screenVecToDir8(uDst.x - uSrc.x, uDst.y - uSrc.y);
                                var elfArrowKey = 'fx_arrow_' + elfDir;
                                var hasElfArrow = (typeof this.hasTex === 'function') && this.hasTex(elfArrowKey);
                                for (var eai = 0; eai < 5; eai++) {
                                    var eOffX = (eai - 2) * 11;
                                    var eOffY = (eai % 2 === 0 ? -5 : 5);
                                    var eDur = 0.22 + eai * 0.04;
                                    if (hasElfArrow && typeof this.spawnSpriteFx === 'function') {
                                        this.spawnSpriteFx('', 1, uSrc.x + eOffX, uSrc.y - 26 + eOffY, {
                                            fixedKey: elfArrowKey,
                                            sx: uSrc.x + eOffX, sy: uSrc.y - 26 + eOffY,
                                            tx: uDst.x + eOffX * 0.25, ty: uDst.y - 22 + eOffY * 0.3,
                                            ox: 0.5, oy: 0.5, scale: 1.24, duration: eDur, addBlend: false
                                        });
                                    }
                                    this.activeVfx.push({
                                        kind: 'arrow_trail',
                                        sx: uSrc.x + eOffX, sy: uSrc.y - 26 + eOffY,
                                        tx: uDst.x + eOffX * 0.25, ty: uDst.y - 22 + eOffY * 0.3,
                                        color: 0x34d399, width: 2.6,
                                        ttl: eDur + 0.04, maxTtl: eDur + 0.04
                                    });
                                }
                                this.activeVfx.push({ kind: 'hit_spark', x: uDst.x, y: uDst.y - 22, color: 0x34d399, crit: true, ttl: 0.28, maxTtl: 0.28, seed: 1.4 });
                                if (typeof this.spawnDynamicLight === 'function') {
                                    this.spawnDynamicLight(uDst.x, uDst.y - 16, 0x34d399, 185, 0.50, { intensity: 0.56 });
                                }
                            } else if (ultCls === 'mage') {
                                this.activeVfx.push({ kind: 'pillar', x: uDst.x, y: uDst.y, color: 0xfef08a, widthScale: 1.85, ttl: 0.78, maxTtl: 0.78 });
                                this.activeVfx.push({ kind: 'pillar', x: uDst.x, y: uDst.y, color: 0xf97316, widthScale: 2.45, ttl: 0.66, maxTtl: 0.66 });
                                this.activeVfx.push({ kind: 'shock_ring', x: uDst.x, y: uDst.y, radiusPx: 164, color: 0xf97316, ttl: 0.58, maxTtl: 0.58 });
                                this.activeVfx.push({ kind: 'lens_flare', x: uDst.x, y: uDst.y - 38, color: 0xfef08a, size: 52, ttl: 0.40, maxTtl: 0.40 });
                                if (typeof this.spawnPhysicsSparks === 'function') {
                                    this.spawnPhysicsSparks(uDst.x, uDst.y - 20, 0xfef08a, 22, { speed: 125, upVel: 215, gravity: 180, ttl: 0.64 });
                                }
                                if (typeof this.spawnDynamicLight === 'function') {
                                    this.spawnDynamicLight(uDst.x, uDst.y - 18, 0xfef08a, 240, 0.74, { intensity: 0.74 });
                                }
                            } else if (ultCls === 'dark') {
                                var darkAngles = [-0.55, 0.62, 1.38];
                                var darkCols = [0xa855f7, 0xc084fc, 0xf43f5e];
                                for (var dsi = 0; dsi < darkAngles.length; dsi++) {
                                    var dTtl = 0.30 + dsi * 0.08;
                                    this.activeVfx.push({
                                        kind: 'cross_slash',
                                        x: uDst.x + (dsi - 1) * 10,
                                        y: uDst.y - 26 + (dsi - 1) * 5,
                                        size: 66 + dsi * 6,
                                        angle: darkAngles[dsi],
                                        dual: false,
                                        color: darkCols[dsi],
                                        coreColor: 0xf5d0fe,
                                        width: 5.4,
                                        ttl: dTtl, maxTtl: dTtl
                                    });
                                }
                                if (typeof this.spawnDynamicLight === 'function') {
                                    this.spawnDynamicLight(uDst.x, uDst.y - 14, 0x7e22ce, 198, 0.58, { intensity: 0.64 });
                                }
                            } else if (ultCls === 'dragon') {
                                this.activeVfx.push({ kind: 'pillar', x: uDst.x, y: uDst.y, color: 0xe11d48, widthScale: 1.65, ttl: 0.70, maxTtl: 0.70 });
                                this.activeVfx.push({ kind: 'shock_ring', x: uDst.x, y: uDst.y, radiusPx: 142, color: 0xf43f5e, ttl: 0.54, maxTtl: 0.54 });
                                if (typeof this.spawnPhysicsSparks === 'function') {
                                    this.spawnPhysicsSparks(uDst.x, uDst.y - 24, 0xf43f5e, 18, { speed: 180, upVel: 145, ttl: 0.54 });
                                }
                                if (typeof this.spawnDynamicLight === 'function') {
                                    this.spawnDynamicLight(uDst.x, uDst.y - 16, 0xe11d48, 218, 0.64, { intensity: 0.66 });
                                }
                            } else if (ultCls === 'illusion') {
                                this.activeVfx.push({
                                    kind: 'diamond_pulse',
                                    x: uDst.x, y: uDst.y - 10,
                                    radiusPx: 138, color: 0xa855f7, accentColor: 0xf5d0fe,
                                    ttl: 0.62, maxTtl: 0.62
                                });
                                this.activeVfx.push({
                                    kind: 'diamond_pulse',
                                    x: uDst.x, y: uDst.y - 10,
                                    radiusPx: 88, color: 0xe879f9, accentColor: 0xffffff,
                                    ttl: 0.44, maxTtl: 0.44
                                });
                                this.activeVfx.push({ kind: 'lens_flare', x: uDst.x, y: uDst.y - 28, color: 0xe879f9, size: 46, ttl: 0.36, maxTtl: 0.36 });
                                this.activeVfx.push({ kind: 'hit_spark', x: uDst.x, y: uDst.y - 24, color: 0xf5d0fe, crit: true, ttl: 0.28, maxTtl: 0.28, seed: 2.1 });
                                if (typeof this.spawnDynamicLight === 'function') {
                                    this.spawnDynamicLight(uDst.x, uDst.y - 16, 0xa855f7, 205, 0.60, { intensity: 0.64 });
                                }
                            } else if (ultCls === 'warrior') {
                                this.activeVfx.push({ kind: 'shock_ring', x: uDst.x, y: uDst.y, radiusPx: 92, color: 0xfef08a, ttl: 0.38, maxTtl: 0.38 });
                                this.activeVfx.push({ kind: 'shock_ring', x: uDst.x, y: uDst.y, radiusPx: 136, color: 0xf97316, ttl: 0.52, maxTtl: 0.52 });
                                this.activeVfx.push({ kind: 'shock_ring', x: uDst.x, y: uDst.y, radiusPx: 182, color: 0xef4444, ttl: 0.66, maxTtl: 0.66 });
                                if (typeof this.spawnPhysicsSparks === 'function') {
                                    this.spawnPhysicsSparks(uDst.x, uDst.y - 16, 0xf97316, 24, { speed: 235, upVel: 188, gravity: 380, size: 2.6, ttl: 0.64 });
                                }
                                if (typeof this.spawnDynamicLight === 'function') {
                                    this.spawnDynamicLight(uDst.x, uDst.y - 14, 0xef4444, 228, 0.68, { intensity: 0.68 });
                                }
                            }
                        }
                        this.spawnFloatingText(uDst.x, uDst.y - 86, '【奧義】' + (ev.ultName || '終極奧義'), uCol, 19, { style: 'ult' });
                        if (ev.allyCount > 0) {
                            this.spawnFloatingText(uSrc.x, uSrc.y - 68, '血盟合擊 ×' + ev.allyCount + '（破部位）', '#fef08a', 14);
                        }
                        ctx.hud.appendLog('發動【' + (ev.ultName || '終極奧義') + '】造成 ' + Math.floor(ev.totalPlayerDmg || 0).toLocaleString() + ' 傷害'
                            + (ev.allyCount > 0 ? ('＋' + ev.allyCount + ' 名同伴連攜合擊 ' + Math.floor(ev.totalAllyDmg || 0).toLocaleString()) : '')
                            + (ev.partDmgAdded > 0 ? ('（部位傷害 +' + Math.floor(ev.partDmgAdded).toLocaleString() + '）') : '') + '！', uCol);
                    } else if (ev.type === 'companion_rally') {
                        ctx.hud.rpgSfx.playSpell('勇猛意志');
                        var rpPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(rpPos.x, rpPos.y - 76, '盟友合擊 x' + (ev.count || 1) + '！', '#fde047', 16);
                        ctx.hud.appendLog('發號施令！' + (ev.count || 1) + ' 名同行夥伴對【' + (ev.mobName || '目標') + '】發動協戰合擊！', '#fde047');
                    } else if (ev.type === 'companion_class_skill') {
                        var clsCvis = this.companionVisuals ? this.companionVisuals.get(ev.compUid) : null;
                        if (clsCvis) {
                            clsCvis.skillAnimDur = 0.42;
                            clsCvis.skillAnimTtl = 0.42;
                        }
                        var csPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var ctPos = iso.gridToWorld(ev.tu != null ? ev.tu : ev.u, ev.tv != null ? ev.tv : ev.v, originX, originY);
                        if (allowVfx) {
                            if (ev.fxId === 'fx_arrow') {
                                var arrowDir = iso.screenVecToDir8(ctPos.x - csPos.x, ctPos.y - csPos.y);
                                var arrowKey = 'fx_arrow_' + arrowDir;
                                if (this.hasTex(arrowKey)) {
                                    for (var ea = 0; ea < Math.min(3, ev.hits || 3); ea++) {
                                        var spreadY = (ea - 1) * 7;
                                        this.spawnSpriteFx('', 1, csPos.x, csPos.y - 24 + spreadY, {
                                            fixedKey: arrowKey, sx: csPos.x, sy: csPos.y - 24 + spreadY,
                                            tx: ctPos.x, ty: ctPos.y - 22 + spreadY, ox: 0.5, oy: 0.5, scale: 1.18, duration: 0.19 + ea * 0.05, addBlend: false
                                        });
                                    }
                                }
                            } else {
                                var fxName = ev.fxId || 'fx_shield_buff';
                                var fxFrames = fxName === 'fx_blaze' ? 14 : (fxName === 'fx_earthquake' ? 12 : (fxName === 'fx_flame_quake' ? 12 : (fxName === 'fx_stun' ? 10 : 12)));
                                this.spawnSpriteFx(fxName, fxFrames, ctPos.x, ctPos.y - 18, { duration: 0.56, fps: 18, scale: ev.isSupport ? 1.0 : 1.15 });
                            }
                        }
                        this.spawnFloatingText(csPos.x, csPos.y - 54, ev.skillName || '職業戰技', ev.color || '#fde68a', 12, { style: 'skill' });
                        ctx.hud.appendLog(ev.compName + ' 施展【' + (ev.skillName || '職業戰技') + '】' + (ev.note ? ('（' + ev.note + '）') : ''), ev.color || '#fde68a');
                    } else if (ev.type === 'squad_order_cast') {
                        ctx.hud.rpgSfx.playSpell('勇猛意志');
                        var soPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        if (allowVfx) {
                            this.spawnSpriteFx('fx_shield_buff', 12, soPos.x, soPos.y - 16, { duration: 0.58, fps: 16, scale: 1.2 });
                        }
                        this.spawnFloatingText(soPos.x, soPos.y - 74, '戰術指令：' + (ev.orderName || ev.shortLabel || ''), ev.color || '#fde047', 15, { style: 'ult' });
                        ctx.hud.appendLog('已下達戰術指令【' + (ev.orderName || '') + '】（' + (ev.count || 0) + ' 名同伴響應，持續 ' + (ev.durationSec || 0) + 's）', ev.color || '#fde047');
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
                            this.spawnFloatingText(chPos.x, chPos.y - 50, '+' + ev.amount, '#4ade80', 14, { style: 'heal' });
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
                        }
                        this.triggerKeyHighlight('interrupt', {
                            x: biPos.x, y: biPos.y,
                            sub: ev.staggerSec > 0 ? ('破綻 ' + ev.staggerSec + 's・全隊增傷' + stgMultTxt) : ('成功打斷 ' + (ev.skn || '致命蓄力'))
                        });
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
                        }
                        this.triggerKeyHighlight('part_break', { x: pbPos.x, y: pbPos.y, sub: pbTitle });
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
                        this.spawnFloatingText(hpPos.x, hpPos.y - 52, '+' + ev.amount, '#4ade80', 16, { style: 'heal' });
                        if (allowVfx) {
                            this.spawnSpriteFx('fx_heal', 11, hpPos.x, hpPos.y - 20, { duration: 0.65, fps: 16, scale: 1.15 });
                            this.spawnDynamicLight(hpPos.x, hpPos.y - 12, 0x4ade80, 125, 0.46, { intensity: 0.44 });
                        }
                    } else if (ev.type === 'player_lifesteal') {
                        var lsNow = performance.now();
                        if (!this._lastLifestealFloatAt || lsNow - this._lastLifestealFloatAt >= 260) {
                            this._lastLifestealFloatAt = lsNow;
                            var lsPos = iso.gridToWorld(ev.u != null ? ev.u : engine.player.u, ev.v != null ? ev.v : engine.player.v, originX, originY);
                            this.spawnFloatingText(lsPos.x + 14, lsPos.y - 46, '+' + (ev.amount || 0), '#fb7185', 13, { style: 'heal' });
                        }
                    } else if (ev.type === 'player_recall') {
                        ctx.hud.rpgSfx.playSpell('傳送術');
                        if (allowVfx) {
                            var rcPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            this.spawnSpriteFx('fx_teleport', 7, rcPos.x, rcPos.y - 18, { scale: 1.15, fps: 16 });
                        }
                    } else if (ev.type === 'terrain_cover_block') {
                        var tcbPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        var tcbPil = iso.gridToWorld(ev.pillarU, ev.pillarV, originX, originY);
                        if (ev.targetType === 'player') {
                            this.spawnFloatingText(tcbPos.x, tcbPos.y - 62, '掩體抵擋 -65%', '#6ee7b7', 15, { style: 'skill' });
                            ctx.hud.appendLog('【' + (ev.label || '掩體晶柱') + '】為你擋下【' + (ev.skn || '頭目技能') + '】65% 傷害並免除控制（減傷 ' + (ev.savedDmg || 0) + '）！', '#6ee7b7');
                        } else {
                            this.spawnFloatingText(tcbPos.x, tcbPos.y - 52, '掩體 -65%', '#6ee7b7', 12);
                        }
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: tcbPos.x, y: tcbPos.y, radiusPx: 46, color: 0x34d399, ttl: 0.42, maxTtl: 0.42 });
                            this.activeVfx.push({ kind: 'synergy_beam', sx: tcbPil.x, sy: tcbPil.y - 24, tx: tcbPos.x, ty: tcbPos.y - 20, color: 0x34d399, width: 3, ttl: 0.28, maxTtl: 0.28 });
                            this.spawnDynamicLight(tcbPil.x, tcbPil.y - 16, 0x34d399, 130, 0.45, { intensity: 0.55 });
                        }
                    } else if (ev.type === 'terrain_lava_scorch') {
                        var tlsPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(tlsPos.x, tlsPos.y - 54, '熔岩灼傷 -' + (ev.dmg || 0), '#fb923c', ev.targetType === 'player' ? 14 : 12);
                        if (allowVfx) {
                            this.spawnPhysicsSparks(tlsPos.x, tlsPos.y - 4, 0xf97316, ev.targetType === 'player' ? 10 : 6, { speed: 115, upVel: 95, ttl: 0.36 });
                            this.spawnDynamicLight(tlsPos.x, tlsPos.y - 6, 0xf97316, 95, 0.32, { intensity: 0.45 });
                        }
                    } else if (ev.type === 'terrain_water_resonance') {
                        var twrPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        if (ev.cleansedBurn) {
                            this.spawnFloatingText(twrPos.x, twrPos.y - 60, '靈泉消灼燒！', '#2dd4bf', 14, { style: 'heal' });
                            ctx.hud.appendLog('踏入神殿靈泉浸水池，身上的灼燒狀態已立即撲滅！', '#2dd4bf');
                        } else {
                            this.spawnFloatingText(twrPos.x, twrPos.y - 54, '靈泉 +' + (ev.amount || 4) + ' MP', '#38bdf8', 13, { style: 'heal' });
                        }
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: twrPos.x, y: twrPos.y, radiusPx: 38, color: 0x2dd4bf, ttl: 0.45, maxTtl: 0.45 });
                            this.spawnDynamicLight(twrPos.x, twrPos.y - 8, 0x38bdf8, 105, 0.36, { intensity: 0.38 });
                        }
                    } else if (ev.type === 'terrain_beacon_charge') {
                        var tbcB = iso.gridToWorld(ev.beaconU, ev.beaconV, originX, originY);
                        var tbcS = iso.gridToWorld(ev.srcU, ev.srcV, originX, originY);
                        this.spawnFloatingText(tbcB.x, tbcB.y - 64, '避雷吸雷！奧義 +' + (ev.energy || 12) + '%', '#7dd3fc', 16, { style: 'skill' });
                        ctx.hud.appendLog('【' + (ev.label || '避雷晶碑') + '】吸收落雷能量，全隊 [R] 奧義充能 +' + (ev.energy || 12) + '%！', '#7dd3fc');
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'synergy_beam', sx: tbcS.x, sy: tbcS.y - 18, tx: tbcB.x, ty: tbcB.y - 42, color: 0x38bdf8, width: 4.5, ttl: 0.38, maxTtl: 0.38 });
                            this.activeVfx.push({ kind: 'shock_ring', x: tbcB.x, y: tbcB.y, radiusPx: 86, color: 0x38bdf8, ttl: 0.52, maxTtl: 0.52 });
                            this.activeVfx.push({ kind: 'lens_flare', x: tbcB.x, y: tbcB.y - 40, color: 0xbae6fd, size: 36, ttl: 0.32, maxTtl: 0.32 });
                            this.spawnPhysicsSparks(tbcB.x, tbcB.y - 36, 0x7dd3fc, 16, { speed: 155, upVel: 130, ttl: 0.45 });
                            this.spawnDynamicLight(tbcB.x, tbcB.y - 24, 0x38bdf8, 210, 0.65, { intensity: 0.72 });
                        }
                    } else if (ev.type === 'damage_number') {
                        var dp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        if (!ev.hit) this.spawnFloatingText(dp.x, dp.y - 50, 'MISS', '#94a3b8', 12);
                        else if (ev.target === 'player') {
                            if (ev.dotKind === 'terrain_lava') {
                                // 熔岩裂縫灼傷由 terrain_lava_scorch 專屬呈現，避免重複跳字與誤擊退
                            } else if (ev.dotKind === 'burn' || ev.dotKind === 'poison') {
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
                            var isUltDmg = ev.dmgCat === 'ult';
                            var isSkillDmg = ev.dmgCat === 'skill';
                            var floatStyle = isUltDmg ? 'ult' : (ev.crit ? 'crit' : ((isSkillDmg || ev.heavy) ? 'skill' : 'normal'));
                            var col = isUltDmg ? (ev.crit ? '#ff4d2e' : '#fde047')
                                : (ev.crit ? '#ff453a'
                                    : (ev.heavy ? '#fde047'
                                        : (isSkillDmg ? (ev.ele === 'fire' ? '#fb923c' : (ev.ele === 'magic' ? '#38bdf8' : '#fde68a'))
                                            : (ev.ele === 'fire' ? '#fdba74' : (ev.ele === 'magic' ? '#7dd3fc' : '#f8f4e8')))));
                            var prefix = isUltDmg ? (ev.crit ? '奧義爆擊 ' : '奧義 ') : (ev.crit ? '爆擊 ' : (ev.heavy ? '重擊 ' : ''));
                            var fSize = isUltDmg ? 21 : (ev.crit ? 19 : (ev.heavy ? 17 : (isSkillDmg ? 16 : 14)));
                            this.spawnFloatingText(dp.x, dp.y - 50, prefix + ev.dmg, col, fSize, { style: floatStyle });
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
                        var activeToiNow = ctx.hallState && ctx.hallState.activeToi;
                        var activeRushNow = ctx.hallState && ctx.hallState.activeRush;
                        var formalAllowedNow = !isBossHallMap
                            || (activeRushNow ? !!activeRushNow.formalMode : !!(ctx.hallState && ctx.hallState.formalEntry));
                        if (activeToiNow) {
                            // 傲慢之塔攀塔遠征：每層戰利品一律暫存於遠征戰利品箱，待撤離／100F 制霸／陣亡 50% 保底時由 commitToiPayout 單筆原子結算落盤
                            ctx.hud.appendLog('本層戰利品已封存入傲慢遠征戰利品箱（撤離或制霸時一次結算入袋）。', '#fde68a');
                        } else if (!ev.noLoot && formalAllowedNow && saveBridge && saveBridge.getStats().liveSyncEnabled) {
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
                                var dScale = (sDefKill && sDefKill.giantBoss) ? (ui.quality !== 'classic' ? (sDefKill.scaleHd || 0.62) : (sDefKill.scaleClassic || 0.54)) : 1.08;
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
                        var pWClear = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'pillar', x: pWClear.x, y: pWClear.y, color: 0xfde047, ttl: 2.0, maxTtl: 2.0 });
                        }
                        var killSub = '討伐制霸！';
                        if (ev.report && (ev.report.isSiegeDefense || ev.report.isEndlessSiege)) {
                            killSub = '肯特城防固若金湯！';
                        } else if (ev.report && ev.report.isSiegeAssault) {
                            killSub = '風木守護塔已攻克！';
                        } else if (ev.report && ev.report.bossName) {
                            killSub = '【' + ev.report.bossName + '】擊破！';
                        }
                        this.triggerKeyHighlight('boss_kill', {
                            x: pWClear.x, y: pWClear.y,
                            sub: killSub
                        });
                        var clearLogMsg = (ev.report && ev.report.isEndlessSiege && ev.report.siegeSummary)
                            ? ('無盡守城結算！突破第 ' + ev.report.siegeSummary.wavesCleared + ' 波（耗時 ' + ev.report.elapsedSec.toFixed(1) + 's）')
                            : ('討伐成功！【' + ev.report.bossName + '】耗時 ' + ev.report.elapsedSec.toFixed(1) + 's｜MVP：' + (ev.report.mvp ? ev.report.mvp.name : '主角'));
                        ctx.hud.appendLog(clearLogMsg, '#fde047');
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
                    } else if (ev.type === 'siege_wave_spawned') {
                        // 清理上一波已移除之過期怪物精靈，並確保本波敵軍精靈即時建立
                        if (this.mobVisuals && engine && engine.state && Array.isArray(engine.state.mobs)) {
                            var liveIds = new Set();
                            for (var lmi = 0; lmi < engine.state.mobs.length; lmi++) liveIds.add(engine.state.mobs[lmi].uid);
                            this.mobVisuals.forEach(function (visObj, uidKey) {
                                if (!liveIds.has(uidKey)) {
                                    try { if (visObj.container) visObj.container.destroy(); else if (visObj.sprite) visObj.sprite.destroy(); } catch (eD) {}
                                    this.mobVisuals.delete(uidKey);
                                }
                            }, this);
                            if (typeof this.queueMapMonsters === 'function') {
                                var qAdded = this.queueMapMonsters(ctx.mapData, { criticalOnly: false });
                                if (qAdded > 0 && this._kickLoader) this._kickLoader();
                            }
                            if (typeof this.createMobVisual === 'function') {
                                for (var nmi = 0; nmi < engine.state.mobs.length; nmi++) {
                                    if (!this.mobVisuals.has(engine.state.mobs[nmi].uid)) {
                                        this.createMobVisual(engine.state.mobs[nmi]);
                                    }
                                }
                            }
                        }
                        var swPos = iso.gridToWorld(ev.u || 15, ev.v || 15, originX, originY);
                        this.spawnFloatingText(swPos.x, swPos.y - 115, ev.waveName || ('第 ' + ev.wave + ' 波來襲'), '#fde047', 17, { style: 'ult' });
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: swPos.x, y: swPos.y, radiusPx: 110, color: 0xf59e0b, ttl: 0.55, maxTtl: 0.55 });
                        }
                        ctx.hud.showToast(ev.waveName + '（' + ev.count + ' 敵）', '#fde047');
                        ctx.hud.appendLog(ev.banner || (ev.waveName + ' 來襲！'), '#fde047');
                    } else if (ev.type === 'siege_wave_cleared') {
                        var cwPos = iso.gridToWorld(ev.u || 15, ev.v || 15, originX, originY);
                        this.spawnFloatingText(cwPos.x, cwPos.y - 110, '第 ' + ev.clearedWave + ' 波擊退！準備迎戰第 ' + ev.nextWave + ' 波', '#86efac', 16, { style: 'skill' });
                        ctx.hud.showToast('第 ' + ev.clearedWave + ' 波已擊退！下一波 ' + Number(ev.cooldownSec || 2.5).toFixed(1) + 's 後抵達', '#86efac');
                        ctx.hud.appendLog('第 ' + ev.clearedWave + ' 波敵軍全數擊退，準備迎戰第 ' + ev.nextWave + ' 波！', '#86efac');
                    } else if (ev.type === 'siege_tower_hit') {
                        var thPos = iso.gridToWorld(ev.u || 15, ev.v || 15, originX, originY);
                        this.spawnFloatingText(thPos.x, thPos.y - 98, '-' + Math.floor(ev.dmg || 0), '#fca5a5', 14);
                        if (allowVfx && ui.quality === 'hd2d' && this.cameras && this.cameras.main && ev.dmg >= 35) {
                            this.cameras.main.shake(45, 0.0012);
                        }
                    } else if (ev.type === 'siege_tower_destroyed') {
                        var tdPos = iso.gridToWorld(ev.u || 15, ev.v || 15, originX, originY);
                        this.spawnFloatingText(tdPos.x, tdPos.y - 118, '肯特守護塔已遭摧毀！', '#f87171', 18, { style: 'ult' });
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: tdPos.x, y: tdPos.y, radiusPx: 140, color: 0xef4444, ttl: 0.72, maxTtl: 0.72 });
                        }
                        ctx.hud.appendLog('肯特守護塔遭 ' + (ev.killer || '敵軍') + ' 摧毀！（演練／守城敗退絕不丟城）', '#f87171');
                    } else if (ev.type === 'siege_artillery_charge') {
                        var acPos = iso.gridToWorld(ev.u || 10, ev.v || 10, originX, originY);
                        var gLbl = ev.gate === 'ne' ? '東北門' : '西北門';
                        this.spawnFloatingText(acPos.x, acPos.y - 76, gLbl + '攻城砲蓄力！', '#fb923c', 13, { style: 'skill' });
                    } else if (ev.type === 'siege_artillery_fire') {
                        var afFrom = iso.gridToWorld(ev.u || 10, ev.v || 10, originX, originY);
                        var afTo = iso.gridToWorld(ev.tu || 16.8, ev.tv || 16.8, originX, originY);
                        if (allowVfx) {
                            this.activeVfx.push({
                                kind: 'projectile',
                                x0: afFrom.x, y0: afFrom.y - 26,
                                x1: afTo.x, y1: afTo.y - 48,
                                color: 0xf97316, radius: 7, ttl: 0.34, maxTtl: 0.34
                            });
                            this.activeVfx.push({ kind: 'shock_ring', x: afTo.x, y: afTo.y - 16, radiusPx: 92, color: 0xf97316, ttl: 0.45, maxTtl: 0.45 });
                        }
                        ctx.hud.appendLog((ev.gate === 'ne' ? '東北門' : '西北門') + '遠程攻城手轟擊守護塔（-' + Math.floor(ev.dmg || 0) + '）！', '#fb923c');
                    } else if (ev.type === 'siege_sapper_arm') {
                        var saPos = iso.gridToWorld(ev.u || 16.8, ev.v || 16.8, originX, originY);
                        this.spawnFloatingText(saPos.x, saPos.y - 84, '爆破倒數！急火擊殺！', '#f87171', 15, { style: 'ult' });
                        ctx.hud.appendLog('警報：爆破兵已接近守護塔啟動自爆引信！', '#f87171');
                    } else if (ev.type === 'siege_sapper_explode') {
                        var sePos = iso.gridToWorld(ev.tu || 16.8, ev.tv || 16.8, originX, originY);
                        this.spawnFloatingText(sePos.x, sePos.y - 108, '爆破重創 -' + Math.floor(ev.dmg || 0), '#ef4444', 18, { style: 'ult' });
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: sePos.x, y: sePos.y, radiusPx: 135, color: 0xef4444, ttl: 0.62, maxTtl: 0.62 });
                        }
                        ctx.hud.appendLog('爆破兵於守護塔下引爆（-' + Math.floor(ev.dmg || 0) + '）！', '#ef4444');
                    } else if (ev.type === 'siege_sapper_defused') {
                        var sdPos = iso.gridToWorld(ev.u || 16.8, ev.v || 16.8, originX, originY);
                        this.spawnFloatingText(sdPos.x, sdPos.y - 74, '成功攔截爆破兵！', '#86efac', 13, { style: 'skill' });
                    } else if (ev.type === 'siege_intermission_open') {
                        ctx.hud.appendLog('第 ' + ev.cycleCompleted + ' 輪突破（已通關 ' + ev.wavesCleared + ' 波）！請選擇城防策略。', '#fde047');
                    } else if (ev.type === 'siege_intermission_chosen') {
                        ctx.hud.appendLog(ev.choice === 'escalate'
                            ? ('已迎擊狂潮！下輪敵軍強化，獎勵倍率提升至 ×' + Number(ev.escalateRewardMult || 1).toFixed(2))
                            : ('城防修復完成：守護塔回復 +' + Math.floor(ev.healed || 0) + ' 耐久！'),
                        ev.choice === 'escalate' ? '#fca5a5' : '#86efac');
                    } else if (ev.type === 'siege_assault_phase' || ev.type === 'siege_assault_reinforce' || ev.type === 'siege_archer_down') {
                        if (ev.banner) ctx.hud.appendLog(ev.banner, ev.type === 'siege_archer_down' ? '#86efac' : '#fde047');
                        if (ev.title && ctx.hud.showToast) ctx.hud.showToast(ev.title, '#fde68a');
                    } else if (ev.type === 'siege_gate_breached') {
                        ctx.hud.rpgSfx.playCue('boss_break');
                        var gbPos = iso.gridToWorld(15.6, 14.8, originX, originY);
                        this.spawnFloatingText(gbPos.x, gbPos.y - 96, '風木城門已破！突入內城！', '#fde047', 18, { style: 'ult' });
                        if (allowVfx) {
                            this.activeVfx.push({ kind: 'shock_ring', x: gbPos.x, y: gbPos.y, radiusPx: 145, color: 0xf59e0b, ttl: 0.65, maxTtl: 0.65 });
                            this.spawnPhysicsSparks(gbPos.x, gbPos.y - 28, 0xfb923c, 26, { speed: 195, upVel: 150, ttl: 0.58 });
                        }
                        this.triggerKeyHighlight('gate_breach', { x: gbPos.x, y: gbPos.y });
                        ctx.hud.appendLog(ev.banner || '風木城門已轟然倒塌！', '#fde047');
                    } else if (ev.type === 'siege_arrow_volley_fire') {
                        var vfPos = iso.gridToWorld(ev.u || 17, ev.v || 15, originX, originY);
                        if (allowVfx) this.activeVfx.push({ kind: 'shock_ring', x: vfPos.x, y: vfPos.y, radiusPx: Math.round((ev.radius || 2.4) * 44), color: 0xf97316, ttl: 0.42, maxTtl: 0.42 });
                    }
                }
                ctx.hud.syncHud();
            },

            triggerKeyHighlight: function (kind, opts) {
                var o = opts || {};
                var plan = computeHighlightPlan(kind, ui.quality, o.sub);
                if (!plan.active) return plan;
                // 純渲染層極短頓幀（<= 95ms），絕不影響 engine.advance 固定步長模擬
                ui.renderHitstopMs = Math.min(95, Math.max(ui.renderHitstopMs || 0, plan.hitstopMs));
                if (this.cameras && this.cameras.main) {
                    if (plan.shakeMs > 0) this.cameras.main.shake(plan.shakeMs, plan.shakeIntensity);
                    if (plan.flashMs > 0) this.cameras.main.flash(plan.flashMs, 255, 242, 185, false);
                }
                if (ctx.hud && typeof ctx.hud.showHighlightBanner === 'function') {
                    ctx.hud.showHighlightBanner(plan.title, plan.sub, plan.color);
                }
                return plan;
            },

            // v5.3.3 原廠《天堂》Sprite.pak 法術精靈遮覆式預警（取最飽滿中段影格區間、邊緣連貫清晰、100% 統一 1998 點陣×HD-2D 美術風格）
            resolveTelegraphFxSpec: function (cKind, fxKey, isDkFire) {
                var pickFirst = function (scene, candidates) {
                    for (var i = 0; i < candidates.length; i++) {
                        if (scene.hasTex(candidates[i].prefix + '_0')) return candidates[i];
                    }
                    return { prefix: 'fx_blaze', minF: 1, maxF: 4, scale: 1.05, tint: 0xffffff, yOff: 10 };
                };
                if (cKind === 'water') {
                    return {
                        groundTint: 0x08283e,
                        core: pickFirst(this, [
                            { prefix: 'fx_tornado', minF: 1, maxF: 6, scale: 1.02, tint: 0xbae6fd, yOff: 18 },
                            { prefix: 'fx_shield_buff', minF: 1, maxF: 3, scale: 1.15, tint: 0x7dd3fc, yOff: 8 }
                        ]),
                        rim: pickFirst(this, [
                            { prefix: 'fx_haste', minF: 1, maxF: 4, scale: 1.18, tint: 0x7dd3fc, yOff: 2 },
                            { prefix: 'fx_shield_buff', minF: 1, maxF: 3, scale: 1.05, tint: 0x93c5fd, yOff: 6 }
                        ])
                    };
                }
                if (cKind === 'lightning') {
                    return {
                        groundTint: 0x0c1a36,
                        core: pickFirst(this, [
                            { prefix: 'fx_thunder_storm', minF: 1, maxF: 5, scale: 0.86, tint: 0xe0f2fe, yOff: 22 },
                            { prefix: 'fx_lightning_strike', minF: 1, maxF: 4, scale: 0.82, tint: 0xbae6fd, yOff: 24 },
                            { prefix: 'fx_stun', minF: 0, maxF: 3, scale: 1.12, tint: 0x93c5fd, yOff: 10 }
                        ]),
                        rim: pickFirst(this, [
                            { prefix: 'fx_stun', minF: 0, maxF: 3, scale: 0.96, tint: 0x7dd3fc, yOff: 6 },
                            { prefix: 'fx_haste', minF: 1, maxF: 4, scale: 0.96, tint: 0x7dd3fc, yOff: 2 }
                        ])
                    };
                }
                if (cKind === 'earth' || cKind === 'poison') {
                    var isPois = cKind === 'poison';
                    return {
                        groundTint: isPois ? 0x0d2b18 : 0x2c1208,
                        core: pickFirst(this, [
                            { prefix: 'fx_earthquake', minF: 1, maxF: 4, scale: 1.24, tint: isPois ? 0x4ade80 : 0xffd28c, yOff: 12 },
                            { prefix: 'fx_blaze', minF: 1, maxF: 3, scale: 1.12, tint: isPois ? 0x4ade80 : 0xf59e0b, yOff: 10 }
                        ]),
                        rim: pickFirst(this, [
                            { prefix: 'fx_flame_quake', minF: 1, maxF: 6, scale: 1.18, tint: isPois ? 0x22c55e : 0xf97316, yOff: 8 },
                            { prefix: 'fx_hell_fang', minF: 1, maxF: 4, scale: 1.16, tint: isPois ? 0x4ade80 : 0xd97706, yOff: 4 }
                        ])
                    };
                }
                if (cKind === 'cancel' || cKind === 'blood_wall') {
                    return {
                        groundTint: 0x260936,
                        core: pickFirst(this, [
                            { prefix: 'fx_call_ally', minF: 1, maxF: 5, scale: 0.96, tint: cKind === 'blood_wall' ? 0xfb7185 : 0xd8b4fe, yOff: 18 },
                            { prefix: 'fx_haste', minF: 1, maxF: 4, scale: 1.12, tint: 0xc084fc, yOff: 4 }
                        ]),
                        rim: pickFirst(this, [
                            { prefix: 'fx_haste', minF: 1, maxF: 4, scale: 0.98, tint: cKind === 'blood_wall' ? 0xf43f5e : 0xc084fc, yOff: 2 },
                            { prefix: 'fx_shield_buff', minF: 1, maxF: 3, scale: 0.95, tint: 0xd8b4fe, yOff: 4 }
                        ])
                    };
                }
                return {
                    groundTint: 0x320b08,
                    core: pickFirst(this, [
                        { prefix: 'fx_blaze', minF: 1, maxF: 3, scale: 1.14, tint: isDkFire ? 0xffe49e : 0xffd29d, yOff: 14 },
                        { prefix: 'fx_flame_quake', minF: 1, maxF: 6, scale: 1.22, tint: 0xffd6a5, yOff: 10 }
                    ]),
                    rim: pickFirst(this, [
                        { prefix: 'fx_flame_quake', minF: 1, maxF: 6, scale: 1.06, tint: 0xfb923c, yOff: 8 },
                        { prefix: 'fx_blaze', minF: 1, maxF: 3, scale: 0.98, tint: 0xffb86b, yOff: 10 }
                    ])
                };
            },

            renderOverlaysAndVfx: function (dtSec) {
                var og = this.overlayGfx, vg = this.vfxGfx, dg = this.debugGfx;
                var tg = this.groundTelegraphGfx || vg;
                og.clear(); vg.clear(); dg.clear();
                if (this.groundTelegraphGfx) this.groundTelegraphGfx.clear();

                var nowMs = performance.now();
                var allowVfx = ui.quality !== 'powersave';
                var deadMobState = (combatApi && combatApi.MOB_STATES) ? combatApi.MOB_STATES.DEAD : 'DEAD';

                // 原廠《天堂》預兆特效精靈池（零 GC、Y-Sort 立體遮覆範圍、100% 畫風統一）
                if (!this.telegraphFxSprites) this.telegraphFxSprites = [];
                if (this.telegraphSprites && this.telegraphSprites.length) {
                    for (var oldi = 0; oldi < this.telegraphSprites.length; oldi++) {
                        if (this.telegraphSprites[oldi].visible) this.telegraphSprites[oldi].setVisible(false);
                    }
                }
                var fxSpriteUsed = 0;
                var selfScene = this;
                var canUseSprites = allowVfx && this.add && typeof this.add.image === 'function';
                var placeTelegraphFx = function (spec, x, y, scaleMult, alpha, frameShift, depthOverride) {
                    if (!canUseSprites || !spec) return;
                    var minF = spec.minF != null ? spec.minF : 0;
                    var maxF = spec.maxF != null ? spec.maxF : Math.max(0, (spec.count || 1) - 1);
                    var span = Math.max(1, maxF - minF + 1);
                    var fIdx = minF + ((Math.floor(nowMs * 0.011) + (frameShift || 0)) % span);
                    var fKey = spec.prefix + '_' + fIdx;
                    var info = selfScene.getTexFrameInfo ? selfScene.getTexFrameInfo(fKey) : null;
                    if (!info) return;
                    var sp = selfScene.telegraphFxSprites[fxSpriteUsed];
                    if (!sp) {
                        sp = info.frameKey ? selfScene.add.image(x, y, info.texKey, info.frameKey) : selfScene.add.image(x, y, info.texKey);
                        sp.setOrigin(0.5, 0.72);
                        selfScene.telegraphFxSprites.push(sp);
                    } else {
                        if (info.frameKey) sp.setTexture(info.texKey, info.frameKey);
                        else sp.setTexture(info.texKey);
                    }
                    fxSpriteUsed += 1;
                    var sc = (spec.scale || 1.0) * (scaleMult || 1);
                    var dVal = depthOverride != null ? depthOverride : (iso && iso.depthKey ? iso.depthKey(y, 0, 2) : 100);
                    sp.setPosition(x, y - (spec.yOff || 0))
                        .setScale(sc)
                        .setTint(spec.tint != null ? spec.tint : 0xffffff)
                        .setAlpha(Math.max(0.12, Math.min(0.96, alpha)))
                        .setDepth(dVal)
                        .setBlendMode(PhaserLib && PhaserLib.BlendModes ? PhaserLib.BlendModes.ADD : 0)
                        .setVisible(true);
                };

                // v5.3.0 互動地形微光標記：直接採用原廠 fx_haste／fx_stun 極淡微息，與世界美術同源
                if (canUseSprites && ctx.mapData && ctx.mapData.isBossHall) {
                    var tPulse = 0.5 + 0.5 * Math.sin(nowMs * 0.0032);
                    var covList = ctx.mapData.coverPillars;
                    if (Array.isArray(covList) && this.hasTex('fx_haste_0')) {
                        var covSpec = { prefix: 'fx_haste', minF: 1, maxF: 4, scale: 0.72, tint: 0x34d399, yOff: 0 };
                        for (var tci = 0; tci < covList.length; tci++) {
                            var cpil = covList[tci];
                            if (!cpil || !cpil.terrainCover) continue;
                            var cpw = iso.gridToWorld(cpil.u + 0.5, cpil.v + 0.5, originX, originY);
                            placeTelegraphFx(covSpec, cpw.x, cpw.y + 8, 1.0, 0.16 + 0.08 * tPulse, tci * 2, -42000);
                        }
                    }
                    var bcnList = ctx.mapData.terrainBeacons;
                    if (Array.isArray(bcnList) && this.hasTex('fx_stun_0')) {
                        var bcnSpec = { prefix: 'fx_stun', minF: 0, maxF: 3, scale: 0.78, tint: 0x7dd3fc, yOff: 18 };
                        for (var tbi = 0; tbi < bcnList.length; tbi++) {
                            var bcn = bcnList[tbi];
                            if (!bcn || bcn.kind !== 'lightning_rod') continue;
                            var bpw = iso.gridToWorld(bcn.u + 0.5, bcn.v + 0.5, originX, originY);
                            placeTelegraphFx(bcnSpec, bpw.x, bpw.y + 2, 1.0, 0.24 + 0.12 * tPulse, tbi * 2, iso.depthKey(bpw.y, 0, 3));
                        }
                    }
                }

                // v5.9.3 守城戰：中央守護塔精靈＋頭頂耐久條渲染（貼圖鍵與名牌改由唯讀目標快照提供，去除肯特硬編碼）
                var siegeSt = (engine && typeof engine.getSiegeState === 'function') ? engine.getSiegeState() : null;
                if (siegeSt && siegeSt.tower) {
                    var tw = siegeSt.tower;
                    var twSpriteName = tw.spriteName || tw.name || '肯特守護塔';
                    var twDisplayName = tw.name || twSpriteName;
                    var twPos = iso.gridToWorld(tw.u, tw.v, originX, originY);
                    var twDepth = (iso && iso.depthKey) ? iso.depthKey(twPos.y, 0, 1) : 12000;
                    // 腳下柔和石座陰影（與原廠守護塔塔基精準同心）
                    og.fillStyle(0x000000, 0.36);
                    og.fillEllipse(twPos.x, twPos.y + 4, 82, 38);
                    if (tw.hurtFlash > 0) {
                        og.lineStyle(2.5, 0xef4444, Math.min(0.85, tw.hurtFlash * 3.0));
                        og.strokeEllipse(twPos.x, twPos.y + 4, 94, 44);
                    }
                    var twIdleKey = 'mob_' + twSpriteName + '_idle_0';
                    var twDeathKey = 'mob_' + twSpriteName + '_death_9';
                    var twTexKey = tw.destroyed
                        ? (this.hasTex(twDeathKey) ? twDeathKey : twIdleKey)
                        : twIdleKey;
                    if (canUseSprites && this.hasTex(twTexKey)) {
                        if (!this.siegeTowerSprite) {
                            this.siegeTowerSprite = this.add.image(twPos.x, twPos.y, twTexKey).setOrigin(0.50, 0.92);
                        } else if (this.siegeTowerSprite.texture && this.siegeTowerSprite.texture.key !== twTexKey) {
                            this.siegeTowerSprite.setTexture(twTexKey);
                        }
                        var twScale = (ui.quality !== 'classic') ? 1.02 : 0.90;
                        this.siegeTowerSprite
                            .setPosition(twPos.x + 8, twPos.y + 4)
                            .setScale(twScale)
                            .setDepth(twDepth)
                            .setTint(tw.hurtFlash > 0 ? 0xff9a9a : 0xffffff)
                            .setAlpha(tw.destroyed ? 0.72 : 1)
                            .setVisible(true);
                    } else if (this.siegeTowerSprite) {
                        this.siegeTowerSprite.setVisible(false);
                    }
                    // 頭頂守護塔耐久條與名牌（置於塔尖之上不遮塔身）
                    var barW = 112, barH = 8, barX = twPos.x - barW * 0.5, barY = twPos.y - 144;
                    var hpRatioTw = Math.max(0, Math.min(1, tw.hp / Math.max(1, tw.maxHp)));
                    var fillCol = hpRatioTw >= 0.55 ? 0xf59e0b : (hpRatioTw >= 0.30 ? 0xf97316 : 0xef4444);
                    vg.fillStyle(0x0b0907, 0.86);
                    vg.fillRect(barX - 2, barY - 2, barW + 4, barH + 4);
                    vg.lineStyle(1, 0xc8a45e, 0.92);
                    vg.strokeRect(barX - 2, barY - 2, barW + 4, barH + 4);
                    vg.fillStyle(fillCol, 0.95);
                    vg.fillRect(barX, barY, Math.round(barW * hpRatioTw), barH);
                    if (this.add && typeof this.add.text === 'function') {
                        var twLabelTxt = tw.destroyed ? (twDisplayName + '（已摧毀）') : (twDisplayName + ' ' + tw.hpPct + '%');
                        if (!this.siegeTowerLabel) {
                            this.siegeTowerLabel = this.add.text(twPos.x, barY - 14, twLabelTxt, {
                                font: 'bold 12px ' + (L1_PIXEL_FONT_STACK || '"Microsoft JhengHei", serif'),
                                color: '#fde68a',
                                stroke: '#050403',
                                strokeThickness: 3
                            }).setOrigin(0.5, 0.5).setDepth(515000);
                        }
                        if (this.siegeTowerLabel.text !== twLabelTxt) this.siegeTowerLabel.setText(twLabelTxt);
                        this.siegeTowerLabel.setPosition(twPos.x, barY - 12).setVisible(true);
                    }
                    // v6.0.0 無盡雙線守城：三守點地面低調暗金防區錨環＋攻城手蓄力連線預警＋爆破兵自爆倒數波紋
                    if (siegeSt.isEndless) {
                        var sgApiV = root.MOD_RPG_SIEGE_DEFENSE;
                        var postDefs = sgApiV && sgApiV.DEFENSE_POSTS;
                        if (postDefs) {
                            var pKeys = ['nw', 'ne', 'tower'];
                            for (var pki = 0; pki < pKeys.length; pki++) {
                                var pd = postDefs[pKeys[pki]];
                                if (!pd) continue;
                                var ppw = iso.gridToWorld(pd.u, pd.v, originX, originY);
                                var pCol = pKeys[pki] === 'nw' ? 0xf59e0b : (pKeys[pki] === 'ne' ? 0x38bdf8 : 0xfde047);
                                og.lineStyle(1.4, pCol, 0.34);
                                og.strokeEllipse(ppw.x, ppw.y, 76, 36);
                            }
                        }
                        if (engine && engine.state && Array.isArray(engine.state.mobs)) {
                            for (var emi = 0; emi < engine.state.mobs.length; emi++) {
                                var sm = engine.state.mobs[emi];
                                if (!sm || sm.state === deadMobState) continue;
                                if (sm.artilleryCast) {
                                    var smPos = iso.gridToWorld(sm.u, sm.v, originX, originY);
                                    var aProg = Math.max(0.05, Math.min(1, (sm.artilleryCast.elapsed || 0) / Math.max(0.2, sm.artilleryCast.duration || 2.3)));
                                    // 攻城手與守護塔間高辨識赤橙蓄力能量預警線
                                    vg.lineStyle(1.6 + aProg * 2.4, aProg > 0.72 ? 0xef4444 : 0xf97316, 0.32 + aProg * 0.55);
                                    vg.lineBetween(smPos.x, smPos.y - 24, twPos.x, twPos.y - 44);
                                    og.lineStyle(2.2, 0xf97316, 0.55 + aProg * 0.4);
                                    og.strokeEllipse(smPos.x, smPos.y, 44 + aProg * 22, 22 + aProg * 11);
                                }
                                if (sm.sapperFuse) {
                                    var spPos = iso.gridToWorld(sm.u, sm.v, originX, originY);
                                    var fProg = Math.max(0.05, Math.min(1, (sm.sapperFuse.elapsed || 0) / Math.max(0.2, sm.sapperFuse.duration || 2.0)));
                                    var fPulse = 0.55 + 0.45 * Math.sin(nowMs * 0.025);
                                    og.fillStyle(0xef4444, 0.14 + fProg * 0.22);
                                    og.fillEllipse(spPos.x, spPos.y, 88, 44);
                                    og.lineStyle(2.6, 0xef4444, Math.min(1, 0.45 + fPulse * 0.55));
                                    og.strokeEllipse(spPos.x, spPos.y, 40 + fProg * 52, 20 + fProg * 26);
                                }
                            }
                        }
                    }
                } else {
                    if (this.siegeTowerSprite && this.siegeTowerSprite.visible) this.siegeTowerSprite.setVisible(false);
                    if (this.siegeTowerLabel && this.siegeTowerLabel.visible) this.siegeTowerLabel.setVisible(false);
                }
                // v6.1.0 風木破門攻城戰：城牆弓手箭雨預警紅圈
                if (siegeSt && siegeSt.isAssault && Array.isArray(siegeSt.activeVolleys) && siegeSt.activeVolleys.length) {
                    for (var avi = 0; avi < siegeSt.activeVolleys.length; avi++) {
                        var av = siegeSt.activeVolleys[avi];
                        var avPos = iso.gridToWorld(av.u, av.v, originX, originY);
                        var avProg = Math.max(0.05, Math.min(1, (av.elapsed || 0) / Math.max(0.2, av.duration || 1.65)));
                        var avRx = Math.round((av.radius || 2.45) * 46);
                        var avRy = Math.round(avRx * 0.5);
                        og.fillStyle(0xdc2626, 0.14 + avProg * 0.22);
                        og.fillEllipse(avPos.x, avPos.y, avRx * 2, avRy * 2);
                        og.lineStyle(2.4, avProg > 0.72 ? 0xef4444 : 0xf97316, 0.55 + avProg * 0.42);
                        og.strokeEllipse(avPos.x, avPos.y, avRx * 2, avRy * 2);
                        og.lineStyle(1.8, 0xfde047, 0.65);
                        og.strokeEllipse(avPos.x, avPos.y, Math.max(12, Math.round(avRx * 2 * avProg)), Math.max(6, Math.round(avRy * 2 * avProg)));
                    }
                }

                // v5.2.0 首領半血狂暴（<= 50% HP）地面威壓脈衝（保留於 vg 兼容單元測試守門，透明度 <= 0.34）
                if (allowVfx && engine && engine.state && Array.isArray(engine.state.mobs)) {
                    for (var bi = 0; bi < engine.state.mobs.length; bi++) {
                        var em = engine.state.mobs[bi];
                        if (!em || em.role !== 'boss' || em.state === deadMobState || !(em.hp > 0)) continue;
                        var hpRatio = em.hp / Math.max(1, em.maxHp);
                        if (hpRatio > 0.50) continue;
                        var bw = iso.gridToWorld(em.u, em.v, originX, originY);
                        var isGiantEnrage = !!(MOB_SINGLE_DIR_DEFS[em.name] && MOB_SINGLE_DIR_DEFS[em.name].giantBoss);
                        var eBaseRx = isGiantEnrage ? 92 : 54;
                        var eBaseRy = isGiantEnrage ? 46 : 27;
                        var ePulse = 0.5 + 0.5 * Math.sin(nowMs * 0.0085 + bi * 1.1);
                        var eScale = 0.94 + 0.14 * ePulse;
                        var eBossCol = (ctx.mapData && ctx.mapData.atmosphere && ctx.mapData.atmosphere.bossAuraColor != null)
                            ? ctx.mapData.atmosphere.bossAuraColor
                            : (em.auraColor != null ? em.auraColor : 0xf97316);
                        var eFillAlpha = Math.min(0.14, 0.07 + 0.06 * ePulse);
                        var eOuterAlpha = Math.min(0.32, 0.18 + 0.14 * ePulse);
                        var eInnerAlpha = Math.min(0.30, 0.16 + 0.14 * (1 - ePulse));
                        vg.fillStyle(0x991b1b, eFillAlpha);
                        vg.fillEllipse(bw.x, bw.y, eBaseRx * 2 * eScale, eBaseRy * 2 * eScale);
                        vg.lineStyle(2.6, 0xdc2626, eOuterAlpha);
                        vg.strokeEllipse(bw.x, bw.y, eBaseRx * 2 * eScale, eBaseRy * 2 * eScale);
                        vg.lineStyle(1.8, eBossCol, eInnerAlpha);
                        vg.strokeEllipse(bw.x, bw.y, eBaseRx * 1.48 * (1.06 - 0.08 * ePulse), eBaseRy * 1.48 * (1.06 - 0.08 * ePulse));
                    }
                }

                // v5.3.3 BOSS 招式範圍預警：僅保留克制焦暗地面陰影，全程以飽滿原廠《天堂》fx_* 實景精靈特效鋪滿並遮覆真實判定範圍
                for (var bci = 0; bci < engine.state.mobs.length; bci++) {
                    var bm = engine.state.mobs[bci];
                    if (bm.state === combatApi.MOB_STATES.DEAD || !bm.castState) continue;
                    var cs = bm.castState;
                    var cp = Math.max(0.05, Math.min(1, cs.elapsed / Math.max(0.05, cs.duration)));
                    var zDrawList = (Array.isArray(cs.zones) && cs.zones.length > 0)
                        ? cs.zones
                        : [{ u: cs.castU, v: cs.castV, radius: cs.radius, colorKind: cs.colorKind, fxKey: cs.fxKey }];
                    for (var zdi = 0; zdi < zDrawList.length; zdi++) {
                        var zd = zDrawList[zdi];
                        var cw = iso.gridToWorld(zd.u, zd.v, originX, originY);
                        var rx = zd.radius * W * 0.52;
                        var ry = zd.radius * H * 0.52;
                        var cKind = zd.colorKind || cs.colorKind;
                        var isDkFire = (bm.mobId === 'dk' && cKind === 'fire');
                        var fxSpec = this.resolveTelegraphFxSpec(cKind, zd.fxKey || cs.fxKey, isDkFire);
                        var fxAlpha = 0.62 + 0.34 * cp;
                        var fxGrow = 0.84 + 0.28 * cp;

                        var isCone = zd.shape === 'cone';
                        var isRing = zd.shape === 'ring';
                        if (isRing) {
                            // 地龍【大地怒吼】甜甜圈外環：雙層密集 22 座原廠地裂／岩爆精靈完整圍出危險外環，內圈保持清淨安全
                            var inR = Math.max(0.5, Number(zd.innerRadius) || 3.0);
                            var outR = Math.max(inR + 1.0, Number(zd.radius) || 8.4);
                            var inRx = inR * (W * 0.5);
                            var inRy = inR * (H * 0.5);
                            var ringSegs = 24;
                            for (var rsi = 0; rsi < ringSegs; rsi++) {
                                var ra0 = (rsi / ringSegs) * Math.PI * 2;
                                var ra1 = ((rsi + 1) / ringSegs) * Math.PI * 2;
                                tg.fillStyle(fxSpec.groundTint, 0.28 + 0.16 * cp);
                                tg.fillPoints([
                                    { x: cw.x + Math.cos(ra0) * inRx, y: cw.y + Math.sin(ra0) * inRy },
                                    { x: cw.x + Math.cos(ra0) * rx,   y: cw.y + Math.sin(ra0) * ry },
                                    { x: cw.x + Math.cos(ra1) * rx,   y: cw.y + Math.sin(ra1) * ry },
                                    { x: cw.x + Math.cos(ra1) * inRx, y: cw.y + Math.sin(ra1) * inRy }
                                ], true);
                            }
                            if (canUseSprites) {
                                var midR = (inR + outR) * 0.52;
                                var outerRingR = outR * 0.84;
                                for (var rfi = 0; rfi < 12; rfi++) {
                                    var rfa = (rfi / 12) * Math.PI * 2 + 0.14;
                                    var rfp = iso.gridToWorld(zd.u + Math.cos(rfa) * midR, zd.v + Math.sin(rfa) * midR, originX, originY);
                                    placeTelegraphFx(rfi % 2 === 0 ? fxSpec.core : fxSpec.rim, rfp.x, rfp.y, fxGrow * 1.04, fxAlpha, rfi);
                                }
                                for (var rfo = 0; rfo < 10; rfo++) {
                                    var rfa2 = (rfo / 10) * Math.PI * 2 + 0.31;
                                    var rfp2 = iso.gridToWorld(zd.u + Math.cos(rfa2) * outerRingR, zd.v + Math.sin(rfa2) * outerRingR, originX, originY);
                                    placeTelegraphFx(fxSpec.rim, rfp2.x, rfp2.y, fxGrow * 0.96, fxAlpha * 0.88, rfo + 2);
                                }
                            }
                        } else if (isCone) {
                            // 火龍【火焰噴吐】／水龍【寒冰噴吐】扇形：零幾何三角形邊線，以密集 3 排 18 座飽滿原廠烈焰／寒冰風暴精靈從第 0.05s 就清晰覆蓋整個扇面！
                            var cAng = Number(zd.coneAngleRad) || 0;
                            var cHalf = Math.max(0.1, Number(zd.coneHalfAngleRad) || 0.75);
                            var cRad = Math.max(1, Number(zd.radius) || 7.5);
                            var shadowPts = [{ x: cw.x, y: cw.y }];
                            for (var ssi = 0; ssi <= 16; ssi++) {
                                var sa = (cAng - cHalf) + (2 * cHalf) * (ssi / 16);
                                var swp = iso.gridToWorld(zd.u + Math.cos(sa) * cRad, zd.v + Math.sin(sa) * cRad, originX, originY);
                                shadowPts.push({ x: swp.x, y: swp.y });
                            }
                            tg.fillStyle(fxSpec.groundTint, 0.28 + 0.16 * cp);
                            tg.fillPoints(shadowPts, true);

                            if (canUseSprites) {
                                var coneRows = [
                                    { rFrac: 0.30, count: 3, useCore: true, sc: 0.96, aMult: 0.92 },
                                    { rFrac: 0.58, count: 6, useCore: true, sc: 1.06, aMult: 0.96 },
                                    { rFrac: 0.88, count: 9, useCore: false, sc: 1.04, aMult: 0.88 }
                                ];
                                for (var cri = 0; cri < coneRows.length; cri++) {
                                    var row = coneRows[cri];
                                    for (var cci = 0; cci < row.count; cci++) {
                                        var tSpread = row.count === 1 ? 0.5 : (cci / (row.count - 1));
                                        var angC = (cAng - cHalf * 0.94) + (cHalf * 1.88) * tSpread;
                                        var rJitter = row.rFrac + ((cci % 2 === 0) ? -0.03 : 0.03);
                                        var cwp = iso.gridToWorld(zd.u + Math.cos(angC) * cRad * rJitter, zd.v + Math.sin(angC) * cRad * rJitter, originX, originY);
                                        var spDef = (row.useCore && (cci % 2 === 0)) ? fxSpec.core : fxSpec.rim;
                                        placeTelegraphFx(spDef, cwp.x, cwp.y, row.sc * fxGrow, fxAlpha * row.aMult, cri * 2 + cci);
                                    }
                                }
                            }
                        } else {
                            // 圓形多區預警（風龍閃電風暴／眼魔魔眼射線／巴風特／死騎／克特／血壁）：焦暗地面陰影＋中心與外緣飽滿原廠精靈完整遮覆！
                            tg.fillStyle(fxSpec.groundTint, 0.28 + 0.16 * cp);
                            tg.fillEllipse(cw.x, cw.y, rx * 1.92, ry * 1.92);

                            if (canUseSprites) {
                                var radScale = Math.max(0.76, Math.min(1.38, (zd.radius || 2.5) / 2.5));
                                placeTelegraphFx(fxSpec.core, cw.x, cw.y, fxGrow * radScale * 1.08, Math.min(0.95, fxAlpha * 1.05), zdi);
                                var rimCnt = (zd.radius || 2.5) >= 3.0 ? 6 : 5;
                                var rimRot = nowMs * 0.00055 + zdi * 0.9;
                                for (var rmi = 0; rmi < rimCnt; rmi++) {
                                    var rma = rimRot + (rmi / rimCnt) * Math.PI * 2;
                                    var rmPos = iso.gridToWorld(zd.u + Math.cos(rma) * (zd.radius || 2.5) * 0.68, zd.v + Math.sin(rma) * (zd.radius || 2.5) * 0.68, originX, originY);
                                    placeTelegraphFx(fxSpec.rim, rmPos.x, rmPos.y, fxGrow * radScale * 0.86, fxAlpha * 0.86, rmi + zdi);
                                }
                            }
                        }
                    }
                }

                // 隱藏本幀未使用的預兆精靈
                for (var hti = fxSpriteUsed; hti < this.telegraphFxSprites.length; hti++) {
                    if (this.telegraphFxSprites[hti].visible) this.telegraphFxSprites[hti].setVisible(false);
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
                        if (fx.highEnchant) {
                            vg.lineStyle(fx.crit ? 8.5 : 6.2, fx.outerColor || fx.color, alpha * 0.28);
                            vg.beginPath(); vg.arc(slX, slY, slRad + 6, slStart - 0.16, slEnd + 0.16, false); vg.strokePath();
                        }
                        vg.lineStyle(fx.crit ? 6.5 : 4.5, fx.color, alpha * 0.42);
                        vg.beginPath(); vg.arc(slX, slY, slRad, slStart, slEnd, false); vg.strokePath();
                        vg.lineStyle(fx.crit ? 2.4 : 1.8, 0xffffff, alpha * 0.95);
                        vg.beginPath(); vg.arc(slX, slY, slRad + 1, slStart + 0.12, slEnd - 0.08, false); vg.strokePath();
                    } else if (fx.kind === 'magic_bolt') {
                        var mbX = fx.sx + (fx.tx - fx.sx) * p;
                        var mbY = fx.sy + (fx.ty - fx.sy) * p;
                        var mbTailP = Math.max(0, p - 0.34);
                        var mbTailX = fx.sx + (fx.tx - fx.sx) * mbTailP;
                        var mbTailY = fx.sy + (fx.ty - fx.sy) * mbTailP;
                        vg.lineStyle(fx.crit ? 7.5 : 5.4, fx.outerColor || 0xfacc15, alpha * 0.32);
                        vg.lineBetween(mbTailX, mbTailY, mbX, mbY);
                        vg.lineStyle(fx.crit ? 4.2 : 3.0, fx.color || 0x38bdf8, alpha * 0.82);
                        vg.lineBetween(mbTailX, mbTailY, mbX, mbY);
                        vg.lineStyle(1.8, 0xffffff, alpha * 0.95);
                        vg.lineBetween(mbTailX + (mbX - mbTailX) * 0.35, mbTailY + (mbY - mbTailY) * 0.35, mbX, mbY);
                        if (fx.withCore !== false) {
                            vg.fillStyle(fx.outerColor || 0xfacc15, alpha * 0.30);
                            vg.fillCircle(mbX, mbY, fx.crit ? 11.5 : 8.8);
                            vg.fillStyle(fx.color || 0x38bdf8, alpha * 0.72);
                            vg.fillCircle(mbX, mbY, fx.crit ? 6.6 : 5.2);
                            vg.fillStyle(0xffffff, alpha * 0.96);
                            vg.fillCircle(mbX, mbY, fx.crit ? 3.2 : 2.5);
                        }
                    } else if (fx.kind === 'qigu_wave') {
                        var qwAng = fx.ang != null ? fx.ang : 0;
                        var qwRad = 18 + p * 22;
                        var qwStart = qwAng - 1.05 + p * 0.25;
                        var qwEnd = qwAng + 1.05 + p * 0.25;
                        var qwX = fx.x != null ? fx.x : fx.tx;
                        var qwY = fx.y != null ? fx.y : fx.ty;
                        vg.lineStyle(7.2, fx.color || 0xa855f7, alpha * 0.36);
                        vg.beginPath(); vg.arc(qwX, qwY, qwRad + 4, qwStart, qwEnd, false); vg.strokePath();
                        vg.lineStyle(3.2, fx.accentColor || 0xfde047, alpha * 0.88);
                        vg.beginPath(); vg.arc(qwX, qwY, qwRad, qwStart + 0.14, qwEnd - 0.14, false); vg.strokePath();
                        vg.lineStyle(1.6, 0xffffff, alpha * 0.92);
                        vg.beginPath(); vg.arc(qwX, qwY, qwRad - 4, qwStart + 0.24, qwEnd - 0.24, false); vg.strokePath();
                    } else if (fx.kind === 'cross_slash') {
                        var csLen = (fx.size || 68) * (0.55 + p * 0.55);
                        var csW = (fx.width || 5.5) * (1 - p * 0.45);
                        var csAngles = fx.dual ? [fx.angle || 0.785, (fx.angle || 0.785) + Math.PI * 0.5] : [fx.angle || 0.785];
                        for (var csi = 0; csi < csAngles.length; csi++) {
                            var ca = csAngles[csi];
                            var cDx = Math.cos(ca) * csLen;
                            var cDy = Math.sin(ca) * csLen * 0.62;
                            vg.lineStyle(csW + 4.0, fx.color || 0x93c5fd, alpha * 0.34);
                            vg.lineBetween(fx.x - cDx, fx.y - cDy, fx.x + cDx, fx.y + cDy);
                            vg.lineStyle(csW, fx.color || 0x93c5fd, alpha * 0.88);
                            vg.lineBetween(fx.x - cDx, fx.y - cDy, fx.x + cDx, fx.y + cDy);
                            vg.lineStyle(Math.max(1.4, csW * 0.38), fx.coreColor || 0xffffff, alpha * 0.96);
                            vg.lineBetween(fx.x - cDx * 0.88, fx.y - cDy * 0.88, fx.x + cDx * 0.88, fx.y + cDy * 0.88);
                        }
                    } else if (fx.kind === 'diamond_pulse') {
                        var dpRad = (fx.radiusPx || 110) * (0.28 + p * 0.82);
                        var dpRx = dpRad;
                        var dpRy = dpRad * 0.50;
                        var dpPts = [
                            { x: fx.x, y: fx.y - dpRy },
                            { x: fx.x + dpRx, y: fx.y },
                            { x: fx.x, y: fx.y + dpRy },
                            { x: fx.x - dpRx, y: fx.y }
                        ];
                        vg.fillStyle(fx.color || 0xa855f7, alpha * 0.14);
                        vg.fillPoints(dpPts, true);
                        vg.lineStyle(4.2, fx.color || 0xa855f7, alpha * 0.88);
                        vg.strokePoints(dpPts, true);
                        vg.lineStyle(1.8, fx.accentColor || 0xffffff, alpha * 0.92);
                        vg.strokePoints([
                            { x: fx.x, y: fx.y - dpRy * 0.72 },
                            { x: fx.x + dpRx * 0.72, y: fx.y },
                            { x: fx.x, y: fx.y + dpRy * 0.72 },
                            { x: fx.x - dpRx * 0.72, y: fx.y }
                        ], true);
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
                        var tStart = Math.max(0, p - 0.24);
                        vg.lineStyle(fx.width || 1.4, fx.color || 0xf1f5f9, (fx.color ? 0.78 : 0.45) * alpha);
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
                    } else if (fx.kind === 'synergy_ring') {
                        var srRad = fx.radiusPx * (0.28 + p * 0.85);
                        vg.fillStyle(fx.color, alpha * 0.16);
                        vg.fillEllipse(fx.x, fx.y, srRad * 2, srRad);
                        vg.lineStyle(4.0, fx.color, alpha * 0.95);
                        vg.strokeEllipse(fx.x, fx.y, srRad * 2, srRad);
                        vg.lineStyle(1.8, 0xffffff, alpha * 0.88);
                        vg.strokeEllipse(fx.x, fx.y, srRad * 1.68, srRad * 0.84);
                    } else if (fx.kind === 'synergy_beam') {
                        vg.lineStyle((fx.width || 4) + 3.2, fx.color, alpha * 0.35);
                        vg.lineBetween(fx.sx, fx.sy, fx.tx, fx.ty);
                        vg.lineStyle(fx.width || 4, fx.color, alpha * 0.92);
                        vg.lineBetween(fx.sx, fx.sy, fx.tx, fx.ty);
                        vg.lineStyle(1.6, 0xffffff, alpha * 0.95);
                        vg.lineBetween(fx.sx, fx.sy, fx.tx, fx.ty);
                    } else if (fx.kind === 'pillar') {
                        var pScale = fx.widthScale || 1;
                        var hgt = 126 * (1 - p * 0.25) * (pScale > 1 ? 1.18 : 1);
                        var outerW = 20 * pScale;
                        var innerW = 6 * pScale;
                        vg.fillStyle(fx.color, alpha * 0.38); vg.fillRect(fx.x - outerW * 0.5, fx.y - hgt, outerW, hgt);
                        vg.fillStyle(0xffffff, alpha * 0.72); vg.fillRect(fx.x - innerW * 0.5, fx.y - hgt, innerW, hgt);
                        vg.lineStyle(2, fx.color, alpha);
                        vg.strokeEllipse(fx.x, fx.y, 36 * pScale * (0.7 + p * 0.5), 17 * pScale * (0.7 + p * 0.5));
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

    // v6.5.0《2D 四大關鍵高光》純渲染層規格表（絕不影響 engine.advance 固定步長模擬；省電模式自動關閉）
    var HIGHLIGHT_SPECS = Object.freeze({
        interrupt: Object.freeze({
            id: 'interrupt',
            title: '斷招破綻！',
            sub: '全隊爆發增傷展開',
            color: '#fde047',
            ringColor: 0xfef08a,
            hitstopMs: 55,
            shakeMs: 130,
            shakeIntensity: 0.0040,
            flashMs: 95
        }),
        part_break: Object.freeze({
            id: 'part_break',
            title: '部位破壞！',
            sub: '弱點徹底瓦解',
            color: '#fef08a',
            ringColor: 0xfacc15,
            hitstopMs: 75,
            shakeMs: 190,
            shakeIntensity: 0.0056,
            flashMs: 135
        }),
        gate_breach: Object.freeze({
            id: 'gate_breach',
            title: '風木城門轟碎！',
            sub: '全軍突入內城直取守護塔',
            color: '#fb923c',
            ringColor: 0xf59e0b,
            hitstopMs: 80,
            shakeMs: 210,
            shakeIntensity: 0.0062,
            flashMs: 140
        }),
        boss_kill: Object.freeze({
            id: 'boss_kill',
            title: '討伐制霸！',
            sub: '首領已擊破',
            color: '#fde68a',
            ringColor: 0xfde047,
            hitstopMs: 90,
            shakeMs: 220,
            shakeIntensity: 0.0055,
            flashMs: 150
        })
    });

    function computeHighlightPlan(kind, quality, subOverride) {
        var spec = Object.prototype.hasOwnProperty.call(HIGHLIGHT_SPECS, kind) ? HIGHLIGHT_SPECS[kind] : null;
        if (!spec || quality === 'powersave' || quality === 'eco') {
            return { active: false, id: kind || '', hitstopMs: 0, shakeMs: 0, shakeIntensity: 0, flashMs: 0, title: '', sub: '', color: '' };
        }
        return {
            active: true,
            id: spec.id,
            hitstopMs: Math.min(95, spec.hitstopMs),
            shakeMs: spec.shakeMs,
            shakeIntensity: spec.shakeIntensity,
            flashMs: spec.flashMs,
            title: spec.title,
            sub: (typeof subOverride === 'string' && subOverride.trim()) ? subOverride.trim() : spec.sub,
            color: spec.color,
            ringColor: spec.ringColor
        };
    }

    var exported = {
        HIGHLIGHT_SPECS: HIGHLIGHT_SPECS,
        computeHighlightPlan: computeHighlightPlan,
        createMethods: createMethods
    };
    root.MOD_RPG_SCENE_VFX = exported;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
