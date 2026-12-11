import type { LogEntry } from "@/sim/types";

interface StationLogProps {
  entries: LogEntry[];
  /** Ile wpisów pokazać (najnowsze na górze). */
  limit?: number;
}

/** Dziennik stacji: wszystko, co ważnego zdarzyło się na pokładzie. */
export function StationLog({ entries, limit = 6 }: StationLogProps) {
  return (
    <section aria-labelledby="station-log" className="px-4 py-3">
      <h2 id="station-log" className="font-mono text-[10px] uppercase tracking-widest text-dim">
        Station log
      </h2>
      <ol className="mt-1.5 space-y-1 font-mono text-xs">
        {entries.slice(0, limit).map((entry, i) => (
          <li key={entry.id} className={i === 0 ? "text-star" : "text-dim"}>
            {entry.text}
          </li>
        ))}
      </ol>
    </section>
  );
}
