// The Report bug dialog: the player's words, exactly what will be sent (screenshot and log they
// can untick, the metadata), an optional email, and "Follow <game> for news" only when the game
// has an approved public page (Decision 5). Built with DOM calls only: nothing a player or the
// log contains is ever parsed as HTML. Skinnable with CSS variables (`--weld-fb-*`).
import { MESSAGES, TEXT_MAX, TITLE_MAX, CONTACT_MAX, WELD_PRIVACY_URL, type ReportMetadata } from './types';
import type { Draft, Outcome } from './client';

export interface DialogInput {
  gameName: string;
  dev: boolean;
  publicPage: boolean;
  screenshot: Uint8Array | null;
  log: string;
  metadata: ReportMetadata;
  /** Remembered consent (per install). */
  consent: { screenshot: boolean; log: boolean };
  title?: string;
  text?: string;
  skin: Record<string, string>;
  /** The game's own privacy notice (https), linked beside Weld's page for players. */
  privacyUrl?: string;
}

/** An https URL without credentials, or null: only these become links. */
export function safePrivacyUrl(u: string | undefined | null): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && !url.username && !url.password && u.length <= 512 ? url.href : null;
  } catch {
    return null;
  }
}

export interface DialogHooks {
  submit(d: Draft): Promise<Outcome>;
  /** Try a queued report again now (Retry when the spam check couldn't be reached); `null`
   * when it's no longer queued. */
  retry?(reportId: string): Promise<Outcome | null>;
  rememberConsent(c: { screenshot: boolean; log: boolean }): void;
  closed(): void;
}

const STYLE_ID = 'weld-fb-style';
const CSS = `
.weld-fb-backdrop{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:var(--weld-fb-backdrop,rgba(0,0,0,.55));font:var(--weld-fb-font,14px/1.4 system-ui,sans-serif)}
.weld-fb-dialog{box-sizing:border-box;width:min(520px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;background:var(--weld-fb-bg,#16181d);color:var(--weld-fb-fg,#eceff4);border:1px solid var(--weld-fb-border,#2e333d);border-radius:var(--weld-fb-radius,10px);padding:20px}
.weld-fb-dialog h2{margin:0 0 12px;font-size:1.2em}
.weld-fb-dialog label{display:block;margin:10px 0 4px;font-weight:600}
.weld-fb-dialog input[type=text],.weld-fb-dialog input[type=email],.weld-fb-dialog textarea{box-sizing:border-box;width:100%;padding:8px;background:var(--weld-fb-input-bg,#0e1014);color:inherit;border:1px solid var(--weld-fb-border,#2e333d);border-radius:6px;font:inherit}
.weld-fb-dialog textarea{min-height:110px;resize:vertical}
.weld-fb-dialog fieldset{border:1px solid var(--weld-fb-border,#2e333d);border-radius:6px;margin:12px 0;padding:8px 12px}
.weld-fb-dialog .weld-fb-check{display:flex;gap:8px;align-items:flex-start;margin:6px 0;font-weight:400}
.weld-fb-dialog .weld-fb-thumb{max-width:160px;max-height:90px;border-radius:4px;display:block;margin:4px 0 0 24px}
.weld-fb-dialog pre{max-height:160px;overflow:auto;white-space:pre-wrap;word-break:break-all;font-size:11px;background:var(--weld-fb-input-bg,#0e1014);padding:6px;border-radius:4px}
.weld-fb-dialog dl{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;margin:6px 0;font-size:12px}
.weld-fb-dialog dt{opacity:.7}.weld-fb-dialog dd{margin:0;word-break:break-word}
.weld-fb-dialog .weld-fb-note{font-size:12px;opacity:.75;margin:4px 0}
.weld-fb-dialog .weld-fb-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}
.weld-fb-dialog button{padding:8px 14px;border-radius:6px;border:1px solid var(--weld-fb-border,#2e333d);background:transparent;color:inherit;font:inherit;cursor:pointer}
.weld-fb-dialog button.weld-fb-primary{background:var(--weld-fb-accent,#4f8cff);border-color:var(--weld-fb-accent,#4f8cff);color:var(--weld-fb-accent-fg,#fff)}
.weld-fb-dialog button:disabled{opacity:.5;cursor:default}
.weld-fb-dialog :focus-visible{outline:2px solid var(--weld-fb-accent,#4f8cff);outline-offset:2px}
.weld-fb-dialog .weld-fb-status{margin-top:10px;min-height:1.2em}
.weld-fb-dialog .weld-fb-privacy a{color:inherit;text-underline-offset:2px}
.weld-fb-dialog .weld-fb-error{color:var(--weld-fb-error,#ff7b7b)}
.weld-fb-turnstile{border:0;width:300px;height:70px;display:block;margin:8px auto 0}
`;

