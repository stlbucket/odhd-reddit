import { headTitle } from './popup-head';
import { isPad, PADS, type PadId } from './controls';
import { esc } from './format';
import type { KV } from './records';

/**
 * The player's settings (owner 2026-11-20): the gear button's popup and the speaker button beside
 * it. Sound (one volume for everything, the shepherd's voice and the field's sounds apart, mute),
 * the command pad (which one, and which side of the screen it sits on), graphics quality and, on
 * phones, full screen and vibration. All of it is kept in localStorage, so the game starts as it
 * was left; the pad in use is kept by the pad itself (pad.ts). The dev drawer (`?dev-mode=1`) is a
 * different thing: seed, HUD and course sliders.
 */
export type Quality = 'low' | 'medium' | 'high';
export type PadSide = 'right' | 'left';

export interface Prefs {
  /** Every sound, the slider's 0–100. */
  volume: number;
  /** The shepherd's spoken commands, 0–100. */
  voice: number;
  /** The animals and the pasture, 0–100. */
  effects: number;
  muted: boolean;
  padSide: PadSide;
  quality: Quality;
  /** Phones: every tap made while windowed asks for full screen. */
  fullscreen: boolean;
  /** Phones: a short buzz on a strike and on a penned sheep. */
  vibrate: boolean;
  /**
   * Allow capture (the diagnostics popup's switch, once called replay mode; src/ui/replay.ts): the capture button is on
   * the page. On until it is switched off (owner 2026-11-25); it counts only for a player the host lets see diagnostics
   * (app.ts `replayOn`). The older `replayMode`, off by default, is no longer read: every device starts on.
   */
  allowCapture: boolean;
  /** How a recorded game is watched (src/ui/replay.ts). */
  watch: Watch;
  /**
   * Voice commands (docs/plan-voice.md, V3; src/ui/voice.ts): the game listens for the shepherd's commands. Off until
   * it is switched on, and the device's own, never the player's (src/game/saved.ts `DEVICE_ONLY`): the microphone's
   * permission is the browser's. Not `voice`, which is the shepherd's volume.
   */
  listen: boolean;
}

/**
 * How a recorded game is watched:
 *   replay    it plays as it went
 *   demo      it stops before each command and a popup says what the command means and why it comes now; ok carries on
 *   tutorial  the same stops and the same words, and the watcher presses the command's own button to carry on
 *   play      it is not watched: the player plays its course, the same game, field and seed (owner 2026-11-25)
 * `replay` is called `watch` on the page (replay.ts `WATCH_NAME`); the stored value keeps its name.
 */
export type Watch = 'replay' | 'demo' | 'tutorial' | 'play';
export const WATCHES: readonly Watch[] = ['tutorial', 'demo', 'replay', 'play'];
export const isWatch = (v: unknown): v is Watch => WATCHES.includes(v as Watch);

export const PREFS_KEY = 'odhd.settings.v1';
export const PREFS_DEFAULTS: Readonly<Prefs> = { volume: 100, voice: 100, effects: 100, muted: false, padSide: 'right', quality: 'high', fullscreen: true, vibrate: true, allowCapture: true, watch: 'tutorial', listen: false };
/** Where the main slider goes when a game at volume 0 is unmuted. */
const UNMUTE_TO = 50;

/** What each quality draws: the cap on the device's pixel ratio (phones report 3+; 2 keeps fill rate within mobile budgets) and the sun's shadows. */
export const QUALITY: Record<Quality, { pixelRatio: number; shadows: boolean; what: string }> = {
  low: { pixelRatio: 1, shadows: false, what: 'no shadows, lowest resolution: for older phones and a longer battery' },
  medium: { pixelRatio: 1.5, shadows: true, what: 'shadows, a little soft on sharp screens' },
  high: { pixelRatio: 2, shadows: true, what: 'shadows, full resolution' },
};

const isQuality = (v: unknown): v is Quality => v === 'low' || v === 'medium' || v === 'high';
const percent = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v))) : d);
const flag = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);

