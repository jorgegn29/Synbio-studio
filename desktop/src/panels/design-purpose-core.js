/* Attaches a design-purpose note next to a context passport.
   The note is context for a reader. It is not a biosafety clearance. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DesignPurposeCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function guide() {
    if (typeof require === 'function') {
      try { return require('./humanity-guide-core.js'); } catch (_) { /* browser script order */ }
    }
    return globalThis.HumanityGuideCore || null;
  }

  function diagnostic(purpose, lang) {
    const core = guide();
    if (!core) return { code: 'W-PURPOSE', severity: 'warning', message: 'Humanity guide core is not loaded.', purpose: null };
    return core.purposeNote(purpose, lang || 'en');
  }

  function withPassport(passport, purpose) {
    const core = guide();
    if (!core) return Object.assign({}, passport || {}, { purpose: null });
    return core.withPassport(passport, purpose);
  }

  return { diagnostic: diagnostic, withPassport: withPassport };
});
