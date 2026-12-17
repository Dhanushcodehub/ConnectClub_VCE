export const GALLERY_CATEGORIES = [
  "Workshops",
  "Hackathons",
  "Guest Talks",
  "Competitions",
  "Team Moments",
] as const;

export type GalleryCategory = (typeof GALLERY_CATEGORIES)[number];

export const GALLERY_ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

export const GALLERY_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface GalleryAlbum {
  id: string;
  title: string;
  slug: string;
  description: string;
  category: string;
  eventDate: string;
  eventDateMs: number;
  eventId?: string | null;
  coverImage: string;
  coverStoragePath?: string;
  googleDriveUrl?: string | null;
  published: boolean;
  photoCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GalleryPhoto {
  id: string;
  albumId: string;
  imageUrl: string;
  storagePath: string;
  caption: string;
  order: number;
  published: boolean;
  driveFileId?: string | null;
  fileName?: string;
  mimeType?: string;
  source?: string;
  sizeBytes?: number;
  contentType?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ShowcaseGalleryPhoto extends GalleryPhoto {
  albumTitle: string;
  albumSlug: string;
  albumCategory: string;
  googleDriveUrl?: string | null;
}

export const DRIVE_FILE_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

export function normalizeGalleryMimeType(rawMime: string | undefined | null): string {
  const mime = (rawMime || "").toLowerCase().trim();
  if (mime === "image/jpg") return "image/jpeg";
  return mime;
}

export function buildDriveImageProxyUrl(driveFileId: string): string {
  return `/api/gallery/drive-image/${encodeURIComponent(driveFileId.trim())}`;
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugifyAlbumTitle(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
}

export function isValidSlug(slug: string): boolean {
  return slug.length >= 2 && slug.length <= 100 && SLUG_PATTERN.test(slug);
}

export function parseEventDateMs(dateStr: string | undefined | null): number {
  if (!dateStr || typeof dateStr !== "string") return 0;
  const trimmed = dateStr.trim();
  if (!trimmed) return 0;
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) return parsed;
  // Handle date ranges like "Sep 20 - Oct 10, 2026" by extracting first date + year
  const rangeMatch = trimmed.match(/^([A-Za-z]+\s+\d{1,2})\s*[-–]\s*[A-Za-z]+\s+\d{1,2},?\s*(\d{4})/);
  if (rangeMatch) {
    const fallback = Date.parse(`${rangeMatch[1]}, ${rangeMatch[2]}`);
    if (!Number.isNaN(fallback)) return fallback;
  }
  return 0;
}

export function formatGalleryDate(dateStr: string | undefined | null): string {
  if (!dateStr || typeof dateStr !== "string") return "Date TBA";
  const trimmed = dateStr.trim();
  if (!trimmed) return "Date TBA";
  // Format ISO YYYY-MM-DD cleanly
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [year, month, day] = trimmed.split("-").map(Number);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
    }
  }
  return trimmed;
}

export function validateGalleryImageMeta(file: {
  type?: string;
  size?: number;
  name?: string;
}): { valid: boolean; error?: string } {
  const mime = (file.type || "").toLowerCase().trim();
  if (!GALLERY_ALLOWED_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      error: "Only JPEG, PNG, WebP, GIF, and AVIF images are allowed.",
    };
  }
  const size = typeof file.size === "number" ? file.size : 0;
  if (size <= 0) {
    return { valid: false, error: "File cannot be empty." };
  }
  if (size > GALLERY_MAX_FILE_BYTES) {
    return { valid: false, error: "Image exceeds the 10 MB maximum file size." };
  }
  return { valid: true };
}
