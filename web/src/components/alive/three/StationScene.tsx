"use client";

import { Html, OrbitControls, Stars } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { type ComponentRef, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { isActive } from "@/sim/events";
import { ROOMS } from "@/sim/station";
import type { AgentId, World } from "@/sim/types";
import { syncWalker, type Walker } from "../walk";
import { buildLabels, buildPrims } from "./builds";
import { FLOOR_COLOR, type Prim, type Shape, stationPrims } from "./furniture";
import { Resident } from "./Resident";
import { approach, labelFor, roomBox, toWorld, WORLD_D, WORLD_W } from "./station3d";

// Scena 3D stacji (React Three Fiber). Graf sceny:
//   Canvas
//   ├─ światła + kosmos (gwiazdy, planeta z pierścieniem)
//   ├─ pokład stacji: płyta + podłogi pokoi (klikalne) + tabliczki z nazwami
//   ├─ meble i ściany: kilka InstancedMesh (jedna siatka na kształt, setki kopii)
//   ├─ budowy i pomniki: <Builds> (moduły na działkach przy pokładzie, obiekty w pokojach)
//   ├─ mieszkańcy: <Resident> z ruchem z walk.ts
//   └─ kamera: OrbitControls (+ opcjonalne śledzenie wybranej osoby)
// Symulacja (sim/) nic nie wie o 3D: dostajemy zwykły obiekt World.

export interface StationSceneProps {
  world: World;
  selectedId: AgentId | null;
  onSelect: (id: AgentId) => void;
  running?: boolean;
  tickMs?: number;
  /** Kamera jedzie za wybranym mieszkańcem. */
  follow?: boolean;
  /** "Ogranicz ruch": bez machania kończynami, bez dryfu kamery i gwiazd. */
  reduced?: boolean;
  /** Zmiana tej liczby ustawia kamerę z powrotem w widok startowy. */
  resetKey?: number;
  /** WebGL padł w trakcie (np. utrata kontekstu karty): rodzic pokazuje komunikat. */
  onFail?: (reason: string) => void;
}

// Kamera startowa obejmuje też pas działek na nowe moduły przed pokładem (od strony gracza).
const START_CAMERA = new THREE.Vector3(0, 36, 44);
const START_TARGET = new THREE.Vector3(0, 0, 6.5);

export default function StationScene(props: StationSceneProps) {
  const { onFail } = props;
  return (
    <Canvas
      // Ograniczona gęstość pikseli: na ekranach retina 1,5x zamiast 2-3x (dużo mniej pracy dla karty, różnica ledwo widoczna).
      dpr={[1, 1.5]}
      // flat = bez mapowania tonów: kolory zostają płaskie i nasycone, jak w stylu z filmu.
      flat
      camera={{ position: START_CAMERA.toArray(), fov: 40, near: 0.5, far: 800 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        canvas.addEventListener("webglcontextlost", (event) => {
          // R3F sam "gubi" kontekst, sprzątając po sobie: canvas jest już wtedy odpięty od strony.
          // Prawdziwa awaria to utrata kontekstu, gdy canvas nadal jest na ekranie.
          if (!canvas.isConnected) return;
          event.preventDefault();
          onFail?.("The graphics context was lost.");
        });
      }}
      aria-label="Kepler Town in 3D"
    >
      <SceneContent {...props} />
    </Canvas>
  );
}

function SceneContent({ world, selectedId, onSelect, running = true, tickMs = 4000, follow = false, reduced = false, resetKey = 0 }: StationSceneProps) {
  // Stan chodzenia trzymamy w Map (poza Reactem).
  const walkers = useRef(new Map<AgentId, Walker>());
  useLayoutEffect(() => {
    for (const agent of world.agents) walkers.current.set(agent.id, syncWalker(walkers.current.get(agent.id), agent));
  }, [world]);
  // Pierwszy render: od razu stawiamy wszystkich na miejscach (useLayoutEffect jest po renderze).
  if (walkers.current.size === 0) for (const agent of world.agents) walkers.current.set(agent.id, syncWalker(undefined, agent));

  const event = isActive(world.event, world.tick) ? world.event : null;

  return (
    <>
      <color attach="background" args={["#05070d"]} />
      <Lights outage={event?.kind === "outage"} meteor={event?.kind === "meteor"} />
      <Space reduced={reduced} />
      <Deck />
      <StaticPrims />
      <Builds projects={world.projects} fallen={world.fallen} />
      {event?.kind === "birthday" && <Party />}
      {event?.kind === "meteor" && <Meteors reduced={reduced} />}

      {world.agents.map((agent) => (
        <Resident
          key={agent.id}
          agent={agent}
          label={labelFor(agent, world)}
          selected={agent.id === selectedId}
          walkers={walkers.current}
          running={running}
          tickMs={tickMs}
          reduced={reduced}
          onSelect={onSelect}
        />
      ))}

      <CameraRig walkers={walkers.current} followId={follow ? selectedId : null} reduced={reduced} resetKey={resetKey} />
    </>
  );
}

/* ---------- światło i kosmos ---------- */

function Lights({ outage, meteor }: { outage: boolean; meteor: boolean }) {
  // Awaria prądu: przygaszone światło + czerwone lampy awaryjne. Burza meteorytów: czerwonawy odcień.
  const dim = outage ? 0.25 : 1;
  return (
    <>
      <hemisphereLight args={[meteor ? "#ffc2b8" : "#c9d6ff", "#2a2238", 1.15 * dim]} />
      <directionalLight position={[-30, 40, 20]} intensity={1.7 * dim} color="#fff1dc" />
      <directionalLight position={[25, 18, -30]} intensity={0.45 * dim} color="#7fa8ff" />
      {outage &&
        [-15, 0, 15].map((x) => (
          <pointLight key={x} position={[x, 3, 0]} intensity={30} distance={22} color="#ff4a3a" />
        ))}
    </>
  );
}

function Space({ reduced }: { reduced: boolean }) {
  const planet = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (!reduced && planet.current) planet.current.rotation.y += delta * 0.01;
  });
  return (
    <>
      <Stars radius={220} depth={80} count={2500} factor={5} saturation={0} fade speed={reduced ? 0 : 0.4} />
      {/* Planeta za stacją: niskopoligonowa kula z płaskim cieniowaniem i pierścień. Widać ją przez okna i nad ścianami. */}
      <group position={[-70, -18, -120]}>
        <mesh ref={planet}>
          <icosahedronGeometry args={[42, 3]} />
          <meshStandardMaterial color="#c2703d" flatShading roughness={1} />
        </mesh>
        <mesh rotation={[1.25, 0.2, 0.3]}>
          <ringGeometry args={[52, 66, 64]} />
          <meshBasicMaterial color="#e8c68e" transparent opacity={0.35} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <mesh position={[110, 50, -180]}>
        <icosahedronGeometry args={[7, 1]} />
        <meshBasicMaterial color="#9fb7d9" />
      </mesh>
    </>
  );
}

