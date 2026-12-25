import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Script } from 'node:vm';

const source = await readFile(new URL('../site/assets/app.js', import.meta.url), 'utf8');
// Evaluate the unchanged browser script, then return its helpers to this test only.
const app = new Script(source + '\n;({ bareHost, hostOf, looksLikeAddress, isWebUrl, brandOf, loadList, loadSearches })',
  { filename: 'site/assets/app.js' });

function loadApp(getItem = () => null) {
  // An empty page has no search form and no relay status widget. Nothing is fetched.
  return app.runInNewContext({
    URL, localStorage: { getItem },
    document: {
      documentElement: { lang: 'en', dataset: {}, classList: { toggle() {} } },
      body: { dataset: {} }, getElementById: () => null, querySelector: () => null,
      querySelectorAll: () => [], addEventListener() {},
    },
    matchMedia: () => ({ matches: false }), addEventListener() {},
  });
}

test('isWebUrl accepts HTTP(S) URLs, not other schemes or malformed input', () => {
  const { isWebUrl } = loadApp();
  for (const url of ['http://example.org', 'HTTPS://example.org:8443/a?q=b#c']) {
    assert.equal(isWebUrl(url), true, url);
  }
  for (const url of ['javascript:void(0)', 'data:text/plain,hello', 'ftp://example.org', 'https://', '/path', '']) {
    assert.equal(isWebUrl(url), false, url);
  }
});

test('host helpers drop www and ports but handle invalid input differently', () => {
  const { bareHost, hostOf } = loadApp();
  for (const [url, host] of [
    ['https://WWW.Example.org:8443/path', 'example.org'],
    ['http://docs.www.example.org', 'docs.www.example.org'],
  ]) {
    assert.equal(bareHost(url), host);
    assert.equal(hostOf(url), host);
  }
  assert.equal(bareHost('not a URL'), '');
  assert.equal(hostOf('not a URL'), 'not a URL');
});

test('looksLikeAddress distinguishes typed addresses from search terms', () => {
  const { looksLikeAddress } = loadApp();
  for (const input of ['HTTPS://internal/path', 'docs.example.org:8080/a', 'localhost:3000', '127.0.0.1?q=x']) {
    assert.equal(looksLikeAddress(input), true, input);
  }
  for (const input of ['hello', 'two words', 'https://example.org/a b', '/relative', '']) {
    assert.equal(looksLikeAddress(input), false, input);
  }
});

test('brandOf recognizes exact and subdomain matches, not similar hostnames', () => {
  const { brandOf } = loadApp();
  for (const url of ['https://github.com', 'https://WWW.GITHUB.COM/a', 'https://docs.github.com']) {
    assert.deepEqual(Array.from(brandOf(url)), ['github', '#181717']);
  }
  for (const url of ['https://notgithub.com', 'https://github.com.example.org', 'not a URL']) {
    assert.equal(brandOf(url), null, url);
  }
});

test('stored lists keep only web links; searches keep non-blank query records', () => {
  const links = [{ name: 'a', url: 'http://example.org' }, { url: 'https://example.net' }];
  const queries = [{ q: 'hello' }, { q: '  two words  ', ts: 5 }];
  const rows = new Map([
    ['links', JSON.stringify([links[0], null, {}, { url: 42 }, { url: 'ftp://example.org' },
      { url: '/relative' }, links[1]])],
    ['nx_searches', JSON.stringify([queries[0], null, {}, { q: 42 }, { q: '  ' }, queries[1]])],
  ]);
  const { loadList, loadSearches } = loadApp(key => rows.get(key) ?? null);
  // Clone from the VM realm for strict comparison with the original records.
  assert.deepEqual(structuredClone(loadList('links', [])), links);
  assert.deepEqual(structuredClone(loadSearches()), queries);
});

test('missing, corrupt, non-list or inaccessible storage falls back without throwing', () => {
  const fallback = [{ url: 'https://example.org' }];
  for (const getItem of [() => null, () => '{', () => '{}', () => { throw Error('storage blocked'); }]) {
    const { loadList, loadSearches } = loadApp(getItem);
    assert.deepEqual(structuredClone(loadList('links', fallback)), fallback);
    assert.deepEqual(structuredClone(loadSearches()), []);
  }
});
