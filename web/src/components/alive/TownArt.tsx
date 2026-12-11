import { DOORS, MAP_TILES_H, MAP_TILES_W, ROOMS } from "@/sim/station";
import type { Room, RoomId } from "@/sim/types";
import { BED_X, BED_Y, TABLES } from "./walk";

// Tło miasteczka w stylu pixel-art: widok z góry na domy bez dachów, trawę i ścieżki.
// Wszystko to zwykłe prostokąty SVG na siatce kafelków 16 px (shape-rendering="crispEdges" daje ostre "piksele").
// Rysunek jest czystą dekoracją (aria-hidden); klikalne ludziki leżą w warstwie HTML nad nim.

export const TILE = 16;
export const VIEW_W = MAP_TILES_W * TILE;
export const VIEW_H = MAP_TILES_H * TILE;
export const WALL = 6;

/** Pokój w pikselach mapy. */
function px(room: Room) {
  return {
    x: Math.round((room.x / 100) * VIEW_W),
    y: Math.round((room.y / 100) * VIEW_H),
    w: Math.round((room.w / 100) * VIEW_W),
    h: Math.round((room.h / 100) * VIEW_H),
  };
}

const FLOOR: Record<RoomId, string> = {
  habitat: "url(#panel)",
  canteen: "url(#warm)",
  clinic: "url(#mint)",
  tower: "url(#cream)",
  greenhouse: "url(#leafy)",
  hangar: "url(#concrete)",
  plaza: "none",
  lounge: "url(#carpet)",
  lifesupport: "url(#metal)",
};

const TOP_ROW: RoomId[] = ["habitat", "canteen", "clinic", "tower"];

export function TownArt() {
  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} shapeRendering="crispEdges" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <Patterns />
      {/* Otwarty kosmos dookoła stacji */}
      <rect width={VIEW_W} height={VIEW_H} fill="url(#space)" />
      <rect width={VIEW_W} height={VIEW_H} fill="url(#space2)" transform="translate(5 9)" />
      <SpaceDecor />

      {/* Płyta stacji pod modułami i główny korytarz z neonowymi światłami */}
      <rect x={TILE} y={2 * TILE} width={VIEW_W - 2 * TILE} height={36 * TILE} fill="#141b30" stroke="#263a63" strokeWidth="2" />
      <rect x={TILE} y={18 * TILE} width={VIEW_W - 2 * TILE} height={4 * TILE} fill="url(#deck)" />
      <rect x={TILE} y={18 * TILE} width={VIEW_W - 2 * TILE} height="2" fill="#38e1ff" opacity="0.6" />
      <rect x={TILE} y={22 * TILE - 2} width={VIEW_W - 2 * TILE} height="2" fill="#ff5fd9" opacity="0.5" />

      {ROOMS.map((room) => (room.id === "plaza" ? <Park key={room.id} room={room} /> : <Interior key={room.id} room={room} />))}

      {/* Kopuła kolonii: delikatna szklana krawędź dookoła mapy */}
      <rect x="2" y="2" width={VIEW_W - 4} height={VIEW_H - 4} rx="24" fill="none" stroke="#7fe3ff" strokeOpacity="0.55" strokeWidth="3" shapeRendering="auto" />
    </svg>
  );
}

