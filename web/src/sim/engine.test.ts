import { describe, expect, it } from "vitest";
import { AI_LOCK_TICKS, applyNeeds, shortName, tick } from "./engine";
import { createRng } from "./random";
import { createWorld, getAgent } from "./station";
import type { Agent, World } from "./types";

const calm = () => 0.99; // bez spacerów i bez przypadkowych rozmów

function run(world: World, ticks: number, seed = 1): World {
  const rng = createRng(seed);
  let current = world;
  for (let i = 0; i < ticks; i++) current = tick(current, {}, rng);
  return current;
}

/** Ten sam świat, ale w dzień: zegar na `tick` i wszyscy już wstali. */
function daytime(tickNo = 15): World {
  const world = createWorld();
  return {
    ...world,
    tick: tickNo,
    agents: world.agents.map((a) => (a.organic ? { ...a, action: "idle" as const, goal: "wander" as const, fatigue: 10, hunger: 10, thought: "" } : a)),
  };
}

describe("tick", () => {
  it("nie mutuje starego świata i przesuwa zegar", () => {
    const world = createWorld();
    const copy = structuredClone(world);
    const next = tick(world, {}, calm);
    expect(world).toEqual(copy);
    expect(next.tick).toBe(1);
  });

  it("agent idzie do celu pokój po pokoju", () => {
    const world = daytime(); // 08:30
    // Głodny Kral w kapsułach (habitat) -> po 1 ticku jest już w stołówce obok i je.
    const hungry = { ...world, agents: world.agents.map((a) => (a.id === "kral" ? { ...a, hunger: 70 } : a)) };
    const kral = getAgent(tick(hungry, {}, calm), "kral");
    expect(kral.room).toBe("canteen");
    expect(kral.action).toBe("eating");
    // Okafor (habitat -> lifesupport) idzie krok po kroku: po jednym ticku jest dopiero w sąsiednim miejscu.
    const far = tick(world, { okafor: { goal: "chat", room: "lifesupport", thought: "x", source: "ai" } }, calm);
    expect(["greenhouse", "canteen"]).toContain(getAgent(far, "okafor").room);
    expect(getAgent(far, "okafor").action).toBe("walking");
  });

  it("decyzja AI nadpisuje reguły i blokuje cel na kilka ticków", () => {
    const world = daytime();
    const next = tick(world, { sato: { goal: "wander", room: "plaza", thought: "I want to see the plaza.", say: "Back soon!", source: "ai" } }, calm);
    const sato = getAgent(next, "sato");
    expect(sato).toMatchObject({ goal: "wander", targetRoom: "plaza", source: "ai", speech: "Back soon!", lockedUntil: 16 + AI_LOCK_TICKS });
    expect(next.log.some((entry) => entry.text.includes('Sato: "Back soon!"'))).toBe(true);
  });

  it("agent szukający towarzystwa zaczyna rozmowę, a obaj zapamiętują ją i mają lepszy humor", () => {
    const world = daytime(72); // 18:00, wieczór: po pracy jest czas na rozmowy
    const agents = world.agents.map((a): Agent => {
      if (a.id === "okafor") return { ...a, room: "tower", mood: 20, fatigue: 0, hunger: 0 };
      if (a.id === "kral") return { ...a, room: "lifesupport", fatigue: 0, hunger: 0 };
      if (a.id === "sato") return { ...a, room: "clinic", fatigue: 0, hunger: 0 };
      if (a.id === "iris") return a; // IRIS na mostku
      // Reszta śpi (bardzo zmęczona), żeby w sterowni nie było nikogo poza IRIS.
      return { ...a, room: "habitat", action: "sleeping", goal: "sleep", targetRoom: "habitat", fatigue: 95 };
    });
    const next = tick({ ...world, agents }, {}, calm);
    const okafor = getAgent(next, "okafor");
    const iris = getAgent(next, "iris");
    expect(okafor.action).toBe("chatting");
    expect(okafor.speech).toBeTruthy();
    expect(iris.speech).toBeTruthy();
    expect(okafor.memory.at(-1)).toContain("Talked with IRIS");
    expect(okafor.mood).toBeGreaterThan(20);
    expect(next.log[0].text).toMatch(/^18:10 Okafor to IRIS:/);
  });

  it("ta sama losowość daje ten sam przebieg (symulacja jest powtarzalna)", () => {
    expect(run(createWorld(), 30, 42)).toEqual(run(createWorld(), 30, 42));
  });

  it("pamięć i dziennik mają ograniczony rozmiar, a potrzeby zostają w zakresie 0-100", () => {
    const after = run(createWorld(), 300, 9);
    expect(after.log.length).toBeLessThanOrEqual(40);
    for (const agent of after.agents) {
      expect(agent.memory.length).toBeLessThanOrEqual(5);
      for (const value of [agent.mood, agent.fatigue, agent.hunger]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe("applyNeeds", () => {
  const kral = getAgent(createWorld(), "kral");

  it("sen zmniejsza zmęczenie, jedzenie zmniejsza głód", () => {
    expect(applyNeeds({ ...kral, action: "sleeping", fatigue: 50 }, false).fatigue).toBeLessThan(50);
    expect(applyNeeds({ ...kral, action: "eating", hunger: 50 }, false).hunger).toBeLessThan(50);
  });

  it("samotność psuje humor", () => {
    expect(applyNeeds({ ...kral, action: "idle", mood: 50, hunger: 0, fatigue: 0 }, true).mood).toBeLessThan(50);
  });

  it("IRIS nie robi się głodna ani zmęczona", () => {
    const iris = getAgent(createWorld(), "iris");
    expect(applyNeeds({ ...iris, action: "working" }, true)).toMatchObject({ hunger: 0, fatigue: 0 });
  });
});

describe("shortName", () => {
  it("bierze ostatni człon imienia", () => {
    expect(shortName({ name: "Captain Mara Okafor" })).toBe("Okafor");
    expect(shortName({ name: "IRIS" })).toBe("IRIS");
  });
});
