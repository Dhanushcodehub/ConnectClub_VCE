"use client";

import { useEffect, useRef, useState } from "react";
import imageCompression from "browser-image-compression";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/contexts/AuthContext";
import {
  GalleryPhoto,
  validateGalleryImageMeta,
} from "@/lib/types/gallery";

interface StagedPhoto {
  localId: string;
  fingerprint: string;
  file: File;
  previewUrl: string;
  caption: string;
  progress: number;
  status: "queued" | "compressing" | "uploading" | "done" | "error";
  error?: string;
}

interface AdminPhotoUploaderProps {
  albumId: string;
  onPhotosAdded: (photos: GalleryPhoto[]) => void;
}

function uploadWithProgress(
  url: string,
  formData: FormData,
  token: string,
  onProgress: (pct: number) => void
): Promise<{ imageUrl: string; storagePath: string; sizeBytes: number; contentType: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(95, Math.round((event.loaded / event.total) * 95));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve(parsed);
        } else {
          reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error("Invalid response from upload server."));
      }
    };

    xhr.onerror = () => reject(new Error("Network error during upload."));
    xhr.send(formData);
  });
}

export function AdminPhotoUploader({
  albumId,
  onPhotosAdded,
}: AdminPhotoUploaderProps) {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [staged, setStaged] = useState<StagedPhoto[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const stagedRef = useRef<StagedPhoto[]>([]);

  useEffect(() => {
    stagedRef.current = staged;
  }, [staged]);

  useEffect(() => {
    return () => {
      stagedRef.current.forEach((item) => {
        if (item.previewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(item.previewUrl);
        }
      });
    };
  }, []);

  const addFiles = (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    const existingFingerprints = new Set(staged.map((s) => s.fingerprint));
    const additions: StagedPhoto[] = [];
    const rejected: string[] = [];

    for (const file of list) {
      const check = validateGalleryImageMeta(file);
      if (!check.valid) {
        rejected.push(`${file.name}: ${check.error}`);
        continue;
      }
      const fp = `${file.name}::${file.size}::${file.lastModified}`;
      if (existingFingerprints.has(fp)) {
        continue;
      }
      existingFingerprints.add(fp);
      additions.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        fingerprint: fp,
        file,
        previewUrl: URL.createObjectURL(file),
        caption: "",
        progress: 0,
        status: "queued",
      });
    }

    if (rejected.length > 0) {
      toast.error(rejected[0]);
    }
    if (additions.length > 0) {
      setStaged((prev) => [...prev, ...additions]);
    }
  };

  const removeStaged = (localId: string) => {
    setStaged((prev) => {
      const target = prev.find((p) => p.localId === localId);
      if (target?.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((p) => p.localId !== localId);
    });
  };

  const updateStagedItem = (localId: string, patch: Partial<StagedPhoto>) => {
    setStaged((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
    );
  };

  const handleUploadAll = async () => {
    if (!user || uploading) return;
    const pendingItems = staged.filter(
      (item) => item.status === "queued" || item.status === "error"
    );
    if (pendingItems.length === 0) return;

    setUploading(true);
    const uploadedPayloads: {
      localId: string;
      imageUrl: string;
      storagePath: string;
      caption: string;
      sizeBytes: number;
      contentType: string;
    }[] = [];

    try {
      const token = await user.getIdToken();

      for (const item of pendingItems) {
        try {
          updateStagedItem(item.localId, {
            status: "compressing",
            progress: 5,
            error: undefined,
          });

          let preparedFile: File = item.file;
          if (item.file.type !== "image/gif" && item.file.size > 400 * 1024) {
            try {
              preparedFile = await imageCompression(item.file, {
                maxSizeMB: 1.8,
                maxWidthOrHeight: 2400,
                useWebWorker: false,
              });
            } catch {
              preparedFile = item.file;
            }
          }

          updateStagedItem(item.localId, { status: "uploading", progress: 10 });

          const formData = new FormData();
          formData.append("file", preparedFile, item.file.name);
          formData.append("kind", "photo");
          formData.append("albumId", albumId);

          const result = await uploadWithProgress(
            "/api/admin/gallery/upload",
            formData,
            token,
            (pct) => updateStagedItem(item.localId, { progress: pct })
          );

          updateStagedItem(item.localId, { status: "done", progress: 100 });
          uploadedPayloads.push({
            localId: item.localId,
            imageUrl: result.imageUrl,
            storagePath: result.storagePath,
            caption: item.caption.trim(),
            sizeBytes: result.sizeBytes,
            contentType: result.contentType,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Upload failed.";
          updateStagedItem(item.localId, {
            status: "error",
            progress: 0,
            error: msg,
          });
        }
      }

      if (uploadedPayloads.length > 0) {
        const res = await fetch("/api/admin/gallery/photos", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            albumId,
            photos: uploadedPayloads.map((p) => ({
              imageUrl: p.imageUrl,
              storagePath: p.storagePath,
              caption: p.caption,
              sizeBytes: p.sizeBytes,
              contentType: p.contentType,
            })),
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to save photo records.");
        }

        const savedIds = new Set(uploadedPayloads.map((u) => u.localId));
        setStaged((prev) => {
          prev.forEach((p) => {
            if (savedIds.has(p.localId) && p.previewUrl.startsWith("blob:")) {
              URL.revokeObjectURL(p.previewUrl);
            }
          });
          return prev.filter((p) => !savedIds.has(p.localId));
        });

        onPhotosAdded(data.photos || []);
        toast.success(
          `Uploaded ${uploadedPayloads.length} ${
            uploadedPayloads.length === 1 ? "photo" : "photos"
          } to album.`
        );
      }

      const failedCount = pendingItems.length - uploadedPayloads.length;
      if (failedCount > 0) {
        toast.error(`${failedCount} image(s) failed to upload. You can retry them.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Photo upload failed.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rounded-3xl bg-[#0C0C12] border border-white/[0.08] p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-primary" />
            Batch Upload Photos
          </h3>
          <p className="text-xs text-white/45 mt-0.5">
            Drag &amp; drop multiple photos (JPEG, PNG, WebP, GIF, AVIF · max 10MB each).
          </p>
        </div>

        {staged.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                staged.forEach((s) => {
                  if (s.previewUrl.startsWith("blob:")) URL.revokeObjectURL(s.previewUrl);
                });
                setStaged([]);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 text-xs font-semibold text-white/70 transition-colors disabled:opacity-40 cursor-pointer"
            >
              Clear Queue
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={handleUploadAll}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4" />
                  Upload {staged.length} {staged.length === 1 ? "Photo" : "Photos"}
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files) addFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={cn(
          "border-2 border-dashed rounded-2xl p-7 sm:p-10 text-center cursor-pointer transition-all duration-200",
          dragActive
            ? "border-primary bg-primary/10"
            : "border-white/15 bg-white/[0.02] hover:border-primary/50 hover:bg-white/[0.04]"
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            if (fileInputRef.current) fileInputRef.current.value = "";
          }}
          className="hidden"
        />
        <div className="w-12 h-12 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center mx-auto mb-3">
          <UploadCloud className="w-6 h-6 text-primary" />
        </div>
        <p className="text-sm font-semibold text-white">
          Tap or drag &amp; drop event photos here
        </p>
        <p className="text-xs text-white/40 mt-1">
          Select as many photos as you need and optionally add captions before uploading.
        </p>
      </div>

      {/* Staged Previews Grid */}
      {staged.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {staged.map((item) => (
            <div
              key={item.localId}
              className="rounded-2xl bg-[#13131A] border border-white/[0.08] overflow-hidden flex flex-col"
            >
              <div className="relative aspect-[16/10] bg-black overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="w-full h-full object-cover"
                />
                {!uploading && item.status !== "done" && (
                  <button
                    type="button"
                    onClick={() => removeStaged(item.localId)}
                    aria-label={`Remove ${item.file.name}`}
                    className="absolute top-2 right-2 p-2 rounded-lg bg-black/75 hover:bg-red-600 text-white border border-white/15 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                {item.status === "done" && (
                  <div className="absolute inset-0 bg-emerald-950/60 flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                  </div>
                )}
              </div>

              <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2 text-[11px] text-white/50">
                  <span className="truncate font-medium">{item.file.name}</span>
                  <span className="shrink-0">
                    {(item.file.size / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>

                <input
                  type="text"
                  value={item.caption}
                  disabled={uploading || item.status === "done"}
                  onChange={(e) =>
                    updateStagedItem(item.localId, { caption: e.target.value })
                  }
                  placeholder="Add caption (optional)..."
                  className="w-full min-h-[38px] bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-primary/60 disabled:opacity-60"
                />

                {(item.status === "compressing" || item.status === "uploading") && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-white/60">
                      <span>
                        {item.status === "compressing" ? "Optimizing..." : "Uploading..."}
                      </span>
                      <span>{item.progress}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all duration-200"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  </div>
                )}

                {item.status === "error" && (
                  <p className="text-[11px] text-red-400 flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{item.error}</span>
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
