import { useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { ROOMS } from "@/sim/station";
import type { Agent, AgentId, RoomId, World } from "@/sim/types";
import { ACTION_LABEL } from "./labels";
import { Person } from "./Person";
import { TownArt, VIEW_H, VIEW_W } from "./TownArt";
import { advance, buildRoute, routeLength, targetFor, type Pt, type Step } from "./walk";

/** Spokojny krok: tyle pikseli mapy na sekundę (mapa ma 1024 px szerokości, więc przejście przez całe miasteczko to ~12 s). */
export const WALK_PX_PER_S = 70;

/** Ikonka czynności w dymku nad głową (jak w grach-symulacjach). */
export const ACTION_EMOJI: Record<Agent["action"], string> = {
  walking: "🚶",
  working: "🔧",
  eating: "🍜",
  sleeping: "💤",
  chatting: "💬",
  idle: "☕",
};

/** Inicjały do dymka: "Yuki Tanaka" -> "YT", "IRIS" -> "IR". */
export function initials(agent: Pick<Agent, "name">): string {
  const parts = agent.name.split(" ").filter((part) => !["Dr.", "Captain"].includes(part));
  return (parts.length > 1 ? parts.map((p) => p[0]).join("") : parts[0].slice(0, 2)).slice(0, 2).toUpperCase();
}

/** Stan chodzenia jednego ludzika (poza Reactem, zmienia się 60 razy na sekundę). */
interface Walker {
  pos: Pt;
  /** Ostatni punkt trasy, do którego doszedł: od niego liczymy nową trasę (żeby nie przenikał przez ściany). */
  at: { room: RoomId; inside: boolean };
  route: Step[];
  /** Cel, do którego prowadzi obecna trasa: nowa trasa tylko wtedy, gdy cel się zmienił. */
  goal: string;
  facing: 1 | -1;
}

interface TownMapProps {
  world: World;
  selectedId: AgentId | null;
  onSelect: (id: AgentId) => void;
  /** Czy symulacja działa (pauza zatrzymuje też kroki). */
  running?: boolean;
  /** Ile milisekund trwa jeden tick: przy przyspieszeniu ludziki idą szybciej. */
  tickMs?: number;
}

/** Miasteczko z lotu ptaka w stylu pixel-art: domy (SVG) + ludziki (przyciski HTML), które chodzą przez drzwi i korytarz. */
export function TownMap({ world, selectedId, onSelect, running = true, tickMs = 4000 }: TownMapProps) {
  const walkers = useRef(new Map<AgentId, Walker>());
  const nodes = useRef(new Map<AgentId, HTMLDivElement>());
  const tickRef = useRef(tickMs);

  useEffect(() => {
    tickRef.current = tickMs;
  }, [tickMs]);

  // Nowy stan świata: każdemu, komu zmienił się cel, liczymy trasę od miejsca, w którym jest teraz.
  useLayoutEffect(() => {
    for (const agent of world.agents) {
      const target = targetFor(agent);
      const goal = `${target.room}:${target.inside}:${target.spot.x}:${target.spot.y}`;
      const walker = walkers.current.get(agent.id);
      if (!walker) {
        // Pierwsze pojawienie się: od razu na swoim miejscu.
        walkers.current.set(agent.id, { pos: target.spot, at: target, route: [], goal, facing: 1 });
      } else if (walker.goal !== goal) {
        walker.route = buildRoute(walker.at, target);
        walker.goal = goal;
      }
      paint(agent.id);
    }
  }, [world]);

  // Pętla animacji: przesuwa ludzików po trasach w stałym, spokojnym tempie.
  useEffect(() => {
    if (!running || typeof requestAnimationFrame !== "function") return;
    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      // Szybsza symulacja = szybszy krok (x2, x4), żeby nie zostawali w tyle.
      const pace = WALK_PX_PER_S * (4000 / tickRef.current);
      for (const [id, walker] of walkers.current) {
        if (walker.route.length === 0) continue;
        // Jeśli ktoś ma bardzo daleko (np. po przyspieszeniu), lekko przyspiesza, ale nadal idzie, a nie teleportuje się.
        const remaining = routeLength(walker.pos, walker.route);
        const budget = (pace * tickRef.current) / 1000;
        const speed = remaining > budget * 1.5 ? Math.min(pace * 2.5, remaining / ((tickRef.current / 1000) * 1.2)) : pace;
        const before = walker.pos.x;
        const moved = advance(walker.pos, walker.route, speed * dt);
        walker.pos = moved.pos;
        walker.route = moved.route;
        if (moved.reached) walker.at = { room: moved.reached.room, inside: moved.reached.inside };
        if (Math.abs(walker.pos.x - before) > 0.01) walker.facing = walker.pos.x < before ? -1 : 1;
        paint(id);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [running]);

  /** Ustawia pozycję, kierunek i "krok" ludzika bezpośrednio w DOM (bez renderu Reacta co klatkę). */
  function paint(id: AgentId) {
    const walker = walkers.current.get(id);
    const node = nodes.current.get(id);
    if (!walker || !node) return;
    node.style.left = `${(walker.pos.x / VIEW_W) * 100}%`;
    node.style.top = `${(walker.pos.y / VIEW_H) * 100}%`;
    node.dataset.walking = String(walker.route.length > 0);
    node.style.setProperty("--facing", String(walker.facing));
  }

  return (
    <div role="group" aria-label="Kepler Town map" className="relative w-full" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}>
      <TownArt />

      {ROOMS.map((room) => (
        <p
          key={room.id}
          className="pointer-events-none absolute -translate-x-1/2 rounded bg-[#2b2a3a]/85 px-1.5 py-px font-mono text-[9px] uppercase tracking-widest text-[#f6f1e7]"
          style={{ left: `${room.x + room.w / 2}%`, top: `${room.y - 2.4}%` }}
        >
          {room.name}
        </p>
      ))}

      {world.agents.map((agent) => {
        const selected = agent.id === selectedId;
        const sleeping = agent.action === "sleeping";

        return (
          <div
            key={agent.id}
            data-testid={`walker-${agent.id}`}
            data-sleeping={sleeping}
            ref={(node) => {
              if (node) nodes.current.set(agent.id, node);
              else nodes.current.delete(agent.id);
            }}
            // left/top ustawia pętla animacji (paint), nie React.
            className={cn("walker absolute -translate-x-1/2 -translate-y-full", sleeping ? "z-0" : "z-10")}
          >
            {/* Dymek: inicjały + ikonka czynności, a gdy ktoś mówi, także jego słowa. */}
            <p className="absolute bottom-full left-1/2 z-20 mb-0.5 flex w-max max-w-48 -translate-x-1/2 items-start gap-1 rounded-md border-2 border-[#2b2a3a] bg-white px-1.5 py-0.5 font-mono text-[10px] leading-snug text-[#2b2a3a] shadow-[2px_2px_0_rgb(0_0_0/0.25)]">
              <span className="font-bold">{initials(agent)}:</span>
              {agent.speech ? <span>{agent.speech}</span> : <span aria-hidden="true">{ACTION_EMOJI[agent.action]}</span>}
            </p>
            <button
              type="button"
              onClick={() => onSelect(agent.id)}
              aria-pressed={selected}
              aria-label={`${agent.name}, ${ACTION_LABEL[agent.action]}`}
              className={cn(
                "flex flex-col items-center rounded-md px-0.5 pt-0.5 transition-colors hover:bg-white/30",
                selected && "bg-white/40 ring-2 ring-[#ffe066]",
              )}
            >
              {/* Kto śpi i już doszedł do łóżka, pokazuje tylko głowę na poduszce (resztę przykrywa kołdra z rysunku).
                  Przełącza to CSS po data-walking, które ustawia pętla animacji. */}
              {sleeping && (
                <span className="bed-only h-[15px] overflow-hidden">
                  <Person look={agent.look} size={34} />
                </span>
              )}
              <span className="awake-only facing block">
                <Person look={agent.look} size={50} />
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
