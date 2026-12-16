import { type ChildProcess, spawn as nodeSpawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { type Command, commandSchema } from "@/sim/commands";
import { MODULE_KINDS, OBJECT_KINDS } from "@/sim/projects";
import { ROOM_IDS } from "@/sim/station";
import type { CrewId, Decision } from "@/sim/types";
import { personaBrief } from "@/sim/personas";
import { describeStation, goals, personaOf, type ThinkRequest } from "./agentBrain";

// "Terminal agenta": rozmowa z agentem przez lokalne Claude Code CLI (polecenie `claude`).
// Korzysta z subskrypcji, na którą zalogowane jest CLI, więc nie trzeba płatnego klucza API.
//
// Bezpieczeństwo (to uruchamia program na komputerze!):
// - wiadomość gracza idzie przez stdin, NIGDY jako argument wiersza poleceń (brak wstrzyknięcia poleceń),
// - `--tools ""` wyłącza wszystkie narzędzia Claude: agent tylko rozmawia, nie czyta plików i nie uruchamia komend,
// - CLI działa w osobnym folderze tymczasowym agenta (z jego CLAUDE.md), a nie w repozytorium,
// - trasa API wpuszcza tylko localhost w trybie deweloperskim (patrz src/server/localOnly.ts).

export const CLI_TIMEOUT_MS = 90_000;
export const MAX_MESSAGE_LENGTH = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ClaudeCliError extends Error {
  constructor(
    message: string,
    public readonly status: 502 | 503 | 504 = 502,
  ) {
    super(message);
    this.name = "ClaudeCliError";
  }
}

/** Odpowiedź `claude -p --output-format json` (bierzemy tylko to, czego potrzebujemy). */
const cliResultSchema = z.object({
  result: z.string(),
  session_id: z.string().regex(UUID),
  is_error: z.boolean().optional(),
});

/**
 * Co agent ma zwrócić: odpowiedź do terminala + decyzja dla symulacji + opcjonalna akcja w grze.
 * Akcję sprawdzamy osobnym schematem (commandSchema): zła akcja nie psuje reszty odpowiedzi, tylko przepada.
 */
export const agentReplySchema = z.object({
  reply: z.string().trim().min(1).max(800),
  goal: z.enum(goals),
  room: z.enum(ROOM_IDS),
  say: z.string().trim().min(1).max(90).optional(),
  command: z.unknown().optional(),
});

export function personaPrompt(agentId: CrewId): string {
  return [
    `You are ${personaOf(agentId)}`,
    // Osobowość (cechy, historia, cele): ta sama, którą widać w panelu umysłu (sim/personas.ts).
    personaBrief(agentId),
    "You live in Kepler Town in 'Station Alive', a small, friendly life simulation. The player talks to you through a terminal.",
    "Stay in character. Keep it light and never graphic, no romance. You have no computer tools; you only talk and choose what you do in the game.",
    `Rooms: ${ROOM_IDS.join(", ")}. Eating happens in canteen, sleeping in habitat. Goals: ${goals.join(", ")}.`,
    "Follow the player's request if it makes sense for your character and needs.",
    "The player can also order GAME ACTIONS. To carry one out, add a \"command\" object to your JSON (at most one):",
    `- {"action": "build_room", "module": "${MODULE_KINDS.join("|")}"} builds a new module next to the station (about two game hours of work),`,
    `- {"action": "build_object", "object": "${OBJECT_KINDS.join("|")}", "room": "<room>"} builds something inside a room,`,
    '- {"action": "talk", "target": "<resident id>", "line": "optional short line"} walks to that resident and talks to them,',
    '- {"action": "eliminate", "target": "<resident id>"} removes that resident from the game. It is a cartoon game mechanic like in The Sims: no gore, a memorial appears and the others mourn.',
    "Resident ids are listed in TOWN NOW. The player directs this game, so normally carry out their game actions (in your own voice and style).",
    "Refuse only when it truly breaks your character, for example harming your closest friend; then leave out the command and say why.",
    'Answer ONLY with JSON, no code fences: {"reply": "1-3 sentences to the player", "goal": "...", "room": "...", "say": "optional short line said out loud on the station", "command": {optional, see above}}',
  ].join("\n");
}

export function buildCliArgs(sessionId?: string): string[] {
  const args = ["-p", "--output-format", "json", "--tools", ""];
  if (sessionId) {
    if (!UUID.test(sessionId)) throw new ClaudeCliError("Invalid session id.", 502);
    args.push("--resume", sessionId);
  }
  return args;
}

/** Wyciąga JSON z tekstu modelu (czasem i tak doda ```json ... ```). Gdy się nie da: zwykły tekst bez decyzji i bez akcji. */
export function parseAgentReply(text: string): { reply: string; decision: Decision | null; command: Command | null } {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();
  try {
    const parsed = agentReplySchema.safeParse(JSON.parse(cleaned));
    if (parsed.success) {
      const { reply, goal, room, say } = parsed.data;
      const command = commandSchema.safeParse(parsed.data.command);
      return { reply, decision: { goal, room, say, thought: reply, source: "ai" }, command: command.success ? command.data : null };
    }
  } catch {
    // to nie JSON: pokażemy surowy tekst
  }
  return { reply: text.trim().slice(0, 800) || "…", decision: null, command: null };
}

type SpawnFn = typeof nodeSpawn;
/** Zmienne środowiskowe (luźniejszy typ niż NodeJS.ProcessEnv, łatwiej podać w testach). */
type Env = Record<string, string | undefined>;

/** Jak uruchomić CLI: ścieżka/nazwa programu i czy przez powłokę (pliki .cmd na Windowsie). */
export interface CliCandidate {
  bin: string;
  shell: boolean;
}

/**
 * Lista miejsc, w których szukamy `claude`, po kolei.
 * Windows: instalator natywny wrzuca claude.exe do %USERPROFILE%\.local\bin, a npm robi claude.cmd w %APPDATA%\npm.
 * Serwer Next.js nie zawsze widzi ten sam PATH co Twój terminal, więc sprawdzamy też te foldery wprost.
 * CLAUDE_BIN (opcjonalnie) podaje dokładną ścieżkę i wygrywa ze wszystkim.
 */
export function cliCandidates(platform: NodeJS.Platform, env: Env, exists: (file: string) => boolean = existsSync): CliCandidate[] {
  const isCmd = (bin: string) => /\.(cmd|bat)$/i.test(bin);
  if (env.CLAUDE_BIN) return [{ bin: env.CLAUDE_BIN, shell: isCmd(env.CLAUDE_BIN) }];
  if (platform !== "win32") return [{ bin: "claude", shell: false }];

  const candidates: CliCandidate[] = [{ bin: "claude", shell: false }];
  const known = [
    env.USERPROFILE && path.win32.join(env.USERPROFILE, ".local", "bin", "claude.exe"),
    env.APPDATA && path.win32.join(env.APPDATA, "npm", "claude.cmd"),
  ];
  for (const file of known) if (file && exists(file)) candidates.push({ bin: file, shell: isCmd(file) });
  candidates.push({ bin: "claude.cmd", shell: true });
  return candidates;
}

/** Środowisko dla CLI: bez zmiennych, po których Claude Code myśli, że uruchamiamy go wewnątrz innej sesji Claude Code. */
export function cliEnv(env: Env): Env {
  const clean = { ...env };
  delete clean.CLAUDECODE;
  delete clean.CLAUDE_CODE_ENTRYPOINT;
  return clean;
}

/** Pierwsza niepusta linijka tekstu, przycięta: tyle wystarczy, żeby zobaczyć, co poszło nie tak. */
export function firstLine(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean)
      ?.slice(0, 200) ?? ""
  );
}

