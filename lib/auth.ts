import { SignJWT, jwtVerify, JWTPayload } from 'jose';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';

const SESSION_COOKIE_NAME = 'session';
const SESSION_EXPIRY = 12 * 60 * 60 * 1000; // 12 hours
const DEV_FALLBACK_SECRET = 'default-dev-secret-change-in-production';
const USER_SESSION_CACHE_TTL_MS = 15_000; // 15 seconds short-lived per-instance cache

interface CachedUserAuthState {
  name: string;
  role: 'OWNER' | 'KARYAWAN';
  tokenVersion: number;
  expiresAt: number;
}

const userAuthCache = new Map<string, CachedUserAuthState>();

export function invalidateUserSessionCache(userId?: string): void {
  if (userId) {
    userAuthCache.delete(userId);
  } else {
    userAuthCache.clear();
  }
}

function getSessionSecretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SESSION_SECRET environment variable is required in production');
    }
    return new TextEncoder().encode(DEV_FALLBACK_SECRET);
  }
  return new TextEncoder().encode(secret);
}

export interface SessionPayload extends JWTPayload {
  userId: string;
  userName: string;
  role: 'OWNER' | 'KARYAWAN';
  tokenVersion?: number;
}

export async function hashPin(pin: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(pin, salt);
}

export async function verifyPin(pin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pin, hash);
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(getSessionSecretKey());
}

export async function verifySession(token: string): Promise<SessionPayload | null> {
  try {
    const verified = await jwtVerify(token, getSessionSecretKey());
    return verified.payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_EXPIRY / 1000, // seconds
  });
}

export async function getSessionCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentSession(): Promise<SessionPayload | null> {
  const token = await getSessionCookie();
  if (!token) return null;
  const session = await verifySession(token);
  if (!session || !session.userId) return null;

  const tokenVersion = session.tokenVersion ?? 1;
  const cached = userAuthCache.get(session.userId);
  if (cached && Date.now() < cached.expiresAt) {
    if (tokenVersion !== cached.tokenVersion) {
      return null;
    }
    return {
      ...session,
      userName: cached.name,
      role: cached.role,
      tokenVersion: cached.tokenVersion,
    };
  }

  // Verify user still exists and token_version matches (revokes deleted users / changed PINs)
  try {
    const { query } = await import('./db');
    try {
      const result = await query<{
        id: string;
        name: string;
        role: string;
        token_version: number;
      }>('SELECT id, name, role, token_version FROM users WHERE id = $1', [session.userId]);

      if (result.rows.length === 0) {
        userAuthCache.delete(session.userId);
        return null;
      }

      const user = result.rows[0];
      const expectedVersion = user.token_version ?? 1;
      const normalizedRole: 'OWNER' | 'KARYAWAN' = user.role === 'OWNER' ? 'OWNER' : 'KARYAWAN';

      userAuthCache.set(session.userId, {
        name: user.name,
        role: normalizedRole,
        tokenVersion: expectedVersion,
        expiresAt: Date.now() + USER_SESSION_CACHE_TTL_MS,
      });

      if (tokenVersion !== expectedVersion) {
        return null;
      }

      return {
        ...session,
        userName: user.name,
        role: normalizedRole,
        tokenVersion: expectedVersion,
      };
    } catch (dbErr: unknown) {
      // Zero-downtime fallback if db:migrate hasn't added token_version column yet (PG 42703)
      if ((dbErr as { code?: string })?.code === '42703') {
        const fallback = await query<{ id: string; name: string; role: string }>(
          'SELECT id, name, role FROM users WHERE id = $1',
          [session.userId]
        );
        if (fallback.rows.length === 0) return null;
        const user = fallback.rows[0];
        const normalizedRole: 'OWNER' | 'KARYAWAN' = user.role === 'OWNER' ? 'OWNER' : 'KARYAWAN';
        userAuthCache.set(session.userId, {
          name: user.name,
          role: normalizedRole,
          tokenVersion: 1,
          expiresAt: Date.now() + USER_SESSION_CACHE_TTL_MS,
        });
        return {
          ...session,
          userName: user.name,
          role: normalizedRole,
        };
      }
      throw dbErr;
    }
  } catch (err) {
    console.error('Session DB verification error:', err);
    return null;
  }
}
