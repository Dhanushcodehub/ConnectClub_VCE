"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Calendar, Home, RotateCcw } from "lucide-react";

/**
 * Gallery route error boundary (Next.js 16 `unstable_retry` + `reset`).
 */
export default function GalleryError({
  error,
  reset,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  reset?: () => void;
  unstable_retry?: () => void;
}) {
  useEffect(() => {
    console.error("[GalleryErrorBoundary]", {
      digest: error?.digest,
      name: error?.name,
    });
  }, [error]);

  const handleRetry = () => {
    if (typeof unstable_retry === "function") {
      unstable_retry();
    } else if (typeof reset === "function") {
      reset();
    }
  };

  return (
    <div className="min-h-screen w-full pt-32 pb-24 flex flex-col items-center justify-center px-6 text-center relative overflow-hidden">
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[420px] h-[420px] bg-primary/10 rounded-full blur-[128px] pointer-events-none" />

      <div className="relative z-10 max-w-lg w-full rounded-3xl bg-[#0C0C12]/90 border border-white/10 backdrop-blur-xl p-8 sm:p-10 shadow-2xl">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/10 border border-red-500/25 flex items-center justify-center mb-6">
          <AlertTriangle className="w-7 h-7 text-red-400" />
        </div>

        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-primary mb-2">
          Connect Moments
        </p>

        <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight mb-3">
          Unable to load gallery
        </h1>

        <p className="text-sm text-white/55 leading-relaxed mb-6">
          We ran into a temporary issue loading Connect Club moments. Please retry
          in a moment or explore our events while we recover.
        </p>

        {error?.digest && (
          <p className="text-[11px] font-mono text-white/35 mb-6">
            Reference: {error.digest}
          </p>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleRetry}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-3 bg-primary hover:bg-primary/90 text-white font-bold rounded-2xl text-sm transition-all cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Try Again
          </button>
          <Link
            href="/events"
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 bg-white/[0.06] hover:bg-white/10 border border-white/10 text-white font-semibold rounded-2xl text-sm transition-all"
          >
            <Calendar className="w-4 h-4" />
            Explore Events
          </Link>
          <Link
            href="/"
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 bg-white/[0.04] hover:bg-white/10 border border-white/10 text-white/80 font-semibold rounded-2xl text-sm transition-all"
          >
            <Home className="w-4 h-4" />
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
