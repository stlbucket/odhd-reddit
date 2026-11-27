import { dayMeta, dayMetaKey, postDataAt, postTitle } from './day';
import type { Daily } from './sim';

/**
 * One post a day (reddit/docs/plan.md, M2). The scheduler, the install trigger and the moderator's "Post today's now"
 * all ask the same thing: see that the UTC day of `now` has its post. The first to ask makes it; anyone asking again
 * that day gets the post there is. A post that was removed or deleted is replaced, on the same day's course (owner
 * 2026-11-27). The new post is pinned and the day before's unpinned.
 *
 * Nothing from Devvit is imported: Reddit and Redis come in as `DailyPostDeps` (the real ones are in ./post.ts), so
 * tools/test-daily-post.mjs runs this in Node against fakes.
 */

/** Whether a post still stands. `unknown`: Reddit could not be asked, so nothing is assumed and nothing is replaced. */
export type PostState = 'live' | 'gone' | 'unknown';

export type DailyPostDeps = {
  /** Make the post and answer its id. */
  submit(title: string, daily: Daily): Promise<string>;
  postState(postId: string): Promise<PostState>;
  pin(postId: string): Promise<void>;
  unpin(postId: string): Promise<void>;
  hGet(key: string, field: string): Promise<string | undefined>;
  /** Sets the field only if the hash has none; answers how many it set (1 or 0). */
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hSet(key: string, fields: Record<string, string>): Promise<unknown>;
  hDel(key: string, fields: string[]): Promise<unknown>;
};

export type DailyPostResult =
  /** A post was made. `replaced` is the removed post it stands in for, if any. */
  | { kind: 'made'; daily: Daily; postId: string; replaced: string | null }
  /** The day has its post already; nothing was made. */
  | { kind: 'already'; daily: Daily; postId: string }
  /** Someone else is making the day's post this moment; nothing was made. */
  | { kind: 'busy'; daily: Daily };

/** The field of `day:{N}:meta` that says a post is being made, holding when (ms). It is deleted once the post is in. */
export const POSTING_FIELD = 'posting';

/** A claim older than this was left by a request that died; the next asker takes it over. Devvit ends a request at 30 s. */
export const CLAIM_STALE_MS = 60_000;

const say = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The day's post that stands, or the id of one that is gone, or neither. */
async function standing(
  deps: DailyPostDeps,
  key: string
): Promise<{ live: string | null; gone: string | null }> {
  const postId = await deps.hGet(key, 'postId');
  if (!postId) return { live: null, gone: null };
  const state = await deps.postState(postId);
  if (state === 'gone') return { live: null, gone: postId };
  if (state === 'unknown') {
    console.warn(
      `[day] post ${postId} could not be looked up, so it is taken to stand and is not replaced`
    );
  }
  return { live: postId, gone: null };
}

export async function ensureDayPost(
  deps: DailyPostDeps,
  now: Date,
  /** Who asks, for the log: `scheduler`, `install` or `menu`. */
  asker: string
): Promise<DailyPostResult> {
  const daily = postDataAt(now);
  const key = dayMetaKey(daily.day);

  const before = await standing(deps, key);
  if (before.live) {
    console.info(
      `[day] ${asker}: day ${daily.day} has its post already, ${before.live}; nothing made`
    );
    return { kind: 'already', daily, postId: before.live };
  }

  // the claim: only one asker at a time gets past here
  const stamp = String(now.getTime());
  if ((await deps.hSetNX(key, POSTING_FIELD, stamp)) !== 1) {
    const held = Number(await deps.hGet(key, POSTING_FIELD));
    if (Number.isFinite(held) && now.getTime() - held < CLAIM_STALE_MS) {
      console.info(
        `[day] ${asker}: day ${daily.day}'s post is being made by another request; nothing made`
      );
      return { kind: 'busy', daily };
    }
    console.warn(
      `[day] ${asker}: a claim on day ${daily.day} was left behind; taking it over`
    );
    await deps.hSet(key, { [POSTING_FIELD]: stamp });
  }

  let postId: string;
  let replaced: string | null;
  try {
    // whoever held the claim before may have finished between the first look and the claim
    const after = await standing(deps, key);
    if (after.live) {
      await deps.hDel(key, [POSTING_FIELD]);
      console.info(
        `[day] ${asker}: day ${daily.day} has its post already, ${after.live}; nothing made`
      );
      return { kind: 'already', daily, postId: after.live };
    }
    replaced = after.gone;
    postId = await deps.submit(postTitle(daily), daily);
  } catch (error) {
    await deps.hDel(key, [POSTING_FIELD]).catch(() => {});
    throw error;
  }
  console.info(
    `[day] ${asker}: post ${postId} made for day ${daily.day}: pasture seed ${daily.pasture.seed}, ${daily.pasture.sheep} sheep` +
      (replaced ? `; it replaces ${replaced}, which is gone` : '')
  );

  try {
    await deps.hSet(key, dayMeta(daily, postId));
  } catch (error) {
    // the post exists and carries its day; what is missing is the server's note of it, so a later asker may post again
    console.error(
      `[day] the meta of day ${daily.day} was not written: ${say(error)}`
    );
  }
  await deps.hDel(key, [POSTING_FIELD]).catch(() => {});

  // pinning is a nicety: the post stands whether or not it works
  try {
    const yesterday = await deps.hGet(dayMetaKey(daily.day - 1), 'postId');
    if (yesterday) {
      await deps
        .unpin(yesterday)
        .catch((error: unknown) =>
          console.warn(
            `[day] yesterday's post ${yesterday} was not unpinned: ${say(error)}`
          )
        );
    }
    await deps.pin(postId);
    console.info(
      `[day] post ${postId} pinned${yesterday ? `, ${yesterday} unpinned` : ''}`
    );
  } catch (error) {
    console.warn(`[day] post ${postId} was not pinned: ${say(error)}`);
  }

  return { kind: 'made', daily, postId, replaced };
}
