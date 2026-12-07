/* Sidebar page for the Humanidad 2.0 guide. Counts come from the simulation worker SSA. */
(function () {
  'use strict';

  function boot() {
    const root = document.getElementById('humanityPanel');
    const guide = window.HumanityGuideCore;
    if (!root || !guide) return;
    let lang = 'es';
    let purpose = 'research';
    let last = null;

    function draw() {
      const card = guide.aiLiteracy(lang);
      const note = guide.purposeNote(purpose, lang);
      const quantum = last ? guide.quantumNote(last.spread, lang, 'constitutive cassette', last.seeds) : null;
      const vignette = last ? guide.year2050({
        circuit: 'constitutive cassette',
        species: 'proteinMature',
        spread: last.spread,
        solver: 'desktop simulation-worker SSA',
      }, lang) : null;
      const buttons = guide.PURPOSES.map(function (item) {
        return '<button type="button" data-purpose="' + item + '">' + item + '</button>';
      }).join(' ');
      root.innerHTML = [
        '<h3>' + (lang === 'es' ? 'Humanidad 2.0' : 'Humanity 2.0') + '</h3>',
        '<p><button type="button" data-lang="es">ES</button> <button type="button" data-lang="en">EN</button></p>',
        '<h4>' + card.title + '</h4>',
        '<ul>' + card.does.map(function (line) { return '<li>' + line + '</li>'; }).join('') + '</ul>',
        '<ul>' + card.doesNot.map(function (line) { return '<li>' + line + '</li>'; }).join('') + '</ul>',
        '<p>' + card.human + '</p>',
        '<h4>' + (lang === 'es' ? 'Propósito' : 'Purpose') + '</h4>',
        '<p>' + buttons + '</p>',
        '<p>' + note.message + '</p>',
        '<p><button type="button" data-run="ssa">' + (lang === 'es' ? 'Correr SSA del worker' : 'Run the worker SSA') + '</button></p>',
        quantum ? '<h4>' + quantum.title + '</h4><p>' + quantum.method + '</p><ul>' + quantum.couldNot.map(function (line) { return '<li>' + line + '</li>'; }).join('') + '</ul>' : '',
        vignette ? '<h4>' + vignette.title + '</h4><p><strong>' + vignette.disclaimer + '</strong></p><p>' + vignette.scene + '</p>' : '',
        '<p>' + (lang === 'es'
          ? 'El plegamiento 3D no se calcula aquí. Fold Studio lee un PDB incluido; ESMFold pide la red.'
          : '3D folding is not computed here. Fold Studio reads a bundled PDB; ESMFold needs the network.') + '</p>',
      ].join('');
    }

    root.addEventListener('click', function (event) {
      const target = event.target;
      if (!target || !target.getAttribute) return;
      if (target.getAttribute('data-lang')) {
        lang = target.getAttribute('data-lang');
        draw();
      }
      if (target.getAttribute('data-purpose')) {
        purpose = target.getAttribute('data-purpose');
        draw();
      }
      if (target.getAttribute('data-run') === 'ssa') {
        runWorker();
      }
    });

    function runWorker() {
      const seeds = [11, 22, 33, 44];
      const worker = new Worker('panels/simulation-worker.js');
      const pending = seeds.slice();
      const values = [];
      worker.onmessage = function (event) {
        const data = event.data || {};
        if (data.type !== 'result') return;
        const trajectory = data.payload && data.payload.trajectory;
        const lastPoint = trajectory && trajectory[trajectory.length - 1];
        values.push(lastPoint ? lastPoint.proteinMature : 0);
        if (values.length === seeds.length) {
          worker.terminate();
          last = { seeds: seeds, spread: guide.summarize(values) };
          draw();
        }
      };
      worker.onerror = function () {
        root.insertAdjacentHTML('beforeend', '<p>SSA worker failed.</p>');
      };
      pending.forEach(function (seed, index) {
        worker.postMessage({
          type: 'run',
          taskId: 'humanity-' + index,
          payload: { kind: 'ssa', model: guide.CASSETTE, tMax: 20, maxEvents: 3000, sampleEvery: 1, seed: seed },
        });
      });
    }

    draw();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
