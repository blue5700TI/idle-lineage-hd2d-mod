#!/usr/bin/env python3
"""
scripts/process-hd-assets.py — v0.5 本機常規影像後處理腳本（非本機 AI 繪圖）

功能：
1. 從雲端 AI 生成原圖以「邊緣連通洪水填充（Border Flood-Fill）」精準去背（不誤傷角色內部白色金屬反光）
2. 柔化 1px 邊緣抗鋸齒，自動裁切透明外框並對齊統一腳底錨點，輸出精選 2x HD WebP/PNG 至 assets/hd/
3. 將無縫草地與石板路縮放至適中尺寸（256x256 記憶體友善，避免 4K 解碼爆 VRAM）
4. 將 5x2 圖示表均勻裁切為 10 張 64x64 高清圖示
5. 自動產出含 SHA-256、邏輯尺寸、實體尺寸、錨點與經典回退規則的 assets/hd/manifest.json
"""
import hashlib
import json
import re
from collections import deque
from pathlib import Path
from PIL import Image

ARTIFACT_DIR = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/1f285ff1-1ede-447d-8b5e-13139e52d1e3")
REPO_ROOT = Path(__file__).resolve().parents[1]
HD_ROOT = REPO_ROOT / "assets" / "hd"


def find_latest(prefix: str) -> Path:
    pat = re.compile(rf"^{re.escape(prefix)}_\d+\.(jpg|png)$")
    matches = sorted(p for p in ARTIFACT_DIR.iterdir() if p.is_file() and pat.match(p.name))
    if not matches:
        raise FileNotFoundError(f"Missing generated asset matching {prefix}_<timestamp>.(jpg|png)")
    return matches[-1]


def remove_white_bg_floodfill(
    img: Image.Image,
    threshold: int = 238,
    chroma: int = 22,
    feather: int = 20,
    remove_holes: bool = True,
    hole_threshold: int = 242,
    hole_min_area: int = 20,
) -> Image.Image:
    """從四邊向外連通去背，並依素材特性安全處理封閉白洞（保護王族白袍不被誤挖）。"""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_bg_candidate(r, g, b):
        return r >= threshold and g >= threshold and b >= threshold and (max(r, g, b) - min(r, g, b)) <= chroma

    visited = bytearray(w * h)
    bg_mask = bytearray(w * h)
    q = deque()

    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_bg_candidate(r, g, b):
                idx = y * w + x
                visited[idx] = 1
                bg_mask[idx] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _ = px[x, y]
            if is_bg_candidate(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    bg_mask[idx] = 1
                    q.append((x, y))

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx]:
                    visited[idx] = 1
                    r, g, b, _ = px[nx, ny]
                    if is_bg_candidate(r, g, b):
                        bg_mask[idx] = 1
                        q.append((nx, ny))

    # 僅在無大面積白色衣甲的素材上移除封閉純白孔洞（如弓弦內側、樹葉縫隙）
    if remove_holes:
        def is_pure_white_hole(r, g, b):
            return r >= hole_threshold and g >= hole_threshold and b >= hole_threshold and (max(r, g, b) - min(r, g, b)) <= 14

        hole_vis = bytearray(w * h)
        for y in range(h):
            row_off = y * w
            for x in range(w):
                idx = row_off + x
                if bg_mask[idx] or hole_vis[idx]:
                    continue
                r, g, b, _ = px[x, y]
                if not is_pure_white_hole(r, g, b):
                    continue
                comp = []
                hq = deque([(x, y)])
                hole_vis[idx] = 1
                while hq:
                    cx, cy = hq.popleft()
                    comp.append((cx, cy))
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < w and 0 <= ny < h:
                            nidx = ny * w + nx
                            if not bg_mask[nidx] and not hole_vis[nidx]:
                                nr, ng, nb, _ = px[nx, ny]
                                if is_pure_white_hole(nr, ng, nb):
                                    hole_vis[nidx] = 1
                                    hq.append((nx, ny))
                if len(comp) >= hole_min_area:
                    for cx, cy in comp:
                        bg_mask[cy * w + cx] = 1

    # 套用去背並對緊鄰背景的近白邊緣做柔化去白邊
    for y in range(h):
        row_off = y * w
        for x in range(w):
            idx = row_off + x
            if bg_mask[idx]:
                px[x, y] = (0, 0, 0, 0)
            else:
                r, g, b, a = px[x, y]
                adj_bg = False
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h and bg_mask[ny * w + nx]:
                        adj_bg = True
                        break
                if adj_bg:
                    lum = (r + g + b) / 3.0
                    if lum >= threshold - feather:
                        alpha = int(max(0, min(255, ((threshold - lum) / float(feather)) * 255)))
                        px[x, y] = (int(r * 0.72), int(g * 0.72), int(b * 0.72), alpha)

    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    return rgba


