import { checkWishes, levelFor, payPerTick, xpPerTick } from "./career";
import { careerTitle, PLAYER_ID, PRONOUN_FORMS } from "./character";
import { clamp, shortName, tick } from "./engine";
import { appendLog } from "./log";
import { stepMinds } from "./mind";
import { playerAgent, queueTask, SOCIAL_GIVE_UP, stepNeeds, TASK_TICKS, taskDecision, taskRoom } from "./player";
import { adjustBond, getBond } from "./relations";
import { phaseFor } from "./schedule";
import { resolveSocial, type SocialOutcome } from "./social";
import { getRoom } from "./station";
import type { Agent, AgentId, CrewId, Decision, Player, Rng, Task, World } from "./types";

// Krok gry z postacią gracza. Silnik (engine.tick) zostaje bez zmian dla załogi, a tu dokładamy to, co
// jest tylko u gracza: kolejkę zadań, dodatkowe potrzeby, interakcje, karierę i życzenia.
//
// stepGame = taskDecision -> tick -> afterTick. Wszystko czyste funkcje: ten sam świat + to samo ziarno
// = ten sam wynik, więc całą rozgrywkę da się przetestować bez przeglądarki.

/**
 * Bez gracza i bez umysłów stepGame działa DOKŁADNIE jak tick (stare testy i tryb obserwacji się nie zmieniają).
 * Umysły (sim/mind.ts) dokładają krok po ticku: plan dnia, obserwacje, plotki z rozmów i refleksje.
 */
export function stepGame(world: World, overrides: Partial<Record<AgentId, Decision>>, rng: Rng): World {
  const minds = (next: World) => (world.minds ? stepMinds(world, next) : next);
  if (!world.player) return minds(tick(world, overrides, rng));
  // Gracza nie prowadzi AI: o jej celu decyduje kolejka zadań albo (gdy pusta) jej własne reguły.
  const crewOverrides = { ...overrides };
  delete crewOverrides[PLAYER_ID];
  const decision = taskDecision(world);
  const next = tick(world, decision ? { ...crewOverrides, [PLAYER_ID]: decision } : crewOverrides, rng);
  return minds(afterTick(world, next, rng));
}

const MEMORY_SIZE = 5;
const remember = (agent: Agent, note: string): Agent => ({ ...agent, memory: [...agent.memory, note].slice(-MEMORY_SIZE) });

/** Wynik jednego ticka zadania: czy się skończyło, co zapisać w dzienniku i (przy rozmowie) jej skutki. */
interface TaskStep {
  task: Task;
  done: boolean;
  log?: string;
  social?: { target: Agent; outcome: SocialOutcome };
}

function stepTask(world: World, task: Task, agent: Agent, player: Player, rng: Rng): TaskStep {
  const atTask = agent.action !== "walking" && agent.room === taskRoom(world, task, agent);
  const next: Task = { ...task, age: task.age + 1, progress: task.progress + (atTask ? 1 : 0) };
  const name = shortName(agent);
  const their = PRONOUN_FORMS[player.pronouns].possessive;

  switch (next.kind) {
    case "go":
      return { task: next, done: next.progress >= TASK_TICKS.go };
    case "eat":
      return { task: next, done: atTask && (agent.hunger <= 5 || next.progress >= TASK_TICKS.eat) };
    case "sleep":
      return { task: next, done: atTask && agent.action === "sleeping" && (agent.fatigue <= 5 || next.progress >= TASK_TICKS.sleep) };
    case "work": {
      const done = next.progress >= TASK_TICKS.work;
      return { task: next, done, log: done ? `${name} finished ${their} shift.` : undefined };
    }
    case "relax":
      return { task: next, done: next.progress >= TASK_TICKS.relax };
    case "shower":
      return { task: next, done: atTask && (player.needs.hygiene >= 98 || next.progress >= TASK_TICKS.shower) };
    case "social": {
      const target = world.agents.find((a) => a.id === next.with);
      if (!target) return { task: next, done: true };
      if (target.action === "sleeping") return { task: next, done: true, log: `${shortName(target)} is asleep. ${name} will try later.` };
      if (next.age >= SOCIAL_GIVE_UP) return { task: next, done: true, log: `${name} couldn't catch ${shortName(target)}.` };
      // Rozmowa dopiero, gdy oboje stoją w tym samym pokoju i nikt z nich już nie mówi w tym ticku.
      const ready = atTask && target.action !== "walking" && target.room === agent.room && !agent.speech && !target.speech;
      if (!ready) return { task: next, done: false };
      const outcome = resolveSocial(next.act, { player: agent, target, bond: getBond(world.bonds, PLAYER_ID, target.id), event: world.event, tick: world.tick }, rng);
      return { task: next, done: true, social: { target, outcome } };
    }
  }
}

const ACT_VERB = { talk: "chatted with", joke: "joked with", compliment: "complimented", argue: "argued with" } as const;

