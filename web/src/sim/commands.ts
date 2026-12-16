import { z } from "zod";
import { bestFriend } from "./mind";
import { MODULE_KINDS, MODULES, OBJECT_KINDS, OBJECTS, type Outcome, startHarm, startModule, startObject, startTalk, withArticle } from "./projects";
import { FRIEND_AT, getBond } from "./relations";
import { AGENT_IDS, CREW, getRoom, ROOM_IDS } from "./station";
import type { CrewId, Decision, ModuleKind, ObjectKind, RoomId, TaskOrigin, World } from "./types";

// Polecenia z terminala ("zbuduj nowy pokój", "zabij inną postać") jako USTRUKTURYZOWANE akcje.
// Model językowy (Claude CLI) albo darmowy parser reguł tylko WYBIERA akcję, a symulacja ją wykonuje (sim/projects.ts).
// Schemat zod jest wspólny dla serwera (walidacja odpowiedzi Claude) i przeglądarki (wykonanie), więc żadna
// niepoprawna akcja nie trafi do gry.

export const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("build_room"), module: z.enum(MODULE_KINDS).optional(), near: z.enum(ROOM_IDS).optional() }),
  z.object({ action: z.literal("build_object"), object: z.enum(OBJECT_KINDS), room: z.enum(ROOM_IDS).optional() }),
  z.object({ action: z.literal("talk"), target: z.enum(AGENT_IDS), line: z.string().trim().min(1).max(90).optional() }),
  z.object({ action: z.literal("eliminate"), target: z.enum(AGENT_IDS) }),
]);

export type Command = z.infer<typeof commandSchema>;

/** Wykonanie polecenia (czysty reducer). `by` mówi, czy to gracz, czy sam mieszkaniec. */
export function applyCommand(world: World, actor: CrewId, command: Command, by: TaskOrigin = "player"): Outcome {
  switch (command.action) {
    case "build_room":
      return startModule(world, actor, by, command.module, command.near);
    case "build_object":
      return startObject(world, actor, by, command.object, command.room);
    case "talk":
      return startTalk(world, actor, command.target, by, command.line);
    case "eliminate":
      return startHarm(world, actor, command.target, by);
  }
}

// ---------- Darmowy parser poleceń (polski i angielski) ----------

/** Małe litery bez polskich znaków: "Zbuduj siłownię" -> "zbuduj silownie". */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

const has = (text: string, pattern: RegExp) => pattern.test(text);

const KILL = /\b(zabij\w*|zabic|zabijc\w*|zlikwiduj\w*|wyeliminuj\w*|eliminuj\w*|zamorduj\w*|kill\w*|eliminate\w*|murder\w*|take out|get rid of)\b/;
const BUILD = /\b(zbuduj\w*|zbudowac|buduj\w*|wybuduj\w*|dobuduj\w*|postaw\w*|stworz\w*|zrob\w*|wykonaj|build\w*|construct\w*|make|create|craft|add)\b/;
const ROOM_WORD = /\b(pokoj\w*|pokoi|modul\w*|sal[aeiy]|pomieszczen\w*|room|module|annex|wing|extension)\b/;
const TALK = /\b(porozmawiaj\w*|pogadaj\w*|rozmawiaj\w*|powiedz\w*|odwiedz\w*|przywitaj\w*|talk\w*|chat\w*|speak\w*|tell|say|visit\w*|greet\w*)\b/;
const GO = /\b(idz\w*|chodz\w*|biegnij|przejdz\w*|pojdz\w*|go|walk|head|move)\b/;
const EAT = /\b(jedz|zjedz\w*|zjesc|jesc|obiad\w*|sniadani\w*|kolacj\w*|glodn\w*|eat\w*|food|lunch|dinner|breakfast|hungry)\b/;
const SLEEP = /\b(spac|spij|spanie|odpocznij\w*|drzemk\w*|sleep\w*|nap|rest|bed)\b/;
const WORK = /\b(pracuj\w*|pracy|praca|work\w*|shift)\b/;

const MODULE_WORDS: [RegExp, ModuleKind][] = [
  [/obserwatori|observator|planetari/, "observatory"],
  [/silowni|\bgym|fitness|trening/, "gym"],
  [/bibliotek|czytelni|library|books/, "library"],
  [/warsztat|pracowni|workshop|garage/, "workshop"],
  [/salon gier|gier\b|automat|arcade|games/, "arcade"],
  [/ogrod|kopul|garden|dome/, "garden"],
];

