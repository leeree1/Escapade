import type { Agent, CrewId, RoomId, Trait } from "./types";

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
  rivera: 10,
  novak: -10,
  adeyemi: -30,
  lindqvist: 0,
  petrov: 20,
  chen: -50, // piekarka wstaje przed wszystkimi
  reyes: 50, // barmanka to nocny marek
  moreau: -20,
};

/** Wystarczy id i (opcjonalnie) cechy: postać gracza ma rytm zależny od cech, załoga ma stały. */
type Who = Pick<Agent, "id"> & { traits?: readonly Trait[] };

/** Przesunięcie rytmu w minutach. Nocny marek wstaje i kładzie się godzinę później, ranny ptaszek 40 minut wcześniej. */
export function offsetOf(agent: Who): number {
  if (agent.id !== "player") return OFFSET[agent.id];
  if (agent.traits?.includes("night_owl")) return 60;
  if (agent.traits?.includes("early_bird")) return -40;
  return 0;
}

/** W jakiej części dnia jest teraz ten mieszkaniec. */
export function phaseFor(agent: Who, tick: number): Phase {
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
  rivera: "lounge",
  novak: "greenhouse",
  adeyemi: "plaza",
  lindqvist: "lounge",
  petrov: "canteen",
  chen: "plaza",
  reyes: "plaza",
  moreau: "greenhouse",
};

/** Ulubione miejsce na wieczór. Gracza wybieramy po cechach: towarzyska idzie do parku, samotniczka do szklarni. */
export function leisureOf(agent: Who): RoomId {
  if (agent.id !== "player") return LEISURE[agent.id];
  if (agent.traits?.includes("sociable")) return "plaza";
  if (agent.traits?.includes("loner")) return "greenhouse";
  return "lounge";
}

/** Czy w tej porze ten mieszkaniec pracuje (kucharka w porze posiłków, muzyk wieczorem). */
export function isWorkTime(agent: Pick<Agent, "id">, phase: Phase): boolean {
  if (agent.id === "iris") return true;
  if (agent.id === "tanaka" || agent.id === "chen") return phase === "breakfast" || phase === "lunch" || phase === "dinner" || phase === "work";
  if (agent.id === "haddad" || agent.id === "reyes") return phase === "work" || phase === "evening";
  return phase === "work";
}
