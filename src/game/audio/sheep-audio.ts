import { Rng } from '../../core/rng';
import type { GameAudio } from '../../audio-engine';
import { SoundBackend, type Place, type SoundLevels, type Voice } from './backend';
import { grainVoice } from './grain';
import {
  BleatScheduler,
  chewGainDb,
  chewRate,
  chewTempo,
  commandKey,
  distShare,
  DogWatch,
  MessUps,
  PantEnvelope,
  panOf,
  rustlePlan,
  moveOf,
  SlipWatch,
  Slips,
  StartleWatch,
  strikeIsDogsFault,
  TUNE,
  type AudioSheep,
  type AudioSim,
  type Pt,
} from './rules';

/**
 * The game's sound (Jason's web/sheep/lib/sheep-audio.js, ported): the rules in rules.ts fed
 * from the session's sim every 0.1 s of real time (the prototype's two setIntervals), played
 * by backend.ts. Read only: it never changes the sim.
 *
 *   command(label)    every command given: the pad's own words (src/ui/app.ts's onCommand hook,
 *                     the player's and the demo handler's alike, as the prototype's PadUI hook)
 *   strike(reason)    a strike the sim counted (Session.onStrike); a mortar hit is not his fault
 *   frame(delta)      once per rendered frame: the dog-bolting and slip watches, bleats, startled
 *                     bleats, the rustle, panting, the background
 *   unlockOn(window)  browsers only allow sound after the first tap or key press (iOS too);
 *                     the files load before it, so the background is there on that first tap
 *   setHeld(why, on)  the pause button and the pause menu hold every sound (so does a hidden tab)
 *
 * Screen side and camera distance come from the 3D view's camera (`screenSide`, `cameraDistance`).
 */
export interface SheepAudioOpts {
  sim: () => AudioSim;
  /** A field point's screen side through the camera: -1 left .. 1 right. */
  screenSide: (x: number, y: number) => number;
  /** A field point's distance from the camera (sim units), or null (then: from the dog). */
  cameraDistance: (x: number, y: number) => number | null;
  /** Seeds the audio's own jitter (bleat gaps, takes, pitches): never the sim's. */
  seed: number;
  /** The audio runtime (src/game/sound.ts): its slot files win over the prototype files (played here). */
  gameAudio: () => GameAudio | null;
}

const TICK = 0.1;

export class SheepAudio {
  readonly backend: SoundBackend;
  readonly tune = TUNE;
  private readonly rng: Rng;
  private readonly bleats: BleatScheduler;
  private readonly pant = new PantEnvelope();
  private readonly dogWatch = new DogWatch();
  private readonly messUps = new MessUps();
  private readonly slipWatch = new SlipWatch();
  private readonly slips: Slips;
  private readonly startles = new StartleWatch();
  private readonly live = new Set<{ v: Voice; follow: () => void }>();
  /** each rustling sheep's own grain voice, with its fixed shade of pitch and tempo (-1..1). */
  private readonly rustle = new Map<AudioSheep, { v: Voice; shade: number }>();
  private bedV: Voice | null = null;
  private pantV: Voice | null = null;
  private speaking: Voice | null = null;
  private readonly grainBufs = new Map<string, AudioBuffer | null>();
  private chewM = 0;
  private lastSlip = '';
  private sfxT = -1;
  private acc = 0;

  constructor(private readonly o: SheepAudioOpts) {
    this.rng = new Rng(o.seed ^ 0x5eed);
    this.backend = new SoundBackend(this.rng, o.gameAudio);
    this.backend.onRebuild = () => this.dropVoices();
    this.bleats = new BleatScheduler(this.rng);
    this.slips = new Slips(this.rng);
  }

  /** The audio context was replaced (backend.ts `rebuild`): forget every voice on the old one; `sfxTick` starts them again. */
  private dropVoices(): void {
    for (const v of [this.bedV, this.pantV, ...[...this.rustle.values()].map((r) => r.v)]) if (v?.timer) clearInterval(v.timer);
    this.bedV = this.pantV = this.speaking = null;
    this.rustle.clear();
    for (const l of [...this.live]) l.v.onend?.(); // each takes itself off `live` and tells the bleat scheduler
    this.live.clear();
  }

  unlockOn(target: Window): void {
    this.backend.boot();
    const unlock = () => this.backend.unlock();
    for (const ev of ['pointerdown', 'pointerup', 'click', 'keydown', 'touchstart', 'touchend'])
      target.addEventListener(ev, unlock, { capture: true, passive: true });
  }

