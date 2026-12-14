import { describe, expect, it } from "vitest";
import { addPlayer, DEFAULT_PROFILE } from "./character";
import { stepGame } from "./game";
import {
  addMinds,
  createMind,
  currentStep,
  dayOf,
  keywordsOf,
  knows,
  makePlan,
  MEMORY_LIMIT,
  reflectByRules,
  remember,
  retrieve,
  scoreMemories,
  stepMinds,
} from "./mind";
import { createRng } from "./random";
import { adjustBond } from "./relations";
import { createWorld, getAgent } from "./station";
import type { Agent, AgentId, CrewId, Decision, Mind, World } from "./types";

// Testy "umysłu": strumień pamięci, wyszukiwanie, plan, refleksja i plotki, które same krążą po miasteczku.

const mindOf = (world: World, id: CrewId): Mind => world.minds![id]!;
/** Stałe rng = 0.1: rozmowa w pokoju zawsze się zaczyna (< 0.25), kłótni i zdarzeń nie ma. */
const steady = () => 0.1;
const chatHere = (room: Decision["room"]): Decision => ({ goal: "chat", room, thought: "Chat.", source: "rules" });

/** Wieczór (18:00), wszyscy śpią w sypialni (bardzo zmęczeni), oprócz osób z `awake`, które stoją w podanym pokoju. */
function evening(awake: Partial<Record<AgentId, Agent["room"]>>): World {
  const world = addMinds(createWorld());
  return {
    ...world,
    tick: 72,
    agents: world.agents.map((a): Agent => {
      const room = awake[a.id];
      if (room) return { ...a, room, targetRoom: room, action: "idle", goal: "wander", fatigue: 10, hunger: 10 };
      return { ...a, room: "habitat", targetRoom: "habitat", action: "sleeping", goal: "sleep", fatigue: 95 };
    }),
  };
}

/** Kral wie o zepsutym zaworze (jakby zauważył to w pracy). */
function kralKnowsValve(world: World): World {
  const mind = remember(mindOf(world, "kral"), world.tick, {
    kind: "observation",
    text: "Noticed at work: valve three in Life Support is sticky again.",
    importance: 6,
    topic: "disc:kral:valve:0",
    fact: "valve three in Life Support is sticky again",
  });
  return { ...world, minds: { ...world.minds, kral: mind } };
}

describe("strumień pamięci", () => {
  it("słowa kluczowe: małe litery, bez krótkich słów i wypełniaczy", () => {
    expect(keywordsOf("Valve three in Life Support is sticky, said Kral")).toEqual(["valve", "three", "life", "support", "sticky", "kral"]);
  });

  it("remember dopisuje wspomnienie, przycina ważność do 1-10 i liczy próg refleksji", () => {
    const mind = remember(createMind(), 5, { kind: "observation", text: "Power out!", importance: 42 });
    expect(mind.memories[0]).toMatchObject({ id: 1, tick: 5, importance: 10, lastAccess: 5 });
    expect(mind.sinceReflection).toBe(10);
    // Refleksje nie liczą się do progu (inaczej agent rozmyślałby w kółko).
    expect(remember(mind, 6, { kind: "reflection", text: "Hm.", importance: 7 }).sinceReflection).toBe(10);
  });

  it("pełna pamięć wyrzuca najpierw stare błahostki, a refleksje zostają", () => {
    let mind = remember(createMind(), 0, { kind: "reflection", text: "I like it here.", importance: 7 });
    for (let i = 1; i <= MEMORY_LIMIT + 10; i++) mind = remember(mind, i, { kind: "observation", text: `Thing ${i}`, importance: i % 2 ? 1 : 8 });
    expect(mind.memories).toHaveLength(MEMORY_LIMIT);
    expect(mind.memories[0].kind).toBe("reflection");
  });
});

describe("wyszukiwanie: recency + importance + relevance", () => {
  const base = [
    { kind: "observation" as const, text: "Had a meal alone in the Canteen.", importance: 1 },
    { kind: "observation" as const, text: "Noticed at work: valve three is sticky.", importance: 6 },
    { kind: "conversation" as const, text: "Talked with Sato about the rain.", importance: 3 },
  ];
  const mind = base.reduce((m, input, i) => remember(m, i, input), createMind());

  it("trafność wygrywa: pytanie o zawór daje wspomnienie o zaworze", () => {
    const [best] = scoreMemories(mind, ["valve"], 3);
    expect(best.memory.text).toContain("valve");
    expect(best.relevance).toBeGreaterThan(0);
    expect(best.score).toBeCloseTo(best.recency + best.importance + best.relevance);
  });

  it("bez trafień wygrywa ważność, a stare wspomnienia słabną (recency)", () => {
    const later = scoreMemories(mind, [], 500);
    expect(later[0].memory.importance).toBe(6);
    expect(later[0].recency).toBeLessThan(scoreMemories(mind, [], 3)[0].recency);
  });

  it("retrieve odświeża przypomniane wspomnienia (lastAccess) i nie rusza starego umysłu", () => {
    const { mind: after, results } = retrieve(mind, ["Sato"], 50, 1);
    expect(results[0].memory.text).toContain("Sato");
    expect(after.memories.find((m) => m.id === results[0].memory.id)!.lastAccess).toBe(50);
    expect(mind.memories.every((m) => m.lastAccess < 50)).toBe(true);
  });
});

