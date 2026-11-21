/**
 * The start menu's "install app" button (upper right), on phones only: the game is an installable
 * web app (public/manifest.webmanifest), and opened from the home screen it fills the whole screen.
 * The button opens a confirm dialog. On yes, Chrome on Android shows the install prompt it handed
 * the page; iPhone browsers (Safari, Chrome) have none, so there the dialog says where the menu item is.
 * Not shown once the game runs from the home screen.
 */
interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function installPrompt(doc: Document, win: Window = window): void {
  const btn = doc.getElementById('install-btn');
  const pop = doc.getElementById('install-pop');
  const msg = pop?.querySelector<HTMLElement>('.msg');
  const yes = pop?.querySelector<HTMLButtonElement>('#install-yes');
  const no = pop?.querySelector<HTMLButtonElement>('#install-no');
  if (!btn || !pop || !msg || !yes || !no) return;

  const nav = win.navigator as Navigator & { standalone?: boolean };
  const installed = nav.standalone === true || win.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  if (installed || !win.matchMedia('(pointer: coarse)').matches) return;

  const ask = msg.textContent;
  let deferred: InstallEvent | null = null;
  win.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep the browser's own banner away: the dialog's button shows the prompt
    deferred = e as InstallEvent;
  });
  const close = () => {
    pop.hidden = true;
  };
  win.addEventListener('appinstalled', () => {
    close();
    btn.hidden = true;
  });

  btn.addEventListener('click', () => {
    msg.textContent = ask;
    yes.hidden = false;
    no.textContent = 'cancel';
    pop.hidden = false;
  });
  yes.addEventListener('click', () => {
    if (deferred) {
      const ev = deferred;
      deferred = null;
      close();
      void ev.prompt().then(() => ev.userChoice).then((c) => { if (c.outcome === 'accepted') btn.hidden = true; }, () => {});
      return;
    }
    const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
    msg.textContent = ios
      ? 'Your browser has to do this part: tap its Share button, then “Add to Home Screen”.'
      : 'Your browser has to do this part: open its menu, then tap “Install app” or “Add to Home screen”.';
    yes.hidden = true;
    no.textContent = 'ok';
  });
  no.addEventListener('click', close);
  pop.addEventListener('click', (e) => {
    if (e.target === pop) close();
  });
  btn.hidden = false;
}
