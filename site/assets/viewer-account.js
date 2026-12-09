'use strict';

let accountLoad = 0;
let viewerIdentity;

async function viewerAccountStatus() {
  try {
    return { ...(await api('/api/viewer/account')), available: true };
  } catch (error) {
    if (error.status !== 404) throw error;
    return { email: null, available: false };
  }
}

function viewerAuthFields(signIn) {
  return '<div class="viewer-auth-fields">' +
    '<label>' + ui('Email') + '<input type="email" name="email" autocomplete="username" maxlength="254" required></label>' +
    '<label>' + ui('Password') + '<input type="password" name="password" autocomplete="' +
    (signIn ? 'current-password' : 'new-password') + '" maxlength="128" ' + (signIn ? '' : 'minlength="8" ') +
    'required' + (signIn ? '' : ' aria-describedby="viewer-password-tip"') + '></label>' +
    (signIn ? '' : '<small id="viewer-password-tip">' + ui('At least 8 characters') + '</small>') +
    '<div hidden data-viewer-challenge="' + (signIn ? 'viewer_login' : 'viewer_register') + '"></div></div>';
}

function viewerAuthError(error) {
  const messages = {
    invalid_viewer_email: 'Enter a valid email address.',
    invalid_viewer_password: 'Use a password of 8 to 128 characters.',
    invalid_viewer_login: 'The email or password is incorrect.',
    viewer_account_conflict: 'Could not create an account. Sign in or use a different email.',
    viewer_account_rate_limited: 'Too many attempts. Try again later.',
    viewer_account_required: 'Sign in or create an account to continue.',
    viewer_challenge_required: 'Complete human verification to continue.',
    viewer_challenge_failed: 'Human verification failed. Try again.',
    viewer_challenge_unavailable: 'Human verification is temporarily unavailable. Try again later.',
  };
  return messages[error.code] ? ui(messages[error.code]) : error.message;
}

function setViewerIdentity(email) {
  viewerIdentity = { email, available: true };
  viewerCatalog.invalidate();
  communityByShow.clear();
  wallet = null;
  walletError = '';
}

async function submitViewerCredentials(form, signIn) {
  const fields = new FormData(form);
  const token = fields.get('cf-turnstile-response');
  const { email } = await api('/api/viewer/account/' + (signIn ? 'login' : 'register'), {
    email: fields.get('email'), password: fields.get('password'),
    ...(token ? { turnstile_token: token } : {}),
  });
  setViewerIdentity(email);
}

function profileIdentity() {
  if (!viewerIdentity || !viewerIdentity.available) return '';
  if (viewerIdentity.email) {
    return '<div class="account-auth"><div><strong>' + ui('Signed in') + '</strong><small>' +
      esc(viewerIdentity.email) + '</small></div><button type="button" class="btn alt" data-action="viewer-logout">' +
      ui('Sign out') + '</button></div>';
  }
  return '<div class="account-auth"><strong>' + ui('Browsing as a guest') + '</strong><div>' +
    '<button type="button" class="btn alt" data-action="viewer-login">' + ui('Sign in') + '</button>' +
    '<button type="button" class="text-link" data-action="viewer-register">' + ui('Create account') + '</button></div></div>';
}

function openViewerAuth(signIn) {
  const heading = ui(signIn ? 'Sign in' : 'Create account');
  modal('viewer-auth', heading, '<form method="post" data-viewer-auth="' + (signIn ? 'login' : 'register') + '">' +
    viewerAuthFields(signIn) + '<div class="pay-actions"><button class="btn main" type="submit">' + heading +
    '</button></div><p role="status" class="notice" data-status></p></form>');
}

async function signOutViewer(button) {
  button.disabled = true;
  try {
    await api('/api/viewer/account/logout', {});
    setViewerIdentity(null);
    await renderRoute();
  } catch (error) {
    notify(viewerAuthError(error));
  } finally {
    button.disabled = false;
  }
}

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (form.matches('[data-viewer-checkout]')) {
    event.preventDefault();
    void submitPayment(form.querySelector('button[type="submit"]'));
  } else if (form.matches('[data-viewer-auth]')) {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    try {
      await submitViewerCredentials(form, form.dataset.viewerAuth === 'login');
      if (dialog.open && modalType === 'viewer-auth') closeModal();
      await renderRoute();
    } catch (error) {
      if (form.isConnected && modalType === 'viewer-auth') statusMsg(viewerAuthError(error), true);
    } finally {
      button.disabled = false;
    }
  }
});
const watchSamples = new WeakMap();

