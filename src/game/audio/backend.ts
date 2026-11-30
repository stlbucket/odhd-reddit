import type { Rng } from '../../core/rng';
import { fileUrl, pickExtension, type GameAudio } from '../../audio-engine';
import { FILES, placement, TakePicker, type Pt } from './rules';

/**
 * The sound player behind the game's rules (web/sheep/lib/sheep-audio.js's Web Audio half):
 * plays a key's takes with a gain → low-pass → stereo pan chain and a send to a small synthetic
 * room (far sounds get more of it), loops, and the chewing rustle's grain player (grain.ts).
 *
 * Where a key's files come from:
 *   1 the game's audio data (src/game/sound.ts, public/audio/game-audio.json) when that key has a
 *     sound there (a slot with entries, or a dialogue line with a file): its files, played here
 *     through this chain at this game's own levels (Jason 2026-11-19: the rules here decide how
 *     the flock, the dog and the shepherd sound).
 *     The audio runtime itself never plays these keys, and its gain table doesn't set their level;
 *   2 otherwise the prototype's file, served at `audio-proto/<path>` (vite.config.ts serves
 *     web/sheep/audio/ in dev and copies it into the build, so the files are not duplicated in git).
 */

/** Where the prototype's files are served (relative to the page: the build runs from any sub-path). */
export const PROTO_BASE = 'audio-proto/';

/** One line of the played log. */
export interface PlayedSound {
  /** audio clock, s. */
  t: number;
  key: string;
  /** the file played (a slot file from public/audio/ or the prototype's). */
  via: string;
}

/** A playing (or about to play) sound. */
export interface Voice {
  key: string;
  stopped: boolean;
  /** the Web Audio chain. */
  g: GainNode | null;
  lp: BiquadFilterNode | null;
  send: GainNode | null;
  pn: StereoPannerNode | null;
  src: AudioBufferSourceNode | null;
  /** grain players: how fast it steps through the recording (1 = normal) ... */
  tempo: number;
  /** ... and each grain's playback rate (its pitch; 1 = as recorded). */
  rate: number;
  timer: ReturnType<typeof setInterval> | null;
  /** runs once when a one-shot is over. */
  onend: (() => void) | null;
}

export interface Place {
  /** a point in the field (sim x, y), or null: not positioned (the background). */
  at: Pt | null;
  /** distance share 0..1 (already scaled), when positioned. */
  dist: number;
  /** screen side -1..1, when positioned. */
  side: number;
}

/** The audio context's state and what it did, for the diagnostics page (set once the sound boots). */
export const soundDiag = { report: (): string[] => ['the sound has not started'] };

/** The player's volumes, each a gain 0–1. */
export interface SoundLevels {
  master: number;
  voice: number;
  effects: number;
}

/** How long a running context's clock may stand still before it counts as stalled, ms. */
const STALL_MS = 300;
/** How long the output is silent before a held context is stopped, ms: stopping an iPhone's audio while sound is going out makes a short buzz. */
const QUIET_MS = 80;
/** The mute's time constant, s: the output is down 40 dB by the time the context stops. */
const FADE_TAU = 0.015;

export class SoundBackend {
  ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private verb: ConvolverNode | null = null;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly picker = new TakePicker();
  /** The newest 512 sounds started (dev: also the `[sound]` console channel). */
  readonly played: PlayedSound[] = [];
  log = false;
  /** Why the sound is held (the pause button, the pause menu); a hidden page holds it too. */
  private readonly holds = new Set<string>();
  private ext: string | null = null;
  /** The page was hidden since the last tap: that tap restarts the context (see `unlock`). */
  private away = false;
  private readonly events: string[] = [];
  private markClock = 0;
  private markAt = 0;
  private rebuilt = 0;
  private faded: 0 | 1 = 1;
  /** The context a hold was just taken off, until it runs again (`hold`). */
  private waking: AudioContext | null = null;
  /** The shepherd's lines go out through here, everything else (the animals, the pasture) through `fxBus`. */
  private voiceBus: GainNode | null = null;
  private fxBus: GainNode | null = null;
  /** The player's volumes as gains, 0–1 (the settings popup and the mute button; master 0 is silent). */
  private readonly levels: SoundLevels = { master: 1, voice: 1, effects: 1 };
  /** Runs after a stalled context was replaced: every voice on the old one is gone. */
  onRebuild: (() => void) | null = null;

