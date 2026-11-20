/**
 * The pause menu: the ☰ button (top right) or Esc opens it, which pauses the game; it offers
 * Resume, Report a bug and, in shipped (stamped) builds, Delete my reports. F8 opens Report a
 * bug straight away (handy while play-testing).
 *
 * Report a bug is Weld's feedback dialog (src/weld/feedback/, vendored: don't edit it). Delete
 * my reports asks first, then calls `WeldFeedback.forget()` and shows how it went. Restyle or
 * replace this menu freely, but keep both entries so players can reach them (Weld's privacy page
 * for players tells them to look for "Delete my reports").
 */

/** What a key does: Esc toggles the menu, F8 opens Report a bug. */
export function keyAction(key: string): 'toggle' | 'report' | null {
  if (key === 'Escape') return 'toggle';
  if (key === 'F8') return 'report';
  return null;
}

export interface MenuHost {
  /** Pause (true) or resume (false) the game. */
  setPaused(paused: boolean): void;
  /** Open the Report a bug dialog. */
  report(): Promise<void>;
  /** Whether Delete my reports can work: shipped (stamped) builds only, not `pnpm dev`. */
  canForget(): Promise<boolean>;
  /** Delete this player's reports (`WeldFeedback.forget()`): true when the request went through. */
  forget(): Promise<boolean>;
}

/** Where Delete my reports is: not asked, asking for confirmation, sending, or how it went. */
export type ForgetStep = 'idle' | 'confirm' | 'working' | 'done' | 'failed';

/** What the menu says for each step of Delete my reports. */
export const FORGET_TEXT: Record<Exclude<ForgetStep, 'idle'>, string> = {
  confirm: 'Delete every bug report you sent from this game, on this device? This can’t be undone.',
  working: 'Deleting…',
  done: 'Done. Your reports will be deleted.',
  failed: 'Couldn’t delete your reports right now. Check your connection and try again.',
};

/**
 * The menu's state, without the DOM (tested in Node): the game stays paused while the menu or
 * the report dialog is up.
 */
export class MenuState {
  open = false;
  reporting = false;
  /** Shown only in stamped builds (set once the library knows). */
  canForget = false;
  forget: ForgetStep = 'idle';

  constructor(
    private host: MenuHost,
    private changed: () => void = () => {},
  ) {}

  private sync(): void {
    this.host.setPaused(this.open || this.reporting);
    this.changed();
  }

  setOpen(open: boolean): void {
    if (this.reporting || this.forget === 'working') return;
    this.open = open;
    if (!open) this.forget = 'idle';
    this.sync();
  }

  /** Ask the library whether Delete my reports can work here. */
  async checkForget(): Promise<void> {
    try {
      this.canForget = await this.host.canForget();
    } catch {
      this.canForget = false;
    }
    this.changed();
  }

  /** Delete my reports: ask first. */
  askForget(): void {
    if (!this.canForget || this.forget === 'working') return;
    this.forget = 'confirm';
    this.changed();
  }

  /** Back from the question without deleting. */
  cancelForget(): void {
    if (this.forget !== 'confirm') return;
    this.forget = 'idle';
    this.changed();
  }

  /** The player confirmed: send the request and show how it went. */
  async confirmForget(): Promise<void> {
    if (this.forget !== 'confirm') return;
    this.forget = 'working';
    this.changed();
    let ok = false;
    try {
      ok = await this.host.forget();
    } catch (err) {
      console.error('Delete my reports failed', err);
    }
    this.forget = ok ? 'done' : 'failed';
    this.changed();
  }

  /** Close the menu and open Report a bug; the game stays paused until it closes. */
  async report(): Promise<void> {
    if (this.reporting) return;
    this.open = false;
    this.reporting = true;
    this.sync();
    try {
      await this.host.report();
    } catch (err) {
      console.error('Report a bug failed to open', err);
      this.reportClosed();
    }
  }

  /** The report dialog closed: back to the game. */
  reportClosed(): void {
    if (!this.reporting) return;
    this.reporting = false;
    this.sync();
  }

  /** A key press; true when the menu used it. Keys are the dialog's while it's open. */
  key(key: string): boolean {
    if (this.reporting) return false;
    if (key === 'Escape' && this.forget === 'confirm') {
      this.cancelForget();
      return true;
    }
    const a = keyAction(key);
    if (a === 'toggle') this.setOpen(!this.open);
    else if (a === 'report') void this.report();
    return a !== null;
  }
}

