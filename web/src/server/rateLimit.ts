// Prosty limiter zapytań "okno stałe" (fixed window), trzymany w pamięci procesu.
// Chroni płatny klucz AI przed spamowaniem endpointu. Na produkcji z wieloma
// instancjami serwera użylibyśmy wspólnego magazynu (np. Redis), ale idea jest ta sama.

export interface RateLimitResult {
  allowed: boolean;
  /** Po ilu sekundach można spróbować ponownie (dla nagłówka Retry-After). */
  retryAfterSeconds: number;
}

interface RateLimiterOptions {
  limit: number;
  windowMs: number;
  /** Wstrzykiwany zegar: w testach podajemy własny, zamiast czekać naprawdę. */
  now?: () => number;
}

export function createRateLimiter({ limit, windowMs, now = Date.now }: RateLimiterOptions) {
  const windows = new Map<string, { start: number; count: number }>();

  return function check(key: string): RateLimitResult {
    const time = now();
    const current = windows.get(key);

    if (!current || time - current.start >= windowMs) {
      // Sprzątamy stare wpisy, żeby mapa nie rosła w nieskończoność.
      if (windows.size > 1000) {
        for (const [otherKey, window] of windows) {
          if (time - window.start >= windowMs) windows.delete(otherKey);
        }
      }
      windows.set(key, { start: time, count: 1 });
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (current.count >= limit) {
      return { allowed: false, retryAfterSeconds: Math.ceil((current.start + windowMs - time) / 1000) };
    }

    current.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  };
}

/** Adres klienta za proxy (np. Vercel) jest w nagłówku x-forwarded-for. */
export function clientKey(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
