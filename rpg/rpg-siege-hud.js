/**
 * rpg/rpg-siege-hud.js — v6.0.0《無盡守城：雙線軍團》戰中三守點威脅面板與波間二選一彈窗
 *
 * - 獨立按需子模組（登入頁 0 KB，不佔用 rpg-scene-hud.js / rpg-scene.js 行數額度）
 * - 古典暗金石板風格（0 藍灰、0 Emoji、0 禁用詞），僅於無盡守城模式顯示
 * - DOM 寫入採簽章快取比對，狀態未變絕不無謂重繪
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.MOD_RPG_SIEGE_HUD = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[rpg-siege-hud] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var POST_META = [
        { id: 'nw', label: '西北城門', short: '西北門', accent: '#f59e0b' },
        { id: 'ne', label: '東北城門', short: '東北門', accent: '#38bdf8' },
        { id: 'tower', label: '中央守護塔', short: '守護塔', accent: '#fde047' }
    ];
    var POST_NEXT = { nw: 'ne', ne: 'tower', tower: 'nw' };
    var POST_SHORT = { nw: '西北', ne: '東北', tower: '守塔' };

    function escapeHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function ensureStyleTag() {
        if (typeof document === 'undefined' || document.getElementById('rpg-siege-hud-style')) return;
        var st = document.createElement('style');
        st.id = 'rpg-siege-hud-style';
        st.textContent = ''
            + '#rpg-siege-lane-hud{position:absolute;top:64px;right:160px;width:248px;z-index:26;pointer-events:auto;'
            + 'background:linear-gradient(180deg,rgba(22,17,12,0.94),rgba(12,9,7,0.96));'
            + 'border:1px solid #9a7b42;box-shadow:0 4px 16px rgba(0,0,0,0.68),inset 0 0 0 1px rgba(246,210,126,0.16);'
            + 'color:#efe2c4;font-family:"Microsoft JhengHei","PMingLiU",serif;font-size:11px;padding:7px 8px;display:none;}'
            + '@media (max-width:768px){#rpg-siege-lane-hud{top:146px;right:6px;width:150px;padding:4px 5px;font-size:10px;}#rpg-siege-lane-hud .rpg-sg-head{flex-wrap:wrap;gap:2px;}#rpg-siege-lane-hud .rpg-sg-lane{padding:2px 5px;}#rpg-siege-lane-hud .rpg-sg-lane-def{display:none;}}'
            + '#rpg-siege-entry-cover{position:absolute;inset:0;z-index:0;display:flex;align-items:center;justify-content:center;'
            + 'background:#0c0907;color:#fde68a;font-size:16px;letter-spacing:1px;pointer-events:auto;}'
            + '.rpg-sg-head{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(154,123,66,0.45);padding-bottom:4px;margin-bottom:5px;}'
            + '.rpg-sg-title{font-weight:700;color:#fde68a;font-size:12px;letter-spacing:0.4px;}'
            + '.rpg-sg-badge{font-size:10px;padding:1px 5px;border:1px solid #b45309;background:rgba(120,53,15,0.55);color:#fde68a;}'
            + '.rpg-sg-lanes{display:flex;flex-direction:column;gap:4px;margin-bottom:6px;}'
            + '.rpg-sg-lane{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:4px 6px;'
            + 'background:rgba(30,22,14,0.85);border:1px solid rgba(138,108,58,0.45);}'
            + '.rpg-sg-lane.is-alert{border-color:#dc2626;background:rgba(69,18,14,0.88);}'
            + '.rpg-sg-lane-l{display:flex;flex-direction:column;gap:1px;min-width:0;}'
            + '.rpg-sg-lane-name{font-weight:700;color:#f8e6ba;font-size:11px;}'
            + '.rpg-sg-lane-def{color:#bcae8f;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:128px;}'
            + '.rpg-sg-threat{font-size:10px;font-weight:700;padding:1px 5px;border:1px solid rgba(180,140,70,0.4);white-space:nowrap;}'
            + '.rpg-sg-threat.is-safe{color:#86efac;border-color:rgba(74,222,128,0.35);background:rgba(20,50,28,0.65);}'
            + '.rpg-sg-threat.is-busy{color:#fde68a;border-color:rgba(245,158,11,0.5);background:rgba(75,46,12,0.65);}'
            + '.rpg-sg-threat.is-danger{color:#fecaca;border-color:#ef4444;background:rgba(127,29,29,0.88);}'
            + '.rpg-sg-actions{display:flex;gap:4px;margin-bottom:5px;}'
            + '.rpg-sg-btn{flex:1;padding:3px 5px;cursor:pointer;font-size:10px;font-weight:700;color:#f5e6c8;'
            + 'background:linear-gradient(180deg,#3d2b18,#261a0e);border:1px solid #9a7b42;font-family:inherit;}'
            + '.rpg-sg-btn:hover{border-color:#fde68a;color:#fff7dc;}'
            + '.rpg-sg-btn.is-active{background:linear-gradient(180deg,#6b4616,#42290a);border-color:#fde047;color:#fef08a;}'
            + '.rpg-sg-roster{display:flex;flex-wrap:wrap;gap:3px;}'
            + '.rpg-sg-chip{padding:2px 5px;cursor:pointer;font-size:10px;color:#efe2c4;background:#1c140d;border:1px solid #785d32;font-family:inherit;}'
            + '.rpg-sg-chip:hover{border-color:#fde047;color:#fef9c3;}'
            + '#rpg-siege-intermission-modal{position:absolute;inset:0;z-index:48;display:none;align-items:center;justify-content:center;'
            + 'background:rgba(8,6,4,0.78);pointer-events:auto;font-family:"Microsoft JhengHei","PMingLiU",serif;}'
            + '.rpg-sgi-box{width:min(540px,92vw);background:linear-gradient(180deg,#1d1610,#110d09);'
            + 'border:2px solid #b6904d;box-shadow:0 12px 36px rgba(0,0,0,0.85),inset 0 0 0 1px rgba(253,230,138,0.2);padding:16px 18px;color:#efe2c4;}'
            + '.rpg-sgi-title{font-size:17px;font-weight:700;color:#fde68a;margin-bottom:4px;letter-spacing:0.6px;}'
            + '.rpg-sgi-sub{font-size:12px;color:#cbbba0;margin-bottom:12px;}'
            + '.rpg-sgi-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;}'
            + '.rpg-sgi-card{display:flex;flex-direction:column;gap:6px;padding:12px;cursor:pointer;text-align:left;'
            + 'background:linear-gradient(180deg,#2b2015,#1a130c);border:1px solid #9a7b42;color:#f5e6c8;font-family:inherit;}'
            + '.rpg-sgi-card:hover{border-color:#fde047;background:linear-gradient(180deg,#3a2a19,#24190e);}'
            + '.rpg-sgi-card-h{font-size:14px;font-weight:700;color:#fde68a;}'
            + '.rpg-sgi-card-d{font-size:11px;line-height:1.5;color:#d6c6a8;}'
            + '.rpg-sgi-card-k{font-size:11px;font-weight:700;color:#86efac;}'
            + '.rpg-sgi-card.is-risk .rpg-sgi-card-k{color:#fca5a5;}'
            + '.rpg-sgi-foot{font-size:11px;color:#b8a789;border-top:1px solid rgba(154,123,66,0.4);padding-top:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;}';
        document.head.appendChild(st);
    }

    function createSiegeHudController(ctx) {
        if (!ctx || !ctx.hudLayer || !ctx.engine || typeof document === 'undefined') {
            return { sync: function () {}, destroy: function () {} };
        }
        ensureStyleTag();

        var panelEl = document.createElement('div');
        panelEl.id = 'rpg-siege-lane-hud';
        ctx.hudLayer.appendChild(panelEl);

        var modalEl = document.createElement('div');
        modalEl.id = 'rpg-siege-intermission-modal';
        ctx.hudLayer.appendChild(modalEl);

        var lastPanelSig = '';
        var lastModalSig = '';
        var interAutoTimer = null;
        var interAutoLeft = 0;

        function clearInterAutoTimer() {
            if (interAutoTimer) {
                clearInterval(interAutoTimer);
                interAutoTimer = null;
            }
            interAutoLeft = 0;
        }

        function getMercs() {
            var list = (ctx.engine.state && Array.isArray(ctx.engine.state.companions)) ? ctx.engine.state.companions : [];
            return list.filter(function (c) { return c && c.kind === 'merc'; });
        }

        function describeThreat(th) {
            if (!th) return { cls: 'is-safe', text: '防線穩固', alert: false };
            if (th.sappers > 0 && th.enemies > 0) return { cls: 'is-danger', text: '爆破兵逼近', alert: true };
            if (th.artilleryCharging > 0) return { cls: 'is-danger', text: '攻城砲蓄力', alert: true };
            if (th.boss) return { cls: 'is-danger', text: '敵將壓境', alert: true };
            if (th.enemies > 0) return { cls: 'is-busy', text: '交戰 ' + th.enemies + ' 敵', alert: false };
            return { cls: 'is-safe', text: '防線穩固', alert: false };
        }

        panelEl.addEventListener('click', function (ev) {
            var presetBtn = ev.target && ev.target.closest ? ev.target.closest('[data-sg-preset]') : null;
            if (presetBtn && ctx.engine.applySiegeDeploymentPreset) {
                var pr = presetBtn.getAttribute('data-sg-preset');
                ctx.engine.applySiegeDeploymentPreset(pr);
                if (ctx.hud && ctx.hud.showToast) {
                    ctx.hud.showToast(pr === 'concentrated' ? '已將全體傭兵集中於中央守護塔' : '已套用雙線平均分兵部署', '#fde68a');
                }
                lastPanelSig = '';
                sync();
                return;
            }
            var chip = ev.target && ev.target.closest ? ev.target.closest('[data-sg-uid]') : null;
            if (chip && ctx.engine.setSiegeMemberPost) {
                var uid = chip.getAttribute('data-sg-uid');
                var curPost = chip.getAttribute('data-sg-post') || 'tower';
                var nextPost = POST_NEXT[curPost] || 'nw';
                ctx.engine.setSiegeMemberPost(uid, nextPost);
                lastPanelSig = '';
                sync();
            }
        });

        modalEl.addEventListener('click', function (ev) {
            var extBtn = ev.target && ev.target.closest ? ev.target.closest('#rpg-sgi-extract') : null;
            if (extBtn && ctx.engine.extractSiegeEndless) {
                clearInterAutoTimer();
                var er = ctx.engine.extractSiegeEndless();
                if (er && er.ok && ctx.hud && ctx.hud.showToast) {
                    ctx.hud.showToast('已結算撤離（通過 ' + er.wavesCleared + ' 波），請於戰報檢視獎勵！', '#fde047');
                }
                lastModalSig = '';
                lastPanelSig = '';
                sync();
                return;
            }
            var pickBtn = ev.target && ev.target.closest ? ev.target.closest('[data-sgi-choice]') : null;
            if (pickBtn && ctx.engine.chooseSiegeIntermission) {
                clearInterAutoTimer();
                var ch = pickBtn.getAttribute('data-sgi-choice');
                var res = ctx.engine.chooseSiegeIntermission(ch);
                if (res && res.ok && ctx.hud && ctx.hud.showToast) {
                    ctx.hud.showToast(
                        ch === 'escalate'
                            ? ('已啟動狂潮加碼：敵軍強度 +18%，通關本輪 5 波後獎勵升至 ×' + Number(res.projectedEscalateRewardMult || res.escalateRewardMult || 1).toFixed(2))
                            : ('已修復城防：守護塔耐久 +' + Math.floor(res.healed || 0)),
                        ch === 'escalate' ? '#fca5a5' : '#86efac'
                    );
                }
                lastModalSig = '';
                lastPanelSig = '';
                sync();
                return;
            }
            var pBtn = ev.target && ev.target.closest ? ev.target.closest('[data-sgi-preset]') : null;
            if (pBtn && ctx.engine.applySiegeDeploymentPreset) {
                ctx.engine.applySiegeDeploymentPreset(pBtn.getAttribute('data-sgi-preset'));
                lastModalSig = '';
                lastPanelSig = '';
                sync();
            }
        });

        function sync() {
            var st = (ctx.engine && typeof ctx.engine.getSiegeState === 'function') ? ctx.engine.getSiegeState() : null;
            if (st && st.isAssault && !st.settled) {
                clearInterAutoTimer();
                if (modalEl.style.display !== 'none') modalEl.style.display = 'none';
                lastModalSig = '';
                var g = st.gate || { hpPct: 0, destroyed: true };
                var t = st.assaultTower || { hpPct: 100, invulnerable: true, destroyed: false };
                var aSig = ['assault', st.phase, st.gateBreached ? 1 : 0, g.hpPct, t.hpPct, st.aliveArchers, st.aliveDefenders, st.reinforce2Spawned ? 1 : 0].join('|');
                if (panelEl.style.display !== 'block') panelEl.style.display = 'block';
                if (aSig !== lastPanelSig) {
                    lastPanelSig = aSig;
                    var phaseTxt = st.phase === 1 ? '階段 1：破門強攻' : (st.phase === 2 ? '階段 2：內城突破' : '階段 3：奪塔總攻');
                    var archerCls = st.aliveArchers > 0 ? 'is-danger' : 'is-safe';
                    var archerTxt = st.aliveArchers > 0 ? ('壓制中 ' + st.aliveArchers + '/' + st.totalArchers) : '壓制已解除';
                    var gateCls = st.gateBreached ? 'is-safe' : 'is-busy';
                    var gateTxt = st.gateBreached ? ('已突破（' + st.gateBreachedAtSec + 's）') : ('耐久 ' + g.hpPct + '%');
                    var twCls = t.invulnerable ? 'is-safe' : (t.hpPct <= 55 ? 'is-danger' : 'is-busy');
                    var twTxt = t.invulnerable ? '城門保護中' : ('耐久 ' + t.hpPct + '%');
                    panelEl.innerHTML = '<div class="rpg-sg-head">'
                        + '<span class="rpg-sg-title">風木破門攻城</span>'
                        + '<span class="rpg-sg-badge">' + phaseTxt + '</span>'
                        + '</div>'
                        + '<div class="rpg-sg-lanes">'
                        + '<div class="rpg-sg-lane"><div class="rpg-sg-lane-l"><span class="rpg-sg-lane-name" style="color:#f59e0b">風木城門</span><span class="rpg-sg-lane-def">' + (st.gateBreached ? '內城通道已開啟' : '擊破以開放內城') + '</span></div><span class="rpg-sg-threat ' + gateCls + '">' + gateTxt + '</span></div>'
                        + '<div class="rpg-sg-lane' + (st.aliveArchers > 0 ? ' is-alert' : '') + '"><div class="rpg-sg-lane-l"><span class="rpg-sg-lane-name" style="color:#fb7185">城牆火焰弓手</span><span class="rpg-sg-lane-def">' + (st.aliveArchers > 0 ? '週期性箭雨齊射' : '兩翼箭樓已肅清') + '</span></div><span class="rpg-sg-threat ' + archerCls + '">' + archerTxt + '</span></div>'
                        + '<div class="rpg-sg-lane"><div class="rpg-sg-lane-l"><span class="rpg-sg-lane-name" style="color:#fde047">風木守護塔</span><span class="rpg-sg-lane-def">' + (st.reinforce2Spawned ? '總督衛隊死守中' : '摧毀即奪勝') + '</span></div><span class="rpg-sg-threat ' + twCls + '">' + twTxt + '</span></div>'
                        + '</div>'
                        + '<div style="font-size:10px;color:#bcae8f;display:flex;justify-content:space-between"><span>剩餘守軍：' + st.aliveDefenders + ' 敵</span><span>已擊殺：' + st.kills + '</span></div>';
                }
                return;
            }
            if (!st || !st.isEndless || st.settled) {
                clearInterAutoTimer();
                if (panelEl.style.display !== 'none') panelEl.style.display = 'none';
                if (modalEl.style.display !== 'none') modalEl.style.display = 'none';
                lastPanelSig = '';
                lastModalSig = '';
                return;
            }

            var mercs = getMercs();
            var dep = st.deployment || {};
            var threats = st.laneThreats || {};
            var panelSig = [
                st.waveNumber, st.cycleNumber, st.aliveEnemies, st.escalateStacks,
                st.deploymentPreset, st.deploymentSummary,
                JSON.stringify(threats),
                mercs.map(function (m) { return m.uid + ':' + (dep[m.uid] || m.siegePost || 'tower') + ':' + (m.state === 'DOWNED' ? 'D' : 'A'); }).join(',')
            ].join('|');

            if (panelEl.style.display !== 'block') panelEl.style.display = 'block';
            if (panelSig !== lastPanelSig) {
                lastPanelSig = panelSig;
                var byPost = { nw: [], ne: [], tower: [] };
                for (var i = 0; i < mercs.length; i++) {
                    var mm = mercs[i];
                    var pp = dep[mm.uid] || mm.siegePost || 'tower';
                    if (byPost[pp]) byPost[pp].push(mm.name);
                }
                var lanesHtml = POST_META.map(function (pm) {
                    var info = describeThreat(threats[pm.id]);
                    var names = byPost[pm.id];
                    var defTxt = names.length > 0 ? (names.length + ' 名・' + names.join('、')) : '無駐守傭兵';
                    return '<div class="rpg-sg-lane' + (info.alert ? ' is-alert' : '') + '">'
                        + '<div class="rpg-sg-lane-l">'
                        + '  <span class="rpg-sg-lane-name" style="color:' + pm.accent + '">' + pm.short + '</span>'
                        + '  <span class="rpg-sg-lane-def">' + escapeHtml(defTxt) + '</span>'
                        + '</div>'
                        + '<span class="rpg-sg-threat ' + info.cls + '">' + info.text + '</span>'
                        + '</div>';
                }).join('');
                var chipsHtml = mercs.length > 0
                    ? mercs.map(function (m) {
                        var mp = dep[m.uid] || m.siegePost || 'tower';
                        return '<button type="button" class="rpg-sg-chip" data-sg-uid="' + escapeHtml(m.uid) + '" data-sg-post="' + mp + '" title="點擊切換此傭兵守點">'
                            + escapeHtml(m.name) + ' [' + (POST_SHORT[mp] || '守塔') + ']</button>';
                    }).join('')
                    : '<span style="color:#9e8d72;font-size:10px">目前無出戰傭兵（單人守城）</span>';
                var badgeTxt = st.escalateStacks > 0
                    ? ('狂潮 ×' + Number(st.escalateRewardMult || 1).toFixed(2))
                    : ('第 ' + st.cycleNumber + ' 輪');
                panelEl.innerHTML = '<div class="rpg-sg-head">'
                    + '<span class="rpg-sg-title">雙線防區 · 第 ' + st.waveNumber + ' 波</span>'
                    + '<span class="rpg-sg-badge">' + badgeTxt + '</span>'
                    + '</div>'
                    + '<div class="rpg-sg-lanes">' + lanesHtml + '</div>'
                    + '<div class="rpg-sg-actions">'
                    + '  <button type="button" class="rpg-sg-btn' + (st.deploymentPreset === 'balanced' ? ' is-active' : '') + '" data-sg-preset="balanced">平均分兵</button>'
                    + '  <button type="button" class="rpg-sg-btn' + (st.deploymentPreset === 'concentrated' ? ' is-active' : '') + '" data-sg-preset="concentrated">集中守塔</button>'
                    + '</div>'
                    + '<div class="rpg-sg-roster">' + chipsHtml + '</div>';
            }

            // 波間二選一彈窗（含 P1-5 結算撤離按鈕＋P2-12 30 秒自動修復城防倒數）
            var im = st.intermission;
            if (im && im.active) {
                var mSig = im.cycleCompleted + '|' + st.tower.hp + '|' + st.escalateStacks + '|' + st.deploymentSummary;
                if (modalEl.style.display !== 'flex') modalEl.style.display = 'flex';
                if (mSig !== lastModalSig) {
                    lastModalSig = mSig;
                    var healPreview = Math.round(st.tower.maxHp * 0.20);
                    var nextMult = Math.min(2.0, +(1 + ((st.completedEscalateStacks || 0) + 1) * 0.25).toFixed(2));
                    var cappedNow = im.wavesCleared >= 20;
                    modalEl.innerHTML = '<div class="rpg-sgi-box">'
                        + '<div class="rpg-sgi-title">第 ' + im.cycleCompleted + ' 輪突破！（已擊退 ' + im.wavesCleared + ' 波）</div>'
                        + '<div class="rpg-sgi-sub">守護塔耐久剩餘 ' + st.tower.hp.toLocaleString() + ' / ' + st.tower.maxHp.toLocaleString() + '（' + st.tower.hpPct + '%）｜<span id="rpg-sgi-auto-cd">30 秒後自動修復城防續戰</span></div>'
                        + '<div class="rpg-sgi-grid">'
                        + '  <button type="button" id="rpg-sgi-repair" class="rpg-sgi-card" data-sgi-choice="repair">'
                        + '    <span class="rpg-sgi-card-h">修復城防（穩健續戰）</span>'
                        + '    <span class="rpg-sgi-card-d">立即搶修中央守護塔，恢復 20% 最大耐久（約 +' + healPreview.toLocaleString() + ' HP），下一輪維持標準敵軍強度。</span>'
                        + '    <span class="rpg-sgi-card-k">✦ 守護塔耐久 +20%</span>'
                        + '  </button>'
                        + '  <button type="button" id="rpg-sgi-escalate" class="rpg-sgi-card is-risk" data-sgi-choice="escalate">'
                        + '    <span class="rpg-sgi-card-h">迎擊狂潮（高風險高報酬）</span>'
                        + '    <span class="rpg-sgi-card-d">放棄修塔，直接挑釁敵盟派出更強攻城部隊；下輪敵軍強度 +18%，通關下 5 波後結算獎勵升至 ×' + nextMult.toFixed(2) + '（上限 ×2.00）。</span>'
                        + '    <span class="rpg-sgi-card-k">✦ 敵軍 +18% ｜ 通關獎勵 ×' + nextMult.toFixed(2) + '</span>'
                        + '  </button>'
                        + '</div>'
                        + '<div style="margin-bottom:10px">'
                        + '  <button type="button" id="rpg-sgi-extract" class="rpg-sg-btn' + (cappedNow ? ' is-active' : '') + '" style="width:100%;padding:7px 10px;font-size:12px">'
                        + (cappedNow ? '✦ 已達 20 波獎勵封頂：立即結算撤離並領取全額獎勵' : ('見好就收・結算撤離（立即領取已達第 ' + im.wavesCleared + ' 波里程碑獎勵）'))
                        + '  </button>'
                        + '</div>'
                        + '<div class="rpg-sgi-foot">'
                        + '  <span>目前陣容：' + escapeHtml(st.deploymentSummary || '單人防禦') + '</span>'
                        + '  <span><button type="button" class="rpg-sg-btn" data-sgi-preset="balanced" style="margin-right:4px">重設平均分兵</button>'
                        + '  <button type="button" class="rpg-sg-btn" data-sgi-preset="concentrated">集中守塔</button></span>'
                        + '</div>'
                        + '</div>';
                    if (!interAutoTimer) {
                        interAutoLeft = 30;
                        interAutoTimer = setInterval(function () {
                            interAutoLeft--;
                            var cdEl = modalEl.querySelector('#rpg-sgi-auto-cd');
                            if (cdEl) cdEl.textContent = Math.max(0, interAutoLeft) + ' 秒後自動修復城防續戰';
                            if (interAutoLeft <= 0) {
                                clearInterAutoTimer();
                                if (ctx.engine && ctx.engine.chooseSiegeIntermission) {
                                    ctx.engine.chooseSiegeIntermission('repair');
                                    lastModalSig = '';
                                    sync();
                                }
                            }
                        }, 1000);
                    }
                }
            } else if (modalEl.style.display !== 'none') {
                clearInterAutoTimer();
                modalEl.style.display = 'none';
                lastModalSig = '';
            }
        }

        function destroy() {
            clearInterAutoTimer();
            if (panelEl && panelEl.parentNode) panelEl.parentNode.removeChild(panelEl);
            if (modalEl && modalEl.parentNode) modalEl.parentNode.removeChild(modalEl);
        }

        // 圖還沒到的怪物會先畫成色點（沒有 setTexture）
        function mobsDrawn(sc) {
            var ok = true;
            if (sc.mobVisuals) sc.mobVisuals.forEach(function (v) { if (v && v.sprite && !v.sprite.setTexture) ok = false; });
            return ok;
        }

        // 進場遮幕：戰場底圖與守軍圖還在載入時先遮住場景並暫停戰鬥，最多等 4 秒
        function coverEntry(title) {
            var sc = ctx.sceneRef;
            var bd = ctx.mapData && ctx.mapData.backdrop;
            if (!sc || !sc.textures || !sc.load || !ctx.hud || !ctx.hud.ui || !bd) return Promise.resolve(false);
            var el = document.createElement('div');
            el.id = 'rpg-siege-entry-cover';
            el.textContent = title + '　載入中…';
            ctx.hudLayer.insertBefore(el, ctx.hudLayer.firstChild);
            ctx.hud.ui.rushModalOpen = true;
            var startAt = Date.now();
            return new Promise(function (resolve) {
                (function poll() {
                    var ready = !sc.textures || !sc.load || (sc.textures.exists(bd.key) && mobsDrawn(sc));
                    if (!ready && Date.now() - startAt < 4000 && el.parentNode) { setTimeout(poll, 60); return; }
                    ctx.hud.ui.rushModalOpen = false;
                    if (el.parentNode) el.parentNode.removeChild(el);
                    resolve(true);
                })();
            });
        }

        return { sync: sync, destroy: destroy, coverEntry: coverEntry };
    }

    return {
        createSiegeHudController: createSiegeHudController
    };
});
