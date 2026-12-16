import crypto from "crypto";
import { getDownloadURL } from "firebase-admin/storage";
import { getAdminBucket } from "@/lib/firebase/admin";
import {
  extensionForMime,
  sanitizeStoragePath,
} from "@/lib/security/galleryValidation";

export interface StoredGalleryFile {
  imageUrl: string;
  storagePath: string;
  sizeBytes: number;
  contentType: string;
}

export async function uploadGalleryBufferToStorage(params: {
  buffer: Buffer;
  contentType: string;
  folder: "albums" | "covers";
  albumId?: string;
}): Promise<StoredGalleryFile> {
  const { buffer, contentType, folder, albumId } = params;
  const bucket = getAdminBucket();
  const ext = extensionForMime(contentType);
  const fileId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

  const cleanAlbumId = (albumId || "general").replace(/[^a-zA-Z0-9_-]/g, "");
  const storagePath =
    folder === "covers"
      ? `gallery/covers/${cleanAlbumId}/${fileId}.${ext}`
      : `gallery/albums/${cleanAlbumId}/${fileId}.${ext}`;

  const downloadToken = crypto.randomUUID();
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
  };
}

export async function deleteGalleryFileFromStorage(
  rawStoragePath: unknown
): Promise<{ deleted: boolean; error?: string }> {
  const storagePath = sanitizeStoragePath(rawStoragePath);
  if (!storagePath) {
    return { deleted: false };
  }

  try {
    const bucket = getAdminBucket();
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