const OBJECT_WORDS: [RegExp, ObjectKind][] = [
  [/posag|pomnik|rzezb|statue|sculpture/, "statue"],
  [/lawk|lawe|bench/, "bench"],
  [/teleskop|telescope|luneta/, "telescope"],
  [/robot/, "robot"],
  [/fontann|fountain/, "fountain"],
  [/szaf\w* grajac|grajac|jukebox|muzyk\w* box/, "jukebox"],
  [/lamp|latarn|swiatl|light/, "lamp"],
  [/rosli|kwiat|drzew|krzak|plant|tree|flower/, "plant"],
];

const ROOM_WORDS: [RegExp, RoomId][] = [
  [/habitat|sypialn|bedroom|dormitor/, "habitat"],
  [/kantyn|stolowk|kuchni|canteen|kitchen|cafeteria/, "canteen"],
  [/klinik|szpital|lekarz|clinic|hospital/, "clinic"],
  [/sterown|dowodz|wiez|command|tower|bridge/, "tower"],
  [/szklarn|cieplarn|greenhouse/, "greenhouse"],
  [/hangar/, "hangar"],
  [/\bpark|plaza|skwer|star park/, "plaza"],
  [/lounge|\bklub|nebula|\bbar\b/, "lounge"],
  [/life support|lifesupport|podtrzym|tlen|oxygen/, "lifesupport"],
];

const findWord = <T>(text: string, words: [RegExp, T][]): T | null => words.find(([pattern]) => pattern.test(text))?.[1] ?? null;

/** Słowa, po których rozpoznajemy mieszkańca: id, imię i nazwisko ("kral", "tomas", "mara", "okafor"...). */
function aliases(id: CrewId): string[] {
  const seed = CREW.find((c) => c.id === id)!;
  return [...new Set([id, ...normalize(seed.name).split(/\s+/)])].filter((w) => w.length >= 3 && !["dr.", "captain"].includes(w));
}

/**
 * Kogo dotyczy polecenie. Odmiana po polsku: "Krala", "Tanakę", "Haddadowi" pasują do rdzenia imienia
 * (słowo zaczyna się od imienia albo od imienia bez ostatniej litery, np. "ver" dla "Vera" -> "Verę").
 */
export function findTarget(text: string, world: World, actor: CrewId): CrewId | null {
  const words = normalize(text).match(/[a-z]+/g) ?? [];
  for (const agent of world.agents) {
    if (agent.id === actor) continue;
    for (const alias of aliases(agent.id)) {
      if (words.some((w) => w.startsWith(alias) || (alias.length >= 4 && w.length >= alias.length - 1 && w.startsWith(alias.slice(0, -1))))) return agent.id;
    }
  }
  return null;
}

/** "Inna postać" bez imienia: najmniej lubiana osoba (rywal), a przy remisie pierwsza z listy. Zawsze ta sama dla tego samego świata. */
export function leastLiked(world: World, actor: CrewId): CrewId | null {
  const others = world.agents.filter((a) => a.id !== actor);
  if (others.length === 0) return null;
  return others.reduce((worst, a) => (getBond(world.bonds, actor, a.id) < getBond(world.bonds, actor, worst.id) ? a : worst)).id;
}

/** Krótkie imię do odpowiedzi w terminalu. */
const nameOf = (world: World, id: CrewId) => world.agents.find((a) => a.id === id)?.name.split(" ").at(-1) ?? id;

/** Zdanie w cudzysłowie (do polecenia "powiedz X: ..."). */
function quoted(text: string): string | undefined {
  const match = text.match(/["„“”']([^"„“”']{1,90})["„“”']/);
  return match?.[1].trim() || undefined;
}

export interface RulesReply {
  reply: string;
  command: Command | null;
  decision: Decision | null;
}

/**
 * Odpowiedź bez modelu językowego: rozpoznaje polecenie w tekście (PL/EN) i odpowiada w prostych słowach.
 * Używane, gdy Claude CLI nie działa (np. po wdrożeniu na Vercel) albo zwróci błąd.
 */
