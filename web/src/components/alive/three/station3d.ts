import { feelingOf, type Feeling } from "@/sim/mood";
import { CREW, DOORS, ROOMS } from "@/sim/station";
import type { Action, Agent, AgentId, RoomId, World } from "@/sim/types";
import { ACTION_ICON, FEELING_LABEL } from "../labels";
import type { PixelIconName } from "../PixelIcon";
import { VIEW_H, VIEW_W, WALL } from "../TownArt";
import { roomPx, spotFor, type Pt } from "../walk";

// Czyste funkcje sceny 3D (bez three.js i Reacta), więc łatwo je przetestować w Vitest.
// Symulacja i mapa 2D liczą wszystko w pikselach mapy (1024 x 640). Scena 3D używa "metrów":
// oś X = szerokość mapy, oś Z = wysokość mapy (w głąb ekranu), oś Y = do góry.

/** Ile pikseli mapy 2D to 1 jednostka (metr) w 3D. 20 px = 1 m, więc mapa ma ok. 51 x 32 m. */
export const PX_PER_UNIT = 20;

/** Rozmiar całej stacji w metrach. */
export const WORLD_W = VIEW_W / PX_PER_UNIT;
export const WORLD_D = VIEW_H / PX_PER_UNIT;

/** Punkt świata 3D na podłodze (y = 0 to pokład). */
export interface Vec2 {
  x: number;
  z: number;
}

/** Piksele mapy -> metry. Środek mapy ląduje w (0, 0), żeby kamera obracała się wokół środka stacji. */
export function toWorld(p: Pt): Vec2 {
  return { x: (p.x - VIEW_W / 2) / PX_PER_UNIT, z: (p.y - VIEW_H / 2) / PX_PER_UNIT };
}

/** Długość w pikselach mapy -> metry. */
export function units(px: number): number {
  return px / PX_PER_UNIT;
}

/** Prostokąt na podłodze: środek (x, z) i wymiary (w wzdłuż X, d wzdłuż Z), w metrach. */
export interface Box2 {
  x: number;
  z: number;
  w: number;
  d: number;
}

