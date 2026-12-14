import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { addPlayer, DEFAULT_PROFILE } from "@/sim/character";
import { stepGame } from "@/sim/game";
import { createRng } from "@/sim/random";
import { createWorld } from "@/sim/station";
import type { World } from "@/sim/types";
import StationScene from "./StationScene";

/** Stacja po kilkudziesięciu tickach (stałe ziarno = zawsze ten sam układ ludzi). */
function worldAfter(ticks: number, player = false): World {
  const rng = createRng(442);
  let world = createWorld();
  if (player) world = addPlayer(world, { ...DEFAULT_PROFILE, name: "Sasza" });
  for (let i = 0; i < ticks; i++) world = stepGame(world, {}, rng);
  return world;
}

const meta = {
  title: "Station Alive/StationScene (3D)",
  component: StationScene,
  args: { world: worldAfter(0), selectedId: null, onSelect: fn(), running: true, tickMs: 4000 },
  decorators: [
    (Story) => (
      <div className="hud-panel r3d-stage relative mx-auto w-full max-w-5xl overflow-hidden">
        <Story />
      </div>
    ),
  ],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof StationScene>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Noc: wszyscy leżą w łóżkach w Habitat. */
export const Night: Story = {};

/** Dzień z postacią gracza: praca, posiłki, rozmowy w dymkach. */
export const Daytime: Story = {
  args: { world: worldAfter(60, true), onRoomClick: fn() },
};

/** Wybrany mieszkaniec z kamerą, która za nim jedzie. */
export const FollowSelected: Story = {
  args: { world: worldAfter(60, true), selectedId: "okafor", follow: true },
};

/** "Ogranicz ruch": pozy bez machania kończynami, bez dryfu gwiazd. */
export const ReducedMotion: Story = {
  args: { world: worldAfter(60, true), reduced: true },
};