  constructor(
    private readonly rng: Rng,
    private readonly gameAudio: () => GameAudio | null,
    private readonly base = PROTO_BASE,
  ) {}

  /**
   * Make the audio context and start loading every file (about 1.2 MB), before any tap: the
   * browser keeps the context suspended until the first one, and then the background is ready.
   */
  boot(): void {
    if (this.ctx || typeof window === 'undefined') return;
    const shared = this.gameAudio()?.context ?? null; // one context with the audio runtime when it is up
    const ctx = shared ?? this.fresh();
    if (!ctx) return;
    this.build(ctx);
    for (const key of Object.keys(FILES)) this.takes(key).forEach((u) => void this.load(u));
    const seen = (what: string) => () => {
      if (document.hidden) this.away = true;
      this.logEvent(`${what} ${document.hidden ? 'hidden' : 'visible'}`);
      this.hold();
    };
    document.addEventListener('visibilitychange', seen('visibilitychange'));
    window.addEventListener('pagehide', () => {
      this.away = true;
      this.logEvent('pagehide');
    });
    window.addEventListener('pageshow', seen('pageshow'));
    // Phones: the window loses focus as the app starts to go (the app switcher, a swipe home),
    // before the page counts as hidden and before the phone cuts the audio off: go silent then.
    if (window.matchMedia?.('(pointer: coarse)').matches) {
      window.addEventListener('blur', () => {
        this.logEvent('blur');
        this.fade(0);
      });
      window.addEventListener('focus', () => {
        this.logEvent('focus');
        this.hold();
      });
    }
    soundDiag.report = () => [
      `context: ${this.ctx?.state ?? 'none'}, clock ${(this.ctx?.currentTime ?? 0).toFixed(2)}s, ${this.ctx?.sampleRate ?? 0} Hz, held: ${this.held ? [...this.holds, document.hidden ? 'hidden' : ''].filter(Boolean).join(' + ') : 'no'}, away: ${String(this.away)}, contexts made after a stall: ${this.rebuilt}, sounds started: ${this.played.length}`,
      ...this.events,
    ];
  }

  private fresh(): AudioContext | null {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return AC ? new AC() : null;
  }

