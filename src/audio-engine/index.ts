/**
 * The game's audio runtime for three.js (Web Audio).
 */
export const GAME_AUDIO_RUNTIME_VERSION = '0.5.0';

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
export { GameAudio, pickExtension, fileUrl } from './engine';
export type {
  AudioHandle,
  ListenerLike,
  PlayOptions,
  PlayedEntry,
  SubtitleEvent,
  Vec3,
  GameAudioOptions,
} from './engine';
export { mulberry32 } from './rng';
