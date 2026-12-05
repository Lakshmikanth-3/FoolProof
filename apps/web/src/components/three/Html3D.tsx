"use client";
/**
 * A DOM label pinned to a point in a 3D scene, a small replacement for drei's <Html>.
 * drei unmounts its own React root synchronously while React is still rendering, which React 19 reports as a race;
 * this one unmounts on the next tick. Labels are placed with the same projection maths as drei (non-transform mode),
 * and "transform" labels get the matching world-size scale, facing the camera.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera, Vector3, type Group } from "three";

export function Html3D({ position = [0, 0, 0], distanceFactor = 10, transform = false, zIndexRange = [10, 0], children }: {
  position?: [number, number, number]; center?: boolean; distanceFactor?: number; transform?: boolean; zIndexRange?: [number, number]; children: ReactNode;
}) {
  const { gl, camera, size } = useThree();
  const group = useRef<Group>(null);
  const el = useRef<HTMLDivElement | null>(null);
  const root = useRef<Root | null>(null);
  const v = useRef(new Vector3());
  const elRef = () => el.current;

  useEffect(() => {
    // a new element per mount: React runs effects twice in development, and the old root is only unmounted a tick later
    const div = document.createElement("div");
    div.style.cssText = "position:absolute;top:0;left:0;pointer-events:none;will-change:transform;transform-origin:0 0;";
    (gl.domElement.parentNode as HTMLElement | null)?.appendChild(div);
    const r = createRoot(div);
    el.current = div;
    root.current = r;
    r.render(<div style={{ transform: "translate(-50%,-50%)" }}>{latest.current}</div>);
    return () => {
      if (root.current === r) { root.current = null; el.current = null; }
      setTimeout(() => { r.unmount(); div.remove(); }, 0);
    };
  }, [gl]);

  const latest = useRef<ReactNode>(children);
  latest.current = children;
  useLayoutEffect(() => {
    root.current?.render(<div style={{ transform: "translate(-50%,-50%)" }}>{children}</div>);
  });

  useFrame(() => {
    const g = group.current;
    const el = elRef();
    if (!g || !el) return;
    const p = g.getWorldPosition(v.current);
    const dist = camera.position.distanceTo(p);
    const ahead = p.clone().sub(camera.position).dot(camera.getWorldDirection(new Vector3())) > 0;
    p.project(camera);
    const x = (p.x * 0.5 + 0.5) * size.width;
    const y = (-p.y * 0.5 + 0.5) * size.height;
    const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 0;
    const objectScale = fov ? 1 / (2 * Math.tan(fov / 2) * dist) : 1;
    const scale = transform ? (distanceFactor / 400) * size.height * objectScale : objectScale * distanceFactor;
    el.style.display = ahead ? "block" : "none";
    el.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`;
    const [hi, lo] = zIndexRange;
    el.style.zIndex = String(Math.round(hi - ((hi - lo) * Math.min(dist, 50)) / 50));
  });

  return <group ref={group} position={position} />;
}
