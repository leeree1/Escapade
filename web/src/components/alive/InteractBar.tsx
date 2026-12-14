import { bondLabel } from "@/sim/relations";
import { SOCIAL_ACTS, SOCIAL_LABEL } from "@/sim/social";
import type { Agent, SocialAct } from "@/sim/types";
import { BOND_LABEL, SOCIAL_ICON } from "./labels";
import { PixelIcon } from "./PixelIcon";

interface InteractBarProps {
  target: Agent;
  /** Relacja gracza z tą osobą (-100..100). */
  bond: number;
  onAct: (act: SocialAct) => void;
  /** Pełna kolejka gracza: przyciski są wtedy wyłączone. */
  disabled?: boolean;
}

/**
 * Pasek interakcji nad "teczką" mieszkańca: co gracz może zrobić z tą osobą.
 * Klik dopisuje zadanie do kolejki; postać sama do niej dojdzie, a wynik zależy od relacji, nastroju i cech.
 */
export function InteractBar({ target, bond, onAct, disabled = false }: InteractBarProps) {
  const label = bondLabel(bond);
  return (
    <div role="group" aria-label={`Interact with ${target.name}`} className="hud-panel flex flex-col gap-2 p-3">
      <div className="flex items-center justify-between">
        <p className="hud-label">You and {target.name.split(" ").at(-1)}</p>
        <p className="flex items-center gap-1.5 font-mono text-xs text-dim">
          {label === "friend" && <PixelIcon name="heart" className="text-ok" />}
          {label === "rival" && <PixelIcon name="bolt" className="text-alert" />}
          <span className="uppercase tracking-wide">{BOND_LABEL[label]}</span>
          <span className="tabular-nums text-star">{Math.round(bond)}</span>
        </p>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {SOCIAL_ACTS.map((act) => (
          <button
            key={act}
            type="button"
            disabled={disabled}
            onClick={() => onAct(act)}
            className="press flex flex-col items-center gap-1.5 rounded-hud border border-line bg-hull py-2 font-mono text-[11px] text-star hover:border-line-strong hover:bg-raised disabled:opacity-40"
          >
            <PixelIcon name={SOCIAL_ICON[act]} className={act === "argue" ? "text-alert" : "text-accent"} />
            {SOCIAL_LABEL[act]}
          </button>
        ))}
      </div>
    </div>
  );
}
