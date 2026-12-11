import type { Agent, GoalKind } from "./types";

// Bank krótkich zdań dla darmowego "mózgu" regułowego. {name} zamieniamy na imię rozmówcy.
// Teksty gry są po angielsku.

export const THOUGHTS: Record<GoalKind, readonly string[]> = {
  work: ["Back to work. The colony will not run itself.", "Work first, coffee later.", "Let me see what changed overnight."],
  eat: ["My stomach is louder than the air fans. Canteen!", "I need food before I make a mistake.", "I hope Yuki made noodles today."],
  sleep: ["I can barely keep my eyes open. Bed time.", "Ten minutes of sleep. Maybe twenty.", "If I sit down, I will fall asleep. Better in my pod."],
  chat: ["It is too quiet. I want to talk to someone.", "I should check on my neighbours.", "Some company would help right now."],
  wander: ["Let me stretch my legs.", "A short walk around town.", "I will take the long way."],
};

export const IRIS_THOUGHTS: Record<GoalKind, readonly string[]> = {
  work: ["Running diagnostics. All districts nominal.", "Monitoring air quality. 21% oxygen.", "Logging 4,812 sensor readings per second."],
  eat: ["I do not eat. Rerouting to work."],
  sleep: ["I do not sleep. Rerouting to work."],
  chat: ["Town morale is low. Social protocol engaged.", "I will project my hologram near a resident."],
  wander: ["Projecting into another district to check the sensors.", "A walk, as humans call it."],
};

/** Zaczepka zależna od stanu mówiącego i jego pracy. */
export function openingLines(speaker: Agent): readonly string[] {
  if (speaker.id === "iris") {
    return ["{name}, your heart rate is elevated. Everything okay?", "Good to see you, {name}. Sensors say you need a break.", "{name}, did you know this town has 312 bolts per street?"];
  }
  if (speaker.hunger > 55) return ["{name}, is there any real food left?", "I would trade my shift for a hot meal.", "Did someone finish the noodles again?"];
  if (speaker.fatigue > 55) return ["{name}, I am running on fumes.", "How are you still awake, {name}?", "I could sleep standing up."];
  switch (speaker.workRoom) {
    case "lifesupport":
      return ["The air fans make a funny noise again, {name}.", "Valve three is sticky. Remind me to fix it.", "{name}, do not touch my wrench."];
    case "clinic":
      return ["{name}, when did you last drink water?", "I miss Earth. The rain, mostly.", "Your check-up is due, {name}."];
    case "greenhouse":
      return ["{name}, the tomatoes are finally red!", "I named a cucumber after you, {name}.", "Plants grow faster when you talk to them."];
    case "hangar":
      return ["{name}, want to see the shuttle engine?", "One day I will fly us to the rings.", "Race you to the plaza, {name}!"];
    case "canteen":
      return ["{name}, try my new space noodles!", "Who keeps stealing the hot sauce?", "Lunch is at noon, {name}. Do not be late."];
    case "lounge":
      return ["{name}, open mic tonight. You in?", "I wrote a song about the stars.", "Heard the latest gossip, {name}?"];
    default:
      return ["{name}, status report?", "Report by noon, {name}.", "Quiet day. I like quiet days."];
  }
}

export const REPLIES: readonly string[] = [
  "Ha, same here.",
  "Tell me about it.",
  "I will look into it.",
  "Thanks, I needed that.",
  "Not now, but later, sure.",
  "You worry too much.",
  "Copy that.",
  "Sounds great!",
];

export const IRIS_REPLIES: readonly string[] = ["Acknowledged.", "Noted in my log.", "That is statistically unlikely.", "I appreciate the company."];
