// On-device redaction (contract §9): a port of `weld_spec::redact::redact` followed by
// `weld_spec::feedback::redact_feedback`'s UNC hosts, home folders, emails, IPv6 and IPv4.
// Every case in docs/design/feedback-fixtures/redact-rules.json must come out exactly; the hub
// redacts again.

export const MASK = '[REDACTED]';
export const EMAIL_MASK = '[email]';
export const IP_MASK = '[ip]';
export const HOST_MASK = '[host]';

const TOKEN_PREFIXES: [string, number][] = [
  ['weld_dev_', 8],
  ['weld_agt_', 8],
  ['weld_dc_', 8],
  ['weld_ses_', 8],
  ['sk-ant-', 12],
  ['sk-proj-', 12],
  ['sk-', 20],
  ['ghp_', 16],
  ['gho_', 16],
  ['ghu_', 16],
  ['ghs_', 16],
  ['ghr_', 16],
  ['github_pat_', 16],
  ['glpat-', 16],
  ['xoxb-', 10],
  ['xoxp-', 10],
  ['xoxa-', 10],
  ['xoxs-', 10],
  ['AKIA', 16],
  ['ASIA', 16],
  ['AIza', 30],
  ['xai-', 32],
  ['ya29.', 20],
];

const SECRET_KEYS = [
  'password',
  'passwd',
  'pwd',
  'token',
  'secret',
  'apikey',
  'api_key',
  'api-key',
  'access_key',
  'secret_key',
  'private_key',
  'client_secret',
  'authorization',
  'credential',
  'credentials',
  'cookie',
  'set-cookie',
];

// Windows first, so `C:/Users/<name>` is never taken by `/Users/`.
const HOMES: [string, string[]][] = [
  ['C:\\Users\\', ['Public', 'Default', 'All Users']],
  ['C:/Users/', ['Public', 'Default', 'All Users']],
  ['/Users/', ['Shared']],
  ['/home/', []],
];

/** The most spaces a home folder name may hold (`All Users`, `John Q Smith`). */
const NAME_MAX_SPACES = 2;

const isAsciiAlnum = (c: string | undefined) => !!c && /^[A-Za-z0-9]$/.test(c);
const isAsciiDigit = (c: string | undefined) => !!c && c >= '0' && c <= '9';
const isAsciiAlpha = (c: string | undefined) => !!c && /^[A-Za-z]$/.test(c);
const isHex = (c: string | undefined) => !!c && /^[0-9A-Fa-f]$/.test(c);
const isTokenChar = (c: string) => isAsciiAlnum(c) || '_-./+='.includes(c);
const isWordChar = (c: string | undefined) => isAsciiAlnum(c) || c === '_';
const isUniAlnum = (c: string | undefined) => !!c && /^[\p{L}\p{N}]$/u.test(c);
const isWs = (c: string) => /^\s$/u.test(c);

/** First index at or after `from` where `pred` holds, else -1. */
function findFrom(s: string, from: number, pred: (c: string) => boolean): number {
  for (let i = from; i < s.length; i++) if (pred(s[i]!)) return i;
  return -1;
}

function maskSpans(text: string, spans: [number, number][]): string {
  if (!spans.length) return text;
  let out = '';
  let last = 0;
  for (const [s, e] of spans) {
    out += text.slice(last, s) + MASK;
    last = e;
  }
  return out + text.slice(last);
}

