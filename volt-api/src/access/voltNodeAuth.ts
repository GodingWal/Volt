import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Per-device authentication for Volt Node controllers.
 *
 * Each node has its own secret, issued once at enrollment in exchange for a
 * one-time pairing code. The server stores only SHA-256 hashes. There is no
 * shared fleet secret and no dev-default secret: a node that has not enrolled
 * cannot authenticate, and one compromised node cannot impersonate another.
 *
 * Wire format: `Authorization: Bearer <deviceId>.<secret>`
 */

export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

/** Timing-safe comparison of a presented secret against a stored hex hash. */
export function verifySecret(presented: string, storedHash: string | null): boolean {
  if (!presented || !storedHash) return false;
  const presentedHash = Buffer.from(hashSecret(presented), 'hex');
  let stored: Buffer;
  try {
    stored = Buffer.from(storedHash, 'hex');
  } catch {
    return false;
  }
  if (stored.length !== presentedHash.length) return false;
  return timingSafeEqual(presentedHash, stored);
}

/** Timing-safe equality for short opaque values (e.g. command nonces). */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function generateDeviceSecret(): string {
  return randomBytes(32).toString('base64url');
}

const PAIRING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L

/** Human-typable one-time pairing code, e.g. `K7QX-4MNP`. Shown once. */
export function generatePairingCode(): string {
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    if (i === 4) out += '-';
    out += PAIRING_ALPHABET[bytes[i] % PAIRING_ALPHABET.length];
  }
  return out;
}

export function normalizePairingCode(code: string): string {
  return code.trim().toUpperCase();
}

export function deviceToken(deviceId: string, secret: string): string {
  return `${deviceId}.${secret}`;
}

export function parseDeviceToken(
  authorizationHeader: string | undefined
): { deviceId: string; secret: string } | null {
  if (!authorizationHeader) return null;
  const m = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  if (!m) return null;
  const token = m[1].trim();
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  return { deviceId: token.slice(0, dot), secret: token.slice(dot + 1) };
}