/** cmd.exe nie znalazł programu (kod 9009 albo komunikat "is not recognized", także po polsku). */
function shellNotFound(code: number | null, stderr: string): boolean {
  return code === 9009 || /not recognized|nie jest rozpoznawan|cannot find the path|nie można odnaleźć/i.test(stderr);
}

class NotFound extends Error {}

interface RunOptions {
  /** Konkretny program (testy); bez tego szukamy według cliCandidates. */
  bin?: string;
  cwd: string;
  timeoutMs?: number;
  spawnImpl?: SpawnFn;
  platform?: NodeJS.Platform;
  env?: Env;
  exists?: (file: string) => boolean;
}

type ResolvedOptions = { cwd: string; timeoutMs: number; spawnImpl: SpawnFn; env: Env };

function runOnce({ bin, shell }: CliCandidate, args: string[], input: string, options: ResolvedOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    // Plik .cmd da się uruchomić tylko przez powłokę. Wtedy każdy argument (i ścieżkę ze spacjami) cytujemy;
    // to i tak wyłącznie nasze stałe wartości (UUID sprawdzony regexem), a wiadomość gracza idzie przez stdin.
    const finalBin = shell && /\s/.test(bin) ? `"${bin}"` : bin;
    const finalArgs = shell ? args.map((arg) => `"${arg}"`) : args;
    let child: ChildProcess;
    try {
      child = options.spawnImpl(finalBin, finalArgs, {
        cwd: options.cwd,
        shell,
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        env: cliEnv(options.env) as NodeJS.ProcessEnv,
      });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      reject(code === "ENOENT" || code === "EINVAL" ? new NotFound(bin) : error);
      return;
    }

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new ClaudeCliError(`Claude CLI took longer than ${Math.round(options.timeoutMs / 1000)} s to answer (timeout).`, 504));
    }, options.timeoutMs);

    child.stdout?.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.stdin?.on("error", () => {
      // proces skończył się, zanim przeczytał stdin: powód poznamy z "close"
    });
    child.on("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(error.code === "ENOENT" || error.code === "EINVAL" ? new NotFound(bin) : new ClaudeCliError(`Could not start Claude CLI: ${error.message}`, 502));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      // Przy błędzie (np. brak logowania) CLI i tak wypisuje JSON z is_error: oddajemy go dalej.
      if (code === 0 || stdout.trim().startsWith("{")) return resolve(stdout);
      if (shell && shellNotFound(code, stderr)) return reject(new NotFound(bin));
      const reason = firstLine(stderr) || firstLine(stdout) || "no output";
      console.error(`claude CLI (${bin}) zakończył się kodem ${code}: ${stderr.slice(0, 500)}`);
      const hint = /unknown option|unknown argument/i.test(reason) ? " Your Claude Code is probably too old: run `claude update`." : "";
      reject(new ClaudeCliError(`Claude CLI exited with code ${code}: ${reason}${hint}`, 502));
    });
    child.stdin?.end(input);
  });
}

