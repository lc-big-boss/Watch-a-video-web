const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const code = fs.readFileSync(path.join(__dirname, '../site/assets/viewer-catalog.js'), 'utf8');
const createViewerCatalog = vm.runInNewContext(code + '\ncreateViewerCatalog');

test('deduplicates details and discards old responses after a purchase', async () => {
  const requests = [];
  const cache = createViewerCatalog((url) => new Promise((resolve, reject) => requests.push({ url, resolve, reject })));
  const old = cache.show('series');
  const duplicate = cache.show('series');
  assert.equal(requests.length, 1);
  cache.invalidate();
  const fresh = cache.show('series');
  requests[1].resolve({ show: { unlocked: true } });
  requests[0].resolve({ show: { unlocked: false } });
  for (const result of await Promise.all([old, duplicate, fresh, cache.show('series')]))
    assert.equal(result.unlocked, true);
  assert.equal(requests.length, 2);
  const access = cache.access();
  requests[2].resolve({ unlocked: ['series'], episodes: { 'series': [3] } });
  await access;
  assert.equal(cache.pass('series'), true);
  assert.equal(cache.singles('series')[0], 3);
  assert.equal(cache.singles('constructor').length, 0);
  cache.invalidate();
  assert.equal(cache.pass('series'), false);
  assert.equal(cache.singles('series').length, 0);
});

test('a failed request can be retried', async () => {
  let attempts = 0;
  const cache = createViewerCatalog(async () => {
    if (++attempts === 1) throw new Error('offline');
    return { show: { id: 'second' } };
  });
  await assert.rejects(cache.show('second'));
  assert.equal((await cache.show('second')).id, 'second');
  assert.equal(attempts, 2);
});

test('a playback retry refreshes running details and keeps the newer access result', async () => {
  const requests = [];
  const cache = createViewerCatalog((url, payload, signal) =>
    new Promise((resolve) => requests.push({url, signal, resolve})));
  const before = cache.show('series');
  const controller = new AbortController();
  const retry = cache.show('series', {fresh: true, signal: controller.signal});
  assert.equal(requests.length, 2);
  assert.equal(requests[1].signal, controller.signal);
  requests[1].resolve({show: {unlocked: false}});
  requests[0].resolve({show: {unlocked: true}});
  for (const result of await Promise.all([retry, before, cache.show('series')]))
    assert.equal(result.unlocked, false);
  assert.equal(requests.length, 2);
});

test('switching episodes does not join an aborted playback retry', async () => {
  let requests = 0;
  const cache = createViewerCatalog((url, payload, signal) => {
    requests++;
    if (!signal) return Promise.resolve({show: {id: 'series'}});
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  });
  const controller = new AbortController();
  const stopped = assert.rejects(cache.show('series', {fresh: true, signal: controller.signal}), /aborted/);
  controller.abort();
  assert.equal((await cache.show('series')).id, 'series');
  await stopped;
  assert.equal(requests, 2);
});

test('only an actual 404 selects the private legacy catalog and checkout refreshes it once', async () => {
  const calls = [];
  let paid = false;
  const catalog = createViewerCatalog(async (path) => {
    calls.push(path);
    if (path === '/api/catalog/summaries') throw Object.assign(new Error(), { status: 404 });
    assert.equal(path, '/api/catalog');
    return { payment_mode: 'demo', shows: [{
      id: 'series', unlocked: false, unlocked_episodes: paid ? [9] : [],
      episodes: [
        { number: 4, kind: 'video', free: true, url: '/free' },
        { number: 9, kind: 'video', free: false, locked: !paid, url: paid ? '/paid' : null },
      ],
    }] };
  });
  const summary = await catalog.summaries();
  assert.equal(summary.shows[0].episode_count, 2);
  assert.equal(summary.shows[0].preview_number, 4);
  assert.equal(summary.shows[0].episodes, undefined);
  assert.equal((await catalog.show('series')).episodes[1].url, null);
  assert.equal((await catalog.access()).episodes.series.length, 0);
  assert.deepEqual(calls, ['/api/catalog/summaries', '/api/catalog']);
  paid = true;
  catalog.invalidate();
  await Promise.all([catalog.access(), catalog.show('series')]);
  assert.equal(catalog.singles('series')[0], 9);
  assert.equal((await catalog.show('series')).episodes[1].url, '/paid');
  assert.equal(calls.length, 3);
  await assert.rejects(catalog.show('missing'), { code: 'not_found' });
  const modern = createViewerCatalog(async (path) => {
    assert.equal(path, '/api/catalog/summaries');
    return { shows: [] };
  });
  assert.equal((await modern.summaries()).shows.length, 0);
  for (const status of [undefined, 403, 500]) {
    const unavailable = createViewerCatalog(async (path) => {
      assert.equal(path, '/api/catalog/summaries');
      throw Object.assign(new Error(), { status });
    });
    await assert.rejects(unavailable.summaries());
  }
});