  /** Hold every sound for `why` (the pause button, the pause menu), or let it go. */
  setHeld(why: string, on: boolean): void {
    this.backend.setHeld(why, on);
  }

  /** The player's volumes as gains, 0–1 (src/ui/settings.ts). */
  setLevels(levels: Partial<SoundLevels>): void {
    this.backend.setLevels(levels);
  }

  // ---- placement ----

  private side(p: Pt): number {
    return this.o.screenSide(p.x, p.y);
  }

  private distOf(p: Pt): number {
    return distShare(this.o.sim(), p, this.o.cameraDistance(p.x, p.y));
  }

  private where(p: Pt | null | undefined, distScale = 1): Place {
    if (!p) return { at: null, dist: 0, side: 0 };
    return { at: p, dist: this.distOf(p) * distScale, side: this.side(p) };
  }

  // ---- 1 the shepherd ----

  private shepherdAt(): Pt | undefined {
    const sim = this.o.sim();
    return sim.dog?.owner ?? sim.home;
  }

  private line(key: string): Voice | null {
    const at = this.shepherdAt();
    const v = this.backend.line(key, at ? panOf(this.side(at)) : null);
    if (v)
      v.onend = () => {
        if (this.speaking === v) this.speaking = null;
      };
    return v;
  }

  /** The shepherd says one thing at a time: the newest wins. */
  say(key: string): void {
    this.backend.cut(this.speaking);
    this.speaking = this.line(key);
  }

  /** Every command given — the pad's words (src/ui/format.ts commandLabel). */
  command(label: string): void {
    const key = commandKey(label);
    if (key) this.say(key);
    // no line recorded for these two yet: a chime each, for now (owner 2026-11-25)
    else if (label === 'STEADY') this.backend.chime('Steady', [660, 523.25]); // two notes going down: slower
    else if (label === 'STAY THERE') this.backend.chime('StayThere', [392, 392]); // one low note, twice: stop
    if (label === 'BARK') this.bark();
  }

  /** The Bark command: the dog barks a beat after the shepherd's call, where the dog is. */
  private bark(): void {
    setTimeout(() => {
      const d = this.o.sim().dog;
      if (d) this.backend.oneShot('Dog.Bark', 0, this.where(d.pos));
    }, this.tune.barkDelay * 1000);
  }

  // ---- 2 mess-ups ----

  /** A strike the sim counted (or refused): the dog's own mistakes make him whine. */
  strike(reason: string, counted: boolean): void {
    if (strikeIsDogsFault(reason, counted)) this.messUp();
  }

  messUp(): void {
    const sim = this.o.sim();
    if (!sim.run) return;
    if (!this.messUps.messUp(sim.run.t)) return;
    this.slips.heldOff(sim.run.t); // no slip whine right after a mess-up
    this.whine(); // the dog knows: a whine a moment later
  }

  private whine(): void {
    setTimeout(() => {
      const d = this.o.sim().dog;
      if (d) this.backend.oneShot('Dog.Whine', 0, this.where(d.pos));
    }, this.tune.whineDelay * 1000);
  }

  /** Not a mess-up, just not perfect: now and then a whine. */
  private slip(why: string): void {
    const sim = this.o.sim();
    if (!sim.run) return;
    const whine = this.slips.slip(sim.run.t);
    this.lastSlip = why;
    if (!whine) return;
    if (this.backend.log) console.debug('[sound] slip', why, 'whine');
    this.whine();
  }

  // ---- 3 the flock and the dog ----

  /** Once per rendered frame (real seconds): the prototype's 0.1 s ticks. */
  frame(delta: number): void {
    this.acc = Math.min(this.acc + Math.max(0, delta), 3 * TICK);
    while (this.acc >= TICK) {
      this.acc -= TICK;
      const sim = this.o.sim();
      if (this.dogWatch.tick(sim)) this.messUp();
      for (const why of this.slipWatch.tick(sim)) this.slip(why);
      this.sfxTick();
    }
    for (const l of this.live) l.follow();
  }

