/* NexSearch — ortak betik
   Her sayfa <body data-page="..."> taşır; ilgili bölüm yalnızca o sayfada çalışır.
   Tüm veriler bu tarayıcının localStorage'ında durur. */

'use strict';

/* Dil: sayfanın lang özniteliğinden. tx('türkçe', 'english') seçili dildeki metni döndürür. */
const LANG = document.documentElement.lang === 'en' ? 'en' : 'tr';
const tx = (tr, en) => (LANG === 'en' ? en : tr);
const HOME = LANG === 'en' ? '/en' : '/';

/* Kendi aktarıcımız: proxy/worker.js (Cloudflare Worker). */
const DEFAULT_PROXY = 'https://nexsearch-proxy.nexsearch.workers.dev/?url=';
/* Artık çalışmayan eski varsayılanlar; kayıtlı ayarda bunlar varsa yenisine geçilir. */
const RETIRED_PROXIES = [
  'https://proxy.ikunbeautiful.workers.dev/?url=',
  'https://nexsearch-proxy.workers.dev/?url=',
];

/* Aktarıcı üzerinden test edildi (28 Kasım 2026): DuckDuckGo'nun JavaScript'siz sürümü
   sorunsuz sonuç veriyor; Bing ve Brave tarayıcıdan gelen isteklerde robot doğrulaması
   gösterebiliyor. DuckDuckGo HTML'nin görsel/haber/video bölümü olmadığı için bu
   sekmeler Bing'e gider. */
const ENGINES = {
  ddg: {
    name: 'DuckDuckGo',
    web: 'https://html.duckduckgo.com/html/?q=',
    images: 'https://www.bing.com/images/search?q=',
    news: 'https://www.bing.com/news/search?q=',
    videos: 'https://www.bing.com/videos/search?q=',
  },
  bing: {
    name: 'Bing',
    web: 'https://www.bing.com/search?q=',
    images: 'https://www.bing.com/images/search?q=',
    news: 'https://www.bing.com/news/search?q=',
    videos: 'https://www.bing.com/videos/search?q=',
  },
  brave: {
    name: 'Brave',
    web: 'https://search.brave.com/search?q=',
    images: 'https://search.brave.com/images?q=',
    news: 'https://search.brave.com/news?q=',
    videos: 'https://search.brave.com/videos?q=',
  },
};
const VERTICAL_NAMES = LANG === 'en'
  ? { web: 'Web', images: 'Image', news: 'News', videos: 'Video' }
  : { web: 'Web', images: 'Görsel', news: 'Haber', videos: 'Video' };

/* !kısaltma ile doğrudan bir sitede arama */
const BANGS = {
  yt:  { name: 'YouTube',        url: 'https://www.youtube.com/results?search_query=' },
  w:   { name: tx('Vikipedi', 'Wikipedia'), url: `https://${LANG}.wikipedia.org/w/index.php?search=` },
  we:  { name: 'Wikipedia (EN)', url: 'https://en.wikipedia.org/w/index.php?search=' },
  gh:  { name: 'GitHub',         url: 'https://github.com/search?type=repositories&q=' },
  r:   { name: 'Reddit',         url: 'https://www.reddit.com/search/?q=' },
  x:   { name: 'X',              url: 'https://x.com/search?q=' },
  so:  { name: 'Stack Overflow', url: 'https://stackoverflow.com/search?q=' },
  mdn: { name: 'MDN',            url: 'https://developer.mozilla.org/en-US/search?q=' },
  npm: { name: 'npm',            url: 'https://www.npmjs.com/search?q=' },
  m:   { name: tx('Harita', 'Maps'), url: 'https://www.openstreetmap.org/search?query=' },
  t:   { name: tx('Çeviri', 'Translate'), url: `https://translate.google.com/?sl=auto&tl=${LANG}&text=` },
  a:   { name: 'Amazon',         url: tx('https://www.amazon.com.tr/s?k=', 'https://www.amazon.com/s?k=') },
  bing:  { name: 'Bing',  url: ENGINES.bing.web },
  brave: { name: 'Brave', url: ENGINES.brave.web },
};
const FEATURED_BANGS = ['yt', 'w', 'gh', 'r', 'x', 't', 'm'];

const SUGGEST_URL = `https://suggestqueries.google.com/complete/search?client=firefox&hl=${LANG}&q=`;
const PING_TARGET = 'https://www.bing.com/favicon.ico';

/* Sabit kısayollar: herkeste görünür, silinemez; kullanıcının kendi kısayollarından sonra gelir. */
const PINNED_FAVS = [
  { name: 'Loldle',   url: 'https://loldle.net' },
  { name: 'RiftRoam', url: 'https://riftroam.com' },
  { name: 'NexWatch', url: 'https://nexwatch.com.tr' },
];
const bareHost = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const PINNED_HOSTS = new Set(PINNED_FAVS.map(f => bareHost(f.url)));
const DEFAULT_FAVS = [
  { name: 'Wikipedia', url: 'https://wikipedia.org' },
  { name: 'YouTube',   url: 'https://youtube.com' },
  { name: 'GitHub',    url: 'https://github.com' },
  { name: 'Reddit',    url: 'https://reddit.com' },
  { name: 'X',         url: 'https://x.com' },
];

const DEFAULT_SETTINGS = {
  v: 3,
  proxyUrl: DEFAULT_PROXY,
  engine: 'ddg',
  newTab: true,
  animation: true,
  suggest: true,
  theme: 'dark',
};

const HISTORY_LIMIT = 50;
const SEARCH_LIMIT = 30;

/* ── Depo ── */
const store = {
  get(k, d) {
    try { const v = localStorage.getItem(k); return v !== null ? JSON.parse(v) : d; }
    catch { return d; }
  },
  set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch { toast(tx('Tarayıcı depolamaya izin vermiyor; değişiklik kaydedilmedi', 'Your browser blocks storage; the change was not saved'), true); return false; }
  },
  remove(k) { try { localStorage.removeItem(k); } catch {} },
};

function loadList(key, fallback) {
  const v = store.get(key, fallback);
  return Array.isArray(v) ? v.filter(x => x && typeof x.url === 'string' && isWebUrl(x.url)) : fallback;
}
function loadSearches() {
  const v = store.get('nx_searches', []);
  return Array.isArray(v) ? v.filter(s => s && typeof s.q === 'string' && s.q.trim()) : [];
}

