import { tick } from "./engine";
import { stepMinds } from "./mind";
import { stepTasks } from "./projects";
import type { AgentId, Decision, Rng, World } from "./types";

/**
 * Jeden krok gry: symulacja mieszkańców, potem zadania (budowy, polecenia z terminala), a na końcu umysły
 * (plan dnia, pamięć, plotki). Bez zadań i umysłów działa dokładnie jak sam `tick` (stare testy i Storybook).
 */
export function stepGame(world: World, overrides: Partial<Record<AgentId, Decision>>, rng: Rng): World {
  const next = stepTasks(tick(world, overrides, rng));
  return world.minds ? stepMinds(world, next) : next;
}
