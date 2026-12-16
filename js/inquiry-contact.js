/*
 * ACAV inquiry form: the single "Email or phone" field (UI P1-5).
 *
 * One rule, shared by the browser form and the server relay: the value is
 * valid if it is an email address OR a phone number with at least 10 digits.
 * This file has no DOM or Node dependencies so the same code can run in the
 * page (window.ACAVInquiry), in Node tests (require), and pasted verbatim
 * into the Google Apps Script relay (global ACAVInquiry) for server-side
 * validation. Keep all three in step by changing this file only.
 */
(function (root) {
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  // Phone input may carry the usual separators; anything else (letters, @)
  // means it is not a phone number, whatever digits it contains.
  var PHONE_CHARS_RE = /^\+?[\d\s().\-]+$/;
  var MIN_PHONE_DIGITS = 10;

  // Returns { kind: 'email' | 'phone' | null, value: trimmed input }.
  function classifyContact(raw) {
    var value = String(raw == null ? '' : raw).trim();
    if (!value) return { kind: null, value: value };
    if (EMAIL_RE.test(value)) return { kind: 'email', value: value };
    if (PHONE_CHARS_RE.test(value) && value.replace(/\D/g, '').length >= MIN_PHONE_DIGITS) {
      return { kind: 'phone', value: value };
    }
    return { kind: null, value: value };
  }

  var api = { classifyContact: classifyContact, MIN_PHONE_DIGITS: MIN_PHONE_DIGITS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ACAVInquiry = api;
})(this);
