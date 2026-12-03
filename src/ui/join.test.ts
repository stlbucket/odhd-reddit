import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_HOST } from './host';
import { JOIN_SAID, JoinOffer, type JoinShown } from './join';

beforeAll(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

const tick = () => new Promise((r) => setTimeout(r, 0));

/** An offer on a host that offers the join (or not) and whose joins answer `joins` in turn. */
function offer(may: boolean, joins: boolean[] = []) {
  const painted: JoinShown[] = [];
  let asked = 0;
  const o = new JoinOffer({ mayJoin: () => Promise.resolve(may), join: () => (asked++, Promise.resolve(joins.shift() ?? false)) }, (s) => painted.push(s));
  return { o, painted, asked: () => asked };
}

describe('join the community on the end overlay (plan M13)', () => {
  it('shows no button on the website, on any result', async () => {
    const painted: JoinShown[] = [];
    const o = new JoinOffer(DEFAULT_HOST, (s) => painted.push(s));
    await tick();
    o.result();
    await o.press(); // nothing to press
    expect(painted.every((s) => !s.shown)).toBe(true);
  });

  it('shows none until the host has said it is offered, and none where the asking fails', async () => {
    const { o, painted } = offer(true);
    expect(o.shown.shown).toBe(false);
    await tick();
    expect(o.shown).toEqual({ shown: true, text: 'join the community', disabled: false });
    expect(painted.at(-1)).toEqual(o.shown);
    const failing = new JoinOffer({ mayJoin: () => Promise.reject(new Error('offline')), join: () => Promise.resolve(true) }, () => {});
    await tick();
    expect(failing.shown.shown).toBe(false);
  });

  it('is offered on every finished run until the player joins', async () => {
    const { o } = offer(true);
    await tick();
    for (let run = 0; run < 3; run++) {
      o.result();
      expect(o.shown).toEqual({ shown: true, text: 'join the community', disabled: false });
    }
  });

  it('pressed: it is off while joining, reads joined on that result, and is gone on the next', async () => {
    const { o, painted, asked } = offer(true, [true]);
    await tick();
    o.result();
    const pressed = o.press();
    expect(o.shown).toEqual({ shown: true, text: 'joining…', disabled: true });
    void o.press(); // a second press while joining asks nothing more
    await pressed;
    expect(asked()).toBe(1);
    expect(o.shown).toEqual({ shown: true, text: 'joined', disabled: true });
    expect(painted.at(-1)).toEqual(o.shown);
    o.result();
    expect(o.shown.shown).toBe(false);
    o.result();
    expect(o.shown.shown).toBe(false);
  });

  it('a join that did not go through is told in a popup, with no error, and can be pressed again', async () => {
    const painted: JoinShown[] = [];
    let asked = 0, told = 0;
    const joins = [false, true];
    const o = new JoinOffer({ mayJoin: () => Promise.resolve(true), join: () => (asked++, Promise.resolve(joins.shift() ?? false)) }, (s) => painted.push(s), () => told++);
    await tick();
    o.result();
    await o.press();
    expect(told).toBe(1);
    expect(o.shown).toEqual({ shown: true, text: 'join the community', disabled: false });
    o.result();
    await o.press();
    expect(asked).toBe(2);
    expect(told).toBe(1); // a join that went through tells nothing
    expect(o.shown.text).toBe('joined');
  });

  it('a host whose join throws is told the same way', async () => {
    let told = 0;
    const o = new JoinOffer({ mayJoin: () => Promise.resolve(true), join: () => Promise.reject(new Error('offline')) }, () => {}, () => told++);
    await tick();
    await o.press();
    expect(told).toBe(1);
    expect(o.shown.text).toBe('join the community');
  });

  it('the popup says to join the subreddit directly', () => {
    expect(JOIN_SAID.why).toMatch(/cannot join from inside the game yet/);
    expect(JOIN_SAID.why).toMatch(/join the subreddit directly/);
  });
});
