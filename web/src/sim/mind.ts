import { eventPlan } from "./events";
import { PERSONAS } from "./personas";
import { bondLabel, getBond } from "./relations";
import { isWorkTime, leisureOf, phaseFor, type Phase } from "./schedule";
import { getRoom, stationClock } from "./station";
import type { Agent, AgentId, CrewId, GoalKind, MemoryKind, MemoryRecord, Mind, Minds, PlanStep, RoomId, World } from "./types";

// "Umysł" mieszkańca, wzorowany na pracy "Generative Agents" (Park i in., Stanford 2023), na której opiera się też GARP.
// Cztery elementy, wszystko jako czyste funkcje (stary stan -> nowy stan, bez losowości):
//
// 1. STRUMIEŃ PAMIĘCI: lista wspomnień (obserwacje, rozmowy, refleksje, plany) z czasem i ważnością 1-10.
// 2. WYSZUKIWANIE (retrieval): z pamięci bierzemy kilka wspomnień o najwyższym wyniku
//    score = świeżość + ważność + trafność (recency + importance + relevance), każde w skali 0-1.
// 3. REFLEKSJA: gdy suma ważności nowych wspomnień przekroczy próg, agent wyciąga wniosek wyższego rzędu
//    ("Lubię towarzystwo Sato"), który sam trafia do pamięci i wpływa na kolejne plany.
// 4. PLAN DNIA: po przebudzeniu agent układa plan (praca, posiłki, wieczorna wizyta u przyjaciela),
//    a gdy coś się dzieje (awaria, ważna plotka), zmienia go w trakcie dnia.
//
// Plotki: wspomnienie może mieć temat (topic) i fakt. W rozmowie agent opowiada fakt, którego rozmówca nie zna,
// a rozmówca zapisuje go u siebie i może opowiedzieć dalej. Tak wiadomość o zepsutym zaworze sama krąży po miasteczku.

/** Ile wspomnień trzyma jeden agent (starsze i mało ważne wypadają pierwsze). */
export const MEMORY_LIMIT = 80;
/** Świeżość maleje wykładniczo: 0.99 na tick (10 min), więc po ok. 11 h spada o połowę. */
export const RECENCY_DECAY = 0.99;
/** Wagi trzech składników wyniku (w pracy Stanford wszystkie = 1). */
export const WEIGHTS = { recency: 1, importance: 1, relevance: 1 } as const;
/** Po tylu "punktach ważności" od ostatniej refleksji agent się zastanawia (mniej więcej raz na dzień). */
export const REFLECT_AT = 30;
/** Plotkuje się tylko o rzeczach co najmniej tak ważnych. Każde przekazanie obniża ważność o 1, więc plotka w końcu gaśnie. */
export const SHARE_AT = 3;
/** Komu najwyżej jedna osoba opowie tę samą nowinę: potem to dla niej "stara wiadomość". */
export const TELL_AT_MOST = 3;
export const TICKS_PER_DAY = 144;

/** Dzień gry: doba zaczyna się o 06:00 (tick 0). */
export const dayOf = (tick: number) => Math.floor(tick / TICKS_PER_DAY);
/** Minuty od 06:00 danego dnia (pozycja w planie). */
export const planMinute = (tick: number) => (((tick % TICKS_PER_DAY) + TICKS_PER_DAY) % TICKS_PER_DAY) * 10;
/** Godzina kroku planu, np. 690 -> "17:30". */
export const planClock = (at: number) => stationClock(at / 10);

export const isCrew = (id: AgentId): id is CrewId => id !== "player";
const short = (agent: Pick<Agent, "name">) => agent.name.split(" ").at(-1) ?? agent.name;
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// ---------- 1. Strumień pamięci ----------

const STOP = new Set([
  "about", "after", "again", "also", "been", "came", "from", "have", "here", "into", "just", "like", "more", "need", "really",
  "said", "says", "seem", "seems", "some", "than", "that", "their", "them", "then", "there", "they", "this", "told", "very",
  "want", "were", "what", "when", "will", "with", "word", "would", "your", "today", "talked",
]);

/** Słowa kluczowe tekstu: małe litery, co najmniej 4 znaki, bez słów-wypełniaczy. Na nich liczymy trafność. */
export function keywordsOf(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  return [...new Set(words.filter((w) => w.length >= 4 && !STOP.has(w)))].slice(0, 12);
}

