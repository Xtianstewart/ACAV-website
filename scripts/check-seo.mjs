#!/usr/bin/env node
// SEO render checks for phoenixavstaffing.com — the exact checks AgentX can
// rerun at PR review (docs/seo-buildout-spec.md, Job 1 item 5).
// Usage: node scripts/check-seo.mjs   (exit 0 = all pass, 1 = any failure)
// Checks the files in the working tree (static site, no build step):
//   index.html  canonical exactly once and correct; exactly one <h1>;
//               JSON-LD parses; ProfessionalService + Service types present;
//               no review/rating markup.
//   _headers    X-Robots-Tag: noindex block for each of the four PDFs.
//   robots.txt  does not block the PDFs; keeps the Sitemap reference.
//   sitemap.xml fresh per the generator; every URL canonical apex, no PDFs,
//               no crew subdomain.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_PHONE } from './site-phone.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
const pass = (msg) => console.log(`PASS  ${msg}`);
const fail = (msg) => { failures++; console.log(`FAIL  ${msg}`); };
const read = (p) => readFileSync(join(root, p), 'utf8');

// UI P1-5 (supersedes the seo-buildout "How did you hear about us?" field):
// the inquiry form is exactly Name + "Email or phone" + "What do you need?".
const threeFieldForm = (label, page) => {
  const form = (/<form class="inquiry-form"[\s\S]*?<\/form>/.exec(page) || [''])[0];
  const names = [...form.matchAll(/<(?:input|select|textarea)\b[^>]*\bname="([^"]+)"/g)].map((m) => m[1]);
  if (JSON.stringify(names) === JSON.stringify(['name', 'contact', 'message'])) pass(`${label} form: exactly 3 fields (name, contact, message)`);
  else fail(`${label} form: fields are ${JSON.stringify(names)}`);
};

// --- index.html -------------------------------------------------------------
const html = read('index.html');

const canonicals = [...html.matchAll(/<link\s+rel="canonical"\s+href="([^"]+)"/g)].map((m) => m[1]);
if (canonicals.length === 1 && canonicals[0] === 'https://phoenixavstaffing.com/') {
  pass('canonical: exactly one, https://phoenixavstaffing.com/');
} else {
  fail(`canonical: found ${JSON.stringify(canonicals)}`);
}

const h1s = [...html.matchAll(/<h1[\s>]/g)].length;
if (h1s === 1) pass('exactly one <h1> on the homepage');
else fail(`<h1> count is ${h1s}, expected 1`);

const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
let types = new Set();
let ldOk = ldBlocks.length > 0;
for (const b of ldBlocks) {
  try {
    const walk = (o) => {
      if (Array.isArray(o)) return o.forEach(walk);
      if (o && typeof o === 'object') {
        if (o['@type']) (Array.isArray(o['@type']) ? o['@type'] : [o['@type']]).forEach((t) => types.add(t));
        Object.values(o).forEach(walk);
      }
    };
    walk(JSON.parse(b));
  } catch { ldOk = false; }
}
if (ldOk) pass(`JSON-LD parses (${ldBlocks.length} block${ldBlocks.length === 1 ? '' : 's'})`);
else fail('JSON-LD missing or unparseable');
if (types.has('ProfessionalService') && types.has('Service')) {
  pass('schema types include ProfessionalService + Service');
} else {
  fail(`schema types found: ${[...types].join(', ') || 'none'}`);
}
if (!/AggregateRating/.test(html) && !types.has('Review')) {
  pass('no review/rating markup');
} else {
  fail('review/rating markup present (site displays no reviews)');
}

// --- Homepage retarget (Job 2 PR 1, applied 2026-10-29) ----------------------
if (html.includes('<title>Phoenix AV Labor &amp; Event Staffing Crews | ACAV LLC</title>')) {
  pass('retarget: title is "Phoenix AV Labor & Event Staffing Crews | ACAV LLC"');
} else {
  fail('retarget: homepage title does not match the Job 2 PR 1 target');
}
if (html.includes('<meta name="description" content="Phoenix AV labor and event staffing crews: stagehands, technicians and production support for corporate events, concerts and conventions, valleywide."')) {
  pass('retarget: meta description matches the Job 2 PR 1 target');
} else {
  fail('retarget: meta description does not match the Job 2 PR 1 target');
}
if (html.includes('>Phoenix AV labor and event staffing.<span class="hero-ready">Show-ready.</span>')) {
  pass('retarget: H1 opens "Phoenix AV labor and event staffing." + "Show-ready."');
} else {
  fail('retarget: H1 does not match the Job 2 PR 1 target');
}
if (html.includes('Phoenix AV labor and event staffing for the call, the show and the strike.')
  && !html.includes('Arizona AV labor and event staffing for the call')) {
  pass('retarget: hero paragraph opens "Phoenix AV labor and event staffing for the call…"');
} else {
  fail('retarget: hero paragraph opener does not match the Job 2 PR 1 ruling (Arizona → Phoenix)');
}

// --- _headers ---------------------------------------------------------------
const headers = read('_headers');
const pdfs = [
  'ACAV-Client-Labor-Service-Agreement.pdf',
  'ACAV-Independent-Contractor-Agreement.pdf',
  'ACAV-Sole-Proprietor-Waiver.pdf',
  'W9-blank.pdf',
];
for (const pdf of pdfs) {
  const block = new RegExp(`^/${pdf.replace(/\./g, '\\.')}\\s*\\n\\s*X-Robots-Tag:\\s*noindex`, 'm');
  if (block.test(headers)) pass(`_headers: X-Robots-Tag noindex on /${pdf}`);
  else fail(`_headers: missing noindex block for /${pdf}`);
}

// --- robots.txt ---------------------------------------------------------------
const robots = read('robots.txt');
const blocked = pdfs.filter((pdf) => new RegExp(`Disallow:\\s*/${pdf.replace(/\./g, '\\.')}`).test(robots));
if (blocked.length === 0) pass('robots.txt does not block the PDFs (noindex stays visible to Google)');
else fail(`robots.txt blocks: ${blocked.join(', ')}`);
if (/^Sitemap:\s*https:\/\/phoenixavstaffing\.com\/sitemap\.xml/m.test(robots)) {
  pass('robots.txt keeps the Sitemap reference');
} else {
  fail('robots.txt Sitemap reference missing');
}