describe("plan dnia", () => {
  it("plan Krala: sen, śniadanie, praca z celem z osobowości i wieczorna wizyta u najlepszej przyjaciółki", () => {
    const world = addMinds(createWorld());
    const kral = getAgent(world, "kral");
    const plan = makePlan(world, kral, mindOf(world, "kral"), 0);
    const labels = plan.map((s) => s.label);
    expect(labels).toContain("Breakfast in the Canteen");
    expect(labels).toContain("Check the air fans");
    expect(labels.at(-1)).toBe("Sleep");
    // Najsilniejsza relacja Krala to uczennica Rivera (35).
    expect(plan.find((s) => s.with)).toMatchObject({ with: "rivera", label: "Spend time with Rivera", goal: "chat" });
    // Kroki są po kolei w czasie.
    expect(plan.map((s) => s.at)).toEqual([...plan.map((s) => s.at)].sort((a, b) => a - b));
  });

  it("plan powstaje dopiero po przebudzeniu i trafia do pamięci", () => {
    let world = addMinds(createWorld());
    expect(mindOf(world, "kral").planDay).toBe(-1);
    const rng = createRng(2);
    for (let i = 0; i < 12; i++) world = stepGame(world, {}, rng);
    const mind = mindOf(world, "kral");
    expect(mind.planDay).toBe(0);
    expect(mind.memories.some((m) => m.kind === "plan" && m.text.startsWith("Planned my day"))).toBe(true);
    expect(currentStep(mind, world.tick)).not.toBeNull();
  });
});

describe("plotki: rozmowy trafiają do pamięci obu stron", () => {
  it("Kral mówi Tanace o zaworze, Tanaka mówi Haddadowi; ważność maleje z każdym przekazaniem", () => {
    // 1. Kral i Tanaka w stołówce.
    let world = kralKnowsValve(evening({ kral: "canteen", tanaka: "canteen" }));
    world = stepGame(world, { kral: chatHere("canteen"), tanaka: chatHere("canteen") }, steady);
    expect(getAgent(world, "kral").speech).toContain("valve three in Life Support is sticky again");
    const tanaka = mindOf(world, "tanaka");
    expect(knows(tanaka, "disc:kral:valve:0")).toBe(true);
    expect(tanaka.memories.at(-1)).toMatchObject({ text: "Kral told me that valve three in Life Support is sticky again.", importance: 5 });
    expect(mindOf(world, "kral").memories.at(-1)!.text).toBe("Told Tanaka that valve three in Life Support is sticky again.");

    // 2. Tanaka i Haddad w klubie (Kral już śpi).
    world = {
      ...world,
      agents: world.agents.map((a): Agent => {
        if (a.id === "kral") return { ...a, room: "habitat", targetRoom: "habitat", action: "sleeping", goal: "sleep", fatigue: 95 };
        if (a.id === "tanaka" || a.id === "haddad") return { ...a, room: "lounge", targetRoom: "lounge", action: "idle", goal: "wander", speech: null, talk: null, fatigue: 10, hunger: 10 };
        return a;
      }),
    };
    world = stepGame(world, { tanaka: chatHere("lounge"), haddad: chatHere("lounge") }, steady);
    const haddad = mindOf(world, "haddad");
    expect(knows(haddad, "disc:kral:valve:0")).toBe(true);
    expect(haddad.memories.at(-1)).toMatchObject({ text: "Tanaka told me that valve three in Life Support is sticky again.", importance: 4 });
  });

  it("nikt nie opowiada plotki komuś, kto już ją zna (wtedy zwykła pogawędka)", () => {
    let world = kralKnowsValve(evening({ kral: "canteen", tanaka: "canteen" }));
    world = stepGame(world, { kral: chatHere("canteen"), tanaka: chatHere("canteen") }, steady);
    world = { ...world, agents: world.agents.map((a) => ({ ...a, speech: null, talk: null })) };
    world = stepGame(world, { kral: chatHere("canteen"), tanaka: chatHere("canteen") }, steady);
    expect(getAgent(world, "kral").talk?.topic).toBeUndefined();
    expect(mindOf(world, "tanaka").memories.at(-1)!.text).toMatch(/^Talked with Kral in the Canteen/);
  });

  it("świadek kłótni zapamiętuje ją jako temat do plotek", () => {
    let world = evening({ kral: "canteen", okafor: "canteen", tanaka: "canteen" });
    world = {
      ...world,
      agents: world.agents.map((a): Agent => {
        if (a.id === "kral") return { ...a, action: "chatting", speech: "Leave me alone!", talk: { with: "okafor", tone: "quarrel" } };
        if (a.id === "okafor") return { ...a, action: "chatting", speech: "Fine!", talk: { with: "kral", tone: "quarrel" } };
        return a;
      }),
    };
    const after = stepMinds(world, world);
    const memory = mindOf(after, "tanaka").memories.at(-1)!;
    expect(memory).toMatchObject({ topic: "quarrel:kral|okafor:0", importance: 5, about: ["kral", "okafor"] });
    expect(memory.fact).toBe("Kral and Okafor argued in the Canteen");
    expect(mindOf(after, "kral").memories.at(-1)!.text).toMatch(/^Argued with Okafor/);
  });

  it("mieszkańcy pamiętają gracza i plotkują o nowej osobie", () => {
    let world = addMinds(addPlayer(evening({ tanaka: "canteen" }), { ...DEFAULT_PROFILE, name: "Sasza" }));
    world = {
      ...world,
      agents: world.agents.map((a): Agent => {
        if (a.id === "player") return { ...a, room: "canteen", action: "chatting", speech: "Hi!", talk: { with: "tanaka", tone: "warm" } };
        if (a.id === "tanaka") return { ...a, action: "chatting", speech: "Welcome!", talk: { with: "player", tone: "warm" } };
        return a;
      }),
    };
    const mind = mindOf(stepMinds(world, world), "tanaka");
    expect(mind.memories.some((m) => m.text.startsWith("Talked with Sasza"))).toBe(true);
    expect(knows(mind, "player:new")).toBe(true);
  });
});

