import { PLOTS } from "@/sim/projects";
import { CREW, getRoom, MAP_TILES_H, MAP_TILES_W } from "@/sim/station";
import type { Agent, AgentId, RoomId } from "@/sim/types";

// Geometria chodzenia (czyste funkcje, bez Reacta): gdzie kto stoi i którędy idzie.
// Symulacja mówi tylko "Kral jest w stołówce i je". Tutaj zamieniamy to na punkt na mapie
// (jego krzesło przy stole) i na trasę przez drzwi i korytarz, żeby nikt nie chodził przez ściany.

/** Rozmiar planu stacji w pikselach (64 x 40 kafelków po 16 px) i grubość ściany rysowanej w 2D. */
export const TILE = 16;
export const VIEW_W = MAP_TILES_W * TILE;
export const VIEW_H = MAP_TILES_H * TILE;
export const WALL = 6;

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
  const organic = CREW.filter((a) => a.organic);
  return organic.findIndex((a) => a.id === id);
}

/** Łóżka w sypialni stoją w dwóch rzędach po 8. */
export const BEDS_PER_ROW = 8;
export const BED_X = (i: number) => 6 + (i % BEDS_PER_ROW) * 29;
export const BED_Y = 14;
export const BED_ROW_Y = (i: number) => BED_Y + Math.floor(i / BEDS_PER_ROW) * 46;