const storedSettings = store.get('nx_settings', {}) || {};
let settings = Object.assign({}, DEFAULT_SETTINGS, storedSettings);
/* Eski sürümün varsayılanı Brave idi; aktarıcıda doğrulama istediği için Bing'e geçir. */
if ((storedSettings.v || 0) < 3) {
  /* v2 ve öncesi: varsayılan motor aktarıcıda doğrulama istiyor, DuckDuckGo'ya geç. */
  if (['bing', 'brave', 'startpage'].includes(settings.engine)) settings.engine = 'ddg';
  settings.v = 3;
}
if (RETIRED_PROXIES.includes((settings.proxyUrl || '').trim())) settings.proxyUrl = DEFAULT_PROXY;
if (!ENGINES[settings.engine]) settings.engine = 'ddg';
let favs = loadList('nx_favs', DEFAULT_FAVS.slice()).map(f => ({ name: String(f.name || hostOf(f.url)).slice(0, 40), url: f.url }));
let history = loadList('nx_hist', []);
let searches = loadSearches();

function saveSettings() { return store.set('nx_settings', settings); }

/* ── Yardımcılar ── */
function isWebUrl(u) {
  try { const p = new URL(u); return p.protocol === 'https:' || p.protocol === 'http:'; }
  catch { return false; }
}
function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; }
}
function looksLikeAddress(s) {
  if (/\s/.test(s)) return false;
  if (/^https?:\/\//i.test(s)) return true;
  return /^(localhost|[\w-]+(\.[\w-]+)*\.[a-z]{2,}|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#].*)?$/i.test(s);
}
const lower = s => s.toLocaleLowerCase('tr');
/* Kısayol logoları: bilinen markalar için resmi SVG (simple-icons, CC0) ve marka rengi;
   diğer siteler için DuckDuckGo simge servisi aktarıcı üzerinden çekilir (ziyaretçi IP'si siteye gitmez). */
const BRAND_LOGOS = {
  'wikipedia.org': ['wikipedia', '#000000'],
  'youtube.com': ['youtube', '#FF0000'],
  'youtu.be': ['youtube', '#FF0000'],
  'github.com': ['github', '#181717'],
  'reddit.com': ['reddit', '#FF4500'],
  'x.com': ['x', '#000000'],
  'twitter.com': ['x', '#000000'],
};
function brandOf(url) {
  let h;
  try { h = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
  for (const [d, v] of Object.entries(BRAND_LOGOS)) if (h === d || h.endsWith('.' + d)) return v;
  return null;
}
function siteIcon(url, name) {
  const letter = (String(name || '').trim()[0] || '?').toLocaleUpperCase('tr');
  const brand = brandOf(url);
  if (brand) {
    const n = el('span', { class: 'ico logo', 'aria-hidden': 'true' }, el('i'));
    n.style.setProperty('--logo', `url("/assets/img/logo/${brand[0]}.svg")`);
    n.style.setProperty('--brand', brand[1]);
    return n;
  }
  const n = el('span', { class: 'ico', 'aria-hidden': 'true' }, el('b', { text: letter }));
  let host;
  try { host = new URL(url).hostname; } catch { return n; }
  const img = el('img', { alt: '', width: '22', height: '22', decoding: 'async', referrerpolicy: 'no-referrer',
    src: proxied('https://icons.duckduckgo.com/ip3/' + host + '.ico') });
  img.addEventListener('load', () => { if (img.naturalWidth > 1) n.classList.add('has-img'); else img.remove(); }, { once: true });
  img.addEventListener('error', () => img.remove(), { once: true });
  n.append(img);
  return n;
}

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v);
  }
  for (const c of kids) if (c != null) n.append(c);
  return n;
}
const ICONS = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  pin: '<path d="M9.5 3.5h5l-.8 5.2 3.3 3.1v1.7H7v-1.7l3.3-3.1z"/><path d="M12 13.5V20"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '2');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'i');
  s.innerHTML = ICONS[name];
  return s;
}
function relativeTime(ts) {
  const d = Date.now() - ts;
  const m = Math.floor(d / 60000), h = Math.floor(d / 3600000), day = Math.floor(d / 86400000);
  if (m < 1) return tx('şimdi', 'now');
  if (m < 60) return m + tx(' dk', ' min');
  if (h < 24) return h + tx(' sa', ' h');
  return day + tx(' g', ' d');
}

