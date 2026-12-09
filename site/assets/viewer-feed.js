'use strict';

let mountedReel = null;
let reelMuted = true;
let resumeRecommendation = '';
let recommendationList = [];
let plannedFeedEntry = '';
let plannedSeriesEntry = null;
let enteringPreview = null;
let returningPreview = null;
let restartReelOnce = null;
let followingOpen = false;
let followingSurface = null;
const communityByShow = new Map();
const reelDragThreshold = 7;

document.addEventListener(
  'click',
  (event) => {
    const anchor = event.target.closest('a[href]');
    if (!anchor || anchor.target === '_blank' || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const target = new URL(anchor.href);
    if (
      target.origin === location.origin &&
      target.pathname === location.pathname &&
      target.hash !== location.hash
    ) {
      plannedFeedEntry = target.hash;
    }
  },
  true,
);
function openFeedLink(hash) {
  plannedFeedEntry = hash;
  location.hash = hash;
}
function enterRecommendedSeries(feed, episodeNumber, playing = !feed.video?.paused) {
  const { show, ep } = feed.items[feed.index];
  const hash = watchLink(show, episodeNumber);
  const preview = {
    showId: String(show.id),
    episode: ep.number,
    time: feed.seekTarget ?? feed.video?.currentTime ?? 0,
    playing,
    cycled: feed.cycled,
  };
  // A browser Back, including after a reload, restores the exact preview the viewer left.
  history.replaceState({ ...history.state, reelPreview: preview }, '', location.href);
  plannedSeriesEntry = { hash, preview };
  feed.exitNavigating = true;
  openFeedLink(hash);
}

const feedPaths = {
  like: '<path d="M7.5 10v10H4V10zM8 10c2-2.2 3.6-4.6 4-7 2-.3 3.2 1.2 2.5 3.9L14 9h5.2c1.2 0 1.9 1 1.6 2.2l-1.4 6.9c-.2 1-1 1.8-2.1 1.8H8"/>',
  comment: '<path d="M4 4h16v12h-8l-5 4v-4H4zM8 8h8M8 12h5"/>',
  muted: '<path d="m4 9 4 0 5-4v14l-5-4H4zM17 9l5 6m0-6-5 6"/>',
  sound: '<path d="M3 9h5l5-4v14l-5-4H3zM16 9c2 1 2 5 0 6m2-9c5 3 5 9 0 12"/>',
  up: '<path d="m5 15 7-7 7 7"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  share: '<path d="m13 3 8 7-8 6v-4C8 12 5 15 3 19c0-8 3-12 10-12z"/>',
  home: '<path d="m2 11 10-8 10 8M5 10v11h5v-7h4v7h5V10"/>',
};
function feedIcon(name) {
  return feedPaths[name]
    ? '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
        feedPaths[name] +
        '</svg>'
    : icon(name);
}
function feedButton(action, label, glyph, className = '') {
  return (
    '<button type="button" data-feed="' +
    action +
    '" class="' +
    className +
    '" aria-label="' +
    esc(ui(label)) +
    '" title="' +
    esc(ui(label)) +
    '">' +
    feedIcon(glyph) +
    '</button>'
  );
}
function episodeLocked(show, ep) {
  if (ep.kind === 'source_locked') return true;
  if (typeof ep.locked === 'boolean') return ep.locked;
  return !ep.free && !show.unlocked && !ep.unlocked && !show.unlocked_episodes?.includes(ep.number);
}
function localPaywall(show, ep) {
  return ep.kind === 'video' && episodeLocked(show, ep);
}
function getFeedPoster(show, ep) {
  return safeUrl(ep?.poster) || safeUrl(show.poster || show.backdrop) || heroArt;
}
function feedTime(value) {
  const secs = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
}
function closeReel() {
  document.body.classList.remove('reels-open', 'feed-tabs-visible', 'series-tabs-visible');
  if (followingSurface) {
    followingSurface.abort();
    followingSurface = null;
  }
  if (!mountedReel) return;
  const feed = mountedReel;
  mountedReel = null;
  feed.abort.abort();
  feed.resize.disconnect();
  cancelAnimationFrame(feed.scrollFrame);
  releaseReelVideo(feed);
  dialog.classList.remove('episodes-drawer');
}
function releaseReelVideo(feed) {
  const player = feed.video;
  if (!player) return;
  const playback = feed.playback;
  const time = feed.seekTarget ?? playback?.resumeAt ?? (player.currentTime || playback?.lastTime || 0);
  playback?.abort.abort();
  clearTimeout(playback?.timer);
  feed.playback = null;
  clearTimeout(feed.seekTimer);
  feed.seekTarget = null;
  feed.subtitleCleanup?.();
  feed.subtitleCleanup = null;
  const old = feed.items[feed.index];
  if (old && (time > 0 || !player.paused)) rememberEpisode(old.show, old.ep, time);
  feed.video = null;
  if (activeVideo === player) activeVideo = null;
  player.pause();
  player.removeAttribute('src');
  player.load();
  player.remove();
}
function feedRouteEntered(event) {
  const planned = plannedFeedEntry;
  const nested = plannedSeriesEntry;
  plannedFeedEntry = '';
  plannedSeriesEntry = null;
  const [page] = routeParts();
  if (page === 'for-you' && mountedReel?.previewOrigin) {
    returningPreview = mountedReel.previewOrigin;
    followingOpen = false;
  }
  if (planned !== location.hash || (page !== 'watch' && page !== 'for-you')) return;
  if (page === 'for-you') followingOpen = false;
  const old = new URL(event.oldURL);
  if (old.origin !== location.origin) return;
  const state = { ...history.state, reelFrom: old.hash || '#/' };
  if (nested?.hash === location.hash) {
    state.reelPreviewOrigin = nested.preview;
    enteringPreview = { ...nested.preview, playing: true };
  }
  history.replaceState(state, '', location.href);
}
function feedFromRecommendations() {
  if (followingOpen) {
    renderFollowing();
    return;
  }
  if (!resumeRecommendation) resumeRecommendation = read('last-recommended', '', true);
  // Keep the same recommendation order when returning from a series to its preview.
  const ids = catalog.shows.map((show) => String(show.id));
  if (recommendationList.length !== ids.length || recommendationList.some((id) => !ids.includes(id))) {
    const seenGenres = new Set(
      catalog.shows.filter((s) => saved.has(String(s.id)) || progress[s.id]).map(genreOf),
    );
    recommendationList = [...catalog.shows]
      .sort(
        (a, b) =>
          Number(Boolean(progress[a.id])) - Number(Boolean(progress[b.id])) ||
          Number(seenGenres.has(genreOf(b))) - Number(seenGenres.has(genreOf(a))),
      )
      .map((s) => String(s.id));
  }
  const items = recommendationList.flatMap((id) => {
    const show = showById(id);
    const number = viewerCatalog.pass(id) ? show.first_video_number :
      show.preview_number || viewerCatalog.singles(id)[0];
    return number ? [{ show, ep: { number }, pending: true }] : [];
  });
  if (!items.length) {
    document.body.classList.add('feed-tabs-visible');
    main.innerHTML = empty('reel', 'No series available', 'New recommendations will appear here.');
    return;
  }
  const restored = returningPreview || history.state?.reelPreview;
  returningPreview = null;
  if (history.state?.reelPreview) {
    const { reelPreview, ...state } = history.state;
    history.replaceState(state, '', location.href);
  }
  mountReel(
    'recommend',
    items,
    Math.max(
      0,
      items.findIndex(({ show }) => String(show.id) === (restored?.showId || resumeRecommendation)),
    ),
    restored,
  );
}
function followingButton(active) {
  return (
    '<button type="button" class="reel-follow-switch" data-feed="following" aria-pressed="' +
    active +
    '">' +
    feedIcon('bookmark') +
    ui('Following') + '</button>'
  );
}
function renderFollowing(editing = false) {
  closeReel();
  currentWatch = null;
  document.title = ui('Following') + ' — LumaReel';
  document.body.classList.add('reels-open', 'feed-tabs-visible');
  followingSurface = new AbortController();
  const shows = catalog.shows.filter((show) => saved.has(String(show.id)));
  const cards = shows
    .map((show) => {
      const history = progress[show.id];
      return (
        '<article class="card"><a class="card-link" href="' +
        esc(watchLink(show, history?.number)) +
        '"><div class="art">' +
        artwork(show) +
        '</div><h3>' +
        esc(showTitle(show)) +
        '</h3><p>' +
        esc(history ? 'Continue · Episode ' + history.number : genreOf(show)) +
        '</p></a>' +
        (editing
          ? '<button type="button" class="follow-remove" data-follow-remove="' +
            esc(show.id) +
            '" aria-label="' +
            esc('Remove ' + showTitle(show)) +
            '">' +
            feedIcon('close') +
            '</button>'
          : '') +
        '</article>'
      );
    })
    .join('');
  main.innerHTML =
    '<section class="reel-view reel-following"><div class="following-shell"><header class="following-head">' +
    '<div class="following-top">' +
    followingButton(true) +
    '<button type="button" class="back-to-reels" data-return-reels>' +
    feedIcon('play') +
    'Back to videos</button></div>' +
    (shows.length
      ? '<button type="button" data-edit-following class="text-link">' +
        (editing ? 'Done' : 'Edit') +
        '</button>'
      : '') +
    '</header>' +
    (shows.length
      ? '<div class="following-grid">' + cards + '</div>'
      : '<div class="empty-state">' +
        feedIcon('bookmark') +
        '<h2>No followed series yet</h2><p>Tap the bookmark on a video to add it here.</p><button type="button" data-return-reels class="btn alt">Browse videos</button></div>') +
    '</div></section>';
  function resumeVideos(event) {
    event.preventDefault();
    followingOpen = false;
    renderRoute();
  }
  const sharedTab = document.querySelector('body > .mobile-tabbar [data-nav="for-you"]');
  sharedTab?.addEventListener('click', resumeVideos, { signal: followingSurface.signal });
  main.querySelector('.reel-following').addEventListener(
    'click',
    (event) => {
      if (event.target.closest('[data-return-reels],[data-feed=following]')) resumeVideos(event);
      else if (event.target.closest('[data-edit-following]')) renderFollowing(!editing);
      else {
        const removeButton = event.target.closest('[data-follow-remove]');
        if (removeButton) {
          toggleSaved(removeButton.dataset.followRemove);
          renderFollowing(true);
        }
      }
    },
    { signal: followingSurface.signal },
  );
}
function mountReel(mode, items, start, restorePreview = null) {
  const rec = mode === 'recommend';
  const timeline =
    '<input class="reel-timeline" type="range" min="0" max="0" value="0" step="0.1" aria-label="' + ui('Playback progress') + '" hidden>';
  const previewOrigin = rec ? null : history.state?.reelPreviewOrigin;
  document.body.classList.add('reels-open', rec ? 'feed-tabs-visible' : 'series-tabs-visible');
  const frames = items.map(
    ({ show, ep }, i) =>
      '<section class="reel-slide" data-index="' +
      i +
      '" data-show="' +
      esc(show.id) +
      '" data-episode="' +
      esc(ep.number) +
      '" aria-label="' +
      esc(showTitle(show) + ', episode ' + ep.number) +
      '"></section>',
  );
  main.innerHTML =
    '<div class="reel-view ' +
    (rec ? 'reel-recommend' : previewOrigin ? 'reel-series reel-inner' : 'reel-series') +
    '">' +
    '<div class="reel-scroll" tabindex="0" aria-label="' +
    ui(rec ? 'Recommended series' : 'Episodes') +
    '">' +
    frames.join('') +
    '</div>' +
    '<div class="reel-hud"><div class="reel-top"><div class="reel-top-tools">' +
    feedButton('back', 'Back', 'left', 'reel-round') +
    (!rec
      ? '<a class="reel-round" href="#/" aria-label="' + ui('Home') + '">' + feedIcon('home') + '</a>'
      : followingButton(false)) +
    '</div>' +
    (rec ? '' : '<span class="reel-indicator"></span>') +
    '<div class="reel-top-tools">' +
    (rec
      ? '<button type="button" class="reel-round" data-feed="search" aria-label="' + ui('Search series') + '">' +
        feedIcon('search') +
        '</button>' +
        '<a href="#/rewards" class="reel-round treasure-entry" aria-label="' + ui('Open rewards') + '"><img src="/assets/treasure.svg" alt=""></a>'
      : '') +
    feedButton('mute', 'Unmute', 'muted', 'reel-round') +
    '</div></div>' +
    '<span class="reel-hint">' +
    ui(rec ? 'Swipe up for next series' : 'Swipe up for next episode') +
    '</span><div class="reel-side">' +
    feedButton('like', 'Like series', 'like') +
    feedButton('save', 'Save series', 'bookmark') +
    feedButton('share', 'Share episode link', 'share') +
    (!rec ? feedButton('comments', 'Comments', 'comment') : '') +
    feedButton('episodes', 'Choose episode', 'grid') +
    (!rec ? feedButton('gift', 'Gift points to this series', 'gift', 'reel-side-gift') : '') +
    '</div><div class="reel-bottom"><p class="reel-line"></p><h1>' +
    (rec
      ? '<button type="button" class="reel-series-title" data-feed="series"></button>'
      : '<span class="reel-series-title"></span>') +
    '</h1>' +
    (rec ? '<p class="reel-synopsis"></p></div>' : '') +
    (rec ? '<div class="reel-bottom-actions reel-episode-actions">' : '<div class="reel-bottom-actions">') +
    '<button type="button" class="reel-link" data-feed="' +
    (rec ? 'open-series' : 'episodes-list') +
    '">' +
    feedIcon('grid') +
    (rec ? ui('More episodes') + ' <span class="reel-more-next">' + feedIcon('right') + '</span>' : ui('Episodes')) +
    '</button><span class="reel-clock"></span></div>' +
    (rec ? timeline + '<span class="reel-seek-rail" aria-hidden="true"></span>' : timeline + '</div>') +
    '</div><div class="reel-desktop">' +
    feedButton('prev', 'Previous', 'up') +
    feedButton('next', 'Next', 'down') +
    '</div></div>';
  const view = main.querySelector('.reel-view');
  const range = view.querySelector('.reel-timeline');
  const scroll = view.querySelector('.reel-scroll');
  const slides = [...scroll.children];
  const feed = {
    range,
    mode,
    items,
    cycled: rec && items.length > 1 && Boolean(restorePreview?.cycled),
    previewOrigin,
    restorePreview: rec ? restorePreview : enteringPreview,
    view,
    scroll,
    slides,
    index: -1,
    video: null,
    scrollFrame: 0,
    wheelAt: 0,
    wheelSum: 0,
    wheelLock: 0,
    abort: new AbortController(),
  };
  enteringPreview = null;
  mountedReel = feed;
  // Render only the occupied slide and the two posters seen during a drag.
  activateReel(feed, start);
  scroll.scrollTop = feed.slides[start].offsetTop;
  const options = { signal: feed.abort.signal };
  scroll.addEventListener(
    'scroll',
    () => {
      if (feed.scrollFrame) return;
      feed.scrollFrame = requestAnimationFrame(() => {
        feed.scrollFrame = 0;
        const idx = Math.max(
          0,
          Math.min(items.length - 1, Math.round(scroll.scrollTop / (scroll.clientHeight || 1))),
        );
        if (idx === feed.index) return;
        const allowed = clampForward(feed, idx);
        if (allowed !== idx) scroll.scrollTop = feed.slides[allowed].offsetTop;
        if (allowed !== feed.index) activateReel(feed, allowed);
      });
    },
    options,
  );
  feed.resize = new ResizeObserver(() => {
    if (mountedReel === feed) scroll.scrollTop = feed.slides[feed.index].offsetTop;
  });
  feed.resize.observe(scroll);
  bindReelDrag(feed);
  view.addEventListener(
    'click',
    (event) => {
      const control = event.target.closest('[data-feed]');
      if (control) handleReelAction(feed, control.dataset.feed);
    },
    options,
  );
  // Mobile browsers can drop :active as soon as the native range starts tracking a finger.
  const touchOptions = { ...options, passive: true };
  const endScrub = () => range.removeAttribute('data-scrubbing');
  range.addEventListener('touchstart', () => range.setAttribute('data-scrubbing', ''), touchOptions);
  range.addEventListener('touchend', endScrub, touchOptions);
  range.addEventListener('touchcancel', endScrub, touchOptions);
  window.addEventListener('blur', endScrub, options);
  range.addEventListener(
    'input',
    () => {
      if (feed.video && Number.isFinite(feed.video.duration)) {
        seekReelTo(feed, Number(range.value));
      }
    },
    options,
  );
  view.addEventListener(
    'wheel',
    (event) => {
      if (dialog.open || event.ctrlKey || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
      event.preventDefault();
      const now = performance.now();
      if (now > feed.wheelAt + 180) feed.wheelSum = 0;
      feed.wheelAt = now;
      if (now < feed.wheelLock) return;
      feed.wheelSum +=
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scroll.clientHeight : 1);
      if (Math.abs(feed.wheelSum) >= 10) {
        moveReel(feed, feed.index + Math.sign(feed.wheelSum));
        feed.wheelSum = 0;
        feed.wheelLock = now + 540;
      }
    },
    { ...options, passive: false },
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (
        dialog.open ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.target.matches('input,textarea,select')
      )
        return;
      if (['ArrowDown', 'PageDown', 'ArrowUp', 'PageUp'].includes(event.key)) {
        event.preventDefault();
        moveReel(feed, feed.index + (['ArrowDown', 'PageDown'].includes(event.key) ? 1 : -1));
      } else if (
        (event.code === 'Space' && !event.target.closest('button,a')) ||
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();
        handleReelAction(feed, 'toggle');
      } else if (event.key.toLowerCase() === 'm') handleReelAction(feed, 'mute');
      else if (event.key === 'Escape') handleReelAction(feed, 'back');
    },
    options,
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) feed.video?.pause();
    },
    options,
  );
}
// A mobile browser can omit the click immediately after a swipe or scrub.
// Recognize a tap only when one finger starts and finishes on the same link.
function bindReelLinkTaps(signal) {
  const selector = '.reel-recommend [data-feed="open-series"], .mobile-tabbar [data-nav]';
  const passive = { signal, passive: true };
  let tap = null;
  function moved(point) {
    return Math.max(Math.abs(point.clientX - tap.x), Math.abs(point.clientY - tap.y)) >= reelDragThreshold;
  }
  document.addEventListener('touchstart', (event) => {
    tap = null;
    if (event.touches.length !== 1 || dialog.open) return;
    const control = event.target.closest(selector);
    if (!control) return;
    const point = event.touches[0];
    if (document.elementFromPoint(point.clientX, point.clientY)?.closest(selector) !== control) return;
    tap = { control, x: point.clientX, y: point.clientY, time: event.timeStamp };
  }, passive);
  document.addEventListener('pointermove', (event) => {
    if (tap && event.pointerType === 'touch' && moved(event)) tap = null;
  }, passive);
  document.addEventListener('pointercancel', () => { tap = null; }, passive);
  document.addEventListener('touchcancel', () => { tap = null; }, passive);
  document.addEventListener('touchend', (event) => {
    if (!tap) return;
    const { control, time } = tap;
    const point = event.changedTouches[0];
    const eligible = !moved(point) && event.timeStamp - time < 500;
    tap = null;
    if (!eligible || !event.cancelable || event.touches.length || dialog.open) return;
    if (document.elementFromPoint(point.clientX, point.clientY)?.closest(selector) !== control) return;
    event.preventDefault();
    control.click();
  }, { signal, passive: false });
}
function bindReelDrag(feed) {
  const { view, scroll, slides, abort } = feed;
  const options = { signal: abort.signal };
  let drag = null;
  let suppressClick = false;
  let snapTimer;
  if (feed.mode === 'recommend') bindReelLinkTaps(abort.signal);
  function seekAt(clientX) {
    const range = feed.range;
    if (range.disabled || range.hidden) return;
    const bounds = range.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width));
    range.valueAsNumber = fraction * Number(range.max);
    range.dispatchEvent(new Event('input', { bubbles: true }));
  }
  view.addEventListener(
    'pointerdown',
    (event) => {
      if (
        !event.isPrimary ||
        event.button !== 0 ||
        dialog.open ||
        event.target.closest('input, select, textarea, [contenteditable]')
      )
        return;
      suppressClick = false;
      const strip = event.target.closest('.reel-episode-actions');
      // Touch hit correction can nominate a nearby button when the finger is in the gap.
      const hit = strip && event.pointerType === 'touch'
        ? document.elementFromPoint(event.clientX, event.clientY)
        : event.target;
      const button = hit?.closest('[data-feed="open-series"]');
      if (strip) (button || strip).setPointerCapture(event.pointerId);
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        top: scroll.scrollTop,
        index: feed.index,
        strip,
        button,
        axis: null,
      };
    },
    options,
  );
  view.addEventListener(
    'pointermove',
    (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const dy = drag.y - event.clientY;
      if (!drag.axis) {
        const dx = Math.abs(event.clientX - drag.x);
        if (Math.max(dx, Math.abs(dy)) < reelDragThreshold) return;
        if (dx >= Math.abs(dy) && !drag.strip) return;
        drag.axis = dx >= Math.abs(dy) ? 'seek' : 'scroll';
        suppressClick = true;
        if (drag.axis === 'seek') {
          if (!feed.range.disabled) feed.range.setAttribute('data-scrubbing', '');
        } else {
          clearTimeout(snapTimer);
          scroll.classList.add('is-dragging');
          const adjustment = prepareRecommendationStep(feed, Math.sign(dy));
          if (adjustment) {
            drag.index = feed.index;
            drag.top += adjustment;
          }
        }
        view.setPointerCapture(event.pointerId);
      }
      event.preventDefault();
      if (drag.axis === 'seek') {
        seekAt(event.clientX);
        return;
      }
      const previous = slides[Math.max(0, drag.index - 1)].offsetTop;
      const next = slides[clampForward(feed, Math.min(slides.length - 1, drag.index + 1))].offsetTop;
      scroll.scrollTop = Math.max(previous, Math.min(next, drag.top + dy));
    },
    options,
  );
  function finish(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const { index, x, y, axis, strip, button } = drag;
    drag = null;
    const cancelled = event.type === 'pointercancel';
    if (cancelled) suppressClick = true;
    if (!axis) {
      if (strip && !cancelled) {
        // Some devices deliver the final displacement only on release.
        const dx = Math.abs(event.clientX - x);
        const dy = Math.abs(event.clientY - y);
        if (Math.max(dx, dy) >= reelDragThreshold) {
          suppressClick = true;
          if (dx >= dy) seekAt(event.clientX);
        } else if (!button) {
          suppressClick = true;
          seekAt(event.clientX);
        }
      }
      return;
    }
    if (view.hasPointerCapture(event.pointerId)) view.releasePointerCapture(event.pointerId);
    if (axis === 'seek') {
      feed.range.removeAttribute('data-scrubbing');
      if (!cancelled) seekAt(event.clientX);
      return;
    }
    const distance = y - event.clientY;
    const step =
      !cancelled && Math.abs(distance) >= Math.min(65, scroll.clientHeight * 0.12)
        ? Math.sign(distance)
        : 0;
    const target = clampForward(feed, Math.max(0, Math.min(slides.length - 1, index + step)));
    scroll.scrollTo({
      top: slides[target].offsetTop,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
    // Keep snap disabled during the settle, so it cannot pull a short swipe back.
    snapTimer = setTimeout(() => scroll.classList.remove('is-dragging'), 650);
  }
  view.addEventListener('pointerup', finish, options);
  view.addEventListener('pointercancel', finish, options);
  view.addEventListener('dragstart', (event) => event.preventDefault(), options);
  view.addEventListener(
    'click',
    (event) => {
      if (!suppressClick || !event.detail) return;
      suppressClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    { ...options, capture: true },
  );
  abort.signal.addEventListener('abort', () => clearTimeout(snapTimer), { once: true });
}
function clampForward(feed, desired) {
  if (feed.mode !== 'watch' || desired <= feed.index) return desired;
  for (let pos = feed.index; pos < desired; pos++) {
    if (localPaywall(feed.items[pos].show, feed.items[pos].ep)) return pos;
  }
  return desired;
}
function prepareRecommendationStep(feed, direction) {
  const { items, slides, scroll } = feed;
  if (feed.mode !== 'recommend' || items.length < 2) return 0;
  const forward = direction > 0 && feed.index === items.length - 1;
  const backward = direction < 0 && feed.index === 0 && feed.cycled;
  if (!forward && !backward) return 0;

  // Move only the off-screen card. The current video stays mounted, and the
  // next title can slide in from one screen away even on the last card.
  const current = slides[feed.index];
  const oldTop = current.offsetTop;
  const previousScroll = scroll.scrollTop;
  let neighbor;
  if (forward) {
    neighbor = slides.shift();
    slides.push(neighbor);
    items.push(items.shift());
    scroll.append(neighbor);
    feed.index--;
  } else {
    neighbor = slides.pop();
    slides.unshift(neighbor);
    items.unshift(items.pop());
    scroll.prepend(neighbor);
    feed.index++;
  }
  feed.cycled = true;
  const adjustment = current.offsetTop - oldTop;
  scroll.scrollTo({ top: previousScroll + adjustment, behavior: 'instant' });
  reelPoster(neighbor, items[feed.index + direction]);
  feed.view.querySelector('[data-feed=prev]').disabled = false;
  return adjustment;
}
function moveReel(feed, to) {
  const offset = to - feed.index;
  prepareRecommendationStep(feed, Math.sign(offset));
  const idx = clampForward(
    feed,
    Math.max(0, Math.min(feed.index + offset, feed.items.length - 1)),
  );
  if (idx === feed.index) return;
  feed.scroll.scrollTo({
    top: feed.slides[idx].offsetTop,
    behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
  });
}
function reelPoster(slide, { show, ep }) {
  let img = slide.querySelector('.reel-poster');
  if (!img) {
    img = document.createElement('img');
    img.alt = '';
    img.className = 'reel-poster';
    slide.prepend(img);
  }
  const poster = getFeedPoster(show, ep);
  if (img.getAttribute('src') !== poster) img.src = poster;
}
function activateReel(feed, idx) {
  const old = feed.index;
  releaseReelVideo(feed);
  if (old >= 0) {
    feed.slides[old].classList.remove('is-current');
    feed.slides[old].querySelector('.reel-layer')?.remove();
    for (let i = Math.max(0, old - 1); i <= Math.min(old + 1, feed.items.length - 1); i++) {
      if (Math.abs(i - idx) > 1) feed.slides[i].replaceChildren();
    }
  }
  feed.index = idx;
  const { show, ep } = feed.items[idx],
    rec = feed.mode === 'recommend';
  for (let i = Math.max(0, idx - 1); i <= Math.min(idx + 1, feed.items.length - 1); i++)
    reelPoster(feed.slides[i], feed.items[i]);
  const slide = feed.slides[idx];
  slide.classList.add('is-current');
  currentWatch = { show, ep };
  if (rec) {
    resumeRecommendation = String(show.id);
    write('last-recommended', resumeRecommendation, true);
  } else history.replaceState(history.state, '', watchLink(show, ep.number));
  document.title = (rec ? ui('For you') : showTitle(show) + ' · ' + ui('Episode {n}', { n: ep.number })) + ' — LumaReel';
  const v = feed.view;
  if (!rec)
    v.querySelector('.reel-indicator').innerHTML =
      '<span>' + esc(ui('Episode {n}', { n: ep.number })) +
      '</span>' +
      '<span class="reel-desktop-count"> · ' +
      (idx + 1) +
      ' / ' +
      feed.items.length +
      '</span>' +
      '<span class="reel-mobile-show"> / ' +
      esc(showTitle(show)) +
      '</span>';
  v.querySelector('.reel-series-title').textContent = showTitle(show);
  if (rec) {
    v.querySelector('[data-feed=series]').setAttribute('aria-label', ui('Watch {title}', { title: showTitle(show) }));
    v.querySelector('.reel-synopsis').textContent = show.description || '';
  }
  v.querySelector('.reel-line').textContent = rec
    ? genreOf(show) + ' · ' + ui('Episode {n}', { n: ep.number })
    : genreOf(show);
  v.querySelector('[data-feed=prev]').disabled = idx === 0 && !feed.cycled;
  v.querySelector('[data-feed=next]').disabled =
    rec ? feed.items.length === 1 : idx === feed.items.length - 1 || localPaywall(show, ep);
  v.querySelector('.reel-hint').hidden = v.querySelector('[data-feed=next]').disabled;
  syncReelButtons(feed);
  updateCommunityButtons(show);
  void fetchCommunity(show).catch(() => {});
  const layer = document.createElement('div');
  layer.className = 'reel-layer';
  slide.append(layer);
  if (feed.items[idx].pending) {
    const selected = feed.items[idx];
    layer.setAttribute('aria-busy', 'true');
    viewerCatalog.show(show.id).then((detail) => {
      if (mountedReel !== feed || feed.items[feed.index] !== selected) return;
      const episode = detail.episodes.find((item) =>
        item.kind === 'video' && !episodeLocked(detail, item) && safeUrl(item.url));
      if (!episode) throw new Error('No preview is currently available.');
      feed.items[feed.index] = { show: detail, ep: episode };
      slide.dataset.episode = episode.number;
      slide.setAttribute('aria-label', showTitle(detail) + ', episode ' + episode.number);
      activateReel(feed, feed.index);
    }).catch((error) => {
      if (mountedReel !== feed || feed.items[feed.index] !== selected) return;
      layer.removeAttribute('aria-busy');
      reelGate(layer, 'reel', 'Could not load this preview', error.message,
        '<button type="button" class="btn alt" data-feed="retry">Try again</button>');
    });
    return;
  }
  const src = safeUrl(ep.url);
  setReelTime(feed);
  if (localPaywall(show, ep)) {
    void campaignStage('paywall');
    const episodeAction = show.episode_price_points > 0
      ? '<button type="button" class="btn main" data-action="unlock-points" data-scope="episode">' +
        esc(ui('Episode · {n} coins', {n:show.episode_price_points})) + '</button>' : '';
    const points =
      Number.isInteger(show.price_points) && show.price_points > 0
        ? '<button type="button" class="btn alt" data-action="unlock-points" data-scope="show">' +
          esc(ui('Series · {n} coins', {n:show.price_points})) + '</button>'
        : '';
    reelGate(
      layer,
      'lock',
      'Unlock episode ' + ep.number,
      '',
      episodeAction + points + '<a class="btn alt" href="#/library/membership" data-action="membership-from-episode">' + ui('View membership plans') + '</a>',
    );
  } else if (ep.kind !== 'video' || !src) {
    reelGate(layer, 'reel', ui('Video unavailable'));
  } else {
    loadReelVideo(feed, layer, show, ep, src);
  }
}
function reelGate(layer, glyph, title, detail = '', actions = '') {
  layer.innerHTML =
    '<div class="reel-gate"><div><span class="gate-icon">' +
    feedIcon(glyph) +
    '</span><h2>' +
    esc(title) +
    '</h2>' +
    (detail ? '<p>' + esc(detail) + '</p>' : '') +
    actions +
    '</div></div>';
}
const playbackMessages = {
  loading: 'Loading video…',
  buffering: 'The video is buffering. You can retry from this point.',
  offline: 'Network disconnected. Playback can resume when you reconnect.',
  failed: 'Video could not play. Retry from this point.',
};

function paintReelPlayback(playback, state) {
  const element = playback.notice;
  playback.state = state;
  element.hidden = !state;
  element.querySelector('[role=status]').textContent = state ? ui(playbackMessages[state]) : '';
  element.querySelector('button').hidden = state !== 'buffering' && state !== 'failed';
}

function queuePlaybackNotice(feed, playback, state) {
  clearTimeout(playback.timer);
  playback.timer = setTimeout(() => {
    const player = playback.player;
    if (feed.playback !== playback || player.error || player.readyState >= 3 && !player.seeking) return;
    paintReelPlayback(playback, navigator.onLine === false ? 'offline' : state);
  }, 1800);
}

async function retryReelPlayback(feed) {
  const playback = feed.playback;
  if (!playback) {
    activateReel(feed, feed.index);
    return;
  }
  if (playback.retrying) return;
  if (navigator.onLine === false) {
    paintReelPlayback(playback, 'offline');
    return;
  }
  const player = playback.player;
  const { show, ep } = feed.items[feed.index];
  playback.resumeAt = feed.seekTarget ?? playback.resumeAt ?? (player.currentTime || playback.lastTime);
  playback.retrying = true;
  clearTimeout(playback.timer);
  paintReelPlayback(playback, 'loading');
  const request = new AbortController();
  const cancel = () => request.abort();
  const deadline = setTimeout(cancel, 8000);
  playback.abort.signal.addEventListener('abort', cancel, { once: true });
  try {
    const freshShow = await viewerCatalog.show(show.id, { fresh: true, signal: request.signal });
    if (mountedReel !== feed || feed.playback !== playback) return;
    const freshEpisode = freshShow.episodes.find((item) => item.number === ep.number);
    if (!freshEpisode) {
      paintReelPlayback(playback, 'failed');
      return;
    }
    feed.items[feed.index] = { show: freshShow, ep: freshEpisode };
    currentWatch = { show: freshShow, ep: freshEpisode };
    if (episodeLocked(freshShow, freshEpisode) || freshEpisode.kind !== 'video') {
      activateReel(feed, feed.index);
      return;
    }
    const address = safeUrl(freshEpisode.url);
    if (!address) {
      paintReelPlayback(playback, 'failed');
      return;
    }
    playback.reloading = true;
    feed.subtitleCleanup?.();
    player.src = address;
    player.load();
    feed.subtitleCleanup = window.LumaSubtitles?.attach(player, freshEpisode);
    queuePlaybackNotice(feed, playback, 'buffering');
  } catch {
    if (feed.playback === playback) paintReelPlayback(playback, navigator.onLine === false ? 'offline' : 'failed');
  } finally {
    clearTimeout(deadline);
    playback.abort.signal.removeEventListener('abort', cancel);
    playback.retrying = false;
  }
}
function syncReelButtons(feed) {
  const savedNow = saved.has(String(feed.items[feed.index].show.id));
  const save = feed.view.querySelector('[data-feed=save]');
  save.setAttribute('aria-pressed', String(savedNow));
  save.setAttribute('aria-label', ui(savedNow ? 'Remove saved series' : 'Save series'));
  save.innerHTML = feedIcon(savedNow ? 'check' : 'bookmark');
  const mute = feed.view.querySelector('[data-feed=mute]');
  mute.innerHTML = feedIcon(reelMuted ? 'muted' : 'sound');
  mute.setAttribute('aria-label', ui(reelMuted ? 'Unmute' : 'Mute'));
  mute.title = ui(reelMuted ? 'Unmute' : 'Mute');
}
function communityEntry(show) {
  const key = String(show.id);
  if (!communityByShow.has(key))
    communityByShow.set(key, { data: null, fetched: 0, revision: 0, request: null, liking: false });
  return communityByShow.get(key);
}
function communityPath(show, action = '') {
  return '/api/shows/' + encodeURIComponent(show.id) + (action || '/engagement');
}
async function openReelGift(show, ep) {
  dialog.classList.add('reel-gift-dialog');
  dialog.addEventListener('close', () => dialog.classList.remove('reel-gift-dialog'), { once: true });
  modal(
    'reel-gift',
    'Gift this series',
    '<p class="gift-series">' +
      esc(showTitle(show)) +
      '</p><form class="gift-form">' +
      '<label for="reel-gift-points">Gift amount</label><div class="gift-input"><input id="reel-gift-points" type="text" inputmode="numeric" pattern="[0-9]+" maxlength="8" autocomplete="off" placeholder="At least 1" required><span>points</span></div>' +
      '<div class="gift-balance" aria-live="polite">Checking balance…</div><p role="status" class="notice"></p>' +
      '<div class="gift-actions"><button type="submit" class="btn main">Send gift</button>' +
      '<a class="text-link" href="#/rewards" data-gift-recharge hidden>Get points</a></div></form>',
  );
  const form = dialogBody.querySelector('.gift-form');
  const pointsInput = form.querySelector('input'),
    submit = form.querySelector('button');
  const balanceLabel = form.querySelector('.gift-balance'),
    status = form.querySelector('[role=status]');
  const recharge = form.querySelector('[data-gift-recharge]'),
    retryKey = 'pending-gift.' + show.id;
  const pending = read(retryKey, null, true);
  if (pending && Number.isSafeInteger(pending.points)) pointsInput.value = String(pending.points);
  let busy = false;
  recharge.addEventListener('click', () => {
    write('wallet-return', { id: show.id, number: ep.number }, true);
    closeModal();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const val = pointsInput.value.trim(),
      points = Number(val);
    if (!/^\d{1,8}$/.test(val) || !Number.isSafeInteger(points) || points < 1) {
      status.textContent = 'Enter a whole number from 1 to 99,999,999.';
      return;
    }
    let request = read(retryKey, null, true);
    if (!request || request.points !== points || typeof request.request_id !== 'string')
      request = { points, request_id: viewerRequestId() };
    // Submit the same request ID after an interrupted response. The wallet
    // decides whether the prior gift already settled, even if balance is now lower.
    write(retryKey, request, true);
    busy = true;
    submit.disabled = true;
    pointsInput.readOnly = true;
    status.textContent = 'Sending…';
    try {
      const result = await api('/api/wallet/gifts', { show_id: show.id, ...request });
      wallet = result.wallet;
      remove(retryKey, true);
      if (form.isConnected && dialog.open) closeModal();
      notify(result.already_sent ? 'Gift confirmed' : 'Gift sent · ' + points + ' points');
    } catch (err) {
      if (err.code === 'insufficient_points') {
        status.textContent = 'You do not have enough points for this gift.';
        recharge.hidden = false;
      } else status.textContent = err.message || 'Could not confirm this gift. Try again.';
    } finally {
      busy = false;
      submit.disabled = false;
      pointsInput.readOnly = false;
    }
  });
  await refreshWallet();
  if (!form.isConnected) return;
  const available = wallet?.balance;
  balanceLabel.textContent = Number.isSafeInteger(available)
    ? 'Balance · ' + available + ' points'
    : 'Balance unavailable';
  if (available === 0) recharge.hidden = false;
}
function setCommunity(show, data) {
  const entry = communityEntry(show);
  entry.data = data;
  entry.fetched = Date.now();
  updateCommunityButtons(show);
  return data;
}
async function fetchCommunity(show, refresh = false) {
  const entry = communityEntry(show);
  if (entry.writing) return entry.writing;
  if (entry.request) return entry.request;
  if (!refresh && entry.data && Date.now() - entry.fetched < 25000) return entry.data;
  const revision = entry.revision;
  entry.request = api(communityPath(show))
    .then((data) => (entry.revision === revision ? setCommunity(show, data) : entry.data))
    .finally(() => {
      entry.request = null;
    });
  return entry.request;
}
function changeCommunity(show, request) {
  const entry = communityEntry(show);
  const previous = entry.writing || Promise.resolve();
  const write = previous
    .catch(() => {})
    .then(async () => {
      entry.revision++;
      const data = await request();
      return setCommunity(show, data);
    });
  entry.writing = write;
  return write.finally(() => {
    if (entry.writing === write) entry.writing = null;
  });
}
function updateCommunityButtons(show) {
  const feed = mountedReel;
  if (!feed || feed.items[feed.index]?.show.id !== show.id) return;
  const { data, liking } = communityEntry(show);
  function update(name, glyph, count, label) {
    const button = feed.view.querySelector('[data-feed="' + name + '"]');
    if (!button) return;
    const known = Number.isSafeInteger(count);
    button.innerHTML =
      feedIcon(glyph) + (known ? '<span class="reel-count">' + esc(count) + '</span>' : '');
    button.setAttribute('aria-label', ui(label) + (known ? ', ' + count : ''));
    return button;
  }
  const like = update('like', 'like', data?.like_count, data?.liked ? 'Unlike series' : 'Like series');
  like.disabled = liking;
  like.setAttribute('aria-busy', String(liking));
  like.setAttribute('aria-pressed', String(Boolean(data?.liked)));
  update('comments', 'comment', data?.comment_count, 'Comments');
}
async function toggleReelLike(show) {
  const entry = communityEntry(show);
  if (entry.liking) return;
  entry.liking = true;
  updateCommunityButtons(show);
  try {
    const data = await fetchCommunity(show);
    await changeCommunity(show, () => api(communityPath(show, '/like'), { liked: !data.liked }));
  } catch (err) {
    notify(err.message || 'Could not update like');
  } finally {
    entry.liking = false;
    updateCommunityButtons(show);
  }
}
function commentRows(data) {
  if (!data.comments?.length) return '<p class="comment-empty">No comments yet.</p>';
  return data.comments
    .map((item) => {
      const stamp = new Date(item.created_at);
      const date = Number.isNaN(stamp.getTime())
        ? ''
        : stamp.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
      return (
        '<article class="comment-row"><p>' +
        esc(item.text) +
        '</p><time>' +
        esc(date) +
        '</time></article>'
      );
    })
    .join('');
}
async function openReelComments(show) {
  dialog.classList.add('reel-comments');
  modal(
    'reel-comments',
    'Comments',
    '<p class="comment-series">' +
      esc(showTitle(show)) +
      '</p>' +
      '<div class="comment-list" aria-live="polite"><p>Loading comments…</p></div>' +
      '<form class="comment-form"><label for="reel-comment">Add a comment</label>' +
      '<textarea id="reel-comment" maxlength="280" rows="2" required placeholder="Write a comment"></textarea>' +
      '<div class="comment-actions"><span role="status"></span><button type="submit" class="btn main">Post</button></div></form>',
  );
  const form = dialogBody.querySelector('.comment-form'),
    input = form.querySelector('textarea');
  const list = dialogBody.querySelector('.comment-list'),
    status = form.querySelector('[role=status]');
  const state = communityEntry(show);
  let pending = null,
    busy = false;
  dialog.addEventListener('close', () => dialog.classList.remove('reel-comments'), { once: true });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const text = input.value.trim();
    if (!text) {
      status.textContent = 'Write a comment first.';
      input.focus();
      return;
    }
    if (!pending || pending.text !== text) {
      pending = { text, request_id: viewerRequestId() };
    }
    busy = true;
    input.readOnly = true;
    form.querySelector('button').disabled = true;
    status.textContent = 'Posting…';
    try {
      const updated = await changeCommunity(show, () => api(communityPath(show, '/comments'), pending));
      list.innerHTML = commentRows(updated);
      list.scrollTop = 0;
      pending = null;
      input.value = '';
      status.textContent = 'Posted';
    } catch (err) {
      status.textContent = err.message || 'Could not post. Try again.';
    } finally {
      busy = false;
      input.readOnly = false;
      form.querySelector('button').disabled = false;
    }
  });
  try {
    const data = await fetchCommunity(show, true);
    if (data) list.innerHTML = commentRows(state.data || data);
  } catch {
    list.innerHTML = '<p class="comment-empty">Comments could not be loaded.</p>';
  }
}
function seekReelTo(feed, seconds) {
  const player = feed.video;
  if (!player || !Number.isFinite(player.duration)) return;
  const target = Math.max(0, Math.min(seconds, player.duration));
  clearTimeout(feed.seekTimer);
  feed.seekTarget = target;
  let attempts = 0;
  const started = performance.now();
  function settle() {
    if (feed.video !== player || feed.seekTarget !== target) return;
    const difference = player.currentTime - target;
    const reached =
      attempts > 0 && !player.seeking && difference > -0.08 && difference < (player.paused ? 0.08 : 1);
    if (reached || performance.now() - started > 15000 || (!player.seeking && attempts >= 4)) {
      feed.seekTarget = null;
      setReelTime(feed);
      return;
    }
    // Some media backends accept currentTime during metadata/another seek, then
    // silently reset it to the start. Wait for a frame and verify the settled time.
    if (player.readyState >= 2 && !player.seeking && player.seekable.length) {
      player.currentTime = target;
      attempts++;
    }
    feed.seekTimer = setTimeout(settle, 180);
  }
  settle();
  setReelTime(feed);
}
function setReelTime(feed) {
  const player = feed.video,
    range = feed.range,
    label = feed.view.querySelector('.reel-clock');
  const playable = player && Number.isFinite(player.duration) && player.duration > 0;
  const progressOwner = feed.mode === 'recommend' ? range.parentElement : range;
  range.hidden = !player;
  range.disabled = label.hidden = !playable;
  if (!playable) {
    range.removeAttribute('data-scrubbing');
    progressOwner.style.setProperty('--progress', '0%');
    range.max = '0';
    range.value = '0';
    range.removeAttribute('aria-valuetext');
    label.textContent = '';
    return;
  }
  const cur = feed.seekTarget ?? player.currentTime;
  range.max = String(player.duration);
  range.value = String(cur);
  progressOwner.style.setProperty('--progress', (cur / player.duration) * 100 + '%');
  range.setAttribute('aria-valuetext', feedTime(cur) + ' of ' + feedTime(player.duration));
  label.textContent = feedTime(cur) + ' / ' + feedTime(player.duration);
}
async function playReel(feed, player) {
  try {
    await player.play();
  } catch (error) {
    if (feed.video !== player || error.name === 'AbortError') return;
    if (error.name === 'NotAllowedError' && !player.muted) {
      player.muted = true;
      reelMuted = true;
      syncReelButtons(feed);
      try {
        await player.play();
      } catch {}
    }
    if (player.paused) feed.slides[feed.index].querySelector('.paused-icon')?.removeAttribute('hidden');
  }
}
function loadReelVideo(feed, layer, show, ep, src) {
  layer.innerHTML =
    '<video class="reel-movie" playsinline disablepictureinpicture preload="metadata"></video>' +
    '<div class="reel-shade"></div><button class="reel-hit" type="button" data-feed="toggle" aria-label="' + ui('Play or pause video') + '"><span class="paused-icon" hidden>' +
    feedIcon('play') +
    '</span></button><div class="reel-recovery" hidden><p role="status"></p>' +
    '<button class="btn alt" type="button" data-feed="retry">' + esc(ui('Try again')) + '</button></div>';
  const player = layer.querySelector('video');
  feed.video = activeVideo = player;
  setReelTime(feed);
  player.poster = getFeedPoster(show, ep);
  player.defaultMuted = reelMuted;
  player.muted = reelMuted;
  const restart = restartReelOnce?.id === show.id && restartReelOnce.number === ep.number;
  if (restart) restartReelOnce = null;
  const restore =
    feed.restorePreview?.showId === String(show.id) && feed.restorePreview.episode === ep.number
      ? feed.restorePreview
      : null;
  feed.restorePreview = null;
  const old = restart ? null : progress[show.id],
    marker = layer.querySelector('.paused-icon');
  let firstMetadata = true;
  const playback = feed.playback = {
    player, notice: layer.querySelector('.reel-recovery'), abort: new AbortController(),
    timer: null, resumeAt: null, lastTime: 0, state: '', wantsPlay: restore?.playing !== false,
    retrying: false, reloading: false,
  };
  const options = { signal: playback.abort.signal };
  player.addEventListener(
    'loadedmetadata',
    () => {
      if (feed.video !== player) return;
      if (playback.reloading) {
        const at = playback.resumeAt;
        playback.reloading = false;
        playback.resumeAt = null;
        if (at > 0 && Number.isFinite(player.duration)) {
          player.currentTime = Math.min(at, player.duration);
          seekReelTo(feed, at);
        }
        if (playback.wantsPlay && !document.hidden && !dialog.open) void playReel(feed, player);
      } else if (firstMetadata && restore && Number.isFinite(player.duration))
        seekReelTo(feed, restore.time);
      else if (firstMetadata && old?.number === ep.number && old.time > 2 && old.time < player.duration - 2)
        seekReelTo(feed, old.time);
      firstMetadata = false;
      setReelTime(feed);
    },
    options,
  );
  player.addEventListener('play', () => {
    void campaignStage('watch');
    if (feed.video === player) {
      playback.wantsPlay = true;
      marker.hidden = true;
      rememberEpisode(show, ep, feed.seekTarget ?? player.currentTime);
    }
  }, options);
  player.addEventListener('pause', () => {
    if (feed.video === player) {
      if (!playback.reloading && !player.error) playback.wantsPlay = false;
      marker.hidden = false;
      if (!playback.reloading) updateProgress(true);
    }
  }, options);
  player.addEventListener('timeupdate', () => {
    if (feed.video === player) {
      if (!playback.reloading && !player.error && player.readyState > 0)
        playback.lastTime = feed.seekTarget ?? player.currentTime;
      setReelTime(feed);
      if (!playback.reloading) updateProgress();
    }
  }, options);
  player.addEventListener('ended', () => {
    if (feed.video !== player || (feed.mode === 'recommend' && feed.range.hasAttribute('data-scrubbing'))) return;
    if ((feed.mode === 'recommend' && feed.items.length > 1) || feed.index < feed.items.length - 1)
      moveReel(feed, feed.index + 1);
    else {
      rememberEpisode(show, ep, 0);
      marker.hidden = false;
    }
  }, options);
  for (const event of ['waiting', 'stalled']) {
    player.addEventListener(event, () => {
      if (playback.wantsPlay || playback.reloading) queuePlaybackNotice(feed, playback, 'buffering');
    }, options);
  }
  const ready = () => {
    if (player.error || playback.retrying) return;
    clearTimeout(playback.timer);
    paintReelPlayback(playback, '');
  };
  player.addEventListener('playing', ready, options);
  player.addEventListener('canplay', ready, options);
  player.addEventListener('error', () => {
    if (feed.playback !== playback) return;
    clearTimeout(playback.timer);
    playback.resumeAt = feed.seekTarget ?? playback.resumeAt ?? (player.currentTime || playback.lastTime);
    paintReelPlayback(playback, navigator.onLine === false ? 'offline' : 'failed');
  }, options);
  window.addEventListener('offline', () => {
    if (playback.wantsPlay || player.readyState < 2) paintReelPlayback(playback, 'offline');
  }, options);
  window.addEventListener('online', () => {
    if (playback.state !== 'offline') return;
    if (!player.error && player.readyState >= 3 && !player.seeking) paintReelPlayback(playback, '');
    else void retryReelPlayback(feed);
  }, options);
  player.src = src;
  feed.subtitleCleanup = window.LumaSubtitles?.attach(player, ep);
  queuePlaybackNotice(feed, playback, 'loading');
  if (restore?.playing === false) marker.hidden = false;
  else void playReel(feed, player);
}
function showReelEpisodes(feed) {
  const { show, ep } = feed.items[feed.index];
  const wasPlaying = !feed.video?.paused;
  const hosted = show.episodes.filter((entry) => entry.kind === 'video').length;
  const groups = [];
  for (let i = 0; i < show.episodes.length; i += 30) groups.push(show.episodes.slice(i, i + 30));
  let pageIndex = Math.max(0, Math.floor(show.episodes.indexOf(ep) / 30));
  const episodeButtons = (page) =>
    groups[page]
      .map((entry, offset) => {
        const i = page * 30 + offset;
        const locked = episodeLocked(show, entry);
        const purchased = !locked && entry.kind === 'video' && show.unlocked_episodes?.includes(entry.number);
        const label = entry.kind !== 'video'
          ? ui('Episode {n}, unavailable', { n: entry.number })
          : 'Episode ' + entry.number + (locked ? ', locked' : purchased ? ', purchased' : '');
        return (
          '<button type="button" class="episode" data-reel-choose="' +
          i +
          '" aria-label="' +
          esc(label) +
          '" ' +
          (entry.number === ep.number ? 'aria-current="page"' : '') +
          '>' +
          esc(String(entry.number).padStart(2, '0')) +
          (locked ? feedIcon('lock') : purchased ? feedIcon('check') : '') +
          '</button>'
        );
      })
      .join('');
  dialog.classList.add('episodes-drawer');
  modal(
    'episodes',
    showTitle(show),
    '<p class="drawer-sub">' +
      epCount(show) +
      ' of ' +
      total(show) +
      ' episodes listed · ' +
      hosted +
      ' on LumaReel</p>' +
      (groups.length > 1
        ? '<div class="episode-ranges" role="group" aria-label="Episode groups">' +
          groups
            .map(
              (group, i) =>
                '<button type="button" data-episode-range="' +
                i +
                '" aria-pressed="' +
                (i === pageIndex) +
                '">' +
                esc(group[0].number) +
                '–' +
                esc(group[group.length - 1].number) +
                '</button>',
            )
            .join('') +
          '</div>'
        : '') +
      '<div class="episode-grid">' +
      episodeButtons(pageIndex) +
      '</div>',
  );
  dialogBody.querySelector('.episode-ranges')?.addEventListener('click', (event) => {
    const range = event.target.closest('[data-episode-range]');
    if (!range) return;
    pageIndex = Number(range.dataset.episodeRange);
    dialogBody
      .querySelectorAll('[data-episode-range]')
      .forEach((item) => item.setAttribute('aria-pressed', String(item === range)));
    dialogBody.querySelector('.episode-grid').innerHTML = episodeButtons(pageIndex);
  });
  dialogBody.querySelector('.episode-grid').addEventListener('click', (event) => {
    const button = event.target.closest('[data-reel-choose]');
    if (!button) return;
    const index = Number(button.dataset.reelChoose);
    closeModal();
    if (feed.mode === 'recommend') enterRecommendedSeries(feed, show.episodes[index].number, wasPlaying);
    else if (index !== feed.index) {
      // Recreate the scroller for an explicit jump. A mobile fling can still be
      // settling when the drawer opens and would otherwise undo the choice.
      history.replaceState(history.state, '', watchLink(show, show.episodes[index].number));
      renderRoute();
    }
  });
  dialog.addEventListener('close', () => dialog.classList.remove('episodes-drawer'), { once: true });
}
function pauseReelForModal() {
  const feed = mountedReel;
  if (!feed?.video || feed.video.paused || dialog.open) return;
  const player = feed.video;
  player.pause();
  dialog.addEventListener(
    'close',
    () => {
      if (
        mountedReel === feed &&
        !feed.exitNavigating &&
        feed.video === player &&
        !dialog.open &&
        !document.hidden
      )
        void playReel(feed, player);
    },
    { once: true },
  );
}
async function shareReel(show, ep) {
  const url = new URL('/', location.origin);
  url.searchParams.set('show', show.id);
  url.searchParams.set('ep', ep.number);
  try {
    await navigator.clipboard.writeText(url.href);
    notify('Episode link copied');
  } catch {
    modal(
      'share',
      'Share this episode',
      '<label>Episode link<input type="text" class="reel-share-link" readonly value="' +
        esc(url.href) +
        '"></label>',
    );
    dialogBody.querySelector('input').select();
  }
}
function leaveReel(feed) {
  feed.exitNavigating = true;
  closeModal();
  const knownReferrer =
    Boolean(document.referrer) && history.length > 1 && !landing.searchParams.has('order');
  if (history.state?.reelFrom || knownReferrer) history.back();
  else location.hash = '#/';
}

