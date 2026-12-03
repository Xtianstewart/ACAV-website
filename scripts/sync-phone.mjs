#!/usr/bin/env node
// Rewrites the published phone number from the one constant in
// scripts/site-phone.mjs (UI P1-6). Idempotent.
// Usage: node scripts/sync-phone.mjs           rewrite files in place
//        node scripts/sync-phone.mjs --check   exit 1 if anything is stale
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_PHONE, PHONE_PAGES, PHONE_SYNC_FILES, phoneFormats } from './site-phone.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
const read = (p) => readFileSync(join(root, p), 'utf8');

// Any +1 number in a tel: link on the pages that is not the constant is an
// old number; all three of its formats (href, display, JSON-LD) get replaced.
const old = new Set();
for (const page of PHONE_PAGES) {
  for (const m of read(page).matchAll(/tel:(\+1\d{10})/g)) if (m[1] !== SITE_PHONE.e164) old.add(m[1]);
}

let stale = 0;
for (const file of PHONE_SYNC_FILES) {
  const before = read(file);
  let after = before;
  for (const n of old) {
    const f = phoneFormats(n);
    after = after.split(f.href).join(SITE_PHONE.href).split(f.schema).join(SITE_PHONE.schema).split(f.display).join(SITE_PHONE.display);
  }
  if (after === before) { console.log(`OK    ${file}`); continue; }
  stale++;
  if (check) console.log(`STALE ${file}: uses ${[...old].join(', ')} instead of ${SITE_PHONE.e164}`);
  else { writeFileSync(join(root, file), after); console.log(`UPDATED ${file}`); }
}
if (check && stale) process.exit(1);
