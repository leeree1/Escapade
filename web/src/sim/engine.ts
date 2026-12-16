import { eventMoodDelta, stepEvents } from "./events";
import { IRIS_REPLIES, REPLIES } from "./lines";
import { chatLines, quarrelChance, replyLines } from "./mood";
import { gossipFor, plannedPartner } from "./mind";
import { pick } from "./random";
import { adjustBond, bondLabel, CHAT_GAIN, getBond, growTogether, QUARREL_LOSS } from "./relations";
import { decideByRules, normalizeDecision } from "./rules";
import { getRoom, nextRoom, stationClock } from "./station";
import type { Action, Agent, AgentId, Decision, GoalKind, LogEntry, Rng, Tone, World } from "./types";

// Jeden krok symulacji ("tick" = 10 minut czasu stacji). Czysta funkcja:
// dostaje stary świat i zwraca NOWY (nic nie mutuje), więc React może go po prostu podmienić w stanie.

/** Ile ticków obowiązuje cel wybrany przez AI. */
export const AI_LOCK_TICKS = 3;
const MEMORY_SIZE = 5;
const LOG_SIZE = 40;

const ACTION_FOR_GOAL: Record<GoalKind, Action> = {
  work: "working",
  eat: "eating",
  sleep: "sleeping",
  chat: "chatting",
  wander: "idle",
};

/** Potrzeby trzymamy jako ułamki (zmieniają się powoli), a zaokrąglamy dopiero do wyświetlenia. */
export const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value * 10) / 10));

/** "Captain Mara Okafor" -> "Okafor": krótkie imię do dziennika i dymków. */
export function shortName(agent: Pick<Agent, "name">): string {
  return agent.name.split(" ").at(-1) ?? agent.name;
}

function remember(agent: Agent, note: string): Agent {
  return { ...agent, memory: [...agent.memory, note].slice(-MEMORY_SIZE) };
}

/** Zmiana potrzeb i nastroju po jednym ticku. `eventMood` to dodatkowy wpływ zdarzenia losowego. */
export function applyNeeds(agent: Agent, alone: boolean, eventMood = 0): Agent {
  let { hunger, fatigue, mood } = agent;
  if (agent.organic) {
    // Tempo dobrane do doby: ok. 16 h czuwania podnosi zmęczenie o ~70, 8 h snu je zbija.
    hunger += agent.action === "eating" ? -15 : agent.action === "sleeping" ? 0.3 : 1;
    fatigue += agent.action === "sleeping" ? -1.6 : agent.action === "working" ? 0.8 : 0.6;
    if (hunger > 70) mood -= 1;
    if (fatigue > 70) mood -= 1;
  }
  if (agent.action === "eating") mood += 1.5;
  if (agent.action === "working") mood += 0.3;
  if (agent.action === "chatting") mood += 0.5;
  // Samotność powoli psuje humor, więc mieszkańcy sami szukają towarzystwa.
  if (alone && agent.action !== "sleeping" && agent.organic) mood -= 0.8;
  mood += eventMood;
  return { ...agent, hunger: clamp(hunger), fatigue: clamp(fatigue), mood: clamp(mood) };
}

/** Do kogo idzie mieszkaniec z zadaniem "talk" (albo null). */
function talkTarget(agent: Agent): AgentId | null {
  return agent.task?.kind === "talk" ? agent.task.target : null;
}

