/**
 * Join the community (reddit/docs/plan.md, M13): the result's `join the community` button subscribes the player to
 * the subreddit, and the server remembers that they pressed it, so the button is not offered to them again (owner
 * 2026-11-27). Reddit does not tell an app whether a player is a member already, so the press is all there is to go
 * by: a member who joined elsewhere is offered it once, presses, and it goes (Reddit's subscribe does nothing for a
 * member).
 *
 * One Redis key a player, `joined:{userId}`, holding the time of the press in ms. It never expires. A visitor who is
 * not logged in is offered nothing: a join needs an account, and they are offered the login (M14).
 *
 * It imports nothing from Devvit: the store and Reddit's subscribe are handed in, so tests/reddit-join.test.ts and the
 * local preview run the same code against a store in memory. The route that hands it Reddit is ../routes/join.ts.
 */

/** The part of Redis this needs (Devvit's client has these). */
export interface JoinStore {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
}

export const joinedKey = (userId: string): string => `joined:${userId}`;

/** Is the join offered to this asker? Not to a visitor who is not logged in, and not to a player who pressed it. */
export async function mayJoin(store: JoinStore, userId: string | undefined): Promise<boolean> {
  if (!userId) return false;
  return !(await store.get(joinedKey(userId)));
}

/** What `join` answers. `reddit`: Reddit refused or could not be reached; nothing is remembered and it can be pressed again. */
export type JoinAnswer = { ok: true } | { ok: false; reason: 'logged-out' | 'reddit' };

/**
 * The player pressed `join the community`: subscribe them (`subscribe`: Reddit's, as the player) and remember the
 * press. Pressed again, by a member or by a player it is already remembered for, it does the same and harms nothing.
 */
export async function join(store: JoinStore, userId: string | undefined, subscribe: () => Promise<void>, now: () => number = Date.now): Promise<JoinAnswer> {
  if (!userId) return { ok: false, reason: 'logged-out' };
  try {
    await subscribe();
  } catch {
    return { ok: false, reason: 'reddit' };
  }
  await store.set(joinedKey(userId), String(now()));
  return { ok: true };
}

/** A store in memory, for the tests and the local preview. */
export function memoryJoin(): JoinStore & { keys(): string[] } {
  const values = new Map<string, string>();
  return {
    get: (key) => Promise.resolve(values.get(key)),
    set: (key, value) => {
      values.set(key, value);
      return Promise.resolve('OK');
    },
    keys: () => [...values.keys()],
  };
}
