import { describe, expect, it } from "vitest";
import { addPlayer, DEFAULT_PROFILE } from "./character";
import { stepGame } from "./game";
import { createRng } from "./random";
import { clearGame, loadGame, parseSave, resumeSeed, SAVE_KEY, saveGame, serializeSave } from "./save";
import { addMinds } from "./mind";
import { createWorld } from "./station";

/** Mały "localStorage" w pamięci (Map), żeby test nie potrzebował przeglądarki. */
function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    data,
  };
}

function playedWorld() {
  const rng = createRng(4);
  let world = addPlayer(createWorld(), { ...DEFAULT_PROFILE, name: "Sasza" });
  for (let i = 0; i < 40; i++) world = stepGame(world, {}, rng);
  return world;
}

describe("zapis gry (save)", () => {
  it("zapis i odczyt dają ten sam świat", () => {
    const storage = memoryStorage();
    const world = playedWorld();
    expect(saveGame(storage, world, 442)).toBe(true);
    expect(loadGame(storage)).toMatchObject({ seed: 442, world });
  });

  it("zepsuty JSON, inna wersja albo złe dane = null (nowa gra zamiast białego ekranu)", () => {
    const world = playedWorld();
    expect(parseSave(null)).toBeNull();
    expect(parseSave("{not json")).toBeNull();
    const good = JSON.parse(serializeSave(world, 1));
    expect(parseSave(JSON.stringify({ ...good, version: 999 }))).toBeNull();
    const bad = structuredClone(good);
    bad.world.agents[0].mood = 250;
    expect(parseSave(JSON.stringify(bad))).toBeNull();
    const noPlayer = { ...good, world: { ...good.world, player: null } };
    expect(parseSave(JSON.stringify(noPlayer))).toBeNull();
  });

  it("zapis z umysłami (pamięć, plan, refleksje) przechodzi walidację i wraca bez zmian", () => {
    const rng = createRng(6);
    let world = addMinds(addPlayer(createWorld(), { ...DEFAULT_PROFILE, name: "Sasza" }));
    for (let i = 0; i < 160; i++) world = stepGame(world, {}, rng);
    const loaded = parseSave(serializeSave(world, 6));
    expect(loaded?.world.minds?.kral?.memories.length).toBeGreaterThan(0);
    expect(loaded?.world).toEqual(JSON.parse(JSON.stringify(world)));
  });

  it("nowa gra czyści zapis", () => {
    const storage = memoryStorage();
    saveGame(storage, playedWorld(), 1);
    clearGame(storage);
    expect(storage.data.has(SAVE_KEY)).toBe(false);
    expect(loadGame(storage)).toBeNull();
  });

  it("niedostępny storage nie wywraca gry", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadGame(broken)).toBeNull();
    expect(saveGame(broken, playedWorld(), 1)).toBe(false);
    expect(() => clearGame(broken)).not.toThrow();
  });

  it("ziarno po wczytaniu jest powtarzalne i zależy od ticka", () => {
    expect(resumeSeed(442, 10)).toBe(resumeSeed(442, 10));
    expect(resumeSeed(442, 10)).not.toBe(resumeSeed(442, 11));
  });
});
