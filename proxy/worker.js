/**
 * NexSearch aktarıcısı (Cloudflare Worker).
 *
 * Girişler:
 *   /?url=<kodlanmış adres>        -> /p/<şema>/<sunucu>/<yol> biçimine yönlendirir
 *   /p/https/ornek.com/yol?sorgu  -> hedefi getirir, adresleri aktarıcıya çevirerek döndürür
 *   /health                        -> {"ok":true} (CORS açık; arayüzdeki durum göstergesi kullanır)
 *
 * Yol biçimi sayesinde sayfadaki göreli adresler ("resim.png", "?sayfa=2") tarayıcı
 * tarafından doğru çözülür. Kök-göreli adresler ("/ara") aktarıcının köküne düşer;
 * bunlar Referer ya da son açılan site çerezi üzerinden doğru siteye geri bağlanır.
 * Proxy'lenen her HTML sayfasına sıkı bir CSP eklenir: yeniden yazılamayan bir
 * istek doğrudan hedefe gitmek yerine engellenir, böylece ziyaretçinin IP'si sızmaz.
 */

const PREFIX = '/p/';
const ORIGIN_COOKIE = 'nx_o';

/* Arama motorları Cloudflare çıkış IP'lerine robot doğrulaması gösteriyor; bu alanlar
   relay/relay.mjs (RELAY_URL, RELAY_SECRET) üzerinden çekilir. Röle tanımlı değilse doğrudan. */
const RELAY_HOSTS = new Set(['html.duckduckgo.com', 'lite.duckduckgo.com', 'duckduckgo.com', 'www.bing.com', 'suggestqueries.google.com']);

const STRIP_RESPONSE_HEADERS = [
  'content-security-policy', 'content-security-policy-report-only', 'x-frame-options',
  'strict-transport-security', 'set-cookie', 'content-encoding', 'content-length',
  'transfer-encoding', 'cross-origin-opener-policy', 'cross-origin-embedder-policy',
  'cross-origin-resource-policy', 'permissions-policy', 'report-to', 'nel', 'alt-svc',
  'clear-site-data', 'link', 'location', 'refresh', 'referrer-policy', 'origin-agent-cluster',
  'access-control-allow-origin', 'access-control-allow-credentials', 'server-timing',
];
const FORWARD_REQUEST_HEADERS = ['accept', 'accept-language', 'user-agent', 'content-type', 'range', 'if-none-match', 'if-modified-since'];

const PAGE_CSP = [
  "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'self'",
  "worker-src 'self' blob:",
].join('; ');

const URL_ATTRS = {
  'a': ['href'], 'area': ['href'], 'link': ['href'], 'base': ['href'],
  'img': ['src', 'srcset', 'data-src', 'data-srcset'], 'source': ['src', 'srcset'],
  'script': ['src'], 'iframe': ['src'], 'frame': ['src'], 'embed': ['src'],
  'video': ['src', 'poster'], 'audio': ['src'], 'track': ['src'], 'object': ['data'],
  'form': ['action'], 'input': ['src', 'formaction'], 'button': ['formaction'],
  'image': ['href', 'xlink:href'], 'use': ['href', 'xlink:href'],
  'body': ['background'], 'td': ['background'], 'table': ['background'],
};

/* ── Adres yardımcıları ── */

function decodeEntities(s) {
  return s.replace(/&(amp|quot|apos|lt|gt|#39|#x27|#38|#x26);/gi, m => ({
    '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>',
    '&#39;': "'", '&#x27;': "'", '&#38;': '&', '&#x26;': '&',
  })[m.toLowerCase()]);
}

/**
 * Arama motorlarının yönlendirme bağlantıları asıl adrese çözülür:
 * bing.com/ck/a?...&u=a1<base64url>, duckduckgo.com/l/?uddg=<adres>.
 */
