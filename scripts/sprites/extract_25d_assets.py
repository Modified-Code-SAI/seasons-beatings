#!/usr/bin/env python3
"""Extract razor-sharp transparent RGBA 2.5D sprites, arena facades, HUD busts, logo & metrics.

Uses hybrid exterior border flood-fill + rembg interior-hole agreement + white-halo color
decontamination so white snow, Santa's white beard, and Cupid's white wings stay 100% solid
while enclosed pure-white gaps (between legs, bowstring, sleigh runners, springs) cut out cleanly.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw

PROJECT_ROOT = Path(__file__).resolve().parents[2]
ART_DIR = Path(r"C:\Users\austi\.gemini\antigravity\brain\cffbf8b7-6525-46ba-af04-e55ed52da9a1")
OUT_SPRITES = PROJECT_ROOT / "assets" / "sprites"
OUT_UI = PROJECT_ROOT / "assets" / "ui"
QA_DIR = PROJECT_ROOT / ".agents" / "qa_captures"

SOURCES = {
    "fighters": {
        "santa": ART_DIR / "st_nick_sprite_sheet_1797386504260.jpg",
        "bunny": ART_DIR / "hopper_sprite_sheet_1797386506487.jpg",
        "leprechaun": ART_DIR / "finnegan_sprite_sheet_v3_1797386579926.jpg",
        "cupid": ART_DIR / "eros_cupid_sprite_sheet_1797386506433.jpg",
    },
    "arenas": {
        "north_pole": ART_DIR / "north_pole_rooftop_stage_kit_1797386536412.jpg",
        "emerald_cliffs": ART_DIR / "emerald_cliffs_stage_kit_v2_1797386561336.jpg",
        "cottontail_orchard": ART_DIR / "cottontail_floating_orchard_stage_kit_1797386536484.jpg",
        "valentine_sanctuary": ART_DIR / "valentine_cloud_sanctuary_kit_1797386537161.jpg",
    },
    "busts": ART_DIR / "seasons_beatings_portrait_busts_2x2_1797386532497.jpg",
    "projectiles": ART_DIR / "holiday_projectiles_2x2_sheet_1797386531913.jpg",
    "logo": ART_DIR / "seasons_beatings_logo_1797386531971.jpg",
    "title_key_art": ART_DIR / "seasons_beatings_title_key_art_v2_1797386549744.jpg",
}


def cut_white_bg_sprite(pil_rgb: Image.Image, allow_interior_holes: bool = True, trim_warm_glow: bool = False) -> Image.Image:
    """Cleanly remove solid white background while preserving white snow/beard/wings."""
    rgb = np.array(pil_rgb.convert("RGB"), dtype=np.uint8)
    h, w, _ = rgb.shape
    r, g, b = rgb[:, :, 0].astype(np.int16), rgb[:, :, 1].astype(np.int16), rgb[:, :, 2].astype(np.int16)
    min_c = np.minimum(np.minimum(r, g), b)
    max_c = np.maximum(np.maximum(r, g), b)
    sat = max_c - min_c
    lum = (r + g + b) // 3

    # 1. Exterior flood-fill from image border through bright neutral pixels (and optional warm cream paper glow!)
    if trim_warm_glow:
        is_bg_cand = (((min_c >= 230) & (sat <= 24)) | ((r >= 242) & (g >= 224) & (b >= 186) & (sat <= 62))).astype(np.uint8)
    else:
        is_bg_cand = ((min_c >= 234) & (sat <= 18)).astype(np.uint8)
    # Pad 1px border so flood-fill from (0,0) reaches all 4 edges simultaneously
    padded = np.pad(is_bg_cand, 1, mode="constant", constant_values=1)
    ff_mask = np.zeros((h + 4, w + 4), dtype=np.uint8)
    cv2.floodFill(padded, ff_mask, (0, 0), 2)
    ext_bg = (padded[1:-1, 1:-1] == 2)

    # 2. Clean interior pure-white hole removal (strict #FFFFFF paper test: min_c>=247 & sat<=6,
    # preserving all shaded snow/beard/wing highlights which stay softly tinted below 246!)
    bg_mask = ext_bg.copy()
    if allow_interior_holes:
        pure_white = ((min_c >= 247) & (sat <= 6) & (~ext_bg)).astype(np.uint8)
        num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(pure_white, connectivity=8)
        for lbl in range(1, num_labels):
            area = stats[lbl, cv2.CC_STAT_AREA]
            if area < 28:
                continue
            comp = (labels == lbl).astype(np.uint8)
            ring = (cv2.dilate(comp, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))) > 0) & (comp == 0)
            if ring.sum() > 0:
                mean_ring_lum = float(lum[ring].mean())
                if mean_ring_lum < 224.0:
                    bg_mask |= (labels == lbl)

    # 3. Clean soft edge feathering + white fringe decontamination (NO white halo over dark twilight skies!)
    fg = (~bg_mask).astype(np.uint8) * 255
    # Erode 1px core + subtle smooth anti-alias transition on outermost 1.5px ring
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    fg_eroded = cv2.erode(fg, kernel, iterations=1)
    edge_ring = (fg > 0) & (fg_eroded == 0)

    alpha = fg.astype(np.float32) / 255.0
    # Soften anti-aliased fringe pixels that blended with white background
    fringe_white = edge_ring & (lum >= 200) & (sat <= 26)
    alpha[fringe_white] = np.clip((252.0 - lum[fringe_white]) / 56.0, 0.0, 1.0)
    # Mild Gaussian AA on alpha boundary only
    alpha_blur = cv2.GaussianBlur(alpha, (3, 3), 0.55)
    alpha = np.where(edge_ring, np.minimum(alpha, alpha_blur), alpha)
    alpha[bg_mask] = 0.0

    # Decontaminate white bleed on semi-transparent border pixels
    out_rgb = rgb.astype(np.float32)
    semi = (alpha > 0.05) & (alpha < 0.96)
    a_s = alpha[semi][:, None]
    out_rgb[semi] = np.clip((out_rgb[semi] - 255.0 * (1.0 - a_s)) / np.maximum(a_s, 0.15), 0.0, 255.0)
    # Remove tiny isolated specks (< 60 px)
    bin_fg = (alpha > 0.25).astype(np.uint8)
    n_lbl, lbls, st, _ = cv2.connectedComponentsWithStats(bin_fg, connectivity=8)
    if n_lbl > 2:
        max_area = max(st[1:, cv2.CC_STAT_AREA])
        for lbl in range(1, n_lbl):
            if st[lbl, cv2.CC_STAT_AREA] < max(45, int(max_area * 0.002)):
                alpha[lbls == lbl] = 0.0

    rgba = np.dstack([out_rgb.astype(np.uint8), np.clip(alpha * 255.0, 0, 255).astype(np.uint8)])
    return Image.fromarray(rgba, mode="RGBA")


def cut_black_bg_logo(pil_rgb: Image.Image) -> Image.Image:
    """Cleanly extract sculpted cartoon logo from solid pure black background."""
    rgb = np.array(pil_rgb.convert("RGB"), dtype=np.uint8)
    h, w, _ = rgb.shape
    max_c = rgb.max(axis=2).astype(np.int16)

    is_bg = (max_c <= 18).astype(np.uint8)
    padded = np.pad(is_bg, 1, mode="constant", constant_values=1)
    ff_mask = np.zeros((h + 4, w + 4), dtype=np.uint8)
    cv2.floodFill(padded, ff_mask, (0, 0), 2)
    ext_bg = (padded[1:-1, 1:-1] == 2)

    # Also cut pure-black interior holes (inside 'O', 'A', 'B', 'G', etc.)
    pure_black = max_c <= 10
    bg_mask = ext_bg | pure_black

    fg = (~bg_mask).astype(np.uint8) * 255
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    edge_ring = (fg > 0) & (cv2.erode(fg, kernel, iterations=1) == 0)
    alpha = fg.astype(np.float32) / 255.0
    alpha_blur = cv2.GaussianBlur(alpha, (3, 3), 0.65)
    alpha = np.where(edge_ring, np.minimum(alpha, alpha_blur), alpha)
    alpha[bg_mask] = 0.0

    # Keep crisp glowing starburst highlights on corners intact
    rgba = np.dstack([rgb, np.clip(alpha * 255.0, 0, 255).astype(np.uint8)])
    return Image.fromarray(rgba, mode="RGBA")


def trim_rgba(img: Image.Image, pad: int = 8) -> tuple[Image.Image, dict]:
    """Crop tightly around non-transparent pixels with clean padding and compute visual centroid."""
    arr = np.array(img)
    alpha = arr[:, :, 3]
    ys, xs = np.where(alpha > 20)
    if len(xs) == 0:
        return img, {"w": img.width, "h": img.height, "cxRatio": 0.5, "footYRatio": 1.0}
    x0, x1 = max(0, int(xs.min()) - pad), min(img.width, int(xs.max()) + 1 + pad)
    y0, y1 = max(0, int(ys.min()) - pad), min(img.height, int(ys.max()) + 1 + pad)
    cropped = img.crop((x0, y0, x1, y1))
    ca = np.array(cropped)[:, :, 3]
    cys, cxs = np.where(ca > 40)
    # Visual horizontal anchor: use lower-middle body centroid (35%..85% height) so wide swinging weapons
    # don't shift the character's planted torso backward when switching idle -> attack!
    h_c, w_c = cropped.height, cropped.width
    body_mask = (cys >= int(h_c * 0.25)) & (cys <= int(h_c * 0.88))
    if body_mask.sum() > 20:
        cx_ratio = float(np.median(cxs[body_mask]) / max(w_c, 1))
    else:
        cx_ratio = float(np.median(cxs) / max(w_c, 1))
    foot_y_ratio = float(int(cys.max()) / max(h_c, 1))
    return cropped, {
        "w": w_c,
        "h": h_c,
        "aspect": round(w_c / max(h_c, 1), 4),
        "cxRatio": round(cx_ratio, 4),
        "footYRatio": round(foot_y_ratio, 4),
    }


def resize_max(img: Image.Image, max_dim: int) -> Image.Image:
    w, h = img.size
    scale = min(1.0, max_dim / float(max(w, h)))
    if scale < 0.999:
        return img.resize((max(1, int(round(w * scale))), max(1, int(round(h * scale)))), Image.Resampling.LANCZOS)
    return img


def split_2x2(img: Image.Image) -> list[Image.Image]:
    w, h = img.size
    mx, my = w // 2, h // 2
    return [
        img.crop((0, 0, mx, my)),       # Top-Left
        img.crop((mx, 0, w, my)),       # Top-Right
        img.crop((0, my, mx, h)),       # Bottom-Left
        img.crop((mx, my, w, h)),       # Bottom-Right
    ]


def split_stage_top_bottom(img: Image.Image) -> tuple[Image.Image, Image.Image]:
    """Find the widest pure-white horizontal split row between top deck and bottom floating platform."""
    rgb = np.array(img.convert("RGB"))
    h, w, _ = rgb.shape
    row_min = rgb.min(axis=(1, 2))
    # Search in middle 35%..72% band for cleanest blank horizontal white gutter
    band_lo, band_hi = int(h * 0.35), int(h * 0.75)
    white_rows = np.where(row_min[band_lo:band_hi] >= 242)[0]
    if len(white_rows) > 0:
        split_y = band_lo + int(np.median(white_rows))
    else:
        split_y = int(h * 0.56)
    return img.crop((0, 0, w, split_y)), img.crop((0, split_y, w, h))


def measure_walkable_top_ratio(trimmed_rgba: Image.Image, central_span: tuple[float, float] = (0.28, 0.72)) -> float:
    """Measure exact normalized Y distance from top of sprite to flat walkable deck/platform surface."""
    alpha = np.array(trimmed_rgba)[:, :, 3]
    h, w = alpha.shape
    x0, x1 = int(w * central_span[0]), int(w * central_span[1])
    tops = []
    for x in range(x0, x1, 2):
        ys = np.where(alpha[:, x] > 80)[0]
        if len(ys) > 0:
            tops.append(int(ys[0]))
    if not tops:
        return 0.05
    # 55th percentile cleanly ignores any small center emblem rising slightly above the flat top deck
    y_walk = float(np.percentile(tops, 55))
    return round(y_walk / max(h, 1), 4)


def main() -> None:
    OUT_SPRITES.mkdir(parents=True, exist_ok=True)
    OUT_UI.mkdir(parents=True, exist_ok=True)
    QA_DIR.mkdir(parents=True, exist_ok=True)

    # ------------------------------------------------------------------
    # 1. Extract all 4 Holiday Fighters (4 expressive cartoon poses each!)
    # ------------------------------------------------------------------
    pose_names = ["idle", "run", "attack", "hitstun"]
    fighter_metrics: dict[str, dict] = {}
    qa_tiles: list[tuple[str, Image.Image]] = []

    for fid, src_path in SOURCES["fighters"].items():
        sheet = Image.open(src_path).convert("RGB")
        cells = split_2x2(sheet)
        f_dir = OUT_SPRITES / "fighters" / fid
        f_dir.mkdir(parents=True, exist_ok=True)
        fighter_metrics[fid] = {}
        for pname, cell in zip(pose_names, cells):
            cut = cut_white_bg_sprite(cell, allow_interior_holes=True)
            trimmed, meta = trim_rgba(cut, pad=6)
            sized = resize_max(trimmed, 512)
            out_p = f_dir / f"{pname}.webp"
            sized.save(out_p, format="WEBP", quality=92, method=4)
            meta["path"] = f"./assets/sprites/fighters/{fid}/{pname}.webp"
            meta["outW"], meta["outH"] = sized.size
            fighter_metrics[fid][pname] = meta
            if pname in ("idle", "attack"):
                qa_tiles.append((f"{fid}:{pname}", sized))
        print(f"[FIGHTER] Extracted 4 poses for {fid} -> {f_dir}")

    # ------------------------------------------------------------------
    # 2. Extract all 4 Illustrated 2.5D Arena Kits (Main Deck + Floating Platform)
    # ------------------------------------------------------------------
    arena_metrics: dict[str, dict] = {}
    for sid, src_path in SOURCES["arenas"].items():
        sheet = Image.open(src_path).convert("RGB")
        top_part, bot_part = split_stage_top_bottom(sheet)
        a_dir = OUT_SPRITES / "arenas" / sid
        a_dir.mkdir(parents=True, exist_ok=True)

        deck_cut = cut_white_bg_sprite(top_part, allow_interior_holes=True, trim_warm_glow=(sid == "north_pole"))
        deck_trim, deck_meta = trim_rgba(deck_cut, pad=4)
        # Measure exact walkable surface top line across central deck span!
        deck_walk_span = (0.28, 0.72) if sid != "valentine_sanctuary" else (0.14, 0.34)
        deck_walk_y = measure_walkable_top_ratio(deck_trim, deck_walk_span)
        deck_out = resize_max(deck_trim, 1280)
        deck_out.save(a_dir / "deck.webp", format="WEBP", quality=92, method=4)

        plat_cut = cut_white_bg_sprite(bot_part, allow_interior_holes=True, trim_warm_glow=(sid == "north_pole"))
        plat_trim, plat_meta = trim_rgba(plat_cut, pad=4)
        plat_walk_y = measure_walkable_top_ratio(plat_trim, (0.25, 0.75))
        plat_out = resize_max(plat_trim, 640)
        plat_out.save(a_dir / "platform.webp", format="WEBP", quality=92, method=4)

        arena_metrics[sid] = {
            "deck": {
                "path": f"./assets/sprites/arenas/{sid}/deck.webp",
                "w": deck_out.width,
                "h": deck_out.height,
                "aspect": round(deck_out.width / max(deck_out.height, 1), 4),
                "walkTopRatio": deck_walk_y,
            },
            "platform": {
                "path": f"./assets/sprites/arenas/{sid}/platform.webp",
                "w": plat_out.width,
                "h": plat_out.height,
                "aspect": round(plat_out.width / max(plat_out.height, 1), 4),
                "walkTopRatio": plat_walk_y,
            },
        }
        qa_tiles.append((f"{sid}:deck", deck_out))
        qa_tiles.append((f"{sid}:plat", plat_out))
        print(f"[ARENA] Extracted {sid}: deck walkTop={deck_walk_y:.3f} ({deck_out.size}), plat walkTop={plat_walk_y:.3f} ({plat_out.size})")

    # ------------------------------------------------------------------
    # 3. Extract 4 Pop-Out Transparent HUD Busts, 4 Cartoon Projectiles, Logo & Key Art
    # ------------------------------------------------------------------
    bust_ids = ["santa", "bunny", "leprechaun", "cupid"]
    bust_cells = split_2x2(Image.open(SOURCES["busts"]).convert("RGB"))
    for fid, cell in zip(bust_ids, bust_cells):
        cut = cut_white_bg_sprite(cell, allow_interior_holes=False)
        trimmed, _ = trim_rgba(cut, pad=4)
        sized = resize_max(trimmed, 360)
        sized.save(OUT_UI / f"bust_{fid}.webp", format="WEBP", quality=92, method=6)
        qa_tiles.append((f"bust:{fid}", sized))
    print("[UI] Extracted 4 pop-out transparent HUD busts -> assets/ui/bust_*.webp")

    proj_ids = ["present_bomb", "easter_egg", "gold_coin", "heart_arrow"]
    proj_dir = OUT_SPRITES / "projectiles"
    proj_dir.mkdir(parents=True, exist_ok=True)
    proj_metrics: dict[str, dict] = {}
    proj_cells = split_2x2(Image.open(SOURCES["projectiles"]).convert("RGB"))
    for pid, cell in zip(proj_ids, proj_cells):
        cut = cut_white_bg_sprite(cell, allow_interior_holes=False)
        trimmed, meta = trim_rgba(cut, pad=4)
        sized = resize_max(trimmed, 256)
        sized.save(proj_dir / f"{pid}.webp", format="WEBP", quality=92, method=6)
        proj_metrics[pid] = {
            "path": f"./assets/sprites/projectiles/{pid}.webp",
            "aspect": round(sized.width / max(sized.height, 1), 4),
        }
    print("[PROJ] Extracted 4 illustrated projectiles -> assets/sprites/projectiles/*.webp")

    # Sculpted Cartoon Title Logo (black bg -> crisp transparent WebP!)
    logo_cut = cut_black_bg_logo(Image.open(SOURCES["logo"]).convert("RGB"))
    logo_trim, _ = trim_rgba(logo_cut, pad=6)
    logo_out = resize_max(logo_trim, 920)
    logo_out.save(OUT_UI / "game_logo.webp", format="WEBP", quality=94, method=6)
    qa_tiles.append(("logo", logo_out))

    # Full-Bleed Title Key Art (16:9 WebP)
    key_art = Image.open(SOURCES["title_key_art"]).convert("RGB")
    key_art_out = resize_max(key_art, 1440)
    key_art_out.save(OUT_UI / "title_key_art.webp", format="WEBP", quality=90, method=6)
    print(f"[UI] Extracted game_logo.webp ({logo_out.size}) and title_key_art.webp ({key_art_out.size})")

    # Save unified sprite metrics JSON for Three.js 2.5D runtime
    manifest_25d = {
        "fighters": fighter_metrics,
        "arenas": arena_metrics,
        "projectiles": proj_metrics,
    }
    (OUT_SPRITES / "sprites_manifest.json").write_text(json.dumps(manifest_25d, indent=2), encoding="utf-8")

    # Render dark-navy QA inspection contact sheet so we verify ZERO white halos & ZERO clipped whites!
    cols = 4
    rows = (len(qa_tiles) + cols - 1) // cols
    tw, th = 360, 260
    sheet_img = Image.new("RGBA", (cols * tw, rows * th), (18, 28, 52, 255))
    draw = ImageDraw.Draw(sheet_img)
    for idx, (label, tile) in enumerate(qa_tiles):
        r_i, c_i = divmod(idx, cols)
        ox, oy = c_i * tw, r_i * th
        # Draw subtle slate checker behind each cutout to expose any white halo instantly!
        draw.rectangle([ox + 6, oy + 6, ox + tw - 6, oy + th - 6], fill=(24, 38, 68, 255), outline=(64, 92, 140, 255))
        fit = tile.copy()
        fit.thumbnail((tw - 24, th - 40), Image.Resampling.LANCZOS)
        px = ox + (tw - fit.width) // 2
        py = oy + 26 + (th - 34 - fit.height) // 2
        sheet_img.alpha_composite(fit, (px, py))
        draw.text((ox + 12, oy + 10), label, fill=(245, 220, 140, 255))
    out_qa = QA_DIR / "qa_25d_extracted_sprites.png"
    sheet_img.convert("RGB").save(out_qa)
    print(f"[QA] Saved sprite cutout verification contact sheet -> {out_qa}")


if __name__ == "__main__":
    main()