function accountHead(title, back) {
  const link = back
    ? `<a class="account-back" href="${esc(back)}" aria-label="${ui('Back')}">${icon('left')}</a>`
    : '';
  return `<div class="account-head">${link}<h1 class="library-title">${esc(ui(title))}</h1></div>`;
}

function accountRow(href, glyph, title, detail = '', extra = '') {
  return `<a class="account-row" href="${esc(href)}" ${extra}>${icon(glyph)}
    <span>${esc(ui(title))}</span><small>${esc(ui(detail))}</small>${icon('right')}</a>`;
}

function accountCoin() {
  return '<span class="account-coin" aria-hidden="true">' + icon('play') + '</span>';
}

function pointPackages() {
  if (!wallet) return walletUnavailable();
  const offers = wallet.packages.filter((p) => p.available);
  if (!offers.length) return '<p class="account-note">' + ui('Point purchases are currently unavailable.') + '</p>';
  return (
    '<div class="account-packages">' +
    offers
      .map(
        (pkg) =>
          `<button class="account-package" type="button" data-action="topup" data-pkg="${esc(pkg.id)}">
       ${accountCoin()}<strong>${Number(pkg.points).toLocaleString(uiLanguage)}</strong><small>${ui('coins')}${pkg.bonus_points ? ' · '+ui('Bonus {n}',{n:pkg.bonus_points}) : ''}</small>
        <b>${esc(price(pkg.amount_cents, pkg.currency, uiLanguage))}</b></button>`,
      )
      .join('') +
    '</div>'
  );
}

function walletCard() {
  if (!wallet) return walletUnavailable();
  return `<section class="account-wallet"><div class="aw-caption"><h2>${ui('My wallet')}</h2>
     <a href="#/library/wallet">${ui('Details')} ${icon('right')}</a></div>
     <div class="aw-main"><div>${accountCoin()}<strong>${Number(wallet.balance).toLocaleString(uiLanguage)}</strong><small>${ui('pts')}</small></div>
     <a class="account-pill" href="#/library/store">${ui('Shop')}</a></div></section>`;
}

function purchasedEpisodes(show) {
  return viewerCatalog.singles(show.id);
}
function accountLists() {
  return {
    saved: catalog.shows.filter((s) => saved.has(String(s.id))),
    history: catalog.shows
      .filter((s) => progress[s.id])
      .sort((a, b) => progress[b.id].at - progress[a.id].at),
    unlocked: catalog.shows.filter((s) => viewerCatalog.pass(s.id) || purchasedEpisodes(s).length),
  };
}

function compactLibrary(lists) {
  return (
    '<nav aria-label="' + ui('My shows') + '" class="account-quick">' +
    [
      ['saved', 'bookmark', 'Watchlist'],
      ['history', 'clock', 'History'],
      ['unlocked', 'lock', 'Unlocked'],
    ]
      .map(
        ([tab, glyph, title]) =>
          `<a href="#/library/${tab}" data-action="library-tab" data-tab="${tab}">${icon(glyph)}
       <span>${ui(title)}</span><b>${lists[tab].length}</b></a>`,
      )
      .join('') +
    '</nav>'
  );
}

function accountProfile() {
  return (
    accountHead('My profile') +
    '<div id="viewer-account-status">' + profileIdentity() + '</div>' +
    walletCard() +
    compactLibrary(accountLists()) +
    '<div class="account-menu">' +
    accountRow('#/library/membership', 'lock', 'Membership') +
    accountRow('#/library/orders', 'bag', 'My orders') +
    accountRow('#/library/wallet', 'wallet', 'Point history') +
    accountRow('#/library/help', 'reel', 'Purchases & help') +
    accountRow('#/library/settings', 'settings', 'Settings') +
    '</div>'
  );
}

