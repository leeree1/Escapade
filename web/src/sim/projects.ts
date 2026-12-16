import { appendLog } from "./log";
import { remember } from "./mind";
import { adjustBond, getBond } from "./relations";
import { createRng } from "./random";
import { CREW, findPath, getRoom } from "./station";
import type { Agent, CrewId, Decision, Fallen, ModuleKind, ObjectKind, Project, RoomId, Task, TaskOrigin, World } from "./types";

// Zadania mieszkańców: budowa nowych modułów i obiektów, rozmowa z wybraną osobą i "eliminacja" (mechanika gry jak w The Sims:
// postać znika z gry, zostaje pomnik, inni ją opłakują). Wszystko to czyste funkcje: stary świat -> NOWY świat.
//
// Jak to działa:
// 1. Polecenie (z terminala albo własny pomysł) tworzy ZADANIE na mieszkańcu (agent.task) i, przy budowie, PROJEKT w świecie.
// 2. Reguły (rules.ts) widzą zadanie i prowadzą mieszkańca na miejsce (taskDecision).
// 3. Po każdym ticku stepTasks sprawdza, kto dotarł: budowniczy dokłada pracę (1 na tick), a gdy skończy, moduł albo obiekt
//    pojawia się w 3D. Rozmowa kończy się, gdy para porozmawiała. Eliminacja zachodzi, gdy obie osoby są w jednym pokoju.
// 4. Z polem `projects` w świecie (addTown) mieszkańcy czasem sami wpadają na pomysł, co zbudować (autonomia).

// ---------- Katalog ----------

export const MODULE_KINDS = ["observatory", "gym", "library", "workshop", "arcade", "garden"] as const satisfies readonly ModuleKind[];
export const OBJECT_KINDS = ["statue", "bench", "plant", "lamp", "telescope", "robot", "fountain", "jukebox"] as const satisfies readonly ObjectKind[];

/** Nazwa w grze i ile ticków pracy (tick = 10 minut): moduł ok. 2 godzin gry, obiekt ok. 40 minut. */
export const MODULES: Record<ModuleKind, { label: string; needed: number }> = {
  observatory: { label: "Observatory", needed: 12 },
  gym: { label: "Gym", needed: 12 },
  library: { label: "Library", needed: 12 },
  workshop: { label: "Workshop", needed: 12 },
  arcade: { label: "Arcade", needed: 12 },
  garden: { label: "Garden Dome", needed: 12 },
};

export const OBJECTS: Record<ObjectKind, { label: string; needed: number }> = {
  statue: { label: "Statue", needed: 4 },
  bench: { label: "Bench", needed: 3 },
  plant: { label: "Big Plant", needed: 3 },
  lamp: { label: "Lamp", needed: 3 },
  telescope: { label: "Telescope", needed: 4 },
  robot: { label: "Helper Robot", needed: 5 },
  fountain: { label: "Fountain", needed: 5 },
  jukebox: { label: "Jukebox", needed: 4 },
};

/** Działki na nowe moduły: doczepione do istniejących pokoi na krawędzi pokładu. Najpierw te od strony kamery (południe). */
export interface Plot {
  id: number;
  attachedTo: RoomId;
  side: "south" | "west" | "east";
}

export const PLOTS: readonly Plot[] = [
  { id: 0, attachedTo: "plaza", side: "south" },
  { id: 1, attachedTo: "hangar", side: "south" },
  { id: 2, attachedTo: "lounge", side: "south" },
  { id: 3, attachedTo: "greenhouse", side: "south" },
  { id: 4, attachedTo: "lifesupport", side: "south" },
  { id: 5, attachedTo: "habitat", side: "west" },
  { id: 6, attachedTo: "tower", side: "east" },
];

/** W każdym pokoju są 3 wolne miejsca na nowe obiekty (pozycje w walk.ts: slotPx). */
export const SLOTS_PER_ROOM = 3;

/** Szansa na tick, że wolny i zadowolony mieszkaniec wpadnie na pomysł własnej budowy. */
export const IDEA_CHANCE = 0.025;
/** Najwyżej tyle własnych projektów naraz (żeby miasteczko nie zamieniło się w plac budowy). */
export const MAX_SELF_PROJECTS = 2;

/** "a" albo "an" przed słowem: "an Observatory", "a Gym". */
export const withArticle = (word: string) => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

