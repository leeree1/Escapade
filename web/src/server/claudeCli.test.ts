import { EventEmitter } from "node:events";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { toThinkRequest } from "@/sim/brain";
import { createWorld } from "@/sim/station";
import { askAgentViaCli, buildCliArgs, checkClaudeCli, ClaudeCliError, cliCandidates, cliEnv, parseAgentReply, personaPrompt, runClaude } from "./claudeCli";

/** Udawany proces `claude`: zapisuje, co dostał na stdin, i oddaje podany stdout. */
function fakeSpawn(stdout: string, exitCode = 0, stderr = "") {
  const calls: { bin: string; args: string[]; stdin: string; options: Record<string, unknown> }[] = [];
  const spawnImpl = vi.fn((bin: string, args: string[], options: Record<string, unknown>) => {
    const child = new EventEmitter() as EventEmitter & { stdin: PassThrough; stdout: PassThrough; stderr: PassThrough; kill: () => void };
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = vi.fn();
    const call = { bin, args, stdin: "", options };
    calls.push(call);
    child.stdin.on("data", (chunk) => (call.stdin += chunk.toString()));
    child.stdin.on("finish", () => {
      child.stdout.write(stdout);
      child.stderr.write(stderr);
      setTimeout(() => child.emit("close", exitCode), 0);
    });
    return child;
  });
  return { spawnImpl: spawnImpl as never, calls };
}

const cliJson = (result: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ type: "result", result, session_id: "a6996c8b-cc63-491a-953b-dc23e501f657", is_error: false, ...extra });

describe("buildCliArgs", () => {
  it("wyłącza narzędzia Claude i nie zawiera wiadomości gracza", () => {
    expect(buildCliArgs()).toEqual(["-p", "--output-format", "json", "--tools", ""]);
  });

  it("dokleja --resume tylko dla poprawnego UUID", () => {
    expect(buildCliArgs("a6996c8b-cc63-491a-953b-dc23e501f657")).toContain("--resume");
    expect(() => buildCliArgs("x; rm -rf /")).toThrow(ClaudeCliError);
  });
});

describe("parseAgentReply", () => {
  it("czyta JSON (także w bloku ```json) i robi z niego decyzję AI", () => {
    const text = '```json\n{"reply":"On my way!","goal":"chat","room":"lifesupport","say":"Kral, coffee?"}\n```';
    expect(parseAgentReply(text)).toEqual({
      reply: "On my way!",
      decision: { goal: "chat", room: "lifesupport", say: "Kral, coffee?", thought: "On my way!", source: "ai" },
      command: null,
    });
  });

  it("akcja w grze przechodzi przez schemat zod, a zła akcja przepada bez psucia odpowiedzi", () => {
    const build = parseAgentReply('{"reply":"On it.","goal":"work","room":"plaza","command":{"action":"build_room","module":"gym"}}');
    expect(build.command).toEqual({ action: "build_room", module: "gym" });
    const bad = parseAgentReply('{"reply":"Hm.","goal":"work","room":"plaza","command":{"action":"launch_nukes","target":"kral"}}');
    expect(bad.command).toBeNull();
    expect(bad.decision).not.toBeNull();
    const unknownResident = parseAgentReply('{"reply":"Ok.","goal":"wander","room":"plaza","command":{"action":"eliminate","target":"player"}}');
    expect(unknownResident.command).toBeNull();
  });

  it("zwykły tekst albo zły pokój = odpowiedź bez decyzji", () => {
    expect(parseAgentReply("Just text")).toEqual({ reply: "Just text", decision: null, command: null });
    expect(parseAgentReply('{"reply":"x","goal":"eat","room":"mars"}').decision).toBeNull();
  });
});

describe("personaPrompt", () => {
  it("opisuje postać i wymaga JSON-a", () => {
    expect(personaPrompt("kral")).toContain("Tomas Kral");
    expect(personaPrompt("kral")).toContain('"goal"');
  });
});