function accountCollection(tab) {
  const list = accountLists()[tab];
  const labels = { saved: 'Watchlist', history: 'Continue watching', unlocked: 'My unlocks' };
  const blanks = {
    saved: ['bookmark', 'Your watchlist is empty', 'Save a series with its bookmark button.'],
    history: ['clock', 'No watch history yet', 'Start an episode to return to it here.'],
    unlocked: ['lock', 'No unlocks yet', 'Your episode purchases and series passes will appear here.'],
  };
  return (
    accountHead(labels[tab], '#/library') +
    compactLibrary(accountLists()) +
    (list.length ? tab === 'unlocked' ? unlockCollection(list) : gridMarkup(list, tab === 'history') : empty(...blanks[tab]))
  );
}

function unlockCollection(shows) {
  return '<div class="account-unlocks">' + shows.map((show) => {
    const episodes = purchasedEpisodes(show);
    const start = show.first_video_number;
    const pass = viewerCatalog.pass(show.id) && start ? accountRow(watchLink(show, start), 'play', 'Series pass', 'Watch series') : '';
    const links = episodes.map((number) => '<a class="episode-access" data-owned-episode="' + esc(number) +
      '" href="' + esc(watchLink(show, number)) + '">Episode ' + esc(number) + '</a>').join('');
    return '<section class="account-info"><h2>' + esc(showTitle(show)) + '</h2>' + pass +
      (links ? '<p>Purchased episodes</p><div class="purchased-episodes">' + links + '</div>' : '') + '</section>';
  }).join('') + '</div>';
}

function orderMarkup(orders) {
  if (!orders.length)
    return empty('bag', 'No orders yet', 'Your purchases will appear here.');
  return (
    '<div class="account-orders">' +
    orders
      .map((order) => {
        const status =
          { paid: 'Paid', pending: 'Pending', cancelled: 'Cancelled' }[order.status] || order.status;
        const date = new Date(order.created_at).toLocaleString(undefined, {
          dateStyle: 'medium',
          timeStyle: 'short',
        });
        return `<details class="account-order"><summary><span><strong>${esc(order.type === 'membership' ? ui(order.show_title) : order.show_title)}</strong>
      <small>${esc(order.type === 'membership' ? ui('Membership') : order.type === 'topup' ? 'Point purchase' : order.type === 'episode' ? 'Episode ' + order.episode_number : 'Series pass')} · ${esc(date)}</small></span>
      <span><b>${esc(price(order.amount_cents, order.currency))}</b><small class="order-${esc(order.status)}">${esc(ui(status))}</small></span></summary>
      <dl><dt>${esc(ui('Order ID'))}</dt><dd>${esc(order.id)}</dd><dt>${esc(ui('Payment'))}</dt><dd>${esc(ui(order.provider === 'demo' ? 'Local demo' : 'Stripe Checkout'))}</dd>
      ${order.paid_at ? ' <dt>' + esc(ui('Paid at')) + '</dt><dd>' + esc(new Date(order.paid_at).toLocaleString()) + '</dd>' : ''}</dl>
      ${order.status === 'pending' ? '<button type="button" class="btn alt" data-action="check-order" data-order="' +
        esc(order.id) + '">' + esc(ui('Check payment status')) + '</button>' : ''}</details>`;
      })
      .join('') +
    '</div>'
  );
}

async function accountOrders() {
  const list = main.querySelector('#account-orders');
  if (!list) return;
  try {
    const data = await api('/api/orders');
    if (list.isConnected) list.innerHTML = orderMarkup(data.orders);
  } catch {
    if (list.isConnected)
      list.innerHTML =
        '<p role="alert">Orders could not be loaded.</p><button class="btn alt" data-action="reload-orders">Try again</button>';
  }
}

let membershipPlans = [];

