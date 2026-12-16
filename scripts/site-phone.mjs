// The ONE site-wide phone constant (UI P1-6). Every tel: link, the mobile
// call bar, and the business JSON-LD telephone on the marketing pages are
// generated from this value by scripts/sync-phone.mjs; scripts/check-ui-p1.mjs
// fails if any tel: in the tree disagrees with it.
//
// To change the published number: edit SITE_PHONE_E164 below (one line),
// run `node scripts/sync-phone.mjs`, commit the result. Frozen legal pages
// (terms/, privacy/, crew-ready/) carry the number as plain text and are not
// rewritten — they change only through their own approval process.
export const SITE_PHONE_E164 = '+14803300543';

// Derived formats (NANP numbers only).
const nanp = (e164) => {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  if (!m) throw new Error(`site-phone: ${e164} is not a +1 E.164 number`);
  return m.slice(1);
};
export const phoneFormats = (e164 = SITE_PHONE_E164) => {
  const [a, b, c] = nanp(e164);
  return {
    e164,
    href: `tel:${e164}`,
    display: `${a}-${b}-${c}`, // visible text: NXX-NXX-XXXX
    schema: `+1-${a}-${b}-${c}`, // JSON-LD telephone: +1-NXX-NXX-XXXX
  };
};
export const SITE_PHONE = phoneFormats();

// Pages whose tel: links / call bar / JSON-LD are generated from the constant.
export const PHONE_PAGES = ['index.html', 'av-labor/index.html', 'av-staffing/index.html', 'event-staffing-phoenix/index.html'];
// Every file sync-phone.mjs rewrites (the pages plus plain-text mentions).
export const PHONE_SYNC_FILES = [...PHONE_PAGES, 'llms.txt'];
