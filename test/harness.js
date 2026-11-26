// A tiny test runner with no dependencies. Tests register with T.test(name, fn) and
// T.run() runs them in order, renders the results and sets <body data-status="pass|fail">
// plus a one-line summary in #summary so the headless runner can read the outcome.
(function (root) {
  'use strict';
  const tests = [];
  const TEST_TIMEOUT_MS = 5000;

  function test(name, fn) {
    tests.push({ name, fn });
  }

  function fail(message) {
    throw new Error(message);
  }

  const show = (v) => {
    try { return JSON.stringify(v); } catch { return String(v); }
  };

  const assert = {
    ok(value, message) {
      if (!value) fail(message || `Expected a truthy value, got ${show(value)}`);
    },
    equal(actual, expected, message) {
      if (!Object.is(actual, expected)) fail(`${message ? `${message}: ` : ''}expected ${show(expected)}, got ${show(actual)}`);
    },
    deepEqual(actual, expected, message) {
      if (show(actual) !== show(expected)) fail(`${message ? `${message}: ` : ''}expected ${show(expected)}, got ${show(actual)}`);
    },
    includes(text, part, message) {
      if (!String(text).includes(part)) fail(`${message ? `${message}: ` : ''}expected ${show(text)} to include ${show(part)}`);
    },
    async rejects(promiseOrFn, check, message) {
      let error = null;
      try {
        await (typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn);
      } catch (err) {
        error = err;
      }
      if (!error) fail(message || 'Expected a rejection, but it resolved');
      if (check) check(error);
      return error;
    },
  };

  // Waits for fn() to return something truthy (UI updates are async).
  async function until(fn, label, timeout = 2000) {
    const start = Date.now();
    for (;;) {
      const value = fn();
      if (value) return value;
      if (Date.now() - start > timeout) fail(`Timed out waiting for ${label}`);
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  // A fresh element for each UI test, emptied afterwards.
  function fixture() {
    const el = document.getElementById('fixture');
    el.replaceChildren();
    return el;
  }

  async function run() {
    const out = document.getElementById('results');
    const summary = document.getElementById('summary');
    let passed = 0, skipped = 0;
    const failures = [];

    for (const t of tests) {
      let error = null, skip = null;
      let timer;
      try {
        skip = await Promise.race([
          Promise.resolve().then(t.fn),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Timed out after ${TEST_TIMEOUT_MS}ms`)), TEST_TIMEOUT_MS); }),
        ]);
      } catch (err) {
        error = err;
      } finally {
        clearTimeout(timer);
        document.getElementById('fixture').replaceChildren();
      }
      const isSkip = !error && skip && skip.skipped;
      const li = document.createElement('li');
      li.className = error ? 'fail' : isSkip ? 'skip' : 'pass';
      li.textContent = error ? `✗ ${t.name} — ${error.message}` : isSkip ? `○ ${t.name} — skipped: ${skip.skipped}` : `✓ ${t.name}`;
      out.append(li);
      if (error) {
        failures.push(`${t.name}: ${error.message}`);
        console.error(t.name, error);
      } else if (isSkip) {
        skipped += 1;
      } else {
        passed += 1;
      }
    }

    const ok = failures.length === 0;
    summary.textContent = `${ok ? 'PASS' : 'FAIL'} ${passed}/${tests.length} tests passed${skipped ? `, ${skipped} skipped` : ''}`;
    summary.className = ok ? 'pass' : 'fail';
    document.body.dataset.status = ok ? 'pass' : 'fail';
    // Machine-readable copy for the headless runner.
    document.getElementById('failures').textContent = failures.join('\n');
    return ok;
  }

  // Some headless browsers never finish decoding images. Tests that need decoding return
  // T.skip('reason') there, so the run reports them as skipped instead of passed or hung.
  let decodeProbe = null;
  function canDecodeImages() {
    if (!decodeProbe) {
      // Full screenshot size: some headless builds decode tiny images but fail on large ones.
      const c = document.createElement('canvas'); c.width = 1280; c.height = 800;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1280, 800); g.fillStyle = '#3D7BFF'; g.fillRect(0, 0, 1280, 200);
      decodeProbe = Promise.race([
        fetch(c.toDataURL()).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((bmp) => bmp.width === 1280, () => false),
        new Promise((res) => setTimeout(() => res(false), 1500)),
      ]);
    }
    return decodeProbe;
  }
  const skip = (reason) => ({ skipped: reason });

  root.T = { test, assert, until, fixture, run, canDecodeImages, skip };
})(globalThis);
