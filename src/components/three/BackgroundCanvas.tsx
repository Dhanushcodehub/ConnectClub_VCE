"use client";

import { useRef, useMemo, useState, useEffect } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useReducedMotion } from "framer-motion";
import * as THREE from "three";

// ─── Infinite Moving 3D Grid ────────────────────────────────────────────────
function InfiniteGrid({ reducedMotion }: { reducedMotion: boolean }) {
  const gridRef = useRef<THREE.GridHelper>(null!);

  useFrame((_, delta) => {
    if (reducedMotion || !gridRef.current) return;
    // Clamp delta so tab-switch/scroll resume never causes a huge jump
    const dt = Math.min(delta, 0.05);
    gridRef.current.position.z += dt * 4;

    if (gridRef.current.position.z > 2) {
      gridRef.current.position.z = 0;
    }
  });

  return (
    <gridHelper
      ref={gridRef}
      args={[200, 90, "#0066FF", "#002266"]}
      position={[0, -6, 0]}
    />
  );
}

// Deterministic pseudo-random helper so CyberDots geometry stays pure for React Compiler
function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

// ─── Cyber Dust / Starfield Dots ─────────────────────────────────────────────
function CyberDots({ count, reducedMotion }: { count: number; reducedMotion: boolean }) {
  const pointsRef = useRef<THREE.Points>(null!);

  const geo = useMemo(() => {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (seededUnit(i * 3 + 1) - 0.5) * 100;
      positions[i * 3 + 1] = (seededUnit(i * 3 + 2) - 0.5) * 50;
      positions[i * 3 + 2] = (seededUnit(i * 3 + 3) - 0.5) * 100;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return g;
  }, [count]);

  useFrame((_, delta) => {
    if (reducedMotion || !pointsRef.current) return;
    const dt = Math.min(delta, 0.05);
    pointsRef.current.rotation.y += dt * 0.02;
    pointsRef.current.position.z += dt * 2;

    if (pointsRef.current.position.z > 50) {
      pointsRef.current.position.z = -50;
    }
  });

  return (
    <points ref={pointsRef} geometry={geo}>
      <pointsMaterial color="#00AAFF" size={0.12} sizeAttenuation transparent opacity={0.6} />
    </points>
  );
}

// ─── Scene ────────────────────────────────────────────────────────────────────
function BGScene({ dotCount, reducedMotion }: { dotCount: number; reducedMotion: boolean }) {
  return (
    <>
      <fog attach="fog" args={["#000000", 10, 50]} />
      <InfiniteGrid reducedMotion={reducedMotion} />
      <CyberDots count={dotCount} reducedMotion={reducedMotion} />
    </>
  );
}

// ─── Exported canvas (auto-pauses when scrolled off-screen or tab hidden) ──────
export function BackgroundCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [isMobile, setIsMobile] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [isTabActive, setIsTabActive] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { rootMargin: "120px 0px" }
    );
    observer.observe(el);

    const onVisibilityChange = () => setIsTabActive(!document.hidden);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const shouldRun = !shouldReduceMotion && isVisible && isTabActive;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 -z-[1] pointer-events-none"
      aria-hidden="true"
    >
      <Canvas
        camera={{ position: [0, 0, 10], fov: 60 }}
        gl={{ antialias: !isMobile, alpha: true, powerPreference: "high-performance" }}
        dpr={isMobile ? 1 : [1, 1.25]}
        frameloop={shouldRun ? "always" : "never"}
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      >
        <ambientLight intensity={0.5} />
        <BGScene dotCount={isMobile ? 350 : 900} reducedMotion={shouldReduceMotion} />
      </Canvas>
    </div>
  );
}
