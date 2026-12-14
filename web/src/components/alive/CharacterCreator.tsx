"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/cn";
import {
  ACCENT_COLORS,
  canAddTrait,
  type CharacterProfile,
  DEFAULT_PROFILE,
  HAIR_COLORS,
  HAIR_STYLE_LABEL,
  HAIR_STYLES,
  JOB_IDS,
  JOBS,
  lookFromProfile,
  MAX_TRAITS,
  NAME_MAX,
  profileSchema,
  randomProfile,
  SKIN_TONES,
  SUIT_COLORS,
  TRAIT_IDS,
  TRAITS,
} from "@/sim/character";
import { createRng } from "@/sim/random";
import { getRoom } from "@/sim/station";
import type { Pronouns, Rng } from "@/sim/types";
import { Person } from "./Person";
import { PixelIcon } from "./PixelIcon";

interface CharacterCreatorProps {
  onCreate: (profile: CharacterProfile) => void;
  initial?: CharacterProfile;
  /** Generator dla przycisku "Random" (w testach i Storybooku stały, w grze z ziarnem z zegara). */
  rng?: Rng;
}

const PRONOUNS: { id: Pronouns; label: string }[] = [
  { id: "she", label: "She / her" },
  { id: "he", label: "He / him" },
  { id: "they", label: "They / them" },
];

/**
 * Kreator postaci: lewa kolumna to podgląd na żywo (ten sam ludzik, co na mapie), prawa to formularz.
 * Komponent trzyma tylko szkic profilu; reguły (limit cech, konflikty, walidacja imienia) są w sim/character.
 */
