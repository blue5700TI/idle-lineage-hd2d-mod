/**
 * core/save-engine.js — v4.0 原生存檔壓縮、配額警示、整包備份與診斷引擎
 *
 * v4.0 M3.3 原生核心整併模組（UMD，瀏覽器端無條件雙寫 window.L1_SAVE_ENGINE）。
 * 整併清單（依嚴格執行順序，並完整保留各自 AFK_TOGGLES 獨立逃生門）：
 *   afk-lzcache.js, afk-synccompress.js, afk-clanroster.js, afk-allyslim.js, afk-storage.js, afk-fullsave.js, afk-quotawarn.js, afk-reissueid.js, afk-diag.js
 */
(function (root, factory) {
    try {
        var api = factory(root);
        if (typeof module === 'object' && module.exports) {
            module.exports = api;
        }
        if (root && typeof window !== 'undefined') {
            root.L1_SAVE_ENGINE = api;
        }
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_SAVE_ENGINE] init error:', e);
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var MODULES = ["lzcache","synccompress","clanroster","allyslim","storage","fullsave","quotawarn","reissueid","diag"];

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    // ── [M3.3 整併區段：afk-lzcache.js] ─────────────────────────────────────
    try {
/**
 * afk-lzcache.js — 大資料重複處理的快取（三層：解壓、血盟 Buff 查詢、血盟狀態讀取）
 *
 * 為什麼需要：核心把幾包大資料以 LZString 壓在 localStorage（血盟狀態、存檔、圖鑑…），
 * 而 killMob → pvpOnKillMob → npcClanMaybeStartGroupBattle 會在擲骰「要不要開血盟團戰」之前
 * 先 npcClanGetWorld() 讀整包血盟狀態——也就是**每殺一隻怪就完整解壓一次**。線上如此，離線
 * 結算更把它放大成瓶頸：24 小時結算 6 萬多隻怪 ≈ 10 萬次解壓，佔總耗時近八成。
 *
 * 【第一層】包住 LZString.decompressFromUTF16，用「壓縮字串 → 解壓字串」的 LRU 快取。
 *   兩端都是不可變字串、函式本身是純函式 → 快取不可能改變任何遊戲行為；
 *   有人寫過那個 key（localStorage 內容變了）→ 壓縮字串不同 → 自動未命中重算，不需失效通知。
 *   實測（真實存檔 mageLv97 sunrise_east，24h 離線結算）：43.3s → 10.9s。
 *   另跑過對照組：用快取值但每次仍真解壓一遍比對，近 19 萬次比對 0 次不符。
 *
 * 【第二層】包住 getClanBuffStats——解壓被快取之後，剩下的成本是「每次都把解開的 242KB
 *   血盟 JSON 重新 JSON.parse 一次、再整份正規化一次」，那兩步第一層蓋不到。
 *   recomputeStats() 每次都會問一次血盟 Buff，而重算在某些配裝下是逐殺發生的
 *   （見 apply-core-patches 補丁 9：吉爾塔斯魔杖）→ 同樣被放大成離線結算的大宗。
 *   細節見下方該段的註解。
 *
 * 【第三層】包住 _clanReadStateResult——野外圖上「每生一個 PVP 對手、每殺一隻怪問一次要不要開
 *   團戰」都會整包重讀血盟狀態。**線上與離線都吃得到，而且線上省得更多**（線上寫入少 → 命中率更高）：
 *   實測同一份玩家存檔在龍之谷，線上實跑 90 秒 398ms→135ms、離線每次 357µs→231µs。
 *   第一層蓋不到它：結算期間存的多半是未壓縮明文（_lzSet 先寫明文、壓縮丟給 Worker），根本沒解壓。
 *   細節與兩條安全紅線見下方該段的註解。
 */
(function () {
    'use strict';
    if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('lzcache')) return;   // 🎚️ 外掛開關

    if (typeof LZString === 'undefined' || typeof LZString.decompressFromUTF16 !== 'function') {
        console.warn('[AFK-lzcache] 找不到 LZString.decompressFromUTF16，快取停用（遊戲照常運作）。');
        return;
    }
    if (LZString.decompressFromUTF16.__afkLz) return;   // 冪等：重複載入不疊包

    // 上限以「字元數」計而非筆數：一筆存檔可能幾十萬字元，用筆數當上限等於沒有上限。
    var MAX_CHARS = 3000000;   // 全部快取內容合計上限（≈ 6MB 記憶體）
    var MAX_ENTRY = 1200000;   // 單筆超過就不收（不讓一筆大檔把整個快取擠光）

    var cache = new Map();     // 壓縮字串 → 解壓字串（Map 保留插入序 → 拿它做 LRU）
    var chars = 0;
    var hits = 0, misses = 0;

    var orig = LZString.decompressFromUTF16.bind(LZString);
    LZString.decompressFromUTF16 = function (s) {
        if (typeof s !== 'string' || !s) return orig(s);
        if (cache.has(s)) {
            hits++;
            var v = cache.get(s);
            cache.delete(s); cache.set(s, v);   // 移到最新端（LRU）
            return v;
        }
        misses++;
        var out = orig(s);
        var size = (s.length + (typeof out === 'string' ? out.length : 0));
        if (size <= MAX_ENTRY) {
            while (chars + size > MAX_CHARS && cache.size) {
                var oldK = cache.keys().next().value, oldV = cache.get(oldK);
                chars -= oldK.length + (typeof oldV === 'string' ? oldV.length : 0);
                cache.delete(oldK);
            }
            cache.set(s, out);
            chars += size;
        }
        return out;
    };
    LZString.decompressFromUTF16.__afkLz = true;

    // ───────────────────────────────────────────────────────────────────────
    // 第二層：血盟 Buff 查詢快取（省掉重複的 JSON.parse + 正規化）
    //
    // getClanBuffStats(p) 的回傳只由三件事決定：血盟資料本身、這個角色的身分(clanRoleId)、
    // 他所在的模式(clanModeKey)。三者都沒變 → 答案一定一樣，卻要付「重讀 + JSON.parse 242KB
    // + _clanNormalizeState 整份正規化」約 1ms。它掛在 recomputeStats() 裡，逐殺重算的配裝
    // （吉爾塔斯魔杖）一小時離線要跑四萬次 → 45 秒以上都花在這。
    //
    // 快取鍵＝角色+模式，有效性靠「壓縮字串有沒有變」判定（跟第一層同一個道理：任何人寫過
    // 那個 key，字串就不同 → 自動失效，不需要通知機制）。讀那個字串本身很便宜（不解壓、不 parse）。
    //
    // ⚠ 兩個一定要守住的點：
    //   1. **滿 30 秒那次不可以走快取**——getClanBuffStats 裡藏著「順便結算血盟貢獻」的副作用
    //      （_clanSettleRole：扣貢獻、貢獻不足時關掉 Buff、寫回存檔）。那次一律走原函式。
    //   2. **每次都回傳新的複本**——原函式本來就每次回一個新物件，呼叫端若就地改它，
    //      共用同一個物件會把快取汙染掉。
    //   3. 快取要**每個角色一格**（Map）：一次結算會在玩家與各傭兵之間輪流問，
    //      單格快取的命中率是 0（實測過，一開始就是這樣寫錯的）。
    // ───────────────────────────────────────────────────────────────────────
    var cbHits = 0, cbMisses = 0;
    var cbCache = new Map();   // '角色id\n模式' → { raw:壓縮字串, val:結果 }
    if (typeof window.getClanBuffStats === 'function' && !window.getClanBuffStats.__afkClanBuf) {
        var cbOrig = window.getClanBuffStats;
        window.getClanBuffStats = function (p) {
            if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('lzcache')) return cbOrig(p);
            var id, mode, raw;
            try {
                if (!p) p = player;
                id = clanRoleId(p);
                // 這次會觸發 30 秒一輪的貢獻結算（有副作用）→ 一定要走原路
                if (!id || Date.now() - (Number(_clanLastSettleByRole[id]) || 0) >= 30000) return cbOrig(p);
                mode = clanModeKey(p);
                raw = (typeof _lsGet === 'function') ? _lsGet(CLAN_STATE_KEY) : localStorage.getItem(CLAN_STATE_KEY);
            } catch (e) { return cbOrig(p); }   // 少了任何一個核心全域就透明放行
            var k = id + '\n' + mode;
            var hit = cbCache.get(k);
            if (hit && hit.raw === raw) { cbHits++; return hit.val ? Object.assign({}, hit.val) : null; }
            cbMisses++;
            var val = cbOrig(p);
            if (cbCache.size > 200) cbCache.clear();   // 角色數本來就是幾十的量級；真的爆掉就整個丟掉重來
            cbCache.set(k, { raw: raw, val: val });
            return val ? Object.assign({}, val) : null;
        };
        window.getClanBuffStats.__afkClanBuf = true;
    }

    // ───────────────────────────────────────────────────────────────────────
    // 第三層：血盟狀態讀取快取（省掉重複的「解壓 + JSON.parse + 整份正規化」）
    //
    // 每生一個玩家型 PVP 對手、每殺一隻怪問一次「要不要開血盟團戰」都會呼叫 _clanReadState()，
    // 每次約 370µs（JSON.parse 150µs ＋ _clanNormalizeState 230µs）。**線上與離線都會踩到**，
    // 實測同一份玩家存檔（龍之谷·對 8 個 NPC 血盟宣戰·遭遇率 3%）：
    //   ・離線結算：3,002 次／離線小時＝1.1 秒，佔該場 25~35%；每次 357µs→231µs
    //   ・線上遊玩：90 秒實跑累計 398ms→135ms（線上寫入少、快取幾乎不失效，所以省得比離線多）
    // 別把這層綁在「只有補跑時才啟用」——線上才是它效果最好的地方。
    // （結算期間存的多半是未壓縮明文——_lzSet 先寫明文、壓縮丟給 Worker——所以第一層的解壓快取
    // 在這條路上幾乎沒作用，要另外擋一層。）
    //
    // 有效性判定與第一/二層同一個道理：**localStorage 裡那個字串有沒有變**。任何人寫過那個 key
    // （含別的分頁）字串就不同 → 自動未命中重算，不需要通知機制、也不怕跨分頁改到。
    //
    // 🚨 兩個一定要守住的點：
    //   1. **快取存字串、不存物件，每次回傳新的物件**。呼叫端（js/25 _clanWithLock 的 mutator）
    //      會就地改它，而且有 `commit:false` 的路徑是**改完不寫回**的 —— 共用同一個物件會讓
    //      那些「本來該丟掉的修改」默默留下來，是會改變遊戲行為的靜默錯誤。
    //      （這也是為什麼不用 structuredClone 回傳複本：實測 279µs，比重新 parse 還貴。）
    //   2. 跳過正規化的前提是**正規化冪等**（對已正規化的資料再跑一次結果相同）。實測成立，
    //      但上游哪天改成不冪等就會變成靜默失真 → 第一次填快取時自己驗一次，驗不過就
    //      **整層自我停用**（退回原本行為，只是慢一點），不賭。
    // 記憶體成本：固定就兩條字串（儲存原值＋正規化後的文字），各約等於血盟資料大小
    // （實測玩家存檔 68KB／條；名冊爆掉的極端案例約 830KB／條）→ 不必做上限與淘汰。
    var crHits = 0, crMisses = 0, crRaw = null, crNorm = null, crOK = true;
    if (typeof window._clanReadStateResult === 'function' && typeof window._clanNormalizeState === 'function'
        && typeof window._lsGet === 'function' && !window._clanReadStateResult.__afkClanRead) {
        var crKey = (typeof CLAN_STATE_KEY === 'string' && CLAN_STATE_KEY) ? CLAN_STATE_KEY : 'fb5_clan_state_v1';
        var crOrig = window._clanReadStateResult;
        window._clanReadStateResult = function () {
            if (!crOK) return crOrig.apply(this, arguments);
            var raw = null;
            try { raw = _lsGet(crKey); } catch (e) { return crOrig.apply(this, arguments); }
            if (raw != null && raw === crRaw && crNorm != null) {
                try { crHits++; return { ok: true, state: JSON.parse(crNorm) }; }
                catch (e) { crRaw = crNorm = null; }   // 快取內容壞了就丟掉重來，不要拖累遊戲
            }
            crMisses++;
            var r = crOrig.apply(this, arguments);
            if (!r || !r.ok || !r.state || raw == null) return r;
            try {
                var text = JSON.stringify(r.state);
                if (crNorm === null && crRaw === null) {   // 第一次填快取：驗「正規化是冪等的」
                    if (JSON.stringify(_clanNormalizeState(JSON.parse(text))) !== text) {
                        crOK = false;
                        console.warn('[AFK-lzcache] 血盟正規化不再冪等（上游改過？）→ 第三層快取自我停用，結算會慢一點但行為不變。');
                        return r;
                    }
                }
                crRaw = raw; crNorm = text;
            } catch (e) { crRaw = crNorm = null; }
            return r;
        };
        window._clanReadStateResult.__afkClanRead = true;

        // 寫入後順手把快取填好。不填的話每次寫入都讓下一次讀取未命中（實測 3,002 讀對 1,086 寫，
        // 命中率只有六成多，而且每次未命中還要多付一次 JSON.stringify 去填快取）。
        // 填的成本趨近於零：剛寫進去的那個字串就是 localStorage 現在的值，把它 _saveUnwrap
        // 拆掉簽章就是「已正規化的 JSON 文字」——兩步都不用重新正規化也不用重新序列化。
        if (typeof window._clanWriteState === 'function' && !window._clanWriteState.__afkClanRead) {
            var cwOrig = window._clanWriteState;
            window._clanWriteState = function () {
                var ok = cwOrig.apply(this, arguments);
                if (!crOK) return ok;
                if (!ok) { crRaw = crNorm = null; return ok; }   // 沒寫成功 → 舊快取可能已失真，丟掉
                try {
                    var raw = _lsGet(crKey);
                    var u = (typeof _saveUnwrap === 'function') ? _saveUnwrap(raw) : null;
                    var text = (u && u.payload != null) ? u.payload : raw;
                    if (raw != null && text != null) { crRaw = raw; crNorm = text; }
                    else { crRaw = crNorm = null; }
                } catch (e) { crRaw = crNorm = null; }
                return ok;
            };
            window._clanWriteState.__afkClanRead = true;
        }
    }

    window.AFK_LZCACHE = {   // 供 afk-diag / 問題回報取證（唯讀）
        stats: function () {
            return {
                hits: hits, misses: misses, entries: cache.size, chars: chars,
                clanBuffHits: cbHits, clanBuffMisses: cbMisses, clanBuffEntries: cbCache.size,
                clanReadHits: crHits, clanReadMisses: crMisses, clanReadOn: crOK
            };
        },
        clear: function () { cache.clear(); chars = 0; cbCache.clear(); crRaw = crNorm = null; }
    };

    if (window.AFK_TOGGLES) AFK_TOGGLES.register({
        id: 'lzcache',
        // ⚠️ name/desc 要與 afk-toggles.js 內建目錄那筆一致（實際生效的是那筆，這裡只是後備）
        name: '資料記憶體暫存',
        desc: '戰鬥比較不卡、離線結算快好幾倍；會多用一點記憶體',
        group: '系統與其他',
        def: true
    });

    console.log('[AFK-lzcache] hooks OK');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_SAVE_ENGINE:afk-lzcache.js]', e);
    }

    // ── [M3.3 整併區段：afk-synccompress.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-synccompress.js — 存檔即時壓縮（預設關）
 *
 * 為什麼需要:上游 commit d8e583539(2026-07-11)把 _lzSet 從「同步壓縮」改成
 *   「先寫原文、背景 Worker 事後壓」以避免大存檔壓縮卡主線。立意雖好,卻引進一個空窗:
 *   存檔到「Worker 壓完」之間,頁面若被登出/重整/關閉 → Worker 連同還沒壓的工作一起被殺
 *   → 那格永遠留在「未壓縮原文」(比壓縮版大 ~10 倍)。
 *   手機 PWA 每次登出(存檔後 ~32ms 就 location.reload)、多開狂存,都會讓「當前活躍存檔格」
 *   卡在原文 → localStorage 迅速爆滿 → setItem 失敗 → 角色/倉庫資料消失(已有玩家中獎)。
 *
 * 做法:開啟後把 _lzSet 的「網頁路徑」換回作者 d8e583539 之前的同步壓縮——存檔當下就壓成
 *   LZ1 再寫入,沒有非同步空窗;不論登出/關頁/多開,存進去的一定是壓縮版。
 *   關閉(預設)時完全透明放行上游原版(非同步)行為,一個 byte 都不改。
 *
 * 取捨:開啟後每次存檔會當場壓一次(桌機約 17~92ms、手機大存檔可達 ~425ms),故預設關,
 *   讓有「爆滿/存檔消失」困擾的重度或多開玩家自行開啟(在「檢查存檔大小」看到很多「未壓縮」時)。
 *   打包版(window.fableStore=檔案存檔·不受 localStorage 配額限制)不插手。
 *
 * 掛接:在 index.html </body> 前、afk-toggles 之後、任何會存檔的外掛之前載入(緊接 afk-lzcache)。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) AFK_TOGGLES.register({
    id: 'synccompress', name: '存檔即時壓縮', group: '系統與其他', def: false,
    desc: '避免存檔爆掉害角色或倉庫消失；代價是存檔時多花一點時間'
  });

  if (typeof _lzSet !== 'function' || typeof LZString === 'undefined' || typeof LZString.compressToUTF16 !== 'function') {
    console.warn('[AFK-synccompress] 找不到 _lzSet / LZString，停用（遊戲照常運作）。');
    return;
  }
  if (_lzSet.__afkSync) { console.log('[AFK-synccompress] hooks OK'); return; }   // 冪等:重複載入不疊包

  var _orig = _lzSet;
  var _syncLzSet = function (key, jsonStr) {
    // 開關關 / 讀不到開關中樞 / 打包版 → 完全用回上游原版(非同步)行為,不改任何 byte
    if (!window.AFK_TOGGLES || !AFK_TOGGLES.enabled('synccompress') || window.fableStore) return _orig(key, jsonStr);
    // 上游 v3.9 的物品交易(runItemTransaction):交易中 _lsSet 只是暫存草稿、提交時才落盤;
    // 交易日誌沒收完/恢復中則整個儲存暫停。兩種狀態都要跟原版 _lzSet 開頭那兩行同語義。
    var inTx = typeof _itemTransaction !== 'undefined' && _itemTransaction;
    if (!inTx && typeof _itemCanWriteStorage === 'function' && !_itemCanWriteStorage()) return false;
    // 同步壓縮(還原作者 d8e583539 之前的版本):存檔當下就壓成 LZ1,無非同步空窗
    if (!inTx) try { if (typeof _lzWorkerRev !== 'undefined' && _lzWorkerRev) _lzWorkerRev[key] = (_lzWorkerRev[key] || 0) + 1; } catch (e) {}   // 讓任何在途的舊 Worker 結果失效(rev 不符→其 onmessage 放棄),不會回頭用舊原文蓋掉我們剛壓好的版本;交易中由提交時的 _itemWriteRaw 負責
    var packed = null;
    try { packed = 'LZ1:' + LZString.compressToUTF16(jsonStr); } catch (e) { packed = null; }
    // 交易中照樣暫存壓縮版(提交時落盤的就是 LZ1,不會再排 Worker 留空窗);暫存失敗=交易已中止,不退明文、不報空間不足
    if (inTx) return _lsSet(key, packed != null ? packed : jsonStr);
    if (packed != null && _lsSet(key, packed)) return true;
    if (_lsSet(key, jsonStr)) return true;   // 壓縮或寫入失敗 → 退原文(與作者原版 fallback 一致)
    if (typeof logSys === 'function') logSys('<span class="text-red-400 font-bold">⚠ 儲存空間不足，存檔可能未完整寫入。</span>');
    return false;
  };
  _syncLzSet.__afkSync = true;
  _lzSet = _syncLzSet;   // 覆寫全域:核心 saveGame/saveWarehouse/血盟… 呼叫的 _lzSet 都會指到這裡

  console.log('[AFK-synccompress] hooks OK');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_SAVE_ENGINE:afk-synccompress.js]', e);
    }

    // ── [M3.3 整併區段：afk-clanroster.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-clanroster.js — 血盟名冊瘦身（限制記住的路過玩家人數）
 *
 * 名冊是什麼：核心把「遇過的玩家型 NPC」逐一登記在血盟共用桶
 *   （fb5_clan_state_v1 的 npcWorlds.*.memberships），記下他的職業、性向、等級偏移、
 *   隸屬血盟，好讓同一個名字下次再遇到還是同一個人。
 *
 * 為什麼要瘦身：那份名冊**只增不減**（核心只在「血盟消失」時清掉該盟成員，沒血盟的
 *   路人永遠留著），上限一萬筆。而野外 PVP 開著時，**每生成一個對手就要把整包名冊
 *   讀出來、改完、再寫回去**，一小時離線約 157 次 —— 名冊越大，每一次都越貴。
 *
 *   實測（玩家真實存檔·每 1 小時離線時間）：
 *     名冊 6,189 筆（未壓縮 826 KB）→ 20.0 秒；灌到上限 10,000 筆（1.29 MB）→ 36.6 秒。
 *     所以這是個「越玩越慢、慢到撞上限才停」的性質，不是固定成本。
 *
 * 留多少才夠：用核心真正的名字產生規則模擬 20 萬次遭遇（相異名字 29,080 個），
 *   以「最近遇過優先」保留 N 筆時，再遇到時認得出來的比例是
 *     100 筆 31% ／ 200 筆 39.5% ／ 500 筆 44% ／ 1,000 筆 50% ／ 10,000 筆 82%。
 *   曲線在 200 筆就轉彎（前 40% 幾乎都是那批短名字，它們佔 45% 的抽中機率、本來就一直重複）。
 *   200 → 10,000 是大 50 倍、每次寫貴 50 倍，只換到 42 個百分點的「路人職業跟上次一樣」。
 *   對照組：一位一切正常的玩家實際就只有 609 筆，離線結算 0.2~2.9 秒／離線小時。
 *
 * 保留規則（照「玩家感覺得到什麼」排）：
 *   - 盟主一律留：那是各血盟的固定門面，核心也會自己重建，砍了只是白費工。
 *   - 每個血盟留最近 KEEP_PER_CLAN 個成員：「敵盟固定班底」的體感來自這裡。
 *   - 沒血盟的路人留最近 KEEP_STRANGERS 個：這批是量最大、也最沒人記得的。
 *
 * 🚨 不動玩家自己的東西：被追殺清單／報復清單／擊殺密語／社交聯絡人都各自把完整資料
 *   存在角色存檔裡（見 js/03 的 pvpEnsureState、js/26 的 socialNpcContacts），
 *   不依賴這份名冊 —— 所以瘦身不會讓追你的人換一個職業，也不會弄丟你的聯絡人。
 *
 * 掛接：包住 _clanWriteState（寫入前修剪）與 pvpCreateRandomOpponent（記下「最後一次遇到」）。
 * ========================================================================== */
