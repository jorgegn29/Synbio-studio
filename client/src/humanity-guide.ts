/**
 * Plain-language notes for the Humanidad 2.0 / Humanity 2.0 guide.
 * Template text only. No network calls and no language-model calls.
 */
import type { Lang } from './locale';

export const DESIGN_PURPOSES = ['research', 'industry', 'therapeutic', 'human_enhancement'] as const;
export type DesignPurpose = (typeof DESIGN_PURPOSES)[number];

export const EXAMPLE_IDS = ['hello-bio', 'toggle-switch', 'repressilator', 'biosensor-arsenico', 'and-gate', 'quorum-sensing'] as const;
export type ExampleId = (typeof EXAMPLE_IDS)[number];

export const BUNDLED_IDS = ['repressilator-ring', 'egfp-guide', 'egfp-guide-ccdb'] as const;
export type BundledId = (typeof BUNDLED_IDS)[number];

export type ChapterPanel = 'editor' | 'safety' | 'quantum' | 'vignette' | 'purpose' | 'literacy' | 'protein';

export type ChapterLoad =
  | { kind: 'example'; id: ExampleId }
  | { kind: 'project'; file: 'inverter.bio' }
  | { kind: 'bundled'; id: BundledId }
  | { kind: 'none' };

export interface Chapter {
  number: number;
  title: Record<Lang, string>;
  summary: Record<Lang, string>;
  load: ChapterLoad;
  panel: ChapterPanel;
  /** When panel is purpose, which label the step writes into the file. */
  purpose?: DesignPurpose;
  /** Second file the safety step can open. It is already in the CRISPR example. */
  companion?: BundledId;
}

