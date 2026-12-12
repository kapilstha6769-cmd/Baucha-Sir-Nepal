import crypto from 'node:crypto';

export interface AdminTokenPayload {
  iss: 'bauchasir-auth';
  typ: 'admin_session';
  role: 'owner_admin';
  jti: string;
  iat: number;
  nbf: number;
  exp: number;
}

const DEFAULT_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_ADMIN_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CLOCK_SKEW_TOLERANCE_MS = 5_000;

export function hashPasscodeScrypt(passcode: string, saltHex?: string): string {
  const clean = passcode.trim();
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasscodeScrypt(passcode: string, storedHash: string): boolean {
  const clean = passcode.trim();
  if (!clean || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derivedBuf = crypto.scryptSync(clean, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derivedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function verifyTimingSafeString(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate.trim(), 'utf8');
  const b = Buffer.from(expected.trim(), 'utf8');
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isStrongAdminPasscode(passcode: string): { valid: boolean; error?: string } {
  const clean = passcode.trim();
  if (clean.length < 8 || clean.length > 64) {
    return { valid: false, error: 'Admin passcode must be between 8 and 64 characters.' };
  }
  const weak = new Set([
    '12345678',
    'password',
    'admin123',
    'kuropay123',
    'bauchasir123',
    'bauchasirnepal',
    'qwerty12',
  ]);
  if (weak.has(clean.toLowerCase())) {
    return { valid: false, error: 'Choose a stronger non-trivial admin passcode.' };
  }
  return { valid: true };
}

export function signAdminToken(
  secret: string,
  ttlMs: number = DEFAULT_TOKEN_TTL_MS,
  nowMs: number = Date.now()
): string {
  const boundedTtl = Number.isFinite(ttlMs)
    ? Math.min(MAX_ADMIN_TOKEN_TTL_MS, Math.round(ttlMs))
    : DEFAULT_TOKEN_TTL_MS;
  const payload: AdminTokenPayload = {
    iss: 'bauchasir-auth',
    typ: 'admin_session',
    role: 'owner_admin',
    jti: crypto.randomBytes(12).toString('hex'),
    iat: nowMs,
    nbf: nowMs,
    exp: nowMs + boundedTtl,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyAdminToken(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): AdminTokenPayload | null {
  if (!token || !secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(encodedPayload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<AdminTokenPayload>;
    if (
      decoded.iss !== 'bauchasir-auth' ||
      decoded.typ !== 'admin_session' ||
      decoded.role !== 'owner_admin' ||
      typeof decoded.jti !== 'string' ||
      decoded.jti.length < 8 ||
      typeof decoded.iat !== 'number' ||
      !Number.isFinite(decoded.iat) ||
      typeof decoded.nbf !== 'number' ||
      !Number.isFinite(decoded.nbf) ||
      typeof decoded.exp !== 'number' ||
      !Number.isFinite(decoded.exp)
    ) {
      return null;
    }
    if (decoded.exp <= decoded.iat || decoded.exp - decoded.iat > MAX_ADMIN_TOKEN_TTL_MS + 1000) {
      return null;
    }
    if (nowMs < decoded.nbf - CLOCK_SKEW_TOLERANCE_MS || nowMs > decoded.exp) {
      return null;
    }
    return decoded as AdminTokenPayload;
  } catch {
    return null;
  }
}