export function createMind(): Mind {
  return { memories: [], plan: [], planDay: -1, sinceReflection: 0, nextId: 1 };
}

/** Dokłada umysły całej załodze (gracz ma swój panel, więc umysłu nie potrzebuje). Istniejące zostają. */
export function addMinds(world: World): World {
  const minds: Minds = { ...world.minds };
  for (const agent of world.agents) if (isCrew(agent.id) && !minds[agent.id]) minds[agent.id] = createMind();
  return { ...world, minds };
}

export interface NewMemory {
  kind: MemoryKind;
  text: string;
  importance: number;
  about?: AgentId[];
  topic?: string;
  fact?: string;
  evidence?: number[];
  source?: "rules" | "ai";
}

/** Gdy pamięć jest pełna, wypada najstarsze mało ważne wspomnienie (refleksje zostają najdłużej). */
function evict(memories: MemoryRecord[]): MemoryRecord[] {
  const index =
    memories.findIndex((m) => m.importance <= 3 && m.kind !== "reflection") >= 0
      ? memories.findIndex((m) => m.importance <= 3 && m.kind !== "reflection")
      : Math.max(0, memories.findIndex((m) => m.kind !== "reflection"));
  return memories.filter((_, i) => i !== index);
}

/** Nowe wspomnienie (czysta funkcja: zwraca nowy umysł). */
export function remember(mind: Mind, tick: number, input: NewMemory): Mind {
  const record: MemoryRecord = {
    id: mind.nextId,
    tick,
    kind: input.kind,
    text: input.text,
    importance: Math.max(1, Math.min(10, Math.round(input.importance))),
    keywords: keywordsOf(`${input.text} ${input.fact ?? ""}`),
    about: input.about ?? [],
    lastAccess: tick,
    ...(input.topic ? { topic: input.topic, fact: input.fact ?? input.text } : {}),
    ...(input.evidence ? { evidence: input.evidence } : {}),
    ...(input.source ? { source: input.source } : {}),
  };
  let memories = [...mind.memories, record];
  while (memories.length > MEMORY_LIMIT) memories = evict(memories);
  // Refleksje i plany nie liczą się do progu refleksji (inaczej agent zastanawiałby się nad własnymi wnioskami w kółko).
  const gain = input.kind === "reflection" || input.kind === "plan" ? 0 : record.importance;
  return { ...mind, memories, nextId: mind.nextId + 1, sinceReflection: mind.sinceReflection + gain };
}

// ---------- 2. Wyszukiwanie: recency + importance + relevance ----------

export interface ScoredMemory {
  memory: MemoryRecord;
  recency: number;
  importance: number;
  relevance: number;
  score: number;
}

/** Wynik każdego wspomnienia dla zapytania (listy słów kluczowych), od najlepszego. */
export function scoreMemories(mind: Mind, query: readonly string[], now: number): ScoredMemory[] {
  const words = new Set(query.flatMap((q) => keywordsOf(q)));
  return mind.memories
    .map((memory) => {
      const recency = RECENCY_DECAY ** Math.max(0, now - memory.lastAccess);
      const importance = memory.importance / 10;
      const hits = memory.keywords.filter((k) => words.has(k)).length;
      // Trafność: ile słów zapytania pasuje (3 trafienia = pełne 1.0).
      const relevance = words.size === 0 ? 0 : Math.min(1, hits / Math.min(3, words.size));
      const score = WEIGHTS.recency * recency + WEIGHTS.importance * importance + WEIGHTS.relevance * relevance;
      return { memory, recency, importance, relevance, score };
    })
    .sort((a, b) => b.score - a.score || b.memory.id - a.memory.id);
}

/** Przypomnienie: top-k wspomnień. Przypomniane odświeżają się (lastAccess = teraz), jak w pracy Stanford. */
export function retrieve(mind: Mind, query: readonly string[], now: number, k = 5): { mind: Mind; results: ScoredMemory[] } {
  const results = scoreMemories(mind, query, now).slice(0, k);
  const ids = new Set(results.map((r) => r.memory.id));
  const memories = mind.memories.map((m) => (ids.has(m.id) ? { ...m, lastAccess: now } : m));
  return { mind: { ...mind, memories }, results };
}

