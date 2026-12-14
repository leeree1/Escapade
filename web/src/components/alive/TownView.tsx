"use client";

import dynamic from "next/dynamic";
import { Component, type ReactNode, useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import type { AgentId, World } from "@/sim/types";

// Widok miasteczka w 3D. Scena (three.js) ładuje się tylko w przeglądarce (next/dynamic z ssr: false):
// three.js potrzebuje WebGL i obiektu window, a na serwerze ich nie ma.

const StationScene = dynamic(() => import("./three/StationScene"), {
  ssr: false,
  loading: () => <SceneLoading />,
});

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
}

export function TownView(props: TownViewProps) {
  // null = jeszcze nie sprawdziliśmy (pierwszy render jest taki sam na serwerze i w przeglądarce).
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [follow, setFollow] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    setWebgl(hasWebGL());
  }, []);

  const fail = (reason: string) => setFailure(reason);
  const show3d = webgl === true && failure === null;

  return (
    <div className="relative">
      {webgl === null ? (
        <SceneLoading />
      ) : !webgl ? (
        <SceneError title="3D view needs WebGL" detail="This browser does not offer WebGL, so the station cannot be drawn." />
      ) : failure ? (
        <SceneError title="3D view stopped" detail={failure} onRetry={() => setFailure(null)} />
      ) : (
        <SceneBoundary onError={fail}>
          <div className="r3d-stage relative w-full overflow-hidden" data-testid="station-3d">
            <StationScene {...props} follow={follow} reduced={reduced} resetKey={resetKey} onFail={fail} />
          </div>
        </SceneBoundary>
      )}

      {/* Pasek widoku 3D: śledzenie kamery i reset widoku. */}
      {show3d && (
        <div className="absolute left-3 top-3 z-30 flex items-center gap-2">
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
        </div>
      )}
      {show3d && (
        <p className="pointer-events-none absolute right-3 top-3 z-30 hidden rounded-hud border border-line bg-void/80 px-2 py-1 font-mono text-[11px] text-dim md:block">
          Drag to rotate · Right-drag to pan · Wheel to zoom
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

function SceneError({ title, detail, onRetry }: { title: string; detail: string; onRetry?: () => void }) {
  return (
    <div className="r3d-stage grid w-full place-items-center bg-void p-6" role="alert">
      <div className="flex max-w-md flex-col items-center gap-3 text-center">
        <p className="font-display text-base text-star">{title}</p>
        <p className="font-mono text-xs leading-relaxed text-dim">{detail}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="press h-8 rounded-hud border border-line bg-hull px-3 font-mono text-xs text-star hover:border-line-strong hover:bg-raised"
          >
            Try 3D again
          </button>
        )}
      </div>
    </div>
  );
}

/** Łapie błąd w scenie 3D (np. shader, który się nie skompilował), zamiast wywracać całą grę. */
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
