"""Sayfaları ortak üst/alt bölümle üretir: python3 tools/build.py"""
import os, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC, SITE = ROOT / "pages", ROOT / "site"
OUT = ROOT / os.environ["NX_OUT"] if os.environ.get("NX_OUT") else SITE
if OUT != SITE:  # önizleme: sitenin kopyası, yalnızca HTML yeniden yazılır
    shutil.rmtree(OUT, ignore_errors=True)
    shutil.copytree(SITE, OUT, ignore=shutil.ignore_patterns(".vercel"))

# Tema: "gece" (gece mavisi, kanatlı figürler) ya da "olimp" (kobalt gök, mermer baş).
THEME = "gece"
THEME_COLOR = {"gece": "#0a141a", "olimp": "#062658"}[THEME]

# Yazı tipi setleri: (Google Fonts parametresi, başlık, gövde, mono). Varsayılan "instrument".
# Önizleme: NX_FONT=cormorant NX_OUT=onizleme/cormorant python3 tools/build.py
FONTS = {
    "instrument": ("family=Instrument+Serif:ital@0;1&family=Inter+Tight:wght@400;500;600&family=JetBrains+Mono:wght@400;500",
                   '"Instrument Serif"', '"Inter Tight"', '"JetBrains Mono"'),
    "cormorant": ("family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500",
                  '"Cormorant Garamond"', '"Inter"', '"IBM Plex Mono"'),
    "cinzel": ("family=Cinzel:wght@500;600&family=Manrope:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500",
               '"Cinzel"', '"Manrope"', '"IBM Plex Mono"'),
    "playfair": ("family=Playfair+Display:ital,wght@0,500;0,600;1,500&family=Source+Sans+3:wght@400;500;600&family=JetBrains+Mono:wght@400;500",
                 '"Playfair Display"', '"Source Sans 3"', '"JetBrains Mono"'),
    "bodoni": ("family=Bodoni+Moda:ital,opsz,wght@0,6..96,500;1,6..96,500&family=Outfit:wght@400;500;600&family=DM+Mono:wght@400;500",
               '"Bodoni Moda"', '"Outfit"', '"DM Mono"'),
}
FONT = os.environ.get("NX_FONT", "instrument")
FONT_URL, F_BRAND, F_BODY, F_MONO = FONTS[FONT]
FONT_VARS = ("" if FONT == "instrument" else
             f'<style>:root{{--f-brand:{F_BRAND},serif;--f-body:{F_BODY},system-ui,sans-serif;--f-mono:{F_MONO},ui-monospace,monospace}}</style>\n')

# Diller: kaynak klasör, çıktı klasörü, sayfa adresleri (sayfa anahtarına göre) ve arayüz metinleri.
LANGS = {
    "tr": dict(src=SRC, out="", locale="tr_TR",
               paths={"home": "/", "how": "/nasil-calisir", "privacy": "/gizlilik", "settings": "/ayarlar"},
               labels={"home": "Ara", "how": "Nasıl çalışır", "privacy": "Gizlilik", "settings": "Ayarlar"},
               skip="İçeriğe geç", relay="Aktarıcı", main_nav="Ana menü", foot_nav="Alt menü",
               foot="NexSearch. Kısayolların, aramaların ve geçmişin yalnızca bu tarayıcıda saklanır.",
               switch=("en", "EN", "English")),
    "en": dict(src=SRC / "en", out="en", locale="en_US",
               paths={"home": "/en", "how": "/en/how-it-works", "privacy": "/en/privacy", "settings": "/en/settings"},
               labels={"home": "Search", "how": "How it works", "privacy": "Privacy", "settings": "Settings"},
               skip="Skip to content", relay="Relay", main_nav="Main menu", foot_nav="Footer menu",
               foot="NexSearch. Your shortcuts, searches and history are stored only in this browser.",
               switch=("tr", "TR", "Türkçe")),
}

MARK = ('<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 23h7c4 0 3-14 6-14s2 14 6 14h7" '
        'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
        '<circle cx="16" cy="9" r="3.4" fill="var(--accent)"/></svg>')

