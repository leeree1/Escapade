"use client";

import { useEffect, useRef, useState } from "react";
import { addMinds } from "@/sim/mind";
import { addTown } from "@/sim/projects";
import { clearGame, loadGame, resumeSeed, saveGame } from "@/sim/save";
import { createWorld, withFullCrew } from "@/sim/station";
import type { World } from "@/sim/types";
import { StationAlive } from "./StationAlive";

type Screen = { kind: "loading" } | { kind: "playing"; world: World; seed: number; key: number };

/** Jak często (najrzadziej) zapisujemy grę: co tick przy x4 to za dużo zapisów, co 2 s wystarcza. */
const SAVE_EVERY_MS = 2000;

/**
 * Cała gra: od razu miasteczko z ośmioma mieszkańcami, bez kreatora postaci.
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
    const seed = save ? resumeSeed(save.seed, save.world.tick) : Date.now() >>> 0;
    // addTown: stare zapisy dostają puste listy budów i pomników (bezpieczna migracja bez zmiany wersji zapisu).
    const world = addTown(save ? addMinds(withFullCrew(save.world)) : addMinds(createWorld()));
    // Brak zapisu (pierwsza wizyta, stara wersja, uszkodzone dane) = od razu nowa gra z ośmioma mieszkańcami.
    if (!save) saveGame(window.localStorage, world, seed);
    setScreen({ kind: "playing", world, seed, key: Date.now() });
  }, []);

  function newGame() {
    latest.current = null;
    clearGame(window.localStorage);
    const seed = Date.now() >>> 0;
    const world = addTown(addMinds(createWorld()));
    saveGame(window.localStorage, world, seed);
    setScreen({ kind: "playing", world, seed, key: Date.now() });
  }

  if (screen.kind === "loading") {
    return (
      <p role="status" className="flex min-h-screen items-center justify-center font-display text-base text-dim">
        Docking…
      </p>
    );
  }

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