/** Zapytanie opisujące bieżącą sytuację agenta: miejsce, ludzie obok, bieżący punkt planu. */
export function situationQuery(world: World, agent: Agent): string[] {
  const nearby = world.agents.filter((o) => o.id !== agent.id && o.room === agent.room && o.action !== "sleeping").map(short);
  const mind = isCrew(agent.id) ? world.minds?.[agent.id] : undefined;
  const step = mind ? currentStep(mind, world.tick) : null;
  return [getRoom(agent.room).name, ...nearby, step?.label ?? "", world.event?.kind ?? ""];
}

/** Czy agent zna dany temat plotki. */
export const knows = (mind: Mind, topic: string) => mind.memories.some((m) => m.topic === topic);

/** Znane tematy: pierwsze wspomnienie każdego tematu (to w nim jest fakt i jego bohaterowie), od najważniejszych. */
export function knownTopics(mind: Mind): MemoryRecord[] {
  const first = new Map<string, MemoryRecord>();
  for (const m of mind.memories) if (m.topic && !first.has(m.topic)) first.set(m.topic, m);
  return [...first.values()].sort((a, b) => b.importance - a.importance || b.tick - a.tick);
}

// ---------- 4. Plan dnia ----------

const MEAL: Partial<Record<Phase, string>> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner" };

interface Block {
  key: string;
  label: string;
  room: RoomId;
  goal: GoalKind;
}

/** Część dnia -> blok planu. Wolny czas ("free") wypełniamy później intencją albo hobby. */
function blockFor(agent: Agent, phase: Phase, workLabel: string): Block {
  const work = (label: string): Block => ({ key: `work:${label}`, label, room: agent.workRoom, goal: "work" });
  if (phase === "night") return agent.organic ? { key: "sleep", label: "Sleep", room: "habitat", goal: "sleep" } : work("Night watch");
  if (isWorkTime(agent, phase)) {
    if (MEAL[phase]) return work(`Serve ${MEAL[phase]!.toLowerCase()}`);
    if (phase === "evening") return work(`Evening shift in the ${getRoom(agent.workRoom).name}`);
    return work(workLabel);
  }
  if (phase === "morning") return { key: "morning", label: "Wake up and get ready", room: "habitat", goal: "wander" };
  if (MEAL[phase]) return { key: `meal:${phase}`, label: `${MEAL[phase]} in the Canteen`, room: "canteen", goal: "eat" };
  return { key: "free", label: "Free time", room: leisureOf(agent), goal: "wander" };
}

/** Najlepszy przyjaciel (najwyższa relacja powyżej 10) albo null. */
export function bestFriend(world: World, id: AgentId): Agent | null {
  let best: { agent: Agent; value: number } | null = null;
  for (const other of world.agents) {
    if (other.id === id) continue;
    const value = getBond(world.bonds, id, other.id);
    if (value > 10 && (!best || value > best.value)) best = { agent: other, value };
  }
  return best?.agent ?? null;
}

/** Wieczorna intencja: opowiedzieć przyjacielowi świeżą ważną wiadomość albo po prostu się z nim spotkać. */
function intention(world: World, agent: Agent, mind: Mind, day: number): Pick<PlanStep, "label" | "with" | "topic"> | null {
  const friend = bestFriend(world, agent.id);
  if (!friend) return null;
  const news = knownTopics(mind).find((m) => m.importance >= 5 && day - dayOf(m.tick) <= 1 && !m.about.includes(friend.id) && !toldTo(mind, m.topic!, friend.id));
  if (news) return { label: `Tell ${short(friend)} that ${news.fact}`, with: friend.id, topic: news.topic };
  return { label: `Spend time with ${short(friend)}`, with: friend.id };
}

