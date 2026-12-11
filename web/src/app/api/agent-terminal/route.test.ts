import { afterEach, describe, expect, it, vi } from "vitest";
import { toThinkRequest } from "@/sim/brain";
import { createWorld } from "@/sim/station";
import { TERMINAL_TOKEN } from "@/server/localOnly";

// Prawdziwego `claude` w testach nie uruchamiamy: podmieniamy askAgentViaCli.
vi.mock("@/server/claudeCli", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/claudeCli")>();
  return {
    ...original,
    askAgentViaCli: vi.fn(async () => ({ reply: "Aye.", decision: null, sessionId: "a6996c8b-cc63-491a-953b-dc23e501f657" })),
    checkClaudeCli: vi.fn(async () => ({ ok: true, version: "2.1.345" })),
  };
});

const { GET, POST } = await import("./route");

let ip = 0;
function post(body: unknown, headers: Record<string, string> = {}) {
  ip += 1;
  return new Request("http://localhost:3000/api/agent-terminal", {
    method: "POST",
    headers: { host: "localhost:3000", "Content-Type": "application/json", "x-forwarded-for": `10.1.0.${ip}`, "x-terminal-token": TERMINAL_TOKEN, ...headers },
    body: JSON.stringify(body),
  });
}

const valid = { agentId: "kral", message: "Hello", snapshot: toThinkRequest(createWorld(), "kral") };

describe("/api/agent-terminal", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("GET na localhost oddaje token i wynik sprawdzenia CLI, a na obcym hoście nie", async () => {
    expect(await (await GET(new Request("http://localhost:3000/api/agent-terminal", { headers: { host: "localhost:3000" } }))).json()).toEqual({
      available: true,
      token: TERMINAL_TOKEN,
      cli: { ok: true, version: "2.1.345" },
    });
    const remote = await (await GET(new Request("http://x/api/agent-terminal", { headers: { host: "my-app.vercel.app" } }))).json();
    expect(remote).toMatchObject({ available: false });
    expect(remote.token).toBeUndefined();
  });

  it("w produkcji jest wyłączony (403)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await POST(post(valid))).status).toBe(403);
  });

  it("bez tokenu albo z obcego origin: 403", async () => {
    expect((await POST(post(valid, { "x-terminal-token": "wrong" }))).status).toBe(403);
    expect((await POST(post(valid, { origin: "https://evil.example" }))).status).toBe(403);
  });

  it("waliduje wiadomość (400)", async () => {
    const response = await POST(post({ ...valid, message: "" }));
    expect(response.status).toBe(400);
  });

  it("poprawna wiadomość: odpowiedź agenta", async () => {
    const response = await POST(post(valid));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ reply: "Aye." });
  });
});
