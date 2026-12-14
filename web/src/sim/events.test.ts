import { describe, expect, it } from "vitest";
import { CALM_TICKS, EVENT_DURATION, eventMoodDelta, eventPlan, isActive, stepEvents } from "./events";
import { createWorld, getAgent } from "./station";
import type { StationEvent } from "./types";

// Tick 12 = 08:00 (start okna zdarzeń), tick 0 = 06:00 (za wcześnie).
const MORNING_8 = 12;
const always = () => 0; // rng zawsze "trafia": zdarzenie startuje i wybiera pierwszy element
const never = () => 0.99;

describe("stepEvents", () => {
  it("losuje zdarzenie tylko w oknie 08:00-19:30 i z ziarna (rng)", () => {
    const world = createWorld();
    expect(stepEvents(world, 1, always).event).toBeNull(); // 06:10: za wcześnie
    expect(stepEvents(world, MORNING_8, never).event).toBeNull(); // rng nie trafił
    const { event, log } = stepEvents(world, MORNING_8, always);
    expect(event).toEqual({ kind: "outage", startedAt: MORNING_8, endsAt: MORNING_8 + EVENT_DURATION.outage, hostId: null });
    expect(log[0]).toMatch(/Power outage/);
  });

  it("kończy zdarzenie po czasie, pisze o tym w dzienniku i robi przerwę", () => {
    const event: StationEvent = { kind: "meteor", startedAt: 20, endsAt: 24, hostId: null };
    const world = { ...createWorld(), event };
    expect(stepEvents(world, 23, always).event).toBe(event); // jeszcze trwa
    const ended = stepEvents(world, 24, always);
    expect(ended.event).toBeNull(); // przerwa: od razu nie startuje następne
    expect(ended.calmUntil).toBe(24 + CALM_TICKS);
    expect(ended.log[0]).toMatch(/Meteor storm is over/);
  });

  it("urodziny mają solenizanta (zawsze człowieka, nie IRIS)", () => {
    // Pierwszy rng() to szansa na zdarzenie, drugi wybiera rodzaj (0.9 -> urodziny), trzeci solenizanta (0.99 -> ostatni człowiek).
    const values = [0, 0.9, 0.99];
    const rng = () => values.shift() ?? 0;
    const { event, log } = stepEvents(createWorld(), MORNING_8, rng);
    expect(event?.kind).toBe("birthday");
    expect(event?.hostId).toBe("haddad");
    expect(log[0]).toMatch(/Haddad's birthday/);
  });
});

describe("eventPlan i eventMoodDelta", () => {
  const world = createWorld();
  const at = (kind: StationEvent["kind"], hostId: StationEvent["hostId"] = null): StationEvent => ({ kind, startedAt: 30, endsAt: 36, hostId });

  it("awaria: wszyscy do stołówki, inżynier naprawia prąd, IRIS bez zmian", () => {
    expect(eventPlan(getAgent(world, "sato"), at("outage"), 31)).toMatchObject({ goal: "chat", room: "canteen" });
    expect(eventPlan(getAgent(world, "kral"), at("outage"), 31)).toMatchObject({ goal: "work", room: "lifesupport" });
    expect(eventPlan(getAgent(world, "iris"), at("outage"), 31)).toBeNull();
  });

  it("burza meteorytowa: schron w habitacie; urodziny: wszyscy (z IRIS) w klubie", () => {
    expect(eventPlan(getAgent(world, "brooks"), at("meteor"), 31)).toMatchObject({ room: "habitat" });
    expect(eventPlan(getAgent(world, "iris"), at("birthday", "sato"), 31)).toMatchObject({ room: "lounge" });
    expect(eventPlan(getAgent(world, "sato"), at("birthday", "sato"), 31)?.thought).toMatch(/My birthday/);
  });

  it("po końcu zdarzenia wraca zwykły plan i brak wpływu na nastrój", () => {
    expect(isActive(at("outage"), 36)).toBe(false);
    expect(eventPlan(getAgent(world, "sato"), at("outage"), 36)).toBeNull();
    expect(eventMoodDelta(getAgent(world, "sato"), at("outage"), 36)).toBe(0);
  });

  it("strach przed meteorami psuje humor, impreza go poprawia", () => {
    const sato = getAgent(world, "sato");
    expect(eventMoodDelta({ ...sato, room: "plaza" }, at("meteor"), 31)).toBeLessThan(eventMoodDelta({ ...sato, room: "habitat" }, at("meteor"), 31));
    expect(eventMoodDelta({ ...sato, room: "lounge" }, at("birthday", "kral"), 31)).toBeGreaterThan(0);
  });
});
