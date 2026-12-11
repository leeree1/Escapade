"use client";

import { Cpu, Brain as BrainIcon, Pause, Play, SquareTerminal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getTerminalStatus, sendToAgent, type TerminalStatus } from "@/lib/agentTerminalApi";
import { cn } from "@/lib/cn";
import { type Brain, BrainUnavailableError, detectBrain, THINK_EVERY_TICKS } from "@/sim/brain";
import { tick } from "@/sim/engine";
import { createRng } from "@/sim/random";
import { createWorld, stationClock } from "@/sim/station";
import type { AgentId, Decision, World } from "@/sim/types";
import { AgentInspector } from "./AgentInspector";
import { AgentTerminal, type TerminalLine } from "./AgentTerminal";
import { GOAL_LABEL } from "./labels";
import { StationLog } from "./StationLog";
import { TownMap } from "./TownMap";

/** Jeden tick przy prędkości 1x (w ms). */
export const BASE_TICK_MS = 4000;
const SPEEDS = [1, 2, 4] as const;

export interface TerminalServices {
  getStatus: typeof getTerminalStatus;
  send: typeof sendToAgent;
}

const defaultTerminal: TerminalServices = { getStatus: getTerminalStatus, send: sendToAgent };

/** Pierwsza linijka terminala: czy Claude CLI działa, a jeśli nie, to dlaczego. */
function welcome(status: TerminalStatus | null): TerminalLine[] {
  if (!status) return [{ kind: "system", text: "Checking the local Claude Code CLI…" }];
  if (!status.available) return [{ kind: "error", text: `${status.message} They follow their routine.` }];
  if (status.cli && !status.cli.ok) return [{ kind: "error", text: `Check Claude CLI: ${status.cli.reason}` }];
  return [{ kind: "system", text: "Connected through the local Claude Code CLI. Talk to this resident or ask them to do something." }];
}

interface StationAliveProps {
  /** Do testów i Storybooka: gotowy mózg zamiast pytania serwera. */
  brain?: Brain;
  terminal?: TerminalServices;
  initialWorld?: World;
  seed?: number;
}

/**
 * Gra "Station Alive": mieszkańcy Kepler Town żyją sami, a gracz obserwuje i może z nimi rozmawiać.
 * Logika jest w czystych funkcjach (src/sim), a ten komponent robi tylko trzy rzeczy:
 * odpala tick co kilka sekund, czasem pyta mózg AI i rysuje wynik.
 */
