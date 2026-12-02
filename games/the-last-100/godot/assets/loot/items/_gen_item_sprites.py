"""Generate stylized 64x64 loot item icons + condition frames for The Last 100.

Industrial miniature look: charcoal ground, category accent, gold edges.
Condition variants are composed as border overlays (poor/good/top/ultrarare).
"""
from __future__ import annotations

import json
import os
import shutil
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent
# .../godot/assets/loot/items → parents[4]=the-last-100, parents[6]=repo root
GAME_ROOT = Path(__file__).resolve().parents[4]
REPO_ROOT = Path(__file__).resolve().parents[6]
CONTENT = GAME_ROOT / "content" / "loot-items.json"
SHARED = REPO_ROOT / "runtime" / "assets" / "sprites" / "loot-items"

SIZE = 64
PAD = 6

ACCENTS = {
    "weapons": (224, 112, 64, 255),
    "armor": (106, 140, 172, 255),
    "tools": (212, 175, 55, 255),
    "food": (124, 188, 92, 255),
    "medicine": (92, 196, 192, 255),
    "materials": (154, 143, 122, 255),
    "electronics": (122, 160, 255, 255),
    "gear": (196, 165, 116, 255),
}

CONDITION_BORDER = {
    "poor": (138, 106, 74, 255),
    "good": (212, 175, 55, 255),
    "top": (242, 213, 107, 255),
    "ultrarare": (255, 224, 138, 255),
}

CONDITION_GLOW = {
    "poor": (80, 60, 40, 40),
    "good": (212, 175, 55, 35),
    "top": (255, 230, 140, 70),
    "ultrarare": (255, 220, 120, 100),
}


def hash_str(text: str) -> int:
    h = 2166136261
    for ch in text:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def mix(a, b, t):
    return tuple(int(a[i] * (1 - t) + b[i] * t) for i in range(4))


def base_plate(accent):
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((1, 1, SIZE - 2, SIZE - 2), radius=10, fill=(22, 24, 26, 255))
    d.rounded_rectangle((3, 3, SIZE - 4, SIZE - 4), radius=8, fill=(34, 36, 40, 255))
    d.rounded_rectangle(
        (5, 5, SIZE - 6, SIZE - 6),
        radius=7,
        outline=mix(accent, (255, 255, 255, 255), 0.25),
        width=1,
    )
    # subtle top sheen
    sheen = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sheen)
    sd.rounded_rectangle((6, 6, SIZE - 7, 18), radius=4, fill=(255, 255, 255, 18))
    return Image.alpha_composite(img, sheen)


def draw_glyph(img: Image.Image, category: str, item_id: str, accent):
    d = ImageDraw.Draw(img)
    seed = hash_str(item_id)
    cx = cy = SIZE // 2
    a = accent

    def shift(n, mod):
        return (seed >> n) % mod

    if category == "weapons":
        d.polygon(
            [(cx - 4, cy + 18), (cx + 4, cy + 18), (cx + 2, cy - 16), (cx - 2, cy - 16)],
            fill=a,
        )
        d.ellipse((cx - 10, cy + 10, cx + 10, cy + 22), outline=a, width=2)
        if shift(3, 2):
            d.line((cx + 6, cy - 8, cx + 16, cy - 14), fill=mix(a, (255, 220, 180, 255), 0.4), width=3)
    elif category == "armor":
        d.rounded_rectangle((cx - 14, cy - 10, cx + 14, cy + 16), radius=6, outline=a, width=3)
        d.arc((cx - 12, cy - 20, cx + 12, cy - 2), 200, 340, fill=a, width=3)
        d.line((cx, cy - 6, cx, cy + 12), fill=mix(a, (255, 255, 255, 255), 0.3), width=2)
    elif category == "tools":
        d.rectangle((cx - 3, cy - 18, cx + 3, cy + 8), fill=a)
        d.ellipse((cx - 12, cy + 6, cx + 12, cy + 20), outline=a, width=3)
        d.line((cx - 14, cy - 10, cx + 14, cy - 4), fill=mix(a, (40, 40, 40, 255), 0.2), width=4)
    elif category == "food":
        d.rounded_rectangle((cx - 14, cy - 8, cx + 14, cy + 14), radius=4, fill=a)
        d.rectangle((cx - 10, cy - 14, cx + 10, cy - 6), fill=mix(a, (80, 60, 40, 255), 0.35))
        d.ellipse((cx - 6, cy - 2, cx + 6, cy + 8), fill=(40, 36, 30, 180))
    elif category == "medicine":
        d.rounded_rectangle((cx - 10, cy - 16, cx + 10, cy + 16), radius=5, outline=a, width=3)
        d.rectangle((cx - 3, cy - 8, cx + 3, cy + 8), fill=a)
        d.rectangle((cx - 8, cy - 3, cx + 8, cy + 3), fill=a)
    elif category == "materials":
        pts = [
            (cx - 14 + shift(2, 4), cy + 12),
            (cx - 6, cy - 14),
            (cx + 8, cy - 10),
            (cx + 14, cy + 10),
        ]
        d.polygon(pts, fill=a)
        d.line((cx - 8, cy, cx + 10, cy + 2), fill=(30, 30, 28, 200), width=2)
    elif category == "electronics":
        d.rounded_rectangle((cx - 16, cy - 12, cx + 16, cy + 12), radius=3, fill=mix(a, (20, 24, 40, 255), 0.45))
        for i in range(4):
            x = cx - 10 + i * 7
            d.rectangle((x, cy - 6, x + 4, cy + 6), fill=a if i % 2 == 0 else mix(a, (255, 255, 255, 255), 0.35))
        d.line((cx - 14, cy + 14, cx + 14, cy + 14), fill=a, width=2)
    else:  # gear
        d.ellipse((cx - 14, cy - 14, cx + 14, cy + 14), outline=a, width=3)
        d.ellipse((cx - 6, cy - 6, cx + 6, cy + 6), fill=a)
        for ang in range(0, 360, 45):
            # tick marks as bag/utility cues
            import math

            rad = math.radians(ang + shift(5, 20))
            x0 = cx + int(10 * math.cos(rad))
            y0 = cy + int(10 * math.sin(rad))
            x1 = cx + int(16 * math.cos(rad))
            y1 = cy + int(16 * math.sin(rad))
            d.line((x0, y0, x1, y1), fill=a, width=2)

    # item fingerprint dots
    for i in range(3):
        x = PAD + 4 + ((seed >> (i * 5)) % (SIZE - 2 * PAD - 10))
        y = SIZE - PAD - 8 - (i * 3)
        d.point((x, y), fill=mix(a, (255, 255, 255, 255), 0.5))


