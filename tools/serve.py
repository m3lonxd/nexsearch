"""Yerel önizleme: Vercel cleanUrls gibi /yol -> yol.html eşler. python3 tools/serve.py [port] [klasör]"""
import http.server
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"


class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        # Serve the exact file checked by send_head, without decoding it again.
        return str(self._selected)

    def send_head(self):
        try:
            path = unquote(urlsplit(self.path).path)
            if "\x00" in path or "\\" in path or ".." in path.split("/"):
                return self.send_error(400)
            root = SITE.resolve()
            relative = path.lstrip("/")
            candidates = [relative]
            if not relative or relative.endswith("/"):
                candidates = [relative + "index.html"]
            elif "." not in relative.rsplit("/", 1)[-1]:
                candidates = [relative + ".html", relative + "/index.html"]

            for name in candidates:
                candidate = (root / name).resolve()
                if not candidate.is_relative_to(root):
                    return self.send_error(403)
                if candidate.is_file():
                    self._selected = candidate
                    return super().send_head()

            missing = (root / "404.html").resolve()
            if not missing.is_relative_to(root) or not missing.is_file():
                return self.send_error(404)
            data = missing.read_bytes()
        except (OSError, RuntimeError, ValueError):
            return self.send_error(400)
        self.send_response(404)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)
        return None

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    if len(sys.argv) > 2:
        SITE = ROOT / sys.argv[2]
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    http.server.ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
