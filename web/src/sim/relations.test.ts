import { describe, expect, it } from "vitest";
import { adjustBond, bondKey, bondLabel, getBond, growTogether, relationsOf, TOGETHER_GAIN } from "./relations";
import { createWorld } from "./station";

describe("relacje", () => {
  it("klucz pary nie zależy od kolejności", () => {
    expect(bondKey("okafor", "kral")).toBe(bondKey("kral", "okafor"));
  });

  it("adjustBond zwraca nowy obiekt i trzyma wartość w zakresie -100..100", () => {
    const start = { "kral|okafor": 95 };
    const next = adjustBond(start, "okafor", "kral", 20);
    expect(start["kral|okafor"]).toBe(95); // stary obiekt nietknięty
    expect(getBond(next, "kral", "okafor")).toBe(100);
    expect(getBond(adjustBond({}, "sato", "iris", -500), "iris", "sato")).toBe(-100);
  });

  it("etykiety: przyjaciel, rywal, neutralnie", () => {
    expect(bondLabel(50)).toBe("friend");
    expect(bondLabel(-30)).toBe("rival");
    expect(bondLabel(0)).toBe("neutral");
  });

  it("czas spędzony razem zbliża tylko przytomne osoby w tym samym pokoju", () => {
    const world = createWorld(); // 06:00: ludzie śpią w habitacie, IRIS w sterowni
    expect(growTogether(world.bonds, world.agents)).toEqual(world.bonds);
    const awake = world.agents.map((a) => (a.id === "sato" || a.id === "brooks" ? { ...a, room: "plaza" as const, action: "idle" as const } : a));
    const next = growTogether({}, awake);
    expect(getBond(next, "sato", "brooks")).toBe(TOGETHER_GAIN);
    expect(Object.keys(next)).toHaveLength(1);
  });

  it("relationsOf sortuje od najsilniejszej relacji (także wrogości)", () => {
    const world = createWorld();
    const list = relationsOf(world, "kral");
    expect(list).toHaveLength(15);
    // Uczennica Rivera (35) > kucharka (20) > kapitan (-15): kolejność po wartości bezwzględnej.
    expect(list.map((r) => r.id).slice(0, 3)).toEqual(["rivera", "tanaka", "okafor"]);
  });
});
