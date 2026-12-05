/**
 * The recogniser (docs/plan-voice.md, V0): sherpa-onnx's keyword spotter, built for the browser, with a small English
 * model inside it (`public/voice/`, whose README says where each file is from and how it was built). It runs on the
 * device: what it is fed goes nowhere else. Nothing here is fetched until `loadRecogniser` is called, and this module
 * is itself loaded on first use (`import()`), so a player who never asks for it downloads none of it.
 *
 * It is not fed the microphone as it comes: the sound is cut into utterances first (segment.ts), and each is tried
 * by itself (`LEADS_S`).
 *
 * V0 runs it on the page's own thread, to measure what that costs; a worker is V1's.
 */
import { keywordsFile } from './phrases';
import { Resampler } from './resample';
import { Segmenter, type SegmentStats } from './segment';

/** What the model wants: 16 kHz, one channel. */
export const MODEL_RATE = 16000;
/** The spotter's own script (the config's layout) and the compiled runtime; the runtime fetches its `.wasm` and `.data` itself. */
const SCRIPTS = ['sherpa-onnx-kws.js', 'sherpa-onnx-wasm-kws-main.js'];
const READY_MS = 90000;
/**
 * Each utterance (segment.ts) is given to a fresh start of the spotter with this much silence put before it, and
 * then, if nothing was heard, again with the next: how much silence comes first changes what it hears, and three
 * tries hear 48 phrases of 52 where one hears 40 (four synthesised voices, 2026-12-04). One endless stream heard 32.
 */
export const LEADS_S: readonly number[] = [0.2, 0.5, 0.8];
/** Silence put after an utterance: the spotter answers only once a phrase is followed by quiet, and this spares waiting for it. */
export const TAIL_S = 0.8;

interface KwsStream {
  acceptWaveform(rate: number, samples: Float32Array): void;
  free(): void;
}
interface Kws {
  createStream(): KwsStream;
  isReady(s: KwsStream): boolean;
  decode(s: KwsStream): void;
  reset(s: KwsStream): void;
  getResult(s: KwsStream): { keyword: string };
}
type Glue = { Module?: Record<string, unknown>; createKws?: (module: unknown, config: unknown) => Kws };

/** One stretch of listening: feed it sound, it answers the phrases it has just heard (their names: phrases.ts `nameOf`). */
export interface Listener {
  feed(samples: Float32Array, rate: number): string[];
  /** How the sound was cut up so far; null before any came. */
  stats(): SegmentStats | null;
  close(): void;
}
export interface Recogniser {
  open(): Listener;
  /** How long it took from asking to being able to listen. */
  readyMs: number;
}

function script(doc: Document, src: string): Promise<void> {
  return new Promise((done, fail) => {
    const el = doc.createElement('script');
    el.src = src;
    el.onload = () => done();
    el.onerror = () => fail(new Error(`could not load ${src}`));
    doc.head.appendChild(el);
  });
}

/** The spotter's settings: the model's files as the runtime's own file system has them, and what to listen for. */
export function spotterConfig(keywords: string): Record<string, unknown> {
  const name = (part: string): string => `./${part}-epoch-12-avg-2-chunk-16-left-64.onnx`;
  return {
    featConfig: { samplingRate: MODEL_RATE, featureDim: 80 },
    modelConfig: { transducer: { encoder: name('encoder'), decoder: name('decoder'), joiner: name('joiner') }, tokens: './tokens.txt', provider: 'cpu', modelType: '', numThreads: 1, debug: 0, modelingUnit: 'bpe', bpeVocab: '' },
    maxActivePaths: 4,
    numTrailingBlanks: 1,
    keywordsScore: 1.0,
    keywordsThreshold: 0.25,
    // given as text, not as a file: the runtime's file system has only the model
    keywords: '',
    keywordsBuf: keywords,
    keywordsBufSize: new TextEncoder().encode(keywords).length,
  };
}

let loading: Promise<Recogniser> | null = null;

/** Fetch the recogniser and make it ready: once a page, however often it is asked. Rejects with why when it cannot. */
export function loadRecogniser(doc: Document, win: Window): Promise<Recogniser> {
  return (loading ??= load(doc, win).catch((e: unknown) => {
    loading = null;
    throw e;
  }));
}

function load(doc: Document, win: Window): Promise<Recogniser> {
  const base = new URL('voice/', doc.baseURI).href;
  const glue = win as unknown as Glue;
  const began = win.performance.now();
  return new Promise<Recogniser>((done, fail) => {
    const late = win.setTimeout(() => fail(new Error(`not ready in ${READY_MS / 1000} s`)), READY_MS);
    glue.Module = {
      locateFile: (file: string) => base + file,
      print: () => undefined,
      printErr: (line: string) => console.info(`[voice] ${line}`),
      onAbort: (why: unknown) => fail(new Error(`the runtime stopped: ${String(why)}`)),
      onRuntimeInitialized: () => {
        try {
          const kws = glue.createKws!(glue.Module, spotterConfig(keywordsFile()));
          win.clearTimeout(late);
          done({ readyMs: win.performance.now() - began, open: () => listener(kws) });
        } catch (e) {
          fail(e instanceof Error ? e : new Error(String(e)));
        }
      },
    };
    // in order: the runtime's script starts the runtime as it loads
    SCRIPTS.reduce((before, file) => before.then(() => script(doc, base + file)), Promise.resolve()).catch(fail);
  });
}

function listener(kws: Kws): Listener {
  let segmenter: Segmenter | null = null;
  let open = true;
  /** One try: the utterance on a fresh start, silence before and after. The phrase's name, or none. */
  const tryWith = (sound: Float32Array, lead: number): string => {
    const before = Math.round(lead * MODEL_RATE);
    const all = new Float32Array(before + sound.length + Math.round(TAIL_S * MODEL_RATE));
    all.set(sound, before);
    const stream = kws.createStream();
    try {
      stream.acceptWaveform(MODEL_RATE, all);
      while (kws.isReady(stream)) {
        kws.decode(stream);
        const { keyword } = kws.getResult(stream);
        if (keyword) return keyword;
      }
      return '';
    } finally {
      stream.free();
    }
  };
  return {
    feed(samples, rate) {
      if (!open) return [];
      if (segmenter?.rate !== rate) segmenter = new Segmenter(rate);
      const utterance = segmenter.feed(samples);
      if (!utterance) return [];
      const sound = new Resampler(rate, MODEL_RATE).feed(utterance);
      for (const lead of LEADS_S) {
        const heard = tryWith(sound, lead);
        if (heard) return [heard];
      }
      return [];
    },
    stats: () => segmenter?.stats ?? null,
    close() {
      open = false;
    },
  };
}
