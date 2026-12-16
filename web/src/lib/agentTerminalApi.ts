import { z } from "zod";
import { toThinkRequest } from "@/sim/brain";
import { type Command, commandSchema } from "@/sim/commands";
import { ROOM_IDS } from "@/sim/station";
import type { CrewId, Decision, World } from "@/sim/types";

// Wywołania terminala agenta z przeglądarki (serwer uruchamia lokalne Claude Code CLI).

/** Wynik `claude --version` na serwerze: wersja albo powód, dla którego CLI nie działa. */
export type CliCheck = { ok: true; version: string } | { ok: false; reason: string };

export type TerminalStatus = { available: true; token: string; cli?: CliCheck } | { available: false; message: string };

const cliSchema = z.union([z.object({ ok: z.literal(true), version: z.string() }), z.object({ ok: z.literal(false), reason: z.string() })]);

const statusSchema = z.union([
  z.object({ available: z.literal(true), token: z.string().min(1), cli: cliSchema.optional() }),
  z.object({ available: z.literal(false), message: z.string() }),
]);

const replySchema = z.object({
  reply: z.string(),
  sessionId: z.string(),
  decision: z
    .object({
      goal: z.enum(["work", "eat", "sleep", "chat", "wander"]),
      room: z.enum(ROOM_IDS),
      thought: z.string(),
      say: z.string().optional(),
      source: z.literal("ai"),
    })
    .nullable(),
  // Starszy serwer nie wysyła akcji: brak = null.
  command: commandSchema.nullable().optional(),
});

const errorSchema = z.object({ message: z.string() });

export async function getTerminalStatus(fetchImpl: typeof fetch = fetch): Promise<TerminalStatus> {
  try {
    const response = await fetchImpl("/api/agent-terminal");
    const parsed = statusSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : { available: false, message: "Unexpected server answer." };
  } catch {
    return { available: false, message: "No connection to the server." };
  }
}

export interface TerminalReply {
  reply: string;
  decision: Decision | null;
  command: Command | null;
  sessionId: string;
}

export async function sendToAgent(
  input: { agentId: CrewId; message: string; sessionId?: string; world: World; token: string },
  fetchImpl: typeof fetch = fetch,
): Promise<TerminalReply> {
  let response: Response;
  try {
    response = await fetchImpl("/api/agent-terminal", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-terminal-token": input.token },
      body: JSON.stringify({
        agentId: input.agentId,
        message: input.message,
        sessionId: input.sessionId,
        snapshot: toThinkRequest(input.world, input.agentId),
      }),
    });
  } catch {
    throw new Error("No connection to the server.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(data);
    throw new Error(parsed.success ? parsed.data.message : `Server error (${response.status}).`);
  }
  const parsed = replySchema.safeParse(data);
  if (!parsed.success) throw new Error("The server returned an invalid reply.");
  return { ...parsed.data, command: parsed.data.command ?? null };
}