/** The saved settings, each one falling back to its default when it is missing or not ours (and all of them when storage refuses). */
export function readPrefs(kv: KV | null): Prefs {
  const d = PREFS_DEFAULTS;
  try {
    const raw = kv?.getItem(PREFS_KEY);
    const o = (raw ? JSON.parse(raw) : null) as Partial<Record<keyof Prefs, unknown>> | null;
    if (!o || typeof o !== 'object') return { ...d };
    return {
      volume: percent(o.volume, d.volume),
      voice: percent(o.voice, d.voice),
      effects: percent(o.effects, d.effects),
      muted: flag(o.muted, d.muted),
      padSide: o.padSide === 'left' ? 'left' : 'right',
      quality: isQuality(o.quality) ? o.quality : d.quality,
      fullscreen: flag(o.fullscreen, d.fullscreen),
      vibrate: flag(o.vibrate, d.vibrate),
      allowCapture: flag(o.allowCapture, d.allowCapture),
      watch: isWatch(o.watch) ? o.watch : d.watch,
      listen: flag(o.listen, d.listen),
    };
  } catch {
    return { ...d };
  }
}

export function writePrefs(kv: KV | null, prefs: Prefs): void {
  try {
    kv?.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // storage is full or blocked: the settings last for this visit
  }
}

/** A slider as a gain, 0–1. Squared: loudness is heard in ratios, so half way sounds about half as loud. */
const gain = (v: number): number => (percent(v, 100) / 100) ** 2;

/** The gains these settings ask for (src/game/audio/backend.ts `setLevels`). */
export function levelsOf(prefs: Prefs): { master: number; voice: number; effects: number } {
  return { master: prefs.muted ? 0 : gain(prefs.volume), voice: gain(prefs.voice), effects: gain(prefs.effects) };
}

export interface SettingsHost {
  setLevels(levels: { master: number; voice: number; effects: number }): void;
  setQuality(quality: Quality): void;
  /** The command pad in use. */
  pad(): PadId;
  /** The pads the player may pick (the host's). */
  pads(): PadId[];
  setPad(id: PadId): void;
  /** The host offers voice commands (src/ui/host.ts `voice`): the row is there. */
  voice(): boolean;
  /** The switch was moved: start or stop listening. What comes of it is shown by `showVoice`. */
  setVoice(on: boolean): void;
}

const SLIDERS: { key: 'volume' | 'voice' | 'effects'; label: string; title: string }[] = [
  { key: 'volume', label: 'volume', title: 'every sound of the game' },
  { key: 'voice', label: 'voice', title: "the shepherd's spoken commands" },
  { key: 'effects', label: 'field', title: 'the animals and the pasture: bleats, barks, panting, chewing' },
];

export class SettingsUI {
  readonly prefs: Prefs;
  /** A touch device whose browser can go full screen / vibrate: only those get the switch. */
  readonly canFullscreen: boolean;
  readonly canVibrate: boolean;
  private readonly muteBtn: HTMLButtonElement | null;
  private pop: HTMLElement | null = null;

  constructor(
    private readonly doc: Document,
    private readonly kv: KV | null,
    private readonly host: SettingsHost,
  ) {
    this.prefs = readPrefs(kv);
    const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.canFullscreen = touch && !!doc.documentElement.requestFullscreen;
    this.canVibrate = touch && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    this.muteBtn = doc.getElementById('mute-btn') as HTMLButtonElement | null;
    this.muteBtn?.addEventListener('click', () => {
      this.toggleMute();
      this.muteBtn?.blur();
    });
    const gear = doc.getElementById('settings-btn');
    gear?.addEventListener('click', () => {
      gear.blur();
      this.open();
    });
    host.setQuality(this.prefs.quality);
    this.apply(false);
  }

  get isOpen(): boolean {
    return !!this.pop;
  }

  /** No sound at all: nothing comes out whatever the other sliders say. */
  get silent(): boolean {
    return this.prefs.muted || this.prefs.volume === 0;
  }

  toggleMute(): void {
    if (this.silent) {
      this.prefs.muted = false;
      if (this.prefs.volume === 0) this.prefs.volume = UNMUTE_TO;
    } else this.prefs.muted = true;
    this.apply();
  }

  /** A slider. Moving the main one is asking to hear something, so it unmutes. */
  setVolume(key: 'volume' | 'voice' | 'effects', value: number): void {
    this.prefs[key] = percent(value, this.prefs[key]);
    if (key === 'volume') this.prefs.muted = false;
    this.apply();
  }

  setPadSide(side: PadSide): void {
    this.prefs.padSide = side;
    this.apply();
  }