/* ---------- pokład i podłogi ---------- */

function Deck() {
  return (
    <group>
      {/* Płyta stacji: korytarz to po prostu odsłonięty pokład między pokojami. */}
      <mesh position={[0, -0.25, 0]}>
        <boxGeometry args={[WORLD_W + 2, 0.5, WORLD_D + 2]} />
        <meshStandardMaterial color="#454e5e" flatShading roughness={0.9} />
      </mesh>
      {/* Świecąca listwa na krawędzi pokładu (akcent interfejsu). */}
      <mesh position={[0, -0.12, 0]}>
        <boxGeometry args={[WORLD_W + 2.3, 0.08, WORLD_D + 2.3]} />
        <meshBasicMaterial color="#f0b44c" />
      </mesh>
      {ROOMS.map((room) => {
        const b = roomBox(room.id);
        return (
          <group key={room.id}>
            <mesh
              position={[b.x, 0.02, b.z]}
            >
              <boxGeometry args={[b.w, 0.04, b.d]} />
              <meshStandardMaterial
                color={FLOOR_COLOR[room.id]}
                flatShading
                roughness={0.9}
              />
            </mesh>
            {/* Tabliczka z nazwą pokoju: pikselowy font interfejsu, nad północną krawędzią pokoju. */}
            <Html position={[b.x, room.id === "plaza" ? 0.6 : 2.9, b.z - b.d / 2]} center zIndexRange={[9, 5]} style={{ pointerEvents: "none" }}>
              <p className="r3d-room">{room.name}</p>
            </Html>
          </group>
        );
      })}
    </group>
  );
}

