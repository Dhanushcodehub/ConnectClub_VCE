"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import imageCompression from "browser-image-compression";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Loader2,
  RefreshCw,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/contexts/AuthContext";
import {
  formatGalleryDate,
  GalleryAlbum,
  GalleryPhoto,
  validateGalleryImageMeta,
} from "@/lib/types/gallery";
import { SafeGalleryImage } from "@/components/gallery/SafeGalleryImage";
import { AdminPhotoUploader } from "./AdminPhotoUploader";

interface AdminAlbumWorkspaceProps {
  album: GalleryAlbum;
  onBack: () => void;
  onEditAlbum: (album: GalleryAlbum) => void;
  onAlbumUpdated: (album: GalleryAlbum) => void;
  onRequestDeleteAlbum: (album: GalleryAlbum) => void;
}

export function AdminAlbumWorkspace({
  album,
  onBack,
  onEditAlbum,
  onAlbumUpdated,
  onRequestDeleteAlbum,
}: AdminAlbumWorkspaceProps) {
  const { user } = useAuth();
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingCaptions, setEditingCaptions] = useState<Record<string, string>>({});
  const [savingPhotoId, setSavingPhotoId] = useState<string | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [replacingPhotoId, setReplacingPhotoId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [draggedPhotoId, setDraggedPhotoId] = useState<string | null>(null);
  const [togglingPublish, setTogglingPublish] = useState(false);

  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetIdRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!user) return;
      setLoading(true);
      try {
        const token = await user.getIdToken();
        const res = await fetch(`/api/admin/gallery/albums/${album.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load album photos.");
        if (active) {
          setPhotos(data.photos || []);
          if (data.album) onAlbumUpdated(data.album);
        }
      } catch (err) {
        if (active) {
          toast.error(err instanceof Error ? err.message : "Failed to load photos.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [album.id, user]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTogglePublish = async () => {
    if (!user || togglingPublish) return;
    setTogglingPublish(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/admin/gallery/albums/${album.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ published: !album.published }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status.");
      onAlbumUpdated(data.album);
      toast.success(
        data.album.published ? "Album published to public gallery." : "Album set to draft (hidden)."
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update status.");
    } finally {
      setTogglingPublish(false);
    }
  };

  const handleSaveCaption = async (photo: GalleryPhoto) => {
    if (!user) return;
    const nextCaption = (editingCaptions[photo.id] ?? photo.caption).trim();
    if (nextCaption === photo.caption) return;

    setSavingPhotoId(photo.id);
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
      if (!res.ok) throw new Error(data.error || "Failed to save caption.");
      setPhotos((prev) => prev.map((p) => (p.id === photo.id ? data.photo : p)));
      toast.success("Caption updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update caption.");
    } finally {
      setSavingPhotoId(null);
    }
  };

  const handleDeletePhoto = async (photo: GalleryPhoto) => {
    if (!user || deletingPhotoId) return;
    if (!confirm("Delete this photo permanently from Firestore and Firebase Storage?")) {
      return;
    }

    setDeletingPhotoId(photo.id);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/admin/gallery/photos/${photo.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete photo.");

      const remaining = photos.filter((p) => p.id !== photo.id);
      setPhotos(remaining);
      onAlbumUpdated({
        ...album,
        photoCount: remaining.length,
        coverImage:
          album.coverImage === photo.imageUrl
            ? remaining[0]?.imageUrl || ""
            : album.coverImage,
      });
      toast.success("Photo and Storage file deleted.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete photo.");
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const handleSetCover = async (photo: GalleryPhoto) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/admin/gallery/albums/${album.id}`, {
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
      if (!res.ok) throw new Error(data.error || "Failed to update cover.");
      onAlbumUpdated(data.album);
      toast.success("Album cover image updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to set cover.");
    }
  };

  const handleReplaceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replaceTargetIdRef.current;
    if (replaceInputRef.current) replaceInputRef.current.value = "";
    if (!file || !targetId || !user) return;

    const check = validateGalleryImageMeta(file);
    if (!check.valid) {
      toast.error(check.error || "Invalid replacement image.");
      return;
    }

    setReplacingPhotoId(targetId);
    try {
      let prepared: File = file;
      try {
        prepared = await imageCompression(file, {
          maxSizeMB: 1.8,
          maxWidthOrHeight: 2400,
          useWebWorker: false,
        });
      } catch {
        // Fallback to raw file
      }

      const token = await user.getIdToken();
      const formData = new FormData();
      formData.append("file", prepared, file.name);
      formData.append("kind", "photo");
      formData.append("albumId", album.id);

      const uploadRes = await fetch("/api/admin/gallery/upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const uploaded = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploaded.error || "Upload failed.");

      const patchRes = await fetch(`/api/admin/gallery/photos/${targetId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          imageUrl: uploaded.imageUrl,
          storagePath: uploaded.storagePath,
          sizeBytes: uploaded.sizeBytes,
          contentType: uploaded.contentType,
        }),
      });
      const patched = await patchRes.json();
      if (!patchRes.ok) throw new Error(patched.error || "Failed to replace photo.");

      setPhotos((prev) => prev.map((p) => (p.id === targetId ? patched.photo : p)));
      toast.success("Photo replaced and previous Storage file cleaned up.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to replace image.");
    } finally {
      setReplacingPhotoId(null);
      replaceTargetIdRef.current = null;
    }
  };

  const persistOrder = async (nextList: GalleryPhoto[]) => {
    if (!user || reordering) return;
    const normalized = nextList.map((p, idx) => ({ ...p, order: idx }));

    setPhotos(normalized);
    setReordering(true);

    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/admin/gallery/photos/reorder", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          albumId: album.id,
          orderedPhotoIds: normalized.map((p) => p.id),
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Reorder failed.");
      }
      toast.success("Photo order saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reorder photos.");
    } finally {
      setReordering(false);
    }
  };

  const movePhoto = async (index: number, direction: -1 | 1) => {
    if (!user || reordering) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= photos.length) return;

    const nextList = [...photos];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIdx, 0, moved);
    await persistOrder(nextList);
  };

  const handleDropReorder = async (targetPhotoId: string) => {
    if (!draggedPhotoId || draggedPhotoId === targetPhotoId || reordering) {
      setDraggedPhotoId(null);
      return;
    }
    const fromIdx = photos.findIndex((p) => p.id === draggedPhotoId);
    const toIdx = photos.findIndex((p) => p.id === targetPhotoId);
    setDraggedPhotoId(null);
    if (fromIdx === -1 || toIdx === -1) return;

    const nextList = [...photos];
    const [moved] = nextList.splice(fromIdx, 1);
    nextList.splice(toIdx, 0, moved);
    await persistOrder(nextList);
  };

  return (
    <div className="space-y-6">
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        onChange={handleReplaceFileSelected}
        className="hidden"
      />

      {/* Album Control Bar */}
      <div className="rounded-3xl bg-[#0C0C12] border border-white/[0.08] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white/60 hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to All Albums
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              {album.title}
            </h2>
            <span
              className={
                album.published
                  ? "px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-bold uppercase tracking-wider text-emerald-300"
                  : "px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-[11px] font-bold uppercase tracking-wider text-amber-300"
              }
            >
              {album.published ? "Public" : "Draft"}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-white/50">
            {album.category} · {formatGalleryDate(album.eventDate)} ·{" "}
            <span className="text-white/75 font-semibold">{photos.length}</span>{" "}
            {photos.length === 1 ? "photo" : "photos"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={togglingPublish}
            onClick={handleTogglePublish}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {togglingPublish ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : album.published ? (
              <EyeOff className="w-4 h-4 text-amber-300" />
            ) : (
              <Eye className="w-4 h-4 text-emerald-300" />
            )}
            {album.published ? "Unpublish" : "Publish"}
          </button>

          <button
            type="button"
            onClick={() => onEditAlbum(album)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Edit3 className="w-4 h-4 text-primary" />
            Edit Details
          </button>

          {album.published && (
            <Link
              href={`/gallery/${album.slug}`}
              target="_blank"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/35 text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-2 transition-colors"
            >
              View Live
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}

          <button
            type="button"
            onClick={() => onRequestDeleteAlbum(album)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-xs font-bold uppercase tracking-wider text-red-300 flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Delete Album
          </button>
        </div>
      </div>

      {/* Batch Photo Uploader */}
      <AdminPhotoUploader
        albumId={album.id}
        onPhotosAdded={(newPhotos, updatedPhotoCount) => {
          setPhotos((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const next = [...prev, ...newPhotos.filter((p) => !seen.has(p.id))];
            onAlbumUpdated({
              ...album,
              photoCount:
                typeof updatedPhotoCount === "number"
                  ? updatedPhotoCount
                  : next.length,
              coverImage: album.coverImage || newPhotos[0]?.imageUrl || "",
            });
            return next;
          });
        }}
      />

      {/* Album Photos Management Grid */}
      <div className="rounded-3xl bg-[#0C0C12] border border-white/[0.08] p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4 mb-5">
          <h3 className="text-base sm:text-lg font-bold text-white">
            Album Photos ({photos.length})
          </h3>
          {reordering && (
            <span className="text-xs text-primary flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Saving order...
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-white/40">
            <Loader2 className="w-8 h-8 animate-spin text-primary mb-3" />
            <p className="text-sm">Loading album photos...</p>
          </div>
        ) : photos.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 border-2 border-dashed border-white/10 rounded-2xl text-white/40 text-center px-4">
            <ImagePlus className="w-10 h-10 mb-3 opacity-30" />
            <p className="text-sm font-medium text-white/60">
              No photos in this album yet.
            </p>
            <p className="text-xs text-white/35 mt-1">
              Use the batch uploader above to add event photos.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {photos.map((photo, idx) => {
              const draftCaption = editingCaptions[photo.id] ?? photo.caption;
              const captionDirty = draftCaption.trim() !== photo.caption;
              const isCover = album.coverImage === photo.imageUrl;

              return (
                <div
                  key={photo.id}
                  draggable={!reordering}
                  onDragStart={() => setDraggedPhotoId(photo.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleDropReorder(photo.id);
                  }}
                  onDragEnd={() => setDraggedPhotoId(null)}
                  className={`rounded-2xl bg-[#13131B] border overflow-hidden flex flex-col transition-all ${
                    draggedPhotoId === photo.id
                      ? "border-primary opacity-60 scale-[0.98]"
                      : "border-white/[0.08]"
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-black overflow-hidden">
                    <SafeGalleryImage
                      src={photo.imageUrl}
                      alt={photo.caption || `Album photo ${idx + 1}`}
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      className="object-cover"
                    />

                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 z-10">
                      <span
                        title="Drag to reorder"
                        className="px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[10px] font-bold text-white border border-white/15 inline-flex items-center gap-1 cursor-grab active:cursor-grabbing"
                      >
                        <GripVertical className="w-3 h-3 text-white/60" />
                        #{idx + 1}
                      </span>
                      {isCover && (
                        <span className="px-2 py-0.5 rounded-md bg-primary/85 backdrop-blur-md text-[10px] font-bold text-white">
                          Cover
                        </span>
                      )}
                    </div>

                    {replacingPhotoId === photo.id && (
                      <div className="absolute inset-0 bg-black/75 flex items-center justify-center z-20">
                        <Loader2 className="w-6 h-6 animate-spin text-primary" />
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 space-y-3 flex-1 flex flex-col justify-between">
                    {/* Caption Input */}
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
                        className="flex-1 min-w-0 min-h-[38px] bg-black/40 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-primary/60"
                      />
                      {captionDirty && (
                        <button
                          type="button"
                          disabled={savingPhotoId === photo.id}
                          onClick={() => handleSaveCaption(photo)}
                          aria-label="Save caption"
                          className="min-w-[38px] min-h-[38px] rounded-lg bg-primary hover:bg-primary/90 text-white flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          {savingPhotoId === photo.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-4 h-4" />
                          )}
                        </button>
                      )}
                    </div>

                    {/* Controls */}
                    <div className="flex items-center justify-between gap-1 pt-2 border-t border-white/[0.06]">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0 || reordering}
                          onClick={() => movePhoto(idx, -1)}
                          aria-label="Move photo earlier"
                          title="Move earlier"
                          className="min-w-[36px] min-h-[36px] rounded-lg bg-white/[0.05] hover:bg-white/10 text-white/75 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === photos.length - 1 || reordering}
                          onClick={() => movePhoto(idx, 1)}
                          aria-label="Move photo later"
                          title="Move later"
                          className="min-w-[36px] min-h-[36px] rounded-lg bg-white/[0.05] hover:bg-white/10 text-white/75 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSetCover(photo)}
                          aria-label="Set as album cover"
                          title="Set as album cover"
                          className="min-w-[36px] min-h-[36px] rounded-lg bg-white/[0.05] hover:bg-primary/20 text-white/75 hover:text-primary flex items-center justify-center cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={replacingPhotoId === photo.id}
                          onClick={() => {
                            replaceTargetIdRef.current = photo.id;
                            replaceInputRef.current?.click();
                          }}
                          aria-label="Replace image"
                          title="Replace image"
                          className="min-w-[36px] min-h-[36px] rounded-lg bg-white/[0.05] hover:bg-white/10 text-white/75 flex items-center justify-center cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingPhotoId === photo.id}
                          onClick={() => handleDeletePhoto(photo)}
                          aria-label="Delete photo"
                          title="Delete photo"
                          className="min-w-[36px] min-h-[36px] rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-400 flex items-center justify-center cursor-pointer"
                        >
                          {deletingPhotoId === photo.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
