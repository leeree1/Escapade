import { describe, expect, it } from "vitest";
import { stepGame } from "./game";
import { createRng } from "./random";
import { clearGame, loadGame, parseSave, resumeSeed, SAVE_KEY, saveGame, serializeSave } from "./save";
import { addMinds } from "./mind";
import { addTown, eliminate, startModule, startObject } from "./projects";
import { createWorld, withFullCrew } from "./station";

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
  let world = createWorld();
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
  });

  it("zapis z umysłami (pamięć, plan, refleksje) przechodzi walidację i wraca bez zmian", () => {
    const rng = createRng(6);
    let world = addMinds(createWorld());
    for (let i = 0; i < 160; i++) world = stepGame(world, {}, rng);
    const loaded = parseSave(serializeSave(world, 6));
    expect(loaded?.world.minds?.kral?.memories.length).toBeGreaterThan(0);
    expect(loaded?.world).toEqual(JSON.parse(JSON.stringify(world)));
  });

  it("budowy, zadania i pomniki zapisują się i wracają bez zmian", () => {
    let world = addTown(addMinds(createWorld()));
    world = startModule(world, "kral", "player", "workshop").world;
    world = startObject(world, "mendez", "self", "plant", "plaza").world;
    world = eliminate(world, "brooks", "haddad");
    const rng = createRng(2);
    for (let i = 0; i < 20; i++) world = stepGame(world, {}, rng);
    const loaded = parseSave(serializeSave(world, 2));
    expect(loaded?.world.fallen?.[0].id).toBe("haddad");
    expect(loaded?.world).toEqual(JSON.parse(JSON.stringify(world)));
  });

  it("stary zapis (bez budów i pomników) dalej się wczytuje, a odeszli nie wracają po migracji", () => {
    const old = JSON.parse(serializeSave(playedWorld(), 1));
    expect(old.world.projects).toBeUndefined();
    const loaded = parseSave(JSON.stringify(old));
    expect(loaded).not.toBeNull();
    expect(addTown(loaded!.world)).toMatchObject({ projects: [], fallen: [] });
    const gone = eliminate(addTown(createWorld()), "brooks", "kral");
    expect(withFullCrew(gone).agents.map((a) => a.id)).not.toContain("kral");
  });

  it("zła budowa w zapisie (nieznany moduł) = null", () => {
    const world = startModule(addTown(createWorld()), "kral", "player", "gym").world;
    const data = JSON.parse(serializeSave(world, 1));
    data.world.projects[0].kind = "death-star";
    expect(parseSave(JSON.stringify(data))).toBeNull();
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
