import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MODES, type Mode } from './modes';
import { type Replay, replayRun, type RunInput, type RunLog, SIM_VERSION } from './runlog';
import { Session } from './session';

/** FNV-1a hash of a string as 8 hex digits. */
function fingerprint(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}

const ok = (r: Replay) => {
  if (!r.ok) throw new Error(`replay refused: ${r.message}`);
  return r;
};

/** A player's hands, scripted: a pad command every 45 ticks and every special button now and then, landed or not. */
function play(s: Session, ticks: number): number {
  const pad = ['away', 'walk_on', 'come_by_easy', 'easy', 'lie_down_left', 'walk_on', 'come_by', 'walk_on_drive', 'away_easy', 'stand', 'get_out', 'look_back', 'lie_down'];
  const specials: (() => boolean)[] = [() => s.takeThis(), () => s.turn(), () => s.heelNip(), () => s.getIn(), () => s.takeThese(0), () => s.takeThese(1), () => s.leaveThese(), () => s.leaveIt()];
  let landed = 0;
  for (let k = 0; k < ticks; k++) {
    if (k % 45 === 0) s.issue(pad[(k / 45) % pad.length]!, k % 90 === 0 ? 'bark' : undefined);
    if (k % 20 === 7 && specials[((k - 7) / 20) % specials.length]!()) landed++;
    s.runTicks(1);
  }
  return landed;
}

describe('the run log', () => {
  it('records pad commands as the sim takes them, with the tick they landed on', () => {
    const s = new Session('competition', 7, true);
    s.issue('come_by_easy');
    s.runTicks(10);
    s.issue('walk_on', 'bark');
    s.issue('lie_down_left');
    s.runTicks(5);
    s.issue('away');
    s.takeThese(1);
    s.getIn();
    s.heelNip(); // no stand-off is on: the press never reaches the sim, so it is not an input
    s.finishRun();
    const log = s.runLog();
    expect(log.inputs).toEqual([
      [0, 'cmd', 'come_by', { easy: true }],
      [10, 'cmd', 'walk_on', { impulse: 'bark' }],
      [10, 'cmd', 'lie_down', { side: -1 }],
      [15, 'cmd', 'away'],
      [15, 'takeThese', 1],
      [15, 'getIn'],
      [15, 'finish'],
    ] satisfies RunInput[]);
    expect(log).toMatchObject({ simVersion: SIM_VERSION, mode: 'competition', seed: 7, upright: true, fresh: true, demo: false, tuned: false, ticks: 15 });
    expect(log.claimed).toEqual({ score: s.state().score, penned: 0, finished: true, won: false, bust: false });
    expect(JSON.parse(JSON.stringify(log))).toEqual(log); // plain JSON
    // a copy: the caller cannot reach the session's own record
    log.inputs.length = 0;
    expect(s.runLog().inputs).toHaveLength(7);
  });

  it('starts again whenever a run starts, and only a run on a new sim is fresh', () => {
    const s = new Session('pasture', 3, true);
    s.issue('away');
    s.runTicks(30);
    s.reset(3);
    expect(s.runLog()).toMatchObject({ fresh: true, ticks: 0, inputs: [] });
    s.issue('away');
    s.runTicks(30);
    s.setMode('competition', 4);
    expect(s.runLog()).toMatchObject({ mode: 'competition', seed: 4, fresh: true, ticks: 0, inputs: [] });
    s.runTicks(30);
    s.restart(); // the same sim, re-laid: the loop's tick runs on, the run's tick starts again
    s.runTicks(12);
    s.issue('come_by');
    expect(s.runLog()).toMatchObject({ fresh: false, ticks: 12, inputs: [[0, 'cmd', 'that_ll_do'], [12, 'cmd', 'come_by']] });
    s.setSeed(9);
    expect(s.runLog()).toMatchObject({ seed: 9, fresh: false, ticks: 0, inputs: [[0, 'cmd', 'that_ll_do']] });
  });

  it.each(MODES.filter((m) => m !== 'assault'))('%s: a played run is not marked tuned, on either field', (mode) => {
    for (const upright of [false, true]) {
      const s = new Session(mode, 11, upright);
      play(s, 200);
      expect(s.runLog().tuned).toBe(false);
    }
  });

  it('marks a run played on params changed by hand, and the mark sticks', () => {
    const s = new Session('pasture', 5, true);
    s.runTicks(5);
    const was = s.params.dogSpeed;
    s.params.dogSpeed = 999; // the dev drawer writes into the live params
    expect(s.runLog().tuned).toBe(true);
    s.params.dogSpeed = was;
    expect(s.runLog().tuned).toBe(true);
    s.params.sheepCount = 12; // the herd slider, then a new sim: still not the mode's own course
    s.reset(5);
    expect(s.runLog()).toMatchObject({ fresh: true, tuned: true });
  });
});