let toastTimer;
function toast(msg, isError = false) {
  let t = document.getElementById('toast');
  if (!t) { t = el('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.toggle('err', isError);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ── Tema ve hareket ── */
function applyPrefs() {
  const root = document.documentElement;
  root.dataset.theme = settings.theme || 'dark';
  root.classList.toggle('calm', settings.animation === false);
}

/* ── Yönlendirme ── */
function proxied(target) {
  const p = (settings.proxyUrl || DEFAULT_PROXY).trim();
  // Kendi aktarıcımız /p/<şema>/<sunucu>/<yol> biçimini doğrudan kabul eder; /?url= yönlendirmesinin
  // fazladan gidiş-dönüşü (~0,3 sn) atlanır. Başka aktarıcılar için genel ?url= biçimi kullanılır.
  if (p === DEFAULT_PROXY) {
    try {
      const u = new URL(target);
      if (u.protocol === 'https:' || u.protocol === 'http:') {
        return new URL(DEFAULT_PROXY).origin + '/p/' + u.protocol.slice(0, -1) + '/' + u.host + u.pathname + u.search + u.hash;
      }
    } catch {}
  }
  const enc = encodeURIComponent(target);
  if (p.includes('{url}')) return p.replace('{url}', enc);
  return (p.endsWith('=') || p.endsWith('/') ? p : p + '=') + enc;
}

/* Girdiyi çözer: !bang, adres ya da seçili motorda arama. */
function resolveInput(raw, vertical = 'web') {
  const s = raw.trim();
  if (!s) return null;
  const m = s.match(/(?:^|\s)!([a-z]+)(?=\s|$)/i);
  if (m && BANGS[m[1].toLowerCase()]) {
    const b = BANGS[m[1].toLowerCase()];
    const rest = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).trim();
    if (!rest) return { url: new URL(b.url).origin, label: b.name, kind: 'site', bang: b };
    return { url: b.url + encodeURIComponent(rest), label: b.name + ': ' + rest, kind: 'search', query: s, bang: b };
  }
  if (looksLikeAddress(s)) {
    const url = /^https?:\/\//i.test(s) ? s : 'https://' + s;
    return isWebUrl(url) ? { url, label: hostOf(url), kind: 'site' } : null;
  }
  const eng = ENGINES[settings.engine] || ENGINES.ddg;
  return { url: (eng[vertical] || eng.web) + encodeURIComponent(s), label: s, kind: 'search', query: s, vertical };
}

function rememberSearch(q) {
  searches = searches.filter(x => lower(x.q) !== lower(q));
  searches.unshift({ q, ts: Date.now() });
  searches = searches.slice(0, SEARCH_LIMIT);
  store.set('nx_searches', searches);
}
function rememberSite(url) {
  history = history.filter(h => h.url !== url);
  history.unshift({ url, ts: Date.now() });
  history = history.slice(0, HISTORY_LIMIT);
  store.set('nx_hist', history);
}

function go(target) {
  if (!isWebUrl(target.url)) { toast(tx('Bu adres açılamıyor', 'This address cannot be opened'), true); return; }
  if (target.kind === 'site') rememberSite(target.url);
  else if (target.query) rememberSearch(target.query);
  const final = proxied(target.url);
  toast((target.kind === 'search' ? tx('Aranıyor: ', 'Searching: ') : tx('Açılıyor: ', 'Opening: ')) + target.label);
  if (settings.newTab) {
    const w = window.open(final, '_blank');
    if (w) w.opener = null;
    else location.href = final; // açılır pencere engellendiyse aynı sekmede aç
  } else {
    location.href = final;
  }
}

/* ── Aktarıcı durumu (üst çubuk, her sayfada) ──
   Önce aktarıcının /health ucuna, olmazsa aktarıcı üzerinden küçük bir dosyaya CORS ile
   bakılır; böylece 503 gibi hata yanıtları "çalışıyor" sanılmaz. Aktarıcı CORS
   desteklemiyorsa yanıtın durumu okunamaz; yalnızca ulaşılabildiği söylenir. */
async function probeRelay(signal) {
  const opts = { cache: 'no-store', signal, referrerPolicy: 'no-referrer' };
  const p = (settings.proxyUrl || DEFAULT_PROXY).trim();
  try {
    const res = await fetch(new URL('/health', p).href, opts);
    if (res.ok && (await res.json().catch(() => null))?.ok === true) return 'ok';
  } catch (err) { if (signal.aborted) throw err; }
  try {
    const res = await fetch(proxied(PING_TARGET + '?_=' + Date.now()), opts);
    return res.ok ? 'ok' : 'down';
  } catch (err) { if (signal.aborted) throw err; }
  await fetch(proxied(PING_TARGET + '?_=' + Date.now()), { ...opts, mode: 'no-cors' });
  return 'unverified';
}

async function pingRelay() {
  const b = document.getElementById('relay');
  if (!b) return;
  const txt = b.querySelector('span');
  b.dataset.state = 'wait';
  txt.textContent = tx('Aktarıcı ölçülüyor', 'Measuring relay');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  const t0 = performance.now();
  let result;
  try { result = await probeRelay(ctl.signal); } catch { result = 'unreachable'; } finally { clearTimeout(timer); }
  const ms = Math.round(performance.now() - t0);
  if (result === 'ok' || result === 'unverified') {
    b.dataset.state = result === 'ok' && ms < 1500 ? 'ok' : 'slow';
    txt.textContent = tx('Aktarıcı ', 'Relay ') + ms + ' ms';
    b.title = (result === 'unverified'
      ? tx('Aktarıcıya ulaşıldı ama çalıştığı doğrulanamadı (CORS desteklemiyor)', 'Relay reached but could not be verified (no CORS support)')
      : ms < 1500 ? tx('Aktarıcı çalışıyor', 'Relay is working') : tx('Aktarıcı yavaş yanıt veriyor', 'Relay is responding slowly')) + tx('. Tekrar ölçmek için tıkla.', '. Click to measure again.');
  } else {
    b.dataset.state = 'down';
    txt.textContent = result === 'down' ? tx('Aktarıcı hata veriyor', 'Relay error') : tx('Aktarıcı yanıt vermiyor', 'Relay not responding');
    b.title = (result === 'down' ? tx('Aktarıcı yanıt veriyor ama sayfaları açamıyor (ör. kotası dolmuş).', 'The relay responds but cannot open pages (e.g. its quota is used up).') : tx('Aktarıcıya ulaşılamadı.', 'Could not reach the relay.'))
      + tx(' Ayarlardan başka bir aktarıcı girebilirsin. Tekrar denemek için tıkla.', ' You can set another relay in Settings. Click to try again.');
  }
}
document.getElementById('relay')?.addEventListener('click', pingRelay);

/* Ctrl/Cmd+K ya da "/": arama kutusuna odaklan (başka sayfadaysan ana sayfaya dön) */
document.addEventListener('keydown', e => {
  const a = document.activeElement;
  const typing = a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
  const isK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
  if (isK || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey)) {
    e.preventDefault();
    const q = document.getElementById('q');
    if (q) { q.focus(); q.select(); } else location.href = HOME + '?odak=1';
  }
});

/* ═════════ ANA SAYFA ═════════ */
function initHome() {
  const form = document.getElementById('search');
  const q = document.getElementById('q');
  const box = document.getElementById('suggest');
  const clearBtn = document.getElementById('clear-q');
  const mode = document.getElementById('mode');
  const engSel = document.getElementById('engine-q');
  let vertical = 'web';

  /* Motor seçici */
  for (const [k, e] of Object.entries(ENGINES)) engSel.append(el('option', { value: k, text: e.name }));
  engSel.value = settings.engine;
  engSel.addEventListener('change', () => {
    settings.engine = engSel.value; saveSettings(); updateMode();
    toast(tx('Arama motoru: ', 'Search engine: ') + ENGINES[engSel.value].name);
  });

  /* Dikey sekmeler: metin varsa seçilen türde hemen arar */
  const vButtons = document.querySelectorAll('.verticals button');
  vButtons.forEach(b => b.addEventListener('click', () => {
    vertical = b.dataset.v;
    vButtons.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    updateMode();
    if (q.value.trim()) submit(q.value); else q.focus();
  }));

  function updateMode() {
    const r = resolveInput(q.value, vertical);
    clearBtn.hidden = !q.value;
    mode.replaceChildren();
    const eng = ENGINES[settings.engine].name;
    let a = eng, b = ' · ' + VERTICAL_NAMES[vertical] + tx(' araması', ' search');
    if (r && r.bang) { a = r.bang.name; b = r.kind === 'site' ? tx(' açılacak', ' will open') : tx(' içinde aranacak', ' will be searched'); }
    else if (r && r.kind === 'site') { a = r.label; b = tx(' sitesine gidilecek', ' will be opened'); }
    mode.append(el('b', { text: a }), b);
  }

  function submit(raw) {
    const r = resolveInput(raw, vertical);
    if (!r) { toast(tx('Aranacak bir şey ya da bir adres yaz', 'Type something to search or an address'), true); q.focus(); return; }
    closeSuggest();
    go(r);
    renderSearches(); renderHistory();
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (active >= 0 && items[active]) pick(items[active]); else submit(q.value);
  });
  clearBtn.addEventListener('click', () => { q.value = ''; closeSuggest(); updateMode(); q.focus(); });

  /* ── Öneriler ── */
  let items = [], active = -1, reqId = 0, ctl = null, debounce, pending = false;
  const cache = new Map();

  function hideBox() {
    box.hidden = true; box.replaceChildren(); active = -1;
    form.classList.remove('open');
    q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant');
  }
  function closeSuggest() {
    reqId++; clearTimeout(debounce); pending = false; // yolda olan uzak öneriler kutuyu yeniden açmasın
    items = []; hideBox();
  }

  function textWithMatch(text, typed) {
    const span = el('span', { class: 's-text' });
    const t = typed.trim();
    if (t && lower(text).startsWith(lower(t)) && text.length > t.length) span.append(text.slice(0, t.length), el('b', { text: text.slice(t.length) }));
    else span.textContent = text;
    return span;
  }

  function render(typed) {
    box.replaceChildren();
    if (!items.length && !pending) { hideBox(); return; }
    items.forEach((it, i) => {
      const li = el('li', { id: 'sg-' + i, role: 'option', 'aria-selected': String(i === active), 'data-i': i, class: it.type });
      if (it.type === 'bang') {
        li.append(icon('bolt'), el('span', { class: 's-text' }, el('b', { text: '!' + it.key }), ' ' + it.name), el('span', { class: 's-meta', text: tx('hızlı arama', 'quick search') }));
      } else if (it.type === 'site') {
        li.append(icon('globe'), el('span', { class: 's-text', text: it.text }), el('span', { class: 's-meta', text: it.meta || tx('siteye git', 'go to site') }));
      } else {
        li.append(icon(it.recent ? 'clock' : 'search'), textWithMatch(it.text, typed));
        if (it.recent) li.append(el('span', { class: 's-meta', text: tx('son arama', 'recent search') }));
        li.append(el('button', { type: 'button', class: 'icon-btn s-fill', 'data-fill': i, tabindex: '-1', 'aria-label': tx(it.text + ' kutuya yaz', 'Put ' + it.text + ' in the box') }, icon('up')));
      }
      box.append(li);
    });
    if (pending) for (let k = 0; k < (items.length ? 2 : 3); k++) box.append(el('li', { class: 'skel-line', 'aria-hidden': 'true' }));
    box.hidden = false;
    form.classList.add('open');
    q.setAttribute('aria-expanded', 'true');
    if (active >= 0) q.setAttribute('aria-activedescendant', 'sg-' + active); else q.removeAttribute('aria-activedescendant');
  }

  function localItems(typed) {
    const raw = typed.trim();
    const t = lower(raw);
    const out = [];
    if (/^![a-z]*$/i.test(raw)) {
      const k = t.slice(1);
      for (const [key, b] of Object.entries(BANGS))
        if (key.startsWith(k) || lower(b.name).includes(k)) out.push({ type: 'bang', key, name: b.name });
      return out.slice(0, 8);
    }
    if (looksLikeAddress(raw)) out.push({ type: 'site', text: raw.replace(/^https?:\/\//i, ''), url: /^https?:\/\//i.test(raw) ? raw : 'https://' + raw });
    const recent = t ? searches.filter(s => lower(s.q).includes(t) && lower(s.q) !== t) : searches;
    recent.slice(0, t ? 3 : 6).forEach(s => out.push({ type: 'search', text: s.q, recent: true }));
    if (t) {
      const seen = new Set(out.map(o => o.url));
      [...favs.map(f => ({ url: f.url, meta: f.name })), ...history.map(h => ({ url: h.url, meta: tx('açtığın site', 'opened site') }))]
        .filter(x => !seen.has(x.url) && (lower(x.url).includes(t) || lower(x.meta).includes(t)))
        .slice(0, 2)
        .forEach(x => { seen.add(x.url); out.push({ type: 'site', text: x.url.replace(/^https?:\/\//, ''), url: x.url, meta: x.meta }); });
    }
    return out;
  }

  async function remote(typed) {
    const key = lower(typed.trim());
    if (cache.has(key)) return cache.get(key);
    ctl?.abort();
    ctl = new AbortController();
    const mine = ctl;
    const timer = setTimeout(() => mine.abort(), 3500);
    try {
      const res = await fetch(proxied(SUGGEST_URL + encodeURIComponent(typed.trim())), { signal: mine.signal, referrerPolicy: 'no-referrer' });
      if (!res.ok) return [];
      const data = JSON.parse(await res.text());
      const list = Array.isArray(data?.[1]) ? data[1].filter(x => typeof x === 'string').slice(0, 8) : [];
      cache.set(key, list);
      return list;
    } catch {
      return []; // aktarıcı ya da öneri servisi yanıt vermezse yerel öneriler gösterilmeye devam eder
    } finally { clearTimeout(timer); }
  }

  function refresh() {
    const typed = q.value;
    const id = ++reqId;
    active = -1;
    pending = false;
    items = localItems(typed);
    render(typed);
    const t = typed.trim();
    clearTimeout(debounce);
    if (!settings.suggest || !t || t.startsWith('!') || looksLikeAddress(t)) return;
    // Yanıt beklenirken önbellekteki en uzun ön ekin önerileri süzülüp hemen gösterilir.
    if (!cache.has(lower(t))) {
      const lt = lower(t);
      for (let n = lt.length - 1; n > 0; n--) {
        const prev = cache.get(lt.slice(0, n));
        if (!prev) continue;
        const have = new Set(items.map(i => lower(i.text)));
        have.add(lt);
        const quick = prev.filter(s => lower(s).startsWith(lt) && !have.has(lower(s))).map(s => ({ type: 'search', text: s }));
        if (quick.length) { items = [...items, ...quick].slice(0, items.length + 7); render(typed); }
        break;
      }
    }
    debounce = setTimeout(async () => {
      if (!cache.has(lower(t))) { pending = true; render(typed); }
      const list = await remote(typed);
      if (id !== reqId) return; // bu arada kullanıcı yazmaya devam etti
      pending = false;
      const have = new Set(items.map(i => lower(i.text)));
      have.add(lower(t));
      const extra = list.filter(s => !have.has(lower(s))).map(s => ({ type: 'search', text: s }));
      items = [...items, ...extra].slice(0, items.length + 7);
      render(typed);
    }, 120);
  }

  function pick(it) {
    if (it.type === 'bang') { q.value = '!' + it.key + ' '; updateMode(); refresh(); q.focus(); return; }
    if (it.type === 'site') { closeSuggest(); go({ url: it.url, label: hostOf(it.url), kind: 'site' }); renderHistory(); return; }
    q.value = it.text; updateMode(); submit(it.text);
  }

  q.addEventListener('input', () => { updateMode(); refresh(); });
  q.addEventListener('focus', () => { if (!q.value && searches.length) refresh(); });
  q.addEventListener('keydown', e => {
    /* type="search" kutusunda Esc metni siler; burada yalnızca önerileri kapatsın */
    if (e.key === 'Escape') { e.preventDefault(); closeSuggest(); return; }
    if (box.hidden) {
      if (e.key === 'ArrowDown') { e.preventDefault(); refresh(); }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = items.length;
      active = e.key === 'ArrowDown' ? (active + 1 >= n ? -1 : active + 1) : (active - 1 < -1 ? n - 1 : active - 1);
      render(q.value);
      box.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Tab' && active >= 0 && items[active].type !== 'site') {
      e.preventDefault();
      const it = items[active];
      q.value = it.type === 'bang' ? '!' + it.key + ' ' : it.text + ' ';
      updateMode(); refresh();
    }
  });
  box.addEventListener('mousedown', e => e.preventDefault()); // tıklarken kutunun odağı kaçmasın
  box.addEventListener('click', e => {
    const fill = e.target.closest('[data-fill]');
    if (fill) { q.value = items[+fill.dataset.fill].text + ' '; updateMode(); refresh(); q.focus(); return; }
    const li = e.target.closest('li[data-i]');
    if (li) pick(items[+li.dataset.i]);
  });
  box.addEventListener('mousemove', e => {
    const li = e.target.closest('li[data-i]');
    if (li && +li.dataset.i !== active) {
      active = +li.dataset.i;
      box.querySelectorAll('li').forEach(x => x.setAttribute('aria-selected', String(x === li)));
    }
  });
  q.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== q) closeSuggest(); }, 0));

  /* Hızlı arama düğmeleri */
  const bangsEl = document.getElementById('bangs');
  bangsEl.append(el('span', { class: 'bang-hint', text: tx('Hızlı arama:', 'Quick search:') }));
  FEATURED_BANGS.forEach(k => bangsEl.append(el('button', { type: 'button', 'data-bang': k, title: tx(BANGS[k].name + ' içinde ara', 'Search ' + BANGS[k].name) },
    el('code', { text: '!' + k }), BANGS[k].name)));
  bangsEl.append(el('a', { href: tx('/nasil-calisir', '/en/how-it-works') + '#bangler', text: tx('tümü', 'all') }));
  bangsEl.addEventListener('click', e => {
    const b = e.target.closest('[data-bang]');
    if (!b) return;
    const rest = q.value.replace(/(?:^|\s)![a-z]+(?=\s|$)/i, '').trim();
    q.value = '!' + b.dataset.bang + ' ' + rest;
    updateMode(); q.focus();
    if (rest) refresh(); else closeSuggest();
  });

  /* ── Kısayollar ── */
  const favList = document.getElementById('favs');
  const editBtn = document.getElementById('edit-favs');
  function setEditing(on) {
    favList.classList.toggle('editing', on);
    editBtn.setAttribute('aria-pressed', String(on));
    editBtn.textContent = on ? tx('Bitti', 'Done') : tx('Düzenle', 'Edit');
  }
  function renderFavs() {
    favList.replaceChildren();
    favs.forEach((f, i) => {
      if (PINNED_HOSTS.has(bareHost(f.url))) return; // sabit listede zaten var
      favList.append(el('li', { class: 'tile' },
        el('button', { class: 'tile-go', type: 'button', 'data-i': i, title: f.url },
          siteIcon(f.url, f.name),
          el('span', { class: 'tile-text' },
            el('span', { class: 'tile-name', text: f.name }),
            el('span', { class: 'tile-host', text: hostOf(f.url) }))),
        el('button', { class: 'tile-del', type: 'button', 'data-del': i, 'aria-label': tx(f.name + ' kısayolunu kaldır', 'Remove ' + f.name + ' shortcut') }, icon('x'))));
    });
    PINNED_FAVS.forEach((f, i) => {
      favList.append(el('li', { class: 'tile pinned' },
        el('button', { class: 'tile-go', type: 'button', 'data-pin': i, title: f.url },
          siteIcon(f.url, f.name),
          el('span', { class: 'tile-text' },
            el('span', { class: 'tile-name', text: f.name }),
            el('span', { class: 'tile-host', text: hostOf(f.url) }))),
        el('span', { class: 'tile-pin', title: tx('Sabit kısayol', 'Pinned shortcut') }, icon('pin'))));
    });
    favList.append(el('li', { class: 'tile tile-add' },
      el('button', { class: 'tile-go', type: 'button', id: 'add-fav' },
        el('span', { class: 'ico', 'aria-hidden': 'true' }, icon('plus')),
        el('span', { class: 'tile-text' }, el('span', { class: 'tile-name', text: tx('Ekle', 'Add') })))));
    favList.removeAttribute('aria-busy');
    editBtn.hidden = !favs.length;
    if (!favs.length) setEditing(false);
  }
  editBtn.addEventListener('click', () => setEditing(!favList.classList.contains('editing')));
  favList.addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      const [gone] = favs.splice(+del.dataset.del, 1);
      store.set('nx_favs', favs); renderFavs();
      toast(tx(gone.name + ' kaldırıldı', gone.name + ' removed'));
      return;
    }
    if (e.target.closest('#add-fav')) { openDialog(); return; }
    const b = e.target.closest('[data-i], [data-pin]');
    if (b && !favList.classList.contains('editing')) {
      const f = b.dataset.pin != null ? PINNED_FAVS[+b.dataset.pin] : favs[+b.dataset.i];
      go({ url: f.url, label: hostOf(f.url), kind: 'site' }); renderHistory();
    }
  });

  /* Kısayol ekleme penceresi */
  const dlg = document.getElementById('fav-dialog');
  const fName = document.getElementById('fav-name');
  const fUrl = document.getElementById('fav-url');
  const fErr = document.getElementById('fav-err');
  function openDialog() { fName.value = ''; fUrl.value = ''; fErr.textContent = ''; dlg.showModal(); fName.focus(); }
  document.getElementById('fav-cancel').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  document.getElementById('fav-form').addEventListener('submit', e => {
    e.preventDefault();
    const name = fName.value.trim();
    let url = fUrl.value.trim();
    if (!name) { fErr.textContent = tx('Bir ad yaz.', 'Enter a name.'); fName.focus(); return; }
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    if (!url || !looksLikeAddress(url) || !isWebUrl(url)) { fErr.textContent = tx('Geçerli bir site adresi yaz (ör. wikipedia.org).', 'Enter a valid site address (e.g. wikipedia.org).'); fUrl.focus(); return; }
    if (favs.some(f => f.url === url) || PINNED_HOSTS.has(bareHost(url))) { fErr.textContent = tx('Bu site zaten kısayollarda.', 'This site is already in your shortcuts.'); return; }
    favs.push({ name: name.slice(0, 40), url });
    store.set('nx_favs', favs); renderFavs(); dlg.close();
    toast(tx(name + ' eklendi', name + ' added'));
  });

  /* ── Son aramalar ── */
  const sList = document.getElementById('searches');
  function renderSearches() {
    document.getElementById('clear-searches').hidden = !searches.length;
    sList.replaceChildren();
    if (!searches.length) { sList.append(el('li', {}, el('span', { class: 'empty', text: tx('Aramaların burada, yalnızca bu tarayıcıda listelenir.', 'Your searches appear here, only in this browser.') }))); return; }
    searches.slice(0, 8).forEach((s, i) => sList.append(el('li', {},
      el('button', { class: 'l-go', type: 'button', 'data-i': i }, icon('search'), el('span', { class: 'l-text', text: s.q })),
      el('time', { datetime: new Date(s.ts).toISOString(), text: relativeTime(s.ts) }),
      el('button', { class: 'x-btn', type: 'button', 'data-del': i, 'aria-label': tx(s.q + ' aramasını sil', 'Delete search ' + s.q) }, icon('x')))));
  }
  sList.addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) { searches.splice(+del.dataset.del, 1); store.set('nx_searches', searches); renderSearches(); return; }
    const b = e.target.closest('[data-i]');
    if (b) { q.value = searches[+b.dataset.i].q; updateMode(); submit(q.value); }
  });
  document.getElementById('clear-searches').addEventListener('click', () => {
    searches = []; store.set('nx_searches', searches); renderSearches(); toast(tx('Son aramalar temizlendi', 'Recent searches cleared'));
  });

  /* ── Son açılan siteler ── */
  const histList = document.getElementById('hist');
  function renderHistory() {
    document.getElementById('clear-hist').hidden = !history.length;
    histList.replaceChildren();
    if (!history.length) { histList.append(el('li', {}, el('span', { class: 'empty', text: tx('Açtığın siteler burada, yalnızca bu tarayıcıda listelenir.', 'Sites you open appear here, only in this browser.') }))); return; }
    history.slice(0, 8).forEach((h, i) => histList.append(el('li', {},
      el('button', { class: 'l-go', type: 'button', 'data-i': i, title: h.url }, icon('globe'), el('span', { class: 'l-text', text: h.url.replace(/^https?:\/\//, '') })),
      el('time', { datetime: new Date(h.ts).toISOString(), text: relativeTime(h.ts) }),
      el('button', { class: 'x-btn', type: 'button', 'data-del': i, 'aria-label': tx('Geçmişten sil', 'Remove from history') }, icon('x')))));
  }
  histList.addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) { history.splice(+del.dataset.del, 1); store.set('nx_hist', history); renderHistory(); return; }
    const b = e.target.closest('[data-i]');
    if (b) { const h = history[+b.dataset.i]; go({ url: h.url, label: hostOf(h.url), kind: 'site' }); renderHistory(); }
  });
  document.getElementById('clear-hist').addEventListener('click', () => {
    history = []; store.set('nx_hist', history); renderHistory(); toast(tx('Geçmiş temizlendi', 'History cleared'));
  });

  /* Başka sekmede yapılan değişiklikleri yansıt */
  window.addEventListener('storage', e => {
    if (e.key === 'nx_searches') { searches = loadSearches(); renderSearches(); }
    if (e.key === 'nx_hist') { history = loadList('nx_hist', []); renderHistory(); }
    if (e.key === 'nx_favs') { favs = loadList('nx_favs', DEFAULT_FAVS.slice()); renderFavs(); }
  });

  renderFavs(); renderSearches(); renderHistory(); updateMode();
  const params = new URLSearchParams(location.search);
  if (params.get('q')) { q.value = params.get('q'); updateMode(); }
  /* autofocus yerine: sayfayı kaydırmadan odaklan; dokunmatikte klavyeyi kendiliğinden açma. */
  if (params.has('odak') || params.get('q') || matchMedia('(hover: hover) and (pointer: fine)').matches) q.focus({ preventScroll: true });
}

