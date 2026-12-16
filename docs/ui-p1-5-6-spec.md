# UI P1 items 5–6 — 3-field inquiry form + persistent mobile call bar

Source: UI review P1 items 5–6, as tightened by Claude's PASS
(SHARED.md 2026-12-01 23:59, accepted 2026-12-02 20:30). The tightening
governs over the raw review.

## P1-5 — Inquiry form step one = 3 fields

- Every inquiry form (homepage, /av-labor/, /av-staffing/,
  /event-staffing-phoenix/) has exactly three visible fields: **Name**,
  **Email or phone** (`name="contact"`), **What do you need?**.
- Company, event date and "How did you hear about us?" are removed. No
  step two.
- Turnstile anti-spam is unchanged: the widget stays in the form and its
  token is still posted as `cf-turnstile-response`.
- The rule: valid if the value is an email, or a phone number with at
  least 10 digits (digits plus the usual separators `+ ( ) . -` and
  spaces only). It lives in one file, `js/inquiry-contact.js`, used by
  the page and the Node tests. The file has no DOM or Node dependencies
  so it can be pasted verbatim into the Apps Script relay as the server
  check (see Relay below).
- Relay payload: `name`, `contact`, `message`, `cf-turnstile-response`,
  plus the contact value copied into the relay's existing `email` key
  (for an email) or `phone` key (for a phone number). A relay that only
  reads `email`/`phone` keeps working without changes for email
  inquiries.

### Relay (Google Apps Script) — not in this repo

The form posts to the Apps Script deployment in the form's `action`. That
code is on Xtian's Google side and is not in any repo here, so this PR
cannot change or inspect it. Needed on the relay before or with this
merge:
1. It must not require `company`, `event_date` or `hear_about_us`.
2. It must accept a phone-only inquiry (`phone` set, no `email`). If it
   currently requires `email`, phone-only inquiries would be dropped.
3. Server validation: paste `js/inquiry-contact.js` into the Apps Script
   project and reject a submit where
   `ACAVInquiry.classifyContact(e.parameter.contact).kind` is null.
4. Confirm with a live submit after merge (Turnstile is
   hostname-authorized for phoenixavstaffing.com only, as with PRs
   #15/#16/#20).

## P1-6 — Persistent mobile call bar

- At ≤768 px only, a fixed bottom bar: "Call 480-330-0543",
  `tel:+14803300543`. Hidden above 768 px.
- Height 56 px plus `env(safe-area-inset-bottom)`; the body gets the
  same bottom padding at ≤768 px, so the bar never covers form submits
  or footer links.
- One site-wide constant: `SITE_PHONE_E164` in `scripts/site-phone.mjs`.
  The site is static (no build step), so `scripts/sync-phone.mjs`
  writes the constant into every tel: link, the call bar, the JSON-LD
  `telephone` and `llms.txt`. `scripts/check-ui-p1.mjs` and
  `scripts/sync-phone.mjs --check` fail if anything disagrees with it.
- Changing the number later (e.g. to the 855 line once Marco confirms
  the voice line) is a separate PR: edit the one constant line, run
  `node scripts/sync-phone.mjs`, commit. The frozen legal pages (terms,
  privacy, crew-ready) mention the number as plain text and are not
  rewritten by the sync.

## Checks

- `node scripts/check-ui-p1.mjs` — static checks, no dependencies.
- `PLAYWRIGHT_CORE_DIR=<dir with playwright-core> node scripts/e2e-ui-p1.mjs [shot-dir]`
  — submits the real form on each page (email / phone / invalid) with
  the relay POST intercepted, checks the call bar at 390 / 768 / 769 /
  1280 px and writes 390 px screenshots.
- `node scripts/check-seo.mjs` — now asserts the 3-field form in place
  of the old `hear_about_us` field.