/** Plan dnia z reguł: rytm dnia (schedule.ts) + cel w pracy z osobowości + wieczorna intencja i hobby. */
export function makePlan(world: World, agent: Agent, mind: Mind, day: number): PlanStep[] {
  if (!isCrew(agent.id)) return [];
  const persona = PERSONAS[agent.id];
  const workLabel = persona.dailyGoals[day % persona.dailyGoals.length];
  const steps: PlanStep[] = [];
  let lastKey = "";
  // Przechodzimy dobę co 10 minut i łączymy kolejne takie same bloki w jeden krok planu.
  for (let t = 0; t < TICKS_PER_DAY; t++) {
    const block = blockFor(agent, phaseFor(agent, day * TICKS_PER_DAY + t), workLabel);
    if (block.key === lastKey) continue;
    lastKey = block.key;
    steps.push({ at: t * 10, label: block.label, room: block.room, goal: block.goal });
  }
  // Wolne bloki: pierwszy na intencję (wizyta), kolejne na zainteresowania.
  const wish = intention(world, agent, mind, day);
  let hobby = 0;
  let visitPlanned = false;
  return steps.map((step) => {
    if (step.label !== "Free time") return step;
    if (wish && !visitPlanned) {
      visitPlanned = true;
      return { ...step, ...wish, goal: "chat" as GoalKind };
    }
    const interest = persona.interests[(day + hobby++) % persona.interests.length];
    return { ...step, label: `${capitalize(interest)} in the ${getRoom(step.room).name}` };
  });
}

/** Bieżący krok planu (ostatni, który już się zaczął) albo null, gdy plan jest z innego dnia. */
export function currentStep(mind: Mind, tick: number): PlanStep | null {
  if (mind.planDay !== dayOf(tick)) return null;
  const at = planMinute(tick);
  let found: PlanStep | null = null;
  for (const step of mind.plan) if (step.at <= at) found = step;
  return found;
}

/** Zmiana planu w trakcie dnia: dopisuje krok "teraz" (np. awaria) i oznacza go jako zmieniony. */
export function revisePlan(mind: Mind, tick: number, step: Omit<PlanStep, "at" | "revised">): Mind {
  if (mind.planDay !== dayOf(tick)) return mind;
  const at = planMinute(tick);
  const plan = [...mind.plan.filter((s) => s.at !== at || !s.revised), { ...step, at, revised: true }].sort((a, b) => a.at - b.at);
  return { ...mind, plan };
}

/** Ważna wiadomość zmienia wieczór: najbliższy wolny blok staje się wizytą u przyjaciela. */
function planToTell(world: World, agent: Agent, mind: Mind, topic: MemoryRecord): Mind {
  if (mind.planDay !== dayOf(world.tick) || mind.plan.some((s) => s.with && !s.done && s.at > planMinute(world.tick))) return mind;
  const friend = bestFriend(world, agent.id);
  if (!friend || topic.about.includes(friend.id)) return mind;
  const now = planMinute(world.tick);
  const index = mind.plan.findIndex((s) => s.at > now && s.goal === "wander" && !s.with && s.room !== "habitat");
  if (index < 0) return mind;
  const plan = mind.plan.map((s, i) =>
    i === index ? { ...s, label: `Tell ${short(friend)} that ${topic.fact}`, with: friend.id, topic: topic.topic, goal: "chat" as GoalKind, revised: true } : s,
  );
  return { ...mind, plan };
}

/** Planowana wizyta w tej chwili: dokąd iść i co myśleć. Używa jej mózg regułowy (rules.ts) w czasie wolnym. */
export function plannedVisit(world: World, agent: Agent): { room: RoomId; with: AgentId; thought: string } | null {
  if (!isCrew(agent.id)) return null;
  const mind = world.minds?.[agent.id];
  const step = mind ? currentStep(mind, world.tick) : null;
  if (!step?.with || step.done) return null;
  const target = world.agents.find((a) => a.id === step.with);
  if (!target || target.action === "sleeping") return null;
  const room = target.action === "walking" ? target.targetRoom : target.room;
  const thought = step.topic ? `I have to tell ${short(target)} the news.` : `I want to spend some time with ${short(target)}.`;
  return { room, with: target.id, thought };
}

/** Z kim agent chce teraz rozmawiać (silnik wybiera go na rozmówcę, jeśli jest obok). */
export function plannedPartner(world: World, id: AgentId): AgentId | null {
  if (!isCrew(id)) return null;
  const mind = world.minds?.[id];
  const step = mind ? currentStep(mind, world.tick) : null;
  return step?.with && !step.done ? step.with : null;
}

// ---------- Plotki w rozmowie ----------

const TELL = ["Did you hear? {Fact}.", "{name}, word is {fact}.", "Between us, {fact}.", "You won't believe it: {fact}."] as const;
const HEAR = ["No way! Really?", "Huh. I had no idea.", "That explains a lot.", "Thanks for telling me, {name}.", "I'll keep an eye out."] as const;
const IRIS_HEAR = ["Noted in my log. Thank you.", "Interesting. Updating my records."] as const;

