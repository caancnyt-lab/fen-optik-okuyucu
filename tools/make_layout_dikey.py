"""Basılı "Dikey 20 Soruluk Form" için layout-dikey.json üretir (ölçülmüş normalize koordinatlar)."""
import json
import pathlib

OPTS = "ABCD"
X1 = [0.16682, 0.22813, 0.28945, 0.35257]
Y1 = [0.21279, 0.27285, 0.33159, 0.39164, 0.45170, 0.51175, 0.57180, 0.63185, 0.69060, 0.75065, 0.81070, 0.87076, 0.93081]
X2 = [0.48783, 0.55095, 0.61226, 0.67358]
Y2 = Y1[:7]
NX = [0.78539, 0.84671, 0.90983]
NY = [0.47389, 0.52742, 0.58225, 0.63577, 0.68930, 0.74282, 0.79765, 0.85117, 0.90470, 0.95822]

bubbles = []
for q in range(1, 21):
    xs, ys, row = (X1, Y1, q - 1) if q <= 13 else (X2, Y2, q - 14)
    for i, L in enumerate(OPTS):
        bubbles.append({"id": f"q{q}{L}", "type": "answer", "question": q, "option": L, "x": xs[i], "y": ys[row]})
for c, x in enumerate(NX, 1):
    for d, y in enumerate(NY):
        bubbles.append({"id": f"n{c}d{d}", "type": "number", "column": c, "digit": d, "x": x, "y": y})

layout = {
    "version": 1,
    "name": "dikey",
    "description": "Basılı dikey form. Koordinatlar 4 dış köşe karesinin merkezlerine göre normalize edilmiştir: sol-üst=(0,0), sağ-alt=(1,1). Kenar ortalarındaki 2 ek kare yok sayılır.",
    "canvas": {"w": 724, "h": 1000},
    "quad_aspect": [0.35, 1.25],
    "orient_bands": {"top": 0.16, "bottom": 0.82},
    "bubble_radius_norm": [0.02615, 0.01893],
    "questions": {"count": 20, "options": list(OPTS)},
    "number": {"columns": 3, "digits": 10},
    "bubbles": bubbles,
}
out = pathlib.Path(__file__).resolve().parent.parent / "layout-dikey.json"
out.write_text(json.dumps(layout, indent=1), encoding="utf-8")
print(out, len(bubbles), "baloncuk")
