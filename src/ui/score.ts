import { STRIKE_WHY, bustCause, bustReasonIn } from './result';
import type { FlockSim } from '../game/sim';
import { AWARDS, JACKPOTS, makePRNG, SIDE_OBJECTIVES, SPECIAL_KINDS } from '../game/sim';
import { clock, dailySeed, esc, fmt, pct } from './format';
import { bandOf, browserStorage, isTuned, Records, snapshotDefaults, type RecordResult, type RunScore } from './records';

/**
 * The score's FACE (web/sheep/lib/sheep-score-ui.js, POC-v14/v15), one copy for every mode:
 *  · the HUD block in the stage's upper left: running total, chain meter + window bar, strike
 *    marks, flock value, par / wave clock, the course's side objectives
 *  · per-sheep scores in a short column under it (and a blink on the sheep), the big pops for
 *    end-of-run bonuses, and the banners for jackpots, strikes, cleared gates and objectives
 *  · the end card: rank, percent of the reference run, the count-up, end multipliers, grades, awards
 *  · records in localStorage (src/ui/records.ts) (the `daily` and `waves` modes are still here, but have had no button since 2026-11-20)
 * The sim owns every number: this only READS sim.score() and drains sim.scoreEvents.
 */
export interface ScoreHost {
  /** The run that just finished is one whose result is shown as it stands, with no count-up (app.ts: a watched last run where the day's run comes first). */
  still?(): boolean;
  stage: HTMLElement;
  card: HTMLElement;
  /** Where banners show: the centre stack, under the icon row (never over the middle of the field). */
  banners: HTMLElement;
  /** Sim px → stage px, or null when off-view. */
  project(x: number, y: number): { x: number; y: number } | null;
  sim(): FlockSim;
  params(): Record<string, unknown>;
  /** The run the demo handler touched (never saved). */
  demoRun(): unknown;
  setSeed(seed: number): void;
  newCourse(): void;
  restart(): void;
  /**
   * The finished run's earned title and its score as it counts up (owner 2026-11-25: shown on the pad's game-over overlay, the card
   * itself opens only when asked for). Both empty when there is no finished run to show.
   */
  result?(title: string, total: string, done: boolean): void;
}

interface ScoreEvent {
  kind: string;
  label: string;
  points: number;
  tier?: string;
  frenzy?: boolean;
  i: number;
  x: number;
  y: number;
  cleared?: boolean;
  /** A stand-off result: the bar's band it fell in. */
  zone?: string;
  state?: string;
  reason?: string;
  bust?: boolean;
}
interface Pop {
  el: HTMLElement;
  x: number;
  y: number;
  start: number;
  oy: number;
  life: number;
  rise: number;
}
interface Banner {
  cls: string;
  html: string;
  life: number;
  urgent: boolean;
}
interface CardAnim {
  lines: { points: number; key: string }[];
  total: number;
  rows: HTMLElement[];
  mrows: HTMLElement[];
  multAt: number;
  big: HTMLElement;
  t0: number;
  per: number;
  done: boolean;
}

const FEED_ROWS = 8;
const FLASH_SECS = 0.9;
const FLASH_RGB: Record<string, [number, number, number]> = { rushed: [150, 160, 170], calm: [70, 220, 120], perfect: [255, 200, 40], gate: [90, 170, 255] }; // a shade stronger than the text colours: they have to show on white wool
const BANNER_KINDS = new Set(['strike', 'cross', 'file', 'finisher', 'onego', 'objective']); // no centre banner for a frenzy (owner 2026-11-18)
const DAILY_KEYS = ['sheepCount', 'obstacleRandom', 'obstacleFreq', 'spawnLayout'];
const now = () => performance.now() / 1000;
/** Seconds between the run ending (the last sheep in) and the end card, so the player sees it happen. */
const CARD_DELAY = 1.2;
const today = () => new Date().toISOString().slice(0, 10);

function labels(): Record<string, string> {
  const m: Record<string, string> = {};
  for (const a of AWARDS as { name: string }[]) m[a.name] = a.name;
  for (const j of JACKPOTS as { id: string; label: string }[]) m[j.id] = j.label;
  for (const o of SIDE_OBJECTIVES as { id: string; label: string }[]) m[o.id] = o.label;
  for (const k of SPECIAL_KINDS as { id: string; label: string }[]) m[k.id] = k.label;
  return m;
}

