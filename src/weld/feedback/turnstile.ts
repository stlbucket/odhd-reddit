// Turnstile for web builds (contract §5.3): the relay's `/challenge` page runs Turnstile on
// weldhq.dev in an iframe and posts the token back with postMessage. Only a message from that
// iframe, from the intake URL's origin, with the expected shape, counts.
//
// The frame stays invisible until the page says it loaded (`…-ready`, or a token), so a frame
// the browser refuses (frame-ancestors, offline, blocked) never shows as a broken page (#984).
// No word within `loadTimeoutMs`, a frame that fails to load, or a widget error (`…-failed`)
// gives up at once: the report waits in the queue and the dialog says so.

export const TURNSTILE_MESSAGE = 'weld-feedback:turnstile';
/** The challenge page loaded (its script ran): show the frame, wait for the token. */
export const TURNSTILE_READY = 'weld-feedback:turnstile-ready';
/** The widget couldn't run (Turnstile's error callback). */
export const TURNSTILE_FAILED = 'weld-feedback:turnstile-failed';
/** How long the challenge page has to say it loaded. */
export const TURNSTILE_LOAD_TIMEOUT_MS = 6_000;

export interface TurnstileOptions {
  doc?: Document;
  win?: Window;
  /** Where the iframe goes (the dialog, so the player can answer an interactive challenge). */
  mount?: HTMLElement;
  /** The whole try, including an interactive challenge the player answers. */
  timeoutMs?: number;
  /** How long the page has to load (to post `…-ready` or a token). */
  loadTimeoutMs?: number;
}

/** The challenge page's URL. */
export function challengeUrl(intakeUrl: string, game: string, build: string): string {
  const u = new URL(`${intakeUrl.replace(/\/+$/, '')}/challenge`);
  u.searchParams.set('game', game);
  u.searchParams.set('build', build);
  return u.toString();
}

/** Solve the challenge; `null` when the page didn't load, the widget failed or time ran out. */
export function solveTurnstile(
  intakeUrl: string,
  game: string,
  build: string,
  o: TurnstileOptions = {},
): Promise<string | null> {
  const doc = o.doc ?? document;
  const win = o.win ?? window;
  const origin = new URL(intakeUrl).origin;
  return new Promise((resolve) => {
    const frame = doc.createElement('iframe');
    frame.title = 'Spam check';
    frame.className = 'weld-fb-turnstile';
    frame.src = challengeUrl(intakeUrl, game, build);
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
    // Invisible (but running: an invisible challenge still solves) until the page says it loaded.
    frame.style.visibility = 'hidden';
    frame.style.height = '0';
    let done = false;
    const finish = (t: string | null) => {
      if (done) return;
      done = true;
      win.removeEventListener('message', onMessage);
      clearTimeout(timer);
      clearTimeout(loadTimer);
      frame.remove();
      resolve(t);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.contentWindow) return;
      const d = e.data as { type?: unknown; token?: unknown } | null;
      if (!d) return;
      if (d.type === TURNSTILE_MESSAGE && typeof d.token === 'string' && d.token.length > 0 && d.token.length < 4096)
        finish(d.token);
      else if (d.type === TURNSTILE_READY) {
        clearTimeout(loadTimer);
        frame.style.visibility = '';
        frame.style.height = '';
      } else if (d.type === TURNSTILE_FAILED) finish(null);
    };
    win.addEventListener('message', onMessage);
    frame.addEventListener('error', () => finish(null));
    const timer = setTimeout(() => finish(null), o.timeoutMs ?? 120_000);
    const loadTimer = setTimeout(() => finish(null), o.loadTimeoutMs ?? TURNSTILE_LOAD_TIMEOUT_MS);
    (o.mount ?? doc.body).appendChild(frame);
  });
}
