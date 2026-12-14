import { describe, expect, it } from "vitest";
import { chatLines, feelingOf, quarrelChance, replyLines } from "./mood";
import { createWorld, getAgent } from "./station";
import type { StationEvent } from "./types";

const world = createWorld();
const sato = { ...getAgent(world, "sato"), fatigue: 10, hunger: 10 };
const meteor: StationEvent = { kind: "meteor", startedAt: 30, endsAt: 34, hostId: null };
const party: StationEvent = { kind: "birthday", startedAt: 30, endsAt: 39, hostId: "sato" };

describe("feelingOf", () => {
  it("nastrój wynika z potrzeb i humoru", () => {
    expect(feelingOf({ ...sato, mood: 80 }, null, 31)).toBe("cheerful");
    expect(feelingOf({ ...sato, mood: 50 }, null, 31)).toBe("calm");
    expect(feelingOf({ ...sato, mood: 10 }, null, 31)).toBe("grumpy");
    expect(feelingOf({ ...sato, fatigue: 90 }, null, 31)).toBe("tired");
    expect(feelingOf({ ...sato, hunger: 90 }, null, 31)).toBe("hungry");
  });

  it("zdarzenie wygrywa z humorem; IRIS się nie boi", () => {
    expect(feelingOf({ ...sato, mood: 90 }, meteor, 31)).toBe("scared");
    expect(feelingOf({ ...sato, room: "lounge" }, party, 31)).toBe("festive");
    expect(feelingOf(getAgent(world, "iris"), meteor, 31)).toBe("cheerful");
  });
});

describe("dymki i kłótnie", () => {
  it("w czasie zdarzenia rozmawia się o zdarzeniu, a zły humor daje zrzędliwe zdania", () => {
    expect(chatLines(sato, meteor, 31, false).join(" ")).toMatch(/hull/);
    expect(chatLines({ ...sato, mood: 10 }, null, 31, false).join(" ")).toMatch(/not now/i);
    expect(chatLines(sato, null, 31, true).join(" ")).toMatch(/AGAIN/);
  });

  it("odpowiedź zależy od relacji", () => {
    const fallback = ["ok"];
    expect(replyLines(0, false, fallback)).toBe(fallback);
    expect(replyLines(60, false, fallback).join(" ")).toMatch(/make my day/);
    expect(replyLines(-60, false, fallback)).toContain("Whatever.");
  });

  it("zły humor i wrogość zwiększają szansę na kłótnię; IRIS się nie kłóci", () => {
    const brooks = { ...getAgent(world, "brooks"), mood: 60 };
    const calm = quarrelChance({ ...sato, mood: 60 }, brooks, 0);
    expect(quarrelChance({ ...sato, mood: 10 }, brooks, 0)).toBeGreaterThan(calm);
    expect(quarrelChance({ ...sato, mood: 60 }, brooks, -50)).toBeGreaterThan(calm);
    expect(quarrelChance({ ...sato, mood: 10 }, getAgent(world, "iris"), -90)).toBe(0);
  });
});
