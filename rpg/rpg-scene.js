/**
 * rpg/rpg-scene.js — v0.4 + v0.5 Phaser 3 零建置 2:1 菱形斜角雙模式 HD RPG 場景
 *
 * 對應規格：MOD_PLAN.md §5 (RPG-01/02/03), §6 (HD-01/02/03), §9.2
 * - v0.4：整合 MOD_SAVE_BRIDGE（預設隔離測試副本；可明確開啟正式進度互通，寫回前自動建 IndexedDB 快照並推進離線游標）
 * - v0.5：整合雲端 AI HD 樣板套件（assets/hd/）與「省電 / 經典 / HD」三段即時熱切換、L0 混合程式動畫、缺檔自動回退經典素材
 */
(function (root) {
    'use strict';

    var PHASER_URL = 'vendor/phaser.min.js';
    var phaserPromise = null;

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

    function readSandboxPlayerPreset() {
        try {
            if (typeof player !== 'undefined' && player && player.cls) {
                var d = player.d || {};
                var wpnDef = (player.eq && player.eq.wpn && typeof DB !== 'undefined' && DB.items) ? DB.items[player.eq.wpn.id] : null;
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
                return {
                    name: player.name || '未命名',
                    avatar: player.avatar || '王子',
                    wpnKey: wpnKey,
                    morph: morphName,
                    lv: Math.max(1, player.lv || 10),
                    exp: player.exp || 0,
                    gold: player.gold != null ? player.gold : 1000,
                    mhp: Math.max(180, player.mhp || 260),
                    mmp: Math.max(80, player.mmp || 95),
                    ac: d.ac != null ? d.ac : 4,
                    dr: d.dr || 2,
                    meleeDmg: d.meleeDmg != null ? d.meleeDmg : 8,
                    meleeHit: d.meleeHit != null ? d.meleeHit : 10,
                    meleeCrit: d.meleeCrit != null ? d.meleeCrit : 8,
                    extraDmg: d.extraDmg || 2,
                    int: d.int || 14,
                    wpnDmgS: wpnDef && wpnDef.dmgS ? wpnDef.dmgS : 10,
                    wpnDmgL: wpnDef && wpnDef.dmgL ? wpnDef.dmgL : 9,
                    attackIntervalSec: d.aspd && d.aspd > 0 ? Math.max(0.25, Math.min(1.5, d.aspd)) : 0.72
                };
            }
        } catch (e) {}
        return { name: '王族（測試副本）', avatar: '王子', wpnKey: 'sword1', morph: null, lv: 10 };
    }

    var QUALITY_ORDER = ['hd2d', 'hd', 'classic', 'powersave'];
    var QUALITY_LABELS = {
        hd2d: '✨ 畫質：HD-2D 原味',
        hd: '🎨 畫質：全 HD 重製',
        classic: '🕹️ 畫質：純經典',
        powersave: '🔋 畫質：省電'
    };

    var CLASSIC_HOTBAR_ICONS = {
        act_attack: 'assets/icons/weapons/長劍.png',
        sk_lightarrow: 'assets/icons/skills/光箭.png',
        sk_fireball: 'assets/icons/skills/燃燒的火球.png',
        sk_heal1: 'assets/icons/skills/初級治癒術.png',
        sk_royal_precise: 'assets/icons/skills/精準目標.png',
        item_red_pot: 'assets/icons/items/紅色藥水.png',
        item_home_scroll: 'assets/icons/items/瞬間移動卷軸.png',
        act_auto: 'assets/icons/items/自我加速藥水.png'
    };

    // 專屬「自動戰鬥」高解析 SVG 徽章（雙劍交錯＋翡翠循環箭頭，取代原本誤用的綠水瓶）
    var AUTO_COMBAT_ICON_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        + '<defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#d97706"/></linearGradient>'
        + '<linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#86efac"/><stop offset="100%" stop-color="#16a34a"/></linearGradient></defs>'
        + '<path d="M16 14 A22 22 0 0 1 50 18" fill="none" stroke="url(#g2)" stroke-width="5" stroke-linecap="round"/>'
        + '<polygon points="52,11 54,22 43,20" fill="#4ade80"/>'
        + '<path d="M48 50 A22 22 0 0 1 14 46" fill="none" stroke="url(#g2)" stroke-width="5" stroke-linecap="round"/>'
        + '<polygon points="12,53 10,42 21,44" fill="#4ade80"/>'
        + '<path d="M21 43 L42 22 M37 22 L42 22 L42 27" stroke="url(#g1)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
        + '<path d="M43 43 L22 22 M27 22 L22 22 L22 27" stroke="#e2e8f0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
        + '<path d="M19 39 L25 45 M45 39 L39 45" stroke="#b45309" stroke-width="3.5" stroke-linecap="round"/>'
        + '</svg>'
    );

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
    var BASE_WALK_SPEED = 4.0;
    var MORPH_WALK_SPEED = 4.6;
    var PLAYER_WALK_FRAMES_PER_TILE = 3.2;
    var MORPH_WALK_FRAMES_PER_TILE = 3.2;
    var MOB_WALK_FRAMES_PER_TILE = 3.4;
    var MORPH_PRESETS = [null, '死亡騎士', '烈焰的死亡騎士', '真夏納男騎士', '骷髏', '妖魔巡守', '食人妖精'];
    var ANIM_DIR_SFX3 = ['2', 'F', '', '', '', '', '2', '2'];
    var KNIGHT_LEG_MORPHS = {
        '死亡騎士': 'dk',
        '烈焰的死亡騎士': 'fdk',
        '真死亡騎士 冥皇丹特斯': 'fdk',
        '白金騎士': 'silver',
        '黃金騎士': 'gold',
        '黑暗騎士': 'dk',
        '黑騎士': 'dk'
    };
    // 具備完整正面 (SW d6) 逐幀素材（含 _w 發光武器層）之經典鎧甲變身
    var MORPH_FRONT_SW_DEFS = {
        '死亡騎士': { folder: '死亡騎士', idle: 6, atk: 6, skill: 5, hurt: 2, hasWeapon: true, hasSkillWeapon: true },
        '真死亡騎士 冥皇丹特斯': { folder: '真‧死亡騎士 冥皇丹特斯', idle: 6, atk: 6, skill: 7, hurt: 2, hasWeapon: false, hasSkillWeapon: false },
        '黑騎士': { folder: '黑騎士', idle: 4, atk: 5, skill: 0, hurt: 2, hasWeapon: false, hasSkillWeapon: false }
    };
    function resolveMorphDirSpec(morphName, dir8, lastRight) {
        var d = ((dir8 | 0) % 8 + 8) % 8;
        if (MORPH_FRONT_SW_DEFS[morphName] || morphName === '烈焰的死亡騎士') {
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
        '人形殭屍': { folder: '人形殭屍', walk: 4, idle: 4, atk: 4, skill: 0, hurt: 1, death: 4 }
    };
    // 單向經典怪物完整幀數表（無 d0..d7/walk 者載入完整原版 idle/attack/hurt/death，不做像素切腿變形）
    var MOB_SINGLE_DIR_DEFS = {
        '石頭高崙': { idle: 3, atk: 8, hurt: 2, death: 4 },
        '骷髏弓箭手': { idle: 8, atk: 6, hurt: 2, death: 7 },
        '夏洛伯': { idle: 3, atk: 4, hurt: 1, death: 4 }
    };
    var MORPHS_WITH_WEAPON_LAYER = {
        '死亡騎士': true, '烈焰的死亡騎士': true, '真死亡騎士 冥皇丹特斯': true,
        '白金騎士': true, '黃金騎士': true, '黑暗騎士': true, '黑長者': true, '思克巴': true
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
    // 原版與全 HD 怪物預設貼圖朝向表（true = 原圖天生朝右 SE/E；false = 天生朝左 SW/W）
    var MOB_SYMMETRIC = { '夏洛伯': true };
    var MOB_CLASSIC_NATIVE_RIGHT = { '妖魔弓箭手': true, '石頭高崙': true, '骷髏弓箭手': true };
    var MOB_HD_NATIVE_RIGHT = { '妖魔': true, '妖魔弓箭手': true, '石頭高崙': true };
    var MOB_ATK_FRAME_COUNTS = { '妖魔': 5, '妖魔弓箭手': 5, '石頭高崙': 8, '骷髏': 4, '骷髏弓箭手': 6, '夏洛伯': 4 };

    async function openRpgScene(options) {
        options = options || {};
        if (activeSession) return { ok: true, alreadyOpen: true };

        var runtime = root.MOD_RUNTIME;
        var iso = root.MOD_ISO;
        var maps = root.MOD_MAPS;
        var combatApi = root.MOD_COMBAT;
        if (!iso || !maps || !combatApi) {
            return { ok: false, reason: 'missing_rpg_modules' };
        }

        if (runtime) {
            var st = runtime.getStatus();
            if (!st.isWriter) await runtime.acquireWriterLock();
        }

        var idleWasRunning = false;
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
            if (!sw.ok) return sw;
        }

        var PhaserLib;
        try {
            PhaserLib = await ensurePhaserLoaded();
        } catch (err) {
            if (runtime) {
                await runtime.switchMode(runtime.MODES.IDLE, {
                    onEnter: function () {
                        if (idleWasRunning && typeof startGameTimers === 'function') startGameTimers();
                    }
                });
            }
            return { ok: false, reason: String(err && err.message || err) };
        }

        var mapData = maps.createMapById ? maps.createMapById(options.mapId || 'talking_island_outskirts', options.seed || 20261128) : maps.createTalkingIslandOutskirts(options.seed || 20261128);
        var preset = readSandboxPlayerPreset();
        var initialQuality = options.quality || 'hd2d';
        var initialMorph = options.morph !== undefined ? options.morph : (preset.morph || null);
        var initialWpnKey = options.wpnKey || preset.wpnKey || 'sword1';
        preset.speedTilesPerSec = initialMorph ? MORPH_WALK_SPEED : BASE_WALK_SPEED;
        var engine = combatApi.createCombatEngine({
            map: mapData,
            iso: iso,
            runtime: runtime,
            seed: options.seed || 20261128,
            playerStats: preset
        });
        engine.spawnMobs(options.mobCount || 12);

        var saveBridge = root.MOD_SAVE_BRIDGE
            ? root.MOD_SAVE_BRIDGE.createSaveBridge({ runtime: runtime, snapshots: root.MOD_SNAPSHOTS })
            : null;
        if (options.syncLive && saveBridge) {
            await saveBridge.enableLiveSync({ skipSnapshot: !!options.skipSnapshot });
        }

        var originX = 0;
        var originY = 120;
        var W = iso.TILE_W;
        var H = iso.TILE_H;
        var avatarName = options.avatar || preset.avatar || engine.player.avatar || '王子';
        try { if (typeof _bgmStopAll === 'function') _bgmStopAll(); } catch (e) {}

        var host = document.createElement('div');
        host.id = 'mod-rpg-overlay';
        host.style.cssText = 'position:fixed;inset:0;z-index:150000;background:#070b14;overflow:hidden;user-select:none;font-family:system-ui,-apple-system,sans-serif;';

        var canvasWrap = document.createElement('div');
        canvasWrap.id = 'mod-rpg-canvas-wrap';
        canvasWrap.style.cssText = 'position:absolute;inset:0;';
        host.appendChild(canvasWrap);

        var hudLayer = document.createElement('div');
        hudLayer.id = 'mod-rpg-hud';
        hudLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:10;';
        hudLayer.innerHTML = [
            '<div style="position:absolute;top:12px;left:12px;right:12px;display:flex;justify-content:space-between;align-items:flex-start;gap:10px">',
            '  <div style="pointer-events:auto;background:rgba(10,14,24,0.88);border:1px solid #475569;border-radius:10px;padding:9px 12px;color:#f1f5f9;backdrop-filter:blur(6px);min-width:305px;max-width:440px">',
            '    <div style="display:flex;align-items:center;gap:8px;flex-wrap:nowrap">',
            '      <span id="rpg-badge-mode" style="background:#0284c7;color:#fff;font-size:11px;font-weight:700;padding:2px 7px;border-radius:4px;white-space:nowrap;flex-shrink:0">RPG v1.2.0 HD-2D</span>',
            '      <strong id="rpg-map-title" style="font-size:14px;color:#fde68a;white-space:nowrap">' + mapData.title + '</strong>',
            '    </div>',
            '    <div id="rpg-hud-role" style="font-size:12px;color:#e2e8f0;margin-top:5px;font-weight:600;white-space:nowrap"></div>',
            '    <div style="margin-top:5px;display:grid;gap:4px">',
            '      <div style="background:#1e293b;border-radius:4px;height:13px;position:relative;overflow:hidden"><div id="rpg-bar-hp" style="height:100%;background:linear-gradient(90deg,#dc2626,#ef4444);width:100%;transition:width .1s"></div><span id="rpg-txt-hp" style="position:absolute;inset:0;font-size:10px;line-height:13px;text-align:center;color:#fff;text-shadow:0 1px 2px #000"></span></div>',
            '      <div style="background:#1e293b;border-radius:4px;height:13px;position:relative;overflow:hidden"><div id="rpg-bar-mp" style="height:100%;background:linear-gradient(90deg,#2563eb,#38bdf8);width:100%;transition:width .1s"></div><span id="rpg-txt-mp" style="position:absolute;inset:0;font-size:10px;line-height:13px;text-align:center;color:#fff;text-shadow:0 1px 2px #000"></span></div>',
            '      <div style="background:#1e293b;border-radius:4px;height:9px;position:relative;overflow:hidden"><div id="rpg-bar-exp" style="height:100%;background:linear-gradient(90deg,#ca8a04,#facc15);width:0%"></div></div>',
            '    </div>',
            '    <div id="rpg-hud-stats" style="font-size:11px;color:#cbd5e1;margin-top:5px"></div>',
            '    <div id="rpg-hud-target" style="font-size:11px;color:#fca5a5;margin-top:3px">目標：無（按住左鍵移動／Tab 切怪／Space 攻擊／1-8 技能）</div>',
            '  </div>',
            '  <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none">',
            '    <div style="pointer-events:auto;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">',
            '      <button id="rpg-btn-map" style="background:#14532d;color:#dcfce7;border:1px solid #4ade80;border-radius:8px;padding:7px 11px;cursor:pointer;font-size:12px;font-weight:700;white-space:nowrap">🗺️ ' + (mapData.shortTitle || '說話之島村外') + '</button>',
            '      <button id="rpg-btn-morph" style="background:#451a03;color:#fef3c7;border:1px solid #f59e0b;border-radius:8px;padding:7px 11px;cursor:pointer;font-size:12px;font-weight:700;white-space:nowrap">🎭 ' + (initialMorph || '本尊') + '</button>',
            '      <button id="rpg-btn-quality" style="background:#312e81;color:#e0e7ff;border:1px solid #818cf8;border-radius:8px;padding:7px 11px;cursor:pointer;font-size:12px;font-weight:700;white-space:nowrap">' + (QUALITY_LABELS[initialQuality] || QUALITY_LABELS.hd2d) + '</button>',
            '      <button id="rpg-btn-sync" style="background:#1e293b;color:#fde68a;border:1px solid #ca8a04;border-radius:8px;padding:7px 11px;cursor:pointer;font-size:12px;font-weight:600;white-space:nowrap">🔒 測試副本</button>',
            '      <button id="rpg-btn-sfx" style="background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:8px;padding:7px 10px;cursor:pointer;font-size:12px;white-space:nowrap">🔊 音效</button>',
            '      <button id="rpg-btn-reset-cam" style="background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:8px;padding:7px 10px;cursor:pointer;font-size:12px;white-space:nowrap">鏡頭 1.0x</button>',
            '      <button id="rpg-btn-exit" style="background:#b91c1c;color:#fff;border:1px solid #ef4444;border-radius:8px;padding:7px 12px;cursor:pointer;font-size:12px;font-weight:700;white-space:nowrap">切回經典放置</button>',
            '    </div>',
            '    <div id="rpg-minimap-box" style="pointer-events:auto;width:168px;background:rgba(10,14,24,0.82);border:1px solid #475569;border-radius:10px;padding:6px;backdrop-filter:blur(6px);box-shadow:0 6px 20px rgba(0,0,0,0.55)">',
            '      <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">',
            '        <span style="font-size:11px;font-weight:700;color:#e2e8f0;white-space:nowrap">🗺️ 雷達</span>',
            '        <span id="rpg-mm-coord" style="font-size:10px;color:#93c5fd;font-family:ui-monospace,Consolas,monospace">5, 5</span>',
            '        <button id="rpg-mm-toggle" style="background:#1e293b;color:#cbd5e1;border:1px solid #475569;border-radius:4px;padding:0 5px;cursor:pointer;font-size:10px;line-height:16px">—</button>',
            '      </div>',
            '      <div id="rpg-mm-body">',
            '        <canvas id="rpg-minimap-canvas" width="156" height="156" title="點擊雷達可直接導航移動" style="display:block;width:156px;height:156px;border-radius:6px;border:1px solid #334155;cursor:pointer;margin-top:4px;background:#020617"></canvas>',
            '        <div style="display:flex;justify-content:space-between;font-size:9px;color:#94a3b8;margin-top:4px;white-space:nowrap">',
            '          <span><span style="color:#38bdf8">●</span>你</span>',
            '          <span><span style="color:#ef4444">●</span>怪</span>',
            '          <span><span style="color:#facc15">●</span>菁英</span>',
            '          <span><span style="color:#c084fc">●</span>傳送</span>',
            '        </div>',
            '      </div>',
            '    </div>',
            '  </div>',
            '</div>',
            '<div id="rpg-toast" style="pointer-events:none;position:absolute;left:50%;bottom:92px;transform:translateX(-50%);background:rgba(15,23,42,0.92);border:1px solid #475569;border-radius:999px;padding:5px 14px;font-size:12px;font-weight:600;color:#f8fafc;box-shadow:0 6px 18px rgba(0,0,0,0.55);opacity:0;transition:opacity .15s;white-space:nowrap"></div>',
            '<div id="rpg-combat-log" style="pointer-events:auto;position:absolute;left:12px;bottom:84px;width:328px;max-height:142px;overflow-y:auto;background:rgba(10,14,24,0.80);border:1px solid #334155;border-radius:8px;padding:6px 8px;font-size:11px;line-height:1.45;color:#cbd5e1"></div>',
            '<div id="rpg-hotbar" style="pointer-events:auto;position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:flex;gap:6px;background:rgba(10,14,24,0.92);border:1px solid #475569;border-radius:10px;padding:6px 8px;box-shadow:0 8px 24px rgba(0,0,0,0.65)"></div>',
            '<div id="rpg-death-banner" style="display:none;pointer-events:auto;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(15,23,42,0.95);border:2px solid #ef4444;border-radius:12px;padding:18px 28px;text-align:center;color:#fecaca;box-shadow:0 12px 36px rgba(0,0,0,0.8)">',
            '  <div style="font-size:18px;font-weight:700;margin-bottom:8px">💀 角色陣亡</div>',
            '  <div id="rpg-death-msg" style="font-size:12px;color:#cbd5e1;margin-bottom:14px"></div>',
            '  <button id="rpg-btn-revive" style="background:#0284c7;color:#fff;border:1px solid #38bdf8;border-radius:8px;padding:8px 18px;cursor:pointer;font-weight:700">返回安全入口復活</button>',
            '</div>'
        ].join('');
        host.appendChild(hudLayer);

        var bootLoaderEl = document.createElement('div');
        bootLoaderEl.id = 'rpg-boot-loader';
        bootLoaderEl.style.cssText = 'position:absolute;inset:0;z-index:25;background:rgba(7,11,20,0.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:#f8fafc;transition:opacity .18s;pointer-events:auto;';
        bootLoaderEl.innerHTML = [
            '<div style="font-size:16px;font-weight:700;letter-spacing:0.5px;color:#fde68a">⚔️ 正在展開說話之島…</div>',
            '<div style="width:240px;height:10px;background:#1e293b;border:1px solid #334155;border-radius:999px;overflow:hidden">',
            '  <div id="rpg-boot-bar" style="width:6%;height:100%;background:linear-gradient(90deg,#0284c7,#38bdf8,#facc15);transition:width .08s linear"></div>',
            '</div>',
            '<div id="rpg-boot-pct" style="font-size:12px;color:#93c5fd;font-family:ui-monospace,Consolas,monospace">0%</div>'
        ].join('');
        host.appendChild(bootLoaderEl);
        var bootBarEl = bootLoaderEl.querySelector('#rpg-boot-bar');
        var bootPctEl = bootLoaderEl.querySelector('#rpg-boot-pct');

        document.body.appendChild(host);

        var mapTitleEl = hudLayer.querySelector('#rpg-map-title');
        var mapBtnEl = hudLayer.querySelector('#rpg-btn-map');
        var morphBtnEl = hudLayer.querySelector('#rpg-btn-morph');
        var hpBarEl = hudLayer.querySelector('#rpg-bar-hp');
        var hpTxtEl = hudLayer.querySelector('#rpg-txt-hp');
        var mpBarEl = hudLayer.querySelector('#rpg-bar-mp');
        var mpTxtEl = hudLayer.querySelector('#rpg-txt-mp');
        var expBarEl = hudLayer.querySelector('#rpg-bar-exp');
        var roleEl = hudLayer.querySelector('#rpg-hud-role');
        var statsEl = hudLayer.querySelector('#rpg-hud-stats');
        var targetEl = hudLayer.querySelector('#rpg-hud-target');
        var logEl = hudLayer.querySelector('#rpg-combat-log');
        var toastEl = hudLayer.querySelector('#rpg-toast');
        var hotbarEl = hudLayer.querySelector('#rpg-hotbar');
        var deathBannerEl = hudLayer.querySelector('#rpg-death-banner');
        var deathMsgEl = hudLayer.querySelector('#rpg-death-msg');
        var syncBtnEl = hudLayer.querySelector('#rpg-btn-sync');
        var sfxBtnEl = hudLayer.querySelector('#rpg-btn-sfx');
        var qualityBtnEl = hudLayer.querySelector('#rpg-btn-quality');
        var mmBoxEl = hudLayer.querySelector('#rpg-minimap-box');
        var mmBodyEl = hudLayer.querySelector('#rpg-mm-body');
        var mmCoordEl = hudLayer.querySelector('#rpg-mm-coord');
        var mmToggleEl = hudLayer.querySelector('#rpg-mm-toggle');
        var mmCanvas = hudLayer.querySelector('#rpg-minimap-canvas');
        var mmCtx = mmCanvas ? mmCanvas.getContext('2d') : null;
        var mmBaseCanvas = document.createElement('canvas');
        mmBaseCanvas.width = 156;
        mmBaseCanvas.height = 156;
        var mmBaseCtx = mmBaseCanvas.getContext('2d');

        var ui = {
            quality: initialQuality, // 'hd2d' | 'hd' | 'classic' | 'powersave'
            appearance: { avatar: avatarName, wpnKey: initialWpnKey, morph: initialMorph },
            zoom: 1.0,
            sfxEnabled: options.sfxEnabled === true,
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
            if (skId === 'act_auto' && ui.quality !== 'powersave') return AUTO_COMBAT_ICON_SVG;
            if (ui.quality === 'hd2d' || ui.quality === 'hd') return 'assets/hd/icons/' + skId + '_hd.webp';
            return CLASSIC_HOTBAR_ICONS[skId] || ('assets/hd/icons/' + skId + '_hd.webp');
        }

        var hotbarBtns = {};

        function triggerHotbarSlot(slot) {
            var item = hotbarBtns[slot];
            if (item && item.btn) {
                item.btn.style.transform = 'scale(0.94)';
                setTimeout(function () { if (item.btn) item.btn.style.transform = ''; }, 90);
            }
            var r = engine.dispatchCommand({ type: 'use_hotbar', slot: slot, smartApproach: true });
            if (r.ok) {
                if (r.queued) {
                    showToast('🏃 接近目標並施放【' + r.skillName + '】', '#7dd3fc');
                } else if (r.type === 'toggle_auto') {
                    showToast(r.autoCombat ? '🤖 已開啟自動戰鬥' : '🛑 已關閉自動戰鬥', r.autoCombat ? '#4ade80' : '#fbbf24');
                    appendLog(r.autoCombat ? '🤖 已開啟自動戰鬥' : '🛑 已關閉自動戰鬥', r.autoCombat ? '#4ade80' : '#fbbf24');
                } else if (r.type === 'toggle_attack') {
                    showToast(r.autoAttack ? '⚔️ 已開啟自動普攻' : '⏸️ 已暫停自動普攻', '#7dd3fc');
                }
            } else {
                if (r.reason === 'no_target') {
                    showToast('⚠ 附近沒有可施放目標', '#fbbf24');
                    appendLog('⚠ 附近沒有可施放目標', '#fbbf24');
                } else if (r.reason === 'out_of_range') {
                    showToast('⚠ 目標超出技能射程', '#fbbf24');
                    appendLog('⚠ 目標超出技能射程', '#fbbf24');
                } else if (r.reason === 'insufficient_mp') {
                    showToast('💧 MP 不足', '#60a5fa');
                    appendLog('⚠ MP 不足', '#60a5fa');
                } else if (r.reason === 'cooldown') {
                    showToast('⏳ 技能冷卻中（' + r.cdLeft + 's）', '#fde047');
                } else if (r.reason === 'no_potions') {
                    showToast('⚠ 紅色藥水已用完', '#f87171');
                }
            }
            syncHud();
            return r;
        }

        combatApi.HOTBAR_SKILLS.forEach(function (sk) {
            var btn = document.createElement('button');
            btn.setAttribute('data-slot', String(sk.slot));
            btn.title = '[' + sk.slot + '] ' + sk.name + (sk.mp ? ' (MP ' + sk.mp + ')' : '');
            btn.style.cssText = 'position:relative;width:60px;height:64px;background:linear-gradient(180deg,#151e31 0%,#0b101b 100%);border:1px solid #475569;border-radius:9px;color:#f8fafc;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:3px 2px;font-size:10px;overflow:hidden;transition:transform .08s,border-color .12s;';
            var showImg = ui.quality !== 'powersave';
            var extraImgFilter = sk.id === 'act_attack' ? 'filter:brightness(1.22) contrast(1.08);' : '';
            btn.innerHTML = '<span style="position:absolute;top:2px;left:3px;z-index:2;background:rgba(2,6,23,0.85);padding:0 4px;border-radius:3px;font-size:9px;font-weight:700;color:#e2e8f0;line-height:13px">' + sk.slot + '</span>'
                + (sk.mp ? '<span style="position:absolute;top:2px;right:3px;z-index:2;font-size:9px;font-weight:700;color:#60a5fa;text-shadow:0 1px 2px #000">' + sk.mp + '</span>' : '')
                + '<div style="width:40px;height:40px;background:radial-gradient(circle at 50% 40%,#1e293b 0%,#090d16 100%);border:1px solid #334155;border-radius:6px;padding:3px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0">'
                + '  <img class="rpg-hd-icon" src="' + resolveHotbarIconSrc(sk.id) + '" alt="" style="width:100%;height:100%;border-radius:4px;object-fit:contain;image-rendering:auto;' + extraImgFilter + 'display:' + (showImg ? 'block' : 'none') + '">'
                + '  <span class="rpg-emoji-icon" style="font-size:18px;line-height:1.1;display:' + (showImg ? 'none' : 'block') + '">' + sk.icon + '</span>'
                + '</div>'
                + '<span style="font-size:9px;color:#cbd5e1;white-space:nowrap;line-height:1.1">' + sk.name.slice(0, 4) + '</span>'
                + '<span class="rpg-cd-mask" style="display:none;position:absolute;inset:0;z-index:3;background:rgba(2,6,23,0.75);color:#fde047;font-weight:700;font-size:13px;align-items:center;justify-content:center"></span>';

            var imgEl = btn.querySelector('.rpg-hd-icon');
            var emojiEl = btn.querySelector('.rpg-emoji-icon');
            imgEl.onerror = function () { imgEl.style.display = 'none'; emojiEl.style.display = 'block'; imgEl.dataset.failed = '1'; };

            btn.addEventListener('click', function () {
                btn.blur();
                triggerHotbarSlot(sk.slot);
            });
            hotbarEl.appendChild(btn);
            hotbarBtns[sk.slot] = { btn: btn, mask: btn.querySelector('.rpg-cd-mask'), img: imgEl, emoji: emojiEl, skill: sk };
        });

        function syncHotbarIcons() {
            var showImg = ui.quality !== 'powersave';
            Object.keys(hotbarBtns).forEach(function (k) {
                var it = hotbarBtns[k];
                var targetSrc = resolveHotbarIconSrc(it.skill.id);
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
            line.style.color = color || '#cbd5e1';
            line.textContent = text;
            logEl.appendChild(line);
            while (logEl.childNodes.length > 40) logEl.removeChild(logEl.firstChild);
            logEl.scrollTop = logEl.scrollHeight;
        }
        appendLog('✨ 已進入 HD-2D 原味模式（高清場景＋原版全職業／變身／怪物與魔法特效，按 1-8 施放技能）', '#7dd3fc');

        hudLayer.querySelector('#rpg-btn-revive').addEventListener('click', function () {
            engine.dispatchCommand({ type: 'revive' });
            deathBannerEl.style.display = 'none';
            appendLog('✨ 已在安全入口復活', '#86efac');
            syncHud();
        });

        syncBtnEl.addEventListener('click', async function () {
            if (!saveBridge) return;
            var cur = saveBridge.getStats();
            if (cur.liveSyncEnabled) {
                saveBridge.disableLiveSync();
                appendLog('🔒 已切回隔離測試副本模式（後續戰鬥不寫正式存檔）', '#fde68a');
            } else {
                var res = await saveBridge.enableLiveSync();
                if (res.ok) {
                    appendLog('🔗 已啟用正式進度雙模式互通（已自動建立快照 #' + (res.snapshotId || 'N/A') + '）', '#4ade80');
                } else {
                    appendLog('⚠ 無法啟用正式互通：' + (res.reason === 'no_loaded_character' ? '請先於經典模式載入角色' : res.reason), '#fbbf24');
                }
            }
            syncHud();
        });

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
            }
        };

        function syncSfxButton() {
            if (!sfxBtnEl) return;
            sfxBtnEl.textContent = ui.sfxEnabled ? '🔊 音效' : '🔇 靜音';
            sfxBtnEl.style.color = ui.sfxEnabled ? '#e2e8f0' : '#94a3b8';
            sfxBtnEl.style.borderColor = ui.sfxEnabled ? '#475569' : '#334155';
        }
        syncSfxButton();

        if (sfxBtnEl) {
            sfxBtnEl.addEventListener('click', function () {
                this.blur();
                ui.sfxEnabled = !ui.sfxEnabled;
                try {
                    if (typeof setSfxOn === 'function') setSfxOn(ui.sfxEnabled);
                    if (ui.sfxEnabled) rpgSfx.warmup();
                } catch (e) {}
                syncSfxButton();
                showToast(ui.sfxEnabled ? '🔊 已開啟戰鬥音效' : '🔇 已切換為靜音', ui.sfxEnabled ? '#7dd3fc' : '#94a3b8');
            });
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
            mmBaseCtx.clearRect(0, 0, cw, ch);
            for (var u = 0; u < mapData.width; u++) {
                for (var v = 0; v < mapData.height; v++) {
                    var g = mapData.getGround(u, v);
                    var p = mapData.getProp(u, v);
                    var blocked = !mapData.isWalkable(u, v);
                    var col = isDungeon ? '#292420' : '#1b3524';
                    if (g === G.WATER) col = '#0c4a6e';
                    else if (blocked || p === P.WALL || p === P.PILLAR || p === P.TREE) col = p === P.TREE ? '#14331d' : '#475569';
                    else if (g === G.SAFE) col = '#854d0e';
                    else if (g === G.ROAD) col = isDungeon ? '#574f47' : '#78716c';
                    else if (g === G.STONE) col = isDungeon ? '#36302a' : '#334155';
                    mmBaseCtx.fillStyle = col;
                    mmBaseCtx.fillRect(u * cellW, v * cellH, Math.ceil(cellW), Math.ceil(cellH));
                }
            }
        }

        function renderMinimap() {
            if (!mmCtx || ui.minimapCollapsed || !mapData) return;
            var cw = mmCanvas.width;
            var ch = mmCanvas.height;
            var cellW = cw / mapData.width;
            var cellH = ch / mapData.height;
            mmCtx.drawImage(mmBaseCanvas, 0, 0);

            if (mapData.portalPoint) {
                mmCtx.fillStyle = '#38bdf8';
                mmCtx.beginPath();
                mmCtx.arc((mapData.portalPoint.u + 0.5) * cellW, (mapData.portalPoint.v + 0.5) * cellH, 3.2, 0, Math.PI * 2);
                mmCtx.fill();
            }
            if (mapData.dungeonPortal) {
                var dpx = (mapData.dungeonPortal.u + 0.5) * cellW;
                var dpy = (mapData.dungeonPortal.v + 0.5) * cellH;
                mmCtx.fillStyle = '#c084fc';
                mmCtx.beginPath();
                mmCtx.arc(dpx, dpy, 3.6, 0, Math.PI * 2);
                mmCtx.fill();
                mmCtx.strokeStyle = '#fde047';
                mmCtx.lineWidth = 1;
                mmCtx.stroke();
            }

            if (engine.state.path && engine.state.path.length > 0) {
                mmCtx.strokeStyle = 'rgba(125,211,252,0.75)';
                mmCtx.lineWidth = 1.4;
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
                mmCtx.fillStyle = mb.role === 'elite' ? '#facc15' : '#ef4444';
                mmCtx.beginPath();
                mmCtx.arc(mx, my, mb.role === 'elite' ? 3.1 : 2.3, 0, Math.PI * 2);
                mmCtx.fill();
                if (engine.state.targetMobUid === mb.uid) {
                    mmCtx.strokeStyle = '#ffffff';
                    mmCtx.lineWidth = 1.2;
                    mmCtx.beginPath();
                    mmCtx.arc(mx, my, 4.6, 0, Math.PI * 2);
                    mmCtx.stroke();
                }
            }

            var px = engine.player.u * cellW;
            var py = engine.player.v * cellH;
            mmCtx.fillStyle = '#38bdf8';
            mmCtx.strokeStyle = '#ffffff';
            mmCtx.lineWidth = 1.3;
            mmCtx.beginPath();
            mmCtx.arc(px, py, 3.6, 0, Math.PI * 2);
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
                    showToast('🧭 雷達導航至 (' + tu + ', ' + tv + ')', '#7dd3fc');
                }
                renderMinimap();
                syncHud();
            });
        }

        bakeMinimapBase();
        if (ui.sfxEnabled) rpgSfx.warmup();

        function applyQuality(nextQuality) {
            if (!QUALITY_LABELS[nextQuality]) return false;
            ui.quality = nextQuality;
            qualityBtnEl.textContent = QUALITY_LABELS[nextQuality];
            syncHotbarIcons();
            if (sceneRef && sceneRef.applyQualityVisuals) {
                sceneRef.applyQualityVisuals(nextQuality);
            }
            var desc = nextQuality === 'hd2d' ? 'HD-2D 原味混搭（高清場景＋原版精靈）'
                : (nextQuality === 'hd' ? '全 HD 重製' : (nextQuality === 'classic' ? '純經典模式' : '省電模式'));
            appendLog('🎨 畫質已切換為【' + desc + '】', '#c4b5fd');
            return true;
        }

        function setAppearance(spec) {
            spec = spec || {};
            if (spec.avatar) ui.appearance.avatar = spec.avatar;
            if (spec.wpnKey) ui.appearance.wpnKey = spec.wpnKey;
            if (spec.morph !== undefined) ui.appearance.morph = spec.morph || null;
            engine.player.speedTilesPerSec = ui.appearance.morph ? MORPH_WALK_SPEED : BASE_WALK_SPEED;
            if (morphBtnEl) {
                morphBtnEl.textContent = '🎭 ' + (ui.appearance.morph || '本尊');
            }
            if (sceneRef) {
                if (sceneRef.playerLabel) {
                    sceneRef.playerLabel.setText(ui.appearance.morph ? ('🔥 ' + ui.appearance.morph) : ('👑 ' + ui.appearance.avatar));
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
            appendLog('🎭 外觀已切換為【' + (ui.appearance.morph ? ('變身：' + ui.appearance.morph) : (ui.appearance.avatar + ' / ' + ui.appearance.wpnKey)) + '】', '#fde68a');
            return Object.assign({}, ui.appearance);
        }

        function switchMap(nextMapId, mobCountOverride) {
            if (!maps.createMapById) return false;
            var targetId = nextMapId;
            if (!targetId) {
                targetId = (mapData.mapId === 'talking_island_outskirts') ? 'talking_island_dungeon_1f' : 'talking_island_outskirts';
            }
            mapData = maps.createMapById(targetId, options.seed || 20261128);
            engine.setMap(mapData, mobCountOverride || 12);
            ui.portalCooldownSec = 2.0;
            if (mapTitleEl) mapTitleEl.textContent = mapData.title;
            if (mapBtnEl) {
                mapBtnEl.textContent = '🗺️ ' + (mapData.shortTitle || mapData.title);
                mapBtnEl.style.background = mapData.theme === 'dungeon' ? '#3b0764' : '#14532d';
                mapBtnEl.style.borderColor = mapData.theme === 'dungeon' ? '#c084fc' : '#4ade80';
                mapBtnEl.style.color = mapData.theme === 'dungeon' ? '#f3e8ff' : '#dcfce7';
            }
            if (sceneRef && sceneRef.rebuildMapScene) {
                sceneRef.rebuildMapScene();
            }
            bakeMinimapBase();
            renderMinimap();
            rpgSfx.playSpell('傳送術');
            appendLog('🌀 已傳送至【' + mapData.title + '】', '#c084fc');
            syncHud();
            return true;
        }

        qualityBtnEl.addEventListener('click', function () {
            this.blur();
            var idx = QUALITY_ORDER.indexOf(ui.quality);
            applyQuality(QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length]);
        });

        if (mapBtnEl) {
            mapBtnEl.addEventListener('click', function () {
                this.blur();
                switchMap();
            });
        }

        if (morphBtnEl) {
            morphBtnEl.addEventListener('click', function () {
                this.blur();
                var idx = MORPH_PRESETS.indexOf(ui.appearance.morph);
                var nextMorph = MORPH_PRESETS[(idx + 1) % MORPH_PRESETS.length];
                setAppearance({ morph: nextMorph });
            });
        }

        function syncHud() {
            var p = engine.player;
            var liveOn = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
            roleEl.textContent = '👑 ' + p.name + '｜Lv.' + p.lv + (liveOn ? '（🔗 正式進度同步中）' : '（🔒 測試副本）');
            syncBtnEl.textContent = liveOn ? '🔗 正式互通中' : '🔒 測試副本';
            syncBtnEl.style.background = liveOn ? '#14532d' : '#1e293b';
            syncBtnEl.style.borderColor = liveOn ? '#22c55e' : '#ca8a04';
            syncBtnEl.style.color = liveOn ? '#bbf7d0' : '#fde68a';

            var hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.mhp)) * 100));
            var mpPct = Math.max(0, Math.min(100, (p.mp / Math.max(1, p.mmp)) * 100));
            var expPct = Math.max(0, Math.min(100, (p.exp / Math.max(1, p.nextExp)) * 100));
            hpBarEl.style.width = hpPct.toFixed(1) + '%';
            hpTxtEl.textContent = 'HP ' + p.hp + ' / ' + p.mhp;
            mpBarEl.style.width = mpPct.toFixed(1) + '%';
            mpTxtEl.textContent = 'MP ' + p.mp + ' / ' + p.mmp;
            expBarEl.style.width = expPct.toFixed(1) + '%';
            statsEl.textContent = '金幣 ' + p.gold + '｜擊殺 ' + p.kills + '｜掉寶 ' + p.totalLootCount + '｜紅水 ' + p.potions + '｜EXP ' + p.exp + '/' + p.nextExp;

            var tgt = null;
            for (var i = 0; i < engine.state.mobs.length; i++) {
                if (engine.state.mobs[i].uid === engine.state.targetMobUid) { tgt = engine.state.mobs[i]; break; }
            }
            if (tgt && tgt.state !== combatApi.MOB_STATES.DEAD) {
                targetEl.textContent = '🎯 目標：' + tgt.name + ' Lv.' + tgt.lv + '｜HP ' + tgt.hp + '/' + tgt.maxHp + '｜狀態 ' + tgt.state + (tgt.preciseUntil > 0 ? ' [精準目標+25%]' : '');
            } else {
                targetEl.textContent = '目標：無（按住左鍵移動／Tab 切怪／Space 攻擊／1-8 技能）';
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
                if (sk.slot === 1) {
                    item.btn.style.borderColor = engine.state.autoAttack ? '#38bdf8' : '#475569';
                } else if (sk.slot === 8) {
                    item.btn.style.borderColor = engine.state.autoCombat ? '#22c55e' : '#475569';
                    item.btn.style.background = engine.state.autoCombat ? '#14532d' : '#0f172a';
                }
            });

            deathBannerEl.style.display = p.dead ? 'block' : 'none';
        }

        var IsoCombatScene = new PhaserLib.Class({
            Extends: PhaserLib.Scene,
            initialize: function IsoCombatScene() {
                PhaserLib.Scene.call(this, { key: 'IsoCombatScene' });
            },
            preload: function () {
                var selfScene = this;
                this.load.maxParallelDownloads = 32;
                this.load.on('loaderror', function () { /* missing assets seamlessly fall back */ });
                this.load.on('progress', function (p) {
                    if (!ui.ready && bootLoaderEl && bootLoaderEl.parentNode) {
                        var pct = Math.max(6, Math.min(99, Math.round((p || 0) * 100)));
                        if (bootBarEl) bootBarEl.style.width = pct + '%';
                        if (bootPctEl) bootPctEl.textContent = pct + '%';
                    }
                });
                this.load.on('complete', function () {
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

                // 1. 首屏僅載入當前外觀最小必要動畫（剩餘攻擊／施法／受擊於首幀進場後背景補齊）
                this.queueAppearanceAssets(ui.appearance, { criticalOnly: true });

                // 2. 僅載入「當前地圖實際會出現的怪物」待機／移動最小幀（切換地圖時再按需串流補齊）
                this.queueMapMonsters(mapData, { criticalOnly: true });

                // 3. 高畫質環境地磚／物件（8 張輕量 WebP，保證一進場地面／樹石完整呈現）
                this.load.image('hd_tile_grass', 'assets/hd/tiles/grass_hd.webp');
                this.load.image('hd_tile_cobble', 'assets/hd/tiles/cobble_hd.webp');
                this.load.image('hd_tile_water', 'assets/hd/tiles/water_hd.webp');
                this.load.image('hd_tile_dungeon_floor', 'assets/hd/tiles/dungeon_floor_hd.webp');
                this.load.image('hd_prop_tree', 'assets/hd/tiles/oak_tree_hd.webp');
                this.load.image('hd_prop_pillar', 'assets/hd/tiles/ruin_pillar_hd.webp');
                this.load.image('hd_prop_wall', 'assets/hd/tiles/stone_wall_hd.webp');
                this.load.image('hd_prop_dungeon_pillar', 'assets/hd/tiles/dungeon_pillar_hd.webp');

                // 全 HD 角色與怪物套件只在全 HD 模式才載入（HD-2D 原味預設免等此 10 張圖）
                if (ui.quality === 'hd') {
                    this.queueHdActorAssets();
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
                for (var fl = 0; fl < 4; fl++) this.load.image('fx_lightarrow_' + fl, 'assets/fx/' + encodeURIComponent('光箭') + '/167-0_' + fl + '.png');
                for (var ff = 0; ff < 5; ff++) this.load.image('fx_fireball_' + ff, 'assets/fx/' + encodeURIComponent('燃燒的火球') + '/171-0_' + ff + '.png');
                for (var fh = 0; fh < 6; fh++) this.load.image('fx_fireball_hit_' + fh, 'assets/fx/' + encodeURIComponent('燃燒的火球') + '/1669-1_' + fh + '.png');
                for (var fhe = 0; fhe < 11; fhe++) this.load.image('fx_heal_' + fhe, 'assets/fx/' + encodeURIComponent('初級治癒術') + '/744-0_' + (fhe * 2) + '.png');
                for (var fp = 0; fp < 11; fp++) this.load.image('fx_precise_' + fp, 'assets/fx/' + encodeURIComponent('精準目標') + '/1765-0_' + (fp * 3) + '.png');
                for (var ft = 0; ft < 7; ft++) this.load.image('fx_teleport_' + ft, 'assets/fx/' + encodeURIComponent('傳送術') + '/169-0_' + ft + '.png');
                for (var ar = 0; ar < 8; ar++) this.load.image('fx_arrow_' + ar, 'assets/fx/' + encodeURIComponent('箭矢') + '/arrow_d' + ar + '.png');
                return 52;
            },

            queueHdActorAssets: function () {
                if (this._hdActorsQueued) return 0;
                this._hdActorsQueued = true;
                this.load.image('hd_actor_royal', 'assets/hd/actors/royal_prince_hd.webp');
                this.load.image('hd_actor_royal_ne', 'assets/hd/actors/royal_prince_ne_hd.webp');
                this.load.image('hd_actor_royal_se_atk', 'assets/hd/actors/royal_prince_se_atk_hd.webp');
                this.load.image('hd_actor_royal_ne_atk', 'assets/hd/actors/royal_prince_ne_atk_hd.webp');
                this.load.image('hd_mob_妖魔', 'assets/hd/actors/orc_hd.webp');
                this.load.image('hd_mob_妖魔弓箭手', 'assets/hd/actors/orc_archer_hd.webp');
                this.load.image('hd_mob_石頭高崙', 'assets/hd/actors/stone_golem_hd.webp');
                this.load.image('hd_mob_骷髏', 'assets/hd/actors/skeleton_hd.webp');
                this.load.image('hd_mob_骷髏弓箭手', 'assets/hd/actors/skel_archer_hd.webp');
                this.load.image('hd_mob_夏洛伯', 'assets/hd/actors/spider_hd.webp');
                return 10;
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
                var defaults = (targetMap && targetMap.mapId === 'talking_island_dungeon_1f')
                    ? ['骷髏', '骷髏弓箭手', '夏洛伯']
                    : ['妖魔', '妖魔弓箭手', '石頭高崙'];
                for (var di = 0; di < defaults.length; di++) nameSet.add(defaults[di]);

                var added = 0;
                nameSet.forEach(function (mName) {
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
                            if (!this.textures.exists(ik)) { this.load.image(ik, mb + 'idle_' + ii + '.png'); added++; }
                        }
                        if (!criticalOnly) {
                            for (var ma = 0; ma < sDef.atk; ma++) {
                                var ak = 'mob_' + mName + '_atk_' + ma;
                                if (!this.textures.exists(ak)) { this.load.image(ak, mb + 'attack_' + ma + '.png'); added++; }
                            }
                            var hk = 'mob_' + mName + '_hurt_0';
                            if (!this.textures.exists(hk)) { this.load.image(hk, mb + 'hurt_0.png'); added++; }
                            for (var md = 0; md < sDef.death; md++) {
                                var dk = 'mob_' + mName + '_death_' + md;
                                if (!this.textures.exists(dk)) { this.load.image(dk, mb + 'death_' + md + '.png'); added++; }
                            }
                        }
                    }
                }, this);
                return added;
            },

            load8DirAnimSet: function (folderName, spec, opts) {
                var criticalOnly = !!(opts && opts.criticalOnly);
                if (!this._loaded8DirCore) this._loaded8DirCore = new Set();
                if (!this._loaded8DirFull) this._loaded8DirFull = new Set();
                var trackSet = criticalOnly ? this._loaded8DirCore : this._loaded8DirFull;
                if (!folderName || !spec || trackSet.has(folderName)) return 0;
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
                        if (!this.textures.exists(ki)) { this.load.image(ki, sub + 'idle_' + i + '.png'); added++; }
                    }
                    for (var w = 0; w < (spec.walk || 4); w++) {
                        var kw = 'a8_' + folderName + '_d' + d + '_walk_' + w;
                        if (!this.textures.exists(kw)) { this.load.image(kw, sub + 'walk_' + w + '.png'); added++; }
                    }
                    if (!criticalOnly) {
                        for (var a = 0; a < (spec.atk || 4); a++) {
                            var ka = 'a8_' + folderName + '_d' + d + '_atk_' + a;
                            if (!this.textures.exists(ka)) { this.load.image(ka, sub + 'attack_' + a + '.png'); added++; }
                        }
                        if (spec.skill > 0) {
                            for (var s = 0; s < spec.skill; s++) {
                                var ks = 'a8_' + folderName + '_d' + d + '_sk_' + s;
                                if (!this.textures.exists(ks)) { this.load.image(ks, sub + 'skill_' + s + '.png'); added++; }
                            }
                        }
                        var kh = 'a8_' + folderName + '_d' + d + '_hurt_0';
                        if (!this.textures.exists(kh)) { this.load.image(kh, sub + 'hurt_0.png'); added++; }
                        for (var k = 0; k < deathCnt; k++) {
                            var kd = 'a8_' + folderName + '_d' + d + '_death_' + k;
                            if (!this.textures.exists(kd)) { this.load.image(kd, sub + 'death_' + k + '.png'); added++; }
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
                trackSet.add(trackKey);
                if (!criticalOnly) this._loadedClassCore.add(trackKey);

                var added = 0;
                var loadSkill = !criticalOnly && !this._loadedClassSkills.has(avName);
                if (loadSkill) this._loadedClassSkills.add(avName);
                for (var d = 0; d < 8; d++) {
                    var folder = iso.classAnimFolder(avName, d);
                    var base = 'assets/classanim/' + encodeURIComponent(folder) + '/';
                    var ik = 'cls_' + avName + '_' + wkName + '_idle_' + d;
                    if (!this.textures.exists(ik)) { this.load.image(ik, base + wkName + '_idle_0.png'); added++; }
                    for (var f = 0; f < 4; f++) {
                        var wtk = 'cls_' + avName + '_' + wkName + '_walk_' + d + '_' + f;
                        if (!this.textures.exists(wtk)) { this.load.image(wtk, base + wkName + '_walk_' + f + '.png'); added++; }
                    }
                    if (!criticalOnly) {
                        for (var a = 0; a < 4; a++) {
                            var ak = 'cls_' + avName + '_' + wkName + '_atk_' + d + '_' + a;
                            if (!this.textures.exists(ak)) { this.load.image(ak, base + wkName + '_attack_' + a + '.png'); added++; }
                        }
                        if (loadSkill) {
                            var skCnt = getClassSkillFrameCount(avName, d);
                            for (var s = 0; s < skCnt; s++) {
                                var skKey = 'cls_sk_' + avName + '_' + d + '_' + s;
                                if (!this.textures.exists(skKey)) { this.load.image(skKey, base + 'skill_' + s + '.png'); added++; }
                            }
                        }
                        var hk = 'cls_' + avName + '_' + wkName + '_hurt_' + d;
                        if (!this.textures.exists(hk)) { this.load.image(hk, base + wkName + '_hurt_0.png'); added++; }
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
                            if (KNIGHT_LEG_MORPHS[app.morph]) {
                                var dkMax = criticalOnly ? 1 : 6;
                                var dkSwBase = 'assets/anim/' + encodeURIComponent('死亡騎士') + '/';
                                for (var dki = 0; dki < dkMax; dki++) {
                                    var dkB = 'mrp_死亡騎士_SW_idle_' + dki;
                                    var dkW = 'mrp_死亡騎士_SW_idle_w_' + dki;
                                    if (!this.textures.exists(dkB)) { this.load.image(dkB, dkSwBase + 'idle_' + dki + '.png'); added++; }
                                    if (!this.textures.exists(dkW)) { this.load.image(dkW, dkSwBase + 'idle_w_' + dki + '.png'); added++; }
                                }
                            }
                            sfxList.forEach(function (sfx) {
                                var frontDef = sfx === 'SW' ? MORPH_FRONT_SW_DEFS[app.morph] : null;
                                var mb = frontDef
                                    ? ('assets/anim/' + encodeURIComponent(frontDef.folder) + '/')
                                    : ('assets/morphanim/' + encodeURIComponent(app.morph + sfx) + '/');
                                var fc = getMorphFrameCounts(app.morph, sfx);
                                var idleLim = criticalOnly ? 1 : fc.idle;
                                for (var fi = 0; fi < idleLim; fi++) {
                                    var k1 = 'mrp_' + app.morph + '_' + sfx + '_idle_' + fi;
                                    if (!this.textures.exists(k1)) { this.load.image(k1, mb + 'idle_' + fi + '.png'); added++; }
                                    if (fc.hasWeapon) {
                                        var kw1 = 'mrp_' + app.morph + '_' + sfx + '_idle_w_' + fi;
                                        if (!this.textures.exists(kw1)) { this.load.image(kw1, mb + 'idle_w_' + fi + '.png'); added++; }
                                    }
                                }
                                if (!criticalOnly) {
                                    for (var fa = 0; fa < fc.atk; fa++) {
                                        var k2 = 'mrp_' + app.morph + '_' + sfx + '_atk_' + fa;
                                        if (!this.textures.exists(k2)) { this.load.image(k2, mb + 'attack_' + fa + '.png'); added++; }
                                        if (fc.hasWeapon) {
                                            var kw2 = 'mrp_' + app.morph + '_' + sfx + '_atk_w_' + fa;
                                            if (!this.textures.exists(kw2)) { this.load.image(kw2, mb + 'attack_w_' + fa + '.png'); added++; }
                                        }
                                    }
                                    for (var fs = 0; fs < fc.skill; fs++) {
                                        var ksk = 'mrp_' + app.morph + '_' + sfx + '_sk_' + fs;
                                        if (!this.textures.exists(ksk)) { this.load.image(ksk, mb + 'skill_' + fs + '.png'); added++; }
                                        if (fc.hasSkillWeapon) {
                                            var kws = 'mrp_' + app.morph + '_' + sfx + '_sk_w_' + fs;
                                            if (!this.textures.exists(kws)) { this.load.image(kws, mb + 'skill_w_' + fs + '.png'); added++; }
                                        }
                                    }
                                    var kh = 'mrp_' + app.morph + '_' + sfx + '_hurt_0';
                                    if (!this.textures.exists(kh)) { this.load.image(kh, mb + 'hurt_0.png'); added++; }
                                    if (fc.hasWeapon) {
                                        var kwh = 'mrp_' + app.morph + '_' + sfx + '_hurt_w_0';
                                        if (!this.textures.exists(kwh)) { this.load.image(kwh, mb + 'hurt_w_0.png'); added++; }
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
                if (this._dkSetCache) this._dkSetCache.clear();
                if (this._flameFrontCache) this._flameFrontCache.clear();
                if (this._boundsCache) this._boundsCache.clear();
                if (this._baseAnchorCache) this._baseAnchorCache.clear();
                var selfScene = this;
                if (engine && engine.state && Array.isArray(engine.state.mobs)) {
                    engine.state.mobs.forEach(function (m) {
                        var vis = selfScene.mobVisuals.get(m.uid);
                        if (!vis || !vis.sprite || vis.sprite.setTexture) return;
                        var def8 = ANIM_8DIR_DEFS[m.name];
                        var initMobKey = 'mob_' + m.name + '_idle_0';
                        if (def8) {
                            var a8k = 'a8_' + def8.folder + '_d' + (m.dir8 != null ? m.dir8 : 5) + '_idle_0';
                            if (selfScene.textures.exists(a8k)) initMobKey = a8k;
                        }
                        var texKey = (ui.quality === 'hd' && selfScene.textures.exists('hd_mob_' + m.name)) ? ('hd_mob_' + m.name) : initMobKey;
                        if (selfScene.textures.exists(texKey)) {
                            var oldSp = vis.sprite;
                            vis.sprite = selfScene.add.image(oldSp.x || 0, oldSp.y || 0, texKey);
                            try { oldSp.destroy(); } catch (e) {}
                        }
                    });
                }
                if (this.playerSprite && !this.playerSprite.setTexture) {
                    var initKey = null;
                    if (ui.appearance && ui.appearance.morph) {
                        initKey = this.textures.exists('mrp_' + ui.appearance.morph + '_SW_idle_0')
                            ? ('mrp_' + ui.appearance.morph + '_SW_idle_0')
                            : (this.textures.exists('mrp_' + ui.appearance.morph + '__idle_0') ? ('mrp_' + ui.appearance.morph + '__idle_0') : null);
                    } else {
                        var ck = 'cls_' + ui.appearance.avatar + '_' + ui.appearance.wpnKey + '_idle_' + engine.player.dir8;
                        if (this.textures.exists(ck)) initKey = ck;
                    }
                    if (initKey) {
                        var oldP = this.playerSprite;
                        this.playerSprite = this.add.image(oldP.x || 0, oldP.y || 0, initKey);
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
                if (!this.textures.exists(initKey)) return;
                var img = this.add.image(wx, wy, initKey)
                    .setOrigin(opts.ox != null ? opts.ox : 0.5, opts.oy != null ? opts.oy : 0.65)
                    .setScale(opts.scale || 1.0)
                    .setDepth(opts.depth || 506000);
                if (opts.addBlend !== false) img.setBlendMode(PhaserLib.BlendModes.ADD);
                this.spriteFxList.push({
                    img: img,
                    prefix: prefix,
                    fixedKey: opts.fixedKey || null,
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
                    if (tk && this.textures && this.textures.exists(tk)) {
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
                if (!this.textures || !this.textures.exists(bodyKey) || !this.textures.exists(wpnKey)) return false;
                if (!this._wpnAlignCache) this._wpnAlignCache = new Map();
                var ck = bodyKey + '|' + wpnKey;
                if (this._wpnAlignCache.has(ck)) return this._wpnAlignCache.get(ck);
                var okAlign = true;
                try {
                    var bIm = this.textures.get(bodyKey).getSourceImage();
                    var wIm = this.textures.get(wpnKey).getSourceImage();
                    if (bIm && wIm && bIm.width === wIm.width && bIm.height === wIm.height) {
                        if (!this._probeCanvas) this._probeCanvas = document.createElement('canvas');
                        this._probeCanvas.width = bIm.width;
                        this._probeCanvas.height = bIm.height;
                        var ctx = this._probeCanvas.getContext('2d', { willReadFrequently: true });
                        ctx.clearRect(0, 0, bIm.width, bIm.height);
                        ctx.drawImage(bIm, 0, 0);
                        var bd = ctx.getImageData(0, 0, bIm.width, bIm.height).data;
                        ctx.clearRect(0, 0, wIm.width, wIm.height);
                        ctx.drawImage(wIm, 0, 0);
                        var wd = ctx.getImageData(0, 0, wIm.width, wIm.height).data;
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

            // 共用工具：由 Phaser 紋理安全讀取離屏像素資料（供骨骼合成與怪物動態產生使用）
            _readTexPixels: function (key) {
                if (!this.textures || !this.textures.exists(key)) return null;
                var tex = this.textures.get(key);
                var im = tex && tex.getSourceImage ? tex.getSourceImage() : null;
                if (!im || !im.width || !im.height) return null;
                if (!this._probeCanvas) this._probeCanvas = document.createElement('canvas');
                this._probeCanvas.width = im.width;
                this._probeCanvas.height = im.height;
                var pctx = this._probeCanvas.getContext('2d', { willReadFrequently: true });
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

            // v1.2.0 烈焰的死亡騎士正面 (SW) 100% 原型無裁切重繪（金白高光甲＋金冠尖刺＋冷銀劍，保護完整雙手雙腿）
            getOrBuildFlameDkFrontIdle: function (frameIdx) {
                if (!this.textures) return null;
                var idx = ((frameIdx | 0) % 6 + 6) % 6;
                var swBodyKey = this.textures.exists('mrp_死亡騎士_SW_idle_' + idx) ? ('mrp_死亡騎士_SW_idle_' + idx) : 'mrp_死亡騎士_SW_idle_0';
                if (!this.textures.exists(swBodyKey)) return null;
                var swWpnKey = this.textures.exists('mrp_死亡騎士_SW_idle_w_' + idx) ? ('mrp_死亡騎士_SW_idle_w_' + idx) : 'mrp_死亡騎士_SW_idle_w_0';
                if (!this._flameFrontCache) this._flameFrontCache = new Map();
                var ck = swBodyKey + '|' + (this.textures.exists(swWpnKey) ? swWpnKey : 'none');
                if (this._flameFrontCache.has(ck)) return this._flameFrontCache.get(ck);

                var dkBody = this._readTexPixels(swBodyKey);
                if (!dkBody) return null;
                var dkWpn = this.textures.exists(swWpnKey) ? this._readTexPixels(swWpnKey) : null;
                var crownSrc = this.textures.exists('mrp_烈焰的死亡騎士_2_idle_0') ? this._readTexPixels('mrp_烈焰的死亡騎士_2_idle_0') : null;
                var W = dkBody.w, H = dkBody.h;
                var bnd = this._computePixelBounds(dkBody, true);
                var crownBnd = crownSrc ? this._computePixelBounds(crownSrc, true) : null;

                var ctxF = this._probeCanvas.getContext('2d');
                var bImg = ctxF.createImageData(W, H);
                var bOut = bImg.data;
                for (var y = 0; y < H; y++) {
                    var isHead = bnd && (y < bnd.minY + 14);
                    for (var x = 0; x < W; x++) {
                        var i = (y * W + x) * 4;
                        var a = dkBody.data[i + 3];
                        if (a <= 0) continue;
                        var r = dkBody.data[i], g = dkBody.data[i + 1], b = dkBody.data[i + 2];
                        var lum = r * 0.299 + g * 0.587 + b * 0.114;
                        if (isHead && lum > 155) {
                            bOut[i] = Math.min(255, r + 8); bOut[i + 1] = Math.min(255, g + 5); bOut[i + 2] = Math.max(0, b - 4);
                        } else if (lum > 180) {
                            bOut[i] = Math.min(255, Math.round(lum + 14)); bOut[i + 1] = Math.min(255, Math.round(lum + 6)); bOut[i + 2] = Math.max(0, Math.round(lum - 16));
                        } else if (lum > 95) {
                            bOut[i] = Math.min(255, Math.round(lum * 1.18)); bOut[i + 1] = Math.round(lum * 0.96); bOut[i + 2] = Math.round(lum * 0.62);
                        } else {
                            bOut[i] = Math.round(r * 1.12); bOut[i + 1] = Math.round(g * 0.94); bOut[i + 2] = Math.round(b * 0.68);
                        }
                        bOut[i + 3] = a;
                    }
                }
                if (bnd && crownSrc && crownBnd) {
                    var hSum = 0, hCnt = 0;
                    for (var hy = bnd.minY; hy <= bnd.minY + 12; hy++) {
                        for (var hx = bnd.minX; hx <= bnd.maxX; hx++) {
                            if (dkBody.data[(hy * W + hx) * 4 + 3] > 35) { hSum += hx; hCnt++; }
                        }
                    }
                    var headCx = hCnt ? Math.round(hSum / hCnt) : bnd.cx;
                    for (var cy = crownBnd.minY; cy <= crownBnd.minY + 11; cy++) {
                        for (var cx = crownBnd.minX; cx <= crownBnd.maxX; cx++) {
                            var ci = (cy * crownSrc.w + cx) * 4;
                            var ca = crownSrc.data[ci + 3];
                            if (ca <= 35) continue;
                            var cdx = cx - crownBnd.cx;
                            if (Math.abs(cdx) > 6) continue;
                            var dx = headCx + cdx;
                            var dy = (bnd.minY - 2) + (cy - crownBnd.minY);
                            if (dx < 0 || dx >= W || dy < 0 || dy >= H) continue;
                            var di = (dy * W + dx) * 4;
                            bOut[di] = crownSrc.data[ci]; bOut[di + 1] = crownSrc.data[ci + 1]; bOut[di + 2] = crownSrc.data[ci + 2]; bOut[di + 3] = ca;
                        }
                    }
                }

                var bCan = document.createElement('canvas'); bCan.width = W; bCan.height = H;
                bCan.getContext('2d').putImageData(bImg, 0, 0);
                var bTexKey = 'fdk_sw_idle_' + idx;
                if (this.textures.exists(bTexKey)) this.textures.remove(bTexKey);
                this.textures.addCanvas(bTexKey, bCan);

                var wTexKey = null;
                if (dkWpn) {
                    var wImg = ctxF.createImageData(W, H);
                    var wOut = wImg.data;
                    for (var wi = 0; wi < dkWpn.data.length; wi += 4) {
                        var wa = dkWpn.data[wi + 3];
                        if (wa <= 0) continue;
                        var wl = Math.min(255, Math.round(dkWpn.data[wi] * 0.98));
                        wOut[wi] = wl; wOut[wi + 1] = wl; wOut[wi + 2] = Math.min(255, wl + 12); wOut[wi + 3] = wa;
                    }
                    var wCan = document.createElement('canvas'); wCan.width = W; wCan.height = H;
                    wCan.getContext('2d').putImageData(wImg, 0, 0);
                    wTexKey = 'fdk_sw_idle_w_' + idx;
                    if (this.textures.exists(wTexKey)) this.textures.remove(wTexKey);
                    this.textures.addCanvas(wTexKey, wCan);
                }

                var fRes = { bodyKey: bTexKey, wpnKey: wTexKey };
                this._flameFrontCache.set(ck, fRes);
                return fRes;
            },

            // v1.2.0 經典 Lv52 死亡騎士／烈焰死騎／真死騎 100% 原廠上半身雙手與武器＋Flood Fill 過中線步態合成器
            getOrBuildAuthenticDkWalk: function (morphName, sfx) {
                if (!this.textures) return null;
                var isDkClassic = (morphName === '死亡騎士' || morphName === '烈焰的死亡騎士' || morphName === '真死亡騎士 冥皇丹特斯');
                if (!isDkClassic) return null;
                if (!this._dkSetCache) this._dkSetCache = new Map();
                var cacheKey = morphName + ':sfx:' + sfx;
                if (this._dkSetCache.has(cacheKey)) return this._dkSetCache.get(cacheKey);

                var isFlame = (morphName === '烈焰的死亡騎士');
                var isSw = (sfx === 'SW');
                var baseBodyKey, baseWpnKey;
                if (isFlame && isSw) {
                    var fIdle = this.getOrBuildFlameDkFrontIdle(0);
                    if (!fIdle) return null;
                    baseBodyKey = fIdle.bodyKey;
                    baseWpnKey = fIdle.wpnKey;
                } else {
                    baseBodyKey = 'mrp_' + morphName + '_' + sfx + '_idle_0';
                    baseWpnKey = 'mrp_' + morphName + '_' + sfx + '_idle_w_0';
                }
                if (!this.textures.exists(baseBodyKey)) return null;

                var baseBody = this._readTexPixels(baseBodyKey);
                var bnd = baseBody ? this._computePixelBounds(baseBody, true) : null;
                if (!bnd) return null;
                var mfc = getMorphFrameCounts(morphName, sfx);
                var hasWpnTex = ((isFlame && isSw) || mfc.hasWeapon) && baseWpnKey && this.textures.exists(baseWpnKey)
                    && (isFlame && isSw ? true : this.isWeaponTexAligned(baseBodyKey, baseWpnKey));
                var baseWpn = hasWpnTex ? this._readTexPixels(baseWpnKey) : null;

                var W = baseBody.w, H = baseBody.h;
                var hipY = bnd.minY + Math.round(bnd.visH * (isSw ? 0.51 : 0.55));
                var uSumX = 0, uCnt = 0;
                for (var uy = bnd.minY; uy <= hipY; uy++) {
                    for (var ux = bnd.minX; ux <= bnd.maxX; ux++) {
                        var ui0 = (uy * W + ux) * 4;
                        if (baseBody.data[ui0 + 3] > 28 && (baseBody.data[ui0] + baseBody.data[ui0 + 1] + baseBody.data[ui0 + 2]) >= 36) {
                            uSumX += ux; uCnt++;
                        }
                    }
                }
                var bodyCx = uCnt ? Math.round(uSumX / uCnt) : bnd.cx;

                var legMask = new Uint8Array(W * H);
                var floodLeg = function (seedCheck, stepCheck, maskVal) {
                    var q = [];
                    for (var y = hipY; y <= bnd.maxY; y++) {
                        for (var x = bnd.minX; x <= bnd.maxX; x++) {
                            var idx = y * W + x;
                            if (legMask[idx] !== 0 || baseBody.data[idx * 4 + 3] <= 22) continue;
                            if (seedCheck(x, y)) {
                                legMask[idx] = maskVal;
                                q.push(idx);
                            }
                        }
                    }
                    for (var qi = 0; qi < q.length; qi++) {
                        var cur = q[qi], cy = Math.floor(cur / W), cx = cur % W;
                        for (var dy = -1; dy <= 1; dy++) {
                            for (var dx = -1; dx <= 1; dx++) {
                                if (!dx && !dy) continue;
                                var nx = cx + dx, ny = cy + dy;
                                if (nx < bnd.minX || nx > bnd.maxX || ny < hipY || ny > bnd.maxY) continue;
                                var nIdx = ny * W + nx;
                                if (legMask[nIdx] !== 0 || baseBody.data[nIdx * 4 + 3] <= 22) continue;
                                if (!stepCheck(nx, ny)) continue;
                                legMask[nIdx] = maskVal;
                                q.push(nIdx);
                            }
                        }
                    }
                };

                if (isSw) {
                    floodLeg(
                        function (x, y) { return y >= bnd.maxY - 6 && x < bodyCx - 4; },
                        function (x, y) { return x <= bodyCx - 3 && !(y <= bnd.maxY - 14 && x < bodyCx - 16); },
                        1
                    );
                    floodLeg(
                        function (x, y) { return y >= bnd.maxY - 5 && x > bodyCx + 2; },
                        function (x, y) { return x >= bodyCx + 2 && !(y <= bnd.maxY - 12 && x < bodyCx + 9); },
                        2
                    );
                } else if (sfx === '2') {
                    floodLeg(
                        function (x, y) { return y >= bnd.maxY - 6 && x < bodyCx - 4; },
                        function (x, y) { return x <= bodyCx - 4 && !(isFlame && x < bodyCx - 13 && y <= hipY + 9); },
                        1
                    );
                    floodLeg(
                        function (x, y) { return y >= bnd.maxY - 6 && x > bodyCx + 4; },
                        function (x, y) { return x >= bodyCx + 4 && !(isFlame && x > bodyCx + 12 && y <= hipY + 12); },
                        2
                    );
                } else if (sfx === 'F') {
                    floodLeg(
                        function (x, y) { return y >= hipY + 3 && y <= bnd.maxY - 10 && x <= bodyCx - 3 && x >= bodyCx - 12; },
                        function (x) { return x <= bodyCx - 3 && x >= bodyCx - 12; },
                        1
                    );
                    floodLeg(
                        function (x, y) { return y >= bnd.maxY - 6 && x >= bodyCx - 2; },
                        function (x) { return x >= bodyCx - 2; },
                        2
                    );
                } else {
                    var isFdkBlade = function (x, y) {
                        if (!isFlame || x < bodyCx + 2 || y >= bnd.maxY - 8) return false;
                        var ii = (y * W + x) * 4;
                        var rr = baseBody.data[ii], gg = baseBody.data[ii + 1], bb = baseBody.data[ii + 2];
                        return Math.max(rr, gg, bb) > 190 && Math.abs(rr - bb) < 32;
                    };
                    floodLeg(
                        function (x, y) { return y >= bnd.maxY - 6 && x <= bodyCx + 2 && x >= bodyCx - 12; },
                        function (x, y) { return x <= bodyCx + 2 && !(y <= hipY + 10 && x < bodyCx - 10) && !isFdkBlade(x, y); },
                        1
                    );
                    floodLeg(
                        function (x, y) { return y >= hipY + 3 && y <= bnd.maxY - 11 && x >= bodyCx + 3 && x <= bodyCx + 9 && !isFdkBlade(x, y); },
                        function (x, y) { return x >= bodyCx + 3 && x <= bodyCx + 10 && !isFdkBlade(x, y); },
                        2
                    );
                }

                var extractLeg = function (maskVal) {
                    var rows = [];
                    var minLy = bnd.maxY, maxLy = hipY, pxTotal = 0;
                    for (var y = hipY; y <= bnd.maxY; y++) {
                        var sumX = 0, cnt = 0, rawPx = [];
                        for (var x = bnd.minX; x <= bnd.maxX; x++) {
                            var idx = y * W + x;
                            if (legMask[idx] !== maskVal) continue;
                            var a = baseBody.data[idx * 4 + 3];
                            if (a <= 20) continue;
                            sumX += x; cnt++; pxTotal++;
                            rawPx.push({ x: x, r: baseBody.data[idx * 4], g: baseBody.data[idx * 4 + 1], b: baseBody.data[idx * 4 + 2], a: a });
                        }
                        if (cnt > 0) {
                            if (y < minLy) minLy = y;
                            if (y > maxLy) maxLy = y;
                            var rowCx = sumX / cnt;
                            var px = [];
                            for (var k = 0; k < rawPx.length; k++) {
                                px.push({ dv: rawPx[k].x - rowCx, r: rawPx[k].r, g: rawPx[k].g, b: rawPx[k].b, a: rawPx[k].a });
                            }
                            rows.push({ y: y, px: px });
                        }
                    }
                    var spanY = Math.max(8, maxLy - minLy);
                    var outRows = [];
                    for (var ri = 0; ri < rows.length; ri++) {
                        outRows.push({ u: (rows[ri].y - minLy) / spanY, px: rows[ri].px });
                    }
                    return { pxTotal: pxTotal, hipY: minLy, rows: outRows };
                };

                var leftLeg = extractLeg(1);
                var rightLeg = extractLeg(2);
                if (rightLeg.pxTotal < 65 && leftLeg.pxTotal >= 65) rightLeg = leftLeg;
                else if (leftLeg.pxTotal < 65 && rightLeg.pxTotal >= 65) leftLeg = rightLeg;
                if (!leftLeg.rows.length || !rightLeg.rows.length) return null;

                var sampleRow = function (leg, u) {
                    var uc = Math.max(0, Math.min(1, u));
                    var best = leg.rows[0], bestD = Math.abs(leg.rows[0].u - uc);
                    for (var i = 1; i < leg.rows.length; i++) {
                        var dd = Math.abs(leg.rows[i].u - uc);
                        if (dd < bestD) { bestD = dd; best = leg.rows[i]; }
                    }
                    return best.px;
                };

                var dirVec = isSw
                    ? { x: -0.94, y: 0.34, hipOffL: -3.6, hipOffR: 3.6, stride: 9.8 }
                    : (sfx === '2'
                        ? { x: -0.88, y: -0.32, hipOffL: -3.8, hipOffR: 3.8, stride: 7.4 }
                        : (sfx === 'F'
                            ? { x: 0.08, y: -0.58, hipOffL: -4.0, hipOffR: 4.0, stride: 8.2 }
                            : { x: 0.88, y: -0.32, hipOffL: -3.6, hipOffR: 3.6, stride: 8.6 }));

                var baseFootY = bnd.maxY - 1;
                var states = [
                    { lAdv:  1.0,  lLift: 0.0,  rAdv: -1.0,  rLift: 0.14, lFront: true,  bobY:  0, lean: 1.4, wpnX: -1, wpnY:  0, capeExt: 2.0 },
                    { lAdv: -0.10, lLift: 0.0,  rAdv:  0.16, rLift: 0.94, lFront: false, bobY: -1, lean: 0.9, wpnX:  0, wpnY: -1, capeExt: 0.8 },
                    { lAdv: -1.0,  lLift: 0.14, rAdv:  1.0,  rLift: 0.0,  lFront: false, bobY:  0, lean: 1.4, wpnX:  1, wpnY:  0, capeExt: 1.6 },
                    { lAdv:  0.16, lLift: 0.94, rAdv: -0.10, rLift: 0.0,  lFront: true,  bobY: -1, lean: 0.9, wpnX:  0, wpnY: -1, capeExt: 0.6 }
                ];

                var putP = function (buf, x, y, r, g, b, a) {
                    var ix = Math.round(x), iy = Math.round(y);
                    if (ix < 0 || ix >= W || iy < 0 || iy >= H || a <= 0) return;
                    var idx = (iy * W + ix) * 4;
                    if (a >= 254) { buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = 255; return; }
                    var sa = a / 255, da = buf[idx + 3] / 255, oa = sa + da * (1 - sa);
                    if (oa <= 0) return;
                    buf[idx] = Math.round((r * sa + buf[idx] * da * (1 - sa)) / oa);
                    buf[idx + 1] = Math.round((g * sa + buf[idx + 1] * da * (1 - sa)) / oa);
                    buf[idx + 2] = Math.round((b * sa + buf[idx + 2] * da * (1 - sa)) / oa);
                    buf[idx + 3] = Math.round(oa * 255);
                };

                var walkCenterX = isSw ? (bodyCx - 0.5) : bodyCx;
                var ctxW = this._probeCanvas.getContext('2d');
                var walkFrames = [], walkWpnFrames = [];

                for (var fi = 0; fi < 4; fi++) {
                    var st = states[fi];
                    var bImg = ctxW.createImageData(W, H);
                    var bOut = bImg.data;

                    var drawOneLeg = function (leg, hipOffX, adv, lift, shade) {
                        var hx = walkCenterX + hipOffX + st.lean * dirVec.x * 0.4;
                        var hy = leg.hipY + st.bobY;
                        var fx = walkCenterX + hipOffX * 0.45 + adv * dirVec.stride * dirVec.x + (lift * 1.1 * dirVec.x);
                        var fy = Math.min(bnd.maxY, baseFootY + adv * dirVec.stride * 0.30 * dirVec.y - lift * 5.2);
                        var mx = (hx + fx) * 0.5, my = (hy + fy) * 0.5;
                        var kx = mx + (lift * 3.8 + (adv > 0 ? 1.4 : 0.4)) * dirVec.x;
                        var ky = my - lift * 2.2 - 0.5;

                        var steps = 46;
                        for (var s = 0; s <= steps; s++) {
                            var u = s / steps, px, py;
                            if (u < 0.48) {
                                var t1 = u / 0.48;
                                px = hx + (kx - hx) * t1; py = hy + (ky - hy) * t1;
                            } else {
                                var t2 = (u - 0.48) / 0.52;
                                px = kx + (fx - kx) * t2; py = ky + (fy - ky) * t2;
                            }
                            var rowPx = sampleRow(leg, u);
                            for (var rpi = 0; rpi < rowPx.length; rpi++) {
                                var rp = rowPx[rpi];
                                var pr = Math.round(rp.r * shade), pg = Math.round(rp.g * shade), pb = Math.round(rp.b * shade);
                                putP(bOut, px + rp.dv, py, pr, pg, pb, rp.a);
                                putP(bOut, px + rp.dv, py + 0.5, pr, pg, pb, Math.round(rp.a * 0.65));
                            }
                        }
                    };

                    if (st.lFront) {
                        drawOneLeg(rightLeg, dirVec.hipOffR, st.rAdv, st.rLift, 0.80);
                        drawOneLeg(leftLeg, dirVec.hipOffL, st.lAdv, st.lLift, 1.0);
                    } else {
                        drawOneLeg(leftLeg, dirVec.hipOffL, st.lAdv, st.lLift, 0.80);
                        drawOneLeg(rightLeg, dirVec.hipOffR, st.rAdv, st.rLift, 1.0);
                    }

                    var leanX = st.lean * dirVec.x;
                    for (var y = bnd.minY; y <= bnd.maxY; y++) {
                        for (var x = bnd.minX; x <= bnd.maxX; x++) {
                            var idx = y * W + x;
                            if (legMask[idx] !== 0) continue;
                            var pi = idx * 4;
                            var a = baseBody.data[pi + 3];
                            if (a <= 20) continue;
                            var dx = x + leanX, dy = y + st.bobY;
                            if (y > hipY + 1 && Math.abs(x - bodyCx) <= 5) {
                                if (y > hipY + 12) dy -= 1.5;
                                dx += (st.lFront ? -0.6 : 0.6);
                            }
                            if (isSw && x > bodyCx + 9 && y >= hipY - 9 && y <= hipY + 3) {
                                var cFrac = (x - (bodyCx + 9)) / Math.max(1, bnd.maxX - (bodyCx + 9));
                                dx += st.capeExt * cFrac;
                            }
                            putP(bOut, dx, dy, baseBody.data[pi], baseBody.data[pi + 1], baseBody.data[pi + 2], a);
                        }
                    }

                    var bCan = document.createElement('canvas'); bCan.width = W; bCan.height = H;
                    bCan.getContext('2d').putImageData(bImg, 0, 0);
                    var wk = 'dkv120_' + morphName + '_' + sfx + '_' + fi;
                    if (this.textures.exists(wk)) this.textures.remove(wk);
                    this.textures.addCanvas(wk, bCan);
                    walkFrames.push(wk);

                    if (baseWpn) {
                        var wImg = ctxW.createImageData(W, H);
                        var wOut = wImg.data;
                        var wxShift = Math.round(leanX + st.wpnX);
                        var wyShift = st.bobY + st.wpnY;
                        for (var wy = 0; wy < H; wy++) {
                            for (var wx = 0; wx < W; wx++) {
                                var si = (wy * W + wx) * 4;
                                var wa = baseWpn.data[si + 3];
                                if (wa <= 4) continue;
                                var wdx = wx + wxShift, wdy = wy + wyShift;
                                if (wdx < 0 || wdx >= W || wdy < 0 || wdy >= H) continue;
                                var wdi = (wdy * W + wdx) * 4;
                                wOut[wdi] = baseWpn.data[si];
                                wOut[wdi + 1] = baseWpn.data[si + 1];
                                wOut[wdi + 2] = baseWpn.data[si + 2];
                                wOut[wdi + 3] = wa;
                            }
                        }
                        var wCan = document.createElement('canvas'); wCan.width = W; wCan.height = H;
                        wCan.getContext('2d').putImageData(wImg, 0, 0);
                        var gwk = 'dkv120_w_' + morphName + '_' + sfx + '_' + fi;
                        if (this.textures.exists(gwk)) this.textures.remove(gwk);
                        this.textures.addCanvas(gwk, wCan);
                        walkWpnFrames.push(gwk);
                    }
                }

                var baseMet = this.getTextureMetrics(baseBodyKey);
                var pack = {
                    frames: walkFrames,
                    wpnFrames: walkWpnFrames,
                    ox: baseMet ? (baseMet.footOriginX != null ? baseMet.footOriginX : baseMet.originX) : 0.5,
                    oy: baseMet ? baseMet.originY : 0.85,
                    visH: bnd.visH
                };
                this._dkSetCache.set(cacheKey, pack);
                return pack;
            },

            // v1.1.0 無行走幀怪物／變身通用邁步合成器（高崙沉重踏步擺臂 / 夏洛伯 8 連通蜘蛛腳交替爬行 / 雙足怪過中線跨步）
            getOrBuildMonsterWalk: function (cacheId, baseTexKey, kind) {
                if (!this.textures || !this.textures.exists(baseTexKey)) return null;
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
                this._dkSetCache = new Map();
                this._flameFrontCache = new Map();
                this._mobWalkCache = new Map();
                this._wpnAlignCache = new Map();
                this._probeCanvas = null;
                this.cameras.main.setBackgroundColor('#090f1d');

                // 建立 64x32 徑向漸層柔和半透明落地影貼圖（絕無硬邊框、絕無光環）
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

                this.groundImgClassic = null;
                this.groundImgHd = null;
                this.occluders = [];
                this.propInstances = [];
                this.propObjs = [];
                this.spriteFxList = [];

                this.bakeGroundLayers();
                this.buildProps();

                this.overlayGfx = this.add.graphics().setDepth(500000);
                this.vfxGfx = this.add.graphics().setDepth(505000);
                this.debugGfx = this.add.graphics().setDepth(510000);
                this.clickMarker = null;
                this.activeVfx = [];

                this.playerShadow = this.add.image(0, 0, 'soft_ground_shadow').setScale(0.62, 0.54);
                var initClsKey = 'cls_' + ui.appearance.avatar + '_' + ui.appearance.wpnKey + '_idle_4';
                var initMorphKey = ui.appearance.morph ? ('mrp_' + ui.appearance.morph + '_SW_idle_0') : null;
                var initTex = (ui.quality === 'hd' && !ui.appearance.morph && this.textures.exists('hd_actor_royal')) ? 'hd_actor_royal'
                    : (initMorphKey && this.textures.exists(initMorphKey) ? initMorphKey
                        : (this.textures.exists(initClsKey) ? initClsKey : '__DEFAULT'));
                this.playerSprite = this.add.image(0, 0, initTex);
                this.playerWeaponSprite = this.add.image(0, 0, initTex || '__DEFAULT')
                    .setBlendMode(PhaserLib.BlendModes.ADD)
                    .setVisible(false);
                this.playerLabel = this.add.text(0, 0, ui.appearance.morph ? ('🔥 ' + ui.appearance.morph) : ('👑 ' + ui.appearance.avatar), {
                    font: 'bold 12px system-ui, sans-serif',
                    color: '#fde68a',
                    stroke: '#020617',
                    strokeThickness: 3
                }).setOrigin(0.5, 1);

                this.mobVisuals = new Map();
                this.targetArrow = this.add.triangle(0, 0, -7, -11, 7, -11, 0, 0, 0xef4444)
                    .setStrokeStyle(1.5, 0xfef08a, 1)
                    .setDepth(485000)
                    .setVisible(false);
                this.rebuildMobVisuals();
                this.applyQualityVisuals(ui.quality);

                this.syncPlayerVisual(0, 1);
                var pPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                this.cameras.main.centerOn(pPos.x, pPos.y);
                this.cameras.main.setZoom(ui.zoom);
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
                    NUM1: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_ONE, NUM2: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_TWO,
                    NUM3: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_THREE, NUM4: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_FOUR,
                    NUM5: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_FIVE, NUM6: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_SIX,
                    NUM7: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_SEVEN, NUM8: PhaserLib.Input.Keyboard.KeyCodes.NUMPAD_EIGHT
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
                        if (mr && mr.autoCombatDisabled) showToast('🛑 已切換為手動移動', '#fbbf24');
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

                this.input.on('wheel', function (pointer, gameObjects, deltaX, deltaY) {
                    var next = ui.zoom + (deltaY > 0 ? -0.12 : 0.12);
                    ui.zoom = Math.max(0.55, Math.min(2.2, +next.toFixed(2)));
                    self.cameras.main.setZoom(ui.zoom);
                    var btn = hudLayer.querySelector('#rpg-btn-reset-cam');
                    if (btn) btn.textContent = '鏡頭 ' + ui.zoom.toFixed(1) + 'x';
                });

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
                setTimeout(function () {
                    if (self && self.scheduleDeferredAssets) self.scheduleDeferredAssets();
                }, 60);
            },

            scheduleDeferredAssets: function () {
                if (!this.load || !ui.ready) return;
                var added = 0;
                added += this.queueAppearanceAssets(ui.appearance, { criticalOnly: false });
                added += this.queueMapMonsters(mapData, { criticalOnly: false });
                added += this.queueSpellFxAssets();
                if (ui.quality === 'hd') added += this.queueHdActorAssets();
                if (added > 0) this._kickLoader();
            },

            rebuildMapScene: function () {
                this.queueMapMonsters(mapData, { criticalOnly: true });
                this._kickLoader();
                var selfScene = this;
                setTimeout(function () {
                    if (selfScene && selfScene.queueMapMonsters) {
                        var added = selfScene.queueMapMonsters(mapData, { criticalOnly: false });
                        if (added > 0) selfScene._kickLoader();
                    }
                }, 80);
                this.bakeGroundLayers();
                this.buildProps();
                this.rebuildMobVisuals();
                this.applyQualityVisuals(ui.quality);
                this.activeVfx = [];
                this.clickMarker = null;
                ui.prevGridU = null;
                ui.prevGridV = null;
                this.syncPlayerVisual(0, 1);
                var pPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                this.cameras.main.centerOn(pPos.x, pPos.y);
            },

            bakeGroundLayers: function () {
                if (this.groundImgClassic) { this.groundImgClassic.destroy(); this.groundImgClassic = null; }
                if (this.groundImgHd) { this.groundImgHd.destroy(); this.groundImgHd = null; }

                var mapPxW = Math.ceil((mapData.width + mapData.height) * (W / 2) + W);
                var mapPxH = Math.ceil((mapData.width + mapData.height) * (H / 2) + H);
                var padX = mapData.height * (W / 2) + W / 2;
                var padY = H / 2;
                var G = maps.GROUND;
                var isDungeon = mapData.theme === 'dungeon';

                // 1. Classic baked ground
                var keyC = 'iso_ground_classic_' + mapData.sceneId;
                if (this.textures.exists(keyC)) this.textures.remove(keyC);
                var cTex = this.textures.createCanvas(keyC, mapPxW, mapPxH);
                var ctx = cTex.getContext();
                for (var u = 0; u < mapData.width; u++) {
                    for (var v = 0; v < mapData.height; v++) {
                        var center = iso.gridToWorld(u + 0.5, v + 0.5, padX, padY);
                        var gt = mapData.getGround(u, v);
                        var checker = (u + v) % 2 === 0;
                        var fill = isDungeon ? (checker ? '#2d2926' : '#26221f') : (checker ? '#1e3a28' : '#1a3323');
                        var stroke = isDungeon ? 'rgba(92,83,74,0.42)' : 'rgba(38,75,51,0.45)';
                        if (gt === G.ROAD) { fill = isDungeon ? (checker ? '#443e37' : '#3d3730') : (checker ? '#57534e' : '#4e4a46'); stroke = 'rgba(107,101,95,0.45)'; }
                        else if (gt === G.SAFE) { fill = isDungeon ? (checker ? '#3b3328' : '#332b22') : (checker ? '#2d4a3e' : '#264136'); stroke = 'rgba(217,119,6,0.55)'; }
                        else if (gt === G.WATER) { fill = checker ? '#0c4a6e' : '#0a3f5e'; stroke = 'rgba(2,132,199,0.5)'; }
                        else if (gt === G.STONE) { fill = isDungeon ? (checker ? '#2f2b27' : '#292522') : (checker ? '#334155' : '#293548'); stroke = isDungeon ? 'rgba(92,83,74,0.45)' : 'rgba(71,85,105,0.5)'; }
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

                // 2. HD baked ground（忠實原版高清化無縫草地／村道／海岸水面／地監扇形石板）
                var hasHdGrass = this.textures.exists('hd_tile_grass');
                var hasHdCobble = this.textures.exists('hd_tile_cobble');
                var hasHdWater = this.textures.exists('hd_tile_water');
                var hasHdDungeon = this.textures.exists('hd_tile_dungeon_floor');
                if (hasHdGrass || hasHdCobble || hasHdDungeon) {
                    var keyH = 'iso_ground_hd_' + mapData.sceneId;
                    if (this.textures.exists(keyH)) this.textures.remove(keyH);
                    var hTex = this.textures.createCanvas(keyH, mapPxW, mapPxH);
                    var hctx = hTex.getContext();
                    var patGrass = hasHdGrass ? hctx.createPattern(this.textures.get('hd_tile_grass').getSourceImage(), 'repeat') : null;
                    var patCobble = hasHdCobble ? hctx.createPattern(this.textures.get('hd_tile_cobble').getSourceImage(), 'repeat') : null;
                    var patWater = hasHdWater ? hctx.createPattern(this.textures.get('hd_tile_water').getSourceImage(), 'repeat') : null;
                    var patDungeon = hasHdDungeon ? hctx.createPattern(this.textures.get('hd_tile_dungeon_floor').getSourceImage(), 'repeat') : null;

                    for (var hu = 0; hu < mapData.width; hu++) {
                        for (var hv = 0; hv < mapData.height; hv++) {
                            var hc = iso.gridToWorld(hu + 0.5, hv + 0.5, padX, padY);
                            var hgt = mapData.getGround(hu, hv);
                            hctx.beginPath();
                            hctx.moveTo(hc.x, hc.y - H / 2); hctx.lineTo(hc.x + W / 2, hc.y);
                            hctx.lineTo(hc.x, hc.y + H / 2); hctx.lineTo(hc.x - W / 2, hc.y);
                            hctx.closePath();

                            if (hgt === G.WATER) {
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
                    hTex.refresh();
                    this.groundImgHd = this.add.image(originX - padX, originY - padY, keyH).setOrigin(0, 0).setDepth(-100000);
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
                            var txtP = this.add.text(c.x, c.y + 18, '🌀 安全區', {
                                font: 'bold 11px system-ui', color: '#7dd3fc', stroke: '#020617', strokeThickness: 3
                            }).setOrigin(0.5, 0).setDepth(dKey + 1);
                            this.propObjs.push(gfx, txtP);
                        } else if (prop === P.DUNGEON_PORTAL) {
                            var dgfx = this.add.graphics().setDepth(dKey);
                            drawDiamond(dgfx, c.x, c.y, W * 0.85, H * 0.85, 0x9333ea, 0.34, 0xe879f9, 0.95);
                            dgfx.lineStyle(2, 0xfde047, 0.9);
                            dgfx.strokeEllipse(c.x, c.y, 40, 20);
                            var labelTxt = mapData.mapId === 'talking_island_dungeon_1f' ? '🌀 返回村外' : '🌀 往地監 1F';
                            var txtD = this.add.text(c.x, c.y + 18, labelTxt, {
                                font: 'bold 11px system-ui', color: '#f5d0fe', stroke: '#020617', strokeThickness: 3
                            }).setOrigin(0.5, 0).setDepth(dKey + 1);
                            this.propObjs.push(dgfx, txtD);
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

            applyQualityVisuals: function (quality) {
                var useHdEnv = (quality === 'hd2d' || quality === 'hd');
                var useHdActors = (quality === 'hd');
                var isPowerSave = quality === 'powersave';
                var isDungeon = mapData.theme === 'dungeon';
                if (useHdActors && !this._hdActorsQueued && this.queueHdActorAssets) {
                    if (this.queueHdActorAssets() > 0) this._kickLoader();
                }

                // 1. 靜態地表無縫切換（HD-2D 與全 HD 皆使用高清原版場景，純經典／省電回退幾何格網）
                if (this.groundImgHd) {
                    this.groundImgHd.setVisible(useHdEnv);
                    if (this.groundImgClassic) this.groundImgClassic.setVisible(!useHdEnv);
                } else if (this.groundImgClassic) {
                    this.groundImgClassic.setVisible(true);
                }

                // 2. 環境物件切換（HD-2D 與全 HD 皆消除幾何方塊，使用古橡樹／岩柱／石砌城牆／地監石柱）
                var hasHdTree = useHdEnv && this.textures.exists('hd_prop_tree');
                var hasHdWall = useHdEnv && this.textures.exists('hd_prop_wall');
                var pillarHdKey = (isDungeon && this.textures.exists('hd_prop_dungeon_pillar')) ? 'hd_prop_dungeon_pillar' : 'hd_prop_pillar';
                var hasHdPillar = useHdEnv && this.textures.exists(pillarHdKey);
                for (var i = 0; i < this.propInstances.length; i++) {
                    var pr = this.propInstances[i];
                    if (pr.kind === 'tree') {
                        if (hasHdTree) pr.obj.setTexture('hd_prop_tree').setOrigin(0.5, 0.92).setScale(0.54).setPosition(pr.baseX, pr.baseY + 4);
                        else pr.obj.setTexture('tex_prop_tree').setOrigin(0.5, 1).setScale(1).setPosition(pr.baseX, pr.baseY + 14);
                    } else if (pr.kind === 'wall') {
                        if (hasHdWall) pr.obj.setTexture('hd_prop_wall').setOrigin(0.5, 0.86).setScale(0.46).setPosition(pr.baseX, pr.baseY + 9);
                        else pr.obj.setTexture('tex_prop_wall').setOrigin(0.5, 1).setScale(1).setPosition(pr.baseX, pr.baseY + H / 2 + 2);
                    } else if (pr.kind === 'pillar') {
                        if (hasHdPillar) {
                            var pScale = pillarHdKey === 'hd_prop_dungeon_pillar' ? 0.50 : 0.52;
                            pr.obj.setTexture(pillarHdKey).setOrigin(0.5, 0.88).setScale(pScale).setPosition(pr.baseX, pr.baseY + 7);
                        } else {
                            pr.obj.setTexture('tex_prop_pillar').setOrigin(0.5, 1).setScale(1).setPosition(pr.baseX, pr.baseY + H / 2 + 2);
                        }
                    }
                }

                // 3. 玩家與怪物陰影／貼圖切換
                if (this.playerShadow) this.playerShadow.setVisible(!isPowerSave);
                if (this.playerSprite && this.playerSprite.setTexture) {
                    if (useHdActors && !ui.appearance.morph && this.textures.exists('hd_actor_royal')) {
                        this.playerSprite.setTexture('hd_actor_royal').setOrigin(0.5, 0.91).setScale(0.50);
                    } else {
                        var clsKey = 'cls_' + ui.appearance.avatar + '_' + ui.appearance.wpnKey + '_idle_' + engine.player.dir8;
                        if (this.textures.exists(clsKey)) {
                            this.playerSprite.setTexture(clsKey).setOrigin(0.5, 0.72).setScale(1.12).setFlipX(false).setAngle(0);
                        }
                    }
                }

                this.mobVisuals.forEach(function (vis) {
                    vis.shadow.setVisible(!isPowerSave);
                });
            },

            rebuildMobVisuals: function () {
                this.mobVisuals.forEach(function (vis) {
                    vis.sprite.destroy(); vis.shadow.destroy(); vis.ring.destroy();
                    if (vis.hoverRing) vis.hoverRing.destroy();
                    vis.preciseRing.destroy(); vis.hpBg.destroy(); vis.hpFill.destroy(); vis.label.destroy();
                });
                this.mobVisuals.clear();

                engine.state.mobs.forEach(function (m) {
                    var shadow = this.add.image(0, 0, 'soft_ground_shadow').setScale(0.56, 0.48);
                    var hoverRing = this.add.ellipse(0, 0, 48, 23, 0xfde047, 0.08).setStrokeStyle(1.5, 0xfde047, 0.78).setVisible(false);
                    var ring = this.add.ellipse(0, 0, 44, 21, 0xef4444, 0.16).setStrokeStyle(2, 0xef4444, 0.95).setVisible(false);
                    var preciseRing = this.add.ellipse(0, 0, 52, 25, 0xfacc15, 0.08).setStrokeStyle(2, 0xfacc15, 0.95).setVisible(false);
                    var def8 = ANIM_8DIR_DEFS[m.name];
                    var initMobKey = 'mob_' + m.name + '_idle_0';
                    if (def8) {
                        var a8k = 'a8_' + def8.folder + '_d' + (m.dir8 != null ? m.dir8 : 5) + '_idle_0';
                        if (this.textures.exists(a8k)) initMobKey = a8k;
                    }
                    var texKey = (ui.quality === 'hd' && this.textures.exists('hd_mob_' + m.name)) ? ('hd_mob_' + m.name) : initMobKey;
                    var sprite;
                    if (this.textures.exists(texKey)) {
                        sprite = this.add.image(0, 0, texKey);
                    } else {
                        var col = m.role === 'elite' ? 0xf59e0b : (m.role === 'ranged' ? 0xa855f7 : 0xef4444);
                        sprite = this.add.circle(0, 0, m.role === 'elite' ? 14 : 10, col);
                    }
                    var hpBg = this.add.rectangle(0, 0, 42, 5, 0x0f172a, 0.9).setStrokeStyle(1, 0x334155, 0.9);
                    var hpFill = this.add.rectangle(0, 0, 40, 3, m.role === 'elite' ? 0xf59e0b : 0xef4444, 1).setOrigin(0, 0.5);
                    var label = this.add.text(0, 0, m.name + ' Lv.' + m.lv, {
                        font: '11px system-ui, sans-serif',
                        color: m.role === 'elite' ? '#fde047' : '#fca5a5',
                        stroke: '#020617', strokeThickness: 3
                    }).setOrigin(0.5, 1);

                    this.mobVisuals.set(m.uid, {
                        sprite: sprite, shadow: shadow, hoverRing: hoverRing, ring: ring, preciseRing: preciseRing,
                        hpBg: hpBg, hpFill: hpFill, label: label, atkAnimTtl: 0, atkAnimDur: 0.28,
                        hurtAnimTtl: 0, recoilX: 0, recoilY: 0, lastWantRight: false,
                        prevWorldX: null, prevWorldY: null, walkDistAccum: 0,
                        prevGridU: null, prevGridV: null, gridWalkDist: 0, movingGraceTtl: 0,
                        lastHeadOffset: 56
                    });
                }, this);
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
                var txt = this.add.text(wx + (Math.random() * 14 - 7), wy, text, {
                    font: 'bold ' + (fontSize || 15) + 'px system-ui, sans-serif',
                    color: color || '#ffffff', stroke: '#020617', strokeThickness: 4
                }).setOrigin(0.5, 1).setDepth(520000);
                this.tweens.add({
                    targets: txt, y: wy - 34, alpha: 0, duration: 850, ease: 'Cubic.easeOut',
                    onComplete: function () { txt.destroy(); }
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
                            this.activeVfx.push({ kind: 'slash', x: tp.x, y: tp.y - 20, sx: sp.x, sy: sp.y - 20, color: ev.crit ? 0xff3b30 : (ev.heavy ? 0xfacc15 : 0x7dd3fc), ttl: 0.22, maxTtl: 0.22 });
                            if (ev.crit && this.cameras && this.cameras.main) this.cameras.main.shake(75, 0.0022);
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
                        if (allowVfx && ev.role === 'ranged') {
                            var arrowSx = ms.x, arrowSy = ms.y - 26;
                            var arrowTx = mtAll.x, arrowTy = mtAll.y - 24;
                            var arrowDir = iso.screenVecToDir8(arrowTx - arrowSx, arrowTy - arrowSy);
                            var arrowKey = 'fx_arrow_' + arrowDir;
                            if (this.textures.exists(arrowKey)) {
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
                            if (ev.ele === 'magic') {
                                this.spawnSpriteFx('fx_lightarrow', 4, s0.x, s0.y - 24, { sx: s0.x, sy: s0.y - 24, tx: t0.x, ty: t0.y - 22, duration: 0.28, fps: 14, scale: 1.25 });
                            } else if (ev.ele === 'fire') {
                                this.spawnSpriteFx('fx_fireball', 5, s0.x, s0.y - 26, { sx: s0.x, sy: s0.y - 26, tx: t0.x, ty: t0.y - 18, duration: 0.30, fps: 14, scale: 1.3 });
                                this.spawnSpriteFx('fx_fireball_hit', 6, t0.x, t0.y - 14, { duration: 0.48, fps: 12, scale: 1.45 });
                                this.activeVfx.push({ kind: 'aoe', x: t0.x, y: t0.y, radiusPx: (ev.radius || 2.5) * 32, color: 0xf97316, ttl: 0.45, maxTtl: 0.45 });
                                if (this.cameras && this.cameras.main) this.cameras.main.shake(95, 0.0028);
                            } else if (ev.ele === 'precise') {
                                this.spawnSpriteFx('fx_precise', 11, t0.x, t0.y - 54, { duration: 0.65, fps: 16, scale: 1.05 });
                            }
                        }
                        appendLog('✨ 施放【' + ev.skillName + '】', '#93c5fd');
                    } else if (ev.type === 'player_heal') {
                        if (ev.source !== '紅色藥水') {
                            ui.playerSkillAnimDur = 0.46;
                            ui.playerSkillAnimTtl = 0.46;
                        }
                        rpgSfx.playSpell('初級治癒術');
                        var hpPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(hpPos.x, hpPos.y - 52, '+' + ev.amount, '#4ade80', 16);
                        if (allowVfx) {
                            this.spawnSpriteFx('fx_heal', 11, hpPos.x, hpPos.y - 20, { duration: 0.65, fps: 16, scale: 1.15 });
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
                        } else {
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
                                this.activeVfx.push({
                                    kind: 'hit_spark',
                                    x: dp.x, y: dp.y - 24,
                                    color: ev.crit ? 0xfef08a : (ev.ele === 'fire' ? 0xf97316 : (ev.ele === 'magic' ? 0x38bdf8 : 0xffffff)),
                                    ttl: 0.19, maxTtl: 0.19, crit: !!ev.crit,
                                    seed: i * 2.3 + performance.now() * 0.01
                                });
                            }
                            var col = ev.crit ? '#ff3b30' : (ev.heavy ? '#fde047' : (ev.ele === 'fire' ? '#fb923c' : (ev.ele === 'magic' ? '#38bdf8' : '#ffffff')));
                            var prefix = ev.crit ? '爆擊 ' : (ev.heavy ? '重擊 ' : '');
                            this.spawnFloatingText(dp.x, dp.y - 50, prefix + ev.dmg, col, ev.crit || ev.heavy ? 18 : 14);
                        }
                    } else if (ev.type === 'mob_killed') {
                        rpgSfx.playMobKill(ev.mobName);
                        if (saveBridge && saveBridge.getStats().liveSyncEnabled) {
                            saveBridge.commitKillEvent(ev);
                        }
                        var kp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        // 播放原版怪物死亡倒地逐幀動畫（8 方向怪優先用 d<dir>/death_0..N，否則用單向 death）
                        if (allowVfx && ui.quality !== 'hd') {
                            var dDef8 = ANIM_8DIR_DEFS[ev.mobName];
                            if (dDef8) {
                                var dDir = 5;
                                for (var dmi = 0; dmi < engine.state.mobs.length; dmi++) {
                                    if (engine.state.mobs[dmi].uid === ev.mobUid) { dDir = engine.state.mobs[dmi].dir8 != null ? engine.state.mobs[dmi].dir8 : 5; break; }
                                }
                                var dCnt8 = Math.min(6, dDef8.death || 4);
                                this.spawnSpriteFx('a8_' + dDef8.folder + '_d' + dDir + '_death', dCnt8, kp.x, kp.y, { ox: 0.5, oy: 0.84, scale: 1.04, fps: 8, duration: dCnt8 / 8, addBlend: false, depth: iso.depthKey(kp.y, 2, 50) });
                            } else {
                                var dCntS = (MOB_SINGLE_DIR_DEFS[ev.mobName] && MOB_SINGLE_DIR_DEFS[ev.mobName].death) || 4;
                                this.spawnSpriteFx('mob_' + ev.mobName + '_death', dCntS, kp.x, kp.y, { ox: 0.5, oy: 0.84, scale: 1.08, fps: 8, duration: dCntS / 8, addBlend: false, depth: iso.depthKey(kp.y, 2, 50) });
                            }
                        }
                        var dropStr = ev.drops.map(function (d) { return d.name; }).join('、');
                        appendLog('💀 擊敗 ' + ev.mobName + '（+' + ev.exp + ' EXP, +' + ev.gold + ' 金幣' + (dropStr ? '｜掉落：' + dropStr : '') + '）', dropStr ? '#fde047' : '#cbd5e1');
                        if (ev.drops.length > 0) {
                            var topRarity = ev.drops.some(function (d) { return d.rarity === 'epic'; }) ? 'epic'
                                : (ev.drops.some(function (d) { return d.rarity === 'rare'; }) ? 'rare' : 'uncommon');
                            var pCol = topRarity === 'epic' ? 0xa855f7 : (topRarity === 'rare' ? 0xfacc15 : 0x38bdf8);
                            if (allowVfx) this.activeVfx.push({ kind: 'pillar', x: kp.x, y: kp.y, color: pCol, ttl: 2.2, maxTtl: 2.2 });
                            this.spawnFloatingText(kp.x, kp.y - 68, '✦ ' + dropStr, topRarity === 'rare' ? '#fde047' : '#7dd3fc', 13);
                        }
                    } else if (ev.type === 'level_up') {
                        rpgSfx.playLevelUp();
                        var lp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        if (allowVfx) this.activeVfx.push({ kind: 'pillar', x: lp.x, y: lp.y, color: 0xfde047, ttl: 1.8, maxTtl: 1.8 });
                        this.spawnFloatingText(lp.x, lp.y - 78, '⬆ LEVEL UP! Lv.' + ev.lv, '#fde047', 18);
                        appendLog('🎉 升級！目前等級 Lv.' + ev.lv + '（HP/MP 全滿）', '#fde047');
                    } else if (ev.type === 'player_death') {
                        deathMsgEl.textContent = '被 ' + (ev.killer || '怪物') + ' 擊敗，已停止所有戰鬥動作。';
                        appendLog('☠️ 角色陣亡（被 ' + (ev.killer || '怪物') + ' 擊敗）', '#f87171');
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
                var useHdActor = (ui.quality === 'hd') && !app.morph && this.textures.exists('hd_actor_royal');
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
                    if (useHdActor) {
                        var isNorth = (p.dir8 === 0 || p.dir8 === 1 || p.dir8 === 2);
                        var facingLeft = isNorth ? (p.dir8 === 0) : (p.dir8 === 6 || p.dir8 === 7);
                        var isAtk = ui.playerAttackAnimTtl > 0 || isSkillCasting;
                        var hdKey = 'hd_actor_royal';
                        if (isNorth) {
                            if (isAtk && this.textures.exists('hd_actor_royal_ne_atk')) hdKey = 'hd_actor_royal_ne_atk';
                            else if (this.textures.exists('hd_actor_royal_ne')) hdKey = 'hd_actor_royal_ne';
                        } else if (isAtk && this.textures.exists('hd_actor_royal_se_atk')) {
                            hdKey = 'hd_actor_royal_se_atk';
                        }
                        activeTexKey = hdKey;
                        var hdMet = this.getTextureMetrics(hdKey);
                        var hdScaleY = hdMet ? Math.max(0.38, Math.min(0.58, 72 / hdMet.visH)) : 0.46;
                        // 改善 royal_prince_hd 原本寬度偏窄的火柴人感
                        var hdScaleX = hdKey === 'hd_actor_royal' ? hdScaleY * 1.24 : hdScaleY;
                        this.playerSprite.setFlipX(facingLeft);
                        if (isSkillCasting) {
                            this.playerSprite.setTexture(hdKey);
                            this.applySpriteOrigin(this.playerSprite, hdMet ? hdMet.originX : 0.5, hdMet ? hdMet.originY : 0.91, facingLeft);
                            var skLift = Math.sin(skillProgress * Math.PI);
                            bobY = -skLift * 3.5;
                            tiltDeg = (facingLeft ? 1 : -1) * skLift * 5;
                            this.playerSprite.setScale(hdScaleX * 1.03, hdScaleY * (1.03 - pHurtBounce * 0.06));
                        } else if (ui.playerAttackAnimTtl > 0) {
                            this.playerSprite.setTexture(hdKey);
                            this.applySpriteOrigin(this.playerSprite, hdMet ? hdMet.originX : 0.5, hdMet ? hdMet.originY : 0.91, facingLeft);
                            var ap = Math.sin((ui.playerAttackAnimTtl / 0.26) * Math.PI);
                            lungeX = (facingLeft ? -1 : 1) * ap * 8;
                            tiltDeg = (facingLeft ? -1 : 1) * ap * 4;
                            this.playerSprite.setScale(hdScaleX * 1.02, hdScaleY * (1 - pHurtBounce * 0.06));
                        } else if (p.moving && ui.playerHurtTtl <= 0 && ui.quality !== 'powersave') {
                            var hdWalkPack = this.getOrBuildMonsterWalk('hdplayer:' + hdKey, hdKey, 'biped');
                            if (hdWalkPack && hdWalkPack.frames && hdWalkPack.frames.length === 4) {
                                this.playerSprite.setTexture(hdWalkPack.frames[walkStepIdx]);
                                this.applySpriteOrigin(this.playerSprite, hdWalkPack.ox, hdWalkPack.oy, facingLeft);
                            } else {
                                this.playerSprite.setTexture(hdKey);
                                this.applySpriteOrigin(this.playerSprite, hdMet ? hdMet.originX : 0.5, hdMet ? hdMet.originY : 0.91, facingLeft);
                            }
                            this.playerSprite.setScale(hdScaleX, hdScaleY);
                        } else {
                            this.playerSprite.setTexture(hdKey);
                            this.applySpriteOrigin(this.playerSprite, hdMet ? hdMet.originX : 0.5, hdMet ? hdMet.originY : 0.91, facingLeft);
                            var breath = ui.quality === 'powersave' ? hdScaleY : hdScaleY * (1 + Math.sin(performance.now() * 0.004) * 0.015) * (1 - pHurtBounce * 0.06);
                            this.playerSprite.setScale(hdScaleX, breath);
                        }
                        if (pHurtBounce > 0) {
                            tiltDeg += (ui.playerRecoilX >= 0 ? 1 : -1) * pHurtBounce * 8;
                        }
                        this.playerSprite.setAngle(tiltDeg);
                        labelOffset = Math.round((hdMet ? hdMet.visH : 150) * hdScaleY) + 10;
                    } else if (app.morph && isClassAnimMorph(app.morph)) {
                        // 原版 8 方向高階變身（如真夏納男騎士／真夏納男妖精，直接使用官方 hand-drawn 8 向 walk_0..3.png 與 skill_0..N.png）
                        var cmScale = ui.quality === 'hd2d' ? 1.04 : 0.92;
                        var cmHurtAngle = 0;
                        var cmWalking = false;
                        var cmAv = app.morph;
                        var cmWk = 'sword1';
                        if (ui.playerHurtTtl > 0) {
                            var cmhk = 'cls_' + cmAv + '_' + cmWk + '_hurt_' + p.dir8;
                            if (this.textures.exists(cmhk)) activeTexKey = cmhk;
                            cmHurtAngle = (ui.playerRecoilX >= 0 ? 1 : -1) * pHurtBounce * 5;
                        } else if (isSkillCasting) {
                            var cmSkCnt = getClassSkillFrameCount(cmAv, p.dir8);
                            var cmSkIdx = Math.min(cmSkCnt - 1, Math.floor(skillProgress * cmSkCnt));
                            var cmsk = 'cls_sk_' + cmAv + '_' + p.dir8 + '_' + cmSkIdx;
                            if (this.textures.exists(cmsk)) activeTexKey = cmsk;
                        } else if (ui.playerAttackAnimTtl > 0) {
                            var cmaf = Math.min(3, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * 4));
                            var cmak = 'cls_' + cmAv + '_' + cmWk + '_atk_' + p.dir8 + '_' + cmaf;
                            if (this.textures.exists(cmak)) activeTexKey = cmak;
                        } else if (p.moving) {
                            cmWalking = true;
                            var cmwk = 'cls_' + cmAv + '_' + cmWk + '_walk_' + p.dir8 + '_' + walkStepIdx;
                            if (this.textures.exists(cmwk)) activeTexKey = cmwk;
                        } else {
                            var cmik = 'cls_' + cmAv + '_' + cmWk + '_idle_' + p.dir8;
                            if (this.textures.exists(cmik)) activeTexKey = cmik;
                        }
                        this.playerSprite.setFlipX(false).setAngle(cmHurtAngle);
                        if (activeTexKey) this.playerSprite.setTexture(activeTexKey);
                        var cmBaseMet = this.getBaseAnchorMetrics('cls:' + cmAv + ':' + cmWk, [
                            'cls_' + cmAv + '_' + cmWk + '_idle_4',
                            'cls_' + cmAv + '_' + cmWk + '_idle_5',
                            'cls_' + cmAv + '_' + cmWk + '_idle_0',
                            activeTexKey
                        ]);
                        var cmIdleAnchor = this.getClassIdleAnchor(cmAv, cmWk, p.dir8);
                        var cmCurMet = activeTexKey ? this.getTextureMetrics(activeTexKey) : null;
                        if (cmWalking) {
                            var cmWalkKeys = [];
                            for (var cmwi = 0; cmwi < 4; cmwi++) {
                                cmWalkKeys.push('cls_' + cmAv + '_' + cmWk + '_walk_' + p.dir8 + '_' + cmwi);
                            }
                            var cmOrig = this.getWalkSeqOrigin('cls:' + cmAv + ':' + cmWk + ':d' + p.dir8, walkStepIdx, cmWalkKeys, null);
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
                            if (this.textures.exists(m8hk)) activeTexKey = m8hk;
                            m8Angle = (ui.playerRecoilX >= 0 ? 1 : -1) * pHurtBounce * 5;
                        } else if (isSkillCasting) {
                            if (m8Def.skill > 0) {
                                var m8sf = Math.min(m8Def.skill - 1, Math.floor(skillProgress * m8Def.skill));
                                var m8sk = 'a8_' + m8Def.folder + '_d' + m8Dir + '_sk_' + m8sf;
                                if (this.textures.exists(m8sk)) activeTexKey = m8sk;
                            } else {
                                var m8AtkFbCnt = m8Def.atk || 4;
                                var m8afFb = Math.min(m8AtkFbCnt - 1, Math.floor(skillProgress * m8AtkFbCnt));
                                var m8akFb = 'a8_' + m8Def.folder + '_d' + m8Dir + '_atk_' + m8afFb;
                                if (this.textures.exists(m8akFb)) activeTexKey = m8akFb;
                            }
                        } else if (ui.playerAttackAnimTtl > 0) {
                            var m8AtkCnt = m8Def.atk || 4;
                            var m8af = Math.min(m8AtkCnt - 1, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * m8AtkCnt));
                            var m8ak = 'a8_' + m8Def.folder + '_d' + m8Dir + '_atk_' + m8af;
                            if (this.textures.exists(m8ak)) activeTexKey = m8ak;
                        } else if (p.moving) {
                            m8Walking = true;
                            var m8wf = Math.floor(ui.gridWalkDist * MORPH_WALK_FRAMES_PER_TILE) % (m8Def.walk || 4);
                            var m8wk = 'a8_' + m8Def.folder + '_d' + m8Dir + '_walk_' + m8wf;
                            if (this.textures.exists(m8wk)) activeTexKey = m8wk;
                        } else {
                            var m8IdleCnt = m8Def.idle || 3;
                            var m8if = ui.quality === 'powersave' ? 0 : (Math.floor(performance.now() * 0.0045) % m8IdleCnt);
                            var m8ik = 'a8_' + m8Def.folder + '_d' + m8Dir + '_idle_' + m8if;
                            if (this.textures.exists(m8ik)) activeTexKey = m8ik;
                        }
                        this.playerSprite.setFlipX(false).setAngle(m8Angle);
                        if (activeTexKey) this.playerSprite.setTexture(activeTexKey);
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
                            var m8WalkKeys = [];
                            var m8CntW = m8Def.walk || 4;
                            for (var m8wi = 0; m8wi < m8CntW; m8wi++) m8WalkKeys.push('a8_' + m8Def.folder + '_d' + m8Dir + '_walk_' + m8wi);
                            var m8Orig = this.getWalkSeqOrigin('a8:' + m8Def.folder + ':d' + m8Dir, m8wf, m8WalkKeys, null);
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
                        // 原版經典正背面 8 向／3 向變身（v1.1.0：死亡騎士與烈焰死騎採統一 8 向雙關節過中線交錯步態＋協調待機；其餘 3 向變身接入通用跨步合成器）
                        var pDir8 = p.dir8 != null ? p.dir8 : 4;
                        var mSpec = resolveMorphDirSpec(app.morph, pDir8, ui.playerLastMorphRight);
                        var sfx3 = mSpec.sfx;
                        var morphFlipX = !!mSpec.flipX;
                        var morphAngle = 0;
                        var useSelfWalk = false;
                        var selfWalkPack = null;
                        var mfc = getMorphFrameCounts(app.morph, sfx3);
                        var mBreathScale = 1.0;
                        var isDkClassic = (app.morph === '死亡騎士' || app.morph === '烈焰的死亡騎士' || app.morph === '真死亡騎士 冥皇丹特斯');

                        var actSfx = (sfx3 === 'SW' && !MORPH_FRONT_SW_DEFS[app.morph]) ? (morphFlipX ? '' : '2') : sfx3;
                        var actFc = actSfx === sfx3 ? mfc : getMorphFrameCounts(app.morph, actSfx);

                        if (ui.playerHurtTtl > 0 && !p.moving) {
                            var mhk = 'mrp_' + app.morph + '_' + actSfx + '_hurt_0';
                            if (this.textures.exists(mhk)) activeTexKey = mhk;
                            var mwhk = 'mrp_' + app.morph + '_' + actSfx + '_hurt_w_0';
                            if (actFc.hasWeapon && this.textures.exists(mwhk)) weaponTexKey = mwhk;
                            morphAngle = (ui.playerRecoilX >= 0 ? 1 : -1) * pHurtBounce * 4;
                        } else if (isSkillCasting) {
                            if (actFc.skill > 0) {
                                var msf = Math.min(actFc.skill - 1, Math.floor(skillProgress * actFc.skill));
                                var msk = 'mrp_' + app.morph + '_' + actSfx + '_sk_' + msf;
                                if (this.textures.exists(msk)) activeTexKey = msk;
                                var mwsk = 'mrp_' + app.morph + '_' + actSfx + '_sk_w_' + msf;
                                if (actFc.hasSkillWeapon && this.textures.exists(mwsk)) weaponTexKey = mwsk;
                            } else {
                                var mafFb = Math.min(actFc.atk - 1, Math.floor(skillProgress * actFc.atk));
                                var makFb = 'mrp_' + app.morph + '_' + actSfx + '_atk_' + mafFb;
                                if (this.textures.exists(makFb)) activeTexKey = makFb;
                                var mwakFb = 'mrp_' + app.morph + '_' + actSfx + '_atk_w_' + mafFb;
                                if (actFc.hasWeapon && this.textures.exists(mwakFb)) weaponTexKey = mwakFb;
                            }
                        } else if (ui.playerAttackAnimTtl > 0) {
                            var maf = Math.min(actFc.atk - 1, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * actFc.atk));
                            var mak = 'mrp_' + app.morph + '_' + actSfx + '_atk_' + maf;
                            if (this.textures.exists(mak)) activeTexKey = mak;
                            var mwak = 'mrp_' + app.morph + '_' + actSfx + '_atk_w_' + maf;
                            if (actFc.hasWeapon && this.textures.exists(mwak)) weaponTexKey = mwak;
                        } else if (isDkClassic && p.moving && ui.quality !== 'powersave') {
                            selfWalkPack = this.getOrBuildAuthenticDkWalk(app.morph, sfx3);
                            if (selfWalkPack && selfWalkPack.frames && selfWalkPack.frames.length === 4) {
                                useSelfWalk = true;
                                var swIdx = Math.floor(ui.gridWalkDist * MORPH_WALK_FRAMES_PER_TILE) % 4;
                                activeTexKey = selfWalkPack.frames[swIdx];
                                if (selfWalkPack.wpnFrames && selfWalkPack.wpnFrames[swIdx]) {
                                    weaponTexKey = selfWalkPack.wpnFrames[swIdx];
                                }
                            }
                        } else if (isDkClassic && app.morph === '烈焰的死亡騎士' && sfx3 === 'SW') {
                            var fFrame = ui.quality === 'powersave' ? 0 : (Math.floor(performance.now() * 0.004) % 6);
                            var fIdlePack = this.getOrBuildFlameDkFrontIdle(fFrame);
                            if (fIdlePack) {
                                activeTexKey = fIdlePack.bodyKey;
                                if (fIdlePack.wpnKey) weaponTexKey = fIdlePack.wpnKey;
                            }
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
                            if (!this.textures.exists(mik)) {
                                mik = 'mrp_' + app.morph + '_' + idleSfx + '_idle_0';
                                mwik = 'mrp_' + app.morph + '_' + idleSfx + '_idle_w_0';
                            }
                            if (this.textures.exists(mik)) activeTexKey = mik;
                            if (actFc.hasWeapon && this.textures.exists(mwik) && (!KNIGHT_LEG_MORPHS[app.morph] || this.isWeaponTexAligned(mik, mwik))) {
                                weaponTexKey = mwik;
                            }
                        }
                        var mAppliedAngle = morphFlipX ? -morphAngle : morphAngle;
                        this.playerSprite.setFlipX(morphFlipX).setAngle(mAppliedAngle);
                        if (activeTexKey) this.playerSprite.setTexture(activeTexKey);
                        var mPrimaryKey = (app.morph === '烈焰的死亡騎士' && sfx3 === 'SW')
                            ? 'mrp_死亡騎士_SW_idle_0'
                            : ('mrp_' + app.morph + '_' + sfx3 + '_idle_0');
                        var mMet = this.textures.exists(mPrimaryKey)
                            ? this.getBaseAnchorMetrics('mrp:' + app.morph + ':' + sfx3, [mPrimaryKey])
                            : (activeTexKey ? this.getTextureMetrics(activeTexKey) : null);
                        var mBackKey = 'mrp_' + app.morph + '__idle_0';
                        var mBaseH = this.textures.exists(mBackKey)
                            ? this.getBaseAnchorMetrics('mrp:' + app.morph, [mBackKey])
                            : (this.textures.exists('mrp_' + app.morph + '_F_idle_0')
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
                            if (this.textures.exists(chk)) activeTexKey = chk;
                            clsHurtAngle = (ui.playerRecoilX >= 0 ? 1 : -1) * pHurtBounce * 5;
                        } else if (isSkillCasting) {
                            var clsSkCnt = getClassSkillFrameCount(av, p.dir8);
                            var clsSkIdx = Math.min(clsSkCnt - 1, Math.floor(skillProgress * clsSkCnt));
                            var csk = 'cls_sk_' + av + '_' + p.dir8 + '_' + clsSkIdx;
                            if (this.textures.exists(csk)) activeTexKey = csk;
                        } else if (ui.playerAttackAnimTtl > 0) {
                            var af = Math.min(3, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * 4));
                            var ak = 'cls_' + av + '_' + wk + '_atk_' + p.dir8 + '_' + af;
                            if (this.textures.exists(ak)) activeTexKey = ak;
                        } else if (p.moving) {
                            isClsWalking = true;
                            var wkKey = 'cls_' + av + '_' + wk + '_walk_' + p.dir8 + '_' + walkStepIdx;
                            if (this.textures.exists(wkKey)) activeTexKey = wkKey;
                        } else {
                            var ik = 'cls_' + av + '_' + wk + '_idle_' + p.dir8;
                            if (this.textures.exists(ik)) activeTexKey = ik;
                        }
                        this.playerSprite.setFlipX(false).setAngle(clsHurtAngle);
                        if (activeTexKey) this.playerSprite.setTexture(activeTexKey);
                        var cMet = this.getBaseAnchorMetrics('cls:' + av + ':' + wk, [
                            'cls_' + av + '_' + wk + '_idle_4',
                            'cls_' + av + '_' + wk + '_idle_5',
                            'cls_' + av + '_' + wk + '_idle_0',
                            activeTexKey
                        ]);
                        var clsIdleAnchor = this.getClassIdleAnchor(av, wk, p.dir8);
                        var curClsMet = activeTexKey ? this.getTextureMetrics(activeTexKey) : null;
                        if (isClsWalking) {
                            var clsWalkKeys = [];
                            for (var cwi = 0; cwi < 4; cwi++) {
                                clsWalkKeys.push('cls_' + av + '_' + wk + '_walk_' + p.dir8 + '_' + cwi);
                            }
                            var clsOrig = this.getWalkSeqOrigin('cls:' + av + ':' + wk + ':d' + p.dir8, walkStepIdx, clsWalkKeys, null);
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
                if (this.playerWeaponSprite) {
                    if (weaponTexKey && this.textures.exists(weaponTexKey)) {
                        this.playerWeaponSprite
                            .setTexture(weaponTexKey)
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
                for (var i = 0; i < this.occluders.length; i++) {
                    var oc = this.occluders[i];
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
                var isFullHd = ui.quality === 'hd';
                var isPowerSave = ui.quality === 'powersave';
                var lockedPos = null;
                var lockedHeadOff = 58;
                var playerGp = this.getRenderGridPos(engine.player, interpAlpha);
                var playerWorldPos = iso.gridToWorld(playerGp.u, playerGp.v, originX, originY);

                for (var i = 0; i < engine.state.mobs.length; i++) {
                    var m = engine.state.mobs[i];
                    var vis = this.mobVisuals.get(m.uid);
                    if (!vis) continue;
                    var alive = m.state !== combatApi.MOB_STATES.DEAD;
                    var isLocked = alive && engine.state.targetMobUid === m.uid;
                    var isHovered = alive && ui.hoverMobUid === m.uid;
                    vis.sprite.setVisible(alive);
                    vis.shadow.setVisible(alive && !isPowerSave);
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

                    var hdKey = 'hd_mob_' + m.name;
                    var useMobHd = isFullHd && this.textures.exists(hdKey);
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
                        if (useMobHd) {
                            var hdMobMet = this.getTextureMetrics(hdKey);
                            var targetMobH = m.role === 'elite' ? 82 : 64;
                            var baseHdScale = hdMobMet ? Math.max(0.32, Math.min(0.54, targetMobH / hdMobMet.visH)) : (m.role === 'elite' ? 0.44 : 0.38);
                            var hdFlipX = MOB_SYMMETRIC[m.name] ? false : (wantRight !== !!MOB_HD_NATIVE_RIGHT[m.name]);
                            var hdMobWalkKind = (m.name === '石頭高崙') ? 'golem' : ((m.name === '夏洛伯') ? 'spider' : 'biped');
                            var hdWalkPack = (isMobMoving && !isPowerSave && vis.atkAnimTtl <= 0)
                                ? this.getOrBuildMonsterWalk('hdmob:' + m.name, hdKey, hdMobWalkKind)
                                : null;
                            if (hdWalkPack && hdWalkPack.frames && hdWalkPack.frames.length === 4) {
                                var hdCadence = (m.name === '夏洛伯') ? MOB_WALK_FRAMES_PER_TILE * 1.75 : MOB_WALK_FRAMES_PER_TILE;
                                var hdwIdx = Math.floor(vis.gridWalkDist * hdCadence) % 4;
                                vis.sprite.setTexture(hdWalkPack.frames[hdwIdx]).setFlipX(hdFlipX);
                                this.applySpriteOrigin(vis.sprite, hdWalkPack.ox, hdWalkPack.oy, hdFlipX);
                            } else {
                                vis.sprite.setTexture(hdKey).setFlipX(hdFlipX);
                                this.applySpriteOrigin(vis.sprite, hdMobMet ? hdMobMet.originX : 0.5, hdMobMet ? hdMobMet.originY : 0.91, hdFlipX);
                            }
                            var pulse = (isPowerSave || isMobMoving) ? 1 : (1 + Math.sin(tNow + m.phase) * 0.022);
                            if (vis.atkAnimTtl > 0) lungeY = -Math.sin((vis.atkAnimTtl / mobAtkDur) * Math.PI) * 7;
                            var sxHd = baseHdScale * (1 + mHurtBounce * 0.06);
                            var syHd = baseHdScale * pulse * (1 - mHurtBounce * 0.08);
                            vis.sprite.setScale(sxHd, syHd);
                            vis.sprite.setAngle(mHurtBounce > 0 ? ((vis.recoilX >= 0 ? 1 : -1) * mHurtBounce * 9) : 0);
                            headOffset = Math.round((hdMobMet ? hdMobMet.visH : 148) * baseHdScale) + 10;
                        } else if (ANIM_8DIR_DEFS[m.name]) {
                            // 原版 8 方向手繪走路／攻擊／受擊怪物（妖魔＝甘地妖魔、妖魔弓箭手＝妖魔巡守、骷髏＝骷髏召喚物）
                            var mDef8 = ANIM_8DIR_DEFS[m.name];
                            var useDir8 = isMobMoving ? (m.dir8 != null ? m.dir8 : faceDir8) : faceDir8;
                            var m8TexKey = null;
                            if (vis.atkAnimTtl > 0.06) {
                                var a8Cnt = mDef8.atk || 4;
                                var a8Idx = Math.min(a8Cnt - 1, Math.floor((1 - vis.atkAnimTtl / mobAtkDur) * a8Cnt));
                                var a8Key = 'a8_' + mDef8.folder + '_d' + faceDir8 + '_atk_' + a8Idx;
                                if (this.textures.exists(a8Key)) m8TexKey = a8Key;
                            } else if (vis.hurtAnimTtl > 0) {
                                var h8Key = 'a8_' + mDef8.folder + '_d' + faceDir8 + '_hurt_0';
                                if (this.textures.exists(h8Key)) m8TexKey = h8Key;
                            } else if (isMobMoving) {
                                var w8Cnt = mDef8.walk || 4;
                                var w8Idx = Math.floor(vis.gridWalkDist * MOB_WALK_FRAMES_PER_TILE) % w8Cnt;
                                var w8Key = 'a8_' + mDef8.folder + '_d' + useDir8 + '_walk_' + w8Idx;
                                if (this.textures.exists(w8Key)) m8TexKey = w8Key;
                            } else {
                                var i8Cnt = mDef8.idle || 3;
                                var i8Idx = isPowerSave ? 0 : (Math.floor((time * 0.0045) + m.phase) % i8Cnt);
                                var i8Key = 'a8_' + mDef8.folder + '_d' + useDir8 + '_idle_' + i8Idx;
                                if (this.textures.exists(i8Key)) m8TexKey = i8Key;
                            }
                            if (!m8TexKey) {
                                var fb8Key = 'a8_' + mDef8.folder + '_d' + useDir8 + '_idle_0';
                                if (this.textures.exists(fb8Key)) m8TexKey = fb8Key;
                            }
                            vis.sprite.setFlipX(false);
                            if (m8TexKey) vis.sprite.setTexture(m8TexKey);
                            var m8DirIdleMet = this.getTextureMetrics('a8_' + mDef8.folder + '_d' + useDir8 + '_idle_0');
                            var m8BaseMet = this.getBaseAnchorMetrics('mob8:' + mDef8.folder, [
                                'a8_' + mDef8.folder + '_d5_walk_0',
                                'a8_' + mDef8.folder + '_d5_idle_0',
                                'a8_' + mDef8.folder + '_d6_idle_0',
                                m8TexKey
                            ]);
                            var m8CurMet = m8TexKey ? (this.getTextureMetrics(m8TexKey) || m8DirIdleMet) : (m8DirIdleMet || m8BaseMet);
                            if (isMobMoving) {
                                var m8WalkKeys = [];
                                var m8WCnt = mDef8.walk || 4;
                                for (var m8wi = 0; m8wi < m8WCnt; m8wi++) m8WalkKeys.push('a8_' + mDef8.folder + '_d' + useDir8 + '_walk_' + m8wi);
                                var m8Orig = this.getWalkSeqOrigin('mob8:' + mDef8.folder + ':d' + useDir8, w8Idx, m8WalkKeys, null);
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
                                if (this.textures.exists(mak)) mobTexKey = mak;
                            } else if (vis.hurtAnimTtl > 0 && this.textures.exists('mob_' + m.name + '_hurt_0')) {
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
                                if (this.textures.exists(mik)) mobTexKey = mik;
                                else if (this.textures.exists('mob_' + m.name + '_idle_0')) mobTexKey = 'mob_' + m.name + '_idle_0';
                            }
                            if (mobTexKey) vis.sprite.setTexture(mobTexKey);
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
                            if (mHurtRatio > 0.5) vis.sprite.setTint(0xffd8d8);
                            else if (isHovered) vis.sprite.setTint(0xfff1c9);
                            else vis.sprite.clearTint();
                        }
                    }

                    vis.lastHeadOffset = headOffset;
                    vis.sprite.setPosition(pos.x + mRecoilX, pos.y + lungeY + mRecoilY).setDepth(depth);
                    var ratio = Math.max(0, Math.min(1, m.hp / Math.max(1, m.maxHp)));
                    // 血條與名稱永遠浮在樹冠上方，避免被樹木遮擋
                    var uiDepth = 480000 + Math.round(pos.y);
                    vis.hpBg.setStrokeStyle(isLocked ? 1.5 : 1, isLocked ? 0xf87171 : 0x334155, isLocked ? 1 : 0.9);
                    vis.hpBg.setPosition(pos.x, pos.y - headOffset).setDepth(uiDepth);
                    vis.hpFill.setPosition(pos.x - 20, pos.y - headOffset).setScale(ratio, 1).setDepth(uiDepth + 0.05);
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
                        ui.mouseHoldMove = false;
                        engine.dispatchCommand({ type: 'cancel' });
                        syncHud();
                    }
                    if (PhaserLib.Input.Keyboard.JustDown(this.keys.TAB)) {
                        var cyc = engine.dispatchCommand({ type: 'cycle_target' });
                        if (cyc.ok) showToast('🎯 鎖定：' + cyc.mobName, '#fca5a5');
                        else showToast('⚠ 附近沒有可鎖定怪物', '#fbbf24');
                        syncHud();
                    }
                    if (PhaserLib.Input.Keyboard.JustDown(this.keys.SPACE) && !engine.player.dead) {
                        if (!engine.state.targetMobUid) {
                            var cyc2 = engine.dispatchCommand({ type: 'cycle_target', maxDist: 12 });
                            if (!cyc2.ok) showToast('⚠ 附近沒有可攻擊怪物', '#fbbf24');
                        }
                        if (engine.state.targetMobUid) {
                            if (!engine.state.autoAttack) engine.dispatchCommand({ type: 'use_hotbar', slot: 1 });
                            engine.dispatchCommand({ type: 'select_mob', mobUid: engine.state.targetMobUid });
                        }
                        syncHud();
                    }
                    var slotKeys = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT'];
                    var numKeys = ['NUM1', 'NUM2', 'NUM3', 'NUM4', 'NUM5', 'NUM6', 'NUM7', 'NUM8'];
                    for (var si = 0; si < slotKeys.length; si++) {
                        if (PhaserLib.Input.Keyboard.JustDown(this.keys[slotKeys[si]]) || PhaserLib.Input.Keyboard.JustDown(this.keys[numKeys[si]])) {
                            triggerHotbarSlot(si + 1);
                        }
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
                        if (mvRes && mvRes.autoCombatDisabled) showToast('🛑 已切換為手動走位', '#fbbf24');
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
                } else if (!engine.player.dead && mapData.dungeonPortal) {
                    var dpInfo = mapData.dungeonPortal;
                    if (Math.hypot(engine.player.u - (dpInfo.u + 0.5), engine.player.v - (dpInfo.v + 0.5)) < 0.72) {
                        switchMap(dpInfo.targetMapId);
                        return;
                    }
                }

                var interpAlpha = engine.getInterpAlpha ? engine.getInterpAlpha() : 1;
                this.syncPlayerVisual(dtSec, interpAlpha);
                this.syncMobVisuals(time, dtSec, interpAlpha);

                var pgp = this.getRenderGridPos(engine.player, interpAlpha);
                var targetPos = iso.gridToWorld(pgp.u, pgp.v, originX, originY);
                var cam = this.cameras.main;
                cam.centerOn(targetPos.x, targetPos.y);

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
                }
            },

            renderOverlaysAndVfx: function (dtSec) {
                var og = this.overlayGfx, vg = this.vfxGfx, dg = this.debugGfx;
                og.clear(); vg.clear(); dg.clear();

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
                        vg.lineStyle(3, fx.color, alpha);
                        vg.beginPath(); vg.arc(fx.x, fx.y, 14 + p * 12, -0.9 + p, 0.9 + p, false); vg.strokePath();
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
                        if (this.textures.exists(fKey)) sfx.img.setTexture(fKey);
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

        var phaserGame = new PhaserLib.Game({
            type: PhaserLib.AUTO,
            parent: canvasWrap,
            width: window.innerWidth,
            height: window.innerHeight,
            backgroundColor: '#090f1d',
            scale: { mode: PhaserLib.Scale.RESIZE, autoCenter: PhaserLib.Scale.CENTER_BOTH },
            scene: [IsoCombatScene]
        });

        if (root.MOD_DEV_CONSOLE) {
            devConsole = root.MOD_DEV_CONSOLE.create({
                onDebugFlagsChange: function (nextFlags) { ui.debugFlags = nextFlags; },
                teleportToSpawn: function () { engine.dispatchCommand({ type: 'use_hotbar', slot: 7 }); },
                setMobCount: function (n) {
                    engine.spawnMobs(n);
                    if (sceneRef) { sceneRef.rebuildMobVisuals(); sceneRef.applyQualityVisuals(ui.quality); }
                }
            });
        }

        hudLayer.querySelector('#rpg-btn-reset-cam').addEventListener('click', function () {
            this.blur();
            ui.zoom = 1.0;
            if (sceneRef && sceneRef.cameras && sceneRef.cameras.main) sceneRef.cameras.main.setZoom(1.0);
            this.textContent = '鏡頭 1.0x';
        });

        hudLayer.querySelector('#rpg-btn-exit').addEventListener('click', function () {
            closeRpgScene();
        });

        activeSession = {
            game: phaserGame,
            host: host,
            engine: engine,
            saveBridge: saveBridge,
            ui: ui,
            applyQuality: applyQuality,
            setAppearance: setAppearance,
            switchMap: switchMap,
            getMap: function () { return mapData; },
            devConsole: devConsole,
            idleWasRunning: idleWasRunning
        };

        return { ok: true, sceneId: mapData.sceneId, mapId: mapData.mapId, quality: ui.quality };
    }

    async function closeRpgScene() {
        if (!activeSession) return { ok: true, alreadyClosed: true };
        var sess = activeSession;
        activeSession = null;

        // v0.4：離場前同步血魔、推進離線時間游標並安全落盤
        try {
            if (sess.saveBridge) sess.saveBridge.syncBeforeExit(sess.engine.player);
        } catch (e) {}

        try { if (sess.devConsole) sess.devConsole.destroy(); } catch (e) {}
        try {
            var sc = sess.game && sess.game.scene && sess.game.scene.scenes && sess.game.scene.scenes[0];
            if (sc && sc._onWindowBlur) window.removeEventListener('blur', sc._onWindowBlur);
        } catch (e) {}
        try { if (sess.game) sess.game.destroy(true); } catch (e) {}
        try { if (sess.host && sess.host.parentNode) sess.host.parentNode.removeChild(sess.host); } catch (e) {}

        var runtime = root.MOD_RUNTIME;
        if (runtime) {
            await runtime.switchMode(runtime.MODES.IDLE, {
                onEnter: function () {
                    try {
                        if (sess.idleWasRunning && typeof startGameTimers === 'function') startGameTimers();
                    } catch (e) {}
                }
            });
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
            appearance: Object.assign({}, activeSession.ui.appearance),
            mapId: curMap ? curMap.mapId : 'talking_island_outskirts',
            sceneId: curMap ? curMap.sceneId : 'rpg_talking_island_outskirts',
            player: snap.player,
            zoom: activeSession.ui.zoom,
            mobCount: snap.mobs.length,
            pathLength: snap.path.length,
            targetMobUid: snap.targetMobUid,
            autoAttack: snap.autoAttack,
            autoCombat: snap.autoCombat,
            settledKillsCount: snap.settledKillsCount,
            saveBridge: activeSession.saveBridge ? activeSession.saveBridge.getStats() : null,
            perf: Object.assign({}, activeSession.ui.perf),
            devConsoleActive: !!activeSession.devConsole
        };
    }

    root.MOD_RPG = {
        warmup: ensurePhaserLoaded,
        open: openRpgScene,
        close: closeRpgScene,
        getState: getState,
        setQuality: function (q) {
            return activeSession ? activeSession.applyQuality(q) : false;
        },
        setAppearance: function (spec) {
            return activeSession ? activeSession.setAppearance(spec) : null;
        },
        switchMap: function (mapId, mobCount) {
            return activeSession ? activeSession.switchMap(mapId, mobCount) : false;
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
