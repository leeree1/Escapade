import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createWorld } from "@/sim/station";
import { TownMap } from "./TownMap";

describe("TownMap", () => {
  it("rysuje wszystkie 9 miejsc i 16 mieszkańców jako przyciski", () => {
    const { container } = render(<TownMap world={createWorld()} selectedId={null} onSelect={() => {}} />);
    expect(screen.getByText("Star Park")).toBeInTheDocument();
    // Każdy ma dymek z inicjałami, np. "YT:" dla Yuki Tanaki.
    expect(screen.getByText("YT:")).toBeInTheDocument();
    // Rano wszyscy ludzie śpią: w dymku ikonka pixel-art "sleeping" (zamiast emoji 💤).
    expect(container.querySelectorAll('[data-icon="sleeping"]')).toHaveLength(15);
    expect(screen.getAllByRole("button")).toHaveLength(16);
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

  it("pokazuje zdarzenie na mapie: awaria gasi światła, urodziny zaznaczają klub", () => {
    const world = { ...createWorld(), tick: 30 };
    const { rerender } = render(<TownMap world={world} selectedId={null} onSelect={() => {}} />);
    expect(screen.queryByTestId("event-layer")).toBeNull();
    rerender(<TownMap world={{ ...world, event: { kind: "outage", startedAt: 30, endsAt: 36, hostId: null } }} selectedId={null} onSelect={() => {}} />);
    expect(screen.getByTestId("event-layer")).toHaveAttribute("data-event", "outage");
    rerender(<TownMap world={{ ...world, event: { kind: "birthday", startedAt: 30, endsAt: 39, hostId: "sato" } }} selectedId={null} onSelect={() => {}} />);
    expect(screen.getByTestId("event-layer")).toHaveAttribute("data-event", "birthday");
    expect(screen.getByText("Party")).toBeInTheDocument();
  });

  it("dymek kłótni ma czerwony piorun, a rozmowa przyjaciół serce", () => {
    const world = createWorld();
    const agents = world.agents.map((a) => {
      if (a.id === "sato") return { ...a, speech: "Stop it!", talk: { with: "kral" as const, tone: "quarrel" as const } };
      if (a.id === "mendez") return { ...a, speech: "Hi!", talk: { with: "sato" as const, tone: "warm" as const } };
      return a;
    });
    const { container } = render(<TownMap world={{ ...world, agents }} selectedId={null} onSelect={() => {}} />);
    expect(container.querySelector('[data-tone="quarrel"] [data-icon="bolt"]')).not.toBeNull();
    expect(container.querySelector('[data-tone="warm"] [data-icon="heart"]')).not.toBeNull();
    expect(screen.getByText("(quarrel)")).toBeInTheDocument();
  });
});
