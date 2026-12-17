"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import imageCompression from "browser-image-compression";
import {
  Calendar,
  ImagePlus,
  Link2,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/contexts/AuthContext";
import {
  GALLERY_CATEGORIES,
  GalleryAlbum,
  slugifyAlbumTitle,
  validateGalleryImageMeta,
} from "@/lib/types/gallery";
import {
  isValidGoogleDriveUrl,
  sanitizeGoogleDriveUrl,
} from "@/lib/security/galleryValidation";
import { SafeGalleryImage } from "@/components/gallery/SafeGalleryImage";

export interface EventOption {
  id: string;
  title: string;
  date: string;
  description: string;
  banner: string;
}

interface AlbumFormModalProps {
  open: boolean;
  editingAlbum: GalleryAlbum | null;
  events: EventOption[];
  onClose: () => void;
  onSaved: (album: GalleryAlbum) => void;
}

export function AlbumFormModal({
  open,
  editingAlbum,
  events,
  onClose,
  onSaved,
}: AlbumFormModalProps) {
  const { user } = useAuth();
  const coverInputRef = useRef<HTMLInputElement>(null);

  const [selectedEventId, setSelectedEventId] = useState<string>(
    editingAlbum?.eventId || ""
  );
  const [title, setTitle] = useState(editingAlbum?.title || "");
  const [slug, setSlug] = useState(editingAlbum?.slug || "");
  const [slugTouched, setSlugTouched] = useState(Boolean(editingAlbum));
  const [category, setCategory] = useState<string>(
    editingAlbum?.category || GALLERY_CATEGORIES[0]
  );
  const [eventDate, setEventDate] = useState(
    editingAlbum?.eventDate ?? new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState(editingAlbum?.description || "");
  const [coverImage, setCoverImage] = useState(editingAlbum?.coverImage || "");
  const [coverStoragePath, setCoverStoragePath] = useState(
    editingAlbum?.coverStoragePath || ""
  );
  const [googleDriveUrl, setGoogleDriveUrl] = useState(
    editingAlbum?.googleDriveUrl || ""
  );
  const [published, setPublished] = useState(Boolean(editingAlbum?.published));

  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open || typeof document === "undefined") return null;

  const handleSelectEvent = (evId: string) => {
    setSelectedEventId(evId);
    const ev = events.find((e) => e.id === evId);
    if (!ev) return;

    if (!editingAlbum) {
      setTitle(ev.title);
      if (!slugTouched) {
        setSlug(slugifyAlbumTitle(ev.title || ev.id));
      }
      if (ev.date) setEventDate(ev.date);
      if (ev.description) setDescription(ev.description);
      if (ev.banner && !coverImage) {
        setCoverImage(ev.banner);
        setCoverStoragePath("");
      }
    }
  };

  const handleCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (coverInputRef.current) coverInputRef.current.value = "";

    const check = validateGalleryImageMeta(file);
    if (!check.valid) {
      setErrorMsg(check.error || "Invalid cover image.");
      return;
    }

    setUploadingCover(true);
    setErrorMsg(null);
    try {
      let prepared: File = file;
      try {
        prepared = await imageCompression(file, {
          maxSizeMB: 1.5,
          maxWidthOrHeight: 1920,
          useWebWorker: false,
        });
      } catch {
        // Keep original file if compression fails
      }

      const token = await user.getIdToken();
      const formData = new FormData();
      formData.append("file", prepared, file.name);
      formData.append("kind", "cover");
      if (editingAlbum?.id) {
        formData.append("albumId", editingAlbum.id);
      }

      const res = await fetch("/api/admin/gallery/upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to upload cover image.");
      }

      setCoverImage(data.imageUrl);
      setCoverStoragePath(data.storagePath);
      toast.success("Cover image uploaded to Firebase Storage.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Cover upload failed.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || saving || uploadingCover) return;

    const cleanTitle = title.trim();
    const cleanSlug = (slug.trim() || slugifyAlbumTitle(cleanTitle)).toLowerCase();
    if (!cleanTitle) {
      setErrorMsg("Event album name is required.");
      return;
    }
    if (!cleanSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
      setErrorMsg("Slug must contain only lowercase letters, numbers, and hyphens.");
      return;
    }
    if (!isValidGoogleDriveUrl(googleDriveUrl)) {
      setErrorMsg(
        "Google Drive URL must be a valid https://drive.google.com/ sharing link or left empty."
      );
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      const token = await user.getIdToken();
      const payload = {
        title: cleanTitle,
        slug: cleanSlug,
        description: description.trim(),
        category,
        eventDate: eventDate.trim(),
        eventId: selectedEventId || null,
        coverImage: coverImage.trim(),
        coverStoragePath: coverStoragePath.trim(),
        googleDriveUrl: sanitizeGoogleDriveUrl(googleDriveUrl),
        published,
      };

      const url = editingAlbum
        ? `/api/admin/gallery/albums/${editingAlbum.id}`
        : "/api/admin/gallery/albums";
      const method = editingAlbum ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save album.");
      }

      toast.success(editingAlbum ? "Album updated." : "Event album created.");
      onSaved(data.album);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save album.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-3xl bg-[#0C0C10] border border-white/10 shadow-2xl overflow-hidden my-auto max-h-[92svh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 sm:px-7 py-5 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-white">
              {editingAlbum ? "Edit Event Album" : "Create Event Album"}
            </h2>
            <p className="text-xs text-white/45 mt-0.5">
              Organize event photography into dedicated public albums.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.05] hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="p-5 sm:p-7 space-y-5 overflow-y-auto flex-1"
          data-lenis-prevent
        >
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs sm:text-sm text-red-300">
              {errorMsg}
            </div>
          )}

          {/* Link Existing Event */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/60 mb-2">
              Link Existing Event (Optional)
            </label>
            <select
              value={selectedEventId}
              onChange={(e) => handleSelectEvent(e.target.value)}
              className="w-full min-h-[44px] bg-[#14141B] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-primary/60"
            >
              <option value="">Standalone Album (Custom Event)</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title} {ev.date ? `(${ev.date})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Title */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/60 mb-2">
                Event / Album Name *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => {
                  const val = e.target.value;
                  setTitle(val);
                  if (!slugTouched) {
                    setSlug(slugifyAlbumTitle(val));
                  }
                }}
                placeholder="e.g. InspireX Season 2"
                className="w-full min-h-[44px] bg-[#14141B] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-primary/60"
              />
            </div>

            {/* Slug */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/60 mb-2">
                URL Slug *
              </label>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
                }}
                placeholder="inspirex-season-2"
                className="w-full min-h-[44px] bg-[#14141B] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white font-mono placeholder:text-white/30 focus:outline-none focus:border-primary/60"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Category */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/60 mb-2">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] bg-[#14141B] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-primary/60"
              >
                {GALLERY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Event Date */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/60 mb-2">
                Event Date
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  placeholder="YYYY-MM-DD or Sep 13, 2026"
                  className="w-full min-h-[44px] bg-[#14141B] border border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-primary/60"
                />
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/60 mb-2">
              Short Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summarize highlights from this event..."
              className="w-full bg-[#14141B] border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-primary/60 resize-y"
            />
          </div>

          {/* Cover Image */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/60 mb-2">
              Album Cover Image
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
              <div className="sm:col-span-5 relative aspect-[16/10] rounded-xl overflow-hidden bg-[#14141B] border border-white/10">
                {coverImage ? (
                  <>
                    <SafeGalleryImage
                      src={coverImage}
                      alt="Cover preview"
                      sizes="300px"
                      className="object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setCoverImage("");
                        setCoverStoragePath("");
                      }}
                      aria-label="Remove cover image"
                      className="absolute top-2 right-2 p-1.5 rounded-lg bg-red-600/90 hover:bg-red-500 text-white shadow cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-white/30 p-3 text-center">
                    <ImagePlus className="w-6 h-6 mb-1.5" />
                    <span className="text-[11px]">No cover set</span>
                  </div>
                )}
              </div>

              <div className="sm:col-span-7 space-y-2.5">
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                  onChange={handleCoverFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => coverInputRef.current?.click()}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/10 text-xs font-bold uppercase tracking-wider text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {uploadingCover ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Uploading Cover...
                    </>
                  ) : (
                    <>
                      <ImagePlus className="w-4 h-4 text-primary" />
                      Upload Cover to Storage
                    </>
                  )}
                </button>
                <input
                  type="url"
                  value={coverImage}
                  onChange={(e) => {
                    setCoverImage(e.target.value);
                    setCoverStoragePath("");
                  }}
                  placeholder="Or paste cover image https:// URL..."
                  className="w-full min-h-[42px] bg-[#14141B] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-primary/60"
                />
              </div>
            </div>
          </div>

          {/* Optional Google Drive Folder URL */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label className="text-xs font-bold uppercase tracking-wider text-white/60 inline-flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-primary" />
                Google Drive Folder URL (Optional)
              </label>
              {googleDriveUrl && (
                <button
                  type="button"
                  onClick={() => setGoogleDriveUrl("")}
                  className="text-xs text-red-400 hover:text-red-300 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              type="url"
              value={googleDriveUrl}
              onChange={(e) => setGoogleDriveUrl(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="w-full min-h-[44px] bg-[#14141B] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-primary/60"
            />
          </div>

          {/* Visibility Switch */}
          <label className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-white/[0.03] border border-white/[0.08] cursor-pointer">
            <div>
              <span className="block text-sm font-semibold text-white">
                Publish Album to Public Website
              </span>
              <span className="block text-xs text-white/45 mt-0.5">
                Draft albums remain completely hidden from students, members, and public APIs.
              </span>
            </div>
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
              className="w-5 h-5 rounded accent-purple-600 cursor-pointer shrink-0"
            />
          </label>

          {/* Actions */}
          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/10 text-sm font-semibold text-white/75 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingCover}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-sm font-bold text-white flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingAlbum ? "Save Changes" : "Create Album"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
