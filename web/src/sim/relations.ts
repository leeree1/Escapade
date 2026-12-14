import type { Agent, AgentId, Bonds, World } from "./types";

// Relacje między mieszkańcami. Bardzo prosty model: jedna liczba na parę, od -100 do 100.
// - rośnie powoli, gdy dwie osoby są przytomne w tym samym pokoju (wspólna praca, posiłek, impreza),
// - rośnie po zwykłej rozmowie,
// - spada po kłótni.
// Wszystko to czyste funkcje: dostają stare relacje i zwracają NOWY obiekt.

export const FRIEND_AT = 40;
export const RIVAL_AT = -25;

/** Ile relacja rośnie za jeden tick spędzony razem i za jedną rozmowę / ile spada po kłótni. */
export const TOGETHER_GAIN = 0.15;
export const CHAT_GAIN = 3;
export const QUARREL_LOSS = 10;

/** Kilka relacji na start, żeby od razu było widać charaktery (reszta zaczyna od 0). */
export const INITIAL_BONDS: Bonds = {
  "kral|okafor": -15, // kapitan ciągle budzi zaspanego inżyniera
  "mendez|sato": 30, // lekarka i botanik razem tęsknią za Ziemią
  "brooks|haddad": 30, // pilotka i muzyk: stali bywalcy klubu
  "kral|tanaka": 20, // inżynier uwielbia makaron kucharki
  "kral|rivera": 35, // mistrz i uczennica w Life Support
  "novak|sato": 25, // lekarka i pielęgniarka
  "brooks|petrov": -30, // pilotka parkuje krzywo, a magazynier to liczy
  "chen|tanaka": 25, // dwie kucharki, jedna kuchnia
  "haddad|reyes": 20, // klub nocą
  "adeyemi|okafor": 20, // kapitan ufa nawigatorowi
  "lindqvist|mendez": -10, // wieczny spór o nawóz
  "moreau|sato": 15, // stary ogrodnik przynosi lekarce kwiaty
};

/** Klucz pary niezależny od kolejności: bondKey("okafor", "kral") === bondKey("kral", "okafor"). */
export function bondKey(a: AgentId, b: AgentId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function getBond(bonds: Bonds, a: AgentId, b: AgentId): number {
  return bonds[bondKey(a, b)] ?? 0;
}

const clampBond = (value: number) => Math.max(-100, Math.min(100, Math.round(value * 100) / 100));

/** Nowe relacje ze zmienioną jedną parą (stary obiekt zostaje nietknięty). */
export function adjustBond(bonds: Bonds, a: AgentId, b: AgentId, delta: number): Bonds {
  if (a === b) return bonds;
  return { ...bonds, [bondKey(a, b)]: clampBond(getBond(bonds, a, b) + delta) };
}

export type BondLabel = "friend" | "rival" | "neutral";

export function bondLabel(value: number): BondLabel {
  if (value >= FRIEND_AT) return "friend";
  if (value <= RIVAL_AT) return "rival";
  return "neutral";
}

/** Każda para przytomnych osób w tym samym pokoju trochę się do siebie zbliża. */
export function growTogether(bonds: Bonds, agents: readonly Agent[]): Bonds {
  const awake = agents.filter((a) => a.action !== "sleeping" && a.action !== "walking");
  let next = bonds;
  for (let i = 0; i < awake.length; i++) {
    for (let j = i + 1; j < awake.length; j++) {
      if (awake[i].room === awake[j].room) next = adjustBond(next, awake[i].id, awake[j].id, TOGETHER_GAIN);
    }
  }
  return next;
}

export interface Relation {
  id: AgentId;
  name: string;
  value: number;
  label: BondLabel;
}

/** Relacje jednej osoby, od najsilniejszych (przyjaźń albo wrogość) do najsłabszych. */
export function relationsOf(world: Pick<World, "agents" | "bonds">, id: AgentId): Relation[] {
  return world.agents
    .filter((other) => other.id !== id)
    .map((other) => {
      const value = Math.round(getBond(world.bonds, id, other.id));
      return { id: other.id, name: other.name, value, label: bondLabel(value) };
    })
    .sort((x, y) => Math.abs(y.value) - Math.abs(x.value));
}
