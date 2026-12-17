"use client";

import { useState } from "react";
import Image from "next/image";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

const OPTIMIZABLE_HOSTS = new Set([
  "firebasestorage.googleapis.com",
  "images.unsplash.com",
  "res.cloudinary.com",
  "lh3.googleusercontent.com",
  "api.dicebear.com",
  "encrypted-tbn0.gstatic.com",
]);

function canOptimizeSrc(src: string): boolean {
  if (!src) return false;
  if (src.startsWith("/api/")) return false;
  if (src.startsWith("/") && !src.startsWith("//")) return true;
  if (src.startsWith("data:") || src.startsWith("blob:")) return false;
  try {
    const u = new URL(src);
    return OPTIMIZABLE_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

interface SafeGalleryImageProps {
  src?: string | null;
  alt: string;
  fill?: boolean;
  width?: number;
  height?: number;
  sizes?: string;
  priority?: boolean;
  className?: string;
  containerClassName?: string;
}

export function SafeGalleryImage({
  src,
  alt,
  fill = true,
  width,
  height,
  sizes = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw",
  priority = false,
  className,
  containerClassName,
}: SafeGalleryImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  const cleanSrc = typeof src === "string" ? src.trim() : "";
  const isError = !cleanSrc || failedSrc === cleanSrc;
  const isLoaded = cleanSrc.length > 0 && loadedSrc === cleanSrc;

  if (isError) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center bg-gradient-to-br from-[#14141c] to-[#0c0c12] text-white/25 w-full h-full",
          containerClassName
        )}
      >
        <ImageOff className="w-7 h-7 mb-1.5 opacity-60" />
        <span className="text-[11px] font-medium text-white/30 px-2 text-center line-clamp-1">
          Image unavailable
        </span>
      </div>
    );
  }

  return (
    <div className={cn("relative w-full h-full overflow-hidden", containerClassName)}>
      {!isLoaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-white/[0.04] animate-pulse"
        />
      )}
      <Image
        src={cleanSrc}
        alt={alt}
        fill={fill}
        width={fill ? undefined : width || 800}
        height={fill ? undefined : height || 600}
        sizes={sizes}
        priority={priority}
        loading={priority ? undefined : "lazy"}
        unoptimized={!canOptimizeSrc(cleanSrc)}
        onLoad={() => setLoadedSrc(cleanSrc)}
        onError={() => setFailedSrc(cleanSrc)}
        className={cn(
          "transition-opacity duration-500",
          isLoaded ? "opacity-100" : "opacity-0",
          className
        )}
      />
    </div>
  );
}