/** Czy agent już komuś opowiedział o tym temacie (wspomnienie rozmowy z tym tematem dotyczy tej osoby). */
const toldTo = (mind: Mind, topic: string, id: AgentId) => mind.memories.some((m) => m.topic === topic && m.kind === "conversation" && m.about.includes(id));

const timesTold = (mind: Mind, topic: string) => mind.memories.filter((m) => m.topic === topic && m.text.startsWith("Told ")).length;

/**
 * O czym mówca opowie słuchaczowi: najważniejszy świeży temat, którego słuchacz nie zna i który nie dotyczy żadnego z nich.
 * Jeśli plan mówi "powiedz X o Y", to wygrywa właśnie Y. Brak tematu = null = zwykła pogawędka.
 */
export function gossipFor(world: World, speaker: Agent, listener: Agent): { line: string; reply: string; topic: string } | null {
  if (!isCrew(speaker.id)) return null;
  const mine = world.minds?.[speaker.id];
  if (!mine) return null;
  const theirs = isCrew(listener.id) ? world.minds?.[listener.id] : undefined;
  const candidates = knownTopics(mine).filter(
    (m) =>
      m.importance >= SHARE_AT &&
      !m.about.includes(speaker.id) &&
      !m.about.includes(listener.id) &&
      !toldTo(mine, m.topic!, listener.id) &&
      timesTold(mine, m.topic!) < TELL_AT_MOST &&
      !(theirs && knows(theirs, m.topic!)),
  );
  if (candidates.length === 0) return null;
  const step = currentStep(mine, world.tick);
  const planned = step?.with === listener.id ? candidates.find((m) => m.topic === step.topic) : undefined;
  const best = planned ?? [...candidates].sort((a, b) => b.importance * RECENCY_DECAY ** (world.tick - b.tick) - a.importance * RECENCY_DECAY ** (world.tick - a.tick))[0];
  const fact = best.fact ?? best.text;
  const pickFrom = <T,>(list: readonly T[]) => list[(world.tick + best.id) % list.length];
  const line = pickFrom(TELL).replace("{Fact}", capitalize(fact)).replace("{fact}", fact).replace("{name}", short(listener));
  const reply = pickFrom(listener.organic ? HEAR : IRIS_HEAR).replace("{name}", short(speaker));
  return { line, reply, topic: best.topic! };
}

// ---------- 3. Refleksja ----------

/** Wnioski z ostatnich wspomnień (bez modelu językowego): o ludziach, o tematach i o własnym nastroju. */
export function reflectByRules(world: World, agent: Agent, mind: Mind): NewMemory[] {
  const recent = mind.memories.filter((m) => m.kind !== "plan" && m.kind !== "reflection").slice(-25);
  const previous = new Set(mind.memories.filter((m) => m.kind === "reflection").slice(-6).map((m) => m.text));
  const insights: NewMemory[] = [];
  const add = (insight: NewMemory) => {
    if (insights.length < 2 && !previous.has(insight.text)) insights.push(insight);
  };

  // a) O kim najczęściej myślę? Relacja mówi, czy to przyjaciel, rywal, czy po prostu ktoś bliżej.
  const people = new Map<AgentId, number[]>();
  for (const m of recent) for (const id of m.about) if (id !== agent.id) people.set(id, [...(people.get(id) ?? []), m.id]);
  const top = [...people.entries()].sort((a, b) => b[1].length - a[1].length || Math.abs(getBond(world.bonds, agent.id, b[0])) - Math.abs(getBond(world.bonds, agent.id, a[0])))[0];
  const person = top && top[1].length >= 3 ? world.agents.find((a) => a.id === top[0]) : undefined;
  if (person && top) {
    const name = short(person);
    const label = bondLabel(getBond(world.bonds, agent.id, person.id));
    const text =
      label === "friend"
        ? `I really enjoy ${name}'s company. We are becoming close.`
        : label === "rival"
          ? `${name} and I keep clashing. I should be careful around ${name}.`
          : `I keep running into ${name}. Maybe we should talk more.`;
    add({ kind: "reflection", text, importance: 7, about: [person.id], evidence: top[1].slice(-5) });
  }

  // b) O czym wszyscy mówią? Temat, który wraca w kilku wspomnieniach (albo bardzo ważny).
  const topics = new Map<string, MemoryRecord[]>();
  for (const m of recent) if (m.topic) topics.set(m.topic, [...(topics.get(m.topic) ?? []), m]);
  const hot = [...topics.values()].sort((a, b) => b.length - a.length || b[0].importance - a[0].importance)[0];
  if (hot && (hot.length >= 2 || hot[0].importance >= 6)) {
    const fact = hot[0].fact ?? hot[0].text;
    const text = hot.length >= 2 ? `Everyone seems to be talking about how ${fact}.` : `I keep thinking about how ${fact}.`;
    add({ kind: "reflection", text, importance: 6, about: hot[0].about, evidence: hot.map((m) => m.id).slice(-5) });
  }

  // c) Jak się czuję?
  if (agent.organic && agent.mood < 35) add({ kind: "reflection", text: "I have been feeling low lately. I need more time with friends.", importance: 6 });
  else if (agent.mood > 75) add({ kind: "reflection", text: "Life in Kepler Town is good right now.", importance: 4 });

  return insights;
}

