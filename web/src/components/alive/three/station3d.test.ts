import { describe, expect, it } from "vitest";
import { createWorld } from "@/sim/station";
import type { Agent } from "@/sim/types";
import { VIEW_H, VIEW_W } from "../TownArt";
import { doorOutside } from "../walk";
import {
  anchorFor,
  angleDiff,
  approach,
  canteenSeats,
  clip,
  jointsFor,
  labelFor,
  labelScale,
  poseFor,
  restingYaw,
  roomBox,
  shortName,
  splitWithGaps,
  toWorld,
  turnTowards,
  wallSegments,
  WORLD_D,
  WORLD_W,
  yawFromDelta,
} from "./station3d";

describe("toWorld (piksele mapy -> metry)", () => {
  it("środek mapy to środek świata, rogi to połowa wymiarów", () => {
    expect(toWorld({ x: VIEW_W / 2, y: VIEW_H / 2 })).toEqual({ x: 0, z: 0 });
    expect(toWorld({ x: 0, y: 0 })).toEqual({ x: -WORLD_W / 2, z: -WORLD_D / 2 });
    expect(toWorld({ x: VIEW_W, y: VIEW_H })).toEqual({ x: WORLD_W / 2, z: WORLD_D / 2 });
  });

  it("góra mapy 2D to północ (ujemne Z), a dół to południe", () => {
    expect(roomBox("habitat").z).toBeLessThan(0);
    expect(roomBox("greenhouse").z).toBeGreaterThan(0);
  });
});

describe("ściany", () => {
  it("splitWithGaps wycina drzwi z odcinka", () => {
    expect(splitWithGaps(0, 10, [{ at: 5, width: 2 }])).toEqual([
      [0, 4],
      [6, 10],
    ]);
    expect(splitWithGaps(0, 10, [])).toEqual([[0, 10]]);
  });

  it("górny rząd ma drzwi na korytarz w ścianie południowej, dokładnie tam, którędy idzie trasa", () => {
    const box = roomBox("canteen");
    const south = wallSegments("canteen").filter((s) => s.along === "x" && s.z > box.z);
    const door = toWorld(doorOutside("canteen")).x;
    expect(south).toHaveLength(2);
    // Żaden kawałek ściany nie zasłania drzwi.
    for (const s of south) expect(Math.abs(s.x - door)).toBeGreaterThan(s.length / 2);
  });

  it("dolny rząd ma drzwi w ścianie północnej, a Star Park nie ma ścian", () => {
    const box = roomBox("hangar");
    expect(wallSegments("hangar").filter((s) => s.along === "x" && s.z < box.z)).toHaveLength(2);
    expect(wallSegments("plaza")).toEqual([]);
  });

  it("tylna (północna) ściana górnego rzędu jest oznaczona do okien w kosmos", () => {
    expect(wallSegments("habitat").some((s) => s.north)).toBe(true);
    expect(wallSegments("hangar").some((s) => s.north)).toBe(false);
  });
});

describe("poseFor", () => {
  const base = { room: "canteen", workRoom: "tower" } as const;

  it("w drodze zawsze idzie", () => {
    expect(poseFor({ ...base, action: "eating" }, true)).toBe("walk");
  });

  it("siada przy stole, leży w łóżku, pracuje w swoim miejscu pracy", () => {
    expect(poseFor({ ...base, action: "eating" }, false)).toBe("sit");
    expect(poseFor({ ...base, room: "habitat", action: "sleeping" }, false)).toBe("lie");
    expect(poseFor({ ...base, room: "tower", action: "working" }, false)).toBe("work");
    expect(poseFor({ ...base, action: "chatting" }, false)).toBe("talk");
  });

  it("bez mebla stoi (np. śpi poza sypialnią albo pracuje nie u siebie)", () => {
    expect(poseFor({ ...base, room: "lounge", action: "sleeping" }, false)).toBe("stand");
    expect(poseFor({ ...base, action: "working" }, false)).toBe("stand");
  });
});

