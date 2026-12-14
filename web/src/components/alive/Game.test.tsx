import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addPlayer, DEFAULT_PROFILE } from "@/sim/character";
import { SAVE_KEY, serializeSave } from "@/sim/save";
import { createWorld } from "@/sim/station";
import { Game } from "./Game";

// Game pyta serwer o mózg AI i terminal: w teście serwera nie ma, więc fetch "nie działa" (gra wybiera wtedy reguły).
vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Game (kreator -> gra -> zapis)", () => {
  afterEach(() => window.localStorage.clear());

  it("bez zapisu startuje od kreatora, a po utworzeniu postaci zapisuje grę", async () => {
    const user = userEvent.setup();
    render(<Game />);
    await user.type(await screen.findByRole("textbox"), "Sasza");
    await user.click(screen.getByRole("button", { name: "Move in" }));
    expect(await screen.findByRole("region", { name: "Your character: Sasza" })).toBeInTheDocument();
    expect(window.localStorage.getItem(SAVE_KEY)).toContain('"name":"Sasza"');
  });

  it("z zapisem wraca prosto do gry, a 'New game' (po potwierdzeniu) czyści zapis", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(SAVE_KEY, serializeSave(addPlayer(createWorld(), { ...DEFAULT_PROFILE, name: "Nova" }), 1));
    render(<Game />);
    expect(await screen.findByRole("region", { name: "Your character: Nova" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New game" }));
    await user.click(screen.getByRole("button", { name: "Yes, new game" }));
    expect(await screen.findByRole("form", { name: "Create your character" })).toBeInTheDocument();
    expect(window.localStorage.getItem(SAVE_KEY)).toBeNull();
  });

  it("zepsuty zapis nie psuje gry: startuje kreator", async () => {
    window.localStorage.setItem(SAVE_KEY, "{broken");
    render(<Game />);
    expect(await screen.findByRole("form", { name: "Create your character" })).toBeInTheDocument();
  });
});
