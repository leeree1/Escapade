import { describe, expect, it } from "vitest";
import { buyItem, checkWishes, levelFor, levelProgress } from "./career";
import { addPlayer, DEFAULT_PROFILE, PLAYER_ID } from "./character";
import { tick } from "./engine";
import { stepGame } from "./game";
import { cancelTask, QUEUE_MAX, queueTask, stepNeeds, taskDecision } from "./player";
import { createRng } from "./random";
import { getBond } from "./relations";
import { resolveSocial, successChance } from "./social";
import { createWorld, getAgent } from "./station";
import type { Agent, World } from "./types";

const newGame = (patch: Partial<typeof DEFAULT_PROFILE> = {}) => addPlayer(createWorld(), { ...DEFAULT_PROFILE, name: "Sasza", ...patch });

function run(world: World, ticks: number, seed = 3): World {
  const rng = createRng(seed);
  let w = world;
  for (let i = 0; i < ticks; i++) w = stepGame(w, {}, rng);
  return w;
}

const me = (world: World) => getAgent(world, PLAYER_ID);

describe("kolejka zadań gracza (reducery)", () => {
  it("dodaje i usuwa zadania, a pełna kolejka nic nie zmienia", () => {
    let world = newGame();
    for (let i = 0; i < QUEUE_MAX + 2; i++) world = queueTask(world, { kind: "eat" });
    expect(world.player!.queue).toHaveLength(QUEUE_MAX);
    world = cancelTask(world, 0);
    expect(world.player!.queue).toHaveLength(QUEUE_MAX - 1);
    expect(cancelTask(world, 99)).toBe(world);
  });

  it("reducery nie mutują starego świata", () => {
    const world = newGame();
    const snapshot = JSON.stringify(world);
    queueTask(world, { kind: "work" });
    expect(JSON.stringify(world)).toBe(snapshot);
  });

  it("pierwsze zadanie z kolejki staje się decyzją dla silnika", () => {
    const world = queueTask(newGame({ job: "pilot" }), { kind: "work" });
    expect(taskDecision(world)).toMatchObject({ goal: "work", room: "hangar" });
    expect(taskDecision(queueTask(newGame(), { kind: "go", room: "plaza" }))).toMatchObject({ goal: "wander", room: "plaza" });
  });
});

describe("stepGame", () => {
  it("bez gracza działa dokładnie jak zwykły tick", () => {
    const a = createRng(9);
    const b = createRng(9);
    let x = createWorld();
    let y = createWorld();
    for (let i = 0; i < 50; i++) {
      x = stepGame(x, {}, a);
      y = tick(y, {}, b);
    }
    expect(x).toEqual(y);
  });

  it("idź do stołówki i zjedz: postać dochodzi, je, a głód spada i liczy się posiłek", () => {
    let world = queueTask(newGame(), { kind: "eat" });
    const hungerBefore = me(world).hunger;
    world = run(world, 2);
    // Przy stole można też zagadać z sąsiadem (piekarka Chen je wcześnie), więc "chatting" też jest w porządku.
    expect(me(world).room).toBe("canteen");
    expect(["eating", "chatting"]).toContain(me(world).action);
    world = run(world, 4);
    expect(me(world).hunger).toBeLessThan(hungerBefore);
    expect(world.player!.stats.meals).toBeGreaterThanOrEqual(1);
    expect(world.player!.queue).toHaveLength(0);
  });

  it("praca daje doświadczenie i kredyty, a po zmianie zadanie znika z kolejki", () => {
    let world = queueTask(newGame({ job: "cook" }), { kind: "work" });
    world = run(world, 16);
    expect(world.player!.xp).toBeGreaterThanOrEqual(12);
    expect(world.player!.credits).toBeGreaterThan(50);
    expect(world.player!.queue).toHaveLength(0);
    expect(world.log.some((e) => e.text.includes("Sasza finished her shift."))).toBe(true);
  });

  it("zaimki z kreatora trafiają do tekstów gry", () => {
    let world = queueTask(newGame({ job: "cook", pronouns: "they" }), { kind: "work" });
    world = run(world, 16);
    expect(world.log.some((e) => e.text.includes("finished their shift."))).toBe(true);
  });

  it("rozmowa z mieszkańcem zmienia relację i zalicza znajomość", () => {
    // 09:00: Tanaka gotuje w stołówce, a gracz idzie do niej pogadać.
    let world = run(newGame(), 18);
    world = { ...world, player: { ...world.player!, queue: [] } };
    world = queueTask(world, { kind: "social", act: "compliment", with: "tanaka" });
    const before = getBond(world.bonds, PLAYER_ID, "tanaka");
    world = run(world, 10, 11);
    expect(world.player!.queue).toHaveLength(0);
    expect(world.player!.stats.met).toContain("tanaka");
    expect(getBond(world.bonds, PLAYER_ID, "tanaka")).not.toBe(before);
  });

  it("prysznic podnosi higienę", () => {
    let world = newGame();
    world = { ...world, player: { ...world.player!, needs: { ...world.player!.needs, hygiene: 10 } } };
    world = run(queueTask(world, { kind: "shower" }), 4);
    expect(world.player!.needs.hygiene).toBeGreaterThan(60);
  });

  it("wolna wola: przy bardzo niskiej higienie postać sama idzie pod prysznic (poza pracą)", () => {
    let world = run(newGame(), 70); // ok. 17:40, po pracy
    world = { ...world, player: { ...world.player!, queue: [], needs: { ...world.player!.needs, hygiene: 5 } } };
    world = run(world, 1);
    expect(world.player!.queue[0]?.kind ?? (world.player!.needs.hygiene > 5 ? "shower" : null)).toBe("shower");
  });
});

