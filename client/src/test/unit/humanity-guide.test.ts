import { strict as assert } from 'assert';
import {
  CHAPTERS,
  DESIGN_PURPOSES,
  EXAMPLE_IDS,
  BUNDLED_IDS,
  aiLiteracy,
  formatCount,
  parsePurpose,
  purposeNote,
  quantumNote,
  readPurposeDeclaration,
  spreadOf,
  upsertPurpose,
  year2050Vignette,
  type DesignPurpose,
} from '../../humanity-guide';

suite('Humanity 2.0 guide', () => {
  test('twelve chapters point at studio examples or at a guide panel', () => {
    assert.equal(CHAPTERS.length, 12);
    CHAPTERS.forEach((chapter, index) => {
      assert.equal(chapter.number, index + 1);
      assert.notEqual(chapter.title.es, chapter.title.en);
      assert.ok(chapter.summary.es.length > 20);
      assert.ok(chapter.summary.en.length > 20);
      if (chapter.load.kind === 'example') {
        assert.ok(EXAMPLE_IDS.includes(chapter.load.id));
      }
      if (chapter.load.kind === 'bundled') {
        assert.ok(BUNDLED_IDS.includes(chapter.load.id));
      }
      if (chapter.companion) assert.ok(BUNDLED_IDS.includes(chapter.companion));
    });
    assert.equal(CHAPTERS[0].load.kind, 'example');
    assert.equal(CHAPTERS[2].load.kind, 'project');
    assert.equal(CHAPTERS[8].panel, 'safety');
  });

  test('purpose labels round-trip and unknown text is rejected', () => {
    for (const purpose of DESIGN_PURPOSES) {
      assert.equal(parsePurpose(purpose), purpose);
      assert.equal(parsePurpose(purpose.toUpperCase()), purpose);
    }
    assert.equal(parsePurpose('human enhancement'), 'human_enhancement');
    assert.equal(parsePurpose('clinic'), null);
    assert.equal(parsePurpose(''), null);
  });

  test('writing a purpose is idempotent and keeps the circuit text', () => {
    const source = 'circuit Demo {\n    pTet -> GFP\n}\n';
    const once = upsertPurpose(source, 'research');
    const twice = upsertPurpose(once, 'industry');
    assert.match(once, /purpose: research/);
    assert.match(twice, /purpose: industry/);
    assert.equal(twice.split('purpose:').length, 2);
    assert.match(twice, /pTet -> GFP/);
    const read = readPurposeDeclaration(twice);
    assert.equal(read?.purpose, 'industry');
  });

  test('each purpose states that the note is not legal advice', () => {
    for (const purpose of DESIGN_PURPOSES) {
      const source = upsertPurpose('circuit Demo {\n}\n', purpose as DesignPurpose);
      const en = purposeNote(readPurposeDeclaration(source), 'en');
      const es = purposeNote(readPurposeDeclaration(source), 'es');
      assert.equal(en?.severity, 'info');
      assert.match(en?.message ?? '', /not legal advice/);
      assert.match(es?.message ?? '', /no es asesoramiento legal/);
    }
    const enhancement = purposeNote({ raw: 'human_enhancement', purpose: 'human_enhancement', index: 0 }, 'en');
    assert.match(enhancement?.message ?? '', /does not create a protocol/);
    assert.doesNotMatch(enhancement?.message ?? '', /ATG[ACGT]{12}/);
    const unknown = purposeNote({ raw: 'clinic', purpose: null, index: 0 }, 'en');
    assert.equal(unknown?.severity, 'warning');
  });

  test('the literacy card names the limit and the human check', () => {
    for (const lang of ['en', 'es'] as const) {
      const card = aiLiteracy(lang);
      const flat = [...card.does, ...card.doesNot, card.human].join('\n');
      assert.match(flat, lang === 'en' ? /does not call a language model/ : /no llama a un modelo de lenguaje/);
      assert.match(card.human, lang === 'en' ? /person has to read/ : /Una persona tiene que leer/);
    }
  });

  test('spread uses the population standard deviation', () => {
    const spread = spreadOf([2, 4, 6]);
    assert.equal(spread.mean, 4);
    assert.equal(spread.min, 2);
    assert.equal(spread.max, 6);
    assert.ok(Math.abs(spread.std - Math.sqrt(8 / 3)) < 1e-12);
    assert.ok(spread.cv !== null && Math.abs(spread.cv - spread.std / 4) < 1e-12);
    const empty = spreadOf([]);
    assert.equal(empty.cv, null);
    assert.equal(formatCount(1.26), '1.3');
  });

  test('the quantum note does not claim a quantum speedup', () => {
    const spread = spreadOf([10, 14, 12]);
    for (const lang of ['en', 'es'] as const) {
      const note = quantumNote(spread, lang, { circuit: 'inverter', seeds: [1, 2, 3] });
      const flat = [note.method, ...note.could, ...note.couldNot].join('\n');
      assert.match(flat, /10/);
      assert.match(flat, lang === 'en' ? /does not run a quantum backend/ : /no ejecuta un backend cuántico/);
      assert.doesNotMatch(flat, /quantum speedup|ventaja cuántica demostrada|faster than classical/i);
    }
  });

  test('the 2050 vignette repeats the simulation figures and is deterministic', () => {
    const input = {
      circuit: 'Repressilator',
      species: 'TetR',
      spread: spreadOf([8, 12]),
      seeds: [11, 22],
      totalTime: 600,
      maxSteps: 2500,
      solver: 'browser Gillespie SSA',
    };
    const first = year2050Vignette(input, 'en');
    const second = year2050Vignette(input, 'en');
    assert.deepEqual(first, second);
    assert.match(first.scene, /mean 10/);
    assert.match(first.scene, /TetR/);
    assert.match(first.disclaimer, /not a prediction/);
    assert.ok(first.assumptions.some(line => line.includes('600')));
    const spanish = year2050Vignette(input, 'es');
    assert.match(spanish.disclaimer, /no es una predicción/);
    const blank = year2050Vignette({ ...input, spread: spreadOf([]) }, 'en');
    assert.match(blank.scene, /no counts/);
    assert.match(blank.disclaimer, /not a prediction/);
  });
});
