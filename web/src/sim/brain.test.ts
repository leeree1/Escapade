import { describe, expect, it, vi } from "vitest";
import { BrainUnavailableError, createRemoteBrain, detectBrain, rulesOnlyBrain, toThinkRequest } from "./brain";
import { createWorld } from "./station";

describe("brain", () => {
  it("rulesOnlyBrain nic nie wysyła i zostawia decyzje regułom", async () => {
    await expect(rulesOnlyBrain.think(createWorld(), "kral")).resolves.toBeNull();
  });

  it("toThinkRequest wysyła tylko stan załogi i pamięć jednego agenta", () => {
    const request = toThinkRequest(createWorld(), "kral");
    expect(request).toMatchObject({ agentId: "kral", clock: "06:00", memory: [] });
    expect(request.crew).toHaveLength(16);
    expect(Object.keys(request.crew[0]).sort()).toEqual(["action", "fatigue", "hunger", "id", "mood", "room"]);
  });

  it("detectBrain: bez klucza na serwerze albo przy błędzie wybiera darmowe reguły", async () => {
    expect((await detectBrain(vi.fn<typeof fetch>().mockResolvedValue(Response.json({ mode: "rules" })))).mode).toBe("rules");
    expect((await detectBrain(vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")))).mode).toBe("rules");
    expect((await detectBrain(vi.fn<typeof fetch>().mockResolvedValue(Response.json({ mode: "ai" })))).mode).toBe("ai");
  });

  it("remote brain zwraca decyzję AI albo rzuca czytelny błąd", async () => {
    const ok = createRemoteBrain(
      vi.fn<typeof fetch>().mockResolvedValue(Response.json({ decision: { goal: "eat", room: "canteen", thought: "Food." }, source: "ai" })),
    );
    await expect(ok.think(createWorld(), "kral")).resolves.toMatchObject({ goal: "eat", source: "ai" });

    const limited = createRemoteBrain(
      vi.fn<typeof fetch>().mockResolvedValue(Response.json({ decision: null, message: "AI brain is resting (rate limit)." }, { status: 429 })),
    );
    await expect(limited.think(createWorld(), "kral")).rejects.toBeInstanceOf(BrainUnavailableError);
  });
});
