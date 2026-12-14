import { PLAYER_ID } from "./character";
import { leisureOf } from "./schedule";
import { getRoom } from "./station";
import type { Agent, Decision, ItemId, Player, PlayerNeeds, RoomId, Task, World } from "./types";

// Kolejka zadań gracza (jak w Simsach: "idź zjeść, potem do pracy, potem pogadaj z Kralem")
// i jej potrzeby. Czyste funkcje typu reducer: (świat, akcja) -> nowy świat.

export const QUEUE_MAX = 5;

/** Zadanie bez liczników: tak przychodzi z interfejsu. */
export type TaskInput = Task extends infer T ? (T extends Task ? Omit<T, "progress" | "age"> : never) : never;

/** Ile ticków "na miejscu" trwa zadanie (po spacerze postać zostaje 30 min, zanim wróci do planu dnia), zanim się skończy (sen i jedzenie kończą się wcześniej, gdy potrzeba jest zaspokojona). */
export const TASK_TICKS = { go: 3, eat: 8, sleep: 60, work: 12, relax: 6, shower: 4 } as const;
/** Po tylu tickach rezygnujemy z rozmowy, jeśli nie da się dogonić tej osoby. */
export const SOCIAL_GIVE_UP = 24;

/** Miejsca, w których da się odpocząć (zabawa rośnie). */
export const RELAX_ROOMS: readonly RoomId[] = ["lounge", "plaza", "greenhouse"];

export function makeTask(input: TaskInput): Task {
  return { ...input, progress: 0, age: 0 } as Task;
}

/** Reducer: dodaje zadanie na koniec kolejki (pełna kolejka = bez zmian). */
export function queueTask(world: World, input: TaskInput): World {
  if (!world.player || world.player.queue.length >= QUEUE_MAX) return world;
  return { ...world, player: { ...world.player, queue: [...world.player.queue, makeTask(input)] } };
}

/**
 * Reducer: usuwa zadanie z kolejki. Anulowanie bieżącego (index 0) zdejmuje też "blokadę" celu,
 * żeby postać od razu wróciła do własnego planu dnia.
 */
export function cancelTask(world: World, index: number): World {
  if (!world.player || index < 0 || index >= world.player.queue.length) return world;
  const queue = world.player.queue.filter((_, i) => i !== index);
  const agents = index === 0 ? world.agents.map((a) => (a.id === PLAYER_ID ? { ...a, lockedUntil: 0 } : a)) : world.agents;
  return { ...world, agents, player: { ...world.player, queue } };
}

export function playerAgent(world: World): Agent | null {
  return world.agents.find((a) => a.id === PLAYER_ID) ?? null;
}

/** Gdzie trzeba być, żeby wykonać zadanie. Przy rozmowie: tam, gdzie jest (albo dokąd idzie) ta osoba. */
export function taskRoom(world: World, task: Task, agent: Agent): RoomId {
  switch (task.kind) {
    case "go":
      return task.room;
    case "eat":
      return "canteen";
    case "sleep":
    case "shower":
      return "habitat";
    case "work":
      return agent.workRoom;
    case "relax":
      return leisureOf(agent);
    case "social": {
      const target = world.agents.find((a) => a.id === task.with);
      if (!target) return agent.room;
      return target.action === "walking" ? target.targetRoom : target.room;
    }
  }
}

const THOUGHT: Record<Task["kind"], string> = {
  go: "On my way.",
  eat: "Time to eat something.",
  sleep: "Bed. Now.",
  work: "Let's get some work done.",
  relax: "I deserve a break.",
  shower: "A quick sonic shower.",
  social: "I want to talk to someone.",
};

