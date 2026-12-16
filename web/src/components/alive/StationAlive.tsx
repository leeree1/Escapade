"use client";

import { useEffect, useRef, useState } from "react";
import { getTerminalStatus, sendToAgent, type TerminalStatus } from "@/lib/agentTerminalApi";
import { cn } from "@/lib/cn";
import { type Brain, BrainUnavailableError, detectBrain, THINK_EVERY_TICKS } from "@/sim/brain";
import { stepGame } from "@/sim/game";
import { EVENT_TITLE, isActive } from "@/sim/events";
import { createRng } from "@/sim/random";
import { createWorld, stationClock } from "@/sim/station";
import { addMinds } from "@/sim/mind";
import { applyCommand, type Command, describeCommand, respondByRules } from "@/sim/commands";
import { addTown, cancelTask, taskLabel } from "@/sim/projects";
import { applyMindResult, nextMindJob } from "@/sim/mindJobs";
import { askMind } from "@/lib/mindApi";
import type { AgentId, CrewId, Decision, World } from "@/sim/types";
import { AgentTerminal, type TerminalLine } from "./AgentTerminal";
import { EVENT_ICON, GOAL_LABEL } from "./labels";
import { PixelIcon } from "./PixelIcon";
import { MindPanel } from "./MindPanel";
import { ResidentList } from "./ResidentList";
import { StationLog } from "./StationLog";
import { TownView } from "./TownView";

/** Jeden tick przy prędkości 1x (w ms). */
export const BASE_TICK_MS = 4000;
const SPEEDS = [1, 2, 4] as const;
/** Najmniejsza przerwa między pytaniami do Claude o umysły (plan, refleksja, dialog). CLI odpowiada kilka sekund. */
export const MIND_GAP_MS = 6000;
/** Po tylu błędach z rzędu umysły wracają na same reguły. */
const MIND_MAX_ERRORS = 3;

export interface TerminalServices {
  getStatus: typeof getTerminalStatus;
  send: typeof sendToAgent;
}

const defaultTerminal: TerminalServices = { getStatus: getTerminalStatus, send: sendToAgent };

const HINT = "Try: build a new room · make a statue in the park · talk to Sato · eliminate Kral";

/** Czy terminal może pytać Claude CLI. Bez tego odpowiadają darmowe reguły (respondByRules). */
function claudeReady(status: TerminalStatus | null): status is Extract<TerminalStatus, { available: true }> {
  return Boolean(status?.available && status.cli?.ok !== false);
}

/** Pierwsze linijki terminala: czy Claude CLI działa (a jeśli nie, to dlaczego) i przykłady poleceń. */
function welcome(status: TerminalStatus | null): TerminalLine[] {
  const hint: TerminalLine = { kind: "system", text: HINT };
  if (!status) return [{ kind: "system", text: "Checking the local Claude Code CLI…" }, hint];
  if (!status.available) return [{ kind: "system", text: `${status.message} Simple commands still work (rules).` }, hint];
  if (status.cli && !status.cli.ok) return [{ kind: "error", text: `Check Claude CLI: ${status.cli.reason} Simple commands still work (rules).` }, hint];
  return [{ kind: "system", text: "Connected through the local Claude Code CLI. Talk to this resident or ask them to do something." }, hint];
}

interface StationAliveProps {
  /** Do testów i Storybooka: gotowy mózg zamiast pytania serwera. */
  brain?: Brain;
  terminal?: TerminalServices;
  initialWorld?: World;
  seed?: number;
  /** Wołane po każdej zmianie świata (gra zapisuje wtedy stan w localStorage). */
  onWorldChange?: (world: World) => void;
  /** Przycisk "New game" w nagłówku. */
  onNewGame?: () => void;
}

/**
 * Gra "Station Alive": mieszkańcy Kepler Town żyją sami, a gracz obserwuje i może z nimi rozmawiać.
 * Logika jest w czystych funkcjach (src/sim), a ten komponent robi tylko trzy rzeczy:
 * odpala tick co kilka sekund, czasem pyta mózg AI i rysuje wynik.
 */
