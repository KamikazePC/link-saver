// The toolbar popup. States: Save, Saved, Already saved, Deleted, and a finder on pages that can't be saved.
// Mounted into a container with injected dependencies so the tests can drive it with a fake chrome.
(function (root) {
  'use strict';
  const S = root.Stash, K = root.StashKinds, U = root.StashUI;
  const { h } = U;
  const DRAFT_KEY = 'stash:draft';
  // Filing motion on the Saved screen (see fileIntoFolder).
  const PAGE_TOPS = [18, 25.7, 33.4]; // the folder's page slots (ui.js folderTile), back to front
  const T = { arrive: 420, hold: 280, lead: 90, lift: 10, liftMs: 150, drop: 440, settle: 120 };
  const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
  const SPRING = 'linear(0, 0.21 8%, 0.6 18%, 0.89 28%, 1.04 38%, 1.09 46%, 1.07 55%, 1.02 66%, 0.99 78%, 1)';
  const later = (ms) => new Promise((r) => setTimeout(r, ms));

  // deps: { chrome, drafts (localStorage-like), close() }
  async function mount(container, deps) {
    const { chrome } = deps;
    const store = S.createStore(chrome.storage && chrome.storage.local);
    const drafts = safeStorage(deps.drafts);
    U.applyTheme(deps.drafts, container.ownerDocument); // follows the library's light/dark choice
    const close = deps.close || (() => {});
    const libraryUrl = (hash = '') => chrome.runtime.getURL('library.html') + hash;
    let total = 0, collections = [];

    container.replaceChildren(h('p', { class: 'muted', role: 'status' }, 'Loading…'));
    container.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) close(); });

    let tab;
    try { [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); } catch (err) { console.error('Stash: could not read the current tab', err); }
    const check = S.checkSavable(tab);

    let loadError = null;
    try { [total, collections] = await Promise.all([store.list().then((l) => l.length), store.listCollections()]); }
    catch (err) { console.error('Stash: could not load the library', err); loadError = err.message; }

    if (!check.ok) return renderFinder(check.reason);
    // A picture of the page as you see it right now. It arrives a moment after the popup opens.
    const shot = S.capturePreview(chrome, tab && tab.windowId);
    let existing = null, storedThumb = null;
    try { existing = await store.find(check.url); } catch (err) { loadError = loadError || err.message; }
    if (existing) {
      try { storedThumb = await store.getThumb(check.url); } catch { /* the save still shows without its picture */ }
      const card = renderAlready(existing);
      if (storedThumb) card.setThumb(storedThumb);
      else shot.then((t) => { if (!t) return; card.setThumb(t); store.saveThumb(check.url, t).catch(() => {}); });
      return;
    }
    const card = renderSave({ loadError });
    shot.then((t) => { if (t) card.setThumb(t); });
    return;

    // ---------- Shared pieces ----------

    function topBar() {
      return h('header', { class: 'top' },
        U.icon('logo'),
        h('span', { class: 'brand' }, 'Stash'),
        h('span', { class: 'chip total' }, U.dial(total), h('span', { class: 'unit' }, total === 1 ? ' save' : ' saves')),
        h('button', { type: 'button', class: 'link-btn small', onclick: () => openLibrary() }, 'Library', U.icon('arrow-up-right')));
    }

    async function openLibrary(hash) {
      try { await chrome.tabs.create({ url: libraryUrl(hash) }); close(); } catch (err) { console.error('Stash: could not open the library', err); }
    }

    function screen(name, ...children) {
      container.replaceChildren(h('div', { class: `screen screen-${name}` }, topBar(), ...children));
    }

    // Preview card: a picture of the page (or the kind colour + icon until one exists), kind chip,
    // title with edit, site. The kind colour stays visible as a strip along the bottom of the picture.
    function previewCard(state, { onKind, badge } = {}) {
      const tile = h('div', { class: 'preview', dataset: { kind: state.kind } });
      tile.append(U.svg(K.kindIcon(state.kind, 40)));
      const setThumb = (dataUrl) => {
        if (!dataUrl) return;
        state.thumb = dataUrl;
        const img = h('img', { class: 'preview-img', src: dataUrl, alt: '' });
        tile.firstChild.replaceWith(img); tile.classList.add('has-thumb');
      };
      const chip = h('button', { type: 'button', class: 'chip kind-chip', dataset: { kind: state.kind }, 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': `Kind: ${U.kindLabel(state.kind)}. Change kind` }, h('span', {}, U.kindLabel(state.kind)), U.icon('chevron-down'));
      chip.addEventListener('click', (e) => {
        // The chevron turns over with the picker (base.css); a keyboard press turns it at once.
        if (!U.flourish(e)) U.instant(chip);
        U.openKindPicker(chip, {
          current: state.kind,
          onSelect: (id) => {
            const k = K.kindById(id);
            state.kind = k.id; onKind && onKind(k.id);
            // Swap only the icon so the chip stays in place (and keeps focus).
            tile.dataset.kind = k.id;
            if (!tile.classList.contains('has-thumb')) tile.firstChild.replaceWith(U.svg(K.kindIcon(k.id, 40)));
            chip.dataset.kind = k.id; chip.firstChild.textContent = k.label; chip.setAttribute('aria-label', `Kind: ${k.label}. Change kind`);
          },
        });
      });
      tile.append(chip);
      if (badge) tile.append(badge);

      const title = h('span', { class: 'title' }, state.title);
      const input = h('input', { class: 'title-input', type: 'text', value: state.title, maxlength: String(S.LIMITS.title), 'aria-label': 'Title', hidden: true });
      const edit = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Edit title', title: 'Edit title' }, U.icon('edit'));
      const finish = () => { state.title = input.value.trim() || state.title; title.textContent = state.title; input.hidden = true; title.hidden = false; edit.hidden = false; };
      edit.addEventListener('click', () => { title.hidden = true; edit.hidden = true; input.hidden = false; input.focus(); input.select(); });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(); edit.focus(); } if (e.key === 'Escape') { e.preventDefault(); input.value = state.title; finish(); edit.focus(); } });
      input.addEventListener('blur', finish);
      input.addEventListener('input', () => { state.title = input.value; state.onInput && state.onInput(); });

      const card = h('div', { class: 'preview-card' }, tile,
        h('div', { class: 'details' },
          h('div', { class: 'title-row' }, title, input, edit),
          h('div', { class: 'site' }, S.hostOf(state.url))));
      card.setThumb = setThumb;
      if (state.thumb) setThumb(state.thumb);
      return card;
    }

    function noteField(state) {
      const id = `note-${Math.random().toString(36).slice(2, 7)}`;
      const ta = h('textarea', { id, class: 'field', rows: '2', maxlength: String(S.LIMITS.note), placeholder: 'For the rebrand moodboard' });
      ta.value = state.note || '';
      ta.addEventListener('input', () => { state.note = ta.value; state.onInput && state.onInput(); });
      return { el: h('div', {}, h('label', { class: 'caps field-label', for: id }, 'Note · optional'), ta), ta };
    }

    // Collection chips: toggle any number; "+ New" turns into a name field.
    function collectionPicker(state, onChange) {
      let justOn = null; // the chip a pointer just turned on: its tick draws itself
      const wrap = h('div', { class: 'collections', role: 'group', 'aria-label': 'Collections' });
      const label = h('p', { class: 'caps' }, 'Collection');
      function render() {
        wrap.replaceChildren(...collections.map((c) => {
          const on = state.collections.includes(c.id);
          const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), onclick: (e) => {
            state.collections = on ? state.collections.filter((x) => x !== c.id) : [...state.collections, c.id];
            justOn = !on && U.flourish(e) ? c.id : null;
            render(); onChange(); wrap.querySelector(`[data-id="${c.id}"]`).focus();
          }, dataset: { id: c.id } }, on ? U.icon('check') : null, c.name);
          return b;
        }), newChip());
        if (justOn) U.drawTick(wrap.querySelector(`[data-id="${justOn}"] svg`));
        justOn = null;
      }
      function newChip() {
        const b = h('button', { type: 'button', class: 'chip dashed' }, '+ New');
        b.addEventListener('click', () => {
          const input = h('input', { class: 'chip-input', type: 'text', maxlength: String(S.LIMITS.collectionName), placeholder: 'Collection name', 'aria-label': 'New collection name' });
          b.replaceWith(input); input.focus();
          const done = async (commit) => {
            if (commit && input.value.trim()) {
              try {
                const c = await store.createCollection(input.value);
                if (!collections.some((x) => x.id === c.id)) collections = [...collections, c];
                if (!state.collections.includes(c.id)) state.collections = [...state.collections, c.id];
                onChange();
              } catch (err) { setStatus(err.message, 'error'); }
            }
            render();
          };
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(true); } if (e.key === 'Escape') { e.preventDefault(); done(false); } });
          input.addEventListener('blur', () => done(true), { once: true });
        });
        return b;
      }
      render();
      return h('div', {}, label, wrap);
    }

    function pinToggle(state, onChange) {
      const label = h('span', {});
      const b = h('button', { type: 'button', class: 'chip pin-toggle', 'aria-pressed': String(!!state.pinned) }, U.icon('pin'), label);
      const sync = () => { label.textContent = state.pinned ? 'Pinned to top' : 'Pin to top'; b.setAttribute('aria-pressed', String(!!state.pinned)); };
      // Pinning floods the star and pops it once; unpinning drains it, quicker (base.css).
      b.addEventListener('click', (e) => {
        state.pinned = !state.pinned;
        if (!U.flourish(e)) U.instant(b); else if (state.pinned) U.popIcon(b.firstChild);
        sync(); onChange && onChange();
      });
      sync();
      return b;
    }

    function statusEl() { return container.querySelector('.status'); }
    function setStatus(message, kind) {
      const s = statusEl(); if (!s) return;
      s.textContent = message || '';
      s.className = `status${kind === 'error' ? ' status-error' : ''}`;
      s.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    }
    function nameOf(id) { return (collections.find((c) => c.id === id) || {}).name; }
    function saveLabel(ids) { return ids.length === 1 ? `Save to ${nameOf(ids[0])}` : ids.length > 1 ? `Save to ${ids.length} collections` : 'Save'; }

    // ---------- Save ----------

    function renderSave({ loadError, restored } = {}) {
      const draft = drafts.read(DRAFT_KEY);
      const base = restored || (draft && draft.url === check.url ? draft : null);
      const state = {
        url: check.url,
        title: (base && base.title) || check.title,
        kind: (base && base.kind) || K.detectKind(check.url),
        note: (base && base.note) || '',
        // Nothing is picked for a new save: a collection is always the user's choice.
        collections: base ? (base.collections || []).filter((id) => collections.some((c) => c.id === id)) : [],
        pinned: !!(base && base.pinned),
        thumb: (restored && restored.thumb) || null,
      };
      state.onInput = () => drafts.write(DRAFT_KEY, { url: state.url, title: state.title, kind: state.kind, note: state.note, collections: state.collections, pinned: state.pinned });

      const submit = h('button', { type: 'submit', class: 'btn btn-primary btn-block' }, saveLabel(state.collections));
      const sync = () => { submit.textContent = saveLabel(state.collections); state.onInput(); };
      const note = noteField(state);
      note.ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); } });
      const pcard = previewCard(state, { onKind: sync });
      const form = h('form', { class: 'stack-form', novalidate: true },
        pcard,
        note.el,
        collectionPicker(state, sync),
        h('div', { class: 'row' }, pinToggle(state, sync)),
        h('p', { class: 'status', role: 'status' }),
        submit);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true; submit.textContent = 'Saving…'; setStatus('');
        try {
          const result = await store.save({ url: state.url, title: state.title, kind: state.kind, note: state.note, collections: state.collections, pinned: state.pinned, thumb: state.thumb });
          if (result.status === 'duplicate') { drafts.clear(DRAFT_KEY); return renderAlready(result.item, 'This page was already in your library, so nothing was copied.'); }
          drafts.clear(DRAFT_KEY);
          total += 1;
          return renderSaved(result.item, state);
        } catch (err) {
          if (!(err instanceof S.ValidationError)) console.error('Stash: save failed', err);
          state.onInput(); // nothing typed is lost
          submit.disabled = false; submit.textContent = saveLabel(state.collections);
          setStatus(err.message || 'Something went wrong. Try again.', 'error');
        }
      });
      screen('save', form);
      if (loadError) setStatus(`${loadError} You can still try saving.`, 'error');
      if (restored) setStatus('Not saved. Everything you typed is still here.');
      submit.focus();
      return pcard;
    }

    // ---------- Saved: the new sheet drops onto its collection's stack ----------

    async function renderSaved(item, state) {
      const cid = item.collections[0];
      let count = total, kinds = [item.kind];
      try {
        const all = await store.list();
        const inside = cid ? all.filter((i) => i.collections.includes(cid)) : all;
        count = inside.length; kinds = S.kindMix(inside).map(([k]) => k);
      } catch { /* the confirmation still makes sense without counts */ }
      const name = cid ? nameOf(cid) : 'Your library';
      const folder = U.folderTile({ name, count, kinds });
      // The new save is one more page of the folder: drawn in front of the others and behind the
      // front flap, so it can drop into the pocket.
      const newSheet = h('span', { class: 'folder-page new-sheet', dataset: { kind: item.kind }, style: `top:${PAGE_TOPS[2]}%;--i:2;--lean:var(--lean-2);--drop:var(--drop-2)` },
        h('span', { class: 'caps on-kind' }, `New · ${U.kindLabel(item.kind)}`),
        h('span', { class: 'new-title' }, item.title));
      folder.querySelector('.rig').insertBefore(newSheet, folder.querySelector('.front'));
      const art = h('div', { class: 'saved-art', 'aria-hidden': 'true' }, folder);
      // Counts are dials: they show the old numbers until the new save lands, then roll.
      const summary = folder.querySelector('.summary');
      const sumDial = U.dial(count), sumUnit = h('span', {});
      summary.replaceChildren(sumDial, sumUnit);
      const lineDial = U.dial(count), lineUnit = h('span', {});
      const countLine = h('p', { class: 'mono muted' }, lineDial, lineUnit);
      const showCount = (n, { animate = true, totalNow = total } = {}) => {
        const unit = n === 1 ? ' save' : ' saves';
        U.setDial(sumDial, n, { animate }); sumUnit.textContent = unit;
        U.setDial(lineDial, n, { animate }); lineUnit.textContent = `${unit}${cid ? ` in ${name}` : ''}`;
        const top = container.querySelector('.top .total');
        if (top) { U.setDial(top.querySelector('.dial'), totalNow, { animate }); top.querySelector('.unit').textContent = totalNow === 1 ? ' save' : ' saves'; }
      };
      const undo = h('button', { type: 'button', class: 'btn' }, 'Undo');
      undo.addEventListener('click', async () => {
        undo.disabled = true;
        try { const removed = await store.remove(item.url); total -= 1; renderSave({ restored: { ...state, url: item.url, thumb: (removed && removed.thumb) || state.thumb } }); }
        catch (err) { undo.disabled = false; setStatus(err.message, 'error'); }
      });
      screen('saved', art,
        h('h1', { class: 'headline' }, cid ? `Filed in ${name}` : 'Saved to your library'),
        countLine,
        h('p', { class: 'status', role: 'status' }),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: () => openLibrary(cid ? `#/collection/${cid}` : '') }, 'Open library'), undo));
      undo.focus();
      fileIntoFolder(folder, newSheet, count, showCount);
    }

    // ---------- Filing motion: the folder opens, the new save drops into its pocket, it closes ----------
    // The older pages step back one slot as the new one lands, so the folder still shows three.
    function stepBack(pages) {
      pages.forEach((p) => p.classList.add('shifting'));
      pages[0].style.opacity = '0';
      pages.slice(1).forEach((p, i) => { p.style.top = `${PAGE_TOPS[i]}%`; p.style.setProperty('--i', i); p.style.setProperty('--lean', `var(--lean-${i})`); p.style.setProperty('--drop', `var(--drop-${i})`); });
    }

    async function fileIntoFolder(folder, sheet, count, showCount) {
      const pages = [...folder.querySelectorAll('.folder-page:not(.new-sheet)')];
      if (U.reducedMotion() || !sheet.animate) { stepBack(pages); showCount(count, { animate: false }); return; }
      showCount(Math.max(count - 1, 0), { animate: false, totalNow: Math.max(total - 1, 0) });
      // Start above the folder (top of the picture), then lift and drop into the front slot.
      let y = -(folder.offsetHeight * PAGE_TOPS[2] / 100 + 34);
      sheet.style.translate = `0 ${y}px`;
      sheet.animate([{ opacity: 0, translate: `0 ${y - 16}px` }, { opacity: 1, translate: `0 ${y}px` }], { duration: T.arrive, easing: SPRING, fill: 'both' });
      await later(T.arrive + T.hold);
      folder.classList.add('is-open');
      await later(T.lead);
      await sheet.animate([{ translate: `0 ${y}px` }, { translate: `0 ${y - T.lift}px` }], { duration: T.liftMs, easing: OUT, fill: 'forwards' }).finished.catch(() => {});
      y -= T.lift;
      stepBack(pages);
      await sheet.animate([{ translate: `0 ${y}px` }, { translate: '0 0' }], { duration: T.drop, easing: SPRING, fill: 'forwards' }).finished.catch(() => {});
      showCount(count);
      await later(T.settle);
      folder.classList.remove('is-open');
    }

    // ---------- Already saved ----------

    function renderAlready(item, notice) {
      const state = { ...item };
      const badge = h('span', { class: 'saved-badge' }, U.icon('star-filled', 12), `Saved on ${S.formatDate(item.savedAt)}`);
      const note = noteField(state);
      const save = h('button', { type: 'button', class: 'btn btn-primary' }, 'Save changes');
      save.addEventListener('click', async () => {
        save.disabled = true; setStatus('');
        try {
          await store.update(item.url, { title: state.title, note: state.note, kind: state.kind, collections: state.collections, pinned: state.pinned });
          setStatus('Changes saved.');
        } catch (err) { setStatus(err.message, 'error'); }
        save.disabled = false;
      });
      const del = h('button', { type: 'button', class: 'link-btn small' }, 'Delete from library');
      del.addEventListener('click', async () => {
        del.disabled = true;
        try { const removed = await store.remove(item.url); total -= 1; renderDeleted(removed || item); }
        catch (err) { del.disabled = false; setStatus(err.message, 'error'); }
      });
      const last = item.lastOpenedAt ? ` · last opened ${relativeDay(item.lastOpenedAt)}` : '';
      const pcard = previewCard(state, { badge });
      screen('already',
        pcard,
        h('div', { class: 'row' }, h('span', { class: 'mono muted' }, `${S.visitsText(item.visits)}${last}`), pinToggle(state)),
        note.el,
        collectionPicker(state, () => {}),
        h('p', { class: 'status', role: 'status' }),
        h('div', { class: 'actions' }, save, h('button', { type: 'button', class: 'btn', onclick: () => openLibrary(`#/search?q=${encodeURIComponent(item.title)}`) }, 'Open in library')),
        h('p', { class: 'center' }, del));
      if (notice) setStatus(notice);
      save.focus();
      return pcard;
    }

    // ---------- Deleted: Undo never times out ----------

    function renderDeleted(item) {
      const undo = h('button', { type: 'button', class: 'btn btn-primary' }, 'Undo');
      undo.addEventListener('click', async () => {
        undo.disabled = true;
        try { await store.restore(item); total += 1; renderAlready(item, 'Restored, with its note.'); }
        catch (err) { undo.disabled = false; setStatus(err.message, 'error'); }
      });
      screen('deleted',
        h('h1', { class: 'headline' }, 'Deleted from your library'),
        h('p', {}, `“${item.title}” and its note are gone. Changed your mind?`),
        h('p', { class: 'status', role: 'status' }),
        h('div', { class: 'actions' }, undo, h('button', { type: 'button', class: 'btn', onclick: () => openLibrary() }, 'Open library')));
      undo.focus();
    }

    // ---------- Can't save: the popup becomes a finder ----------

    async function renderFinder(reason) {
      let items = [];
      try { items = await store.list(); } catch (err) { loadError = err.message; }
      const list = h('div', { class: 'finder-list' });
      const heading = h('p', { class: 'caps' });
      const input = h('input', { type: 'search', placeholder: 'Search your library', 'aria-label': 'Search your library' });
      function show() {
        const q = input.value.trim();
        let rows;
        if (q) { rows = S.search(items, q, { collections }).slice(0, 5); heading.textContent = rows.length ? 'Matches' : ''; }
        else {
          const pinned = items.filter((i) => i.pinned).sort((a, b) => b.visits - a.visits);
          rows = (pinned.length ? pinned : items).slice(0, 3);
          heading.textContent = pinned.length ? 'Pinned' : (rows.length ? 'Recent' : '');
        }
        list.replaceChildren(...(rows.length ? rows.map(row) : [h('p', { class: 'muted' }, q ? `Nothing in your library matches “${q}”.` : 'Your library is empty. Save a web page to start it.')]));
      }
      function row(item) {
        return h('button', { type: 'button', class: 'finder-row', onclick: async () => {
          try { await store.recordVisit(item.url); } catch { /* opening matters more than counting */ }
          await chrome.tabs.create({ url: item.url }); close();
        } }, U.kindTile(item.kind, 26), h('span', { class: 'finder-text' }, h('span', { class: 'finder-title' }, item.title), h('span', { class: 'muted small' }, S.hostOf(item.url))), h('span', { class: 'mono muted' }, U.kindLabel(item.kind)));
      }
      input.addEventListener('input', show);
      screen('finder',
        h('div', { class: 'notice' }, h('h1', { class: 'headline small' }, 'This page can’t be saved'), h('p', {}, reason)),
        h('p', { class: 'caps' }, 'Find something instead'),
        h('label', { class: 'search' }, U.icon('search'), input),
        heading, list,
        loadError ? h('p', { class: 'status status-error', role: 'alert' }, loadError) : null,
        h('button', { type: 'button', class: 'btn btn-block', onclick: () => openLibrary() }, 'Open library'));
      show();
      input.focus();
    }
  }

  function relativeDay(iso) {
    const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    return `${days} days ago`;
  }

  // localStorage wrapper; failures are ignored so a blocked storage never breaks saving.
  function safeStorage(storage) {
    return {
      read(key) { try { return JSON.parse(storage.getItem(key) || 'null'); } catch { return null; } },
      write(key, value) { try { storage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } },
      clear(key) { try { storage.removeItem(key); } catch { /* ignore */ } },
      raw(key) { try { return storage.getItem(key); } catch { return null; } },
      setRaw(key, value) { try { storage.setItem(key, value); } catch { /* ignore */ } },
    };
  }

  root.StashPopup = { mount, DRAFT_KEY };

  if (root.document && document.body && document.body.dataset.page === 'popup') {
    let drafts;
    try { drafts = root.localStorage; } catch { drafts = null; }
    mount(document.getElementById('app'), { chrome: root.chrome, drafts, close: () => root.close() });
  }
})(globalThis);