function Patterns() {
  const tile = (id: string, base: string, draw: React.ReactNode) => (
    <pattern id={id} width={TILE} height={TILE} patternUnits="userSpaceOnUse">
      <rect width={TILE} height={TILE} fill={base} />
      {draw}
    </pattern>
  );
  return (
    <defs>
      {tile("space", "#070b1a", <><rect x="3" y="4" width="1" height="1" fill="#e8f1ff" /><rect x="12" y="11" width="1" height="1" fill="#8cefff" opacity="0.7" /><rect x="9" y="1" width="1" height="1" fill="#ffd6f5" opacity="0.6" /></>)}
      {tile("space2", "#070b1a", <><rect x="7" y="9" width="1" height="1" fill="#ffffff" opacity="0.5" /></>)}
      {tile("deck", "#27324f", <><rect width="16" height="1" fill="#33416a" /><rect x="6" y="7" width="4" height="2" fill="#38e1ff" opacity="0.45" /></>)}
      {tile("panel", "#3a3f6b", <><rect width="16" height="1" fill="#4a5085" /><rect width="1" height="16" fill="#4a5085" /><rect x="7" y="7" width="2" height="2" fill="#555c96" /></>)}
      {tile("warm", "#4a3b5e", <><rect y="7" width="16" height="1" fill="#5a4a72" /><rect y="15" width="16" height="1" fill="#5a4a72" /><rect x="5" width="1" height="7" fill="#5a4a72" /><rect x="12" y="8" width="1" height="7" fill="#5a4a72" /></>)}
      {tile("cream", "#2c3a5e", <><rect width="16" height="1" fill="#3a4b78" /><rect width="1" height="16" fill="#3a4b78" /><rect x="7" y="7" width="2" height="2" fill="#38e1ff" opacity="0.25" /></>)}
      {tile("mint", "#24464f", <><rect width="16" height="1" fill="#2f5a64" /><rect width="1" height="16" fill="#2f5a64" /><rect x="7" y="7" width="2" height="2" fill="#5cf2b5" opacity="0.3" /></>)}
      {tile("leafy", "#1f3d34", <><rect width="16" height="1" fill="#2a5044" /><rect width="1" height="16" fill="#2a5044" /></>)}
      {tile("concrete", "#363d4e", <><rect width="16" height="1" fill="#424a5e" /><rect x="6" y="9" width="2" height="1" fill="#4c5569" /></>)}
      {tile("carpet", "#3d2560", <><rect x="3" y="3" width="2" height="2" fill="#5a3a88" /><rect x="11" y="11" width="2" height="2" fill="#ff5fd9" opacity="0.35" /></>)}
      {tile("metal", "#38455e", <><rect width="16" height="1" fill="#4a5875" /><rect width="1" height="16" fill="#4a5875" /><rect x="2" y="2" width="1" height="1" fill="#6b7a99" /><rect x="13" y="13" width="1" height="1" fill="#6b7a99" /></>)}
      {tile("glassfloor", "#16304a", <><rect width="16" height="1" fill="#1f4466" /><rect width="1" height="16" fill="#1f4466" /><rect x="9" y="5" width="1" height="1" fill="#e8f1ff" opacity="0.6" /></>)}
    </defs>
  );
}

/** Dom bez dachu: podłoga, ściany, drzwi i meble. */
function Interior({ room }: { room: Room }) {
  const r = px(room);
  const glass = room.id === "greenhouse";
  const top = TOP_ROW.includes(room.id);
  const doorX = r.x + r.w / 2 - TILE;
  return (
    <g>
      {/* ściany i podłoga */}
      <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={glass ? "#2a6a8f" : "#4a5578"} stroke="#8fdcff" strokeOpacity="0.8" strokeWidth="2" />
      <rect x={r.x + WALL} y={r.y + WALL} width={r.w - 2 * WALL} height={r.h - 2 * WALL} fill={FLOOR[room.id]} />
      {/* górna ściana widoczna "od frontu", jak w grach z widokiem z góry */}
      <rect x={r.x + WALL} y={r.y + WALL} width={r.w - 2 * WALL} height="10" fill={glass ? "#3d8fb8" : "#2b3554"} />
      {/* okna z widokiem na gwiazdy w górnej ścianie */}
      {Array.from({ length: Math.floor((r.w - 2 * WALL) / 48) }, (_, i) => (
        <g key={i}>
          <rect x={r.x + WALL + 16 + i * 48} y={r.y + WALL + 2} width="20" height="6" fill="#070b1a" />
          <rect x={r.x + WALL + 20 + i * 48} y={r.y + WALL + 4} width="1" height="1" fill="#e8f1ff" />
          <rect x={r.x + WALL + 30 + i * 48} y={r.y + WALL + 3} width="1" height="1" fill="#8cefff" />
        </g>
      ))}
      {/* drzwi na ścieżkę + schodki */}
      {top ? (
        <>
          <rect x={doorX} y={r.y + r.h - WALL - 1} width={2 * TILE} height={WALL + 2} fill={FLOOR[room.id]} />
          {[0, 1].map((i) => (
            <rect key={i} x={doorX + 2} y={r.y + r.h + 1 + i * 6} width={2 * TILE - 4} height="4" fill="#38e1ff" opacity="0.7" />
          ))}
        </>
      ) : (
        <rect x={doorX} y={r.y - 1} width={2 * TILE} height={WALL + 2} fill={FLOOR[room.id]} />
      )}
      {/* drzwi do sąsiedniego pokoju po prawej, jeśli są połączone */}
      {ROOMS.filter((o) => DOORS[room.id].includes(o.id) && Math.abs(px(o).x - (r.x + r.w)) < 2).map((o) => (
        <rect key={o.id} x={r.x + r.w - WALL - 1} y={r.y + r.h / 2} width={2 * WALL + 2} height={2 * TILE} fill={FLOOR[room.id]} />
      ))}
      <g transform={`translate(${r.x + WALL} ${r.y + WALL})`}>
        <Furniture id={room.id} w={r.w - 2 * WALL} h={r.h - 2 * WALL} />
      </g>
    </g>
  );
}

