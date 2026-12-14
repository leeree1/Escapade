import { CREW, DOORS, getRoom, MAP_TILES_H, MAP_TILES_W, ROOMS } from "@/sim/station";
import type { ItemId, Room, RoomId } from "@/sim/types";
import { BED_ROW_Y, BED_X, PLAYER_BED, TABLES } from "./walk";

// Tło miasteczka w stylu pixel-art: widok z góry na domy bez dachów, trawę i ścieżki.
// Styl jak w wiosce z GARP (Generative Agents): ciepła trawa, rząd drzew, ubita ścieżka, drewniane ściany,
// deski, kafle w szachownicę i dywany. Kepler Town to "wioska pod kopułą" stacji.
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
  habitat: "url(#redwood)",
  canteen: "url(#checker)",
  clinic: "url(#greytile)",
  tower: "url(#oak)",
  greenhouse: "url(#soil)",
  hangar: "url(#stone)",
  plaza: "none",
  lounge: "url(#redwood)",
  lifesupport: "url(#greytile)",
};

const TOP_ROW: RoomId[] = ["habitat", "canteen", "clinic", "tower"];

export function TownArt() {
  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} shapeRendering="crispEdges" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <Patterns />
      {/* Trawa dookoła wioski */}
      <rect width={VIEW_W} height={VIEW_H} fill="url(#grass)" />
      <Nature />

      {/* Ubita ścieżka między rzędami domów i dookoła (z ciemniejszym brzegiem, jak w grach RPG) */}
      <rect x={TILE} y={2 * TILE} width={VIEW_W - 2 * TILE} height={36 * TILE} fill="url(#dirt)" />
      <rect x={TILE} y={2 * TILE} width={VIEW_W - 2 * TILE} height="3" fill="#8a5428" />
      <rect x={TILE} y={38 * TILE - 3} width={VIEW_W - 2 * TILE} height="3" fill="#8a5428" />

      {ROOMS.map((room) => (room.id === "plaza" ? <Park key={room.id} room={room} /> : <Interior key={room.id} room={room} />))}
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
      {tile("grass", "#5fae3e", <><rect x="3" y="4" width="2" height="1" fill="#4c9632" /><rect x="11" y="10" width="2" height="1" fill="#4c9632" /><rect x="7" y="13" width="1" height="1" fill="#79c853" /><rect x="13" y="2" width="1" height="1" fill="#79c853" /></>)}
      {tile("dirt", "#c98a4b", <><rect x="2" y="3" width="2" height="1" fill="#b87a3d" /><rect x="10" y="9" width="3" height="1" fill="#b87a3d" /><rect x="6" y="13" width="1" height="1" fill="#dba061" /></>)}
      {tile("redwood", "#8e2f2a", <><rect width="16" height="1" fill="#7a2622" /><rect y="8" width="16" height="1" fill="#7a2622" /><rect x="5" y="1" width="1" height="7" fill="#7a2622" /><rect x="12" y="9" width="1" height="7" fill="#7a2622" /></>)}
      {tile("oak", "#b97a45", <><rect width="16" height="1" fill="#a36a3a" /><rect y="8" width="16" height="1" fill="#a36a3a" /><rect x="9" y="1" width="1" height="7" fill="#a36a3a" /><rect x="3" y="9" width="1" height="7" fill="#a36a3a" /></>)}
      {tile("checker", "#e9ecf2", <><rect width="8" height="8" fill="#9aa3b5" /><rect x="8" y="8" width="8" height="8" fill="#9aa3b5" /></>)}
      {tile("greytile", "#c9ced8", <><rect width="16" height="1" fill="#b2b8c4" /><rect width="1" height="16" fill="#b2b8c4" /></>)}
      {tile("soil", "#7a5233", <><rect x="3" y="3" width="2" height="1" fill="#6a4529" /><rect x="10" y="11" width="2" height="1" fill="#6a4529" /></>)}
      {tile("stone", "#9a9488", <><rect width="16" height="1" fill="#857f74" /><rect width="1" height="8" fill="#857f74" /><rect x="8" y="8" width="1" height="8" fill="#857f74" /><rect y="8" width="16" height="1" fill="#857f74" /></>)}
      {tile("pond", "#3d8fd1", <><rect x="3" y="5" width="4" height="1" fill="#6fb6ec" /><rect x="10" y="11" width="3" height="1" fill="#6fb6ec" /></>)}
    </defs>
  );
}

/** Drzewo z korony i pnia (kanciaste koło z pikseli). */
function Tree({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x + 6} y={y + 16} width="6" height="8" fill="#6b3f1f" />
      <rect x={x + 2} y={y} width="14" height="18" fill="#2f7a34" />
      <rect x={x} y={y + 4} width="18" height="10" fill="#2f7a34" />
      <rect x={x + 4} y={y + 2} width="6" height="4" fill="#4fa346" />
      <rect x={x + 12} y={y + 12} width="2" height="2" fill="#c0392b" />
    </g>
  );
}

