import { assets, type AssetEntry } from '../assets/manifest';
import { esc } from './format';

/**
 * THE CREDITS (reddit/docs/plan.md M19; owner 2026-11-28): the third tab of the library's popup (library.ts), and the
 * one copy of who made what the game shows and plays. Nothing here is hand-made art and nothing is said to be: every
 * model and picture is read from the manifest's `provenance` (public/assets/<Slot>/.game.json), so a sidecar that
 * changes changes the credits. The sounds and the code libraries have no such file, so their records are kept here,
 * and credits.test.ts fails when the sound list plays a key, or `package.json` ships a library, that has none.
 * The fuller record, with what was checked and what is still open, is docs/asset-sources.md. DOM-free.
 */

/**
 * The credits name only what a player can see (owner 2026-11-28). These are in `public/assets/` and no game a player
 * is offered shows them, so they are in no credits; each with why. An asset is credited or it is here: credits.test.ts
 * fails for one that is neither, and for a name here that the manifest no longer has. Move a name out of here the day
 * its game is offered.
 */
export const NOT_SHOWN: Readonly<Record<string, string>> = {
  Mary: 'a gate friend: shown nowhere (sim/friends.ts FRIENDS_SHOWN)',
  Bo: 'a gate friend: shown nowhere',
  Red: 'a gate friend: shown nowhere',
  Mod: 'a gate friend: shown nowhere',
  Wolf: 'Assault only, which no player is offered (the view loads it)',
  Mortar: 'Assault only',
  MortarShell: 'Assault only',
  LaserGun: 'Assault only: the fence guns',
  Star: 'Assault only: the stars over a stunned sheep',
};

/** The app icon (public/icons/.game.json: its folder is outside the manifest). */
export const ICON_CREDIT = 'The app icon was drawn as SVG code by an AI model (Claude); not hand-made.';

export interface SoundSource {
  /** The sound list's keys this covers (public/audio/game-audio.json): a slot's key, or the slot of a spoken line. */
  readonly keys: readonly string[];
  /** What a player hears. */
  readonly what: string;
  /** The file it was cut from, as its library names it; or how it was made. */
  readonly source: string;
  readonly by: string;
  readonly licence: string;
  /** An AI model made it: say so, never present it as a recording of a person. */
  readonly aiGenerated: boolean;
}

export const PIXABAY = 'Pixabay Content License';

/** Where every sound the game can play came from (web/sheep/audio/sfx/SOURCES.md has the edits made to each). */
export const SOUNDS: readonly SoundSource[] = [
  { keys: ['Sheep.BleatCalm'], what: 'bleats', source: 'universfield-sheep-bleat-122256, teoglas-sheep-bleating-223324, stu9-small-sheep-352868', by: 'Universfield, Teoglas, stu9', licence: PIXABAY, aiGenerated: false },
  { keys: ['Sheep.BleatAlarm'], what: 'an alarmed bleat', source: 'ribhavagrawal-sheep-baaing-type-01-293306', by: 'ribhavagrawal', licence: PIXABAY, aiGenerated: false },
  { keys: ['Sheep.BleatFar'], what: 'bleats from far off', source: 'freesound_community-sheep-23761', by: 'the Pixabay community (from Freesound)', licence: PIXABAY, aiGenerated: false },
  { keys: ['Sheep.Move'], what: 'grazing', source: 'freesound_community-sheep-chewing-gras-56417', by: 'the Pixabay community (from Freesound)', licence: PIXABAY, aiGenerated: false },
  { keys: ['Dog.Pant'], what: 'the dog panting', source: 'freesound_community-dog-panting-6876', by: 'the Pixabay community (from Freesound)', licence: PIXABAY, aiGenerated: false },
  { keys: ['Dog.Whine'], what: 'the dog whining', source: 'freesound_community-whining-dog-6110', by: 'the Pixabay community (from Freesound)', licence: PIXABAY, aiGenerated: false },
  { keys: ['Pasture.Bed'], what: 'the pasture and its birds', source: 'freesound_community-country-day-backyard-birds-with-blackbird-distant-cars-pass-and-plane-middle-and-bird-fight-near-end-18989', by: 'the Pixabay community (from Freesound)', licence: PIXABAY, aiGenerated: false },
  { keys: ['Shepherd.Command'], what: "the shepherd's voice", source: 'AI-generated speech made with ElevenLabs (the library voice "Graeme - Professional Scottish Male")', by: 'ElevenLabs', licence: "ElevenLabs' terms of service", aiGenerated: true },
];

