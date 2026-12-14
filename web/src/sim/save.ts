import { z } from "zod";
import { ITEM_IDS } from "./career";
import { JOB_IDS, TRAIT_IDS } from "./character";
import { AGENT_IDS, ROOM_IDS } from "./station";
import type { ItemId, JobId, Trait, World } from "./types";

// Zapis gry w localStorage. Trzy zasady:
// 1. Wersja w zapisie (SAVE_VERSION): gdy zmieni się kształt danych, stary zapis da się zmigrować albo odrzucić.
// 2. Walidacja zodem przy wczytaniu: localStorage to dane "z zewnątrz" (gracz może je zmienić w DevTools,
//    a stara wersja gry mogła zapisać coś innego). Zły zapis = null = nowa gra, a nie biały ekran.
// 3. Storage wstrzykujemy (getItem/setItem), więc w testach nie potrzeba przeglądarki.

export const SAVE_KEY = "station-alive/save";
export const SAVE_VERSION = 1;

const crewIds = AGENT_IDS;
const agentIds = [...crewIds, "player"] as const;
const room = z.enum(ROOM_IDS);
const need = z.number().min(0).max(100);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const features = ["cap", "goggles", "bun", "leaf", "helmet", "chef", "headphones", "hologram", "short", "long", "ponytail", "spiky", "curly"] as const;
const trait = z.enum(TRAIT_IDS as [Trait, ...Trait[]]);

const agentSchema = z.object({
  id: z.enum(agentIds),
  name: z.string().min(1).max(40),
  role: z.string(),
  persona: z.string(),
  look: z.object({ suit: hex, trousers: hex, skin: hex, hair: hex, accent: hex, feature: z.enum(features) }),
  workRoom: room,
  organic: z.boolean(),
  room,
  mood: need,
  fatigue: need,
  hunger: need,
  goal: z.enum(["work", "eat", "sleep", "chat", "wander"]),
  targetRoom: room,
  action: z.enum(["walking", "working", "eating", "sleeping", "chatting", "idle"]),
  thought: z.string(),
  source: z.enum(["rules", "ai"]),
  lockedUntil: z.number().int(),
  memory: z.array(z.string()).max(10),
  speech: z.string().nullable(),
  talk: z
    .object({ with: z.enum(agentIds), tone: z.enum(["warm", "neutral", "quarrel"]), topic: z.string().max(80).optional(), told: z.boolean().optional() })
    .nullable(),
  traits: z.array(trait).optional(),
});

const counters = { progress: z.number().int().min(0), age: z.number().int().min(0) };
const taskSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("go"), room, ...counters }),
  z.object({ kind: z.enum(["eat", "sleep", "work", "relax", "shower"]), ...counters }),
  z.object({ kind: z.literal("social"), act: z.enum(["talk", "joke", "compliment", "argue"]), with: z.enum(crewIds), ...counters }),
]);

const playerSchema = z.object({
  pronouns: z.enum(["she", "he", "they"]),
  job: z.enum(JOB_IDS as [JobId, ...JobId[]]),
  traits: z.array(trait).max(3),
  needs: z.object({ social: need, fun: need, hygiene: need }),
  queue: z.array(taskSchema).max(5),
  level: z.number().int().min(1).max(5),
  xp: z.number().min(0),
  credits: z.number().min(0),
  owned: z.array(z.enum(ITEM_IDS as [ItemId, ...ItemId[]])),
  wishesDone: z.array(z.enum(["first_meal", "first_shift", "meet_three", "make_friend", "level_two", "buy_item", "feel_great", "level_three"])),
  stats: z.object({ meals: z.number().int().min(0), workTicks: z.number().int().min(0), met: z.array(z.enum(crewIds)) }),
});

