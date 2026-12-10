import lineRules from './en-line-rules.json';
import phrases from './en-phrases.json';

export type Lang = 'es' | 'en';

export const STORAGE_KEY = 'synbio-studio-lang';

export const PHRASES: Record<string, string> = phrases;

export interface LineRule {
  pattern: string;
  template: string;
  phraseGroups?: number[];
  maps?: Record<string, Record<string, string>>;
}

export const LINE_RULES: LineRule[] = lineRules;

export function parseLang(value: unknown): Lang | null {
  return value === 'es' || value === 'en' ? value : null;
}

/** Stored choice wins. Otherwise Spanish only when the browser/editor language is Spanish. */
export function chooseLang(stored: unknown, navigatorLanguage: string | undefined): Lang {
  const parsed = parseLang(stored);
  if (parsed) return parsed;
  if ((navigatorLanguage || '').toLowerCase().startsWith('es')) return 'es';
  return 'en';
}

/** VS Code setting `synbio.uiLanguage`: en/es win; auto and anything else follow the editor language. */
export function extensionLang(vscodeLanguage: string | undefined, configured: unknown): Lang {
  const explicit = parseLang(configured);
  if (explicit) return explicit;
  return chooseLang(null, vscodeLanguage);
}

type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function browserStorage(): StorageLike | null {
  const host = globalThis as { localStorage?: StorageLike };
  const storage = host.localStorage;
  if (!storage || typeof storage.getItem !== 'function') return null;
  return storage;
}

export function readStoredLang(): Lang | null {
  const storage = browserStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const parsed = parseLang(raw);
    if (raw != null && raw !== '' && !parsed) storage.removeItem(STORAGE_KEY);
    return parsed;
  } catch {
    return null;
  }
}

export function writeLang(lang: Lang): void {
  if (lang !== 'es' && lang !== 'en') return;
  const storage = browserStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, lang);
  } catch {
    /* private mode or a full quota */
  }
}

function withEdges(original: string, mapped: string): string {
  const lead = original.match(/^\s*/)?.[0] ?? '';
  const trail = original.match(/\s*$/)?.[0] ?? '';
  if (lead.length + trail.length >= original.length) return original;
  return `${lead}${mapped}${trail}`;
}

export function translate(text: string, lang: Lang): string {
  if (lang !== 'en' || !text) return text;
  const trimmed = text.trim();
  const mapped = PHRASES[trimmed];
  if (!mapped) return text;
  return withEdges(text, mapped);
}

/** Apply one full-line pattern. Returns null when the pattern does not match. */
export function applyLineRule(text: string, rule: LineRule, phraseBook: Record<string, string> = PHRASES): string | null {
  const trimmed = text.trim();
  const match = trimmed.match(new RegExp(rule.pattern));
  if (!match) return null;
  const mapped = rule.template.replace(/\$(\d+)/g, (_, group) => {
    const index = Number(group);
    let value = match[index] ?? '';
    if (rule.phraseGroups?.includes(index) && phraseBook[value]) value = phraseBook[value];
    const table = rule.maps?.[String(index)];
    if (table && table[value]) value = table[value];
    return value;
  });
  return withEdges(text, mapped);
}

export function translateLine(line: string, lang: Lang): string {
  if (lang !== 'en' || !line) return line;
  const exact = translate(line, lang);
  if (exact !== line) return exact;
  for (const rule of LINE_RULES) {
    const next = applyLineRule(line, rule);
    if (next != null) return next;
  }
  return line;
}

/** Translate each physical line. Multi-line notes and plots keep their shape. */
export function translateBlock(text: string, lang: Lang): string {
  if (lang !== 'en' || !text) return text;
  return text.split('\n').map(line => translateLine(line, lang)).join('\n');
}
