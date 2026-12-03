#!/usr/bin/env node
// UI P1-5 / P1-6 browser checks: real form submits (email / phone / invalid)
// against a local static server, plus the 390 px call-bar layout with
// screenshots. Network is sandboxed: the Apps Script POST is intercepted and
// recorded (nothing is sent), Turnstile is stubbed with a fixed token, Umami
// and web fonts are blocked.
//
// Needs playwright-core and a Chrome install (no browser download):
//   npm i --prefix /tmp/pw playwright-core
//   PLAYWRIGHT_CORE_DIR=/tmp/pw node scripts/e2e-ui-p1.mjs [screenshot-dir]
// CHROME_PATH overrides the browser (default: macOS Google Chrome).
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_PHONE, PHONE_PAGES } from './site-phone.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pwDir = process.env.PLAYWRIGHT_CORE_DIR;
const { chromium } = createRequire(pwDir ? join(pwDir, 'package.json') : import.meta.url)('playwright-core');
const shots = process.argv[2] || '/tmp/website-ui56-shots';
mkdirSync(shots, { recursive: true });

let passed = 0, failed = 0;
const ok = (c, m) => { c ? passed++ : failed++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

// --- static server for the working tree --------------------------------------
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = createServer((req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, p);
  try { if (statSync(file).isDirectory()) file = join(file, 'index.html'); res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }); res.end(readFileSync(file)); }
  catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const TURNSTILE_STUB = 'window.turnstile={getResponse:function(){return "e2e-token"},reset:function(){},render:function(){}};';

async function openPage(path, width, height = 844) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const posts = [];
  await page.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(base)) return route.continue();
    if (u.includes('challenges.cloudflare.com/turnstile')) return route.fulfill({ contentType: 'text/javascript', body: TURNSTILE_STUB });
    if (u.includes('script.google.com/macros/')) { posts.push(route.request().postData() || ''); return route.fulfill({ status: 200, body: 'ok' }); }
    return route.abort(); // umami, fonts, anything external
  });
  await page.goto(`${base}/${path.replace(/index\.html$/, '')}`, { waitUntil: 'load' });
  return { ctx, page, posts };
}

async function submit(page, name, contact, message) {
  await page.fill('#inquiry-name', name);
  await page.fill('#inquiry-contact', contact);
  await page.fill('#inquiry-message', message);
  await page.click('#inquiry-form button[type="submit"]');
  await page.waitForTimeout(400);
}

const MSG = 'Corporate general session, two days, eight stagehands at the convention center.';

