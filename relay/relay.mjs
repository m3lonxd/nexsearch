/**
 * NexSearch arama rölesi.
 *
 * Arama motorları (DuckDuckGo, Bing) ve Google öneri servisi Cloudflare Worker çıkış IP'lerine
 * robot doğrulaması ya da 403 gösteriyor. Worker bu motorların sayfalarını doğrudan değil, bu röle üzerinden çeker.
 *
 * Güvenlik:
 *   - Yalnızca RELAY_SECRET başlığını bilen istemci (Worker) kullanabilir.
 *   - Yalnızca ALLOWED_HOSTS içindeki https adresleri açılır; açık bir proxy değildir.
 *   - Yönlendirmeler izlenmez, Worker'a geri döndürülür (Worker kendi kuralıyla karar verir).
 *
 * Kullanım:  GET|POST /r?u=<kodlanmış https adresi>   başlık: x-relay-key: <RELAY_SECRET>
 *            GET /health
 */
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 8120);
const HOST = process.env.HOST || '127.0.0.1';
const SECRET = process.env.RELAY_SECRET || '';
const TIMEOUT_MS = 15000;
const MAX_BODY = 64 * 1024;
const MAX_UPSTREAM_BYTES = Number(process.env.MAX_UPSTREAM_BYTES ?? 5 * 1024 * 1024);
if (!Number.isSafeInteger(MAX_UPSTREAM_BYTES) || MAX_UPSTREAM_BYTES <= 0) {
  throw new Error('MAX_UPSTREAM_BYTES must be a positive integer');
}

const ALLOWED_HOSTS = new Set([
  'html.duckduckgo.com',
  'lite.duckduckgo.com',
  'duckduckgo.com',
  'www.bing.com',
  'suggestqueries.google.com',
]);
const FORWARD_REQUEST_HEADERS = ['accept', 'accept-language', 'content-type', 'referer'];
/* Ziyaretçinin kendi User-Agent'ı iletilmez: DuckDuckGo iPhone Safari UA'sına her seferinde
   robot doğrulaması gösteriyor (sunucu TLS imzası Safari'ye uymuyor). Bunun yerine bilinen iki
   UA'dan biri gönderilir; bu ayrıca tarayıcı parmak izini gizler. */
const UA_MOBILE = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
const UA_DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0';
const PASS_RESPONSE_HEADERS = ['content-type', 'location', 'cache-control', 'expires', 'last-modified', 'etag'];

if (SECRET.length < 32) {
  console.error('RELAY_SECRET en az 32 karakter olmalı.');
  process.exit(1);
}
const secretBuf = Buffer.from(SECRET);

function authorized(req) {
  const given = Buffer.from(String(req.headers['x-relay-key'] || ''));
  return given.length === secretBuf.length && crypto.timingSafeEqual(given, secretBuf);
}

function send(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('too-large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://relay'); } catch { return send(res, 400, 'bad url'); }

  if (url.pathname === '/health') return send(res, 200, 'ok');
  if (url.pathname !== '/r') return send(res, 404, 'not found');
  if (!authorized(req)) return send(res, 401, 'unauthorized');
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, 'method not allowed');

  let target;
  try { target = new URL(url.searchParams.get('u') || ''); } catch { return send(res, 400, 'bad url'); }
  if (target.protocol !== 'https:' || !ALLOWED_HOSTS.has(target.hostname) || target.port) {
    return send(res, 403, 'host not allowed');
  }

  const headers = {};
  for (const k of FORWARD_REQUEST_HEADERS) if (req.headers[k]) headers[k] = req.headers[k];
  // Node fetch eksik başlıklara "*" koyar; DuckDuckGo bunu robot sayıp 202 doğrulaması döndürüyor.
  headers.accept ||= 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
  headers['accept-language'] ||= 'tr-TR,tr;q=0.9,en;q=0.8';
  headers['user-agent'] = /Mobi|Android|iPhone|iPad/i.test(String(req.headers['user-agent'] || '')) ? UA_MOBILE : UA_DESKTOP;

  let body;
  if (req.method === 'POST') {
    try { body = await readBody(req); } catch { return send(res, 413, 'body too large'); }
  }

  let upstream;
  try {
    upstream = await fetch(target.href, {
      method: req.method, headers, body, redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error('upstream hata', target.hostname, err.name);
    return send(res, 502, 'upstream unreachable');
  }

  const out = {};
  for (const k of PASS_RESPONSE_HEADERS) { const v = upstream.headers.get(k); if (v) out[k] = v; }
  // Count decoded bytes before committing response headers. Leaving the
  // async iterator early cancels the upstream stream, including chunked bodies.
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of upstream.body ?? []) {
      size += chunk.byteLength;
      if (size > MAX_UPSTREAM_BYTES) return send(res, 502, 'upstream too large');
      chunks.push(chunk);
    }
  } catch { return send(res, 502, 'upstream read failed'); }
  const buf = Buffer.concat(chunks, size);
  out['content-length'] = String(buf.length);
  res.writeHead(upstream.status, out);
  res.end(buf);
});

server.requestTimeout = 30000;
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  server.listen(PORT, HOST, () => console.log(`nexsearch-relay ${HOST}:${PORT}`));
}
