// Ported from web/sheep/lib/sheep-sim.js (§0 PARAMS: schema, params, levers, vocabulary) (the prototype, a classic script) to an ES module.
// Behaviour is byte-for-byte the prototype's: only `export`, imports and type annotations were added.
import { SHEEP_DEFAULTS } from './defaults';
// ============================================================================
// lib/sheep-sim.js — the herding game's PHYSICS: §0 PARAMS + §1 SIM.
//   Shared by every page (2d.html, 3d.html, 3d-assault.html). DOM-free: no
//   document / window / canvas / lil-gui — it also loads in plain node.
//   A classic script, not an ES module (a local module can't be imported from
//   file://): its top-level names — SETTINGS, params, LEVERS, FlockSim, vec2,
//   makePRNG … — are globals the page's own scripts use directly.
//   Load order: sheep-defaults.json.js → lib/sheep-sim.js → lib/sheep-gui.js.
// ============================================================================
// ============================================================================
// §0 PARAMS — the single `params` object (SALVAGE ARTIFACT — ports as data)
//   All tunables live here and are bound to lil-gui as phases introduce them.
// ============================================================================
// The SETTINGS schema (POC-v2): single source of truth for every tunable.
// `params` defaults and every lil-gui folder/controller are GENERATED from it.
// §1 SIM still receives only the resolved plain `params` object — the schema
// itself is dev tooling and does not port to Godot.
// Entry fields: key category label type default [min max step] unit description
//   exposed (has a slider?) · export (in the P7 JSON? default true) · onChange (HOOKS name)
//   type 'enum' (POC-v5): `options` = list of strings, `default` one of them — a dropdown; a JSON string in the defaults file
export const SETTINGS: any[] = [
  // Stage
  { key: 'canvasW', category: 'Stage', label: 'canvas width', type: 'int', default: 1120, min: 600, max: 1600, step: 10, unit: 'px', description: 'Field width. Exposed since POC-v5 (Q14) so Pasture · Scale can exist; changing it resizes the canvas and respawns the course.', exposed: true, onChange: 'respawn' },
  { key: 'canvasH', category: 'Stage', label: 'canvas height', type: 'int', default: 720, min: 400, max: 1000, step: 10, unit: 'px', description: 'Field height. Exposed since POC-v5 (Q14); changing it resizes the canvas and respawns the course.', exposed: true, onChange: 'respawn' },
  { key: 'fenceInset', category: 'Stage', label: 'fence inset', type: 'int', default: 56, min: 20, max: 80, step: 1, unit: 'px', description: 'Play-area border margin inside the canvas — also the pen apron outside the perimeter gate (widened 20→56 in POC-v3 P6 so penned sheep have somewhere to stand).', exposed: true, onChange: 'respawn' },
  { key: 'L', category: 'Stage', label: 'body length', type: 'int', default: 12, unit: 'px', description: 'One sheep body-length; the unit most radii derive from.', exposed: false },

  // Sheep
  { key: 'sheepCount', category: 'Sheep', label: 'herd size', type: 'int', default: 80, min: 1, max: 150, step: 1, unit: '—', description: 'Number of sheep; changing it respawns the herd.', exposed: true, onChange: 'respawn' },
  { key: 'vMax', category: 'Sheep', label: 'max speed', type: 'float', default: 90, min: 20, max: 240, step: 5, unit: 'px/s', description: 'Top sheep speed.', exposed: true },
  { key: 'walkSpeed', category: 'Sheep', label: 'walk speed', type: 'float', default: 60, min: 20, max: 240, step: 5, unit: 'px/s', description: 'Top speed of an alert sheep that is neither trotting nor panicking — the WALK (owner 2026-11-16: 60). Never above `max speed`, which stays the base for the trot and panic paces. The dog\'s walk-on and easy speeds are fractions of this, so he still walks at sheep pace.', exposed: true },
  { key: 'grazeSpeed', category: 'Sheep', label: 'graze speed', type: 'float', default: 15, min: 0, max: 60, step: 1, unit: 'px/s', description: 'Gentle wander cruising speed when undisturbed.', exposed: true },
  { key: 'damping', category: 'Sheep', label: 'damping', type: 'float', default: 0.9, min: 0.5, max: 0.99, step: 0.01, unit: '—', description: 'Velocity retained per tick (drag).', exposed: true },
  { key: 'wanderTurn', category: 'Sheep', label: 'wander turn rate', type: 'float', default: 1.5, min: 0, max: 4, step: 0.1, unit: 'rad/s', description: 'How fast graze heading random-walks.', exposed: false },

  // Idle (POC-v2 flock-behavior: the unpressured field — rules A1–A6)
  { key: 'clusterSizeMin', category: 'Idle', label: 'group size min', type: 'int', default: 1, min: 1, max: 8, step: 1, unit: '—', description: 'Smallest spawn group — FIXED at 1 since POC-v3 P8 (H1: singleton sheep are legal idle groups). Kept as documentation.', exposed: false },
  { key: 'clusterSizeMax', category: 'Idle', label: 'max group size', type: 'int', default: 10, min: 1, max: 20, step: 1, unit: '—', description: 'The H1 slider: at-rest group sizes draw uniformly from 1 to this. Changing it respawns the herd.', exposed: true, onChange: 'respawn' },
  { key: 'clusterSpread', category: 'Idle', label: 'group spread', type: 'float', default: 24, min: 6, max: 60, step: 1, unit: 'px', description: 'Jitter of members around their group seed (~2 body-lengths).', exposed: true, onChange: 'respawn' },
  { key: 'clusterMinGap', category: 'Idle', label: 'group min gap', type: 'float', default: 120, min: 40, max: 300, step: 5, unit: 'px', description: 'Minimum distance between spawn-group seeds (best-effort).', exposed: true, onChange: 'respawn' },
  { key: 'wandererFrac', category: 'Idle', label: 'wanderer fraction', type: 'float', default: 0.12, min: 0, max: 0.5, step: 0.01, unit: '—', description: 'Share of sheep that slowly drift instead of grazing in place.', exposed: true, onChange: 'respawn' },
  { key: 'idleSpeedCap', category: 'Idle', label: 'idle speed cap', type: 'float', default: 25, min: 0, max: 90, step: 1, unit: 'px/s', description: 'Hard speed limit on unpressured sheep — keeps the idle field calm.', exposed: true },
  { key: 'grazeStepEvery', category: 'Idle', label: 'graze step every', type: 'float', default: 4, min: 0.5, max: 12, step: 0.5, unit: 's', description: 'Mean time between a grazing sheep\'s shuffle-steps.', exposed: true },
  { key: 'grazeStepLen', category: 'Idle', label: 'graze step length', type: 'float', default: 12, min: 0, max: 48, step: 1, unit: 'px', description: 'How far one shuffle-step carries (~1 body-length).', exposed: true },
  { key: 'idleCohRadius', category: 'Idle', label: 'idle cohesion radius', type: 'float', default: 60, min: 20, max: 160, step: 5, unit: 'px', description: 'Group-membership range: used to re-derive idle groups after pressure (idle cohesion itself is same-group only).', exposed: true },
  { key: 'dogAvoidRadius', category: 'Idle', label: 'dog avoid radius', type: 'float', default: 45, min: 0, max: 120, step: 5, unit: 'px', description: 'Idle sheep drift away from a stood-down dog inside this range — a soft keep-out, not flight (A8).', exposed: true },
  { key: 'w_avoid', category: 'Idle', label: 'dog avoid weight', type: 'float', default: 0.4, min: 0, max: 2, step: 0.05, unit: '—', description: 'Strength of the idle keep-out drift around a stood-down dog.', exposed: true },
  { key: 'calmDelay', category: 'Idle', label: 'calm delay', type: 'float', default: 3, min: 0, max: 20, step: 0.5, unit: 's', description: 'Continuous zero-threat time before an alert sheep settles back to idle (B1/B2 hysteresis).', exposed: true },
  { key: 'crowdTolerance', category: 'Idle', label: 'crowd tolerance', type: 'int', default: 2, min: 0, max: 10, step: 1, unit: '—', description: 'Idle sheep drift off when more than this many strangers stand within the idle cohesion radius — paces the B2 re-scatter.', exposed: true },

  // Boids
  { key: 'r_sep', category: 'Boids', label: 'separation radius', type: 'float', default: 18, min: 4, max: 60, step: 1, unit: 'px', description: 'Distance below which sheep push apart.', exposed: true },
  { key: 'minSep', category: 'Boids', label: 'min-separation clamp', type: 'float', default: 4, min: 1, max: 20, step: 1, unit: 'px', description: 'Floor on separation distance so the (inverse-linear) close-range repulsion cannot explode.', exposed: true },
  { key: 'cohN', category: 'Boids', label: 'cohesion neighbors', type: 'int', default: 10, min: 1, max: 20, step: 1, unit: '—', description: 'How many nearest neighbors define the local center (topological).', exposed: true },
  { key: 'cohScale', category: 'Boids', label: 'cohesion scale', type: 'float', default: 100, min: 10, max: 160, step: 5, unit: 'px', description: 'Spring range easing a sheep toward its local center of mass.', exposed: true },
  { key: 'r_align', category: 'Boids', label: 'alignment radius', type: 'float', default: 36, min: 6, max: 120, step: 1, unit: 'px', description: 'Range over which sheep match heading.', exposed: true },
  { key: 'w_sep', category: 'Boids', label: 'separation weight', type: 'float', default: 1.5, min: 0, max: 4, step: 0.1, unit: '—', description: 'Strength of the push-apart force.', exposed: true },
  { key: 'w_coh', category: 'Boids', label: 'cohesion weight', type: 'float', default: 1.0, min: 0, max: 4, step: 0.1, unit: '—', description: 'Strength of the pull-together force.', exposed: true },
  { key: 'w_align', category: 'Boids', label: 'alignment weight', type: 'float', default: 0.3, min: 0, max: 2, step: 0.05, unit: '—', description: 'Strength of heading-matching (weak — sheep are not starlings).', exposed: true },
  { key: 'w_graze', category: 'Boids', label: 'graze weight', type: 'float', default: 0.3, min: 0, max: 2, step: 0.05, unit: '—', description: 'Strength of the idle wander force.', exposed: true },
  { key: 'accelScale', category: 'Boids', label: 'accel scale', type: 'float', default: 250, min: 0, max: 800, step: 10, unit: 'px/s²', description: 'Global responsiveness: accel per unit steering force.', exposed: true },

  // Flee / Eye
  { key: 'dogVMax', category: 'Flee / Eye', label: 'dog max speed', type: 'float', default: 110, min: 40, max: 300, step: 5, unit: 'px/s', description: 'Top dog speed (≈1.2× sheep — lowered from 135 and exposed, POC-v3 P5/Q8).', exposed: true },
  { key: 'R_flee', category: 'Flee / Eye', label: 'flee radius', type: 'float', default: 120, min: 40, max: 300, step: 5, unit: 'px', description: 'Distance within which the dog scares sheep.', exposed: true },
  { key: 'w_flee', category: 'Flee / Eye', label: 'flee weight', type: 'float', default: 2.0, min: 0, max: 5, step: 0.1, unit: '—', description: 'Strength of the run-from-dog force.', exposed: true },
  { key: 'ambient', category: 'Flee / Eye', label: 'eye ambient floor', type: 'float', default: 0.2, min: 0, max: 1, step: 0.05, unit: '—', description: '1 = pure radius threat, 0 = pure gaze-cone threat.', exposed: true },
  { key: 'coneK', category: 'Flee / Eye', label: 'eye cone tightness', type: 'float', default: 2, min: 0.5, max: 8, step: 0.5, unit: '—', description: 'How focused the dog\'s "eye" cone is (cos^k).', exposed: true },
  { key: 'driveConeExt', category: 'Flee / Eye', label: 'drive cone extension', type: 'float', default: 0.5, min: 0, max: 1.5, step: 0.05, unit: '× R_flee', description: 'Walk-on pushes the EYE CONE (the directional term) out by this extra fraction of R_flee — 0.5 = 50 % further (owner 2026-08-22, POC-v7 E5). Easy got its own `easy cone extension` in POC-v9 (E6). The ambient floor keeps R_flee; 0 = the v6 eye.', exposed: true },

  // Dog
  { key: 'R_orbit', category: 'Dog', label: 'orbit radius', type: 'float', default: 160, min: 60, max: 300, step: 5, unit: 'px', description: 'SUPERSEDED (POC-v3 P0: flanking replaced the fixed orbit). Kept for reference.', exposed: false },
  { key: 'omega', category: 'Dog', label: 'orbit speed', type: 'float', default: 1.2, min: 0.2, max: 3, step: 0.1, unit: 'rad/s', description: 'SUPERSEDED (POC-v3 P0: flanking replaced the fixed orbit). Kept for reference.', exposed: false },
  { key: 'flankStandoff', category: 'Dog', label: 'flank standoff', type: 'float', default: 140, min: 60, max: 300, step: 5, unit: 'px', description: 'SUPERSEDED (owner touch-up 2026-08-22: the flanking dog tracks the herd perimeter line itself — `perimeter margin` — not a wide offset of it; the fence-seek reach it also set is `fence seek reach` now). Kept for reference.', exposed: false },
  { key: 'perimeterMargin', category: 'Dog', label: 'perimeter margin', type: 'float', default: 56, min: 12, max: 96, step: 2, unit: 'px', description: 'How far the HERD PERIMETER LINE sits outside the outermost sheep (the convex hull offset by this; shipped at 36 px = 3 sheep-lengths; 44 since the owner note of 2026-11-16 "back the dog off a few pixels"; 56 since 2026-11-18, same note again — measured: 50 changed nothing, 56 halved panics on easy runs). It is both the dotted outline drawn round the flock and the line the flanking dog tracks (C8 — owner 2026-08-22: "track along the current herd boundary"). Was the Debug-only `outline margin` until then.', exposed: true },
  { key: 'fenceSeekReach', category: 'Dog', label: 'fence seek reach', type: 'float', default: 72, min: 20, max: 300, step: 4, unit: 'px', description: 'Within this distance of a field boundary the flank point is pulled toward it so the dog slots between sheep and fence (C2). Was hard-wired to 2 × flank standoff (= 280) until the 2026-08-22 touch-up; now 2 × perimeter margin — at 280 the pull dragged the point off the boundary line (measured 72 px median at seed 1337).', exposed: true },
  { key: 'flankConeDeg', category: 'Dog', label: 'flank eye angle', type: 'float', default: 45, min: 20, max: 70, step: 1, unit: '—', description: 'Degrees the flanking dog\'s eye is held off his line of travel, toward the flock (C3).', exposed: true },
  { key: 'flankAdvance', category: 'Dog', label: 'flank advance rate', type: 'float', default: 1.0, min: 0.2, max: 3, step: 0.1, unit: 'rad/s', description: 'How fast the flank point works around the flock edge.', exposed: true },
  { key: 'fenceSeekBias', category: 'Dog', label: 'fence seek bias', type: 'float', default: 0.6, min: 0, max: 1, step: 0.05, unit: '—', description: 'How strongly the flank path hugs a nearby field boundary — the dog slots between sheep and fence (C2).', exposed: true },
  { key: 'fenceSeekRamp', category: 'Dog', label: 'fence seek ramp', type: 'float', default: 0.5, min: 0, max: 1, step: 0.05, unit: '—', description: 'Fraction of `fence seek reach` over which the pull fades in, so the flank target does not jump as the point crosses the reach (POC-v6 touch-up). 0 = hard step (v3–v6.0 behavior).', exposed: true },
  { key: 'parkFade', category: 'Dog', label: 'park fade', type: 'float', default: 0.5, min: 0, max: 2, step: 0.05, unit: 's', description: 'Once the flank point parks on the gate line (C8) its fence-seek pull fades out over this long instead of dropping in one tick — the dog settles onto the line rather than twitching to it (POC-v6 touch-up, Q37). 0 = instant.', exposed: true },
  { key: 'flankHandoffDeg', category: 'Dog', label: 'flank handoff angle', type: 'float', default: 30, min: 10, max: 90, step: 1, unit: '—', description: 'How far PAST the gate line (the gate\'s tangent to the herd perimeter on the flank\'s exit side — owner 2026-08-22; was the goal→flock line extended) the on-station check may still catch the dog and hand the flank off to easy (C8 reach bound, POC-v6). v3/v4\'s ± tolerance cone became one-sided: he never converts short of the line.', exposed: true },
  { key: 'flankOvershootDeg', category: 'Dog', label: 'flank overshoot', type: 'float', default: 0, min: 0, max: 180, step: 5, unit: '—', description: 'C8 (POC-v6): the flank ends AT the gate line; this carries the handoff station past it in the flank direction for a wider sweep (v4\'s C7 behavior at 90). 0 = hand off on the line.', exposed: true },
  { key: 'flankCornerFrom', category: 'Dog', label: 'flank corner-first from', type: 'float', default: 0, min: 0, max: 300, step: 4, unit: 'px', description: 'C10 (POC-v8, owner 2026-08-23): a flank issued while the dog is further than this OUTSIDE the herd perimeter line runs first to the FIRST CORNER of the outline he would meet in the flank direction (come-by: next corner clockwise of his bearing; away: counter-clockwise) and only then starts to sweep — he does not cut in toward the nearest bit of the line. At the shipped 0 (owner Q46) EVERY flank from outside the line opens corner-first; on or inside the line he picks it up where he stands. Raise it to restore the v7 cut-in for near starts.', exposed: true },
  { key: 'R_drive', category: 'Dog', label: 'drive standoff', type: 'float', default: 140, min: 80, max: 260, step: 5, unit: 'px', description: 'Walk-on standoff behind the flock.', exposed: true },
  { key: 'driveShrink', category: 'Dog', label: 'drive shrink rate', type: 'float', default: 10, min: 0, max: 40, step: 1, unit: 'px/s', description: 'SUPERSEDED (POC-v3 P2: the trail-gap governor replaced creep-forever). Kept for reference.', exposed: false },
  { key: 'driveTrailGap', category: 'Dog', label: 'drive trail gap', type: 'float', default: 60, min: 20, max: 160, step: 5, unit: 'px', description: 'Walk-on never closes on the nearest driven sheep past this gap — the dog trails, he doesn\'t catch (E1). Must sit inside the threat range that actually mobilizes sheep (guard G1: at most R_flee/2). 40 → 60 by the owner 2026-11-16: he was pushing up into the pack.', exposed: true },
  { key: 'driveCloseRate', category: 'Dog', label: 'drive close rate', type: 'float', default: 25, min: 5, max: 80, step: 1, unit: 'px/s', description: 'E1 gap governor: how fast the driving dog\'s trailing distance shrinks toward the flock while the ahead-gap is ample. Was a magic 25 inside §1 until Q38 (2026-08-22); in EASY it is scaled by `easy speed` so the creep reads at ⅓ pace from the gate line too.', exposed: true },
  { key: 'driveBackoffRate', category: 'Dog', label: 'drive back-off rate', type: 'float', default: 40, min: 5, max: 120, step: 1, unit: 'px/s', description: 'E1 gap governor: how fast the trailing distance grows back when the ahead-gap tightens below `drive trail gap`. Was a magic 40 inside §1 until Q38 (2026-08-22); scaled by `easy speed` in EASY like the close rate.', exposed: true },
  { key: 'stallSpeed', category: 'Dog', label: 'stall speed', type: 'float', default: 8, min: 2, max: 30, step: 1, unit: 'px/s', description: 'Goal-ward flock speed below which a pressured drive counts as stalled.', exposed: true },
  { key: 'stallDwell', category: 'Dog', label: 'stall dwell', type: 'float', default: 1.5, min: 0, max: 5, step: 0.25, unit: 's', description: 'How long a pressured stall must hold before walk-on auto-converts to easy (E2; easy replaced stand in POC-v6).', exposed: true },
  { key: 'shoveMult', category: 'Dog', label: 'shove strength', type: 'float', default: 1.5, min: 1, max: 3, step: 0.1, unit: '—', description: 'Impulse multiplier of a plain walk-on tap from easy (E3 default flavor) — scales the drive eye.', exposed: true },
  { key: 'shoveDur', category: 'Dog', label: 'shove duration', type: 'float', default: 0.8, min: 0.1, max: 3, step: 0.1, unit: 's', description: 'How long the shove holds before decaying.', exposed: true },
  { key: 'shoveDecay', category: 'Dog', label: 'shove decay', type: 'float', default: 0.5, min: 0.1, max: 2, step: 0.1, unit: 's', description: 'Shove fade-back time to the plain drive eye.', exposed: true },
  { key: 'barkMult', category: 'Dog', label: 'bark strength', type: 'float', default: 2.0, min: 1, max: 4, step: 0.1, unit: '—', description: 'Impulse multiplier of Shift+walk-on — punchier, riskier (E3).', exposed: true },
  { key: 'barkDur', category: 'Dog', label: 'bark duration', type: 'float', default: 0.4, min: 0.1, max: 3, step: 0.1, unit: 's', description: 'How long the bark holds.', exposed: true },
  { key: 'barkDecay', category: 'Dog', label: 'bark decay', type: 'float', default: 0.3, min: 0.1, max: 2, step: 0.1, unit: 's', description: 'Bark fade-back time.', exposed: true },
  { key: 'leanMult', category: 'Dog', label: 'lean strength', type: 'float', default: 1.2, min: 1, max: 2, step: 0.05, unit: '—', description: 'Impulse multiplier of Alt+walk-on — a calm lean-in (E3).', exposed: true },
  { key: 'leanDur', category: 'Dog', label: 'lean duration', type: 'float', default: 1.5, min: 0.1, max: 4, step: 0.1, unit: 's', description: 'How long the lean holds.', exposed: true },
  { key: 'leanDecay', category: 'Dog', label: 'lean decay', type: 'float', default: 0.5, min: 0.1, max: 2, step: 0.1, unit: 's', description: 'Lean fade-back time.', exposed: true },
  // Bark, Shove and Lean (owner 2026-11-19, docs/decisions.md "What Bark, Shove and Lean do"): three pad verbs of their own — NOT the E3 impulse flavours above (Shift / Alt + walk-on from easy). Proposed numbers, set in play.
  { key: 'barkRadius', category: 'Dog', label: 'bark radius', type: 'float', default: 260, min: 120, max: 600, step: 10, unit: 'px', description: 'Bark: every sheep within this distance of the dog feels the startle, eye cone or not. Wider than R_flee (120) by design — it reaches a standing ram or a refusing group from a distance.', exposed: true },
  { key: 'barkSpike', category: 'Dog', label: 'bark spike', type: 'float', default: 0.65, min: 0, max: 2, step: 0.05, unit: '—', description: 'Bark: the threat spike added on top of the dog\'s own threat at the moment of the bark (fading to 0 over `bark burst`). Above every sheep\'s boldness hold, so refusers move; close to the panic threshold (0.7), so anything already pressed tips into panic.', exposed: true },
  { key: 'barkBurst', category: 'Dog', label: 'bark burst', type: 'float', default: 1, min: 0.1, max: 3, step: 0.1, unit: 's', description: 'Bark: how long the startle lasts — the spike fades linearly from `bark spike` to 0 over this. The dog keeps his command throughout.', exposed: true },
  { key: 'shoveTime', category: 'Dog', label: 'shove time', type: 'float', default: 2, min: 0.5, max: 5, step: 0.1, unit: 's', description: 'Shove: how long the dog walks straight in on the group in front of him, ignoring the drive trail gap, before he drops back to his last command.', exposed: true },
  { key: 'shoveSpeedFrac', category: 'Dog', label: 'shove speed', type: 'float', default: 1.6, min: 0.3, max: 2, step: 0.05, unit: '× walk', description: 'Shove: the dog\'s closing speed as a fraction of the sheep\'s walk (walk-on goes at 0.85) — faster than a pressed sheep walks off, so he gains on them (1.6 × 60 = 96 px/s, under dogVMax).', exposed: true },
  { key: 'shovePress', category: 'Dog', label: 'shove pressure', type: 'float', default: 1.3, min: 1, max: 3, step: 0.1, unit: '×', description: 'Shove: multiplier on the dog\'s eye (walk-on profile) while he shoves — high stress, the risk of a rushed pen.', exposed: true },
  // The shepherd pad's traditional verbs (owner 2026-11-20, docs/commands-analysis.md). Proposed numbers, set in play.
  { key: 'backTime', category: 'Dog', label: 'get-back time', type: 'float', default: 1, min: 0.3, max: 3, step: 0.1, unit: 's', description: 'Get back: how long the dog backs straight off the sheep before he goes on with his command.', exposed: true },
  { key: 'backSpeedFrac', category: 'Dog', label: 'get-back speed', type: 'float', default: 1.1, min: 0.3, max: 2, step: 0.05, unit: '× walk', description: 'Get back: his retreating speed as a fraction of the sheep\'s walk. Time × speed is the ground he gives (1 s × 1.1 × 60 = 66 px), and the step a drive\'s standoff grows by.', exposed: true },
  { key: 'backHold', category: 'Dog', label: 'get-back hold', type: 'float', default: 4, min: 0, max: 15, step: 0.5, unit: 's', description: 'Get back / steady on a drive: how long the trail-gap governor may not close the standoff again.', exposed: true },
  { key: 'backMaxFrac', category: 'Dog', label: 'get-back ceiling', type: 'float', default: 1.8, min: 1, max: 3, step: 0.1, unit: '× R_drive', description: 'Get back: the furthest a drive\'s standoff can be pushed, as a multiple of the drive standoff.', exposed: true },
  { key: 'flankWideMult', category: 'Dog', label: 'wide flank', type: 'float', default: 2.2, min: 1, max: 4, step: 0.1, unit: '× margin', description: 'Get out / steady: a wide flank rides the herd perimeter at perimeterMargin × this (56 × 2.2 = 123 px, just outside the flee radius).', exposed: true },
  { key: 'steadySpeedFrac', category: 'Dog', label: 'steady speed', type: 'float', default: 0.8, min: 0.3, max: 1, step: 0.05, unit: '× easy', description: 'Steady: his pace as a fraction of easy\'s (owner 2026-11-20: a little slower than easy). A steady drive is easy speed × this (0.5 × 0.8 = 0.4 of the sheep\'s walk, 24 px/s), a steady flank the gentle flank × this (55 × 0.8 = 44 px/s). 1 = steady moves at easy\'s pace.', exposed: true },
  { key: 'standConeExt', category: 'Dog', label: 'stand cone extension', type: 'float', default: 0.8, min: 0, max: 2, step: 0.05, unit: '× R_flee', description: 'Stand: the held dog\'s eye cone reaches R_flee × (1 + this) — further than walk-on (+0.5) — while he stands his ground.', exposed: true },
  { key: 'standPress', category: 'Dog', label: 'stand pressure', type: 'float', default: 1, min: 1, max: 3, step: 0.05, unit: '×', description: 'Stand: multiplier on the eye-cone (directional) term while leaning; the ambient floor is unchanged. The sheep in front ease away slowly — the calm alternative to walk-on. 1.25 → 1 (owner 2026-11-20): at 1.25 a sheep at the drive gap felt 0.91, well over the panic line; his longer reach alone still moves them.', exposed: true },
  { key: 'eyeFadeIn', category: 'Dog', label: 'eye fade-in', type: 'float', default: 0.5, min: 0, max: 2, step: 0.05, unit: 's', description: 'After a command changes, the pressure a sheep feels from the dog\'s eye may rise no faster than 0 → 1 over this long, so a walk on or a stand comes on over about half a second instead of in one tick (owner 2026-11-20). Falls are immediate. 0 = the eye switches at once.', exposed: true },
  { key: 'R_driveMin', category: 'Dog', label: 'drive standoff floor', type: 'float', default: 55, min: 40, max: 160, step: 5, unit: 'px', description: 'Closest walk-on gets before stopping (do not walk into the blob).', exposed: true },
  { key: 'lieDownIntensity', category: 'Dog', label: 'lie-down intensity', type: 'float', default: 0.3, min: 0, max: 1, step: 0.05, unit: '—', description: 'Ambient (out-of-cone) dog pressure while lying down.', exposed: true },
  { key: 'lieDownBlock', category: 'Dog', label: 'lie-down block', type: 'float', default: 1, min: 0, max: 3, step: 0.1, unit: '—', description: 'In-cone threat multiplier of a lying dog — the covered arc reads as a wall (D1). 1.4 → 1 (owner 2026-11-20): at 1.4 the sheep straight ahead inside about 80 px felt MORE than under walk on (0.84 against 0.69 at the drive gap) and panicked when he lay down.', exposed: true },
  { key: 'walkOnSpeedFrac', category: 'Dog', label: 'walk-on speed', type: 'float', default: 0.85, min: 0.5, max: 1.6, step: 0.05, unit: '× vMax', description: 'Walk-on\'s top speed as a fraction of the SHEEP\'s vMax — the drive goes at the flock\'s own pace (owner 2026-08-22, POC-v7 E4; was dogVMax). Flanks and the recall still run at `dog max speed`.', exposed: true },
  { key: 'easySpeedFrac', category: 'Dog', label: 'easy speed', type: 'float', default: 0.5, min: 0.1, max: 0.8, step: 0.01, unit: '× vMax', description: 'Easy\'s top speed as a fraction of the SHEEP\'s vMax — half the flock\'s pace (owner 2026-08-22, POC-v7 I2 amended; was 0.33 × dogVMax). Same trailing target and gap governor as walk-on.', exposed: true },
  { key: 'postureConeK', category: 'Dog', label: 'posture cone tightness', type: 'float', default: 4, min: 1, max: 8, step: 0.5, unit: '—', description: 'SUPERSEDED (POC-v9 D3: the lie-down beam\'s width is `lie-down cone angle`, in degrees, now). Kept for reference.', exposed: false },
  { key: 'postureRange', category: 'Dog', label: 'posture range', type: 'float', default: 0.6, min: 0.2, max: 1, step: 0.05, unit: '—', description: 'Posture threat reach as a fraction of R_flee — fierce close-in wall, faint at driving distance (keeps lie-down\'s gate relief).', exposed: true },
  { key: 'easyConeDeg', category: 'Dog', label: 'easy cone angle', type: 'float', default: 45, min: 10, max: 120, step: 1, unit: '°', description: 'EASY\'s intense-pressure cone FULL width, measured at the half-strength contour (the wedge §2 draws). POC-v9 E6 shipped the owner\'s 30°; retuned to 45° the same day (owner Q56): at 30° a stalled pile at the mouth never restarts (seed 42 penned 0/80 vs v8\'s 40), at 45° + the E3 tap rhythm it matches v8. Still half of walk-on\'s ~90°. Converted to a cos^k exponent in §1 (coneKFromDeg).', exposed: true },
  { key: 'easyConeExt', category: 'Dog', label: 'easy cone extension', type: 'float', default: 0.3, min: 0, max: 1.5, step: 0.05, unit: '× R_flee', description: 'EASY\'s cone reach beyond the normal eye: R_flee × (1 + this). Owner 2026-08-24 (E6): +30 % from normal. Replaces `drive cone extension` for easy — walk-on keeps driveConeExt (+50 %). The ambient floor keeps R_flee.', exposed: true },
  { key: 'lieConeDeg', category: 'Dog', label: 'lie-down cone angle', type: 'float', default: 40, min: 10, max: 120, step: 1, unit: '°', description: 'Lie-down\'s intense-pressure cone (the D1 block beam) FULL width at half strength. Owner 2026-08-24 (POC-v9 D3): 40° — was set by `posture cone tightness` (cos⁴ ≈ 65°), now superseded.', exposed: true },
  { key: 'lieConeExt', category: 'Dog', label: 'lie-down cone extension', type: 'float', default: 0.15, min: 0, max: 1.5, step: 0.05, unit: '× R_flee', description: 'Lie-down\'s block-beam reach beyond the normal eye: R_flee × (1 + this). Owner 2026-08-24 (D3): +15 % from normal. The ambient FLANKS keep `posture range` × R_flee, so off-beam gate relief survives.', exposed: true },
  { key: 'flankEasySpeedFrac', category: 'Dog', label: 'easy flank speed', type: 'float', default: 0.5, min: 0.1, max: 1, step: 0.05, unit: '× dogVMax', description: 'Come-easy / away-easy (POC-v10 C11, owner 2026-08-24): the gentle flank\'s top speed as a fraction of `dog max speed` — half by default. Same sweep geometry, corner-first start (C10), gate-line park (C8) and easy handoff (C9) as come-by/away; the flank-point advance cap scales with it so the point cannot outrun the slowed dog.', exposed: true },
  { key: 'downConeOffsetDeg', category: 'Dog', label: 'down cone offset', type: 'float', default: 30, min: 0, max: 90, step: 5, unit: '°', description: 'Left-down / right-down (POC-v10 D4, owner 2026-08-24): how far the lie-down block beam swings to the dog\'s OWN left or right of his facing (bird\'s-eye, y-down canvas: left = facing − offset). Width, reach and the postureRange ambient flanks are plain lie-down\'s.', exposed: true },
  { key: 'heelIntensity', category: 'Dog', label: 'heel intensity', type: 'float', default: 0, min: 0, max: 1, step: 0.05, unit: '—', description: 'Dog pressure while stood down at the owner\'s side — 0 = an idle dog exerts none (A7).', exposed: true },
  { key: 'goal', category: 'Dog', label: 'goal / pen center', type: 'point', default: { x: 970, y: 360 }, min: { x: 0, y: 0 }, max: { x: 1120, y: 720 }, step: 5, unit: 'px', description: 'Where the flock is being driven. DERIVED since POC-v3 P6: set to the pen center outside the perimeter gate on every reseed (and excluded from param export — it is course state, not a tunable).', exposed: false, export: false },

  // Gate + Crush
  { key: 'fenceX', category: 'Gate + Crush', label: 'fence x', type: 'int', default: 820, min: 600, max: 1000, step: 5, unit: 'px', description: 'SUPERSEDED (POC-v3 P6: the interior fence retired; the gate moved to the perimeter). Kept for reference.', exposed: false },
  { key: 'gateY', category: 'Gate + Crush', label: 'gate center y', type: 'int', default: 360, min: 20, max: 700, step: 5, unit: 'px', description: 'SUPERSEDED (POC-v3 P6: gate position is a seeded perimeter draw). Kept for reference.', exposed: false },
  { key: 'gateWidth', category: 'Gate + Crush', label: 'gate width', type: 'int', default: 42, min: 12, max: 60, step: 1, unit: 'px', description: 'Gate opening size (default tuned up from 30 during P5).', exposed: true },
  { key: 'gateCornerMargin', category: 'Gate + Crush', label: 'gate corner margin', type: 'int', default: 80, min: 40, max: 200, step: 5, unit: 'px', description: 'Minimum distance of the gate mouth from any field corner (F1).', exposed: true, onChange: 'respawn' },
  { key: 'spawnGateOffset', category: 'Gate + Crush', label: 'spawn gate offset', type: 'float', default: 200, min: 60, max: 500, step: 10, unit: 'px', description: 'beside-gate archetype only: how far along the fence (to the seeded side) the spawn region sits from the gate (F2).', exposed: true, onChange: 'respawn' },
  { key: 'spawnDepth', category: 'Gate + Crush', label: 'spawn depth', type: 'float', default: 140, min: 60, max: 300, step: 10, unit: 'px', description: 'beside-gate archetype only: how far the spawn region reaches into the field from the fence (F2).', exposed: true, onChange: 'respawn' },
  { key: 'gateApproachR', category: 'Gate + Crush', label: 'gate approach radius', type: 'float', default: 60, min: 20, max: 160, step: 5, unit: 'px', description: 'Commitment zone around the gate mouth: a non-idle sheep inside it moving gateward commits and carries on through (G1).', exposed: true },
  { key: 'w_through', category: 'Gate + Crush', label: 'through bias', type: 'float', default: 2.0, min: 0, max: 5, step: 0.1, unit: '—', description: 'Strength of the gateward commitment bias — must beat the gate posts\' repulsion and crowd back-push (G1).', exposed: true },
  { key: 'gateAttractR', category: 'Gate + Crush', label: 'gate attraction radius', type: 'float', default: 100, min: 0, max: 240, step: 5, unit: 'px', description: 'Within this distance of the mouth a sheep is DRAWN toward the gate (POC-v7 G2). Shipped at ⅔ of `flee radius` (80, owner 2026-08-22); widened to 100 by the owner 2026-11-16 ("a little further"). Sheep in close proximity to a drawn sheep are drawn after it (G3) — the column. 0 = off.', exposed: true },
  { key: 'w_gateAttract', category: 'Gate + Crush', label: 'gate attraction weight', type: 'float', default: 1.2, min: 0, max: 4, step: 0.1, unit: '—', description: 'Strength of the gate draw (G2/G3). Sits under `flee weight` so the dog can still pull a sheep off the mouth.', exposed: true },
  { key: 'gateFollowR', category: 'Gate + Crush', label: 'gate follow radius', type: 'float', default: 30, min: 10, max: 80, step: 2, unit: 'px', description: '"Close proximity" for the column (G3): a sheep this near one being drawn to the gate is drawn after IT — files in behind rather than heading for the mouth on its own line.', exposed: true },
  { key: 'gateFollowDecay', category: 'Gate + Crush', label: 'gate follow decay', type: 'float', default: 0.6, min: 0, max: 1, step: 0.05, unit: '—', description: 'Pull kept per hop down the column (G3): the 2nd sheep feels 0.6, the 3rd 0.36 … so the draw dies out a few body-lengths back instead of dragging the whole flock.', exposed: true },
  // POC-v13 (owner 2026-11-16) — G5: the draw area grows a cone toward a trotting line's leaders.
  { key: 'gateConeGrow', category: 'Gate + Crush', label: 'gate cone growth', type: 'float', default: 60, min: 0, max: 300, step: 5, unit: 'px/s', description: 'G5: while trot leaders are heading gate-ward, the gate\'s draw area grows a cone along the axis from the mouth toward them at this rate; it shrinks back at the same rate once there are none. It never grows past the leaders. 0 = off.', exposed: true },
  { key: 'gateConeDeg', category: 'Gate + Crush', label: 'gate cone width', type: 'float', default: 50, min: 10, max: 180, step: 5, unit: '°', description: 'G5: full width of the cone. Full extra reach inside the middle half, feathering to none at the edge.', exposed: true },
  { key: 'gateConeMax', category: 'Gate + Crush', label: 'gate cone reach', type: 'float', default: 220, min: 0, max: 600, step: 10, unit: 'px', description: 'G5: the most the cone adds to `gate attraction radius` along its axis. Only non-grazing sheep feel the extra reach.', exposed: true },
  { key: 'w_fence', category: 'Gate + Crush', label: 'fence weight', type: 'float', default: 1.5, min: 0, max: 4, step: 0.1, unit: '—', description: 'Strength of fence repulsion (perimeter walls, gapped at the gate mouth).', exposed: true },
  { key: 'r_fence', category: 'Gate + Crush', label: 'fence range', type: 'float', default: 30, min: 10, max: 80, step: 1, unit: 'px', description: 'Distance at which the fence pushes sheep.', exposed: true },
  { key: 'spawnMinX', category: 'Gate + Crush', label: 'spawn region min x', type: 'int', default: 220, min: 20, max: 800, step: 5, unit: 'px', description: 'SUPERSEDED (POC-v3 P6: spawn is anchored near the gate). Kept for reference.', exposed: false },
  { key: 'spawnMaxX', category: 'Gate + Crush', label: 'spawn region max x', type: 'int', default: 700, min: 20, max: 800, step: 5, unit: 'px', description: 'SUPERSEDED (POC-v3 P6: spawn is anchored near the gate). Kept for reference.', exposed: false },
  { key: 'crushRadius', category: 'Gate + Crush', label: 'crush radius', type: 'float', default: 40, min: 20, max: 80, step: 1, unit: 'px', description: 'Gate-mouth neighborhood used to measure crush.', exposed: true },
  { key: 'crushThreshold', category: 'Gate + Crush', label: 'crush threshold', type: 'float', default: 1.5, min: 0.5, max: 8, step: 0.1, unit: '—', description: 'Density×pressure above which sustained crush injures (calibrated P5).', exposed: true },
  { key: 'crushSustain', category: 'Gate + Crush', label: 'crush sustain', type: 'float', default: 0.8, min: 0, max: 3, step: 0.1, unit: 's', description: 'Seconds over threshold before an injury event fires.', exposed: false },

  // Obstacles (owner 2026-11-14): stands of trees / large rocks in the field. Everything but the three force dials respawns.
  { key: 'obstacleFreq', category: 'Obstacles', label: 'obstacle count', type: 'int', default: 2, min: 0, max: 60, step: 1, unit: 'groups', description: 'EXACTLY how many obstacle groups (a small stand of trees or a few large rocks) every course gets — used while `random count` is off (owner Q65, 2026-11-14). This is what the `obstacles` slider beside the dog pad sets; touching that slider also switches `random count` off. 0 = no obstacles (and a course identical to the pre-obstacle sim). Best-effort on a crowded field.', exposed: true, onChange: 'respawn' },
  { key: 'obstacleRandom', category: 'Obstacles', label: 'random count', type: 'boolean', default: true, unit: '—', description: 'On (how a page loads): each course DRAWS its obstacle-group count from 0..`random range top`, heavily skewed low. Off: every course gets exactly `obstacle count`. Moving the `obstacles` slider switches this off; tick it again to go back to random courses.', exposed: true, onChange: 'respawn' },
  { key: 'obstacleRangeMax', category: 'Obstacles', label: 'random range top', type: 'int', default: 24, min: 0, max: 60, step: 1, unit: 'groups', description: 'While `random count` is on: the top of the range a course draws its obstacle-group count from. The draw is heavily skewed — most courses land in the lowest 10 % of the range, a few in the middle, a very occasional outlier near the top.', exposed: true, onChange: 'respawn' },
  { key: 'obstacleLowShare', category: 'Obstacles', label: 'low-end share', type: 'float', default: 0.85, min: 0, max: 1, step: 0.05, unit: '—', description: 'Fraction of courses whose obstacle count is drawn from the lowest 10 % of the range. The rest draw 10 % + 90 % · u³ of it — mostly low-middle, rarely near the top.', exposed: true, onChange: 'respawn' },
  { key: 'obstacleGroupMax', category: 'Obstacles', label: 'max group size', type: 'int', default: 3, min: 1, max: 6, step: 1, unit: '—', description: 'Obstacles per group draw uniformly 1..this (the herd\'s spawn-group idea): the members of a group overlap into one clump — a bigger stand, a rock pile.', exposed: true, onChange: 'respawn' },
  { key: 'obstacleRadiusMin', category: 'Obstacles', label: 'radius min', type: 'float', default: 20, min: 8, max: 80, step: 1, unit: 'px', description: 'Smallest tree-stand radius. Rocks are `rock scale` of the drawn radius.', exposed: true, onChange: 'respawn' },
  { key: 'obstacleRadiusMax', category: 'Obstacles', label: 'radius max', type: 'float', default: 46, min: 8, max: 120, step: 1, unit: 'px', description: 'Largest tree-stand radius.', exposed: true, onChange: 'respawn' },
  { key: 'obstacleRockFrac', category: 'Obstacles', label: 'rock share', type: 'float', default: 0.4, min: 0, max: 1, step: 0.05, unit: '—', description: 'Chance a group is large rocks rather than a stand of trees.', exposed: true, onChange: 'respawn' },
  { key: 'obstacleRockScale', category: 'Obstacles', label: 'rock scale', type: 'float', default: 0.6, min: 0.2, max: 1, step: 0.05, unit: '—', description: 'A rock\'s radius as a fraction of the stand radius drawn for it.', exposed: true, onChange: 'respawn' },
  { key: 'obstacleMinGap', category: 'Obstacles', label: 'group min gap', type: 'float', default: 60, min: 20, max: 300, step: 5, unit: 'px', description: 'Minimum EDGE-TO-EDGE distance between obstacles of different groups, and from an obstacle to the fence (best-effort) — always leaves a lane the flock can use.', exposed: true, onChange: 'respawn' },
  { key: 'w_obstacle', category: 'Obstacles', label: 'obstacle weight', type: 'float', default: 2, min: 0, max: 6, step: 0.1, unit: '—', description: 'Strength of a sheep\'s steering round an obstacle (sidestep + push-off). The obstacle itself is solid whatever this is.', exposed: true },
  { key: 'obstacleLook', category: 'Obstacles', label: 'look-ahead', type: 'float', default: 70, min: 10, max: 200, step: 5, unit: 'px', description: 'How far short of an obstacle\'s edge a moving sheep starts to sidestep it — to whichever side of its centre it is already on, which is what parts a group in two.', exposed: true },
  { key: 'r_obstacle', category: 'Obstacles', label: 'obstacle range', type: 'float', default: 22, min: 4, max: 80, step: 1, unit: 'px', description: 'Distance from an obstacle\'s edge at which it pushes sheep straight off (the fence-range idea), and the clearance a sheep aims to pass it by.', exposed: true },
  { key: 'obstacleCover', category: 'Obstacles', label: 'cover', type: 'float', default: 1, min: 0, max: 1, step: 0.05, unit: '—', description: 'How much of the dog\'s pressure an obstacle takes off a sheep it stands between (line of sight dog → sheep crosses the stand / rock). 1 = a sheep behind cover does not feel him at all, so he has to come round; 0 = he works straight through obstacles. Fades in over the first `cover edge` px of overlap so a sheep at the rim does not flicker.', exposed: true },
  { key: 'obstacleCoverEdge', category: 'Obstacles', label: 'cover edge', type: 'float', default: 8, min: 1, max: 40, step: 1, unit: 'px', description: 'How deep the dog → sheep sight line must cut into an obstacle before its cover is complete (soft rim).', exposed: true },
  { key: 'obstacleSplit', category: 'Obstacles', label: 'split ease', type: 'float', default: 0.8, min: 0, max: 1, step: 0.05, unit: '—', description: 'How much of its cohesion a sheep drops while it is working round an obstacle. 1 = the two halves of a parted group ignore each other until they are past; 0 = cohesion fights the split and the group squeezes round one side.', exposed: true },

  // Spawn (POC-v5: layout archetypes — F5–F8). Everything here respawns.
  { key: 'spawnLayout', category: 'Spawn', label: 'spawn layout', type: 'enum', options: ['random', 'beside-gate', 'whole-pasture', 'weighted'], default: 'random', unit: '—', description: 'F5: which starting picture the flock is laid out in. `random` draws one of the three archetypes per course (equal thirds, seeded); the others force one — for tuning and verify. Forcing consumes no PRNG draw, so forced beside-gate reproduces POC-v4 courses exactly.', exposed: true, onChange: 'respawn' },
  { key: 'spawnGateClear', category: 'Spawn', label: 'gate clearance', type: 'float', default: 120, min: 0, max: 300, step: 5, unit: 'px', description: 'F8: no spawn-group seed within this distance (+ group spread, for member jitter) of the gate mouth, whatever the archetype — a run never starts with sheep in the mouth or already committed. 0 = off.', exposed: true, onChange: 'respawn' },
  { key: 'holeCountMin', category: 'Spawn', label: 'holes min', type: 'int', default: 2, min: 0, max: 8, step: 1, unit: '—', description: 'F6 (whole-pasture archetype): fewest empty patches drawn per course.', exposed: true, onChange: 'respawn' },
  { key: 'holeCountMax', category: 'Spawn', label: 'holes max', type: 'int', default: 5, min: 0, max: 8, step: 1, unit: '—', description: 'F6 (whole-pasture archetype): most empty patches drawn per course.', exposed: true, onChange: 'respawn' },
  { key: 'holeRadiusMin', category: 'Spawn', label: 'hole radius min', type: 'float', default: 70, min: 20, max: 400, step: 5, unit: 'px', description: 'F6: smallest disc radius composing an empty patch.', exposed: true, onChange: 'respawn' },
  { key: 'holeRadiusMax', category: 'Spawn', label: 'hole radius max', type: 'float', default: 180, min: 20, max: 400, step: 5, unit: 'px', description: 'F6: largest disc radius composing an empty patch.', exposed: true, onChange: 'respawn' },
  { key: 'holeLobes', category: 'Spawn', label: 'hole lobes', type: 'int', default: 3, min: 1, max: 5, step: 1, unit: '—', description: 'F6: max overlapping discs per empty patch — the union is what makes a patch irregular. 1 = round holes.', exposed: true, onChange: 'respawn' },
  { key: 'focusShare', category: 'Spawn', label: 'focus share', type: 'float', default: 0.75, min: 0.3, max: 1, step: 0.05, unit: '—', description: 'F7 (weighted archetype): fraction of the flock laid out inside the core disc around the focus; the rest is a sparse tail elsewhere.', exposed: true, onChange: 'respawn' },
  { key: 'focusRadius', category: 'Spawn', label: 'focus radius', type: 'float', default: 150, min: 60, max: 400, step: 10, unit: 'px', description: 'F7: core disc radius at 80 sheep — scales with √(sheepCount/80) so 20 and 150 sheep both read as concentrated.', exposed: true, onChange: 'respawn' },
  { key: 'focusGapScale', category: 'Spawn', label: 'focus gap scale', type: 'float', default: 0.5, min: 0.2, max: 1, step: 0.05, unit: '—', description: 'F7: clusterMinGap multiplier inside the core — crowded but still many small groups, not one blob.', exposed: true, onChange: 'respawn' },

  // Boldness
  { key: 'boldMean', category: 'Boldness', label: 'boldness mean', type: 'float', default: 0.3, min: 0, max: 1, step: 0.05, unit: '—', description: 'Center of the per-sheep boldness draw (gaussian, clamped 0–1). Was a magic number until POC-v3 P4.', exposed: true, onChange: 'respawn' },
  { key: 'boldSd', category: 'Boldness', label: 'boldness spread', type: 'float', default: 0.22, min: 0, max: 0.5, step: 0.01, unit: '—', description: 'Spread of the boldness draw. Default 0.22 puts ~0–2 sheep per 80 above the dart threshold (D2\'s top tail); the old hard-coded 0.1 made boldness > 0.8 a 5σ event — darts could never happen.', exposed: true, onChange: 'respawn' },
  { key: 'boldnessTheta', category: 'Boldness', label: 'boldness hold', type: 'float', default: 0.5, min: 0, max: 1.5, step: 0.05, unit: '—', description: 'Sheep ignores the dog while threat < boldness·θ.', exposed: true },
  { key: 'panicThreshold', category: 'Boldness', label: 'panic threshold', type: 'float', default: 0.7, min: 0.2, max: 1, step: 0.05, unit: '—', description: 'Threat above this triggers a panic sprint (enables bolting).', exposed: true },
  { key: 'panicMult', category: 'Boldness', label: 'panic multiplier', type: 'float', default: 1.4, min: 1, max: 2.5, step: 0.1, unit: '—', description: 'vMax multiplier while panicking.', exposed: true },
  { key: 'protestProb', category: 'Boldness', label: 'protest chance', type: 'float', default: 0.6, min: 0, max: 1, step: 0.05, unit: '—', description: 'Per-second chance a brave sheep protests just below threshold.', exposed: false },
  { key: 'protestDur', category: 'Boldness', label: 'protest duration', type: 'float', default: 0.3, min: 0, max: 1, step: 0.05, unit: 's', description: 'How long a protest stamp lasts.', exposed: false },
  { key: 'dartBoldness', category: 'Boldness', label: 'dart boldness', type: 'float', default: 0.8, min: 0.5, max: 1, step: 0.05, unit: '—', description: 'Boldness above which a sheep may dart around a lying dog (D2 — the rare top tail).', exposed: true },

  // Trot (POC-v9 flock-behavior T1–T3, owner 2026-08-24: a big pressured
  // group moving one way can break into a following trot — leads first,
  // the rest filing in behind; it dies back off once the dog is escaped)
  { key: 'trotGroupMin', category: 'Trot', label: 'trot group size', type: 'int', default: 12, min: 5, max: 80, step: 1, unit: '—', description: 'T1: a moving pressured cluster must be LARGER than this (owner: "over 20") before the trot can trigger.', exposed: true },
  { key: 'trotAlignMin', category: 'Trot', label: 'trot alignment', type: 'float', default: 0.5, min: 0, max: 1, step: 0.05, unit: '—', description: 'T1: velocity order parameter (|Σv| / Σ|v|) the cluster must exceed to read as "moving in the same direction". Loosened 0.7 → 0.5 by the owner (Q54, 2026-08-24): a somewhat ragged drive can still break into a trot.', exposed: true },
  { key: 'trotMoveSpeed', category: 'Trot', label: 'trot move floor', type: 'float', default: 10, min: 5, max: 60, step: 1, unit: 'px/s', description: 'T1: mean cluster speed floor — a standing group cannot trot off. 20 → 10 (2026-11-16): a group under a steady walk-on only averages about 8 px/s.', exposed: true },
  { key: 'trotTriggerProb', category: 'Trot', label: 'trot trigger chance', type: 'float', default: 0.2, min: 0, max: 1, step: 0.05, unit: '/s', description: 'T1: per-second chance an eligible group\'s LEAD sheep break into a trot (owner 2026-08-24: 20 %).', exposed: true },
  { key: 'trotBoltProb', category: 'Trot', label: 'trot bolt chance', type: 'float', default: 0.05, min: 0, max: 1, step: 0.01, unit: '—', description: 'T2: chance, rolled once at trigger time, that the WHOLE group bolts into the trot at once instead of the leads only (owner: 5 %).', exposed: true },
  { key: 'trotLeadCount', category: 'Trot', label: 'trot leads', type: 'int', default: 5, min: 1, max: 10, step: 1, unit: '—', description: 'T1: how many frontmost sheep (along the group\'s mean heading) lead the trot off.', exposed: true },
  { key: 'trotFollowR', category: 'Trot', label: 'trot follow radius', type: 'float', default: 56, min: 10, max: 120, step: 2, unit: 'px', description: 'T2: a sheep this close to a trotting flock-mate is pulled into the trot behind IT — files into the column (one hop per tick, like the G3 gate column).', exposed: true },
  { key: 'trotSpeedMult', category: 'Trot', label: 'trot pace', type: 'float', default: 1.05, min: 1, max: 2, step: 0.05, unit: '× vMax', description: 'FULL trot pace (× `max speed`) — since POC-v13 only a whole-group bolt (T2) runs at it; every other trot is the `slow trot speed`. Below panic (1.4).', exposed: true },
  { key: 'w_trot', category: 'Trot', label: 'trot weight', type: 'float', default: 2, min: 0, max: 4, step: 0.05, unit: '—', description: 'Strength of the trot drive (leads: along the locked column heading; followers: after their lead).', exposed: true },
  { key: 'trotDecayMin', category: 'Trot', label: 'trot decay floor', type: 'float', default: 0.35, min: 0, max: 1, step: 0.01, unit: '/s', description: 'T3: per-second chance of dropping back to normal the moment the dog\'s pressure is escaped (owner: shipped at 5 %, raised to 20 % the same day)…', exposed: true },
  { key: 'trotDecayMax', category: 'Trot', label: 'trot decay ceiling', type: 'float', default: 0.9, min: 0, max: 1, step: 0.05, unit: '/s', description: 'T3: …growing to this while the escape lasts (owner: 90 %). Any felt pressure resets the ramp.', exposed: true },
  { key: 'trotDecayRamp', category: 'Trot', label: 'trot decay ramp', type: 'float', default: 3, min: 1, max: 20, step: 0.5, unit: 's', description: 'T3: seconds of pressure-free trotting over which the decay chance ramps floor → ceiling. (The owner gave 20 % → 90 %; the ramp TIME is parked — default 5 s.)', exposed: true },
  { key: 'trotFenceStop', category: 'Trot', label: 'trot fence stop', type: 'float', default: 36, min: 0, max: 120, step: 2, unit: 'px', description: 'T3 (owner 2026-08-24): a trotting sheep APPROACHING a fence within this distance — default 3 body-lengths — drops the trot outright (100 %), pressure or not. The gate mouth is exempt, so a column may trot through the gate. 0 = off.', exposed: true },
  { key: 'trotReverseDeg', category: 'Trot', label: 'trot reverse cone', type: 'float', default: 120, min: 30, max: 240, step: 5, unit: '°', description: 'T4 (owner 2026-08-24): full width of the forward cone in which a FELT dog (stress > 0) counts as "in front" of a trotting sheep — it reverses and trots the other way; a follower cuts loose and leads the turn itself. After the flip the dog is behind, so it cannot flip-flop.', exposed: true },
  // POC-v13 (owner 2026-11-16) — T5 turn trigger, T6 trot time limit + rest, T7 wind-down.
  { key: 'trotSlowSpeed', category: 'Trot', label: 'slow trot speed', type: 'float', default: 80, min: 20, max: 240, step: 5, unit: 'px/s', description: 'The SLOW TROT (owner 2026-11-16: 80) — the pace of every ordinary trot: the one that develops under a walk-on (T1/T9) and the one at the dog\'s turn (T5). Never below `walk speed` nor above the full `trot pace`, which only a whole-group bolt (T2) reaches.', exposed: true },
  { key: 'trotDriveDelay', category: 'Trot', label: 'trot drive delay', type: 'float', default: 3, min: 0, max: 15, step: 0.5, unit: 's', description: 'T9 (owner 2026-11-16): the dog must have been on walk-on / easy this long before a driven group\'s leaders can break into the slow trot ("a walk on for a few seconds"). The T5 turn trigger does not wait for it.', exposed: true },
  { key: 'trotPressMin', category: 'Trot', label: 'trot pressure level', type: 'float', default: 0.1, min: 0, max: 1, step: 0.01, unit: '—', description: 'T1/T5: how much dog threat a sheep must feel to count as PRESSED for starting a trot. Above the faint fringe of his eye, so a group he is merely near cannot trot off.', exposed: true },
  { key: 'trotPressFrac', category: 'Trot', label: 'trot pressed share', type: 'float', default: 0.15, min: 0, max: 1, step: 0.05, unit: '—', description: 'T1/T5: share of a group that must be pressed (see `trot pressure level`) before it can break into a trot — the dog has to be working THIS group, not brushing one sheep of it.', exposed: true },
  { key: 'trotTurnWindow', category: 'Trot', label: 'trot turn window', type: 'float', default: 1.5, min: 0, max: 5, step: 0.1, unit: 's', description: 'T5: for this long after the dog ends or reverses a live flank sweep (stops, lies down, turns back, goes to walk-on / easy), a collected group he is pressing can break into a trot AWAY from him — standing or not. 0 = off.', exposed: true },
  { key: 'trotTurnProb', category: 'Trot', label: 'trot turn chance', type: 'float', default: 0.9, min: 0, max: 1, step: 0.05, unit: '/s', description: 'T5: per-second chance, during the turn window, that a pressed group larger than `trot group size` streams off at a trot. Skips the move-floor and alignment tests — a bunched, standing group qualifies.', exposed: true },
  { key: 'trotMaxDur', category: 'Trot', label: 'trot time limit', type: 'float', default: 4, min: 0, max: 20, step: 0.5, unit: 's', description: 'T6: a sheep trots at most this long, pressure or not, then eases down to a walk (T7). At the default pace 4 s is about a third of the field. 0 = no limit (the v9 behavior).', exposed: true },
  { key: 'trotRest', category: 'Trot', label: 'trot rest', type: 'float', default: 6, min: 0, max: 30, step: 0.5, unit: 's', description: 'T6: after dropping out of a trot (time limit, decay or fence) a sheep cannot be recruited or lead again for this long — stops a tight column re-recruiting its own drop-outs.', exposed: true },
  { key: 'trotWindDown', category: 'Trot', label: 'trot wind-down', type: 'float', default: 3, min: 0, max: 10, step: 0.5, unit: 's', description: 'T7: an unpressured sheep leaving the trot keeps walking on its line while its pace eases from trot to a stand over this long; `calm delay` later it is grazing. Felt pressure or a fence cancels it. 0 = drops straight out.', exposed: true },

  // Scoring — COUNT-UP (POC-v14), reworked in POC-v15 (owner interview 2026-11-17): three tiers × a sheep's
  // condition, an uncapped quality-fed chain, three strikes, end bonuses that MULTIPLY, four jackpots, and a
  // verdict (rank, percent of a reference run, category grades). Points are still EVENTS and the total never
  // drops; see .claude/sheep/implemented/POC-v15/scoring.md + verdict-and-hud.md.
  { key: 'penPoints', category: 'Scoring', label: 'RUSHED sheep', type: 'int', default: 50, min: 0, max: 1000, step: 10, unit: 'pts', description: "SC12: a sheep that trots, bolts or is worked up through the pen gate.", exposed: true },
  { key: 'penCalmPoints', category: 'Scoring', label: 'CALM sheep', type: 'int', default: 200, min: 0, max: 2000, step: 10, unit: 'pts', description: "SC12: a sheep that WALKS through with stress below `calm stress`.", exposed: true },
  { key: 'penPerfectPoints', category: 'Scoring', label: 'PERFECT sheep', type: 'int', default: 500, min: 0, max: 5000, step: 10, unit: 'pts', description: "SC12: a sheep that walks through with stress below `perfect stress`. Also the per-sheep basis of the flock value (SC14).", exposed: true },
  { key: 'penCalmStress', category: 'Scoring', label: 'calm stress', type: 'float', default: 0.15, min: 0, max: 1, step: 0.05, unit: '—', description: "SC12: a walking sheep is CALM while its stress is below this.", exposed: true },
  { key: 'penPerfectStress', category: 'Scoring', label: 'perfect stress', type: 'float', default: 0.03, min: 0, max: 1, step: 0.01, unit: '—', description: "SC12: a walking sheep is PERFECT while its stress is below this.", exposed: true },
  { key: 'penStressMemory', category: 'Scoring', label: 'stress memory', type: 'float', default: 3, min: 0, max: 20, step: 0.5, unit: 's', description: "SC12: a sheep's tier is read from its stress SMOOTHED over about this long (or its stress this instant, whichever is higher) — the dog is usually out of reach by the gate, so the instant value alone would call nearly every walker PERFECT. 0 = the instant value only.", exposed: true },
  { key: 'condPanicDrain', category: 'Scoring', label: 'condition drain, panic', type: 'float', default: 0.1, min: 0, max: 1, step: 0.01, unit: '/s', description: "SC13: condition a sheep loses per second while panicking.", exposed: true },
  { key: 'condTrotDrain', category: 'Scoring', label: 'condition drain, trot', type: 'float', default: 0.02, min: 0, max: 1, step: 0.005, unit: '/s', description: "SC13: condition a sheep loses per second while trotting.", exposed: true },
  { key: 'condRecover', category: 'Scoring', label: 'condition recovery', type: 'float', default: 0.01, min: 0, max: 1, step: 0.005, unit: '/s', description: "SC13: condition a sheep regains per second while grazing (idle).", exposed: true },
  { key: 'condFloor', category: 'Scoring', label: 'condition floor', type: 'float', default: 0.2, min: 0, max: 1, step: 0.05, unit: '—', description: "SC13: lowest condition a standing sheep can reach.", exposed: true },
  { key: 'comboWindow', category: 'Scoring', label: 'chain window', type: 'float', default: 1.5, min: 0, max: 10, step: 0.1, unit: 's', description: "SC15: longest gap between two crossings that keeps the chain alive, at ×1.", exposed: true },
  { key: 'comboWindowMin', category: 'Scoring', label: 'chain window (long chain)', type: 'float', default: 0.4, min: 0, max: 10, step: 0.1, unit: 's', description: "SC15: the window once the chain has reached `chain tighten at`.", exposed: true },
  { key: 'comboTightenAt', category: 'Scoring', label: 'chain tighten at', type: 'int', default: 30, min: 2, max: 100, step: 1, unit: '×', description: "SC15: chain value at which the window has shrunk to its minimum.", exposed: true },
  { key: 'strikeMax', category: 'Scoring', label: 'strikes', type: 'int', default: 3, min: 0, max: 10, step: 1, unit: '—', description: "SC16: strikes that end the run (0 = a run cannot bust).", exposed: true },
  { key: 'strikePanics', category: 'Scoring', label: 'panics per strike', type: 'int', default: 5, min: 0, max: 200, step: 1, unit: '—', description: "SC16: every this-many panics is a strike (0 = panics never strike).", exposed: true },
  { key: 'panicRearm', category: 'Scoring', label: 'panic re-arm', type: 'float', default: 5, min: 0, max: 60, step: 0.5, unit: 's', description: "SC16: shortest gap before the same sheep's next panic or fence slam counts again.", exposed: true },
  { key: 'fenceSlamSpeed', category: 'Scoring', label: 'fence slam speed', type: 'float', default: 100, min: 20, max: 300, step: 5, unit: 'px/s', description: "SC16 (owner Q96): a sheep reaching the fence with more than this speed INTO it is a slam — a strike.", exposed: true },
  { key: 'strikeCooldown', category: 'Scoring', label: 'strike cooldown', type: 'float', default: 3, min: 0, max: 30, step: 0.5, unit: 's', description: "SC16: one incident, one strike — a second strike inside this long of the last is not counted.", exposed: true },
  { key: 'parBase', category: 'Scoring', label: 'par base', type: 'float', default: 45, min: 0, max: 300, step: 5, unit: 's', description: "SC17: par time before the per-sheep allowance.", exposed: true },
  { key: 'parPerSheep', category: 'Scoring', label: 'par per sheep', type: 'float', default: 3, min: 0, max: 10, step: 0.5, unit: 's', description: "SC17: par time added per sheep.", exposed: true },
  { key: 'parPointsPerSec', category: 'Scoring', label: 'time bonus rate', type: 'int', default: 10, min: 0, max: 500, step: 5, unit: 'pts/s', description: "SC17: flat points per whole second under par on a won run, added AFTER the multipliers — a tie-breaker.", exposed: true },
  { key: 'multFullFlock', category: 'Scoring', label: 'full flock ×', type: 'float', default: 1.5, min: 1, max: 10, step: 0.1, unit: '×', description: "SC18: end multiplier for penning the whole flock (scaled by the share penned on an unfinished run, SC20).", exposed: true },
  { key: 'multClean', category: 'Scoring', label: 'clean run ×', type: 'float', default: 1.5, min: 1, max: 10, step: 0.1, unit: '×', description: "SC18: end multiplier for a won run with no strikes.", exposed: true },
  { key: 'multAllCalm', category: 'Scoring', label: 'all calm ×', type: 'float', default: 2, min: 1, max: 10, step: 0.1, unit: '×', description: "SC18: end multiplier when no sheep was penned RUSHED.", exposed: true },
  { key: 'multAwardCommon', category: 'Scoring', label: 'common award ×', type: 'float', default: 1.05, min: 1, max: 10, step: 0.05, unit: '×', description: "SC19: end multiplier per common award.", exposed: true },
  { key: 'multAwardRare', category: 'Scoring', label: 'rare award ×', type: 'float', default: 1.1, min: 1, max: 10, step: 0.05, unit: '×', description: "SC19: end multiplier per rare award.", exposed: true },
  { key: 'multAwardLegendary', category: 'Scoring', label: 'legendary award ×', type: 'float', default: 1.25, min: 1, max: 10, step: 0.05, unit: '×', description: "SC19: end multiplier per legendary award.", exposed: true },
  { key: 'multOneGo', category: 'Scoring', label: 'one go ×', type: 'float', default: 1.5, min: 1, max: 20, step: 0.5, unit: '×', description: "SC22: end multiplier for penning the whole flock in a single unbroken chain.", exposed: true },
  { key: 'perfectFileMin', category: 'Scoring', label: 'perfect file length', type: 'int', default: 20, min: 2, max: 500, step: 1, unit: '—', description: "SC21: crossings in one chain, none RUSHED, that make a PERFECT FILE — the chain's points are paid again when it ends.", exposed: true },
  { key: 'frenzyEvery', category: 'Scoring', label: 'frenzy every', type: 'int', default: 25, min: 0, max: 100, step: 1, unit: '×', description: "SC23: each time the chain passes a multiple of this a frenzy opens (0 = never).", exposed: true },
  { key: 'frenzySecs', category: 'Scoring', label: 'frenzy length', type: 'float', default: 4, min: 0, max: 60, step: 0.5, unit: 's', description: "SC23: how long a frenzy lasts when it opens.", exposed: true },
  { key: 'frenzyExtend', category: 'Scoring', label: 'frenzy extension', type: 'float', default: 0.5, min: 0, max: 10, step: 0.1, unit: 's', description: "SC23: time each crossing during a frenzy adds to it.", exposed: true },
  { key: 'frenzyMax', category: 'Scoring', label: 'frenzy cap', type: 'float', default: 6, min: 0, max: 120, step: 0.5, unit: 's', description: "SC23: most time a frenzy can hold.", exposed: true },
  { key: 'finisherPoints', category: 'Scoring', label: 'last-sheep bonus', type: 'int', default: 500, min: 0, max: 10000, step: 50, unit: 'pts', description: "SC24: bonus for the crossing that fills the pen, times the multiplier at that moment — full if PERFECT, half if CALM, none if RUSHED.", exposed: true },
  { key: 'quietHandBase', category: 'Scoring', label: 'quiet hand base', type: 'float', default: 6, min: 0, max: 60, step: 1, unit: 'cmds', description: "SC19 Quiet Hand: command allowance before the per-sheep part.", exposed: true },
  { key: 'quietHandPerSheep', category: 'Scoring', label: 'quiet hand per sheep', type: 'float', default: 0.5, min: 0, max: 5, step: 0.1, unit: 'cmds', description: "SC19 Quiet Hand: extra commands allowed per sheep.", exposed: true },
  { key: 'lineOnDist', category: 'Scoring', label: 'on-line distance', type: 'float', default: 60, min: 10, max: 300, step: 5, unit: 'px', description: "SC19 Straight as a Die: the flock centre counts as ON the ideal line within this distance of it.", exposed: true },
  { key: 'lineAwardShare', category: 'Scoring', label: 'line award share', type: 'float', default: 0.8, min: 0, max: 1, step: 0.05, unit: '—', description: "SC19 Straight as a Die: share of the run the flock must spend on the line.", exposed: true },
  { key: 'photoFinishSecs', category: 'Scoring', label: 'photo finish window', type: 'float', default: 3, min: 0, max: 30, step: 0.5, unit: 's', description: "SC19 Photo Finish: won within this many seconds either side of par.", exposed: true },
  { key: 'fullPurseShare', category: 'Scoring', label: 'full purse share', type: 'float', default: 0.9, min: 0, max: 1, step: 0.05, unit: '—', description: "SC19 Full Purse: the flock's mean condition never fell below this.", exposed: true },
  { key: 'wolfPoints', category: 'Scoring', label: 'wolf points', type: 'int', default: 300, min: 0, max: 5000, step: 50, unit: 'pts', description: "SC11 (assault): points per wolf routed or killed.", exposed: true },
  { key: 'rankFarmhand', category: 'Scoring', label: 'rank: Farmhand', type: 'float', default: 0.01, min: 0, max: 100, step: 0.01, unit: '× ref', description: "VH7: share of the reference run at which the rank begins (below it: Lost Tourist).", exposed: true },
  { key: 'rankDrover', category: 'Scoring', label: 'rank: Drover', type: 'float', default: 0.05, min: 0, max: 100, step: 0.01, unit: '× ref', description: "VH7: share of the reference run at which the rank begins.", exposed: true },
  { key: 'rankShepherd', category: 'Scoring', label: 'rank: Shepherd', type: 'float', default: 0.15, min: 0, max: 100, step: 0.01, unit: '× ref', description: "VH7: share of the reference run at which the rank begins.", exposed: true },
  { key: 'rankHeadShepherd', category: 'Scoring', label: 'rank: Head Shepherd', type: 'float', default: 0.4, min: 0, max: 100, step: 0.01, unit: '× ref', description: "VH7: share of the reference run at which the rank begins.", exposed: true },
  { key: 'rankChampion', category: 'Scoring', label: 'rank: Trial Champion', type: 'float', default: 1, min: 0, max: 100, step: 0.05, unit: '× ref', description: "VH7: share of the reference run at which the rank begins.", exposed: true },
  { key: 'rankOneMan', category: 'Scoring', label: 'rank: One Dude and His Dog', type: 'float', default: 10, min: 0, max: 1000, step: 0.5, unit: '× ref', description: "VH7: share of the reference run at which the rank begins.", exposed: true },
  { key: 'gradeA', category: 'Scoring', label: 'grade A from', type: 'float', default: 0.9, min: 0, max: 1, step: 0.01, unit: '—', description: "VH9: category value (0–1) at which the grade is A.", exposed: true },
  { key: 'gradeStep', category: 'Scoring', label: 'grade step', type: 'float', default: 0.18, min: 0.01, max: 1, step: 0.01, unit: '—', description: "VH9: each lower grade (B, C, D, E) begins this much further down; below E is F.", exposed: true },
  { key: 'gradeCalmCredit', category: 'Scoring', label: 'calm grade credit', type: 'float', default: 0.8, min: 0, max: 1, step: 0.05, unit: '—', description: "VH9 Calm: what a CALM sheep counts for beside a PERFECT one (1) and a RUSHED one (0).", exposed: true },
  { key: 'safetyPanicCost', category: 'Scoring', label: 'safety cost per panic', type: 'float', default: 0.02, min: 0, max: 1, step: 0.005, unit: '—', description: "VH9 Safety: lost per panic, on top of a third per strike.", exposed: true },
  { key: 'lineNorm', category: 'Scoring', label: 'line norm', type: 'float', default: 150, min: 20, max: 400, step: 5, unit: 'px', description: 'Path deviation that counts as "fully off-line".', exposed: false },
  { key: 'T_straggle', category: 'Scoring', label: 'straggle time', type: 'float', default: 3.0, min: 0, max: 6, step: 0.5, unit: 's', description: 'Seconds outside the blob before a sheep counts as a straggler.', exposed: true },
  { key: 'splitMinSize', category: 'Scoring', label: 'split min size', type: 'int', default: 3, min: 2, max: 8, step: 1, unit: '—', description: 'Min cluster size to count as a real sub-flock.', exposed: true },
  { key: 'clusterDist', category: 'Scoring', label: 'cluster link dist', type: 'float', default: 70, min: 20, max: 160, step: 5, unit: 'px', description: 'Link distance for cluster/split detection.', exposed: false },

  // Objectives (POC-v14 field-objectives.md): optional drive gates in the pasture + special sheep.
  { key: 'driveGateMax', category: 'Objectives', label: 'drive gates (max)', type: 'int', default: 2, min: 0, max: 4, step: 1, unit: '—', description: 'FO1: most drive gates a course can draw (0 = none). None in wave mode.', exposed: true, onChange: 'respawn' },
  { key: 'driveGateChance', category: 'Objectives', label: 'drive gate chance', type: 'float', default: 0.5, min: 0, max: 1, step: 0.05, unit: '—', description: 'FO1: chance each possible drive gate is present on a course.', exposed: true, onChange: 'respawn' },
  { key: 'driveGateWidth', category: 'Objectives', label: 'drive gate gap', type: 'float', default: 90, min: 40, max: 200, step: 5, unit: 'px', description: 'FO1: gap between the two hurdle panels.', exposed: true, onChange: 'respawn' },
  { key: 'driveGatePanel', category: 'Objectives', label: 'drive gate panel', type: 'float', default: 50, min: 20, max: 120, step: 5, unit: 'px', description: 'FO1/FO3: length of each solid hurdle panel.', exposed: true, onChange: 'respawn' },
  { key: 'driveGatePoints', category: 'Objectives', label: 'drive gate points', type: 'int', default: 50, min: 0, max: 1000, step: 10, unit: 'pts', description: "FO2: points per sheep through the gap (once per sheep per gate, either way).", exposed: true },
  { key: 'driveGateMult', category: 'Objectives', label: 'drive gate multiplier', type: 'float', default: 1, min: 0, max: 10, step: 0.5, unit: '×', description: "FO7 (POC-v15): when every sheep still being worked has been through a gate, the multiplier on every later crossing rises by this for the rest of the run.", exposed: true },
  // Bulls (owner 2026-11-18, POC-v17): 0..bullMax large black bulls wander a pasture. To the sheep a bull is a rock with a wider berth; nothing moves the bull.
  { key: 'bullMax', category: 'Obstacles', label: 'bulls (most)', type: 'int', default: 3, min: 0, max: 6, step: 1, unit: 'bulls', description: 'B1: the most bulls a pasture can have wandering in it. Each of these slots holds a bull with `bull chance`, so a field has 0..this many. 0 = no bulls (and a course identical to the pre-bull sim). Never on a competition course.', exposed: true, onChange: 'respawn' },
  { key: 'bullChance', category: 'Obstacles', label: 'bull chance', type: 'float', default: 0.4, min: 0, max: 1, step: 0.05, unit: '—', description: 'B1: chance each of the `bulls (most)` slots holds a bull on a given course. At 0.4 with 3 slots: no bull on about 1 field in 5, one on 2 in 5, two on 3 in 10, three on 1 in 15.', exposed: true, onChange: 'respawn' },
  { key: 'bullRadius', category: 'Obstacles', label: 'bull size', type: 'float', default: 13, min: 8, max: 40, step: 1, unit: 'px', description: 'B2: radius of the solid disc a bull occupies (he is drawn about twice this long). A sheep is 12 px long.', exposed: true, onChange: 'respawn' },
  { key: 'bullBerth', category: 'Obstacles', label: 'bull berth', type: 'float', default: 14, min: 0, max: 80, step: 1, unit: 'px', description: 'B3: how much MORE room sheep give a bull than a rock — added to both `obstacle range` (push-off) and `look-ahead` (sidestep) for bulls only.', exposed: true },
  { key: 'bullSpeed', category: 'Obstacles', label: 'bull pace', type: 'float', default: 16, min: 0, max: 60, step: 1, unit: 'px/s', description: 'B4: a bull\'s amble between grazing spots (a grazing sheep drifts at 15, a walking one does 60). 0 = the bulls stand where they were put.', exposed: true },
  { key: 'bullTurnRate', category: 'Obstacles', label: 'bull turn rate', type: 'float', default: 1.2, min: 0.2, max: 6, step: 0.1, unit: 'rad/s', description: 'B4: how fast a bull swings round to face where he is going. He slows while he turns and only strides out once he is facing it.', exposed: true },
  { key: 'bullGrazeMin', category: 'Obstacles', label: 'bull graze min', type: 'float', default: 3, min: 0, max: 60, step: 0.5, unit: 's', description: 'B4: shortest time a bull stands grazing before he ambles to a new spot.', exposed: true },
  { key: 'bullGrazeMax', category: 'Obstacles', label: 'bull graze max', type: 'float', default: 10, min: 0, max: 120, step: 0.5, unit: 's', description: 'B4: longest time a bull stands grazing before he ambles to a new spot.', exposed: true },
  // Competition course (owner 2026-11-18): a clean field — no obstacles — with 4–6 drive gates on a REQUIRED path, taken in order, then the pen.
  { key: 'course', category: 'Objectives', label: 'course', type: 'enum', options: ['pasture', 'competition'], default: 'pasture', unit: '—', description: 'CC1: `pasture` = the open course (obstacles OR optional drive gates, never both) · `competition` = a clean field with numbered drive gates the whole flock must take in order before the pen opens. Set by the page, not a dial. No competition course in wave mode.', exposed: false, onChange: 'respawn' },
  { key: 'compGatesMin', category: 'Objectives', label: 'competition gates (min)', type: 'int', default: 4, min: 1, max: 8, step: 1, unit: '—', description: 'CC2: fewest gates on a competition course.', exposed: true, onChange: 'respawn' },
  { key: 'compGatesMax', category: 'Objectives', label: 'competition gates (max)', type: 'int', default: 6, min: 1, max: 8, step: 1, unit: '—', description: 'CC2: most gates on a competition course.', exposed: true, onChange: 'respawn' },
  { key: 'compLegMin', category: 'Objectives', label: 'competition leg (min)', type: 'float', default: 190, min: 120, max: 400, step: 10, unit: 'px', description: 'CC2: shortest leg of the required path (start → gate → gate → pen).', exposed: true, onChange: 'respawn' },
  { key: 'compTurnMax', category: 'Objectives', label: 'competition turn (max)', type: 'float', default: 100, min: 30, max: 170, step: 5, unit: '°', description: 'CC2: sharpest turn the required path may make at a gate.', exposed: true, onChange: 'respawn' },
  { key: 'specials', category: 'Objectives', label: 'special sheep', type: 'boolean', default: true, unit: '—', description: 'FO4–FO6: whether a course may carry a golden ewe, a lamb with its mother and a stubborn ram (each rolls independently, at most one of each).', exposed: true, onChange: 'respawn' },
  { key: 'specialsEachMin', category: 'Objectives', label: 'specials of each kind (min)', type: 'int', default: 0, min: 0, max: 6, step: 1, unit: '—', description: 'Sheep Jerky (owner 2026-11-20): with `specials of each kind (max)` above 0 the flock carries at least this many of EVERY special kind instead of rolling for one of each.', exposed: true, onChange: 'respawn' },
  { key: 'specialsEachMax', category: 'Objectives', label: 'specials of each kind (max)', type: 'int', default: 0, min: 0, max: 6, step: 1, unit: '—', description: 'Sheep Jerky: the most of every special kind a flock carries (each kind draws its own count from min..max). 0 = off: each kind rolls its chance, at most one of each.', exposed: true, onChange: 'respawn' },
  { key: 'goldenChance', category: 'Objectives', label: 'golden ewe chance', type: 'float', default: 0.35, min: 0, max: 1, step: 0.05, unit: '—', description: 'FO4: chance a course has a golden ewe.', exposed: true, onChange: 'respawn' },
  { key: 'goldenMult', category: 'Objectives', label: 'golden ewe worth', type: 'float', default: 5, min: 1, max: 20, step: 0.5, unit: '×', description: 'FO4: her worth as a multiple of an ordinary sheep (stacks with calm and the stream multiplier, owner Q81).', exposed: true },
  { key: 'lambChance', category: 'Objectives', label: 'lamb chance', type: 'float', default: 0.35, min: 0, max: 1, step: 0.05, unit: '—', description: 'FO5: chance a course has a lamb and its mother.', exposed: true, onChange: 'respawn' },
  { key: 'lambMult', category: 'Objectives', label: 'lamb worth', type: 'float', default: 3, min: 1, max: 20, step: 0.5, unit: '×', description: 'FO5: the lamb\'s worth when it goes through right behind its mother (within the stream window).', exposed: true },
  { key: 'lambFollow', category: 'Objectives', label: 'lamb follow', type: 'float', default: 1.5, min: 0, max: 6, step: 0.1, unit: '—', description: 'FO5: strength of the lamb\'s pull toward its mother (toward the gate once she is penned).', exposed: true },
  { key: 'ramChance', category: 'Objectives', label: 'ram chance', type: 'float', default: 0.25, min: 0, max: 1, step: 0.05, unit: '—', description: 'FO6: chance a course has a stubborn ram.', exposed: true, onChange: 'respawn' },
  { key: 'ramMult', category: 'Objectives', label: 'ram worth', type: 'float', default: 3, min: 1, max: 20, step: 0.5, unit: '×', description: 'FO6: the ram\'s worth as a multiple of an ordinary sheep.', exposed: true },
  { key: 'ramFleeScale', category: 'Objectives', label: 'ram flee scale', type: 'float', default: 0.6, min: 0, max: 1, step: 0.05, unit: '—', description: 'FO6: how much of the dog\'s pressure the ram feels.', exposed: true },
  { key: 'ramSpeedScale', category: 'Objectives', label: 'ram speed scale', type: 'float', default: 0.85, min: 0.3, max: 1, step: 0.05, unit: '—', description: 'FO6: the ram\'s top speed as a fraction of a sheep\'s.', exposed: true },
  { key: 'ramStandDist', category: 'Objectives', label: 'ram stand distance', type: 'float', default: 60, min: 0, max: 200, step: 5, unit: 'px', description: 'FO6 (owner Q84): an advancing dog inside this distance makes the ram stop and face him.', exposed: true },
  { key: 'ramStandRelease', category: 'Objectives', label: 'ram release distance', type: 'float', default: 110, min: 0, max: 300, step: 5, unit: 'px', description: 'FO6: the ram gives way again once the dog is beyond this distance.', exposed: true },
  { key: 'ramStandWait', category: 'Objectives', label: 'ram stand wait', type: 'float', default: 2, min: 0, max: 10, step: 0.5, unit: 's', description: 'FO6: a dog lying down this long also makes a standing ram give way (and he will not stand again for as long).', exposed: true },
  { key: 'ramYieldWait', category: 'Objectives', label: 'ram yield wait', type: 'float', default: 1, min: 0, max: 10, step: 0.25, unit: 's', description: 'FO6 (owner 2026-11-18): a dog on a direct walk-on facing a standing ram for this long makes him turn and trot off.', exposed: true },
  { key: 'ramYieldDur', category: 'Objectives', label: 'ram yield trot', type: 'float', default: 3, min: 0, max: 10, step: 0.5, unit: 's', description: 'FO6 (owner 2026-11-18): how long the ram slow-trots away from the dog once he yields (pace = `slow trot speed`); he will not stand again until `ram stand wait` after that.', exposed: true },
  { key: 'heelNipReach', category: 'Objectives', label: 'heel nip reach', type: 'float', default: 150, min: 0, max: 400, step: 10, unit: 'px', description: 'Heel nip (owner 2026-11-18): the dog dives at a sheep that is standing him off (the ram on his stand, or any sheep that has held its ground for `stand-off wait`) no further than this from him. Nobody standing in reach → no nip, and the pad hides the button.', exposed: true },
  { key: 'heelNipDur', category: 'Objectives', label: 'heel nip flee', type: 'float', default: 2.5, min: 0, max: 10, step: 0.5, unit: 's', description: 'Heel nip: how long the nipped sheep runs flat out from the dog; a ram will not stand again until `ram stand wait` after that.', exposed: true },
  { key: 'standOffWait', category: 'Objectives', label: 'stand-off wait', type: 'float', default: 1, min: 0.25, max: 10, step: 0.25, unit: 's', description: 'Heel nip (owner 2026-11-20): any sheep inside `heel nip reach` of a working dog (a drive, a shove, a stand) that feels him close to its limit and still has not moved for this long is standing him off: the pad offers the nip, and a ram near enough takes his stand.', exposed: true },
  { key: 'standoffPeriod', category: 'Objectives', label: 'stand-off bar period', type: 'float', default: 1.6, min: 0, max: 6, step: 0.1, unit: 's', description: 'The stand-off game (owner 2026-11-21): a ram standing the dog off inside `heel nip reach` starts a timing game. The bar sweeps feint (0) → nip (100) and back in this long; the heel-nip press reads it. 0 = no game: the ram is nipped like any other sheep.', exposed: true },
  { key: 'standoffNipAt', category: 'Objectives', label: 'stand-off nip from', type: 'float', default: 95, min: 0, max: 100, step: 1, unit: '%', description: 'The stand-off game: a press with the bar at or above this is a NIP: the dog bites the ram\'s heel and he runs flat out for `heel nip flee`.', exposed: true },
  { key: 'standoffStompAt', category: 'Objectives', label: 'stand-off stomp from', type: 'float', default: 75, min: 0, max: 100, step: 1, unit: '%', description: 'The stand-off game: a press from here up to `stand-off nip from` is a STOMP: a near miss, the ram stamps, the dog backs off and walks on to him again (`stand-off back-off`, `stand-off rematch chance`). This is where the band starts when the game does; it grows down to `stand-off stomp from, close` as the dog creeps in. Below it is a FEINT: the ram turns and trots off for `ram yield trot`.', exposed: true },
  { key: 'standoffStompNear', category: 'Objectives', label: 'stand-off stomp from, close', type: 'float', default: 50, min: 0, max: 100, step: 1, unit: '%', description: 'The stand-off game (owner 2026-11-21): the stomp band grows as the dog creeps in: it starts at `stand-off stomp from` and, by the time he has stopped (`stand-off creep to`), starts here. The nip band does not move.', exposed: true },
  { key: 'standoffStompRush', category: 'Objectives', label: 'stand-off stomp rush', type: 'float', default: 40, min: 0, max: 400, step: 5, unit: '%/s', description: 'The stand-off game (owner 2026-11-21): once the dog has crept all the way in, the stomp band grows on down the bar this fast, from `stand-off stomp from, close` to `stand-off stomp floor`. If it gets there with no press, the ram stomps. 0 = it stays where it is.', exposed: true },
  { key: 'standoffStompFloor', category: 'Objectives', label: 'stand-off stomp floor', type: 'float', default: 10, min: 0, max: 100, step: 1, unit: '%', description: 'The stand-off game: where the rushing stomp band ends, and the ram stomps.', exposed: true },
  { key: 'standoffBold', category: 'Objectives', label: 'stand-off boldness effect', type: 'float', default: 0.5, min: 0, max: 2, step: 0.05, unit: '—', description: 'The stand-off game (owner 2026-11-21): the ram\'s own boldness sizes his stomp band. A ram of `boldness mean` plays the bar as set; for every 0.5 he is bolder, the band is this much wider (a fraction of its width, at the start and close in alike) and rushes to the auto-stomp point this much faster; a meeker ram the other way. The factor is kept between ×0.25 and ×2. 0 = every ram the same.', exposed: true },
  { key: 'standoffStressSpeed', category: 'Objectives', label: 'stand-off stress speed', type: 'float', default: 1, min: 0, max: 4, step: 0.1, unit: '—', description: 'The stand-off game (owner 2026-11-21): the ram\'s stress drives the bar. It sweeps 1 + this × his stress (0–1, as it is that instant) times as fast as `stand-off bar period` says, so a fully stressed ram\'s bar is twice as fast at 1. 0 = the stress does nothing.', exposed: true },
  { key: 'standoffRunHalf', category: 'Objectives', label: 'stand-off run half-life', type: 'float', default: 0.6, min: 0.1, max: 5, step: 0.1, unit: 's', description: 'The stand-off game (owner 2026-11-21): a nip once the stomp band is rushing makes the ram bolt (the panic sprint), an early nip sends him off at the full trot, a feint at the slow trot. Each burst halves in speed every this long and is over once it is under half a walk.', exposed: true },
  { key: 'standoffBoldLoss', category: 'Objectives', label: 'stand-off boldness kept', type: 'float', default: 0.5, min: 0, max: 1, step: 0.05, unit: '×', description: 'The stand-off game (owner 2026-11-21): a ram sent off by a nip or a feint keeps this share of his boldness for the rest of the run (a half).', exposed: true },
  { key: 'standoffBackoff', category: 'Objectives', label: 'stand-off back-off', type: 'float', default: 20, min: 0, max: 200, step: 5, unit: 'px', description: 'The stand-off game (owner 2026-11-21): a stomp is a near miss. The dog gets off the ram, back to this far outside his `interaction radius`, then walks straight back on to him.', exposed: true },
  { key: 'standoffRandomStart', category: 'Objectives', label: 'stand-off random start', type: 'boolean', default: true, unit: '—', description: 'The stand-off game (owner 2026-11-21): each bar starts at a random point of its sweep, going either way. Off = it always starts at 0 (feint), going up.', exposed: true },
  { key: 'standoffStompJump', category: 'Objectives', label: 'stand-off stomp jump', type: 'float', default: 10, min: 0, max: 60, step: 1, unit: 'px', description: 'The stand-off game (owner 2026-11-21): when the ram stomps he rears up on his hind legs and jumps this far at the dog, landing on all four, as the dog gets off him. 0 = he rears and comes down where he stood.', exposed: true },
  { key: 'standoffStompJumpT', category: 'Objectives', label: 'stand-off stomp jump time', type: 'float', default: 0.6, min: 0.1, max: 3, step: 0.05, unit: 's', description: 'The stand-off game: how long the ram\'s stomp takes, from rearing up to landing. He is up for the first third, then jumps.', exposed: true },
  { key: 'standoffRematch', category: 'Objectives', label: 'stand-off rematch chance', type: 'float', default: 0.8, min: 0, max: 1, step: 0.05, unit: '—', description: 'The stand-off game: when the dog walks back on to the ram after a stomp, the chance the ram stands him off again (a new bar). Otherwise he bolts, flat out, un-nipped.', exposed: true },
  { key: 'standoffNipPoints', category: 'Objectives', label: 'stand-off nip points', type: 'float', default: 5000, min: 0, max: 50000, step: 500, unit: 'pts', description: 'The stand-off game (owner 2026-11-21): points for a nip that lands.', exposed: true },
  { key: 'standoffStompCost', category: 'Objectives', label: 'stand-off stomp cost', type: 'float', default: 10000, min: 0, max: 50000, step: 500, unit: 'pts', description: 'The stand-off game: points a stomp takes away. The total can go below zero.', exposed: true },
  { key: 'standoffFeintCost', category: 'Objectives', label: 'stand-off feint cost', type: 'float', default: 1000, min: 0, max: 50000, step: 100, unit: 'pts', description: 'The stand-off game: points a feint (the ram is driven away un-nipped; no press in time counts too) takes away.', exposed: true },
  { key: 'standoffTimeout', category: 'Objectives', label: 'stand-off timeout', type: 'float', default: 8, min: 1, max: 60, step: 1, unit: 's', description: 'The stand-off game: no press for this long counts as a feint.', exposed: true },
  { key: 'standoffShow', category: 'Objectives', label: 'stand-off result hold', type: 'float', default: 0.9, min: 0, max: 5, step: 0.1, unit: 's', description: 'The stand-off game: how long a result is held (the camera stays close) before the game ends, or after a stomp starts again.', exposed: true },
  { key: 'standoffGap', category: 'Objectives', label: 'stand-off gap', type: 'float', default: 2, min: 0, max: 30, step: 0.5, unit: 's', description: 'The stand-off game: no new game starts for this long after one ends.', exposed: true },
  { key: 'interactionRadius', category: 'Objectives', label: 'interaction radius', type: 'float', default: 40, min: 5, max: 200, step: 5, unit: 'px', description: 'The dog\'s interaction radius (owner 2026-11-21): a lamb, black sheep, bellwether or yearling inside this distance of the dog triggers its interaction with him (`FlockSim.interaction`): the camera closes in on the pair and the sheep is rooted for `interaction hold`, then it must leave the radius before it can trigger again. It is also where Take This brings the dog to a golden ewe before her turn starts. Every kind has its own start rule (`startsLamb`, `startsBlack`, … in flock.ts). The ram\'s does not use this radius: his stand-off starts inside `stand-off start radius` (half the pressure radius) while he is standing the dog off (`startsRam`).', exposed: true },
  { key: 'interactionHold', category: 'Objectives', label: 'interaction hold', type: 'float', default: 1.5, min: 0.2, max: 10, step: 0.1, unit: 's', description: 'How long a special sheep with no game of its own yet is held, close up, when it triggers the dog\'s interaction radius.', exposed: true },
  { key: 'standoffStartFrac', category: 'Objectives', label: 'stand-off start radius', type: 'float', default: 0.5, min: 0.1, max: 1, step: 0.05, unit: '× R_flee', description: 'The stand-off game (owner 2026-11-21): a ram standing the dog off starts it once he is inside this share of the dog\'s pressure radius (half of it: 60 px). The dog then closes quickly to `stand-off start distance` and the ceremony begins there.', exposed: true },
  { key: 'standoffStartLens', category: 'Objectives', label: 'stand-off start distance', type: 'float', default: 3, min: 0, max: 10, step: 0.5, unit: '× L', description: 'The stand-off game (owner 2026-11-21): a dog nearer the ram than this many body lengths when a game starts is put back to this distance. The game itself does not start until the ram is inside the dog\'s `interaction radius`.', exposed: true },
  { key: 'standoffCreepTo', category: 'Objectives', label: 'stand-off creep to', type: 'float', default: 17, min: 0, max: 120, step: 1, unit: 'px', description: 'The stand-off game: the dog creeps in on the ram, crouched, until he is this far from him, and stays crouched there until the press. In px (it was body lengths, `standoffCreepLens`, until the owner set 17 px on 2026-11-21).', exposed: true },
  { key: 'standoffCreep', category: 'Objectives', label: 'stand-off creep speed', type: 'float', default: 6, min: 0, max: 60, step: 1, unit: 'px/s', description: 'The stand-off game: how fast the dog creeps in on the ram.', exposed: true },
  { key: 'flockKind', category: 'Objectives', label: 'flock kind', type: 'enum', options: ['mixed', 'golden', 'lamb', 'ram', 'black', 'bell', 'yearling'], default: 'mixed', unit: '—', description: 'The one-kind games (owner 2026-11-21; Standoff City is `ram`): every sheep in the flock is this special kind. `lamb` is a flock of ewes with a lamb beside each. `mixed` = the ordinary flock, specials by `special sheep`.', exposed: true, onChange: 'respawn' },
  { key: 'targetKind', category: 'Objectives', label: 'target kind', type: 'enum', options: ['none', 'golden', 'lamb', 'black', 'yearling'], default: 'none', unit: '—', description: 'The target games (owner 2026-11-21: Gold Rush, The Nursery, Black Sheep Row, Skittish Flats): the run is over, and won, when every sheep of this kind still on its feet is penned, whatever else is still out. `none` = the ordinary rule: the whole flock.', exposed: true },
  { key: 'targetStrayCost', category: 'Objectives', label: 'target stray cost', type: 'float', default: 10000, min: 0, max: 200000, step: 1000, unit: 'pts', description: 'The target games: points taken away for every sheep penned that is not the `target kind`. It still pays its own crossing.', exposed: true },
  { key: 'flockKindCount', category: 'Objectives', label: 'flock kind count', type: 'int', default: 0, min: 0, max: 60, step: 1, unit: '—', description: 'The one-kind games (owner 2026-11-21): above 0, only this many sheep are the `flock kind`, picked at random, and the rest are ordinary ewes (Black Sheep Row and Skittish Flats: 5 of 30). 0 = every sheep is that kind. It does nothing for `lamb`.', exposed: true, onChange: 'respawn' },
  { key: 'takeThisRadiusFrac', category: 'Objectives', label: 'take this radius', type: 'float', default: 2 / 3, min: 0.1, max: 1.5, step: 0.05, unit: '× R_flee', description: 'Take This (owner 2026-11-21): the pad offers Take This while a golden ewe is inside this fraction of the dog\'s pressure radius (`R_flee`): two thirds of it, 80 px. The gold ring round the dog shows it.', exposed: true },
  { key: 'takeThisSpeed', category: 'Objectives', label: 'take this speed', type: 'float', default: 70, min: 10, max: 200, step: 5, unit: 'px/s', description: 'Take This (owner 2026-11-21): while a golden ewe is inside the take this radius (`take this radius`) the pad offers Take This. Pressed, she turns to face him and holds, and he goes straight in on her at this speed; inside `interaction radius` her interaction starts. A golden ewe no longer triggers it just by being inside that radius.', exposed: true },
  { key: 'takeThisTimeout', category: 'Objectives', label: 'take this timeout', type: 'float', default: 6, min: 1, max: 30, step: 0.5, unit: 's', description: 'Take This: if he has not reached her in this long (something is in the way) it is called off and she is let go.', exposed: true },
  { key: 'goldTurnShotLens', category: 'Objectives', label: 'turn shot radius', type: 'float', default: 3.5, min: 1.5, max: 8, step: 0.25, unit: '× L', description: 'The turn (owner 2026-11-21): the golden ewe\'s game, started by Take This. The view goes over the top of her with this many body lengths of ground each way (3.5 is about two dog lengths: the dog model is nearly two sheep long), and the dog holds in the corner of that shot nearest him.', exposed: true },
  { key: 'goldTurnPeriod', category: 'Objectives', label: 'turn ring period', type: 'float', default: 1.25, min: 0.3, max: 6, step: 0.1, unit: 's', description: 'The turn: a marker goes round the ring about the golden ewe once in this long, from a random point, either way. Press Turn with it on the green. Her stress makes it faster: see `turn stress speed`.', exposed: true },
  { key: 'goldTurnStressSpeed', category: 'Objectives', label: 'turn stress speed', type: 'float', default: 1, min: 0, max: 4, step: 0.1, unit: '—', description: 'The turn (owner 2026-11-21): the golden ewe\'s stress drives the marker. It goes round 1 + this × her stress (0–1: the higher of her stress that instant and her stress lately) times as fast as `turn ring period` says, so a fully worked-up ewe\'s marker is twice as fast at 1. 0 = her stress does nothing.', exposed: true },
  { key: 'goldTurnGreenFrac', category: 'Objectives', label: 'turn green share', type: 'float', default: 0.15, min: 0.02, max: 1, step: 0.01, unit: '—', description: 'The turn: how much of the ring is green (the rest is red). The green arc is centred on the way away from her herdlet.', exposed: true },
  { key: 'goldTurnBoltDur', category: 'Objectives', label: 'turn bolt', type: 'float', default: 4, min: 0, max: 30, step: 0.5, unit: 's', description: 'The turn: pressed on the red, she bolts at her herdlet and on through it, flat out, for this long. The herd does what it does by its own rules.', exposed: true },
  { key: 'goldTurnPoints', category: 'Objectives', label: 'turn points', type: 'float', default: 10000, min: 0, max: 100000, step: 500, unit: 'pts', description: 'The turn (owner 2026-11-21): points for a press on the green (a successful Take This).', exposed: true },
  { key: 'lambTurnPoints', category: 'Objectives', label: 'lamb turn points', type: 'float', default: 50000, min: 0, max: 1000000, step: 5000, unit: 'pts', description: 'The turn (owner 2026-11-21): points for taking a lamb. Its game has two rings to hit: after the first the marker turns back and the green moves.', exposed: true },
  { key: 'blackTurnPoints', category: 'Objectives', label: 'black sheep turn points', type: 'float', default: 100000, min: 0, max: 1000000, step: 5000, unit: 'pts', description: 'The turn (owner 2026-11-21): points for taking a black sheep. Her game has three rings to hit, the marker turning back and the green moving after each.', exposed: true },
  { key: 'yearlingTurnPoints', category: 'Objectives', label: 'yearling turn points', type: 'float', default: 200000, min: 0, max: 1000000, step: 5000, unit: 'pts', description: 'The turn (owner 2026-11-21): points for taking a yearling. Her game has four rings to hit, the marker going either way at random and the green moving for each.', exposed: true },
  { key: 'turnBoltQuick', category: 'Objectives', label: 'turn quick bolt', type: 'float', default: 1.5, min: 0, max: 10, step: 0.1, unit: 's', description: 'The turn (owner 2026-11-21): a lamb, black sheep or yearling whose game is lost (a press on the red in any cycle, or no press) bolts back at her group for this long, flat out at first and dying away to her own pace over it. The golden ewe\'s bolt is `turn bolt`.', exposed: true },
  { key: 'goldTurnCost', category: 'Objectives', label: 'turn bolt cost', type: 'float', default: 50000, min: 0, max: 200000, step: 1000, unit: 'pts', description: 'The turn (owner 2026-11-21): points a failure takes away, whichever kind\'s game it is (a press on the red, or no press: she bolts). The total can go below zero.', exposed: true },
  { key: 'goldTurnTimeout', category: 'Objectives', label: 'turn timeout', type: 'float', default: 8, min: 1, max: 60, step: 1, unit: 's', description: 'The turn: no press for this long and she bolts.', exposed: true },
  { key: 'goldTurnShow', category: 'Objectives', label: 'turn result hold', type: 'float', default: 1.2, min: 0, max: 5, step: 0.1, unit: 's', description: 'The turn: how long the result is held (the view stays over the spot and the dog in his corner) before the game ends.', exposed: true },
  { key: 'takeAwayReach', category: 'Objectives', label: 'take: others within', type: 'float', default: 200, min: 50, max: 1000, step: 10, unit: 'px', description: 'Entering a take (owner 2026-11-21): the dog circles to the side of what he has taken that faces the other sheep and eases it away from them. The other sheep that count are those within this distance of it (all the others if none are that near).', exposed: true },
  { key: 'takeDriveFrac', category: 'Objectives', label: 'take this drive gap', type: 'float', default: 0.6, min: 0.3, max: 0.95, step: 0.05, unit: '× R_flee', description: 'Take This (owner 2026-11-21): while the dog has a golden ewe taken, a drive (walk on, easy) trails her no further off than this share of his pressure radius (72 px), so she is not let out of it, where the take would drop.', exposed: true },
  { key: 'getInFlat', category: 'Objectives', label: 'get in: how flat', type: 'float', default: 1.6, min: 1, max: 5, step: 0.1, unit: '× depth', description: 'Get In (owner 2026-11-21): the pad offers Get In while the dog is near a group flat enough to split. Flatness is the group\'s length over its depth: 1 for a round group, which cannot be split. The dog\'s pressure flattens a group into a wall; at this much or more the offer comes up.', exposed: true },
  { key: 'getInMinSide', category: 'Objectives', label: 'get in: least each side', type: 'int', default: 2, min: 1, max: 20, step: 1, unit: 'sheep', description: 'Get In: the cut leaves at least this many sheep on each side, so a group of fewer than twice this cannot be split.', exposed: true },
  { key: 'getInMinGroup', category: 'Objectives', label: 'get in: group over', type: 'int', default: 15, min: 0, max: 100, step: 1, unit: 'sheep', description: 'Get In (owner 2026-11-21): a group the dog has NOT taken is only split while it has MORE than this many sheep and one of them is inside his pressure radius (`R_flee`). The entire herd in one group is never split.', exposed: true },
  { key: 'takeTheseMax', category: 'Objectives', label: 'take these: at most', type: 'int', default: 20, min: 1, max: 200, step: 1, unit: 'sheep', description: 'Take These / Take Those (owner 2026-11-21): only a group of this many sheep or fewer can be taken. A bigger one has to be split first (Get In).', exposed: true },
  { key: 'getInTakenMax', category: 'Objectives', label: 'get in: taken group over', type: 'int', default: 10, min: 0, max: 100, step: 1, unit: 'sheep', description: 'Get In: a group the dog has taken (Take These) is only split again while it has MORE than this many sheep. At this size or under there is no Get In on it: take its special sheep (Take This), not the group.', exposed: true },
  { key: 'getInSpeed', category: 'Objectives', label: 'get in speed', type: 'float', default: 165, min: 50, max: 300, step: 5, unit: 'px/s', description: 'Get In: the dog\'s pace to the weak spot of the wall and across it (his flanking pace is `dogVMax`).', exposed: true },
  { key: 'getInPast', category: 'Objectives', label: 'get in: how far through', type: 'float', default: 80, min: 0, max: 200, step: 5, unit: 'px', description: 'Get In: how far beyond the weak spot the dog runs, across the wall, before he drops.', exposed: true },
  { key: 'getInPause', category: 'Objectives', label: 'get in: pause to choose', type: 'float', default: 2, min: 0, max: 10, step: 0.25, unit: 's', description: 'Get In (owner 2026-11-21): the moment the dog is in the gap the whole field holds still for this long, so the player can choose Take These or Take Those. A take, or any command, ends it at once.', exposed: true },
  { key: 'getInHold', category: 'Objectives', label: 'get in: split lasts', type: 'float', default: 6, min: 1, max: 30, step: 0.5, unit: 's', description: 'Get In: once the dog is in the gap, Take These and Take Those are offered on the two sides for this long. Untaken, the split lapses and the sides are one group again if they are still together.', exposed: true },
  { key: 'getInTimeout', category: 'Objectives', label: 'get in timeout', type: 'float', default: 4, min: 1, max: 30, step: 0.5, unit: 's', description: 'Get In: if the dog has not got across in this long (something is in the way) the run is called off.', exposed: true },
  { key: 'spawnGroupLarge', category: 'Objectives', label: 'fixed groups: large', type: 'int', default: 0, min: 0, max: 60, step: 1, unit: '—', description: 'Gold Rush (owner 2026-11-21): with any of the three `fixed groups` sizes above 0 the flock is not drawn from `herd size` and `max group size`: it spawns as exactly these groups (a size of 0 leaves that group out), each spread a little wider the bigger it is. This is the large one.', exposed: true, onChange: 'respawn' },
  { key: 'spawnGroupMedium', category: 'Objectives', label: 'fixed groups: medium', type: 'int', default: 0, min: 0, max: 60, step: 1, unit: '—', description: 'Gold Rush: the medium fixed group (see `fixed groups: large`).', exposed: true, onChange: 'respawn' },
  { key: 'spawnGroupSmall', category: 'Objectives', label: 'fixed groups: small', type: 'int', default: 0, min: 0, max: 60, step: 1, unit: '—', description: 'Gold Rush: the small fixed group (see `fixed groups: large`).', exposed: true, onChange: 'respawn' },
  { key: 'goldenPerGroup', category: 'Objectives', label: 'golden ewes per group', type: 'int', default: 0, min: 0, max: 5, step: 1, unit: '—', description: 'Gold Rush (owner 2026-11-21): above 0, every spawn group has this many golden ewes in it (a seeded pick) and the rest of the flock is ordinary ewes; no other special is rolled. 0 = off.', exposed: true, onChange: 'respawn' },
  { key: 'blackChance', category: 'Objectives', label: 'black sheep chance', type: 'float', default: 0.3, min: 0, max: 1, step: 0.05, unit: '—', description: "FO8: chance a course has a black sheep.", exposed: true, onChange: 'respawn' },
  { key: 'blackMult', category: 'Objectives', label: 'black sheep worth', type: 'float', default: 2, min: 1, max: 20, step: 0.5, unit: '×', description: "FO8: her worth as a multiple of an ordinary sheep.", exposed: true },
  { key: 'blackThreatScale', category: 'Objectives', label: 'black sheep nerves', type: 'float', default: 1.5, min: 1, max: 4, step: 0.1, unit: '×', description: "FO8: how much more of the dog's pressure she feels — she startles sooner.", exposed: true },
  { key: 'blackSpookRadius', category: 'Objectives', label: 'black sheep spook radius', type: 'float', default: 70, min: 0, max: 300, step: 5, unit: 'px', description: "FO8: while she panics, sheep inside this distance of her are spooked too.", exposed: true },
  { key: 'blackSpookThreat', category: 'Objectives', label: 'black sheep spook', type: 'float', default: 0.6, min: 0, max: 2, step: 0.05, unit: '—', description: "FO8: threat a sheep right beside her takes while she panics (fades to 0 at the radius).", exposed: true },
  { key: 'bellChance', category: 'Objectives', label: 'bellwether chance', type: 'float', default: 0.3, min: 0, max: 1, step: 0.05, unit: '—', description: "FO9: chance a course has a bellwether.", exposed: true, onChange: 'respawn' },
  { key: 'bellMult', category: 'Objectives', label: 'bellwether worth', type: 'float', default: 3, min: 1, max: 20, step: 0.5, unit: '×', description: "FO9: her worth when she is the FIRST sheep through the pen gate.", exposed: true },
  { key: 'bellRadius', category: 'Objectives', label: 'bellwether reach', type: 'float', default: 120, min: 0, max: 400, step: 5, unit: 'px', description: "FO9: alert sheep inside this distance of her follow her.", exposed: true },
  { key: 'bellWeight', category: 'Objectives', label: 'bellwether pull', type: 'float', default: 4, min: 0, max: 20, step: 0.5, unit: '—', description: "FO9: how many ordinary neighbours she counts for in a nearby sheep's cohesion and alignment.", exposed: true },
  { key: 'yearlingChance', category: 'Objectives', label: 'yearling chance', type: 'float', default: 0.3, min: 0, max: 1, step: 0.05, unit: '—', description: "FO10: chance a course has a skittish yearling.", exposed: true, onChange: 'respawn' },
  { key: 'yearlingMult', category: 'Objectives', label: 'yearling worth', type: 'float', default: 3, min: 1, max: 20, step: 0.5, unit: '×', description: "FO10: her worth when penned CALM or PERFECT.", exposed: true },
  { key: 'yearlingFlightScale', category: 'Objectives', label: 'yearling flight distance', type: 'float', default: 1.6, min: 1, max: 4, step: 0.1, unit: '×', description: "FO10: her flee radius as a multiple of the flock's.", exposed: true },
  { key: 'yearlingSize', category: 'Objectives', label: 'yearling size', type: 'float', default: 0.8, min: 0.3, max: 1.5, step: 0.05, unit: '×', description: "FO10: her drawn size beside an ordinary sheep.", exposed: true },
  { key: 'sideObjectiveCount', category: 'Objectives', label: 'side objectives', type: 'int', default: 2, min: 0, max: 4, step: 1, unit: '—', description: "FO11: side objectives a course states (0 = none). None in wave mode.", exposed: true, onChange: 'respawn' },
  { key: 'multSideObjective', category: 'Objectives', label: 'side objective ×', type: 'float', default: 1.25, min: 1, max: 10, step: 0.1, unit: '×', description: "FO11: end multiplier per side objective met on a won run.", exposed: true },

  // Modes (POC-v14 replay-modes.md): course / daily are the same game with a different best-score key; waves is the arcade clock.
  { key: 'mode', category: 'Modes', label: 'mode', type: 'enum', options: ['course', 'daily', 'waves'], default: 'course', unit: '—', description: 'RM4/RM5: `course` = one flock against par · `daily` = the same, on the seed for today\'s date · `waves` = a countdown clock, a little time per sheep penned, and a new larger flock every time the pen fills.', exposed: true, onChange: 'respawn' },
  { key: 'waveClock', category: 'Modes', label: 'wave clock', type: 'float', default: 90, min: 10, max: 600, step: 5, unit: 's', description: 'RM5: starting time on the wave-mode clock.', exposed: true, onChange: 'respawn' },
  { key: 'waveSecsPerSheep', category: 'Modes', label: 'wave time per sheep', type: 'float', default: 3, min: 0, max: 30, step: 0.5, unit: 's', description: 'RM5: time added per sheep penned.', exposed: true },
  { key: 'waveClockMax', category: 'Modes', label: 'wave clock cap', type: 'float', default: 120, min: 10, max: 900, step: 5, unit: 's', description: 'RM5: most time the clock can hold.', exposed: true },
  { key: 'waveSheepStart', category: 'Modes', label: 'wave first flock', type: 'int', default: 8, min: 1, max: 150, step: 1, unit: '—', description: 'RM5: flock size of the first wave (the `herd size` slider is ignored in wave mode).', exposed: true, onChange: 'respawn' },
  { key: 'waveGrowth', category: 'Modes', label: 'wave growth', type: 'int', default: 2, min: 0, max: 20, step: 1, unit: '—', description: 'RM5 (owner Q89): extra sheep each wave.', exposed: true },
  { key: 'waveSheepMax', category: 'Modes', label: 'wave flock cap', type: 'int', default: 40, min: 1, max: 150, step: 1, unit: '—', description: 'RM5: largest flock a wave can reach.', exposed: true },
  { key: 'historyMax', category: 'Modes', label: 'history length', type: 'int', default: 20, min: 0, max: 200, step: 1, unit: 'runs', description: "RC1: finished runs kept in the saved history.", exposed: true },
  { key: 'bandSmallMax', category: 'Modes', label: 'small flock up to', type: 'int', default: 30, min: 1, max: 150, step: 1, unit: 'sheep', description: "RC2: largest flock that counts as SMALL for the saved bests.", exposed: true },
  { key: 'bandMediumMax', category: 'Modes', label: 'medium flock up to', type: 'int', default: 80, min: 1, max: 150, step: 1, unit: 'sheep', description: "RC2: largest flock that counts as MEDIUM (larger is LARGE).", exposed: true },

  // Debug (render toggles — never exported)
  { key: 'debug.eye', category: 'Debug', label: 'flee cone + R_flee', type: 'boolean', default: true, unit: '—', description: 'Draw the dog\'s gaze cone and flee radius.', exposed: true, export: false },
  { key: 'debug.velocity', category: 'Debug', label: 'velocity vectors', type: 'boolean', default: false, unit: '—', description: 'Draw per-sheep velocity arrows.', exposed: true, export: false },
  { key: 'debug.neighbors', category: 'Debug', label: 'neighbor links', type: 'boolean', default: false, unit: '—', description: 'Draw alignment-neighbor links.', exposed: true, export: false },
  { key: 'debug.gcm', category: 'Debug', label: 'flock GCM', type: 'boolean', default: false, unit: '—', description: 'Draw the flock\'s center of mass.', exposed: true, export: false },
  { key: 'debug.dogTarget', category: 'Debug', label: 'dog target', type: 'boolean', default: false, unit: '—', description: 'Draw the dog\'s current steering target.', exposed: true, export: false },
  { key: 'debug.gateZone', category: 'Debug', label: 'gate approach zone', type: 'boolean', default: false, unit: '—', description: 'Draw the G1 commitment zone around the gate mouth.', exposed: true, export: false },
  { key: 'debug.gateAttract', category: 'Debug', label: 'gate attraction area', type: 'boolean', default: true, unit: '—', description: 'POC-v9 V1: light-blue transparent overlay of the gate\'s draw area (G2 `gate attraction radius`; the inner disc is full pull, inside half the radius) — the gate\'s counterpart of the dog\'s presence overlay.', exposed: true, export: false },
  { key: 'debug.spawnHoles', category: 'Debug', label: 'spawn holes / focus', type: 'boolean', default: false, unit: '—', description: 'POC-v5: outline the whole-pasture archetype\'s empty patches (F6) and the weighted archetype\'s core disc (F7) as drawn at spawn.', exposed: true, export: false },
  { key: 'debug.state', category: 'Debug', label: 'collect / drive', type: 'boolean', default: false, unit: '—', description: 'Label the dog\'s current collect/drive state.', exposed: true, export: false },
  { key: 'debug.flockOutline', category: 'Debug', label: 'flock outline', type: 'boolean', default: true, unit: '—', description: 'Dotted outline around the working flock — the HERD PERIMETER LINE: its convex hull offset outward by `perimeter margin` (Dog). Since the 2026-08-22 touch-up this is the line the flanking dog tracks.', exposed: true, export: false },
  { key: 'debug.outlineMarkers', category: 'Debug', label: 'outline markers', type: 'boolean', default: true, unit: '—', description: 'Number the outline\'s corners and side midpoints, 1 = nearest the gate, then clockwise.', exposed: true, export: false },
  { key: 'debug.dogTrack', category: 'Debug', label: 'dog flank track', type: 'boolean', default: true, unit: '—', description: 'POC-v6 C8: highlights the herd perimeter line (hull + `perimeter margin`) in the dog\'s colour while he flanks — since the 2026-08-22 touch-up it IS his track, so the dashes sit on the dotted outline.', exposed: true, export: false },

  // Sim (structural — read-only, except the F4 seed pair)
  { key: 'randomSeedOnLoad', category: 'Sim', label: 'random seed on load', type: 'boolean', default: true, unit: '—', description: 'F4 (POC-v5): draw a fresh PRNG seed on every page load, so each load is a new course. Off = boot with the pinned `seed` below (tuning / regression). Boot-time only.', exposed: true },
  { key: 'seed', category: 'Sim', label: 'PRNG seed', type: 'int', default: 1337, unit: '—', description: 'Seed of the current course. Same seed → same gate, same spawn layout, sheep for sheep (F1/F4). Type a seed to re-lay that course; Reset run replays it, Reseed → new flock draws a new one. Exported so a pasted defaults file reproduces the course when `random seed on load` is off.', exposed: true, onChange: 'respawn' },
  { key: 'dt', category: 'Sim', label: 'fixed timestep', type: 'float', default: 1 / 60, unit: 's', description: 'Fixed simulation step (1/60 s).', exposed: false },
  { key: 'maxFrameDelta', category: 'Sim', label: 'max frame delta', type: 'float', default: 0.25, unit: 's', description: 'Clamp on real elapsed time to prevent spiral-of-death.', exposed: false },
]