type El<K extends keyof HTMLElementTagNameMap> = HTMLElementTagNameMap[K];

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  props: Partial<Record<string, string>> = {},
  ...children: (Node | string)[]
): El<K> {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined) e.setAttribute(k, v);
  for (const c of children) e.append(c);
  return e;
}

const META_LABELS: Record<string, string> = {
  os: 'OS',
  os_version: 'OS version',
  device: 'Device',
  gpu: 'GPU',
  driver: 'Driver',
  url: 'Page',
  engine_version: 'Engine',
  config: 'Build',
  locale: 'Language',
};

let seq = 0;

/** Show the dialog. Returns its root and a close function. */
export function showDialog(doc: Document, input: DialogInput, hooks: DialogHooks): { root: HTMLElement; close(): void } {
  if (!doc.getElementById(STYLE_ID)) {
    const st = el(doc, 'style', { id: STYLE_ID });
    st.textContent = CSS;
    doc.head.append(st);
  }
  const n = ++seq;
  const id = (s: string) => `weld-fb-${s}-${n}`;
  const previous = doc.activeElement as HTMLElement | null;

  const backdrop = el(doc, 'div', { class: 'weld-fb-backdrop' });
  for (const [k, v] of Object.entries(input.skin)) backdrop.style.setProperty(k, v);
  const dialog = el(doc, 'div', {
    class: 'weld-fb-dialog',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': id('h'),
  });
  backdrop.append(dialog);

  const heading = el(doc, 'h2', { id: id('h') }, 'Report a bug');
  const form = el(doc, 'form', { novalidate: '' });
  dialog.append(heading, form);
  if (input.dev)
    form.append(el(doc, 'p', { class: 'weld-fb-note' }, 'Dev build: this report goes to Weld on this computer.'));

  const title = el(doc, 'input', { id: id('title'), type: 'text', maxlength: String(TITLE_MAX), autocomplete: 'off' });
  title.value = input.title ?? '';
  const text = el(doc, 'textarea', {
    id: id('text'),
    maxlength: String(TEXT_MAX),
    required: '',
    'aria-required': 'true',
    'aria-describedby': id('text-err'),
  });
  text.value = input.text ?? '';
  const textErr = el(doc, 'p', { id: id('text-err'), class: 'weld-fb-note weld-fb-error', 'aria-live': 'polite' });
  form.append(
    el(doc, 'label', { for: id('title') }, 'Title (optional)'),
    title,
    el(doc, 'label', { for: id('text') }, 'What happened?'),
    text,
    textErr,
  );

  // What will be sent.
  const consent = el(doc, 'fieldset');
  consent.append(el(doc, 'legend', {}, 'What will be sent'));
  consent.append(
    el(doc, 'p', { class: 'weld-fb-note' }, "Your text, the game's version and your platform are always sent."),
  );
  let shotBox: HTMLInputElement | null = null;
  let thumbUrl: string | null = null;
  if (input.screenshot) {
    shotBox = el(doc, 'input', { type: 'checkbox', id: id('shot') });
    shotBox.checked = input.consent.screenshot;
    const row = el(doc, 'label', { class: 'weld-fb-check', for: id('shot') }, shotBox, 'Screenshot');
    consent.append(row);
    try {
      thumbUrl = URL.createObjectURL(new Blob([input.screenshot as BlobPart], { type: 'image/jpeg' }));
      consent.append(el(doc, 'img', { class: 'weld-fb-thumb', src: thumbUrl, alt: 'The screenshot that will be sent' }));
    } catch {
      /* no thumbnail */
    }
  }
  let logBox: HTMLInputElement | null = null;
  if (input.log) {
    logBox = el(doc, 'input', { type: 'checkbox', id: id('log') });
    logBox.checked = input.consent.log;
    consent.append(el(doc, 'label', { class: 'weld-fb-check', for: id('log') }, logBox, 'Game log (personal details removed)'));
    const pre = el(doc, 'pre');
    pre.textContent = input.log;
    consent.append(el(doc, 'details', {}, el(doc, 'summary', {}, 'Show the log'), pre));
  }
  const meta = Object.entries(input.metadata).filter(([k, v]) => k !== 'custom' && typeof v === 'string');
  const custom = Object.entries(input.metadata.custom ?? {});
  if (meta.length || custom.length) {
    const dl = el(doc, 'dl', { 'aria-label': 'Details about your device and the game' });
    for (const [k, v] of [...meta, ...custom]) dl.append(el(doc, 'dt', {}, META_LABELS[k] ?? k), el(doc, 'dd', {}, String(v)));
    consent.append(dl);
  }
  form.append(consent);

  // Contact (stamped builds only: dev builds come from the team).
  let email: HTMLInputElement | null = null;
  let follow: HTMLInputElement | null = null;
  if (!input.dev) {
    email = el(doc, 'input', {
      id: id('email'),
      type: 'email',
      maxlength: String(CONTACT_MAX),
      autocomplete: 'email',
      'aria-describedby': id('email-note'),
    });
    form.append(
      el(doc, 'label', { for: id('email') }, 'Tell me when this is fixed (optional email)'),
      email,
      el(
        doc,
        'p',
        { id: id('email-note'), class: 'weld-fb-note' },
        "We'll email you once to confirm, and once when it's fixed. The team never sees your address.",
      ),
    );
    if (input.publicPage) {
      follow = el(doc, 'input', { type: 'checkbox', id: id('follow'), disabled: '' });
      form.append(el(doc, 'label', { class: 'weld-fb-check', for: id('follow') }, follow, `Follow ${input.gameName} for news`));
      email.addEventListener('input', () => {
        follow!.disabled = !email!.value.trim();
        if (follow!.disabled) follow!.checked = false;
      });
    }
  }

  // Privacy: Weld's page for players always, the game's own notice when it has one.
  const link = (href: string, label: string) =>
    el(doc, 'a', { href, target: '_blank', rel: 'noopener noreferrer' }, label);
  const privacy = el(doc, 'p', { class: 'weld-fb-note weld-fb-privacy' }, 'How reports are handled: ', link(WELD_PRIVACY_URL, 'privacy'));
  const own = safePrivacyUrl(input.privacyUrl);
  if (own) privacy.append(' · ', link(own, `${input.gameName}'s privacy notice`));
  form.append(privacy);

  const status = el(doc, 'div', { class: 'weld-fb-status', role: 'status', 'aria-live': 'polite' });
  const cancel = el(doc, 'button', { type: 'button' }, 'Cancel');
  const send = el(doc, 'button', { type: 'submit', class: 'weld-fb-primary' }, 'Send');
  const actions = el(doc, 'div', { class: 'weld-fb-actions' }, cancel, send);
  form.append(status, actions);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    doc.removeEventListener('keydown', onKey, true);
    backdrop.remove();
    if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    previous?.focus?.();
    hooks.closed();
  };

  const focusables = () =>
    [...dialog.querySelectorAll<HTMLElement>('input,textarea,button,summary,select,a[href],iframe')].filter(
      (e) => !(e as HTMLInputElement).disabled && e.offsetParent !== null,
    );
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      const f = focusables();
      if (!f.length) return;
      const first = f[0]!;
      const last = f[f.length - 1]!;
      if (e.shiftKey && doc.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && doc.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    // Keys typed in the dialog never reach the game.
    e.stopPropagation();
  };
  doc.addEventListener('keydown', onKey, true);
  cancel.addEventListener('click', close);
  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop) close();
  });

  const say = (msg: string, error = false) => {
    status.textContent = msg;
    status.classList.toggle('weld-fb-error', error);
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!text.value.trim()) {
      textErr.textContent = 'Please say what happened.';
      text.setAttribute('aria-invalid', 'true');
      text.focus();
      return;
    }
    textErr.textContent = '';
    text.removeAttribute('aria-invalid');
    const choice = { screenshot: shotBox?.checked ?? input.consent.screenshot, log: logBox?.checked ?? input.consent.log };
    hooks.rememberConsent(choice);
    send.disabled = true;
    send.textContent = 'Sending…';
    say('');
    let r: Outcome;
    try {
      r = await hooks.submit({
        title: title.value,
        text: text.value,
        email: email?.value,
        follow: follow?.checked ?? false,
        screenshot: input.screenshot,
        includeScreenshot: !!shotBox?.checked,
        log: input.log,
        includeLog: !!logBox?.checked,
        metadata: input.metadata,
      });
    } catch (err) {
      say(`${MESSAGES.dropped} ${err instanceof Error ? err.message : ''}`.trim(), true);
      send.disabled = false;
      send.textContent = 'Send';
      return;
    }
    for (const x of [title, text, email, follow, shotBox, logBox]) if (x) x.disabled = true;
    send.remove();
    cancel.textContent = 'Close';
    showOutcome(r);
    cancel.focus();
  });

  let retry: HTMLButtonElement | null = null;
  const showOutcome = (r: Outcome) => {
    retry?.remove();
    retry = null;
    switch (r.status) {
      case 'sent':
        say(MESSAGES.sent);
        break;
      case 'dev_sent':
        say(MESSAGES.devSent);
        break;
      case 'queued': {
        if (r.code !== 'turnstile_required' || !hooks.retry) {
          say(r.code === 'turnstile_required' ? MESSAGES.checkUnreachable : MESSAGES.queued, r.code === 'turnstile_required');
          break;
        }
        // The spam check didn't load or answer (#984): the report is in the queue. Say so
        // plainly and offer Retry beside Close.
        say(MESSAGES.checkUnreachable, true);
        const again = el(doc, 'button', { type: 'button', class: 'weld-fb-primary' }, 'Retry');
        again.addEventListener('click', async () => {
          again.disabled = true;
          again.textContent = 'Retrying…';
          say('');
          let next: Outcome | null;
          try {
            next = await hooks.retry!(r.report_id);
          } catch {
            next = r;
          }
          if (closed) return;
          if (next) showOutcome(next);
          else {
            again.remove();
            retry = null;
            say(MESSAGES.queued);
          }
          cancel.focus();
        });
        retry = again;
        actions.append(again);
        break;
      }
      case 'revoked':
        say(MESSAGES.revoked, true);
        break;
      case 'dropped':
        say(`${MESSAGES.dropped}${r.message ? ` ${r.message}` : ''}`, true);
        break;
      case 'no_node': {
        say(MESSAGES.noNode, true);
        const save = el(doc, 'button', { type: 'button' }, 'Save report to a file');
        save.addEventListener('click', () => {
          const a = el(doc, 'a', { download: `weld-feedback-${r.report_id}.json` });
          const url = URL.createObjectURL(new Blob([r.file], { type: 'application/json' }));
          a.href = url;
          doc.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
        actions.prepend(save);
        break;
      }
    }
  };

  doc.body.append(backdrop);
  text.focus();
  return { root: backdrop, close };
}