/** The record for a key of the sound list (a slot, or a spoken line `Shepherd.Command.Away`), or null: none. */
export function soundSource(key: string): SoundSource | null {
  return SOUNDS.find((s) => s.keys.some((k) => key === k || key.startsWith(`${k}.`))) ?? null;
}

export interface Library {
  readonly name: string;
  /** Its npm package, where it is one of the game's own dependencies (credits.test.ts holds the version to it). */
  readonly pkg?: string;
  readonly version: string;
  readonly licence: 'MIT' | 'Apache-2.0';
  readonly by: string;
  readonly use: string;
}

/** Code that is not ours and ships in the game (docs/third-party.md). The build writes their licences out beside it. */
export const LIBRARIES: readonly Library[] = [
  { name: 'three.js', pkg: 'three', version: '0.187.0', licence: 'MIT', by: 'three.js authors', use: 'drawing' },
  { name: 'Rapier', pkg: '@dimforge/rapier3d-compat', version: '0.21.0', licence: 'Apache-2.0', by: 'Dimforge EURL', use: 'physics' },
  { name: 'stdlib', pkg: '@stdlib/math-base-special-sin', version: '0.3.1', licence: 'Apache-2.0', by: 'The Stdlib Authors; maths from FreeBSD, Sun Microsystems, Inc.', use: 'the maths a replay shares with the server' },
  { name: 'Spark', pkg: '@sparkjsdev/spark', version: '2.4.0', licence: 'MIT', by: 'World Labs Technologies, Inc.', use: 'Gaussian splats' },
  { name: 'Draco decoder', version: 'as in three.js 0.187.0', licence: 'Apache-2.0', by: 'Google', use: 'unpacking models' },
  { name: 'Basis Universal transcoder', version: 'as in three.js 0.187.0', licence: 'Apache-2.0', by: 'Binomial LLC', use: 'unpacking textures' },
  { name: 'meshoptimizer decoder', version: 'as in three.js 0.187.0', licence: 'MIT', by: 'Arseny Kapoulkine', use: 'unpacking models' },
  // voice commands (docs/plan-voice.md; public/voice/README.md says where each file is from): fetched only when they are switched on
  { name: 'sherpa-onnx', version: '2.0.3', licence: 'Apache-2.0', by: 'the k2-fsa project (Next-gen Kaldi)', use: 'hearing voice commands, on the device' },
  { name: 'ONNX Runtime', version: 'as in sherpa-onnx 2.0.3', licence: 'MIT', by: 'Microsoft Corporation', use: 'running the voice model' },
  { name: 'GigaSpeech keyword model', version: 'kws-zipformer-gigaspeech-3.3M-2024-01-01', licence: 'Apache-2.0', by: 'the k2-fsa project (Next-gen Kaldi)', use: 'the voice model' },
];

/** Where the build writes the licence texts, beside the page (vite.config.ts `notices`). */
export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.txt';

/** `DryStoneWall` → `dry stone wall`. */
export const slotName = (slot: string): string => slot.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();

export interface ArtGroup {
  /** The sidecar's one sentence on how these were made. */
  readonly label: string;
  readonly aiGenerated: boolean;
  /** The provider and model, where the sidecar names them. */
  readonly model: string;
  readonly names: readonly string[];
}

