# NexSearch

Siteleri ve aramaları bir web aktarıcısı (proxy) üzerinden açan statik arayüz.

- `pages/` sayfa gövdeleri (üstte meta, `---` sonrası HTML)
- `tools/build.py` sayfaları ortak üst/alt bölümle `site/` içine yazar
- `tools/serve.py` yerel önizleme (Vercel cleanUrls gibi), varsayılan port 8765
- `site/` yayınlanan klasör (`vercel deploy --prod` buradan)
