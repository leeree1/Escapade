import { z } from "zod";
import { pick } from "./random";
import type { Agent, CrewId, Feature, JobId, Look, Player, Pronouns, Rng, RoomId, Trait, World } from "./types";

// Kreator postaci: dane do wyboru (cechy, zawody, kolory), walidacja profilu i "wstawienie" gracza do świata.
// Wszystko czyste funkcje i stałe, więc kreator w Reakcie tylko wyświetla to, co jest tutaj.

export const PLAYER_ID = "player" as const;

export const MAX_TRAITS = 3;
export const NAME_MAX = 16;

export const TRAITS: Record<Trait, { label: string; description: string }> = {
  sociable: { label: "Sociable", description: "Needs company more often, but every chat counts double." },
  loner: { label: "Loner", description: "Social need drops slowly. Likes quiet corners." },
  workaholic: { label: "Workaholic", description: "Learns faster at work and enjoys it." },
  night_owl: { label: "Night owl", description: "Wakes up and goes to bed an hour later." },
  early_bird: { label: "Early bird", description: "Up 40 minutes before everyone else." },
  creative: { label: "Creative", description: "More fun from relaxing; jokes land better." },
  neat: { label: "Neat", description: "Hygiene drops half as fast." },
  hothead: { label: "Hothead", description: "Arguments hurt less. Compliments come out awkward." },
  cheerful: { label: "Cheerful", description: "A small, steady mood boost." },
};

export const TRAIT_IDS = Object.keys(TRAITS) as Trait[];

/** Pary cech, które się wykluczają (nie da się być jednocześnie duszą towarzystwa i samotnikiem). */
export const TRAIT_CONFLICTS: readonly (readonly [Trait, Trait])[] = [
  ["sociable", "loner"],
  ["night_owl", "early_bird"],
];

/** Czy można dodać cechę do wybranych: limit i konflikty. */
export function canAddTrait(selected: readonly Trait[], trait: Trait): boolean {
  if (selected.includes(trait)) return false;
  if (selected.length >= MAX_TRAITS) return false;
  return !TRAIT_CONFLICTS.some(([a, b]) => (trait === a && selected.includes(b)) || (trait === b && selected.includes(a)));
}

export const JOBS: Record<JobId, { title: string; room: RoomId; description: string }> = {
  engineer: { title: "Engineer", room: "lifesupport", description: "Keeps the air fans and pipes running." },
  medic: { title: "Medic", room: "clinic", description: "Check-ups, bandages and good advice." },
  botanist: { title: "Botanist", room: "greenhouse", description: "Grows the station's food." },
  cook: { title: "Cook", room: "canteen", description: "Feeds everyone. Very popular." },
  pilot: { title: "Pilot", room: "hangar", description: "Flies supply runs to the rings." },
  musician: { title: "Musician", room: "lounge", description: "Plays the Nebula Lounge every night." },
  navigator: { title: "Navigator", room: "tower", description: "Plots courses in the Command Room." },
};

export const JOB_IDS = Object.keys(JOBS) as JobId[];

/** Kolory w kreatorze: skończona paleta zamiast dowolnego koloru, żeby postać pasowała do pixel-artu. */
export const SKIN_TONES = ["#f3d7bd", "#e2b896", "#c99a6e", "#a8754c", "#7a4e32", "#4e3122"] as const;
export const HAIR_COLORS = ["#17110e", "#4a2c1a", "#8a5a2b", "#d9a441", "#b8442f", "#e8e3d9", "#6b4fc9", "#2fa38f"] as const;
export const SUIT_COLORS = ["#e6e9f2", "#d4672a", "#3f8f4f", "#4b5fd6", "#6b3fa0", "#b3394f", "#2a7f8f", "#3a3f52"] as const;
export const ACCENT_COLORS = ["#f0b44c", "#5cf2b5", "#ff5fd9", "#38e1ff", "#ff8080", "#a6f28c"] as const;
export const HAIR_STYLES: readonly Feature[] = ["short", "long", "ponytail", "bun", "spiky", "curly", "cap", "headphones"];

