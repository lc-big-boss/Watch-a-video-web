'use strict';

const main = document.querySelector('#main-content');
const pageViewport = document.querySelector('.page-viewport');
const dialog = document.querySelector('#overlay');
const dialogBody = document.querySelector('#dialog-body');
const storagePrefix = 'lumareel.v1.';
const icons = {
  home: '<path d="m3 10 9-7 9 7v9.5a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H4.5A1.5 1.5 0 0 1 3 19.5z"/>',
  shorts: '<rect x="5.5" y="2.5" width="13" height="19" rx="3.5"/><path d="m10.5 9 4.5 3-4.5 3z" stroke-width="1.5"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21v-1a7.5 6 0 0 1 15 0v1"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.4 5.6L8 16l2.4-5.6z"/>',
  spark: '<path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3z"/>',
  gift: '<path d="M4 10h16v11H4zM3 6h18v4H3zM12 6v15"/><path d="M12 6s-5 1-5-2a2 2 0 0 1 4 0l1 2Zm0 0s5 1 5-2a2 2 0 0 0-4 0l-1 2Z"/>',
  wallet:
    '<path d="M20 9V6H6a3 3 0 0 0 0 6h15v8H6a3 3 0 0 1-3-3V9m13 5h5"/><circle cx="17" cy="16" r=".7"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.7"/><path d="m16 16 4.5 4.5"/>',
  settings:
    '<path d="M12 21s7-2.8 7-10.1V5.7L12 3 5 5.7v5.2C5 18.2 12 21 12 21Z"/><path d="m9 12 2 2 4-4"/>',
  play: '<path d="M6.5 3.8 20 12 6.5 20.2z" fill="currentColor" stroke="none"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  check: '<path d="m4.5 12 5 5 10-11"/>',
  bookmark: '<path d="M6.5 4.5h11v16l-5.5-3.7-5.5 3.7z"/>',
  reel: '<rect x="2.5" y="4.5" width="19" height="15" rx="2"/><path d="M7 5v14m10-14v14M3 10h4m-4 4h4m10-4h4m-4 4h4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  left: '<path d="m14 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  bag: '<rect x="4" y="7" width="16" height="14" rx="2"/><path d="M8 7a4 4 0 0 1 8 0"/>',
};
function icon(name) {
  return (
    '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    (icons[name] || '') +
    '</svg>'
  );
}
document.querySelectorAll('[data-icon]').forEach((el) => {
  el.innerHTML = icon(el.dataset.icon);
});
function esc(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );
}
function safeUrl(value) {
  if (!value) return '';
  try {
    const u = new URL(value, location.origin);
    if (['https:', 'http:'].includes(u.protocol) && !u.username && !u.password) return u.href;
  } catch {}
  return '';
}
function read(key, fallback, session = false) {
  try {
    return JSON.parse((session ? sessionStorage : localStorage).getItem(storagePrefix + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value, session = false) {
  try {
    (session ? sessionStorage : localStorage).setItem(storagePrefix + key, JSON.stringify(value));
  } catch {}
}
function remove(key, session = false) {
  try {
    (session ? sessionStorage : localStorage).removeItem(storagePrefix + key);
  } catch {}
}
async function api(path, payload, signal) {
  const publicSummary = path === '/api/catalog/summaries';
  const options = publicSummary ? { credentials: 'omit', cache: 'no-cache' } :
    { credentials: 'same-origin', cache: 'no-store' };
  if (signal) options.signal = signal;
  if (payload !== undefined)
    Object.assign(options, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  const response = await fetch(path, options);
  let data;
  try {
    data = await response.json();
  } catch {
    throw Object.assign(new Error('The server could not be reached. Please try again.'), { status: response.status });
  }
  if (!response.ok) {
    const problem = new Error(data.error || 'The request failed. Please try again.');
    problem.status = response.status;
    problem.code = data.code;
    throw problem;
  }
  return data;
}
let catalog = { shows: [] },
  genre = '',
  toastTimer,
  currentWatch = null,
  scrollBeforeWatch = 0;
const viewerCatalog = createViewerCatalog(api);
let showsById = new Map(), categoriesById = new Map();
let routeRevision = 0;
let checkout = null,
  modalType = '',
  paymentBusy = false,
  paymentReturn = null,
  activeVideo = null,
  pageViewSent = false;
let wallet = null,
  walletError = '',
  walletBusy = false;
const saved = new Set(read('saved', []).map(String));
const progress = read('progress', {});
const landing = new URL(location.href);
const landedAt = Date.now();
const attrKeys = [
  'fbclid',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'utm_id',
  'campaign_id',
  'promotion_code', 'link',
  'adset_id',
  'ad_id',
  'placement',
  'site_source_name',
];
const heroArt = '/assets/hero.webp';
function showById(id) {
  return showsById.get(String(id));
}
function showTitle(show) {
  if (uiLanguage === 'zh-CN' && typeof show.title_zh === 'string' && show.title_zh.trim())
    return show.title_zh.trim();
  return show.title;
}
function epCount(show) {
  return show.episode_count ?? show.episodes?.length ?? 0;
}
function genreOf(show) {
  const ids = show.category_ids || showById(show.id)?.category_ids || [];
  const primary = categoriesById.get(ids[0]);
  return primary ? categoryLabel(primary) : ui('Uncategorized');
}
function categoryLabel(category) {
  const translated = uiLanguage === 'id' && Object.hasOwn(viewerCategoryLabelsId, category.id)
    ? viewerCategoryLabelsId[category.id] : '';
  return category.labels?.[uiLanguage] || translated || category.labels?.en || category.id;
}
function currentCategory(key) {
  const id = history.state?.[key];
  return catalog.categories?.some((category) => category.id === id) ? id : '';
}
function categoryButtons(active, action) {
  const options = [{ id: '', labels: { en: ui('All') } }, ...(catalog.categories || [])];
  return options.map((category) => '<button type="button" data-action="' + action +
    '" data-category="' + esc(category.id) + '" aria-pressed="' + (category.id === active) + '">' +
    esc(categoryLabel(category)) + '</button>').join('');
}
function inCategory(show, id) {
  return !id || Boolean(show.category_ids?.includes(id));
}
function filteredGrid(shows) {
  return shows.length ? gridMarkup(shows) : '<p role="status">' + esc(ui('No series in this category yet.')) + '</p>';
}
function total(show) {
  return Number(show.total_episodes) || epCount(show);
}
function watchLink(show, number) {
  return (
    '#/watch/' +
    encodeURIComponent(show.id) +
    '/' +
    encodeURIComponent(number || show.first_episode_number || show.episodes?.[0]?.number || 1)
  );
}
function price(cents, currency, locale = 'en-US') {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: currency || 'USD' }).format(
      Number(cents) / 100,
    );
  } catch {
    return (Number(cents) / 100).toFixed(2) + ' ' + String(currency || '');
  }
}
function notify(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2300);
}
function statusMsg(msg, error = false) {
  const box = dialogBody.querySelector('[data-status]');
  if (box) {
    box.textContent = msg;
    box.classList.toggle('error-message', error);
  }
}
function modal(type, title, html) {
  if (type !== 'return') stopPaymentReturn();
  pauseReelForModal();
  modalType = type;
  dialogBody.innerHTML =
    '<div class="modal"><button class="close circle" aria-label="' + ui('Close') + '" type="button" data-action="close">' +
    icon('close') +
    '</button><h2 id="dialog-title" class="dialog-heading">' +
    esc(title) +
    '</h2>' +
    html +
    '</div>';
  if (!dialog.open) dialog.showModal();
}
function closeModal() {
  stopPaymentReturn();
  if (dialog.open) dialog.close();
}
dialog.addEventListener('click', (event) => {
  if (event.target === dialog && modalType !== 'reel-exit') {
    const r = dialog.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      closeModal();
  }
});
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  stopPaymentReturn();
  const refresh = modalType === 'checkout' && checkout?.viewerChanged;
  modalType = '';
  if (refresh) void renderRoute();
});

