"use client";

import { type ReactNode, useState } from "react";
import { cn } from "@/lib/cn";
import { currentStep, dayOf, knownTopics, planClock, planMinute, scoreMemories, situationQuery } from "@/sim/mind";
import { feelingOf } from "@/sim/mood";
import { PERSONAS } from "@/sim/personas";
import { relationsOf } from "@/sim/relations";
import { getRoom, stationClock } from "@/sim/station";
import type { Agent, CrewId, MemoryKind, MemoryRecord, World } from "@/sim/types";
import { Need } from "./AgentInspector";
import { ACTION_ICON, ACTION_LABEL, BOND_LABEL, FEELING_LABEL } from "./labels";
import { Person } from "./Person";
import { PixelIcon, type PixelIconName } from "./PixelIcon";

type Tab = "mind" | "plan" | "memory" | "about";
const TABS: { id: Tab; label: string }[] = [
  { id: "mind", label: "Mind" },
  { id: "plan", label: "Plan" },
  { id: "memory", label: "Memory" },
  { id: "about", label: "About" },
];

const KIND_ICON: Record<MemoryKind, PixelIconName> = {
  observation: "idle",
  conversation: "chatting",
  reflection: "bulb",
  plan: "book",
};

const KIND_LABEL: Record<MemoryKind, string> = {
  observation: "saw",
  conversation: "talk",
  reflection: "insight",
  plan: "plan",
};

interface MindPanelProps {
  world: World;
  agent: Agent & { id: CrewId };
  onClose: () => void;
  /** Dodatkowe przyciski pod nagłówkiem (np. interakcje gracza). */
  actions?: ReactNode;
}

/** Ważność 1-10 jako kratki: jedno spojrzenie mówi, czy wspomnienie jest błahe, czy ważne. */
function Importance({ value }: { value: number }) {
  return (
    <span role="meter" aria-label="Importance" aria-valuemin={1} aria-valuemax={10} aria-valuenow={value} className="flex h-1.5 w-[38px] shrink-0 gap-px">
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={cn("flex-1", i < value ? (value >= 6 ? "bg-accent" : "bg-star/60") : "bg-raised")} />
      ))}
    </span>
  );
}

function MemoryRow({ memory }: { memory: MemoryRecord }) {
  return (
    <li className="grid grid-cols-[36px_minmax(0,1fr)] gap-2 text-xs leading-relaxed">
      <span className="font-mono tabular-nums text-dim">{stationClock(memory.tick)}</span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wide text-dim">
          <PixelIcon name={KIND_ICON[memory.kind]} className={memory.kind === "reflection" ? "text-accent" : "text-dim"} />
          {KIND_LABEL[memory.kind]}
          <Importance value={memory.importance} />
          {memory.source === "ai" && <span className="text-accent">· Claude</span>}
        </span>
        <span className="text-star">{memory.text}</span>
      </span>
    </li>
  );
}

/** Pasek jednej składowej wyniku wyszukiwania (0-1). */
function Part({ label, value }: { label: string; value: number }) {
  return (
    <span className="flex items-center gap-1" title={`${label} ${value.toFixed(2)}`}>
      <span className="w-6 text-dim">{label}</span>
      <span className="h-1.5 w-10 bg-raised">
        <span className="block h-full bg-accent/80" style={{ width: `${Math.round(value * 100)}%` }} />
      </span>
    </span>
  );
}

/**
 * "Umysł" mieszkańca: to, co w GARP i w pracy Generative Agents dzieje się w głowie agenta.
 * Mind: co teraz myśli i co mu przychodzi do głowy (wyszukiwanie z wynikami), refleksje.
 * Plan: plan dnia z bieżącym krokiem i zmianami. Memory: strumień pamięci. About: osobowość i relacje.
 */
