/* NexSearch — ortak betik
   Her sayfa <body data-page="..."> taşır; ilgili bölüm yalnızca o sayfada çalışır.
   Tüm veriler bu tarayıcının localStorage'ında durur (eski sürümle aynı anahtarlar). */

'use strict';

const DEFAULT_PROXY = 'https://proxy.ikunbeautiful.workers.dev/?url=';

const ENGINES = {
  brave:     { name: 'Brave Search', url: 'https://search.brave.com/search?q=' },
  startpage: { name: 'Startpage',    url: 'https://www.startpage.com/do/search?q=' },
  bing:      { name: 'Bing',         url: 'https://www.bing.com/search?q=' },
};

const DEFAULT_FAVS = [
  { name: 'Wikipedia', url: 'https://wikipedia.org' },
  { name: 'YouTube',   url: 'https://youtube.com' },
  { name: 'GitHub',    url: 'https://github.com' },
  { name: 'Reddit',    url: 'https://reddit.com' },
  { name: 'X',         url: 'https://x.com' },
];

const DEFAULT_SETTINGS = {
  proxyUrl: DEFAULT_PROXY,
  engine: 'brave',
  newTab: true,
  animation: true,
  theme: 'dark',
};

const HISTORY_LIMIT = 50;

/* ── Depo ── */
const store = {
  get(k, d) {
    try { const v = localStorage.getItem(k); return v !== null ? JSON.parse(v) : d; }
    catch { return d; }
  },
  set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch { toast('Tarayıcı depolamaya izin vermiyor; değişiklik kaydedilmedi', true); return false; }
  },
  remove(k) { try { localStorage.removeItem(k); } catch {} },
};

function loadList(key, fallback) {
  const v = store.get(key, fallback);
  return Array.isArray(v) ? v.filter(x => x && typeof x.url === 'string' && isWebUrl(x.url)) : fallback;
}

let settings = Object.assign({}, DEFAULT_SETTINGS, store.get('nx_settings', {}));
if (!ENGINES[settings.engine]) settings.engine = 'brave';
let favs = loadList('nx_favs', DEFAULT_FAVS.slice()).map(f => ({ name: String(f.name || hostOf(f.url)), url: f.url }));
let history = loadList('nx_hist', []);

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
  return /^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/.*)?$/i.test(s);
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
function icon(name) {
  const paths = {
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
  };
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '2');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = paths[name];
  return s;
}
function relativeTime(ts) {
  const d = Date.now() - ts;
  const m = Math.floor(d / 60000), h = Math.floor(d / 3600000), day = Math.floor(d / 86400000);
  if (m < 1) return 'şimdi';
  if (m < 60) return m + ' dk';
  if (h < 24) return h + ' sa';
  return day + ' g';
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
  const enc = encodeURIComponent(target);
  if (p.includes('{url}')) return p.replace('{url}', enc);
  return (p.endsWith('=') || p.endsWith('/') ? p : p + '=') + enc;
}

function resolveInput(raw) {
  const s = raw.trim();
  if (!s) return null;
  if (looksLikeAddress(s)) {
    const url = /^https?:\/\//i.test(s) ? s : 'https://' + s;
    return isWebUrl(url) ? { url, label: hostOf(url), kind: 'site' } : null;
  }
  const eng = ENGINES[settings.engine] || ENGINES.brave;
  return { url: eng.url + encodeURIComponent(s), label: s, kind: 'search' };
}

function go(target) {
  if (!isWebUrl(target.url)) { toast('Bu adres açılamıyor', true); return; }
  if (target.kind === 'site') {
    history = history.filter(h => h.url !== target.url);
    history.unshift({ url: target.url, ts: Date.now() });
    history = history.slice(0, HISTORY_LIMIT);
    store.set('nx_hist', history);
  }
  const final = proxied(target.url);
  toast((target.kind === 'search' ? 'Aranıyor: ' : 'Açılıyor: ') + target.label);
  if (settings.newTab) {
    const w = window.open(final, '_blank');
    if (w) w.opener = null;
    else location.href = final; // açılır pencere engellendiyse aynı sekmede aç
  } else {
    location.href = final;
  }
}

/* Ctrl/Cmd+K: arama kutusuna odaklan (başka sayfadaysan ana sayfaya dön) */
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    const q = document.getElementById('q');
    if (q) { q.focus(); q.select(); } else location.href = '/?odak=1';
  }
});

