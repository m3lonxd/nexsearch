"""Sayfaları ortak üst/alt bölümle üretir: python3 tools/build.py"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / "pages", ROOT / "site"

# Tema: "gece" (gece mavisi, kanatlı figürler) ya da "olimp" (kobalt gök, mermer baş).
THEME = "gece"
THEME_COLOR = {"gece": "#0a141a", "olimp": "#062658"}[THEME]

NAV = [("/", "Ara", "home"), ("/nasil-calisir", "Nasıl çalışır", "how"),
       ("/gizlilik", "Gizlilik", "privacy"), ("/ayarlar", "Ayarlar", "settings")]

MARK = ('<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 23h7c4 0 3-14 6-14s2 14 6 14h7" '
        'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
        '<circle cx="16" cy="9" r="3.4" fill="var(--accent)"/></svg>')

HEAD = """<!DOCTYPE html>
<html lang="tr" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="{theme_color}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<script>try{{var s=JSON.parse(localStorage.getItem('nx_settings')||'{{}}');document.documentElement.dataset.theme=s.theme||'dark';if(s.animation===false)document.documentElement.classList.add('calm')}}catch(e){{}}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter+Tight:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="/assets/style.css">
<link rel="stylesheet" href="/assets/{theme}.css">
</head>
<body data-page="{page}">
<div class="aurora" aria-hidden="true"><i></i><i></i><i></i><b class="k k-uzak"></b><b class="k k-orta"></b><b class="k k-yakin"></b><b class="sis"></b></div>
<div class="on-plan" aria-hidden="true"><i class="m-yakin"></i><i class="m-orta"></i></div>
<a class="skip" href="#icerik">İçeriğe geç</a>
<header class="top"><div class="wrap"><div class="dock">
<a class="mark" href="/">{mark}<span>NexSearch</span></a>
<button id="relay" class="status" type="button" data-state="wait"><i aria-hidden="true"></i><span>Aktarıcı</span></button>
<nav class="nav" aria-label="Ana menü">{nav}</nav>
</div></div></header>
<main id="icerik">
"""

FOOT = """</main>
<footer class="foot"><div class="wrap">
<span>NexSearch. Kısayolların, aramaların ve geçmişin yalnızca bu tarayıcıda saklanır.</span>
<nav aria-label="Alt menü"><a href="/nasil-calisir">Nasıl çalışır</a><a href="/gizlilik">Gizlilik</a><a href="/ayarlar">Ayarlar</a></nav>
</div></footer>
<script src="/assets/app.js" defer></script>
</body>
</html>
"""

for src in sorted(SRC.glob("*.html")):
    meta, body = src.read_text(encoding="utf-8").split("\n---\n", 1)
    m = dict(line.split(": ", 1) for line in meta.strip().splitlines())
    nav = "".join(
        f'<a href="{href}"{" aria-current=\"page\"" if key == m["page"] else ""}>{label}</a>'
        for href, label, key in NAV)
    html = HEAD.format(theme=THEME, theme_color=THEME_COLOR, title=m["title"], desc=m["desc"], page=m["page"], mark=MARK, nav=nav) + body + FOOT
    (OUT / src.name).write_text(html, encoding="utf-8")
    print("yazıldı:", src.name)
