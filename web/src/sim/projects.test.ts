import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { stepGame } from "./game";
import { addMinds } from "./mind";
import { addTown, cancelTask, eliminate, freePlot, freeSlot, PLOTS, roll, SLOTS_PER_ROOM, startModule, startObject, stepTasks, taskLabel } from "./projects";
import { createRng } from "./random";
import { getBond } from "./relations";
import { createWorld } from "./station";
import type { CrewId, World } from "./types";

/** Głęboko zamrożony świat: każda próba mutacji w reducerze rzuci błąd (dowód, że funkcje są czyste). */
function frozen<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) frozen((value as Record<string, unknown>)[key]);
    Object.freeze(value);
  }
  return value;
}

const town = () => addTown(addMinds(createWorld()));
const agent = (world: World, id: CrewId) => world.agents.find((a) => a.id === id);

function run(world: World, ticks: number, seed = 7): World {
  const rng = createRng(seed);
  let next = world;
  for (let i = 0; i < ticks; i++) next = stepGame(next, {}, rng);
  return next;
}

describe("budowa nowego modułu", () => {
  it("polecenie tworzy projekt i zadanie, a budowniczy idzie na miejsce i kończy po kilku godzinach gry", () => {
    const start = frozen(town());
    const outcome = startModule(start, "kral", "player", "workshop");
    expect(outcome.ok).toBe(true);
    const project = outcome.world.projects![0];
    expect(project).toMatchObject({ type: "module", kind: "workshop", builder: "kral", work: 0, doneAt: null, name: "Kral's Workshop" });
    expect(agent(outcome.world, "kral")?.task).toMatchObject({ kind: "build", projectId: project.id, by: "player" });
    expect(outcome.world.log[0].text).toContain("Kral started building a Workshop");

    const later = run(outcome.world, 40);
    const done = later.projects!.find((p) => p.id === project.id)!;
    expect(done.doneAt).not.toBeNull();
    expect(done.work).toBe(done.needed);
    expect(agent(later, "kral")?.task).toBeNull();
    expect(later.log.some((e) => e.text.includes("Kral finished the Workshop"))).toBe(true);
    // Budowa trafia do pamięci jako temat plotki.
    expect(later.minds?.kral?.memories.some((m) => m.topic === `built:${project.id}`)).toBe(true);
  });

  it("w trakcie budowy budowniczy stoi w pokoju przy działce i pracuje", () => {
    const { world } = startModule(town(), "sato", "player", "gym", "plaza");
    const plot = PLOTS[(world.projects![0] as { plot: number }).plot];
    let next = world;
    const rng = createRng(3);
    for (let i = 0; i < 12 && !(agent(next, "sato")?.room === plot.attachedTo && agent(next, "sato")?.action === "working"); i++) next = stepGame(next, {}, rng);
    expect(agent(next, "sato")).toMatchObject({ room: plot.attachedTo, action: "working" });
    expect(taskLabel(next, agent(next, "sato")!)).toMatch(/^Building the Gym · \d+%$/);
  });

  it("ten sam moduł nie powstanie dwa razy, a działki się kończą", () => {
    const one = startModule(town(), "kral", "player", "gym");
    expect(startModule(one.world, "sato", "player", "gym")).toMatchObject({ ok: false, message: "The station already has a Gym." });
    let world = town();
    for (const [i, id] of (["kral", "sato", "mendez", "brooks", "tanaka", "haddad", "okafor"] as CrewId[]).entries()) {
      world = startModule(world, id, "player", (["observatory", "gym", "library", "workshop", "arcade", "garden", undefined] as const)[i]).world;
    }
    expect(world.projects).toHaveLength(6);
    expect(freePlot(world)).not.toBeNull();
    expect(startModule(world, "iris", "player")).toMatchObject({ ok: false });
  });

  it("odwołane zadanie = porzucona budowa znika", () => {
    const { world } = startModule(town(), "kral", "player", "library");
    const cancelled = cancelTask(world, "kral");
    expect(agent(cancelled, "kral")?.task).toBeNull();
    expect(stepTasks(cancelled).projects).toEqual([]);
  });
});

describe("obiekty w pokojach", () => {
  it("najwyżej 3 obiekty na pokój", () => {
    let world = town();
    for (let i = 0; i < SLOTS_PER_ROOM; i++) world = startObject(world, "mendez", "self", "plant", "plaza").world;
    // Każde nowe zadanie zastępuje poprzednie, więc liczymy sloty zajęte w danej chwili przez projekty.
    expect(freeSlot({ ...world, projects: world.projects }, "plaza")).toBeNull();
    expect(startObject(world, "kral", "player", "bench", "plaza")).toMatchObject({ ok: false });
  });

  it("obiekt powstaje w pokoju, w którym stoi mieszkaniec, gdy nie podano pokoju", () => {
    const outcome = startObject(town(), "iris", "player", "lamp");
    expect(outcome.world.projects![0]).toMatchObject({ type: "object", room: "tower", slot: 0 });
  });
});

