import { IRIS_REPLIES, openingLines, REPLIES } from "./lines";
import { pick } from "./random";
import { decideByRules, normalizeDecision } from "./rules";
import { getRoom, nextRoom, stationClock } from "./station";
import type { Action, Agent, AgentId, Decision, GoalKind, LogEntry, Rng, World } from "./types";

// Jeden krok symulacji ("tick" = 10 minut czasu stacji). Czysta funkcja:
// dostaje stary świat i zwraca NOWY (nic nie mutuje), więc React może go po prostu podmienić w stanie.

/** Ile ticków obowiązuje cel wybrany przez AI. */
export const AI_LOCK_TICKS = 3;
const MEMORY_SIZE = 5;
const LOG_SIZE = 40;

const ACTION_FOR_GOAL: Record<GoalKind, Action> = {
  work: "working",
  eat: "eating",
  sleep: "sleeping",
  chat: "chatting",
  wander: "idle",
};

/** Potrzeby trzymamy jako ułamki (zmieniają się powoli), a zaokrąglamy dopiero do wyświetlenia. */
export const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value * 10) / 10));

/** "Captain Mara Okafor" -> "Okafor": krótkie imię do dziennika i dymków. */
export function shortName(agent: Pick<Agent, "name">): string {
  return agent.name.split(" ").at(-1) ?? agent.name;
}

function remember(agent: Agent, note: string): Agent {
  return { ...agent, memory: [...agent.memory, note].slice(-MEMORY_SIZE) };
}

/** Zmiana potrzeb i nastroju po jednym ticku. */
export function applyNeeds(agent: Agent, alone: boolean): Agent {
  let { hunger, fatigue, mood } = agent;
  if (agent.organic) {
    // Tempo dobrane do doby: ok. 16 h czuwania podnosi zmęczenie o ~70, 8 h snu je zbija.
    hunger += agent.action === "eating" ? -15 : agent.action === "sleeping" ? 0.3 : 1;
    fatigue += agent.action === "sleeping" ? -1.6 : agent.action === "working" ? 0.8 : 0.6;
    if (hunger > 70) mood -= 1;
    if (fatigue > 70) mood -= 1;
  }
  if (agent.action === "eating") mood += 1.5;
  if (agent.action === "working") mood += 0.3;
  if (agent.action === "chatting") mood += 0.5;
  // Samotność powoli psuje humor, więc mieszkańcy sami szukają towarzystwa.
  if (alone && agent.action !== "sleeping" && agent.organic) mood -= 0.8;
  return { ...agent, hunger: clamp(hunger), fatigue: clamp(fatigue), mood: clamp(mood) };
}

export function tick(world: World, overrides: Partial<Record<AgentId, Decision>>, rng: Rng): World {
  const now = world.tick + 1;
  const clock = stationClock(now);
  const events: string[] = [];

  // 1. Decyzje i ruch: każdy agent robi krok w stronę celu albo zaczyna czynność na miejscu.
  let agents = world.agents.map((agent): Agent => {
    const override = overrides[agent.id];
    const choice = override ? normalizeDecision(agent, override) : decideByRules(agent, world, rng);

    const room = agent.room === choice.room ? agent.room : nextRoom(agent.room, choice.room);
    const action: Action = room === choice.room ? ACTION_FOR_GOAL[choice.goal] : "walking";

    let next: Agent = {
      ...agent,
      goal: choice.goal,
      targetRoom: choice.room,
      thought: choice.thought,
      source: choice.source,
      lockedUntil: override ? now + AI_LOCK_TICKS : agent.lockedUntil,
      room,
      action,
      speech: choice.say ?? null,
    };

    const who = shortName(agent);
    if (choice.say) events.push(`${who}: "${choice.say}"`);
    if (action !== agent.action) {
      if (agent.action === "sleeping") {
        events.push(`${who} woke up.`);
        next = remember(next, `Woke up at ${clock}.`);
      }
      if (action === "sleeping") {
        events.push(`${who} went to sleep in ${getRoom(room).name}.`);
      }
      if (action === "eating") {
        events.push(`${who} is eating in the ${getRoom(room).name}.`);
        next = remember(next, `Ate in the canteen at ${clock}.`);
      }
    }
    return next;
  });

  // 2. Rozmowy: w każdym pokoju z co najmniej dwiema przytomnymi osobami może paść krótka wymiana zdań.
  for (const room of new Set(agents.map((a) => a.room))) {
    const present = agents.filter((a) => a.room === room && a.action !== "sleeping" && a.action !== "walking" && !a.speech);
    if (present.length < 2) continue;

    // W pracy rozmawia się rzadko, przy jedzeniu i wieczorem częściej, a kto szuka towarzystwa, zaczyna od razu.
    const chatter = present.find((a) => a.goal === "chat");
    const atWork = present.every((a) => a.action === "working");
    if (!chatter && rng() >= (atWork ? 0.08 : 0.25)) continue;

    const speaker = chatter ?? pick(present, rng);
    const listener = pick(
      present.filter((a) => a.id !== speaker.id),
      rng,
    );
    const line = pick(openingLines(speaker), rng).replace("{name}", shortName(listener));
    const reply = pick(listener.organic ? REPLIES : IRIS_REPLIES, rng);

    events.push(`${shortName(speaker)} to ${shortName(listener)}: "${line}" / "${reply}"`);
    agents = agents.map((a) => {
      if (a.id === speaker.id) return remember({ ...a, speech: line, action: "chatting", mood: clamp(a.mood + 6) }, `Talked with ${shortName(listener)} in ${getRoom(room).name}.`);
      if (a.id === listener.id) return remember({ ...a, speech: reply, action: "chatting", mood: clamp(a.mood + 6) }, `${shortName(speaker)} said: "${line}"`);
      return a;
    });
  }

  // 3. Potrzeby i nastrój (samotny = nikogo innego w pokoju).
  agents = agents.map((agent) => applyNeeds(agent, !agents.some((o) => o.id !== agent.id && o.room === agent.room)));

  const newEntries: LogEntry[] = events.map((text, i) => ({ id: world.nextLogId + i, tick: now, text: `${clock} ${text}` }));
  return {
    tick: now,
    agents,
    log: [...newEntries.reverse(), ...world.log].slice(0, LOG_SIZE),
    nextLogId: world.nextLogId + events.length,
  };
}