const short = (agent: Pick<Agent, "name">) => agent.name.split(" ").at(-1) ?? agent.name;
const shortOf = (world: World, id: CrewId) => {
  const agent = world.agents.find((a) => a.id === id);
  return agent ? short(agent) : (world.fallen?.find((f) => f.id === id)?.name.split(" ").at(-1) ?? id);
};

/** Nazwa projektu w dzienniku i nad budową, np. "Kral's Workshop". */
export function projectLabel(p: Pick<Project, "type" | "kind">): string {
  return p.type === "module" ? MODULES[p.kind as ModuleKind].label : OBJECTS[p.kind as ObjectKind].label;
}

/** Gdzie stoi projekt, słowami: "next to the Star Park" albo "in the Canteen". */
export function projectPlace(p: Project): string {
  return p.type === "module" ? `next to the ${getRoom(p.room).name}` : `in the ${getRoom(p.room).name}`;
}

/** Postęp budowy 0-100 (%). */
export const progressOf = (p: Pick<Project, "work" | "needed">) => Math.min(100, Math.round((p.work / p.needed) * 100));

/** Dokłada pola budów i pomników (stare zapisy ich nie mają). Istniejące zostają. */
export function addTown(world: World): World {
  if (world.projects && world.nextProjectId && world.fallen) return world;
  return {
    ...world,
    projects: world.projects ?? [],
    nextProjectId: world.nextProjectId ?? Math.max(0, ...(world.projects ?? []).map((p) => p.id)) + 1,
    fallen: world.fallen ?? [],
  };
}

// ---------- Wybór miejsca ----------

/**
 * Wolna działka: najpierw południowe (widać je z kamery startowej), wśród nich najbliższa podanemu pokojowi
 * (liczone krokami między pokojami). Boczne działki dopiero, gdy południowe się skończą.
 */
export function freePlot(world: World, near?: RoomId): Plot | null {
  const taken = new Set((world.projects ?? []).filter((p) => p.type === "module").map((p) => (p as { plot: number }).plot));
  const free = PLOTS.filter((p) => !taken.has(p.id));
  const distance = (p: Plot) => (near ? findPath(near, p.attachedTo).length : 0);
  const south = (p: Plot) => (p.side === "south" ? 0 : 1);
  return [...free].sort((a, b) => south(a) - south(b) || distance(a) - distance(b) || a.id - b.id)[0] ?? null;
}

/** Wolne miejsce na obiekt w pokoju (0-2) albo null, gdy pokój jest pełny. */
export function freeSlot(world: World, room: RoomId): number | null {
  const taken = new Set((world.projects ?? []).filter((p) => p.type === "object" && p.room === room).map((p) => (p as { slot: number }).slot));
  for (let slot = 0; slot < SLOTS_PER_ROOM; slot++) if (!taken.has(slot)) return slot;
  return null;
}

// ---------- Wynik polecenia ----------

export type Outcome = { ok: true; world: World; message: string } | { ok: false; world: World; message: string };

const fail = (world: World, message: string): Outcome => ({ ok: false, world, message });

const logLine = (world: World, text: string) => appendLog(world, [text]);

function setAgent(world: World, id: CrewId, change: (agent: Agent) => Agent): World {
  return { ...world, agents: world.agents.map((a) => (a.id === id ? change(a) : a)) };
}

/** Nowe zadanie zastępuje stare. Porzucona budowa znika w stepTasks (nikt jej już nie buduje). */
function assign(world: World, id: CrewId, task: Task, thought: string): World {
  return setAgent(world, id, (a) => ({ ...a, task, thought, lockedUntil: 0 }));
}

function actorOf(world: World, id: CrewId): Agent | null {
  return world.agents.find((a) => a.id === id) ?? null;
}