/** Pokój w metrach (zewnętrzny obrys razem ze ścianami). */
export function roomBox(id: RoomId): Box2 {
  const r = roomPx(id);
  const c = toWorld({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  return { x: c.x, z: c.z, w: units(r.w), d: units(r.h) };
}

/** Punkt wewnątrz pokoju podany tak jak w TownArt (piksele liczone od lewego górnego rogu podłogi, za ścianą). */
export function inRoom(id: RoomId, x: number, y: number): Vec2 {
  const r = roomPx(id);
  return toWorld({ x: r.x + WALL + x, y: r.y + WALL + y });
}

/** Wnętrze pokoju w pikselach (to samo w, h, które dostaje Furniture w TownArt). */
export function interiorPx(id: RoomId): { w: number; h: number } {
  const r = roomPx(id);
  return { w: r.w - 2 * WALL, h: r.h - 2 * WALL };
}

const TOP_ROW: readonly RoomId[] = ["habitat", "canteen", "clinic", "tower"];
/** Szerokość drzwi: 2 kafle mapy (32 px), jak w TownArt. */
export const DOOR_W = units(32);

/** Odcinek ściany: środek, długość i kierunek ("x" = wzdłuż osi X, "z" = wzdłuż osi Z). */
export interface WallSegment {
  x: number;
  z: number;
  length: number;
  along: "x" | "z";
  /** Ściana północna (z tyłu, przy oknach w kosmos) jest wyższa i ma okna. */
  north: boolean;
}

/** Dzieli odcinek [from, to] na kawałki z przerwami (drzwiami) w podanych miejscach. */
export function splitWithGaps(from: number, to: number, gaps: readonly { at: number; width: number }[]): [number, number][] {
  const sorted = [...gaps].sort((a, b) => a.at - b.at);
  const parts: [number, number][] = [];
  let start = from;
  for (const gap of sorted) {
    const a = Math.max(from, gap.at - gap.width / 2);
    const b = Math.min(to, gap.at + gap.width / 2);
    if (a > start) parts.push([start, a]);
    start = Math.max(start, b);
  }
  if (to > start) parts.push([start, to]);
  return parts.filter(([a, b]) => b - a > 0.05);
}

/**
 * Ściany pokoju z dziurami na drzwi, tak jak w rysunku 2D:
 * - górny rząd ma drzwi w ścianie południowej (na korytarz), dolny rząd w północnej,
 * - sąsiad po prawej, jeśli są połączone (DOORS), dostaje drzwi w ścianie wschodniej.
 * Star Park nie ma ścian (to otwarty skwer).
 */
export function wallSegments(id: RoomId): WallSegment[] {
  if (id === "plaza") return [];
  const b = roomBox(id);
  const left = b.x - b.w / 2;
  const right = b.x + b.w / 2;
  const top = b.z - b.d / 2;
  const bottom = b.z + b.d / 2;
  const top_row = TOP_ROW.includes(id);
  const door = [{ at: b.x, width: DOOR_W }];

  const r = roomPx(id);
  const eastNeighbour = ROOMS.some((o) => DOORS[id].includes(o.id) && Math.abs(roomPx(o.id).x - (r.x + r.w)) < 2);
  // Drzwi boczne w 2D: od połowy wysokości pokoju w dół o 2 kafle.
  const sideDoor = eastNeighbour ? [{ at: toWorld({ x: 0, y: r.y + r.h / 2 + 16 }).z, width: DOOR_W }] : [];

  const segs: WallSegment[] = [];
  const along = (z: number, gaps: typeof door, north: boolean) => {
    for (const [a, c] of splitWithGaps(left, right, gaps)) segs.push({ x: (a + c) / 2, z, length: c - a, along: "x", north });
  };
  const across = (x: number, gaps: typeof door) => {
    for (const [a, c] of splitWithGaps(top, bottom, gaps)) segs.push({ x, z: (a + c) / 2, length: c - a, along: "z", north: false });
  };
  along(top, top_row ? [] : door, top_row);
  along(bottom, top_row ? door : [], false);
  // Ścianę zachodnią rysuje tylko pokój, który nie ma sąsiada po lewej (inaczej dwie ściany nakładałyby się na siebie).
  const westNeighbour = ROOMS.some((o) => o.id !== id && o.id !== "plaza" && Math.abs(roomPx(o.id).x + roomPx(o.id).w - r.x) < 2 && Math.abs(roomPx(o.id).y - r.y) < 2);
  if (!westNeighbour) across(left, []);
  across(right, sideDoor);
  return segs;
}

/* ---------- pozy ludzików ---------- */

export type Pose = "stand" | "walk" | "sit" | "lie" | "work" | "talk";

/**
 * Jaka poza pasuje do tego, co robi mieszkaniec i gdzie jest.
 * `moving` = czy właśnie idzie po trasie (to wie animacja, nie symulacja).
 * Siedzi i leży tylko tam, gdzie stoi mebel (krzesło w stołówce, łóżko w sypialni).
 */
export function poseFor(agent: Pick<Agent, "action" | "room" | "workRoom">, moving: boolean): Pose {
  if (moving) return "walk";
  switch (agent.action) {
    case "sleeping":
      return agent.room === "habitat" ? "lie" : "stand";
    case "eating":
      return agent.room === "canteen" ? "sit" : "stand";
    case "working":
      return agent.room === agent.workRoom ? "work" : "stand";
    case "chatting":
      return "talk";
    default:
      return "stand";
  }
}

/** Kąty stawów w radianach. Dodatni kąt w biodrze/ramieniu = kończyna do tyłu, ujemny = do przodu. */
export interface Joints {
  lShoulder: number;
  rShoulder: number;
  lElbow: number;
  rElbow: number;
  lHip: number;
  rHip: number;
  lKnee: number;
  rKnee: number;
  /** Lekkie podskakiwanie ciała przy kroku (m). */
  bob: number;
}

const REST: Joints = { lShoulder: 0, rShoulder: 0, lElbow: -0.15, rElbow: -0.15, lHip: 0, rHip: 0, lKnee: 0, rKnee: 0, bob: 0 };

/**
 * Docelowe kąty stawów dla pozy. `phase` to faza kroku/gestu (rośnie z czasem).
 * Przy `reduced` (ogranicz ruch) nie ma machania rękami i nogami: tylko statyczna poza.
 * Scena płynnie "dogania" te kąty (patrz approach), więc zmiana pozy nie szarpie.
 */
export function jointsFor(pose: Pose, phase: number, reduced: boolean): Joints {
  const swing = reduced ? 0 : Math.sin(phase);
  switch (pose) {
    case "walk":
      return {
        ...REST,
        lHip: -0.55 * swing,
        rHip: 0.55 * swing,
        // Kolano zgina się tylko do tyłu (dodatni kąt), mocniej na nodze z tyłu.
        lKnee: 0.5 * Math.max(0, swing),
        rKnee: 0.5 * Math.max(0, -swing),
        lShoulder: 0.45 * swing,
        rShoulder: -0.45 * swing,
        lElbow: -0.35,
        rElbow: -0.35,
        bob: reduced ? 0 : Math.abs(Math.cos(phase)) * 0.05,
      };
    case "sit":
      return { ...REST, lHip: -Math.PI / 2, rHip: -Math.PI / 2, lKnee: Math.PI / 2, rKnee: Math.PI / 2, lShoulder: -0.5, rShoulder: -0.5, lElbow: -0.6, rElbow: -0.6 };
    case "lie":
      return { ...REST, lShoulder: 0.1, rShoulder: 0.1, lElbow: -0.1, rElbow: -0.1 };
    case "work":
      // Ręce przed sobą, jak przy konsoli; palce "stukają" (małe drganie łokci).
      return { ...REST, lShoulder: -0.9, rShoulder: -0.9, lElbow: -0.7 + 0.12 * swing, rElbow: -0.7 - 0.12 * swing };
    case "talk":
      // Jedna ręka gestykuluje.
      return { ...REST, rShoulder: -0.7 - 0.25 * swing, rElbow: -0.9, lShoulder: 0.05 };
    default:
      return REST;
  }
}

/** Jak szybko rośnie faza ruchu dla pozy (rad/s). Krok zależy od prędkości chodu, gest jest wolniejszy. */
export function phaseRate(pose: Pose, speedPxPerS: number): number {
  if (pose === "walk") return 4 + speedPxPerS * 0.06;
  if (pose === "work") return 9;
  if (pose === "talk") return 3;
  return 0;
}

/** Położenie ciała względem miejsca, w którym "stoi" ludzik: wysokość, przesunięcie, przechylenie i gdzie wisi etykieta. */
export interface Anchor {
  /** Uniesienie ciała (m): krzesło, łóżko. */
  y: number;
  /** Przesunięcie wzdłuż Z (m): przy leżeniu nogi idą w stronę stóp łóżka. */
  z: number;
  /** Obrót całego ciała wokół osi X: -90° = leży na plecach, głową na północ (do poduszki). */
  pitch: number;
  /** Gdzie wisi etykieta z imieniem (nad głową). */
  labelY: number;
  labelZ: number;
}

export function anchorFor(pose: Pose): Anchor {
  switch (pose) {
    case "sit":
      // Biodro stojącego jest na 0,95 m, krzesło ma 0,48 m: ciało opada o 0,47 m.
      return { y: -0.47, z: 0, pitch: 0, labelY: 1.95, labelZ: 0 };
    case "lie":
      // Głowa leżącego trafia ok. 0,45 m przed punkt z walk.ts (bliżej poduszki), nogi w stronę stóp łóżka.
      return { y: 0.68, z: 1.15, pitch: -Math.PI / 2, labelY: 1.15, labelZ: -0.45 };
    default:
      return { y: 0, z: 0, pitch: 0, labelY: 2.35, labelZ: 0 };
  }
}

/* ---------- obrót (kierunek patrzenia) ---------- */

/** Kąt obrotu wokół osi Y dla ruchu o (dx, dz). 0 = przodem do +Z (do kamery), PI/2 = do +X. */
export function yawFromDelta(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

/** Najkrótsza różnica kątów w przedziale (-PI, PI]. */
export function angleDiff(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Płynny obrót: kąt "dogania" cel wykładniczo, zawsze krótszą drogą (z 170° do -170° obraca się o 20°, a nie o 340°).
 * Niezależne od liczby klatek na sekundę.
 */
export function turnTowards(current: number, target: number, dt: number, rate = 10): number {
  return current + angleDiff(current, target) * (1 - Math.exp(-rate * dt));
}

/** To samo "doganianie" dla zwykłej liczby (kąty stawów, wysokość ciała, pozycja kamery). */
export function approach(current: number, target: number, dt: number, rate = 10): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

/**
 * Kierunek, w którym patrzy ktoś, kto już doszedł na miejsce, albo null (zostaje, jak szedł).
 * - przy stole: twarzą do blatu (krzesło z lewej patrzy w prawo i odwrotnie),
 * - w łóżku: obrót nie ma znaczenia, ustawiamy 0 (głowa przy poduszce),
 * - w rozmowie: twarzą do rozmówcy.
 */
export function restingYaw(agent: Pick<Agent, "id" | "action" | "room" | "talk">, at: Pt, partnerAt?: Pt): number | null {
  if (agent.action === "sleeping" && agent.room === "habitat") return 0;
  if (agent.action === "eating" && agent.room === "canteen") {
    if (agent.id === "player") return 0;
    const i = CREW.findIndex((c) => c.id === agent.id);
    return i % 2 === 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  if (agent.talk && partnerAt) {
    const dx = partnerAt.x - at.x;
    const dz = partnerAt.y - at.y;
    if (Math.hypot(dx, dz) > 1) return yawFromDelta(dx, dz);
  }
  return null;
}

/* ---------- etykiety nad głowami ---------- */

/** Kolor obwódki plakietki nad głową = nastrój (zielony dobrze, bursztyn uwaga, czerwony źle). */
export type Tone = "good" | "calm" | "warn" | "bad" | "festive";

export const FEELING_TONE: Record<Feeling, Tone> = {
  cheerful: "good",
  calm: "calm",
  festive: "festive",
  tired: "warn",
  hungry: "warn",
  grumpy: "bad",
  scared: "bad",
};

export const TONE_COLOR: Record<Tone, string> = {
  good: "#7fcf8c",
  calm: "#8e98aa",
  warn: "#f0b44c",
  bad: "#ef7565",
  festive: "#ffc96b",
};

export interface Label {
  name: string;
  /** Mały dopisek pod imieniem, np. "Engineer" albo "You". */
  tag: string;
  icon: PixelIconName;
  tone: Tone;
  /** Słowo o nastroju (do czytnika ekranu i podpowiedzi). */
  mood: string;
  speech: string | null;
  isPlayer: boolean;
}

/**
 * Skala etykiety nad głową zależnie od odległości kamery (m): 1 przy ~22 m, nie mniej niż 0,7 i nie więcej niż 1,15.
 * Stały rozmiar w pikselach zasłaniałby scenę z bliska, a czysta perspektywa robiłaby z daleka nieczytelne kropki.
 */
export function labelScale(distance: number): number {
  return Math.min(1.15, Math.max(0.7, 22 / Math.max(distance, 1)));
}

/** Skraca długą wypowiedź do dymka (całość jest w panelu umysłu i w Live feed). */
export function clip(text: string, max = 64): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, "")}…`;
}

/** Krótkie imię na plakietkę: "Dr. Amara Okafor" -> "Okafor", "Captain Kral" -> "Kral", "IRIS" -> "IRIS". */
export function shortName(name: string): string {
  const parts = name.split(" ").filter((p) => !["Dr.", "Captain"].includes(p));
  return parts[parts.length - 1] ?? name;
}

/** Wszystko, co pokazujemy nad głową mieszkańca w 3D. */
export function labelFor(agent: Agent, world: Pick<World, "event" | "tick">): Label {
  const isPlayer = agent.id === "player";
  const feeling = feelingOf(agent, world.event, world.tick);
  return {
    name: isPlayer ? agent.name : shortName(agent.name),
    tag: isPlayer ? "You" : agent.role,
    icon: ACTION_ICON[agent.action as Action],
    tone: FEELING_TONE[feeling],
    mood: FEELING_LABEL[feeling],
    speech: agent.speech ? clip(agent.speech) : null,
    isPlayer,
  };
}

/* ---------- meble wspólne z logiką chodzenia ---------- */

/**
 * Miejsca przy stołach w stołówce: dokładnie tam, gdzie walk.ts sadza jedzących (krzesła stoją pod ludźmi).
 * Liczone z tej samej funkcji spotFor, więc 2D i 3D nigdy się nie rozjadą.
 */
export function canteenSeats(): { at: Vec2; yaw: number }[] {
  const ids: AgentId[] = [...CREW.filter((c) => c.organic).map((c) => c.id), "player"];
  return ids.map((id) => {
    const spot = spotFor({ id, room: "canteen", action: "eating", workRoom: "canteen" });
    const yaw = restingYaw({ id, action: "eating", room: "canteen", talk: null }, spot) ?? 0;
    return { at: toWorld(spot), yaw };
  });
}