function artwork(show, lazy = true) {
  const src = safeUrl(show.poster || show.backdrop);
  return (
    '<span class="art-fallback" ' +
    (src ? 'hidden' : '') +
    '>' +
    esc(showTitle(show)) +
    '</span>' +
    (src
      ? '<img ' +
        (lazy ? 'loading="lazy" ' : '') +
        'decoding="async" data-art alt="" src="' +
        esc(src) +
        '">'
      : '')
  );
}
document.addEventListener(
  'error',
  (event) => {
    const el = event.target;
    if (el.matches?.('img[data-art]')) {
      el.hidden = true;
      const fallback = el.parentElement.querySelector('.art-fallback');
      if (fallback) fallback.hidden = false;
    }
    if (el.matches?.('img[data-screenart]')) el.hidden = true;
  },
  true,
);
function saveButton(show, small = false) {
  const selected = saved.has(String(show.id)),
    state = ui(selected ? 'Saved' : 'My list');
  const label = ui(selected ? 'Remove {title} from my list' : 'Save {title} to my list', { title: showTitle(show) });
  return (
    '<button type="button" class="' +
    (small ? 'card-save' : 'btn alt') +
    '" data-action="save" data-show="' +
    esc(show.id) +
    '" aria-pressed="' +
    selected +
    '" aria-label="' +
    esc(label) +
    '" title="' +
    esc(label) +
    '">' +
    icon(selected ? 'check' : small ? 'bookmark' : 'plus') +
    (small ? '' : esc(state)) +
    '</button>'
  );
}
function card(show, resume = false, preview = false) {
  const entry = progress[show.id],
    num = resume && entry?.number;
  const freeCount = show.free_count ?? 0;
  const sub = resume && entry ? ui('Continue · Episode {n}', { n: entry.number }) : genreOf(show);
  const subtitle = preview ? ui(freeCount === 1 ? '{n} free episode' : '{n} free episodes', { n: freeCount }) : sub;
  const episodeBadge = epCount(show) === total(show) ? String(total(show)) : epCount(show) + ' / ' + total(show);
  return (
    '<article class="card"><a class="card-link" href="' +
    esc(watchLink(show, (preview && show.first_free_number) || num)) +
    '"><div class="art">' +
    artwork(show) +
    '<span class="ep-count" title="' + esc(ui('{listed} episodes listed out of {total}', { listed: epCount(show), total: total(show) })) + '">' +
    icon('reel') +
    esc(ui('{n} EP', { n: episodeBadge })) +
    '</span></div><h3>' +
    esc(showTitle(show)) +
    '</h3><p>' +
    esc(subtitle) +
    '</p></a>' +
    saveButton(show, true) +
    '</article>'
  );
}
function gridMarkup(items, resume = false) {
  return '<div class="grid">' + items.map((show) => card(show, resume)).join('') + '</div>';
}
let activeShelf = 'picks';

function shelfShows(shelf) {
  const key = shelf === 'new' ? 'release_order' : 'pick_order';
  const position = (show) => Number.isInteger(show[key]) ? show[key] : Infinity;
  return [...catalog.shows].sort((a, b) => position(a) - position(b));
}

function collectionContent() {
  const shows = shelfShows(activeShelf).filter((show) => inCategory(show, genre));
  return '<div class="category-chips" role="group" aria-label="' + ui('Filter by genre') + '">' +
    categoryButtons(genre, 'genre') + '</div>' + filteredGrid(shows);
}

function openCollection(shelf) {
  activeShelf = shelf;
  genre = '';
  modal('collection', ui(shelf === 'new' ? 'New dramas' : 'Must watch'),
    '<div id="collection-results">' + collectionContent() + '</div>');
}

function empty(iconName, heading, detail) {
  return (
    '<div class="empty-state">' +
    icon(iconName) +
    '<h2>' +
    esc(ui(heading)) +
    '</h2><p>' +
    esc(ui(detail)) +
    '</p><a class="btn alt" href="#/">' + ui('Browse series') + '</a></div>'
  );
}
function shelfHeader(title, level, shelf) {
  const label = esc(ui('See all: {title}', { title: ui(title) }));
  const more = shelf ? '<button class="shelf-more" type="button" data-action="collection" data-shelf="' +
    shelf + '" aria-label="' + label + '">' + ui('See all') + ' ' + icon('right') + '</button>' +
    '<a class="shelf-more mobile-browse-link" href="#/browse" aria-label="' + label + '">' + ui('See all') + ' ' + icon('right') + '</a>' : '';
  return '<header class="shelf-heading"><h' + level + '>' + esc(ui(title)) + '</h' + level + '>' + more + '</header>';
}

function rankedShow(show) {
  return '<a class="ranked-show" href="' + esc(watchLink(show)) + '"><b>' +
    esc(String(show.source_rank).padStart(2, '0')) + '</b><span class="rank-art">' +
    artwork(show) + '</span><span class="rank-info"><strong>' + esc(showTitle(show)) +
    '</strong><small>' + esc(genreOf(show)) + '</small></span></a>';
}

function featuredShelf(shows, picks) {
  const pickIds = new Set(picks.map((show) => String(show.id)));
  const withCovers = shows.filter((show) => safeUrl(show.poster || show.backdrop));
  const candidates = [...new Map(withCovers.map((show) => [String(show.id), show])).values()];
  const priority = (show) => (show.preview_number ? 0 : 2) + (pickIds.has(String(show.id)) ? 1 : 0);
  const selected = candidates.sort((a, b) => priority(a) - priority(b)).slice(0, 8);
  if (!selected.length) return '';
  return '<section class="featured-shelf" aria-labelledby="featured-heading"><header class="shelf-heading">' +
    '<h1 id="featured-heading">' + ui('Featured dramas') + '</h1><div class="featured-controls">' +
    '<button type="button" data-featured-step="-1" aria-controls="featured-track" aria-label="' +
    esc(ui('Previous posters')) + '" disabled>' + icon('left') + '</button>' +
    '<button type="button" data-featured-step="1" aria-controls="featured-track" aria-label="' +
    esc(ui('Next posters')) + '">' + icon('right') + '</button></div></header>' +
    '<ul id="featured-track" class="featured-track" tabindex="0" aria-label="' + esc(ui('Featured dramas')) + '">' +
    selected.map((show, index) => '<li><a class="featured-poster" href="' +
      esc(watchLink(show, show.preview_number)) + '"><span class="featured-art">' + artwork(show, index > 1) +
      '</span><span class="featured-copy"><strong>' + esc(showTitle(show)) + '</strong><small>' +
      esc(genreOf(show)) + ' · ' + esc(uiEpisodes(total(show))) + '</small></span>' +
      '<span class="featured-play" aria-hidden="true">' + icon('play') + '</span></a></li>').join('') + '</ul></section>';
}

