"use client";
/** Small motion helpers: sections that slide in when scrolled into view, and a floating Start button after the hero. */
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Play } from "lucide-react";

export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setIn] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setIn(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`reveal${inView ? " in" : ""}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

export function FloatCta({ after = 520 }: { after?: number }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > after);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [after]);
  return (
    <div className={`floatcta${show ? "" : " hide"}`} aria-hidden={!show}>
      <Link href="/play" className="btn big" tabIndex={show ? 0 : -1}><Play size={18} aria-hidden /> Hack an agent</Link>
    </div>
  );
}
