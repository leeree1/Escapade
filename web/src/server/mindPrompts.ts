import { mindResultSchemas, type MindRequest, type MindResult } from "@/sim/mindJobs";
import { personaBrief } from "@/sim/personas";
import { CREW, getRoom, ROOM_IDS } from "@/sim/station";
import type { CrewId } from "@/sim/types";

// Prompty dla umysłów (plan dnia, refleksja, dialog) i ścisłe sprawdzenie odpowiedzi.
// Model dostaje osobowość + kilka wspomnień wybranych przez wyszukiwanie (recency + importance + relevance),
// a ma oddać WYŁĄCZNIE JSON w podanym kształcie. Zły JSON = błąd = gra zostaje przy wyniku reguł.

export const MIND_RULES = [
  "You play residents of Kepler Town, a small, friendly life simulation on a space station.",
  "Stay in character. Keep it light and kind: no violence, no romance, no sabotage.",
  "Answer ONLY with the JSON object that is asked for. No code fences, no extra text.",
].join("\n");

function who(id: CrewId): string {
  const agent = CREW.find((a) => a.id === id)!;
  return `${agent.name}, ${agent.role.toLowerCase()} (works in ${getRoom(agent.workRoom).name}).\n${personaBrief(id)}`;
}

const list = (items: string[]) => (items.length ? items.map((m) => `- ${m}`).join("\n") : "- nothing yet");

export function buildMindPrompt(request: MindRequest): string {
  switch (request.kind) {
    case "plan":
      return [
        `YOU ARE: ${who(request.agentId)}`,
        `IT IS ${request.clock}. You just woke up. Plan the rest of today, from now until you go to sleep.`,
        `WHAT YOU REMEMBER:\n${list(request.memories)}`,
        `Rooms: ${ROOM_IDS.join(", ")}. Eat in canteen, sleep in habitat. Goals: work, eat, sleep, chat, wander.`,
        'Return {"steps": [{"time": "HH:MM", "activity": "short phrase", "room": "...", "goal": "..."}]} with 5-10 steps in time order.',
      ].join("\n");
    case "reflect":
      return [
        `YOU ARE: ${who(request.agentId)}`,
        `YOUR RECENT MEMORIES:\n${list(request.memories)}`,
        "What 1 or 2 high-level insights can you draw from these memories? Write them in first person, one sentence each.",
        'Return {"insights": ["...", "..."]}.',
      ].join("\n");
    case "dialogue":
      return [
        `SPEAKER: ${who(request.agentId)}`,
        `LISTENER: ${who(request.partnerId)}`,
        `PLACE: ${getRoom(request.room).name}.`,
        `WHAT THE SPEAKER REMEMBERS:\n${list(request.memories)}`,
        `WHAT THE LISTENER REMEMBERS:\n${list(request.partnerMemories)}`,
        "Write one short line the speaker says and one short reply. Use the memories: news, plans, feelings. Max 15 words each.",
        'Return {"line": "...", "reply": "..."}.',
      ].join("\n");
  }
}

/** Wyciąga JSON z odpowiedzi (czasem i tak doda ```json) i sprawdza go zodem. Null = odrzucamy. */
export function parseMindResult(kind: MindRequest["kind"], text: string): MindResult | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();
  let json: unknown;
  try {
    json = JSON.parse(cleaned);
  } catch {
    return null;
  }
  const parsed = mindResultSchemas[kind].safeParse(json);
  return parsed.success ? ({ kind, ...parsed.data } as MindResult) : null;
}