function resumeStrip() {
  const latest = Object.entries(progress)
    .filter(([id, entry]) => Number.isInteger(entry?.number) &&
      showById(id)?.episode_ranges.some(([first, last]) => first <= entry.number && entry.number <= last))
    .sort(([, a], [, b]) => b.at - a.at)[0];
  if (!latest) return '';
  const [id, entry] = latest;
  if (entry.at <= read('resume-dismissed-at', 0)) return '';
  const show = showById(id);
  const cover = safeUrl(show.poster);
  return '<aside class="resume-strip" aria-label="' + ui('Continue watching') + '"><a href="' +
    esc(watchLink(show, entry.number)) + '">' +
    (cover ? '<img alt="" width="36" height="48" src="' + esc(cover) + '">' : '') +
    '<span class="resume-copy"><strong>' + esc(showTitle(show)) + '</strong><small>' +
    esc(ui('Continue watching · Episode {n}', { n: entry.number })) + '</small></span>' + icon('play') +
    '</a><button type="button" data-action="dismiss-resume" aria-label="' + ui('Dismiss continue watching') + '">' +
    icon('close') + '</button></aside>';
}

function renderHome() {
  if (routeParts()[0] === 'browse') {
    LumaMobileHome.renderBrowse();
    return;
  }
  if (routeParts()[0] === 'search') {
    LumaMobileHome.renderSearch();
    return;
  }
  document.title = 'LumaReel — ' + ui('Short dramas');
  if (!catalog.shows.length) {
    main.innerHTML = empty('reel', 'No series available', 'Check back when new episodes have been added.');
    return;
  }
  const selected = currentCategory('homeCategory');
  const categoryBar = '<section class="home-categories"><h2>' + ui('Categories') +
    '</h2><div class="category-chips" role="group" aria-label="' + ui('Filter by genre') + '">' +
    categoryButtons(selected, 'home-category') + '</div></section>';
  if (selected) {
    const category = catalog.categories.find((item) => item.id === selected);
    main.innerHTML = '<div class="home-catalog">' + categoryBar +
      '<section class="category-results"><header class="shelf-heading"><h1>' + esc(categoryLabel(category)) +
      '</h1></header>' + filteredGrid(shelfShows('picks').filter((show) => inCategory(show, selected))) + '</section></div>' + resumeStrip();
    return;
  }
  const picks = LumaMobileHome.expandedShelf('picks', 6);
  const newShows = LumaMobileHome.expandedShelf('new', 10);
  const chart = catalog.shows.filter((show) => Number.isInteger(show.source_rank) &&
    show.source_rank > 0 && show.source_mode === 'reference_demo').sort((a,b) => a.source_rank-b.source_rank);
  const ranking = chart.length ? '<section class="home-chart" aria-label="' + ui('Popular chart') + '">' +
    shelfHeader('Popular chart', 2) + '<div class="rank-list">' + chart.map(rankedShow).join('') + '</div></section>' : '';
  const featured = featuredShelf([...newShows, ...chart, ...catalog.shows], picks);
  main.innerHTML = '<div class="home-catalog">' + featured + categoryBar + '<section id="must-watch">' + shelfHeader('Must watch', featured ? 2 : 1, 'picks') +
    '<div class="pick-grid">' + picks.map((show) => card(show)).join('') +
    '</div></section><div class="shelf-columns"><section id="new-dramas">' + shelfHeader('New dramas', 2, 'new') +
    '<div class="release-strip" tabindex="0" aria-label="' + ui('New dramas') + '">' +
    newShows.map((show) => card(show)).join('') + '</div></section>' + ranking + '</div></div>' + resumeStrip();
  LumaMobileHome.enhanceHome(picks, newShows);
}

