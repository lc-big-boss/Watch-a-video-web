// Run with Node, Playwright and Chromium: node --test tests/viewer-discovery.browser.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const site = path.resolve(__dirname, '../site');
const origin = 'http://localhost:29009';
const categories = [
  { id: 'custom', labels: { en: 'Noir', 'zh-CN': '黑色电影', es: 'Cine negro' } },
  { id: 'family', labels: { en: 'Family', 'zh-CN': '家庭', es: 'Familia' } },
];
const shows = ['alpha', 'beta', 'gamma'].map((id, index) => ({
  id, title: id.toUpperCase(), poster: '/assets/hero.webp', genre: 'Family', tags: ['Drama'],
  title_zh: index === 0 ? '甲剧' : '',
  category_ids: index === 0 ? ['custom', 'family'] : index === 1 ? ['family'] : [],
  episode_count: 2, episode_ranges: [[1, 2]], first_episode_number: 1, first_video_number: 1,
  preview_number: 1, source_mode: 'owned', total_episodes: 2,
}));
async function fixture(browser, options, legacy = false) {
  const page = await browser.newPage(options);
  const failures = [];
  page.on('pageerror', (err) => failures.push(err.message));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/catalog/summaries') {
      const metadata = legacy ? { shows: shows.map(({category_ids, ...show}) => show) } : { shows, categories };
      return route.fulfill({ json: { ...metadata, payment_mode: 'demo', meta_mode: 'off' } });
    }
    if (url.pathname.startsWith('/api/catalog/shows/')) {
      const id = url.pathname.split('/').pop();
      return route.fulfill({ json: { show: {
        ...shows.find((s) => s.id === id),
        episodes: [1, 2].map((number) => ({number, kind:'external', free:true, locked:false, url: origin + '/example'}))
      } } });
    }
    if (url.pathname.endsWith('/engagement'))
      return route.fulfill({json: {liked:false, like_count:0, comment_count:0, comments:[]}});
    if (url.pathname === '/api/viewer/access') return route.fulfill({json: {unlocked:[], episodes:{}}});
    if (url.pathname === '/') return route.fulfill({path: path.join(site, 'index.html')});
    if (url.pathname.startsWith('/assets/')) return route.fulfill({body: await fs.readFile(path.join(site, url.pathname)), contentType: {
      '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
    }[path.extname(url.pathname)]});
    return route.fulfill({status:404, body:''});
  });
  return {page, failures};
}

test('discovery language, categories and navigation on desktop and mobile', async (t) => {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
  });
  t.after(() => browser.close());
  const {page, failures} = await fixture(browser, {locale:'zh-CN', viewport:{width:1140,height:800}});
  await page.goto(origin);
  await page.getByRole('heading', {name:'必看推荐'}).waitFor();
  assert.deepEqual(await page.evaluate(() => [
    originalLink('/admin#operators', '管理后台'),
    originalLink('/%61dmin.html', '管理后台'),
    originalLink('/api/admin/dashboard', '管理后台'),
    Boolean(originalLink('https://source.example.test/watch/1', '原片')),
  ]), ['', '', '', true]);
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
  await page.getByRole('button', {name:'黑色电影', exact:true}).click();
  assert.deepEqual(await page.locator('.category-results .card h3').allTextContents(), ['甲剧']);
  await page.evaluate(() => localStorage.setItem('lumareel.v1.subtitle-language', '"lang:en"'));
  await page.getByRole('combobox', {name:'界面语言'}).selectOption('es');
  await page.getByRole('heading', {name:'Cine negro'}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('lumareel.v1.subtitle-language')), '"lang:en"');
  await page.reload();
  await page.getByRole('heading', {name:'Cine negro'}).waitFor();
  await page.locator('.category-results .card-link').click();
  await page.getByRole('button', {name:'Elegir episodio'}).click();
  await page.locator('[data-reel-choose="1"]').click();
  await page.waitForURL('**/#/watch/alpha/2');
  await page.goBack();
  await page.getByRole('heading', {name:'Cine negro'}).waitFor();
  await page.getByRole('button', {name:'Buscar series'}).click();
  await page.getByRole('searchbox').fill('cine negro');
  assert.deepEqual(await page.locator('.search-results strong').allTextContents(), ['ALPHA']);
  await page.getByRole('button', {name:'Cerrar'}).click();
  for (const width of [320, 681, 850]) {
    await page.setViewportSize({width, height:780});
    assert.equal(await page.locator('.page-viewport').evaluate((el) => el.scrollWidth <= el.clientWidth), true);
  }
  assert.deepEqual(failures, []);

  const mobile = await fixture(browser, {locale:'es-MX', viewport:{width:360,height:780}, hasTouch:true}, true);
  const p = mobile.page;
  await p.goto(origin);
  await p.getByRole('heading', {name:'Series destacadas'}).waitFor();
  const featured = p.locator('.featured-poster');
  assert.equal(await featured.count(), 3);
  assert.equal(await p.locator('dialog[open]').count(), 0);
  await p.getByRole('button', {name:'Más carteles'}).click();
  await p.waitForFunction(() => document.querySelector('#featured-track').scrollLeft > 2);
  await featured.first().click();
  await p.waitForURL('**/#/watch/alpha/1');
  await p.goBack();
  await p.getByRole('heading', {name:'Series destacadas'}).waitFor();
  await p.getByRole('button', {name:'Familia', exact:true}).click();
  assert.equal(await p.locator('.category-results .card').count(), 3);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
  await p.getByRole('button',{name:'Todas',exact:true}).click();
  await p.locator('.mobile-browse-link').first().click();
  await p.getByRole('button',{name:'Familia',exact:true}).click();
  await p.getByRole('combobox',{name:'Idioma'}).selectOption('zh-CN');
  await p.getByRole('button',{name:'家庭',pressed:true}).waitFor();
  await p.getByRole('link',{name:'搜索短剧'}).click();
  await p.getByRole('searchbox').fill('alpha');
  await p.getByRole('combobox',{name:'界面语言'}).selectOption('en');
  await p.getByRole('button',{name:'Search',exact:true}).click();
  assert.deepEqual(await p.locator('.search-results strong').allTextContents(), ['ALPHA']);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(mobile.failures, []);

  const fallback = await fixture(browser, {locale:'fr-CA'});
  await fallback.page.goto(origin);
  await fallback.page.getByRole('heading', {name:'Must watch'}).waitFor();
  assert.equal(await fallback.page.locator('html').getAttribute('lang'), 'en');
  assert.deepEqual(fallback.failures, []);
});