export const CHAPTERS: Chapter[] = [
  {
    number: 1,
    title: { es: 'El punto de inflexión', en: 'The inflection point' },
    summary: {
      es: 'El demo puede compilar un circuito mínimo: un promotor constitutivo y GFP. Este paso abre ese ejemplo.',
      en: 'The demo can compile a minimal circuit: a constitutive promoter and GFP. This step opens that example.',
    },
    load: { kind: 'example', id: 'hello-bio' },
    panel: 'editor',
  },
  {
    number: 2,
    title: { es: 'Inteligencia artificial', en: 'Artificial intelligence' },
    summary: {
      es: 'Una ficha de lo que la automatización de esta página hace y de lo que no hace. No hay un modelo de lenguaje detrás del botón.',
      en: 'A card about what this page\'s automation does and does not do. There is no language model behind the button.',
    },
    load: { kind: 'none' },
    panel: 'literacy',
  },
  {
    number: 3,
    title: { es: 'Física cuántica', en: 'Quantum physics' },
    summary: {
      es: 'Varias corridas Gillespie con semillas distintas del inversor TetR. La dispersión es del modelo estocástico clásico.',
      en: 'Several Gillespie runs with different seeds of the TetR inverter. The spread belongs to the classical stochastic model.',
    },
    load: { kind: 'project', file: 'inverter.bio' },
    panel: 'quantum',
  },
  {
    number: 4,
    title: { es: 'Computación cuántica', en: 'Quantum computing' },
    summary: {
      es: 'El mismo cálculo sobre el interruptor TetR/LacI. Sigue siendo un sorteo clásico de reacciones, no un procesador cuántico.',
      en: 'The same calculation on the TetR/LacI switch. It is still a classical draw of reactions, not a quantum processor.',
    },
    load: { kind: 'example', id: 'toggle-switch' },
    panel: 'quantum',
  },
  {
    number: 5,
    title: { es: 'La fusión de dos gigantes', en: 'The fusion of two giants' },
    summary: {
      es: 'Abre el anillo represilador del ejemplo del repositorio (pLambda, pLac, pTet) y lo deja en el editor.',
      en: 'Opens the repository repressilator ring (pLambda, pLac, pTet) in the editor.',
    },
    load: { kind: 'bundled', id: 'repressilator-ring' },
    panel: 'editor',
  },
  {
    number: 6,
    title: { es: 'La revolución tecnológica que viene', en: 'The technological revolution ahead' },
    summary: {
      es: 'Abre el biosensor de arsénico que ya está en el demo. Es un circuito de enseñanza, no un ensayo de campo.',
      en: 'Opens the arsenic biosensor already in the demo. It is a teaching circuit, not a field test.',
    },
    load: { kind: 'example', id: 'biosensor-arsenico' },
    panel: 'editor',
  },
  {
    number: 7,
    title: { es: 'Una nueva sociedad', en: 'A new society' },
    summary: {
      es: 'Elige un propósito de diseño. Investigación e industria muestran un contexto general, no una autorización.',
      en: 'Pick a design purpose. Research and industry show general context, not an authorization.',
    },
    load: { kind: 'none' },
    panel: 'purpose',
    purpose: 'research',
  },
  {
    number: 8,
    title: { es: 'El ser humano redefinido', en: 'The human being redefined' },
    summary: {
      es: 'El propósito «mejora humana» no genera un protocolo. La ficha dice el límite en lenguaje llano.',
      en: 'The human-enhancement purpose does not generate a protocol. The card states the limit in plain language.',
    },
    load: { kind: 'none' },
    panel: 'purpose',
    purpose: 'human_enhancement',
  },
  {
    number: 9,
    title: { es: 'Retos y riesgos', en: 'Challenges and risks' },
    summary: {
      es: 'Carga los archivos del ejemplo CRISPR y ejecuta el escáner de palabras y la lista local de guías NGG.',
      en: 'Loads the CRISPR example files and runs the keyword scan and the local NGG guide list.',
    },
    load: { kind: 'bundled', id: 'egfp-guide' },
    panel: 'safety',
    companion: 'egfp-guide-ccdb',
  },
  {
    number: 10,
    title: { es: 'Camino hacia la humanidad 2.0', en: 'Path toward humanity 2.0' },
    summary: {
      es: 'Declara el propósito terapéutico junto al aviso de que esto no es un medicamento ni un ensayo.',
      en: 'Declares a therapeutic purpose, with the notice that this is not a medicine or a trial.',
    },
    load: { kind: 'none' },
    panel: 'purpose',
    purpose: 'therapeutic',
  },
  {
    number: 11,
    title: { es: 'Año 2050', en: 'Year 2050' },
    summary: {
      es: 'Rellena una viñeta de ficción con los números de una simulación de esta sesión. No es un pronóstico.',
      en: 'Fills a fiction vignette with numbers from a simulation in this session. It is not a forecast.',
    },
    load: { kind: 'bundled', id: 'repressilator-ring' },
    panel: 'vignette',
  },
  {
    number: 12,
    title: { es: 'El poder de la fusión', en: 'The power of fusion' },
    summary: {
      es: 'Vuelve a compilar el anillo y muestra la dispersión entre semillas. Eso es lo que esta herramienta puede unir: texto de circuito y SSA clásico.',
      en: 'Compiles the ring again and shows the spread across seeds. That is what this tool can combine: circuit text and classical SSA.',
    },
    load: { kind: 'bundled', id: 'repressilator-ring' },
    panel: 'quantum',
  },
];

export function parsePurpose(value: string): DesignPurpose | null {
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^"|"$/g, '');
  return (DESIGN_PURPOSES as readonly string[]).includes(key) ? key as DesignPurpose : null;
}

export interface PurposeDeclaration {
  raw: string;
  purpose: DesignPurpose | null;
  index: number;
}

