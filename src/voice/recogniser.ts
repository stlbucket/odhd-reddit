/**
 * The recogniser (docs/plan-voice.md, V0): sherpa-onnx's keyword spotter, built for the browser, with a small English
 * model inside it (`public/voice/`, whose README says where each file is from and how it was built). It runs on the
 * device: what it is fed goes nowhere else. Nothing here is fetched until `loadRecogniser` is called, and this module
 * is itself loaded on first use (`import()`), so a player who never asks for it downloads none of it.
 *
 * V0 runs it on the page's own thread, to measure what that costs; a worker is V1's.
 */
import { keywordsFile } from './phrases';
import { Resampler } from './resample';

/** What the model wants: 16 kHz, one channel. */
export const MODEL_RATE = 16000;
/** The spotter's own script (the config's layout) and the compiled runtime; the runtime fetches its `.wasm` and `.data` itself. */
const SCRIPTS = ['sherpa-onnx-kws.js', 'sherpa-onnx-wasm-kws-main.js'];
const READY_MS = 90000;
/**
 * The spotter goes stale on sound that never ends: fed one long stream it heard a third of the phrases it hears when
 * each starts it afresh (four synthesised voices, 2026-12-04). So it is started again once it has been quiet this
 * long after a sound. Under about 0.5 s it is cut off before it has answered, and hears next to nothing.
 */
export const FRESH_AFTER_QUIET_S = 0.8;
/** A level, 0 to 1, under which a stretch counts as quiet. */
export const QUIET = 0.05;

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
  let stream: KwsStream | null = kws.createStream();
  let resampler: Resampler | null = null;
  let quiet = 0;
  let stale = false;
  return {
    feed(samples, rate) {
      if (!stream) return [];
      const heard: string[] = [];
      let peak = 0;
      for (const v of samples) peak = Math.max(peak, Math.abs(v));
      if (peak >= QUIET) {
        quiet = 0;
        stale = true;
      } else if (stale && (quiet += samples.length / rate) >= FRESH_AFTER_QUIET_S) {
        kws.reset(stream);
        stale = false;
      }
      if (resampler?.from !== rate) resampler = new Resampler(rate, MODEL_RATE);
      stream.acceptWaveform(MODEL_RATE, resampler.feed(samples));
      while (kws.isReady(stream)) {
        kws.decode(stream);
        const { keyword } = kws.getResult(stream);
        if (keyword) {
          heard.push(keyword);
          kws.reset(stream); // or it answers the same phrase again
          stale = false;
        }
      }
      return heard;
    },
    close() {
      stream?.free();
      stream = null;
    },
  };
}
