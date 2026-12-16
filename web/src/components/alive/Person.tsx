import type { Look } from "@/sim/types";

// Ludzik w stylu pixel-art: sprite 10 x 16 "pikseli", każdy piksel to jeden prostokąt SVG.
// Wygląd to tylko dane (kolory + znak rozpoznawczy), więc nowy mieszkaniec nie potrzebuje grafiki.

interface PersonProps {
  look: Look;
  walking?: boolean;
  /** -1 = patrzy w lewo, 1 = w prawo. */
  facing?: 1 | -1;
  /** Wysokość w pikselach ekranu. */
  size?: number;
}

/** Jeden "piksel" sprite'a. */
function P({ x, y, w = 1, h = 1, c }: { x: number; y: number; w?: number; h?: number; c: string }) {
  return <rect x={x} y={y} width={w} height={h} fill={c} />;
}

export function Person({ look, walking = false, facing = 1, size = 40 }: PersonProps) {
  return (
    <svg
      viewBox="0 -3 10 19"
      width={(size * 10) / 19}
      height={size}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={walking ? "sprite walking overflow-visible" : "sprite overflow-visible"}
    >
      {look.feature === "hologram" ? <Hologram look={look} /> : <Body look={look} facing={facing} />}
    </svg>
  );
}

function Hologram({ look }: { look: Look }) {
  return (
    <g className="hover">
      <g className="flicker">
        <P x={4} y={2} w={2} h={1} c="#e8f1ff" />
        <P x={3} y={3} w={4} h={4} c={look.accent} />
        <P x={2} y={4} w={6} h={2} c={look.accent} />
        <P x={4} y={4} w={2} h={2} c="#ffffff" />
        <P x={1} y={5} w={8} h={1} c="#ff5fd9" />
        <P x={4} y={7} w={2} h={6} c={look.accent} />
      </g>
      <P x={2} y={14} w={6} h={2} c="#2b3a5c" />
      <P x={3} y={14} w={4} h={1} c={look.accent} />
    </g>
  );
}

function Body({ look, facing }: { look: Look; facing: 1 | -1 }) {
  return (
    <g transform={facing === -1 ? "translate(10 0) scale(-1 1)" : undefined}>
      {/* cień */}
      <P x={2} y={15} w={6} h={1} c="rgba(0,0,0,0.25)" />
      {/* nogi i buty */}
      <P x={3} y={12} w={2} h={3} c={look.trousers} />
      <P x={5} y={12} w={2} h={3} c={look.trousers} />
      <P x={3} y={14} w={2} h={1} c="#2a2a33" />
      <P x={5} y={14} w={2} h={1} c="#2a2a33" />
      {/* tułów z paskiem w kolorze akcentu */}
      <P x={2} y={7} w={6} h={5} c={look.suit} />
      <P x={2} y={10} w={6} h={1} c={look.accent} />
      {/* ręce */}
      <P x={1} y={7} w={1} h={4} c={look.suit} />
      <P x={8} y={7} w={1} h={4} c={look.suit} />
      <P x={1} y={11} w={1} h={1} c={look.skin} />
      <P x={8} y={11} w={1} h={1} c={look.skin} />
      {/* głowa, włosy, oko */}
      <P x={3} y={2} w={4} h={5} c={look.skin} />
      <P x={2} y={1} w={6} h={2} c={look.hair} />
      <P x={2} y={3} w={1} h={2} c={look.hair} />
      <P x={6} y={4} w={1} h={1} c="#141016" />
      <P x={4} y={4} w={1} h={1} c="#141016" />
      <Feature look={look} />
    </g>
  );
}

/** Znak rozpoznawczy: po nim widać, kto jest kim, nawet bez podpisu. */
function Feature({ look }: { look: Look }) {
  switch (look.feature) {
    case "cap":
      return (
        <>
          <P x={2} y={0} w={6} h={2} c="#2a3350" />
          <P x={6} y={2} w={3} h={1} c="#2a3350" />
          <P x={4} y={0} w={1} h={1} c={look.accent} />
          <P x={2} y={7} w={1} h={1} c={look.accent} />
          <P x={7} y={7} w={1} h={1} c={look.accent} />
        </>
      );
    case "goggles":
      return (
        <>
          <P x={2} y={2} w={6} h={1} c="#2a2a33" />
          <P x={3} y={2} w={1} h={1} c={look.accent} />
          <P x={6} y={2} w={1} h={1} c={look.accent} />
          <P x={2} y={11} w={6} h={1} c="#3a2a1c" />
        </>
      );
    case "bun":
      return <P x={4} y={-1} w={2} h={2} c={look.hair} />;
    case "leaf":
      return (
        <>
          <P x={7} y={0} w={2} h={1} c={look.accent} />
          <P x={8} y={-1} w={1} h={1} c={look.accent} />
        </>
      );
    case "helmet":
      return (
        <>
          <P x={2} y={0} w={6} h={3} c="#dfe6f5" />
          <P x={1} y={2} w={1} h={3} c="#dfe6f5" />
          <P x={5} y={3} w={3} h={2} c={look.accent} />
        </>
      );
    case "chef":
      return (
        <>
          <P x={2} y={-2} w={6} h={3} c="#ffffff" />
          <P x={3} y={-3} w={4} h={1} c="#ffffff" />
          <P x={2} y={1} w={6} h={1} c="#e6e6e6" />
        </>
      );
    case "headphones":
      return (
        <>
          <P x={2} y={0} w={6} h={1} c="#1a1a22" />
          <P x={2} y={3} w={1} h={2} c={look.accent} />
          <P x={7} y={3} w={1} h={2} c={look.accent} />
        </>
      );
    // Dodatkowe fryzury (zostały po dawnym kreatorze postaci; załoga ich nie używa, ale typ Feature je zna). Włosy z tyłu głowy są po lewej (ludzik patrzy w prawo).
    case "long":
      return (
        <>
          <P x={2} y={3} w={1} h={5} c={look.hair} />
          <P x={1} y={2} w={1} h={5} c={look.hair} />
        </>
      );
    case "ponytail":
      return (
        <>
          <P x={1} y={2} w={1} h={2} c={look.hair} />
          <P x={0} y={3} w={1} h={4} c={look.hair} />
          <P x={1} y={2} w={1} h={1} c={look.accent} />
        </>
      );
    case "spiky":
      return (
        <>
          <P x={2} y={0} w={1} h={1} c={look.hair} />
          <P x={4} y={0} w={1} h={1} c={look.hair} />
          <P x={6} y={0} w={1} h={1} c={look.hair} />
        </>
      );
    case "curly":
      return (
        <>
          <P x={1} y={0} w={8} h={2} c={look.hair} />
          <P x={1} y={2} w={2} h={4} c={look.hair} />
          <P x={7} y={1} w={2} h={2} c={look.hair} />
        </>
      );
    default:
      // "short" i inne: same włosy bazowe.
      return null;
  }
}