/* ═════════ AYARLAR ═════════ */
function initSettings() {
  const proxyIn = document.getElementById('proxy-url');
  const proxyErr = document.getElementById('proxy-err');
  proxyIn.value = settings.proxyUrl || DEFAULT_PROXY;

  document.getElementById('proxy-form').addEventListener('submit', e => {
    e.preventDefault();
    const v = proxyIn.value.trim();
    let ok = false;
    try { ok = new URL(v.replace('{url}', 'x')).protocol === 'https:'; } catch {}
    if (!ok) { proxyErr.textContent = tx('https:// ile başlayan geçerli bir adres yaz.', 'Enter a valid address starting with https://.'); proxyIn.focus(); return; }
    proxyErr.textContent = '';
    settings.proxyUrl = v;
    if (saveSettings()) { toast(tx('Aktarıcı kaydedildi', 'Relay saved')); pingRelay(); }
  });
  document.getElementById('proxy-reset').addEventListener('click', () => {
    settings.proxyUrl = DEFAULT_PROXY; proxyIn.value = DEFAULT_PROXY; proxyErr.textContent = '';
    if (saveSettings()) { toast(tx('Varsayılan aktarıcıya dönüldü', 'Back to the default relay')); pingRelay(); }
  });

  const engine = document.getElementById('engine');
  for (const [k, e] of Object.entries(ENGINES)) engine.append(el('option', { value: k, text: e.name }));
  engine.value = settings.engine;
  engine.addEventListener('change', () => {
    settings.engine = engine.value;
    if (saveSettings()) toast(tx('Arama motoru: ', 'Search engine: ') + ENGINES[engine.value].name);
  });

  document.querySelectorAll('input[name="theme"]').forEach(r => {
    r.checked = r.value === (settings.theme || 'dark');
    r.addEventListener('change', () => { settings.theme = r.value; saveSettings(); applyPrefs(); });
  });

  const toggles = { suggest: 'suggest', newtab: 'newTab', motion: 'animation' };
  for (const [id, key] of Object.entries(toggles)) {
    const c = document.getElementById(id);
    c.checked = settings[key] !== false;
    c.addEventListener('change', () => { settings[key] = c.checked; saveSettings(); applyPrefs(); });
  }

  const counts = () => {
    document.getElementById('data-counts').textContent =
      tx(favs.length + ' kısayol, ' + searches.length + ' arama ve ' + history.length + ' site kaydı bu tarayıcıda saklı.',
         favs.length + ' shortcuts, ' + searches.length + ' searches and ' + history.length + ' site records are stored in this browser.');
  };
  counts();
  document.getElementById('wipe-searches').addEventListener('click', () => {
    searches = []; store.set('nx_searches', searches); counts(); toast(tx('Son aramalar temizlendi', 'Recent searches cleared'));
  });
  document.getElementById('wipe-hist').addEventListener('click', () => {
    history = []; store.set('nx_hist', history); counts(); toast(tx('Site geçmişi temizlendi', 'Site history cleared'));
  });
  document.getElementById('reset-favs').addEventListener('click', () => {
    favs = DEFAULT_FAVS.slice(); store.set('nx_favs', favs); counts(); toast(tx('Kısayollar varsayılana döndü', 'Shortcuts reset'));
  });
  document.getElementById('wipe-all').addEventListener('click', () => {
    if (!confirm(tx('Kısayollar, aramalar, geçmiş ve ayarlar bu tarayıcıdan silinecek. Devam edilsin mi?', 'Shortcuts, searches, history and settings will be deleted from this browser. Continue?'))) return;
    ['nx_favs', 'nx_hist', 'nx_searches', 'nx_settings'].forEach(k => store.remove(k));
    favs = DEFAULT_FAVS.slice(); history = []; searches = []; settings = Object.assign({}, DEFAULT_SETTINGS);
    applyPrefs();
    proxyIn.value = DEFAULT_PROXY; engine.value = settings.engine;
    for (const id of Object.keys(toggles)) document.getElementById(id).checked = true;
    document.querySelectorAll('input[name="theme"]').forEach(r => { r.checked = r.value === 'dark'; });
    counts(); toast(tx('Tüm veriler silindi', 'All data deleted'));
  });
}

