"use client";

import dynamic from "next/dynamic";
import { Component, type ReactNode, useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import type { AgentId, RoomId, World } from "@/sim/types";
import { TownMap } from "./TownMap";

// Widok miasteczka z przełącznikiem 3D / 2D.
// Scena 3D (three.js) ładuje się tylko w przeglądarce (next/dynamic z ssr: false): three.js potrzebuje
// WebGL i obiektu window, a na serwerze ich nie ma. Mapa 2D zostaje jako zapas: gdy WebGL nie działa
// albo scena się wysypie, gracz dostaje mapę 2D z krótkim komunikatem, a gra toczy się dalej.

const StationScene = dynamic(() => import("./three/StationScene"), {
  ssr: false,
  loading: () => <SceneLoading />,
});

export type ViewMode = "3d" | "2d";
const VIEW_KEY = "station-alive/view";

/** Czy przeglądarka umie WebGL. Bez WebGLRenderingContext (np. jsdom w testach) nawet nie próbujemy. */
export function hasWebGL(doc: Document | undefined = typeof document === "undefined" ? undefined : document): boolean {
  if (!doc || typeof WebGLRenderingContext === "undefined") return false;
  try {
    const canvas = doc.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Ustawienie systemowe "ogranicz ruch" (słuchamy zmian, więc działa bez przeładowania). */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(media.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);
  return reduced;
}

interface TownViewProps {
  world: World;
  selectedId: AgentId | null;
  onSelect: (id: AgentId) => void;
  running?: boolean;
  tickMs?: number;
  onRoomClick?: (room: RoomId) => void;
}

export function TownView(props: TownViewProps) {
  const [mode, setMode] = useState<ViewMode>("3d");
  // null = jeszcze nie sprawdziliśmy (pierwszy render jest taki sam na serwerze i w przeglądarce).
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [follow, setFollow] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    setWebgl(hasWebGL());
    const saved = window.localStorage.getItem(VIEW_KEY);
    if (saved === "2d" || saved === "3d") setMode(saved);
  }, []);

  const choose = (next: ViewMode) => {
    setMode(next);
    // Ponowny klik "3D" po awarii = jeszcze jedna próba (np. po utracie kontekstu karty graficznej).
    if (next === "3d") setFailure(null);
    window.localStorage.setItem(VIEW_KEY, next);
  };

  const fail = (reason: string) => setFailure(reason);
  const can3d = webgl === true && failure === null;
  const show3d = mode === "3d" && can3d;
  const notice = mode === "3d" && webgl === false ? "3D needs WebGL, which this browser does not offer. Showing the 2D map." : mode === "3d" && failure ? `3D view stopped: ${failure} Showing the 2D map.` : null;

  return (
    <div className="relative">
      {mode === "3d" && webgl === null ? (
        <SceneLoading />
      ) : show3d ? (
        <SceneBoundary onError={fail}>
          <div className="r3d-stage relative w-full overflow-hidden" data-testid="station-3d">
            <StationScene {...props} follow={follow} reduced={reduced} resetKey={resetKey} onFail={fail} />
          </div>
        </SceneBoundary>
      ) : (
        <TownMap {...props} />
      )}

      {/* Pasek widoku: przełącznik 3D/2D, a w 3D także śledzenie kamery i reset widoku. */}
      <div className="absolute left-3 top-3 z-30 flex items-center gap-2">
        <div role="group" aria-label="View" className="flex h-8 overflow-hidden rounded-hud border border-line bg-void/90">
          {(["3d", "2d"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              disabled={value === "3d" && webgl === false}
              onClick={() => choose(value)}
              className={cn(
                "press w-10 border-l border-line font-display text-[8px] uppercase leading-[8px] first:border-l-0 disabled:opacity-40",
                mode === value ? "bg-raised text-accent" : "text-dim hover:bg-raised/60 hover:text-star",
              )}
            >
              {value}
            </button>
          ))}
        </div>
        {show3d && (
          <>
            <button
              type="button"
              aria-pressed={follow}
              disabled={!props.selectedId}
              onClick={() => setFollow((f) => !f)}
              title={props.selectedId ? "Camera follows the selected resident" : "Select a resident first"}
              className={cn(
                "press h-8 rounded-hud border border-line bg-void/90 px-2.5 font-mono text-xs disabled:opacity-40",
                follow && props.selectedId ? "text-accent" : "text-dim hover:text-star",
              )}
            >
              Follow
            </button>
            <button
              type="button"
              onClick={() => {
                setFollow(false);
                setResetKey((k) => k + 1);
              }}
              className="press h-8 rounded-hud border border-line bg-void/90 px-2.5 font-mono text-xs text-dim hover:text-star"
            >
              Reset view
            </button>
          </>
        )}
      </div>
      {show3d && (
        <p className="pointer-events-none absolute right-3 top-3 z-30 hidden rounded-hud border border-line bg-void/80 px-2 py-1 font-mono text-[11px] text-dim md:block">
          Drag to rotate · Right-drag to pan · Wheel to zoom
        </p>
      )}
      {notice && (
        <p role="status" className="absolute right-3 top-3 z-30 max-w-xs rounded-hud border border-warn/60 bg-void/90 px-2 py-1 font-mono text-[11px] text-warn">
          {notice}
        </p>
      )}
    </div>
  );
}

function SceneLoading() {
  return (
    <div className="r3d-stage grid w-full place-items-center bg-void" role="status">
      <p className="font-display text-[8px] uppercase leading-[8px] tracking-wider text-dim">Docking 3D view…</p>
    </div>
  );
}

/** Łapie błąd w scenie 3D (np. shader, który się nie skompilował) i przełącza na 2D zamiast wywracać całą grę. */
class SceneBoundary extends Component<{ children: ReactNode; onError: (reason: string) => void }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error instanceof Error ? error.message : "Unknown error.");
  }

  render() {
    return this.state.broken ? null : this.props.children;
  }
}
