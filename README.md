<p align="center">
  <img src="./docs/assets/banner.jpg" alt="NexSearch: search through the relay" width="100%">
</p>

<p align="center">
  <a href="https://nexsearchh.vercel.app"><img src="https://img.shields.io/badge/live-nexsearchh.vercel.app-a8d8dd?style=flat-square&labelColor=0f1e26" alt="Live"></a>
  <img src="https://img.shields.io/badge/relay-Cloudflare%20Workers-a8d8dd?style=flat-square&labelColor=0f1e26" alt="Relay: Cloudflare Workers">
  <img src="https://img.shields.io/badge/languages-TR%20%7C%20EN-a8d8dd?style=flat-square&labelColor=0f1e26" alt="Languages: Turkish and English">
  <img src="https://img.shields.io/badge/license-all%20rights%20reserved-a8d8dd?style=flat-square&labelColor=0f1e26" alt="License: all rights reserved">
</p>

NexSearch is a search page that sends every search and every site you open through a web relay.
The search engine and the sites you visit see the relay's address, not yours. Shortcuts, history
and settings never leave the browser.

**Live:** https://nexsearchh.vercel.app (English at [`/en`](https://nexsearchh.vercel.app/en))

## Screenshots

<p align="center">
  <img src="./docs/assets/screenshot-desktop.jpg" alt="NexSearch home page on desktop" width="760">
</p>

<p align="center">
  <img src="./docs/assets/screenshot-mobile.jpg" alt="NexSearch home page on mobile" width="260">
  &nbsp;
  <img src="./docs/assets/screenshot-settings.jpg" alt="NexSearch settings page" width="480">
</p>

## Features

- **Everything through the relay**: searches, results, and every link you click on them open through the relay, so your IP address never reaches the engine or the site.
- **Its own relay**: a Cloudflare Worker rewrites pages on the fly (HTMLRewriter) and adds a strict CSP, so a request it cannot rewrite is blocked instead of leaking your IP.
- **Search relay**: DuckDuckGo, Bing and Google's suggestion service block Cloudflare's addresses, so the Worker fetches them through a small, key-protected relay on a separate server. It only opens those hosts, never sees the visitor's IP and sends a generic User-Agent.
- **Quick search shortcuts**: `!yt`, `!w`, `!gh`, `!r`, `!x`, `!t`, `!m`, `!a` and more, at the start or end of a search.
- **Shortcuts with real logos**: bundled brand logos for well-known sites, other icons fetched through the relay; three pinned shortcuts are shown to everyone.
- **Turkish and English**: visitors whose browser isn't set to Turkish are sent to `/en` on their first visit; the TR/EN switch is remembered.
- **Night theme**: a moonlit cathedral vault with marble angels at three depths, one arm crossing in front of the headline; liquid glass surfaces and a glass dropdown. Scroll parallax only, and none when reduced motion is on.
- **No database, no analytics**: shortcuts, the last 30 searches and the last 50 sites live in `localStorage`.

## How a search travels

```
browser ──▶ Cloudflare Worker (proxy/) ──▶ site
                    │
                    └─ DuckDuckGo · Bing · Google suggestions
                       ──▶ search relay (relay/) ──▶ engine
```

## Project layout

```
pages/            Turkish page bodies (meta up top, HTML after the `---` separator)
pages/en/         English page bodies
site/             published output; assets/ holds style.css, gece.css (theme), app.js, img/
proxy/            Cloudflare Worker relay (worker.js, wrangler.toml)
relay/            search relay for the engines that block Cloudflare (Node, no dependencies)
tools/build.py    renders both languages into site/ with a shared header and footer
tools/serve.py    local preview server with clean URLs like Vercel (default port 8765)
docs/assets/      README images
```

## Getting started

```bash
python3 tools/build.py      # pages/ -> site/ (Turkish) and site/en/ (English)
python3 tools/serve.py      # preview at http://127.0.0.1:8765
```

`serve.py` takes an optional port and folder: `python3 tools/serve.py 3000 site`.

### Deploying

The site is static. Deploy `site/` to Vercel from a copy outside the git checkout:

```bash
cp -a site /tmp/nexsearch-deploy && cd /tmp/nexsearch-deploy
vercel deploy --prod --yes
```

The Worker deploys with Wrangler and reads two secrets, `RELAY_URL` and `RELAY_SECRET`:

```bash
cd proxy
npx wrangler secret put RELAY_URL
npx wrangler secret put RELAY_SECRET
npx wrangler deploy
```

The relay limits each decoded upstream response to 5 MiB by default. Set `MAX_UPSTREAM_BYTES` to a positive integer to change the byte limit. Oversized responses return HTTP 502.

The search relay runs with Node 20+ and needs `RELAY_SECRET` (at least 32 characters) in its environment:

```bash
RELAY_SECRET=... PORT=8120 node relay/relay.mjs
```

## Credits

- Angel and column photographs: The Metropolitan Museum of Art, Open Access (CC0).
- Brand logos: [Simple Icons](https://simpleicons.org) (CC0).
- Fonts: Instrument Serif, Inter Tight and JetBrains Mono from Google Fonts.

## Tech stack

Static HTML/CSS/JS · Python (build and preview, no dependencies) · Cloudflare Workers · Node (search relay) · Vercel

## License

All rights reserved. The source is public for reading; no licence to reuse it is granted.
