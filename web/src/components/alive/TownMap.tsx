import { useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { isActive } from "@/sim/events";
import { getRoom, ROOMS } from "@/sim/station";
import type { Agent, AgentId, RoomId, World } from "@/sim/types";
import { ACTION_ICON, ACTION_LABEL, EVENT_ICON } from "./labels";
import { Person } from "./Person";
import { PixelIcon } from "./PixelIcon";
import { PlayerDecor, TownArt, VIEW_H, VIEW_W } from "./TownArt";
import { stepWalker, syncWalker, type Walker } from "./walk";

export { WALK_PX_PER_S } from "./walk";

/** Inicjały do dymka: "Yuki Tanaka" -> "YT", "IRIS" -> "IR". */
export function initials(agent: Pick<Agent, "name">): string {
  const parts = agent.name.split(" ").filter((part) => !["Dr.", "Captain"].includes(part));
  return (parts.length > 1 ? parts.map((p) => p[0]).join("") : parts[0].slice(0, 2)).slice(0, 2).toUpperCase();
}

interface TownMapProps {
  world: World;
  selectedId: AgentId | null;
  onSelect: (id: AgentId) => void;
  /** Czy symulacja działa (pauza zatrzymuje też kroki). */
  running?: boolean;
  /** Ile milisekund trwa jeden tick: przy przyspieszeniu ludziki idą szybciej. */
  tickMs?: number;
  /** Klik w pokój (tylko w grze z postacią gracza): wysyła ją tam. */
  onRoomClick?: (room: RoomId) => void;
}

/** Miasteczko z lotu ptaka w stylu pixel-art: domy (SVG) + ludziki (przyciski HTML), które chodzą przez drzwi i korytarz. */
export function TownMap({ world, selectedId, onSelect, running = true, tickMs = 4000, onRoomClick }: TownMapProps) {
  const walkers = useRef(new Map<AgentId, Walker>());
  const nodes = useRef(new Map<AgentId, HTMLDivElement>());
  const tickRef = useRef(tickMs);

  useEffect(() => {
    tickRef.current = tickMs;
  }, [tickMs]);

  // Nowy stan świata: każdemu, komu zmienił się cel, liczymy trasę od miejsca, w którym jest teraz.
  useLayoutEffect(() => {
    for (const agent of world.agents) {
      walkers.current.set(agent.id, syncWalker(walkers.current.get(agent.id), agent));
      paint(agent.id);
    }
  }, [world]);

  // Pętla animacji: przesuwa ludzików po trasach w stałym, spokojnym tempie.
  useEffect(() => {
    if (!running || typeof requestAnimationFrame !== "function") return;
    let frame = 0;
    let last = performance.now();
    // "Ogranicz ruch" w systemie: ludziki nie spacerują, tylko od razu stają na miejscu.
    // Słuchamy zmian, żeby przełączenie ustawienia działało bez przeładowania strony.
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    let reduced = media?.matches ?? false;
    const onMediaChange = (event: MediaQueryListEvent) => {
      reduced = event.matches;
    };
    media?.addEventListener?.("change", onMediaChange);
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      for (const [id, walker] of walkers.current) {
        if (stepWalker(walker, dt, tickRef.current, reduced)) paint(id);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      media?.removeEventListener?.("change", onMediaChange);
    };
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

  const me = world.agents.find((a) => a.id === "player");

  return (
    <div role="group" aria-label="Kepler Town map" className="relative w-full" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}>
      <TownArt />
      {me && world.player && <PlayerDecor blanket={me.look.accent} owned={world.player.owned} />}
      <EventLayer world={world} />

      {/* Klikalne pokoje: przezroczyste przyciski pod ludzikami. Klik = "idź tam" dla postaci gracza. */}
      {onRoomClick &&
        me &&
        ROOMS.map((room) => (
          <button
            key={room.id}
            type="button"
            onClick={() => onRoomClick(room.id)}
            aria-label={`Send ${me.name} to ${room.name}`}
            className="room-target absolute z-[6] rounded-hud outline-offset-[-2px] hover:bg-accent/10 hover:outline-2 hover:outline-dashed hover:outline-accent/70"
            style={{ left: `${room.x}%`, top: `${room.y}%`, width: `${room.w}%`, height: `${room.h}%` }}
          />
        ))}

      {ROOMS.map((room) => (
        <p
          key={room.id}
          // Tabliczki pokoi pikselowym fontem w natywnych 8 px: wyglądają jak część rysunku, a nie naklejka z interfejsu.
          className="pointer-events-none absolute -translate-x-1/2 bg-void/85 px-1.5 py-1 font-display text-[8px] leading-[8px] uppercase tracking-wider text-star"
          style={{ left: `${room.x + room.w / 2}%`, top: `${room.y - 2.4}%` }}
        >
          {room.name}
        </p>
      ))}

      {world.agents.map((agent) => {
        const selected = agent.id === selectedId;
        const sleeping = agent.action === "sleeping";
        const isPlayer = agent.id === "player";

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
            // Śpiący pod przytomnymi (z-7 < z-10), ale nad klikalnymi pokojami (z-6), żeby dało się ich kliknąć.
            className={cn("walker absolute -translate-x-1/2 -translate-y-full", sleeping ? "z-[7]" : "z-10")}
          >
            {/* Dymek: inicjały + ikonka czynności, a gdy ktoś mówi, także jego słowa. */}
            {/* key = treść dymka: przy nowej treści dymek "wyskakuje" z miejsca nad głową (animate-pop),
                a gdy nic się nie zmienia, React go nie rusza i nic nie miga co tick. */}
            {/* Ton rozmowy: przy przyjacielu zielone serce, przy kłótni czerwony piorun i czerwona ramka dymka.
                Ciemniejsze odcienie niż w HUD, bo dymek ma białe tło (kontrast). */}
            <p
              key={agent.speech ?? agent.action}
              data-tone={agent.talk?.tone ?? undefined}
              className={cn(
                "animate-pop absolute bottom-full left-1/2 z-20 mb-0.5 flex w-max max-w-48 -translate-x-1/2 items-start gap-1 rounded-hud border-2 bg-white px-1.5 py-0.5 font-mono text-[10px] leading-snug text-[#2b2a3a] shadow-[2px_2px_0_rgb(0_0_0/0.25)]",
                agent.talk?.tone === "quarrel" ? "border-[#b3392a]" : isPlayer ? "border-[#b07a1c]" : "border-[#2b2a3a]",
              )}
            >
              {agent.talk?.tone === "warm" && <PixelIcon name="heart" className="mt-px text-[#2f7d44]" />}
              {agent.talk?.tone === "quarrel" && <PixelIcon name="bolt" className="mt-px text-[#b3392a]" />}
              {agent.talk && agent.talk.tone !== "neutral" && <span className="sr-only">{agent.talk.tone === "warm" ? "(friendly)" : "(quarrel)"}</span>}
              <span className="font-bold">{initials(agent)}:</span>
              {agent.speech ? <span>{agent.speech}</span> : <PixelIcon name={ACTION_ICON[agent.action]} className="mt-px" />}
            </p>
            <button
              type="button"
              onClick={() => onSelect(agent.id)}
              aria-pressed={selected}
              aria-label={`${agent.name}, ${ACTION_LABEL[agent.action]}`}
              className={cn(
                "press flex flex-col items-center rounded-hud px-0.5 pt-0.5 hover:bg-white/20",
                // Zaznaczenie w kolorze akcentu interfejsu: ten sam bursztyn co przycisk Pause i "teczka" poniżej.
                selected && "bg-accent/25 outline-2 outline-accent",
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
              {/* Postać gracza ma bursztynową "plakietkę" pod stopami: od razu widać, kto to ty. */}
              {isPlayer && <span aria-hidden="true" className="awake-only -mt-0.5 block h-[3px] w-7 bg-accent" />}
            </button>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Warstwa zdarzenia nad rysunkiem miasteczka (pod ludzikami):
 * - awaria prądu: przyciemnione światła,
 * - burza meteorytowa: kilka spadających "pikselowych" meteorów (przy "ogranicz ruch" stoją w miejscu),
 * - urodziny: bursztynowa ramka wokół klubu i tabliczka z tortem.
 */
function EventLayer({ world }: { world: World }) {
  const { event } = world;
  if (!isActive(event, world.tick)) return null;

  if (event.kind === "outage") {
    return <div data-testid="event-layer" data-event="outage" aria-hidden="true" className="animate-fade pointer-events-none absolute inset-0 z-[5] bg-[#03050a]/60" />;
  }

  if (event.kind === "meteor") {
    return (
      <div data-testid="event-layer" data-event="meteor" aria-hidden="true" className="pointer-events-none absolute inset-0 z-[5] overflow-hidden bg-alert/10">
        {[12, 34, 58, 81].map((left, i) => (
          <span key={left} className="meteor absolute top-0 text-alert" style={{ left: `${left}%`, animationDelay: `${i * 0.45}s` }}>
            <PixelIcon name="meteor" scale={3} />
          </span>
        ))}
      </div>
    );
  }

  const lounge = getRoom("lounge");
  return (
    <div
      data-testid="event-layer"
      data-event="birthday"
      aria-hidden="true"
      className="animate-fade pointer-events-none absolute z-[5] border-2 border-accent bg-accent/10"
      style={{ left: `${lounge.x}%`, top: `${lounge.y}%`, width: `${lounge.w}%`, height: `${lounge.h}%` }}
    >
      <span className="absolute -bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-hud bg-accent px-1.5 py-0.5 font-display text-[8px] leading-[8px] uppercase text-void">
        <PixelIcon name={EVENT_ICON.birthday} />
        Party
      </span>
    </div>
  );
}