export function isSecretKey(key: string): boolean {
  const orig = key.replace(/^["']+|["']+$/g, '');
  const k = orig.toLowerCase();
  return SECRET_KEYS.some((s) => {
    if (k === s) return true;
    if (!k.endsWith(s) || k.length === s.length) return false;
    const at = k.length - s.length;
    return (
      '_-.'.includes(k[at - 1]!) ||
      (orig.length === k.length && /[A-Z]/.test(orig[at]!) && /[a-z0-9]/.test(orig[at - 1]!))
    );
  });
}

function pemSpans(text: string): [number, number][] {
  const BEGIN = '-----BEGIN ';
  const spans: [number, number][] = [];
  let from = 0;
  for (;;) {
    const start = text.indexOf(BEGIN, from);
    if (start < 0) break;
    const h = text.indexOf('-----', start + BEGIN.length);
    if (h < 0) break;
    const headEnd = h + 5;
    if (!text.slice(start, headEnd).includes('PRIVATE KEY')) break;
    let end = text.length;
    const e = text.indexOf('-----END ', headEnd);
    if (e >= 0) {
      const f = text.indexOf('-----', e + 9);
      if (f >= 0) end = f + 5;
    }
    spans.push([start, end]);
    from = end;
  }
  return spans;
}

function jwtLen(s: string): number | null {
  if (!s.startsWith('eyJ')) return null;
  let len = findFrom(s, 0, (c) => !(isAsciiAlnum(c) || '_-.'.includes(c)));
  if (len < 0) len = s.length;
  const parts = s.slice(0, len).split('.');
  return parts.length === 3 && parts.every((p) => p.length >= 4) && len >= 24 ? len : null;
}

function tokenSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  let skipTo = 0;
  for (let i = 0; i < text.length; i++) {
    if (i < skipTo) continue;
    if (isWordChar(text[i - 1])) continue;
    const rest = text.slice(i);
    let len: number | null = null;
    const p = TOKEN_PREFIXES.find(([pre]) => rest.startsWith(pre));
    if (p) {
      let body = findFrom(rest, p[0].length, (c) => !isTokenChar(c));
      body = (body < 0 ? rest.length : body) - p[0].length;
      if (body >= p[1]) len = p[0].length + body;
    }
    if (len === null) len = jwtLen(rest);
    if (len !== null) {
      spans.push([i, i + len]);
      skipTo = i + len;
    }
  }
  return spans;
}

function bearerSpans(text: string): [number, number][] {
  const lower = text.toLowerCase();
  const spans: [number, number][] = [];
  let from = 0;
  for (;;) {
    let at = -1;
    let wlen = 0;
    for (const w of ['bearer ', 'basic ']) {
      const i = lower.indexOf(w, from);
      if (i >= 0 && (at < 0 || i < at || (i === at && w.length < wlen))) {
        at = i;
        wlen = w.length;
      }
    }
    if (at < 0) break;
    from = at + wlen;
    if (at > 0 && isWordChar(text[at - 1])) continue;
    const tokStart = at + wlen;
    let tokEnd = findFrom(text, tokStart, (c) => !isTokenChar(c));
    if (tokEnd < 0) tokEnd = text.length;
    if (tokEnd - tokStart >= 8 && !text.startsWith(MASK, tokStart)) {
      spans.push([tokStart, tokEnd]);
      from = tokEnd;
    }
  }
  return spans;
}

function urlPasswordSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  let from = 0;
  for (;;) {
    const i = text.indexOf('://', from);
    if (i < 0) break;
    const authStart = i + 3;
    from = authStart;
    let authEnd = findFrom(text, authStart, (c) => c === '/' || c === '?' || c === '#' || isWs(c) || c === '"');
    if (authEnd < 0) authEnd = text.length;
    const authority = text.slice(authStart, authEnd);
    const at = authority.lastIndexOf('@');
    if (at < 0) continue;
    const colon = authority.slice(0, at).indexOf(':');
    if (colon < 0) continue;
    const pwStart = authStart + colon + 1;
    const pwEnd = authStart + at;
    if (pwEnd > pwStart && text.slice(pwStart, pwEnd) !== MASK) spans.push([pwStart, pwEnd]);
    from = Math.max(authEnd, from);
  }
  return spans;
}

function keyValueSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  let last = 0;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c !== '=' && c !== ':') {
      i++;
      continue;
    }
    if (text.startsWith('//', i + 1) || text.startsWith('=', i + 1)) {
      i++;
      continue;
    }
    let keyEnd = i;
    const before = text.slice(0, i);
    const trimmed = before.replace(/[ "']+$/, '');
    if (trimmed.length + 3 >= before.length) keyEnd = trimmed.length;
    let keyStart = 0;
    for (let j = keyEnd - 1; j >= 0; j--) {
      const d = text[j];
      if (!(isAsciiAlnum(d) || '_-.'.includes(d!))) {
        keyStart = j + 1;
        break;
      }
    }
    const key = text.slice(keyStart, keyEnd);
    if (!key || !isSecretKey(key)) {
      i++;
      continue;
    }
    let v = i + 1;
    while (text[v] === ' ') v++;
    const q = text[v] === '"' || text[v] === "'" ? text[v] : null;
    if (text.startsWith(MASK, v) || text.startsWith('***', v)) {
      // already masked
    } else if (q) {
      v++;
      let end = text.indexOf(q, v);
      if (end < 0) end = text.length;
      if (end > v && text.slice(v, end) !== MASK) {
        spans.push([v, end]);
        last = end;
      }
    } else {
      let end = findFrom(text, v, (d) => isWs(d) || '&,;"\')}]'.includes(d));
      if (end < 0) end = text.length;
      const value = text.slice(v, end);
      const scheme = /^(bearer|basic)$/i.test(value);
      if (end > v && value !== MASK && !value.startsWith(MASK) && !scheme) {
        spans.push([v, end]);
        last = end;
      }
    }
    i = Math.max(i + 1, last);
  }
  return spans;
}

function flagValueSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf('--', from);
    if (at < 0) break;
    from = at + 2;
    if (at > 0 && !(isWs(text[at - 1]!) || text[at - 1] === '"' || text[at - 1] === "'")) continue;
    let nameEnd = findFrom(text, at + 2, (c) => !(isAsciiAlnum(c) || c === '_' || c === '-'));
    if (nameEnd < 0) nameEnd = text.length;
    const name = text.slice(at + 2, nameEnd);
    if (!name || !isSecretKey(name)) continue;
    let v = nameEnd;
    while (text[v] === ' ' || text[v] === '\t') v++;
    if (v === nameEnd) continue;
    let vs: number;
    let ve: number;
    if (text[v] === '"' || text[v] === "'") {
      vs = v + 1;
      ve = text.indexOf(text[v]!, vs);
      if (ve < 0) ve = text.length;
    } else {
      vs = v;
      ve = findFrom(text, v, (c) => isWs(c) || '"\');&|'.includes(c));
      if (ve < 0) ve = text.length;
    }
    const value = text.slice(vs, ve);
    if (!value || /^[-<$]/.test(value) || value.startsWith(MASK) || value.startsWith('***')) continue;
    spans.push([vs, ve]);
    from = Math.max(ve, from);
  }
  return spans;
}

/** `weld_spec::redact::redact`: secrets only. */
export function redactSecrets(text: string): string {
  if (new TextEncoder().encode(text).length < 6) return text;
  let out = maskSpans(text, pemSpans(text));
  for (const f of [tokenSpans, bearerSpans, urlPasswordSpans, keyValueSpans, flagValueSpans]) {
    out = maskSpans(out, f(out));
  }
  return out;
}

function uncHosts(s: string): string {
  let out = '';
  let rest = s;
  for (;;) {
    const i = rest.indexOf('\\\\');
    if (i < 0) break;
    const before = rest.slice(0, i);
    const prev = before[before.length - 1];
    const tail = rest.slice(i + 2);
    let hostLen = findFrom(tail, 0, (c) => !(isAsciiAlnum(c) || '.-_'.includes(c)));
    if (hostLen < 0) hostLen = tail.length;
    const host = tail.slice(0, hostLen);
    const ok =
      !(prev !== undefined && (isUniAlnum(prev) || prev === '_' || prev === '\\')) &&
      hostLen > 0 &&
      tail.startsWith('\\', hostLen) &&
      host !== '?' &&
      host !== '.';
    out += before + '\\\\';
    if (ok) {
      out += HOST_MASK;
      rest = tail.slice(hostLen);
    } else {
      rest = tail;
    }
  }
  return out + rest;
}