// ---------- Krok umysłów po ticku silnika ----------

const EVENT_FACT = {
  outage: (clock: string) => `the power went out at ${clock}`,
  meteor: (clock: string) => `a meteor storm hit the station at ${clock}`,
  birthday: (_clock: string, host: string) => `${host} is having a birthday party in the Nebula Lounge`,
} as const;
const EVENT_IMPORTANCE = { outage: 8, meteor: 8, birthday: 6 } as const;
const EVENT_STEP = { outage: "Power outage! Stay calm and help out", meteor: "Meteor storm! Take shelter", birthday: "Go to the birthday party" } as const;

/**
 * Wszystko, co umysły robią po jednym ticku: plan po przebudzeniu, obserwacje, rozmowy i plotki, refleksje.
 * `before` to świat przed tickiem (żeby wiedzieć, co się zmieniło), `after` po ticku. Bez losowości.
 */
export function stepMinds(before: World, after: World): World {
  if (!after.minds) return after;
  const now = after.tick;
  const day = dayOf(now);
  const clock = stationClock(now);
  const minds: Minds = { ...after.minds };
  const byId = new Map(after.agents.map((a) => [a.id, a]));
  const wasById = new Map(before.agents.map((a) => [a.id, a]));
  const eventStarted = after.event && after.event.startedAt === now ? after.event : null;

  // Kłótnie i miłe gesty gracza w tym ticku: świadkowie to zapamiętają i rozniosą.
  const scenes: { a: Agent; b: Agent; topic: string; fact: string; importance: number }[] = [];
  for (const a of after.agents) {
    const b = a.talk ? byId.get(a.talk.with) : undefined;
    if (!a.talk || !b || a.id > b.id) continue;
    const place = getRoom(a.room).name;
    const pair = [a.id, b.id].join("|");
    if (a.talk.tone === "quarrel") scenes.push({ a, b, topic: `quarrel:${pair}:${day}`, fact: `${short(a)} and ${short(b)} argued in the ${place}`, importance: 5 });
    else if (a.talk.tone === "warm" && (a.id === "player" || b.id === "player")) {
      const [p, other] = a.id === "player" ? [a, b] : [b, a];
      scenes.push({ a: p, b: other, topic: `nice:${pair}:${day}`, fact: `${short(p)} was really nice to ${short(other)}`, importance: 4 });
    }
  }

  for (const agent of after.agents) {
    if (!isCrew(agent.id)) continue;
    let mind = minds[agent.id];
    if (!mind) continue;
    const was = wasById.get(agent.id);
    const awake = agent.action !== "sleeping";

    // Plan na dziś: układany po przebudzeniu (śpiący jeszcze nie planują).
    if (awake && mind.planDay !== day) {
      const plan = makePlan(after, agent, mind, day);
      const work = plan.find((s) => s.goal === "work")?.label;
      const visit = plan.find((s) => s.with)?.label;
      mind = { ...mind, plan, planDay: day, planSource: "rules" };
      mind = remember(mind, now, { kind: "plan", text: `Planned my day: ${[work, visit].filter(Boolean).join(", then ").toLowerCase() || "a quiet day"}.`, importance: 3 });
    }

    // Obserwacje zwykłego dnia (mało ważne).
    if (was?.action === "sleeping" && awake) mind = remember(mind, now, { kind: "observation", text: `Woke up at ${clock}.`, importance: 1 });
    if (agent.action === "eating" && was?.action !== "eating") {
      const company = after.agents.filter((o) => o.id !== agent.id && o.room === agent.room && o.action === "eating").slice(0, 3);
      const text = company.length ? `Had a meal with ${company.map(short).join(", ")}.` : "Had a meal alone in the Canteen.";
      mind = remember(mind, now, { kind: "observation", text, importance: company.length ? 2 : 1, about: company.map((o) => o.id) });
    }

    // Odkrycie w pracy: raz dziennie coś z osobowości (zepsuty zawór, dojrzałe pomidory). To zaczątek plotek.
    if (agent.action === "working" && was?.action !== "working" && agent.room === agent.workRoom) {
      const persona = PERSONAS[agent.id];
      const found = persona.discoveries[(day + agent.id.length) % persona.discoveries.length];
      const topic = `disc:${agent.id}:${found.key}:${day}`;
      if (!mind.memories.some((m) => m.topic?.startsWith(`disc:${agent.id}:`) && m.topic.endsWith(`:${day}`))) {
        mind = remember(mind, now, { kind: "observation", text: `Noticed at work: ${found.fact}.`, importance: found.importance, about: found.about, topic, fact: found.fact });
      }
    }

    // Zdarzenie: każdy przytomny je zauważa i zmienia plan.
    if (eventStarted && awake) {
      const host = eventStarted.hostId ? byId.get(eventStarted.hostId) : undefined;
      const fact = EVENT_FACT[eventStarted.kind](clock, host ? short(host) : "someone");
      const topic = `event:${eventStarted.kind}:${eventStarted.startedAt}`;
      mind = remember(mind, now, { kind: "observation", text: capitalize(`${fact}.`), importance: EVENT_IMPORTANCE[eventStarted.kind], about: host ? [host.id] : [], topic, fact });
      const plan = eventPlan(agent, eventStarted, now);
      if (plan) mind = revisePlan(mind, now, { label: EVENT_STEP[eventStarted.kind], room: plan.room, goal: plan.goal });
    }

    // Rozmowa w tym ticku: zapamiętują ją obie strony. Słuchacz plotki uczy się nowego faktu.
    const other = agent.talk ? byId.get(agent.talk.with) : undefined;
    if (agent.talk && other) {
      const name = short(other);
      const place = getRoom(agent.room).name;
      const plus = other.id === "player" ? 1 : 0;
      const known = agent.talk.topic ? knownTopics(mind).find((m) => m.topic === agent.talk!.topic) : undefined;
      const source = agent.talk.topic && !agent.talk.told && isCrew(other.id) && after.minds[other.id] ? knownTopics(after.minds[other.id]!).find((m) => m.topic === agent.talk!.topic) : undefined;
      if (agent.talk.topic && agent.talk.told && known) {
        mind = remember(mind, now, { kind: "conversation", text: `Told ${name} that ${known.fact}.`, importance: 3 + plus, about: [other.id], topic: known.topic, fact: known.fact });
      } else if (agent.talk.topic && source && !knows(mind, source.topic!)) {
        const learned: NewMemory = {
          kind: "conversation",
          text: `${name} told me that ${source.fact}.`,
          importance: Math.max(2, source.importance - 1),
          about: [...new Set([...source.about, other.id])],
          topic: source.topic,
          fact: source.fact,
        };
        mind = remember(mind, now, learned);
        const record = mind.memories.at(-1)!;
        if (record.importance >= 5) mind = planToTell(after, agent, mind, record);
      } else {
        const tone = agent.talk.tone;
        const said = other.speech ? ` ${name} said: "${other.speech}"` : "";
        const text = tone === "quarrel" ? `Argued with ${name} in the ${place}.${said}` : `Talked with ${name} in the ${place}.${said}`;
        mind = remember(mind, now, { kind: "conversation", text, importance: (tone === "quarrel" ? 6 : tone === "warm" ? 3 : 2) + plus, about: [other.id] });
      }
      // Gracz to nowa osoba w miasteczku: o pierwszym spotkaniu warto opowiedzieć innym.
      if (other.id === "player" && !knows(mind, "player:new")) {
        const fact = `${name} is the new ${other.role.toLowerCase()} in town`;
        mind = remember(mind, now, { kind: "observation", text: `Met ${name}, the newcomer.`, importance: 5, about: ["player"], topic: "player:new", fact });
      }
      // Wizyta z planu się udała.
      if (mind.plan.some((s) => s.with === other.id && !s.done)) {
        mind = { ...mind, plan: mind.plan.map((s) => (s.with === other.id ? { ...s, done: true } : s)) };
      }
    }

    // Świadek kłótni albo miłego gestu w tym samym pokoju.
    for (const scene of scenes) {
      if (!awake || agent.action === "walking" || agent.id === scene.a.id || agent.id === scene.b.id || agent.room !== scene.a.room) continue;
      if (knows(mind, scene.topic)) continue;
      mind = remember(mind, now, { kind: "observation", text: `Saw that ${scene.fact}.`, importance: scene.importance, about: [scene.a.id, scene.b.id], topic: scene.topic, fact: scene.fact });
    }

    // Refleksja, gdy nazbierało się dość ważnych rzeczy (i agent akurat ma chwilę).
    if (mind.sinceReflection >= REFLECT_AT && awake && agent.action !== "walking") {
      for (const insight of reflectByRules(after, agent, mind)) mind = remember(mind, now, { ...insight, source: "rules" });
      mind = { ...mind, sinceReflection: 0 };
    }

    minds[agent.id] = mind;
  }
  return { ...after, minds };
}

