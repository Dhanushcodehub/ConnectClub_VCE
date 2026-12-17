import crypto from "crypto";
import { getDownloadURL } from "firebase-admin/storage";
import {
  getAdminBucket,
  getAdminStorage,
  getCandidateStorageBuckets,
} from "@/lib/firebase/admin";
import {
  extensionForMime,
  sanitizeStoragePath,
} from "@/lib/security/galleryValidation";

export interface StoredGalleryFile {
  imageUrl: string;
  storagePath: string;
  sizeBytes: number;
  contentType: string;
  bucket?: string;
}

let cachedWorkingBucket: string | null = null;

function isBucketNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { code?: unknown; message?: unknown; status?: unknown };
  const code = errObj.code;
  const msg = typeof errObj.message === "string" ? errObj.message.toLowerCase() : "";
  return (
    code === 404 ||
    errObj.status === 404 ||
    msg.includes("specified bucket does not exist") ||
    msg.includes("not found") ||
    msg.includes("nosuchbucket")
  );
}

export function formatStorageError(error: unknown): { message: string; code: string } {
  if (error instanceof Error) {
    const rawMsg = error.message || "Unknown Storage error";
    const lower = rawMsg.toLowerCase();

    if (lower.includes("firebase admin environment variables are missing")) {
      return {
        code: "ADMIN_ENV_MISSING",
        message:
          "Firebase Admin credentials (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY) are missing on the server.",
      };
    }
    if (lower.includes("bucket is not configured")) {
      return {
        code: "BUCKET_NOT_CONFIGURED",
        message:
          "Firebase Storage bucket is not configured. Set NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET or FIREBASE_STORAGE_BUCKET.",
      };
    }
    if (isBucketNotFoundError(error)) {
      const candidates = getCandidateStorageBuckets();
      return {
        code: "BUCKET_NOT_FOUND",
        message: `Firebase Storage bucket not found (tried: ${
          candidates.join(", ") || "none"
        }). Enable Storage in Firebase Console and verify FIREBASE_STORAGE_BUCKET.`,
      };
    }
    if (lower.includes("permission") || lower.includes("403") || lower.includes("unauthorized")) {
      return {
        code: "STORAGE_PERMISSION_DENIED",
        message:
          "Service account lacks Firebase Storage write permissions. Grant Storage Object Admin role in Google Cloud IAM.",
      };
    }
    if (lower.includes("billing") || lower.includes("quota")) {
      return {
        code: "STORAGE_QUOTA_OR_BILLING",
        message: `Firebase Storage error: ${rawMsg}`,
      };
    }
    return { code: "STORAGE_UPLOAD_FAILED", message: rawMsg };
  }

  return {
    code: "STORAGE_UPLOAD_FAILED",
    message: "Failed to upload image to Firebase Storage.",
  };
}

export async function uploadGalleryBufferToStorage(params: {
  buffer: Buffer;
  contentType: string;
  folder: "albums" | "covers";
  albumId?: string;
}): Promise<StoredGalleryFile> {
  const { buffer, contentType, folder, albumId } = params;
  const storage = getAdminStorage();
  const candidates = getCandidateStorageBuckets();
  if (candidates.length === 0) {
    throw new Error("Firebase Storage bucket is not configured.");
  }

  // Prefer previously verified working bucket first
  const orderedBuckets =
    cachedWorkingBucket && candidates.includes(cachedWorkingBucket)
      ? [cachedWorkingBucket, ...candidates.filter((b) => b !== cachedWorkingBucket)]
      : candidates;

  const ext = extensionForMime(contentType);
  const fileId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

  const cleanAlbumId = (albumId || "general").replace(/[^a-zA-Z0-9_-]/g, "");
  const storagePath =
    folder === "covers"
      ? `gallery/covers/${cleanAlbumId}/${fileId}.${ext}`
      : `gallery/albums/${cleanAlbumId}/${fileId}.${ext}`;

  const downloadToken = crypto.randomUUID();
  let lastError: unknown = null;

  for (const bucketName of orderedBuckets) {
    try {
      const bucket = storage.bucket(bucketName);
      const fileRef = bucket.file(storagePath);

      await fileRef.save(buffer, {
        resumable: false,
        metadata: {
          contentType,
          cacheControl: "public, max-age=31536000, immutable",
          metadata: {
            firebaseStorageDownloadTokens: downloadToken,
          },
        },
      });

      cachedWorkingBucket = bucketName;

      let imageUrl = "";
      try {
        imageUrl = await getDownloadURL(fileRef);
      } catch {
        imageUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(
          storagePath
        )}?alt=media&token=${downloadToken}`;
      }

      return {
        imageUrl,
        storagePath,
        sizeBytes: buffer.length,
        contentType,
        bucket: bucketName,
      };
    } catch (error) {
      lastError = error;
      if (!isBucketNotFoundError(error)) {
        throw error;
      }
      // Try next bucket candidate if bucket returned 404
      if (cachedWorkingBucket === bucketName) {
        cachedWorkingBucket = null;
      }
    }
  }

  throw lastError || new Error("Firebase Storage bucket upload failed.");
}

export async function deleteGalleryFileFromStorage(
  rawStoragePath: unknown
): Promise<{ deleted: boolean; error?: string }> {
  const storagePath = sanitizeStoragePath(rawStoragePath);
  if (!storagePath) {
    return { deleted: false };
  }

  try {
    const bucketName = cachedWorkingBucket || undefined;
    const bucket = bucketName
      ? getAdminStorage().bucket(bucketName)
      : getAdminBucket();
    await bucket.file(storagePath).delete({ ignoreNotFound: true });
    return { deleted: true };
  } catch (error) {
    console.error(`[Gallery Storage] Failed deleting file ${storagePath}:`, error);
    return {
      deleted: false,
      error: error instanceof Error ? error.message : "Storage deletion failed",
    };
  }
}