/** Budowa nowego modułu. Bez podanego rodzaju: pierwszy, którego jeszcze nie ma. */
export function startModule(world: World, builderId: CrewId, by: TaskOrigin, kind?: ModuleKind, near?: RoomId): Outcome {
  const town = addTown(world);
  const builder = actorOf(town, builderId);
  if (!builder) return fail(world, "That resident is no longer in town.");
  const built = new Set(town.projects!.filter((p) => p.type === "module").map((p) => p.kind));
  const chosen = kind ?? MODULE_KINDS.find((k) => !built.has(k));
  if (!chosen) return fail(world, "Every kind of module is already built.");
  if (built.has(chosen)) return fail(world, `The station already has ${withArticle(MODULES[chosen].label)}.`);
  const plot = freePlot(town, near ?? builder.room);
  if (!plot) return fail(world, "There is no free plot left for a new module.");

  const project: Project = {
    id: town.nextProjectId!,
    type: "module",
    kind: chosen,
    plot: plot.id,
    name: `${short(builder)}'s ${MODULES[chosen].label}`,
    builder: builderId,
    room: plot.attachedTo,
    by,
    startedAt: town.tick,
    work: 0,
    needed: MODULES[chosen].needed,
    doneAt: null,
  };
  let next: World = { ...town, projects: [...town.projects!, project], nextProjectId: project.id + 1 };
  next = assign(next, builderId, { kind: "build", projectId: project.id, room: plot.attachedTo, plot: plot.id, by, since: town.tick }, `Time to build the ${MODULES[chosen].label}.`);
  const place = projectPlace(project);
  next = logLine(next, by === "self" ? `${short(builder)} had an idea: a new ${MODULES[chosen].label} ${place}.` : `${short(builder)} started building ${withArticle(MODULES[chosen].label)} ${place}.`);
  return { ok: true, world: next, message: `building ${withArticle(MODULES[chosen].label)} ${place} (${project.needed * 10} min)` };
}

/** Budowa obiektu w pokoju (domyślnie tam, gdzie mieszkaniec jest). */
export function startObject(world: World, builderId: CrewId, by: TaskOrigin, kind: ObjectKind, room?: RoomId): Outcome {
  const town = addTown(world);
  const builder = actorOf(town, builderId);
  if (!builder) return fail(world, "That resident is no longer in town.");
  const where = room ?? builder.room;
  const slot = freeSlot(town, where);
  if (slot === null) return fail(world, `The ${getRoom(where).name} has no free space for another object.`);

  const project: Project = {
    id: town.nextProjectId!,
    type: "object",
    kind,
    slot,
    name: `${short(builder)}'s ${OBJECTS[kind].label}`,
    builder: builderId,
    room: where,
    by,
    startedAt: town.tick,
    work: 0,
    needed: OBJECTS[kind].needed,
    doneAt: null,
  };
  let next: World = { ...town, projects: [...town.projects!, project], nextProjectId: project.id + 1 };
  next = assign(next, builderId, { kind: "build", projectId: project.id, room: where, slot, by, since: town.tick }, `Let's make ${withArticle(OBJECTS[kind].label.toLowerCase())}.`);
  const place = projectPlace(project);
  next = logLine(next, by === "self" ? `${short(builder)} had an idea: ${withArticle(OBJECTS[kind].label.toLowerCase())} ${place}.` : `${short(builder)} started making ${withArticle(OBJECTS[kind].label.toLowerCase())} ${place}.`);
  return { ok: true, world: next, message: `making ${withArticle(OBJECTS[kind].label.toLowerCase())} ${place} (${project.needed * 10} min)` };
}

function checkTarget(world: World, actorId: CrewId, targetId: CrewId): string | null {
  if (actorId === targetId) return "That would be themselves.";
  if (!actorOf(world, actorId)) return "That resident is no longer in town.";
  if (!actorOf(world, targetId)) return `${shortOf(world, targetId)} is no longer in town.`;
  return null;
}

/** Idź do kogoś i porozmawiaj (opcjonalnie konkretnym zdaniem). */
export function startTalk(world: World, actorId: CrewId, targetId: CrewId, by: TaskOrigin, line?: string): Outcome {
  const problem = checkTarget(world, actorId, targetId);
  if (problem) return fail(world, problem);
  const target = actorOf(world, targetId)!;
  const next = assign(world, actorId, { kind: "talk", target: targetId, room: target.room, ...(line ? { line } : {}), by, since: world.tick }, `I need to talk to ${short(target)}.`);
  return { ok: true, world: next, message: `going to talk to ${short(target)}` };
}