HEAD = """<!DOCTYPE html>
<html lang="{lang}" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="{theme_color}">
<meta name="color-scheme" content="dark">
<meta name="darkreader-lock">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:locale" content="{locale}">
{alternates}
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
{redirect}<script>try{{var s=JSON.parse(localStorage.getItem('nx_settings')||'{{}}');document.documentElement.dataset.theme=s.theme||'dark';if(s.animation===false)document.documentElement.classList.add('calm')}}catch(e){{}}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?{font_url}&display=swap">
<link rel="stylesheet" href="/assets/style.css">
<link rel="stylesheet" href="/assets/{theme}.css">
{font_vars}
</head>
<body data-page="{page}">
<div class="aurora" aria-hidden="true"><i></i><i></i><i></i><b class="k k-uzak"></b><b class="k k-orta"></b><b class="k k-yakin"></b><b class="sis"></b></div>
<div class="on-plan" aria-hidden="true"><i class="m-yakin"></i><i class="m-orta"></i></div>
<a class="skip" href="#icerik">{skip}</a>
<header class="top"><div class="wrap"><div class="dock">
<a class="mark" href="{home}">{mark}<span>NexSearch</span></a>
<button id="relay" class="status" type="button" data-state="wait"><i aria-hidden="true"></i><span>{relay}</span></button>
{switch}
<nav class="nav" aria-label="{main_nav}">{nav}</nav>
</div></div></header>
<main id="icerik">
"""

FOOT = """</main>
<footer class="foot"><div class="wrap">
<span>{foot}</span>
<nav aria-label="{foot_nav}">{foot_links}<a class="gh" href="https://github.com/m3lonxd/nexsearch" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.3-3.1-.2-.4-.6-1.6 0-3.2 0 0 1-.3 3.4 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.6.2 2.9.1 3.2.8.8 1.3 1.9 1.3 3.1 0 4.6-2.8 5.6-5.5 5.9.5.4.9 1.1.9 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3"/></svg>GitHub</a></nav>
</div></footer>
<script src="/assets/app.js" defer></script>
</body>
</html>
"""

# Türkçe sayfada: kullanıcı dil seçmediyse ve tarayıcının ilk dili Türkçe değilse İngilizce karşılığına geç.
REDIRECT = ("<script>try{{if(!localStorage.getItem('nx_lang')&&!/^tr\\b/i.test((navigator.languages&&navigator.languages[0])"
            "||navigator.language||''))location.replace('{to}'+location.search+location.hash)}}catch(e){{}}</script>\n")

for code, L in LANGS.items():
    other_code = L["switch"][0]
    other = LANGS[other_code]
    out_dir = OUT / L["out"]
    out_dir.mkdir(parents=True, exist_ok=True)
    for src in sorted(L["src"].glob("*.html")):
        meta, body = src.read_text(encoding="utf-8").split("\n---\n", 1)
        m = dict(line.split(": ", 1) for line in meta.strip().splitlines())
        page = m["page"]
        nav = "".join(
            f'<a href="{L["paths"][k]}"{" aria-current=\"page\"" if k == page else ""}>{L["labels"][k]}</a>'
            for k in ("home", "how", "privacy", "settings"))
        foot_links = "".join(f'<a href="{L["paths"][k]}">{L["labels"][k]}</a>' for k in ("how", "privacy", "settings"))
        alt = other["paths"].get(page)  # 404 sayfasının karşılığı yok
        alternates = ""
        switch = ""
        redirect = ""
        if alt:
            alternates = (f'<link rel="alternate" hreflang="{code}" href="{L["paths"][page]}">\n'
                          f'<link rel="alternate" hreflang="{other_code}" href="{alt}">')
            switch = (f'<a class="lang" href="{alt}" hreflang="{other_code}" lang="{other_code}" data-lang="{other_code}" '
                      f'title="{L["switch"][2]}">{L["switch"][1]}</a>')
            if code == "tr":
                redirect = REDIRECT.format(to=alt)
        html = HEAD.format(font_url=FONT_URL, font_vars=FONT_VARS, theme=THEME, theme_color=THEME_COLOR,
                           lang=code, locale=L["locale"], alternates=alternates, redirect=redirect,
                           skip=L["skip"], home=L["paths"]["home"], relay=L["relay"], switch=switch,
                           main_nav=L["main_nav"], title=m["title"], desc=m["desc"], page=page, mark=MARK, nav=nav)
        html += body + FOOT.format(foot=L["foot"], foot_nav=L["foot_nav"], foot_links=foot_links)
        (out_dir / src.name).write_text(html, encoding="utf-8")
        print("yazıldı:", (Path(L["out"]) / src.name).as_posix())
