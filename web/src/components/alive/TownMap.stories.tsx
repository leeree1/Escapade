import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { tick } from "@/sim/engine";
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
      <div className="game-frame mx-auto max-w-5xl overflow-hidden rounded-3xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TownMap>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Morning: Story = { name: "Morning (06:00)" };
export const Afternoon: Story = { name: "Afternoon, Kral selected", args: { world: worldAfter(36), selectedId: "kral" } };