def make_seamless_tile(img: Image.Image, size: int = 256) -> Image.Image:
    """以半格位移與餘弦羽化混合消除拼貼接縫，保持 1998 原版地表顆粒感。"""
    base = img.convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
    half = size // 2
    shifted = Image.new("RGB", (size, size))
    shifted.paste(base.crop((half, half, size, size)), (0, 0))
    shifted.paste(base.crop((0, half, half, size)), (half, 0))
    shifted.paste(base.crop((half, 0, size, half)), (0, half))
    shifted.paste(base.crop((0, 0, half, half)), (half, half))

    # 中心保留原圖、邊緣平滑過渡到半格位移圖（消除四邊拼縫）
    mask = Image.new("L", (size, size))
    mpx = mask.load()
    margin = size * 0.22
    for y in range(size):
        dy = min(y, size - 1 - y)
        wy = min(1.0, dy / margin)
        for x in range(size):
            dx = min(x, size - 1 - x)
            wx = min(1.0, dx / margin)
            w = wx * wy
            mpx[x, y] = int(round(w * 255))
    return Image.composite(base, shifted, mask)


def fit_to_height(img: Image.Image, target_h: int) -> Image.Image:
    w, h = img.size
    scale = target_h / float(h)
    nw = max(1, int(round(w * scale)))
    return img.resize((nw, target_h), Image.Resampling.LANCZOS)


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()[:16]


