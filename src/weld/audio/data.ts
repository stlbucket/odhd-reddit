/**
 * `AudioRuntimeData` v1: the one file the runtime reads (`public/audio/weld-audio.json`).
 * Normative: Weld's `docs/contracts/audio.md` §11 and `weld_spec::audio_runtime`. Readers refuse
 * `schema > 1` and ignore fields they don't know; enum values from a newer Weld read as `other`.
 */

export const AUDIO_RUNTIME_SCHEMA = 1;
export const AUDIO_RUNTIME_FILE = 'weld-audio.json';
/** The sample rate of every derived master (loop points and cues are in these samples). */
export const MASTER_SAMPLE_RATE = 48_000;

export type AudioBus = 'master' | 'effects' | 'music' | 'voice' | 'ambience' | 'ui' | 'other';
export const BUSES: readonly AudioBus[] = ['master', 'effects', 'music', 'voice', 'ambience', 'ui'];
export type AudioCategory = 'music' | 'sting' | 'dialogue' | 'sfx' | 'ambience' | 'ui' | 'other';
export type ParamDrive = 'volume' | 'pitch' | 'brightness' | 'sub_pool' | 'crossfade' | 'other';
export type AudioSpace = 'two_d' | 'three_d' | 'other';
export type Falloff = 'linear' | 'log' | 'inverse' | 'custom' | 'other';
export type MusicForm = 'song' | 'loop' | 'intro_loop' | 'sting' | 'other';
export type LoadPolicy = 'eager' | 'lazy' | 'other';
export type EntryRole = 'variant' | 'intro' | 'loop' | 'sting' | 'other';
export type OnBusy = 'drop' | 'queue' | 'other';
export type SubtitleMode = 'on' | 'off' | 'no_audio_only' | 'other';

export interface SubPool {
  name: string;
  weight?: number | null;
}

export interface SelectRules {
  no_repeat: number;
  pitch_spread_cents: number;
  volume_spread_db: number;
  cooldown_ms: number;
  sub_pool_by?: string | null;
}

export interface ParamSpec {
  name: string;
  range: [number, number];
  drives: ParamDrive;
  curve?: [number, number][];
  note?: string;
}

export interface Attenuation {
  radius_cm: number;
  falloff: Falloff;
  curve?: [number, number][];
}

export interface SharedBed {
  group: string;
  nearest_n: number;
}

export interface PlaybackSpec {
  space: AudioSpace;
  attenuation?: Attenuation | null;
  max_voices?: number | null;
  priority: number;
  bus?: AudioBus | null;
  shared_bed?: SharedBed | null;
  ignores_time_dilation: boolean;
  ducks_under_speech?: boolean | null;
}

export interface LoopPoints {
  start_sample: number;
  end_sample: number;
}

export interface MusicCue {
  name: string;
  sample: number;
}

export interface MusicSpec {
  form: MusicForm;
  bpm?: number | null;
  meter?: string | null;
  grid_offset_ms?: number | null;
  loop?: LoopPoints | null;
  intro_end_sample?: number | null;
  cues?: MusicCue[];
  phrase_bars?: number | null;
}

export interface RuntimeEntry {
  index: number;
  sub_pool?: string | null;
  role: EntryRole;
  /** `audio/Door/Slam/00`: the runtime adds `.webm` or `.m4a` (a file with an extension is used as is). */
  file: string;
  gain_db: number;
  duration_ms: number;
  loop?: LoopPoints | null;
}

export interface RuntimeSlot {
  key: string;
  category: AudioCategory;
  bus: AudioBus;
  playback: PlaybackSpec;
  select: SelectRules;
  sub_pools: SubPool[];
  params: ParamSpec[];
  music?: MusicSpec | null;
  stings: string[];
  load: LoadPolicy;
  stand_in: boolean;
  entries: RuntimeEntry[];
}

export interface Interrupt {
  outranks: string[];
  wait_ms: number;
  on_busy: OnBusy;
}

export interface Conversation {
  id: string;
  order: number;
}

export interface RuntimeLine {
  key: string;
  slot: string;
  speaker: string;
  text: string;
  priority: number;
  interrupt: Interrupt;
  cooldown_ms?: number | null;
  conversation?: Conversation | null;
  file?: string | null;
  gain_db: number;
  duration_ms: number;
  stand_in: boolean;
}

export interface AmbienceZone {
  key: string;
  slot: string;
  /** World position in cm (the web scene's units × 100). */
  center: [number, number, number];
  radius_cm: number;
  fade_cm: number;
  follows?: string | null;
}

