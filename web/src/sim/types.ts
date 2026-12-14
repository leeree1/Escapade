// Typy gry "Station Alive": małe miasteczko na stacji kosmicznej, w stylu The Sims.
// Cała logika jest w czystych funkcjach (bez Reacta i bez sieci), więc łatwo ją testować.

/** Stała załoga miasteczka (sterowana przez reguły albo AI). */
export type CrewId =
  | "okafor"
  | "iris"
  | "kral"
  | "sato"
  | "mendez"
  | "brooks"
  | "tanaka"
  | "haddad"
  | "rivera"
  | "novak"
  | "adeyemi"
  | "lindqvist"
  | "petrov"
  | "chen"
  | "reyes"
  | "moreau";
/** Każdy mieszkaniec: załoga (16 osób) + postać gracza ("player"), która jest 17. mieszkanką. */
export type AgentId = CrewId | "player";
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
  feature: Feature;
}

/** Znak rozpoznawczy załogi oraz fryzury z kreatora postaci ("short" = same włosy bazowe). */
export type Feature =
  | "cap"
  | "goggles"
  | "bun"
  | "leaf"
  | "helmet"
  | "chef"
  | "headphones"
  | "hologram"
  | "short"
  | "long"
  | "ponytail"
  | "spiky"
  | "curly";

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
  /** Z kim i w jakim tonie rozmawiał w tym ticku (do kolorowej ikonki w dymku) albo null. */
  talk: Talk | null;
  /** Cechy charakteru (ma je postać gracza; wpływają na plan dnia i potrzeby). */
  traits?: Trait[];
}

// ---------- Postać gracza (tryb "jak w Simsach") ----------

/** Cechy charakteru do wyboru w kreatorze (max 3). */
export type Trait = "sociable" | "loner" | "workaholic" | "night_owl" | "early_bird" | "creative" | "neat" | "hothead" | "cheerful";
export type Pronouns = "she" | "he" | "they";
/** Zawód na stacji: każdy ma swoje miejsce pracy. */
export type JobId = "engineer" | "medic" | "botanist" | "cook" | "pilot" | "musician" | "navigator";
/** Interakcje gracza z mieszkańcami. */
export type SocialAct = "talk" | "joke" | "compliment" | "argue";
/** Rzeczy do kupienia za kredyty. */
export type ItemId = "plant" | "espresso" | "shower" | "bunk" | "arcade";
/** Małe cele ("życzenia") w panelu gracza. */
export type WishId = "first_meal" | "first_shift" | "meet_three" | "make_friend" | "level_two" | "buy_item" | "feel_great" | "level_three";

/**
 * Zadanie w kolejce gracza. `progress` = ile ticków zadanie już trwa NA MIEJSCU,
 * `age` = ile ticków minęło od początku (łącznie z dojściem), żeby móc zrezygnować, gdy coś trwa za długo.
 */
export type Task =
  | { kind: "go"; room: RoomId; progress: number; age: number }
  | { kind: "eat" | "sleep" | "work" | "relax" | "shower"; progress: number; age: number }
  | { kind: "social"; act: SocialAct; with: CrewId; progress: number; age: number };

export type TaskKind = Task["kind"];

/** Potrzeby, których nie ma reszta załogi (głód i zmęczenie są w Agent). 0-100, dużo = dobrze. */
export interface PlayerNeeds {
  social: number;
  fun: number;
  hygiene: number;
}

export interface PlayerStats {
  meals: number;
  workTicks: number;
  /** Z kim gracz już rozmawiał (do życzenia "poznaj 3 osoby"). */
  met: CrewId[];
}

/** Dane gracza, których nie ma zwykły mieszkaniec. Imię i wygląd są w jej Agent (id "player"). */
export interface Player {
  pronouns: Pronouns;
  job: JobId;
  traits: Trait[];
  needs: PlayerNeeds;
  queue: Task[];
  /** Poziom kariery 1-5 i punkty doświadczenia z pracy. */
  level: number;
  xp: number;
  credits: number;
  owned: ItemId[];
  wishesDone: WishId[];
  stats: PlayerStats;
}

/** Ton rozmowy: ciepła (przyjaciele), zwykła albo kłótnia. */
export type Tone = "warm" | "neutral" | "quarrel";

