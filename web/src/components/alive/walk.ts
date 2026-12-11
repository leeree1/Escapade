import { CREW, getRoom } from "@/sim/station";
import type { Agent, AgentId, RoomId } from "@/sim/types";
import { VIEW_H, VIEW_W, WALL } from "./TownArt";

// Geometria chodzenia (czyste funkcje, bez Reacta): gdzie kto stoi i którędy idzie.
// Symulacja mówi tylko "Kral jest w stołówce i je". Tutaj zamieniamy to na punkt na mapie
// (jego krzesło przy stole) i na trasę przez drzwi i korytarz, żeby nikt nie chodził przez ściany.

export interface Pt {
  x: number;
  y: number;
}

/** Punkt trasy: wiemy też, czy leży w pokoju, czy na korytarzu (po tym liczymy kolejną trasę). */
export interface Step extends Pt {
  room: RoomId;
  inside: boolean;
}

/** Gdzie ma być ludzik: w którym miejscu, w środku czy na korytarzu przed drzwiami, i w którym punkcie. */
export interface Target {
  room: RoomId;
  inside: boolean;
  spot: Pt;
}

const TOP_ROW: RoomId[] = ["habitat", "canteen", "clinic", "tower"];
/** Linie korytarza (y w px mapy): górna przy drzwiach górnego rzędu, dolna przy dolnym rzędzie. */
const TOP_LANE = 300;
const BOTTOM_LANE = 338;

export function roomPx(id: RoomId) {
  const room = getRoom(id);
  return {
    x: (room.x / 100) * VIEW_W,
    y: (room.y / 100) * VIEW_H,
    w: (room.w / 100) * VIEW_W,
    h: (room.h / 100) * VIEW_H,
  };
}

/** Punkt tuż za drzwiami, w środku pokoju. */
export function doorInside(id: RoomId): Pt {
  const r = roomPx(id);
  return TOP_ROW.includes(id) ? { x: r.x + r.w / 2, y: r.y + r.h - WALL - 6 } : { x: r.x + r.w / 2, y: r.y + WALL + 20 };
}

/** Punkt na korytarzu przed drzwiami. */
export function doorOutside(id: RoomId): Pt {
  const r = roomPx(id);
  return { x: r.x + r.w / 2, y: TOP_ROW.includes(id) ? TOP_LANE : BOTTOM_LANE };
}

/** Numer mieszkańca (stała kolejność), z którego liczymy jego łóżko, krzesło i miejsce w pokoju. */
function indexOf(id: AgentId): number {
  return CREW.findIndex((a) => a.id === id);
}

/** Numer łóżka: tylko ludzie (IRIS nie śpi). */
function bedIndex(id: AgentId): number {
  return CREW.filter((a) => a.organic).findIndex((a) => a.id === id);
}

/** Łóżka w sypialni (współrzędne wnętrza pokoju), takie same jak w TownArt. */
export const BED_X = (i: number) => 6 + i * 33;
export const BED_Y = 14;

/** Stoliki w stołówce (lewy górny róg blatu), takie same jak w TownArt. */
export const TABLES = (h: number): Pt[] => [
  { x: 32, y: h - 96 },
  { x: 112, y: h - 96 },
  { x: 32, y: h - 50 },
  { x: 112, y: h - 50 },
];

/** Stanowisko pracy każdego mieszkańca (współrzędne wnętrza jego pokoju pracy). */
function workstation(id: AgentId, w: number, h: number): Pt {
  switch (id) {
    case "okafor":
      return { x: 32, y: 62 };
    case "iris":
      return { x: w / 2 + 56, y: h - 56 };
    case "kral":
      return { x: w / 2 - 32, y: h - 22 };
    case "sato":
      return { x: w / 2, y: h - 34 };
    case "mendez":
      return { x: 60, y: 52 };
    case "brooks":
      return { x: w / 2 - 66, y: 104 };
    case "tanaka":
      return { x: 26, y: 44 };
    case "haddad":
      return { x: w - 50, y: 44 };
  }
}

