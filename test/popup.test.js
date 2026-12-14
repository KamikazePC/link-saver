// The popup: Save, kind picker, collections, Saved + Undo, Already saved, Deleted + Undo, finder, errors and drafts.
(function () {
  'use strict';
  const { test, assert, until, fixture } = T;
  const PIN = { id: 7, url: 'https://www.pinterest.com/pin/123#top', title: 'Swiss Style posters' };
  const PIN_URL = 'https://www.pinterest.com/pin/123';
  const COLS = { schema: 2, collections: [{ id: 'c1', name: 'Rebrand inspo', createdAt: '2026-01-01T00:00:00.000Z' }, { id: 'c2', name: 'Recipes', createdAt: '2026-01-02T00:00:00.000Z' }] };
  const saved = (extra = {}) => ({ url: PIN_URL, title: 'Swiss Style posters', kind: 'look', note: 'for the rebrand', collections: ['c1'], pinned: false, visits: 3, savedAt: '2026-09-14T10:00:00.000Z', ...extra });

  async function openPopup({ tab = PIN, data = COLS, drafts = createMemoryStorage(), chrome } = {}) {
    chrome = chrome || createChromeStub({ tab, data });
    const root = fixture(); let closed = 0;
    await StashPopup.mount(root, { chrome, drafts, close: () => { closed += 1; } });
    const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
    const button = (text) => $$('button').find((b) => b.textContent.trim() === text);
    return { chrome, root, drafts, $, $$, button, get closed() { return closed; }, text: () => root.textContent,
      type(sel, v) { const el = $(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); },
      submit: () => $('form').requestSubmit() };
  }
  const menuItems = () => [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')];
  // Resting position (offsets ignore the opening animation's transforms).
  const centre = (el) => ({ x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 });

  test('popup: the kind picker is a cluster: current kind in the centre, six kinds in a ring', async () => {
    const p = await openPopup();
    p.$('.kind-chip').click();
    const items = menuItems();
    const mid = centre(items.find((b) => b.dataset.kind === 'look'));
    assert.ok(items.find((b) => b.dataset.kind === 'look').classList.contains('is-current'));
    for (const b of items.filter((x) => x.dataset.kind !== 'look')) {
      const c = centre(b), d = Math.hypot(c.x - mid.x, c.y - mid.y);
      assert.ok(Math.abs(d - 76) < 2, `${b.dataset.kind} sits on the ring (${d.toFixed(1)}px)`);
    }
    const rows = new Set(items.map((b) => Math.round(centre(b).y))).size;
    assert.equal(rows, 3, 'two on top, three in the middle, two below');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });

  test('popup: the page behind the kind picker blurs, the chip stays sharp, and tapping the blur closes it', async () => {
    const p = await openPopup();
    const chip = p.$('.kind-chip'); chip.click();
    const veil = document.querySelector('.orbit-veil');
    assert.ok(veil, 'blurred backdrop while open');
    assert.equal(veil.getAttribute('aria-hidden'), 'true');
    assert.ok(chip.classList.contains('orbit-anchor'), 'chip lifted above the blur');
    veil.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    assert.equal(menuItems().length, 0, 'tapping the blur closes the picker');
    await until(() => !document.querySelector('.orbit-veil'), 'blur removed');
    assert.equal(chip.classList.contains('orbit-anchor'), false);
  });

  test('popup: tapping the chip again closes the kind picker instead of reopening it', async () => {
    const p = await openPopup();
    const chip = p.$('.kind-chip');
    chip.click();
    assert.equal(menuItems().length, 7);
    chip.click();
    assert.equal(menuItems().length, 0, 'closed');
    assert.equal(chip.getAttribute('aria-expanded'), 'false');
    assert.equal(document.activeElement, chip);
    chip.click();
    assert.equal(menuItems().length, 7, 'a third tap opens it again');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });

  test('popup: hovering kinds never moves the circles (no layout shift)', async () => {
    const p = await openPopup();
    p.$('.kind-chip').click();
    const items = menuItems();
    const at = () => items.map((b) => b.getBoundingClientRect().left + b.offsetLeft).join(',');
    const panel = document.querySelector('.kind-orbit'); const w = panel.offsetWidth, before = at();
    for (const b of items) b.dispatchEvent(new PointerEvent('pointerenter'));
    assert.equal(panel.offsetWidth, w, 'panel width is fixed'); assert.equal(at(), before, 'circles stay put');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });

  test('popup: shows a picture of the page and saves it with the link', async () => {
    if (!(await T.canDecodeImages())) return T.skip('this browser cannot decode images');
    const chrome = createChromeStub({ tab: PIN, data: COLS }); chrome.screenshot = fakeScreenshot();
    const p = await openPopup({ chrome });
    const img = await until(() => p.$('.preview-img'), 'page picture');
    assert.ok(img.src.startsWith('data:image/jpeg'), 'shrunk to a JPEG');
    assert.equal(img.alt, '');
    assert.ok(p.$('.preview').classList.contains('has-thumb'));
    p.$('.kind-chip').click(); menuItems().find((b) => b.dataset.kind === 'watch').click();
    assert.ok(p.$('.preview-img'), 'changing kind keeps the picture');
    p.submit(); await until(() => p.$('.screen-saved'), 'saved');
    const thumb = p.chrome.data[`thumb:${PIN_URL}`];
    assert.ok(thumb && thumb.startsWith('data:image/jpeg'));
    assert.ok(thumb.length < 120000, `small enough to store (${thumb.length} chars)`);
  });

  test('popup: on protected pages there is no picture, just the kind colour', async () => {
    const p = await openPopup();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(p.$('.preview-img'), null);
    assert.ok(p.$('.preview svg'), 'kind icon instead');
  });

  test('popup: the kind picker buds out of the chip and goes back into it', async () => {
    const p = await openPopup();
    const chip = p.$('.kind-chip'); chip.click();
    const panel = document.querySelector('.kind-orbit');
    assert.ok(document.getElementById('stash-goo'), 'goo filter for the stretching necks');
    assert.ok(panel.querySelectorAll('.orbit-blob')[0].getAnimations().length > 0, 'circles animate out of the chip');
    assert.equal(chip.getAttribute('aria-expanded'), 'true');
    menuItems().find((b) => b.dataset.kind === 'buy').click();
    assert.equal(menuItems().length, 0, 'menu leaves at once');
    assert.equal(document.activeElement, chip, 'focus back on the chip');
    assert.equal(chip.getAttribute('aria-expanded'), 'false');
    await until(() => !document.body.contains(panel), 'panel removed after collapsing');
    assert.equal(chip.textContent, 'Buy');
  });

  test('popup: save detects the kind, labels the note, and files into the chosen collection', async () => {
    const p = await openPopup();
    assert.equal(p.$('.kind-chip').textContent, 'Look');
    assert.equal(p.$('.preview').dataset.kind, 'look');
    assert.equal(p.$('.title').textContent, 'Swiss Style posters');
    assert.includes(p.$('.site').textContent, 'pinterest.com');
    const note = p.$('textarea'); assert.equal(p.$(`label[for="${note.id}"]`).textContent, 'Note · optional');
    assert.equal(p.$('button[type=submit]').textContent, 'Save');
    p.type('textarea', 'Layout ideas');
    p.button('Rebrand inspo').click();
    assert.equal(p.$('button[type=submit]').textContent, 'Save to Rebrand inspo');
    p.button('Pin to top').click();
    p.submit();
    await until(() => p.$('.screen-saved'), 'saved screen');
    const s = p.chrome.data[`link:${PIN_URL}`];
    assert.equal(s.kind, 'look'); assert.equal(s.note, 'Layout ideas'); assert.deepEqual(s.collections, ['c1']); assert.equal(s.pinned, true);
    assert.equal(p.$('.headline').textContent, 'Filed in Rebrand inspo');
    assert.equal(p.$('.new-sheet').dataset.kind, 'look');
    // The new save is a page of the folder, in front of the others and behind the front flap, so it can drop into the pocket.
    const sheet = p.$('.new-sheet');
    assert.ok(sheet.parentElement.classList.contains('rig'), 'new save sits inside the folder rig');
    assert.ok(sheet.nextElementSibling.classList.contains('front'), 'new save is drawn just behind the front flap');
    await until(() => /saves in Rebrand inspo/.test(p.$('.screen-saved .mono').textContent) && !p.$('.saved-art .folder.is-open') && p.$('.saved-art .summary').textContent === p.$('.screen-saved .mono').textContent.replace(' in Rebrand inspo', ''), 'folder closes on the new save with the count in step');
  });

  test('popup: counts are dials that roll only the digits that change and still read as plain numbers', async () => {
    const U = globalThis.StashUI;
    const d = U.dial(29);
    document.body.append(d);
    assert.equal(d.textContent, '29');
    assert.deepEqual([...d.querySelectorAll('.dg')].map((w) => w.dataset.d), ['2', '9']);
    U.setDial(d, 30);
    assert.equal(d.textContent, '30', 'the text is the new number at once');
    const rolling = [...d.querySelectorAll('.dg')];
    assert.deepEqual(rolling.map((w) => w.dataset.o), ['2', '9'], 'both digits roll from 29 to 30');
    U.setDial(d, 31);
    assert.deepEqual([...d.querySelectorAll('.dg')].map((w) => w.dataset.o), [undefined, '0'], 'only the ones roll from 30 to 31');
    await until(() => [...d.querySelectorAll('.dg')].every((w) => w.dataset.o === undefined), 'dial settles');
    assert.deepEqual([...d.querySelectorAll('.dg')].map((w) => w.dataset.d), ['3', '1']);
    U.setDial(d, 9);
    await until(() => d.querySelectorAll('.dg').length === 1, 'a dropped digit rolls away');
    d.remove();
  });

  test('popup: a new save starts with no collection picked, even right after filing one', async () => {
    const drafts = createMemoryStorage();
    const a = await openPopup({ drafts });
    a.button('Rebrand inspo').click();
    a.submit();
    await until(() => a.$('.screen-saved'), 'saved screen');
    const b = await openPopup({ drafts, tab: { id: 2, url: 'https://other.com/', title: 'Other' } });
    assert.deepEqual(b.$$('.collections .chip[aria-pressed]').map((c) => c.getAttribute('aria-pressed')), ['false', 'false']);
    assert.equal(b.$('button[type=submit]').textContent, 'Save');
  });

  test('popup: the Saved screen never closes on a timer, and Undo puts everything back', async () => {
    const p = await openPopup();
    p.type('textarea', 'keep me'); p.submit();
    await until(() => p.$('.screen-saved'), 'saved screen');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(p.closed, 0, 'no auto-close');
    p.button('Undo').click();
    await until(() => p.$('.screen-save'), 'back to the form');
    assert.equal(p.chrome.data[`link:${PIN_URL}`], undefined, 'save removed');
    assert.equal(p.$('textarea').value, 'keep me');
    assert.includes(p.$('.status').textContent, 'Not saved');
  });

  test('popup: the kind chip opens a menu that explains every kind and changes it', async () => {
    const p = await openPopup();
    const chip = p.$('.kind-chip'); chip.click();
    const items = menuItems();
    assert.equal(items.length, 7);
    assert.includes(items[2].textContent, 'images, posters, moodboards');
    assert.equal(document.activeElement, items[2], 'focus starts on the current kind');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    assert.equal(document.activeElement, items[1]);
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(menuItems().length, 0); assert.equal(document.activeElement, chip, 'focus returns to the chip');
    assert.equal(p.closed, 0, 'Escape closed the menu, not the popup');
    chip.click(); menuItems().find((b) => b.textContent.startsWith('Watch')).click();
    assert.equal(p.$('.kind-chip').textContent, 'Watch'); assert.equal(p.$('.preview').dataset.kind, 'watch');
    p.submit(); await until(() => p.$('.screen-saved'), 'saved');
    assert.equal(p.chrome.data[`link:${PIN_URL}`].kind, 'watch');
  });

  test('popup: "+ New" creates a collection and selects it', async () => {
    const p = await openPopup();
    p.button('+ New').click();
    const input = p.$('.chip-input'); input.value = 'Posters';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await until(() => p.button('Posters') && p.button('Posters').getAttribute('aria-pressed') === 'true', 'new chip selected');
    assert.ok(p.chrome.data.collections.some((c) => c.name === 'Posters'));
    assert.equal(p.$('button[type=submit]').textContent, 'Save to Posters');
  });

  test('popup: the title can be edited with the Edit title button', async () => {
    const p = await openPopup();
    p.$('[aria-label="Edit title"]').click();
    const input = p.$('.title-input'); assert.equal(input.hidden, false);
    input.value = 'My posters'; input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    assert.equal(p.$('.title').textContent, 'My posters');
    p.submit(); await until(() => p.$('.screen-saved'), 'saved');
    assert.equal(p.chrome.data[`link:${PIN_URL}`].title, 'My posters');
  });

  test('popup: an already-saved page shows when, how often, and lets you change it', async () => {
    const p = await openPopup({ data: { ...COLS, [`link:${PIN_URL}`]: saved() } });
    assert.ok(p.$('.screen-already'));
    assert.includes(p.$('.saved-badge').textContent, 'Saved on');
    assert.includes(p.text(), 'Opened 3 times');
    assert.equal(p.$('textarea').value, 'for the rebrand');
    assert.equal(p.button('Rebrand inspo').getAttribute('aria-pressed'), 'true', 'its collection is ticked');
    p.type('textarea', 'updated'); p.button('Recipes').click();
    p.button('Save changes').click();
    await until(() => /Changes saved/.test(p.$('.status').textContent), 'confirmation');
    const s = p.chrome.data[`link:${PIN_URL}`];
    assert.equal(s.note, 'updated'); assert.deepEqual(s.collections, ['c1', 'c2']); assert.equal(s.savedAt, '2026-09-14T10:00:00.000Z');
  });

  test('popup: Delete from library shows Deleted, and Undo restores it with its note', async () => {
    const p = await openPopup({ data: { ...COLS, [`link:${PIN_URL}`]: saved() } });
    p.button('Delete from library').click();
    await until(() => p.$('.screen-deleted'), 'deleted screen');
    assert.equal(p.chrome.data[`link:${PIN_URL}`], undefined);
    assert.includes(p.text(), '“Swiss Style posters” and its note are gone');
    await new Promise((r) => setTimeout(r, 200)); assert.ok(p.button('Undo'), 'Undo does not time out');
    p.button('Undo').click();
    await until(() => p.$('.screen-already'), 'restored');
    assert.equal(p.chrome.data[`link:${PIN_URL}`].note, 'for the rebrand');
    assert.includes(p.$('.status').textContent, 'Restored');
  });

  test('popup: a page saved elsewhere while the popup was open is reported, not copied', async () => {
    const p = await openPopup();
    p.chrome.data[`link:${PIN_URL}`] = saved({ note: 'from another window' });
    p.submit();
    await until(() => p.$('.screen-already'), 'already screen');
    assert.includes(p.$('.status').textContent, 'already in your library');
    assert.equal(Object.keys(p.chrome.data).filter((k) => k.startsWith('link:')).length, 1);
  });

  test('popup: on pages that can’t be saved it becomes a finder', async () => {
    const data = { ...COLS, 'link:https://a.com/': saved({ url: 'https://a.com/', title: 'Brutalist index', pinned: true, visits: 5 }), 'link:https://b.com/': saved({ url: 'https://b.com/', title: 'Grid systems', kind: 'read', pinned: false }) };
    const p = await openPopup({ tab: { id: 1, url: 'chrome://settings/' }, data });
    assert.includes(p.$('.notice').textContent, 'This page can’t be saved');
    assert.equal(p.$('form'), null);
    assert.equal(p.$('.finder-list').children.length, 1, 'pinned first');
    p.type('input[type=search]', 'grid');
    assert.includes(p.$('.finder-list').textContent, 'Grid systems');
    p.$('.finder-row').click();
    await until(() => p.chrome.createdTabs.length === 1, 'opened');
    assert.equal(p.chrome.createdTabs[0].url, 'https://b.com/');
    assert.equal(p.chrome.data['link:https://b.com/'].visits, 4, 'visit counted');
    assert.equal(p.closed, 1);
  });

  test('popup: if the tab can’t be read at all it explains instead of failing', async () => {
    const chrome = createChromeStub({ tab: PIN, data: COLS }); chrome.failures.query = new Error('tabs unavailable');
    const p = await openPopup({ chrome });
    assert.includes(p.$('.notice').textContent, 'No active tab');
  });

  test('popup: a storage failure on save keeps everything typed and can be retried', async () => {
    const p = await openPopup();
    p.type('textarea', 'important thoughts'); p.button('Rebrand inspo').click();
    p.chrome.failures.set = new Error('IO error');
    p.submit();
    const err = await until(() => p.$('.status-error'), 'error');
    assert.equal(err.getAttribute('role'), 'alert'); assert.includes(err.textContent, 'Couldn’t save this page');
    assert.equal(p.$('textarea').value, 'important thoughts');
    assert.includes(p.drafts.getItem(StashPopup.DRAFT_KEY), 'important thoughts');
    p.chrome.failures.set = null; p.submit();
    await until(() => p.$('.screen-saved'), 'saved after retry');
    assert.equal(p.drafts.getItem(StashPopup.DRAFT_KEY), null, 'draft cleared');
  });

  test('popup: a full storage quota says how to recover', async () => {
    const p = await openPopup();
    p.chrome.failures.set = new Error('QUOTA_BYTES quota exceeded');
    p.submit();
    assert.includes((await until(() => p.$('.status-error'), 'error')).textContent, 'Delete some saves, then save again');
  });

  test('popup: an unsaved draft comes back on the same page only', async () => {
    const drafts = createMemoryStorage();
    const a = await openPopup({ drafts }); a.type('textarea', 'half-written'); a.button('Recipes').click();
    const b = await openPopup({ drafts });
    assert.equal(b.$('textarea').value, 'half-written'); assert.equal(b.button('Recipes').getAttribute('aria-pressed'), 'true');
    const c = await openPopup({ drafts, tab: { id: 2, url: 'https://other.com/', title: 'Other' } });
    assert.equal(c.$('textarea').value, '');
  });

  test('popup: Library opens the library tab; Escape closes the popup', async () => {
    const p = await openPopup();
    p.root.firstChild.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(p.closed, 1);
    p.button('Library').click();
    await until(() => p.chrome.createdTabs.length === 1, 'tab');
    assert.equal(p.chrome.createdTabs[0].url, 'chrome-extension://test-id/library.html');
  });

  test('popup: works when localStorage is unavailable', async () => {
    const p = await openPopup({ drafts: createMemoryStorage({ broken: true }) });
    p.type('textarea', 'still fine'); p.submit();
    await until(() => p.$('.screen-saved'), 'saved');
  });
})();