// Resolve a (possibly dotted) key against an object → [holder, finalProp].
export function settingTarget(obj: any, key: any, create: any) {
  const path = key.split('.')
  for (let i = 0; i < path.length - 1; i++) {
    if (create && !(path[i] in obj)) obj[path[i]] = {}
    obj = obj[path[i]]
  }
  return [obj, path[path.length - 1]]
}

// The plain `params` object §1 consumes — reduced from the schema, with each
// default OVERRIDDEN by `sheep-defaults.json.js` (SHEEP_DEFAULTS) when the key
// is present there (P9/Q2). Missing file → schema defaults; unknown keys in
// the file → one console warning (typo guard). Overrides land before `sim` is
// constructed, so no hook replay is needed.
export function buildParams(settings: any) {
  const o = typeof SHEEP_DEFAULTS !== 'undefined' ? SHEEP_DEFAULTS : {}
  if (typeof SHEEP_DEFAULTS === 'undefined')
    console.warn('[sheep-poc] sheep-defaults.json.js missing — using schema defaults')
  const known = new Set(settings.map((e: any) => e.key))
  const unknown = Object.keys(o).filter((k) => !known.has(k) && k !== 'levers') // `levers` = lever positions (UI state, POC-v5 Q17)
  if (unknown.length)
    console.warn('[sheep-poc] sheep-defaults.json.js: unknown keys ignored: ' + unknown.join(', '))
  const p = {}
  for (const e of settings) {
    const [holder, prop] = settingTarget(p, e.key, true)
    let v = e.key in o ? o[e.key] : e.default
    if (e.type === 'enum' && !e.options.includes(v)) {
      console.warn('[sheep-poc] sheep-defaults.json.js: ' + e.key + ' = ' + JSON.stringify(v) + ' is not one of ' + e.options.join('/') + ' — using ' + e.default)
      v = e.default
    }
    holder[prop] = e.type === 'point' ? { ...v } : v
  }
  return p
}
export const params = buildParams(SETTINGS)

