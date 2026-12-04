#!/opt/miniconda3/bin/python3
"""Sudoku-100 Android icon generator (zero external assets).

Draws a clean 9x9 sudoku grid: cream card, ink lines, a few given digits in
ink and one player digit in accent blue. Regenerates:
  - launcher icons (legacy square + round) at 48/72/96/144/192
  - adaptive foregrounds at 108/162/216/324/432 (icon at ~72% canvas)
  - every splash.png found under res/drawable*, same size as found
Run from the repo root; targets android/app/src/main/res/.
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFont

CREAM = (245, 242, 234, 255)      # --bg   #f5f2ea
CARD = (255, 253, 247, 255)       # --card #fffdf7
INK = (43, 42, 38, 255)           # --ink  #2b2a26
ACCENT = (58, 111, 216, 255)      # --accent #3a6fd8

# given digits (ink) and player digits (accent) placed on the 9x9 grid
GIVENS = {(0, 0): 5, (0, 2): 7, (1, 4): 3, (2, 1): 9, (2, 7): 6,
          (4, 3): 8, (5, 4): 4, (6, 2): 1, (7, 6): 9, (8, 5): 3}
PLAYER = {(1, 7): 1, (6, 6): 4}

FONT_CANDIDATES = [
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/System/Library/Fonts/Supplemental/Verdana.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
]


def load_font(size):
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    return ImageFont.load_default()


def draw_icon(size, scale=1.0):
    """Cream rounded card + sudoku grid, drawn at `size` (simplified digits below 96px)."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = int(size * scale)
    off = (size - s) // 2
    radius = int(s * 0.16)
    # card
    d.rounded_rectangle([off, off, off + s - 1, off + s - 1],
                        radius=radius, fill=CREAM)
    cell = s / 9
    thin = max(1, int(s * 0.014))
    thick = max(2, int(s * 0.045))
    # cell lines then box lines
    for k in range(1, 9):
        p = off + int(round(cell * k))
        w = thick if k % 3 == 0 else thin
        d.line([(p, off + 2), (p, off + s - 3)], fill=INK, width=w)
        d.line([(off + 2, p), (off + s - 3, p)], fill=INK, width=w)
    # border
    d.rounded_rectangle([off + 1, off + 1, off + s - 2, off + s - 2],
                        radius=radius, outline=INK, width=thick)
    if s >= 96:
        cells = [(rc, digit, INK) for rc, digit in GIVENS.items()]
        cells += [(rc, digit, ACCENT) for rc, digit in PLAYER.items()]
        fsize = max(8, int(cell * 0.52))
    else:
        # tiny launcher: three bold digits on the diagonal, one accent
        cells = [((1, 1), 5, INK), ((4, 4), 3, INK), ((7, 7), 8, INK),
                 ((5, 5), 4, ACCENT)]
        fsize = max(5, int(cell * 0.68))
    font = load_font(fsize)
    for (r, c), digit, color in cells:
        x = off + int((c + 0.5) * cell)
        y = off + int((r + 0.5) * cell)
        txt = str(digit)
        bbox = d.textbbox((0, 0), txt, font=font)
        w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
        d.text((x - w / 2 - bbox[0], y - h / 2 - bbox[1]), txt,
               font=font, fill=color)
    return img


RES = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                   "android", "app", "src", "main", "res")

LAUNCHER = {"mipmap-mdpi": 48, "mipmap-hdpi": 72, "mipmap-xhdpi": 96,
            "mipmap-xxhdpi": 144, "mipmap-xxxhdpi": 192}
FOREGROUND = {"mipmap-mdpi": 108, "mipmap-hdpi": 162, "mipmap-xhdpi": 216,
              "mipmap-xxhdpi": 324, "mipmap-xxxhdpi": 432}


def main():
    made = []
    for dpi, size in LAUNCHER.items():
        icon = draw_icon(size)
        for name in ("ic_launcher.png", "ic_launcher_round.png"):
            out = os.path.join(RES, dpi, name)
            icon.save(out)
            made.append(out)
    for dpi, size in FOREGROUND.items():
        icon = draw_icon(size, scale=0.72)
        out = os.path.join(RES, dpi, "ic_launcher_foreground.png")
        icon.save(out)
        made.append(out)
    # splashes: redraw every splash.png found, at the size it already has
    for dirpath, dirnames, filenames in os.walk(RES):
        if "splash.png" not in filenames:
            continue
        out = os.path.join(dirpath, "splash.png")
        with Image.open(out) as cur:
            w, h = cur.size
        img = Image.new("RGBA", (w, h), CREAM)
        short = min(w, h)
        icon = draw_icon(int(short * 0.30))
        img.alpha_composite(icon, ((w - icon.width) // 2, (h - icon.height) // 2))
        img.convert("RGB").save(out)
        made.append(out)
    print(f"regenerated {len(made)} icons")
    for m in made:
        print(" ", os.path.relpath(m, RES))


if __name__ == "__main__":
    sys.exit(main())
