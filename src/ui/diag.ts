/**
 * The diagnostics page: the start menu's "diagnostics" button opens a text report of what this
 * device and browser tell the page (screen, safe areas, orientation, how it was opened, the layout
 * that resulted, graphics) with a copy button, so a player can paste it into a bug report.
 * Its `hard refresh` button loads the newest build past every cache (`hardRefresh`).
 * No player data: nothing here identifies a person beyond the browser's user agent string.
 */
import { soundDiag } from '../game/audio/backend';
import { installMic, micFacts, micLog } from './mic';
import { islandLog } from './mobile';
import { installVoiceProbe, voiceLog } from './voice-probe';

const px = (v: number): string => `${Math.round(v * 10) / 10}`;

function rect(doc: Document, sel: string): string {
  const el = doc.querySelector<HTMLElement>(sel);
  if (!el) return 'missing';
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return `x ${px(r.left)} y ${px(r.top)} w ${px(r.width)} h ${px(r.height)}, padding ${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}${el.hidden ? ' (hidden)' : ''}`;
}

/** Lengths the browser resolves for CSS values a script cannot read directly (safe areas, viewport units). */
function measure(doc: Document, values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const probe = doc.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;height:0;visibility:hidden;pointer-events:none';
  doc.documentElement.appendChild(probe);
  for (const [name, value] of Object.entries(values)) {
    probe.style.width = '';
    probe.style.width = value;
    out[name] = probe.style.width ? `${px(probe.getBoundingClientRect().width)}px` : 'unsupported';
  }
  probe.remove();
  return out;
}

function graphics(doc: Document): string[] {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2');
    if (!gl) return ['webgl2: not available'];
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const lines = [
      `webgl2: ${String(gl.getParameter(gl.VERSION))}`,
      `renderer: ${String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))}`,
      `max texture: ${String(gl.getParameter(gl.MAX_TEXTURE_SIZE))}`,
    ];
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return lines;
  } catch (e) {
    return [`webgl2: error ${String(e)}`];
  }
}

