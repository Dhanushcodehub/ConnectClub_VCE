import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { logAuditEvent } from "@/lib/firebase/auditLog";
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/security/rateLimit";
import {
  DriveApiError,
  getPublicDriveFileMetadata,
} from "@/lib/google/driveGallery";
import {
  buildDriveImageProxyUrl,
  DRIVE_FILE_ID_PATTERN,
} from "@/lib/types/gallery";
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
  caption?: unknown;
}

const MAX_BATCH_SIZE = 50;
const METADATA_CONCURRENCY = 5;

export async function POST(req: NextRequest) {
  let caller;
  try {
    caller = await requireAdminRequest(req);
  } catch (error) {
    return (
      authErrorResponse(error) ??
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );
  }

  const rl = await checkRateLimit({
    namespace: "gallery:drive-import",
    identifier: `${caller.uid}:${getClientIp(req as unknown as Request)}`,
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

    if (!albumId || rawFiles.length === 0 || rawFiles.length > MAX_BATCH_SIZE) {
      return NextResponse.json(
        {
          error: `Provide albumId and between 1 and ${MAX_BATCH_SIZE} Drive files per batch.`,
        },
        { status: 400 }
      );
    }

    const albumRef = db.collection(GALLERY_ALBUMS_COLLECTION).doc(albumId);
    const albumSnap = await albumRef.get();
    if (!albumSnap.exists) {
      return NextResponse.json(
        { error: "Target gallery album not found." },
        { status: 404 }
      );
    }

    const existingPhotosSnap = await db
      .collection(GALLERY_PHOTOS_COLLECTION)
      .where("albumId", "==", albumId)
      .get();

    const existingDriveIds = new Set(
      existingPhotosSnap.docs
        .map((d) => String(d.data()?.driveFileId || "").trim())
        .filter(Boolean)
    );

    const results: Array<{
      id: string;
      name: string;
      status: "imported" | "duplicate" | "failed";
      error?: string;
    }> = [];

    interface ReadyDrivePhoto {
      driveFileId: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      imageUrl: string;
      caption: string;
    }

    const readyToPersist: ReadyDrivePhoto[] = [];
    const seenInBatch = new Set<string>();
    const toVerify: Array<{ fileId: string; fallbackName: string; caption: string }> = [];

    for (const entry of rawFiles) {
      const fileId = typeof entry.id === "string" ? entry.id.trim() : "";
      const fallbackName =
        typeof entry.name === "string" && entry.name.trim()
          ? entry.name.trim().slice(0, 300)
          : fileId || "drive-photo";
      const caption =
        typeof entry.caption === "string" ? entry.caption.trim().slice(0, 500) : "";

      if (!DRIVE_FILE_ID_PATTERN.test(fileId)) {
        results.push({
          id: fileId,
          name: fallbackName,
          status: "failed",
          error: "Invalid Google Drive file ID.",
        });
        continue;
      }

      if (existingDriveIds.has(fileId) || seenInBatch.has(fileId)) {
        results.push({
          id: fileId,
          name: fallbackName,
          status: "duplicate",
          error: "Already exists in this album.",
        });
        continue;
      }

      seenInBatch.add(fileId);
      toVerify.push({ fileId, fallbackName, caption });
    }

    // Verify public accessibility, MIME type, and size via Drive API v3 in bounded parallel chunks
    for (let i = 0; i < toVerify.length; i += METADATA_CONCURRENCY) {
      const slice = toVerify.slice(i, i + METADATA_CONCURRENCY);
      const checked = await Promise.all(
        slice.map(async (item) => {
          try {
            const meta = await getPublicDriveFileMetadata(item.fileId);
            const cleanName = (meta.name || item.fallbackName).slice(0, 300);
            return {
              ok: true as const,
              photo: {
                driveFileId: meta.id,
                fileName: cleanName,
                mimeType: meta.mimeType,
                sizeBytes: meta.sizeBytes,
                imageUrl: buildDriveImageProxyUrl(meta.id),
                caption:
                  item.caption ||
                  cleanName.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " "),
              },
            };
          } catch (err) {
            const msg =
              err instanceof Error
                ? err.message
                : "Could not verify public access to this Drive file.";
            return {
              ok: false as const,
              fileId: item.fileId,
              name: item.fallbackName,
              error: msg,
            };
          }
        })
      );

      for (const outcome of checked) {
        if (outcome.ok) {
          readyToPersist.push(outcome.photo);
        } else {
          results.push({
            id: outcome.fileId,
            name: outcome.name,
            status: "failed",
            error: outcome.error,
          });
        }
      }
    }

    let importedPhotos: ReturnType<typeof normalizePhotoDoc>[] = [];
    let updatedPhotoCount = existingPhotosSnap.size;
    let albumSlug = albumId;
    let linkedEventId = "";

    if (readyToPersist.length > 0) {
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

          updatedPhotoCount = siblingSnap.size + readyToPersist.length;
          const hasCover =
            typeof albumData.coverImage === "string" &&
            albumData.coverImage.trim().length > 0;

          readyToPersist.forEach((item, idx) => {
            const ref = db.collection(GALLERY_PHOTOS_COLLECTION).doc();
            createdRefs.push(ref);
            tx.set(ref, {
              albumId,
              driveFileId: item.driveFileId,
              fileName: item.fileName,
              mimeType: item.mimeType,
              contentType: item.mimeType,
              sizeBytes: item.sizeBytes,
              imageUrl: item.imageUrl,
              storagePath: "",
              source: "google-drive",
              caption: item.caption,
              order: maxOrder + 1 + idx,
              published: isPublished,
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
          });

          const albumPatch: Record<string, unknown> = {
            photoCount: updatedPhotoCount,
            updatedAt: FieldValue.serverTimestamp(),
          };
          if (!hasCover && readyToPersist[0]?.imageUrl) {
            albumPatch.coverImage = readyToPersist[0].imageUrl;
          }
          tx.update(albumRef, albumPatch);
        });

        const createdDocs = await Promise.all(createdRefs.map((ref) => ref.get()));
        importedPhotos = createdDocs.map((d) =>
          normalizePhotoDoc(d.id, (d.data() || {}) as Record<string, unknown>)
        );

        for (const item of readyToPersist) {
          results.push({
            id: item.driveFileId,
            name: item.fileName,
            status: "imported",
          });
        }
      } catch (txError) {
        const msg =
          txError instanceof Error
            ? txError.message
            : "Failed saving photo metadata to Firestore.";
        for (const item of readyToPersist) {
          results.push({
            id: item.driveFileId,
            name: item.fileName,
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
          meta: { importedCount: importedPhotos.length, storageUsed: false },
        });

        revalidatePath("/gallery");
        revalidatePath(`/gallery/${albumSlug}`);
        if (linkedEventId) revalidatePath(`/events/${linkedEventId}`);
      }
    }

    const importedCount = results.filter((r) => r.status === "imported").length;
    const failedCount = results.filter((r) => r.status === "failed").length;

    return NextResponse.json(
      {
        success: importedCount > 0 || failedCount === 0,
        results,
        importedPhotos,
        photoCount: updatedPhotoCount,
      },
      { status: importedCount === 0 && failedCount > 0 ? 400 : 200 }
    );
  } catch (error) {
    if (error instanceof DriveApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("[Admin Drive Import API] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Drive import failed." },
      { status: 500 }
    );
  }
}
