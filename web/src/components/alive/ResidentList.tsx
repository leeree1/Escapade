import { currentStep } from "@/sim/mind";
import { taskLabel } from "@/sim/projects";
import { getRoom } from "@/sim/station";
import type { AgentId, World } from "@/sim/types";
import { ACTION_ICON, ACTION_LABEL } from "./labels";
import { Person } from "./Person";
import { PixelIcon } from "./PixelIcon";

interface ResidentListProps {
  world: World;
  onSelect: (id: AgentId) => void;
}

/** Lista mieszkańców obok mapy: kto co robi i co ma teraz w planie. Klik otwiera jego umysł. */
export function ResidentList({ world, onSelect }: ResidentListProps) {
  const crew = world.agents;
  return (
    <section aria-labelledby="residents" className="flex flex-col">
      <header className="flex items-baseline justify-between border-b border-line px-4 py-3">
        <h2 id="residents" className="hud-label">
          Residents · {crew.length}
        </h2>
        <p className="font-mono text-[11px] text-dim">Click to read a mind</p>
      </header>
      <ul className="flex flex-col">
        {crew.map((agent) => {
          const mind = world.minds?.[agent.id];
          const step = mind ? currentStep(mind, world.tick) : null;
          const task = taskLabel(world, agent);
          return (
            <li key={agent.id}>
              <button
                type="button"
                onClick={() => onSelect(agent.id)}
                className="press grid w-full grid-cols-[28px_minmax(0,1fr)] items-center gap-3 border-b border-line/60 px-4 py-1.5 text-left hover:bg-raised"
              >
                <span className="flex h-7 w-7 items-end justify-center overflow-hidden rounded-hud bg-raised">
                  <Person look={agent.look} size={30} />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-sm text-star">
                    <span className="truncate">{agent.name}</span>
                    <PixelIcon name={ACTION_ICON[agent.action]} className="ml-auto shrink-0 text-dim" />
                  </span>
                  <span className="block truncate font-mono text-[11px] text-dim">
                    {agent.speech ? `“${agent.speech}”` : task ? task : step ? step.label : `${ACTION_LABEL[agent.action]} · ${getRoom(agent.room).name}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
