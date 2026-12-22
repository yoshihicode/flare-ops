/**
 * UI language: the language picked with the in-menu switch if there is one, otherwise Japanese when the
 * browser's first preferred language is Japanese and English for everything else.
 * Fixed for the page's lifetime; switching reloads the page. Text is written in place as tx('日本語', 'English').
 */
export type Lang = 'ja' | 'en';

const LANG_KEY = 'flareops.lang';
const CARRY_KEY = 'flareops.langCarry';

function storedLang(): Lang | null {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return v === 'ja' || v === 'en' ? v : null;
  } catch {
    return null;
  }
}

function detectLang(): Lang {
  try {
    const picked = storedLang();
    if (picked) return picked;
    if (typeof navigator === 'undefined') return 'en';
    const first = navigator.languages?.[0] ?? navigator.language ?? '';
    return first.toLowerCase().startsWith('ja') ? 'ja' : 'en';
  } catch {
    return 'en';
  }
}

export const LANG: Lang = detectLang();
export const isJa = LANG === 'ja';

/** Pick the text for the current language. */
export function tx<T>(ja: T, en: T): T {
  return isJa ? ja : en;
}

if (typeof document !== 'undefined') document.documentElement.lang = LANG;

/**
 * Switch the UI language: remember the choice and reload. `carry` (menu selections) survives the reload
 * and is handed back once by takeLangCarry().
 */
export function switchLang(next: Lang, carry?: unknown): void {
  if (next === LANG) return;
  try {
    localStorage.setItem(LANG_KEY, next);
    if (carry !== undefined) sessionStorage.setItem(CARRY_KEY, JSON.stringify(carry));
  } catch {
    /* storage blocked: the reload still applies nothing, so stay as is */
    return;
  }
  location.reload();
}

/** Menu selections saved by switchLang() before the reload, or null. Returns them only once. */
export function takeLangCarry<T>(): T | null {
  try {
    const raw = sessionStorage.getItem(CARRY_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(CARRY_KEY);
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