/** Punkt, w którym ludzik stoi (albo leży), zależnie od miejsca i czynności. Zawsze ten sam dla tej samej sytuacji. */
export function spotFor(agent: Pick<Agent, "id" | "room" | "action" | "workRoom">): Pt {
  const r = roomPx(agent.room);
  const ox = r.x + WALL;
  const oy = r.y + WALL;
  const w = r.w - 2 * WALL;
  const h = r.h - 2 * WALL;
  const i = indexOf(agent.id);

  if (agent.room === "habitat" && agent.action === "sleeping") {
    const bed = bedIndex(agent.id);
    // Głowa na poduszce, reszta pod kołdrą (TownMap pokazuje tylko głowę).
    return { x: ox + BED_X(bed) + 13, y: oy + BED_Y + 16 };
  }
  if (agent.room === "canteen" && agent.action === "eating") {
    const table = TABLES(h)[Math.floor(i / 2) % 4];
    return i % 2 === 0 ? { x: ox + table.x - 6, y: oy + table.y + 18 } : { x: ox + table.x + 38, y: oy + table.y + 18 };
  }
  if (agent.action === "working" && agent.room === agent.workRoom) {
    const p = workstation(agent.id, w, h);
    return { x: ox + p.x, y: oy + p.y };
  }
  // Reszta (rozmowa, przerwa, poranek): stałe miejsce w dolnej części pokoju, każdy ma swoje.
  return { x: ox + w * (0.14 + 0.1 * i), y: oy + h * 0.74 + (i % 2) * 16 };
}

/**
 * Dokąd ma iść ludzik. Kto jest "w drodze", idzie od razu do drzwi miejsca docelowego
 * (symulacja przesuwa go o jeden pokój na tick, ale na mapie idzie płynnie korytarzem).
 */
export function targetFor(agent: Pick<Agent, "id" | "room" | "action" | "workRoom" | "targetRoom">): Target {
  if (agent.action === "walking") {
    return { room: agent.targetRoom, inside: false, spot: doorOutside(agent.targetRoom) };
  }
  return { room: agent.room, inside: true, spot: spotFor(agent) };
}

/**
 * Trasa z obecnego miejsca do celu: wyjście przez drzwi, korytarz, wejście drzwiami do celu.
 * Ten sam pokój = prosto do punktu (w środku nie ma ścian).
 */
export function buildRoute(from: { room: RoomId; inside: boolean }, to: Target): Step[] {
  const goal: Step = { ...to.spot, room: to.room, inside: to.inside };
  if (from.room === to.room && from.inside === to.inside) return [goal];
  const route: Step[] = [];
  if (from.inside) route.push(step(doorInside(from.room), from.room, true), step(doorOutside(from.room), from.room, false));
  if (to.room !== from.room || !from.inside) route.push(step(doorOutside(to.room), to.room, false));
  if (to.inside) route.push(step(doorInside(to.room), to.room, true), goal);
  return dedupe(route);
}

function step(p: Pt, room: RoomId, inside: boolean): Step {
  return { ...p, room, inside };
}

function dedupe<T extends Pt>(points: T[]): T[] {
  return points.filter((p, i) => i === 0 || p.x !== points[i - 1].x || p.y !== points[i - 1].y);
}

/** Długość trasy w px (od punktu startowego). */
export function routeLength(start: Pt, route: Pt[]): number {
  let length = 0;
  let prev = start;
  for (const p of route) {
    length += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return length;
}

/**
 * Przesuwa punkt po trasie o `distance` px. Zwraca nową pozycję i to, co zostało z trasy.
 * Czysta funkcja: łatwo ją przetestować bez przeglądarki.
 */
export function advance<T extends Pt>(start: Pt, route: T[], distance: number): { pos: Pt; route: T[]; reached: T | null } {
  let pos = start;
  let left = distance;
  let reached: T | null = null;
  const rest = [...route];
  while (rest.length > 0 && left > 0) {
    const next = rest[0];
    const d = Math.hypot(next.x - pos.x, next.y - pos.y);
    if (d <= left) {
      pos = next;
      left -= d;
      reached = next;
      rest.shift();
    } else {
      pos = { x: pos.x + ((next.x - pos.x) / d) * left, y: pos.y + ((next.y - pos.y) / d) * left };
      left = 0;
    }
  }
  return { pos: { x: pos.x, y: pos.y }, route: rest, reached };
}
