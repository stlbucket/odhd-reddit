// Ported from web/sheep/lib/sheep-sim.js (§1 SIM: COMMANDS + FlockSim) (the prototype, a classic script) to an ES module.
// Behaviour is byte-for-byte the prototype's: only `export`, imports and type annotations were added.
import { DMath } from '../../core/dmath'; // the maths every engine rounds alike: never Math.sin and its relatives here (eslint)
import { angleDiff, clampLen, coneKFromDeg, convexHull, distToHull, distToSeg, makePRNG, smoothstep, vec2 } from './math';
import { friendFor } from './friends';
import { AWARDS, RANKS, RANK_KEYS, SIDE_OBJECTIVES, SIDE_OBJECTIVES_AT_WIN } from './settings';
// The dog's command vocabulary (POC-v6: `easy` replaced `stand`). §3 issues
// these; anything else is treated as a recall. POC-v10: the C11/D4 variants
// are NOT new verbs — they ride setCommand's opts ({easy} on a flank,
// {side} on lie_down) into the dog-state fields flankEasy / lieSide.
// Owner 2026-11-19: `stand` (was `lean`) is a held verb like lie_down; `bark` and `shove` are
// one-shots that ride on top of the live command (setCommand handles them first
// and never changes d.command) — they are verbs, not the E3 impulse flavours.
// Owner 2026-11-20 (the shepherd pad, docs/commands-analysis.md): the traditional verbs the game
// lacked — `get_back`, `get_out`, `steady` and `look_back` modify what the dog is doing,
// `stay_there` is a held verb (a neutral stop on his feet).
// The arcade pad's Easy button (owner 2026-11-25): `opts.pace` 1 or 2 on an easy or a gentle flank sets his top
// speed to this share of the full pace of what he is doing (a flank: dogVMax; a drive: walk on's), in place of
// easy's own speeds. Any command without it clears it.
export const PACE_FRAC = [1, 1 / 2, 1 / 4]
const paceFrac = (pace: number): number => (pace === 1 ? 1 / 2 : pace === 2 ? 1 / 4 : 1)

export const COMMANDS = new Set(['come_by', 'away', 'walk_on', 'easy', 'lie_down', 'that_ll_do', 'stand', 'bark', 'shove',
  'get_back', 'get_out', 'steady', 'look_back', 'stay_there', 'run_off'])

/** Run off (the easter eggs, owner 2026-11-26): how long the dog runs where he likes before his command has him again, seconds, when the run-off names no time of its own. */
const RUN_OFF_TIME = 1.5

// FlockSim — owns all sheep state + integration. Pure: receives `params` as data,
// exposes `sheep`, `ticks`, `step(dt)`. No DOM, no rendering.
/**
 * The `cross` bull layout's two walks (owner 2026-11-30, the Bulls' Field; placeBulls has `side` and `up`). The first:
 * from the corner diagonally opposite the group a come by reaches second, setting off at once for the point three
 * quarters of the way up the other side fence. The second: from half way up the first one's side fence to the corner
 * by the gate's wall on the other side, after 9 seconds.
 */
const CROSS_BULLS = [
  { from: { side: 1, up: 0 }, to: { side: -1, up: 0.75 }, wait: 0 },
  { from: { side: 1, up: 0.5 }, to: { side: -1, up: 0 }, wait: 9 },
]

export class FlockSim {
  [key: string]: any // the prototype keeps its state in ad-hoc fields (loosely typed in this port)
  constructor(params: any) {
    this.p = params
    this.ticks = 0
    this.sheep = []
    this.obstacles = []
    this.bulls = []       // B1 (POC-v17): wandering bulls — moving solids, kept apart from the static obstacles
    this.driveGates = []  // FO1 (POC-v14)
    this.courseRev = 0    // bumps whenever the course furniture is re-laid (pages rebuild on it)
    this.reseed(params.seed)
    // dog: a steering agent. `command` sets target/facing/intensity (P4); facing
    // is derived (eye on the flock's GCM), never manually steered. The home
    // post comes from placeGate (the handler stands by the gate, P6).
    const home = { ...this.home }
    this.gcm = { x: params.canvasW / 2, y: params.canvasH / 2 }
    this.hull = []        // convex hull of the working flock — the herd perimeter (POC-v6 P0)
    this.dog = {
      pos: { ...home }, vel: { x: 0, y: 0 }, facing: 0,
      command: 'that_ll_do', target: { ...home }, intensity: 1,
      owner: { ...home }, flankAngle: 0, flankR: 0, flankT: 0, flankParked: false, flankArmed: false, flankWaypoint: false, parkT: 0, handoff: null,
      driveDist: params.R_drive, stallT: 0, driveT: 0, fwdEMA: 0,
      impulse: null, impulseFactor: 1, nip: null,
      flankEasy: false, lieSide: 0, // POC-v10 variants: C11 gentle flank / D4 offset down
      avoidSide: 0,                 // which way round the obstacle he is currently skirting (0 = clear)
      splitAim: false,              //   …entering a take: his drive line points away from the rest of the flock, not at the pen (enterTake)
      these: false,                 // owner 2026-11-21: Take these (a flocklet is his working flock, `work`)
      takeLost: 0,                  //   …and how many taken ewes have got out of his pressure radius this course
      take: -1,                     // owner 2026-11-21: Take this (the golden ewe he works alone, her index), -1 when none
      takeThis: null,                 // owner 2026-11-21: Take This ({i: the golden ewe, t}), null when none
      getIn: null,                    // owner 2026-11-21: Get In ({cut, exit, t, in}: his run across the weak spot of a sheep wall), null when none
      runOff: null,                 // the easter eggs (owner 2026-11-26): a live run-off ({t, a, w, T}: so far, heading, turn per second, for how long), null when none
      bark: null, shove: null,      // owner 2026-11-19: a live bark burst / shove ({t}), null when none
      back: null, backHold: 0,      // owner 2026-11-20: a live get-back retreat ({t}); seconds the drive governor may not close again
      flankWide: false,             //   get out: this flank rides a wider ring
      pace: 0,                      //   the arcade pad's Easy (owner 2026-11-25): 0 none, 1 half of full pace, 2 a quarter (PACE_FRAC; owner 2026-11-29, once two thirds and one third)
      steady: false,                //   steady: slowed and given ground (lights the pad)
      eyeFade: 0,                   //   seconds left in which his eye may only come on gradually (eyeFadeIn), set by a command change
      work: null,                   //   look back: the Set of sheep he is working instead of the whole flock (null = all)
    }
    this.faceFlock()      // F1: never spawn staring at a fence
    this.crush = 0        // live crush at the gate mouth (density × forward pressure)
    this.trotTurnT = 0    // T5 (POC-v13): seconds left of the turn window after the dog ends / reverses a sweep
    this.trotDogSweep = 0 //   sign of the dog's live flank sweep last tick (0 = not sweeping)
    this.gateCone = { len: 0, ang: 0 } // G5 (POC-v13): extra reach of the gate's draw along `ang` (from the mouth toward the trot leaders)
    this.crossT = 0       // G6: seconds left in which the gate draws nobody, after the dog crossed the stream (updateCross)
    this.crushTime = 0    // seconds sustained over threshold
    this.injuries = 0     // down-sheep count (welfare hit; scoring uses it in P6)
  }

  // Fresh count-up scoring state for a new run (called on reseed, via spawn).
  // POC-v14: `points` only ever grows (but for fine(): the stand-off game's stomp and feint); `tally` splits it into the card's
  // lines; `scoreEvents` is a queue the PAGES drain to draw their pops and
  // banners (the sim never reads it). POC-v15 adds the chain record, strikes,
  // condition statistics, jackpots, end multipliers and the side objectives.
  resetRun() {
    this.run = { t: 0, lineDev: 0, onLine: 0, strag: 0, split: 0, stress: 0, won: false, finished: false, bust: false,
      combo: 1, comboT: 0, comboLive: false, comboBest: 1, breaks: 0, crossings: 0, crossed: 0, calmPenned: 0, commands: 0,
      chain: { n: 0, rushed: 0, points: 0 }, chains: 0, longest: 0, frenzyT: 0, frenzyStep: 0, gateMult: 0,
      tiers: { rushed: 0, calm: 0, perfect: 0 },
      strikes: 0, panics: 0, slams: 0, lastStrikeT: -1e9, lieDowns: 0, fullFlanks: 0, trotEver: false,
      value: 0, valueStart: 0, condMean: 1, condMin: 1, draining: false,
      awards: [], awardList: [], jackpots: [], endMults: [], endMult: 1, playPoints: 0, specials: [], reference: 0,
      wave: 0, waveInjuries: 0, waveStrikes: 0, waveRushed: 0, wavePoints: 0, clock: this.p.waveClock }
    this.points = 0
    this.tally = {}
    this.scoreEvents = []
    this.talk = [] // the gate friends' words as their sheep are penned ({ who, says, reply }): the page drains it (onPenned)
    this.sideObjectives = []
  }

  tallyAdd(kind: any, points: any) { if (points) this.tally[kind] = (this.tally[kind] || 0) + points }

  pushEvent(ev: any) {
    this.scoreEvents.push(ev)
    if (this.scoreEvents.length > 256) this.scoreEvents.shift() // nobody draining (headless) → bounded
  }

  // Add points for something that happened at (x, y) — the one way points
  // enter the total apart from a pen crossing. Also used by lib/assault-sim.js.
  award(kind: any, points: any, x: any, y: any, label: any, i?: any) { // i: the sheep that earned it, when one did (the pages flash it)
    points = Math.round(points)
    if (!(points > 0)) return
    this.points += points
    this.tallyAdd(kind, points)
    this.pushEvent({ kind, points, mult: 1, x, y, label: label || '+' + points, i: i === undefined ? -1 : i })
  }

  // Take points away for something that happened at (x, y) (the stand-off game's
  // stomp and feint, owner 2026-11-21). The total can go below zero.
  fine(kind: any, points: any, x: any, y: any, label: any, i?: any, extra?: any) {
    points = Math.round(points)
    if (!(points > 0)) return
    this.points -= points
    this.tallyAdd(kind, -points)
    this.pushEvent(Object.assign({ kind, points: -points, mult: 1, x, y, label, i: i === undefined ? -1 : i }, extra || {}))
  }
  // The stand-off game's results are called out above the pair: the middle of the dog and the ram.
  standoffAt(s: any) { return { x: (s.pos.x + this.dog.pos.x) / 2, y: (s.pos.y + this.dog.pos.y) / 2 } }

  // An announcement with no points of its own (a strike, a frenzy opening, a
  // cleared drive gate, a side objective changing state) — the pages banner it.
  note(kind: any, label: any, x: any, y: any, extra?: any) { this.pushEvent(Object.assign({ kind, points: 0, mult: 1, x, y, label }, extra || {})) }

  jackpot(name: any) { if (!this.run.jackpots.includes(name)) this.run.jackpots.push(name) }

  par() {
    let t = this.p.parBase + this.p.parPerSheep * this.sheep.length
    if (this.compPath) { // CC: plus the required path at half a walk
      const q = this.idealPath
      for (let i = 0; i + 1 < q.length; i++) t += DMath.hypot(q[i + 1].x - q[i].x, q[i + 1].y - q[i].y) / Math.max(1, this.p.walkSpeed * 0.5)
    }
    return t
  }
  quietAllowance() { return this.p.quietHandBase + this.p.quietHandPerSheep * this.sheep.length }

  // What a sheep's kind is worth UNCONDITIONALLY (the conditional kinds — lamb,
  // bellwether, yearling — are settled at the crossing). Feeds the flock value
  // and the reference run.
  kindWorth(s: any) {
    const p = this.p
    return s.kind === 'golden' ? p.goldenMult : s.kind === 'ram' ? p.ramMult : s.kind === 'black' ? p.blackMult : 1
  }

  // SC14: what the sheep still in the pasture could pay, each walked in PERFECT at its present condition.
  flockValue() {
    let v = 0
    for (const s of this.sheep) if (!s.through && !s.down) v += this.p.penPerfectPoints * s.cond * this.kindWorth(s)
    return v
  }

  // SC15: the chain's window — comboWindow at ×1, tightening to comboWindowMin at comboTightenAt.
  comboWindowNow() {
    const p = this.p, at = Math.max(2, p.comboTightenAt)
    const u = Math.max(0, Math.min(1, (this.run.combo - 1) / (at - 1)))
    return p.comboWindow + (p.comboWindowMin - p.comboWindow) * u
  }

  // The chain is over (its window lapsed, a strike, or the run ended). SC21: a
  // chain of perfectFileMin+ crossings with no RUSHED sheep pays its points again.
  endChain(lapse: any) {
    const run = this.run, p = this.p, c = run.chain
    if (!run.comboLive) return
    run.comboLive = false; run.combo = 1; run.frenzyStep = 0
    if (lapse) run.breaks++
    run.chain = { n: 0, rushed: 0, points: 0 }
    if (c.n >= p.perfectFileMin && c.rushed === 0 && c.points > 0) {
      this.jackpot('file')
      this.award('file', c.points, this.gate.x, this.gate.y, 'PERFECT FILE +' + c.points)
    }
  }

  // SC16: a strike — announced, ends the chain and any frenzy, and the
  // strikeMax-th ends the run (a bust). One incident, one strike: a second
  // inside strikeCooldown of the last is not counted. Returns whether it counted.
  // Also called by lib/assault-sim.js (a mortar kill, owner Q96).
  strike(reason: any, x: any, y: any) {
    const p = this.p, run = this.run
    if (run.finished || run.t - run.lastStrikeT < p.strikeCooldown) return false
    run.lastStrikeT = run.t; run.strikes++
    this.endChain(true); run.frenzyT = 0
    this.setObjective('spotless', 'lost')
    const last = p.strikeMax > 0 && run.strikes >= p.strikeMax
    this.note('strike', last ? 'STRIKE ' + run.strikes + ' — BUST' : 'STRIKE ' + run.strikes, x, y, { reason, n: run.strikes, bust: last })
    if (last) { run.bust = true; this.finishRun() }
    return true
  }

  // SC16 (owner Q96): a sheep has reached the fence at speed.
  fenceSlam(s: any) {
    const run = this.run
    if (run.finished || run.t - s.slamAt < this.p.panicRearm) return
    s.slamAt = run.t; run.slams++
    this.strike('slam', s.pos.x, s.pos.y)
  }

  // FO11: a side objective changes state once, from 'open'.
  setObjective(id: any, state: any) {
    for (const o of this.sideObjectives) if (o.id === id && o.state === 'open') {
      o.state = state
      this.note('objective', (state === 'met' ? '✓ ' : '✗ ') + o.label, this.gate.x, this.gate.y, { id, state })
    }
  }

  // FO11: each course states sideObjectiveCount side objectives, drawn on
  // their own PRNG stream from those the course makes possible. None in waves.
  rollSideObjectives(seed: any) {
    this.sideObjectives = []
    const p = this.p, count = Math.round(p.sideObjectiveCount)
    if (p.mode === 'waves' || count <= 0 || this.sheep.length < 4) return
    const has = (k: any) => this.sheep.some((s: any) => s.kind === k)
    const pool = SIDE_OBJECTIVES.filter((o: any) => o.needs === 'golden' ? has('golden') : o.needs === 'bell' ? has('bell') : o.needs === 'gate' ? this.driveGates.length > 0 : true)
    const rnd = makePRNG((seed ^ 0x51ed270b) >>> 0)
    for (let i = 0; i < count && pool.length; i++) {
      const o = pool.splice(Math.floor(rnd() * pool.length) % pool.length, 1)[0]
      this.sideObjectives.push({ id: o!.id, label: o!.label, hint: o!.hint, state: 'open' })
    }
  }

  // The course is laid (flock, drive gates, specials): fix what scoring measures the run against.
  startCourseScoring(seed: any) {
    const run = this.run
    run.reference = this.referenceScore()
    run.value = run.valueStart = this.flockValue()
    this.rollSideObjectives(seed)
  }

  // SC12: the tier a sheep would be penned at this instant, and what a tier pays.
  penTier(s: any) {
    const p = this.p
    const felt = Math.max(s.stress, s.stressAvg) // how worked up it is: this instant, or lately (penStressMemory)
    return s.trot || s.panic || felt >= p.penCalmStress ? 'rushed' : felt < p.penPerfectStress ? 'perfect' : 'calm'
  }
  penBase(tier: string) {
    const p = this.p
    return tier === 'rushed' ? p.penPoints : tier === 'perfect' ? p.penPerfectPoints : p.penCalmPoints
  }

  // SC12–SC15, SC23, SC24 + FO4–FO10: a sheep has just crossed into the pen.
  onPenned(s: any) {
    const p = this.p, run = this.run, g = this.gate
    s.penT = run.t
    if (run.finished) return
    if (this.dog.take >= 0 && this.sheep[this.dog.take] === s) { // a taken sheep goes in: her friend at the gate has a word, and the shepherd answers (the page times it; shown nowhere since 2026-11-27, friends.ts)
      const fr = friendFor(s.kind)
      if (fr) { this.talk.push({ who: fr.id, says: fr.says, reply: fr.reply }); if (this.talk.length > 8) this.talk.shift() }
    }
    // THE TARGET GAMES (owner 2026-11-21: Gold Rush, The Nursery, Black Sheep Row, Skittish Flats): only the target
    // kind is wanted in the pen. Any other sheep that goes in still pays its crossing, and costs targetStrayCost.
    const tk = this.targetKind()
    if (tk && s.kind !== tk) this.fine('stray', p.targetStrayCost, s.pos.x, s.pos.y, 'NOT THAT ONE −' + Math.round(p.targetStrayCost), this.sheep.indexOf(s))
    const tier = this.penTier(s), rushed = tier === 'rushed'
    const base = this.penBase(tier)
    const first = run.crossings === 0
    // SC15: the chain — PERFECT +2, CALM +1, RUSHED holds; no cap
    if (run.comboLive) run.combo += tier === 'perfect' ? 2 : tier === 'calm' ? 1 : 0
    else { run.comboLive = true; run.combo = 1; run.chains++; run.chain = { n: 0, rushed: 0, points: 0 } }
    run.comboT = 0; run.crossings++
    if (run.combo > run.comboBest) run.comboBest = run.combo
    run.tiers[tier]++
    if (!rushed) run.calmPenned++
    // SC23: a live frenzy doubles this crossing and is extended by it; passing a multiple of frenzyEvery opens one
    const frenzy = run.frenzyT > 0
    if (frenzy) run.frenzyT = Math.min(p.frenzyMax, run.frenzyT + p.frenzyExtend)
    const fstep = p.frenzyEvery > 0 ? Math.floor(run.combo / p.frenzyEvery) : 0
    if (fstep > run.frenzyStep) {
      run.frenzyStep = fstep; run.frenzyT = Math.max(run.frenzyT, p.frenzySecs)
      this.jackpot('frenzy'); this.note('frenzy', 'FRENZY — crossings pay double', g.x, g.y)
    }
    let k = 1, tag = ''
    if (s.kind === 'golden') { k = p.goldenMult; tag = 'GOLDEN ' }
    else if (s.kind === 'ram') { k = p.ramMult; tag = 'RAM ' }
    else if (s.kind === 'black') { k = p.blackMult; tag = 'BLACK SHEEP ' }
    else if (s.kind === 'bell') { if (first) { k = p.bellMult; tag = 'BELLWETHER ' } }
    else if (s.kind === 'yearling') { if (!rushed) { k = p.yearlingMult; tag = 'YEARLING ' } }
    else if (s.kind === 'lamb') {
      const m = this.sheep[s.mother]
      if (m && m.through && run.t - m.penT <= p.comboWindow) { k = p.lambMult; tag = 'LAMB ' }
    }
    // SC13: tier × condition (owner Q90), then the kind, the multiplier and a frenzy
    const plain = Math.round(base * s.cond), worth = Math.round(base * s.cond * k)
    const mult = run.combo + run.gateMult, total = worth * mult * (frenzy ? 2 : 1)
    this.tallyAdd('pen', plain); this.tallyAdd('special', worth - plain)
    this.tallyAdd('stream', worth * (mult - 1)); this.tallyAdd('frenzy', total - worth * mult)
    this.points += total
    run.chain.n++; run.chain.points += total
    if (rushed) run.chain.rushed++
    if (run.chain.n > run.longest) run.longest = run.chain.n
    if (s.kind !== 'ewe') run.specials.push(s.kind)
    this.pushEvent({ kind: 'pen', tier, frenzy, points: total, mult, x: g.x, y: g.y, i: this.sheep.indexOf(s), label: tag + '+' + worth + (mult > 1 ? ' ×' + mult : '') + (frenzy ? ' ×2' : '') })
    if (p.mode === 'waves') run.clock = Math.min(p.waveClockMax, run.clock + p.waveSecsPerSheep) // RM5
    let penned = 0, down = 0
    for (const b of this.sheep) { if (b.through) penned++; else if (b.down) down++ }
    const full = penned >= this.sheep.length - down
    // FO11: side objectives that are settled at a crossing
    if (first) this.setObjective('lead_bell', s.kind === 'bell' ? 'met' : 'lost')
    if (s.kind === 'golden') this.setObjective('last_golden', full ? 'met' : 'lost')
    if (rushed) this.setObjective('no_rush', 'lost')
    if (run.chain.n >= Math.ceil(this.sheep.length / 2)) this.setObjective('long_file', 'met')
    // SC24: the crossing that fills the pen
    if (full) {
      const f = tier === 'perfect' ? 1 : tier === 'calm' ? 0.5 : 0
      const pts = Math.round(p.finisherPoints * mult * f)
      if (pts > 0) { this.jackpot('finisher'); this.award('finisher', pts, g.x, g.y, 'LAST SHEEP +' + pts) }
    }
  }

  // Working-flock centroid — drives all dog steering. Excludes penned (through)
  // and down sheep: since P6 the pen is OUTSIDE the field, and a centroid that
  // counted penned sheep dragged the dog to the gate once most were through —
  // he circled the pen instead of fetching the last stragglers (measured).
  computeGCM(whole?: any) {
    const w = whole ? null : this.dog && this.dog.work // look back: only the group he was sent for
    let cx = 0, cy = 0, n = 0
    for (const s of this.sheep) {
      if (s.through || s.down) continue
      if (w && !w.has(s)) continue
      cx += s.pos.x; cy += s.pos.y; n++
    }
    if (n === 0) return { x: this.p.canvasW / 2, y: this.p.canvasH / 2 }
    return { x: cx / n, y: cy / n }
  }

  // Herd perimeter (POC-v6 P0): convex hull of the SAME working set as the
  // GCM (not penned, not down) — so the GCM is always inside it and a ray
  // from the GCM leaves the offset hull exactly once.
  computeHull() {
    const pts = []
    const w = this.dog && this.dog.work
    for (const s of this.sheep) if (!s.through && !s.down && (!w || w.has(s))) pts.push(s.pos)
    this.hull = convexHull(pts)
  }

  distToHull(pt: any) { return distToHull(this.hull, pt) }

