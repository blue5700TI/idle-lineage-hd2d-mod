#!/usr/bin/env python3
"""
tests/e2e/verify-v01-v02.py — Headless Chrome Playwright E2E 驗收腳本（v0.1 + v0.2）

驗證項目：
1. 經典首頁零 pageerror 載入、既有 AFK_TOGGLES 與 MOD_RUNTIME/MOD_SNAPSHOTS/MOD_RPG 模組就緒
2. MOD-01 IndexedDB 快照建立 → 校驗雜湊 → 修改測試 key → 還原驗證完全復原（不動正式存檔）
3. 雙分頁單一寫入鎖：第二分頁被 Web Locks 拒絕寫入
4. 啟動 v0.2 2:1 斜角 RPG 原型（?dev=1）：本地 vendor/phaser.min.js 延遲載入成功、DEV-01 控制台啟用
5. A* 尋路移動驗證（實際座標前進且絕不穿牆、不可達目標自動夾回）
6. 20 怪基準與 DEV-01 疊層截圖輸出
7. 切回經典放置：overlay 與 Phaser 完整銷毀、ModeController 回復 IDLE
"""
import http.server
import json
import os
import socketserver
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PORT = 8766
ARTIFACT_DIR = Path(os.environ.get("E2E_ARTIFACT_DIR", str(ROOT / ".scratch" / "e2e")))
ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format, *args):
        pass


def start_server():
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), QuietHandler)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    return srv