// --- sitemap.xml --------------------------------------------------------------
try {
  execFileSync(process.execPath, [join(root, 'scripts/generate-sitemap.mjs'), '--check'], { stdio: 'pipe' });
  pass('sitemap.xml is fresh (matches the generator output)');
} catch {
  fail('sitemap.xml is stale — run: node scripts/generate-sitemap.mjs');
}
const sitemap = read('sitemap.xml');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (locs.length > 0) pass(`sitemap lists ${locs.length} URL${locs.length === 1 ? '' : 's'}`);
else fail('sitemap lists no URLs');
for (const loc of locs) {
  if (!loc.startsWith('https://phoenixavstaffing.com/')) fail(`sitemap URL is not canonical apex: ${loc}`);
  if (loc.toLowerCase().endsWith('.pdf')) fail(`sitemap URL is a PDF: ${loc}`);
  if (loc.includes('crew.')) fail(`sitemap URL is the crew subdomain: ${loc}`);
}
if (locs.every((l) => l.startsWith('https://phoenixavstaffing.com/') && !l.toLowerCase().endsWith('.pdf') && !l.includes('crew.'))) {
  pass('every sitemap URL is a canonical apex page (no PDFs, no crew subdomain)');
}

// --- Measurement + inbound link on the homepage (Job 2 PR 2) ------------------
threeFieldForm('homepage', html);
for (const ev of ['quote_form_submit', 'click_to_call', 'quote_button_click']) {
  if (html.includes(`'${ev}'`)) pass(`homepage: Umami event wired: ${ev}`);
  else fail(`homepage: Umami event missing: ${ev}`);
}
if (html.includes('href="/av-labor/"')) pass('homepage links to /av-labor/ (descriptive anchor in the Crew section)');
else fail('homepage: no link to /av-labor/');

