import { Html } from "@react-three/drei";
import { type ThreeEvent, useFrame } from "@react-three/fiber";
import { type Ref, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Agent, AgentId } from "@/sim/types";
import { PixelIcon } from "../PixelIcon";
import { stepWalker, type Walker } from "../walk";
import {
  anchorFor,
  approach,
  jointsFor,
  type Label,
  labelScale,
  phaseRate,
  poseFor,
  restingYaw,
  TONE_COLOR,
  toWorld,
  turnTowards,
  yawFromDelta,
} from "./station3d";

// Jeden mieszkaniec w 3D: prosty "manekin" z brył (kapsuły i kule) w jednolitych kolorach, jak na filmie
// z eksperymentu Emergence AI. Stawy (ramię, łokieć, biodro, kolano) to grupy three.js, które obracamy co klatkę.
// Pozycję liczy ten sam Walker co na mapie 2D (walk.ts), a tutaj tylko zamieniamy piksele na metry.

/** Wspólne bryły dla wszystkich ludzików: geometria jest w pamięci karty graficznej tylko raz. */
const GEO = {
  // Mało segmentów + flatShading = kanciasty, "low-poly" wygląd.
  torso: new THREE.CapsuleGeometry(0.2, 0.3, 2, 7),
  pelvis: new THREE.CapsuleGeometry(0.16, 0.08, 2, 7),
  head: new THREE.IcosahedronGeometry(0.15, 1),
  hair: new THREE.SphereGeometry(0.158, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55),
  upperArm: new THREE.CapsuleGeometry(0.062, 0.2, 2, 6),
  foreArm: new THREE.CapsuleGeometry(0.055, 0.18, 2, 6),
  thigh: new THREE.CapsuleGeometry(0.085, 0.3, 2, 6),
  shin: new THREE.CapsuleGeometry(0.07, 0.32, 2, 6),
  stripe: new THREE.BoxGeometry(0.42, 0.06, 0.3),
  shadow: new THREE.CircleGeometry(0.42, 16),
  ring: new THREE.RingGeometry(0.5, 0.62, 28),
};

/** Wektor pomocniczy (jeden na moduł, żeby nie tworzyć obiektów co klatkę). */
const tmp = new THREE.Vector3();

const SHADOW_MAT = new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.28, depthWrite: false });
const SELECT_MAT = new THREE.MeshBasicMaterial({ color: "#f0b44c", side: THREE.DoubleSide });
const PLAYER_MAT = new THREE.MeshBasicMaterial({ color: "#f0b44c", transparent: true, opacity: 0.45, side: THREE.DoubleSide });

/** Materiały jednego ludzika z jego kolorów (Look). IRIS jest hologramem: półprzezroczysta i świecąca. */
function useLookMaterials(agent: Agent) {
  const { suit, trousers, skin, hair, accent } = agent.look;
  const hologram = !agent.organic;
  return useMemo(() => {
    const make = (color: string) =>
      new THREE.MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: 0.75,
        metalness: 0.05,
        ...(hologram ? { transparent: true, opacity: 0.55, emissive: new THREE.Color(color), emissiveIntensity: 0.6 } : {}),
      });
    return { suit: make(suit), trousers: make(trousers), skin: make(skin), hair: make(hair), accent: make(accent) };
  }, [suit, trousers, skin, hair, accent, hologram]);
}

interface ResidentProps {
  agent: Agent;
  label: Label;
  selected: boolean;
  /** Stan chodzenia (wspólny z mapą 2D) i pozycje innych, żeby rozmówcy patrzyli na siebie. */
  walkers: Map<AgentId, Walker>;
  running: boolean;
  tickMs: number;
  reduced: boolean;
  onSelect: (id: AgentId) => void;
}