/* ---------- małe meble (współrzędne w pikselach wewnątrz pokoju) ---------- */

function Bed({ x, y, blanket }: { x: number; y: number; blanket: string }) {
  return (
    <g>
      <rect x={x} y={y} width="26" height="40" fill="#8a5a3a" />
      <rect x={x + 2} y={y + 2} width="22" height="10" fill="#ffffff" />
      <rect x={x + 2} y={y + 13} width="22" height="25" fill={blanket} />
      <rect x={x + 2} y={y + 13} width="22" height="3" fill="#ffffff" opacity="0.4" />
    </g>
  );
}

function Plant({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x + 3} y={y + 12} width="10" height="8" fill="#b0613a" />
      <rect x={x} y={y + 2} width="16" height="10" fill="#4fae4a" />
      <rect x={x + 4} y={y - 2} width="8" height="6" fill="#62c35a" />
    </g>
  );
}

function Table({ x, y, w = 32, chairs = ["#e04b4b", "#f2c230"] }: { x: number; y: number; w?: number; chairs?: string[] }) {
  return (
    <g>
      <rect x={x - 10} y={y + 6} width="8" height="10" fill={chairs[0]} />
      <rect x={x + w + 2} y={y + 6} width="8" height="10" fill={chairs[1] ?? chairs[0]} />
      <rect x={x} y={y} width={w} height="22" fill="#b97a3e" />
      <rect x={x} y={y} width={w} height="3" fill="#d39556" />
    </g>
  );
}

function Shelf({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width="24" height="30" fill="#7a4b2c" />
      {[4, 13, 22].map((dy, i) => (
        <g key={dy}>
          <rect x={x + 2} y={y + dy} width="20" height="6" fill="#5a3520" />
          <rect x={x + 3 + i * 3} y={y + dy} width="4" height="6" fill={["#e04b4b", "#3d7fd9", "#f2c230"][i]} />
          <rect x={x + 10} y={y + dy} width="3" height="6" fill="#5cbf6a" />
        </g>
      ))}
    </g>
  );
}

function Console({ x, y, w = 40 }: { x: number; y: number; w?: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height="16" fill="#2b3a5c" />
      <rect x={x + 3} y={y + 3} width={w - 6} height="7" fill="#5ee6ff" />
      <rect x={x + 5} y={y + 5} width="6" height="2" fill="#ffffff" />
      <rect x={x + 3} y={y + 11} width="4" height="3" fill="#ff6b6b" />
      <rect x={x + 9} y={y + 11} width="4" height="3" fill="#7dff8a" />
    </g>
  );
}