test('Chinese discovery, search and player use supplied titles and retain original-title search', async (t) => {
  const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL ||
    (process.platform === 'win32' ? 'msedge' : undefined)});
  t.after(() => browser.close());
  const {page} = await fixture(browser, {locale:'zh-CN', viewport:{width:1140,height:800}});
  await page.goto(origin);
  await page.getByRole('heading', {name:'必看推荐'}).waitFor();
  assert.deepEqual(await page.locator('.pick-grid .card h3').allTextContents(), ['甲剧','BETA','GAMMA']);
  await page.getByRole('button',{name:'搜索短剧'}).click();
  await page.getByRole('searchbox').fill('alpha');
  const result = page.locator('.search-results .search-row');
  assert.equal(await result.locator('strong').textContent(), '甲剧');
  await result.click();
  await page.locator('.reel-series-title').waitFor();
  assert.equal(await page.locator('.reel-series-title').textContent(), '甲剧');
  await page.getByRole('button',{name:'选择集数'}).click();
  assert.equal(await page.locator('#dialog-title').textContent(), '甲剧');
});

test('rewards preserve server status and switch language without leaving an old toast', async (t) => {
  const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL ||
    (process.platform === 'win32' ? 'msedge' : undefined)});
  t.after(() => browser.close());
  const {page, failures} = await fixture(browser, {locale:'zh-CN', viewport:{width:390,height:844}});
  const wallet = {
    balance: 0, checkin_reward: 10, calendar_today: '2026-12-07', checked_in_today: false,
    checkin_dates: [], packages: [], tasks: [{id:'first-checkin', title:'First check-in', group:'starter',
      reward:10, progress:0, goal:1, claimed:false, claimable:false}],
  };
  await page.route(origin + '/api/wallet', (route) => route.fulfill({json:wallet}));
  await page.route(origin + '/api/wallet/checkin', (route) => {
    wallet.balance = 10;
    wallet.checked_in_today = true;
    wallet.checkin_dates.push(wallet.calendar_today);
    Object.assign(wallet.tasks[0], {progress:1, claimable:true});
    return route.fulfill({json:{awarded:true, wallet}});
  });
  await page.goto(origin + '/#/rewards');
  await page.getByRole('button', {name:'签到 · +10 金币', exact:true}).click();
  await page.getByText('签到金币已到账', {exact:true}).waitFor();
  await page.getByRole('combobox', {name:'界面语言'}).selectOption('es');
  await page.getByRole('heading', {name:'Registro diario'}).waitFor();
  assert.equal(await page.getByText('签到金币已到账', {exact:true}).count(), 0);
  assert.equal(await page.getByRole('button', {name:'Registrado hoy'}).isDisabled(), true);
  await page.getByRole('button', {name:'Reclamar', exact:true}).waitFor();
  await page.getByRole('combobox', {name:'Idioma'}).selectOption('en');
  await page.getByRole('heading', {name:'Daily check-in'}).waitFor();
  assert.equal(await page.getByRole('button', {name:'Collected today'}).isDisabled(), true);
  assert.deepEqual(failures, []);
});
