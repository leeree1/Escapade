import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rulesOnlyBrain } from "@/sim/brain";
import { BASE_TICK_MS, StationAlive, type TerminalServices } from "./StationAlive";

function terminal(overrides: Partial<TerminalServices> = {}): TerminalServices {
  return {
    getStatus: vi.fn().mockResolvedValue({ available: true, token: "t" }),
    send: vi.fn().mockResolvedValue({
      reply: "Right away, commander.",
      decision: { goal: "eat", room: "canteen", thought: "Right away, commander.", say: "Food!", source: "ai" },
      sessionId: "a6996c8b-cc63-491a-953b-dc23e501f657",
    }),
    ...overrides,
  };
}

describe("StationAlive", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it("zegar idzie co tick, a pauza go zatrzymuje", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<StationAlive brain={rulesOnlyBrain} terminal={terminal()} />);
    expect(screen.getByLabelText("Station time")).toHaveTextContent("06:00");
    expect(screen.getByText("Brain: rules (free)")).toBeInTheDocument();
    expect(screen.getByText("Residents · 8")).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(BASE_TICK_MS));
    expect(screen.getByLabelText("Station time")).toHaveTextContent("06:10");

    await user.click(screen.getByRole("button", { name: "Pause" }));
    await act(() => vi.advanceTimersByTimeAsync(BASE_TICK_MS * 3));
    expect(screen.getByLabelText("Station time")).toHaveTextContent("06:10");
  });

  it("klik w agenta pokazuje jego umysł; terminal na życzenie, a odpowiedź Claude zmienia jego cel", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const services = terminal();
    render(<StationAlive brain={rulesOnlyBrain} terminal={services} />);

    await user.click(screen.getByRole("button", { name: /Tomas Kral/ }));
    expect(screen.getByRole("region", { name: "Mind of Tomas Kral" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Talk through the terminal" }));
    const term = screen.getByRole("region", { name: "Terminal: Tomas Kral" });

    await user.type(within(term).getByRole("textbox"), "Go eat something{Enter}");
    expect(services.send).toHaveBeenCalledWith(expect.objectContaining({ agentId: "kral", message: "Go eat something", token: "t" }));
    expect(await within(term).findByText("Right away, commander.")).toBeInTheDocument();
    expect(within(term).getByText(/new goal: Eat/)).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(BASE_TICK_MS));
    // Myśl z decyzji AI widać w panelu umysłu.
    expect(within(screen.getByRole("region", { name: "Mind of Tomas Kral" })).getByText(/Right away, commander./)).toBeInTheDocument();
  });

  it("gdy terminal jest niedostępny, pokazuje powód, a polecenia wykonują darmowe reguły", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const services = terminal({ getStatus: vi.fn().mockResolvedValue({ available: false, message: "The agent terminal works only on localhost." }) });
    render(<StationAlive brain={rulesOnlyBrain} terminal={services} />);

    await user.click(screen.getByRole("button", { name: /IRIS/ }));
    await user.click(screen.getByRole("button", { name: "Talk through the terminal" }));
    const term = screen.getByRole("region", { name: "Terminal: IRIS" });
    expect(within(term).getByText(/works only on localhost/)).toBeInTheDocument();
    await user.type(within(term).getByRole("textbox"), "zbuduj nowy pokój{Enter}");
    expect(services.send).not.toHaveBeenCalled();
    expect(within(term).getByText(/building an Observatory next to the Life Support/)).toBeInTheDocument();
    // Zadanie widać w panelu umysłu (z przyciskiem odwołania).
    expect(screen.getByText(/Building the Observatory · 0%/)).toBeInTheDocument();
  });

  it("akcja od Claude (eliminate) zabiera mieszkańca z gry i zostawia wpis w dzienniku", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const services = terminal({
      send: vi.fn().mockResolvedValue({ reply: "As you wish.", decision: null, command: { action: "eliminate", target: "okafor" }, sessionId: "a6996c8b-cc63-491a-953b-dc23e501f657" }),
    });
    render(<StationAlive brain={rulesOnlyBrain} terminal={services} />);
    await act(() => vi.advanceTimersByTimeAsync(0));

    await user.click(screen.getByRole("button", { name: /Tomas Kral/ }));
    await user.click(screen.getByRole("button", { name: "Talk through the terminal" }));
    const term = screen.getByRole("region", { name: "Terminal: Tomas Kral" });
    await user.type(within(term).getByRole("textbox"), "zabij Okafor{Enter}");
    expect(await within(term).findByText(/going after Okafor/)).toBeInTheDocument();

    // O 06:00 oboje są w Habitat: eliminacja w następnym ticku.
    await act(() => vi.advanceTimersByTimeAsync(BASE_TICK_MS));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByText("Residents · 7")).toBeInTheDocument();
    expect(screen.getAllByText(/Kral eliminated Okafor/).length).toBeGreaterThan(0);
  });

  it("gdy `claude --version` nie działa, nagłówek prosi o sprawdzenie CLI i pokazuje powód", async () => {
    const reason = "Claude CLI not found (tried: claude, claude.cmd).";
    const services = terminal({ getStatus: vi.fn().mockResolvedValue({ available: true, token: "t", cli: { ok: false, reason } }) });
    render(<StationAlive brain={rulesOnlyBrain} terminal={services} />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("Check Claude CLI")).toHaveAttribute("title", reason);
  });

  it("spacja pauzuje grę", async () => {
    render(<StationAlive brain={rulesOnlyBrain} terminal={terminal()} />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).keyboard(" ");
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
  });
});
