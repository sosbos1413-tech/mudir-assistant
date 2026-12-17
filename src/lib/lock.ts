// قفل التطبيق: رمز مُجزَّأ، وبصمة أو وجه عبر WebAuthn على الجهاز نفسه.
// هذا قفل وصول؛ أما حماية البيانات وهي مخزنة فيتولاها تشفير الجوال نفسه.

import { b64url, b64urlToBytes, hashPin, PIN_ITERATIONS, randomBytes, verifyPin } from './crypto';
import { getSettings, saveSettings } from './db';
import type { Settings } from './types';

export const PIN_MIN = 4;
export const PIN_MAX = 6;
export const ATTEMPTS_PER_ROUND = 5;

export async function setPin(pin: string): Promise<void> {
  const { hash, salt, iterations } = await hashPin(pin);
  await saveSettings({
    pinHash: hash,
    pinSalt: salt,
    pinIterations: iterations,
    pinLength: pin.length,
    failedAttempts: 0,
    lockoutUntil: null,
  });
}

export function lockoutRemainingMs(s: Settings, now = Date.now()): number {
  return s.lockoutUntil ? Math.max(0, Date.parse(s.lockoutUntil) - now) : 0;
}

/** بعد كل ٥ محاولات خاطئة: انتظار ٣٠ ثانية، ثم يتضاعف حتى ١٥ دقيقة. */
export function lockoutDurationMs(failed: number): number {
  if (failed < ATTEMPTS_PER_ROUND || failed % ATTEMPTS_PER_ROUND !== 0) return 0;
  const round = failed / ATTEMPTS_PER_ROUND;
  return Math.min(30_000 * 2 ** (round - 1), 15 * 60_000);
}

export interface PinResult {
  ok: boolean;
  waitMs: number;
  attemptsLeft?: number;
}

export async function checkPin(pin: string): Promise<PinResult> {
  const s = await getSettings();
  const wait = lockoutRemainingMs(s);
  if (wait > 0) return { ok: false, waitMs: wait };
  if (!s.pinHash || !s.pinSalt) return { ok: false, waitMs: 0 };
  const ok = await verifyPin(pin, s.pinHash, s.pinSalt, s.pinIterations ?? PIN_ITERATIONS);
  if (ok) {
    if (s.failedAttempts || s.lockoutUntil) await saveSettings({ failedAttempts: 0, lockoutUntil: null });
    return { ok: true, waitMs: 0 };
  }
  const failed = (s.failedAttempts || 0) + 1;
  const dur = lockoutDurationMs(failed);
  await saveSettings({
    failedAttempts: failed,
    lockoutUntil: dur ? new Date(Date.now() + dur).toISOString() : null,
  });
  return { ok: false, waitMs: dur, attemptsLeft: dur ? 0 : ATTEMPTS_PER_ROUND - (failed % ATTEMPTS_PER_ROUND) };
}

// ——— البصمة أو الوجه ———

export async function bioAvailable(): Promise<boolean> {
  try {
    return (
      typeof window !== 'undefined' &&
      !!window.PublicKeyCredential &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch {
    return false;
  }
}

export async function bioRegister(): Promise<string> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: 'مساعد المدير العام', id: location.hostname },
      user: { id: randomBytes(16), name: 'مساعد المدير العام', displayName: 'المدير العام' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'discouraged',
      },
      timeout: 60_000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('cancelled');
  return b64url(new Uint8Array(cred.rawId));
}

/** يطلب البصمة ويتحقق محليًا من المعرّف والتحدي والأصل وعلامة التحقق من المستخدم. */
export async function bioVerify(credId: string): Promise<boolean> {
  const challenge = randomBytes(32);
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: b64urlToBytes(credId) }],
      userVerification: 'required',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred || b64url(new Uint8Array(cred.rawId)) !== credId) return false;
  const resp = cred.response as AuthenticatorAssertionResponse;
  const client = JSON.parse(new TextDecoder().decode(resp.clientDataJSON));
  if (client.type !== 'webauthn.get' || client.challenge !== b64url(challenge) || client.origin !== location.origin) {
    return false;
  }
  const flags = new Uint8Array(resp.authenticatorData)[32];
  return (flags & 0x05) === 0x05; // حضور المستخدم + التحقق منه
}