describe("eliminacja (mechanika gry)", () => {
  it("cel znika z gry, zostaje pomnik, inni są smutni i pamiętają, a sprawca traci zaufanie", () => {
    const start = frozen(town());
    const after = eliminate(start, "brooks", "kral");
    expect(after.agents.map((a) => a.id)).not.toContain("kral");
    expect(after.fallen).toEqual([expect.objectContaining({ id: "kral", by: "brooks", room: "habitat" })]);
    expect(after.minds?.kral).toBeUndefined();
    // Tanaka lubi Krala (relacja 20): smuci się bardziej niż inni.
    const before = (id: CrewId) => agent(start, id)!.mood;
    expect(agent(after, "tanaka")!.mood).toBeLessThan(before("tanaka") - 10);
    expect(getBond(after.bonds, "brooks", "sato")).toBeLessThan(getBond(start.bonds, "brooks", "sato"));
    // Świadkowie (wszyscy śpią o 06:00 w Habitat) wiedzą, kto to zrobił: to temat plotki.
    expect(after.minds?.sato?.memories.some((m) => m.topic === "culprit:kral")).toBe(true);
    expect(after.minds?.iris?.memories.some((m) => m.topic === "fallen:kral")).toBe(true);
    expect(after.minds?.iris?.memories.some((m) => m.topic === "culprit:kral")).toBe(false);
    expect(after.log[0].text).toContain("Brooks eliminated Kral");
  });

  it("polecenie: sprawca idzie do celu, a eliminacja następuje dopiero w jednym pokoju", () => {
    const { world, ok } = applyCommand(town(), "iris", { action: "eliminate", target: "mendez" });
    expect(ok).toBe(true);
    // IRIS jest w sterowni, Mendez śpi w Habitat: po jednym ticku jeszcze żyje.
    const one = run(world, 1);
    expect(agent(one, "mendez")).toBeDefined();
    const later = run(world, 12);
    expect(agent(later, "mendez")).toBeUndefined();
    expect(later.fallen?.[0]).toMatchObject({ id: "mendez", by: "iris" });
    expect(agent(later, "iris")?.task).toBeNull();
  });

  it("nie da się wyeliminować siebie ani kogoś, kogo już nie ma", () => {
    expect(applyCommand(town(), "kral", { action: "eliminate", target: "kral" }).ok).toBe(false);
    const gone = eliminate(town(), "brooks", "kral");
    expect(applyCommand(gone, "sato", { action: "eliminate", target: "kral" })).toMatchObject({ ok: false, message: "Kral is no longer in town." });
  });
});

describe("rozmowa na polecenie", () => {
  it("mieszkaniec szuka rozmówcy, mówi podyktowane zdanie i kończy zadanie", () => {
    const { world } = applyCommand(town(), "tanaka", { action: "talk", target: "kral", line: "Noodles are ready!" });
    const rng = createRng(5);
    let next = world;
    let said = false;
    for (let i = 0; i < 12 && !said; i++) {
      next = stepGame(next, {}, rng);
      said = agent(next, "tanaka")?.speech === "Noodles are ready!";
    }
    expect(said).toBe(true);
    expect(agent(next, "tanaka")?.talk?.with).toBe("kral");
    expect(agent(next, "tanaka")?.task).toBeNull();
  });
});

describe("autonomia: własne pomysły", () => {
  it("roll jest powtarzalny i nie zużywa wspólnego generatora", () => {
    expect(roll(10, 3)).toBe(roll(10, 3));
    expect(roll(10, 3)).not.toBe(roll(11, 3));
  });

  it("z addTown mieszkańcy sami budują w ciągu dwóch dni, a bez addTown nie", () => {
    const withTown = run(town(), 288, 11);
    expect(withTown.projects!.filter((p) => p.by === "self").length).toBeGreaterThan(0);
    expect(withTown.log.length).toBeGreaterThan(0);
    const without = run(addMinds(createWorld()), 288, 11);
    expect(without.projects).toBeUndefined();
  });

  it("ten sam seed = te same budowy (determinizm)", () => {
    expect(run(town(), 200, 4).projects).toEqual(run(town(), 200, 4).projects);
  });
});

describe("addTown (migracja starych światów)", () => {
  it("dokłada puste listy, a istniejące zostawia", () => {
    const world = createWorld();
    expect(addTown(world)).toMatchObject({ projects: [], nextProjectId: 1, fallen: [] });
    const built = startObject(town(), "kral", "player", "robot").world;
    expect(addTown(built)).toBe(built);
  });
});
