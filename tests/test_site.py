import http.client
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

from tools import serve


class BuildTest(unittest.TestCase):
    def test_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "preview"
            subprocess.run(
                [sys.executable, "tools/build.py"], check=True, cwd=serve.ROOT,
                env={**os.environ, "NX_OUT": str(out), "PYTHONUTF8": "1"},
            )
            for path in ["index.html", "en/index.html", "404.html"]:
                self.assertIn("<html", (out / path).read_text(encoding="utf-8"))
            self.assertTrue((out / "assets/app.js").is_file())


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
