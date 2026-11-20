import type { AudioBus } from './data';
import type { AudioHandle, PlayedEntry, WeldAudio } from './engine';

/**
 * `window.__weldAudio`: audition and inspect from a browser automation tool or the console
 * (design §10, contract §11.2). Install it only in dev and smoke builds (the template's
 * `src/weld/bridge.ts` does, behind `__WELD_BRIDGE__`), so shipped games don't carry it.
 *
 *   window.__weldAudio.audition('Door.Slam')            // a pick, bypassing cooldown
 *   window.__weldAudio.audition('Door.Slam', 2)         // variation 2
 *   window.__weldAudio.audition('Door.Slam', 0, 'audio/review/Door/Slam/v4/00.webm')
 *   window.__weldAudio.audition('Guard.Spotted.01')     // a line key says the line
 *   window.__weldAudio.played()                         // the played log
 *   window.__weldAudio.levelDb()                        // what the speakers get now
 */
export interface WeldAudioBridge {
  version: 1;
  audition(key: string, entry?: number, file?: string): HandleView;
  play(key: string, params?: Record<string, number>): HandleView;
  say(line: string): string;
  bark(event: string): string;
  stopAll(): void;
  playing(): HandleView[];
  played(): PlayedEntry[];
  levelDb(): number;
  ducking(): boolean;
  subtitle(): { key: string; text: string; speaker: string | null } | null;
  keys(): string[];
  unlock(): Promise<void>;
  contextState(): string;
  setBusVolume(bus: AudioBus, v: number): void;
}

export interface HandleView {
  key: string;
  entry: number | null;
  silent: string | null;
}

export function installAudition(
  audio: WeldAudio,
  target: Record<string, unknown> = globalThis as unknown as Record<string, unknown>,
): WeldAudioBridge {
  let live: AudioHandle[] = [];
  let shown: { key: string; text: string; speaker: string | null } | null = null;
  audio.onSubtitle((e) => {
    shown = e.kind === 'show' ? { key: e.key, text: e.text, speaker: e.speaker } : null;
  });
  const view = (h: AudioHandle): HandleView => {
    live.push(h);
    return { key: h.key, entry: h.entry, silent: h.silent };
  };
  const bridge: WeldAudioBridge = {
    version: 1,
    audition: (key, entry, file) => view(audio.audition(key, entry, file)),
    play: (key, params) => view(audio.play(key, params ? { params } : {})),
    say: (line) => audio.say(line),
    bark: (event) => audio.bark(event),
    stopAll: () => {
      for (const h of live.splice(0)) h.stop(50);
      audio.skipLine();
    },
    playing: () => {
      live = live.filter((h) => h.playing());
      return live.map((h) => ({ key: h.key, entry: h.entry, silent: h.silent }));
    },
    played: () => audio.played.map((e) => ({ ...e })),
    levelDb: () => audio.levelDb(),
    ducking: () => audio.ducking(),
    subtitle: () => shown,
    keys: () => audio.data.slots.map((s) => s.key).concat(audio.data.lines.map((l) => l.key)),
    unlock: () => audio.unlock(),
    contextState: () => audio.context.state,
    setBusVolume: (bus, v) => audio.setBusVolume(bus, v),
  };
  target.__weldAudio = bridge;
  return bridge;
}
