import { z } from "zod";
import { applyAiDialogue, applyAiPlan, applyAiReflections, dayOf, isCrew, retrieve, scoreMemories, situationQuery } from "./mind";
import { AGENT_IDS, getRoom, ROOM_IDS, stationClock } from "./station";
import type { CrewId, World } from "./types";

// Opcjonalny "mózg" Claude dla umysłów (przez lokalne Claude Code CLI, /api/agent-mind).
// Reguły działają zawsze; Claude tylko CZASEM coś ulepsza, i to w trzech rzadkich momentach:
// - plan: raz na mieszkańca na dzień gry (po tym, jak reguły ułożyły plan po przebudzeniu),
// - refleksja: gdy reguły właśnie zrobiły refleksję (mniej więcej raz na dzień),
// - dialog: gdy dwie osoby z załogi akurat rozmawiają (tylko gdy nic innego nie czeka).
// Ta część jest czysta (bez fetch): wybór następnego zadania i zastosowanie wyniku. Sieć i limity są w komponencie.

const goals = ["work", "eat", "sleep", "chat", "wander"] as const;
const text = (max: number) => z.string().trim().min(1).max(max);

/** Co przeglądarka wysyła na serwer (serwer waliduje to samo, bo trafia do promptu). */
export const mindJobSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("plan"), agentId: z.enum(AGENT_IDS), clock: z.string().regex(/^\d{2}:\d{2}$/), memories: z.array(text(200)).max(8) }),
  z.object({ kind: z.literal("reflect"), agentId: z.enum(AGENT_IDS), memories: z.array(text(200)).max(12) }),
  z.object({
    kind: z.literal("dialogue"),
    agentId: z.enum(AGENT_IDS),
    partnerId: z.enum(AGENT_IDS),
    room: z.enum(ROOM_IDS),
    memories: z.array(text(200)).max(6),
    partnerMemories: z.array(text(200)).max(4),
  }),
]);
export type MindRequest = z.infer<typeof mindJobSchema>;

/** Co MUSI zwrócić model dla każdego rodzaju zadania. Wszystko inne odrzucamy (zostaje wynik reguł). */
export const mindResultSchemas = {
  plan: z.object({
    steps: z
      .array(z.object({ time: z.string().regex(/^\d{2}:\d{2}$/), activity: text(90), room: z.enum(ROOM_IDS), goal: z.enum(goals) }))
      .min(3)
      .max(12),
  }),
  reflect: z.object({ insights: z.array(text(180)).min(1).max(2) }),
  dialogue: z.object({ line: text(110), reply: text(110) }),
} as const;

export type MindResult =
  | ({ kind: "plan" } & z.infer<typeof mindResultSchemas.plan>)
  | ({ kind: "reflect" } & z.infer<typeof mindResultSchemas.reflect>)
  | ({ kind: "dialogue" } & z.infer<typeof mindResultSchemas.dialogue>);

/** Zadanie z kluczem: ten sam klucz nie idzie drugi raz (cache), np. "plan:kral:3" = plan Krala na dzień 3. */
export interface MindJob {
  key: string;
  request: MindRequest;
  day: number;
}

/** "17:30" -> minuty od 06:00 (pozycja w planie). */
export function clockToPlanMinute(clock: string): number {
  const [h, m] = clock.split(":").map(Number);
  return (h * 60 + m - 360 + 1440) % 1440;
}

/**
 * Następne zadanie dla Claude albo null. Kolejność: dialog (dzieje się teraz), plan (raz dziennie), refleksja.
 * `done` to klucze już wysłane: każde zadanie idzie najwyżej raz.
 */
export function nextMindJob(world: World, done: ReadonlySet<string>): MindJob | null {
  if (!world.minds) return null;
  const day = dayOf(world.tick);
  const crew = world.agents.filter((a): a is typeof a & { id: CrewId } => isCrew(a.id));

  for (const a of crew) {
    const b = a.talk ? crew.find((x) => x.id === a.talk!.with) : undefined;
    if (!b || a.talk?.tone === "quarrel" || a.id > b.id) continue;
    const key = `dialogue:${a.id}:${b.id}:${day}`;
    const mindA = world.minds[a.id];
    const mindB = world.minds[b.id];
    if (done.has(key) || !mindA || !mindB) continue;
    const memories = retrieve(mindA, [b.name, getRoom(a.room).name], world.tick, 6).results.map((r) => r.memory.text);
    const partnerMemories = retrieve(mindB, [a.name], world.tick, 4).results.map((r) => r.memory.text);
    return { key, day, request: { kind: "dialogue", agentId: a.id, partnerId: b.id, room: a.room, memories, partnerMemories } };
  }

  for (const a of crew) {
    const mind = world.minds[a.id];
    const key = `plan:${a.id}:${day}`;
    if (!mind || done.has(key) || mind.planDay !== day || mind.planSource === "ai" || a.action === "sleeping") continue;
    const memories = scoreMemories(mind, situationQuery(world, a), world.tick)
      .slice(0, 8)
      .map((r) => r.memory.text);
    return { key, day, request: { kind: "plan", agentId: a.id, clock: stationClock(world.tick), memories } };
  }

  for (const a of crew) {
    const mind = world.minds[a.id];
    const last = mind?.memories.filter((m) => m.kind === "reflection").at(-1);
    if (!mind || !last || last.source === "ai" || world.tick - last.tick > 6) continue;
    const key = `reflect:${a.id}:${last.id}`;
    if (done.has(key)) continue;
    const memories = mind.memories
      .filter((m) => m.kind !== "plan")
      .slice(-12)
      .map((m) => m.text);
    return { key, day, request: { kind: "reflect", agentId: a.id, memories } };
  }
  return null;
}

/** Zastosowanie wyniku od Claude (czysty reducer). Niepasujący wynik = świat bez zmian. */
export function applyMindResult(world: World, job: MindJob, result: MindResult): World {
  const id = job.request.agentId;
  if (result.kind === "plan" && job.request.kind === "plan") {
    const steps = result.steps.map((s) => ({ at: clockToPlanMinute(s.time), label: s.activity, room: s.room, goal: s.goal }));
    return applyAiPlan(world, id, job.day, steps);
  }
  if (result.kind === "reflect" && job.request.kind === "reflect") return applyAiReflections(world, id, result.insights);
  if (result.kind === "dialogue" && job.request.kind === "dialogue") return applyAiDialogue(world, id, job.request.partnerId, result.line, result.reply);
  return world;
}
