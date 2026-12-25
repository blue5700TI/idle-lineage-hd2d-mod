// 放置模式只借用現成 PNG 與定位資料，不啟動 RPG 或改寫角色狀態。
(function (root) {
    'use strict';
    const packs = new Map(), actors = new WeakMap();
    const forms = new Map([['morph:死亡騎士', 'dk8'], ['morph:烈焰的死亡騎士', 'fdk8']]);

    function load(prefix) {
        if (packs.has(prefix)) return;
        const urls = root.MOD_RPG_BUNDLES, pack = prefix === 'dk8' ? 'boot' : 'extra';
        if (!urls?.[pack + 'Json'] || !urls[pack + 'Png']) return;
        packs.set(prefix, null);
        const img = new Image();
        img.src = urls[pack + 'Png'];
        Promise.all([img.decode(), fetch(urls[pack + 'Json']).then(r => r.json())])
            .then(([, data]) => {
                const frames = [];
                for (let i = 0; i < 32; i++) {
                    const key = prefix + '_d' + (i >> 2) + '_walk_' + (i % 4);
                    const entry = data.frames[key], m = data.meta.metrics[key];
                    if (!entry || !m || !Number.isFinite(m.originX + m.originY)) return;
                    const { frame, spriteSourceSize: trim, sourceSize: size } = entry;
                    frames.push({ key, ...frame, ox: m.originX * size.w - trim.x, oy: m.originY * size.h - trim.y });
                }
                packs.set(prefix, { img, frames });
            }).catch(() => { /* 離線缺圖時沿用原本的變身精靈。 */ });
    }

    function stop(el) {
        const actor = actors.get(el);
        if (!actor) return;
        cancelAnimationFrame(actor.raf);
        actor.raf = 0;
        actor.canvas.hidden = true;
        el.removeAttribute('data-stride');
    }

    function bind(el, key, act) {
        const prefix = forms.get(key);
        if (!prefix || root.L1_FIELD_STAGE?.mode !== 'classic_hd2d' || act === 'death') {
            stop(el);
            actors.get(el)?.canvas.remove();
            actors.delete(el);
            return;
        }
        if (actors.has(el)) return;
        // 每個角色只配置一張小畫布，換方向不重建。
        load(prefix);
        const canvas = document.createElement('canvas');
        canvas.className = 'm52-walk';
        canvas.hidden = true;
        el.appendChild(canvas);
        actors.set(el, { prefix, canvas, raf: 0 });
    }

    // 攻擊／受擊時鐘仍照常更新。跨步結束時直接露出當前動作幀。
    function move(el, animation) {
        const actor = actors.get(el);
        if (!actor) return;
        stop(el);
        const { prefix, canvas } = actor;
        const { approach, back, dx, dy, x, y } = animation.contact;
        function paint() {
            const t = animation.currentTime || 0;
            if (!el.isConnected || animation.playState === 'finished' || animation.playState === 'idle') return stop(el);
            const returning = t >= back;
            const vx = returning ? -x : dx, vy = returning ? -y : dy;
            const pack = packs.get(prefix);
            const showWalk = (returning && Math.hypot(x, y) > 20) || (t < approach - 12 && Math.hypot(dx, dy) > 24);
            if (pack && showWalk && Math.hypot(vx, vy) > 12) {
                const step = Math.floor((returning ? t - back : t) / (returning ? 96 : 88)) % 4;
                const f = pack.frames[_vec2dir(vx, vy) * 4 + step];
                if (canvas.dataset.frame !== f.key) {
                    canvas.width = f.w;
                    canvas.height = f.h;
                    canvas.getContext('2d').drawImage(pack.img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
                    canvas.style.left = 'calc(50% - ' + f.ox + 'px)';
                    canvas.style.bottom = (49 - f.h + f.oy) + 'px';
                    canvas.dataset.frame = f.key;
                }
                canvas.hidden = false;
                el.setAttribute('data-stride', '');
            } else if (!canvas.hidden) {
                canvas.hidden = true;
                el.removeAttribute('data-stride');
            }
            actor.raf = requestAnimationFrame(paint);
        }
        actor.raf = requestAnimationFrame(paint);
    }
    root.L1_FIELD_WALK = { bind, move, stop };
})(window);
