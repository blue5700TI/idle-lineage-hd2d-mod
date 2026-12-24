// 掉落位置在死亡幀擷取，入袋成功才顯示。只保留當次擊殺，不碰掉落亂數。
(function (root) {
    'use strict';
    const active = new Map();
    let origin, arrows;
    // 原有特效層的節點數會影響受擊粒子的亂數用量。新增的傭兵箭必須獨立計數。
    function arrowLayer(host) {
        if (!arrows) {
            arrows = document.createElement('div');
            arrows.className = 'm5-arrows';
        }
        if (arrows.parentElement !== host) host.appendChild(arrows);
        return arrows;
    }
    function clear() {
        arrows?.replaceChildren();
        origin = null;
        for (const [node, animation] of active) {
            animation.cancel();
            node.remove();
        }
        active.clear();
    }
    function kill(uid, r, anchor) {
        const stage = document.querySelector('#battle-view[data-m5]');
        origin = null;
        if (!stage || state.ff || document.hidden) return;
        const b = stage.getBoundingClientRect();
        if (!b.width) return;
        origin = { uid, stage,
            x: (r.left + r.width * anchor.hc - b.left) * 800 / b.width, // 以怪物實體中心對位
            y: (r.top + r.height * anchor.bc - b.top) * 450 / b.height };
    }
    function rank(d) {
        return d.relic ? 'relic' : d.legend ? 'legend' : d.gachaWeight === 1 ? 'rare' : 'normal';
    }
    function loot(uid, d, count) {
        if (!origin || origin.uid !== uid || !d || document.hidden || state.ff || root.__vfxOff) return;
        const { stage, x, y } = origin;
        const mode = stage.dataset.m5;
        const grade = rank(d);
        if (!mode || (mode === 'classic' && grade === 'normal')) return;
        if (active.size >= 12) {
            const [old, animation] = active.entries().next().value;
            animation.cancel();
            old.remove();
            active.delete(old);
        }
        const node = document.createElement('div');
        node.className = 'm5-loot';
        node.dataset.rank = grade;
        // 同格連殺時向上堆疊，避免新光柱與上一批物品重疊。
        const left = Math.max(65, Math.min(735, x));
        const step = mode === 'eco' ? 21 : 46;
        let top = Math.min(425, y);
        for (const old of active.keys()) {
            if (Math.abs(parseFloat(old.style.left) - left) >= 105) continue;
            const prior = parseFloat(old.style.top);
            if (Math.abs(prior - top) < step) top = prior - step;
        }
        node.style.left = left + 'px';
        node.style.top = Math.max(80, top) + 'px';
        node.textContent = d.n + (count > 1 ? ' ×' + Math.floor(count) : '');
        if (mode !== 'eco') {
            const img = document.createElement('img');
            img.alt = '';
            img.onerror = () => img.remove();
            img.src = getIconUrl(d);
            node.appendChild(img);
        }
        const a = node.animate([{ opacity: 0 }, { opacity: 1, offset: .1 },
            { opacity: 1, offset: .75 }, { opacity: 0 }], grade === 'normal' ? 1100 : 2000);
        a.onfinish = () => { active.delete(node); node.remove(); };
        active.set(node, a);
        stage.appendChild(node);
    }
    root.L1_FIELD_FX = { clear, kill, loot, rank, arrowLayer };
})(window);
