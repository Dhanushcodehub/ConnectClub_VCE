"use client";

import { useEffect, useRef } from "react";

export function GridBackground() {
  const orbRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const isTouchOrReduced =
      window.matchMedia("(pointer: coarse)").matches ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isTouchOrReduced) return;

    let rafId = 0;
    let latestX = -9999;
    let latestY = -9999;

    const applyPosition = () => {
      rafId = 0;
      if (orbRef.current) {
        orbRef.current.style.transform = `translate3d(${latestX - 240}px, ${latestY - 240}px, 0)`;
        if (orbRef.current.style.opacity !== "1") {
          orbRef.current.style.opacity = "1";
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      latestX = e.clientX;
      latestY = e.clientY;
      if (!rafId) {
        rafId = requestAnimationFrame(applyPosition);
      }
    };

    const handlePointerLeave = () => {
      if (orbRef.current) {
        orbRef.current.style.opacity = "0";
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("mouseleave", handlePointerLeave, { passive: true });

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("mouseleave", handlePointerLeave);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      className="fixed inset-0 pointer-events-none z-[-1] bg-background overflow-hidden"
      style={{ contain: "strict" }}
    >
      {/* Base Grid (Static, cached GPU layer) */}
      <div className="absolute inset-0 bg-grid-pattern" />

      {/* Cursor Glow Orb — pure GPU translate3d + radial-gradient (zero filter blur / mask repaint) */}
      <div
        ref={orbRef}
        className="absolute top-0 left-0 w-[480px] h-[480px] rounded-full pointer-events-none transition-opacity duration-300"
        style={{
          opacity: 0,
          willChange: "transform",
          background:
            "radial-gradient(circle, rgba(147, 51, 234, 0.11) 0%, rgba(147, 51, 234, 0.035) 42%, transparent 70%)",
          transform: "translate3d(-9999px, -9999px, 0)",
        }}
      />

      {/* Ambient corner glows — smooth radial gradients instead of expensive 150px CSS blur filters */}
      <div
        className="absolute top-[-22%] left-[-12%] w-[55vw] h-[55vw] rounded-full pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, rgba(147, 51, 234, 0.16) 0%, rgba(147, 51, 234, 0.05) 42%, transparent 72%)",
        }}
      />
      <div
        className="absolute bottom-[-22%] right-[-12%] w-[60vw] h-[60vw] rounded-full pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, rgba(168, 85, 247, 0.10) 0%, rgba(168, 85, 247, 0.03) 45%, transparent 72%)",
        }}
      />
    </div>
  );
}