function Furniture({ id, w, h }: { id: RoomId; w: number; h: number }) {
  switch (id) {
    case "habitat":
      // Siedem łóżek: każdy człowiek ma swoje (pozycje wspólne z walk.ts).
      return (
        <g>
          {["#e46a8a", "#4f8fe0", "#f2a33a", "#6cc46a", "#b08cff", "#ff8080", "#38e1ff"].map((c, i) => (
            <Bed key={c} x={BED_X(i)} y={BED_Y} blanket={c} />
          ))}
          <rect x={w / 2 - 50} y={h - 80} width="100" height="44" fill="#5a3a88" />
          <rect x={w / 2 - 44} y={h - 74} width="88" height="32" fill="#7a5ab0" />
          <Shelf x={w - 30} y={h - 40} />
          <Plant x={8} y={h - 30} />
        </g>
      );
    case "canteen":
      return (
        <g>
          {/* blat kuchenny, kuchenka, zlew, lodówka */}
          <rect x="6" y="12" width={w - 44} height="18" fill="#a6adbb" />
          <rect x="6" y="12" width={w - 44} height="4" fill="#cfd4de" />
          <rect x="16" y="18" width="20" height="10" fill="#2f3340" />
          <rect x="19" y="20" width="5" height="5" fill="#ff7a3d" />
          <rect x="28" y="20" width="5" height="5" fill="#ff7a3d" />
          <rect x="60" y="18" width="18" height="10" fill="#7fc4e8" />
          <rect x={w - 32} y="10" width="26" height="40" fill="#f3f4f8" stroke="#9aa0ad" />
          <rect x={w - 30} y="28" width="22" height="2" fill="#9aa0ad" />
          {TABLES(h).map((t, i) => (
            <Table key={i} x={t.x} y={t.y} chairs={[["#e04b4b", "#f2c230"], ["#f2c230", "#e04b4b"], ["#3d7fd9", "#3d7fd9"], ["#e04b4b", "#f2c230"]][i]} />
          ))}
        </g>
      );
    case "clinic":
      return (
        <g>
          <rect x={w / 2 - 12} y="2" width="24" height="8" fill="#ffffff" />
          <rect x={w / 2 - 3} y="1" width="6" height="10" fill="#e04b4b" />
          <rect x={w / 2 - 8} y="3" width="16" height="6" fill="#e04b4b" />
          <Bed x={10} y={16} blanket="#6fd3b1" />
          <Bed x={44} y={16} blanket="#6fd3b1" />
          <rect x={w - 34} y="14" width="26" height="34" fill="#ffffff" stroke="#9aa0ad" />
          {[20, 30, 40].map((y) => (
            <rect key={y} x={w - 30} y={y} width="18" height="4" fill="#7fc4e8" />
          ))}
          <rect x={w / 2 - 20} y={h - 64} width="40" height="18" fill="#d8dde6" />
          <Plant x={w - 24} y={h - 30} />
        </g>
      );
    case "tower":
      return (
        <g>
          <rect x="12" y="2" width={w - 24} height="10" fill="#1c2a48" />
          <rect x="16" y="4" width={w - 32} height="6" fill="#5ee6ff" opacity="0.8" />
          <Console x={12} y={22} />
          <Console x={62} y={22} />
          <Console x={112} y={22} />
          {[30, 80, 130].map((x) => (
            <rect key={x} x={x} y="44" width="10" height="10" fill="#3d7fd9" />
          ))}
          <rect x={w / 2 - 36} y={h - 84} width="72" height="40" fill="#2b3a5c" />
          <rect x={w / 2 - 30} y={h - 78} width="60" height="28" fill="#123d5a" />
          <rect x={w / 2 - 4} y={h - 70} width="8" height="8" fill="#5ee6ff" />
          <Plant x={w - 26} y={h - 30} />
          <Shelf x={8} y={h - 44} />
        </g>
      );
    case "greenhouse":
      return (
        <g>
          {[0, 1, 2].map((row) => (
            <g key={row}>
              <rect x="10" y={18 + row * 40} width={w - 20} height="20" fill="#8a5a3a" />
              {Array.from({ length: Math.floor((w - 24) / 18) }, (_, i) => (
                <g key={i}>
                  <rect x={14 + i * 18} y={14 + row * 40} width="12" height="12" fill="#4fae4a" />
                  <rect x={18 + i * 18} y={16 + row * 40} width="4" height="4" fill={["#ff5a5a", "#ffb03a", "#fff07a"][(i + row) % 3]} />
                </g>
              ))}
            </g>
          ))}
        </g>
      );
    case "hangar":
      return (
        <g>
          {Array.from({ length: 8 }, (_, i) => (
            <rect key={i} x={6 + i * 24} y="14" width="12" height="5" fill="#f2c230" />
          ))}
          {/* mały prom */}
          <rect x={w / 2 - 44} y="60" width="88" height="26" fill="#f3f4f8" />
          <rect x={w / 2 + 44} y="66" width="12" height="14" fill="#f3f4f8" />
          <rect x={w / 2 - 56} y="54" width="14" height="38" fill="#c9ced8" />
          <rect x={w / 2 + 10} y="66" width="24" height="10" fill="#5ee6ff" />
          <rect x={w / 2 - 36} y="70" width="34" height="4" fill="#e04b4b" />
          <rect x="10" y={h - 34} width="26" height="16" fill="#e04b4b" />
          <rect x="12" y={h - 30} width="22" height="3" fill="#8a2a2a" />
        </g>
      );
    case "lounge":
      return (
        <g>
          {/* scena z pianinem i mikrofonem */}
          <rect x="6" y="12" width={w - 12} height="34" fill="#4a3570" />
          <rect x="14" y="16" width="44" height="22" fill="#1a1a22" />
          {Array.from({ length: 6 }, (_, i) => (
            <rect key={i} x={16 + i * 7} y="32" width="5" height="5" fill="#ffffff" />
          ))}
          <rect x={w - 40} y="18" width="2" height="22" fill="#9aa0ad" />
          <rect x={w - 42} y="16" width="6" height="5" fill="#2f3340" />
          <rect x={w / 2 - 34} y={h - 70} width="68" height="16" fill="#d94b6a" />
          <rect x={w / 2 - 34} y={h - 74} width="68" height="6" fill="#b83a56" />
          <rect x={w / 2 - 16} y={h - 46} width="32" height="16" fill="#3b2a55" />
        </g>
      );
    case "lifesupport":
      return (
        <g>
          {[10, 44].map((x) => (
            <g key={x}>
              <rect x={x} y="16" width="26" height="60" fill="#4f8fe0" />
              <rect x={x + 4} y="20" width="6" height="52" fill="#86b7f2" />
              <rect x={x} y="40" width="26" height="4" fill="#2f5fa8" />
            </g>
          ))}
          <rect x="36" y="30" width="8" height="4" fill="#6b7385" />
          <rect x="10" y="84" width={w - 20} height="6" fill="#6b7385" />
          <rect x={w / 2 - 18} y={h - 56} width="36" height="36" fill="#2b3a5c" />
          <rect x={w / 2 - 12} y={h - 50} width="24" height="24" fill="#123d5a" />
          <rect x={w / 2 - 2} y={h - 50} width="4" height="24" fill="#7dff8a" />
          <rect x={w / 2 - 12} y={h - 40} width="24" height="4" fill="#7dff8a" />
        </g>
      );
    default:
      return null;
  }
}