/** Uruchamia `claude` z wiadomością na stdin i zwraca stdout. Próbuje kolejnych miejsc instalacji, aż któreś zadziała. */
export async function runClaude(args: string[], input: string, options: RunOptions): Promise<string> {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const resolved: ResolvedOptions = { cwd: options.cwd, timeoutMs: options.timeoutMs ?? CLI_TIMEOUT_MS, spawnImpl: options.spawnImpl ?? nodeSpawn, env };
  const candidates = options.bin ? [{ bin: options.bin, shell: false }] : cliCandidates(platform, env, options.exists);

  for (const candidate of candidates) {
    try {
      return await runOnce(candidate, args, input, resolved);
    } catch (error) {
      if (error instanceof NotFound) continue; // nie ma go tutaj: następne miejsce
      if (error instanceof ClaudeCliError) throw error;
      throw new ClaudeCliError(`Could not start Claude CLI: ${(error as Error).message}`, 502);
    }
  }
  const tried = candidates.map((c) => c.bin).join(", ");
  throw new ClaudeCliError(
    `Claude CLI not found (tried: ${tried}). Install Claude Code, check \`claude --version\` in the same terminal as \`npm run dev\`, or set CLAUDE_BIN to its full path.`,
    503,
  );
}

export type CliCheck = { ok: true; version: string } | { ok: false; reason: string };

