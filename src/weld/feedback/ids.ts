// Report ids (`fbr_` + a lower-case ULID) and the install id and secret.
import { random } from './bytes';

const CROCKFORD = '0123456789abcdefghjkmnpqrstvwxyz';

/** A lower-case ULID: 48-bit milliseconds then 80 random bits, Crockford base32. */
export function ulid(now: number = Date.now(), rnd: Uint8Array = random(10)): string {
  let t = '';
  let ms = now;
  for (let i = 0; i < 10; i++) {
    t = CROCKFORD[ms % 32] + t;
    ms = Math.floor(ms / 32);
  }
  let r = '';
  let acc = 0;
  let bits = 0;
  for (const b of rnd) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      r += CROCKFORD[(acc >>> (bits - 5)) & 31];
      bits -= 5;
    }
    acc &= (1 << bits) - 1;
  }
  return t + r;
}

export const reportId = (now?: number): string => `fbr_${ulid(now)}`;

/** A random token of `n` characters from [A-Za-z0-9]. */
export function token(n: number): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  // Rejection sampling keeps it uniform (62 does not divide 256).
  while (s.length < n) {
    for (const b of random(n * 2)) {
      if (b < 248 && s.length < n) s += abc[b % 62];
    }
  }
  return s;
}
