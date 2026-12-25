// 放置端專用。沿用 800×450 舞台與原有精靈時鐘，座標不回寫角色或存檔。
(function (root) {
    'use strict';
    const motions = new Map();
    let scene, quality, map;
    // 後排從左取、前排從右取。滿編時每個人仍有獨立的腳底錨點。
    const slots = [[21,112],[23,44],[28,155],[29,8],[29,91],[41,32],[40,130]];
    function formation(allies, ranged) {
        let left = 0, right = slots.length - 1;
        const A = allies.slice(0, slots.length).map(actor => {
            const [x, b] = slots[ranged(actor) ? left++ : right--];
            return { x: x + '%', b };
        });
        return { P: { x: '35%', b: 77 }, A };
    }

    function ranged(actor) {
        const w = DB.items[actor?.eq?.wpn?.id];
        return !!(w?.isBow || w?.ranged || w?.qigu || actor?.cls === 'mage' || (w && isWandWeapon(w)));
    }

    function clear() {
        for (const a of motions.values()) a.cancel();
        motions.clear();
        root.L1_FIELD_FX?.clear();
    }

    function sync() {
        const view = document.querySelector('html.l1-v4-client:not(.l1-mode-rpg) #battle-view.area-fit:not(.hidden)');
        const next = view && root.L1_GAME_SETTINGS?.getQualityMode();
        const id = view && mapState.current;
        if (scene !== view || quality !== next || map !== id) {
            clear();
            scene?.removeAttribute('data-m5');
            scene = view;
            quality = next;
            map = id;
            if (scene && quality) scene.dataset.m5 = quality;
        }
        scene?.toggleAttribute?.('data-m5-solo', quality === 'classic_hd2d' && !player.allies?.length);
        return quality;
    }

    // 主角固定在中央，近戰傭兵交錯包圍。遠攻不占接敵位置。
    const arc = [[38, 8], [68, -38], [65, 54], [113, -11], [115, 38], [32, -78], [153, -54], [153, 70]];
    function walking(el) {
        const a = motions.get(el);
        return !!a?.contact.long && a.currentTime >= a.contact.back;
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
        const dx = Math.max(0, (target.left + target.width / 2 - r.left - r.width / 2) / zoom - reach);
        const dy = (target.top + target.height * .76 - r.bottom) / zoom + 49 + shift;
        const classic = mode === 'classic';
        const x = classic ? Math.min(24, dx) : dx;
        const y = classic ? 0 : Math.max(-165, Math.min(128, dy));
        const at = extra => (x + extra) + 'px ' + y + 'px';
        const [fx, fy] = from.split(' ').map(parseFloat);
        const distance = Math.hypot(x, y);
        const approach = classic ? 55 : Math.min(160, 48 + Math.hypot(x - (fx || 0), y - (fy || 0)) * .32);
        const back = classic ? 180 : approach + Math.min(520, Math.max(200, (actor.d?.aspd || .5) * 1000 + 25));
        const duration = classic ? 260 : back + Math.min(330, 120 + distance * .5);
        const a = el.animate([
            { translate: from, offset: 0, easing: 'ease-out' },
            { translate: at(0), offset: approach / duration },
            { translate: at(10), offset: (approach + 42) / duration, easing: 'ease-out' },
            { translate: at(1), offset: (approach + 114) / duration },
            { translate: at(0), offset: back / duration, easing: 'cubic-bezier(.32,.15,.68,.85)' },
            { translate: 'none', offset: 1 }
        ], { duration });
        a.contact = { uid, approach, back, long: distance > 165 };
        motions.set(el, a);
        a.onfinish = () => { if (motions.get(el) === a) motions.delete(el); };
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

    root.L1_FIELD_STAGE = { sync, clear, formation, ranged, attack, walking, contactDelay, pet, get mode() { return quality; } };
    root.document?.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
})(window);
