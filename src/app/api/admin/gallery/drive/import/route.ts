import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { logAuditEvent } from "@/lib/firebase/auditLog";
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/security/rateLimit";
import { downloadDriveImageBuffer } from "@/lib/google/driveGallery";
import {
  uploadGalleryBufferToStorage,
  deleteGalleryFileFromStorage,
  formatStorageError,
} from "@/lib/firebase/galleryStorage";
import {
  GALLERY_ALBUMS_COLLECTION,
  GALLERY_PHOTOS_COLLECTION,
  normalizePhotoDoc,
} from "@/lib/firebase/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface DriveImportFileInput {
  id?: unknown;
  name?: unknown;
  mimeType?: unknown;
  caption?: unknown;
}

export async function POST(req: NextRequest) {
  let caller;
  try {
    caller = await requireAdminRequest(req);
  } catch (error) {
    return authErrorResponse(error) ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = await checkRateLimit({
    namespace: "gallery:drive-import",
    identifier: `${caller.uid}:${getClientIp(requestUrlKey(req))}`,
    limit: 300,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl);
  }

  const db = getAdminDb();

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const albumId = typeof body?.albumId === "string" ? body.albumId.trim() : "";
    const rawFiles: DriveImportFileInput[] = Array.isArray(body?.files)
      ? body.files
      : [];

    if (!albumId || rawFiles.length === 0 || rawFiles.length > 10) {
      return NextResponse.json(
        { error: "Provide albumId and between 1 and 10 Drive files per batch." },
        { status: 400 }
      );
    }

    const albumRef = db.collection(GALLERY_ALBUMS_COLLECTION).doc(albumId);
    const albumSnap = await albumRef.get();
    if (!albumSnap.exists) {
      return NextResponse.json({ error: "Target gallery album not found." }, { status: 404 });
    }

    const existingPhotosSnap = await db
      .collection(GALLERY_PHOTOS_COLLECTION)
      .where("albumId", "==", albumId)
      .get();

    const existingDriveIds = new Set(
      existingPhotosSnap.docs
        .map((d) => String(d.data()?.driveFileId || ""))
        .filter(Boolean)
    );

    const results: Array<{
      id: string;
      name: string;
      status: "imported" | "duplicate" | "failed";
      error?: string;
    }> = [];

    const uploadedReady: Array<{
      driveFileId: string;
      name: string;
      imageUrl: string;
      storagePath: string;
      caption: string;
      sizeBytes: number;
      contentType: string;
    }> = [];

    for (const entry of rawFiles) {
      const fileId = typeof entry.id === "string" ? entry.id.trim() : "";
      const fileName =
        typeof entry.name === "string" && entry.name.trim()
          ? entry.name.trim()
          : fileId || "drive-photo";
      const mimeType = typeof entry.mimeType === "string" ? entry.mimeType.trim() : "";
      const caption =
        typeof entry.caption === "string" ? entry.caption.trim().slice(0, 500) : "";

      if (!fileId) {
        results.push({
          id: fileId,
          name: fileName,
          status: "failed",
          error: "Missing Google Drive file ID.",
        });
        continue;
      }

      if (existingDriveIds.has(fileId) || uploadedReady.some((u) => u.driveFileId === fileId)) {
        results.push({
          id: fileId,
          name: fileName,
          status: "duplicate",
          error: "Already exists in this album.",
        });
        continue;
      }

      try {
        const downloaded = await downloadDriveImageBuffer({
          fileId,
          declaredMimeType: mimeType,
        });

        const stored = await uploadGalleryBufferToStorage({
          buffer: downloaded.buffer,
          contentType: downloaded.contentType,
          folder: "albums",
          albumId,
        });

        uploadedReady.push({
          driveFileId: fileId,
          name: fileName,
          imageUrl: stored.imageUrl,
          storagePath: stored.storagePath,
          caption: caption || fileName.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " "),
          sizeBytes: stored.sizeBytes,
          contentType: stored.contentType,
        });
      } catch (err) {
        const formatted = formatStorageError(err);
        results.push({
          id: fileId,
          name: fileName,
          status: "failed",
          error: formatted.message,
        });
      }
    }

    let importedPhotos: ReturnType<typeof normalizePhotoDoc>[] = [];
    let updatedPhotoCount = existingPhotosSnap.size;
    let albumSlug = albumId;
    let linkedEventId = "";

    if (uploadedReady.length > 0) {
      const createdRefs: FirebaseFirestore.DocumentReference[] = [];
      try {
        await db.runTransaction(async (tx) => {
          const freshAlbum = await tx.get(albumRef);
          if (!freshAlbum.exists) throw new Error("ALBUM_NOT_FOUND");
          const albumData = freshAlbum.data() || {};
          albumSlug = typeof albumData.slug === "string" ? albumData.slug : albumId;
          linkedEventId =
            typeof albumData.eventId === "string" ? albumData.eventId.trim() : "";
          const isPublished = Boolean(albumData.published);
          const siblingSnap = await tx.get(
            db.collection(GALLERY_PHOTOS_COLLECTION).where("albumId", "==", albumId)
          );
          const maxOrder = siblingSnap.docs.reduce((max, d) => {
            const ord = typeof d.data()?.order === "number" ? d.data().order : 0;
            return Math.max(max, ord);
          }, -1);

          updatedPhotoCount = siblingSnap.size + uploadedReady.length;
          const hasCover =
            typeof albumData.coverImage === "string" &&
            albumData.coverImage.trim().length > 0;

          uploadedReady.forEach((item, idx) => {
            const ref = db.collection(GALLERY_PHOTOS_COLLECTION).doc();
            createdRefs.push(ref);
            tx.set(ref, {
              albumId,
              imageUrl: item.imageUrl,
              storagePath: item.storagePath,
              caption: item.caption,
              order: maxOrder + 1 + idx,
              published: isPublished,
              driveFileId: item.driveFileId,
              sizeBytes: item.sizeBytes,
              contentType: item.contentType,
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
          });

          const albumPatch: Record<string, unknown> = {
            photoCount: updatedPhotoCount,
            updatedAt: FieldValue.serverTimestamp(),
          };
          if (!hasCover && uploadedReady[0]?.imageUrl) {
            albumPatch.coverImage = uploadedReady[0].imageUrl;
          }
          tx.update(albumRef, albumPatch);
        });

        const createdDocs = await Promise.all(createdRefs.map((ref) => ref.get()));
        importedPhotos = createdDocs.map((d) =>
          normalizePhotoDoc(d.id, (d.data() || {}) as Record<string, unknown>)
        );

        for (const item of uploadedReady) {
          results.push({
            id: item.driveFileId,
            name: item.name,
            status: "imported",
          });
        }
      } catch (txError) {
        // Roll back Storage objects if Firestore metadata transaction fails
        await Promise.all(
          uploadedReady.map((u) => deleteGalleryFileFromStorage(u.storagePath))
        );
        const msg =
          txError instanceof Error ? txError.message : "Failed saving photo metadata to Firestore.";
        for (const item of uploadedReady) {
          results.push({
            id: item.driveFileId,
            name: item.name,
            status: "failed",
            error: msg,
          });
        }
      }

      if (importedPhotos.length > 0) {
        await logAuditEvent(db, {
          actorUid: caller.uid,
          actorEmail: caller.email,
          action: "gallery.drive.import",
          targetType: "gallery_album",
          targetId: albumId,
          meta: { importedCount: importedPhotos.length },
        });

        revalidatePath("/gallery");
        revalidatePath(`/gallery/${albumSlug}`);
        if (linkedEventId) revalidatePath(`/events/${linkedEventId}`);
      }
    }

    return NextResponse.json({
      success: true,
      results,
      importedPhotos,
      photoCount: updatedPhotoCount,
    });
  } catch (error) {
    console.error("[Admin Drive Import API] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Drive import failed." },
      { status: 500 }
    );
  }
}

function requestUrlKey(req: NextRequest): Request {
  return req as unknown as Request;
}
