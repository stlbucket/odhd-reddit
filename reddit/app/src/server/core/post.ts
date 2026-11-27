import { reddit, redis } from '@devvit/web/server';
import {
  ensureDayPost,
  type DailyPostDeps,
  type DailyPostResult,
} from './daily-post';

/**
 * The day's post, on Reddit (M2): ./daily-post.ts decides, this hands it Reddit and Redis. The post carries the
 * course of the UTC day it is made on as its post data (M1; ./day.ts).
 */
type PostId = `t3_${string}`;

const deps: DailyPostDeps = {
  submit: async (title, daily) =>
    (await reddit.submitCustomPost({ title, postData: daily })).id,
  postState: async (postId) => {
    try {
      const post = await reddit.getPostById(postId as PostId);
      // a post its author deleted is still answered, with `removedByCategory: 'deleted'`
      return post.isRemoved() || post.removedByCategory ? 'gone' : 'live';
    } catch (error) {
      console.warn(
        `[day] looking up ${postId} failed: ${error instanceof Error ? error.message : String(error)}`
      );
      return 'unknown';
    }
  },
  pin: async (postId) => (await reddit.getPostById(postId as PostId)).sticky(),
  unpin: async (postId) => {
    const post = await reddit.getPostById(postId as PostId);
    if (post.isStickied()) await post.unsticky();
  },
  hGet: (key, field) => redis.hGet(key, field),
  hSetNX: (key, field, value) => redis.hSetNX(key, field, value),
  hSet: (key, fields) => redis.hSet(key, fields),
  hDel: (key, fields) => redis.hDel(key, fields),
};

/** See that today has its post: make it if it has none (or its post is gone), else answer the one there is. */
export const ensureTodaysPost = (asker: string): Promise<DailyPostResult> =>
  ensureDayPost(deps, new Date(), asker);
