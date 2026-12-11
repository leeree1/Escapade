import { describe, expect, it } from "vitest";
import { decideByRules, nearestCompanionRoom, normalizeDecision } from "./rules";
import { createWorld, getAgent } from "./station";
import type { Agent, AgentId, World } from "./types";

// Reguły zależą od losowości tylko przy spacerze; rng() = 0.99 wyłącza spacer.
const noWander = () => 0.99;

/** Świat w dzień (domyślnie 08:30, czas pracy): wszyscy już wstali, a jeden agent dostaje `patch`. */
function worldWith(id: AgentId, patch: Partial<Agent>, tick = 15): World {
  const world = createWorld();
  const awake = (a: Agent): Agent => (a.organic ? { ...a, action: "idle", goal: "wander", fatigue: 10, hunger: 10 } : a);
  return { ...world, tick, agents: world.agents.map((a) => (a.id === id ? { ...awake(a), ...patch } : awake(a))) };
}

describe("decideByRules", () => {
  it("zmęczony człowiek idzie spać do kajut", () => {
    const world = worldWith("kral", { fatigue: 88 });
    expect(decideByRules(getAgent(world, "kral"), world, noWander)).toMatchObject({ goal: "sleep", room: "habitat", source: "rules" });
  });

  it("głodny człowiek idzie do kuchni", () => {
    const world = worldWith("sato", { fatigue: 10, hunger: 70 });
    expect(decideByRules(getAgent(world, "sato"), world, noWander)).toMatchObject({ goal: "eat", room: "canteen" });
  });

  it("śpi dalej, dopóki zmęczenie nie spadnie", () => {
    const world = worldWith("kral", { action: "sleeping", goal: "sleep", targetRoom: "habitat", room: "habitat", fatigue: 40 });
    expect(decideByRules(getAgent(world, "kral"), world, noWander).goal).toBe("sleep");
  });

  it("w nocy ludzie idą spać, a rano najpierw kawa w habitacie", () => {
    expect(decideByRules(getAgent(worldWith("kral", {}, 0), "kral"), worldWith("kral", {}, 0), noWander).goal).toBe("sleep");
    const morning = worldWith("sato", { fatigue: 10 }, 4); // 06:40
    expect(decideByRules(getAgent(morning, "sato"), morning, noWander)).toMatchObject({ goal: "wander", room: "habitat" });
  });

  it("w porze obiadu sytego człowieka ciągnie do stołówki na rozmowę", () => {
    const lunch = worldWith("sato", { hunger: 5 }, 39); // 12:30
    expect(decideByRules(getAgent(lunch, "sato"), lunch, noWander)).toMatchObject({ goal: "chat", room: "canteen" });
  });

  it("IRIS nigdy nie je i nie śpi", () => {
    const world = worldWith("iris", { fatigue: 100, hunger: 100, mood: 80 });
    expect(decideByRules(getAgent(world, "iris"), world, noWander)).toMatchObject({ goal: "work", room: "tower" });
  });

  it("wieczorem samotny agent idzie do pokoju najbliższej osoby, która nie śpi", () => {
    const world = worldWith("sato", { mood: 20, fatigue: 10, hunger: 10, room: "clinic" }, 72); // 18:00
    const room = nearestCompanionRoom(getAgent(world, "sato"), world);
    expect(room).not.toBeNull();
    expect(decideByRules(getAgent(world, "sato"), world, noWander)).toMatchObject({ goal: "chat", room });
  });

  it("w normalnym stanie wraca do pracy w swoim pokoju", () => {
    const world = worldWith("kral", { fatigue: 10, hunger: 10, mood: 70 });
    expect(decideByRules(getAgent(world, "kral"), world, noWander)).toMatchObject({ goal: "work", room: "lifesupport" });
  });

  it("szanuje cel z AI, dopóki trwa blokada", () => {
    const patch: Partial<Agent> = { goal: "wander", targetRoom: "plaza", source: "ai", lockedUntil: 17, fatigue: 80, thought: "AI idea" };
    const world = worldWith("kral", patch);
    expect(decideByRules(getAgent(world, "kral"), world, noWander)).toMatchObject({ goal: "wander", room: "plaza", source: "ai" });
  });

  it("pilna potrzeba wygrywa z blokadą AI", () => {
    const world = worldWith("kral", { goal: "wander", targetRoom: "plaza", source: "ai", lockedUntil: 17, fatigue: 95 });
    expect(decideByRules(getAgent(world, "kral"), world, noWander).goal).toBe("sleep");
  });
});

describe("normalizeDecision", () => {
  it("poprawia pokój do celu i zamienia jedzenie IRIS na pracę", () => {
    const world = createWorld();
    expect(normalizeDecision(getAgent(world, "kral"), { goal: "eat", room: "tower", thought: "x", source: "ai" }).room).toBe("canteen");
    expect(normalizeDecision(getAgent(world, "iris"), { goal: "sleep", room: "habitat", thought: "x", source: "ai" })).toMatchObject({
      goal: "work",
      room: "tower",
    });
  });
});
