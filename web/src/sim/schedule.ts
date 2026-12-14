import type { Agent, CrewId, RoomId } from "./types";

// Plan dnia w miasteczku. Dzięki niemu mieszkańcy zachowują się "po ludzku":
// śpią w nocy, jedzą o stałych porach, pracują w dzień, a wieczorem odpoczywają.

export type Phase = "night" | "morning" | "breakfast" | "work" | "lunch" | "dinner" | "evening";

/** Minuta doby dla ticka (start o 06:00, tick = 10 minut). */
export function minuteOfDay(tick: number): number {
  return (6 * 60 + tick * 10) % (24 * 60);
}

// Każdy ma trochę inny rytm (przesunięcie w minutach), żeby nie wstawali i nie szli jeść jednocześnie.
const OFFSET: Record<CrewId, number> = {
  okafor: -20, // kapitan wstaje najwcześniej
  iris: 0,
  kral: 30, // inżynier lubi pospać
  sato: 0,
  mendez: 10,
  brooks: 20,
  tanaka: -40, // kucharka musi być w kuchni przed śniadaniem
  haddad: 40, // muzyk kładzie się i wstaje najpóźniej
};

/** Przesunięcie rytmu w minutach dla danego mieszkańca. */
export function offsetOf(agent: Pick<Agent, "id">): number {
  return OFFSET[agent.id];
}

/** W jakiej części dnia jest teraz ten mieszkaniec. */
export function phaseFor(agent: Pick<Agent, "id">, tick: number): Phase {
  const m = (minuteOfDay(tick) - offsetOf(agent) + 24 * 60) % (24 * 60);
  const h = m / 60;
  if (h >= 22.5 || h < 6.5) return "night";
  if (h < 7) return "morning";
  if (h < 8) return "breakfast";
  if (h < 12) return "work";
  if (h < 13) return "lunch";
  if (h < 17.5) return "work";
  if (h < 18.5) return "evening";
  if (h < 19.5) return "dinner";
  return "evening";
}

/** Ulubione miejsce na wieczór: każdy ma swoje, jak w prawdziwym życiu. */
export const LEISURE: Record<CrewId, RoomId> = {
  okafor: "plaza",
  iris: "tower",
  kral: "lounge",
  sato: "greenhouse",
  mendez: "plaza",
  brooks: "lounge",
  tanaka: "lounge",
  haddad: "plaza", // w klubie pracuje cały dzień, więc na przerwę wychodzi do parku
};

/** Ulubione miejsce na wieczór. */
export function leisureOf(agent: Pick<Agent, "id">): RoomId {
  return LEISURE[agent.id];
}

/** Czy w tej porze ten mieszkaniec pracuje (kucharka w porze posiłków, muzyk wieczorem). */
export function isWorkTime(agent: Pick<Agent, "id">, phase: Phase): boolean {
  if (agent.id === "iris") return true;
  if (agent.id === "tanaka") return phase === "breakfast" || phase === "lunch" || phase === "dinner" || phase === "work";
  if (agent.id === "haddad") return phase === "work" || phase === "evening";
  return phase === "work";
}