// Umysły mieszkańców. Pole jest opcjonalne, więc starsze zapisy dalej się wczytują (wersja zapisu się nie zmienia),
// a gra dokłada im puste umysły przy wczytaniu (addMinds w Game.tsx).
const tickNo = z.number().int();
const memorySchema = z.object({
  id: tickNo,
  tick: tickNo,
  kind: z.enum(["observation", "conversation", "reflection", "plan"]),
  text: z.string().max(400),
  importance: z.number().int().min(1).max(10),
  keywords: z.array(z.string().max(40)).max(20),
  about: z.array(z.enum(agentIds)).max(agentIds.length),
  lastAccess: tickNo,
  topic: z.string().max(80).optional(),
  fact: z.string().max(300).optional(),
  evidence: z.array(tickNo).max(10).optional(),
  source: z.enum(["rules", "ai"]).optional(),
});
const planStepSchema = z.object({
  at: z.number().int().min(0).max(24 * 60),
  label: z.string().max(200),
  room,
  goal: z.enum(["work", "eat", "sleep", "chat", "wander"]),
  with: z.enum(agentIds).optional(),
  topic: z.string().max(80).optional(),
  done: z.boolean().optional(),
  revised: z.boolean().optional(),
});
const mindSchema = z.object({
  memories: z.array(memorySchema).max(100),
  plan: z.array(planStepSchema).max(40),
  planDay: tickNo,
  sinceReflection: z.number().min(0),
  nextId: tickNo,
  planSource: z.enum(["rules", "ai"]).optional(),
});

export const worldSchema = z.object({
  tick: z.number().int().min(0),
  agents: z.array(agentSchema).min(1).max(agentIds.length),
  log: z.array(z.object({ id: z.number().int(), tick: z.number().int(), text: z.string() })).max(60),
  nextLogId: z.number().int().min(0),
  event: z
    .object({
      kind: z.enum(["outage", "meteor", "birthday"]),
      startedAt: z.number().int(),
      endsAt: z.number().int(),
      hostId: z.enum(agentIds).nullable(),
    })
    .nullable(),
  calmUntil: z.number().int(),
  bonds: z.record(z.string(), z.number().min(-100).max(100)),
  player: playerSchema.nullable(),
  minds: z.partialRecord(z.enum(crewIds), mindSchema).optional(),
});

const saveSchema = z.object({
  version: z.literal(SAVE_VERSION),
  seed: z.number().int(),
  savedAt: z.string(),
  world: worldSchema,
});

export interface SaveData {
  seed: number;
  savedAt: string;
  world: World;
}

// Kontrola typów w czasie kompilacji: jeśli World i schemat się rozjadą, `tsc` zgłosi błąd tutaj.
type Parsed = z.infer<typeof worldSchema>;
const _worldMatches: (w: Parsed) => World = (w) => w;
void _worldMatches;

export function serializeSave(world: World, seed: number, now: Date = new Date()): string {
  return JSON.stringify({ version: SAVE_VERSION, seed, savedAt: now.toISOString(), world });
}

/** Odczyt zapisu. Każdy problem (brak, zły JSON, inna wersja, złe dane) = null, czyli bezpieczny powrót do nowej gry. */
export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = saveSchema.safeParse(data);
  if (!parsed.success) return null;
  // Zapis musi mieć gracza i jego Agent (bez tego nie ma czym grać).
  const { world } = parsed.data;
  if (!world.player || !world.agents.some((a) => a.id === "player")) return null;
  return { seed: parsed.data.seed, savedAt: parsed.data.savedAt, world };
}

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem" | "removeItem">;

export function loadGame(storage: ReadStorage): SaveData | null {
  try {
    return parseSave(storage.getItem(SAVE_KEY));
  } catch {
    // Np. zablokowany localStorage w trybie prywatnym.
    return null;
  }
}

export function saveGame(storage: WriteStorage, world: World, seed: number): boolean {
  try {
    storage.setItem(SAVE_KEY, serializeSave(world, seed));
    return true;
  } catch {
    return false;
  }
}

export function clearGame(storage: WriteStorage): void {
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // Nic: brak dostępu do storage nie może zepsuć gry.
  }
}

/**
 * Ziarno po wczytaniu: łączymy ziarno gry z tickiem, żeby dalszy ciąg był powtarzalny,
 * ale nie powtarzał losowań od początku dnia (generatora z ziarnem nie zapisujemy, tylko je odtwarzamy).
 */
export function resumeSeed(seed: number, tick: number): number {
  return (Math.imul(seed ^ 0x9e3779b9, 31) + tick * 7919) >>> 0;
}
