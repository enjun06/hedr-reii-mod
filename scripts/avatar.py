"""Membuat avatar reii dari art/*.png: gambar diam (.png) dan animasi berulang (.webp) di mod/avatar.

Jalankan `python scripts/avatar.py` (butuh Pillow) setelah mengganti gambar di art/.
"""
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SIZE, S, FPS = 144, 432, 25  # digambar 3x lebih besar lalu diperkecil
TAU = math.tau
LINE = (74, 60, 140)


def hexagon(r):
    return [(S / 2 + r * math.sin(TAU * i / 6), S / 2 - r * math.cos(TAU * i / 6)) for i in range(6)]


MASK = Image.new("L", (S, S))
ImageDraw.Draw(MASK).polygon(hexagon(S * 0.44), fill=255)


def cut(name, box, edge):
    """Buang latar polos yang menyambung ke tepi gambar, lalu ambil bagian `box`."""
    im = Image.open(ROOT / "art" / f"{name}.png").convert("RGBA")
    im = Image.alpha_composite(Image.new("RGBA", im.size, edge + (255,)), im).convert("RGB")
    w, h = im.size
    px = im.load()
    near = lambda p: sum(abs(a - b) for a, b in zip(p, edge)) < 60
    pink = lambda p: name == "done" and p[0] > 215 and p[1] < 175 and p[2] > 165  # bintang di belakang badan
    seen = bytearray(w * h)
    todo = [(x, y) for x in range(w) for y in (0, h - 1)] + [(x, y) for y in range(h) for x in (0, w - 1)]
    while todo:
        x, y = todo.pop()
        if 0 <= x < w and 0 <= y < h and not seen[y * w + x] and (near(px[x, y]) or pink(px[x, y])):
            seen[y * w + x] = 1
            todo += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    # Hanya bagian terbesar yang dipakai; coretan lepas di latar ikut dibuang.
    best, done = [], bytearray(seen)
    for start in range(w * h):
        if done[start]:
            continue
        part, todo = [], [start]
        done[start] = 1
        while todo:
            i = todo.pop()
            part.append(i)
            for j in ((i + 1) if (i + 1) % w else -1, (i - 1) if i % w else -1, i + w, i - w):
                if 0 <= j < w * h and not done[j]:
                    done[j] = 1
                    todo.append(j)
        best = max(best, part, key=len)
    solid = bytearray(w * h)
    for i in best:
        solid[i] = 255
    mask = Image.frombytes("L", (w, h), bytes(solid)).filter(ImageFilter.MedianFilter(5))
    pad = Image.new("L", (w + 40, h + 20))
    pad.paste(mask, (20, 20))
    out = Image.new("RGBA", pad.size, (48, 38, 74, 0))
    out.putalpha(pad.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1)))
    body = Image.new("RGBA", pad.size)
    body.paste(im, (20, 20))
    body.putalpha(pad.filter(ImageFilter.GaussianBlur(0.7)))
    out.alpha_composite(body)
    x0, y0, x1, y1 = box
    return out.crop((x0 + 20, y0 + 20, x1 + 20, y1 + 20))


def backdrop(top, bottom):
    im = Image.new("RGBA", (S, S))
    d = ImageDraw.Draw(im)
    for y in range(S):
        d.line([(0, y), (S, y)], fill=tuple(round(a + (b - a) * y / S) for a, b in zip(top, bottom)) + (255,))
    return im


def put(im, figure, width, bottom, dx=0.0, dy=0.0, angle=0.0, squash=0.0):
    """Tempel figur dengan kaki di `bottom`; `squash` > 0 memendek dan melebar."""
    w = S * width * (1 + squash)
    h = S * width * figure.height / figure.width * (1 - squash)
    f = figure.resize((round(w), round(h)), Image.LANCZOS)
    layer = Image.new("RGBA", (S, S))
    x, y = S * (0.5 + dx) - w / 2, S * (bottom + dy) - h
    layer.paste(f, (round(x), round(y)))
    im.alpha_composite(layer.rotate(angle, Image.BICUBIC, center=(S / 2, S * bottom)))


def star(d, x, y, r, color):
    pts = [(S * x + S * r * (1 if i % 2 == 0 else 0.3) * math.sin(TAU * i / 8), S * y - S * r * (1 if i % 2 == 0 else 0.3) * math.cos(TAU * i / 8)) for i in range(8)]
    d.polygon(pts, fill=color)


def on_edge(p):
    """Titik di garis segi enam; p 0..1 berjalan rata sepanjang keliling."""
    pts, q = hexagon(S * 0.44), (p % 1) * 6
    (x0, y0), (x1, y1), k = pts[int(q)], pts[(int(q) + 1) % 6], q % 1
    return x0 + (x1 - x0) * k, y0 + (y1 - y0) * k


def finish(im, over=None):
    im.putalpha(ImageChops.multiply(im.getchannel("A"), MASK))
    if over:
        im.alpha_composite(over)
    return im.resize((SIZE, SIZE), Image.LANCZOS)