// ============================================================================
// Tuning levers (POC-v5 P4) — §0 DATA + PURE FUNCTIONS. A lever is a named
// 0–1 dial that writes a family of raw params along a hand-authored curve
// (`[at0, at0.5, at1]`, piecewise-linear through the anchor). The 0.5 column
// IS the shipped default — copied from sheep-defaults.json.js, never invented;
// `assertLevers()` refuses to boot quietly if that stops being true.
// Stamp-and-release: a lever writes its params once and records the stamp; a
// raw param hand-edited afterwards simply wins and the lever reads (modified).
// §1 SIM never sees any of this — it still receives the plain `params` object.
// Source: brainstorming/lever-model.md (2026-08-18) · spec/POC-v5/tuning-levers.md
// ============================================================================
export const LEVERS: any[] = [
  // ---- dog-behavior ----
  { key: 'dogPresence', domain: 'dog-behavior', label: 'Presence', blurb: 'How much threat he radiates at all.',
    ends: { 0: 'a dog the sheep barely mind', 1: 'a dog that empties the field' },
    params: { R_flee: [70, 120, 200], ambient: [0.05, 0.2, 0.45], coneK: [4, 2, 1.2], driveConeExt: [0.25, 0.5, 0.8], lieDownBlock: [0.6, 1, 1.6],
      lieDownIntensity: [0.15, 0.3, 0.55], postureRange: [0.4, 0.6, 0.85], dogAvoidRadius: [25, 45, 80] } },
  { key: 'dogStandoff', domain: 'dog-behavior', label: 'Standoff', blurb: 'How much room he gives the flock.',
    ends: { 0: 'works right on top of them, quick and darty', 1: 'works from a long way off, steady and unhurried' },
    params: { dogVMax: [150, 110, 95], walkOnSpeedFrac: [1.05, 0.85, 0.7], easySpeedFrac: [0.6, 0.5, 0.4], perimeterMargin: [28, 56, 84], fenceSeekReach: [48, 72, 120], R_drive: [95, 140, 220], R_driveMin: [42, 55, 90], driveTrailGap: [35, 60, 90] } },
  { key: 'dogSweep', domain: 'dog-behavior', label: 'Sweep', blurb: 'The shape of his flank.',
    ends: { 0: 'tight and economical', 1: 'a big, deliberate, wide sweep' },
    params: { flankConeDeg: [30, 45, 62], flankAdvance: [1.8, 1, 0.5], flankOvershootDeg: [0, 0, 60], flankHandoffDeg: [45, 30, 15], fenceSeekBias: [0.25, 0.6, 0.9] } },
  { key: 'dogTouch', domain: 'dog-behavior', label: 'Touch', blurb: 'The character of his hands at the gate.',
    ends: { 0: 'soft, patient, long presses', 1: 'sharp, punchy, insistent' },
    params: { shoveMult: [1.2, 1.5, 2], shoveDur: [1.2, 0.8, 0.5], shoveDecay: [0.9, 0.5, 0.3], barkMult: [1.6, 2, 2.8], barkDur: [0.7, 0.4, 0.25], barkDecay: [0.5, 0.3, 0.2],
      leanMult: [1.1, 1.2, 1.45], leanDur: [2.2, 1.5, 1], leanDecay: [0.8, 0.5, 0.35], stallSpeed: [4, 8, 14], stallDwell: [2.5, 1.5, 0.8] } },
  // ---- sheep-behavior ----
  { key: 'sheepNerve', domain: 'sheep-behavior', label: 'Nerve', blurb: 'How readily they react to threat they can feel.',
    ends: { 0: 'stoic, hard to move', 1: 'hair-trigger' },
    params: { boldMean: [0.55, 0.3, 0.12], boldnessTheta: [0.85, 0.5, 0.25], panicThreshold: [0.9, 0.7, 0.4], panicMult: [1.2, 1.4, 2], w_flee: [1.1, 2, 3.2], w_avoid: [0.15, 0.4, 0.8], vMax: [70, 90, 115] } },
  { key: 'sheepCohesion', domain: 'sheep-behavior', label: 'Cohesion', blurb: 'Jelly stiffness. Above ~0.75 expect rule A4 (no global blob) to break — a different game, not a defect.',
    ends: { 0: 'loose scatter with no flock body', 1: 'one tight blob that moves as a unit' },
    params: { w_coh: [0.4, 1, 2], cohN: [5, 10, 16], cohScale: [55, 100, 140], w_sep: [2.2, 1.5, 1], r_sep: [26, 18, 12], minSep: [6, 4, 3], w_align: [0.08, 0.3, 0.5], r_align: [22, 36, 55] } },
  { key: 'sheepRestlessness', domain: 'sheep-behavior', label: 'Restlessness', blurb: 'How fast a gathered flock comes undone — the time-pressure lever (B2).',
    ends: { 0: 'statues; a gather stays gathered', 1: 'never settles; every gather dissolves behind you' },
    params: { grazeSpeed: [6, 15, 30], idleSpeedCap: [10, 25, 45], grazeStepEvery: [9, 4, 1.5], grazeStepLen: [5, 12, 24], wandererFrac: [0.03, 0.12, 0.3],
      calmDelay: [12, 3, 1.5], crowdTolerance: [6, 2, 0], w_graze: [0.12, 0.3, 0.6], wanderTurn: [0.6, 1.5, 3], idleCohRadius: [90, 60, 40] } },
  { key: 'sheepCharacter', domain: 'sheep-behavior', label: 'Character', blurb: 'How much individuals differ from the average.',
    ends: { 0: 'eighty identical sheep', 1: 'a flock full of individuals, oddballs guaranteed' },
    params: { boldSd: [0.04, 0.22, 0.38], dartBoldness: [0.95, 0.8, 0.62], protestProb: [0.2, 0.6, 0.95], protestDur: [0.12, 0.3, 0.55] } },
  // ---- pasture-builder (respawn on move, Q15) ----
  { key: 'pastureScale', domain: 'pasture-builder', label: 'Scale', blurb: 'How big a job is this. Radii do NOT rescale (Q13) — a bigger field is a harder job.', respawn: true,
    ends: { 0: 'a nursery pen with a handful of sheep', 1: 'a wide open trial field with a full flock' },
    params: { canvasW: [800, 1120, 1500], canvasH: [520, 720, 960], fenceInset: [40, 56, 80], sheepCount: [18, 80, 150], w_fence: [1.7, 1.5, 1.3], r_fence: [34, 30, 26] } },
  { key: 'pastureGate', domain: 'pasture-builder', label: 'Gate', blurb: 'How punishing the mouth is.', respawn: true,
    ends: { 0: 'a barn door', 1: 'a needle' },
    params: { gateWidth: [60, 42, 24], gateCornerMargin: [160, 80, 45], gateApproachR: [100, 60, 30], w_through: [3.2, 2, 1.1], crushRadius: [30, 40, 55],
      gateAttractR: [140, 100, 60], w_gateAttract: [1.8, 1.2, 0.7], gateFollowR: [40, 30, 22], gateFollowDecay: [0.75, 0.6, 0.45] } },
  { key: 'pastureApproach', domain: 'pasture-builder', label: 'Approach', blurb: 'How far the course makes you work. Owns the POC-v5 spawn-archetype params at their anchor (Q27) — it does not bias WHICH archetype is drawn.', respawn: true,
    ends: { 0: 'spawn on the gate\'s doorstep in tidy lumps', 1: 'spawn far along the fence, scattered wide' },
    params: { spawnGateOffset: [90, 200, 420], spawnDepth: [80, 140, 250], clusterSpread: [12, 24, 45], clusterMinGap: [60, 120, 240], clusterSizeMax: [16, 10, 4],
      // POC-v5 spawn layouts (F6–F8): anchor-only profiles until a /sheep tune pass authors endpoints
      spawnGateClear: [120, 120, 120], holeCountMin: [2, 2, 2], holeCountMax: [5, 5, 5], holeRadiusMin: [70, 70, 70], holeRadiusMax: [180, 180, 180],
      holeLobes: [3, 3, 3], focusShare: [0.75, 0.75, 0.75], focusRadius: [150, 150, 150], focusGapScale: [0.5, 0.5, 0.5] } },
  { key: 'pastureClutter', domain: 'pasture-builder', label: 'Clutter', blurb: 'How much stands in the way (owner Q67, 2026-11-14): how many stands / rocks, how big, and how tight the lanes between them. Moves both the exact count and the top of the random range, so it works in either mode.', respawn: true,
    ends: { 0: 'bare grass, nothing to go round', 1: 'a wooded, rocky pasture with tight lanes' },
    params: { obstacleFreq: [0, 2, 12], obstacleRangeMax: [0, 24, 60], obstacleGroupMax: [1, 3, 5], obstacleRadiusMin: [14, 20, 30], obstacleRadiusMax: [30, 46, 70], obstacleMinGap: [90, 60, 36] } },
  { key: 'pastureStrictness', domain: 'pasture-builder', label: 'Strictness', blurb: 'How much the course asks for before it pays (POC-v14: re-pointed from the old penalty weights at the count-up bonuses) — how calm is calm, how tight is a stream, how generous is par.', respawn: false,
    ends: { 0: 'generous — bonuses come easily', 1: 'championship trial — every bonus is earned' },
    params: { penCalmStress: [0.3, 0.15, 0.08], penPerfectStress: [0.06, 0.03, 0.015], comboWindow: [2.5, 1.5, 1], comboWindowMin: [0.7, 0.4, 0.25], parBase: [70, 45, 30], parPerSheep: [5, 3, 2] } }, // stress + window anchors retuned 2026-11-17 from measured driven runs
]
export const LEVER_DOMAINS = [
  { key: 'dog-behavior', title: 'Dog' }, { key: 'sheep-behavior', title: 'Sheep' }, { key: 'pasture-builder', title: 'Pasture' },
]
// POC-v15 scoring vocabulary (pure data — the sim decides, the pages only draw).
// SC19: named awards and their rarity · VH7: shepherd ranks, lowest first ·
// FO11: the side-objective pool (`needs` = what the course must have).
export const AWARDS = [
  { name: 'Quiet Hand', rarity: 'common' }, { name: 'Straight as a Die', rarity: 'common' }, { name: 'Photo Finish', rarity: 'common' }, { name: 'Gatekeeper', rarity: 'common' },
  { name: 'Not a Hair Out of Place', rarity: 'rare' }, { name: 'Never Sat', rarity: 'rare' }, { name: 'Steady Away', rarity: 'rare' }, { name: 'Full Purse', rarity: 'rare' },
  { name: 'Sunday Stroll', rarity: 'legendary' }, { name: 'Nobody Ran', rarity: 'legendary' }, { name: 'Not a Word Wasted', rarity: 'legendary' },
]
export const RANKS = ['Lost Tourist', 'Farmhand', 'Drover', 'Shepherd', 'Head Shepherd', 'Trial Champion', 'One Dude and His Dog'] // top rank renamed by the owner 2026-11-18 (was One Man and His Dog)
export const RANK_KEYS = ['rankFarmhand', 'rankDrover', 'rankShepherd', 'rankHeadShepherd', 'rankChampion', 'rankOneMan']
export const JACKPOTS = [
  { id: 'file', label: 'Perfect file' }, { id: 'onego', label: 'One go' }, { id: 'frenzy', label: 'Frenzy' }, { id: 'finisher', label: 'Last sheep' },
]
export const SPECIAL_KINDS = [
  { id: 'golden', label: 'Golden ewe' }, { id: 'lamb', label: 'Lamb' }, { id: 'ram', label: 'Stubborn ram' },
  { id: 'black', label: 'Black sheep' }, { id: 'bell', label: 'Bellwether' }, { id: 'yearling', label: 'Skittish yearling' },
]
export const SIDE_OBJECTIVES = [
  { id: 'last_golden', needs: 'golden', label: 'Save the best for last', hint: 'pen the golden ewe last' },
  { id: 'lead_bell', needs: 'bell', label: 'Lead them in', hint: 'pen the bellwether first' },
  { id: 'gates', needs: 'gate', label: 'Through the gates', hint: 'take the whole flock through every drive gate' },
  { id: 'no_rush', label: 'No rush', hint: 'pen no sheep RUSHED' },
  { id: 'long_file', label: 'Long file', hint: 'one chain of at least half the flock' },
  { id: 'few_words', label: 'Few words', hint: 'win within the Quiet Hand command allowance' },
  { id: 'on_feet', label: 'On your feet', hint: 'win without a lie-down' },
  { id: 'spotless', label: 'Spotless', hint: 'win with no strikes' },
]
export const SIDE_OBJECTIVES_AT_WIN = new Set(['no_rush', 'few_words', 'on_feet', 'spotless']) // still open at a win → met

