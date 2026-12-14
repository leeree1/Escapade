import { Person } from "./Person";
import { cn } from "@/lib/cn";
import { getRoom } from "@/sim/station";
import type { Feeling } from "@/sim/mood";
import type { Relation } from "@/sim/relations";
import type { Agent } from "@/sim/types";
import { ACTION_ICON, ACTION_LABEL, BOND_LABEL, FEELING_LABEL, GOAL_LABEL } from "./labels";
import { PixelIcon } from "./PixelIcon";

/** Ile kratek ma pasek potrzeby. 10 kratek = 10 punktów na kratkę, łatwo odczytać "na oko". */
const SEGMENTS = 10;

/** Pasek potrzeby z kratek (używa go też panel gracza). */
export function Need({ label, value: raw, invert = false }: { label: string; value: number; invert?: boolean }) {
  const value = Math.round(raw);
  // Dla nastroju dużo = dobrze, dla zmęczenia i głodu dużo = źle.
  const bad = invert ? value > 65 : value < 35;
  const filled = Math.round(value / (100 / SEGMENTS));
  return (
    <div className="grid grid-cols-[64px_minmax(0,1fr)_28px] items-center gap-3">
      <span className="hud-label">{label}</span>
      {/* Pasek z kratek jak wskaźnik paliwa w starych grach: pasuje do pixel-artu i nie udaje dokładności,
          której gracz i tak nie potrzebuje. Czytnik ekranu dostaje dokładną liczbę przez role="meter". */}
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} className="flex h-2.5 gap-0.5">
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <span
            key={i}
            className={cn("flex-1 transition-colors duration-300", i < filled ? (bad ? "bg-alert" : "bg-ok") : "bg-raised")}
          />
        ))}
      </div>
      <span className={cn("text-right font-mono text-xs tabular-nums", bad ? "text-alert" : "text-star")}>{value}</span>
    </div>
  );
}

interface AgentInspectorProps {
  agent: Agent;
  onClose: () => void;
  /** Nastrój słowem (np. "grumpy"), liczony w sim/mood. */
  feeling?: Feeling;
  /** Relacje z innymi, od najsilniejszych (sim/relations). */
  relations?: Relation[];
}

/** Ile relacji pokazać: kilka najsilniejszych wystarczy, reszta to "neutral". */
const RELATIONS_SHOWN = 4;

/** "Teczka" agenta: co robi, czego chce, co myśli i co pamięta. */
export function AgentInspector({ agent, onClose, feeling, relations = [] }: AgentInspectorProps) {
  const strongest = relations.filter((r) => r.value !== 0).slice(0, RELATIONS_SHOWN);
  const fromAi = agent.source === "ai";
  return (
    <aside aria-label={`Thoughts of ${agent.name}`} className="hud-panel animate-rise flex flex-col">
      <header className="flex items-center justify-between border-b border-line px-4 py-2">
        <p className="hud-label">Crew file</p>
        <button type="button" onClick={onClose} aria-label="Close" className="press -mr-1 rounded-hud p-1.5 text-dim hover:bg-raised hover:text-star">
          <PixelIcon name="close" />
        </button>
      </header>

      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-center gap-3">
          {/* Kwadratowe "zdjęcie legitymacji" z paskiem w kolorze mieszkańca, zamiast okrągłego awatara z ringiem. */}
          <span
            className="flex h-14 w-14 shrink-0 items-end justify-center overflow-hidden rounded-hud border-b-2 bg-raised"
            style={{ borderBottomColor: agent.look.accent }}
          >
            <Person look={agent.look} size={60} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold leading-tight text-star">{agent.name}</h2>
            <p className="mt-1 font-mono text-xs uppercase tracking-wide text-dim">{agent.role}</p>
          </div>
        </div>

        <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
          <dt className="hud-label self-center">Now</dt>
          <dd className="flex items-center gap-2 text-star">
            <PixelIcon name={ACTION_ICON[agent.action]} className="text-accent" />
            <span>
              {ACTION_LABEL[agent.action]} <span className="text-dim">in</span> {getRoom(agent.room).name}
            </span>
          </dd>
          {feeling && (
            <>
              <dt className="hud-label self-center">Feels</dt>
              <dd className="text-star">{FEELING_LABEL[feeling]}</dd>
            </>
          )}
          <dt className="hud-label self-center">Goal</dt>
          <dd className="text-star">
            {GOAL_LABEL[agent.goal]}
            {agent.targetRoom !== agent.room && <span className="text-dim"> → {getRoom(agent.targetRoom).name}</span>}
          </dd>
        </dl>

        {/* Myśl: zwykły tekst z linią akcentu po lewej. Kursywa i cudzysłowy ozdobne zostały zastąpione
            podpisem źródła, bo dla gracza ważne jest, KTO to pomyślał: AI czy reguły. */}
        <figure className="border-l-2 border-accent pl-3">
          <blockquote className="text-sm leading-relaxed text-star">“{agent.thought}”</blockquote>
          <figcaption className="mt-2 flex items-center gap-2 font-mono text-[11px] uppercase tracking-wide text-dim">
            <PixelIcon name={fromAi ? "chip" : "routine"} className={fromAi ? "text-accent" : "text-dim"} />
            {fromAi ? "AI brain" : "Routine (rules)"}
          </figcaption>
        </figure>

        <div className="flex flex-col gap-2">
          <Need label="Mood" value={agent.mood} />
          {agent.organic && <Need label="Fatigue" value={agent.fatigue} invert />}
          {agent.organic && <Need label="Hunger" value={agent.hunger} invert />}
        </div>

        <div>
          <h3 className="hud-label">Relations</h3>
          {strongest.length === 0 ? (
            <p className="mt-2 text-xs text-dim">No close ties yet.</p>
          ) : (
            <ul aria-label="Relations" className="mt-2 flex flex-col gap-1.5 text-xs">
              {strongest.map((relation) => (
                // Przyjaźń = zielone serce, wrogość = czerwony piorun. Kolor to stan, więc zieleń/czerwień są tu na miejscu.
                <li key={relation.id} className="grid grid-cols-[14px_minmax(0,1fr)_auto_28px] items-center gap-2">
                  {relation.label === "friend" ? (
                    <PixelIcon name="heart" className="text-ok" />
                  ) : relation.label === "rival" ? (
                    <PixelIcon name="bolt" className="text-alert" />
                  ) : (
                    <span />
                  )}
                  <span className="truncate text-star">{relation.name}</span>
                  <span className="font-mono uppercase tracking-wide text-dim">{BOND_LABEL[relation.label]}</span>
                  <span className="text-right font-mono tabular-nums text-star">{relation.value}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3 className="hud-label">Memory</h3>
          {agent.memory.length === 0 ? (
            <p className="mt-2 text-xs text-dim">Nothing yet.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1.5 text-xs leading-relaxed text-star">
              {[...agent.memory].reverse().map((note, i) => (
                <li key={`${i}-${note}`} className="border-l border-line-strong pl-2">
                  {note}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
}