export function CharacterCreator({ onCreate, initial = DEFAULT_PROFILE, rng }: CharacterCreatorProps) {
  const [profile, setProfile] = useState<CharacterProfile>(initial);
  const [error, setError] = useState<string | null>(null);
  const random = useRef<Rng | null>(rng ?? null);

  const look = lookFromProfile(profile.look);
  const job = JOBS[profile.job];
  const update = (patch: Partial<CharacterProfile>) => {
    setProfile((current) => ({ ...current, ...patch }));
    setError(null);
  };
  const setLook = (patch: Partial<CharacterProfile["look"]>) => update({ look: { ...profile.look, ...patch } });

  function toggleTrait(trait: CharacterProfile["traits"][number]) {
    const has = profile.traits.includes(trait);
    if (has) update({ traits: profile.traits.filter((t) => t !== trait) });
    else if (canAddTrait(profile.traits, trait)) update({ traits: [...profile.traits, trait] });
  }

  function randomize() {
    // Generator tworzymy dopiero przy kliknięciu (a nie przy renderze), żeby serwer i przeglądarka renderowały to samo.
    random.current ??= createRng(Date.now());
    setProfile(randomProfile(random.current));
    setError(null);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = profileSchema.safeParse(profile);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your character.");
      return;
    }
    onCreate(parsed.data);
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-3 sm:p-6">
      <form onSubmit={submit} aria-label="Create your character" className="hud-panel animate-rise w-full max-w-5xl overflow-hidden" noValidate>
        <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-4 py-3">
          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-base leading-none text-star">New resident</h1>
            <p className="hud-label">Station Alive · Kepler Town</p>
          </div>
          <p className="text-sm text-dim">Create your character. Then live, work and make friends on the station.</p>
        </header>

        <div className="grid gap-0 md:grid-cols-[280px_minmax(0,1fr)]">
          {/* Podgląd: postać na "lądowisku", imię, zawód. Zmienia się na żywo przy każdym kliknięciu. */}
          <section aria-label="Preview" className="flex flex-col items-center gap-4 border-b border-line bg-void/40 p-6 md:border-r md:border-b-0">
            <div className="flex h-56 w-full items-end justify-center rounded-hud border border-line bg-raised/60 pb-4">
              <div className="flex flex-col items-center">
                <Person look={look} size={176} />
                <span aria-hidden="true" className="-mt-2 h-2 w-24 bg-line-strong" />
              </div>
            </div>
            <div className="w-full text-center">
              <p data-testid="preview-name" className="truncate font-display text-base leading-none text-star">
                {profile.name.trim() || "Your name"}
              </p>
              <p className="mt-2 font-mono text-xs uppercase tracking-wide text-dim">
                {job.title} · {getRoom(job.room).name}
              </p>
            </div>
            <button
              type="button"
              onClick={randomize}
              className="press inline-flex h-8 items-center justify-center gap-2 rounded-hud border border-line bg-hull px-3 font-mono text-xs text-star hover:border-line-strong hover:bg-raised"
            >
              <PixelIcon name="dice" className="text-accent" />
              Random character
            </button>
          </section>

          <div className="flex flex-col gap-6 p-4 sm:p-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <label className="flex flex-col gap-2">
                <span className="hud-label">Name</span>
                <input
                  value={profile.name}
                  onChange={(e) => update({ name: e.target.value })}
                  maxLength={NAME_MAX}
                  autoComplete="off"
                  placeholder="e.g. Sasza"
                  className="h-9 rounded-hud border border-line bg-void px-3 text-sm text-star placeholder:text-dim focus:border-accent"
                />
              </label>
              <Segmented label="Pronouns" options={PRONOUNS} value={profile.pronouns} onChange={(pronouns) => update({ pronouns })} />
            </div>

            <fieldset className="flex flex-col gap-3">
              <legend className="hud-label mb-3">Look</legend>
              <Swatches label="Skin" colors={SKIN_TONES} value={profile.look.skin} onChange={(skin) => setLook({ skin })} />
              <Swatches label="Hair" colors={HAIR_COLORS} value={profile.look.hair} onChange={(hair) => setLook({ hair })} />
              <Swatches label="Suit" colors={SUIT_COLORS} value={profile.look.suit} onChange={(suit) => setLook({ suit })} />
              <Swatches label="Trim" colors={ACCENT_COLORS} value={profile.look.accent} onChange={(accent) => setLook({ accent })} />
              <div role="radiogroup" aria-label="Hair style" className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-3">
                <span className="hud-label">Style</span>
                <div className="flex flex-wrap gap-1.5">
                  {HAIR_STYLES.map((style) => (
                    <button
                      key={style}
                      type="button"
                      role="radio"
                      aria-checked={profile.look.feature === style}
                      onClick={() => setLook({ feature: style as CharacterProfile["look"]["feature"] })}
                      className={cn(
                        "press h-7 rounded-hud border px-2 font-mono text-xs",
                        profile.look.feature === style ? "border-accent bg-accent/15 text-accent" : "border-line text-dim hover:border-line-strong hover:text-star",
                      )}
                    >
                      {HAIR_STYLE_LABEL[style]}
                    </button>
                  ))}
                </div>
              </div>
            </fieldset>

            <fieldset>
              <legend className="hud-label mb-3">
                Traits · {profile.traits.length}/{MAX_TRAITS}
              </legend>
              <div className="grid gap-1.5 sm:grid-cols-3">
                {TRAIT_IDS.map((trait) => {
                  const on = profile.traits.includes(trait);
                  const blocked = !on && !canAddTrait(profile.traits, trait);
                  return (
                    <button
                      key={trait}
                      type="button"
                      aria-pressed={on}
                      disabled={blocked}
                      onClick={() => toggleTrait(trait)}
                      title={TRAITS[trait].description}
                      className={cn(
                        "press flex flex-col items-start gap-1 rounded-hud border px-2.5 py-2 text-left disabled:cursor-not-allowed disabled:opacity-40",
                        on ? "border-accent bg-accent/10" : "border-line hover:border-line-strong",
                      )}
                    >
                      <span className={cn("text-sm font-medium", on ? "text-accent" : "text-star")}>{TRAITS[trait].label}</span>
                      <span className="text-xs leading-snug text-dim">{TRAITS[trait].description}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset>
              <legend className="hud-label mb-3">Job</legend>
              <div role="radiogroup" aria-label="Job" className="grid gap-1.5 sm:grid-cols-4">
                {JOB_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={profile.job === id}
                    onClick={() => update({ job: id })}
                    className={cn(
                      "press flex flex-col items-start gap-1 rounded-hud border px-2.5 py-2 text-left",
                      profile.job === id ? "border-accent bg-accent/10" : "border-line hover:border-line-strong",
                    )}
                  >
                    <span className={cn("text-sm font-medium", profile.job === id ? "text-accent" : "text-star")}>{JOBS[id].title}</span>
                    <span className="font-mono text-[11px] uppercase tracking-wide text-dim">{getRoom(JOBS[id].room).name}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-dim">{job.description}</p>
            </fieldset>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
              {error && (
                <p role="alert" className="mr-auto flex items-center gap-2 font-mono text-xs text-alert">
                  <span aria-hidden="true" className="led" />
                  {error}
                </p>
              )}
              <button
                type="submit"
                className="press inline-flex h-9 items-center justify-center gap-2 rounded-hud bg-accent px-4 text-sm font-semibold text-void hover:bg-accent-strong"
              >
                <PixelIcon name="play" />
                Move in
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="hud-label">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex h-9 overflow-hidden rounded-hud border border-line">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={value === option.id}
            onClick={() => onChange(option.id)}
            className={cn(
              "press flex-1 border-l border-line px-2 font-mono text-xs first:border-l-0",
              value === option.id ? "bg-raised text-accent" : "text-dim hover:bg-raised/60 hover:text-star",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Rząd kolorowych kwadracików (radio). Zaznaczony ma bursztynową ramkę: kolor jest wartością, ramka stanem. */
function Swatches({ label, colors, value, onChange }: { label: string; colors: readonly string[]; value: string; onChange: (c: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-3">
      <span className="hud-label">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {colors.map((color, i) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={value === color}
            aria-label={`${label} ${i + 1}`}
            onClick={() => onChange(color)}
            className={cn("press h-7 w-7 rounded-hud border-2", value === color ? "border-accent" : "border-transparent hover:border-line-strong")}
          >
            <span className="block h-full w-full rounded-[1px] border border-black/30" style={{ background: color }} />
          </button>
        ))}
      </div>
    </div>
  );
}
