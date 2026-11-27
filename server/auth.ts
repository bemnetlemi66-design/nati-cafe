import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SECRET;
}

export interface SessionPayload {
  uid: number;
  role: 'customer' | 'admin' | 'rider';
  name: string;
  phone: string;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: SessionPayload;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signToken(payload: Omit<SessionPayload, 'exp'>, ttlSeconds = 60 * 60 * 24 * 7): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(body)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx > -1) {
      const key = pair.slice(0, idx).trim();
      const val = pair.slice(idx + 1).trim();
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export function setAuthCookie(res: Response, token: string, remember: boolean): void {
  const maxAge = remember ? 60 * 60 * 24 * 7 : 60 * 60 * 12;
  const parts = [
    `nati_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
    `Max-Age=${maxAge}`,
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearAuthCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    'nati_session=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0'
  );
}

export function extractAuthToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.nati_session) {
    return { token: cookies.nati_session, viaCookie: true };
  }
  if (typeof req.query.token === 'string' && req.query.token.length > 0) {
    return { token: req.query.token, viaCookie: false };
  }
  return { token: null, viaCookie: false };
}

function isSameOriginOrCustomHeader(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (!origin || !host) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host.split(',')[0].trim();
  } catch {
    return false;
  }
}

export function attachAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { token, viaCookie } = extractAuthToken(req);
  if (token) {
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
    if (viaCookie && isMutating && !isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }
    const payload = verifyToken(token);
    if (payload) {
      req.authUser = payload;
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Administrator sign-in required.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}

export function requireRiderOrAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Delivery rider sign-in required.' });
    return;
  }
  if (req.authUser.role !== 'rider' && req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Delivery rider or administrator access required.' });
    return;
  }
  next();
}

export function isAnyRiderCreated(): boolean {
  const row = db.prepare('SELECT COUNT(*) as count FROM riders').get() as { count: number };
  return row.count > 0;
}

export function getAdminUsername(): string {
  const envUser = process.env.ADMIN_USERNAME?.trim();
  if (envUser && envUser.length > 0) return envUser;
  const row = db
    .prepare("SELECT value FROM cafe_settings WHERE key = 'admin_username'")
    .get() as { value: string } | undefined;
  return row?.value || 'admin';
}

export function isAdminClaimed(): boolean {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    return true;
  }
  const row = db
    .prepare("SELECT value FROM cafe_settings WHERE key = 'admin_claimed_hash'")
    .get() as { value: string } | undefined;
  if (row && row.value.length > 0) return true;
  const adminUser = db
    .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
    .get() as { id: number } | undefined;
  return Boolean(adminUser);
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const row = db
    .prepare("SELECT value FROM cafe_settings WHERE key = 'admin_claimed_hash'")
    .get() as { value: string } | undefined;
  if (!row || !row.value) return false;
  return verifyPassword(passcode, row.value);
}

export function verifyAdminCredentials(username: string, passcode: string): boolean {
  const expectedUser = getAdminUsername().toLowerCase();
  const providedUser = username.trim().toLowerCase();
  const uA = Buffer.from(providedUser);
  const uB = Buffer.from(expectedUser);
  if (uA.length !== uB.length || !crypto.timingSafeEqual(uA, uB)) {
    return false;
  }
  return verifyAdminPasscode(passcode);
}

export function generateRecoveryKey(): string {
  const hex = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `NATI-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

export function verifyAdminRecoveryKey(username: string, recoveryKey: string): boolean {
  const expectedUser = getAdminUsername().toLowerCase();
  const providedUser = username.trim().toLowerCase();
  const uA = Buffer.from(providedUser);
  const uB = Buffer.from(expectedUser);
  if (uA.length !== uB.length || !crypto.timingSafeEqual(uA, uB)) {
    return false;
  }
  const normalizedKey = recoveryKey.trim().toUpperCase();
  const envRecovery = process.env.ADMIN_RECOVERY_KEY?.trim().toUpperCase();
  if (envRecovery && envRecovery.length > 0) {
    const rA = Buffer.from(normalizedKey);
    const rB = Buffer.from(envRecovery);
    if (rA.length === rB.length && crypto.timingSafeEqual(rA, rB)) {
      return true;
    }
  }
  const row = db
    .prepare("SELECT value FROM cafe_settings WHERE key = 'admin_recovery_hash'")
    .get() as { value: string } | undefined;
  if (!row || !row.value) return false;
  return verifyPassword(normalizedKey, row.value);
}

export function normalizePhone(raw: string): string {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('09') && cleaned.length === 10) {
    return '+251' + cleaned.slice(1);
  }
  if (cleaned.startsWith('07') && cleaned.length === 10) {
    return '+251' + cleaned.slice(1);
  }
  if (cleaned.startsWith('251') && cleaned.length === 12) {
    return '+' + cleaned;
  }
  return cleaned;
}
