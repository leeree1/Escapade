import { askOnceViaCli, ClaudeCliError } from "@/server/claudeCli";
import { hasValidToken, localOnlyRejection } from "@/server/localOnly";
import { buildMindPrompt, MIND_RULES, parseMindResult } from "@/server/mindPrompts";
import { clientKey, createRateLimiter } from "@/server/rateLimit";
import { formatIssues } from "@/server/validation";
import { mindJobSchema } from "@/sim/mindJobs";

// /api/agent-mind: plan dnia, refleksja albo dialog mieszkańca przez lokalne Claude Code CLI.
// Zamknięte jak terminal: tylko localhost w trybie dev i z tokenem. Do tego:
// - limit zapytań (przeglądarka i tak pyta rzadko, to druga linia obrony),
// - jedno uruchomienie CLI naraz (kolejne dostaje 409 i gra zostaje przy regułach).

const limiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
let busy = false;

export async function POST(request: Request) {
  const rejection = localOnlyRejection(request);
  if (rejection) return Response.json({ message: rejection }, { status: 403 });
  if (!hasValidToken(request)) return Response.json({ message: "Missing or wrong terminal token." }, { status: 403 });

  const limit = limiter(clientKey(request));
  if (!limit.allowed) {
    return Response.json({ message: "Too many requests. Wait a moment." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = mindJobSchema.safeParse(body);
  if (!parsed.success) return Response.json({ message: "Invalid request.", errors: formatIssues(parsed.error) }, { status: 400 });
  if (busy) return Response.json({ message: "Claude is still thinking about another resident." }, { status: 409 });

  busy = true;
  try {
    const text = await askOnceViaCli(buildMindPrompt(parsed.data), MIND_RULES);
    const result = parseMindResult(parsed.data.kind, text);
    if (!result) return Response.json({ message: "Claude returned an answer in the wrong format." }, { status: 502 });
    return Response.json({ result });
  } catch (error) {
    if (error instanceof ClaudeCliError) return Response.json({ message: error.message }, { status: error.status });
    console.error("Unexpected error in /api/agent-mind:", error);
    return Response.json({ message: "Unexpected server error." }, { status: 500 });
  } finally {
    busy = false;
  }
}
