// 掉落位置在死亡幀擷取，入袋成功才顯示。只保留當次擊殺，不碰掉落亂數。
(function (root) {
    'use strict';
    const active = new Map();
    const numbers = new Map();
    const sparks = new Map();
    // 保留原節點、動畫時長與清理時機，避免改變粒子上限和戰鬥亂數序列。
    function number(el, anchor, dmg, ele, big) {
        const miss = ele === 'miss';
        const lane = miss ? 3 : big ? 2 : ele && ele !== 'normal' ? 1 : 0;
        const key = anchor.uid + '/' + lane;
        const old = numbers.get(key);
        const now = performance.now();
        const merge = old && !miss && old.ele === ele && old.big === big && now - old.start < 300;
        const item = { el, ele, big, start: merge ? old.start : now,
            total: merge ? old.total + dmg : dmg, count: merge ? old.count + 1 : 1 };
        if (old) old.el.style.visibility = 'hidden';
        if (merge) {
            const n = item.total;
            const value = el.querySelector('.vfx-dmg-value') || el;
            value.textContent = (n >= 10000 ? (n / 1000).toFixed(1) + 'k' : n) + ' (' + item.count + ')';
        }
        const p = root.L1_FIELD_STAGE?.point(anchor.uid);
        const size = Math.min(1.45, Math.max(1, root.innerWidth / 1500 || 1));
        el.style.left = (p?.cx ?? anchor.cx) + 'px';
        el.style.top = Math.max(24, (p?.top ?? anchor.top) - [16, 40, 68, 93][lane] * size) + 'px';
        el.style.animationName = 'm5-number';
        el.style.fontSize = (miss ? 13 : big ? 21 : 17) * size + 'px';
        el.style.zIndex = '99';
        numbers.set(key, item);
        return () => {
            if (numbers.get(key) === item) numbers.delete(key);
        };
    }
    function impact(uid, x, y) {
        if (root.__vfxOff || sparks.has(uid)) return;
        const delay = root.L1_FIELD_STAGE?.contactDelay(uid);
        if (delay == null) return;
        const el = document.createElement('div');
        el.className = 'm5-impact';
        el.style.left = x - 15 + 'px';
        el.style.top = y + 'px';
        _vfxLayer().parentElement.appendChild(el);
        const a = el.animate([{ opacity: 0, scale: .35 }, { opacity: 1, scale: 1, offset: .23 },
            { opacity: 0, scale: .6 }], { delay, duration: 126, fill: 'both' });
        sparks.set(uid, { el, a });
        a.onfinish = () => { sparks.delete(uid); el.remove(); };
    }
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
        numbers.clear();
        for (const { el, a } of sparks.values()) { a.cancel(); el.remove(); }
        sparks.clear();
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
            const old = [...active.keys()].find(node => node.dataset.rank === 'normal')
                || (grade !== 'normal' && active.keys().next().value);
            if (!old) return;
            const animation = active.get(old);
            animation.cancel();
            old.remove();
            active.delete(old);
        }
        const node = document.createElement('div');
        node.className = 'm5-loot';
        node.dataset.rank = grade;
        // 標籤使用固定格位，光柱保留擊殺當下的腳底座標。
        const taken = new Set([...active.keys()].map(n => n.dataset.cell));
        let cell = 0;
        while (taken.has(String(cell))) cell++;
        node.dataset.cell = String(cell);
        const left = 243 + (cell % 4) * 145;
        const top = 65 + Math.floor(cell / 4) * 26;
        node.style.left = left + 'px';
        node.style.top = top + 'px';
        node.style.setProperty?.('--loot-x', x - left + 'px');
        node.style.setProperty?.('--loot-y', y - top + 'px');
        const label = document.createElement('span');
        label.textContent = d.n + (count > 1 ? ' ×' + Math.floor(count) : '');
        node.appendChild(label);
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
    root.L1_FIELD_FX = { clear, kill, loot, rank, arrowLayer, number, impact };
})(window);