const PURPOSE_LINE = /^([ \t]*)purpose\s*:\s*("?)([A-Za-z][A-Za-z0-9_ -]*)\2/m;

export function readPurposeDeclaration(source: string): PurposeDeclaration | null {
  const match = PURPOSE_LINE.exec(source);
  if (!match) return null;
  const raw = match[3].trim();
  return { raw, purpose: parsePurpose(raw), index: match.index };
}

export function upsertPurpose(source: string, purpose: DesignPurpose): string {
  const line = `purpose: ${purpose}`;
  if (PURPOSE_LINE.test(source)) {
    return source.replace(PURPOSE_LINE, `$1${line}`);
  }
  const brace = source.indexOf('{');
  if (brace === -1) return `${line}\n${source}`;
  return `${source.slice(0, brace + 1)}\n    ${line}${source.slice(brace + 1)}`;
}

export interface PurposeNote {
  code: 'PURPOSE';
  severity: 'info' | 'warning';
  message: string;
}

const PURPOSE_COPY: Record<DesignPurpose, Record<Lang, string>> = {
  research: {
    es: 'Propósito declarado: investigación. Sigue haciendo falta la revisión de bioseguridad de la institución. Un escaneo de palabras en este estudio no es una aprobación. Esto es información general, no es asesoramiento legal.',
    en: 'Declared purpose: research. Institutional biosafety review still applies. A keyword scan in this studio is not an approval. This is general information, not legal advice.',
  },
  industry: {
    es: 'Propósito declarado: industria. Un archivo compilado no es un registro de lote ni una autorización de fabricación. Esto es información general, no es asesoramiento legal.',
    en: 'Declared purpose: industry. A compiled file is not a batch record or a manufacturing authorization. This is general information, not legal advice.',
  },
  therapeutic: {
    es: 'Propósito declarado: terapéutico. Este circuito no es un medicamento, ni un ensayo clínico, ni un permiso para administrar nada a una persona. El trabajo con personas corresponde a la autoridad competente y a un comité de ética. Esto es información general, no es asesoramiento legal ni asesoramiento médico.',
    en: 'Declared purpose: therapeutic. This circuit is not a medicine, a clinical trial, or permission to dose a person. Work with people belongs with the competent authority and an ethics board. This is general information, not legal advice and not medical advice.',
  },
  human_enhancement: {
    es: 'Propósito declarado: mejora humana. Este estudio no diseña ni aprueba cambios en personas, y elegir esta etiqueta no crea un protocolo. El consentimiento, la equidad y la seguridad no los resuelve un compilador. Esto es información general, no es asesoramiento legal ni asesoramiento médico.',
    en: 'Declared purpose: human enhancement. This studio does not design or approve changes to people, and choosing this label does not create a protocol. Consent, equity, and safety are not settled by a compiler. This is general information, not legal advice and not medical advice.',
  },
};

export function purposeNote(declaration: PurposeDeclaration | null, lang: Lang): PurposeNote | null {
  if (!declaration) return null;
  if (!declaration.purpose) {
    const known = DESIGN_PURPOSES.join(', ');
    return {
      code: 'PURPOSE',
      severity: 'warning',
      message: lang === 'es'
        ? `El propósito «${declaration.raw}» no es uno de: ${known}. No se aplicó una nota de contexto.`
        : `Purpose "${declaration.raw}" is not one of: ${known}. No context note was applied.`,
    };
  }
  return { code: 'PURPOSE', severity: 'info', message: PURPOSE_COPY[declaration.purpose][lang] };
}

export function purposeContext(purpose: DesignPurpose, lang: Lang): { title: string; message: string } {
  const titles: Record<DesignPurpose, Record<Lang, string>> = {
    research: { es: 'Investigación', en: 'Research' },
    industry: { es: 'Industria', en: 'Industry' },
    therapeutic: { es: 'Terapéutico', en: 'Therapeutic' },
    human_enhancement: { es: 'Mejora humana', en: 'Human enhancement' },
  };
  return { title: titles[purpose][lang], message: PURPOSE_COPY[purpose][lang] };
}

export interface LiteracyCard {
  title: string;
  does: string[];
  doesNot: string[];
  human: string;
}

export function aiLiteracy(lang: Lang): LiteracyCard {
  if (lang === 'es') {
    return {
      title: 'Qué hace la automatización de esta página',
      does: [
        'Compila el BioScript del editor en el navegador y puede escribir SBOL, SBML, FASTA, GenBank, texto LLVM, un guion OpenTrons y un protocolo en Markdown.',
        'Ejecuta el algoritmo de Gillespie y, aparte, un Euler para una ODE. Los dos corren en este hilo.',
        'El escáner de bioseguridad busca palabras en el texto. La lista CRISPR local marca PAM NGG. Las tablas de codones y la masa y el pI salen de módulos locales.',
        'Los botones de copiloto, optimizador o anomalía reimprimen notas de los diagnósticos que ya están en pantalla.',
      ],
      doesNot: [
        'Esta página no llama a un modelo de lenguaje.',
        'No entrena ni consulta los modelos opcionales del motor Python (codon BERT, red de off-target, tutor).',
        'No decide si un diseño es seguro, legal o cierto en una célula.',
      ],
      human: 'Una persona tiene que leer la secuencia, los diagnósticos y los supuestos del modelo antes de tratar la salida como una decisión de diseño.',
    };
  }
  return {
    title: 'What this page\'s automation does',
    does: [
      'It compiles the editor\'s BioScript in the browser and can write SBOL, SBML, FASTA, GenBank, LLVM text, an OpenTrons script, and a Markdown protocol.',
      'It runs Gillespie\'s algorithm and, separately, a Euler step for an ODE. Both run on this thread.',
      'The biosafety scan searches the text for keywords. The local CRISPR list marks NGG PAMs. Codon tables and mass and pI come from local modules.',
      'The copilot, optimizer, and anomaly buttons reprint notes from the diagnostics already on screen.',
    ],
    doesNot: [
      'This page does not call a language model.',
      'It does not train or query the optional Python-engine models (codon BERT, off-target net, tutor).',
      'It does not decide whether a design is safe, legal, or true in a cell.',
    ],
    human: 'A person has to read the sequence, the diagnostics, and the model assumptions before treating the output as a design decision.',
  };
}

export interface Spread {
  values: number[];
  mean: number;
  /** Population standard deviation (divisor n). Zero when n is 0 or 1. */
  std: number;
  min: number;
  max: number;
  /** std / mean. Null when the mean is 0 or there are no values. */
  cv: number | null;
}

export function spreadOf(values: number[]): Spread {
  const clean = values.filter(value => Number.isFinite(value));
  if (clean.length === 0) {
    return { values: [], mean: 0, std: 0, min: 0, max: 0, cv: null };
  }
  const mean = clean.reduce((sum, value) => sum + value, 0) / clean.length;
  const variance = clean.reduce((sum, value) => sum + (value - mean) ** 2, 0) / clean.length;
  const std = Math.sqrt(variance);
  return {
    values: clean.slice(),
    mean,
    std,
    min: Math.min(...clean),
    max: Math.max(...clean),
    cv: mean === 0 ? null : std / mean,
  };
}

export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return 'nan';
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export interface QuantumNote {
  title: string;
  method: string;
  could: string[];
  couldNot: string[];
}

export function quantumNote(spread: Spread, lang: Lang, detail: { circuit: string; seeds: number[] }): QuantumNote {
  const numbers = lang === 'es'
    ? `Circuito ${detail.circuit}. Semillas ${detail.seeds.join(', ')}. Recuento final: media ${formatCount(spread.mean)}, desviación ${formatCount(spread.std)}, mínimo ${formatCount(spread.min)}, máximo ${formatCount(spread.max)}.`
    : `Circuit ${detail.circuit}. Seeds ${detail.seeds.join(', ')}. Final count: mean ${formatCount(spread.mean)}, standard deviation ${formatCount(spread.std)}, minimum ${formatCount(spread.min)}, maximum ${formatCount(spread.max)}.`;
  if (lang === 'es') {
    return {
      title: 'Incertidumbre de un circuito, sin un ordenador cuántico',
      method: `${numbers} Cada semilla repite el mismo algoritmo de Gillespie con otra serie de números aleatorios clásicos. No es un cúbit.`,
      could: [
        'Un ordenador cuántico, en el modelo teórico, puede representar superposiciones y, en algunos problemas de álgebra lineal, usar interferencia. Eso es una frase sobre modelos de cómputo, no una medida de esta aplicación.',
      ],
      couldNot: [
        'Esta página no ejecuta un backend cuántico.',
        'No pone el circuito en un estado cuántico y no acelera la simulación con cúbits.',
        'La dispersión es la de un modelo estocástico clásico entre semillas. Otra semilla es otro sorteo, no una célula medida y no una ventaja cuántica.',
        'Esta incertidumbre no es el principio de Heisenberg y no demuestra afirmaciones de física más allá del modelo que se acaba de correr.',
      ],
    };
  }
  return {
    title: 'Uncertainty of a circuit, without a quantum computer',
    method: `${numbers} Each seed repeats the same Gillespie algorithm with a different stream of classical random numbers. It is not a qubit.`,
    could: [
      'A quantum computer, in the theoretical model, can represent superpositions and, for some linear-algebra problems, use interference. That is a statement about models of computation, not a measurement this application made.',
    ],
    couldNot: [
      'This page does not run a quantum backend.',
      'It does not put the circuit into a quantum state and it does not speed the simulation up with qubits.',
      'The spread is that of a classical stochastic model across seeds. Another seed is another draw, not a measured cell and not a quantum advantage.',
      'This uncertainty is not Heisenberg\'s principle and it does not prove physics claims beyond the model that just ran.',
    ],
  };
}

export interface Vignette {
  title: string;
  scene: string;
  assumptions: string[];
  disclaimer: string;
}

export interface VignetteInput {
  circuit: string;
  species: string;
  spread: Spread;
  seeds: number[];
  totalTime: number;
  maxSteps: number;
  solver: string;
}

export function year2050Vignette(input: VignetteInput, lang: Lang): Vignette {
  const assumptions = lang === 'es'
    ? [
      `Los números salen de ${input.solver} sobre «${input.circuit}», especie ${input.species || 'ninguna'}.`,
      `Ventana de la corrida: ${input.totalTime} s o como máximo ${input.maxSteps} eventos, semillas ${input.seeds.join(', ') || 'ninguna'}.`,
      'El modelo cuenta reacciones de transcripción, traducción y degradación. No es una célula medida.',
      'No hay escala de población, precio ni clínica en estas cuentas.',
    ]
    : [
      `The numbers come from ${input.solver} on "${input.circuit}", species ${input.species || 'none'}.`,
      `Run window: ${input.totalTime} s or at most ${input.maxSteps} events, seeds ${input.seeds.join(', ') || 'none'}.`,
      'The model counts transcription, translation, and degradation reactions. It is not a measured cell.',
      'There is no population scale, price, or clinic in these counts.',
    ];
  if (input.spread.values.length === 0) {
    return {
      title: lang === 'es' ? 'Año 2050, sin cifras' : 'Year 2050, no figures',
      scene: lang === 'es'
        ? 'No hubo recuentos en la simulación, así que esta plantilla no inventa una escena con una cifra.'
        : 'The simulation produced no counts, so this template does not invent a scene that contains a figure.',
      assumptions,
      disclaimer: lang === 'es'
        ? 'Esto no es una predicción. Es una plantilla. No describe el mundo en 2050.'
        : 'This is not a prediction. It is a template. It does not describe the world in 2050.',
    };
  }
  const mean = formatCount(input.spread.mean);
  const std = formatCount(input.spread.std);
  const min = formatCount(input.spread.min);
  const max = formatCount(input.spread.max);
  if (lang === 'es') {
    return {
      title: 'Año 2050, una viñeta de ficción',
      scene: `En un cuaderno imaginario de un aula, alguien anota que ${input.species} en ${input.circuit} cerró las corridas con media ${mean} (desviación ${std}, mínimo ${min}, máximo ${max}). La escena inventada es solo esa anotación en una pantalla junto al archivo BioScript, y el grupo discute si lanzar otra semilla. Los números de la frase son los de la simulación de arriba.`,
      assumptions,
      disclaimer: 'Esto no es una predicción. Es una plantilla rellenada con un resultado de simulación. No describe un experimento hecho, ni una política, ni el mundo en 2050.',
    };
  }
  return {
    title: 'Year 2050, a fiction vignette',
    scene: `In an imaginary classroom notebook, someone writes that ${input.species} in ${input.circuit} finished the runs at mean ${mean} (standard deviation ${std}, minimum ${min}, maximum ${max}). The invented scene is only that note on a screen next to the BioScript file, and the group argues about launching another seed. The figures in the sentence are the ones from the simulation above.`,
    assumptions,
    disclaimer: 'This is not a prediction. It is a template filled with a simulation result. It does not describe an experiment that was done, a policy, or the world in 2050.',
  };
}

export const FOLDING_LIMIT: Record<Lang, string> = {
  es: 'El plegamiento 3D no está en esta página. Fold Studio, en el escritorio, lee un PDB incluido; ESMFold pide la red. El motor Python tiene una cadena de propensión hélice/hoja, no un pliegue tridimensional. Aquí solo se pueden pedir la masa y el pI del CDS compilado.',
  en: '3D folding is not on this page. Desktop Fold Studio reads a bundled PDB; ESMFold needs the network. The Python engine has a helix/sheet propensity string, not a three-dimensional fold. Here you can only ask for the mass and pI of the compiled CDS.',
};