/** Star Park: taras widokowy pod szklaną kopułą z hologramem planety, ławkami i kosmicznymi roślinami. */
function Park({ room }: { room: Room }) {
  const r = px(room);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2 - 10;
  return (
    <g>
      {/* taras widokowy pod szklaną kopułą */}
      <rect x={r.x + 4} y={r.y + 4} width={r.w - 8} height={r.h - 8} fill="url(#glassfloor)" stroke="#8fdcff" strokeOpacity="0.8" strokeWidth="2" />
      <rect x={cx - 8} y={r.y} width="16" height={r.h} fill="url(#deck)" />
      {[
        [r.x + 14, r.y + r.h - 70],
        [r.x + r.w - 34, r.y + r.h - 70],
        [r.x + 14, r.y + 60],
        [r.x + r.w - 34, r.y + 60],
      ].map(([x, y]) => (
        <g key={`p${x}-${y}`}>
          <rect x={x} y={y + 10} width="20" height="10" fill="#3a3f6b" />
          <rect x={x + 2} y={y} width="16" height="10" fill="#5cf2b5" />
          <rect x={x + 6} y={y - 4} width="8" height="4" fill="#b08cff" />
        </g>
      ))}
      {/* holograficzna fontanna: mała planeta z pierścieniem */}
      <rect x={cx - 34} y={cy - 26} width="68" height="52" fill="#2b3554" stroke="#38e1ff" strokeOpacity="0.7" />
      <rect x={cx - 28} y={cy - 20} width="56" height="40" fill="#0c1a33" />
      <rect x={cx - 10} y={cy - 10} width="20" height="20" fill="#ff8a5c" className="blink-slow" />
      <rect x={cx - 6} y={cy - 10} width="8" height="6" fill="#ffc08a" />
      <rect x={cx - 22} y={cy - 1} width="44" height="3" fill="#ff5fd9" opacity="0.8" />
      {[
        [r.x + 16, r.y + r.h - 40],
        [r.x + r.w - 52, r.y + r.h - 40],
      ].map(([x, y]) => (
        <g key={x}>
          <rect x={x} y={y} width="36" height="8" fill="#a5672f" />
          <rect x={x} y={y + 8} width="4" height="6" fill="#6b4020" />
          <rect x={x + 32} y={y + 8} width="4" height="6" fill="#6b4020" />
        </g>
      ))}
      {[
        [r.x + 20, r.y + 20],
        [r.x + r.w - 26, r.y + 20],
      ].map(([x, y]) => (
        <g key={x}>
          <rect x={x + 2} y={y} width="3" height="24" fill="#4a4f5e" />
          <rect x={x - 1} y={y - 6} width="9" height="7" fill="#38e1ff" />
        </g>
      ))}
      {[
        [r.x + 30, r.y + 70, "#ff6b8a"],
        [r.x + 40, r.y + 80, "#fff07a"],
        [r.x + r.w - 40, r.y + 74, "#b08cff"],
        [r.x + r.w - 30, r.y + 86, "#ff6b8a"],
      ].map(([x, y, c]) => (
        <rect key={`${x}-${y}`} x={x as number} y={y as number} width="5" height="5" fill={c as string} />
      ))}
    </g>
  );
}

