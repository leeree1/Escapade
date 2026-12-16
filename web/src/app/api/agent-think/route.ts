import { GeminiError, thinkRequestSchema, thinkWithAi } from "@/server/agentBrain";
import { clientKey, createRateLimiter } from "@/server/rateLimit";
import { formatIssues } from "@/server/validation";

// /api/agent-think: opcjonalny mózg AI trybu "Station Alive".
// GET  → { mode: "ai" | "rules" }: czy serwer ma klucz (sam klucz nigdy nie wychodzi z serwera).
// POST → { decision, source }: decyzja jednego agenta albo decision: null = "zostań przy regułach".
//
// Symulacja ma działać zawsze i za darmo, więc każdy problem kończy się fallbackiem do reguł.

// Limit chroni płatny klucz: przeglądarka pyta co kilka ticków, więc 12 na minutę wystarczy.
const limiter = createRateLimiter({ limit: 12, windowMs: 60_000 });
// x-forwarded-for może podać sam klient, więc limit "na IP" da się obejść, zmieniając nagłówek.
// Dlatego jest też wspólny budżet na cały serwer: żadne fałszowanie IP nie przekroczy go,
// a po jego wyczerpaniu wszyscy po prostu wracają do darmowych reguł.
const GLOBAL_THINK_LIMIT = 60; // test w route.test.ts zakłada tę wartość
const globalLimiter = createRateLimiter({ limit: GLOBAL_THINK_LIMIT, windowMs: 60_000 });

export function GET() {
  return Response.json({ mode: process.env.GEMINI_API_KEY ? "ai" : "rules" });
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json({ decision: null, source: "rules" });
  }

  const perClient = limiter(clientKey(request));
  const limit = perClient.allowed ? globalLimiter("all") : perClient;
  if (!limit.allowed) {
    return Response.json(
      { decision: null, source: "rules", message: "AI brain is resting (rate limit)." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Request body must be valid JSON." }, { status: 400 });
  }

  const parsed = thinkRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ message: "Invalid station snapshot.", errors: formatIssues(parsed.error) }, { status: 400 });
  }

  try {
    const decision = await thinkWithAi(parsed.data, { apiKey, model: process.env.GEMINI_MODEL || undefined });
    return Response.json({ decision, source: "ai" });
  } catch (error) {
    const status = error instanceof GeminiError ? error.status : 500;
    if (!(error instanceof GeminiError)) console.error("Unexpected error in /api/agent-think:", error);
    const message = error instanceof GeminiError ? error.message : "Unexpected server error.";
    return Response.json({ decision: null, source: "rules", message }, { status });
  }
}