/* ═════════ CAM EFEKTLERİ ═════════
   Kayan hap göstergesi ve imleç ışığı/eğilmesi. Hareket kapalıysa ya da
   azaltılmışsa hiçbiri çalışmaz; arayüz efektsiz de eksiksiz kullanılır. */
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const motionOn = () => !reduceMotion.matches && !document.documentElement.classList.contains('calm');

function slidingPill(box, items, isActive, cls) {
  const pill = el('i', { class: 'pill ' + (cls || ''), 'aria-hidden': 'true' });
  box.prepend(pill);
  let first = true;
  function moveTo(t) {
    if (!t) { pill.style.opacity = '0'; return; }
    pill.style.opacity = '1';
    pill.style.setProperty('--x', t.offsetLeft + 'px');
    pill.style.setProperty('--y', t.offsetTop + 'px');
    pill.style.setProperty('--w', t.offsetWidth + 'px');
    pill.style.setProperty('--h', t.offsetHeight + 'px');
    box.classList.add('has-pill');
  }
  const current = () => items().find(isActive);
  const sync = () => {
    if (first) pill.classList.add('no-anim');
    moveTo(current());
    if (first) { pill.getBoundingClientRect(); pill.classList.remove('no-anim'); first = false; }
  };
  sync();
  if (document.fonts?.ready) document.fonts.ready.then(() => { first = true; sync(); });
  addEventListener('resize', () => { first = true; sync(); });
  return { sync, moveTo, current };
}