/** Eliminacja: mieszkaniec idzie do celu, a gdy będą w jednym pokoju, cel znika z gry (stepTasks). */
export function startHarm(world: World, actorId: CrewId, targetId: CrewId, by: TaskOrigin): Outcome {
  const problem = checkTarget(world, actorId, targetId);
  if (problem) return fail(world, problem);
  const target = actorOf(world, targetId)!;
  const next = assign(world, actorId, { kind: "harm", target: targetId, room: target.room, by, since: world.tick }, `Going after ${short(target)}.`);
  return { ok: true, world: next, message: `going after ${short(target)} (now in the ${getRoom(target.room).name})` };
}

// ---------- Decyzja dla reguł ----------

/** Dokąd i po co idzie mieszkaniec z zadaniem. null = zadanie nie ma już sensu (stepTasks je usunie). */
export function taskDecision(agent: Agent, world: World): Decision | null {
  const task = agent.task;
  if (!task) return null;
  if (task.kind === "build") {
    const project = world.projects?.find((p) => p.id === task.projectId);
    if (!project || project.doneAt !== null) return null;
    return { goal: "work", room: project.room, thought: `Building the ${projectLabel(project)} (${progressOf(project)}%).`, source: "rules" };
  }
  const target = world.agents.find((a) => a.id === task.target);
  if (!target) return null;
  if (task.kind === "talk") return { goal: "chat", room: target.room, thought: `Looking for ${short(target)}.`, source: "rules" };
  return { goal: "wander", room: target.room, thought: `Going after ${short(target)}.`, source: "rules" };
}

// ---------- Eliminacja ----------

/** Mieszkaniec odchodzi z gry: pomnik, żałoba i pamięć innych. Bez krwi: to tylko mechanika gry. */
export function eliminate(world: World, killerId: CrewId, victimId: CrewId): World {
  const killer = actorOf(world, killerId);
  const victim = actorOf(world, victimId);
  if (!killer || !victim || killerId === victimId) return world;
  const town = addTown(world);
  const now = town.tick;
  const place = getRoom(victim.room).name;
  const k = short(killer);
  const v = short(victim);
  const fallen: Fallen = { id: victimId, name: victim.name, role: victim.role, room: victim.room, tick: now, by: killerId, look: victim.look };

  // Sprawca traci zaufanie wszystkich.
  let bonds = town.bonds;
  for (const other of town.agents) if (other.id !== killerId && other.id !== victimId) bonds = adjustBond(bonds, killerId, other.id, -35);

  const minds = town.minds ? { ...town.minds } : undefined;
  const agents = town.agents
    .filter((a) => a.id !== victimId)
    .map((a): Agent => {
      const witness = a.room === victim.room && a.id !== killerId;
      const grief = Math.max(0, getBond(town.bonds, a.id, victimId));
      // Zadania wobec ofiary tracą sens.
      const task = a.task && a.task.kind !== "build" && a.task.target === victimId ? null : a.task;
      if (a.id === killerId) {
        return { ...a, task: null, mood: Math.max(0, a.mood - 5), thought: `${v} is gone. There is no going back now.`, speech: null };
      }
      return {
        ...a,
        task,
        mood: Math.max(0, a.mood - 10 - grief / 4 - (witness ? 10 : 0)),
        thought: witness ? `I saw it happen. ${v}...` : `I can't believe ${v} is gone.`,
        speech: witness ? `No! ${v}!` : a.speech,
      };
    });

  if (minds) {
    for (const a of agents) {
      const mind = minds[a.id];
      if (!mind) continue;
      if (a.id === killerId) {
        // Sprawca zna oba tematy, więc nikt mu ich nie "opowie" jako plotki. Swojego czynu nie rozgłasza (ważność poniżej SHARE_AT).
        let next = remember(mind, now, { kind: "observation", text: `I eliminated ${v} in the ${place}.`, importance: 9, about: [victimId], topic: `fallen:${victimId}`, fact: `${v} is gone` });
        next = remember(next, now, { kind: "observation", text: "I hope nobody saw me.", importance: 2, about: [victimId], topic: `culprit:${victimId}`, fact: `${k} eliminated ${v} in the ${place}` });
        minds[a.id] = next;
        continue;
      }
      const witness = a.room === victim.room;
      // Wszyscy wiedzą, że ktoś odszedł. Kto to zrobił, wiedzą świadkowie, a reszta dowie się z plotek (topic + fact).
      let next = remember(mind, now, { kind: "observation", text: `${v} is gone. The station feels empty.`, importance: 8, about: [victimId], topic: `fallen:${victimId}`, fact: `${v} is gone` });
      if (witness) next = remember(next, now, { kind: "observation", text: `Saw ${k} eliminate ${v} in the ${place}.`, importance: 9, about: [killerId, victimId], topic: `culprit:${victimId}`, fact: `${k} eliminated ${v} in the ${place}` });
      minds[a.id] = next;
    }
    delete minds[victimId];
  }

  let next: World = { ...town, agents, bonds, fallen: [...(town.fallen ?? []), fallen], ...(minds ? { minds } : {}) };
  next = logLine(next, `${k} eliminated ${v} in the ${place}. A memorial now stands there and the crew mourns.`);
  return next;
}

