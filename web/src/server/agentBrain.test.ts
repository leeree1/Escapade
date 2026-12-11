import { describe, expect, it, vi } from "vitest";
import { toThinkRequest } from "@/sim/brain";
import { createWorld } from "@/sim/station";
import { buildAgentPrompt, thinkRequestSchema, thinkWithAi } from "./agentBrain";

const snapshot = toThinkRequest(createWorld(), "sato");
const envelope = (text: string) => Response.json({ candidates: [{ content: { parts: [{ text }] } }] });

describe("thinkRequestSchema", () => {
  it("przyjmuje zrzut z symulacji i odrzuca nieznany pokój", () => {
    expect(thinkRequestSchema.safeParse(snapshot).success).toBe(true);
    const bad = { ...snapshot, crew: [{ ...snapshot.crew[0], room: "mars" }] };
    expect(thinkRequestSchema.safeParse(bad).success).toBe(false);
  });
});

describe("buildAgentPrompt", () => {
  it("zawiera personę, godzinę i stan załogi", () => {
    const prompt = buildAgentPrompt(snapshot);
    expect(prompt).toContain("Dr. Vera Sato");
    expect(prompt).toContain("STATION TIME: 06:00");
    expect(prompt).toContain("- kral: in habitat");
  });
});

describe("thinkWithAi", () => {
  it("klucz w nagłówku, poprawna decyzja ma source: ai", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(envelope('{"goal":"chat","room":"plaza","thought":"Coffee time.","say":"Anyone?"}'));
    await expect(thinkWithAi(snapshot, { apiKey: "k", fetchImpl })).resolves.toEqual({
      goal: "chat",
      room: "plaza",
      thought: "Coffee time.",
      say: "Anyone?",
      source: "ai",
    });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).not.toContain("k=");
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("k");
  });

  it("zła decyzja, nie-JSON, 429 i timeout kończą się błędem (trasa zrobi fallback)", async () => {
    const reply = (r: Response) => vi.fn<typeof fetch>().mockResolvedValue(r);
    await expect(thinkWithAi(snapshot, { apiKey: "k", fetchImpl: reply(envelope('{"goal":"fly","room":"plaza","thought":"x"}')) })).rejects.toThrow("invalid decision");
    await expect(thinkWithAi(snapshot, { apiKey: "k", fetchImpl: reply(envelope("hello")) })).rejects.toThrow("wrong format");
    await expect(thinkWithAi(snapshot, { apiKey: "k", fetchImpl: reply(new Response("", { status: 429 })) })).rejects.toMatchObject({ status: 429 });
    const timeout = vi.fn<typeof fetch>().mockRejectedValue(Object.assign(new Error("t"), { name: "TimeoutError" }));
    await expect(thinkWithAi(snapshot, { apiKey: "k", fetchImpl: timeout })).rejects.toMatchObject({ status: 504 });
  });
});
