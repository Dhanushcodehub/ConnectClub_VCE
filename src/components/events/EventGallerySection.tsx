"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ExternalLink, Images, Loader2, ZoomIn } from "lucide-react";
import { GalleryAlbum, GalleryPhoto } from "@/lib/types/gallery";
import { getSafeMediaUrl } from "@/lib/security/sanitizeUrl";
import { SafeGalleryImage } from "@/components/gallery/SafeGalleryImage";
import { GalleryLightbox } from "@/components/gallery/GalleryLightbox";

interface EventGallerySectionProps {
  eventTitle: string;
  album: GalleryAlbum | null;
  initialPhotos: GalleryPhoto[];
  initialNextCursor?: string | null;
  initialHasMore?: boolean;
  googleDriveUrl?: string | null;
  legacyMedia?: string[];
}

function isVideoUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.includes(".mp4") || lower.includes(".webm") || lower.includes(".ogg");
}

export function EventGallerySection({
  eventTitle,
  album,
  initialPhotos,
  initialNextCursor = null,
  initialHasMore = false,
  googleDriveUrl = null,
  legacyMedia = [],
}: EventGallerySectionProps) {
  const [photos, setPhotos] = useState<GalleryPhoto[]>(() => {
    if (initialPhotos.length > 0) return initialPhotos;
    // Backward-compatible fallback for older events that stored image URLs in `galleryAlbums`
    return legacyMedia
      .filter((u) => typeof u === "string" && u.trim() && !isVideoUrl(u))
      .map((u, idx) => ({
        id: `legacy-${idx}`,
        albumId: "legacy",
        imageUrl: getSafeMediaUrl(u, ""),
        storagePath: "",
        caption: `${eventTitle} — Moment ${idx + 1}`,
        order: idx,
        published: true,
        createdAt: "",
      }))
      .filter((p) => Boolean(p.imageUrl));
  });

  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const hasPhotos = photos.length > 0;
  const hasDriveLink = Boolean(googleDriveUrl);

  // Hide the section cleanly if neither photos nor an optional Google Drive link are available
  if (!hasPhotos && !hasDriveLink) {
    return null;
  }

  const handleLoadMore = async () => {
    if (!album?.slug || !hasMore || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(
        `/api/gallery/albums/${encodeURIComponent(
          album.slug
        )}?limit=24&cursor=${encodeURIComponent(nextCursor)}`
      );
      if (!res.ok) return;
      const data = await res.json();
      const incoming: GalleryPhoto[] = Array.isArray(data.photos) ? data.photos : [];
      setPhotos((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...incoming.filter((p) => !seen.has(p.id))];
      });
      setNextCursor(data.nextCursor ?? null);
      setHasMore(Boolean(data.hasMore));
    } finally {
      setLoadingMore(false);
    }
  };

  const photoCountLabel = album
    ? Math.max(album.photoCount || 0, photos.length)
    : photos.length;

  return (
    <section
      aria-labelledby="event-gallery-heading"
      className="mt-14 bg-[#111114] border border-white/[0.06] rounded-3xl overflow-hidden shadow-2xl"
    >
      {/* Header */}
      <div className="p-6 sm:p-8 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-2">
            <span className="w-6 h-[2px] bg-primary rounded-full" />
            <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
              Captured Moments
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h2
              id="event-gallery-heading"
              className="text-xl sm:text-2xl font-display font-bold text-white tracking-tight"
            >
              Event Gallery
            </h2>
            {hasPhotos && (
              <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-xs font-semibold text-white/75 inline-flex items-center gap-1.5">
                <Images className="w-3.5 h-3.5 text-primary" />
                {photoCountLabel} {photoCountLabel === 1 ? "Photo" : "Photos"}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {album?.slug && (
            <Link
              href={`/gallery/${album.slug}`}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-bold uppercase tracking-wider text-white/85 hover:text-white inline-flex items-center gap-1.5 transition-all"
            >
              Album Page
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          )}

          {googleDriveUrl && (
            <a
              href={googleDriveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/40 text-xs font-bold uppercase tracking-wider text-white inline-flex items-center gap-2 transition-all shadow-[0_0_20px_rgba(147,51,234,0.2)]"
            >
              <span>View Full Album on Google Drive</span>
              <ExternalLink className="w-3.5 h-3.5 text-primary" />
            </a>
          )}
        </div>
      </div>

      {/* Grid / Empty with Drive link */}
      <div className="p-6 sm:p-8">
        {!hasPhotos ? (
          <div className="flex flex-col items-center justify-center text-center py-12 px-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.015]">
            <Images className="w-10 h-10 text-white/25 mb-3" />
            <p className="text-sm font-medium text-white/70 mb-1">
              Highlights are hosted on Google Drive
            </p>
            <p className="text-xs text-white/40 max-w-md">
              Use the button above to browse the full event folder on Google Drive.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {photos.map((photo, idx) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className="group relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-black/50 border border-white/[0.08] hover:border-primary/50 transition-all duration-300 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <SafeGalleryImage
                    src={photo.imageUrl}
                    alt={photo.caption || `${eventTitle} photo ${idx + 1}`}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />

                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-300" />

                  <div className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/65 backdrop-blur-md border border-white/20 flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 scale-90 group-hover:scale-100 transition-all duration-300">
                    <ZoomIn className="w-4 h-4 text-white" />
                  </div>

                  {photo.caption && (
                    <div className="absolute bottom-0 inset-x-0 p-4 translate-y-1 group-hover:translate-y-0 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-all duration-300">
                      <p className="text-xs font-medium text-white line-clamp-2 drop-shadow">
                        {photo.caption}
                      </p>
                    </div>
                  )}
                </button>
              ))}
            </div>

            {hasMore && (
              <div className="flex justify-center mt-8">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-white/[0.06] hover:bg-primary/20 border border-white/10 hover:border-primary/40 text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {loadingMore ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading...
                    </>
                  ) : (
                    "Load More Photos"
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <GalleryLightbox
        photos={photos}
        albumTitle={album?.title || eventTitle}
        selectedIndex={selectedIndex}
        onClose={() => setSelectedIndex(null)}
        onSelectIndex={(idx) => setSelectedIndex(idx)}
      />
    </section>
  );
}