describe("refleksja", () => {
  it("częste wspomnienia o przyjacielu dają wniosek o przyjaźni, z dowodami (evidence)", () => {
    const base = evening({ kral: "canteen" });
    const world = { ...base, bonds: adjustBond(base.bonds, "kral", "rivera", 20) };
    let mind = createMind();
    for (let i = 0; i < 4; i++) mind = remember(mind, i, { kind: "conversation", text: `Talked with Rivera about pipes ${i}.`, importance: 4, about: ["rivera"] });
    const [insight] = reflectByRules(world, getAgent(world, "kral"), mind);
    expect(insight).toMatchObject({ kind: "reflection", text: "I really enjoy Rivera's company. We are becoming close.", about: ["rivera"] });
    expect(insight.evidence).toHaveLength(4);
  });

  it("po przekroczeniu progu stepMinds dopisuje refleksję i zeruje licznik", () => {
    let world = evening({ kral: "canteen" });
    let mind = mindOf(world, "kral");
    for (let i = 0; i < 6; i++) mind = remember(mind, 70, { kind: "conversation", text: `Talked with Rivera ${i}.`, importance: 6, about: ["rivera"] });
    world = { ...world, minds: { ...world.minds, kral: mind } };
    const after = mindOf(stepMinds(world, world), "kral");
    expect(after.sinceReflection).toBe(0);
    expect(after.memories.some((m) => m.kind === "reflection" && m.text.includes("Rivera"))).toBe(true);
  });
});

describe("cała symulacja z umysłami", () => {
  function runGame(seed: number, ticks: number) {
    const rng = createRng(seed);
    let world = addMinds(createWorld());
    for (let i = 0; i < ticks; i++) world = stepGame(world, {}, rng);
    return world;
  }

  it("jest powtarzalna (to samo ziarno = ten sam świat i te same wspomnienia)", () => {
    expect(runGame(11, 150)).toEqual(runGame(11, 150));
  });

  it("po dniu: każdy ma plan, wspomnienia, plotki krążą, a potrzeby zostają w 0-100", () => {
    const world = runGame(5, TICKS_DAY + 20);
    const minds = Object.values(world.minds!);
    for (const mind of minds) {
      expect(mind!.memories.length).toBeGreaterThan(0);
      expect(mind!.memories.length).toBeLessThanOrEqual(MEMORY_LIMIT);
      expect(mind!.planDay).toBe(dayOf(world.tick));
    }
    // Ktoś dowiedział się czegoś od kogoś innego (plotka przeszła z umysłu do umysłu).
    expect(minds.some((m) => m!.memories.some((r) => /told me that/.test(r.text)))).toBe(true);
    for (const agent of world.agents) for (const v of [agent.mood, agent.fatigue, agent.hunger]) expect(v).toBeGreaterThanOrEqual(0);
  });
});

const TICKS_DAY = 144;
