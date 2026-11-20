/**
 * Weld's audio runtime for three.js games (Web Audio). Weld vendors it into the game at
 * `src/weld/audio/`, so the game's commit pins its version. Source: Weld's `runtime/audio/web/`;
 * don't edit the vendored copy (Weld replaces it when the runtime updates).
 *
 * The dev-only audition hook (`window.__weldAudio`) is `./audition`, imported on its own.
 */
export const WELD_AUDIO_RUNTIME_VERSION = '0.5.0';

export * from './data';
export { selectEntry, newSelectionState, entryWeight } from './select';
export type { SelectionState, Selection, SilentReason } from './select';
export { evalCurve, paramEffects, brightnessToHz, crossfadeGains, subPoolFor } from './params';
export type { ParamEffects } from './params';
export {
  attenuationGain,
  centsToRate,
  dbToGain,
  gainToDb,
  duckDb,
  ducksUnderSpeech,
  zoneLevel,
  zoneLevels,
} from './mix';
export { beatsPerBar, nextGridPoint, musicPosition, loopRegionFor } from './music';
export type { Quantize, LoopRegion } from './music';
export { DialogueQueue } from './dialogue';
export type { DialogueAction, SayResult } from './dialogue';
export { WeldAudio, pickExtension, fileUrl } from './engine';
export type {
  AudioHandle,
  ListenerLike,
  PlayOptions,
  PlayedEntry,
  SubtitleEvent,
  Vec3,
  WeldAudioOptions,
} from './engine';
export { mulberry32 } from './rng';
