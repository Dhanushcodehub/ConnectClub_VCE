import {
  DRIVE_FILE_ID_PATTERN,
  GALLERY_ALLOWED_MIME_TYPES,
  GALLERY_MAX_FILE_BYTES,
  normalizeGalleryMimeType,
} from "@/lib/types/gallery";
import {
  hasValidImageMagicBytes,
  validateUploadBuffer,
} from "@/lib/security/galleryValidation";

const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3/files";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveErrorCode =
  | "API_KEY_MISSING"
  | "INVALID_FOLDER_URL"
  | "PRIVATE_OR_NOT_FOUND"
  | "NOT_A_FOLDER"
  | "QUOTA_EXCEEDED"
  | "PERMISSION_OR_CONFIG_ERROR"
  | "NO_IMAGES_FOUND"
  | "UNSUPPORTED_FORMAT"
  | "FILE_TOO_LARGE"
  | "DOWNLOAD_FAILED";

export class DriveApiError extends Error {
  code: DriveErrorCode;
  status: number;

  constructor(code: DriveErrorCode, message: string, status = 400) {
    super(message);
    this.name = "DriveApiError";
    this.code = code;
    this.status = status;
  }
}

export interface DriveImageCandidate {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  thumbnailUrl: string;
  folderPath: string;
}

export interface DriveSkippedItem {
  id: string;
  name: string;
  reason: string;
}

export interface DriveListResult {
  folderId: string;
  folderName: string;
  images: DriveImageCandidate[];
  skipped: DriveSkippedItem[];
  subfoldersScanned: number;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  trashed: boolean;
}

export function getGoogleDriveApiKey(): string {
  const key = (process.env.GOOGLE_DRIVE_API_KEY || "").trim();
  if (!key) {
    throw new DriveApiError(
      "API_KEY_MISSING",
      "GOOGLE_DRIVE_API_KEY is not configured on the server. Add GOOGLE_DRIVE_API_KEY to your environment variables.",
      500
    );
  }
  return key;
}

function detectMimeFromMagicBytes(buf: Buffer): string | null {
  for (const mime of GALLERY_ALLOWED_MIME_TYPES) {
    if (hasValidImageMagicBytes(buf, mime)) {
      return mime;
    }
  }
  return null;
}

function mapDriveHttpError(
  status: number,
  apiMessage: string,
  reason = ""
): DriveApiError {
  const lowerMsg = `${apiMessage} ${reason}`.toLowerCase();

  if (
    status === 429 ||
    lowerMsg.includes("quota") ||
    lowerMsg.includes("ratelimit") ||
    lowerMsg.includes("user rate limit")
  ) {
    return new DriveApiError(
      "QUOTA_EXCEEDED",
      "Google Drive API quota or rate limit exceeded. Wait a moment and try again, or inspect Google Cloud quota limits.",
      429
    );
  }

  if (
    lowerMsg.includes("api key") ||
    lowerMsg.includes("accessnotconfigured") ||
    lowerMsg.includes("drive api has not been used") ||
    lowerMsg.includes("iprefererblocked") ||
    lowerMsg.includes("referer")
  ) {
    return new DriveApiError(
      "PERMISSION_OR_CONFIG_ERROR",
      `Google Drive API permission or key restriction error: ${apiMessage}. Verify GOOGLE_DRIVE_API_KEY has Google Drive API enabled without conflicting HTTP referrer restrictions.`,
      403
    );
  }

  if (status === 404 || status === 403 || status === 401) {
    return new DriveApiError(
      "PRIVATE_OR_NOT_FOUND",
      `Google Drive folder or file is private or inaccessible (${status}). Set sharing to "Anyone with the link" (Viewer) and retry.`,
      status === 404 ? 404 : 403
    );
  }

  return new DriveApiError(
    "DOWNLOAD_FAILED",
    `Google Drive API error (${status}): ${apiMessage}`,
    status >= 400 && status < 600 ? status : 502
  );
}

async function fetchDriveJson<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      cache: "no-store",
    });
  } catch (networkErr) {
    throw new DriveApiError(
      "DOWNLOAD_FAILED",
      `Network error contacting Google Drive API: ${
        networkErr instanceof Error ? networkErr.message : "Connection failed"
      }`,
      502
    );
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as {
      error?: {
        message?: string;
        code?: number;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    } | null;
    const apiMessage =
      errBody?.error?.message || `Google Drive API error (${res.status})`;
    const reason = errBody?.error?.errors?.[0]?.reason || "";
    throw mapDriveHttpError(res.status, apiMessage, reason);
  }

  return (await res.json()) as T;
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  thumbnailLink?: string;
  trashed?: boolean;
}

