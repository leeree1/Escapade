import { CREW, ROOMS } from "@/sim/station";
import type { RoomId } from "@/sim/types";
import { BED_ROW_Y, BED_X, TABLES } from "../walk";
import { canteenSeats, inRoom, interiorPx, roomBox, units, wallSegments } from "./station3d";

// Wszystkie nieruchome bryły stacji (ściany i meble) jako zwykłe dane: lista prostopadłościanów, walców i stożków.
// Scena rysuje je kilkoma InstancedMesh (jedno wywołanie rysowania na kształt), a nie setkami osobnych siatek.
// Współrzędne mebli są te same co w rysunku 2D (TownArt), więc łóżka i stoły stoją tam, gdzie chodzą ludziki.

export type Shape = "box" | "cyl" | "cone" | "ico";

export interface Prim {
  shape: Shape;
  /** Środek bryły w metrach. */
  x: number;
  y: number;
  z: number;
  /** Wymiary: szerokość (X), wysokość (Y), głębokość (Z). Dla walca/stożka: średnica, wysokość, średnica. */
  sx: number;
  sy: number;
  sz: number;
  color: string;
  /** Świeci (ekrany, lampki, okna): rysowane bez cieniowania, więc wyglądają jak źródło światła. */
  glow?: boolean;
  rotY?: number;
}

/** Wysokość ścian: niskie (jak w "domku dla lalek"), żeby z góry było widać wnętrza. Północne są wyższe, z oknami. */
export const WALL_H = 1.1;
export const NORTH_WALL_H = 2.6;
export const WALL_T = 0.3;

const HULL = "#5b6576";
const HULL_DARK = "#3d4552";
const WINDOW = "#7fd8ff";

/**
 * Prostopadłościan podany w pikselach wnętrza pokoju (jak w TownArt): lewy górny róg (px, py), rozmiar (pw x ph),
 * plus wysokość w metrach i wysokość podstawy.
 */
function block(room: RoomId, px: number, py: number, pw: number, ph: number, height: number, color: string, base = 0, glow = false): Prim {
  const c = inRoom(room, px + pw / 2, py + ph / 2);
  return { shape: "box", x: c.x, y: base + height / 2, z: c.z, sx: units(pw), sy: height, sz: units(ph), color, glow };
}

function round(shape: Exclude<Shape, "box">, room: RoomId, px: number, py: number, diameterPx: number, height: number, color: string, base = 0, glow = false): Prim {
  const c = inRoom(room, px, py);
  const d = units(diameterPx);
  return { shape, x: c.x, y: base + height / 2, z: c.z, sx: d, sy: height, sz: d, color, glow };
}

/** Ściany wszystkich pokoi + okna w kosmos w ścianach północnych. */
export function walls(): Prim[] {
  const out: Prim[] = [];
  for (const room of ROOMS) {
    for (const s of wallSegments(room.id)) {
      const h = s.north ? NORTH_WALL_H : WALL_H;
      const size = s.along === "x" ? { sx: s.length + WALL_T, sz: WALL_T } : { sx: WALL_T, sz: s.length + WALL_T };
      out.push({ shape: "box", x: s.x, y: h / 2, z: s.z, sy: h, color: s.north ? HULL_DARK : HULL, ...size });
      // Górna listwa ściany w jaśniejszym kolorze: z góry widać obrys pokoju.
      out.push({ shape: "box", x: s.x, y: h + 0.03, z: s.z, sy: 0.06, color: "#8f9aab", ...size });
      if (s.north) {
        // Okna: świecące "szyby" co ok. 2,4 m, widok na gwiazdy jest za ścianą.
        const count = Math.floor(s.length / 2.4);
        for (let i = 0; i < count; i++) {
          const x = s.x - s.length / 2 + (i + 0.5) * (s.length / count);
          out.push({ shape: "box", x, y: 1.6, z: s.z + WALL_T / 2 + 0.01, sx: 1.4, sy: 0.7, sz: 0.04, color: WINDOW, glow: true });
        }
      }
    }
  }
  return out;
}

const BLANKETS = ["#e46a8a", "#4f8fe0", "#f2a33a", "#6cc46a", "#b08cff", "#ff8080", "#38e1ff", "#f2c230"];

function bed(room: RoomId, x: number, y: number, blanket: string): Prim[] {
  // Łóżko z TownArt ma 26 x 40 px: rama, materac, poduszka (u góry = północ) i koc.
  return [
    block(room, x, y, 26, 40, 0.35, "#7a5a44"),
    block(room, x + 2, y + 2, 22, 10, 0.14, "#f4f4f6", 0.35),
    block(room, x + 2, y + 13, 22, 26, 0.12, blanket, 0.35),
  ];
}