// ---------- Wyniki z modelu językowego (opcjonalnie, przez lokalne Claude CLI) ----------

/** Plan od modelu zastępuje plan z reguł (jeśli dotyczy dzisiejszego dnia). Wizyty i kroki zmienione zostają. */
export function applyAiPlan(world: World, id: CrewId, day: number, steps: Pick<PlanStep, "at" | "label" | "room" | "goal">[]): World {
  const mind = world.minds?.[id];
  if (!mind || mind.planDay !== day || steps.length === 0) return world;
  const kept = mind.plan.filter((s) => s.with || s.revised);
  const plan = [...steps.map((s) => ({ ...s, label: capitalize(s.label) })), ...kept].sort((a, b) => a.at - b.at);
  return { ...world, minds: { ...world.minds, [id]: { ...mind, plan, planSource: "ai" } } };
}

/** Refleksje od modelu trafiają do pamięci jak każde inne (z oznaczeniem źródła). */
export function applyAiReflections(world: World, id: CrewId, insights: string[]): World {
  let mind = world.minds?.[id];
  if (!mind) return world;
  for (const text of insights) mind = remember(mind, world.tick, { kind: "reflection", text, importance: 7, source: "ai" });
  return { ...world, minds: { ...world.minds, [id]: mind } };
}

/**
 * Rozmowa wymyślona przez model: pokazujemy ją w dymkach i zapisujemy obu stronom,
 * ale tylko jeśli oboje nadal stoją razem i nie śpią (odpowiedź przychodzi po kilku sekundach).
 */
