const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const site = path.resolve(__dirname, '../site');
const origin = 'http://localhost:29010';
const series = {
  id: 'alpha', title: 'Recovery Test', genre: 'Drama', source_mode: 'owned',
  episode_count: 2, total_episodes: 2, first_episode_number: 1, first_video_number: 1,
  preview_number: 1, episode_ranges: [[1, 2]], poster: '/assets/hero.webp',
  price_cents: 499, price_points: 500, episode_price_points: 25, currency: 'USD',
};
const types = {'.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'};

async function fixture(t, handler) {
  const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL ||
    (process.platform === 'win32' ? 'msedge' : undefined)});
  t.after(() => browser.close());
  const context = await browser.newContext({locale: 'en-US', viewport: {width: 390, height: 844}, hasTouch: true});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (await handler(route, url)) return;
    if (url.pathname === '/') return route.fulfill({path: path.join(site, 'index.html')});
    if (url.pathname === '/api/catalog/summaries') return route.fulfill({json: {
      shows: [series], categories: [], payment_mode: 'demo', meta_mode: 'off',
    }});
    if (url.pathname === '/api/viewer/access') return route.fulfill({json: {unlocked: [], episodes: {}}});
    if (url.pathname === '/api/viewer/account') return route.fulfill({json: {email: 'example@example.test'}});
    if (url.pathname.endsWith('/engagement')) return route.fulfill({json: {liked: false, like_count: 0, comment_count: 0, comments: []}});
    if (url.pathname.startsWith('/assets/')) return route.fulfill({body: await fs.readFile(path.join(site, url.pathname)),
      contentType: types[path.extname(url.pathname)]});
    return route.fulfill({status: 404, json: {error: 'Not found'}});
  });
  return {page, context, errors};
}

function details(extraEpisode) {
  return {show: {...series, local_unlock_available: true, episodes: [
    {number: 1, kind: 'video', free: true, locked: false, url: '/test-video.webm',
      source_url: 'https://source.example.test/watch/1'},
    {number: 2, kind: 'video', free: false, locked: true, url: null, ...extraEpisode},
  ]}};
}

test('Meta measurement is enabled by default without a landing, settings or checkout switch', async (t) => {
  const touches = [];
  const orders = [];
  const orderId = 'paid-membership';
  const eventId = 'purchase_paid-membership';
  const link = 'abcdefghijklmnopqrstuv01';
  const {page, errors} = await fixture(t, async (route, url) => {
    if (url.pathname === '/api/catalog/summaries') {
      await route.fulfill({json: {shows: [series], categories: [], payment_mode: 'demo',
        meta_mode: 'live', pixel_id: '123456789'}});
    } else if (url.pathname === '/api/promotion/touch') {
      touches.push(route.request().postDataJSON());
      await route.fulfill({json: {recorded: true}});
    } else if (url.pathname === '/api/membership') {
      await route.fulfill({json: {plans: [{id:'week', title:'Weekly plan', amount_cents:499, currency:'USD'}]}});
    } else if (url.pathname === '/api/orders' && route.request().method() === 'POST') {
      const order = route.request().postDataJSON();
      orders.push(order);
      await route.fulfill({json: {payment_mode:'demo', order: {
        id:orderId, type:'membership', status:'paid', pixel_enabled:true, event_id:eventId,
        consent:order.consent, amount_cents:499, currency:'USD',
      }}});
    } else return false;
    return true;
  });
  let pixelLoads = 0;
  await page.route('https://connect.facebook.net/en_US/fbevents.js', (route) => {
    pixelLoads++;
    return route.fulfill({contentType:'text/javascript', body:'// Local Pixel stub.'});
  });
  await page.goto(origin + '/?link=' + link + '&fbclid=test-click#/library/settings');
  await page.getByRole('heading', {name:'Settings'}).waitFor();
  await page.waitForFunction(() => window.fbq?.queue.some((entry) => entry[1] === 'PageView'));
  assert.deepEqual(await page.locator('dialog[open], [data-action="privacy"], #ad-consent')
    .evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), []);
  await page.goto(origin + '/#/library/membership');
  await page.getByRole('button', {name:/Weekly plan/}).click();
  assert.equal(await page.locator('dialog input[type="checkbox"]').count(), 0);
  await page.getByRole('button', {name:'Confirm demo payment'}).click();
  await page.waitForFunction((id) => window.fbq?.queue.some((entry) =>
    entry[1] === 'Purchase' && entry[3]?.eventID === id), eventId);
  assert.equal(pixelLoads, 1);
  assert.deepEqual(touches.map(({stage, consent}) => [stage, consent]), [['visit', true], ['checkout', true]]);
  assert.equal(touches[0].link, link);
  assert.equal(orders[0].consent, true);
  assert.equal(orders[0].attribution.fbclid, 'test-click');

  await page.evaluate(() => localStorage.setItem('lumareel.v1.ad-consent', 'false'));
  await page.goto(origin + '/?link=' + link + '#/library/membership');
  await page.getByRole('button', {name:/Weekly plan/}).click();
  await page.getByRole('button', {name:'Confirm demo payment'}).click();
  await page.getByText('Membership is ready', {exact:true}).waitFor();
  assert.equal(orders[1].consent, false);
  assert.deepEqual(orders[1].attribution, {});
  assert.equal(touches.length, 2);
  assert.equal(pixelLoads, 1);
  assert.deepEqual(errors, []);
});