// Everything a lever does NOT own, with the reason — the ownership assertion
// requires levered ∪ not-levered === SETTINGS exactly (no key unclaimed).
export const LEVER_NOT_LEVERED: Record<string, string[]> = {
  superseded: ['fenceX', 'gateY', 'spawnMinX', 'spawnMaxX', 'R_orbit', 'omega', 'driveShrink', 'flankStandoff', 'postureConeK'], // (standBlock was removed outright in POC-v6 — nothing referenced it)
  derived: ['goal', 'clusterSizeMin', 'heelIntensity'], // heelIntensity fixed at 0 by rule A7
  substrate: ['L', 'damping', 'accelScale', 'dt', 'maxFrameDelta', 'fenceSeekRamp', 'parkFade', 'driveCloseRate', 'driveBackoffRate', 'flankCornerFrom'], // smoothing widths / rule thresholds, not feel dials (flankCornerFrom: owner Q46 — 0, always corner-first)
  draws: ['seed', 'randomSeedOnLoad', 'spawnLayout'], // a draw, not a dial (F4/F5)
  judging: ['lineNorm', 'T_straggle', 'splitMinSize', 'clusterDist', 'crushThreshold', 'crushSustain'], // the parked fourth domain
  parked: ['backTime', 'backSpeedFrac', 'backHold', 'backMaxFrac', 'flankWideMult', 'steadySpeedFrac', 'eyeFadeIn', 'barkRadius', 'barkSpike', 'barkBurst', 'shoveTime', 'shoveSpeedFrac', 'shovePress', 'standConeExt', 'standPress', 'easyConeDeg', 'easyConeExt', 'lieConeDeg', 'lieConeExt', 'trotGroupMin', 'trotAlignMin', 'trotMoveSpeed', 'trotTriggerProb', 'trotBoltProb', 'trotLeadCount', 'trotFollowR', 'trotSpeedMult', 'w_trot', 'trotDecayMin', 'trotDecayMax', 'trotDecayRamp', 'trotFenceStop', 'trotReverseDeg', 'flankEasySpeedFrac', 'downConeOffsetDeg',
    'walkSpeed', 'trotSlowSpeed', 'trotDriveDelay', 'trotPressMin', 'trotPressFrac', 'trotTurnWindow', 'trotTurnProb', 'trotMaxDur', 'trotRest', 'trotWindDown', 'gateConeGrow', 'gateConeDeg', 'gateConeMax'], // POC-v9 + v10 (owner 2026-08-24) — anchored at their defaults until a /sheep tune pass authors lever endpoints
  obstacles: ['obstacleRandom', 'obstacleLowShare', 'obstacleRockFrac', 'obstacleRockScale', 'w_obstacle', 'obstacleLook', 'r_obstacle', 'obstacleSplit', 'obstacleCover', 'obstacleCoverEdge', 'bullMax', 'bullChance', 'bullRadius', 'bullBerth', 'bullSpeed', 'bullTurnRate', 'bullGrazeMin', 'bullGrazeMax'], // owner 2026-11-14 (+ bulls, POC-v17) — a mode switch, the shape of the draw, and the feel dials; count / size / gaps belong to Pasture · Clutter (Q67)
  scoring: ['penPoints', 'penCalmPoints', 'penPerfectPoints', 'penStressMemory', 'condPanicDrain', 'condTrotDrain', 'condRecover', 'condFloor', 'comboTightenAt', 'strikeMax', 'strikePanics', 'panicRearm', 'fenceSlamSpeed', 'strikeCooldown', 'parPointsPerSec',
    'multFullFlock', 'multClean', 'multAllCalm', 'multAwardCommon', 'multAwardRare', 'multAwardLegendary', 'multOneGo', 'perfectFileMin', 'frenzyEvery', 'frenzySecs', 'frenzyExtend', 'frenzyMax', 'finisherPoints',
    'quietHandBase', 'quietHandPerSheep', 'lineOnDist', 'lineAwardShare', 'photoFinishSecs', 'fullPurseShare', 'wolfPoints', 'rankFarmhand', 'rankDrover', 'rankShepherd', 'rankHeadShepherd', 'rankChampion', 'rankOneMan',
    'gradeA', 'gradeStep', 'gradeCalmCredit', 'safetyPanicCost'], // POC-v14 / v15 point values, rates and verdict bands — proposals until a /sheep tune pass (the bonus THRESHOLDS belong to Pasture · Strictness)
  objectives: ['course', 'compGatesMin', 'compGatesMax', 'compLegMin', 'compTurnMax', 'driveGateMax', 'driveGateChance', 'driveGateWidth', 'driveGatePanel', 'driveGatePoints', 'driveGateMult', 'specials', 'specialsEachMin', 'specialsEachMax', 'targetKind', 'targetStrayCost', 'flockKindCount', 'goldenChance', 'goldenMult', 'lambChance', 'lambMult', 'lambFollow', 'ramChance', 'ramMult', 'ramFleeScale', 'ramSpeedScale', 'ramStandDist', 'ramStandRelease', 'ramStandWait', 'ramYieldWait', 'ramYieldDur', 'heelNipReach', 'heelNipDur', 'standOffWait', 'standoffPeriod', 'standoffNipAt', 'standoffStompAt', 'standoffStompNear', 'standoffStompRush', 'standoffBold', 'standoffStressSpeed', 'standoffStompFloor', 'standoffStartFrac', 'standoffRunHalf', 'standoffBoldLoss', 'standoffBackoff', 'standoffRandomStart', 'standoffStompJump', 'standoffStompJumpT', 'standoffRematch', 'standoffNipPoints', 'standoffStompCost', 'standoffFeintCost', 'standoffTimeout', 'standoffShow', 'standoffGap', 'interactionRadius', 'interactionHold', 'standoffStartLens', 'standoffCreepTo', 'standoffCreep', 'flockKind', 'takeThisRadiusFrac', 'takeThisSpeed', 'takeThisTimeout', 'takeAwayReach', 'takeDriveFrac', 'getInFlat', 'getInMinSide', 'getInMinGroup', 'takeTheseMax', 'getInTakenMax', 'getInSpeed', 'getInPast', 'getInPause', 'getInHold', 'getInTimeout', 'goldTurnShotLens', 'goldTurnPeriod', 'goldTurnGreenFrac', 'goldTurnStressSpeed', 'goldTurnBoltDur', 'lambTurnPoints', 'blackTurnPoints', 'yearlingTurnPoints', 'turnBoltQuick', 'goldTurnPoints', 'goldTurnCost', 'goldTurnTimeout', 'goldTurnShow', 'spawnGroupLarge', 'spawnGroupMedium', 'spawnGroupSmall', 'goldenPerGroup',
    'blackChance', 'blackMult', 'blackThreatScale', 'blackSpookRadius', 'blackSpookThreat', 'bellChance', 'bellMult', 'bellRadius', 'bellWeight', 'yearlingChance', 'yearlingMult', 'yearlingFlightScale', 'yearlingSize', 'sideObjectiveCount', 'multSideObjective'], // POC-v14 field objectives + POC-v15 (FO7–FO11)
  modes: ['mode', 'waveClock', 'waveSecsPerSheep', 'waveClockMax', 'waveSheepStart', 'waveGrowth', 'waveSheepMax', 'historyMax', 'bandSmallMax', 'bandMediumMax'], // POC-v14 replay modes + POC-v15 records — a mode switch and the arcade clock
  // plus every `debug.*` render toggle
}
export const SETTING_BY_KEY: Record<string, any> = Object.fromEntries(SETTINGS.map((e) => [e.key, e]))
export const LEVER_BY_KEY: Record<string, any> = Object.fromEntries(LEVERS.map((L) => [L.key, L]))
export const LEVER_OWNER: Record<string, string> = {} // raw param key → lever key
for (const L of LEVERS) for (const pk of Object.keys(L.params)) LEVER_OWNER[pk] = L.key