export const HAIR_STYLE_LABEL: Partial<Record<Feature, string>> = {
  short: "Short",
  long: "Long",
  ponytail: "Ponytail",
  bun: "Bun",
  spiky: "Spiky",
  curly: "Curly",
  cap: "Cap",
  headphones: "Headphones",
};

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

/** Profil z kreatora. Walidujemy go zodem (ten sam schemat sprawdza też zapis gry). */
export const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Pick a name.")
    .max(NAME_MAX, `At most ${NAME_MAX} characters.`)
    .regex(/^[\p{L}][\p{L} .'-]*$/u, "Letters, spaces, dots, hyphens and apostrophes only."),
  pronouns: z.enum(["she", "he", "they"]),
  look: z.object({
    skin: hex,
    hair: hex,
    suit: hex,
    accent: hex,
    feature: z.enum(["short", "long", "ponytail", "bun", "spiky", "curly", "cap", "headphones"]),
  }),
  traits: z
    .array(z.enum(TRAIT_IDS as [Trait, ...Trait[]]))
    .max(MAX_TRAITS)
    .refine((list) => new Set(list).size === list.length, "Each trait only once.")
    .refine((list) => !TRAIT_CONFLICTS.some(([a, b]) => list.includes(a) && list.includes(b)), "These traits conflict."),
  job: z.enum(JOB_IDS as [JobId, ...JobId[]]),
});

export type CharacterProfile = z.infer<typeof profileSchema>;

export const RANDOM_NAMES = ["Sasza", "Nova", "Lena", "Mira", "Kai", "Iga", "Remy", "Juno", "Ola", "Theo", "Zuri", "Ash"] as const;

/** Losowa postać (przycisk "Random"). Generator wstrzykujemy, więc w testach wynik jest zawsze ten sam. */
export function randomProfile(rng: Rng): CharacterProfile {
  const traits: Trait[] = [];
  // Dwie lub trzy cechy, bez konfliktów.
  const wanted = 2 + Math.floor(rng() * 2);
  for (let tries = 0; traits.length < wanted && tries < 20; tries++) {
    const trait = pick(TRAIT_IDS, rng);
    if (canAddTrait(traits, trait)) traits.push(trait);
  }
  return {
    name: pick(RANDOM_NAMES, rng),
    pronouns: pick(["she", "he", "they"] as const, rng),
    look: {
      skin: pick(SKIN_TONES, rng),
      hair: pick(HAIR_COLORS, rng),
      suit: pick(SUIT_COLORS, rng),
      accent: pick(ACCENT_COLORS, rng),
      feature: pick(HAIR_STYLES, rng) as CharacterProfile["look"]["feature"],
    },
    traits,
    job: pick(JOB_IDS, rng),
  };
}

/** Domyślny profil na start kreatora (zaimki "she", bo tak gra domyślnie zwraca się do gracza). */
export const DEFAULT_PROFILE: CharacterProfile = {
  name: "",
  pronouns: "she",
  look: { skin: SKIN_TONES[1], hair: HAIR_COLORS[1], suit: SUIT_COLORS[3], accent: ACCENT_COLORS[0], feature: "long" },
  traits: ["sociable", "creative"],
  job: "botanist",
};

/** Ciemniejszy odcień (spodnie dobieramy z koloru kombinezonu, żeby było mniej suwaków w kreatorze). */
export function darken(color: string, amount = 0.45): string {
  const n = Number.parseInt(color.slice(1), 16);
  const channel = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount));
  return `#${[16, 8, 0].map((s) => channel(s).toString(16).padStart(2, "0")).join("")}`;
}

export function lookFromProfile(look: CharacterProfile["look"]): Look {
  return { ...look, trousers: darken(look.suit) };
}

/** Zaimki do tekstów gry: "she finished her shift", "they finished their shift". */
export const PRONOUN_FORMS: Record<Pronouns, { subject: string; possessive: string }> = {
  she: { subject: "she", possessive: "her" },
  he: { subject: "he", possessive: "his" },
  they: { subject: "they", possessive: "their" },
};

