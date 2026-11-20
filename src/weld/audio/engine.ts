import {
  BUSES,
  emptyRuntimeData,
  keysEqual,
  parseRuntimeData,
  problems,
  type AudioBus,
  type AudioRuntimeData,
  type RuntimeEntry,
  type RuntimeLine,
  type RuntimeSlot,
} from './data';
import { DialogueQueue, type DialogueAction, type SayResult } from './dialogue';
import {
  attenuationGain,
  centsToRate,
  dbToGain,
  duckDb,
  ducksUnderSpeech,
  gainToDb,
  slotBus,
  spread,
  zoneLevels,
} from './mix';
import { loopRegionFor, musicPosition, nextGridPoint, type Quantize } from './music';
import { brightnessToHz, crossfadeGains, paramEffects } from './params';
import { clockRandom } from './rng';
import { newSelectionState, selectEntry, type SelectionState } from './select';

/** A three.js camera (or any Object3D): only its world matrix is read. */
export interface ListenerLike {
  matrixWorld: { elements: ArrayLike<number> };
}

/** A world position in scene units (three.js: metres; the data's cm are units × 100). */
export type Vec3 = readonly [number, number, number] | { x: number; y: number; z: number };

/** One line of the played log (the `weld-audio` console channel). */
export interface PlayedEntry {
  /** ms since the runtime started. */
  t: number;
  slot: string;
  entry?: number;
  line?: string;
  file?: string;
  bus?: AudioBus;
  /** The gain applied (gain table + spread + parameters), dB. */
  gain_db?: number;
  /** The file's peak with that gain, dBFS. */
  peak_db?: number;
  stand_in?: boolean;
  /** Why nothing played: `empty`, `missing`, `load_failed`, `voices` (logged once per slot). */
  silent?: string;
}

export interface SubtitleEvent {
  kind: 'show' | 'hide';
  /** The line key (also the string-table key). */
  key: string;
  /** The speaker, when the data's `speaker_tags` is on. */
  speaker: string | null;
  text: string;
  durationMs: number;
  /** Shown because the line has no audio yet. */
  noAudio: boolean;
}

export interface WeldAudioOptions {
  /** The AudioContext (default: a new one; needed outside a browser). */
  context?: AudioContext;
  /** Prefix for entry files (default `''`: relative to the page, Vite's `public/`). */
  baseUrl?: string;
  /** Uniform [0, 1) numbers for picks and spread (default: seeded from the clock). */
  random?: () => number;
  /** ms clock for cooldowns and dialogue (default `performance.now`). */
  now?: () => number;
  /** The played log: false (off), true (console, `weld-audio` channel; default), or a sink. */
  log?: boolean | ((e: PlayedEntry) => void);
  /** `fetch` for files and the data (default: the global). */
  fetch?: typeof fetch;
  /** Force the encoding (default: Opus `.webm` when the browser plays it, else AAC `.m4a`). */
  extension?: string;
  /** Voices playing at once, all slots (default 48): the lowest priority, oldest goes first. */
  maxVoices?: number;
}

export interface PlayOptions {
  /** Game parameters (`speed`, `distance`…), as the slot's `params` name them. */
  params?: Record<string, number>;
  /** Ask for a sub-pool by name (a `sub_pool` parameter overrides it). */
  subPool?: string;
  /** Fade in over this long. */
  fadeInMs?: number;
  /** Force a loop (default: the slot's music form or the entry's loop points). */
  loop?: boolean;
  /** Start at this AudioContext time (stings). */
  when?: number;
}

/** A playing (or silent) sound. Every method is safe to call after it ended. */
export interface AudioHandle {
  readonly key: string;
  /** The entry that plays, or null when silent. */
  readonly entry: number | null;
  /** Why nothing plays (`empty`, `cooldown`, `missing`, `voices`, `load_failed`), else null. */
  readonly silent: string | null;
  playing(): boolean;
  setParam(name: string, value: number): void;
  setPosition(p: Vec3): void;
  stop(fadeMs?: number): void;
  /** Resolves when the sound has ended (immediately when silent). */
  readonly ended: Promise<void>;
}

const LOG_CHANNEL = '[weld-audio]';
const MAX_LOG = 256;
const DEFAULT_FADE_S = 0.03;

function vec(p: Vec3): [number, number, number] {
  return Array.isArray(p) ? [p[0], p[1], p[2]] : [(p as { x: number }).x, (p as { y: number }).y, (p as { z: number }).z];
}

/** Opus in WebM when the browser plays it (Chrome, Firefox, Safari 18.4+), else AAC in MP4. */
export function pickExtension(canPlayType?: (type: string) => string): string {
  const can =
    canPlayType ??
    (typeof document !== 'undefined'
      ? (t: string) => document.createElement('audio').canPlayType(t)
      : () => 'probably');
  return can('audio/webm; codecs="opus"') !== '' ? '.webm' : '.m4a';
}

