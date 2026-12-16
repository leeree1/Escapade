import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { stepGame } from "@/sim/game";
import { addTown, eliminate, startModule, startObject } from "@/sim/projects";
import { createRng } from "@/sim/random";
import { createWorld } from "@/sim/station";
import type { World } from "@/sim/types";
import StationScene from "./StationScene";

/** Stacja po kilkudziesięciu tickach (stałe ziarno = zawsze ten sam układ ludzi). */
function worldAfter(ticks: number): World {
  const rng = createRng(442);
  let world = createWorld();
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

/** Dzień: praca, posiłki, rozmowy w dymkach. */
export const Daytime: Story = {
  args: { world: worldAfter(60) },
};

/** Wybrany mieszkaniec z kamerą, która za nim jedzie. */
export const FollowSelected: Story = {
  args: { world: worldAfter(60), selectedId: "okafor", follow: true },
};

/** "Ogranicz ruch": pozy bez machania kończynami, bez dryfu gwiazd. */
export const ReducedMotion: Story = {
  args: { world: worldAfter(60), reduced: true },
};

/** Budowy z poleceń w terminalu: gotowe moduły przy pokładzie, moduł w budowie (rusztowanie), obiekty i pomnik. */
export const ConstructionAndMemorial: Story = {
  args: {
    world: (() => {
      let world = addTown(worldAfter(60));
      world = startModule(world, "kral", "player", "workshop").world;
      world = startModule(world, "haddad", "player", "arcade").world;
      world = startObject(world, "mendez", "player", "fountain", "plaza").world;
      world = startObject(world, "okafor", "player", "statue", "plaza").world;
      // Dwie budowy kończymy od razu, żeby było widać gotowy moduł i gotowy obiekt.
      world = { ...world, projects: world.projects!.map((p, i) => (i % 2 === 0 ? { ...p, work: p.needed, doneAt: world.tick } : { ...p, work: Math.floor(p.needed / 2) })) };
      return eliminate(world, "brooks", "tanaka");
    })(),
  },
};