export function MindPanel({ world, agent, onClose, actions }: MindPanelProps) {
  const [tab, setTab] = useState<Tab>("mind");
  const mind = world.minds?.[agent.id];
  const persona = PERSONAS[agent.id];
  const feeling = feelingOf(agent, world.event, world.tick);
  const step = mind ? currentStep(mind, world.tick) : null;
  const onMind = mind ? scoreMemories(mind, situationQuery(world, agent), world.tick).slice(0, 3) : [];
  const reflections = mind ? mind.memories.filter((m) => m.kind === "reflection").slice(-4).reverse() : [];
  const stream = mind ? mind.memories.filter((m) => m.kind !== "plan").slice(-14).reverse() : [];
  const topics = mind ? knownTopics(mind).slice(0, 6) : [];
  const now = planMinute(world.tick);
  const planToday = mind && mind.planDay === dayOf(world.tick);
  const relations = relationsOf(world, agent.id)
    .filter((r) => r.value !== 0)
    .slice(0, 5);

  return (
    <section aria-label={`Mind of ${agent.name}`} className="hud-panel animate-rise flex flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <span className="flex h-12 w-12 shrink-0 items-end justify-center overflow-hidden rounded-hud border-b-2 bg-raised" style={{ borderBottomColor: agent.look.accent }}>
          <Person look={agent.look} size={52} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold leading-tight text-star">{agent.name}</h2>
          <p className="mt-1 truncate font-mono text-xs uppercase tracking-wide text-dim">
            {agent.role} · {FEELING_LABEL[feeling]}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="press -mr-1 self-start rounded-hud p-1.5 text-dim hover:bg-raised hover:text-star">
          <PixelIcon name="close" />
        </button>
      </header>

      {actions && <div className="border-b border-line p-3">{actions}</div>}

      <div role="tablist" aria-label="Mind panel" className="flex border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "press flex-1 border-b-2 py-2 font-display text-[8px] leading-[8px] uppercase tracking-wider",
              tab === t.id ? "border-accent text-accent" : "border-transparent text-dim hover:text-star",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="flex flex-col gap-4 p-4">
        {tab === "mind" && (
          <>
            <p className="flex items-center gap-2 text-sm text-star">
              <PixelIcon name={ACTION_ICON[agent.action]} className="text-accent" />
              <span>
                {ACTION_LABEL[agent.action]} <span className="text-dim">in</span> {getRoom(agent.room).name}
              </span>
            </p>
            <figure className="border-l-2 border-accent pl-3">
              <blockquote className="text-sm leading-relaxed text-star">“{agent.thought}”</blockquote>
              {step && (
                <figcaption className="mt-2 font-mono text-[11px] uppercase tracking-wide text-dim">
                  Plan now: <span className="normal-case tracking-normal text-star">{step.label}</span>
                </figcaption>
              )}
            </figure>

            <div>
              <h3 className="hud-label">On their mind</h3>
              <p className="mt-1 text-[11px] text-dim">Top memories for this moment: recency + importance + relevance.</p>
              {onMind.length === 0 ? (
                <p className="mt-2 text-xs text-dim">Nothing yet. Memories start when they wake up.</p>
              ) : (
                <ol aria-label="Retrieved memories" className="mt-2 flex flex-col gap-2">
                  {onMind.map((r) => (
                    <li key={r.memory.id} className="rounded-hud border border-line bg-void/40 p-2 text-xs">
                      <p className="text-star">{r.memory.text}</p>
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] uppercase">
                        <Part label="Rec" value={r.recency} />
                        <Part label="Imp" value={r.importance} />
                        <Part label="Rel" value={r.relevance} />
                        <span className="ml-auto tabular-nums text-accent">{r.score.toFixed(2)}</span>
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div>
              <h3 className="hud-label">Reflections</h3>
              {reflections.length === 0 ? (
                <p className="mt-2 text-xs text-dim">No insights yet. They come after enough important memories.</p>
              ) : (
                <ul aria-label="Reflections" className="mt-2 flex flex-col gap-2">
                  {reflections.map((m) => (
                    <MemoryRow key={m.id} memory={m} />
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Need label="Mood" value={agent.mood} />
              {agent.organic && <Need label="Fatigue" value={agent.fatigue} invert />}
              {agent.organic && <Need label="Hunger" value={agent.hunger} invert />}
            </div>
          </>
        )}

        {tab === "plan" &&
          (!planToday || !mind ? (
            <p className="text-xs text-dim">{agent.action === "sleeping" ? "Asleep. They plan the day right after waking up." : "No plan for today yet."}</p>
          ) : (
            <div>
              <h3 className="hud-label flex items-center gap-2">
                Today
                <span className={cn("normal-case tracking-normal", mind.planSource === "ai" ? "text-accent" : "text-dim")}>
                  {mind.planSource === "ai" ? "· planned by Claude" : "· planned by rules"}
                </span>
              </h3>
              <ol aria-label="Daily plan" className="mt-2 flex flex-col gap-1">
                {mind.plan.map((s, i) => {
                  const next = mind.plan[i + 1];
                  const active = s.at <= now && (!next || next.at > now);
                  return (
                    <li
                      key={`${s.at}-${i}`}
                      aria-current={active ? "step" : undefined}
                      className={cn(
                        "grid grid-cols-[40px_minmax(0,1fr)] gap-2 border-l-2 py-0.5 pl-2 text-xs",
                        active ? "border-accent text-star" : s.at < now ? "border-transparent text-dim" : "border-transparent text-star/80",
                      )}
                    >
                      <span className="font-mono tabular-nums text-dim">{planClock(s.at)}</span>
                      <span className="flex min-w-0 items-start gap-1.5">
                        {s.with && <PixelIcon name={s.done ? "check" : "heart"} className={cn("mt-0.5 shrink-0", s.done ? "text-ok" : "text-accent")} />}
                        <span className={cn(s.done && "line-through")}>{s.label}</span>
                        {s.revised && <span className="ml-auto shrink-0 font-mono text-[10px] uppercase text-accent">changed</span>}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}

        {tab === "memory" && (
          <>
            <div>
              <h3 className="hud-label">Memory stream</h3>
              {stream.length === 0 ? (
                <p className="mt-2 text-xs text-dim">Nothing yet.</p>
              ) : (
                <ul aria-label="Memory stream" className="mt-2 flex flex-col gap-2">
                  {stream.map((m) => (
                    <MemoryRow key={m.id} memory={m} />
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="hud-label">Knows about</h3>
              {topics.length === 0 ? (
                <p className="mt-2 text-xs text-dim">No news yet.</p>
              ) : (
                <ul aria-label="Known news" className="mt-2 flex flex-col gap-1 text-xs text-star">
                  {topics.map((m) => (
                    <li key={m.topic} className="border-l border-line-strong pl-2">
                      {m.fact}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        {tab === "about" && (
          <>
            <ul aria-label="Traits" className="flex flex-wrap gap-1.5">
              {persona.traits.map((t) => (
                <li key={t} className="rounded-hud border border-line px-1.5 py-0.5 font-mono text-[11px] text-star">
                  {t}
                </li>
              ))}
            </ul>
            <p className="text-sm leading-relaxed text-star">{persona.backstory}</p>
            <div>
              <h3 className="hud-label">Life goals</h3>
              <ul className="mt-2 flex flex-col gap-1 text-xs text-star">
                {persona.goals.map((g) => (
                  <li key={g} className="flex items-start gap-2">
                    <PixelIcon name="star" className="mt-0.5 text-accent" />
                    {g}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="hud-label">Relations</h3>
              {relations.length === 0 ? (
                <p className="mt-2 text-xs text-dim">No close ties yet.</p>
              ) : (
                <ul aria-label="Relations" className="mt-2 flex flex-col gap-1.5 text-xs">
                  {relations.map((r) => (
                    <li key={r.id} className="grid grid-cols-[14px_minmax(0,1fr)_auto_28px] items-center gap-2">
                      {r.label === "friend" ? <PixelIcon name="heart" className="text-ok" /> : r.label === "rival" ? <PixelIcon name="bolt" className="text-alert" /> : <span />}
                      <span className="truncate text-star">{r.name}</span>
                      <span className="font-mono uppercase tracking-wide text-dim">{BOND_LABEL[r.label]}</span>
                      <span className="text-right font-mono tabular-nums text-star">{r.value}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