interface RawDriveListResponse {
  nextPageToken?: string;
  files?: RawDriveFile[];
}

export async function listPublicDriveFolderImages(
  rootFolderId: string,
  options: { includeSubfolders?: boolean; maxDepth?: number; maxFolders?: number } = {}
): Promise<DriveListResult> {
  if (!DRIVE_FILE_ID_PATTERN.test(rootFolderId)) {
    throw new DriveApiError(
      "INVALID_FOLDER_URL",
      "Invalid Google Drive folder ID.",
      400
    );
  }

  const apiKey = getGoogleDriveApiKey();
  const includeSubfolders = options.includeSubfolders ?? true;
  const maxDepth = options.maxDepth ?? 3;
  const maxFolders = options.maxFolders ?? 50;

  const metaUrl = `${DRIVE_API_BASE}/${encodeURIComponent(
    rootFolderId
  )}?fields=id,name,mimeType,trashed&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;
  const rootMeta = await fetchDriveJson<{
    id: string;
    name?: string;
    mimeType?: string;
    trashed?: boolean;
  }>(metaUrl);

  if (rootMeta.trashed) {
    throw new DriveApiError(
      "PRIVATE_OR_NOT_FOUND",
      "This Google Drive folder is in the trash.",
      404
    );
  }

  if (rootMeta.mimeType && rootMeta.mimeType !== FOLDER_MIME) {
    throw new DriveApiError(
      "NOT_A_FOLDER",
      "The provided Google Drive link points to a single file, not a folder. Share and paste the folder URL instead.",
      400
    );
  }

  const images: DriveImageCandidate[] = [];
  const skipped: DriveSkippedItem[] = [];
  const visitedFolders = new Set<string>();
  const queue: Array<{ id: string; path: string; depth: number }> = [
    { id: rootFolderId, path: "", depth: 0 },
  ];

  while (queue.length > 0 && visitedFolders.size < maxFolders) {
    const current = queue.shift()!;
    if (visitedFolders.has(current.id)) continue;
    visitedFolders.add(current.id);

    let pageToken: string | undefined;
    do {
      const q = `'${current.id.replace(/'/g, "\\'")}' in parents and trashed = false`;
      const params = new URLSearchParams({
        q,
        fields: "nextPageToken,files(id,name,mimeType,size,thumbnailLink)",
        pageSize: "100",
        orderBy: "name",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
        key: apiKey,
      });
      if (pageToken) {
        params.set("pageToken", pageToken);
      }

      const page = await fetchDriveJson<RawDriveListResponse>(
        `${DRIVE_API_BASE}?${params.toString()}`
      );

      for (const file of page.files || []) {
        if (file.mimeType === FOLDER_MIME) {
          if (includeSubfolders && current.depth < maxDepth) {
            const subPath = current.path ? `${current.path} / ${file.name}` : file.name;
            queue.push({ id: file.id, path: subPath, depth: current.depth + 1 });
          }
          continue;
        }

        const sizeBytes = Number(file.size || "0") || 0;
        const mime = normalizeGalleryMimeType(file.mimeType);

        if (!GALLERY_ALLOWED_MIME_TYPES.has(mime)) {
          skipped.push({
            id: file.id,
            name: file.name,
            reason: `Unsupported format (${mime || "unknown"}). Allowed: JPEG, PNG, WebP, GIF, AVIF.`,
          });
          continue;
        }

        if (sizeBytes > GALLERY_MAX_FILE_BYTES) {
          skipped.push({
            id: file.id,
            name: file.name,
            reason: `Exceeds 10 MB proxy size limit (${(sizeBytes / (1024 * 1024)).toFixed(1)} MB).`,
          });
          continue;
        }

        images.push({
          id: file.id,
          name: file.name,
          mimeType: mime,
          sizeBytes,
          thumbnailUrl:
            typeof file.thumbnailLink === "string" &&
            file.thumbnailLink.startsWith("https://")
              ? file.thumbnailLink
              : "",
          folderPath: current.path,
        });
      }

      pageToken = page.nextPageToken;
    } while (pageToken);
  }

  return {
    folderId: rootFolderId,
    folderName: rootMeta.name || "Google Drive Album",
    images,
    skipped,
    subfoldersScanned: Math.max(0, visitedFolders.size - 1),
  };
}