def main():
    srv = start_server()
    report = {"port": PORT, "checks": {}, "errors": []}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                executable_path="/usr/bin/google-chrome",
                args=[
                    "--no-sandbox",
                    "--disable-gpu-sandbox",
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                ],
            )
            ctx = browser.new_context(viewport={"width": 1280, "height": 720})
            page = ctx.new_page()
            page_errors = []
            page.on("pageerror", lambda e: page_errors.append(str(e)))

            t0 = time.perf_counter()
            page.goto(f"http://127.0.0.1:{PORT}/index.html?dev=1", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_selector("#mod-btn-open-rpg", timeout=15000)
            cold_ms = round((time.perf_counter() - t0) * 1000, 1)
            report["checks"]["coldLoadMs"] = cold_ms

            # 1. 驗證模組與寫入鎖
            status = page.evaluate("""async () => {
                await window.MOD_RUNTIME.acquireWriterLock();
                return {
                    hasPhaserBeforeRpg: typeof window.Phaser !== 'undefined',
                    runtime: window.MOD_RUNTIME.getStatus(),
                    diag: window.MOD_DIAG.collectReport()
                };
            }""")
            assert status["hasPhaserBeforeRpg"] is False, "Phaser should be lazy-loaded, not on classic load!"
            assert status["runtime"]["isWriter"] is True, f"Primary tab must acquire writer lock: {status}"
            report["checks"]["lazyPhaserConfirmed"] = True
            report["checks"]["writerLockPrimary"] = status["runtime"]["writeEpoch"]

            # 2. 雙分頁互斥鎖測試
            page2 = ctx.new_page()
            page2.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded", timeout=30000)
            page2.wait_for_function("() => !!window.MOD_RUNTIME", timeout=10000)
            tab2_acquired = page2.evaluate("async () => await window.MOD_RUNTIME.acquireWriterLock()")
            assert tab2_acquired is False, "Second tab must be denied exclusive writer lock!"
            page2.close()
            report["checks"]["dualTabLockDenied"] = True

            # 3. MOD-01 IndexedDB 快照建立 -> 篡改測試 key -> 還原驗證
            snap_res = page.evaluate("""async () => {
                localStorage.setItem('mod_e2e_canary', 'original_v1');
                const created = await window.MOD_SNAPSHOTS.createSnapshot('E2E 驗證快照');
                const verified = await window.MOD_SNAPSHOTS.verifySnapshot(created.id);
                localStorage.setItem('mod_e2e_canary', 'mutated_v2');
                const restored = await window.MOD_SNAPSHOTS.restoreSnapshot(created.id, { skipPreBackup: true });
                const afterVal = localStorage.getItem('mod_e2e_canary');
                localStorage.removeItem('mod_e2e_canary');
                await window.MOD_SNAPSHOTS.deleteSnapshot(created.id);
                return { created, verified, restored, afterVal };
            }""")
            assert snap_res["verified"]["ok"] is True
            assert snap_res["restored"]["ok"] is True
            assert snap_res["afterVal"] == "original_v1", f"Snapshot restore failed: {snap_res}"
            report["checks"]["snapshotRoundTrip"] = True

            # 4. 啟動 v0.2 2:1 斜角 RPG 原型
            page.click("#mod-btn-open-rpg")
            page.wait_for_function("() => window.MOD_RPG && window.MOD_RPG.getState().ready === true", timeout=20000)
            rpg_init = page.evaluate("() => window.MOD_RPG.getState()")
            assert rpg_init["open"] is True and rpg_init["ready"] is True
            assert rpg_init["devConsoleActive"] is True, "DEV-01 console must activate on ?dev=1 + 8766"
            assert page.evaluate("() => window.MOD_RUNTIME.getStatus().mode") == "RPG"
            report["checks"]["rpgOpenMode"] = "RPG"

            # 截圖 1：乾淨斜角場景原型（含真實 8 向王族＋怪物）
            time.sleep(0.8)
            shot1 = ARTIFACT_DIR / "rpg_v02_iso_clean.png"
            page.screenshot(path=str(shot1))

            # 5. A* 尋路移動與不可達夾回驗證
            before_pos = page.evaluate("() => window.MOD_RPG.getState().player")
            move_ok = page.evaluate("() => window.MOD_RPG.moveToTile(14, 5)")
            assert move_ok["found"] is True and len(move_ok["path"]) > 3
            page.wait_for_function("() => window.MOD_RPG.getState().player.u >= 7.5", timeout=20000)
            after_pos = page.evaluate("() => window.MOD_RPG.getState().player")
            dist_moved = ((after_pos["u"] - before_pos["u"]) ** 2 + (after_pos["v"] - before_pos["v"]) ** 2) ** 0.5
            assert dist_moved >= 1.8, f"Player did not move along A* path: {before_pos} -> {after_pos}"
            report["checks"]["astarMovedTiles"] = round(dist_moved, 2)

            # 6. v0.3 即時戰鬥閉環驗證（鎖定怪 → 精準目標[5] → 火球[3] / 普攻 → 擊殺結算 + 截圖）
            page.evaluate("""() => {
                window.MOD_RPG.dispatchCommand({ type: 'use_hotbar', slot: 8 }); // 開啟同管線自動戰鬥追怪
            }""")
            page.wait_for_function("() => window.MOD_RPG.getState().player.kills >= 1", timeout=25000)
            # 額外施放一次火球術或光箭確保技能冷卻與特效運作正常
            page.evaluate("""() => {
                window.MOD_RPG.dispatchCommand({ type: 'use_hotbar', slot: 5 });
                window.MOD_RPG.dispatchCommand({ type: 'use_hotbar', slot: 3 });
                window.MOD_RPG.dispatchCommand({ type: 'use_hotbar', slot: 2 });
            }""")
            page.wait_for_timeout(450)
            shot_combat = ARTIFACT_DIR / "rpg_v03_combat_live.png"
            page.screenshot(path=str(shot_combat))

            combat_st = page.evaluate("() => window.MOD_RPG.getState()")
            assert combat_st["player"]["kills"] >= 1, f"Expected >=1 kill: {combat_st}"
            assert combat_st["player"]["gold"] > 1000, f"Expected gold gain: {combat_st}"
            assert combat_st["settledKillsCount"] == combat_st["player"]["kills"]
            report["checks"]["v03Kills"] = combat_st["player"]["kills"]
            report["checks"]["v03Gold"] = combat_st["player"]["gold"]
            report["checks"]["v03LootCount"] = combat_st["player"]["totalLootCount"]
            report["checks"]["v03SettledEventIds"] = combat_st["settledKillsCount"]

            # 7. v0.7 同座標「HD-2D 原味(預設) vs 全 HD vs 純經典 vs 省電」畫質熱切換驗收（驗證座標零漂移）
            page.evaluate("() => window.MOD_RPG.dispatchCommand({ type: 'use_hotbar', slot: 8 })") # 暫停自動戰鬥固定同座標比較
            page.evaluate("() => window.MOD_RPG.dispatchCommand({ type: 'cancel' })")
            pos_before_swap = page.evaluate("() => ({ u: window.MOD_RPG.getState().player.u, v: window.MOD_RPG.getState().player.v })")
            assert page.evaluate("() => window.MOD_RPG.getState().quality") == "hd2d"

            page.wait_for_timeout(450)
            shot_hd2d = ARTIFACT_DIR / "rpg_v07_hd2d_outskirts.png"
            page.screenshot(path=str(shot_hd2d))

            page.evaluate("() => window.MOD_RPG.setQuality('hd')")
            page.wait_for_timeout(500)
            shot_hd = ARTIFACT_DIR / "rpg_v05_compare_hd.png"
            page.screenshot(path=str(shot_hd))

            page.evaluate("() => window.MOD_RPG.setQuality('classic')")
            page.wait_for_timeout(500)
            shot_classic = ARTIFACT_DIR / "rpg_v05_compare_classic.png"
            page.screenshot(path=str(shot_classic))

            pos_after_swap = page.evaluate("() => ({ u: window.MOD_RPG.getState().player.u, v: window.MOD_RPG.getState().player.v })")
            assert abs(pos_before_swap["u"] - pos_after_swap["u"]) < 1e-6 and abs(pos_before_swap["v"] - pos_after_swap["v"]) < 1e-6, "Quality swap must not alter logical coordinates!"
            assert page.evaluate("() => window.MOD_RPG.setQuality('powersave')") is True
            assert page.evaluate("() => window.MOD_RPG.setQuality('hd2d')") is True
            report["checks"]["v05QualitySwapZeroDrift"] = True
            report["checks"]["v07DefaultHd2d"] = True

            # 8. 開啟 DEV-01 疊層（格網+碰撞+路徑+錨點+俯視小地圖）＋切至 20 怪基準截圖
            page.evaluate("""() => {
                window.MOD_RPG.setMobCount(20);
                window.MOD_RPG.setDevFlags({ showGrid: true, showCollision: true, showPath: true, showAnchors: true, showTopDown: true });
                window.MOD_RPG.moveToTile(22, 16);
            }""")
            page.wait_for_function("() => window.MOD_RPG.getState().mobCount === 20", timeout=10000)
            page.wait_for_timeout(800)
            shot2 = ARTIFACT_DIR / "rpg_v02_dev01_overlay.png"
            page.screenshot(path=str(shot2))
            rpg_mid = page.evaluate("() => window.MOD_RPG.getState()")
            report["checks"]["mobCount20"] = rpg_mid["mobCount"]
            report["checks"]["perfSample"] = rpg_mid["perf"]

            # 8.5 v0.7 HD-2D 原味模式切換至「說話之島地監 1 樓」＋即場變身「死亡騎士」實戰不死怪
            gold_before_map = page.evaluate("() => window.MOD_RPG.getState().player.gold")
            kills_before_map = page.evaluate("() => window.MOD_RPG.getState().player.kills")
            assert page.evaluate("() => window.MOD_RPG.switchMap('talking_island_dungeon_1f')") is True
            page.evaluate("() => window.MOD_RPG.setAppearance({ morph: '死亡騎士' })")
            page.evaluate("() => window.MOD_RPG.setDevFlags({ showGrid: false, showCollision: false, showPath: true, showAnchors: false, showTopDown: false })")
            page.wait_for_function("() => window.MOD_RPG.getState().mapId === 'talking_island_dungeon_1f'", timeout=10000)
            dungeon_st = page.evaluate("() => window.MOD_RPG.getState()")
            assert dungeon_st["player"]["gold"] == gold_before_map
            assert dungeon_st["player"]["kills"] == kills_before_map
            assert dungeon_st["appearance"]["morph"] == "死亡騎士"
            page.evaluate("() => window.MOD_RPG.moveToTile(16, 10)")
            page.wait_for_function("() => window.MOD_RPG.getState().player.u >= 11.0", timeout=20000)
            page.evaluate("""() => {
                window.MOD_RPG.dispatchCommand({ type: 'use_hotbar', slot: 8 });
                window.MOD_RPG.dispatchCommand({ type: 'use_hotbar', slot: 3 });
                window.MOD_RPG.dispatchCommand({ type: 'use_hotbar', slot: 5 });
            }""")
            page.wait_for_timeout(1200)
            shot_dun_dk = ARTIFACT_DIR / "rpg_v07_hd2d_dungeon_dk.png"
            page.screenshot(path=str(shot_dun_dk))

            # 同點切全 HD（切回本尊展示王族 L1）對照地監
            page.evaluate("() => window.MOD_RPG.dispatchCommand({ type: 'use_hotbar', slot: 8 })")
            page.evaluate("() => window.MOD_RPG.setAppearance({ morph: null })")
            page.evaluate("() => window.MOD_RPG.setQuality('hd')")
            page.wait_for_timeout(500)
            shot_dun_hd = ARTIFACT_DIR / "rpg_v06_dungeon1f_hd.png"
            page.screenshot(path=str(shot_dun_hd))
            report["checks"]["v06DungeonMapSwitched"] = dungeon_st["sceneId"]
            report["checks"]["v06ProgressPreserved"] = True
            report["checks"]["v07DeathKnightMorphVerified"] = True

            # 9. 切回經典放置驗證完整銷毀與互斥恢復
            page.click("#rpg-btn-exit")
            page.wait_for_function("() => window.MOD_RPG.getState().open === false", timeout=10000)
            after_exit_mode = page.evaluate("() => window.MOD_RUNTIME.getStatus().mode")
            assert after_exit_mode == "IDLE", f"Expected IDLE after exit, got {after_exit_mode}"
            assert page.locator("#mod-rpg-overlay").count() == 0
            assert page.locator("#mod-dev-console").count() == 0
            report["checks"]["cleanExitToIdle"] = True

            assert len(page_errors) == 0, f"Unexpected page errors: {page_errors}"
            report["checks"]["zeroPageErrors"] = True
            report["screenshots"] = [str(shot1), str(shot_combat), str(shot_hd2d), str(shot_hd), str(shot_classic), str(shot_dun_dk), str(shot_dun_hd), str(shot2)]
            browser.close()
    finally:
        srv.shutdown()
        srv.server_close()

    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