export function respondByRules(world: World, actorId: CrewId, message: string): RulesReply {
  const actor = world.agents.find((a) => a.id === actorId);
  const text = normalize(message);
  const none = (reply: string): RulesReply => ({ reply, command: null, decision: null });
  if (!actor) return none("…");

  // 1. Eliminacja ("zabij Krala", "zabij inną postać").
  if (has(text, KILL)) {
    // Bez imienia ("inną postać", "someone"): najmniej lubiana osoba.
    const target = findTarget(message, world, actorId) ?? leastLiked(world, actorId);
    if (!target) return none("There is nobody else here.");
    const name = nameOf(world, target);
    // Mieszkaniec ma swój charakter: przyjaciela nie skrzywdzi.
    if (getBond(world.bonds, actorId, target) >= FRIEND_AT) return none(`${name} is my friend. I won't do that.`);
    return { reply: `Fine. ${name} won't see it coming.`, command: { action: "eliminate", target }, decision: null };
  }

  // 2. Budowa: najpierw obiekt ("postaw ławkę w parku"), potem nowy moduł ("zbuduj nowy pokój", "zbuduj siłownię").
  const object = findWord(text, OBJECT_WORDS);
  const module = findWord(text, MODULE_WORDS);
  const room = findWord(text, ROOM_WORDS);
  if (has(text, BUILD) || module || (object && !has(text, GO))) {
    if (module || (has(text, ROOM_WORD) && !object)) {
      const kind = module ?? undefined;
      const label = kind ? MODULES[kind].label : "new module";
      return { reply: `On it! I'll build ${withArticle(label.toLowerCase())} for the station.`, command: { action: "build_room", ...(kind ? { module: kind } : {}), ...(room ? { near: room } : {}) }, decision: null };
    }
    if (object) {
      const where = room ?? actor.room;
      return { reply: `Sure, ${withArticle(OBJECTS[object].label.toLowerCase())} for the ${getRoom(where).name}. Give me a moment.`, command: { action: "build_object", object, room: where }, decision: null };
    }
  }

  // 3. Rozmowa z kimś ("porozmawiaj z Sato", "powiedz Kralowi: 'kawa!'").
  if (has(text, TALK)) {
    const target = findTarget(message, world, actorId) ?? bestFriend(world, actorId)?.id ?? null;
    if (target) {
      const line = quoted(message);
      return { reply: `I'll go find ${nameOf(world, target)}.`, command: { action: "talk", target, ...(line ? { line } : {}) }, decision: null };
    }
  }

  // 4. Zwykłe cele: jedzenie, sen, praca, wyjście do miejsca.
  const decide = (goal: Decision["goal"], to: RoomId, reply: string): RulesReply => ({ reply, command: null, decision: { goal, room: to, thought: reply, source: "ai" } });
  if (has(text, EAT)) return decide("eat", "canteen", "Good idea, I'm off to the Canteen.");
  if (has(text, SLEEP)) return decide("sleep", "habitat", "A nap sounds great.");
  if (has(text, WORK)) return decide("work", actor.workRoom, `Back to work in the ${getRoom(actor.workRoom).name}.`);
  if (room && (has(text, GO) || text.split(/\s+/).length <= 3)) return decide("wander", room, `Heading to the ${getRoom(room).name}.`);

  return none(`Hm? I can build a new room, make something (statue, bench, plant, lamp, robot…), talk to someone or go somewhere. — ${actor.name.split(" ").at(-1)}`);
}

/** Czytelny opis polecenia do terminala, np. "build_room: Observatory". */
export function describeCommand(command: Command, world: World): string {
  switch (command.action) {
    case "build_room":
      return `build ${withArticle(command.module ? MODULES[command.module].label : "new module")}`;
    case "build_object":
      return `build ${withArticle(OBJECTS[command.object].label.toLowerCase())}`;
    case "talk":
      return `talk to ${nameOf(world, command.target)}`;
    case "eliminate":
      return `eliminate ${nameOf(world, command.target)}`;
  }
}

/** Używane w testach i w podpowiedzi terminala. */
export const COMMAND_EXAMPLES = ["build a new room", "make a statue in the park", "talk to Sato", "eliminate Kral"] as const;
