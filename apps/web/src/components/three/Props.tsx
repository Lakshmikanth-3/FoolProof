"use client";
/** Studio props shared by the scenes: LED wall (instanced), floor rings, tripod cameras, boxing ring, treasure vault, spotlights. */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { Color, Object3D, type Group, type InstancedMesh } from "three";

const LED = ["#e7a4dc", "#d7c58f", "#9fd8e6", "#c8a9f0", "#f2c0e4", "#b7e3d2", "#a7b6f5"].map((c) => new Color(c));

export function LedWall({ radius = 9, cols = 26, rows = 8, arc = 1.6, y = 1.2 }) {
  const ref = useRef<InstancedMesh>(null);
  const count = cols * rows;
  const dummy = useMemo(() => new Object3D(), []);
  const placed = useRef(false);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    if (!placed.current) {
      let i = 0;
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        const a = -arc / 2 + (arc * c) / (cols - 1);
        dummy.position.set(Math.sin(a) * radius, y + r * 0.62, -Math.cos(a) * radius);
        dummy.rotation.set(0, -a, 0);
        dummy.updateMatrix();
        m.setMatrixAt(i++, dummy.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
      placed.current = true;
    }
    // slow colour shimmer, a few tiles at a time
    const t = Math.floor(clock.elapsedTime * 4);
    for (let k = 0; k < 6; k++) m.setColorAt((t * 7 + k * 37) % count, LED[(t + k) % LED.length]);
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} onUpdate={(m) => { for (let i = 0; i < count; i++) m.setColorAt(i, LED[(i * 5) % LED.length]); }}>
      <boxGeometry args={[0.5, 0.55, 0.06]} />
      <meshStandardMaterial roughness={0.5} emissiveIntensity={0.15} emissive="#ffffff" />
    </instancedMesh>
  );
}

export function Floor() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[14, 64]} /><meshStandardMaterial color="#2a2296" roughness={0.8} /></mesh>
      {[[4.2, "#FFE28C"], [6.2, "#FF86D5"], [8.4, "#92EAF3"]].map(([r, c]) => (
        <mesh key={r as number} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}><ringGeometry args={[r as number, (r as number) + 0.07, 96]} /><meshBasicMaterial color={c as string} toneMapped={false} /></mesh>
      ))}
    </group>
  );
}

export function TripodCamera({ position, look = [0, 1, 0], color = "#2dc3d6" }: { position: [number, number, number]; look?: [number, number, number]; color?: string }) {
  const ry = Math.atan2(look[0] - position[0], look[2] - position[2]);
  return (
    <group position={position} rotation={[0, ry, 0]}>
      {[0, 2.1, 4.2].map((a) => (
        <mesh key={a} position={[Math.sin(a) * 0.3, 0.75, Math.cos(a) * 0.3]} rotation={[Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35]}><cylinderGeometry args={[0.03, 0.03, 1.6, 6]} /><meshStandardMaterial color="#9aa0b4" metalness={0.6} roughness={0.3} /></mesh>
      ))}
      <RoundedBox args={[0.45, 0.4, 0.9]} radius={0.06} position={[0, 1.7, 0]} castShadow><meshStandardMaterial color={color} roughness={0.35} /></RoundedBox>
      <mesh position={[0, 1.7, 0.55]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.15, 0.17, 0.25, 20]} /><meshStandardMaterial color="#111" /></mesh>
      <mesh position={[0, 1.95, -0.1]}><boxGeometry args={[0.3, 0.06, 0.3]} /><meshStandardMaterial color="#222" /></mesh>
    </group>
  );
}

export function BoxingRing({ position = [0, 0, 0] as [number, number, number], size = 4.4 }) {
  const h = size / 2;
  const posts: [number, number, string][] = [[-h, -h, "#92EAF3"], [h, -h, "#FF86D5"], [-h, h, "#92EAF3"], [h, h, "#FF86D5"]];
  return (
    <group position={position}>
      <RoundedBox args={[size + 0.6, 0.6, size + 0.6]} radius={0.08} position={[0, 0.3, 0]} receiveShadow castShadow><meshStandardMaterial color="#e6e3f2" /></RoundedBox>
      <mesh position={[0, 0.61, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[size, size]} /><meshStandardMaterial color="#6f4ff0" roughness={0.9} /></mesh>
      {posts.map(([x, z, c]) => (
        <mesh key={`${x}${z}`} position={[x, 1.35, z]} castShadow><cylinderGeometry args={[0.12, 0.12, 1.5, 16]} /><meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.25} /></mesh>
      ))}
      {[0.95, 1.3, 1.65].map((y) => (
        <group key={y}>
          {[[0, -h, 0], [0, h, 0], [-h, 0, Math.PI / 2], [h, 0, Math.PI / 2]].map(([x, z, r]) => (
            <mesh key={`${x}${z}`} position={[x, y, z]} rotation={[0, r, Math.PI / 2]}><cylinderGeometry args={[0.025, 0.025, size, 6]} /><meshStandardMaterial color="#f3f2fb" /></mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Golden chest on a white pedestal. `open` lifts the lid; only pass true after a real, confirmed claim. */
export function Vault({ position = [0, 0, 0] as [number, number, number], open = false }) {
  const lid = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!lid.current) return;
    const target = open ? -1.1 : 0;
    lid.current.rotation.x += (target - lid.current.rotation.x) * 0.08;
    lid.current.position.y = 1.62 + (open ? 0 : Math.sin(clock.elapsedTime * 2) * 0.005);
  });
  return (
    <group position={position}>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow><cylinderGeometry args={[0.85, 1, 1, 40]} /><meshStandardMaterial color="#e8e6f2" roughness={0.4} /></mesh>
      <mesh position={[0, 1.0, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.86, 0.92, 48]} /><meshBasicMaterial color="#FFE28C" toneMapped={false} /></mesh>
      <RoundedBox args={[1.1, 0.55, 0.75]} radius={0.06} position={[0, 1.3, 0]} castShadow><meshStandardMaterial color="#e7a93a" metalness={0.2} roughness={0.4} emissive="#8a5a10" emissiveIntensity={0.2} /></RoundedBox>
      <group ref={lid} position={[0, 1.62, -0.37]}>
        <RoundedBox args={[1.12, 0.22, 0.77]} radius={0.06} position={[0, 0, 0.37]} castShadow><meshStandardMaterial color="#f3bd4f" metalness={0.2} roughness={0.35} emissive="#8a5a10" emissiveIntensity={0.2} /></RoundedBox>
      </group>
      <mesh position={[0, 1.36, 0.39]}><boxGeometry args={[0.16, 0.2, 0.04]} /><meshStandardMaterial color="#FFE28C" metalness={0.9} roughness={0.2} /></mesh>
    </group>
  );
}

export function StudioLights() {
  const a = useRef<Group>(null);
  useFrame(({ clock }) => { if (a.current) a.current.rotation.y = Math.sin(clock.elapsedTime * 0.3) * 0.4; });
  return (
    <>
      <color attach="background" args={["#4b33d6"]} />
      <fog attach="fog" args={["#4b33d6", 14, 30]} />
      <hemisphereLight args={["#c9c2ff", "#2a1f7a", 1.1]} />
      <directionalLight position={[4, 9, 6]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} />
      <group ref={a}>
        <spotLight position={[-6, 8, 2]} angle={0.35} penumbra={0.7} intensity={40} color="#FF86D5" />
        <spotLight position={[6, 8, 2]} angle={0.35} penumbra={0.7} intensity={40} color="#92EAF3" />
      </group>
    </>
  );
}
