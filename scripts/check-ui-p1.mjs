#!/usr/bin/env node
// UI P1-5 / P1-6 static checks (docs/ui-p1-5-6-spec.md). No dependencies.
// Usage: node scripts/check-ui-p1.mjs   (exit 0 = all pass, 1 = any failure)
// Browser-level submit + layout checks: scripts/e2e-ui-p1.mjs.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_PHONE, PHONE_PAGES } from './site-phone.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let passed = 0, failed = 0;
const pass = (m) => { passed++; console.log(`PASS  ${m}`); };
const fail = (m) => { failed++; console.log(`FAIL  ${m}`); };
const ok = (c, m) => (c ? pass(m) : fail(m));
const read = (p) => readFileSync(join(root, p), 'utf8');

// --- P1-5: the shared "Email or phone" rule ---------------------------------
const { classifyContact, MIN_PHONE_DIGITS } = require('../js/inquiry-contact.js');
ok(MIN_PHONE_DIGITS === 10, 'contact rule: phone needs at least 10 digits');
const cases = [
  ['jane@example.com', 'email'],
  ['  jane.doe+events@sub.example.co  ', 'email'],
  ['480-555-0123', 'phone'],
  ['(480) 555-0123', 'phone'],
  ['+1 480 555 0123', 'phone'],
  ['4805550123', 'phone'],
  ['480.555.0123', 'phone'],
  ['', null],
  ['   ', null],
  ['jane@example', null],
  ['jane example.com', null],
  ['480-555-012', null], // 9 digits
  ['call 4805550123', null], // letters are not a phone number
  ['555-0123', null],
];
for (const [input, kind] of cases) {
  const got = classifyContact(input).kind;
  ok(got === kind, `contact rule: ${JSON.stringify(input)} -> ${kind ?? 'invalid'}${got === kind ? '' : ` (got ${got})`}`);
}
ok(classifyContact('  4805550123 ').value === '4805550123', 'contact rule: value is trimmed');