/** Stoliki w stołówce (lewy górny róg blatu). */
export const TABLES = (h: number): Pt[] => [
  { x: 22, y: h - 96 },
  { x: 92, y: h - 96 },
  { x: 162, y: h - 96 },
  { x: 22, y: h - 50 },
  { x: 92, y: h - 50 },
  { x: 162, y: h - 50 },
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

/* ---------- budowy: działki na moduły i miejsca na obiekty ---------- */

/** Prostokąt w pikselach planu (może wychodzić poza pokład: moduły dobudowujemy na zewnątrz). */
export interface RectPx {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Odstęp modułu od krawędzi pokładu (px): tu jest kładka. Krawędź pokładu w 3D wystaje 20 px poza plan. */
export const PLOT_GAP = 40;

/** Działka na moduł: pod pokojem (południe) albo obok niego (zachód / wschód), w pikselach planu. */
export function plotPx(plotId: number): RectPx {
  const plot = PLOTS[plotId];
  const r = roomPx(plot.attachedTo);
  if (plot.side === "south") return { x: r.x + r.w / 2 - 80, y: VIEW_H + PLOT_GAP, w: 160, h: 120 };
  if (plot.side === "west") return { x: -PLOT_GAP - 120, y: r.y + r.h / 2 - 80, w: 120, h: 160 };
  return { x: VIEW_W + PLOT_GAP, y: r.y + r.h / 2 - 80, w: 120, h: 160 };
}

/** Wolne miejsca na obiekty we wnętrzu każdego pokoju (px od lewego górnego rogu podłogi), dobrane tak, żeby nie stały na meblach. */
const SLOTS: Record<RoomId, readonly Pt[]> = {
  habitat: [{ x: 40, y: 118 }, { x: 204, y: 118 }, { x: 130, y: 196 }],
  canteen: [{ x: 40, y: 62 }, { x: 114, y: 62 }, { x: 188, y: 62 }],
  clinic: [{ x: 30, y: 100 }, { x: 166, y: 100 }, { x: 40, y: 190 }],
  tower: [{ x: 36, y: 92 }, { x: 208, y: 92 }, { x: 172, y: 194 }],
  greenhouse: [{ x: 30, y: 160 }, { x: 98, y: 176 }, { x: 166, y: 160 }],
  hangar: [{ x: 30, y: 130 }, { x: 166, y: 130 }, { x: 166, y: 190 }],
  plaza: [{ x: 98, y: 178 }, { x: 46, y: 196 }, { x: 150, y: 196 }],
  lounge: [{ x: 24, y: 100 }, { x: 140, y: 100 }, { x: 24, y: 190 }],
  lifesupport: [{ x: 120, y: 46 }, { x: 24, y: 190 }, { x: 124, y: 190 }],
};

/** Środek miejsca na obiekt w pikselach planu. */
export function slotPx(room: RoomId, slot: number): Pt {
  const r = roomPx(room);
  const p = SLOTS[room][slot] ?? SLOTS[room][0];
  return { x: r.x + WALL + p.x, y: r.y + WALL + p.y };
}

/**
 * Gdzie stoi budowniczy: przy obiekcie (krok obok) albo w pokoju przy ścianie od strony działki z modułem.
 * Zawsze wewnątrz pokoju, bo poza pokładem nie ma po czym chodzić.
 */
export function buildSpot(room: RoomId, plot?: number, slot?: number): Pt {
  const r = roomPx(room);
  const inner = { x0: r.x + WALL + 10, x1: r.x + r.w - WALL - 10, y0: r.y + WALL + 10, y1: r.y + r.h - WALL - 10 };
  const clampX = (x: number) => Math.min(inner.x1, Math.max(inner.x0, x));
  const clampY = (y: number) => Math.min(inner.y1, Math.max(inner.y0, y));
  if (slot !== undefined) {
    const s = slotPx(room, slot);
    return { x: clampX(s.x + 22), y: clampY(s.y + 6) };
  }
  if (plot !== undefined && PLOTS[plot]) {
    const p = plotPx(plot);
    const side = PLOTS[plot].side;
    if (side === "south") return { x: clampX(p.x + p.w / 2), y: inner.y1 - 4 };
    if (side === "west") return { x: inner.x0, y: clampY(p.y + p.h / 2) };
    return { x: inner.x1, y: clampY(p.y + p.h / 2) };
  }
  return { x: (inner.x0 + inner.x1) / 2, y: (inner.y0 + inner.y1) / 2 };
}

/** Punkt, w którym ludzik stoi (albo leży), zależnie od miejsca i czynności. Zawsze ten sam dla tej samej sytuacji. */
export function spotFor(agent: Pick<Agent, "id" | "room" | "action" | "workRoom"> & Partial<Pick<Agent, "task">>): Pt {
  const r = roomPx(agent.room);
  const ox = r.x + WALL;
  const oy = r.y + WALL;
  const w = r.w - 2 * WALL;
  const h = r.h - 2 * WALL;
  const i = indexOf(agent.id);

  if (agent.room === "habitat" && agent.action === "sleeping") {
    const bed = bedIndex(agent.id);
    // Głowa na poduszce, reszta pod kołdrą.
    return { x: ox + BED_X(bed) + 13, y: oy + BED_ROW_Y(bed) + 16 };
  }
  if (agent.room === "canteen" && agent.action === "eating") {
    // 6 stolików po 2 krzesła = 12 miejsc; kolejni siadają po tej samej stronie, ale bliżej blatu (wyżej).
    const table = TABLES(h)[Math.floor(i / 2) % 6];
    const dy = i >= 12 ? 4 : 18;
    return i % 2 === 0 ? { x: ox + table.x - 6, y: oy + table.y + dy } : { x: ox + table.x + 38, y: oy + table.y + dy };
  }
  // Budowa: przy obiekcie albo przy ścianie od strony nowego modułu.
  if (agent.action === "working" && agent.task?.kind === "build" && agent.room === agent.task.room) {
    return buildSpot(agent.room, agent.task.plot, agent.task.slot);
  }
  if (agent.action === "working" && agent.room === agent.workRoom) {
    const p = workstation(agent.id, w, h);
    return { x: ox + p.x, y: oy + p.y };
  }
  // Reszta (rozmowa, przerwa, poranek): stałe miejsce w dolnej części pokoju, każdy ma swoje (dwa rzędy po 9).
  const col = i % 9;
  const row = Math.floor(i / 9);
  return { x: ox + w * (0.1 + 0.1 * col), y: oy + h * (0.62 + 0.2 * row) + (col % 2) * 10 };
}

/**
 * Dokąd ma iść ludzik. Kto jest "w drodze", idzie od razu do drzwi miejsca docelowego
 * (symulacja przesuwa go o jeden pokój na tick, ale na mapie idzie płynnie korytarzem).
 */
export function targetFor(agent: Pick<Agent, "id" | "room" | "action" | "workRoom" | "targetRoom"> & Partial<Pick<Agent, "task">>): Target {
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

/** Na ilu ostatnich pikselach trasy ludzik zwalnia przed celem (zamiast stanąć jak wryty). */
export const BRAKE_PX = 18;
/** Jak szybko prędkość dogania docelową (1/s). 10 = ok. 0,1 s do ~63%, ~0,3 s do ~95%. */
const RESPONSE = 10;

/**
 * Płynny start i hamowanie: zamiast skakać od 0 do pełnej prędkości, prędkość "dogania" cel
 * wykładniczo (niezależnie od liczby klatek na sekundę), a tuż przed metą cel maleje.
 * Daje to efekt ease-in-out bez krzywej czasowej, więc zmiana trasy w połowie drogi niczego nie szarpie:
 * ludzik zachowuje obecną prędkość i tylko skręca.
 */
export function nextSpeed(current: number, cruise: number, remaining: number, dt: number): number {
  // Minimum 30% tempa przy samym celu, żeby ostatni piksel nie trwał w nieskończoność.
  const target = remaining < BRAKE_PX ? cruise * Math.max(0.3, remaining / BRAKE_PX) : cruise;
  return current + (target - current) * (1 - Math.exp(-RESPONSE * dt));
}

/* ---------- "chodzik" dla sceny 3D ---------- */

/** Spokojny krok: tyle pikseli mapy na sekundę (mapa ma 1024 px szerokości, więc przejście przez całe miasteczko to ~12 s). */
export const WALK_PX_PER_S = 70;

/** Stan chodzenia jednego ludzika (poza Reactem, zmienia się 60 razy na sekundę). */
export interface Walker {
  pos: Pt;
  /** Ostatni punkt trasy, do którego doszedł: od niego liczymy nową trasę (żeby nie przenikał przez ściany). */
  at: { room: RoomId; inside: boolean };
  route: Step[];
  /** Cel, do którego prowadzi obecna trasa: nowa trasa tylko wtedy, gdy cel się zmienił. */
  goal: string;
  facing: 1 | -1;
  /** Obecna prędkość (px/s): rośnie i maleje płynnie, patrz nextSpeed. */
  speed: number;
}

/**
 * Nowy stan świata dla jednego ludzika: pierwszy raz stawiamy go od razu na miejscu,
 * a potem liczymy nową trasę tylko wtedy, gdy zmienił się cel. Zwraca (ten sam albo nowy) obiekt Walker.
 */
export function syncWalker(walker: Walker | undefined, agent: Pick<Agent, "id" | "room" | "action" | "workRoom" | "targetRoom"> & Partial<Pick<Agent, "task">>): Walker {
  const target = targetFor(agent);
  const goal = `${target.room}:${target.inside}:${target.spot.x}:${target.spot.y}`;
  if (!walker) return { pos: target.spot, at: target, route: [], goal, facing: 1, speed: 0 };
  if (walker.goal !== goal) {
    walker.route = buildRoute(walker.at, target);
    walker.goal = goal;
  }
  return walker;
}

/**
 * Jedna klatka spaceru: przesuwa ludzika po trasie (mutuje obiekt, bo to stan animacji, nie Reacta).
 * `reduced` = "ogranicz ruch": od razu staje na miejscu. Zwraca true, jeśli ktoś się ruszył.
 */
export function stepWalker(walker: Walker, dt: number, tickMs: number, reduced: boolean): boolean {
  if (walker.route.length === 0) return false;
  // Szybsza symulacja = szybszy krok (x2, x4), żeby nie zostawali w tyle.
  const pace = WALK_PX_PER_S * (4000 / tickMs);
  // Jeśli ktoś ma bardzo daleko (np. po przyspieszeniu), lekko przyspiesza, ale nadal idzie, a nie teleportuje się.
  const remaining = routeLength(walker.pos, walker.route);
  const budget = (pace * tickMs) / 1000;
  const cruise = remaining > budget * 1.5 ? Math.min(pace * 2.5, remaining / ((tickMs / 1000) * 1.2)) : pace;
  // Płynny start i hamowanie przed celem (ease-in-out liczone z prędkości, a nie z czasu).
  walker.speed = nextSpeed(walker.speed, cruise, remaining, dt);
  const before = walker.pos.x;
  const moved = advance(walker.pos, walker.route, reduced ? Infinity : walker.speed * dt);
  walker.pos = moved.pos;
  walker.route = moved.route;
  if (moved.reached) walker.at = { room: moved.reached.room, inside: moved.reached.inside };
  if (Math.abs(walker.pos.x - before) > 0.01) walker.facing = walker.pos.x < before ? -1 : 1;
  // Na miejscu: zerujemy prędkość, żeby następny spacer znów zaczął się łagodnie.
  if (walker.route.length === 0) walker.speed = 0;
  return true;
}