describe("jointsFor", () => {
  it("przy chodzie nogi i ręce idą na przemian", () => {
    const j = jointsFor("walk", Math.PI / 2, false);
    expect(j.lHip).toBeLessThan(0);
    expect(j.rHip).toBeGreaterThan(0);
    expect(Math.sign(j.lShoulder)).toBe(-Math.sign(j.lHip));
  });

  it("ogranicz ruch: chód bez machania kończynami", () => {
    const j = jointsFor("walk", Math.PI / 2, true);
    expect(j.lHip).toBeCloseTo(0);
    expect(j.rShoulder).toBeCloseTo(0);
    expect(j.bob).toBe(0);
  });

  it("siedzący ma uda poziomo i kolana zgięte pod kątem prostym, a leżący jest obrócony na plecy", () => {
    const sit = jointsFor("sit", 0, false);
    expect(sit.lHip).toBeCloseTo(-Math.PI / 2);
    expect(sit.lKnee).toBeCloseTo(Math.PI / 2);
    expect(anchorFor("lie").pitch).toBeCloseTo(-Math.PI / 2);
    expect(anchorFor("sit").y).toBeLessThan(0);
  });
});

describe("obroty", () => {
  it("yawFromDelta: 0 = przodem do +Z, PI/2 = do +X", () => {
    expect(yawFromDelta(0, 1)).toBeCloseTo(0);
    expect(yawFromDelta(1, 0)).toBeCloseTo(Math.PI / 2);
  });

  it("angleDiff wybiera krótszą drogę przez 180°", () => {
    expect(angleDiff(Math.PI * 0.9, -Math.PI * 0.9)).toBeCloseTo(Math.PI * 0.2);
  });

  it("turnTowards i approach zbliżają się do celu i nie przeskakują go", () => {
    const yaw = turnTowards(0, 1, 0.016);
    expect(yaw).toBeGreaterThan(0);
    expect(yaw).toBeLessThan(1);
    expect(approach(0, 10, 10)).toBeCloseTo(10);
  });

  it("restingYaw: przy stole twarzą do blatu, w rozmowie do rozmówcy", () => {
    const seats = canteenSeats();
    expect(seats.every((s) => Math.abs(s.yaw) === Math.PI / 2 || s.yaw === 0)).toBe(true);
    const talker = { id: "kral", action: "chatting", room: "plaza", talk: { with: "sato", tone: "neutral" } } as const;
    expect(restingYaw(talker as unknown as Agent, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(Math.PI / 2);
    expect(restingYaw({ ...talker, talk: null } as unknown as Agent, { x: 0, y: 0 })).toBeNull();
  });
});

describe("etykiety", () => {
  it("shortName bierze nazwisko bez tytułu", () => {
    expect(shortName("Dr. Amara Okafor")).toBe("Okafor");
    expect(shortName("IRIS")).toBe("IRIS");
  });

  it("clip skraca długie zdania na granicy słowa", () => {
    expect(clip("short line")).toBe("short line");
    const long = clip("This is a very long sentence that keeps going and going far beyond the bubble size", 30);
    expect(long.length).toBeLessThanOrEqual(30);
    expect(long.endsWith("…")).toBe(true);
  });

  it("labelFor: ikonka czynności, ton nastroju i dymek", () => {
    const world = createWorld();
    const agent = { ...world.agents[0], action: "eating" as const, mood: 90, hunger: 0, fatigue: 0, speech: "Hello!" };
    const label = labelFor(agent, world);
    expect(label.icon).toBe("eating");
    expect(label.tone).toBe("good");
    expect(label.speech).toBe("Hello!");
    expect(label.isPlayer).toBe(false);
  });
});

describe("labelScale", () => {
  it("maleje z odległością, ale w granicach czytelności", () => {
    expect(labelScale(22)).toBeCloseTo(1);
    expect(labelScale(500)).toBe(0.7);
    expect(labelScale(2)).toBe(1.15);
  });
});
