import { stationClock } from "./station";
import type { World } from "./types";

/** Ile wpisów trzyma dziennik stacji (tyle samo co silnik). */
const LOG_SIZE = 40;

/** Dopisuje wpisy do dziennika (najnowsze na początku, jak w silniku). Używają tego zadania i budowy (sim/projects.ts). */
export function appendLog(world: World, texts: readonly string[]): World {
  if (texts.length === 0) return world;
  const clock = stationClock(world.tick);
  const entries = texts.map((text, i) => ({ id: world.nextLogId + i, tick: world.tick, text: `${clock} ${text}` }));
  return { ...world, log: [...entries.reverse(), ...world.log].slice(0, LOG_SIZE), nextLogId: world.nextLogId + texts.length };
}
