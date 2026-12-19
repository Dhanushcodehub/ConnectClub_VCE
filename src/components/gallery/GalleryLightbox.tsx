"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { GalleryPhoto } from "@/lib/types/gallery";
import { SafeGalleryImage } from "./SafeGalleryImage";

interface GalleryLightboxProps {
  photos: GalleryPhoto[];
  albumTitle: string;
  selectedIndex: number | null;
  onClose: () => void;
  onSelectIndex: (index: number) => void;
}

const emptySubscribe = () => () => {};

export function GalleryLightbox({
  photos,
  albumTitle,
  selectedIndex,
  onClose,
  onSelectIndex,
}: GalleryLightboxProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const isOpen = selectedIndex !== null && photos[selectedIndex] !== undefined;
  const activePhoto = isOpen && selectedIndex !== null ? photos[selectedIndex] : null;

  const goPrev = () => {
    if (selectedIndex === null || photos.length <= 1) return;
    onSelectIndex((selectedIndex - 1 + photos.length) % photos.length);
  };

  const goNext = () => {
    if (selectedIndex === null || photos.length <= 1) return;
    onSelectIndex((selectedIndex + 1) % photos.length);
  };

  const toggleFullscreen = async () => {
    if (typeof document === "undefined") return;
    try {
      if (!document.fullscreenElement) {
        const target = overlayRef.current || document.documentElement;
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen API can be restricted in some embedded contexts
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        onClose();
      } else if (e.key === "ArrowLeft") {
        if (selectedIndex !== null && photos.length > 1) {
          onSelectIndex((selectedIndex - 1 + photos.length) % photos.length);
        }
      } else if (e.key === "ArrowRight") {
        if (selectedIndex !== null && photos.length > 1) {
          onSelectIndex((selectedIndex + 1) % photos.length);
        }
      } else if (e.key.toLowerCase() === "f") {
        void toggleFullscreen();
      }
    };

    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [isOpen, selectedIndex, photos.length, onClose, onSelectIndex]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && activePhoto && selectedIndex !== null && (
        <motion.div
          ref={overlayRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          onClick={onClose}
          onTouchStart={(e) => {
            touchStartX.current = e.changedTouches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
            const delta = endX - touchStartX.current;
            if (Math.abs(delta) > 48) {
              if (delta > 0) goPrev();
              else goNext();
            }
            touchStartX.current = null;
          }}
          role="dialog"
          aria-modal="true"
          aria-label={`${albumTitle} photo viewer`}
          className="fixed inset-0 z-[9999] flex flex-col justify-between bg-black/95 backdrop-blur-2xl select-none"
        >
          {/* Top Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-start justify-between gap-4 px-4 sm:px-8 pt-4 sm:pt-6 pb-3 z-20 bg-gradient-to-b from-black/80 to-transparent"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary truncate">
                {albumTitle}
              </p>
              <p className="text-sm sm:text-base font-semibold text-white mt-0.5 line-clamp-2">
                {activePhoto.caption || `Photo ${selectedIndex + 1}`}
              </p>
              <span className="text-xs text-white/45 font-medium">
                {selectedIndex + 1} / {photos.length}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? "Exit full screen" : "Enter full screen"}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/80 hover:text-white border border-white/10 transition-colors cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (typeof document !== "undefined" && document.fullscreenElement) {
                    document.exitFullscreen().catch(() => {});
                  }
                  onClose();
                }}
                aria-label="Close photo viewer"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/80 hover:text-white border border-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Center Image Stage */}
          <div className="relative flex-1 flex items-center justify-center px-3 sm:px-16 py-2 min-h-0">
            {photos.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrev();
                }}
                aria-label="Previous photo"
                className="absolute left-2 sm:left-6 top-1/2 -translate-y-1/2 z-20 min-w-[44px] min-h-[44px] w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/60 hover:bg-white/15 text-white border border-white/15 flex items-center justify-center backdrop-blur-md transition-all cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <motion.div
              key={activePhoto.id}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.25 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-5xl h-full max-h-[72vh] sm:max-h-[76vh] flex items-center justify-center"
            >
              <SafeGalleryImage
                src={activePhoto.imageUrl}
                alt={activePhoto.caption || `${albumTitle} photo ${selectedIndex + 1}`}
                fill
                sizes="100vw"
                priority
                containerClassName="rounded-2xl border border-white/10 bg-black/60"
                className="object-contain"
              />
            </motion.div>

            {photos.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goNext();
                }}
                aria-label="Next photo"
                className="absolute right-2 sm:right-6 top-1/2 -translate-y-1/2 z-20 min-w-[44px] min-h-[44px] w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/60 hover:bg-white/15 text-white border border-white/15 flex items-center justify-center backdrop-blur-md transition-all cursor-pointer"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>

          {/* Bottom Thumbnail Strip */}
          {photos.length > 1 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="px-4 py-3 sm:py-4 flex justify-center bg-gradient-to-t from-black/85 to-transparent z-20"
            >
              <div className="flex gap-2 overflow-x-auto max-w-full sm:max-w-[85vw] py-1 px-1">
                {photos.map((photo, idx) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => onSelectIndex(idx)}
                    aria-label={`View photo ${idx + 1}`}
                    className={cn(
                      "w-12 h-12 sm:w-14 sm:h-14 rounded-lg overflow-hidden shrink-0 border-2 transition-all cursor-pointer",
                      idx === selectedIndex
                        ? "border-primary shadow-[0_0_12px_rgba(147,51,234,0.55)] scale-105"
                        : "border-transparent opacity-45 hover:opacity-85"
                    )}
                  >
                    <SafeGalleryImage
                      src={photo.imageUrl}
                      alt={photo.caption || `Thumbnail ${idx + 1}`}
                      sizes="64px"
                      className="object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
