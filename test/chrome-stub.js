// An in-memory stand-in for the parts of the chrome.* API Stash uses.
// Each call to createChromeStub() returns an independent fake browser.
//
//   const chrome = createChromeStub({ tab: { url, title } });
//   chrome.failures.set = new Error('boom');   // every storage.local.set now rejects
//   chrome.failures.set = null;                // back to normal
(function (root) {
  'use strict';

  function createChromeStub({ tab = null, data = {} } = {}) {
    const store = JSON.parse(JSON.stringify(data));
    const listeners = new Set();
    const failures = { get: null, set: null, remove: null, query: null };
    const copy = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
    const emit = (changes) => setTimeout(() => listeners.forEach((fn) => fn(changes, 'local')));
    const maybeFail = async (op) => {
      if (failures[op]) throw failures[op];
    };

    const stub = {
      failures,
      data: store,            // inspect directly in tests
      currentTab: tab,
      createdTabs: [],
      badges: [],
      commandListeners: [],

      storage: {
        local: {
          async get(keys) {
            await maybeFail('get');
            const wanted = keys == null ? Object.keys(store) : [].concat(keys);
            const out = {};
            for (const k of wanted) if (k in store) out[k] = copy(store[k]);
            return out;
          },
          async set(items) {
            await maybeFail('set');
            const changes = {};
            for (const [k, v] of Object.entries(items)) {
              changes[k] = { oldValue: copy(store[k]), newValue: copy(v) };
              store[k] = copy(v);
            }
            emit(changes);
          },
          async remove(keys) {
            await maybeFail('remove');
            const changes = {};
            for (const k of [].concat(keys)) {
              if (k in store) changes[k] = { oldValue: copy(store[k]) };
              delete store[k];
            }
            emit(changes);
          },
        },
        onChanged: {
          addListener: (fn) => listeners.add(fn),
          removeListener: (fn) => listeners.delete(fn),
        },
      },

      tabs: {
        async query() {
          await maybeFail('query');
          return stub.currentTab ? [copy(stub.currentTab)] : [];
        },
        async create(props) {
          stub.createdTabs.push(props);
          return { id: 99, ...props };
        },
        // Returns stub.screenshot (a data URL) if a test set one; otherwise fails like a protected page.
        async captureVisibleTab() {
          await maybeFail('capture');
          if (!stub.screenshot) throw new Error('Cannot access contents of the page');
          stub.captures = (stub.captures || 0) + 1;
          return stub.screenshot;
        },
      },

      // Host access asked for at run time. Tests set stub.grantPermissions = false to simulate "Deny".
      grantPermissions: true,
      grantedOrigins: [],
      permissions: {
        async request({ origins }) { if (!stub.grantPermissions) return false; stub.grantedOrigins = origins.slice(); return true; },
        async remove() { stub.grantedOrigins = []; return true; },
        async contains({ origins }) { return origins.every((o) => stub.grantedOrigins.includes(o)); },
      },

      runtime: {
        getURL: (path) => `chrome-extension://test-id/${path}`,
        onInstalled: { addListener: (fn) => stub.installedListeners.push(fn) },
      },
      installedListeners: [],

      action: {
        async setBadgeText({ tabId, text }) { stub.badges.push({ tabId, text }); },
        async setBadgeBackgroundColor({ color }) { stub.lastBadgeColor = color; },
        async setBadgeTextColor() {},
        async setTitle({ tabId, title }) { stub.lastTitle = { tabId, title }; },
      },

      commands: {
        onCommand: { addListener: (fn) => stub.commandListeners.push(fn) },
      },
    };
    return stub;
  }

  // A localStorage-like object for popup drafts. Pass { broken: true } to make every call throw.
  function createMemoryStorage({ broken = false } = {}) {
    const map = new Map();
    const guard = () => { if (broken) throw new Error('localStorage is disabled'); };
    return {
      getItem(k) { guard(); return map.has(k) ? map.get(k) : null; },
      setItem(k, v) { guard(); map.set(k, String(v)); },
      removeItem(k) { guard(); map.delete(k); },
    };
  }

  // A fake 1280×800 "page" screenshot: white with a coloured header band, as a PNG data URL.
  function fakeScreenshot(color = '#3D7BFF') {
    const c = document.createElement('canvas'); c.width = 1280; c.height = 800;
    const g = c.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, 1280, 800);
    g.fillStyle = color; g.fillRect(0, 0, 1280, 200);
    return c.toDataURL('image/png');
  }

  root.createChromeStub = createChromeStub;
  root.fakeScreenshot = fakeScreenshot;
  root.createMemoryStorage = createMemoryStorage;
})(globalThis);
