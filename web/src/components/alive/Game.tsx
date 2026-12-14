"use client";

import { useEffect, useRef, useState } from "react";
import { addPlayer, type CharacterProfile } from "@/sim/character";
import { addMinds } from "@/sim/mind";
import { clearGame, loadGame, resumeSeed, saveGame } from "@/sim/save";
import { createWorld, withFullCrew } from "@/sim/station";
import type { World } from "@/sim/types";
import { CharacterCreator } from "./CharacterCreator";
import { StationAlive } from "./StationAlive";

type Screen = { kind: "loading" } | { kind: "creator" } | { kind: "playing"; world: World; seed: number; key: number };

/** Jak często (najrzadziej) zapisujemy grę: co tick przy x4 to za dużo zapisów, co 2 s wystarcza. */
const SAVE_EVERY_MS = 2000;

/**
 * Cała gra: najpierw kreator postaci, potem miasteczko z nią w środku.
 * Stan zapisuje się w localStorage, więc po odświeżeniu strony gra toczy się dalej.
 * localStorage czytamy dopiero w useEffect (po stronie przeglądarki), żeby render serwera i klienta był ten sam.
 */
export function Game() {
  const [screen, setScreen] = useState<Screen>({ kind: "loading" });
  const lastSave = useRef(0);
  const latest = useRef<{ world: World; seed: number } | null>(null);

  // Zamknięcie karty albo odświeżenie: dopisujemy ostatni stan, którego zapis mógł "przeczekać" limit SAVE_EVERY_MS.
  useEffect(() => {
    const flush = () => {
      if (latest.current) saveGame(window.localStorage, latest.current.world, latest.current.seed);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  useEffect(() => {
    const save = loadGame(window.localStorage);
    // Odczyt localStorage musi poczekać na przeglądarkę (SSR go nie ma), więc stan ustawiamy w efekcie.
    // Stary zapis (sprzed umysłów i nowych mieszkańców) dostaje brakujące osoby i puste umysły: to jest cała "migracja".
    setScreen(save ? { kind: "playing", world: addMinds(withFullCrew(save.world)), seed: resumeSeed(save.seed, save.world.tick), key: Date.now() } : { kind: "creator" });
  }, []);

  function start(profile: CharacterProfile) {
    const seed = Date.now() >>> 0;
    const world = addMinds(addPlayer(createWorld(), profile));
    saveGame(window.localStorage, world, seed);
    setScreen({ kind: "playing", world, seed, key: Date.now() });
  }

  function newGame() {
    latest.current = null;
    clearGame(window.localStorage);
    setScreen({ kind: "creator" });
  }

  if (screen.kind === "loading") {
    return (
      <p role="status" className="flex min-h-screen items-center justify-center font-display text-base text-dim">
        Docking…
      </p>
    );
  }

  if (screen.kind === "creator") return <CharacterCreator onCreate={start} />;

  return (
    <StationAlive
      key={screen.key}
      initialWorld={screen.world}
      seed={screen.seed}
      onNewGame={newGame}
      onWorldChange={(world) => {
        latest.current = { world, seed: screen.seed };
        const now = Date.now();
        if (now - lastSave.current < SAVE_EVERY_MS) return;
        lastSave.current = now;
        saveGame(window.localStorage, world, screen.seed);
      }}
    />
  );
}
