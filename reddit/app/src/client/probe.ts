// The probe: prints what the Reddit web view actually gives the page, live, so a screenshot of
// it on a phone answers "does expanded mode rotate to landscape and is it full screen?".
import { exitExpandedMode, getWebViewMode } from '@devvit/web/client';

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
};

type FullscreenDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => void;
};

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

const facts = el<HTMLPreElement>('facts');
const logEl = el<HTMLPreElement>('log');
const verdict = el<HTMLHeadingElement>('verdict');
const started = performance.now();
const lines: string[] = [];
let resizes = 0;
let orientationChanges = 0;

function log(message: string): void {
  const t = ((performance.now() - started) / 1000).toFixed(1);
  lines.unshift(`${t}s ${message}`);
  lines.length = Math.min(lines.length, 14);
  logEl.textContent = lines.join('\n');
  console.info(`[probe] ${message}`);
}

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

function attempt(read: () => unknown): string {
  try {
    return String(read());
  } catch (error) {
    return `threw ${describe(error)}`;
  }
}

function media(query: string): string {
  return matchMedia(query).matches ? 'yes' : 'no';
}

function safeInsets(): string {
  const style = getComputedStyle(document.documentElement);
  return ['--sat', '--sar', '--sab', '--sal'].map((name) => style.getPropertyValue(name).trim() || '?').join(' ');
}

function render(): void {
  const doc = document as FullscreenDoc;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const landscape = w > h;
  const vv = window.visualViewport;
  const inFullscreen = Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);

  verdict.textContent = `${landscape ? 'LANDSCAPE' : 'PORTRAIT'}  ${w} x ${h}`;
  verdict.className = landscape ? 'landscape' : 'portrait';

  facts.textContent = [
    `web view mode      ${attempt(() => getWebViewMode())}`,
    `inner              ${w} x ${h}`,
    `visualViewport     ${vv ? `${Math.round(vv.width)} x ${Math.round(vv.height)} @${vv.scale}` : 'none'}`,
    `screen             ${screen.width} x ${screen.height}  avail ${screen.availWidth} x ${screen.availHeight}`,
    `covers screen      ${Math.round((100 * w * h) / (screen.width * screen.height))}%`,
    `dpr                ${window.devicePixelRatio}`,
    `orientation        ${attempt(() => `${screen.orientation.type} ${screen.orientation.angle}deg`)}`,
    `window.orientation ${attempt(() => (window as unknown as { orientation?: unknown }).orientation)}`,
    `css orientation    ${media('(orientation: landscape)') === 'yes' ? 'landscape' : 'portrait'}`,
    `safe area t r b l  ${safeInsets()}`,
    `fullscreenEnabled  ${String(doc.fullscreenEnabled)}  webkit ${String(doc.webkitFullscreenEnabled)}`,
    `in fullscreen      ${inFullscreen}`,
    `orientation.lock   ${typeof (screen.orientation as LockableOrientation | undefined)?.lock}`,
    `pointer coarse     ${media('(pointer: coarse)')}`,
    `display-mode       ${['fullscreen', 'standalone', 'minimal-ui', 'browser'].filter((m) => media(`(display-mode: ${m})`) === 'yes').join(',') || 'none'}`,
    `in iframe          ${window.self !== window.top}`,
    `resizes            ${resizes}   orientation changes ${orientationChanges}`,
    `ua                 ${navigator.userAgent}`,
  ].join('\n');
}

async function goFullscreen(): Promise<boolean> {
  const root = document.documentElement as FullscreenEl;
  try {
    if (root.requestFullscreen) {
      await root.requestFullscreen({ navigationUI: 'hide' });
    } else if (root.webkitRequestFullscreen) {
      root.webkitRequestFullscreen();
    } else {
      log('fullscreen: no requestFullscreen on this web view');
      return false;
    }
    log('fullscreen: OK');
    return true;
  } catch (error) {
    log(`fullscreen: FAILED ${describe(error)}`);
    return false;
  }
}

async function lockLandscape(): Promise<void> {
  const orientation = screen.orientation as LockableOrientation | undefined;
  if (!orientation?.lock) {
    log('lock: no screen.orientation.lock on this web view');
    return;
  }
  try {
    await orientation.lock('landscape');
    log('lock: OK');
  } catch (error) {
    log(`lock: FAILED ${describe(error)}`);
  }
}

el('btn-fullscreen').addEventListener('click', () => void goFullscreen().then(render));
el('btn-lock').addEventListener('click', () => void lockLandscape().then(render));
el('btn-both').addEventListener('click', () => {
  void goFullscreen()
    .then(() => lockLandscape())
    .then(render);
});
el('btn-exit-fs').addEventListener('click', () => {
  document
    .exitFullscreen()
    .then(() => log('exit fullscreen: OK'))
    .catch((error: unknown) => log(`exit fullscreen: FAILED ${describe(error)}`))
    .finally(render);
});
el('btn-rotate').addEventListener('click', () => {
  const on = document.documentElement.classList.toggle('rotated');
  log(`css rotate: ${on ? 'on' : 'off'}`);
});
el('btn-close').addEventListener('click', (event) => {
  try {
    exitExpandedMode(event);
    log('exitExpandedMode: sent');
  } catch (error) {
    log(`exitExpandedMode: FAILED ${describe(error)}`);
  }
});

window.addEventListener('resize', () => {
  resizes += 1;
  log(`resize -> ${window.innerWidth} x ${window.innerHeight}`);
  render();
});
window.addEventListener('orientationchange', () => {
  orientationChanges += 1;
  log('orientationchange event');
  render();
});
screen.orientation?.addEventListener?.('change', () => {
  log(`screen.orientation change -> ${screen.orientation.type}`);
  render();
});
document.addEventListener('fullscreenchange', () => {
  log(`fullscreenchange -> ${document.fullscreenElement ? 'in' : 'out'}`);
  render();
});
window.visualViewport?.addEventListener('resize', render);

log('probe loaded');
render();
