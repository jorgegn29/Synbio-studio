/* mulberry32 (Tommy Ettinger, public domain).
   One seed produces one sequence. The stochastic worker uses it so an SSA
   run can be repeated. This is not a cryptographic generator. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SeededPrng = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function toUint32(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value >>> 0;
    const text = String(value);
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  /* Split a base seed and a replica index into a uint32. */
  function mix(seed, index) {
    let z = (toUint32(seed) + Math.imul((toUint32(index) + 1) >>> 0, 0x9E3779B9)) >>> 0;
    z = Math.imul(z ^ (z >>> 16), 0x7FEB352D) >>> 0;
    z = Math.imul(z ^ (z >>> 15), 0x846CA68B) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  }

  function mulberry32(seed) {
    let state = toUint32(seed);
    return function next() {
      state = (state + 0x6D2B79F5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* One draw used only when a run has no fixed seed. The SSA loop itself
     still consumes mulberry32. */
  function entropy() {
    const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      cryptoObj.getRandomValues(buf);
      return buf[0];
    }
    return (Math.random() * 4294967296) >>> 0;
  }

  return { toUint32, mix, mulberry32, entropy };
});