async function loadMembershipPage(stamp) {
  const panel = main.querySelector('[data-membership-plans]');
  try {
    const data = await api('/api/membership');
    if (!panel.isConnected || stamp !== accountLoad) return;
    membershipPlans = data.plans;
    const date = data.expires_at && new Intl.DateTimeFormat(uiLanguage, {dateStyle:'medium', timeStyle:'short'}).format(new Date(data.expires_at));
    const state = date ? ui(data.active ? 'Active until {date}' : 'Expired on {date}', { date }) : ui('No active membership');
    panel.innerHTML = '<p class="account-note">' + esc(state) + '</p>' +
      '<div class="account-packages">' + membershipPlans.map((plan) =>
        '<button class="account-package" type="button" data-action="checkout-membership" data-plan="' + esc(plan.id) +
        '"><strong>' + esc(ui(plan.title)) + '</strong><b>' + esc(price(plan.amount_cents, plan.currency, uiLanguage)) + '</b></button>'
      ).join('') + '</div>' +
      (membershipPlans.length ? '' : '<p class="account-note">' + ui('No membership plans are available.') + '</p>');
  } catch {
    if (panel.isConnected && stamp === accountLoad) panel.textContent = ui('Membership plans could not be loaded.');
  }
}

function renderAccountPage(tab, refresh = true) {
  const stamp = ++accountLoad;
  let content;
  if (['saved', 'history', 'unlocked'].includes(tab)) content = accountCollection(tab);
  else if (tab === 'wallet')
    content =
      accountHead('My wallet', '#/library') +
      walletCard() +
      '<h2 class="account-subtitle">' + ui('Transactions') + '</h2>' +
      ledgerMarkup();
  else if (tab === 'store')
    content =
      accountHead('Point shop', '#/library') +
      pointPackages() +
      '<p class="account-note">' + ui('Points unlock included episodes. A purchase is credited when payment is confirmed.') + '</p>';
  else if (tab === 'orders')
    content =
      accountHead('My orders', '#/library') +
      '<div id="account-orders" aria-live="polite">Loading orders…</div>';
  else if (tab === 'membership')
    content = accountHead('Membership', '#/library') + '<p class="account-note">' +
      ui('Watch included episodes while your membership is active. One payment, with no automatic renewal.') +
      '</p><div data-membership-plans aria-live="polite">' + ui('Loading membership…') + '</div>';
  else if (tab === 'settings')
    content =
      accountHead('Settings', '#/library') +
      '<div class="account-menu">' +
      accountRow('#/library/help', 'bag', 'Purchases & help') +
      '</div>' +
      '<div class="account-info"><h2>' + ui('Viewing and purchases') + '</h2><p>' +
      ui('Your list and viewing progress stay in this browser. Sign in on another device to see your account’s purchases and points.') + '</p></div>';
  else if (tab === 'help')
    content =
      accountHead('Purchases & help', '#/library') +
      '<div class="account-info"><h2>Check a payment</h2><p>Open My orders to find the amount, status and order ID. If payment is pending, refresh the order list after the payment provider confirms it.</p>' +
      '<h2>Find your purchase</h2><p>Point purchases appear in your wallet. Find individual episodes and series passes under My unlocks.</p>' +
      '<h2>Request a correction</h2><p>Keep the order ID for the merchant that processed your payment. Local demo payments do not charge a card.</p></div>' +
      accountRow('#/library/orders', 'bag', 'My orders') +
      accountRow('#/library/wallet', 'wallet', 'Point history');
  else content = accountProfile();
  const headings = { orders: 'My orders', wallet: 'My wallet', store: 'Point shop', settings: 'Settings', membership: 'Membership' };
  document.title = ui(Object.hasOwn(headings, tab) ? headings[tab] : 'My profile') + ' — LumaReel';
  main.innerHTML = '<section class="account-page">' + content + '</section>';
  if (tab === 'orders') void accountOrders();
  if (tab === 'membership') void loadMembershipPage(stamp);
  if (tab === 'profile' && refresh) void viewerAccountStatus().then((identity) => {
    const status = main.querySelector('#viewer-account-status');
    if (!status || !['', 'profile'].includes(routeParts()[1] || '') || routeParts()[0] !== 'library') return;
    viewerIdentity = identity;
    status.innerHTML = profileIdentity();
  }).catch((error) => notify(viewerAuthError(error)));
  if (refresh && ['profile', 'wallet', 'store'].includes(tab))
    void renewAccountWallet(stamp, () => renderAccountPage(tab, false));
}

