import { reddit, redis } from '@devvit/web/server';
import { dayMeta, dayMetaKey, postDataAt } from './day';

/**
 * Make a post. It carries the course of the UTC day it is made on as its post data (M1; ./day.ts), and the day's
 * meta is written to Redis. The title, one post a day and the scheduler are M2's.
 */
export const createPost = async () => {
  const daily = postDataAt(new Date());
  const post = await reddit.submitCustomPost({
    title: 'One Dude and His Dog',
    postData: daily,
  });
  console.info(
    `[day] post ${post.id} made for day ${daily.day}: pasture seed ${daily.pasture.seed}, ${daily.pasture.sheep} sheep`
  );
  try {
    await redis.hSet(dayMetaKey(daily.day), dayMeta(daily, post.id));
  } catch (error) {
    // the post exists and carries its day; what is missing is the server's own note of it
    console.error(
      `[day] the meta of day ${daily.day} was not written: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  return post;
};
