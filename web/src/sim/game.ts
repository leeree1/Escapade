import { tick } from "./engine";
import { stepMinds } from "./mind";
import type { AgentId, Decision, Rng, World } from "./types";

/**
 * Jeden krok gry: symulacja mieszkańców, a potem ich umysły (plan dnia, pamięć, plotki).
 * Bez umysłów działa dokładnie jak sam `tick` (stare testy i Storybook).
 */
export function stepGame(world: World, overrides: Partial<Record<AgentId, Decision>>, rng: Rng): World {
  const next = tick(world, overrides, rng);
  return world.minds ? stepMinds(world, next) : next;
}