/* ---------- meble i ściany: instancing ---------- */

/** Jedna geometria jednostkowa na kształt; rozmiar każdej kopii ustala jej macierz (skala). */
const SHAPE_GEO: Record<Shape, THREE.BufferGeometry> = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  cone: new THREE.ConeGeometry(0.5, 1, 8),
  ico: new THREE.IcosahedronGeometry(0.5, 0),
};

function StaticPrims() {
  // Dane liczymy raz: stacja się nie zmienia, zmieniają się tylko ludzie.
  const groups = useMemo(() => {
    const map = new Map<string, Prim[]>();
    for (const p of stationPrims()) {
      const key = `${p.shape}:${p.glow ? 1 : 0}`;
      map.set(key, [...(map.get(key) ?? []), p]);
    }
    return [...map.entries()];
  }, []);
  return (
    <>
      {groups.map(([key, prims]) => (
        <PrimBatch key={key} prims={prims} glow={key.endsWith(":1")} />
      ))}
    </>
  );
}

/** Wszystkie bryły jednego kształtu jako JEDEN InstancedMesh: jedno wywołanie rysowania zamiast kilkuset. */
function PrimBatch({ prims, glow }: { prims: Prim[]; glow: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const color = new THREE.Color();
    prims.forEach((p, i) => {
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, p.rotY ?? 0);
      m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.sx, p.sy, p.sz));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, color.set(p.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [prims]);
  return (
    <instancedMesh ref={ref} args={[SHAPE_GEO[prims[0].shape], undefined, prims.length]} raycast={() => null}>
      {glow ? <meshBasicMaterial toneMapped={false} /> : <meshStandardMaterial flatShading roughness={0.8} metalness={0.05} />}
    </instancedMesh>
  );
}

/* ---------- budowy i pomniki ---------- */

/** Jeden materiał na kolor (budów jest kilkadziesiąt brył, więc zwykłe siatki wystarczą, bez instancingu). */
const buildMats = new Map<string, THREE.Material>();
function buildMat(color: string, glow: boolean): THREE.Material {
  const key = `${color}:${glow}`;
  let mat = buildMats.get(key);
  if (!mat) {
    mat = glow ? new THREE.MeshBasicMaterial({ color, toneMapped: false }) : new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.8 });
    buildMats.set(key, mat);
  }
  return mat;
}

function Builds({ projects, fallen }: Pick<World, "projects" | "fallen">) {
  // Przeliczamy tylko, gdy zmieni się lista budów albo pomników (reducery zostawiają tę samą tablicę, jeśli nic się nie stało).
  const prims = useMemo(() => buildPrims({ projects, fallen }), [projects, fallen]);
  const labels = useMemo(() => buildLabels({ projects, fallen }), [projects, fallen]);
  return (
    <group>
      {prims.map((p, i) => (
        <mesh
          key={i}
          geometry={SHAPE_GEO[p.shape]}
          material={buildMat(p.color, Boolean(p.glow))}
          position={[p.x, p.y, p.z]}
          scale={[p.sx, p.sy, p.sz]}
          rotation={[0, p.rotY ?? 0, 0]}
          raycast={() => null}
        />
      ))}
      {labels.map((label) => (
        <Html key={label.key} position={[label.x, label.y, label.z]} center zIndexRange={[8, 5]} style={{ pointerEvents: "none" }}>
          <div className="r3d-build" data-kind={label.kind}>
            <span>{label.text}</span>
            {label.kind === "progress" && (
              <span className="r3d-build-bar" aria-hidden="true">
                <span style={{ width: `${label.progress ?? 0}%` }} />
              </span>
            )}
          </div>
        </Html>
      ))}
    </group>
  );
}