/** Taboret pod siedzącym: wysokość 0,48 m, taka sama jak w pozie "sit" (anchorFor). */
function chair(x: number, z: number, color: string): Prim[] {
  return [{ shape: "box", x, y: 0.24, z, sx: 0.42, sy: 0.48, sz: 0.42, color }];
}

function plant(room: RoomId, x: number, y: number): Prim[] {
  return [round("cyl", room, x, y, 14, 0.4, "#b0613a"), round("ico", room, x, y, 22, 0.7, "#4fae4a", 0.35)];
}

function consoleDesk(room: RoomId, x: number, y: number, w = 40): Prim[] {
  return [block(room, x, y, w, 16, 0.85, "#2b3a5c"), block(room, x + 3, y + 1, w - 6, 4, 0.4, "#5ee6ff", 0.85, true)];
}

/** Meble jednego pokoju (współrzędne jak w TownArt.Furniture). */
export function furniture(id: RoomId): Prim[] {
  const { w, h } = interiorPx(id);
  switch (id) {
    case "habitat": {
      const beds = CREW.filter((c) => c.organic).length + 1; // + jedno łóżko zapasowe (dla gościa)
      return [
        ...Array.from({ length: beds }, (_, i) => bed(id, BED_X(i), BED_ROW_Y(i), BLANKETS[i % BLANKETS.length])).flat(),
        block(id, w / 2 - 50, h - 80, 100, 44, 0.03, "#c0392b"),
        block(id, w - 30, h - 40, 24, 30, 1.5, "#7a4b2c"),
        ...plant(id, 16, h - 20),
      ];
    }
    case "canteen": {
      const out: Prim[] = [
        // blat kuchenny z płytą i lodówka
        block(id, 6, 6, w - 44, 22, 0.95, "#a6adbb"),
        block(id, 16, 10, 20, 12, 0.04, "#ff7a3d", 0.95, true),
        block(id, w - 32, 4, 26, 30, 2.0, "#e9ecf2"),
      ];
      for (const t of TABLES(h)) out.push(block(id, t.x, t.y, 32, 22, 0.75, "#b97a3e"));
      const colors = ["#e04b4b", "#f2c230", "#3d7fd9"];
      canteenSeats().forEach((seat, i) => out.push(...chair(seat.at.x, seat.at.z, colors[i % 3])));
      return out;
    }
    case "clinic":
      return [
        block(id, w / 2 - 12, 0, 24, 6, 0.9, "#ffffff", 1.2),
        block(id, w / 2 - 3, 0, 6, 7, 0.6, "#e04b4b", 1.35, true),
        ...bed(id, 10, 16, "#6fd3b1"),
        ...bed(id, 44, 16, "#6fd3b1"),
        block(id, w - 34, 14, 26, 34, 1.8, "#f3f4f8"),
        block(id, w / 2 - 20, h - 64, 40, 18, 0.8, "#d8dde6"),
        ...plant(id, w - 16, h - 20),
      ];
    case "tower":
      return [
        block(id, 12, 0, w - 24, 6, 1.2, "#1c2a48", 0.9),
        block(id, 16, 4, w - 32, 3, 0.9, "#5ee6ff", 1.05, true),
        ...consoleDesk(id, 12, 22),
        ...consoleDesk(id, 62, 22),
        ...consoleDesk(id, 112, 22),
        // stół z hologramem mapy w środku
        round("cyl", id, w / 2, h - 64, 72, 0.8, "#2b3a5c"),
        round("cyl", id, w / 2, h - 64, 56, 0.05, "#5ee6ff", 0.8, true),
        round("ico", id, w / 2, h - 64, 22, 0.45, "#7fd8ff", 1.1, true),
        block(id, 8, h - 44, 24, 30, 1.5, "#7a4b2c"),
        ...plant(id, w - 16, h - 20),
      ];
    case "greenhouse": {
      const out: Prim[] = [];
      for (let row = 0; row < 3; row++) {
        out.push(block(id, 10, 18 + row * 40, w - 20, 20, 0.45, "#7a5233"));
        const n = Math.floor((w - 24) / 18);
        for (let i = 0; i < n; i++) {
          out.push(round("ico", id, 20 + i * 18, 28 + row * 40, 14, 0.5, i % 2 ? "#4fae4a" : "#62c35a", 0.45));
          out.push(round("ico", id, 20 + i * 18, 26 + row * 40, 5, 0.14, ["#ff5a5a", "#ffb03a", "#fff07a"][(i + row) % 3], 0.85));
        }
      }
      // lampy do roślin nad grządkami
      for (let row = 0; row < 3; row++) out.push(block(id, 14, 26 + row * 40, w - 28, 4, 0.05, "#ffe9b0", 2.0, true));
      return out;
    }
    case "hangar": {
      const cx = w / 2;
      return [
        ...Array.from({ length: 8 }, (_, i) => block(id, 6 + i * 24, 12, 12, 5, 0.02, "#f2c230")),
        // mały prom: kadłub, nos, płetwy, okno kokpitu
        block(id, cx - 44, 60, 88, 26, 1.1, "#f3f4f8", 0.25),
        block(id, cx + 44, 64, 14, 18, 0.8, "#f3f4f8", 0.3),
        block(id, cx - 56, 54, 14, 38, 0.5, "#c9ced8", 0.5),
        block(id, cx + 10, 64, 24, 12, 0.3, "#5ee6ff", 1.2, true),
        block(id, cx - 36, 70, 34, 4, 0.3, "#e04b4b", 0.9),
        block(id, 10, h - 34, 26, 16, 0.7, "#e04b4b"),
        block(id, 40, h - 30, 16, 14, 0.5, "#c9a26b"),
      ];
    }
    case "plaza": {
      // Star Park: zieleń pod kopułą, ławki jak na filmie z eksperymentu, drzewka, staw i lampy.
      const out: Prim[] = [round("cyl", id, w / 2, h / 2 - 14, 80, 0.06, "#3d8fd1")];
      const trees = [
        [14, 14],
        [w - 14, 14],
        [14, h - 18],
        [w - 14, h - 18],
        [w / 2, 12],
      ];
      for (const [x, y] of trees) out.push(round("cyl", id, x, y, 6, 0.9, "#7a4b2c"), round("ico", id, x, y, 34, 1.3, "#3f9a45", 0.7));
      const benches = [
        [w / 2 - 70, h / 2 + 30],
        [w / 2 + 30, h / 2 + 30],
        [w / 2 - 70, h / 2 - 60],
        [w / 2 + 30, h / 2 - 60],
      ];
      for (const [x, y] of benches) {
        out.push(block(id, x, y, 40, 12, 0.08, "#9a6a44", 0.4));
        out.push(block(id, x + 2, y + 2, 4, 8, 0.4, "#5a3a24"), block(id, x + 34, y + 2, 4, 8, 0.4, "#5a3a24"));
      }
      for (const [x, y] of [
        [w / 2 - 90, h / 2 - 14],
        [w / 2 + 88, h / 2 - 14],
      ])
        out.push(round("cyl", id, x, y, 4, 2.2, "#3d4552"), round("ico", id, x, y, 10, 0.25, "#ffe2a0", 2.2, true));
      return out;
    }
    case "lounge":
      return [
        // scena z pianinem i mikrofonem
        block(id, 6, 6, w - 12, 34, 0.3, "#4a3570"),
        block(id, 14, 12, 44, 22, 1.0, "#1a1a22", 0.3),
        block(id, 16, 30, 40, 4, 0.04, "#ffffff", 1.0),
        round("cyl", id, w - 40, 26, 3, 1.4, "#9aa0ad", 0.3),
        // kanapa z oparciem i stolik
        block(id, w / 2 - 34, h - 70, 68, 16, 0.45, "#d94b6a"),
        block(id, w / 2 - 34, h - 76, 68, 6, 0.9, "#b83a56"),
        block(id, w / 2 - 16, h - 46, 32, 16, 0.4, "#3b2a55"),
        round("ico", id, w / 2 + 24, 20, 8, 0.3, "#ff7ad9", 2.2, true),
      ];
    case "lifesupport":
      return [
        round("cyl", id, 23, 46, 26, 2.2, "#4f8fe0"),
        round("cyl", id, 57, 46, 26, 2.2, "#4f8fe0"),
        block(id, 36, 30, 8, 4, 0.2, "#6b7385", 1.6),
        block(id, 10, 84, w - 20, 6, 0.3, "#6b7385", 0.6),
        block(id, w / 2 - 18, h - 56, 36, 36, 1.2, "#2b3a5c"),
        block(id, w / 2 - 12, h - 52, 24, 4, 0.5, "#7dff8a", 1.2, true),
      ];
  }
}

/** Wszystkie nieruchome bryły stacji naraz. */
export function stationPrims(): Prim[] {
  return [...walls(), ...ROOMS.flatMap((r) => furniture(r.id))];
}

/** Kolor podłogi każdego pokoju: jednolite, płaskie barwy jak w stylu z filmu. */
export const FLOOR_COLOR: Record<RoomId, string> = {
  habitat: "#8c7b6b",
  canteen: "#c9ced8",
  clinic: "#dfe5ec",
  tower: "#33405a",
  greenhouse: "#6b5038",
  hangar: "#8d8a84",
  plaza: "#4f9a4a",
  lounge: "#5a4580",
  lifesupport: "#7286a3",
};

export { roomBox };
