import http.client
from html.parser import HTMLParser
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.parse import unquote, urlsplit

from tools import serve


class LocalAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []

    def handle_starttag(self, tag, attrs):
        if tag == "link" and "hreflang" in dict(attrs):
            return
        for name, value in attrs:
            if not value or name not in ("href", "src"):
                continue
            url = urlsplit(value)
            if url.scheme or url.netloc or not url.path:
                continue
            path = unquote(url.path)
            # Navigation uses extensionless routes such as /en/settings.
            if tag == "a" and not Path(path).suffix:
                continue
            self.paths.append(path)


class BuildTest(unittest.TestCase):
    def test_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            out = root / "preview"
            # The build copies site/ first. Stale HTML must not mask a missing template.
            (root / "tools").mkdir()
            shutil.copy(serve.ROOT / "tools/build.py", root / "tools")
            shutil.copytree(serve.ROOT / "pages", root / "pages")
            shutil.copytree(serve.ROOT / "site", root / "site",
                            ignore=shutil.ignore_patterns("*.html", ".vercel"))
            subprocess.run(
                [sys.executable, "tools/build.py"], check=True, cwd=root,
                env={**os.environ, "NX_OUT": str(out), "PYTHONUTF8": "1"},
            )
            for path in (
                "index.html", "ayarlar.html", "gizlilik.html", "nasil-calisir.html", "404.html",
                "en/index.html", "en/settings.html", "en/privacy.html", "en/how-it-works.html",
            ):
                with self.subTest(page=path):
                    self.assertTrue((out / path).is_file())
                    self.assertIn("<html", (out / path).read_text(encoding="utf-8"))
            self.assertTrue((out / "assets/app.js").is_file())

            for page in out.rglob("*.html"):
                assets = LocalAssets()
                assets.feed(page.read_text(encoding="utf-8"))
                assets.close()
                for path in assets.paths:
                    with self.subTest(page=page.relative_to(out), asset=path):
                        base = out if path.startswith("/") else page.parent
                        target = (base / path.lstrip("/")).resolve()
                        self.assertTrue(target.is_relative_to(out))
                        self.assertTrue(target.is_file())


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
