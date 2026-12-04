"""Gece teması için derinlik katmanları: iç içe kemerli portal SVG'leri üretir.
python3 tools/kemer.py  ->  site/assets/img/kemer-{uzak,orta,yakin}.svg
Her katman tam ekran bir taş duvar ve içinde kemerli bir açıklıktır; uzak katman sisli ve
düşük kontrastlı, yakın katman koyu ve kalındır (hava perspektifi)."""
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "site/assets/img"
W, H = 1600, 1000

LAYERS = {
    #          açıklık merkezi, genişlik, üst nokta, taş üst/alt, kenar ışığı, iç yüz, kalınlık
    "uzak":  dict(cx=1060, w=430, top=150, s1="#1c2e34", s2="#22373d", lit="#557880", soffit="#263c42", t=34, mold=3),
    "orta":  dict(cx=1010, w=760, top=40,  s1="#101d23", s2="#15252c", lit="#3e5d64", soffit="#182a30", t=58, mold=3),
    "yakin": dict(cx=900,  w=1330, top=-60, s1="#060c10", s2="#0a1418", lit="#2b4248", soffit="#0c181d", t=96, mold=2),
}

def opening(cx, w, top, grow=0):
    """Kemerli açıklık yolu: yarım daire tepe + dikey yanlar, alt kenar ekranın dışına iner."""
    r = w / 2 + grow
    spring = top + w / 2
    l, rr = cx - r, cx + r
    return f"M{l:.1f},{H + 50} L{l:.1f},{spring:.1f} A{r:.1f},{r:.1f} 0 0 1 {rr:.1f},{spring:.1f} L{rr:.1f},{H + 50} Z"

for name, p in LAYERS.items():
    cx, w, top, t = p["cx"], p["w"], p["top"], p["t"]
    spring = top + w / 2
    hole = opening(cx, w, top)
    wall = f"M-50,-50 H{W + 50} V{H + 50} H-50 Z " + hole
    # İç yüz (intrados): açıklığın biraz içinde kalınlık bandı; ışık sağ üstten geldiği için sol yanı aydınlık.
    inner = opening(cx, w, top, grow=-t)
    soffit = hole + " " + inner
    molds = "".join(
        f'<path d="{opening(cx, w, top, grow=g)}" fill="none" stroke="{p["lit"]}" stroke-opacity="{op}" stroke-width="{sw}"/>'
        for g, op, sw in [(t * .45, .5, p["mold"]), (t * .9, .28, p["mold"] - 1 or 1)])
    key_w = t * 1.1
    key = (f'<path d="M{cx - key_w / 2:.1f},{top - t * 1.15:.1f} L{cx + key_w / 2:.1f},{top - t * 1.15:.1f} '
           f'L{cx + key_w * .36:.1f},{top + 2:.1f} L{cx - key_w * .36:.1f},{top + 2:.1f} Z" fill="{p["lit"]}" fill-opacity=".38"/>')
    impost = "".join(
        f'<rect x="{x:.1f}" y="{spring - t * .28:.1f}" width="{t * 1.6:.1f}" height="{t * .28:.1f}" fill="{p["lit"]}" fill-opacity=".32"/>'
        for x in (cx - w / 2 - t * 1.6 + 2, cx + w / 2 - 2))
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMax slice">
<defs>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{p["s1"]}"/><stop offset="1" stop-color="{p["s2"]}"/></linearGradient>
<linearGradient id="i" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="{p["lit"]}"/><stop offset=".55" stop-color="{p["soffit"]}"/><stop offset="1" stop-color="{p["s1"]}"/></linearGradient>
</defs>
<path d="{wall}" fill="url(#s)" fill-rule="evenodd"/>
<path d="{soffit}" fill="url(#i)" fill-rule="evenodd"/>
<path d="{hole}" fill="none" stroke="{p["lit"]}" stroke-opacity=".55" stroke-width="1.5"/>
{molds}{key}{impost}
</svg>'''
    (OUT / f"kemer-{name}.svg").write_text(svg, encoding="utf-8")
    print(name, len(svg), "bayt")