function unwrapTracking(u) {
  if (/(^|\.)duckduckgo\.com$/i.test(u.hostname) && u.pathname === '/l/') {
    try {
      const dec = new URL(u.searchParams.get('uddg') || '');
      if (dec.protocol === 'https:' || dec.protocol === 'http:') return dec;
    } catch { /* çözülemezse yönlendirme bağlantısının kendisi aktarılır */ }
  }
  if (/(^|\.)bing\.com$/i.test(u.hostname) && u.pathname === '/ck/a') {
    const raw = u.searchParams.get('u');
    if (raw && raw.startsWith('a1')) {
      try {
        const b64 = raw.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        const dec = new URL(atob(b64 + '==='.slice((b64.length + 3) % 4)));
        if (dec.protocol === 'https:' || dec.protocol === 'http:') return dec;
      } catch { /* çözülemezse izleme bağlantısının kendisi aktarılır */ }
    }
  }
  return u;
}

function toProxyPath(abs) {
  const u = unwrapTracking(abs);
  return PREFIX + u.protocol.slice(0, -1) + '/' + u.host + u.pathname + u.search + u.hash;
}

/** Sayfadaki bir adresi aktarıcı yoluna çevirir; çevrilmemesi gerekenleri olduğu gibi bırakır. */
function rewriteUrl(raw, base) {
  if (raw == null) return raw;
  const s = decodeEntities(raw.trim());
  if (!s || s.startsWith('#') || /^(data|blob|javascript|mailto|tel|about|sms|intent):/i.test(s)) return raw;
  let abs;
  try { abs = new URL(s, base); } catch { return raw; }
  if (abs.protocol !== 'http:' && abs.protocol !== 'https:') return raw;
  return toProxyPath(abs);
}

function rewriteSrcset(value, base) {
  return value.split(',').map(part => {
    const p = part.trim();
    if (!p) return p;
    const [u, ...rest] = p.split(/\s+/);
    return [rewriteUrl(u, base), ...rest].join(' ');
  }).join(', ');
}

