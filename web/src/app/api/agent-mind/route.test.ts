import { describe, expect, it, vi } from "vitest";
import { TERMINAL_TOKEN } from "@/server/localOnly";

// Prawdziwego `claude` w testach nie uruchamiamy: podmieniamy askOnceViaCli.
const ask = vi.fn(async () => '{"insights": ["Kral is the heart of Life Support."]}');
vi.mock("@/server/claudeCli", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/server/claudeCli")>()), askOnceViaCli: ask }));

const { POST } = await import("./route");

let ip = 0;
function post(body: unknown, headers: Record<string, string> = {}) {
  ip += 1;
  return new Request("http://localhost:3000/api/agent-mind", {
    method: "POST",
    headers: { host: "localhost:3000", "Content-Type": "application/json", "x-forwarded-for": `10.2.0.${ip}`, "x-terminal-token": TERMINAL_TOKEN, ...headers },
    body: JSON.stringify(body),
  });
}

const reflect = { kind: "reflect", agentId: "rivera", memories: ["Talked with Kral about pipes."] };

describe("/api/agent-mind", () => {
  it("oddaje sprawdzony wynik z Claude", async () => {
    const response = await POST(post(reflect));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: { kind: "reflect", insights: ["Kral is the heart of Life Support."] } });
  });

  it("odrzuca obcy host, brak tokenu i złe dane, zanim uruchomi CLI", async () => {
    ask.mockClear();
    const remote = new Request("http://x/api/agent-mind", { method: "POST", headers: { host: "my-app.vercel.app" }, body: "{}" });
    expect((await POST(remote)).status).toBe(403);
    expect((await POST(post(reflect, { "x-terminal-token": "nope" }))).status).toBe(403);
    expect((await POST(post({ ...reflect, agentId: "darth" }))).status).toBe(400);
    expect(ask).not.toHaveBeenCalled();
  });

  it("zła odpowiedź modelu to 502 (gra zostaje przy regułach)", async () => {
    ask.mockResolvedValueOnce("I would rather not.");
    expect((await POST(post(reflect))).status).toBe(502);
  });
});