  setQuality(quality: Quality): void {
    if (quality === this.prefs.quality) return;
    this.prefs.quality = quality;
    this.host.setQuality(quality);
    this.apply();
    console.info(`[ui] quality ${quality}`);
  }

  setFullscreen(on: boolean): void {
    this.prefs.fullscreen = on;
    if (!on && this.doc.fullscreenElement) void this.doc.exitFullscreen?.().catch(() => {});
    this.apply();
  }

  setVibrate(on: boolean): void {
    this.prefs.vibrate = on;
    this.apply();
    if (on) this.buzz(30); // what it feels like
  }

  /** What the voice row says under its switch, and whether the listening is still being started. */
  private voiceSaid = '';
  private voiceBusy = false;

  /** Voice commands came on, went off, or are being started (src/ui/voice.ts): the switch follows, and is kept. */
  showVoice(state: { on: boolean; busy: boolean; said: string }): void {
    this.voiceSaid = state.said;
    this.voiceBusy = state.busy;
    const keep = !state.busy && state.on !== this.prefs.listen; // a refusal switches it off for the next visit too
    if (!state.busy) this.prefs.listen = state.on;
    if (keep) writePrefs(this.kv, this.prefs);
    this.sync();
  }

  setAllowCapture(on: boolean): void {
    this.prefs.allowCapture = on;
    this.apply();
    console.info(`[ui] allow capture ${on ? 'on' : 'off'}`);
  }

  setWatch(watch: Watch): void {
    this.prefs.watch = watch;
    this.apply();
    console.info(`[ui] recorded games play as ${watch}`);
  }

  /** A short vibration (ms, or an on/off pattern), when the phone can and the player wants it. */
  buzz(pattern: number | number[]): void {
    if (!this.canVibrate || !this.prefs.vibrate) return;
    try {
      navigator.vibrate(pattern);
    } catch {
      // refused (no tap yet, a browser setting): nothing to do
    }
  }

  /** Send the settings to the game, show them on the buttons and the open popup, and keep them. */
  private apply(save = true): void {
    this.host.setLevels(levelsOf(this.prefs));
    this.doc.body.classList.toggle('pad-left', this.prefs.padSide === 'left');
    const silent = this.silent;
    const b = this.muteBtn;
    if (b) {
      b.classList.toggle('muted', silent);
      b.setAttribute('aria-label', silent ? 'sound on' : 'mute');
      b.setAttribute('aria-pressed', String(silent));
    }
    this.sync();
    if (save) writePrefs(this.kv, this.prefs);
  }

  /** The open popup shows what the settings are. */
  private sync(): void {
    const pop = this.pop;
    if (!pop) return;
    const p = this.prefs;
    pop.querySelector('.box')?.classList.toggle('muted', p.muted);
    for (const r of pop.querySelectorAll<HTMLInputElement>('input[data-vol]')) {
      const key = r.dataset.vol as 'volume' | 'voice' | 'effects';
      if (this.doc.activeElement !== r || r.value !== String(p[key])) r.value = String(p[key]);
      const out = r.parentElement?.querySelector('.out');
      if (out) out.textContent = key === 'volume' && this.silent ? 'off' : `${p[key]}%`;
    }
    const checks: Record<string, boolean> = { muted: p.muted, fullscreen: p.fullscreen, vibrate: p.vibrate, listen: p.listen || this.voiceBusy };
    const voiceWhat = pop.querySelector('.voice-what');
    if (voiceWhat) {
      voiceWhat.textContent = this.voiceSaid;
      voiceWhat.classList.toggle('busy', this.voiceBusy); // a spinner: the mark over the field is behind this popup while it gets ready
      voiceWhat.classList.toggle('ready', !this.voiceBusy && p.listen);
    }
    for (const c of pop.querySelectorAll<HTMLInputElement>('input[data-check]')) c.checked = !!checks[c.dataset.check!];
    const on: Record<string, string> = { pad: this.host.pad(), side: p.padSide, quality: p.quality };
    for (const s of pop.querySelectorAll<HTMLButtonElement>('button[data-set]')) {
      const is = on[s.dataset.set!] === s.dataset.v;
      s.classList.toggle('on', is);
      s.setAttribute('aria-pressed', String(is));
    }
    const what = pop.querySelector('.quality-what');
    if (what) what.textContent = QUALITY[p.quality].what;
  }

