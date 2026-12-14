import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { stepGame } from "@/sim/game";
import { addMinds } from "@/sim/mind";
import { createRng } from "@/sim/random";
import { createWorld } from "@/sim/station";
import type { Agent, CrewId, World } from "@/sim/types";
import { MindPanel } from "./MindPanel";

/** Miasteczko po 1,5 dnia (stałe ziarno): plany, wspomnienia i plotki już są. */
function played(ticks = 200): World {
  const rng = createRng(5);
  let world = addMinds(createWorld());
  for (let i = 0; i < ticks; i++) world = stepGame(world, {}, rng);
  return world;
}
const crew = (world: World, id: CrewId) => world.agents.find((a) => a.id === id) as Agent & { id: CrewId };

describe("MindPanel", () => {
  const world = played();

  it("zakładka Mind: myśl, wspomnienia wybrane wynikiem (Rec/Imp/Rel) i refleksje", () => {
    render(<MindPanel world={world} agent={crew(world, "kral")} onClose={() => {}} />);
    const panel = screen.getByRole("region", { name: "Mind of Tomas Kral" });
    expect(within(panel).getByRole("list", { name: "Retrieved memories" }).children.length).toBe(3);
    expect(within(panel).getAllByText("Rec").length).toBe(3);
  });

  it("zakładka Plan pokazuje plan dnia z bieżącym krokiem, Memory strumień pamięci, About osobowość", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<MindPanel world={world} agent={crew(world, "kral")} onClose={onClose} />);
    await user.click(screen.getByRole("tab", { name: "Plan" }));
    const plan = screen.getByRole("list", { name: "Daily plan" });
    expect(within(plan).getAllByRole("listitem").filter((li) => li.getAttribute("aria-current") === "step")).toHaveLength(1);

    await user.click(screen.getByRole("tab", { name: "Memory" }));
    expect(within(screen.getByRole("list", { name: "Memory stream" })).getAllByRole("listitem").length).toBeGreaterThan(3);

    await user.click(screen.getByRole("tab", { name: "About" }));
    expect(screen.getByText(/Built half of Life Support/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("rano, przed przebudzeniem, nie ma jeszcze planu ani wspomnień", async () => {
    const fresh = addMinds(createWorld());
    render(<MindPanel world={fresh} agent={crew(fresh, "sato")} onClose={() => {}} />);
    expect(screen.getByText(/Nothing yet. Memories start/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("tab", { name: "Plan" }));
    expect(screen.getByText(/Asleep. They plan the day/)).toBeInTheDocument();
  });
});
