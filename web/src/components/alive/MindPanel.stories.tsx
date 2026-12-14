import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { stepGame } from "@/sim/game";
import { addMinds } from "@/sim/mind";
import { createRng } from "@/sim/random";
import { createWorld } from "@/sim/station";
import type { Agent, CrewId, World } from "@/sim/types";
import { MindPanel } from "./MindPanel";

/** Miasteczko po `ticks` krokach (stałe ziarno = zawsze ten sam stan). */
function playedFor(ticks: number): World {
  const rng = createRng(5);
  let world = addMinds(createWorld());
  for (let i = 0; i < ticks; i++) world = stepGame(world, {}, rng);
  return world;
}

const evening = playedFor(200);
const resident = (world: World, id: CrewId) => world.agents.find((a) => a.id === id) as Agent & { id: CrewId };

const meta = {
  title: "Station Alive/MindPanel",
  component: MindPanel,
  args: { world: evening, agent: resident(evening, "kral"), onClose: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MindPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Engineer: Story = { name: "Kral after a day and a half" };
export const Gossip: Story = { name: "Haddad (knows the news)", args: { agent: resident(evening, "haddad") } };
export const Asleep: Story = {
  name: "Before waking up",
  args: (() => {
    const world = addMinds(createWorld());
    return { world, agent: resident(world, "sato") };
  })(),
};
