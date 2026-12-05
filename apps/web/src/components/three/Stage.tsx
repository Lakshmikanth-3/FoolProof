"use client";
/** Canvas wrapper: WebGL check with a 2D fallback, adaptive pixel ratio, and a camera rig that eases to a named shot plus mouse parallax. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { AdaptiveDpr, ContactShadows } from "@react-three/drei";
import { Vector3 } from "three";

export interface Shot { pos: [number, number, number]; look: [number, number, number] }

function Rig({ shot, still }: { shot: Shot; still: boolean }) {
  const { camera, pointer } = useThree();
  const look = useRef(new Vector3(...shot.look));
  const goal = new Vector3();
  useFrame((_, dt) => {
    const k = still ? 1 : 1 - Math.pow(0.02, dt);
    goal.set(shot.pos[0] + (still ? 0 : pointer.x * 0.6), shot.pos[1] + (still ? 0 : pointer.y * 0.3), shot.pos[2]);
    camera.position.lerp(goal, k);
    look.current.lerp(new Vector3(...shot.look), k);
    camera.lookAt(look.current);
  });
  return null;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function Stage({ shot, children, label, fallback, height = 520 }: { shot: Shot; children: ReactNode; label: string; fallback: ReactNode; height?: number | string }) {
  const [gl, setGl] = useState<boolean | null>(null);
  const [still, setStill] = useState(false);
  useEffect(() => {
    setGl(hasWebGL());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setStill(mq.matches);
  }, []);
  if (gl === false) return <div className="stage stage-fallback" role="img" aria-label={label}>{fallback}</div>;
  return (
    <div className="stage" style={{ height }} role="img" aria-label={label}>
      {gl && (
        <Canvas shadows dpr={[1, 1.75]} camera={{ position: shot.pos, fov: 42 }} frameloop={still ? "demand" : "always"}>
          <AdaptiveDpr pixelated />
          <Rig shot={shot} still={still} />
          {children}
          <ContactShadows position={[0, 0.02, 0]} opacity={0.45} scale={22} blur={2.2} far={6} />
        </Canvas>
      )}
    </div>
  );
}
