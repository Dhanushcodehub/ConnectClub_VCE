"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  FolderPlus,
  Images,
  Link2,
  Loader2,
  Trash2,
  UploadCloud,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/contexts/AuthContext";
import { GalleryAlbum, slugifyAlbumTitle } from "@/lib/types/gallery";
import { isValidGoogleDriveUrl, sanitizeGoogleDriveUrl } from "@/lib/security/galleryValidation";
import { AdminPhotoUploader } from "@/components/admin/gallery/AdminPhotoUploader";
import { cn } from "@/lib/utils";

interface AdminEventGalleryConfigProps {
  eventId?: string;
  eventTitle: string;
  eventDate: string;
  eventDescription: string;
  eventBanner: string;
  galleryAlbumId: string;
  googleDriveUrl: string;
  onChangeAlbumId: (albumId: string) => void;
  onChangeDriveUrl: (url: string) => void;
}

export function AdminEventGalleryConfig({
  eventId,
  eventTitle,
  eventDate,
  eventDescription,
  eventBanner,
  galleryAlbumId,
  googleDriveUrl,
  onChangeAlbumId,
  onChangeDriveUrl,
}: AdminEventGalleryConfigProps) {
  const { user } = useAuth();
  const [albums, setAlbums] = useState<GalleryAlbum[]>([]);
  const [loadingAlbums, setLoadingAlbums] = useState(true);
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [showUploader, setShowUploader] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    user
      .getIdToken()
      .then((token) =>
        fetch("/api/admin/gallery/albums", {
          headers: { Authorization: `Bearer ${token}` },
        })
      )
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load albums.");
        return data;
      })
      .then((data) => {
        if (!active) return;
        const list: GalleryAlbum[] = Array.isArray(data.albums) ? data.albums : [];
        setAlbums(list);
        // Auto-select album already bound to this event if none chosen yet
        if (!galleryAlbumId && eventId) {
          const bound = list.find((a) => a.eventId === eventId);
          if (bound) {
            onChangeAlbumId(bound.id);
          }
        }
      })
      .catch(() => {
        // Admin session might still be loading or unavailable
      })
      .finally(() => {
        if (active) setLoadingAlbums(false);
      });

    return () => {
      active = false;
    };
  }, [user, eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedAlbum = albums.find((a) => a.id === galleryAlbumId) || null;
  const driveValid = isValidGoogleDriveUrl(googleDriveUrl);
  const safeDrivePreview = sanitizeGoogleDriveUrl(googleDriveUrl);

  const handleQuickCreateAlbum = async () => {
    if (!user || creatingAlbum) return;
    const cleanTitle = eventTitle.trim();
    if (!cleanTitle) {
      toast.error("Please enter the Event Title first before creating an album.");
      return;
    }

    setCreatingAlbum(true);
    try {
      const token = await user.getIdToken();
      const baseSlug = slugifyAlbumTitle(cleanTitle) || `event-${Date.now()}`;
      const res = await fetch("/api/admin/gallery/albums", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: cleanTitle,
          slug: baseSlug,
          description: eventDescription.trim(),
          category: "Competitions",
          eventDate: eventDate.trim(),
          eventId: eventId || null,
          coverImage: eventBanner.startsWith("http") ? eventBanner : "",
          published: true,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not create album.");
      }

      const created: GalleryAlbum = data.album;
      setAlbums((prev) => [created, ...prev]);
      onChangeAlbumId(created.id);
      setShowUploader(true);
      toast.success(`Created & linked published album "${created.title}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create album.");
    } finally {
      setCreatingAlbum(false);
    }
  };

  return (
    <div className="bg-[#0c0c0e] border border-white/5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <Images className="w-5 h-5 text-primary" />
            Event Gallery Configuration
          </h2>
          <p className="text-xs text-white/45 mt-0.5">
            Link a dedicated Firebase Gallery Album and/or an optional Google Drive folder URL.
          </p>
        </div>

        <Link
          href="/admin/gallery"
          target="_blank"
          className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 self-start sm:self-auto"
        >
          Open Gallery Manager
          <ExternalLink className="w-3 h-3" />
        </Link>
      </div>

      {/* Associate Gallery Album */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs sm:text-sm font-medium text-white/80">
            Associated Gallery Album (Optional)
          </label>
          <button
            type="button"
            disabled={creatingAlbum}
            onClick={handleQuickCreateAlbum}
            className="text-xs font-bold text-primary hover:text-primary/80 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {creatingAlbum ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FolderPlus className="w-3.5 h-3.5" />
            )}
            Create New Album for Event
          </button>
        </div>

        <select
          value={galleryAlbumId}
          disabled={loadingAlbums}
          onChange={(e) => onChangeAlbumId(e.target.value)}
          className="w-full min-h-[44px] bg-background border border-white/10 rounded-xl px-3.5 sm:px-4 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary/50"
        >
          <option value="">None (No Firebase album linked)</option>
          {albums.map((album) => {
            const assignedElsewhere =
              Boolean(album.eventId) && Boolean(eventId) && album.eventId !== eventId;
            return (
              <option key={album.id} value={album.id} disabled={assignedElsewhere}>
                {album.title} ({album.photoCount} photos ·{" "}
                {album.published ? "Public" : "Draft"})
                {assignedElsewhere ? ` — Assigned to ${album.eventId}` : ""}
              </option>
            );
          })}
        </select>

        {selectedAlbum && (
          <div className="rounded-xl bg-white/[0.02] border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-white truncate">{selectedAlbum.title}</span>
                <span
                  className={cn(
                    "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider",
                    selectedAlbum.published
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                  )}
                >
                  {selectedAlbum.published ? "Published" : "Draft (Hidden)"}
                </span>
              </div>
              <p className="text-white/45">
                {selectedAlbum.photoCount}{" "}
                {selectedAlbum.photoCount === 1 ? "photo" : "photos"} ·{" "}
                <span className="font-mono">/gallery/{selectedAlbum.slug}</span>
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowUploader((v) => !v)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/35 text-xs font-bold text-primary inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                {showUploader ? "Hide Photo Uploader" : "Upload Photos"}
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeAlbumId("");
                  setShowUploader(false);
                }}
                title="Unlink album"
                aria-label="Unlink album"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-red-500/20 text-white/60 hover:text-red-300 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {showUploader && selectedAlbum && (
          <div className="pt-2">
            <AdminPhotoUploader
              albumId={selectedAlbum.id}
              onPhotosAdded={(newPhotos) => {
                setAlbums((prev) =>
                  prev.map((a) =>
                    a.id === selectedAlbum.id
                      ? { ...a, photoCount: a.photoCount + newPhotos.length }
                      : a
                  )
                );
              }}
            />
          </div>
        )}
      </div>

      {/* Optional Google Drive Folder URL */}
      <div className="space-y-2 pt-3 border-t border-white/[0.06]">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="googleDriveUrl"
            className="text-xs sm:text-sm font-medium text-white/80 flex items-center gap-1.5"
          >
            <Link2 className="w-4 h-4 text-primary" />
            Google Drive Album URL (Optional)
          </label>
          {googleDriveUrl && (
            <button
              type="button"
              onClick={() => onChangeDriveUrl("")}
              className="text-xs text-red-400 hover:text-red-300 font-medium cursor-pointer"
            >
              Remove URL
            </button>
          )}
        </div>

        <input
          id="googleDriveUrl"
          type="url"
          value={googleDriveUrl}
          onChange={(e) => onChangeDriveUrl(e.target.value)}
          placeholder="https://drive.google.com/drive/folders/..."
          className={cn(
            "w-full min-h-[44px] bg-background border rounded-xl px-3.5 sm:px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:ring-2 transition-all",
            !driveValid
              ? "border-red-500/60 focus:ring-red-500/40"
              : "border-white/10 focus:ring-primary/50"
          )}
        />

        {!driveValid ? (
          <p className="text-xs text-red-400 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            Enter a valid Google Drive sharing link (e.g.{" "}
            <span className="font-mono">https://drive.google.com/drive/folders/...</span>).
          </p>
        ) : safeDrivePreview ? (
          <div className="flex items-center justify-between gap-2 text-xs text-emerald-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Valid Google Drive sharing URL — visitors will see a &ldquo;View Full Album on Google Drive&rdquo; button.
            </span>
            <a
              href={safeDrivePreview}
              target="_blank"
              rel="noopener noreferrer"
              className="text-white/75 hover:text-white inline-flex items-center gap-1 shrink-0"
            >
              Test Link
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        ) : (
          <p className="text-[11px] text-white/40">
            Optional external Drive link. Photos rendered on the event page come from the linked Firebase gallery album above.
          </p>
        )}
      </div>
    </div>
  );
}