/** The models and pictures the game shows, grouped by how they were made, in the manifest's order. */
export function artGroups(all: Readonly<Record<string, AssetEntry>> = assets): ArtGroup[] {
  const groups = new Map<string, { label: string; aiGenerated: boolean; model: string; names: string[] }>();
  for (const entry of Object.values(all)) {
    const p = entry.provenance;
    if (!p || p.slot in NOT_SHOWN) continue;
    const model = [p.model, p.provider].filter(Boolean).join(', ');
    const key = `${p.label}|${model}`;
    const g = groups.get(key) ?? { label: p.label, aiGenerated: p.aiGenerated, model, names: [] };
    groups.set(key, g);
    const name = slotName(p.slot);
    if (!g.names.includes(name)) g.names.push(name);
  }
  return [...groups.values()];
}

/** A publication an idea of the sim comes from (docs/boids.md): no code of theirs, the idea credited. */
export interface Paper {
  /** What the game takes from it. */
  what: string;
  /** The publication, as it is cited. */
  cite: string;
}

/** The flock model's sources (owner 2026-11-30): the original boids publication, and the shepherding paper its gathered-flock test is from. */
export const PAPERS: readonly Paper[] = [
  { what: 'how the sheep flock: separation, alignment and cohesion, the "boids" model', cite: 'Craig W. Reynolds, "Flocks, Herds, and Schools: A Distributed Behavioral Model", Computer Graphics 21(4), SIGGRAPH \'87, 1987, pages 25-34. doi:10.1145/37402.37406' },
  { what: 'when the flock counts as gathered', cite: 'Daniel Strömbom and others, "Solving the shepherding problem: heuristics for herding autonomous, interacting agents", Journal of the Royal Society Interface 11: 20140719, 2014. doi:10.1098/rsif.2014.0719' },
];

/** Where the dog's commands are from (owner 2026-12-05): the words a shepherd uses and what each asks of the dog. */
export const COMMANDS_SOURCE = { what: "the dog's commands: the words and what each asks of him", site: 'sheepdog-training.com', url: 'https://sheepdog-training.com/' } as const;

/** The credits tab's markup. */
export function creditsHtml(all: Readonly<Record<string, AssetEntry>> = assets): string {
  const art = artGroups(all)
    .map((g) => `<li><b>${esc(g.names.join(', '))}</b><span>${esc(g.label)}${g.model && !g.label.includes(g.model.split(', ')[0]!) ? ` (${esc(g.model)})` : ''}</span></li>`)
    .join('');
  const sound = (s: SoundSource): string => `<li><b>${esc(s.what)}</b><span>${esc(s.aiGenerated ? `${s.source}; not a recording of a person` : `${s.by}, ${s.licence}`)}</span></li>`;
  const lib = (l: Library): string => `<li><b>${esc(l.name)}</b><span>${esc(l.use)} · ${esc(l.by)} · ${esc(l.licence)}</span></li>`;
  const paper = (p: Paper): string => `<li><b>${esc(p.what)}</b><span>${esc(p.cite)}</span></li>`;
  return (
    '<section><h3>A Flock to Talk About</h3><p>by Function Bucket</p></section>' +
    `<section><h3>the science</h3><p>The flock's code is the game's own; the ideas it is built on are from these papers.</p><ul>${PAPERS.map(paper).join('')}</ul></section>` +
    `<section><h3>the commands</h3><ul><li><b>${esc(COMMANDS_SOURCE.what)}</b><span>${esc(COMMANDS_SOURCE.site)}</span></li></ul></section>` +
    `<section><h3>models and pictures</h3><p>None of the art is hand-made: every model and picture is built by code, and an AI model wrote that code.</p><ul>${art}</ul><p>${esc(ICON_CREDIT)}</p></section>` +
    `<section><h3>voice</h3><ul>${SOUNDS.filter((s) => s.aiGenerated).map(sound).join('')}</ul></section>` +
    `<section><h3>sound effects</h3><p>Recordings from Pixabay, cut and levelled for the game. None is AI-made.</p><ul>${SOUNDS.filter((s) => !s.aiGenerated).map(sound).join('')}</ul></section>` +
    `<section><h3>code</h3><ul>${LIBRARIES.map(lib).join('')}</ul><p><a href="${NOTICES_FILE}" target="_blank" rel="noopener">their licences in full</a></p></section>`
  );
}
