'use strict';

function withCatalogCategories(catalog) {
  if (Array.isArray(catalog.categories)) return catalog;
  const legacyNames = {
    romance: ['爱情', 'Romance'], family: ['家庭', 'Familia'],
    workplace: ['职场', 'Mundo laboral'], drama: ['剧情', 'Drama'],
  };
  const categories = new Map();
  const shows = catalog.shows.map((show) => {
    const ids = new Set();
    for (const term of [show.genre, ...(Array.isArray(show.tags) ? show.tags : [])]) {
      if (typeof term !== 'string' || !term.trim()) continue;
      const name = term.trim(), id = name.toLowerCase();
      ids.add(id);
      if (!categories.has(id)) {
        const known = Object.hasOwn(legacyNames, id) ? legacyNames[id] : [name, name];
        categories.set(id, { id, labels: { en: name, 'zh-CN': known[0], es: known[1] } });
      }
    }
    return { ...show, category_ids: [...ids] };
  });
  return { ...catalog, shows, categories: [...categories.values()] };
}

// Private responses live only in this page. Invalidation replaces the map so
// a slow response from before checkout cannot put an old entitlement back.
function createViewerCatalog(request) {
  let pending = new Map();
  let values = new Map();
  let grants = { unlocked: [], episodes: {} };
  let legacy = false;

  async function read(key, select, { fresh = false, signal } = {}) {
    if (fresh) {
      pending.delete(key);
      values.delete(key);
    }
    const saved = values.get(key);
    if (saved && Date.now() < saved.until) return saved.value;
    const previous = pending.get(key);
    if (previous && !previous.signal?.aborted) return previous.task;
    const owner = pending;
    const current = {signal, task: null};
    current.task = request(key, undefined, signal).then((reply) => {
      if (owner !== pending || owner.get(key) !== current) return read(key, select);
      const value = select(reply);
      const memberExpiry = Date.parse(value?.membership_expires_at);
      const cacheUntil = Date.now() + 30000;
      values.set(key, { value, until: Number.isFinite(memberExpiry) ? Math.min(cacheUntil, memberExpiry) : cacheUntil });
      return value;
    }).finally(() => {
      if (owner.get(key) === current) owner.delete(key);
    });
    owner.set(key, current);
    return current.task;
  }

  function readLegacy(options) {
    return read('/api/catalog', (data) => {
      const byId = new Map();
      const unlocked = [];
      const purchases = Object.create(null);
      const shows = data.shows.map((detail) => {
        const { episodes, unlocked_episodes, unlocked: pass, ...summary } = detail;
        const id = String(detail.id);
        byId.set(id, detail);
        if (pass) unlocked.push(id);
        const videos = episodes.filter((ep) => ep.kind === 'video');
        const available = videos.filter((ep) => !ep.locked && ep.url);
        const free = episodes.filter((ep) => ep.free);
        purchases[id] = available.filter((ep) =>
          unlocked_episodes ? unlocked_episodes.includes(ep.number) : ep.unlocked && !pass).map((ep) => ep.number);
        return {
          ...summary, episode_count: episodes.length,
          episode_ranges: episodes.map((ep) => [ep.number, ep.number]),
          first_episode_number: episodes[0]?.number, first_video_number: videos[0]?.number,
          preview_number: available.find((ep) => ep.free)?.number,
          free_count: free.length, first_free_number: free[0]?.number,
        };
      });
      grants = { unlocked, episodes: purchases };
      return { summary: { ...data, shows }, byId };
    }, options);
  }

  return {
    async summaries() {
      if (!legacy) {
        try {
          return await request('/api/catalog/summaries');
        } catch (error) {
          if (error.status !== 404) throw error;
          legacy = true;
        }
      }
      return (await readLegacy()).summary;
    },
    access: async () => {
      if (!legacy) return read('/api/viewer/access', (data) => (grants = data));
      await readLegacy();
      return grants;
    },
    show: async (id, options) => {
      if (!legacy) return read('/api/catalog/shows/' + encodeURIComponent(id), (data) => data.show, options);
      const show = (await readLegacy(options)).byId.get(String(id));
      if (!show) throw Object.assign(new Error('Series unavailable.'), { code: 'not_found' });
      return show;
    },
    pass: (id) => grants.unlocked.includes(String(id)),
    singles: (id) => Object.hasOwn(grants.episodes, id) ? grants.episodes[id] : [],
    invalidate() {
      pending = new Map();
      values = new Map();
      grants = { unlocked: [], episodes: {} };
    },
  };
}
