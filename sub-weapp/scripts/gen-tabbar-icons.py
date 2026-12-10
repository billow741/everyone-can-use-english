#!/usr/bin/env python3
"""
Generate 81x81 PNG tabBar icons (4x supersampled anti-aliased) for SunnyBridge v6.
Colors: inactive #9CA3AF, active #D97706 (per spec v3 §2.4).
"""

import os
from PIL import Image, ImageDraw

OUT_DIR = "/home/billow/enjoy-build/sub-weapp/src/assets/tabbar"
SIZE = 81
SCALE = 4
W = SIZE * SCALE
INACTIVE = (156, 163, 175, 255)  # #9CA3AF
ACTIVE = (217, 119, 6, 255)      # #D97706


def s(v):
    # Map 24x24 viewBox coordinates into WxW with 2px padding
    pad = 1.5
    return (v + pad) / (24.0 + 2 * pad) * W


def stroke_w():
    # ~1.5px on 24x24 viewBox -> ~5px on 81x81 -> ~20px on 4x
    return int(round(1.6 * (W / 27.0)))


def draw_mic(draw, color):
    sw = stroke_w()
    # Mic capsule: x 9..15, y 2..13, rx=3
    draw.rounded_rectangle([s(9), s(2), s(15), s(13)], radius=int((s(15) - s(9)) / 2), outline=color, width=sw)
    # Outer arc: M19 10 v2 a7 7 0 0 1 -14 0 v-2
    draw.line([(s(5), s(10)), (s(5), s(12))], fill=color, width=sw)
    draw.line([(s(19), s(10)), (s(19), s(12))], fill=color, width=sw)
    draw.arc([s(5), s(5), s(19), s(19)], start=0, end=180, fill=color, width=sw)
    # Stand
    draw.line([(s(12), s(19)), (s(12), s(22))], fill=color, width=sw)
    draw.line([(s(8), s(22)), (s(16), s(22))], fill=color, width=sw)


def draw_blocks(draw, color):
    sw = stroke_w()
    # 4 rounded blocks (puzzle/phonics building blocks)
    r = int(2.0 * W / 27.0)
    draw.rounded_rectangle([s(3), s(3), s(10.5), s(10.5)], radius=r, outline=color, width=sw)
    draw.rounded_rectangle([s(13.5), s(3), s(21), s(10.5)], radius=r, outline=color, width=sw)
    draw.rounded_rectangle([s(3), s(13.5), s(10.5), s(21)], radius=r, outline=color, width=sw)
    draw.rounded_rectangle([s(13.5), s(13.5), s(21), s(21)], radius=r, outline=color, width=sw)


def draw_book(draw, color):
    sw = stroke_w()
    # Open book: left and right pages
    # Left page outline
    draw.line([(s(2), s(4)), (s(8.5), s(4)), (s(12), s(7)), (s(12), s(20)), (s(8.5), s(18)), (s(2), s(18)), (s(2), s(4))], fill=color, width=sw, joint="curve")
    # Right page outline
    draw.line([(s(22), s(4)), (s(15.5), s(4)), (s(12), s(7)), (s(12), s(20)), (s(15.5), s(18)), (s(22), s(18)), (s(22), s(4))], fill=color, width=sw, joint="curve")


def draw_calendar_check(draw, color):
    sw = stroke_w()
    r = int(2.2 * W / 27.0)
    draw.rounded_rectangle([s(3), s(4.5), s(21), s(21)], radius=r, outline=color, width=sw)
    draw.line([(s(8), s(2.5)), (s(8), s(6.5))], fill=color, width=sw)
    draw.line([(s(16), s(2.5)), (s(16), s(6.5))], fill=color, width=sw)
    draw.line([(s(3), s(10)), (s(21), s(10))], fill=color, width=sw)
    # Checkmark
    draw.line([(s(8.8), s(15.5)), (s(11.2), s(17.8)), (s(15.5), s(13.2))], fill=color, width=sw, joint="curve")


ICONS = {
    "eval": draw_mic,
    "family": draw_blocks,
    "stories": draw_book,
    "apply": draw_calendar_check,
}


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for name, fn in ICONS.items():
        for suffix, color in [("", INACTIVE), ("-active", ACTIVE)]:
            img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
            draw = ImageDraw.Draw(img)
            fn(draw, color)
            out = img.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
            path = os.path.join(OUT_DIR, f"{name}{suffix}.png")
            out.save(path, "PNG")
            print("Saved", path)


if __name__ == "__main__":
    main()