/** The URL of an entry's file: its path plus the extension, unless it has one. */
export function fileUrl(base: string, file: string, ext: string): string {
  const last = file.split('/').pop() ?? '';
  const path = last.includes('.') ? file : file + ext;
  if (/^[a-z]+:|^\//i.test(path) || base === '') return path;
  return base.endsWith('/') ? base + path : `${base}/${path}`;
}

interface BusNodes {
  volume: GainNode;
  duck: GainNode;
  dip: GainNode;
  /** Voices that duck under speech connect here (→ duck → dip → volume). */
  ducked: AudioNode;
  /** Voices that don't (→ dip → volume). */
  dry: AudioNode;
}

class Voice {
  source: AudioBufferSourceNode | null = null;
  done = false;
  startedAt = 0;
  bedGain = 1;
  zoneGain = 1;
  xfade = 1;
  constructor(
    readonly slot: RuntimeSlot,
    readonly entry: RuntimeEntry,
    readonly out: GainNode,
    readonly gain: GainNode,
    readonly filter: BiquadFilterNode | null,
    readonly panner: PannerNode | null,
    readonly baseRate: number,
    readonly baseGain: number,
    readonly seq: number,
  ) {}
}

class Handle implements AudioHandle {
  voices: Voice[] = [];
  position: [number, number, number] | null = null;
  params: Record<string, number>;
  zone: string | null = null;
  private resolveEnded!: () => void;
  readonly ended: Promise<void>;
  private finished = false;

  constructor(
    private owner: WeldAudio,
    readonly key: string,
    public entry: number | null,
    public silent: string | null,
    params: Record<string, number> | undefined,
  ) {
    this.params = { ...(params ?? {}) };
    this.ended = new Promise((r) => (this.resolveEnded = r));
    if (silent) this.finish();
  }

  playing(): boolean {
    return !this.finished && this.voices.some((v) => !v.done);
  }

  setParam(name: string, value: number): void {
    this.params[name] = value;
    this.owner.applyParams(this);
  }

  setPosition(p: Vec3): void {
    this.position = vec(p);
    this.owner.applySpatial(this);
  }

  stop(fadeMs = 0): void {
    for (const v of this.voices) this.owner.stopVoice(v, fadeMs);
    if (this.voices.length === 0) this.finish();
  }

  /** Internal: a voice ended. */
  voiceEnded(): void {
    if (this.voices.every((v) => v.done)) this.finish();
  }

  finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.resolveEnded();
  }
}

/**
 * Weld's audio runtime for three.js games (design `docs/design/audio.md` §10, contract §11):
 * plays the game's sounds by key from `AudioRuntimeData` with Web Audio.
 *
 * ```ts
 * const audio = await WeldAudio.load();             // public/audio/weld-audio.json
 * audio.attachUnlock();                             // resume on the first tap or key
 * audio.play('Door.Slam', { params: { distance: 800 } });
 * audio.playAt('Torch.Crackle', mesh.position);
 * audio.say('Guard.Spotted.01'); audio.bark('Guard.Spotted');
 * audio.onSubtitle((e) => hud.subtitle(e));
 * renderer.setAnimationLoop(() => { audio.update(camera); … });
 * ```
 *
 * A missing, empty or retired key is silent (logged once), never an error.
 */
export class WeldAudio {
  /** The runtime data playing (`replaceData` swaps it, for dev auditions). */
  get data(): AudioRuntimeData {
    return this.current;
  }
  private current: AudioRuntimeData;
  readonly context: AudioContext;
  /** The played log (the newest 256). */
  readonly played: PlayedEntry[] = [];

  private base: string;
  private ext: string;
  private random: () => number;
  private clock: () => number;
  private t0: number;
  private logSink: ((e: PlayedEntry) => void) | null;
  private fetcher: typeof fetch;
  private maxVoices: number;

