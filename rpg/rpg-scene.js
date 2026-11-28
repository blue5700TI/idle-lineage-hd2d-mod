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

    var MORPH_PRESETS = [null, '死亡騎士', '烈焰的死亡騎士', '白金巡守', '巴風特', '妖魔巡守'];
    var ANIM_DIR_SFX3 = ['2', 'F', '', '', '', '', '2', '2'];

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

        var host = document.createElement('div');
        host.id = 'mod-rpg-overlay';
        host.style.cssText = 'position:fixed;inset:0;z-index:150000;background:#070b14;overflow:hidden;user-select:none;font-family:system-ui,-apple-system,sans-serif;';

        var canvasWrap = document.createElement('div');
        canvasWrap.id = 'mod-rpg-canvas-wrap';
        canvasWrap.style.cssText = 'position:absolute;inset:0;';
        host.appendChild(canvasWrap);

        var initialQuality = options.quality || 'hd2d';
        var initialMorph = options.morph !== undefined ? options.morph : (preset.morph || null);
        var initialWpnKey = options.wpnKey || preset.wpnKey || 'sword1';

        var hudLayer = document.createElement('div');
        hudLayer.id = 'mod-rpg-hud';
        hudLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:10;';
        hudLayer.innerHTML = [
            '<div style="position:absolute;top:12px;left:12px;right:12px;display:flex;justify-content:space-between;align-items:flex-start;gap:10px">',
            '  <div style="pointer-events:auto;background:rgba(10,14,24,0.88);border:1px solid #475569;border-radius:10px;padding:9px 12px;color:#f1f5f9;backdrop-filter:blur(6px);min-width:305px">',
            '    <div style="display:flex;align-items:center;gap:8px">',
            '      <span id="rpg-badge-mode" style="background:#0284c7;color:#fff;font-size:11px;font-weight:700;padding:1px 6px;border-radius:4px">RPG v0.7 HD-2D</span>',
            '      <strong id="rpg-map-title" style="font-size:14px;color:#fde68a">' + mapData.title + '</strong>',
            '    </div>',
            '    <div id="rpg-hud-role" style="font-size:12px;color:#e2e8f0;margin-top:5px;font-weight:600"></div>',
            '    <div style="margin-top:5px;display:grid;gap:4px">',
            '      <div style="background:#1e293b;border-radius:4px;height:13px;position:relative;overflow:hidden"><div id="rpg-bar-hp" style="height:100%;background:linear-gradient(90deg,#dc2626,#ef4444);width:100%;transition:width .1s"></div><span id="rpg-txt-hp" style="position:absolute;inset:0;font-size:10px;line-height:13px;text-align:center;color:#fff;text-shadow:0 1px 2px #000"></span></div>',
            '      <div style="background:#1e293b;border-radius:4px;height:13px;position:relative;overflow:hidden"><div id="rpg-bar-mp" style="height:100%;background:linear-gradient(90deg,#2563eb,#38bdf8);width:100%;transition:width .1s"></div><span id="rpg-txt-mp" style="position:absolute;inset:0;font-size:10px;line-height:13px;text-align:center;color:#fff;text-shadow:0 1px 2px #000"></span></div>',
            '      <div style="background:#1e293b;border-radius:4px;height:9px;position:relative;overflow:hidden"><div id="rpg-bar-exp" style="height:100%;background:linear-gradient(90deg,#ca8a04,#facc15);width:0%"></div></div>',
            '    </div>',
            '    <div id="rpg-hud-stats" style="font-size:11px;color:#cbd5e1;margin-top:5px"></div>',
            '    <div id="rpg-hud-target" style="font-size:11px;color:#fca5a5;margin-top:3px">目標：無（點怪攻擊／1-8 技能／滾輪縮放／Esc 取消）</div>',
            '  </div>',
            '  <div style="pointer-events:auto;display:flex;gap:7px;flex-wrap:wrap;justify-content:flex-end">',
            '    <button id="rpg-btn-map" style="background:#14532d;color:#dcfce7;border:1px solid #4ade80;border-radius:8px;padding:7px 11px;cursor:pointer;font-size:12px;font-weight:700">🗺️ ' + (mapData.shortTitle || '說話之島村外') + '</button>',
            '    <button id="rpg-btn-morph" style="background:#451a03;color:#fef3c7;border:1px solid #f59e0b;border-radius:8px;padding:7px 11px;cursor:pointer;font-size:12px;font-weight:700">🎭 ' + (initialMorph || '本尊') + '</button>',
            '    <button id="rpg-btn-quality" style="background:#312e81;color:#e0e7ff;border:1px solid #818cf8;border-radius:8px;padding:7px 11px;cursor:pointer;font-size:12px;font-weight:700">' + (QUALITY_LABELS[initialQuality] || QUALITY_LABELS.hd2d) + '</button>',
            '    <button id="rpg-btn-sync" style="background:#1e293b;color:#fde68a;border:1px solid #ca8a04;border-radius:8px;padding:7px 11px;cursor:pointer;font-size:12px;font-weight:600">🔒 測試副本</button>',
            '    <button id="rpg-btn-reset-cam" style="background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:8px;padding:7px 10px;cursor:pointer;font-size:12px">鏡頭 1.0x</button>',
            '    <button id="rpg-btn-exit" style="background:#b91c1c;color:#fff;border:1px solid #ef4444;border-radius:8px;padding:7px 12px;cursor:pointer;font-size:12px;font-weight:700">切回經典放置</button>',
            '  </div>',
            '</div>',
            '<div id="rpg-combat-log" style="pointer-events:auto;position:absolute;left:12px;bottom:84px;width:328px;max-height:142px;overflow-y:auto;background:rgba(10,14,24,0.80);border:1px solid #334155;border-radius:8px;padding:6px 8px;font-size:11px;line-height:1.45;color:#cbd5e1"></div>',
            '<div id="rpg-hotbar" style="pointer-events:auto;position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:flex;gap:6px;background:rgba(10,14,24,0.92);border:1px solid #475569;border-radius:10px;padding:6px 8px;box-shadow:0 8px 24px rgba(0,0,0,0.65)"></div>',
            '<div id="rpg-death-banner" style="display:none;pointer-events:auto;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(15,23,42,0.95);border:2px solid #ef4444;border-radius:12px;padding:18px 28px;text-align:center;color:#fecaca;box-shadow:0 12px 36px rgba(0,0,0,0.8)">',
            '  <div style="font-size:18px;font-weight:700;margin-bottom:8px">💀 角色陣亡</div>',
            '  <div id="rpg-death-msg" style="font-size:12px;color:#cbd5e1;margin-bottom:14px"></div>',
            '  <button id="rpg-btn-revive" style="background:#0284c7;color:#fff;border:1px solid #38bdf8;border-radius:8px;padding:8px 18px;cursor:pointer;font-weight:700">返回安全入口復活</button>',
            '</div>'
        ].join('');
        host.appendChild(hudLayer);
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
        var hotbarEl = hudLayer.querySelector('#rpg-hotbar');
        var deathBannerEl = hudLayer.querySelector('#rpg-death-banner');
        var deathMsgEl = hudLayer.querySelector('#rpg-death-msg');
        var syncBtnEl = hudLayer.querySelector('#rpg-btn-sync');
        var qualityBtnEl = hudLayer.querySelector('#rpg-btn-quality');

        var ui = {
            quality: initialQuality, // 'hd2d' | 'hd' | 'classic' | 'powersave'
            appearance: { avatar: avatarName, wpnKey: initialWpnKey, morph: initialMorph },
            zoom: 1.0,
            hoverTile: null,
            debugFlags: { showGrid: false, showCollision: false, showPath: true, showAnchors: false, showTopDown: false },
            frameIntervals: [],
            lastFrameTime: 0,
            perf: { fps: 60, p50: 16.7, p95: 16.7 },
            ready: false,
            playerAnimTimer: 0,
            playerFrameIdx: 0,
            playerAttackAnimTtl: 0,
            playerWalkBobPhase: 0,
            portalCooldownSec: 0
        };

        function resolveHotbarIconSrc(skId) {
            if (ui.quality === 'hd') return 'assets/hd/icons/' + skId + '_hd.webp';
            return CLASSIC_HOTBAR_ICONS[skId] || ('assets/hd/icons/' + skId + '_hd.webp');
        }

        var hotbarBtns = {};
        combatApi.HOTBAR_SKILLS.forEach(function (sk) {
            var btn = document.createElement('button');
            btn.setAttribute('data-slot', String(sk.slot));
            btn.title = '[' + sk.slot + '] ' + sk.name + (sk.mp ? ' (MP ' + sk.mp + ')' : '');
            btn.style.cssText = 'position:relative;width:54px;height:54px;background:#0f172a;border:1px solid #475569;border-radius:8px;color:#f8fafc;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2px;font-size:10px;overflow:hidden;';
            var showImg = ui.quality !== 'powersave';
            btn.innerHTML = '<img class="rpg-hd-icon" src="' + resolveHotbarIconSrc(sk.id) + '" alt="" style="width:36px;height:36px;border-radius:5px;object-fit:cover;image-rendering:' + (ui.quality === 'hd' ? 'auto' : 'pixelated') + ';display:' + (showImg ? 'block' : 'none') + '">'
                + '<span class="rpg-emoji-icon" style="font-size:18px;line-height:1.1;display:' + (showImg ? 'none' : 'block') + '">' + sk.icon + '</span>'
                + '<span style="position:absolute;top:1px;left:3px;font-size:9px;font-weight:700;color:#e2e8f0;text-shadow:0 1px 2px #000">' + sk.slot + '</span>'
                + '<span style="font-size:9px;color:#cbd5e1;white-space:nowrap;line-height:1.1;margin-top:1px">' + sk.name.slice(0, 4) + '</span>'
                + '<span class="rpg-cd-mask" style="display:none;position:absolute;inset:0;background:rgba(2,6,23,0.75);color:#fde047;font-weight:700;font-size:13px;align-items:center;justify-content:center"></span>';

            var imgEl = btn.querySelector('.rpg-hd-icon');
            var emojiEl = btn.querySelector('.rpg-emoji-icon');
            imgEl.onerror = function () { imgEl.style.display = 'none'; emojiEl.style.display = 'block'; imgEl.dataset.failed = '1'; };

            btn.addEventListener('click', function () {
                var r = engine.dispatchCommand({ type: 'use_hotbar', slot: sk.slot });
                if (!r.ok && r.reason === 'no_target') appendLog('⚠ 附近沒有可施放目標', '#fbbf24');
                else if (!r.ok && r.reason === 'out_of_range') appendLog('⚠ 目標超出技能射程', '#fbbf24');
                else if (!r.ok && r.reason === 'insufficient_mp') appendLog('⚠ MP 不足', '#60a5fa');
                syncHud();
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
                it.img.style.imageRendering = ui.quality === 'hd' ? 'auto' : 'pixelated';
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
            appendLog('🌀 已傳送至【' + mapData.title + '】', '#c084fc');
            syncHud();
            return true;
        }

        qualityBtnEl.addEventListener('click', function () {
            var idx = QUALITY_ORDER.indexOf(ui.quality);
            applyQuality(QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length]);
        });

        if (mapBtnEl) {
            mapBtnEl.addEventListener('click', function () {
                switchMap();
            });
        }

        if (morphBtnEl) {
            morphBtnEl.addEventListener('click', function () {
                var idx = MORPH_PRESETS.indexOf(ui.appearance.morph);
                var nextMorph = MORPH_PRESETS[(idx + 1) % MORPH_PRESETS.length];
                setAppearance({ morph: nextMorph });
            });
        }

        function syncHud() {
            var p = engine.player;
            var liveOn = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
            roleEl.textContent = '👑 ' + p.name + '｜Lv.' + p.lv + (liveOn ? '（🔗 正式進度同步中）' : '（🔒 測試副本・不動正式檔）');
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
                targetEl.textContent = '目標：無（點怪攻擊／1-8 技能／滾輪縮放／Esc 取消）';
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
                this.load.on('loaderror', function () { /* missing assets seamlessly fall back */ });
                this._loadedAppearances = new Set();

                // 1. 依目前角色職業/武器/變身載入原版逐幀精靈（支援全 16 職業與 239 種變身即時載入）
                this.queueAppearanceAssets(ui.appearance);

                // 2. 6 種經典怪物完整原版逐幀素材（idle / attack / death）
                ['妖魔', '妖魔弓箭手', '石頭高崙', '骷髏', '骷髏弓箭手', '夏洛伯'].forEach(function (mName) {
                    var mb = 'assets/anim/' + encodeURIComponent(mName) + '/';
                    for (var mi = 0; mi < 3; mi++) this.load.image('mob_' + mName + '_idle_' + mi, mb + 'idle_' + mi + '.png');
                    for (var ma = 0; ma < 4; ma++) this.load.image('mob_' + mName + '_atk_' + ma, mb + 'attack_' + ma + '.png');
                    for (var md = 0; md < 4; md++) this.load.image('mob_' + mName + '_death_' + md, mb + 'death_' + md + '.png');
                }, this);

                // 3. 原版天堂 1998 逐幀魔法特效（assets/fx/）
                for (var fl = 0; fl < 4; fl++) this.load.image('fx_lightarrow_' + fl, 'assets/fx/' + encodeURIComponent('光箭') + '/167-0_' + fl + '.png');
                for (var ff = 0; ff < 5; ff++) this.load.image('fx_fireball_' + ff, 'assets/fx/' + encodeURIComponent('燃燒的火球') + '/171-0_' + ff + '.png');
                for (var fh = 0; fh < 6; fh++) this.load.image('fx_fireball_hit_' + fh, 'assets/fx/' + encodeURIComponent('燃燒的火球') + '/1669-1_' + fh + '.png');
                for (var fhe = 0; fhe < 11; fhe++) this.load.image('fx_heal_' + fhe, 'assets/fx/' + encodeURIComponent('初級治癒術') + '/744-0_' + (fhe * 2) + '.png');
                for (var fp = 0; fp < 11; fp++) this.load.image('fx_precise_' + fp, 'assets/fx/' + encodeURIComponent('精準目標') + '/1765-0_' + (fp * 3) + '.png');
                for (var ft = 0; ft < 7; ft++) this.load.image('fx_teleport_' + ft, 'assets/fx/' + encodeURIComponent('傳送術') + '/169-0_' + ft + '.png');

                // 4. 原版畫風忠實高清化場景與選用全 HD 角色/怪物套件（assets/hd/）
                this.load.image('hd_tile_grass', 'assets/hd/tiles/grass_hd.webp');
                this.load.image('hd_tile_cobble', 'assets/hd/tiles/cobble_hd.webp');
                this.load.image('hd_tile_water', 'assets/hd/tiles/water_hd.webp');
                this.load.image('hd_tile_dungeon_floor', 'assets/hd/tiles/dungeon_floor_hd.webp');
                this.load.image('hd_prop_tree', 'assets/hd/tiles/oak_tree_hd.webp');
                this.load.image('hd_prop_pillar', 'assets/hd/tiles/ruin_pillar_hd.webp');
                this.load.image('hd_prop_wall', 'assets/hd/tiles/stone_wall_hd.webp');
                this.load.image('hd_prop_dungeon_pillar', 'assets/hd/tiles/dungeon_pillar_hd.webp');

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
            },

            queueAppearanceAssets: function (app) {
                if (!this._loadedAppearances) this._loadedAppearances = new Set();
                var added = 0;
                if (app && app.morph) {
                    var mKey = 'morph:' + app.morph;
                    if (!this._loadedAppearances.has(mKey)) {
                        this._loadedAppearances.add(mKey);
                        ['2', 'F', ''].forEach(function (sfx) {
                            var folder = app.morph + sfx;
                            var mb = 'assets/morphanim/' + encodeURIComponent(folder) + '/';
                            for (var fi = 0; fi < 3; fi++) {
                                var k1 = 'mrp_' + app.morph + '_' + sfx + '_idle_' + fi;
                                if (!this.textures.exists(k1)) { this.load.image(k1, mb + 'idle_' + fi + '.png'); added++; }
                            }
                            for (var fa = 0; fa < 5; fa++) {
                                var k2 = 'mrp_' + app.morph + '_' + sfx + '_atk_' + fa;
                                if (!this.textures.exists(k2)) { this.load.image(k2, mb + 'attack_' + fa + '.png'); added++; }
                            }
                        }, this);
                    }
                }
                var av = (app && app.avatar) ? app.avatar : '王子';
                var wk = (app && app.wpnKey) ? app.wpnKey : 'sword1';
                var cKey = 'class:' + av + ':' + wk;
                if (!this._loadedAppearances.has(cKey)) {
                    this._loadedAppearances.add(cKey);
                    for (var d = 0; d < 8; d++) {
                        var folder = iso.classAnimFolder(av, d);
                        var base = 'assets/classanim/' + encodeURIComponent(folder) + '/';
                        var ik = 'cls_' + av + '_' + wk + '_idle_' + d;
                        if (!this.textures.exists(ik)) { this.load.image(ik, base + wk + '_idle_0.png'); added++; }
                        for (var f = 0; f < 4; f++) {
                            var wtk = 'cls_' + av + '_' + wk + '_walk_' + d + '_' + f;
                            if (!this.textures.exists(wtk)) { this.load.image(wtk, base + wk + '_walk_' + f + '.png'); added++; }
                        }
                        for (var a = 0; a < 4; a++) {
                            var ak = 'cls_' + av + '_' + wk + '_atk_' + d + '_' + a;
                            if (!this.textures.exists(ak)) { this.load.image(ak, base + wk + '_attack_' + a + '.png'); added++; }
                        }
                    }
                }
                return added;
            },

            ensureAppearanceLoaded: function (app) {
                var added = this.queueAppearanceAssets(app);
                if (added > 0 && !this.load.isLoading()) {
                    this.load.start();
                }
            },

            spawnSpriteFx: function (prefix, frameCount, wx, wy, opts) {
                opts = opts || {};
                if (!this.textures.exists(prefix + '_0')) return;
                var img = this.add.image(wx, wy, prefix + '_0')
                    .setOrigin(opts.ox != null ? opts.ox : 0.5, opts.oy != null ? opts.oy : 0.65)
                    .setScale(opts.scale || 1.0)
                    .setDepth(opts.depth || 506000);
                if (opts.addBlend !== false) img.setBlendMode(PhaserLib.BlendModes.ADD);
                this.spriteFxList.push({
                    img: img,
                    prefix: prefix,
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

            create: function () {
                sceneRef = this;
                this.cameras.main.setBackgroundColor('#090f1d');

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

                this.playerShadow = this.add.ellipse(0, 0, 38, 16, 0x000000, 0.44);
                var initClsKey = 'cls_' + ui.appearance.avatar + '_' + ui.appearance.wpnKey + '_idle_4';
                var initTex = (ui.quality === 'hd' && this.textures.exists('hd_actor_royal')) ? 'hd_actor_royal'
                    : (this.textures.exists(initClsKey) ? initClsKey : null);
                if (initTex) {
                    this.playerSprite = this.add.image(0, 0, initTex);
                } else {
                    this.playerSprite = this.add.circle(0, 0, 14, 0x38bdf8);
                }
                this.playerLabel = this.add.text(0, 0, ui.appearance.morph ? ('🔥 ' + ui.appearance.morph) : ('👑 ' + ui.appearance.avatar), {
                    font: 'bold 12px system-ui, sans-serif',
                    color: '#fde68a',
                    stroke: '#020617',
                    strokeThickness: 3
                }).setOrigin(0.5, 1);

                this.mobVisuals = new Map();
                this.rebuildMobVisuals();
                this.applyQualityVisuals(ui.quality);

                this.syncPlayerVisual(0);
                var pPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                this.cameras.main.centerOn(pPos.x, pPos.y);
                this.cameras.main.setZoom(ui.zoom);
                syncHud();

                this.keys = this.input.keyboard.addKeys({
                    W: PhaserLib.Input.Keyboard.KeyCodes.W, A: PhaserLib.Input.Keyboard.KeyCodes.A,
                    S: PhaserLib.Input.Keyboard.KeyCodes.S, D: PhaserLib.Input.Keyboard.KeyCodes.D,
                    UP: PhaserLib.Input.Keyboard.KeyCodes.UP, DOWN: PhaserLib.Input.Keyboard.KeyCodes.DOWN,
                    LEFT: PhaserLib.Input.Keyboard.KeyCodes.LEFT, RIGHT: PhaserLib.Input.Keyboard.KeyCodes.RIGHT,
                    ESC: PhaserLib.Input.Keyboard.KeyCodes.ESC,
                    ONE: PhaserLib.Input.Keyboard.KeyCodes.ONE, TWO: PhaserLib.Input.Keyboard.KeyCodes.TWO,
                    THREE: PhaserLib.Input.Keyboard.KeyCodes.THREE, FOUR: PhaserLib.Input.Keyboard.KeyCodes.FOUR,
                    FIVE: PhaserLib.Input.Keyboard.KeyCodes.FIVE, SIX: PhaserLib.Input.Keyboard.KeyCodes.SIX,
                    SEVEN: PhaserLib.Input.Keyboard.KeyCodes.SEVEN, EIGHT: PhaserLib.Input.Keyboard.KeyCodes.EIGHT
                });

                var self = this;
                this.input.on('pointermove', function (pointer) {
                    var wp = self.cameras.main.getWorldPoint(pointer.x, pointer.y);
                    var tile = iso.worldToTile(wp.x, wp.y, originX, originY);
                    ui.hoverTile = (tile.u >= 0 && tile.v >= 0 && tile.u < mapData.width && tile.v < mapData.height) ? tile : null;
                });

                this.input.on('pointerdown', function (pointer) {
                    if (pointer.button !== 0 || engine.player.dead) return;
                    var wp = self.cameras.main.getWorldPoint(pointer.x, pointer.y);
                    var hitMob = self.pickMobAtWorld(wp.x, wp.y);
                    if (hitMob) {
                        engine.dispatchCommand({ type: 'select_mob', mobUid: hitMob.uid });
                        syncHud();
                        return;
                    }
                    var tile = iso.worldToTile(wp.x, wp.y, originX, originY);
                    if (tile.u >= 0 && tile.v >= 0 && tile.u < mapData.width && tile.v < mapData.height) {
                        var mr = engine.dispatchCommand({ type: 'move_tile', u: tile.u, v: tile.v });
                        if (mr.ok && mr.pathResult) {
                            var dst = mr.pathResult.path.length ? mr.pathResult.path[mr.pathResult.path.length - 1] : tile;
                            var dp = iso.gridToWorld(dst.u + 0.5, dst.v + 0.5, originX, originY);
                            self.clickMarker = { x: dp.x, y: dp.y, color: mr.pathResult.found ? 0x38bdf8 : 0xf59e0b, ttl: 0.45, maxTtl: 0.45 };
                        }
                        syncHud();
                    }
                });

                this.input.on('wheel', function (pointer, gameObjects, deltaX, deltaY) {
                    var next = ui.zoom + (deltaY > 0 ? -0.12 : 0.12);
                    ui.zoom = Math.max(0.55, Math.min(2.2, +next.toFixed(2)));
                    self.cameras.main.setZoom(ui.zoom);
                    var btn = hudLayer.querySelector('#rpg-btn-reset-cam');
                    if (btn) btn.textContent = '鏡頭 ' + ui.zoom.toFixed(2) + 'x';
                });

                ui.ready = true;
            },

            rebuildMapScene: function () {
                this.bakeGroundLayers();
                this.buildProps();
                this.rebuildMobVisuals();
                this.applyQualityVisuals(ui.quality);
                this.activeVfx = [];
                this.clickMarker = null;
                this.syncPlayerVisual(0);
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
                            var txtP = this.add.text(c.x, c.y - 16, '🌀 回村安全區', {
                                font: 'bold 11px system-ui', color: '#7dd3fc', stroke: '#020617', strokeThickness: 3
                            }).setOrigin(0.5, 1).setDepth(dKey + 1);
                            this.propObjs.push(gfx, txtP);
                        } else if (prop === P.DUNGEON_PORTAL) {
                            var dgfx = this.add.graphics().setDepth(dKey);
                            drawDiamond(dgfx, c.x, c.y, W * 0.85, H * 0.85, 0x9333ea, 0.34, 0xe879f9, 0.95);
                            dgfx.lineStyle(2, 0xfde047, 0.9);
                            dgfx.strokeEllipse(c.x, c.y, 40, 20);
                            var labelTxt = (mapData.dungeonPortal && mapData.dungeonPortal.label) ? mapData.dungeonPortal.label : '🌀 跨區傳送門';
                            var txtD = this.add.text(c.x, c.y - 18, labelTxt, {
                                font: 'bold 11px system-ui', color: '#f5d0fe', stroke: '#020617', strokeThickness: 3
                            }).setOrigin(0.5, 1).setDepth(dKey + 1);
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
                    vis.preciseRing.destroy(); vis.hpBg.destroy(); vis.hpFill.destroy(); vis.label.destroy();
                });
                this.mobVisuals.clear();

                engine.state.mobs.forEach(function (m) {
                    var shadow = this.add.ellipse(0, 0, 34, 14, 0x000000, 0.40);
                    var ring = this.add.ellipse(0, 0, 44, 21, 0xef4444, 0.16).setStrokeStyle(2, 0xef4444, 0.95).setVisible(false);
                    var preciseRing = this.add.ellipse(0, 0, 52, 25, 0xfacc15, 0.08).setStrokeStyle(2, 0xfacc15, 0.95).setVisible(false);
                    var texKey = (ui.quality === 'hd' && this.textures.exists('hd_mob_' + m.name)) ? ('hd_mob_' + m.name) : ('mob_' + m.name + '_idle_0');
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
                        sprite: sprite, shadow: shadow, ring: ring, preciseRing: preciseRing,
                        hpBg: hpBg, hpFill: hpFill, label: label, atkAnimTtl: 0
                    });
                }, this);
            },

            pickMobAtWorld: function (wx, wy) {
                var best = null, bestD = 36;
                for (var i = 0; i < engine.state.mobs.length; i++) {
                    var m = engine.state.mobs[i];
                    if (m.state === combatApi.MOB_STATES.DEAD) continue;
                    var pos = iso.gridToWorld(m.u, m.v, originX, originY);
                    var d = Math.hypot(wx - pos.x, wy - (pos.y - 24));
                    if (d < bestD) { bestD = d; best = m; }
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
                for (var i = 0; i < events.length; i++) {
                    var ev = events[i];
                    if (ev.type === 'player_attack') {
                        ui.playerAttackAnimTtl = 0.26;
                        if (allowVfx) {
                            var sp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            var tp = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                            this.activeVfx.push({ kind: 'slash', x: tp.x, y: tp.y - 20, sx: sp.x, sy: sp.y - 20, color: ev.crit ? 0xff3b30 : (ev.heavy ? 0xfacc15 : 0x7dd3fc), ttl: 0.22, maxTtl: 0.22 });
                        }
                    } else if (ev.type === 'mob_attack') {
                        var mv = this.mobVisuals.get(ev.mobUid);
                        if (mv) mv.atkAnimTtl = 0.28;
                        if (allowVfx && ev.role === 'ranged') {
                            var ms = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            var mt = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                            this.activeVfx.push({ kind: 'projectile', sx: ms.x, sy: ms.y - 24, tx: mt.x, ty: mt.y - 22, color: 0xfde047, ttl: 0.24, maxTtl: 0.24 });
                        }
                    } else if (ev.type === 'skill_cast') {
                        if (allowVfx) {
                            var s0 = iso.gridToWorld(ev.u, ev.v, originX, originY);
                            var t0 = iso.gridToWorld(ev.tu, ev.tv, originX, originY);
                            if (ev.ele === 'magic') {
                                this.spawnSpriteFx('fx_lightarrow', 4, s0.x, s0.y - 24, { sx: s0.x, sy: s0.y - 24, tx: t0.x, ty: t0.y - 22, duration: 0.28, fps: 14, scale: 1.25 });
                            } else if (ev.ele === 'fire') {
                                this.spawnSpriteFx('fx_fireball', 5, s0.x, s0.y - 26, { sx: s0.x, sy: s0.y - 26, tx: t0.x, ty: t0.y - 18, duration: 0.30, fps: 14, scale: 1.3 });
                                this.spawnSpriteFx('fx_fireball_hit', 6, t0.x, t0.y - 14, { duration: 0.48, fps: 12, scale: 1.45 });
                                this.activeVfx.push({ kind: 'aoe', x: t0.x, y: t0.y, radiusPx: (ev.radius || 2.5) * 32, color: 0xf97316, ttl: 0.45, maxTtl: 0.45 });
                            } else if (ev.ele === 'precise') {
                                this.spawnSpriteFx('fx_precise', 11, t0.x, t0.y - 54, { duration: 0.65, fps: 16, scale: 1.05 });
                            }
                        }
                        appendLog('✨ 施放【' + ev.skillName + '】', '#93c5fd');
                    } else if (ev.type === 'player_heal') {
                        var hpPos = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        this.spawnFloatingText(hpPos.x, hpPos.y - 52, '+' + ev.amount, '#4ade80', 16);
                        if (allowVfx) {
                            this.spawnSpriteFx('fx_heal', 11, hpPos.x, hpPos.y - 20, { duration: 0.65, fps: 16, scale: 1.15 });
                        }
                    } else if (ev.type === 'damage_number') {
                        var dp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        if (!ev.hit) this.spawnFloatingText(dp.x, dp.y - 50, 'MISS', '#94a3b8', 12);
                        else if (ev.target === 'player') this.spawnFloatingText(dp.x, dp.y - 52, '-' + ev.dmg, '#f87171', 15);
                        else {
                            var col = ev.crit ? '#ff3b30' : (ev.heavy ? '#fde047' : (ev.ele === 'fire' ? '#fb923c' : (ev.ele === 'magic' ? '#38bdf8' : '#ffffff')));
                            var prefix = ev.crit ? '爆擊 ' : (ev.heavy ? '重擊 ' : '');
                            this.spawnFloatingText(dp.x, dp.y - 50, prefix + ev.dmg, col, ev.crit || ev.heavy ? 18 : 14);
                        }
                    } else if (ev.type === 'mob_killed') {
                        if (saveBridge && saveBridge.getStats().liveSyncEnabled) {
                            saveBridge.commitKillEvent(ev);
                        }
                        var kp = iso.gridToWorld(ev.u, ev.v, originX, originY);
                        // 播放原版怪物死亡倒地逐幀動畫（assets/anim/<mob>/death_0..3.png）
                        if (allowVfx && ui.quality !== 'hd') {
                            this.spawnSpriteFx('mob_' + ev.mobName + '_death', 4, kp.x, kp.y, { ox: 0.5, oy: 0.84, scale: 1.08, fps: 8, duration: 0.55, addBlend: false, depth: iso.depthKey(kp.y, 2, 50) });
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

            syncPlayerVisual: function (dtSec) {
                var p = engine.player;
                var pos = iso.gridToWorld(p.u, p.v, originX, originY);
                var depth = iso.depthKey(pos.y, 2, 1);

                this.playerShadow.setPosition(pos.x, pos.y + 2).setDepth(depth - 0.5).setVisible(ui.quality !== 'powersave');

                var app = ui.appearance;
                var useHdActor = (ui.quality === 'hd') && !app.morph && this.textures.exists('hd_actor_royal');
                var bobY = 0;
                var tiltDeg = 0;
                var lungeX = 0;

                if (ui.playerAttackAnimTtl > 0) {
                    ui.playerAttackAnimTtl = Math.max(0, ui.playerAttackAnimTtl - dtSec);
                }

                if (this.playerSprite.setTexture) {
                    if (useHdActor) {
                        var isNorth = (p.dir8 === 0 || p.dir8 === 1 || p.dir8 === 2);
                        var facingLeft = isNorth ? (p.dir8 === 0) : (p.dir8 === 6 || p.dir8 === 7);
                        var isAtk = ui.playerAttackAnimTtl > 0;
                        var hdKey = 'hd_actor_royal';
                        if (isNorth) {
                            if (isAtk && this.textures.exists('hd_actor_royal_ne_atk')) hdKey = 'hd_actor_royal_ne_atk';
                            else if (this.textures.exists('hd_actor_royal_ne')) hdKey = 'hd_actor_royal_ne';
                        } else if (isAtk && this.textures.exists('hd_actor_royal_se_atk')) {
                            hdKey = 'hd_actor_royal_se_atk';
                        }
                        this.playerSprite.setTexture(hdKey).setOrigin(0.5, 0.91);
                        this.playerSprite.setFlipX(facingLeft);
                        if (isAtk) {
                            var ap = Math.sin((ui.playerAttackAnimTtl / 0.26) * Math.PI);
                            lungeX = (facingLeft ? -1 : 1) * ap * 8;
                            tiltDeg = (facingLeft ? -1 : 1) * ap * 4;
                            this.playerSprite.setScale(0.51, 0.50);
                        } else if (p.moving) {
                            ui.playerWalkBobPhase += dtSec * 14;
                            bobY = -Math.abs(Math.sin(ui.playerWalkBobPhase)) * 5.0;
                            tiltDeg = Math.sin(ui.playerWalkBobPhase) * 3.5;
                            this.playerSprite.setScale(0.50, 0.50);
                        } else {
                            var breath = 0.50 + Math.sin(performance.now() * 0.004) * 0.012;
                            this.playerSprite.setScale(0.50, breath);
                        }
                        this.playerSprite.setAngle(tiltDeg);
                    } else if (app.morph) {
                        // 原版經典變身逐幀動畫（assets/morphanim/<變身名>{2,F,''}）
                        var sfx3 = ANIM_DIR_SFX3[p.dir8] != null ? ANIM_DIR_SFX3[p.dir8] : '';
                        this.playerSprite.setOrigin(0.5, 0.78).setFlipX(false).setAngle(0);
                        var mScale = 1.05;
                        if (ui.playerAttackAnimTtl > 0) {
                            var maf = Math.min(4, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * 5));
                            var mak = 'mrp_' + app.morph + '_' + sfx3 + '_atk_' + maf;
                            if (this.textures.exists(mak)) this.playerSprite.setTexture(mak);
                            this.playerSprite.setScale(mScale);
                        } else {
                            ui.playerAnimTimer += dtSec;
                            if (ui.playerAnimTimer >= (p.moving ? 0.10 : 0.24)) {
                                ui.playerAnimTimer = 0;
                                ui.playerFrameIdx = (ui.playerFrameIdx + 1) % 3;
                            }
                            if (p.moving) {
                                ui.playerWalkBobPhase += dtSec * 14;
                                bobY = -Math.abs(Math.sin(ui.playerWalkBobPhase)) * 3.2;
                            }
                            var mik = 'mrp_' + app.morph + '_' + sfx3 + '_idle_' + ui.playerFrameIdx;
                            if (this.textures.exists(mik)) this.playerSprite.setTexture(mik);
                            this.playerSprite.setScale(mScale);
                        }
                    } else {
                        // 原版 16 職業 × 全武器 8 方向逐幀精靈（HD-2D 原味預設）
                        var pScale = ui.quality === 'hd2d' ? 1.12 : 0.94;
                        this.playerSprite.setOrigin(0.5, 0.72).setFlipX(false).setAngle(0);
                        var av = app.avatar || '王子';
                        var wk = app.wpnKey || 'sword1';
                        if (ui.playerAttackAnimTtl > 0) {
                            var af = Math.min(3, Math.floor((1 - ui.playerAttackAnimTtl / 0.26) * 4));
                            var ak = 'cls_' + av + '_' + wk + '_atk_' + p.dir8 + '_' + af;
                            if (this.textures.exists(ak)) this.playerSprite.setTexture(ak);
                            this.playerSprite.setScale(pScale);
                        } else if (p.moving) {
                            ui.playerAnimTimer += dtSec;
                            if (ui.playerAnimTimer >= 0.11) { ui.playerAnimTimer = 0; ui.playerFrameIdx = (ui.playerFrameIdx + 1) % 4; }
                            var wkKey = 'cls_' + av + '_' + wk + '_walk_' + p.dir8 + '_' + ui.playerFrameIdx;
                            if (this.textures.exists(wkKey)) this.playerSprite.setTexture(wkKey);
                            this.playerSprite.setScale(pScale);
                        } else {
                            var ik = 'cls_' + av + '_' + wk + '_idle_' + p.dir8;
                            if (this.textures.exists(ik)) this.playerSprite.setTexture(ik);
                            var cBreath = ui.quality === 'powersave' ? pScale : (pScale + Math.sin(performance.now() * 0.004) * 0.014);
                            this.playerSprite.setScale(pScale, cBreath);
                        }
                    }
                }

                this.playerSprite.setPosition(pos.x + lungeX, pos.y + bobY).setDepth(depth).setAlpha(p.dead ? 0.35 : 1);
                this.playerLabel.setPosition(pos.x, pos.y - (useHdActor ? 80 : (app.morph ? 74 : 66))).setDepth(depth + 0.3);

                for (var i = 0; i < this.occluders.length; i++) {
                    var oc = this.occluders[i];
                    var behind = (oc.footY > pos.y) && Math.abs(oc.u - p.u) < 1.8 && Math.abs(oc.v - p.v) < 1.8;
                    oc.obj.setAlpha(behind ? 0.42 : 1.0);
                }
            },

            syncMobVisuals: function (time, dtSec) {
                var tNow = time * 0.003;
                var isFullHd = ui.quality === 'hd';
                var isPowerSave = ui.quality === 'powersave';

                for (var i = 0; i < engine.state.mobs.length; i++) {
                    var m = engine.state.mobs[i];
                    var vis = this.mobVisuals.get(m.uid);
                    if (!vis) continue;
                    var alive = m.state !== combatApi.MOB_STATES.DEAD;
                    vis.sprite.setVisible(alive);
                    vis.shadow.setVisible(alive && !isPowerSave);
                    vis.hpBg.setVisible(alive);
                    vis.hpFill.setVisible(alive);
                    vis.label.setVisible(alive);
                    vis.ring.setVisible(alive && engine.state.targetMobUid === m.uid);
                    vis.preciseRing.setVisible(alive && m.preciseUntil > 0);
                    if (!alive) continue;

                    var pos = iso.gridToWorld(m.u, m.v, originX, originY);
                    var depth = iso.depthKey(pos.y, 2, 100 + i);
                    vis.shadow.setPosition(pos.x, pos.y + 2).setDepth(depth - 0.5);
                    vis.ring.setPosition(pos.x, pos.y + 2).setDepth(depth - 0.4);
                    vis.preciseRing.setPosition(pos.x, pos.y + 2).setDepth(depth - 0.35);

                    var hdKey = 'hd_mob_' + m.name;
                    var useMobHd = isFullHd && this.textures.exists(hdKey);
                    var lungeY = 0;

                    if (vis.atkAnimTtl > 0) vis.atkAnimTtl = Math.max(0, vis.atkAnimTtl - dtSec);

                    if (vis.sprite.setTexture) {
                        if (useMobHd) {
                            vis.sprite.setTexture(hdKey).setOrigin(0.5, 0.91);
                            var baseHdScale = m.role === 'elite' ? 0.50 : 0.48;
                            var faceRight = (m.dir8 === 2 || m.dir8 === 3 || m.dir8 === 4);
                            vis.sprite.setFlipX(faceRight);
                            var pulse = isPowerSave ? 1 : (1 + Math.sin(tNow + m.phase) * 0.025);
                            if (vis.atkAnimTtl > 0) lungeY = -Math.sin((vis.atkAnimTtl / 0.28) * Math.PI) * 7;
                            vis.sprite.setScale(baseHdScale, baseHdScale * pulse);
                        } else {
                            // 原版 551 怪物逐幀動態（HD-2D 原味預設：idle 循環＋完整 attack 逐幀）
                            vis.sprite.setOrigin(0.5, 0.85);
                            var faceRightC = (m.dir8 === 2 || m.dir8 === 3 || m.dir8 === 4);
                            vis.sprite.setFlipX(faceRightC);
                            if (vis.atkAnimTtl > 0) {
                                var maf = Math.min(3, Math.floor((1 - vis.atkAnimTtl / 0.28) * 4));
                                var mak = 'mob_' + m.name + '_atk_' + maf;
                                if (this.textures.exists(mak)) vis.sprite.setTexture(mak);
                            } else {
                                var idleIdx = isPowerSave ? 0 : (Math.floor((time * 0.0045) + m.phase) % 3);
                                var mik = 'mob_' + m.name + '_idle_' + idleIdx;
                                if (this.textures.exists(mik)) vis.sprite.setTexture(mik);
                                else if (this.textures.exists('mob_' + m.name + '_idle_0')) vis.sprite.setTexture('mob_' + m.name + '_idle_0');
                            }
                            var baseScale = ui.quality === 'hd2d' ? (m.role === 'elite' ? 1.12 : 1.02) : (m.role === 'elite' ? 0.92 : 0.80);
                            vis.sprite.setScale(baseScale);
                        }
                        if (vis.sprite.setTint && vis.sprite.clearTint) {
                            if (m.hurtFlash > 0) vis.sprite.setTint(0xff6b6b);
                            else vis.sprite.clearTint();
                        }
                    }

                    vis.sprite.setPosition(pos.x, pos.y + lungeY).setDepth(depth);
                    var headOffset = useMobHd ? (m.role === 'elite' ? 96 : 74) : (ui.quality === 'hd2d' ? (m.role === 'elite' ? 68 : 56) : (m.role === 'elite' ? 58 : 44));
                    var ratio = Math.max(0, Math.min(1, m.hp / Math.max(1, m.maxHp)));
                    vis.hpBg.setPosition(pos.x, pos.y - headOffset).setDepth(depth + 0.15);
                    vis.hpFill.setPosition(pos.x - 20, pos.y - headOffset).setScale(ratio, 1).setDepth(depth + 0.2);
                    vis.label.setPosition(pos.x, pos.y - headOffset - 6).setDepth(depth + 0.25);
                }
            },

            update: function (time, deltaMs) {
                var realDtMs = deltaMs;
                if (ui.lastFrameTime > 0) {
                    var rawDt = time - ui.lastFrameTime;
                    if (rawDt > 0 && rawDt < 500) {
                        realDtMs = rawDt;
                        ui.frameIntervals.push(rawDt);
                        if (ui.frameIntervals.length > 180) ui.frameIntervals.shift();
                    }
                }
                ui.lastFrameTime = time;

                var dtSec = Math.min(realDtMs, 100) / 1000;
                var typing = isTypingElement(document.activeElement);

                if (!typing) {
                    if (PhaserLib.Input.Keyboard.JustDown(this.keys.ESC)) {
                        engine.dispatchCommand({ type: 'cancel' });
                        syncHud();
                    }
                    var slotKeys = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT'];
                    for (var si = 0; si < slotKeys.length; si++) {
                        if (PhaserLib.Input.Keyboard.JustDown(this.keys[slotKeys[si]])) {
                            engine.dispatchCommand({ type: 'use_hotbar', slot: si + 1 });
                            syncHud();
                        }
                    }

                    var kbDx = 0, kbDy = 0;
                    if (this.keys.W.isDown || this.keys.UP.isDown) kbDy -= 1;
                    if (this.keys.S.isDown || this.keys.DOWN.isDown) kbDy += 1;
                    if (this.keys.A.isDown || this.keys.LEFT.isDown) kbDx -= 1;
                    if (this.keys.D.isDown || this.keys.RIGHT.isDown) kbDx += 1;
                    if ((kbDx !== 0 || kbDy !== 0) && !engine.player.dead) {
                        engine.state.path = [];
                        var du = kbDx + kbDy, dv = kbDy - kbDx;
                        var len = Math.hypot(du, dv) || 1;
                        var step = engine.player.speedTilesPerSec * dtSec;
                        var nu = engine.player.u + (du / len) * step;
                        var nv = engine.player.v + (dv / len) * step;
                        engine.player.dir8 = iso.screenVecToDir8(kbDx, kbDy);
                        if (mapData.isWalkable(Math.floor(nu), Math.floor(engine.player.v))) engine.player.u = nu;
                        if (mapData.isWalkable(Math.floor(engine.player.u), Math.floor(nv))) engine.player.v = nv;
                        engine.player.moving = true;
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

                this.syncPlayerVisual(dtSec);
                this.syncMobVisuals(time, dtSec);

                var targetPos = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                var cam = this.cameras.main;
                cam.scrollX += (targetPos.x - cam.width / 2 - cam.scrollX) * Math.min(1, dtSec * 8);
                cam.scrollY += (targetPos.y - cam.height / 2 - cam.scrollY) * Math.min(1, dtSec * 8);

                this.renderOverlaysAndVfx(dtSec);

                if (Math.floor(time / 200) !== this._lastHudBucket) {
                    this._lastHudBucket = Math.floor(time / 200);
                    syncHud();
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

                if (ui.hoverTile) {
                    var hc = iso.gridToWorld(ui.hoverTile.u + 0.5, ui.hoverTile.v + 0.5, originX, originY);
                    var ok = mapData.isWalkable(ui.hoverTile.u, ui.hoverTile.v);
                    drawDiamond(og, hc.x, hc.y, W, H, ok ? 0x38bdf8 : 0xef4444, 0.16, ok ? 0x7dd3fc : 0xf87171, 0.85);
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
                        var pw = iso.gridToWorld(engine.state.path[i].u + 0.5, engine.state.path[i].v + 0.5, originX, originY);
                        og.lineTo(pw.x, pw.y);
                    }
                    og.strokePath();
                    for (var j = 0; j < engine.state.path.length; j++) {
                        var dw = iso.gridToWorld(engine.state.path[j].u + 0.5, engine.state.path[j].v + 0.5, originX, originY);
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
                        vg.fillStyle(fx.color, 0.95); vg.fillCircle(px, py, 5);
                        vg.lineStyle(2, fx.color, 0.55);
                        vg.lineBetween(fx.sx + (fx.tx - fx.sx) * Math.max(0, p - 0.25), fx.sy + (fx.ty - fx.sy) * Math.max(0, p - 0.25), px, py);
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
                    var fIdx = Math.min(sfx.frameCount - 1, Math.floor(sfx.elapsed * sfx.fps));
                    var fKey = sfx.prefix + '_' + fIdx;
                    if (this.textures.exists(fKey)) sfx.img.setTexture(fKey);
                    sfx.img.setPosition(sfx.sx + (sfx.tx - sfx.sx) * frac, sfx.sy + (sfx.ty - sfx.sy) * frac);
                    if (frac > 0.78) sfx.img.setAlpha(Math.max(0, 1 - (frac - 0.78) / 0.22));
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
            ui.zoom = 1.0;
            if (sceneRef && sceneRef.cameras && sceneRef.cameras.main) sceneRef.cameras.main.setZoom(1.0);
            this.textContent = '鏡頭 1.00x';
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