export class ScoreUI {
  private records: Records;
  private defaults: Record<string, string> = {};
  private run: unknown = null;
  private shown = false;
  /** When the run was seen to finish (seconds), 0 while it is still going. */
  private finishedAt = 0;
  private readonly pops: Pop[] = [];
  private readonly flashes = new Map<object, { rgb: [number, number, number]; start: number }>();
  private feedNew = 0;
  private bonusAt = 0;
  private slot = 0;
  private anim: CardAnim | null = null;
  /** The finished run's earned title (its rank, BUST, or the waves cleared), for the pad's overlay. */
  private earned = '';
  /** The last finished run's earned title; empty before a game has finished. */
  get earnedTitle(): string {
    return this.earned;
  }
  private saved: Record<string, unknown> | null = null;
  /** The reason of the strike that bust the run on show; null while it has not bust. */
  private bustReason: string | null = null;
  /**
   * A bust's cause in one line (plan M7; result.ts `bustCause`), '' for a run that is no bust. It is read from the
   * strike this has shown, or from one the sim has noted and this has yet to (`sim.scoreEvents`).
   */
  bustCause(sim: FlockSim): string {
    if (!(sim.run as { bust?: boolean }).bust) return '';
    const seen = sim.run === this.run ? this.bustReason : null;
    return bustCause(seen ?? bustReasonIn(sim.scoreEvents as { kind?: string; bust?: boolean; reason?: string }[]));
  }
  private lastMult = 1;
  private readonly banners: Banner[] = [];
  private banner: { t0: number; life: number; urgent: boolean } | null = null;
  /** The text of every banner shown, newest last. */
  readonly bannerLog: string[] = [];
  private objSig = '';
  private best: { total: number } | null = null;
  private layout0 = '';
  private obstacleGroups0 = 0;
  private readonly flashOut = { r: 0, g: 0, b: 0, k: 0 };
  private readonly hudEl: HTMLElement;
  private readonly feedEl: HTMLElement;
  private readonly popLayer: HTMLElement;
  private readonly bannerEl: HTMLElement;
  private readonly panelEl: HTMLElement;
  /** A recorded game is being watched, or its course played (the popup's `play`): its length in ticks, shown after the timer (`00:12 / 00:33`); else null (app.ts). */
  recordedTicks: number | null = null;
  /** The day's run is being played: the day's name, shown small after the timer (`Day #1 · Fri 27 Nov`); else null (app.ts). */
  dayLabel: string | null = null;
  private readonly el: Record<'pts' | 'mult' | 'frz' | 'bar' | 'barFill' | 'strikes' | 'timer' | 'day' | 'value' | 'sub' | 'objs', HTMLElement>;