/** Zastosowanie skutków rozmowy: relacja, nastroje, dymki, pamięć i potrzeby gracza. */
function applySocial(world: World, player: Player, target: Agent, outcome: SocialOutcome): { world: World; player: Player; log: string } {
  const me = playerAgent(world)!;
  const line = outcome.line.replace("{name}", shortName(target));
  const reply = outcome.reply.replace("{name}", shortName(me));
  const agents = world.agents.map((a): Agent => {
    if (a.id === PLAYER_ID) {
      return { ...a, mood: clamp(a.mood + outcome.playerMood), speech: line, action: "chatting", talk: { with: target.id, tone: outcome.tone } };
    }
    if (a.id === target.id) {
      const note = `${shortName(me)} ${ACT_VERB[outcome.act]} me${outcome.success || outcome.act === "argue" ? "" : " (awkward)"}.`;
      return remember({ ...a, mood: clamp(a.mood + outcome.targetMood), speech: reply, talk: { with: PLAYER_ID, tone: outcome.tone } }, note);
    }
    return a;
  });
  const met = player.stats.met.includes(target.id as CrewId) ? player.stats.met : [...player.stats.met, target.id as CrewId];
  const needs = {
    ...player.needs,
    social: Math.min(100, player.needs.social + outcome.social),
    fun: Math.min(100, player.needs.fun + outcome.fun),
  };
  const log = `${shortName(me)} ${ACT_VERB[outcome.act]} ${shortName(target)}: "${line}" / "${reply}"`;
  return {
    world: { ...world, agents, bonds: adjustBond(world.bonds, PLAYER_ID, target.id, outcome.bond) },
    player: { ...player, needs, stats: { ...player.stats, met } },
    log,
  };
}

/** Wolna wola: gdy kolejka jest pusta, a potrzeba bardzo niska, postać sama dopisuje sobie zadanie (jak w Simsach). */
function freeWill(world: World): { world: World; log?: string } {
  const agent = playerAgent(world);
  const player = world.player;
  if (!agent || !player || player.queue.length > 0 || agent.action === "sleeping" || agent.action === "walking") return { world };
  const phase = phaseFor(agent, world.tick);
  if (phase === "work" || phase === "night") return { world };
  if (player.needs.hygiene < 20) return { world: queueTask(world, { kind: "shower" }), log: `${shortName(agent)} really needs a shower.` };
  if (player.needs.fun < 20) return { world: queueTask(world, { kind: "relax" }), log: `${shortName(agent)} needs some fun.` };
  return { world };
}

/** Wszystko, co dzieje się z graczem po zwykłym ticku silnika. */
export function afterTick(before: World, world: World, rng: Rng): World {
  let player = world.player;
  const me = playerAgent(world);
  const was = playerAgent(before);
  if (!player || !me) return world;
  const logs: string[] = [];
  let agent = me;

  // 1. Statystyki: posiłek i rozmowy zaczęte przez silnik (autonomiczne pogawędki też się liczą).
  let { meals, met } = player.stats;
  if (agent.action === "eating" && was?.action !== "eating") meals += 1;
  if (agent.talk && agent.talk.with !== PLAYER_ID && !met.includes(agent.talk.with as CrewId)) met = [...met, agent.talk.with as CrewId];
  player = { ...player, stats: { ...player.stats, meals, met } };

  // 2. Potrzeby gracza (towarzystwo, zabawa, higiena) i bonusy z cech i przedmiotów.
  const task = player.queue[0];
  const atTask = !!task && agent.action !== "walking" && agent.room === taskRoom(world, task, agent);
  const company = world.agents.some((o) => o.id !== PLAYER_ID && o.room === agent.room && o.action !== "sleeping" && o.action !== "walking");
  const needs = stepNeeds({ agent, player, company, task, atTask });
  player = { ...player, needs: needs.needs };
  agent = { ...agent, mood: clamp(agent.mood + needs.mood), fatigue: clamp(agent.fatigue + needs.fatigue) };

  // 3. Kariera: każdy tick pracy na swoim stanowisku = doświadczenie i pensja.
  if (agent.action === "working" && agent.room === agent.workRoom) {
    const xp = player.xp + xpPerTick(player.traits);
    const level = levelFor(xp);
    if (level > player.level) {
      agent = { ...agent, role: careerTitle(player.job, level) };
      logs.push(`${shortName(agent)} got promoted to ${agent.role}!`);
    }
    player = { ...player, xp, level, credits: player.credits + payPerTick(player.level), stats: { ...player.stats, workTicks: player.stats.workTicks + 1 } };
  }

  let next: World = { ...world, agents: world.agents.map((a) => (a.id === PLAYER_ID ? agent : a)), player };

  // 4. Bieżące zadanie z kolejki: postęp, koniec, a przy rozmowie jej skutki.
  if (task) {
    const step = stepTask(next, task, agent, player, rng);
    if (step.log) logs.push(step.log);
    let queue = step.done ? player.queue.slice(1) : [step.task, ...player.queue.slice(1)];
    if (step.social) {
      const applied = applySocial(next, player, step.social.target, step.social.outcome);
      next = applied.world;
      player = applied.player;
      logs.push(applied.log);
      queue = player.queue.slice(1);
    }
    // Koniec zadania = koniec "blokady" celu: postać od razu wraca do własnego planu dnia.
    const agents = step.done ? next.agents.map((a) => (a.id === PLAYER_ID ? { ...a, lockedUntil: 0 } : a)) : next.agents;
    next = { ...next, agents, player: { ...player, queue } };
  }

  // 5. Wolna wola i życzenia.
  const willed = freeWill(next);
  next = willed.world;
  if (willed.log) logs.push(willed.log);
  const wishes = checkWishes(next, next.player!);
  for (const wish of wishes.fulfilled) logs.push(`Wish fulfilled: ${wish.text} (+${wish.reward} credits).`);
  next = { ...next, player: wishes.player };

  return appendLog(next, logs);
}

export { appendLog };

/** Opis miejsca zadania do panelu ("Canteen", "Kral"), z aktualnym położeniem rozmówcy. */
export function taskWhere(world: World, task: Task): string {
  const agent = playerAgent(world);
  if (!agent) return "";
  if (task.kind === "social") {
    const target = world.agents.find((a) => a.id === task.with);
    return target ? shortName(target) : "";
  }
  return getRoom(taskRoom(world, task, agent)).name;
}
