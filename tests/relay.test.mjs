import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { test } from 'node:test';

process.env.RELAY_SECRET = 'test-only'.repeat(4);
process.env.MAX_UPSTREAM_BYTES = '5';
const { server } = await import('../relay/relay.mjs');

test('relay checks requests and bounds decoded responses', async t => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const fetch = t.mock.method(globalThis, 'fetch', () => new Response('hello'));
  const key = process.env.RELAY_SECRET;
  const route = url => '/r?u=' + encodeURIComponent(url);
  const allowed = route('https://www.bing.com/');
  function get(path, token = key) {
    return new Promise((resolve, reject) => {
      const headers = token ? { 'x-relay-key': token } : {};
      http.get({ host: '127.0.0.1', port: server.address().port, headers, path }, res => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { text += chunk; });
        res.on('end', () => resolve([res.statusCode, text]));
        res.on('error', reject);
      }).on('error', reject);
    });
  }

  assert.deepEqual(await get('//['), [400, 'bad url']);
  assert.deepEqual(await get('/health'), [200, 'ok']);
  assert.equal((await get(allowed, ''))[0], 401);
  assert.equal((await get(allowed, 'x'.repeat(key.length)))[0], 401);
  for (const url of ['http://www.bing.com/', 'https://example.org/', 'https://www.bing.com:8443/']) {
    assert.equal((await get(route(url)))[0], 403);
  }
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(await get(allowed), [200, 'hello']);
  fetch.mock.mockImplementationOnce(() => new Response(null, { status: 204 }));
  assert.deepEqual(await get(allowed), [204, '']);
  let cancelled = false;
  fetch.mock.mockImplementationOnce(() => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(Buffer.from('123'));
      controller.enqueue(Buffer.from('456'));
    },
    cancel() { cancelled = true; },
  })));
  assert.deepEqual(await get(allowed), [502, 'upstream too large']);
  assert.equal(cancelled, true);
  assert.deepEqual(await get(allowed), [200, 'hello']);
});
