"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ReactLenis, useLenis } from "lenis/react";
import "lenis/dist/lenis.css";

const LENIS_OPTIONS = {
  lerp: 0.16,
  smoothWheel: true,
  wheelMultiplier: 1.05,
  allowNestedScroll: true,
  stopInertiaOnNavigate: true,
  anchors: true,
};

function LenisRouteSync({ pathname }: { pathname: string }) {
  const lenis = useLenis();

  useEffect(() => {
    if (!lenis) return;
    const rafId = requestAnimationFrame(() => {
      lenis.resize();
    });
    return () => cancelAnimationFrame(rafId);
  }, [lenis, pathname]);

  return null;
}

export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const isPortal =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/member") ||
    pathname.startsWith("/connect-ai") ||
    pathname.startsWith("/feedback");

  if (isPortal || prefersReducedMotion) {
    return <>{children}</>;
  }

  return (
    <ReactLenis root options={LENIS_OPTIONS}>
      <LenisRouteSync pathname={pathname} />
      {children}
    </ReactLenis>
  );
}
