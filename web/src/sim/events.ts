import { pick } from "./random";
import { minuteOfDay } from "./schedule";
import { getRoom } from "./station";
import type { Agent, EventKind, GoalKind, RoomId, Rng, StationEvent, World } from "./types";

// Zdarzenia losowe: awaria prądu, burza meteorytowa i urodziny.
// Losujemy je z tego samego generatora z ziarnem co resztę symulacji, więc ten sam seed = te same zdarzenia
// (symulacja zostaje powtarzalna i testowalna).
//
// Każde zdarzenie ma:
// - czas trwania (w tickach),
// - wpływ na plan dnia (gdzie ludzie idą),
// - wpływ na nastrój (co tick),
// - wpis w dzienniku na początku i na końcu.

export const EVENT_KINDS: readonly EventKind[] = ["outage", "meteor", "birthday"];

/** Szansa na nowe zdarzenie w jednym ticku (ok. 1-2 zdarzenia na dzień). */
export const EVENT_CHANCE = 0.03;
/** Przerwa po zdarzeniu, zanim może zacząć się następne (18 ticków = 3 h). */
export const CALM_TICKS = 18;

/** Ile trwa każde zdarzenie (tick = 10 minut). */
export const EVENT_DURATION: Record<EventKind, number> = {
  outage: 6, // 1 h
  meteor: 4, // 40 min
  birthday: 9, // 1,5 h
};

/**
 * Zdarzenia zaczynają się tylko między 08:00 a 19:30. Najdłuższe trwa 1,5 h, więc wszystko kończy się
 * przed 21:00, zanim ktokolwiek pójdzie spać (najwcześniej 21:50). Dzięki temu noc zostaje na sen.
 */
export const EVENT_WINDOW = { from: 8 * 60, to: 19 * 60 + 30 };

export const EVENT_TITLE: Record<EventKind, string> = {
  outage: "Power outage",
  meteor: "Meteor storm",
  birthday: "Birthday party",
};

/** Gdzie ludzie się zbierają w czasie zdarzenia. */
export const EVENT_ROOM: Record<EventKind, RoomId> = {
  outage: "canteen", // w stołówce są świece i ciepła kuchenka gazowa
  meteor: "habitat", // sypialnia ma najgrubszy pancerz
  birthday: "lounge",
};

export function isActive(event: StationEvent | null, tick: number): event is StationEvent {
  return event !== null && tick < event.endsAt;
}

/**
 * Krok zdarzeń dla nowego ticka `now`: kończy trwające zdarzenie albo (czasem) losuje nowe.
 * Zwraca nowy stan zdarzeń i teksty do dziennika.
 */
export function stepEvents(world: Pick<World, "event" | "calmUntil" | "agents">, now: number, rng: Rng) {
  const log: string[] = [];
  let { event, calmUntil } = world;

  if (event && now >= event.endsAt) {
    log.push(endText(event, world.agents));
    event = null;
    calmUntil = now + CALM_TICKS;
  }

  const minute = minuteOfDay(now);
  const inWindow = minute >= EVENT_WINDOW.from && minute <= EVENT_WINDOW.to;
  // rng() wołamy tylko wtedy, gdy zdarzenie w ogóle może się zacząć, więc noc nie "zużywa" losowości.
  if (!event && now >= calmUntil && inWindow && rng() < EVENT_CHANCE) {
    const kind = pick(EVENT_KINDS, rng);
    const organic = world.agents.filter((a) => a.organic);
    const hostId = kind === "birthday" && organic.length > 0 ? pick(organic, rng).id : null;
    event = { kind, startedAt: now, endsAt: now + EVENT_DURATION[kind], hostId };
    log.push(startText(event, world.agents));
  }

  return { event, calmUntil, log };
}

function hostName(event: StationEvent, agents: readonly Agent[]): string {
  const host = agents.find((a) => a.id === event.hostId);
  return host ? (host.name.split(" ").at(-1) ?? host.name) : "someone";
}

function startText(event: StationEvent, agents: readonly Agent[]): string {
  switch (event.kind) {
    case "outage":
      return "ALERT: Power outage! Lights are down. Crew gathers in the Canteen.";
    case "meteor":
      return "ALERT: Meteor storm! Everyone to the Habitat shelter.";
    case "birthday":
      return `It's ${hostName(event, agents)}'s birthday! Party in the ${getRoom("lounge").name}.`;
  }
}

function endText(event: StationEvent, agents: readonly Agent[]): string {
  switch (event.kind) {
    case "outage":
      return "Power restored. Kral gets the credit.";
    case "meteor":
      return "Meteor storm is over. Hull intact.";
    case "birthday":
      return `The party for ${hostName(event, agents)} is over. Back to routine.`;
  }
}

export interface EventPlan {
  goal: GoalKind;
  room: RoomId;
  thought: string;
}

/**
 * Co zdarzenie każe zrobić temu mieszkańcowi (albo null = zwykły plan dnia).
 * Wyjątki są "po ludzku": inżynier naprawia prąd zamiast siedzieć w stołówce, a IRIS (hologram)
 * nie boi się meteorów, ale na urodziny przychodzi.
 */
export function eventPlan(agent: Agent, event: StationEvent | null, tick: number): EventPlan | null {
  if (!isActive(event, tick)) return null;
  switch (event.kind) {
    case "outage":
      if (!agent.organic) return null;
      if (agent.id === "kral") return { goal: "work", room: "lifesupport", thought: "Main breaker tripped again. On it!" };
      return { goal: "chat", room: "canteen", thought: "It is dark. Let's stick together in the canteen." };
    case "meteor":
      if (!agent.organic) return null;
      return { goal: "wander", room: "habitat", thought: "Meteors! The habitat has the thickest walls." };
    case "birthday":
      return {
        goal: "chat",
        room: "lounge",
        thought: agent.id === event.hostId ? "My birthday! I hope there is cake." : "Party in the lounge. I will bring a smile.",
      };
  }
}

/** Wpływ zdarzenia na nastrój w jednym ticku. */
export function eventMoodDelta(agent: Agent, event: StationEvent | null, tick: number): number {
  if (!isActive(event, tick) || !agent.organic) return 0;
  switch (event.kind) {
    case "outage":
      return -0.4; // ciemno i zimno
    case "meteor":
      return agent.room === "habitat" ? -0.3 : -1; // w schronie trochę spokojniej
    case "birthday":
      return agent.room === "lounge" ? 1 : 0;
  }
}
