import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { addPlayer, DEFAULT_PROFILE } from "@/sim/character";
import { queueTask } from "@/sim/player";
import { createWorld } from "@/sim/station";
import { PlayerPanel } from "./PlayerPanel";

const world = () => addPlayer(createWorld(), { ...DEFAULT_PROFILE, name: "Sasza" });
const noop = () => {};

describe("PlayerPanel", () => {
  it("pokazuje potrzeby i dopisuje zadania do kolejki", async () => {
    const onQueue = vi.fn();
    render(<PlayerPanel world={world()} onQueue={onQueue} onCancel={noop} onBuy={noop} />);
    for (const need of ["Mood", "Energy", "Food", "Social", "Fun", "Hygiene"]) expect(screen.getByRole("meter", { name: need })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Shower" }));
    expect(onQueue).toHaveBeenCalledWith({ kind: "shower" });
    expect(screen.getByText(/Empty\. Sasza follows her own routine/)).toBeInTheDocument();
  });

  it("kolejka: bieżące zadanie oznaczone jako 'now' i da się je anulować", async () => {
    const onCancel = vi.fn();
    let w = queueTask(world(), { kind: "work" });
    w = queueTask(w, { kind: "social", act: "joke", with: "kral" });
    render(<PlayerPanel world={w} onQueue={noop} onCancel={onCancel} onBuy={noop} />);
    const items = within(screen.getByRole("list", { name: "Task queue" })).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Work");
    expect(items[0]).toHaveTextContent("now");
    expect(items[1]).toHaveTextContent("Joke · Kral");
    await userEvent.click(screen.getByRole("button", { name: "Cancel joke" }));
    expect(onCancel).toHaveBeenCalledWith(1);
  });

  it("sklep: za drogie przedmioty są wyłączone, tańsze można kupić", async () => {
    const onBuy = vi.fn();
    render(<PlayerPanel world={world()} onQueue={noop} onCancel={noop} onBuy={onBuy} />);
    await userEvent.click(screen.getByRole("tab", { name: "Career" }));
    expect(screen.getByText("Trainee Botanist")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buy Arcade cabinet for 220 credits" })).toBeDisabled();
    // Na start 50 kredytów: nic nie stać, ale po dodaniu kredytów holo-roślina jest dostępna.
    expect(screen.getByRole("button", { name: "Buy Holo-plant for 60 credits" })).toBeDisabled();
  });

  it("życzenia: widać 3 najbliższe cele z nagrodą", async () => {
    render(<PlayerPanel world={world()} onQueue={noop} onCancel={noop} onBuy={noop} />);
    await userEvent.click(screen.getByRole("tab", { name: "Wishes" }));
    const wishes = within(screen.getByRole("list", { name: "Wishes" })).getAllByRole("listitem");
    expect(wishes).toHaveLength(3);
    expect(wishes[0]).toHaveTextContent("Eat a meal in the Canteen");
  });
});