  constructor(
    private readonly host: ScoreHost,
    page: string,
  ) {
    this.records = new Records(browserStorage(), page);
    this.defaults = snapshotDefaults(host.params());
    const doc = host.stage.ownerDocument;
    this.hudEl = doc.createElement('div');
    this.hudEl.id = 'score-hud';
    this.hudEl.innerHTML =
      '<div class="top"><span class="pts">0</span><span class="mult">×1</span><span class="frz"></span></div>' +
      '<div class="bar"><i></i></div><div class="mid"><span class="strikes"></span><span class="timer" title="time in this game">00:00</span><span class="day"></span><span class="value"></span></div>' +
      '<div class="sub"></div><ul class="objs"></ul>';
    this.popLayer = doc.createElement('div');
    this.popLayer.id = 'score-pops';
    this.feedEl = doc.createElement('div');
    this.feedEl.id = 'score-feed';
    this.hudEl.appendChild(this.feedEl);
    this.bannerEl = doc.createElement('div');
    this.bannerEl.id = 'score-banner';
    this.panelEl = doc.createElement('div');
    this.panelEl.id = 'score-panel';
    host.stage.append(this.popLayer, this.hudEl, this.panelEl);
    host.banners.appendChild(this.bannerEl);
    const q = (sel: string) => this.hudEl.querySelector<HTMLElement>(sel)!;
    this.el = { pts: q('.pts'), mult: q('.mult'), frz: q('.frz'), bar: q('.bar'), barFill: q('.bar i'), strikes: q('.strikes'), timer: q('.timer'), day: q('.day'), value: q('.value'), sub: q('.sub'), objs: q('.objs') };
    host.card.classList.add('score-card');
    window.addEventListener('resize', () => this.fit());
    host.card.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('button[data-card]');
      if (!b) return this.skip(); // a click anywhere on the card skips the count-up
      if (b.dataset.card === 'collection') this.showCollection();
      else this.dismiss();
    });
    this.panelEl.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest('button[data-panel="close"]')) this.closePanel();
    });
    window.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key === 'Escape' && this.panelEl.style.display === 'block') {
          this.closePanel();
          ev.stopImmediatePropagation();
          return;
        }
        if (ev.key === 'Escape' && this.cardOpen) {
          this.dismiss();
          ev.stopImmediatePropagation();
          return;
        }
        if (this.anim && !this.anim.done) this.skip();
      },
      true,
    );
  }

  /** A new game mode (pasture / competition / assault): its own records, its own defaults. */
  setPage(page: string): void {
    this.records = new Records(browserStorage(), page);
    this.defaults = snapshotDefaults(this.host.params());
    this.saved = null;
    this.run = null;
  }

  get page(): string {
    return this.records.page;
  }

  // ---- modes (RM4 daily, RM5 waves) -------------------------------------------------------------
  private enterDaily(): void {
    const p = this.host.params();
    if (!this.saved) {
      this.saved = {};
      for (const k of DAILY_KEYS) this.saved[k] = p[k];
    }
    const seed = dailySeed(new Date());
    const rnd = makePRNG((seed ^ 0x6d2b79f5) >>> 0);
    p.mode = 'daily';
    p.sheepCount = 20 + 10 * Math.floor(rnd() * 5); // the day's flock size, drawn from the date: 20–60
    p.obstacleRandom = true;
    p.spawnLayout = 'random';
    this.host.setSeed(seed);
  }

  private leaveDaily(): void {
    const p = this.host.params();
    if (this.saved) {
      for (const k of DAILY_KEYS) p[k] = this.saved[k];
      this.saved = null;
    }
    if (p.mode === 'daily') p.mode = 'course';
  }

  /** Switch to `daily` or `waves`, or back to `course` when it is already on. */
  setMode(mode: string): void {
    const p = this.host.params();
    if (mode === p.mode) mode = 'course';
    if (mode === 'daily') return this.enterDaily();
    const wasDaily = p.mode === 'daily';
    this.leaveDaily();
    p.mode = mode;
    if (wasDaily) this.host.newCourse();
    else this.host.setSeed(p.seed as number);
  }

  // ---- pops (SC7, VH4) ---------------------------------------------------------------------------
  private addPop(ev: ScoreEvent, sim: FlockSim): void {
    const doc = this.host.stage.ownerDocument;
    const el = doc.createElement('div');
    const big = ev.kind !== 'pen' && !(ev.kind === 'gate' && ev.label[0] === '+');
    const t = now();
    if (ev.kind === 'standoff') {
      // a stand-off result and its score: briefly, above the dog and the ram, in the colour of its band on the bar
      el.className = 'pop so ' + (ev.zone || 'feint');
      el.textContent = ev.label;
      el.style.opacity = '0';
      this.popLayer.appendChild(el);
      this.pops.push({ el, x: ev.x, y: ev.y, start: t, oy: 44, life: 1.6, rise: 18 });
      return;
    }
    if (!big) {
      // one sheep's score: flash the sheep, list the number in the column
      const tier = ev.kind === 'gate' ? 'gate' : ev.tier || 'calm';
      const s = sim.sheep[ev.i];
      if (s) this.flashes.set(s, { rgb: FLASH_RGB[tier] ?? FLASH_RGB.calm!, start: t });
      el.className = tier + (ev.frenzy ? ' frenzy' : '');
      el.textContent = ev.label;
      el.addEventListener('animationend', () => el.remove());
      this.feedEl.prepend(el);
      while (this.feedEl.children.length > FEED_ROWS) this.feedEl.lastChild?.remove();
      this.feedNew++;
      return;
    }
    el.className = 'pop big' + (ev.kind === 'gate' ? ' gate' : '') + (ev.kind === 'wolf' ? ' wolf' : '') + (ev.points < 0 ? ' loss' : '') + (ev.tier ? ' ' + ev.tier : '') + (ev.frenzy ? ' frenzy' : '');
    el.textContent = ev.label;
    el.style.opacity = '0';
    this.popLayer.appendChild(el);
    // end-of-run bonuses arrive in one tick → read them one after another, stacked
    if (t > this.bonusAt + 1.5) this.slot = 0;
    const start = Math.max(t, this.bonusAt);
    this.bonusAt = start + 0.3;
    const oy = 24 * this.slot++;
    this.pops.push({ el, x: ev.x, y: ev.y, start, oy, life: 2.6, rise: 26 });
    if (this.pops.length > 60) this.pops.shift()?.el.remove();
  }

  /** The column slides: rows that arrived this frame push the rest down, eased. */
  private stepFeed(): void {
    if (!this.feedNew) return;
    const n = Math.min(this.feedNew, FEED_ROWS);
    this.feedNew = 0;
    this.feedEl.style.transition = 'none';
    this.feedEl.style.transform = `translateY(${-16 * n}px)`;
    void this.feedEl.offsetHeight;
    this.feedEl.style.transition = 'transform 0.22s ease-out';
    this.feedEl.style.transform = 'translateY(0)';
  }

  /** A sheep that has just scored blinks in its score's colour (the view's sheep painter asks). */
  flash(s: object): { r: number; g: number; b: number; k: number } | null {
    const f = this.flashes.get(s);
    if (!f) return null;
    const u = (now() - f.start) / FLASH_SECS;
    if (u >= 1) {
      this.flashes.delete(s);
      return null;
    }
    const o = this.flashOut;
    [o.r, o.g, o.b] = f.rgb;
    o.k = (1 - u) * (0.6 + 0.4 * Math.cos(u * Math.PI * 6));
    return o;
  }

  private stepPops(): void {
    const t = now();
    this.stepFeed();
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i]!;
      const u = (t - p.start) / p.life;
      if (u >= 1) {
        p.el.remove();
        this.pops.splice(i, 1);
        continue;
      }
      if (u < 0) continue;
      const at = this.host.project(p.x, p.y);
      if (!at) {
        p.el.style.opacity = '0';
        continue;
      }
      const e = 1 - (1 - u) * (1 - u);
      p.el.style.opacity = String(u < 0.7 ? 1 : (1 - u) / 0.3);
      const sc = u < 0.12 ? 0.6 + (u / 0.12) * 0.5 : 1.1 - Math.min(0.1, u - 0.12);
      p.el.style.transform = `translate(-50%, -50%) translate(${at.x.toFixed(1)}px, ${(at.y - 14 - p.oy - p.rise * e).toFixed(1)}px) scale(${sc.toFixed(3)})`;
    }
  }

  // ---- banners (VH5, VH6) ------------------------------------------------------------------------
  // One at a time; strikes, jackpots and cleared gates are URGENT: they go ahead of any waiting
  // side-objective / start banner and cut one of those short if it is showing.
  private queueBanner(cls: string, html: string, life = 1.7, urgent = false): void {
    const b = { cls, html, life, urgent };
    if (urgent) {
      let i = 0;
      while (i < this.banners.length && this.banners[i]!.urgent) i++;
      this.banners.splice(i, 0, b);
      if (this.banner && !this.banner.urgent) this.banner = null;
    } else this.banners.push(b);
    if (this.banners.length > 8) this.banners.length = 8;
  }

  private eventBanner(ev: ScoreEvent, sim: FlockSim): void {
    if (ev.kind === 'gate') {
      if (ev.cleared) this.queueBanner('gate', esc(ev.label), 1.7, true);
      return;
    }
    if (!BANNER_KINDS.has(ev.kind)) return;
    if (ev.kind === 'objective') {
      if (!sim.run.finished) this.queueBanner('objective' + (ev.state === 'lost' ? ' lost' : ''), esc(ev.label), 1.3);
      return;
    }
    if (ev.kind === 'strike') {
      const why = STRIKE_WHY[ev.reason ?? ''] ?? '';
      if (ev.bust) this.bustReason = ev.reason ?? '';
      this.queueBanner(ev.bust ? 'strike bust' : 'strike', (ev.bust ? 'BUST' : esc(ev.label)) + (why ? `<small>${ev.bust ? 'third strike — ' : ''}${why}</small>` : ''), ev.bust ? 2.6 : 1.7, true);
      return;
    }
    if (ev.kind === 'cross') { // the dog crossed the stream at the gate (sim `updateCross`): said as a strike is, though it is not one
      this.queueBanner('strike', `${esc(ev.label)}<small>the dog cut between the sheep and the gate</small>`, 1.7, true);
      return;
    }
    this.queueBanner('jackpot', esc(ev.label), sim.run.finished ? 1.1 : 1.7, true);
  }

  private stepBanner(): void {
    const t = now();
    const el = this.bannerEl;
    if (!this.banner && this.banners.length) {
      const b = this.banners.shift()!;
      this.banner = { t0: t, life: b.life, urgent: b.urgent };
      el.className = b.cls;
      el.innerHTML = b.html;
      this.bannerLog.push(el.textContent ?? '');
      if (this.bannerLog.length > 60) this.bannerLog.shift();
    }
    const b = this.banner;
    if (!b) {
      if (el.style.opacity !== '0') el.style.opacity = '0';
      return;
    }
    const u = (t - b.t0) / b.life;
    if (u >= 1) {
      this.banner = null;
      el.style.opacity = '0';
      return;
    }
    el.style.opacity = String(u < 0.08 ? u / 0.08 : u > 0.8 ? (1 - u) / 0.2 : 1);
    el.style.transform = `scale(${(u < 0.1 ? 1.25 - u * 2.5 : 1).toFixed(3)})`;
  }

  // ---- records -----------------------------------------------------------------------------------
  private courseKey(sim: FlockSim): string {
    const p = this.host.params();
    const flock = p.mode === 'waves' ? (p.waveSheepStart as number) : sim.sheep.length;
    return this.records.courseKey(String(p.mode), sim.seed, this.layout0, flock, this.obstacleGroups0);
  }

  private openPanel(title: string, body: string): void {
    this.panelEl.innerHTML = `<h2><span>${esc(title)}</span><button data-panel="close" title="close (Esc)">close</button></h2>${body}`;
    this.panelEl.style.display = 'block';
  }

  closePanel(): void {
    this.panelEl.style.display = 'none';
  }

  showCollection(): void {
    const col = this.records.readCollection() ?? {};
    const item = (id: string, label: string, cls = '') => `<div class="item${col[id] ? '' : ' none'}"><span class="${cls}">${esc(label)}</span><span>${col[id] ? '×' + col[id] : '—'}</span></div>`;
    const sec = (title: string, items: string[]) => `<h3>${title}</h3><div class="items">${items.join('')}</div>`;
    this.openPanel(
      'Collection',
      sec('Awards', (AWARDS as { name: string; rarity: string }[]).map((a) => item(a.name, a.name, a.rarity === 'common' ? '' : a.rarity))) +
        sec('Jackpots', (JACKPOTS as { id: string; label: string }[]).map((j) => item(j.id, j.label))) +
        sec('Side objectives', (SIDE_OBJECTIVES as { id: string; label: string }[]).map((o) => item(o.id, o.label))) +
        sec('Special sheep out', (SPECIAL_KINDS as { id: string; label: string }[]).map((k) => item(k.id, k.label))),
    );
  }

  // ---- end card (SC8, VH7–VH9, RM1, RC) --------------------------------------------------------------
  private showCard(sim: FlockSim): void {
    const p = this.host.params();
    const card = this.host.card;
    const sc = sim.score();
    const waves = sc.mode === 'waves';
    const sheep = sim.sheep as { lost?: boolean }[];
    const lostAny = sheep.some((s) => s.lost);
    const allLost = sheep.length > 0 && sheep.every((s) => s.lost);
    const title = waves ? 'Time! ⏱' : sc.bust ? 'Three strikes' : sc.won ? (lostAny ? 'Survivors out 🐑' : 'All out! 🐑') : allLost ? 'Flock lost 🐺' : 'Run finished';
    let bestHtml = '';
    let bestClass = 'best';
    const tuned = isTuned(this.defaults, p);
    const isDemo = this.host.demoRun() === sim.run; // a run the demo handler touched is never saved
    const bests = this.records.readBests();
    if (isDemo) bestHtml = 'demo run — not saved';
    else if (bests) {
      const key = this.courseKey(sim);
      const old = bests[key];
      const what = sc.mode === 'daily' ? 'daily best' : 'course best';
      if (tuned) bestHtml = (old ? `${what} ${fmt(old.total)} · ` : '') + 'tuned — not saved';
      else if (!old || sc.total > old.total) {
        if (sc.total > 0) {
          bests[key] = { total: sc.total, rank: sc.rank?.name ?? '', wave: sc.wave, date: today() };
          const saved = this.records.writeBests(bests);
          bestHtml = saved ? (old ? `New ${what}! (was ${fmt(old.total)})` : '') : '';
          if (saved && old) bestClass += ' new';
        }
      } else bestHtml = `${what} ${fmt(old.total)}`;
    }
    const flockN = p.mode === 'waves' ? (p.waveSheepStart as number) : sim.sheep.length;
    const rec: RecordResult = isDemo
      ? { firsts: [], band: '', bandNew: false }
      : this.records.record(sc as RunScore, flockN, bandOf(flockN, p.bandSmallMax as number, p.bandMediumMax as number), tuned, p.historyMax as number);
    if (rec.bandNew) bestClass = 'best new';
    const names = labels();
    const rankHtml = waves
      ? `<div class="rank wave">${sc.wave} wave${sc.wave === 1 ? '' : 's'} cleared${sc.bust ? ' · three strikes' : ''}</div>`
      : `<div class="rank${sc.bust ? ' bust' : ''}">${sc.bust ? 'BUST' : esc(sc.rank ? sc.rank.name : '')}</div>` +
        `<div class="pct"><b>${sc.percent === null ? '' : pct(sc.percent)}</b> of a textbook run${sc.bust && sc.rank ? ' · ranked ' + esc(sc.rank.name) : ''}${sc.rank && sc.rank.next ? ` · ${fmt(sc.rank.next.points)} to ${esc(sc.rank.next.name)}` : ''}</div>`;
    const rows = (sc.lines as { key: string; label: string }[])
      .map(
        (l) =>
          `<div class="row line"><span>${esc(l.label)}</span><span>+0</span></div>` +
          (l.key === 'mult' && !waves ? (sc.endMults as { label: string; mult: number }[]).map((m) => `<div class="row mrow"><span>${esc(m.label)}</span><span>×${+m.mult.toFixed(2)}</span></div>`).join('') : ''),
      )
      .join('');
    const cat = sc.categories as Record<string, { value: number; grade: string }>;
    const grades = waves
      ? ''
      : '<div class="grades">' +
        [['calm', 'Calm'], ['flow', 'Flow'], ['control', 'Control'], ['safety', 'Safety']]
          .map(([k, n]) => `<div title="${n}: ${(cat[k!]!.value * 100).toFixed(0)} / 100"><b class="g${cat[k!]!.grade}">${cat[k!]!.grade}</b>${n}</div>`)
          .join('') +
        '</div>';
    const awards = (sc.awardList as { rarity: string; name: string }[]).map((a) => `<span class="${a.rarity}">${esc(a.name)}</span>`).join(' · ');
    const objs = sc.objectives.length ? (sc.objectives as { state: string; label: string }[]).map((o) => (o.state === 'met' ? '✓ ' : '✗ ') + esc(o.label)).join(' · ') : '';
    const firsts = rec.firsts.length ? `<div class="new">NEW in your collection: ${rec.firsts.map((id) => esc(names[id] ?? id)).join(' · ')}</div>` : '';
    const flock = waves ? `${sc.raw.crossings} out` : `out ${sc.penned}/${sim.sheep.length}`;
    const par = waves ? '' : ` · par ${sc.par.toFixed(0)}s`;
    card.innerHTML =
      `<div class="sc-grid"><div class="sc-head"><h2>${title}</h2>${rankHtml}<div class="big">0</div></div><div class="sc-lines">${rows}</div><div class="sc-tail">${grades}` +
      `<div class="awards">${awards ? '🏅 ' + awards : ''}${awards && objs ? '<br>' : ''}${objs}${firsts}</div>` +
      `<div class="${bestClass}">${[bestHtml, rec.band].filter(Boolean).map(esc).join(' · ')}</div>` +
      `</div><div class="sc-bottom"><div class="foot">${flock} · time ${sc.raw.t.toFixed(0)}s${par} · ${sc.raw.commands} commands · ${sc.strikes} strike${sc.strikes === 1 ? '' : 's'} · ${sc.panics} panics${sc.raw.injuries ? ` · ${sc.raw.injuries} ${lostAny ? 'lost' : 'injured'}` : ''}</div>` +
      // dismiss, and the collection, which is opened from here only (owner 2026-11-25): what to do next is on the pad, under this card (app.ts `setOver`)
      `<div class="actions"><button data-card="collection" class="minor" title="awards, jackpots, side objectives and special sheep you have earned">collection</button><button data-card="dismiss" class="primary" title="close this card and look at the field">dismiss</button></div></div></div>`;
    card.classList.remove('done');
    // the card is built but stays put away (owner 2026-11-25): the pad's overlay shows the title and the count-up, `scoring detail` opens it
    card.style.display = 'none';
    this.open(false);
    this.closed(true);
    this.earned = waves ? `${sc.wave} wave${sc.wave === 1 ? '' : 's'} cleared` : sc.bust ? 'BUST' : String(sc.rank?.name ?? title);
    this.host.result?.(this.earned, '0', false);
    this.anim = {
      lines: sc.lines,
      total: sc.total,
      rows: Array.from(card.querySelectorAll<HTMLElement>('.row.line')),
      mrows: Array.from(card.querySelectorAll<HTMLElement>('.row.mrow')),
      multAt: (sc.lines as { key: string }[]).findIndex((l) => l.key === 'mult'),
      big: card.querySelector<HTMLElement>('.big')!,
      t0: now(),
      per: 0.5,
      done: false,
    };
    if (!this.anim.rows.length || this.host.still?.()) this.skip();
  }

  private stepCard(): void {
    const a = this.anim;
    if (!a || a.done) return;
    const t = now() - a.t0;
    let sum = 0;
    a.lines.forEach((l, i) => {
      const u = Math.max(0, Math.min(1, (t - i * a.per) / (a.per * 0.8)));
      const row = a.rows[i]!;
      if (u > 0) {
        row.classList.add('on');
        if (i === a.multAt) for (const m of a.mrows) m.classList.add('on');
      }
      const v = Math.round(l.points * u);
      row.lastElementChild!.textContent = '+' + fmt(v);
      sum += v;
    });
    a.big.textContent = fmt(sum);
    this.host.result?.(this.earned, fmt(sum), false);
    if (t >= a.lines.length * a.per) this.skip();
  }

  /** Jump the count-up to its end. */
  skip(): void {
    const a = this.anim;
    if (!a || a.done) return;
    a.done = true;
    a.lines.forEach((l, i) => {
      a.rows[i]!.classList.add('on');
      a.rows[i]!.lastElementChild!.textContent = '+' + fmt(l.points);
    });
    for (const m of a.mrows) m.classList.add('on');
    a.big.textContent = fmt(a.total);
    this.host.result?.(this.earned, fmt(a.total), true);
    this.host.card.classList.add('done');
  }

  /** The card is up: the page can make room for it (body.score-open; the upright page hides the command pad, game.css). */
  private open(on: boolean): void {
    document.body.classList.toggle('score-open', on);
    this.fit();
  }

  /**
   * The upright page (game.css `html.upright`): the card fills the pasture's box and never scrolls. When its lines are taller than the box
   * the whole card is drawn smaller (CSS zoom), and laid out that much wider so it still spans the box.
   */
  fit(): void {
    const card = this.host.card;
    card.style.zoom = card.style.width = card.style.minHeight = '';
    if (!document.documentElement.classList.contains('upright') || card.style.display !== 'block') return;
    const w = this.host.stage.clientWidth;
    const h = this.host.stage.clientHeight;
    if (w <= 0 || h <= 0) return;
    const z = Math.max(0.5, Math.min(1, h / card.scrollHeight));
    card.style.zoom = String(z);
    card.style.width = `${w / z}px`;
    card.style.minHeight = `${h / z}px`;
  }

  /** The run is finished and its card is put away (as it is until asked for): the page shows a `scoring detail` button. */
  private closed(on: boolean): void {
    document.body.classList.toggle('score-closed', on);
  }

  /** Close the card and look at the field (dismiss button, Escape); the `scoring detail` button brings it back. */
  dismiss(): void {
    this.skip();
    this.host.card.style.display = 'none';
    this.open(false);
    this.closed(true);
  }

  reopen(): void {
    if (!this.shown || !this.host.card.innerHTML) return;
    this.skip();
    this.host.card.style.display = 'block';
    this.open(true);
    this.closed(false);
  }

  hide(): void {
    this.closed(false);
    this.host.card.style.display = 'none';
    this.open(false);
    this.closePanel();
    this.anim = null;
    this.earned = '';
    this.host.result?.('', '', false);
  }

  get cardOpen(): boolean {
    return this.host.card.style.display === 'block';
  }

  // ---- per frame -----------------------------------------------------------------------------------
  frame(sim: FlockSim): void {
    const p = this.host.params();
    if (p.mode === 'daily' && sim.seed !== dailySeed(new Date())) {
      // a typed / drawn seed leaves `daily`: back to the player's own settings, on that seed
      this.leaveDaily();
      this.host.setSeed(sim.seed);
    }
    if (sim.run !== this.run) {
      // a new run (reseed / reset): clear the board
      this.run = sim.run;
      this.shown = false;
      this.finishedAt = 0;
      this.closed(false);
      this.bustReason = null;
      this.bonusAt = 0;
      this.slot = 0;
      this.lastMult = 1;
      for (const pop of this.pops) pop.el.remove();
      this.pops.length = 0;
      this.flashes.clear();
      this.feedEl.textContent = '';
      this.feedNew = 0;
      this.banners.length = 0;
      this.banner = null;
      this.objSig = '';
      this.layout0 = sim.layout; // what the course STARTED as — a wave re-lays both, the best-score key must not move
      this.obstacleGroups0 = sim.obstacleGroups;
      this.best = this.records.bestFor(this.courseKey(sim));
      this.hide();
      if (sim.sideObjectives.length)
        this.queueBanner('start', 'Side objectives<small>' + (sim.sideObjectives as { label: string; hint: string }[]).map((o) => `<b>${esc(o.label)}</b> — ${esc(o.hint)}`).join('<br>') + '</small>', 4.5);
    }
    while (sim.scoreEvents.length) {
      const ev = sim.scoreEvents.shift() as ScoreEvent;
      if (ev.points > 0 || ev.kind === 'standoff' || ev.kind === 'stray') this.addPop(ev, sim); // (a target game's unwanted sheep: its cost is shown)
      this.eventBanner(ev, sim);
    }
    this.stepPops();
    this.stepBanner();
    const sc = sim.score();
    const e = this.el;
    e.pts.textContent = fmt(sc.total);
    e.mult.textContent = '×' + sc.mult;
    e.mult.classList.toggle('live', sc.comboLive || sc.mult > 1);
    e.mult.classList.toggle('frenzy', sc.frenzyT > 0);
    if (sc.mult > this.lastMult) {
      e.mult.classList.remove('bump');
      void e.mult.offsetWidth;
      e.mult.classList.add('bump');
    }
    this.lastMult = sc.mult;
    e.frz.classList.toggle('on', sc.frenzyT > 0);
    if (sc.frenzyT > 0) e.frz.textContent = 'FRENZY ' + sc.frenzyT.toFixed(1) + 's';
    e.bar.classList.toggle('frenzy', sc.frenzyT > 0);
    e.barFill.style.width = (sc.windowLeft * 100).toFixed(1) + '%';
    const sig = sc.strikes + '/' + sc.strikeMax;
    if (e.strikes.dataset.sig !== sig) {
      e.strikes.dataset.sig = sig;
      let marks = '';
      for (let i = 0; i < sc.strikeMax; i++) marks += `<b class="${i < sc.strikes ? 'on' : ''}">✕</b>`;
      e.strikes.innerHTML = marks;
    }
    // the time this game has run, counting up beside the marks (owner 2026-11-25): mm:ss, the sim's own clock, so it stops with the run
    const secs = Math.max(0, Math.floor(sc.raw.t));
    const mmss = (n: number): string => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
    // a recorded game: its own length after it, blue whatever the game's own time is (owner 2026-11-26)
    const time = mmss(secs) + (this.recordedTicks === null ? '' : `<i> / ${mmss(Math.floor(this.recordedTicks / 60))}</i>`);
    // against a recorded game's length the game's own time is green up to 80% of it, yellow up to all of it, red past it (owner 2026-11-26)
    const of = this.recordedTicks === null ? 0 : sc.raw.t / (this.recordedTicks / 60);
    const pace = this.recordedTicks === null ? '' : of <= 0.8 ? 'ahead' : of <= 1 ? 'near' : 'over';
    if (e.timer.dataset.pace !== pace) e.timer.dataset.pace = pace;
    if (e.timer.dataset.sig !== time) {
      e.timer.dataset.sig = time;
      e.timer.innerHTML = time;
    }
    const day = this.dayLabel ?? '';
    if (e.day.textContent !== day) e.day.textContent = day;
    const value = `<small>flock</small>${fmt(sc.flockValue)}`;
    if (e.value.innerHTML !== value) e.value.innerHTML = value;
    e.value.classList.toggle('falling', !!sc.draining);
    const bestTxt = this.best ? `${sc.mode === 'daily' ? 'daily best' : 'best'} ${fmt(this.best.total)}` : sc.mode === 'daily' ? 'daily ' + sim.seed : '';
    const sub =
      (sc.mode === 'waves'
        ? `<span class="${sc.clock < 15 ? 'low' : ''}">⏱ ${clock(sc.clock)} · wave ${sc.wave + 1}</span>`
        : sc.parLeft >= 0
          ? `par ${clock(sc.parLeft)}`
          : `<span class="over">over ${clock(-sc.parLeft)}</span>`) + (bestTxt ? `<span class="best">${esc(bestTxt)}</span>` : '');
    if (e.sub.innerHTML !== sub) e.sub.innerHTML = sub;
    const osig = (sc.objectives as { id: string; state: string }[]).map((o) => o.id + o.state).join('|');
    if (osig !== this.objSig) {
      this.objSig = osig;
      e.objs.innerHTML = (sc.objectives as { state: string; hint: string; label: string }[])
        .map((o) => `<li class="${o.state}" title="${esc(o.hint)}">${o.state === 'met' ? '✓' : o.state === 'lost' ? '✗' : '◻'} ${esc(o.label)}</li>`)
        .join('');
    }
    if (sim.run.finished && !this.finishedAt) this.finishedAt = now();
    if (sim.run.finished && !this.shown && now() - this.finishedAt >= CARD_DELAY) {
      this.shown = true;
      this.showCard(sim);
      this.best = this.records.bestFor(this.courseKey(sim));
    }
    this.stepCard();
  }

  /** The score line(s) for the drawer's debug HUD. */
  hud(sim: FlockSim): string {
    const sc = sim.score();
    const t = sc.mode === 'waves' ? `clock ${clock(sc.clock)}  wave ${sc.wave + 1}` : `time ${sc.raw.t.toFixed(0)}s  ${sc.parLeft >= 0 ? 'par −' + clock(sc.parLeft) : 'over +' + clock(-sc.parLeft)}`;
    return `${t}\nscore ${fmt(sc.total)}  ×${sc.mult}  strikes ${sc.strikes}/${sc.strikeMax}  panics ${sc.panics}${this.best ? '  best ' + fmt(this.best.total) : ''}`;
  }
}