def main():
    for sub in ("tiles", "actors", "icons", "effects"):
        (HD_ROOT / sub).mkdir(parents=True, exist_ok=True)

    manifest = {
        "schemaVersion": 1,
        "packVersion": "v0.6-phase2-faithful-remaster-1",
        "style": "lineage_1998_faithful_hd_remaster_2x",
        "fallbackPolicy": "classic_asset_or_procedural_placeholder",
        "assets": {}
    }

    # 1. 無縫地表紋理（說話之島草地、砂土村道、海岸水面、地監 1 樓扇形石板）
    tile_specs = [
        ("tile_grass", "hd_remaster_tile_grass", "tiles/grass_hd.webp", (64, 32), 256, "assets/area/1920x1080/說話之島村莊.jpg"),
        ("tile_cobble", "hd_remaster_tile_cobble", "tiles/cobble_hd.webp", (64, 32), 256, "assets/area/1920x1080/說話之島村莊.jpg"),
        ("tile_water", "hd_remaster_tile_water", "tiles/water_hd.webp", (64, 32), 256, "assets/area/1920x1080/說話之島周邊.jpg"),
        ("tile_dungeon_floor", "hd_remaster_tile_dungeon_floor", "tiles/dungeon_floor_hd.webp", (64, 32), 256, "assets/area/1920x1080/說話之島地監1樓.jpg"),
    ]
    for aid, prefix, rel, log_sz, phys_sz, orig_ref in tile_specs:
        src = find_latest(prefix)
        im = make_seamless_tile(Image.open(src), phys_sz)
        dst = HD_ROOT / rel
        im.save(dst, "WEBP", quality=88)
        manifest["assets"][aid] = {
            "path": f"assets/hd/{rel}",
            "logicalSize": list(log_sz),
            "physicalSize": list(im.size),
            "anchor": [0.5, 0.5],
            "fallback": "procedural_diamond",
            "originalReference": orig_ref,
            "sha256": sha256_file(dst),
            "source": src.name
        }

    # 2. 環境去背物件（說話之島古樹、風化岩柱、石砌城牆塊、地監古羅馬石柱）
    prop_specs = [
        ("prop_tree", "hd_remaster_prop_tree", "tiles/oak_tree_hd.webp", 224, [0.5, 0.92], (112, 112), "assets/area/1920x1080/說話之島村莊.jpg", dict(threshold=238, chroma=22, remove_holes=True, hole_threshold=236, hole_min_area=10)),
        ("prop_pillar", "hd_remaster_prop_pillar", "tiles/ruin_pillar_hd.webp", 184, [0.5, 0.89], (68, 92), "assets/area/1920x1080/說話之島周邊.jpg", dict(threshold=238, chroma=22, remove_holes=False)),
        ("prop_wall", "hd_remaster_prop_wall", "tiles/stone_wall_hd.webp", 152, [0.5, 0.86], (68, 76), "assets/area/1920x1080/說話之島地監1樓.jpg", dict(threshold=240, chroma=20, remove_holes=False)),
        ("prop_dungeon_pillar", "hd_remaster_prop_dungeon_pillar", "tiles/dungeon_pillar_hd.webp", 216, [0.5, 0.88], (80, 108), "assets/area/1920x1080/說話之島地監1樓.jpg", dict(threshold=240, chroma=20, remove_holes=False)),
    ]
    for aid, prefix, rel, target_h, anchor, log_sz, orig_ref, bg_opts in prop_specs:
        src = find_latest(prefix)
        im = fit_to_height(remove_white_bg_floodfill(Image.open(src), **bg_opts), target_h)
        dst = HD_ROOT / rel
        im.save(dst, "WEBP", quality=90, lossless=False)
        manifest["assets"][aid] = {
            "path": f"assets/hd/{rel}",
            "logicalSize": list(log_sz),
            "physicalSize": list(im.size),
            "anchor": anchor,
            "fallback": f"tex_{aid}",
            "originalReference": orig_ref,
            "sha256": sha256_file(dst),
            "source": src.name
        }

    # 3. 角色（L1 多方向＋揮劍攻擊幀）與 6 種經典怪物原版精靈忠實高清化
    actor_specs = [
        ("actor_royal", "hd_remaster_royal_prince", "actors/royal_prince_hd.webp", 168, [0.5, 0.91], "assets/classanim/王子d4/sword1_idle_0.png", (64, 84), "L1_multidir_atk", dict(threshold=248, chroma=10, feather=12, remove_holes=False)),
        ("actor_royal_ne", "hd_remaster_royal_ne_idle", "actors/royal_prince_ne_hd.webp", 168, [0.5, 0.91], "assets/classanim/王子/sword1_idle_0.png", (76, 84), "L1_multidir_atk", dict(threshold=248, chroma=10, feather=12, remove_holes=False)),
        ("actor_royal_se_atk", "hd_remaster_royal_se_atk", "actors/royal_prince_se_atk_hd.webp", 184, [0.5, 0.91], "assets/classanim/王子d4/sword1_attack_2.png", (96, 92), "L1_multidir_atk", dict(threshold=248, chroma=10, feather=12, remove_holes=False)),
        ("actor_royal_ne_atk", "hd_remaster_royal_ne_atk", "actors/royal_prince_ne_atk_hd.webp", 192, [0.5, 0.91], "assets/classanim/王子/sword1_attack_2.png", (104, 96), "L1_multidir_atk", dict(threshold=248, chroma=10, feather=12, remove_holes=False)),
        ("mob_妖魔", "hd_remaster_mob_orc", "actors/orc_hd.webp", 148, [0.5, 0.91], "assets/anim/妖魔/idle_0.png", (70, 74), "L0_procedural", dict(threshold=238, chroma=22, remove_holes=False)),
        ("mob_妖魔弓箭手", "hd_remaster_mob_orc_archer", "actors/orc_archer_hd.webp", 150, [0.5, 0.91], "assets/anim/妖魔弓箭手/idle_0.png", (78, 75), "L0_procedural", dict(threshold=238, chroma=22, remove_holes=True, hole_threshold=238, hole_min_area=16)),
        ("mob_石頭高崙", "hd_remaster_mob_stone_golem", "actors/stone_golem_hd.webp", 192, [0.5, 0.92], "assets/anim/石頭高崙/idle_0.png", (92, 96), "L0_procedural", dict(threshold=238, chroma=22, remove_holes=False)),
        ("mob_骷髏", "hd_remaster_mob_skeleton", "actors/skeleton_hd.webp", 156, [0.5, 0.91], "assets/anim/骷髏/idle_0.png", (72, 78), "L0_procedural", dict(threshold=240, chroma=20, remove_holes=True, hole_threshold=240, hole_min_area=16)),
        ("mob_骷髏弓箭手", "hd_remaster_mob_skel_archer", "actors/skel_archer_hd.webp", 156, [0.5, 0.91], "assets/anim/骷髏弓箭手/idle_0.png", (78, 78), "L0_procedural", dict(threshold=240, chroma=20, remove_holes=True, hole_threshold=240, hole_min_area=14)),
        ("mob_夏洛伯", "hd_remaster_mob_spider", "actors/spider_hd.webp", 140, [0.5, 0.88], "assets/anim/夏洛伯/idle_0.png", (96, 70), "L0_procedural", dict(threshold=238, chroma=22, remove_holes=True, hole_threshold=238, hole_min_area=16)),
    ]
    for aid, prefix, rel, target_h, anchor, classic_fb, log_sz, anim_tier, bg_opts in actor_specs:
        src = find_latest(prefix)
        im = fit_to_height(remove_white_bg_floodfill(Image.open(src), **bg_opts), target_h)
        dst = HD_ROOT / rel
        im.save(dst, "WEBP", quality=90)
        manifest["assets"][aid] = {
            "path": f"assets/hd/{rel}",
            "animTier": anim_tier,
            "logicalSize": list(log_sz),
            "physicalSize": list(im.size),
            "anchor": anchor,
            "fallback": classic_fb,
            "originalReference": classic_fb,
            "sha256": sha256_file(dst),
            "source": src.name
        }

    # 4. 5x2 原版天堂圖示表高清化精準裁切為 10 張 64x64 高清圖示
    icon_specs = [
        ("act_attack", "assets/icons/weapons/長劍.png"),
        ("sk_lightarrow", "assets/icons/skills/光箭.png"),
        ("sk_fireball", "assets/icons/skills/燃燒的火球.png"),
        ("sk_heal1", "assets/icons/skills/初級治癒術.png"),
        ("sk_royal_precise", "assets/icons/skills/精準目標.png"),
        ("item_red_pot", "assets/icons/items/紅色藥水.png"),
        ("item_home_scroll", "assets/icons/items/瞬間移動卷軸.png"),
        ("act_auto", "assets/icons/items/自我加速藥水.png"),
        ("wpn_orc_dagger", "assets/icons/weapons/歐西斯匕首.png"),
        ("item_gold_coin", "assets/icons/items/金幣.png"),
    ]
    icon_src = find_latest("hd_remaster_icons_grid")
    sheet = Image.open(icon_src).convert("RGBA")
    sw, sh = sheet.size
    cell = sw / 5.0
    y0 = (sh - cell * 2.0) / 2.0
    pad = cell * 0.02

    for idx, (iid, orig_ref) in enumerate(icon_specs):
        col = idx % 5
        row = idx // 5
        box = (
            int(round(col * cell + pad)),
            int(round(y0 + row * cell + pad)),
            int(round((col + 1) * cell - pad)),
            int(round(y0 + (row + 1) * cell - pad)),
        )
        cell_im = sheet.crop(box).resize((64, 64), Image.Resampling.LANCZOS)
        rel = f"icons/{iid}_hd.webp"
        dst = HD_ROOT / rel
        cell_im.save(dst, "WEBP", quality=92)
        manifest["assets"][f"icon_{iid}"] = {
            "path": f"assets/hd/{rel}",
            "logicalSize": [40, 40],
            "physicalSize": [64, 64],
            "anchor": [0.5, 0.5],
            "fallback": orig_ref,
            "originalReference": orig_ref,
            "sha256": sha256_file(dst),
            "source": icon_src.name
        }

    manifest_path = HD_ROOT / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Processed {len(manifest['assets'])} faithful HD remaster assets -> {manifest_path}")


if __name__ == "__main__":
    main()
