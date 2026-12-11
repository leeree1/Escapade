import { Coffee, Footprints, type LucideIcon, MessageCircle, Moon, Utensils, Wrench } from "lucide-react";
import type { Action, GoalKind } from "@/sim/types";

// Podpisy i ikonki czynności, wspólne dla mapy i panelu agenta.

export const ACTION_LABEL: Record<Action, string> = {
  walking: "walking",
  working: "working",
  eating: "eating",
  sleeping: "sleeping",
  chatting: "chatting",
  idle: "taking a break",
};

export const ACTION_ICON: Record<Action, LucideIcon> = {
  walking: Footprints,
  working: Wrench,
  eating: Utensils,
  sleeping: Moon,
  chatting: MessageCircle,
  idle: Coffee,
};

export const GOAL_LABEL: Record<GoalKind, string> = {
  work: "Work",
  eat: "Eat",
  sleep: "Sleep",
  chat: "Find company",
  wander: "Stretch legs",
};
