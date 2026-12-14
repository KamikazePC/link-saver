// The library tab: empty state, home, routes and filters, search, collections (stack + in-place open),
// card actions with Undo, edit dialog, errors and live updates.
(function () {
  'use strict';
  const { test, assert, until, fixture } = T;
  const it = (n, kind, extra = {}) => ({ url: `https://site${n}.example/p${n}`, title: `Item ${n}`, kind, note: '', collections: [], pinned: false, visits: 0, savedAt: `2026-0${n}-01T00:00:00.000Z`, ...extra });
  const DATA = () => {
    const items = [
      it(1, 'look', { title: 'Blue risograph poster series', note: 'for the rebrand', collections: ['c1'], pinned: true, visits: 3 }),
      it(2, 'read', { title: 'Grid systems in graphic design', collections: ['c1'] }),
      it(3, 'watch', { title: 'Kinetic type reel', pinned: true, visits: 9 }),
      it(4, 'buy', { title: 'Linen overshirt' }),
      it(5, 'look', { title: 'Isometric stack construction', collections: ['c1'] }),
    ];
    return { schema: 2, collections: [{ id: 'c1', name: 'Rebrand inspo', createdAt: '2026-01-01T00:00:00.000Z' }, { id: 'c2', name: 'Recipes', createdAt: '2026-01-02T00:00:00.000Z' }], ...Object.fromEntries(items.map((i) => [`link:${i.url}`, i])) };
  };

  async function openLibrary(data = DATA(), { route = '#/', chrome, fetch: fetchFn, prefs = createMemoryStorage() } = {}) {
    chrome = chrome || createChromeStub({ data });
    const root = fixture();
    // Keep real links from navigating the test page; the library still counts the visit.
    root.addEventListener('click', (e) => { const a = e.target.closest('a[href^="http"]'); if (a) e.preventDefault(); }, true);
    const lib = StashLibrary.mount(root, { chrome, initialRoute: route, prefs, fetch: fetchFn || (() => Promise.reject(new Error('no network in tests'))) });
    await lib.ready;
    const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
    return { chrome, root, lib, $, $$,
      main: () => root.querySelector('.main'),
      titles: () => $$('.card-title, .row-title, .sheet-title').map((e) => e.textContent),
      btn: (text, scope = root) => [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === text),
      search(q) { const i = $('.topbar input'); i.value = q; i.dispatchEvent(new Event('input', { bubbles: true })); },
      done() { lib.destroy(); document.querySelectorAll('.menu, .toast-region').forEach((m) => m.remove()); } };
  }
  const menuItem = (text) => [...document.querySelectorAll('.menu [role^="menuitem"]')].find((b) => b.textContent.startsWith(text));

  test('library: an empty library teaches the ways to save and the kind colours', async () => {
    const l = await openLibrary({ schema: 2, collections: [] });
    assert.includes(l.main().textContent, 'Your library starts here.');
    assert.equal(l.$$('.ways li').length, 3);
    assert.equal(l.$$('.empty .chip[data-kind]').length, 7);
    assert.ok(l.$$('.side-row.dim').length >= 7, 'empty kind filters are dimmed');
    l.done();
  });

  test('library: home shows pinned by most opened, collections as folders, then everything', async () => {
    const l = await openLibrary();
    assert.includes(l.$('.display').textContent, 'Your library');
    const sections = l.$$('.section-head h2').map((h) => h.textContent);
    assert.deepEqual(sections, ['★ Pinned', 'Collections', 'Recently saved']);
    const pinned = [...l.$$('.grid')[0].querySelectorAll('.card-title')].map((a) => a.textContent);
    assert.deepEqual(pinned, ['Kinetic type reel', 'Blue risograph poster series']);
    const folders = l.$$('.folder');
    assert.equal(folders.length, 2);
    assert.includes(folders[0].textContent, 'Rebrand inspo'); assert.includes(folders[0].textContent, '3 saves');
    assert.equal(folders[0].getAttribute('href'), '#/collection/c1');
    assert.ok(folders[0].querySelector('.folder-page[data-kind="look"]'), 'stack shows the kinds inside');
    assert.includes(l.$('.side-row[href="#/kind/look"]').textContent, '2');
    l.done();
  });

  test('library: pictures have no kind band under them, on cards, rows or sheets', () => {
    const root = fixture();
    for (const cls of ['card-preview has-thumb', 'row-thumb has-thumb', 'sheet-preview has-thumb']) {
      const el = document.createElement('div'); el.className = cls; root.append(el);
      assert.equal(getComputedStyle(el, '::after').content, 'none', cls);
    }
    root.replaceChildren();
  });

  test('library: a folder opens in 3D: layers back to front, each sheet with its own lean, closed until opened', async () => {
    const l = await openLibrary();
    const folder = l.$('.folder');
    const rig = folder.querySelector('.rig');
    assert.deepEqual([...rig.children].map((c) => c.className), ['panel', 'folder-page', 'folder-page', 'folder-page', 'front'], 'drawn in folder order');
    assert.ok(rig.querySelector('.panel .back .shade'), 'the pocket shade tips with the back panel');
    assert.ok(rig.querySelector('.panel .back') && rig.querySelector('.panel .tab'), 'back and tab hinge together');
    const pose = (el) => getComputedStyle(el).getPropertyValue('--o').trim();
    assert.equal(pose(folder), '0', 'closed at rest');
    assert.ok(getComputedStyle(rig).perspective !== 'none', 'the rig carries the perspective');
    const sheets = [...rig.querySelectorAll('.folder-page')];
    assert.deepEqual(sheets.map((s) => getComputedStyle(s).getPropertyValue('--lean').trim()), ['26deg', '-11deg', '-30deg']);
    assert.deepEqual(sheets.map((s) => getComputedStyle(s).marginTop), ['0px', '0px', '0px'], 'the collection stack’s overlap never reaches folder pages');
    folder.classList.add('is-open');
    assert.equal(pose(folder), '1', 'open pose switched on');
    // The popup's Saved picture is a plain folder, so it never opens on hover or focus.
    assert.equal(StashUI.folderTile({ name: 'Recipes', count: 2, kinds: ['buy'] }).tagName, 'DIV');
    l.done();
  });

  // A fake web: site1 shares an og:image, the others share nothing.
  const fakeWeb = async () => {
    const png = await (await fetch(fakeScreenshot('#FF4FA3'))).blob();
    const calls = [];
    const fn = async (url) => {
      calls.push(url);
      if (url === 'https://site1.example/p1') return new Response('<html><head><meta property="og:image" content="/share.png"></head></html>', { status: 200 });
      if (url === 'https://site1.example/share.png') return new Response(png, { status: 200, headers: { 'Content-Type': 'image/png' } });
      return new Response('<html><head><title>No image here</title></head></html>', { status: 200 });
    };
    fn.calls = calls;
    return fn;
  };

  test('library: offers to add pictures to older saves, and “Not now” hides the offer', async () => {
    const l = await openLibrary();
    const banner = l.$('.banner');
    assert.includes(banner.textContent, '5 saves don’t have a picture yet');
    assert.includes(banner.textContent, 'access is removed again');
    l.btn('Not now').click();
    assert.equal(l.$('.banner'), null);
    l.done();
  });

  test('library: if Chrome is denied access, nothing is fetched and it says so', async () => {
    const chrome = createChromeStub({ data: DATA() }); chrome.grantPermissions = false;
    const web = await fakeWeb();
    const l = await openLibrary(undefined, { chrome, fetch: web });
    l.btn('Add pictures').click();
    const toast = await until(() => document.querySelector('.toast'), 'message');
    assert.includes(toast.textContent, 'Pictures weren’t added');
    assert.equal(web.calls.length, 0, 'no network requests');
    l.done();
  });

  test('library: “Add pictures” downloads each site’s share image, then gives access back', async () => {
    if (!(await T.canDecodeImages())) return T.skip('this browser cannot decode images');
    const chrome = createChromeStub({ data: DATA() });
    const web = await fakeWeb();
    const l = await openLibrary(undefined, { chrome, fetch: web });
    l.btn('Add pictures').click();
    await until(() => l.$('.banner') && /Added 1 picture\./.test(l.$('.banner').textContent), 'finished', 4000);
    assert.ok(chrome.data['thumb:https://site1.example/p1'].startsWith('data:image/jpeg'), 'picture stored');
    assert.includes(l.$('.banner').textContent, '4 sites don’t share a preview image');
    assert.deepEqual(chrome.grantedOrigins, [], 'access removed afterwards');
    assert.ok(l.$$('.card').find((c) => c.dataset.url === 'https://site1.example/p1').querySelector('.card-preview img'), 'card shows it');
    l.done();
  });

  test('library: saves with a page picture show it on the card, in search rows and in the open stack', async () => {
    if (!(await T.canDecodeImages())) return T.skip('this browser cannot decode images');
    const data = DATA(); const shot = await Stash.makeThumb(fakeScreenshot());
    data['thumb:https://site1.example/p1'] = shot;
    const l = await openLibrary(data);
    const card = l.$$('.card').find((c) => c.dataset.url === 'https://site1.example/p1');
    const img = card.querySelector('.card-preview img');
    assert.ok(img, 'picture on the card'); assert.equal(img.alt, '');
    assert.ok(card.querySelector('.card-preview').classList.contains('has-thumb'));
    const plain = l.$$('.card').find((c) => c.dataset.url === 'https://site4.example/p4');
    assert.equal(plain.querySelector('.card-preview img'), null, 'saves without a picture keep the kind colour');
    l.search('blue'); assert.ok(l.$('.row-thumb img'), 'picture in the search row');
    l.lib.navigate('#/collection/c1'); l.$$('.sheet-head')[2].click();
    assert.ok(l.$('.sheet.is-open .sheet-preview img'), 'picture in the open sheet');
    l.done();
  });

  test('library: cards show just the save (no kind tag, counts or empty circles), keep long titles reachable, and count opens', async () => {
    const l = await openLibrary();
    const card = l.$$('.card').find((c) => c.dataset.url === 'https://site4.example/p4');
    assert.equal(card.querySelector('.chip'), null, 'no kind tag');
    assert.equal(card.querySelector('.favicon'), null, 'no empty site circle');
    assert.ok(!/opened|saved/i.test(card.querySelector('.card-body').textContent), 'no counts or dates');
    const a = card.querySelector('.card-title');
    assert.equal(a.target, '_blank'); assert.equal(a.title, 'Linen overshirt');
    assert.equal(card.querySelector('.card-actions').getAttribute('aria-label'), 'Actions for “Linen overshirt”');
    a.click();
    await until(() => l.chrome.data['link:https://site4.example/p4'].visits === 1, 'visit counted');
    l.done();
  });

  test('library: kind filter route lists only that kind and marks the sidebar', async () => {
    const l = await openLibrary(DATA(), { route: '#/kind/look' });
    assert.deepEqual(l.titles().sort(), ['Blue risograph poster series', 'Isometric stack construction']);
    assert.equal(l.$('.side-row[href="#/kind/look"]').getAttribute('aria-current'), 'page');
    assert.includes(l.$('.chips .chip').textContent, 'Kind: Look');
    l.done();
  });

  test('library: search says where it matched, underlines words, and admits what a filter hides', async () => {
    const l = await openLibrary();
    l.search('rebrand');
    // Two saves match through the “Rebrand inspo” collection name, one through its note.
    assert.includes(l.$('.page-head h1').textContent, '3 results for “rebrand”');
    assert.includes(l.main().textContent, 'Matched in your note and a collection: “for the rebrand”');
    assert.includes(l.main().textContent, 'Matched in a collection');
    l.search('poster');
    assert.equal(l.$('.row-title .match').textContent, 'poster');
    l.lib.navigate('#/kind/read?q=s');
    assert.ok(l.$('.outside'), 'matches outside the filter are mentioned');
    l.done();
  });

  test('library: a search with no results says so and can be cleared', async () => {
    const l = await openLibrary();
    l.search('zebra');
    assert.includes(l.main().textContent, 'No saves match “zebra”');
    l.btn('Clear search').click();
    assert.equal(l.$('.topbar input').value, '');
    assert.includes(l.$('.display').textContent, 'Your library');
    l.done();
  });

  test('library: a collection opens as a stack; a save opens in place and Escape tucks it back', async () => {
    const l = await openLibrary(DATA(), { route: '#/collection/c1' });
    assert.equal(l.$('.folder-title').textContent, 'Rebrand inspo');
    assert.equal(l.$('.pocket-bar .chip'), null, 'no kind counts; the saves’ colours show the mix');
    assert.equal(l.$('.sheet-head .chip'), null, 'the sheet’s colour is its kind');
    const heads = l.$$('.sheet-head');
    assert.equal(heads.length, 3);
    heads[1].click();
    assert.equal(heads[1].getAttribute('aria-expanded'), 'true');
    assert.equal(l.$(`#${heads[1].getAttribute('aria-controls')}`).hidden, false);
    heads[0].click();
    assert.equal(l.$$('.sheet-head[aria-expanded="true"]').length, 1, 'only one open at a time');
    heads[0].focus();
    heads[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    assert.equal(document.activeElement, heads[1]);
    heads[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(l.$$('.sheet-head[aria-expanded="true"]').length, 0);
    assert.equal(document.activeElement, heads[0], 'focus returns to the save that was open');
    l.done();
  });

  test('library: opening a folder draws the collection once, so the flight survives the address change', async () => {
    const before = location.hash;
    const root = fixture();
    const lib = StashLibrary.mount(root, { chrome: createChromeStub({ data: DATA() }), useHash: true, prefs: createMemoryStorage(), fetch: () => Promise.reject(new Error('offline')) });
    try {
      history.replaceState(null, '', '#/');
      await lib.ready;
      await until(() => root.querySelector('.folders .folder'), 'home drawn');
      root.querySelector('.folders .folder').click();
      const head = root.querySelector('.coll-head');
      assert.ok(head, 'collection drawn straight away');
      await new Promise((r) => setTimeout(r, 60)); // the address bar's change event arrives now
      assert.equal(location.hash, '#/collection/c1');
      assert.equal(root.querySelector('.coll-head'), head, 'not redrawn (which would cut the flight short)');
      history.back(); // Back still works: a change navigate() didn't make is drawn
      await until(() => root.querySelector('.folders'), 'Back returns to the library');
    } finally {
      lib.destroy(); history.replaceState(null, '', before || location.pathname); root.replaceChildren();
    }
  });

  test('library: a collection page is its open folder over a list where every title reads in full', async () => {
    const l = await openLibrary(DATA(), { route: '#/collection/c1' });
    const folder = l.$('.coll-head .coll-folder .folder');
    assert.ok(folder && folder.classList.contains('is-open'), 'the folder heads the page, open');
    assert.equal(folder.tagName, 'DIV', 'the header folder is a picture, not a link');
    const sheets = l.$$('.sheet');
    assert.equal(getComputedStyle(sheets[1]).marginTop, '10px', 'saves no longer overlap');
    assert.equal(getComputedStyle(l.$('.sheet-title')).whiteSpace, 'normal', 'long titles wrap instead of being cut');
    l.$$('.sheet-head')[0].click();
    assert.ok(sheets[0].classList.contains('is-open') && sheets[1].matches('.sheet-stack:has(> .sheet.is-open) > .sheet:not(.is-open)'), 'the other saves step back while one is open');
    assert.ok(l.$('.crumbs a[href="#/"]'), 'Library leads back');
    l.done();
  });

  test('library: rename a collection, then delete it with Undo; saves stay', async () => {
    const l = await openLibrary(DATA(), { route: '#/collection/c1' });
    l.btn('Rename').click();
    const input = l.$('.rename-input'); input.value = 'Brand refresh';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await until(() => l.chrome.data.collections[0].name === 'Brand refresh', 'renamed');
    await until(() => l.$('.folder-title') && l.$('.folder-title').textContent === 'Brand refresh', 'heading updated');
    l.btn('Delete collection').click();
    await until(() => l.lib.route.type === 'home', 'back home');
    assert.equal(l.chrome.data.collections.length, 1);
    assert.equal(Object.keys(l.chrome.data).filter((k) => k.startsWith('link:')).length, 5, 'saves stay');
    const toast = await until(() => document.querySelector('.toast'), 'toast');
    assert.includes(toast.textContent, 'Its saves are still in your library');
    l.btn('Undo', toast).click();
    await until(() => l.chrome.data.collections.some((c) => c.id === 'c1'), 'restored');
    l.done();
  });

  const cardFor = (l, url) => l.$$('.card').find((c) => c.dataset.url === url);
  const action = (l, url, name) => [...cardFor(l, url).querySelectorAll('.card-actions .pill-action')].find((b) => b.textContent.trim() === name);

  test('library: each card has one set of actions (no ⋯ menu), reachable by keyboard', async () => {
    const l = await openLibrary();
    const card = cardFor(l, 'https://site4.example/p4');
    assert.equal(card.querySelector('.more'), null, 'no ⋯ button');
    assert.deepEqual([...card.querySelectorAll('.card-actions .pill-action')].map((b) => b.textContent.trim()), ['Open', 'Pin', 'Edit', 'Delete']);
    assert.equal(action(l, 'https://site4.example/p4', 'Pin').getAttribute('aria-label'), 'Pin “Linen overshirt”');
    assert.equal(action(l, 'https://site4.example/p4', 'Pin').tabIndex, 0, 'Pin, Edit and Delete are in the tab order');
    assert.equal(action(l, 'https://site4.example/p4', 'Open').tabIndex, -1, 'Open duplicates the title link');
    action(l, 'https://site4.example/p4', 'Pin').focus();
    // Headless runs can freeze CSS transitions, so check focus rather than the bar's live opacity
    // (library.css reveals the bar with .card:focus-within).
    assert.equal(document.activeElement, action(l, 'https://site4.example/p4', 'Pin'));
    assert.ok(card.matches(':focus-within'), 'card counts as focused, which reveals the bar');
    l.done();
  });

  test('library: Delete on a card shows an Undo message that stays until closed', async () => {
    const l = await openLibrary();
    action(l, 'https://site4.example/p4', 'Delete').click();
    await until(() => !l.chrome.data['link:https://site4.example/p4'], 'deleted');
    const toast = await until(() => document.querySelector('.toast'), 'toast');
    assert.includes(toast.textContent, 'Deleted “Linen overshirt”');
    await new Promise((r) => setTimeout(r, 400));
    assert.ok(document.querySelector('.toast'), 'no timer');
    l.btn('Undo', toast).click();
    await until(() => l.chrome.data['link:https://site4.example/p4'], 'restored');
    l.done();
  });

  test('library: counts are dials that roll when a save is deleted or restored', async () => {
    const l = await openLibrary();
    const everything = () => document.querySelector('.side-row[href="#/"] .count .dial');
    const before = Number(everything().textContent);
    assert.ok(before > 0);
    action(l, 'https://site4.example/p4', 'Delete').click();
    await until(() => everything() && everything().textContent === String(before - 1), 'Everything counts down');
    const dial = everything();
    if (!globalThis.StashUI.reducedMotion()) assert.ok([...dial.querySelectorAll('.dg')].some((w) => w.dataset.o !== undefined), 'the changed digit rolls');
    assert.includes(document.querySelector('.page-head .mono').textContent, `${before - 1} saves`);
    l.btn('Undo', await until(() => document.querySelector('.toast'), 'toast')).click();
    await until(() => everything().textContent === String(before), 'Everything counts back up');
    l.done();
  });

  test('library: Pin on a card pins it, and the pinned card offers Unpin', async () => {
    const l = await openLibrary();
    action(l, 'https://site4.example/p4', 'Pin').click();
    await until(() => l.chrome.data['link:https://site4.example/p4'].pinned, 'pinned');
    await until(() => action(l, 'https://site4.example/p4', 'Unpin'), 'Unpin shown');
    l.done();
  });

  test('library: Edit changes title, kind, note and collections (no separate “Add to collection”)', async () => {
    const l = await openLibrary();
    action(l, 'https://site4.example/p4', 'Edit').click();
    const dialog = l.$('dialog');
    dialog.querySelector('#edit-title').value = 'Linen overshirt, sage';
    dialog.querySelector('#edit-note').value = 'size M';
    dialog.querySelector('.chip[data-kind="look"]').click();
    [...dialog.querySelectorAll('[aria-label="Collections"] .chip')].find((b) => b.textContent.trim() === 'Recipes').click();
    dialog.querySelector('form').requestSubmit();
    await until(() => l.chrome.data['link:https://site4.example/p4'].note === 'size M', 'saved');
    const s = l.chrome.data['link:https://site4.example/p4'];
    assert.equal(s.title, 'Linen overshirt, sage'); assert.equal(s.kind, 'look');
    assert.deepEqual(s.collections, ['c2']);
    l.done();
  });

  test('library: a load failure explains itself and Try again recovers', async () => {
    const chrome = createChromeStub({ data: DATA() }); chrome.failures.get = new Error('IO');
    const l = await openLibrary(undefined, { chrome });
    assert.includes(l.main().textContent, 'Couldn’t load your library');
    chrome.failures.get = null; l.btn('Try again').click();
    await until(() => l.$('.card'), 'cards');
    l.done();
  });

  test('library: saves made elsewhere appear without reloading; List view shows rows', async () => {
    const l = await openLibrary();
    await Stash.createStore(l.chrome.storage.local).save({ url: 'https://new.example/', title: 'Fresh save' });
    await until(() => l.titles().includes('Fresh save'), 'live update');
    l.$('button[aria-label="List view"]').click();
    assert.ok(l.$$('.row-item').length >= 5);
    l.done();
  });

  test('library: the Grid / List toggle sits beside the list it changes, as icons, and nowhere else', async () => {
    const l = await openLibrary();
    assert.equal(l.$('.topbar .seg'), null, 'not in the top bar');
    const heads = l.$$('.section-head').filter((s) => s.querySelector('.seg'));
    assert.equal(heads.length, 1);
    assert.includes(heads[0].textContent, 'Recently saved');
    const buttons = [...heads[0].querySelectorAll('.seg button')];
    assert.deepEqual(buttons.map((b) => b.getAttribute('aria-label')), ['Grid view', 'List view']);
    assert.ok(buttons.every((b) => b.textContent.trim() === '' && b.querySelector('svg')), 'icons, no words');
    l.lib.navigate('#/kind/look');
    assert.ok(l.$('.page-head .seg'), 'kind lists can switch too');
    l.lib.navigate('#/collection/c1');
    assert.equal(l.$('.seg'), null, 'a collection is a stack, so no toggle');
    l.done();
  });

  test('library: the light/dark toggle switches the theme, remembers it, and the popup follows', async () => {
    const html = document.documentElement;
    const prefs = createMemoryStorage();
    try {
      prefs.setItem(StashUI.THEME_KEY, 'light');
      const l = await openLibrary(DATA(), { prefs });
      assert.equal(html.dataset.theme, 'light', 'a saved choice is applied on open');
      const toggle = l.$('.topbar .theme-toggle');
      assert.ok(toggle, 'in the top bar');
      assert.equal(toggle.getAttribute('aria-label'), 'Switch to dark mode');
      toggle.click();
      assert.equal(html.dataset.theme, 'dark');
      assert.equal(prefs.getItem(StashUI.THEME_KEY), 'dark', 'remembered');
      assert.equal(toggle.getAttribute('aria-label'), 'Switch to light mode');
      assert.equal(getComputedStyle(html).getPropertyValue('--canvas').trim().toUpperCase(), '#110F0B', 'dark paper');
      l.done();
      // The popup reads the same choice when it opens.
      delete html.dataset.theme;
      StashUI.applyTheme(prefs);
      assert.equal(html.dataset.theme, 'dark');
    } finally { delete html.dataset.theme; }
  });

  test('library: new collection from the sidebar, and Show all sites', async () => {
    const data = DATA();
    for (const n of [6, 7]) data[`link:https://site${n}.example/p${n}`] = it(n, 'other');
    const l = await openLibrary(data);
    l.btn('+ New collection', l.$('.sidebar')).click();
    const input = l.$('.side-input'); input.value = 'Lisbon trip';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await until(() => l.lib.route.type === 'collection', 'opened the new collection');
    assert.ok(l.chrome.data.collections.some((c) => c.name === 'Lisbon trip'));
    const showAll = l.btn('Show all 7 sites'); assert.ok(showAll);
    showAll.click();
    assert.equal(l.$$('.side-row .favicon').length, 7);
    l.done();
  });

  test('library: routes parse and build both ways', () => {
    const { parseRoute, buildRoute } = StashLibrary;
    for (const r of [{ type: 'home', q: '' }, { type: 'search', q: 'blue poster' }, { type: 'kind', value: 'look', q: '' }, { type: 'site', value: 'are.na', q: 'x' }, { type: 'collection', value: 'c_1', q: '' }]) {
      assert.deepEqual(parseRoute(buildRoute(r)), r);
    }
  });
})();
