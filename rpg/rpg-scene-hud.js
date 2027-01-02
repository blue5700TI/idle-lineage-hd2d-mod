/** rpg/rpg-scene-hud.js — 2D 斜角 RPG 介面模板、雙龍 HUD、小地圖與快捷列。 */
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
        var DRAGON_BAR_FRAME_HTML = '<img id="rpg-dragon-bar-img" src="rpg/ui/l1_dragon_bar_hd.png?v=l1hd1" alt="" draggable="false">';
        return [
            '<div id="rpg-embedded-topbar" style="display:' + (embeddedClient ? 'flex' : 'none') + '">',
            '  <span id="rpg-etb-title" class="rpg-etb-title">' + mapData.title + '</span>',
            '  <button type="button" id="rpg-etb-hall" title="開啟 BOSS 討伐殿堂選王大舞台">選王</button>',
            '  <button type="button" id="rpg-etb-recall" title="使用回城卷軸返回安全入口 [H]">回村</button>',
            '  <button type="button" id="rpg-etb-morph" title="切換變身外觀">變身</button>',
            '  <button type="button" id="rpg-etb-party" title="顯示／隱藏同行隊伍面板">隊伍</button>',
            '  <button type="button" id="rpg-etb-dps" title="顯示／隱藏即時 DPS 統計面板 [Y]">輸出</button>',
            '  <button type="button" id="rpg-etb-mm" title="切換雷達與古羊皮紙戰術圖">雷達</button>',
            '  <button type="button" id="rpg-etb-quality" title="切換畫質模式">HD-2D</button>',
            '  <button type="button" id="rpg-etb-zoom" title="切換鏡頭倍率">1.25x</button><button type="button" id="rpg-etb-cast" title="自動戰鬥時自動施放技能">自動技：關</button>',
            '  <button type="button" id="rpg-etb-sync" title="切換正式存檔雙模式互通">副本</button>',
            '  <button type="button" id="rpg-etb-exit" class="is-exit" title="結算並切回經典放置模式">返回放置</button>',
            '</div>',
            '<div id="rpg-boss-bar-wrap" style="display:none">',
            '  <div id="rpg-rush-strip"><span id="rpg-rush-stage-txt">連戰 1/3</span><span id="rpg-rush-bless-pills" class="rpg-rush-bless-pills"></span></div>',
            '  <div class="rpg-boss-head"><span id="rpg-boss-name">巴風特 Lv.28</span><span id="rpg-boss-tag">挑戰版</span></div>',
            '  <div class="rpg-boss-hp-track"><div id="rpg-boss-hp"></div><span id="rpg-boss-hp-txt"></span></div>',
            '  <div id="rpg-boss-cast-wrap"><div id="rpg-boss-cast-label">正在蓄力詠唱！請立即跑出紅圈閃避</div><div class="rpg-boss-cast-track"><div id="rpg-boss-cast-bar"></div></div></div>',
            '  <div id="rpg-boss-stagger-wrap"><div id="rpg-boss-stagger-label">破綻爆發！全隊增傷 ×1.5</div><div class="rpg-boss-stagger-track"><div id="rpg-boss-stagger-bar"></div></div></div>',
            '  <div id="rpg-part-break-wrap"><div id="rpg-part-break-label">破綻部位</div><div id="rpg-part-break-track"><div id="rpg-part-break-bar"></div></div></div>',
            '  <div id="rpg-reflect-wall-banner"></div>',
            '  <div id="rpg-frost-banner">藥水霜化中：喝水恢復減半</div>',
            '  <div id="rpg-debuff-strip"></div>',
            '  <div id="rpg-tactical-bar">',
            '    <button type="button" id="rpg-tac-tele" class="rpg-tac-btn" title="消耗瞬間移動卷軸短距閃招（無無敵幀，4 秒冷卻）[Q]">[Q] 瞬移</button>',
            '    <button type="button" id="rpg-tac-shield" class="rpg-tac-btn" title="施放職業專屬限時護盾（聖結界／反擊屏障／絕對屏障）[E]">[E] 護盾</button>',
            '    <button type="button" id="rpg-tac-scatter" class="rpg-tac-btn" title="命令同行夥伴立即散開躲避紅圈（再次按下歸位）[V]">[V] 散開</button>',
            '    <button type="button" id="rpg-tac-ult" class="rpg-tac-btn rpg-tac-ult" title="累積小隊連攜能量達 100% 時釋放職業終極奧義與全員合擊破部位 [R]">[R] 奧義 0%</button>',
            '  </div>',
            '  <div id="rpg-order-bar"><button type="button" class="rpg-ord-btn" data-squad-order="focus_burst" title="全體分身傭兵傷害 +15%、移速 +15%、縮減職業技能冷卻 50% [Z]">[Z] 集火</button><button type="button" class="rpg-ord-btn" data-squad-order="guard_leader" title="騎士／戰士強制嘲諷扛正面、法師立即替主角套聖結界並優先補血 [X]">[X] 護主</button><button type="button" class="rpg-ord-btn" data-squad-order="hold_cover" title="全隊自動躲向最近掩體柱後方並回復 8% 生命 [C]">[C] 掩體</button><button type="button" id="rpg-btn-formation" class="rpg-ord-btn" data-squad-formation="cycle" title="切換小隊戰術陣型（鐵壁護衛／破綻總攻／靈活風箏），零隱藏數值加成">陣:鐵壁</button></div>',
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
            '      <button id="rpg-btn-tactic" class="rpg-l1-mini-btn">圍攻</button>',
            '      <button id="rpg-btn-party" class="rpg-l1-mini-btn">換隊</button>',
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
            '      <button id="rpg-mm-toggle" class="rpg-l1-mini-btn" type="button" title="收合／展開地圖">—</button>',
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
            '          <button id="rpg-btn-sandbox-lv" title="切換測試副本體驗等級（僅隔離練習有效）" style="display:' + ((options.syncLive || hallState.trialLabel) ? 'none' : 'inline-block') + ';background:#3c352a;color:#f5ebd4;border:1px solid #b5945c;border-radius:0;padding:0 4px;cursor:pointer;font-size:9.5px;font-weight:700;white-space:nowrap;line-height:15px">Lv.55↻</button>',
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

            '  <div id="rpg-dock-right"><div id="rpg-mobile-touch-bar"><button type="button" class="rpg-mt-btn" data-m-act="pot">補水</button><button type="button" class="rpg-mt-btn" data-m-act="focus">集火</button><button type="button" class="rpg-mt-btn" data-m-act="scatter">散開</button><button type="button" class="rpg-mt-btn is-ult" data-m-act="ult">奧義 0%</button><button type="button" class="rpg-mt-btn" data-m-act="skill">主技</button><button type="button" class="rpg-mt-btn" data-m-act="heal">治癒</button><button type="button" class="rpg-mt-btn" data-m-act="haste">加速</button><button type="button" class="rpg-mt-btn" data-m-act="auto">自動：關</button><button type="button" class="rpg-mt-btn" data-m-act="cast">自動技：關</button></div>',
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
            '<button id="rpg-mobile-drawer-btn" title="展開／收合隊伍與戰鬥日誌">隊伍／日誌</button><div id="rpg-highlight-banner" aria-live="polite"><strong class="rpg-hl-t"></strong><span class="rpg-hl-s"></span></div>',
            '<div id="rpg-toast"></div>',
            '<div id="rpg-exit-modal">',
            '  <div id="rpg-exit-card">',
            '    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid #6b6459">',
            '      <strong style="font-size:14px;color:#f3e5c2;letter-spacing:0.6px">離開／討伐選項</strong>',
            '      <button id="rpg-exit-close" class="rpg-l1-close-ear" type="button">關閉</button>',
            '    </div>',
            '    <div style="display:grid;gap:8px">',
            '      <button id="rpg-exit-retry" class="rpg-exit-btn is-primary" type="button"><img src="rpg/ui/l1_btn_restart_hd.png?v=l1hd3" alt=""><span>重新挑戰本王</span></button>',
            '      <button id="rpg-exit-idle" class="rpg-exit-btn is-danger" type="button"><img src="rpg/ui/l1_btn_quit_hd.png?v=l1hd3" alt=""><span>切回經典放置模式</span></button>',
            '      <button id="rpg-exit-cancel" class="rpg-exit-btn" type="button"><img src="rpg/ui/l1_btn_cancel_hd.png?v=l1hd3" alt=""><span>取消返回戰場</span></button>',
            '    </div>',
            '  </div>',
            '</div>',
            '<div id="rpg-death-banner">',
            '  <div class="rpg-death-title">角色陣亡</div>',
            '  <div id="rpg-death-msg"></div>',
            '  <button id="rpg-btn-revive">返回安全入口復活</button>',
            '</div>',
            '<div id="rpg-boss-hall-modal" class="rpg-modal-backdrop">',
            '  <div class="rpg-modal-card is-hall">',
            '    <div class="rpg-modal-head"><strong class="rpg-modal-title">BOSS 討伐殿堂</strong><button id="rpg-hall-close" class="rpg-l1-close-ear" type="button">關閉</button></div>',
            '    <div id="rpg-hall-body"></div>',
            '  </div>',
            '</div>',
            '<div id="rpg-battle-report-modal" class="rpg-modal-backdrop">',
            '  <div class="rpg-modal-card is-report">',
            '    <div class="rpg-modal-head"><strong id="rpg-report-title" class="rpg-modal-title">討伐戰報結算</strong><button id="rpg-report-close" class="rpg-l1-close-ear" type="button">關閉</button></div>',
            '    <div id="rpg-report-body"></div>',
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
        var {
            D, embeddedClient, iso, maps, combatApi, bossHallApi, hallState, options, initialQuality,
            initialMorph, initialWpnKey, initialPartyPreset, originX, originY, H, avatarName,
            sharedBuffDockEl, hudLayer, engine, saveBridge
        } = ctx;
        var {
            COMPANION_PRESET_ORDER, COMPANION_PRESET_LABELS, TACTIC_MODE_LABELS, buildPresetCompanions,
            readCompanionsFromPlayer, QUALITY_ORDER, QUALITY_LABELS, CLASSIC_HOTBAR_ICONS,
            L1_PIXEL_FONT_STACK, BASE_WALK_SPEED, MORPH_WALK_SPEED, MORPH_PRESETS
        } = D;

        function el(id) { return hudLayer.querySelector('#rpg-' + id); }
        var mapTitleEl = el('map-title'), badgeModeEl = el('badge-mode'), bossHallBtnEl = el('btn-boss-hall');
        var bossHallModalEl = el('boss-hall-modal'), bossHallBodyEl = el('hall-body');
        var battleReportModalEl = el('battle-report-modal'), battleReportTitleEl = el('report-title'), battleReportBodyEl = el('report-body');
        var rushBlessingModalEl = el('rush-blessing-modal'), rushBlessingTitleEl = el('rush-blessing-title');
        var rushBlessingSubEl = el('rush-blessing-sub'), rushBlessingBodyEl = el('rush-blessing-body');
        var rushStripEl = el('rush-strip'), rushStageTxtEl = el('rush-stage-txt'), rushBlessPillsEl = el('rush-bless-pills');
        var morphBtnEl = el('btn-morph'), hpBarEl = el('bar-hp'), hpTxtEl = el('txt-hp');
        var mpBarEl = el('bar-mp'), mpTxtEl = el('txt-mp'), expBarEl = el('bar-exp'), lvTxtEl = el('txt-lv');
        var expTxtEl = el('txt-exp'), statAcEl = el('stat-ac'), statPotsEl = el('stat-pots');
        var statKillsEl = el('stat-kills'), statGoldEl = el('stat-gold'), zoneFlagEl = el('zone-flag');
        var togglePartyBtnEl = el('btn-toggle-party'), toggleMmBtnEl = el('btn-toggle-mm');
        var buffToggleBtnEl = el('buff-toggle'), roleEl = el('hud-role'), sandboxLvBtnEl = el('btn-sandbox-lv');
        var statsEl = el('hud-stats'), targetEl = el('hud-target'), logEl = el('combat-log'), toastEl = el('toast');
        ctx.hotbarEl = (embeddedClient && root.L1_DOCK && typeof root.L1_DOCK.getHotbarElement === 'function' && root.L1_DOCK.getHotbarElement()) || hudLayer.querySelector('#rpg-hotbar');
        var etbTitleEl = el('etb-title'), etbHallBtnEl = el('etb-hall'), etbRecallBtnEl = el('etb-recall');
        var etbMorphBtnEl = el('etb-morph'), etbPartyBtnEl = el('etb-party'), etbMmBtnEl = el('etb-mm');
        var etbQualityBtnEl = el('etb-quality'), etbZoomBtnEl = el('etb-zoom');
        var etbSyncBtnEl = el('etb-sync'), etbExitBtnEl = el('etb-exit');
        var deathBannerEl = el('death-banner'), deathMsgEl = el('death-msg'), syncBtnEl = el('btn-sync'), recallBtnEl = el('btn-recall');
        var buffStripEl = el('buff-strip'), partyPanelEl = el('party-panel'), partyListEl = el('party-list');
        var tacticBtnEl = el('btn-tactic'), partyBtnEl = el('btn-party');
        var bossBarWrapEl = el('boss-bar-wrap'), bossNameEl = el('boss-name'), bossTagEl = el('boss-tag');
        var bossHpEl = el('boss-hp'), bossHpTxtEl = el('boss-hp-txt');
        var bossCastWrapEl = el('boss-cast-wrap'), bossCastLabelEl = el('boss-cast-label'), bossCastBarEl = el('boss-cast-bar');
        var bossStaggerWrapEl = el('boss-stagger-wrap'), bossStaggerLabelEl = el('boss-stagger-label');
        var bossStaggerBarEl = el('boss-stagger-bar'), partBreakWrapEl = el('part-break-wrap');
        var partBreakLabelEl = el('part-break-label'), partBreakBarEl = el('part-break-bar');
        var reflectWallBannerEl = el('reflect-wall-banner'), frostBannerEl = el('frost-banner');
        var debuffStripEl = el('debuff-strip'), tacBarEl = el('tactical-bar'), tacTeleBtnEl = el('tac-tele');
        var tacShieldBtnEl = el('tac-shield'), tacScatterBtnEl = el('tac-scatter'), tacUltBtnEl = el('tac-ult'), orderBarEl = el('order-bar');
        ctx.lastFormalCommitOk = true;
        var sfxBtnEl = el('btn-sfx'), bgmBtnEl = el('btn-bgm');
        if (options.syncLive && engine.setLiveSyncMode) engine.setLiveSyncMode(true);
        var qualityBtnEl = el('btn-quality'), mmBoxEl = el('minimap-box'), mmBodyEl = el('mm-body');
        var mmTitleEl = el('mm-title'), mmCoordEl = el('mm-coord'), mmModeEl = el('mm-mode');
        var mmToggleEl = el('mm-toggle'), mmCanvas = el('minimap-canvas');
        var mmCtx = mmCanvas ? mmCanvas.getContext('2d') : null;
        var chatSpearEl = el('chat-spear'), l1TooltipEl = el('l1-tooltip'), exitModalEl = el('exit-modal');
        var exitRetryBtnEl = el('exit-retry'), exitIdleBtnEl = el('exit-idle');
        var exitCancelBtnEl = el('exit-cancel'), exitCloseBtnEl = el('exit-close');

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
        hudLayer.addEventListener('mousedown', hideClassicTooltip);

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
        if (logEl) logEl.addEventListener('scroll', syncChatSpear, { passive: true });

        // 兩套工具列共用操作，嵌入版切換後另更新工具列狀態。
        function bindButton(button, action, refresh) {
            if (!button) return;
            button.addEventListener('click', function () {
                this.blur();
                action();
                if (refresh) syncHud();
            });
        }
        var mobileDrawerBtnEl = el('mobile-drawer-btn');
        bindButton(mobileDrawerBtnEl, function () {
            var opened = hudLayer.getAttribute('data-mobile-open') === '1';
            hudLayer.setAttribute('data-mobile-open', opened ? '0' : '1');
            mobileDrawerBtnEl.textContent = opened ? '隊伍／日誌' : '收合隊伍／日誌';
        });
        function togglePartyPanel() {
            var show = partyPanelEl.style.display === 'none';
            partyPanelEl.style.display = show ? 'block' : 'none';
            if (togglePartyBtnEl) togglePartyBtnEl.classList.toggle('is-active', show);
        }
        if (partyPanelEl) bindButton(togglePartyBtnEl, togglePartyPanel);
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
        function cycleMinimap() {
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
        }
        if (mmBoxEl) bindButton(toggleMmBtnEl, cycleMinimap);
        bindButton(mmModeEl, function () { setMinimapMode(ui.minimapMode === 'parchment' ? 'radar' : 'parchment'); });
        if (buffStripEl) bindButton(buffToggleBtnEl, function () {
            var hidden = buffStripEl.style.display === 'none';
            buffStripEl.style.display = hidden ? 'flex' : 'none';
            buffToggleBtnEl.innerHTML = hidden ? '&#9652;' : '&#9662;';
        });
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
            minimapCollapsed: false, hoverTile: null, hoverMobUid: null,
            mouseHoldMove: false, mouseHoldActive: false, mouseDownTime: 0, mouseHoldTimer: 0,
            lastKbVecKey: '0,0', toastTimer: null,
            debugFlags: { showGrid: false, showCollision: false, showPath: false, showAnchors: false, showTopDown: false },
            frameIntervals: [], lastFrameTime: 0, perf: { fps: 60, p50: 16.7, p95: 16.7 }, ready: false,
            playerAnimTimer: 0, playerFrameIdx: 0, playerAttackAnimTtl: 0,
            playerSkillAnimTtl: 0, playerSkillAnimDur: 0.46, playerHurtTtl: 0, playerLastMorphRight: true,
            playerRecoilX: 0, playerRecoilY: 0, playerWalkBobPhase: 0,
            renderWalkDist: 0, prevRenderX: null, prevRenderY: null,
            gridWalkDist: 0, prevGridU: null, prevGridV: null, portalCooldownSec: 0
        };

        function showToast(text, color) {
            if (!toastEl) return;
            toastEl.textContent = text;
            toastEl.style.color = color || '#f5ebd4';
            toastEl.style.borderColor = color || '#8a6a38';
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
                    ...[3, 8, 9, 7].map(skillEntry),
                    { kind: 'action', actionId: 'recall', name: '回城卷軸', keyHint: 'H', icon: '卷' },
                    skillEntry(10), { kind: 'empty' }, { kind: 'empty' }
                ];
            } else if (pNum === 3) {
                // F3 頁：隊伍戰術、編隊、變身、討伐殿堂、羊皮紙地圖、魔龍強攻 + 兩格原廠空槽
                raw = [
                    { kind: 'action', actionId: 'cycle_tactic', name: '切換隊伍戰術', keyHint: 'F5', icon: '陣' },
                    { kind: 'action', actionId: 'cycle_party', name: '切換同行編隊', keyHint: 'F6', icon: '隊' },
                    { kind: 'action', actionId: 'cycle_morph', name: '切換變身外觀', keyHint: 'F7', icon: '變' },
                    { kind: 'action', actionId: 'open_hall', name: '討伐殿堂選王', keyHint: 'F8', icon: '殿' },
                    { kind: 'action', actionId: 'toggle_parchment', name: '古羊皮紙戰術圖', keyHint: 'F9', icon: '圖' },
                    skillEntry(10), { kind: 'empty' }, { kind: 'empty' }
                ];
            } else {
                // F1 頁（預設 2×4 主力戰鬥）：普攻、遠攻、治癒、精準/核心技、斷招必殺、職業光環、紅水、綠水＋勇水
                raw = [1, 2, 4, 5, 6, 7, 8, 9].map(skillEntry);
            }
            function skillEntry(slot) { return { kind: 'skill', slot: slot }; }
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
            if (actionId === 'cycle_tactic') return cycleHallTacticManualOrAuto();
            if (actionId === 'cycle_party') return applyCompanionPreset();
            if (actionId === 'cycle_morph') return cycleMorph();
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
            if (isAnyModalOpen()) return { ok: false, reason: 'modal_open' };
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
            if (isAnyModalOpen()) return { ok: false, reason: 'modal_open' };
            var r = engine.dispatchCommand({ type: 'use_teleport_scroll' });
            if (r && !r.ok) {
                var tm = { no_teleport_scroll: '背包缺少瞬間移動卷軸！', blocked: '前方受阻，瞬移未消耗卷軸', cooldown: '瞬移卷軸冷卻中（' + (r.cdLeft || 0) + 's）', abs_barrier: '絕對屏障期間無法使用瞬移卷軸', stunned: '暈眩或麻痺狀態無法使用瞬移卷軸' };
                if (tm[r.reason]) showToast(tm[r.reason], (r.reason === 'blocked' || r.reason === 'cooldown') ? '#fde047' : '#fca5a5');
            }
            syncHud();
            return r;
        }

        function triggerTacticalShieldAction() {
            if (isAnyModalOpen()) return { ok: false, reason: 'modal_open' };
            var r = engine.dispatchCommand({ type: 'cast_tactical_shield' });
            if (r && !r.ok) {
                var sm = { no_shield_skill: '尚未習得聖結界／反擊屏障／絕對屏障', silenced: '沉默中！暫時無法施放護盾法術', cooldown: '護盾冷卻中（' + (r.cdLeft || 0) + 's）', no_mp: '魔力不足，無法施放護盾' };
                if (sm[r.reason]) showToast(sm[r.reason], r.reason === 'silenced' ? '#e879f9' : '#fde047');
            }
            syncHud();
            return r;
        }

        function triggerSquadScatterAction() {
            if (isAnyModalOpen()) return { ok: false, reason: 'modal_open' };
            var r = engine.dispatchCommand({ type: 'squad_scatter' });
            if (r && !r.ok) showToast(r.reason === 'no_companions' ? '目前沒有同行夥伴可下達散開指令' : ('散開指令冷卻中（' + (r.cdLeft || 0) + 's）'), '#fde047');
            syncHud(); return r;
        }
        function triggerSynergyUltimateAction() {
            if (isAnyModalOpen()) return { ok: false, reason: 'modal_open' };
            var r = engine.dispatchCommand({ type: 'cast_synergy_ultimate' });
            if (r && !r.ok) {
                var rMap = { not_enough_energy: '血盟連攜能量不足（目前 ' + (r.energy || 0) + '%／需 100%）', cooldown: '終極奧義冷卻中（' + (r.cdLeft || 0) + 's）', no_target: '場上目前沒有可鎖定的目標', abs_barrier: '絕對屏障期間無法施放終極奧義', stunned: '暈眩或麻痺狀態無法施放終極奧義', silenced: '沉默狀態無法施放終極奧義' };
                if (rMap[r.reason]) showToast(rMap[r.reason], r.reason === 'silenced' ? '#e879f9' : '#fde047');
            }
            syncHud(); return r;
        }

        bindButton(tacTeleBtnEl, triggerTeleportScrollAction);
        bindButton(tacShieldBtnEl, triggerTacticalShieldAction);
        function triggerSquadOrderAction(orderId) {
            if (isAnyModalOpen()) return { ok: false, reason: 'modal_open' };
            var r = engine.dispatchCommand({ type: 'squad_order', orderId: orderId });
            if (r && !r.ok) showToast(r.reason === 'no_companions' ? '目前沒有存活同行夥伴可執行戰術指令' : ('戰術指令冷卻中（' + (r.cdLeft || 0) + 's）'), '#fde047');
            syncHud(); return r;
        }
        bindButton(tacScatterBtnEl, triggerSquadScatterAction);
        bindButton(tacUltBtnEl, triggerSynergyUltimateAction);
        if (orderBarEl) orderBarEl.addEventListener('click', function (ev) { if (root.MOD_RPG_COMPANION_AI && root.MOD_RPG_COMPANION_AI.handleOrderBarClick) root.MOD_RPG_COMPANION_AI.handleOrderBarClick(ev, engine, showToast, syncHud, triggerSquadOrderAction, isAnyModalOpen); });
        function toggleAutoCast() { root.MOD_RPG_COMPANION_AI.toggleAutoCast(engine, showToast); syncHud(); } bindButton(el('etb-cast'), toggleAutoCast); var mobileTouchBarEl = el('mobile-touch-bar'); if (mobileTouchBarEl) mobileTouchBarEl.addEventListener('click', function (ev) { if (root.MOD_RPG_COMPANION_AI && root.MOD_RPG_COMPANION_AI.handleMobileTouchBarClick) root.MOD_RPG_COMPANION_AI.handleMobileTouchBarClick(ev, { pot: function () { engine.dispatchCommand({ type: 'use_hotbar', skillId: 'item_red_pot' }); syncHud(); }, focus: function () { triggerSquadOrderAction('focus_burst'); }, scatter: triggerSquadScatterAction, ult: triggerSynergyUltimateAction, skill: function () { triggerHotbarSlot(root.MOD_RPG_COMPANION_AI.getMobileMainSlot(engine, combatApi)); }, heal: function () { triggerHotbarSlot(4); }, haste: function () { triggerHotbarSlot(9); }, auto: function () { triggerHotbarSlot(10); }, cast: toggleAutoCast }, isAnyModalOpen); });
        bindButton(recallBtnEl, triggerRecallHome);

        function triggerHotbarSlot(slot) {
            if (isAnyModalOpen()) return { ok: false, reason: 'modal_open' };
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
                    showToast(r.autoAttack ? '已鎖定目標並持續普攻' : '已暫停普攻（避開反傷）', r.autoAttack ? '#f5d57a' : '#fca5a5');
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
                    bindButton(btn, function () { triggerHotbarFKey(ent.fKey); });
                    ctx.hotbarEl.appendChild(btn);
                    hotbarFSlots[ent.fKey] = { btn: btn, entry: ent };
                    return;
                }

                if (ent.kind === 'action') {
                    var actNumKey = (ent.keyHint && ent.keyHint !== ent.fKey) ? ent.keyHint : String((FKEY_LABELS.indexOf(ent.fKey) + 1) || '');
                    btn.setAttribute('data-action', ent.actionId);
                    btn.title = '[' + actNumKey + '] ' + ent.name;
                    btn.innerHTML = '<span class="rpg-slot-fmark">' + actNumKey + '</span>'
                        + '<span class="rpg-slot-key">' + actNumKey + '</span>'
                        + '<div class="rpg-slot-icon-box" style="width:46px;height:46px;padding:1px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0">'
                        + '  <img class="rpg-hd-icon" src="' + resolveActionIconSrc(ent.actionId) + '" alt="" style="width:100%;height:100%;object-fit:contain;image-rendering:auto;display:' + (showImg ? 'block' : 'none') + '">'
                        + '  <span class="rpg-emoji-icon" style="font-size:12px;color:#f3e5c2;line-height:1.1;display:' + (showImg ? 'none' : 'block') + '">' + ent.name.charAt(0) + '</span>'
                        + '</div>'
                        + '<span class="rpg-slot-name">' + ent.name.slice(0, 4) + '</span>'
                        + '<span class="rpg-cd-mask" style="display:none;position:absolute;inset:0;z-index:3;background:rgba(8,8,8,0.78);color:#fde047;font-weight:700;font-size:13px;align-items:center;justify-content:center"></span>';
                    var aImg = btn.querySelector('.rpg-hd-icon');
                    var aTxt = btn.querySelector('.rpg-emoji-icon');
                    aImg.onerror = function () { aImg.style.display = 'none'; aTxt.style.display = 'block'; aImg.dataset.failed = '1'; };
                    bindButton(btn, function () { triggerHotbarFKey(ent.fKey); });
                    ctx.hotbarEl.appendChild(btn);
                    hotbarFSlots[ent.fKey] = { btn: btn, entry: ent, img: aImg, emoji: aTxt };
                    return;
                }

                var sk = ent.skill;
                var keyLbl = sk.keyLabel || (sk.slot === 10 ? '0' : String(sk.slot));
                btn.setAttribute('data-slot', String(sk.slot));
                btn.title = '[' + keyLbl + '] ' + sk.name + (sk.mp ? '（MP ' + sk.mp + '）' : '');
                var extraImgFilter = sk.id === 'act_attack' ? 'filter:brightness(1.22) contrast(1.08);' : '';
                btn.innerHTML = '<span class="rpg-slot-fmark">' + keyLbl + '</span>'
                    + '<span class="rpg-slot-key">' + keyLbl + '</span>'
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

                bindButton(btn, function () { triggerHotbarSlot(sk.slot); });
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
                ledger_unreadable: '冷卻帳本讀取異常，為保護存檔已暫停正式入場',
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
                    fx_lightning_strike: '極道落雷', fx_thunder_storm: '雷霆風暴', fx_judgment: '極光雷電',
                    fx_flame_quake: '火風暴', fx_quake_burst: '震裂術', fx_earthquake: '地裂術',
                    fx_tornado: '龍捲風', fx_hell_fang: '地獄之牙', fx_stun: '衝擊之暈'
                };
                var sp = fxToSpell[fxKey] || '地裂術';
                this.playSpell(sp);
            }
        };

        // 2D 討伐殿堂專屬原廠 BGM 管理器（複用 L1_AUDIO / BOSS_CATALOG 單一真相源，嚴格互斥防雙重播放）
        var BOSS_HALL_BGM_MAP = (root.L1_AUDIO && root.L1_AUDIO.BOSS_HALL_BGM_MAP) || {
            blackelder: 'music153',
            baphomet: 'boss',
            dk: 'music162',
            elder: 'music153',
            kurt: 'music125',
            giltas: 'music133',
            antaras: 'music167',
            fafurion: 'music161',
            lindvior: 'music175',
            valakas: 'music130'
        };
        var rpgBgm = {
            audioEl: null,
            curTrack: null,
            fadeTimer: null,
            resolveTrackForMap: function (mData) {
                if (mData && mData.isBossHall) {
                    var bId = mData.bossId || (hallState && hallState.selectedBossId) || 'blackelder';
                    if (root.L1_AUDIO && typeof root.L1_AUDIO.resolveTrackForBoss === 'function') {
                        return root.L1_AUDIO.resolveTrackForBoss(bId);
                    }
                    var spec = (bossHallApi && bossHallApi.BOSS_CATALOG && bossHallApi.BOSS_CATALOG[bId]) || null;
                    return (spec && spec.bgmTrack) || BOSS_HALL_BGM_MAP[bId] || 'boss';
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

        bindButton(sfxBtnEl, function () {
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
        bindButton(bgmBtnEl, function () {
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

        var arenaColors = {
            thunder_spire: { base: '#1e293b', water: '#071121', pillar: '#38bdf8', wall: '#334155', road: '#4a607a', altar: '#1d3b5c', stone: '#2b4159' },
            blood_forge: { base: '#292120', water: '#b91c1c', pillar: '#f97316', wall: '#1c1917', road: '#57463d', altar: '#5c191e', stone: '#322926' },
            undead_throne: { base: '#1e293b', water: '#09141d', pillar: '#2dd4bf', wall: '#141b24', road: '#6b2128', altar: '#1e3f49', stone: '#2c3746' },
            wind_citadel: { base: '#1c2633', water: '#060d18', pillar: '#e2e8f0', wall: '#182230', road: '#3d4f66', altar: '#1b384d', stone: '#263242' }
        };
        function bakeMinimapBase() {
            if (!mmBaseCtx || !ctx.mapData) return;
            var cw = mmBaseCanvas.width, ch = mmBaseCanvas.height;
            var cellW = cw / ctx.mapData.width, cellH = ch / ctx.mapData.height;
            var G = maps.GROUND, P = maps.PROP;
            var isDungeon = ctx.mapData.theme === 'dungeon';
            var arenaTheme = ctx.mapData.isBossHall ? (ctx.mapData.arenaTheme || '') : '';
            var palette = Object.prototype.hasOwnProperty.call(arenaColors, arenaTheme) ? arenaColors[arenaTheme] : null;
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
                        else if (g === G.SHALLOW_WATER) pCol = 'rgba(28,118,128,0.34)';
                        else if (g === G.LAVA_EDGE) pCol = 'rgba(176,66,22,0.42)';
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
                    if (palette) {
                        col = palette.base;
                        if (g === G.WATER) col = palette.water;
                        else if (p === P.PILLAR) col = palette.pillar;
                        else if (blocked || p === P.WALL) col = palette.wall;
                        else if (g === G.SAFE) col = '#854d0e';
                        else if (g === G.ROAD) col = palette.road;
                        else if (g === G.ALTAR) col = palette.altar;
                        else if (g === G.STONE) col = palette.stone;
                    } else {
                        if (g === G.WATER) col = '#0c4a6e';
                        else if (g === G.SHALLOW_WATER) col = '#0f766e';
                        else if (g === G.LAVA_EDGE) col = '#9a3412';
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

        function drawMinimapMarker(x, y, radius, fill, stroke, width) {
            mmCtx.beginPath();
            mmCtx.arc(x, y, radius, 0, Math.PI * 2);
            if (fill) { mmCtx.fillStyle = fill; mmCtx.fill(); }
            if (stroke) { mmCtx.strokeStyle = stroke; mmCtx.lineWidth = width; mmCtx.stroke(); }
        }
        function renderMinimap() {
            if (!mmCtx || ui.minimapCollapsed || !ctx.mapData) return;
            var cw = mmCanvas.width, ch = mmCanvas.height;
            var cellW = cw / ctx.mapData.width, cellH = ch / ctx.mapData.height;
            var isParch = ui.minimapMode === 'parchment';
            mmCtx.drawImage(mmBaseCanvas, 0, 0);

            if (ctx.mapData.portalPoint) {
                var ptx = (ctx.mapData.portalPoint.u + 0.5) * cellW;
                var pty = (ctx.mapData.portalPoint.v + 0.5) * cellH;
                drawMinimapMarker(ptx, pty, isParch ? 4.2 : 3.4, isParch ? '#3b5998' : '#38bdf8');
            }
            var portalList = Array.isArray(ctx.mapData.portals) && ctx.mapData.portals.length
                ? ctx.mapData.portals
                : (ctx.mapData.dungeonPortal ? [ctx.mapData.dungeonPortal] : []);
            for (var dpli = 0; dpli < portalList.length; dpli++) {
                var dpItem = portalList[dpli];
                var dpx = (dpItem.u + 0.5) * cellW;
                var dpy = (dpItem.v + 0.5) * cellH;
                drawMinimapMarker(dpx, dpy, isParch ? 4.8 : 4.0, isParch ? '#6d28d9' : '#c084fc',
                    isParch ? '#fff4d6' : '#fde047', 1.2);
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
                var mx = mb.u * cellW, my = mb.v * cellH;
                var mobColor = mb.role === 'boss' ? (isParch ? '#991b1b' : '#facc15') : (mb.role === 'elite' ? '#d97706' : '#dc2626');
                drawMinimapMarker(mx, my, mb.role === 'boss' ? 5.2 : (mb.role === 'elite' ? 3.5 : 2.6), mobColor);
                if (mb.role === 'boss') drawMinimapMarker(mx, my, 6.4, null, isParch ? '#fef08a' : '#ef4444', 1.8);
                if (engine.state.targetMobUid === mb.uid) drawMinimapMarker(mx, my, 5.4, null, '#ffffff', 1.4);
            }

            var compListMm = engine.state.companions || [];
            for (var cmi = 0; cmi < compListMm.length; cmi++) {
                var cm = compListMm[cmi];
                drawMinimapMarker(cm.u * cellW, cm.v * cellH, 3, cm.state === 'DOWNED' ? '#64748b' : (isParch ? '#15803d' : '#4ade80'));
            }

            drawMinimapMarker(engine.player.u * cellW, engine.player.v * cellH, 4.4, isParch ? '#1d4ed8' : '#38bdf8', '#ffffff', 1.5);
            if (mmCoordEl) mmCoordEl.textContent = Math.floor(engine.player.u) + ', ' + Math.floor(engine.player.v);
        }

        if (mmBodyEl) bindButton(mmToggleEl, function () {
            ui.minimapCollapsed = !ui.minimapCollapsed;
            mmBodyEl.style.display = ui.minimapCollapsed ? 'none' : '';
            mmToggleEl.textContent = ui.minimapCollapsed ? '＋' : '—';
            if (!ui.minimapCollapsed) renderMinimap();
        });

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
            nextQuality = { hd: 'hd2d', classic_hd2d: 'hd2d', eco: 'powersave' }[nextQuality] || nextQuality;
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
            var isGiantArena = (mData.bossId === 'giltas' || mData.bossId === 'antaras' || mData.bossId === 'fafurion' || mData.bossId === 'lindvior' || mData.bossId === 'valakas');
            // 手機直式窄屏（<=520px）：自動放寬視野避免巨龍或首領切出左緣
            if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 520) {
                return isGiantArena ? 0.88 : 1.0;
            }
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
                var isGiantArena = (ctx.mapData.bossId === 'giltas' || ctx.mapData.bossId === 'antaras' || ctx.mapData.bossId === 'fafurion' || ctx.mapData.bossId === 'lindvior' || ctx.mapData.bossId === 'valakas');
                var isNarrowMobile = (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 520);
                var isShortBlackElder = (isThunderSpire && typeof window !== 'undefined' && window.innerHeight > 600 && window.innerHeight < 880);
                var baseWeight = (isNarrowMobile && isGiantArena) ? 0.72 : (isShortBlackElder ? 0.65 : (isThunderSpire ? 0.54 : 0.58));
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

        function isAnyModalOpen() {
            return !!(ui.rushModalOpen
                || (bossHallModalEl && bossHallModalEl.style.display === 'flex')
                || (battleReportModalEl && battleReportModalEl.style.display === 'flex')
                || (rushBlessingModalEl && rushBlessingModalEl.style.display === 'flex')
                || (exitModalEl && exitModalEl.style.display === 'flex'));
        }
        function syncModalOpenClass() {
            if (typeof document !== 'undefined' && document.documentElement) document.documentElement.classList.toggle('l1-rpg-modal-open', isAnyModalOpen());
        }

        function switchMap(nextMapId, mobCountOverride, spawnU, spawnV, mapOpts) {
            if (!maps.createMapById) return false;
            var targetId = nextMapId || 'talking_island_outskirts';
            if (bossHallModalEl) bossHallModalEl.style.display = 'none';
            if (battleReportModalEl) battleReportModalEl.style.display = 'none';
            if (rushBlessingModalEl) rushBlessingModalEl.style.display = 'none';
            ui.rushModalOpen = false;
            if (!mapOpts || !mapOpts.rush) { hallState.activeRush = null; }
            if (!mapOpts || !mapOpts.rush || mapOpts.rush.rushId !== 'toi_expedition') { hallState.activeToi = null; }
            syncModalOpenClass(); ui.renderHitstopMs = 0; if (root.MOD_RPG_COMPANION_AI && root.MOD_RPG_COMPANION_AI.clearHighlightBannerTimer) root.MOD_RPG_COMPANION_AI.clearHighlightBannerTimer(hudLayer);
            ctx.mapData = maps.createMapById(targetId, options.seed || 20261128, mapOpts);
            resetHallTactics();
            var bhCfg = (targetId === 'boss_hall' && mapOpts) ? {
                bossId: mapOpts.bossId || 'blackelder',
                difficulty: mapOpts.difficulty || 'practice',
                formalMode: !!mapOpts.formalMode,
                oaths: Array.isArray(mapOpts.oaths) ? mapOpts.oaths.slice() : [],
                rush: mapOpts.rush || null,
                lootOpts: mapOpts.lootOpts || null,
                siegeVariant: mapOpts.siegeVariant, siegeDeployment: mapOpts.siegeDeployment, siegeDeploymentPreset: mapOpts.siegeDeploymentPreset, siegeEntryScope: mapOpts.siegeEntryScope || ''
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
            if (ctx.mapData.terrainLabel) appendLog(ctx.mapData.terrainLabel, '#fcd34d');
            if (ctx.dpsCtrl) ctx.dpsCtrl.resetForMap(ctx.mapData);
            syncHud();
            return true;
        }

        function resetHallTactics() {
            ctx.hallTacticState = null;
            lastHallTacticSyncSec = -999;
            if (engine && typeof engine.dispatchCommand === 'function') engine.dispatchCommand({ type: 'clear_manual_tactic' });
        }

        // 戰報重試會呼叫進場流程，進場失敗時才回呼戰報，避免初始化時互相依賴。
        var shared = { scene: ctx, rpgSfx, showToast, appendLog, translateSyncError, switchMap, syncModalOpenClass, battleReportModalEl };
        var hall = root.MOD_RPG_SCENE_HALL_MODAL.createHallModalController({
            ...shared, ui, syncHud, resetHallTactics, syncBossHallTactics,
            bossHallModalEl, bossHallBodyEl, deathBannerEl, sandboxLvBtnEl, syncBtnEl,
            rushBlessingModalEl, rushBlessingTitleEl, rushBlessingSubEl, rushBlessingBodyEl,
            reshowDefeatReportIfDead: function () { report.reshowDefeatReportIfDead(); }
        });
        var report = root.MOD_RPG_SCENE_REPORT.createReportController({
            ...shared, hall, battleReportTitleEl, battleReportBodyEl
        });
        var { enterBossHall, startBossRush, startKentSiegeDefense, openBossHallModal, applyPlayerStatsObj, applySandboxPowerTier } = hall;
        var { isDeadInBossHall, reshowDefeatReportIfDead, handleBossHallCleared, handleBossHallFailed, showBattleReportModal } = report;
        hall.bindEntryControls();
        bindButton(bossHallBtnEl, openBossHallModal);
        var hallCloseBtn = hudLayer.querySelector('#rpg-hall-close');
        if (hallCloseBtn) hallCloseBtn.addEventListener('click', function () { if (bossHallModalEl) bossHallModalEl.style.display = 'none'; reshowDefeatReportIfDead(); syncModalOpenClass(); });
        var repCloseBtn = hudLayer.querySelector('#rpg-report-close');
        if (repCloseBtn) repCloseBtn.addEventListener('click', function () { if (isDeadInBossHall()) return; if (battleReportModalEl) battleReportModalEl.style.display = 'none'; syncModalOpenClass(); });

        function cycleQuality() {
            var idx = QUALITY_ORDER.indexOf(ui.quality);
            applyQuality(QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length]);
        }
        function cycleMorph() {
            var idx = MORPH_PRESETS.indexOf(ui.appearance.morph);
            return setAppearance({ morph: MORPH_PRESETS[(idx + 1) % MORPH_PRESETS.length] });
        }
        bindButton(qualityBtnEl, cycleQuality);
        bindButton(morphBtnEl, cycleMorph);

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
            bindButton(tacticBtnEl, function () { cycleHallTacticManualOrAuto(false); });
            tacticBtnEl.addEventListener('contextmenu', function (ev) {
                ev.preventDefault();
                this.blur();
                cycleHallTacticManualOrAuto(true);
            });
        }

        bindButton(partyBtnEl, function () { applyCompanionPreset(null); });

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
            if (ctx.dpsCtrl) ctx.dpsCtrl.sync();
            if (ctx.siegeHudCtrl) ctx.siegeHudCtrl.sync();
            var p = engine.player;
            var liveOn = !!(saveBridge && saveBridge.getStats().liveSyncEnabled);
            if (badgeModeEl) {
                if (hallState.trialLabel && !liveOn) {
                    badgeModeEl.textContent = '試穿沙盒';
                    badgeModeEl.style.background = '#4c265e';
                } else {
                    badgeModeEl.textContent = 'RPG v2.4.1 HD-2D';
                    badgeModeEl.style.background = '#6e4e20';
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
                    var mRaw = ui.appearance.morph ? String(ui.appearance.morph) : '';
                    var mShort = mRaw ? mRaw.replace('烈焰的死亡騎士', '烈焰死騎').replace('真死亡騎士 ', '').replace('死亡騎士', '死騎') : '';
                    etbMorphBtnEl.textContent = mShort ? ('變身:' + (mShort.length > 6 ? mShort.slice(0, 6) : mShort)) : '變身';
                    etbMorphBtnEl.title = mRaw ? ('變身外觀：' + mRaw) : '切換角色變身外觀';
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
                        partyListEl.innerHTML = '<div style="color:#b8ad96;font-size:10px">目前無同行夥伴（點擊右上「單人」切換編隊）</div>';
                    } else {
                        var rowsHtml = [];
                        for (var pci = 0; pci < compRows.length; pci++) {
                            var compItem = compRows[pci];
                            var cRatio = Math.max(0, Math.min(100, (compItem.hp / Math.max(1, compItem.mhp)) * 100));
                            var roleIcon = compItem.kind === 'pet' ? '［寵］' : (compItem.kind === 'summon' ? '［召］' : (compItem.canHeal ? '［醫］' : (compItem.attackKind === 'ranged' ? '［弓］' : '［戰］')));
                            var isDown = compItem.state === 'DOWNED';
                            var barColor = isDown ? '#6e6456' : (compItem.canHeal ? '#6ea8d6' : (compItem.kind === 'summon' ? '#b496d8' : '#6cb868'));
                            var stTag = isDown ? ('' + Math.ceil(compItem.downedTimer || 0) + 's') : (Math.floor(compItem.hp) + '/' + Math.floor(compItem.mhp));
                            rowsHtml.push(
                                '<div class="rpg-party-row' + (isDown ? ' is-down' : '') + '">'
                                + '<div class="rpg-party-row-head">'
                                + '<span class="rpg-party-row-name">' + roleIcon + compItem.name + ' <span class="rpg-party-row-lv">Lv.' + compItem.lv + '</span></span>'
                                + '<span class="rpg-party-row-hp">' + stTag + '</span>'
                                + '</div>'
                                + '<div class="rpg-party-bar-track"><div class="rpg-party-bar-fill" style="background:' + barColor + ';width:' + cRatio.toFixed(1) + '%"></div></div>'
                                + '</div>'
                            );
                        }
                        partyListEl.innerHTML = rowsHtml.join('');
                    }
                }
            }

            if (bossBarWrapEl) {
                var siegeStH = (engine.getSiegeState ? engine.getSiegeState() : null);
                var bossMob = null;
                for (var bmi = 0; bmi < engine.state.mobs.length; bmi++) {
                    if (engine.state.mobs[bmi].role === 'boss') { bossMob = engine.state.mobs[bmi]; break; }
                }
                var showBoss = !!(siegeStH || (bossMob && bossMob.state !== combatApi.MOB_STATES.DEAD && (bossMob.state !== combatApi.MOB_STATES.IDLE || bossMob.hp < bossMob.maxHp || Math.hypot(bossMob.u - p.u, bossMob.v - p.v) < 11)));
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
                    if (siegeStH && siegeStH.isAssault) {
                        var asObj = (!siegeStH.gateBreached && siegeStH.gate) ? siegeStH.gate : (siegeStH.assaultTower || siegeStH.gate);
                        if (asObj) {
                            bossNameEl.textContent = (!siegeStH.gateBreached ? '風木城門・階段 1 破門' : ('風木守護塔・階段 ' + siegeStH.phase)) + '（弓手 ' + siegeStH.aliveArchers + '/' + siegeStH.totalArchers + '）';
                            bossTagEl.textContent = siegeStH.formalMode ? '正式攻城' : '攻城演練'; bossTagEl.style.background = siegeStH.formalMode ? '#92400e' : '#0369a1';
                            bossHpEl.style.width = Math.max(0, Math.min(100, (asObj.hp / Math.max(1, asObj.maxHp)) * 100)).toFixed(1) + '%'; bossHpTxtEl.textContent = asObj.name + ' ' + asObj.hp + ' / ' + asObj.maxHp + '（' + asObj.hpPct + '%）';
                        }
                    } else if (siegeStH && siegeStH.tower) {
                        var twH = siegeStH.tower;
                        bossNameEl.textContent = siegeStH.isEndless ? ('無盡守城・第 ' + siegeStH.waveNumber + ' 波（第 ' + siegeStH.cycleNumber + ' 輪・' + siegeStH.aliveEnemies + ' 敵）') : ('肯特守護塔・第 ' + siegeStH.waveNumber + '/' + siegeStH.totalWaves + ' 波（' + siegeStH.aliveEnemies + ' 敵）');
                        bossTagEl.textContent = siegeStH.isEndless ? (siegeStH.formalMode ? '無盡正式' : '無盡演練') : (siegeStH.formalMode ? '正式守城' : '守城演練');
                        bossTagEl.style.background = siegeStH.formalMode ? '#92400e' : '#0369a1';
                        bossHpEl.style.width = Math.max(0, Math.min(100, (twH.hp / Math.max(1, twH.maxHp)) * 100)).toFixed(1) + '%';
                        bossHpTxtEl.textContent = '守護塔 ' + twH.hp + ' / ' + twH.maxHp + '（' + twH.hpPct + '%）';
                    } else {
                        bossNameEl.textContent = bossMob.name + ' Lv.' + bossMob.lv;
                        var activeOathCnt = (snapTac && Array.isArray(snapTac.oaths)) ? snapTac.oaths.length : 0;
                        bossTagEl.textContent = bossMob.difficultyTag === 'heroic' ? (activeOathCnt > 0 ? ('英雄・誓約×' + activeOathCnt) : '英雄強化') : (bossMob.difficultyTag === 'authentic' ? '原版真身' : (bossMob.difficultyTag === 'practice' ? '體驗版' : '挑戰版'));
                        bossTagEl.style.background = bossMob.difficultyTag === 'heroic' ? (activeOathCnt > 0 ? '#991b1b' : '#b91c1c') : (bossMob.difficultyTag === 'authentic' ? '#581c87' : '#0369a1');
                        bossHpEl.style.width = Math.max(0, Math.min(100, (bossMob.hp / Math.max(1, bossMob.maxHp)) * 100)).toFixed(1) + '%';
                        bossHpTxtEl.textContent = 'HP ' + bossMob.hp + ' / ' + bossMob.maxHp;
                    }
                    if (bossMob && bossMob.state !== combatApi.MOB_STATES.DEAD && bossMob.castState) {
                        bossCastWrapEl.style.display = 'block';
                        var cPct = Math.max(0, Math.min(100, (bossMob.castState.elapsed / Math.max(0.05, bossMob.castState.duration)) * 100));
                        bossCastBarEl.style.width = cPct.toFixed(1) + '%';
                        var intrSlot = (combatApi && typeof combatApi.getInterruptSlotForClass === 'function')
                            ? combatApi.getInterruptSlotForClass(engine.getHotbarSkills ? engine.getHotbarSkills() : combatApi.HOTBAR_SKILLS)
                            : null, intrKey = intrSlot && (mobileTouchBarEl && mobileTouchBarEl.offsetParent ? '「主技」' : ' [' + intrSlot.keyLabel + '] ');
                        if (bossMob.castState.castKind === 'reflect_wall' || bossMob.castState.harmless) {
                            bossCastLabelEl.textContent = intrSlot
                                ? ('蓄力【血壁空間】快按' + intrKey + '斷招阻止反傷並開破綻！')
                                : '蓄力【血壁空間】即將展開三系反傷結界！';
                        } else {
                            bossCastLabelEl.textContent = intrSlot
                                ? ('蓄力【' + bossMob.castState.skn + '】跑出紅圈或按' + intrKey + '斷招！')
                                : ('蓄力【' + bossMob.castState.skn + '】請立即跑出紅圈閃避！');
                        }
                    } else {
                        bossCastWrapEl.style.display = 'none';
                    }
                    var stgLeft = bossMob ? Math.max(0, (bossMob.staggerUntil || 0) - (engine.state.simTimeSec || 0)) : 0;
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
                        if (tacUltBtnEl && snapTac.synergy) {
                            var sy = snapTac.synergy, syPct = Math.max(0, Math.min(100, Number(sy.pct) || 0)), syCd = Number(sy.cdSec) || 0, syReady = !!(sy.ready && !p.dead);
                            tacUltBtnEl.disabled = !!(p.dead || !syReady);
                            tacUltBtnEl.classList.toggle('is-ready', syReady);
                            tacUltBtnEl.classList.toggle('is-cd', !syReady);
                            tacUltBtnEl.style.setProperty('--ult-pct', syPct + '%');
                            tacUltBtnEl.title = '【' + (sy.ultName || '終極奧義') + '】連攜能量 ' + syPct + '%／100% [R]';
                            tacUltBtnEl.textContent = syReady ? ('[R] ' + (sy.shortLabel || '奧義') + ' 就緒') : (syCd > 0.05 ? ('[R] 冷卻 ' + Math.ceil(syCd) + 's') : ('[R] 奧義 ' + syPct + '%'));
                        }
                        var hasAliveCompNow = (engine.state.companions || []).some(function (c) { return c && c.state !== combatApi.COMPANION_STATES.DOWNED; }); if (orderBarEl && snapTac.squadOrder && root.MOD_RPG_COMPANION_AI) root.MOD_RPG_COMPANION_AI.syncOrderButtonsDom(orderBarEl, snapTac.squadOrder, p.dead, hasAliveCompNow, snapTac.squadFormation);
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

            if (mobileTouchBarEl && root.MOD_RPG_COMPANION_AI && root.MOD_RPG_COMPANION_AI.syncMobileTouchBarDom) { var tacMob = engine.getTacticalState ? engine.getTacticalState() : null; var aliveMob = (engine.state.companions || []).some(function (c) { return c && c.state !== combatApi.COMPANION_STATES.DOWNED; }); root.MOD_RPG_COMPANION_AI.syncMobileTouchBarDom(mobileTouchBarEl, tacMob, p, aliveMob, engine.state); }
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
            var sgNowE = (engine && engine.getSiegeState) ? engine.getSiegeState() : null;
            if (exitRetryBtnEl) {
                var retryLbl = exitRetryBtnEl.querySelector('span');
                var isToiFloor = !!(ctx.mapData && ctx.mapData.bossId && String(ctx.mapData.bossId).indexOf('toi_') === 0);
                var retryTxt = (ctx.mapData && ctx.mapData.isSiegeAssault) ? '重新攻城' : ((ctx.mapData && ctx.mapData.isSiegeDefense) ? '重新守城' : ((ctx.mapData && ctx.mapData.isBossHall) ? (isToiFloor ? '重新挑戰本層' : '重新挑戰本王') : '前往 BOSS 討伐殿堂'));
                if (retryLbl) retryLbl.textContent = retryTxt; else exitRetryBtnEl.textContent = retryTxt;
            }
            if (sgNowE && sgNowE.isEndless && sgNowE.formalMode && !sgNowE.settled && (sgNowE.wavesCleared || 0) >= 5) showToast('注意：直接離場將放棄本場里程碑獎勵，請於每 5 波波間點擊「結算撤離」領獎！', '#fca5a5');
            else if (ctx.mapData && ctx.mapData.bossId && String(ctx.mapData.bossId).indexOf('toi_') === 0 && hallState && hallState.activeToi) showToast('注意：直接離場將放棄傲慢之塔尚未撤離的遠征戰利品，請於過層抉擇窗點「立即撤離」！', '#fca5a5');
            exitModalEl.style.display = 'flex';
            syncModalOpenClass();
        }
        function closeExitModal() { if (exitModalEl) exitModalEl.style.display = 'none'; syncModalOpenClass(); }

        function cycleZoom() {
            ui.zoom = (ctx.mapData && ctx.mapData.isBossHall && Math.abs(ui.zoom - 1.0) < 0.08) ? 1.25 : 1.0;
            ui.manualZoomLocked = true;
            if (ctx.sceneRef && ctx.sceneRef.cameras && ctx.sceneRef.cameras.main) ctx.sceneRef.cameras.main.setZoom(ui.zoom);
            var zBtn = hudLayer.querySelector('#rpg-btn-reset-cam');
            if (zBtn) zBtn.title = '切換鏡頭倍率（目前 ' + ui.zoom.toFixed(2) + 'x）';
            if (etbZoomBtnEl) etbZoomBtnEl.textContent = ui.zoom.toFixed(2) + 'x';
            showToast('鏡頭倍率：' + ui.zoom.toFixed(2) + 'x', '#edd6a0');
        }

        function bindOverlayChromeEvents() {
            if (embeddedClient) {
                bindButton(etbHallBtnEl, openBossHallModal);
                bindButton(etbRecallBtnEl, triggerRecallHome);
                bindButton(etbMorphBtnEl, cycleMorph, true);
                if (partyPanelEl) bindButton(etbPartyBtnEl, togglePartyPanel, true);
                if (mmBoxEl) bindButton(etbMmBtnEl, cycleMinimap, true);
                bindButton(etbQualityBtnEl, cycleQuality, true);
                bindButton(etbZoomBtnEl, cycleZoom);
                if (syncBtnEl) bindButton(etbSyncBtnEl, function () { syncBtnEl.click(); });
                bindButton(etbExitBtnEl, openExitModal);
            }

            bindButton(el('btn-reset-cam'), cycleZoom);
            bindButton(el('btn-exit'), function () {
                if (exitModalEl && exitModalEl.style.display === 'flex') closeExitModal();
                else openExitModal();
            });
            bindButton(exitRetryBtnEl, function () {
                closeExitModal();
                if (ctx.mapData && (ctx.mapData.isSiegeDefense || ctx.mapData.isSiegeAssault) && typeof startKentSiegeDefense === 'function') {
                    var curSg = (engine && engine.getSiegeState) ? engine.getSiegeState() : null;
                    startKentSiegeDefense((curSg && curSg.difficulty) || hallState.selectedDifficulty || 'practice', !!(curSg ? curSg.formalMode : hallState.formalEntry), { siegeVariant: ctx.mapData.isSiegeAssault ? 'windwood_assault' : ((curSg && curSg.variant) || 'standard'), siegeDeployment: hallState.siegePreDeployment || null, siegeDeploymentPreset: hallState.siegeDeployPreset || 'balanced' });
                } else if (ctx.mapData && ctx.mapData.isBossHall) {
                    enterBossHall(hallState.selectedBossId, hallState.selectedDifficulty, hallState.formalEntry, false);
                } else { openBossHallModal(); }
            });
            bindButton(exitIdleBtnEl, function () { closeExitModal(); ctx.closeRpgScene(); });
            bindButton(exitCancelBtnEl, closeExitModal);
            bindButton(exitCloseBtnEl, closeExitModal);
            if (exitModalEl) exitModalEl.addEventListener('click', function (ev) {
                if (ev.target === exitModalEl) closeExitModal();
            });
            bindButton(el('dragon-pvp-btn'), function () { triggerHotbarSlot(10); });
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

        function showHighlightBanner(title, sub, color) { if (root.MOD_RPG_COMPANION_AI && root.MOD_RPG_COMPANION_AI.showHighlightBannerDom) root.MOD_RPG_COMPANION_AI.showHighlightBannerDom(hudLayer, title, sub, color); }
        function cleanupHud() { ui.renderHitstopMs = 0; if (root.MOD_RPG_COMPANION_AI && root.MOD_RPG_COMPANION_AI.clearHighlightBannerTimer) root.MOD_RPG_COMPANION_AI.clearHighlightBannerTimer(hudLayer); if (ctx.dpsCtrl) { try { ctx.dpsCtrl.destroy(); } catch (eDps) {} } if (ctx.siegeHudCtrl) { try { ctx.siegeHudCtrl.destroy(); } catch (eSgH) {} } if (typeof unsubAudio === 'function') { try { unsubAudio(); } catch (e) {} unsubAudio = null; } rpgBgm.stop(); }

        ctx.ui = ui;

        return {
            ui, rpgSfx, rpgBgm, bossHallModalEl, battleReportModalEl, deathMsgEl, exitModalEl,
            showToast, showHighlightBanner, appendLog, translateSyncError, triggerHotbarFKey, switchHotbarPage,
            triggerRecallHome, triggerTeleportScrollAction, triggerTacticalShieldAction, triggerSquadScatterAction, triggerSynergyUltimateAction, triggerSquadOrderAction,
            triggerHotbarSlot, rebuildHotbarButtons, applyPlayerStatsObj, applySandboxPowerTier,
            renderMinimap, resolveOpeningZoom, computeOpeningCamFocus, applyQuality, setAppearance, applyCompanionPreset,
            switchMap, enterBossHall, startBossRush, handleBossHallCleared, handleBossHallFailed,
            openBossHallModal, isDeadInBossHall, reshowDefeatReportIfDead, showBattleReportModal, isAnyModalOpen,
            syncHud, openExitModal, closeExitModal, cycleZoom, bindOverlayChromeEvents, cleanupHud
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