  /** The output and the room on `ctx`, which becomes the context every sound plays on. */
  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.faded = 1;
    this.out.gain.value = this.levels.master;
    this.out.connect(ctx.destination);
    this.voiceBus = ctx.createGain();
    this.voiceBus.gain.value = this.levels.voice;
    this.voiceBus.connect(this.out);
    this.fxBus = ctx.createGain();
    this.fxBus.gain.value = this.levels.effects;
    this.fxBus.connect(this.out);
    // a small synthetic room for distance: far sounds get more of it
    const verb = ctx.createConvolver();
    const n = Math.floor(ctx.sampleRate * 2.2);
    const ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (this.rng.next() * 2 - 1) * Math.pow(1 - i / n, 3);
    }
    verb.buffer = ir;
    const vg = ctx.createGain();
    vg.gain.value = 0.5;
    verb.connect(vg);
    vg.connect(this.fxBus);
    this.verb = verb;
    ctx.addEventListener?.('statechange', () => {
      if (ctx !== this.ctx) return;
      this.logEvent('statechange');
      this.mark(); // the clock only counts from when it last started running
    });
    this.mark();
  }

  /** Remember the clock now, to see later whether it moved (`stalled`). */
  private mark(): void {
    this.markClock = this.ctx?.currentTime ?? 0;
    this.markAt = performance.now();
  }

  /**
   * The context says it is running and its clock has stood still for 0.3 s or more: nothing plays.
   * Chrome on iPhone does this after the app was left (seen 2026-11-20: resumed, running, clock
   * frozen until the page was reloaded).
   */
  private stalled(): boolean {
    const ctx = this.ctx;
    if (!ctx || this.held || ctx.state !== 'running' || performance.now() - this.markAt < STALL_MS) return false;
    const stuck = ctx.currentTime === this.markClock;
    this.mark();
    return stuck;
  }

  /** A stalled context never plays again: carry on with a new one, made from this tap. */
  private rebuild(): void {
    const old = this.ctx;
    const next = this.fresh();
    if (!old || !next) return;
    this.logEvent('clock stalled: new context');
    this.rebuilt++;
    // the first context is the audio runtime's too, so it is only stopped; our own are closed
    if (old === this.gameAudio()?.context) void old.suspend().catch(() => {});
    else void old.close().catch(() => {});
    this.build(next);
    void next.resume().then(() => this.logEvent('new context resumed'), () => {});
    this.onRebuild?.();
  }

  /** A user gesture: make (or resume) the audio context, unless the sound is held. */
  unlock(): void {
    this.boot();
    const ctx = this.ctx;
    if (ctx && this.away && !this.held) {
      // The first tap after the page was left (another app, the home screen, a locked phone):
      // an iPhone can come back with a context that says it is running and plays nothing, or one
      // that only a tap can resume. Stop it and start it again from this tap.
      this.away = false;
      this.logEvent('tap after away: restart');
      this.fade(1);
      const again = () => {
        if (!this.held) ctx.resume().then(() => this.logEvent('resumed'), (e) => this.logEvent(`resume refused: ${String(e)}`));
      };
      if (ctx.state === 'running') ctx.suspend().then(again, again);
      else again();
      return;
    }
    if (this.stalled()) return this.rebuild();
    this.hold();
  }

  /** The whole output to silence (0) or back (1) over a few hundredths of a second: a jump straight to silence clicks. */
  private fade(to: 0 | 1): void {
    const g = this.out?.gain;
    if (!g || this.faded === to) return;
    this.faded = to;
    this.ramp();
  }

  /** The output gain to where the fade and the player's volume put it, without a click. */
  private ramp(): void {
    this.glide(this.out, this.faded * this.levels.master);
  }

  private glide(node: GainNode | null, to: number): void {
    const g = node?.gain;
    if (!g) return;
    const t = this.now;
    g.cancelScheduledValues?.(t);
    if (g.setTargetAtTime) g.setTargetAtTime(to, t, FADE_TAU);
    else g.value = to;
  }

  /**
   * The player's volumes as gains, 0–1: `master` is every sound of the game (the audio runtime's
   * too), `voice` the shepherd's lines, `effects` the animals and the pasture.
   */
  setLevels(levels: Partial<SoundLevels>): void {
    const unit = (v: number | undefined, was: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : was);
    const l = this.levels;
    l.master = unit(levels.master, l.master);
    l.voice = unit(levels.voice, l.voice);
    l.effects = unit(levels.effects, l.effects);
    this.gameAudio()?.setBusVolume('master', l.master);
    this.ramp();
    this.glide(this.voiceBus, l.voice);
    this.glide(this.fxBus, l.effects);
  }

  get volumes(): Readonly<SoundLevels> {
    return this.levels;
  }

  /** What the audio context did and when (the diagnostics page, src/ui/diag.ts). */
  private logEvent(what: string): void {
    const t = typeof performance === 'undefined' ? 0 : performance.now() / 1000;
    this.events.push(`${t.toFixed(1)}s ${what}: ${this.ctx?.state ?? 'no context'}, clock ${(this.ctx?.currentTime ?? 0).toFixed(2)}s`);
    if (this.events.length > 40) this.events.shift();
  }

  /** Hold every sound (`on`) for `why`, or let it go; suspended while any hold is on or the page is hidden. */
  setHeld(why: string, on: boolean): void {
    if (on) this.holds.add(why);
    else this.holds.delete(why);
    this.hold();
  }

  get held(): boolean {
    return this.holds.size > 0 || (typeof document !== 'undefined' && document.hidden);
  }

  private hold(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    // silent at once, before the context stops: leaving the app with sound still going out buzzed on iPhones
    this.fade(this.held ? 0 : 1);
    if (this.held) {
      // ... and stopped a moment later, once that silence has reached the speaker
      setTimeout(() => {
        if (this.held && ctx === this.ctx && ctx.state === 'running') void ctx.suspend();
      }, QUIET_MS);
    } else if (ctx.state !== 'running' && ctx.state !== 'closed') {
      // not only 'suspended': WebKit (iPhones) reports 'interrupted' before the first tap and after
      // the app was left, and only a resume() from a tap gets it going again
      // (`waking`: a line asked for before it is running again is still said, see `line`)
      this.waking = ctx;
      const woke = () => {
        if (this.waking === ctx) this.waking = null;
      };
      void ctx.resume().then(woke, woke);
    }
  }

  get running(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && !!this.verb;
  }

  get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  /** The game's audio data has files for `key` (a slot's entries, or a dialogue line's file), or none. */
  gameFiles(key: string): string[] {
    const w = this.gameAudio();
    if (!w) return [];
    this.ext ??= pickExtension();
    const ext = this.ext;
    const slot = w.slot(key);
    const files = slot?.entries.map((e) => e.file).filter(Boolean) ?? [];
    const line = files.length ? undefined : w.data.lines.find((l) => l.key === key && !!l.file);
    if (line?.file) files.push(line.file);
    // Only files the build contains: the sound list can name files that are not in the repo; those would 404 so such a key falls back to the prototype's file.
    return files.filter((f) => inBuild(f)).map((f) => fileUrl('', f, ext));
  }

  /** Every take of `key`, as URLs: the public/audio/ files when it has them, else the prototype's. */
  takes(key: string): string[] {
    const own = this.gameFiles(key);
    if (own.length) return own;
    return (FILES[key] ?? []).map((u) => this.base + u);
  }

  /** `key` has something to play. */
  has(key: string): boolean {
    return this.takes(key).length > 0;
  }

  load(url: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(url);
    if (!p) {
      const ctx = this.ctx!;
      p = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => ctx.decodeAudioData(b))
        .catch(() => null); // a missing or bad file is silent
      this.buffers.set(url, p);
    }
    return p;
  }

  /** The first take of `key`'s buffer (loops, the grain player), or null. */
  buffer(key: string): Promise<AudioBuffer | null> {
    const urls = this.takes(key);
    return urls[0] && this.ctx ? this.load(urls[0]) : Promise.resolve(null);
  }

  private takeOf(key: string): string | null {
    const urls = this.takes(key);
    return urls.length ? urls[this.picker.pick(key, urls.length, this.rng)]! : null;
  }

  private note(key: string, via: string): void {
    const e = { t: Math.round(this.now * 100) / 100, key, via };
    this.played.push(e);
    if (this.played.length > 512) this.played.shift();
    if (this.log) console.debug('[sound]', key, via);
  }

  private voice(key: string): Voice {
    return { key, stopped: false, g: null, lp: null, send: null, pn: null, src: null, tempo: 1, rate: 1, timer: null, onend: null };
  }

  /** level → treble cut → pan → out, plus a reverb send. */
  chain(key: string, positioned: boolean): Voice {
    const ctx = this.ctx!;
    const v = this.voice(key);
    v.g = ctx.createGain();
    v.lp = ctx.createBiquadFilter();
    v.send = ctx.createGain();
    v.lp.type = 'lowpass';
    v.lp.Q.value = 0.5;
    v.g.connect(v.lp);
    let o: AudioNode = v.lp;
    if (positioned && ctx.createStereoPanner) {
      v.pn = ctx.createStereoPanner();
      v.lp.connect(v.pn);
      o = v.pn;
    }
    o.connect(this.fxBus!);
    o.connect(v.send);
    v.send.connect(this.verb!);
    return v;
  }

  /** Set a voice's level and place; `now` jumps there, else it glides (time constant `tau`). */
  place(v: Voice, gainDb: number, where: Place, opt: { now?: boolean; tau?: number } = {}): void {
    if (!v.g || !v.lp || !v.send) return;
    const p = placement(gainDb, where.at ? where.dist : null, where.at ? where.side : null);
    if (opt.now) {
      v.g.gain.value = p.gain;
      v.lp.frequency.value = p.cutoff;
      v.send.gain.value = p.wet;
      if (v.pn) v.pn.pan.value = p.pan;
      return;
    }
    const t = this.now;
    v.g.gain.setTargetAtTime(p.gain, t, opt.tau ?? 0.08);
    v.lp.frequency.setTargetAtTime(p.cutoff, t, 0.08);
    v.send.gain.setTargetAtTime(p.wet, t, 0.08);
    if (v.pn) v.pn.pan.setTargetAtTime(p.pan, t, 0.08);
  }

  /** Fade a voice out over about `tau` × 6 and stop it. */
  stop(v: Voice | null, tau = 0.08): void {
    if (!v) return;
    v.stopped = true;
    if (v.g) v.g.gain.setTargetAtTime(0, this.now, tau);
    const timer = v.timer;
    if (timer) setTimeout(() => clearInterval(timer), tau * 6000);
    try {
      v.src?.stop(this.now + tau * 6);
    } catch {
      /* already ended */
    }
  }

  /** Cut a voice off at once (a newer shepherd's line). */
  cut(v: Voice | null): void {
    if (!v) return;
    v.stopped = true;
    try {
      v.src?.stop();
    } catch {
      /* already ended */
    }
  }

  /** A one-shot from a point in the field (or not positioned); `v.onend` runs once when it is over. */
  oneShot(key: string, gainDb: number, where: Place, opt: { rate?: number; delay?: number } = {}): Voice | null {
    if (!this.running) return null;
    const file = this.takeOf(key);
    if (!file) return null;
    const v = this.chain(key, !!where.at);
    this.place(v, gainDb, where, { now: true });
    let ended = false;
    const end = () => {
      if (!ended) {
        ended = true;
        v.onend?.();
      }
    };
    this.note(key, file);
    void this.load(file).then((buf) => {
      if (!buf || v.stopped) return end();
      const src = this.ctx!.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = opt.rate ?? 1;
      src.connect(v.g!);
      src.onended = end;
      src.start(opt.delay ? this.now + opt.delay : 0);
      v.src = src;
    });
    return v;
  }

  /**
   * A chime in place of a line that has not been recorded (owner 2026-11-25: steady and stay there, for now): sine
   * notes made here, no file, out through the shepherd's voice bus so his volume and mute hold. `notes` are Hz, one
   * after the other.
   */
  chime(name: string, notes: number[]): void {
    const waking = !!this.ctx && this.waking === this.ctx && !this.held && !!this.verb;
    const ctx = this.ctx;
    if (!ctx || (!this.running && !waking) || !this.voiceBus || typeof ctx.createOscillator !== 'function') return;
    this.note(`Chime.${name}`, '(made in the page)');
    const step = 0.13, ring = 0.45;
    notes.forEach((hz, i) => {
      const t = ctx.currentTime + 0.01 + i * step;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
      osc.connect(g);
      g.connect(this.voiceBus!);
      osc.start(t);
      osc.stop(t + ring + 0.05);
    });
  }

  /**
   * The shepherd's lines: mono, panned to his screen side only (no distance treatment; the
   * prototype's `play`). Returns the voice so a newer line can cut it off.
   */
  line(key: string, side: number | null): Voice | null {
    // a demo's stop holds the sound, and `ok` lets it go and gives the command in the same instant: the context is
    // still waking then, and the line starts when it runs (it was dropped, so a demo's commands were never heard)
    const waking = !!this.ctx && this.waking === this.ctx && !this.held && !!this.verb;
    if (!this.running && !waking) return null;
    const file = this.takeOf(key);
    if (!file) return null;
    const ctx = this.ctx!;
    const v = this.voice(key);
    this.note(key, file);
    void this.load(file).then((buf) => {
      if (!buf || v.stopped) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      let node: AudioNode = src;
      if (side !== null && ctx.createStereoPanner) {
        v.pn = ctx.createStereoPanner();
        v.pn.pan.value = side;
        node.connect(v.pn);
        node = v.pn;
      }
      node.connect(this.voiceBus!);
      src.onended = () => v.onend?.();
      src.start();
      v.src = src;
    });
    return v;
  }

  /** A looping voice at level 0 (the caller places it); positioned loops start at a random point. */
  loop(key: string, positioned: boolean): Voice {
    const v = this.chain(key, positioned);
    v.g!.gain.value = 0;
    this.note(key, this.takes(key)[0] ?? '(none)');
    void this.buffer(key).then((buf) => {
      if (!buf || v.stopped) return;
      const src = this.ctx!.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(v.g!);
      src.start(0, positioned ? this.rng.next() * buf.duration : 0);
      v.src = src;
    });
    return v;
  }

  /** Log a voice the caller built itself (the grain player). */
  started(key: string, via: string): void {
    this.note(key, via);
  }

  get output(): GainNode | null {
    return this.out;
  }
}

/** The build contains the audio file `stem` (vite.config.ts `gameAudioFiles`); unknown → true. */
const BUILT_AUDIO: ReadonlySet<string> | null =
  typeof __GAME_AUDIO_FILES__ === 'undefined' ? null : new Set(__GAME_AUDIO_FILES__);
export function inBuild(stem: string, built: ReadonlySet<string> | null = BUILT_AUDIO): boolean {
  return built === null || built.has(stem.replace(/\.(webm|m4a)$/, ''));
}