  // Radius of the offset perimeter (hull ⊕ disc(offset)) along bearing θ
  // from the GCM: the t at which distToHull(GCM + t·û) = offset. Distance to
  // a convex set is nondecreasing along an outward ray from an interior
  // point, so a bisection finds it. Empty flock → the offset itself.
  perimeterRadius(theta: any, offset: any) {
    if (this.hull.length === 0) return offset
    const g = this.gcm, ux = DMath.cos(theta), uy = DMath.sin(theta)
    let far = 0
    for (const v of this.hull) far = Math.max(far, DMath.hypot(v.x - g.x, v.y - g.y))
    let lo = 0, hi = far + offset + 1
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (distToHull(this.hull, { x: g.x + ux * mid, y: g.y + uy * mid }) < offset) lo = mid; else hi = mid
    }
    return (lo + hi) / 2
  }

  // The perimeter's NUMBERED POINTS (POC-v8, moved here from §2 so the sim
  // can steer by them): each rounded corner's apex + each straight side's
  // midpoint of the offset hull, in clockwise order (cross>0 hull order is
  // visually clockwise on the y-down canvas), each with its outward normal
  // and kind. §2 draws and numbers exactly this list (1 = nearest the gate),
  // the capture snapshot pastes it, and C10 picks a flank's first corner
  // from it. A lone sheep gets four compass points (all 'corner').
  perimeterMarkers(offset: any) {
    const hull = this.hull, m = offset, markers: any[] = []
    if (hull.length === 0) return markers
    if (hull.length === 1) {
      const c = hull[0]
      for (let k = 0; k < 4; k++) {
        const a = -Math.PI / 2 + k * Math.PI / 2
        markers.push({ x: c.x + m * DMath.cos(a), y: c.y + m * DMath.sin(a), nx: DMath.cos(a), ny: DMath.sin(a), kind: 'compass' })
      }
      return markers
    }
    const n = hull.length
    const normalAngle = (a: any, b: any) => DMath.atan2(-(b.x - a.x), b.y - a.y) // (dy, -dx) for cross>0 order
    for (let i = 0; i < n; i++) {
      const prev = hull[(i - 1 + n) % n], v = hull[i], next = hull[(i + 1) % n]
      let a0 = normalAngle(prev, v), a1 = normalAngle(v, next)
      if (a1 < a0) a1 += Math.PI * 2            // turn is always a left turn (≤ 180°)
      const am = (a0 + a1) / 2                   // corner apex (mid-arc)
      markers.push({ x: v.x + m * DMath.cos(am), y: v.y + m * DMath.sin(am), nx: DMath.cos(am), ny: DMath.sin(am), kind: 'corner' })
      const nx = DMath.cos(a1), ny = DMath.sin(a1) // side midpoint, pushed out along the edge normal
      markers.push({ x: (v.x + next.x) / 2 + m * nx, y: (v.y + next.y) / 2 + m * ny, nx, ny, kind: 'side' })
    }
    return markers
  }

  // C10 (POC-v8, owner 2026-08-23): the bearing (from the GCM) of the FIRST
  // CORNER of the perimeter the dog would meet going round in the flank
  // direction from his own bearing — the smallest positive progress
  // (sign × angle) from `from` over the corner apexes. Side midpoints are
  // not corners. null when the perimeter has no corners (no flock).
  firstCornerBearing(sign: any, from: any, offset: any) {
    const g = this.gcm
    let best = null, bestRel = Infinity
    for (const mk of this.perimeterMarkers(offset)) {
      if (mk.kind === 'side') continue
      const b = DMath.atan2(mk.y - g.y, mk.x - g.x)
      const rel = sign * angleDiff(b, from)
      if (rel > 1e-3 && rel < bestRel) { bestRel = rel; best = b }
    }
    return best
  }

  // THE GATE LINE (owner 2026-08-22, amends C8): the line from the GATE
  // tangent to the herd perimeter (hull ⊕ disc(offset)) on the flank's EXIT
  // side — the last point of the sweep from which the WHOLE flock still
  // lies between the dog and the gate. Past it he would be on the gate side,
  // pushing sheep away from the mouth. CW (come-by, sign +1) exits at the
  // clockwise-most silhouette point as seen from the gate; CCW (away) at the
  // counter-clockwise-most. Returns the bearing of that point from the GCM.
  // (Was: the goal→GCM line extended — which on a wide flock ended the flank
  // at the bottom of the herd instead of round at its far edge.)
  // Exact on the rounded hull: the silhouette of a convex rounded polygon
  // from an outside point is always a corner disc, so it is the extreme over
  // vertex discs of (direction to the vertex ± the disc's half-angle).
  // Degenerate (gate inside the offset hull / no flock) → the old line.
  gateLineBearing(sign: any, offset: any) {
    const g = this.gcm, p = this.p
    const goal = this.aim(), G = goal === p.goal ? this.gate : goal // CC6: the line is drawn from the current objective
    if (this.hull.length === 0) return DMath.atan2(g.y - goal.y, g.x - goal.x)
    const fallback = this.oldLine(goal)
    const ref = DMath.atan2(g.y - G.y, g.x - G.x)
    let bestRel = -Infinity, best = null
    for (const v of this.hull) {
      const dx = v.x - G.x, dy = v.y - G.y, D = DMath.hypot(dx, dy)
      if (D <= offset) return fallback
      const phi = DMath.atan2(dy, dx), alpha = DMath.asin(offset / D)
      const ang = phi + sign * alpha
      const rel = sign * angleDiff(ang, ref)
      if (rel > bestRel) {
        bestRel = rel
        const L = Math.sqrt(D * D - offset * offset)
        best = { x: G.x + L * DMath.cos(ang), y: G.y + L * DMath.sin(ang) }
      }
    }
    return DMath.atan2(best!.y - g.y, best!.x - g.x)
  }

  // The old line, for a flock with a sheep in the gate's mouth: straight behind them as the gate sees them. Behind the
  // sheep the gate is not drawing, the ones still to be brought: with a main body going out and a group left behind,
  // the middle of them all is open ground between the two, and a flank from there ended where it began (seed 127316,
  // 2026-12-02). It is the bearing, from the GCM, of the point behind the furthest of them on the line from the goal
  // through their middle. None drawn, or all of them: behind the GCM, as it was.
  oldLine(goal: any) {
    const g = this.gcm, w = this.dog && this.dog.work
    const left = []
    let drawn = false, cx = 0, cy = 0
    for (const s of this.sheep) {
      if (s.through || s.down || (w && !w.has(s))) continue
      if (s.committed || s.gatePull > 0) drawn = true
      else { left.push(s.pos); cx += s.pos.x; cy += s.pos.y }
    }
    if (!drawn || left.length === 0) return DMath.atan2(g.y - goal.y, g.x - goal.x)
    cx /= left.length; cy /= left.length
    const L = DMath.hypot(cx - goal.x, cy - goal.y)
    if (L < 1e-6) return DMath.atan2(g.y - goal.y, g.x - goal.x)
    const ux = (cx - goal.x) / L, uy = (cy - goal.y) / L
    let far = 0
    for (const q of left) far = Math.max(far, (q.x - cx) * ux + (q.y - cy) * uy)
    far += this.p.perimeterMargin
    return DMath.atan2(cy + far * uy - g.y, cx + far * ux - g.x)
  }

  // F1 (POC-v4): at spawn and on every reseed the dog watches the flock from
  // the very first frame — facing is derived here too, never left at a
  // hardcoded angle.
  faceFlock() {
    const g0 = this.computeGCM()
    this.dog.facing = DMath.atan2(g0.y - this.dog.pos.y, g0.x - this.dog.pos.x)
  }

  // Strömbom f(N): the flock is cohesive (→ drive) when every sheep is within
  // r_sep·N^(2/3) of the GCM; otherwise collect the outliers first.
  isCohesive() {
    const p = this.p
    const active = this.sheep.filter((s: any) => !s.down && !s.through)
    if (!active.length) return true
    const fN = p.r_sep * DMath.pow(active.length, 2 / 3)
    for (const s of active) if (vec2.dist(s.pos, this.gcm) > fN) return false
    return true
  }

  // Player input calls this (via §3) — sets only the command + per-command entry
  // state, so §1 owns the whole player→command→target→steering chain.
  setCommand(cmd: any, opts: any = {}) {
    const d = this.dog, g = this.gcm, p = this.p
    if (!COMMANDS.has(cmd)) cmd = 'that_ll_do'  // unknown verb (e.g. the retired 'stand') → recall, never a phantom state
    if (!this.autoCmd) d.splitAim = false // the player's command: the drive line is the pen's again (enterTake)
    if (!this.autoCmd && this.split) this.split.hold = 0 // a command is his answer: the pause for the choice is over
    if (cmd !== 'bark') { this.dropTakeThis(); this.dropGetIn() } // any other command calls a Take This, or a Get In, off
    // BARK (owner 2026-11-19): a one-shot startle burst — every sheep within
    // barkRadius feels a barkSpike of threat fading over barkBurst (flee()),
    // eye cone or not. The dog keeps doing what he was doing.
    if (cmd === 'bark') {
      d.bark = { t: 0 }
      this.countCommand(cmd) // Quiet Hand / Few words: a command like any other
      return
    }
    // SHOVE (owner 2026-11-19): for shoveTime the dog walks straight in on the
    // group in front of him, ignoring the drive trail gap (stepDog), then drops
    // back to the command he is on — which a shove never changes.
    // RUN OFF (the easter eggs, owner 2026-11-26; src/ui/eggs.ts): for `opts.time` seconds (RUN_OFF_TIME when none is
    // given) the dog runs flat out the way `opts.angle` points, bending round at `opts.turn` radians a second (none: a
    // straight line), whatever he was told (stepDog), then drops back to the command he is on, which a run-off never changes.
    // No pad gives it; a game without one plays exactly as it did before there was such a verb.
    if (cmd === 'run_off') {
      d.runOff = { t: 0, a: Number(opts.angle) || 0, w: Number(opts.turn) || 0, T: Number(opts.time) || RUN_OFF_TIME }; d.shove = null; d.nip = null; d.back = null
      this.countCommand(cmd)
      return
    }
    if (cmd === 'shove') {
      d.shove = { t: 0 }; d.nip = null; d.back = null
      this.countCommand(cmd)
      return
    }
    const flanking = d.command === 'come_by' || d.command === 'away'
    const driving = d.command === 'walk_on' || d.command === 'easy'
    let steadied = false
    // GET BACK (owner 2026-11-20): the mirror of a shove — for backTime the dog
    // backs straight off the sheep (stepDog), then goes on with his command from
    // there. On a drive his standoff grows by the same step and the governor
    // may not close it again for backHold. Nothing to back off from at heel.
    if (cmd === 'get_back') {
      if (d.command === 'that_ll_do') return false
      d.back = { t: 0 }; d.shove = null; d.nip = null
      this.fullPace()
      if (driving) this.giveGround(1)
      this.countCommand(cmd)
      return
    }
    // GET OUT (owner 2026-11-20): the flank he is on swings out to a wider ring
    // (perimeterMargin × flankWideMult) until it ends. Only a flank can go wider.
    if (cmd === 'get_out') {
      if (!flanking) return false
      if (!d.flankWide || d.flankEasy) this.countCommand(cmd)
      d.flankWide = true
      this.fullPace()
      return
    }
    // STEADY (owner 2026-11-20): slower AND further off. A flank turns gentle
    // and wide; a drive drops to easy and gives half a get-back of ground.
    // Either way he then moves at steadySpeedFrac × easy's pace (stepDog).
    if (cmd === 'steady') {
      if (flanking) {
        if (!d.steady) this.countCommand(cmd)
        d.flankEasy = true; d.flankWide = true; d.steady = true; d.pace = 0
        return
      }
      if (!driving) return false
      if (d.steady) return
      cmd = 'easy'; steadied = true // falls through: an easy like any other, then the ground is given below
    }
    // LOOK BACK (owner 2026-11-20): the dog leaves the group he has and takes
    // the largest group left behind as his flock — the centre and perimeter his
    // flanks and drives are computed round (step) — until it rejoins the rest
    // or he is told to look back again. False: nobody is left behind.
    if (cmd === 'look_back') {
      this.split = null
      if (d.work) { d.work = null; d.take = -1; d.these = false }
      else {
        const idx: any[] = []
        this.sheep.forEach((s: any, i: any) => { if (!s.through && !s.down && !s.lost) idx.push(i) })
        const { labels, sizes, mainLabel } = this.clusterLabels(idx)
        let pick = -1, pickN = 0
        for (const [k, v] of sizes) if (k !== mainLabel && v > pickN) { pick = k; pickN = v }
        if (pick < 0) return false
        d.work = new Set(idx.filter((i: any) => labels.get(i) === pick).map((i: any) => this.sheep[i]))
      }
      this.reworkFlock()
      this.countCommand(cmd)
      return
    }
    // E3: walk-on while EASY = a pressure IMPULSE, not a command change —
    // the dog fires a brief envelope and stays in easy (POC-v6 I4; was
    // stand). Flavor named by the caller (§3 modifiers): shove / bark / lean.
    // The shepherd pad's walk on is always the full drive: it sends {push: false} (owner 2026-11-20).
    // Owner 2026-11-21: the shove is gone from the game. A plain walk on from easy is the full drive on
    // either pad; only a caller that names a flavour (`opts.impulse`) still fires the envelope.
    if (cmd === 'walk_on' && d.command === 'easy' && opts.push !== false && opts.impulse) {
      const f = opts.impulse || 'shove'
      const K: any = ({ shove: ['shoveMult', 'shoveDur', 'shoveDecay'],
                  bark: ['barkMult', 'barkDur', 'barkDecay'],
                  lean: ['leanMult', 'leanDur', 'leanDecay'] } as any)[f] || []
      d.impulse = { name: f, mult: p[K[0]], dur: p[K[1]], decay: p[K[2]], t: 0 }
      this.countCommand(cmd) // SC19 Quiet Hand: an impulse is a command too
      return
    }
    const was = d.command + '|' + d.flankEasy + '|' + d.lieSide, wasPace = d.pace
    d.impulse = null; d.nip = null // a new command calls the dive off
    if (d.shove) d.shove = null    // …and a shove (a bark burst rides on: it is a sound, not a move)
    if (d.runOff) d.runOff = null  // …and a run-off
    d.back = null; d.steady = false //  …and a get-back; steady lasts until the next command
    d.flankWide = (cmd === 'come_by' || cmd === 'away') && (opts.wide === undefined ? cmd === d.command && d.flankWide : !!opts.wide) // get out: the same flank given again stays wide
    // POC-v10 (owner 2026-08-24): the C11/D4 variants ride the entry opts —
    // never new verbs. Every other command clears them.
    d.flankEasy = (cmd === 'come_by' || cmd === 'away') && !!opts.easy
    d.pace = (d.flankEasy || cmd === 'easy') && (opts.pace === 1 || opts.pace === 2) ? opts.pace : 0
    d.lieSide = cmd === 'lie_down' ? Math.sign(opts.side || 0) : 0
    if (cmd === 'come_by' || cmd === 'away') {    // start the flank from current bearing
      const sign = cmd === 'come_by' ? 1 : -1
      d.flankAngle = DMath.atan2(d.pos.y - g.y, d.pos.x - g.x)
      d.flankR = DMath.hypot(d.pos.x - g.x, d.pos.y - g.y) // seed ring at the dog's radius
      d.flankT = 0; d.flankParked = false; d.flankArmed = false; d.parkT = 0; d.handoff = null // fresh flank → fresh C8 gate-line watch
      // C10 (POC-v8, owner 2026-08-23): a dog NOT close to the herd perimeter
      // — further than flankCornerFrom outside the dotted line; 0 since Q46,
      // i.e. ANY dog outside the line — does not cut
      // in to the nearest bit of it; his first waypoint is the FIRST CORNER
      // of the outline he would meet in the flank direction, and the point
      // holds there until he arrives (stepDog), then the sweep begins. A dog
      // already on or near the line (or inside it) picks the line up where
      // he stands, as before.
      d.flankWaypoint = false
      if (this.hull.length && this.distToHull(d.pos) > p.perimeterMargin + p.flankCornerFrom) {
        const corner = this.firstCornerBearing(sign, d.flankAngle, p.perimeterMargin)
        if (corner !== null) {
          d.flankAngle = corner; d.flankWaypoint = true
          // aim at the corner NOW: stepDog tests "on the point" against
          // d.target before it recomputes it, and the stale heel target
          // would read as arrived and release the hold on the first tick
          const rr = this.perimeterRadius(corner, p.perimeterMargin)
          d.target = { x: g.x + rr * DMath.cos(corner), y: g.y + rr * DMath.sin(corner) }
        }
      }
    }
    // Reset the walk-on standoff only on a *reposition* command — so it stays
    // crept-in through a lie-down ↔ walk-on rhythm (otherwise each walk-on
    // re-entry kicks the dog back out to arm's length and kills the drive).
    if (cmd === 'come_by' || cmd === 'away' || cmd === 'that_ll_do')
      d.driveDist = this.p.R_drive
    d.stallT = 0; d.driveT = 0 // fresh command → fresh stall watch + spool-up (E2)
    d.fwdEMA = this.p.stallSpeed * 3 // seeded optimistic so spool-up can't false-trip
    d.command = cmd
    if (steadied) { d.steady = true; this.giveGround(0.5) }
    if (was !== cmd + '|' + d.flankEasy + '|' + d.lieSide || wasPace !== d.pace) { // SC19 Quiet Hand — repeats of the live command are free
      d.eyeFade = 2 * this.p.eyeFadeIn // the new eye comes on over eyeFadeIn (flee); twice that covers a rise past 1
      this.countCommand(cmd)
      if (cmd === 'lie_down') { this.run.lieDowns++; this.setObjective('on_feet', 'lost') }                 // Never Sat
      if ((cmd === 'come_by' || cmd === 'away') && !d.flankEasy) this.run.fullFlanks++                       // Steady Away
    }
  }

  // Get back, get out and look back put him back to full pace (owner 2026-11-20: every command
  // but easy, steady and the stops clears the pad's pressure circles): an easy drive is a walk on
  // again, a gentle or steady flank a plain one. A stopped dog stays stopped.
  fullPace() {
    const d = this.dog
    d.steady = false; d.flankEasy = false; d.pace = 0
    if (d.command === 'easy') { d.command = 'walk_on'; d.stallT = 0; d.fwdEMA = this.p.stallSpeed * 3 }
  }

  // Get back / steady on a drive: `k` get-back steps more standoff, held for backHold.
  giveGround(k: any) {
    const p = this.p, d = this.dog
    const step = Math.min(p.walkSpeed, p.vMax) * p.backSpeedFrac * p.backTime * k
    d.driveDist = Math.min(p.R_drive * p.backMaxFrac, d.driveDist + step)
    d.backHold = p.backHold
  }

  // HEEL NIP (owner 2026-11-18): not a command — the dog dives at the heels of
  // a sheep that is STANDING HIM OFF (stepDog), bites, and goes straight back
  // to the command he was on. The bitten sheep runs flat out from him for
  // heelNipDur and its stand is broken. Only a sheep standing him off inside
  // heelNipReach can be nipped — nipTarget() is its index (-1: none), which is
  // also what the pad reads to show the button only while a nip can happen.
  // Standing him off (owner 2026-11-20) is the ram's stand, or ANY sheep that
  // has held its ground for standOffWait under a working dog (`defy`, flee()).
  nipTarget() {
    const p = this.p, d = this.dog
    if (this.run.finished || d.nip || d.takeThis) return -1 // (a golden ewe held for a Take This is his to meet, not to nip)
    if (this.interaction && !this.standoff) return -1 // a special sheep with no game of its own is being met: nothing to nip
    let best = -1, bestD = p.heelNipReach
    for (let i = 0; i < this.sheep.length; i++) {
      const s = this.sheep[i]
      if (!(s.stand || s.defy) || s.through || s.down || s.lost) continue
      if (s.kind === 'ram' && this.standoffCool > 0) continue // a ram is the stand-off game's: no quick nip in the gap between two games
      const dd = vec2.dist(s.pos, d.pos)
      if (s.kind === 'ram' && p.standoffPeriod > 0 && dd > this.ramReach()) continue // …nor from further off than his game starts (startsRam)
      if (dd <= bestD) { bestD = dd; best = i }
    }
    return best
  }

  // THE INTERACTION (owner 2026-11-21): a special sheep (any kind but 'ewe')
  // triggers its confrontation with the dog by its kind's OWN rule (WHAT STARTS A
  // CONFRONTATION, below: startsRam, startsLamb, …; the golden ewe's is Take This).
  // `interaction` is null between them: { i: the sheep, kind, t: s so far }. The
  // view closes in on the pair while it is set. The ram's interaction is the
  // stand-off game below, the golden ewe's is the turn. The other kinds have no game yet: the sheep is rooted
  // facing him (`stand`) and the dog holds with his eye on her for
  // interactionHold; she is then `met`, and triggers nothing more until she has
  // been outside the radius again. standoffGap separates any two interactions.
  //
  // THE STAND-OFF GAME (owner 2026-11-21): a RAM standing the dog off (his stand,
  // or holding his ground for standOffWait) inside half the dog's pressure radius
  // (R_flee × standoffStartFrac, startsRam) starts it. The dog first closes quickly
  // to standoffStartLens body lengths of him (phase 'close': no bar yet, the ram
  // rooted), and the ceremony begins there. A dog nearer than that is put back to
  // that distance as it starts. He then creeps in on the
  // ram at standoffCreep, crouched (`crouch`, for the view), until he is
  // standoffCreepTo px from him, and stays crouched there; the ram is rooted, and a bar sweeps
  // feint (0) → nip (100) and back every standoffPeriod. It starts at a random
  // point of that sweep each time (standoffRandomStart). The heel-nip press reads
  // the bar:
  //   ≥ standoffNipAt    NIP    the dog dives and bites: the ram BOLTS if the stomp band was already rushing (the dog all the way in), or goes off at a FAST TROT if the nip was early (driveOff); +standoffNipPoints when the bite lands
  //   ≥ so.stompAt       STOMP  a near miss (the ram never hits him); −standoffStompCost. The dog gets off him,
  //                             back to standoffBackoff px outside the radius ('stomp'), and walks straight back
  //                             on to him ('walk'). At the radius, standoffRematch of the time the ram stands
  //                             him off again (a new bar); otherwise he bolts, flat out ('bolt')
  //   below              FEINT  the ram turns and goes off at a SLOW TROT (driveOff); −standoffFeintCost
  // All three die away fast, and each halves that ram's boldness (driveOff).
  // The stomp band grows as the dog creeps in: so.stompAt is standoffStompAt at
  // the distance the game started from (so.gap0) and standoffStompNear once he
  // has stopped. The nip band does not move. Once he has stopped (so.there) the
  // band rushes on down at standoffStompRush %/s, and at standoffStompFloor with
  // no press the ram stomps.
  // THE STOMP itself (owner 2026-11-21): the ram rears up on his hind legs and
  // jumps standoffStompJump px at the dog, landing on all four, over
  // standoffStompJumpT, while the dog gets off him. so.rear (0–1: how far up he
  // is) and so.hop (0–1: how far through the jump) are the view's pose; the sim
  // moves him along the line to where the dog stood when he stomped.
  // No press for standoffTimeout is a feint. Each result is held for standoffShow
  // (the view stays close), and no new game starts for standoffGap after one ends.
  // The rest of the field carries on; commands given meanwhile land, but the dog
  // only moves on them once the game is over. `standoff` is null between games:
  //   { i: the ram, t: s of this sweep, phase: 'close'|'bar'|'nip'|'stomp'|'walk'|'bolt'|'feint', pt: s in the phase, stomps, at: the bar when pressed, rear, hop: the ram's stomp (above), crouch: the dog is low to the ground (creeping in, then holding there), gap0: px between them at the start, stompAt: where the stomp band starts now }
  // Each bar starts somewhere else (owner 2026-11-21): a random point of the sweep, going either way.
  standoffStart() { return this.p.standoffRandomStart && this.p.standoffPeriod > 0 ? this.rng() * this.p.standoffPeriod : 0 }
  standoffValue() {
    const so = this.standoff, per = this.p.standoffPeriod
    if (!so || !(per > 0)) return 0
    const u = (so.t / per) % 1
    return 100 * (u < 0.5 ? 2 * u : 2 - 2 * u)
  }
  // The ram's own nature in the game (owner 2026-11-21). BOLDNESS: a ram of boldMean plays the bar as set; a bolder
  // one has a wider stomp band from the start (standoffStompAt and standoffStompNear both sit further from the nip
  // band) and it rushes to the auto-stomp point faster, a meeker one the other way: standoffBold is how much, per
  // 0.5 of boldness. STRESS: the bar sweeps 1 + standoffStressSpeed × his stress (0–1, this tick) times as fast.
  standoffBoldness(s: any) {
    const p = this.p
    return Math.max(0.25, Math.min(2, 1 + p.standoffBold * (s.boldness - p.boldMean) / 0.5))
  }
  standoffBand(s: any, at: number) { // where a stomp band set to start at `at` starts for this ram
    const p = this.p
    return Math.min(p.standoffNipAt, Math.max(Math.min(at, p.standoffStompFloor), p.standoffNipAt - (p.standoffNipAt - at) * this.standoffBoldness(s)))
  }
  standoffSpeed(s: any) { return 1 + this.p.standoffStressSpeed * Math.max(0, Math.min(1, s.stress)) }
  standoffZone(v: any) {
    const p = this.p
    const so = this.standoff
    return v >= p.standoffNipAt ? 'nip' : v >= (so ? so.stompAt : p.standoffStompAt) ? 'stomp' : 'feint'
  }
  resolveStandoff(result: any) {
    const so = this.standoff, p = this.p
    if (!so || so.phase !== 'bar') return false
    const s = this.sheep[so.i]
    so.at = this.standoffValue(); so.phase = result; so.pt = 0; so.bit = 0; so.crouch = false
    so.early = !so.there // pressed while the dog was still creeping in, before the stomp band began its rush down the bar
    if (result === 'nip') this.dog.nip = { i: so.i, t: 0, sure: true, early: so.early }
    else if (result === 'stomp') {
      so.stomps++; so.rear = 0; so.hop = 0
      const g = vec2.dist(this.dog.pos, s.pos) // the jump's line: at the dog, as he stands now
      so.hopDir = g > 1e-6 ? vec2.scale(vec2.sub(this.dog.pos, s.pos), 1 / g) : { x: DMath.cos(s.facing), y: DMath.sin(s.facing) }
      const m = this.standoffAt(s); this.fine('standoff', p.standoffStompCost, m.x, m.y, 'STOMP −' + Math.round(p.standoffStompCost), so.i, { zone: 'stomp' })
    } else {
      const m = this.standoffAt(s)
      this.fine('standoff', p.standoffFeintCost, m.x, m.y, 'FEINT −' + Math.round(p.standoffFeintCost), so.i, { zone: 'feint' }) // feint: he turns and trots off, as he does for a walk-on held on him
      s.stand = false; s.standLie = 0; s.standFace = 0; s.holdT = 0; s.defy = false
      this.driveOff(s, 'slow')
    }
    return true
  }
  // HOW A STAND-OFF SENDS THE RAM OFF (owner 2026-11-21). Three ways, by what the press was:
  //   'bolt'  a nip once the stomp band is rushing down the bar (the dog has crept all the way in): the panic sprint
  //   'fast'  an early nip, while the dog is still creeping in: the full trot
  //   'slow'  a feint (or no press): the slow trot
  // Each is a burst straight away from the dog that dies away fast: `offV` (px/s) starts at that pace and halves
  // every standoffRunHalf, and it is over once it is under half a walk (flee(), and the speed cap in the step).
  // Whichever it was, it takes the fight out of him: his boldness is multiplied by standoffBoldLoss (a half),
  // for the rest of the run. A nip that landed ('bolt', 'fast') is also counted (`nips`): nipped ramNipsDone
  // times (twice, owner 2026-11-21) he does not stand the dog off again this course.
  driveOff(s: any, kind: any) {
    const p = this.p, full = p.vMax * p.trotSpeedMult
    s.offKind = kind
    if (kind !== 'slow') s.nips = (s.nips || 0) + 1 // a nip landed (a feint is not one): at ramNipsDone he will not try again (flee)
    s.offV = kind === 'bolt' ? p.vMax * p.panicMult : kind === 'fast' ? full : Math.min(full, p.trotSlowSpeed)
    s.boldness *= p.standoffBoldLoss
    s.yieldT = 0; s.nipT = 0; s.protest = 0
    s.standCool = p.heelNipDur + p.ramStandWait
  }
  // The ram's stomp: up on his hind legs for the first 30% of standoffStompJumpT,
  // then the jump (eased), coming down on to all four as it ends.
  stompJump(so: any, s: any) {
    const p = this.p, T = p.standoffStompJumpT
    const u = T > 0 ? Math.min(1, so.pt / T) : 1
    const ss = (v: number) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c) }
    const hop = ss((u - 0.3) / 0.7)
    const step = (hop - so.hop) * p.standoffStompJump
    so.rear = Math.min(ss(u / 0.3), 1 - ss((u - 0.65) / 0.35))
    so.hop = hop
    if (!(step > 0)) return
    s.pos = vec2.add(s.pos, vec2.scale(so.hopDir, step))
    if (this.solids().length) this.pushOut(s.pos, p.L * 0.5)
    const r = this.playRect()
    s.pos.x = Math.max(r.x0, Math.min(r.x1, s.pos.x)); s.pos.y = Math.max(r.y0, Math.min(r.y1, s.pos.y))
  }
  // TAKE THIS, THE COMMAND (owner 2026-11-21; called Come In until later that day): a golden ewe no longer triggers her interaction
  // by being inside interactionRadius. While one is inside takeThisRadius() of him
  // (two thirds of his pressure radius: R_flee × takeThisRadiusFrac; the view draws it as a
  // gold ring) the pad offers Take This: takeThisTarget() is the nearest such ewe (-1: none). Pressed, she
  // turns to face him and holds, he goes straight in on her at takeThisSpeed
  // (stepDog), and at interactionRadius the interaction starts as before
  // (updateStandoff). Any command calls it off, and so does takeThisTimeout.
  takeThisRadius() { return this.p.R_flee * this.p.takeThisRadiusFrac }
  takeThisTarget() {
    const d = this.dog
    if (this.run.finished || this.interaction || this.standoff || this.standoffCool > 0 || d.nip || d.takeThis || d.take >= 0) return -1 // (not while he has one taken; with a flocklet taken it still is)
    if (this.takeTheseTargets().length >= 2) return -1 // two flocklets in reach: one of them is taken first (Take These / Take Those)
    let best = -1, bestD = this.takeThisRadius()
    for (let i = 0; i < this.sheep.length; i++) {
      const s = this.sheep[i]
      if (!this.turnSpec(s.kind) || s.through || s.down || s.lost || s.boltT > 0 || d.take === i) continue // (a kind with a turn game; not while she is bolting from the last one)
      const dd = vec2.dist(s.pos, d.pos)
      if (dd <= bestD) { bestD = dd; best = i }
    }
    return best
  }
  takeThis() {
    const i = this.takeThisTarget()
    if (i < 0) return false
    const d = this.dog, s = this.sheep[i]
    s.stand = true; s.standLie = 0; s.standFace = 0
    d.takeThis = { i, t: 0 }; d.shove = null; d.back = null; d.impulse = null
    this.countCommand('take_this') // Quiet Hand / Few words: a command like any other
    return true
  }
  dropTakeThis() {
    const c = this.dog.takeThis, s = c ? this.sheep[c.i] : null
    if (s) s.stand = false
    this.dog.takeThis = null
  }
  // His working flock (`d.work`) has changed (look back, take this, leave it): the centre and
  // perimeter are taken again, and whatever he was on picks the new flock up from where he stands.
  reworkFlock() {
    const p = this.p, d = this.dog
    this.gcm = this.computeGCM(); this.computeHull()
    const ng = this.gcm
    d.flankAngle = DMath.atan2(d.pos.y - ng.y, d.pos.x - ng.x) // a live flank picks the new flock up from where he stands
    d.flankT = 0; d.flankParked = false; d.flankArmed = false; d.flankWaypoint = false; d.parkT = 0; d.handoff = null
    d.driveDist = p.R_drive; d.driveT = 0; d.stallT = 0; d.fwdEMA = p.stallSpeed * 3
    d.back = null; d.shove = null; d.nip = null
    this.fullPace()
  }
  // ENTERING A TAKE (owner 2026-11-21): on take this / take these / take those the dog circles round what he
  // has taken to the side the REST of the flock is on, and goes easy there, so the taken sheep walk away from
  // him and from the others. It is the ordinary flank, which stops by itself behind the flock on the drive
  // line and eases into a slow drive: `d.splitAim` points that drive line away from the rest (aim()) instead
  // of at the pen. He takes the shorter way round. It is his own move, not a command of the player's (not
  // counted), and the player's next command ends it: the drive line is the pen's again.
  splitAimPt() { // far off on the side of his flock away from the other sheep near it (within takeAwayReach; all the others if none are), or null when there are no others
    const d = this.dog, w = d.work
    if (!w) return null
    const g = this.gcm, near = this.p.takeAwayReach
    let x = 0, y = 0, n = 0, ax = 0, ay = 0, an = 0 // the others close by (the ones he is cutting her from); failing any, all the others
    for (const s of this.sheep) {
      if (s.through || s.down || s.lost || w.has(s)) continue
      ax += s.pos.x; ay += s.pos.y; an++
      if (vec2.dist(s.pos, g) <= near) { x += s.pos.x; y += s.pos.y; n++ }
    }
    if (!n) { x = ax; y = ay; n = an }
    if (!n) return null
    const dx = g.x - x / n, dy = g.y - y / n, dd = DMath.hypot(dx, dy)
    return dd > 1e-6 ? { x: g.x + (dx / dd) * 1000, y: g.y + (dy / dd) * 1000 } : null
  }
  enterTake() {
    const d = this.dog
    this.reworkFlock()
    d.splitAim = true
    const a = this.splitAimPt()
    if (!a) { d.splitAim = false; return }
    const g = this.gcm
    const station = DMath.atan2(g.y - a.y, g.x - a.x) // behind them on that line: the side the rest are on
    let dv = (station - DMath.atan2(d.pos.y - g.y, d.pos.x - g.x)) % (2 * Math.PI)
    if (dv > Math.PI) dv -= 2 * Math.PI
    if (dv < -Math.PI) dv += 2 * Math.PI
    this.autoCmd = true
    this.setCommand(dv >= 0 ? 'come_by' : 'away')
    this.autoCmd = false
  }
  // TAKE THIS, THE TAKE (owner 2026-11-21): a golden ewe turned on the green is his to work alone (takeEwe; the shepherd calls Take This again). `d.take` is her
  // index (-1: none) and `d.work` is her and nobody else, so every command is computed round her: the
  // flanks circle her, the drives come in behind her, as look back does for a group left behind. While she
  // is taken she does not try to rejoin the others (integrate: no cohesion, alignment or trot) and yields
  // straight to what she feels of the dog (flee: no stand, no protest, no panic); the others do not gather to
  // her either (cohesion). It lasts while she stays
  // inside his pressure radius (R_flee): outside it the take is off (pruneWork; `d.takeLost` counts them, for
  // the page), she behaves as any ewe again and must be taken again with Take This. It also ends on LEAVE IT
  // (leaveIt(), the pad's button in the nip button's place), a look back, or when she is penned, down or lost.
  // No Take This is offered meanwhile. Leave it gives him the whole flock back.
  takeEwe(i: any) {
    const d = this.dog, s = this.sheep[i]
    if (!s || s.through || s.down || s.lost) return false
    d.take = i; d.these = false; d.work = new Set([s]) // (out of a taken flocklet too: she alone is his now)
    this.enterTake()
    return true
  }
  leaveIt() {
    const d = this.dog
    if (!(d.take >= 0)) return false
    d.take = -1; d.work = null; d.splitAim = false
    this.reworkFlock()
    this.countCommand('leave_it') // Quiet Hand / Few words: a command like any other
    return true
  }
  // TAKE THESE (owner 2026-11-21): while a sheep of a FLOCKLET is inside the dog's Take This radius (the same
  // one the special sheep use: takeThisRadius) the pad offers Take These. A flocklet is a cluster of sheep
  // (clusterLabels) other than the largest one on the field, which is the main flock. With TWO flocklets in
  // reach the pad offers Take These (the nearer) and Take Those (the other), and no Take This, special sheep or
  // not: the flocklet is isolated first, then the special sheep. Never more than two: a third in reach is
  // ignored. takeTheseTargets() is the list (sheep indices each). Taken (takeThese(which)), `d.these` is set and `d.work` is the flocklet: every command, and the herd
  // outline, is computed round it; its sheep yield straight to the dog (flee) and it and the other sheep
  // ignore each other (ownSide). It is fixed at the press: a sheep that strays from it is still his. Take This
  // is still offered on a golden ewe in reach; a green turn then takes her alone (takeEwe). It ends on LEAVE
  // THESE (leaveThese()), a look back, a new course, or when all of it is penned, down or lost (pruneWork).
  takeTheseTargets() { // the flocklets on offer, nearest first, two at most: each a list of sheep indices
    const d = this.dog
    const sp = this.split
    if (sp) { // a Get In has just split a group: its two halves, wherever they are, and nothing else
      if (!sp.open || this.run.finished || this.interaction || this.standoff || d.nip || d.takeThis) return []
      const near = (t: any) => Math.min(...t.map((i: any) => vec2.dist(this.sheep[i].pos, d.pos)))
      return [sp.a, sp.b].map((h: any) => this.splitHalf(h)).filter((t: any) => t.length >= Math.max(1, this.p.takeTheseMin) && t.length <= this.p.takeTheseMax).sort((a: any, b: any) => near(a) - near(b))
    }
    if (this.run.finished || this.interaction || this.standoff || d.nip || d.takeThis || d.take >= 0 || d.these) return []
    const idx: any[] = [], R = this.takeThisRadius()
    this.sheep.forEach((s: any, i: any) => { if (!s.through && !s.down && !s.lost) idx.push(i) })
    const { labels, mainLabel } = this.clusterLabels(idx)
    const near = new Map() // flocklet → how near its nearest sheep is, for those inside the radius
    for (const i of idx) {
      const k = labels.get(i)
      if (k === mainLabel) continue // the main flock is not a flocklet
      const dd = vec2.dist(this.sheep[i].pos, d.pos)
      if (dd <= R && !(near.get(k) <= dd)) near.set(k, dd)
    }
    return [...near.entries()].sort((a: any, b: any) => a[1] - b[1])
      .map(([k]: any) => idx.filter((i: any) => labels.get(i) === k))
      .filter((t: any) => t.length >= this.p.takeTheseMin && t.length <= this.p.takeTheseMax) // only a group of takeTheseMin to takeTheseMax sheep can be taken: a bigger one is split first (get in), a smaller one is not a flock to work
      .slice(0, 2) // a third in reach is ignored
  }
  takeTheseTarget() { return this.takeTheseTargets()[0] || null }
  takeThese(which = 0) { // 0: these (the nearer flocklet), 1: those (the other one in reach)
    const t = this.takeTheseTargets()[which]
    if (!t) return false
    const d = this.dog
    this.split = null; d.getIn = null // a half of a Get In's split: the split is settled
    d.these = true; d.take = -1; d.work = new Set(t.map((i: any) => this.sheep[i]))
    this.countCommand(which ? 'take_those' : 'take_these') // Quiet Hand / Few words: a command like any other
    this.enterTake()
    return true
  }
  leaveThese() {
    const d = this.dog
    if (!d.these) return false
    d.these = false; d.work = null; d.splitAim = false
    this.dropGetIn(); this.split = null
    this.reworkFlock()
    this.countCommand('leave_these')
    return true
  }
  // GET IN (owner 2026-11-21): the command that MAKES two flocklets out of one group. It is offered while the
  // dog is near a group that can be split: a sheep of it inside his pressure radius (R_flee), more than
  // getInMinGroup sheep in it unless it is the flocklet he has taken, not the entire herd (every sheep on the
  // field in the one group), at least getInMinSide sheep to go each side, and the group FLAT enough. Only a
  // side of takeTheseMax sheep or fewer is then offered to take; a bigger one is split again. A round group cannot be split; as the dog's
  // pressure flattens it into a wall the chance comes up. Flatness is the group's length over its depth (the
  // root of the ratio of the two principal variances of its sheep's positions: 1 for a round group), and the
  // offer needs getInFlat or more. The WEAK SPOT is the widest gap between neighbours along the wall that
  // leaves getInMinSide sheep each side and, where the group allows, takeTheseMin to takeTheseMax on each (so both sides can be taken); the cut is the middle of that gap. getInTarget() is all of it (null:
  // nothing to split): { sheep, a, b (the two sides, sheep indices), cut, axis (unit, along the wall), flat }.
  // Pressed (getIn()), he runs at getInSpeed to the cut and on across the wall, getInPast beyond it (stepDog),
  // then lies down there (updateGetIn). From the press the two sides ignore each other (ownSide), so they do
  // not close up behind him. The order (owner 2026-11-21): he runs in; from the moment he is in the gap
  // (openSplit) each side walks off along the wall, away from it, for getInPartDur (flee: `partT`) while he
  // runs on across; then the split is OPEN, with two flocklets to see, and the whole field holds still for
  // getInPause (step, choosing()) or until the player takes a side or gives a command: Take These and Take Those are offered
  // on the two sides, wherever they are, the nearer first (takeTheseTargets), and nothing else is. Taking one
  // settles it. Left alone it lapses getInHold after it opened, and the sides are one group again if they are
  // still together. A command before he reaches the gap calls the whole thing off; after, only his run.
  // With a flocklet taken (take these) it is that flocklet he can split, if it has more than getInTakenMax
  // sheep (a smaller one is not split again). The press lets it go: nothing is taken until a half is, so
  // Leave These is never up beside Take These and Take Those.
  getInTarget() {
    const d = this.dog, p = this.p
    if (this.run.finished || this.interaction || this.standoff || this.standoffCool > 0 || d.nip || d.takeThis || d.take >= 0 || d.getIn || this.split) return null
    const idx: any[] = []
    this.sheep.forEach((s: any, i: any) => { if (!s.through && !s.down && !s.lost && (!d.these || d.work.has(s))) idx.push(i) })
    if (d.these && idx.length <= p.getInTakenMax) return null // a taken flocklet this small is not split again: its special sheep is taken (take this), not the flocklet
    let near = -1, nearD = p.R_flee // inside his pressure radius
    for (const i of idx) { const dd = vec2.dist(this.sheep[i].pos, d.pos); if (dd <= nearD) { nearD = dd; near = i } }
    if (near < 0) return null
    const { labels } = this.clusterLabels(idx), k = labels.get(near)
    const c = idx.filter((i: any) => labels.get(i) === k), n = c.length, side = Math.max(1, Math.round(p.getInMinSide))
    if (n < 2 * side) return null
    if (!d.these && n <= p.getInMinGroup) return null // not taken: only a group of more than getInMinGroup sheep
    if (n >= this.sheep.filter((s: any) => !s.through && !s.down && !s.lost).length) return null // never the entire herd
    let mx = 0, my = 0
    for (const i of c) { mx += this.sheep[i].pos.x; my += this.sheep[i].pos.y }
    mx /= n; my /= n
    let sxx = 0, syy = 0, sxy = 0
    for (const i of c) { const x = this.sheep[i].pos.x - mx, y = this.sheep[i].pos.y - my; sxx += x * x; syy += y * y; sxy += x * y }
    const half = (sxx + syy) / 2, disc = Math.sqrt(Math.max(0, half * half - (sxx * syy - sxy * sxy)))
    const l1 = half + disc, l2 = half - disc
    const flat = l2 > 1e-9 ? Math.sqrt(l1 / l2) : Infinity
    if (!(flat >= p.getInFlat)) return null
    const ang = 0.5 * DMath.atan2(2 * sxy, sxx - syy), ax = DMath.cos(ang), ay = DMath.sin(ang)
    const along = (i: any) => (this.sheep[i].pos.x - mx) * ax + (this.sheep[i].pos.y - my) * ay
    const order = c.slice().sort((i: any, j: any) => along(i) - along(j) || i - j)
    // both sides must be takeable (takeTheseMin to takeTheseMax sheep) so the choice is always between two; a group too small or too big for that is cut at its widest gap all the same
    const most = Math.round(p.takeTheseMax), least = Math.max(side, Math.round(p.takeTheseMin)), fits = n <= 2 * most && n >= 2 * least
    const lo = fits ? Math.max(least, n - most) : side, hi = fits ? Math.min(n - least, most) : n - side
    if (lo > hi) return null
    let at = -1, gap = -1
    for (let j = lo; j <= hi; j++) { const g = along(order[j]) - along(order[j - 1]); if (g > gap) { gap = g; at = j } }
    const s1 = this.sheep[order[at - 1]].pos, s2 = this.sheep[order[at]].pos
    return { sheep: c, a: order.slice(0, at), b: order.slice(at), cut: { x: (s1.x + s2.x) / 2, y: (s1.y + s2.y) / 2 }, axis: { x: ax, y: ay }, flat }
  }
  getIn() {
    const t = this.getInTarget()
    if (!t) return false
    const d = this.dog, p = this.p
    let nx = -t.axis.y, ny = t.axis.x // across the wall, away from the side he is on
    if ((d.pos.x - t.cut.x) * nx + (d.pos.y - t.cut.y) * ny > 0) { nx = -nx; ny = -ny }
    d.getIn = { cut: t.cut, exit: { x: t.cut.x + nx * p.getInPast, y: t.cut.y + ny * p.getInPast }, t: 0, in: false }
    d.shove = null; d.back = null; d.impulse = null
    if (d.these) { d.these = false; d.work = null; d.splitAim = false; this.reworkFlock() } // the flocklet he had is no longer taken: it is two now, and one of them is taken next
    this.split = { a: new Set(t.a.map((i: any) => this.sheep[i])), b: new Set(t.b.map((i: any) => this.sheep[i])), t: 0, in: false, open: false, partT: 0, hold: 0 }
    this.countCommand('get_in') // Quiet Hand / Few words: a command like any other
    return true
  }
  choosing() { const sp = this.split; return !!(sp && sp.open && sp.hold > 0) } // the pause for the choice is on
  dropGetIn() { // his run is called off; a split he has not opened yet goes with it
    if (!this.dog.getIn) return
    this.dog.getIn = null
    if (this.split && !this.split.in) this.split = null
  }
  openSplit(c: any) { // he is in the gap: each side walks off along the wall away from it for getInPartDur; then the takes are on offer and the field holds for the choice (updateGetIn)
    const sp = this.split, p = this.p
    sp.in = true; sp.partT = Math.max(0, p.getInPartDur)
    const ax = -(c.exit.y - c.cut.y), ay = c.exit.x - c.cut.x, al = DMath.hypot(ax, ay) // along the wall: square to his run
    if (!(al > 1e-6) || !(p.getInPartDur > 0)) return
    for (const h of [sp.a, sp.b]) {
      let mx = 0, my = 0, n = 0
      for (const s of h) { mx += s.pos.x; my += s.pos.y; n++ }
      if (!n) continue
      const sign = ((mx / n - c.cut.x) * ax + (my / n - c.cut.y) * ay) >= 0 ? 1 : -1 // the way this side lies from the gap
      for (const s of h) { s.partT = p.getInPartDur; s.partDir = { x: sign * ax / al, y: sign * ay / al } }
    }
  }
  splitHalf(h: any) { // the sheep indices of one side of the split still on the field
    const out: any[] = []
    this.sheep.forEach((s: any, i: any) => { if (h.has(s) && !s.through && !s.down && !s.lost) out.push(i) })
    return out
  }
  updateGetIn(dt: any) {
    const d = this.dog, p = this.p, c = d.getIn, sp = this.split
    if (c) {
      c.t += dt
      if (!c.in && vec2.dist(d.pos, c.cut) <= p.L) { c.in = true; if (sp) this.openSplit(c) } // he is in the gap: the wall is two
      if (this.run.finished || c.t > p.getInTimeout) this.dropGetIn() // (something was in the way)
      else if (c.in && vec2.dist(d.pos, c.exit) <= p.L) { // across: he drops there, his eye back on them
        d.getIn = null
        this.autoCmd = true; this.setCommand('lie_down'); this.autoCmd = false
      }
    }
    if (this.split && this.split.in && !this.split.open) { // the sides are walking apart; once they have, the takes come up and the field holds for the choice between two
      const s1 = this.split
      s1.partT -= dt
      if (s1.partT <= 0) { s1.open = true; s1.hold = this.takeTheseTargets().length >= 2 ? p.getInPause : 0 }
    } else if (this.split && this.split.open) {
      const s2 = this.split
      s2.t += dt
      if (s2.t > p.getInHold || !this.splitHalf(s2.a).length || !this.splitHalf(s2.b).length) this.split = null
    }
  }
  // THE TURN (owner 2026-11-21): the golden ewe's confrontation (and the lamb's, black sheep's and yearling's, with more cycles: turnSpec), started by Take This
  // (above) when he reaches interactionRadius. The view goes over the top of her,
  // goldTurnShotLens body lengths of ground each way (about two dog lengths; north up, as the top camera).
  // The dog moves to the corner of that shot nearest him and holds there (stepDog),
  // his eye on her; she is rooted. A ring lies round her: goldTurnGreenFrac of it is
  // green, centred on the way AWAY from her herdlet (the rest of her group; with no
  // group left, the rest of the flock; with no flock, the dog), the rest is red. A
  // marker goes round it once every goldTurnPeriod, from a random point, either way, and faster the more
  // worked up she is: 1 + goldTurnStressSpeed × her stress (goldTurnSpeed) times as fast.
  // turn() (the pad's Turn button) reads the marker:
  //   green  TURN  the dog takes her (takeEwe, above; TAKE THIS is called again) and the game ends at once: he circles round to put himself between her and the rest and eases her away from them (enterTake); +goldTurnPoints
  //   red    BOLT  she bolts at her herdlet and on through it, flat out, for goldTurnBoltDur
  //                (boltT); the herd does what it does by its own rules; −goldTurnCost
  // No press for goldTurnTimeout is a bolt. The result is held for goldTurnShow, then
  // the interaction ends. `goldTurn` is null between games:
  //   { i: the ewe, pos: where she stood (the shot's and the ring's centre), r: the shot's radius (px), corner: where the dog holds,
  //     green: the angle the green arc is centred on (rad, sim axes), a0: the marker's start, dir: ±1, t: s of sweep,
  //     phase: 'ring'|'turn'|'bolt', pt: s in the phase, at: the marker's angle when it was settled }
  herdletOf(i: any) { // the centre of the rest of sheep i's group still on the field, or null
    const me = this.sheep[i]
    let x = 0, y = 0, n = 0
    for (let j = 0; j < this.sheep.length; j++) {
      const q = this.sheep[j]
      if (j === i || q.group !== me.group || q.through || q.down || q.lost) continue
      x += q.pos.x; y += q.pos.y; n++
    }
    if (!n) for (let j = 0; j < this.sheep.length; j++) { // the last of her group: the rest of the flock is her herd
      const q = this.sheep[j]
      if (j === i || q.through || q.down || q.lost) continue
      x += q.pos.x; y += q.pos.y; n++
    }
    return n ? { x: x / n, y: y / n } : null
  }
  startGoldTurn(i: any) {
    const p = this.p, d = this.dog, s = this.sheep[i]
    const h = this.herdletOf(i) || d.pos
    const off = vec2.sub(s.pos, h)
    const green = vec2.len(off) > 1e-6 ? DMath.atan2(off.y, off.x) : this.rng() * 2 * Math.PI
    const r = p.goldTurnShotLens * p.L, c = r * 0.72 // the corner: inside the shot's circle, a dog's length clear of the ring
    const corner = { x: s.pos.x + (d.pos.x >= s.pos.x ? c : -c), y: s.pos.y + (d.pos.y >= s.pos.y ? c : -c) }
    if (this.solids().length) this.pushOut(corner, p.L + 2)
    const pr = this.playRect()
    corner.x = Math.max(pr.x0, Math.min(pr.x1, corner.x)); corner.y = Math.max(pr.y0, Math.min(pr.y1, corner.y))
    this.goldTurn = { i, pos: { x: s.pos.x, y: s.pos.y }, r, corner, green, a0: this.rng() * 2 * Math.PI, dir: this.rng() < 0.5 ? 1 : -1, t: 0, phase: 'ring', pt: 0, at: 0, cycle: 0, cycles: (this.turnSpec(s.kind) || { cycles: 1 }).cycles } // cycle: how many of `cycles` are hit
  }
  // THE TURN'S KINDS (owner 2026-11-21): the lamb, the black sheep and the yearling have the golden ewe's game, started
  // by Take This in the same way, but with more than one ring to hit. Every green press but the last starts the next
  // CYCLE: the green arc moves to a random place (not where the marker is: between a quarter and three quarters of
  // the ring away) and the marker goes on from where it was pressed, the other way (`flip: 'reverse'`) or either way at
  // random (`flip: 'random'`, the yearling: her first is random too, as every game's is). The last green press takes
  // her and pays `points`. A red press, or no press for goldTurnTimeout in any cycle, and she bolts: the golden ewe flat
  // out for goldTurnBoltDur, the others for turnBoltQuick with the bolt dying away over it (boltDur, flee / integrate).
  // null: the kind has no turn game.
  turnSpec(kind: any) {
    const p = this.p
    switch (kind) {
      case 'golden': return { cycles: 1, points: p.goldTurnPoints, flip: 'reverse', quick: false }
      case 'lamb': return { cycles: 2, points: p.lambTurnPoints, flip: 'reverse', quick: true }
      case 'black': return { cycles: 3, points: p.blackTurnPoints, flip: 'reverse', quick: true }
      case 'yearling': return { cycles: 4, points: p.yearlingTurnPoints, flip: 'random', quick: true }
      default: return null
    }
  }
  nextTurnCycle() { // a green press with cycles still to go: the arc moves, the marker turns
    const gt = this.goldTurn, s = this.sheep[gt.i], spec = this.turnSpec(s.kind)
    const at = this.goldTurnAngle()
    gt.cycle++
    gt.a0 = at; gt.t = 0; gt.pt = 0
    gt.dir = spec && spec.flip === 'random' ? (this.rng() < 0.5 ? 1 : -1) : -gt.dir
    gt.green = at + Math.PI / 2 + this.rng() * Math.PI
    this.note('standoff', 'TURN ' + gt.cycle + ' OF ' + gt.cycles, s.pos.x, s.pos.y, { zone: 'nip', i: gt.i })
  }
  goldTurnSpeed(s: any) { // how many times as fast as goldTurnPeriod the marker goes: her stress now or lately, whichever is higher
    return 1 + this.p.goldTurnStressSpeed * Math.max(0, Math.min(1, Math.max(s.stress, s.stressAvg)))
  }
  goldTurnAngle() { // where the marker is on the ring (rad, sim axes)
    const gt = this.goldTurn, per = this.p.goldTurnPeriod
    if (!gt) return 0
    return gt.phase !== 'ring' ? gt.at : gt.a0 + gt.dir * 2 * Math.PI * (per > 0 ? gt.t / per : 0)
  }
  goldTurnZone(a: any) { // 'green' | 'red': the arc angle `a` is on
    const gt = this.goldTurn
    if (!gt) return 'red'
    let dv = (a - gt.green) % (2 * Math.PI)
    if (dv > Math.PI) dv -= 2 * Math.PI
    if (dv < -Math.PI) dv += 2 * Math.PI
    return Math.abs(dv) <= Math.PI * this.p.goldTurnGreenFrac ? 'green' : 'red'
  }
  resolveGoldTurn(result: any) { // 'turn' | 'bolt'
    const gt = this.goldTurn, p = this.p
    if (!gt || gt.phase !== 'ring') return false
    const s = this.sheep[gt.i], spec: any = this.turnSpec(s.kind) || this.turnSpec('golden')
    gt.at = this.goldTurnAngle(); gt.phase = result; gt.pt = 0
    s.stand = false; s.standLie = 0; s.standFace = 0; s.holdT = 0; s.defy = false; s.protest = 0
    if (result === 'turn') { // she is his: the game is over on the spot, and he goes round to ease her away from the rest (enterTake)
      const n0 = this.scoreEvents.length
      gt.cycle = gt.cycles
      this.award('standoff', spec.points, s.pos.x, s.pos.y, 'TAKE THIS +' + Math.round(spec.points), gt.i)
      if (this.scoreEvents.length > n0) this.scoreEvents[this.scoreEvents.length - 1].zone = 'nip'
      else this.note('standoff', 'TAKE THIS', s.pos.x, s.pos.y, { zone: 'nip', i: gt.i })
      this.endStandoff()
      this.takeEwe(gt.i)
    } else { // at her herdlet and on through it, flat out
      if (spec.quick) { // the lamb, black sheep and yearling: back at her group (the arc has moved, so not by it), a short bolt that dies away
        const h = this.herdletOf(gt.i) || this.dog.pos, to = vec2.sub(h, s.pos), flee = vec2.sub(s.pos, this.dog.pos)
        const dir = vec2.len(to) > 1e-6 && h !== this.dog.pos ? to : vec2.len(flee) > 1e-6 ? flee : { x: 1, y: 0 }
        s.turnDir = vec2.norm(dir); s.boltT = p.turnBoltQuick; s.boltDur = p.turnBoltQuick
      } else { s.turnDir = { x: -DMath.cos(gt.green), y: -DMath.sin(gt.green) }; s.boltT = p.goldTurnBoltDur; s.boltDur = 0 }
      if (p.goldTurnCost >= 0.5) this.fine('standoff', p.goldTurnCost, s.pos.x, s.pos.y, 'BOLTS −' + Math.round(p.goldTurnCost), gt.i, { zone: 'stomp' })
      else this.note('standoff', 'BOLTS', s.pos.x, s.pos.y, { zone: 'stomp', i: gt.i })
    }
    return true
  }
  turn() { // the pad's Turn button: reads the marker
    const gt = this.goldTurn
    if (!gt || gt.phase !== 'ring') return false
    this.countCommand('turn') // Quiet Hand / Few words: a command like any other
    const green = this.goldTurnZone(this.goldTurnAngle()) === 'green'
    if (green && gt.cycle + 1 < gt.cycles) { this.nextTurnCycle(); return true } // more rings to hit (turnSpec)
    return this.resolveGoldTurn(green ? 'turn' : 'bolt')
  }
  // WHAT STARTS A CONFRONTATION (owner 2026-11-21): every special kind has its own rule, kept apart from the
  // others so one can change without touching the rest. `s` is the sheep, `dd` its distance from the dog (px).
  // updateStandoff asks the rule of each sheep's kind and takes the nearest that says yes.
  // RAM (owner 2026-11-21): he must be standing the dog off (his stand, or holding his ground for standOffWait),
  // inside standoffStartFrac of the dog's pressure radius (half of R_flee: 60 px) and his heel nip reach. The dog
  // then closes quickly to standoffStartLens body lengths (the 'close' phase) and the ceremony begins there.
  // It has nothing to do with the interaction radius.
  ramReach() { return Math.min(this.p.heelNipReach, this.p.R_flee * this.p.standoffStartFrac) }
  startsRam(s: any, dd: any) { return this.p.standoffPeriod > 0 && (s.stand || s.defy) && dd <= this.ramReach() }
  // GOLDEN EWE: never by distance. Take This starts hers (takeThis, and the Take This branch of updateStandoff).
  startsGolden(_s: any, _dd: any) { return false }
  // LAMB, BLACK SHEEP, YEARLING (owner 2026-11-21): as the golden ewe, never by distance: Take This starts their turn games (turnSpec).
  startsLamb(_s: any, _dd: any) { return false }
  startsBlack(_s: any, _dd: any) { return false }
  // BELLWETHER: inside the dog's interaction radius, once she has been out of it since her last one.
  startsBell(s: any, dd: any) { return !s.met && dd <= this.p.interactionRadius }
  startsYearling(_s: any, _dd: any) { return false }
  confrontStarts(s: any, dd: any) {
    switch (s.kind) {
      case 'ram': return this.startsRam(s, dd)
      case 'golden': return this.startsGolden(s, dd)
      case 'lamb': return this.startsLamb(s, dd)
      case 'black': return this.startsBlack(s, dd)
      case 'bell': return this.startsBell(s, dd)
      case 'yearling': return this.startsYearling(s, dd)
      default: return false
    }
  }
  endStandoff() { // ends the interaction, whichever kind it was
    const it = this.interaction, s = it && !this.standoff ? this.sheep[it.i] : null
    if (s) { s.stand = false; s.met = true }
    const ram = !!this.standoff
    this.standoff = null; this.goldTurn = null; this.interaction = null; this.standoffCool = this.p.standoffGap
    // After a ram's stand-off, however it went, the dog stays there (owner 2026-11-25): on his feet where the game
    // left him, and not back on the command he was on, which walked him straight on to the ram again. His own
    // move, so it is not counted as a command (Quiet Hand, Few words).
    if (ram && !this.run.finished) { this.autoCmd = true; this.setCommand('stay_there'); this.autoCmd = false }
  }
  updateStandoff(dt: any) {
    const p = this.p, d = this.dog, so = this.standoff
    if (this.standoffCool > 0) this.standoffCool -= dt
    const R = p.interactionRadius
    for (const s of this.sheep) if (s.met && vec2.dist(s.pos, d.pos) > R) s.met = false // out of the radius: she can trigger again
    const it = this.interaction
    const gt = this.goldTurn
    if (it && gt) { // the golden ewe's turn: the marker goes round until it is pressed, then the result is held
      const s = this.sheep[gt.i]
      if (this.run.finished || !s || s.through || s.down || s.lost) return this.endStandoff()
      it.t += dt; gt.pt += dt
      if (gt.phase === 'ring') {
        gt.t += dt * this.goldTurnSpeed(s); s.stand = true
        if (gt.pt >= p.goldTurnTimeout) this.resolveGoldTurn('bolt')
      } else if (gt.pt >= p.goldTurnShow) this.endStandoff()
      return
    }
    if (it && !so) { // a special sheep with no game of its own yet: held, close up
      const s = this.sheep[it.i]
      if (this.run.finished || !s || s.through || s.down || s.lost) return this.endStandoff()
      it.t += dt; s.stand = true
      if (it.t >= p.interactionHold) this.endStandoff()
      return
    }
    if (so) {
      if (it) it.t += dt
      const s = this.sheep[so.i]
      if (this.run.finished || !s || s.through || s.down || s.lost) return this.endStandoff()
      so.pt += dt
      const gap = vec2.dist(d.pos, s.pos), stop = p.standoffCreepTo
      if (so.phase === 'close') { // closing on the ram, quickly (stepDog): at standoffStartLens body lengths the ceremony begins
        s.stand = true
        if (gap <= p.standoffStartLens * p.L + 0.5 || so.pt >= 3) Object.assign(so, { phase: 'bar', t: this.standoffStart(), pt: 0, gap0: gap, stompAt: this.standoffBand(s, p.standoffStompAt) })
        else return
      }
      so.crouch = so.phase === 'bar' // crouched creeping in, and still crouched once he is there (owner 2026-11-21)
      if (so.phase === 'bar') { // the stomp band grows as he creeps in (a press freezes it for the result)
        const end = stop + 0.5 // he settles half a pixel short of the stop: the band is full there
        if (gap <= end) so.there = true
        if (!so.there) {
          const k = so.gap0 > end + 1e-6 ? Math.max(0, Math.min(1, (so.gap0 - gap) / (so.gap0 - end))) : 1
          const far = this.standoffBand(s, p.standoffStompAt), near = this.standoffBand(s, p.standoffStompNear)
          so.stompAt = far + (near - far) * k
        } else if (p.standoffStompRush > 0) { // …and once he is there it rushes down the bar: at standoffStompFloor with no press, the ram stomps
          so.stompAt = Math.max(p.standoffStompFloor, Math.min(so.stompAt, this.standoffBand(s, p.standoffStompNear)) - p.standoffStompRush * this.standoffBoldness(s) * dt)
          if (so.stompAt <= p.standoffStompFloor) { this.resolveStandoff('stomp'); return }
        }
      }
      if (so.phase === 'bar') {
        so.t += dt * this.standoffSpeed(s); s.stand = true
        if (so.pt >= p.standoffTimeout) this.resolveStandoff('feint')
      } else if (so.phase === 'stomp') { // a near miss: the dog gets off him, out past the radius (stepDog)
        s.stand = true
        this.stompJump(so, s)
        if (so.pt >= Math.max(p.standoffShow, p.standoffStompJumpT) && (gap >= R + p.standoffBackoff - 1 || so.pt >= p.standoffShow + 3)) { so.phase = 'walk'; so.pt = 0 }
      } else if (so.phase === 'walk') { // …and walks straight back on to him: at the radius the ram stands him off again, or bolts
        s.stand = true
        if (gap <= R || so.pt >= 6) {
          if (this.rng() < p.standoffRematch) Object.assign(so, { phase: 'bar', t: this.standoffStart(), pt: 0, at: 0, rear: 0, hop: 0, there: false, crouch: true, gap0: gap, stompAt: this.standoffBand(s, p.standoffStompAt) })
          else { // he bolts: flat out away from the dog, un-nipped
            so.phase = 'bolt'; so.pt = 0
            const m = this.standoffAt(s); this.note('standoff', 'BOLTS', m.x, m.y, { zone: 'feint', i: so.i })
            s.stand = false; s.standLie = 0; s.standFace = 0; s.holdT = 0; s.defy = false
            s.nipT = p.heelNipDur; s.standCool = p.heelNipDur + p.ramStandWait
          }
        }
      } else if (so.phase === 'feint' || so.phase === 'bolt') {
        if (so.pt >= p.standoffShow) this.endStandoff()
      } else if (!d.nip) { // nip: the dive is over (bitten, or he could not get there)
        so.bit += dt
        if (so.bit >= p.standoffShow) this.endStandoff()
      }
      return
    }
    if (d.takeThis) { // Take This: the golden ewe holds while he closes; inside the radius her interaction starts
      const c = d.takeThis, s = this.sheep[c.i]
      c.t += dt
      if (this.run.finished || !s || s.through || s.down || s.lost || c.t > p.takeThisTimeout) return this.dropTakeThis()
      s.stand = true
      if (vec2.dist(s.pos, d.pos) <= R) {
        d.takeThis = null; s.standLie = 0; s.standFace = 0
        this.interaction = { i: c.i, kind: s.kind, t: 0 }
        this.startGoldTurn(c.i)
      }
      return
    }
    if (this.standoffCool > 0 || this.run.finished || d.nip) return
    let best = -1, bestD = Infinity // the nearest special sheep whose own rule (startsRam, startsLamb, …) says its confrontation starts
    for (let i = 0; i < this.sheep.length; i++) {
      const s = this.sheep[i]
      if (s.kind === 'ewe' || s.through || s.down || s.lost) continue
      const dd = vec2.dist(s.pos, d.pos)
      if (dd <= bestD && this.confrontStarts(s, dd)) { bestD = dd; best = i }
    }
    if (best < 0) return
    const s = this.sheep[best]
    s.stand = true; s.standLie = 0; s.standFace = 0
    this.interaction = { i: best, kind: s.kind, t: 0 }
    if (s.kind !== 'ram') return
    const start = p.standoffStartLens * p.L
    if (bestD < start) { // too close for a stand-off: he is put back to its starting distance, on the line he came in on
      const back = bestD > 1e-6 ? vec2.scale(vec2.sub(d.pos, s.pos), 1 / bestD) : { x: -DMath.cos(d.facing), y: -DMath.sin(d.facing) }
      d.pos = vec2.add(s.pos, vec2.scale(back, start)); d.vel = { x: 0, y: 0 }
      if (this.solids().length) this.pushOut(d.pos, p.L * 0.5)
      const r = this.playRect()
      d.pos.x = Math.max(r.x0, Math.min(r.x1, d.pos.x)); d.pos.y = Math.max(r.y0, Math.min(r.y1, d.pos.y))
    }
    const gap0 = vec2.dist(d.pos, s.pos)
    if (gap0 > start + p.L / 2) { // further off than the ceremony's distance: he closes on the ram first, quickly; the bar starts when he is there
      this.standoff = { i: best, t: 0, phase: 'close', pt: 0, stomps: 0, at: 0, bit: 0, rear: 0, hop: 0, crouch: false, there: false, gap0, stompAt: this.standoffBand(s, p.standoffStompAt) }
      return
    }
    this.standoff = { i: best, t: this.standoffStart(), phase: 'bar', pt: 0, stomps: 0, at: 0, bit: 0, rear: 0, hop: 0, crouch: true, there: false, gap0: vec2.dist(d.pos, s.pos), stompAt: this.standoffBand(s, p.standoffStompAt) }
  }

  heelNip() {
    if (this.standoff) { // the stand-off game: the press reads the bar
      if (this.standoff.phase !== 'bar') return false
      this.countCommand('heel_nip')
      return this.resolveStandoff(this.standoffZone(this.standoffValue()))
    }
    const best = this.nipTarget()
    if (best < 0) return false
    this.dog.nip = { i: best, t: 0 }
    this.countCommand('heel_nip') // SC19 Quiet Hand: a nip is a command too
    return true
  }

  countCommand(_cmd?: any) { // _cmd: callers pass the verb; unused (as in the prototype)
    if (this.autoCmd) return // the dog's own move on entering a take (enterTake), not the player's
    const run = this.run
    run.commands++
    if (run.commands > this.quietAllowance()) this.setObjective('few_words', 'lost')
  }

  // Capture ⎘ (owner 2026-08-22; shared by all three pages since 2026-11-18): a
  // JSON-able snapshot of the live game state — gate, numbered perimeter
  // markers (1 = nearest the gate, then clockwise), dog, sheep. Dog angles are
  // degrees, bird's-eye, 0 = +x (east), positive = clockwise on the y-down
  // field. Everything is rounded to whole px / degrees to keep the paste short.
  captureState() {
    const sim = this, d = sim.dog, g = sim.gcm, gt = sim.gate, p = sim.p
    const r1 = (v: any) => Math.round(v), deg = (a: any) => r1(((a * 180 / Math.PI) % 360 + 360) % 360)
    const pt = (o: any) => ({ x: r1(o.x), y: r1(o.y) })
    const bearing = (o: any) => deg(DMath.atan2(o.y - g.y, o.x - g.x))
    const raw = sim.perimeterMarkers(p.perimeterMargin)
    let start = 0, sd = Infinity // marker #1 = the one nearest the gate (as numbered on the 2D canvas)
    raw.forEach((mk, k) => { const dd = (mk.x - gt.x) * (mk.x - gt.x) + (mk.y - gt.y) * (mk.y - gt.y); if (dd < sd) { sd = dd; start = k } })
    const markers = raw.map((_, k) => {
      const mk = raw[(start + k) % raw.length]
      return { n: k + 1, kind: mk.kind, x: r1(mk.x), y: r1(mk.y), bearing: bearing(mk) }
    })
    const nearestMarker = (o: any) => {
      if (!markers.length) return null
      let best = null, bd = Infinity
      for (const mk of markers) { const dd = DMath.hypot(mk.x - o.x, mk.y - o.y); if (dd < bd) { bd = dd; best = mk } }
      return { n: best!.n, dist: r1(bd) }
    }
    const playRect = sim.playRect()
    const act = sim.sheep.filter((s: any) => !s.down && !s.through)
    const flanking = d.command === 'come_by' || d.command === 'away'
    const lineCW = sim.gateLineBearing(1, p.perimeterMargin), lineCCW = sim.gateLineBearing(-1, p.perimeterMargin)
    const linePt = (a: any) => { const r = sim.perimeterRadius(a, p.perimeterMargin); return { x: g.x + r * DMath.cos(a), y: g.y + r * DMath.sin(a) } }
    const lineInfo = (a: any) => ({ bearing: deg(a), ...pt(linePt(a)), nearestMarker: nearestMarker(linePt(a)) })
    const station = deg((flanking && d.command === 'away' ? lineCCW : lineCW) + (flanking && d.command === 'away' ? -1 : 1) * p.flankOvershootDeg * Math.PI / 180)
    const out = {
      capturedAt: new Date().toISOString(),
      course: { seed: p.seed, layout: sim.layout, sheepCount: sim.sheep.length, active: act.length, penned: sim.sheep.length - act.length - sim.sheep.filter((s: any) => s.down).length, down: sim.sheep.filter((s: any) => s.down).length },
      field: { play: { x0: r1(playRect.x0), y0: r1(playRect.y0), x1: r1(playRect.x1), y1: r1(playRect.y1) }, canvas: { w: p.canvasW, h: p.canvasH } },
      gate: { ...pt(gt), side: ['N', 'E', 'S', 'W'][gt.side], out: { x: gt.nx, y: gt.ny }, width: p.gateWidth, goal: pt(p.goal), bearingFromGCM: bearing(gt), nearestMarker: nearestMarker(gt) },
      // where a flank ENDS: the gate's tangent to the perimeter on each side (come-by parks at CW, away at CCW)
      gateLine: { comeBy: lineInfo(lineCW), away: lineInfo(lineCCW) },
      flock: { gcm: pt(g), cohesive: sim.isCohesive(), hull: sim.hull.map(pt), perimeterMargin: p.perimeterMargin },
      markers,
      dog: {
        command: d.command, pos: pt(d.pos), vel: pt(d.vel), speed: r1(DMath.hypot(d.vel.x, d.vel.y)),
        facingDeg: deg(d.facing), bearingFromGCM: bearing(d.pos), distFromGCM: r1(DMath.hypot(d.pos.x - g.x, d.pos.y - g.y)),
        target: pt(d.target), targetBearing: bearing(d.target), targetNearestMarker: nearestMarker(d.target),
        nearestMarker: nearestMarker(d.pos), distOutsideHull: sim.hull.length ? r1(sim.distToHull(d.pos)) : null, // = perimeterMargin when he is ON the dotted line
        intensity: +d.intensity.toFixed(2),
        impulse: d.impulse ? d.impulse.name : null,
        ...(d.nip ? { nip: d.nip.i } : {}),
        ...(d.flankEasy ? { flankEasy: true } : {}), ...(d.lieSide ? { lieSide: d.lieSide } : {}), // POC-v10 variants
        flank: flanking ? {
          dir: d.command === 'come_by' ? 'CW' : 'CCW', angleDeg: deg(d.flankAngle), radius: r1(d.flankR),
          stationDeg: station, parked: d.flankParked, t: +d.flankT.toFixed(2), parkT: +d.parkT.toFixed(2),
          cornerFirst: d.flankWaypoint, // C10: still running to the first corner (the point holds there)
        } : null,
        drive: (d.command === 'walk_on' || d.command === 'easy') ? { driveDist: r1(d.driveDist), driveT: +d.driveT.toFixed(2), stallT: +d.stallT.toFixed(2) } : null,
        handoff: d.handoff ? pt(d.handoff) : null,
        owner: pt(d.owner),
      },
      sheep: sim.sheep.map((s: any, i: any) => ({ i, ...pt(s.pos), g: s.group, state: s.through ? 'penned' : s.down ? 'down' : s.idle ? 'idle' : 'alert', ...(s.gatePull > 0 ? { gatePull: +s.gatePull.toFixed(2), lead: s.gateLead } : {}), ...(s.trot ? { trot: 1, trotLead: s.trotLead } : {}), ...(s.kind && s.kind !== 'ewe' ? { kind: s.kind } : {}), ...(s.stand ? { stand: 1, standFace: +s.standFace.toFixed(2) } : {}), ...(s.yieldT > 0 ? { yieldT: +s.yieldT.toFixed(2) } : {}), ...(s.stress > 0 ? { stress: +s.stress.toFixed(2) } : {}) })),
      run: { t: +sim.run.t.toFixed(1), crush: +sim.crush.toFixed(1), injuries: sim.injuries },
    }
    return out
  }

  playRect() {
    const p = this.p
    return {
      x0: p.fenceInset, y0: p.fenceInset,
      x1: p.canvasW - p.fenceInset, y1: p.canvasH - p.fenceInset,
    }
  }

  // standard-normal via Box–Muller off the seeded stream
  gauss(mean: any, sd: any) {
    const u = 1 - this.rng(), v = this.rng()
    return mean + sd * Math.sqrt(-2 * DMath.log(u)) * DMath.cos(2 * Math.PI * v)
  }

  // (re)seed the PRNG, place the course, and respawn the whole herd —
  // deterministic given seed (same seed → same gate, same spawn side).
  reseed(seed: any) {
    this.seed = seed >>> 0
    this.rng = makePRNG(this.seed)
    this.placeGate()
    this.aimPt = null                 // CC6: where the dog is working toward (competition; see aim())
    this.compPath = null              // CC2: the competition course's required path (null on a pasture course)
    if (this.isCompetition()) { this.obstacles = []; this.obstacleGroups = 0; this.planCompetition(this.seed) } // CC1: a clean field
    else this.placeObstacles(this.seed)
    this.spawn(this.p.mode === 'waves' ? this.p.waveSheepStart : undefined) // RM5: wave mode starts small
    // POC-v14: drive gates and special sheep come AFTER the flock and draw from
    // their own streams, so a seed's gate, obstacles and flock are exactly
    // what they were before either existed.
    this.placeDriveGates(this.seed)
    this.placeBulls(this.seed)         // POC-v17: after the flock and the gates, own stream → the rest of the course is unmoved
    this.assignSpecials(this.seed)
    this.startCourseScoring(this.seed) // POC-v15: reference run, flock value, side objectives
    this.courseRev++
    if (this.dog) {
      this.dog.avoidSide = 0
      this.faceFlock()             // F1 — after spawn(): the NEW herd's GCM
      this.setCommand('that_ll_do') // a new course starts at heel — a bare reseed() used to
    }                               // inherit the previous drive (bit the v5 P6 harness)
    this.run.commands = 0           // …and that recall is not the player's
    this.blackPanic = null          // FO8: where a panicking black sheep stands (last tick), or null
    if (this.dog) { this.dog.take = -1; this.dog.takeLost = 0; this.dog.these = false; this.dog.splitAim = false; this.dog.work = null } // a new course: nothing is taken, nobody is left behind
    this.split = null; if (this.dog) this.dog.getIn = null // (get in)
    this.standoff = null; this.goldTurn = null; this.interaction = null; this.standoffCool = 0 // the dog's interaction radius and the stand-off game (updateStandoff)
  }

  // FO1–FO3 (POC-v14): optional DRIVE GATES — a pair of short hurdle panels
  // with a gap between them, standing in open pasture. Each possible gate is
  // present with driveGateChance; a present one is rejection-sampled clear of
  // the fence, the pen gate's approach, the handler's post, every obstacle,
  // every sheep's starting spot and the other gates. The panels join the
  // solid set as rows of small `hurdle` discs, so pushOut / obstacleForce /
  // dogDetour handle them with no new steering code (they give no cover —
  // coverBetween skips them). Own PRNG stream; none in wave mode (owner Q85).
  placeDriveGates(seed: any) {
    const p = this.p, r = this.playRect(), gt = this.gate
    this.driveGates = []
    if (this.compPath) return this.buildCompetitionGates()
    // owner 2026-11-18: a course has obstacles OR drive gates, never both
    const max = p.mode === 'waves' || this.obstacles.length ? 0 : Math.max(0, Math.round(p.driveGateMax))
    if (!max) return
    const rnd = makePRNG((seed ^ 0x51ed270b) >>> 0)
    const half = p.driveGateWidth / 2, span = half + p.driveGatePanel
    const inset = span + p.r_obstacle + p.L
    const w = r.x1 - r.x0 - 2 * inset, h = r.y1 - r.y0 - 2 * inset
    if (w <= 0 || h <= 0) return
    const gateClear = Math.max(p.spawnGateClear, p.gateAttractR, 100) + span
    for (let k = 0; k < max; k++) {
      if (rnd() >= p.driveGateChance) continue
      for (let tries = 0; tries < 60; tries++) {
        const x = r.x0 + inset + rnd() * w, y = r.y0 + inset + rnd() * h, ang = rnd() * Math.PI
        const tx = DMath.cos(ang), ty = DMath.sin(ang)
        const e0 = { x: x - tx * span, y: y - ty * span }, e1 = { x: x + tx * span, y: y + ty * span }
        const a0 = { x: x - tx * half, y: y - ty * half }, a1 = { x: x + tx * half, y: y + ty * half }
        if (DMath.hypot(x - gt.x, y - gt.y) < gateClear) continue
        if (DMath.hypot(x - this.home.x, y - this.home.y) < 50 + span) continue
        if (this.obstacles.some((o: any) => distToSeg(o, e0, e1) < o.r + p.r_obstacle + p.L)) continue
        if (this.driveGates.some((d: any) => DMath.hypot(d.x - x, d.y - y) < 2 * span + p.clusterMinGap / 2)) continue
        if (this.sheep.some((s: any) => distToSeg(s.pos, e0, a0) < p.L * 1.5 || distToSeg(s.pos, a1, e1) < p.L * 1.5)) continue
        this.driveGates.push({ x, y, angle: ang, tx, ty, nx: -ty, ny: tx, half, e0, a0, a1, e1, done: false, passed: new Set(), sides: new Map() })
        break
      }
    }
    this.addHurdles()
  }

  // The panels join the solid set as rows of small `hurdle` discs (FO3).
  addHurdles() {
    const p = this.p
    const hr = p.L / 3 // panel disc radius — a hurdle is about a third of a sheep thick
    this.driveGates.forEach((d: any, gi: any) => {
      for (const [from, to] of [[d.a0, d.e0], [d.a1, d.e1]]) {
        const n = Math.max(2, Math.ceil(p.driveGatePanel / (2 * hr)) + 1)
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1)
          this.obstacles.push({ x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u, r: hr, kind: 'hurdle', group: -1 - gi, seed: 0 })
        }
      }
    })
  }

  // ---- Competition course (CC1–CC6, owner 2026-11-18) ------------------------
  // CC1: a clean field (no obstacles, no special sheep) carrying only drive gates.
  // CC2: 4–6 of them on a REQUIRED PATH: start → gate 1 → … → gate N → the pen.
  // CC3: the gates are taken IN ORDER and in the path's direction — only the
  //      current gate counts a crossing, and it is cleared when every sheep still
  //      being worked has been through it.
  // CC4: the pen is SHUT until the last gate is cleared (the mouth is fence).
  // CC5: the flock starts as one small group at the head of the path.
  // CC6: the dog works toward the CURRENT objective — the next gate, then the
  //      pen — so walk-on / easy drive at it and a flank ends on its line.
  isCompetition() { return this.p.course === 'competition' && this.p.mode !== 'waves' }

  // The gate the flock must take next (null: none left, or not a competition course).
  nextGate() {
    if (!this.compPath) return null
    for (const d of this.driveGates) if (!d.done) return d
    return null
  }

  penOpen() { return !this.compPath || !this.nextGate() }

  // CC6: the point the dog is working the flock toward. On a pasture course —
  // and once the gates are done — the pen centre, exactly as before. For a gate
  // it is one of two points (updateAim, once a tick):
  //   · THROUGH: the gate's centre, sliding out along the way through as the
  //     flock centre arrives, so the drive line never flips while the tail is
  //     still coming through;
  //   · the APPROACH: a spot square in front of the gate — while the flock
  //     stands wide of the gate's line of approach, or after a MISS (the sheep
  //     that still owe the gate are past its line, wide of the gap), so they
  //     are brought round to the front of it instead of pushed at a panel.
  aim() {
    if (this.dog && this.dog.splitAim) { const a = this.splitAimPt(); if (a) return a } // entering a take: away from the rest of the flock (enterTake)
    if (!this.compPath) return this.p.goal
    if (!this.aimPt) this.updateAim()
    return this.aimPt
  }

  updateAim() {
    const d = this.nextGate()
    if (!d) { this.aimPt = this.p.goal; return }
    const g = this.computeGCM()
    let ux = 0, uy = 0, un = 0
    for (const s of this.sheep) if (!s.through && !s.down && !d.passed.has(s)) { ux += s.pos.x; uy += s.pos.y; un++ }
    let missed = false
    if (un) {
      ux = ux / un - d.x; uy = uy / un - d.y
      missed = ux * d.nx + uy * d.ny > (d.approach ? -20 : 10) && Math.abs(ux * d.tx + uy * d.ty) > d.half
    }
    const rx = d.x - g.x, ry = d.y - g.y, rd = DMath.hypot(rx, ry)
    const a = -(rx * d.nx + ry * d.ny)                               // flock centre's progress through the gate (− = still short of it)
    const cos = rd > 1e-6 ? (rx * d.nx + ry * d.ny) / rd : 1         // 1 = dead in front of the gate, on its line
    const wide = a < -30 && cos < (d.approach ? 0.8 : 0.55)
    d.approach = missed || wide
    if (d.approach) { this.aimPt = { x: d.x - d.nx * 120, y: d.y - d.ny * 120 }; return }
    const k = Math.max(a + 120, 20)
    this.aimPt = { x: d.x + d.nx * k, y: d.y + d.ny * k }
  }

  // CC2: lay the required path. Own PRNG stream, so the pen gate and the
  // handler's post of a seed are what they are on the pasture course. Whole
  // paths are rejection-sampled (legs long enough, no hairpins, clear of the
  // fence, the pen's approach and each other); if none fits, the gate count
  // drops by one and it tries again.
  planCompetition(seed: any) {
    const p = this.p, r = this.playRect(), gt = this.gate
    const rnd = makePRNG((seed ^ 0x7c3a91d5) >>> 0)
    const lo = Math.max(1, Math.round(Math.min(p.compGatesMin, p.compGatesMax))), hi = Math.max(lo, Math.round(Math.max(p.compGatesMin, p.compGatesMax)))
    let count = lo + Math.floor(rnd() * (hi - lo + 1))
    const half = p.driveGateWidth / 2, span = half + p.driveGatePanel
    const inset = span + p.L * 2
    const w = r.x1 - r.x0 - 2 * inset, h = r.y1 - r.y0 - 2 * inset
    const mouth = { x: gt.x, y: gt.y }
    const penClear = Math.max(p.spawnGateClear, p.gateAttractR, 100) + span
    const maxTurn = p.compTurnMax * Math.PI / 180
    const turn = (a: any, b: any, c: any) => Math.abs(angleDiff(DMath.atan2(c.y - b.y, c.x - b.x), DMath.atan2(b.y - a.y, b.x - a.x)))
    const segHit = (a: any, b: any, c: any, d: any) => { // do segments ab and cd cross?
      const o = (u: any, v: any, t: any) => Math.sign((v.x - u.x) * (t.y - u.y) - (v.y - u.y) * (t.x - u.x))
      return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b)
    }
    const tryPath = (n: any, legMin: any) => {
      const pts: any[] = [] // [start, gate 1 … gate n]
      for (let i = 0; i <= n; i++) {
        let got = null
        for (let t = 0; t < 40 && !got; t++) {
          const c = { x: r.x0 + inset + rnd() * w, y: r.y0 + inset + rnd() * h }
          if (DMath.hypot(c.x - mouth.x, c.y - mouth.y) < penClear) continue
          if (DMath.hypot(c.x - this.home.x, c.y - this.home.y) < 60 + span) continue
          if (i === 0 && DMath.hypot(c.x - mouth.x, c.y - mouth.y) < Math.min(w, h)) continue // the flock starts well away from the pen
          if (pts.some((q) => DMath.hypot(q.x - c.x, q.y - c.y) < legMin)) continue
          if (i >= 2 && turn(pts[i - 2], pts[i - 1], c) > maxTurn) continue
          let cross = false
          for (let k = 0; k + 2 < i && !cross; k++) cross = segHit(pts[k], pts[k + 1], pts[i - 1], c)
          // the new leg must not run through an earlier gate's panels, nor an earlier leg through this one's
          for (let k = 1; k < i - 1 && !cross; k++) cross = distToSeg(pts[k], pts[i - 1], c) < span + 30
          for (let k = 0; k + 2 < i && !cross; k++) cross = distToSeg(c, pts[k], pts[k + 1]) < span + 30
          if (cross) continue
          got = c
        }
        if (!got) return null
        pts.push(got)
      }
      // the last leg, into the pen: long enough, no hairpin, clear of the other gates and legs
      const last = pts[n]
      if (DMath.hypot(last!.x - mouth.x, last!.y - mouth.y) < legMin) return null
      if (n >= 1 && turn(pts[n - 1], last, mouth) > maxTurn) return null
      for (let k = 1; k < n; k++) if (distToSeg(pts[k], last, mouth) < span + 30) return null
      for (let k = 0; k + 1 < n; k++) if (segHit(pts[k], pts[k + 1], last, mouth)) return null
      return pts
    }
    let pts = null, legMin = p.compLegMin
    for (let round = 0; round < 12 && !pts; round++) {
      for (let t = 0; t < 600 && !pts; t++) pts = tryPath(count, legMin)
      if (!pts) { if (count > lo) count--; else legMin *= 0.9 }
    }
    if (!pts) { // never seen in practice — a straight run across the field to the pen
      pts = []
      const far = { x: r.x0 + r.x1 - gt.x, y: r.y0 + r.y1 - gt.y } // the mouth, mirrored through the field centre
      const cx = Math.max(r.x0 + inset, Math.min(r.x1 - inset, far.x)), cy = Math.max(r.y0 + inset, Math.min(r.y1 - inset, far.y))
      for (let i = 0; i <= count; i++) { const u = i / (count + 1); pts.push({ x: cx + (mouth.x - cx) * u, y: cy + (mouth.y - cy) * u }) }
    }
    this.compPath = { start: pts[0], gates: pts.slice(1) }
  }

  // CC2 / CC3: stand the gates on the planned path — each one square to the leg
  // that arrives at it, numbered in order.
  buildCompetitionGates() {
    const p = this.p, gt = this.gate, cp = this.compPath
    const half = p.driveGateWidth / 2, span = half + p.driveGatePanel
    const pts = [cp.start].concat(cp.gates, [{ x: gt.x, y: gt.y }])
    for (let i = 1; i < pts.length - 1; i++) {
      const nrm = vec2.norm(vec2.sub(pts[i], pts[i - 1])) // square to the leg IN: the flock walks straight through, then turns
      const x = pts[i].x, y = pts[i].y, tx = -nrm.y, ty = nrm.x
      this.driveGates.push({ x, y, angle: DMath.atan2(ty, tx), tx, ty, nx: nrm.x, ny: nrm.y, half, order: i,
        e0: { x: x - tx * span, y: y - ty * span }, a0: { x: x - tx * half, y: y - ty * half }, a1: { x: x + tx * half, y: y + ty * half }, e1: { x: x + tx * span, y: y + ty * span },
        done: false, approach: false, passed: new Set(), sides: new Map() })
    }
    this.idealPath = pts.concat([{ x: p.goal.x, y: p.goal.y }]) // the scoring line IS the required path
    this.addHurdles()
  }

  // FO2: a sheep that crosses the gap segment (either way, owner Q82) scores
  // once per gate; when every sheep still being worked has been through the
  // same gate it is cleared: the multiplier rises for the rest of the run (FO7).
  updateDriveGates() {
    const p = this.p
    const cur = this.compPath ? this.nextGate() : null
    for (const dg of this.driveGates) {
      if (dg.done) continue
      const live = !this.compPath || dg === cur // CC3: only the current gate counts on a competition course
      let scored = false
      for (const s of this.sheep) {
        if (s.through || s.down) continue
        const rx = s.pos.x - dg.x, ry = s.pos.y - dg.y
        const side = rx * dg.nx + ry * dg.ny, along = rx * dg.tx + ry * dg.ty
        const prev = dg.sides.get(s)
        dg.sides.set(s, side)
        if (prev === undefined || dg.passed.has(s)) continue
        if (!live) continue
        if ((this.compPath ? prev < 0 && side >= 0 : (prev < 0) !== (side < 0)) && Math.abs(along) < dg.half) { // CC3: one way only
          dg.passed.add(s); scored = true
          this.award('gate', p.driveGatePoints, s.pos.x, s.pos.y, undefined, this.sheep.indexOf(s))
        }
      }
      if (!scored) continue
      let all = true, working = 0
      for (const s of this.sheep) if (!s.through && !s.down) { working++; if (!dg.passed.has(s)) { all = false; break } }
      if (all && working > 0) { // FO7 (POC-v15): a cleared gate feeds the multiplier for the rest of the run
        dg.done = true; this.run.gateMult += p.driveGateMult
        const left = this.driveGates.filter((g: any) => !g.done).length
        this.note('gate', this.compPath ? `GATE ${dg.order} of ${this.driveGates.length} — ` + (left ? 'multiplier +' + p.driveGateMult : 'the way out is open') : 'DRIVE GATE — multiplier +' + p.driveGateMult, dg.x, dg.y, { cleared: true })
        if (this.driveGates.every((g: any) => g.done)) this.setObjective('gates', 'met')
      }
    }
  }

  // FO4–FO6 (POC-v14): special sheep. Each kind rolls independently (owner
  // Q83), at most one of each, on its own PRNG stream — three fixed draws for
  // the rolls, then the picks. The lamb is stood beside its mother and joins
  // her group. With `specials` off every sheep is a plain 'ewe'.
  assignSpecials(seed: any) {
    const p = this.p, n = this.sheep.length
    for (const s of this.sheep) { s.kind = 'ewe'; s.mother = -1 }
    this.bellIdx = -1; this.bellIdxs = null // bellIdxs: every bellwether, when a flock has several (assignSpecialsEach)
    if (p.goldenPerGroup > 0 && !this.compPath) { // Gold Rush (owner 2026-11-21): every spawn group has its golden ewes, the rest are plain
      const rnd = makePRNG((seed ^ 0x2545f491) >>> 0), groups = new Map()
      this.sheep.forEach((s: any, i: any) => { if (!groups.has(s.group)) groups.set(s.group, []); groups.get(s.group).push(i) })
      for (const members of groups.values()) {
        for (let c = 0; c < p.goldenPerGroup && members.length; c++) {
          const s = this.sheep[members.splice(Math.floor(rnd() * members.length) % members.length, 1)[0]]
          s.kind = 'golden'; s.wanderer = false // she stays with her group
        }
      }
      return
    }
    if (p.flockKind && p.flockKind !== 'mixed') { // the one-kind games (owner 2026-11-21): the whole flock is that special
      if (p.flockKind === 'lamb') { // …a lamb is nothing without its mother: every ewe has one beside her
        const rnd = makePRNG((seed ^ 0x2545f491) >>> 0), r = this.playRect()
        for (let l = 1; l < n; l += 2) {
          const mum = this.sheep[l - 1], s = this.sheep[l], a = rnd() * Math.PI * 2
          s.kind = 'lamb'; s.mother = l - 1; s.group = mum.group; s.wanderer = false; mum.wanderer = false
          s.pos = { x: Math.max(r.x0, Math.min(r.x1, mum.pos.x + DMath.cos(a) * p.L)), y: Math.max(r.y0, Math.min(r.y1, mum.pos.y + DMath.sin(a) * p.L)) }
          this.pushOut(s.pos, 3)
        }
        return
      }
      const few = Math.round(p.flockKindCount || 0)
      if (few > 0 && few < n) { // …or only `flockKindCount` of them, picked at random among plain ewes (owner 2026-11-21: Black Sheep Row, Skittish Flats)
        const rnd = makePRNG((seed ^ 0x2545f491) >>> 0), left = this.sheep.map((_: any, i: any) => i), picked: any[] = []
        for (let c = 0; c < few; c++) picked.push(left.splice(Math.floor(rnd() * left.length) % left.length, 1)[0])
        for (const i of picked) this.sheep[i].kind = p.flockKind
        if (p.flockKind === 'bell') { this.bellIdxs = picked; this.bellIdx = picked[0] }
        return
      }
      for (const s of this.sheep) s.kind = p.flockKind
      if (p.flockKind === 'bell') { this.bellIdxs = this.sheep.map((_: any, i: any) => i); this.bellIdx = 0 }
      return
    }
    if (!p.specials || n < 4 || this.compPath) return // CC1: a competition flock is plain ewes
    const rnd = makePRNG((seed ^ 0x2545f491) >>> 0)
    if (p.specialsEachMax > 0) return this.assignSpecialsEach(rnd)
    const golden = rnd() < p.goldenChance, ram = rnd() < p.ramChance, lamb = rnd() < p.lambChance
    const taken = new Set()
    const pick = () => {
      for (let t = 0; t < 40; t++) { const i = Math.floor(rnd() * n) % n; if (!taken.has(i)) { taken.add(i); return i } }
      return -1
    }
    if (golden) { const i = pick(); if (i >= 0) this.sheep[i].kind = 'golden' }
    if (ram) { const i = pick(); if (i >= 0) this.sheep[i].kind = 'ram' }
    if (lamb) {
      const m = pick(), l = pick()
      if (m >= 0 && l >= 0) {
        const mum = this.sheep[m], s = this.sheep[l], r = this.playRect(), a = rnd() * Math.PI * 2
        s.kind = 'lamb'; s.mother = m; s.group = mum.group; s.wanderer = false; mum.wanderer = false
        s.pos = { x: Math.max(r.x0, Math.min(r.x1, mum.pos.x + DMath.cos(a) * p.L)), y: Math.max(r.y0, Math.min(r.y1, mum.pos.y + DMath.sin(a) * p.L)) }
        this.pushOut(s.pos, 3)
      }
    }
    // FO8–FO10 (POC-v15): black sheep, bellwether, skittish yearling — drawn
    // strictly AFTER every v14 draw, so a seed keeps its golden ewe, ram and lamb.
    const black = rnd() < p.blackChance, bell = rnd() < p.bellChance, yearling = rnd() < p.yearlingChance
    if (black) { const i = pick(); if (i >= 0) this.sheep[i].kind = 'black' }
    if (bell) { const i = pick(); if (i >= 0) { this.sheep[i].kind = 'bell'; this.bellIdx = i } }
    if (yearling) { const i = pick(); if (i >= 0) this.sheep[i].kind = 'yearling' }
  }

  // Sheep Jerky (owner 2026-11-20): with specialsEachMax > 0 nothing is rolled —
  // the flock carries specialsEachMin..Max of EVERY kind (each count its own
  // seeded draw), a lamb with a mother of its own each time. Kinds a small flock
  // has no room for are simply short.
  assignSpecialsEach(rnd: any) {
    const p = this.p, n = this.sheep.length
    const lo = Math.max(0, Math.round(Math.min(p.specialsEachMin, p.specialsEachMax))), hi = Math.max(lo, Math.round(p.specialsEachMax))
    const taken = new Set()
    const pick = () => {
      if (taken.size >= n) return -1
      for (let t = 0; t < 200; t++) { const i = Math.floor(rnd() * n) % n; if (!taken.has(i)) { taken.add(i); return i } }
      return -1
    }
    this.bellIdxs = []
    for (const kind of ['golden', 'ram', 'lamb', 'black', 'bell', 'yearling']) {
      const count = lo + Math.floor(rnd() * (hi - lo + 1)) % (hi - lo + 1)
      for (let c = 0; c < count; c++) {
        if (kind === 'lamb') {
          const m = pick(), l = pick()
          if (m < 0 || l < 0) continue
          const mum = this.sheep[m], s = this.sheep[l], r = this.playRect(), a = rnd() * Math.PI * 2
          s.kind = 'lamb'; s.mother = m; s.group = mum.group; s.wanderer = false; mum.wanderer = false
          s.pos = { x: Math.max(r.x0, Math.min(r.x1, mum.pos.x + DMath.cos(a) * p.L)), y: Math.max(r.y0, Math.min(r.y1, mum.pos.y + DMath.sin(a) * p.L)) }
          this.pushOut(s.pos, 3)
          continue
        }
        const i = pick()
        if (i < 0) continue
        this.sheep[i].kind = kind
        if (kind === 'bell') { this.bellIdxs.push(i); if (this.bellIdx < 0) this.bellIdx = i }
      }
    }
  }

  // RM5 (POC-v14): the pen has filled in wave mode — empty it, keep the score,
  // the gate and the fence, and lay a new, larger flock (and fresh obstacles
  // and specials, owner Q85 / Q89) from a stream derived from seed + wave, so
  // a seed's wave run is repeatable. The dog carries on where he stands.
  nextWave() {
    const p = this.p, run = this.run
    run.wave++
    const ws = (this.seed ^ Math.imul(run.wave, 0x85ebca6b)) >>> 0
    this.rng = makePRNG(ws)
    this.placeObstacles(ws)
    this.driveGates = []
    const n = Math.min(Math.max(p.waveSheepStart, p.waveSheepMax), p.waveSheepStart + p.waveGrowth * run.wave)
    this.spawn(n, true)
    this.placeBulls(ws)
    this.assignSpecials(ws)
    run.waveInjuries = this.injuries; run.waveStrikes = run.strikes; run.waveRushed = run.tiers.rushed; run.wavePoints = this.points
    this.blackPanic = null
    this.dog.avoidSide = 0
    this.courseRev++
  }

  // P6 (F1): the gate lives on the PERIMETER at a seeded random spot. Sides:
  // 0 N, 1 E, 2 S, 3 W; (nx,ny) points OUT of the field, (tx,ty) runs along
  // the wall. The drive goal (pen center outside the mouth), the spawn side,
  // and the owner's post (handler stands by the gate, spawn-opposite side)
  // all derive from it — nothing else may assume a fixed course.
  placeGate() {
    const p = this.p, r = this.playRect()
    const side = Math.floor(this.rng() * 4) % 4
    const horiz = side === 0 || side === 2
    const len = horiz ? r.x1 - r.x0 : r.y1 - r.y0
    const m = Math.min(p.gateCornerMargin, (len - p.gateWidth) / 2)
    const t = m + this.rng() * (len - 2 * m)
    const g: any = side === 0 ? { x: r.x0 + t, y: r.y0, nx: 0, ny: -1 }
            : side === 1 ? { x: r.x1, y: r.y0 + t, nx: 1, ny: 0 }
            : side === 2 ? { x: r.x0 + t, y: r.y1, nx: 0, ny: 1 }
            :              { x: r.x0, y: r.y0 + t, nx: -1, ny: 0 }
    g.side = side
    g.tx = -g.ny; g.ty = g.nx
    this.gate = g
    const penOut = Math.min(28, Math.max(10, p.fenceInset * 0.5))
    p.goal.x = g.x + g.nx * penOut
    p.goal.y = g.y + g.ny * penOut
    this.spawnSide = this.rng() < 0.5 ? -1 : 1   // F2: which side the flock starts
    this.home = {
      x: g.x - g.tx * this.spawnSide * 90 - g.nx * 40,
      y: g.y - g.ty * this.spawnSide * 90 - g.ny * 40,
    }
    if (this.dog) {                              // respawn mid-session → fresh course
      this.dog.owner = { ...this.home }
      this.dog.pos = { ...this.home }
      this.dog.vel = { x: 0, y: 0 }
    }
  }

  // Obstacles (owner 2026-11-14): small stands of trees / large rocks in the
  // field. Laid out the way the herd is — GROUPS of 1..obstacleGroupMax,
  // group seeds rejection-sampled a minimum gap apart, members clumped round
  // their seed (here overlapping, so a group reads as one bigger stand or a
  // rock pile). Each obstacle is a solid disc {x, y, r, kind, group, seed}.
  //
  // How MANY groups: exactly obstacleFreq — or, with obstacleRandom on (the
  // load default), a draw from 0..obstacleRangeMax, heavily skewed low:
  // obstacleLowShare of courses land in the lowest 10 % of the range, the
  // rest at 10 % + 90 % · u³ — mostly low-middle, a very occasional outlier.
  //
  // PRNG-stream discipline: obstacles draw from their OWN stream (derived
  // from the seed), never `this.rng` — so the gate, home post and spawn side
  // of a seed do not move with the obstacle settings, and a course with no
  // obstacles replays the pre-obstacle course sheep for sheep.
  placeObstacles(seed: any) {
    const p = this.p, r = this.playRect(), gt = this.gate
    const rnd = makePRNG((seed ^ 0x9e3779b9) >>> 0)
    this.obstacles = []
    let groups = Math.max(0, Math.round(p.obstacleFreq))  // exact count (Q65) …
    if (p.obstacleRandom) {                                // … unless the course draws it
      const top = Math.max(0, Math.round(p.obstacleRangeMax))
      const low = rnd() < p.obstacleLowShare, u = rnd()
      groups = Math.round(top * (low ? 0.1 * u : 0.1 + 0.9 * u * u * u))
    }
    this.obstacleGroups = groups
    const rMin = Math.min(p.obstacleRadiusMin, p.obstacleRadiusMax), rMax = Math.max(p.obstacleRadiusMin, p.obstacleRadiusMax)
    const gap = p.obstacleMinGap
    const gateClear = Math.max(p.spawnGateClear, p.gateAttractR, 100)
    // a disc may sit here: inside the fence with a lane to spare, off the gate
    // mouth and its approach, off the handler's post, a gap from other groups
    const fits = (c: any, group: any) => {
      if (c.x - c.r < r.x0 + gap || c.x + c.r > r.x1 - gap || c.y - c.r < r.y0 + gap || c.y + c.r > r.y1 - gap) return false
      if (DMath.hypot(c.x - gt.x, c.y - gt.y) < gateClear + c.r) return false
      if (DMath.hypot(c.x - this.home.x, c.y - this.home.y) < 50 + c.r) return false
      for (const o of this.obstacles) if (o.group !== group && DMath.hypot(c.x - o.x, c.y - o.y) < c.r + o.r + gap) return false
      return true
    }
    for (let g = 0; g < groups; g++) {
      const kind = rnd() < p.obstacleRockFrac ? 'rocks' : 'trees'
      const size = 1 + Math.floor(rnd() * Math.max(1, p.obstacleGroupMax))
      const radius = () => (rMin + rnd() * (rMax - rMin)) * (kind === 'rocks' ? p.obstacleRockScale : 1)
      const members = []
      for (let m = 0; m < size; m++) {
        let placed = null
        for (let t = 0; t < (m === 0 ? 60 : 12) && !placed; t++) {
          const rad = radius()
          let c
          if (m === 0) c = { x: r.x0 + rnd() * (r.x1 - r.x0), y: r.y0 + rnd() * (r.y1 - r.y0), r: rad }
          else { // clumped onto an earlier member, overlapping it by 10–40 % of the smaller radius
            const b: any = members[Math.floor(rnd() * members.length)], a = rnd() * Math.PI * 2
            const d = b.r + rad - Math.min(b.r, rad) * (0.1 + rnd() * 0.3)
            c = { x: b.x + DMath.cos(a) * d, y: b.y + DMath.sin(a) * d, r: rad }
          }
          if (fits(c, g)) placed = c
        }
        if (!placed) { if (m === 0) break; else continue } // best-effort: a crowded field just gets fewer
        const o: any = { x: placed.x, y: placed.y, r: placed.r, kind, group: g, seed: Math.floor(rnd() * 4294967296) }
        members.push(o); this.obstacles.push(o)
      }
    }
  }

  // Bulls (POC-v17, owner 2026-11-18): 0..bullMax large black bulls wander a
  // pasture. To everything else a bull is one more solid disc — the sheep
  // steer round him the way they do a rock (obstacleForce, with bullBerth
  // more room), he is solid (pushOut), the dog goes round him (dogDetour) and
  // cannot work sheep through him (coverBetween). Nothing acts on the bull:
  // stepBulls reads no dog and no sheep state.
  //
  // Bulls live in their OWN list (`this.bulls`), not `this.obstacles`, so the
  // obstacles-or-gates rule, the pages' static obstacle art and the assault's
  // rock cover never see them; solids() is the union the four loops walk.
  // Own PRNG streams (one for the layout, one for the wandering), and laid
  // AFTER the flock and the drive gates — a seed's gate, obstacles, flock and
  // gates are where they were, and bullMax 0 replays the pre-bull sim exactly.
  placeBulls(seed: any) {
    const p = this.p
    this.bulls = []
    this.bullRng = makePRNG((seed ^ 0x6c8e9cf5) >>> 0) // the wandering draws (stepBulls)
    const max = this.isCompetition() ? 0 : Math.max(0, Math.round(p.bullMax)) // CC1: a competition field stays clean
    if (!max) return
    const rnd = makePRNG((seed ^ 0x2545f491) >>> 0)
    const rad = p.bullRadius, area = this.bullRect(rad)
    if (!area) return
    if (p.bullLayout === 'cross') {
      // the Bulls' Field (owner 2026-11-30): two bulls, each on a walk of his own across the field and back (stepBulls),
      // laid by the field and not by a draw (CROSS_BULLS). `side`: along the gate's wall, +1 the side fence a dog on a
      // come by from the gate goes up first, so the far corner on side -1 is the one he comes to second. `up`: from
      // the gate's wall, 0, to the far wall, 1.
      const gt = this.gate, cx = (area.x0 + area.x1) / 2, cy = (area.y0 + area.y1) / 2
      const halfT = (Math.abs(gt.tx) * (area.x1 - area.x0) + Math.abs(gt.ty) * (area.y1 - area.y0)) / 2
      const halfN = (Math.abs(gt.nx) * (area.x1 - area.x0) + Math.abs(gt.ny) * (area.y1 - area.y0)) / 2
      const far = [{ x: area.x0, y: area.y0 }, { x: area.x1, y: area.y1 }].map((c) => c.x * gt.nx + c.y * gt.ny)
      const inward = far[0]! + far[1]! > 2 * (gt.x * gt.nx + gt.y * gt.ny) ? 1 : -1 // along the normal, away from the gate
      const at = (q: any) => ({ x: cx + gt.tx * halfT * q.side + gt.nx * inward * halfN * (2 * q.up - 1), y: cy + gt.ty * halfT * q.side + gt.ny * inward * halfN * (2 * q.up - 1) })
      for (let k = 0; k < Math.min(max, CROSS_BULLS.length); k++) {
        const a = at(CROSS_BULLS[k]!.from), b = at(CROSS_BULLS[k]!.to)
        this.bulls.push({ x: a.x, y: a.y, r: rad, kind: 'bull', group: -1000 - k, seed: Math.floor(rnd() * 4294967296),
          heading: DMath.atan2(b.y - a.y, b.x - a.x), vx: 0, vy: 0, state: 'graze', wait: CROSS_BULLS[k]!.wait,
          tx: a.x, ty: a.y, left: 0, lane: [a, b], leg: 0 })
      }
      return
    }
    for (let k = 0; k < max; k++) {
      if (rnd() >= p.bullChance) continue
      for (let tries = 0; tries < 60; tries++) {
        const c = { x: area.x0 + rnd() * (area.x1 - area.x0), y: area.y0 + rnd() * (area.y1 - area.y0) }
        if (!this.bullSpotOk(c, rad, null)) continue
        if (this.sheep.some((s: any) => DMath.hypot(s.pos.x - c.x, s.pos.y - c.y) < rad + p.r_obstacle + p.bullBerth)) continue // nobody starts inside his berth
        const heading = rnd() * Math.PI * 2
        this.bulls.push({ x: c.x, y: c.y, r: rad, kind: 'bull', group: -1000 - k, seed: Math.floor(rnd() * 4294967296),
          heading, vx: 0, vy: 0, state: 'graze', wait: p.bullGrazeMin + rnd() * Math.max(0, p.bullGrazeMax - p.bullGrazeMin), tx: c.x, ty: c.y, left: 0 })
        break
      }
    }
  }

  // Where a bull's centre may be: inside the fence with a lane left for a
  // sheep to pass him along it (his berth + a body length). null on a field
  // too small to hold one.
  bullRect(rad: any) {
    const p = this.p, r = this.playRect(), m = rad + p.r_obstacle + p.bullBerth + p.L
    const a = { x0: r.x0 + m, y0: r.y0 + m, x1: r.x1 - m, y1: r.y1 - m }
    return a.x1 > a.x0 && a.y1 > a.y0 ? a : null
  }

  // May a bull of radius `rad` stand at `c`? Off the pen gate's approach and
  // the handler's post, not in a drive gate, clear of every static obstacle
  // and of the other bulls (`self` excluded).
  bullSpotOk(c: any, rad: any, self: any) {
    const p = this.p, gt = this.gate
    if (DMath.hypot(c.x - gt.x, c.y - gt.y) < this.bullGateClear(rad)) return false
    if (DMath.hypot(c.x - this.home.x, c.y - this.home.y) < this.bullHomeClear(rad)) return false
    for (const d of this.driveGates) if (DMath.hypot(c.x - d.x, c.y - d.y) < d.half + p.driveGatePanel + rad) return false
    for (const o of this.obstacles) if (DMath.hypot(c.x - o.x, c.y - o.y) < o.r + rad + p.r_obstacle) return false
    for (const b of this.bulls) if (b !== self && DMath.hypot(c.x - b.x, c.y - b.y) < b.r + rad + p.obstacleMinGap) return false
    return true
  }
  bullGateClear(rad: any) { const p = this.p; return Math.max(p.spawnGateClear, p.gateAttractR, 100) + rad + p.r_obstacle + p.bullBerth } // his berth never reaches the pen approach
  bullHomeClear(rad: any) { return 50 + rad + this.p.L }

  // B4: a bull does his own thing — stands grazing for bullGrazeMin..Max
  // seconds, then ambles (bullSpeed) to a new spot whose straight line from
  // where he stands is clear of the static obstacles, the pen approach and the
  // handler's post. He turns at bullTurnRate and only strides out once he is
  // facing his spot. The dog, the sheep and the wolves are not inputs here.
  stepBulls(dt: any) {
    const p = this.p, rnd = this.bullRng
    for (const b of this.bulls) {
      const area = this.bullRect(b.r)
      b.vx = 0; b.vy = 0
      if (!area) continue
      if (b.state === 'graze') {
        b.wait -= dt
        if (b.wait > 0 || p.bullSpeed <= 0) continue
        const from = { x: b.x, y: b.y }
        let to = null
        if (b.lane) { b.leg = 1 - b.leg; to = b.lane[b.leg] } // `cross`: over to the other end of his lane
        for (let t = 0; t < 12 && !to; t++) {
          const c = { x: area.x0 + rnd() * (area.x1 - area.x0), y: area.y0 + rnd() * (area.y1 - area.y0) }
          if (!this.bullSpotOk(c, b.r, b)) continue
          if (distToSeg(this.gate, from, c) < this.bullGateClear(b.r) || distToSeg(this.home, from, c) < this.bullHomeClear(b.r)) continue
          if (this.obstacles.some((o: any) => distToSeg(o, from, c) < o.r + b.r + p.L / 2)) continue
          to = c
        }
        if (!to) { b.wait = p.bullGrazeMin; continue } // boxed in for now — graze on, look again later
        b.tx = to.x; b.ty = to.y; b.state = 'walk'
        b.left = 2 * DMath.hypot(to.x - b.x, to.y - b.y) / p.bullSpeed + Math.PI / p.bullTurnRate // twice the trip + a full turn; then he gives up and grazes
      }
      const dx = b.tx - b.x, dy = b.ty - b.y, dist = DMath.hypot(dx, dy)
      b.left -= dt
      if (dist < 1 || b.left <= 0 || p.bullSpeed <= 0) {
        b.state = 'graze'; b.wait = p.bullGrazeMin + rnd() * Math.max(0, p.bullGrazeMax - p.bullGrazeMin)
        continue
      }
      let diff = DMath.atan2(dy, dx) - b.heading
      diff = DMath.atan2(DMath.sin(diff), DMath.cos(diff))
      const turn = Math.max(-p.bullTurnRate * dt, Math.min(p.bullTurnRate * dt, diff))
      b.heading += turn
      const sp = Math.min(p.bullSpeed * Math.max(0, DMath.cos(diff - turn)), dist / dt)
      const ox = b.x, oy = b.y
      b.x += DMath.cos(b.heading) * sp * dt; b.y += DMath.sin(b.heading) * sp * dt
      // solid against the static obstacles and the other bulls; never out of his range
      for (const o of this.obstacles) this.bullPush(b, o, o.r + b.r)
      for (const o of this.bulls) if (o !== b) this.bullPush(b, o, o.r + b.r + p.L)
      b.x = Math.max(area.x0, Math.min(area.x1, b.x)); b.y = Math.max(area.y0, Math.min(area.y1, b.y))
      b.vx = (b.x - ox) / dt; b.vy = (b.y - oy) / dt
    }
  }
  bullPush(b: any, o: any, R: any) {
    let dx = b.x - o.x, dy = b.y - o.y, d = DMath.hypot(dx, dy)
    if (d >= R) return
    if (d < 1e-6) { dx = 1; dy = 0; d = 1 }
    b.x = o.x + (dx / d) * R; b.y = o.y + (dy / d) * R
  }

  // Everything solid: the static obstacles plus the bulls. With no bulls it IS
  // this.obstacles (no copy, no behavior change); otherwise a cached union,
  // rebuilt only when either list is replaced or changes length.
  solids() {
    const o = this.obstacles, b = this.bulls
    if (!b.length) return o
    if (this._solO !== o || this._solB !== b || this._solN !== o.length || this._solM !== b.length) {
      this._solO = o; this._solB = b; this._solN = o.length; this._solM = b.length
      this._solids = o.concat(b)
    }
    return this._solids
  }

  // Solid obstacles: move `pos` out of every disc (+pad) it is inside and,
  // if a velocity is given, drop its into-the-obstacle component (the fence
  // clamp's idea, on a circle). Two passes settle a point between two
  // overlapping members of a clump. Returns true if anything moved.
  pushOut(pos: any, pad: any, vel?: any) {
    let moved = false
    for (let pass = 0; pass < 2; pass++) {
      for (const o of this.solids()) {
        let dx = pos.x - o.x, dy = pos.y - o.y, d = DMath.hypot(dx, dy)
        const R = o.r + pad
        if (d >= R) continue
        if (d < 1e-6) { dx = 1; dy = 0; d = 1 }
        const nx = dx / d, ny = dy / d
        pos.x = o.x + nx * R; pos.y = o.y + ny * R
        if (vel) { const vn = vel.x * nx + vel.y * ny; if (vn < 0) { vel.x -= nx * vn; vel.y -= ny * vn } }
        moved = true
      }
    }
    return moved
  }

  // A sheep's way round obstacles. Two parts, both unit-scale like the other
  // forces: (1) within r_obstacle of an edge the obstacle pushes straight off
  // (the fence's shape); (2) a MOVING sheep whose heading would carry it into
  // an obstacle inside obstacleLook sidesteps — to whichever side of the
  // obstacle's centre it already is, so the two halves of a group peel off
  // opposite ways (a dead-centre sheep is sent by index parity). Returns the
  // force plus `a` (0–1, how hard it is working round something), which
  // integrate() uses to relax cohesion — that is what lets the group part.
  obstacleForce(i: any) {
    const s = this.sheep[i], p = this.p
    let fx = 0, fy = 0, a = 0
    const solids = this.solids()
    if (!solids.length) return { x: 0, y: 0, a: 0 }
    const sp = DMath.hypot(s.vel.x, s.vel.y)
    const hx = sp > 1 ? s.vel.x / sp : 0, hy = sp > 1 ? s.vel.y / sp : 0
    for (const o of solids) {
      const rx = o.x - s.pos.x, ry = o.y - s.pos.y
      const d = DMath.hypot(rx, ry), edge = d - o.r
      const berth = o.kind === 'bull' ? p.bullBerth : 0 // B3: a bull is a rock the sheep give more room
      const range = p.r_obstacle + berth, look = p.obstacleLook + berth
      if (edge > Math.max(look, range)) continue
      if (edge < range && d > 1e-4) {
        const k = smoothstep(range, 0, Math.max(0, edge))
        fx -= (rx / d) * k; fy -= (ry / d) * k
        if (k > a) a = k
      }
      if (sp <= 1 || edge > look) continue
      const along = rx * hx + ry * hy
      if (along <= 0) continue                    // behind it / already past
      const cross = hx * ry - hy * rx             // > 0: the centre lies to the +angle side of the heading
      const reach = o.r + range, lat = Math.abs(cross)
      if (lat >= reach) continue                  // the heading already clears it
      const side = cross > 1e-3 ? 1 : cross < -1e-3 ? -1 : (i % 2 ? 1 : -1)
      const k = smoothstep(look, 0, Math.max(0, edge)) * (1 - 0.5 * lat / reach)
      fx += hy * side * k; fy -= hx * side * k    // perpendicular to the heading, away from the centre
      if (k > a) a = k
    }
    return { x: fx, y: fy, a }
  }

  // How hidden `b` is from `a` (0 = clear sight, 1 = fully behind cover): the
  // deepest cut the a→b sight line makes into any obstacle, eased in over
  // obstacleCoverEdge px so a sheep at the rim of a stand does not flicker.
  coverBetween(a: any, b: any) {
    let cover = 0
    for (const o of this.solids()) {
      if (o.kind === 'hurdle') continue // a drive-gate panel hides nothing (FO3)
      const depth = o.r - distToSeg(o, a, b)
      if (depth <= 0) continue
      const c = smoothstep(0, this.p.obstacleCoverEdge, depth)
      if (c > cover) { cover = c; if (cover >= 1) break }
    }
    return cover
  }

  // How far a sheep at `pos` can go along `dir` (unit) before a stand / rock /
  // bull stops it, up to `cap`. One it is already pressed against stops it at
  // once if `dir` points into it and not at all if `dir` points off it. A
  // drive-gate panel does not count: a row of them is a line, never a pocket.
  clearAlong(pos: any, dir: any, cap: any) {
    let clear = cap
    for (const o of this.solids()) {
      if (o.kind === 'hurdle') continue
      const rx = o.x - pos.x, ry = o.y - pos.y, R = o.r + 4
      const along = rx * dir.x + ry * dir.y
      if (along <= 0) continue
      const cross = dir.x * ry - dir.y * rx
      if (Math.abs(cross) >= R) continue
      const hit = Math.max(0, along - Math.sqrt(R * R - cross * cross))
      if (hit < clear) clear = hit
    }
    return clear
  }

  // In a pocket (owner 2026-11-27): the way off the dog (`away`, unit) is shut
  // close ahead AND to both sides of it, at 45° and square on, so there is no
  // sliding round. A sheep pressed against one tree, one rock or a bull has a
  // side open and is not in one.
  pocketed(pos: any, away: any) {
    const p = this.p
    if (this.clearAlong(pos, away, p.pocketLook) >= p.r_obstacle + p.L) return false
    const a0 = DMath.atan2(away.y, away.x), side = p.pocketLook / 2
    for (const q of [-2, -1, 1, 2]) {
      const ang = a0 + q * Math.PI / 4
      if (this.clearAlong(pos, { x: DMath.cos(ang), y: DMath.sin(ang) }, p.pocketLook) >= side) return false
    }
    return true
  }

  // The way out of a pocket: of 24 headings round the sheep,
  // the one with the most open ground ahead; between two as open, the one more
  // nearly away from the dog (`away`, unit), then the one nearer the heading it
  // is already on (`prev`), so it does not dither. In a pocket the open ground
  // is the mouth, where the dog is: it goes out past him, to the side that
  // gives him more room.
  wayOut(pos: any, away: any, prev: any) {
    const cap = this.p.pocketLook
    let best = away, bestS = -Infinity
    for (let k = 0; k < 24; k++) {
      const ang = k * Math.PI / 12
      const dir = { x: DMath.cos(ang), y: DMath.sin(ang) }
      const sc = 2 * this.clearAlong(pos, dir, cap) / cap + 0.5 * (dir.x * away.x + dir.y * away.y) + (prev ? 0.3 * (dir.x * prev.x + dir.y * prev.y) : 0)
      if (sc > bestS) { bestS = sc; best = dir }
    }
    return best
  }

  // The dog's way round obstacles: bend the heading `dir` (unit) to the
  // tangent of the nearest obstacle blocking the next `reach` px, re-testing
  // so a clump of overlapping discs is skirted as one shape. The side he
  // goes round is chosen once and HELD (dog.avoidSide) until the way is
  // clear, so he never dithers in the notch between two members.
  dogDetour(pos: any, dir: any, reach: any) {
    const d = this.dog, pad = this.p.L
    let side = d.avoidSide, out = dir, blocked = false
    for (let pass = 0; pass < 4; pass++) {
      let best = null, bestHit = Infinity
      for (const o of this.solids()) {
        const rx = o.x - pos.x, ry = o.y - pos.y, R = o.r + pad
        const along = rx * out.x + ry * out.y
        if (along <= 0) continue
        const cross = out.x * ry - out.y * rx
        if (Math.abs(cross) >= R) continue
        const hit = along - Math.sqrt(R * R - cross * cross) // distance to where the path enters the disc
        if (hit > reach || hit >= bestHit) continue
        bestHit = hit; best = { rx, ry, R, cross }
      }
      if (!best) break
      blocked = true
      if (!side) side = best.cross >= 0 ? -1 : 1
      const dist = DMath.hypot(best.rx, best.ry)
      const ang = DMath.atan2(best.ry, best.rx) + side * (DMath.asin(Math.min(1, best.R / Math.max(dist, 1e-6))) + 0.04)
      out = { x: DMath.cos(ang), y: DMath.sin(ang) }
    }
    d.avoidSide = blocked ? side : 0
    return out
  }

  // Spawn pipeline (POC-v5 P1, F5–F8): `pickLayout` → one ARCHETYPE SAMPLER
  // (where group seeds may go) → the shared machinery that has not changed
  // since POC-v2/v3: group sizes 1..clusterSizeMax (H1), ≥ clusterMinGap
  // rejection sampling, members jittered clusterSpread around their seed,
  // wandererFrac drift. F8 gate clearance is applied to every sampler.
  //
  // PRNG-stream discipline: a FORCED spawnLayout consumes NO draw; `random`
  // consumes exactly one, after placeGate() and before the group sizes. So a
  // seed's gate / home / dog never move when the archetype changes, and
  // forced beside-gate reproduces a POC-v4 course (see spawnGateClear note).
  pickLayout() {
    const p = this.p
    if (p.spawnLayout !== 'random') return p.spawnLayout
    return ['beside-gate', 'whole-pasture', 'weighted'][Math.floor(this.rng() * 3) % 3]
  }

  // beside-gate (POC-v3 F2, verbatim): a region anchored NEAR THE GATE, off to
  // the seeded side. Gate-local frame: along the fence (one side only — never
  // straddle the mouth) × into the field. `grow` widens the box away from the
  // gate and deeper as min-gap sampling fails, so a small flock huddles by the
  // gate while a big one trails off along the fence.
  sampleBesideGate(grow: any) {
    const p = this.p, r = this.playRect(), gt = this.gate, sideSign = this.spawnSide
    const clampv = (v: any, lo: any, hi: any) => Math.max(lo, Math.min(hi, v))
    const along = sideSign * (60 + this.rng() * (270 + 450 * grow))
    const depth = 30 + this.rng() * p.spawnDepth * (1 + grow)
    return {
      x: clampv(gt.x + gt.tx * along - gt.nx * depth, r.x0 + 30, r.x1 - 30),
      y: clampv(gt.y + gt.ty * along - gt.ny * depth, r.y0 + 30, r.y1 - 30),
    }
  }

  // Archetype sampler for `layout`: `sample(grow, groupIndex)` yields a
  // candidate group seed; `ok(c)` is the archetype's own rejection (holes —
  // none for beside-gate); `start()` returns the ideal-path start vertex
  // (null = initial GCM, F3 amended). Building a sampler may consume PRNG
  // draws (holes, focus) — only the chosen archetype's sampler is built.
  makeSampler(layout: any) {
    const p = this.p, r = this.playRect(), gt = this.gate
    const clampv = (v: any, lo: any, hi: any) => Math.max(lo, Math.min(hi, v))
    this.holes = []   // F6 discs {x, y, r, hole} — render/debug only
    this.focus = null // F7 core {x, y, r} — render/debug only
    const uniformField = () => ({ // anywhere in the field, 30 px in from the fence
      x: r.x0 + 30 + this.rng() * (r.x1 - r.x0 - 60),
      y: r.y0 + 30 + this.rng() * (r.y1 - r.y0 - 60),
    })
    if (layout === 'centre') {
      // the tutorial's board (owner 2026-11-29): every group seed is the middle of the field. No draw, no rejection.
      return {
        sample: () => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 }),
        ok: () => true,
        start: () => null,
      }
    }
    if (layout === 'pair') {
      // the second tutorial's board (owner 2026-11-29): the group seeds stand in a row through the middle of the field,
      // `spawnPairGap` apart, along the gate's wall: side by side as the gate sees them. No draw, no rejection.
      const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2
      let groups = 2
      return {
        bind: (sizes: any) => { groups = sizes.length },
        sample: (_grow: any, g: any) => {
          const off = (g - (groups - 1) / 2) * p.spawnPairGap
          return { x: cx + gt.tx * off, y: cy + gt.ty * off }
        },
        ok: () => true,
        gap: () => 0,
        start: () => null,
      }
    }
    if (layout === 'corners') {
      // the third tutorial's board (owner 2026-11-29): a group seed in each corner of the wall opposite the gate,
      // `spawnCornerInset` in from both fences, the one to the gate's left first. No draw, no rejection.
      const d = p.spawnCornerInset
      const far = [{ x: r.x0 + d, y: r.y0 + d }, { x: r.x1 - d, y: r.y0 + d }, { x: r.x1 - d, y: r.y1 - d }, { x: r.x0 + d, y: r.y1 - d }]
        .sort((a, b) => (a.x * gt.nx + a.y * gt.ny) - (b.x * gt.nx + b.y * gt.ny)).slice(0, 2)
        .sort((a, b) => (a.x * gt.tx + a.y * gt.ty) - (b.x * gt.tx + b.y * gt.ty))
      return {
        sample: (_grow: any, g: any) => ({ x: far[g % 2]!.x, y: far[g % 2]!.y }),
        ok: () => true,
        gap: () => 0,
        start: () => null,
      }
    }
    if (layout === 'whole-pasture') {
      // F6: k irregular empty patches, each the union of 1..holeLobes discs —
      // lobe i+1 is centered inside lobe i, so a patch is one connected blob.
      // Patches may overlap the fence (a bare corner is a legitimate hole).
      const k = p.holeCountMin + Math.floor(this.rng() * (Math.max(p.holeCountMin, p.holeCountMax) - p.holeCountMin + 1))
      const rr = () => p.holeRadiusMin + this.rng() * Math.max(0, p.holeRadiusMax - p.holeRadiusMin)
      for (let h = 0; h < k; h++) {
        const lobes = 1 + Math.floor(this.rng() * p.holeLobes)
        let c = { x: r.x0 + this.rng() * (r.x1 - r.x0), y: r.y0 + this.rng() * (r.y1 - r.y0), r: rr(), hole: h }
        this.holes.push(c)
        for (let l = 1; l < lobes; l++) {
          const ang = this.rng() * Math.PI * 2, dist = this.rng() * c.r
          c = { x: c.x + DMath.cos(ang) * dist, y: c.y + DMath.sin(ang) * dist, r: rr(), hole: h }
          this.holes.push(c)
        }
      }
      const holes = this.holes, pad = p.clusterSpread // members jitter → keep seeds a spread outside
      return {
        sample: () => uniformField(),
        ok: (c: any) => holes.every((d: any) => DMath.hypot(c.x - d.x, c.y - d.y) >= d.r + pad),
        start: () => null,
      }
    }
    if (layout === 'weighted') {
      // F7: a focus anywhere in the field (outside the gate clearance, core
      // fully inside the fence), a CORE of the leading spawn groups packed at
      // a reduced min gap inside radius R, and a sparse TAIL of the remaining
      // groups at least R + clusterMinGap away from the focus.
      const R = p.focusRadius * Math.sqrt(p.sheepCount / 80)
      const inset = Math.min(R / 2, (r.x1 - r.x0) / 4, (r.y1 - r.y0) / 4)
      const keepOut = (p.spawnGateClear > 0 ? p.spawnGateClear : 0) + R / 2
      let f = null
      for (let t = 0; t < 50; t++) {
        const c = { x: r.x0 + inset + this.rng() * (r.x1 - r.x0 - 2 * inset), y: r.y0 + inset + this.rng() * (r.y1 - r.y0 - 2 * inset) }
        if (!f) f = c
        if (DMath.hypot(c.x - gt.x, c.y - gt.y) >= keepOut) { f = c; break }
      }
      this.focus = { x: f!.x, y: f!.y, r: R }
      let coreGroups = 0
      return {
        bind: (sizes: any) => { // the leading groups until their members reach focusShare·n are the core
          let sum = 0; coreGroups = 0
          for (const sz of sizes) { if (sum >= p.focusShare * p.sheepCount) break; sum += sz; coreGroups++ }
        },
        sample: (grow: any, g: any) => {
          if (g < coreGroups) {
            const ang = this.rng() * Math.PI * 2, dist = R * Math.sqrt(this.rng())
            return { x: f!.x + DMath.cos(ang) * dist, y: f!.y + DMath.sin(ang) * dist }
          }
          return uniformField()
        },
        ok: (c: any, g: any) => g < coreGroups || DMath.hypot(c.x - f!.x, c.y - f!.y) >= R + p.clusterMinGap,
        gap: (g: any) => (g < coreGroups ? p.clusterMinGap * p.focusGapScale : p.clusterMinGap),
        start: () => null,
      }
    }
    // beside-gate: the POC-v3 near-gate region
    const alongC = this.spawnSide * p.spawnGateOffset
    return {
      sample: (grow: any) => this.sampleBesideGate(grow),
      ok: () => true,
      start: () => ({ // spawn-region center (POC-v3 scoring line axis)
        x: clampv(gt.x + gt.tx * alongC - gt.nx * (30 + p.spawnDepth / 2), r.x0 + 30, r.x1 - 30),
        y: clampv(gt.y + gt.ty * alongC - gt.ny * (30 + p.spawnDepth / 2), r.y0 + 30, r.y1 - 30),
      }),
    }
  }

  spawn(count?: any, keepRun?: any) {
    const r = this.playRect()
    const p = this.p
    const comp = this.compPath
    // Gold Rush (owner 2026-11-21): the flock is exactly the fixed groups (large, medium, small), not a draw
    // from sheepCount. A wave (an explicit count) and a competition flock keep the ordinary draw.
    const fixed = count === undefined && !comp ? [p.spawnGroupLarge, p.spawnGroupMedium, p.spawnGroupSmall].map((v: any) => Math.round(v || 0)).filter((v: any) => v > 0) : []
    const n = fixed.length ? fixed.reduce((a: any, b: any) => a + b, 0) : count === undefined ? p.sheepCount : Math.max(1, Math.round(count))
    const gt = this.gate
    this.layout = comp ? 'competition' : this.pickLayout()
    const sampler: any = comp ? { sample: () => ({ x: comp.start.x, y: comp.start.y }), ok: () => true, start: () => ({ x: comp.start.x, y: comp.start.y }) } : this.makeSampler(this.layout)
    if (comp) { this.holes = []; this.focus = null }
    // F8: shared clearance — no group seed within spawnGateClear (+ the member
    // jitter radius) of the gate mouth, any archetype. 0 disables.
    const clearR = p.spawnGateClear > 0 ? p.spawnGateClear + p.clusterSpread : 0
    const clearGate = (c: any) => clearR === 0 || DMath.hypot(c.x - gt.x, c.y - gt.y) >= clearR
    // …and no group seed inside (or a member-jitter short of) an obstacle. With
    // no obstacles this rejects nothing, so the draws are the old ones exactly.
    const clear = (c: any) => clearGate(c) && this.obstacles.every((o: any) => DMath.hypot(c.x - o.x, c.y - o.y) >= o.r + p.clusterSpread * 0.5)
    // H1 (P8): group sizes draw uniformly 1..clusterSizeMax — singletons are
    // legal idle groups, so no lone-remainder guard. Group COUNT still derives
    // from sheepCount (draw until the herd is exhausted).
    const sizes = []
    if (comp) sizes.push(n) // CC5: one group
    else if (fixed.length) sizes.push(...fixed) // no draw: the sizes are given
    else for (let left = n; left > 0;) {
      const s = 1 + Math.floor(this.rng() * Math.min(p.clusterSizeMax, left))
      sizes.push(s); left -= s
    }
    if (sampler.bind) sampler.bind(sizes) // archetypes that split the group list (F7 core/tail)
    const seeds = []
    for (let g = 0; g < sizes.length; g++) {
      const gap = sampler.gap ? sampler.gap(g) : p.clusterMinGap
      let best = null, bestD = -1, last = null
      // 150 ACCEPTED tries along the archetype's growth curve (v2/v3 count —
      // with nothing rejected this is the POC-v4 loop draw for draw); tries
      // rejected by clearance/holes don't count, under a hard cap.
      for (let a = 0, tries = 0; a < 150 && tries < 600; tries++) {
        const c = sampler.sample(a / 150, g)
        last = c
        if (!clear(c) || !sampler.ok(c, g)) continue // F8 / archetype rejection: never a fallback candidate
        a++
        const d = seeds.length ? Math.min(...seeds.map((q) => DMath.hypot(q!.x - c.x, q!.y - c.y))) : Infinity
        if (d >= gap) { best = c; break }
        if (d > bestD) { bestD = d; best = c } // fall back to the most-isolated ACCEPTABLE try
      }
      seeds.push(best || last) // degenerate: nothing acceptable in 600 tries (field nearly all excluded)
    }
    this.sheep = []
    for (let g = 0; g < sizes.length; g++) {
      // a fixed group bigger than the ordinary ten stands on a wider disc, so its sheep are no closer packed
      const spread = fixed.length ? p.clusterSpread * Math.max(1, Math.sqrt(sizes[g] / 10)) : p.clusterSpread
      for (let m = 0; m < sizes[g]; m++) this.spawnSheep(seeds[g], g, p, r, spread)
    }
    // ideal path (line axis): start → gate mouth → pen center. Start is the
    // archetype's own vertex (beside-gate: spawn-region center) or, when the
    // archetype has no region, the initial flock centroid (F3 amended).
    const start = sampler.start() || this.computeGCM()
    this.idealPath = [start, { x: gt.x, y: gt.y }, { x: p.goal.x, y: p.goal.y }]
    this.nextGroup = sizes.length // fresh ids for groups re-derived after pressure (B2)
    this.groupCap = {} // per-group target size for re-derived groups (spawn groups default to clusterSizeMax)
    this.crush = 0; this.crushTime = 0
    this.trotTurnT = 0; this.trotDogSweep = 0; this.gateCone = { len: 0, ang: 0 }; this.crossT = 0
    if (!keepRun) { this.injuries = 0; this.resetRun() } // a new wave (RM5) keeps the run and its score
  }

  // B2: an alert sheep settles back to idle — join the nearest already-idle
  // group within idleCohRadius that still has ROOM (each re-derived group draws
  // a target size from clusterSizeMin..Max), else found a new group. A settled
  // blob therefore holds many small interleaved groups; the crowd-dispersal
  // drive (see update()) then pulls them apart into the loose scattered field.
  enterIdle(i: any) {
    const s = this.sheep[i], p = this.p
    const size: Record<string, number> = {}
    for (const b of this.sheep) if (b.idle && !b.wanderer && !b.down) size[b.group] = (size[b.group] || 0) + 1
    let adopt = null, best = p.idleCohRadius
    for (let j = 0; j < this.sheep.length; j++) {
      if (j === i) continue
      const b = this.sheep[j]
      if (!b.idle || b.wanderer || b.down) continue
      if ((size[b.group] || 0) >= (this.groupCap[b.group] ?? p.clusterSizeMax)) continue
      const d = vec2.dist(s.pos, b.pos)
      if (d < best) { best = d; adopt = b }
    }
    if (adopt) {
      s.group = adopt.group
    } else {
      s.group = this.nextGroup++
      this.groupCap[s.group] = p.clusterSizeMin +
        Math.floor(this.rng() * (p.clusterSizeMax - p.clusterSizeMin + 1))
    }
    s.wanderer = this.rng() < p.wandererFrac
    s.grazeTimer = this.rng() * p.grazeStepEvery
    s.stepTime = 0
    s.idle = true
  }

  spawnSheep(seed: any, group: any, p: any, r: any, spread: any = p.clusterSpread) {
    const clamp = (v: any, lo: any, hi: any) => Math.max(lo, Math.min(hi, v))
    const boldness = clamp(this.gauss(p.boldMean, p.boldSd), 0, 1)
    // uniform disc jitter — bounded (≤ clusterSpread), so adjacent groups can't
    // chain into one cluster the way gaussian tails would
    const jAng = this.rng() * Math.PI * 2, jRad = spread * Math.sqrt(this.rng())
    const pos = {
      x: clamp(seed.x + DMath.cos(jAng) * jRad, r.x0, r.x1),
      y: clamp(seed.y + DMath.sin(jAng) * jRad, r.y0, r.y1),
    }
    this.pushOut(pos, 3) // a member jittered into a stand / rock stands beside it instead
    this.sheep.push({
      pos,
      vel: { x: 0, y: 0 },
      group,                              // spawn-group id — idle cohesion is same-group only (A5)
      wanderer: this.rng() < p.wandererFrac, // A3: the drifting minority
      grazeTimer: this.rng() * p.grazeStepEvery, // until the next shuffle-step
      stepTime: 0,                        // remaining duration of the current step
      idle: true,                         // idle ⇄ alert state (B1/B2)
      calmT: 0,                           // continuous zero-threat time while alert
        heading: this.rng() * Math.PI * 2, // wander heading (graze)
        facing: this.rng() * Math.PI * 2,  // stable render angle when near-still
        boldness,                          // per-sheep flightiness gate
        stress: 0,                         // incoming threat this tick
        down: false,                       // injured → frozen obstacle
        protest: 0,                        // protest-stamp timer (s)
        panic: false,                      // panic sprint this tick
        fleeFwd: 0,                        // forward (+goal) flee push, for crush
        fwdPush: 0,                        // net forward push (crowd + dog), for crush
        stragTime: 0,                      // time spent outside the main blob (s)
        through: false,                    // passed the gate → commits forward, never turns back
        throughDir: null,                  // locked into-pen heading once through
        committed: false,                  // G1: inside the approach zone with momentum → carries on out
        gatePull: 0,                       // G2/G3: how hard the gate draws this sheep (last tick, 0–1)
        gatePullNext: 0,                   //   …this tick's value, committed at the end of step()
        gateLead: -1,                      // G3: index of the sheep it files in behind (−1 = drawn directly)
        trot: false,                       // T1/T2 (POC-v9): trotting in a column this moment
        trotLead: -1,                      //   follower files behind this sheep (−1 = a lead)
        trotHeading: 0,                    //   lead's locked column heading (rad)
        trotFreeT: 0,                      // T3: continuous pressure-free time while trotting (s)
        trotT: 0,                          // T6 (POC-v13): time in the current trot (s)
        trotFast: false,                   // POC-v13: full trot pace (a T2 bolt) rather than the slow trot
        trotGroup: 0,                      // T2 (POC-v13): id of the triggered group it belonged to — followers join only within it
        trotRest: 0,                       // T6: seconds before it may trot again
        trotEase: 0,                       // T7: seconds left of the wind-down walk
        trotEaseDir: 0,                    //   …along this heading (rad)
        kind: 'ewe',                       // POC-v14 FO4–FO6: 'ewe' | 'golden' | 'lamb' | 'ram' (assignSpecials)
        mother: -1,                        //   lamb: index of its ewe
        stand: false,                      //   ram: standing his ground, facing the dog (owner Q84)
        standLie: 0,                       //   …how long the dog has been lying down in front of him (s)
        standCool: 0,                      //   …seconds before he may stand again
        standFace: 0,                      //   …how long a walk-on dog has faced him down (s)
        yieldT: 0,                         //   …seconds left of his slow trot away after yielding
        nips: 0,                           // how many stand-off nips have landed on him this course: at ramNipsDone he stands the dog off no more
        partT: 0, partDir: null,           // get in: seconds left of walking off along the wall, away from the gap the dog came through, and which way (unit)
        offV: 0, offKind: '',              // sent off by a stand-off (driveOff): the pace of the burst now (px/s, 0: none) and which it was ('bolt' | 'fast' | 'slow')
        boltT: 0, boltDur: 0, turnDir: null, // the golden ewe's turn, on the red (updateStandoff): seconds left of her bolt through her herdlet, and which way
        nipT: 0,                           // heel nip: seconds left of the flat-out run from the dog (any sheep)
        pocketT: 0, pocketAt: null,        // pocketed: seconds a walk-on has pressed it against the trees with no way off, and where it stood when that began
        flushT: 0, flushDir: null,         // flushed out of a pocket: seconds left of the scramble out past the dog, and its heading (unit)
        holdT: 0,                          // standing him off: seconds it has held its ground under a working dog's pressure
        met: false,                        // a special sheep that has had its interaction with the dog and not left his interactionRadius since (updateStandoff)
        defy: false,                       //   …for standOffWait: it can be heel-nipped (the view turns it to face him)
        penT: 0,                           // run time at which it crossed into the pen
        lost: false,                       // killed by the assault — out of the flock (SC11)
        stressAvg: 0,                      // POC-v15 SC12: stress smoothed over penStressMemory — what its tier is read from
        cond: 1,                           // POC-v15 SC13: condition 0–1 — drains under panic / trot, recovers grazing; scales its payout
        wasPanic: false,                   //   panic flag last tick (a panic is counted on its onset)
        panicAt: -1e9,                     //   run time of its last counted panic
        slamAt: -1e9,                      //   run time of its last counted fence slam
    })
  }

  // Neighbor query — single swappable function. Brute-force O(n²); returns
  // [{ j, d }] for every other sheep, nearest-first. Replace with a spatial hash
  // later (150+ agents) without touching the force code below.
  neighborsOf(i: any) {
    const a = this.sheep[i]
    const out = []
    for (let j = 0; j < this.sheep.length; j++) {
      if (j === i) continue
      out.push({ j, d: vec2.dist(a.pos, this.sheep[j].pos) })
    }
    out.sort((x, y) => x.d - y.d)
    return out
  }

  // Separation: Σ (p_i − p_j)/max(d,minSep)²  over neighbors within r_sep.
  // The minSep clamp stops the inverse-square term exploding on near-overlap.
  separation(i: any, nbrs: any) {
    const a = this.sheep[i], p = this.p
    let fx = 0, fy = 0
    for (const n of nbrs) {
      if (n.d >= p.r_sep) break            // sorted → the rest are farther
      const b = this.sheep[n.j]
      const mag = 1 / Math.max(n.d, p.minSep) // inverse-linear, capped at 1/minSep
      let ux, uy
      if (n.d > 1e-4) {                    // unit direction away from neighbor
        ux = (a.pos.x - b.pos.x) / n.d
        uy = (a.pos.y - b.pos.y) / n.d
      } else {                             // exact overlap → deterministic nudge
        const ang = (i + 1) * 2.399963 + n.j
        ux = DMath.cos(ang); uy = DMath.sin(ang)
      }
      fx += ux * mag; fy += uy * mag
    }
    return { x: fx, y: fy }
  }

  // Cohesion: toward the mean position of the cohN nearest (topological —
  // robust as density changes, which it constantly does here). Spring-scaled by
  // cohScale so it's full-strength for far stragglers but eases near the local
  // CoM → the group settles at a loose spacing instead of crushing to a pack.
  cohesion(i: any, nbrs: any) {
    const p = this.p
    const a = this.sheep[i]
    // Idle gating (POC-v2 A4/A5): an unpressured sheep only feels cohesion from
    // its OWN group (any distance — a straggler slowly walks home instead of
    // being orphaned), and a wandering one feels none. Groups therefore neither
    // reach for each other nor glue when they brush past — cross-group merging
    // would be irreversible and coalesce the field. Alert sheep keep full
    // topological cohesion — herding is unchanged. idleCohRadius is the group-
    // membership range for enterIdle()'s re-derivation, not a force cutoff.
    // (Gated by the B1/B2 idle state, updated later this tick — 1-tick lag is fine.)
    let cand = nbrs
    if (a.idle) {
      if (a.wanderer) return { x: 0, y: 0 }
      // …and grazers don't chase their group's wanderer (A3: it wanders OFF —
      // the group stays put rather than being towed behind its own CoM).
      cand = nbrs.filter((n: any) => {
        const b = this.sheep[n.j]
        return b.group === a.group && !b.wanderer
      })
    }
    cand = this.ownSide(i, cand) // take this / take these: what he has taken and the rest do not gather to each other
    const k = Math.min(p.cohN, cand.length)
    const bw = a.idle ? null : this.bellFor(i) // FO9: an alert sheep near the bellwether goes where she goes
    if (k === 0 && !bw) return { x: 0, y: 0 }
    let cx = 0, cy = 0, w = k
    for (let t = 0; t < k; t++) {
      const b = this.sheep[cand[t].j]
      cx += b.pos.x; cy += b.pos.y
    }
    if (bw) { cx += bw.pos.x * p.bellWeight; cy += bw.pos.y * p.bellWeight; w += p.bellWeight }
    if (!(w > 0)) return { x: 0, y: 0 }
    const to = { x: cx / w - a.pos.x, y: cy / w - a.pos.y }
    const d = vec2.len(to)
    if (d < 1e-6) return { x: 0, y: 0 }
    const mag = Math.min(d / p.cohScale, 1)   // proportional within cohScale, capped
    return vec2.scale(to, mag / d)            // = unit(to) · mag
  }

  // Alignment: toward the mean heading of neighbors within r_align (kept weak).
  // Idle-gated (POC-v2 A1/A2): the output is a NORMALIZED heading, so for a
  // standing group any micro-drift self-reinforces into a perpetual ~7 px/s
  // glide — measured, not hypothetical. Unpressured sheep don't align;
  // threatened sheep keep it (herding flow unchanged).
  // Take this / take these (owner 2026-11-21): the sheep the dog has taken (`d.work`) and the rest of the
  // flock ignore each other. Of `nbrs` (neighborsOf), only those on sheep i's own side of that line.
  ownSide(i: any, nbrs: any) {
    const d = this.dog, sp = this.split
    if (sp) { // get in: the two sides of the split ignore each other too
      const me = this.sheep[i], other = sp.a.has(me) ? sp.b : sp.b.has(me) ? sp.a : null
      if (other) nbrs = nbrs.filter((n: any) => !other.has(this.sheep[n.j]))
    }
    if (!d || !d.work || !(d.take >= 0 || d.these)) return nbrs
    const w = d.work, mine = w.has(this.sheep[i])
    return nbrs.filter((n: any) => w.has(this.sheep[n.j]) === mine)
  }

  alignment(i: any, nbrs: any) {
    const p = this.p
    if (this.sheep[i].idle) return { x: 0, y: 0 }
    nbrs = this.ownSide(i, nbrs)
    let vx = 0, vy = 0, c = 0
    for (const n of nbrs) {
      if (n.d >= p.r_align) break
      const b = this.sheep[n.j]
      vx += b.vel.x; vy += b.vel.y; c++
    }
    const bw = this.bellFor(i) // FO9
    if (bw) { vx += bw.vel.x * p.bellWeight; vy += bw.vel.y * p.bellWeight; c += p.bellWeight }
    if (!(c > 0)) return { x: 0, y: 0 }
    return vec2.norm({ x: vx, y: vy })
  }

  // FO9: the bellwether, if this sheep is within her reach (and is not her).
  bellFor(i: any) {
    if (this.bellIdxs && this.bellIdxs.length > 1) { // several bellwethers: the nearest one it can hear
      const p = this.p, a = this.sheep[i]
      let best = null, bd = p.bellRadius
      if (!(p.bellWeight > 0) || a.kind === 'bell') return null // a bellwether leads; she does not follow another
      for (const k of this.bellIdxs) {
        const b = this.sheep[k]
        if (!b || b.kind !== 'bell' || b.through || b.down) continue
        const dd = vec2.dist(a.pos, b.pos)
        if (dd < bd) { bd = dd; best = b }
      }
      return best
    }
    const j = this.bellIdx
    if (!(j >= 0) || j === i) return null
    const b = this.sheep[j], p = this.p
    if (!b || b.kind !== 'bell' || b.through || b.down || !(p.bellWeight > 0)) return null
    return vec2.dist(this.sheep[i].pos, b.pos) < p.bellRadius ? b : null
  }

  // FO8: the spook a panicking black sheep puts on this one — { x, y } unit away from her, t = threat — or null.
  spookOn(a: any) {
    const b = this.blackPanic, p = this.p
    if (!b || a.kind === 'black') return null
    const dx = a.pos.x - b.x, dy = a.pos.y - b.y, d = DMath.hypot(dx, dy)
    if (d >= p.blackSpookRadius || d < 1e-6) return null
    return { x: dx / d, y: dy / d, t: p.blackSpookThreat * (1 - d / p.blackSpookRadius) }
  }

  // Dog steering: command → target + facing + intensity, then arrive-seek toward
  // the target at dogVMax. Facing is DERIVED (eye on GCM) — no manual head control.
  stepDog(dt: any) {
    const p = this.p, d = this.dog, g = this.gcm
    const faceGCM = DMath.atan2(g.y - d.pos.y, g.x - d.pos.x)
    d.intensity = 1                              // default; lie_down lowers it
    if (d.eyeFade > 0) d.eyeFade -= dt
    d.impulseFactor = 1                          // default; an easy impulse (E3) raises it

    switch (d.command) {
      // Flanking (POC-v3 C1–C5, POC-v6 C8): not a fixed orbit — the flank
      // point rides the HERD PERIMETER LINE (convex hull + perimeterMargin —
      // the dotted outline itself, owner 2026-08-22; was +flankStandoff), clamped
      // into the field and biased toward a nearby boundary so the dog slots
      // between sheep and fence. come_by = clockwise, away = counter-clockwise
      // (bird's-eye; canvas y-down makes +angle = CW).
      case 'come_by':
      case 'away': {
        const sign = d.command === 'come_by' ? 1 : -1
        const act = this.sheep.filter((s: any) => !s.down && !s.through)
        if (!act.length) { d.target = { x: d.owner.x, y: d.owner.y }; d.facing = faceGCM; break }
        // advance the flank bearing — full pace when on station, slower while
        // still running to it (or the point outruns the dog). The advance is
        // capped so the point's LINEAR speed stays inside what the dog can
        // track: at 80 scattered sheep the ring is ~500 px, where 1 rad/s is
        // 185 px/s — an uncapped point laps the dog forever and he oscillates
        // on one side of the flock instead of circling (P5 as-built fix; the
        // cap also keeps the flank honest when the dogVMax slider is lowered).
        const onPoint = vec2.dist(d.pos, d.target) < 60
        // C10 (POC-v8): a corner-first start HOLDS the point on that corner
        // (it still rides the perimeter as the flock moves) until the dog
        // reaches it; only then does the sweep advance.
        if (d.flankWaypoint && onPoint) d.flankWaypoint = false
        const near = d.flankWaypoint ? 0 : onPoint ? 1 : 0.35
        // C11 (POC-v10): a gentle flank runs at flankEasySpeedFrac × dogVMax;
        // the advance cap tracks the slowed dog so the point cannot lap him.
        const flankV = d.pace ? p.dogVMax * paceFrac(d.pace) : d.flankEasy ? p.dogVMax * p.flankEasySpeedFrac * (d.steady ? p.steadySpeedFrac : 1) : p.dogVMax // steady: a little slower than the gentle flank
        const advCap = 0.9 * flankV / Math.max(1, d.flankR || 1)
        if (!d.flankParked) d.flankAngle += sign * Math.min(p.flankAdvance, advCap) * near * dt
        // C8 (POC-v6): the flank point PARKS ON THE GATE LINE — since the
        // owner's 2026-08-22 amendment the GATE'S TANGENT to the perimeter on
        // the flank's exit side (gateLineBearing: the far silhouette edge of
        // the flock as seen from the gate — he sweeps the whole back of the
        // herd; was the goal→GCM line, v3's balance point), carried
        // flankOvershootDeg further for a wider sweep (v4's C7, now
        // default 0). Once the point's progress past the station lands in
        // [0, flankHandoffDeg] it is pinned to the station (which keeps
        // moving with the GCM) and the dog runs to it; the handoff below
        // fires on arrival. A point that is already far PAST the line keeps
        // going round (the rule is "until he reaches the line", not "snap
        // back"); v4's park-at-once for a point already within the bound at
        // command time is gone (see flankArmed below). A
        // parked point follows the station forward as the GCM moves but is
        // NEVER moved against the flank direction (C1/C5: a come-by only
        // ever runs clockwise, an away counter-clockwise).
        d.flankT += dt
        const margin = d.flankWide ? p.perimeterMargin * p.flankWideMult : p.perimeterMargin // get out: a wider ring
        const line = this.gateLineBearing(sign, margin)
        const station = line + sign * p.flankOvershootDeg * Math.PI / 180
        const ptProg = sign * angleDiff(d.flankAngle, station)
        // Owner 2026-08-22: the park test ARMS only once the point has been
        // in the flock's shadow (behind the exit line, progress < 0). A dog
        // starting on the gate side — at heel, or just past a finished
        // sweep — is within flankHandoffDeg "past" the tangent without ever
        // having gone round, and v4's park-at-once convenience converted him
        // on the spot (measured: seeds 1337 come-by / 1403 away, 0° sweep).
        // A come-by from the gate side now runs the whole perimeter.
        if (ptProg < 0) d.flankArmed = true
        if (!d.flankParked && d.flankArmed && ptProg >= 0 && ptProg <= p.flankHandoffDeg * Math.PI / 180) d.flankParked = true
        // A parked point follows only a station that is a little ahead of it (within flankHandoffDeg, the window that
        // parked it): that is the GCM moving. A station further ahead is the gate line flipping, which it does when the
        // flock is strung out to the gate: with a hull vertex within the margin of the gate it is the old line, the far
        // side, and the moment that sheep is through it is the tangent, beside the gate. Followed, that sent a parked
        // dog straight through the flock to the gate and back again (seed 169848, 2026-12-01). He holds where he parked.
        if (d.flankParked && ptProg < 0 && ptProg >= -p.flankHandoffDeg * Math.PI / 180) d.flankAngle = station
        if (d.flankParked) d.parkT += dt
        // C8 (POC-v6): the flank point rides the HERD PERIMETER LINE — the
        // hull offset by perimeterMargin, i.e. the dotted outline — at the
        // flank bearing, so the track follows the flock's shape (replaces
        // v3's sector-max circle). Owner touch-up 2026-08-22: the dog tracks
        // the CURRENT boundary, not a 140 px (flankStandoff) offset of it.
        const rr = this.perimeterRadius(d.flankAngle, margin)
        // No radius smoothing since the 2026-08-22 touch-up: v3's sector-max
        // circle stepped between sectors, so the ring radius was eased over
        // ~1/3 s — but the offset hull is continuous in θ, and on a 36 px
        // margin that ease cut 10–15 px (46 max) INSIDE the line as the
        // bearing swept a non-round flock. Measured: direct assignment puts
        // the point on the line on 100 % of unclamped ticks and moves it
        // ≤ 5 px/tick (the ease: 7–22 px). A fresh flank still seeds flankR
        // at the dog's own radius in setCommand for the advance cap above.
        d.flankR = rr
        let px = g.x + d.flankR * DMath.cos(d.flankAngle)
        let py = g.y + d.flankR * DMath.sin(d.flankAngle)
        // clearance floor: the flank point never sits closer than ~0.6×margin
        // to any sheep — extend the radius outward until clear (a safety net
        // only since C8: the offset hull already guarantees the full margin
        // once flankR has converged)
        const clear = p.perimeterMargin * 0.6
        let minD = Infinity
        for (const s of act) minD = Math.min(minD, DMath.hypot(px - s.pos.x, py - s.pos.y))
        if (minD < clear) {
          d.flankR += clear - minD
          px = g.x + d.flankR * DMath.cos(d.flankAngle)
          py = g.y + d.flankR * DMath.sin(d.flankAngle)
        }
        // fence seek (C2): near a boundary, pull the flank point toward it so
        // the dog passes between sheep and fence; then clamp into the field.
        // Not once the point is PARKED on the gate line (C8): the pull would
        // drag the station up to ~25° off the line (measured at defaults),
        // and "reaches the line" means the line — the clamp still applies.
        // Two smoothings (v6 touch-ups): the pull FADES IN over the outer
        // fenceSeekRamp of the reach (the old on/off step at `reach` made the
        // flank target jump ~160 px in a tick on a seed-42 reversal), and
        // once parked it FADES OUT over parkFade seconds (the instant drop
        // snapped the target ~80 px on a wall-side flock). 0 restores either
        // step.
        const r = this.playRect(), m = 15
        const reach = p.fenceSeekReach
        const parked = !d.flankParked ? 1 : p.parkFade > 0 ? 1 - smoothstep(0, p.parkFade, d.parkT) : 0
        const pull = (dist: any) => dist >= reach || parked <= 0 ? 0
          : parked * p.fenceSeekBias * (p.fenceSeekRamp > 0 ? smoothstep(reach, reach * (1 - p.fenceSeekRamp), dist) : 1)
        const wx = pull(Math.min(px - r.x0, r.x1 - px))
        if (wx > 0) {
          const wallX = px - r.x0 < r.x1 - px ? r.x0 + m : r.x1 - m
          px += (wallX - px) * wx
        }
        const wy = pull(Math.min(py - r.y0, r.y1 - py))
        if (wy > 0) {
          const wallY = py - r.y0 < r.y1 - py ? r.y0 + m : r.y1 - m
          py += (wallY - py) * wy
        }
        d.target = {
          x: Math.max(r.x0 + m, Math.min(r.x1 - m, px)),
          y: Math.max(r.y0 + m, Math.min(r.y1 - m, py)),
        }
        // C9 (POC-v6): a flank is FINITE — once the point is parked on the
        // gate line and the dog has ARRIVED at it (not merely swept through
        // a ± cone, which is how v3/v4 converted up to 30° short), he drops
        // into EASY by himself. Fence contact is the usual geometry there,
        // not the condition (Q10); the 0.5 s arm-delay keeps a come-by
        // issued from an already-on-station spot from converting before it
        // reads as a command at all.
        if (d.flankParked && d.flankT > 0.5 && vec2.dist(d.pos, d.target) < 25) {
          d.handoff = { x: d.pos.x, y: d.pos.y }
          d.command = 'easy'                      // C9: strip follows (state-driven)
          d.flankEasy = false                     // C11: the gentle flank ends like any flank
          d.flankWide = false; d.steady = false   //   …and so do a wide one and a steady one
          d.driveT = 0; d.stallT = 0; d.fwdEMA = p.stallSpeed * 3
          d.facing = faceGCM
          break
        }
        // the eye (C3): held flankConeDeg off the line of travel, toward the
        // flock side (sign of the flank direction); face the flock when slow
        const speed = vec2.len(d.vel)
        d.facing = speed > 20
          ? DMath.atan2(d.vel.y, d.vel.x) + sign * (p.flankConeDeg * Math.PI / 180)
          : faceGCM
        break
      }
      case 'walk_on':                            // trail behind GCM, opposite the goal
      case 'easy': {                             // the same drive at easySpeedFrac × pace (POC-v6 I2)
        const easy = d.command === 'easy'
        d.facing = faceGCM                        // aimed forward drive
        // Survey the sheep he is DRIVING (his front hemisphere) — stragglers
        // beside/behind must not freeze him.
        const fx = DMath.cos(d.facing), fy = DMath.sin(d.facing)
        const goal = this.aim() // CC6: the pen centre, or the next gate of a competition course
        let nearest = Infinity, fwdSum = 0, fwdN = 0, movingAhead = false
        d.driveT += dt
        for (const s of this.sheep) {
          if (s.down || s.through) continue       // penned sheep aren't "ahead"
          if ((d.take >= 0 || d.these) && d.work && !d.work.has(s)) continue // a take: only what he has taken is his to drive; the others near him do not hold him up
          const dx = s.pos.x - d.pos.x, dy = s.pos.y - d.pos.y
          const dd = DMath.hypot(dx, dy)
          if (dd > 1e-6 && (dx * fx + dy * fy) / dd < 0.3) continue // not ahead
          if (dd < nearest) nearest = dd
          if (dd < p.R_flee * (1 + p.driveConeExt)) { // in the pressure arc (E5: the drive eye reaches further)
            const toGoal = vec2.norm(vec2.sub(goal, s.pos))
            const fwd = s.vel.x * toGoal.x + s.vel.y * toGoal.y
            fwdSum += fwd; fwdN++
            if (fwd >= p.stallSpeed) movingAhead = true
          }
        }
        // E1 gap controller: CLOSE on the flock while the ahead-gap is ample,
        // back off when it tightens — the dog presses but never catches.
        // (Replaces driveShrink's blind creep with feedback on the actual gap.)
        // Easy shares it (I3): a creeping dog that arrives at the gap and holds.
        // Q38 (2026-08-22): the governor's rates are tunables now, and EASY
        // scales them by easySpeedFrac — after a handoff the dog is already
        // on the ring, so the close rate, not dogVMax, paces his approach,
        // and at the old fixed 25 px/s easy and walk-on closed at the same
        // speed from the gate line (tune pass, Family 1).
        const pace = !easy ? 1 : d.pace ? paceFrac(d.pace) : p.easySpeedFrac * (d.steady ? p.steadySpeedFrac : 1) / p.walkOnSpeedFrac // easy (or steady) : walk-on speed ratio
        if (d.backHold > 0) d.backHold -= dt     // get back / steady: the ground he gave is held for a while
        else if (nearest > p.driveTrailGap + 15) d.driveDist = Math.max(p.R_driveMin, d.driveDist - p.driveCloseRate * pace * dt)
        else if (nearest < p.driveTrailGap) d.driveDist = Math.min(Math.max(p.R_drive, d.driveDist), d.driveDist + p.driveBackoffRate * pace * dt)
        if (d.take >= 0) d.driveDist = Math.min(d.driveDist, p.R_flee * p.takeDriveFrac) // take this: he never trails her from outside his own pressure radius, where the take would drop
        const away = vec2.norm(vec2.sub(g, goal)) // GCM-side away from goal
        d.target = { x: g.x + away.x * d.driveDist, y: g.y + away.y * d.driveDist }
        if (nearest < p.driveTrailGap) d.target = { x: d.pos.x, y: d.pos.y } // hard hold at the gap
        const fwdMean = fwdN ? fwdSum / fwdN : 0
        d.fwdEMA += (fwdMean - d.fwdEMA) * Math.min(1, dt / 1.5)
        if (!easy) {
          // E2: the dog is AT his gap pressing a crowd whose smoothed mass
          // motion has died (EMA of arc-mean goal-ward speed: jitter cancels in
          // the mean, the EMA — seeded high on command — bridges spool-up lulls)
          // → auto-convert to EASY (POC-v6 I4; was stand).
          if (!d.shove && d.driveT > 4 && fwdN >= 3 && nearest <= p.driveTrailGap + 20 && // (not while a shove has him in close)
              d.fwdEMA < p.stallSpeed) {
            d.stallT += dt
            if (d.stallT >= p.stallDwell) { d.command = 'easy'; d.stallT = 0 }
          } else d.stallT = 0
        } else if (d.impulse) {
          // E3 impulse envelope (fired from easy since POC-v6): hold at mult
          // for dur, decay linearly back to 1 — scales the drive eye (Q32).
          const im = d.impulse
          im.t += dt
          if (im.t < im.dur) d.impulseFactor = im.mult
          else if (im.t < im.dur + im.decay)
            d.impulseFactor = im.mult + (1 - im.mult) * (im.t - im.dur) / im.decay
          else {
            d.impulse = null
            // Smart return: resume walk-on if the shove WORKED (crowd ahead
            // is moving, or gone) — stay easy only while the jam persists.
            if (nearest > p.driveTrailGap + 30 || movingAhead) {
              d.command = 'walk_on'
              d.driveT = 0; d.stallT = 0; d.fwdEMA = p.stallSpeed * 3
            }
          }
        }
        break
      }
      case 'stay_there': {                       // STAY THERE (owner 2026-11-20): hold the spot on his feet,
        d.target = { x: d.pos.x, y: d.pos.y }     // a plain eye — no longer cone, no extra press (cf. stand)
        d.facing = faceGCM
        break
      }
      case 'stand': {                             // STAND (owner 2026-11-19 as Lean; renamed 2026-11-20): hold the spot, on his feet —
        d.target = { x: d.pos.x, y: d.pos.y }     // flee() gives him a longer, stronger eye cone
        d.facing = faceGCM
        break
      }
      case 'lie_down': {                         // stop; the posture profile in
        d.target = { x: d.pos.x, y: d.pos.y }     // flee() makes the cone a wall (D1)
        d.intensity = p.lieDownIntensity          // HUD/ambient; cone strength via lieDownBlock
        d.facing = faceGCM
        break
      }
      case 'that_ll_do':                         // return to owner, eye off the herd
      default: {
        d.target = { x: d.owner.x, y: d.owner.y }
        const home = vec2.dist(d.pos, d.owner) < 12
        // En route the eye stays OFF the herd (disengage → flock relaxes,
        // and en-route intensity is live). At heel he stands down (A7,
        // heelIntensity) but WATCHES the flock — F1: pressure-free eye.
        d.facing = home ? faceGCM
                        : DMath.atan2(d.pos.y - g.y, d.pos.x - g.x)
        if (home) d.intensity = p.heelIntensity
        break
      }
    }
    d.atHeel = d.command === 'that_ll_do' && vec2.dist(d.pos, d.owner) < 12

    // Bark: the burst runs down on its own (flee() reads d.bark.t).
    if (d.bark) { d.bark.t += dt; if (d.bark.t > p.barkBurst) d.bark = null }
    // Shove: overrides the command's target and eye for shoveTime — straight in
    // on the nearest sheep in front of him (else the flock's centre), stopping a
    // body length short, no trail gap; the command itself is untouched.
    let shoving = false
    if (d.shove) {
      d.shove.t += dt
      if (d.shove.t > p.shoveTime) d.shove = null
      else {
        const fx = DMath.cos(faceGCM), fy = DMath.sin(faceGCM)
        let best: any = null, bestD = Infinity
        for (const s of this.sheep) {
          if (s.down || s.through || s.lost) continue
          const dx = s.pos.x - d.pos.x, dy = s.pos.y - d.pos.y
          const dd = DMath.hypot(dx, dy)
          if (dd > 1e-6 && (dx * fx + dy * fy) / dd < 0.3) continue // not in front
          if (dd < bestD) { bestD = dd; best = s }
        }
        const aimAt = best ? best.pos : g
        const dx = aimAt.x - d.pos.x, dy = aimAt.y - d.pos.y, dd = DMath.hypot(dx, dy)
        const stop = best ? Math.min(dd, p.L) : 0
        d.target = dd > 1e-6 ? { x: aimAt.x - dx / dd * stop, y: aimAt.y - dy / dd * stop } : { x: d.pos.x, y: d.pos.y }
        d.facing = DMath.atan2(dy, dx)
        d.intensity = 1                          // even from a lie-down: he is up and walking in
        d.impulseFactor = p.shovePress
        d.atHeel = false
        shoving = true
      }
    }

    // Get back: for backTime he backs straight off the nearest sheep he is
    // working (else the flock's centre), eye still on them; then the command
    // goes on from where he ends up. A shove wins over it.
    let backing = false
    if (d.back) {
      d.back.t += dt
      if (d.back.t > p.backTime) d.back = null
      else if (!shoving) {
        let from: any = g, bestD = Infinity
        for (const s of this.sheep) {
          if (s.down || s.through || s.lost || (d.work && !d.work.has(s))) continue
          const dd = DMath.hypot(s.pos.x - d.pos.x, s.pos.y - d.pos.y)
          if (dd < bestD) { bestD = dd; from = s.pos }
        }
        const dx = d.pos.x - from.x, dy = d.pos.y - from.y, dd = DMath.hypot(dx, dy)
        if (dd > 1e-6) d.target = { x: d.pos.x + dx / dd * 80, y: d.pos.y + dy / dd * 80 }
        d.facing = faceGCM
        d.atHeel = false
        backing = true
      }
    }

    // Run off (the easter eggs): for its time he runs flat out along his own heading, which turns as he goes; the command is untouched.
    let running = false
    if (d.runOff) {
      d.runOff.t += dt
      if (d.runOff.t > d.runOff.T) d.runOff = null
      else {
        if (d.runOff.w) d.runOff.a += d.runOff.w * dt
        d.target = { x: d.pos.x + DMath.cos(d.runOff.a) * 200, y: d.pos.y + DMath.sin(d.runOff.a) * 200 }
        d.facing = d.runOff.a
        d.atHeel = false
        running = true
      }
    }

    // Heel nip: the dive overrides the command's target until he bites (or the
    // sheep is gone / he cannot reach it in 1.5 s); the command itself is untouched.
    let nipping = false
    if (d.nip) {
      const s = this.sheep[d.nip.i]
      d.nip.t += dt
      if (!s || s.through || s.down || s.lost || d.nip.t > (d.nip.sure ? 4 : 1.5)) d.nip = null
      else if (vec2.dist(d.pos, s.pos) <= p.L) {
        s.stand = false; s.standLie = 0; s.standFace = 0; s.yieldT = 0; s.protest = 0; s.holdT = 0; s.defy = false
        if (d.nip.sure) this.driveOff(s, d.nip.early ? 'fast' : 'bolt') // the stand-off game's nip: a fast trot if it was early, a bolt once the band was rushing
        else { s.nipT = p.heelNipDur; s.standCool = p.heelNipDur + p.ramStandWait }
        if (d.nip.sure) { // the stand-off game's nip landed
          const m = this.standoffAt(s), n0 = this.scoreEvents.length
          this.award('standoff', p.standoffNipPoints, m.x, m.y, 'NIP +' + Math.round(p.standoffNipPoints), d.nip.i)
          if (this.scoreEvents.length > n0) this.scoreEvents[this.scoreEvents.length - 1].zone = 'nip'
        }
        d.nip = null
      } else {
        d.target = { x: s.pos.x, y: s.pos.y }
        d.facing = DMath.atan2(s.pos.y - d.pos.y, s.pos.x - d.pos.x)
        nipping = true
      }
    }
    // An interaction (updateStandoff): he holds with his eye on the sheep. In
    // the stand-off game he creeps in on the ram until he is standoffCreepTo
    // away, then holds there until it is settled (his command is untouched, and
    // takes him on again afterwards).
    let creeping = false, soMove = 0 // soMove: px/s of the stand-off game's back-off and walk back on
    const walk0 = Math.min(p.walkSpeed, p.vMax)
    if (this.interaction && !nipping) {
      const so = this.standoff, s = this.sheep[this.interaction.i]
      d.target = { x: d.pos.x, y: d.pos.y }
      if (s) {
        d.facing = DMath.atan2(s.pos.y - d.pos.y, s.pos.x - d.pos.x)
        const gap = vec2.dist(d.pos, s.pos), stop = p.standoffCreepTo
        if (so && so.phase === 'close' && gap > 1e-6) { // the stand-off game's approach: quickly, to its starting distance
          soMove = p.dogVMax
          d.target = vec2.add(s.pos, vec2.scale(vec2.sub(d.pos, s.pos), (p.standoffStartLens * p.L) / gap))
        } else if (so && so.phase === 'bar' && gap > stop) {
          creeping = true
          d.target = vec2.add(s.pos, vec2.scale(vec2.sub(d.pos, s.pos), stop / gap))
        } else if (so && so.phase === 'stomp' && gap > 1e-6) { // stomped at: off him, out past the radius
          soMove = walk0 * p.backSpeedFrac
          d.target = vec2.add(s.pos, vec2.scale(vec2.sub(d.pos, s.pos), (p.interactionRadius + p.standoffBackoff) / gap))
        } else if (so && so.phase === 'walk') { // …and straight back on to him
          soMove = walk0 * p.walkOnSpeedFrac
          d.target = { x: s.pos.x, y: s.pos.y }
        }
        const gt = this.goldTurn
        if (gt) { // the golden ewe's turn: to his corner of the shot, and he holds there with his eye on her
          d.target = { x: gt.corner.x, y: gt.corner.y }
          if (vec2.dist(d.pos, gt.corner) > 0.5) soMove = p.takeThisSpeed
        }
      }
    }

    // Obstacles: a target that falls inside a stand / rock moves to its edge,
    // Take This (owner 2026-11-21): straight in on the golden ewe, to just inside
    // his interaction radius, where her interaction starts (updateStandoff).
    let coming = false
    if (d.takeThis && !nipping && !this.interaction) {
      const s = this.sheep[d.takeThis.i]
      if (s) {
        const gap = vec2.dist(d.pos, s.pos), stop = p.interactionRadius * 0.9
        d.target = gap > stop ? vec2.add(s.pos, vec2.scale(vec2.sub(d.pos, s.pos), stop / gap)) : { x: d.pos.x, y: d.pos.y }
        d.facing = DMath.atan2(s.pos.y - d.pos.y, s.pos.x - d.pos.x)
        d.atHeel = false
        coming = true
      }
    }
    // Get In (owner 2026-11-21): flat out to the weak spot of the wall and on across it (getIn, updateGetIn).
    let cutting = false
    if (d.getIn && !nipping && !this.interaction) {
      const to = d.getIn.in ? d.getIn.exit : d.getIn.cut
      d.target = { x: to.x, y: to.y }
      if (vec2.dist(to, d.pos) > 1e-6) d.facing = DMath.atan2(to.y - d.pos.y, to.x - d.pos.x)
      d.intensity = 1 // even from a lie-down: he is up and running
      d.atHeel = false
      cutting = true
    }
    // and the heading below bends round whatever blocks the way there.
    if (this.solids().length) this.pushOut(d.target, p.L + 2)
    // arrive-seek: slow within arriveR so the orbit doesn't jitter / overshoot
    const to = vec2.sub(d.target, d.pos)
    const dist = vec2.len(to)
    const arriveR = 40
    // E4/I2 (POC-v7): the drive is paced off the SHEEP — walk-on at
    // walkOnSpeedFrac × vMax (= the flock's pace), easy at easySpeedFrac × vMax
    // (half). Flanks and the recall keep dogVMax.
    const walk = Math.min(p.walkSpeed, p.vMax) // the sheep's walk — he drives at their pace (POC-v13)
    const steady = d.steady ? p.steadySpeedFrac : 1 // steady (owner 2026-11-20): a little slower than easy, on a drive and on a flank
    const vmax = nipping ? p.dogVMax * 1.5 // the dive
               : creeping ? p.standoffCreep // the stand-off game: the slow creep in
               : soMove > 0 ? soMove // …and after a stomp, off the ram and back on to him
               : coming ? p.takeThisSpeed // Take This: straight in on the golden ewe
               : cutting ? p.getInSpeed // Get In: flat out across the wall
               : running ? p.dogVMax // Run off: flat out, wherever he is going
               : shoving ? walk * p.shoveSpeedFrac // Shove: straight in at about the sheep's walk
               : backing ? walk * p.backSpeedFrac  // Get back: straight off them, a little quicker than they walk
               : d.command === 'walk_on' ? walk * p.walkOnSpeedFrac
               : d.command === 'easy'    ? (d.pace ? walk * p.walkOnSpeedFrac * paceFrac(d.pace) : walk * p.easySpeedFrac * steady)
               : d.pace && (d.command === 'come_by' || d.command === 'away') ? p.dogVMax * paceFrac(d.pace) // the arcade pad's easy and steady
               : d.flankEasy && (d.command === 'come_by' || d.command === 'away') ? p.dogVMax * p.flankEasySpeedFrac * steady // C11 (POC-v10)
               : p.dogVMax
    const speed = dist < arriveR && !nipping && !creeping && !coming && !cutting && !(soMove > 0) ? vmax * (dist / arriveR) : vmax
    const dir = dist > 0.5 && this.solids().length ? this.dogDetour(d.pos, vec2.norm(to), dist) : vec2.norm(to)
    d.vel = dist > 0.5 ? vec2.scale(dir, Math.min(speed, dist / dt))
                       : { x: 0, y: 0 }
    d.pos = vec2.add(d.pos, vec2.scale(d.vel, dt))
    if (this.solids().length) this.pushOut(d.pos, p.L * 0.5, d.vel) // solid for the dog too
    const r = this.playRect()             // the dog stays in the field (no pen exit)
    d.pos.x = Math.max(r.x0, Math.min(r.x1, d.pos.x))
    d.pos.y = Math.max(r.y0, Math.min(r.y1, d.pos.y))
  }

  // Perimeter fence repulsion (P6 — replaces the interior fence): each of the
  // four walls pushes inward within r_fence, EXCEPT across the gate mouth,
  // which stays free so approaching sheep funnel into the opening.
  fenceForce(pos: any) {
    const p = this.p, r = this.playRect(), g = this.gate
    const half = p.gateWidth / 2, open = this.penOpen()
    const alongGate = Math.abs((pos.x - g.x) * g.tx + (pos.y - g.y) * g.ty)
    const walls = [
      { d: pos.y - r.y0, nx: 0, ny: 1, gate: g.side === 0 },
      { d: r.x1 - pos.x, nx: -1, ny: 0, gate: g.side === 1 },
      { d: r.y1 - pos.y, nx: 0, ny: -1, gate: g.side === 2 },
      { d: pos.x - r.x0, nx: 1, ny: 0, gate: g.side === 3 },
    ]
    let fx = 0, fy = 0
    for (const w of walls) {
      if (w.d > p.r_fence) continue
      if (w.gate && alongGate < half && open) continue   // aperture → free (CC4: not while the pen is shut)
      const s = smoothstep(p.r_fence, 0, Math.max(0, w.d))
      fx += w.nx * s; fy += w.ny * s
    }
    return { x: fx, y: fy }
  }

  // Ambient-cone flee + boldness gate. Records `stress` (incoming threat T),
  // `fleeFwd` (forward push toward the goal, for the crush metric), and `panic`.
  //   T = smoothstep(R_flee,0,dist) · [ambient + (1−ambient)·max(0,cosθ)^coneK] · intensity
  // Boldness: below boldness·θ a sheep ignores the dog (and may protest); high T
  // trips a panic sprint (bolting through gaps). Returns the flee force.
  flee(i: any, dt: any) {
    const p = this.p, a = this.sheep[i], d = this.dog
    a.fleeFwd = 0; a.panic = false
    const heldT = a.holdT; a.holdT = 0; a.defy = false // standing him off: kept up only by the test below
    const to = { x: a.pos.x - d.pos.x, y: a.pos.y - d.pos.y } // dog → sheep
    const dist = vec2.len(to)
    // E5 (POC-v7) / E6 (POC-v9): while DRIVING the eye cone reaches further —
    // walk-on by driveConeExt (+50 %), easy by its own easyConeExt (+30 %,
    // owner 2026-08-24) — and EASY's cone NARROWS to easyConeDeg (30° full
    // width at half strength; walk-on keeps coneK ≈ 90°). The ambient floor
    // keeps R_flee in every mode.
    // Shove (owner 2026-11-19): while he shoves he presses with the WALK-ON eye
    // (whatever his command), scaled by shovePress through impulseFactor.
    // Stand: a held dog whose eye cone reaches standConeExt further, pressing harder.
    const shoving = !!d.shove
    const easy = d.command === 'easy' && !shoving
    const driving = d.command === 'walk_on' || easy || shoving
    const lying = d.command === 'lie_down' && !shoving
    const standing = d.command === 'stand' && !shoving
    const Rf = p.R_flee * (a.kind === 'yearling' ? p.yearlingFlightScale : 1) // FO10: she moves off from much further away
    const Rc = Rf * (driving ? 1 + (easy ? p.easyConeExt : p.driveConeExt) : standing ? 1 + p.standConeExt : 1)
    // D3 (POC-v9): lie-down's block BEAM reaches lieConeExt beyond the normal
    // eye (+15 %) at lieConeDeg width (40°); the ambient FLANKS keep the short
    // postureRange reach, so off-beam gate relief survives.
    const Rp = Rf * p.postureRange, Rb = Rf * (1 + p.lieConeExt)
    const reach = lying ? Math.max(Rp, Rb) : Rc
    // Bark (owner 2026-11-19): a startle spike on every sheep within barkRadius,
    // eye cone or not, fading over barkBurst. 0 when no bark is live.
    const bk = d.bark && dist < p.barkRadius ? p.barkSpike * Math.max(0, 1 - d.bark.t / p.barkBurst) : 0
    // FO6 (owner Q84): the stubborn ram. An advancing dog inside ramStandDist
    // makes him stop and face the dog; he gives way once the dog is beyond
    // ramStandRelease, or has lain down for ramStandWait (after which he will
    // not stand again for as long). Owner 2026-11-18: a DIRECT walk-on held on
    // him for ramYieldWait also breaks the challenge — he turns and slow-trots
    // away from the dog for ramYieldDur (walk-on stops short of the flock, so
    // without this a challenged ram never moved again).
    if (a.partT > 0 && a.partDir) {           // get in: the dog has come through the wall beside her: she walks off along it, away from the gap (openSplit)
      a.partT -= dt
      a.stress = Math.max(a.stress, p.getInPartStress)
      return { x: 3 * a.partDir.x, y: 3 * a.partDir.y }
    }
    if (a.offV > 0) {                         // sent off by a stand-off (driveOff): straight away from the dog, in a burst that dies away fast
      a.offV *= DMath.pow(0.5, dt / Math.max(p.standoffRunHalf, 1e-3))
      if (a.offV < 0.5 * Math.min(p.walkSpeed, p.vMax)) { a.offV = 0; a.offKind = '' }
      if (a.standCool > 0) a.standCool -= dt
      if (a.protest > 0) a.protest -= dt
      a.stress = Math.max(a.stress, p.trotPressMin)
      return dist > 1e-6 ? { x: 3 * to.x / dist, y: 3 * to.y / dist } : { x: 0, y: 0 }
    }
    if (a.kind === 'ram') {
      if (a.standCool > 0) a.standCool -= dt
      const so = this.standoff
      if (a.stand && so && so.i === i && so.phase !== 'feint') { a.standLie = 0; a.standFace = 0 } // the stand-off game settles this stand, nothing else
      else if (a.stand) {
        a.standLie = lying ? a.standLie + dt : 0
        a.standFace = d.command === 'walk_on' || shoving ? a.standFace + dt : 0
        if (bk > 0) { a.stand = false; a.yieldT = p.ramYieldDur; a.standCool = p.ramYieldDur + p.ramStandWait } // Bark: startled out of his stand, he trots off
        else if (dist > p.ramStandRelease) a.stand = false
        else if (a.standLie >= p.ramStandWait) { a.stand = false; a.standCool = p.ramStandWait }
        else if (a.standFace >= p.ramYieldWait) { a.stand = false; a.yieldT = p.ramYieldDur; a.standCool = p.ramYieldDur + p.ramStandWait }
      } else if (dist < p.ramStandDist && dist > 1e-6 && a.standCool <= 0 && !(a.nips >= p.ramNipsDone) &&
                 (d.vel.x * to.x + d.vel.y * to.y) / dist > p.stallSpeed) { a.stand = true; a.standLie = 0; a.standFace = 0 }
      if (a.yieldT > 0) {                     // yielding: straight away from the dog, whatever he feels
        a.yieldT -= dt
        if (a.protest > 0) a.protest -= dt
        a.stress = Math.max(a.stress, p.trotPressMin)
        return dist > 1e-6 ? { x: 2 * to.x / dist, y: 2 * to.y / dist } : { x: 0, y: 0 } // ×2: enough push to reach the slow trot
      }
    }
    if (a.boltT > 0) {                        // the golden ewe's turn, red: flat out at her herdlet and on through it
      a.boltT -= dt
      if (a.protest > 0) a.protest -= dt
      a.stress = Math.max(a.stress, p.trotPressMin)
      const k = a.boltDur > 0 ? Math.max(0, a.boltT / a.boltDur) : 1 // a quick bolt (the lamb's, black sheep's, yearling's turn) dies away
      return { x: 3 * k * a.turnDir.x, y: 3 * k * a.turnDir.y }
    }
    if (a.nipT > 0) {                         // heel nip: bitten — flat out, straight away from the dog
      a.nipT -= dt
      if (a.protest > 0) a.protest -= dt
      a.stress = Math.max(a.stress, p.trotPressMin)
      return dist > 1e-6 ? { x: 3 * to.x / dist, y: 3 * to.y / dist } : { x: 0, y: 0 }
    }
    if (a.flushT > 0) {                       // flushed out of a pocket: it scrambles out past the dog, by the most open way, until its way off him is clear
      a.flushT -= dt
      if (a.protest > 0) a.protest -= dt
      a.stress = Math.max(a.stress, p.trotPressMin)
      const away = dist > 1e-6 ? { x: to.x / dist, y: to.y / dist } : { x: 0, y: 0 }
      if (dist >= p.R_flee && this.clearAlong(a.pos, away, p.pocketLook) >= 0.75 * p.pocketLook) a.flushT = 0 // out: from here it moves off him as any sheep does
      else {
        a.flushDir = this.wayOut(a.pos, away, a.flushDir)
        return { x: 3 * a.flushDir.x, y: 3 * a.flushDir.y }
      }
    }
    const sp = this.blackPanic ? this.spookOn(a) : null // FO8: spooked by a panicking black sheep
    if ((dist >= reach && !(bk > 0)) || dist < 1e-6) {
      if (a.protest > 0) a.protest -= dt
      a.eyeT = 0
      if (sp) { a.stress = sp.t; if (sp.t > p.panicThreshold) a.panic = true; return { x: sp.x * sp.t, y: sp.y * sp.t } }
      a.stress = 0; a.eyeT = 0; return { x: 0, y: 0 }
    }
    const dir = { x: to.x / dist, y: to.y / dist }            // flee away from dog
    // D4 (POC-v10): an offset down swings the whole directional term — the eye
    // axis is facing + lieSide × downConeOffsetDeg (lieSide is 0 off lie-down).
    const eyeDir = d.facing + d.lieSide * p.downConeOffsetDeg * Math.PI / 180
    const cosT = Math.max(0, dir.x * DMath.cos(eyeDir) + dir.y * DMath.sin(eyeDir))
    // Posture profile (POC-v3 D1, reshaped POC-v9 D3): a lying dog is a WALL,
    // not a pusher — a fierce NARROW beam (lieConeDeg wide, reaching Rb) with
    // faint SHORT ambient flanks (postureRange — darting space, gate relief).
    // (Stand shared this profile until POC-v6 retired it for easy.)
    const block = lying ? p.lieDownBlock : 0
    let T
    if (dist >= reach) T = 0                                  // only a bark reaches out here (bk > 0)
    else if (block > 0) {
      const gp = dist < Rp ? smoothstep(Rp, 0, dist) : 0      // flanks fade out at postureRange
      const gb = smoothstep(Rb, 0, dist)                      // beam fades out at its extended reach
      T = gp * p.ambient * p.lieDownIntensity + gb * DMath.pow(cosT, coneKFromDeg(p.lieConeDeg)) * block
    } else {
      const gA = smoothstep(Rf, 0, dist)                      // ambient floor: 1 at contact → 0 at R_flee
      const gC = smoothstep(Rc, 0, dist)                      // eye cone: 1 at contact → 0 at the (extended) reach
      const kEye = easy ? coneKFromDeg(p.easyConeDeg) : p.coneK // E6: easy's tight cone
      let eye = p.ambient * gA + (1 - p.ambient) * gC * DMath.pow(cosT, kEye) // = g·eye of v6 when Rc = R_flee
      if (standing) eye = p.ambient * gA + (1 - p.ambient) * gC * DMath.pow(cosT, kEye) * p.standPress // Stand: the cone presses harder
      T = eye * d.intensity * (d.impulseFactor || 1)          // E3 from easy scales the drive eye (POC-v6 Q32)
    }
    // Cover: a stand / rock between the dog and this sheep hides it from him —
    // the pressure fades by how deep the sight line cuts into the obstacle.
    if (T > 0 && p.obstacleCover > 0 && this.solids().length) T *= 1 - p.obstacleCover * this.coverBetween(d.pos, a.pos)
    if (a.kind === 'ram') T *= p.ramFleeScale // FO6: he feels less of the dog
    else if (a.kind === 'black') T *= p.blackThreatScale // FO8: she feels more of him
    // EYE FADE-IN (owner 2026-11-20): for a moment after a command change the eye's pressure on a sheep
    // may only RISE at 1 / eyeFadeIn per second from what she felt last tick, so walk on (off an easy or a
    // lie down) and stand come on over about half a second, not in one tick. A fall is never slowed.
    if (d.eyeFade > 0 && p.eyeFadeIn > 0) T = Math.min(T, (a.eyeT || 0) + dt / p.eyeFadeIn)
    a.eyeT = T
    if (bk > 0) T += bk                     // Bark: a sound — no cover, no ram discount
    if (sp) T += sp.t
    a.stress = T
    if (a.stand) return { x: 0, y: 0 }        //   …and standing, yields nothing
    if (d.take === i || (d.these && d.work && d.work.has(a))) { // take this / take these: she is his, and yields to whatever she feels of him: no standing him off, no protest, no panic
      a.protest = 0
      const f = vec2.scale(dir, T)
      const tg = vec2.norm(vec2.sub(p.goal, a.pos))
      a.fleeFwd = Math.max(0, f.x * tg.x + f.y * tg.y)
      return f
    }
    const hold = a.boldness * p.boldnessTheta
    // STANDING HIM OFF (owner 2026-11-20): a sheep inside heelNipReach of a
    // WORKING dog (a drive, a shove, a stand) that feels him close to its limit
    // (the protest band, or mid-protest) and still has not moved for
    // standOffWait is standing him off: it can be heel-nipped. The ram also
    // takes his stand (FO6) if the dog is near enough for it to last — walk-on
    // stops short of ramStandDist, so he never took it on a plain drive.
    if ((driving || standing) && dist <= p.heelNipReach && !a.trot && vec2.len(a.vel) < p.stallSpeed &&
        (a.protest > 0 || (T > 0.6 * hold && T < hold))) {
      a.holdT = heldT + dt
      if (a.holdT >= p.standOffWait) {
        a.defy = true
        if (a.kind === 'ram' && a.standCool <= 0 && !(a.nips >= p.ramNipsDone) && dist < p.ramStandRelease) { a.stand = true; a.standLie = 0; a.standFace = 0; return { x: 0, y: 0 } }
      }
    }

    if (a.protest > 0) {                    // active protest → brief stamp toward dog
      a.protest -= dt
      return vec2.scale(dir, -0.5 * T)
    }
    if (T < hold) {                         // brave enough to ignore → graze
      if (T > 0.6 * hold && this.rng() < p.protestProb * dt) a.protest = p.protestDur
      return { x: 0, y: 0 }
    }
    // POCKETED (owner 2026-11-27): a walk-on (or a shove) is moving this sheep,
    // but it is in a pocket of the trees (pocketed) and has got nowhere for
    // pocketWait: more pressure only packs it in deeper, so it breaks out
    // instead, past the dog and into the field (the flush, above). No draw.
    if (p.pocketWait > 0 && (d.command === 'walk_on' || shoving) && this.solids().length && this.pocketed(a.pos, dir)) {
      if (!a.pocketAt || vec2.dist(a.pos, a.pocketAt) > p.L) { a.pocketAt = { x: a.pos.x, y: a.pos.y }; a.pocketT = 0 }
      a.pocketT += dt
      if (a.pocketT >= p.pocketWait) {
        a.pocketAt = null; a.pocketT = 0
        a.flushT = p.pocketFlushDur
        a.flushDir = this.wayOut(a.pos, dir, null)
        return { x: 3 * a.flushDir.x, y: 3 * a.flushDir.y }
      }
    } else { a.pocketAt = null; a.pocketT = 0 }
    if (T > p.panicThreshold && !d.getIn) a.panic = true // panic sprint → can bolt through a gap (not from his run across the wall on a get in: they give way, they do not panic)
    const f = vec2.scale(dir, T)
    // goal-ward component feeds crush (P6: projected on the live goal
    // direction — the gate can be on any side now, not just +x)
    const tg = vec2.norm(vec2.sub(p.goal, a.pos))
    a.fleeFwd = Math.max(0, f.x * tg.x + f.y * tg.y)
    return f
  }

  integrate(i: any, dt: any) {
    const s = this.sheep[i], p = this.p
    if (s.down) { s.vel = { x: 0, y: 0 }; s.gatePullNext = 0; return } // injured → frozen obstacle

    // Once out the perimeter gate a sheep commits forward and never turns back
    // (P6 — the v1 `through` mechanic in the gate's frame): it fans into the
    // pen apron just outside the fence and settles there, out of the sim.
    if (s.through) {
      s.fwdPush = 0; s.stress = 0; s.gatePullNext = 0
      const g = this.gate
      if (!s.throughDir) {
        const fan = (this.rng() - 0.5) * 0.9   // spread the pen, don't queue on a line
        s.throughDir = vec2.norm({ x: g.nx + g.tx * fan, y: g.ny + g.ty * fan })
      }
      s.vel = vec2.scale(s.throughDir, p.vMax * 0.6)
      s.pos = vec2.add(s.pos, vec2.scale(s.vel, dt))
      const out = (s.pos.x - g.x) * g.nx + (s.pos.y - g.y) * g.ny
      const lim = p.fenceInset - 8             // settle inside the canvas apron
      if (out > lim) {
        s.pos.x -= g.nx * (out - lim); s.pos.y -= g.ny * (out - lim)
        s.vel = { x: 0, y: 0 }
      }
      s.pos.x = Math.max(4, Math.min(p.canvasW - 4, s.pos.x))
      s.pos.y = Math.max(4, Math.min(p.canvasH - 4, s.pos.y))
      if (vec2.len(s.vel) > 2) s.facing = DMath.atan2(s.vel.y, s.vel.x)
      return
    }
    const nbrs = this.neighborsOf(i)   // one query, shared by all forces

    const fSep = this.separation(i, nbrs)
    const fCoh = this.cohesion(i, nbrs)
    const fAli = this.alignment(i, nbrs)
    const fFlee = this.flee(i, dt)
    const fFen = this.fenceForce(s.pos)
    const fObs = this.obstacleForce(i) // round the stands / rocks; .a relaxes cohesion below
    // Commitment funnel (P7 — G1): a WORKED sheep (not idle; the B1/B2
    // hysteresis keeps it alert ~calmDelay after pressure drops, which covers
    // the last body-lengths with no dog) inside gateApproachR with real
    // gateward speed (stallSpeed is the momentum floor) COMMITS: it gains a
    // bias toward/through the mouth that outweighs the posts' repulsion and
    // crowd back-push. Commitment is STICKY until the sheep is through — a
    // per-tick force stalled sheep mid-zone whenever a neighbor bump or the
    // calm timer cut the condition (measured: 6/10 lingered at the threshold
    // after the dog quit a jam). The leash (1.5×R) is the escape hatch: shoved
    // well clear → uncommitted, so the dog can still pull sheep off the mouth
    // and idle grazers are never sucked in (they can't trip it — idle sheep
    // don't commit).
    // Gate attraction (POC-v7 — G2/G3): within gateAttractR of the mouth a
    // sheep is DRAWN to it, whatever the dog is doing; a sheep in close
    // proximity (gateFollowR) to one being drawn is drawn after IT, at
    // gateFollowDecay of its pull — and so on down the line, so the flock
    // files through in a column instead of pressing the posts as a wall.
    // Followers steer at their lead, not the mouth (that is what makes the
    // column); the lead is read from LAST tick's pull (one hop per tick,
    // index-order-free). The draw counts as arousal for the idle machine
    // below — a drawn sheep does not graze its way through the gate.
    let fGate = { x: 0, y: 0 }
    {
      const gt = this.gate
      const gdist = vec2.dist(s.pos, gt)
      // G5 (POC-v13): inside the cone toward the trot leaders the draw reaches
      // further (updateGateCone owns len/ang). Grazing sheep never feel the
      // extra reach — a far-off column must not hoover up bystanders.
      let reach = p.gateAttractR
      const cone = this.gateCone
      if (cone.len > 0 && !s.idle && gdist > 1e-6) {
        const half = p.gateConeDeg / 2 * Math.PI / 180
        const cosT = ((s.pos.x - gt.x) * DMath.cos(cone.ang) + (s.pos.y - gt.y) * DMath.sin(cone.ang)) / gdist
        reach += cone.len * smoothstep(DMath.cos(half), DMath.cos(half * 0.5), cosT)
      }
      let pull = p.gateAttractR > 0 && this.penOpen() && !(this.crossT > 0) ? smoothstep(reach, p.gateAttractR * 0.5, gdist) : 0 // CC4: a shut pen draws nobody
      let lead = -1
      if (pull < 1 && p.gateFollowR > 0 && p.gateFollowDecay > 0) {
        for (const n of nbrs) {
          if (n.d >= p.gateFollowR) break  // sorted → the rest are farther
          const b = this.sheep[n.j]
          if (b.down || b.through) continue
          const hp = b.gatePull * p.gateFollowDecay
          if (hp > pull) { pull = hp; lead = n.j }
        }
      }
      if (pull < 0.02) { pull = 0; lead = -1 }  // the column dies out (~0.6^8) rather than tailing off forever
      s.gatePullNext = pull; s.gateLead = lead
      if (pull > 0) {
        const at = lead >= 0 ? this.sheep[lead].pos : { x: gt.x + gt.nx * 8, y: gt.y + gt.ny * 8 }
        const to = vec2.sub(at, s.pos)
        if (vec2.len(to) > 1e-4) fGate = vec2.scale(vec2.norm(to), pull)
      }
    }
    let fThrough = { x: 0, y: 0 }
    {
      const gt = this.gate
      const gdist = vec2.dist(s.pos, gt)
      if (!this.penOpen() || this.crossT > 0) s.committed = false // (G6: nor while a crossed stream is scattered)
      else if (!s.committed && !s.idle && gdist < p.gateApproachR) {
        const outSpeed = s.vel.x * gt.nx + s.vel.y * gt.ny
        if (outSpeed > p.stallSpeed) s.committed = true
      }
      if (s.committed) {
        if (gdist > p.gateApproachR * 1.5) s.committed = false
        else fThrough = vec2.norm({ x: gt.x + gt.nx * 8 - s.pos.x, y: gt.y + gt.ny * 8 - s.pos.y })
      }
    }
    // goal-ward push from the crowd behind + the dog — spikes when a sheep is
    // jammed against the pile at the gate. Feeds the crush metric. (P6:
    // projected on the live goal direction, not +x.)
    const tGoal = vec2.norm(vec2.sub(p.goal, s.pos))
    s.fwdPush = Math.max(0, (fSep.x + fFlee.x) * tGoal.x + (fSep.y + fFlee.y) * tGoal.y)

    // idle ⇄ alert state machine (POC-v2 B1/B2). Threat dissolves idle
    // instantly; idle only resumes after calmDelay of continuous zero threat
    // (hysteresis — no flicker at the threat boundary), re-deriving the
    // sheep's group from whoever settled nearby.
    // FO5 (POC-v14): a lamb is drawn to its mother — and, once she is penned,
    // to the gate after her. Out of reach of her it is alert, not grazing.
    let fLamb = { x: 0, y: 0 }
    if (s.kind === 'lamb' && this.dog.take !== i && s.mother >= 0 && this.sheep[s.mother] && !this.sheep[s.mother].down) { // (a taken lamb is the dog's: it does not go after her)
      const mum = this.sheep[s.mother], gt = this.gate
      const at = mum.through ? { x: gt.x + gt.nx * 8, y: gt.y + gt.ny * 8 } : mum.pos
      const to = vec2.sub(at, s.pos), dm = vec2.len(to)
      const gap = mum.through ? 0 : p.r_sep
      if (dm > gap + 1e-4) fLamb = vec2.scale(vec2.norm(to), smoothstep(gap, gap + p.idleCohRadius, dm))
    }
    const lambFar = vec2.len(fLamb) > 0.5
    if (s.stress > 0 || s.gatePullNext > 0 || s.trot || s.trotEase > 0 || lambFar || s.stand || s.yieldT > 0 || s.nipT > 0 || s.boltT > 0 || s.offV > 0 || s.flushT > 0) { // threat, the gate's draw (G2), a trot (T2), a lamb after its mother or a standing ram keeps a sheep alert
      s.idle = false
      s.calmT = 0
    } else if (!s.idle) {
      s.calmT += dt
      if (s.calmT >= p.calmDelay) this.enterIdle(i)
    }
    const idle = s.idle

    // Idle drive (POC-v2 A1–A3, B2). Grazers stand still with occasional
    // shuffle-steps — unless CROWDED (more than crowdTolerance strangers within
    // idleCohRadius), in which case they drift away from the local crowd until
    // the neighborhood thins: this is what re-scatters a released blob into
    // loose groups, with no timers to go stale. Wanderers drift; alert sheep
    // keep the original restless wander. The graze force steers toward
    // `grazeTarget` speed (0 = active braking), normalized by vMax.
    let grazeTarget
    if (!idle) {
      s.heading += (this.rng() - 0.5) * 2 * p.wanderTurn * dt
      grazeTarget = p.grazeSpeed
    } else if (s.wanderer) {
      s.heading += (this.rng() - 0.5) * 2 * p.wanderTurn * 0.3 * dt // lazy drift, holds direction
      grazeTarget = p.grazeSpeed
    } else {
      let cx = 0, cy = 0, crowd = 0
      for (const n of nbrs) {
        if (n.d >= p.idleCohRadius) break // sorted → the rest are farther
        const b = this.sheep[n.j]
        if (b.group !== s.group) { cx += b.pos.x; cy += b.pos.y; crowd++ }
      }
      if (crowd > p.crowdTolerance) { // B2: too many strangers → find some space
        s.heading = DMath.atan2(s.pos.y - cy / crowd, s.pos.x - cx / crowd)
        grazeTarget = p.grazeSpeed
      } else {
        s.grazeTimer -= dt
        if (s.grazeTimer <= 0) { // shuffle-step: new direction, brief move, re-settle
          s.heading = this.rng() * Math.PI * 2
          s.stepTime = p.grazeStepLen / Math.max(1, p.grazeSpeed)
          s.grazeTimer = p.grazeStepEvery * (0.5 + this.rng())
        }
        if (s.stepTime > 0) { s.stepTime -= dt; grazeTarget = p.grazeSpeed } else grazeTarget = 0
      }
    }
    const gdir = { x: DMath.cos(s.heading), y: DMath.sin(s.heading) }
    const fGrz = vec2.scale(vec2.sub(vec2.scale(gdir, grazeTarget), s.vel), 1 / p.vMax)

    // A8: soft keep-out around a stood-down dog — idle sheep drift away from it.
    // Not the flee force: no stress, no panic, no speed change; idle motion only.
    let fAvoid = { x: 0, y: 0 }
    if (idle && this.dog.atHeel) {
      const adx = s.pos.x - this.dog.pos.x, ady = s.pos.y - this.dog.pos.y
      const ad = DMath.hypot(adx, ady)
      if (ad < p.dogAvoidRadius && ad > 1e-4) {
        const m = 1 - ad / p.dogAvoidRadius        // 1 at contact → 0 at radius
        fAvoid = { x: (adx / ad) * m, y: (ady / ad) * m }
      }
    }

    // Trot drive (POC-v9 T2): a lead presses on along the locked column
    // heading, a follower files after its lead — steered toward trot pace
    // (trotSpeedMult × vMax), the same steer-to-velocity shape as graze.
    let fTrot = { x: 0, y: 0 }
    if (s.trot) {
      let tdir
      if (s.trotLead >= 0) {
        const tto = vec2.sub(this.sheep[s.trotLead].pos, s.pos)
        tdir = vec2.len(tto) > 1e-4 ? vec2.norm(tto) : { x: 0, y: 0 }
      } else {
        // G5: a lead the gate is drawing re-locks its column heading to where
        // it is actually going, so the line bends into the mouth, not past it
        if (s.gatePullNext > 0 && vec2.len(s.vel) > 2) s.trotHeading = DMath.atan2(s.vel.y, s.vel.x)
        tdir = { x: DMath.cos(s.trotHeading), y: DMath.sin(s.trotHeading) }
      }
      fTrot = vec2.scale(vec2.sub(vec2.scale(tdir, this.trotPace(s)), s.vel), 1 / p.vMax)
    } else if (s.trotEase > 0) {
      // T7 wind-down (POC-v13): out of the trot and unpressured, it walks on
      // along its line while the pace eases from trot to a stand; calmDelay
      // later it grazes. Felt pressure hands it straight back to the flee.
      if (s.stress > 0 || p.trotWindDown <= 0) s.trotEase = 0
      else {
        const u = Math.min(1, s.trotEase / p.trotWindDown)
        const tdir = { x: DMath.cos(s.trotEaseDir), y: DMath.sin(s.trotEaseDir) }
        fTrot = vec2.scale(vec2.sub(vec2.scale(tdir, this.trotPace(s) * u), s.vel), 1 / p.vMax)
        s.trotEase = Math.max(0, s.trotEase - dt)
      }
    }

    // accel = accelScale · (w_sep·F_sep + w_coh·F_coh + w_align·F_align + w_graze·F_graze)
    // All forces share one global scale → tuning stays intuitive.
    // (P3 adds flee, P7 fence — summed here.)
    const own = this.dog.take === i ? 0 : 1 // take this: the taken ewe does not try to rejoin the others (no cohesion, no alignment, no trot with them)
    let accel = { x: 0, y: 0 }
    accel = vec2.add(accel, vec2.scale(fSep, p.w_sep))
    accel = vec2.add(accel, vec2.scale(fCoh, own * p.w_coh * (1 - fObs.a * p.obstacleSplit))) // a sheep working round an obstacle lets go of the group → it parts in two
    accel = vec2.add(accel, vec2.scale(fAli, own * p.w_align))
    accel = vec2.add(accel, vec2.scale(fGrz, p.w_graze))
    accel = vec2.add(accel, vec2.scale(fAvoid, p.w_avoid))
    accel = vec2.add(accel, vec2.scale(fFlee, p.w_flee))
    accel = vec2.add(accel, vec2.scale(fFen, p.w_fence))
    accel = vec2.add(accel, vec2.scale(fObs, p.w_obstacle))
    accel = vec2.add(accel, vec2.scale(fThrough, p.w_through))
    accel = vec2.add(accel, vec2.scale(fGate, p.w_gateAttract))
    accel = vec2.add(accel, vec2.scale(fTrot, own * p.w_trot))
    accel = vec2.add(accel, vec2.scale(fLamb, p.lambFollow))
    accel = vec2.scale(accel, p.accelScale)
    if (s.stand) accel = { x: 0, y: 0 } // FO6: a standing ram is rooted (damping stops him)

    // integrate: v ← clampLen((v + a·dt)·damping, vMax) ; p ← p + v·dt
    // panicking sheep get a higher speed cap so they can bolt; idle sheep are
    // hard-capped low so the unpressured field stays calm (A1).
    // Gaits (POC-v13, owner 2026-11-16): walk ≤ walkSpeed · slow trot · full trot · panic sprint
    let vmax = s.panic ? p.vMax * p.panicMult : Math.min(p.walkSpeed, p.vMax)
    if (s.trot) vmax = Math.max(vmax, this.trotPace(s)) // a trot outruns the walk cap (still below panic)
    if (idle) vmax = Math.min(vmax, p.idleSpeedCap)
    if (s.kind === 'ram') vmax *= p.ramSpeedScale // FO6
    if (s.yieldT > 0) vmax = Math.max(vmax, p.trotSlowSpeed) // …but a yielding ram leaves at the slow trot
    if (s.flushT > 0) vmax = Math.max(vmax, p.trotSlowSpeed) // flushed out of a pocket: it scrambles out at the slow trot
    if (s.offV > 0) vmax = s.offV // sent off by a stand-off: exactly the pace of the burst as it dies away (driveOff)
    if (s.nipT > 0 || (s.boltT > 0 && !(s.boltDur > 0))) vmax = Math.max(vmax, p.vMax) // a nipped sheep runs flat out (ram included), and so does a golden ewe that bolts
    else if (s.boltT > 0) vmax = Math.max(vmax, vmax + (p.vMax - vmax) * Math.min(1, s.boltT / s.boltDur)) // a quick bolt: flat out at first, back to her own pace as it dies away
    s.vel = clampLen(vec2.scale(vec2.add(s.vel, vec2.scale(accel, dt)), p.damping), vmax)
    s.pos = vec2.add(s.pos, vec2.scale(s.vel, dt))
    if (this.solids().length) this.pushOut(s.pos, 2, s.vel) // obstacles (and bulls) are solid

    // hard boundary clamp + zero the outward velocity component — EXCEPT
    // outward through the gate mouth (P6): a sheep carried past the wall line
    // inside the gate span has left the field and is `through`.
    const r = this.playRect(), gt = this.gate
    const alongGate = Math.abs((s.pos.x - gt.x) * gt.tx + (s.pos.y - gt.y) * gt.ty)
    const outGate = (s.pos.x - gt.x) * gt.nx + (s.pos.y - gt.y) * gt.ny
    if (alongGate < p.gateWidth / 2 && outGate > 0 && this.penOpen()) {
      s.through = true
      this.onPenned(s) // POC-v14: the count-up score is paid here
    } else {
      let into = 0 // speed INTO the fence at the moment of contact (SC16 fence slam) — read only, the clamp is unchanged
      if (s.pos.x < r.x0) { into = Math.max(into, -s.vel.x); s.pos.x = r.x0; if (s.vel.x < 0) s.vel.x = 0 }
      if (s.pos.x > r.x1) { into = Math.max(into, s.vel.x); s.pos.x = r.x1; if (s.vel.x > 0) s.vel.x = 0 }
      if (s.pos.y < r.y0) { into = Math.max(into, -s.vel.y); s.pos.y = r.y0; if (s.vel.y < 0) s.vel.y = 0 }
      if (s.pos.y > r.y1) { into = Math.max(into, s.vel.y); s.pos.y = r.y1; if (s.vel.y > 0) s.vel.y = 0 }
      if (into > p.fenceSlamSpeed) this.fenceSlam(s)
    }

    // stable facing: track heading only when actually moving (no flicker at rest)
    if (s.stand) s.facing = DMath.atan2(this.dog.pos.y - s.pos.y, this.dog.pos.x - s.pos.x) // FO6: he faces the dog
    else if (vec2.len(s.vel) > 2) s.facing = DMath.atan2(s.vel.y, s.vel.x)
  }

  // Trot (POC-v9 flock-behavior T1–T3, owner 2026-08-24). T1: a cluster of
  // MORE than trotGroupMin sheep, moving the same way (velocity order
  // parameter ≥ trotAlignMin, mean speed ≥ trotMoveSpeed) under current dog
  // pressure (some member stressed), has a trotTriggerProb per-second chance
  // that its LEAD sheep — the trotLeadCount frontmost along the group heading
  // — break into a trot. T2: flock-mates within trotFollowR of a trotting
  // sheep are pulled in behind IT (one hop per tick, like the G3 gate column)
  // — the flock files after the leads; at trigger time there is a
  // trotBoltProb chance the WHOLE group bolts at once instead. T3: while the
  // dog's pressure is felt the trot holds; once ESCAPED (stress 0) each
  // trotting sheep's per-second chance of dropping back to normal ramps from
  // trotDecayMin to trotDecayMax over trotDecayRamp seconds. All rolls are on
  // the seeded stream; nothing rolls while no group is eligible and nobody
  // trots, so pre-trot runs replay draw for draw.
  // Pace of this sheep's trot (POC-v13): the slow trot unless it is in a
  // whole-group bolt (T2), which runs at the full trot pace.
  trotPace(s: any) {
    const p = this.p, full = p.vMax * p.trotSpeedMult
    return s.trotFast ? full : Math.min(full, Math.max(p.trotSlowSpeed, Math.min(p.walkSpeed, p.vMax)))
  }

  updateTrot(dt: any) {
    const p = this.p
    const roll = (perSec: any) => this.rng() < 1 - DMath.pow(1 - Math.min(1, perSec), dt)
    // housekeeping: penned/injured sheep leave the trot; a follower whose
    // lead dropped out carries on as a lead on its own current heading
    for (const s of this.sheep) {
      if (s.trot && (s.down || s.through)) { s.trot = false; s.trotLead = -1; s.trotFreeT = 0; s.trotT = 0 }
      if (!s.trot && s.trotRest > 0) s.trotRest = Math.max(0, s.trotRest - dt) // T6 rest runs down
    }
    // T5 (POC-v13, owner 2026-11-16): the moment the dog ENDS or REVERSES a
    // live flank sweep — parks, lies down, turns back, goes to walk-on / easy
    // — opens a short window in which the group he is pressing may stream
    // off at a trot, away from him (a recall to heel does not count).
    const dg0 = this.dog
    const fsign = dg0.command === 'come_by' ? 1 : dg0.command === 'away' ? -1 : 0
    const sweep = fsign !== 0 && !dg0.flankParked ? fsign : 0
    if (this.trotDogSweep !== 0 && sweep !== this.trotDogSweep && dg0.command !== 'that_ll_do')
      this.trotTurnT = p.trotTurnWindow
    this.trotDogSweep = sweep
    const turning = this.trotTurnT > 0 && p.trotTurnProb > 0
    // T9 (owner 2026-11-16): the T1 trot DEVELOPS under a drive — only once
    // he has been on walk-on / easy for trotDriveDelay seconds.
    this.trotDriveT = dg0.command === 'walk_on' || dg0.command === 'easy' ? (this.trotDriveT || 0) + dt : 0
    if (this.trotTurnT > 0) this.trotTurnT = Math.max(0, this.trotTurnT - dt)
    for (const s of this.sheep) {
      if (!s.trot || s.trotLead < 0) continue
      if (!this.sheep[s.trotLead].trot) {
        s.trotLead = -1
        s.trotHeading = vec2.len(s.vel) > 2 ? DMath.atan2(s.vel.y, s.vel.x) : s.facing
      }
    }
    const active = []
    for (let i = 0; i < this.sheep.length; i++)
      if (!this.sheep[i].down && !this.sheep[i].through) active.push(i)
    // T1 trigger — over the same union-find clusters scoring uses
    if ((p.trotTriggerProb > 0 || turning) && active.length > p.trotGroupMin) {
      const { labels } = this.clusterLabels(active)
      const groups = new Map() // label → member indices
      for (const i of active) {
        const l = labels.get(i)
        if (!groups.has(l)) groups.set(l, [])
        groups.get(l).push(i)
      }
      for (const members of groups.values()) {
        if (members.length <= p.trotGroupMin) continue          // "over 20" — strictly more
        let vx = 0, vy = 0, sp = 0, cx = 0, cy = 0, fresh = 0, felt = 0, going = false
        for (const i of members) {
          const s = this.sheep[i]
          vx += s.vel.x; vy += s.vel.y; sp += vec2.len(s.vel)
          cx += s.pos.x; cy += s.pos.y
          if (s.stress > 0 && s.stress >= p.trotPressMin) felt++ // really pressed, not the faint fringe of his eye
          if (s.trot) going = true
          if (!(s.trotRest > 0)) fresh++
        }
        // POC-v13 (owner 2026-11-16): the dog must be WORKING this group — a
        // real share of it pressed. One sheep on the edge of his eye used to
        // be enough, and a group across the field could trot off.
        if (going || felt < Math.max(1, Math.ceil(p.trotPressFrac * members.length))) continue // already going / not pressed
        if (fresh * 2 < members.length) continue                // T6: most of them are still resting from the last trot
        const mag = DMath.hypot(vx, vy)
        const flowing = mag / members.length >= p.trotMoveSpeed && sp > 1e-6 && mag / sp >= p.trotAlignMin
        let h
        if (turning) {
          // T5: away from the dog — a bunched, standing group qualifies. If it
          // is already flowing roughly away, split the difference with its line.
          let ax = cx / members.length - dg0.pos.x, ay = cy / members.length - dg0.pos.y
          const al = DMath.hypot(ax, ay)
          if (al < 1e-6) continue
          ax /= al; ay /= al
          if (flowing && vx * ax + vy * ay > 0) { ax += vx / mag; ay += vy / mag }
          if (!roll(p.trotTurnProb)) continue
          h = DMath.atan2(ay, ax)
        } else {
          if (!flowing || p.trotTriggerProb <= 0) continue      // T1: not really moving / not one direction
          if (this.trotDriveT < p.trotDriveDelay) continue      // T9: no sustained walk-on behind them
          if (!roll(p.trotTriggerProb)) continue
          h = DMath.atan2(vy, vx)
        }
        // triggered: the frontmost trotLeadCount along the group heading lead off
        const ux = DMath.cos(h), uy = DMath.sin(h)
        // T9: the leaders are FRONT AND CENTRE — furthest forward along the
        // heading, marked down by how far out to the side of the group they are
        const mx = cx / members.length, my = cy / members.length
        const lead = (i: any) => {
          const dx = this.sheep[i].pos.x - mx, dy = this.sheep[i].pos.y - my
          return dx * ux + dy * uy - Math.abs(dy * ux - dx * uy)
        }
        const byFront = members.filter((i: any) => !(this.sheep[i].trotRest > 0)).sort((i: any, j: any) => lead(j) - lead(i))
        const bolt = this.rng() < p.trotBoltProb                // T2: the whole flock goes at once
        const gid = this.trotSeq = (this.trotSeq || 0) + 1
        for (const i of members) this.sheep[i].trotGroup = gid  // only THESE sheep may file in behind
        const n = bolt ? byFront.length : Math.min(p.trotLeadCount, byFront.length)
        for (let k = 0; k < n; k++) {
          const s = this.sheep[byFront[k]]
          s.trot = true; s.trotLead = -1; s.trotHeading = h; s.trotFreeT = 0; s.trotT = 0; s.trotEase = 0; s.trotFast = bolt
        }
      }
    }
    // T2 spread — a sheep close to a trotting one files in behind IT. Reads a
    // snapshot of who already trots, so recruitment is index-order-free.
    const wasTrot = []
    for (const i of active) if (this.sheep[i].trot) wasTrot.push(i)
    if (wasTrot.length && p.trotFollowR > 0) {
      for (const i of active) {
        const s = this.sheep[i]
        if (s.trot || s.trotRest > 0) continue                  // T6: a rested-out sheep is not re-recruited
        let lead = -1, best = p.trotFollowR
        if (s.idle || !s.trotGroup) continue                    // POC-v13: a grazing sheep is never swept into a trot…
        for (const j of wasTrot) {
          if (this.sheep[j].trotGroup !== s.trotGroup) continue  // …nor one from another group (no chaining across the field)
          const dd = vec2.dist(s.pos, this.sheep[j].pos)
          if (dd < best) { best = dd; lead = j }
        }
        if (lead >= 0) { s.trot = true; s.trotLead = lead; s.trotFreeT = 0; s.trotT = 0; s.trotEase = 0; s.trotFast = this.sheep[lead].trotFast }
      }
    }
    // T4 (owner 2026-08-24): a trotting sheep stays REACTIVE to the dog —
    // when the dog is FELT (stress > 0) and stands IN FRONT of its line
    // (within the trotReverseDeg forward cone of its trot direction), it
    // reverses and trots the other way. A follower cuts loose and leads the
    // turn itself; the rest of the column follows its leads round. After the
    // flip the dog is behind, so there is no flip-flop.
    if (p.trotReverseDeg > 0) {
      const dg = this.dog
      const cosLim = DMath.cos(p.trotReverseDeg / 2 * Math.PI / 180)
      for (const s of this.sheep) {
        if (!s.trot || s.down || s.through || s.stress <= 0) continue
        const h = s.trotLead >= 0
          ? DMath.atan2(this.sheep[s.trotLead].pos.y - s.pos.y, this.sheep[s.trotLead].pos.x - s.pos.x)
          : s.trotHeading
        const dx = dg.pos.x - s.pos.x, dy = dg.pos.y - s.pos.y
        const dd = DMath.hypot(dx, dy)
        if (dd < 1e-6) continue
        if ((dx * DMath.cos(h) + dy * DMath.sin(h)) / dd >= cosLim) {
          s.trotHeading = h + Math.PI
          s.trotLead = -1                      // it leads the turn itself
        }
      }
    }
    // T3 decay. FIRST the fence: a trotting sheep APPROACHING a wall within
    // trotFenceStop (~3 body-lengths) drops the trot outright — 100 %,
    // pressure or not (owner 2026-08-24); it never runs itself into the
    // fence at a trot. The gate mouth is exempt (same aperture as
    // fenceForce) so a column can still trot THROUGH the gate. Then the
    // random decay — only once the dog's pressure is ESCAPED.
    // POC-v13 (owner 2026-11-16) — T6: a trot also has a TIME LIMIT
    // (trotMaxDur), pressure or not, and every drop-out rests (trotRest)
    // before it can trot again. T7: a drop-out that is not at a fence eases
    // down through a walk (trotWindDown) instead of stopping dead.
    const endTrot = (s: any, ease: any) => {
      s.trot = false; s.trotLead = -1; s.trotFreeT = 0; s.trotT = 0
      s.trotRest = p.trotRest
      s.trotEase = ease ? p.trotWindDown : 0
      s.trotEaseDir = vec2.len(s.vel) > 2 ? DMath.atan2(s.vel.y, s.vel.x) : s.facing
    }
    for (const s of this.sheep) {
      if (!s.trot) {
        if (s.trotEase > 0 && p.trotFenceStop > 0 && this.trotAtFence(s)) s.trotEase = 0 // the walk stops at a fence too
        continue
      }
      if (p.trotFenceStop > 0 && this.trotAtFence(s)) { endTrot(s, false); continue }
      s.trotT += dt
      if (p.trotMaxDur > 0 && s.trotT >= p.trotMaxDur) { endTrot(s, true); continue }
      if (s.stress > 0) { s.trotFreeT = 0; continue }
      s.trotFreeT += dt
      const u = p.trotDecayRamp > 0 ? Math.min(1, s.trotFreeT / p.trotDecayRamp) : 1
      if (roll(p.trotDecayMin + (p.trotDecayMax - p.trotDecayMin) * u)) endTrot(s, true)
    }
  }

  // G6 (owner 2026-11-26): the dog CROSSES THE STREAM. Sheep the gate is drawing (G1 committed, G2 / G3 pulled) are
  // on their way out; a dog who gets between them and the mouth, on their line, is in the one place a dog must never
  // be. When he is across the way of crossMin of them or more, the rush busts up: every drawn sheep bolts off him on a
  // line thrown crossScatterDeg either side of straight away (the chaos), for crossBolt seconds dying away, which is
  // back up the field for those he has cut off and on out for the few already past him; every trot towards the gate ends; and for crossShy seconds the gate draws nobody, so they have to be
  // gathered and brought again. "Across her way": he is nearer the mouth than she is, and within crossWidth of the
  // line from her to it. A dog coming to heel on that'll do presses nobody and busts nothing. The draws are on the
  // seeded stream and are made only when it happens, so a run in which he never crosses plays as it did.
  updateCross(dt: any) {
    const p = this.p, d = this.dog, gt = this.gate
    if (this.crossT > 0) { this.crossT = Math.max(0, this.crossT - dt); return }
    if (!(p.crossMin > 0) || !this.penOpen() || this.run.finished || d.command === 'that_ll_do' || d.getIn) return
    const mx = gt.x + gt.nx * 8, my = gt.y + gt.ny * 8 // where the drawn sheep are heading (integrate)
    const dgate = DMath.hypot(d.pos.x - mx, d.pos.y - my)
    const hit = []
    for (const s of this.sheep) {
      if (s.down || s.through || !(s.committed || s.gatePull > 0)) continue
      const wx = mx - s.pos.x, wy = my - s.pos.y, wl = DMath.hypot(wx, wy)
      if (wl < 1e-6 || dgate >= wl) continue             // he is not between her and the mouth
      const along = ((d.pos.x - s.pos.x) * wx + (d.pos.y - s.pos.y) * wy) / wl
      if (along <= 0) continue                           // behind her
      const off = Math.abs((d.pos.x - s.pos.x) * wy - (d.pos.y - s.pos.y) * wx) / wl
      if (off < p.crossWidth) hit.push(s)
    }
    if (hit.length < p.crossMin) return
    this.crossT = p.crossShy
    this.gateCone.len = 0
    const spread = p.crossScatterDeg * Math.PI / 180
    for (const s of this.sheep) {
      if (s.down || s.through) continue
      const drawn = s.committed || s.gatePull > 0
      const gateward = s.vel.x * (gt.x - s.pos.x) + s.vel.y * (gt.y - s.pos.y) > 0
      if (s.trot && (drawn || gateward)) { s.trot = false; s.trotLead = -1; s.trotFreeT = 0; s.trotT = 0; s.trotEase = 0; s.trotRest = p.trotRest }
      if (!drawn) continue
      s.committed = false; s.gatePull = 0; s.gateLead = -1
      const a = DMath.atan2(s.pos.y - d.pos.y, s.pos.x - d.pos.x) + (this.rng() - 0.5) * 2 * spread
      s.turnDir = { x: DMath.cos(a), y: DMath.sin(a) }
      s.boltT = p.crossBolt; s.boltDur = p.crossBolt
    }
    this.run.crossed++
    this.note('cross', 'CROSSED THE FLOCK', d.pos.x, d.pos.y, { n: hit.length })
  }

  // G5 (POC-v13, owner 2026-11-16): while a trotting line's LEADERS are
  // heading gate-ward, the gate's draw area grows a cone along the axis from
  // the mouth toward them (gateConeGrow px/s, up to gateConeMax, never past
  // the leaders); with none it shrinks back at the same rate. integrate()
  // widens the G2 reach inside the cone; the pages draw it.
  updateGateCone(dt: any) {
    const p = this.p, gt = this.gate, c = this.gateCone
    let cx = 0, cy = 0, n = 0
    for (const s of this.sheep) {
      if (!s.trot || s.trotLead >= 0 || s.down || s.through) continue
      if (s.vel.x * (gt.x - s.pos.x) + s.vel.y * (gt.y - s.pos.y) <= 0) continue // heading away from the gate
      cx += s.pos.x; cy += s.pos.y; n++
    }
    const step = p.gateConeGrow * dt
    if (this.crossT > 0) c.len = 0 // G6: the dog crossed the stream, the draw is gone
    else if (n > 0 && step > 0 && p.gateConeMax > 0 && p.gateAttractR > 0) {
      const ax = cx / n - gt.x, ay = cy / n - gt.y
      c.ang = DMath.atan2(ay, ax)
      c.len = Math.min(c.len + step, p.gateConeMax, Math.max(0, DMath.hypot(ax, ay) - p.gateAttractR * 0.5))
    } else c.len = step > 0 ? Math.max(0, c.len - step) : 0
  }

  // T3 (owner 2026-08-24): is this trotting sheep APPROACHING a wall within
  // trotFenceStop? Same wall + gate-aperture geometry as fenceForce; "approaching"
  // = a real velocity component toward that wall (parallel running is fine).
  trotAtFence(s: any) {
    const p = this.p, r = this.playRect(), g = this.gate
    const half = p.gateWidth / 2
    const alongGate = Math.abs((s.pos.x - g.x) * g.tx + (s.pos.y - g.y) * g.ty)
    const walls = [ // (vx, vy) points AT the wall
      { d: s.pos.y - r.y0, vx: 0, vy: -1, gate: g.side === 0 },
      { d: r.x1 - s.pos.x, vx: 1, vy: 0, gate: g.side === 1 },
      { d: r.y1 - s.pos.y, vx: 0, vy: 1, gate: g.side === 2 },
      { d: s.pos.x - r.x0, vx: -1, vy: 0, gate: g.side === 3 },
    ]
    for (const w of walls) {
      if (w.d > p.trotFenceStop) continue
      if (w.gate && alongGate < half) continue           // mouth → trot on through
      if (s.vel.x * w.vx + s.vel.y * w.vy > 1) return true
    }
    return false
  }

  // Crush at the gate mouth: local density × forward pressure. Sustained crush
  // over threshold injures a sheep. Lie-down (low intensity → low flee → low
  // fleeFwd) and a dissipating pile both drop crush, so lie-down relieves it.
  updateCrush(dt: any) {
    const p = this.p, mx = this.gate.x, my = this.gate.y
    let count = 0, sumFwd = 0
    for (const s of this.sheep) {
      if (s.down) continue
      if (DMath.hypot(s.pos.x - mx, s.pos.y - my) < p.crushRadius) {
        count++; sumFwd += s.fwdPush
      }
    }
    const forwardPressure = count > 0 ? sumFwd / count : 0
    this.crush = count * forwardPressure
    if (this.crush > p.crushThreshold) this.crushTime += dt
    else this.crushTime = Math.max(0, this.crushTime - dt * 2) // relief decays fast
    // Injuries disabled for now: crush still reads as gate pressure (indicator +
    // stress stay), but sustained crush no longer downs a sheep.
    // if (this.crushTime >= p.crushSustain) { this.injureAtGate(); this.crushTime = 0 }
  }

  // Down the most-central sheep at the mouth (big welfare hit; becomes an obstacle).
  injureAtGate() {
    const p = this.p, mx = this.gate.x, my = this.gate.y
    let best = -1, bestD = p.crushRadius
    for (let i = 0; i < this.sheep.length; i++) {
      const s = this.sheep[i]; if (s.down) continue
      const d = DMath.hypot(s.pos.x - mx, s.pos.y - my)
      if (d < bestD) { bestD = d; best = i }
    }
    if (best >= 0) {
      const s = this.sheep[best]
      s.down = true; s.vel = { x: 0, y: 0 }; s.stress = 1; s.cond = 0; this.injuries++
      this.strike('injury', s.pos.x, s.pos.y) // SC16: a sheep going down is a strike
    }
  }

  // Cluster a subset of the flock via union-find (link sheep within clusterDist).
  // One cheap O(m²) pass; returns labels (sheep-index → root), cluster sizes, and
  // the main-blob label. `indices` defaults to the whole flock.
  clusterLabels(indices: any) {
    const idx = indices || this.sheep.map((_: any, i: any) => i)
    const m = idx.length, d2 = this.p.clusterDist * this.p.clusterDist
    const parent = Array.from({ length: m }, (_, k) => k)
    const find = (x: any) => { while (parent[x] !== x) { parent[x] = parent[parent[x]!]!; x = parent[x]! } return x }
    for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) {
      const s1 = this.sheep[idx[a]], s2 = this.sheep[idx[b]]
      const dx = s1.pos.x - s2.pos.x, dy = s1.pos.y - s2.pos.y
      if (dx * dx + dy * dy <= d2) { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb }
    }
    const labels = new Map(), sizes = new Map()
    for (let a = 0; a < m; a++) { const r = find(a); labels.set(idx[a], r); sizes.set(r, (sizes.get(r) || 0) + 1) }
    let mainLabel = -1, mainSize = -1
    for (const [k, v] of sizes) if (v > mainSize) { mainSize = v; mainLabel = k }
    return { labels, sizes, mainLabel }
  }

  // Look back ends by itself: the worked group is gone (penned / down / lost),
  // nobody else is left, or one of its sheep is back within clusterDist of the rest.
  pruneWork() {
    const d = this.dog, w = d.work, d2 = this.p.clusterDist * this.p.clusterDist
    if (d.these) { // take these: his until leave these, or all of it is gone
      let n = 0
      for (const s of this.sheep) { if (!w.has(s)) continue; if (s.through || s.down || s.lost) w.delete(s); else n++ }
      if (!n) { d.these = false; d.work = null }
      return
    }
    if (d.take >= 0) { // take this: his until leave it, she is gone, or she is out of his pressure radius
      const s = this.sheep[d.take]
      if (!s || s.through || s.down || s.lost) { d.take = -1; d.work = null }
      else if (!this.interaction && vec2.dist(s.pos, d.pos) > this.p.R_flee) { // she got away: she goes back to a flock, and must be taken again (Take This)
        d.take = -1; d.work = null; d.splitAim = false; d.takeLost++
        this.reworkFlock()
      }
      return
    }
    const mine: any[] = [], rest: any[] = []
    for (const s of this.sheep) {
      if (s.through || s.down || s.lost) { w.delete(s); continue }
      if (w.has(s)) mine.push(s); else rest.push(s)
    }
    let done = !mine.length || !rest.length
    for (let a = 0; a < mine.length && !done; a++) for (const o of rest) {
      const dx = mine[a].pos.x - o.pos.x, dy = mine[a].pos.y - o.pos.y
      if (dx * dx + dy * dy <= d2) { done = true; break }
    }
    if (done) d.work = null
  }

  distToPath(pt: any) {
    let best = Infinity
    for (let i = 0; i < this.idealPath.length - 1; i++)
      best = Math.min(best, distToSeg(pt, this.idealPath[i], this.idealPath[i + 1]))
    return best
  }

  // Per-tick scoring bookkeeping (POC-v14 count-up). Points themselves are
  // paid by events (onPenned / award); this keeps the run clock, the
  // statistics the awards read, the stream window, the drive gates, the wave
  // clock, and notices the end of the run (or of a wave).
  updateScore(dt: any) {
    const p = this.p, run = this.run
    if (run.finished) return
    run.t += dt
    const dev = this.distToPath(this.dog.work ? this.computeGCM(true) : this.gcm) // the line is judged on the whole flock, look back or not
    run.lineDev += Math.min(dev / p.lineNorm, 1) * dt        // line: 0..1/s off-path (a statistic now)
    if (dev <= p.lineOnDist) run.onLine += dt                // SC10 Straight as a Die

    // SC15: the chain lapses when no sheep has crossed for its (tightening) window; SC23: a frenzy runs down
    if (run.comboLive) {
      run.comboT += dt
      if (run.comboT > this.comboWindowNow()) this.endChain(true)
    }
    if (run.frenzyT > 0) run.frenzyT = Math.max(0, run.frenzyT - dt)

    // cohesion is judged over the flock still being worked — exclude penned
    // (succeeded) and down (already penalized) so spanning the gate isn't a "split"
    const active = []
    for (let i = 0; i < this.sheep.length; i++) {
      const s = this.sheep[i]
      if (!s.down && !s.through) active.push(i); else s.stragTime = 0
    }
    if (active.length >= 2) {
      const { labels, sizes, mainLabel } = this.clusterLabels(active)
      let big = 0
      for (const [, v] of sizes) if (v >= p.splitMinSize) big++
      if (big >= 2) run.split += dt                        // cohesion: split
      let stragglers = 0
      for (const i of active) {
        const s = this.sheep[i]
        if (labels.get(i) !== mainLabel) {
          s.stragTime += dt
          if (s.stragTime > p.T_straggle) stragglers++
        } else s.stragTime = 0
      }
      run.strag += (stragglers / active.length) * dt       // cohesion: straggler fraction
    }

    // SC13 / SC14 / SC16: condition, flock value and panic onsets — one pass over the flock.
    // Condition is READ by scoring only; nothing here changes how a sheep moves.
    let sum = 0, cs = 0, val = 0, delta = 0, hit = null
    for (const s of this.sheep) {
      sum += s.stress
      if (s.down) s.cond = 0
      else if (!s.through) {
        s.stressAvg = p.penStressMemory > 0 ? s.stressAvg + (s.stress - s.stressAvg) * Math.min(1, dt / p.penStressMemory) : s.stress
        const c0 = s.cond
        if (s.panic) s.cond -= p.condPanicDrain * dt
        else if (s.trot) s.cond -= p.condTrotDrain * dt
        else if (s.idle) s.cond += p.condRecover * dt
        s.cond = Math.max(Math.min(c0, p.condFloor), Math.min(1, s.cond))
        delta += s.cond - c0
        if (s.trot) run.trotEver = true
        if (s.panic && !s.wasPanic && run.t - s.panicAt >= p.panicRearm && !this.dog.getIn && !this.split) { // (a get in never counts towards a panic strike: not his run, nor while the split it made is live)
          s.panicAt = run.t; run.panics++
          if (p.strikePanics > 0 && run.panics % p.strikePanics === 0) hit = s
        }
        s.wasPanic = s.panic
        val += p.penPerfectPoints * s.cond * this.kindWorth(s)
      }
      cs += s.cond
    }
    const n = this.sheep.length
    run.stress += n ? (sum / n) * dt : 0 // calm: mean-stress integral
    run.value = val
    run.condMean = n ? cs / n : 1
    if (run.condMean < run.condMin) run.condMin = run.condMean
    run.draining = delta < -1e-9
    if (hit) { this.strike('panic', hit.pos.x, hit.pos.y); if (run.finished) return }

    if (this.driveGates.length) this.updateDriveGates()    // FO2 / FO7

    // The pen is full when every sheep still on its feet is in it: an injured
    // (down) sheep — or one lost to the assault (SC11) — never scores, and no
    // longer holds the run open.
    let penned = 0, down = 0
    for (const s of this.sheep) { if (s.through) penned++; else if (s.down) down++ }
    const full = n > 0 && penned >= n - down
    const tk = this.targetKind()
    if (tk) { // a target game is over when every one of its kind still on its feet is penned (the rest stay out, if the player can keep them out)
      let got = 0, left = 0
      for (const s of this.sheep) if (s.kind === tk) { if (s.through) got++; else if (!s.down && !s.lost) left++ }
      if (got > 0 && left === 0) { run.won = true; this.finish(penned); return }
    }
    if (p.mode === 'waves') {                              // RM5 / RM6
      if (full) {
        if (penned > 0) this.payWave()
        this.nextWave()
      }
      run.clock -= dt
      if (run.clock <= 0) { run.clock = 0; this.finishRun() }
      return
    }
    if (full) { run.won = penned > 0; this.finish(penned) }
  }

  // RM5 + SC18 (owner-default Q98): a wave's pen has filled — its own play points take the end multipliers.
  payWave() {
    const p = this.p, run = this.run, g = this.gate
    let m = p.multFullFlock
    if (run.strikes === run.waveStrikes) m *= p.multClean
    if (run.tiers.rushed === run.waveRushed) m *= p.multAllCalm
    this.award('mult', (this.points - run.wavePoints) * (m - 1), g.x, g.y, 'WAVE ×' + (+m.toFixed(2)))
  }

  // THE GATE FRIENDS (owner 2026-11-21, sim/friends.ts): while the dog has a sheep taken, the one whose kind it is
  // stands at the gate across from the shepherd. Her id, or '' when nobody is there. The view draws her.
  friend() {
    const d = this.dog, s = d.take >= 0 ? this.sheep[d.take] : null
    const fr = s ? friendFor(s.kind) : null
    return fr ? fr.id : ''
  }

  // The kind a target game is after (sim `targetKind`), or '' in every other game.
  targetKind() { const k = this.p.targetKind; return k && k !== 'none' && this.p.mode !== 'waves' ? k : '' }

  // The player (or a bust, or the wave clock) ends the run without a full pen.
  finishRun() {
    if (this.run.finished) return
    let penned = 0
    for (const s of this.sheep) if (s.through) penned++
    this.finish(penned)
  }

  // The run is over — won (run.won set by the caller) or not. Close the chain
  // (its PERFECT FILE must be paid before anything multiplies), settle awards
  // and side objectives, then pay the end multipliers (SC18–SC20, SC22) and,
  // on a win, the small time bonus (SC17).
  finish(penned: any) {
    const p = this.p, run = this.run, g = this.gate
    if (run.finished) return
    const oneGo = run.won && penned >= 2 && run.chains === 1 && run.breaks === 0 && run.comboLive && run.chain.n === penned
    this.endChain(false)
    run.finished = true
    if (p.mode === 'waves') { run.playPoints = this.points; return }
    if (run.won) {
      const give = (name: any) => {
        const a = AWARDS.find((x: any) => x.name === name)
        const mult = a!.rarity === 'legendary' ? p.multAwardLegendary : a!.rarity === 'rare' ? p.multAwardRare : p.multAwardCommon
        run.awards.push(name); run.awardList.push({ name, rarity: a!.rarity, mult })
      }
      const par = this.par(), allow = this.quietAllowance()
      if (run.commands <= allow) give('Quiet Hand')
      if (run.t > 0 && run.onLine / run.t >= p.lineAwardShare) give('Straight as a Die')
      if (Math.abs(par - run.t) <= p.photoFinishSecs) give('Photo Finish')
      if (this.driveGates.length > 0 && this.driveGates.every((d: any) => d.done)) give('Gatekeeper')
      if (run.tiers.rushed === 0 && run.strikes === 0) give('Not a Hair Out of Place')
      if (run.lieDowns === 0) give('Never Sat')
      if (run.fullFlanks === 0) give('Steady Away')
      if (run.condMin >= p.fullPurseShare) give('Full Purse')
      if (run.tiers.perfect === penned) give('Sunday Stroll')
      if (!run.trotEver && run.panics === 0) give('Nobody Ran')
      if (run.commands <= allow / 2) give('Not a Word Wasted')
      if (oneGo) { this.jackpot('onego'); this.note('onego', 'ONE GO — the whole flock in one chain', g.x, g.y) }
    }
    for (const o of this.sideObjectives.slice())
      if (o.state === 'open') this.setObjective(o.id, run.won && SIDE_OBJECTIVES_AT_WIN.has(o.id) ? 'met' : 'lost')
    run.playPoints = this.points
    run.endMults = this.endMultipliers(penned, oneGo)
    run.endMult = run.endMults.reduce((m: any, e: any) => m * e.mult, 1)
    this.award('mult', run.playPoints * (run.endMult - 1), g.x, g.y, 'RUN ×' + (+run.endMult.toFixed(2)))
    if (run.won) {
      const under = Math.floor(Math.max(0, this.par() - run.t))
      this.award('time', under * p.parPointsPerSec, g.x, g.y, 'UNDER PAR +' + Math.round(under * p.parPointsPerSec))
    }
  }

  // SC18–SC20, SC22, FO11: the multipliers a finished run has earned, each its own card line.
  endMultipliers(penned: any, oneGo: any) {
    const p = this.p, run = this.run, n = this.sheep.length, list: any[] = []
    const add = (key: any, label: any, mult: any) => { if (mult > 0 && Math.abs(mult - 1) > 1e-9) list.push({ key, label, mult }) }
    if (run.won) add('flock', this.targetKind() ? 'Every one of them out' : 'Full flock', p.multFullFlock)
    else if (penned > 0 && n > 0) add('flock', `Part of the flock (${penned}/${n})`, 1 + (p.multFullFlock - 1) * penned / n) // SC20
    if (run.won && run.strikes === 0) add('clean', 'Clean run', p.multClean)
    if (penned > 0 && run.tiers.rushed === 0 && (run.won || penned >= n / 2)) add('calm', 'All calm', p.multAllCalm)
    if (run.won) {
      if (oneGo) add('onego', 'One go', p.multOneGo)
      for (const a of run.awardList) add('award', a.name, a.mult)
      for (const o of this.sideObjectives) if (o.state === 'met') add('objective', o.label, p.multSideObjective)
    }
    return list
  }

  // VH7 / VH8 (owner Q104): the REFERENCE run this course is measured against —
  // every sheep penned CALM at full condition in one chain, flock full, no
  // strikes; no jackpots, drive gates, awards or side objectives. Closed form.
  referenceScore() {
    const p = this.p, n = this.sheep.length
    if (p.mode === 'waves' || n === 0) return 0
    const tk = this.targetKind()
    if (tk) { // a target game's textbook run pens its kind and nothing else
      let m = 0, w = 0
      for (const s of this.sheep) if (s.kind === tk) { m++; w += this.kindWorth(s) }
      return m ? Math.round(p.penCalmPoints * (w / m) * (m * (m + 1) / 2) * p.multFullFlock * p.multClean * p.multAllCalm) : 0
    }
    let k = 0
    for (const s of this.sheep) k += this.kindWorth(s)
    const G = this.compPath ? this.driveGates.length : 0 // CC: the required gates are part of a textbook run — their points, and their multiplier on every crossing
    return Math.round((p.penCalmPoints * (k / n) * (n * (n + 1) / 2 + n * G * p.driveGateMult) + n * G * p.driveGatePoints) * p.multFullFlock * p.multClean * p.multAllCalm)
  }

  // The run's score: its points, and nothing at all on a bust (owner 2026-11-26). `points` keeps what was earned, for the card's lines.
  total() { return this.run.bust ? 0 : this.points }

  // VH7: the named rank for the run so far, from its score: a bust scores nothing, so it has the lowest. null where there is no reference (waves).
  rank() {
    const p = this.p, run = this.run
    if (!(run.reference > 0)) return null
    const pct = this.total() / run.reference, thr = [0].concat(RANK_KEYS.map((k: any) => p[k]))
    let i = 0
    for (let j = 1; j < thr.length; j++) if (pct >= thr[j]!) i = j
    const next = !run.bust && i + 1 < thr.length ? { name: RANKS[i + 1], points: Math.max(0, Math.ceil(thr[i + 1]! * run.reference - this.points)) } : null
    return { index: i, name: RANKS[i], percent: pct, next }
  }

  grade(v: any) {
    const p = this.p, L = ['A', 'B', 'C', 'D', 'E']
    for (let i = 0; i < L.length; i++) if (v >= p.gradeA - p.gradeStep * i) return L[i]
    return 'F'
  }

  // VH9: four category values in 0–1 with their letter grades.
  categories() {
    const p = this.p, run = this.run, n = this.sheep.length, c = run.crossings
    const tier = c ? (run.tiers.perfect + p.gradeCalmCredit * run.tiers.calm) / c : 0
    const calm = c ? (tier + run.condMin) / 2 : run.condMin * 0.5
    const flow = n ? Math.min(1, run.longest / n) : 0
    const cmd = run.commands > 0 ? Math.min(1, this.quietAllowance() / run.commands) : 1
    const control = (cmd + (run.t > 0 ? run.onLine / run.t : 0)) / 2
    const safety = Math.max(0, 1 - (p.strikeMax > 0 ? run.strikes / p.strikeMax : 0) - p.safetyPanicCost * run.panics)
    const out: Record<string, any> = {}
    for (const [k, v] of [['calm', calm], ['flow', flow], ['control', control], ['safety', safety]]) out[k!] = { value: v, grade: this.grade(v) }
    return out
  }

  // The score read-out (pure). `lines` sum to `total`.
  score() {
    const p = this.p, run = this.run, t = this.tally, waves = p.mode === 'waves'
    let penned = 0
    for (const s of this.sheep) if (s.through) penned++
    const par = this.par(), T = run.tiers
    const L = (key: any, label: any) => ({ key, label, points: t[key] || 0 })
    const lines = [
      L('pen', `Sheep out (${T.perfect} perfect · ${T.calm} calm · ${T.rushed} rushed)`),
      L('special', 'Special sheep'),
      L('stream', `Chain (best ×${run.comboBest})`),
      L('frenzy', 'Frenzy'),
      L('gate', 'Drive gates'),
      L('wolf', 'Wolves routed'),
      L('standoff', 'Stand-offs'),
      L('stray', 'Sheep out that were not wanted'),
      L('file', 'Perfect file'),
      L('finisher', 'Last sheep'),
      L('mult', waves ? `Wave multipliers (${run.wave} wave${run.wave === 1 ? '' : 's'})` : `Run multiplier ×${+run.endMult.toFixed(2)}`),
      L('time', `Time bonus (${Math.floor(Math.max(0, par - run.t))}s under par)`),
    ].filter((l) => l.points > 0 || l.key === 'pen' || ((l.key === 'standoff' || l.key === 'stray') && l.points < 0))
    const rank = this.rank(), win = run.comboLive ? this.comboWindowNow() : 0
    return {
      total: this.total(), lines, awards: run.awards.slice(), awardList: run.awardList.slice(),
      penned, calmPenned: run.calmPenned, tiers: { rushed: T.rushed, calm: T.calm, perfect: T.perfect },
      combo: run.comboLive ? run.combo : 1, comboLive: run.comboLive, comboBest: run.comboBest, longest: run.longest,
      mult: (run.comboLive ? run.combo : 1) + run.gateMult, gateMult: run.gateMult,
      comboT: run.comboT, comboWindowNow: win, windowLeft: run.comboLive && win > 0 ? Math.max(0, 1 - run.comboT / win) : 0,
      frenzyT: run.frenzyT, strikes: run.strikes, strikeMax: Math.round(p.strikeMax), panics: run.panics, bust: run.bust,
      flockValue: run.value, valueStart: run.valueStart, condMean: run.condMean, condMin: run.condMin, draining: run.draining,
      playPoints: run.playPoints, endMults: run.endMults.slice(), endMult: run.endMult, jackpots: run.jackpots.slice(),
      objectives: this.sideObjectives.map((o: any) => ({ id: o.id, label: o.label, hint: o.hint, state: o.state })), specials: run.specials.slice(),
      reference: run.reference, percent: rank ? rank.percent : null, rank, categories: this.categories(),
      par, parLeft: par - run.t, mode: p.mode, wave: run.wave, clock: run.clock,
      won: run.won, finished: run.finished,
      raw: { t: run.t, lineDev: run.lineDev, onLine: run.onLine, strag: run.strag, split: run.split, stress: run.stress, injuries: this.injuries, commands: run.commands, crossings: run.crossings, slams: run.slams },
    }
  }

  step(dt: any) {
    if (this.choosing()) { this.split.hold -= dt; return } // get in: the field holds still while the player chooses a side
    if (this.dog.work) this.pruneWork() // look back: the group he was sent for may have rejoined the rest
    this.gcm = this.computeGCM()       // flock centroid → dog steering
    this.computeHull()                 // herd perimeter (same set) → flank track (C8)
    if (this.compPath) this.updateAim() // CC6: the dog's current objective (next gate / pen)
    if (this.bulls.length) this.stepBulls(dt) // B4: the bulls wander on their own, before anyone reacts to them
    this.updateGetIn(dt)               // get in: his run across the wall, and how long the split it made stays on offer
    this.updateStandoff(dt)            // the dog's interaction radius: a special sheep inside it, the stand-off game (a ram standing him off) → stepDog holds him, flee keeps the ram rooted
    this.stepDog(dt)                   // dog moves first → sheep react to it
    this.updateCross(dt)               // G6: the dog across the stream at the gate busts it up → updateTrot, updateGateCone and integrate read it
    this.updateTrot(dt)                // T1–T7 trot state (POC-v9, v13) → integrate reads it
    this.updateGateCone(dt)            // G5 gate cone (POC-v13) → integrate + overlays read it
    for (let i = 0; i < this.sheep.length; i++) this.integrate(i, dt)
    for (const s of this.sheep) s.gatePull = s.gatePullNext // G3 column reads last tick's pull
    this.blackPanic = null             // FO8: a panicking black sheep spooks her neighbours NEXT tick
    for (const s of this.sheep) if (s.kind === 'black' && s.panic && !s.through && !s.down) { this.blackPanic = { x: s.pos.x, y: s.pos.y }; break }
    this.updateCrush(dt)               // gate crush → injury
    this.updateScore(dt)               // count-up scoring bookkeeping (POC-v14)
    this.ticks++
  }
}