export async function getPublicDriveFileMetadata(fileId: string): Promise<DriveFileMeta> {
  const cleanId = fileId.trim();
  if (!DRIVE_FILE_ID_PATTERN.test(cleanId)) {
    throw new DriveApiError("INVALID_FOLDER_URL", "Invalid Google Drive file ID.", 400);
  }

  const apiKey = getGoogleDriveApiKey();
  const metaUrl = `${DRIVE_API_BASE}/${encodeURIComponent(
    cleanId
  )}?fields=id,name,mimeType,size,trashed&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;

  const meta = await fetchDriveJson<RawDriveFile>(metaUrl);
  if (meta.trashed) {
    throw new DriveApiError(
      "PRIVATE_OR_NOT_FOUND",
      "This Google Drive file has been moved to trash.",
      404
    );
  }

  const mimeType = normalizeGalleryMimeType(meta.mimeType);
  if (!GALLERY_ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new DriveApiError(
      "UNSUPPORTED_FORMAT",
      `Unsupported image format (${mimeType || "unknown"}). Allowed: JPEG, PNG, WebP, GIF, AVIF.`,
      415
    );
  }

  const sizeBytes = Number(meta.size || "0") || 0;
  if (sizeBytes > GALLERY_MAX_FILE_BYTES) {
    throw new DriveApiError(
      "FILE_TOO_LARGE",
      `Image exceeds the 10 MB size limit (${(sizeBytes / (1024 * 1024)).toFixed(1)} MB).`,
      413
    );
  }

  return {
    id: meta.id,
    name: meta.name || cleanId,
    mimeType,
    sizeBytes,
    trashed: Boolean(meta.trashed),
  };
}

export async function downloadDriveImageBuffer(params: {
  fileId: string;
  declaredMimeType?: string;
}): Promise<{ buffer: Buffer; contentType: string }> {
  const apiKey = getGoogleDriveApiKey();
  const cleanId = params.fileId.trim();
  if (!DRIVE_FILE_ID_PATTERN.test(cleanId)) {
    throw new DriveApiError("INVALID_FOLDER_URL", "Invalid Google Drive file ID.", 400);
  }

  const downloadUrl = `${DRIVE_API_BASE}/${encodeURIComponent(
    cleanId
  )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;

  let res: Response;
  try {
    res = await fetch(downloadUrl, {
      method: "GET",
      cache: "no-store",
    });
  } catch (err) {
    throw new DriveApiError(
      "DOWNLOAD_FAILED",
      `Failed retrieving image from Google Drive: ${
        err instanceof Error ? err.message : "Network error"
      }`,
      502
    );
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as {
      error?: { message?: string; errors?: Array<{ reason?: string }> };
    } | null;
    const msg = errBody?.error?.message || `Drive download failed with HTTP ${res.status}.`;
    const reason = errBody?.error?.errors?.[0]?.reason || "";
    throw mapDriveHttpError(res.status, msg, reason);
  }

  const contentLengthHeader = Number(res.headers.get("content-length") || "0");
  if (contentLengthHeader > GALLERY_MAX_FILE_BYTES) {
    throw new DriveApiError(
      "FILE_TOO_LARGE",
      `File exceeds 10 MB limit (${(contentLengthHeader / (1024 * 1024)).toFixed(1)} MB).`,
      413
    );
  }

  const reader = res.body?.getReader();
  let buffer: Buffer;
  if (reader) {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > GALLERY_MAX_FILE_BYTES) {
          await reader.cancel().catch(() => {});
          throw new DriveApiError(
            "FILE_TOO_LARGE",
            "File exceeds the 10 MB maximum size limit.",
            413
          );
        }
        chunks.push(Buffer.from(value));
      }
    }
    buffer = Buffer.concat(chunks);
  } else {
    const arrayBuffer = await res.arrayBuffer();
    buffer = Buffer.from(arrayBuffer);
    if (buffer.length > GALLERY_MAX_FILE_BYTES) {
      throw new DriveApiError(
        "FILE_TOO_LARGE",
        "File exceeds the 10 MB maximum size limit.",
        413
      );
    }
  }

  const responseMime = normalizeGalleryMimeType(
    (res.headers.get("content-type") || "").split(";")[0]
  );
  if (responseMime.startsWith("text/html") || responseMime === "application/json") {
    throw new DriveApiError(
      "DOWNLOAD_FAILED",
      "Google Drive returned a web/error page instead of raw image content. Verify the file is shared publicly.",
      502
    );
  }

  const detectedMime = detectMimeFromMagicBytes(buffer);
  const candidateMime =
    detectedMime ||
    (GALLERY_ALLOWED_MIME_TYPES.has(responseMime)
      ? responseMime
      : normalizeGalleryMimeType(params.declaredMimeType));

  const validation = validateUploadBuffer(buffer, candidateMime);
  if (!validation.valid) {
    throw new DriveApiError(
      "UNSUPPORTED_FORMAT",
      validation.error || "Downloaded Drive file is not a supported valid image.",
      validation.status || 415
    );
  }

  return {
    buffer,
    contentType: candidateMime,
  };
}
