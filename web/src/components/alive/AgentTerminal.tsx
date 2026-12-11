"use client";

import { SquareTerminal, X } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { shortName } from "@/sim/engine";
import type { Agent } from "@/sim/types";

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

  useEffect(() => inputRef.current?.focus(), [agent.id]);
  useEffect(() => bottomRef.current?.scrollIntoView?.({ block: "nearest" }), [lines.length, busy]);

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
    <section
      aria-label={`Terminal: ${agent.name}`}
      className="animate-rise flex h-72 flex-col overflow-hidden rounded-2xl border border-ok/40 bg-[#03060d]/95 font-mono text-xs shadow-[0_0_24px_rgb(92_242_181/0.15)]"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
    >
      <header className="flex items-center gap-2 border-b border-ok/20 px-3 py-1.5 text-ok">
        <SquareTerminal aria-hidden="true" size={14} />
        <h2 className="flex-1 truncate">claude · {agent.name}</h2>
        <button type="button" onClick={onClose} aria-label="Close terminal" className="rounded p-0.5 text-dim hover:text-star">
          <X aria-hidden="true" size={14} />
        </button>
      </header>
      <div role="log" aria-live="polite" className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
        {lines.map((line, i) => (
          <p
            key={i}
            className={cn(
              "whitespace-pre-wrap leading-relaxed",
              line.kind === "input" && "text-neon",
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
      <form onSubmit={submit} className="flex items-center gap-2 border-t border-ok/20 px-3 py-2">
        <label htmlFor="terminal-input" className="shrink-0 text-ok">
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
          placeholder="e.g. how was your shift? / go grab some food"
          className="min-w-0 flex-1 bg-transparent text-star outline-none placeholder:text-dim/60"
        />
      </form>
    </section>
  );
}