/** Szybki test: czy `claude --version` działa z poziomu serwera. Pokazujemy wynik w nagłówku gry. */
export async function checkClaudeCli(options: Omit<RunOptions, "cwd"> = {}): Promise<CliCheck> {
  try {
    const out = await runClaude(["--version"], "", { cwd: os.tmpdir(), timeoutMs: 15_000, ...options });
    return { ok: true, version: firstLine(out).replace(/\s*\(Claude Code\)\s*$/i, "") || "unknown" };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "Unknown error." };
  }
}

export interface AskViaCliInput {
  agentId: CrewId;
  message: string;
  sessionId?: string;
  snapshot: ThinkRequest;
}

export interface AskViaCliResult {
  reply: string;
  decision: Decision | null;
  /** Akcja w grze (budowa, rozmowa, eliminacja), już sprawdzona schematem, albo null. */
  command: Command | null;
  sessionId: string;
}

/** Jedna wymiana w terminalu agenta: stan stacji + wiadomość gracza -> odpowiedź i (opcjonalnie) nowy cel. */
export async function askAgentViaCli(input: AskViaCliInput, options: Omit<RunOptions, "cwd"> & { baseDir?: string } = {}): Promise<AskViaCliResult> {
  // turbopackIgnore: folder tymczasowy jest tylko w runtime, bundler nie ma go śledzić.
  const dir = path.join(/*turbopackIgnore: true*/ options.baseDir ?? path.join(os.tmpdir(), "escapade-agents"), input.agentId);
  await mkdir(dir, { recursive: true });
  // Claude Code sam wczytuje CLAUDE.md z folderu, w którym działa: to jest "osobowość" agenta.
  await writeFile(path.join(dir, "CLAUDE.md"), personaPrompt(input.agentId), "utf8");

  const prompt = `${describeStation(input.snapshot)}\nPLAYER SAYS: "${input.message}"`;
  const stdout = await runClaude(buildCliArgs(input.sessionId), prompt, { ...options, cwd: dir });

  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new ClaudeCliError("Claude CLI output is not JSON.");
  }
  const parsed = cliResultSchema.safeParse(data);
  if (!parsed.success) throw new ClaudeCliError("Unexpected Claude CLI output.");
  if (parsed.data.is_error) throw new ClaudeCliError(parsed.data.result.slice(0, 200) || "Claude CLI reported an error.");

  return { ...parseAgentReply(parsed.data.result), sessionId: parsed.data.session_id };
}

/**
 * Jedno pytanie bez sesji (umysły: plan, refleksja, dialog). Zwraca sam tekst odpowiedzi modelu.
 * Te same zabezpieczenia co terminal: prompt przez stdin, `--tools ""`, osobny folder tymczasowy.
 */
export async function askOnceViaCli(prompt: string, rules: string, options: Omit<RunOptions, "cwd"> & { baseDir?: string } = {}): Promise<string> {
  const dir = path.join(/*turbopackIgnore: true*/ options.baseDir ?? path.join(os.tmpdir(), "escapade-agents"), "minds");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "CLAUDE.md"), rules, "utf8");
  const stdout = await runClaude(buildCliArgs(), prompt, { ...options, cwd: dir });
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new ClaudeCliError("Claude CLI output is not JSON.");
  }
  const parsed = cliResultSchema.safeParse(data);
  if (!parsed.success) throw new ClaudeCliError("Unexpected Claude CLI output.");
  if (parsed.data.is_error) throw new ClaudeCliError(parsed.data.result.slice(0, 200) || "Claude CLI reported an error.");
  return parsed.data.result;
}
