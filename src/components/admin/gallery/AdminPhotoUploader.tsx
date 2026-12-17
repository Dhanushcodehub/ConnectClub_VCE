"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import imageCompression from "browser-image-compression";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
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

interface UploadedAsset {
  imageUrl: string;
  storagePath: string;
  sizeBytes: number;
  contentType: string;
}

interface StagedPhoto {
  localId: string;
  fingerprint: string;
  file: File;
  fileName: string;
  previewUrl: string;
  caption: string;
  progress: number;
  status: "queued" | "compressing" | "uploading" | "saving" | "done" | "error";
  error?: string;
  uploadedAsset?: UploadedAsset;
  prevalidationError?: boolean;
}

interface AdminPhotoUploaderProps {
  albumId: string;
  onPhotosAdded: (photos: GalleryPhoto[], updatedPhotoCount?: number) => void;
}

const COMMIT_CHUNK_SIZE = 10;
const UPLOAD_CONCURRENCY = 2;

function uploadWithProgress(
  url: string,
  formData: FormData,
  token: string,
  onProgress: (pct: number) => void
): Promise<UploadedAsset> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(92, Math.round((event.loaded / event.total) * 92));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status === 413) {
        reject(
          new Error(
            "File exceeds server payload limit after compression (resize under 4 MB and retry)."
          )
        );
        return;
      }
      try {
        const parsed = JSON.parse(xhr.responseText || "{}") as UploadedAsset & {
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(95);
          resolve(parsed);
        } else {
          reject(new Error(parsed.error || `Upload failed with HTTP ${xhr.status}.`));
        }
      } catch {
        reject(
          new Error(
            `Server returned invalid response (HTTP ${xhr.status}). Check Firebase Admin & Storage config.`
          )
        );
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
  const [viewFilter, setViewFilter] = useState<"all" | "pending" | "done" | "error">("all");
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

    const existingFingerprints = new Set(stagedRef.current.map((s) => s.fingerprint));
    const additions: StagedPhoto[] = [];
    let invalidCount = 0;

    for (const file of list) {
      const fp = `${file.name}::${file.size}::${file.lastModified}`;
      if (existingFingerprints.has(fp)) continue;
      existingFingerprints.add(fp);

      const check = validateGalleryImageMeta(file);
      const isValid = check.valid;
      if (!isValid) invalidCount++;

      additions.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        fingerprint: fp,
        file,
        fileName: file.name,
        previewUrl: isValid ? URL.createObjectURL(file) : "",
        caption: "",
        progress: 0,
        status: isValid ? "queued" : "error",
        error: isValid ? undefined : check.error || "Invalid image file.",
        prevalidationError: !isValid,
      });
    }

    if (invalidCount > 0) {
      toast.error(
        `${invalidCount} file(s) could not be queued. Check the Failed list for exact reasons.`
      );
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

  const runUploadForItems = async (targetItems: StagedPhoto[]) => {
    if (!user || uploading || !albumId) return;
    const eligible = targetItems.filter((item) => !item.prevalidationError);
    if (eligible.length === 0) {
      toast.error("No valid images available to upload.");
      return;
    }

    setUploading(true);
    let totalSaved = 0;
    let totalFailed = 0;

    try {
      const token = await user.getIdToken();

      // Process in chunks so large batches (100+ photos) save metadata & update photoCount incrementally
      for (let start = 0; start < eligible.length; start += COMMIT_CHUNK_SIZE) {
        const chunk = eligible.slice(start, start + COMMIT_CHUNK_SIZE);
        const readyForDb: Array<{ item: StagedPhoto; asset: UploadedAsset }> = [];

        // Upload chunk items with bounded concurrency
        for (let idx = 0; idx < chunk.length; idx += UPLOAD_CONCURRENCY) {
          const slice = chunk.slice(idx, idx + UPLOAD_CONCURRENCY);
          await Promise.all(
            slice.map(async (item) => {
              // If Storage upload already succeeded on an earlier attempt, skip re-uploading binary
              if (item.uploadedAsset) {
                updateStagedItem(item.localId, {
                  status: "saving",
                  progress: 96,
                  error: undefined,
                });
                readyForDb.push({ item, asset: item.uploadedAsset });
                return;
              }

              try {
                updateStagedItem(item.localId, {
                  status: "compressing",
                  progress: 6,
                  error: undefined,
                });

                let preparedFile: File = item.file;
                if (item.file.type !== "image/gif" && item.file.size > 350 * 1024) {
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

                updateStagedItem(item.localId, { status: "uploading", progress: 12 });

                const formData = new FormData();
                formData.append("file", preparedFile, item.file.name);
                formData.append("kind", "photo");
                formData.append("albumId", albumId);

                const uploaded = await uploadWithProgress(
                  "/api/admin/gallery/upload",
                  formData,
                  token,
                  (pct) => updateStagedItem(item.localId, { progress: pct })
                );

                updateStagedItem(item.localId, {
                  status: "saving",
                  progress: 96,
                  uploadedAsset: uploaded,
                });
                readyForDb.push({ item, asset: uploaded });
              } catch (err) {
                totalFailed++;
                const msg = err instanceof Error ? err.message : "Upload failed.";
                updateStagedItem(item.localId, {
                  status: "error",
                  progress: 0,
                  error: msg,
                });
              }
            })
          );
        }

        // Persist Firestore metadata & only then mark items "done" (100%)
        if (readyForDb.length > 0) {
          try {
            const res = await fetch("/api/admin/gallery/photos", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                albumId,
                photos: readyForDb.map(({ item, asset }) => ({
                  imageUrl: asset.imageUrl,
                  storagePath: asset.storagePath,
                  caption: item.caption.trim(),
                  sizeBytes: asset.sizeBytes,
                  contentType: asset.contentType,
                })),
              }),
            });

            const data = await res.json();
            if (!res.ok) {
              throw new Error(data.error || `Failed to save metadata (HTTP ${res.status}).`);
            }

            readyForDb.forEach(({ item }) => {
              updateStagedItem(item.localId, {
                status: "done",
                progress: 100,
                error: undefined,
              });
            });

            totalSaved += (data.photos || []).length;
            onPhotosAdded(data.photos || [], data.photoCount);
          } catch (dbErr) {
            const dbMsg =
              dbErr instanceof Error
                ? dbErr.message
                : "Uploaded to Storage, but failed saving metadata to Firestore.";
            readyForDb.forEach(({ item }) => {
              totalFailed++;
              updateStagedItem(item.localId, {
                status: "error",
                progress: 0,
                error: dbMsg,
              });
            });
          }
        }
      }

      if (totalSaved > 0) {
        toast.success(
          `Successfully uploaded and saved ${totalSaved} ${
            totalSaved === 1 ? "photo" : "photos"
          }.`
        );
      }
      if (totalFailed > 0) {
        toast.error(
          `${totalFailed} ${totalFailed === 1 ? "photo" : "photos"} failed. Review exact errors and click Retry.`
        );
      }
    } finally {
      setUploading(false);
    }
  };

  const counts = useMemo(() => {
    let pending = 0;
    let active = 0;
    let done = 0;
    let error = 0;
    for (const s of staged) {
      if (s.status === "queued") pending++;
      else if (s.status === "done") done++;
      else if (s.status === "error") error++;
      else active++;
    }
    return { total: staged.length, pending: pending + active, done, error };
  }, [staged]);

  const filteredItems = useMemo(() => {
    if (viewFilter === "all") return staged;
    if (viewFilter === "pending") {
      return staged.filter(
        (s) =>
          s.status === "queued" ||
          s.status === "compressing" ||
          s.status === "uploading" ||
          s.status === "saving"
      );
    }
    if (viewFilter === "done") return staged.filter((s) => s.status === "done");
    return staged.filter((s) => s.status === "error");
  }, [staged, viewFilter]);

  const failedRetryable = staged.filter(
    (s) => s.status === "error" && !s.prevalidationError
  );
  const queuedItems = staged.filter((s) => s.status === "queued");

  return (
    <div className="rounded-3xl bg-[#0C0C12] border border-white/[0.08] p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-primary" />
            Batch Upload Photos
          </h3>
          <p className="text-xs text-white/45 mt-0.5">
            Select or drag &amp; drop as many photos as needed (JPEG, PNG, WebP, GIF, AVIF · max 10 MB per image).
          </p>
        </div>

        {staged.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {failedRetryable.length > 0 && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => void runUploadForItems(failedRetryable)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-bold uppercase tracking-wider text-red-300 flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry Failed ({failedRetryable.length})
              </button>
            )}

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
              Clear List
            </button>

            <button
              type="button"
              disabled={uploading || (queuedItems.length === 0 && failedRetryable.length === 0)}
              onClick={() =>
                void runUploadForItems(
                  queuedItems.length > 0 ? queuedItems : failedRetryable
                )
              }
              className="min-h-[40px] px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Uploading Batch...
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4" />
                  Upload{" "}
                  {queuedItems.length > 0
                    ? `${queuedItems.length} Pending`
                    : `${failedRetryable.length} Failed`}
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
          Images upload in manageable batches to Firebase Storage and update album photo counts live.
        </p>
      </div>

      {/* Status Filter Summary Pills */}
      {staged.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: "all", label: `All (${counts.total})`, activeClass: "bg-white/15 text-white border-white/25" },
              { key: "pending", label: `Pending (${counts.pending})`, activeClass: "bg-primary/20 text-primary border-primary/40" },
              { key: "done", label: `Uploaded (${counts.done})`, activeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40" },
              { key: "error", label: `Failed (${counts.error})`, activeClass: "bg-red-500/20 text-red-300 border-red-500/40" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setViewFilter(tab.key)}
              className={cn(
                "min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer",
                viewFilter === tab.key
                  ? tab.activeClass
                  : "bg-white/[0.03] text-white/55 border-white/10 hover:text-white"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Staged Previews Grid */}
      {filteredItems.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((item) => (
            <div
              key={item.localId}
              className={cn(
                "rounded-2xl bg-[#13131B] border overflow-hidden flex flex-col",
                item.status === "error"
                  ? "border-red-500/40"
                  : item.status === "done"
                    ? "border-emerald-500/35"
                    : "border-white/[0.08]"
              )}
            >
              <div className="relative aspect-[16/10] bg-black overflow-hidden">
                {item.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.previewUrl}
                    alt={item.fileName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-red-400/80 p-3 text-center">
                    <AlertCircle className="w-7 h-7 mb-1" />
                    <span className="text-[11px] font-medium">Preview unavailable</span>
                  </div>
                )}

                {!uploading && (
                  <button
                    type="button"
                    onClick={() => removeStaged(item.localId)}
                    aria-label={`Remove ${item.fileName}`}
                    className="absolute top-2 right-2 p-2 rounded-lg bg-black/75 hover:bg-red-600 text-white border border-white/15 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                <div className="absolute top-2 left-2">
                  {item.status === "done" && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-600/90 text-[10px] font-bold uppercase text-white inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Saved
                    </span>
                  )}
                  {item.status === "queued" && (
                    <span className="px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[10px] font-bold uppercase text-white/80 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Pending
                    </span>
                  )}
                  {item.status === "error" && (
                    <span className="px-2 py-0.5 rounded-md bg-red-600/90 text-[10px] font-bold uppercase text-white inline-flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      Failed
                    </span>
                  )}
                </div>
              </div>

              <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2 text-[11px] text-white/60">
                  <span className="truncate font-semibold text-white/90" title={item.fileName}>
                    {item.fileName}
                  </span>
                  <span className="shrink-0 text-white/45">
                    {(item.file.size / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>

                {item.status !== "done" && !item.prevalidationError && (
                  <input
                    type="text"
                    value={item.caption}
                    disabled={uploading}
                    onChange={(e) =>
                      updateStagedItem(item.localId, { caption: e.target.value })
                    }
                    placeholder="Add caption (optional)..."
                    className="w-full min-h-[38px] bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-primary/60 disabled:opacity-60"
                  />
                )}

                {(item.status === "compressing" ||
                  item.status === "uploading" ||
                  item.status === "saving") && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-white/70">
                      <span>
                        {item.status === "compressing"
                          ? "Optimizing..."
                          : item.status === "uploading"
                            ? "Uploading to Storage..."
                            : "Saving metadata..."}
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
                  <div className="space-y-2 mt-auto">
                    <p className="text-[11px] text-red-400 flex items-start gap-1.5 leading-snug">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span className="break-words">
                        <strong className="text-red-300">{item.fileName}:</strong>{" "}
                        {item.error}
                      </span>
                    </p>
                    {!item.prevalidationError && (
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => void runUploadForItems([item])}
                        className="w-full min-h-[34px] px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-[11px] font-bold uppercase tracking-wider text-red-200 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Retry Upload
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
