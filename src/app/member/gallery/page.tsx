"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, ExternalLink, Images, Loader2, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/contexts/AuthContext";
import { formatGalleryDate, GalleryAlbum } from "@/lib/types/gallery";
import { SafeGalleryImage } from "@/components/gallery/SafeGalleryImage";

export default function MemberGalleryPage() {
  const { user } = useAuth();
  const [albums, setAlbums] = useState<GalleryAlbum[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch("/api/gallery/albums?sort=latest")
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load albums.");
        return res.json();
      })
      .then((data) => {
        if (active) {
          setAlbums(Array.isArray(data.albums) ? data.albums : []);
        }
      })
      .catch((error) => {
        console.error("Error loading public gallery albums:", error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  return (
    <div className="pb-12 min-h-full">
      <header className="px-4 sm:px-8 py-6 border-b border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sticky top-0 bg-background z-20">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">Event Gallery</h1>
          <p className="text-xs text-white/45 mt-0.5">
            Browse published Connect Club event photo albums.
          </p>
        </div>
        <Link
          href="/gallery"
          target="_blank"
          className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-bold uppercase tracking-wider text-white self-start sm:self-auto"
        >
          Open Public Gallery
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </header>

      <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6">
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-100/90 leading-relaxed">
            <span className="font-bold text-amber-300">Read-Only Access:</span>{" "}
            Creating albums, publishing, uploading, and deleting gallery photos are restricted
            exclusively to Connect Club Administrators.
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-white/40">
            <Loader2 className="w-8 h-8 animate-spin text-primary mb-3" />
            <p className="text-sm">Loading published albums...</p>
          </div>
        ) : albums.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 border-2 border-dashed border-white/10 rounded-3xl text-white/40 text-center px-4">
            <Images className="w-12 h-12 mb-3 opacity-25" />
            <p className="text-sm font-semibold text-white/60">
              No published event albums yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {albums.map((album) => (
              <Link
                key={album.id}
                href={`/gallery/${album.slug}`}
                target="_blank"
                className="group rounded-2xl bg-[#0C0C12] border border-white/[0.08] hover:border-primary/40 overflow-hidden flex flex-col transition-all"
              >
                <div className="relative aspect-[16/10] bg-[#14141B] overflow-hidden">
                  <SafeGalleryImage
                    src={album.coverImage}
                    alt={album.title}
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white flex items-center gap-1.5">
                    <Images className="w-3.5 h-3.5 text-primary" />
                    {album.photoCount}
                  </div>
                </div>
                <div className="p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs text-white/45">
                    <span className="font-semibold text-primary">{album.category}</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {formatGalleryDate(album.eventDate)}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-white line-clamp-1">
                    {album.title}
                  </h2>
                  <p className="text-xs text-white/55 line-clamp-2">
                    {album.description || "Published event album."}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