  private master: GainNode;
  private limiter: DynamicsCompressorNode;
  private analyser: AnalyserNode;
  private buses = new Map<AudioBus, BusNodes>();
  private volumes = new Map<AudioBus, number>();
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private peaks = new WeakMap<AudioBuffer, number>();
  private selection = new Map<string, SelectionState>();
  private partner = new Map<string, SelectionState>();
  private silentOnce = new Set<string>();
  private voices: Voice[] = [];
  private handles = new Set<Handle>();
  private seq = 0;
  private dilation = 1;
  private speechVoices = 0;
  private dialogue: DialogueQueue;
  private lineHandle: Handle | null = null;
  private subtitleListeners = new Set<(e: SubtitleEvent) => void>();
  private shownSubtitle: SubtitleEvent | null = null;
  private strings: Record<string, string> = {};
  private zoneHandles = new Map<string, Handle>();
  private listenerCm: [number, number, number] = [0, 0, 0];
  private dialogueTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(data?: AudioRuntimeData | null, opts: WeldAudioOptions = {}) {
    this.current = data ?? emptyRuntimeData();
    const ctx = opts.context ?? (typeof AudioContext !== 'undefined' ? new AudioContext({ latencyHint: 'interactive' }) : null);
    if (!ctx) throw new Error('WeldAudio needs an AudioContext (pass options.context outside a browser)');
    this.context = ctx;
    this.base = opts.baseUrl ?? '';
    this.ext = opts.extension ?? pickExtension();
    this.random = opts.random ?? clockRandom();
    this.clock = opts.now ?? (() => performance.now());
    this.t0 = this.clock();
    this.logSink =
      opts.log === false
        ? null
        : typeof opts.log === 'function'
          ? opts.log
          : (e) => console.debug(LOG_CHANNEL, JSON.stringify(e));
    this.fetcher = opts.fetch ?? ((...a) => fetch(...a));
    this.maxVoices = opts.maxVoices ?? 48;

    // master → limiter (a hard-knee compressor at the ceiling) → analyser → speakers
    this.master = ctx.createGain();
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = this.data.limiter.ceiling_db;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.1;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.master.connect(this.limiter);
    this.limiter.connect(this.analyser);
    this.analyser.connect(ctx.destination);
    for (const b of BUSES) {
      const v = this.data.buses.find((x) => x.bus === b)?.volume ?? 1;
      this.volumes.set(b, v);
      if (b === 'master') {
        this.master.gain.value = v;
        continue;
      }
      const volume = ctx.createGain();
      volume.gain.value = v;
      const duck = ctx.createGain();
      const dip = ctx.createGain();
      duck.connect(dip);
      dip.connect(volume);
      volume.connect(this.master);
      this.buses.set(b, { volume, duck, dip, ducked: duck, dry: dip });
    }
    this.dialogue = new DialogueQueue(this.data.lines, this.data.slots, this.data.subtitles);
    for (const p of problems(this.data)) this.note(`data: ${p}`);
  }

  /**
   * Load `weld-audio.json` (default `audio/weld-audio.json`, Vite's `public/audio/`) and preload
   * the `eager` slots. No file yet, or one this runtime can't read: every key is silent and the
   * reason is logged; the game keeps running.
   */
  static async load(url = 'audio/weld-audio.json', opts: WeldAudioOptions = {}): Promise<WeldAudio> {
    const data = await WeldAudio.fetchData(url, opts.fetch);
    const audio = new WeldAudio(data, opts);
    await audio.preload();
    return audio;
  }

  /** Read a `weld-audio.json`; null (logged) when there is none or this runtime can't read it. */
  static async fetchData(url: string, fetcher?: typeof fetch): Promise<AudioRuntimeData | null> {
    const f = fetcher ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    try {
      const r = await f(url);
      if (r.ok) return parseRuntimeData(await r.json());
      console.info(LOG_CHANNEL, `no ${url} (${r.status}): every audio key is silent until audio is imported`);
    } catch (e) {
      console.warn(LOG_CHANNEL, `can't read ${url}: ${String(e)}; every audio key is silent`);
    }
    return null;
  }

  /**
   * Swap in other runtime data while the game runs (`weld audio audition` in dev builds):
   * every voice and line stops, decoded files and selection history are dropped, the bus
   * sliders stay where the player set them; then the `eager` slots decode again.
   */
  async replaceData(data: AudioRuntimeData | null): Promise<void> {
    for (const h of [...this.handles]) h.stop(0);
    this.skipLine();
    if (this.dialogueTimer) clearTimeout(this.dialogueTimer);
    this.dialogueTimer = null;
    this.lineHandle = null;
    this.current = data ?? emptyRuntimeData();
    this.buffers.clear();
    this.selection.clear();
    this.partner.clear();
    this.silentOnce.clear();
    this.zoneHandles.clear();
    this.limiter.threshold.value = this.current.limiter.ceiling_db;
    this.dialogue = new DialogueQueue(this.current.lines, this.current.slots, this.current.subtitles);
    for (const p of problems(this.current)) this.note(`data: ${p}`);
    await this.preload();
  }

  // ------------------------------------------------------------------ lifecycle

  /** Resume the context (browsers start it suspended until a gesture). */
  async unlock(): Promise<void> {
    if (this.context.state !== 'running') await this.context.resume();
  }

  /** Resume on the first pointer or key press on `target` (default `window`). */
  attachUnlock(target: EventTarget = globalThis as unknown as EventTarget): () => void {
    const go = () => {
      void this.unlock();
      off();
    };
    const off = () => {
      target.removeEventListener('pointerdown', go);
      target.removeEventListener('keydown', go);
    };
    target.addEventListener('pointerdown', go);
    target.addEventListener('keydown', go);
    return off;
  }

  /** Decode every `eager` slot's files (and every file, with `all`). */
  async preload(all = false): Promise<void> {
    const files = this.data.slots
      .filter((s) => all || s.load === 'eager')
      .flatMap((s) => s.entries.map((e) => e.file));
    await Promise.all(files.map((f) => this.buffer(fileUrl(this.base, f, this.ext))));
  }

  /** Stop everything and close the context. */
  async dispose(): Promise<void> {
    for (const h of [...this.handles]) h.stop(0);
    if (this.dialogueTimer) clearTimeout(this.dialogueTimer);
    await this.context.close();
  }

  // ------------------------------------------------------------------ slots