export interface Talk {
  with: AgentId;
  tone: Tone;
  /** Temat plotki z tej rozmowy (klucz z pamięci, np. "disc:kral:0:2") albo brak przy zwykłej pogawędce. */
  topic?: string;
  /** true = ten agent opowiadał (zna temat), false/brak = słuchał (dopiero się dowiaduje). */
  told?: boolean;
}

/** Zdarzenia losowe na stacji. */
export type EventKind = "outage" | "meteor" | "birthday";

export interface StationEvent {
  kind: EventKind;
  /** Tick, w którym zdarzenie się zaczęło, i tick, w którym się kończy. */
  startedAt: number;
  endsAt: number;
  /** Solenizant (tylko przy urodzinach). */
  hostId: AgentId | null;
}

/**
 * Relacje: jedna liczba od -100 (wrogowie) do 100 (przyjaciele) na parę mieszkańców.
 * Klucz to posortowane id pary, np. "kral|okafor", więc (a, b) i (b, a) to ta sama relacja.
 */
export type Bonds = Record<string, number>;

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

// ---------- Umysł agenta (jak w pracy "Generative Agents", Stanford 2023) ----------

/** Rodzaj wspomnienia: obserwacja, rozmowa, refleksja (wniosek wyższego rzędu) albo plan dnia. */
export type MemoryKind = "observation" | "conversation" | "reflection" | "plan";

/** Jeden wpis w strumieniu pamięci agenta. */
export interface MemoryRecord {
  id: number;
  /** Kiedy to się stało (tick). */
  tick: number;
  kind: MemoryKind;
  text: string;
  /** Waga 1-10: "wstałem" = 1, "awaria prądu" = 8. Ważne rzeczy łatwiej sobie przypomnieć. */
  importance: number;
  /** Słowa kluczowe do liczenia trafności (relevance) przy wyszukiwaniu. */
  keywords: string[];
  /** Kogo dotyczy wspomnienie. */
  about: AgentId[];
  /** Ostatnie przypomnienie (tick): od niego liczymy "świeżość" (recency). */
  lastAccess: number;
  /** Temat plotki (klucz) i sam fakt w 3. osobie, np. "valve three in Life Support is sticky again". */
  topic?: string;
  fact?: string;
  /** Na jakich wspomnieniach opiera się refleksja (id). */
  evidence?: number[];
  /** Kto to wymyślił: reguły czy model językowy (Claude). */
  source?: BrainSource;
}

/** Jeden punkt planu dnia. `at` = minuty od 06:00 (początek doby w grze), więc noc po północy ma at > 1080. */
export interface PlanStep {
  at: number;
  label: string;
  room: RoomId;
  goal: GoalKind;
  /** Z kim chce się spotkać (wieczorna wizyta). */
  with?: AgentId;
  /** O czym chce opowiedzieć (temat plotki). */
  topic?: string;
  done?: boolean;
  /** Krok dopisany w trakcie dnia (zmiana planu, np. przez awarię). */
  revised?: boolean;
}

export interface Mind {
  memories: MemoryRecord[];
  plan: PlanStep[];
  /** Na który dzień gry jest plan (-1 = jeszcze żaden). */
  planDay: number;
  /** Suma ważności nowych wspomnień od ostatniej refleksji: po przekroczeniu progu agent się zastanawia. */
  sinceReflection: number;
  nextId: number;
  /** Kto ułożył obecny plan. */
  planSource?: BrainSource;
}

export type Minds = Partial<Record<CrewId, Mind>>;

export interface World {
  tick: number;
  agents: Agent[];
  /** Dziennik stacji, najnowsze wpisy na początku. */
  log: LogEntry[];
  nextLogId: number;
  /** Trwające zdarzenie losowe albo null. */
  event: StationEvent | null;
  /** Do którego ticka nie losujemy nowego zdarzenia (przerwa po poprzednim). */
  calmUntil: number;
  bonds: Bonds;
  /** Postać gracza albo null (tryb samej obserwacji, np. w testach i Storybooku). */
  player: Player | null;
  /**
   * Umysły mieszkańców (pamięć, refleksje, plan dnia). Opcjonalne: bez nich symulacja działa dokładnie jak wcześniej
   * (stare testy, Storybook), a gra dokłada je przez addMinds (sim/mind.ts).
   */
  minds?: Minds;
}

/** Źródło losowości (wstrzykiwane, żeby testy były powtarzalne). Zwraca liczbę z [0, 1). */
export type Rng = () => number;
