/**
 * mod/mod-squad-cmd.js — v2.1.0 (MOD-07) 王族傭兵戰術指揮中心
 *
 * - 無 DOM 依賴純邏輯核心（UMD：Node 單元測試與瀏覽器共用）
 * - 5 套預設編隊戰術模板（對接 2D 討伐殿堂 assist / guard / hold）
 * - 成員歷史戰績累計帳本（battleId 去重、零除防護、獨立 IndexedDB 降級儲存）
 * - 安全換裝前置檢核器（鎖定保護、職業適性、UID 唯一性、對稱夾強化上限守恆驗證）
 * - 嚴守 AFK_TOGGLES 逃生門契約，關閉後退回原版預設行為
 */
(function (root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    if (root && typeof window !== 'undefined') {
        root.MOD_SQUAD_CMD = api;
        try {
            if (typeof document !== 'undefined' && api && typeof api.installBrowserHooks === 'function') {
                api.installBrowserHooks();
            }
        } catch (e) {
            try { console.warn('[MOD_SQUAD_CMD] installBrowserHooks 異常:', e); } catch (_) {}
        }
    }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    var TOGGLE_ID = 'mod_squad_cmd';
    var TPL_LS_KEY = 'mod_squad_cmd_tpl_v1';
    var PREFS_LS_PREFIX = 'mod_squad_tactics_prefs_v2_';
    var IDB_NAME = 'mod_squad_ledger_db_v1';
    var IDB_STORE = 'state';
    var MAX_SEEN_BATTLES = 500;

    var VALID_TACTICS = Object.freeze(['assist', 'guard', 'hold']);
    var TEMPLATE_ORDER = Object.freeze(['balanced', 'burst', 'tank', 'sustain', 'boss']);
    var CUSTOM_TEMPLATE_ID = 'custom';
    var ALL_TEMPLATE_IDS = Object.freeze(['balanced', 'burst', 'tank', 'sustain', 'boss', 'custom']);
    var VALID_MEMBER_ORDERS = Object.freeze(['template', 'focus', 'free', 'guard', 'support', 'hold']);
    var MEMBER_ORDER_LABELS = Object.freeze({
        template: '跟隨模板',
        focus: '集火',
        free: '自由攻擊',
        guard: '護衛',
        support: '支援',
        hold: '待命'
    });
    var HEAL_SOURCE_LABELS = Object.freeze({
        member: '沿用隊員設定',
        template: '跟隨模板'
    });

    var SQUAD_TEMPLATES = Object.freeze({
        balanced: Object.freeze({
            id: 'balanced',
            label: '均衡推進',
            tacticMode: 'assist',
            healThresholdPct: 55,
            focusLeader: true,
            preferAttackSkill: false,
            priorityRescue: false,
            reserveMpPct: 0,
            targetPriority: 'leader',
            desc: '跟隨隊長目標推進，目標失效時回退原選敵流程，建議治療線 55%。'
        }),
        burst: Object.freeze({
            id: 'burst',
            label: '極致輸出',
            tacticMode: 'assist',
            healThresholdPct: 45,
            focusLeader: true,
            preferAttackSkill: true,
            priorityRescue: false,
            reserveMpPct: 0,
            targetPriority: 'leader',
            desc: '集火隊長目標，非緊急時優先施放可用攻擊技能，建議治療線 45%。'
        }),
        tank: Object.freeze({
            id: 'tank',
            label: '重裝坦克',
            tacticMode: 'guard',
            healThresholdPct: 55,
            focusLeader: false,
            preferAttackSkill: false,
            priorityRescue: false,
            reserveMpPct: 0,
            targetPriority: 'guard_backline',
            desc: '前衛優先處理正在攻擊後排的敵人，具護衛技能時優先維持，建議治療線 55%。'
        }),
        sustain: Object.freeze({
            id: 'sustain',
            label: '高壓續航',
            tacticMode: 'guard',
            healThresholdPct: 70,
            focusLeader: false,
            preferAttackSkill: false,
            priorityRescue: true,
            reserveMpPct: 0,
            targetPriority: 'leader',
            desc: '優先救援最低血量比例的可治療隊員，再進行一般支援，建議治療線 70%。'
        }),
        boss: Object.freeze({
            id: 'boss',
            label: 'BOSS 討伐專攻',
            tacticMode: 'guard',
            healThresholdPct: 60,
            focusLeader: false,
            preferAttackSkill: false,
            priorityRescue: false,
            reserveMpPct: 0,
            targetPriority: 'boss',
            desc: '優先鎖定存活且可攻擊的首領，無首領時退回均衡選敵，建議治療線 60%。'
        })
    });

    var TRANSFER_REASON_LABELS = Object.freeze({
        ok: '檢核通過，可安全轉移（件數與強化守恆）',
        missing_target: '找不到目標隊員或缺少職業欄位',
        missing_source: '找不到來源裝備資料',
        unknown_item: '物品資料庫查無此裝備編號',
        locked_item: '該裝備已鎖定，請先解鎖再執行轉移',
        class_mismatch: '該同伴職業無法穿戴此裝備',
        not_in_bag: '背包中找不到這件裝備',
        duplicate_uid: '偵測到重複裝備項目（背包重複或同伴已持有）',
        conservation_failed: '轉移前後數量守恆檢核未通過，已攔截'
    });

    var memTemplateId = 'balanced';
    var prefsCache = Object.create(null);
    var sessionMemberOrders = Object.create(null);
    var sessionGuardTargets = Object.create(null);
    var runtimeStates = Object.create(null);
    var persistStatusByScope = Object.create(null);
    var lastPersistStatus = { ok: true, persistent: true, degraded: false, reason: 'ok', message: '' };
    var idleTickCache = { scopeKey: '', tick: -1, decision: null };

    var DEFAULT_TEAM_AURA_SKILLS = Object.freeze(['sk_elf_earthbless', 'sk_royal_burnweapon', 'sk_royal_shield', 'sk_elf_dancefire']);
    var DEFAULT_TEAM_SHARE_BUFFS = Object.freeze([
        'sk_holy_wpn', 'sk_dex_up', 'sk_haste_spell', 'sk_greater_haste', 'sk_bless_wpn', 'sk_str_up',
        'sk_holy_barrier', 'sk_illu_ogre', 'sk_illu_focus', 'sk_illu_lich', 'sk_illu_golem', 'sk_illu_avatar',
        'sk_elf_watervital', 'sk_elf_windshot', 'sk_elf_earthshield', 'sk_elf_preciseshot', 'sk_elf_stormeye', 'sk_heal_energy_storm'
    ]);
    var DISPEL_SKILL_IDS = Object.freeze(['sk_antidote', 'sk_holy_light', 'sk_cancel']);
    var GUARD_SKILL_IDS = Object.freeze(['sk_solid_shield', 'sk_reduction_armor', 'sk_counter_barrier']);

    function isEnabled() {
        return !root.AFK_TOGGLES || root.AFK_TOGGLES.enabled(TOGGLE_ID);
    }

    function finiteOr0(v) {
        var n = Number(v);
        return Number.isFinite(n) ? n : 0;
    }

    function clampPct(v, defVal) {
        var n = Number(v);
        if (!Number.isFinite(n)) return defVal;
        return Math.max(0, Math.min(100, Math.round(n)));
    }

    function isValidTemplateId(id, allowCustom) {
        if (id && SQUAD_TEMPLATES[id]) return true;
        return !!(allowCustom && id === CUSTOM_TEMPLATE_ID);
    }

    function readLegacyTemplateId() {
        try {
            if (typeof localStorage !== 'undefined') {
                var saved = localStorage.getItem(TPL_LS_KEY);
                if (saved && SQUAD_TEMPLATES[saved]) return saved;
            }
        } catch (e) {}
        return SQUAD_TEMPLATES[memTemplateId] ? memTemplateId : 'balanced';
    }

    function isSandboxRuntime(opts) {
        if (opts && typeof opts.sandbox === 'boolean') return opts.sandbox;
        if (opts && opts.formalMode === false) return true;
        try {
            if (root.MOD_SANDBOX_RULES && typeof root.MOD_SANDBOX_RULES.isActive === 'function' && root.MOD_SANDBOX_RULES.isActive()) {
                return true;
            }
        } catch (e) {}
        return false;
    }

    function resolveLivePlayer(opts) {
        if (opts && opts.player !== undefined) return opts.player;
        try {
            if (typeof player !== 'undefined' && player && player.cls) return player;
        } catch (e) {}
        if (root && root.player && root.player.cls) return root.player;
        return null;
    }

    function resolveRoleIdentity(p) {
        if (!p || !p.cls) return '';
        if (p.enSeed) return 'seed:' + String(p.enSeed);
        if (p.name) return 'legacy:' + String(p.cls) + '|' + String(p.name);
        return '';
    }

    /**
     * 依模式（normal / classic / sandbox）與角色穩定身分建立偏好隔離區。
     * 無穩定身分時標記 persistent: false，僅保留於本次工作階段。
     */
    function resolveRoleStorageScope(opts) {
        opts = opts || {};
        var sandbox = isSandboxRuntime(opts);
        var p = resolveLivePlayer(opts);
        var mode = sandbox ? 'sandbox' : ((opts.classicMode != null ? opts.classicMode : !!(p && p.classicMode)) ? 'classic' : 'normal');
        var roleId = opts.roleId != null ? String(opts.roleId) : resolveRoleIdentity(p);
        if (!roleId) {
            return {
                mode: mode,
                roleId: '',
                scopeKey: mode + ':session',
                storageKey: '',
                persistent: false,
                sandbox: sandbox
            };
        }
        var scopeKey = mode + ':' + roleId;
        return {
            mode: mode,
            roleId: roleId,
            scopeKey: scopeKey,
            storageKey: PREFS_LS_PREFIX + scopeKey,
            persistent: true,
            sandbox: sandbox
        };
    }

    /**
     * 產生隊員穩定身分：
     * - 傭兵：優先 enSeed，次選 slot+cls+name，缺資料則為 session 暫存
     * - 寵物：優先 uid，缺資料則為 session 暫存
     * - 召喚獸：一律為 session 暫存（離場即清除）
     */
    function resolveMemberStableId(member, kind) {
        if (!member) return '';
        if (member.stableId) return String(member.stableId);
        var k = String(kind || member.kind || 'merc');
        if (k === 'summon') {
            return 'session:sum:' + String(member.uid != null ? member.uid : (member.skId || member.form || 'tmp'));
        }
        if (k === 'pet') {
            if (member.uid != null && String(member.uid) !== '') {
                return 'pet:uid:' + String(member.uid);
            }
            return 'session:pet:' + String(member.form || member.name || 'tmp');
        }
        if (member.enSeed) {
            return 'merc:seed:' + String(member.enSeed);
        }
        if (member._slot != null && member.cls) {
            return 'merc:slot:' + String(member._slot) + ':' + String(member.cls) + ':' + String(member._allyName || member.name || '');
        }
        if (member.uid != null && String(member.uid).indexOf('preset_') === 0) {
            return 'session:merc:' + String(member.uid);
        }
        if (member.uid != null && String(member.uid) !== '') {
            return 'merc:uid:' + String(member.uid);
        }
        return 'session:merc:' + String(member._allyName || member.name || 'tmp');
    }

    function isSessionMemberId(stableId) {
        return typeof stableId === 'string' && stableId.indexOf('session:') === 0;
    }

    function createCustomFromTemplate(baseId) {
        var base = SQUAD_TEMPLATES[baseId] || SQUAD_TEMPLATES.balanced;
        return {
            baseTemplateId: base.id,
            focusLeader: !!base.focusLeader,
            priorityRescue: !!base.priorityRescue,
            healThresholdPct: clampPct(base.healThresholdPct, 55),
            reserveMpPct: clampPct(base.reserveMpPct, 0)
        };
    }

    function createDefaultPrefs(legacyTemplateId) {
        var baseId = isValidTemplateId(legacyTemplateId, false) ? legacyTemplateId : 'balanced';
        return {
            version: 2,
            templateId: baseId,
            applyToIdle: false,
            autoSwitch: false,
            priorityRescue: false,
            reserveMpPct: 0,
            healThresholdSource: 'member',
            custom: createCustomFromTemplate(baseId),
            memberOrders: {},
            guardTargets: {}
        };
    }

    function sanitizePrefs(raw, legacyTemplateId) {
        var def = createDefaultPrefs(legacyTemplateId);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return { prefs: def, corrupted: raw != null };
        }
        var tplId = isValidTemplateId(raw.templateId, true) ? raw.templateId : def.templateId;
        var baseForCustom = (raw.custom && isValidTemplateId(raw.custom.baseTemplateId, false))
            ? raw.custom.baseTemplateId
            : (SQUAD_TEMPLATES[tplId] ? tplId : def.templateId);
        var baseCustom = createCustomFromTemplate(baseForCustom);
        var rawCustom = (raw.custom && typeof raw.custom === 'object') ? raw.custom : {};
        var cleanOrders = {};
        if (raw.memberOrders && typeof raw.memberOrders === 'object' && !Array.isArray(raw.memberOrders)) {
            var oKeys = Object.keys(raw.memberOrders);
            for (var oi = 0; oi < oKeys.length; oi++) {
                var ok = oKeys[oi];
                if (!ok || isSessionMemberId(ok)) continue;
                var ov = String(raw.memberOrders[ok] || '');
                if (VALID_MEMBER_ORDERS.indexOf(ov) >= 0 && ov !== 'template') {
                    cleanOrders[ok] = ov;
                }
            }
        }
        var cleanGuards = {};
        if (raw.guardTargets && typeof raw.guardTargets === 'object' && !Array.isArray(raw.guardTargets)) {
            var gKeys = Object.keys(raw.guardTargets);
            for (var gi = 0; gi < gKeys.length; gi++) {
                var gk = gKeys[gi];
                if (!gk || isSessionMemberId(gk)) continue;
                var gv = String(raw.guardTargets[gk] || '');
                if (gv) cleanGuards[gk] = gv;
            }
        }
        return {
            corrupted: false,
            prefs: {
                version: 2,
                templateId: tplId,
                applyToIdle: !!raw.applyToIdle,
                autoSwitch: !!raw.autoSwitch,
                priorityRescue: !!raw.priorityRescue,
                reserveMpPct: clampPct(raw.reserveMpPct, 0),
                healThresholdSource: raw.healThresholdSource === 'template' ? 'template' : 'member',
                custom: {
                    baseTemplateId: baseForCustom,
                    focusLeader: rawCustom.focusLeader != null ? !!rawCustom.focusLeader : baseCustom.focusLeader,
                    priorityRescue: rawCustom.priorityRescue != null ? !!rawCustom.priorityRescue : baseCustom.priorityRescue,
                    healThresholdPct: clampPct(rawCustom.healThresholdPct, baseCustom.healThresholdPct),
                    reserveMpPct: clampPct(rawCustom.reserveMpPct, baseCustom.reserveMpPct)
                },
                memberOrders: cleanOrders,
                guardTargets: cleanGuards
            }
        };
    }

    function clonePrefs(p) {
        return {
            version: 2,
            templateId: p.templateId,
            applyToIdle: !!p.applyToIdle,
            autoSwitch: !!p.autoSwitch,
            priorityRescue: !!p.priorityRescue,
            reserveMpPct: clampPct(p.reserveMpPct, 0),
            healThresholdSource: p.healThresholdSource === 'template' ? 'template' : 'member',
            custom: Object.assign({}, p.custom),
            memberOrders: Object.assign({}, p.memberOrders),
            guardTargets: Object.assign({}, p.guardTargets)
        };
    }

    function loadPrefs(scopeOpts) {
        var scope = resolveRoleStorageScope(scopeOpts);
        if (prefsCache[scope.scopeKey]) {
            return clonePrefs(prefsCache[scope.scopeKey]);
        }
        var legacyTpl = scope.sandbox ? 'balanced' : readLegacyTemplateId();
        var result = { prefs: createDefaultPrefs(legacyTpl), corrupted: false };
        var nextStatus = {
            ok: true,
            persistent: scope.persistent,
            degraded: false,
            reason: scope.persistent ? 'ok' : 'session_only',
            message: scope.persistent ? '' : '目前角色無穩定身分，戰術偏好僅保留於本次工作階段。'
        };
        if (scope.persistent && typeof localStorage !== 'undefined') {
            try {
                var rawStr = localStorage.getItem(scope.storageKey);
                if (rawStr != null) {
                    var parsed = JSON.parse(rawStr);
                    result = sanitizePrefs(parsed, legacyTpl);
                    if (result.corrupted) {
                        nextStatus = {
                            ok: false,
                            persistent: false,
                            degraded: true,
                            reason: 'corrupted_prefs',
                            message: '偵測到戰術偏好設定損毀，已暫時回退為預設值（未覆寫原紀錄）。'
                        };
                    }
                }
            } catch (e) {
                result = { prefs: createDefaultPrefs('balanced'), corrupted: true };
                nextStatus = {
                    ok: false,
                    persistent: false,
                    degraded: true,
                    reason: 'read_failed',
                    message: '讀取戰術偏好失敗，已回退預設值並僅保留於本次工作階段。'
                };
            }
        }
        persistStatusByScope[scope.scopeKey] = nextStatus;
        lastPersistStatus = Object.assign({}, nextStatus);
        prefsCache[scope.scopeKey] = clonePrefs(result.prefs);
        return clonePrefs(result.prefs);
    }

    function savePrefs(nextPrefs, scopeOpts) {
        var scope = resolveRoleStorageScope(scopeOpts);
        var legacyTpl = scope.sandbox ? 'balanced' : readLegacyTemplateId();
        var clean = sanitizePrefs(nextPrefs, legacyTpl).prefs;
        prefsCache[scope.scopeKey] = clonePrefs(clean);
        idleTickCache.tick = -1;

        if (!scope.persistent) {
            lastPersistStatus = {
                ok: true,
                persistent: false,
                degraded: false,
                reason: 'session_only',
                message: '目前角色無穩定身分，戰術偏好僅保留於本次工作階段。'
            };
            persistStatusByScope[scope.scopeKey] = Object.assign({}, lastPersistStatus);
            return { ok: true, persistent: false, prefs: clonePrefs(clean), status: Object.assign({}, lastPersistStatus) };
        }
        try {
            if (typeof localStorage === 'undefined') {
                throw new Error('localStorage unavailable');
            }
            localStorage.setItem(scope.storageKey, JSON.stringify(clean));
            lastPersistStatus = {
                ok: true,
                persistent: true,
                degraded: false,
                reason: 'ok',
                message: '偏好已保存。'
            };
            persistStatusByScope[scope.scopeKey] = Object.assign({}, lastPersistStatus);
            return { ok: true, persistent: true, prefs: clonePrefs(clean), status: Object.assign({}, lastPersistStatus) };
        } catch (e) {
            lastPersistStatus = {
                ok: false,
                persistent: false,
                degraded: true,
                reason: 'write_failed',
                message: '無法寫入本機儲存空間，本次戰術變更僅於此次工作階段生效。'
            };
            persistStatusByScope[scope.scopeKey] = Object.assign({}, lastPersistStatus);
            return { ok: false, persistent: false, prefs: clonePrefs(clean), status: Object.assign({}, lastPersistStatus) };
        }
    }

    function updatePrefs(patch, scopeOpts) {
        var cur = loadPrefs(scopeOpts);
        if (patch && typeof patch === 'object') {
            if (patch.templateId !== undefined && isValidTemplateId(patch.templateId, true)) {
                cur.templateId = patch.templateId;
            }
            if (patch.applyToIdle !== undefined) cur.applyToIdle = !!patch.applyToIdle;
            if (patch.autoSwitch !== undefined) cur.autoSwitch = !!patch.autoSwitch;
            if (patch.priorityRescue !== undefined) {
                cur.priorityRescue = !!patch.priorityRescue;
                if (cur.templateId === CUSTOM_TEMPLATE_ID && cur.custom) {
                    cur.custom.priorityRescue = cur.priorityRescue;
                }
            }
            if (patch.reserveMpPct !== undefined) {
                cur.reserveMpPct = clampPct(patch.reserveMpPct, cur.reserveMpPct);
                if (cur.templateId === CUSTOM_TEMPLATE_ID && cur.custom) {
                    cur.custom.reserveMpPct = cur.reserveMpPct;
                }
            }
            if (patch.healThresholdSource !== undefined) {
                cur.healThresholdSource = patch.healThresholdSource === 'template' ? 'template' : 'member';
            }
            if (patch.custom && typeof patch.custom === 'object') {
                cur.custom = Object.assign({}, cur.custom, patch.custom);
                if (cur.templateId === CUSTOM_TEMPLATE_ID) {
                    if (patch.custom.priorityRescue !== undefined) cur.priorityRescue = !!cur.custom.priorityRescue;
                    if (patch.custom.reserveMpPct !== undefined) cur.reserveMpPct = clampPct(cur.custom.reserveMpPct, cur.reserveMpPct);
                }
            }
            if (patch.memberOrders && typeof patch.memberOrders === 'object') {
                cur.memberOrders = Object.assign({}, cur.memberOrders, patch.memberOrders);
            }
            if (patch.guardTargets && typeof patch.guardTargets === 'object') {
                cur.guardTargets = Object.assign({}, cur.guardTargets, patch.guardTargets);
            }
        }
        return savePrefs(cur, scopeOpts);
    }

    function clearPrefsCache() {
        prefsCache = Object.create(null);
        persistStatusByScope = Object.create(null);
        idleTickCache = { scopeKey: '', tick: -1, decision: null };
    }

    function getLastPersistStatus(scopeOpts) {
        if (scopeOpts || (typeof player !== 'undefined' && player && player.cls)) {
            var scope = resolveRoleStorageScope(scopeOpts);
            if (persistStatusByScope[scope.scopeKey]) {
                return Object.assign({}, persistStatusByScope[scope.scopeKey]);
            }
        }
        return Object.assign({}, lastPersistStatus);
    }

    function getMemberOrder(memberStableId, scopeOpts) {
        if (!memberStableId) return 'template';
        var scope = resolveRoleStorageScope(scopeOpts);
        if (isSessionMemberId(memberStableId)) {
            var smap = sessionMemberOrders[scope.scopeKey];
            return (smap && smap[memberStableId]) || 'template';
        }
        var prefs = loadPrefs(scopeOpts);
        return (prefs.memberOrders && prefs.memberOrders[memberStableId]) || 'template';
    }

    function setMemberOrder(memberStableId, order, scopeOpts) {
        if (!memberStableId || VALID_MEMBER_ORDERS.indexOf(order) < 0) {
            return { ok: false, reason: 'invalid_order' };
        }
        var scope = resolveRoleStorageScope(scopeOpts);
        if (isSessionMemberId(memberStableId)) {
            if (!sessionMemberOrders[scope.scopeKey]) sessionMemberOrders[scope.scopeKey] = Object.create(null);
            if (order === 'template') delete sessionMemberOrders[scope.scopeKey][memberStableId];
            else sessionMemberOrders[scope.scopeKey][memberStableId] = order;
            idleTickCache.tick = -1;
            return { ok: true, persistent: false, order: order };
        }
        var prefs = loadPrefs(scopeOpts);
        if (order === 'template') delete prefs.memberOrders[memberStableId];
        else prefs.memberOrders[memberStableId] = order;
        var res = savePrefs(prefs, scopeOpts);
        return { ok: res.ok, persistent: res.persistent, order: order, status: res.status };
    }

    function getMemberGuardTarget(memberStableId, scopeOpts) {
        if (!memberStableId) return 'leader';
        var scope = resolveRoleStorageScope(scopeOpts);
        if (isSessionMemberId(memberStableId)) {
            var smap = sessionGuardTargets[scope.scopeKey];
            return (smap && smap[memberStableId]) || 'leader';
        }
        var prefs = loadPrefs(scopeOpts);
        return (prefs.guardTargets && prefs.guardTargets[memberStableId]) || 'leader';
    }

    function setMemberGuardTarget(memberStableId, targetId, scopeOpts) {
        if (!memberStableId) return { ok: false, reason: 'invalid_member' };
        var tgt = String(targetId || 'leader');
        var scope = resolveRoleStorageScope(scopeOpts);
        if (isSessionMemberId(memberStableId)) {
            if (!sessionGuardTargets[scope.scopeKey]) sessionGuardTargets[scope.scopeKey] = Object.create(null);
            if (tgt === 'leader') delete sessionGuardTargets[scope.scopeKey][memberStableId];
            else sessionGuardTargets[scope.scopeKey][memberStableId] = tgt;
            idleTickCache.tick = -1;
            return { ok: true, persistent: false, guardTarget: tgt };
        }
        var prefs = loadPrefs(scopeOpts);
        if (tgt === 'leader') delete prefs.guardTargets[memberStableId];
        else prefs.guardTargets[memberStableId] = tgt;
        var res = savePrefs(prefs, scopeOpts);
        return { ok: res.ok, persistent: res.persistent, guardTarget: tgt, status: res.status };
    }

    function pruneSessionMemberOrders(aliveSessionIds, scopeOpts) {
        var scope = resolveRoleStorageScope(scopeOpts);
        var smap = sessionMemberOrders[scope.scopeKey];
        var gmap = sessionGuardTargets[scope.scopeKey];
        var aliveSet = new Set(Array.isArray(aliveSessionIds) ? aliveSessionIds : []);
        if (smap) {
            Object.keys(smap).forEach(function (k) {
                if (!aliveSet.has(k)) delete smap[k];
            });
        }
        if (gmap) {
            Object.keys(gmap).forEach(function (k) {
                if (!aliveSet.has(k)) delete gmap[k];
            });
        }
    }

    function getActiveTemplateId(scopeOpts) {
        var scope = resolveRoleStorageScope(scopeOpts);
        if (scope.persistent || scope.sandbox || prefsCache[scope.scopeKey]) {
            var p = loadPrefs(scopeOpts);
            if (p && isValidTemplateId(p.templateId, true)) return p.templateId;
        }
        return readLegacyTemplateId();
    }

    function setActiveTemplateId(id, scopeOpts) {
        if (!isValidTemplateId(id, true)) {
            return { ok: false, reason: 'invalid_template' };
        }
        var cur = loadPrefs(scopeOpts);
        if (id === CUSTOM_TEMPLATE_ID && cur.templateId !== CUSTOM_TEMPLATE_ID) {
            var baseId = SQUAD_TEMPLATES[cur.templateId] ? cur.templateId : cur.custom.baseTemplateId;
            var nextCustom = createCustomFromTemplate(baseId);
            nextCustom.priorityRescue = !!(nextCustom.priorityRescue || cur.priorityRescue);
            nextCustom.reserveMpPct = Math.max(nextCustom.reserveMpPct || 0, clampPct(cur.reserveMpPct, 0));
            cur.custom = nextCustom;
            cur.priorityRescue = nextCustom.priorityRescue;
            cur.reserveMpPct = nextCustom.reserveMpPct;
        }
        cur.templateId = id;
        // 手動選擇立即退出自動模式
        cur.autoSwitch = false;
        var scope = resolveRoleStorageScope(scopeOpts);
        if (SQUAD_TEMPLATES[id] && !scope.persistent && !scope.sandbox) {
            memTemplateId = id;
            try {
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem(TPL_LS_KEY, id);
                }
            } catch (e) {}
        }
        var saved = savePrefs(cur, scopeOpts);
        return { ok: true, templateId: id, persistent: saved.persistent, status: saved.status };
    }

    function resolveTemplateConfig(templateId, prefs) {
        if (templateId === CUSTOM_TEMPLATE_ID) {
            var c = (prefs && prefs.custom) ? prefs.custom : createCustomFromTemplate('balanced');
            var base = SQUAD_TEMPLATES[c.baseTemplateId] || SQUAD_TEMPLATES.balanced;
            return {
                id: CUSTOM_TEMPLATE_ID,
                label: '自訂戰術',
                tacticMode: c.focusLeader ? 'assist' : base.tacticMode,
                healThresholdPct: clampPct(c.healThresholdPct, base.healThresholdPct),
                focusLeader: !!c.focusLeader,
                preferAttackSkill: base.preferAttackSkill,
                priorityRescue: !!c.priorityRescue,
                reserveMpPct: clampPct(c.reserveMpPct, 0),
                targetPriority: c.focusLeader ? 'leader' : base.targetPriority,
                desc: '以「' + base.label + '」為起點的自訂參數設定。'
            };
        }
        var tpl = SQUAD_TEMPLATES[templateId] || SQUAD_TEMPLATES.balanced;
        var extraPriorityRescue = !!(prefs && prefs.priorityRescue);
        var extraReserveMp = prefs ? clampPct(prefs.reserveMpPct, 0) : 0;
        return {
            id: tpl.id,
            label: tpl.label,
            tacticMode: tpl.tacticMode,
            healThresholdPct: tpl.healThresholdPct,
            focusLeader: !!tpl.focusLeader,
            preferAttackSkill: !!tpl.preferAttackSkill,
            priorityRescue: !!(tpl.priorityRescue || extraPriorityRescue),
            reserveMpPct: Math.max(tpl.reserveMpPct || 0, extraReserveMp),
            targetPriority: tpl.targetPriority,
            desc: tpl.desc
        };
    }

    function getActiveTemplate(scopeOpts) {
        if (!isEnabled()) return null;
        var prefs = loadPrefs(scopeOpts);
        return resolveTemplateConfig(prefs.templateId, prefs);
    }

    function isSkillElemAllowed(member, sk, sid) {
        if (!sk) return true;
        if (!sk.reqEle && !sk.reqEleAny) return true;
        if (member && Array.isArray(member.grantedSkills) && member.grantedSkills.indexOf(sid) >= 0) return true;
        var ele = (member && member.elfEle) || '';
        if (sk.reqEle && ele !== sk.reqEle) return false;
        if (sk.reqEleAny && !ele) return false;
        return true;
    }

    function isMercAutoSkillEnabled(member, sid) {
        if (!member || !sid) return false;
        if (member._autoBuff && Object.prototype.hasOwnProperty.call(member._autoBuff, sid)) {
            return !!member._autoBuff[sid];
        }
        if (member.config && member.config.autoBuffSkills && Object.prototype.hasOwnProperty.call(member.config.autoBuffSkills, sid)) {
            return !!member.config.autoBuffSkills[sid];
        }
        return false;
    }

    function isKnownTeamAura(sid) {
        if (typeof TEAM_AURA_SKILLS !== 'undefined' && TEAM_AURA_SKILLS && typeof TEAM_AURA_SKILLS.indexOf === 'function') {
            return TEAM_AURA_SKILLS.indexOf(sid) >= 0;
        }
        return DEFAULT_TEAM_AURA_SKILLS.indexOf(sid) >= 0;
    }

    function isKnownTeamShareBuff(sid) {
        if (typeof TEAM_SHARE_BUFFS !== 'undefined' && TEAM_SHARE_BUFFS && typeof TEAM_SHARE_BUFFS.has === 'function') {
            return TEAM_SHARE_BUFFS.has(sid);
        }
        return DEFAULT_TEAM_SHARE_BUFFS.indexOf(sid) >= 0;
    }

    /**
     * 判斷某單位的技能能力與可用指令清單（對齊 js/00-data.js 與 js/01-drops-config.js 真實鍵值）
     */
    function getMemberCapabilities(member, kind, dbSkills) {
        var k = String(kind || (member && member.kind) || 'merc');
        var skDb = dbSkills || ((typeof DB !== 'undefined' && DB && DB.skills) ? DB.skills : {});
        var hasHeal = false;
        var hasSupport = false;
        var hasAttackSkill = false;
        var hasGuardSkill = false;
        var isFrontline = true;

        if (k === 'pet' || k === 'summon') {
            hasHeal = false;
            hasSupport = false;
            hasAttackSkill = k === 'pet';
            hasGuardSkill = false;
            isFrontline = true;
        } else if (member) {
            var cls = String(member.cls || '');
            isFrontline = !(cls === 'mage' || cls === '法師' || cls === 'elf' || cls === '妖精' || cls === 'illusion' || cls === '幻術士' || member.attackKind === 'ranged' || member.attackKind === 'mage');
            if (member.canHeal === true) {
                hasHeal = true;
                hasSupport = true;
            }
            if (member._healSkill) {
                var hsk = skDb[member._healSkill];
                if (hsk) {
                    var isTrueHeal = hsk.type === 'heal' && !hsk.autoBuff && !hsk.hot && DISPEL_SKILL_IDS.indexOf(member._healSkill) === -1;
                    if (isTrueHeal && isSkillElemAllowed(member, hsk, member._healSkill)) {
                        hasHeal = true;
                        hasSupport = true;
                    }
                } else if (DISPEL_SKILL_IDS.indexOf(member._healSkill) === -1) {
                    hasHeal = true;
                    hasSupport = true;
                }
            }
            if (member._atkSkill) {
                var ask = skDb[member._atkSkill];
                if (!ask || ask.type === 'atk') hasAttackSkill = true;
            }
            if (member._setIron5) hasGuardSkill = true;
            var skills = Array.isArray(member.skills) ? member.skills : [];
            for (var i = 0; i < skills.length; i++) {
                var sid = skills[i];
                var d = skDb[sid];
                if (!isSkillElemAllowed(member, d, sid)) continue;
                var isDispel = DISPEL_SKILL_IDS.indexOf(sid) >= 0;
                var isHot = !!(d && d.hot && d.autoBuff);
                var isSupportAura = isKnownTeamAura(sid) || isKnownTeamShareBuff(sid);
                if (d && d.type === 'heal' && !d.autoBuff && !d.hot && !isDispel) {
                    // 單體或全隊治癒技能需設為目前 _healSkill 才會主動治療，避免僅學過卻未裝備/選用被誤判
                    if (member.canHeal === true) {
                        hasHeal = true;
                        hasSupport = true;
                    }
                }
                if ((isDispel || isHot || isSupportAura) && isMercAutoSkillEnabled(member, sid)) {
                    hasSupport = true;
                }
                if (GUARD_SKILL_IDS.indexOf(sid) >= 0 && isMercAutoSkillEnabled(member, sid)) {
                    hasGuardSkill = true;
                }
            }
        }

        var disabledOrders = {};
        if (!hasHeal && !hasSupport) {
            disabledOrders.support = (k === 'pet')
                ? '寵物沒有治療或輔助技能'
                : ((k === 'summon') ? '召喚獸沒有治療或輔助技能' : '此隊員沒有已啟用的治療、增益或淨化技能');
        }
        return {
            kind: k,
            isFrontline: isFrontline,
            hasHealSkill: hasHeal,
            hasSupportSkill: hasSupport,
            hasAttackSkill: hasAttackSkill,
            hasGuardSkill: hasGuardSkill,
            disabledOrders: disabledOrders
        };
    }

    /**
     * 魔力保留檢核（純函式）：
     * 會使施放後 MP 低於保留量的非緊急技能跳過；
     * 僅開啟優先救援且隊員 HP <= 25% 時可為治療動用保留量，仍須足夠 MP。
     */
    function canSpendMpForSkill(opts) {
        opts = opts || {};
        var mp = Math.max(0, finiteOr0(opts.mp));
        var mmp = Math.max(0, finiteOr0(opts.mmp));
        var cost = Math.max(0, finiteOr0(opts.cost));
        if (mp < cost) return false;
        var reservePct = clampPct(opts.reserveMpPct, 0);
        if (reservePct <= 0 || mmp <= 0) return true;
        if (opts.isEmergencyHeal && opts.priorityRescue) {
            return true;
        }
        var reserveFloor = (mmp * reservePct) / 100;
        return (mp - cost) >= reserveFloor;
    }

    function createRuntimeState(initialTemplateId) {
        return {
            initialized: false,
            effectiveTemplateId: initialTemplateId || null,
            source: 'manual',
            reason: '',
            autoRule: null,
            lowHpRecoverSince: null,
            lowEnemySince: null,
            lastAutoEvalTime: -Infinity,
            lastLoggedTemplateId: null,
            lastLoggedSource: null
        };
    }

    function getRuntimeState(scopeKey) {
        var k = scopeKey || 'default';
        if (!runtimeStates[k]) runtimeStates[k] = createRuntimeState();
        return runtimeStates[k];
    }

    function resetRuntimeState(scopeKey) {
        if (scopeKey) {
            runtimeStates[scopeKey] = createRuntimeState();
        } else {
            runtimeStates = Object.create(null);
        }
        idleTickCache.tick = -1;
    }

    /**
     * M2.8 核心純決策函式（無 DOM、無 localStorage、無副作用）：
     * 輸入：
     *   - enabled: boolean（AFK_TOGGLES 是否啟用，預設 true）
     *   - mode: 'idle' | 'boss_hall'
     *   - prefs: 角色偏好物件
     *   - snapshot: { leader, members, mobs, inSafeZone, manualHallOverride }
     *   - prevState: 上一次回傳的 nextState（可省略）
     *   - gameTimeSec: 遊戲時間秒數（用於每秒判斷與 5 秒遲滯解除）
     */
    function evaluateTacticsDecision(input) {
        input = input || {};
        var enabled = input.enabled !== false;
        var mode = input.mode === 'boss_hall' ? 'boss_hall' : 'idle';
        var prefs = sanitizePrefs(input.prefs || createDefaultPrefs('balanced'), 'balanced').prefs;
        var snap = input.snapshot || {};
        var leader = snap.leader || { id: 'leader', hp: 0, mhp: 1, alive: false, targetMobId: null };
        var members = Array.isArray(snap.members) ? snap.members : [];
        var mobs = Array.isArray(snap.mobs) ? snap.mobs : [];
        var inSafeZone = !!snap.inSafeZone;
        var manualHall = (snap.manualHallOverride && snap.manualHallOverride.active) ? snap.manualHallOverride : null;
        var prev = input.prevState ? Object.assign(createRuntimeState(), input.prevState) : createRuntimeState();
        var nowSec = Number.isFinite(Number(input.gameTimeSec)) ? Number(input.gameTimeSec) : 0;

        var aliveMobs = [];
        var mobById = Object.create(null);
        var aliveBoss = null;
        for (var mi = 0; mi < mobs.length; mi++) {
            var mob = mobs[mi];
            if (!mob || !mob.alive || (mob.hp != null && mob.hp <= 0)) continue;
            aliveMobs.push(mob);
            if (mob.id != null) mobById[String(mob.id)] = mob;
            if (!aliveBoss && mob.isBoss) aliveBoss = mob;
        }

        // 停用模組或放置模式未開啟聯動 → 明確不接管，維持原流程
        if (!enabled || (mode === 'idle' && !prefs.applyToIdle)) {
            var idleCleared = createRuntimeState();
            idleCleared.effectiveTemplateId = prefs.templateId;
            idleCleared.source = 'disabled';
            idleCleared.reason = !enabled ? '戰術模組已停用，維持原流程' : '未開啟放置聯動，維持原流程';
            return {
                active: false,
                mode: mode,
                effectiveTemplateId: prefs.templateId,
                source: 'disabled',
                reason: idleCleared.reason,
                templateChanged: false,
                effectiveConfig: resolveTemplateConfig(prefs.templateId, prefs),
                memberIntents: {},
                nextState: idleCleared
            };
        }

        var nextState = Object.assign(createRuntimeState(), prev);
        var effectiveTemplateId = prefs.templateId;
        var source = 'manual';
        var reason = '玩家手動選擇';

        // 1. 決定有效模板（自動切換每秒以遊戲時間判斷一次；安全區／停用清除暫態）
        if (inSafeZone || !prefs.autoSwitch) {
            nextState.autoRule = null;
            nextState.lowHpRecoverSince = null;
            nextState.lowEnemySince = null;
            nextState.lastAutoEvalTime = nowSec;
            effectiveTemplateId = prefs.templateId;
            source = 'manual';
            reason = inSafeZone ? '安全區待命（沿用原選模板）' : '玩家手動選擇';
        } else {
            var shouldEvalAuto = !Number.isFinite(nextState.lastAutoEvalTime) || (nowSec - nextState.lastAutoEvalTime >= 1 - 1e-9) || (nowSec < nextState.lastAutoEvalTime);
            if (!shouldEvalAuto && nextState.autoRule) {
                effectiveTemplateId = nextState.effectiveTemplateId;
                source = nextState.source;
                reason = nextState.reason;
            } else {
                nextState.lastAutoEvalTime = nowSec;
                // 檢查隊長與存活傭兵最低血量比例
                var minCoreRatio = 1;
                if (leader && leader.alive && leader.mhp > 0) {
                    minCoreRatio = Math.min(minCoreRatio, Math.max(0, leader.hp / leader.mhp));
                }
                for (var ci = 0; ci < members.length; ci++) {
                    var cm = members[ci];
                    if (!cm || cm.kind !== 'merc' || !cm.alive || cm.downed || !(cm.mhp > 0)) continue;
                    minCoreRatio = Math.min(minCoreRatio, Math.max(0, cm.hp / cm.mhp));
                }

                // 規則 1：隊長或存活傭兵 HP <= 30% → 高壓續航；全部回到 >= 50% 持續 5 秒才解除
                var lowHpActive = false;
                if (minCoreRatio <= 0.30 + 1e-9) {
                    lowHpActive = true;
                    nextState.lowHpRecoverSince = null;
                } else if (nextState.autoRule === 'low_hp') {
                    if (minCoreRatio >= 0.50 - 1e-9) {
                        if (nextState.lowHpRecoverSince == null) {
                            nextState.lowHpRecoverSince = nowSec;
                            lowHpActive = true;
                        } else if ((nowSec - nextState.lowHpRecoverSince) < 5 - 1e-9) {
                            lowHpActive = true;
                        } else {
                            lowHpActive = false;
                            nextState.lowHpRecoverSince = null;
                        }
                    } else {
                        nextState.lowHpRecoverSince = null;
                        lowHpActive = true;
                    }
                } else {
                    nextState.lowHpRecoverSince = null;
                }

                // 規則 2：存在可攻擊的首領 → BOSS 討伐專攻；首領死亡或離場立即解除
                var bossActive = !!aliveBoss;

                // 規則 3：同場有效敵人 >= 5 → 重裝坦克；降至 <= 3 持續 5 秒才解除
                var enemyCount = aliveMobs.length;
                var swarmActive = false;
                if (enemyCount >= 5) {
                    swarmActive = true;
                    nextState.lowEnemySince = null;
                } else if (nextState.autoRule === 'swarm') {
                    if (enemyCount <= 3) {
                        if (nextState.lowEnemySince == null) {
                            nextState.lowEnemySince = nowSec;
                            swarmActive = true;
                        } else if ((nowSec - nextState.lowEnemySince) < 5 - 1e-9) {
                            swarmActive = true;
                        } else {
                            swarmActive = false;
                            nextState.lowEnemySince = null;
                        }
                    } else {
                        nextState.lowEnemySince = null;
                        swarmActive = true;
                    }
                } else {
                    nextState.lowEnemySince = null;
                }

                if (lowHpActive) {
                    nextState.autoRule = 'low_hp';
                    effectiveTemplateId = 'sustain';
                    source = 'auto';
                    reason = minCoreRatio <= 0.30 + 1e-9
                        ? '隊長或傭兵血量 ≤ 30%，自動切換高壓續航'
                        : '血量回穩確認中，暫維持高壓續航';
                } else if (bossActive) {
                    nextState.autoRule = 'boss';
                    effectiveTemplateId = 'boss';
                    source = 'auto';
                    reason = '場上存在首領，自動切換 BOSS 討伐專攻';
                } else if (swarmActive) {
                    nextState.autoRule = 'swarm';
                    effectiveTemplateId = 'tank';
                    source = 'auto';
                    reason = enemyCount >= 5
                        ? '同場敵人達 ' + enemyCount + ' 隻，自動切換重裝坦克'
                        : '敵人數量回穩確認中，暫維持重裝坦克';
                } else {
                    nextState.autoRule = null;
                    effectiveTemplateId = prefs.templateId;
                    source = 'manual';
                    reason = '目前無觸發條件，沿用原選模板';
                }
            }
        }

        // 殿堂手動下達的即時命令優先，直到玩家恢復自動或戰鬥結束
        var effectiveConfig = resolveTemplateConfig(effectiveTemplateId, prefs);
        if (mode === 'boss_hall' && manualHall && VALID_TACTICS.indexOf(manualHall.tacticMode) >= 0) {
            effectiveConfig = Object.assign({}, effectiveConfig, {
                tacticMode: manualHall.tacticMode
            });
            source = 'hall_manual';
            reason = '殿堂手動即時指令優先';
        }

        var prevKnown = prev.lastLoggedTemplateId != null
            ? prev.lastLoggedTemplateId
            : (prev.initialized ? prev.effectiveTemplateId : null);
        var templateChanged = prevKnown != null && prevKnown !== effectiveTemplateId;

        nextState.initialized = true;
        nextState.effectiveTemplateId = effectiveTemplateId;
        nextState.source = source;
        nextState.reason = reason;

        // 2. 計算全隊是否有緊急救援對象（HP <= 25%）
        var hasEmergencyAlly = false;
        if (leader && leader.alive && leader.mhp > 0 && (leader.hp / leader.mhp) <= 0.25 + 1e-9) {
            hasEmergencyAlly = true;
        }
        if (!hasEmergencyAlly) {
            for (var ei = 0; ei < members.length; ei++) {
                var em = members[ei];
                if (em && em.alive && !em.downed && em.mhp > 0 && (em.hp / em.mhp) <= 0.25 + 1e-9) {
                    hasEmergencyAlly = true;
                    break;
                }
            }
        }

        // 3. 建立合法隊長目標、護衛威脅索引
        var leaderTargetMob = (leader && leader.targetMobId != null && mobById[String(leader.targetMobId)])
            ? mobById[String(leader.targetMobId)]
            : null;
        var aliveMemberIds = Object.create(null);
        aliveMemberIds.leader = !!(leader && leader.alive);
        if (leader && leader.id != null) aliveMemberIds[String(leader.id)] = !!(leader && leader.alive);
        for (var ai = 0; ai < members.length; ai++) {
            var am = members[ai];
            if (!am) continue;
            var isUp = !!(am.alive && !am.downed);
            if (am.id != null) aliveMemberIds[String(am.id)] = isUp;
            if (am.stableId) aliveMemberIds[String(am.stableId)] = isUp;
        }

        function pickThreatMobFor(targetMemberId) {
            var key = String(targetMemberId || 'leader');
            for (var ti = 0; ti < aliveMobs.length; ti++) {
                var tm = aliveMobs[ti];
                if (tm.threateningMemberId != null && String(tm.threateningMemberId) === key) {
                    return tm;
                }
            }
            return null;
        }

        function pickBacklineThreatMob() {
            for (var bi = 0; bi < aliveMobs.length; bi++) {
                var bm = aliveMobs[bi];
                if (bm.threateningBackline) return bm;
            }
            return null;
        }

        // 4. 逐隊員產生意圖（遵守 1.狀態限制 > 2.個別待命/指令 > 3.生效模板 > 4.無可用能力回退）
        var memberIntents = {};
        var sessionOrdersMap = input.sessionOrders || {};
        var sessionGuardsMap = input.sessionGuardTargets || {};

        for (var idx = 0; idx < members.length; idx++) {
            var m = members[idx];
            if (!m) continue;
            var mid = String(m.id != null ? m.id : (m.stableId || ('m_' + idx)));
            var stableId = m.stableId || resolveMemberStableId(m, m.kind);
            var rawOrder = (m.order && VALID_MEMBER_ORDERS.indexOf(m.order) >= 0)
                ? m.order
                : (isSessionMemberId(stableId)
                    ? (sessionOrdersMap[stableId] || 'template')
                    : ((prefs.memberOrders && prefs.memberOrders[stableId]) || 'template'));
            var rawGuardTarget = isSessionMemberId(stableId)
                ? (sessionGuardsMap[stableId] || 'leader')
                : ((prefs.guardTargets && prefs.guardTargets[stableId]) || 'leader');

            // 護衛對象離場時改護隊長
            var effectiveGuardTarget = aliveMemberIds[String(rawGuardTarget)] ? String(rawGuardTarget) : 'leader';

            // 治療門檻來源：沿用隊員設定（含 0）或跟隨模板
            var memberHealPct = (m.individualHealPct != null && Number.isFinite(Number(m.individualHealPct)))
                ? clampPct(m.individualHealPct, 70)
                : 70;
            var effectiveHealPct = (prefs.healThresholdSource === 'template')
                ? effectiveConfig.healThresholdPct
                : memberHealPct;
            var canHealNow = !!(m.hasHealSkill && effectiveHealPct > 0);
            var canSupportNow = !!(m.hasSupportSkill || canHealNow);

            // 層級 1：死亡、倒地、控制、手動停用限制最優先
            if (!m.alive || m.downed) {
                memberIntents[mid] = {
                    memberId: mid,
                    stableId: stableId,
                    order: rawOrder,
                    effectiveActionMode: 'disabled',
                    targetMobId: null,
                    useDefaultTargeting: false,
                    allowAttack: false,
                    allowAttackSkill: false,
                    allowHeal: false,
                    allowSupport: false,
                    healThresholdPct: effectiveHealPct,
                    reserveMpPct: effectiveConfig.reserveMpPct,
                    priorityRescue: effectiveConfig.priorityRescue,
                    canUseReserveMpForEmergencyHeal: false,
                    guardTargetId: effectiveGuardTarget,
                    blockedReason: 'downed'
                };
                continue;
            }
            if (m.ccBlocked) {
                memberIntents[mid] = {
                    memberId: mid,
                    stableId: stableId,
                    order: rawOrder,
                    effectiveActionMode: 'disabled',
                    targetMobId: null,
                    useDefaultTargeting: false,
                    allowAttack: false,
                    allowAttackSkill: false,
                    allowHeal: false,
                    allowSupport: false,
                    healThresholdPct: effectiveHealPct,
                    reserveMpPct: effectiveConfig.reserveMpPct,
                    priorityRescue: effectiveConfig.priorityRescue,
                    canUseReserveMpForEmergencyHeal: false,
                    guardTargetId: effectiveGuardTarget,
                    blockedReason: 'cc_blocked'
                };
                continue;
            }

            // 層級 2：個別待命與明確指令優先於模板
            if (rawOrder === 'hold') {
                memberIntents[mid] = {
                    memberId: mid,
                    stableId: stableId,
                    order: 'hold',
                    effectiveActionMode: 'hold',
                    targetMobId: null,
                    useDefaultTargeting: false,
                    allowAttack: false,
                    allowAttackSkill: false,
                    allowHeal: false,
                    allowSupport: false,
                    healThresholdPct: effectiveHealPct,
                    reserveMpPct: effectiveConfig.reserveMpPct,
                    priorityRescue: effectiveConfig.priorityRescue,
                    canUseReserveMpForEmergencyHeal: false,
                    guardTargetId: effectiveGuardTarget,
                    blockedReason: null
                };
                continue;
            }

            if (rawOrder === 'support') {
                // 支援限已啟用的治療、增益及解狀態技能，不可轉成主動攻擊
                memberIntents[mid] = {
                    memberId: mid,
                    stableId: stableId,
                    order: 'support',
                    effectiveActionMode: 'support',
                    targetMobId: null,
                    useDefaultTargeting: false,
                    allowAttack: false,
                    allowAttackSkill: false,
                    allowHeal: canHealNow && !m.castBlocked,
                    allowSupport: canSupportNow && !m.castBlocked,
                    healThresholdPct: effectiveHealPct,
                    reserveMpPct: effectiveConfig.reserveMpPct,
                    priorityRescue: effectiveConfig.priorityRescue,
                    canUseReserveMpForEmergencyHeal: !!(effectiveConfig.priorityRescue && hasEmergencyAlly),
                    guardTargetId: effectiveGuardTarget,
                    blockedReason: canSupportNow ? null : 'no_support_capability'
                };
                continue;
            }

            var targetMob = null;
            var useDefaultTargeting = false;
            var effectiveActionMode = effectiveConfig.tacticMode;
            var preferAttackSkill = effectiveConfig.preferAttackSkill;

            if (rawOrder === 'focus') {
                effectiveActionMode = 'assist';
                targetMob = leaderTargetMob;
                useDefaultTargeting = !targetMob;
            } else if (rawOrder === 'free') {
                effectiveActionMode = 'assist';
                targetMob = null;
                useDefaultTargeting = true;
            } else if (rawOrder === 'guard') {
                effectiveActionMode = 'guard';
                targetMob = pickThreatMobFor(effectiveGuardTarget) || pickThreatMobFor('leader') || leaderTargetMob;
                useDefaultTargeting = !targetMob;
            } else {
                // 層級 3：跟隨生效模板
                if (effectiveConfig.targetPriority === 'boss') {
                    targetMob = aliveBoss || leaderTargetMob;
                    useDefaultTargeting = !targetMob;
                } else if (effectiveConfig.targetPriority === 'guard_backline') {
                    if (m.isFrontline !== false) {
                        targetMob = pickBacklineThreatMob() || pickThreatMobFor('leader') || leaderTargetMob;
                    } else {
                        targetMob = leaderTargetMob;
                    }
                    useDefaultTargeting = !targetMob;
                } else {
                    targetMob = leaderTargetMob;
                    useDefaultTargeting = !targetMob;
                }
            }

            // 高壓續航或開啟優先救援且有緊急傷員時，具治療能力者優先救援、暫緩非緊急攻擊技
            var emergencyRescueHoldAtkSkill = !!(effectiveConfig.priorityRescue && hasEmergencyAlly && canHealNow && !m.castBlocked);

            memberIntents[mid] = {
                memberId: mid,
                stableId: stableId,
                order: rawOrder,
                effectiveActionMode: effectiveActionMode,
                targetMobId: targetMob ? String(targetMob.id) : null,
                useDefaultTargeting: useDefaultTargeting,
                allowAttack: true,
                allowAttackSkill: !m.castBlocked && !emergencyRescueHoldAtkSkill,
                preferAttackSkill: preferAttackSkill && !emergencyRescueHoldAtkSkill,
                allowHeal: canHealNow && !m.castBlocked,
                allowSupport: canSupportNow && !m.castBlocked,
                healThresholdPct: effectiveHealPct,
                reserveMpPct: effectiveConfig.reserveMpPct,
                priorityRescue: effectiveConfig.priorityRescue,
                canUseReserveMpForEmergencyHeal: !!(effectiveConfig.priorityRescue && hasEmergencyAlly),
                guardTargetId: effectiveGuardTarget,
                preferGuardSkill: (rawOrder === 'guard' || effectiveConfig.targetPriority === 'guard_backline') && !!m.hasGuardSkill,
                blockedReason: null
            };
        }

        return {
            active: true,
            mode: mode,
            effectiveTemplateId: effectiveTemplateId,
            source: source,
            reason: reason,
            templateChanged: templateChanged,
            effectiveConfig: effectiveConfig,
            memberIntents: memberIntents,
            nextState: nextState
        };
    }

    function isIdleLinked(scopeOpts) {
        if (!isEnabled()) return false;
        var prefs = loadPrefs(scopeOpts);
        return !!(prefs && prefs.applyToIdle);
    }

    function buildIdleSnapshot() {
        var p = resolveLivePlayer();
        if (!p) return null;
        var ms = (typeof mapState !== 'undefined' && mapState) ? mapState : { current: '', mobs: [], targetIdx: 0 };
        var inSafe = !!(ms.current && String(ms.current).indexOf('town_') === 0);
        var leaderTarget = (Array.isArray(ms.mobs) && ms.mobs[ms.targetIdx] && !ms.mobs[ms.targetIdx]._dead && (ms.mobs[ms.targetIdx].curHp || 0) > 0)
            ? ms.mobs[ms.targetIdx]
            : null;
        var skDb = (typeof DB !== 'undefined' && DB && DB.skills) ? DB.skills : {};
        var backlineIds = Object.create(null);
        var members = [];

        var allies = Array.isArray(p.allies) ? p.allies : [];
        for (var i = 0; i < allies.length; i++) {
            var a = allies[i];
            if (!a) continue;
            var sid = resolveMemberStableId(a, 'merc');
            var caps = getMemberCapabilities(a, 'merc', skDb);
            if (!caps.isFrontline) {
                backlineIds[sid] = true;
                if (a._slot != null) backlineIds['ally_' + a._slot] = true;
            }
            var ast = a.statuses || {};
            var cc = !!(ast.stun > 0 || ast.freeze > 0 || ast.stone > 0 || ast.paralyze > 0 || ast.sleep > 0);
            var castBlk = !!(ast.silence > 0 || ast.magicseal > 0);
            members.push({
                id: sid,
                stableId: sid,
                kind: 'merc',
                cls: a.cls || '',
                name: a._allyName || a.name || '傭兵',
                isFrontline: caps.isFrontline,
                hp: Math.floor(a.curHp || 0),
                mhp: Math.max(1, Math.floor(a.mhp || 1)),
                mp: Math.floor(a.mp || 0),
                mmp: Math.max(0, Math.floor(a.mmp || 0)),
                alive: !a._downed && (a.curHp || 0) > 0,
                downed: !!a._downed,
                ccBlocked: cc,
                castBlocked: castBlk,
                hasHealSkill: caps.hasHealSkill,
                hasSupportSkill: caps.hasSupportSkill,
                hasAttackSkill: caps.hasAttackSkill,
                hasGuardSkill: caps.hasGuardSkill,
                individualHealPct: a._healHpPct
            });
        }

        try {
            if (typeof petsOutList === 'function') {
                var pets = petsOutList() || [];
                for (var pi = 0; pi < pets.length; pi++) {
                    var pt = pets[pi];
                    if (!pt) continue;
                    var pid = resolveMemberStableId(pt, 'pet');
                    var pst = pt._statuses || {};
                    var pcc = !!(pst.stun > 0 || pst.freeze > 0 || pst.stone > 0 || pst.paralyze > 0 || pst.sleep > 0);
                    var pcast = !!(pst.silence > 0 || pst.magicseal > 0);
                    members.push({
                        id: pid,
                        stableId: pid,
                        kind: 'pet',
                        name: pt.name || pt.form || '寵物',
                        isFrontline: true,
                        hp: Math.floor(pt.hp || 0),
                        mhp: Math.max(1, Math.floor((typeof petMhpEff === 'function' ? petMhpEff(pt) : pt.mhp) || 1)),
                        mp: Math.floor(pt.mp || 0),
                        mmp: Math.max(0, Math.floor(pt.mmp || 0)),
                        alive: !pt._downed && (pt.hp || 0) > 0,
                        downed: !!pt._downed,
                        ccBlocked: pcc,
                        castBlocked: pcast,
                        hasHealSkill: false,
                        hasSupportSkill: false,
                        hasAttackSkill: true,
                        hasGuardSkill: false,
                        individualHealPct: 0
                    });
                }
            }
        } catch (ePet) {}

        var aliveSessionIds = [];
        try {
            if (typeof summonV2List === 'function') {
                var sums = summonV2List() || [];
                for (var si = 0; si < sums.length; si++) {
                    var sm = sums[si];
                    if (!sm || sm._downed || (sm.hp || 0) <= 0) continue;
                    var smId = resolveMemberStableId(sm, 'summon');
                    aliveSessionIds.push(smId);
                    members.push({
                        id: smId,
                        stableId: smId,
                        kind: 'summon',
                        name: sm.name || sm.form || '召喚獸',
                        isFrontline: true,
                        hp: Math.floor(sm.hp || 0),
                        mhp: Math.max(1, Math.floor(sm.mhp || 1)),
                        mp: 0,
                        mmp: 0,
                        alive: !sm._downed && (sm.hp || 0) > 0,
                        downed: !!sm._downed,
                        ccBlocked: false,
                        castBlocked: true,
                        hasHealSkill: false,
                        hasSupportSkill: false,
                        hasAttackSkill: false,
                        hasGuardSkill: false,
                        individualHealPct: 0
                    });
                }
            }
        } catch (eSum) {}
        try {
            if (typeof necroSkeletonList === 'function') {
                var skels = necroSkeletonList() || [];
                for (var ki = 0; ki < skels.length; ki++) {
                    var skel = skels[ki];
                    if (!skel || skel._downed || (skel.hp || 0) <= 0) continue;
                    var skId = resolveMemberStableId(skel, 'summon');
                    aliveSessionIds.push(skId);
                    members.push({
                        id: skId,
                        stableId: skId,
                        kind: 'summon',
                        name: skel.name || skel.form || '召喚骸骨',
                        isFrontline: true,
                        hp: Math.floor(skel.hp || 0),
                        mhp: Math.max(1, Math.floor(skel.mhp || 1)),
                        mp: 0,
                        mmp: 0,
                        alive: !skel._downed && (skel.hp || 0) > 0,
                        downed: !!skel._downed,
                        ccBlocked: false,
                        castBlocked: true,
                        hasHealSkill: false,
                        hasSupportSkill: false,
                        hasAttackSkill: false,
                        hasGuardSkill: false,
                        individualHealPct: 0
                    });
                }
            }
        } catch (eSkel) {}
        pruneSessionMemberOrders(aliveSessionIds);

        var leaderCaps = getMemberCapabilities(p, 'merc', skDb);
        if (!leaderCaps.isFrontline) backlineIds.leader = true;

        var mobs = [];
        var rawMobs = Array.isArray(ms.mobs) ? ms.mobs : [];
        for (var mi = 0; mi < rawMobs.length; mi++) {
            var m = rawMobs[mi];
            if (!m || m._dead || (m.curHp || 0) <= 0) continue;
            var threatTarget = m._lastVictimId || null;
            mobs.push({
                id: String(m.uid != null ? m.uid : ('mob_' + mi)),
                hp: Math.floor(m.curHp || 0),
                alive: true,
                isBoss: !!m.boss,
                threateningMemberId: threatTarget,
                threateningBackline: !!(threatTarget && backlineIds[threatTarget])
            });
        }

        return {
            leader: {
                id: 'leader',
                hp: Math.floor(p.hp || 0),
                mhp: Math.max(1, Math.floor(p.mhp || 1)),
                alive: !p.dead && (p.hp || 0) > 0,
                targetMobId: leaderTarget ? String(leaderTarget.uid != null ? leaderTarget.uid : '') : null
            },
            members: members,
            mobs: mobs,
            inSafeZone: inSafe
        };
    }

    function emitTacticChangeLog(decision, mode) {
        if (!decision || !decision.active || !decision.templateChanged) return;
        var tplCfg = decision.effectiveConfig || resolveTemplateConfig(decision.effectiveTemplateId, null);
        var msg = '【隊伍戰術】切換為「' + (tplCfg ? tplCfg.label : decision.effectiveTemplateId) + '」（' + (decision.reason || '戰術更新') + '）。';
        try {
            if (typeof logCombat === 'function') {
                logCombat(msg, 'info', 'mercenary');
            } else if (typeof root.addLog === 'function') {
                root.addLog(msg, 'info');
            }
        } catch (e) {}
    }

    /**
     * 放置端即時決策快取：同一 tick 內共用同一份結果，不每幀讀寫 localStorage。
     */
    function evaluateIdleLiveDecision(gameTimeSec) {
        if (!isEnabled()) return null;
        var scope = resolveRoleStorageScope();
        var curTick = (typeof state !== 'undefined' && state && Number.isFinite(state.ticks)) ? state.ticks : -1;
        if (curTick >= 0 && idleTickCache.scopeKey === scope.scopeKey && idleTickCache.tick === curTick && idleTickCache.decision) {
            return idleTickCache.decision;
        }
        var prefs = loadPrefs();
        if (!prefs.applyToIdle) {
            var disabledRes = {
                active: false,
                mode: 'idle',
                effectiveTemplateId: prefs.templateId,
                source: 'disabled',
                reason: '未開啟放置聯動，維持原流程',
                templateChanged: false,
                effectiveConfig: resolveTemplateConfig(prefs.templateId, prefs),
                memberIntents: {},
                nextState: getRuntimeState(scope.scopeKey)
            };
            idleTickCache = { scopeKey: scope.scopeKey, tick: curTick, decision: disabledRes };
            return disabledRes;
        }
        var snap = buildIdleSnapshot();
        if (!snap) return null;
        var rt = getRuntimeState(scope.scopeKey);
        var sec = Number.isFinite(Number(gameTimeSec)) ? Number(gameTimeSec) : (curTick >= 0 ? curTick / 10 : Date.now() / 1000);
        var dec = evaluateTacticsDecision({
            enabled: true,
            mode: 'idle',
            prefs: prefs,
            snapshot: snap,
            prevState: rt,
            gameTimeSec: sec,
            sessionOrders: sessionMemberOrders[scope.scopeKey] || {},
            sessionGuardTargets: sessionGuardTargets[scope.scopeKey] || {}
        });
        if (dec.templateChanged) {
            emitTacticChangeLog(dec, 'idle');
            dec.nextState.lastLoggedTemplateId = dec.effectiveTemplateId;
            dec.nextState.lastLoggedSource = dec.source;
        } else if (dec.nextState.lastLoggedTemplateId == null) {
            dec.nextState.lastLoggedTemplateId = dec.effectiveTemplateId;
            dec.nextState.lastLoggedSource = dec.source;
        }
        runtimeStates[scope.scopeKey] = dec.nextState;
        idleTickCache = { scopeKey: scope.scopeKey, tick: curTick, decision: dec };
        return dec;
    }

    function markManualTemplateLogged(templateId, scopeOpts) {
        var scope = resolveRoleStorageScope(scopeOpts);
        var rt = getRuntimeState(scope.scopeKey);
        var tid = isValidTemplateId(templateId, true) ? templateId : loadPrefs(scopeOpts).templateId;
        rt.initialized = true;
        rt.effectiveTemplateId = tid;
        rt.source = 'manual';
        rt.reason = '玩家手動選擇';
        rt.autoRule = null;
        rt.lowHpRecoverSince = null;
        rt.lowEnemySince = null;
        rt.lastLoggedTemplateId = tid;
        rt.lastLoggedSource = 'manual';
        idleTickCache = { scopeKey: '', tick: -1, decision: null };
        return rt;
    }

    function clearIdleRuntimeState(scopeOpts) {
        var scope = resolveRoleStorageScope(scopeOpts);
        resetRuntimeState(scope.scopeKey);
        idleTickCache = { scopeKey: '', tick: -1, decision: null };
    }

    /**
     * 依放置端決策幫指定隊員挑選合法目標（無合法目標或需回退原流程時回傳 null，由呼叫端走原流程）
     */
    function resolveIdleTargetForMember(member, kind, decision) {
        if (!decision || !decision.active || !member) return { controlled: false, target: null, intent: null };
        var sid = resolveMemberStableId(member, kind);
        var intent = decision.memberIntents && decision.memberIntents[sid];
        if (!intent) return { controlled: false, target: null, intent: null };
        if (!intent.allowAttack) return { controlled: true, target: null, intent: intent };
        if (intent.targetMobId && typeof mapState !== 'undefined' && mapState && Array.isArray(mapState.mobs)) {
            for (var i = 0; i < mapState.mobs.length; i++) {
                var m = mapState.mobs[i];
                if (m && !m._dead && (m.curHp || 0) > 0 && String(m.uid) === String(intent.targetMobId)) {
                    return { controlled: true, target: m, intent: intent };
                }
            }
        }
        return { controlled: true, target: null, intent: intent };
    }

    /**
     * 建立成員戰績累計帳本（支援 battleId 去重與零除防護）
     */
    function createSquadLedger() {
        var seenList = [];
        var seenSet = new Set();
        var byUid = {};

        function markBattleOnce(battleId) {
            var id = String(battleId || '');
            if (!id) return false;
            if (seenSet.has(id)) return false;
            seenSet.add(id);
            seenList.push(id);
            while (seenList.length > MAX_SEEN_BATTLES) {
                var old = seenList.shift();
                seenSet.delete(old);
            }
            return true;
        }

        function recordBattleReport(report) {
            if (!report || typeof report !== 'object' || !report.battleId) {
                return { ok: false, reason: 'missing_battle_id' };
            }
            var bid = String(report.battleId);
            if (!markBattleOnce(bid)) {
                return { ok: false, reason: 'duplicate_battle' };
            }

            var rawElapsed = finiteOr0(report.elapsedSec);
            var safeSec = rawElapsed > 0 ? rawElapsed : 0;
            var members = Array.isArray(report.members) ? report.members : [];
            var mvpUid = (report.mvp && report.mvp.uid) ? String(report.mvp.uid) : '';

            for (var i = 0; i < members.length; i++) {
                var m = members[i];
                if (!m || !m.uid) continue;
                var uid = String(m.uid);
                if (!byUid[uid]) {
                    byUid[uid] = {
                        uid: uid,
                        name: String(m.name || uid),
                        kind: String(m.kind || (m.isPlayer ? 'player' : 'merc')),
                        battles: 0,
                        totalDamage: 0,
                        totalTaken: 0,
                        totalHealing: 0,
                        downs: 0,
                        totalSec: 0,
                        bestDps: 0,
                        mvpCount: 0
                    };
                }
                var rec = byUid[uid];
                if (m.name) rec.name = String(m.name);
                if (m.kind) rec.kind = String(m.kind);
                var dmg = Math.max(0, finiteOr0(m.damageDealt));
                var taken = Math.max(0, finiteOr0(m.damageTaken));
                var heal = Math.max(0, finiteOr0(m.healingDone));
                var downs = Math.max(0, Math.floor(finiteOr0(m.downedCount)));
                var dps = safeSec > 0 ? +(dmg / safeSec).toFixed(1) : Math.max(0, finiteOr0(m.dps));

                rec.battles += 1;
                rec.totalDamage += dmg;
                rec.totalTaken += taken;
                rec.totalHealing += heal;
                rec.downs += downs;
                rec.totalSec += safeSec;
                if (dps > rec.bestDps) rec.bestDps = dps;
                if (mvpUid && mvpUid === uid) rec.mvpCount += 1;
            }

            return { ok: true, battleId: bid };
        }

        function getRows() {
            var rows = Object.keys(byUid).map(function (k) {
                var r = byUid[k];
                var avgDps = r.totalSec > 0 ? +(r.totalDamage / r.totalSec).toFixed(1) : 0;
                return {
                    uid: r.uid,
                    name: r.name,
                    kind: r.kind,
                    battles: r.battles,
                    totalDamage: Math.round(r.totalDamage),
                    totalTaken: Math.round(r.totalTaken),
                    totalHealing: Math.round(r.totalHealing),
                    downs: r.downs,
                    totalSec: +r.totalSec.toFixed(1),
                    bestDps: Number.isFinite(r.bestDps) ? r.bestDps : 0,
                    avgDps: Number.isFinite(avgDps) ? avgDps : 0,
                    mvpCount: r.mvpCount
                };
            });
            rows.sort(function (a, b) {
                if (b.totalDamage !== a.totalDamage) return b.totalDamage - a.totalDamage;
                return b.totalHealing - a.totalHealing;
            });
            return rows;
        }

        function exportState() {
            return {
                seenList: seenList.slice(),
                byUid: JSON.parse(JSON.stringify(byUid))
            };
        }

        function importState(payload) {
            if (!payload || typeof payload !== 'object') return;
            seenList = Array.isArray(payload.seenList) ? payload.seenList.slice(-MAX_SEEN_BATTLES) : [];
            seenSet = new Set(seenList);
            byUid = (payload.byUid && typeof payload.byUid === 'object') ? JSON.parse(JSON.stringify(payload.byUid)) : {};
        }

        function reset() {
            seenList = [];
            seenSet = new Set();
            byUid = {};
        }

        return {
            recordBattleReport: recordBattleReport,
            getRows: getRows,
            exportState: exportState,
            importState: importState,
            reset: reset
        };
    }

    function resolveBagCore() {
        if (root.MOD_BAG_CORE && typeof root.MOD_BAG_CORE.verifyTransferConservation === 'function') {
            return root.MOD_BAG_CORE;
        }
        if (typeof require === 'function') {
            try { return require('./mod-bag-core.js'); } catch (e) {}
        }
        return null;
    }

    function defaultReqAllowsClass(def, cls) {
        if (!def || !def.req || def.req === 'all') return true;
        return typeof def.req === 'string' && def.req.split(',').indexOf(cls) >= 0;
    }

    function eqMapToArray(eqMap) {
        var arr = [];
        if (!eqMap || typeof eqMap !== 'object') return arr;
        var keys = Object.keys(eqMap);
        for (var i = 0; i < keys.length; i++) {
            var it = eqMap[keys[i]];
            if (it && it.id) arr.push(it);
        }
        return arr;
    }

    function countTotalItems(arrA, arrB) {
        var total = 0;
        var lists = [arrA || [], arrB || []];
        for (var li = 0; li < lists.length; li++) {
            var arr = lists[li];
            for (var i = 0; i < arr.length; i++) {
                var it = arr[i];
                if (!it || !it.id) continue;
                total += Math.max(1, Math.floor(finiteOr0(it.cnt || 1)));
            }
        }
        return total;
    }

    /**
     * 安全換裝前置檢核器（100% 唯讀試算，絕不改動傳入物件）
     */
    function validateMercEquipTransfer(merc, item, state, deps) {
        deps = deps || {};
        state = state || {};
        if (!merc || !merc.cls) {
            return { ok: false, reason: 'missing_target' };
        }
        if (!item || !item.id) {
            return { ok: false, reason: 'missing_source' };
        }
        var db = deps.itemDb || {};
        var def = db[item.id];
        if (!def) {
            return { ok: false, reason: 'unknown_item' };
        }
        if (item.lock || item.locked) {
            return { ok: false, reason: 'locked_item' };
        }

        var allowFn = typeof deps.reqAllowsClassFn === 'function' ? deps.reqAllowsClassFn : defaultReqAllowsClass;
        if (!allowFn(def, merc.cls)) {
            return { ok: false, reason: 'class_mismatch' };
        }

        var inv = Array.isArray(state.inv) ? state.inv : [];
        var mercEq = (state.mercEq && typeof state.mercEq === 'object') ? state.mercEq : {};
        var slot = String(state.slot || def.slot || def.type || 'wpn');
        var itemUid = item.uid != null ? String(item.uid) : '';

        if (!itemUid) {
            return { ok: false, reason: 'not_in_bag' };
        }

        var bagMatches = 0;
        var bagMatchIdx = -1;
        for (var bi = 0; bi < inv.length; bi++) {
            var bIt = inv[bi];
            if (bIt && bIt.uid != null && String(bIt.uid) === itemUid) {
                bagMatches += 1;
                if (bagMatchIdx < 0) bagMatchIdx = bi;
            }
        }
        if (bagMatches === 0) {
            return { ok: false, reason: 'not_in_bag' };
        }
        if (bagMatches > 1) {
            return { ok: false, reason: 'duplicate_uid' };
        }

        var eqKeys = Object.keys(mercEq);
        for (var ei = 0; ei < eqKeys.length; ei++) {
            var eqIt = mercEq[eqKeys[ei]];
            if (eqIt && eqIt.uid != null && String(eqIt.uid) === itemUid) {
                return { ok: false, reason: 'duplicate_uid' };
            }
        }

        // 模擬轉移並驗證件數與對稱夾強化上限守恆
        var beforeEqArr = eqMapToArray(mercEq);
        var beforeCount = countTotalItems(inv, beforeEqArr);

        var afterInv = inv.slice();
        var picked = afterInv.splice(bagMatchIdx, 1)[0];
        var nextMercEq = Object.assign({}, mercEq);
        var displaced = nextMercEq[slot];
        if (displaced && displaced.id) {
            afterInv.push(displaced);
        }
        nextMercEq[slot] = picked;
        var afterEqArr = eqMapToArray(nextMercEq);
        var afterCount = countTotalItems(afterInv, afterEqArr);

        var bagCore = resolveBagCore();
        if (bagCore && typeof bagCore.verifyTransferConservation === 'function') {
            var cons = bagCore.verifyTransferConservation(inv, beforeEqArr, afterInv, afterEqArr, db, deps.enhanceCapFn);
            if (!cons || !cons.ok) {
                return {
                    ok: false,
                    reason: 'conservation_failed',
                    diffs: cons ? cons.diffs : [],
                    before: { count: beforeCount },
                    after: { count: afterCount }
                };
            }
        } else if (beforeCount !== afterCount) {
            return {
                ok: false,
                reason: 'conservation_failed',
                before: { count: beforeCount },
                after: { count: afterCount }
            };
        }

        return {
            ok: true,
            reason: 'ok',
            slot: slot,
            before: { count: beforeCount },
            after: { count: afterCount }
        };
    }

    // ── 共用帳本與獨立 IndexedDB（打不開時安靜降級只存記憶體） ───────
    var sharedLedger = createSquadLedger();
    var hooksInstalled = false;

    function openLedgerDb() {
        return new Promise(function (resolve) {
            if (typeof indexedDB === 'undefined') { resolve(null); return; }
            try {
                var req = indexedDB.open(IDB_NAME, 1);
                req.onupgradeneeded = function () {
                    var db = req.result;
                    if (!db.objectStoreNames.contains(IDB_STORE)) {
                        db.createObjectStore(IDB_STORE);
                    }
                };
                req.onsuccess = function () { resolve(req.result); };
                req.onerror = function () { resolve(null); };
            } catch (e) {
                resolve(null);
            }
        });
    }

    function persistLedgerToIdb() {
        openLedgerDb().then(function (db) {
            if (!db) return;
            var closed = false;
            var closeDb = function () { if (!closed) { closed = true; try { db.close(); } catch (e) {} } };
            try {
                var tx = db.transaction(IDB_STORE, 'readwrite');
                tx.oncomplete = closeDb;
                tx.onerror = closeDb;
                tx.onabort = closeDb;
                tx.objectStore(IDB_STORE).put(sharedLedger.exportState(), 'ledger_v1');
            } catch (e) {
                closeDb();
            }
        });
    }

    function getLiveContext() {
        try {
            if (typeof player === 'undefined' || !player || !player.cls) {
                return { loaded: false, allies: [], gearInv: [], itemDb: {} };
            }
            var db = (typeof DB !== 'undefined' && DB.items) ? DB.items : {};
            var allies = Array.isArray(player.allies) ? player.allies.filter(function (a) { return !!a; }) : [];
            var gearInv = Array.isArray(player.inv) ? player.inv.filter(function (it) {
                var d = it && db[it.id];
                return d && (d.type === 'wpn' || d.type === 'arm' || d.type === 'acc');
            }) : [];
            return { loaded: true, allies: allies, gearInv: gearInv, itemDb: db };
        } catch (e) {
            return { loaded: false, allies: [], gearInv: [], itemDb: {} };
        }
    }

    function installBrowserHooks() {
        if (hooksInstalled || typeof window === 'undefined' || typeof document === 'undefined') return;
        hooksInstalled = true;

        if (root.AFK_TOGGLES && typeof root.AFK_TOGGLES.register === 'function') {
            root.AFK_TOGGLES.register({
                id: TOGGLE_ID,
                name: '王族傭兵戰術指揮中心',
                desc: '提供 5 套小隊戰術模板、討伐成員戰績帳本與安全換裝前置檢核',
                group: '遊戲玩法',
                def: true
            });
        }

        openLedgerDb().then(function (db) {
            if (!db) return;
            var closed = false;
            var closeDb = function () { if (!closed) { closed = true; try { db.close(); } catch (e) {} } };
            try {
                var tx = db.transaction(IDB_STORE, 'readonly');
                tx.oncomplete = closeDb;
                tx.onerror = closeDb;
                tx.onabort = closeDb;
                var req = tx.objectStore(IDB_STORE).get('ledger_v1');
                req.onsuccess = function () {
                    if (req.result) sharedLedger.importState(req.result);
                };
            } catch (e) {
                closeDb();
            }
        });
    }

    function getCurrentStatusSummary(mode, scopeOpts) {
        var enabled = isEnabled();
        var scope = resolveRoleStorageScope(scopeOpts);
        var prefs = loadPrefs(scopeOpts);
        var rt = getRuntimeState(scope.scopeKey);
        if (!enabled) {
            return {
                enabled: false,
                active: false,
                effectiveTemplateId: prefs.templateId,
                effectiveConfig: resolveTemplateConfig(prefs.templateId, prefs),
                source: 'disabled',
                reason: '戰術指揮模組已於外掛開關停用',
                prefs: prefs,
                scope: scope,
                persistStatus: getLastPersistStatus()
            };
        }
        var isIdle = mode !== 'boss_hall';
        var persistSt = getLastPersistStatus(scopeOpts);
        if (isIdle && !prefs.applyToIdle) {
            return {
                enabled: true,
                active: false,
                effectiveTemplateId: prefs.templateId,
                effectiveConfig: resolveTemplateConfig(prefs.templateId, prefs),
                source: 'disabled',
                reason: '尚未開啟「套用於放置」，目前維持原版個別行為',
                prefs: prefs,
                scope: scope,
                persistStatus: persistSt
            };
        }
        var inSafe = isIdle && typeof mapState !== 'undefined' && mapState && mapState.current && String(mapState.current).indexOf('town_') === 0;
        if (inSafe) {
            return {
                enabled: true,
                active: true,
                effectiveTemplateId: prefs.templateId,
                effectiveConfig: resolveTemplateConfig(prefs.templateId, prefs),
                source: 'manual',
                reason: '安全區待命（沿用原選模板）',
                prefs: prefs,
                scope: scope,
                persistStatus: persistSt
            };
        }
        var effId = (prefs.autoSwitch && rt && rt.autoRule && isValidTemplateId(rt.effectiveTemplateId, true))
            ? rt.effectiveTemplateId
            : prefs.templateId;
        var src = (prefs.autoSwitch && rt && rt.autoRule) ? 'auto' : 'manual';
        var reason = (prefs.autoSwitch && rt && rt.reason) ? rt.reason : '玩家手動選擇';
        return {
            enabled: true,
            active: true,
            effectiveTemplateId: effId,
            effectiveConfig: resolveTemplateConfig(effId, prefs),
            source: src,
            reason: reason,
            prefs: prefs,
            scope: scope,
            persistStatus: persistSt
        };
    }

    return {
        VALID_TACTICS: VALID_TACTICS,
        TEMPLATE_ORDER: TEMPLATE_ORDER,
        CUSTOM_TEMPLATE_ID: CUSTOM_TEMPLATE_ID,
        ALL_TEMPLATE_IDS: ALL_TEMPLATE_IDS,
        VALID_MEMBER_ORDERS: VALID_MEMBER_ORDERS,
        MEMBER_ORDER_LABELS: MEMBER_ORDER_LABELS,
        HEAL_SOURCE_LABELS: HEAL_SOURCE_LABELS,
        SQUAD_TEMPLATES: SQUAD_TEMPLATES,
        TRANSFER_REASON_LABELS: TRANSFER_REASON_LABELS,
        isEnabled: isEnabled,
        isIdleLinked: isIdleLinked,
        getActiveTemplateId: getActiveTemplateId,
        setActiveTemplateId: setActiveTemplateId,
        getActiveTemplate: getActiveTemplate,
        resolveTemplateConfig: resolveTemplateConfig,
        resolveRoleStorageScope: resolveRoleStorageScope,
        resolveMemberStableId: resolveMemberStableId,
        isSessionMemberId: isSessionMemberId,
        getMemberCapabilities: getMemberCapabilities,
        canSpendMpForSkill: canSpendMpForSkill,
        createDefaultPrefs: createDefaultPrefs,
        sanitizePrefs: sanitizePrefs,
        loadPrefs: loadPrefs,
        savePrefs: savePrefs,
        updatePrefs: updatePrefs,
        clearPrefsCache: clearPrefsCache,
        getLastPersistStatus: getLastPersistStatus,
        getMemberOrder: getMemberOrder,
        setMemberOrder: setMemberOrder,
        getMemberGuardTarget: getMemberGuardTarget,
        setMemberGuardTarget: setMemberGuardTarget,
        pruneSessionMemberOrders: pruneSessionMemberOrders,
        createRuntimeState: createRuntimeState,
        getRuntimeState: getRuntimeState,
        resetRuntimeState: resetRuntimeState,
        evaluateTacticsDecision: evaluateTacticsDecision,
        evaluateIdleLiveDecision: evaluateIdleLiveDecision,
        markManualTemplateLogged: markManualTemplateLogged,
        clearIdleRuntimeState: clearIdleRuntimeState,
        resolveIdleTargetForMember: resolveIdleTargetForMember,
        getCurrentStatusSummary: getCurrentStatusSummary,
        createSquadLedger: createSquadLedger,
        validateMercEquipTransfer: validateMercEquipTransfer,
        getLiveContext: getLiveContext,
        installBrowserHooks: installBrowserHooks,
        recordBattleReport: function (report) {
            if (!isEnabled()) return { ok: false, reason: 'disabled' };
            var res = sharedLedger.recordBattleReport(report);
            if (res && res.ok) persistLedgerToIdb();
            return res;
        },
        getLedgerRows: function () { return sharedLedger.getRows(); },
        resetLedger: function () {
            sharedLedger.reset();
            persistLedgerToIdb();
        }
    };
});