function exitPicks() {
  return catalog.shows
    .filter((s) => epCount(s) > 0)
    .sort((a, b) => (Number(a.source_rank) || Infinity) - (Number(b.source_rank) || Infinity))
    .slice(0, 5);
}

function showReelExit(feed) {
  if (dialog.open || feed.exitNavigating) return;
  const picks = exitPicks();
  if (!picks.length) {
    leaveReel(feed);
    return;
  }
  // Freeze an in-flight drag on the current episode before it can change the
  // selection behind the dialog. The media element stays mounted on dismissal.
  feed.scroll.scrollTo({ top: feed.slides[feed.index].offsetTop, behavior: 'instant' });
  const loop = picks.length > 1;
  const slots = loop ? [picks.length - 1, ...picks.map((_, i) => i), 0] : [0];
  const cards = slots
    .map((index, position) => {
      const show = picks[index];
      const clone = loop && (position === 0 || position === slots.length - 1);
      return (
        '<button type="button" class="reel-exit-card" data-reel-exit-pick="' +
        index +
        '" data-show="' +
        esc(show.id) +
        '" aria-label="' +
        esc('Play ' + showTitle(show)) +
        '"' +
        (clone ? ' tabindex="-1" aria-hidden="true"' : '') +
        '>' +
        '<span class="reel-exit-cover">' +
        artwork(show, false) +
        '</span>' +
        '<span class="reel-exit-title">' +
        esc(showTitle(show)) +
        '</span></button>'
      );
    })
    .join('');
  const controls = loop
    ? '<button class="reel-exit-arrow previous" data-reel-exit="prev" type="button" aria-label="Previous recommendation">' +
      feedIcon('left') +
      '</button>' +
      '<button class="reel-exit-arrow next" data-reel-exit="next" type="button" aria-label="Next recommendation">' +
      feedIcon('right') +
      '</button>'
    : '';
  dialog.classList.add('reel-exit-sheet');
  modal(
    'reel-exit',
    'You might also like',
    '<div class="reel-exit-recs">' +
      controls +
      '<div class="reel-exit-track' +
      (loop ? '' : ' single') +
      '" tabindex="0" role="group" aria-label="Recommended series">' +
      cards +
      '</div></div><button type="button" class="btn main reel-exit-play" data-reel-exit="play">' +
      feedIcon('play') +
      'Play now</button><div class="reel-exit-foot">' +
      '<button class="reel-exit-leave" data-reel-exit="leave" type="button" aria-label="Leave player" title="Leave player">' +
      feedIcon('close') +
      '</button><button class="reel-exit-stay" data-reel-exit="stay" type="button">Continue watching</button></div>',
  );
  const track = dialogBody.querySelector('.reel-exit-track');
  const items = [...track.querySelectorAll('.reel-exit-card')];
  const cta = dialogBody.querySelector('[data-reel-exit=play]');
  let position = loop ? 1 : 0;
  let settleTimer = 0;
  const listener = new AbortController();
  const opts = { signal: listener.signal };
  function highlight(pos) {
    position = pos;
    items.forEach((item, i) => {
      item.classList.toggle('active', i === pos);
      if (i === pos) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    });
    const show = picks[slots[pos]];
    cta.title = 'Play ' + showTitle(show);
    cta.dataset.show = String(show.id);
  }
  function center(pos, smooth = false) {
    const left = items[pos].offsetLeft - (track.clientWidth - items[pos].offsetWidth) / 2;
    track.scrollTo({ left, behavior: smooth ? 'smooth' : 'instant' });
    if (!smooth) highlight(pos);
  }
  function nearest() {
    const mid = track.scrollLeft + track.clientWidth / 2;
    let best = 0,
      distance = Infinity;
    items.forEach((item, i) => {
      const dx = Math.abs(item.offsetLeft + item.offsetWidth / 2 - mid);
      if (dx < distance) {
        best = i;
        distance = dx;
      }
    });
    return best;
  }
  function settle() {
    const pos = nearest();
    if (loop && pos === 0) center(picks.length);
    else if (loop && pos === slots.length - 1) center(1);
    else highlight(pos);
  }
  function step(direction) {
    if (!loop) return;
    let pos = nearest();
    if (pos === 0) {
      pos = picks.length;
      center(pos);
    } else if (pos === slots.length - 1) {
      pos = 1;
      center(pos);
    }
    center(pos + direction, !matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function choose(show) {
    const number = show.first_episode_number || 1;
    feed.exitNavigating = true;
    restartReelOnce = { id: show.id, number };
    closeModal();
    history.replaceState(history.state, '', watchLink(show, number));
    renderRoute();
  }
  center(position);
  const size = new ResizeObserver(() => center(position));
  size.observe(track);
  track.addEventListener(
    'scroll',
    () => {
      highlight(nearest());
      clearTimeout(settleTimer);
      settleTimer = setTimeout(settle, 150);
    },
    opts,
  );
  dialogBody.addEventListener(
    'click',
    (event) => {
      const pick = event.target.closest('[data-reel-exit-pick]');
      if (pick) {
        choose(picks[Number(pick.dataset.reelExitPick)]);
        return;
      }
      const action = event.target.closest('[data-reel-exit]')?.dataset.reelExit;
      if (action === 'play') choose(picks[slots[nearest()]]);
      else if (action === 'stay') closeModal();
      else if (action === 'leave') leaveReel(feed);
      else if (action === 'next' || action === 'prev') step(action === 'next' ? 1 : -1);
    },
    opts,
  );
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        step(event.key === 'ArrowRight' ? 1 : -1);
      }
    },
    opts,
  );
  dialog.addEventListener(
    'close',
    () => {
      listener.abort();
      clearTimeout(settleTimer);
      size.disconnect();
      dialog.classList.remove('reel-exit-sheet');
    },
    { once: true },
  );
}
function handleReelAction(feed, action) {
  const { show, ep } = feed.items[feed.index];
  if (action === 'back') {
    if (feed.mode === 'watch' && !feed.previewOrigin) showReelExit(feed);
    else leaveReel(feed);
  } else if (action === 'following') {
    followingOpen = true;
    renderFollowing();
  } else if (action === 'search') {
    if (matchMedia('(max-width: 680px), (hover: none) and (pointer: coarse)').matches)
      location.hash = '#/search/for-you';
    else openSearch();
  } else if (action === 'like') void toggleReelLike(show);
  else if (action === 'comments') void openReelComments(show);
  else if (action === 'gift') void openReelGift(show, ep);
  else if (action === 'prev' || action === 'next')
    moveReel(feed, feed.index + (action === 'next' ? 1 : -1));
  else if (action === 'toggle') {
    if (feed.video?.paused) void playReel(feed, feed.video);
    else feed.video?.pause();
  } else if (action === 'mute') {
    reelMuted = !reelMuted;
    if (feed.video) feed.video.muted = reelMuted;
    syncReelButtons(feed);
  } else if (action === 'save') {
    toggleSaved(show.id);
    syncReelButtons(feed);
  } else if (action === 'share') void shareReel(show, ep);
  else if (action === 'episodes' || action === 'episodes-list') {
    if (feed.items[feed.index].pending) enterRecommendedSeries(feed, ep.number);
    else showReelEpisodes(feed);
  }
  else if (action === 'series' || action === 'open-series') enterRecommendedSeries(feed, ep.number);
  else if (action === 'retry') void retryReelPlayback(feed);
}
