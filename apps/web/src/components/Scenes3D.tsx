"use client";
/** Client-only loaders for the 3D stages: each page downloads three.js only when it shows a scene. */
import dynamic from "next/dynamic";

const wait = (what: string, h: number, bare = false) => () => <div className={`stage stage-loading${bare ? " bare" : ""}`} style={{ height: h }}>Loading the {what}…</div>;
const blank = () => <div className="stage bare" style={{ height: "100%" }} />;
export const LabHero = dynamic(() => import("./three/Views").then((m) => m.LabHeroStage), { ssr: false, loading: blank });
export const LabNetwork = dynamic(() => import("./three/Views").then((m) => m.LabNetworkStage), { ssr: false, loading: blank });
export const LabObject = dynamic(() => import("./three/Views").then((m) => m.LabObjectStage), { ssr: false, loading: blank });
