"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  DownloadCloud,
  ExternalLink,
  FolderOpen,
  ImageOff,
  Loader2,
  RotateCcw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/contexts/AuthContext";
import { GalleryAlbum, GalleryPhoto } from "@/lib/types/gallery";
import { isValidGoogleDriveUrl } from "@/lib/security/galleryValidation";

interface FetchedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  thumbnailUrl: string;
  folderPath: string;
  alreadyImported: boolean;
}

interface DriveSkippedFile {
  id: string;
  name: string;
  reason: string;
}

interface ImportEntryState {
  status: "idle" | "importing" | "imported" | "duplicate" | "failed";
  error?: string;
}

interface GoogleDriveImportPanelProps {
  album: GalleryAlbum;
  onPhotosImported: (photos: GalleryPhoto[], updatedPhotoCount?: number) => void;
  onAlbumUpdated: (album: GalleryAlbum) => void;
}

const DRIVE_IMPORT_CHUNK = 25;

function DriveCandidateThumb({
  fileId,
  thumbnailUrl,
  alt,
}: {
  fileId: string;
  thumbnailUrl: string;
  alt: string;
}) {
  const { user } = useAuth();
  const [overrideState, setOverrideState] = useState<{
    fileId: string;
    src: string;
    failed: boolean;
  } | null>(null);

  const activeOverride = overrideState?.fileId === fileId ? overrideState : null;
  const src = activeOverride ? activeOverride.src : thumbnailUrl || "";
  const failed = activeOverride ? activeOverride.failed : false;

  const handleFallbackFetch = async () => {
    if (!user || src.startsWith("blob:")) {
      setOverrideState({ fileId, src, failed: true });
      return;
    }
    try {
      const token = await user.getIdToken();
      const res = await fetch(
        `/api/admin/gallery/drive/preview?fileId=${encodeURIComponent(fileId)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) {
        setOverrideState({ fileId, src, failed: true });
        return;
      }
      const blob = await res.blob();
      setOverrideState({ fileId, src: URL.createObjectURL(blob), failed: false });
    } catch {
      setOverrideState({ fileId, src, failed: true });
    }
  };

  if (failed || !src) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#14141C] text-white/25 p-2 text-center">
        <ImageOff className="w-5 h-5 mb-1" />
        <span className="text-[10px] truncate max-w-full">{alt}</span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => {
        if (!src.startsWith("blob:")) {
          void handleFallbackFetch();
        } else {
          setOverrideState({ fileId, src, failed: true });
        }
      }}
      className="w-full h-full object-cover"
    />
  );
}

export function GoogleDriveImportPanel({
  album,
  onPhotosImported,
  onAlbumUpdated,
}: GoogleDriveImportPanelProps) {
  const { user } = useAuth();
  const [driveUrl, setDriveUrl] = useState(album.googleDriveUrl || "");
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [saveLinkToAlbum, setSaveLinkToAlbum] = useState(true);

  const [fetching, setFetching] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [subfoldersScanned, setSubfoldersScanned] = useState(0);
  const [files, setFiles] = useState<FetchedDriveFile[]>([]);
  const [skippedFiles, setSkippedFiles] = useState<DriveSkippedFile[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchFilter, setSearchFilter] = useState("");

  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ processed: 0, total: 0 });
  const [itemStates, setItemStates] = useState<Record<string, ImportEntryState>>({});

  const driveUrlValid = isValidGoogleDriveUrl(driveUrl);

  const handleFetchPhotos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || fetching) return;
    if (!driveUrl.trim() || !driveUrlValid) {
      setFetchError(
        "Please enter a valid Google Drive folder URL (https://drive.google.com/drive/folders/...)."
      );
      return;
    }

    setFetching(true);
    setHasFetched(false);
    setFetchError(null);
    setFiles([]);
    setSkippedFiles([]);
    setItemStates({});
    setSelectedIds(new Set());

    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/admin/gallery/drive/list", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          driveUrl: driveUrl.trim(),
          albumId: album.id,
          includeSubfolders,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to read Google Drive folder.");
      }

      const found: FetchedDriveFile[] = Array.isArray(data.images) ? data.images : [];
      setFolderName(data.folderName || "");
      setSubfoldersScanned(data.subfoldersScanned || 0);
      setFiles(found);
      setSkippedFiles(Array.isArray(data.skipped) ? data.skipped : []);
      setHasFetched(true);

      // Pre-select all images not already imported into this album
      const defaultSelected = new Set(
        found.filter((f) => !f.alreadyImported).map((f) => f.id)
      );
      setSelectedIds(defaultSelected);

      if (saveLinkToAlbum && driveUrl.trim() !== (album.googleDriveUrl || "")) {
        const patchRes = await fetch(`/api/admin/gallery/albums/${album.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ googleDriveUrl: driveUrl.trim() }),
        });
        if (patchRes.ok) {
          const patchData = await patchRes.json();
          if (patchData.album) onAlbumUpdated(patchData.album);
        }
      }

      if (found.length === 0) {
        toast.info(
          `No supported images (JPEG, PNG, WebP, GIF, AVIF) were found in "${
            data.folderName || "Drive Folder"
          }".`
        );
      } else {
        toast.success(
          `Found ${found.length} ${found.length === 1 ? "photo" : "photos"} in "${
            data.folderName || "Drive Folder"
          }".`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to fetch folder.";
      setFetchError(msg);
      toast.error(msg);
    } finally {
      setFetching(false);
    }
  };

  const filteredFiles = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.folderPath.toLowerCase().includes(q)
    );
  }, [files, searchFilter]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    const selectable = filteredFiles.filter((f) => !f.alreadyImported).map((f) => f.id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      selectable.forEach((id) => next.add(id));
      return next;
    });
  };

  const handleDeselectAll = () => {
    setSelectedIds(new Set());
  };

  const runImport = async (targetFiles: FetchedDriveFile[]) => {
    if (!user || importing || targetFiles.length === 0) return;

    setImporting(true);
    setImportProgress({ processed: 0, total: targetFiles.length });

    let importedTotal = 0;
    let failedTotal = 0;
    let duplicateTotal = 0;

    try {
      const token = await user.getIdToken();

      for (let i = 0; i < targetFiles.length; i += DRIVE_IMPORT_CHUNK) {
        const chunk = targetFiles.slice(i, i + DRIVE_IMPORT_CHUNK);

        setItemStates((prev) => {
          const next = { ...prev };
          chunk.forEach((f) => {
            next[f.id] = { status: "importing" };
          });
          return next;
        });

        try {
          const res = await fetch("/api/admin/gallery/drive/import", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              albumId: album.id,
              files: chunk.map((f) => ({
                id: f.id,
                name: f.name,
                mimeType: f.mimeType,
              })),
            }),
          });

          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || `Import failed (HTTP ${res.status}).`);
          }

          const results: Array<{
            id: string;
            name: string;
            status: "imported" | "duplicate" | "failed";
            error?: string;
          }> = Array.isArray(data.results) ? data.results : [];

          setItemStates((prev) => {
            const next = { ...prev };
            for (const r of results) {
              next[r.id] = { status: r.status, error: r.error };
            }
            return next;
          });

          for (const r of results) {
            if (r.status === "imported") importedTotal++;
            else if (r.status === "duplicate") duplicateTotal++;
            else failedTotal++;
          }

          const importedIds = new Set(
            results.filter((r) => r.status === "imported" || r.status === "duplicate").map((r) => r.id)
          );
          if (importedIds.size > 0) {
            setFiles((prev) =>
              prev.map((f) =>
                importedIds.has(f.id) ? { ...f, alreadyImported: true } : f
              )
            );
            setSelectedIds((prev) => {
              const next = new Set(prev);
              importedIds.forEach((id) => next.delete(id));
              return next;
            });
          }

          if (Array.isArray(data.importedPhotos) && data.importedPhotos.length > 0) {
            onPhotosImported(data.importedPhotos, data.photoCount);
          }
        } catch (chunkErr) {
          const msg =
            chunkErr instanceof Error ? chunkErr.message : "Batch import failed.";
          setItemStates((prev) => {
            const next = { ...prev };
            chunk.forEach((f) => {
              next[f.id] = { status: "failed", error: msg };
            });
            return next;
          });
          failedTotal += chunk.length;
        }

        setImportProgress({
          processed: Math.min(targetFiles.length, i + chunk.length),
          total: targetFiles.length,
        });
      }

      if (importedTotal > 0) {
        toast.success(
          `Imported ${importedTotal} ${importedTotal === 1 ? "photo" : "photos"} into "${album.title}".`
        );
      }
      if (duplicateTotal > 0) {
        toast.info(`Skipped ${duplicateTotal} duplicate file(s) already in this album.`);
      }
      if (failedTotal > 0) {
        toast.error(`${failedTotal} file(s) failed to import. Use Retry Failed to try again.`);
      }
    } finally {
      setImporting(false);
    }
  };

  const selectedTargets = files.filter((f) => selectedIds.has(f.id));
  const failedTargets = files.filter((f) => itemStates[f.id]?.status === "failed");

  return (
    <div className="rounded-3xl bg-[#0C0C12] border border-white/[0.08] p-5 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <DownloadCloud className="w-5 h-5 text-primary" />
            Google Drive Folder Import
          </h3>
          <p className="text-xs text-white/45 mt-0.5">
            Paste a public Google Drive folder link (&ldquo;Anyone with the link – Viewer&rdquo;), preview all images, and import photo metadata directly into Firestore (zero Firebase Storage required).
          </p>
        </div>

        {album.googleDriveUrl && (
          <a
            href={album.googleDriveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 self-start sm:self-auto"
          >
            Open Saved Drive Folder
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      {/* Fetch Form */}
      <form onSubmit={handleFetchPhotos} className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <FolderOpen className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="url"
              value={driveUrl}
              onChange={(e) => setDriveUrl(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              aria-label="Google Drive folder URL"
              className={cn(
                "w-full min-h-[44px] bg-[#14141B] border rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none",
                !driveUrlValid && driveUrl
                  ? "border-red-500/60"
                  : "border-white/10 focus:border-primary/60"
              )}
            />
          </div>

          <button
            type="submit"
            disabled={fetching || importing || !driveUrl.trim()}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-xs font-bold uppercase tracking-wider text-white flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer shrink-0"
          >
            {fetching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Scanning Folder...
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                Fetch Photos
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-white/60">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSubfolders}
              onChange={(e) => setIncludeSubfolders(e.target.checked)}
              className="w-4 h-4 rounded accent-purple-600"
            />
            <span>Include subfolders</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={saveLinkToAlbum}
              onChange={(e) => setSaveLinkToAlbum(e.target.checked)}
              className="w-4 h-4 rounded accent-purple-600"
            />
            <span>Save Drive link on album settings</span>
          </label>
        </div>

        {fetchError && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{fetchError}</span>
          </div>
        )}
      </form>

      {/* Fetched Images Selection Area */}
      {files.length > 0 && (
        <div className="space-y-4 pt-4 border-t border-white/[0.08]">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm sm:text-base font-bold text-white">
                {folderName || "Drive Folder"} — Found {files.length}{" "}
                {files.length === 1 ? "photo" : "photos"}
              </h4>
              <p className="text-xs text-white/45">
                Selected: <strong className="text-white">{selectedTargets.length}</strong>
                {subfoldersScanned > 0 && ` · Scanned ${subfoldersScanned} subfolder(s)`}
                {skippedFiles.length > 0 &&
                  ` · Skipped ${skippedFiles.length} unsupported or >10MB file(s)`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter filename..."
                  className="min-h-[38px] bg-[#14141B] border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-primary/60"
                />
              </div>

              <button
                type="button"
                onClick={handleSelectAll}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white cursor-pointer"
              >
                Select All
              </button>

              <button
                type="button"
                onClick={handleDeselectAll}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white/75 cursor-pointer"
              >
                Deselect All
              </button>

              {failedTargets.length > 0 && (
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void runImport(failedTargets)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-bold text-red-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry Failed ({failedTargets.length})
                </button>
              )}

              <button
                type="button"
                disabled={importing || selectedTargets.length === 0}
                onClick={() => void runImport(selectedTargets)}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold uppercase tracking-wider text-white inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {importing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Importing {importProgress.processed}/{importProgress.total}
                  </>
                ) : (
                  <>
                    <DownloadCloud className="w-3.5 h-3.5" />
                    Import Photos ({selectedTargets.length})
                  </>
                )}
              </button>
            </div>
          </div>

          {importing && importProgress.total > 0 && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-white/70">
                <span>Saving verified Google Drive photo metadata to Firestore...</span>
                <span>
                  {importProgress.processed} / {importProgress.total}
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{
                    width: `${Math.round(
                      (importProgress.processed / importProgress.total) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 max-h-[520px] overflow-y-auto pr-1" data-lenis-prevent>
            {filteredFiles.map((file) => {
              const checked = selectedIds.has(file.id);
              const entryState = itemStates[file.id];
              const isDone = file.alreadyImported || entryState?.status === "imported";
              const isFailed = entryState?.status === "failed";

              return (
                <div
                  key={file.id}
                  onClick={() => {
                    if (!importing && !file.alreadyImported) {
                      toggleSelect(file.id);
                    }
                  }}
                  className={cn(
                    "rounded-xl bg-[#13131B] border overflow-hidden flex flex-col transition-all",
                    !file.alreadyImported && "cursor-pointer",
                    isFailed
                      ? "border-red-500/50"
                      : checked
                        ? "border-primary ring-1 ring-primary/40"
                        : "border-white/[0.08] hover:border-white/20"
                  )}
                >
                  <div className="relative aspect-[4/3] bg-black overflow-hidden">
                    <DriveCandidateThumb
                      fileId={file.id}
                      thumbnailUrl={file.thumbnailUrl}
                      alt={file.name}
                    />

                    <div className="absolute top-2 right-2">
                      {isDone ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-600/90 text-[10px] font-bold text-white inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          In Album
                        </span>
                      ) : entryState?.status === "importing" ? (
                        <span className="p-1.5 rounded-md bg-black/75 text-primary inline-flex">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        </span>
                      ) : (
                        <span
                          className={cn(
                            "w-5 h-5 rounded-md border flex items-center justify-center transition-colors",
                            checked
                              ? "bg-primary border-primary text-white"
                              : "bg-black/65 border-white/30 text-transparent"
                          )}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-2.5 space-y-1">
                    <p className="text-[11px] font-medium text-white truncate" title={file.name}>
                      {file.name}
                    </p>
                    <p className="text-[10px] text-white/40 truncate">
                      {file.folderPath ? `${file.folderPath} · ` : ""}
                      {file.sizeBytes > 0
                        ? `${(file.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
                        : file.mimeType.replace("image/", "").toUpperCase()}
                    </p>
                    {isFailed && entryState?.error && (
                      <p className="text-[10px] text-red-400 leading-tight break-words">
                        {entryState.error}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {skippedFiles.length > 0 && (
            <details className="rounded-xl bg-white/[0.02] border border-white/10 p-3 text-xs text-white/60">
              <summary className="cursor-pointer font-semibold text-white/80">
                Skipped {skippedFiles.length} unsupported or oversized file(s)
              </summary>
              <ul className="mt-2 space-y-1 max-h-36 overflow-y-auto text-[11px]">
                {skippedFiles.map((s) => (
                  <li key={s.id} className="flex justify-between gap-2">
                    <span className="truncate text-white/75">{s.name}</span>
                    <span className="text-amber-300 shrink-0">{s.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {hasFetched && !fetching && !fetchError && files.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center space-y-2">
          <FolderOpen className="w-9 h-9 text-white/25 mx-auto" />
          <h4 className="text-sm font-bold text-white">
            No supported images found in &ldquo;{folderName || "Drive Folder"}&rdquo;
          </h4>
          <p className="text-xs text-white/45 max-w-md mx-auto">
            Only JPEG, PNG, WebP, GIF, and AVIF images up to 10 MB are supported.
            {skippedFiles.length > 0
              ? ` (${skippedFiles.length} unsupported or oversized file(s) were skipped.)`
              : " Ensure the folder is shared publicly and contains image files."}
          </p>
        </div>
      )}
    </div>
  );
}
