import { INITIAL_BONDS } from "./relations";
import type { Agent, AgentId, CrewId, Room, RoomId, World } from "./types";

// Plan miasteczka Kepler Town: siatka 64 x 40 kafelków (jak w grach pixel-art).
// Na górze rząd domów z pokojami, pośrodku ścieżka, na dole drugi rząd i park.
// Pozycje przeliczamy na procenty planu (0-100), więc mapa skaluje się do każdej szerokości.

export const MAP_TILES_W = 64;
export const MAP_TILES_H = 40;

/** Pokój w kafelkach: kolumna, wiersz, szerokość, wysokość. */
function room(id: RoomId, name: string, tx: number, ty: number, tw: number, th: number): Room {
  return {
    id,
    name,
    x: (tx / MAP_TILES_W) * 100,
    y: (ty / MAP_TILES_H) * 100,
    w: (tw / MAP_TILES_W) * 100,
    h: (th / MAP_TILES_H) * 100,
  };
}

export const ROOMS: readonly Room[] = [
  room("habitat", "Habitat", 2, 3, 16, 14),
  room("canteen", "Canteen", 18, 3, 15, 14),
  room("clinic", "Clinic", 33, 3, 13, 14),
  room("tower", "Command Room", 46, 3, 16, 14),
  room("greenhouse", "Greenhouse", 2, 23, 13, 14),
  room("hangar", "Shuttle Hangar", 15, 23, 13, 14),
  room("plaza", "Star Park", 28, 22, 13, 15),
  room("lounge", "Nebula Lounge", 41, 23, 11, 14),
  room("lifesupport", "Life Support", 52, 23, 10, 14),
];

export const ROOM_IDS = ROOMS.map((r) => r.id) as [RoomId, ...RoomId[]];

/** Drzwi i ścieżki: które miejsca się łączą (graf nieskierowany). Sąsiednie pokoje mają drzwi, a rzędy łączy ścieżka. */
export const DOORS: Record<RoomId, readonly RoomId[]> = {
  habitat: ["canteen", "greenhouse"],
  canteen: ["habitat", "clinic", "plaza"],
  clinic: ["canteen", "tower", "lounge"],
  tower: ["clinic", "lifesupport"],
  greenhouse: ["habitat", "hangar"],
  hangar: ["greenhouse", "plaza"],
  plaza: ["hangar", "lounge", "canteen"],
  lounge: ["plaza", "lifesupport", "clinic"],
  lifesupport: ["lounge", "tower"],
};

export function getRoom(id: RoomId): Room {
  const found = ROOMS.find((r) => r.id === id);
  if (!found) throw new Error(`Unknown room: ${id}`);
  return found;
}

/**
 * Najkrótsza droga między miejscami (BFS, przeszukiwanie wszerz).
 * Zwraca listę miejsc BEZ startu, np. tower -> canteen daje ["clinic", "canteen"].
 */
export function findPath(from: RoomId, to: RoomId): RoomId[] {
  if (from === to) return [];
  const previous = new Map<RoomId, RoomId>();
  const queue: RoomId[] = [from];
  const seen = new Set<RoomId>([from]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of DOORS[current]) {
      if (seen.has(next)) continue;
      seen.add(next);
      previous.set(next, current);
      if (next === to) {
        const path: RoomId[] = [to];
        let step = current;
        while (step !== from) {
          path.unshift(step);
          step = previous.get(step)!;
        }
        return path;
      }
      queue.push(next);
    }
  }
  return [];
}

/** Następne miejsce na drodze do celu (albo to samo, jeśli już jesteśmy na miejscu). */
export function nextRoom(from: RoomId, to: RoomId): RoomId {
  return findPath(from, to)[0] ?? from;
}