  private sfxTick(): void {
    const be = this.backend;
    const sim = this.o.sim();
    if (!be.running || !sim.run) return;
    const t = sim.run.t;
    const dt = t - this.sfxT;
    this.sfxT = t;
    const playing = dt > 0 && dt < 1; // not paused, not the first tick of a new run
    if (!this.bedV) this.bedV = be.loop('Pasture.Bed', false);
    be.place(this.bedV, this.tune.bedDb, this.where(null), { tau: 0.6 });

    const flock = (sim.sheep || []).filter((s) => !s.down);
    const walk = sim.p.walkSpeed || 60;
    // bleats: the flock's mood sets how often; the sheep that are moving or pressed do the bleating
    if (playing && flock.length) {
      const b = this.bleats.tick(flock, t, be.now, walk, (p) => this.distOf(p));
      if (b) this.bleat(b.sheep, b.key, b.gainDb, b.rate, b.distScale);
    }

    // a sheep the dog rushes: a louder, scared bleat (a real squeal once Sheep.Squeal has one)
    for (const sh of this.startles.tick(sim, walk, playing)) {
      const b = this.bleats.startle(sh, be.now);
      this.bleat(sh, be.has('Sheep.Squeal') ? 'Sheep.Squeal' : b.key, b.gainDb, b.rate, 1);
    }

    // the rustle: each of the fastest moving sheep its own voice, from its own point in the
    // recording, its own shade of pitch and tempo, placed at the sheep
    const chewBuf = this.grainBuf('Sheep.Move');
    const plan = rustlePlan(new Set(this.rustle.keys()), flock, walk, playing);
    this.chewM = plan.top;
    for (const sh of plan.drop) {
      be.stop(this.rustle.get(sh)!.v, 0.4);
      this.rustle.delete(sh);
    }
    if (chewBuf)
      for (const sh of plan.add) {
        const shade = this.rng.range(-1, 1);
        this.rustle.set(sh, { v: grainVoice(be, 'Sheep.Move', chewBuf, this.rng.range(0, chewBuf.duration), this.rng, chewRate(shade)), shade });
      }
    const nv = this.rustle.size;
    for (const [sh, r] of this.rustle) {
      const m = moveOf(sh, walk, playing);
      r.v.tempo = chewTempo(m, r.shade);
      be.place(r.v, chewGainDb(m, nv), this.where(sh.pos), { tau: 0.3 });
    }

    if (sim.dog) {
      const run = playing ? Math.hypot(sim.dog.vel.x, sim.dog.vel.y) / (sim.p.dogVMax || 110) : 0;
      // panting: rises fast while he runs, falls slowly once he stops; faster the faster he runs
      this.pant.step(run);
      const pantBuf = this.grainBuf('Dog.Pant');
      if (!this.pantV && pantBuf) this.pantV = grainVoice(be, 'Dog.Pant', pantBuf, 0, this.rng);
      if (this.pantV) {
        this.pantV.tempo = this.pant.tempo();
        be.place(this.pantV, this.pant.gainDb(), this.where(sim.dog.pos), { tau: 0.25 });
      }
    }
  }

  /** A grain player's recording, or null while it loads (or if there is none). */
  private grainBuf(key: string): AudioBuffer | null {
    if (!this.grainBufs.has(key)) {
      this.grainBufs.set(key, null);
      void this.backend.buffer(key).then((b) => this.grainBufs.set(key, b));
    }
    return this.grainBufs.get(key) ?? null;
  }

  /** A heel nip that landed (the stand-off game): the bitten sheep squeals (a high, loud alarm bleat until Sheep.Squeal has a sound). */
  squeal(s: AudioSheep): void {
    const be = this.backend;
    const b = this.bleats.startle(s, be.now);
    this.bleat(s, be.has('Sheep.Squeal') ? 'Sheep.Squeal' : b.key, b.gainDb + 2, b.rate * 1.15, 1);
  }

  private bleat(s: AudioSheep, key: string, gainDb: number, rate: number, distScale: number): void {
    const be = this.backend;
    const v = be.oneShot(key, gainDb, this.where(s.pos, distScale), { rate });
    if (!v) return this.bleats.ended();
    const entry = { v, follow: () => be.place(v, gainDb, this.where(s.pos, distScale)) };
    this.live.add(entry);
    v.onend = () => {
      this.live.delete(entry);
      this.bleats.ended();
    };
  }

  /** What the sounds are doing now (dev: `window.__sheepSound.state()`). */
  state() {
    const sim = this.o.sim();
    return {
      running: this.backend.running,
      bleating: this.bleats.bleating,
      bleats: this.bleats.bleats,
      mood: this.bleats.flockMood,
      held: this.backend.held,
      rustling: this.rustle.size,
      flockSpeed: +this.chewM.toFixed(2),
      dogWork: +this.pant.work.toFixed(2),
      dogPace: +this.pant.pace.toFixed(2),
      lastSlip: this.lastSlip,
      dist: (sim.sheep || []).map((s) => +this.distOf(s.pos).toFixed(2)),
    };
  }
}
