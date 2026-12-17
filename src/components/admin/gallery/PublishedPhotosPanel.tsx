"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  ExternalLink,
  Images,
  Loader2,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/contexts/AuthContext";
import { GalleryAlbum, GalleryPhoto } from "@/lib/types/gallery";
import { AdminPhotoThumb } from "./AdminPhotoThumb";

interface AdminPhotoRow extends GalleryPhoto {
  albumTitle: string;
  albumSlug: string;
  albumPublished: boolean;
  albumCoverImage: string;
}

interface PublishedPhotosPanelProps {
  albums: GalleryAlbum[];
  initialAlbumId?: string;
  onAlbumUpdated: (album: GalleryAlbum) => void;
  onJumpToImport: (albumId: string) => void;
}

export function PublishedPhotosPanel({
  albums,
  initialAlbumId = "",
  onAlbumUpdated,
  onJumpToImport,
}: PublishedPhotosPanelProps) {
  const { user } = useAuth();
  const [albumFilter, setAlbumFilter] = useState<string>(initialAlbumId);
  const [statusFilter, setStatusFilter] = useState<"published" | "all" | "draft">(
    "published"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [photos, setPhotos] = useState<AdminPhotoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingCaptions, setEditingCaptions] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const params = new URLSearchParams({ status: statusFilter });
    if (albumFilter) params.set("albumId", albumFilter);

    user
      .getIdToken()
      .then((token) =>
        fetch(`/api/admin/gallery/photos?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
      )
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load photos.");
        return data;
      })
      .then((data) => {
        if (active) {
          setPhotos(Array.isArray(data.photos) ? data.photos : []);
        }
      })
      .catch((err) => {
        if (active) {
          toast.error(err instanceof Error ? err.message : "Failed to load photos.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, albumFilter, statusFilter]);

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return photos;
    return photos.filter(
      (p) =>
        p.caption.toLowerCase().includes(q) ||
        (p.fileName || "").toLowerCase().includes(q) ||
        p.albumTitle.toLowerCase().includes(q)
    );
  }, [photos, searchQuery]);

  const handleSaveCaption = async (photo: AdminPhotoRow) => {
    if (!user) return;
    const nextCaption = (editingCaptions[photo.id] ?? photo.caption).trim();
    if (nextCaption === photo.caption) return;

    setSavingId(photo.id);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/admin/gallery/photos/${photo.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ caption: nextCaption }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update caption.");
      setPhotos((prev) =>
        prev.map((p) => (p.id === photo.id ? { ...p, caption: data.photo.caption } : p))
      );
      toast.success("Photo caption updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update caption.");
    } finally {
      setSavingId(null);
    }
  };

  const handleSetCover = async (photo: AdminPhotoRow) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/admin/gallery/albums/${photo.albumId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          coverImage: photo.imageUrl,
          coverStoragePath: "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update album cover.");
      onAlbumUpdated(data.album);
      setPhotos((prev) =>
        prev.map((p) =>
          p.albumId === photo.albumId ? { ...p, albumCoverImage: photo.imageUrl } : p
        )
      );
      toast.success(`Set as cover image for "${photo.albumTitle}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update album cover.");
    }
  };

  const handleDeletePhoto = async (photo: AdminPhotoRow) => {
    if (!user || deletingId) return;
    if (
      !confirm(
        `Remove "${photo.fileName || photo.caption || "this photo"}" from "${photo.albumTitle}"? Your original file in Google Drive will not be affected.`
      )
    ) {
      return;
    }

    setDeletingId(photo.id);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/admin/gallery/photos/${photo.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove photo.");

      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      const targetAlbum = albums.find((a) => a.id === photo.albumId);
      if (targetAlbum) {
        onAlbumUpdated({
          ...targetAlbum,
          photoCount:
            typeof data.photoCount === "number"
              ? data.photoCount
              : Math.max(0, targetAlbum.photoCount - 1),
        });
      }
      toast.success("Photo removed from album.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove photo.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter Controls */}
      <div className="rounded-3xl bg-[#0C0C12] border border-white/[0.08] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search caption, filename, or album..."
              className="w-full min-h-[42px] bg-[#14141B] border border-white/10 rounded-xl pl-10 pr-4 py-2 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-primary/60"
            />
          </div>

          <select
            value={albumFilter}
            onChange={(e) => {
              setLoading(true);
              setAlbumFilter(e.target.value);
            }}
            aria-label="Filter by album"
            className="min-h-[42px] bg-[#14141B] border border-white/10 rounded-xl px-3.5 py-2 text-xs font-semibold text-white focus:outline-none focus:border-primary/60"
          >
            <option value="">All Albums</option>
            {albums.map((alb) => (
              <option key={alb.id} value={alb.id}>
                {alb.title} ({alb.published ? "Public" : "Draft"})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "published", label: "Published" },
              { id: "all", label: "All Photos" },
              { id: "draft", label: "Drafts" },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                setLoading(true);
                setStatusFilter(st.id);
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors cursor-pointer ${
                statusFilter === st.id
                  ? "bg-primary text-white border-primary"
                  : "bg-white/[0.03] text-white/55 border-white/10 hover:text-white"
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Photos Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 text-white/40">
          <Loader2 className="w-8 h-8 animate-spin text-primary mb-3" />
          <p className="text-sm">Loading gallery photos...</p>
        </div>
      ) : filteredPhotos.length === 0 ? (
        <div className="rounded-3xl bg-[#0C0C12] border border-dashed border-white/10 py-20 px-6 text-center space-y-3">
          <Images className="w-12 h-12 text-white/20 mx-auto" />
          <h2 className="text-base sm:text-lg font-bold text-white">
            No {statusFilter === "published" ? "published " : ""}photos found
          </h2>
          <p className="text-xs sm:text-sm text-white/45 max-w-md mx-auto">
            Import photos from a public Google Drive folder and ensure their parent album is published.
          </p>
          {albums[0] && (
            <button
              type="button"
              onClick={() => onJumpToImport(albumFilter || albums[0].id)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-xs font-bold uppercase tracking-wider text-white cursor-pointer"
            >
              Go to Google Drive Import
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredPhotos.map((photo) => {
            const draftCaption = editingCaptions[photo.id] ?? photo.caption;
            const captionDirty = draftCaption.trim() !== photo.caption;
            const isPublic = photo.published && photo.albumPublished;
            const isCover = photo.albumCoverImage === photo.imageUrl;

            return (
              <div
                key={photo.id}
                className="rounded-2xl bg-[#0C0C12] border border-white/[0.08] overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[4/3] bg-black overflow-hidden">
                  <AdminPhotoThumb
                    src={photo.imageUrl}
                    driveFileId={photo.driveFileId}
                    published={isPublic}
                    alt={photo.caption || photo.fileName || "Gallery photo"}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                    className="object-cover"
                  />
                  <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 z-10">
                    <span
                      className={
                        isPublic
                          ? "px-2 py-0.5 rounded-md bg-emerald-500/20 backdrop-blur-md border border-emerald-500/40 text-[10px] font-bold uppercase text-emerald-300"
                          : "px-2 py-0.5 rounded-md bg-amber-500/20 backdrop-blur-md border border-amber-500/40 text-[10px] font-bold uppercase text-amber-300"
                      }
                    >
                      {isPublic ? "Public" : "Draft"}
                    </span>
                    {isCover && (
                      <span className="px-2 py-0.5 rounded-md bg-primary/85 backdrop-blur-md text-[10px] font-bold text-white">
                        Cover
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-primary truncate">
                        {photo.albumTitle}
                      </span>
                      {isPublic && photo.albumSlug && (
                        <Link
                          href={`/gallery/${photo.albumSlug}`}
                          target="_blank"
                          aria-label="Open live album"
                          className="text-white/45 hover:text-white shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                    {photo.fileName && (
                      <p className="text-[10px] font-mono text-white/35 truncate">
                        {photo.fileName}
                      </p>
                    )}
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={draftCaption}
                      onChange={(e) =>
                        setEditingCaptions((prev) => ({
                          ...prev,
                          [photo.id]: e.target.value,
                        }))
                      }
                      placeholder="Photo caption..."
                      className="flex-1 min-w-0 min-h-[36px] bg-black/40 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-primary/60"
                    />
                    {captionDirty && (
                      <button
                        type="button"
                        disabled={savingId === photo.id}
                        onClick={() => handleSaveCaption(photo)}
                        aria-label="Save caption"
                        className="min-w-[36px] min-h-[36px] rounded-lg bg-primary hover:bg-primary/90 text-white flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        {savingId === photo.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSetCover(photo)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-primary/20 text-[11px] font-semibold text-white/80 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Star className="w-3 h-3 text-primary" />
                      Set Cover
                    </button>

                    <button
                      type="button"
                      disabled={deletingId === photo.id}
                      onClick={() => handleDeletePhoto(photo)}
                      aria-label="Remove photo"
                      className="min-w-[34px] min-h-[34px] rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-400 flex items-center justify-center cursor-pointer"
                    >
                      {deletingId === photo.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
