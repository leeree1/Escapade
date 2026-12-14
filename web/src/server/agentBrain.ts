import { z } from "zod";
import { personaBrief } from "@/sim/personas";
import { AGENT_IDS, CREW, ROOM_IDS } from "@/sim/station";
import type { CrewId, Decision } from "@/sim/types";

// Opcjonalny "mózg" AI dla trybu Station Alive. Działa TYLKO na serwerze,
// klucz API (ten sam GEMINI_API_KEY co w grze) nigdy nie trafia do przeglądarki.
// Bez klucza tryb działa na samych regułach (src/sim/rules.ts) i nic nie kosztuje.

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
export const DEFAULT_MODEL = "gemini-3.8-flash";

/** Błąd komunikacji z Gemini. `status` to kod HTTP, który oddamy przeglądarce. */
export class GeminiError extends Error {
  constructor(
    message: string,
    public readonly status: 429 | 502 | 504 = 502,
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

/** Symulacja nie może czekać długo: po tym czasie agent po prostu zostaje przy regułach. */
export const BRAIN_TIMEOUT_MS = 8_000;

export const agentIds = AGENT_IDS;
export const goals = ["work", "eat", "sleep", "chat", "wander"] as const;
const actions = ["walking", "working", "eating", "sleeping", "chatting", "idle"] as const;
const percent = z.number().int().min(0).max(100);

/** Co przeglądarka wysyła: zrzut stanu stacji. Wszystko walidujemy, bo trafi do promptu. */
export const thinkRequestSchema = z.object({
  agentId: z.enum(agentIds),
  clock: z.string().regex(/^\d{2}:\d{2}$/),
  crew: z
    .array(
      z.object({
        id: z.enum(agentIds),
        room: z.enum(ROOM_IDS),
        action: z.enum(actions),
        mood: percent,
        fatigue: percent,
        hunger: percent,
      }),
    )
    .min(1)
    .max(agentIds.length),
  memory: z.array(z.string().max(160)).max(5),
});

export type ThinkRequest = z.infer<typeof thinkRequestSchema>;

/** Co MUSI zwrócić model. Wszystko inne odrzucamy i zostajemy przy regułach. */
export const aiDecisionSchema = z.object({
  goal: z.enum(goals),
  room: z.enum(ROOM_IDS),
  thought: z.string().trim().min(1).max(160),
  say: z.string().trim().min(1).max(90).optional(),
});

const envelopeSchema = z.object({
  candidates: z
    .array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional() })).min(1) }) }))
    .min(1),
});

/** Opis postaci do promptu: imię, rola i charakter (te same dane, z których rysujemy ludzika). */
export function personaOf(id: CrewId): string {
  const agent = CREW.find((a) => a.id === id)!;
  return `${agent.name}, ${agent.role.toLowerCase()} in Kepler Town, a small colony on a space station. ${agent.persona}`;
}

const SYSTEM_INSTRUCTION = [
  "You control one resident of Kepler Town, a small life simulation on a space station. Decide what they do next.",
  `Rooms: ${ROOM_IDS.join(", ")}. Eating happens in canteen, sleeping in habitat.`,
  `Goals: ${goals.join(", ")}. Respect needs: fatigue and hunger are 0-100 (high = urgent), mood is 0-100 (low = lonely).`,
  "Keep it light and friendly. No violence, no sabotage, no romance.",
  'Return only JSON: {"goal": "...", "room": "...", "thought": "one short sentence", "say": "optional short line"}.',
].join("\n");

/** Opis aktualnego stanu stacji dla modelu (wspólny dla Gemini i Claude CLI). */
export function describeStation(input: ThinkRequest): string {
  const crew = input.crew
    .map((c) => `- ${c.id}: in ${c.room}, ${c.action}, mood ${c.mood}, fatigue ${c.fatigue}, hunger ${c.hunger}`)
    .join("\n");
  return [
    `STATION TIME: ${input.clock}`,
    `TOWN NOW:\n${crew}`,
    `YOUR RECENT MEMORY: ${input.memory.length ? input.memory.join(" | ") : "nothing yet"}`,
  ].join("\n");
}

export function buildAgentPrompt(input: ThinkRequest): string {
  return [`YOU ARE: ${personaOf(input.agentId)}`, personaBrief(input.agentId), describeStation(input), "What do you do next?"].join("\n");
}

interface ThinkOptions {
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Pyta model o decyzję agenta. Rzuca GeminiError przy każdym problemie (trasa API zrobi z tego fallback). */
export async function thinkWithAi(input: ThinkRequest, options: ThinkOptions): Promise<Decision> {
  const { apiKey, model = DEFAULT_MODEL, fetchImpl = fetch, timeoutMs = BRAIN_TIMEOUT_MS } = options;

  let response: Response;
  try {
    response = await fetchImpl(`${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: buildAgentPrompt(input) }] }],
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        generationConfig: { responseMimeType: "application/json", temperature: 0.9, maxOutputTokens: 200 },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new GeminiError("The AI brain was too slow.", 504);
    throw new GeminiError("Could not connect to the AI.");
  }

  if (!response.ok) {
    if (response.status === 429) throw new GeminiError("AI request limit reached.", 429);
    throw new GeminiError("The AI service returned an error.");
  }

  const data: unknown = await response.json().catch(() => null);
  const envelope = envelopeSchema.safeParse(data);
  const text = envelope.success ? envelope.data.candidates[0].content.parts.map((p) => p.text ?? "").join("") : "";

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new GeminiError("The AI reply has the wrong format.");
  }

  const parsed = aiDecisionSchema.safeParse(json);
  if (!parsed.success) throw new GeminiError("The AI returned an invalid decision.");
  return { ...parsed.data, source: "ai" };
}
