/**
 * Bot protection on the page: when the server has a Turnstile site key, creating or joining a room first
 * needs a session. A Turnstile token (usually issued without any interaction; the widget shows only when
 * Cloudflare wants the player to click) is sent to POST /api/session, which sets a signed cookie.
 * With no site key (local development) every function here is a no-op.
 */

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** Loading the script and an automatic check must each finish within this. */
const CHECK_TIMEOUT_MS = 20_000;
/** Once Cloudflare asks the player to click, give them longer. */
const INTERACTIVE_TIMEOUT_MS = 120_000;
const SESSION_REQUEST_TIMEOUT_MS = 15_000;

/** The check did not finish in time (as opposed to being refused). */
export class BotCheckTimeoutError extends Error {}

/** True while the widget is waiting for the player to click it. */
let interactive = false;
const interactiveListeners = new Set<() => void>();
function setInteractive(v: boolean): void {
  if (interactive === v) return;
  interactive = v;
  for (const fn of interactiveListeners) fn();
}
export const isBotCheckInteractive = (): boolean => interactive;
export function subscribeBotCheck(fn: () => void): () => void {
  interactiveListeners.add(fn);
  return () => interactiveListeners.delete(fn);
}

let siteKey: string | null | undefined; // undefined = not known yet
let sessionExp = 0;
let scriptPromise: Promise<void> | null = null;
let pending: Promise<void> | null = null;

export function setTurnstileSiteKey(key: string | null): void {
  siteKey = key;
}

async function knownSiteKey(): Promise<string | null> {
  if (siteKey !== undefined) return siteKey;
  try {
    const r = await fetch('/api/config');
    siteKey = r.ok ? ((await r.json()).turnstileSiteKey ?? null) : null;
  } catch {
    siteKey = null;
  }
  return siteKey ?? null;
}

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SCRIPT_URL;
      s.async = true;
      const fail = (err: Error) => {
        clearTimeout(timer);
        s.remove();
        scriptPromise = null;
        reject(err);
      };
      const timer = setTimeout(() => fail(new BotCheckTimeoutError('turnstile-script-timeout')), CHECK_TIMEOUT_MS);
      s.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      s.onerror = () => fail(new Error('turnstile-script'));
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

/** A box in the corner for the (normally invisible) widget. */
function widgetHost(): HTMLElement {
  let el = document.getElementById('turnstile-host');
  if (!el) {
    el = document.createElement('div');
    el.id = 'turnstile-host';
    el.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:100;';
    document.body.appendChild(el);
  }
  return el;
}

function getToken(key: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const ts = window.turnstile!;
    const host = widgetHost();
    let id = '';
    let timer: ReturnType<typeof setTimeout>;
    const done = (fn: () => void) => {
      clearTimeout(timer);
      setInteractive(false);
      try {
        ts.remove(id);
      } catch {
        /* already gone */
      }
      fn();
    };
    const timeout = () => done(() => reject(new BotCheckTimeoutError('turnstile-timeout')));
    timer = setTimeout(timeout, CHECK_TIMEOUT_MS);
    id = ts.render(host, {
      sitekey: key,
      appearance: 'interaction-only',
      action: 'room',
      callback: (token: string) => done(() => resolve(token)),
      'error-callback': () => done(() => reject(new Error('turnstile'))),
      'expired-callback': () => done(() => reject(new Error('turnstile-expired'))),
      'unsupported-callback': () => done(() => reject(new Error('turnstile-unsupported'))),
      'timeout-callback': timeout,
      'before-interactive-callback': () => {
        clearTimeout(timer);
        timer = setTimeout(timeout, INTERACTIVE_TIMEOUT_MS);
        setInteractive(true);
      },
      'after-interactive-callback': () => {
        clearTimeout(timer);
        timer = setTimeout(timeout, CHECK_TIMEOUT_MS);
        setInteractive(false);
      },
    });
  });
}

/**
 * Make sure there is a valid session before a room action. `force` ignores the remembered expiry
 * (the server said the session was missing or expired).
 */
export async function ensureSession(force = false): Promise<void> {
  const key = await knownSiteKey();
  if (!key) return;
  if (!force && sessionExp - Date.now() > 60_000) return;
  if (pending) return pending;
  pending = (async () => {
    await loadScript();
    const token = await getToken(key);
    const r = await fetch('/api/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
      credentials: 'same-origin',
      signal: AbortSignal.timeout(SESSION_REQUEST_TIMEOUT_MS),
    }).catch((err: unknown) => {
      throw err instanceof DOMException && err.name === 'TimeoutError' ? new BotCheckTimeoutError('session-timeout') : err;
    });
    if (!r.ok) throw new Error(r.status === 403 ? 'bot-check-failed' : `session ${r.status}`);
    const out = (await r.json()) as { exp: number | null };
    sessionExp = out.exp ?? Date.now() + 3_600_000;
  })().finally(() => {
    pending = null;
  });
  return pending;
}

export function forgetSession(): void {
  sessionExp = 0;
}
