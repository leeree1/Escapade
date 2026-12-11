import { describe, expect, it } from "vitest";
import { hasValidToken, localOnlyRejection, TERMINAL_TOKEN } from "./localOnly";

const req = (headers: Record<string, string>) => new Request("http://localhost:3000/api/agent-terminal", { headers });

describe("localOnlyRejection", () => {
  it("wpuszcza localhost w trybie dev", () => {
    expect(localOnlyRejection(req({ host: "localhost:3000" }), "development")).toBeNull();
    expect(localOnlyRejection(req({ host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" }), "development")).toBeNull();
  });

  it("blokuje produkcję, obcy host (DNS rebinding) i obce origin", () => {
    expect(localOnlyRejection(req({ host: "localhost:3000" }), "production")).toMatch(/production/);
    expect(localOnlyRejection(req({ host: "evil.example:3000" }), "development")).toMatch(/localhost/);
    expect(localOnlyRejection(req({ host: "localhost:3000", origin: "https://evil.example" }), "development")).toMatch(/Cross-origin/);
    expect(localOnlyRejection(req({ host: "localhost:3000", origin: "null" }), "development")).toMatch(/Cross-origin/);
  });
});

describe("hasValidToken", () => {
  it("wymaga dokładnie tego tokenu", () => {
    expect(hasValidToken(req({ "x-terminal-token": TERMINAL_TOKEN }))).toBe(true);
    expect(hasValidToken(req({ "x-terminal-token": "nope" }))).toBe(false);
    expect(hasValidToken(req({}))).toBe(false);
  });
});
