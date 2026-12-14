import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { addPlayer, DEFAULT_PROFILE } from "@/sim/character";
import { tick } from "@/sim/engine";
import { stepGame } from "@/sim/game";
import { createRng } from "@/sim/random";
import { createWorld } from "@/sim/station";
import type { World } from "@/sim/types";
import { TownMap } from "./TownMap";

/** Miasteczko po kilkunastu tickach (stałe ziarno = zawsze ten sam obrazek). */
function worldAfter(ticks: number): World {
  const rng = createRng(442);
  let world = createWorld();
  for (let i = 0; i < ticks; i++) world = tick(world, {}, rng);
  return world;
}

const meta = {
  title: "Station Alive/TownMap",
  component: TownMap,
  args: { world: worldAfter(0), selectedId: null, onSelect: fn() },
  decorators: [
    (Story) => (
      <div className="hud-panel mx-auto max-w-5xl overflow-hidden">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TownMap>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Morning: Story = { name: "Morning (06:00)" };
export const Afternoon: Story = { name: "Afternoon, Kral selected", args: { world: worldAfter(36), selectedId: "kral" } };

// "Życie w mieście": te same miasteczko w czasie zdarzeń losowych (stan ustawiony ręcznie, żeby obrazek był stały).
const noon = worldAfter(36);
export const PowerOutage: Story = {
  name: "Event: power outage",
  args: { world: { ...noon, event: { kind: "outage", startedAt: noon.tick, endsAt: noon.tick + 6, hostId: null } } },
};
export const MeteorStorm: Story = {
  name: "Event: meteor storm",
  args: { world: { ...noon, event: { kind: "meteor", startedAt: noon.tick, endsAt: noon.tick + 4, hostId: null } } },
};
export const BirthdayQuarrel: Story = {
  name: "Event: birthday + quarrel bubble",
  args: {
    world: {
      ...noon,
      event: { kind: "birthday", startedAt: noon.tick, endsAt: noon.tick + 9, hostId: "sato" },
      agents: noon.agents.map((a) =>
        a.id === "kral" ? { ...a, speech: "That is my seat, Okafor.", talk: { with: "okafor", tone: "quarrel" } } : a.id === "mendez" ? { ...a, speech: "Happy birthday, Sato!", talk: { with: "sato", tone: "warm" } } : a,
      ),
    },
  },
};

// Gra z postacią gracza: bursztynowa plakietka pod stopami, jej łóżko i kupione rzeczy, klikalne pokoje.
function withPlayer(): World {
  const rng = createRng(442);
  let world = addPlayer(createWorld(), { ...DEFAULT_PROFILE, name: "Sasza" });
  for (let i = 0; i < 30; i++) world = stepGame(world, {}, rng);
  return { ...world, player: { ...world.player!, owned: ["plant", "espresso", "shower", "bunk", "arcade"] } };
}
export const WithPlayer: Story = { name: "With your character (all items bought)", args: { world: withPlayer(), onRoomClick: fn() } };
