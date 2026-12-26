// 放置端專用。沿用 800×450 舞台與原有精靈時鐘，座標不回寫角色或存檔。
(function (root) {
    'use strict';
    const motions = new Map();
    let scene, quality, map;
    // 後排從左取、前排從右取。滿編時每個人仍有獨立的腳底錨點（前排近戰微前移貼近接敵線）。
    const slots = [[21,112],[23,44],[28,155],[29,8],[43,92],[46,32],[45,132]];
    function formation(allies, ranged) {
        let left = 0, right = slots.length - 1;
        const A = allies.slice(0, slots.length).map(actor => {
            const [x, b] = slots[ranged(actor) ? left++ : right--];
            if (scene?.hasAttribute?.('data-tall')) return { x: x + '%', b: Math.round(13 + b * 1.22) };
            return { x: x + '%', b };
        });
        return { P: { x: '40%', b: scene?.hasAttribute?.('data-tall') ? 98 : 77 }, A };
    }

    function ranged(actor) {
        const w = DB.items[actor?.eq?.wpn?.id];
        return !!(w?.isBow || w?.ranged || w?.qigu || actor?.cls === 'mage' || (w && isWandWeapon(w)));
    }

    let pendingAlign = 0;
    let lastAlignSig = '';
    function clear() {
        if (pendingAlign) {
            try { cancelAnimationFrame(pendingAlign); } catch (e) {}
            pendingAlign = 0;
        }
        lastAlignSig = '';
        for (const [el, a] of motions) { a.cancel(); root.L1_FIELD_WALK?.stop(el); }
        motions.clear();
        points.clear();
        root.L1_FIELD_FX?.clear();
    }

    // 格子重建時先保留血條空間，解碼完成後在下一次繪製前定位。
    function onImageLoad(event) {
        if (pendingAlign || !event.target.matches?.('.mob-img-inner img[alt]:not([alt=""])')) return;
        const uid = event.target.closest('.mob-target')?.dataset.uid;
        if (!uid || points.get(uid)?.metrics) return;
        lastAlignSig = '';
        pendingAlign = requestAnimationFrame(() => { pendingAlign = 0; align(); });
    }

    function sync() {
        const view = document.querySelector('html.l1-v4-client:not(.l1-mode-rpg) #battle-view.area-fit:not(.hidden)');
        const next = view && root.L1_GAME_SETTINGS?.getQualityMode();
        const id = view && mapState.current;
        if (scene !== view || quality !== next || map !== id) {
            clear();
            scene?.removeEventListener?.('load', onImageLoad, true);
            scene?.removeAttribute('data-m5');
            scene?.removeAttribute('data-tall');
            scene?.removeAttribute('data-m5-solo');
            scene = view;
            quality = next;
            map = id;
            if (scene && quality) {
                scene.dataset.m5 = quality;
                scene.addEventListener?.('load', onImageLoad, true);
            }
        }
        scene?.toggleAttribute?.('data-m5-solo', quality === 'classic_hd2d' && !player.allies?.length);
        scene?.toggleAttribute?.('data-tall', root.innerHeight > root.innerWidth * .75);
        return quality;
    }

    // 腳底、狀態列與傷害共用同一次量測。只移動顯示層，不改怪物的判定或存檔。
    const points = new Map();
    function align() {
        if (!quality || !scene || quality === 'eco') return;
        const slotEls = scene.querySelectorAll('.mob-target[data-uid]');
        const sw = scene.clientWidth || 0;
        let allReady = slotEls.length > 0 && sw > 0;
        const sigParts = [sw];
        for (let i = 0; i < slotEls.length; i++) {
            const s = slotEls[i];
            const uid = s.dataset.uid;
            sigParts.push(uid);
            const pt = points.get(uid);
            if (!pt || !pt.metrics || pt.metrics.provisional || !s.style.getPropertyValue('--meter-ready')) {
                allReady = false;
            }
        }
        const sig = sigParts.join('|');
        if (allReady && sig === lastAlignSig) return;
        lastAlignSig = sig;
        const previous = new Map(points);
        points.clear();
        const zoom = (sw || scene.getBoundingClientRect().width) / 800;
        if (!zoom) return;
        const updates = [];
        for (const slot of slotEls) {
            const box = slot.querySelector('.mob-img-inner');
            const body = box?.querySelector('img[alt]:not([alt=""])');
            if (!box || !body) continue;
            const outer = slot.getBoundingClientRect();
            const uid = slot.dataset.uid;
            const prior = previous.get(uid);
            const idle = typeof _mobAnimCache === 'undefined' ? null : _mobAnimCache[body.alt]?.idle?.[0];
            const top = outer.top; // 狀態與名稱皆在卡片內，數字由上緣往上排。
            // 每次更新狀態時格子可能整個換掉。圖片解碼前沿用同隻怪的相對座標。
            let metrics = prior?.metrics;
            const ref = idle?.naturalWidth && idle.naturalWidth === body.naturalWidth ? idle : body;
            if (body.complete && body.naturalWidth && (!metrics || (metrics.provisional && (ref === idle || body.src.includes('idle_'))))) {
                const a = _mobImgAnchor(ref);
                const r = body.getBoundingClientRect();
                const h = Math.min(r.height / zoom - 8, (r.width / zoom - 8) * body.naturalHeight / body.naturalWidth);
                if (h > 0) metrics = {
                    foot: (r.top + r.height / 2 - outer.top) / zoom + (a.bc - .5) * h,
                    cx: (r.left + r.width / 2 - outer.left) / zoom + (a.hc - .5) * h * body.naturalWidth / body.naturalHeight,
                    size: (a.bc - a.vc) * h,
                    provisional: ref !== idle && !body.src.includes('idle_') && box.classList.contains('mob-anim')
                };
            }
            const cx = outer.left + (metrics ? metrics.cx * zoom : outer.width / 2);
            points.set(uid, { metrics, top, cx, size: metrics?.size || 26,
                foot: metrics && outer.top + metrics.foot * zoom });
            if (metrics) updates.push([slot, Math.round(metrics.foot), Math.round(metrics.cx)]);
        }
        for (const [slot, foot, cx] of updates) {
            if (!slot.style.getPropertyValue('--meter-ready')) slot.style.setProperty('--meter-ready', 'visible');
            if (slot.style.getPropertyValue('--mob-foot') !== foot + 'px') slot.style.setProperty('--mob-foot', foot + 'px');
            if (slot.style.getPropertyValue('--mob-cx') !== cx + 'px') slot.style.setProperty('--mob-cx', cx + 'px');
        }
    }
    function point(uid) { return points.get(String(uid)); }

    // 主角居正左近身刀距，近戰隊友以 2:1 斜角三角／多向貼身包夾（lane 0–2 均在左側保 3 向變身正向揮刀）。
    const arc = [[36, 4], [18, -22], [14, 24], [-28, -20], [-26, 22], [-4, -30], [-4, 32], [-38, 2]];
    function walking(el) {
        const a = motions.get(el);
        return !!a?.contact.long && a.currentTime >= a.contact.back;
    }
    function approaching(el) {
        const a = motions.get(el);
        if (!a || !a.contact.stepWalk) return false;
        const t = a.currentTime || 0;
        return t >= 0 && t < a.contact.approach - 35;
    }
    // 前後遮擋層級：腳底越低越靠前。依動畫當下的縱向位移推算，js/09 每輪更新站位時取用（唯一寫入者）。
    // 上限 28：寵物層固定在 29。
    function depth(el, bottom) {
        const a = motions.get(el);
        let y = 0;
        if (a && a.playState !== 'finished') {
            const c = a.contact, t = a.currentTime || 0;
            if (t < c.approach) y = c.y - c.dy * (1 - t / c.approach);
            else if (t < c.back) y = c.y;
            else y = c.y * Math.max(0, 1 - (t - c.back) / (c.end - c.back));
        }
        return Math.max(1, Math.min(28, 25 - Math.floor((bottom - y) / 9)));
    }
    function contactDelay(uid) {
        if (quality !== 'classic_hd2d') return;
        for (const a of motions.values()) {
            const hit = a.contact;
            if (uid !== hit.uid || hit.used || a.currentTime > hit.approach + 80) continue;
            hit.used = true;
            return Math.max(0, hit.approach + 32 - a.currentTime);
        }
    }

    function attack(actor, el, uid, lane) {
        if (!el?.animate || !el.isConnected || uid == null || document.hidden || state.ff || root.__vfxOff) return;
        const mode = quality;
        if (!mode || mode === 'eco' || ranged(actor) || !scene.contains(el)) return;
        const target = _vfxSlotRect(uid);
        if (!target) return;
        const zoom = scene.getBoundingClientRect().width / 800;
        if (!zoom) return;
        // 以佈局原點算終點。連擊從目前插值續接，不先跳回隊伍。
        const last = motions.get(el);
        if (last && last.playState === 'finished') motions.delete(el);
        const from = motions.has(el) ? getComputedStyle(el).translate : 'none';
        last?.cancel();
        const r = el.getBoundingClientRect();
        const [reach, shift] = arc[lane] || arc[0];
        const p = point(uid);
        const radius = p ? Math.min(8, Math.max(0, Math.round((p.size - 36) * 0.25))) : 0;
        const dx = ((p?.cx ?? (target.left + target.width / 2)) - r.left - r.width / 2) / zoom - reach - radius;
        const dy = ((p?.foot ?? (target.top + target.height * .76)) - r.bottom) / zoom + 49 + shift;
        const classic = mode === 'classic';
        const x = classic ? Math.max(0, Math.min(24, dx)) : Math.max(-115, dx);
        const y = classic ? 0 : Math.max(-165, Math.min(128, dy));
        const at = extra => (x + extra) + 'px ' + y + 'px';
        const [fx, fy] = from.split(' ').map(parseFloat);
        const distance = Math.hypot(x, y);
        const moveDist = Math.hypot(x - (fx || 0), y - (fy || 0));
        const sameLive = !classic && last && last.playState !== 'finished' && last.contact?.uid === uid
            && Math.hypot(x - last.contact.x, y - last.contact.y) <= 18;
        const lastT = sameLive ? (last.currentTime || 0) : 0;
        const stillWalking = sameLive && lastT < last.contact.approach;
        const inPlace = !classic && moveDist <= 18;
        let approach;
        if (classic) {
            approach = 55;
        } else if (inPlace) {
            approach = 12;
        } else if (stillWalking) {
            // 高攻速連砍續接同目標：嚴格沿用原定剩餘抵達時間，絕不重算拖慢成阿基里斯效應
            approach = Math.max(16, Math.round(last.contact.approach - lastT));
        } else if (moveDist <= 26) {
            approach = Math.max(45, Math.round(moveDist * 2.2));
        } else {
            // 俐落跑向目標（150–280ms 抵達，跟得上滿編高傷與高攻速節奏）
            approach = Math.min(280, Math.max(150, Math.round(moveDist * 0.85)));
        }
        const lunge = classic ? 10 : (inPlace ? 0 : 2);
        const back = classic ? 180 : approach + 2800;
        const duration = classic ? 260 : back + Math.min(680, Math.max(240, Math.round(distance * 1.9)));
        const stepWalk = stillWalking ? !!(last.contact.stepWalk && approach > 45) : (!classic && moveDist > 26);
        const a = el.animate([
            { translate: from, offset: 0, easing: classic ? 'ease-out' : 'linear' },
            { translate: at(0), offset: approach / duration },
            { translate: at(lunge), offset: (approach + 42) / duration, easing: 'ease-out' },
            { translate: at(1), offset: (approach + 114) / duration },
            { translate: at(0), offset: back / duration, easing: classic ? 'cubic-bezier(.32,.15,.68,.85)' : 'linear' },
            { translate: 'none', offset: 1 }
        ], { duration });
        a.contact = { uid, approach, back, end: duration, x, y, dx: x - (fx || 0), dy: y - (fy || 0), moveDist, stepWalk, long: distance > 165 };
        if (!classic) root.L1_FIELD_WALK?.move(el, a);
        motions.set(el, a);
        a.onfinish = () => { if (motions.get(el) === a) motions.delete(el); };
    }

    function engage(entries) {
        if (!quality || quality === 'eco' || !scene || document.hidden || state.ff || root.__vfxOff || !Array.isArray(entries) || !entries.length) return;
        const slots = scene.querySelectorAll?.('.mob-target[data-uid]') || [];
        if (!slots.length) return;
        const liveUids = new Set();
        let firstLiveUid = null;
        for (const s of slots) {
            const u = s?.dataset?.uid;
            if (u == null || u === '') continue;
            const k = String(u);
            if (!liveUids.size) firstLiveUid = u;
            liveUids.add(k);
        }
        if (!liveUids.size) return;
        for (const entry of entries) {
            if (!entry) continue;
            const { actor, el, uid, lane } = entry;
            if (!actor || !el || !el.isConnected || ranged(actor)) continue;
            const targetUid = (uid != null && liveUids.has(String(uid))) ? uid : firstLiveUid;
            const cur = motions.get(el);
            if (!cur || cur.playState === 'finished' || String(cur.contact?.uid) !== String(targetUid) || (cur.currentTime || 0) >= cur.contact.back) {
                attack(actor, el, targetUid, lane);
            }
        }
    }

    function pet(el, i, pet, dir) {
        if (!quality || !scene?.contains(el)) return dir;
        const lead = document.getElementById('player-morph-sprite');
        const follow = quality === 'classic_hd2d' && motions.has(lead) && !pet._downed;
        const x = 34 + (i % 4) * 6 + (follow ? 6 : 0);
        const y = 89 - Math.floor(i / 4) * 9;
        el.style.left = x + '%';
        el.style.top = y + '%';
        const target = pet._faceMobUid != null && _vfxSlotRect(pet._faceMobUid);
        if (!target) return 3;
        const r = scene.getBoundingClientRect();
        return _vec2dir(target.left + target.width / 2 - r.left - r.width * x / 100,
            target.top + target.height * .76 - r.top - r.height * y / 100);
    }

    root.L1_FIELD_STAGE = { sync, clear, align, point, formation, ranged, attack, engage, depth, walking, approaching, contactDelay, pet, get mode() { return quality; } };
    root.document?.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
})(window);
