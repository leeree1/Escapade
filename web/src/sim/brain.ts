import { z } from "zod";
import { retrieve, situationQuery } from "./mind";
import { ROOM_IDS, stationClock } from "./station";
import type { CrewId, Decision, World } from "./types";

// Warstwa "mózgu" za wspólnym interfejsem. Symulacja nie wie, KTO myśli:
// - rulesOnlyBrain: nic nie wysyła, wszystkie decyzje podejmują reguły (za darmo, bez klucza),
// - createRemoteBrain: pyta /api/agent-think, a serwer (jeśli ma klucz) pyta model językowy.
// Każdy błąd = null = "zostań przy regułach". Dzięki temu płatne API można dokupić później
// i nic w kodzie symulacji się nie zmienia.

export interface Brain {
  /** "rules" = tylko reguły, "ai" = reguły + co kilka ticków decyzja z modelu. */
  mode: "rules" | "ai";
  /** Decyzja dla jednego agenta albo null (wtedy decydują reguły). */
  think(world: World, agentId: CrewId): Promise<Decision | null>;
}

export const rulesOnlyBrain: Brain = {
  mode: "rules",
  think: async () => null,
};

/** Co ile ticków jeden agent (po kolei) pyta mózg AI. */
export const THINK_EVERY_TICKS = 3;

/** Błąd, który warto pokazać graczowi (np. limit zapytań), choć symulacja i tak działa dalej. */
export class BrainUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BrainUnavailableError";
  }
}

/** Do promptu: 5 najlepszych wspomnień z umysłu (recency + importance + relevance), a bez umysłów ostatnie notatki. */
function memoryFor(world: World, agentId: CrewId): string[] {
  const agent = world.agents.find((a) => a.id === agentId);
  const mind = world.minds?.[agentId];
  if (!agent) return [];
  if (!mind) return agent.memory;
  return retrieve(mind, situationQuery(world, agent), world.tick, 5).results.map((r) => r.memory.text);
}

/** Zrzut stanu wysyłany na serwer: tylko to, czego potrzebuje prompt, bez całego dziennika. */
export function toThinkRequest(world: World, agentId: CrewId) {
  const agent = world.agents.find((a) => a.id === agentId);
  return {
    agentId,
    clock: stationClock(world.tick),
    // Postać gracza nie trafia do promptu: serwer zna tylko stałą załogę (i tak ją waliduje).
    crew: world.agents.flatMap(({ id, room, action, mood, fatigue, hunger }) => (id === "player" ? [] : [{
      id,
      room,
      action,
      // Potrzeby zmieniają się o ułamki, a serwer przyjmuje liczby całkowite 0-100.
      mood: Math.round(mood),
      fatigue: Math.round(fatigue),
      hunger: Math.round(hunger),
    }])),
    memory: memoryFor(world, agentId).map((note) => note.slice(0, 160)),
  };
}

const responseSchema = z.object({
  decision: z
    .object({
      goal: z.enum(["work", "eat", "sleep", "chat", "wander"]),
      room: z.enum(ROOM_IDS),
      thought: z.string().min(1),
      say: z.string().optional(),
    })
    .nullable(),
  message: z.string().optional(),
});

export function createRemoteBrain(fetchImpl: typeof fetch = fetch): Brain {
  return {
    mode: "ai",
    async think(world, agentId) {
      let response: Response;
      try {
        response = await fetchImpl("/api/agent-think", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(toThinkRequest(world, agentId)),
        });
      } catch {
        throw new BrainUnavailableError("No connection to the server. The crew follows routines.");
      }
      const parsed = responseSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok || !parsed.success) {
        const reason = parsed.success && parsed.data.message ? parsed.data.message : "The AI brain is unavailable.";
        throw new BrainUnavailableError(`${reason} The crew follows routines.`);
      }
      return parsed.data.decision ? { ...parsed.data.decision, source: "ai" } : null;
    },
  };
}

/** Pyta serwer, czy ma klucz AI. Przy każdym problemie wybiera darmowe reguły. */
export async function detectBrain(fetchImpl: typeof fetch = fetch): Promise<Brain> {
  try {
    const response = await fetchImpl("/api/agent-think");
    const data: unknown = await response.json();
    const parsed = z.object({ mode: z.enum(["ai", "rules"]) }).safeParse(data);
    return response.ok && parsed.success && parsed.data.mode === "ai" ? createRemoteBrain(fetchImpl) : rulesOnlyBrain;
  } catch {
    return rulesOnlyBrain;
  }
}
