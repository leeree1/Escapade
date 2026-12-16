import { z } from "zod";
import { agentIds, thinkRequestSchema } from "@/server/agentBrain";
import { askAgentViaCli, checkClaudeCli, ClaudeCliError, type CliCheck, MAX_MESSAGE_LENGTH } from "@/server/claudeCli";
import { hasValidToken, localOnlyRejection, TERMINAL_TOKEN } from "@/server/localOnly";
import { clientKey, createRateLimiter } from "@/server/rateLimit";
import { formatIssues } from "@/server/validation";

// /api/agent-terminal: terminal agenta oparty na lokalnym Claude Code CLI.
// GET  → { available: true, token, cli } tylko na localhost w trybie dev; inaczej available: false.
//        cli = wynik `claude --version` (działa / dlaczego nie), żeby od razu było widać problem.
// POST → { reply, decision, command, sessionId } dla wiadomości gracza do jednego agenta.
//        command = akcja w grze (budowa, rozmowa, eliminacja) sprawdzona zodem albo null; wykonuje ją przeglądarka (sim/commands.ts).
// Ta trasa uruchamia program na komputerze, więc jest zamknięta na wszystko poza localhost.

const limiter = createRateLimiter({ limit: 20, windowMs: 60_000 });

const bodySchema = z.object({
  agentId: z.enum(agentIds),
  message: z.string().trim().min(1, "Type a message").max(MAX_MESSAGE_LENGTH),
  sessionId: z.string().uuid().optional(),
  snapshot: thinkRequestSchema,
});

/** Agent może mieć tylko jedną rozmowę naraz (jedno uruchomienie CLI). */
const busy = new Set<string>();

/** Udany test CLI pamiętamy, żeby nie uruchamiać `claude --version` przy każdym odświeżeniu. Błędu nie: po poprawce od razu widać zmianę. */
let cliOk: CliCheck | null = null;

export async function GET(request: Request) {
  const rejection = localOnlyRejection(request);
  if (rejection) return Response.json({ available: false, message: rejection });
  const cli = cliOk ?? (await checkClaudeCli());
  if (cli.ok) cliOk = cli;
  return Response.json({ available: true, token: TERMINAL_TOKEN, cli });
}

export async function POST(request: Request) {
  const rejection = localOnlyRejection(request);
  if (rejection) return Response.json({ message: rejection }, { status: 403 });
  if (!hasValidToken(request)) return Response.json({ message: "Missing or wrong terminal token." }, { status: 403 });

  const limit = limiter(clientKey(request));
  if (!limit.allowed) {
    return Response.json({ message: "Too many messages. Wait a moment." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ message: "Invalid message.", errors: formatIssues(parsed.error) }, { status: 400 });
  }

  const { agentId } = parsed.data;
  if (busy.has(agentId)) return Response.json({ message: "This crew member is still thinking." }, { status: 409 });

  busy.add(agentId);
  try {
    const result = await askAgentViaCli(parsed.data);
    return Response.json(result);
  } catch (error) {
    if (error instanceof ClaudeCliError) return Response.json({ message: error.message }, { status: error.status });
    console.error("Unexpected error in /api/agent-terminal:", error);
    return Response.json({ message: "Unexpected server error." }, { status: 500 });
  } finally {
    busy.delete(agentId);
  }
}
