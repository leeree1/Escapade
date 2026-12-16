"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { shortName } from "@/sim/engine";
import type { Agent } from "@/sim/types";
import { PixelIcon } from "./PixelIcon";

export interface TerminalLine {
  kind: "input" | "reply" | "system" | "error";
  text: string;
}

interface AgentTerminalProps {
  agent: Agent;
  /** Historia tego agenta (trzymana wyżej, żeby przetrwała zamknięcie okna). */
  lines: TerminalLine[];
  onSend: (message: string) => Promise<void>;
  onClose: () => void;
}

/** Okno w stylu terminala: gracz pisze do agenta, a Claude CLI odpowiada w jego roli. */
export function AgentTerminal({ agent, lines, onSend, onClose }: AgentTerminalProps) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const prompt = `${shortName(agent).toLowerCase()}@kepler:~$`;

  // Klamry są ważne: efekt może zwrócić tylko funkcję sprzątającą albo nic.
  // Skrót "() => el.focus()" zwraca wynik wywołania i React wywraca się przy odmontowaniu ("destroy is not a function").
  useEffect(() => {
    inputRef.current?.focus();
  }, [agent.id]);
  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [lines.length, busy]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    setDraft("");
    setBusy(true);
    try {
      await onSend(message);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  return (
    // Na szerokim ekranie terminal ma tę samą wysokość co "teczka" obok (contain:size: jego treść nie rozpycha wiersza,
    // a długa rozmowa przewija się w środku). Na telefonie stała wysokość 320 px.
    <section
      aria-label={`Terminal: ${agent.name}`}
      className="hud-panel animate-rise flex h-80 flex-col overflow-hidden bg-void lg:h-auto lg:min-h-80 lg:[contain:size] font-mono text-xs"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
    >
      {/* Ten sam pasek tytułowy co w "teczce" obok: dwa panele czyta się jako jeden system. */}
      <header className="flex items-center gap-2 border-b border-line bg-hull px-4 py-2">
        <PixelIcon name="terminal" className="text-accent" />
        <p className="hud-label">Comms</p>
        <h2 className="flex-1 truncate text-dim">
          claude <span className="text-line-strong">›</span> <span className="text-star">{agent.name}</span>
        </h2>
        <button type="button" onClick={onClose} aria-label="Close terminal" className="press -mr-1 rounded-hud p-1.5 text-dim hover:bg-raised hover:text-star">
          <PixelIcon name="close" />
        </button>
      </header>
      <div role="log" aria-live="polite" className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {lines.map((line, i) => (
          <p
            key={i}
            className={cn(
              "whitespace-pre-wrap leading-relaxed",
              line.kind === "input" && "text-accent",
              line.kind === "reply" && "text-star",
              line.kind === "system" && "text-dim",
              line.kind === "error" && "text-alert",
            )}
          >
            {line.kind === "input" ? `${prompt} ${line.text}` : line.text}
          </p>
        ))}
        {busy && <p className="text-dim">thinking<span className="typing-dot">…</span></p>}
        <div ref={bottomRef} />
      </div>
      {/* Fokus pokazuje cała linia poleceń (focus-within), a nie gruba ramka wokół samego pola. */}
      <form onSubmit={submit} className="flex items-center gap-2 border-t border-line px-4 py-2.5 focus-within:border-accent/60 focus-within:bg-hull">
        <label htmlFor="terminal-input" className="shrink-0 text-accent">
          {prompt}
        </label>
        <input
          id="terminal-input"
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={500}
          autoComplete="off"
          disabled={busy}
          placeholder="e.g. build a new room / talk to Sato / go grab some food"
          className="min-w-0 flex-1 bg-transparent text-star caret-accent outline-none placeholder:text-dim/70"
        />
      </form>
    </section>
  );
}