export function StationAlive({ brain: brainProp, terminal = defaultTerminal, initialWorld, seed = 442 }: StationAliveProps) {
  const [world, setWorld] = useState<World>(() => initialWorld ?? createWorld());
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [selectedId, setSelectedId] = useState<AgentId | null>(null);
  const [brain, setBrain] = useState<Brain | null>(brainProp ?? null);
  const [notice, setNotice] = useState<string | null>(null);
  const [terminalStatus, setTerminalStatus] = useState<TerminalStatus | null>(null);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [histories, setHistories] = useState<Partial<Record<AgentId, TerminalLine[]>>>({});
  const sessions = useRef<Partial<Record<AgentId, string>>>({});
  // Najnowszy świat dla asynchronicznych odpowiedzi z terminala (żeby nie wysyłać starego zrzutu).
  const worldRef = useRef(world);
  useEffect(() => {
    worldRef.current = world;
  }, [world]);

  // Rzeczy, które nie są widokiem: ziarno losowości, decyzje AI czekające na następny tick, licznik kolejki.
  const rng = useRef(createRng(seed));
  const pending = useRef<Partial<Record<AgentId, Decision>>>({});
  const nextThinker = useRef(0);
  const thinking = useRef(false);

  // 1. Jaki mózg? Serwer mówi, czy ma klucz AI. Bez klucza: darmowe reguły.
  useEffect(() => {
    if (brainProp) return;
    let cancelled = false;
    detectBrain().then((detected) => {
      if (!cancelled) setBrain(detected);
    });
    return () => {
      cancelled = true;
    };
  }, [brainProp]);

  // 1b. Czy działa terminal agenta (lokalne Claude Code CLI)? Tylko na localhost w trybie dev.
  useEffect(() => {
    let cancelled = false;
    terminal.getStatus().then((status) => {
      if (!cancelled) setTerminalStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [terminal]);

  // 2. Pętla symulacji: tick co BASE_TICK_MS / speed, dopóki nie ma pauzy.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const overrides = pending.current;
      pending.current = {};
      setWorld((current) => tick(current, overrides, rng.current));
    }, BASE_TICK_MS / speed);
    return () => window.clearInterval(id);
  }, [running, speed]);

  // 3. Co kilka ticków jeden agent (po kolei) pyta mózg AI. Wynik zadziała w następnym ticku.
  useEffect(() => {
    if (!brain || brain.mode !== "ai" || world.tick === 0 || world.tick % THINK_EVERY_TICKS !== 0 || thinking.current) return;
    const agentId = world.agents[nextThinker.current % world.agents.length].id;
    nextThinker.current += 1;
    thinking.current = true;
    brain
      .think(world, agentId)
      .then((decision) => {
        if (decision) pending.current[agentId] = decision;
        setNotice(null);
      })
      .catch((error: unknown) => {
        setNotice(error instanceof BrainUnavailableError ? error.message : "The AI brain is unavailable. The crew follows routines.");
      })
      .finally(() => {
        thinking.current = false;
      });
  }, [brain, world]);

  function addLines(agentId: AgentId, ...lines: TerminalLine[]) {
    setHistories((current) => ({ ...current, [agentId]: [...(current[agentId] ?? welcome(terminalStatus)), ...lines] }));
  }

  function selectAgent(id: AgentId) {
    setSelectedId(id);
    setTerminalOpen(true);
  }

  // Wiadomość z terminala: Claude odpowiada w roli agenta, a jego decyzja zadziała w następnym ticku.
  async function sendFromTerminal(agentId: AgentId, message: string) {
    addLines(agentId, { kind: "input", text: message });
    if (!terminalStatus?.available) {
      addLines(agentId, { kind: "error", text: terminalStatus?.message ?? "The terminal is not ready yet." });
      return;
    }
    try {
      const result = await terminal.send({ agentId, message, sessionId: sessions.current[agentId], world: worldRef.current, token: terminalStatus.token });
      sessions.current[agentId] = result.sessionId;
      addLines(agentId, { kind: "reply", text: result.reply });
      if (result.decision) {
        pending.current[agentId] = result.decision;
        addLines(agentId, { kind: "system", text: `→ new goal: ${GOAL_LABEL[result.decision.goal]} (${result.decision.room})` });
      }
    } catch (error) {
      addLines(agentId, { kind: "error", text: `${error instanceof Error ? error.message : "Error."} They follow their routine.` });
    }
  }

  const selected = world.agents.find((a) => a.id === selectedId) ?? null;
  const aiMode = brain?.mode === "ai";

  return (
    <div className="flex min-h-screen items-center justify-center p-3 sm:p-6">
      <div className="game-frame w-full max-w-6xl overflow-hidden rounded-3xl">
        <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-neon/20 px-4 py-3">
          <div>
            <h1 className="neon-text font-heading text-lg leading-tight text-star">Station Alive</h1>
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-dim">Kepler Town</p>
          </div>
          <p className="font-mono text-sm text-neon" aria-label="Station time">
            {stationClock(world.tick)}
          </p>
          <p
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider",
              aiMode ? "border-plasma/60 text-plasma" : "border-neon/50 text-neon",
            )}
          >
            {aiMode ? <Cpu aria-hidden="true" size={12} /> : <BrainIcon aria-hidden="true" size={12} />}
            {brain === null ? "Brain: checking…" : aiMode ? "Brain: AI + rules" : "Brain: rules (free)"}
          </p>
          {terminalStatus?.available &&
            (terminalStatus.cli && !terminalStatus.cli.ok ? (
              // CLI nie działa: czerwony znaczek, a w dymku (title) dokładny powód.
              <p
                title={terminalStatus.cli.reason}
                className="inline-flex items-center gap-1.5 rounded-full border border-alert/60 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-alert"
              >
                <SquareTerminal aria-hidden="true" size={12} />
                Check Claude CLI
              </p>
            ) : (
              <p className="inline-flex items-center gap-1.5 rounded-full border border-ok/60 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-ok">
                <SquareTerminal aria-hidden="true" size={12} />
                Claude CLI {terminalStatus.cli?.ok ? `${terminalStatus.cli.version} ` : ""}ready
              </p>
            ))}

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-neon px-3 py-1.5 text-sm font-semibold text-void hover:bg-neon-strong"
            >
              {running ? <Pause aria-hidden="true" size={14} /> : <Play aria-hidden="true" size={14} />}
              {running ? "Pause" : "Play"}
            </button>
            <div role="group" aria-label="Speed" className="flex overflow-hidden rounded-lg border border-line">
              {SPEEDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={speed === value}
                  onClick={() => setSpeed(value)}
                  className={cn("px-2.5 py-1.5 font-mono text-xs", speed === value ? "bg-raised text-neon" : "text-dim hover:text-star")}
                >
                  {value}x
                </button>
              ))}
            </div>
          </div>
        </header>

        <div className="relative">
          <TownMap world={world} selectedId={selectedId} onSelect={selectAgent} running={running} tickMs={BASE_TICK_MS / speed} />
          {!selected && (
            <p className="pointer-events-none absolute bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-void/80 px-3 py-1 text-xs text-dim">
              Click a resident to read their thoughts and talk to them.
            </p>
          )}
        </div>

        {/* Pod mapą: "głowa" wybranego mieszkańca i jego terminal obok siebie, żeby nie zasłaniać miasteczka. */}
        {selected && (
          <div className="grid gap-3 border-t border-neon/20 p-3 lg:grid-cols-[300px_minmax(0,1fr)]">
            <AgentInspector agent={selected} onClose={() => setSelectedId(null)} />
            {terminalOpen ? (
              <AgentTerminal
                agent={selected}
                lines={histories[selected.id] ?? welcome(terminalStatus)}
                onSend={(message) => sendFromTerminal(selected.id, message)}
                onClose={() => setTerminalOpen(false)}
              />
            ) : (
              <button
                type="button"
                onClick={() => setTerminalOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 self-start rounded-xl border border-ok/50 bg-void/90 px-3 py-2 font-mono text-xs text-ok hover:bg-raised"
              >
                <SquareTerminal aria-hidden="true" size={14} />
                Open terminal
              </button>
            )}
          </div>
        )}
        {notice && (
          <p role="status" className="border-t border-warn/40 bg-warn/10 px-4 py-2 text-xs text-warn">
            {notice}
          </p>
        )}
        <div className="border-t border-neon/20">
          <StationLog entries={world.log} />
        </div>
      </div>
    </div>
  );
}
