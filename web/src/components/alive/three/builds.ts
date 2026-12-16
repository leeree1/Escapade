import { PLOTS, progressOf, projectLabel } from "@/sim/projects";
import type { Fallen, ModuleKind, ObjectKind, Project, World } from "@/sim/types";
import { plotPx, PLOT_GAP, slotPx, spotFor } from "../walk";
import type { Prim } from "./furniture";
import { toWorld, units, WORLD_D, WORLD_W } from "./station3d";

// Budowy i pomniki jako dane dla sceny 3D (czyste funkcje, testowane w Vitest).
// Moduł w budowie: płyta, rusztowanie rosnące z postępem i skrzynie. Gotowy: niskie ściany, wyposażenie i nazwa.
// Obiekt w budowie: skrzynia z narzędziami. Pomnik: kamienna tablica ze świeczką (bez żadnych drastycznych scen).

/** Etykieta nad budową albo pomnikiem (rysowana jako HTML nad sceną). */
export interface BuildLabel {
  key: string;
  x: number;
  y: number;
  z: number;
  text: string;
  /** "progress" = w budowie (pasek), "done" = gotowy moduł, "memorial" = pomnik. */
  kind: "progress" | "done" | "memorial";
  progress?: number;
}

const HAZARD = "#f0b44c";
const STEEL = "#8f9aab";
const CRATE = "#a8763e";

function box(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, glow = false): Prim {
  return { shape: "box", x, y: y + sy / 2, z, sx, sy, sz, color, ...(glow ? { glow } : {}) };
}

function round(shape: "cyl" | "cone" | "ico", x: number, y: number, z: number, d: number, h: number, color: string, glow = false): Prim {
  return { shape, x, y: y + h / 2, z, sx: d, sy: h, sz: d, color, ...(glow ? { glow } : {}) };
}

/** Środek i wymiary działki w metrach. */
export function plotBox(plotId: number): { x: number; z: number; w: number; d: number } {
  const p = plotPx(plotId);
  const c = toWorld({ x: p.x + p.w / 2, y: p.y + p.h / 2 });
  return { x: c.x, z: c.z, w: units(p.w), d: units(p.h) };
}

/** Kładka z pokładu do modułu (przez szczelinę PLOT_GAP). */
function bridge(plotId: number): Prim {
  const b = plotBox(plotId);
  const gap = units(PLOT_GAP) + 0.4;
  const side = PLOTS[plotId].side;
  if (side === "south") return box(b.x, -0.12, WORLD_D / 2 + gap / 2, 2, 0.14, gap, "#6b7385");
  if (side === "west") return box(-WORLD_W / 2 - gap / 2, -0.12, b.z, gap, 0.14, 2, "#6b7385");
  return box(WORLD_W / 2 + gap / 2, -0.12, b.z, gap, 0.14, 2, "#6b7385");
}

/** Wyposażenie gotowego modułu (współrzędne względem środka działki). */
function moduleProps(kind: ModuleKind, x: number, z: number, w: number, d: number): Prim[] {
  switch (kind) {
    case "observatory":
      return [round("ico", x, 0, z, Math.min(w, d) * 0.7, 1.8, "#cfd8e6"), round("cyl", x + 1.2, 1.2, z - 0.5, 0.5, 1.6, "#2b3a5c"), round("ico", x + 1.2, 2.7, z - 0.5, 0.35, 0.3, "#7fd8ff", true)];
    case "gym":
      return [
        box(x - 1.8, 0, z - 1, 1.6, 0.4, 0.8, "#2b2f3a"),
        box(x + 1.4, 0, z - 1, 1.6, 0.4, 0.8, "#2b2f3a"),
        box(x - 0.6, 0, z + 1.2, 2.4, 0.15, 0.3, STEEL),
        round("cyl", x - 1.8, 0, z + 1.2, 0.5, 0.5, "#e04b4b"),
        round("cyl", x + 0.6, 0, z + 1.2, 0.5, 0.5, "#e04b4b"),
      ];
    case "library": {
      const books = ["#e04b4b", "#3d7fd9", "#f2c230", "#4fae4a", "#b08cff"];
      return [-2, 0, 2].flatMap((dx, i) => [box(x + dx, 0, z - d / 2 + 0.6, 1.6, 1.8, 0.5, "#7a4b2c"), box(x + dx, 0.9, z - d / 2 + 0.88, 1.4, 0.3, 0.06, books[i % books.length])]).concat([box(x, 0, z + 0.8, 2, 0.75, 1.1, "#b97a3e")]);
    }
    case "workshop":
      return [box(x - 1, 0, z, 3, 0.9, 1.2, "#7a5a44"), box(x + 2, 0, z - 1, 0.8, 1.4, 0.8, "#4f8fe0"), round("cyl", x + 2, 1.4, z - 1, 0.2, 0.9, STEEL), round("ico", x - 1.6, 0.9, z, 0.4, 0.3, "#ff7a3d", true)];
    case "arcade":
      return [-2, -0.7, 0.6, 1.9].flatMap((dx, i) => [box(x + dx, 0, z - 1, 0.9, 1.7, 0.8, ["#6b3fa0", "#d94b6a", "#3d7fd9", "#3f8f4f"][i]), box(x + dx, 1.05, z - 0.58, 0.7, 0.45, 0.04, "#7fd8ff", true)]);
    case "garden":
      return [round("cyl", x, 0, z, Math.min(w, d) * 0.85, 0.08, "#4f9a4a"), round("cyl", x - 1.5, 0, z - 0.8, 0.2, 0.9, "#7a4b2c"), round("ico", x - 1.5, 0.7, z - 0.8, 1.6, 1.4, "#3f9a45"), round("cyl", x + 1.4, 0.05, z + 0.6, 1.6, 0.06, "#3d8fd1"), round("ico", x + 1.6, 0, z - 1.2, 0.7, 0.6, "#ff7ad9")];
  }
}