/* ═════════ ANA SAYFA ═════════ */
function initHome() {
  const form = document.getElementById('search');
  const q = document.getElementById('q');
  const target = document.getElementById('route-target');
  const mode = document.getElementById('mode');
  const engineName = (ENGINES[settings.engine] || ENGINES.brave).name;

  function updateRoute() {
    const r = resolveInput(q.value);
    let label = 'hedef site';
    if (r) label = r.kind === 'search' ? 'arama' : r.label;
    target.textContent = label.length > 22 ? label.slice(0, 21) + '…' : label;
    mode.textContent = !r ? 'adres ya da arama' : r.kind === 'search' ? engineName + ' ile ara' : 'siteye git';
  }

  function sendPacket() {
    if (document.documentElement.classList.contains('calm') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const path = document.getElementById('route-path');
    const dot = document.getElementById('packet');
    const len = path.getTotalLength();
    const start = performance.now(), dur = 900;
    dot.style.opacity = '1';
    (function step(now) {
      const t = Math.min(1, (now - start) / dur);
      const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const p = path.getPointAtLength(e * len);
      dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y);
      if (t < 1) requestAnimationFrame(step); else dot.style.opacity = '0';
    })(start);
  }

  q.addEventListener('input', updateRoute);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const r = resolveInput(q.value);
    if (!r) { toast('Bir adres ya da aranacak bir şey yaz', true); q.focus(); return; }
    sendPacket();
    go(r);
    renderHistory();
  });
  updateRoute();
  if (new URLSearchParams(location.search).has('odak')) q.focus();

  /* Kısayollar */
  const favList = document.getElementById('favs');
  function renderFavs() {
    document.getElementById('fav-count').textContent = favs.length;
    favList.replaceChildren();
    if (!favs.length) {
      favList.append(el('li', { class: 'empty', text: 'Kısayol yok. Sık açtığın bir siteyi aşağıdan ekle.' }));
      return;
    }
    favs.forEach((f, i) => {
      const main = el('button', { class: 'row-main', type: 'button', 'data-i': i, title: f.url },
        el('span', { class: 'mono-badge', 'aria-hidden': 'true', text: (f.name.trim()[0] || '?').toUpperCase() }),
        el('span', {}, el('span', { class: 'row-name', text: f.name }), el('span', { class: 'row-host', text: hostOf(f.url) })));
      const del = el('button', { class: 'row-del', type: 'button', 'data-del': i, 'aria-label': f.name + ' kısayolunu kaldır' }, icon('x'));
      favList.append(el('li', { class: 'row' }, main, del));
    });
  }
  favList.addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      const [gone] = favs.splice(+del.dataset.del, 1);
      store.set('nx_favs', favs); renderFavs();
      toast(gone.name + ' kaldırıldı');
      return;
    }
    const b = e.target.closest('[data-i]');
    if (b) { const f = favs[+b.dataset.i]; go({ url: f.url, label: hostOf(f.url), kind: 'site' }); renderHistory(); }
  });

  /* Kısayol ekleme penceresi */
  const dlg = document.getElementById('fav-dialog');
  const fName = document.getElementById('fav-name');
  const fUrl = document.getElementById('fav-url');
  const fErr = document.getElementById('fav-err');
  document.getElementById('add-fav').addEventListener('click', () => {
    fName.value = ''; fUrl.value = ''; fErr.textContent = '';
    dlg.showModal(); fName.focus();
  });
  document.getElementById('fav-cancel').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  document.getElementById('fav-form').addEventListener('submit', e => {
    e.preventDefault();
    const name = fName.value.trim();
    let url = fUrl.value.trim();
    if (!name) { fErr.textContent = 'Bir ad yaz.'; fName.focus(); return; }
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    if (!url || !looksLikeAddress(url) || !isWebUrl(url)) { fErr.textContent = 'Geçerli bir site adresi yaz (ör. wikipedia.org).'; fUrl.focus(); return; }
    if (favs.some(f => f.url === url)) { fErr.textContent = 'Bu site zaten kısayollarda.'; return; }
    favs.push({ name: name.slice(0, 40), url });
    store.set('nx_favs', favs); renderFavs(); dlg.close();
    toast(name + ' eklendi');
  });

  /* Geçmiş */
  const histList = document.getElementById('hist');
  function renderHistory() {
    document.getElementById('hist-count').textContent = history.length;
    document.getElementById('clear-hist').hidden = !history.length;
    histList.replaceChildren();
    if (!history.length) {
      histList.append(el('li', { class: 'empty', text: 'Henüz bir site açmadın. Açtıkların burada, yalnızca bu tarayıcıda listelenir.' }));
      return;
    }
    history.forEach((h, i) => {
      histList.append(el('li', {},
        el('button', { class: 'h-go', type: 'button', 'data-i': i, title: h.url, text: h.url.replace(/^https?:\/\//, '') }),
        el('time', { datetime: new Date(h.ts).toISOString(), text: relativeTime(h.ts) }),
        el('button', { class: 'row-del', type: 'button', 'data-del': i, 'aria-label': 'Geçmişten sil' }, icon('x'))));
    });
  }
  histList.addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) { history.splice(+del.dataset.del, 1); store.set('nx_hist', history); renderHistory(); return; }
    const b = e.target.closest('[data-i]');
    if (b) { const h = history[+b.dataset.i]; go({ url: h.url, label: hostOf(h.url), kind: 'site' }); renderHistory(); }
  });
  document.getElementById('clear-hist').addEventListener('click', () => {
    history = []; store.set('nx_hist', history); renderHistory(); toast('Geçmiş temizlendi');
  });

  renderFavs();
  renderHistory();
  document.documentElement.classList.add('anim');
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
    if (!ok) { proxyErr.textContent = 'https:// ile başlayan geçerli bir adres yaz.'; proxyIn.focus(); return; }
    proxyErr.textContent = '';
    settings.proxyUrl = v;
    if (saveSettings()) toast('Aktarıcı kaydedildi');
  });
  document.getElementById('proxy-reset').addEventListener('click', () => {
    settings.proxyUrl = DEFAULT_PROXY; proxyIn.value = DEFAULT_PROXY; proxyErr.textContent = '';
    if (saveSettings()) toast('Varsayılan aktarıcıya dönüldü');
  });

  const engine = document.getElementById('engine');
  engine.value = settings.engine;
  engine.addEventListener('change', () => {
    settings.engine = engine.value;
    if (saveSettings()) toast('Arama motoru: ' + ENGINES[engine.value].name);
  });

  document.querySelectorAll('input[name="theme"]').forEach(r => {
    r.checked = r.value === (settings.theme || 'dark');
    r.addEventListener('change', () => { settings.theme = r.value; saveSettings(); applyPrefs(); });
  });

  const newTab = document.getElementById('newtab');
  newTab.checked = settings.newTab !== false;
  newTab.addEventListener('change', () => { settings.newTab = newTab.checked; saveSettings(); });

  const motion = document.getElementById('motion');
  motion.checked = settings.animation !== false;
  motion.addEventListener('change', () => { settings.animation = motion.checked; saveSettings(); applyPrefs(); });

  const counts = () => {
    document.getElementById('data-counts').textContent =
      favs.length + ' kısayol, ' + history.length + ' geçmiş kaydı bu tarayıcıda saklı.';
  };
  counts();
  document.getElementById('wipe-hist').addEventListener('click', () => {
    history = []; store.set('nx_hist', history); counts(); toast('Geçmiş temizlendi');
  });
  document.getElementById('reset-favs').addEventListener('click', () => {
    favs = DEFAULT_FAVS.slice(); store.set('nx_favs', favs); counts(); toast('Kısayollar varsayılana döndü');
  });
  document.getElementById('wipe-all').addEventListener('click', () => {
    if (!confirm('Kısayollar, geçmiş ve ayarlar bu tarayıcıdan silinecek. Devam edilsin mi?')) return;
    ['nx_favs', 'nx_hist', 'nx_settings'].forEach(k => store.remove(k));
    favs = DEFAULT_FAVS.slice(); history = []; settings = Object.assign({}, DEFAULT_SETTINGS);
    applyPrefs();
    proxyIn.value = DEFAULT_PROXY; engine.value = settings.engine; newTab.checked = true; motion.checked = true;
    document.querySelectorAll('input[name="theme"]').forEach(r => { r.checked = r.value === 'dark'; });
    counts(); toast('Tüm veriler silindi');
  });
}

/* ── Başlat ── */
applyPrefs();
const page = document.body.dataset.page;
if (page === 'home') initHome();
if (page === 'settings') initSettings();