export interface RuntimeBus {
  bus: AudioBus;
  parent?: AudioBus | null;
  volume: number;
}

export interface DuckingSpec {
  duck_db: Record<string, number>;
  attack_ms: number;
  release_ms: number;
}

export interface LimiterSpec {
  ceiling_db: number;
}

export interface SubtitleDefaults {
  mode: SubtitleMode;
  chars_per_second: number;
  min_ms: number;
  speaker_tags: boolean;
}

export interface AudioRuntimeData {
  schema: number;
  engine: string;
  generated_at: string;
  generator: string;
  buses: RuntimeBus[];
  ducking: DuckingSpec;
  limiter: LimiterSpec;
  subtitles: SubtitleDefaults;
  slots: RuntimeSlot[];
  lines: RuntimeLine[];
  zones: AmbienceZone[];
}

export class RuntimeDataError extends Error {
  override name = 'RuntimeDataError';
}

type Obj = Record<string, unknown>;

function obj(v: unknown): Obj {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
}
function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function num(v: unknown, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}
function str(v: unknown, d = ''): string {
  return typeof v === 'string' ? v : d;
}
function bool(v: unknown, d: boolean): boolean {
  return typeof v === 'boolean' ? v : d;
}
function optStr(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}
function oneOf<T extends string>(v: unknown, known: readonly T[], d: T, other: T): T {
  if (typeof v !== 'string') return d;
  return (known as readonly string[]).includes(v) ? (v as T) : other;
}
function pair(v: unknown, d: [number, number]): [number, number] {
  const a = arr(v);
  return [num(a[0], d[0]), num(a[1], d[1])];
}
function points(v: unknown): [number, number][] {
  return arr(v).map((p) => pair(p, [0, 0]));
}
function loopPoints(v: unknown): LoopPoints | null {
  if (v == null) return null;
  const o = obj(v);
  return { start_sample: num(o.start_sample, 0), end_sample: num(o.end_sample, 0) };
}

const BUS_NAMES = ['master', 'effects', 'music', 'voice', 'ambience', 'ui'] as const;
const bus = (v: unknown, d: AudioBus = 'effects'): AudioBus => oneOf<AudioBus>(v, BUS_NAMES, d, 'other');

/** The bus a category plays on when the slot doesn't say. */
export function defaultBus(category: AudioCategory): AudioBus {
  switch (category) {
    case 'music':
    case 'sting':
      return 'music';
    case 'dialogue':
      return 'voice';
    case 'ambience':
      return 'ambience';
    case 'ui':
      return 'ui';
    default:
      return 'effects';
  }
}

