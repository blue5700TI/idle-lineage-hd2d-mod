// 放置模式只借用現成預烘焙 PNG 與定位資料，不啟動 RPG 或改寫角色狀態。
(function (root) {
    'use strict';
    const RETRY_COOLDOWN_MS = 15000;
    const bundles = new Map();       // pack -> Promise<{ img, data } | null>
    const bundleRetryAt = new Map(); // pack -> timestamp（失敗後冷卻期，避免斷線狂打請求）
    const packs = new Map();         // prefix -> { img, frames, walkFrames } | 'loading'
    const actors = new WeakMap();

    // 15 種原廠 8 向變身對照表（腳底 footY 與主朝向水平補償 cxOff 均經離線與 assets/morphanim/*/idle_0.png 逐一疊合校準）
    const FORMS = new Map([
        ['morph:死亡騎士',           Object.freeze({ prefix: 'dk8',         pack: 'boot',     walkFrames: 4, footY: 49, cxOff: 0 })],
        ['morph:烈焰的死亡騎士',      Object.freeze({ prefix: 'fdk8',        pack: 'extra',    walkFrames: 4, footY: 49, cxOff: 0 })],
        ['morph:真死亡騎士 冥皇丹特斯', Object.freeze({ prefix: 'fdk8',       pack: 'extra',    walkFrames: 4, footY: 49, cxOff: 0 })],
        ['morph:巴風特',             Object.freeze({ prefix: 'bapho8',      pack: 'extra',    walkFrames: 4, footY: 70, cxOff: 0 })],
        ['morph:思克巴',             Object.freeze({ prefix: 'succ8',       pack: 'extra',    walkFrames: 4, footY: 47, cxOff: 0 })],
        ['morph:黑騎士',             Object.freeze({ prefix: 'darkk8',      pack: 'extra',    walkFrames: 4, footY: 57, cxOff: 0 })],
        ['morph:黑長者',             Object.freeze({ prefix: 'blackelder8', pack: 'zoneBoss', walkFrames: 4, footY: 12, cxOff: 4 })],
        ['morph:長老',               Object.freeze({ prefix: 'elder8',      pack: 'zoneBoss', walkFrames: 4, footY: 12, cxOff: 4 })],
        ['morph:克特',               Object.freeze({ prefix: 'kurt8',       pack: 'zoneBoss', walkFrames: 4, footY: 22, cxOff: -16 })],
        ['morph:石頭高崙',           Object.freeze({ prefix: 'golem8',      pack: 'boot',     walkFrames: 4, footY: 27, cxOff: 10 })],
        ['morph:骷髏弓箭手',         Object.freeze({ prefix: 'skelarch8',   pack: 'boot',     walkFrames: 4, footY: 22, cxOff: 0 })],
        ['morph:骷髏斧手',           Object.freeze({ prefix: 'skelaxe8',    pack: 'zoneTi2f', walkFrames: 4, footY: 22, cxOff: 0 })],
        ['morph:骷髏槍兵',           Object.freeze({ prefix: 'skelspear8',  pack: 'zoneTi2f', walkFrames: 4, footY: 26, cxOff: 0 })],
        ['morph:史巴托',             Object.freeze({ prefix: 'spartoi8',    pack: 'zoneTi2f', walkFrames: 4, footY: 31, cxOff: -12 })],
        ['morph:人形殭屍',           Object.freeze({ prefix: 'zombie8',     pack: 'zoneTi2f', walkFrames: 6, footY: 28, cxOff: 10 })]
    ]);

    function setFootVars(el, spec) {
        if (!el?.style?.setProperty) return;
        const fy = (spec.footY - 7) + 'px';
        const fx = spec.cxOff + 'px';
        if (el.style.getPropertyValue?.('--m5-foot-y') !== fy) el.style.setProperty('--m5-foot-y', fy);
        if (el.style.getPropertyValue?.('--m5-foot-x') !== fx) el.style.setProperty('--m5-foot-x', fx);
    }

    function clearFootVars(el) {
        if (!el?.style?.removeProperty) return;
        el.style.removeProperty('--m5-foot-y');
        el.style.removeProperty('--m5-foot-x');
    }

    function loadBundle(pack) {
        if (bundles.has(pack)) return bundles.get(pack);
        const now = Date.now();
        if (now < (bundleRetryAt.get(pack) || 0)) return Promise.resolve(null);
        const urls = root.MOD_RPG_BUNDLES;
        const jsonUrl = urls?.[pack + 'Json'];
        const pngUrl = urls?.[pack + 'Png'];
        if (!jsonUrl || !pngUrl) return Promise.resolve(null);
        const img = new Image();
        img.src = pngUrl;
        const p = Promise.all([
            img.decode(),
            fetch(jsonUrl).then(r => {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.json();
            })
        ]).then(([, data]) => {
            bundleRetryAt.delete(pack);
            return { img, data };
        }).catch(() => {
            // 載入失敗時清除快取並進入冷卻期，避免斷線狂刷請求，網路恢復後可自動重試。
            bundles.delete(pack);
            bundleRetryAt.set(pack, Date.now() + RETRY_COOLDOWN_MS);
            return null;
        });
        bundles.set(pack, p);
        return p;
    }

    function load(spec) {
        if (!spec) return;
        const cur = packs.get(spec.prefix);
        if (cur) return; // 已就緒或正在載入中
        if (Date.now() < (bundleRetryAt.get(spec.pack) || 0)) return;
        const urls = root.MOD_RPG_BUNDLES;
        if (!urls?.[spec.pack + 'Json'] || !urls?.[spec.pack + 'Png']) return;
        packs.set(spec.prefix, 'loading');
        loadBundle(spec.pack).then(bundle => {
            if (!bundle || !bundle.data?.frames || !bundle.data?.meta?.metrics) {
                if (packs.get(spec.prefix) === 'loading') packs.delete(spec.prefix);
                return;
            }
            const { img, data } = bundle;
            const n = spec.walkFrames;
            const frames = [];
            for (let d = 0; d < 8; d++) {
                for (let i = 0; i < n; i++) {
                    const key = spec.prefix + '_d' + d + '_walk_' + i;
                    const entry = data.frames[key], m = data.meta.metrics[key];
                    if (!entry || !m || !Number.isFinite(m.originX + m.originY)) {
                        // 單一變身缺幀只跳過自己，不影響同圖集其他變身；標記永久不重試以防空轉。
                        packs.set(spec.prefix, 'invalid');
                        return;
                    }
                    const { frame, spriteSourceSize: trim, sourceSize: size } = entry;
                    frames.push({ key, ...frame, ox: m.originX * size.w - trim.x, oy: m.originY * size.h - trim.y });
                }
            }
            packs.set(spec.prefix, { img, frames, walkFrames: n });
        });
    }

    function stop(el) {
        const actor = actors.get(el);
        if (!actor) return;
        if (actor.raf) cancelAnimationFrame(actor.raf);
        actor.raf = 0;
        actor.canvas.hidden = true;
        el.removeAttribute('data-stride');
    }

    function bind(el, key, act) {
        const spec = FORMS.get(key);
        if (!spec || root.L1_FIELD_STAGE?.mode !== 'classic_hd2d' || act === 'death') {
            stop(el);
            const prev = actors.get(el);
            if (prev) {
                prev.canvas.remove();
                actors.delete(el);
                clearFootVars(el);
            }
            return;
        }
        setFootVars(el, spec);
        const existing = actors.get(el);
        if (existing) {
            if (existing.key === key) {
                // 若前次網路失敗冷卻已過，下次 bind 允許自動重試
                if (!packs.has(spec.prefix)) load(spec);
                return;
            }
            stop(el);
            existing.key = key;
            existing.spec = spec;
            existing.canvas.dataset.frame = '';
            load(spec);
            return;
        }
        // 每個角色只配置一張小畫布，換方向不重建。
        load(spec);
        const canvas = document.createElement('canvas');
        canvas.className = 'm52-walk';
        canvas.hidden = true;
        el.appendChild(canvas);
        actors.set(el, { key, spec, canvas, raf: 0 });
    }

    // 攻擊／受擊時鐘仍照常更新。跨步結束時直接露出當前動作幀。
    function move(el, animation) {
        const actor = actors.get(el);
        if (!actor || !animation?.contact) return;
        stop(el);
        const { canvas } = actor;
        const { approach, back, dx, dy, x, y } = animation.contact;
        function paint() {
            const cur = actors.get(el);
            if (!cur || !el.isConnected || root.L1_FIELD_STAGE?.mode !== 'classic_hd2d' ||
                animation.playState === 'finished' || animation.playState === 'idle') {
                return stop(el);
            }
            const t = animation.currentTime || 0;
            const returning = t >= back;
            const vx = returning ? -x : dx, vy = returning ? -y : dy;
            const { spec } = cur;
            const pack = packs.get(spec.prefix);
            const ready = pack && typeof pack === 'object';
            const showWalk = (returning && Math.hypot(x, y) > 20) || (t < approach - 35 && Math.hypot(dx, dy) > 24);
            let f = null;
            if (ready && showWalk && Math.hypot(vx, vy) > 12) {
                const n = pack.walkFrames;
                const dir = _vec2dir(vx, vy);
                if (Number.isInteger(dir) && dir >= 0 && dir < 8) {
                    const step = Math.floor((returning ? t - back : t) / (returning ? 82 : 64)) % n;
                    f = pack.frames[dir * n + step] || null;
                }
            }
            if (f) {
                if (canvas.dataset.frame !== f.key) {
                    const ctx = canvas.getContext('2d');
                    if (canvas.width !== f.w || canvas.height !== f.h) {
                        canvas.width = f.w;
                        canvas.height = f.h;
                    } else if (ctx) {
                        ctx.clearRect(0, 0, f.w, f.h);
                    }
                    if (ctx) ctx.drawImage(pack.img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
                    const offX = f.ox - spec.cxOff;
                    canvas.style.left = offX >= 0 ? 'calc(50% - ' + offX + 'px)' : 'calc(50% + ' + (-offX) + 'px)';
                    canvas.style.bottom = (spec.footY - f.h + f.oy) + 'px';
                    canvas.dataset.frame = f.key;
                }
                canvas.hidden = false;
                el.setAttribute('data-stride', '');
            } else if (!canvas.hidden) {
                canvas.hidden = true;
                el.removeAttribute('data-stride');
            }
            cur.raf = requestAnimationFrame(paint);
        }
        actor.raf = requestAnimationFrame(paint);
    }

    function getSpec(key) {
        return FORMS.get(key) || null;
    }

    function supportedKeys() {
        return Array.from(FORMS.keys());
    }

    root.L1_FIELD_WALK = { bind, move, stop, getSpec, supportedKeys };
})(window);