  /** The popup. The game is not paused behind it: a paused game is silent, and the volume is set by ear. */
  open(): void {
    if (this.pop) return;
    const doc = this.doc;
    const seg = (set: string, opts: [string, string][]) =>
      `<span class="seg">${opts.map(([v, label]) => `<button type="button" data-set="${set}" data-v="${v}">${esc(label)}</button>`).join('')}</span>`;
    const check = (key: string, label: string, hint: string) =>
      `<label class="line check"><span>${esc(label)}</span><input type="checkbox" data-check="${key}" aria-label="${esc(label)}" /><span class="hint">${hint}</span></label>`;
    const phone =
      (this.canFullscreen ? check('fullscreen', 'full screen', 'a tap on the game fills the screen') : '') + (this.canVibrate ? check('vibrate', 'vibration', 'a buzz on a strike and when a sheep goes out') : '');
    const pop = doc.createElement('div');
    pop.id = 'settings-pop';
    pop.innerHTML =
      '<div class="box" role="dialog" aria-modal="true" aria-label="settings">' +
      `<div class="head">${headTitle('settings', 'Settings')}` + '<button type="button" class="x" data-x>close <kbd>esc</kbd></button></div>' +
      '<div class="rows">' +
      '<h3>Sound</h3>' +
      SLIDERS.map((s) => `<label class="line" title="${esc(s.title)}"><span>${s.label}</span><input type="range" min="0" max="100" step="1" data-vol="${s.key}" aria-label="${s.label}" /><span class="out"></span></label>`).join('') +
      check('muted', 'mute', '<kbd>M</kbd> or the speaker button') +
      '<h3 class="pad-head">Command pad</h3>' +
      `<div class="line pad-kind"><span>pad</span>${seg('pad', this.host.pads().map((k) => [k, PADS[k].title.toLowerCase()]))}</div>` +
      `<div class="line pad-side"><span>side</span>${seg('side', [['left', 'left'], ['right', 'right']])}</div>` +
      (this.host.voice()
        ? `<h3>Voice commands</h3>${check('listen', 'listen', 'say the commands instead of pressing them. A download of about 8 MB the first time; nothing you say leaves this device')}<p class="voice-what" aria-live="polite"></p>`
        : '') +
      '<h3>Graphics</h3>' +
      `<div class="line"><span>quality</span>${seg('quality', [['low', 'low'], ['medium', 'medium'], ['high', 'high']])}</div>` +
      '<p class="quality-what"></p>' +
      (phone ? `<h3>Phone</h3>${phone}` : '') +
      '</div></div>';
    doc.body.appendChild(pop);
    this.pop = pop;
    pop.addEventListener('input', (ev) => {
      const r = ev.target as HTMLInputElement;
      if (r.dataset.vol) this.setVolume(r.dataset.vol as 'volume' | 'voice' | 'effects', parseInt(r.value, 10));
    });
    pop.addEventListener('change', (ev) => {
      const c = ev.target as HTMLInputElement;
      if (c.dataset.check === 'muted') this.toggleMute();
      else if (c.dataset.check === 'fullscreen') this.setFullscreen(c.checked);
      else if (c.dataset.check === 'vibrate') this.setVibrate(c.checked);
      else if (c.dataset.check === 'listen') this.host.setVoice(c.checked);
    });
    const close = () => {
      window.removeEventListener('keydown', key, true);
      pop.remove();
      this.pop = null;
    };
    const key = (ev: KeyboardEvent) => {
      ev.stopImmediatePropagation(); // no command reaches the dog behind the popup
      if (ev.key === 'Escape') close();
      else if (ev.key.toLowerCase() === 'm' && !ev.metaKey && !ev.ctrlKey) this.toggleMute();
    };
    window.addEventListener('keydown', key, true);
    pop.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement;
      if (t === pop || t.closest('[data-x]')) return close();
      const s = t.closest<HTMLButtonElement>('button[data-set]');
      if (!s) return;
      const v = s.dataset.v;
      if (s.dataset.set === 'pad' && isPad(v) && this.host.pads().includes(v)) {
        if (v !== this.host.pad()) this.host.setPad(v);
        this.sync();
      } else if (s.dataset.set === 'side') this.setPadSide(v === 'left' ? 'left' : 'right');
      else if (s.dataset.set === 'quality' && isQuality(v)) this.setQuality(v);
      s.blur();
    });
    this.sync();
    console.info('[ui] settings');
  }
}