async function renewAccountWallet(stamp, render) {
  const hash = location.hash;
  try {
    const latest = await api('/api/wallet');
    if (location.hash !== hash || accountLoad !== stamp) return;
    wallet = latest;
    walletError = '';
  } catch (error) {
    if (location.hash !== hash || accountLoad !== stamp) return;
    wallet = null;
    walletError = error.message;
  }
  render();
}

function checkinCalendar() {
  const day = wallet.calendar_today || new Date().toISOString().slice(0, 10);
  const today = Date.parse(day + 'T12:00:00Z');
  const received = new Set(wallet.checkin_dates || []);
  const dateFormat = new Intl.DateTimeFormat(uiLanguage, { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
  const points = Number(wallet.checkin_reward).toLocaleString(uiLanguage);
  const cells = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today + (i - 3) * 86400000),
      key = d.toISOString().slice(0, 10),
      past = i < 3,
      active = i === 3;
    const short = dateFormat.format(d);
    const stamped = received.has(key) || (active && wallet.checked_in_today);
    const detail = ui(stamped ? 'Collected' : past ? 'Missed' : '+{n} pts', { n: points });
    return `<div class="stamp ${active ? 'is-today' : ''} ${past && !stamped ? 'is-past' : ''}" aria-label="${esc(short + ' ' + detail)}">
       <span>${stamped ? icon('check') : past ? icon('close') : accountCoin()}<b>${stamped ? '✓' : past ? '—' : '+' + points}</b></span>
       <small>${active ? ui('Today') : esc(short)}</small></div>`;
  }).join('');
  return `<section class="stamp-card" id="check-in" tabindex="-1"><div class="stamp-title"><h2>${ui('Daily check-in')}</h2>
      <button type="button" data-action="checkin-info" aria-label="${esc(ui('Check-in rules'))}">?</button></div>
      <div class="stamp-week">${cells}</div><button type="button" class="btn main stamp-claim" data-action="checkin" ${wallet.checked_in_today ? 'disabled' : ''}>
      ${ui(wallet.checked_in_today ? 'Collected today' : 'Check in · +{n} pts', { n: points })}</button></section>`;
}

function taskRows(group) {
  return (wallet.tasks || [])
    .filter((t) => t.group === group)
    .map((t) => {
      const watch = t.id.includes('watch');
      let control;
      if (t.claimed) control = '<button disabled class="task-cta">' + ui('Claimed') + '</button>';
      else if (t.claimable)
        control = `<button type="button" class="task-cta ready" data-action="claim-task" data-task="${esc(t.id)}">${ui('Claim')}</button>`;
      else if (watch) control = '<a class="task-cta" href="#/for-you">' + ui('Watch') + '</a>';
      else if (t.id === 'daily-topup') control = '<a class="task-cta" href="#/library/store">' + ui('Shop') + '</a>';
      else control = '<button type="button" class="task-cta" data-action="find-checkin">' + ui('Check in') + '</button>';
      return `<div class="reward-task">${accountCoin()}<div><strong>+${Number(t.reward).toLocaleString(uiLanguage)} <small>${ui('pts')}</small></strong>
      <span>${esc(ui(t.title))}${watch ? ' · ' + Number(t.progress).toLocaleString(uiLanguage) + '/' + Number(t.goal).toLocaleString(uiLanguage) : ''}</span></div>${control}</div>`;
    })
    .join('');
}