function rewriteCss(css, base) {
  return css
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) => `url(${q}${rewriteUrl(u, base)}${q})`)
    .replace(/@import\s+(['"])([^'"]+)\1/gi, (m, q, u) => `@import ${q}${rewriteUrl(u, base)}${q}`);
}

/* XML ad alanları ve şema kimlikleri adres değil, tanımlayıcıdır; değiştirilirse sayfa bozulur. */
const JS_URL_KEEP = /^(www\.)?(w3\.org|schema\.org|xmlns\.com|purl\.org|ns\.adobe\.com|openxmlformats\.org)$/i;
const JS_REWRITE_LIMIT = 3 * 1024 * 1024;

/**
 * Betiklerdeki mutlak adres dizgileri ("https://cdn.ornek.com/a.js") aktarıcı yoluna çevrilir.
 * ES modüllerindeki `import ... from "https://..."` ifadeleri başka türlü yakalanamaz.
 */
function rewriteJs(js) {
  return js.replace(/(["'`])(https?):\/\/([a-z0-9.-]+(?::\d+)?)(?=[/"'`])/gi,
    (m, q, scheme, host) => (JS_URL_KEEP.test(host) ? m : `${q}${PREFIX}${scheme.toLowerCase()}/${host}`));
}

/** /p/https/ornek.com/yol?x -> https://ornek.com/yol?x */
function targetFromProxyPath(url) {
  const rest = url.pathname.slice(PREFIX.length);
  const m = rest.match(/^(https?)\/([^/]+)(\/.*)?$/i);
  if (!m) return null;
  try { return new URL(`${m[1].toLowerCase()}://${m[2]}${m[3] || '/'}${url.search}`); } catch { return null; }
}

function isBlockedHost(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h)) return true;
  if (h === '::1' || h === '::' || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h)) return true;
  return false;
}

function getCookie(req, name) {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}

/* ── Yanıtlar ── */

function cors(h = new Headers()) {
  h.set('access-control-allow-origin', '*');
  h.set('access-control-allow-methods', 'GET, HEAD, POST, OPTIONS');
  h.set('access-control-allow-headers', 'content-type');
  return h;
}

function textResponse(status, message) {
  const h = cors(new Headers({ 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' }));
  return new Response(message + '\n', { status, headers: h });
}

function redirect(location, status = 302) {
  return new Response(null, { status, headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'same-origin' } });
}

/* ── Sayfaya eklenen istemci betiği ── */

function clientScript(target) {
  const t = JSON.stringify(target.href).replace(/</g, '\\u003c');
  return `<script>(function(){
var T=new URL(${t}),O=location.origin,P='${PREFIX}';
function w(u){
  if(u==null)return u;var s=String(u);
  if(!s||s.charAt(0)==='#'||/^(data|blob|javascript|mailto|tel|about):/i.test(s))return u;
  var a;try{a=new URL(s,document.baseURI)}catch(e){return u}
  if(a.origin===O){if(a.pathname.indexOf(P)===0)return a.href;a=new URL(a.pathname+a.search+a.hash,T.origin)}
  if(a.protocol!=='http:'&&a.protocol!=='https:')return u;
  return O+P+a.protocol.slice(0,-1)+'/'+a.host+a.pathname+a.search+a.hash}
window.__nxw=w;
var F=window.fetch;if(F)window.fetch=function(i,o){try{if(i instanceof Request)i=new Request(w(i.url),i);else i=w(i)}catch(e){}return F.call(this,i,o)};
var X=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=w(u);return X.apply(this,arguments)};
var WO=window.open;window.open=function(u){if(u)arguments[0]=w(u);return WO.apply(this,arguments)};
if(navigator.sendBeacon){var B=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u,d){return B(w(u),d)}}
['pushState','replaceState'].forEach(function(k){var f=history[k];history[k]=function(s,t,u){if(u!=null)u=w(u);return f.call(this,s,t,u)}});
function P2(proto,prop){var d=proto&&Object.getOwnPropertyDescriptor(proto,prop);if(!d||!d.set)return;Object.defineProperty(proto,prop,{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){d.set.call(this,w(v))}})}
[[HTMLImageElement,'src'],[HTMLScriptElement,'src'],[HTMLIFrameElement,'src'],[HTMLSourceElement,'src'],[HTMLMediaElement,'src'],[HTMLLinkElement,'href'],[HTMLAnchorElement,'href'],[HTMLFormElement,'action'],[HTMLEmbedElement,'src']].forEach(function(p){try{P2(p[0].prototype,p[1])}catch(e){}});
var SA=Element.prototype.setAttribute;Element.prototype.setAttribute=function(n,v){var k=String(n).toLowerCase();if(k==='src'||k==='href'||k==='action'||k==='poster'||k==='formaction')v=w(v);return SA.call(this,n,v)};
if(window.navigation)navigation.addEventListener('navigate',function(e){try{var d=new URL(e.destination.url);if(e.cancelable&&d.origin!==O&&(d.protocol==='http:'||d.protocol==='https:')){e.preventDefault();location.assign(w(d.href))}}catch(x){}});
document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(a){var h=a.getAttribute('href'),r=w(h);if(r!==h)SA.call(a,'href',r)}},true);
})();</script>`;
}

/* ── HTML yeniden yazımı ── */

function rewriteHtml(res, target, headers) {
  const state = { base: target.href, injected: false, styleBuf: '', scriptBuf: '' };
  const inject = clientScript(target);
  const injectInto = (el, how) => { if (!state.injected) { state.injected = true; el[how](inject, { html: true }); } };

  let rw = new HTMLRewriter()
    .on('head', { element: el => injectInto(el, 'prepend') })
    .on('body', { element: el => injectInto(el, 'prepend') })
    .on('base[href]', { element: el => { try { state.base = new URL(decodeEntities(el.getAttribute('href')), target).href; } catch {} } })
    .on('meta[http-equiv]', {
      element: el => {
        const k = (el.getAttribute('http-equiv') || '').toLowerCase();
        if (k === 'content-security-policy' || k === 'x-frame-options') el.remove();
        else if (k === 'refresh') {
          const c = el.getAttribute('content') || '';
          const m = c.match(/^(\s*\d+\s*[;,]\s*url\s*=\s*)(['"]?)(.+?)\2\s*$/i);
          if (m) el.setAttribute('content', m[1] + rewriteUrl(m[3], state.base));
        }
      },
    })
    .on('meta[name="referrer"]', { element: el => el.remove() })
    .on('[integrity]', { element: el => el.removeAttribute('integrity') })
    .on('[style]', { element: el => el.setAttribute('style', rewriteCss(el.getAttribute('style'), state.base)) })
    .on('style', {
      text: chunk => {
        state.styleBuf += chunk.text;
        if (chunk.lastInTextNode) { chunk.replace(rewriteCss(state.styleBuf, state.base), { html: true }); state.styleBuf = ''; }
        else chunk.remove();
      },
    })
    .on('script:not([src])', {
      text: chunk => {
        state.scriptBuf += chunk.text;
        if (chunk.lastInTextNode) { chunk.replace(rewriteJs(state.scriptBuf), { html: true }); state.scriptBuf = ''; }
        else chunk.remove();
      },
    });

  for (const [tag, attrs] of Object.entries(URL_ATTRS)) {
    rw = rw.on(tag, {
      element: el => {
        for (const a of attrs) {
          const v = el.getAttribute(a);
          if (v == null) continue;
          el.setAttribute(a, a.includes('srcset') ? rewriteSrcset(v, state.base) : rewriteUrl(v, state.base));
        }
        // GET formu hedefin kendi sorgusunu silerdi; action boşsa geçerli sayfa adresi kullanılır.
        if (tag === 'form' && !el.hasAttribute('action')) el.setAttribute('action', rewriteUrl(target.href, state.base));
      },
    });
  }

  headers.set('content-security-policy', PAGE_CSP);
  headers.set('referrer-policy', 'same-origin');
  headers.append('set-cookie', `${ORIGIN_COOKIE}=${encodeURIComponent(target.origin)}; Path=/; Secure; HttpOnly; SameSite=Lax`);
  return rw.transform(new Response(res.body, { status: res.status, statusText: res.statusText, headers }));
}

/* ── Güvenlik kaydı ──
   Yalnızca sayfa açılışları (belge istekleri) kaydedilir: IP, ülke, hedefin alan adı, durum.
   Tam adres ve arama sözcükleri yazılmaz. Kayıtlar Cloudflare Workers Logs'ta durur
   (Cloudflare panosu > Workers > nexsearch-proxy > Logs); saklama süresini Cloudflare belirler. */
function logVisit(request, target, status) {
  const dest = request.headers.get('sec-fetch-dest');
  if (dest && dest !== 'document' && dest !== 'iframe') return;
  console.log(JSON.stringify({
    event: 'visit',
    ip: request.headers.get('cf-connecting-ip') || null,
    country: request.cf?.country || null,
    asn: request.cf?.asn || null,
    host: target.hostname,
    status,
  }));
}

/* ── Ana işleyici ── */

async function proxy(request, target, env) {
  const self = new URL(request.url);
  if (target.host === self.host) return textResponse(400, 'Aktarıcı kendisini açamaz.');
  if (isBlockedHost(target.hostname)) return textResponse(403, 'Bu adres açılamaz.');

  const fwd = new Headers();
  for (const k of FORWARD_REQUEST_HEADERS) { const v = request.headers.get(k); if (v) fwd.set(k, v); }
  // Proxy'lenmiş bir sayfadan gelen Referer, hedefin kendi adresine çevrilir; başka bilgi gönderilmez.
  const ref = request.headers.get('referer');
  if (ref) {
    try {
      const r = new URL(ref);
      if (r.host === self.host && r.pathname.startsWith(PREFIX)) { const t = targetFromProxyPath(r); if (t) fwd.set('referer', t.href); }
    } catch {}
  }
  if (!fwd.has('accept-language')) fwd.set('accept-language', 'tr-TR,tr;q=0.9,en;q=0.8');

  const method = request.method === 'HEAD' ? 'HEAD' : request.method === 'POST' ? 'POST' : 'GET';
  let res;
  try {
    const body = method === 'POST' ? request.body : undefined;
    if (env.RELAY_URL && env.RELAY_SECRET && target.protocol === 'https:' && RELAY_HOSTS.has(target.hostname)) {
      fwd.set('x-relay-key', env.RELAY_SECRET);
      res = await fetch(env.RELAY_URL + '?u=' + encodeURIComponent(target.href), {
        method: method === 'HEAD' ? 'GET' : method, headers: fwd, redirect: 'manual', body,
      });
      if (res.status === 401 || res.status === 403) return textResponse(502, 'Arama rölesi isteği reddetti.');
    } else {
      res = await fetch(target.href, { method, headers: fwd, redirect: 'manual', body });
    }
  } catch (err) {
    return textResponse(502, 'Hedef siteye ulaşılamadı: ' + target.host);
  }

  if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
    let next;
    try { next = new URL(res.headers.get('location'), target); } catch { return textResponse(502, 'Hedef geçersiz bir yönlendirme döndürdü.'); }
    if (next.protocol !== 'http:' && next.protocol !== 'https:') return textResponse(502, 'Hedef desteklenmeyen bir adrese yönlendirdi.');
    return redirect(toProxyPath(next), res.status === 307 || res.status === 308 ? res.status : 302);
  }

  const headers = new Headers(res.headers);
  for (const k of STRIP_RESPONSE_HEADERS) headers.delete(k);
  headers.set('x-robots-tag', 'noindex');
  cors(headers);
  const type = (headers.get('content-type') || '').toLowerCase();

  if (method === 'HEAD' || res.status === 204 || res.status === 304) {
    return new Response(null, { status: res.status, headers });
  }
  if (type.includes('text/html') || type.includes('application/xhtml')) {
    logVisit(request, target, res.status);
    return rewriteHtml(res, target, headers);
  }
  if (type.includes('text/css')) {
    return new Response(rewriteCss(await res.text(), target.href), { status: res.status, headers });
  }
  if (/javascript|ecmascript/.test(type) && Number(res.headers.get('content-length') || 0) <= JS_REWRITE_LIMIT) {
    return new Response(rewriteJs(await res.text()), { status: res.status, headers });
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors() });
    if (!['GET', 'HEAD', 'POST'].includes(request.method)) return textResponse(405, 'Bu yöntem desteklenmiyor.');

    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true }), {
        headers: cors(new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' })),
      });
    }

    if (url.pathname.startsWith(PREFIX)) {
      const target = targetFromProxyPath(url);
      if (!target) return textResponse(400, 'Geçersiz aktarıcı adresi.');
      return proxy(request, target, env);
    }

    if (url.pathname === '/' && url.searchParams.has('url')) {
      let target;
      try { target = new URL(url.searchParams.get('url').trim()); } catch { return textResponse(400, 'Geçersiz adres.'); }
      if (target.protocol !== 'http:' && target.protocol !== 'https:') return textResponse(400, 'Yalnızca http ve https adresleri açılabilir.');
      return redirect(toProxyPath(target));
    }

    if (url.pathname === '/') return textResponse(200, 'NexSearch aktarıcısı çalışıyor. Kullanım: /?url=https://ornek.com');

    // Kök-göreli adres ("/ara?q=x"): hangi siteye ait olduğu Referer'dan, yoksa son açılan siteden bulunur.
    let origin = null;
    const ref = request.headers.get('referer');
    if (ref) {
      try {
        const r = new URL(ref);
        if (r.host === url.host && r.pathname.startsWith(PREFIX)) origin = targetFromProxyPath(r)?.origin || null;
      } catch {}
    }
    if (!origin) origin = getCookie(request, ORIGIN_COOKIE);
    if (!origin) return textResponse(404, 'Bu adres hangi siteye ait bilinmiyor. Siteyi NexSearch üzerinden yeniden aç.');
    let target;
    try { target = new URL(url.pathname + url.search, origin); } catch { return textResponse(400, 'Geçersiz adres.'); }
    return redirect(toProxyPath(target), request.method === 'POST' ? 307 : 302);
  },
};