/** Moduł: w budowie albo gotowy. */
function modulePrims(p: Extract<Project, { type: "module" }>): Prim[] {
  const b = plotBox(p.plot);
  const done = p.doneAt !== null;
  const out: Prim[] = [bridge(p.plot), box(b.x, -0.5, b.z, b.w, 0.5, b.d, "#454e5e")];
  if (!done) {
    // Rusztowanie rośnie razem z postępem: słupki w rogach, poprzeczki i stos skrzyń.
    const t = p.work / p.needed;
    const h = 0.4 + 2.2 * t;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.push(round("cyl", b.x + (dx * b.w) / 2.2, 0, b.z + (dz * b.d) / 2.2, 0.14, h, HAZARD));
    out.push(box(b.x, h - 0.08, b.z - b.d / 2.2, b.w * 0.9, 0.08, 0.1, STEEL), box(b.x, h - 0.08, b.z + b.d / 2.2, b.w * 0.9, 0.08, 0.1, STEEL));
    out.push(box(b.x, 0, b.z, b.w * t * 0.9, 0.06, b.d * 0.9, "#c9ced8"));
    out.push(box(b.x + b.w / 4, 0, b.z + b.d / 5, 0.7, 0.7, 0.7, CRATE), box(b.x + b.w / 4 + 0.8, 0, b.z + b.d / 5, 0.6, 0.6, 0.6, CRATE));
    return out;
  }
  // Gotowy: podłoga, niskie ściany z trzech stron (od strony pokładu jest wejście z kładki), świecąca listwa i wyposażenie.
  out.push(box(b.x, 0, b.z, b.w, 0.05, b.d, "#c9ced8"));
  const side = PLOTS[p.plot].side;
  const wall = (x: number, z: number, sx: number, sz: number) => out.push(box(x, 0, z, sx, 1.1, sz, "#5b6576"));
  if (side === "south") {
    wall(b.x, b.z + b.d / 2, b.w, 0.3);
    wall(b.x - b.w / 2, b.z, 0.3, b.d);
    wall(b.x + b.w / 2, b.z, 0.3, b.d);
  } else {
    wall(side === "west" ? b.x - b.w / 2 : b.x + b.w / 2, b.z, 0.3, b.d);
    wall(b.x, b.z - b.d / 2, b.w, 0.3);
    wall(b.x, b.z + b.d / 2, b.w, 0.3);
  }
  out.push(box(b.x, -0.14, b.z, b.w + 0.3, 0.06, b.d + 0.3, HAZARD, true));
  out.push(...moduleProps(p.kind, b.x, b.z, b.w, b.d));
  return out;
}

