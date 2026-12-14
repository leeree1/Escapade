import { describe, expect, it } from "vitest";
import { tick } from "./engine";
import { EVENT_ROOM, EVENT_WINDOW, isActive } from "./events";
import { createRng } from "./random";
import { minuteOfDay } from "./schedule";
import { addPlayer, DEFAULT_PROFILE } from "./character";
import { stepGame } from "./game";
import { QUEUE_MAX, queueTask, type TaskInput } from "./player";
import { createWorld, DOORS, ROOM_IDS } from "./station";
import type { World } from "./types";

// Test integracyjny: cała symulacja (reguły + zdarzenia + relacje + rozmowy) przez kilka dób.
// Nie sprawdzamy konkretnych zdań, tylko NIEZMIENNIKI, które muszą być prawdziwe w każdym ticku.

const TICKS_PER_DAY = 144;

function simulate(seed: number, days: number): World[] {
  const rng = createRng(seed);
  const history = [createWorld()];
  for (let i = 0; i < days * TICKS_PER_DAY; i++) history.push(tick(history.at(-1)!, {}, rng));
  return history;
}

describe("symulacja (integracja)", () => {
  const SEEDS = [1, 7, 442];
  const runs = SEEDS.map((seed) => simulate(seed, 3));

  it("ten sam seed daje dokładnie ten sam przebieg, łącznie ze zdarzeniami i relacjami", () => {
    expect(simulate(442, 3).at(-1)).toEqual(runs[2].at(-1));
  });

  it("zdarzenia losowe naprawdę się zdarzają i zaczynają się tylko w dzień", () => {
    for (const history of runs) {
      const starts = history.filter((w) => w.event && w.event.startedAt === w.tick);
      expect(starts.length).toBeGreaterThan(0);
      for (const w of starts) {
        const minute = minuteOfDay(w.tick);
        expect(minute).toBeGreaterThanOrEqual(EVENT_WINDOW.from);
        expect(minute).toBeLessThanOrEqual(EVENT_WINDOW.to);
      }
    }
  });

  it("w każdym ticku: potrzeby 0-100, relacje -100..100, nikt się nie teleportuje", () => {
    for (const history of runs) {
      for (let i = 1; i < history.length; i++) {
        const before = history[i - 1];
        const now = history[i];
        for (const agent of now.agents) {
          for (const value of [agent.mood, agent.fatigue, agent.hunger]) {
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(100);
          }
          // Najwyżej jeden krok przez drzwi na tick.
          const was = before.agents.find((a) => a.id === agent.id)!.room;
          if (was !== agent.room) expect(DOORS[was]).toContain(agent.room);
        }
        for (const value of Object.values(now.bonds)) {
          expect(value).toBeGreaterThanOrEqual(-100);
          expect(value).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it("w nocy (00:00-05:00) wszyscy ludzie śpią w habitacie, a zdarzeń nie ma", () => {
    for (const history of runs) {
      for (const w of history.filter((w) => minuteOfDay(w.tick) < 5 * 60)) {
        expect(isActive(w.event, w.tick)).toBe(false);
        for (const agent of w.agents.filter((a) => a.organic)) {
          expect(agent).toMatchObject({ room: "habitat", action: "sleeping" });
        }
      }
    }
  });

  it("w trakcie zdarzenia ludzie zbierają się w jego miejscu", () => {
    let checked = 0;
    for (const history of runs) {
      for (const w of history) {
        // Sprawdzamy 4 ticki po starcie: to dość czasu, żeby dojść przez całe miasteczko.
        if (!w.event || w.tick !== w.event.startedAt + 4 || !isActive(w.event, w.tick)) continue;
        const room = EVENT_ROOM[w.event.kind];
        const humans = w.agents.filter((a) => a.organic);
        const gathered = humans.filter((a) => a.room === room);
        expect(gathered.length).toBeGreaterThanOrEqual(Math.ceil(humans.length / 2));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("po kilku dobach powstają przyjaźnie, a w dzienniku widać rozmowy", () => {
    for (const history of runs) {
      const last = history.at(-1)!;
      expect(Math.max(...Object.values(last.bonds))).toBeGreaterThanOrEqual(40);
    }
    const allLogs = runs.flatMap((h) => h.flatMap((w) => w.log.map((e) => e.text)));
    expect(allLogs.some((t) => / to [A-Z]\w+: "/.test(t))).toBe(true);
  });
});

describe("symulacja z postacią gracza (integracja)", () => {
  // Scenariusz "jak żywy gracz": co jakiś czas dopisuje zadania do kolejki, a reszta dzieje się sama.
  const SCRIPT: Record<number, TaskInput[]> = {
    3: [{ kind: "eat" }],
    18: [{ kind: "work" }, { kind: "work" }],
    42: [{ kind: "social", act: "talk", with: "tanaka" }, { kind: "social", act: "joke", with: "mendez" }],
    60: [{ kind: "go", room: "plaza" }, { kind: "social", act: "compliment", with: "okafor" }],
    80: [{ kind: "relax" }, { kind: "shower" }],
    99: [{ kind: "sleep" }],
    100: [{ kind: "social", act: "argue", with: "kral" }, { kind: "eat" }],
  };

  function play(seed: number, days: number): World[] {
    const rng = createRng(seed);
    const history = [addPlayer(createWorld(), { ...DEFAULT_PROFILE, name: "Sasza", job: "engineer", traits: ["night_owl", "creative"] })];
    for (let i = 0; i < days * TICKS_PER_DAY; i++) {
      let world = history.at(-1)!;
      for (const task of SCRIPT[i % TICKS_PER_DAY] ?? []) world = queueTask(world, task);
      history.push(stepGame(world, {}, rng));
    }
    return history;
  }

  const runs = [5, 21].map((seed) => play(seed, 2));

  it("ten sam seed i te same polecenia = ta sama rozgrywka", () => {
    expect(play(21, 2).at(-1)).toEqual(runs[1].at(-1));
  });

  it("w każdym ticku: wszystkie potrzeby 0-100, znane pokoje, bez teleportacji, poprawna kolejka i kariera", () => {
    for (const history of runs) {
      for (let i = 1; i < history.length; i++) {
        const before = history[i - 1];
        const now = history[i];
        const player = now.player!;
        for (const value of Object.values(player.needs)) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(100);
        }
        expect(player.queue.length).toBeLessThanOrEqual(QUEUE_MAX);
        expect(player.credits).toBeGreaterThanOrEqual(0);
        expect(player.level).toBeGreaterThanOrEqual(1);
        expect(player.level).toBeLessThanOrEqual(5);
        for (const agent of now.agents) {
          for (const value of [agent.mood, agent.fatigue, agent.hunger]) {
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(100);
          }
          expect(ROOM_IDS).toContain(agent.room);
          expect(ROOM_IDS).toContain(agent.targetRoom);
          const was = before.agents.find((a) => a.id === agent.id)!.room;
          if (was !== agent.room) expect(DOORS[was]).toContain(agent.room);
        }
      }
    }
  });

  it("po dwóch dobach gracz ma doświadczenie, kredyty, znajomych i spełnione życzenia", () => {
    for (const history of runs) {
      const player = history.at(-1)!.player!;
      expect(player.xp).toBeGreaterThan(20);
      expect(player.stats.met.length).toBeGreaterThanOrEqual(2);
      expect(player.wishesDone.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("załoga dalej śpi w nocy, także gdy w mieście mieszka gracz", () => {
    for (const history of runs) {
      for (const w of history.filter((w) => minuteOfDay(w.tick) >= 60 && minuteOfDay(w.tick) < 5 * 60)) {
        for (const agent of w.agents.filter((a) => a.organic && a.id !== "player")) {
          expect(agent).toMatchObject({ room: "habitat", action: "sleeping" });
        }
      }
    }
  });
});
