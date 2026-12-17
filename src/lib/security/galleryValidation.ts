import { getSafeMediaUrl } from "@/lib/security/sanitizeUrl";
import {
  GALLERY_ALLOWED_MIME_TYPES,
  GALLERY_MAX_FILE_BYTES,
  isValidSlug,
  slugifyAlbumTitle,
} from "@/lib/types/gallery";

export function hasValidImageMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 12) return false;
  if (mime === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/png") {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (mime === "image/gif") {
    const hdr = buf.subarray(0, 6).toString("ascii");
    return hdr === "GIF87a" || hdr === "GIF89a";
  }
  if (mime === "image/webp") {
    return (
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (mime === "image/avif") {
    return buf.subarray(4, 8).toString("ascii") === "ftyp";
  }
  return false;
}

export function extensionForMime(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/avif":
      return "avif";
    default:
      return "bin";
  }
}

export function sanitizeStoragePath(path: unknown): string {
  if (typeof path !== "string") return "";
  const cleaned = path.trim().replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..") || !cleaned.startsWith("gallery/")) {
    return "";
  }
  return cleaned;
}

const VALID_DRIVE_HOSTS = new Set(["drive.google.com", "docs.google.com"]);

/**
 * Validates an optional Google Drive sharing link (folders, files, or open/folderview IDs).
 * Empty strings are permitted since Google Drive is optional.
 */
export function isValidGoogleDriveUrl(rawUrl: unknown): boolean {
  if (rawUrl === undefined || rawUrl === null) return true;
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  if (trimmed.length > 2048) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!VALID_DRIVE_HOSTS.has(host)) return false;

    const path = parsed.pathname;
    if (/^\/drive\/(?:u\/\d+\/)?folders\/[A-Za-z0-9_-]{8,}/.test(path)) {
      return true;
    }
    if (/^\/file\/d\/[A-Za-z0-9_-]{8,}/.test(path)) {
      return true;
    }
    if (/^\/(?:open|folderview)\b/.test(path)) {
      const idParam = parsed.searchParams.get("id") || "";
      return /^[A-Za-z0-9_-]{8,}$/.test(idParam);
    }
    return false;
  } catch {
    return false;
  }
}

export function sanitizeGoogleDriveUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (!isValidGoogleDriveUrl(trimmed)) return null;
  return new URL(trimmed).toString();
}

/**
 * Extracts a Google Drive folder ID from a validated folder URL.
 */
export function extractGoogleDriveFolderId(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || !isValidGoogleDriveUrl(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    const folderMatch = parsed.pathname.match(
      /^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]{8,})/
    );
    if (folderMatch?.[1]) return folderMatch[1];
    if (/^\/(?:open|folderview)\b/.test(parsed.pathname)) {
      const id = parsed.searchParams.get("id") || "";
      if (/^[A-Za-z0-9_-]{8,}$/.test(id)) return id;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeAlbumInput(body: Record<string, unknown>, isCreate = true) {
  const errors: string[] = [];

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (isCreate && (!title || title.length > 160)) {
    errors.push("Title is required and must be 160 characters or less.");
  } else if (!isCreate && body.title !== undefined && (!title || title.length > 160)) {
    errors.push("Title cannot be empty and must be 160 characters or less.");
  }

  let slug = typeof body.slug === "string" ? slugifyAlbumTitle(body.slug) : "";
  if (isCreate && !slug && title) {
    slug = slugifyAlbumTitle(title);
  }
  if ((isCreate || body.slug !== undefined) && !isValidSlug(slug)) {
    errors.push("Slug must be 2–100 lowercase letters, numbers, or hyphens.");
  }

  const description =
    typeof body.description === "string" ? body.description.trim().slice(0, 2000) : "";
  const category =
    typeof body.category === "string" && body.category.trim()
      ? body.category.trim().slice(0, 60)
      : "Workshops";
  const eventDate =
    typeof body.eventDate === "string" ? body.eventDate.trim().slice(0, 80) : "";

  const eventId =
    typeof body.eventId === "string" && body.eventId.trim()
      ? body.eventId.trim().slice(0, 120)
      : null;

  const rawCover = typeof body.coverImage === "string" ? body.coverImage.trim() : "";
  const coverImage = rawCover ? getSafeMediaUrl(rawCover, "") : "";
  if (rawCover && !coverImage) {
    errors.push("Cover image URL is invalid or unsafe.");
  }

  const coverStoragePath = sanitizeStoragePath(body.coverStoragePath);
  if (!isValidGoogleDriveUrl(body.googleDriveUrl)) {
    errors.push(
      "Google Drive URL must be a valid https://drive.google.com/ sharing link."
    );
  }
  const googleDriveUrl = sanitizeGoogleDriveUrl(body.googleDriveUrl);
  const published = typeof body.published === "boolean" ? body.published : false;

  return {
    valid: errors.length === 0,
    errors,
    data: {
      title,
      slug,
      description,
      category,
      eventDate,
      eventId,
      coverImage,
      coverStoragePath,
      googleDriveUrl,
      published,
    },
  };
}

export function validateUploadBuffer(
  fileBuffer: Buffer,
  mimeType: string
): { valid: boolean; error?: string; status?: number } {
  const mime = mimeType.toLowerCase().trim();
  if (!GALLERY_ALLOWED_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      error: "Unsupported image format. Allowed: JPEG, PNG, WebP, GIF, AVIF.",
      status: 415,
    };
  }
  if (fileBuffer.length === 0) {
    return { valid: false, error: "Uploaded image is empty.", status: 400 };
  }
  if (fileBuffer.length > GALLERY_MAX_FILE_BYTES) {
    return { valid: false, error: "Image exceeds the 10MB limit.", status: 413 };
  }
  if (!hasValidImageMagicBytes(fileBuffer, mime)) {
    return {
      valid: false,
      error: "Image file signature does not match declared MIME type.",
      status: 415,
    };
  }
  return { valid: true };
}