test('payment return keeps one order through pending, cancellation and failed checks', async (t) => {
  const orders = {
    'late-order': {type: 'topup', status: 'pending'},
    'cancel-order': {type: 'membership', status: 'pending'},
    'failed-order': {type: 'show', show_id: 'alpha', episode_number: 2, status: 'cancelled'},
  };
  const orderView = (id) => ({id, amount_cents: 499, currency: 'USD', provider: 'demo', show_title: 'Recovery Test',
    created_at: '2026-12-08T05:01:00Z', ...orders[id]});
  const reads = new Map();
  let mutations = 0;
  const {page, errors} = await fixture(t, async (route, url) => {
    if (url.pathname === '/api/catalog/shows/alpha') {
      await route.fulfill({json: details()});
    } else if (url.pathname === '/api/orders' && route.request().method() === 'GET') {
      await route.fulfill({json: {orders: Object.keys(orders).map(orderView)}});
    } else if (url.pathname.startsWith('/api/orders/')) {
      const id = url.pathname.split('/').pop();
      reads.set(id, 1 + (reads.get(id) || 0));
      if (id === 'failed-order' && reads.get(id) === 1) await route.fulfill({status: 503, json: {error:'temporary'}});
      else await route.fulfill({json: {order: orderView(id)}});
    } else if (url.pathname === '/api/demo/pay' || url.pathname === '/api/orders') {
      mutations++;
      await route.fulfill({status: 409, json: {error: 'Unexpected payment mutation'}});
    } else return false;
    return true;
  });
  await page.addInitScript(() => localStorage.setItem('lumareel.v1.payment-origins', JSON.stringify({
    'late-order': {id:'alpha', number:2},
  })));
  await page.goto(origin + '/?order=late-order');
  await page.getByRole('heading', {name:'Payment pending'}).waitFor();
  assert.equal(await page.locator('.pay-reference dd').first().textContent(), 'late-order');
  assert.equal(await page.getByRole('button', {name:'Checking payment…'}).isDisabled(), true);
  orders['late-order'].status = 'paid';
  await page.waitForURL('**/#/watch/alpha/2');
  await page.getByRole('heading', {name:'Unlock episode 2'}).waitFor();
  assert.ok(reads.get('late-order') >= 2);

  await page.goto(origin + '/?order=cancel-order&cancelled=1');
  await page.getByRole('heading', {name:'Checkout closed'}).waitFor();
  assert.equal(reads.get('cancel-order'), 1);
  await page.getByRole('button', {name:'My orders'}).click();
  await page.waitForURL('**/#/library/orders');
  const pending = page.locator('[data-order="cancel-order"]');
  await pending.locator('..').locator('summary').click();
  await pending.click();
  await page.getByRole('heading', {name:'Payment pending'}).waitFor();
  assert.equal(await page.locator('.pay-reference dd').first().textContent(), 'cancel-order');

  await page.goto(origin + '/?order=failed-order');
  await page.getByRole('heading', {name:'Could not check payment'}).waitFor();
  assert.equal(await page.locator('.pay-reference dd').first().textContent(), 'failed-order');
  await page.getByRole('button', {name:'Check payment status'}).click();
  await page.getByRole('heading', {name:'Payment not completed'}).waitFor();
  assert.equal(mutations, 0);
  assert.deepEqual(errors, []);
});