function renderLibrary() {
  renderAccountPage(routeParts()[1] || 'profile');
}
function renderRecommendations() {
  feedFromRecommendations();
}
function walletUnavailable() {
  return (
    '<div class="benefit"><div><strong>' + ui('Wallet unavailable') + '</strong><small>' +
    esc(ui('Unable to load point balance.')) +
    '</small></div><button type="button" class="text-link" data-action="reload-wallet">' + ui('Try again') + '</button></div>'
  );
}
function ledgerMarkup() {
  if (!wallet) return walletUnavailable();
  if (!wallet.ledger.length)
    return (
      '<div class="empty-state">' +
      icon('clock') +
      '<h2>' + ui('No point activity yet') + '</h2><p>' + ui('Daily check-ins, point purchases and series unlocks will appear here.') +
      '</p><a class="btn alt" href="#/rewards">' + ui('Explore rewards') + '</a></div>'
    );
  const names = { unlock_episode:'Episode unlock', topup_bonus:'Bonus coins', support:'Wallet adjustment', topup: 'Points purchase', checkin: 'Daily check-in', unlock: 'Series unlock', gift: 'Series gift' };
  return (
    '<div class="ledger">' +
    wallet.ledger
      .map((row) => {
        const stamp = new Date(row.created_at);
        const date = Number.isNaN(stamp.getTime())
          ? ''
          : stamp.toLocaleString(uiLanguage, { dateStyle: 'medium', timeStyle: 'short' });
        const show = row.show_id && showById(row.show_id);
        return (
          '<div class="ledger-item"><div><strong>' +
          esc(ui(names[row.kind] || row.description || 'Point activity')) +
          '</strong><small>' +
          esc([show && showTitle(show), date].filter(Boolean).join(' · ')) +
          '</small></div><b class="' +
          (row.delta > 0 ? 'gain' : '') +
          '">' +
          (row.delta > 0 ? '+' : '') +
          Number(row.delta).toLocaleString(uiLanguage) +
          ' ' + ui('pts') + '</b></div>'
        );
      })
      .join('') +
    '</div>'
  );
}
function renderRewards() {
  renderAccountRewards();
}
function toggleSaved(id) {
  const show = showById(id);
  if (!show) return;
  const key = String(id);
  if (saved.has(key)) saved.delete(key);
  else saved.add(key);
  write('saved', [...saved]);
  if (routeParts()[0] === 'library') renderLibrary();
  else
    document.querySelectorAll('[data-action=save]').forEach((button) => {
      if (button.dataset.show === key) {
        const fresh = document.createElement('div');
        fresh.innerHTML = saveButton(show, button.classList.contains('card-save'));
        const replacement = fresh.firstElementChild,
          focused = document.activeElement === button;
        button.replaceWith(replacement);
        if (focused) replacement.focus({ preventScroll: true });
      }
    });
  notify(ui(saved.has(key) ? 'Added to my list' : 'Removed from my list'));
}
function routeParts() {
  try {
    return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return [];
  }
}
function stopVideo() {
  if (activeVideo) {
    updateProgress(true);
    activeVideo.pause();
    activeVideo = null;
  }
}
function rememberEpisode(show, ep, time = 0) {
  progress[show.id] = { number: ep.number, time: Math.max(0, Math.floor(time || 0)), at: Date.now() };
  write('progress', progress);
}
function updateProgress(force = false) {
  if (!activeVideo || !currentWatch || (!activeVideo.currentTime && activeVideo.paused)) return;
  if (!force && activeVideo.paused) return;
  const old = progress[currentWatch.show.id];
  if (force || !old || Date.now() - old.at > 4500)
    rememberEpisode(currentWatch.show, currentWatch.ep, activeVideo.currentTime);
}
function renderWatch(show, ep) {
  const items = show.episodes.map((episode) => ({ show, ep: episode }));
  mountReel('watch', items, Math.max(0, show.episodes.indexOf(ep)));
}
async function renderRoute(scroll = false) {
  const revision = ++routeRevision;
  const [page, id, number] = routeParts(),
    previous = currentWatch;
  if (!previous && page === 'watch') scrollBeforeWatch = pageViewport.scrollTop;
  closeReel();
  stopVideo();
  currentWatch = null;
  const activeTab = { library: 'library', rewards: 'rewards', 'for-you': 'for-you', watch: 'for-you' }[page] || 'home';
  document.querySelectorAll('[data-nav]').forEach((link) => {
    const on = link.dataset.nav === activeTab;
    link.classList.toggle('active', on);
    if (on) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  try {
    if (page === 'watch') {
      main.innerHTML = '<div class="empty-state" role="status">' + ui('Loading episodes…') + '</div>';
      const show = await viewerCatalog.show(id);
      if (revision !== routeRevision) return;
      const ep = show.episodes.find((item) => String(item.number) === String(number)) || show.episodes[0];
      if (!ep) throw new Error('No episodes available.');
      currentWatch = { show, ep };
      renderWatch(show, ep);
    } else if (['library', 'for-you', 'rewards'].includes(page)) {
      main.innerHTML = '<div class="empty-state" role="status">' + ui('Loading…') + '</div>';
      await viewerCatalog.access();
      if (revision !== routeRevision) return;
      if (page === 'library') renderLibrary();
      else if (page === 'for-you') renderRecommendations();
      else renderRewards();
    } else renderHome();
  } catch (err) {
    if (revision !== routeRevision) return;
    main.innerHTML = err.code === 'not_found' ?
      empty('reel', 'Series unavailable', 'This link may refer to a series that has been removed.') :
      '<div class="empty-state"><h2>Could not load this page</h2><p>' + esc(err.message) +
      '</p><button class="btn alt" data-action="retry-player">Try again</button></div>';
  }
  if (scroll) pageViewport.scrollTop = !page && previous ? scrollBeforeWatch : 0;
}
window.addEventListener('hashchange', (event) => {
  feedRouteEntered(event);
  if (catalog.shows.length) {
    closeModal();
    renderRoute(true);
  }
});
window.addEventListener('pagehide', () => updateProgress(true));
function searchResults(query) {
  const q = query.trim().toLowerCase();
  const matches = (catalog.categories || []).filter((category) =>
    [categoryLabel(category), ...Object.values(category.labels || {})]
      .some((label) => String(label).toLowerCase().includes(q))
  ).map((category) => category.id);
  const list = catalog.shows.filter((s) =>
    [s.title, s.original_title, s.title_zh, s.genre, ...(s.tags || [])].some((v) =>
      String(v || '')
        .toLowerCase()
        .includes(q),
    ) || s.category_ids?.some((id) => matches.includes(id)),
  );
  return list.length
    ? list
        .map(
          (s) =>
            '<a class="search-row" data-action="result" href="' +
            esc(watchLink(s)) +
            '">' +
            (safeUrl(s.poster)
              ? '<img alt="" data-art src="' + esc(safeUrl(s.poster)) + '">'
              : '<span class="thumb-missing"></span>') +
            '<span class="result-text"><strong>' +
            esc(showTitle(s)) +
            '</strong><small>' +
            esc(genreOf(s)) +
            ' · ' +
            esc(uiEpisodes(total(s))) +
            '</small></span>' +
            icon('right') +
            '</a>',
        )
        .join('')
    : '<p>' + ui('No series match your search.') + '</p>';
}
function openSearch() {
  modal(
    'search',
    ui('Search series'),
    '<label class="search-field">' +
      icon('search') +
      '<input id="search-query" type="search" placeholder="' + ui('Search by title or genre') + '" aria-label="' + ui('Title or genre') + '" autocomplete="off"></label><div class="search-results">' +
      searchResults('') +
      '</div>',
  );
  dialog.querySelector('#search-query').focus();
}
dialogBody.addEventListener('input', (event) => {
  if (event.target.id === 'search-query')
    dialog.querySelector('.search-results').innerHTML = searchResults(event.target.value);
});

function adMeasurementEnabled() {
  return read('ad-consent', true) === true;
}
function cookie(name) {
  const prefix = name + '=';
  for (const part of document.cookie.split(';')) {
    const text = part.trim();
    if (text.startsWith(prefix)) {
      try {
        return decodeURIComponent(text.slice(prefix.length));
      } catch {
        return '';
      }
    }
  }
  return '';
}
let recordedLanding = null;
let visitRequest = Promise.resolve();
const recordedStages = new Set();
function visitCampaign() {
  if (!adMeasurementEnabled()) return;
  const link = landing.searchParams.get('link') || landing.searchParams.get('promotion_code');
  if (!link || recordedLanding === link) return;
  recordedLanding = link;
  visitRequest = api('/api/promotion/touch', {consent:true, stage:'visit', link,
    legacy:!landing.searchParams.has('link'), attribution:Object.fromEntries(attrKeys.filter(k=>landing.searchParams.has(k))
      .map(k=>[k,landing.searchParams.get(k)]))}).then(result=>{
    if (!result.recorded) return;
    const clean=new URL(location.href);
    for(const key of attrKeys) clean.searchParams.delete(key);
    history.replaceState(history.state,'',clean);
  }).catch(() => { recordedLanding = null; });
}
async function campaignStage(stage) {
  if (!adMeasurementEnabled() || recordedStages.has(stage)) return;
  visitCampaign();
  await visitRequest;
  if (!adMeasurementEnabled() || recordedStages.has(stage)) return;
  recordedStages.add(stage);
  await api('/api/promotion/touch', {consent:true, stage}).catch(() => recordedStages.delete(stage));
}
function collectAttribution() {
  if (!adMeasurementEnabled()) return {};
  visitCampaign();
  const previous = read('campaign-touch', null);
  const ttl = (catalog.click_days || 7) * 86400000;
  let attr = previous && Date.now() - previous.at < ttl ? previous.fields : {};
  const input = Object.fromEntries(
    attrKeys
      .filter((key) => landing.searchParams.get(key))
      .map((key) => [key, landing.searchParams.get(key).slice(0, 500)]),
  );
  // A tagged landing starts a new touch. An untagged Stripe return retains the prior one.
  const fresh = Object.keys(input).length && landedAt >= (previous?.at || 0) && Date.now() - landedAt < ttl;
  if (fresh) {
    if (input.fbclid)
      input.fbc =
        attr.fbclid === input.fbclid && attr.fbc ? attr.fbc : 'fb.1.' + landedAt + '.' + input.fbclid;
    attr = input;
  }
  const fbc = cookie('_fbc'),
    fbp = cookie('_fbp');
  if (fbc && (!attr.fbclid || fbc.split('.').slice(3).join('.') === attr.fbclid)) attr.fbc = fbc;
  if (fbp) attr.fbp = fbp;
  if (fresh) write('campaign-touch', {at:landedAt, fields:attr});
  return attr;
}
function canonicalSource(show) {
  const url = new URL('/', location.origin);
  if (show) url.searchParams.set('show', show.id);
  return url.href;
}
let pixelReady = null;
function loadPixel() {
  if (!adMeasurementEnabled() || catalog.meta_mode !== 'live' || !catalog.pixel_id) return Promise.resolve(false);
  if (!pixelReady) {
    pixelReady = new Promise((resolve) => {
      // Standard Meta Pixel command queue.
      if (!window.fbq) {
        const fbq = function () {
          if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
          else fbq.queue.push(arguments);
        };
        fbq.push = fbq;
        fbq.loaded = true;
        fbq.version = '2.0';
        fbq.queue = [];
        window.fbq = window._fbq = fbq;
        fbq('init', catalog.pixel_id);
      }
      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://connect.facebook.net/en_US/fbevents.js';
      script.onload = () => {
        if (adMeasurementEnabled() && !pageViewSent) {
          window.fbq('track', 'PageView');
          pageViewSent = true;
        }
        resolve(true);
      };
      script.onerror = () => {
        script.remove();
        pixelReady = null;
        resolve(false);
      };
      document.head.append(script);
    });
  }
  return pixelReady;
}
async function submitBrowserPurchase(order) {
  if (!order?.pixel_enabled || order.status !== 'paid' || !order.event_id || !order.consent || !adMeasurementEnabled())
    return;
  const submitted = read('pixel-events', []);
  if (submitted.includes(order.event_id)) return;
  if (order.paid_at && Date.now() - Date.parse(order.paid_at) > 24 * 3600000) {
    remove('pixel-retry');
    return;
  }
  write('pixel-retry', order.id);
  const ready = await loadPixel();
  if (!ready || !adMeasurementEnabled() || read('pixel-events', []).includes(order.event_id)) return;
  window.fbq(
    'track',
    'Purchase',
    { value: order.amount_cents / 100, currency: order.currency },
    { eventID: order.event_id },
  );
  write('pixel-events', [...read('pixel-events', []).slice(-199), order.event_id]);
  remove('pixel-retry');
}
function canBuyEpisode(show, ep) {
  return catalog.payment_mode === 'demo' && catalog.episode_purchase_enabled === true &&
    Number.isInteger(show.episode_price_cents) && show.episode_price_cents > 0 &&
    show.local_unlock_available !== false && localPaywall(show, ep);
}
function viewerRequestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
function paintCheckoutIdentity(purchase) {
  const box = dialogBody.querySelector('[data-checkout-identity]');
  if (!box || checkout !== purchase || !dialog.open) return;
  if (!purchase.account?.available || purchase.account.email) {
    box.replaceChildren();
    return;
  }
  const email = box.querySelector('[name="email"]')?.value || '';
  const signIn = purchase.signIn;
  box.innerHTML = (signIn ? '' : '<strong>' + ui('Create an account to keep your purchases') + '</strong>') +
    viewerAuthFields(signIn) + '<button class="text-link" type="button" data-action="checkout-toggle-auth">' +
    ui(signIn ? 'Create an account instead' : 'Already have an account? Sign in') + '</button>';
  box.querySelector('[name="email"]').value = email;
}
async function loadCheckoutIdentity(purchase) {
  purchase.account = await viewerAccountStatus();
  paintCheckoutIdentity(purchase);
}
function openCheckout(pkg = null, scope = 'show') {
  if (!pkg && !currentWatch) return;
  const { show, ep } = currentWatch || {};
  if (!pkg && (!localPaywall(show, ep) || show.local_unlock_available === false)) return;
  const single = !pkg && scope === 'episode';
  const membership = scope === 'membership';
  if (single && !canBuyEpisode(show, ep)) return;
  const amount = pkg ? pkg.amount_cents : single ? show.episode_price_cents : show.price_cents;
  checkout = { show, ep, scope: pkg && !membership ? 'topup' : scope, pkg, amount, currency: (pkg || show).currency,
    requestId: pkg ? viewerRequestId() : null };
  const isDemo = catalog.payment_mode === 'demo';
  const detail = isDemo
    ? 'Demo checkout simulates a successful payment. No money is charged.'
    : 'Stripe will open a secure checkout. Your purchase is available after payment confirmation.';
  const title = membership ? ui(pkg.title) : pkg ? ui('{n} points', { n: Number(pkg.points).toLocaleString(uiLanguage) }) : showTitle(show);
  const line = membership ? ui('Watch included episodes while your membership is active. One payment, with no automatic renewal.') : pkg
    ? ui('Added to your point balance')
    : single ? 'Episode ' + ep.number + ' only' : localUnlockSummary(show);
  modal(
    'checkout',
    membership ? ui('Membership') : pkg ? ui('Get points') : single ? 'Unlock episode ' + ep.number : 'Unlock series',
    '<form method="post" data-viewer-checkout><p>' +
      ui(detail) +
      '</p><div class="pay-summary"><div><strong>' +
      esc(title) +
      '</strong><small>' +
      esc(line) +
      '</small></div><b>' +
      esc(price(amount, pkg ? pkg.currency : show.currency, pkg ? uiLanguage : 'en-US')) +
      '</b></div>' +
      '<div data-checkout-identity></div>' +
      '<div class="pay-actions"><button type="submit" class="btn main" disabled>' +
      icon('bag') +
      ui(isDemo ? 'Confirm demo payment' : 'Continue to payment') +
      '</button></div><p role="status" class="notice" data-status></p></form>',
  );
  const purchase = checkout;
  const button = dialogBody.querySelector('button[type="submit"]');
  void loadCheckoutIdentity(purchase).catch((error) => {
    if (button.isConnected) statusMsg(viewerAuthError(error), true);
  }).finally(() => { button.disabled = false; });
}
function reviewDemoOrder(purchase, order) {
  const scope = order.type || 'show';
  const isPackage = scope === 'topup' || scope === 'membership';
  const matchingProduct = isPackage ? purchase.scope === scope && purchase.pkg?.id === order.package_id :
    !purchase.pkg && purchase.show?.id === order.show_id;
  if (!Number.isInteger(order.amount_cents) || order.amount_cents < 1 ||
      !/^[A-Z]{3}$/.test(order.currency) || !['episode', 'show', 'topup', 'membership'].includes(scope) ||
      (scope === 'episode' && !Number.isInteger(order.episode_number)) ||
      !matchingProduct)
    throw new Error('The payment details could not be verified. Close checkout and try again.');
  if (scope === purchase.scope && order.amount_cents === purchase.amount && order.currency === purchase.currency &&
      (scope !== 'episode' || order.episode_number === purchase.ep.number) &&
      (scope !== 'topup' || order.points === purchase.pkg.points)) return false;

  purchase.pendingOrder = order;
  const scopeLabel = scope === 'episode' ? 'Episode ' + order.episode_number + ' only' :
    scope === 'topup' ? order.points + ' points' : scope === 'membership' ? ui('Membership') : 'Series pass';
  const amount = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: order.currency, currencyDisplay: 'code',
  }).format(order.amount_cents / 100);
  modal('checkout', 'Review updated order',
    '<p>Your order details have changed. Confirm the amount and what it unlocks.</p>' +
    '<div class="pay-summary"><div><strong>' + esc(ui(order.show_title || purchase.show?.title || scopeLabel)) +
    '</strong><small>' + esc(scopeLabel) + '</small></div><b>' + esc(amount) + '</b></div>' +
    '<div class="pay-actions"><button type="button" class="btn main" data-action="submit-pay">' +
    'Confirm demo payment · ' + esc(amount) + '</button></div><p role="status" class="notice" data-status></p>');
  return true;
}
function localUnlockSummary(show) {
  const count = show.episodes.filter((ep) => ep.kind === 'video' && !ep.free).length;
  return 'Unlock ' + count + ' paid ' + (count === 1 ? 'episode' : 'episodes') + ' on LumaReel.';
}
async function refreshWallet() {
  try {
    wallet = await api('/api/wallet');
    walletError = '';
  } catch (err) {
    wallet = null;
    walletError = err.message;
  }
}
async function pointDialog(scope = 'show') {
  if (!currentWatch) return;
  if (currentWatch.ep.kind === 'source_locked' || currentWatch.show.local_unlock_available === false) return;
  const ref = currentWatch;
  modal('points', 'Unlock with points', '<p role="status" data-status>Checking balance…</p>');
  await refreshWallet();
  if (!dialog.open || modalType !== 'points' || currentWatch !== ref) return;
  const show = ref.show,
    cost = scope === 'episode' ? show.episode_price_points : show.price_points;
  if (!wallet) {
    statusMsg(walletError, true);
    return;
  }
  const enough = wallet.balance >= cost;
  const action = enough
    ? '<button type="button" class="btn main" data-action="spend-points" data-scope="' + scope + '" data-cost="' + cost + '">' +
      esc(ui('Pay {n} coins', {n:cost})) + '</button>'
    : '<a class="btn main" href="#/library/store" data-action="get-points">' + ui('Get points') + '</a>';
  modal(
    'points',
    ui(scope === 'episode' ? 'Unlock episode with coins' : 'Unlock series with coins'),
    '<p>' +
      esc(showTitle(show)) +
      '</p><div class="pay-summary"><div><strong>' +
      esc(cost) +
      ' ' + ui('coins') + '</strong><small>' +
      esc(ui('Balance · {n} coins', {n:wallet.balance})) + '</small></div>' +
      icon('wallet') +
      '</div><p>' +
      esc(scope === 'episode' ? ui('Episode {n} only', {n:ref.ep.number}) :
        ui('Full series price applies even if you own individual episodes.')) +
      '</p>' +
      action +
      '<p role="status" data-status class="notice"></p>',
  );
}
async function spendPoints(button) {
  if (!currentWatch || walletBusy) return;
  walletBusy = true;
  button.disabled = true;
  try {
    const identity = await viewerAccountStatus();
    if (identity.available && !identity.email) {
      openViewerAuth(false);
      return;
    }
    const result = await api('/api/wallet/unlock', {
      show_id: currentWatch.show.id, episode_number: currentWatch.ep.number,
      scope: button.dataset.scope, expected_points: Number(button.dataset.cost), consent: adMeasurementEnabled(),
    });
    wallet = result.wallet;
    viewerCatalog.invalidate();
    remove('wallet-return', true);
    closeModal();
    renderRoute();
    notify(ui('Unlocked'));
  } catch (err) {
    const message =
      err.code === 'checkout_pending'
        ? 'An existing checkout is pending. Continue the original payment or wait for it to expire.'
        : err.code === 'insufficient_points'
          ? 'Your balance has changed. Open Rewards to get more points.'
          : err.message;
    statusMsg(message, true);
  } finally {
    button.disabled = false;
    walletBusy = false;
  }
}
async function claimPoints(button) {
  if (walletBusy) return;
  walletBusy = true;
  button.disabled = true;
  try {
    const result = await api('/api/wallet/checkin', {});
    wallet = result.wallet;
    if (routeParts()[0] === 'rewards') renderAccountRewards(false);
    notify(ui(result.awarded ? 'Daily points collected' : 'Already collected today'));
  } catch (err) {
    notify(ui('Could not update rewards. Please try again.'));
  } finally {
    button.disabled = false;
    walletBusy = false;
  }
}
async function refreshCatalog() {
  const data = await viewerCatalog.summaries();
  if (!Array.isArray(data.shows)) throw new Error('The catalog could not be loaded.');
  catalog = withCatalogCategories(data);
  showsById = new Map(catalog.shows.map((show) => [String(show.id), show]));
  categoriesById = new Map(catalog.categories.map((category) => [category.id, category]));
}
function cleanReturnUrl(hash) {
  const url = new URL(location.href);
  url.searchParams.delete('order');
  url.searchParams.delete('cancelled');
  if (hash) url.hash = hash;
  history.replaceState(history.state, '', url);
}
function rememberPaymentOrigin(order, purchase) {
  const returnKey = order.type === 'topup' ? 'wallet-return' : order.type === 'membership' ? 'membership-return' : null;
  const ref = purchase.show && purchase.ep ? { id: purchase.show.id, number: purchase.ep.number } :
    returnKey ? read(returnKey, null, true) : null;
  if (!ref?.id) return;
  const origins = read('payment-origins', {}) || {};
  const entries = Object.entries(origins).filter(([id]) => id !== order.id).slice(-19);
  write('payment-origins', Object.fromEntries([...entries, [order.id, ref]]));
  if (returnKey) remove(returnKey, true);
}
function paymentOrderRoute(id, order) {
  const savedOrigin = (read('payment-origins', {}) || {})[id];
  const ref = savedOrigin?.id ? savedOrigin : order?.type === 'topup' ? read('wallet-return', null, true) : null;
  if (ref?.id) return watchLink({ id: ref.id }, ref.number);
  if (order?.show_id) {
    const episode = order.type === 'episode' ? order.episode_number :
      read('purchase-episode.' + id, null, true) || order.episode_number;
    return watchLink(showById(order.show_id) || { id: order.show_id }, episode);
  }
  if (order?.type === 'membership') return '#/library/membership';
  if (order?.type === 'topup') return '#/library/wallet';
  return '#/library/orders';
}
function paymentConfirmed(order, navigate = true) {
  void submitBrowserPurchase(order);
  viewerCatalog.invalidate();
  wallet = null;
  walletError = '';
  if (!navigate) return;
  cleanReturnUrl(paymentOrderRoute(order.id, order));
  if (order.type === 'topup') remove('wallet-return', true);
  remove('purchase-episode.' + order.id, true);
  closeModal();
  void renderRoute(true);
  notify(ui(order.type === 'membership' ? 'Membership is ready' :
    order.type === 'topup' ? 'Points added to your wallet' : 'Payment confirmed. Your purchase is ready.'));
}
async function submitPayment(button) {
  if (!checkout || paymentBusy) return;
  paymentBusy = true;
  button.disabled = true;
  const purchase = checkout;
  const { show, ep, pkg, requestId, scope } = purchase;
  let confirmationId;
  try {
    let order = purchase.pendingOrder;
    let mode = 'demo', checkoutUrl = null;
    if (!order) {
      if (!purchase.account) await loadCheckoutIdentity(purchase);
      if (!dialog.open || modalType !== 'checkout' || purchase !== checkout) return;
      if (purchase.account.available && !purchase.account.email) {
        if (!button.form?.reportValidity()) return;
        statusMsg(ui(purchase.signIn ? 'Signing in…' : 'Creating account…'));
        await submitViewerCredentials(button.form, purchase.signIn);
        purchase.account = viewerIdentity;
        purchase.viewerChanged = true;
        paintCheckoutIdentity(purchase);
        if (!dialog.open || modalType !== 'checkout' || purchase !== checkout) {
          if (purchase === checkout && !dialog.open) void renderRoute();
          return;
        }
      }
      const consent = adMeasurementEnabled();
      statusMsg(ui('Creating your order…'));
      const product = scope === 'membership' ? { membership_plan_id: pkg.id, request_id: requestId } :
        pkg ? { package_id: pkg.id, request_id: requestId } : { show_id: show.id, episode_number: ep.number };
      if (scope === 'episode') product.type = 'episode';
      if (consent) await campaignStage('checkout');
      const created = await api('/api/orders', {
        ...product, require_account: purchase.account.available,
        consent, promotion_tracked:true, attribution: consent ? collectAttribution() : {}, source_url: canonicalSource(show),
      });
      order = created.order;
      mode = created.payment_mode;
      checkoutUrl = created.checkout_url;
      rememberPaymentOrigin(order, purchase);
      if (!dialog.open || modalType !== 'checkout' || purchase !== checkout) return;
      if (scope === 'episode' && mode !== 'demo') throw new Error('Single-episode checkout is available in demo mode only.');
      if (mode === 'demo' && order.status !== 'paid' && reviewDemoOrder(purchase, order)) return;
    }
    if (order.status !== 'paid') {
      if (mode === 'demo') {
        confirmationId = order.id;
        statusMsg(ui('Confirming demo payment…') + ' ' + ui('Order ID') + ': ' + order.id);
        order = (await api('/api/demo/pay', { order_id: order.id })).order;
      } else if (mode === 'stripe') {
        const url = safeUrl(checkoutUrl);
        if (!url?.startsWith('https://'))
          throw new Error('Checkout did not return a payment link. Please try again.');
        location.assign(url);
        return;
      } else throw new Error('This payment method is unavailable.');
    }
    if (order.status === 'paid') {
      purchase.viewerChanged = false;
      paymentConfirmed(order, dialog.open && modalType === 'checkout' && purchase === checkout);
    }
    else if (dialog.open && modalType === 'checkout' && purchase === checkout) checkReturn(order.id);
  } catch (err) {
    if (dialog.open && modalType === 'checkout' && purchase === checkout) {
      if (confirmationId && (!err.status || err.status >= 500)) {
        purchase.viewerChanged = false;
        checkReturn(confirmationId);
        return;
      }
      if (err.code === 'viewer_account_required') {
        setViewerIdentity(null);
        purchase.account = viewerIdentity;
        paintCheckoutIdentity(purchase);
      }
      statusMsg(viewerAuthError(err), true);
    }
    else notify(err.message);
  } finally {
    paymentBusy = false;
    button.disabled = false;
  }
}
function stopPaymentReturn() {
  paymentReturn?.controller.abort();
  paymentReturn = null;
}

