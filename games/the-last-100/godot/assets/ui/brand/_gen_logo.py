"""Generate original charcoal+gold main-menu brand logo (CC0 / in-repo)."""
from __future__ import annotations

import math
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = os.path.dirname(os.path.abspath(__file__))
W, H = 1100, 240

GOLD = (212, 175, 55, 255)
GOLD_HI = (237, 220, 154, 255)
GOLD_DIM = (168, 136, 42, 255)
GOLD_EDGE = (120, 98, 30, 255)
CHARCOAL = (26, 28, 30, 235)


def main() -> None:
	img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
	d = ImageDraw.Draw(img)

	cx, cy, r = 112, 120, 92
	for i, col in enumerate([GOLD_EDGE, GOLD, GOLD_HI, GOLD]):
		inset = i
		d.ellipse(
			(cx - r + inset, cy - r + inset, cx + r - inset, cy + r - inset),
			outline=col,
			width=2 if i < 3 else 3,
		)
	d.ellipse((cx - r + 10, cy - r + 10, cx + r - 10, cy + r - 10), fill=CHARCOAL)
	d.ellipse((cx - r + 18, cy - r + 18, cx + r - 18, cy + r - 18), outline=GOLD_DIM, width=2)

	door = (cx - 32, cy - 46, cx + 32, cy + 40)
	d.rounded_rectangle(door, radius=4, outline=GOLD, width=3)
	d.rounded_rectangle(
		(door[0] + 6, door[1] + 6, door[2] - 6, door[3] - 6),
		radius=2,
		outline=GOLD_DIM,
		width=1,
	)
	d.rectangle((cx + 16, cy - 34, cx + 22, cy + 28), fill=GOLD_HI)
	for hy in (cy - 26, cy - 2, cy + 22):
		d.ellipse((cx - 38, hy - 4, cx - 30, hy + 4), fill=GOLD)

	for a in range(0, 360, 15):
		rad = math.radians(a)
		x0 = cx + math.cos(rad) * (r - 14)
		y0 = cy + math.sin(rad) * (r - 14)
		x1 = cx + math.cos(rad) * (r - 8)
		y1 = cy + math.sin(rad) * (r - 8)
		d.line(
			[(x0, y0), (x1, y1)],
			fill=GOLD if a % 45 == 0 else GOLD_DIM,
			width=2 if a % 45 == 0 else 1,
		)

	font_title = ImageFont.truetype(r"C:\Windows\Fonts\seguisb.ttf", 88)
	font_sub = ImageFont.truetype(r"C:\Windows\Fonts\seguisb.ttf", 20)
	font_seal = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 26)

	tb = d.textbbox((0, 0), "100", font=font_seal)
	tw, th = tb[2] - tb[0], tb[3] - tb[1]
	d.text((cx - tw / 2, cy + 44 - th / 2), "100", font=font_seal, fill=GOLD_HI)

	text = "THE LAST 100"
	tx, ty = 236, 58
	glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
	gd = ImageDraw.Draw(glow)
	gd.text((tx, ty), text, font=font_title, fill=(212, 175, 55, 100))
	glow = glow.filter(ImageFilter.GaussianBlur(radius=7))
	img = Image.alpha_composite(img, glow)
	d = ImageDraw.Draw(img)

	d.text((tx + 1, ty + 2), text, font=font_title, fill=GOLD_EDGE)
	d.text((tx, ty), text, font=font_title, fill=GOLD)

	bbox = d.textbbox((tx, ty), text, font=font_title)
	d.rectangle((tx, bbox[3] + 8, bbox[2], bbox[3] + 11), fill=GOLD)
	d.rectangle((tx, bbox[3] + 14, tx + 140, bbox[3] + 15), fill=GOLD_DIM)
	d.text((tx, bbox[3] + 22), "HOLD THE SEAL", font=font_sub, fill=GOLD_DIM)

	path = os.path.join(OUT, "logo_the_last_100.png")
	img.save(path, "PNG")
	print("wrote", path, img.size)


if __name__ == "__main__":
	main()
