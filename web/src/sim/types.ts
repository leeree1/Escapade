// Typy gry "Station Alive": małe miasteczko na stacji kosmicznej, w stylu The Sims.
// Cała logika jest w czystych funkcjach (bez Reacta i bez sieci), więc łatwo ją testować.

export type AgentId = "okafor" | "iris" | "kral" | "sato" | "mendez" | "brooks" | "tanaka" | "haddad";
export type RoomId = "tower" | "greenhouse" | "habitat" | "hangar" | "plaza" | "canteen" | "lifesupport" | "lounge" | "clinic";

/** Co agent chce teraz robić. */
export type GoalKind = "work" | "eat" | "sleep" | "chat" | "wander";
/** Co agent robi w tej chwili (to widać na mapie). */
export type Action = "walking" | "working" | "eating" | "sleeping" | "chatting" | "idle";
/** Kto podjął decyzję: darmowe reguły czy model językowy. */
export type BrainSource = "rules" | "ai";

export interface Room {
  id: RoomId;
  name: string;
  /** Pozycja i rozmiar na mapie, w procentach szerokości/wysokości planu stacji. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Wygląd ludzika: kolory i jeden znak rozpoznawczy. */
export interface Look {
  suit: string;
  trousers: string;
  skin: string;
  hair: string;
  /** Kolor akcentu: pasek na kombinezonie i obwódka na mapie. */
  accent: string;
  /** Znak rozpoznawczy na głowie albo w ręce. */
  feature: "cap" | "goggles" | "bun" | "leaf" | "helmet" | "chef" | "headphones" | "hologram";
}

export interface Agent {
  id: AgentId;
  name: string;
  role: string;
  /** Krótki opis charakteru (trafia też do promptu Claude/Gemini). */
  persona: string;
  look: Look;
  /** Gdzie zwykle pracuje. */
  workRoom: RoomId;
  /** IRIS to hologram: nie je i nie śpi. */
  organic: boolean;
  room: RoomId;
  /** 0-100, im więcej, tym lepszy humor. */
  mood: number;
  /** 0-100, im więcej, tym bardziej zmęczony. */
  fatigue: number;
  /** 0-100, im więcej, tym bardziej głodny. */
  hunger: number;
  goal: GoalKind;
  targetRoom: RoomId;
  action: Action;
  /** Ostatnia myśl (widoczna po kliknięciu agenta). */
  thought: string;
  /** Kto wymyślił aktualny cel. */
  source: BrainSource;
  /** Do którego ticka obowiązuje cel z AI (reguły go wtedy nie nadpisują, chyba że coś jest pilne). */
  lockedUntil: number;
  /** Krótka pamięć: kilka ostatnich wydarzeń, najnowsze na końcu. */
  memory: string[];
  /** Dymek z tekstem w bieżącym ticku albo null. */
  speech: string | null;
}

/** Decyzja "mózgu": jaki cel, w którym pokoju, co agent myśli i (opcjonalnie) co mówi. */
export interface Decision {
  goal: GoalKind;
  room: RoomId;
  thought: string;
  say?: string;
  source: BrainSource;
}

export interface LogEntry {
  id: number;
  tick: number;
  text: string;
}

export interface World {
  tick: number;
  agents: Agent[];
  /** Dziennik stacji, najnowsze wpisy na początku. */
  log: LogEntry[];
  nextLogId: number;
}

/** Źródło losowości (wstrzykiwane, żeby testy były powtarzalne). Zwraca liczbę z [0, 1). */
export type Rng = () => number;
