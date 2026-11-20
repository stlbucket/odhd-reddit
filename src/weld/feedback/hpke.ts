// HPKE (RFC 9180) base mode, single shot, on WebCrypto:
// DHKEM(X25519, HKDF-SHA256) 0x0020, HKDF-SHA256 0x0001, AES-128-GCM 0x0001 (contract §4).
// Sealed body = enc (32 bytes) || ciphertext.
import { buf, concat, utf8 } from './bytes';

export const KEM_ID = 0x0020;
export const KDF_ID = 0x0001;
export const AEAD_ID = 0x0001;
export const ENC_LEN = 32;

const i2osp = (n: number, w: number): Uint8Array => {
  const out = new Uint8Array(w);
  for (let i = w - 1; i >= 0; i--) {
    out[i] = n & 0xff;
    n >>>= 8;
  }
  return out;
};

const KEM_SUITE = concat(utf8('KEM'), i2osp(KEM_ID, 2));
const HPKE_SUITE = concat(utf8('HPKE'), i2osp(KEM_ID, 2), i2osp(KDF_ID, 2), i2osp(AEAD_ID, 2));
const V1 = utf8('HPKE-v1');

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey(
    'raw',
    buf(key.length ? key : new Uint8Array(32)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, buf(data)));
}

const extract = (salt: Uint8Array, ikm: Uint8Array) => hmac(salt, ikm);

async function expand(prk: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> {
  const out = new Uint8Array(len);
  let t: Uint8Array = new Uint8Array(0);
  let at = 0;
  for (let i = 1; at < len; i++) {
    t = await hmac(prk, concat(t, info, new Uint8Array([i])));
    out.set(t.subarray(0, Math.min(t.length, len - at)), at);
    at += t.length;
  }
  return out;
}

const labeledExtract = (suite: Uint8Array, salt: Uint8Array, label: string, ikm: Uint8Array) =>
  extract(salt, concat(V1, suite, utf8(label), ikm));

const labeledExpand = (suite: Uint8Array, prk: Uint8Array, label: string, info: Uint8Array, len: number) =>
  expand(prk, concat(i2osp(len, 2), V1, suite, utf8(label), info), len);

/** PKCS#8 wrapper for a raw X25519 private key (RFC 8410). */
const PKCS8_X25519 = new Uint8Array([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20,
]);

export async function importPrivate(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', buf(concat(PKCS8_X25519, raw)), { name: 'X25519' }, false, [
    'deriveBits',
  ]);
}

export async function importPublic(raw: Uint8Array): Promise<CryptoKey> {
  if (raw.length !== 32) throw new Error('an X25519 public key is 32 bytes');
  return crypto.subtle.importKey('raw', buf(raw), { name: 'X25519' }, true, []);
}

async function dh(sk: CryptoKey, pk: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'X25519', public: pk } as never, sk, 256));
}

/** The KEM's shared secret from a Diffie-Hellman output and `enc || pkR`. */
async function extractAndExpand(dhOut: Uint8Array, kemContext: Uint8Array): Promise<Uint8Array> {
  const prk = await labeledExtract(KEM_SUITE, new Uint8Array(0), 'eae_prk', dhOut);
  return labeledExpand(KEM_SUITE, prk, 'shared_secret', kemContext, 32);
}

export interface KeySchedule {
  key: Uint8Array;
  baseNonce: Uint8Array;
}

/** Base-mode key schedule (no PSK). */
export async function keySchedule(sharedSecret: Uint8Array, info: Uint8Array): Promise<KeySchedule> {
  const empty = new Uint8Array(0);
  const pskIdHash = await labeledExtract(HPKE_SUITE, empty, 'psk_id_hash', empty);
  const infoHash = await labeledExtract(HPKE_SUITE, empty, 'info_hash', info);
  const ctx = concat(new Uint8Array([0]), pskIdHash, infoHash);
  const secret = await labeledExtract(HPKE_SUITE, sharedSecret, 'secret', empty);
  return {
    key: await labeledExpand(HPKE_SUITE, secret, 'key', ctx, 16),
    baseNonce: await labeledExpand(HPKE_SUITE, secret, 'base_nonce', ctx, 12),
  };
}

/** An ephemeral key pair: generated, or given (test vectors). */
export interface Ephemeral {
  sk: CryptoKey;
  pk: Uint8Array;
}

export async function generateEphemeral(): Promise<Ephemeral> {
  const kp = (await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
  return { sk: kp.privateKey, pk: new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)) };
}

/**
 * Seal `pt` to `pkR` (32 raw bytes). Returns `enc || ciphertext`. `ephemeral` is for test
 * vectors only; reports always use a fresh key.
 */
export async function seal(
  pkR: Uint8Array,
  info: Uint8Array,
  aad: Uint8Array,
  pt: Uint8Array,
  ephemeral?: Ephemeral,
): Promise<Uint8Array> {
  const e = ephemeral ?? (await generateEphemeral());
  const dhOut = await dh(e.sk, await importPublic(pkR));
  const shared = await extractAndExpand(dhOut, concat(e.pk, pkR));
  const { key, baseNonce } = await keySchedule(shared, info);
  const k = await crypto.subtle.importKey('raw', buf(key), { name: 'AES-GCM' }, false, ['encrypt']);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(baseNonce), additionalData: buf(aad) }, k, buf(pt)),
  );
  return concat(e.pk, ct);
}

/** Open `enc || ciphertext` with the recipient's raw private key (tests and fake relays). */
export async function open(
  skR: Uint8Array,
  pkR: Uint8Array,
  info: Uint8Array,
  aad: Uint8Array,
  sealed: Uint8Array,
): Promise<Uint8Array> {
  const enc = sealed.subarray(0, ENC_LEN);
  const dhOut = await dh(await importPrivate(skR), await importPublic(enc));
  const shared = await extractAndExpand(dhOut, concat(enc, pkR));
  const { key, baseNonce } = await keySchedule(shared, info);
  const k = await crypto.subtle.importKey('raw', buf(key), { name: 'AES-GCM' }, false, ['decrypt']);
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: buf(baseNonce), additionalData: buf(aad) },
      k,
      buf(sealed.subarray(ENC_LEN)),
    ),
  );
}

/** `weld-feedback/v1 <game> <build>` (contract §4). */
export const hpkeInfo = (game: string, build: string): Uint8Array => utf8(`weld-feedback/v1 ${game} ${build}`);