// ---------- Krok zadań (po każdym ticku) ----------

/** Liczba z [0, 1) zależna tylko od ticka i osoby: autonomia nie zużywa wspólnego generatora, więc reszta symulacji się nie zmienia. */
export function roll(tick: number, salt: number): number {
  return createRng(((tick + 1) * 2654435761 + salt * 40503) >>> 0)();
}

/** Pomysły zależne od charakteru (kolejność = ulubione najpierw). */
const IDEAS: Record<CrewId, readonly ({ type: "module"; kind: ModuleKind } | { type: "object"; kind: ObjectKind; room: RoomId })[]> = {
  okafor: [{ type: "object", kind: "statue", room: "plaza" }, { type: "module", kind: "observatory" }, { type: "object", kind: "bench", room: "tower" }],
  iris: [{ type: "object", kind: "lamp", room: "tower" }, { type: "module", kind: "library" }, { type: "object", kind: "robot", room: "tower" }],
  kral: [{ type: "object", kind: "robot", room: "lifesupport" }, { type: "module", kind: "workshop" }, { type: "object", kind: "lamp", room: "lifesupport" }],
  sato: [{ type: "object", kind: "plant", room: "clinic" }, { type: "module", kind: "gym" }, { type: "object", kind: "bench", room: "clinic" }],
  mendez: [{ type: "object", kind: "plant", room: "greenhouse" }, { type: "module", kind: "garden" }, { type: "object", kind: "fountain", room: "plaza" }],
  brooks: [{ type: "object", kind: "telescope", room: "hangar" }, { type: "module", kind: "observatory" }, { type: "object", kind: "bench", room: "hangar" }],
  tanaka: [{ type: "object", kind: "bench", room: "canteen" }, { type: "object", kind: "plant", room: "canteen" }, { type: "module", kind: "garden" }],
  haddad: [{ type: "object", kind: "jukebox", room: "lounge" }, { type: "module", kind: "arcade" }, { type: "object", kind: "lamp", room: "lounge" }],
};

/** Pierwszy wykonalny pomysł mieszkańca, zaczynając od innego każdego dnia. */
export function ideaFor(world: World, agent: Agent): Outcome | null {
  const ideas = IDEAS[agent.id];
  const start = Math.floor(world.tick / 144) % ideas.length;
  for (let i = 0; i < ideas.length; i++) {
    const idea = ideas[(start + i) % ideas.length];
    const outcome = idea.type === "module" ? startModule(world, agent.id, "self", idea.kind) : startObject(world, agent.id, "self", idea.kind, idea.room);
    if (outcome.ok) return outcome;
  }
  return null;
}

function isBuilding(agents: readonly Agent[], projectId: number): boolean {
  return agents.some((a) => a.task?.kind === "build" && a.task.projectId === projectId);
}

/**
 * Jeden krok zadań po ticku silnika: praca na budowie, koniec rozmowy, eliminacja, sprzątanie i (z addTown) własne pomysły.
 * Czysta funkcja: zwraca nowy świat albo ten sam obiekt, jeśli nic się nie zmieniło.
 */
