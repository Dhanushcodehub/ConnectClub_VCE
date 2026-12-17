"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  Images,
  Loader2,
  ZoomIn,
} from "lucide-react";
import { fadeUp, staggerContainer } from "@/lib/animations";
import {
  formatGalleryDate,
  GalleryAlbum,
  GalleryPhoto,
} from "@/lib/types/gallery";
import { sanitizeGoogleDriveUrl } from "@/lib/security/galleryValidation";
import { SafeGalleryImage } from "@/components/gallery/SafeGalleryImage";
import { GalleryLightbox } from "@/components/gallery/GalleryLightbox";

interface AlbumGalleryClientProps {
  album: GalleryAlbum;
  initialPhotos: GalleryPhoto[];
  initialNextCursor: string | null;
  initialHasMore: boolean;
}

export default function AlbumGalleryClient({
  album,
  initialPhotos,
  initialNextCursor,
  initialHasMore,
}: AlbumGalleryClientProps) {
  const [photos, setPhotos] = useState<GalleryPhoto[]>(initialPhotos);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const handleLoadMore = async () => {
    if (!hasMore || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/gallery/albums/${encodeURIComponent(album.slug)}?limit=24&cursor=${encodeURIComponent(
          nextCursor
        )}`
      );
      if (!res.ok) {
        throw new Error("Could not load additional photos.");
      }
      const data = await res.json();
      const newPhotos: GalleryPhoto[] = Array.isArray(data.photos) ? data.photos : [];
      setPhotos((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...newPhotos.filter((p) => !seen.has(p.id))];
      });
      setNextCursor(data.nextCursor ?? null);
      setHasMore(Boolean(data.hasMore));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load more photos.");
    } finally {
      setLoadingMore(false);
    }
  };

  const totalDisplayCount = Math.max(album.photoCount || 0, photos.length);

  return (
    <div className="w-full min-h-screen pt-28 pb-24 sm:pt-36 md:pt-40 md:pb-32 overflow-x-clip">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Back Breadcrumb */}
        <div className="mb-6">
          <Link
            href="/gallery"
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-bold uppercase tracking-wider text-white/75 hover:text-white transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
            All Albums
          </Link>
        </div>

        {/* ── Event Cover Hero Banner ─────────────────────────────────── */}
        <motion.section
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="relative rounded-3xl overflow-hidden border border-white/[0.08] bg-[#0C0C12] mb-10 sm:mb-14 shadow-2xl"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Cover Image */}
            <div className="relative lg:col-span-6 aspect-[16/10] lg:aspect-auto lg:min-h-[340px] bg-[#12121A] overflow-hidden">
              <SafeGalleryImage
                src={album.coverImage || photos[0]?.imageUrl}
                alt={album.title}
                sizes="(max-width: 1024px) 100vw, 50vw"
                priority
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#0C0C12] via-black/25 to-transparent" />
            </div>

            {/* Album Details */}
            <motion.div
              variants={fadeUp}
              className="lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-center"
            >
              <div className="flex flex-wrap items-center gap-2.5 mb-4">
                <span className="px-3.5 py-1 rounded-full bg-primary/15 border border-primary/35 text-[11px] font-bold uppercase tracking-wider text-primary">
                  {album.category}
                </span>
                <span className="px-3.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-xs font-medium text-white/75 inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-secondary" />
                  {formatGalleryDate(album.eventDate)}
                </span>
                <span className="px-3.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-xs font-medium text-white/75 inline-flex items-center gap-1.5">
                  <Images className="w-3.5 h-3.5 text-secondary" />
                  {totalDisplayCount}{" "}
                  {totalDisplayCount === 1 ? "Photo" : "Photos"}
                </span>
              </div>

              <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight leading-tight mb-4">
                {album.title}
              </h1>

              {album.description && (
                <p className="text-sm sm:text-base text-white/60 leading-relaxed mb-6">
                  {album.description}
                </p>
              )}

              {(album.eventId || sanitizeGoogleDriveUrl(album.googleDriveUrl)) && (
                <div className="flex flex-wrap items-center gap-2.5">
                  {album.eventId && (
                    <Link
                      href={`/events/${album.eventId}`}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-primary/20 border border-white/10 hover:border-primary/40 text-xs font-bold uppercase tracking-wider text-white transition-all"
                    >
                      View Linked Event
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  )}
                  {sanitizeGoogleDriveUrl(album.googleDriveUrl) && (
                    <a
                      href={sanitizeGoogleDriveUrl(album.googleDriveUrl)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/40 text-xs font-bold uppercase tracking-wider text-white transition-all"
                    >
                      View Full Album on Google Drive
                      <ExternalLink className="w-3.5 h-3.5 text-primary" />
                    </a>
                  )}
                </div>
              )}
            </motion.div>
          </div>
        </motion.section>

        {/* ── Photo Grid ──────────────────────────────────────────────── */}
        {photos.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-20 px-6 rounded-3xl border border-dashed border-white/10 bg-[#0C0C12]/60">
            <Images className="w-12 h-12 text-white/20 mb-4" />
            <h2 className="text-lg font-bold text-white mb-1.5">
              No photos uploaded to this album yet
            </h2>
            <p className="text-sm text-white/45 max-w-md">
              Photos from {album.title} are being prepared and will appear here
              shortly.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
              {photos.map((photo, index) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setSelectedIndex(index)}
                  className="group relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-[#0C0C12] border border-white/[0.08] hover:border-primary/50 transition-all duration-300 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <SafeGalleryImage
                    src={photo.imageUrl}
                    alt={photo.caption || `${album.title} photo ${index + 1}`}
                    sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />

                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-300" />

                  <div className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/60 backdrop-blur-md border border-white/20 flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 scale-90 group-hover:scale-100 transition-all duration-300">
                    <ZoomIn className="w-4 h-4 text-white" />
                  </div>

                  {photo.caption && (
                    <div className="absolute bottom-0 inset-x-0 p-3.5 translate-y-1 group-hover:translate-y-0 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-all duration-300">
                      <p className="text-xs font-medium text-white line-clamp-2 drop-shadow">
                        {photo.caption}
                      </p>
                    </div>
                  )}
                </button>
              ))}
            </div>

            {loadError && (
              <p className="text-center text-sm text-red-400 mt-6">{loadError}</p>
            )}

            {hasMore && (
              <div className="flex justify-center mt-10">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="min-h-[44px] px-7 py-3 rounded-2xl bg-white/[0.06] hover:bg-primary/25 border border-white/15 hover:border-primary/45 text-xs font-bold uppercase tracking-widest text-white transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {loadingMore ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading More...
                    </>
                  ) : (
                    <>Load More Photos</>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <GalleryLightbox
        photos={photos}
        albumTitle={album.title}
        selectedIndex={selectedIndex}
        onClose={() => setSelectedIndex(null)}
        onSelectIndex={(idx) => setSelectedIndex(idx)}
      />
    </div>
  );
}
