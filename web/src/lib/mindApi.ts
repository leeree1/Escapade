import { z } from "zod";
import { mindResultSchemas, type MindRequest, type MindResult } from "@/sim/mindJobs";

// Wywołanie /api/agent-mind z przeglądarki. Odpowiedź sprawdzamy drugi raz (zod), bo to dane "z zewnątrz".

const resultSchema = z.object({
  result: z.discriminatedUnion("kind", [
    mindResultSchemas.plan.extend({ kind: z.literal("plan") }),
    mindResultSchemas.reflect.extend({ kind: z.literal("reflect") }),
    mindResultSchemas.dialogue.extend({ kind: z.literal("dialogue") }),
  ]),
});
const errorSchema = z.object({ message: z.string() });

export async function askMind(request: MindRequest, token: string, fetchImpl: typeof fetch = fetch): Promise<MindResult> {
  let response: Response;
  try {
    response = await fetchImpl("/api/agent-mind", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-terminal-token": token },
      body: JSON.stringify(request),
    });
  } catch {
    throw new Error("No connection to the server.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(data);
    throw new Error(parsed.success ? parsed.data.message : `Server error (${response.status}).`);
  }
  const parsed = resultSchema.safeParse(data);
  if (!parsed.success || parsed.data.result.kind !== request.kind) throw new Error("Claude returned an invalid answer.");
  return parsed.data.result;
}
