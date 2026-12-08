'use strict';

// Handlers are attached only to the mobile page or dialog that owns them.
const LumaMobileHome = (() => {
  function dailyPicks(chart) {
    const ranked = chart.length ? chart : shelfShows('picks');
    return ranked.slice(0, 10);
  }

  let featuredOffset = 0;

  function updateFeaturedButtons(track) {
    const controls = track.closest('.featured-shelf').querySelector('.featured-controls');
    const [previous, next] = controls.querySelectorAll('button');
    const range = track.scrollWidth - track.clientWidth;
    controls.hidden = range < 2;
    previous.disabled = track.scrollLeft < 2;
    next.disabled = track.scrollLeft >= range - 2;
  }

  function enhanceHome(picks, releases) {
    const track = main.querySelector('.featured-track');
    if (track) {
      track.scrollLeft = featuredOffset;
      updateFeaturedButtons(track);
      track.addEventListener('scroll', () => {
        featuredOffset = track.scrollLeft;
        updateFeaturedButtons(track);
      }, { passive: true });
      track.closest('.featured-shelf').querySelector('.featured-controls').addEventListener('click', (event) => {
        const step = Number(event.target.closest('button')?.dataset.featuredStep);
        if (!step) return;
        const [first, second] = track.children;
        const stride = second.offsetLeft - first.offsetLeft;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        track.scrollBy({ left: step * stride, behavior: reduced ? 'instant' : 'smooth' });
      });
    }
    main.querySelectorAll('.pick-grid .card-link').forEach((link, i) => {
      link.setAttribute('aria-label', ui('Watch {title}, {genre}', { title: showTitle(picks[i]), genre: genreOf(picks[i]) }));
    });
    main.querySelectorAll('.release-strip .card-link').forEach((link, i) => {
      const summary = document.createElement('small');
      summary.className = 'mobile-release-caption';
      summary.textContent = releases[i].original_title || genreOf(releases[i]);
      link.append(summary);
      const affordance = document.createElement('span');
      affordance.className = 'mobile-release-play';
      affordance.setAttribute('aria-hidden', 'true');
      affordance.innerHTML = icon('play');
      link.append(affordance);
    });
  }

  window.addEventListener('resize', () => {
    const track = document.querySelector('.featured-track');
    if (track) updateFeaturedButtons(track);
  });

  function expandedShelf(kind, limit) {
    const base = shelfShows(kind);
    const key = kind === 'new' ? 'release' : 'pick';
    return base
      .flatMap((show) => {
        const slots = show[key + '_slots'];
        const order = show[key + '_order'];
        const positions = Array.isArray(slots) ? slots.filter(Number.isInteger) : [];
        return (positions.length ? positions : [Number.isInteger(order) ? order : Infinity]).map((slot) => ({
          show,
          slot,
        }));
      })
      .sort((a, b) => a.slot - b.slot)
      .slice(0, limit)
      .map((entry) => entry.show);
  }

  function backFromSearch() {
    // The Navigation API exposes same-origin entries only. A fresh deep link returns to the catalog.
    const nav = window.navigation;
    const previous = nav?.currentEntry ? nav.entries()[nav.currentEntry.index - 1] : null;
    if (previous?.url && new URL(previous.url).origin === location.origin) history.back();
    else location.hash = ['for-you', 'browse'].includes(routeParts()[1]) ? '/' + routeParts()[1] : '/';
  }

  function addLanguagePicker(header) {
    const picker = document.querySelector('.topbar .language-picker').cloneNode(true);
    picker.querySelector('select').value = uiLanguage;
    header.append(picker);
  }

  function renderSearch() {
    document.title = ui('Search') + ' — LumaReel';
    const chart = catalog.shows
      .filter((s) => Number.isInteger(s.source_rank) && s.source_rank > 0)
      .sort((a, b) => a.source_rank - b.source_rank);
    const hot = dailyPicks(chart);
    const pool = shelfShows('picks');
    let start = 0;
    const remembered = history.state?.mobileSearch || '';
    main.innerHTML =
      '<section class="mobile-search-page" aria-label="' + ui('Search series') + '"><form class="mobile-search-form" role="search">' +
      '<button type="button" class="search-back" aria-label="' + ui('Back') + '">' +
      icon('left') +
      '</button><label class="search-input">' +
      icon('search') +
      '<input type="search" id="mobile-search-query" aria-label="' + ui('Title or genre') + '" autocomplete="off" placeholder="' + ui('Search series') + '" enterkeyhint="search"></label>' +
      '<button type="submit" class="search-submit">' + ui('Search') + '</button></form><div class="search-body"></div></section>';
    const form = main.querySelector('.mobile-search-form');
    addLanguagePicker(form);
    const field = form.querySelector('input');
    const body = main.querySelector('.search-body');
    function drawDefault() {
      const display = Array.from(
        { length: Math.min(3, pool.length) },
        (_, i) => pool[(start + i) % pool.length],
      );
      const trends = display
        .map((s) => '<a href="' + esc(watchLink(s)) + '">' + esc(showTitle(s)) + '</a>')
        .join('');
      const ranks = hot
        .map(
          (s, i) =>
            '<a class="hot-result" href="' +
            esc(watchLink(s)) +
            '"><b>' +
            esc(String(s.source_rank || i + 1)) +
            '</b><strong>' +
            esc(showTitle(s)) +
            '</strong><small>' +
            esc(genreOf(s)) +
            '</small></a>',
        )
        .join('');
      body.innerHTML =
        '<section class="search-trends"><header><h2>' + ui('Trending searches') + '</h2>' +
        (pool.length > 3
          ? '<button type="button" data-trends-refresh aria-label="' + ui('More trending searches') + '">↻</button>'
          : '') +
        '</header><div class="trend-items">' +
        trends +
        '</div></section><section class="search-hots"><h2>' + ui('Popular now') + '</h2>' +
        ranks +
        '</section>';
    }
    function submit(query, record = true) {
      const key = query.trim();
      if (record) history.replaceState({ ...history.state, mobileSearch: key, mobileSearchDraft: query }, '', location.href);
      if (!key) {
        drawDefault();
        return;
      }
      body.innerHTML = '<h2>' + ui('Search results') + '</h2><div class="search-results">' + searchResults(key) + '</div>';
    }
    const draft = history.state?.mobileSearchDraft ?? remembered;
    if (remembered) submit(remembered, false);
    else drawDefault();
    field.value = draft;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submit(field.value);
      field.blur();
    });
    form.querySelector('.search-back').addEventListener('click', backFromSearch);
    field.addEventListener('input', () => {
      if (!field.value.trim()) submit('');
      else history.replaceState({ ...history.state, mobileSearchDraft: field.value }, '', location.href);
    });
    body.addEventListener('click', (event) => {
      if (event.target.closest('[data-trends-refresh]')) {
        start = (start + 3) % pool.length;
        drawDefault();
      }
    });
  }
  function renderBrowse() {
    document.title = ui('Browse series') + ' — LumaReel';
    let active = currentCategory('browseCategory');
    main.innerHTML =
      '<section class="mobile-browse-page"><header class="mobile-browse-head"><button type="button" class="browse-back" aria-label="' + ui('Back') + '">' +
      icon('left') +
      '</button><h1>' + ui('Browse series') + '</h1><a href="#/search/browse" aria-label="' + ui('Search series') + '">' +
      icon('search') +
      '</a></header>' +
      '<div class="browse-genres" role="group" aria-label="' + ui('Categories') + '"></div><div class="browse-grid"></div></section>';
    const filters = main.querySelector('.browse-genres');
    addLanguagePicker(main.querySelector('.mobile-browse-head'));
    const grid = main.querySelector('.browse-grid');
    filters.innerHTML = categoryButtons(active, 'browse-category');
    function draw() {
      for (const button of filters.querySelectorAll('button'))
        button.setAttribute('aria-pressed', String(button.dataset.category === active));
      grid.innerHTML = filteredGrid(shelfShows('picks').filter((show) => inCategory(show, active)));
    }
    filters.addEventListener('click', (event) => {
      const button = event.target.closest('[data-category]');
      if (!button) return;
      active = button.dataset.category;
      history.replaceState({ ...history.state, browseCategory: active }, '', location.href);
      draw();
      button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    main.querySelector('.browse-back').addEventListener('click', backFromSearch);
    draw();
  }
  return { enhanceHome, expandedShelf, renderSearch, renderBrowse };
})();
