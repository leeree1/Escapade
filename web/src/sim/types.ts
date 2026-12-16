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
  | "haddad";
/** Id mieszkańca. W miasteczku jest tylko ośmioro stałych mieszkańców. */
export type AgentId = CrewId;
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

/** Znak rozpoznawczy załogi oraz dodatkowe fryzury portretów ("short" = same włosy bazowe). */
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
  /**
   * Zadanie z polecenia gracza albo własny pomysł (budowa, rozmowa z kimś, eliminacja). Opcjonalne:
   * starsze zapisy i testy go nie mają, a brak = zwykły dzień według reguł. Patrz sim/projects.ts.
   */
  task?: Task | null;
}

// ---------- Polecenia i projekty (sim/commands.ts, sim/projects.ts) ----------

/** Nowe moduły stacji, które mieszkańcy mogą dobudować na wolnych działkach przy pokładzie. */
export type ModuleKind = "observatory" | "gym" | "library" | "workshop" | "arcade" | "garden";
/** Rzeczy, które da się postawić w istniejącym pokoju. */
export type ObjectKind = "statue" | "bench" | "plant" | "lamp" | "telescope" | "robot" | "fountain" | "jukebox";

/** Kto wymyślił zadanie: gracz w terminalu czy sam mieszkaniec. */
export type TaskOrigin = "player" | "self";

export type Task =
  /** plot/slot powtarzamy z projektu, żeby widok wiedział, gdzie postawić budowniczego, bez szukania w świecie. */
  | { kind: "build"; projectId: number; room: RoomId; plot?: number; slot?: number; by: TaskOrigin; since: number }
  | { kind: "talk"; target: CrewId; room: RoomId; line?: string; by: TaskOrigin; since: number }
  | { kind: "harm"; target: CrewId; room: RoomId; by: TaskOrigin; since: number };

interface ProjectBase {
  id: number;
  /** Nazwa do dziennika i etykiety 3D, np. "Kral's Workshop". */
  name: string;
  builder: CrewId;
  /** Pokój, w którym budowniczy pracuje (przy module: pokój, do którego moduł jest doczepiony). */
  room: RoomId;
  by: TaskOrigin;
  startedAt: number;
  /** Ile ticków pracy już włożono i ile trzeba w sumie. */
  work: number;
  needed: number;
  /** Tick ukończenia albo null (w budowie). */
  doneAt: number | null;
}

export type Project =
  | (ProjectBase & { type: "module"; kind: ModuleKind; /** Numer działki (PLOTS w sim/projects.ts). */ plot: number })
  | (ProjectBase & { type: "object"; kind: ObjectKind; /** Miejsce w pokoju (0-2). */ slot: number });

/** Mieszkaniec, który odszedł z gry. W jego miejscu stoi pomnik. */
export interface Fallen {
  id: CrewId;
  name: string;
  role: string;
  room: RoomId;
  tick: number;
  /** Kto go wyeliminował (null = nieznany powód). */
  by: CrewId | null;
  look: Look;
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
  /**
   * Umysły mieszkańców (pamięć, refleksje, plan dnia). Opcjonalne: bez nich symulacja działa dokładnie jak wcześniej
   * (stare testy, Storybook), a gra dokłada je przez addMinds (sim/mind.ts).
   */
  minds?: Minds;
  /**
   * Budowy (moduły i obiekty). Opcjonalne jak umysły: bez tego pola mieszkańcy nie wymyślają własnych projektów
   * (stare testy dalej działają tak samo), a gra dokłada je przez addTown (sim/projects.ts).
   */
  projects?: Project[];
  nextProjectId?: number;
  /** Ci, którzy odeszli (ich pomniki). */
  fallen?: Fallen[];
}

/** Źródło losowości (wstrzykiwane, żeby testy były powtarzalne). Zwraca liczbę z [0, 1). */
export type Rng = () => number;