(function () {
    'use strict';

    if (window.AFK_TOGGLES) AFK_TOGGLES.register({
        id: 'clanroster', name: '血盟名冊瘦身', group: '系統與其他', def: true,
        desc: '只記住最近遇過的玩家，離線結算才不會越玩越慢；關掉會慢慢累積到一萬人'
    });

    if (typeof _clanWriteState !== 'function') {
        console.warn('[AFK-clanroster] 找不到 _clanWriteState，瘦身停用（遊戲照常運作）。');
        return;
    }
    if (_clanWriteState.__afkRoster) { console.log('[AFK-clanroster] hooks OK'); return; }   // 冪等：重複載入不疊包

    var KEEP_PER_CLAN  = 20;    // 每個血盟保留幾個非盟主成員（20 盟 → 最多 400 筆；夠撐起「固定班底」的體感）
    var KEEP_STRANGERS = 200;   // 沒血盟的路人保留幾個（模擬曲線的轉彎點，見檔頭）

    // 「最後一次遇到」：核心的 assignedAt 只在**第一次**登記時寫入，之後重複遇到不會更新，
    //   直接拿它當「最近」用會把「最常遇到的那批」（最早登記）優先砍掉——正好砍反。
    //   故自己記一份最後使用時間，寫入前套用到名冊上（assignedAt 沒有任何地方拿來做判斷，
    //   只在 npcClanSocialRoster 原樣回傳，改它是安全的）。
    var _lastSeen = Object.create(null);

    if (typeof pvpCreateRandomOpponent === 'function' && !pvpCreateRandomOpponent.__afkRoster) {
        var _origCreate = pvpCreateRandomOpponent;
        pvpCreateRandomOpponent = function () {
            var entry = _origCreate.apply(this, arguments);
            try { if (entry && entry.n) _lastSeen[String(entry.n).slice(0, 24)] = Date.now(); } catch (e) {}
            return entry;
        };
        pvpCreateRandomOpponent.__afkRoster = true;
    }

    // 一份名冊 → 修剪後的新名冊（回傳 null 代表沒超量、不必動）
    function trimMemberships(mem) {
        var names = Object.keys(mem);
        var byClan = Object.create(null), strangers = [], keep = Object.create(null), n, rec, i;
        for (i = 0; i < names.length; i++) {
            n = names[i]; rec = mem[n];
            if (!rec) continue;
            if (rec.leader) { keep[n] = rec; continue; }                 // 盟主無條件留
            if (rec.clanId) (byClan[rec.clanId] || (byClan[rec.clanId] = [])).push(n);
            else strangers.push(n);
        }
        var over = strangers.length > KEEP_STRANGERS;
        var clanIds = Object.keys(byClan);
        for (i = 0; i < clanIds.length; i++) if (byClan[clanIds[i]].length > KEEP_PER_CLAN) over = true;
        if (!over) return null;   // 沒超量：連排序都不做（一般玩家平常走這條，零成本）

        function recent(a, b) { return seenAt(b) - seenAt(a); }
        function seenAt(name) { return Math.max(_lastSeen[name] || 0, (mem[name] && mem[name].assignedAt) || 0); }
        for (i = 0; i < clanIds.length; i++) {
            byClan[clanIds[i]].sort(recent).slice(0, KEEP_PER_CLAN).forEach(function (nm) { keep[nm] = mem[nm]; });
        }
        strangers.sort(recent).slice(0, KEEP_STRANGERS).forEach(function (nm) { keep[nm] = mem[nm]; });
        return keep;
    }

    var _origWrite = _clanWriteState;
    _clanWriteState = function (st) {
        if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('clanroster')) return _origWrite(st);
        try {
            var worlds = st && st.npcWorlds;
            for (var mode in worlds) {
                var w = worlds[mode];
                if (!w || !w.memberships) continue;
                for (var nm in _lastSeen) if (w.memberships[nm]) w.memberships[nm].assignedAt = _lastSeen[nm];
                var trimmed = trimMemberships(w.memberships);
                if (trimmed) w.memberships = trimmed;
            }
        } catch (e) { /* 修剪失敗就照原樣寫入，絕不可因此讓血盟資料存不進去 */ }
        return _origWrite(st);
    };
    _clanWriteState.__afkRoster = true;

    window.AFK_CLANROSTER = {   // 供 afk-diag／問題回報取證（唯讀）
        keepPerClan: KEEP_PER_CLAN,
        keepStrangers: KEEP_STRANGERS,
        counts: function () {
            var out = {};
            try {
                var st = _clanReadState(), worlds = st && st.npcWorlds;
                for (var mode in worlds) if (worlds[mode] && worlds[mode].memberships) out[mode] = Object.keys(worlds[mode].memberships).length;
            } catch (e) {}
            return out;
        }
    };

    console.log('[AFK-clanroster] hooks OK');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_SAVE_ENGINE:afk-clanroster.js]', e);
    }

    // ── [M3.3 整併區段：afk-allyslim.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-allyslim.js — 傭兵快照瘦身（把「沒有人讀」的欄位清空，不進存檔）
 *
 * 傭兵是「來源角色的深拷貝快照」，所以隊長的存檔裡，每個傭兵都各帶一份完整的角色資料——
 * 包含一堆對傭兵毫無意義的東西。實測三位玩家的全部存檔位（未壓縮 5,299 KB）：
 *   傭兵快照佔 1,644 KB（31%），其中光「廢品標記」就 824 KB（傭兵快照的一半）。
 *   單看最肥的一格：玩家A 存檔1 未壓縮 368 KB，其中玩家自己的廢品標記 48 KB
 *   ＋三個傭兵各帶一份共 122 KB ＝ 170 KB（46%）都是廢品標記。
 *
 * 上游本來就在做同一件事，只是漏了幾個：buildAlly 尾端 `delete ally.summonsV2 … relicDex`
 * （註解寫「無人讀取·純存檔肥大」）、_allyLevelRecompute 尾端 delete 四個收集冊桶。
 * 這支把同一個處理補到剩下的大戶身上。
 *
 * 怎麼確認「沒有人讀」（新增欄位到 DEAD 之前，這三關都要過）：
 *   1. `player = ally` 的視窗裡只跑 recomputeStats()（buildAlly 與 _allyLevelRecompute 皆然）
 *      → js/02 整份不能出現該欄位。
 *   2. js/06（傭兵專屬邏輯）整份不能出現。
 *   3. 全 repo 搜 `.<欄位>` 只能出現在 `player.` 前綴（也就是永遠只對主玩家操作）。
 *   目前 DEAD 這六個都是三關全過；`config` 是反例（js/06:788 會讀 ally.config）故不能清。
 *
 * 🚨 為什麼清空而不是 delete：萬一哪天上游新增一段在 player=ally 視窗裡讀它的程式碼，
 *   `{}` 只是讀到空的、`undefined` 會直接丟例外。留著空殼幾乎不佔位元組，卻換掉一整類崩潰。
 *
 * 🚨 為什麼不會弄壞來源角色的資料：解雇／刷新傭兵時寫回來源存檔的是 _settleAllyExpDirect，
 *   它用 _allyManagerSource 從 localStorage **重新讀一份**來源存檔再改 exp/lv/性向
 *   （js/06:3697），從來不是把傭兵快照整個寫回去。所以清空快照動不到來源角色的廢品標記。
 *
 * 掛接：包 saveGame（存檔前清一次）——一個掛點就涵蓋所有產生傭兵的路徑，
 *   而且**既有存檔的舊快照也會在下一次存檔時自動瘦身**，不必等傭兵被重建。
 * ========================================================================== */
