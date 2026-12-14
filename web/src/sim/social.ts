import { traitsOf } from "./character";
import { feelingOf } from "./mood";
import { pick } from "./random";
import { bondLabel } from "./relations";
import type { Agent, Rng, SocialAct, StationEvent, Tone, Trait } from "./types";

// Interakcje gracza z mieszkańcami: porozmawiaj, zażartuj, pochwal, pokłóć się.
// Wynik zależy od relacji, nastroju i cech OBU osób, a losowość pochodzi z generatora z ziarnem.
// Funkcje są czyste: zwracają opis skutków, a zastosowanie ich do świata robi game.ts.

export const SOCIAL_ACTS: readonly SocialAct[] = ["talk", "joke", "compliment", "argue"];

export const SOCIAL_LABEL: Record<SocialAct, string> = {
  talk: "Talk",
  joke: "Joke",
  compliment: "Compliment",
  argue: "Argue",
};

export interface SocialContext {
  player: Agent;
  target: Agent;
  /** Relacja gracza z tą osobą (-100..100). */
  bond: number;
  event: StationEvent | null;
  tick: number;
}

/** Szansa na powodzenie (0.05-0.95). Kłótnia zawsze "się udaje" (to po prostu kłótnia). */
export function successChance(act: SocialAct, ctx: SocialContext): number {
  if (act === "argue") return 1;
  const mine = traitsOf(ctx.player);
  const theirs = traitsOf(ctx.target);
  const has = (list: readonly Trait[], trait: Trait) => list.includes(trait);
  const base = { talk: 0.85, joke: 0.6, compliment: 0.75 }[act];
  let chance = base + ctx.bond / 250 + (ctx.target.mood - 50) / 250;

  const feeling = feelingOf(ctx.target, ctx.event, ctx.tick);
  if (feeling === "grumpy") chance -= 0.2;
  if (feeling === "tired" || feeling === "hungry") chance -= 0.1;
  if (feeling === "cheerful" || feeling === "festive") chance += 0.1;

  if (has(mine, "sociable")) chance += 0.05;
  if (act === "joke" && has(mine, "creative")) chance += 0.15;
  if (act === "joke" && (has(theirs, "cheerful") || has(theirs, "creative"))) chance += 0.15;
  if (act === "joke" && has(theirs, "workaholic") && ctx.target.action === "working") chance -= 0.2;
  if (act === "compliment" && has(mine, "hothead")) chance -= 0.15;
  if (act === "compliment" && bondLabel(ctx.bond) === "rival") chance -= 0.25;
  // IRIS jest zawsze uprzejma, ale poczucie humoru ma... algorytmiczne.
  if (!ctx.target.organic) chance = act === "joke" ? 0.5 : 0.95;
  return Math.max(0.05, Math.min(0.95, chance));
}

export interface SocialOutcome {
  act: SocialAct;
  success: boolean;
  /** Zmiana relacji gracza z tą osobą. */
  bond: number;
  playerMood: number;
  targetMood: number;
  /** Ile przybywa graczowi potrzeby towarzystwa i zabawy. */
  social: number;
  fun: number;
  tone: Tone;
  /** Co mówi gracz i co odpowiada druga osoba ({name} = imię rozmówcy). */
  line: string;
  reply: string;
}

const LINES: Record<SocialAct, readonly string[]> = {
  talk: ["{name}, how is your day going?", "What keeps you busy today, {name}?", "Any news from your side of the station?"],
  joke: ["Why did the astronaut break up? She needed space.", "I tried to catch fog. Mist.", "The air fans are my biggest fans, {name}."],
  compliment: ["{name}, you make this station feel like home.", "Great work today, {name}.", "I love your style, {name}."],
  argue: ["{name}, you never listen!", "That was MY idea, {name}.", "Can you stop being so loud?"],
};

const GOOD_REPLIES: Record<SocialAct, readonly string[]> = {
  talk: ["Busy, but good. Thanks for asking!", "Better now. Sit with me.", "Oh, let me tell you everything."],
  joke: ["Ha! That's a good one.", "I'm stealing that joke.", "Stop it, I'm laughing!"],
  compliment: ["Aw, thank you!", "You just made my day.", "That's really kind, {name}."],
  argue: ["Oh yeah? Well, you're wrong!", "Unbelievable.", "Fine. Have it your way."],
};

const BAD_REPLIES: Record<SocialAct, readonly string[]> = {
  talk: ["Not now, {name}.", "Hm. I'm busy.", "Maybe later."],
  joke: ["...", "Was that a joke?", "I don't get it."],
  compliment: ["Uh... sure.", "What do you want, {name}?", "Okay. Weird."],
  argue: ["Whatever."],
};

/** Skutki jednej interakcji. rng() wołamy zawsze 3 razy (wynik + 2 zdania), więc przebieg jest przewidywalny. */
export function resolveSocial(act: SocialAct, ctx: SocialContext, rng: Rng): SocialOutcome {
  const success = rng() < successChance(act, ctx);
  const line = pick(LINES[act], rng);
  const reply = pick((success ? GOOD_REPLIES : BAD_REPLIES)[act], rng);
  const sociable = traitsOf(ctx.player).includes("sociable");
  const hothead = traitsOf(ctx.player).includes("hothead");
  const socialGain = (value: number) => (sociable ? value * 1.5 : value);

  if (act === "argue") {
    return { act, success, bond: -12, playerMood: hothead ? -1 : -6, targetMood: -6, social: socialGain(4), fun: hothead ? 6 : 0, tone: "quarrel", line, reply };
  }
  const friend = bondLabel(ctx.bond) === "friend";
  if (!success) {
    return { act, success, bond: act === "talk" ? -1 : -4, playerMood: -3, targetMood: -1, social: socialGain(5), fun: 0, tone: "neutral", line, reply };
  }
  const gains = {
    talk: { bond: 4, playerMood: 4, targetMood: 4, social: 18, fun: 3 },
    joke: { bond: 6, playerMood: 6, targetMood: 6, social: 14, fun: 12 },
    compliment: { bond: 7, playerMood: 3, targetMood: 8, social: 12, fun: 2 },
  }[act];
  return { act, success, ...gains, social: socialGain(gains.social), tone: friend ? "warm" : "neutral", line, reply };
}
