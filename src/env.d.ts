/// <reference types="vite/client" />

/**
 * True when the dev-only `window.__weld` bridge is compiled in: the dev server and
 * `vite build --mode smoke`. False in a plain `vite build`, which then drops the bridge code.
 */
declare const __WELD_BRIDGE__: boolean;

/**
 * The Weld audio files the build contains, as stems (`audio/Dog/Bark/00`): vite.config.ts
 * `weldAudioFiles()`. Undefined outside Vite (Vitest without the define): then nothing is filtered.
 */
declare const __WELD_AUDIO_FILES__: readonly string[] | undefined;

interface Window {
  /** Weld's agent bridge (src/weld/bridge.ts); absent in production builds. */
  __weld?: import('./weld/bridge').WeldBridge;
  /** Weld's audio audition hook (src/weld/audio/audition.ts); absent in production builds. */
  __weldAudio?: import('./weld/audio/audition').WeldAudioBridge;
  /** The sound's played log and state (src/main.ts); absent in production builds. */
  __sheepSound?: {
    played(): import('./game/audio/backend').PlayedSound[];
    state(): ReturnType<import('./game/audio/sheep-audio').SheepAudio['state']>;
    sim(): import('./game/sim').FlockSim;
    messUp(): void;
  };
}
