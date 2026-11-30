// Records the real Nine of Cups flow (Just draw, 1 card) with a CDP screencast.
// usage: node rec.mjs <profileDir> <outDir> [force=major_17] [probe]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire('/Users/dumitrubabara/.npm/_npx/e41f203b7505f1fb/node_modules/');
const { chromium } = require('playwright-core');
const [profile, out, force, mode] = process.argv.slice(2);
const probe = mode === 'probe';
mkdirSync(out, { recursive: true });
const URL = 'http://localhost:8891/?demo=1';
const ctx = await chromium.launchPersistentContext(profile, {
  channel: 'chrome', headless: process.env.HEADED !== '1', viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5,
  isMobile: true, hasTouch: true, reducedMotion: 'no-preference', colorScheme: 'dark',
  args: ['--hide-scrollbars', '--force-device-scale-factor=2.5'],
});
const page = ctx.pages()[0] || await ctx.newPage();
const idx = force ? { major_17: 17 }[force] : null;
await page.addInitScript((idx) => {
  const orig = Math.random.bind(Math);
  let q = idx == null ? [] : [(idx + 0.5) / 78, 0.95];
  Math.random = function () {
    if (q.length && (new Error().stack || '').includes('drawCards')) return q.shift();
    return orig();
  };
}, idx);
let shot = 0;
const snap = async (name) => { if (probe) await page.screenshot({ path: `${out}/p${String(shot++).padStart(2, '0')}-${name}.png` }); };
const wait = (ms) => page.waitForTimeout(ms);
await page.goto(URL);
await wait(2500);
// Onboarding (only on a fresh profile).
if (await page.locator('#onbNext').isVisible().catch(() => false)) {
  for (let i = 0; i < 12; i++) {
    const cnt = await page.locator('#onbCount').textContent().catch(() => '');
    await snap('onb' + i);
    if (!(await page.locator('#onbNext').isVisible().catch(() => false))) break;
    if (/^4 \//.test(cnt) || /^5 \//.test(cnt)) { await page.locator('#onbSkip').click(); await wait(900); continue; }
    if (/^8 \//.test(cnt)) {
      if ((await page.locator('#obRev').getAttribute('aria-checked')) === 'true') await page.locator('#obRev').click();
      await page.locator('[data-tone="gentle"]').click();
    }
    await page.locator('#onbNext').click(); await wait(900);
  }
  await wait(2000);
}
await snap('home');
// Screencast
const frames = [];
const cdp = await ctx.newCDPSession(page);
cdp.on('Page.screencastFrame', async (f) => {
  frames.push({ t: f.metadata.timestamp, data: f.data });
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
const marks = [];
const t0 = Date.now() / 1000;
const mark = (m) => marks.push({ m, t: Date.now() / 1000 });
if (!probe) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, everyNthFrame: 2, maxWidth: 1080, maxHeight: 1920 });
await wait(1200);
mark('home');
await page.locator('.mode[data-m="open"]').tap(); await wait(700); mark('draw-mode');
await snap('home-draw');
await page.locator('#mGo').tap(); await wait(1400); mark('compose');
await snap('compose');
const one = page.locator('[data-size="1"]'); if (await one.count()) { await one.tap(); await wait(400); }
await page.locator('#cGo').tap(); mark('shuffle');
await wait(1000); await snap('shuffling');
await page.locator('#dFan .slot').first().waitFor({ state: 'visible', timeout: 15000 });
await wait(1600); await snap('fan'); mark('fan');
const slots = page.locator('#dFan .slot'); const n = await slots.count();
{ const b = await slots.nth(Math.floor(n / 2)).boundingBox(); await page.touchscreen.tap(b.x + b.width * 0.3, b.y + b.height * 0.3); } mark('picked');
for (let i = 0; i < 6; i++) { await wait(600); await snap('reveal' + i); }
mark('reading');
for (let i = 0; i < 6; i++) { await wait(800); await snap('reading' + i); }
// Scroll down like a thumb, in a few flicks, until the step sits mid-screen.
mark('scroll');
for (let k = 0; k < 6; k++) {
  const box = await page.locator('#doIt').boundingBox().catch(() => null);
  const left = box ? box.y - 430 : 700;
  if (left < 40) break;
  const d = Math.min(left, 520);
  await cdp.send('Input.synthesizeScrollGesture', { x: 216, y: 560, yDistance: -d, speed: 1300, gestureSourceType: 'touch', preventFling: true });
  await snap('scroll' + k);
  await wait(550);
}
mark('step'); await wait(1500); await snap('step');
if (await page.locator('#doIt').isVisible().catch(() => false)) { await page.locator('#doIt').tap(); mark('doit'); }
await wait(2000); await snap('done'); mark('end');
if (!probe) await cdp.send('Page.stopScreencast');
await wait(300);
const meta = { t0, marks, frames: frames.map((f, i) => ({ i, t: f.t })) };
frames.forEach((f, i) => writeFileSync(`${out}/f${String(i).padStart(5, '0')}.jpg`, Buffer.from(f.data, 'base64')));
writeFileSync(`${out}/meta.json`, JSON.stringify(meta, null, 1));
const cardInfo = await page.evaluate(() => document.body.innerText.slice(0, 3000));
writeFileSync(`${out}/text.txt`, cardInfo);
await ctx.close();
console.log('frames', frames.length, 'marks', marks.map((m) => `${m.m}@${(m.t - t0).toFixed(2)}`).join(' '));
