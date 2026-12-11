import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createWorld } from "@/sim/station";
import { TownMap } from "./TownMap";

describe("TownMap", () => {
  it("rysuje wszystkie 9 miejsc i 8 mieszkańców jako przyciski", () => {
    render(<TownMap world={createWorld()} selectedId={null} onSelect={() => {}} />);
    expect(screen.getByText("Star Park")).toBeInTheDocument();
    // Każdy ma dymek z inicjałami, np. "YT:" dla Yuki Tanaki.
    expect(screen.getByText("YT:")).toBeInTheDocument();
    expect(screen.getAllByText("💤")).toHaveLength(7); // rano wszyscy ludzie śpią
    expect(screen.getAllByRole("button")).toHaveLength(8);
  });

  it("kliknięcie ludzika wybiera go", async () => {
    const onSelect = vi.fn();
    render(<TownMap world={createWorld()} selectedId={null} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: /Yuki Tanaka/ }));
    expect(onSelect).toHaveBeenCalledWith("tanaka");
  });

  it("każdy ludzik stoi w innym miejscu (śpiący we własnych łóżkach) i nie wychodzi poza mapę", () => {
    const world = createWorld();
    render(<TownMap world={world} selectedId={null} onSelect={() => {}} />);
    const positions = world.agents.map((agent) => {
      const node = screen.getByTestId(`walker-${agent.id}`);
      return { left: parseFloat(node.style.left), top: parseFloat(node.style.top) };
    });
    const keys = positions.map((p) => `${p.left}:${p.top}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const { left, top } of positions) {
      expect(left).toBeGreaterThan(0);
      expect(left).toBeLessThan(100);
      expect(top).toBeGreaterThan(0);
      expect(top).toBeLessThan(100);
    }
  });
});
