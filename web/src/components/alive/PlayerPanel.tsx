"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { activeWishes, ITEM_IDS, LEVEL_XP, levelProgress, MAX_LEVEL, SHOP } from "@/sim/career";
import { JOBS, PLAYER_ID, PRONOUN_FORMS, TRAITS } from "@/sim/character";
import { taskWhere } from "@/sim/game";
import { feelingOf } from "@/sim/mood";
import { QUEUE_MAX, type TaskInput } from "@/sim/player";
import { getRoom } from "@/sim/station";
import type { ItemId, World } from "@/sim/types";
import { Need } from "./AgentInspector";
import { ACTION_ICON, ACTION_LABEL, FEELING_LABEL, TASK_ICON, TASK_LABEL } from "./labels";
import { Person } from "./Person";
import { PixelIcon, type PixelIconName } from "./PixelIcon";

interface PlayerPanelProps {
  world: World;
  onQueue: (task: TaskInput) => void;
  onCancel: (index: number) => void;
  onBuy: (item: ItemId) => void;
}

type Tab = "life" | "career" | "wishes";
const TABS: { id: Tab; label: string }[] = [
  { id: "life", label: "Life" },
  { id: "career", label: "Career" },
  { id: "wishes", label: "Wishes" },
];

/** Szybkie zadania: to, co w Simsach klika się na obiektach. Rozmowy są w panelu mieszkańca, spacer to klik w pokój. */
const QUICK: { task: TaskInput; label: string; icon: PixelIconName }[] = [
  { task: { kind: "eat" }, label: "Eat", icon: "eating" },
  { task: { kind: "work" }, label: "Work", icon: "working" },
  { task: { kind: "relax" }, label: "Relax", icon: "fun" },
  { task: { kind: "shower" }, label: "Shower", icon: "drop" },
  { task: { kind: "sleep" }, label: "Sleep", icon: "sleeping" },
];

/**
 * Panel gracza w trzech zakładkach, żeby nie zasypać ekranu: Życie (potrzeby + kolejka),
 * Kariera (poziom, kredyty, sklep) i Życzenia (małe cele z nagrodą).
 */