for (const path of PHONE_PAGES) {
  // --- P1-5 submit tests ------------------------------------------------------
  {
    const { ctx, page, posts } = await openPage(path, 1280, 900);
    const visible = await page.$$eval('#inquiry-form input, #inquiry-form select, #inquiry-form textarea', (els) => els.filter((e) => e.offsetParent !== null && e.type !== 'hidden').map((e) => e.name));
    ok(JSON.stringify(visible) === '["name","contact","message"]', `${path}: visible fields ${JSON.stringify(visible)}`);

    await submit(page, 'Jane Planner', 'jane@example.com', MSG);
    let body = new URLSearchParams(posts[0] || '');
    ok(posts.length === 1, `${path} [email]: one POST to the Apps Script relay`);
    ok(body.get('name') === 'Jane Planner' && body.get('contact') === 'jane@example.com' && body.get('email') === 'jane@example.com' && !body.has('phone') && body.get('message') === MSG,
      `${path} [email]: payload name/contact/email/message (${[...body.keys()].join(',')})`);
    ok(body.get('cf-turnstile-response') === 'e2e-token', `${path} [email]: Turnstile token sent`);
    ok(!['company', 'event_date', 'hear_about_us'].some((k) => body.has(k)), `${path} [email]: removed fields not sent`);
    ok(/sent/i.test(await page.textContent('#form-status')), `${path} [email]: success status shown`);

    await submit(page, 'Joe Producer', '(480) 555-0123', MSG);
    body = new URLSearchParams(posts[1] || '');
    ok(posts.length === 2, `${path} [phone]: one POST to the Apps Script relay`);
    ok(body.get('contact') === '(480) 555-0123' && body.get('phone') === '(480) 555-0123' && !body.has('email'),
      `${path} [phone]: payload contact/phone, no email (${[...body.keys()].join(',')})`);
    ok(/sent/i.test(await page.textContent('#form-status')), `${path} [phone]: success status shown`);

    for (const bad of ['not-a-contact', '480-555-012', 'jane@example']) {
      await submit(page, 'Jim Invalid', bad, MSG);
      ok(posts.length === 2, `${path} [invalid ${JSON.stringify(bad)}]: nothing sent`);
      ok(await page.getAttribute('#inquiry-contact', 'aria-invalid') === 'true' && /valid email or a phone number/.test(await page.textContent('#error-contact')),
        `${path} [invalid ${JSON.stringify(bad)}]: field error shown`);
    }
    await submit(page, 'Jim Empty', '', MSG);
    ok(posts.length === 2 && /email or phone/.test(await page.textContent('#error-contact')), `${path} [invalid ""]: required error, nothing sent`);
    await ctx.close();
  }

  // --- P1-6 call bar layout ----------------------------------------------------
  const slug = path === 'index.html' ? 'home' : path.split('/')[0];
  {
    const { ctx, page } = await openPage(path, 390);
    const vh = 844;
    const bar = await page.$eval('.call-bar', (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { top: r.top, bottom: r.bottom, h: r.height, display: cs.display, position: cs.position, href: e.getAttribute('href'), text: e.textContent }; });
    ok(bar.display !== 'none' && bar.position === 'fixed' && Math.round(bar.bottom) === vh, `${path} @390: call bar fixed at the bottom (top ${bar.top}, h ${bar.h})`);
    ok(bar.href === SITE_PHONE.href && bar.text.includes(SITE_PHONE.display), `${path} @390: call bar dials ${bar.href}`);
    const pad = await page.evaluate(() => parseFloat(getComputedStyle(document.body).paddingBottom));
    ok(Math.round(pad) === Math.round(bar.h), `${path} @390: body padding-bottom ${pad}px = bar height ${bar.h}px`);

    // Submit button visible above the bar.
    await page.$eval('#inquiry-form button[type="submit"]', (b) => b.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(250);
    const btn = await page.$eval('#inquiry-form button[type="submit"]', (b) => b.getBoundingClientRect().toJSON());
    ok(btn.top >= 0 && btn.bottom <= bar.top, `${path} @390: submit button (bottom ${Math.round(btn.bottom)}) above the call bar (top ${Math.round(bar.top)})`);
    await page.screenshot({ path: join(shots, `${slug}-390-form-submit.png`) });

    // Worst case: page scrolled all the way down — footer links clear the bar.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(250);
    const links = await page.$$eval('footer a[href="/terms"], footer a[href="/privacy"]', (as) => as.map((a) => a.getBoundingClientRect().bottom));
    ok(links.length === 2 && links.every((b) => b <= bar.top), `${path} @390 scrolled to end: footer links (bottom ${links.map(Math.round)}) above the call bar`);
    const hit = await page.$$eval('footer a[href="/terms"], footer a[href="/privacy"]', (as) => as.every((a) => { const r = a.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === a; }));
    ok(hit, `${path} @390 scrolled to end: footer links are tappable (not under the bar)`);
    await page.screenshot({ path: join(shots, `${slug}-390-footer.png`) });
    await ctx.close();
  }
  for (const [w, shown] of [[768, true], [769, false], [1280, false]]) {
    const { ctx, page } = await openPage(path, w);
    const d = await page.$eval('.call-bar', (e) => getComputedStyle(e).display);
    const pad = await page.evaluate(() => getComputedStyle(document.body).paddingBottom);
    ok((d !== 'none') === shown && (shown || pad === '0px'), `${path} @${w}: call bar ${shown ? 'shown' : 'hidden'} (display ${d}, body padding ${pad})`);
    await ctx.close();
  }
}

await browser.close();
server.close();
console.log(`\ne2e-ui-p1: ${passed} passed, ${failed} failed  (screenshots: ${shots})`);
process.exit(failed ? 1 : 0);