def idle(figure, t):
    """Senang: goyang ke kiri dan kanan sambil memantul pelan, bintang berkedip."""
    im = backdrop((255, 226, 168), (255, 170, 178))
    d = ImageDraw.Draw(im)
    for x, y, at in ((0.17, 0.36, 0), (0.86, 0.42, 0.5), (0.70, 0.13, 0.75)):
        star(d, x, y, 0.075 * max(0, math.sin(TAU * (t + at))), (255, 255, 255, 255))
    hop = abs(math.sin(TAU * t))
    put(im, figure, 0.76, 0.92, dx=0.012 * math.sin(TAU * t), dy=-0.035 * hop, angle=-6 * math.sin(TAU * t), squash=0.035 * (1 - hop) ** 2)
    return finish(im)


def work(figure, t):
    """Sibuk: mengangguk cepat seperti mengetik, keringat terbang, cahaya mengelilingi segi enam."""
    im = backdrop((201, 190, 246), (126, 146, 214))
    nod = abs(math.sin(TAU * t * 2))
    put(im, figure, 0.80, 0.97, dx=0.008 * math.sin(TAU * t), dy=0.028 * nod, angle=1.6 * math.sin(TAU * t), squash=0.025 * nod)
    d = ImageDraw.Draw(im)
    for side, at in ((-1, 0), (1, 0.5)):
        k = (t * 2 + at) % 1
        x, y, r = S * (0.5 + side * (0.25 + 0.09 * k)), S * (0.30 - 0.08 * k + 0.18 * k * k), S * 0.052 * math.sin(math.pi * k)
        d.ellipse((x - r, y - r * 1.3, x + r, y + r * 1.3), fill=(235, 250, 255), outline=(70, 120, 200), width=4)
    over = Image.new("RGBA", (S, S))
    o = ImageDraw.Draw(over)
    o.polygon(hexagon(S * 0.44), outline=LINE + (255,), width=13)
    for start in (0, 0.5):  # dua cahaya berseberangan, ekornya ikut belok di sudut
        for i in range(90):
            k = i / 89
            x, y = on_edge(t / 2 + start - 0.30 * (1 - k))
            r = S * (0.006 + 0.016 * k)
            o.ellipse((x - r, y - r, x + r, y + r), fill=tuple(round(a + (b - a) * k ** 1.5) for a, b in zip(LINE, (255, 236, 130))) + (255,))
    return finish(im, over)


def done(figure, t):
    """Semangat: lompat tinggi, sinar berputar, confetti menyebar."""
    im = backdrop((255, 214, 92), (255, 150, 84))
    d = ImageDraw.Draw(im)
    for i in range(8):
        a = TAU * (i + t) / 8
        d.polygon([(S / 2, S * 0.55)] + [(S / 2 + S * math.sin(a + w), S * 0.55 - S * math.cos(a + w)) for w in (-0.17, 0.17)], fill=(255, 238, 160))
    colors = ((232, 62, 90), (54, 190, 230), (80, 200, 110), (150, 90, 230))
    for i in range(12):
        k = (t + i * 0.37) % 1
        a = TAU * i / 12 + 0.2
        r = 0.16 + 0.34 * k
        x, y, q = S * (0.5 + r * math.sin(a)), S * (0.5 - r * math.cos(a) + 0.08 * k * k), S * 0.024 * math.sin(math.pi * k)
        d.polygon([(x + q * 1.5 * math.sin(a + e + 6 * k), y - q * 1.5 * math.cos(a + e + 6 * k)) for e in (0.5, 2.64, 3.64, 5.78)], fill=colors[i % 4])
    k = (t * 2) % 1
    air = max(0, math.sin(math.pi * (k - 0.2) / 0.8)) if k > 0.2 else 0
    land = math.sin(math.pi * k / 0.2) if k < 0.2 else 0
    put(im, figure, 0.75, 0.93, dy=-0.10 * air, angle=(7 if t < 0.5 else -7) * air, squash=0.10 * land - 0.04 * air)
    return finish(im)


# nama: (fungsi gambar, potongan dari art, warna latar art, detik per putaran)
MOODS = {
    "idle": (idle, (45, 18, 540, 483), (255, 255, 255), 2.0),
    "work": (work, (38, 40, 448, 450), (0, 0, 0), 1.6),
    "done": (done, (25, 35, 405, 425), (255, 255, 255), 1.2),
}

if __name__ == "__main__":
    for name, (draw, box, edge, seconds) in MOODS.items():
        figure = cut(name, box, edge)
        count = round(seconds * FPS)
        frames = [draw(figure, i / count) for i in range(count)]
        out = ROOT / "mod" / "avatar" / name
        frames[0].save(out.with_suffix(".png"), optimize=True)
        frames[0].save(out.with_suffix(".webp"), save_all=True, append_images=frames[1:], duration=1000 // FPS, loop=0, quality=88, method=4)
