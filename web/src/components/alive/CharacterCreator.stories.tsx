import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { DEFAULT_PROFILE, randomProfile } from "@/sim/character";
import { createRng } from "@/sim/random";
import { CharacterCreator } from "./CharacterCreator";

const meta = {
  title: "Station Alive/CharacterCreator",
  component: CharacterCreator,
  parameters: { layout: "fullscreen" },
  // Stałe ziarno: przycisk "Random" daje w Storybooku zawsze tę samą serię postaci.
  args: { onCreate: fn(), rng: createRng(7) },
} satisfies Meta<typeof CharacterCreator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = { name: "Start (no name yet)" };
export const Filled: Story = { name: "Filled in", args: { initial: { ...DEFAULT_PROFILE, name: "Sasza" } } };
export const Random: Story = { name: "Random character", args: { initial: randomProfile(createRng(3)) } };