/** `version`: what the host has installed (src/ui/host.ts `version`; Reddit: the app's, `0.0.100`), a line under the build's name when there is one. */
export function diagnostics(doc: Document, win: Window = window, version: string | null = null): string {
  const nav = win.navigator as Navigator & { standalone?: boolean; deviceMemory?: number };
  const scr = win.screen;
  const mq = (q: string): boolean => win.matchMedia(q).matches;
  const which = (feature: string, values: string[]): string => values.filter((v) => mq(`(${feature}: ${v})`)).join(' + ') || 'none';
  const meta = (name: string): string => doc.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? 'missing';
  const m = measure(doc, {
    top: 'env(safe-area-inset-top, 0px)',
    right: 'env(safe-area-inset-right, 0px)',
    bottom: 'env(safe-area-inset-bottom, 0px)',
    left: 'env(safe-area-inset-left, 0px)',
    vw: '100vw',
    vh: '100vh',
    dvh: '100dvh',
    svh: '100svh',
    lvh: '100lvh',
  });
  const root = doc.documentElement;
  const vv = win.visualViewport;
  const bundle = /bundle\/(index-[\w-]+)\.js/.exec(doc.querySelector<HTMLScriptElement>('script[src*="bundle/index-"]')?.src ?? '')?.[1] ?? 'dev server';
  let storage = 'ok';
  try {
    win.localStorage.getItem('odhd.diag');
  } catch {
    storage = 'blocked';
  }
  const legacy = (win as unknown as { orientation?: unknown }).orientation;
  return [
    'ODHD diagnostics',
    `time: ${new Date().toISOString()} (page open ${(performance.now() / 1000).toFixed(1)}s)`,
    `build: ${bundle}`,
    ...(version ? [`version: ${version}`] : []),
    `url: ${win.location.pathname}${win.location.search}`,
    '',
    '-- device and browser',
    `user agent: ${nav.userAgent}`,
    `platform: ${nav.platform}, touch points: ${nav.maxTouchPoints}, cores: ${nav.hardwareConcurrency ?? '?'}, memory: ${nav.deviceMemory ?? '?'} GB`,
    `pointer: ${which('pointer', ['coarse', 'fine', 'none'])}, hover: ${which('hover', ['hover', 'none'])}`,
    `local storage: ${storage}`,
    '',
    '-- how it was opened',
    `navigator.standalone: ${String(nav.standalone)}`,
    `display-mode: ${which('display-mode', ['fullscreen', 'standalone', 'minimal-ui', 'browser'])}`,
    `full screen element: ${doc.fullscreenElement ? doc.fullscreenElement.tagName.toLowerCase() : 'none'}, full screen allowed: ${String(doc.fullscreenEnabled)}`,
    `viewport meta: ${meta('viewport')}`,
    `status bar style: ${meta('apple-mobile-web-app-status-bar-style')}`,
    `manifest: ${doc.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.getAttribute('href') ?? 'missing'}`,
    '',
    '-- orientation',
    `window.orientation: ${String(legacy)}`,
    `screen.orientation: ${scr.orientation ? `${scr.orientation.angle} ${scr.orientation.type}` : 'missing'}`,
    `media orientation: ${which('orientation', ['landscape', 'portrait'])}`,
    '',
    '-- sizes (CSS px)',
    `window inner: ${win.innerWidth}x${win.innerHeight}, outer: ${win.outerWidth}x${win.outerHeight}`,
    `document: ${root.clientWidth}x${root.clientHeight}`,
    `visual viewport: ${vv ? `${px(vv.width)}x${px(vv.height)} offset ${px(vv.offsetLeft)},${px(vv.offsetTop)} scale ${px(vv.scale)}` : 'missing'}`,
    `screen: ${scr.width}x${scr.height}, available: ${scr.availWidth}x${scr.availHeight}, pixel ratio: ${win.devicePixelRatio}`,
    `100vw: ${m.vw}, 100vh: ${m.vh}, 100dvh: ${m.dvh}, 100svh: ${m.svh}, 100lvh: ${m.lvh}`,
    '',
    '-- safe areas and the island',
    `safe area insets: top ${m.top}, right ${m.right}, bottom ${m.bottom}, left ${m.left}`,
    `html classes: ${root.className || 'none'}`,
    `island fallback: ${root.style.getPropertyValue('--island-fallback') || 'not set'}`,
    `button zoom: ${root.style.getPropertyValue('--ui-zoom') || 'not set'}`,
    `body classes: ${doc.body.className || 'none'}, mode: ${doc.body.dataset.mode ?? '-'}`,
    '',
    '-- layout',
    `#app: ${rect(doc, '#app')}`,
    `#stage: ${rect(doc, '#stage')}`,
    `canvas: ${rect(doc, '#game')}`,
    `#side: ${rect(doc, '#side')}`,
    `#controls: ${rect(doc, '#controls')}`,
    `#center-stack: ${rect(doc, '#center-stack')}`,
    `#start-menu: ${rect(doc, '#start-menu')}`,
    '',
    '-- island log (each time the side was worked out)',
    ...(islandLog.length ? islandLog : ['empty']),
    '',
    '-- sound',
    ...soundDiag.report(),
    '',
    '-- graphics',
    ...graphics(doc),
    '',
    '-- microphone (src/ui/mic.ts)',
    ...micFacts(win, doc),
    ...(micLog.length ? micLog : ['not tested: press `test microphone`']),
    '',
    '-- recogniser (src/ui/voice-probe.ts)',
    ...(voiceLog.length ? voiceLog : ['not tested: press `test recogniser`']),
  ].join('\n');
}

/** This page's address with a `v` no cache has seen (the site's host keeps `index.html` for about ten minutes; a new query string gets past that). */
export function freshUrl(href: string, now: number): string {
  const u = new URL(href);
  u.searchParams.set('v', now.toString(36));
  return u.pathname + u.search + u.hash;
}