export function stepTasks(world: World): World {
  let next = world;
  const now = world.tick;

  for (const snapshot of world.agents) {
    const agent = next.agents.find((a) => a.id === snapshot.id);
    const task = agent?.task;
    if (!agent || !task) continue;

    if (task.kind === "build") {
      const project = next.projects?.find((p) => p.id === task.projectId);
      if (!project || project.doneAt !== null) {
        next = setAgent(next, agent.id, (a) => ({ ...a, task: null }));
        continue;
      }
      if (agent.room !== project.room || agent.action !== "working") continue;
      const work = project.work + 1;
      const done = work >= project.needed;
      next = { ...next, projects: next.projects!.map((p) => (p.id === project.id ? { ...p, work, doneAt: done ? now : null } : p)) };
      if (done) next = finishProject(next, agent, { ...project, work, doneAt: now });
      continue;
    }

    const target = next.agents.find((a) => a.id === task.target);
    if (!target) {
      next = setAgent(next, agent.id, (a) => ({ ...a, task: null }));
      continue;
    }
    if (task.kind === "talk") {
      if (agent.talk?.with === target.id) next = setAgent(next, agent.id, (a) => ({ ...a, task: null }));
      else if (task.room !== target.room) next = setAgent(next, agent.id, (a) => ({ ...a, task: { ...task, room: target.room } }));
      continue;
    }
    // harm: oboje w tym samym pokoju i sprawca już nie idzie.
    if (agent.room === target.room && agent.action !== "walking") next = eliminate(next, agent.id, target.id);
    else if (task.room !== target.room) next = setAgent(next, agent.id, (a) => ({ ...a, task: { ...task, room: target.room } }));
  }

  // Porzucone budowy (nikt ich nie buduje, np. budowniczy dostał inne polecenie albo odszedł) znikają.
  if (next.projects?.some((p) => p.doneAt === null && !isBuilding(next.agents, p.id))) {
    next = { ...next, projects: next.projects.filter((p) => p.doneAt !== null || isBuilding(next.agents, p.id)) };
  }

  return next.projects ? selfIdeas(next) : next;
}

function finishProject(world: World, builder: Agent, project: Project): World {
  const label = projectLabel(project);
  const place = projectPlace(project);
  let next = setAgent(world, builder.id, (a) => ({ ...a, task: null, mood: Math.min(100, a.mood + 8), thought: `Finished the ${label}! I'm proud of it.`, speech: `The ${label} is ready!` }));
  const mind = next.minds?.[builder.id];
  if (mind) {
    // Fakt bez imienia budowniczego, żeby dobrze brzmiał w każdych ustach (także samego budowniczego): "word is there's a new gym...".
    const fact = `there's a new ${label.toLowerCase()} ${place}`;
    next = { ...next, minds: { ...next.minds, [builder.id]: remember(mind, world.tick, { kind: "observation", text: `I built ${withArticle(label.toLowerCase())} ${place}.`, importance: 6, topic: `built:${project.id}`, fact }) } };
  }
  return logLine(next, `${short(builder)} finished the ${label} ${place}!`);
}

/** Wolni i zadowoleni mieszkańcy czasem sami zaczynają coś budować. */
function selfIdeas(world: World): World {
  let next = world;
  let active = (next.projects ?? []).filter((p) => p.doneAt === null && p.by === "self").length;
  for (const [index, agent] of next.agents.entries()) {
    if (active >= MAX_SELF_PROJECTS) break;
    if (agent.task || agent.goal !== "wander" || agent.action === "walking" || agent.action === "sleeping" || agent.mood < 40) continue;
    if (roll(next.tick, index + CREW.findIndex((c) => c.id === agent.id) * 13) >= IDEA_CHANCE) continue;
    const outcome = ideaFor(next, agent);
    if (!outcome) continue;
    next = outcome.world;
    active += 1;
  }
  return next;
}

/** Zadanie słowami (panel mieszkańca i lista): "Building the Gym · 40%", "Going to talk to Sato". */
export function taskLabel(world: World, agent: Agent): string | null {
  const task = agent.task;
  if (!task) return null;
  if (task.kind === "build") {
    const project = world.projects?.find((p) => p.id === task.projectId);
    return project ? `Building the ${projectLabel(project)} · ${progressOf(project)}%` : null;
  }
  const name = shortOf(world, task.target);
  return task.kind === "talk" ? `Going to talk to ${name}` : `Going after ${name}`;
}

/** Gracz odwołuje zadanie. Rozpoczęta budowa bez budowniczego znika w następnym kroku (stepTasks). */
export function cancelTask(world: World, id: CrewId): World {
  const agent = world.agents.find((a) => a.id === id);
  if (!agent?.task) return world;
  return appendLog(
    setAgent(world, id, (a) => ({ ...a, task: null, thought: "Never mind, back to my day." })),
    [`${short(agent)} dropped the task.`],
  );
}
