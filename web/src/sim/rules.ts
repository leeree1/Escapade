import { eventPlan, type EventPlan } from "./events";
import { IRIS_THOUGHTS, THOUGHTS } from "./lines";
import { plannedVisit } from "./mind";
import { taskDecision } from "./projects";
import { pick } from "./random";
import { isWorkTime, leisureOf, phaseFor } from "./schedule";
import { findPath } from "./station";
import type { Agent, Decision, GoalKind, RoomId, Rng, World } from "./types";

// Darmowy "mózg" mieszkańca: maszyna stanów oparta na planie dnia i potrzebach.
// Działa zawsze, bez klucza API. Model językowy (jeśli włączony) tylko czasem go zastępuje.
//
// Kolejność (od najważniejszego):
// 0. polecenie gracza z terminala (budowa, rozmowa, eliminacja: patrz sim/projects.ts), chyba że potrzeba jest krytyczna,
// 1. trwające jedzenie/sen nie są przerywane bez powodu,
// 2. cel od AI obowiązuje kilka ticków (chyba że coś jest pilne),
// 3. pilne potrzeby (bardzo zmęczony / bardzo głodny),
// 4. zdarzenie losowe (awaria, burza meteorytowa, urodziny) zmienia plan dnia,
// 5. plan dnia: noc = sen, posiłek = stołówka, praca = stanowisko, wieczór = ulubione miejsce albo towarzystwo.

export const SLEEP_AT = 85;
export const EAT_AT = 70;
export const LONELY_AT = 35;
/** Powyżej tego progu potrzeba jest pilna i wygrywa nawet z decyzją AI. */
export const URGENT_AT = 92;

/** Miejsce, w którym da się zrealizować cel (jeść można tylko w stołówce, spać w sypialni). */
export function roomForGoal(agent: Agent, goal: GoalKind, preferred: RoomId): RoomId {
  if (goal === "eat") return "canteen";
  if (goal === "sleep") return "habitat";
  if (goal === "work") return agent.workRoom;
  return preferred;
}

function thoughtFor(agent: Agent, goal: GoalKind, rng: Rng): string {
  return pick(agent.organic ? THOUGHTS[goal] : IRIS_THOUGHTS[goal], rng);
}

/**
 * Nowa decyzja. Jeśli cel się nie zmienił, zostawiamy starą myśl (żeby myśli nie "migały" co tick).
 */
function decision(agent: Agent, goal: GoalKind, room: RoomId, rng: Rng): Decision {
  const target = roomForGoal(agent, goal, room);
  if (agent.goal === goal && agent.targetRoom === target && agent.source === "rules") {
    return { goal, room: target, thought: agent.thought, source: "rules" };
  }
  return { goal, room: target, thought: thoughtFor(agent, goal, rng), source: "rules" };
}

/** Decyzja wynikająca ze zdarzenia. Tak jak wyżej: ta sama myśl, dopóki cel się nie zmienia. */
function fromEvent(agent: Agent, plan: EventPlan): Decision {
  const room = roomForGoal(agent, plan.goal, plan.room);
  const same = agent.goal === plan.goal && agent.targetRoom === room && agent.source === "rules";
  return { goal: plan.goal, room, thought: same ? agent.thought : plan.thought, source: "rules" };
}

/**
 * Poprawia decyzję (np. z AI) tak, żeby miała sens w świecie gry:
 * IRIS nie je i nie śpi, a jedzenie i sen mają swoje miejsca.
 */
export function normalizeDecision(agent: Agent, input: Decision): Decision {
  const goal: GoalKind = !agent.organic && (input.goal === "eat" || input.goal === "sleep") ? "work" : input.goal;
  return { ...input, goal, room: roomForGoal(agent, goal, input.room) };
}

/** Miejsce najbliższej osoby, która nie śpi (do rozmowy). */
export function nearestCompanionRoom(agent: Agent, world: World): RoomId | null {
  // Nie gonimy kogoś, kto akurat idzie: liczą się tylko osoby, które gdzieś stoją i nie śpią.
  let best: { room: RoomId; distance: number } | null = null;
  for (const other of world.agents) {
    if (other.id === agent.id || other.action === "sleeping" || other.action === "walking") continue;
    const distance = findPath(agent.room, other.room).length;
    if (!best || distance < best.distance) best = { room: other.room, distance };
  }
  return best?.room ?? null;
}

export function decideByRules(agent: Agent, world: World, rng: Rng): Decision {
  const keep = (): Decision => ({ goal: agent.goal, room: agent.targetRoom, thought: agent.thought, source: agent.source });
  const phase = phaseFor(agent, world.tick);
  const urgent = agent.fatigue >= URGENT_AT || agent.hunger >= URGENT_AT;

  // 0. Zadanie od gracza przerywa nawet sen i posiłek. Własny pomysł mieszkańca czeka na wolną chwilę (punkt 5).
  const task = agent.task ? taskDecision(agent, world) : null;
  if (task && agent.task?.by === "player" && !(agent.organic && urgent)) return task;

  // 1. Sen trwa całą noc (albo dopóki ktoś bardzo zmęczony nie odpocznie), jedzenie aż do najedzenia.
  if (agent.action === "sleeping" && (phase === "night" || agent.fatigue > 30)) return keep();
  if (agent.action === "eating" && agent.hunger > 10) return keep();

  // 2. Cel wymyślony przez AI obowiązuje kilka ticków, chyba że coś jest naprawdę pilne.
  if (world.tick < agent.lockedUntil && !urgent) return keep();

  if (agent.organic) {
    // 3. Pilne potrzeby wygrywają z planem dnia.
    if (agent.fatigue >= SLEEP_AT) return decision(agent, "sleep", "habitat", rng);
    if (agent.hunger >= EAT_AT) return decision(agent, "eat", "canteen", rng);
  }

  // 4. Zdarzenie losowe ma pierwszeństwo przed zwykłym planem dnia.
  const plan = eventPlan(agent, world.event, world.tick);
  if (plan) return fromEvent(agent, plan);

  if (agent.organic) {
    // 5. Plan dnia.
    if (phase === "night") return decision(agent, "sleep", "habitat", rng);
    if (phase === "morning") return { goal: "wander", room: "habitat", thought: "Morning. Coffee first, then the world.", source: "rules" };
  }

  // Własny projekt (albo zadanie gracza po zaspokojeniu pilnej potrzeby): przed zwykłą pracą.
  if (task) return task;

  if (isWorkTime(agent, phase)) return decision(agent, "work", agent.workRoom, rng);

  if (agent.organic && (phase === "breakfast" || phase === "lunch" || phase === "dinner")) {
    // Na posiłek idzie się, gdy jest się choć trochę głodnym; najedzony siedzi dalej przy stole albo odpoczywa.
    if (agent.hunger > 20) return decision(agent, "eat", "canteen", rng);
    return decision(agent, "chat", "canteen", rng);
  }

  // Wieczór z planem: umówiona wizyta u przyjaciela (np. żeby opowiedzieć mu plotkę). Działa tylko z umysłami.
  const visit = world.minds ? plannedVisit(world, agent) : null;
  if (visit) return { goal: "chat", room: visit.room, thought: visit.thought, source: "rules" };

  // Wieczór (albo przerwa): samotny szuka towarzystwa, reszta idzie w ulubione miejsce.
  if (agent.mood < LONELY_AT) {
    const room = nearestCompanionRoom(agent, world);
    if (room) return decision(agent, "chat", room, rng);
  }
  return decision(agent, "wander", leisureOf(agent), rng);
}
