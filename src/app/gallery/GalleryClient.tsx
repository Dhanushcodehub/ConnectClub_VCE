"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpDown,
  Calendar,
  Camera,
  Images,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { fadeUp, staggerContainer } from "@/lib/animations";
import {
  formatGalleryDate,
  GALLERY_CATEGORIES,
  GalleryAlbum,
} from "@/lib/types/gallery";
import { SafeGalleryImage } from "@/components/gallery/SafeGalleryImage";

type CategoryFilter = "All" | (typeof GALLERY_CATEGORIES)[number];
type SortOption = "latest" | "oldest";

const FILTER_CATEGORIES: CategoryFilter[] = ["All", ...GALLERY_CATEGORIES];

export default function GalleryClient({
  initialAlbums,
}: {
  initialAlbums: GalleryAlbum[];
}) {
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("latest");

  const filteredAlbums = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();

    return initialAlbums
      .filter((album) => {
        if (!album.published) return false;
        const matchesCat =
          activeCategory === "All" ||
          album.category.toLowerCase() === activeCategory.toLowerCase();
        const matchesSearch =
          !queryLower ||
          album.title.toLowerCase().includes(queryLower) ||
          album.description.toLowerCase().includes(queryLower) ||
          album.category.toLowerCase().includes(queryLower);
        return matchesCat && matchesSearch;
      })
      .sort((a, b) => {
        const msA = a.eventDateMs || Date.parse(a.createdAt) || 0;
        const msB = b.eventDateMs || Date.parse(b.createdAt) || 0;
        return sortBy === "oldest" ? msA - msB : msB - msA;
      });
  }, [initialAlbums, activeCategory, searchQuery, sortBy]);

  const totalPhotos = useMemo(
    () => initialAlbums.reduce((sum, a) => sum + (a.photoCount || 0), 0),
    [initialAlbums]
  );

  const hasFilters = activeCategory !== "All" || searchQuery.trim().length > 0;

  return (
    <div className="w-full min-h-screen pt-28 pb-24 sm:pt-36 md:pt-44 md:pb-32 overflow-x-clip">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* ── Hero Header ─────────────────────────────────────────────── */}
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="mb-10 sm:mb-14"
        >
          <motion.div variants={fadeUp}>
            <div className="flex items-center gap-3 mb-4">
              <span className="w-8 h-[2px] bg-primary rounded-full" />
              <span className="text-label text-primary font-bold uppercase tracking-[0.2em]">
                Connect Moments
              </span>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div>
                <h1 className="text-h1 font-black text-white uppercase tracking-tight mb-4">
                  Event <span className="text-highlight">Gallery</span>
                </h1>
                <p className="text-body text-white/55 max-w-2xl">
                  Explore curated visual albums from Connect Club events — from
                  high-energy hackathons and hands-on workshops to guest talks
                  and unforgettable community moments.
                </p>
              </div>

              {initialAlbums.length > 0 && (
                <div className="flex items-center gap-3 self-start lg:self-end shrink-0">
                  <div className="px-4 py-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] backdrop-blur-md flex items-center gap-2.5">
                    <Images className="w-4 h-4 text-primary" />
                    <span className="text-xs font-bold text-white">
                      {initialAlbums.length}{" "}
                      <span className="text-white/50 font-medium">
                        {initialAlbums.length === 1 ? "Album" : "Albums"}
                      </span>
                    </span>
                  </div>
                  <div className="px-4 py-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] backdrop-blur-md flex items-center gap-2.5">
                    <Camera className="w-4 h-4 text-secondary" />
                    <span className="text-xs font-bold text-white">
                      {totalPhotos}{" "}
                      <span className="text-white/50 font-medium">
                        {totalPhotos === 1 ? "Photo" : "Photos"}
                      </span>
                    </span>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>

        {/* ── Search, Category Filters & Sort Controls ────────────────── */}
        <div className="mb-10 space-y-4">
          <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
            {/* Search by event name */}
            <div className="relative w-full md:max-w-sm">
              <Search className="w-4 h-4 text-white/40 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search event albums..."
                aria-label="Search event albums"
                className="w-full min-h-[44px] bg-[#0C0C12]/80 border border-white/[0.08] rounded-xl pl-11 pr-10 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-primary/60 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Sort Latest / Oldest */}
            <div className="flex items-center gap-2 self-start md:self-auto">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                <span className="px-2.5 text-[11px] font-bold uppercase tracking-wider text-white/40 hidden sm:inline-flex items-center gap-1.5">
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  Sort
                </span>
                <button
                  type="button"
                  onClick={() => setSortBy("latest")}
                  className={cn(
                    "min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer",
                    sortBy === "latest"
                      ? "bg-primary text-white shadow-[0_0_16px_rgba(147,51,234,0.4)]"
                      : "text-white/55 hover:text-white hover:bg-white/[0.06]"
                  )}
                >
                  Latest
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy("oldest")}
                  className={cn(
                    "min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer",
                    sortBy === "oldest"
                      ? "bg-primary text-white shadow-[0_0_16px_rgba(147,51,234,0.4)]"
                      : "text-white/55 hover:text-white hover:bg-white/[0.06]"
                  )}
                >
                  Oldest
                </button>
              </div>
            </div>
          </div>

          {/* Category Chips */}
          <div className="flex flex-wrap gap-2">
            {FILTER_CATEGORIES.map((category) => {
              const active = activeCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setActiveCategory(category)}
                  className={cn(
                    "min-h-[40px] px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-all duration-300 border whitespace-nowrap cursor-pointer",
                    active
                      ? "bg-primary text-white border-primary shadow-[0_0_20px_rgba(147,51,234,0.4)]"
                      : "bg-white/[0.03] text-white/55 hover:bg-white/[0.07] hover:text-white border-white/[0.08] hover:border-white/20"
                  )}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Albums Grid / Clean Empty State ─────────────────────────── */}
        {filteredAlbums.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center justify-center text-center py-20 sm:py-28 px-6 rounded-3xl border border-dashed border-white/10 bg-[#0C0C12]/60 backdrop-blur-md"
          >
            <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mb-5">
              <Sparkles className="w-7 h-7 text-primary" />
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white mb-2">
              {hasFilters
                ? "No event albums match your filters"
                : "No photo albums available yet"}
            </h2>
            <p className="text-sm text-white/45 max-w-md mb-6">
              {hasFilters
                ? "Try clearing your search term or switching to another event category."
                : "Our event photographers are curating albums from recent sessions. Check back soon!"}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setActiveCategory("All");
                  setSearchQuery("");
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/15 text-xs font-bold uppercase tracking-wider text-white transition-all cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-7">
            {filteredAlbums.map((album, index) => (
              <motion.article
                key={album.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.45,
                  delay: Math.min(index * 0.05, 0.3),
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                <Link
                  href={`/gallery/${album.slug}`}
                  className="group flex flex-col h-full rounded-2xl overflow-hidden bg-[#0C0C12]/90 border border-white/[0.08] hover:border-primary/45 transition-all duration-300 shadow-[0_10px_35px_-12px_rgba(0,0,0,0.6)] hover:shadow-[0_20px_50px_-15px_rgba(147,51,234,0.28)]"
                >
                  {/* Album Cover */}
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#12121A]">
                    <SafeGalleryImage
                      src={album.coverImage}
                      alt={album.title}
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      priority={index < 3}
                      className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0C0C12] via-black/20 to-transparent opacity-80" />

                    {/* Top badges */}
                    <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2 z-10">
                      <span className="px-3 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-[10px] font-bold uppercase tracking-wider text-primary">
                        {album.category}
                      </span>
                      <span className="px-3 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white flex items-center gap-1.5">
                        <Images className="w-3.5 h-3.5 text-secondary" />
                        {album.photoCount}{" "}
                        {album.photoCount === 1 ? "Photo" : "Photos"}
                      </span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-col flex-1 p-5 sm:p-6">
                    <div className="flex items-center gap-2 text-xs text-white/45 font-medium mb-2.5">
                      <Calendar className="w-3.5 h-3.5 text-primary/80 shrink-0" />
                      <span>{formatGalleryDate(album.eventDate)}</span>
                    </div>

                    <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight leading-snug mb-2 group-hover:text-secondary transition-colors line-clamp-2">
                      {album.title}
                    </h2>

                    <p className="text-sm text-white/55 leading-relaxed line-clamp-2 mb-5 flex-1">
                      {album.description ||
                        "Highlights and captured moments from this Connect Club event."}
                    </p>

                    <div className="pt-4 border-t border-white/[0.06] flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-white group-hover:text-primary transition-colors">
                        View Gallery
                      </span>
                      <span className="w-9 h-9 rounded-full bg-white/[0.05] group-hover:bg-primary border border-white/10 group-hover:border-primary flex items-center justify-center transition-all duration-300">
                        <ArrowRight className="w-4 h-4 text-white/75 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                      </span>
                    </div>
                  </div>
                </Link>
              </motion.article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