// --- /av-labor/ page (Job 2 PR 2) ----------------------------------------------
import { existsSync } from 'node:fs';
const AV_URL = 'https://phoenixavstaffing.com/av-labor/';
if (!existsSync(join(root, 'av-labor/index.html'))) {
  fail('av-labor/index.html missing');
} else {
  const av = read('av-labor/index.html');
  const avCanonicals = [...av.matchAll(/<link\s+rel="canonical"\s+href="([^"]+)"/g)].map((m) => m[1]);
  if (avCanonicals.length === 1 && avCanonicals[0] === AV_URL) pass('av-labor: canonical self-referencing https://phoenixavstaffing.com/av-labor/');
  else fail(`av-labor: canonical found ${JSON.stringify(avCanonicals)}`);
  const avH1s = [...av.matchAll(/<h1[\s>]/g)].length;
  const avH1Text = (av.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '';
  if (avH1s === 1 && avH1Text.includes('AV labor')) pass('av-labor: exactly one <h1>, contains the primary keyword "AV labor"');
  else fail(`av-labor: <h1> count ${avH1s}, text "${avH1Text.replace(/<[^>]+>/g, '').slice(0, 60)}"`);
  const avTitle = (av.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const homeTitle = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  if (avTitle.includes('AV Labor') && avTitle !== homeTitle) pass(`av-labor: unique title — "${avTitle.replace(/&amp;/g, '&')}"`);
  else fail(`av-labor: title problem — "${avTitle}"`);
  const avMeta = (av.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const homeMeta = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  if (avMeta.length > 40 && avMeta !== homeMeta) pass('av-labor: unique meta description');
  else fail('av-labor: meta description missing or duplicates the homepage');
  for (const price of ['$350', '$650', '$1000']) {
    if (av.includes(price) && av.includes('Estimate')) pass(`av-labor: tier price ${price} present, estimate-marked`);
    else fail(`av-labor: tier price ${price} / estimate marking missing`);
  }
  if (av.includes('500+')) pass('av-labor: 500+ shows crewed present');
  else fail('av-labor: "500+" shows claim missing');
  if (av.includes('Crew confirmed within 24 hours, guaranteed')) pass('av-labor: approved 24-hour claim present');
  else fail('av-labor: approved claim missing ("Crew confirmed within 24 hours, guaranteed")');
  threeFieldForm('av-labor', av);
  if (av.includes('script.google.com/macros/s/')) pass('av-labor form: posts to the Apps Script relay');
  else fail('av-labor form: Apps Script action missing');
  if (av.includes(`href="${SITE_PHONE.href}"`)) pass(`av-labor: click-to-call ${SITE_PHONE.display} present`);
  else fail('av-labor: click-to-call link missing');
  for (const ev of ['quote_form_submit', 'click_to_call', 'quote_button_click']) {
    if (av.includes(`'${ev}'`)) pass(`av-labor: Umami event wired: ${ev}`);
    else fail(`av-labor: Umami event missing: ${ev}`);
  }
  const roster = ['Phoenix Convention Center', 'Sheraton Phoenix Downtown', 'The Phoenician', 'Fairmont Scottsdale Princess', 'JW Marriott Camelback Inn', 'JW Marriott Desert Ridge', 'Arizona Biltmore', 'Arizona Grand Resort', 'Caesars Republic Scottsdale', 'Sanctuary Camelback Mountain', 'Four Seasons Resort Scottsdale', 'Omni Scottsdale Resort & Spa at Montelucia', 'Omni Tempe', 'Mountain Shadows Resort', 'The Scott Resort & Spa', 'Hotel Valley Ho', 'W Scottsdale', 'Andaz Scottsdale', 'The Global Ambassador', 'The Camby', 'Ritz-Carlton', 'State Farm Stadium', 'Talking Stick Resort', 'Wild Horse Pass', 'Gila River Resorts & Casinos', 'Hyatt Regency Phoenix', 'Kimpton Palomar Phoenix', 'Kimpton Miralina', 'Tempe Mission Palms', 'Renaissance Phoenix Glendale', 'Hilton Phoenix Tapatio Cliffs', 'Phoenix Marriott Resort Tempe at The Buttes', 'Scottsdale Marriott at McDowell Mountains', 'Hilton Scottsdale', 'DoubleTree Resorts & Suites', 'Embassy Suites', 'Sonesta Suites', 'Hotel Adeline', 'The Remi', 'Cambria', 'SpringHill Suites', 'Aloft', 'Courtyard by Marriott', 'AC Hotel', 'Westin', 'The McCormick', 'SLS'];
  const onPage = roster.filter((v) => av.includes(v));
  if (onPage.length >= 6) pass(`av-labor: venue roster subset from the approved list (${onPage.length} venues)`);
  else fail(`av-labor: only ${onPage.length} approved roster venues on the page (need 6+)`);
  for (const link of ['href="/av-staffing/"', 'href="/event-staffing-phoenix/"', 'href="/"']) {
    if (av.includes(link)) pass(`av-labor: internal link present: ${link}`);
    else fail(`av-labor: internal link missing: ${link}`);
  }
  let avTypes = new Set();
  let avLdOk = true;
  for (const b of [...av.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1])) {
    try {
      const walk = (o) => {
        if (Array.isArray(o)) return o.forEach(walk);
        if (o && typeof o === 'object') {
          if (o['@type']) (Array.isArray(o['@type']) ? o['@type'] : [o['@type']]).forEach((t) => avTypes.add(t));
          Object.values(o).forEach(walk);
        }
      };
      walk(JSON.parse(b));
    } catch { avLdOk = false; }
  }
  if (avLdOk && avTypes.has('Service') && !/AggregateRating/.test(av)) pass('av-labor: valid schema (Service), no review markup');
  else fail(`av-labor: schema problem (types: ${[...avTypes].join(', ') || 'none'})`);
  const mainText = (av.match(/<main>([\s\S]*?)<\/main>/) || [])[1] || '';
  const words = mainText.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  if (words >= 500) pass(`av-labor: ${words} words of page copy (gate: 500+)`);
  else fail(`av-labor: only ${words} words of page copy (gate: 500+)`);
  if (locs.includes(AV_URL)) pass('sitemap lists /av-labor/');
  else fail('sitemap does not list /av-labor/');
}


// --- Homepage hero image (img-03 payload + grayscale; canonical file img-01 since PR-B1)
// PR #17 swapped the hero to a color full-throttle image; Xtian's
// 2026-10-30 ruling reverts it: the img-03.jpg payload with the grayscale
// treatment restored so the hero matches the rest of the site.
// PR-B1 (2026-11-09) dedupe: img-01.jpg and img-03.jpg were byte-identical;
// the canonical survivor is img-01.jpg (the preload already pointed there),
// so the hero <img> now references img-01.jpg — same payload, same
// grayscale treatment, and preload == hero src (no double download).
if (html.includes('src="images/img-01.jpg"')) pass('hero: img points at images/img-01.jpg (canonical, PR-B1 dedupe)');
else fail('hero: img does not point at images/img-01.jpg');
if (!html.includes('src="images/hero-full-throttle.jpg"')) pass('hero: full-throttle reference removed');
else fail('hero: full-throttle reference still present');
if (!existsSync(join(root, 'images/hero-full-throttle.jpg'))) pass('hero: hero-full-throttle.jpg file deleted (PR-B1, was unreferenced)');
else fail('hero: hero-full-throttle.jpg still present in the repo');
const heroTag = (html.match(/<div class="hero-media"><img[^>]*>/) || [])[0] || '';
if (heroTag.includes('alt="Concert arena filled with a crowd beneath dramatic spotlights"') && heroTag.includes('width="1320"') && heroTag.includes('height="1760"')) pass('hero: alt text and 1320x1760 dimensions set');
else fail(`hero: img tag problem — ${heroTag.slice(0, 120)}`);
const heroRule = (html.match(/\.hero-media img \{([^}]*)\}/) || [])[1] || '';
if (heroRule.includes('filter: grayscale(1) contrast(1.12) brightness(.62)') && heroRule.includes('object-fit: cover') && heroRule.includes('object-position: center 30%')) pass('hero: grayscale treatment restored, cover/position unchanged');
else fail(`hero: CSS rule problem — ${heroRule}`);
const tierRule = (html.match(/\.tier-image img \{([^}]*)\}/) || [])[1] || '';
if (/grayscale\(1\)/.test(tierRule)) pass('hero: tier images remain grayscale');
else fail('hero: tier images lost their grayscale');
if (existsSync(join(root, 'images/img-01.jpg'))) pass('hero: images/img-01.jpg present in the repo');
else fail('hero: images/img-01.jpg missing from the repo');
// --- /av-staffing/ page (Job 2 PR 3) -------------------------------------------
if (html.includes('href="/av-staffing/"')) pass('homepage links to /av-staffing/ (Crew section, two-door line)');
else fail('homepage: no link to /av-staffing/');
const ST_URL = 'https://phoenixavstaffing.com/av-staffing/';
if (!existsSync(join(root, 'av-staffing/index.html'))) {
  fail('av-staffing/index.html missing');
} else {
  const st = read('av-staffing/index.html');
  const avAgain = read('av-labor/index.html');
  const homeTitle2 = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const homeMeta2 = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const stRoster = ['Phoenix Convention Center', 'Sheraton Phoenix Downtown', 'The Phoenician', 'Fairmont Scottsdale Princess', 'JW Marriott Camelback Inn', 'JW Marriott Desert Ridge', 'Arizona Biltmore', 'Arizona Grand Resort', 'Caesars Republic Scottsdale', 'Sanctuary Camelback Mountain', 'Four Seasons Resort Scottsdale', 'Omni Scottsdale Resort & Spa at Montelucia', 'Omni Tempe', 'Mountain Shadows Resort', 'The Scott Resort & Spa', 'Hotel Valley Ho', 'W Scottsdale', 'Andaz Scottsdale', 'The Global Ambassador', 'The Camby', 'Ritz-Carlton', 'State Farm Stadium', 'Talking Stick Resort', 'Wild Horse Pass', 'Gila River Resorts & Casinos', 'Hyatt Regency Phoenix', 'Kimpton Palomar Phoenix', 'Kimpton Miralina', 'Tempe Mission Palms', 'Renaissance Phoenix Glendale', 'Hilton Phoenix Tapatio Cliffs', 'Phoenix Marriott Resort Tempe at The Buttes', 'Scottsdale Marriott at McDowell Mountains', 'Hilton Scottsdale', 'DoubleTree Resorts & Suites', 'Embassy Suites', 'Sonesta Suites', 'Hotel Adeline', 'The Remi', 'Cambria', 'SpringHill Suites', 'Aloft', 'Courtyard by Marriott', 'AC Hotel', 'Westin', 'The McCormick', 'SLS'];
  const stCanonicals = [...st.matchAll(/<link\s+rel="canonical"\s+href="([^"]+)"/g)].map((m) => m[1]);
  if (stCanonicals.length === 1 && stCanonicals[0] === ST_URL) pass('av-staffing: canonical self-referencing https://phoenixavstaffing.com/av-staffing/');
  else fail(`av-staffing: canonical found ${JSON.stringify(stCanonicals)}`);
  const stH1s = [...st.matchAll(/<h1[\s>]/g)].length;
  const stH1Text = (st.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '';
  const avH1Text2 = (avAgain.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '';
  if (stH1s === 1 && stH1Text.includes('AV staffing') && stH1Text !== avH1Text2) pass('av-staffing: exactly one <h1>, contains the primary keyword "AV staffing", distinct from /av-labor/');
  else fail(`av-staffing: <h1> count ${stH1s}, text "${stH1Text.replace(/<[^>]+>/g, '').slice(0, 60)}"`);
  const stTitle = (st.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const avTitle2 = (avAgain.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  if (stTitle === 'AV Staffing Services in Phoenix, AZ | ACAV LLC' && stTitle !== homeTitle2 && stTitle !== avTitle2) pass(`av-staffing: unique title — "${stTitle}"`);
  else fail(`av-staffing: title problem — "${stTitle}"`);
  const stMeta = (st.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const avMeta2 = (avAgain.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  if (stMeta.includes('AV staffing services') && !/subcontract/i.test(stMeta) && stMeta !== homeMeta2 && stMeta !== avMeta2) pass('av-staffing: unique meta, planner framing, no subcontract language');
  else fail('av-staffing: meta description problem');
  for (const price of ['$350', '$650', '$1000']) {
    if (st.includes(price) && st.includes('Estimate')) pass(`av-staffing: tier price ${price} present, estimate-marked`);
    else fail(`av-staffing: tier price ${price} / estimate marking missing`);
  }
  if (st.includes('500+')) pass('av-staffing: 500+ shows crewed present');
  else fail('av-staffing: "500+" shows claim missing');
  if (st.includes('Crew confirmed within 24 hours, guaranteed')) pass('av-staffing: approved 24-hour claim present');
  else fail('av-staffing: approved claim missing');
  if (/insured/i.test(st)) pass('av-staffing: insured framing present');
  else fail('av-staffing: insured framing missing');
  if (st.includes('Request a quote') && !st.includes('Request crew') && !st.toLowerCase().includes('call sheet')) pass('av-staffing: request-a-quote CTA; /av-labor/ language ("Request crew", "call sheet") kept out');
  else fail('av-staffing: CTA / differentiation problem');
  threeFieldForm('av-staffing', st);
  if (st.includes('script.google.com/macros/s/')) pass('av-staffing form: posts to the Apps Script relay');
  else fail('av-staffing form: Apps Script action missing');
  if (st.includes(`href="${SITE_PHONE.href}"`)) pass(`av-staffing: click-to-call ${SITE_PHONE.display} present`);
  else fail('av-staffing: click-to-call link missing');
  for (const ev of ['quote_form_submit', 'click_to_call', 'quote_button_click']) {
    if (st.includes(`'${ev}'`)) pass(`av-staffing: Umami event wired: ${ev}`);
    else fail(`av-staffing: Umami event missing: ${ev}`);
  }
  if (st.includes("url: 'https://phoenixavstaffing.com/av-staffing/'")) pass('av-staffing: Umami events carry the page URL');
  else fail('av-staffing: Umami event URL is not the page URL');
  const onPageSt = stRoster.filter((v) => st.includes(v));
  if (onPageSt.length >= 6) pass(`av-staffing: venue roster subset from the approved list (${onPageSt.length} venues)`);
  else fail(`av-staffing: only ${onPageSt.length} approved roster venues on the page (need 6+)`);
  for (const link of ['href="/av-labor/"', 'href="/event-staffing-phoenix/"', 'href="/"']) {
    if (st.includes(link)) pass(`av-staffing: internal link present: ${link}`);
    else fail(`av-staffing: internal link missing: ${link}`);
  }
  let stTypes = new Set();
  let stLdOk = true;
  for (const b of [...st.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1])) {
    try {
      const walk = (o) => {
        if (Array.isArray(o)) return o.forEach(walk);
        if (o && typeof o === 'object') {
          if (o['@type']) (Array.isArray(o['@type']) ? o['@type'] : [o['@type']]).forEach((t) => stTypes.add(t));
          Object.values(o).forEach(walk);
        }
      };
      walk(JSON.parse(b));
    } catch { stLdOk = false; }
  }
  if (stLdOk && stTypes.has('Service') && !/AggregateRating/.test(st)) pass('av-staffing: valid schema (Service), no review markup');
  else fail(`av-staffing: schema problem (types: ${[...stTypes].join(', ') || 'none'})`);
  const stMainText = (st.match(/<main>([\s\S]*?)<\/main>/) || [])[1] || '';
  const stWords = stMainText.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  if (stWords >= 500) pass(`av-staffing: ${stWords} words of page copy (gate: 500+)`);
  else fail(`av-staffing: only ${stWords} words of page copy (gate: 500+)`);
  if (locs.includes(ST_URL)) pass('sitemap lists /av-staffing/');
  else fail('sitemap does not list /av-staffing/');
}


// --- /event-staffing-phoenix/ page (Job 2 PR 4) --------------------------------
if (html.includes('href="/event-staffing-phoenix/"')) pass('homepage links to /event-staffing-phoenix/ (Crew section, three-door line)');
else fail('homepage: no link to /event-staffing-phoenix/');
const ES_URL = 'https://phoenixavstaffing.com/event-staffing-phoenix/';
if (!existsSync(join(root, 'event-staffing-phoenix/index.html'))) {
  fail('event-staffing-phoenix/index.html missing');
} else {
  const es = read('event-staffing-phoenix/index.html');
  const esCanonicals = [...es.matchAll(/<link\s+rel="canonical"\s+href="([^"]+)"/g)].map((m) => m[1]);
  if (esCanonicals.length === 1 && esCanonicals[0] === ES_URL) pass('event-staffing-phoenix: canonical self-referencing https://phoenixavstaffing.com/event-staffing-phoenix/');
  else fail(`event-staffing-phoenix: canonical found ${JSON.stringify(esCanonicals)}`);
  const esH1s = [...es.matchAll(/<h1[\s>]/g)].length;
  const esH1Text = (es.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '';
  const esH1Plain = esH1Text.replace(/<[^>]+>/g, '');
  const otherH1s = [html, read('av-labor/index.html'), read('av-staffing/index.html')]
    .map((p) => ((p.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || ''));
  if (esH1s === 1 && esH1Plain.includes('Event staffing in Phoenix') && !otherH1s.includes(esH1Text)) pass('event-staffing-phoenix: exactly one <h1>, contains the primary keyword "Event staffing in Phoenix", distinct from the other pages');
  else fail(`event-staffing-phoenix: <h1> count ${esH1s}, text "${esH1Plain.slice(0, 60)}"`);
  const esTitle = (es.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const otherTitles = [html, read('av-labor/index.html'), read('av-staffing/index.html')]
    .map((p) => (p.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  if (esTitle === 'Event Staffing in Phoenix, AZ | ACAV LLC' && !otherTitles.includes(esTitle)) pass(`event-staffing-phoenix: unique title — "${esTitle}"`);
  else fail(`event-staffing-phoenix: title problem — "${esTitle}"`);
  const esMeta = (es.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const otherMetas = [html, read('av-labor/index.html'), read('av-staffing/index.html')]
    .map((p) => (p.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
  if (esMeta.startsWith('Event staffing in Phoenix') && !otherMetas.includes(esMeta)) pass('event-staffing-phoenix: unique meta description, Phoenix-first');
  else fail('event-staffing-phoenix: meta description problem');
  for (const price of ['$350', '$650', '$1000']) {
    if (es.includes(price) && es.includes('Estimate')) pass(`event-staffing-phoenix: tier price ${price} present, estimate-marked`);
    else fail(`event-staffing-phoenix: tier price ${price} / estimate marking missing`);
  }
  if (es.includes('500+')) pass('event-staffing-phoenix: 500+ shows crewed present');
  else fail('event-staffing-phoenix: "500+" shows claim missing');
  if (es.includes('Crew confirmed within 24 hours, guaranteed')) pass('event-staffing-phoenix: approved 24-hour claim present');
  else fail('event-staffing-phoenix: approved claim missing');
  if (/insured/i.test(es)) pass('event-staffing-phoenix: insured framing present');
  else fail('event-staffing-phoenix: insured framing missing');
  if (es.includes('Request a quote') && !es.includes('Request crew') && !es.toLowerCase().includes('call sheet')) pass('event-staffing-phoenix: request-a-quote CTA; /av-labor/ language ("Request crew", "call sheet") kept out');
  else fail('event-staffing-phoenix: CTA / differentiation problem');
  threeFieldForm('event-staffing-phoenix', es);
  if (es.includes('script.google.com/macros/s/')) pass('event-staffing-phoenix form: posts to the Apps Script relay');
  else fail('event-staffing-phoenix form: Apps Script action missing');
  if (es.includes(`href="${SITE_PHONE.href}"`)) pass(`event-staffing-phoenix: click-to-call ${SITE_PHONE.display} present`);
  else fail('event-staffing-phoenix: click-to-call link missing');
  for (const ev of ['quote_form_submit', 'click_to_call', 'quote_button_click']) {
    if (es.includes(`'${ev}'`)) pass(`event-staffing-phoenix: Umami event wired: ${ev}`);
    else fail(`event-staffing-phoenix: Umami event missing: ${ev}`);
  }
  if (es.includes("url: 'https://phoenixavstaffing.com/event-staffing-phoenix/'")) pass('event-staffing-phoenix: Umami events carry the page URL');
  else fail('event-staffing-phoenix: Umami event URL is not the page URL');
  const localVenues = ['Phoenix Convention Center', 'Sheraton Phoenix Downtown', 'Hyatt Regency Phoenix', 'Kimpton Palomar Phoenix', 'Arizona Biltmore'];
  const missingLocal = localVenues.filter((v) => !es.includes(v));
  if (missingLocal.length === 0) pass('event-staffing-phoenix: all five approved local-proof venues present');
  else fail(`event-staffing-phoenix: local-proof venues missing: ${missingLocal.join(', ')}`);
  const fullRoster = ['Phoenix Convention Center', 'Sheraton Phoenix Downtown', 'The Phoenician', 'Fairmont Scottsdale Princess', 'JW Marriott Camelback Inn', 'JW Marriott Desert Ridge', 'Arizona Biltmore', 'Arizona Grand Resort', 'Caesars Republic Scottsdale', 'Sanctuary Camelback Mountain', 'Four Seasons Resort Scottsdale', 'Omni Scottsdale Resort & Spa at Montelucia', 'Omni Tempe', 'Mountain Shadows Resort', 'The Scott Resort & Spa', 'Hotel Valley Ho', 'W Scottsdale', 'Andaz Scottsdale', 'The Global Ambassador', 'The Camby', 'Ritz-Carlton', 'State Farm Stadium', 'Talking Stick Resort', 'Wild Horse Pass', 'Gila River Resorts & Casinos', 'Hyatt Regency Phoenix', 'Kimpton Palomar Phoenix', 'Kimpton Miralina', 'Tempe Mission Palms', 'Renaissance Phoenix Glendale', 'Hilton Phoenix Tapatio Cliffs', 'Phoenix Marriott Resort Tempe at The Buttes', 'Scottsdale Marriott at McDowell Mountains', 'Hilton Scottsdale', 'DoubleTree Resorts & Suites', 'Embassy Suites', 'Sonesta Suites', 'Hotel Adeline', 'The Remi', 'Cambria', 'SpringHill Suites', 'Aloft', 'Courtyard by Marriott', 'AC Hotel', 'Westin', 'The McCormick', 'SLS'];
  const stray = fullRoster.filter((v) => !localVenues.includes(v) && es.includes(v));
  if (stray.length === 0) pass('event-staffing-phoenix: local proof uses ONLY the five approved venues (no other roster names)');
  else fail(`event-staffing-phoenix: non-local roster venues present: ${stray.join(', ')}`);
  for (const link of ['href="/av-labor/"', 'href="/av-staffing/"', 'href="/"']) {
    if (es.includes(link)) pass(`event-staffing-phoenix: internal link present: ${link}`);
    else fail(`event-staffing-phoenix: internal link missing: ${link}`);
  }
  let esTypes = new Set();
  let esLdOk = true;
  for (const b of [...es.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1])) {
    try {
      const walk = (o) => {
        if (Array.isArray(o)) return o.forEach(walk);
        if (o && typeof o === 'object') {
          if (o['@type']) (Array.isArray(o['@type']) ? o['@type'] : [o['@type']]).forEach((t) => esTypes.add(t));
          Object.values(o).forEach(walk);
        }
      };
      walk(JSON.parse(b));
    } catch { esLdOk = false; }
  }
  if (esLdOk && esTypes.has('ProfessionalService') && esTypes.has('Service') && !/AggregateRating/.test(es)) pass('event-staffing-phoenix: valid schema (ProfessionalService + Service), no review markup');
  else fail(`event-staffing-phoenix: schema problem (types: ${[...esTypes].join(', ') || 'none'})`);
  const esMainText = (es.match(/<main>([\s\S]*?)<\/main>/) || [])[1] || '';
  const esWords = esMainText.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  if (esWords >= 500) pass(`event-staffing-phoenix: ${esWords} words of page copy (gate: 500+)`);
  else fail(`event-staffing-phoenix: only ${esWords} words of page copy (gate: 500+)`);
  const proofStart = es.indexOf('id="phoenix-proof"');
  const proofEnd = proofStart >= 0 ? es.indexOf('<section', proofStart + 10) : -1;
  const proofText = proofStart >= 0 && proofEnd > proofStart ? es.slice(proofStart, proofEnd) : '';
  const proofWords = proofText.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  if (proofWords >= 300) pass(`event-staffing-phoenix: ${proofWords} words of Phoenix-specific copy (gate: 300+)`);
  else fail(`event-staffing-phoenix: only ${proofWords} words of Phoenix-specific copy (gate: 300+)`);
  if (locs.includes(ES_URL)) pass('sitemap lists /event-staffing-phoenix/');
  else fail('sitemap does not list /event-staffing-phoenix/');
}

// --- Dropbox audience split (P2 DROPBOX, website half: CLIENT) --------------
// Christian's 2026-10-30 decision: clients stay on the Dropbox route. The
// CLIENT File Request lives here, in the homepage "For clients" documents
// section, under the byte-exact offline label. The CREW File Request lives
// in the crew portal only — it must never appear on this public site.
const CLIENT_URL = 'https://www.dropbox.com/request/zacdkzym1pe91e9689fm';
const CREW_URL = 'https://www.dropbox.com/request/vj7oa495v65678ea6juj';
const OFFLINE_LABEL = 'Prefer to handle it offline? Download your agreements as PDFs, sign them, and upload your signed copies here.';
const countIn = (hay, needle) => hay.split(needle).length - 1;
if (countIn(html, CLIENT_URL) === 1) pass('dropbox: client File Request link present exactly once on the homepage');
else fail(`dropbox: client File Request link found ${countIn(html, CLIENT_URL)} times on the homepage, expected 1`);
const clientSectionStart = html.indexOf('id="client-documents-title"');
const uploadIdx = html.indexOf('class="document-upload"');
const clientLinkIdx = html.indexOf(CLIENT_URL);
if (clientSectionStart !== -1 && uploadIdx > clientSectionStart && clientLinkIdx > uploadIdx) pass('dropbox: client link sits in the client documents section upload block');
else fail('dropbox: client link is not inside the client documents section upload block');
if (countIn(html, OFFLINE_LABEL) === 1) pass('dropbox: offline label present byte-exact, exactly once, on the homepage');
else fail(`dropbox: offline label found ${countIn(html, OFFLINE_LABEL)} times on the homepage, expected 1`);
const labelIdx = html.indexOf(OFFLINE_LABEL);
if (labelIdx > uploadIdx && labelIdx < clientLinkIdx) pass('dropbox: label directly precedes the client upload link');
else fail('dropbox: label does not directly precede the client upload link');
if (!html.includes(CREW_URL) && !html.includes('vj7oa495v65678ea6juj')) pass('dropbox: crew File Request link absent from the homepage (audience split)');
else fail('dropbox: crew File Request link present on the homepage — audience split broken');
for (const page of ['av-labor/index.html', 'av-staffing/index.html', 'event-staffing-phoenix/index.html']) {
  const body = read(page);
  if (!body.includes(CLIENT_URL) && !body.includes(CREW_URL) && !body.includes(OFFLINE_LABEL)) pass(`dropbox: no File Request link or label on /${page.split('/')[0]}/ (split holds site-wide)`);
  else fail(`dropbox: a File Request link or the offline label leaked onto ${page}`);
}

// --- AI search readiness (2026-11-08) ----------------------------------------
// Christian's ask: phoenixavstaffing.com ready for OpenAI's "Claim your
// business in ChatGPT" profiles and AI search generally (docs/
// ai-search-readiness-spec.md). Pins: robots.txt explicitly allows
// OAI-SearchBot and GPTBot; /llms.txt states the plain facts; and the
// business JSON-LD on all four pages carries Christian's exact facts
// (name, 4237 N 11th St address, phone, email) — the same facts as the
// Google Business Profile.
const robotsGroupFor = (agent) => {
  const block = robots.split(/\n\s*\n/).find((g) => new RegExp(`^User-agent:\\s*${agent}\\s*$`, 'mi').test(g));
  return block || '';
};
for (const agent of ['OAI-SearchBot', 'GPTBot']) {
  const g = robotsGroupFor(agent);
  if (g && /^Allow:\s*\/\s*$/m.test(g) && !/^Disallow:/m.test(g)) pass(`robots.txt explicitly allows ${agent}`);
  else fail(`robots.txt does not explicitly allow ${agent}`);
}
if (existsSync(join(root, 'llms.txt'))) pass('llms.txt exists at the site root');
else fail('llms.txt missing at the site root');
const llms = existsSync(join(root, 'llms.txt')) ? read('llms.txt') : '';
for (const fact of ['ACAV LLC', '4237 N 11th St', 'Phoenix, AZ 85014', SITE_PHONE.display, 'info@phoenixavstaffing.com',
  'Event management company',
  'Tier 1 – Basic Support', 'Tier 2 – Skilled Technicians', 'Tier 3 – Lead Operators']) {
  if (llms.includes(fact)) pass(`llms.txt states: ${fact}`);
  else fail(`llms.txt is missing: ${fact}`);
}
const BIZ_PAGES = [
  ['homepage', 'index.html'],
  ['av-labor', 'av-labor/index.html'],
  ['av-staffing', 'av-staffing/index.html'],
  ['event-staffing-phoenix', 'event-staffing-phoenix/index.html'],
];
for (const [label, path] of BIZ_PAGES) {
  const page = read(path);
  const biz = [];
  const collectBiz = (o) => {
    if (Array.isArray(o)) return o.forEach(collectBiz);
    if (o && typeof o === 'object') {
      const t = Array.isArray(o['@type']) ? o['@type'] : [o['@type']];
      if (o.name === 'ACAV LLC' && (t.includes('LocalBusiness') || t.includes('ProfessionalService'))) biz.push(o);
      Object.values(o).forEach(collectBiz);
    }
  };
  let bizParseOk = true;
  for (const b of [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1])) {
    try { collectBiz(JSON.parse(b)); } catch { bizParseOk = false; }
  }
  const good = biz.find((b) => b.address
    && b.address.streetAddress === '4237 N 11th St'
    && b.address.addressLocality === 'Phoenix'
    && b.address.addressRegion === 'AZ'
    && b.address.postalCode === '85014'
    && typeof b.telephone === 'string' && b.telephone === SITE_PHONE.schema
    && b.email === 'info@phoenixavstaffing.com');
  if (bizParseOk && good) pass(`${label}: business JSON-LD carries the exact facts (ACAV LLC, 4237 N 11th St, Phoenix AZ 85014, ${SITE_PHONE.display}, info@phoenixavstaffing.com)`);
  else fail(`${label}: business JSON-LD missing or facts mismatch (${biz.length} business block(s) found)`);
}

// --- Cache headers (PR-A, spec 1.1) ------------------------------------------
// Spec 1.1: explicit long-lived caching in _headers for the image assets
// (/images/* and the root icon files), HTML left on the current revalidate
// policy (no Cache-Control for HTML anywhere in _headers — Cloudflare Pages
// keeps serving it max-age=0). Step 0 (2026-11-06) measured images at
// max-age=14400 (4 h). Owner decision (Christian, 2026-11-08): /images/*
// runs the 30-day policy (filenames are generic and reused); the root
// icons keep the year-long immutable policy.
const headersRaw = read('_headers');
const headerBlocks = {};
let currentPath = null;
for (const line of headersRaw.split('\n')) {
  if (line.trim() === '') continue;
  if (!/^\s/.test(line)) { currentPath = line.trim(); headerBlocks[currentPath] = []; }
  else if (currentPath) headerBlocks[currentPath].push(line.trim());
}
const IMMUTABLE_CC = 'Cache-Control: public, max-age=31536000, immutable';
const IMAGES_CC = 'Cache-Control: public, max-age=2592000, immutable';
if (headerBlocks['/images/*'] && headerBlocks['/images/*'].includes(IMAGES_CC)) pass('_headers: /images/* carries Cache-Control: public, max-age=2592000, immutable (spec 1.1, owner decision 2026-11-08)');
else fail('_headers: /images/* is missing the spec 1.1 30-day cache rule (owner decision 2026-11-08)');
for (const icon of ['/favicon.ico', '/favicon-32x32.png', '/favicon-48x48.png', '/favicon-512.png', '/apple-touch-icon.png']) {
  if (headerBlocks[icon] && headerBlocks[icon].includes(IMMUTABLE_CC)) pass(`_headers: ${icon} carries the spec 1.1 immutable cache rule`);
  else fail(`_headers: ${icon} is missing the spec 1.1 immutable cache rule`);
}
const wildcardBlock = headerBlocks['/*'] || [];
if (!wildcardBlock.some((h) => h.toLowerCase().startsWith('cache-control'))) pass('_headers: /* block sets no Cache-Control (HTML keeps revalidating, spec 1.1)');
else fail('_headers: /* block sets Cache-Control — HTML must keep revalidating (spec 1.1)');
const htmlCachePaths = Object.keys(headerBlocks).filter((p) => p === '/' || p.endsWith('.html'));
if (htmlCachePaths.length === 0) pass('_headers: no HTML document path carries a cache rule');
else fail(`_headers: unexpected cache rule path(s) for HTML: ${htmlCachePaths.join(', ')}`);

// --- PR-B1 image dedupe + loading discipline (spec 3.1 / 3.4) -----------------
import { readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const pageFiles = ['index.html', 'av-labor/index.html', 'av-staffing/index.html', 'event-staffing-phoenix/index.html'];
const pageTexts = pageFiles.map((p) => read(p));
// (a) no duplicate payloads anywhere in images/
const hashSeen = new Map();
let dupFound = null;
for (const f of readdirSync(join(root, 'images'))) {
  const h = createHash('sha256').update(readFileSync(join(root, 'images', f))).digest('hex');
  if (hashSeen.has(h)) { dupFound = `${f} duplicates ${hashSeen.get(h)}`; break; }
  hashSeen.set(h, f);
}
if (!dupFound) pass('pr-b1: no duplicate image payloads in images/ (sha256 over every file)');
else fail(`pr-b1: duplicate image payload — ${dupFound}`);
// (b) homepage hero preload href == hero img src
const preloadHref = (html.match(/<link rel="preload" href="([^"]+)" as="image"/) || [])[1];
const heroSrc = (html.match(/<div class="hero-media"><img src="([^"]+)"/) || [])[1];
if (preloadHref && heroSrc && preloadHref === heroSrc) pass(`pr-b1: hero preload == hero img src (${heroSrc}) — no double download`);
else fail(`pr-b1: hero preload (${preloadHref}) != hero img src (${heroSrc})`);
// (c) deleted duplicate filenames referenced nowhere in the pages or llms.txt
const deletedNames = ['img-03.jpg', 'img-27.jpg', 'img-28.jpg', 'img-29.jpg', 'img-30.jpg', 'img-37.webp', 'img-38.jpg', 'img-39.jpg', 'img-40.jpg', 'img-41.jpg', 'hero-full-throttle.jpg'];
const corpus = pageTexts.join('\n') + read('llms.txt');
const stillReferenced = deletedNames.filter((n) => corpus.includes(n));
if (stillReferenced.length === 0) pass('pr-b1: no deleted duplicate filename is referenced in any page or llms.txt');
else fail(`pr-b1: deleted file(s) still referenced: ${stillReferenced.join(', ')}`);
const stillPresent = deletedNames.filter((n) => existsSync(join(root, 'images', n)));
if (stillPresent.length === 0) pass('pr-b1: all 11 duplicate/unreferenced files are absent from images/');
else fail(`pr-b1: file(s) slated for deletion still present: ${stillPresent.join(', ')}`);
// (d) og:image identical canonical URL on all 4 pages
const ogImages = pageTexts.map((t) => (t.match(/<meta property="og:image" content="([^"]+)"/) || [])[1]);
if (ogImages.every((u) => u === 'https://phoenixavstaffing.com/images/img-01.jpg')) pass('pr-b1: og:image is the canonical arena file (img-01.jpg) on all 4 pages');
else fail(`pr-b1: og:image mismatch across pages: ${JSON.stringify(ogImages)}`);
// (e) every <img> except the header logo carries loading="lazy" + width + height;
//     the hero carries width + height (it stays eager by design)
let lazyProblems = [];
pageTexts.forEach((t, i) => {
  for (const m of t.matchAll(/<img[^>]*>/g)) {
    const tag = m[0];
    const isLogo = tag.includes('img-02.webp') && !tag.includes('footer-mark');
    const isHero = tag.includes('fetchpriority="high"');
    if (!tag.includes('width="') || !tag.includes('height="')) lazyProblems.push(`${pageFiles[i]}: missing dimensions — ${tag.slice(0, 90)}`);
    if (!isLogo && !isHero && !tag.includes('loading="lazy"')) lazyProblems.push(`${pageFiles[i]}: missing loading="lazy" — ${tag.slice(0, 90)}`);
  }
});
if (lazyProblems.length === 0) pass('pr-b1: all content images carry width+height; all below-fold images carry loading="lazy" (spec 3.4)');
else fail(`pr-b1: loading/dimension problems: ${lazyProblems.slice(0, 4).join(' | ')}`);

// ---- Font weight 500 (spec §1.3 Option B, Christian's pick 2026-11-09) ----
// IBM Plex Mono 600 was requested in CSS but never loaded; labels rendered at
// 500. Option B makes the CSS honest: the 3 mono rules per page now ask for
// 500. The Google Fonts request must not change (Mono 400/500 already loaded).
const mono600 = [];
const mono500ok = [];
pageTexts.forEach((t, i) => {
  const styles = [...t.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
  for (const m of styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const body = m[2];
    if (!body.includes('IBM Plex Mono') && !body.includes('var(--font-label)')) continue;
    if (/font-weight:\s*600/.test(body) || /font:\s*600\s/.test(body)) mono600.push(`${pageFiles[i]}: ${m[1].trim().slice(0, 40)}`);
  }
  const okStat = (t.match(/font: 500 13px\/1\.2 "IBM Plex Mono"/g) || []).length === 1;
  const okScopeBase = (t.match(/font: 500 12px\/1\.3 "IBM Plex Mono"/g) || []).length === 1;
  const okScopeOverride = /\.scope-copy h3 \{\s*margin: 0 0 14px;\s*font-family: var\(--font-label\);[^}]*?font-weight: 500;/.test(t);
  if (okStat && okScopeBase && okScopeOverride) mono500ok.push(pageFiles[i]);
});
if (mono600.length === 0) pass('font-500: no IBM Plex Mono rule requests weight 600 on any page (spec §1.3 Option B)');
else fail(`font-500: mono rules still at 600: ${mono600.join(' | ')}`);
if (mono500ok.length === 4) pass('font-500: .stat-label, .scope-copy h3 (base + override layer) read 500 on all 4 pages');
else fail(`font-500: 500-weight rules incomplete on: ${pageFiles.filter((p) => !mono500ok.includes(p)).join(', ')}`);
const fontsOk = pageTexts.every((t) => t.includes('family=IBM+Plex+Mono:wght@400;500') && !t.includes('IBM+Plex+Mono:wght@400;500;600'));
if (fontsOk) pass('font-500: Google Fonts request unchanged on all 4 pages (Mono 400/500 only — zero added weight)');
else fail('font-500: Google Fonts request changed — Mono 600 must NOT be loaded under Option B');

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