  /** Play a slot (2D, or at the listener for a 3D slot). */
  play(key: string, opts: PlayOptions = {}): AudioHandle {
    return this.start(key, opts, null);
  }

  /** Play a slot at a world position (scene units). */
  playAt(key: string, position: Vec3, opts: PlayOptions = {}): AudioHandle {
    return this.start(key, opts, vec(position));
  }

  /**
   * Fire a sting on the next beat, bar or phrase of the music that is playing (default `bar`);
   * no music with a tempo playing: now.
   */
  sting(key: string, quantize: Quantize = 'bar', opts: PlayOptions = {}): AudioHandle {
    let when = this.context.currentTime;
    const music = [...this.voices].reverse().find((v) => !v.done && v.slot.music?.bpm && v.source?.buffer);
    if (music && quantize !== 'now') {
      const buf = music.source!.buffer!;
      const lr = loopRegionFor(music.entry, music.slot.music);
      const region = lr === 'whole' ? { start: 0, end: buf.duration } : lr ? { start: lr.start, end: Math.min(lr.end, buf.duration) } : null;
      const elapsed = (when - music.startedAt) * music.baseRate;
      const pos = musicPosition(elapsed, buf.duration, region);
      const next = nextGridPoint(music.slot.music, pos, quantize);
      when += Math.max(0, next - pos) / music.baseRate;
    }
    return this.start(key, { ...opts, when }, null);
  }

  /**
   * Audition: play `key` now, bypassing cooldown and selection. `entry` picks the variation;
   * `file` plays another file in the slot's place (a version not imported yet). A line key says
   * the line.
   */
  audition(key: string, entry?: number, file?: string): AudioHandle {
    const slot = this.slot(key);
    if (!slot) {
      const line = this.dialogue.line(key);
      if (line) {
        this.say(line.key);
        return this.lineHandle ?? new Handle(this, key, null, 'missing', undefined);
      }
      this.silentLog(key, 'missing');
      return new Handle(this, key, null, 'missing', undefined);
    }
    const e: RuntimeEntry | undefined = file
      ? { index: entry ?? 0, role: 'variant', file, gain_db: 0, duration_ms: 0 }
      : slot.entries.find((x) => x.index === entry) ?? slot.entries[0];
    if (!e) {
      this.silentLog(slot.key, 'empty');
      return new Handle(this, slot.key, null, 'empty', undefined);
    }
    const h = new Handle(this, slot.key, e.index, null, undefined);
    this.handles.add(h);
    void this.startVoice(h, slot, e, {}, null);
    return h;
  }

  slot(key: string): RuntimeSlot | undefined {
    return this.data.slots.find((s) => keysEqual(s.key, key));
  }

  // ------------------------------------------------------------------ mix

  /** A bus's settings-slider volume, 0–1 (the game persists it). */
  busVolume(bus: AudioBus): number {
    return this.volumes.get(bus) ?? 1;
  }

  setBusVolume(bus: AudioBus, volume: number): void {
    const v = Math.min(1, Math.max(0, volume));
    this.volumes.set(bus, v);
    const node = bus === 'master' ? this.master : this.buses.get(bus)?.volume;
    node?.gain.setTargetAtTime(v, this.context.currentTime, 0.01);
  }

  /** Every slider, to persist: `{ master: 1, music: 0.6, … }`. */
  volumesSnapshot(): Record<string, number> {
    return Object.fromEntries(this.volumes);
  }

  /** An event dip: `bus` drops by `db` (negative) for `ms`, then recovers. */
  dip(bus: AudioBus, db: number, ms: number): void {
    const n = this.buses.get(bus);
    if (!n) return;
    const t = this.context.currentTime;
    const g = n.dip.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(dbToGain(Math.min(0, db)), t + 0.02);
    g.setTargetAtTime(1, t + 0.02 + Math.max(0, ms) / 1000, 0.08);
  }

  /** Slow motion: pitch follows unless a slot `ignores_time_dilation`. */
  setTimeDilation(factor: number): void {
    this.dilation = Math.max(0.01, factor);
    for (const v of this.voices) {
      if (v.source && !v.slot.playback.ignores_time_dilation) {
        v.source.playbackRate.setTargetAtTime(v.baseRate * this.dilation, this.context.currentTime, 0.02);
      }
    }
  }

