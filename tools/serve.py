"""Yerel önizleme: Vercel cleanUrls gibi /yol -> yol.html eşler. python3 tools/serve.py [port] [klasör]"""
import http.server, os, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / (sys.argv[2] if len(sys.argv) > 2 else "site")
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(SITE), **k)
    def send_head(self):
        p = self.path.split("?")[0]
        if p != "/" and "." not in p.rsplit("/", 1)[-1]:
            if (SITE / (p.lstrip("/") + ".html")).exists():
                self.path = p + ".html"
            elif (SITE / p.lstrip("/") / "index.html").exists():
                self.path = p.rstrip("/") + "/index.html"
            else:
                self.send_response(404); self.send_header("Content-Type", "text/html; charset=utf-8"); self.end_headers()
                self.wfile.write((SITE / "404.html").read_bytes()); return None
        return super().send_head()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8765), H).serve_forever()
