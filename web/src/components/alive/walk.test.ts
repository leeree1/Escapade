import { describe, expect, it } from "vitest";
import { CREW } from "@/sim/station";
import { advance, buildRoute, doorInside, doorOutside, routeLength, spotFor, targetFor } from "./walk";

describe("walk: trasy przez drzwi", () => {
  it("z pokoju do pokoju idzie przez oba wejścia i korytarz, nigdy na skróty przez ścianę", () => {
    const route = buildRoute({ room: "habitat", inside: true }, targetFor({ id: "kral", room: "canteen", action: "eating", workRoom: "lifesupport", targetRoom: "canteen" }));
    expect(route.slice(0, 4)).toEqual([
      { ...doorInside("habitat"), room: "habitat", inside: true },
      { ...doorOutside("habitat"), room: "habitat", inside: false },
      { ...doorOutside("canteen"), room: "canteen", inside: false },
      { ...doorInside("canteen"), room: "canteen", inside: true },
    ]);
    expect(route).toHaveLength(5);
  });

  it("w tym samym pokoju idzie prosto do celu", () => {
    const target = targetFor({ id: "sato", room: "clinic", action: "working", workRoom: "clinic", targetRoom: "clinic" });
    expect(buildRoute({ room: "clinic", inside: true }, target)).toEqual([{ ...target.spot, room: "clinic", inside: true }]);
  });

  it("kto jest w drodze, idzie od razu do drzwi miejsca docelowego", () => {
    const target = targetFor({ id: "kral", room: "habitat", action: "walking", workRoom: "lifesupport", targetRoom: "lifesupport" });
    expect(target).toEqual({ room: "lifesupport", inside: false, spot: doorOutside("lifesupport") });
  });
});

describe("walk: stałe miejsca", () => {
  it("każdy człowiek śpi we własnym łóżku", () => {
    const beds = CREW.filter((a) => a.organic).map((a) => spotFor({ id: a.id, room: "habitat", action: "sleeping", workRoom: a.workRoom }));
    expect(new Set(beds.map((b) => `${b.x}:${b.y}`)).size).toBe(beds.length);
  });

  it("każdy ma swoje krzesło w stołówce", () => {
    const seats = CREW.map((a) => spotFor({ id: a.id, room: "canteen", action: "eating", workRoom: a.workRoom }));
    expect(new Set(seats.map((b) => `${b.x}:${b.y}`)).size).toBe(seats.length);
  });
});

describe("walk: advance", () => {
  it("przesuwa po trasie o zadany dystans i zapamiętuje ostatni osiągnięty punkt", () => {
    const route = [
      { x: 10, y: 0, room: "habitat" as const, inside: true },
      { x: 10, y: 10, room: "habitat" as const, inside: false },
    ];
    expect(routeLength({ x: 0, y: 0 }, route)).toBe(20);
    const half = advance({ x: 0, y: 0 }, route, 15);
    expect(half.pos).toEqual({ x: 10, y: 5 });
    expect(half.route).toHaveLength(1);
    expect(half.reached?.inside).toBe(true);
    const done = advance(half.pos, half.route, 100);
    expect(done.pos).toEqual({ x: 10, y: 10 });
    expect(done.route).toHaveLength(0);
  });
});