test('player recovers the same episode and position and checks access again after a media failure', async (t) => {
  const clip = await fs.readFile(path.join(__dirname, 'fixtures/playback-recovery.webm'));
  let catalogReads = 0;
  let restrictSecond = false;
  let mediaFailures = 0;
  let holdCatalogReply;
  const {page, context, errors} = await fixture(t, async (route, url) => {
    if (url.pathname === '/api/catalog/shows/alpha') {
      catalogReads++;
      const held = holdCatalogReply;
      holdCatalogReply = null;
      if (held) await held;
      try {
        await route.fulfill({json: details(restrictSecond ? {} : {locked: false, url: '/test-video.webm'})});
      } catch (error) {
        if (!held) throw error;
      }
    } else if (url.pathname === '/test-video.webm') {
      const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || '');
      const start = range ? Number(range[1]) : 0;
      const end = range && range[2] ? Math.min(Number(range[2]), clip.length - 1) : clip.length - 1;
      const headers = {'content-type': 'video/webm', 'accept-ranges': 'bytes'};
      if (range) headers['content-range'] = `bytes ${start}-${end}/${clip.length}`;
      await route.fulfill({status: range ? 206 : 200, headers, body: clip.subarray(start, end + 1)});
    } else if (url.pathname === '/failed-video.webm') {
      mediaFailures++;
      await route.abort('connectionreset');
    } else return false;
    return true;
  });
  await page.goto(origin + '/#/watch/alpha/1');
  const video = page.locator('.is-current video');
  await page.waitForFunction(() => {
    const player = document.querySelector('.is-current video');
    return player && !player.paused && player.currentTime > 0;
  });
  await context.setOffline(true);
  await page.getByText('Network disconnected. Playback can resume when you reconnect.', {exact: true}).waitFor();
  await context.setOffline(false);
  await page.locator('.reel-recovery').waitFor({state: 'hidden'});
  assert.match(page.url(), /#\/watch\/alpha\/1$/);

  await video.evaluate((node) => { node.currentTime = 6; });
  await page.waitForFunction(() => document.querySelector('.is-current video').currentTime >= 6.05);
  await video.evaluate((node) => { node.src = '/failed-video.webm'; });
  await page.getByText('Video could not play. Retry from this point.', {exact: true}).waitFor();
  assert.equal(await page.locator('.reel-recovery a').count(), 0);
  await page.locator('.reel-recovery button').click();
  await page.waitForFunction(() => {
    const player = document.querySelector('.is-current video');
    return !player.error && !player.paused && player.currentTime >= 5.9 && player.currentTime < 10;
  });
  assert.match(page.url(), /#\/watch\/alpha\/1$/);
  assert.equal(catalogReads, 2);

  let releaseCatalogReply;
  holdCatalogReply = new Promise((resolve) => { releaseCatalogReply = resolve; });
  await video.evaluate((node) => { node.src = '/failed-video.webm'; });
  await page.getByText('Video could not play. Retry from this point.', {exact: true}).waitFor();
  try {
    const pending = page.waitForRequest('**/api/catalog/shows/alpha');
    await page.locator('.reel-recovery button').click();
    await pending;
    await page.goto(origin + '/#/watch/alpha/2');
    await page.locator('.is-current[data-episode="2"] video').waitFor();
  } finally {
    releaseCatalogReply();
  }
  await page.locator('.is-current[data-episode="2"] video').evaluate((node) => { node.src = '/failed-video.webm'; });
  await page.getByText('Video could not play. Retry from this point.', {exact: true}).waitFor();
  restrictSecond = true;
  await page.locator('.reel-recovery button').click();
  await page.getByRole('heading', {name: 'Unlock episode 2'}).waitFor();
  assert.equal(await video.count(), 0);
  assert.equal(mediaFailures, 3);
  assert.deepEqual(errors, []);
});