// Piecewise-linear through the anchor; t = 0.5 returns the middle EXACTLY.
export function resolveLever(t: any, [a, m, b]: any) {
  if (t === 0.5) return m
  return t < 0.5 ? a + (m - a) * (t / 0.5) : m + (b - m) * ((t - 0.5) / 0.5)
}
// The schema is authoritative for type, range and step: clamp into [min, max],
// ints round, floats snap to the step grid (mode: round | floor | ceil — the
// guards snap toward the safe side). Never widens a slider's range.
export function coerceSetting(e: any, v: any, mode = 'round') {
  if (e.min !== undefined) v = Math.max(e.min, Math.min(e.max, v))
  const snap = mode === 'floor' ? Math.floor : mode === 'ceil' ? Math.ceil : Math.round
  if (e.type === 'int') return snap(v)
  if (e.step) {
    const base = e.min !== undefined ? e.min : 0
    v = +(base + snap((v - base) / e.step - (mode === 'round' ? 0 : 1e-9 * (mode === 'floor' ? -1 : 1))) * e.step).toFixed(6)
  }
  return v
}
export const getParam = (key: any) => { const [h, p] = settingTarget(params, key, false); return h[p] }
export const setParam = (key: any, v: any) => { const [h, p] = settingTarget(params, key, false); h[p] = v }

