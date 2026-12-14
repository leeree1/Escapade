import { describe, expect, it } from "vitest";
import { createRng } from "./random";
import { createWorld, findPath, nextRoom, stationClock, withFullCrew } from "./station";

describe("plan stacji", () => {
  it("findPath zwraca najkrótszą drogę bez pokoju startowego", () => {
    expect(findPath("tower", "tower")).toEqual([]);
    expect(findPath("tower", "clinic")).toEqual(["clinic"]);
    expect(findPath("tower", "canteen")).toEqual(["clinic", "canteen"]);
    expect(findPath("tower", "greenhouse")).toHaveLength(4);
    expect(findPath("lifesupport", "habitat").at(-1)).toBe("habitat");
  });

  it("nextRoom robi jeden krok w stronę celu", () => {
    expect(nextRoom("hangar", "plaza")).toBe("plaza");
    expect(nextRoom("plaza", "plaza")).toBe("plaza");
  });

  it("zegar stacji startuje o 06:00, a tick to 10 minut", () => {
    expect(stationClock(0)).toBe("06:00");
    expect(stationClock(9)).toBe("07:30");
    expect(stationClock(108)).toBe("00:00");
  });

  it("stary zapis z 8 osobami dostaje brakujących mieszkańców, a reszta zostaje bez zmian", () => {
    const world = createWorld();
    const old = { ...world, tick: 40, agents: world.agents.slice(0, 8) };
    const full = withFullCrew(old);
    expect(full.agents).toHaveLength(16);
    expect(full.agents.slice(0, 8)).toEqual(old.agents);
    expect(full.tick).toBe(40);
    expect(withFullCrew(world)).toBe(world);
  });

  it("nowy świat ma całą załogę i wpis w dzienniku", () => {
    const world = createWorld();
    expect(world.agents).toHaveLength(16);
    expect(new Set(world.agents.map((a) => a.id)).size).toBe(16);
    expect(world.log).toHaveLength(1);
  });
});

describe("createRng", () => {
  it("to samo ziarno daje tę samą sekwencję", () => {
    const a = createRng(7);
    const b = createRng(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