/** Dekoracje w kosmosie wokół stacji: planeta, księżyc, satelita, asteroidy i migające gwiazdy. */
function SpaceDecor() {
  const twinkles = [
    [40, 12],
    [300, 8],
    [520, 14],
    [760, 6],
    [980, 18],
    [6, 300],
    [1012, 420],
    [200, 624],
    [640, 630],
    [900, 626],
  ];
  return (
    <g>
      {/* planeta w prawym górnym rogu i księżyc w lewym dolnym (ucięte przez krawędź mapy) */}
      <PixelCircle cx={VIEW_W - 16} cy={4} r={34} color="#3b6fd6" shade="#5a9cf0" />
      <rect x={VIEW_W - 92} y="10" width="92" height="4" fill="#ff5fd9" opacity="0.7" />
      <PixelCircle cx={10} cy={VIEW_H - 8} r={22} color="#9aabcb" shade="#c3cde0" />
      {/* satelita */}
      <g transform={`translate(${VIEW_W / 2 - 30} 6)`}>
        <rect x="0" y="6" width="18" height="10" fill="#38e1ff" />
        <rect x="42" y="6" width="18" height="10" fill="#38e1ff" />
        <rect x="18" y="10" width="24" height="2" fill="#9aabcb" />
        <rect x="24" y="4" width="12" height="14" fill="#e8f1ff" />
        <rect x="28" y="1" width="4" height="4" fill="#ff8080" className="blink-slow" />
      </g>
      {/* asteroidy */}
      {[
        [300, 618, 14],
        [760, 622, 10],
        [4, 120, 10],
      ].map(([x, y, s]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width={s} height={s} fill="#6b5a4a" />
          <rect x={x + 2} y={y + 2} width="3" height="3" fill="#4a3d32" />
        </g>
      ))}
      {twinkles.map(([x, y], i) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="3" height="3" fill={i % 2 ? "#8cefff" : "#ffffff"} className="blink-slow" />
      ))}
    </g>
  );
}

/** Koło z "pikseli": poziome paski 4 px, więc krawędź jest schodkowa jak w grach pixel-art. */
function PixelCircle({ cx, cy, r, color, shade }: { cx: number; cy: number; r: number; color: string; shade: string }) {
  const rows = [];
  for (let dy = -r; dy < r; dy += 4) {
    const half = Math.floor(Math.sqrt(r * r - (dy + 2) * (dy + 2)) / 4) * 4;
    rows.push(<rect key={dy} x={cx - half} y={cy + dy} width={half * 2} height="4" fill={color} />);
    if (dy < -r / 3) rows.push(<rect key={`s${dy}`} x={cx - half} y={cy + dy} width={Math.max(4, half / 2)} height="4" fill={shade} />);
  }
  return <g>{rows}</g>;
}
