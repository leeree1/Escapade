import type { Feeling } from "@/sim/mood";
import type { BondLabel } from "@/sim/relations";
import type { Action, EventKind, GoalKind } from "@/sim/types";
import type { PixelIconName } from "./PixelIcon";

// Podpisy i ikonki czynności, wspólne dla mapy i panelu agenta.

export const ACTION_LABEL: Record<Action, string> = {
  walking: "walking",
  working: "working",
  eating: "eating",
  sleeping: "sleeping",
  chatting: "chatting",
  idle: "taking a break",
};

/** Ikonka pixel-art dla każdej czynności (zamiast emoji, patrz PixelIcon). */
export const ACTION_ICON: Record<Action, PixelIconName> = {
  walking: "walking",
  working: "working",
  eating: "eating",
  sleeping: "sleeping",
  chatting: "chatting",
  idle: "idle",
};

export const GOAL_LABEL: Record<GoalKind, string> = {
  work: "Work",
  eat: "Eat",
  sleep: "Sleep",
  chat: "Find company",
  wander: "Stretch legs",
};

/** Nastrój słowem (z sim/mood). */
export const FEELING_LABEL: Record<Feeling, string> = {
  cheerful: "cheerful",
  calm: "calm",
  grumpy: "grumpy",
  tired: "tired",
  hungry: "hungry",
  scared: "scared",
  festive: "festive",
};

export const BOND_LABEL: Record<BondLabel, string> = {
  friend: "friend",
  rival: "rival",
  neutral: "neutral",
};

/** Ikonka zdarzenia w pasku HUD i na mapie. */
export const EVENT_ICON: Record<EventKind, PixelIconName> = {
  outage: "bulb",
  meteor: "meteor",
  birthday: "cake",
};
