"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Archive,
  Calendar,
  DownloadCloud,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  FolderPlus,
  Images,
  Link2,
  Loader2,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/contexts/AuthContext";
import {
  formatGalleryDate,
  GALLERY_CATEGORIES,
  GalleryAlbum,
} from "@/lib/types/gallery";
import { SafeGalleryImage } from "@/components/gallery/SafeGalleryImage";
import { AdminPhotoThumb } from "@/components/admin/gallery/AdminPhotoThumb";
import { AlbumFormModal, EventOption } from "@/components/admin/gallery/AlbumFormModal";
import { AdminAlbumWorkspace } from "@/components/admin/gallery/AdminAlbumWorkspace";
import { GoogleDriveImportPanel } from "@/components/admin/gallery/GoogleDriveImportPanel";
import { PublishedPhotosPanel } from "@/components/admin/gallery/PublishedPhotosPanel";

type GalleryAdminTab = "albums" | "drive-import" | "published-photos";

interface LegacyMediaItem {
  id: string;
  src: string;
  alt?: string;
  category?: string;
  album?: string;
}

function extractDriveFileId(url: string): string | null {
  const m = url.match(/^\/api\/gallery\/drive-image\/([A-Za-z0-9_-]{8,})/);
  return m?.[1] ?? null;
}

