import { describe, expect, it } from "vitest";
import { stepGame } from "./game";
import { addMinds } from "./mind";
import { applyMindResult, clockToPlanMinute, nextMindJob } from "./mindJobs";
import { createRng } from "./random";
import { createWorld } from "./station";
import type { World } from "./types";

// Zadania dla Claude (plan, refleksja, dialog): czysty wybór "co teraz zapytać" i czyste zastosowanie wyniku.

function morning(): World {
  const rng = createRng(2);
  let world = addMinds(createWorld());
  for (let i = 0; i < 12; i++) world = stepGame(world, {}, rng);
  return world;
}

describe("mindJobs", () => {
  it("godzina z odpowiedzi modelu -> minuty od 06:00 (noc po północy jest na końcu dnia)", () => {
    expect(clockToPlanMinute("06:00")).toBe(0);
    expect(clockToPlanMinute("17:30")).toBe(690);
    expect(clockToPlanMinute("01:00")).toBe(1140);
  });

  it("bez umysłów nie ma zadań; po przebudzeniu jest plan do ulepszenia, a wysłany klucz nie wraca", () => {
    expect(nextMindJob(createWorld(), new Set())).toBeNull();
    const world = morning();
    const job = nextMindJob(world, new Set())!;
    expect(job.request.kind === "plan" || job.request.kind === "dialogue").toBe(true);
    expect(nextMindJob(world, new Set([job.key]))?.key).not.toBe(job.key);
  });

  it("plan od Claude zastępuje plan z reguł, a reducer nie mutuje świata", () => {
    const world = morning();
    const done = new Set<string>();
    let job = nextMindJob(world, done)!;
    while (job.request.kind !== "plan") {
      done.add(job.key);
      job = nextMindJob(world, done)!;
    }
    const id = job.request.agentId;
    const snapshot = JSON.stringify(world);
    const next = applyMindResult(world, job, {
      kind: "plan",
      steps: [
        { time: "08:00", activity: "Fix the coffee machine", room: "lounge", goal: "work" },
        { time: "12:00", activity: "Lunch with friends", room: "canteen", goal: "eat" },
        { time: "22:30", activity: "Sleep", room: "habitat", goal: "sleep" },
      ],
    });
    expect(JSON.stringify(world)).toBe(snapshot);
    expect(next.minds![id]!.planSource).toBe("ai");
    expect(next.minds![id]!.plan.map((s) => s.label)).toContain("Fix the coffee machine");
    // Ten sam dzień, plan już od AI: drugi raz o niego nie pytamy.
    expect(nextMindJob(next, new Set([...done]))?.key).not.toBe(job.key);
  });

  it("dialog od Claude pokazuje się w dymkach tylko, gdy oboje nadal są razem", () => {
    const world = addMinds(createWorld());
    const together: World = {
      ...world,
      agents: world.agents.map((a) => (a.id === "kral" || a.id === "tanaka" ? { ...a, room: "canteen", action: "idle" } : a)),
    };
    const job = { key: "dialogue:kral:tanaka:0", day: 0, request: { kind: "dialogue" as const, agentId: "kral" as const, partnerId: "tanaka" as const, room: "canteen" as const, memories: [], partnerMemories: [] } };
    const next = applyMindResult(together, job, { kind: "dialogue", line: "Noodles tonight?", reply: "Always." });
    expect(next.agents.find((a) => a.id === "kral")!.speech).toBe("Noodles tonight?");
    expect(next.minds!.tanaka!.memories.at(-1)).toMatchObject({ source: "ai", about: ["kral"] });
    // Kral już śpi: wynik przyszedł za późno, nic się nie zmienia.
    const asleep = { ...together, agents: together.agents.map((a) => (a.id === "kral" ? { ...a, action: "sleeping" as const } : a)) };
    expect(applyMindResult(asleep, job, { kind: "dialogue", line: "Hi", reply: "Hi" })).toBe(asleep);
  });
});
