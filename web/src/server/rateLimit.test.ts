import { describe, expect, it } from "vitest";
import { clientKey, createRateLimiter } from "./rateLimit";

describe("createRateLimiter", () => {
  it("przepuszcza do limitu, potem blokuje do końca okna", () => {
    let now = 0;
    const check = createRateLimiter({ limit: 2, windowMs: 10_000, now: () => now });

    expect(check("ip").allowed).toBe(true);
    expect(check("ip").allowed).toBe(true);
    const blocked = check("ip");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(10);

    now = 10_000;
    expect(check("ip").allowed).toBe(true);
  });

  it("liczy limity osobno dla każdego klienta", () => {
    const check = createRateLimiter({ limit: 1, windowMs: 1000, now: () => 0 });
    expect(check("a").allowed).toBe(true);
    expect(check("b").allowed).toBe(true);
    expect(check("a").allowed).toBe(false);
  });

  it("czyta adres klienta z x-forwarded-for", () => {
    const request = new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" } });
    expect(clientKey(request)).toBe("1.2.3.4");
    expect(clientKey(new Request("http://x"))).toBe("local");
  });
});