function initPills() {
  const nav = document.querySelector('.nav');
  if (nav) {
    const p = slidingPill(nav, () => [...nav.querySelectorAll('a')], a => a.getAttribute('aria-current') === 'page');
    nav.addEventListener('pointerover', e => { const a = e.target.closest('a'); if (a && motionOn()) p.moveTo(a); });
    nav.addEventListener('focusin', e => { const a = e.target.closest('a'); if (a) p.moveTo(a); });
    nav.addEventListener('pointerleave', () => p.moveTo(p.current()));
    nav.addEventListener('focusout', () => p.moveTo(p.current()));
  }
  const vert = document.querySelector('.verticals');
  if (vert) {
    const p = slidingPill(vert, () => [...vert.querySelectorAll('button')], b => b.getAttribute('aria-pressed') === 'true', 'accent');
    new MutationObserver(() => p.sync()).observe(vert, { attributes: true, subtree: true, attributeFilter: ['aria-pressed'] });
  }
}

function initGlow() {
  if (!matchMedia('(hover: hover)').matches) return;
  let raf = 0, ev = null;
  const SEL = '.tile-go, .list, .panel, .btn, .bar, .dock, .table-wrap';
  document.addEventListener('pointermove', e => {
    if (!motionOn()) return;
    ev = e;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const t = ev.target.closest?.(SEL);
      if (!t) return;
      const r = t.getBoundingClientRect();
      const x = ev.clientX - r.left, y = ev.clientY - r.top;
      t.style.setProperty('--mx', x + 'px');
      t.style.setProperty('--my', y + 'px');
      if (t.classList.contains('tile-go')) {
        t.classList.add('tracking');
        t.style.setProperty('--ry', ((x / r.width - .5) * 8).toFixed(2) + 'deg');
        t.style.setProperty('--rx', ((.5 - y / r.height) * 8).toFixed(2) + 'deg');
      }
    });
  }, { passive: true });
  document.addEventListener('pointerout', e => {
    const t = e.target.closest?.('.tile-go');
    if (!t || t.contains(e.relatedTarget)) return;
    t.classList.remove('tracking');
    t.style.removeProperty('--rx'); t.style.removeProperty('--ry');
  });
}

