import { z } from "zod";
import { MODULE_KINDS, OBJECT_KINDS, PLOTS, SLOTS_PER_ROOM } from "./projects";
import { AGENT_IDS, ROOM_IDS } from "./station";
import type { World } from "./types";

// Zapis gry w localStorage. Trzy zasady:
// 1. Wersja w zapisie (SAVE_VERSION): gdy zmieni się kształt danych, stary zapis da się zmigrować albo odrzucić.
// 2. Walidacja zodem przy wczytaniu: localStorage to dane "z zewnątrz" (gracz może je zmienić w DevTools,
//    a stara wersja gry mogła zapisać coś innego). Zły zapis = null = nowa gra, a nie biały ekran.
// 3. Storage wstrzykujemy (getItem/setItem), więc w testach nie potrzeba przeglądarki.

export const SAVE_KEY = "station-alive/save";
// Wersja 2: tylko ośmioro mieszkańców, bez kreatora postaci i postaci gracza.
export const SAVE_VERSION = 2;

const agentIds = AGENT_IDS;
const room = z.enum(ROOM_IDS);
const need = z.number().min(0).max(100);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const features = ["cap", "goggles", "bun", "leaf", "helmet", "chef", "headphones", "hologram", "short", "long", "ponytail", "spiky", "curly"] as const;

// Zadania, budowy i pomniki (sim/projects.ts). Wszystkie pola są opcjonalne, więc zapisy sprzed tej funkcji
// wczytują się bez zmian (bez podbijania SAVE_VERSION), a gra dokłada brakujące pola przez addTown.
const origin = z.enum(["player", "self"]);
const taskSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("build"),
    projectId: z.number().int(),
    room,
    plot: z.number().int().min(0).max(PLOTS.length - 1).optional(),
    slot: z.number().int().min(0).max(SLOTS_PER_ROOM - 1).optional(),
    by: origin,
    since: z.number().int(),
  }),
  z.object({ kind: z.literal("talk"), target: z.enum(agentIds), room, line: z.string().max(90).optional(), by: origin, since: z.number().int() }),
  z.object({ kind: z.literal("harm"), target: z.enum(agentIds), room, by: origin, since: z.number().int() }),
]);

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
  task: taskSchema.nullable().optional(),
});

const projectBase = {
  id: z.number().int().min(1),
  name: z.string().min(1).max(60),
  builder: z.enum(agentIds),
  room,
  by: origin,
  startedAt: z.number().int(),
  work: z.number().int().min(0),
  needed: z.number().int().min(1),
  doneAt: z.number().int().nullable(),
};
const projectSchema = z.discriminatedUnion("type", [
  z.object({ ...projectBase, type: z.literal("module"), kind: z.enum(MODULE_KINDS), plot: z.number().int().min(0).max(PLOTS.length - 1) }),
  z.object({ ...projectBase, type: z.literal("object"), kind: z.enum(OBJECT_KINDS), slot: z.number().int().min(0).max(SLOTS_PER_ROOM - 1) }),
]);
const lookSchema = z.object({ suit: hex, trousers: hex, skin: hex, hair: hex, accent: hex, feature: z.enum(features) });
const fallenSchema = z.object({
  id: z.enum(agentIds),
  name: z.string().min(1).max(40),
  role: z.string(),
  room,
  tick: z.number().int(),
  by: z.enum(agentIds).nullable(),
  look: lookSchema,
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
  minds: z.partialRecord(z.enum(agentIds), mindSchema).optional(),
  // 7 działek + 9 pokoi x 3 miejsca = najwięcej 34 budowy; zapas na porzucone w trakcie zapisu.
  projects: z.array(projectSchema).max(60).optional(),
  nextProjectId: z.number().int().min(1).optional(),
  fallen: z.array(fallenSchema).max(agentIds.length).optional(),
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
  const { world } = parsed.data;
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
