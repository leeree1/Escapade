import { isActive } from "./events";
import { openingLines } from "./lines";
import { bondLabel, RIVAL_AT } from "./relations";
import type { Agent, StationEvent } from "./types";

// Nastrój jako SŁOWO (a nie tylko liczba 0-100). Wynika z potrzeb, zdarzenia i miejsca.
// Od nastroju zależy, co mieszkaniec mówi w dymku i czy łatwo wda się w kłótnię.

export type Feeling = "cheerful" | "calm" | "grumpy" | "tired" | "hungry" | "scared" | "festive";

export const GRUMPY_BELOW = 30;
export const CHEERFUL_FROM = 65;

/** Kolejność ma znaczenie: zdarzenie > pilne potrzeby > humor. */
export function feelingOf(agent: Agent, event: StationEvent | null, tick: number): Feeling {
  if (agent.organic && isActive(event, tick)) {
    if (event.kind === "meteor") return "scared";
    if (event.kind === "birthday" && agent.room === "lounge") return "festive";
  }
  if (agent.organic && agent.fatigue > 70) return "tired";
  if (agent.organic && agent.hunger > 70) return "hungry";
  if (agent.mood >= CHEERFUL_FROM) return "cheerful";
  if (agent.mood < GRUMPY_BELOW) return "grumpy";
  return "calm";
}

// Krótkie zdania do dymków. {name} = imię rozmówcy, {host} = solenizant. Teksty gry są po angielsku.

const MOOD_LINES: Partial<Record<Feeling, readonly string[]>> = {
  cheerful: ["{name}, what a great day on the station!", "I feel like I could fix anything today.", "{name}, you look happy too!"],
  grumpy: ["{name}, not now. Really.", "Everything on this station squeaks.", "Who left the airlock dirty again?"],
};

const EVENT_LINES: Record<StationEvent["kind"], readonly string[]> = {
  outage: ["{name}, who turned off the lights?", "I can't see my own hands.", "Good thing the noodles are still warm."],
  meteor: ["Hear that, {name}? Rocks on the hull.", "Stay away from the windows!", "I am not scared. Just... careful."],
  birthday: ["Happy birthday, {host}!", "{name}, save me a piece of cake!", "Turn the music up!"],
};

const FRIEND_REPLIES: readonly string[] = ["Always good to see you, {name}!", "Ha! You always make my day.", "Anything for you, {name}."];
const RIVAL_REPLIES: readonly string[] = ["Whatever.", "I am busy, {name}.", "Hm."];
const QUARREL_LINES: readonly string[] = ["{name}, you did it AGAIN!", "That is my seat, {name}.", "Stop telling me how to do my job!"];
const QUARREL_REPLIES: readonly string[] = ["Oh, please. Leave me alone.", "Fine! Be like that.", "You started it!"];

/**
 * Pula zaczepek dla mówiącego: zdarzenie wygrywa (o nim się rozmawia), potem humor,
 * a na koniec zwykłe tematy z pracy (openingLines).
 */
export function chatLines(speaker: Agent, event: StationEvent | null, tick: number, quarrel: boolean): readonly string[] {
  if (quarrel) return QUARREL_LINES;
  if (isActive(event, tick) && speaker.organic) return EVENT_LINES[event.kind];
  const feeling = feelingOf(speaker, event, tick);
  return MOOD_LINES[feeling] ?? openingLines(speaker);
}

/** Pula odpowiedzi: zależy od relacji z mówiącym (przyjaciel odpowiada ciepło, rywal chłodno). */
export function replyLines(bond: number, quarrel: boolean, fallback: readonly string[]): readonly string[] {
  if (quarrel) return QUARREL_REPLIES;
  const label = bondLabel(bond);
  if (label === "friend") return FRIEND_REPLIES;
  if (label === "rival") return RIVAL_REPLIES;
  return fallback;
}

/**
 * Szansa, że rozmowa zamieni się w kłótnię. Kłócą się tylko ludzie (IRIS jest uprzejma),
 * częściej gdy ktoś ma zły humor albo para już się nie lubi.
 */
export function quarrelChance(a: Agent, b: Agent, bond: number): number {
  if (!a.organic || !b.organic) return 0;
  if (a.mood < GRUMPY_BELOW || b.mood < GRUMPY_BELOW || bond <= RIVAL_AT) return 0.4;
  return 0.04;
}