function parseSlot(v: unknown): RuntimeSlot {
  const o = obj(v);
  const category = oneOf<AudioCategory>(
    o.category,
    ['music', 'sting', 'dialogue', 'sfx', 'ambience', 'ui'],
    'sfx',
    'other',
  );
  const pb = obj(o.playback);
  const att = pb.attenuation == null ? null : obj(pb.attenuation);
  const bed = pb.shared_bed == null ? null : obj(pb.shared_bed);
  const sel = obj(o.select);
  const music = o.music == null ? null : obj(o.music);
  return {
    key: str(o.key),
    category,
    bus: bus(o.bus, defaultBus(category)),
    playback: {
      space: oneOf<AudioSpace>(pb.space, ['two_d', 'three_d'], 'two_d', 'other'),
      attenuation: att
        ? {
            radius_cm: num(att.radius_cm, 0),
            falloff: oneOf<Falloff>(att.falloff, ['linear', 'log', 'inverse', 'custom'], 'linear', 'other'),
            curve: points(att.curve),
          }
        : null,
      max_voices: typeof pb.max_voices === 'number' ? pb.max_voices : null,
      priority: num(pb.priority, 128),
      bus: pb.bus == null ? null : bus(pb.bus),
      shared_bed: bed ? { group: str(bed.group), nearest_n: num(bed.nearest_n, 1) } : null,
      ignores_time_dilation: bool(pb.ignores_time_dilation, false),
      ducks_under_speech: typeof pb.ducks_under_speech === 'boolean' ? pb.ducks_under_speech : null,
    },
    select: {
      no_repeat: num(sel.no_repeat, 0),
      pitch_spread_cents: num(sel.pitch_spread_cents, 0),
      volume_spread_db: num(sel.volume_spread_db, 0),
      cooldown_ms: num(sel.cooldown_ms, 0),
      sub_pool_by: optStr(sel.sub_pool_by),
    },
    sub_pools: arr(o.sub_pools).map((p) => {
      const q = obj(p);
      return { name: str(q.name), weight: typeof q.weight === 'number' ? q.weight : null };
    }),
    params: arr(o.params).map((p) => {
      const q = obj(p);
      return {
        name: str(q.name),
        range: pair(q.range, [0, 1]),
        drives: oneOf<ParamDrive>(q.drives, ['volume', 'pitch', 'brightness', 'sub_pool', 'crossfade'], 'volume', 'other'),
        curve: points(q.curve),
        note: str(q.note),
      };
    }),
    music: music
      ? {
          form: oneOf<MusicForm>(music.form, ['song', 'loop', 'intro_loop', 'sting'], 'song', 'other'),
          bpm: typeof music.bpm === 'number' ? music.bpm : null,
          meter: optStr(music.meter),
          grid_offset_ms: typeof music.grid_offset_ms === 'number' ? music.grid_offset_ms : null,
          loop: loopPoints(music.loop),
          intro_end_sample: typeof music.intro_end_sample === 'number' ? music.intro_end_sample : null,
          cues: arr(music.cues).map((c) => ({ name: str(obj(c).name), sample: num(obj(c).sample, 0) })),
          phrase_bars: typeof music.phrase_bars === 'number' ? music.phrase_bars : null,
        }
      : null,
    stings: arr(o.stings).map((s) => str(s)),
    load: oneOf<LoadPolicy>(o.load, ['eager', 'lazy'], 'lazy', 'other'),
    stand_in: bool(o.stand_in, false),
    entries: arr(o.entries).map((e) => {
      const q = obj(e);
      return {
        index: num(q.index, 0),
        sub_pool: optStr(q.sub_pool),
        role: oneOf<EntryRole>(q.role, ['variant', 'intro', 'loop', 'sting'], 'variant', 'other'),
        file: str(q.file),
        gain_db: num(q.gain_db, 0),
        duration_ms: num(q.duration_ms, 0),
        loop: loopPoints(q.loop),
      };
    }),
  };
}

function parseLine(v: unknown): RuntimeLine {
  const o = obj(v);
  const i = obj(o.interrupt);
  const c = o.conversation == null ? null : obj(o.conversation);
  return {
    key: str(o.key),
    slot: str(o.slot),
    speaker: str(o.speaker),
    text: str(o.text),
    priority: num(o.priority, 128),
    interrupt: {
      outranks: arr(i.outranks).map((s) => str(s)),
      wait_ms: num(i.wait_ms, 0),
      on_busy: oneOf<OnBusy>(i.on_busy, ['drop', 'queue'], 'drop', 'other'),
    },
    cooldown_ms: typeof o.cooldown_ms === 'number' ? o.cooldown_ms : null,
    conversation: c ? { id: str(c.id), order: num(c.order, 0) } : null,
    file: optStr(o.file),
    gain_db: num(o.gain_db, 0),
    duration_ms: num(o.duration_ms, 0),
    stand_in: bool(o.stand_in, false),
  };
}

/** One slot as the selection test vectors and the runtime see it (defaults filled in). */
export function parseSlotJson(v: unknown): RuntimeSlot {
  return parseSlot(v);
}

/**
 * Read a `weld-audio.json` document. Throws [`RuntimeDataError`] for a newer schema or a
 * document that isn't runtime data at all; everything else is defaulted and ignored per the
 * contract (unknown fields, unknown enum values read as `other`).
 */