function renderAccountRewards(refresh = true) {
  const stamp = ++accountLoad;
  document.title = ui('Rewards') + ' — LumaReel';
  const ref = read('wallet-return', null, true),
    show = ref && showById(ref.id);
  const back =
    show && !viewerCatalog.pass(show.id)
      ? accountRow(watchLink(show, ref.number), 'left', ui('Return to {title}', { title: showTitle(show) }))
      : '';
  const passes = catalog.shows.filter((s) => viewerCatalog.pass(s.id)).length;
  const singles = catalog.shows.reduce((sum, s) => sum + purchasedEpisodes(s).length, 0);
  const content = wallet
    ? `<div class="reward-banner"><a href="#/library/wallet" class="reward-balance balance">${accountCoin()}<span>${ui('My points')}<strong>${Number(wallet.balance).toLocaleString(uiLanguage)} <small>${ui('pts')}</small></strong></span>${icon('right')}</a>
    <span class="reward-stack" aria-hidden="true"><i></i><i></i><i></i></span></div>
    ${checkinCalendar()}<h2 class="account-subtitle">${ui('Starter tasks')}</h2>${taskRows('starter')}
    <h2 class="account-subtitle">${ui('Daily tasks')}</h2>${taskRows('daily')}
    <p class="account-note">${ui('Each eligible episode counts once per day after 10 seconds of valid playback. Daily tasks reset at 00:00 UTC.')}</p>
    <h2 class="account-subtitle">${ui('Get points')}</h2>${pointPackages()}
    <div class="benefit series-passes">${icon('gift')}<div><strong>${ui('My unlocks')}</strong><small>${ui('{series} series · {episodes} individual episodes', {
      series: passes.toLocaleString(uiLanguage), episodes: singles.toLocaleString(uiLanguage),
    })}</small></div><a href="#/library/unlocked" class="text-link">${ui('View')} ${icon('right')}</a></div>`
    : refresh && !walletError ? '<p role="status" class="account-note">' + ui('Loading…') + '</p>' : walletUnavailable();
  main.innerHTML =
    '<section class="account-page rewards-page">' +
    accountHead('Rewards') +
    back +
    content +
    '</section>';
  if (refresh) void renewAccountWallet(stamp, () => renderAccountRewards(false));
}

async function claimAccountTask(button) {
  if (walletBusy) return;
  walletBusy = true;
  button.disabled = true;
  try {
    const result = await api(
      '/api/wallet/tasks/' + encodeURIComponent(button.dataset.task) + '/claim',
      {},
    );
    wallet = result.wallet;
    if (routeParts()[0] === 'rewards') renderAccountRewards(false);
    notify(ui(result.awarded ? 'Reward added to your wallet' : 'Reward already claimed'));
  } catch (error) {
    const message = error.code === 'not_eligible' ? 'This task is not complete yet.' :
      error.code === 'not_found' ? 'This task is unavailable.' : 'Could not update rewards. Please try again.';
    notify(ui(message));
    if (error.code === 'not_eligible' && routeParts()[0] === 'rewards') renderAccountRewards();
    button.disabled = false;
  } finally {
    walletBusy = false;
  }
}

// Only visible, active playback can advance a watch task. Each mounted video
// gets its own stream id; seeking or background playback starts a fresh interval.
async function accountPlayback(event) {
  const v = event.target;
  if (!(v instanceof HTMLVideoElement)) return;
  if (event.type === 'seeking') {
    watchSamples.delete(v);
    return;
  }
  const ending = event.type === 'pause' || event.type === 'ended';
  let sample = watchSamples.get(v);
  if (ending) watchSamples.delete(v);
  const slide = v.closest('.reel-slide.is-current');
  if (!slide || v.seeking || document.hidden || (v.paused && !ending) || !Number.isFinite(v.currentTime)) return;
  const today = new Date().toISOString().slice(0, 10);
  if (!sample || sample.day !== today) {
    if (ending) return;
    sample = { day: today, stream: viewerRequestId(), last: -Infinity, busy: false, done: false };
    watchSamples.set(v, sample);
  }
  if (sample.done || sample.busy || performance.now() - sample.last < (ending ? 2000 : 4000)) return;
  sample.busy = true;
  sample.last = performance.now();
  try {
    const data = await api('/api/viewing/pulse', {
      show_id: slide.dataset.show,
      episode: Number(slide.dataset.episode),
      stream: sample.stream,
      position: v.currentTime,
    });
    sample.done = data.credited === true;
  } catch {
  } finally {
    sample.busy = false;
  }
}
for (const event of ['playing', 'timeupdate', 'seeking', 'pause', 'ended'])
  document.addEventListener(event, accountPlayback, true);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) document.querySelectorAll('video').forEach((v) => watchSamples.delete(v));
  else if (!walletBusy && routeParts()[0] === 'rewards') renderAccountRewards();
});
