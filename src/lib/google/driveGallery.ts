import {
  GALLERY_ALLOWED_MIME_TYPES,
  GALLERY_MAX_FILE_BYTES,
} from "@/lib/types/gallery";
import {
  hasValidImageMagicBytes,
  validateUploadBuffer,
} from "@/lib/security/galleryValidation";

const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3/files";
const FOLDER_MIME = "application/vnd.google-apps.folder";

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

export function getGoogleDriveApiKey(): string {
  const key = (process.env.GOOGLE_DRIVE_API_KEY || "").trim();
  if (!key) {
    throw new Error(
      "GOOGLE_DRIVE_API_KEY is not configured on the server. Add GOOGLE_DRIVE_API_KEY to your environment variables."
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

async function fetchDriveJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    method: "GET",
    cache: "no-store",
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as
      | { error?: { message?: string; code?: number } }
      | null;
    const apiMessage = errBody?.error?.message || `Google Drive API error (${res.status})`;
    if (res.status === 403 || res.status === 404) {
      throw new Error(
        `Google Drive folder or file is inaccessible (${res.status}): ${apiMessage}. Verify the folder is shared as "Anyone with the link" (Viewer) and GOOGLE_DRIVE_API_KEY has Drive API v3 enabled.`
      );
    }
    throw new Error(`Google Drive API error (${res.status}): ${apiMessage}`);
  }

  return (await res.json()) as T;
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  thumbnailLink?: string;
}

interface RawDriveListResponse {
  nextPageToken?: string;
  files?: RawDriveFile[];
}

export async function listPublicDriveFolderImages(
  rootFolderId: string,
  options: { includeSubfolders?: boolean; maxDepth?: number; maxFolders?: number } = {}
): Promise<DriveListResult> {
  const apiKey = getGoogleDriveApiKey();
  const includeSubfolders = options.includeSubfolders ?? true;
  const maxDepth = options.maxDepth ?? 3;
  const maxFolders = options.maxFolders ?? 30;

  // Verify root folder metadata first
  const metaUrl = `${DRIVE_API_BASE}/${encodeURIComponent(
    rootFolderId
  )}?fields=id,name,mimeType&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;
  const rootMeta = await fetchDriveJson<{ id: string; name?: string; mimeType?: string }>(
    metaUrl
  );

  if (rootMeta.mimeType && rootMeta.mimeType !== FOLDER_MIME) {
    throw new Error("The provided Google Drive link points to a file, not a folder.");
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
        const mime = (file.mimeType || "").toLowerCase();

        if (!GALLERY_ALLOWED_MIME_TYPES.has(mime)) {
          skipped.push({
            id: file.id,
            name: file.name,
            reason: `Unsupported format (${mime || "unknown"})`,
          });
          continue;
        }

        if (sizeBytes > GALLERY_MAX_FILE_BYTES) {
          skipped.push({
            id: file.id,
            name: file.name,
            reason: `Exceeds 10 MB limit (${(sizeBytes / (1024 * 1024)).toFixed(1)} MB)`,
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

export async function downloadDriveImageBuffer(params: {
  fileId: string;
  declaredMimeType?: string;
}): Promise<{ buffer: Buffer; contentType: string }> {
  const apiKey = getGoogleDriveApiKey();
  const cleanId = params.fileId.trim();
  if (!/^[A-Za-z0-9_-]{8,}$/.test(cleanId)) {
    throw new Error("Invalid Google Drive file ID.");
  }

  const downloadUrl = `${DRIVE_API_BASE}/${encodeURIComponent(
    cleanId
  )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(downloadUrl, {
    method: "GET",
    cache: "no-store",
  });

  if (!res.ok) {
    if (res.status === 403 || res.status === 404) {
      throw new Error(
        `Inaccessible file (${res.status}). Ensure Drive file sharing allows "Anyone with the link".`
      );
    }
    throw new Error(`Drive download failed with HTTP ${res.status}.`);
  }

  const contentLengthHeader = Number(res.headers.get("content-length") || "0");
  if (contentLengthHeader > GALLERY_MAX_FILE_BYTES) {
    throw new Error(
      `File exceeds 10 MB limit (${(contentLengthHeader / (1024 * 1024)).toFixed(1)} MB).`
    );
  }

  // Stream with strict byte cap so oversize files cannot exhaust memory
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
          throw new Error("File exceeds the 10 MB maximum size limit.");
        }
        chunks.push(Buffer.from(value));
      }
    }
    buffer = Buffer.concat(chunks);
  } else {
    const arrayBuffer = await res.arrayBuffer();
    buffer = Buffer.from(arrayBuffer);
  }

  const responseMime = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const detectedMime = detectMimeFromMagicBytes(buffer);
  const candidateMime =
    detectedMime ||
    (GALLERY_ALLOWED_MIME_TYPES.has(responseMime)
      ? responseMime
      : (params.declaredMimeType || "").toLowerCase());

  const validation = validateUploadBuffer(buffer, candidateMime);
  if (!validation.valid) {
    throw new Error(validation.error || "Downloaded Drive file is not a supported valid image.");
  }

  return {
    buffer,
    contentType: candidateMime,
  };
}