/** Tytuł zawodowy zależny od poziomu kariery: "Trainee Botanist" ... "Chief Botanist". */
const RANK = ["Trainee", "Junior", "", "Senior", "Chief"] as const;

export function careerTitle(job: JobId, level: number): string {
  const rank = RANK[Math.max(1, Math.min(RANK.length, level)) - 1];
  return `${rank} ${JOBS[job].title}`.trim();
}

/** Cechy załogi: od nich zależy, jak reagują na żarty, komplementy i kłótnie gracza. IRIS nie ma cech. */
export const CREW_TRAITS: Record<CrewId, readonly Trait[]> = {
  okafor: ["workaholic", "early_bird"],
  iris: [],
  kral: ["night_owl", "hothead"],
  sato: ["neat", "sociable"],
  mendez: ["cheerful", "creative"],
  brooks: ["hothead", "sociable"],
  tanaka: ["sociable", "cheerful"],
  haddad: ["creative", "night_owl"],
  rivera: ["hothead", "workaholic"],
  novak: ["neat", "cheerful"],
  adeyemi: ["loner", "neat"],
  lindqvist: ["creative", "loner"],
  petrov: ["hothead", "sociable"],
  chen: ["early_bird", "cheerful"],
  reyes: ["sociable", "night_owl"],
  moreau: ["cheerful", "early_bird"],
};

export function traitsOf(agent: Pick<Agent, "id" | "traits">): readonly Trait[] {
  return agent.id === PLAYER_ID ? (agent.traits ?? []) : CREW_TRAITS[agent.id];
}

/** Postać gracza jako zwykły mieszkaniec: dzięki temu reguły, mapa i rozmowy działają dla niej bez zmian. */
export function createPlayerAgent(profile: CharacterProfile): Agent {
  const name = profile.name.trim();
  return {
    id: PLAYER_ID,
    name,
    role: careerTitle(profile.job, 1),
    persona: `${name}, the newest resident. Traits: ${profile.traits.map((t) => TRAITS[t].label.toLowerCase()).join(", ") || "none"}.`,
    look: lookFromProfile(profile.look),
    workRoom: JOBS[profile.job].room,
    organic: true,
    // Start o 06:00: gracz już nie śpi, stoi w sypialni i od razu może coś zrobić.
    room: "habitat",
    mood: 65,
    fatigue: 15,
    hunger: 40,
    goal: "wander",
    targetRoom: "habitat",
    action: "idle",
    thought: "First morning on Kepler Town. Where do I start?",
    source: "rules",
    // Pierwsze pół godziny gracz rozgląda się po sypialni, zamiast od razu wracać do łóżka (06:00 to jeszcze "noc").
    lockedUntil: 3,
    memory: [],
    speech: null,
    talk: null,
    traits: [...profile.traits],
  };
}

export function createPlayer(profile: CharacterProfile): Player {
  return {
    pronouns: profile.pronouns,
    job: profile.job,
    traits: [...profile.traits],
    needs: { social: 60, fun: 60, hygiene: 75 },
    queue: [],
    level: 1,
    xp: 0,
    credits: 50,
    owned: [],
    wishesDone: [],
    stats: { meals: 0, workTicks: 0, met: [] },
  };
}

/** Nowy świat z postacią gracza jako 9. mieszkanką (profil musi przejść walidację). */
export function addPlayer(world: World, input: CharacterProfile): World {
  const profile = profileSchema.parse(input);
  const agent = createPlayerAgent(profile);
  const text = `06:00 Welcome aboard, ${agent.name}! The new ${JOBS[profile.job].title.toLowerCase()} has arrived.`;
  return {
    ...world,
    agents: [...world.agents.filter((a) => a.id !== PLAYER_ID), agent],
    player: createPlayer(profile),
    log: [{ id: world.nextLogId, tick: world.tick, text }, ...world.log],
    nextLogId: world.nextLogId + 1,
  };
}
