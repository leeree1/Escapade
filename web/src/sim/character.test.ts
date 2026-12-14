import { describe, expect, it } from "vitest";
import { addPlayer, canAddTrait, careerTitle, darken, DEFAULT_PROFILE, PLAYER_ID, profileSchema, randomProfile } from "./character";
import { createRng } from "./random";
import { offsetOf, leisureOf, phaseFor } from "./schedule";
import { createWorld } from "./station";

const profile = { ...DEFAULT_PROFILE, name: "Sasza" };

describe("kreator postaci (character)", () => {
  it("cechy: max 3 i bez sprzecznych par", () => {
    expect(canAddTrait([], "sociable")).toBe(true);
    expect(canAddTrait(["sociable"], "loner")).toBe(false);
    expect(canAddTrait(["early_bird"], "night_owl")).toBe(false);
    expect(canAddTrait(["neat", "creative", "cheerful"], "hothead")).toBe(false);
    expect(canAddTrait(["neat"], "neat")).toBe(false);
  });

  it("walidacja profilu: imię wymagane, bez dziwnych znaków, cechy bez konfliktów", () => {
    expect(profileSchema.safeParse(profile).success).toBe(true);
    expect(profileSchema.safeParse({ ...profile, name: "  " }).success).toBe(false);
    expect(profileSchema.safeParse({ ...profile, name: "<script>" }).success).toBe(false);
    expect(profileSchema.safeParse({ ...profile, name: "Zoë O'Neil" }).success).toBe(true);
    expect(profileSchema.safeParse({ ...profile, traits: ["sociable", "loner"] }).success).toBe(false);
  });

  it("losowa postać jest zawsze poprawna i powtarzalna dla tego samego ziarna", () => {
    for (let seed = 1; seed < 50; seed++) {
      expect(profileSchema.safeParse(randomProfile(createRng(seed))).success).toBe(true);
    }
    expect(randomProfile(createRng(5))).toEqual(randomProfile(createRng(5)));
  });

  it("addPlayer dodaje 17. mieszkankę z profilem, zawodem i powitaniem w dzienniku", () => {
    const world = addPlayer(createWorld(), { ...profile, job: "engineer" });
    expect(world.agents).toHaveLength(17);
    const me = world.agents.find((a) => a.id === PLAYER_ID)!;
    expect(me).toMatchObject({ name: "Sasza", workRoom: "lifesupport", role: "Trainee Engineer", room: "habitat", action: "idle" });
    expect(world.player).toMatchObject({ pronouns: "she", level: 1, credits: 50, queue: [] });
    expect(world.log[0].text).toContain("Welcome aboard, Sasza!");
  });

  it("addPlayer odrzuca niepoprawny profil", () => {
    expect(() => addPlayer(createWorld(), { ...profile, name: "" })).toThrow();
  });

  it("cechy zmieniają rytm dnia i ulubione miejsce gracza, a załoga zostaje bez zmian", () => {
    expect(offsetOf({ id: "player", traits: ["night_owl"] })).toBe(60);
    expect(offsetOf({ id: "player", traits: ["early_bird"] })).toBe(-40);
    expect(offsetOf({ id: "kral" })).toBe(30);
    // 06:50: ranny ptaszek już je śniadanie; 06:20: nocny marek jeszcze śpi.
    expect(phaseFor({ id: "player", traits: ["early_bird"] }, 5)).toBe("breakfast");
    expect(phaseFor({ id: "player", traits: ["night_owl"] }, 2)).toBe("night");
    expect(leisureOf({ id: "player", traits: ["sociable"] })).toBe("plaza");
    expect(leisureOf({ id: "player", traits: ["loner"] })).toBe("greenhouse");
  });

  it("tytuł rośnie z poziomem, a spodnie są ciemniejsze od kombinezonu", () => {
    expect(careerTitle("medic", 1)).toBe("Trainee Medic");
    expect(careerTitle("medic", 3)).toBe("Medic");
    expect(careerTitle("medic", 5)).toBe("Chief Medic");
    expect(darken("#ffffff", 0.5)).toBe("#808080");
  });
});
