/// <reference types="vite/client" />

/**
 * The audio files the build contains, as stems (`audio/Dog/Bark/00`): vite.config.ts
 * `gameAudioFiles()`. Undefined outside Vite (Vitest without the define): then nothing is filtered.
 */
declare const __GAME_AUDIO_FILES__: readonly string[] | undefined;

interface Window {
  /** The sound's played log and state (src/main.ts); dev server only. */
  __sheepSound?: {
    played(): import('./game/audio/backend').PlayedSound[];
    state(): ReturnType<import('./game/audio/sheep-audio').SheepAudio['state']>;
    sim(): import('./game/sim').FlockSim;
    messUp(): void;
  };
  /** The run's record (src/game/runlog.ts): the log so far, and a replay of it in the page; dev server only. */
  __sheepRun?: {
    log(): import('./game/runlog').RunLog;
    verify(): { replay: import('./game/runlog').Replay; positions: boolean };
  };
}
