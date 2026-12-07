'use client';

import React, { useState } from 'react';
import { compile } from '@/lib/compiler';
import { BUNDLED_SOURCES } from '@/lib/book-sources';
import { EXAMPLES } from '@/lib/examples';
import { simulateSpread, type SpreadReport } from '@/lib/simulator';
import { runTool } from '@/lib/science';
import {
  CHAPTERS,
  FOLDING_LIMIT,
  aiLiteracy,
  formatCount,
  purposeContext,
  purposeNote,
  quantumNote,
  readPurposeDeclaration,
  upsertPurpose,
  year2050Vignette,
  type Chapter,
  type DesignPurpose,
  type Vignette,
} from '../../../../client/src/humanity-guide';
import { useLocale } from './i18n';
import { useStudio, type Center } from './studio-context';

const SSA = {
  totalTime: 600,
  maxSteps: 2500,
  degradationRate: 0.0023,
  transcriptionRate: 0.167,
  translationRate: 0.5,
  bindingAffinity: 40,
  hillCoefficient: 2,
  noiseLevel: 0.1,
};
const SEEDS = [11, 22, 33, 44, 55, 66];

function resolve(chapter: Chapter, activeName: string, activeText: string): { name: string; text: string } | null {
  const load = chapter.load;
  if (load.kind === 'none') return null;
  if (load.kind === 'project') {
    return { name: load.file, text: activeName === load.file ? activeText : '' };
  }
  if (load.kind === 'example') {
    const example = EXAMPLES.find(item => item.id === load.id);
    return example ? { name: `${example.id}.bio`, text: example.code } : null;
  }
  const bundled = BUNDLED_SOURCES[load.id];
  return bundled ? { name: bundled.name, text: bundled.text } : null;
}