function paymentReturnActive(view) {
  return paymentReturn === view && dialog.open && modalType === 'return';
}

function returnDialog(view, title, description, { checking = false, recheck = true } = {}) {
  const returnPath = paymentOrderRoute(view.id, view.order);
  const primary = recheck
    ? '<button type="button" class="btn main" data-action="recheck"' + (checking ? ' disabled' : '') + '>' +
      esc(ui(checking ? 'Checking payment…' : 'Check payment status')) + '</button>'
    : '';
  const back = returnPath === '#/library/orders' ? '' :
    '<button type="button" class="btn alt" data-action="leave-return">' +
    esc(ui(returnPath.startsWith('#/watch/') ? 'Back to series' : 'Back to purchase page')) + '</button>';
  const orders = '<button type="button" class="btn alt" data-action="return-orders">' + esc(ui('My orders')) + '</button>';
  modal(
    'return', ui(title),
    '<p role="status">' + esc(ui(description)) + '</p>' +
      '<dl class="pay-reference"><dt>' + esc(ui('Order ID')) + '</dt><dd>' + esc(view.id) + '</dd>' +
      (view.order ? '<dt>' + esc(ui('Amount')) + '</dt><dd>' + esc(price(view.order.amount_cents, view.order.currency, uiLanguage)) + '</dd>' : '') +
      '</dl><div class="pay-actions">' + primary + back + orders + '</div>',
  );
}