/* ── Başlat ── */
applyPrefs();
const page = document.body.dataset.page;
if (page === 'home') initHome();
if (page === 'settings') initSettings();
/* ── Cam açılır liste ──
   Tarayıcının kendi <select> menüsü işletim sistemince çizilir ve biçimlenemez. Gerçek <select>
   yerinde ve görünmez kalır (değer, kayıt ve change olayı onun üzerinden yürür); üstüne bir düğme,
   body'ye de cam bir liste eklenir. Klavye: Enter/Boşluk/Aşağı açar, oklar gezer, Enter seçer, Esc kapar. */
function glassSelect(sel) {
  if (sel.dataset.glass) return;
  sel.dataset.glass = '1';
  sel.classList.add('gsel-native');
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');
  const label = document.querySelector(`label[for="${sel.id}"]`);
  const btn = el('button', { type: 'button', class: 'gsel', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' });
  if (sel.id) btn.id = sel.id + '-btn';
  if (label) { label.htmlFor = btn.id; btn.setAttribute('aria-label', label.textContent.trim()); }
  const text = el('span', { class: 'gsel-text' });
  btn.append(text, icon('chev'));
  sel.after(btn);
  const menu = el('ul', { class: 'gsel-menu', role: 'listbox', hidden: '' });
  menu.id = (sel.id || 'gsel') + '-menu';
  btn.setAttribute('aria-controls', menu.id);
  document.body.append(menu);
  let active = -1;
  const opts = () => [...sel.options];
  const sync = () => { text.textContent = sel.selectedOptions[0]?.textContent || ''; };
  const render = () => {
    menu.replaceChildren(...opts().map((o, i) => {
      const li = el('li', { role: 'option', id: menu.id + '-' + i, 'aria-selected': String(o.selected), 'data-i': i }, el('span', { text: o.textContent }), icon('check'));
      if (i === active) li.classList.add('active');
      return li;
    }));
    if (active >= 0) btn.setAttribute('aria-activedescendant', menu.id + '-' + active); else btn.removeAttribute('aria-activedescendant');
  };
  const place = () => {
    const r = btn.getBoundingClientRect();
    const w = Math.max(r.width, 180);
    menu.style.minWidth = w + 'px';
    menu.style.left = Math.min(r.left, innerWidth - w - 8) + 'px';
    const below = innerHeight - r.bottom;
    if (below < 220 && r.top > below) { menu.style.top = ''; menu.style.bottom = (innerHeight - r.top + 8) + 'px'; }
    else { menu.style.bottom = ''; menu.style.top = (r.bottom + 8) + 'px'; }
  };
  const open = () => {
    active = sel.selectedIndex; render(); place();
    menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); btn.classList.add('open');
    addEventListener('scroll', close, { passive: true, once: true });
    addEventListener('resize', close, { once: true });
  };
  function close() {
    if (menu.hidden) return;
    menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('open'); btn.removeAttribute('aria-activedescendant');
  }
  const choose = (i) => {
    if (i < 0 || i >= sel.options.length) return;
    const changed = sel.selectedIndex !== i;
    sel.selectedIndex = i; sync(); close(); btn.focus();
    if (changed) sel.dispatchEvent(new Event('change', { bubbles: true }));
  };
  btn.addEventListener('click', () => (menu.hidden ? open() : close()));
  btn.addEventListener('keydown', (e) => {
    const n = sel.options.length;
    if (menu.hidden) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(); }
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % n; render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + n) % n; render(); }
    else if (e.key === 'Home') { e.preventDefault(); active = 0; render(); }
    else if (e.key === 'End') { e.preventDefault(); active = n - 1; render(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape' || e.key === 'Tab') { close(); }
  });
  menu.addEventListener('pointerdown', (e) => e.preventDefault()); // odak düğmede kalsın
  menu.addEventListener('click', (e) => { const li = e.target.closest('li[data-i]'); if (li) choose(Number(li.dataset.i)); });
  menu.addEventListener('pointermove', (e) => { const li = e.target.closest('li[data-i]'); if (li && Number(li.dataset.i) !== active) { active = Number(li.dataset.i); render(); } });
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) close(); });
  sel.addEventListener('change', sync);
  sync();
}
document.querySelectorAll('select').forEach(glassSelect);

/* Dil düğmesi: seçim hatırlanır, Türkçe sayfadaki otomatik İngilizce yönlendirmesi bir daha çalışmaz. */
document.querySelectorAll('a[data-lang]').forEach(a => a.addEventListener('click', () => {
  try { localStorage.setItem('nx_lang', a.dataset.lang); } catch {}
}));

initPills();
initGlow();
pingRelay();

/* ── Sahne derinliği: kaydırınca katmanlar farklı hızda kayar (paralaks) ──
   Yalnızca --sy CSS değişkenini yazar; katmanların ne kadar kayacağını tema belirler.
   Hareket azaltma tercihinde ve "Animasyonlar" kapalıyken çalışmaz. */
(() => {
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0;
  addEventListener('scroll', () => {
    if (raf || reduce.matches || root.classList.contains('calm')) return;
    raf = requestAnimationFrame(() => { root.style.setProperty('--sy', Math.min(scrollY, 2400).toFixed(0)); raf = 0; });
  }, { passive: true });
})();