function findDriveHome(s: string, prefix: string): [number, number] | null {
  const sep = prefix[2];
  const needle = `:${sep}users${sep}`;
  const lower = s.toLowerCase();
  let from = 0;
  for (;;) {
    const at = lower.indexOf(needle, from);
    if (at < 0) return null;
    if (at >= 1 && isAsciiAlpha(s[at - 1])) {
      const start = at - 1;
      if (start === 0 || !isAsciiAlnum(s[start - 1])) return [start, 1 + needle.length];
    }
    from = at + needle.length;
  }
}

/** Where a home folder name ends; with `spaces` false, a plain space doesn't end it. */
function nameStop(c: string, sep: string, spaces: boolean): boolean {
  return c === sep || c === '/' || (isWs(c) && (spaces || c !== ' ')) || `"'),;:`.includes(c);
}

/** `before` ends with a drive: `X:` at its start or after a non-alphanumeric. */
function endsWithDrive(before: string): boolean {
  const n = before.length;
  return n >= 2 && before[n - 1] === ':' && isAsciiAlpha(before[n - 2]) && (n === 2 || !isAsciiAlnum(before[n - 3]));
}

/** End of the home folder name starting at `start`: a name stop, or the whole segment up to the
 * next separator when it holds 1–NAME_MAX_SPACES spaces, neither first nor last. */
function homeNameEnd(s: string, start: number, sep: string): number {
  let plain = findFrom(s, start, (c) => nameStop(c, sep, true));
  if (plain < 0) plain = s.length;
  const seg = findFrom(s, start, (c) => nameStop(c, sep, false));
  if (seg < 0 || (s[seg] !== sep && s[seg] !== '/')) return plain;
  const name = s.slice(start, seg);
  const spaces = name.split(' ').length - 1;
  return spaces >= 1 && spaces <= NAME_MAX_SPACES && !name.startsWith(' ') && !name.endsWith(' ') ? seg : plain;
}

function homes(s: string): string {
  let out = s;
  for (const [prefix, keep] of HOMES) {
    const drive = prefix.startsWith('C:');
    const sep = prefix.includes('\\') ? '\\' : '/';
    let res = '';
    let rest = out;
    for (;;) {
      let found: [number, number] | null;
      if (drive) found = findDriveHome(rest, prefix);
      else {
        const i = rest.indexOf(prefix);
        found = i < 0 ? null : [i, prefix.length];
      }
      if (!found) break;
      const [i, plen] = found;
      const prev = rest[i - 1];
      const nameStart = i + plen;
      const nameEnd = homeNameEnd(rest, nameStart, sep);
      const glued =
        (prev !== undefined && (isUniAlnum(prev) || prev === '.' || prev === '_')) ||
        (!drive && endsWithDrive(rest.slice(0, i)));
      const kept = keep.some((k) => {
        if (!rest.startsWith(k, nameStart)) return false;
        const after = rest[nameStart + k.length];
        return after === undefined || nameStop(after, sep, true);
      });
      if (glued || kept || nameEnd === nameStart) {
        res += rest.slice(0, nameStart);
        rest = rest.slice(nameStart);
        continue;
      }
      res += rest.slice(0, i) + '~';
      rest = rest.slice(nameEnd);
    }
    out = res + rest;
  }
  return out;
}

const isLocal = (c: string | undefined) => isAsciiAlnum(c) || (!!c && '._%+-'.includes(c));
const isDomain = (c: string | undefined) => isAsciiAlnum(c) || c === '.' || c === '-';

