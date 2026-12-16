import { describe, expect, it } from "vitest";
import { commandSchema, findTarget, leastLiked, normalize, respondByRules } from "./commands";
import { addMinds } from "./mind";
import { addTown } from "./projects";
import { createWorld } from "./station";

const world = addTown(addMinds(createWorld()));

describe("normalize", () => {
  it("małe litery bez polskich znaków", () => {
    expect(normalize("Zbuduj SIŁOWNIĘ, łąka")).toBe("zbuduj silownie, laka");
  });
});

describe("findTarget", () => {
  it("rozpoznaje mieszkańca także w polskiej odmianie", () => {
    expect(findTarget("zabij Krala", world, "brooks")).toBe("kral");
    expect(findTarget("porozmawiaj z Tanaką", world, "kral")).toBe("tanaka");
    expect(findTarget("odwiedź Verę", world, "kral")).toBe("sato");
    expect(findTarget("talk to Haddad", world, "kral")).toBe("haddad");
    expect(findTarget("zabij inną postać", world, "kral")).toBeNull();
  });

  it("pomija samego mówiącego", () => {
    expect(findTarget("Kral, zbuduj coś", world, "kral")).toBeNull();
  });
});

describe("respondByRules (darmowy parser poleceń)", () => {
  it('"zbuduj nowy pokój" = nowy moduł', () => {
    expect(respondByRules(world, "kral", "zbuduj nowy pokój").command).toEqual({ action: "build_room" });
    expect(respondByRules(world, "kral", "zbuduj siłownię przy parku").command).toEqual({ action: "build_room", module: "gym", near: "plaza" });
    expect(respondByRules(world, "kral", "build an observatory").command).toMatchObject({ action: "build_room", module: "observatory" });
  });

  it("obiekt w pokoju (domyślnie tam, gdzie stoi mieszkaniec)", () => {
    expect(respondByRules(world, "mendez", "postaw ławkę w parku").command).toEqual({ action: "build_object", object: "bench", room: "plaza" });
    expect(respondByRules(world, "iris", "make a robot").command).toEqual({ action: "build_object", object: "robot", room: "tower" });
  });

  it('"zabij inną postać" bez imienia = najmniej lubiana osoba', () => {
    const reply = respondByRules(world, "kral", "zabij inną postać");
    expect(reply.command).toEqual({ action: "eliminate", target: leastLiked(world, "kral") });
    expect(leastLiked(world, "kral")).toBe("okafor"); // relacja -15 na start
  });

  it("przyjaciela nie skrzywdzi (charakter)", () => {
    const friends = { ...world, bonds: { ...world.bonds, "mendez|sato": 60 } };
    const reply = respondByRules(friends, "sato", "zabij Mendeza");
    expect(reply.command).toBeNull();
    expect(reply.reply).toContain("my friend");
  });

  it("rozmowa z podyktowanym zdaniem w cudzysłowie", () => {
    expect(respondByRules(world, "tanaka", 'powiedz Kralowi "noodles are ready"').command).toEqual({ action: "talk", target: "kral", line: "noodles are ready" });
  });

  it("zwykłe cele: jedzenie, sen, wyjście do miejsca", () => {
    expect(respondByRules(world, "kral", "idź coś zjeść").decision).toMatchObject({ goal: "eat", room: "canteen" });
    expect(respondByRules(world, "kral", "go to the lounge").decision).toMatchObject({ goal: "wander", room: "lounge" });
    expect(respondByRules(world, "kral", "idź spać").decision).toMatchObject({ goal: "sleep" });
  });

  it("niezrozumiałe polecenie = podpowiedź, bez akcji", () => {
    const reply = respondByRules(world, "kral", "asdf");
    expect(reply.command).toBeNull();
    expect(reply.decision).toBeNull();
    expect(reply.reply).toContain("build a new room");
  });
});

describe("commandSchema", () => {
  it("przepuszcza tylko znane akcje, rodzaje i mieszkańców", () => {
    expect(commandSchema.safeParse({ action: "build_object", object: "statue", room: "plaza" }).success).toBe(true);
    expect(commandSchema.safeParse({ action: "build_object", object: "nuke" }).success).toBe(false);
    expect(commandSchema.safeParse({ action: "eliminate", target: "player" }).success).toBe(false);
    expect(commandSchema.safeParse({ action: "rm -rf" }).success).toBe(false);
  });
});
