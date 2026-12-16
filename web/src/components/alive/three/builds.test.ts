import { describe, expect, it } from "vitest";
import { addTown, eliminate, PLOTS, SLOTS_PER_ROOM, startModule, startObject } from "@/sim/projects";
import { createWorld, ROOMS } from "@/sim/station";
import type { World } from "@/sim/types";
import { buildSpot, plotPx, roomPx, slotPx, spotFor } from "../walk";
import { buildLabels, buildPrims, plotBox } from "./builds";
import { WORLD_D, WORLD_W } from "./station3d";

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("działki na moduły", () => {
  it("leżą poza pokładem i nie nachodzą na siebie", () => {
    for (const plot of PLOTS) {
      const b = plotBox(plot.id);
      const outside = Math.abs(b.x) - b.w / 2 > WORLD_W / 2 || Math.abs(b.z) - b.d / 2 > WORLD_D / 2;
      expect(outside).toBe(true);
      for (const other of PLOTS) if (other.id !== plot.id) expect(overlaps(plotPx(plot.id), plotPx(other.id))).toBe(false);
    }
  });

  it("budowniczy stoi w swoim pokoju (na pokładzie), a nie w kosmosie", () => {
    for (const plot of PLOTS) {
      const spot = buildSpot(plot.attachedTo, plot.id);
      const r = roomPx(plot.attachedTo);
      expect(spot.x).toBeGreaterThan(r.x);
      expect(spot.x).toBeLessThan(r.x + r.w);
      expect(spot.y).toBeGreaterThan(r.y);
      expect(spot.y).toBeLessThan(r.y + r.h);
    }
  });
});

describe("miejsca na obiekty", () => {
  it("każde miejsce jest we wnętrzu swojego pokoju", () => {
    for (const room of ROOMS) {
      for (let slot = 0; slot < SLOTS_PER_ROOM; slot++) {
        const p = slotPx(room.id, slot);
        const r = roomPx(room.id);
        expect(p.x).toBeGreaterThan(r.x);
        expect(p.x).toBeLessThan(r.x + r.w);
        expect(p.y).toBeGreaterThan(r.y);
        expect(p.y).toBeLessThan(r.y + r.h);
      }
    }
  });

  it("pracujący budowniczy obiektu stoi obok niego", () => {
    const world = startObject(addTown(createWorld()), "mendez", "player", "fountain", "plaza").world;
    const mendez = { ...world.agents.find((a) => a.id === "mendez")!, room: "plaza" as const, action: "working" as const };
    const spot = spotFor(mendez);
    const slot = slotPx("plaza", 0);
    expect(Math.hypot(spot.x - slot.x, spot.y - slot.y)).toBeLessThan(30);
  });
});

describe("bryły i etykiety budów", () => {
  function scene(): World {
    let world = addTown(createWorld());
    world = startModule(world, "kral", "player", "workshop").world;
    world = startObject(world, "iris", "player", "lamp").world;
    return eliminate(world, "brooks", "haddad");
  }

  it("budowa ma rusztowanie i pasek postępu, a po ukończeniu nazwę modułu", () => {
    const world = scene();
    expect(buildPrims(world).length).toBeGreaterThan(10);
    expect(buildLabels(world).map((l) => l.text)).toEqual(["Workshop 0%", "Lamp 0%", "In memory of Haddad"]);
    const done: World = { ...world, projects: world.projects!.map((p) => ({ ...p, work: p.needed, doneAt: 5 })) };
    expect(buildLabels(done).map((l) => [l.kind, l.text])).toEqual([
      ["done", "Kral's Workshop"],
      ["memorial", "In memory of Haddad"],
    ]);
  });

  it("pusty świat = brak brył", () => {
    expect(buildPrims(createWorld())).toEqual([]);
    expect(buildLabels(createWorld())).toEqual([]);
  });
});