const CSS = `
.game-menu-button{position:fixed;top:max(12px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));z-index:10;width:44px;height:44px;border-radius:10px;border:1px solid #ffffff33;background:#0d1117aa;color:#fff;font:22px/1 system-ui,sans-serif;cursor:pointer}
.game-menu{position:fixed;inset:0;z-index:11;display:flex;align-items:center;justify-content:center;background:#0008}
.game-menu[hidden]{display:none}
.game-menu-panel{display:flex;flex-direction:column;gap:10px;min-width:220px;padding:20px;border-radius:12px;background:#16181d;color:#eceff4;font:16px system-ui,sans-serif}
.game-menu-panel h2{margin:0 0 6px;font-size:1.2em;text-align:center}
.game-menu-panel button{padding:10px 14px;border-radius:8px;border:1px solid #2e333d;background:#0e1014;color:inherit;font:inherit;cursor:pointer}
.game-menu-panel button[hidden],.game-menu-panel p[hidden],.game-menu-confirm[hidden]{display:none}
.game-menu-panel p{margin:0;max-width:260px;font-size:.9em;color:#c5cad3}
.game-menu-confirm{display:flex;gap:8px}
.game-menu-confirm button{flex:1}
.game-menu-panel button.danger{border-color:#7a2a2a;background:#3a1212}
`;

/** Add the ☰ button and the menu to the page. `dispose()` takes them away again. */
export function installMenu(doc: Document, host: MenuHost): { state: MenuState; dispose(): void } {
  const style = doc.createElement('style');
  style.textContent = CSS;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'game-menu-button';
  button.setAttribute('aria-label', 'Menu');
  button.textContent = '☰';
  const overlay = doc.createElement('div');
  overlay.className = 'game-menu';
  overlay.hidden = true;
  const panel = doc.createElement('div');
  panel.className = 'game-menu-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Paused');
  const title = doc.createElement('h2');
  title.textContent = 'Paused';
  const resume = doc.createElement('button');
  resume.type = 'button';
  resume.textContent = 'Resume';
  const report = doc.createElement('button');
  report.type = 'button';
  report.textContent = 'Report a bug';
  report.dataset.action = 'report-bug';
  const forget = doc.createElement('button');
  forget.type = 'button';
  forget.textContent = 'Delete my reports';
  forget.dataset.action = 'delete-my-reports';
  forget.hidden = true;
  const note = doc.createElement('p');
  note.setAttribute('role', 'status');
  note.dataset.role = 'forget-status';
  note.hidden = true;
  const confirm = doc.createElement('div');
  confirm.className = 'game-menu-confirm';
  confirm.hidden = true;
  const yes = doc.createElement('button');
  yes.type = 'button';
  yes.className = 'danger';
  yes.textContent = 'Delete';
  yes.dataset.action = 'confirm-delete';
  const no = doc.createElement('button');
  no.type = 'button';
  no.textContent = 'Cancel';
  no.dataset.action = 'cancel-delete';
  confirm.append(yes, no);
  panel.append(title, resume, report, forget, note, confirm);
  overlay.append(panel);

  let wasOpen = false;
  const state = new MenuState(host, () => {
    overlay.hidden = !state.open;
    button.hidden = state.open || state.reporting;
    forget.hidden = !state.canForget || state.forget !== 'idle';
    note.hidden = state.forget === 'idle';
    note.textContent = state.forget === 'idle' ? '' : FORGET_TEXT[state.forget];
    confirm.hidden = state.forget !== 'confirm';
    if (state.open && !wasOpen) resume.focus();
    if (state.forget === 'confirm' && doc.activeElement !== yes) no.focus();
    wasOpen = state.open;
  });
  void state.checkForget();
  button.addEventListener('click', () => state.setOpen(true));
  resume.addEventListener('click', () => state.setOpen(false));
  report.addEventListener('click', () => void state.report());
  forget.addEventListener('click', () => state.askForget());
  yes.addEventListener('click', () => void state.confirmForget());
  no.addEventListener('click', () => state.cancelForget());
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) state.setOpen(false);
  });
  const onKey = (e: KeyboardEvent) => {
    if (state.key(e.key)) e.preventDefault();
  };
  const win = doc.defaultView;
  win?.addEventListener('keydown', onKey);
  doc.head.append(style);
  doc.body.append(button, overlay);
  return {
    state,
    dispose() {
      win?.removeEventListener('keydown', onKey);
      style.remove();
      button.remove();
      overlay.remove();
    },
  };
}