export function Resident({ agent, label, selected, walkers, running, tickMs, reduced, onSelect }: ResidentProps) {
  const mats = useLookMaterials(agent);
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const labelRef = useRef<THREE.Group>(null);
  const labelDiv = useRef<HTMLDivElement>(null);
  const joints = {
    lShoulder: useRef<THREE.Group>(null),
    rShoulder: useRef<THREE.Group>(null),
    lElbow: useRef<THREE.Group>(null),
    rElbow: useRef<THREE.Group>(null),
    lHip: useRef<THREE.Group>(null),
    rHip: useRef<THREE.Group>(null),
    lKnee: useRef<THREE.Group>(null),
    rKnee: useRef<THREE.Group>(null),
  };
  // Stan animacji poza Reactem (zmienia się 60 razy na sekundę, nie potrzebuje renderu).
  const anim = useRef({ yaw: 0, phase: 0, y: 0, z: 0, pitch: 0, lastX: NaN, lastZ: NaN, float: Math.random() * 10 });

  // Najświeższe dane z propsów dla pętli useFrame (bez zakładania jej od nowa przy każdym ticku).
  const live = useRef({ agent, running, tickMs, reduced });
  live.current = { agent, running, tickMs, reduced };

  useFrame(({ camera }, delta) => {
    const walker = walkers.get(agent.id);
    const g = root.current;
    if (!walker || !g || !body.current) return;
    const { agent: a, running: on, tickMs: ms, reduced: still } = live.current;
    const dt = Math.min(delta, 0.1);
    const s = anim.current;

    // 1. Ruch po trasie: dokładnie ta sama funkcja co w 2D.
    if (on) stepWalker(walker, dt, ms, still);
    const moving = walker.route.length > 0;
    const p = toWorld(walker.pos);

    // 2. Kierunek: w marszu przodem do kierunku ruchu, na miejscu wg restingYaw (stół, rozmówca).
    if (!Number.isNaN(s.lastX)) {
      const dx = p.x - s.lastX;
      const dz = p.z - s.lastZ;
      let target: number | null = null;
      if (moving && Math.hypot(dx, dz) > 0.0005) target = yawFromDelta(dx, dz);
      else if (!moving) {
        const partner = a.talk ? walkers.get(a.talk.with)?.pos : undefined;
        target = restingYaw(a, walker.pos, partner);
      }
      if (target !== null) s.yaw = still ? target : turnTowards(s.yaw, target, dt, 9);
    }
    s.lastX = p.x;
    s.lastZ = p.z;

    // 3. Poza: kąty stawów płynnie doganiają cel (bez przeskoków przy zmianie pozy).
    const pose = poseFor(a, moving);
    s.phase += phaseRate(pose, walker.speed) * dt;
    const want = jointsFor(pose, s.phase, still);
    const anchor = anchorFor(pose);
    const k = still ? 1000 : 12;
    for (const key of Object.keys(joints) as (keyof typeof joints)[]) {
      const j = joints[key].current;
      if (j) j.rotation.x = approach(j.rotation.x, want[key], dt, k);
    }
    s.y = approach(s.y, anchor.y + want.bob, dt, still ? 1000 : 10);
    s.z = approach(s.z, anchor.z, dt, still ? 1000 : 10);
    s.pitch = approach(s.pitch, anchor.pitch, dt, still ? 1000 : 8);

    // Hologram IRIS lekko unosi się nad podłogą.
    const hover = a.organic ? 0 : 0.12 + (still ? 0 : Math.sin((s.float += dt * 2)) * 0.05);

    g.position.set(p.x, 0, p.z);
    g.rotation.y = s.yaw;
    body.current.position.set(0, s.y + hover, s.z);
    body.current.rotation.x = s.pitch;
    const lr = labelRef.current;
    if (lr) {
      lr.position.set(0, anchor.labelY + hover, anchor.labelZ);
      // Etykieta maleje z odległością, ale w granicach: z daleka nadal czytelna, z bliska nie zasłania sceny.
      lr.getWorldPosition(tmp);
      labelDiv.current?.style.setProperty("--s", labelScale(camera.position.distanceTo(tmp)).toFixed(3));
    }
  });

  const select = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    // Przeciągnięcie myszą (obrót kamery) to nie klik.
    if (event.delta > 6) return;
    onSelect(agent.id);
  };
  const hover = (on: boolean) => () => {
    document.body.style.cursor = on ? "pointer" : "";
  };

  return (
    <group ref={root} name={`resident-${agent.id}`}>
      {/* Cień "plama" zamiast prawdziwych cieni: prawie darmowy, a postać nie wisi w powietrzu. */}
      <mesh geometry={GEO.shadow} material={SHADOW_MAT} rotation-x={-Math.PI / 2} position-y={0.012} />
      {selected && <mesh geometry={GEO.ring} material={SELECT_MAT} rotation-x={-Math.PI / 2} position-y={0.02} />}
      {!selected && label.isPlayer && <mesh geometry={GEO.ring} material={PLAYER_MAT} rotation-x={-Math.PI / 2} position-y={0.02} scale={0.8} />}

      <group ref={body} onClick={select} onPointerOver={hover(true)} onPointerOut={hover(false)}>
        {/* Tułów, miednica, pasek w kolorze akcentu */}
        <mesh geometry={GEO.torso} material={mats.suit} position-y={1.27} />
        <mesh geometry={GEO.stripe} material={mats.accent} position-y={1.33} />
        <mesh geometry={GEO.pelvis} material={mats.trousers} position-y={0.98} />
        {/* Głowa i włosy */}
        <mesh geometry={GEO.head} material={mats.skin} position-y={1.68} />
        <mesh geometry={GEO.hair} material={mats.hair} position={[0, 1.7, -0.015]} rotation-x={-0.25} />

        {/* Ręce: ramię -> łokieć -> przedramię. Grupa = staw, obracamy grupę, a bryła wisi pod nią. */}
        {([-1, 1] as const).map((side) => (
          <group key={side} ref={side < 0 ? joints.lShoulder : joints.rShoulder} position={[side * 0.27, 1.47, 0]}>
            <mesh geometry={GEO.upperArm} material={mats.suit} position-y={-0.16} />
            <group ref={side < 0 ? joints.lElbow : joints.rElbow} position-y={-0.32}>
              <mesh geometry={GEO.foreArm} material={mats.skin} position-y={-0.14} />
            </group>
          </group>
        ))}

        {/* Nogi: biodro -> kolano -> goleń */}
        {([-1, 1] as const).map((side) => (
          <group key={side} ref={side < 0 ? joints.lHip : joints.rHip} position={[side * 0.11, 0.95, 0]}>
            <mesh geometry={GEO.thigh} material={mats.trousers} position-y={-0.24} />
            <group ref={side < 0 ? joints.lKnee : joints.rKnee} position-y={-0.48}>
              <mesh geometry={GEO.shin} material={mats.trousers} position-y={-0.23} />
            </group>
          </group>
        ))}
      </group>

      {/* Etykieta nad głową: zwykły HTML przyklejony do punktu 3D (drei Html). Dzięki temu jest ostra,
          działa czytnik ekranu, a imię jest prawdziwym przyciskiem (Tab + Enter wybiera mieszkańca). */}
      <group ref={labelRef} position-y={2.35}>
        <Html center={false} zIndexRange={[20, 10]} style={{ pointerEvents: "none" }}>
          <ResidentLabel ref={labelDiv} label={label} selected={selected} tone={TONE_COLOR[label.tone]} onSelect={() => onSelect(agent.id)} />
        </Html>
      </group>
    </group>
  );
}

function ResidentLabel({ ref, label, selected, tone, onSelect }: { ref: Ref<HTMLDivElement>; label: Label; selected: boolean; tone: string; onSelect: () => void }) {
  return (
    <div ref={ref} className="r3d-label" data-selected={selected}>
      {label.speech && (
        <p key={label.speech} className="r3d-bubble animate-pop">
          {label.speech}
        </p>
      )}
      <span className="r3d-badge" style={{ borderColor: tone }} title={label.mood}>
        <PixelIcon name={label.icon} />
      </span>
      <button type="button" className="r3d-name" onClick={onSelect} aria-pressed={selected} aria-label={`${label.name}, ${label.tag}, feeling ${label.mood}`}>
        {label.name}
        {/* Rola tylko u wybranej osoby i u gracza: przy 17 etykietach pełne podpisy zasłaniałyby scenę. */}
        {(selected || label.isPlayer) && <span className="r3d-tag">{label.tag}</span>}
      </button>
    </div>
  );
}