describe("runClaude", () => {
  it("wysyła tekst przez stdin i zwraca stdout", async () => {
    const { spawnImpl, calls } = fakeSpawn("hello");
    await expect(runClaude(["-p"], "secret message", { cwd: os.tmpdir(), spawnImpl, platform: "linux" })).resolves.toBe("hello");
    expect(calls[0].stdin).toBe("secret message");
    expect(calls[0].args).not.toContain("secret message");
    expect(calls[0].options.shell).toBe(false);
  });

  it("brak programu = czytelny błąd 503 z listą sprawdzonych miejsc", async () => {
    const spawnImpl = vi.fn(() => {
      throw Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" });
    }) as never;
    const error = await runClaude(["-p"], "hi", { cwd: os.tmpdir(), spawnImpl, platform: "linux", env: {} }).catch((e) => e);
    expect(error).toMatchObject({ status: 503 });
    expect(error.message).toContain("tried: claude");
  });

  it("błąd CLI pokazuje kod wyjścia i pierwszą linijkę stderr", async () => {
    const { spawnImpl } = fakeSpawn("", 1, "\nerror: unknown option '--tools'\nmore");
    const error = await runClaude(["-p"], "hi", { cwd: os.tmpdir(), spawnImpl, platform: "linux", env: {} }).catch((e) => e);
    expect(error).toBeInstanceOf(ClaudeCliError);
    expect(error.message).toContain("code 1: error: unknown option '--tools'");
    expect(error.message).toContain("claude update");
  });

  it("Windows: gdy cmd nie zna polecenia, próbuje następnego miejsca (claude.cmd z npm)", async () => {
    const env = { USERPROFILE: "C:\\Users\\Ann", APPDATA: "C:\\Users\\Ann\\AppData\\Roaming" };
    const npmCmd = "C:\\Users\\Ann\\AppData\\Roaming\\npm\\claude.cmd";
    let call = 0;
    const ok = fakeSpawn("{}");
    const spawnImpl = vi.fn((bin: string, args: string[], options: Record<string, unknown>) => {
      call += 1;
      if (call === 1) throw Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" });
      return (ok.spawnImpl as unknown as (...a: unknown[]) => unknown)(bin, args, options);
    }) as never;
    await expect(runClaude(["-p", "--tools", ""], "hi", { cwd: os.tmpdir(), spawnImpl, platform: "win32", env, exists: (f) => f === npmCmd })).resolves.toBe("{}");
    expect(ok.calls[0]).toMatchObject({ bin: npmCmd, args: ['"-p"', '"--tools"', '""'], options: { shell: true } });
  });

  it("nie przekazuje zmiennych, przez które CLI uznałby, że działa wewnątrz innej sesji Claude Code", () => {
    expect(cliEnv({ CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", PATH: "/bin" })).toEqual({ PATH: "/bin" });
  });

  it("CLAUDE_BIN wygrywa z szukaniem", () => {
    expect(cliCandidates("win32", { CLAUDE_BIN: "D:\\tools\\claude.cmd" })).toEqual([{ bin: "D:\\tools\\claude.cmd", shell: true }]);
    expect(cliCandidates("linux", {})).toEqual([{ bin: "claude", shell: false }]);
  });
});

describe("checkClaudeCli", () => {
  it("zwraca wersję albo powód błędu", async () => {
    const { spawnImpl } = fakeSpawn("2.1.345 (Claude Code)\n");
    await expect(checkClaudeCli({ spawnImpl, platform: "linux", env: {} })).resolves.toEqual({ ok: true, version: "2.1.345" });
    const broken = fakeSpawn("", 2, "boom");
    await expect(checkClaudeCli({ spawnImpl: broken.spawnImpl, platform: "linux", env: {} })).resolves.toMatchObject({ ok: false, reason: expect.stringContaining("boom") });
  });
});

describe("askAgentViaCli", () => {
  it("zapisuje CLAUDE.md agenta, wysyła stan stacji i zwraca odpowiedź z sesją", async () => {
    const baseDir = await mkdtemp(path.join(os.tmpdir(), "agents-test-"));
    const reply = JSON.stringify({ reply: "Heading to the canteen.", goal: "eat", room: "canteen" });
    const { spawnImpl, calls } = fakeSpawn(cliJson(reply));
    const snapshot = toThinkRequest(createWorld(), "kral");

    const result = await askAgentViaCli({ agentId: "kral", message: "Grab some food", snapshot }, { spawnImpl, baseDir, platform: "linux" });

    expect(result).toMatchObject({ reply: "Heading to the canteen.", sessionId: "a6996c8b-cc63-491a-953b-dc23e501f657" });
    expect(result.decision).toMatchObject({ goal: "eat", room: "canteen", source: "ai" });
    expect(calls[0].stdin).toContain('PLAYER SAYS: "Grab some food"');
    expect(calls[0].stdin).toContain("STATION TIME: 06:00");
    expect(calls[0].options.cwd).toBe(path.join(baseDir, "kral"));
    expect(await readFile(path.join(baseDir, "kral", "CLAUDE.md"), "utf8")).toContain("Tomas Kral");
  });

  it("is_error z CLI (np. brak logowania) zamienia na błąd", async () => {
    const baseDir = await mkdtemp(path.join(os.tmpdir(), "agents-test-"));
    const { spawnImpl } = fakeSpawn(cliJson("Not logged in", { is_error: true }), 1);
    const snapshot = toThinkRequest(createWorld(), "sato");
    await expect(askAgentViaCli({ agentId: "sato", message: "hi", snapshot }, { spawnImpl, baseDir, platform: "linux" })).rejects.toThrow("Not logged in");
  });
});