async function verifyReturnedPayment(view, attempts = 1) {
  if (view.busy) return;
  view.busy = true;
  if (view.controller.signal.aborted) view.controller = new AbortController();
  let deadline;
  returnDialog(view, 'Checking payment', 'We are checking this order with the server.', { checking: true });
  try {
    for (let i = 0; i < attempts; i++) {
      deadline = setTimeout(() => view.controller.abort(), 8000);
      const { order } = await api('/api/orders/' + encodeURIComponent(view.id), undefined, view.controller.signal);
      clearTimeout(deadline);
      if (!paymentReturnActive(view)) return;
      view.order = order;
      if (order.status === 'paid') {
        paymentConfirmed(order);
        return;
      }
      if (order.status === 'cancelled') {
        returnDialog(view, view.cancelled ? 'Checkout closed' : 'Payment not completed',
          'The payment provider did not confirm this order. You can start again from the purchase page.', { recheck: false });
        return;
      }
      if (view.cancelled) {
        returnDialog(view, 'Checkout closed', 'There is no confirmed payment yet. Check again if you already paid.');
        return;
      }
      if (i < attempts - 1) {
        if (i === 0) returnDialog(view, 'Payment pending', 'Waiting for your payment provider to confirm this order.', { checking: true });
        await new Promise((resolve) => setTimeout(resolve, 1600));
        if (!paymentReturnActive(view)) return;
      }
    }
    returnDialog(view, 'Payment pending', 'Your order is waiting for a payment confirmation. You can check its status again.');
  } catch (error) {
    if (paymentReturnActive(view)) {
      const detail = error.status === 404 ? 'This order is unavailable. Sign in to the account used for payment.' :
        navigator.onLine === false ? 'You are offline. Reconnect and check the same order again.' :
        'The order could not be checked. Try again without starting a new payment.';
      returnDialog(view, 'Could not check payment', detail);
    }
  } finally {
    clearTimeout(deadline);
    view.busy = false;
  }
}