/**
 * Load the newest build: drop what the browser kept of the page (cache storage and service
 * workers, if a later version ever adds them), fetch `index.html` past the HTTP cache, then open
 * it under a new address. The bundles are named by their content, so a new page brings new code.
 */
export async function hardRefresh(win: Window = window): Promise<void> {
  const url = freshUrl(win.location.href, Date.now());
  try {
    const regs = (await win.navigator.serviceWorker?.getRegistrations?.()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
    if ('caches' in win) await Promise.all((await win.caches.keys()).map((k) => win.caches.delete(k)));
    await win.fetch(url, { cache: 'reload' });
  } catch {
    // offline, or the browser refuses: the new address below still asks the network first
  }
  console.info('[ui] hard refresh');
  win.location.replace(url);
}

/**
 * Copy a text box's text: the browser's own copy command first (it runs inside the tap; iPhones need the text box
 * editable for it to select anything), then the clipboard API. Resolves to whether either took it.
 */
export function copyBox(out: HTMLTextAreaElement, doc: Document, win: Window = window): Promise<boolean> {
  out.readOnly = false;
  out.focus();
  out.select();
  out.setSelectionRange(0, out.value.length);
  let ok: boolean;
  try {
    ok = doc.execCommand('copy');
  } catch {
    ok = false;
  }
  out.readOnly = true;
  out.blur();
  if (ok) return Promise.resolve(true);
  if (win.navigator.clipboard?.writeText) return win.navigator.clipboard.writeText(out.value).then(() => true, () => false);
  return Promise.resolve(false);
}

/**
 * Show the diagnostics button only to a player the host says may see it (src/ui/host.ts `mayDiagnose`): hidden while
 * the host is asked, and for good when the answer is no or the asking fails. Resolves to the answer. The website's
 * host answers yes at once. This hides the menu and is not security.
 */
export async function gateDiag(btn: { hidden: boolean | string } | null, ask: () => Promise<boolean>): Promise<boolean> {
  if (btn) btn.hidden = true;
  let ok: boolean;
  try {
    ok = (await ask()) === true;
  } catch {
    ok = false;
  }
  if (btn) btn.hidden = !ok;
  return ok;
}

/** `askVersion`: the host's `version`, asked the first time the popup is opened; the report is written again when it answers. */
export function installDiag(doc: Document, win: Window = window, askVersion: () => Promise<string | null> = () => Promise.resolve(null)): void {
  const btn = doc.getElementById('diag-btn');
  const pop = doc.getElementById('diag-pop');
  const out = pop?.querySelector<HTMLTextAreaElement>('textarea');
  const copy = pop?.querySelector<HTMLButtonElement>('#diag-copy');
  const refresh = pop?.querySelector<HTMLButtonElement>('#diag-refresh');
  const close = pop?.querySelector<HTMLButtonElement>('#diag-close');
  if (!btn || !pop || !out || !copy || !refresh || !close) return;

  let version: string | null = null;
  let asked = false;
  const fill = () => {
    pop.hidden = true; // measure the page as the player sees it, not with this on top
    out.value = diagnostics(doc, win, version);
    pop.hidden = false;
    if (asked) return;
    asked = true;
    void askVersion()
      .catch(() => null)
      .then((v) => {
        if (typeof v !== 'string' || v === '') return;
        version = v;
        if (!pop.hidden) fill();
      });
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    fill();
  });
  refresh.addEventListener('click', fill);
  installMic(doc, win, fill);
  installVoiceProbe(doc, win, fill);
  const update = pop.querySelector<HTMLButtonElement>('#diag-update');
  update?.addEventListener('click', () => {
    update.disabled = true;
    update.textContent = 'loading…';
    void hardRefresh(win);
  });
  close.addEventListener('click', () => {
    pop.hidden = true;
  });
  copy.addEventListener('click', () => {
    const done = (ok: boolean) => {
      copy.textContent = ok ? 'copied' : 'select the text and copy it';
      setTimeout(() => (copy.textContent = 'copy'), 2500);
    };
    void copyBox(out, doc, win).then(done);
  });
}
