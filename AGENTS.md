# ACAV Website — Agent Build Guidance

This site is a static HTML/CSS/JS marketing site (no framework, no CMS).
It is built and maintained with AI assistance; keep every change aligned
with current web standards, not patterns from old training data.

## Modern Web Guidance (GoogleChrome/modern-web-guidance)

- This project's Baseline target is **Baseline 2024**.
- For any HTML, CSS, or client-side JavaScript work, look up the relevant
  Modern Web Guidance guide BEFORE writing code:
  `npx modern-web-guidance@latest search "<query>"` then
  `retrieve "<id>"`. Treat the retrieved guide as the standard for that
  feature (native elements over div/ARIA substitutes, native <dialog> /
  Popover / <details> over custom overlays and accordion hacks, image
  width/height + fetchpriority discipline, form autocomplete/hints rules,
  prefers-reduced-motion gating).
- Telemetry is OFF for this project (see `.mwgrc`). Do not re-enable it.
- `npx modern-web-guidance@latest legacy-scan .` can flag outdated
  patterns; it covers only part of the catalogue, so a clean scan is a
  floor, not a proof.

## Standing rules for this repo

- One <h1> per page; sequential headings; landmark structure
  (header / nav / main / footer) on every page.
- Every <img> carries width + height and a deliberate alt; the hero/LCP
  image is never lazy-loaded and carries fetchpriority="high".
- Forms: real <label> + persistent hint text (never placeholder-only),
  correct autocomplete / type / inputmode on every field.
- Security headers and the CSP live in `_headers`; do not weaken them.
  External scripts stay limited to the origins the CSP already allows.