(function () {
    'use strict';

    if (window.AFK_TOGGLES) AFK_TOGGLES.register({
        id: 'allyslim', name: '傭兵快照瘦身', group: '系統與其他', def: true,
        desc: '存檔小三成左右；關掉會讓存檔空間吃緊得更快'
    });

    if (typeof window.saveGame !== 'function') {
        console.warn('[AFK-allyslim] 找不到 saveGame，瘦身停用（遊戲照常運作）。');
        return;
    }
    if (window.saveGame.__afkSlim) { console.log('[AFK-allyslim] hooks OK'); return; }   // 冪等：重複載入不疊包

    // 傭兵快照裡「沒有任何程式碼會讀」的欄位（判定方式見檔頭三關）。括號內是三位玩家實測合計。
    var DEAD = [
        'junkPrefs',        // 廢品標記（824 KB）——隊長自己那份照留，只清傭兵身上的副本
        'pvpAlignLock',     // 性向鎖（180 KB）
        'pandoraMarket2',   // 潘朵拉遺物市場（62 KB）
        '_offStats',        // 離線統計（32 KB）
        'autoSellRules',    // 自動販賣規則（13 KB）
        'lastMapByCat'      // 各類別最後所在地圖（13 KB）
    ];

    function slimOne(ally) {
        if (!ally || typeof ally !== 'object') return 0;
        var freed = 0;
        for (var i = 0; i < DEAD.length; i++) {
            var k = DEAD[i], v = ally[k];
            if (v == null || typeof v !== 'object') continue;
            if (Array.isArray(v)) { if (v.length) { freed += v.length; ally[k] = []; } }
            else { var n = Object.keys(v).length; if (n) { freed += n; ally[k] = {}; } }
        }
        return freed;
    }

    var _freedTotal = 0;
    var _origSave = window.saveGame;
    window.saveGame = function () {
        if (!window.AFK_TOGGLES || AFK_TOGGLES.enabled('allyslim')) {
            try {
                var list = (typeof player !== 'undefined' && player && player.allies) || [];
                for (var i = 0; i < list.length; i++) _freedTotal += slimOne(list[i]);
            } catch (e) { /* 清不動就照原樣存，絕不可因此讓存檔存不進去 */ }
        }
        return _origSave.apply(this, arguments);
    };
    window.saveGame.__afkSlim = true;

    window.AFK_ALLYSLIM = {   // 供 afk-diag／問題回報取證（唯讀）
        fields: DEAD.slice(),
        freedEntries: function () { return _freedTotal; }   // 累計清掉幾筆（0＝本來就沒有肥資料）
    };

    console.log('[AFK-allyslim] hooks OK');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_SAVE_ENGINE:afk-allyslim.js]', e);
    }

    // ── [M3.3 整併區段：afk-storage.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-storage.js — 首頁「設定」鈕 → 展開選單 → 檢查存檔大小
 *
 * 在首頁(#main-menu)加一顆小的「⚙ 設定」鈕,點開後展開一個小選單,目前放一項
 * 「🔍 檢查存檔大小」。點下去彈出 modal,把瀏覽器 localStorage 裡每個 key 佔的
 * 大小由大到小列出來,並算總用量與離 ~5MB 上限的比例。
 *
 * 純唯讀:只 getItem 量字數,不做任何刪除/覆寫。設計成將來要再加別的設定項很容易
 * (往 MENU_ITEMS 陣列加一筆即可)。
 *
 * 優雅降級:抓不到 #main-menu 就安靜停用,不影響遊戲。
 * 掛接:在 index.html 的 </body> 前加一行 <script src="afk-storage.js"></script>
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('storage')) return;   // 🎚️ 外掛開關:關掉就透明放行原版行為

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  // 量到的字數 ÷ 1024 當 KB 顯示(localStorage 配額約以字元數計;實測這引擎約 5,200,000 字元上限)
  var CAP_CHARS = 5 * 1024 * 1024;   // ~5MB 參考上限
  function fmtKB(chars) { return (chars / 1024).toFixed(chars < 102.4 ? 2 : 1) + ' KB'; }

  // 儲存形態徽章文字(classifyForm 的分類 → 顯示標籤);empty 不標(空值不佔量、無意義)
  var FORM_BADGE = { lz: '壓縮', raw: '未壓縮', plain: '明文', empty: '' };

  // key → 給人看的說明(認得的標註,認不得就只顯示原始 key)
  function friendlyLabel(key) {
    var m, sfx = /_trad$/.test(key) ? '（傳統模式）' : (/_classic$/.test(key) ? '（經典模式）' : '');   // 倉庫/收集冊依模式分桶,標出是哪一桶
    if ((m = /^lineage_idle_save_(\d+)_bak$/.exec(key))) return '存檔 ' + m[1] + ' 的匯入前備份';
    if ((m = /^lineage_idle_save_(\d+)$/.exec(key))) return '存檔 ' + m[1];
    if (/warehouse/i.test(key)) return '共用倉庫' + sfx;
    if (/carddex/i.test(key)) return '卡片收集冊（怪物卡收集進度）' + sfx;       // 🎴 作者新增
    if (/equipdex/i.test(key)) return '裝備收集冊（裝備收集進度）' + sfx;         // 🗡️ 作者新增
    if (/mob_hp/i.test(key)) return '場上怪物 HP（戰鬥暫存）';
    if (/mob_status/i.test(key)) return '場上怪物異常狀態（戰鬥暫存）';
    if (/vfx_off/i.test(key)) return '特效開關設定';
    if (/combat_filter/i.test(key)) return '戰鬥訊息過濾設定';
    if (/audit_watch/i.test(key)) return '統計追蹤清單';
    if (/^afk[-_]/i.test(key)) return '外掛設定';
    return '';
  }

  // 判斷這個值在 localStorage 裡是哪種形態:
  //   lz    = 'LZ1:' 前綴 → 已壓縮(正常,體積小)
  //   raw   = 'SIG1:' 前綴 → 簽章存檔但「未壓縮」(異常:核心存完後應由背景 Worker 壓成 LZ1,
  //           若卡在這代表壓縮沒生效,體積比壓縮版大 ~10 倍 → 診斷爆滿的關鍵訊號)
  //   plain = 其餘明文(多為小設定/戰鬥暫存,本來就不壓,不算異常)
  function classifyForm(v) {
    if (!v) return 'empty';
    if (v.slice(0, 4) === 'LZ1:') return 'lz';
    if (v.slice(0, 5) === 'SIG1:') return 'raw';
    return 'plain';
  }

  function collect() {
    var rows = [], total = 0, rawChars = 0;
    for (var k in localStorage) {
      if (!Object.prototype.hasOwnProperty.call(localStorage, k)) continue;
      var v;
      try { v = localStorage.getItem(k); } catch (e) { v = ''; }
      var n = (k.length + (v ? v.length : 0));   // key 名本身也佔配額,一起算
      var form = classifyForm(v);
      rows.push({ key: k, chars: n, form: form });
      total += n;
      if (form === 'raw') rawChars += n;   // 未壓縮存檔佔用(應為 0;>0 代表壓縮沒生效)
    }
    rows.sort(function (a, b) { return b.chars - a.chars; });
    return { rows: rows, total: total, rawChars: rawChars };
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  function renderBody() {
    var data = collect();
    var maxChars = data.rows.length ? data.rows[0].chars : 1;
    var pctCap = (data.total / CAP_CHARS * 100);

    var html = '';
    html += '<div class="m-stg-total">' +
      '目前共用 <b>' + fmtKB(data.total) + '</b>' +
      '<span class="m-stg-cap">（約佔儲存空間上限的 ' + pctCap.toFixed(1) + '%）</span>' +
      '<div class="m-stg-capbar"><div class="m-stg-capbar-fill" style="width:' + Math.min(100, pctCap).toFixed(1) + '%"></div></div>' +
      '</div>';

    // ⚠️ 未壓縮存檔警示:正常所有存檔都應是「已壓縮(LZ1)」。若有一批停在「未壓縮(SIG1)」,
    //    代表背景壓縮沒生效,同一份資料佔用會膨脹 ~10 倍 → 這才是空間被吃光的元凶。
    if (data.rawChars > 0) {
      html += '<div class="m-stg-warn">⚠ 其中 <b>' + fmtKB(data.rawChars) + '</b> 為<b>未壓縮</b>存檔，可至「<b>系統設定 → 進階相容開關</b>」開啟「<b>存檔即時同步壓縮</b>」以大幅減少空間占用（存檔當下可能略微卡頓）。</div>';
    }

    if (data.rows.length) html += '<button id="m-stg-copy" class="m-stg-copybtn">📋 複製完整清單</button>';

    if (!data.rows.length) {
      html += '<div class="m-stg-empty">本機目前沒有任何存檔。</div>';
    } else {
      html += '<div class="m-stg-list">';
      data.rows.forEach(function (r) {
        var lbl = friendlyLabel(r.key);
        var share = r.chars / data.total * 100;
        var barW = r.chars / maxChars * 100;
        var badge = FORM_BADGE[r.form];
        var badgeHtml = badge ? '<span class="m-stg-form m-stg-form-' + r.form + '">' + badge + '</span>' : '';
        html += '<div class="m-stg-item">' +
          '<div class="m-stg-item-head">' +
            '<span class="m-stg-key" title="' + esc(r.key) + '">' + badgeHtml + esc(r.key) + (lbl ? ' <span class="m-stg-lbl">' + esc(lbl) + '</span>' : '') + '</span>' +
            '<span class="m-stg-size">' + fmtKB(r.chars) + '</span>' +
          '</div>' +
          '<div class="m-stg-bar"><div class="m-stg-bar-fill" style="width:' + barW.toFixed(1) + '%"></div></div>' +
          '<div class="m-stg-share">' + share.toFixed(1) + '% of 已用</div>' +
        '</div>';
      });
      html += '</div>';
    }
    html += '<div class="m-stg-foot">純檢查、不會更動任何資料。存檔由原作者管理,本頁只是讓你看用量。</div>';
    return html;
  }

  // 把目前用量整理成純文字(給玩家一鍵複製、貼給作者回報)
  function buildReportText(data) {
    var lines = [];
    lines.push('存檔空間用量  總計 ' + fmtKB(data.total) + '（' + (data.total / CAP_CHARS * 100).toFixed(1) + '% of ~5MB）'
      + (data.rawChars > 0 ? '  未壓縮 ' + fmtKB(data.rawChars) : ''));
    lines.push('----');
    data.rows.forEach(function (r) {
      var tag = FORM_BADGE[r.form] || r.form || '?';
      var lbl = friendlyLabel(r.key);
      lines.push('[' + tag + '] ' + fmtKB(r.chars) + '  ' + r.key + (lbl ? '  (' + lbl + ')' : ''));
    });
    return lines.join('\n');
  }
  function _copyFallback(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      document.execCommand('copy'); ta.remove();
      return true;
    } catch (e) { return false; }
  }
  function copyReport() {
    var text = buildReportText(collect());
    var btn = document.getElementById('m-stg-copy');
    var flash = function (msg) { if (btn) { btn.textContent = msg; setTimeout(function () { btn.textContent = '📋 複製完整清單'; }, 1600); } };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { flash('✓ 已複製'); },
        function () { flash(_copyFallback(text) ? '✓ 已複製' : '複製失敗,請手動選取'); });
    } else {
      flash(_copyFallback(text) ? '✓ 已複製' : '複製失敗,請手動選取');
    }
  }

  var _layer = null;
  function openModal() {
    var m = document.getElementById('m-stg-modal'); if (!m) return;
    if (_layer) return;   // 已開著就別再壓一層歷史(舊 _layer 會被覆寫成孤兒、永遠關不掉)
    document.getElementById('m-stg-body').innerHTML = renderBody();
    var cb = document.getElementById('m-stg-copy'); if (cb) cb.addEventListener('click', copyReport);
    m.classList.add('open');
    _layer = window.AFK_UI ? AFK_UI.openLayer(hideModal) : null;   // 手機返回鍵 / ESC 可關
  }
  function hideModal() { var m = document.getElementById('m-stg-modal'); if (m) m.classList.remove('open'); _layer = null; }   // 實際收起,不自行動歷史
  function closeModal() { if (_layer && window.AFK_UI) AFK_UI.closeLayer(_layer); else hideModal(); }   // 主動關(✕ / 點背景)

  // 將來要加別的設定項,往這裡加一筆 { label, onClick } 即可
  var MENU_ITEMS = [
    { label: '🔍 檢查存檔大小', onClick: openModal }
  ];

  function buildModal() {
    if (document.getElementById('m-stg-modal')) return;
    var modal = document.createElement('div');
    modal.id = 'm-stg-modal';
    modal.innerHTML =
      '<div id="m-stg-card">' +
        '<div id="m-stg-head">' +
          '<span id="m-stg-title">📦 存檔空間用量</span>' +
          '<button id="m-stg-close" title="關閉">✕</button>' +
        '</div>' +
        '<div id="m-stg-body"></div>' +
      '</div>';
    document.body.appendChild(modal);
    document.getElementById('m-stg-close').addEventListener('click', closeModal);
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    // ESC / 手機返回鍵改由 AFK_UI 共用管理器處理(openModal 時已 openLayer)
  }

  function injectCSS() {
    if (document.getElementById('m-stg-style')) return;
    var s = document.createElement('style');
    s.id = 'm-stg-style';
    s.textContent = [
      /* 首頁的小設定鈕 + 展開選單 */
      '#afk-stg-wrap{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;margin-top:-6px;}',
      '#afk-stg-gear{background:#1e293b;border:1px solid #334155;color:#cbd5e1;border-radius:8px;font-size:13px;font-weight:bold;padding:5px 14px;cursor:pointer;font-family:inherit;line-height:1.2;}',
      '#afk-stg-gear:hover{background:#273449;color:#e2e8f0;}',
      '#afk-stg-gear.on{background:#273449;color:#fcd34d;border-color:#475569;}',
      /* 選單往「上方」浮出(absolute,不佔版面流、不把下方內容撐開);bottom:100% 貼齊設定鈕上緣 */
      '#afk-stg-menu{display:none;position:absolute;bottom:100%;left:50%;transform:translateX(-50%);margin-bottom:8px;z-index:1001;flex-direction:column;gap:4px;background:#0f172a;border:1px solid #334155;border-radius:10px;padding:6px;box-shadow:0 -8px 30px rgba(0,0,0,.55);min-width:200px;}',
      '#afk-stg-menu.open{display:flex;}',
      '#afk-stg-menu button{background:transparent;border:1px solid transparent;color:#e2e8f0;border-radius:7px;padding:8px 12px;font-size:14px;text-align:left;cursor:pointer;font-family:inherit;}',
      '#afk-stg-menu button:hover{background:#1e293b;border-color:#334155;}',
      /* modal */
      '#m-stg-modal{display:none;position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:1000;background:rgba(2,6,23,0.82);align-items:flex-start;justify-content:center;padding:24px 12px;font-family:system-ui,"Segoe UI",sans-serif;}',
      '#m-stg-modal.open{display:flex;}',
      '#m-stg-card{width:min(560px,96vw);max-height:calc(100dvh - var(--orig-bar-h,0px) - 48px);display:flex;flex-direction:column;background:#0f172a;border:1px solid #334155;border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.6);overflow:hidden;}',
      '#m-stg-head{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid #1e293b;flex:0 0 auto;}',
      '#m-stg-title{font-size:16px;font-weight:bold;color:#fff;}',
      '#m-stg-close{width:34px;height:34px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;border-radius:8px;font-size:15px;cursor:pointer;line-height:1;}',
      '#m-stg-close:active{background:#334155;}',
      '#m-stg-body{flex:1 1 auto;overflow-y:auto;padding:14px;}',
      '.m-stg-total{color:#cbd5e1;font-size:14px;margin-bottom:12px;}',
      '.m-stg-total b{color:#fcd34d;font-size:16px;}',
      '.m-stg-cap{color:#94a3b8;font-size:12.5px;margin-left:4px;}',
      '.m-stg-capbar{height:8px;background:#1e293b;border-radius:5px;overflow:hidden;margin-top:7px;}',
      '.m-stg-capbar-fill{height:100%;background:linear-gradient(90deg,#22c55e,#eab308,#ef4444);}',
      '.m-stg-warn{margin-top:10px;padding:9px 11px;background:#450a0a;border:1px solid #b91c1c;border-radius:8px;color:#fecaca;font-size:12.5px;line-height:1.7;}',
      '.m-stg-warn b{color:#fca5a5;}',
      /* 儲存形態徽章:壓縮=綠、未壓縮=紅(異常)、明文=灰 */
      '.m-stg-form{display:inline-block;font-family:system-ui,"Segoe UI",sans-serif;font-size:10.5px;font-weight:bold;padding:1px 6px;border-radius:6px;margin-right:6px;white-space:nowrap;vertical-align:1px;}',
      '.m-stg-form-lz{background:#064e3b;color:#6ee7b7;}',
      '.m-stg-form-raw{background:#7f1d1d;color:#fecaca;}',
      '.m-stg-form-plain{background:#1e293b;color:#94a3b8;}',
      '.m-stg-copybtn{display:block;width:100%;margin:0 0 12px;padding:9px 12px;background:#1e293b;border:1px solid #334155;color:#93c5fd;border-radius:8px;font-size:13px;font-weight:bold;cursor:pointer;font-family:inherit;}',
      '.m-stg-copybtn:hover{background:#273449;color:#bfdbfe;}',
      '.m-stg-copybtn:active{background:#334155;}',
      '.m-stg-list{display:flex;flex-direction:column;gap:9px;}',
      '.m-stg-item{background:#111c30;border:1px solid #1e293b;border-radius:9px;padding:9px 11px;}',
      '.m-stg-item-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;}',
      '.m-stg-key{font-size:13px;color:#e2e8f0;word-break:break-all;font-family:ui-monospace,Menlo,Consolas,monospace;}',
      '.m-stg-lbl{font-family:system-ui,"Segoe UI",sans-serif;color:#7dd3fc;font-size:12px;}',
      '.m-stg-size{flex:0 0 auto;font-size:14px;font-weight:bold;color:#fcd34d;white-space:nowrap;}',
      '.m-stg-bar{height:6px;background:#1e293b;border-radius:4px;overflow:hidden;margin:7px 0 3px;}',
      '.m-stg-bar-fill{height:100%;background:#38bdf8;}',
      '.m-stg-share{font-size:11.5px;color:#64748b;}',
      '.m-stg-empty{color:#94a3b8;text-align:center;padding:20px 8px;font-size:14px;}',
      '.m-stg-foot{color:#64748b;font-size:12px;text-align:center;margin-top:14px;line-height:1.6;}'
    ].join('');
    document.head.appendChild(s);
  }

  function init() {
    var menu = document.getElementById('main-menu');
    if (!menu) { console.warn('[AFK-storage] 找不到 #main-menu,設定鈕停用。'); return; }
    if (document.getElementById('afk-stg-wrap')) return;
    injectCSS();
    buildModal();

    var wrap = document.createElement('div');
    wrap.id = 'afk-stg-wrap';
    var gear = document.createElement('button');
    gear.id = 'afk-stg-gear';
    gear.type = 'button';
    gear.textContent = '⚙ 其他功能';
    var list = document.createElement('div');
    list.id = 'afk-stg-menu';
    wrap.appendChild(gear);
    wrap.appendChild(list);
    menu.appendChild(wrap);

    // 開選單時才重建項目:合併外掛註冊的(AFK_SETTINGS,如「安裝成免網路遊玩」)＋本檔內建項;
    //   外掛項在前、內建項在後;帶 visible() 的條件項(安裝裝好後即隱藏)於此時求值。
    function renderMenu() {
      var ext = (window.AFK_SETTINGS && AFK_SETTINGS._items) || [];
      list.innerHTML = '';
      ext.concat(MENU_ITEMS).forEach(function (it) {
        if (it.visible && !it.visible()) return;
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = it.label;
        b.addEventListener('click', function () { closeMenu(); it.onClick(); });
        list.appendChild(b);
      });
    }
    function openMenu() { renderMenu(); list.classList.add('open'); gear.classList.add('on'); }
    function closeMenu() { list.classList.remove('open'); gear.classList.remove('on'); }
    gear.addEventListener('click', function (e) {
      e.stopPropagation();
      if (list.classList.contains('open')) closeMenu(); else openMenu();
    });
    // 點選單外面就收起來
    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) closeMenu(); });
    window.AFK_STORAGE = { openModal: openModal, closeModal: closeModal };

    console.log('[AFK-storage] hooks OK — 首頁設定鈕(檢查存檔大小)已啟用。');
  }

  ready(init);
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_SAVE_ENGINE:afk-storage.js]', e);
    }

    // ── [M3.3 整併區段：afk-fullsave.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-fullsave.js — 完整資料備份與還原(本機檔案·零後端)
 *
 * 解決什麼:核心 exportSave/importSave 一次只搬「一格角色」,而倉庫/寵物/收集冊/血盟
 *   是附在該格匯出檔裡的快照,匯入還要逐項 confirm。16 格角色要來回 16 次
 *   (afk-reissueid 的警語就是叫玩家每隻各匯一次)。這裡一次搬完整台的遊戲資料。
 *   方案與取捨見 docs/save-transfer.md「方案①」。
 *
 * 🚨 整包搬,不挑 key——連白名單都不要:
 *   一度寫成「只搬 lineage_idle_/fb5_/afk_/dograce_ 前綴」,已否決。任何形式的清單都要跟著
 *   上游走,作者哪天新增一個 key 我們不會知道,漏搬是**安靜失效**(玩家搬完、玩一陣子才發現
 *   東西不見,而且查不出來)。正確性論證很硬:B 變成 A 的完整複本,A 跑得動 B 就跑得動。
 *   → 匯出 localStorage 全部 key,還原時把現有的全部清掉再原樣寫回。新增功能自動涵蓋,零維護。
 *
 * 還原的安全設計(每一條都是「弄壞玩家存檔」的防線):
 *   ① 備份只用**文字建議**(確認框裡提醒「先按上面的匯出」),刻意不做「強制自動下載一份」——
 *      瀏覽器擋下載、玩家按取消、手機存到哪都偵測不到,download() 回 true 只代表「觸發了動作」,
 *      拿它當前置條件是假保證,只換來多兩個對話框。
 *      也刻意不做記憶體快照回滾:整包 localStorage 讀進 JS 是 UTF-16、體積 ×2,加上新包本身,
 *      在 iOS 上等於自找記憶體壓力。
 *   ② 寫入前只驗「這是不是我們自己產生的檔、有沒有缺角」——format / schema / keyCount /
 *      每個值都是字串,**全是本檔自己寫進去的欄位**,驗不過一個字都不寫。
 *      🚨 絕不檢查 keys 裡裝什麼(有沒有角色存檔、key 叫什麼):認得內容就是對上游存檔格式
 *      做假設,作者改個名字就會把所有合法備份檔擋在門外,而且是在玩家換裝置時才爆。
 *   ③ clear() 全清再原樣寫回(配額峰值最低);中途寫失敗立刻停手並明講要用備份檔救回來。
 *      在途的背景壓縮不會來搗亂:worker 回來時會比對 _lsGet(key) 是不是它記得的原值
 *      (js/00-data.js:136),clear 過或已被新值覆蓋都對不上 → 自己 return 不寫。
 *   ④ 寫入一律走 _lzSetStoredRaw(原值原樣直寫+bump rev 讓在途壓縮失效)。
 *      不可用 _lzSet:它先寫明文再背景壓縮,明文可能當場撐爆 5MB 配額。
 *   ⑤ 入口在首頁設定選單(afk-storage,掛在 #main-menu)→ 天然只有主選單開得到,
 *      不會發生「遊戲中還原完,記憶體裡的舊 player 又被 saveGame 寫回去」。
 *
 * 🔑 轉移碼(2026-08-01 加·子開關 fullsavecode):同一包資料改用「六碼」搬,免存檔案。
 *   A 按「產生轉移碼」→ 整包上傳到 Litterbox → 拿它回傳的六碼;B 輸入六碼 → 抓回來 → 走上面同一條還原流程。
 *   打包/驗證/寫入完全共用,轉移碼只是換一個「把那包交出去」的管道。
 *
 *   為什麼是 Litterbox(catbox.moe 的暫存版):比較過 Pixeldrain / Catbox / Uguu / Filebin /
 *   file.io / JSONBin,**只有它兩半都在瀏覽器裡通、而且 `file://` 也通**(實機驗過)。
 *     - Pixeldrain / JSONBin:要 API 金鑰 → 金鑰得放進公開 repo,等於把帳號送人
 *     - Catbox(永久版) / Uguu:上傳或下載沒有 CORS 標頭 → 瀏覽器讀不到回應,拿不到網址
 *     - Filebin:上傳可以、**下載不行**——它看 User-Agent,瀏覽器一律拿到導頁 HTML 而不是檔案
 *   詳細比較與實測數字見 docs/save-transfer.md。
 *
 *   🚨 這條路會把玩家整包資料送到第三方主機,所以:
 *     ① 面板文字要講明「暫存在網路上、24 小時後自動刪除」——這是玩家決定按不按的依據。
 *     ② 獨立子開關,關掉只剩檔案那半(它是本機、零依賴的保底,永遠不能被雲端取代)。
 *     ③ 對方掛掉/沒網路時訊息要把玩家導回檔案那半,不要只說「失敗」。
 *
 *   ⚠️ 碼是伺服器給的小寫英數六碼(如 `4wz0fn`)、**大小寫敏感**(`4WZ0FN` → 404)。
 *     跨裝置是「看著 A 的螢幕在 B 上打字」,`0`/`o`、`1`/`l` 一定有人看錯 → 輸入端自動轉小寫、
 *     去空白,找不到時明講可能是看錯了。**絕不可自動把 o 換成 0 再試一次**:那可能抓到
 *     別人的存檔並覆蓋玩家進度。沒機密性歸沒機密性,還原到別人的存檔是災難。
 *
 * 優雅降級:缺 _lzSetStoredRaw / AFK_SETTINGS 就 console.warn 後安靜停用。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) AFK_TOGGLES.register({
    id: 'fullsave', parent: 'storage', name: '完整資料備份與還原', group: '系統與其他', def: true,
    desc: '把整台裝置的遊戲資料存成一個檔案，換手機時一次搬完，也可以傳給作者查問題'
  });
  function on() { try { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('fullsave'); } catch (e) { return true; } }

  if (window.AFK_TOGGLES) AFK_TOGGLES.register({
    id: 'fullsavecode', parent: 'fullsave', name: '用轉移碼搬家', group: '系統與其他', def: true,
    desc: '用六碼把資料搬到另一台裝置；資料會暫存在網路上，24 小時後自動刪除'
  });
  function codeOn() { try { return !window.AFK_TOGGLES || AFK_TOGGLES.enabled('fullsavecode'); } catch (e) { return true; } }

  if (typeof window._lzSetStoredRaw !== 'function') {
    try { console.warn('[AFK-fullsave] 缺核心 _lzSetStoredRaw,完整資料備份與還原停用。'); } catch (e) {}
    return;
  }

  var FORMAT = 'idle-lineage-full';
  var SCHEMA = 1;

  function lsKeys() {
    var out = [];
    for (var k in localStorage) { if (Object.prototype.hasOwnProperty.call(localStorage, k)) out.push(k); }
    return out;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function stamp() {
    var d = new Date(), p = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  function isSandboxNow() {
    try { return !!(window.MOD_SANDBOX_RULES && typeof window.MOD_SANDBOX_RULES.isActive === 'function' && window.MOD_SANDBOX_RULES.isActive()); }
    catch (e) { return false; }
  }

  // 檔案裡只有三個「我們自己寫的」欄位:format(認得是不是我們的檔)、exportedAt(給玩家確認)、
  // keyCount(檔案有沒有被截斷)。keys 內容一律原封不動,不解析、不認識、不判斷（僅排除沙盒鍵避免污染正式備份）。
  function buildPack() {
    var keys = {}, n = 0;
    lsKeys().forEach(function (k) {
      if (k.indexOf('mod_sandbox_v1') === 0) return;
      var v = localStorage.getItem(k);
      if (v != null) { keys[k] = v; n++; }
    });
    return { format: FORMAT, schema: SCHEMA, exportedAt: new Date().toISOString(), keyCount: n, keys: keys };
  }

  // 🔁 與核心 exportSave(js/13:558)同一套,不要自己另立一種:showSaveFilePicker 可用就用
  //    (Chrome/Edge,含 Android → 跳出「選存到哪」),AbortError=玩家自己取消、不算失敗,
  //    其他錯或不支援(iOS Safari / Firefox)才退回 <a download>。
  //    ⚠️ 少了這段兩個匯出的手感就不一致——玩家實測:核心那顆會跳選擇位置,我們這顆直接下載。
  //    讓玩家自己挑位置順便繞開「Android 存到下載資料夾變 0 byte」的情形。
  function download(text, fname) {
    if (typeof window.showSaveFilePicker === 'function') {
      return window.showSaveFilePicker({
        suggestedName: fname,
        types: [{ description: '備份檔', accept: { 'application/json': ['.json'] } }]
      }).then(function (handle) {
        return handle.createWritable().then(function (w) {
          return w.write(text).then(function () { return w.close(); }).then(function () { return 'saved'; });
        });
      }).catch(function (e) {
        if (e && e.name === 'AbortError') return 'cancel';   // 玩家自己按取消,不是失敗
        return downloadFallback(text, fname);                // 其他錯(權限/沙箱)→ 照舊下載
      });
    }
    return Promise.resolve(downloadFallback(text, fname));
  }
  function downloadFallback(text, fname) {
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = fname;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      return 'saved';
    } catch (e) { return 'fail'; }
  }

  function doExport() {
    if (isSandboxNow()) { note('⚠ 魔改沙盒進行中，請先退出沙盒再匯出正式備份。', true); return Promise.resolve(null); }
    var fname = 'idle-lineage-backup-' + stamp() + '.json';
    var text;
    try { text = JSON.stringify(buildPack()); }
    catch (e) { note('❌ 打包失敗：' + (e && e.message || e), true); return Promise.resolve(null); }
    return download(text, fname).then(function (r) {
      if (r === 'cancel') return null;
      if (r !== 'saved') { note('❌ 存檔失敗（瀏覽器可能擋住了下載）。', true); return null; }
      return { fname: fname };
    });
  }

  // ── 轉移碼(同一包資料,換一個交出去的管道) ────────────────────
  var LB_UPLOAD = 'https://litterbox.catbox.moe/resources/internals/api.php';
  var LB_FILE   = 'https://litter.catbox.moe/';
  var LB_EXPIRY = '24h';        // 1h/12h/24h/72h。選 24h:玩家常常上傳完跑去做別的事,1 小時真的會過期
  var CODE_RE   = /^[a-z0-9]{6}$/;

  // 回傳的是 https://litter.catbox.moe/4wz0fn.json → 取出中間那六碼
  function codeFromUrl(url) {
    var m = String(url || '').trim().match(/([a-z0-9]{6})\.json\s*$/i);
    return m ? m[1].toLowerCase() : '';
  }
  // 玩家可能打成大寫、前後帶空白;整串網址貼進來也一併吃掉(不寫在提示裡,但別讓他走進死路)
  function normalizeCode(s) {
    var t = String(s || '').trim().toLowerCase();
    if (t.indexOf('/') >= 0) t = t.slice(t.lastIndexOf('/') + 1);
    return t.replace(/\.json$/, '').trim();
  }

  function uploadPack() {
    var text;
    try { text = JSON.stringify(buildPack()); }
    catch (e) { return Promise.reject(new Error('打包失敗：' + (e && e.message || e))); }
    var fd = new FormData();
    fd.append('reqtype', 'fileupload');
    fd.append('time', LB_EXPIRY);
    fd.append('fileToUpload', new Blob([text], { type: 'application/json' }), 'save.json');
    return fetch(LB_UPLOAD, { method: 'POST', body: fd }).then(function (r) {
      if (!r.ok) throw new Error('上傳失敗（' + r.status + '）');
      return r.text();
    }).then(function (url) {
      var code = codeFromUrl(url);
      if (!code) throw new Error('上傳結果看不懂');
      return code;
    });
  }

  function downloadByCode(code) {
    return fetch(LB_FILE + code + '.json', { cache: 'no-store' }).then(function (r) {
      if (r.status === 404) throw new Error('NOTFOUND');
      if (!r.ok) throw new Error('讀取失敗（' + r.status + '）');
      return r.text();
    });
  }

  // ── 還原 ───────────────────────────────────────────────────
  // 只驗「是不是我們自己產生的檔、完不完整」——format / schema / keyCount 全是本檔自己寫進去的欄位。
  // 🚨 絕不檢查 keys 裡面裝什麼(有沒有角色存檔、key 叫什麼名字):那是對上游存檔格式的假設,
  //    作者哪天改名,所有合法備份檔都會被拒收,而且是在玩家換裝置時才炸。
  function validate(text) {
    var d;
    try { d = JSON.parse(text); } catch (e) { d = null; }
    // 空檔也走這條(Android 下載到「下載」資料夾有變成 0 byte 的情形)→ 訊息要涵蓋,不然玩家只會以為自己選錯檔
    if (!d || typeof d !== 'object' || d.format !== FORMAT) return { ok: false, err: '這不是備份檔，或檔案是空的。請選你用「📤 匯出備份」存出來的檔案。' };
    if (!(d.schema <= SCHEMA)) return { ok: false, err: '這個備份檔是比較新的版本存的，請先更新遊戲再還原。' };
    var keys = d.keys;
    if (!keys || typeof keys !== 'object' || Array.isArray(keys)) return { ok: false, err: '備份檔不完整，請重新匯出一份。' };
    var names = Object.keys(keys);
    if (!names.length || (d.keyCount != null && d.keyCount !== names.length)) return { ok: false, err: '備份檔不完整，請重新匯出一份。' };
    for (var i = 0; i < names.length; i++) if (typeof keys[names[i]] !== 'string') return { ok: false, err: '備份檔不完整，請重新匯出一份。' };
    return { ok: true, pack: d };
  }

  // 實際寫入:整個清空再原樣寫回。僅允許對確定走 _lzGet()／_lzGetStrict() 解壓之四類主存檔鍵精準白名單壓縮為 LZ1:，
  // 完整錨定槽位與合法後綴，嚴格排除 _lock 等明文鍵與任何設定鍵，並於清空前檢查交易鎖與建立完整快照，
  // 任一鍵最終寫入失敗共用緊配額反壓重試引擎完整回滾原裝置資料。
  var RESTORE_LZ_WHITELIST = /^(?:lineage_idle_save_\d+(?:_classic)?(?:_test)?(?:_bak)?$|lineage_idle_warehouse(?:_classic)?(?:_test)?$|fb5_pet_roster(?:_classic)?(?:_test)?(?:_bak|_rm)?$|fb5_clan_state_v1(?:_classic)?(?:_test)?$)/;
  function _isRestoreLzWhitelisted(k) {
    return typeof k === 'string' && RESTORE_LZ_WHITELIST.test(k);
  }
  function _compressIfNeededForRestore(k, v, minLen) {
    var floorLen = minLen != null ? minLen : 4096;
    if (!_isRestoreLzWhitelisted(k)) return null;
    if (typeof v !== 'string' || v.length <= floorLen || v.indexOf('LZ1:') === 0) return null;
    if (typeof LZString === 'undefined' || !LZString || typeof LZString.compressToUTF16 !== 'function') return null;
    try {
      var packed = 'LZ1:' + LZString.compressToUTF16(v);
      if (packed.length < v.length) return packed;
    } catch (e) {}
    return null;
  }
  function _decodeStoredValueForVerify(stored) {
    if (typeof stored !== 'string') return null;
    if (stored.indexOf('LZ1:') === 0) {
      if (typeof LZString === 'undefined' || !LZString || typeof LZString.decompressFromUTF16 !== 'function') return null;
      try { return LZString.decompressFromUTF16(stored.slice(4)); } catch (e) { return null; }
    }
    return stored;
  }
  function _canWriteStorageNowForRestore() {
    try {
      if (typeof _itemTransaction !== 'undefined' && _itemTransaction) return { ok: false, err: '目前有道具或存檔交易進行中，請稍候再還原。' };
      if (typeof _itemTransactionStorageBlocked !== 'undefined' && _itemTransactionStorageBlocked) return { ok: false, err: '儲存寫入保護已鎖定，請重新整理確認存檔狀態後再還原。' };
      if (typeof _itemCanWriteStorage === 'function' && !_itemCanWriteStorage()) return { ok: false, err: '目前無法安全寫入儲存空間，已中止還原以保護既有資料。' };
    } catch (e) {}
    return { ok: true };
  }
  function _snapshotLocalStorage() {
    var prevKeys = [];
    var prevMap = Object.create(null);
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var pk = localStorage.key(i);
        if (pk != null) {
          prevKeys.push(pk);
          prevMap[pk] = localStorage.getItem(pk);
        }
      }
      return { ok: true, keys: prevKeys, map: prevMap };
    } catch (e) {
      return { ok: false, keys: prevKeys, map: prevMap, err: e && e.message || String(e) };
    }
  }
  // 正向還原與失敗回滾共用同一套抗緊配額寫入引擎（白名單壓縮＋已寫白名單大鍵反向壓縮重試＋逐鍵一致性驗證）
  function _writeKeysWithQuotaRetry(names, valueMap, verifyContent) {
    var writtenPlainWhitelist = [];
    var writtenCount = 0;
    for (var i = 0; i < names.length; i++) {
      var k = names[i], val = valueMap[k], okw = false;
      if (typeof val !== 'string') continue;
      var packedVal = _compressIfNeededForRestore(k, val, 4096);
      var candVal = packedVal || val;
      try { okw = _lzSetStoredRaw(k, candVal) !== false; } catch (e) { okw = false; }
      if (!okw && !packedVal && _isRestoreLzWhitelisted(k)) {
        var forcedPack = _compressIfNeededForRestore(k, val, 256);
        if (forcedPack) {
          packedVal = forcedPack;
          candVal = forcedPack;
          try { okw = _lzSetStoredRaw(k, candVal) !== false; } catch (e2) { okw = false; }
        }
      }
      if (!okw && writtenPlainWhitelist.length) {
        var freed = false;
        for (var wi = writtenPlainWhitelist.length - 1; wi >= 0; wi--) {
          var wk = writtenPlainWhitelist[wi];
          var wPack = _compressIfNeededForRestore(wk, valueMap[wk], 256);
          if (wPack) {
            try {
              if (_lzSetStoredRaw(wk, wPack) !== false) {
                writtenPlainWhitelist.splice(wi, 1);
                freed = true;
              }
            } catch (e3) {}
          }
        }
        if (freed) {
          try { okw = _lzSetStoredRaw(k, candVal) !== false; } catch (e4) { okw = false; }
        }
      }
      if (!okw) {
        return { ok: false, done: writtenCount, failedKey: k };
      }
      if (verifyContent) {
        try {
          var got = localStorage.getItem(k);
          if (got == null) return { ok: false, done: writtenCount, failedKey: k };
          if (_isRestoreLzWhitelisted(k)) {
            if (_decodeStoredValueForVerify(got) !== _decodeStoredValueForVerify(val)) {
              return { ok: false, done: writtenCount, failedKey: k };
            }
          } else if (got !== val) {
            return { ok: false, done: writtenCount, failedKey: k };
          }
        } catch (e5) {
          return { ok: false, done: writtenCount, failedKey: k };
        }
      }
      writtenCount++;
      if (!packedVal && _isRestoreLzWhitelisted(k) && val.indexOf('LZ1:') !== 0 && val.length > 256) {
        writtenPlainWhitelist.push(k);
      }
    }
    return { ok: true, done: writtenCount };
  }
  function _rollbackLocalStorage(snap) {
    if (!snap || !snap.ok) return { ok: false, restored: 0, total: 0 };
    try { localStorage.clear(); } catch (e) { return { ok: false, restored: 0, total: snap.keys.length }; }
    var res = _writeKeysWithQuotaRetry(snap.keys, snap.map, true);
    return { ok: res.ok && res.done === snap.keys.length, restored: res.done, total: snap.keys.length };
  }
  function applyPack(pack) {
    var canW = _canWriteStorageNowForRestore();
    if (!canW.ok) {
      return { ok: false, done: 0, rolledBack: true, err: canW.err };
    }
    var names = Object.keys(pack.keys);
    var prevSnap = _snapshotLocalStorage();
    if (!prevSnap.ok) {
      return { ok: false, done: 0, rolledBack: true, err: '備份原資料快照失敗：' + prevSnap.err };
    }
    try { localStorage.clear(); }
    catch (e) { return { ok: false, done: 0, rolledBack: true, err: '清除舊資料時失敗：' + (e && e.message || e) }; }
    var wr = _writeKeysWithQuotaRetry(names, pack.keys, false);
    if (!wr.ok) {
      var rb = _rollbackLocalStorage(prevSnap);
      return {
        ok: false,
        done: wr.done,
        err: '儲存空間不足或寫入被拒',
        rolledBack: rb.ok,
        rollbackDetail: rb,
        rescueSnapshot: rb.ok ? null : prevSnap.map
      };
    }
    return { ok: true, done: wr.done };
  }

  function checkFullRestoreWriterGate() {
    try {
      var rt = typeof window !== 'undefined' ? (window.MOD_RUNTIME || window.MOD_WRITER_LOCK) : null;
      if (rt && typeof rt.canWriteNow === 'function') {
        var r = rt.canWriteNow();
        if (r && !r.ok) return { ok: false, msg: r.message || '目前為唯讀分頁，請關閉其他遊戲分頁後再還原。' };
      }
    } catch (e) {}
    return { ok: true };
  }

  function startRestore() {
    if (isSandboxNow()) { note('⚠ 魔改沙盒進行中，請先退出沙盒再還原備份。', true); return; }
    var wg = checkFullRestoreWriterGate();
    if (!wg.ok) { note('⚠ ' + wg.msg, true); return; }
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = function () {
      var f = input.files && input.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onerror = function () { note('❌ 讀取檔案失敗。', true); };
      reader.onload = function () {
        var v = validate(String(reader.result || ''));
        if (!v.ok) { note('❌ ' + v.err, true); return; }
        confirmAndApply(v);
      };
      reader.readAsText(f);
    };
    input.click();
  }

  function confirmAndApply(v) {
    var pack = v.pack, when = pack.exportedAt || '?';
    try { when = new Date(pack.exportedAt).toLocaleString('zh-TW'); } catch (e) {}
    // 「先關掉其他分頁」不是客套話:還原同一個角色的舊備份時,核心的 _roleSaveAllowed(js/13:426)
    // 因為角色指紋一樣而放行,開著的分頁每 5 秒就把還原的內容蓋回去,而且畫面照樣顯示還原成功。
    // ⚠️ AFK_UI.confirm 會把 message 先 esc() 再把 \n 換成 <br>(afk-ui.js) → 塞 HTML 標籤會被當文字印出來,
    //    要條列只能用純文字編號。
    ask('備份檔：' + when + '\n\n1. 請確認已關閉其他遊戲分頁。\n2. 這台裝置原本的紀錄將被覆蓋。',
      function () { runApply(pack); });
  }

  function runApply(pack) {
    if (isSandboxNow()) { note('⚠ 魔改沙盒進行中，請先退出沙盒再還原備份。', true); return; }
    var wg = checkFullRestoreWriterGate();
    if (!wg.ok) { note('⚠ ' + wg.msg, true); return; }
    var canW = _canWriteStorageNowForRestore();
    if (!canW.ok) { note('⚠ ' + canW.err, true); return; }
    note('還原中…請不要關掉頁面。');
    try { if (typeof stopGameTimers === 'function') stopGameTimers(); } catch (e) {}
    if (typeof window !== 'undefined') window.__l1SuppressCloseFlush = true;
    var r = applyPack(pack);
    if (!r.ok) {
      if (r.rolledBack) {
        if (typeof window !== 'undefined') window.__l1SuppressCloseFlush = false;
        try { if (typeof startGameTimers === 'function') startGameTimers(); } catch (e) {}
        note('❌ 還原沒有完成（' + r.err + '）。已自動復原這台裝置原本的資料，原紀錄未受損；建議改用空間較充裕的裝置再匯入。', true);
      } else {
        // 回滾失敗時嚴禁重啟計時器或自動覆寫，保留記憶體救援快照供匯出搶救
        if (typeof window !== 'undefined') {
          window.__l1SuppressCloseFlush = true;
          if (r.rescueSnapshot) window.__l1RestoreRescueSnapshot = r.rescueSnapshot;
        }
        note('❌ 還原沒有完成（' + r.err + '），且自動復原未完全成功。已暫停自動存檔避免覆寫，請重新匯入備份檔或切換空間較充裕的裝置。', true);
      }
      return;
    }
    note('✅ 已還原，重新載入中…');
    setTimeout(function () { try { location.reload(); } catch (e) {} }, 900);
  }

  function ask(message, onOk) {
    if (window.AFK_UI && AFK_UI.confirm) {
      AFK_UI.confirm({ title: '⚠️ 還原完整資料備份', message: message, align: 'left', okText: '我了解，繼續', cancelText: '取消', danger: true, onOk: onOk });
    } else if (window.confirm(message)) { onOk(); }
  }

  // ── 面板 ───────────────────────────────────────────────────
  var _layer = null;
  function note(html, bad) {
    var el = document.getElementById('m-fsv-note');
    if (!el) return;
    el.className = bad ? 'fsv-note fsv-bad' : 'fsv-note';
    el.innerHTML = esc(html).replace(/\n/g, '<br>');
  }
  // 文案只留玩家用得到的:容量、項目數、內部名詞對他們沒有任何幫助,寫了只會讓人不看。
  function renderBody() {
    // 玩家最常見的「存檔不見了」是清快取／換手機／瀏覽器自己回收資料——這句是叫他現在就去按匯出，不是純提醒
    return '<div class="fsv-warn">進度只存在這台裝置的瀏覽器裡，清除瀏覽器資料或換手機就會不見，記得定期匯出備份留一份。</div>'
      + '<div class="fsv-desc">把全部角色的進度存成一個檔案，換手機時一次搬完，也可以傳給作者查問題。</div>'
      + '<div class="fsv-btns">'
      + '<button id="m-fsv-exp" class="fsv-b fsv-go">📤 匯出備份</button>'
      + '<button id="m-fsv-imp" class="fsv-b fsv-danger">📥 還原備份</button>'
      + '</div>'
      + (codeOn() ? ('<div class="fsv-sep">或用轉移碼，不存檔案</div>'
        + '<div class="fsv-desc">在這台按「產生轉移碼」，到另一台輸入那六碼就搬過去了；資料暫存在網路上，24 小時後自動刪除。</div>'
        + '<div class="fsv-btns">'
        + '<button id="m-fsv-gen" class="fsv-b fsv-go">🔑 產生轉移碼</button>'
        + '<div id="m-fsv-codebox" class="fsv-codebox"><span id="m-fsv-code" class="fsv-code"></span>'
        + '<button id="m-fsv-copy" class="fsv-b fsv-mini">📋 複製</button></div>'
        + '<div class="fsv-row"><input id="m-fsv-in" class="fsv-input" maxlength="64" autocomplete="off" '
        + 'autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="輸入六碼">'
        + '<button id="m-fsv-use" class="fsv-b fsv-danger fsv-mini">搬過來</button></div>'
        + '</div>') : '')
      + '<div id="m-fsv-note" class="fsv-note"></div>';
  }

  // 產生轉移碼:上傳整包 → 顯示六碼 + 複製鈕
  // fetch 直接拋 TypeError＝連線根本沒建立(不是伺服器回錯)。最常見的是 DNS 過濾/廣告封鎖把
  //   catbox 整個域名擋掉 —— 那時瀏覽器只給一句 "Failed to fetch",玩家不會聯想到是自己開的 DNS
  //   (2026-08-05 玩家實測 AdGuard DNS 會擋,關掉就通)。
  function netErrMsg(e) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return '沒有網路連線。';
    if (e instanceof TypeError) return '連不上轉移服務，你的 DNS 或廣告封鎖可能把它擋掉了。';
    return null;
  }

  function doGenerate() {
    var btn = document.getElementById('m-fsv-gen');
    if (btn) { btn.disabled = true; btn.textContent = '上傳中…'; }
    note('上傳中…請不要關掉頁面。');
    uploadPack().then(function (code) {
      var box = document.getElementById('m-fsv-codebox'), el = document.getElementById('m-fsv-code');
      if (el) el.textContent = code;
      if (box) box.classList.add('show');
      note('✅ 到另一台裝置輸入這六碼就搬過去了（24 小時內有效）。');
    }).catch(function (e) {
      // 丟出來的 Error 自己就寫清楚是哪一步壞了(上傳失敗（500）/打包失敗：…)→ 直接用,不要再包一層
      note('❌ ' + (netErrMsg(e) || ((e && e.message || '產生轉移碼失敗') + '。'))
        + '\n可以改用上面的「匯出備份」存成檔案再自己傳過去。', true);
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = '🔑 產生轉移碼'; }
    });
  }

  // 輸入轉移碼:抓回來 → 走與檔案還原完全相同的驗證與確認流程
  function doUseCode() {
    var input = document.getElementById('m-fsv-in');
    var code = normalizeCode(input && input.value);
    if (!CODE_RE.test(code)) { note('❌ 請輸入六碼（英文小寫或數字）。', true); return; }
    var btn = document.getElementById('m-fsv-use');
    if (btn) btn.disabled = true;
    note('讀取中…');
    downloadByCode(code).then(function (text) {
      var v = validate(text);
      if (!v.ok) { note('❌ ' + v.err, true); return; }
      note('');
      confirmAndApply(v);
    }).catch(function (e) {
      // 🚨 只講「可能看錯」,不要自己拿相近字元重試——那可能抓到別人的存檔並覆蓋玩家進度
      if (e && e.message === 'NOTFOUND') note('❌ 找不到這組轉移碼。可能是打錯了（注意 0 和 o、1 和 l），或是已經超過 24 小時。', true);
      else note('❌ ' + (netErrMsg(e) || ((e && e.message || '讀取失敗') + '。'))
        + '\n可以改請對方用「匯出備份」存成檔案傳給你。', true);
    }).then(function () { if (btn) btn.disabled = false; });
  }
  function openModal() {
    if (!on()) return;
    buildModal();
    if (_layer) return;
    var m = document.getElementById('m-fsv-modal'); if (!m) return;
    document.getElementById('m-fsv-body').innerHTML = renderBody();
    if (isSandboxNow()) {
      note('⚠ 魔改沙盒進行中，請先退出沙盒再進行備份或還原。', true);
      ['m-fsv-exp', 'm-fsv-imp', 'm-fsv-gen', 'm-fsv-use'].forEach(function (bid) {
        var el = document.getElementById(bid);
        if (el) el.disabled = true;
      });
    }
    var e1 = document.getElementById('m-fsv-exp');
    if (e1) e1.addEventListener('click', function () {
      doExport().then(function (b) { if (b) note('✅ 已匯出：' + b.fname); });
    });
    var e2 = document.getElementById('m-fsv-imp');
    if (e2) e2.addEventListener('click', startRestore);
    var e3 = document.getElementById('m-fsv-gen');
    if (e3) e3.addEventListener('click', doGenerate);
    var e4 = document.getElementById('m-fsv-copy');
    if (e4) e4.addEventListener('click', function () {
      var t = (document.getElementById('m-fsv-code') || {}).textContent || '';
      if (!t) return;
      var done = function () { note('✅ 已複製轉移碼 ' + t + '。'); };
      // navigator.clipboard 在 file:// 與部分手機瀏覽器不存在/被擋 → 退回選取整段讓玩家自己複製
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(done).catch(function () { selectCode(); });
      } else selectCode();
    });
    var e5 = document.getElementById('m-fsv-use');
    if (e5) e5.addEventListener('click', doUseCode);
    var e6 = document.getElementById('m-fsv-in');
    if (e6) e6.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') doUseCode(); });
    m.classList.add('open');
    _layer = window.AFK_UI ? AFK_UI.openLayer(hideModal) : null;
  }
  // 複製 API 不能用時的保底:把六碼選起來,玩家長按/Ctrl+C 就能自己複製
  function selectCode() {
    var el = document.getElementById('m-fsv-code');
    if (!el) return;
    try {
      var r = document.createRange(); r.selectNodeContents(el);
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      note('請長按（或按 Ctrl+C）複製選取的六碼。');
    } catch (e) { note('請手動抄下上面的六碼。'); }
  }
  function hideModal() { var m = document.getElementById('m-fsv-modal'); if (m) m.classList.remove('open'); _layer = null; }
  function closeModal() { if (_layer && window.AFK_UI) AFK_UI.closeLayer(_layer); else hideModal(); }

  function buildModal() {
    injectCSS();
    if (document.getElementById('m-fsv-modal')) return;
    var modal = document.createElement('div');
    modal.id = 'm-fsv-modal';
    modal.innerHTML = '<div id="m-fsv-card">'
      + '<div id="m-fsv-head"><span id="m-fsv-title">💾 完整資料備份與還原</span><button id="m-fsv-close" title="關閉">✕</button></div>'
      + '<div id="m-fsv-body"></div></div>';
    document.body.appendChild(modal);
    document.getElementById('m-fsv-close').addEventListener('click', closeModal);
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
  }

  // Tailwind 是預建置的(動態拼沒出現過的 class 會安靜失效)→ 一律用自己的具名 class
  function injectCSS() {
    if (document.getElementById('m-fsv-style')) return;
    var s = document.createElement('style'); s.id = 'm-fsv-style';
    s.textContent = [
      '#m-fsv-modal{display:none;position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:1000;background:rgba(2,6,23,.82);align-items:flex-start;justify-content:center;padding:24px 12px;font-family:system-ui,"Segoe UI",sans-serif;}',
      '#m-fsv-modal.open{display:flex;}',
      '#m-fsv-card{background:#0f172a;border:1px solid #334155;border-radius:12px;max-width:520px;width:100%;max-height:86vh;display:flex;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.6);}',
      '#m-fsv-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid #334155;}',
      '#m-fsv-title{color:#fcd34d;font-weight:700;}',
      '#m-fsv-close{color:#94a3b8;background:none;border:0;font-size:18px;cursor:pointer;padding:2px 6px;}',
      '#m-fsv-body{padding:14px;overflow:auto;color:#e2e8f0;font-size:13px;line-height:1.7;}',
      '.fsv-sum{margin-bottom:6px;}',
      '.fsv-desc{color:#94a3b8;font-size:12px;margin-bottom:12px;}',
      '.fsv-btns{display:flex;flex-direction:column;gap:8px;}',
      '.fsv-b{border-radius:8px;padding:10px 12px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit;border:1px solid transparent;}',
      '.fsv-go{background:#0e7490;border-color:#0891b2;color:#cffafe;}',
      '.fsv-go:hover{background:#0891b2;}',
      '.fsv-danger{background:#7f1d1d;border-color:#b91c1c;color:#fecaca;}',
      '.fsv-danger:hover{background:#991b1b;}',
      '.fsv-sep{margin:16px 0 8px;padding-top:12px;border-top:1px solid #334155;color:#94a3b8;font-size:12px;}',
      '.fsv-mini{padding:8px 12px;font-size:13px;flex:0 0 auto;}',
      '.fsv-row{display:flex;gap:8px;}',
      // 六碼是「看著另一台螢幕打字」用的 → 等寬字＋拉開字距，讓 0/o、1/l 分得出來
      '.fsv-input{flex:1 1 auto;min-width:0;background:#020617;border:1px solid #475569;border-radius:8px;color:#e2e8f0;padding:10px 12px;font-size:18px;font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;letter-spacing:.18em;text-align:center;}',
      '.fsv-input:focus{outline:none;border-color:#0891b2;}',
      '.fsv-codebox{display:none;align-items:center;gap:10px;justify-content:center;background:#020617;border:1px solid #475569;border-radius:8px;padding:10px;}',
      '.fsv-codebox.show{display:flex;}',
      '.fsv-code{font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:.22em;color:#fcd34d;user-select:all;}',
      '.fsv-note{margin-top:10px;font-size:12.5px;color:#a7f3d0;min-height:1em;}',
      '.fsv-note.fsv-bad{color:#fca5a5;}',
      '.fsv-warn{margin:0 0 12px;padding:8px 10px;border:1px solid #78350f;background:rgba(120,53,15,.28);border-radius:8px;color:#fcd34d;font-size:12px;}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  function init() {
    window.AFK_SETTINGS = window.AFK_SETTINGS || { _items: [], add: function (it) { this._items.push(it); } };
    AFK_SETTINGS.add({ label: '💾 完整資料備份與還原', onClick: openModal });
    try { console.log('[AFK-fullsave] hooks OK'); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_SAVE_ENGINE:afk-fullsave.js]', e);
    }

    // ── [M3.3 整併區段：afk-quotawarn.js] ─────────────────────────────────────
    try {
/* ============================================================================
 * afk-quotawarn.js — 存檔空間快滿時在首頁顯示警告(防玩家角色/倉庫默默消失)
 *
 * 背景:瀏覽器給每個網站的 localStorage 只有約 5MB。上游改版持續新增儲存項目
 * (收集冊/戰鬥暫存/離線收益…),加上加掛版把存檔位開到 16 格,重度玩家可能把
 * 配額用滿——滿了之後 setItem 會失敗,輕則進度存不進去,重則角色/倉庫資料
 * 消失(已有玩家中獎)。核心存檔失敗時只在 console 警告,玩家根本看不到。
 *
 * 本外掛在「首頁」檢查 localStorage 用量,超過 80% 就在選單頂端放一張紅色
 * 警告卡,用白話請玩家刪掉不玩的角色釋放空間。只在首頁顯示(選角/遊戲中不打
 * 擾);每次回到首頁重新計算,降到門檻以下自動消失。全程唯讀,不動任何存檔。
 *
 * 用量估算與「⚙ 設定 → 檢查存檔大小」(afk-storage)同一套:Σ(key+value 字元數)
 * ÷ 5MiB 字元。配額實際因瀏覽器而異,故文案寫「約」。
 *
 * 掛接:在 index.html 的 </body> 前 <script src="afk-quotawarn.js">。
 * ========================================================================== */
(function () {
  'use strict';

  if (window.AFK_TOGGLES) {
    AFK_TOGGLES.register({
      id: 'quotawarn', name: '存檔空間警告', group: '系統與其他', def: true,
      desc: '存檔空間快滿時在首頁提醒，避免爆滿害角色或倉庫消失'
    });
    if (!AFK_TOGGLES.enabled('quotawarn')) return;
  }

  var WARN_PCT = 80;                 // 超過這個百分比才警告
  var CAP_CHARS = 5 * 1024 * 1024;   // 配額參考上限(與 afk-storage 檢查存檔大小同一套;實測此引擎約 520 萬字元)

  function usagePct() {
    var total = 0;
    try {
      for (var k in localStorage) {
        if (!Object.prototype.hasOwnProperty.call(localStorage, k)) continue;
        var v = null;
        try { v = localStorage.getItem(k); } catch (e) {}
        total += k.length + (v ? v.length : 0);
      }
    } catch (e) { return 0; }
    return total / CAP_CHARS * 100;
  }

  function ensureBanner(pct) {
    var menu = document.getElementById('main-menu');
    if (!menu) return;
    var el = document.getElementById('afk-quotawarn');
    if (pct < WARN_PCT) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'afk-quotawarn';
      el.style.cssText = 'width:100%;max-width:18rem;margin:0 auto 10px;padding:10px 12px;box-sizing:border-box;'
        + 'background:#450a0a;border:2px solid #dc2626;border-radius:10px;color:#fecaca;'
        + 'font-size:13px;line-height:1.7;text-align:left;';
      menu.insertBefore(el, menu.firstChild);
    }
    el.innerHTML = '<div style="font-weight:700;font-size:14px;color:#fca5a5;margin-bottom:4px;">⚠️ 存檔空間快滿了（已用約 ' + Math.round(pct) + '%）</div>'
      + '空間滿了之後新進度會存不進去。可至「系統設定 → 檢查存檔大小」確認，並到「<b>進階相容開關</b>」開啟「<b>存檔即時同步壓縮</b>」減少空間占用；若仍不足請先匯出並清理不玩的角色。';
  }

  // 只在首頁可見時計算(全掃 localStorage 有成本);每次「回到首頁」重算一次
  var _wasVisible = false;
  function tick() {
    var menu = document.getElementById('main-menu');
    var visible = !!menu && !menu.classList.contains('hidden');
    if (visible && !_wasVisible) ensureBanner(usagePct());
    _wasVisible = visible;
  }
  tick();
  setInterval(function () { if (!document.hidden) tick(); }, 1000);   // 背景分頁看不到首頁,跳過

  console.log('[AFK-quotawarn] hooks OK — 存檔空間超過 ' + WARN_PCT + '% 時首頁會顯示警告。');
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_SAVE_ENGINE:afk-quotawarn.js]', e);
    }

    // ── [M3.3 整併區段：afk-reissueid.js] ─────────────────────────────────────
    try {
/* ==========================================================================
 * afk-reissueid.js — 換發身分證(重新發放所有角色的身分碼 enSeed)
 *
 * 解決什麼:
 *   核心以 player.enSeed 當「唯一角色識別」。用匯出/匯入複製角色會讓多格共用同一組
 *   enSeed,在遊戲眼中就是同一個人 → 寵物歸屬(js/22 'char:'+enSeed)、血盟成員記錄
 *   (js/25 clanRoleId)、傭兵換角判定(js/06 purgeReplacedAllies)全部互相打架。
 *   上游因此在 importSave(js/13:517-528)加了重複身分掃描,撞號一律擋下不給匯入。
 *
 *   本外掛把「現行所有存檔位」各換一組全新身分碼,於是:
 *     ① 各格身分獨立 → 寵物/血盟/傭兵不再互相干擾
 *     ② 手上的舊備份檔(帶舊碼)全部變成「陌生人」→ 可以直接匯入當成不同角色
 *
 * 為什麼全部換而不是只換撞號的:
 *   只換撞號的話,沒被換到的那格仍持有舊碼 → 匯入同一份舊備份還是會撞。全換才能讓
 *   所有舊備份一律成為陌生人,這正是玩家要的「同一份存檔匯入成不同人」。
 *
 * 🚨 安全前提(缺一不可,程式內都有檔):
 *   - 只在「主選單/未載入角色」時可用。已載入角色時記憶體 player 仍是舊碼,磁碟換新後
 *     _roleFingerprint 對不上 → _roleSaveAllowed() 恆 false → 該格從此靜默存不進去(死鎖)。
 *   - 全程直接讀寫 localStorage,不呼叫任何原作寫檔函式(saveGame/petRosterSave/…)。
 *   - 逐 key 驗證寫入成功,任何一步失敗立刻中止並回報,不做「寫一半」。
 *
 * 連帶資料一起改(不改的話換完更亂):
 *   存檔      p.enSeed / p._roleEpoch / p.mercPrefs / p.mercLedgerOutbox
 *   傭兵      p.allies[] 全部解除(換發後身分獨立·舊招募快照沒意義;順帶解開「來源角色卡在受僱身份出不來」的死結——
 *             撞號時刪僱主也解不掉·見 js/06 受僱鎖)。清前結算經驗+記住喝水/技能設定,重新招募即還原
 *   僱傭登記  fb5_mercenary_employment_v1_*(受僱鎖唯一資料源)整批清除
 *   寵物名冊  outOwner 'char:<舊碼>' → 新碼(靠 outSlot 決定歸屬;判不出來就收回,見下)
 *   血盟      members[<舊碼>] 與 modes[].leaderId → 新碼
 *   傭兵帳本  fb5_merc_exp_ledger 內 {slot,enSeed} 的 enSeed → 新碼(待領經驗才不會失效)
 *   離線暫存  lineage_idle_offline_v1_{checkpoint,claim,catchup}_<碼> 整把改名到新碼(js/27)
 *
 * 優雅降級:核心函式/常數缺任何一個就安靜停用,不影響遊戲。
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('reissueid')) return;

  // 核心常數優先取用(別自己寫死,上游改了才不會默默對不上);取不到才用已知預設值兜底
  function core(name, fallback) { try { return eval(name); } catch (e) { return fallback; } }   // eslint-disable-line no-eval
  var SAVE_PREFIX = 'lineage_idle_save_';
  var PET_ROSTER = core('PET_ROSTER_KEY', 'fb5_pet_roster');
  var CLAN_KEY = core('CLAN_STATE_KEY', 'fb5_clan_state_v1');
  var MERC_KEY = core('MERC_LEDGER_KEY', 'fb5_merc_exp_ledger');
  var EMP_BASE = core('MERC_EMPLOYMENT_KEY_BASE', 'fb5_mercenary_employment_v1_');   // 僱傭登記前綴(js/06;受僱鎖唯一資料源,傭兵全解後要一併清)
  // 傭兵可記憶的喝水＋技能設定欄位(比照 js/06 MERC_PREF_FIELDS):解除前存進 mercPrefs,重新招募即還原。
  //   ⚠️ 本地變數名不能與 core() 要 eval 的全域名同字(否則直接 eval 會抓到本地那顆尚未賦值的 var → undefined),故改叫 KEYS。
  var MERC_PREF_KEYS = core('MERC_PREF_FIELDS', ['_atkSkill', '_healSkill', '_convertSkill', '_healHpPct', '_potHpPct', '_hpSkillPct', '_castMpPct', '_hpSafePct']);
  var REISSUE_LOG_KEY = 'afk_reissue_log';    // 換發對照表(舊碼→新碼),很小,留著方便事後查帳
  // 上游離線收益的三把暫存鍵。前綴與組法必須與 js/27 的 OFFLINE_STORE_PREFIX / _offlineStoreKey 一致
  //   (那兩者是 IIFE 內的區域宣告,外部取不到,只能照抄;上游改了這裡就搬不到,但只是留孤兒不會弄壞收益)。
  var OFFLINE_PREFIX = 'lineage_idle_offline_v1_';
  var OFFLINE_KINDS = ['checkpoint', 'claim', 'catchup'];
  function offlineKey(kind, seed) { return OFFLINE_PREFIX + kind + '_' + encodeURIComponent(String(seed)); }
  // 🐉 安塔瑞斯「每日通關」自 v3.8.34 起改成逐參與者記錄,key 以身分(enSeed)組成——換發後對不上就等於當天可再通關一次。
  //   前綴取核心常數(取不到才用已知值);identity 組法必須與 js/05 antharasRoleRef 一致。
  var ANT_DAY_BASE = core('ANTHARAS_ROLE_DAY_KEY', 'fb5_antharas_role_clear_day_v2_');
  function antDayKey(classic, identity) { return ANT_DAY_BASE + (classic ? 'classic_' : 'normal_') + encodeURIComponent(identity); }
  var CONFIRM_PHRASE = '換發身分證';          // 執行前要玩家手動打進去(擋手滑;同上游刪角要打角色名)

  function slotMax() { return (typeof SAVE_SLOT_MAX !== 'undefined') ? SAVE_SLOT_MAX : 16; }

  // 舊檔沒有 enSeed 時核心的衍生式。⚠️ 必須與 js/13:1436 / js/13:342 / js/13:518 逐字相同,
  //   不同就會算出兩個指紋 → _roleSaveAllowed 永遠 false(上游在 js/13:339-341 有重話警告)。
  function deriveSeed(p) {
    return 'es' + _seedHash((p.name || '') + '|' + (p.cls || '') + '|lz').toString(36);
  }
  function newSeed() {
    return 'es' + (typeof uid === 'function' ? uid() + uid()
      : Math.random().toString(36).slice(2, 11) + Math.random().toString(36).slice(2, 11));
  }
  function newEpoch() { return 're_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2); }
  function petStamp() { return (typeof _petNowStamp === 'function') ? _petNowStamp() : Date.now(); }

  // 簽章包裝的三種資料(存檔/寵物名冊/血盟)讀寫格式一致:_lzSet(key, _saveWrap(JSON))
  //   簽章不符一律回 null → 呼叫端跳過不動它(絕不覆蓋讀不懂的資料)
  function readWrapped(key) {
    var raw = _lzGet(key);
    if (raw == null) return null;
    var un = _saveUnwrap(raw);
    if (!un.ok) return null;
    try { return JSON.parse(un.payload); } catch (e) { return null; }
  }
  function writeWrapped(key, obj) { return !!_lzSet(key, _saveWrap(JSON.stringify(obj))); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ── 掃描:每格現況與新碼(純唯讀,產生「打算怎麼換」的計畫) ────────────────────
  function buildPlan() {
    var plan = [], seen = {};
    for (var s = 1; s <= slotMax(); s++) {
      var obj = readWrapped(SAVE_PREFIX + s);
      if (!obj || !obj.p || !obj.p.cls) continue;
      var oldSeed = obj.p.enSeed || deriveSeed(obj.p);
      seen[oldSeed] = (seen[oldSeed] || 0) + 1;
      plan.push({
        slot: s, oldSeed: oldSeed, newSeed: newSeed(),
        name: obj.p.name || '(未命名)', cls: obj.p.cls, lv: obj.p.lv || obj.p.level || '?',
        classic: !!obj.p.classicMode, hadSeed: !!obj.p.enSeed   // 供安塔瑞斯每日通關 key 搬家(舊檔沒 enSeed 時核心用 legacy 身分)
      });
    }
    plan.forEach(function (e) { e.dup = seen[e.oldSeed] > 1; });
    return plan;
  }

  // 解除傭兵前把該傭兵未結算的累積經驗記入待領帳本(比照 js/06 _settleAllyExp 的紀錄格式)。
  //   useSeed = 來源角色「換發後的新碼」→ 來源角色下次載入即以新碼領到(換發已把它的存檔改成新碼)。
  function settleAllyExp(ally, employerP, slotN, useSeed) {
    try {
      var banked = Math.floor((ally && ally._expGained) || 0);
      if (banked <= 0) return false;
      var rec = {
        uid: 'MX' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e9).toString(36),
        party: (employerP && employerP.name ? employerP.name : '?') + '@' + slotN,
        slot: String(ally._slot), cls: ally.cls, name: ally.name || '', enSeed: useSeed || ally.enSeed || '',
        exp: banked, ts: Date.now(), reason: 'dismiss', claimed: false
      };
      var writeLedger = function () {
        var raw = _lzGet(MERC_KEY), list;
        try { list = raw ? JSON.parse(raw) : []; } catch (e) { list = []; }
        if (!Array.isArray(list)) list = [];
        list.push(rec); _lzSet(MERC_KEY, JSON.stringify(list));
      };
      if (typeof _mercLedgerLocked === 'function') { if (!_mercLedgerLocked(writeLedger)) writeLedger(); }
      else writeLedger();
      return true;
    } catch (e) { return false; }
  }

  // ── 換發本體 ──────────────────────────────────────────────────────────────
  //   回傳 {ok, steps:[...], error}。任何一步寫入失敗就 ok:false,呼叫端據此提示玩家。
  function reissue(plan) {
    if (typeof window !== 'undefined' && window.MOD_SANDBOX_RULES && typeof window.MOD_SANDBOX_RULES.isActive === 'function' && window.MOD_SANDBOX_RULES.isActive()) {
      return { ok: false, error: '魔改沙盒進行中，請先退出沙盒再執行換發身分證。', steps: [] };
    }
    var bySlot = {}, byOldSeed = {}, claim = {};
    plan.forEach(function (e) {
      bySlot[String(e.slot)] = e;
      (byOldSeed[e.oldSeed] = byOldSeed[e.oldSeed] || []).push(e);
      // 一組舊碼被多格共用時,「單一份」的連帶資料(血盟成員記錄)只能給一格 → 給格號最小的
      if (!claim[e.oldSeed] || e.slot < claim[e.oldSeed].slot) claim[e.oldSeed] = e;
    });

    var steps = [], fail = null, freedMercs = 0, settledExp = 0;
    function note(t) { steps.push(t); }

    // 1) 各存檔位:身分碼 + 角色世代 + 檔內以身分碼為鍵的傭兵資料
    for (var i = 0; i < plan.length && !fail; i++) {
      var e = plan[i], key = SAVE_PREFIX + e.slot;
      var obj = readWrapped(key);
      if (!obj || !obj.p) { fail = '第 ' + e.slot + ' 格讀取失敗(簽章不符?),已中止'; break; }
      var p = obj.p;
      p.enSeed = e.newSeed;
      p._roleEpoch = newEpoch();   // 世代一併換新:舊分頁若還開著,它會失去寫入權(正是我們要的)

      // mercPrefs 既有記憶(來源角色身分碼為鍵):先把舊碼 → 新碼(下面解除傭兵時再把「當前設定」覆蓋上去,現行值優先)。
      //   撞號時同一組舊碼的設定複製給所有共用它的新碼(偏好值無害,寧可多留)。
      if (p.mercPrefs && typeof p.mercPrefs === 'object') {
        var np = {};
        Object.keys(p.mercPrefs).forEach(function (k) {
          var group = byOldSeed[k];
          if (group) group.forEach(function (g) { np[g.newSeed] = p.mercPrefs[k]; });
          else np[k] = p.mercPrefs[k];
        });
        p.mercPrefs = np;
      }
      // 🔓 解除所有招募中的傭兵:換發後各角色身分全部獨立,舊傭兵快照本就綁在舊身分關係上 → 清掉最乾淨,
      //   並順帶解開「來源角色卡在受僱身份、出不了安全區」的死結(撞號時連刪僱主都解不掉,見 js/06 受僱鎖)。
      //   清前保住不吃虧:①各傭兵喝水/技能設定存進「來源新碼」下的 mercPrefs(重新招募即還原)
      //   ②累積經驗結算進待領帳本(用來源新碼→來源角色下次載入即領到)。
      if (Array.isArray(p.allies) && p.allies.length) {
        p.allies.forEach(function (a) {
          if (!a) return;
          var asrc = bySlot[String(a._slot)];
          var srcNewSeed = asrc ? asrc.newSeed : (a.enSeed || '');   // 來源角色換發後的身分碼(不在計畫內=來源格空,退回舊碼·無害)
          if (srcNewSeed) {
            if (!p.mercPrefs || typeof p.mercPrefs !== 'object') p.mercPrefs = {};
            var pref = {};
            MERC_PREF_KEYS.forEach(function (f) { if (a[f] !== undefined && a[f] !== null) pref[f] = a[f]; });
            pref._autoBuff = (a._autoBuff && typeof a._autoBuff === 'object') ? JSON.parse(JSON.stringify(a._autoBuff)) : {};
            p.mercPrefs[srcNewSeed] = pref;   // 現行設定覆蓋上面 re-key 的舊值
          }
          if (settleAllyExp(a, p, e.slot, srcNewSeed)) settledExp++;
          freedMercs++;
        });
        p.allies = [];
      }
      if (Array.isArray(p.mercLedgerOutbox)) {
        p.mercLedgerOutbox.forEach(function (r) {
          if (!r) return;
          var src = bySlot[String(r.slot)];
          if (src && r.enSeed === src.oldSeed) r.enSeed = src.newSeed;
        });
      }
      if (!writeWrapped(key, obj)) { fail = '第 ' + e.slot + ' 格寫入失敗(空間不足?),已中止'; break; }
      note('第 ' + e.slot + ' 格 ' + e.name + ' → ' + e.newSeed);
    }
    if (fail) return { ok: false, error: fail, steps: steps };

    // 1b) 傭兵已全部解除 → 清掉所有僱傭登記(受僱鎖的唯一資料源;殘留會讓「擔任傭兵」殘影/鎖定不散)。
    //     走 _lsGet/_lsRemove(與 js/06 同層·未壓縮);EMP_BASE 對不上只是清不到,不會弄壞任何東西。
    try {
      ['normal', 'classic'].forEach(function (mode) {
        var idxKey = EMP_BASE + mode;
        if (_lsGet(idxKey) != null) _lsRemove(idxKey);
        for (var bn = 1; bn <= slotMax(); bn++) {
          var bk = EMP_BASE + mode + '_leader_' + bn;
          if (_lsGet(bk) != null) _lsRemove(bk);
        }
      });
    } catch (eb) {}
    if (freedMercs) note('解除全部招募中傭兵 ' + freedMercs + ' 名(斷開受僱糾纏·各角色可重新招募;設定已保留' + (settledExp ? '、' + settledExp + ' 筆待領經驗已結算' : '') + ')');

    // 2) 寵物名冊(一般 / 經典兩桶,各含匯入前備份)
    //    outOwner 判不出歸屬時一律收回(outOwner=null)——留著指向舊碼會被每一格都判成
    //    「其他角色出戰中」,連放生鈕與收回鈕都不顯示(js/22:1212),那是救不回來的死結。
    var petMoved = 0, petFreed = 0;
    [PET_ROSTER, PET_ROSTER + '_classic'].forEach(function (base) {
      [base, base + '_bak'].forEach(function (k) {
        var arr = readWrapped(k);
        if (!Array.isArray(arr)) return;
        var touched = false;
        arr.forEach(function (pet) {
          if (!pet || !pet.outOwner) return;
          var src = bySlot[String(pet.outSlot)];
          if (src && pet.outOwner === 'char:' + src.oldSeed) {
            pet.outOwner = 'char:' + src.newSeed; pet.outV = petStamp(); touched = true; petMoved++;
          } else {
            pet.outOwner = null; pet.outSlot = null; pet.outV = petStamp(); touched = true; petFreed++;
          }
        });
        if (touched && !writeWrapped(k, arr)) fail = fail || ('寵物名冊 ' + k + ' 寫入失敗');
      });
    });
    if (fail) return { ok: false, error: fail, steps: steps };
    if (petMoved || petFreed) {
      note('寵物歸屬:' + petMoved + ' 隻改掛新身分' + (petFreed ? '、' + petFreed + ' 隻判不出歸屬已收回' : ''));
    }

    // 3) 血盟:成員記錄與盟主 id 都是身分碼
    var st = readWrapped(CLAN_KEY);
    if (st && st.members && typeof st.members === 'object') {
      var nm = {}, moved = 0;
      Object.keys(st.members).forEach(function (id) {
        var e2 = claim[id];
        if (e2) { nm[e2.newSeed] = st.members[id]; moved++; } else { nm[id] = st.members[id]; }
      });
      st.members = nm;
      ['normal', 'classic'].forEach(function (m) {
        var info = st.modes && st.modes[m];
        if (info && info.leaderId && claim[info.leaderId]) info.leaderId = claim[info.leaderId].newSeed;
      });
      if (!writeWrapped(CLAN_KEY, st)) return { ok: false, error: '血盟資料寫入失敗', steps: steps };
      if (moved) note('血盟成員記錄:' + moved + ' 筆改掛新身分(貢獻度保留)');
    }

    // 4) 傭兵待領經驗帳本(無簽章包裝的純 JSON;有跨分頁鎖,拿得到就照規矩拿)
    try {
      var raw = _lzGet(MERC_KEY);
      if (raw) {
        var list = JSON.parse(raw), n = 0;
        if (Array.isArray(list)) {
          list.forEach(function (r) {
            if (!r) return;
            var src = bySlot[String(r.slot)];
            if (src && r.enSeed === src.oldSeed) { r.enSeed = src.newSeed; n++; }
          });
          var writeLedger = function () { _lzSet(MERC_KEY, JSON.stringify(list)); };
          if (typeof _mercLedgerLocked === 'function') { if (!_mercLedgerLocked(writeLedger)) writeLedger(); }
          else writeLedger();
          if (n) note('傭兵待領經驗:' + n + ' 筆改掛新身分');
        }
      }
    } catch (e) { note('⚠️ 傭兵帳本處理略過(' + (e.message || e) + '),不影響其他項'); }

    // 5) 上游離線收益(js/27)的暫存:三把鍵都以身分碼命名,不搬就變成永遠沒人清的孤兒,
    //    且離線暫存退回存檔內較舊的那份(存檔裡的 offlineHunt 才是權威,故收益本身不會錯)。
    //    ⚠️ 走 _lsGet/_lsSet/_lsRemove(與 js/27 同一層):這些鍵不經 LZ 壓縮,且打包版是檔案儲存不是 localStorage。
    //    撞號(同一組舊碼被多格共用)時分不出暫存屬於哪一格 → 一律清除,不硬塞給任一格:
    //    checkpoint 帶著 awaySince/狩獵圖/每分鐘產出,給錯格會結算出別人的離線收益。
    try {
      var offMoved = 0, offDropped = 0;
      Object.keys(byOldSeed).forEach(function (old) {
        var group = byOldSeed[old];
        var to = group.length === 1 ? group[0].newSeed : '';   // 唯一歸屬才搬,共用的一律丟棄
        OFFLINE_KINDS.forEach(function (kind) {
          var from = offlineKey(kind, old);
          var raw = _lsGet(from);
          if (raw == null) return;
          if (!to) { _lsRemove(from); offDropped++; return; }
          // 先寫新的、確認成功才刪舊的:寫不進去就原封留著,寧可留孤兒也不要把資料弄丟
          if (_lsSet(offlineKey(kind, to), raw)) { _lsRemove(from); offMoved++; }
        });
      });
      if (offMoved || offDropped) {
        note('離線收益暫存:' + offMoved + ' 筆改掛新身分' + (offDropped ? '、' + offDropped + ' 筆判不出歸屬已清除' : ''));
      }
    } catch (e) { note('⚠️ 離線暫存處理略過(' + (e.message || e) + '),不影響其他項'); }

    // 5.5) 安塔瑞斯每日通關(js/05,v3.8.34 起逐身分一把 key):不搬 → 那筆紀錄對不上,當天可以再通關一次,
    //      舊 key 也成為永遠沒人清的孤兒。逐格搬(每格身分各自獨立,不像離線暫存會有撞號歸屬問題);
    //      舊檔沒 enSeed 時核心用 legacy 身分(legacy|格號|名字|職業),兩種都試著搬。
    try {
      var antMoved = 0, antGroups = {};
      plan.forEach(function (e) {
        var olds = ['seed|' + e.oldSeed];
        if (!e.hadSeed) olds.push(['legacy', String(e.slot), e.name === '(未命名)' ? '' : e.name, e.cls].join('|'));
        olds.forEach(function (idOld) {
          var from = antDayKey(e.classic, idOld);
          (antGroups[from] = antGroups[from] || []).push(antDayKey(e.classic, 'seed|' + e.newSeed));
        });
      });
      // 舊碼被多格共用時：那筆「今天已通關」原本就同時擋住這幾格 → 拆開後每一格都各留一份，
      //   不然沒拿到的那幾格今天就能再打一次（等於換發送一次通關）。
      Object.keys(antGroups).forEach(function (from) {
        var raw = _lsGet(from);
        if (raw == null) return;
        var okAll = true;
        antGroups[from].forEach(function (to) { if (_lsSet(to, raw)) antMoved++; else okAll = false; });
        if (okAll) _lsRemove(from);   // 全部寫得進去才刪舊的,寧可留孤兒也不弄丟紀錄
      });
      if (antMoved) note('安塔瑞斯每日通關紀錄:' + antMoved + ' 筆改掛新身分');
    } catch (e) { note('⚠️ 安塔瑞斯每日通關處理略過(' + (e.message || e) + '),不影響其他項'); }

    // 6) 對照表留檔(很小,事後查帳用)
    try {
      var log = { at: Date.now(), map: plan.map(function (e) { return { slot: e.slot, from: e.oldSeed, to: e.newSeed }; }) };
      localStorage.setItem(REISSUE_LOG_KEY, JSON.stringify(log));
    } catch (e) {}

    return { ok: true, steps: steps };
  }

  // ── UI ────────────────────────────────────────────────────────────────────
  var modal = null, layer = null;

  function injectCss() {
    if (document.getElementById('m-rid-css')) return;
    var s = document.createElement('style');
    s.id = 'm-rid-css';
    s.textContent = [
      '#m-rid-modal{display:none;position:fixed;inset:0;top:var(--orig-bar-h,0px);z-index:1000;background:rgba(2,6,23,0.85);align-items:flex-start;justify-content:center;padding:24px 12px;font-family:system-ui,"Segoe UI",sans-serif;}',
      '#m-rid-modal.open{display:flex;}',
      '#m-rid-card{width:min(600px,96vw);max-height:calc(100dvh - var(--orig-bar-h,0px) - 48px);display:flex;flex-direction:column;background:#0f172a;border:1px solid #334155;border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.6);overflow:hidden;}',
      '#m-rid-head{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid #1e293b;flex:0 0 auto;}',
      '#m-rid-title{font-size:16px;font-weight:bold;color:#fff;}',
      '#m-rid-close{width:34px;height:34px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;border-radius:8px;font-size:15px;cursor:pointer;line-height:1;}',
      '#m-rid-body{flex:1 1 auto;overflow-y:auto;padding:14px;color:#cbd5e1;font-size:13.5px;line-height:1.65;}',
      '#m-rid-foot{flex:0 0 auto;padding:12px 14px;border-top:1px solid #1e293b;display:flex;flex-direction:column;gap:10px;}',
      '.m-rid-h{color:#fcd34d;font-weight:bold;font-size:14px;margin:14px 0 6px;}',
      '.m-rid-h:first-child{margin-top:0;}',
      '.m-rid-box{background:#1e293b;border-radius:8px;padding:10px 12px;}',
      '.m-rid-warn{background:#3f1d1d;border:1px solid #7f1d1d;border-radius:8px;padding:10px 12px;color:#fecaca;}',
      '.m-rid-stop{background:#450a0a;border:2px solid #dc2626;border-radius:8px;padding:12px;color:#fee2e2;margin-bottom:4px;}',
      '.m-rid-stop b{color:#fca5a5;}',
      '.m-rid-type{color:#e2e8f0;font-size:13px;}',
      '.m-rid-type b{color:#fca5a5;font-family:ui-monospace,Consolas,monospace;}',
      '#m-rid-phrase{width:100%;margin-top:6px;padding:9px 10px;border:1px solid #475569;border-radius:8px;background:#0b1220;color:#e2e8f0;font-size:14px;}',
      '.m-rid-ok{background:#052e1a;border:1px solid #14532d;border-radius:8px;padding:10px 12px;color:#bbf7d0;}',
      '.m-rid-row{display:flex;justify-content:space-between;gap:10px;padding:3px 0;border-bottom:1px solid #263449;}',
      '.m-rid-row:last-child{border-bottom:0;}',
      '.m-rid-seed{font-family:ui-monospace,Consolas,monospace;font-size:11.5px;color:#94a3b8;}',
      '.m-rid-dup{color:#fca5a5;}',
      '.m-rid-chk{display:flex;align-items:flex-start;gap:9px;color:#e2e8f0;font-size:13px;cursor:pointer;}',
      '.m-rid-chk input{margin-top:3px;width:17px;height:17px;flex:0 0 auto;cursor:pointer;}',
      '#m-rid-go{width:100%;padding:11px;border:0;border-radius:8px;background:#b91c1c;color:#fff;font-size:14.5px;font-weight:bold;cursor:pointer;}',
      '#m-rid-go:disabled{background:#334155;color:#64748b;cursor:not-allowed;}',
      '#m-rid-ul{margin:0;padding-left:20px;}',
      '#m-rid-ul li{margin:4px 0;}'
    ].join('');
    document.head.appendChild(s);
  }

  function build() {
    injectCss();
    modal = document.createElement('div');
    modal.id = 'm-rid-modal';
    modal.innerHTML =
      '<div id="m-rid-card">' +
        '<div id="m-rid-head"><span id="m-rid-title">🆔 換發身分證</span>' +
        '<button id="m-rid-close" title="關閉">✕</button></div>' +
        '<div id="m-rid-body"></div>' +
        '<div id="m-rid-foot"></div>' +
      '</div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    document.getElementById('m-rid-close').addEventListener('click', close);
  }

  function hide() { if (modal) modal.classList.remove('open'); layer = null; }
  function close() { if (layer && window.AFK_UI) AFK_UI.closeLayer(layer); else hide(); }

  function open() {
    if (!modal) build();
    var body = document.getElementById('m-rid-body');
    var foot = document.getElementById('m-rid-foot');

    if (typeof window !== 'undefined' && window.MOD_SANDBOX_RULES && typeof window.MOD_SANDBOX_RULES.isActive === 'function' && window.MOD_SANDBOX_RULES.isActive()) {
      body.innerHTML = '<div class="m-rid-warn"><b>請先退出魔改沙盒再操作</b><br>沙盒啟動期間禁止換發角色身分碼。</div>';
      foot.innerHTML = '';
      show();
      return;
    }

    // 已載入角色時嚴禁執行:磁碟換新碼而記憶體還是舊碼 → 該格從此靜默存不進去。
    //   ⚠️ 核心是 `let player`(js/01:1264),let 宣告的全域「不會」掛上 window ——
    //      寫成 window.player 會恆為 undefined、這道保護等於沒有(測試抓到過)。一律用 typeof 判。
    if (typeof player !== 'undefined' && player && player.cls) {
      body.innerHTML = '<div class="m-rid-warn"><b>請先回到主選單再操作</b><br>' +
        '目前正在遊玩角色。換發身分證必須在「還沒載入任何角色」的狀態下進行,' +
        '否則這個角色的進度會從此存不進去。<br><br>請先回主選單(或重新整理頁面),再從設定選單開啟本功能。</div>';
      foot.innerHTML = '';
      show();
      return;
    }

    var plan = buildPlan();
    if (!plan.length) {
      body.innerHTML = '<div class="m-rid-box">目前沒有任何角色存檔,不需要換發。</div>';
      foot.innerHTML = '';
      show();
      return;
    }

    var dupCount = plan.filter(function (e) { return e.dup; }).length;
    var rows = plan.map(function (e) {
      return '<div class="m-rid-row"><span>第 ' + e.slot + ' 格　' + esc(e.name) + '</span>' +
        '<span class="m-rid-seed' + (e.dup ? ' m-rid-dup' : '') + '">' + esc(e.oldSeed) +
        (e.dup ? ' ⚠ 撞號' : '') + '</span></div>';
    }).join('');

    body.innerHTML =
      '<div class="m-rid-stop"><b>🛑 大部分玩家不需要使用此功能。</b><br>' +
      '本操作會不可復原地改寫每一格存檔；僅在匯出/匯入複製角色導致「身分碼重複、寵物或血盟共用」時使用。</div>' +

      '<div class="m-rid-h">目前狀況（' + plan.length + ' 個角色' +
        (dupCount ? '，其中 <span class="m-rid-dup">' + dupCount + ' 格身分碼重複</span>' : '') + '）</div>' +
      '<div class="m-rid-box">' + rows + '</div>' +

      '<div class="m-rid-h">⚠️ 換發影響</div>' +
      '<div class="m-rid-warn"><ul id="m-rid-ul">' +
      '<li><b>寵物</b>：可判斷歸屬者改掛新身分，不明者暫時收回保管。</li>' +
      '<li><b>血盟</b>：撞碼時貢獻與盟主只保留給格號最小的一格，其餘角色需重新捐獻累積。</li>' +
      '<li><b>傭兵</b>：解除全部招募關係並結算累積經驗，飲水與技能設定保留。</li>' +
      '<li><b>其他分頁</b>：完成後請關閉其他舊分頁再重新進入。</li>' +
      '<li><b>不受影響</b>：等級、裝備、背包、金幣、倉庫與收集冊。</li>' +
      '</ul></div>' +

      '<div class="m-rid-h">動手前請先備份所有角色</div>' +
      '<div class="m-rid-warn">請先回到主選單使用「匯出存檔」逐格備份，確認完成後再勾選並輸入下方文字。</div>';

    // 兩道閘(勾選已備份 + 手動打字)才解鎖。打字這關沿用上游刪角的作法(js/13:844 要求輸入角色名),
    //   目的就是讓「手滑點到」不可能執行到底。
    foot.innerHTML =
      '<label class="m-rid-chk"><input type="checkbox" id="m-rid-agree">' +
      '<span>我已經把<b>所有角色都匯出成檔案備份</b>了,也知道萬一存檔損毀只能靠這些備份還原。</span></label>' +
      '<div class="m-rid-type">確認執行請輸入 <b>' + esc(CONFIRM_PHRASE) + '</b>:' +
      '<input type="text" id="m-rid-phrase" autocomplete="off" spellcheck="false" placeholder="' + esc(CONFIRM_PHRASE) + '"></div>' +
      '<button id="m-rid-go" disabled>開始換發全部 ' + plan.length + ' 個角色的身分證</button>';

    var agree = document.getElementById('m-rid-agree');
    var phrase = document.getElementById('m-rid-phrase');
    var go = document.getElementById('m-rid-go');
    function sync() { go.disabled = !(agree.checked && phrase.value.trim() === CONFIRM_PHRASE); }
    agree.addEventListener('change', sync);
    phrase.addEventListener('input', sync);
    go.addEventListener('click', function () { confirmRun(plan); });
    show();
  }

  function show() {
    modal.classList.add('open');
    layer = window.AFK_UI ? AFK_UI.openLayer(hide) : null;   // 手機返回鍵 / ESC 可關
  }

  function confirmRun(plan) {
    var msg = '即將把 ' + plan.length + ' 個角色全部換發新的身分碼,' +
      '每一格存檔都會被改寫。\n\n這個動作沒有復原鈕,做完只能靠你剛剛匯出的備份檔還原。\n\n確定要繼續嗎?';
    var run = function () { doRun(plan); };
    if (window.AFK_UI && AFK_UI.confirm) {
      AFK_UI.confirm({ title: '最後確認', message: msg, okText: '確定換發', cancelText: '再想想', danger: true, onOk: run });
    } else if (window.confirm(msg)) { run(); }
  }

  function doRun(plan) {
    var body = document.getElementById('m-rid-body');
    var foot = document.getElementById('m-rid-foot');
    var r;
    try { r = reissue(plan); }
    catch (e) { r = { ok: false, error: '發生未預期錯誤:' + (e.message || e), steps: [] }; }

    var list = r.steps.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
    if (r.ok) {
      body.innerHTML = '<div class="m-rid-ok"><b>✅ 換發完成</b><br>' +
        '所有角色都拿到新的身分碼了。你手上的舊備份檔現在可以直接匯入成不同角色。</div>' +
        '<div class="m-rid-h">做了這些</div><div class="m-rid-box"><ul id="m-rid-ul">' + list + '</ul></div>' +
        '<div class="m-rid-h">接下來</div><div class="m-rid-box">按下面的按鈕重新整理頁面讓變更生效。' +
        '若你有其他分頁開著這個遊戲,請一併關掉重開。</div>';
      foot.innerHTML = '<button id="m-rid-go">重新整理頁面</button>';
      document.getElementById('m-rid-go').addEventListener('click', function () { location.reload(); });
    } else {
      body.innerHTML = '<div class="m-rid-warn"><b>❌ 換發中止</b><br>' + esc(r.error) + '</div>' +
        (list ? '<div class="m-rid-h">中止前已完成的部分</div><div class="m-rid-box"><ul id="m-rid-ul">' + list + '</ul></div>' +
          '<div class="m-rid-warn">已完成的部分是有效的,但整體只做了一半。<b>請重新整理頁面後再執行一次</b>' +
          '(已換過的格會拿到再一組新碼,不影響正確性);若持續失敗,請用備份檔還原。</div>' : '');
      foot.innerHTML = '<button id="m-rid-go">重新整理頁面</button>';
      document.getElementById('m-rid-go').addEventListener('click', function () { location.reload(); });
    }
  }

  // ── 掛載 ──────────────────────────────────────────────────────────────────
  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  ready(function () {
    if (typeof _lzGet !== 'function' || typeof _lzSet !== 'function' ||
        typeof _saveWrap !== 'function' || typeof _saveUnwrap !== 'function' ||
        typeof _seedHash !== 'function') {
      console.warn('[AFK-reissueid] 缺少核心存檔函式,已停用。');
      return;
    }
    if (window.AFK_TOGGLES) {
      AFK_TOGGLES.register({
        id: 'reissueid', name: '換發身分證', group: '存檔工具', def: true, parent: 'storage',
        desc: '⚠️ 把複製出來的角色換成各自獨立的身分；會改寫全部存檔且無法復原'
      });
    }
    window.AFK_SETTINGS = window.AFK_SETTINGS || { _items: [], add: function (it) { this._items.push(it); } };
    // 標籤就要看得出是危險工具:它跟同選單裡那些純唯讀的查看工具(存檔大小/掛機紀錄/快取診斷)
    //   不同,會實際改寫每一格存檔,不能長得像「點點看也沒差」。
    AFK_SETTINGS.add({ label: '🆔 換發身分證（進階·會改存檔）', onClick: open });
    console.log('[AFK-reissueid] hooks OK — 設定選單已加入「換發身分證」。');
  });
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_SAVE_ENGINE:afk-reissueid.js]', e);
    }

    // ── [M3.3 整併區段：afk-diag.js] ─────────────────────────────────────
    try {
/* ==========================================================================
 * afk-diag.js — 快取/儲存診斷(首頁「⚙ 設定」選單)
 *
 * 用途:玩家回報「圖一直重載 / 只剩無痕能開」這類問題時,拿得到現場數字,不必再靠猜。
 *
 * 🔒 全程唯讀:只 read localStorage / caches / navigator.storage,
 *    絕不 put/delete/清任何東西(見 CLAUDE.md「外掛絕不可盲呼叫會寫入存檔的函式」)。
 *
 * 快照可「📋 複製」成純文字回報。手機沒有 console,這是唯一拿得到這些數字的管道。
 * ========================================================================== */
(function () {
  'use strict';
  if (window.AFK_TOGGLES && !AFK_TOGGLES.enabled('diag')) return;   // 🎚️ 外掛開關:關掉就透明放行原版行為

  // 這支自己的版本:從自己的 <script src="afk-diag.js?v=…"> 取。
  //   為什麼要:玩家回傳截圖時,得認得出「這是哪一版診斷產生的」——否則修好了也分不出他手上是新是舊
  //   (踩過:改完推上去,玩家看到一樣的錯,雙方都無從判斷是沒生效還是沒重載)。
  //   放標題是刻意的:內容整個失敗時,只有標題還會留在畫面上。
  var DIAG_VER = (function () {
    try {
      var s = document.querySelector('script[src*="afk-diag.js"]');
      var m = s && s.getAttribute('src').match(/[?&]v=([^&]+)/);
      return m ? m[1] : '?';
    } catch (e) { return '?'; }
  })();

  var IMG_CACHE = 'img-v3';           // ← 與 sw.js 同名(那邊是固定桶名,不隨版本換)
  var CODE_CACHE = 'code-v1';
  var ANIM_HASH_KEY = '/__afk-anim-hashes__';   // sw.js 存「一怪一雜湊」對帳記錄的合成 entry
  var IMG_HASH_KEY = '/__afk-img-hashes__';

  // 最近的 JS 錯誤:手機沒有 console,玩家回報「怪怪的」時這是唯一拿得到錯誤的管道。
  //   本檔在 </body> 前才載入,更早的錯誤抓不到;被 try/catch 吞掉的也抓不到(如離線結算迴圈內)——
  //   有東西就是線索,空的不代表沒問題。
  var ERRS = [];
  function pushErr(kind, msg, src) {
    if (ERRS.length >= 12) ERRS.shift();
    ERRS.push({ t: new Date().toLocaleTimeString('zh-TW'), kind: kind, msg: String(msg || '').slice(0, 200), src: String(src || '').split('/').pop().slice(0, 40) });
  }
  window.addEventListener('error', function (e) {
    // 資源(img/script/link/audio…)載入失敗時,錯誤物件「沒有 message」——只印 e.message 會得到一行空白的
    //   「錯誤:」,等於白抓(玩家實機回傳的就是這樣,看得到有事、卻不知道是誰)。這種要改抓元素與網址。
    var el = e.target;
    if (el && el !== window && el.tagName) {
      var url = el.src || el.href || '';
      var kind = el.tagName === 'IMG' ? '圖載入失敗' : el.tagName.toLowerCase() + ' 載入失敗';
      return pushErr(kind, url || '(沒有網址)', '');
    }
    pushErr('錯誤', e.message || '(沒有訊息)', e.filename);
  }, true);

  // 逐怪對帳的實際結果:SW 做完會回報。⚠️ 這也是唯一能認出「修正版 SW 有沒有在跑」的方法——
  //   CODE_VERSION 的雜湊不含 sw.js 自己,所以改了 sw.js 版本號不會變,「版本」那行看不出來。
  //   只有修正版會回報 skipped 欄位,舊版沒有。
  var ANIM_RECON = null;
  if (navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener('message', function (e) {
      var d = e.data || {};
      if (d.type === 'reconcile-anim-done') ANIM_RECON = d;
    });
  }
  window.addEventListener('unhandledrejection', function (e) { pushErr('未處理的拒絕', e.reason && (e.reason.message || e.reason), ''); });

  function mb(n) { return (n / 1048576).toFixed(1) + ' MB'; }
  function kb(n) { return n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : mb(n); }   // 存檔多在幾百 KB~數 MB,用 MB 顯示會變 0.0

  // 逐桶統計:總筆數、怪物動畫幀數、圖片數。
  //   ⚠️ cache.keys() 在「筆數過多」的桶上會直接拋 Operation too large(玩家實機遇到,圖桶塞太多幀)。
  //      這正是我們最想知道的狀態,所以不能讓它把整份診斷帶走——單桶失敗就記下失敗,其餘照常。
  function bucketStats() {
    if (!window.caches) return Promise.resolve(null);
    return caches.keys().then(function (names) {
      return Promise.all(names.map(function (n) {
        return caches.open(n).then(function (c) { return c.keys(); }).then(function (ks) {
          var anim = 0, img = 0;
          ks.forEach(function (k) {
            if (/\/assets\/(anim|classanim)\//.test(k.url)) anim++;
            else if (/\/assets\/.*\.(png|jpg|jpeg|webp|gif)$/i.test(k.url)) img++;
          });
          return { name: n, total: ks.length, anim: anim, img: img };
        }).catch(function (e) { return { name: n, err: String(e.message || e) }; });
      }));
    }).catch(function (e) { return [{ name: '(列舉快取桶失敗)', err: String(e.message || e) }]; });
  }

  // 對帳記錄:記了幾筆。0 筆 = SW 下次載入會把「所有怪」判定成沒對過而整包清掉重抓
  function hashRecords() {
    if (!window.caches) return Promise.resolve({});
    return caches.open(IMG_CACHE).then(function (c) {
      return Promise.all([c.match(ANIM_HASH_KEY), c.match(IMG_HASH_KEY)]);
    }).then(function (rs) {
      return Promise.all(rs.map(function (r) { return r ? r.json().catch(function () { return null; }) : null; }));
    }).then(function (js) {
      return {
        anim: js[0] ? Object.keys(js[0]).length : null,
        img: js[1] ? Object.keys(js[1]).length : null
      };
    }).catch(function () { return { anim: null, img: null }; });
  }

  // localStorage 有 ~5MB 的硬上限(與 Cache 配額是兩回事)。逼近上限時 saveGame 會寫不進去,
  //   所以這裡要看得到「用了幾 %」與「誰在吃空間」,不能只給一個總數。
  var LS_LIMIT = 5 * 1024 * 1024;
  function localStorageStats() {
    var total = 0, saves = 0, items = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        var b = (k.length + (localStorage.getItem(k) || '').length) * 2;   // UTF-16 約 ×2 bytes
        total += b;
        items.push([k, b]);
        if (/^lineage_idle_save_/.test(k)) saves++;
      }
    } catch (e) { return null; }
    items.sort(function (a, b) { return b[1] - a[1]; });
    return { total: total, saves: saves, top: items.slice(0, 5) };
  }

  // UA 原始字串太長沒人讀得下去,解析成人看得懂的;原始字串仍保留在最後一行(型號細節只有它有)
  function uaSummary() {
    var ua = navigator.userAgent, m;
    var browser = (m = ua.match(/(Edg|OPR|SamsungBrowser|Firefox|Chrome)\/([\d.]+)/)) ?
      ({ Edg: 'Edge', OPR: 'Opera', SamsungBrowser: 'Samsung 瀏覽器' }[m[1]] || m[1]) + ' ' + m[2].split('.')[0] :
      (/Safari/.test(ua) ? 'Safari' : '未知瀏覽器');
    var os = (m = ua.match(/Android ([\d.]+)/)) ? 'Android ' + m[1] :
      (m = ua.match(/(?:iPhone )?OS ([\d_]+)/)) ? 'iOS ' + m[1].replace(/_/g, '.') :
      /Windows NT 10/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : '未知系統';
    var dev = (m = ua.match(/Android [\d.]+; ([^;)]+)/)) ? ' / ' + m[1].trim() : '';
    return browser + ' / ' + os + dev;
  }

  // 卡頓類問題:背包/倉庫件數是已知的 O(n) 成本來源,先看這兩個數字比什麼都快。
  //   ⚠️ 一律「讀存檔」而不是讀全域 player——診斷入口在主選單,那裡根本沒載入角色(實測過,
  //      讀 player 只會得到「未載入」的廢資訊)。讀存檔則八格都看得到,且純唯讀。
  //   名稱/職業/等級重用遊戲自己的 slotSummary()(職業已翻中文、也處理得了舊明文存檔),
  //   只有它沒提供的「背包/傭兵件數」才自己讀。格數走 SAVE_SLOT_MAX,別自己寫死。
  function slotMax() { return (typeof SAVE_SLOT_MAX !== 'undefined') ? SAVE_SLOT_MAX : 16; }
  // 好幾個欄位都要讀同一份存檔,而解壓一格可能上百 KB × 16 格(手機上很有感)→ 解一次共用。
  //   collect() 開頭清空,重開診斷一定拿到當下的值。
  var _saveCache = {};
  function savePlayer(s) {
    if (!(s in _saveCache)) {
      try { _saveCache[s] = JSON.parse(_saveUnwrap(_lzGet('lineage_idle_save_' + s)).payload).p; }   // 存檔結構 {v,p,ms,ticks},玩家在 p
      catch (e) { _saveCache[s] = null; }
    }
    return _saveCache[s];
  }
  function charSummary() {
    var out = [];
    for (var s = 1; s <= slotMax(); s++) {
      try {
        var sum = (typeof slotSummary === 'function') ? slotSummary(s) : null;
        if (!sum) continue;
        var inv = '?', allies = '?', chase = 0;
        var d = savePlayer(s);
        // 😤 被追殺清單:離線期間野外每次重生有 5% 變成「白目玩家」遭遇＝玩家型 NPC 戰鬥,
        //   是除了血盟團戰以外另一條會讓結算變貴的路徑,而且是**逐角色**的(診斷別處看不到)。
        if (d) { inv = (d.inv || []).length; allies = (d.allies || []).length; chase = (d.trollPlayers || []).length; }
        out.push('第' + s + '格: ' + (sum.name || '(未命名)') + ' / ' + sum.cls + ' Lv' + sum.lv +
          ' / 背包 ' + inv + ' 件 / 傭兵 ' + allies + (chase ? ' / 被追殺 ' + chase + ' 人' : '') +
          (sum.classic ? ' / 經典' : '') + (sum.traditional ? ' / 傳統' : ''));
      } catch (e) { out.push('第' + s + '格: ⚠️ 讀取失敗(' + String(e.message).slice(0, 40) + ')'); }
    }
    return out.length ? '\n          ' + out.join('\n          ') : '(沒有任何存檔)';
  }

  // 倉庫是「依模式共用桶」、不綁存檔位,故獨立列。
  //   後綴對照 js/12 的 modeSuffix():''=一般 / _classic=經典 / _tradonly=傳統 / _trad=經典+傳統
  var WH_BUCKETS = [['', '一般'], ['_classic', '經典'], ['_tradonly', '傳統'], ['_trad', '經典+傳統']];
  function warehouseSummary() {
    var out = [];
    WH_BUCKETS.forEach(function (b) {
      try {
        var raw = _lzGet('lineage_idle_warehouse' + b[0]);
        if (!raw) return;
        out.push(b[1] + ': ' + (JSON.parse(raw).items || []).length + ' 件');
      } catch (e) { out.push(b[1] + ': 讀取失敗'); }
    });
    return out.length ? out.join(' / ') : '(無)';
  }

  // 離線收益類問題:先看關掉時停在哪張圖、隔多久,比對玩家說法
  function offlineAnchors() {
    var out = [];
    for (var s = 1; s <= slotMax(); s++) {
      var ts = localStorage.getItem('afk_ts_' + s);
      if (!ts) continue;
      var mapId = localStorage.getItem('afk_map_' + s) || '?';
      var mins = Math.round((Date.now() - (+ts)) / 60000);
      var name = mapId;
      try { if (window.AFK_EXTRA && AFK_EXTRA.mapName) name = AFK_EXTRA.mapName(mapId) || mapId; } catch (e) {}
      out.push('第' + s + '格: ' + name + '(' + (mins >= 60 ? Math.floor(mins / 60) + ' 小時前' : mins + ' 分鐘前') + ')');
    }
    return out.length ? out.join('\n          ') : '(無)';
  }

  // 「同樣掛一晚,有的跑 30 分鐘、有的 2 分鐘」這類回報的第一現場:結算實際花多久、其中多少是
  //   逐格完整模擬(慢)、多少被快轉掉(快),以及這次為什麼是這樣。資料來自外掛自己的
  //   afk_hist_<格>(純 JSON,不是玩家存檔),只讀不寫。
  //   ⚠ 每格印「全部保留的紀錄」而不是只印最新一筆:玩家不小心多登入一次,那筆想看的就被擠掉了
  //     (紀錄是 unshift + 只留最近 5 筆)。要回報問題的人通常不會注意到這件事。
  function fmtDur(ms) {
    var m = Math.floor(ms / 60000);
    if (m < 1) return Math.max(0, Math.round(ms / 1000)) + ' 秒';
    if (m < 60) return m + ' 分';
    return Math.floor(m / 60) + ' 時' + (m % 60 ? ' ' + (m % 60) + ' 分' : '');
  }
  // 結算統計快取(存檔裡的 _offStats):命中就跳過取樣與 BOSS 首打 → 同一隻角色快慢差最多的一項
  function offStatsNote(s) {
    var p = savePlayer(s), c = p && p._offStats;
    if (!c || !c.savedAt) return '統計快取 無';
    return '統計快取 有(' + fmtDur(Math.max(0, Date.now() - c.savedAt)) + '前 · BOSS ' + Object.keys(c.boss || {}).length + ' 種)';
  }
  function clock(ms) {
    var d = new Date(ms);
    if (isNaN(d.getTime())) return '?';
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  // 一筆紀錄 → 2~3 行。欄位新舊都有,舊紀錄沒有的就不印(不要印出空白或 undefined 誤導判讀)。
  function settleRec(r) {
    var L = [];
    var head = clock(r.loginTs) + ' ' + (r.map || '?') + ' 掛' + fmtDur(r.realMs || 0);
    if (r.settleMs != null) head += ' → 結算 ' + (r.settleMs / 1000).toFixed(1) + ' 秒';
    if (r.died) head += ' ⚠️陣亡';
    if (r.capped) head += ' ·24h上限';
    if (r.settleSeq) head += ' [本次開啟第 ' + r.settleSeq + ' 次結算]';
    L.push(head);

    var why = '';
    try { if (r.fastWhy && window.__afk && __afk.fastWhyText) why = __afk.fastWhyText(r.fastWhy); } catch (e) {}
    var a = [];
    if (why) a.push(why);
    // ⚠️ 「平均 ms/事件」不能拿來比兩隻角色:分母只是快轉呼叫次數,一個事件可能殺 1 隻也可能殺 20 隻
    //   (batchE)。唯一可比的單位是「µs/隻」——所以同一行一定要把總擊殺數與 batchE 一起印出來。
    var killN = 0;
    try { (r.kills || []).forEach(function (k) { killN += (k && k.cnt) || 0; }); } catch (e) {}
    if (r.fastEvents) {
      a.push('事件 ' + r.fastEvents + ' 個·平均 ' + (r.settleMs / r.fastEvents).toFixed(2) + ' ms'
        + (r.batchE != null ? '(每事件殺 ' + r.batchE + ' 隻)' : ''));
    }
    if (killN) a.push('共殺 ' + killN + ' 隻·' + Math.round(r.settleMs * 1000 / killN) + ' µs/隻');
    if (r.simTicks != null) a.push('真模擬 ' + fmtDur(r.simTicks * 100));
    if (r.ckptN) a.push('存檔 ' + r.ckptN + ' 次 ' + (r.ckptMs / 1000).toFixed(1) + ' 秒(' + Math.round(r.ckptMs / Math.max(1, r.settleMs) * 100) + '%)');
    if (a.length) L.push('· ' + a.join(' · '));

    // 「為什麼這台這隻特別慢」的鑑別欄位:平均值分不出「每次貴一點」和「卡了幾次超大的」,
    //   而背景時間/等畫面時間根本不是在計算——這幾個一起看才知道 156 秒到底是什麼組成的。
    var b = [];
    if (r.hiddenMs != null) b.push('背景 ' + (r.hiddenMs / 1000).toFixed(1) + ' 秒');
    if (r.paceMs != null) b.push('等畫面 ' + (r.paceMs / 1000).toFixed(1) + ' 秒');
    if (r.sliceN) {
      var slow = 0, h = r.sliceHist || [];
      for (var i = 3; i < h.length; i++) slow += h[i] || 0;   // 索引 3 起 = ≥256ms 的切片
      b.push('切片 ' + r.sliceN + ' 個·最久 ' + r.sliceMax + ' ms' + (slow ? '·≥256ms 有 ' + slow + ' 個' : ''));
    }
    if (r.invMax) b.push('背包峰值 ' + r.invMax);
    if (r.allies >= 0) b.push('傭兵 ' + r.allies);
    if (r.petsOut >= 0) b.push('出戰寵物 ' + r.petsOut);
    if (r.pvpOn != null) b.push('野外PVP ' + (r.pvpOn ? '開' : '關'));
    if (r.trollN > 0) b.push('被追殺 ' + r.trollN + ' 人');
    if (b.length) L.push('· ' + b.join(' · '));

    // ⏱ 分段耗時:上面那些只講「總共多久、卡不卡」,這行才回答「時間到底花在哪一段」。
    //   擊殺全鏈(掉落/經驗/收集冊)、出怪、血盟讀取、存檔各佔多少,以及 localStorage 被讀了幾次
    //   (iOS 上每次存取都不便宜,而它跟角色狀態有關 → 兩隻角色差幾十倍時第一個要看的就是這行)。
    var p = r.perf;
    if (p) {
      var pct = function (ms) { return Math.round(ms / Math.max(1, r.settleMs) * 100) + '%'; };
      var c = [];
      if (p.kill != null) c.push('擊殺 ' + (p.kill / 1000).toFixed(1) + 's(' + pct(p.kill) + ')');
      if (p.spawn != null) c.push('出怪 ' + (p.spawn / 1000).toFixed(1) + 's(' + pct(p.spawn) + ')');
      if (p.clan) c.push('血盟讀取 ' + (p.clan / 1000).toFixed(1) + 's(' + pct(p.clan) + ')');
      if (p.save) c.push('存檔 ' + (p.save / 1000).toFixed(1) + 's(' + pct(p.save) + ')');
      if (p.lsGet) c.push('localStorage 讀 ' + p.lsGet + ' 次/' + p.lsGetMB + ' MB·寫 ' + p.lsSet + ' 次');
      if (c.length) L.push('· 分段 ' + c.join(' · '));
    }
    return L;
  }
  // 🏴 血盟戰況:離線結算會不會被 NPC 血盟「團戰」拖垮,取決於有沒有 NPC 血盟處於「宣戰中且仇恨>80」
  //   (那是 npcClanMaybeStartGroupBattle 的候選條件)。團戰一開打,場上就持續補滿敵盟的玩家型 NPC
  //   ＝完整職業對戰,實測會讓結算慢兩位數倍。
  //   ⚠ 一定要用讀的、不要問玩家「你有沒有宣戰過」——宣戰有兩條路(王族按宣戰、對求和回應「嗆聲」),
  //     而且血盟世界是**同模式所有角色共用**,可能是別隻角色很久以前做的,本人不會記得。
  //   讀法比照遊戲自己的路徑;讀不到就說讀不到,不要靜靜顯示 0 讓人誤判成「沒事」。
  function clanWarState() {
    if (typeof _clanReadState !== 'function' || typeof clanModeKey !== 'function') return '(這版核心沒有血盟系統)';
    var st = null;
    try { st = _clanReadState(); } catch (e) {}
    if (!st) return '⚠️ 血盟資料讀取失敗';
    var out = [];
    try {
      var mine = (typeof clanGetModeInfo === 'function') ? clanGetModeInfo(player) : null;
      out.push('目前角色的血盟: ' + (mine && mine.name ? mine.name : '(未加入或未載入角色)'));
    } catch (e) { out.push('目前角色的血盟: (讀取失敗)'); }
    ['normal', 'classic'].forEach(function (mode) {
      var w = st.npcWorlds && st.npcWorlds[mode];
      if (!w || !Array.isArray(w.clans)) return;
      var war = w.clans.filter(function (c) { return c && c.war; });
      var hot = war.filter(function (c) { return c.hatred > 80; });
      var hostile = w.clans.filter(function (c) { return c && c.hostile; });
      out.push((mode === 'normal' ? '一般' : '經典') + '世界: NPC 血盟 ' + w.clans.length
        + ' 個 / 宣戰中 ' + war.length + ' / 其中仇恨>80(會開團戰) ' + hot.length + ' / 敵對 ' + hostile.length
        + (hot.length ? '  ⚠️ 離線會被開團戰(除非關掉「掛機期間遭遇玩家對戰」)' : ''));
      if (war.length) out.push('  宣戰中: ' + war.map(function (c) { return (c.name || '?') + '(仇恨' + Math.round(c.hatred || 0) + ')'; }).join('、'));
    });
    return out.length ? '\n          ' + out.join('\n          ') : '(無資料)';
  }
  function offlineSettle() {
    var out = [];
    for (var s = 1; s <= slotMax(); s++) {
      var arr = null;
      try { arr = JSON.parse(localStorage.getItem('afk_hist_' + s) || 'null'); } catch (e) {}
      if (!Array.isArray(arr) || !arr.length) continue;
      var sum = null;
      try { sum = (typeof slotSummary === 'function') ? slotSummary(s) : null; } catch (e) {}
      out.push('第' + s + '格' + (sum ? ' ' + sum.cls + ' Lv' + sum.lv : '') + '（' + arr.length + ' 筆）/ ' + offStatsNote(s));
      arr.forEach(function (r) {
        if (!r) return;
        settleRec(r).forEach(function (ln, i) { out.push((i === 0 ? '  ' : '    ') + ln); });
      });
    }
    return out.length ? '\n          ' + out.join('\n          ') : '(還沒有任何離線結算紀錄)';
  }

  // ── 存檔健康:玩家回報「創血盟失敗 / 寵物不給放生 / 進度不見」時的第一現場 ──────────
  //   共同根因是核心的 _roleSaveAllowed() 為 false → saveGame() 一律回 false(js/13:1301)。
  //   血盟建立與寵物放生都會檢查存檔結果並整筆回滾,所以症狀看起來是「功能壞掉」,
  //   實際上是「這個分頁的所有進度都沒在存」——嚴重度差很多,要一眼看得出來。
  var GUARD_KEY = (typeof ROLE_DELETED_GUARD_KEY !== 'undefined') ? ROLE_DELETED_GUARD_KEY : 'fb5_deleted_role_guards_v1';
  function saveHealth() {
    if (typeof player === 'undefined' || !player || !player.cls) return '(未載入角色,無法判斷)';
    if (typeof _roleFingerprint !== 'function' || typeof _roleSaveAllowed !== 'function') return '(這版核心沒有存檔世代機制)';
    var fp = _roleFingerprint(player);
    var stored = (typeof _roleReadSavePlayer === 'function') ? _roleReadSavePlayer(currentSlot) : null;
    var storedFp = stored ? _roleFingerprint(stored) : null;
    var guards = {};
    try { guards = _roleReadObject(GUARD_KEY) || {}; } catch (e) {}
    var allowed = _roleSaveAllowed();
    if (allowed) return '✅ 正常(第' + currentSlot + '格)';
    var why = guards[fp]
      ? '此角色在「已刪除名單」內(曾被刪除;名單保留 30 天)'
      : (storedFp && storedFp !== fp)
        ? '本分頁的角色世代跟存檔裡的對不上——通常是「同時開了兩個分頁 / PWA 與瀏覽器各一個」,另一邊動過之後這邊就過期了'
        : '不明(指紋:' + fp + ' / 磁碟:' + (storedFp || '空') + ')';
    return '❌ 已停止寫入,這個分頁的進度不會被保存!' +
      '\n          原因: ' + why +
      '\n          影響: 創血盟會失敗、寵物不給放生、經驗金幣掉落全部不會存下來' +
      '\n          先做: 關掉這個分頁重開一個(若仍相同,把這份診斷回報)';
  }

  // 匯入時「相同角色已存在」被誤擋:舊存檔沒有身分碼(enSeed)時,核心用「名字|職業」推導一組。
  //   沒取過名字的同職業角色會推導出一模一樣的碼 → 明明是不同角色卻被判成同一個。
  //   這裡把每格的碼列出來並標明是「隨機」還是「推導」,撞號時一眼看得出是不是誤判。
  function identitySeeds() {
    if (typeof _seedHash !== 'function') return '(這版核心沒有身分碼機制)';
    var rows = [], seen = {}, dup = {};
    for (var s = 1; s <= slotMax(); s++) {
      var p = (typeof _roleReadSavePlayer === 'function') ? _roleReadSavePlayer(s) : null;
      if (!p || !p.cls) continue;
      var derived = 'es' + _seedHash((p.name || '') + '|' + (p.cls || '') + '|lz').toString(36);
      var seed = p.enSeed || derived;
      var isDerived = (seed === derived);
      if (seen[seed]) dup[seed] = true;
      seen[seed] = (seen[seed] || 0) + 1;
      rows.push({ s: s, seed: seed, isDerived: isDerived, name: p.name || '(未命名)', cls: p.cls });
    }
    if (!rows.length) return '(沒有任何存檔)';
    var out = rows.map(function (r) {
      return '第' + r.s + '格: ' + r.seed + (r.isDerived ? ' (舊檔推導)' : ' (隨機)') +
        (dup[r.seed] ? '  ⚠️ 與其他格撞號' : '');
    });
    var dupSeeds = Object.keys(dup);
    if (dupSeeds.length) {
      var allDerived = rows.filter(function (r) { return dup[r.seed]; }).every(function (r) { return r.isDerived; });
      out.push(allDerived
        ? '→ 撞號的都是「舊檔推導」碼 = 很可能是不同角色被誤判成同一個(匯入會被擋)'
        : '→ 撞號的含「隨機」碼 = 很可能真的是同一個角色的複本');
    }
    return '\n          ' + out.join('\n          ');
  }

  // 寵物「不給放生 / 不見了」:出戰歸屬記的是 char:<身分碼>(js/22:209)。
  //   若那組碼已經沒有任何角色持有(換過身分碼),牠會被判成「其他角色出戰中」→ 放生鈕根本不顯示。
  function petOwnership() {
    if (typeof _petRosterRead !== 'function' || typeof _petBucketKey !== 'function') return '(這版核心沒有寵物名冊)';
    var roster = _petRosterRead(_petBucketKey());   // ⚠ 不可用 petRoster():它會設 _petRosterDirty(有副作用),診斷必須全程唯讀
    if (roster === null) return '⚠️ 寵物名冊讀取失敗(簽章不符)';
    if (!roster.length) return '(沒有寵物)';
    var owners = {};
    for (var s = 1; s <= slotMax(); s++) {
      var p = (typeof _roleReadSavePlayer === 'function') ? _roleReadSavePlayer(s) : null;
      if (p && p.enSeed) owners['char:' + p.enSeed] = s;
    }
    var orphan = [], locked = 0, out = 0;
    roster.forEach(function (p) {
      if (p.locked) locked++;
      var k = p.outOwner ? String(p.outOwner) : '';
      if (!k) return;
      out++;
      if (!owners[k]) orphan.push((typeof petDisplayName === 'function' ? petDisplayName(p) : p.form) + ' → ' + k);
    });
    var s1 = '共 ' + roster.length + ' 隻 / 出戰中 ' + out + ' / 鎖定 ' + locked + '(鎖定的不顯示放生鈕,這是正常的)';
    if (!orphan.length) return s1;
    return s1 + '\n          ❌ 下列寵物的主人碼沒有對應到任何角色 → 誰都不能操作/放生:' +
      '\n          ' + orphan.join('\n          ');
  }

  // ── 當下的記憶體／畫面量測(自己算,不依賴 afk-blackbox) ──────────────
  //   黑盒子 2026-07-27 暫停載入後，這段若還掛在它身上，玩家手動交出來的診斷就剛好少了
  //   最關鍵的欄位。這裡是純唯讀的一次性計算：不寫 IndexedDB、沒有心跳、不上傳，
  //   只在玩家按下「快取診斷」那一刻跑一次。
  function liveStats() {
    var o = {};
    try {
      var m = performance.memory;
      if (m) { o.mu = Math.round(m.usedJSHeapSize / 1048576); o.ml = Math.round(m.jsHeapSizeLimit / 1048576); }
    } catch (e) {}
    try { o.dom = document.getElementsByTagName('*').length; } catch (e) {}
    try {
      var px = 0, ims = document.images, n = ims.length;
      for (var i = 0; i < n; i++) px += (ims[i].naturalWidth || 0) * (ims[i].naturalHeight || 0);
      o.img = n; o.imgmb = Math.round(px * 4 / 1048576);   // iOS 沒有 performance.memory,這是那邊唯一的記憶體量化指標
    } catch (e) {}
    try {
      var el = function (id) { var e2 = document.getElementById(id); return e2 ? e2.childElementCount : -1; };
      o.vfx = el('vfx-layer'); o.mob = el('mob-list'); o.log = el('combat-log') + el('sys-log');
    } catch (e) {}
    try { if (typeof state !== 'undefined' && state) { o.tk = state.ticks; o.run = state.running ? 1 : 0; } } catch (e) {}
    try { if (typeof mapState !== 'undefined' && mapState) o.map = String(mapState.current || ''); } catch (e) {}
    try { if (typeof player !== 'undefined' && player) { o.inv = (player.inv || []).length; o.ally = (player.allies || []).length; } } catch (e) {}
    // 白畫面的直接證據:主容器被壓成 0 或整個推出視窗
    try {
      var bad = [];
      ['app-stage', 'game-screen'].forEach(function (id) {
        var e3 = document.getElementById(id);
        if (!e3 || e3.classList.contains('hidden')) return;
        if (e3.clientWidth < 50 || e3.clientHeight < 50) { bad.push(id + '=' + e3.clientWidth + 'x' + e3.clientHeight); return; }
        var r = e3.getBoundingClientRect();
        if (r.bottom < 20 || r.right < 20 || r.top > innerHeight - 20 || r.left > innerWidth - 20) bad.push(id + '離屏');
      });
      o.view = bad.length ? bad.join(' ') : 'ok';
    } catch (e) { o.view = '?'; }
    return o;
  }

  function collect() {
    var out = {};
    _saveCache = {};   // 每次重開診斷都重讀存檔,不吃上一次的舊值
    var _jobs = [];
    // 診斷的意義就是「出事時還讀得到」——任一欄位拋錯都不可以把整份帶走(實機踩過:
    //   cache.keys() 拋 Operation too large,整個診斷只印一行「診斷失敗」,其他全沒了)。
    var jobs = { push: function (p) { _jobs.push(Promise.resolve(p).catch(function () {})); } };

    function put(k, fn) { try { out[k] = fn(); } catch (e) { out[k] = '⚠️ 讀取失敗: ' + String(e.message || e).slice(0, 80); } }

    put('診斷版本', function () { return DIAG_VER; });   // 複製成文字回報時也要認得出是哪一版產生的
    put('時間', function () { return new Date().toLocaleString('zh-TW'); });
    put('開啟方式', function () {
      return ((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone)
        ? 'PWA(已安裝的 App)' : '瀏覽器分頁';
    });
    put('網址', function () { return location.origin + location.pathname; });
    put('瀏覽器', uaSummary);
    put('螢幕', function () {
      return innerWidth + '×' + innerHeight + ' / 像素密度 ' + (devicePixelRatio || 1) +
        (document.body.classList.contains('m-mobile') ? ' / 手機版面' : ' / 桌機版面') +
        ' / 上方橫幅 ' + (getComputedStyle(document.documentElement).getPropertyValue('--orig-bar-h').trim() || '0');
    });
    if (navigator.connection) put('網路', function () {
      return (navigator.connection.effectiveType || '?') +
        (navigator.connection.saveData ? ' / ⚠️ 省流量模式(圖可能抓不下來)' : '');
    });
    // 這段擺最前面:玩家是為了「當掉/白畫面」來開這個視窗的,證據要第一眼就看到
    put('目前狀態', function () {
      var n = liveStats();
      var mem = (n.mu != null && n.ml) ? n.mu + '/' + n.ml + ' MB(' + Math.round(n.mu / n.ml * 100) + '%)'
        : '此瀏覽器不提供(iPhone 都是這樣→改看下面的圖片量)';
      return '記憶體 ' + mem + '(只算JS·不含圖片)' +
        '\n          圖片 ' + (n.img != null ? n.img + ' 張·解碼約 ' + n.imgmb + ' MB' : '?') +
        ' / DOM ' + n.dom + ' 節點 / 特效 ' + n.vfx + ' / 怪卡 ' + n.mob + ' / 日誌 ' + n.log +
        '\n          畫面 ' + n.view + ' / 地圖 ' + (n.map || '?') + ' / tick ' + (n.tk != null ? n.tk : '?') +
        (n.run ? ' / 戰鬥中' : '') + ' / 背包 ' + (n.inv != null ? n.inv + ' 件' : '?');
    });
    put('存檔健康', saveHealth);   // 擺在角色前面:它是「進度到底有沒有在存」,比其他欄位都急
    put('角色', charSummary);
    put('角色身分碼', identitySeeds);
    put('寵物歸屬', petOwnership);
    put('倉庫', warehouseSummary);
    put('離線錨點', offlineAnchors);
    put('血盟戰況', clanWarState);
    put('離線結算', offlineSettle);

    var ls = localStorageStats();
    if (!ls) out.localStorage = '❌ 讀取失敗(可能被瀏覽器擋掉)';
    else {
      var pct = (ls.total / LS_LIMIT * 100).toFixed(1);
      out.localStorage = kb(ls.total) + ' / 上限約 ' + mb(LS_LIMIT) + '(用了 ' + pct + '%)' +
        (ls.total > LS_LIMIT * 0.9 ? '  ⚠️ 快滿了,存檔可能寫不進去!' : '') +
        '\n          存檔 ' + ls.saves + ' 格。吃最多的:\n          ' +
        ls.top.map(function (t) { return '· ' + t[0] + '  ' + kb(t[1]); }).join('\n          ');
    }

    // Service Worker 狀態:沒被控制 = 圖不會走快取,全部走網路
    if (navigator.serviceWorker) {
      out.SW控制中 = navigator.serviceWorker.controller ? '是' : '❌ 否(圖不會走快取!)';
      jobs.push(navigator.serviceWorker.getRegistration().then(function (r) {
        if (!r) { out.SW註冊 = '❌ 無'; return; }
        out.SW註冊 = '有' + (r.waiting ? ' ⚠️ 有新版在等待接手' : '') + (r.installing ? ' ⏳ 安裝中' : '');
      }).catch(function () { out.SW註冊 = '讀取失敗'; }));
    } else out.SW控制中 = '瀏覽器不支援';

    // 這份 index.html 目前引用的 sw 版本(認得出「程式有沒有真的換版」)
    jobs.push(fetch('version.json', { cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(function (v) { out.版本 = '加掛版 ' + v.app + ' / ' + v.code + ' / ' + v.build; })
      .catch(function () { out.版本 = '讀不到 version.json'; }));

    // 配額:用量逼近配額時瀏覽器會開始丟東西
    if (navigator.storage && navigator.storage.estimate) {
      jobs.push(navigator.storage.estimate().then(function (e) {
        var pct = e.quota ? (e.usage / e.quota * 100).toFixed(1) : '?';
        out.儲存用量 = mb(e.usage) + ' / 配額 ' + mb(e.quota) + '(用了 ' + pct + '%)';
      }).catch(function () { out.儲存用量 = '讀取失敗'; }));
    }
    if (navigator.storage && navigator.storage.persisted) {
      jobs.push(navigator.storage.persisted().then(function (p) {
        out.持久化儲存 = p ? '是(不會被系統回收)' : '否(空間不足時可能被回收)';
      }).catch(function () {}));
    }

    jobs.push(bucketStats().then(function (bs) {
      if (!bs) { out.快取桶 = '瀏覽器不支援 Cache'; return; }
      if (!bs.length) { out.快取桶 = '❌ 一個都沒有(完全沒快取)'; return; }
      out.快取桶 = '\n          ' + bs.map(function (b) {
        if (b.err) return b.name + ': ⚠️ 數不出來 —— ' + b.err +
          (/too large/i.test(b.err) ? '\n            ↑ 這桶大到瀏覽器列舉不動。sw.js 的逐怪對帳用的是同一個呼叫,代表它在這台機器上每次載入都會拋錯掛掉。' : '');
        var extra = [];
        if (b.anim) extra.push('怪物幀 ' + b.anim);
        if (b.img) extra.push('圖 ' + b.img);
        return b.name + ': ' + b.total + ' 筆' + (extra.length ? '(' + extra.join(' / ') + ')' : '');
      }).join('\n          ');
    }));

    // 「怪物無記錄」有兩種完全不同的成因,講錯會嚇到人:
    //   (a) 真的沒對過 → 下次載入每隻怪都對不上 → 整包清掉重抓(要示警)
    //   (b) 圖桶大到 cache.keys() 拋 Operation too large → reconcileAnim 在寫記錄前就早退
    //       → 記錄永遠是空的,但它同時也一張都沒清(不會重抓,只是這台永遠對不了動畫的帳)
    //   (b) 要靠 SW 回報的 skipped 才分得出來,而那則訊息是非同步進來的 → 先占位,
    //   等 Promise.all 之後(ANIM_RECON 已到齊)再填,才不會誤報也不會打亂欄位順序。
    var HASH = null;
    out.對帳記錄 = '(計算中)';
    jobs.push(hashRecords().then(function (h) { HASH = h; }));

    return Promise.all(_jobs).then(function () {
      out.對帳記錄 = !HASH ? '❌ 讀取失敗' :
        ('怪物 ' + (HASH.anim !== null ? HASH.anim + ' 隻'
          : (ANIM_RECON && ANIM_RECON.skipped)
            ? '⏭️ 尚未建立(逐怪對帳被跳過,見下方;沒清任何圖、不會重抓)'
            : '❌ 無記錄(下次載入會整包重抓!)') +
         ' / 圖片 ' + (HASH.img === null ? '❌ 無記錄' : HASH.img + ' 張'));
      put('逐怪對帳', function () {
        if (!ANIM_RECON) return '(這次載入沒收到回報)';
        if (ANIM_RECON.skipped) return '⏭️ 跳過 —— ' + ANIM_RECON.skipped + '(✅ 修正版 SW 生效中:沒清任何圖)';
        return '清掉 ' + ANIM_RECON.evicted + ' 張';
      });
      out.最近錯誤 = ERRS.length ?
        '\n          ' + ERRS.map(function (e) { return '· [' + e.t + '] ' + e.kind + ': ' + e.msg + (e.src ? '  (' + e.src + ')' : ''); }).join('\n          ') :
        '(這次開啟後沒抓到;更早的或被 try/catch 吞掉的抓不到)';
      out.UA原始 = navigator.userAgent;
      return out;
    });
  }

  function fmt(o) {
    return Object.keys(o).map(function (k) {
      return k.padEnd ? (k + ':').padEnd(10, '　') + ' ' + o[k] : k + ': ' + o[k];
    }).join('\n');
  }

  function openModal() {
    if (_layer) return;   // 已開著就別再壓一層歷史(舊 _layer 會被覆寫成孤兒、永遠關不掉)
    buildModal();
    var body = document.getElementById('m-diag-body');
    body.textContent = '讀取中…';
    var modal = document.getElementById('m-diag-modal');
    modal.classList.add('open');
    if (window.AFK_UI && AFK_UI.openLayer) _layer = AFK_UI.openLayer(hideModal);
    collect().then(function (o) {
      var txt = fmt(o);
      body.textContent = txt;
      var btn = document.getElementById('m-diag-copy');
      btn.onclick = function () {
        var done = function () { btn.textContent = '✅ 已複製'; setTimeout(function () { btn.textContent = '📋 複製全部'; }, 1500); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback);
        else fallback();
        function fallback() {   // 手機/非安全環境的備援:選取讓使用者自己複製
          var r = document.createRange(); r.selectNodeContents(body);
          var s = getSelection(); s.removeAllRanges(); s.addRange(r);
          btn.textContent = '請長按選取複製';
        }
      };
      var sbtn = document.getElementById('m-diag-save');
      sbtn.onclick = function () {
        try {
          var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
          var name = 'afk-diag-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
            '-' + p(d.getHours()) + p(d.getMinutes()) + '.txt';   // 純 ASCII 檔名:中文檔名經通訊軟體轉傳常變亂碼
          var blob = new Blob(['﻿' + txt], { type: 'text/plain;charset=utf-8' });   // BOM:Windows 記事本開才不會整份中文變亂碼
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url; a.download = name; a.style.display = 'none';
          document.body.appendChild(a); a.click();
          setTimeout(function () { try { URL.revokeObjectURL(url); a.remove(); } catch (e) {} }, 2000);
          sbtn.textContent = '✅ 已下載';
          setTimeout(function () { sbtn.textContent = '💾 下載檔案'; }, 1500);
        } catch (e) {
          sbtn.textContent = '下載失敗,請用複製';
        }
      };
    }).catch(function (e) { body.textContent = '診斷失敗:' + e.message; });
  }

  var _layer = null;
  function hideModal() { var m = document.getElementById('m-diag-modal'); if (m) m.classList.remove('open'); _layer = null; }
  function closeModal() { if (_layer && window.AFK_UI) AFK_UI.closeLayer(_layer); else hideModal(); }

  function buildModal() {
    if (document.getElementById('m-diag-modal')) return;
    var m = document.createElement('div');
    m.id = 'm-diag-modal';
    m.innerHTML =
      '<div id="m-diag-card">' +
        '<div id="m-diag-head">' +
          '<span id="m-diag-title">🩺 快取診斷 <span id="m-diag-ver">' + DIAG_VER + '</span></span>' +
          '<button id="m-diag-close" title="關閉">✕</button>' +
        '</div>' +
        '<pre id="m-diag-body"></pre>' +
        '<div id="m-diag-foot">' +
          '<button id="m-diag-copy">📋 複製全部</button>' +
          '<button id="m-diag-save">💾 下載檔案</button>' +
          '<span id="m-diag-note">回報問題時,把這份貼給維護者</span>' +
        '</div>' +
      '</div>';
    document.body.appendChild(m);
    document.getElementById('m-diag-close').addEventListener('click', closeModal);
    m.addEventListener('click', function (e) { if (e.target === m) closeModal(); });
  }

  function injectCSS() {
    if (document.getElementById('m-diag-style')) return;
    var s = document.createElement('style');
    s.id = 'm-diag-style';
    s.textContent =
      '#m-diag-modal{position:fixed;inset:0;background:rgba(0,0,0,.72);z-index:100000;display:none;align-items:center;justify-content:center;padding:12px}' +
      '#m-diag-modal.open{display:flex}' +
      '#m-diag-card{background:#111827;border:1px solid #374151;border-radius:12px;max-width:640px;width:100%;max-height:86vh;display:flex;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.6)}' +
      '#m-diag-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid #374151}' +
      '#m-diag-title{color:#fbbf24;font-weight:700}' +
      '#m-diag-ver{color:#6b7280;font-weight:400;font-size:11px;font-family:monospace}' +
      '#m-diag-close{color:#9ca3af;background:none;border:0;font-size:18px;cursor:pointer;padding:2px 6px}' +
      '#m-diag-body{margin:0;padding:12px 14px;overflow:auto;color:#e5e7eb;font-size:12px;line-height:1.65;white-space:pre-wrap;word-break:break-all;flex:1}' +
      '#m-diag-foot{display:flex;align-items:center;gap:10px;padding:10px 14px;border-top:1px solid #374151}' +
      '#m-diag-copy,#m-diag-save{background:#1d4ed8;color:#fff;border:0;border-radius:6px;padding:6px 12px;font-size:13px;cursor:pointer;flex:none}' +
      '#m-diag-save{background:#047857}' +
      '#m-diag-note{color:#6b7280;font-size:11px}' +
      '@media(max-width:420px){#m-diag-foot{flex-wrap:wrap}#m-diag-note{width:100%;order:3}}';
    document.head.appendChild(s);
  }

  function init() {
    if (!document.getElementById('main-menu')) { console.warn('[AFK-diag] 找不到 #main-menu,診斷停用。'); return; }
    injectCSS();
    window.AFK_SETTINGS = window.AFK_SETTINGS || { _items: [], add: function (it) { this._items.push(it); } };
    AFK_SETTINGS.add({ label: '🩺 快取診斷', onClick: openModal });
    console.log('[AFK-diag] hooks OK');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
    } catch (e) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[L1_SAVE_ENGINE:afk-diag.js]', e);
    }
    }

    return {
        MODULES: MODULES,
        count: MODULES.length
    };
});
