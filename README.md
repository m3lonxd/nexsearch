<p align="center">
  <img src="./docs/assets/banner.svg" alt="NexSearch" width="100%">
</p>

<p align="center">
  <a href="https://nexsearchh.vercel.app"><img src="https://img.shields.io/badge/live-nexsearchh.vercel.app-3ddc84?style=flat-square" alt="Live"></a>
  <a href="#"><img src="https://img.shields.io/badge/stack-static%20%2B%20python-2fd3c4?style=flat-square" alt="Stack"></a>
  <a href="#"><img src="https://img.shields.io/badge/license-private-3ddc84?style=flat-square" alt="License"></a>
</p>

NexSearch is a static front end that opens sites and searches through a web proxy. There's no
backend framework: a small Python build script renders plain HTML pages, which are then deployed
as a static site.

**Live:** https://nexsearchh.vercel.app

## Screenshots

<p align="center">
  <img src="./docs/assets/screenshot-desktop.png" alt="NexSearch desktop view" width="760">
</p>

<p align="center">
  <img src="./docs/assets/screenshot-mobile.png" alt="NexSearch mobile view" width="280">
</p>

## Features

- **Proxy-first browsing** — search and open any site through a web proxy, without a direct connection from the visitor's browser.
- **No tracking, no accounts** — shortcuts, search history, and recently opened sites are stored only in the browser (`localStorage`), never sent to a server.
- **Quick search bangs** — shortcuts like `!yt` (YouTube), `!w` (Wikipedia), `!gh` (GitHub), `!r` (Reddit), `!x` (X), `!t` (Translate), `!m` (Maps).
- **Light and dark themes** — theme and motion preference are read before paint to avoid a flash of the wrong theme.
- **Fully static** — every page is plain HTML/CSS/JS; nothing needs a server process in production.

## Project layout

```
pages/        page bodies (meta up top, HTML after the `---` separator)
tools/build.py  renders pages into site/ with a shared header/footer
tools/serve.py  local preview server (clean URLs like Vercel), default port 8765
site/         published output (vercel deploy --prod runs from here)
```

## Getting started

```bash
python3 tools/build.py      # pages/ -> site/
python3 tools/serve.py      # preview at http://127.0.0.1:8765
```

Pass a port to `serve.py` to override the default: `python3 tools/serve.py 3000`.

### Deploying

```bash
cd site
vercel deploy --prod
```

## Tech stack

Static HTML/CSS/JS · Python (build + local preview, no runtime dependencies) · Vercel

## License

Private project, all rights reserved.
