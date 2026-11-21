/**
 * The start menu's "add to home screen" line, on phones only: the game is an installable web app
 * (public/manifest.webmanifest), and opened from the home screen it fills the whole screen.
 * Chrome on Android hands the page an install prompt to show; Safari on iPhone has none, so there
 * the button says where the menu item is. Hidden once installed, or after "not now".
 */
const DISMISSED = 'odhd.install.dismissed';

interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function installPrompt(doc: Document, win: Window = window): void {
  const row = doc.getElementById('install');
  const msg = row?.querySelector<HTMLElement>('.msg');
  const yes = row?.querySelector<HTMLButtonElement>('#install-yes');
  const no = row?.querySelector<HTMLButtonElement>('#install-no');
  if (!row || !msg || !yes || !no) return;

  const nav = win.navigator as Navigator & { standalone?: boolean };
  const installed = nav.standalone === true || win.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  let dismissed = false;
  try {
    dismissed = win.localStorage.getItem(DISMISSED) === '1';
  } catch {
    // storage blocked: offer again next time
  }
  if (installed || dismissed || !win.matchMedia('(pointer: coarse)').matches) return;

  let deferred: InstallEvent | null = null;
  win.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep the browser's own banner away: the menu's button shows the prompt
    deferred = e as InstallEvent;
  });
  const hide = () => {
    row.hidden = true;
  };
  win.addEventListener('appinstalled', hide);

  yes.addEventListener('click', () => {
    if (deferred) {
      const ev = deferred;
      deferred = null;
      void ev.prompt().then(() => ev.userChoice).then((c) => c.outcome === 'accepted' && hide(), () => {});
      return;
    }
    const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
    msg.textContent = ios
      ? 'In Safari, tap the Share button, then “Add to Home Screen”.'
      : 'Open the browser menu, then tap “Install app” or “Add to Home screen”.';
    yes.hidden = true;
    no.textContent = 'ok';
  });
  no.addEventListener('click', () => {
    hide();
    try {
      win.localStorage.setItem(DISMISSED, '1');
    } catch {
      // storage blocked
    }
  });
  row.hidden = false;
}