// --- P1-5: every inquiry form is exactly 3 fields ---------------------------
for (const page of PHONE_PAGES) {
  const h = read(page);
  const forms = [...h.matchAll(/<form class="inquiry-form"[\s\S]*?<\/form>/g)].map((m) => m[0]);
  ok(forms.length === 1, `${page}: one inquiry form`);
  const form = forms[0] || '';
  const fields = [...form.matchAll(/<(input|select|textarea)\b([^>]*)>/g)].map((m) => ({ tag: m[1], attrs: m[2] }));
  const names = fields.map((f) => (/\bname="([^"]+)"/.exec(f.attrs) || [])[1]);
  ok(JSON.stringify(names) === '["name","contact","message"]', `${page}: fields are exactly name, contact, message (${JSON.stringify(names)})`);
  ok(fields.every((f) => !/type="hidden"/.test(f.attrs)), `${page}: no hidden inputs in the markup`);
  const labels = [...form.matchAll(/<label for="[^"]+">([^<]+)/g)].map((m) => m[1].trim());
  ok(JSON.stringify(labels) === '["Name","Email or phone","What do you need?"]', `${page}: labels Name / Email or phone / What do you need? (${JSON.stringify(labels)})`);
  for (const gone of ['company', 'event_date', 'hear_about_us', 'inquiry-email', 'inquiry-phone', 'inquiry-date']) {
    ok(!h.includes(`"${gone}"`) && !h.includes(`'${gone}'`), `${page}: no "${gone}" left in markup or script`);
  }
  ok(/class="cf-turnstile" data-sitekey="[^"]+"/.test(form), `${page}: Turnstile anti-spam widget kept in the form`);
  ok(h.includes("formData.set('cf-turnstile-response', tsToken)"), `${page}: Turnstile token still sent with the inquiry`);
  ok(h.includes('<script src="/js/inquiry-contact.js"></script>') && h.indexOf('/js/inquiry-contact.js') < h.indexOf("getElementById('inquiry-form')"), `${page}: shared contact rule loads before the form script`);
  ok(h.includes('window.ACAVInquiry.classifyContact(value).kind'), `${page}: client validation uses the shared contact rule`);
  ok(h.includes('if (contact.kind) formData.set(contact.kind, contact.value);'), `${page}: relay still receives email / phone under its existing keys`);
  ok(!/step\s*(two|2)/i.test(form), `${page}: no step two`);
}

// --- P1-6: one constant, every tel: uses it ----------------------------------
ok(/^export const SITE_PHONE_E164 = '\+14803300543';$/m.test(read('scripts/site-phone.mjs')), 'site-phone.mjs: constant is the published number +14803300543');
ok(SITE_PHONE.href === 'tel:+14803300543' && SITE_PHONE.display === '480-330-0543', 'site-phone.mjs: derived href / display');
const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (n === '.git' || n === 'node_modules') return [];
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const textFiles = walk(root).filter((p) => /\.(html|js|mjs|txt|xml|json|md)$/.test(p) || /_headers$/.test(p));
let telTotal = 0, telBad = [];
for (const p of textFiles) {
  for (const m of readFileSync(p, 'utf8').matchAll(/tel:(\+?[\d-]+)/g)) {
    if (relative(root, p).startsWith('docs/')) continue;
    telTotal++;
    if (m[1] !== SITE_PHONE.e164) telBad.push(`${relative(root, p)}: tel:${m[1]}`);
  }
}
ok(telBad.length === 0 && telTotal >= 22, `every tel: number in the tree equals the constant (${telTotal} found${telBad.length ? `; mismatched: ${telBad.join(', ')}` : ''})`);
// The 855 line is the Crew Ready SMS number on the frozen legal pages; it must
// not appear in any voice / tel: surface or any file this work owns.
const P16_FILES = [...PHONE_PAGES, 'llms.txt', 'js/inquiry-contact.js', 'scripts/site-phone.mjs', 'scripts/sync-phone.mjs'];
const has855 = (s) => /855[-.\s]?554[-.\s]?0444|8555540444/.test(s);
ok(!P16_FILES.some((f) => has855(read(f))) && !telBad.some(has855), 'the 855 number is in no tel: link, no call bar, and none of the marketing pages / phone files');
try {
  execFileSync(process.execPath, [join(root, 'scripts/sync-phone.mjs'), '--check'], { stdio: 'pipe' });
  pass('sync-phone --check: every synced file matches the constant');
} catch (e) { fail(`sync-phone --check: ${e.stdout}`); }

// --- P1-6: the mobile call bar -------------------------------------------------
for (const page of PHONE_PAGES) {
  const h = read(page);
  const bars = [...h.matchAll(/<a class="call-bar" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  ok(bars.length === 1, `${page}: exactly one call bar`);
  ok(bars[0] && bars[0][1] === SITE_PHONE.href && bars[0][2].includes(SITE_PHONE.display), `${page}: call bar dials ${SITE_PHONE.href} and shows ${SITE_PHONE.display}`);
  const css = (/\/\* UI P1-6[\s\S]*?\n    \}\n/.exec(h) || [''])[0];
  ok(/\.call-bar \{ display: none; \}/.test(css) && /@media \(max-width: 768px\)/.test(css), `${page}: call bar hidden by default, shown only at max-width 768px`);
  ok(/position: fixed;[^}]*bottom: 0/.test(css), `${page}: call bar fixed to the bottom`);
  ok(/padding: 0 16px env\(safe-area-inset-bottom, 0px\)/.test(css), `${page}: call bar respects safe-area-inset-bottom`);
  ok(/body \{ padding-bottom: calc\(var\(--call-bar-h\) \+ env\(safe-area-inset-bottom, 0px\)\); \}/.test(css) && /box-sizing: content-box; height: var\(--call-bar-h\)/.test(css), `${page}: body padding = bar height + safe area`);
  ok(/viewport-fit=cover/.test(h), `${page}: viewport-fit=cover so safe-area insets apply`);
}

console.log(`\ncheck-ui-p1: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