export function parseRuntimeData(json: unknown): AudioRuntimeData {
  const o = obj(json);
  const schema = num(o.schema, NaN);
  if (!Number.isFinite(schema)) throw new RuntimeDataError('not Weld audio runtime data: no `schema`');
  if (schema > AUDIO_RUNTIME_SCHEMA) {
    throw new RuntimeDataError(
      `weld-audio.json is schema ${schema}; this runtime reads ${AUDIO_RUNTIME_SCHEMA}: update Weld's audio runtime in this game`,
    );
  }
  const duck = obj(o.ducking);
  const subs = obj(o.subtitles);
  const duckDb: Record<string, number> = {};
  const rawDuck = o.ducking === undefined ? { music: -8, ambience: -6, effects: -3 } : obj(duck.duck_db);
  for (const [k, v] of Object.entries(rawDuck)) duckDb[k] = num(v, 0);
  return {
    schema,
    engine: str(o.engine),
    generated_at: str(o.generated_at),
    generator: str(o.generator),
    buses: arr(o.buses).map((b) => {
      const q = obj(b);
      return { bus: bus(q.bus), parent: q.parent == null ? null : bus(q.parent), volume: num(q.volume, 1) };
    }),
    ducking: { duck_db: duckDb, attack_ms: num(duck.attack_ms, 80), release_ms: num(duck.release_ms, 400) },
    limiter: { ceiling_db: num(obj(o.limiter).ceiling_db, -1) },
    subtitles: {
      mode: oneOf<SubtitleMode>(subs.mode, ['on', 'off', 'no_audio_only'], 'on', 'other'),
      chars_per_second: num(subs.chars_per_second, 15),
      min_ms: num(subs.min_ms, 1500),
      speaker_tags: bool(subs.speaker_tags, true),
    },
    slots: arr(o.slots).map(parseSlot),
    lines: arr(o.lines).map(parseLine),
    zones: arr(o.zones).map((z) => {
      const q = obj(z);
      const c = arr(q.center);
      return {
        key: str(q.key),
        slot: str(q.slot),
        center: [num(c[0], 0), num(c[1], 0), num(c[2], 0)] as [number, number, number],
        radius_cm: num(q.radius_cm, 0),
        fade_cm: num(q.fade_cm, 0),
        follows: optStr(q.follows),
      };
    }),
  };
}

/** An empty data set: every key is silent (no `weld-audio.json` yet). */
export function emptyRuntimeData(): AudioRuntimeData {
  return parseRuntimeData({
    schema: AUDIO_RUNTIME_SCHEMA,
    buses: BUSES.map((b) => ({ bus: b, parent: b === 'master' ? null : 'master', volume: 1 })),
    slots: [],
  });
}

/** Keys match case-insensitively (ASCII). */
export function keysEqual(a: string, b: string): boolean {
  return a.length === b.length && a.toLowerCase() === b.toLowerCase();
}

/** `weld_spec::audio_key_problem`. */
export function keyProblem(key: string): string | null {
  if (key === '') return 'a key is `Group.Name`';
  const segs = key.split('.');
  if (segs.length < 2) return `\`${key}\` needs a group: \`Group.Name\``;
  if (segs.some((s) => !/^[A-Za-z0-9_]+$/.test(s))) {
    return `\`${key}\`: each dot-separated part is letters, digits or \`_\``;
  }
  return null;
}

/** `AudioRuntimeData::problems`: every problem a reader would trip on (empty = valid). */
export function problems(d: AudioRuntimeData): string[] {
  const out: string[] = [];
  if (d.schema !== AUDIO_RUNTIME_SCHEMA) out.push(`schema ${d.schema} is not ${AUDIO_RUNTIME_SCHEMA}`);
  if (!d.buses.some((b) => b.bus === 'master')) out.push('no master bus');
  const keys = new Set<string>();
  for (const s of d.slots) {
    const p = keyProblem(s.key);
    if (p) out.push(p);
    const k = s.key.toLowerCase();
    if (keys.has(k)) out.push(`slot \`${s.key}\` appears twice`);
    keys.add(k);
    const idx = new Set<number>();
    for (const e of s.entries) {
      if (idx.has(e.index)) out.push(`${s.key}: entry ${e.index} appears twice`);
      idx.add(e.index);
      if (e.sub_pool != null && !s.sub_pools.some((sp) => sp.name === e.sub_pool)) {
        out.push(`${s.key}: entry ${e.index} names unknown sub-pool \`${e.sub_pool}\``);
      }
    }
  }
  const lkeys = new Set<string>();
  for (const l of d.lines) {
    const k = l.key.toLowerCase();
    if (lkeys.has(k)) out.push(`line \`${l.key}\` appears twice`);
    lkeys.add(k);
    if (!keys.has(l.slot.toLowerCase())) out.push(`line \`${l.key}\`: no slot \`${l.slot}\``);
  }
  for (const z of d.zones) {
    if (!keys.has(z.slot.toLowerCase())) out.push(`zone \`${z.key}\`: no slot \`${z.slot}\``);
  }
  return out;
}

/** `SubtitleDefaults::duration_ms`: the audio's length, else reading speed with a minimum. */
export function subtitleDurationMs(s: SubtitleDefaults, text: string, audioMs: number | null): number {
  if (audioMs != null) return audioMs;
  const chars = [...text].length;
  const ms = Math.ceil((chars / Math.max(1, s.chars_per_second)) * 1000);
  return Math.max(ms, s.min_ms);
}
