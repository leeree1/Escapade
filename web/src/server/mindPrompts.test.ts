import { describe, expect, it } from "vitest";
import { buildMindPrompt, parseMindResult } from "./mindPrompts";

describe("mindPrompts", () => {
  it("prompt planu zawiera osobowość, wspomnienia i kształt JSON", () => {
    const prompt = buildMindPrompt({ kind: "plan", agentId: "kral", clock: "07:10", memories: ["Noticed at work: valve three is sticky."] });
    expect(prompt).toContain("Tomas Kral");
    expect(prompt).toContain("Backstory:");
    expect(prompt).toContain("- Noticed at work: valve three is sticky.");
    expect(prompt).toContain('"steps"');
  });

  it("przyjmuje poprawny JSON (także w ```json), a zły kształt odrzuca", () => {
    expect(parseMindResult("dialogue", '```json\n{"line": "Hi!", "reply": "Hello."}\n```')).toEqual({ kind: "dialogue", line: "Hi!", reply: "Hello." });
    expect(parseMindResult("reflect", '{"insights": ["I like Rivera."]}')).toEqual({ kind: "reflect", insights: ["I like Rivera."] });
    expect(parseMindResult("plan", '{"steps": [{"time": "8am", "activity": "x", "room": "moon", "goal": "fly"}]}')).toBeNull();
    expect(parseMindResult("dialogue", "Sure! Here you go.")).toBeNull();
  });
});