  /** The output's current peak, dBFS (−Infinity when silent): what the speakers get. */
  levelDb(): number {
    const buf = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buf);
    let peak = 0;
    for (const s of buf) peak = Math.max(peak, Math.abs(s));
    return gainToDb(peak);
  }

  // ------------------------------------------------------------------ dialogue

  /** Say one line by key (queued, interrupting or dropped by its rules). */
  say(lineKey: string): SayResult {
    const out: DialogueAction[] = [];
    const r = this.dialogue.say(lineKey, this.now(), out);
    if (r === 'missing') this.silentLog(lineKey, 'missing');
    this.runDialogue(out);
    return r;
  }

  /** A bark: one line of the pool for `event` (a dialogue slot key), without repeats. */
  bark(event: string): SayResult {
    const out: DialogueAction[] = [];
    const r = this.dialogue.bark(event, this.now(), this.random(), out);
    if (r.result === 'missing') this.silentLog(event, 'missing');
    this.runDialogue(out);
    return r.result;
  }

  /** Play a conversation's lines in order. */
  conversation(id: string): SayResult {
    const out: DialogueAction[] = [];
    const r = this.dialogue.conversation(id, this.now(), out);
    this.runDialogue(out);
    return r;
  }

  /** The skip key: end the current line. */
  skipLine(): void {
    const out: DialogueAction[] = [];
    this.dialogue.skip(this.now(), out);
    this.runDialogue(out);
  }

  /** Subscribe to subtitles (show/hide); returns the unsubscribe. */
  onSubtitle(cb: (e: SubtitleEvent) => void): () => void {
    this.subtitleListeners.add(cb);
    if (this.shownSubtitle) cb(this.shownSubtitle);
    return () => this.subtitleListeners.delete(cb);
  }

  /** Translated line texts by line key (the string table); missing keys use the source text. */
  setStrings(strings: Record<string, string>): void {
    this.strings = { ...strings };
  }

  // ------------------------------------------------------------------ per frame

  /**
   * Call once a frame: syncs the listener to `camera`, moves 3D voices' attenuation, ambience
   * zones and shared beds, and advances dialogue.
   */
  update(camera?: ListenerLike): void {
    if (camera) this.syncListener(camera);
    this.tickDialogue();
    this.updateZones();
    this.updateBeds();
    for (const h of this.handles) if (h.position) this.applySpatial(h);
  }

  /** Where the listener is, in cm. */
  listenerPositionCm(): [number, number, number] {
    return [...this.listenerCm];
  }

  // ------------------------------------------------------------------ internals

  private now(): number {
    return this.clock() - this.t0;
  }

  private note(msg: string): void {
    console.info(LOG_CHANNEL, msg);
  }

  private log(e: PlayedEntry): void {
    this.played.push(e);
    if (this.played.length > MAX_LOG) this.played.shift();
    this.logSink?.(e);
  }

  private silentLog(key: string, reason: string): void {
    const k = `${key.toLowerCase()}:${reason}`;
    if (this.silentOnce.has(k)) return;
    this.silentOnce.add(k);
    this.log({ t: Math.round(this.now()), slot: key, silent: reason });
  }

  private state(map: Map<string, SelectionState>, key: string): SelectionState {
    const k = key.toLowerCase();
    let s = map.get(k);
    if (!s) map.set(k, (s = newSelectionState()));
    return s;
  }

  private start(key: string, opts: PlayOptions, position: [number, number, number] | null): AudioHandle {
    const slot = this.slot(key);
    if (!slot) {
      this.silentLog(key, 'missing');
      return new Handle(this, key, null, 'missing', opts.params);
    }
    const fx = paramEffects(slot, opts.params ?? {});
    const sub = fx.crossfade != null && slot.sub_pools.length >= 2 ? slot.sub_pools[0]!.name : fx.subPool ?? opts.subPool ?? null;
    const sel = selectEntry(slot, this.state(this.selection, slot.key), sub, this.now(), this.random());
    if ('silent' in sel) {
      if (sel.silent === 'empty') this.silentLog(slot.key, 'empty');
      return new Handle(this, slot.key, null, sel.silent, opts.params);
    }
    const prio = slot.playback.priority;
    if (!this.makeRoom(slot, prio)) {
      this.silentLog(slot.key, 'voices');
      return new Handle(this, slot.key, null, 'voices', opts.params);
    }
    const h = new Handle(this, slot.key, sel.index, null, opts.params);
    h.position = position;
    this.handles.add(h);
    const entry = slot.entries.find((e) => e.index === sel.index)!;
    void this.startVoice(h, slot, entry, opts, fx.crossfade != null ? 0 : null);
    if (fx.crossfade != null && slot.sub_pools.length >= 2) {
      // The far side of a close/far crossfade: its own pick from the second sub-pool.
      const far = selectEntry(
        { ...slot, select: { ...slot.select, cooldown_ms: 0 } },
        this.state(this.partner, slot.key),
        slot.sub_pools[1]!.name,
        this.now(),
        this.random(),
      );
      if ('index' in far) {
        const e2 = slot.entries.find((e) => e.index === far.index)!;
        void this.startVoice(h, slot, e2, opts, 1);
      }
    }
    return h;
  }

  /** Per-slot `max_voices` (oldest of the slot goes) and the global cap (lowest priority goes). */
  private makeRoom(slot: RuntimeSlot, prio: number): boolean {
    const live = this.voices.filter((v) => !v.done);
    const max = slot.playback.max_voices;
    if (max != null && max > 0) {
      const mine = live.filter((v) => v.slot === slot);
      for (let i = 0; i <= mine.length - max; i++) this.stopVoice(mine[i]!, 30);
    }
    const still = this.voices.filter((v) => !v.done);
    if (still.length < this.maxVoices) return true;
    const victim = [...still].sort((a, b) => a.slot.playback.priority - b.slot.playback.priority || a.seq - b.seq)[0];
    if (!victim || victim.slot.playback.priority > prio) return false;
    this.stopVoice(victim, 30);
    return true;
  }

  private buffer(url: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(url);
    if (!p) {
      p = (async () => {
        try {
          const r = await this.fetcher(url);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return await this.context.decodeAudioData(await r.arrayBuffer());
        } catch (e) {
          this.note(`can't load ${url}: ${String(e)}`);
          return null;
        }
      })();
      this.buffers.set(url, p);
    }
    return p;
  }

  private peakOf(buf: AudioBuffer): number {
    let p = this.peaks.get(buf);
    if (p == null) {
      p = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i]!));
      }
      this.peaks.set(buf, p);
    }
    return p;
  }

  /**
   * Build and start one voice: source → [low-pass] → gain → [panner] → out → bus. `xside` is
   * the crossfade side (0 near, 1 far) or null.
   */
  private async startVoice(
    h: Handle,
    slot: RuntimeSlot,
    entry: RuntimeEntry,
    opts: PlayOptions,
    xside: number | null,
    lineGainDb?: number,
  ): Promise<void> {
    const ctx = this.context;
    const bus = slotBus(slot);
    const nodes = this.buses.get(bus) ?? this.buses.get('effects')!;
    const fx = paramEffects(slot, h.params);
    const draw1 = this.random();
    const draw2 = this.random();
    const spreadDb = spread(slot.select.volume_spread_db, draw1);
    const spreadCents = spread(slot.select.pitch_spread_cents, draw2);
    const baseGain = (lineGainDb ?? entry.gain_db) + spreadDb;
    const baseRate = centsToRate(spreadCents);
    const out = ctx.createGain();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const hasBright = slot.params.some((p) => p.drives === 'brightness');
    const filter = hasBright ? ctx.createBiquadFilter() : null;
    if (filter) filter.type = 'lowpass';
    const three = slot.playback.space === 'three_d';
    const panner = three ? ctx.createPanner() : null;
    if (panner) {
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'linear';
      panner.rolloffFactor = 0; // attenuation is ours (attenuationGain), the panner only places
    }
    const chain: AudioNode[] = [...(filter ? [filter] : []), gain, ...(panner ? [panner] : []), out];
    for (let i = 0; i + 1 < chain.length; i++) chain[i]!.connect(chain[i + 1]!);
    out.connect(ducksUnderSpeech(bus, slot.playback.ducks_under_speech) ? nodes.ducked : nodes.dry);

    const v = new Voice(slot, entry, out, gain, filter, panner, baseRate, baseGain, this.seq++);
    v.xfade = xside == null ? 1 : xside;
    h.voices.push(v);
    this.voices.push(v);
    if (bus === 'voice') this.speechChanged(+1);

    const buf = await this.buffer(fileUrl(this.base, entry.file, this.ext));
    if (v.done) return;
    if (!buf) {
      this.silentLog(slot.key, 'load_failed');
      this.endVoice(h, v);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const region = loopRegionFor(entry, slot.music);
    if (opts.loop === false) {
      src.loop = false;
    } else if (region === 'whole' || opts.loop === true) {
      src.loop = true;
    } else if (region) {
      src.loop = true;
      src.loopStart = region.start;
      src.loopEnd = Number.isFinite(region.end) ? Math.min(region.end, buf.duration) : buf.duration;
    }
    if (h.zone) src.loop = true; // ambience beds always loop
    src.playbackRate.value = baseRate * (slot.playback.ignores_time_dilation ? 1 : this.dilation) * fx.pitch;
    src.connect(filter ?? gain);
    src.onended = () => this.endVoice(h, v);
    v.source = src;
    const when = Math.max(ctx.currentTime, opts.when ?? 0);
    v.startedAt = when;
    this.applyParams(h);
    if (h.position) this.applySpatial(h);
    const target = this.voiceGain(v, h);
    const fade = (opts.fadeInMs ?? 0) / 1000;
    gain.gain.setValueAtTime(fade > 0 ? 0 : target, when);
    if (fade > 0) gain.gain.linearRampToValueAtTime(target, when + fade);
    src.start(when);
    const total = baseGain + fx.volumeDb;
    this.log({
      t: Math.round(this.now()),
      slot: slot.key,
      // A dialogue line: `slot` is its bark pool, `line` the line key (coverage reads both).
      ...(lineGainDb != null ? { line: h.key, entry: undefined } : { entry: entry.index }),
      file: entry.file,
      bus,
      gain_db: Math.round(total * 100) / 100,
      peak_db: Math.round((gainToDb(this.peakOf(buf)) + total) * 100) / 100,
      ...(slot.stand_in ? { stand_in: true } : {}),
    });
  }

  private voiceGain(v: Voice, h: Handle): number {
    const fx = paramEffects(v.slot, h.params);
    let g = dbToGain(v.baseGain + fx.volumeDb) * v.bedGain * v.zoneGain;
    if (fx.crossfade != null) {
      const [near, far] = crossfadeGains(fx.crossfade);
      g *= v.xfade >= 1 ? far : near;
    }
    if (h.position && v.slot.playback.space === 'three_d') {
      g *= attenuationGain(v.slot.playback.attenuation, this.distanceCm(h.position));
    }
    return g;
  }

  /** Internal: re-apply a handle's parameters (gain, pitch, brightness). */
  applyParams(h: Handle): void {
    const t = this.context.currentTime;
    for (const v of h.voices) {
      if (v.done || !v.source) continue;
      const fx = paramEffects(v.slot, h.params);
      v.gain.gain.setTargetAtTime(this.voiceGain(v, h), t, 0.02);
      const rate = v.baseRate * fx.pitch * (v.slot.playback.ignores_time_dilation ? 1 : this.dilation);
      v.source.playbackRate.setTargetAtTime(rate, t, 0.02);
      if (v.filter && fx.brightness != null) v.filter.frequency.setTargetAtTime(brightnessToHz(fx.brightness), t, 0.02);
    }
  }

  /** Internal: place a handle's 3D voices and re-apply distance attenuation. */
  applySpatial(h: Handle): void {
    if (!h.position) return;
    const t = this.context.currentTime;
    for (const v of h.voices) {
      if (v.done) continue;
      if (v.panner) {
        v.panner.positionX.setValueAtTime(h.position[0], t);
        v.panner.positionY.setValueAtTime(h.position[1], t);
        v.panner.positionZ.setValueAtTime(h.position[2], t);
      }
      if (v.source) v.gain.gain.setTargetAtTime(this.voiceGain(v, h), t, 0.03);
    }
  }

  private distanceCm(p: readonly [number, number, number]): number {
    const l = this.listenerCm;
    return Math.hypot(p[0] * 100 - l[0], p[1] * 100 - l[1], p[2] * 100 - l[2]);
  }

  /** Internal: stop one voice with a fade. */
  stopVoice(v: Voice, fadeMs: number): void {
    if (v.done) return;
    const h = [...this.handles].find((x) => x.voices.includes(v));
    if (!v.source) {
      if (h) this.endVoice(h, v);
      return;
    }
    const t = this.context.currentTime;
    const f = Math.max(DEFAULT_FADE_S, fadeMs / 1000);
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.linearRampToValueAtTime(0, t + f);
    try {
      v.source.stop(t + f);
    } catch {
      if (h) this.endVoice(h, v);
    }
  }

  private endVoice(h: Handle, v: Voice): void {
    if (v.done) return;
    v.done = true;
    if (slotBus(v.slot) === 'voice') this.speechChanged(-1);
    try {
      v.out.disconnect();
    } catch {
      /* already disconnected */
    }
    this.voices = this.voices.filter((x) => x !== v);
    h.voiceEnded();
    if (!h.playing()) this.handles.delete(h);
  }

  /** Ducking: while anything plays on the voice bus, the ducked paths sit at `duck_db`. */
  private speechChanged(delta: number): void {
    const before = this.speechVoices;
    this.speechVoices = Math.max(0, this.speechVoices + delta);
    if ((before > 0) === (this.speechVoices > 0)) return;
    const on = this.speechVoices > 0;
    const t = this.context.currentTime;
    const { attack_ms, release_ms } = this.data.ducking;
    for (const [bus, n] of this.buses) {
      const target = on ? dbToGain(duckDb(this.data.ducking, bus)) : 1;
      const tc = Math.max(0.001, (on ? attack_ms : release_ms) / 1000 / 3);
      n.duck.gain.cancelScheduledValues(t);
      n.duck.gain.setTargetAtTime(target, t, tc);
    }
  }

  /** Whether speech is ducking the other buses now. */
  ducking(): boolean {
    return this.speechVoices > 0;
  }

  private syncListener(camera: ListenerLike): void {
    const e = camera.matrixWorld.elements;
    const l = this.context.listener;
    const t = this.context.currentTime;
    const px = e[12] ?? 0;
    const py = e[13] ?? 0;
    const pz = e[14] ?? 0;
    this.listenerCm = [px * 100, py * 100, pz * 100];
    if (l.positionX) {
      l.positionX.setValueAtTime(px, t);
      l.positionY.setValueAtTime(py, t);
      l.positionZ.setValueAtTime(pz, t);
      l.forwardX.setValueAtTime(-(e[8] ?? 0), t);
      l.forwardY.setValueAtTime(-(e[9] ?? 0), t);
      l.forwardZ.setValueAtTime(-(e[10] ?? 1), t);
      l.upX.setValueAtTime(e[4] ?? 0, t);
      l.upY.setValueAtTime(e[5] ?? 1, t);
      l.upZ.setValueAtTime(e[6] ?? 0, t);
    }
  }

  private updateZones(): void {
    if (this.data.zones.length === 0) return;
    const levels = zoneLevels(this.data.zones, this.listenerCm);
    for (const z of this.data.zones) {
      const level = levels.get(z.key) ?? 0;
      let h = this.zoneHandles.get(z.key);
      if (h && !h.playing() && h.silent == null && h.voices.length > 0 && h.voices.every((v) => v.done)) {
        this.zoneHandles.delete(z.key);
        h = undefined;
      }
      if (level > 0 && !h) {
        const slot = this.slot(z.slot);
        if (!slot) continue;
        const nh = this.start(slot.key, { loop: true, fadeInMs: 200 }, null) as Handle;
        nh.zone = z.key;
        for (const v of nh.voices) v.zoneGain = level;
        if (nh.silent == null) this.zoneHandles.set(z.key, nh);
      } else if (h) {
        if (level <= 0) {
          h.stop(300);
          this.zoneHandles.delete(z.key);
        } else {
          for (const v of h.voices) v.zoneGain = level;
          this.applyParams(h);
        }
      }
    }
  }

  /** Shared beds: of the voices in one `shared_bed` group, only the nearest N are heard. */
  private updateBeds(): void {
    const groups = new Map<string, { h: Handle; d: number; n: number }[]>();
    for (const h of this.handles) {
      const bed = h.voices[0]?.slot.playback.shared_bed;
      if (!bed || !h.position) continue;
      const g = groups.get(bed.group) ?? [];
      g.push({ h, d: this.distanceCm(h.position), n: bed.nearest_n });
      groups.set(bed.group, g);
    }
    for (const g of groups.values()) {
      g.sort((a, b) => a.d - b.d);
      g.forEach(({ h, n }, i) => {
        const want = i < Math.max(1, n) ? 1 : 0;
        for (const v of h.voices) {
          if (v.bedGain !== want) {
            v.bedGain = want;
            if (v.source) v.gain.gain.setTargetAtTime(this.voiceGain(v, h), this.context.currentTime, 0.1);
          }
        }
      });
    }
  }

  private tickDialogue(): void {
    const out: DialogueAction[] = [];
    this.dialogue.update(this.now(), out);
    this.runDialogue(out);
  }

  private runDialogue(actions: DialogueAction[]): void {
    for (const a of actions) {
      if (a.kind === 'stop') {
        if (this.lineHandle && keysEqual(this.lineHandle.key, a.line.key)) {
          this.lineHandle.stop(a.reason === 'end' ? 0 : 80);
          this.lineHandle = null;
        }
        if (this.shownSubtitle && keysEqual(this.shownSubtitle.key, a.line.key)) {
          const hide: SubtitleEvent = { ...this.shownSubtitle, kind: 'hide' };
          this.shownSubtitle = null;
          this.emitSubtitle(hide);
        }
      } else {
        this.startLine(a.line, a.durationMs);
      }
    }
    // Wake up when the current line should end, even if the game doesn't call update().
    if (this.dialogueTimer) clearTimeout(this.dialogueTimer);
    this.dialogueTimer = null;
    if (this.dialogue.speaking() && typeof setTimeout !== 'undefined') {
      const line = this.dialogue.speaking()!;
      const ms = this.dialogue.durationOf(line);
      this.dialogueTimer = setTimeout(() => this.tickDialogue(), ms + 5);
    }
  }

  private startLine(line: RuntimeLine, durationMs: number): void {
    const hasAudio = line.file != null && line.file !== '';
    if (hasAudio) {
      const slot = this.slot(line.slot) ?? {
        key: line.slot,
        category: 'dialogue' as const,
        bus: 'voice' as const,
        playback: { space: 'two_d' as const, priority: 200, ignores_time_dilation: true },
        select: { no_repeat: 0, pitch_spread_cents: 0, volume_spread_db: 0, cooldown_ms: 0 },
        sub_pools: [],
        params: [],
        stings: [],
        load: 'lazy' as const,
        stand_in: line.stand_in,
        entries: [],
      };
      const lineSlot: RuntimeSlot = { ...slot, select: { ...slot.select, pitch_spread_cents: 0, volume_spread_db: 0 }, stand_in: line.stand_in };
      const entry: RuntimeEntry = { index: 0, role: 'variant', file: line.file!, gain_db: line.gain_db, duration_ms: line.duration_ms };
      const h = new Handle(this, line.key, 0, null, undefined);
      this.handles.add(h);
      this.lineHandle = h;
      void this.startVoice(h, lineSlot, entry, { loop: false }, null, line.gain_db);
    } else {
      this.log({ t: Math.round(this.now()), slot: line.slot, line: line.key, silent: 'no_audio' });
    }
    const mode = this.data.subtitles.mode;
    const show = mode === 'on' || mode === 'other' || (mode === 'no_audio_only' && !hasAudio);
    if (show) {
      const e: SubtitleEvent = {
        kind: 'show',
        key: line.key,
        speaker: this.data.subtitles.speaker_tags ? line.speaker : null,
        text: this.strings[line.key] ?? line.text,
        durationMs,
        noAudio: !hasAudio,
      };
      this.shownSubtitle = e;
      this.emitSubtitle(e);
    }
  }

  private emitSubtitle(e: SubtitleEvent): void {
    for (const cb of this.subtitleListeners) {
      try {
        cb(e);
      } catch (err) {
        console.error(LOG_CHANNEL, 'subtitle listener failed', err);
      }
    }
  }
}