function checkReturn(id, cancelled = false) {
  if (!id) return;
  stopPaymentReturn();
  const view = paymentReturn = { id, cancelled, controller: new AbortController(), order: null, busy: false };
  void verifyReturnedPayment(view, cancelled ? 1 : 6);
}

function leavePaymentReturn(toOrders = false) {
  const view = paymentReturn;
  if (!view) return;
  cleanReturnUrl(toOrders ? '#/library/orders' : paymentOrderRoute(view.id, view.order));
  closeModal();
  void renderRoute(true);
}
document.addEventListener('click', (event) => {
  if (event.target.closest('.skip')) {
    event.preventDefault();
    main.focus();
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  switch (button.dataset.action) {
    case 'search':
      openSearch();
      break;
    case 'close':
      closeModal();
      break;
    case 'result':
      closeModal();
      break;
    case 'dismiss-resume':
      write('resume-dismissed-at', Date.now());
      button.closest('.resume-strip')?.remove();
      main.focus({ preventScroll: true });
      break;
    case 'save':
      toggleSaved(button.dataset.show);
      break;
    case 'collection':
      openCollection(button.dataset.shelf);
      break;
    case 'home-category': {
      const railLeft = button.parentElement.scrollLeft;
      history.replaceState({ ...history.state, homeCategory: button.dataset.category }, '', location.href);
      renderHome();
      const rail = main.querySelector('.category-chips');
      if (rail) {
        rail.scrollLeft = railLeft;
        rail.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      }
      break;
    }
    case 'genre': {
      genre = button.dataset.category;
      const results = dialog.querySelector('#collection-results');
      if (results) {
        results.innerHTML = collectionContent();
        results.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
      }
      break;
    }
    case 'library-tab':
      location.hash = '#/library/' + button.dataset.tab;
      break;
    case 'reload-orders':
      void accountOrders();
      break;
    case 'claim-task':
      void claimAccountTask(button);
      break;
    case 'find-checkin':
      document.querySelector('#check-in')?.focus();
      break;
    case 'checkin-info':
      modal('checkin-info', ui('Daily check-in'), '<p>' + esc(ui(
        'Check in once per day for {n} points. The day resets at 00:00 UTC.', { n: wallet?.checkin_reward || 10 },
      )) + '</p>');
      break;
    case 'checkout':
      openCheckout();
      break;
    case 'checkout-episode':
      openCheckout(null, 'episode');
      break;
    case 'checkout-toggle-auth':
      if (checkout?.account?.available && !paymentBusy) {
        checkout.signIn = !checkout.signIn;
        paintCheckoutIdentity(checkout);
        statusMsg('');
        dialogBody.querySelector('[name="email"]')?.focus();
      }
      break;
    case 'viewer-login':
    case 'viewer-register':
      openViewerAuth(button.dataset.action === 'viewer-login');
      break;
    case 'viewer-logout':
      void signOutViewer(button);
      break;
    case 'topup': {
      const pkg = wallet?.packages.find(
        (item) => item.id === button.dataset.pkg && item.available !== false,
      );
      if (pkg) openCheckout(pkg);
      break;
    }
    case 'checkout-membership': {
      const plan = membershipPlans.find((item) => item.id === button.dataset.plan);
      if (plan) openCheckout(plan, 'membership');
      break;
    }
    case 'checkin':
      void claimPoints(button);
      break;
    case 'unlock-points':
      void pointDialog(button.dataset.scope);
      break;
    case 'spend-points':
      void spendPoints(button);
      break;
    case 'get-points':
      if (currentWatch)
        write('wallet-return', { id: currentWatch.show.id, number: currentWatch.ep.number }, true);
      closeModal();
      break;
    case 'membership-from-episode':
      if (currentWatch)
        write('membership-return', { id: currentWatch.show.id, number: currentWatch.ep.number }, true);
      break;
    case 'reload-wallet':
      void refreshWallet().then(() => renderRoute());
      break;
    case 'submit-pay':
      void submitPayment(button);
      break;
    case 'check-order':
      checkReturn(button.dataset.order);
      break;
    case 'recheck':
      if (paymentReturn) void verifyReturnedPayment(paymentReturn);
      break;
    case 'leave-return':
      leavePaymentReturn();
      break;
    case 'return-orders':
      leavePaymentReturn(true);
      break;
    case 'retry-player':
      renderRoute();
      break;
    case 'reload':
      void boot();
      break;
  }
});
document.addEventListener('viewer-language-changed', () => {
  clearTimeout(toastTimer);
  const toast = document.querySelector('#toast');
  toast.classList.remove('visible');
  toast.textContent = '';
  if (catalog.shows.length || catalog.categories) void renderRoute();
});
async function boot() {
  const incoming = new URL(location.href);
  const order = incoming.searchParams.get('order');
  try {
    await refreshCatalog();
    if (adMeasurementEnabled()) {
      collectAttribution();
      void loadPixel();
    }
    if (incoming.searchParams.has('show') && !incoming.hash) {
      incoming.hash = watchLink(
        { id: incoming.searchParams.get('show') },
        incoming.searchParams.get('ep') || 1,
      );
      history.replaceState(null, '', incoming);
    }
    await renderRoute();
    if (order) void checkReturn(order, incoming.searchParams.get('cancelled') === '1');
    else if (adMeasurementEnabled() && read('pixel-retry', null)) {
      api('/api/orders/' + encodeURIComponent(read('pixel-retry', null)))
        .then(({ order: stored }) => submitBrowserPurchase(stored))
        .catch(() => {});
    }
  } catch (err) {
    main.innerHTML =
      '<div class="empty-state"><h2>Could not load series</h2><p>' +
      esc(err.message) +
      '</p><button class="btn main" data-action="reload" type="button">Try again</button></div>';
    if (order) checkReturn(order, incoming.searchParams.get('cancelled') === '1');
  }
}
void boot();