export function StationAlive({ brain: brainProp, terminal = defaultTerminal, initialWorld, seed = 442, onWorldChange, onNewGame }: StationAliveProps) {
  const [world, setWorld] = useState<World>(() => addTown(initialWorld ?? addMinds(createWorld())));
  const [confirmReset, setConfirmReset] = useState(false);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [selectedId, setSelectedId] = useState<AgentId | null>(null);
  const [brain, setBrain] = useState<Brain | null>(brainProp ?? null);
  const [notice, setNotice] = useState<string | null>(null);
  // Umysły: "rules" = za darmo i zawsze; "claude" = czasem plan/refleksja/dialog przez lokalne Claude CLI.
  const [mindMode, setMindMode] = useState<"rules" | "claude">("rules");
  const mindDone = useRef(new Set<string>());
  const mindBusy = useRef(false);
  const mindLast = useRef(0);
  const mindErrors = useRef(0);
  const [terminalStatus, setTerminalStatus] = useState<TerminalStatus | null>(null);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [histories, setHistories] = useState<Partial<Record<AgentId, TerminalLine[]>>>({});
  const sessions = useRef<Partial<Record<AgentId, string>>>({});
  // Najnowszy świat dla asynchronicznych odpowiedzi z terminala (żeby nie wysyłać starego zrzutu).
  const worldRef = useRef(world);
  useEffect(() => {
    worldRef.current = world;
  }, [world]);

  // Zapis gry: rodzic dostaje każdy nowy świat (ref, żeby nowa funkcja z rodzica nie restartowała efektu).
  const onWorldChangeRef = useRef(onWorldChange);
  useEffect(() => {
    onWorldChangeRef.current = onWorldChange;
  }, [onWorldChange]);
  useEffect(() => {
    onWorldChangeRef.current?.(world);
  }, [world]);

  // Klawiatura: spacja = pauza, 1/2/3 = prędkość x1/x2/x4. Nie przechwytujemy pisania w polach tekstowych.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, button, [contenteditable]")) return;
      if (event.key === " ") {
        event.preventDefault();
        setRunning((r) => !r);
      }
      const speedIndex = ["1", "2", "3"].indexOf(event.key);
      if (speedIndex >= 0) setSpeed(SPEEDS[speedIndex]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
      setWorld((current) => stepGame(current, overrides, rng.current));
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

  // 4. Umysły przez Claude (tylko gdy gracz włączy): jedno zadanie naraz, nie częściej niż co MIND_GAP_MS,
  //    każde najwyżej raz (klucz w mindDone). Wynik to czysty reducer; błąd = zostają wyniki reguł.
  useEffect(() => {
    const token = terminalStatus?.available ? terminalStatus.token : null;
    if (mindMode !== "claude" || !token || mindBusy.current || Date.now() - mindLast.current < MIND_GAP_MS) return;
    const job = nextMindJob(world, mindDone.current);
    if (!job) return;
    mindDone.current.add(job.key);
    mindBusy.current = true;
    mindLast.current = Date.now();
    askMind(job.request, token)
      .then((result) => {
        mindErrors.current = 0;
        setWorld((current) => applyMindResult(current, job, result));
      })
      .catch((error: unknown) => {
        mindErrors.current += 1;
        if (mindErrors.current >= MIND_MAX_ERRORS) {
          setMindMode("rules");
          setNotice(`Claude minds paused: ${error instanceof Error ? error.message : "error"}. Minds run on rules.`);
        }
      })
      .finally(() => {
        mindBusy.current = false;
      });
  }, [world, mindMode, terminalStatus]);

  function addLines(agentId: CrewId, ...lines: TerminalLine[]) {
    setHistories((current) => ({ ...current, [agentId]: [...(current[agentId] ?? welcome(terminalStatus)), ...lines] }));
  }

  function selectAgent(id: AgentId) {
    setSelectedId(id);
    // Najpierw umysł mieszkańca, a terminal (rozmowa przez Claude) na życzenie.
    setTerminalOpen(false);
  }

  /**
   * Akcja z terminala (budowa, rozmowa, eliminacja): czysty reducer applyCommand.
   * Wynik liczymy najpierw na najnowszym świecie (do komunikatu), a potem ten sam reducer idzie do setWorld.
   */
  function runCommand(agentId: CrewId, command: Command) {
    const outcome = applyCommand(worldRef.current, agentId, command, "player");
    if (!outcome.ok) {
      addLines(agentId, { kind: "error", text: `✗ ${describeCommand(command, worldRef.current)}: ${outcome.message}` });
      return;
    }
    worldRef.current = outcome.world;
    setWorld((current) => applyCommand(current, agentId, command, "player").world);
    addLines(agentId, { kind: "system", text: `→ ${outcome.message}` });
  }

  /** Odpowiedź modelu albo reguł: tekst do terminala, potem akcja w grze albo nowy cel na następny tick. */
  function handleReply(agentId: CrewId, result: { reply: string; command: Command | null; decision: Decision | null }) {
    addLines(agentId, { kind: "reply", text: result.reply });
    if (result.command) runCommand(agentId, result.command);
    else if (result.decision) {
      pending.current[agentId] = result.decision;
      addLines(agentId, { kind: "system", text: `→ new goal: ${GOAL_LABEL[result.decision.goal]} (${result.decision.room})` });
    }
  }

  // Wiadomość z terminala: Claude odpowiada w roli agenta i wybiera akcję. Bez Claude (albo po błędzie) odpowiadają reguły.
  async function sendFromTerminal(agentId: CrewId, message: string) {
    addLines(agentId, { kind: "input", text: message });
    if (!claudeReady(terminalStatus)) {
      handleReply(agentId, respondByRules(worldRef.current, agentId, message));
      return;
    }
    try {
      const result = await terminal.send({ agentId, message, sessionId: sessions.current[agentId], world: worldRef.current, token: terminalStatus.token });
      sessions.current[agentId] = result.sessionId;
      handleReply(agentId, result);
    } catch (error) {
      addLines(agentId, { kind: "error", text: `${error instanceof Error ? error.message : "Error."} Answering with simple rules.` });
      handleReply(agentId, respondByRules(worldRef.current, agentId, message));
    }
  }

  const selected = world.agents.find((a): a is typeof a & { id: CrewId } => a.id === selectedId) ?? null;
  const event = isActive(world.event, world.tick) ? world.event : null;
  const aiMode = brain?.mode === "ai";

  // Stan "mózgu" i terminala jako diody HUD: kolor mówi "działa / nie działa", tekst mówi co.
  const brainLed = brain === null ? "text-dim" : aiMode ? "text-accent" : "text-ok";
  const brainText = brain === null ? "Brain: checking…" : aiMode ? "Brain: AI + rules" : "Brain: rules (free)";

  return (
    <div className="flex min-h-screen items-center justify-center p-3 sm:p-6">
      <div className="hud-panel w-full max-w-[1500px] overflow-hidden">
        {/* Pasek HUD: po lewej identyfikacja i zegar (najważniejsza liczba w grze), w środku stan systemów, po prawej sterowanie. */}
        <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line px-4 py-3">
          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-base leading-none text-star">Station Alive</h1>
            <p className="hud-label">Kepler Town · Deck 1</p>
          </div>
          <div className="flex flex-col gap-1.5 border-l border-line pl-4">
            <p className="font-display text-base leading-none text-accent tabular-nums" aria-label="Station time">
              {stationClock(world.tick)}
            </p>
            <p className="hud-label">Station time</p>
          </div>

          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] uppercase tracking-wide text-dim">
            <li className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={cn("led", brainLed)} />
              {brainText}
            </li>
            {/* Umysły przez Claude: przełącznik widać tylko, gdy lokalne CLI działa. */}
            {terminalStatus?.available && terminalStatus.cli?.ok && (
              <li>
                <button
                  type="button"
                  aria-pressed={mindMode === "claude"}
                  onClick={() => setMindMode((m) => (m === "claude" ? "rules" : "claude"))}
                  className={cn("press inline-flex items-center gap-2 rounded-hud border px-2 py-1", mindMode === "claude" ? "border-accent text-accent" : "border-line text-dim hover:text-star")}
                >
                  <PixelIcon name="chip" />
                  Minds: {mindMode === "claude" ? "Claude + rules" : "rules"}
                </button>
              </li>
            )}
            {/* Trwające zdarzenie: awarie na czerwono (alarm), urodziny w kolorze akcentu. */}
            {event && (
              <li role="status" className={cn("inline-flex items-center gap-2", event.kind === "birthday" ? "text-accent" : "text-alert")}>
                <PixelIcon name={EVENT_ICON[event.kind]} />
                {EVENT_TITLE[event.kind]} · {(event.endsAt - world.tick) * 10} min left
              </li>
            )}
            {terminalStatus?.available && (
              <li className="inline-flex items-center gap-2">
                {terminalStatus.cli && !terminalStatus.cli.ok ? (
                  // CLI nie działa: czerwona dioda, a w dymku (title) dokładny powód.
                  <>
                    <span aria-hidden="true" className="led text-alert" />
                    <span title={terminalStatus.cli.reason} className="text-alert">
                      Check Claude CLI
                    </span>
                  </>
                ) : (
                  <>
                    <span aria-hidden="true" className="led text-ok" />
                    Claude CLI {terminalStatus.cli?.ok ? `${terminalStatus.cli.version} ` : ""}ready
                  </>
                )}
              </li>
            )}
          </ul>

          <div className="ml-auto flex items-center gap-2">
            {onNewGame &&
              (confirmReset ? (
                // Dwa kroki zamiast okna confirm(): reset kasuje zapis, więc pytamy, ale bez wyskakującego okna przeglądarki.
                <span className="flex items-center gap-1.5 font-mono text-xs text-dim">
                  Start over?
                  <button type="button" onClick={onNewGame} className="press h-8 rounded-hud border border-alert/60 px-2 text-alert hover:bg-alert/10">
                    Yes, new game
                  </button>
                  <button type="button" onClick={() => setConfirmReset(false)} className="press h-8 rounded-hud border border-line px-2 text-star hover:bg-raised">
                    Keep playing
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="press h-8 rounded-hud border border-line px-2.5 font-mono text-xs text-dim hover:border-line-strong hover:text-star"
                >
                  New game
                </button>
              ))}
            {/* Jedyny przycisk w kolorze akcentu: główna akcja na ekranie. */}
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="press inline-flex h-8 w-24 items-center justify-center gap-2 rounded-hud bg-accent text-sm font-semibold text-void hover:bg-accent-strong"
            >
              <PixelIcon name={running ? "pause" : "play"} />
              {running ? "Pause" : "Play"}
            </button>
            <div role="group" aria-label="Speed" className="flex h-8 overflow-hidden rounded-hud border border-line">
              {SPEEDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={speed === value}
                  onClick={() => setSpeed(value)}
                  className={cn(
                    "press w-9 border-l border-line font-mono text-xs tabular-nums first:border-l-0",
                    speed === value ? "bg-raised text-accent" : "text-dim hover:bg-raised/60 hover:text-star",
                  )}
                >
                  {value}x
                </button>
              ))}
            </div>
          </div>
        </header>

        {/* Mapa to bohater ekranu. Obok niej: lista mieszkańców albo umysł wybranej osoby (przewijany, nie rozpycha mapy). */}
        <div className="grid xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="relative">
            <TownView
              world={world}
              selectedId={selectedId}
              onSelect={selectAgent}
              running={running}
              tickMs={BASE_TICK_MS / speed}
            />
            {!selected && (
              <p className="pointer-events-none absolute bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-hud border border-line bg-void/90 px-3 py-1.5 font-mono text-xs text-dim">
                Click a resident to read their mind.
              </p>
            )}
          </div>
          <aside aria-label="Side panel" className="relative border-t border-line bg-void/40 xl:border-l xl:border-t-0">
            <div className="flex flex-col gap-3 xl:absolute xl:inset-0 xl:overflow-y-auto">
              {selected ? (
                <div className="flex flex-col gap-3 p-3">
                  <MindPanel
                    world={world}
                    agent={selected}
                    onClose={() => setSelectedId(null)}
                    actions={
                      <div className="flex flex-col gap-2">
                        {/* Bieżące zadanie (z terminala albo własny pomysł) z możliwością odwołania. */}
                        {taskLabel(world, selected) && (
                          <p className="flex items-center gap-2 font-mono text-xs text-accent" role="status">
                            <PixelIcon name="working" />
                            <span className="min-w-0 flex-1 truncate">{taskLabel(world, selected)}</span>
                            <button
                              type="button"
                              onClick={() => setWorld((current) => cancelTask(current, selected.id))}
                              className="press rounded-hud border border-line px-2 py-0.5 text-dim hover:border-line-strong hover:text-star"
                            >
                              Cancel
                            </button>
                          </p>
                        )}
                        {!terminalOpen && (
                          <button
                            type="button"
                            onClick={() => setTerminalOpen(true)}
                            className="press inline-flex h-8 items-center justify-center gap-2 rounded-hud border border-line bg-hull px-3 font-mono text-xs text-star hover:border-line-strong hover:bg-raised"
                          >
                            <PixelIcon name="terminal" className="text-accent" />
                            Talk through the terminal
                          </button>
                        )}
                      </div>
                    }
                  />
                  {terminalOpen && (
                    <AgentTerminal
                      agent={selected}
                      lines={histories[selected.id] ?? welcome(terminalStatus)}
                      onSend={(message) => sendFromTerminal(selected.id, message)}
                      onClose={() => setTerminalOpen(false)}
                    />
                  )}
                </div>
              ) : (
                <ResidentList world={world} onSelect={selectAgent} />
              )}
            </div>
          </aside>
        </div>

        {/* Pod mapą: na żywo, co się dzieje w miasteczku. */}
        <div className="grid gap-4 border-t border-line">
          <StationLog entries={world.log} limit={12} />
        </div>
        {notice && (
          <p role="status" className="flex items-center gap-2 border-t border-line bg-warn/10 px-4 py-2 font-mono text-xs text-warn">
            <span aria-hidden="true" className="led" />
            {notice}
          </p>
        )}
      </div>
    </div>
  );
}
