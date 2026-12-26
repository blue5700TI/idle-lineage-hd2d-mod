/**
 * rpg/rpg-scene-hud.js — 2D 斜角 RPG DOM 模板、雙龍 HUD、小地圖、快捷列、選王殿堂與戰報控制器
 *
 * 由 rpg/rpg-scene.js 抽離（零行為變更），提供 buildHudHtml() 與 createHudController(ctx)。
 */
(function (root) {
    'use strict';

    function buildHudHtml(opts) {
        var embeddedClient = !!(opts && opts.embeddedClient);
        var mapData = opts && opts.mapData;
        var initialQuality = (opts && opts.initialQuality) || 'hd2d';
        var initialMorph = (opts && opts.initialMorph) || null;
        var QUALITY_LABELS = (opts && opts.QUALITY_LABELS) || {};
        var options = (opts && opts.options) || {};
        var hallState = (opts && opts.hallState) || {};
        // 高清 1536x176 忠實還原官方《天堂：經典版》雙龍角血魔橫樑（2x Retina，去背雙槽並保留垂墜金色龍鬚）
        var DRAGON_BAR_FRAME_HTML = '<img id="rpg-dragon-bar-img" src="rpg/ui/l1_dragon_bar_hd.png?v=l1hd1" alt="" draggable="false">';
        return [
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
            '  <div id="rpg-rush-strip"><span id="rpg-rush-stage-txt">連戰 1/3</span><span id="rpg-rush-bless-pills" class="rpg-rush-bless-pills"></span></div>',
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
            '  <div id="rpg-part-break-wrap">',
            '    <div id="rpg-part-break-label">破綻部位</div>',
            '    <div id="rpg-part-break-track"><div id="rpg-part-break-bar"></div></div>',
            '  </div>',
            '  <div id="rpg-reflect-wall-banner"></div>',
            '  <div id="rpg-frost-banner">藥水霜化中：喝水恢復減半</div>',
            '  <div id="rpg-debuff-strip"></div>',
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
            '</div>',
            '<div id="rpg-rush-blessing-modal">',
            '  <div id="rpg-rush-blessing-card">',
            '    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:1px solid #6b5634;padding-bottom:8px">',
            '      <strong id="rpg-rush-blessing-title" style="font-size:16px;color:#fef08a;letter-spacing:0.6px">連戰通關｜選擇一項天堂祝福</strong>',
            '      <span id="rpg-rush-blessing-sub" style="font-size:11.5px;color:#d6c39a">全隊整補 35% 生命／魔力</span>',
            '    </div>',
            '    <div id="rpg-rush-blessing-body" class="rpg-rush-pick-grid"></div>',
            '  </div>',
            '</div>'
        ].join('');
    }

    function createHudController(ctx) {
        var D = ctx.D;
        var readSandboxPlayerPreset = D.readSandboxPlayerPreset;
        var COMPANION_PRESET_ORDER = D.COMPANION_PRESET_ORDER;
        var COMPANION_PRESET_LABELS = D.COMPANION_PRESET_LABELS;
        var TACTIC_MODE_LABELS = D.TACTIC_MODE_LABELS;
        var buildPresetCompanions = D.buildPresetCompanions;
        var readCompanionsFromPlayer = D.readCompanionsFromPlayer;
        var QUALITY_ORDER = D.QUALITY_ORDER;
        var QUALITY_LABELS = D.QUALITY_LABELS;
        var CLASSIC_HOTBAR_ICONS = D.CLASSIC_HOTBAR_ICONS;
        var L1_PIXEL_FONT_STACK = D.L1_PIXEL_FONT_STACK;
        var BASE_WALK_SPEED = D.BASE_WALK_SPEED;
        var MORPH_WALK_SPEED = D.MORPH_WALK_SPEED;
        var MORPH_PRESETS = D.MORPH_PRESETS;

        var runtime = ctx.runtime;
        var embeddedClient = ctx.embeddedClient;
        var iso = ctx.iso;
        var maps = ctx.maps;
        var combatApi = ctx.combatApi;
        var bossHallApi = ctx.bossHallApi;
        var resolveLedgerScopeKey = ctx.resolveLedgerScopeKey;
        var bossHallLedger = ctx.bossHallLedger;
        var hallState = ctx.hallState;
        var options = ctx.options;
        var initialQuality = ctx.initialQuality;
        var initialMorph = ctx.initialMorph;
        var initialWpnKey = ctx.initialWpnKey;
        var initialPartyPreset = ctx.initialPartyPreset;
        var originX = ctx.originX;
        var originY = ctx.originY;
        var H = ctx.H;
        var avatarName = ctx.avatarName;
        var sharedBuffDockEl = ctx.sharedBuffDockEl;
        var hudLayer = ctx.hudLayer;
        var engine = ctx.engine;
        var saveBridge = ctx.saveBridge;

        var mapTitleEl = hudLayer.querySelector('#rpg-map-title');
        var badgeModeEl = hudLayer.querySelector('#rpg-badge-mode');
        var bossHallBtnEl = hudLayer.querySelector('#rpg-btn-boss-hall');
        var bossHallModalEl = hudLayer.querySelector('#rpg-boss-hall-modal');
        var bossHallBodyEl = hudLayer.querySelector('#rpg-hall-body');
        var battleReportModalEl = hudLayer.querySelector('#rpg-battle-report-modal');
        var battleReportTitleEl = hudLayer.querySelector('#rpg-report-title');
        var battleReportBodyEl = hudLayer.querySelector('#rpg-report-body');
        var rushBlessingModalEl = hudLayer.querySelector('#rpg-rush-blessing-modal');
        var rushBlessingTitleEl = hudLayer.querySelector('#rpg-rush-blessing-title');
        var rushBlessingSubEl = hudLayer.querySelector('#rpg-rush-blessing-sub');
        var rushBlessingBodyEl = hudLayer.querySelector('#rpg-rush-blessing-body');
        var rushStripEl = hudLayer.querySelector('#rpg-rush-strip');
        var rushStageTxtEl = hudLayer.querySelector('#rpg-rush-stage-txt');
        var rushBlessPillsEl = hudLayer.querySelector('#rpg-rush-bless-pills');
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
        ctx.hotbarEl = (embeddedClient && root.L1_DOCK && typeof root.L1_DOCK.getHotbarElement === 'function' && root.L1_DOCK.getHotbarElement()) || hudLayer.querySelector('#rpg-hotbar');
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
        var partBreakWrapEl = hudLayer.querySelector('#rpg-part-break-wrap');
        var partBreakLabelEl = hudLayer.querySelector('#rpg-part-break-label');
        var partBreakBarEl = hudLayer.querySelector('#rpg-part-break-bar');
        var reflectWallBannerEl = hudLayer.querySelector('#rpg-reflect-wall-banner');
        var frostBannerEl = hudLayer.querySelector('#rpg-frost-banner');
        var debuffStripEl = hudLayer.querySelector('#rpg-debuff-strip');
        var tacBarEl = hudLayer.querySelector('#rpg-tactical-bar');
        var tacTeleBtnEl = hudLayer.querySelector('#rpg-tac-tele');
        var tacShieldBtnEl = hudLayer.querySelector('#rpg-tac-shield');
        var tacScatterBtnEl = hudLayer.querySelector('#rpg-tac-scatter');
        ctx.lastFormalCommitOk = true;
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
            zoom: (ctx.mapData && ctx.mapData.isBossHall) ? 1.25 : 1.0,
            manualZoomLocked: false,
            lockOpeningFocus: !!(ctx.mapData && ctx.mapData.isBossHall),
            openingCamBlend: (ctx.mapData && ctx.mapData.isBossHall) ? 1.0 : 0,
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
            if (ui.rushModalOpen) return { ok: false, reason: 'rush_modal_open' };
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
            if (ui.rushModalOpen) return { ok: false, reason: 'rush_modal_open' };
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
            if (ui.rushModalOpen) return { ok: false, reason: 'rush_modal_open' };
            var r = engine.dispatchCommand({ type: 'cast_tactical_shield' });
            if (r && !r.ok) {
                if (r.reason === 'no_shield_skill') showToast('尚未習得聖結界／反擊屏障／絕對屏障', '#cbd5e1');
                else if (r.reason === 'silenced') showToast('沉默中！暫時無法施放護盾法術', '#e879f9');
                else if (r.reason === 'cooldown') showToast('護盾冷卻中（' + (r.cdLeft || 0) + 's）', '#fde047');
                else if (r.reason === 'no_mp') showToast('魔力不足，無法施放護盾', '#93c5fd');
            }
            syncHud();
            return r;
        }

        function triggerSquadScatterAction() {
            if (ui.rushModalOpen) return { ok: false, reason: 'rush_modal_open' };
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
            if (ui.rushModalOpen) return { ok: false, reason: 'rush_modal_open' };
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
                } else if (r.reason === 'oath_potion_limit') {
                    showToast('斷水霜蝕之誓：本場藥水額度已用盡！', '#38bdf8');
                } else if (r.reason === 'stunned') {
                    showToast('暈眩中，只能喝藥水', '#a5b4fc');
                } else if (r.reason === 'silenced') {
                    showToast('沉默中！暫時無法施法（仍可平砍／喝水／瞬移）', '#e879f9');
                }
            }
            syncHud();
            return r;
        }

        function rebuildHotbarButtons() {
            ctx.hotbarEl.innerHTML = '';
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
                    ctx.hotbarEl.appendChild(btn);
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
                    ctx.hotbarEl.appendChild(btn);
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
                ctx.hotbarEl.appendChild(btn);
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
                if (ctx.sceneRef) {
                    if (ctx.sceneRef.queueCompanionAssets) {
                        var addedLive = ctx.sceneRef.queueCompanionAssets(livePartyNow, { criticalOnly: false });
                        if (addedLive > 0 && ctx.sceneRef._kickLoader) ctx.sceneRef._kickLoader();
                    }
                    if (ctx.sceneRef.rebuildCompanionVisuals) ctx.sceneRef.rebuildCompanionVisuals();
                    if (ctx.sceneRef.applyQualityVisuals) ctx.sceneRef.applyQualityVisuals(ui.quality);
                }
            } else if (ui.partyPreset !== 'live_party' && engine.setCompanions) {
                var scaledComps = buildPresetCompanions(ui.partyPreset, p.lv);
                engine.setCompanions(scaledComps);
                if (ctx.sceneRef) {
                    if (ctx.sceneRef.queueCompanionAssets) {
                        var added = ctx.sceneRef.queueCompanionAssets(scaledComps, { criticalOnly: false });
                        if (added > 0 && ctx.sceneRef._kickLoader) ctx.sceneRef._kickLoader();
                    }
                    if (ctx.sceneRef.rebuildCompanionVisuals) ctx.sceneRef.rebuildCompanionVisuals();
                    if (ctx.sceneRef.applyQualityVisuals) ctx.sceneRef.applyQualityVisuals(ui.quality);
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
            if (ctx.mapData && ctx.mapData.isBossHall) {
                showToast('討伐殿堂場內鎖定正式／練習資格，請返回選王畫面重新進場', '#fbbf24');
                appendLog('討伐殿堂場內不可切換正式／練習互通（防資格混用與異常回血）。', '#fbbf24');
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
                already_owned: '角色已持有此物品，無需重複兌換',
                already_exchanged: '本角色已兌換過此品項（每件限一次）',
                insufficient_sigils: '該王討伐印記不足',
                not_exchangeable: '此品項不在印記兌換目錄中',
                gain_item_failed: '背包空間不足或無法寫入物品，印記已自動退還',
                save_failed: '存檔寫入失敗，印記與物品已自動回滾',
                invalid_difficulty: '難度參數無效，正式挑戰僅支援原版真身或英雄強化',
                ledger_save_failed: '討伐帳本寫入失敗，請檢查瀏覽器儲存空間',
                rush_modal_open: '請先選擇天堂祝福再進行戰鬥操作',
                transaction_failed: '無法取得儲存鎖或交易未完成，印記已自動保留',
                exchange_in_progress: '正在處理前一次兌換，請稍候',
                warehouse_unreadable: '目前無法讀取倉庫資料，暫時中止兌換以防重複',
                boss_hall_unavailable: '討伐殿堂模組尚未載入',
                no_ledger: '尚未讀取到討伐帳本資料',
                no_boss_intel: '目前尚未持有此首領的王蹤情報',
                no_bridge: '正式存檔橋接模組尚未就緒'
            };
            return (reason && map[reason]) || '寫入權限受限或尚未載入角色，請稍後再試';
        }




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
            kurt: 'music125',
            giltas: 'music133'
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
                if (root.L1_AUDIO && typeof root.L1_AUDIO.exitRpgBgm === 'function' && !ctx.getActiveSession()) {
                    try { root.L1_AUDIO.exitRpgBgm(); } catch (e) {}
                }
            },
            playForMap: function (mData) {
                var track = this.resolveTrackForMap(mData || ctx.mapData);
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
                        if (ui.bgmEnabled) rpgBgm.playForMap(ctx.mapData);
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
            if (!mmBaseCtx || !ctx.mapData) return;
            var cw = mmBaseCanvas.width;
            var ch = mmBaseCanvas.height;
            var cellW = cw / ctx.mapData.width;
            var cellH = ch / ctx.mapData.height;
            var G = maps.GROUND;
            var P = maps.PROP;
            var isDungeon = ctx.mapData.theme === 'dungeon';
            var arenaTheme = ctx.mapData.isBossHall ? (ctx.mapData.arenaTheme || '') : '';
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
            for (var u = 0; u < ctx.mapData.width; u++) {
                for (var v = 0; v < ctx.mapData.height; v++) {
                    var g = ctx.mapData.getGround(u, v);
                    var p = ctx.mapData.getProp(u, v);
                    var blocked = !ctx.mapData.isWalkable(u, v);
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
                if (ctx.mapData.altarCenter) {
                    var ax = (ctx.mapData.altarCenter.u + 0.5) * cellW;
                    var ay = (ctx.mapData.altarCenter.v + 0.5) * cellH;
                    mmBaseCtx.strokeStyle = 'rgba(138,28,22,0.78)';
                    mmBaseCtx.lineWidth = 1.4;
                    mmBaseCtx.beginPath(); mmBaseCtx.arc(ax, ay, 14, 0, Math.PI * 2); mmBaseCtx.stroke();
                    mmBaseCtx.font = '12px ' + L1_PIXEL_FONT_STACK;
                    mmBaseCtx.fillStyle = '#5e1610';
                    mmBaseCtx.textAlign = 'center';
                    mmBaseCtx.fillText('王位', ax, Math.max(13, ay - 16));
                }
                if (Array.isArray(ctx.mapData.coverPillars) && ctx.mapData.coverPillars.length) {
                    mmBaseCtx.fillStyle = '#332312';
                    mmBaseCtx.strokeStyle = '#efe2c0';
                    mmBaseCtx.lineWidth = 0.8;
                    for (var cpi = 0; cpi < ctx.mapData.coverPillars.length; cpi++) {
                        var cp = ctx.mapData.coverPillars[cpi];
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
            if (!mmCtx || ui.minimapCollapsed || !ctx.mapData) return;
            var cw = mmCanvas.width;
            var ch = mmCanvas.height;
            var cellW = cw / ctx.mapData.width;
            var cellH = ch / ctx.mapData.height;
            var isParch = ui.minimapMode === 'parchment';
            mmCtx.drawImage(mmBaseCanvas, 0, 0);

            if (ctx.mapData.portalPoint) {
                var ptx = (ctx.mapData.portalPoint.u + 0.5) * cellW;
                var pty = (ctx.mapData.portalPoint.v + 0.5) * cellH;
                mmCtx.fillStyle = isParch ? '#3b5998' : '#38bdf8';
                mmCtx.beginPath();
                mmCtx.arc(ptx, pty, isParch ? 4.2 : 3.4, 0, Math.PI * 2);
                mmCtx.fill();
            }
            var portalList = Array.isArray(ctx.mapData.portals) && ctx.mapData.portals.length
                ? ctx.mapData.portals
                : (ctx.mapData.dungeonPortal ? [ctx.mapData.dungeonPortal] : []);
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
                var gu = Math.max(0.5, Math.min(ctx.mapData.width - 0.5, rx * ctx.mapData.width));
                var gv = Math.max(0.5, Math.min(ctx.mapData.height - 0.5, ry * ctx.mapData.height));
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
            if (ctx.sceneRef && ctx.sceneRef.applyQualityVisuals) {
                ctx.sceneRef.applyQualityVisuals(nextQuality);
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
            if (ctx.sceneRef) {
                if (ctx.sceneRef.playerLabel) {
                    ctx.sceneRef.playerLabel.setText(ui.appearance.morph ? String(ui.appearance.morph) : String(ui.appearance.avatar));
                }
                if (ctx.sceneRef.ensureAppearanceLoaded) {
                    ctx.sceneRef.ensureAppearanceLoaded(ui.appearance);
                }
                if (ctx.sceneRef.spawnSpriteFx && ui.quality !== 'powersave') {
                    var pp = iso.gridToWorld(engine.player.u, engine.player.v, originX, originY);
                    ctx.sceneRef.spawnSpriteFx('fx_teleport', 7, pp.x, pp.y - 18, { scale: 1.15, fps: 16 });
                }
                rpgSfx.playSpell('傳送術');
            }
            appendLog('外觀已切換為【' + (ui.appearance.morph ? ('變身：' + ui.appearance.morph) : (ui.appearance.avatar + ' / ' + ui.appearance.wpnKey)) + '】', '#fde68a');
            return Object.assign({}, ui.appearance);
        }

        function applyCompanionPreset(presetId) {
            var nextId = presetId;
            var liveNow = readCompanionsFromPlayer();
            if (ctx.hasLiveRole) nextId = 'live_party';
            if (!nextId) {
                var orderP = liveNow.length > 0 ? ['live_party'].concat(COMPANION_PRESET_ORDER) : COMPANION_PRESET_ORDER;
                var curPIdx = orderP.indexOf(ui.partyPreset);
                nextId = orderP[(curPIdx + 1) % orderP.length];
            }
            ui.partyPreset = nextId;
            var nextList = nextId === 'live_party' ? liveNow : buildPresetCompanions(nextId, engine.player.lv);
            if (engine.setCompanions) engine.setCompanions(nextList);
            if (ctx.sceneRef) {
                if (ctx.sceneRef.queueCompanionAssets) {
                    var cAdded = ctx.sceneRef.queueCompanionAssets(nextList, { criticalOnly: false });
                    if (cAdded > 0 && ctx.sceneRef._kickLoader) ctx.sceneRef._kickLoader();
                }
                if (ctx.sceneRef.rebuildCompanionVisuals) ctx.sceneRef.rebuildCompanionVisuals();
                if (ctx.sceneRef.applyQualityVisuals) ctx.sceneRef.applyQualityVisuals(ui.quality);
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
            if (w > 0.001 && ctx.mapData && ctx.mapData.isBossHall && ctx.mapData.altarCenter) {
                // 鎖定靜態祭壇圓心（不追蹤會晃動的 BOSS 活體座標），兼顧王的完整身影與石橋主角，並杜絕載入漂移
                var isThunderSpire = (ctx.mapData.bossId === 'blackelder' || ctx.mapData.bossId === 'elder');
                var isShortBlackElder = (isThunderSpire && typeof window !== 'undefined' && window.innerHeight > 600 && window.innerHeight < 880);
                var baseWeight = isShortBlackElder ? 0.65 : (isThunderSpire ? 0.54 : 0.58);
                var bw = baseWeight * w;
                return iso.gridToWorld(
                    pu * (1 - bw) + ctx.mapData.altarCenter.u * bw,
                    pv * (1 - bw) + ctx.mapData.altarCenter.v * bw,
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
                || (rushBlessingModalEl && rushBlessingModalEl.style.display === 'flex')
                || (exitModalEl && exitModalEl.style.display === 'flex')
            );
            document.documentElement.classList.toggle('l1-rpg-modal-open', anyOpen);
        }

        function switchMap(nextMapId, mobCountOverride, spawnU, spawnV, mapOpts) {
            if (!maps.createMapById) return false;
            var targetId = nextMapId || 'talking_island_outskirts';
            if (bossHallModalEl) bossHallModalEl.style.display = 'none';
            if (battleReportModalEl) battleReportModalEl.style.display = 'none';
            if (rushBlessingModalEl) rushBlessingModalEl.style.display = 'none';
            ui.rushModalOpen = false;
            if (!mapOpts || !mapOpts.rush) {
                hallState.activeRush = null;
            }
            syncModalOpenClass();
            ctx.mapData = maps.createMapById(targetId, options.seed || 20261128, mapOpts);
            ctx.hallTacticState = null;
            lastHallTacticSyncSec = -999;
            if (engine && typeof engine.dispatchCommand === 'function') {
                engine.dispatchCommand({ type: 'clear_manual_tactic' });
            }
            var bhCfg = (targetId === 'boss_hall' && mapOpts) ? {
                bossId: mapOpts.bossId || 'blackelder',
                difficulty: mapOpts.difficulty || 'practice',
                formalMode: !!mapOpts.formalMode,
                oaths: Array.isArray(mapOpts.oaths) ? mapOpts.oaths.slice() : [],
                rush: mapOpts.rush || null,
                lootOpts: mapOpts.lootOpts || null
            } : null;
            engine.setMap(ctx.mapData, mobCountOverride || 12, bhCfg);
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
            ui.lockOpeningFocus = !!(ctx.mapData && ctx.mapData.isBossHall);
            ui.openingCamBlend = (ctx.mapData && ctx.mapData.isBossHall) ? 1.0 : 0;
            if (!ui.manualZoomLocked) {
                ui.zoom = resolveOpeningZoom(ctx.mapData);
                var zBtn = hudLayer.querySelector('#rpg-btn-reset-cam');
                if (zBtn) {
                    zBtn.title = '切換鏡頭倍率（目前 ' + ui.zoom.toFixed(2) + 'x）';
                }
            }
            if (mapTitleEl) mapTitleEl.textContent = ctx.mapData.title;
            if (ctx.sceneRef && ctx.sceneRef.rebuildMapScene) {
                ctx.sceneRef.rebuildMapScene();
            }
            bakeMinimapBase();
            renderMinimap();
            rpgSfx.playSpell('傳送術');
            rpgBgm.playForMap(ctx.mapData);
            appendLog('已傳送至【' + ctx.mapData.title + '】', '#c084fc');
            syncHud();
            return true;
        }

        function formatSecLabel(sec) {
            var s = Math.max(0, Math.ceil(Number(sec) || 0));
            if (s >= 60) return Math.floor(s / 60) + 'm' + (s % 60 > 0 ? (s % 60) + 's' : '');
            return s + 's';
        }

        var PENDING_RUSH_BONUS_PREFIX = 'mod_pending_rush_bonus_v1__';
        var ticketGuardMap = Object.create(null);
        function getPendingRushStorageKey() {
            return PENDING_RUSH_BONUS_PREFIX + resolveLedgerScopeKey();
        }
        function loadPendingRushBonusList() {
            try {
                if (typeof sessionStorage === 'undefined') return [];
                var raw = sessionStorage.getItem(getPendingRushStorageKey());
                if (!raw) return [];
                var parsed = JSON.parse(raw);
                var arr = Array.isArray(parsed) ? parsed : (parsed && parsed.runId ? [parsed] : []);
                return arr.filter(function (x) { return !!(x && x.runId && x.grantsMap); });
            } catch (e) {
                return [];
            }
        }
        function writePendingRushBonusList(list) {
            try {
                if (typeof sessionStorage === 'undefined') return;
                if (!list || !list.length) sessionStorage.removeItem(getPendingRushStorageKey());
                else sessionStorage.setItem(getPendingRushStorageKey(), JSON.stringify(list));
            } catch (e) {}
        }
        function savePendingRushBonus(rec) {
            if (!rec || !rec.runId) return;
            var list = loadPendingRushBonusList().filter(function (x) { return x.runId !== rec.runId; });
            list.push(rec);
            writePendingRushBonusList(list);
        }
        function clearPendingRushBonus(runId) {
            if (!runId) {
                writePendingRushBonusList([]);
                return;
            }
            var list = loadPendingRushBonusList().filter(function (x) { return x.runId !== runId; });
            writePendingRushBonusList(list);
        }
        function renderPendingRushBonusBannerHtml() {
            var list = loadPendingRushBonusList();
            if (!list.length) return '';
            return list.map(function (item) {
                return '<div class="rpg-rush-bonus-box" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">'
                    + '<span>✦ 未入帳全通加碼印記：【' + (item.name || '連戰試煉') + '】</span>'
                    + '<button type="button" data-hall-retry-bonus="' + item.runId + '" class="rpg-hall-sigil-btn">立即補領全通印記</button>'
                    + '</div>';
            }).join('');
        }
        async function claimPendingRushBonusByRunId(pend) {
            if (!pend || !pend.runId || !pend.grantsMap || !saveBridge || typeof saveBridge.grantRushBonusSigils !== 'function') {
                return { ok: false, reason: 'no_bridge' };
            }
            if (typeof saveBridge.canEnterLive === 'function') {
                var cwP = saveBridge.canEnterLive();
                if (!cwP || !cwP.ok) return cwP || { ok: false, reason: 'not_active_writer' };
            }
            var wasLive = !!(saveBridge.getStats && saveBridge.getStats().liveSyncEnabled);
            var enabledHere = false;
            if (!wasLive) {
                var enP = await saveBridge.enableLiveSync({ skipSnapshot: true });
                if (!enP || !enP.ok) return enP || { ok: false, reason: 'sandbox_mode' };
                enabledHere = true;
            }
            try {
                var rP = saveBridge.grantRushBonusSigils(pend.runId, pend.grantsMap);
                if (rP && rP.ok) {
                    clearPendingRushBonus(pend.runId);
                    if (bossHallLedger && typeof bossHallLedger.recordRushVictory === 'function') {
                        bossHallLedger.recordRushVictory(pend.rushId, pend.difficulty || 'authentic', pend.totalElapsedSec || 0, Date.now(), true);
                    }
                }
                return rP;
            } finally {
                if (enabledHere && saveBridge && typeof saveBridge.disableLiveSync === 'function') {
                    saveBridge.disableLiveSync();
                }
            }
        }

        function enterRushStage(stageIdx, carryVitals) {
            var rush = hallState.activeRush;
            if (!rush || !Array.isArray(rush.bosses) || stageIdx < 0 || stageIdx >= rush.bosses.length) return false;
            var bId = rush.bosses[stageIdx];
            rush.stageIndex = stageIdx;
            rush.stageSettled = false;
            var activeMercCnt = (engine && engine.state && Array.isArray(engine.state.companions))
                ? engine.state.companions.filter(function (c) { return c && c.kind === 'merc' && c.state !== combatApi.COMPANION_STATES.DOWNED; }).length
                : 0;
            var aggForComp = (bossHallApi && typeof bossHallApi.aggregateRushBlessings === 'function')
                ? bossHallApi.aggregateRushBlessings(rush.blessings)
                : { stageHealBonusPct: 0 };
            var compHealRatio = 0.35 + (aggForComp.stageHealBonusPct || 0);
            // 過關時復活重傷同伴至 70% 血量，存活同伴同步套用 35% + 祝福過關額外回血
            if (stageIdx > 0 && engine && engine.state && Array.isArray(engine.state.companions)) {
                for (var ci = 0; ci < engine.state.companions.length; ci++) {
                    var cm = engine.state.companions[ci];
                    if (!cm) continue;
                    if (cm.state === combatApi.COMPANION_STATES.DOWNED) {
                        cm.state = combatApi.COMPANION_STATES.FOLLOW;
                        cm.hp = Math.max(1, Math.round((cm.mhp || 100) * 0.70));
                    } else {
                        cm.hp = Math.min(cm.mhp || 100, Math.round((cm.hp || 1) + (cm.mhp || 100) * compHealRatio));
                    }
                }
            }
            var bossLootOpts = {
                difficulty: rush.difficulty,
                heroicBonusRoll: rush.difficulty === 'heroic',
                pityTriggered: false,
                partyDropMult: Math.min(8, 1 + activeMercCnt),
                relicDropX2: !!(typeof mainPlayerHasEquippedEffect === 'function' && mainPlayerHasEquippedEffect('relicDropX2'))
            };
            var rushPayload = {
                runId: rush.runId,
                rushId: rush.rushId,
                stageIndex: stageIdx,
                stageTotal: rush.stageTotal,
                blessings: rush.blessings.slice(),
                carryVitals: carryVitals || null
            };
            switchMap('boss_hall', 1, null, null, {
                bossId: bId,
                difficulty: rush.difficulty,
                formalMode: rush.formalMode,
                oaths: rush.oaths.slice(),
                rush: rushPayload,
                lootOpts: bossLootOpts
            });
            if (engine.setAutoCombat) engine.setAutoCombat(true);
            var bossSpawned = (engine.state && engine.state.mobs || []).find(function (mm) { return mm && mm.role === 'boss' && mm.state !== combatApi.MOB_STATES.DEAD; });
            if (bossSpawned) engine.dispatchCommand({ type: 'select_mob', mobUid: bossSpawned.uid });
            try {
                ctx.hallTacticState = null;
                lastHallTacticSyncSec = -999;
                if (engine && typeof engine.dispatchCommand === 'function') engine.dispatchCommand({ type: 'clear_manual_tactic' });
                syncBossHallTactics(true);
            } catch (e) {}
            appendLog('【' + rush.name + '】第 ' + (stageIdx + 1) + ' / ' + rush.stageTotal + ' 關開戰！目標：' + (bossHallApi.getBossSpec(bId).displayName || bId), '#fde047');
            syncHud();
            return true;
        }

        async function startBossRush(rushId, difficulty, formalMode, payTicket, oathIdsOverride) {
            if (hallEntering) return { ok: false, reason: 'entering_in_progress' };
            hallEntering = true;
            var enabledLiveHere = false;
            try {
                var rushCatalog = bossHallApi && bossHallApi.BOSS_RUSH_CATALOG;
                var spec = rushCatalog && (rushCatalog[rushId] || rushCatalog.trio);
                if (!spec) return { ok: false, reason: 'rush_not_found' };
                var diff = difficulty || hallState.selectedDifficulty || 'practice';
                // P2-4：無論正式或練習模式，一律拒收非法難度參數
                if (diff !== 'practice' && diff !== 'authentic' && diff !== 'heroic') {
                    showToast(translateSyncError('invalid_difficulty'), '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, reason: 'invalid_difficulty' };
                }
                var wantFormal = !!formalMode;
                // P1-4 / P1-B：依路線各自記錄防重入時間鎖，交錯呼叫（三王→單王→三王）同樣擋下雙扣
                if (wantFormal && payTicket) {
                    var nowTkMs = Date.now();
                    var tkGuardKey = 'rush:' + spec.id + ':' + diff;
                    if (ticketGuardMap[tkGuardKey] && (nowTkMs - ticketGuardMap[tkGuardKey]) < 800) {
                        return { ok: false, reason: 'entering_in_progress' };
                    }
                    ticketGuardMap[tkGuardKey] = nowTkMs;
                }
                if (wantFormal && hallState.trialLabel) {
                    showToast('試穿沙盒僅限隔離練習，不可正式連戰領獎', '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, reason: 'trial_mode_isolated' };
                }
                var localHasLiveRole = !!(typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel);
                var rawOaths = Array.isArray(oathIdsOverride) ? oathIdsOverride : (Array.isArray(hallState.selectedOaths) ? hallState.selectedOaths : []);
                var activeOaths = (bossHallApi && typeof bossHallApi.normalizeOathIds === 'function')
                    ? bossHallApi.normalizeOathIds(rawOaths, diff)
                    : [];

                if (wantFormal) {
                    if (diff === 'practice') {
                        showToast('體驗版限免費練習，正式連戰請選原版真身或英雄強化', '#fbbf24');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'practice_tier_no_formal_loot' };
                    }
                    if (!saveBridge) {
                        showToast('正式存檔橋接尚未就緒', '#fbbf24');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'no_bridge' };
                    }
                    // P1-3：每次正式開場一律透過 canEnterLive 重新驗權（攔截沙盒／失鎖／陳舊分頁／陣亡）
                    if (typeof saveBridge.canEnterLive === 'function') {
                        var cwRush = saveBridge.canEnterLive();
                        if (!cwRush || !cwRush.ok) {
                            showToast(translateSyncError(cwRush && cwRush.reason), '#fbbf24');
                            reshowDefeatReportIfDead();
                            return cwRush || { ok: false, reason: 'not_active_writer' };
                        }
                    }
                    if (bossHallLedger && typeof bossHallLedger.setScopeKey === 'function') {
                        bossHallLedger.setScopeKey(resolveLedgerScopeKey());
                    }
                    // P0-2 / P2-4：先驗冷卻與餘額，全部通過後才啟用正式互通與執行帳本／扣款
                    var needRushTicketPay = false;
                    var rushCostToPay = 0;
                    if (bossHallLedger && typeof bossHallLedger.canEnterRushFormal === 'function') {
                        var lpGold = (typeof player !== 'undefined' && player && player.cls) ? (Number(player.gold) || 0) : 0;
                        var rGate = bossHallLedger.canEnterRushFormal(spec.id, diff, Date.now(), lpGold);
                        if (!rGate.ok) {
                            if (rGate.reason === 'cooldown_active') {
                                rushCostToPay = rGate.rushTicketGold || rGate.ticketGold;
                                if (!payTicket) {
                                    showToast('連戰冷卻尚餘 ' + formatSecLabel(rGate.cooldownLeftSec) + '（可付 ' + rushCostToPay.toLocaleString() + ' 金急襲或免費練習）', '#fbbf24');
                                    reshowDefeatReportIfDead();
                                    return rGate;
                                }
                                if (lpGold < rushCostToPay) {
                                    showToast(translateSyncError('insufficient_gold', rushCostToPay), '#f87171');
                                    reshowDefeatReportIfDead();
                                    return { ok: false, reason: 'insufficient_gold', needGold: rushCostToPay };
                                }
                                needRushTicketPay = true;
                            } else {
                                showToast(translateSyncError(rGate.reason), '#fbbf24');
                                reshowDefeatReportIfDead();
                                return rGate;
                            }
                        }
                    }
                    if (!saveBridge.getStats().liveSyncEnabled) {
                        var enRes = await saveBridge.enableLiveSync();
                        if (!enRes.ok) {
                            showToast(translateSyncError(enRes.reason), '#fbbf24');
                            reshowDefeatReportIfDead();
                            return enRes;
                        }
                        enabledLiveHere = true;
                        if (engine.setLiveSyncMode) engine.setLiveSyncMode(true);
                    }
                    // P1-A：await 快照後再次以 canWriteLive 二次驗權，確保未於等待期間失鎖或切入沙盒
                    if (typeof saveBridge.canWriteLive === 'function') {
                        var cwAfter = saveBridge.canWriteLive();
                        if (!cwAfter || !cwAfter.ok) {
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast(translateSyncError(cwAfter && cwAfter.reason), '#fbbf24');
                            reshowDefeatReportIfDead();
                            return cwAfter || { ok: false, reason: 'not_active_writer' };
                        }
                    }
                    if (needRushTicketPay) {
                        // P1-2：先寫入帳本急襲次數，成功才扣金幣落盤；扣金失敗只還原帳本，徹底避免二次退款存檔失敗導致少金！
                        var tkRes = (bossHallLedger && typeof bossHallLedger.consumeRushModeTicket === 'function')
                            ? bossHallLedger.consumeRushModeTicket(spec.id, Date.now())
                            : { ok: true };
                        if (tkRes && tkRes.ok === false) {
                            if (enabledLiveHere) {
                                saveBridge.disableLiveSync();
                                if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                            }
                            showToast(translateSyncError(tkRes.reason || 'ledger_save_failed'), '#f87171');
                            reshowDefeatReportIfDead();
                            return tkRes;
                        }
                        var ded = saveBridge.deductGoldForTicket(rushCostToPay, 'boss_rush_' + spec.id);
                        if (!ded.ok) {
                            if (tkRes && tkRes.prevSnapshot && bossHallLedger && typeof bossHallLedger.restoreRushModeTicket === 'function') {
                                bossHallLedger.restoreRushModeTicket(spec.id, tkRes.prevSnapshot);
                            }
                            if (enabledLiveHere) {
                                saveBridge.disableLiveSync();
                                if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                            }
                            showToast(translateSyncError(ded.reason, rushCostToPay), '#f87171');
                            reshowDefeatReportIfDead();
                            return ded;
                        }
                        appendLog('已支付 ' + rushCostToPay.toLocaleString() + ' 金幣急襲門票進入【' + spec.name + '】！', '#fde047');
                    }
                } else if (saveBridge && saveBridge.getStats().liveSyncEnabled && localHasLiveRole) {
                    saveBridge.disableLiveSync();
                    if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                }

                if (localHasLiveRole) {
                    var syncedNow = readSandboxPlayerPreset();
                    applyPlayerStatsObj(syncedNow);
                    if (syncedNow.avatar || syncedNow.wpnKey || syncedNow.morph !== undefined) {
                        ui.appearance.avatar = syncedNow.avatar || ui.appearance.avatar;
                        ui.appearance.wpnKey = syncedNow.wpnKey || ui.appearance.wpnKey;
                        ui.appearance.morph = syncedNow.morph || null;
                    }
                    if (embeddedClient && typeof document !== 'undefined' && document.documentElement) {
                        document.documentElement.classList.add('l1-rpg-live-buffs');
                        try { if (typeof renderStatusIconBar === 'function') renderStatusIconBar(); } catch (eBarR) {}
                    }
                }
                hallState.selectedRushId = spec.id;
                hallState.selectedDifficulty = diff;
                hallState.formalEntry = wantFormal;
                hallState.selectedOaths = activeOaths.slice();
                engine.player.unlimitedPracticePot = !wantFormal && localHasLiveRole;
                engine.player.dead = false;
                engine.player.hp = engine.player.mhp;
                engine.player.mp = engine.player.mmp;

                hallState.activeRush = {
                    runId: 'rush_' + spec.id + '_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
                    rushId: spec.id,
                    name: spec.name,
                    bosses: spec.bosses.slice(),
                    difficulty: diff,
                    formalMode: wantFormal,
                    oaths: activeOaths.slice(),
                    stageIndex: 0,
                    stageTotal: spec.bosses.length,
                    blessings: [],
                    totalElapsedSec: 0,
                    stagesCleared: 0,
                    stageSettled: false,
                    cooldownStarted: false,
                    hadCommitFailure: false,
                    hadLedgerFailure: false
                };
                enterRushStage(0, null);
                return { ok: true, rushId: spec.id, difficulty: diff, formalMode: wantFormal };
            } finally {
                hallEntering = false;
            }
        }

        function openRushBlessingModal(clearedReport) {
            var rush = hallState.activeRush;
            if (!rush || !rushBlessingModalEl || !rushBlessingBodyEl || !bossHallApi) return;
            var modalRunId = rush.runId;
            var modalStageIdx = rush.stageIndex;
            var nextIdx = rush.stageIndex + 1;
            var nextBossId = rush.bosses[nextIdx];
            var nextSpec = bossHallApi.getBossSpec(nextBossId);
            var aggNow = typeof bossHallApi.aggregateRushBlessings === 'function' ? bossHallApi.aggregateRushBlessings(rush.blessings) : { stageHealBonusPct: 0 };
            var hpHealPctShow = Math.round((0.35 + (aggNow.stageHealBonusPct || 0)) * 100);
            var healSubTxt = hpHealPctShow > 35
                ? ('全隊整補 ' + hpHealPctShow + '% 血量／35% 魔力')
                : '全隊整補 35% 血魔';
            if (rushBlessingTitleEl) {
                rushBlessingTitleEl.textContent = '第 ' + (rush.stageIndex + 1) + ' / ' + rush.stageTotal + ' 關通關！選擇一項天堂祝福';
            }
            if (rushBlessingSubEl) {
                rushBlessingSubEl.textContent = healSubTxt + '｜下一關：' + (nextSpec ? nextSpec.displayName : nextBossId);
            }
            var choices = typeof bossHallApi.rollRushBlessingChoices === 'function'
                ? bossHallApi.rollRushBlessingChoices(rush.blessings, Math.random, 3)
                : [];
            rushBlessingBodyEl.innerHTML = choices.map(function (bl) {
                return '<button type="button" class="rpg-rush-card" data-rush-pick="' + bl.id + '">'
                    + '<span class="rpg-rush-card-tag" style="color:' + (bl.color || '#fde047') + '">' + (bl.tag || '祝福') + '</span>'
                    + '<div class="rpg-rush-card-name">' + bl.name + '</div>'
                    + '<div class="rpg-rush-card-desc">' + bl.shortDesc + '</div>'
                    + '<div class="rpg-rush-card-cta">裝備此祝福並進入下一關</div>'
                    + '</button>';
            }).join('');

            var cardPicked = false;
            rushBlessingBodyEl.querySelectorAll('[data-rush-pick]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    // P1-4：嚴格檢核單次選卡鎖、runId 與關次，杜絕雙擊兩張卡或舊卡跳過新場首關
                    if (cardPicked || !ui.rushModalOpen) return;
                    var curRush = hallState.activeRush;
                    if (!curRush || curRush.runId !== modalRunId || curRush.stageIndex !== modalStageIdx) return;
                    cardPicked = true;
                    rushBlessingBodyEl.innerHTML = '';
                    var pickId = btn.getAttribute('data-rush-pick');
                    var chosen = choices.find(function (c) { return c.id === pickId; }) || choices[0];
                    if (chosen) {
                        curRush.blessings.push(chosen.id);
                        rpgSfx.playCue('victory_fanfare');
                        appendLog('已領取天堂祝福【' + chosen.name + '】：' + chosen.shortDesc, chosen.color || '#fde047');
                    }
                    rushBlessingModalEl.style.display = 'none';
                    ui.rushModalOpen = false;
                    syncModalOpenClass();
                    var aggAfter = typeof bossHallApi.aggregateRushBlessings === 'function' ? bossHallApi.aggregateRushBlessings(curRush.blessings) : { stageHealBonusPct: 0 };
                    var instPct = (chosen && chosen.effect && chosen.effect.instantHealPct) ? chosen.effect.instantHealPct : 0;
                    var hpGainPct = 0.35 + (aggAfter.stageHealBonusPct || 0) + instPct;
                    var mpGainPct = 0.35 + instPct;
                    var p = engine.player;
                    var carryHp = Math.min(p.mhp || 100, Math.round((p.hp || 1) + (p.mhp || 100) * hpGainPct));
                    var carryMp = Math.min(p.mmp || 100, Math.round((p.mp || 0) + (p.mmp || 100) * mpGainPct));
                    enterRushStage(nextIdx, { hp: carryHp, mp: carryMp, potions: p.potions });
                });
            });

            ui.rushModalOpen = true;
            rushBlessingModalEl.style.display = 'flex';
            syncModalOpenClass();
        }

        function handleBossHallCleared(report) {
            var rush = hallState.activeRush;
            var isRushEvent = !!(report && report.rush && report.rush.rushId);
            if (isRushEvent) {
                // P0-3：收到已過期或不匹配 runId/stageIndex 之連戰勝利事件時直接丟棄，絕不退回單王結算！
                if (!rush || rush.runId !== report.rush.runId || rush.stageIndex !== report.rush.stageIndex || rush.stageSettled) {
                    return;
                }
                rush.stageSettled = true;
            }
            var canRecordFormal = !report.formalMode || ctx.lastFormalCommitOk;
            if (report.formalMode && !canRecordFormal) report.writeSkipped = true;
            if (!rush) {
                var recRes = (bossHallLedger && canRecordFormal)
                    ? bossHallLedger.recordVictory(report.bossId, report.difficulty, report, Date.now(), report.formalMode)
                    : null;
                try { if (root.MOD_SQUAD_CMD) root.MOD_SQUAD_CMD.recordBattleReport(report); } catch (e) {}
                showBattleReportModal(report, recRes);
                return;
            }
            if (rush.formalMode && !canRecordFormal) rush.hadCommitFailure = true;
            rush.totalElapsedSec += Number(report.elapsedSec || 0);
            rush.stagesCleared += 1;
            if (rush.stageIndex + 1 < rush.stageTotal) {
                openRushBlessingModal(report);
                return;
            }
            // 全通最後一關：結算連戰帳本與全通多王印記加碼（若任一關曾寫入失鎖則不發全通加碼；全通存檔失敗則存進 sessionStorage 待領並提供重試）
            var allStagesCommitted = !rush.formalMode || (canRecordFormal && !rush.hadCommitFailure);
            if (rush.formalMode && !allStagesCommitted) report.writeSkipped = true;
            var bonusGrants = null;
            var bonusRes = null;
            var bonusFailed = false;
            var bonusFailReason = '';
            if (rush.formalMode && allStagesCommitted && bossHallApi && typeof bossHallApi.computeRushClearBonusMap === 'function') {
                bonusGrants = bossHallApi.computeRushClearBonusMap(rush.rushId, rush.difficulty, true);
                if (saveBridge && typeof saveBridge.grantRushBonusSigils === 'function' && bonusGrants && Object.keys(bonusGrants).length > 0) {
                    bonusRes = saveBridge.grantRushBonusSigils(rush.runId, bonusGrants);
                    if (bonusRes && bonusRes.ok) {
                        clearPendingRushBonus(rush.runId);
                        appendLog('✦ 【' + rush.name + '】全通加碼：已入帳共 ' + bonusRes.totalGranted + ' 枚全王討伐印記！', '#fef08a');
                    } else {
                        bonusFailed = true;
                        bonusFailReason = (bonusRes && bonusRes.reason) || 'save_failed';
                        savePendingRushBonus({
                            runId: rush.runId,
                            rushId: rush.rushId,
                            name: rush.name,
                            difficulty: rush.difficulty,
                            formalMode: true,
                            totalElapsedSec: rush.totalElapsedSec,
                            grantsMap: bonusGrants,
                            failReason: bonusFailReason,
                            ts: Date.now()
                        });
                        appendLog('警告：連戰全通加碼印記寫入失敗（' + translateSyncError(bonusFailReason) + '），可於戰報或選王連戰頁點擊補領。', '#f87171');
                    }
                }
            }
            var shouldRecordFormalRush = !rush.formalMode || (allStagesCommitted && !bonusFailed);
            var rushRec = (bossHallLedger && typeof bossHallLedger.recordRushVictory === 'function' && shouldRecordFormalRush)
                ? bossHallLedger.recordRushVictory(rush.rushId, rush.difficulty, rush.totalElapsedSec, Date.now(), rush.formalMode)
                : null;
            if (rushRec && rushRec.ok === false) {
                appendLog('警告：連戰通關紀錄寫入帳本失敗（' + translateSyncError(rushRec.reason || 'ledger_save_failed') + '）。', '#f87171');
            }
            report.rushSummary = {
                cleared: true,
                runId: rush.runId,
                rushId: rush.rushId,
                difficulty: rush.difficulty,
                formalMode: rush.formalMode,
                name: rush.name,
                stagesCleared: rush.stagesCleared,
                stageTotal: rush.stageTotal,
                totalElapsedSec: rush.totalElapsedSec,
                blessings: rush.blessings.slice(),
                oaths: rush.oaths.slice(),
                bonusGrants: (bonusRes && bonusRes.ok) ? bonusRes.grants : null,
                pendingBonusGrants: bonusFailed ? bonusGrants : null,
                bonusFailReason: bonusFailed ? bonusFailReason : '',
                totalBonusGranted: (bonusRes && bonusRes.ok) ? bonusRes.totalGranted : 0,
                isNewRecord: !!(rushRec && rushRec.isNewRecord)
            };
            hallState.activeRush = null;
            try { if (root.MOD_SQUAD_CMD) root.MOD_SQUAD_CMD.recordBattleReport(report); } catch (e) {}
            showBattleReportModal(report, rushRec);
        }

        function handleBossHallFailed(report) {
            var rush = hallState.activeRush;
            var isRushEvent = !!(report && report.rush && report.rush.rushId);
            if (isRushEvent) {
                if (!rush || rush.runId !== report.rush.runId || rush.stageIndex !== report.rush.stageIndex || rush.stageSettled) {
                    return;
                }
                rush.stageSettled = true;
            }
            if (rush) {
                if (!Array.isArray(report.oaths) || !report.oaths.length) {
                    report.oaths = rush.oaths.slice();
                }
                report.rushSummary = {
                    cleared: false,
                    runId: rush.runId,
                    rushId: rush.rushId,
                    difficulty: rush.difficulty,
                    formalMode: rush.formalMode,
                    name: rush.name,
                    stagesCleared: rush.stagesCleared,
                    failedAtStage: rush.stageIndex + 1,
                    stageTotal: rush.stageTotal,
                    totalElapsedSec: rush.totalElapsedSec + Number(report.elapsedSec || 0),
                    blessings: rush.blessings.slice(),
                    oaths: rush.oaths.slice(),
                    bonusGrants: null,
                    totalBonusGranted: 0
                };
                hallState.activeRush = null;
            }
            showBattleReportModal(report, null);
        }

        var hallEntering = false;
        async function enterBossHall(bossId, difficulty, formalMode, payTicket, oathIdsOverride, useIntel) {
            if (hallEntering) return { ok: false, reason: 'entering_in_progress' };
            hallEntering = true;
            var enabledLiveHere = false;
            try {
                var bId = bossId || hallState.selectedBossId || 'blackelder';
                var diff = difficulty || hallState.selectedDifficulty || 'practice';
                // P2-4：無論正式或練習模式，一律拒收非法難度參數
                if (diff !== 'practice' && diff !== 'authentic' && diff !== 'heroic') {
                    showToast(translateSyncError('invalid_difficulty'), '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, reason: 'invalid_difficulty' };
                }
                var wantFormal = !!formalMode;
                var wantIntel = !!useIntel;
                if (wantFormal && payTicket) {
                    var nowSingleTk = Date.now();
                    var singleTkKey = 'boss:' + bId + ':' + diff;
                    if (ticketGuardMap[singleTkKey] && (nowSingleTk - ticketGuardMap[singleTkKey]) < 800) {
                        return { ok: false, reason: 'entering_in_progress' };
                    }
                    ticketGuardMap[singleTkKey] = nowSingleTk;
                }
                var rawOaths = Array.isArray(oathIdsOverride) ? oathIdsOverride : (Array.isArray(hallState.selectedOaths) ? hallState.selectedOaths : []);
                var activeOaths = (bossHallApi && typeof bossHallApi.normalizeOathIds === 'function')
                    ? bossHallApi.normalizeOathIds(rawOaths, diff)
                    : [];
                if (wantFormal && hallState.trialLabel) {
                    showToast('試穿沙盒僅限隔離練習，不可正式領獎', '#fbbf24');
                    reshowDefeatReportIfDead();
                    return { ok: false, reason: 'trial_mode_isolated' };
                }
                var localHasLiveRole = !!(typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel);

                // P0 守衛：先驗權限、冷卻與門票扣款，未通過前絕不提前開啟正式互通或覆寫角色血量，防止免費原地復活與異常啟用互通！
                if (wantFormal) {
                    if (diff === 'practice') {
                        showToast('體驗版限免費練習，正式討伐請選原版真身或英雄強化', '#fbbf24');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'practice_tier_no_formal_loot' };
                    }
                    if (!saveBridge) {
                        showToast('正式存檔橋接尚未就緒', '#fbbf24');
                        reshowDefeatReportIfDead();
                        return { ok: false, reason: 'no_bridge' };
                    }
                    if (typeof saveBridge.canEnterLive === 'function') {
                        var cwBoss = saveBridge.canEnterLive();
                        if (!cwBoss || !cwBoss.ok) {
                            showToast(translateSyncError(cwBoss && cwBoss.reason), '#fbbf24');
                            reshowDefeatReportIfDead();
                            return cwBoss || { ok: false, reason: 'not_active_writer' };
                        }
                    }
                    if (bossHallLedger && typeof bossHallLedger.setScopeKey === 'function') {
                        bossHallLedger.setScopeKey(resolveLedgerScopeKey());
                    }
                    var needSingleIntel = false;
                    var needSingleTicket = false;
                    var singleRushCost = 0;
                    if (bossHallLedger) {
                        var lpGold = (typeof player !== 'undefined' && player && player.cls) ? (Number(player.gold) || 0) : 0;
                        var gate = bossHallLedger.canEnterFormal(bId, diff, Date.now(), lpGold);
                        if (!gate.ok) {
                            if (gate.reason === 'cooldown_active') {
                                singleRushCost = gate.rushTicketGold || gate.ticketGold;
                                if (wantIntel) {
                                    needSingleIntel = true;
                                } else if (!payTicket) {
                                    showToast('冷卻尚餘 ' + formatSecLabel(gate.cooldownLeftSec) + '（可付 ' + singleRushCost.toLocaleString() + ' 金急襲或使用王蹤情報）', '#fbbf24');
                                    reshowDefeatReportIfDead();
                                    return gate;
                                } else {
                                    if (lpGold < singleRushCost) {
                                        showToast(translateSyncError('insufficient_gold', singleRushCost), '#f87171');
                                        reshowDefeatReportIfDead();
                                        return { ok: false, reason: 'insufficient_gold', needGold: singleRushCost };
                                    }
                                    needSingleTicket = true;
                                }
                            } else {
                                showToast(translateSyncError(gate.reason), '#fbbf24');
                                reshowDefeatReportIfDead();
                                return gate;
                            }
                        }
                    }
                    if (!saveBridge.getStats().liveSyncEnabled) {
                        var enRes = await saveBridge.enableLiveSync();
                        if (!enRes.ok) {
                            showToast(translateSyncError(enRes.reason), '#fbbf24');
                            reshowDefeatReportIfDead();
                            return enRes;
                        }
                        enabledLiveHere = true;
                        if (engine.setLiveSyncMode) engine.setLiveSyncMode(true);
                    }
                    // P1-A：await 快照後再次以 canWriteLive 二次驗權，確保未於等待期間失鎖或切入沙盒
                    if (typeof saveBridge.canWriteLive === 'function') {
                        var cwAfter = saveBridge.canWriteLive();
                        if (!cwAfter || !cwAfter.ok) {
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast(translateSyncError(cwAfter && cwAfter.reason), '#fbbf24');
                            reshowDefeatReportIfDead();
                            return cwAfter || { ok: false, reason: 'not_active_writer' };
                        }
                    }
                    if (needSingleIntel) {
                        if (typeof saveBridge.consumeBossIntel !== 'function') {
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast('王蹤情報模組未就緒', '#f87171');
                            reshowDefeatReportIfDead();
                            return { ok: false, reason: 'no_boss_intel' };
                        }
                        var intelRes = saveBridge.consumeBossIntel(bId);
                        if (!intelRes || !intelRes.ok) {
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast(translateSyncError(intelRes && intelRes.reason), '#f87171');
                            reshowDefeatReportIfDead();
                            return intelRes || { ok: false, reason: 'no_boss_intel' };
                        }
                        appendLog('已使用【王蹤情報】免費跳過冷卻進入正式討伐！', '#7dd3fc');
                    } else if (needSingleTicket) {
                        var sTkRes = (bossHallLedger && typeof bossHallLedger.consumeRushTicket === 'function')
                            ? bossHallLedger.consumeRushTicket(bId, Date.now())
                            : { ok: true };
                        if (sTkRes && sTkRes.ok === false) {
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast(translateSyncError(sTkRes.reason || 'ledger_save_failed'), '#f87171');
                            reshowDefeatReportIfDead();
                            return sTkRes;
                        }
                        var ded = saveBridge.deductGoldForTicket(singleRushCost, 'boss_hall_' + bId);
                        if (!ded.ok) {
                            if (sTkRes && sTkRes.prevSnapshot && bossHallLedger && typeof bossHallLedger.restoreRushTicket === 'function') {
                                bossHallLedger.restoreRushTicket(bId, sTkRes.prevSnapshot);
                            }
                            if (enabledLiveHere) { saveBridge.disableLiveSync(); if (engine.setLiveSyncMode) engine.setLiveSyncMode(false); }
                            showToast(translateSyncError(ded.reason, singleRushCost), '#f87171');
                            reshowDefeatReportIfDead();
                            return ded;
                        }
                        appendLog('已支付 ' + singleRushCost.toLocaleString() + ' 金幣急襲門票進入正式討伐！', '#fde047');
                    }
                } else if (saveBridge && saveBridge.getStats().liveSyncEnabled && localHasLiveRole) {
                    saveBridge.disableLiveSync();
                    if (engine.setLiveSyncMode) engine.setLiveSyncMode(false);
                }

                // 通過全部閘門後才套用本尊數值、外觀與血量
                if (localHasLiveRole) {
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
                hallState.selectedOaths = activeOaths.slice();
                engine.player.unlimitedPracticePot = !wantFormal && localHasLiveRole;
                var liveNow = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
                if (!wantFormal && !liveNow && !localHasLiveRole && !hallState.trialLabel) {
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
                switchMap('boss_hall', 1, null, null, { bossId: bId, difficulty: diff, formalMode: wantFormal, oaths: activeOaths, lootOpts: bossLootOpts });
                // 開戰進殿堂預設自動鎖王平 A（可隨時點魔龍頭或按 0／WASD 接管）
                if (engine.setAutoCombat) engine.setAutoCombat(true);
                var bossSpawned = (engine.state && engine.state.mobs || []).find(function (mm) { return mm && mm.role === 'boss' && mm.state !== combatApi.MOB_STATES.DEAD; });
                if (bossSpawned) engine.dispatchCommand({ type: 'select_mob', mobUid: bossSpawned.uid });
                try {
                    ctx.hallTacticState = null;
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
            kurt: '#cbd5e1',
            giltas: '#e11d48'
        };

        function renderBossHallModal() {
            if (!bossHallBodyEl || !bossHallApi) return;
            if (bossHallLedger && typeof bossHallLedger.setScopeKey === 'function') {
                bossHallLedger.setScopeKey(resolveLedgerScopeKey());
            }
            var localHasLiveRole = !!(typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel);
            // P1 修正：選王面板僅做唯讀快照展示，絕不在此呼叫 applyPlayerStatsObj，避免開面板就免費回滿血魔或復活！
            var displaySnap = localHasLiveRole ? readSandboxPlayerPreset() : engine.player;
            var order = bossHallApi.BOSS_ORDER || ['blackelder', 'baphomet', 'dk'];
            var diffs = bossHallApi.DIFFICULTY_ORDER || ['practice', 'authentic', 'heroic'];
            var curDiff = hallState.selectedDifficulty || (localHasLiveRole ? 'authentic' : 'practice');
            var curBoss = (hallState.selectedBossId && bossHallApi.BOSS_CATALOG[hallState.selectedBossId]) ? hallState.selectedBossId : order[0];
            hallState.selectedBossId = curBoss;
            var lpGold = (typeof player !== 'undefined' && player && player.cls) ? (Number(player.gold) || 0) : null;
            var liveSyncOn = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
            var tierOrder = bossHallApi.SANDBOX_POWER_ORDER || ['lv35', 'lv55', 'lv75'];
            var tierPresets = bossHallApi.SANDBOX_POWER_PRESETS || {};
            var curTier = hallState.sandboxPowerTier || 'lv55';
            var compCount = localHasLiveRole ? readCompanionsFromPlayer().length : ((engine && engine.state && engine.state.companions) ? engine.state.companions.length : 0);

            var curMercCnt = 0;
            var mercCap = 3;
            try {
                if (localHasLiveRole) {
                    mercCap = (typeof allyActiveCap === 'function') ? Math.min(7, Number(allyActiveCap()) || 3) : ((player.cls === 'royal' || player.cls === '王族') ? 7 : 3);
                }
                if (engine && engine.state && Array.isArray(engine.state.companions)) {
                    curMercCnt = engine.state.companions.filter(function (c) { return c && c.kind === 'merc'; }).length;
                } else if (localHasLiveRole && Array.isArray(player.allies)) {
                    curMercCnt = Math.min(mercCap, player.allies.filter(Boolean).length);
                }
            } catch (eMc) {}
            var mercInlineHtml = (localHasLiveRole && curMercCnt < mercCap)
                ? ('<span id="rpg-hall-merc-tip" class="rpg-hall-merc-inline">'
                    + '傭兵 <strong>' + curMercCnt + '/' + mercCap + '</strong>（掉寶 ×' + (curMercCnt + 1) + '→×' + (mercCap + 1) + '）'
                    + '<button type="button" id="rpg-hall-recruit-merc" class="rpg-hall-merc-btn">招募傭兵</button>'
                    + '</span>')
                : '';

            var powerHtml = hallState.trialLabel
                ? '<div class="rpg-hall-power"><span class="rpg-hall-power-lbl" style="color:#ddd6fe">試穿配裝隔離演習中（套用選定配裝能力）</span></div>'
                : (localHasLiveRole
                    ? '<div class="rpg-hall-power" style="justify-content:space-between;width:100%"><span class="rpg-hall-power-lbl" style="color:#86efac">本尊：Lv.' + Math.floor(displaySnap.lv) + ' ' + (displaySnap.name || '冒險者') + '｜AC ' + Math.floor(displaySnap.ac) + ' · MR ' + Math.floor(displaySnap.mr) + ' · 同行 ' + compCount + ' 名</span>' + mercInlineHtml + '</div>'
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

            var intelAll = (typeof bossHallApi.getBossIntelState === 'function')
                ? bossHallApi.getBossIntelState(localHasLiveRole ? player : null)
                : { counts: {} };
            var intelCounts = (intelAll && intelAll.counts) || {};

            var rosterHtml = order.map(function (bid) {
                var sp = bossHallApi.BOSS_CATALOG[bid];
                var rec = bossHallLedger ? bossHallLedger.getBossRecord(bid) : { bestClearSec: {}, formalClears: 0, practiceClears: 0 };
                var bestSec = rec.bestClearSec && rec.bestClearSec[curDiff] != null ? (rec.bestClearSec[curDiff].toFixed(1) + 's') : '—';
                var cdLeft = bossHallLedger ? bossHallLedger.getCooldownLeftSec(bid, Date.now()) : 0;
                var tierProf = bossHallApi.resolveBossCombatProfile(bid, curDiff, (typeof DB !== 'undefined' && DB.mobs) ? DB.mobs[sp.mobId] : null);
                var hasIntelB = (intelCounts[bid] || 0) >= 1;
                var cdTxt = cdLeft > 0 ? (hasIntelB ? '情報免冷卻' : ('冷卻 ' + formatSecLabel(cdLeft))) : (hasIntelB ? '情報 1/1' : '可正式討伐');
                var cdCol = cdLeft > 0 ? (hasIntelB ? '#7dd3fc' : '#fbbf24') : (hasIntelB ? '#7dd3fc' : '#86efac');
                var isSel = bid === curBoss;
                var artUrl = 'rpg/ui/l1_boss_' + bid + '_hd.jpg?v=l1boss8';
                var accent = BOSS_ACCENTS[bid] || '#d9a441';
                return '<button type="button" data-hall-select="' + bid + '" class="rpg-hall-roster-item' + (isSel ? ' is-selected' : '') + '" style="--boss-accent:' + accent + '">'
                    + '<div class="rpg-hall-thumb" style="background-image:url(\'' + artUrl + '\')"></div>'
                    + '<div class="rpg-hall-rinfo">'
                    + '  <div class="rpg-hall-rname">' + sp.displayName + '</div>'
                    + '  <div class="rpg-hall-rstats">Lv.' + tierProf.lv + ' · HP ' + tierProf.hp.toLocaleString() + '</div>'
                    + '  <div class="rpg-hall-rmeta"><span>最快 ' + bestSec + '</span><span style="color:' + cdCol + '">' + cdTxt + '</span></div>'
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
            }).join('') + (selSp.breakablePart
                ? ('<span class="rpg-hall-mech-chip is-part" title="' + selSp.breakablePart.effectDesc + '（正式擊殺印記 +1）">破綻破壞：' + selSp.breakablePart.actionLabel + '</span>')
                : '');
            var hasCurIntel = (intelCounts[curBoss] || 0) >= 1;
            var whItems = null;
            try {
                if (typeof loadWarehouse === 'function') {
                    var whObj = loadWarehouse();
                    if (whObj && Array.isArray(whObj.items)) whItems = whObj.items;
                } else if (typeof warehouse !== 'undefined' && warehouse && Array.isArray(warehouse.items)) {
                    whItems = warehouse.items;
                }
            } catch (eWh) {}
            var heroicHpMult = (curDiff === 'heroic' && typeof bossHallApi.computeHeroicPartyHpMult === 'function')
                ? bossHallApi.computeHeroicPartyHpMult(curMercCnt)
                : 1;
            var shownBossHp = curDiff === 'heroic' ? Math.round(selProf.hp * heroicHpMult) : selProf.hp;
            var curOaths = (typeof bossHallApi.normalizeOathIds === 'function')
                ? bossHallApi.normalizeOathIds(hallState.selectedOaths || [], curDiff)
                : [];
            var sigilState = (typeof bossHallApi.getSigilState === 'function')
                ? bossHallApi.getSigilState(localHasLiveRole ? player : null, curBoss)
                : { count: 0, counts: {} };
            var curSigilCnt = Number(sigilState && sigilState.count) || 0;
            var sigilShopOpen = !!hallState.sigilShopOpen;
            var sigilCatalog = (typeof bossHallApi.getBossSigilCatalog === 'function' && typeof DB !== 'undefined' && DB.items)
                ? bossHallApi.getBossSigilCatalog(curBoss, DB.items, localHasLiveRole ? player : null, whItems)
                : [];
            var oathsHtml = '';
            if (curDiff === 'heroic' && Array.isArray(bossHallApi.OATH_ORDER) && bossHallApi.OATH_CATALOG) {
                var expNorm = typeof bossHallApi.computeSigilReward === 'function'
                    ? bossHallApi.computeSigilReward({ bossId: curBoss, difficulty: 'heroic', gradeRank: 'S', formalMode: true, oathIds: curOaths }).count
                    : (2 + curOaths.length);
                var expSss = typeof bossHallApi.computeSigilReward === 'function'
                    ? bossHallApi.computeSigilReward({ bossId: curBoss, difficulty: 'heroic', gradeRank: 'SSS', formalMode: true, oathIds: curOaths }).count
                    : (3 + curOaths.length);
                oathsHtml = '<div id="rpg-hall-oaths" class="rpg-hall-oaths">'
                    + '<div class="rpg-hall-oaths-head">'
                    + '  <span>血盟誓約（每立 1 條印記 +1，不影響掉率）</span>'
                    + '  <span>預期：通關 <strong>' + expNorm + '</strong> ／ SSS <strong>' + expSss + '</strong> 枚</span>'
                    + '</div>'
                    + '<div class="rpg-hall-oaths-list">'
                    + bossHallApi.OATH_ORDER.map(function (oid) {
                        var od = bossHallApi.OATH_CATALOG[oid];
                        if (!od) return '';
                        var isOn = curOaths.indexOf(oid) >= 0;
                        return '<button type="button" data-hall-oath="' + oid + '" class="rpg-hall-oath-btn' + (isOn ? ' is-on' : '') + '" title="' + od.shortDesc + '">'
                            + (isOn ? '✓ ' : '') + od.label
                            + '</button>';
                    }).join('')
                    + '</div></div>';
            }
            var featDrops = (typeof bossHallApi.getBossFeaturedDrops === 'function' && typeof DB !== 'undefined' && DB.items)
                ? bossHallApi.getBossFeaturedDrops(curBoss, DB.items, localHasLiveRole ? player : null, whItems)
                : [];
            var sigilHeaderRight = '<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">'
                + '<span id="rpg-hall-sigil-count" class="rpg-hall-sigil-pill">討伐印記：' + curSigilCnt + ' 枚</span>'
                + (sigilCatalog.length
                    ? ('<button type="button" id="rpg-hall-sigil-toggle" class="rpg-hall-sigil-btn' + (sigilShopOpen ? ' is-on' : '') + '">'
                        + (sigilShopOpen ? '返回焦點大寶' : '印記定向兌換') + '</button>')
                    : '')
                + (curDiff === 'heroic' && !sigilShopOpen
                    ? ('<span class="rpg-hall-pity' + (selPityReady ? ' is-ready' : '') + '">'
                        + (selPityReady ? '本場英雄保底必出大寶！' : ('英雄保底 ' + selPityCnt + '/' + selPityMax))
                        + '</span>')
                    : '')
                + '</div>';
            var featHtml = '';
            if (sigilShopOpen && sigilCatalog.length) {
                featHtml = '<div style="display:flex;flex-direction:column;gap:4px">'
                    + '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">'
                    + '  <span class="rpg-hall-mech-title">定向兌換（限未持有、每件每角限換 1 次、不附祝福）</span>'
                    +    sigilHeaderRight
                    + '</div>'
                    + '<div id="rpg-hall-sigil-shop" class="rpg-hall-sigil-shop">'
                    + sigilCatalog.map(function (it) {
                        var rowCls = 'rpg-hall-sigil-row' + (it.isLegend || it.isRelic ? ' is-legend' : '');
                        var btnTxt = '兌換';
                        var btnDis = false;
                        if (!localHasLiveRole) { btnTxt = '需載入角色'; btnDis = true; }
                        else if (it.owned) { btnTxt = '已持有'; btnDis = true; }
                        else if (it.exchanged) { btnTxt = '已兌換'; btnDis = true; }
                        else if (!it.canExchange) { btnTxt = '差 ' + Math.max(1, it.cost - curSigilCnt) + ' 枚'; btnDis = true; }
                        return '<div class="' + rowCls + '">'
                            + '<span class="rpg-hall-sigil-name">' + (it.owned ? '✓ ' : '✦ ') + it.name + '</span>'
                            + '<span style="display:inline-flex;align-items:center">'
                            + '  <span class="rpg-hall-sigil-cost">' + it.cost + ' 枚</span>'
                            + '  <button type="button" data-sigil-exchange="' + it.id + '" class="rpg-hall-sigil-exbtn"' + (btnDis ? ' disabled' : '') + '>' + btnTxt + '</button>'
                            + '</span>'
                            + '</div>';
                    }).join('')
                    + '</div></div>';
            } else if (featDrops.length) {
                featHtml = '<div style="display:flex;flex-direction:column;gap:4px">'
                    + '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">'
                    + '  <span class="rpg-hall-mech-title">焦點大寶池（完整原版掉落＋頭目祝福／萬能藥）</span>'
                    +    sigilHeaderRight
                    + '</div>'
                    + '<div class="rpg-hall-loot-chips">'
                    + featDrops.map(function (fd) {
                        var cls = 'rpg-hall-drop-chip' + (fd.owned ? ' is-owned' : (fd.isLegend || fd.isRelic ? ' is-legend' : ''));
                        return '<span class="' + cls + '">' + (fd.owned ? '✓ ' : '✦ ') + fd.name + (fd.owned ? '（已持有）' : '') + '</span>';
                    }).join('')
                    + '</div></div>';
            }
            var ruleNote = formalDisabled
                ? '體驗版不耗水、不計冷卻，切至真身或英雄可領真實掉寶與討伐印記。'
                : (curDiff === 'heroic'
                    ? ('雙重掉寶＋S/SSS 最高 1.75×＋討伐印記｜冷卻 ' + Math.round((selSp.cooldownSec || 600) / 60) + ' 分（急襲 ' + selRushCost.toLocaleString() + ' 金）')
                    : ('原版掉落＋傭兵倍率＋討伐印記 1 枚｜冷卻 ' + Math.round((selSp.cooldownSec || 600) / 60) + ' 分（急襲 ' + selRushCost.toLocaleString() + ' 金）'));

            var heroHtml = '<div class="rpg-hall-hero">'
                + '  <div class="rpg-hall-hero-art" style="background-image:url(\'' + selArtUrl + '\')">'
                + '    <div class="rpg-hall-hero-scrim"></div>'
                + '    <div class="rpg-hall-hero-top">'
                + (hasCurIntel ? '<span id="rpg-hall-intel-pill" class="rpg-hall-hero-pill is-intel">王蹤情報 1/1（可免冷卻）</span>' : '')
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
                + '    <div style="display:flex;flex-direction:column;gap:4px">'
                + (!sigilShopOpen ? ('      <div class="rpg-hall-mech-title">頭目核心機制與警戒</div><div class="rpg-hall-mech-list">' + mechHtml + '</div>') : '')
                +        featHtml
                + (!sigilShopOpen ? oathsHtml : '')
                + (!sigilShopOpen ? ('      <div class="rpg-hall-rule-note">' + ruleNote + '</div>') : '')
                + '    </div>'
                + '    <div class="rpg-hall-actions">'
                + '      <button type="button" data-hall-go="' + curBoss + '" data-formal="0" class="rpg-hall-act-secondary">' + (localHasLiveRole ? '免費練習（同本尊・不耗水）' : '免費練習') + '</button>'
                + (needTicket && hasCurIntel
                    ? '<button type="button" data-hall-go="' + curBoss + '" data-formal="1" data-intel="1" class="rpg-hall-act-primary">使用王蹤情報免費討伐</button>'
                    : (needTicket
                        ? '<button type="button" data-hall-go="' + curBoss + '" data-formal="1" data-ticket="1" class="rpg-hall-act-primary">付 ' + selRushCost.toLocaleString() + ' 金急襲</button>'
                        : '<button type="button" data-hall-go="' + curBoss + '" data-formal="1" ' + (formalDisabled ? 'disabled ' : '') + 'class="rpg-hall-act-primary">' + (formalDisabled ? '正式討伐（需切換難度）' : '正式討伐（領真掉寶）') + '</button>'))
                + '    </div>'
                + '  </div>'
                + '</div>';

            var hallMode = hallState.hallMode === 'rush' ? 'rush' : 'single';
            var modeTabsHtml = '<div class="rpg-hall-mode-tabs">'
                + '<button type="button" id="rpg-hall-mode-single" class="rpg-hall-mode-tab' + (hallMode === 'single' ? ' is-on' : '') + '">單王討伐（6 王）</button>'
                + '<button type="button" id="rpg-hall-mode-rush" class="rpg-hall-mode-tab' + (hallMode === 'rush' ? ' is-on' : '') + '">連戰試煉（3 選 1 祝福）</button>'
                + '</div>';

            if (hallMode === 'rush' && bossHallApi.BOSS_RUSH_CATALOG && Array.isArray(bossHallApi.BOSS_RUSH_ORDER)) {
                var rushOrder = bossHallApi.BOSS_RUSH_ORDER;
                var curRushId = (hallState.selectedRushId && bossHallApi.BOSS_RUSH_CATALOG[hallState.selectedRushId]) ? hallState.selectedRushId : rushOrder[0];
                hallState.selectedRushId = curRushId;
                var rushRosterHtml = rushOrder.map(function (rid) {
                    var rsp = bossHallApi.BOSS_RUSH_CATALOG[rid];
                    var rRec = (bossHallLedger && typeof bossHallLedger.getRushRecord === 'function') ? bossHallLedger.getRushRecord(rid) : { bestClearSec: {} };
                    var rBest = rRec && rRec.bestClearSec && rRec.bestClearSec[curDiff] != null ? (rRec.bestClearSec[curDiff].toFixed(1) + 's') : '—';
                    var rCd = (bossHallLedger && typeof bossHallLedger.getRushCooldownLeftSec === 'function') ? bossHallLedger.getRushCooldownLeftSec(rid, Date.now()) : 0;
                    var rCdTxt = rCd > 0 ? ('冷卻 ' + formatSecLabel(rCd)) : '可正式連戰';
                    var rArt = 'rpg/ui/l1_boss_' + rsp.bosses[rsp.bosses.length - 1] + '_hd.jpg?v=l1boss8';
                    var isSelR = rid === curRushId;
                    return '<button type="button" data-rush-select="' + rid + '" class="rpg-hall-roster-item' + (isSelR ? ' is-selected' : '') + '" style="--boss-accent:' + (rid === 'hexad' ? '#e11d48' : '#f59e0b') + '">'
                        + '<div class="rpg-hall-thumb" style="background-image:url(\'' + rArt + '\')"></div>'
                        + '<div class="rpg-hall-rinfo">'
                        + '  <div class="rpg-hall-rname">' + rsp.name + '</div>'
                        + '  <div class="rpg-hall-rstats">' + rsp.bosses.length + ' 關連戰 · 全通各王印記 +' + rsp.clearBonusPerBoss + '</div>'
                        + '  <div class="rpg-hall-rmeta"><span>最快 ' + rBest + '</span><span style="color:' + (rCd > 0 ? '#fbbf24' : '#86efac') + '">' + rCdTxt + '</span></div>'
                        + '</div>'
                        + '</button>';
                }).join('');

                var selRush = bossHallApi.BOSS_RUSH_CATALOG[curRushId];
                var selRushRec = (bossHallLedger && typeof bossHallLedger.getRushRecord === 'function') ? bossHallLedger.getRushRecord(curRushId) : { bestClearSec: {} };
                var selRushBest = selRushRec && selRushRec.bestClearSec && selRushRec.bestClearSec[curDiff] != null ? (selRushRec.bestClearSec[curDiff].toFixed(1) + 's') : '—';
                var selRushGate = (bossHallLedger && typeof bossHallLedger.canEnterRushFormal === 'function') ? bossHallLedger.canEnterRushFormal(curRushId, curDiff, Date.now(), lpGold || 0) : null;
                var selRushCd = (selRushGate && selRushGate.cooldownLeftSec) || 0;
                var selRushTicket = (selRushGate && selRushGate.rushTicketGold) || selRush.ticketGold;
                var selRushNeedTicket = selRushCd > 0 && curDiff !== 'practice';
                var selRushArt = 'rpg/ui/l1_boss_' + selRush.bosses[selRush.bosses.length - 1] + '_hd.jpg?v=l1boss8';
                var routeChainHtml = selRush.bosses.map(function (bid, idx) {
                    var bsp = bossHallApi.getBossSpec(bid);
                    return (idx > 0 ? '<span class="rpg-rush-arrow">→</span>' : '')
                        + '<span class="rpg-rush-node">' + (idx + 1) + '. ' + (bsp ? bsp.name : bid) + '</span>';
                }).join('');
                var rushCurOaths = (typeof bossHallApi.normalizeOathIds === 'function')
                    ? bossHallApi.normalizeOathIds(hallState.selectedOaths || [], curDiff)
                    : [];
                var rushOathsHtml = '';
                if (curDiff === 'heroic' && Array.isArray(bossHallApi.OATH_ORDER) && bossHallApi.OATH_CATALOG) {
                    rushOathsHtml = '<div id="rpg-hall-oaths" class="rpg-hall-oaths">'
                        + '<div class="rpg-hall-oaths-head"><span>血盟誓約（每關皆生效，每立 1 條每關印記 +1）</span><span>已立 <strong>' + rushCurOaths.length + '</strong> 條</span></div>'
                        + '<div class="rpg-hall-oaths-list">'
                        + bossHallApi.OATH_ORDER.map(function (oid) {
                            var od = bossHallApi.OATH_CATALOG[oid];
                            if (!od) return '';
                            var isOn = rushCurOaths.indexOf(oid) >= 0;
                            return '<button type="button" data-hall-oath="' + oid + '" class="rpg-hall-oath-btn' + (isOn ? ' is-on' : '') + '" title="' + od.shortDesc + '">' + (isOn ? '✓ ' : '') + od.label + '</button>';
                        }).join('')
                        + '</div></div>';
                }
                var rushHeroHtml = '<div class="rpg-hall-hero">'
                    + '  <div class="rpg-hall-hero-art" style="background-image:url(\'' + selRushArt + '\')">'
                    + '    <div class="rpg-hall-hero-scrim"></div>'
                    + '    <div class="rpg-hall-hero-top">'
                    + '      <span class="rpg-hall-hero-pill">最快總耗時：<strong>' + selRushBest + '</strong></span>'
                    + '      <span class="rpg-hall-hero-pill' + (selRushCd > 0 ? ' is-cd' : '') + '">' + (selRushCd > 0 ? ('冷卻剩餘 ' + formatSecLabel(selRushCd)) : '可正式連戰') + '</span>'
                    + '    </div>'
                    + '    <div class="rpg-hall-hero-head">'
                    + '      <div class="rpg-hall-hero-arena">亞丁連戰試煉｜跨關延續血魔・關間 3 選 1 天堂祝福</div>'
                    + '      <div class="rpg-hall-hero-title">' + selRush.name + '</div>'
                    + '      <div class="rpg-hall-hero-badges">'
                    + '        <span>共 ' + selRush.bosses.length + ' 關</span>'
                    + '        <span>全通各王印記 +' + selRush.clearBonusPerBoss + '</span>'
                    + '        <span>' + (bossHallApi.DIFFICULTY_TIERS[curDiff] ? bossHallApi.DIFFICULTY_TIERS[curDiff].label : curDiff) + '</span>'
                    + '      </div>'
                    + '    </div>'
                    + '  </div>'
                    + '  <div class="rpg-hall-hero-body">'
                    + '    <div style="display:flex;flex-direction:column;gap:6px">'
                    + '      <div class="rpg-hall-mech-title">試煉首領順序</div>'
                    + '      <div class="rpg-rush-route-chain">' + routeChainHtml + '</div>'
                    + '      <div class="rpg-rush-bonus-box">✦ 每擊敗一關即整補 35% 血魔並自 9 張天堂卷軸中 <strong>3 選 1 強化</strong>（僅限本輪生效，絕不影響永久數值）；中途陣亡保留已過關卡之掉寶與印記，全通額外獲得全路線 <strong>各王印記 +' + selRush.clearBonusPerBoss + ' 枚</strong>（獨立冷卻 ' + Math.round(selRush.cooldownSec / 60) + ' 分）。</div>'
                    +        rushOathsHtml
                    + '    </div>'
                    + '    <div class="rpg-hall-actions">'
                    + '      <button type="button" data-rush-go="' + curRushId + '" data-formal="0" class="rpg-hall-act-secondary">免費練習連戰（不耗水）</button>'
                    + (selRushNeedTicket
                        ? '<button type="button" data-rush-go="' + curRushId + '" data-formal="1" data-ticket="1" class="rpg-hall-act-primary">付 ' + selRushTicket.toLocaleString() + ' 金急襲連戰</button>'
                        : '<button type="button" data-rush-go="' + curRushId + '" data-formal="1" ' + (curDiff === 'practice' ? 'disabled ' : '') + 'class="rpg-hall-act-primary">' + (curDiff === 'practice' ? '正式連戰（需切換難度）' : '正式連戰（領真掉寶＋加碼）') + '</button>')
                    + '    </div>'
                    + '  </div>'
                    + '</div>';

                var pendingRushHtml = renderPendingRushBonusBannerHtml();

                bossHallBodyEl.innerHTML = '<div class="rpg-hall-topbar">'
                    + modeTabsHtml
                    + '  <span class="rpg-hall-gold-pill">' + (lpGold != null ? ('正式角色金幣：' + lpGold.toLocaleString()) : '未載入正式角色（僅可免費練習）') + '</span>'
                    + '</div>'
                    + pendingRushHtml
                    + '<div class="rpg-hall-controls">' + diffBtnsHtml + powerHtml + '</div>'
                    + '<div class="rpg-hall-stage">'
                    + '  <div class="rpg-hall-roster is-rush">' + rushRosterHtml + '</div>'
                    +    rushHeroHtml
                    + '</div>'
                    + '<div class="rpg-hall-footer">'
                    + '  <span style="font-size:11px;color:#9c907b">想散步、測試變身外觀或技能特效？</span>'
                    + '  <button type="button" id="rpg-hall-free-roam" style="background:#14532d;color:#dcfce7;border:1px solid #4ade80;border-radius:0;padding:6px 14px;cursor:pointer;font-size:12px;font-weight:700">自由試跑／變身展示（說話之島村外）</button>'
                    + '</div>';
            } else {
                bossHallBodyEl.innerHTML = '<div class="rpg-hall-topbar">'
                    + modeTabsHtml
                    + '  <span class="rpg-hall-gold-pill">' + (lpGold != null ? ('正式角色金幣：' + lpGold.toLocaleString()) : '未載入正式角色（僅可免費練習）') + '</span>'
                    + '</div>'
                    + renderPendingRushBonusBannerHtml()
                    + '<div class="rpg-hall-controls">' + diffBtnsHtml + powerHtml + '</div>'
                    + '<div class="rpg-hall-stage">'
                    + '  <div class="rpg-hall-roster">' + rosterHtml + '</div>'
                    +    heroHtml
                    + '</div>'
                    + '<div class="rpg-hall-footer">'
                    + '  <span style="font-size:11px;color:#9c907b">想散步、測試變身外觀或技能特效？</span>'
                    + '  <button type="button" id="rpg-hall-free-roam" style="background:#14532d;color:#dcfce7;border:1px solid #4ade80;border-radius:0;padding:6px 14px;cursor:pointer;font-size:12px;font-weight:700">自由試跑／變身展示（說話之島村外）</button>'
                    + '</div>';
            }

            bossHallBodyEl.querySelectorAll('[data-hall-retry-bonus]').forEach(function (hallRetryBonusBtn) {
                hallRetryBonusBtn.addEventListener('click', async function () {
                    var targetRunId = hallRetryBonusBtn.getAttribute('data-hall-retry-bonus');
                    var pend = loadPendingRushBonusList().find(function (x) { return x.runId === targetRunId; });
                    if (!pend) return;
                    hallRetryBonusBtn.disabled = true;
                    var rP = await claimPendingRushBonusByRunId(pend);
                    if (rP && rP.ok) {
                        rpgSfx.playCue('victory_fanfare');
                        showToast('全通加碼印記補領成功（共 +' + rP.totalGranted + ' 枚）！', '#fde047');
                        renderBossHallModal();
                    } else {
                        hallRetryBonusBtn.disabled = false;
                        showToast(translateSyncError(rP && rP.reason), '#f87171');
                    }
                });
            });
            var modeSingleBtn = bossHallBodyEl.querySelector('#rpg-hall-mode-single');
            if (modeSingleBtn) modeSingleBtn.addEventListener('click', function () { hallState.hallMode = 'single'; rpgSfx.playCue('ui_click'); renderBossHallModal(); });
            var modeRushBtn = bossHallBodyEl.querySelector('#rpg-hall-mode-rush');
            if (modeRushBtn) modeRushBtn.addEventListener('click', function () { hallState.hallMode = 'rush'; rpgSfx.playCue('ui_click'); renderBossHallModal(); });
            bossHallBodyEl.querySelectorAll('[data-rush-select]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    hallState.selectedRushId = btn.getAttribute('data-rush-select') || 'trio';
                    rpgSfx.playCue('ui_click');
                    renderBossHallModal();
                });
            });
            bossHallBodyEl.querySelectorAll('[data-rush-go]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var rid = btn.getAttribute('data-rush-go');
                    var isFormal = btn.getAttribute('data-formal') === '1';
                    var useTicket = btn.getAttribute('data-ticket') === '1';
                    startBossRush(rid, hallState.selectedDifficulty, isFormal, useTicket);
                });
            });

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
                    var useIntel = btn.getAttribute('data-intel') === '1';
                    enterBossHall(bid, hallState.selectedDifficulty, isFormal, useTicket, null, useIntel);
                });
            });
            bossHallBodyEl.querySelectorAll('[data-hall-oath]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var oid = btn.getAttribute('data-hall-oath');
                    if (!oid) return;
                    var list = Array.isArray(hallState.selectedOaths) ? hallState.selectedOaths.slice() : [];
                    var idx = list.indexOf(oid);
                    if (idx >= 0) list.splice(idx, 1);
                    else list.push(oid);
                    hallState.selectedOaths = list;
                    rpgSfx.playCue('ui_click');
                    renderBossHallModal();
                });
            });
            var sigilToggleBtn = bossHallBodyEl.querySelector('#rpg-hall-sigil-toggle');
            if (sigilToggleBtn) {
                sigilToggleBtn.addEventListener('click', function () {
                    hallState.sigilShopOpen = !hallState.sigilShopOpen;
                    rpgSfx.playCue('ui_click');
                    renderBossHallModal();
                });
            }
            bossHallBodyEl.querySelectorAll('[data-sigil-exchange]').forEach(function (btn) {
                btn.addEventListener('click', async function () {
                    var itemId = btn.getAttribute('data-sigil-exchange');
                    if (!itemId || !saveBridge || typeof saveBridge.exchangeSigil !== 'function') {
                        showToast('印記兌換橋接尚未就緒', '#fbbf24');
                        return;
                    }
                    btn.disabled = true;
                    try {
                        var exRes = await saveBridge.exchangeSigil(curBoss, itemId, { warehouseItems: whItems });
                        if (exRes && exRes.ok) {
                            rpgSfx.playCue('victory_fanfare');
                            showToast('兌換成功！獲得【' + (exRes.itemName || itemId) + '】（剩餘 ' + (exRes.remainingSigils || 0) + ' 枚）', '#fde047');
                            appendLog('以 ' + (exRes.cost || 0) + ' 枚討伐印記定向兌換【' + (exRes.itemName || itemId) + '】！', '#fde047');
                            renderBossHallModal();
                        } else {
                            btn.disabled = false;
                            showToast(translateSyncError(exRes && exRes.reason), '#f87171');
                        }
                    } catch (eEx) {
                        btn.disabled = false;
                        showToast('兌換時發生例外，印記已保留', '#f87171');
                    }
                });
            });
            var recruitMercBtn = bossHallBodyEl.querySelector('#rpg-hall-recruit-merc');
            if (recruitMercBtn) {
                recruitMercBtn.addEventListener('click', function () {
                    rpgSfx.playCue('ui_click');
                    if (typeof ctx.closeRpgScene === 'function') ctx.closeRpgScene();
                    setTimeout(function () {
                        try {
                            if (root.L1_WIN_MGR && typeof root.L1_WIN_MGR.open === 'function') {
                                root.L1_WIN_MGR.open('squad');
                            } else if (typeof switchTab === 'function') {
                                switchTab('squad');
                            } else {
                                var sqBtn = typeof document !== 'undefined' && document.querySelector('[data-tab="squad"], #btn-tab-squad');
                                if (sqBtn) sqBtn.click();
                            }
                        } catch (eSq) {}
                    }, 80);
                });
            }
            var freeRoamBtn = bossHallBodyEl.querySelector('#rpg-hall-free-roam');
            if (freeRoamBtn) {
                freeRoamBtn.addEventListener('click', function () {
                    if (ctx.mapData && ctx.mapData.mapId === 'talking_island_outskirts') {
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
            // P2-3：打開選王畫面時先隱藏戰報，防止敗退重啟遇冷卻時雙視窗疊加遮擋急襲按鈕（關閉選王後由 reshowDefeatReportIfDead 恢復）
            if (battleReportModalEl) battleReportModalEl.style.display = 'none';
            try {
                if (typeof player !== 'undefined' && player && player.cls && !hallState.trialLabel
                    && saveBridge && typeof saveBridge.backfillLegacySigils === 'function' && bossHallLedger) {
                    if (typeof bossHallLedger.setScopeKey === 'function') bossHallLedger.setScopeKey(resolveLedgerScopeKey());
                    var bfRes = saveBridge.backfillLegacySigils(bossHallLedger);
                    if (bfRes && bfRes.ok && bfRes.total > 0) {
                        showToast('已依歷史英雄通關補發 ' + bfRes.total + ' 枚討伐印記！', '#fde047');
                        appendLog('歷史英雄通關一次性補發討伐印記共 ' + bfRes.total + ' 枚', '#fde047');
                    }
                }
            } catch (eBf) {}
            renderBossHallModal();
            if (bossHallBodyEl) bossHallBodyEl.scrollTop = 0;
            bossHallModalEl.style.display = 'flex';
            syncModalOpenClass();
        }

        // 殿堂內陣亡不顯示 #rpg-death-banner，改由敗退報告三顆按鈕負責復活；
        // 因此陣亡期間報告不可被關掉（Close/Esc），從「切換目標王」選單退出時要回到報告，否則會卡在死亡狀態無入口。
        function isDeadInBossHall() {
            return !!(engine && engine.player && engine.player.dead && ctx.mapData && ctx.mapData.isBossHall);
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
            var oathTagsHtml = (Array.isArray(report.oaths) && report.oaths.length && bossHallApi && bossHallApi.OATH_CATALOG)
                ? report.oaths.map(function (oid) {
                    var od = bossHallApi.OATH_CATALOG[oid];
                    return od ? ('<span class="rpg-rep-oath-tag">' + od.label + '</span>') : '';
                }).join('')
                : '';
            var partTagHtml = (report.partBreak && report.partBreak.broken)
                ? ('<span id="rpg-rep-part-tag" class="rpg-rep-part-tag">✓ 部位破壞：' + (report.partBreak.actionLabel || report.partBreak.partName) + '</span>')
                : '';
            var mvpHtml = report.mvp
                ? '<div class="rpg-rep-banner' + (isWin ? ' is-win' : ' is-loss') + '">'
                + '  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' + gradeHtml + oathTagsHtml + partTagHtml + '<span class="rpg-rep-mvp-tag">' + report.mvp.title + '</span><strong class="rpg-rep-mvp-name">' + report.mvp.name + '</strong></div>'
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
            var sigilParts = [];
            if (report.sigilReward) {
                sigilParts.push('基礎 ' + (report.sigilReward.base || 0));
                if (report.sigilReward.oathBonus > 0) sigilParts.push('誓約 ' + report.sigilReward.oathBonus);
                if (report.sigilReward.partBreakBonus > 0) sigilParts.push('破壞 ' + report.sigilReward.partBreakBonus);
            }
            var sigilRepHtml = (isWin && report.formalMode && !report.writeSkipped && report.sigilReward && report.sigilReward.count > 0)
                ? ('<span id="rpg-rep-sigil" class="rpg-rep-sigil">討伐印記 +' + report.sigilReward.count + ' 枚'
                    + (sigilParts.length > 1 ? ('（' + sigilParts.join('＋') + '）') : '')
                    + '</span>')
                : '';
            var lootHtml = '<div class="rpg-rep-loot">'
                + '<strong>戰利品（' + (!isWin ? '敗退無獎勵' : (report.writeSkipped ? '寫入權已轉移・未寫入存檔' : (report.formalMode ? '已寫入正式存檔' : '測試練習模擬'))) + '）：</strong>'
                + 'EXP +' + (loot.exp || 0).toLocaleString() + '｜金幣 +' + (loot.gold || 0).toLocaleString() + pityNote + sigilRepHtml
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
            } else if (mech && report.bossId === 'giltas') {
                mechInner = '血壁空間 展開 <strong>' + (mech.reflectWalls || 0) + '</strong>／斷招阻止 <strong>' + (mech.reflectWallInterrupts || 0) + '</strong>'
                    + ' ｜ 血壁反傷 <strong>' + (mech.reflectWallDmg || 0).toLocaleString() + '</strong>'
                    + ' ｜ 沙塵暴沉默 <strong>' + (mech.silenceHits || 0) + '</strong> 次';
            }
            var mechHtml = mechInner
                ? '<div id="rpg-rep-mech" class="rpg-rep-mech">' + mechInner + '</div>'
                : '';
            var rushSumHtml = '';
            if (report.rushSummary) {
                var rs = report.rushSummary;
                var blNames = (rs.blessings || []).map(function (bid) {
                    var bo = bossHallApi && bossHallApi.RUSH_BLESSING_CATALOG && bossHallApi.RUSH_BLESSING_CATALOG[bid];
                    return bo ? bo.name.replace(/卷軸$/, '') : bid;
                });
                var bonusStr = '';
                if (rs.bonusGrants && rs.totalBonusGranted > 0) {
                    var bp = Object.keys(rs.bonusGrants).map(function (bid) {
                        var bsp = bossHallApi && bossHallApi.getBossSpec(bid);
                        return (bsp ? bsp.name : bid) + ' +' + rs.bonusGrants[bid];
                    });
                    bonusStr = '<br>✦ 全通加碼印記：' + bp.join('、') + '（共 +' + rs.totalBonusGranted + ' 枚）';
                } else if (rs.pendingBonusGrants) {
                    bonusStr = '<br><span style="color:#fca5a5">全通印記寫入未完成（' + translateSyncError(rs.bonusFailReason) + '）</span> '
                        + '<button type="button" id="rpg-rep-retry-bonus" class="rpg-hall-sigil-btn" style="margin-left:6px">重試領取全通印記</button>';
                }
                rushSumHtml = '<div id="rpg-rep-rush" class="rpg-rep-rush-banner">'
                    + (rs.cleared
                        ? ('✦ 連戰全通！【' + rs.name + '】' + rs.stagesCleared + '/' + rs.stageTotal + ' 關制霸（總耗時 ' + Number(rs.totalElapsedSec || 0).toFixed(1) + 's' + (rs.isNewRecord ? '・新紀錄' : '') + '）')
                        : ('連戰止步第 ' + rs.failedAtStage + ' / ' + rs.stageTotal + ' 關（已通關 ' + rs.stagesCleared + ' 關之掉寶與印記均已保留，未獲全通加碼）'))
                    + (blNames.length ? ('<br>本輪祝福：' + blNames.join('・')) : '')
                    + bonusStr
                    + '</div>';
            }
            battleReportBodyEl.innerHTML = rushSumHtml
                + jackpotHtml
                + mvpHtml
                + mechHtml
                + '<div class="rpg-rep-list">' + rows + '</div>'
                + lootHtml
                + '<div class="rpg-rep-actions">'
                + '  <button id="rpg-rep-retry" class="rpg-rep-btn is-primary" type="button">' + (report.rushSummary ? '重啟連戰' : '再戰一場') + '</button>'
                + '  <button id="rpg-rep-hall" class="rpg-rep-btn" type="button">切換目標王</button>'
                + '  <button id="rpg-rep-home" class="rpg-rep-btn" type="button">自由試跑（村外）</button>'
                + '</div>';

            var retryBonusBtn = battleReportBodyEl.querySelector('#rpg-rep-retry-bonus');
            if (retryBonusBtn && report.rushSummary && report.rushSummary.pendingBonusGrants) {
                retryBonusBtn.addEventListener('click', async function () {
                    var rsP = report.rushSummary;
                    if (!rsP.pendingBonusGrants) return;
                    retryBonusBtn.disabled = true;
                    var r2 = await claimPendingRushBonusByRunId({
                        runId: rsP.runId,
                        rushId: rsP.rushId,
                        difficulty: rsP.difficulty || report.difficulty,
                        totalElapsedSec: rsP.totalElapsedSec,
                        grantsMap: rsP.pendingBonusGrants
                    });
                    if (r2 && r2.ok) {
                        rsP.bonusGrants = r2.grants;
                        rsP.totalBonusGranted = r2.totalGranted;
                        rsP.pendingBonusGrants = null;
                        rsP.bonusFailReason = '';
                        rpgSfx.playCue('victory_fanfare');
                        showToast('全通加碼印記補領成功（共 +' + r2.totalGranted + ' 枚）！', '#fde047');
                        showBattleReportModal(report, recInfo);
                    } else {
                        retryBonusBtn.disabled = false;
                        showToast(translateSyncError(r2 && r2.reason), '#f87171');
                    }
                });
            }
            battleReportBodyEl.querySelector('#rpg-rep-retry').addEventListener('click', async function () {
                rpgSfx.playCue('ui_click');
                battleReportModalEl.style.display = 'none';
                syncModalOpenClass();
                if (report.rushSummary) {
                    var retryOaths = (Array.isArray(report.oaths) && report.oaths.length)
                        ? report.oaths
                        : (Array.isArray(report.rushSummary.oaths) ? report.rushSummary.oaths : []);
                    var rrRes = await startBossRush(report.rushSummary.rushId, report.difficulty, report.formalMode, false, retryOaths);
                    // P2-3：遇冷卻中直接打開連戰選王頁並定位該路線，讓玩家可直接點急襲或練習
                    if (rrRes && !rrRes.ok && rrRes.reason === 'cooldown_active') {
                        hallState.hallMode = 'rush';
                        hallState.selectedRushId = report.rushSummary.rushId;
                        openBossHallModal();
                    }
                } else {
                    var brRes = await enterBossHall(report.bossId, report.difficulty, report.formalMode, false, report.oaths);
                    if (brRes && !brRes.ok && brRes.reason === 'cooldown_active') {
                        hallState.hallMode = 'single';
                        hallState.selectedBossId = report.bossId;
                        openBossHallModal();
                    }
                }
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
                if (ctx.mapData && ctx.mapData.isBossHall) {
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

        ctx.hallTacticState = null;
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
                prevState: ctx.hallTacticState,
                gameTimeSec: curSec
            });
            ctx.hallTacticState = dec.nextState;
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
                if (ctx.hallTacticState) ctx.hallTacticState.lastLoggedTemplateId = dec.effectiveTemplateId;
            }
        }

        function syncHud() {
            try { if (ctx.mapData && ctx.mapData.isBossHall) syncBossHallTactics(false); } catch (eTacSync) {}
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
            roleEl.textContent = p.name + (liveOn ? ' · 正式' : (hallState.trialLabel ? (' · 試穿') : (ctx.hasLiveRole ? ' · 練習' : ' · 測試')));
            if (sandboxLvBtnEl) {
                sandboxLvBtnEl.style.display = (liveOn || hallState.trialLabel || ctx.hasLiveRole) ? 'none' : 'inline-block';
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
            if (zoneFlagEl && ctx.mapData && ctx.mapData.getGround) {
                var curGround = ctx.mapData.getGround(Math.floor(p.u), Math.floor(p.v));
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
                if (etbTitleEl && ctx.mapData) etbTitleEl.textContent = ctx.mapData.title + (liveOn ? ' [正式]' : (hallState.trialLabel ? ' [試穿]' : ''));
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
                    var snapTac = (engine.getTacticalState ? engine.getTacticalState() : (engine.getSnapshot ? engine.getSnapshot() : null));
                    if (rushStripEl) {
                        var rSnap = snapTac && snapTac.rush;
                        if (rSnap && rSnap.stageTotal > 1) {
                            rushStripEl.style.display = 'flex';
                            var rSpecH = bossHallApi && bossHallApi.BOSS_RUSH_CATALOG && bossHallApi.BOSS_RUSH_CATALOG[rSnap.rushId];
                            var rTxt = '連戰 ' + (rSnap.stageIndex + 1) + '/' + rSnap.stageTotal + '｜' + (rSpecH ? rSpecH.shortName : rSnap.rushId);
                            if (rushStageTxtEl && rushStageTxtEl.textContent !== rTxt) rushStageTxtEl.textContent = rTxt;
                            if (rushBlessPillsEl) {
                                var bHtml = (rSnap.blessings || []).map(function (bid) {
                                    var bo = bossHallApi && bossHallApi.RUSH_BLESSING_CATALOG && bossHallApi.RUSH_BLESSING_CATALOG[bid];
                                    return '<span class="rpg-rush-bless-pill">' + (bo ? bo.name.replace(/卷軸$/, '') : bid) + '</span>';
                                }).join('');
                                if (ui._lastRushBlessHtml !== bHtml) {
                                    ui._lastRushBlessHtml = bHtml;
                                    rushBlessPillsEl.innerHTML = bHtml;
                                }
                            }
                        } else {
                            rushStripEl.style.display = 'none';
                        }
                    }
                    bossNameEl.textContent = bossMob.name + ' Lv.' + bossMob.lv;
                    var activeOathCnt = (snapTac && Array.isArray(snapTac.oaths)) ? snapTac.oaths.length : 0;
                    var tagTxt = bossMob.difficultyTag === 'heroic'
                        ? (activeOathCnt > 0 ? ('英雄・誓約×' + activeOathCnt) : '英雄強化')
                        : (bossMob.difficultyTag === 'authentic' ? '原版真身' : (bossMob.difficultyTag === 'practice' ? '體驗版' : '挑戰版'));
                    bossTagEl.textContent = tagTxt;
                    bossTagEl.style.background = bossMob.difficultyTag === 'heroic' ? (activeOathCnt > 0 ? '#991b1b' : '#b91c1c') : (bossMob.difficultyTag === 'authentic' ? '#581c87' : '#0369a1');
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
                        if (bossMob.castState.castKind === 'reflect_wall' || bossMob.castState.harmless) {
                            bossCastLabelEl.textContent = intrSlot
                                ? ('蓄力【血壁空間】快按 [' + intrSlot.keyLabel + '] 斷招阻止反傷並開破綻！')
                                : '蓄力【血壁空間】即將展開三系反傷結界！';
                        } else {
                            bossCastLabelEl.textContent = intrSlot
                                ? ('蓄力【' + bossMob.castState.skn + '】跑出紅圈或按 [' + intrSlot.keyLabel + '] 斷招！')
                                : ('蓄力【' + bossMob.castState.skn + '】請立即跑出紅圈閃避！');
                        }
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
                    if (partBreakWrapEl) {
                        var pb = snapTac && snapTac.bossPartBreak;
                        if (pb && pb.name) {
                            partBreakWrapEl.style.display = 'block';
                            partBreakWrapEl.classList.toggle('is-broken', !!pb.broken);
                            var pbTxt = pb.broken
                                ? ('✓ 已破壞【' + pb.name + '】— ' + (pb.effectDesc || ''))
                                : ('破綻部位：' + pb.name + ' ' + Math.max(0, Math.min(100, Math.round(pb.pct || 0))) + '%（斷招破綻期集火）');
                            if (partBreakLabelEl && partBreakLabelEl.textContent !== pbTxt) partBreakLabelEl.textContent = pbTxt;
                            if (partBreakBarEl && !pb.broken) partBreakBarEl.style.width = Math.max(0, Math.min(100, Number(pb.pct) || 0)).toFixed(1) + '%';
                        } else {
                            partBreakWrapEl.style.display = 'none';
                        }
                    }
                    if (reflectWallBannerEl) {
                        var rw = snapTac && snapTac.bossReflectWall;
                        if (rw && rw.remainingSec > 0.05) {
                            var rwCls = rw.kind === 'melee' ? 'is-melee' : (rw.kind === 'ranged' ? 'is-ranged' : 'is-magic');
                            var rwTxt = '【血壁空間】反彈' + (rw.kindLabel || rw.kind) + '攻擊 ' + rw.remainingSec.toFixed(1) + 's（停手或切換攻擊！）';
                            if (reflectWallBannerEl.className !== rwCls) reflectWallBannerEl.className = rwCls;
                            if (reflectWallBannerEl.textContent !== rwTxt) reflectWallBannerEl.textContent = rwTxt;
                            reflectWallBannerEl.style.display = 'block';
                        } else {
                            reflectWallBannerEl.style.display = 'none';
                        }
                    }
                    if (frostBannerEl) {
                        var frostLeft = (!p.dead) ? Math.max(0, (p.potFrostUntil || 0) - (engine.state.simTimeSec || 0)) : 0;
                        var hasOathFrost = !!(snapTac && snapTac.oathPermaFrost && !p.dead);
                        if (hasOathFrost) {
                            frostBannerEl.style.display = 'block';
                            var potLeft = snapTac.oathPotionLeft != null ? snapTac.oathPotionLeft : 0;
                            var potLim = snapTac.oathPotionLimit || 5;
                            frostBannerEl.textContent = '斷水霜蝕之誓：補血減半｜剩餘藥水 ' + potLeft + ' / ' + potLim + ' 瓶';
                        } else if (frostLeft > 0.05) {
                            frostBannerEl.style.display = 'block';
                            frostBannerEl.textContent = '藥水霜化中：喝水恢復減半（' + frostLeft.toFixed(1) + 's）';
                        } else {
                            frostBannerEl.style.display = 'none';
                        }
                    }
                    if (debuffStripEl) {
                        var pTac = snapTac && snapTac.player;
                        var dbTags = [];
                        if (!p.dead && pTac) {
                            if ((pTac.silenceSec || 0) > 0.05) dbTags.push('<span class="rpg-debuff-tag is-silence">沉默 ' + pTac.silenceSec.toFixed(1) + 's</span>');
                            if ((pTac.burnSec || 0) > 0.05) dbTags.push('<span class="rpg-debuff-tag is-burn">灼燒 ' + pTac.burnSec.toFixed(1) + 's</span>');
                            if ((pTac.poisonSec || 0) > 0.05) dbTags.push('<span class="rpg-debuff-tag is-poison">劇毒 ' + pTac.poisonSec.toFixed(1) + 's</span>');
                        }
                        var dbHtml = dbTags.join('');
                        if (dbHtml) {
                            if (ui._lastDebuffHtml !== dbHtml) {
                                ui._lastDebuffHtml = dbHtml;
                                debuffStripEl.innerHTML = dbHtml;
                            }
                            debuffStripEl.style.display = 'flex';
                        } else {
                            ui._lastDebuffHtml = '';
                            debuffStripEl.style.display = 'none';
                        }
                    }
                    if (tacBarEl && snapTac) {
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
                    if (rushStripEl) rushStripEl.style.display = 'none';
                    if (bossStaggerWrapEl) bossStaggerWrapEl.style.display = 'none';
                    if (partBreakWrapEl) partBreakWrapEl.style.display = 'none';
                    if (reflectWallBannerEl) reflectWallBannerEl.style.display = 'none';
                    if (frostBannerEl) frostBannerEl.style.display = 'none';
                    if (debuffStripEl) debuffStripEl.style.display = 'none';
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
            deathBannerEl.style.display = (p.dead && !(ctx.mapData && ctx.mapData.isBossHall)) ? 'block' : 'none';
        }

        function openExitModal() {
            if (!exitModalEl) { ctx.closeRpgScene(); return; }
            if (exitRetryBtnEl) {
                var retryLbl = exitRetryBtnEl.querySelector('span');
                var retryTxt = (ctx.mapData && ctx.mapData.isBossHall) ? '重新挑戰本王' : '前往 BOSS 討伐殿堂';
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

        function cycleZoom() {
            if (ctx.mapData && ctx.mapData.isBossHall) {
                ui.zoom = (Math.abs(ui.zoom - 1.0) < 0.08) ? 1.25 : 1.0;
            } else {
                ui.zoom = 1.0;
            }
            ui.manualZoomLocked = true;
            if (ctx.sceneRef && ctx.sceneRef.cameras && ctx.sceneRef.cameras.main) ctx.sceneRef.cameras.main.setZoom(ui.zoom);
            var zBtn = hudLayer.querySelector('#rpg-btn-reset-cam');
            if (zBtn) zBtn.title = '切換鏡頭倍率（目前 ' + ui.zoom.toFixed(2) + 'x）';
            if (etbZoomBtnEl) etbZoomBtnEl.textContent = ui.zoom.toFixed(2) + 'x';
            showToast('鏡頭倍率：' + ui.zoom.toFixed(2) + 'x', '#edd6a0');
        }

        function bindOverlayChromeEvents() {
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

            var resetCamBtn = hudLayer.querySelector('#rpg-btn-reset-cam');
            if (resetCamBtn) {
                resetCamBtn.addEventListener('click', function () {
                    this.blur();
                    cycleZoom();
                });
            }
            var exitBtn = hudLayer.querySelector('#rpg-btn-exit');
            if (exitBtn) {
                exitBtn.addEventListener('click', function () {
                    this.blur();
                    if (exitModalEl && exitModalEl.style.display === 'flex') closeExitModal();
                    else openExitModal();
                });
            }
            if (exitRetryBtnEl) {
                exitRetryBtnEl.addEventListener('click', function () {
                    this.blur();
                    closeExitModal();
                    if (ctx.mapData && ctx.mapData.isBossHall) {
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
                    ctx.closeRpgScene();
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
        }

        function cleanupHud() {
            if (typeof unsubAudio === 'function') {
                try { unsubAudio(); } catch (e) {}
                unsubAudio = null;
            }
            rpgBgm.stop();
        }

        ctx.ui = ui;

        return {
            ui: ui,
            rpgSfx: rpgSfx,
            rpgBgm: rpgBgm,
            bossHallModalEl: bossHallModalEl,
            battleReportModalEl: battleReportModalEl,
            deathMsgEl: deathMsgEl,
            exitModalEl: exitModalEl,
            showToast: showToast,
            appendLog: appendLog,
            translateSyncError: translateSyncError,
            triggerHotbarFKey: triggerHotbarFKey,
            switchHotbarPage: switchHotbarPage,
            triggerRecallHome: triggerRecallHome,
            triggerTeleportScrollAction: triggerTeleportScrollAction,
            triggerTacticalShieldAction: triggerTacticalShieldAction,
            triggerSquadScatterAction: triggerSquadScatterAction,
            triggerHotbarSlot: triggerHotbarSlot,
            rebuildHotbarButtons: rebuildHotbarButtons,
            applyPlayerStatsObj: applyPlayerStatsObj,
            applySandboxPowerTier: applySandboxPowerTier,
            renderMinimap: renderMinimap,
            resolveOpeningZoom: resolveOpeningZoom,
            computeOpeningCamFocus: computeOpeningCamFocus,
            applyQuality: applyQuality,
            setAppearance: setAppearance,
            applyCompanionPreset: applyCompanionPreset,
            switchMap: switchMap,
            enterBossHall: enterBossHall,
            startBossRush: startBossRush,
            handleBossHallCleared: handleBossHallCleared,
            handleBossHallFailed: handleBossHallFailed,
            openBossHallModal: openBossHallModal,
            isDeadInBossHall: isDeadInBossHall,
            reshowDefeatReportIfDead: reshowDefeatReportIfDead,
            showBattleReportModal: showBattleReportModal,
            syncHud: syncHud,
            openExitModal: openExitModal,
            closeExitModal: closeExitModal,
            cycleZoom: cycleZoom,
            bindOverlayChromeEvents: bindOverlayChromeEvents,
            cleanupHud: cleanupHud
        };
    }

    var exported = {
        buildHudHtml: buildHudHtml,
        createHudController: createHudController
    };
    root.MOD_RPG_SCENE_HUD = exported;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
})(typeof globalThis !== 'undefined' ? globalThis : window);