/** Godzina w miasteczku: start o 06:00, każdy tick to 10 minut. */
export function stationClock(tick: number): string {
  const minutes = (6 * 60 + tick * 10) % (24 * 60);
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

type AgentSeed = { id: CrewId } & Pick<Agent, "name" | "role" | "persona" | "look" | "workRoom" | "organic" | "room" | "mood" | "fatigue" | "hunger">;

// Mieszkańcy. Każdy ma swoje miejsce pracy, charakter i wygląd (kolory + znak rozpoznawczy).
export const CREW: readonly AgentSeed[] = [
  {
    id: "okafor",
    name: "Captain Mara Okafor",
    role: "Colony commander",
    persona: "Calm, strict and a little tired. Cares a lot about everyone in town. Works in the Command Tower.",
    look: { suit: "#e6e9f2", trousers: "#2a3350", skin: "#7a4e32", hair: "#17110e", accent: "#ffb547", feature: "cap" },
    workRoom: "tower",
    organic: true,
    room: "habitat",
    mood: 60,
    fatigue: 20,
    hunger: 45,
  },
  {
    id: "iris",
    name: "IRIS",
    role: "Colony AI",
    persona: "A polite, precise hologram AI. Loves numbers and trivia. Never eats or sleeps. Lives in the Command Tower.",
    look: { suit: "#38e1ff", trousers: "#38e1ff", skin: "#8cefff", hair: "#38e1ff", accent: "#38e1ff", feature: "hologram" },
    workRoom: "tower",
    organic: false,
    room: "tower",
    mood: 70,
    fatigue: 0,
    hunger: 0,
  },
  {
    id: "kral",
    name: "Tomas Kral",
    role: "Chief engineer",
    persona: "Big, sleepy, kind and a bit clumsy. Talks to machines. Works in Life Support.",
    look: { suit: "#d4672a", trousers: "#5a2f18", skin: "#e2b896", hair: "#7a4a2a", accent: "#ffe066", feature: "goggles" },
    workRoom: "lifesupport",
    organic: true,
    room: "habitat",
    mood: 50,
    fatigue: 35,
    hunger: 60,
  },
  {
    id: "sato",
    name: "Dr. Vera Sato",
    role: "Doctor",
    persona: "Friendly and caring, a little homesick for Earth's rain. Works in the Clinic.",
    look: { suit: "#f2f6fb", trousers: "#1f6f73", skin: "#efcfae", hair: "#141016", accent: "#5cf2b5", feature: "bun" },
    workRoom: "clinic",
    organic: true,
    room: "clinic",
    mood: 45,
    fatigue: 30,
    hunger: 30,
  },
  {
    id: "mendez",
    name: "Leo Mendez",
    role: "Botanist",
    persona: "Cheerful plant nerd who names every tomato. Works in the Greenhouse.",
    look: { suit: "#3f8f4f", trousers: "#264d2e", skin: "#c99a6e", hair: "#2b1a10", accent: "#a6f28c", feature: "leaf" },
    workRoom: "greenhouse",
    organic: true,
    room: "habitat",
    mood: 65,
    fatigue: 25,
    hunger: 50,
  },
  {
    id: "brooks",
    name: "Nia Brooks",
    role: "Shuttle pilot",
    persona: "Bold, funny and always restless. Dreams of the next flight. Works in the Shuttle Hangar.",
    look: { suit: "#4b5fd6", trousers: "#232c66", skin: "#5c3b26", hair: "#0f0b09", accent: "#ff5fd9", feature: "helmet" },
    workRoom: "hangar",
    organic: true,
    room: "hangar",
    mood: 55,
    fatigue: 35,
    hunger: 40,
  },
  {
    id: "tanaka",
    name: "Yuki Tanaka",
    role: "Cook",
    persona: "Warm and chatty, proud of her space noodles. Works in the Canteen.",
    look: { suit: "#f6f1e7", trousers: "#7a3b3b", skin: "#f0d2b4", hair: "#1a1214", accent: "#ff8080", feature: "chef" },
    workRoom: "canteen",
    organic: true,
    room: "canteen",
    mood: 70,
    fatigue: 20,
    hunger: 20,
  },
  {
    id: "haddad",
    name: "Omar Haddad",
    role: "Lounge host",
    persona: "Relaxed musician who runs the Nebula Lounge and knows all the gossip.",
    look: { suit: "#6b3fa0", trousers: "#2e1a47", skin: "#b07a52", hair: "#1c120c", accent: "#c79bff", feature: "headphones" },
    workRoom: "lounge",
    organic: true,
    room: "habitat",
    mood: 60,
    fatigue: 35,
    hunger: 35,
  },
];

/** Id samej załogi (bez gracza): tylko ich może prowadzić AI i terminal. */
export const AGENT_IDS = CREW.map((a) => a.id) as [CrewId, ...CrewId[]];

export function createWorld(): World {
  return {
    tick: 0,
    // 06:00: ludzie jeszcze śpią w sypialni, a IRIS czuwa w sterowni.
    agents: CREW.map((seed): Agent => {
      const asleep = seed.organic;
      return {
        ...seed,
        room: asleep ? "habitat" : seed.room,
        goal: asleep ? "sleep" : "work",
        targetRoom: asleep ? "habitat" : seed.room,
        action: asleep ? "sleeping" : "working",
        thought: asleep ? "Zzz…" : "Night shift report: all quiet.",
        source: "rules",
        lockedUntil: 0,
        memory: [],
        speech: null,
        talk: null,
      };
    }),
    log: [{ id: 0, tick: 0, text: "06:00 Good morning, Kepler Town!" }],
    nextLogId: 1,
    event: null,
    calmUntil: 0,
    bonds: { ...INITIAL_BONDS },
  };
}

export function getAgent(world: World, id: AgentId): Agent {
  const agent = world.agents.find((a) => a.id === id);
  if (!agent) throw new Error(`Unknown agent: ${id}`);
  return agent;
}

/**
 * Zapis, w którym brakuje któregoś z ośmiorga mieszkańców, dostaje brakujące osoby tak,
 * jakby właśnie zaczynali dzień (bez zmiany reszty świata). Kolejność jak w CREW.
 * Kto odszedł z gry (world.fallen), ten nie wraca.
 */
export function withFullCrew(world: World): World {
  const have = new Set([...world.agents.map((a) => a.id), ...(world.fallen ?? []).map((f) => f.id)]);
  if (CREW.every((c) => have.has(c.id))) return world;
  const fresh = createWorld()
    .agents.filter((a) => !world.fallen?.some((f) => f.id === a.id))
    .map((a) => world.agents.find((b) => b.id === a.id) ?? { ...a, action: "idle" as const, goal: "wander" as const, thought: "New day in Kepler Town." });
  return { ...world, agents: fresh };
}
