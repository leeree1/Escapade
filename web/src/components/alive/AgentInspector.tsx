import { Brain, Cpu, X } from "lucide-react";
import { Person } from "./Person";
import { cn } from "@/lib/cn";
import { getRoom } from "@/sim/station";
import type { Agent } from "@/sim/types";
import { ACTION_LABEL, GOAL_LABEL } from "./labels";

function Need({ label, value: raw, invert = false }: { label: string; value: number; invert?: boolean }) {
  const value = Math.round(raw);
  // Dla nastroju dużo = dobrze, dla zmęczenia i głodu dużo = źle.
  const bad = invert ? value > 65 : value < 35;
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-14 font-mono uppercase tracking-wider text-dim">{label}</span>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="h-2 flex-1 overflow-hidden rounded-full border border-line bg-void"
      >
        <div className={cn("h-full rounded-full transition-[width] duration-700", bad ? "bg-alert" : "bg-ok")} style={{ width: `${value}%` }} />
      </div>
      <span className="w-7 text-right font-mono text-star">{value}</span>
    </div>
  );
}

interface AgentInspectorProps {
  agent: Agent;
  onClose: () => void;
}

/** "Głowa" agenta: co robi, czego chce, co myśli i co pamięta. */
export function AgentInspector({ agent, onClose }: AgentInspectorProps) {
  const SourceIcon = agent.source === "ai" ? Cpu : Brain;
  return (
    <aside aria-label={`Thoughts of ${agent.name}`} className="glass animate-rise flex flex-col gap-3 rounded-2xl p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-14 w-14 shrink-0 items-end justify-center overflow-hidden rounded-full bg-raised ring-2" style={{ ["--tw-ring-color" as string]: agent.look.accent }}>
          <Person look={agent.look} size={60} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-sm text-star">{agent.name}</h2>
          <p className="font-mono text-[11px] uppercase text-dim">{agent.role}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-dim hover:bg-raised hover:text-star">
          <X aria-hidden="true" size={16} />
        </button>
      </div>

      <p className="text-sm text-dim">
        Now: <span className="text-star">{ACTION_LABEL[agent.action]}</span> in <span className="text-star">{getRoom(agent.room).name}</span>
        <br />
        Goal: <span className="text-star">{GOAL_LABEL[agent.goal]}</span>
        {agent.targetRoom !== agent.room && <> → {getRoom(agent.targetRoom).name}</>}
      </p>

      <blockquote className="rounded-xl border border-plasma/40 bg-void/60 px-3 py-2 text-sm italic text-star">
        “{agent.thought}”
        <footer className="mt-1 flex items-center gap-1 font-mono text-[10px] not-italic uppercase tracking-wider text-dim">
          <SourceIcon aria-hidden="true" size={11} className={agent.source === "ai" ? "text-plasma" : "text-neon"} />
          {agent.source === "ai" ? "AI brain" : "Routine (rules)"}
        </footer>
      </blockquote>

      <div className="space-y-1.5">
        <Need label="Mood" value={agent.mood} />
        {agent.organic && <Need label="Fatigue" value={agent.fatigue} invert />}
        {agent.organic && <Need label="Hunger" value={agent.hunger} invert />}
      </div>

      <div>
        <h3 className="font-mono text-[10px] uppercase tracking-widest text-dim">Memory</h3>
        {agent.memory.length === 0 ? (
          <p className="mt-1 text-xs text-dim">Nothing yet.</p>
        ) : (
          <ul className="mt-1 space-y-1 text-xs text-star">
            {[...agent.memory].reverse().map((note, i) => (
              <li key={`${i}-${note}`} className="border-l-2 border-line pl-2">
                {note}
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
