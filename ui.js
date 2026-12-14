// Shared UI building blocks for the popup and the library. Needs kinds.js and links.js first.
// User data only ever reaches the page through textContent (see h()).
(function (root) {
  'use strict';
  const { kindById, kindIcon } = root.StashKinds;

  // Tiny DOM builder. Strings become text nodes, never HTML.
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value == null || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key === 'dataset') Object.assign(el.dataset, value);
      else if (key === 'style') el.setAttribute('style', value);
      else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
      else if (key in el && typeof value !== 'string') el[key] = value;
      else el.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      el.append(child instanceof Node ? child : String(child));
    }
    return el;
  }

  // Inline SVG from our own static markup (never from user data).
  function svg(markup) {
    const t = document.createElement('template');
    t.innerHTML = markup.trim();
    return t.content.firstChild;
  }

  // One icon set: a 24px grid, 2px strokes with round ends and joins, outlines only (filled
  // only for an "on" state). The size is set where it is used; the drawing never changes.
  // Colour comes from the text around it (currentColor). The kinds' icons live in kinds.js.
  const LOGO = '<svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true"><circle cx="16" cy="16" r="15.5" fill="#C6FF00" stroke="#111"/><path d="M11 9.5h10v13.5l-5-3.6-5 3.6z" fill="#111"/></svg>';
  const STAR = 'M12 3.8l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.6-5 2.6.9-5.6-4-4 5.6-.8z';
  const TICK = '<path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/>';
  const ICONS = {
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
    list: '<path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20"/><path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" stroke-width="2.6"/>',
    menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
    'chevron-down': '<path d="M6 9.5l6 6 6-6"/>',
    'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
    'arrow-up-right': '<path d="M7.5 16.5l9-9M9 7.5h7.5V15"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
    star: `<path d="${STAR}"/>`,
    'star-filled': `<path d="${STAR}" fill="currentColor"/>`,
    // The pin toggle's star: an outline with a fill layer that CSS floods in when pinned.
    pin: `<path class="star-fill" d="${STAR}" fill="currentColor" stroke="none"/><path d="${STAR}"/>`,
    check: TICK,
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<g class="lid"><path d="M4.5 7h15M9.5 7V4.5h5V7"/></g><path d="M6.5 7l.9 12a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4l.9-12M10 11v5.5M14 11v5.5"/>',
    undo: '<path d="M9 13.5L4.5 9 9 4.5M4.5 9H14a5.5 5.5 0 0 1 0 11h-3"/>',
    copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 8.5V6.5a2.5 2.5 0 0 0-2.5-2.5H6.5A2.5 2.5 0 0 0 4 6.5V13a2.5 2.5 0 0 0 2.5 2.5h2"/>',
    download: '<g class="arrow"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/></g><path d="M5 20h14"/>',
  };
  // Where each icon is usually drawn; pass a size to override.
  const ICON_SIZE = { search: 18, sun: 18, moon: 18, edit: 14, close: 16, check: 14, pin: 14, 'chevron-down': 14, 'arrow-up-right': 14, 'star-filled': 16 };
  function icon(name, size = ICON_SIZE[name] || 16, extraClass = '') {
    if (name === 'logo') return svg(LOGO);
    if (!ICONS[name]) return svg(kindIcon(name, size)); // a kind
    return svg(`<svg class="i i-${name}${extraClass ? ` ${extraClass}` : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`);
  }

  // Icon motion plays only for a pointer press and never under reduced motion: a keyboard
  // press changes the state at once (see base.css [data-instant]).
  const flourish = (e) => !!(e && e.detail > 0) && !reducedMotion();
  function instant(el) {
    el.dataset.instant = '';
    requestAnimationFrame(() => requestAnimationFrame(() => { delete el.dataset.instant; }));
  }
  // A star pops once as it fills; a tick draws itself left to right.
  function popIcon(el) {
    if (el && el.animate) el.animate([{ transform: 'scale(0.85)' }, { transform: 'none' }], { duration: 240, easing: 'linear(0, 0.21 8%, 0.6 18%, 0.89 28%, 1.04 38%, 1.09 46%, 1.07 55%, 1.02 66%, 0.99 78%, 1)' });
  }
  function drawTick(el) {
    const path = el && el.querySelector('path');
    if (path && path.animate) path.animate([{ strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDasharray: 1, strokeDashoffset: 0 }], { duration: 250, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }

  const kindLabel = (k) => kindById(k).label;
  const kindChip = (k, { text, tag = 'span', ...props } = {}) => h(tag, { class: 'chip', dataset: { kind: k }, ...props }, text || kindLabel(k));
  const kindTile = (k, size = 28) => {
    const t = h('span', { class: 'kind-tile', dataset: { kind: k }, style: `width:${size}px;height:${size}px` });
    t.append(svg(kindIcon(k, Math.round(size * 0.6))));
    return t;
  };

  // A collection as a folder: paper-white folder, a stack of up to three kind-coloured sheets inside.
  function folderTile({ name, count, kinds, href, onClick, label }) {
    const sheets = (kinds.length ? kinds : ['other']).slice(0, 3);
    while (sheets.length < 3) sheets.push(sheets[sheets.length - 1]);
    const summary = `${count} ${count === 1 ? 'save' : 'saves'}`;
    const tag = href ? 'a' : onClick ? 'button' : 'div';
    // Layers, back to front. Hovering (or focusing) a folder you can open tips the front toward
    // you and leans the back panel and each sheet, all hinged at their bottom edges (base.css).
    const el = h(tag, { class: 'folder', href, type: tag === 'button' ? 'button' : null, onclick: onClick, 'aria-label': tag === 'div' ? null : (label || `${name}, ${summary}`) },
      h('span', { class: 'rig' },
        h('span', { class: 'panel', 'aria-hidden': 'true' }, h('span', { class: 'back' }, h('span', { class: 'shade' })), h('span', { class: 'tab' })),
        sheets.map((k, i) => h('span', { class: 'folder-page', dataset: { kind: k }, 'aria-hidden': 'true', style: `top:${18 + i * 7.7}%;--i:${i};--lean:var(--lean-${i});--drop:var(--drop-${i})` })),
        h('span', { class: 'front' }, h('span', { class: 'name' }, name), h('span', { class: 'summary' }, summary))));
    return el;
  }

  // "mostly Look" or "Watch and Read"
  function summarizeKinds(kinds) {
    const unique = [...new Set(kinds)].map(kindLabel);
    if (unique.length === 1) return `mostly ${unique[0]}`;
    if (unique.length === 2) return `${unique[0]} and ${unique[1]}`;
    return unique.slice(0, 3).join(', ');
  }

  // ---------- Toasts: stay until closed (they carry Undo) ----------
  function createToaster(container) {
    const region = h('div', { class: 'toast-region', role: 'status', 'aria-live': 'polite' });
    container.append(region);
    function show(message, { actionLabel, onAction } = {}) {
      region.replaceChildren();
      const close = () => toast.remove();
      const toast = h('div', { class: 'toast motion-toast' },
        h('span', {}, message),
        actionLabel ? h('button', { type: 'button', class: 'link-btn', onclick: () => { close(); onAction(); } }, actionLabel) : null,
        h('button', { type: 'button', class: 'close', 'aria-label': 'Close message', onclick: close }, icon('close')));
      region.append(toast);
      return { close, el: toast };
    }
    return { show, region };
  }

  // ---------- Menus: arrow keys, Enter, Escape, click outside; focus returns to the trigger ----------
  function openMenu(anchor, items, { label = 'Menu', onClose } = {}) {
    closeOpenMenu();
    const menu = h('div', { class: 'menu motion-menu', role: 'menu', 'aria-label': label });
    const buttons = [];
    for (const it of items) {
      if (it === '-') { menu.append(h('hr')); continue; }
      const b = h('button', {
        type: 'button', role: it.checked == null ? 'menuitem' : 'menuitemradio', 'aria-checked': it.checked == null ? null : String(!!it.checked), tabindex: '-1',
        onclick: () => { close(); it.onSelect(); },
      }, it.lead || null, h('span', {}, it.label, it.sub ? h('span', { class: 'sub' }, it.sub) : null));
      buttons.push(b); menu.append(b);
    }
    document.body.append(menu);
    const r = anchor.getBoundingClientRect();
    const top = Math.min(r.bottom + 6, window.innerHeight - menu.offsetHeight - 8);
    const left = Math.min(r.left, window.innerWidth - menu.offsetWidth - 8);
    menu.style.top = `${Math.max(8, top)}px`;
    menu.style.left = `${Math.max(8, left)}px`;
    menu.style.transformOrigin = `${r.left + r.width / 2 - Math.max(8, left)}px ${r.bottom - Math.max(8, top)}px`;
    anchor.setAttribute('aria-expanded', 'true');
    const focusAt = (i) => buttons[(i + buttons.length) % buttons.length].focus();
    const start = buttons.findIndex((b) => b.getAttribute('aria-checked') === 'true');
    focusAt(start >= 0 ? start : 0);
    function onKey(e) {
      const i = buttons.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(i + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(i - 1); }
      else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
      else if (e.key === 'End') { e.preventDefault(); focusAt(-1); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(); }
    }
    function onDown(e) { if (!menu.contains(e.target) && e.target !== anchor) close(false); }
    function close(restoreFocus = true) {
      menu.remove(); anchor.setAttribute('aria-expanded', 'false');
      document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true);
      openMenu.current = null; if (restoreFocus) anchor.focus(); if (onClose) onClose();
    }
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    openMenu.current = close;
    return { menu, close };
  }
  function closeOpenMenu() { if (openMenu.current) openMenu.current(false); }

  // ---------- Kind picker: a cluster of circles that buds out of the chip ----------
  // Resting layout: the current kind in the centre, the other six in a ring around it.
  // Opening: every circle starts inside the chip and pulls away from it; a "goo" filter draws the
  // stretching necks between circles until they separate. Closing runs the other way, faster.
  // Same keyboard and screen-reader contract as openMenu: role="menu", menuitemradio, arrows, Esc.
  const ORBIT = { size: 64, ring: 76, open: 200, stagger: 15, close: 160 };
  // Ring slots, clockwise from top-left: TL, TR, R, BR, BL, L (a hexagon with flat left/right sides).
  const RING_ANGLES = [240, 300, 0, 60, 120, 180];

  function ensureGoo() {
    if (document.getElementById('stash-goo')) return;
    const s = svg('<svg width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute"><filter id="stash-goo"><feGaussianBlur in="SourceGraphic" stdDeviation="7" result="b"/><feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"/></filter></svg>');
    document.body.append(s);
  }

  function openKindPicker(anchor, { current, onSelect, label = 'Kind' }) {
    // Tapping the chip again while the picker is open closes it instead of reopening it.
    if (openKindPicker.active && openKindPicker.active.anchor === anchor) { openKindPicker.active.close(true); return null; }
    closeOpenMenu();
    const { KINDS: kinds } = root.StashKinds;
    const D = ORBIT.size, R = ORBIT.ring;
    const W = 2 * R + D, H = Math.round(2 * R * Math.sin(Math.PI / 3) + D);
    const others = kinds.filter((k) => k.id !== current);
    const pos = new Map([[current, { x: 0, y: 0 }]]);
    others.forEach((k, i) => { const a = (RING_ANGLES[i] * Math.PI) / 180; pos.set(k.id, { x: Math.round(R * Math.cos(a)), y: Math.round(R * Math.sin(a)) }); });
    // Centre first, then the ring in reading order around the circle.
    const order = [current, ...others.map((k) => k.id)];
    const place = (el, id) => { const p = pos.get(id); el.style.left = `${W / 2 + p.x - D / 2}px`; el.style.top = `${H / 2 + p.y - D / 2}px`; };

    // Fixed width so a longer caption never re-centres (shifts) the circles while you hover.
    const panel = h('div', { class: 'kind-orbit', style: `width:${W + 40}px` });
    const stage = h('div', { class: 'orbit-stage', style: `width:${W}px;height:${H}px` });
    const goo = h('div', { class: 'orbit-goo', 'aria-hidden': 'true' });
    const items = h('div', { class: 'orbit-items', role: 'menu', 'aria-label': label });
    const caption = h('p', { class: 'orbit-caption', 'aria-hidden': 'true' });
    const blobs = new Map(), buttons = [];
    for (const k of kinds) {
      const blob = h('span', { class: 'orbit-blob', dataset: { kind: k.id } }); place(blob, k.id); blobs.set(k.id, blob); goo.append(blob);
      const b = h('button', {
        type: 'button', class: `orbit-item${k.id === current ? ' is-current' : ''}`, role: 'menuitemradio', 'aria-checked': String(k.id === current), tabindex: '-1', dataset: { kind: k.id },
        onclick: () => { onSelect(k.id); close(true, k.id); },
        onfocus: () => setCaption(k), onpointerenter: () => setCaption(k),
      }, svg(root.StashKinds.kindIcon(k.id, 20)), h('span', { class: 'orbit-label' }, k.label), h('span', { class: 'sr-only' }, `, ${k.examples}`));
      place(b, k.id); buttons.push(b); items.append(b);
    }
    function setCaption(k) { caption.replaceChildren(h('strong', {}, k.label), ` · ${k.examples}`); }
    stage.append(goo, items); panel.append(stage, caption);
    // Everything behind the cluster goes soft so the circles read clearly over a busy page.
    // The chip stays sharp (lifted above the veil) so you can see where the circles come from.
    const veil = h('div', { class: 'orbit-veil', 'aria-hidden': 'true' });
    document.body.append(veil, panel);
    anchor.classList.add('orbit-anchor');
    const fadeVeil = (on, ms) => (veil.animate ? veil.animate([{ opacity: on ? 0 : 1 }, { opacity: on ? 1 : 0 }], { duration: ms, easing: on ? 'cubic-bezier(0.23, 1, 0.32, 1)' : 'ease-out', fill: 'forwards' }) : null);
    const dropVeil = () => { veil.remove(); anchor.classList.remove('orbit-anchor'); };
    setCaption(kinds.find((k) => k.id === current) || kinds[0]);

    // Below the chip, kept inside the window.
    const r = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left - 8, window.innerWidth - panel.offsetWidth - 8));
    const top = Math.max(8, Math.min(r.bottom + 8, window.innerHeight - panel.offsetHeight - 8));
    panel.style.left = `${left}px`; panel.style.top = `${top}px`;
    const s = stage.getBoundingClientRect();
    // Offset from each circle's resting centre back to the chip's centre.
    const fromChip = (id) => { const p = pos.get(id); return { x: r.left + r.width / 2 - (s.left + W / 2 + p.x), y: r.top + r.height / 2 - (s.top + H / 2 + p.y) }; };

    const reduce = reducedMotion();
    const easeOut = 'cubic-bezier(0.23, 1, 0.32, 1)', easeInOut = 'cubic-bezier(0.77, 0, 0.175, 1)';
    const running = [];
    fadeVeil(true, reduce ? 150 : 200);
    if (reduce || !panel.animate) {
      goo.hidden = true;
      if (panel.animate) running.push(panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' }));
    } else {
      ensureGoo();
      order.forEach((id, i) => {
        const o = fromChip(id), delay = i * ORBIT.stagger;
        const travel = [{ transform: `translate(${o.x}px, ${o.y}px) scale(0.35)` }, { transform: 'none' }];
        running.push(blobs.get(id).animate(travel, { duration: ORBIT.open, delay, easing: easeOut, fill: 'backwards' }));
        // The crisp circle (outline, icon, label) takes over once the blob has separated.
        const btn = buttons.find((b) => b.dataset.kind === id);
        running.push(btn.animate([{ ...travel[0], opacity: 0 }, { opacity: 0, offset: 0.65 }, { transform: 'none', opacity: 1 }], { duration: ORBIT.open, delay, easing: easeOut, fill: 'backwards' }));
      });
      const total = ORBIT.open + (order.length - 1) * ORBIT.stagger;
      running.push(goo.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: total + 60, fill: 'forwards' }));
      running.push(panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' }));
    }

    anchor.setAttribute('aria-expanded', 'true');
    const focusAt = (i) => buttons[(i + buttons.length) % buttons.length].focus();
    focusAt(Math.max(0, buttons.findIndex((b) => b.dataset.kind === current)));
    // Arrows walk the kinds in their usual order (Read, Watch, Look…), whatever the layout.
    function onKey(e) {
      const i = buttons.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); focusAt(i + 1); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); focusAt(i - 1); }
      else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
      else if (e.key === 'End') { e.preventDefault(); focusAt(-1); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(true); }
    }
    function onDown(e) { if (!panel.contains(e.target) && e.target !== anchor) close(false); }
    let closed = false;
    function close(restoreFocus = true, picked = null) {
      if (closed) return; closed = true;
      if (openKindPicker.active && openKindPicker.active.close === close) openKindPicker.active = null;
      document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true);
      anchor.setAttribute('aria-expanded', 'false'); openMenu.current = null;
      for (const a of running) a.cancel();
      // The menu leaves the accessibility tree at once; only the decorative goo plays out.
      items.remove(); caption.remove();
      if (restoreFocus) anchor.focus();
      // The blur clears a little faster than it arrived.
      const out = fadeVeil(false, 150);
      if (out) out.onfinish = dropVeil; else dropVeil();
      setTimeout(dropVeil, 300);
      if (reduce || !panel.animate || !document.body.contains(anchor)) {
        if (reduce && panel.animate) panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }).onfinish = () => panel.remove();
        else panel.remove();
        return;
      }
      const a2 = anchor.getBoundingClientRect(); // the chip may have changed width
      const back = (id) => { const p = pos.get(id), sx = s.left + W / 2 + p.x, sy = s.top + H / 2 + p.y; return { x: a2.left + a2.width / 2 - sx, y: a2.top + a2.height / 2 - sy }; };
      goo.animate([{ opacity: 1 }], { duration: 1, fill: 'forwards' });
      let last = null;
      // The picked kind swells and goes home last, so it is the one that becomes the chip.
      const ids = picked ? [...order.filter((id) => id !== picked), picked] : order.slice().reverse();
      ids.forEach((id, i) => {
        const o = back(id), isPick = id === picked;
        last = blobs.get(id).animate([
          { transform: 'none' },
          ...(isPick ? [{ transform: 'scale(1.12)', offset: 0.3 }] : []),
          { transform: `translate(${o.x}px, ${o.y}px) scale(0.35)` },
        ], { duration: ORBIT.close, delay: i * 10, easing: easeInOut, fill: 'forwards' });
      });
      last.onfinish = () => panel.remove();
      // Never leave a stray panel if a frame is dropped or the animation is interrupted.
      setTimeout(() => panel.remove(), ORBIT.close + ids.length * 10 + 120);
    }
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    openMenu.current = close;
    openKindPicker.active = { anchor, close };
    return { panel, close };
  }

  // ---------- Motion helpers ----------
  const reducedMotion = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // FLIP: measure, change the layout, then animate each element from its old place with transform.
  function flip(elements, mutate, { duration = 200, easing = 'var(--ease-in-out)' } = {}) {
    const before = new Map(elements().map((el) => [el, el.getBoundingClientRect()]));
    mutate();
    if (reducedMotion()) return;
    for (const el of elements()) {
      const a = before.get(el); if (!a) continue;
      const b = el.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration, easing: easing.startsWith('var(') ? getComputedStyle(document.documentElement).getPropertyValue(easing.slice(4, -1)).trim() || 'ease-in-out' : easing });
    }
  }

  // ---------- Dial: a count that rolls like an odometer ----------
  // Each digit sits in a clipped window (base.css .dial). When the number changes, only the digits
  // that differ roll: the old one slides out the bottom as the new one drops in from the top
  // (counting down reverses it), ones first, then tens a beat later. The digits are drawn by CSS, so
  // the element's text (what screen readers and tests read) is just the number.
  const DIAL = { duration: 420, gap: 45, easing: 'linear(0, 0.21 8%, 0.6 18%, 0.89 28%, 1.04 38%, 1.09 46%, 1.07 55%, 1.02 66%, 0.99 78%, 1)' };
  function dial(n) { const el = h('span', { class: 'dial' }); setDial(el, n, { animate: false }); return el; }
  function setDial(el, to, { animate = true } = {}) {
    const from = el.dataset.n === undefined ? null : Number(el.dataset.n);
    el.dataset.n = to;
    const windows = (digits) => [...digits].map((d) => h('span', { class: 'dg', 'aria-hidden': 'true', dataset: { d } }));
    const text = h('span', { class: 'dial-text' }, String(to));
    if (from === null || !animate || from === to || reducedMotion() || !el.animate) { el.replaceChildren(text, ...windows(String(to))); return; }
    const a = String(from), b = String(to), len = Math.max(a.length, b.length);
    const A = a.padStart(len, ' '), B = b.padStart(len, ' ');
    const dir = to > from ? 1 : -1; // 1: the new digit comes from the top
    el.replaceChildren(text);
    for (let k = 0; k < len; k++) {
      const o = A[k], n = B[k];
      if (o === n) { if (n !== ' ') el.append(...windows(n)); continue; }
      const w = h('span', { class: 'dg', 'aria-hidden': 'true', dataset: { d: n === ' ' ? '' : n, o: o === ' ' ? '' : o } });
      el.append(w);
      const opts = { duration: DIAL.duration, delay: (len - 1 - k) * DIAL.gap, easing: DIAL.easing, fill: 'both' };
      if (o !== ' ') w.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: `translateY(${dir * 100}%)`, opacity: 0 }], { ...opts, pseudoElement: '::before' });
      if (n !== ' ') w.animate([{ transform: `translateY(${-dir * 100}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { ...opts, pseudoElement: '::after' });
      setTimeout(() => { if (n === ' ') w.remove(); else delete w.dataset.o; }, opts.duration + opts.delay);
    }
  }

  // ---------- Light / dark ----------
  // Stash follows the system until the library's toggle picks one; the choice is shared by the
  // library and the popup (same extension storage) and set as data-theme on <html> (base.css).
  const THEME_KEY = 'stash:theme';
  function savedTheme(store) { try { const t = store && store.getItem(THEME_KEY); return t === 'light' || t === 'dark' ? t : null; } catch { return null; } }
  function systemTheme() { try { return root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; } }
  function applyTheme(store, doc = document) {
    const t = savedTheme(store);
    if (t) doc.documentElement.dataset.theme = t; else delete doc.documentElement.dataset.theme;
    return t || systemTheme();
  }
  function themeToggle(store, doc = document) {
    const b = h('button', { type: 'button', class: 'icon-btn round theme-toggle' });
    let chosen = null; // this visit's choice, even if storage refuses to keep it
    const sync = () => {
      const now = chosen || savedTheme(store) || systemTheme();
      const label = now === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      b.setAttribute('aria-label', label); b.title = label; b.dataset.theme = now;
    };
    // Both drawings stay in the button; CSS turns one into the other (base.css).
    b.append(icon('sun'), icon('moon'));
    b.addEventListener('click', (e) => {
      if (!flourish(e)) instant(b);
      const next = (chosen || savedTheme(store) || systemTheme()) === 'dark' ? 'light' : 'dark';
      chosen = next;
      try { store.setItem(THEME_KEY, next); } catch { /* still switch for this visit */ }
      doc.documentElement.dataset.theme = next;
      sync();
    });
    try { root.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', sync); } catch { /* old browsers */ }
    sync();
    return b;
  }

  root.StashUI = { THEME_KEY, applyTheme, themeToggle, h, svg, icon, flourish, instant, popIcon, drawTick, kindChip, kindTile, kindLabel, folderTile, summarizeKinds, createToaster, openMenu, closeOpenMenu, openKindPicker, flip, reducedMotion, dial, setDial };
})(globalThis);
