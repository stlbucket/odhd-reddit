/**
 * The recogniser (docs/plan-voice.md, V0): sherpa-onnx's keyword spotter, built for the browser, with a small English
 * model inside it (`public/voice/`, whose README says where each file is from and how it was built). It runs on the
 * device: what it is fed goes nowhere else. Nothing here is fetched until `loadRecogniser` is called, and this module
 * is itself loaded on first use (`import()`), so a player who never asks for it downloads none of it.
 *
 * It is not fed the microphone as it comes: the sound is cut into utterances first (segment.ts), and each is tried
 * by itself (`LEADS_S`).
 *
 * The spotter runs in a worker (`public/voice/kws-worker.js`, V1): the cutting and the resampling are cheap and
 * stay here, each utterance is handed over, and its answer comes back a moment later.
 */
import { keywordsFile } from './phrases';
import { Resampler } from './resample';
import { Segmenter, type SegmentStats } from './segment';

/** What the model wants: 16 kHz, one channel. */
export const MODEL_RATE = 16000;
/** The worker, which loads the spotter's own script and the compiled runtime; the runtime fetches its `.wasm` and `.data` itself. */
const WORKER = 'kws-worker.js';
const READY_MS = 90000;
/**
 * Each utterance (segment.ts) is given to a fresh start of the spotter with this much silence put before it, and
 * then, if nothing was heard, again with the next: how much silence comes first changes what it hears, and three
 * tries hear 48 phrases of 52 where one hears 40 (four synthesised voices, 2026-12-04). One endless stream heard 32.
 */
export const LEADS_S: readonly number[] = [0.2, 0.5, 0.8];
/** Silence put after an utterance: the spotter answers only once a phrase is followed by quiet, and this spares waiting for it. */
export const TAIL_S = 0.8;

/** What the spotter made of one utterance: the phrase's name (phrases.ts `nameOf`), or '' for none; how often it tried and how long that took, in the worker. */
export interface Answer {
  name: string;
  tries: number;
  workMs: number;
}

/** One stretch of listening: feed it sound as it comes; every utterance in it is answered, a moment later, through `open`'s function. */
export interface Listener {
  feed(samples: Float32Array, rate: number): void;
  /** How the sound was cut up so far; null before any came. */
  stats(): SegmentStats | null;
  close(): void;
}
export interface Recogniser {
  open(answer: (a: Answer) => void): Listener;
  /** How long it took from asking to being able to listen. */
  readyMs: number;
  /** The files the worker fetched, as its own thread lists them (the page's list has only the worker's script). */
  fetched: readonly Fetched[];
}
export interface Fetched {
  name: string;
  transferSize?: number;
  encodedBodySize?: number;
  decodedBodySize?: number;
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

type FromWorker = { type: 'ready'; fetched?: Fetched[] } | { type: 'failed'; why: string } | { type: 'log'; line: string } | { type: 'answer'; id: number; keyword: string; tries: number; ms: number };

function load(doc: Document, win: Window): Promise<Recogniser> {
  const base = new URL('voice/', doc.baseURI).href;
  const began = win.performance.now();
  return new Promise<Recogniser>((done, fail) => {
    const Make = (win as unknown as { Worker?: typeof Worker }).Worker;
    if (!Make) return fail(new Error('this browser has no workers'));
    const worker = new Make(base + WORKER);
    const waiting = new Map<number, (a: Answer) => void>();
    let next = 0;
    const give = (sound: Float32Array, answer: (a: Answer) => void): void => {
      const id = next++;
      waiting.set(id, answer);
      worker.postMessage({ type: 'utterance', id, sound }, [sound.buffer]);
    };
    const stop = (why: string): void => {
      win.clearTimeout(late);
      worker.terminate();
      loading = null; // the next asking starts again
      fail(new Error(why));
    };
    const late = win.setTimeout(() => stop(`not ready in ${READY_MS / 1000} s`), READY_MS);
    worker.onerror = (ev) => stop(`the worker failed: ${ev.message || 'it could not be loaded'}`);
    worker.onmessage = (ev: MessageEvent<FromWorker>) => {
      const m = ev.data;
      if (m.type === 'log') console.info(`[voice] ${m.line}`);
      else if (m.type === 'failed') stop(m.why);
      else if (m.type === 'ready') {
        win.clearTimeout(late);
        done({ readyMs: win.performance.now() - began, fetched: m.fetched ?? [], open: (answer) => listener(give, answer) });
      } else {
        const answer = waiting.get(m.id);
        waiting.delete(m.id);
        answer?.({ name: m.keyword, tries: m.tries, workMs: m.ms });
      }
    };
    worker.postMessage({ type: 'init', base, config: spotterConfig(keywordsFile()), leads: LEADS_S, tail: TAIL_S });
  });
}

function listener(give: (sound: Float32Array, answer: (a: Answer) => void) => void, answer: (a: Answer) => void): Listener {
  let segmenter: Segmenter | null = null;
  let open = true;
  return {
    feed(samples, rate) {
      if (!open) return;
      if (segmenter?.rate !== rate) segmenter = new Segmenter(rate);
      const utterance = segmenter.feed(samples);
      if (!utterance) return;
      give(new Resampler(rate, MODEL_RATE).feed(utterance), (a) => {
        if (open) answer(a);
      });
    },
    stats: () => segmenter?.stats ?? null,
    close() {
      open = false;
    },
  };
}
