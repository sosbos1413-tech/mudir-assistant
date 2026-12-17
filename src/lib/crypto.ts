// تجزئة الرمز وتشفير النسخة الاحتياطية، كلها على الجهاز عبر WebCrypto.

type Bytes = Uint8Array<ArrayBuffer>;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function bytesToB64(bytes: Uint8Array): string {
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(s);
}

export function b64ToBytes(b64: string): Bytes {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function b64url(bytes: Uint8Array): string {
  return bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlToBytes(s: string): Bytes {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  return b64ToBytes(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
}

export function randomBytes(n: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(n));
}

async function pbkdf2Key(secret: string, salt: Bytes, iterations: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, [
    'deriveBits',
    'deriveKey',
  ]);
  return { base, params: { name: 'PBKDF2', hash: 'SHA-256', salt, iterations } as Pbkdf2Params };
}

// ——— الرمز ———

export const PIN_ITERATIONS = 200_000;

export async function hashPin(
  pin: string,
  saltB64?: string,
  iterations = PIN_ITERATIONS,
): Promise<{ hash: string; salt: string; iterations: number }> {
  const salt = saltB64 ? b64ToBytes(saltB64) : randomBytes(16);
  const { base, params } = await pbkdf2Key('mudir-pin:' + pin, salt, iterations);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(params, base, 256));
  return { hash: bytesToB64(bits), salt: bytesToB64(salt), iterations };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function verifyPin(pin: string, hash: string, salt: string, iterations: number): Promise<boolean> {
  const h = await hashPin(pin, salt, iterations);
  return timingSafeEqual(h.hash, hash);
}

// ——— تشفير النسخة الاحتياطية بكلمة مرور (AES-GCM 256) ———

export const BACKUP_ITERATIONS = 310_000;

export interface EncryptedEnvelope {
  app: 'mudir-assistant';
  encrypted: true;
  format: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  data: string;
}

async function aesKey(password: string, salt: Bytes, iterations: number) {
  const { base, params } = await pbkdf2Key(password, salt, iterations);
  return crypto.subtle.deriveKey(params, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptText(plain: string, password: string): Promise<EncryptedEnvelope> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await aesKey(password, salt, BACKUP_ITERATIONS);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plain)));
  return {
    app: 'mudir-assistant',
    encrypted: true,
    format: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: BACKUP_ITERATIONS, salt: bytesToB64(salt) },
    cipher: { name: 'AES-GCM', iv: bytesToB64(iv) },
    data: bytesToB64(ct),
  };
}

export class WrongPasswordError extends Error {
  constructor() {
    super('كلمة المرور غير صحيحة');
  }
}

export async function decryptText(env: EncryptedEnvelope, password: string): Promise<string> {
  const key = await aesKey(password, b64ToBytes(env.kdf.salt), env.kdf.iterations);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(env.cipher.iv) }, key, b64ToBytes(env.data));
    return dec.decode(pt);
  } catch {
    throw new WrongPasswordError();
  }
}
