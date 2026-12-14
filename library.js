// The library tab: everything you've saved. Home, search and filters, collections (folders that open
// into a stack), and an empty state. Mounted with injected dependencies so tests can drive it.
(function (root) {
  'use strict';
  const S = root.Stash, K = root.StashKinds, U = root.StashUI;
  const { h } = U;
  const VIEW_KEY = 'stash:view';

  // deps: { chrome, useHash (true in the real page), prefs (localStorage-like) }
  function mount(container, deps) {
    const { chrome } = deps;
    const store = S.createStore(chrome.storage && chrome.storage.local);
    const prefs = deps.prefs || null;
    let items = [], collections = [], thumbs = {}, loaded = false, loadError = null;
    // A page picture if one was captured, otherwise the kind colour and icon.
    const pictureOr = (item, cls, iconSize) => {
      const el = h('div', { class: cls, dataset: { kind: item.kind } });
      if (thumbs[item.url]) { el.classList.add('has-thumb'); el.append(h('img', { src: thumbs[item.url], alt: '', loading: 'lazy', decoding: 'async' })); }
      else el.append(U.svg(K.kindIcon(item.kind, iconSize)));
      return el;
    };
    let route = parseRoute(deps.useHash ? root.location.hash : (deps.initialRoute || '#/'));
    let openSheet = null; // url of the save opened in a collection stack
    let showAllSites = false, showAllMonths = false;
    // Counts are dials (ui.js): each place remembers the number it last showed, so when a render
    // changes it (a save added, deleted or moved) the digits roll instead of jumping.
    const shownCounts = new Map();
    function count(key, n) {
      const prev = shownCounts.get(key);
      shownCounts.set(key, n);
      const d = U.dial(prev === undefined ? n : prev);
      if (prev !== undefined && prev !== n) U.setDial(d, n);
      return d;
    }
    const saves = (key, n) => [count(key, n), n === 1 ? ' save' : ' saves'];
    // A folder tile's count rolls too.
    function dialFolder(folder, key, n) { folder.querySelector('.summary').replaceChildren(...saves(key, n)); return folder; }
    let view = readPref(VIEW_KEY) || 'grid';
    U.applyTheme(prefs, container.ownerDocument);

    // ---------- Shell ----------
    const searchInput = h('input', { type: 'search', placeholder: 'Search your library: titles, sites, notes, quotes', 'aria-label': 'Search your library', autocomplete: 'off' });
    const viewSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'View' });
    const filtersBtn = h('button', { type: 'button', class: 'btn btn-small filters-btn', 'aria-expanded': 'false', 'aria-controls': 'sidebar' }, 'Filters');
    const sidebar = h('nav', { id: 'sidebar', class: 'sidebar', 'aria-label': 'Filters' });
    const main = h('main', { class: 'main', id: 'main', tabindex: '-1' });
    const live = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    container.replaceChildren(
      h('header', { class: 'topbar' },
        h('a', { class: 'brand', href: '#/' }, U.icon('logo'), h('span', {}, 'Stash')),
        h('label', { class: 'search' }, U.icon('search'), searchInput, h('span', { class: 'kbd', 'aria-hidden': 'true' }, '/')),
        filtersBtn, U.themeToggle(prefs, container.ownerDocument)),
      h('div', { class: 'body' }, sidebar, main), live);
    const toaster = U.createToaster(container);
    const announce = (msg) => { live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30); };

    // Internal links (#/…) route without reloading; real links open in a new tab and count a visit.
    container.addEventListener('click', (e) => {
      const a = e.target.closest('a[href]'); if (!a) return;
      const href = a.getAttribute('href');
      if (href.startsWith('#/')) {
        e.preventDefault(); closeSidebar();
        // A folder on the home page grows into its collection; "Library" from a collection goes back into it.
        const folder = a.classList.contains('folder') ? a : null;
        if (folder) folderFlight = { id: parseRoute(href).value, rect: folder.getBoundingClientRect() };
        if (route.type === 'collection' && parseRoute(href).type === 'home' && !U.reducedMotion()) { leaveCollection(href); return; }
        navigate(href); return;
      }
      if (a.dataset.save) countVisit(a.dataset.save);
    });
    container.addEventListener('auxclick', (e) => { const a = e.target.closest('a[data-save]'); if (a && e.button === 1) countVisit(a.dataset.save); });

    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim();
      // Kind, site and month filters stay while you search; anywhere else searches everything.
      const base = ['kind', 'site', 'month'].includes(route.type) ? { ...route } : { type: q ? 'search' : 'home' };
      navigate(buildRoute({ ...base, q }), { replace: true, keepFocus: true });
    });
    searchInput.addEventListener('keydown', (e) => { if (e.key === 'Escape' && searchInput.value) { e.preventDefault(); searchInput.value = ''; searchInput.dispatchEvent(new Event('input')); } });
    root.document.addEventListener('keydown', onGlobalKey);
    function onGlobalKey(e) {
      const tag = (root.document.activeElement || {}).tagName;
      if (e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(tag) && !e.defaultPrevented) { e.preventDefault(); searchInput.focus(); }
      if (e.key === 'Escape' && sidebar.classList.contains('open')) closeSidebar();
    }
    filtersBtn.addEventListener('click', () => { const open = !sidebar.classList.contains('open'); sidebar.classList.toggle('open', open); filtersBtn.setAttribute('aria-expanded', String(open)); if (open) (sidebar.querySelector('a,button') || sidebar).focus(); });
    function closeSidebar() { if (!sidebar.classList.contains('open')) return; sidebar.classList.remove('open'); filtersBtn.setAttribute('aria-expanded', 'false'); }

    // Grid / List lives beside the list it changes (Recently saved, and kind, site and month lists),
    // not in the top bar, where it did nothing on collections and search.
    for (const v of ['grid', 'list']) {
      const label = v === 'grid' ? 'Grid view' : 'List view';
      viewSeg.append(h('button', { type: 'button', 'aria-pressed': String(view === v), 'aria-label': label, title: label, dataset: { view: v }, onclick: () => { view = v; writePref(VIEW_KEY, v); for (const b of viewSeg.children) b.setAttribute('aria-pressed', String(b.dataset.view === v)); renderMain(); } }, U.icon(v)));
    }

    // The address bar's own change event arrives after navigate() has already drawn the page. Drawing
    // it again would replace the elements mid-flight (and kill the folder transition), so only redraw
    // for changes that didn't come from navigate(): Back/Forward, or a typed address.
    let drawnHash = null;
    const onHash = () => {
      if (root.location.hash === drawnHash) return;
      drawnHash = root.location.hash;
      route = parseRoute(root.location.hash); renderAll();
    };
    if (deps.useHash) root.addEventListener('hashchange', onHash);
    const onChanged = (changes, area) => { if (area === 'local' && store.isLibraryChange(changes)) load(); };
    if (chrome.storage && chrome.storage.onChanged) chrome.storage.onChanged.addListener(onChanged);

    let folderFlight = null; // { id, rect } of the folder being opened or returned to

    function navigate(hash, { replace = false, keepFocus = false } = {}) {
      if (deps.useHash) {
        drawnHash = hash;
        if (replace) root.history.replaceState(null, '', hash); else root.location.hash = hash;
      }
      route = parseRoute(hash);
      if (route.type !== 'collection') openSheet = null;
      // A new page starts at its top (typing in search keeps your place).
      if (!keepFocus && root.scrollTo) root.scrollTo(0, 0);
      renderAll();
      if (!keepFocus) main.focus({ preventScroll: true });
    }

    async function load() {
      try {
        [items, collections] = await Promise.all([store.list(), store.listCollections()]);
        try { thumbs = await store.thumbs(); } catch (err) { thumbs = {}; console.warn('Stash: page previews unavailable', err); }
        loadError = null;
      } catch (err) { console.error('Stash: could not load the library', err); loadError = err.message; }
      loaded = true;
      renderAll();
    }
    const ready = load();

    function renderAll() {
      if (!loaded) return;
      if (route.q != null && searchInput.value.trim() !== route.q && root.document.activeElement !== searchInput) searchInput.value = route.q;
      if (!route.q && route.type !== 'search' && root.document.activeElement !== searchInput) searchInput.value = '';
      renderSidebar(); renderMain();
    }

    // ---------- Sidebar ----------
    function renderSidebar() {
      const sum = S.summarize(items);
      const empty = !items.length;
      const isCur = (r) => (route.type === r.type && (route.value || '') === (r.value || '') ? 'page' : null);
      const row = (href, label, n, lead, current) => h('a', { class: 'side-row', href, 'aria-current': current }, lead || h('span', { class: 'lead-space' }), h('span', { class: 'side-label' }, label), h('span', { class: 'mono count' }, count(`side:${href}`, n)));
      const section = (title, ...rows) => h('section', { class: 'side-section' }, h('h2', { class: 'caps' }, title), ...rows);
      const kinds = [row('#/', 'Everything', sum.total, null, route.type === 'home' || (route.type === 'search' && !route.value) ? 'page' : null)];
      for (const k of K.KINDS) kinds.push(row(`#/kind/${k.id}`, k.label, sum.kinds[k.id], h('span', { class: 'swatch', dataset: { kind: k.id } }), isCur({ type: 'kind', value: k.id })));
      const parts = [section('Kinds', ...kinds)];
      if (empty) { sidebar.replaceChildren(...parts); for (const r of sidebar.querySelectorAll('.side-row:not([aria-current])')) r.classList.add('dim'); return; }

      const newBtn = h('button', { type: 'button', class: 'side-row side-new' }, h('span', { class: 'lead-space' }), h('span', { class: 'side-label' }, '+ New collection'));
      newBtn.addEventListener('click', () => {
        const input = h('input', { class: 'side-input', type: 'text', maxlength: String(S.LIMITS.collectionName), 'aria-label': 'New collection name', placeholder: 'Collection name' });
        newBtn.replaceWith(input); input.focus();
        input.addEventListener('keydown', async (e) => {
          if (e.key === 'Escape') { e.preventDefault(); renderSidebar(); }
          if (e.key === 'Enter') { e.preventDefault(); try { const c = await store.createCollection(input.value); collections = await store.listCollections(); navigate(`#/collection/${c.id}`); } catch (err) { toaster.show(err.message); } }
        });
      });
      parts.push(section('Collections', ...collections.map((c) => row(`#/collection/${c.id}`, c.name, sum.collections.get(c.id) || 0, U.icon('folder'), isCur({ type: 'collection', value: c.id }))), newBtn));
      const sites = showAllSites ? sum.hosts : sum.hosts.slice(0, 4);
      const siteRows = sites.map(([host, n]) => row(`#/site/${encodeURIComponent(host)}`, host, n, h('span', { class: 'favicon', 'aria-hidden': 'true' }), isCur({ type: 'site', value: host })));
      if (sum.hosts.length > 4) siteRows.push(showAllToggle(showAllSites, `Show all ${sum.hosts.length} sites`, 'Show fewer sites', () => { showAllSites = !showAllSites; renderSidebar(); }));
      parts.push(section('Sites', ...siteRows));
      const months = showAllMonths ? sum.months : sum.months.slice(0, 4);
      const monthRows = months.map(([m, n]) => row(`#/month/${m}`, S.formatMonth(m), n, null, isCur({ type: 'month', value: m })));
      if (sum.months.length > 4) monthRows.push(showAllToggle(showAllMonths, 'Show all months', 'Show fewer months', () => { showAllMonths = !showAllMonths; renderSidebar(); }));
      parts.push(section('Saved', ...monthRows));
      sidebar.replaceChildren(...parts);
    }
    const showAllToggle = (on, more, less, fn) => h('button', { type: 'button', class: 'link-btn show-all', 'aria-expanded': String(on), onclick: fn }, on ? less : more);

    // ---------- Main ----------
    function renderMain() {
      if (loadError) return main.replaceChildren(h('div', { class: 'empty' }, h('h1', { class: 'display' }, 'Couldn’t load your library'), h('p', {}, loadError), h('button', { type: 'button', class: 'btn btn-primary', onclick: load }, 'Try again')));
      if (!items.length) return renderEmpty();
      if (route.type === 'collection') return renderCollection(route.value);
      if (route.type === 'home' && !route.q) return renderHome();
      return renderResults();
    }

    function renderHome() {
      const week = items.filter((i) => Date.now() - new Date(i.savedAt).getTime() < 7 * 86400000).length;
      const pinned = items.filter((i) => i.pinned).sort((a, b) => b.visits - a.visits || String(b.savedAt).localeCompare(String(a.savedAt)));
      const parts = [h('div', { class: 'page-head' }, h('h1', { class: 'display' }, 'Your library'), h('p', { class: 'mono muted' }, ...saves('home:total', items.length), ' · ', count('home:week', week), ' this week'))];
      const banner = picturesBanner(); if (banner) parts.push(banner);
      if (pinned.length) parts.push(sectionHead([U.icon('star-filled', 18), 'Pinned']), itemsBlock(pinned, 'grid'));
      parts.push(sectionHead('Collections', count('home:collections', collections.length), newCollectionLink()));
      if (collections.length) parts.push(h('div', { class: 'folders' }, collections.map(folderFor)));
      else parts.push(h('p', { class: 'muted' }, 'Group saves into collections. Each one becomes a folder here.'));
      parts.push(sectionHead('Recently saved', null, viewSeg), itemsBlock(items, view));
      main.replaceChildren(...parts);
      if (folderFlight && folderFlight.back) {
        const tile = main.querySelector(`.folder[href="#/collection/${CSS.escape(folderFlight.id)}"]`);
        if (tile && !U.reducedMotion()) flyFrom(tile, folderFlight.rect, 280);
        folderFlight = null;
      }
    }

    function newCollectionLink() {
      const b = h('button', { type: 'button', class: 'link-btn' }, '+ New collection');
      b.addEventListener('click', () => { filtersBtn.click(); const n = sidebar.querySelector('.side-new'); if (n) n.click(); });
      return b;
    }

    function folderFor(c) {
      const inside = items.filter((i) => i.collections.includes(c.id));
      return dialFolder(U.folderTile({ name: c.name, count: inside.length, kinds: S.kindMix(inside).map(([k]) => k), href: `#/collection/${c.id}` }), `tile:${c.id}`, inside.length);
    }

    function renderResults() {
      const filters = routeFilters(route);
      const filtered = S.filterItems(items, filters);
      const q = route.q || '';
      const results = q ? S.searchWithMatches(filtered, q, { collections }) : filtered.map((item) => ({ item, matchedIn: [], terms: [] }));
      const title = route.type === 'kind' ? U.kindLabel(route.value)
        : route.type === 'site' ? route.value
          : route.type === 'month' ? S.formatMonth(route.value)
            : 'Search';
      const head = q ? `${results.length} ${results.length === 1 ? 'result' : 'results'} for “${q}”` : title;
      const chips = h('div', { class: 'chips' });
      if (route.type !== 'home' && route.type !== 'search') chips.append(h('a', { class: 'chip', href: buildRoute({ type: q ? 'search' : 'home', q }), dataset: route.type === 'kind' ? { kind: route.value } : {}, 'aria-label': `Remove filter: ${title}` }, filterLabel(route), U.icon('close', 14)));
      const parts = [chips.children.length ? chips : null, h('div', { class: 'page-head' }, h('h1', { class: q ? 'title-24' : 'display' }, head), !q && results.length ? viewSeg : null)];
      if (!results.length) {
        parts.push(h('div', { class: 'empty small' }, h('p', {}, q ? `No saves match “${q}”${route.type !== 'search' ? ' with this filter' : ''}.` : 'Nothing here yet.'), q ? h('button', { type: 'button', class: 'btn', onclick: () => { searchInput.value = ''; searchInput.dispatchEvent(new Event('input')); } }, 'Clear search') : null));
      } else if (q) {
        parts.push(h('div', { class: 'results' }, results.map((r) => resultRow(r))));
      } else parts.push(itemsBlock(results.map((r) => r.item), view));
      if (q && route.type !== 'search') {
        const outside = S.searchWithMatches(items, q, { collections }).length - results.length;
        if (outside > 0) parts.push(h('div', { class: 'outside' }, h('span', {}, `${outside} more ${outside === 1 ? 'matches' : 'match'} outside this filter.`), h('a', { class: 'btn btn-small', href: buildRoute({ type: 'search', q }) }, `Show all ${outside + results.length}`)));
      }
      main.replaceChildren(...parts.filter(Boolean));
    }

    // ---------- Collection: a folder that opens into a stack ----------
    function renderCollection(id) {
      const c = collections.find((x) => x.id === id);
      if (!c) return main.replaceChildren(h('div', { class: 'empty' }, h('h1', { class: 'display' }, 'This collection doesn’t exist any more'), h('a', { class: 'btn', href: '#/' }, 'Back to your library')));
      const inside = items.filter((i) => i.collections.includes(id));
      const nameEl = h('h1', { class: 'folder-title' }, c.name);
      const rename = h('button', { type: 'button', class: 'link-btn' }, 'Rename');
      rename.addEventListener('click', () => {
        const input = h('input', { class: 'rename-input', type: 'text', value: c.name, maxlength: String(S.LIMITS.collectionName), 'aria-label': 'Collection name' });
        nameEl.replaceWith(input); input.focus(); input.select();
        input.addEventListener('keydown', async (e) => {
          if (e.key === 'Escape') { e.preventDefault(); renderMain(); }
          if (e.key === 'Enter') { e.preventDefault(); try { await store.renameCollection(id, input.value); collections = await store.listCollections(); renderAll(); announce('Collection renamed.'); } catch (err) { toaster.show(err.message); } }
        });
      });
      const del = h('button', { type: 'button', class: 'link-btn' }, 'Delete collection');
      del.addEventListener('click', async () => {
        try {
          const snap = await store.deleteCollection(id);
          collections = await store.listCollections(); items = await store.list();
          navigate('#/');
          toaster.show(`Deleted collection “${c.name}”. Its saves are still in your library.`, { actionLabel: 'Undo', onAction: async () => { await store.restoreCollection(snap); await load(); navigate(`#/collection/${id}`); } });
        } catch (err) { toaster.show(err.message); }
      });
      const mix = S.kindMix(inside);
      const stack = h('ol', { class: 'sheet-stack', 'aria-label': `Saves in ${c.name}` }, inside.map((item, i) => sheet(item, i, inside)));
      stack.addEventListener('keydown', (e) => {
        const heads = [...stack.querySelectorAll('.sheet-head')]; const i = heads.indexOf(root.document.activeElement);
        if (e.key === 'ArrowDown' && i >= 0) { e.preventDefault(); (heads[i + 1] || heads[i]).focus(); }
        if (e.key === 'ArrowUp' && i >= 0) { e.preventDefault(); (heads[i - 1] || heads[i]).focus(); }
        if (e.key === 'Escape' && openSheet) { e.preventDefault(); const url = openSheet; toggleSheet(url, stack); const head = stack.querySelector(`.sheet-head[data-url="${CSS.escape(url)}"]`); if (head) head.focus(); }
      });
      // The collection's folder stays open in the header; its saves sit below as a list you can
      // read at a glance (every title in full).
      const folder = dialFolder(U.folderTile({ name: c.name, count: inside.length, kinds: mix.map(([k]) => k) }), `open:${id}`, inside.length);
      folder.classList.add('is-open');
      const head = h('div', { class: 'coll-head' },
        h('div', { class: 'coll-folder', 'aria-hidden': 'true' }, folder),
        h('div', { class: 'coll-title' },
          nameEl,
          h('p', { class: 'mono muted' }, ...saves(`coll:${id}`, inside.length)),
          h('div', { class: 'pocket-bar' }, rename, del)));
      main.replaceChildren(
        h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#/' }, 'Library'), h('span', { 'aria-hidden': 'true' }, '/'), h('span', { 'aria-current': 'page' }, c.name)),
        head,
        inside.length ? stack : h('p', { class: 'empty small' }, 'This folder is empty. Pick it when you save a page, or use Edit on any save.'));
      if (folderFlight && !folderFlight.back && folderFlight.id === id && !U.reducedMotion()) enterCollection(head, stack, folderFlight.rect);
      folderFlight = null;
    }

    // ---------- Folder <-> collection motion ----------
    const DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)', OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
    // Plays an element from where something else was (a rect) to where it is now. Scale is uniform.
    function flyFrom(el, from, duration) {
      const to = el.getBoundingClientRect();
      if (!to.width) return null;
      return el.animate([
        { transformOrigin: '0 0', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` },
        { transformOrigin: '0 0', transform: 'none' },
      ], { duration, easing: DRAWER });
    }
    // The open folder's pocket: where its saves come from and go back to.
    function pocketOf(head) {
      const r = head.querySelector('.coll-folder').getBoundingClientRect();
      return { x: r.left + r.width * 0.064, y: r.top + r.height * 0.18, w: r.width * 0.872, h: r.height * 0.41 };
    }
    function fromPocket(el, p) {
      const r = el.getBoundingClientRect();
      return `translate(${p.x + p.w / 2 - (r.left + r.width / 2)}px, ${p.y + p.h * 0.35 - (r.top + r.height / 2)}px) scale(${p.w / r.width})`;
    }
    function enterCollection(head, stack, rect) {
      const grow = 420;
      flyFrom(head.querySelector('.coll-folder'), rect, grow);
      head.querySelector('.coll-title').animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: grow * 0.5, easing: OUT, fill: 'backwards' });
      const p = pocketOf(head);
      [...stack.children].forEach((li, i) => li.animate([
        { transform: fromPocket(li, p), opacity: 0 },
        { opacity: 1, offset: 0.3 },
        { transform: 'none', opacity: 1 },
      ], { duration: 380, delay: grow * 0.45 + Math.min(i, 10) * 35, easing: DRAWER, fill: 'backwards' }));
    }
    async function leaveCollection(href) {
      const head = main.querySelector('.coll-head'), stack = main.querySelector('.sheet-stack');
      if (head) {
        const p = pocketOf(head);
        const rows = stack ? [...stack.children] : [];
        // Leaving before the saves finished dealing out: stop that first, then send them back.
        main.querySelectorAll('.coll-folder, .coll-title').forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
        rows.forEach((li) => li.getAnimations().forEach((a) => a.cancel()));
        const anims = rows.map((li, i) => li.animate([{ transform: 'none', opacity: 1 }, { opacity: 0, offset: 0.7 }, { transform: fromPocket(li, p), opacity: 0 }],
          { duration: 180, delay: Math.min(rows.length - 1 - i, 8) * 10, easing: OUT, fill: 'forwards' }));
        head.querySelector('.coll-title').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' });
        folderFlight = { id: route.value, rect: head.querySelector('.coll-folder').getBoundingClientRect(), back: true };
        await Promise.all(anims.map((a) => a.finished)).catch(() => {});
      }
      navigate(href);
    }

    function sheet(item, i, list) {
      const isOpen = openSheet === item.url;
      const bodyId = `sheet-${i}`;
      const head = h('button', { type: 'button', class: 'sheet-head', 'aria-expanded': String(isOpen), 'aria-controls': bodyId, dataset: { url: item.url } },
        h('span', { class: 'sheet-title' }, item.title), h('span', { class: 'sheet-site' }, S.hostOf(item.url)));
      head.addEventListener('click', () => toggleSheet(item.url, head.closest('.sheet-stack')));
      const preview = pictureOr(item, 'sheet-preview', 44);
      const body = h('div', { class: 'sheet-body', id: bodyId, hidden: !isOpen },
        h('div', { class: 'sheet-details' },
          item.note ? h('p', { class: 'sheet-note' }, `“${item.note}”`) : null,
          h('p', { class: 'mono' }, item.visits ? `Saved ${S.formatDate(item.savedAt)} · ${S.visitsText(item.visits).toLowerCase()}` : `Saved ${S.formatDate(item.savedAt)}`),
          h('div', { class: 'sheet-actions' },
            h('a', { class: 'btn btn-primary btn-small', href: item.url, target: '_blank', rel: 'noopener noreferrer', dataset: { save: item.url } }, 'Open'),
            h('button', { type: 'button', class: 'btn btn-small', onclick: () => togglePin(item) }, item.pinned ? 'Unpin' : 'Pin'),
            h('button', { type: 'button', class: 'btn btn-small', onclick: () => editDialog(item) }, 'Edit'),
            h('button', { type: 'button', class: 'btn btn-small', onclick: () => toggleSheet(item.url, head.closest('.sheet-stack')) }, 'Close'))),
        preview);
      return h('li', { class: `sheet${isOpen ? ' is-open' : ''}`, dataset: { kind: item.kind } }, head, body);
    }

    // Opens a save in place; the saves below slide to make room. Only one is open at a time.
    function toggleSheet(url, stack) {
      const next = openSheet === url ? null : url;
      const sheets = () => [...stack.children];
      U.flip(sheets, () => {
        openSheet = next;
        for (const li of stack.children) {
          const head = li.querySelector('.sheet-head'), body = li.querySelector('.sheet-body');
          const on = head.dataset.url === next;
          li.classList.toggle('is-open', on); head.setAttribute('aria-expanded', String(on)); body.hidden = !on;
          if (on) body.classList.add('reveal'); else body.classList.remove('reveal');
        }
      }, { duration: next ? 220 : 160, easing: next ? 'var(--ease-out)' : 'var(--ease-in-out)' });
      const opened = next && [...stack.children].find((li) => li.querySelector('.sheet-head').dataset.url === next);
      if (opened && !U.reducedMotion()) opened.animate([
        { transform: 'perspective(900px) rotateX(0deg)' },
        { transform: 'perspective(900px) rotateX(8deg)', offset: 0.4 },
        { transform: 'perspective(900px) rotateX(0deg)' },
      ], { duration: 390, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' });
    }

    // ---------- Cards, rows and actions ----------
    function sectionHead(title, aside, extra) { return h('div', { class: 'section-head' }, h('h2', { class: 'title-22' }, title), aside ? h('span', { class: 'mono muted' }, aside) : null, extra || null); }

    function itemsBlock(list, mode) {
      if (mode === 'list') return h('div', { class: 'results' }, list.map((item) => resultRow({ item, matchedIn: [], terms: [] })));
      return h('div', { class: 'grid' }, list.map(card));
    }

    function card(item) {
      const preview = pictureOr(item, 'card-preview', 44);
      // The one set of card actions. Shows on hover and on keyboard focus, and always on touch screens.
      // Edit covers collections too, so there's no separate ⋯ menu.
      // "Open" duplicates the title link, so keyboard users skip it and land on Pin.
      const bar = h('div', { class: 'card-actions', role: 'group', 'aria-label': `Actions for “${item.title}”` },
        h('a', { class: 'pill-action primary', href: item.url, target: '_blank', rel: 'noopener noreferrer', dataset: { save: item.url }, tabindex: '-1' }, 'Open'),
        h('button', { type: 'button', class: 'pill-action', 'aria-label': `${item.pinned ? 'Unpin' : 'Pin'} “${item.title}”`, onclick: () => togglePin(item) }, item.pinned ? 'Unpin' : 'Pin'),
        h('button', { type: 'button', class: 'pill-action', 'aria-label': `Edit “${item.title}”`, onclick: () => editDialog(item) }, 'Edit'),
        h('span', { class: 'divider', 'aria-hidden': 'true' }),
        h('button', { type: 'button', class: 'pill-action', 'aria-label': `Delete “${item.title}”`, onclick: () => deleteItem(item) }, 'Delete'));
      return h('article', { class: 'card', dataset: { url: item.url } },
        preview,
        h('div', { class: 'card-body' },
          h('a', { class: 'card-title', href: item.url, target: '_blank', rel: 'noopener noreferrer', title: item.title, dataset: { save: item.url } }, item.title),
          h('div', { class: 'site' }, S.hostOf(item.url)),
          item.note ? h('p', { class: 'card-note', title: item.note }, item.note) : null),
        bar);
    }

    function resultRow({ item, matchedIn, terms }) {
      const more = h('button', { type: 'button', class: 'icon-btn round more', 'aria-label': `More actions for “${item.title}”`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => actionsMenu(more, item) }, U.icon('more'));
      return h('div', { class: 'row-item', dataset: { url: item.url } },
        thumbs[item.url] ? pictureOr(item, 'row-thumb', 28) : U.kindTile(item.kind, 56),
        h('div', { class: 'row-text' },
          h('a', { class: 'row-title', href: item.url, target: '_blank', rel: 'noopener noreferrer', dataset: { save: item.url } }, marked(item.title, terms)),
          h('p', { class: 'row-meta' }, S.hostOf(item.url)),
          matchedIn.length ? h('p', { class: 'mono muted' }, describeWithNote(matchedIn, item)) : null),
        more);
    }
    function describeWithNote(matchedIn, item) {
      const d = S.describeMatch(matchedIn);
      return matchedIn.includes('note') && item.note ? `${d}: “${item.note.slice(0, 60)}${item.note.length > 60 ? '…' : ''}”` : d;
    }

    // Matching words are underlined and heavier, never highlighted with colour.
    function marked(text, terms) {
      if (!terms || !terms.length) return text;
      const lower = text.toLowerCase(); const out = []; let i = 0;
      while (i < text.length) {
        let best = null;
        for (const t of terms) { const j = lower.indexOf(t, i); if (j >= 0 && (!best || j < best.j)) best = { j, t }; }
        if (!best) { out.push(text.slice(i)); break; }
        if (best.j > i) out.push(text.slice(i, best.j));
        out.push(h('span', { class: 'match' }, text.slice(best.j, best.j + best.t.length)));
        i = best.j + best.t.length;
      }
      return out;
    }

    function actionsMenu(anchor, item) {
      U.openMenu(anchor, [
        { label: 'Open in a new tab', onSelect: () => { countVisit(item.url); root.open ? root.open(item.url, '_blank', 'noopener') : chrome.tabs.create({ url: item.url }); } },
        { label: item.pinned ? 'Unpin' : 'Pin to top', onSelect: () => togglePin(item) },
        { label: 'Edit…', onSelect: () => editDialog(item) },
        { label: 'Add to collection…', onSelect: () => collectionMenu(anchor, item) },
        '-',
        { label: 'Delete', onSelect: () => deleteItem(item) },
      ], { label: 'Actions' });
    }

    function collectionMenu(anchor, item) {
      U.openMenu(anchor, [
        ...collections.map((c) => ({ label: c.name, lead: U.icon('folder'), checked: item.collections.includes(c.id), onSelect: async () => {
          const on = item.collections.includes(c.id);
          try { await store.update(item.url, { collections: on ? item.collections.filter((x) => x !== c.id) : [...item.collections, c.id] }); announce(on ? `Removed from ${c.name}.` : `Added to ${c.name}.`); toaster.show(on ? `Removed from ${c.name}` : `Added to ${c.name}`); await load(); }
          catch (err) { toaster.show(err.message); }
        } })),
        { label: 'New collection…', onSelect: () => { const name = root.prompt ? root.prompt('Name the new collection') : null; if (name) store.createCollection(name).then((c) => store.update(item.url, { collections: [...item.collections, c.id] })).then(load).catch((err) => toaster.show(err.message)); } },
      ], { label: 'Add to collection' });
    }

    async function togglePin(item) {
      try {
        const cards = () => [...main.querySelectorAll('.card, .row-item, .sheet')];
        await store.update(item.url, { pinned: !item.pinned });
        const fresh = await store.list();
        U.flip(cards, () => { items = fresh; renderMain(); }, { duration: 280 });
        announce(item.pinned ? 'Unpinned.' : 'Pinned to the top.');
      } catch (err) { toaster.show(err.message); }
    }

    async function deleteItem(item) {
      const el = main.querySelector(`[data-url="${CSS.escape(item.url)}"]`);
      try {
        const removed = await store.remove(item.url);
        const finish = () => U.flip(() => [...main.querySelectorAll('.card, .row-item')], () => { items = items.filter((i) => i.url !== item.url); renderAll(); }, { duration: 200 });
        if (el && !U.reducedMotion() && el.animate) {
          const a = el.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.97)' }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
          a.onfinish = finish;
        } else finish();
        toaster.show(`Deleted “${item.title}”`, { actionLabel: 'Undo', onAction: async () => { try { await store.restore(removed || item); await load(); announce('Restored.'); } catch (err) { toaster.show(err.message); } } });
      } catch (err) { toaster.show(err.message); }
    }

    function countVisit(url) { store.recordVisit(url).catch((err) => console.warn('Stash: could not count the visit', err)); }

    // ---------- Edit dialog ----------
    function editDialog(item) {
      const state = { ...item };
      const title = h('input', { class: 'field', type: 'text', value: item.title, maxlength: String(S.LIMITS.title), id: 'edit-title' });
      const note = h('textarea', { class: 'field', id: 'edit-note', rows: '3', maxlength: String(S.LIMITS.note), placeholder: 'For the rebrand moodboard' }); note.value = item.note;
      const kinds = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Kind' }, K.KINDS.map((k) => h('button', { type: 'button', class: 'chip', role: 'radio', 'aria-checked': String(k.id === state.kind), dataset: { kind: k.id }, onclick: (e) => { state.kind = k.id; for (const b of kinds.children) b.setAttribute('aria-checked', String(b.dataset.kind === k.id)); e.currentTarget.focus(); } }, k.label)));
      const cols = h('div', { class: 'chips', role: 'group', 'aria-label': 'Collections' }, collections.map((c) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.collections.includes(c.id)), onclick: (e) => { const on = state.collections.includes(c.id); state.collections = on ? state.collections.filter((x) => x !== c.id) : [...state.collections, c.id]; const b = e.currentTarget; b.setAttribute('aria-pressed', String(!on)); if (on) b.firstChild.remove(); else { b.prepend(U.icon('check')); if (U.flourish(e)) U.drawTick(b.firstChild); } } }, state.collections.includes(c.id) ? U.icon('check') : null, c.name)));
      const status = h('p', { class: 'status', role: 'status' });
      const dialog = h('dialog', { class: 'dialog', 'aria-labelledby': 'edit-heading' });
      const form = h('form', { method: 'dialog', class: 'dialog-form' },
        h('h2', { class: 'title-22', id: 'edit-heading' }, 'Edit save'),
        h('div', {}, h('label', { class: 'caps field-label', for: 'edit-title' }, 'Title'), title),
        h('div', {}, h('p', { class: 'caps field-label' }, 'Kind'), kinds),
        h('div', {}, h('label', { class: 'caps field-label', for: 'edit-note' }, 'Note · optional'), note),
        collections.length ? h('div', {}, h('p', { class: 'caps field-label' }, 'Collections'), cols) : null,
        status,
        h('div', { class: 'dialog-actions' }, h('button', { type: 'button', class: 'btn', onclick: () => dialog.close() }, 'Cancel'), h('button', { type: 'submit', class: 'btn btn-primary' }, 'Save changes')));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try { await store.update(item.url, { title: title.value, note: note.value, kind: state.kind, collections: state.collections }); dialog.close(); await load(); announce('Changes saved.'); }
        catch (err) { status.textContent = err.message; status.className = 'status status-error'; status.setAttribute('role', 'alert'); }
      });
      dialog.append(form); container.append(dialog);
      dialog.addEventListener('close', () => dialog.remove());
      if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
      title.focus();
    }

    // ---------- Empty ----------
    function renderEmpty() {
      const art = h('div', { class: 'empty-art', 'aria-hidden': 'true' }, h('span', { class: 'slot' }, '+  Your first save goes here'), h('span', { class: 'layer l1' }), h('span', { class: 'layer l2' }));
      main.replaceChildren(h('div', { class: 'empty' },
        art,
        h('h1', { class: 'display' }, 'Your library starts here.'),
        h('p', { class: 'lede' }, 'Save anything worth keeping and it lands here with the kind of thing it is and where you found it.'),
        h('ol', { class: 'ways' },
          h('li', { class: 'stagger' }, h('span', { class: 'num' }, '1'), h('strong', {}, 'Click Stash on any page'), h('span', { class: 'muted' }, 'The toolbar button saves the page you’re on.')),
          h('li', { class: 'stagger' }, h('span', { class: 'num' }, '2'), h('strong', {}, 'Press Alt+Shift+S'), h('span', { class: 'muted' }, 'Opens the save popup from any page.')),
          h('li', { class: 'stagger' }, h('span', { class: 'num' }, '3'), h('strong', {}, 'Press Alt+Shift+K'), h('span', { class: 'muted' }, 'Saves straight away, no popup.'))),
        h('p', { class: 'caps' }, 'Everything gets a colour for what it is'),
        h('div', { class: 'chips center' }, K.KINDS.map((k) => U.kindChip(k.id)))));
    }

    // ---------- Pictures for older saves ----------
    // Saves made before page previews existed have no picture. With the user's OK, Stash downloads the
    // image each site shares for link previews, then gives the site access back to Chrome.
    const BACKFILL_KEY = 'stash:picturesDismissed';
    let backfill = null; // { done, total, added, stopped, finished }
    function missingPictures() { return items.filter((i) => !thumbs[i.url]); }

    function picturesBanner() {
      const missing = missingPictures();
      if (backfill && !backfill.finished) {
        const stop = h('button', { type: 'button', class: 'btn btn-small', onclick: () => { backfill.stopped = true; stop.disabled = true; stop.textContent = 'Stopping…'; } }, 'Stop');
        return h('div', { class: 'banner', role: 'status' },
          h('div', { class: 'banner-text' }, h('strong', {}, `Adding pictures… ${backfill.done} of ${backfill.total}`),
            h('span', { class: 'muted' }, `${backfill.added} added so far. You can keep browsing.`)),
          h('progress', { max: String(backfill.total), value: String(backfill.done), 'aria-label': 'Pictures added' }), stop);
      }
      if (backfill && backfill.finished) {
        const none = backfill.done - backfill.added;
        return h('div', { class: 'banner', role: 'status' },
          h('div', { class: 'banner-text' }, h('strong', {}, `Added ${backfill.added} ${backfill.added === 1 ? 'picture' : 'pictures'}.`),
            none ? h('span', { class: 'muted' }, `${none} ${none === 1 ? 'site doesn’t' : 'sites don’t'} share a preview image. They get a picture next time you open the Stash popup on that page.`) : null),
          h('button', { type: 'button', class: 'icon-btn round', 'aria-label': 'Close message', onclick: () => { backfill = null; renderMain(); } }, U.icon('close')));
      }
      if (!missing.length || readPref(BACKFILL_KEY)) return null;
      return h('div', { class: 'banner' },
        h('div', { class: 'banner-text' },
          h('strong', {}, `${missing.length} ${missing.length === 1 ? 'save doesn’t' : 'saves don’t'} have a picture yet.`),
          h('span', { class: 'muted' }, 'Stash can download the preview image each site shares. Chrome will ask to let Stash read those sites; access is removed again as soon as it’s done.')),
        h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: startBackfill }, 'Add pictures'),
        h('button', { type: 'button', class: 'link-btn', onclick: () => { writePref(BACKFILL_KEY, '1'); renderMain(); } }, 'Not now'));
    }

    async function startBackfill() {
      const origins = ['https://*/*', 'http://*/*'];
      let granted = false;
      try { granted = await chrome.permissions.request({ origins }); } catch (err) { console.warn('Stash: permission request failed', err); }
      if (!granted) { toaster.show('Pictures weren’t added. Chrome didn’t give Stash access to the sites.'); return; }
      const todo = missingPictures();
      backfill = { done: 0, total: todo.length, added: 0, stopped: false, finished: false };
      renderMain();
      const fetchFn = deps.fetch || ((u, o) => root.fetch(u, o));
      let next = 0;
      async function worker() {
        while (next < todo.length && !backfill.stopped) {
          const item = todo[next++];
          const thumb = await S.fetchPreview(item.url, { fetchFn });
          if (thumb) {
            try { await store.saveThumb(item.url, thumb); thumbs[item.url] = thumb; backfill.added += 1; } catch (err) { console.warn('Stash: could not store a picture', err); }
          }
          backfill.done += 1;
          if (route.type === 'home' && !route.q) renderMain(); else renderAll();
        }
      }
      await Promise.all([worker(), worker(), worker()]);
      backfill.finished = true;
      try { await chrome.permissions.remove({ origins }); } catch { /* already removed */ }
      announce(`Added ${backfill.added} pictures.`);
      renderAll();
    }

    function readPref(k) { try { return prefs && prefs.getItem(k); } catch { return null; } }
    function writePref(k, v) { try { if (prefs) prefs.setItem(k, v); } catch { /* ignore */ } }

    return {
      ready, navigate, get route() { return route; },
      destroy() {
        root.document.removeEventListener('keydown', onGlobalKey);
        if (deps.useHash) root.removeEventListener('hashchange', onHash);
        if (chrome.storage && chrome.storage.onChanged) chrome.storage.onChanged.removeListener(onChanged);
        U.closeOpenMenu();
      },
    };
  }

  // ---------- Routes: #/ , #/search?q= , #/kind/look , #/site/are.na , #/month/2026-09 , #/collection/<id> ----------
  function parseRoute(hash) {
    const raw = String(hash || '').replace(/^#/, '') || '/';
    const [path, query = ''] = raw.split('?');
    const q = new URLSearchParams(query).get('q') || '';
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    if (!parts.length) return { type: q ? 'search' : 'home', q };
    if (['kind', 'site', 'month', 'collection'].includes(parts[0]) && parts[1]) return { type: parts[0], value: parts[1], q };
    if (parts[0] === 'search') return { type: 'search', q };
    return { type: 'home', q };
  }
  function buildRoute({ type, value, q }) {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    if (type === 'home') return `#/${qs}`;
    if (type === 'search') return `#/search${qs}`;
    return `#/${type}/${encodeURIComponent(value)}${qs}`;
  }
  function routeFilters(r) {
    if (r.type === 'kind') return { kind: r.value };
    if (r.type === 'site') return { host: r.value };
    if (r.type === 'month') return { month: r.value };
    return {};
  }
  function filterLabel(r) {
    if (r.type === 'kind') return `Kind: ${K.kindById(r.value).label}`;
    if (r.type === 'site') return `Site: ${r.value}`;
    if (r.type === 'month') return `Saved: ${S.formatMonth(r.value)}`;
    return '';
  }

  root.StashLibrary = { mount, parseRoute, buildRoute };

  if (root.document && document.body && document.body.dataset.page === 'library') {
    let prefs; try { prefs = root.localStorage; } catch { prefs = null; }
    mount(document.getElementById('app'), { chrome: root.chrome, useHash: true, prefs });
  }
})(globalThis);