/** Decyzja dla silnika na podstawie pierwszego zadania w kolejce (albo null = postać żyje sama, jak reszta). */
export function taskDecision(world: World): Decision | null {
  const agent = playerAgent(world);
  const task = world.player?.queue[0];
  if (!agent || !task) return null;
  const room = taskRoom(world, task, agent);
  // Rozmowa z kimś to cel "wander", a nie "chat": przy "chat" silnik sam zaczynałby pogawędkę co tick,
  // a my chcemy, żeby padła dokładnie ta interakcja, którą wybrał gracz (rozstrzyga ją game.ts).
  const goal = task.kind === "eat" || task.kind === "sleep" || task.kind === "work" ? task.kind : "wander";
  const thought = task.kind === "go" ? `Heading to the ${getRoom(room).name}.` : THOUGHT[task.kind];
  return { goal, room, thought, source: "rules" };
}

export interface NeedsContext {
  agent: Agent;
  player: Player;
  /** Czy ktoś przytomny jest w tym samym pokoju. */
  company: boolean;
  /** Bieżące zadanie i czy postać już jest na miejscu. */
  task: Task | undefined;
  atTask: boolean;
}

const clampNeed = (value: number) => Math.max(0, Math.min(100, Math.round(value * 10) / 10));
const owns = (player: Player, item: ItemId) => player.owned.includes(item);

/**
 * Jeden tick potrzeb gracza: towarzystwo, zabawa, higiena. Zwraca nowe potrzeby i dodatkowe zmiany
 * nastroju/zmęczenia (głód i zmęczenie liczy już silnik, tu tylko bonusy z cech i przedmiotów).
 */
export function stepNeeds(ctx: NeedsContext): { needs: PlayerNeeds; mood: number; fatigue: number } {
  const { agent, player, company, task, atTask } = ctx;
  const traits = player.traits;
  const asleep = agent.action === "sleeping";
  let { social, fun, hygiene } = player.needs;
  let mood = 0;
  let fatigue = 0;

  // Towarzystwo: spada w samotności, rośnie w rozmowie. Towarzyska traci szybciej, samotnik wolniej.
  const socialDecay = traits.includes("sociable") ? 1.5 : traits.includes("loner") ? 0.5 : 1;
  if (asleep) social -= 0.1;
  else if (agent.action === "chatting") social += 3;
  else social -= (company ? 0.15 : 0.5) * socialDecay;

  // Zabawa: odpoczynek w parku/klubie/szklarni, praca nudzi (chyba że jesteś pracoholiczką).
  const relaxing = !asleep && agent.action === "idle" && RELAX_ROOMS.includes(agent.room);
  if (asleep) fun -= 0.05;
  else if (relaxing) {
    let gain = task?.kind === "relax" && atTask ? 4 : 1.5;
    if (traits.includes("creative")) gain *= 1.5;
    if (agent.room === "lounge" && owns(player, "arcade")) gain *= 1.5;
    fun += gain;
  } else if (agent.action === "working") fun += traits.includes("workaholic") ? 0.2 : -0.5;
  else fun -= 0.35;

  // Higiena: prysznic w sypialni, praca brudzi. Pedantka brudzi się wolniej.
  const neat = traits.includes("neat") ? 0.5 : 1;
  if (task?.kind === "shower" && atTask) hygiene += owns(player, "shower") ? 37.5 : 25;
  else if (asleep) hygiene -= 0.1 * neat;
  else hygiene -= (agent.action === "working" ? 0.5 : 0.3) * neat;

  // Nastrój: każda bardzo niska potrzeba boli, a gdy wszystko jest dobrze, humor rośnie.
  const low = [social, fun, hygiene].filter((v) => v < 25).length;
  mood -= low * 0.6;
  if (social >= 60 && fun >= 60 && hygiene >= 60) mood += 0.3;
  if (traits.includes("cheerful")) mood += 0.15;
  if (agent.room === "habitat" && owns(player, "plant")) mood += 0.2;

  // Przedmioty: lepsze łóżko = szybszy odpoczynek, ekspres = energia przy jedzeniu.
  if (asleep && owns(player, "bunk")) fatigue -= 0.6;
  if (agent.action === "eating" && owns(player, "espresso")) fatigue -= 2;

  return { needs: { social: clampNeed(social), fun: clampNeed(fun), hygiene: clampNeed(hygiene) }, mood, fatigue };
}
