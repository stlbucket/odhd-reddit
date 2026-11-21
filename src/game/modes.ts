import { buildParams, SETTINGS } from './sim';

/**
 * The ways to play, one view (web/sheep/3d.html and the two pages that differ from it):
 *   pasture      3d.html: the open course; owner 2026-11-18: no drive gates on the 3D pasture
 *   competition  3d-competition.html: a clean field, 4–6 numbered gates in order, a small flock
 *   assault      3d-assault.html: the pasture plus wolf-mortar teams (sim/assault.ts)
 *   jerky        Sheep Jerky (owner 2026-11-20): the pasture with two or three of every special sheep in the flock
 */
export const MODES = ['pasture', 'competition', 'assault', 'jerky'] as const;
export type Mode = (typeof MODES)[number];

export function isMode(v: unknown): v is Mode {
  return typeof v === 'string' && (MODES as readonly string[]).includes(v);
}

/** `?mode=` (or anything else) → a mode, or null when it names none. */
export function parseMode(v: string | null | undefined): Mode | null {
  return isMode(v) ? v : null;
}

/** The ScoreUI page key each prototype page used (part of every localStorage key). */
export const PAGE_KEY: Record<Mode, string> = {
  pasture: 'pasture-3d',
  competition: 'competition-3d',
  assault: 'assault-3d',
  jerky: 'jerky-3d',
};

export interface ModeInfo {
  icon: string;
  title: string;
  blurb: string;
  go: string;
  /** Not playable yet: its start-menu card is greyed out and cannot be picked (`?mode=` still opens it, for development). */
  soon?: boolean;
}

/** The start menu's cards (web/sheep/index.html, without the 2D page). */
export const MODE_INFO: Record<Mode, ModeInfo> = {
  pasture: {
    icon: '🏞️',
    title: 'Pasture',
    blurb: 'Work the dog round the flock and pen every sheep through the gate.',
    go: 'play Pasture →',
  },
  competition: {
    icon: '🏁',
    title: 'Competition',
    blurb: 'A clean trial field: take a small flock through four to six numbered gates, in order, then into the pen. Press the demo button to watch the dog run it.',
    go: 'play Competition →',
  },
  assault: {
    icon: '🐺',
    title: 'Assault',
    blurb: 'The pasture under fire: two-wolf mortar teams come over the hills and shell the flock while you pen it.',
    go: 'coming soon',
    soon: true,
  },
  jerky: {
    icon: '🥩',
    title: 'Sheep Jerky',
    blurb: 'The pasture with a flock full of characters: two or three each of the golden ewe, lamb, stubborn ram, black sheep, bellwether and skittish yearling.',
    go: 'play Sheep Jerky →',
  },
};

/** Sim params (a fresh object: the sim writes into it, e.g. `goal`) for a mode and seed. */
export function modeParams(mode: Mode, seed: number): Record<string, unknown> {
  const p = buildParams(SETTINGS) as Record<string, unknown>;
  p.seed = seed >>> 0;
  p.randomSeedOnLoad = false;
  if (mode === 'pasture' || mode === 'jerky') p.driveGateMax = 0;
  if (mode === 'jerky') {
    p.specials = true;
    p.specialsEachMin = 2;
    p.specialsEachMax = 3;
  }
  if (mode === 'competition') {
    p.course = 'competition';
    p.sheepCount = 8;
  }
  return p;
}
