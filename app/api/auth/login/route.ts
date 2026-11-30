import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { verifyPin, signSession, setSessionCookie } from '@/lib/auth';
import { LoginSchema } from '@/lib/validation';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 5 * 60 * 1000; // 5 minutes

interface RateLimitRecord {
  attempts: number;
  lockedUntil: number;
}

// Fallback in-memory map used only if db:migrate hasn't created login_rate_limits yet (PG 42P01)
const fallbackRateLimitMap = new Map<string, RateLimitRecord>();

function getClientIp(req: NextRequest): string {
  const vercelIp = req.headers.get('x-vercel-forwarded-for');
  if (vercelIp) {
    return vercelIp.split(',')[0].trim();
  }
  const realIp = req.headers.get('x-real-ip');
  if (realIp) {
    return realIp.trim();
  }
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return '127.0.0.1';
}

function checkFallbackRateLimit(ip: string): { allowed: boolean; waitMinutes?: number } {
  const now = Date.now();
  const record = fallbackRateLimitMap.get(ip);

  if (record && record.lockedUntil > now) {
    const waitMinutes = Math.ceil((record.lockedUntil - now) / 60000);
    return { allowed: false, waitMinutes };
  }

  return { allowed: true };
}

function recordFallbackFailedAttempt(ip: string) {
  const now = Date.now();
  const record = fallbackRateLimitMap.get(ip) || { attempts: 0, lockedUntil: 0 };

  if (record.lockedUntil > 0 && record.lockedUntil <= now) {
    record.attempts = 0;
    record.lockedUntil = 0;
  }

  record.attempts += 1;
  if (record.attempts >= MAX_FAILED_ATTEMPTS) {
    record.lockedUntil = now + LOCK_DURATION_MS;
    record.attempts = 0;
  }

  fallbackRateLimitMap.set(ip, record);

  if (fallbackRateLimitMap.size > 1000) {
    for (const [key, val] of fallbackRateLimitMap.entries()) {
      if (val.lockedUntil < now && now - val.lockedUntil > 600000) {
        fallbackRateLimitMap.delete(key);
      }
    }
  }
}

async function checkRateLimit(ip: string): Promise<{ allowed: boolean; waitMinutes?: number }> {
  try {
    const res = await query<{ locked_until: Date | string | null }>(
      'SELECT locked_until FROM login_rate_limits WHERE ip_key = $1',
      [ip]
    );
    if (res.rows.length > 0 && res.rows[0].locked_until) {
      const lockedUntilMs = new Date(res.rows[0].locked_until).getTime();
      const now = Date.now();
      if (lockedUntilMs > now) {
        const waitMinutes = Math.ceil((lockedUntilMs - now) / 60000);
        return { allowed: false, waitMinutes };
      }
    }
    return { allowed: true };
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === '42P01') {
      return checkFallbackRateLimit(ip);
    }
    console.error('Rate limit check error:', err);
    return checkFallbackRateLimit(ip);
  }
}

async function recordFailedAttempt(ip: string): Promise<void> {
  try {
    const now = new Date();
    const existing = await query<{ attempts: number; locked_until: Date | string | null }>(
      'SELECT attempts, locked_until FROM login_rate_limits WHERE ip_key = $1',
      [ip]
    );

    let attempts = 0;
    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      const lockedMs = row.locked_until ? new Date(row.locked_until).getTime() : 0;
      attempts = lockedMs > 0 && lockedMs <= now.getTime() ? 0 : row.attempts;
    }

    attempts += 1;
    let lockedUntil: Date | null = null;
    if (attempts >= MAX_FAILED_ATTEMPTS) {
      lockedUntil = new Date(now.getTime() + LOCK_DURATION_MS);
      attempts = 0;
    }

    await query(
      `INSERT INTO login_rate_limits (ip_key, attempts, locked_until, updated_at)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
       ON CONFLICT (ip_key) DO UPDATE SET
         attempts = EXCLUDED.attempts,
         locked_until = EXCLUDED.locked_until,
         updated_at = CURRENT_TIMESTAMP`,
      [ip, attempts, lockedUntil]
    );
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === '42P01') {
      recordFallbackFailedAttempt(ip);
      return;
    }
    console.error('Rate limit record error:', err);
    recordFallbackFailedAttempt(ip);
  }
}

async function resetRateLimit(ip: string): Promise<void> {
  fallbackRateLimitMap.delete(ip);
  try {
    await query('DELETE FROM login_rate_limits WHERE ip_key = $1', [ip]);
  } catch (err: unknown) {
    if ((err as { code?: string })?.code !== '42P01') {
      console.error('Rate limit reset error:', err);
    }
  }
}

export async function POST(req: NextRequest) {
  try {
    const clientIp = getClientIp(req);
    const rateCheck = await checkRateLimit(clientIp);

    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Terlalu banyak percobaan PIN. Silakan coba lagi dalam ${rateCheck.waitMinutes} menit.` },
        { status: 429 }
      );
    }

    const body = await req.json();

    // Validate input
    const validation = LoginSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'PIN wajib diisi' },
        { status: 400 }
      );
    }

    const { pin } = validation.data;

    // Fetch all users to find PIN match (with zero-downtime fallback if token_version column not yet migrated)
    let users: Array<{
      id: string;
      name: string;
      pin_hash: string;
      role: string;
      token_version?: number;
      created_at: string;
    }>;
    try {
      const result = await query(
        'SELECT id, name, pin_hash, role, token_version, created_at FROM users'
      );
      users = result.rows as typeof users;
    } catch (dbErr: unknown) {
      if ((dbErr as { code?: string })?.code === '42703') {
        const fallback = await query(
          'SELECT id, name, pin_hash, role, created_at FROM users'
        );
        users = fallback.rows as typeof users;
      } else {
        throw dbErr;
      }
    }

    // Verify PIN in parallel across users so login stays ~130ms regardless of staff count
    const matchResults = await Promise.all(
      users.map(async (user) => ((await verifyPin(pin, user.pin_hash)) ? user : null))
    );
    const matchedUser = matchResults.find((u) => u !== null) || null;

    // If PIN is wrong
    if (!matchedUser) {
      await recordFailedAttempt(clientIp);
      return NextResponse.json(
        { error: 'PIN salah atau tidak ditemukan' },
        { status: 401 }
      );
    }

    // Reset rate limit on success
    await resetRateLimit(clientIp);

    const userRole: 'OWNER' | 'KARYAWAN' = matchedUser.role === 'OWNER' ? 'OWNER' : 'KARYAWAN';

    // Create JWT session
    const token = await signSession({
      userId: matchedUser.id,
      userName: matchedUser.name,
      role: userRole,
      tokenVersion: matchedUser.token_version ?? 1,
    });

    // Set session cookie
    await setSessionCookie(token);

    return NextResponse.json(
      {
        success: true,
        user: {
          id: matchedUser.id,
          name: matchedUser.name,
          role: userRole,
          createdAt: matchedUser.created_at,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json(
      { error: 'Terjadi kesalahan pada server' },
      { status: 500 }
    );
  }
}