def apply_condition(base: Image.Image, condition: str) -> Image.Image:
    img = base.copy()
    border = CONDITION_BORDER[condition]
    glow = CONDITION_GLOW[condition]
    overlay = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    d.rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=10, outline=border, width=3)
    if condition in ("top", "ultrarare"):
        d.rounded_rectangle((2, 2, SIZE - 3, SIZE - 3), radius=9, outline=mix(border, (255, 255, 255, 255), 0.35), width=1)
    glow_layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow_layer)
    gd.rounded_rectangle((1, 1, SIZE - 2, SIZE - 2), radius=10, fill=glow)
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=2 if condition != "ultrarare" else 3))
    img = Image.alpha_composite(img, glow_layer)
    img = Image.alpha_composite(img, overlay)
    if condition == "poor":
        scratch = ImageDraw.Draw(img)
        scratch.line((10, 18, 22, 44), fill=(40, 30, 20, 120), width=1)
        scratch.line((40, 12, 50, 36), fill=(40, 30, 20, 90), width=1)
    if condition == "ultrarare":
        star = ImageDraw.Draw(img)
        star.ellipse((SIZE - 16, 6, SIZE - 8, 14), fill=(255, 236, 160, 230))
        star.ellipse((SIZE - 14, 8, SIZE - 10, 12), fill=(255, 250, 220, 255))
    return img


def ensure_dir(path: Path):
    path.mkdir(parents=True, exist_ok=True)


def main():
    pack = json.loads(CONTENT.read_text(encoding="utf-8"))
    items = pack["items"]
    conditions = [c["id"] for c in pack["conditions"]]
    assert len(pack["categories"]) == 8
    assert len(items) == 80

    written = []
    for item in items:
        cat = item["category"]
        accent = ACCENTS[cat]
        rel = Path(item["sprite"])
        out_dir = ROOT / rel.parent
        ensure_dir(out_dir)
        base = base_plate(accent)
        draw_glyph(base, cat, item["id"], accent)
        base_path = ROOT / rel
        base.save(base_path)
        written.append(base_path)

        cond_dir = out_dir / "conditions"
        ensure_dir(cond_dir)
        stem = rel.stem
        for cond in conditions:
            composed = apply_condition(base, cond)
            path = cond_dir / f"{stem}__{cond}.png"
            composed.save(path)
            written.append(path)

    # category atlases (10 icons in a row)
    atlas_dir = ROOT / "_atlases"
    ensure_dir(atlas_dir)
    by_cat = {}
    for item in items:
        by_cat.setdefault(item["category"], []).append(item)
    for cat, cat_items in by_cat.items():
        atlas = Image.new("RGBA", (SIZE * 10, SIZE), (0, 0, 0, 0))
        for i, item in enumerate(sorted(cat_items, key=lambda x: x["id"])):
            icon = Image.open(ROOT / item["sprite"]).convert("RGBA")
            atlas.paste(icon, (i * SIZE, 0), icon)
        atlas.save(atlas_dir / f"{cat}.png")

    # mirror into engine-shared tree
    if SHARED.exists():
        shutil.rmtree(SHARED)
    ensure_dir(SHARED)
    for src in written:
        rel = src.relative_to(ROOT)
        dest = SHARED / rel
        ensure_dir(dest.parent)
        shutil.copy2(src, dest)
    for atlas in (atlas_dir).glob("*.png"):
        dest = SHARED / "_atlases" / atlas.name
        ensure_dir(dest.parent)
        shutil.copy2(atlas, dest)

    meta = {
        "count": len(items),
        "categories": 8,
        "conditions": conditions,
        "size": SIZE,
        "paths": {
            "game": str(ROOT.as_posix()),
            "shared": str(SHARED.as_posix()),
        },
    }
    (ROOT / "GENERATED.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    (SHARED / "SOURCE.md").write_text(
        "# Loot item sprites (shared)\n\n"
        "Generated industrial-miniature icons for Craftera games.\n"
        "Source of truth catalog: `games/the-last-100/content/loot-items.json`.\n"
        "License: original generated assets for this repo (use freely in Craftera games).\n",
        encoding="utf-8",
    )
    print(f"wrote {len(written)} pngs + atlases; mirrored to {SHARED}")


if __name__ == "__main__":
    main()
