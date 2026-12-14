import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { addPlayer, DEFAULT_PROFILE } from "@/sim/character";
import { stepGame } from "@/sim/game";
import { queueTask } from "@/sim/player";
import { createRng } from "@/sim/random";
import { createWorld } from "@/sim/station";
import type { World } from "@/sim/types";
import { PlayerPanel } from "./PlayerPanel";

/** Gra po kilku godzinach z kolejką zadań (stałe ziarno = zawsze ten sam stan). */
function playedFor(ticks: number): World {
  const rng = createRng(442);
  let world = addPlayer(createWorld(), { ...DEFAULT_PROFILE, name: "Sasza" });
  world = queueTask(world, { kind: "eat" });
  world = queueTask(world, { kind: "work" });
  for (let i = 0; i < ticks; i++) world = stepGame(world, {}, rng);
  world = queueTask(world, { kind: "social", act: "compliment", with: "tanaka" });
  return queueTask(world, { kind: "relax" });
}

const meta = {
  title: "Station Alive/PlayerPanel",
  component: PlayerPanel,
  args: { world: playedFor(0), onQueue: fn(), onCancel: fn(), onBuy: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PlayerPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstMorning: Story = { name: "First morning (queue)" };
export const AfterAShift: Story = { name: "After a few hours", args: { world: playedFor(24) } };
export const Rich: Story = {
  name: "Rich: shop unlocked",
  args: (() => {
    const world = playedFor(24);
    return { world: { ...world, player: { ...world.player!, credits: 400, owned: ["plant"] } } };
  })(),
};