describe('replayRun', () => {
  // the two games Reddit has, on its upright field, and the games whose special buttons come up most
  const cases: [Mode, number, number][] = [
    ['competition', 7, 1500],
    ['pasture', 1337, 900],
    ['standoff', 5, 1500],
    ['golden', 12, 1500],
    ['jerky', 21, 900],
  ];
  let landed = 0;
  it.each(cases)('%s seed %i: a recorded run replays to the same positions and score, bit for bit', (mode, seed, ticks) => {
    const s = new Session(mode, seed, true);
    landed += play(s, ticks);
    const log = JSON.parse(JSON.stringify(s.runLog())) as RunLog; // as it would arrive at a server
    const r = ok(replayRun(log));
    expect(r.bodies).toEqual(s.bodies());
    expect(r.result).toEqual(log.claimed);
    expect(r.matches).toBe(true);
    expect(s.sim.run.t).toBeGreaterThan(0);
  }, 30_000);

  it('special buttons landed in those runs, so they are part of what was replayed', () => {
    expect(landed).toBeGreaterThan(0);
  });

  it('a run the demo handler played is marked demo and replays without him', () => {
    const s = new Session('competition', 7, true);
    s.setDemo(true);
    s.runTicks(1200);
    const log = s.runLog();
    expect(log.demo).toBe(true);
    expect(log.inputs.length).toBeGreaterThan(0);
    expect(log.inputs.every((i) => i[1] === 'cmd' || i[1] === 'nip')).toBe(true);
    const r = ok(replayRun(log));
    expect(r.bodies).toEqual(s.bodies());
    expect(r.matches).toBe(true);
  });

  it('an input the log does not have changes the run: the inputs are what is replayed', () => {
    const s = new Session('competition', 7, true);
    play(s, 600);
    const log = s.runLog();
    const cut = { ...log, inputs: log.inputs.slice(0, 3) };
    expect(ok(replayRun(cut)).bodies).not.toEqual(s.bodies());
  });

  it('the F key ends the run in the replay too', () => {
    const s = new Session('competition', 7, true);
    play(s, 300);
    s.finishRun();
    s.runTicks(60);
    const r = ok(replayRun(s.runLog()));
    expect(r.result.finished).toBe(true);
    expect(r.matches).toBe(true);
    expect(r.bodies).toEqual(s.bodies());
  });

  it('reports a claim that is not what the run came to', () => {
    const s = new Session('competition', 7, true);
    play(s, 300);
    const log = s.runLog();
    log.claimed.score += 1000;
    const r = ok(replayRun(log));
    expect(r.matches).toBe(false);
    expect(r.result.score).toBe(log.claimed.score - 1000);
  });

  it('refuses a log of another sim version, a restarted run and a run on changed params', () => {
    const s = new Session('competition', 7, true);
    play(s, 60);
    const log = s.runLog();
    expect(replayRun({ ...log, simVersion: SIM_VERSION + 1 })).toMatchObject({ ok: false, reason: 'version' });
    expect(replayRun({ ...log, fresh: false })).toMatchObject({ ok: false, reason: 'not-fresh' });
    expect(replayRun({ ...log, tuned: true })).toMatchObject({ ok: false, reason: 'tuned' });
    expect(replayRun({ ...log, mode: 'nope' as Mode })).toMatchObject({ ok: false, reason: 'mode' });
    s.restart();
    play(s, 60);
    expect(replayRun(s.runLog())).toMatchObject({ ok: false, reason: 'not-fresh' });
  });
});

/**
 * The guard on SIM_VERSION. `runlog.fixture.json` holds two runs recorded once (the demo handler playing Competition
 * and Pasture on the upright field) and the fingerprint each replays to. A change that makes either play out
 * differently fails here, and the fix is to bump SIM_VERSION and record the fixture again:
 *   UPDATE_RUNLOG_FIXTURE=1 pnpm vitest run src/game/runlog.test.ts
 */
describe('SIM_VERSION', () => {
  const FIXTURE = fileURLToPath(new URL('./runlog.fixture.json', import.meta.url));
  interface Fixture {
    simVersion: number;
    runs: { log: RunLog; fingerprint: string }[];
  }
  const print = (r: Replay) => fingerprint(JSON.stringify([ok(r).bodies, ok(r).result]));

  function record(): Fixture {
    const runs = ([['competition', 7, 6000], ['pasture', 2026, 1800]] as const).map(([mode, seed, cap]) => {
      const s = new Session(mode, seed, true);
      s.setDemo(true);
      while (s.tick < cap && !s.state().finished) s.runTicks(1);
      s.runTicks(60);
      const log = s.runLog();
      return { log, fingerprint: print(replayRun(log)) };
    });
    return { simVersion: SIM_VERSION, runs };
  }

  it('the recorded runs still replay to their fingerprints (if not: bump SIM_VERSION and update the fingerprint)', () => {
    if (process.env.UPDATE_RUNLOG_FIXTURE) writeFileSync(FIXTURE, `${JSON.stringify(record())}\n`);
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Fixture;
    const how = 'bump SIM_VERSION in src/game/runlog.ts and update the fingerprint: UPDATE_RUNLOG_FIXTURE=1 pnpm vitest run src/game/runlog.test.ts';
    expect(fixture.simVersion, `SIM_VERSION is ${SIM_VERSION} but the fixture was recorded on ${fixture.simVersion}: ${how}`).toBe(SIM_VERSION);
    expect(fixture.runs.map((r) => r.log.mode)).toEqual(['competition', 'pasture']);
    for (const { log, fingerprint: want } of fixture.runs) {
      const r = replayRun(log);
      expect(print(r), `the recorded ${log.mode} run no longer replays as it did: the sim changed. ${how}`).toBe(want);
      expect(ok(r).matches, `the recorded ${log.mode} run no longer reaches its score: the sim changed. ${how}`).toBe(true);
    }
  }, 60_000);
});
