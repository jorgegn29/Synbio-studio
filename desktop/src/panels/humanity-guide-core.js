/* Humanidad 2.0 / Humanity 2.0 notes for the desktop shell.
   Template text and a summary of counts from the existing SSA worker.
   No language-model call and no quantum backend. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HumanityGuideCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PURPOSES = ['research', 'industry', 'therapeutic', 'human_enhancement'];

  const COPY = {
    research: {
      en: 'Declared purpose: research. Institutional biosafety review still applies. A keyword scan in this studio is not an approval. This is general information, not legal advice.',
      es: 'Propósito declarado: investigación. Sigue haciendo falta la revisión de bioseguridad de la institución. Un escaneo de palabras en este estudio no es una aprobación. Esto es información general, no es asesoramiento legal.',
    },
    industry: {
      en: 'Declared purpose: industry. A compiled file is not a batch record or a manufacturing authorization. This is general information, not legal advice.',
      es: 'Propósito declarado: industria. Un archivo compilado no es un registro de lote ni una autorización de fabricación. Esto es información general, no es asesoramiento legal.',
    },
    therapeutic: {
      en: 'Declared purpose: therapeutic. This circuit is not a medicine, a clinical trial, or permission to dose a person. This is general information, not legal advice and not medical advice.',
      es: 'Propósito declarado: terapéutico. Este circuito no es un medicamento, ni un ensayo clínico, ni un permiso para administrar nada a una persona. Esto es información general, no es asesoramiento legal ni asesoramiento médico.',
    },
    human_enhancement: {
      en: 'Declared purpose: human enhancement. This studio does not design or approve changes to people, and choosing this label does not create a protocol. This is general information, not legal advice and not medical advice.',
      es: 'Propósito declarado: mejora humana. Este estudio no diseña ni aprueba cambios en personas, y elegir esta etiqueta no crea un protocolo. Esto es información general, no es asesoramiento legal ni asesoramiento médico.',
    },
  };

  function parsePurpose(value) {
    const key = String(value || '').trim().replace(/^"|"$/g, '').toLowerCase().replace(/[\s-]+/g, '_');
    return PURPOSES.indexOf(key) === -1 ? null : key;
  }

  function purposeNote(value, lang) {
    const purpose = parsePurpose(value);
    const language = lang === 'es' ? 'es' : 'en';
    if (!purpose) {
      const known = PURPOSES.join(', ');
      return {
        code: 'W-PURPOSE',
        severity: 'warning',
        purpose: null,
        message: language === 'es'
          ? 'El propósito «' + value + '» no es uno de: ' + known + '. No se aplicó una nota de contexto.'
          : 'Purpose "' + value + '" is not one of: ' + known + '. No context note was applied.',
      };
    }
    return { code: 'I-PURPOSE', severity: 'info', purpose, message: COPY[purpose][language] };
  }

  function withPassport(passport, purpose) {
    const note = purposeNote(purpose, 'en');
    return Object.assign({}, passport || {}, {
      purpose: note.purpose,
      purposeNote: note.message,
    });
  }

  function summarize(values) {
    const clean = (values || []).map(Number).filter(function (value) { return Number.isFinite(value); });
    if (!clean.length) return { values: [], mean: 0, std: 0, min: 0, max: 0, cv: null };
    const mean = clean.reduce(function (sum, value) { return sum + value; }, 0) / clean.length;
    const variance = clean.reduce(function (sum, value) { return sum + (value - mean) * (value - mean); }, 0) / clean.length;
    const std = Math.sqrt(variance);
    return {
      values: clean,
      mean: mean,
      std: std,
      min: Math.min.apply(null, clean),
      max: Math.max.apply(null, clean),
      cv: mean === 0 ? null : std / mean,
    };
  }

  function formatCount(value) {
    if (!Number.isFinite(value)) return 'nan';
    const rounded = Math.round(value * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  function quantumNote(spread, lang, circuit, seeds) {
    const language = lang === 'es' ? 'es' : 'en';
    const method = language === 'es'
      ? 'Circuito ' + circuit + '. Semillas ' + seeds.join(', ') + '. Recuento final: media ' + formatCount(spread.mean) + ', desviación ' + formatCount(spread.std) + ', mínimo ' + formatCount(spread.min) + ', máximo ' + formatCount(spread.max) + '. Cada semilla repite el SSA del worker de simulación. No es un cúbit.'
      : 'Circuit ' + circuit + '. Seeds ' + seeds.join(', ') + '. Final count: mean ' + formatCount(spread.mean) + ', standard deviation ' + formatCount(spread.std) + ', minimum ' + formatCount(spread.min) + ', maximum ' + formatCount(spread.max) + '. Each seed repeats the simulation worker SSA. It is not a qubit.';
    const couldNot = language === 'es'
      ? ['Este panel no ejecuta un backend cuántico.', 'No acelera la simulación con cúbits. La dispersión no es una ventaja cuántica.']
      : ['This panel does not run a quantum backend.', 'It does not speed the simulation up with qubits. The spread is not a quantum advantage.'];
    return { title: language === 'es' ? 'Incertidumbre sin un ordenador cuántico' : 'Uncertainty without a quantum computer', method: method, couldNot: couldNot };
  }

  function year2050(input, lang) {
    const language = lang === 'es' ? 'es' : 'en';
    const disclaimer = language === 'es'
      ? 'Esto no es una predicción. Es una plantilla rellenada con un resultado de simulación. No describe el mundo en 2050.'
      : 'This is not a prediction. It is a template filled with a simulation result. It does not describe the world in 2050.';
    const assumptions = language === 'es'
      ? ['Los números salen de ' + input.solver + ' sobre «' + input.circuit + '», especie ' + input.species + '.', 'No es una célula medida.']
      : ['The numbers come from ' + input.solver + ' on "' + input.circuit + '", species ' + input.species + '.', 'It is not a measured cell.'];
    if (!input.spread.values.length) {
      return {
        title: language === 'es' ? 'Año 2050, sin cifras' : 'Year 2050, no figures',
        scene: language === 'es' ? 'No hubo recuentos, así que esta plantilla no inventa una cifra.' : 'There were no counts, so this template does not invent a figure.',
        assumptions: assumptions,
        disclaimer: disclaimer,
      };
    }
    const scene = language === 'es'
      ? 'En un cuaderno imaginario, ' + input.species + ' en ' + input.circuit + ' cierra con media ' + formatCount(input.spread.mean) + ' (mínimo ' + formatCount(input.spread.min) + ', máximo ' + formatCount(input.spread.max) + '). La escena es solo esa anotación.'
      : 'In an imaginary notebook, ' + input.species + ' in ' + input.circuit + ' finishes at mean ' + formatCount(input.spread.mean) + ' (minimum ' + formatCount(input.spread.min) + ', maximum ' + formatCount(input.spread.max) + '). The scene is only that note.';
    return { title: language === 'es' ? 'Año 2050, una viñeta de ficción' : 'Year 2050, a fiction vignette', scene: scene, assumptions: assumptions, disclaimer: disclaimer };
  }

  function aiLiteracy(lang) {
    if (lang === 'es') {
      return {
        title: 'Qué hace la automatización de este escritorio',
        does: ['El worker de simulación corre un Gillespie SSA local con semilla.', 'Fold Studio lee un PDB incluido. No pliega una secuencia nueva sin la red de ESMFold.'],
        doesNot: ['Este panel no llama a un modelo de lenguaje.', 'No decide si un diseño es seguro, legal o cierto en una célula.'],
        human: 'Una persona tiene que leer la secuencia, los diagnósticos y los supuestos.',
      };
    }
    return {
      title: 'What this desktop automation does',
      does: ['The simulation worker runs a local seeded Gillespie SSA.', 'Fold Studio reads a bundled PDB. It does not fold a new sequence without the ESMFold network.'],
      doesNot: ['This panel does not call a language model.', 'It does not decide whether a design is safe, legal, or true in a cell.'],
      human: 'A person has to read the sequence, the diagnostics, and the assumptions.',
    };
  }

  const CASSETTE = {
    k_txn: 2,
    k_tln: 1,
    d_mRNA: 0.2,
    d_protein: 0.05,
    k_mat: 0.4,
    molToNM: 1,
    flPerNM: 1,
  };

  function finalsFromWorker(runSSA, seeds) {
    return seeds.map(function (seed) {
      const result = runSSA(CASSETTE, 20, 3000, 1, seed);
      const last = result.trajectory[result.trajectory.length - 1];
      return last.proteinMature;
    });
  }

  return {
    PURPOSES: PURPOSES,
    COPY: COPY,
    CASSETTE: CASSETTE,
    parsePurpose: parsePurpose,
    purposeNote: purposeNote,
    withPassport: withPassport,
    summarize: summarize,
    quantumNote: quantumNote,
    year2050: year2050,
    aiLiteracy: aiLiteracy,
    finalsFromWorker: finalsFromWorker,
    formatCount: formatCount,
  };
});
