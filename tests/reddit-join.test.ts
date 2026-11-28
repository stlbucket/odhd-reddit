import { beforeAll, describe, expect, it, vi } from 'vitest';
import { join, joinedKey, mayJoin, memoryJoin } from '../reddit/app/src/server/core/join';
import { join as askJoin, JOIN_URL, mayJoin as askMayJoin } from '../reddit/app/src/host/join';
import { REDDIT_HOST } from '../reddit/app/src/host/reddit-host';

/**
 * Join the community on the server (reddit/docs/plan.md, M13), against a store in memory: reddit/app's core imports
 * nothing from Devvit. The route that hands it Reddit is thin (reddit/app/src/server/routes/join.ts).
 */
const USER = 't2_a';

beforeAll(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

describe('join the community, as the server decides it', () => {
  it('offers it to a player until they have pressed it, and never again after', async () => {
    const store = memoryJoin();
    let subscribed = 0;
    expect(await mayJoin(store, USER)).toBe(true);
    expect(await join(store, USER, () => Promise.resolve(void subscribed++), () => 1234)).toEqual({ ok: true });
    expect(subscribed).toBe(1);
    expect(await mayJoin(store, USER)).toBe(false);
    expect(store.keys()).toEqual([joinedKey(USER)]);
    expect(await store.get('joined:t2_a')).toBe('1234');
    expect(await mayJoin(store, 't2_b')).toBe(true); // each player their own
  });

  it('pressed again it subscribes again, which Reddit ignores for a member, and stays remembered', async () => {
    const store = memoryJoin();
    let subscribed = 0;
    const subscribe = () => Promise.resolve(void subscribed++);
    await join(store, USER, subscribe);
    expect(await join(store, USER, subscribe)).toEqual({ ok: true });
    expect(subscribed).toBe(2);
    expect(await mayJoin(store, USER)).toBe(false);
  });

  it('remembers nothing when Reddit refuses, so it is offered and can be pressed again', async () => {
    const store = memoryJoin();
    expect(await join(store, USER, () => Promise.reject(new Error('no')))).toEqual({ ok: false, reason: 'reddit' });
    expect(store.keys()).toEqual([]);
    expect(await mayJoin(store, USER)).toBe(true);
  });

  it('offers nothing to a visitor who is not logged in, and subscribes nobody', async () => {
    const store = memoryJoin();
    let subscribed = 0;
    expect(await mayJoin(store, undefined)).toBe(false);
    expect(await join(store, undefined, () => Promise.resolve(void subscribed++))).toEqual({ ok: false, reason: 'logged-out' });
    expect(subscribed).toBe(0);
    expect(store.keys()).toEqual([]);
  });
});

describe("Reddit's host asks the server", () => {
  const answers = (body: unknown, ok = true) => {
    const calls: { url: string; method: string }[] = [];
    const fetcher = (url: string, init: { method?: string }) => {
      calls.push({ url, method: init.method ?? 'GET' });
      return Promise.resolve({ ok, json: () => Promise.resolve(body) });
    };
    return { calls, fetcher };
  };

  it('asks /api/subscribe whether the join is offered, and only a plain yes is yes', async () => {
    expect(JOIN_URL).toBe('/api/subscribe');
    const yes = answers({ offer: true });
    expect(await askMayJoin(yes.fetcher)).toBe(true);
    expect(yes.calls).toEqual([{ url: '/api/subscribe', method: 'GET' }]);
    expect(await askMayJoin(answers({ offer: false }).fetcher)).toBe(false);
    expect(await askMayJoin(answers({ offer: 'yes' }).fetcher)).toBe(false);
    expect(await askMayJoin(answers(null).fetcher)).toBe(false);
    expect(await askMayJoin(answers({ offer: true }, false).fetcher)).toBe(false);
    expect(await askMayJoin(() => Promise.reject(new Error('offline')))).toBe(false);
  });

  it('posts to /api/subscribe to join, and says whether it went through', async () => {
    const yes = answers({ ok: true });
    expect(await askJoin(yes.fetcher)).toBe(true);
    expect(yes.calls).toEqual([{ url: '/api/subscribe', method: 'POST' }]);
    expect(await askJoin(answers({ ok: false, reason: 'reddit' }).fetcher)).toBe(false);
    expect(await askJoin(answers({ ok: true }, false).fetcher)).toBe(false);
    expect(await askJoin(() => Promise.reject(new Error('offline')))).toBe(false);
  });

  it("is on Reddit's host", () => {
    expect(typeof REDDIT_HOST.mayJoin).toBe('function');
    expect(typeof REDDIT_HOST.join).toBe('function');
  });
});
