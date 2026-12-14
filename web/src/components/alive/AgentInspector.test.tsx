import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { relationsOf } from "@/sim/relations";
import { createWorld, getAgent } from "@/sim/station";
import { AgentInspector } from "./AgentInspector";

describe("AgentInspector", () => {
  it("pokazuje nastrój słowem i najsilniejsze relacje (przyjaciel i rywal)", () => {
    const world = createWorld();
    render(<AgentInspector agent={getAgent(world, "kral")} feeling="grumpy" relations={relationsOf(world, "kral")} onClose={() => {}} />);
    expect(screen.getByText("grumpy")).toBeInTheDocument();
    const list = within(screen.getByRole("list", { name: "Relations" }));
    const items = list.getAllByRole("listitem");
    // Kral lubi uczennicę (35) i kucharkę (20), nie lubi kapitan (-15); reszta to 0, więc jej nie pokazujemy.
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Dani Rivera");
    expect(items[1]).toHaveTextContent("Yuki Tanaka");
    expect(items[2]).toHaveTextContent("Captain Mara Okafor");
    expect(items[2]).toHaveTextContent("-15");
  });

  it("bez relacji pokazuje pusty stan", () => {
    render(<AgentInspector agent={getAgent(createWorld(), "iris")} onClose={() => {}} />);
    expect(screen.getByText("No close ties yet.")).toBeInTheDocument();
  });
});