/* ---------- zdarzenia ---------- */

function Party() {
  // Urodziny w Nebula Lounge: kolorowe balony i ciepłe światło.
  const b = roomBox("lounge");
  const colors = ["#f0b44c", "#ef7565", "#7fcf8c", "#7fa8ff", "#ff7ad9"];
  return (
    <group position={[b.x, 0, b.z]}>
      <pointLight position={[0, 4, 0]} intensity={25} distance={14} color="#ffc96b" />
      {colors.map((c, i) => (
        <mesh key={c} position={[Math.cos(i * 1.3) * 2.2, 2.6 + (i % 2) * 0.4, Math.sin(i * 1.3) * 1.6]}>
          <icosahedronGeometry args={[0.3, 1]} />
          <meshStandardMaterial color={c} flatShading />
        </mesh>
      ))}
    </group>
  );
}

function Meteors({ reduced }: { reduced: boolean }) {
  // Burza meteorytów: kamienie przelatują ukośnie nad stacją (przy "ogranicz ruch" wiszą w miejscu).
  const group = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (reduced || !group.current) return;
    group.current.children.forEach((rock, i) => {
      rock.position.x += delta * (9 + i);
      rock.position.y -= delta * (4 + i * 0.5);
      rock.rotation.x += delta * 2;
      if (rock.position.y < -6) rock.position.set(-50 - i * 8, 30 + i * 3, -25 + i * 9);
    });
  });
  return (
    <group ref={group}>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} position={[-40 + i * 14, 18 + i * 4, -20 + i * 8]}>
          <icosahedronGeometry args={[0.7 + (i % 3) * 0.3, 0]} />
          <meshStandardMaterial color="#8a5a44" emissive="#ff5a2a" emissiveIntensity={0.6} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/* ---------- kamera ---------- */

function CameraRig({ walkers, followId, reduced, resetKey }: { walkers: Map<AgentId, Walker>; followId: AgentId | null; reduced: boolean; resetKey: number }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);

  // Przycisk "Reset view": kamera wraca do widoku startowego.
  useLayoutEffect(() => {
    const c = controls.current;
    if (!c || resetKey === 0) return;
    c.object.position.copy(START_CAMERA);
    c.target.copy(START_TARGET);
    c.update();
  }, [resetKey]);

  useFrame((_, delta) => {
    const c = controls.current;
    if (!c) return;
    // Śledzenie: cel kamery jedzie za wybraną osobą, a kamera przesuwa się o to samo (zachowuje kąt i odległość).
    const walker = followId ? walkers.get(followId) : undefined;
    if (walker) {
      const p = toWorld(walker.pos);
      const nx = reduced ? p.x : approach(c.target.x, p.x, delta, 4);
      const nz = reduced ? p.z : approach(c.target.z, p.z, delta, 4);
      c.object.position.x += nx - c.target.x;
      c.object.position.z += nz - c.target.z;
      c.target.set(nx, 1, nz);
    }
    // Nie pozwalamy "uciec" kamerą w kosmos: cel zostaje nad stacją.
    c.target.x = THREE.MathUtils.clamp(c.target.x, -WORLD_W / 2, WORLD_W / 2);
    c.target.z = THREE.MathUtils.clamp(c.target.z, -WORLD_D / 2, WORLD_D / 2);
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={START_TARGET.toArray()}
      enableDamping={!reduced}
      dampingFactor={0.08}
      minDistance={7}
      maxDistance={75}
      // Kamera nie zejdzie pod pokład i nie stanie idealnie pionowo.
      minPolarAngle={0.15}
      maxPolarAngle={1.32}
      screenSpacePanning={false}
      // Kółko przybliża tam, gdzie jest kursor (a nie zawsze do środka stacji).
      zoomToCursor
      zoomSpeed={1.4}
    />
  );
}