export function HumanityView() {
  const studio = useStudio();
  const { lang } = useLocale();
  const [selected, setSelected] = useState(1);
  const [spread, setSpread] = useState<SpreadReport | null>(null);
  const [vignette, setVignette] = useState<Vignette | null>(null);
  const [notice, setNotice] = useState('');
  const [proteinText, setProteinText] = useState('');
  const chapter = CHAPTERS.find(item => item.number === selected) ?? CHAPTERS[0];
  const literacy = aiLiteracy(lang);
  const declared = readPurposeDeclaration(studio.source);
  const activePurpose = declared?.purpose ?? null;

  const loadText = (name: string, text: string, center: Center) => {
    studio.loadSource(name, text, center);
  };

  const runSpread = (name: string, text: string, panel: 'quantum' | 'vignette') => {
    const circuit = compile(text).circuits[0];
    if (!circuit || circuit.transcriptionUnits.length === 0) {
      setSpread(null);
      setVignette(null);
      setNotice(lang === 'es'
        ? `${name} no produjo unidades de transcripción, así que no hay una corrida SSA que mostrar.`
        : `${name} produced no transcription units, so there is no SSA run to show.`);
      return;
    }
    const report = simulateSpread(circuit, SEEDS, SSA);
    setSpread(report);
    setNotice('');
    if (panel === 'vignette') {
      setVignette(year2050Vignette({
        circuit: report.circuit || name,
        species: report.species || (lang === 'es' ? 'sin especie' : 'no species'),
        spread: {
          values: report.values,
          mean: report.mean,
          std: report.std,
          min: report.min,
          max: report.max,
          cv: report.cv,
        },
        seeds: report.seeds,
        totalTime: SSA.totalTime,
        maxSteps: SSA.maxSteps,
        solver: lang === 'es' ? 'el Gillespie SSA de esta página' : 'this page\'s Gillespie SSA',
      }, lang));
    } else {
      setVignette(null);
    }
  };

  const openChapter = (item: Chapter) => {
    setSelected(item.number);
    if (item.panel !== 'quantum' && item.panel !== 'vignette') {
      setSpread(null);
      setVignette(null);
    }
    if (item.panel !== 'protein') setProteinText('');
    const loaded = resolve(item, studio.activeFile, studio.source);
    if (item.panel === 'editor' && loaded) {
      loadText(loaded.name, loaded.text, 'editor');
      setNotice(lang === 'es' ? `${loaded.name} está en el editor.` : `${loaded.name} is in the editor.`);
      return;
    }
    if (item.panel === 'safety' && loaded) {
      loadText(loaded.name, loaded.text, 'safety');
      const fresh = compile(loaded.text);
      const scan = runTool('biosecurity', { source: loaded.text, result: fresh });
      const guides = runTool('crispr', { source: loaded.text, result: fresh });
      studio.setToolText(`${scan}\n\n${guides}`);
      studio.setActivity('safety');
      studio.setBottom('analysis');
      studio.setBottomOpen(true);
      setNotice(lang === 'es'
        ? 'El escáner y la lista de guías están en el panel de bioseguridad.'
        : 'The scan and the guide list are in the biosafety panel.');
      return;
    }
    if ((item.panel === 'quantum' || item.panel === 'vignette') && loaded) {
      const text = loaded.text || studio.files.find(file => file.name === loaded.name)?.contents || '';
      if (!text) {
        studio.openProject(loaded.name, 'humanity');
        const file = studio.files.find(entry => entry.name === loaded.name);
        runSpread(loaded.name, file?.contents || '', item.panel);
      } else {
        loadText(loaded.name, text, 'humanity');
        runSpread(loaded.name, text, item.panel);
      }
      return;
    }
    if (item.panel === 'purpose' && item.purpose) {
      const baseName = studio.activeFile.endsWith('.bio') ? studio.activeFile : 'inverter.bio';
      const baseText = studio.files.find(file => file.name === baseName)?.contents || studio.source;
      loadText(baseName, upsertPurpose(baseText, item.purpose), 'humanity');
      studio.setBottom('problems');
      studio.setBottomOpen(true);
      return;
    }
    if (item.panel === 'protein') {
      const example = EXAMPLES.find(entry => entry.id === 'hello-bio');
      const text = example?.code || studio.source;
      if (example) loadText('hello-bio.bio', example.code, 'humanity');
      const fresh = compile(text);
      const report = runTool('protein', { source: text, result: fresh });
      setProteinText(report);
      studio.setToolText(report);
      studio.setBottom('analysis');
      studio.setBottomOpen(true);
      return;
    }
    studio.setActivity('humanity');
    studio.setCenter('humanity');
  };

  const writePurpose = (purpose: DesignPurpose) => {
    const name = studio.activeFile.endsWith('.bio') ? studio.activeFile : 'inverter.bio';
    const text = studio.files.find(file => file.name === name)?.contents || studio.source;
    loadText(name, upsertPurpose(text, purpose), 'humanity');
    studio.setBottom('problems');
    studio.setBottomOpen(true);
    setSelected(purpose === 'human_enhancement' ? 8 : purpose === 'therapeutic' ? 10 : 7);
  };

  const showProtein = () => {
    const chapterProtein = { ...CHAPTERS[0], panel: 'protein' as const, number: 6 };
    openChapter(chapterProtein);
    setSelected(6);
  };

  const quantum = spread ? quantumNote(spread, lang, { circuit: spread.circuit, seeds: spread.seeds }) : null;
  const maxBar = spread ? Math.max(spread.max, 1) : 1;

  return (
    <div className="book" data-testid="humanity-route">
      <h2>{lang === 'es' ? 'Humanidad 2.0' : 'Humanity 2.0'}</h2>
      <p className="muted">
        {lang === 'es'
          ? 'Doce pasos. Cada uno abre un ejemplo o un cálculo que esta aplicación ya sabe hacer. Los textos son descripciones de esa aplicación.'
          : 'Twelve steps. Each one opens an example or a calculation this application can already run. The wording describes that application.'}
      </p>
      <p className="banner">{FOLDING_LIMIT[lang]}</p>

      <section className="card" data-testid="ai-literacy-card">
        <h3>{literacy.title}</h3>
        <ul>
          {literacy.does.map(line => <li key={line}>{line}</li>)}
        </ul>
        <ul>
          {literacy.doesNot.map(line => <li key={line}>{line}</li>)}
        </ul>
        <p><strong>{literacy.human}</strong></p>
      </section>

      <section className="card" data-testid="purpose-panel">
        <h3>{lang === 'es' ? 'Propósito del diseño' : 'Design purpose'}</h3>
        <p className="muted">
          {lang === 'es'
            ? 'La elección se escribe como purpose: en el BioScript activo y aparece en PROBLEMAS. No autoriza un experimento.'
            : 'The choice is written as purpose: in the active BioScript and shows up under PROBLEMS. It does not authorize an experiment.'}
        </p>
        <div className="purpose-row">
          {(['research', 'industry', 'therapeutic', 'human_enhancement'] as DesignPurpose[]).map(purpose => (
            <button
              key={purpose}
              type="button"
              className={`studio-btn ${activePurpose === purpose ? 'blue' : ''}`}
              aria-pressed={activePurpose === purpose}
              onClick={() => writePurpose(purpose)}
            >
              {purposeContext(purpose, lang).title}
            </button>
          ))}
        </div>
        {activePurpose && <p>{purposeContext(activePurpose, lang).message}</p>}
        {!activePurpose && declared && <p>{purposeNote(declared, lang)?.message}</p>}
      </section>

      <div className="chapter-list" data-testid="chapter-list">
        {CHAPTERS.map(item => (
          <article key={item.number} className={item.number === selected ? 'on' : ''}>
            <header>{item.number}. {item.title[lang]}</header>
            <p>{item.summary[lang]}</p>
            <button type="button" className="studio-btn green" data-chapter={item.number} onClick={() => openChapter(item)}>
              {lang === 'es' ? 'Abrir este paso' : 'Open this step'}
            </button>
            {item.companion && (
              <button
                type="button"
                className="studio-btn"
                onClick={() => {
                  const bundled = BUNDLED_SOURCES[item.companion!];
                  loadText(bundled.name, bundled.text, 'safety');
                  const fresh = compile(bundled.text);
                  studio.setToolText(runTool('biosecurity', { source: bundled.text, result: fresh }));
                  studio.setActivity('safety');
                  studio.setBottom('analysis');
                  studio.setBottomOpen(true);
                }}
              >
                {lang === 'es' ? 'Abrir el archivo con la palabra CcdB' : 'Open the file that contains the word CcdB'}
              </button>
            )}
          </article>
        ))}
      </div>

      <section className="card">
        <h3>{chapter.number}. {chapter.title[lang]}</h3>
        <p>{chapter.summary[lang]}</p>
        {notice && <p>{notice}</p>}
        {chapter.number === 6 && (
          <button type="button" className="studio-btn" onClick={showProtein}>
            {lang === 'es' ? 'Propiedades del CDS (no es un pliegue 3D)' : 'CDS properties (not a 3D fold)'}
          </button>
        )}
        {proteinText && chapter.number === 6 && <pre>{proteinText}</pre>}
      </section>

      {quantum && (
        <section className="card" data-testid="quantum-panel">
          <h3>{quantum.title}</h3>
          <p>{quantum.method}</p>
          {quantum.could.map(line => <p key={line}>{line}</p>)}
          <ul>{quantum.couldNot.map(line => <li key={line}>{line}</li>)}</ul>
          <div className="bars">
            {spread?.runs.map(run => (
              <div className="bar" key={run.seed}>
                <span>{run.seed}</span>
                <span className="track"><i style={{ width: `${Math.max(4, (run.finalCount / maxBar) * 100)}%` }} /></span>
                <span>{formatCount(run.finalCount)}</span>
              </div>
            ))}
          </div>
          <button type="button" className="studio-btn" onClick={() => studio.setCenter('editor')}>
            {lang === 'es' ? 'Ver el archivo en el editor' : 'Show the file in the editor'}
          </button>
          <button type="button" className="studio-btn" onClick={() => studio.simulateNow('ssa')}>
            {lang === 'es' ? 'Abrir la simulación del panel' : 'Open the panel simulation'}
          </button>
        </section>
      )}

      {vignette && (
        <section className="card" data-testid="vignette-panel">
          <h3>{vignette.title}</h3>
          <p className="banner">{vignette.disclaimer}</p>
          <p>{vignette.scene}</p>
          <h3>{lang === 'es' ? 'Supuestos' : 'Assumptions'}</h3>
          <ul>{vignette.assumptions.map(line => <li key={line}>{line}</li>)}</ul>
        </section>
      )}
    </div>
  );
}
