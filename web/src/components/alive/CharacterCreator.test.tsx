import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { profileSchema } from "@/sim/character";
import { createRng } from "@/sim/random";
import { CharacterCreator } from "./CharacterCreator";

describe("CharacterCreator", () => {
  it("bez imienia nie wpuszcza na stację i mówi dlaczego", async () => {
    const onCreate = vi.fn();
    render(<CharacterCreator onCreate={onCreate} />);
    await userEvent.click(screen.getByRole("button", { name: "Move in" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Pick a name.");
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("imię, zaimki, wygląd i zawód trafiają do profilu, a podgląd zmienia się na żywo", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    render(<CharacterCreator onCreate={onCreate} />);
    await user.type(screen.getByRole("textbox"), "Sasza");
    expect(screen.getByTestId("preview-name")).toHaveTextContent("Sasza");
    await user.click(within(screen.getByRole("radiogroup", { name: "Pronouns" })).getByRole("radio", { name: "They / them" }));
    await user.click(screen.getByRole("radio", { name: "Hair 5" }));
    await user.click(screen.getByRole("radio", { name: /Engineer/ }));
    await user.click(screen.getByRole("button", { name: "Move in" }));
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: "Sasza", pronouns: "they", job: "engineer", look: expect.objectContaining({ hair: "#b8442f" }) }));
  });

  it("cechy: max 3, a sprzeczna cecha jest wyłączona", async () => {
    const user = userEvent.setup();
    render(<CharacterCreator onCreate={() => {}} />);
    // Domyślnie: towarzyska + kreatywna, więc "samotnik" jest zablokowany.
    expect(screen.getByRole("button", { name: /Loner/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Neat/ }));
    expect(screen.getByText("Traits · 3/3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cheerful/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Sociable/ }));
    expect(screen.getByRole("button", { name: /Loner/ })).toBeEnabled();
  });

  it("losowa postać jest poprawnym profilem", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    render(<CharacterCreator onCreate={onCreate} rng={createRng(8)} />);
    await user.click(screen.getByRole("button", { name: "Random character" }));
    await user.click(screen.getByRole("button", { name: "Move in" }));
    expect(profileSchema.safeParse(onCreate.mock.calls[0][0]).success).toBe(true);
  });
});
