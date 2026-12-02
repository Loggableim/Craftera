"""Regenerate charcoal+gold 9-slice UI frames with light bevel depth."""
from __future__ import annotations

import os

from PIL import Image, ImageDraw

OUT = os.path.dirname(os.path.abspath(__file__))

CHARCOAL = (26, 28, 30, 255)
CHARCOAL_PANEL = (36, 38, 40, 255)
CHARCOAL_RAISED = (46, 50, 54, 255)
CHARCOAL_DEEP = (18, 19, 21, 255)
GOLD = (212, 175, 55, 255)
GOLD_DIM = (168, 136, 42, 255)
GOLD_HI = (237, 220, 154, 255)
GOLD_EDGE = (120, 98, 30, 255)
MUTED = (90, 90, 86, 255)
CAUTION = (242, 183, 56, 255)
CRITICAL = (209, 82, 82, 255)


def rr(draw, box, radius, fill=None, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def vertical_fill(img, box, c0, c1, radius):
    x0, y0, x1, y1 = box
    w, h = x1 - x0 + 1, y1 - y0 + 1
    grad = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = grad.load()
    for y in range(h):
        t = y / max(1, h - 1)
        color = tuple(int(c0[i] * (1 - t) + c1[i] * t) for i in range(4))
        for x in range(w):
            px[x, y] = color
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
    img.paste(grad, (x0, y0), mask)


def frame(size, radius, fill0, fill1, border, border_hi, border_lo, accent_left=None):
    w, h = size
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    rr(d, (0, 0, w - 1, h - 1), radius, fill=border_lo)
    rr(d, (1, 1, w - 2, h - 2), max(1, radius - 1), fill=border)
    hi = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hi)
    rr(hd, (2, 2, w - 3, h - 3), max(1, radius - 2), outline=border_hi, width=1)
    img = Image.alpha_composite(img, hi)
    inset = 3
    vertical_fill(img, (inset, inset, w - 1 - inset, h - 1 - inset), fill0, fill1, max(1, radius - inset))
    sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle(
        (inset, inset, w - 1 - inset, inset + 4),
        radius=max(1, radius - inset),
        fill=(0, 0, 0, 55),
    )
    img = Image.alpha_composite(img, sh)
    bh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bh)
    bd.line(
        [(inset + radius, h - 1 - inset), (w - 1 - inset - radius, h - 1 - inset)],
        fill=(255, 255, 255, 18),
        width=1,
    )
    img = Image.alpha_composite(img, bh)
    if accent_left is not None:
        ad = ImageDraw.Draw(img)
        ax0 = inset + 2
        ax1 = ax0 + 4
        ad.rectangle((ax0, inset + 3, ax1, h - 1 - inset - 3), fill=accent_left)
        ad.line(
            [(ax1 + 2, inset + 4), (ax1 + 2, h - 1 - inset - 4)],
            fill=(*accent_left[:3], 90),
            width=1,
        )
    return img


def main() -> None:
    frame((64, 64), 10, CHARCOAL_PANEL, CHARCOAL, GOLD, GOLD_HI, GOLD_EDGE).save(
        os.path.join(OUT, "panel_frame.png")
    )
    frame((48, 48), 8, CHARCOAL_RAISED, CHARCOAL_PANEL, GOLD, GOLD_HI, GOLD_EDGE).save(
        os.path.join(OUT, "chip_frame.png")
    )
    frame((64, 64), 10, CHARCOAL_RAISED, CHARCOAL_PANEL, GOLD, GOLD_HI, GOLD_EDGE).save(
        os.path.join(OUT, "button_normal.png")
    )
    frame((64, 64), 10, (56, 58, 52, 255), (46, 48, 40, 255), GOLD_HI, (255, 240, 180, 255), GOLD).save(
        os.path.join(OUT, "button_hover.png")
    )
    frame((64, 64), 10, CHARCOAL_DEEP, CHARCOAL, GOLD_DIM, GOLD, GOLD_EDGE).save(
        os.path.join(OUT, "button_pressed.png")
    )
    frame((64, 64), 10, (32, 32, 32, 255), (28, 28, 28, 255), MUTED, (120, 118, 110, 255), (60, 60, 58, 255)).save(
        os.path.join(OUT, "button_disabled.png")
    )
    frame((96, 48), 8, CHARCOAL_PANEL, CHARCOAL, GOLD, GOLD_HI, GOLD_EDGE, accent_left=GOLD).save(
        os.path.join(OUT, "alert_chip.png")
    )
    frame(
        (96, 48),
        8,
        CHARCOAL_PANEL,
        CHARCOAL,
        CAUTION,
        (255, 220, 140, 255),
        (160, 110, 20, 255),
        accent_left=CAUTION,
    ).save(os.path.join(OUT, "alert_chip_caution.png"))
    frame(
        (96, 48),
        8,
        (40, 28, 28, 255),
        (28, 20, 20, 255),
        CRITICAL,
        (240, 150, 150, 255),
        (120, 40, 40, 255),
        accent_left=CRITICAL,
    ).save(os.path.join(OUT, "alert_chip_critical.png"))
    print("wrote frames to", OUT)


if __name__ == "__main__":
    main()