export function tick(world: World, overrides: Partial<Record<AgentId, Decision>>, rng: Rng): World {
  const now = world.tick + 1;
  const clock = stationClock(now);
  const events: string[] = [];

  // 0. Zdarzenia losowe: koniec trwającego albo (czasem) początek nowego. Decyzje widzą już nowy stan.
  const stepped = stepEvents(world, now, rng);
  events.push(...stepped.log);
  const live: World = { ...world, event: stepped.event, calmUntil: stepped.calmUntil };
  const event = stepped.event;
  const started = event !== null && event.startedAt === now;
  let bonds = world.bonds;

  // 1. Decyzje i ruch: każdy agent robi krok w stronę celu albo zaczyna czynność na miejscu.
  let agents = world.agents.map((agent): Agent => {
    // Kto ma zadanie (polecenie z terminala, własny projekt), ten je wykonuje: cel z AI go nie odciąga.
    const override = agent.task ? undefined : overrides[agent.id];
    const choice = override ? normalizeDecision(agent, override) : decideByRules(agent, live, rng);

    const room = agent.room === choice.room ? agent.room : nextRoom(agent.room, choice.room);
    const action: Action = room === choice.room ? ACTION_FOR_GOAL[choice.goal] : "walking";

    let next: Agent = {
      ...agent,
      goal: choice.goal,
      targetRoom: choice.room,
      thought: choice.thought,
      source: choice.source,
      lockedUntil: override ? now + AI_LOCK_TICKS : agent.lockedUntil,
      room,
      action,
      speech: choice.say ?? null,
      talk: null,
      // Solenizant dostaje humoru od razu, gdy zaczyna się jego impreza.
      mood: started && event?.hostId === agent.id ? clamp(agent.mood + 10) : agent.mood,
    };

    const who = shortName(agent);
    if (choice.say) events.push(`${who}: "${choice.say}"`);
    if (action !== agent.action) {
      if (agent.action === "sleeping") {
        events.push(`${who} woke up.`);
        next = remember(next, `Woke up at ${clock}.`);
      }
      if (action === "sleeping") {
        events.push(`${who} went to sleep in ${getRoom(room).name}.`);
      }
      if (action === "eating") {
        events.push(`${who} is eating in the ${getRoom(room).name}.`);
        next = remember(next, `Ate in the canteen at ${clock}.`);
      }
    }
    return next;
  });

  // 2. Rozmowy: w każdym pokoju z co najmniej dwiema przytomnymi osobami może paść krótka wymiana zdań.
  for (const room of new Set(agents.map((a) => a.room))) {
    // Polecenie "porozmawiaj z X": kto dotarł do X, zaczyna rozmowę od razu (i budzi śpiącego).
    const ready = (a: Agent) => a.room === room && a.action !== "walking" && !a.speech;
    const seeker = agents.find((a) => ready(a) && a.task?.kind === "talk" && agents.some((b) => b.id === talkTarget(a) && ready(b)));
    const sought = seeker ? talkTarget(seeker) : null;
    const present = agents.filter((a) => ready(a) && (a.action !== "sleeping" || a.id === sought));
    if (present.length < 2) continue;

    // W pracy rozmawia się rzadko, przy jedzeniu i wieczorem częściej, a kto szuka towarzystwa, zaczyna od razu.
    // Z umysłami mówcę losujemy spośród szukających rozmowy (inaczej na imprezie mówiłaby tylko pierwsza osoba z listy).
    const chatters = present.filter((a) => a.goal === "chat");
    const chatter = seeker ? undefined : world.minds && chatters.length > 1 ? pick(chatters, rng) : chatters[0];
    const atWork = present.every((a) => a.action === "working");
    if (!seeker && !chatter && rng() >= (atWork ? 0.08 : 0.25)) continue;

    const speaker = seeker ?? chatter ?? pick(present, rng);
    const others = present.filter((a) => a.id !== speaker.id);
    // Z umysłami: kto przyszedł kogoś odwiedzić (plan dnia), rozmawia właśnie z tą osobą.
    const planned = sought ?? (world.minds ? plannedPartner(live, speaker.id) : null);
    const listener = others.find((a) => a.id === planned) ?? pick(others, rng);
    // Relacja i nastrój decydują, czy rozmowa będzie miła, zwykła, czy skończy się kłótnią.
    const bond = getBond(bonds, speaker.id, listener.id);
    const quarrel = rng() < quarrelChance(speaker, listener, bond);
    const tone: Tone = quarrel ? "quarrel" : bondLabel(bond) === "friend" ? "warm" : "neutral";
    const host = live.agents.find((a) => a.id === event?.hostId);
    // Z umysłami: zamiast zdania z banku mówca opowiada plotkę, której słuchacz jeszcze nie zna (sim/mind.ts).
    // Zdanie podyktowane w terminalu ("powiedz Kralowi, że...") ma pierwszeństwo przed plotką i bankiem zdań.
    const ordered = speaker.task?.kind === "talk" && speaker.task.target === listener.id ? speaker.task.line : undefined;
    const gossip = world.minds && !quarrel && !ordered ? gossipFor(live, speaker, listener) : null;
    const line =
      ordered ??
      gossip?.line ??
      pick(chatLines(speaker, event, world.tick, quarrel), rng)
        .replace("{name}", shortName(listener))
        .replace("{host}", host ? shortName(host) : shortName(listener));
    const reply = gossip?.reply ?? pick(listener.organic ? replyLines(bond, quarrel, REPLIES) : IRIS_REPLIES, rng).replace("{name}", shortName(speaker));

    bonds = adjustBond(bonds, speaker.id, listener.id, quarrel ? -QUARREL_LOSS : CHAT_GAIN);
    const moodChange = quarrel ? -5 : tone === "warm" ? 8 : 6;
    const place = getRoom(room).name;
    events.push(
      quarrel
        ? `${shortName(speaker)} and ${shortName(listener)} argued in the ${place}: "${line}" / "${reply}"`
        : `${shortName(speaker)} to ${shortName(listener)}: "${line}" / "${reply}"`,
    );
    agents = agents.map((a) => {
      if (a.id !== speaker.id && a.id !== listener.id) return a;
      const isSpeaker = a.id === speaker.id;
      const other = isSpeaker ? listener : speaker;
      const note = quarrel ? `Argued with ${shortName(other)} in ${place}.` : isSpeaker ? `Talked with ${shortName(listener)} in ${place}.` : `${shortName(speaker)} said: "${line}"`;
      return remember(
        {
          ...a,
          speech: isSpeaker ? line : reply,
          action: "chatting",
          mood: clamp(a.mood + moodChange),
          talk: gossip ? { with: other.id, tone, topic: gossip.topic, told: isSpeaker } : { with: other.id, tone },
        },
        note,
      );
    });
  }

  // 3. Potrzeby i nastrój (samotny = nikogo innego w pokoju).
  // Zdarzenie dokłada swój wpływ na nastrój (ciemność, strach, impreza).
  agents = agents.map((agent) =>
    applyNeeds(
      agent,
      !agents.some((o) => o.id !== agent.id && o.room === agent.room),
      eventMoodDelta(agent, event, world.tick),
    ),
  );

  // 4. Relacje: kto spędził tick razem z kimś przytomnym, trochę się z nim zżył.
  bonds = growTogether(bonds, agents);

  const newEntries: LogEntry[] = events.map((text, i) => ({ id: world.nextLogId + i, tick: now, text: `${clock} ${text}` }));
  // `...world` na początku: pola, których silnik nie zna (umysły, budowy, pomniki), przechodzą do następnego ticka bez zmian.
  return {
    ...world,
    tick: now,
    agents,
    log: [...newEntries.reverse(), ...world.log].slice(0, LOG_SIZE),
    nextLogId: world.nextLogId + events.length,
    event,
    calmUntil: stepped.calmUntil,
    bonds,
  };
}
