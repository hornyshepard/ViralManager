// The alive parts, preparation (PLAN-ALIVE.md, 2 Nov 2026): the library sits in the app with its licence, the loader
// mounts a part only near the screen and never with reduced motion, and the design detector lets exactly the chosen
// loops through. No page uses the loader yet, so nothing on screen changes. Nothing is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { lintCss } from './design-lint.js';

const ENGINE = path.resolve(import.meta.dirname, '..');
const at = (...p) => path.join(ENGINE, ...p);

test('the library and GSAP are in the app, each with its licence, and the build sources are kept out of /static', () => {
  const rd = fs.readFileSync(at('public/vendor/reactdrops/reactdrops.js'), 'utf8');
  assert.match(rd, /\.RD=/, 'the bundle sets window.RD');
  assert.ok(fs.existsSync(at('public/vendor/reactdrops/reactdrops.css')));
  assert.match(fs.readFileSync(at('public/vendor/reactdrops/LICENSE-ReactDrops.txt'), 'utf8'), /ReactDrops Component License 1\.0/);
  for (const f of ['gsap.min.js', 'MorphSVGPlugin.min.js']) assert.match(fs.readFileSync(at('public/vendor/gsap', f), 'utf8'), /gsap\.com\/standard-license/, `${f} names its licence`);
  for (const f of ['entry.tsx', 'vetto-patch.diff', 'README.md']) assert.ok(fs.existsSync(at('vendor-src/reactdrops', f)), `${f} is kept to rebuild the bundle`);
  assert.ok(!fs.existsSync(at('public/vendor/reactdrops/vetto-patch.diff')), 'the patched source is not served');
});

// the loader in a small fake page: what it adds to <head>, what it watches
function page({ still = false } = {}) {
  const head = [], watched = [], left = [];
  let report = null;
  const ctx = {
    URL, Map, Promise, Error, setTimeout,
    location: { href: 'https://staging.vetto.world/' },
    matchMedia: () => ({ matches: still }),
    IntersectionObserver: class { constructor(cb) { report = cb; } observe(el) { watched.push(el); } unobserve(el) { left.push(el); } },
    document: {
      currentScript: { src: 'https://staging.vetto.world/static/fx/alive.js?v=abc' },
      head: { append: (el) => head.push(el) },
      querySelector: () => null,
      createElement: (tag) => ({ tag, dataset: {} }),
    },
  };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(at('public/fx/alive.js'), 'utf8'), ctx);
  return { ctx, head, watched, left, see: (el, on) => report([{ target: el, isIntersecting: on }]) };
}

test('the loader: nothing loads until a part is near the screen; it mounts there and stops off screen', async () => {
  const p = page(), el = { id: 'hero' };
  const h = p.ctx.VettoAlive.mount(el, 'FluidGlassGradient', { height: 300 });
  assert.equal(p.head.length, 0, 'asking for a part loads nothing yet');
  assert.deepEqual(p.watched, [el]);
  const mounted = [];
  p.ctx.RD = { mount: (target, name) => { mounted.push(name); return { unmount: () => mounted.push(`off ${name}`) }; } };
  p.see(el, true);
  const script = p.head.find((n) => n.tag === 'script'), css = p.head.find((n) => n.tag === 'link');
  assert.equal(script.src, '/static/vendor/reactdrops/reactdrops.js?v=abc', 'the bundle, with the page\'s asset version');
  assert.equal(css.href, '/static/vendor/reactdrops/reactdrops.css?v=abc');
  script.onload(); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(mounted, ['FluidGlassGradient']);
  p.see(el, false);
  assert.deepEqual(mounted, ['FluidGlassGradient', 'off FluidGlassGradient'], 'off screen, it stops');
  h.unmount();
  assert.deepEqual(p.left, [el]);
});

test('the loader: with reduced motion nothing is watched or loaded; the still version stays', () => {
  const p = page({ still: true });
  p.ctx.VettoAlive.mount({ id: 'hero' }, 'FluidGlassGradient');
  assert.equal(p.watched.length, 0);
  assert.equal(p.head.length, 0);
});

test('the detector: an alive-* loop and breathe pass, any other loop still fails', () => {
  const kinds = (css) => lintCss(css, 'public/x.css').map((f) => f.kind);
  assert.ok(!kinds('.a { animation: alive-reed 3s linear infinite; }').includes('loop'));
  assert.ok(!kinds('.a { animation: breathe 2.4s infinite; }').includes('loop'));
  assert.ok(kinds('.a { animation: spin 3s linear infinite; }').includes('loop'));
  assert.ok(kinds('.a { animation: not-alive-x 3s infinite; }').includes('loop'), 'only names that start with alive-');
});
