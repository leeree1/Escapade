import { cn } from "@/lib/cn";

// Ikonki pixel-art rysowane z "bitmap" w tekście: "#" = zapalony piksel, "." = pusty.
// Dlaczego nie emoji ani lucide? Emoji wygląda inaczej na każdym systemie (Windows, macOS, Android),
// a gładkie ikony wektorowe gryzą się z kanciastą mapą. Tu każda ikonka jest z tej samej siatki co ludziki,
// ma kolor z CSS (fill="currentColor") i waży kilkadziesiąt bajtów.

const ICONS = {
  walking: ["..##....", "..##....", ".####...", "#.##.#..", "..##....", ".#..#...", ".#...#..", "#.....#."],
  working: [".....##.", "....#..#", "....#.#.", "...###..", "..###...", ".###....", "###.....", "##......"],
  eating: [".#..#...", "..#..#..", ".#..#...", "........", "########", "#......#", ".#....#.", "..####.."],
  sleeping: ["####....", "...#....", "..#.....", ".#......", "####.###", ".......#", "......#.", ".....###"],
  chatting: ["#########", "#.......#", "#.#.#.#.#", "#.......#", "#########", ".##......", ".#......."],
  idle: [".#.#....", "#.#.....", "........", "#####...", "#...###.", "#...#.#.", "#...###.", ".###...."],
  pause: ["##.##", "##.##", "##.##", "##.##", "##.##", "##.##", "##.##"],
  play: ["#...", "##..", "###.", "####", "###.", "##..", "#..."],
  terminal: ["########", "#......#", "#.#....#", "#..#...#", "#.#.##.#", "#......#", "########"],
  close: ["#.....#", ".#...#.", "..#.#..", "...#...", "..#.#..", ".#...#.", "#.....#"],
  chip: ["..#.#..", ".#####.", "##...##", ".#.#.#.", "##...##", ".#####.", "..#.#.."],
  routine: ["..###..", ".#...#.", "#..#..#", "#..##.#", "#.....#", ".#...#.", "..###.."],
  // Relacje i zdarzenia ("Życie w mieście").
  heart: [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."],
  bolt: ["...##", "..##.", ".##..", "#####", "..##.", ".##..", "##..."],
  cake: ["..#.#.#..", "..#.#.#..", ".#######.", ".#.#.#.#.", "#########", "#.......#", "#########"],
  meteor: ["#.......", ".#......", "..#.....", "...#.##.", "....####", "....####", ".....##."],
  bulb: ["..###..", ".#...#.", "#.....#", "#.....#", ".#...#.", "..###..", "..###.."],
  // Gra z postacią gracza: kredyty, życzenia, potrzeby i znacznik "to ty".
  coin: ["..###..", ".#...#.", "#..#..#", "#..#..#", "#..#..#", ".#...#.", "..###.."],
  star: ["...#...", "...#...", "#######", ".#####.", "..###..", ".##.##.", "#.....#"],
  drop: ["...#...", "..###..", ".#####.", "#######", "#######", ".#####.", "..###.."],
  dice: ["#######", "#.....#", "#.#...#", "#..#..#", "#...#.#", "#.....#", "#######"],
  fun: ["...#...", "...#...", "..###..", "#######", "#.#.#.#", "#######"],
  people: [".#...#.", "###.###", ".#...#.", "###.###", "###.###"],
  marker: ["#######", ".#####.", "..###..", "...#..."],
  check: ["......#", ".....#.", "#...#..", ".#.#...", "..#...."],
  up: ["...#...", "..###..", ".#####.", "...#...", "...#...", "...#..."],
  // Biuro AI: skrzynka propozycji, wspólna pamięć (notes) i zakaz z briefu.
  inbox: ["#.....#", "#.....#", "#.....#", "###.###", "#..#..#", "#######"],
  book: [".######", "#.....#", "#.###.#", "#.....#", "#.###.#", "#.....#", ".######"],
  lock: ["..###..", ".#...#.", ".#...#.", "#######", "###.###", "###.###", "#######"],
} as const;

export type PixelIconName = keyof typeof ICONS;

interface PixelIconProps {
  name: PixelIconName;
  /** Rozmiar jednego "piksela" ikonki w px ekranu. Liczba całkowita = ostre krawędzie bez rozmycia. */
  scale?: number;
  className?: string;
}

export function PixelIcon({ name, scale = 2, className }: PixelIconProps) {
  const rows = ICONS[name];
  const width = Math.max(...rows.map((row) => row.length));
  return (
    <svg
      viewBox={`0 0 ${width} ${rows.length}`}
      width={width * scale}
      height={rows.length * scale}
      shapeRendering="crispEdges"
      aria-hidden="true"
      data-icon={name}
      className={cn("inline-block shrink-0", className)}
    >
      {rows.flatMap((row, y) =>
        [...row].map((cell, x) => (cell === "#" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" /> : null)),
      )}
    </svg>
  );
}