function emails(s: string): string {
  let out = '';
  let last = 0;
  let i = 0;
  while (i < s.length) {
    if (s[i] !== '@') {
      i++;
      continue;
    }
    let start = i;
    while (start > last && isLocal(s[start - 1])) start--;
    let end = i + 1;
    while (end < s.length && isDomain(s[end])) end++;
    let domain = s.slice(i + 1, end);
    while (domain.endsWith('.') || domain.endsWith('-')) domain = domain.slice(0, -1);
    const local = s.slice(start, i).replace(/^\.+/, '');
    const dot = domain.lastIndexOf('.');
    const tldOk = dot > 0 && domain.length - dot - 1 >= 2 && /^[A-Za-z]+$/.test(domain.slice(dot + 1));
    if (local && tldOk) {
      out += s.slice(last, i - local.length) + EMAIL_MASK;
      last = i + 1 + domain.length;
      i = last;
    } else {
      i++;
    }
  }
  return out + s.slice(last);
}

function ipv4(s: string): string {
  let out = '';
  let last = 0;
  let i = 0;
  while (i < s.length) {
    const prevOk = i === 0 || !(isAsciiAlnum(s[i - 1]) || s[i - 1] === '.');
    if (!(isAsciiDigit(s[i]) && prevOk)) {
      i++;
      continue;
    }
    let j = i;
    let parts = 0;
    let ok = true;
    for (;;) {
      const st = j;
      while (j < s.length && isAsciiDigit(s[j]) && j - st < 4) j++;
      const part = s.slice(st, j);
      if (!part || part.length > 3 || Number(part) > 255) {
        ok = false;
        break;
      }
      parts++;
      if (parts === 4) break;
      if (s[j] === '.' && isAsciiDigit(s[j + 1])) j++;
      else {
        ok = false;
        break;
      }
    }
    const nextOk = j >= s.length || !(isAsciiAlnum(s[j]) || (s[j] === '.' && isAsciiDigit(s[j + 1])));
    if (ok && parts === 4 && nextOk) {
      out += s.slice(last, i) + IP_MASK;
      last = j;
      i = j;
    } else {
      i++;
      while (i < s.length && isAsciiDigit(s[i])) i++;
    }
  }
  return out + s.slice(last);
}

function looksIpv6(tok: string): boolean {
  if (tok.split('::').length - 1 > 1 || tok.includes(':::')) return false;
  const groups = tok.split(':');
  if (groups.some((g) => g.length > 4)) return false;
  const filled = groups.filter((g) => g).length;
  if (tok.includes('::')) return filled >= 1 && filled <= 7 && groups.length >= 3 && tok !== '::';
  return groups.length === 8 && filled === 8;
}

function ipv6(s: string): string {
  let out = '';
  let last = 0;
  let i = 0;
  const cand = (c: string | undefined) => isHex(c) || c === ':';
  while (i < s.length) {
    const p = s[i - 1];
    if (!cand(s[i]) || (i > 0 && (isAsciiAlnum(p) || p === '_' || p === ':'))) {
      i++;
      continue;
    }
    let j = i;
    while (j < s.length && cand(s[j])) j++;
    let end = j;
    if (s[end] === '%') {
      let k = end + 1;
      while (k < s.length && isAsciiAlnum(s[k])) k++;
      if (k > end + 1) end = k;
    }
    const glued = end < s.length && (isAsciiAlnum(s[end]) || s[end] === '_');
    if (!glued && looksIpv6(s.slice(i, j))) {
      out += s.slice(last, i) + IP_MASK;
      last = end;
      i = end;
    } else {
      i = Math.max(j, i + 1);
    }
  }
  return out + s.slice(last);
}

/** `weld_spec::feedback::redact_feedback`: what leaves the device. */
export function redact(text: string): string {
  return ipv4(ipv6(emails(homes(uncHosts(redactSecrets(text))))));
}
