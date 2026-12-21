import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// Expose helpers only in the test copy of the worker module.
const source = await readFile(new URL('../proxy/worker.js', import.meta.url), 'utf8');
const moduleText = source + '\nexport { unwrapTracking, rewriteUrl, rewriteSrcset, rewriteCss };';
const { unwrapTracking, rewriteUrl, rewriteSrcset, rewriteCss } =
  await import('data:text/javascript;base64,' + Buffer.from(moduleText).toString('base64'));

test('unwrap search results and preserve unrelated links', () => {
  const dest = 'https://example.org/path?query=one';
  const ddg = new URL('https://duckduckgo.com/l/?uddg=' + encodeURIComponent(dest));
  const bing = new URL('https://www.bing.com/ck/a?u=a1' + Buffer.from(dest).toString('base64url'));
  for (const link of [ddg, bing]) assert.equal(unwrapTracking(link).href, dest);
  const plain = new URL('https://example.org/l/?uddg=test');
  assert.equal(unwrapTracking(plain), plain);
});

test('rewrite relative links, srcsets and stylesheets', () => {
  const base = 'https://example.org/assets/page';
  const prefix = '/p/https/example.org/assets/';
  assert.equal(rewriteUrl('a?q=1&amp;k=2#c', base), prefix + 'a?q=1&k=2#c');
  for (const raw of ['#here', 'mailto:a@example.org', 'data:text/plain,ok']) {
    assert.equal(rewriteUrl(raw, base), raw);
  }
  assert.equal(rewriteSrcset('a.png 1x, b.png 2x', base), prefix + 'a.png 1x, ' + prefix + 'b.png 2x');
  assert.equal(rewriteCss('@import "a.css";a{background:url(b.png)}', base),
    '@import "' + prefix + 'a.css";a{background:url(' + prefix + 'b.png)}');
});