/** Natura dookoła wioski: rząd drzew u góry i u dołu, krzaki i kwiaty na bokach. */
function Nature() {
  const trees: [number, number][] = [];
  for (let x = 4; x < VIEW_W - 16; x += 26) trees.push([x, 4], [x + 10, VIEW_H - 26]);
  for (let y = 40; y < VIEW_H - 40; y += 34) trees.push([-2, y]);
  for (let y = 56; y < VIEW_H - 40; y += 34) trees.push([VIEW_W - 16, y]);
  return (
    <g>
      {trees.map(([x, y]) => (
        <Tree key={`${x}-${y}`} x={x} y={y} />
      ))}
    </g>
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
      <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={glass ? "#9fd6e8" : "#9a5b2c"} stroke="#5c3416" strokeWidth="2" />
      <rect x={r.x + WALL} y={r.y + WALL} width={r.w - 2 * WALL} height={r.h - 2 * WALL} fill={FLOOR[room.id]} />
      {/* górna ściana widoczna "od frontu", jak w grach z widokiem z góry */}
      <rect x={r.x + WALL} y={r.y + WALL} width={r.w - 2 * WALL} height="10" fill={glass ? "#cbeaf3" : "#e8dcc4"} />
      <rect x={r.x + WALL} y={r.y + WALL + 9} width={r.w - 2 * WALL} height="2" fill="#b49a74" />
      {/* okienka w górnej ścianie: niebieskie szybki w drewnianej ramie */}
      {Array.from({ length: Math.floor((r.w - 2 * WALL) / 48) }, (_, i) => (
        <g key={i}>
          <rect x={r.x + WALL + 16 + i * 48} y={r.y + WALL + 1} width="14" height="8" fill="#6b4020" />
          <rect x={r.x + WALL + 17 + i * 48} y={r.y + WALL + 2} width="5" height="6" fill="#59b7e6" />
          <rect x={r.x + WALL + 24 + i * 48} y={r.y + WALL + 2} width="5" height="6" fill="#59b7e6" />
          <rect x={r.x + WALL + 18 + i * 48} y={r.y + WALL + 3} width="1" height="2" fill="#d9f2ff" />
        </g>
      ))}
      {/* drzwi na ścieżkę + schodki */}
      {top ? (
        <>
          <rect x={doorX} y={r.y + r.h - WALL - 1} width={2 * TILE} height={WALL + 2} fill={FLOOR[room.id]} />
          {[0, 1].map((i) => (
            <rect key={i} x={doorX + 2} y={r.y + r.h + 1 + i * 6} width={2 * TILE - 4} height="4" fill="#d8b07a" stroke="#8a5428" strokeWidth="1" />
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

const BLANKETS = ["#e46a8a", "#4f8fe0", "#f2a33a", "#6cc46a", "#b08cff", "#ff8080", "#38e1ff", "#f2c230"];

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
      // Piętnaście łóżek w dwóch rzędach: każdy człowiek z załogi ma swoje (pozycje wspólne z walk.ts).
      return (
        <g>
          {Array.from({ length: CREW.filter((a) => a.organic).length }, (_, i) => (
            <Bed key={i} x={BED_X(i)} y={BED_ROW_Y(i)} blanket={BLANKETS[i % BLANKETS.length]} />
          ))}
          <rect x={w / 2 - 50} y={h - 80} width="100" height="44" fill="#e2a72e" />
          <rect x={w / 2 - 46} y={h - 76} width="92" height="36" fill="#c0392b" />
          <rect x={w / 2 - 42} y={h - 72} width="84" height="28" fill="none" stroke="#e2a72e" strokeWidth="1" />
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
            <Table key={i} x={t.x} y={t.y} chairs={[["#e04b4b", "#f2c230"], ["#f2c230", "#e04b4b"], ["#3d7fd9", "#3d7fd9"]][i % 3]} />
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

/** Star Park: zielony skwer z drzewami, stawem, ławkami i kwiatami (serce wioski). */
function Park({ room }: { room: Room }) {
  const r = px(room);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2 - 10;
  return (
    <g>
      {/* trawnik z niskim żywopłotem i ścieżką przez środek */}
      <rect x={r.x + 4} y={r.y + 4} width={r.w - 8} height={r.h - 8} fill="url(#grass)" stroke="#2f7a34" strokeWidth="4" />
      <rect x={cx - 8} y={r.y} width="16" height={r.h} fill="url(#dirt)" />
      {/* staw z kamiennym brzegiem */}
      <rect x={cx - 34} y={cy - 22} width="68" height="44" fill="#9a9488" />
      <rect x={cx - 30} y={cy - 18} width="60" height="36" fill="url(#pond)" />
      <rect x={cx - 6} y={cy - 4} width="10" height="6" fill="#4fa346" />
      <rect x={cx - 3} y={cy - 6} width="4" height="2" fill="#ff8fb1" />
      {[
        [r.x + 12, r.y + 14],
        [r.x + r.w - 30, r.y + 14],
        [r.x + 12, r.y + 96],
        [r.x + r.w - 30, r.y + 96],
      ].map(([x, y]) => (
        <Tree key={`t${x}-${y}`} x={x} y={y} />
      ))}
      {/* ławki */}
      {[
        [r.x + 16, r.y + r.h - 40],
        [r.x + r.w - 52, r.y + r.h - 40],
      ].map(([x, y]) => (
        <g key={x}>
          <rect x={x} y={y} width="36" height="8" fill="#a5672f" />
          <rect x={x} y={y + 2} width="36" height="1" fill="#c98a4b" />
          <rect x={x} y={y + 8} width="4" height="6" fill="#6b4020" />
          <rect x={x + 32} y={y + 8} width="4" height="6" fill="#6b4020" />
        </g>
      ))}
      {/* kwiaty */}
      {[
        [r.x + 34, r.y + 70, "#ff6b8a"],
        [r.x + 44, r.y + 80, "#fff07a"],
        [r.x + r.w - 44, r.y + 74, "#b08cff"],
        [r.x + r.w - 34, r.y + 86, "#ff6b8a"],
        [r.x + 30, r.y + r.h - 60, "#fff07a"],
        [r.x + r.w - 40, r.y + r.h - 62, "#ff6b8a"],
      ].map(([x, y, c]) => (
        <g key={`${x}-${y}`}>
          <rect x={x as number} y={y as number} width="4" height="4" fill={c as string} />
          <rect x={(x as number) + 1} y={(y as number) + 4} width="2" height="3" fill="#2f7a34" />
        </g>
      ))}
    </g>
  );
}

/**
 * Rzeczy gracza na mapie: jej łóżko w sypialni (kołdra w kolorze jej akcentu) i to, co kupiła w sklepie.
 * Osobna warstwa nad TownArt, bo TownArt jest stały, a to zmienia się w trakcie gry.
 */
export function PlayerDecor({ blanket, owned }: { blanket: string; owned: readonly ItemId[] }) {
  const habitat = px(getRoom("habitat"));
  const lounge = px(getRoom("lounge"));
  const hx = habitat.x + WALL;
  const hy = habitat.y + WALL;
  const w = habitat.w - 2 * WALL;
  const h = habitat.h - 2 * WALL;
  const bed = PLAYER_BED(w);
  const has = (item: ItemId) => owned.includes(item);
  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} shapeRendering="crispEdges" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" data-testid="player-decor">
      <g transform={`translate(${hx} ${hy})`}>
        <Bed x={bed.x} y={bed.y} blanket={blanket} />
        {/* Lepsze łóżko: grubszy materac i druga poduszka. */}
        {has("bunk") && (
          <>
            <rect x={bed.x - 2} y={bed.y - 2} width="30" height="2" fill="#f0b44c" />
            <rect x={bed.x + 2} y={bed.y + 2} width="22" height="4" fill="#e8f1ff" />
          </>
        )}
        {has("plant") && (
          <g>
            <Plant x={bed.x + 4} y={bed.y + 44} />
            <rect x={bed.x + 6} y={bed.y + 42} width="2" height="2" fill="#8cefff" />
            <rect x={bed.x + 16} y={bed.y + 40} width="2" height="2" fill="#8cefff" />
          </g>
        )}
        {has("espresso") && (
          <g>
            <rect x={bed.x - 18} y={bed.y + 44} width="14" height="16" fill="#2f3340" />
            <rect x={bed.x - 16} y={bed.y + 47} width="10" height="4" fill="#ff7a3d" />
            <rect x={bed.x - 14} y={bed.y + 54} width="6" height="4" fill="#ffffff" />
          </g>
        )}
        {has("shower") && (
          <g>
            <rect x={w - 34} y={h - 92} width="28" height="36" fill="#7fc4e8" opacity="0.75" />
            <rect x={w - 34} y={h - 92} width="28" height="4" fill="#cfd4de" />
            <rect x={w - 24} y={h - 86} width="8" height="2" fill="#38e1ff" />
          </g>
        )}
      </g>
      {has("arcade") && (
        <g transform={`translate(${lounge.x + WALL} ${lounge.y + WALL})`}>
          <rect x={lounge.w - 2 * WALL - 28} y={lounge.h - 2 * WALL - 66} width="20" height="30" fill="#6b3fa0" />
          <rect x={lounge.w - 2 * WALL - 25} y={lounge.h - 2 * WALL - 62} width="14" height="10" fill="#38e1ff" />
          <rect x={lounge.w - 2 * WALL - 22} y={lounge.h - 2 * WALL - 48} width="3" height="3" fill="#f0b44c" />
          <rect x={lounge.w - 2 * WALL - 16} y={lounge.h - 2 * WALL - 48} width="3" height="3" fill="#ff5fd9" />
        </g>
      )}
    </svg>
  );
}
