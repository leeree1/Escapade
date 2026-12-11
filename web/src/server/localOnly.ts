import { randomBytes, timingSafeEqual } from "node:crypto";

// Strażnik dla funkcji, które uruchamiają programy na komputerze (terminal agenta z Claude CLI).
// Zasada: działa TYLKO w trybie deweloperskim i TYLKO dla przeglądarki na tym samym komputerze.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Losowy token na czas życia procesu serwera. Strona pobiera go przez GET (inna domena nie może go odczytać przez CORS). */
export const TERMINAL_TOKEN = randomBytes(24).toString("hex");

function hostname(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value.includes("://") ? value : `http://${value}`).hostname;
  } catch {
    return null;
  }
}

/** Powód odmowy albo null, gdy żądanie jest lokalne. */
export function localOnlyRejection(request: Request, env: string | undefined = process.env.NODE_ENV): string | null {
  if (env === "production") return "The agent terminal is disabled in production.";
  // Nagłówek Host chroni przed atakiem "DNS rebinding" (obca domena wskazująca na 127.0.0.1).
  const host = hostname(request.headers.get("host"));
  if (!host || !LOCAL_HOSTS.has(host)) return "The agent terminal works only on localhost.";
  // Origin (jeśli jest) musi być tym samym lokalnym adresem.
  const origin = request.headers.get("origin");
  if (origin && origin !== "null" && hostname(origin) !== host) return "Cross-origin requests are not allowed.";
  if (origin === "null") return "Cross-origin requests are not allowed.";
  return null;
}

export function hasValidToken(request: Request): boolean {
  const given = Buffer.from(request.headers.get("x-terminal-token") ?? "");
  const expected = Buffer.from(TERMINAL_TOKEN);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