describe("interakcje (social)", () => {
  const base = () => newGame();
  const ctx = (target: Partial<Agent>, bond = 0) => {
    const world = base();
    return { player: me(world), target: { ...getAgent(world, "mendez"), action: "idle" as const, ...target }, bond, event: null, tick: 20 };
  };

  it("szansa zależy od relacji i humoru drugiej osoby", () => {
    expect(successChance("talk", ctx({ mood: 80 }, 50))).toBeGreaterThan(successChance("talk", ctx({ mood: 20 }, -50)));
    expect(successChance("argue", ctx({}))).toBe(1);
  });

  it("kłótnia zawsze obniża relację, udany komplement ją podnosi", () => {
    const rng = () => 0; // zawsze "sukces"
    expect(resolveSocial("argue", ctx({}), rng).bond).toBeLessThan(0);
    expect(resolveSocial("compliment", ctx({ mood: 70 }), rng)).toMatchObject({ success: true });
    expect(resolveSocial("compliment", ctx({ mood: 70 }), rng).bond).toBeGreaterThan(0);
    const fail = resolveSocial("joke", ctx({ mood: 10 }), () => 0.99);
    expect(fail.success).toBe(false);
    expect(fail.bond).toBeLessThan(0);
  });
});

describe("kariera, sklep i życzenia", () => {
  it("poziomy i postęp do następnego", () => {
    expect(levelFor(0)).toBe(1);
    expect(levelFor(30)).toBe(2);
    expect(levelFor(999)).toBe(5);
    expect(levelProgress(15)).toBeCloseTo(0.5);
  });

  it("zakup: brak kredytów = odmowa, potem przedmiot w ekwipunku i mniej kredytów", () => {
    const player = newGame().player!;
    expect(buyItem(player, "arcade")).toMatchObject({ ok: false });
    const rich = { ...player, credits: 500 };
    const bought = buyItem(rich, "arcade");
    expect(bought).toMatchObject({ ok: true });
    if (bought.ok) {
      expect(bought.player.credits).toBe(280);
      expect(buyItem(bought.player, "arcade")).toMatchObject({ ok: false, reason: "You already own it." });
    }
  });

  it("spełnione życzenie daje nagrodę tylko raz", () => {
    const world = newGame();
    const player = { ...world.player!, stats: { ...world.player!.stats, meals: 1 } };
    const first = checkWishes(world, player);
    expect(first.fulfilled.map((w) => w.id)).toContain("first_meal");
    expect(first.player.credits).toBe(65);
    expect(checkWishes(world, first.player).fulfilled.map((w) => w.id)).not.toContain("first_meal");
  });

  it("przedmioty działają: lepsze łóżko przyspiesza odpoczynek", () => {
    const world = newGame();
    const agent = { ...me(world), action: "sleeping" as const };
    const plain = stepNeeds({ agent, player: world.player!, company: false, task: undefined, atTask: false });
    const comfy = stepNeeds({ agent, player: { ...world.player!, owned: ["bunk"] }, company: false, task: undefined, atTask: false });
    expect(comfy.fatigue).toBeLessThan(plain.fatigue);
  });
});