/** Wygląd obiektu stojącego w punkcie (x, z). */
export function objectShape(kind: ObjectKind, x: number, z: number): Prim[] {
  switch (kind) {
    case "statue":
      return [box(x, 0, z, 0.8, 0.5, 0.8, "#9aa0ad"), round("cyl", x, 0.5, z, 0.35, 0.8, "#d8dde6"), round("ico", x, 1.3, z, 0.4, 0.4, "#d8dde6")];
    case "bench":
      return [box(x, 0.4, z, 1.6, 0.1, 0.5, "#9a6a44"), box(x - 0.7, 0, z, 0.1, 0.4, 0.4, "#5a3a24"), box(x + 0.7, 0, z, 0.1, 0.4, 0.4, "#5a3a24")];
    case "plant":
      return [round("cyl", x, 0, z, 0.5, 0.5, "#b0613a"), round("ico", x, 0.4, z, 1.1, 1.2, "#3f9a45")];
    case "lamp":
      return [round("cyl", x, 0, z, 0.12, 2, "#3d4552"), round("ico", x, 2, z, 0.4, 0.35, "#ffe2a0", true)];
    case "telescope":
      return [round("cyl", x, 0, z, 0.4, 0.9, "#3d4552"), { shape: "cyl", x, y: 1.25, z, sx: 0.3, sy: 1.1, sz: 0.3, color: "#e6e9f2", rotY: 0.6 }, round("ico", x, 1.7, z, 0.2, 0.15, "#7fd8ff", true)];
    case "robot":
      return [box(x, 0, z, 0.5, 0.7, 0.4, "#c9ced8"), box(x, 0.7, z, 0.4, 0.35, 0.35, "#e6e9f2"), box(x, 0.82, z + 0.18, 0.28, 0.08, 0.02, "#7dff8a", true)];
    case "fountain":
      return [round("cyl", x, 0, z, 1.4, 0.35, "#9aa0ad"), round("cyl", x, 0.35, z, 1.1, 0.04, "#3d8fd1", true), round("cyl", x, 0.35, z, 0.2, 0.7, "#d8dde6")];
    case "jukebox":
      return [box(x, 0, z, 0.8, 1.3, 0.5, "#6b3fa0"), box(x, 0.5, z + 0.26, 0.6, 0.5, 0.02, "#ff7ad9", true)];
  }
}

function objectPrims(p: Extract<Project, { type: "object" }>): Prim[] {
  const c = toWorld(slotPx(p.room, p.slot));
  if (p.doneAt !== null) return objectShape(p.kind, c.x, c.z);
  // W budowie: skrzynie z paskiem w kolorze akcentu (z góry czytelniejsze niż półprzezroczysty zarys).
  return [box(c.x, 0, c.z, 0.7, 0.55, 0.7, CRATE), box(c.x, 0.55, c.z, 0.72, 0.06, 0.72, HAZARD), box(c.x + 0.5, 0, c.z + 0.3, 0.4, 0.3, 0.4, CRATE)];
}

/** Gdzie stoi pomnik: w pokoju, w którym mieszkaniec odszedł, w jego zwykłym miejscu. */
export function memorialAt(f: Fallen): { x: number; z: number } {
  return toWorld(spotFor({ id: f.id, room: f.room, action: "idle", workRoom: f.room }));
}

function memorialPrims(f: Fallen): Prim[] {
  const { x, z } = memorialAt(f);
  return [
    box(x, 0, z, 0.9, 0.12, 0.6, "#6b7385"),
    box(x, 0.12, z - 0.1, 0.6, 0.75, 0.16, "#9aa0ad"),
    box(x, 0.6, z - 0.01, 0.4, 0.05, 0.01, f.look.accent, true),
    round("cyl", x + 0.3, 0.12, z + 0.15, 0.1, 0.18, "#f3f4f8"),
    round("ico", x + 0.3, 0.32, z + 0.15, 0.08, 0.1, "#ffc96b", true),
  ];
}

/** Wszystkie bryły budów i pomników. */
export function buildPrims(world: Pick<World, "projects" | "fallen">): Prim[] {
  const projects = world.projects ?? [];
  return [
    ...projects.flatMap((p) => (p.type === "module" ? modulePrims(p) : objectPrims(p))),
    ...(world.fallen ?? []).flatMap(memorialPrims),
  ];
}

/** Etykiety: postęp budów, nazwy gotowych modułów i pomniki. Gotowe obiekty nie mają etykiet (byłby tłok). */
export function buildLabels(world: Pick<World, "projects" | "fallen">): BuildLabel[] {
  const out: BuildLabel[] = [];
  for (const p of world.projects ?? []) {
    const at = p.type === "module" ? plotBox(p.plot) : toWorld(slotPx(p.room, p.slot));
    if (p.doneAt === null) out.push({ key: `p${p.id}`, x: at.x, y: p.type === "module" ? 3 : 1.4, z: at.z, text: `${projectLabel(p)} ${progressOf(p)}%`, kind: "progress", progress: progressOf(p) });
    else if (p.type === "module") out.push({ key: `p${p.id}`, x: at.x, y: 2.4, z: at.z, text: p.name, kind: "done" });
  }
  for (const f of world.fallen ?? []) {
    const at = memorialAt(f);
    out.push({ key: `f${f.id}`, x: at.x, y: 1.3, z: at.z, text: `In memory of ${f.name.split(" ").at(-1)}`, kind: "memorial" });
  }
  return out;
}
