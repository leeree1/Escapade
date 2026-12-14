import { FRIEND_AT, getBond } from "./relations";
import type { ItemId, Player, Trait, WishId, World } from "./types";

// Postęp gracza: kariera (doświadczenie i poziomy), kredyty, sklep i małe życzenia.
// Czyste funkcje: dostają stan, zwracają nowy stan albo odpowiedź "tak/nie".

/** Ile doświadczenia trzeba na poziom 1..5 (tick pracy = 1 pkt, pracoholik 1,5). */
export const LEVEL_XP = [0, 30, 80, 150, 250] as const;
export const MAX_LEVEL = LEVEL_XP.length;

export function levelFor(xp: number): number {
  let level = 1;
  for (let i = 0; i < LEVEL_XP.length; i++) if (xp >= LEVEL_XP[i]) level = i + 1;
  return level;
}

/** Postęp do następnego poziomu (0-1), do paska w panelu. */
export function levelProgress(xp: number): number {
  const level = levelFor(xp);
  if (level >= MAX_LEVEL) return 1;
  const from = LEVEL_XP[level - 1];
  const to = LEVEL_XP[level];
  return (xp - from) / (to - from);
}

export function xpPerTick(traits: readonly Trait[]): number {
  return traits.includes("workaholic") ? 1.5 : 1;
}

/** Pensja za tick pracy rośnie z poziomem. */
export function payPerTick(level: number): number {
  return 1 + level;
}

export const SHOP: Record<ItemId, { name: string; price: number; description: string }> = {
  plant: { name: "Holo-plant", price: 60, description: "A glowing plant by your bed. Small mood boost in the Habitat." },
  espresso: { name: "Espresso unit", price: 90, description: "Meals also give you a bit of energy." },
  shower: { name: "Sonic shower", price: 110, description: "Showers clean you 50% faster." },
  bunk: { name: "Memory-foam bunk", price: 160, description: "You rest faster while sleeping." },
  arcade: { name: "Arcade cabinet", price: 220, description: "Relaxing in the Nebula Lounge is way more fun." },
};

export const ITEM_IDS = Object.keys(SHOP) as ItemId[];

export type BuyResult = { ok: true; player: Player } | { ok: false; reason: string };

export function buyItem(player: Player, item: ItemId): BuyResult {
  if (player.owned.includes(item)) return { ok: false, reason: "You already own it." };
  const { price } = SHOP[item];
  if (player.credits < price) return { ok: false, reason: `You need ${price - player.credits} more credits.` };
  return { ok: true, player: { ...player, credits: player.credits - price, owned: [...player.owned, item] } };
}

interface Wish {
  id: WishId;
  text: string;
  reward: number;
  done: (world: World, player: Player) => boolean;
}

/** Życzenia w kolejności: w panelu widać pierwsze 3 niespełnione, więc gra prowadzi gracza krok po kroku. */
export const WISHES: readonly Wish[] = [
  { id: "first_meal", text: "Eat a meal in the Canteen", reward: 15, done: (_, p) => p.stats.meals >= 1 },
  { id: "first_shift", text: "Work for a full hour", reward: 20, done: (_, p) => p.stats.workTicks >= 6 },
  { id: "meet_three", text: "Talk to 3 different residents", reward: 30, done: (_, p) => p.stats.met.length >= 3 },
  { id: "make_friend", text: "Make a friend", reward: 50, done: (w) => w.agents.some((a) => a.id !== "player" && getBond(w.bonds, "player", a.id) >= FRIEND_AT) },
  { id: "level_two", text: "Reach career level 2", reward: 40, done: (_, p) => p.level >= 2 },
  { id: "buy_item", text: "Buy something for your habitat", reward: 25, done: (_, p) => p.owned.length >= 1 },
  { id: "feel_great", text: "Keep every need above 60", reward: 40, done: (w, p) => feelsGreat(w, p) },
  { id: "level_three", text: "Reach career level 3", reward: 80, done: (_, p) => p.level >= 3 },
];

function feelsGreat(world: World, player: Player): boolean {
  const agent = world.agents.find((a) => a.id === "player");
  if (!agent) return false;
  const { social, fun, hygiene } = player.needs;
  return [100 - agent.fatigue, 100 - agent.hunger, social, fun, hygiene].every((value) => value > 60);
}

export const WISHES_SHOWN = 3;

export function activeWishes(player: Player): Wish[] {
  return WISHES.filter((w) => !player.wishesDone.includes(w.id)).slice(0, WISHES_SHOWN);
}

/** Sprawdza widoczne życzenia: spełnione dają nagrodę. Zwraca nowego gracza i listę spełnionych (do dziennika). */
export function checkWishes(world: World, player: Player): { player: Player; fulfilled: Wish[] } {
  const fulfilled = activeWishes(player).filter((wish) => wish.done(world, player));
  if (fulfilled.length === 0) return { player, fulfilled };
  return {
    player: {
      ...player,
      credits: player.credits + fulfilled.reduce((sum, w) => sum + w.reward, 0),
      wishesDone: [...player.wishesDone, ...fulfilled.map((w) => w.id)],
    },
    fulfilled,
  };
}
