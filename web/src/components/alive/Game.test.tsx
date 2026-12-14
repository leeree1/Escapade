import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAVE_KEY, SAVE_VERSION, serializeSave } from "@/sim/save";
import { createWorld } from "@/sim/station";
import { Game } from "./Game";

// Game pyta serwer o mózg AI i terminal: w teście serwera nie ma, więc fetch "nie działa" (gra wybiera wtedy reguły).
vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Game (gra od razu, bez kreatora)", () => {
  afterEach(() => window.localStorage.clear());

  it("bez zapisu od razu startuje miasteczko z ośmioma mieszkańcami i zapisuje grę", async () => {
    render(<Game />);
    expect(await screen.findByText("Residents · 8")).toBeInTheDocument();
    const saved = JSON.parse(window.localStorage.getItem(SAVE_KEY)!);
    expect(saved.version).toBe(SAVE_VERSION);
    expect(saved.world.agents).toHaveLength(8);
    expect(saved.world.agents.map((agent: { id: string }) => agent.id)).toEqual(["okafor", "iris", "kral", "sato", "mendez", "brooks", "tanaka", "haddad"]);
    expect(saved.world.player).toBeUndefined();
  });

  it("z zapisem wraca do gry, a 'New game' (po potwierdzeniu) tworzy świeży świat z ośmioma osobami", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(SAVE_KEY, serializeSave({ ...createWorld(), tick: 4 }, 1));
    render(<Game />);
    expect(await screen.findByText("Residents · 8")).toBeInTheDocument();
    expect(screen.getByLabelText("Station time")).toHaveTextContent("06:40");

    await user.click(screen.getByRole("button", { name: "New game" }));
    await user.click(screen.getByRole("button", { name: "Yes, new game" }));
    expect(await screen.findByText("Residents · 8")).toBeInTheDocument();
    expect(screen.getByLabelText("Station time")).toHaveTextContent("06:00");
    const saved = JSON.parse(window.localStorage.getItem(SAVE_KEY)!);
    expect(saved.version).toBe(SAVE_VERSION);
    expect(saved.world.agents).toHaveLength(8);
  });

  it("zepsuty zapis nie psuje gry: startuje nowa gra z ośmiorgiem mieszkańców", async () => {
    window.localStorage.setItem(SAVE_KEY, "{broken");
    render(<Game />);
    expect(await screen.findByText("Residents · 8")).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).world.agents).toHaveLength(8);
    expect(screen.queryByRole("form", { name: "Create your character" })).not.toBeInTheDocument();
  });
});