export function applyAiDialogue(world: World, a: CrewId, b: CrewId, line: string, reply: string): World {
  const speaker = world.agents.find((x) => x.id === a);
  const listener = world.agents.find((x) => x.id === b);
  const ok = (x?: Agent) => x && x.action !== "sleeping" && x.action !== "walking";
  if (!speaker || !listener || !ok(speaker) || !ok(listener) || speaker.room !== listener.room) return world;
  const agents = world.agents.map((x) =>
    x.id === a ? { ...x, speech: line, talk: { with: b, tone: "neutral" as const } } : x.id === b ? { ...x, speech: reply, talk: { with: a, tone: "neutral" as const } } : x,
  );
  const minds = { ...world.minds };
  const place = getRoom(speaker.room).name;
  for (const [self, other, said] of [
    [speaker, listener, reply],
    [listener, speaker, line],
  ] as const) {
    const mind = minds[self.id as CrewId];
    if (mind) minds[self.id as CrewId] = remember(mind, world.tick, { kind: "conversation", text: `Talked with ${short(other)} in the ${place}. ${short(other)} said: "${said}"`, importance: 3, about: [other.id], source: "ai" });
  }
  const text = `${stationClock(world.tick)} ${short(speaker)} to ${short(listener)}: "${line}" / "${reply}"`;
  return { ...world, agents, minds, log: [{ id: world.nextLogId, tick: world.tick, text }, ...world.log].slice(0, 40), nextLogId: world.nextLogId + 1 };
}
