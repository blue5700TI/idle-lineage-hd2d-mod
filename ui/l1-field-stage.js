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
        return quality;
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
        const reach = 41 + 14 * Math.abs(lane);
        const dx = Math.max(0, (target.left + target.width / 2 - r.left - r.width / 2) / zoom - reach);
        const dy = (target.top + target.height * .76 - r.bottom) / zoom + 46 + lane * 32;
        const classic = mode === 'classic';
        const x = classic ? Math.min(24, dx) : dx;
        const y = classic ? 0 : Math.max(-115, Math.min(64, dy));
        const at = (extra) => (x + extra) + 'px ' + y + 'px';
        const duration = classic ? 260 : Math.min(850, Math.max(440, (actor.d?.aspd || .5) * 1000 + 180));
        const a = el.animate([
            { translate: from, offset: 0, easing: 'ease-out' },
            { translate: at(0), offset: .22 },
            { translate: at(9), offset: .34 },
            { translate: at(0), offset: .7, easing: 'ease-in-out' },
            { translate: 'none', offset: 1 }
        ], { duration });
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

    root.L1_FIELD_STAGE = { sync, clear, formation, ranged, attack, pet, get mode() { return quality; } };
    root.document?.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
})(window);
