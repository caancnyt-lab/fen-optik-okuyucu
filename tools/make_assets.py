"""Test görselleri ve PWA ikonlarını üretir (isteğe bağlı araç).

Kullanım (web-scanner klasöründen):  python tools/make_assets.py
Gereksinim: pip install pymupdf pillow numpy
Çıktılar: icons/*.png, samples/sample-*.jpg
"""
import json
import os

import fitz  # pymupdf
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF = os.path.join(ROOT, "..", "form-generator", "output", "form-a4-4up.pdf")
layout = json.load(open(os.path.join(ROOT, "layout.json"), encoding="utf-8"))


def make_icons():
    for size in (180, 192, 512):
        im = Image.new("RGB", (size, size), "#111827")
        d = ImageDraw.Draw(im)
        pad = size * 0.14
        d.rounded_rectangle([pad, pad, size - pad, size - pad], radius=size * 0.08, fill="white")
        r = size * 0.055
        for row in range(4):
            for col in range(4):
                cx, cy = size * (0.3 + col * 0.133), size * (0.3 + row * 0.133)
                filled = (row + col) % 4 == 1
                d.ellipse([cx - r, cy - r, cx + r, cy + r], fill="#111827" if filled else None, outline="#111827", width=max(2, int(size / 80)))
        im.save(os.path.join(ROOT, "icons", f"icon-{size}.png"))


def filled_form(answers, digits, dpi=300):
    """İlk formu çizdirip belirtilen baloncukları kurşun kalem gibi doldurur."""
    page = fitz.open(PDF)[0]
    s = dpi / 72
    clip = fitz.Rect(0, 0, 148.5 / 25.4 * 72, 105 / 25.4 * 72)
    pm = page.get_pixmap(matrix=fitz.Matrix(s, s), clip=clip)
    im = Image.frombytes("RGB", (pm.width, pm.height), pm.samples)
    d = ImageDraw.Draw(im)
    m = layout["marker_centers_mm"]
    x0, y0 = m["tl"]
    sw, sh = m["br"][0] - x0, m["br"][1] - y0
    px = dpi / 25.4
    rr = layout["bubble_radius_norm"][0] * sw * px
    pos = {b["id"]: ((x0 + b["x"] * sw) * px, (y0 + b["y"] * sh) * px) for b in layout["bubbles"]}
    marks = [f"q{q}{L}" for q, ls in answers.items() for L in ls] + [f"n{c + 1}d{v}" for c, v in enumerate(digits)]
    for i in marks:
        x, y = pos[i]
        d.ellipse([x - rr * 0.95, y - rr * 0.95, x + rr * 0.95, y + rr * 0.95], fill=(70, 70, 75))
    return im


def photograph(im, out, angle_pts, bg=(95, 88, 80)):
    """Formu eğik/perspektifli bir 'fotoğraf' gibi gri zemine yerleştirir."""
    W, H = 1600, 1200
    src = np.array([[0, 0], [im.width, 0], [im.width, im.height], [0, im.height]], float)
    dst = np.array(angle_pts, float)
    A = []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
    coeffs = np.linalg.solve(np.array(A), src.reshape(-1))
    bgim = Image.new("RGB", (W, H), bg)
    warped = im.transform((W, H), Image.PERSPECTIVE, coeffs, Image.BICUBIC, fillcolor=bg)
    mask = Image.new("L", im.size, 255).transform((W, H), Image.PERSPECTIVE, coeffs, Image.BILINEAR, fillcolor=0)
    bgim.paste(warped, (0, 0), mask)
    arr = np.asarray(bgim, float)
    grad = np.linspace(0.8, 1.05, W)[None, :, None]  # yan ışık gradyanı
    arr = np.clip(arr * grad + np.random.default_rng(1).normal(0, 3, arr.shape), 0, 255).astype("uint8")
    Image.fromarray(arr).filter(ImageFilter.GaussianBlur(0.8)).save(out, quality=88)


if __name__ == "__main__":
    os.makedirs(os.path.join(ROOT, "icons"), exist_ok=True)
    os.makedirs(os.path.join(ROOT, "samples"), exist_ok=True)
    make_icons()
    # Cevaplar: i. soru -> "ABCD"[i % 4]; 5. boş, 8. çift işaretli. Numara 427.
    ans = {q: "ABCD"[q % 4] for q in range(1, 21)}
    ans.pop(5)
    ans[8] = "AB"
    key = {q: "ABCD"[q % 4] for q in range(1, 21)}
    form = filled_form(ans, [4, 2, 7])
    form.save(os.path.join(ROOT, "samples", "sample-flat.png"))
    photograph(form, os.path.join(ROOT, "samples", "sample-photo.jpg"), [(190, 260), (1420, 190), (1480, 1000), (130, 1060)])
    photograph(form.rotate(180), os.path.join(ROOT, "samples", "sample-photo-upside-down.jpg"), [(230, 170), (1400, 260), (1350, 1080), (160, 940)])
    key_form = filled_form(key, [0, 0, 0])
    photograph(key_form, os.path.join(ROOT, "samples", "sample-key.jpg"), [(160, 200), (1450, 230), (1440, 1020), (200, 1000)])
    print("tamam")
