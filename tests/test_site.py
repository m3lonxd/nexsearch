import http.client
import os
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from urllib.parse import unquote, urlsplit
from unittest.mock import patch

from tools import serve


class AssetReferenceParser(HTMLParser):
    """Collect local asset URLs from common HTML asset-bearing elements."""

    ASSET_SUFFIXES = {
        ".css", ".js", ".mjs", ".png", ".jpg", ".jpeg", ".gif", ".svg",
        ".webp", ".ico", ".avif", ".woff", ".woff2", ".ttf", ".otf",
    }

    def __init__(self):
        super().__init__()
        self.references = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        rel = set((attrs.get("rel") or "").lower().split())

        if tag == "script":
            self._add(attrs.get("src"))
        elif tag in {"img", "source", "video", "audio", "iframe"}:
            self._add(attrs.get("src"))
            self._add(attrs.get("poster"))
            self._add_srcset(attrs.get("srcset"))
        elif tag == "link":
            href = attrs.get("href")
            if rel.intersection({"stylesheet", "icon", "apple-touch-icon", "manifest", "preload"}):
                self._add(href)
            elif href and Path(urlsplit(href).path).suffix.lower() in self.ASSET_SUFFIXES:
                self._add(href)

    def _add(self, value):
        if value:
            self.references.append(value.strip())

    def _add_srcset(self, value):
        if value:
            for candidate in value.split(","):
                parts = candidate.strip().split()
                if parts:
                    self._add(parts[0])


class BuildTest(unittest.TestCase):
    EXPECTED_PAGES = (
        "index.html",
        "ayarlar.html",
        "gizlilik.html",
        "nasil-calisir.html",
        "404.html",
        "en/index.html",
        "en/settings.html",
        "en/privacy.html",
        "en/how-it-works.html",
    )

    def build_preview(self, out):
        subprocess.run(
            [sys.executable, "tools/build.py"], check=True, cwd=serve.ROOT,
            env={**os.environ, "NX_OUT": str(out), "PYTHONUTF8": "1"},
        )

    def test_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "preview"
            self.build_preview(out)
            for path in ["index.html", "en/index.html", "404.html"]:
                self.assertIn("<html", (out / path).read_text(encoding="utf-8"))
            self.assertTrue((out / "assets/app.js").is_file())

    def test_tr_and_en_pages_exist_and_are_non_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "preview"
            self.build_preview(out)

            for relative_path in self.EXPECTED_PAGES:
                with self.subTest(page=relative_path):
                    page = out / relative_path
                    self.assertTrue(page.is_file(), f"Missing generated page: {relative_path}")
                    self.assertTrue(page.stat().st_size > 0, f"Generated page is empty: {relative_path}")

    def test_built_pages_reference_existing_local_assets(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "preview"
            self.build_preview(out)

            missing = []
            for relative_page in self.EXPECTED_PAGES:
                page = out / relative_page
                html = page.read_text(encoding="utf-8")
                parser = AssetReferenceParser()
                parser.feed(html)

                for reference in parser.references:
                    parsed = urlsplit(reference)
                    if parsed.scheme or parsed.netloc or not parsed.path:
                        continue

                    asset_path = unquote(parsed.path)
                    if asset_path.startswith("/"):
                        candidate = out / asset_path.lstrip("/")
                    else:
                        candidate = page.parent / asset_path

                    candidate = candidate.resolve()
                    try:
                        candidate.relative_to(out.resolve())
                    except ValueError:
                        missing.append(f"{relative_page}: {reference} (outside build output)")
                        continue

                    if not candidate.is_file():
                        missing.append(f"{relative_page}: {reference}")

            self.assertEqual([], missing, "Missing local asset references:\\n" + "\\n".join(missing))


class PreviewTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "site"
        self.root.mkdir()
        self.outside = self.root.parent / "outside.html"
        self.outside.write_text("outside")
        self.enterContext(patch.object(serve, "SITE", self.root))
        server = serve.http.server.ThreadingHTTPServer(("127.0.0.1", 0), serve.H)
        self.addCleanup(server.server_close)
        thread = threading.Thread(target=server.serve_forever, args=(0.02,))
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)
        self.address = server.server_address

    def request(self, path, method="GET"):
        conn = http.client.HTTPConnection(*self.address, timeout=3)
        try:
            conn.request(method, path)
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

    def test_preview(self):
        (self.root / "index.html").write_text("home")
        (self.root / "404.html").write_text("missing")
        (self.root / "page.html").write_text("page")
        (self.root / "en").mkdir()
        (self.root / "en/index.html").write_text("english")
        self.assertEqual(self.request("/"), (200, b"home"))
        self.assertEqual(self.request("/page?q=test"), (200, b"page"))
        self.assertEqual(self.request("/en"), (200, b"english"))
        self.assertEqual(self.request("/en/"), (200, b"english"))
        self.assertEqual(self.request("/unknown"), (404, b"missing"))
        self.assertEqual(self.request("/unknown", "HEAD"), (404, b""))
        for path in ["/../outside", "/%2e%2e/outside.html", "/..%5coutside.html"]:
            self.assertEqual(self.request(path)[0], 400)

    def test_links_outside_preview(self):
        try:
            (self.root / "link.html").symlink_to(self.outside)
        except OSError as error:
            self.skipTest(str(error))
        for path in ["/link", "/link.html"]:
            self.assertEqual(self.request(path)[0], 403)
        (self.root / "404.html").symlink_to(self.outside)
        self.assertEqual(self.request("/unknown")[0], 404)
        self.assertNotIn(b"outside", self.request("/unknown")[1])
