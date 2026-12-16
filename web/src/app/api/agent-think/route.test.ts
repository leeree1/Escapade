import { afterEach, describe, expect, it, vi } from "vitest";
import { toThinkRequest } from "@/sim/brain";
import { createWorld } from "@/sim/station";
import { GET, POST } from "./route";

const GLOBAL_THINK_LIMIT = 60; // musi zgadzać się z route.ts

let ip = 0;
function post(body: unknown) {
  ip += 1;
  return new Request("http://localhost/api/agent-think", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": `10.2.0.${ip}` },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const geminiReply = (text: string) => Response.json({ candidates: [{ content: { parts: [{ text }] } }] });

describe("/api/agent-think", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("bez klucza: tryb reguł i decision: null (za darmo)", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(await GET().json()).toEqual({ mode: "rules" });
    expect(await (await POST(post(toThinkRequest(createWorld(), "kral")))).json()).toEqual({ decision: null, source: "rules" });
  });

  it("z kluczem: zły zrzut stanu to 400", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    expect((await POST(post({ agentId: "kral", clock: "x", crew: [], memory: [] }))).status).toBe(400);
  });

  it("z kluczem: poprawna decyzja AI", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(geminiReply('{"goal":"eat","room":"canteen","thought":"Lunch!"}')));
    expect(await (await POST(post(toThinkRequest(createWorld(), "kral")))).json()).toEqual({
      decision: { goal: "eat", room: "canteen", thought: "Lunch!", source: "ai" },
      source: "ai",
    });
  });

  it("z kluczem: błąd AI = fallback do reguł z prawdziwym kodem HTTP", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("busy", { status: 429 })));
    const response = await POST(post(toThinkRequest(createWorld(), "kral")));
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ decision: null, source: "rules" });
  });

  // Ostatni test w pliku: zużywa wspólny budżet serwera.
  it("z kluczem: zmiana x-forwarded-for nie omija wspólnego limitu serwera", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const statuses: number[] = [];
    for (let i = 0; i <= GLOBAL_THINK_LIMIT; i++) statuses.push((await POST(post("{}"))).status);
    // Każde żądanie ma inne "IP", a mimo to po wyczerpaniu budżetu przychodzi 429.
    expect(statuses.at(-1)).toBe(429);
  });
});
