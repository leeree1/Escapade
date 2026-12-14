import { cn } from "@/lib/cn";
import type { LogEntry } from "@/sim/types";
import { PixelIcon } from "./PixelIcon";

interface StationLogProps {
  entries: LogEntry[];
  /** Ile wpisów pokazać (najnowsze na górze). */
  limit?: number;
}

/** Rozdziela "06:20 Okafor woke up." na godzinę i treść, żeby godziny stały w równej kolumnie. */
function splitTime(text: string): { time: string | null; body: string } {
  const match = /^(\d{2}:\d{2})\s+(.*)$/s.exec(text);
  return match ? { time: match[1], body: match[2] } : { time: null, body: text };
}

/** Na żywo: wszystko, co ważnego zdarzyło się w miasteczku, najnowsze na górze. */
export function StationLog({ entries, limit = 6 }: StationLogProps) {
  return (
    <section aria-labelledby="station-log" className="px-4 py-3">
      <h2 id="station-log" className="hud-label flex items-center gap-2">
        <span aria-hidden="true" className="led text-ok" />
        Live feed
      </h2>
      <ol className="mt-3 flex flex-col gap-1 font-mono text-xs">
        {entries.slice(0, limit).map((entry, i) => {
          const { time, body } = splitTime(entry.text);
          return (
            // Najnowszy wpis wyróżnia kreska akcentu i jaśniejszy tekst; starsze cofają się w tło.
            <li key={entry.id} className={cn("grid grid-cols-[3rem_minmax(0,1fr)] gap-2 border-l-2 pl-2", i === 0 ? "border-accent text-star" : "border-transparent text-dim")}>
              <span className="tabular-nums text-dim">{time}</span>
              {/* Rozmowy (z cytatem) mają ikonkę dymka: to one niosą plotki po miasteczku. */}
              <span className="flex items-start gap-2">
                {body.includes(': "') && <PixelIcon name="chatting" className={cn("mt-0.5 shrink-0", i === 0 ? "text-accent" : "text-dim")} />}
                <span>{body}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