export function PlayerPanel({ world, onQueue, onCancel, onBuy }: PlayerPanelProps) {
  const [tab, setTab] = useState<Tab>("life");
  const player = world.player;
  const me = world.agents.find((a) => a.id === PLAYER_ID);
  if (!player || !me) return null;
  const full = player.queue.length >= QUEUE_MAX;

  return (
    <section aria-label={`Your character: ${me.name}`} className="hud-panel animate-rise flex flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <span className="flex h-12 w-12 shrink-0 items-end justify-center overflow-hidden rounded-hud border-b-2 bg-raised" style={{ borderBottomColor: me.look.accent }}>
          <Person look={me.look} size={52} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 truncate text-base font-semibold leading-tight text-star">
            <PixelIcon name="marker" className="text-accent" />
            {me.name}
          </h2>
          <p className="mt-1 truncate font-mono text-xs uppercase tracking-wide text-dim">
            {me.role} · {FEELING_LABEL[feelingOf(me, world.event, world.tick)]}
          </p>
        </div>
        <p className="flex items-center gap-1.5 font-mono text-sm tabular-nums text-accent" aria-label="Credits">
          <PixelIcon name="coin" />
          {Math.floor(player.credits)}
        </p>
      </header>

      <div role="tablist" aria-label="Player panel" className="flex border-b border-line">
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
        {tab === "life" && (
          <>
            <p className="flex items-center gap-2 text-sm text-star">
              <PixelIcon name={ACTION_ICON[me.action]} className="text-accent" />
              <span>
                {ACTION_LABEL[me.action]} <span className="text-dim">in</span> {getRoom(me.room).name}
              </span>
            </p>
            <div className="flex flex-col gap-2">
              <Need label="Mood" value={me.mood} />
              <Need label="Energy" value={100 - me.fatigue} />
              <Need label="Food" value={100 - me.hunger} />
              <Need label="Social" value={player.needs.social} />
              <Need label="Fun" value={player.needs.fun} />
              <Need label="Hygiene" value={player.needs.hygiene} />
            </div>

            <div>
              <h3 className="hud-label">Do next</h3>
              <div className="mt-2 grid grid-cols-5 gap-1.5">
                {QUICK.map(({ task, label, icon }) => (
                  <button
                    key={label}
                    type="button"
                    disabled={full}
                    onClick={() => onQueue(task)}
                    className="press flex flex-col items-center gap-1.5 rounded-hud border border-line bg-hull py-2 font-mono text-[11px] text-star hover:border-line-strong hover:bg-raised disabled:opacity-40"
                  >
                    <PixelIcon name={icon} className="text-accent" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="hud-label">
                Queue · {player.queue.length}/{QUEUE_MAX}
              </h3>
              {player.queue.length === 0 ? (
                <p className="mt-2 text-xs text-dim">Empty. {me.name} follows {PRONOUN_FORMS[player.pronouns].possessive} own routine. Click a room on the map to walk there.</p>
              ) : (
                <ol aria-label="Task queue" className="mt-2 flex flex-col gap-1">
                  {player.queue.map((task, i) => (
                    <li
                      key={`${i}-${task.kind}`}
                      className={cn("flex items-center gap-2 rounded-hud border px-2 py-1.5 text-xs", i === 0 ? "border-accent/60 bg-accent/10 text-star" : "border-line text-dim")}
                    >
                      <PixelIcon name={TASK_ICON[task.kind]} className={i === 0 ? "text-accent" : undefined} />
                      <span className="min-w-0 flex-1 truncate">
                        {task.kind === "social" ? capitalize(task.act) : TASK_LABEL[task.kind]}
                        {(task.kind === "go" || task.kind === "social") && <span className="text-dim"> · {taskWhere(world, task)}</span>}
                      </span>
                      {i === 0 && <span className="font-mono text-[10px] uppercase tracking-wide text-accent">now</span>}
                      <button type="button" onClick={() => onCancel(i)} aria-label={`Cancel ${task.kind === "social" ? task.act : task.kind}`} className="press rounded-hud p-1 text-dim hover:bg-raised hover:text-star">
                        <PixelIcon name="close" scale={1} />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </>
        )}

        {tab === "career" && (
          <>
            <div>
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm font-semibold text-star">{me.role}</h3>
                <span className="font-mono text-xs text-dim">
                  Level {player.level}/{MAX_LEVEL}
                </span>
              </div>
              <p className="mt-1 text-xs text-dim">
                Works in the {getRoom(JOBS[player.job].room).name}. Shifts pay {1 + player.level} credits every 10 minutes.
              </p>
              <div role="progressbar" aria-label="Career progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(levelProgress(player.xp) * 100)} className="mt-3 h-2.5 bg-raised">
                <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${levelProgress(player.xp) * 100}%` }} />
              </div>
              <p className="mt-1 font-mono text-[11px] text-dim">
                {player.level >= MAX_LEVEL ? "Top of the career." : `${Math.floor(player.xp)} / ${LEVEL_XP[player.level]} XP to the next level`}
              </p>
              <p className="mt-3 text-xs text-dim">Traits: {player.traits.map((t) => TRAITS[t].label).join(", ") || "none"}</p>
            </div>
            <div>
              <h3 className="hud-label">Habitat shop</h3>
              <ul className="mt-2 flex flex-col gap-1.5">
                {ITEM_IDS.map((id) => {
                  const item = SHOP[id];
                  const owned = player.owned.includes(id);
                  const short = player.credits < item.price;
                  return (
                    <li key={id} className="flex items-center gap-3 rounded-hud border border-line px-2.5 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-star">{item.name}</p>
                        <p className="text-xs leading-snug text-dim">{item.description}</p>
                      </div>
                      {owned ? (
                        <span className="flex items-center gap-1 font-mono text-xs text-ok">
                          <PixelIcon name="check" />
                          Owned
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={short}
                          onClick={() => onBuy(id)}
                          aria-label={`Buy ${item.name} for ${item.price} credits`}
                          className="press inline-flex h-7 shrink-0 items-center gap-1.5 rounded-hud border border-line px-2 font-mono text-xs tabular-nums text-accent hover:border-accent disabled:cursor-not-allowed disabled:text-dim disabled:opacity-60"
                        >
                          <PixelIcon name="coin" />
                          {item.price}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        )}

        {tab === "wishes" && (
          <div>
            <h3 className="hud-label">Current wishes</h3>
            {activeWishes(player).length === 0 ? (
              <p className="mt-2 text-sm text-star">Every wish fulfilled. Life is good on Kepler Town.</p>
            ) : (
              <ul aria-label="Wishes" className="mt-2 flex flex-col gap-1.5">
                {activeWishes(player).map((wish) => (
                  <li key={wish.id} className="flex items-center gap-2 rounded-hud border border-line px-2.5 py-2 text-sm text-star">
                    <PixelIcon name="star" className="text-accent" />
                    <span className="flex-1">{wish.text}</span>
                    <span className="flex items-center gap-1 font-mono text-xs text-dim">
                      +{wish.reward}
                      <PixelIcon name="coin" scale={1} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 font-mono text-[11px] text-dim">Fulfilled: {player.wishesDone.length}</p>
          </div>
        )}
      </div>
    </section>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