export const leverState: { pos: Record<string, number>; stamped: Record<string, any>; limitedBy: Record<string, string[]> } = { pos: {}, stamped: {}, limitedBy: {} }
for (const L of LEVERS) leverState.pos[L.key] = 0.5
// Q17: positions persist in the defaults file as UI state; raw params stay the
// truth. Loaded positions are stamped WITHOUT writing, so a position that
// disagrees with the file's raw values simply reads (modified) after boot.
export function initLeverState(defaults: any) {
  const saved = defaults && typeof defaults.levers === 'object' ? defaults.levers : {}
  for (const L of LEVERS) {
    const t = +saved[L.key]
    leverState.pos[L.key] = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 0.5
    for (const [pk, prof] of Object.entries(L.params)) leverState.stamped[pk] = coerceSetting(SETTING_BY_KEY[pk], resolveLever(leverState.pos[L.key], prof))
  }
  applyLeverGuards()
}
// Move a lever: write ITS params only (stamp), then re-run the guards.
// Returns the raw keys it touched (the UI refreshes those controllers).
export function setLever(key: any, t: any) {
  const L = LEVER_BY_KEY[key]
  leverState.pos[key] = Math.max(0, Math.min(1, t))
  const touched: any[] = []
  for (const [pk, prof] of Object.entries(L!.params)) {
    const v = coerceSetting(SETTING_BY_KEY[pk], resolveLever(leverState.pos[key], prof))
    setParam(pk, v); leverState.stamped[pk] = v; touched.push(pk)
  }
  return touched.concat(applyLeverGuards())
}
// A lever is (modified) when any param it owns differs from its stamp.
export function leverModified(L: any) {
  return Object.keys(L.params).some((pk) => pk in leverState.stamped && getParam(pk) !== leverState.stamped[pk])
}
// Cross-lever guards, applied at resolve time (a hand-edit can always land
// underneath them). They read the LIVE value of the other side; the guarded
// param re-derives from its own profile when unmodified, else from its live
// (hand-edited) value — then clamps toward the safe side.
//   G1  driveTrailGap ≤ R_flee / 2      (Standoff limited by Presence)
//   G2  dogVMax ≥ vMax × 1.05           (Standoff limited by Nerve)
export function applyLeverGuards() {
  leverState.limitedBy = {}
  const touched: any[] = []
  const guard = (pk: any, limit: any, mode: any, cmp: any, leverKey: any, byKey: any) => {
    const e = SETTING_BY_KEY[pk], L = LEVER_BY_KEY[leverKey]
    const cur = getParam(pk)
    const base = cur === leverState.stamped[pk] ? coerceSetting(e, resolveLever(leverState.pos[leverKey], L!.params[pk])) : cur
    const want = cmp(base, limit) ? base : coerceSetting(e, limit, mode)
    if (want !== base) leverState.limitedBy[leverKey] = (leverState.limitedBy[leverKey] || []).concat(byKey)
    if (want !== cur) { setParam(pk, want); touched.push(pk) }
    if (cur === leverState.stamped[pk] || want !== cur) leverState.stamped[pk] = want
  }
  guard('driveTrailGap', getParam('R_flee') / 2, 'floor', (v: any, lim: any) => v <= lim, 'dogStandoff', 'dogPresence')
  guard('dogVMax', getParam('vMax') * 1.05, 'ceil', (v: any, lim: any) => v >= lim, 'dogStandoff', 'sheepNerve')
  return touched
}
// Boot assertions — one line each; a failure is a console.error, never silent.
// The anchor is checked against the SCHEMA default (the shipped default the
// profiles were copied from), not the loaded defaults file: a file exported
// with levers off 0.5 (Q17) legitimately carries non-anchor raw values, and
// those surface as (modified) lever names, not as boot errors.
export function assertLevers() {
  const errs: string[] = [], owners: Record<string, any> = {}
  let n = 0, ok = 0
  for (const L of LEVERS) for (const [pk, prof] of Object.entries(L.params)) {
    n++
    const e = SETTING_BY_KEY[pk]
    if (!e) { errs.push(`${L.key}: unknown param ${pk}`); continue }
    if (owners[pk]) errs.push(`${pk} owned by both ${owners[pk]} and ${L.key}`)
    owners[pk] = L.key
    const v = coerceSetting(e, resolveLever(0.5, prof)), cur = e.default
    if (v === cur) ok++; else errs.push(`${L.key}.${pk}: anchor ${v} ≠ shipped (schema) default ${cur}`)
    for (const t of [0, 1]) { const w = resolveLever(t, prof); if (e.min !== undefined && (w < e.min || w > e.max)) errs.push(`${L.key}.${pk}: endpoint ${t} = ${w} outside schema [${e.min}, ${e.max}] (clamped)`) }
  }
  const notLev = new Set(Object.values(LEVER_NOT_LEVERED).flat())
  for (const k of notLev) if (!SETTING_BY_KEY[k]) errs.push(`not-levered list names unknown key ${k}`)
  for (const e of SETTINGS) {
    const isL = !!owners[e.key], isN = notLev.has(e.key) || e.key.startsWith('debug.')
    if (isL && isN) errs.push(`${e.key} is both levered and not-levered`)
    if (!isL && !isN) errs.push(`${e.key} unclaimed — add it to a lever or to LEVER_NOT_LEVERED`)
  }
  const levered = Object.keys(owners).length
  const line = `[levers] anchor ${ok}/${n} exact · ownership ${levered} levered + ${SETTINGS.length - levered} not-levered = ${SETTINGS.length} schema keys`
  if (errs.length) console.error(line + ' · FAILED\n  ' + errs.join('\n  '))
  else console.log(line + ' · OK')
  return errs
}
initLeverState(typeof SHEEP_DEFAULTS !== 'undefined' ? SHEEP_DEFAULTS : null)
assertLevers()