export default function AdminGalleryPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<GalleryAdminTab>("albums");
  const [albums, setAlbums] = useState<GalleryAlbum[]>([]);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [legacyCount, setLegacyCount] = useState(0);
  const [legacyItems, setLegacyItems] = useState<LegacyMediaItem[]>([]);
  const [showLegacy, setShowLegacy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("All");

  const [selectedAlbumId, setSelectedAlbumId] = useState<string>("");
  const [managingAlbumId, setManagingAlbumId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<GalleryAlbum | null>(null);
  const [togglingAlbumId, setTogglingAlbumId] = useState<string | null>(null);
  const [deleteTargetAlbum, setDeleteTargetAlbum] = useState<GalleryAlbum | null>(null);
  const [deletingAlbum, setDeletingAlbum] = useState(false);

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
        if (!res.ok) throw new Error(data.error || "Failed to load gallery albums.");
        return data;
      })
      .then((data) => {
        if (!active) return;
        const loadedAlbums: GalleryAlbum[] = data.albums || [];
        setAlbums(loadedAlbums);
        setEvents(data.events || []);
        setLegacyCount(data.legacyMediaCount || 0);
        if (loadedAlbums.length > 0) {
          setSelectedAlbumId((prev) => prev || loadedAlbums[0].id);
        }
      })
      .catch((err) => {
        if (active) {
          toast.error(err instanceof Error ? err.message : "Failed to load albums.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  const handleLoadLegacy = async () => {
    if (!user) return;
    if (showLegacy) {
      setShowLegacy(false);
      return;
    }
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/admin/gallery/legacy", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load legacy media.");
      setLegacyItems(data.items || []);
      setShowLegacy(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load legacy media.");
    }
  };

  const handleToggleAlbumVisibility = async (album: GalleryAlbum) => {
    if (!user || togglingAlbumId) return;
    setTogglingAlbumId(album.id);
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
      if (!res.ok) throw new Error(data.error || "Failed to update visibility.");
      setAlbums((prev) => prev.map((a) => (a.id === album.id ? data.album : a)));
      toast.success(
        data.album.published
          ? `"${album.title}" is now Public.`
          : `"${album.title}" is now Hidden (Draft).`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Visibility update failed.");
    } finally {
      setTogglingAlbumId(null);
    }
  };

  const confirmDeleteAlbum = async () => {
    if (!user || !deleteTargetAlbum || deletingAlbum) return;
    setDeletingAlbum(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/admin/gallery/albums/${deleteTargetAlbum.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete album.");

      const remaining = albums.filter((a) => a.id !== deleteTargetAlbum.id);
      setAlbums(remaining);
      if (managingAlbumId === deleteTargetAlbum.id) {
        setManagingAlbumId(null);
      }
      if (selectedAlbumId === deleteTargetAlbum.id) {
        setSelectedAlbumId(remaining[0]?.id || "");
      }
      toast.success(`Deleted "${deleteTargetAlbum.title}" metadata from Firestore.`);
      setDeleteTargetAlbum(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Album deletion failed.");
    } finally {
      setDeletingAlbum(false);
    }
  };

  const managingAlbum = useMemo(
    () => albums.find((a) => a.id === managingAlbumId) || null,
    [albums, managingAlbumId]
  );

  const selectedAlbum = useMemo(
    () => albums.find((a) => a.id === selectedAlbumId) || albums[0] || null,
    [albums, selectedAlbumId]
  );

  const filteredAlbums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return albums.filter((album) => {
      const matchesSearch =
        !q ||
        album.title.toLowerCase().includes(q) ||
        album.slug.toLowerCase().includes(q) ||
        album.description.toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "published" && album.published) ||
        (statusFilter === "draft" && !album.published);
      const matchesCategory =
        categoryFilter === "All" ||
        album.category.toLowerCase() === categoryFilter.toLowerCase();
      return matchesSearch && matchesStatus && matchesCategory;
    });
  }, [albums, searchQuery, statusFilter, categoryFilter]);

  const stats = useMemo(() => {
    const publishedCount = albums.filter((a) => a.published).length;
    const totalPhotos = albums.reduce((s, a) => s + (a.photoCount || 0), 0);
    return {
      total: albums.length,
      published: publishedCount,
      drafts: albums.length - publishedCount,
      photos: totalPhotos,
    };
  }, [albums]);

  const renderAlbumSelectorCard = (subtitle: string) => (
    <div className="rounded-3xl bg-[#0C0C12] border border-white/[0.08] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="space-y-1 flex-1 min-w-0">
        <label
          htmlFor="target-album-select"
          className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Step 1 — Choose Target Event Album
        </label>
        <p className="text-xs text-white/50">{subtitle}</p>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 md:w-[440px]">
        <select
          id="target-album-select"
          value={selectedAlbum?.id || ""}
          onChange={(e) => setSelectedAlbumId(e.target.value)}
          disabled={albums.length === 0}
          className="flex-1 min-h-[44px] bg-[#14141B] border border-white/10 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-primary/60"
        >
          {albums.length === 0 ? (
            <option value="">No albums created yet</option>
          ) : (
            albums.map((alb) => (
              <option key={alb.id} value={alb.id}>
                {alb.title} ({alb.photoCount} photos ·{" "}
                {alb.published ? "Public" : "Draft"})
              </option>
            ))
          )}
        </select>

        <button
          type="button"
          onClick={() => {
            setEditingAlbum(null);
            setModalOpen(true);
          }}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/15 text-xs font-bold uppercase tracking-wider text-white inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
        >
          <FolderPlus className="w-4 h-4 text-primary" />
          New Album
        </button>
      </div>
    </div>
  );

  return (
    <div className="pb-16 min-h-full">
      {/* Header + Simplified 3-Section Navigation */}
      <header className="px-4 sm:px-8 pt-5 pb-0 border-b border-white/[0.06] sticky top-0 bg-[#0A0B14]/95 backdrop-blur-xl z-20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Gallery Management
            </h1>
            <p className="text-xs text-white/45 mt-0.5">
              Powered by Google Drive &amp; Firestore (Firebase Spark friendly — zero Firebase Storage usage).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {legacyCount > 0 && (
              <button
                type="button"
                onClick={handleLoadLegacy}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white/80 flex items-center gap-2 cursor-pointer"
              >
                <Archive className="w-4 h-4 text-white/60" />
                Legacy Media ({legacyCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingAlbum(null);
                setModalOpen(true);
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2 shadow-[0_0_20px_rgba(147,51,234,0.35)] transition-all cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
              New Album
            </button>
          </div>
        </div>

        {/* 3 Clear Beginner-Friendly Sections: Albums, Google Drive Import, Published Photos */}
        <nav
          aria-label="Gallery Management Sections"
          className="flex items-center gap-2 overflow-x-auto pb-3 scrollbar-hide"
        >
          {(
            [
              { id: "albums", label: "Albums", icon: Images },
              { id: "drive-import", label: "Google Drive Import", icon: DownloadCloud },
              { id: "published-photos", label: "Published Photos", icon: Sparkles },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id !== "albums") {
                    setManagingAlbumId(null);
                  }
                }}
                className={cn(
                  "min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border inline-flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer",
                  active
                    ? "bg-primary text-white border-primary shadow-[0_0_16px_rgba(147,51,234,0.35)]"
                    : "bg-white/[0.03] text-white/60 hover:text-white hover:bg-white/[0.07] border-white/10"
                )}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-28 text-white/40">
            <Loader2 className="w-8 h-8 animate-spin text-primary mb-3" />
            <p className="text-sm">Loading gallery albums...</p>
          </div>
        ) : activeTab === "drive-import" ? (
          <>
            {renderAlbumSelectorCard(
              "Choose the event album where imported Google Drive photos should be saved."
            )}

            {selectedAlbum ? (
              <GoogleDriveImportPanel
                key={selectedAlbum.id}
                album={selectedAlbum}
                onPhotosImported={(importedPhotos, updatedPhotoCount) => {
                  setAlbums((prev) =>
                    prev.map((a) =>
                      a.id === selectedAlbum.id
                        ? {
                            ...a,
                            photoCount:
                              typeof updatedPhotoCount === "number"
                                ? updatedPhotoCount
                                : a.photoCount + importedPhotos.length,
                            coverImage:
                              a.coverImage || importedPhotos[0]?.imageUrl || "",
                          }
                        : a
                    )
                  );
                }}
                onAlbumUpdated={(updated) => {
                  setAlbums((prev) =>
                    prev.map((a) => (a.id === updated.id ? updated : a))
                  );
                }}
              />
            ) : (
              <div className="rounded-3xl bg-[#0C0C12] border border-dashed border-white/10 p-12 text-center space-y-4">
                <DownloadCloud className="w-12 h-12 text-white/20 mx-auto" />
                <p className="text-sm text-white/60">
                  Create an event album first to import photos from Google Drive.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAlbum(null);
                    setModalOpen(true);
                  }}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-primary text-xs font-bold uppercase tracking-wider text-white inline-flex items-center gap-2 cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4" />
                  Create Event Album
                </button>
              </div>
            )}
          </>
        ) : activeTab === "published-photos" ? (
          <PublishedPhotosPanel
            albums={albums}
            initialAlbumId={selectedAlbumId}
            onAlbumUpdated={(updated) => {
              setAlbums((prev) =>
                prev.map((a) => (a.id === updated.id ? updated : a))
              );
            }}
            onJumpToImport={(albumId) => {
              setSelectedAlbumId(albumId);
              setActiveTab("drive-import");
            }}
          />
        ) : managingAlbum ? (
          <AdminAlbumWorkspace
            album={managingAlbum}
            onBack={() => setManagingAlbumId(null)}
            onEditAlbum={(alb) => {
              setEditingAlbum(alb);
              setModalOpen(true);
            }}
            onAlbumUpdated={(updated) => {
              setAlbums((prev) =>
                prev.map((a) => (a.id === updated.id ? updated : a))
              );
            }}
            onRequestDeleteAlbum={(alb) => setDeleteTargetAlbum(alb)}
            onOpenDriveImport={(alb) => {
              setSelectedAlbumId(alb.id);
              setManagingAlbumId(null);
              setActiveTab("drive-import");
            }}
          />
        ) : (
          <>
            {/* Summary Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
              {[
                { label: "Total Albums", value: stats.total, accent: "text-white" },
                { label: "Published", value: stats.published, accent: "text-emerald-400" },
                { label: "Hidden Drafts", value: stats.drafts, accent: "text-amber-400" },
                { label: "Total Photos", value: stats.photos, accent: "text-primary" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl bg-[#0C0C12] border border-white/[0.08] p-4 sm:p-5"
                >
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">
                    {stat.label}
                  </p>
                  <p className={cn("text-2xl sm:text-3xl font-black mt-1", stat.accent)}>
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Filters Bar */}
            <div className="rounded-2xl bg-[#0C0C12] border border-white/[0.08] p-4 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search albums by event name or slug..."
                  className="w-full min-h-[42px] bg-[#14141B] border border-white/10 rounded-xl pl-10 pr-4 py-2 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-primary/60"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(["all", "published", "draft"] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={cn(
                      "min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors cursor-pointer",
                      statusFilter === status
                        ? "bg-primary text-white border-primary"
                        : "bg-white/[0.03] text-white/55 border-white/10 hover:text-white"
                    )}
                  >
                    {status === "all" ? "All Status" : status}
                  </button>
                ))}

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter by category"
                  className="min-h-[38px] bg-[#14141B] border border-white/10 rounded-xl px-3 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-primary/60"
                >
                  <option value="All">All Categories</option>
                  {GALLERY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Legacy Media Drawer */}
            {showLegacy && (
              <div className="rounded-3xl bg-[#0C0C12] border border-white/[0.08] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Legacy Media Archive (`gallery_media`)
                    </h2>
                    <p className="text-xs text-white/45">
                      Preserved read-only reference of previously saved flat gallery items.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLegacy(false)}
                    className="text-xs font-semibold text-white/60 hover:text-white cursor-pointer"
                  >
                    Hide
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                  {legacyItems.map((item) => (
                    <div
                      key={item.id}
                      className="relative aspect-square rounded-xl overflow-hidden bg-black border border-white/10"
                    >
                      <SafeGalleryImage
                        src={item.src}
                        alt={item.alt || "Legacy photo"}
                        sizes="200px"
                        className="object-cover"
                      />
                      <div className="absolute bottom-0 inset-x-0 bg-black/75 px-2 py-1 text-[10px] text-white/80 truncate">
                        {item.album || item.category || "Legacy"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Albums Grid */}
            {filteredAlbums.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 px-6 text-center rounded-3xl border border-dashed border-white/10 bg-[#0C0C12]">
                <Images className="w-12 h-12 text-white/20 mb-3" />
                <h2 className="text-base sm:text-lg font-bold text-white mb-1">
                  {albums.length === 0
                    ? "No event albums created yet"
                    : "No albums match your filter"}
                </h2>
                <p className="text-xs sm:text-sm text-white/45 max-w-md mb-5">
                  Create your first event album to start importing event photography from Google Drive.
                </p>
                {albums.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAlbum(null);
                      setModalOpen(true);
                    }}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2 cursor-pointer"
                  >
                    <FolderPlus className="w-4 h-4" />
                    Create First Album
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredAlbums.map((album) => (
                  <div
                    key={album.id}
                    className="rounded-2xl bg-[#0C0C12] border border-white/[0.08] hover:border-white/20 overflow-hidden flex flex-col transition-all"
                  >
                    <div
                      onClick={() => setManagingAlbumId(album.id)}
                      className="relative aspect-[16/10] bg-[#14141B] cursor-pointer group overflow-hidden"
                    >
                      <AdminPhotoThumb
                        src={album.coverImage}
                        driveFileId={extractDriveFileId(album.coverImage)}
                        published={album.published}
                        alt={album.title}
                        sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />

                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-10">
                        <span
                          className={
                            album.published
                              ? "px-2.5 py-1 rounded-full bg-emerald-500/20 backdrop-blur-md border border-emerald-500/40 text-[10px] font-bold uppercase tracking-wider text-emerald-300"
                              : "px-2.5 py-1 rounded-full bg-amber-500/20 backdrop-blur-md border border-amber-500/40 text-[10px] font-bold uppercase tracking-wider text-amber-300"
                          }
                        >
                          {album.published ? "Public" : "Draft"}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white flex items-center gap-1.5">
                          <Images className="w-3.5 h-3.5 text-primary" />
                          {album.photoCount}
                        </span>
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col">
                      <div className="flex items-center justify-between gap-2 text-xs text-white/45 mb-2">
                        <span className="font-semibold text-primary">{album.category}</span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {formatGalleryDate(album.eventDate)}
                        </span>
                      </div>

                      <h3 className="text-lg font-bold text-white mb-1 line-clamp-1">
                        {album.title}
                      </h3>
                      <p className="text-xs font-mono text-white/35 mb-2.5 truncate">
                        /gallery/{album.slug}
                      </p>
                      <p className="text-xs text-white/55 line-clamp-2 mb-3 flex-1">
                        {album.description || "No description provided."}
                      </p>

                      {album.googleDriveUrl && (
                        <a
                          href={album.googleDriveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-semibold text-emerald-300 hover:underline inline-flex items-center gap-1 mb-3 w-fit"
                        >
                          <Link2 className="w-3 h-3" />
                          Drive Folder Linked
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}

                      {/* Direct Workflow Shortcuts */}
                      <div className="grid grid-cols-2 gap-2 mb-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAlbumId(album.id);
                            setActiveTab("drive-import");
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-[11px] font-bold text-emerald-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <DownloadCloud className="w-3.5 h-3.5 text-emerald-400" />
                          Drive Import
                        </button>
                        <button
                          type="button"
                          onClick={() => setManagingAlbumId(album.id)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/30 text-[11px] font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Images className="w-3.5 h-3.5 text-primary" />
                          Manage Photos
                        </button>
                      </div>

                      <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={togglingAlbumId === album.id}
                          onClick={() => handleToggleAlbumVisibility(album)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white/80 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {togglingAlbumId === album.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : album.published ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5 text-amber-300" />
                              Hide
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5 text-emerald-300" />
                              Publish
                            </>
                          )}
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAlbum(album);
                              setModalOpen(true);
                            }}
                            title="Edit album"
                            aria-label="Edit album"
                            className="min-w-[36px] min-h-[36px] rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-white/75 flex items-center justify-center cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          {album.published && (
                            <Link
                              href={`/gallery/${album.slug}`}
                              target="_blank"
                              title="Open public album"
                              aria-label="Open public album"
                              className="min-w-[36px] min-h-[36px] rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-white/75 flex items-center justify-center"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </Link>
                          )}

                          <button
                            type="button"
                            onClick={() => setDeleteTargetAlbum(album)}
                            title="Delete album"
                            aria-label="Delete album"
                            className="min-w-[36px] min-h-[36px] rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Create / Edit Album Modal */}
      {modalOpen && (
        <AlbumFormModal
          key={editingAlbum?.id || "new-album"}
          open={modalOpen}
          editingAlbum={editingAlbum}
          events={events}
          onClose={() => setModalOpen(false)}
          onSaved={(saved) => {
            setAlbums((prev) => {
              const exists = prev.some((a) => a.id === saved.id);
              if (exists) {
                return prev.map((a) => (a.id === saved.id ? saved : a));
              }
              return [saved, ...prev];
            });
            setSelectedAlbumId(saved.id);
          }}
        />
      )}

      {/* Delete Album Confirmation Modal */}
      {deleteTargetAlbum && (
        <div
          className="fixed inset-0 z-[9995] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          onClick={() => !deletingAlbum && setDeleteTargetAlbum(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#0C0C12] border border-white/10 p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-white">Delete Event Album?</h3>
            <p className="text-sm text-white/60 leading-relaxed">
              Are you sure you want to delete{" "}
              <span className="font-semibold text-white">
                {deleteTargetAlbum.title}
              </span>
              ? This will remove all{" "}
              <span className="font-semibold text-white">
                {deleteTargetAlbum.photoCount}
              </span>{" "}
              imported photo metadata records from Firestore while keeping your original files in Google Drive untouched.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingAlbum}
                onClick={() => setDeleteTargetAlbum(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-xs font-semibold text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAlbum}
                onClick={confirmDeleteAlbum}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold uppercase tracking-wider text-white flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {deletingAlbum && <Loader2 className="w-4 h-4 animate-spin" />}
                Delete Album
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
