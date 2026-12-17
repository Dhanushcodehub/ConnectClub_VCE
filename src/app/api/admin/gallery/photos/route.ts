import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { logAuditEvent } from "@/lib/firebase/auditLog";
import { getSafeMediaUrl } from "@/lib/security/sanitizeUrl";
import { sanitizeStoragePath } from "@/lib/security/galleryValidation";
import {
  GALLERY_ALBUMS_COLLECTION,
  GALLERY_PHOTOS_COLLECTION,
  normalizePhotoDoc,
} from "@/lib/firebase/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface IncomingPhotoItem {
  imageUrl?: unknown;
  storagePath?: unknown;
  caption?: unknown;
  driveFileId?: unknown;
  sizeBytes?: unknown;
  contentType?: unknown;
}

export async function POST(req: NextRequest) {
  let caller;
  try {
    caller = await requireAdminRequest(req);
  } catch (error) {
    return authErrorResponse(error) ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const albumId = typeof body.albumId === "string" ? body.albumId.trim() : "";
    if (!albumId) {
      return NextResponse.json({ error: "albumId is required." }, { status: 400 });
    }

    const rawList: IncomingPhotoItem[] = Array.isArray(body.photos)
      ? body.photos
      : [body];

    if (rawList.length === 0 || rawList.length > 200) {
      return NextResponse.json(
        { error: "Provide between 1 and 200 photos per batch." },
        { status: 400 }
      );
    }

    const sanitizedItems = rawList.map((item) => {
      const imageUrl = getSafeMediaUrl(item.imageUrl, "");
      const storagePath = sanitizeStoragePath(item.storagePath);
      const caption =
        typeof item.caption === "string" ? item.caption.trim().slice(0, 500) : "";
      const driveFileId =
        typeof item.driveFileId === "string" && item.driveFileId.trim()
          ? item.driveFileId.trim().slice(0, 200)
          : null;
      const sizeBytes =
        typeof item.sizeBytes === "number" && item.sizeBytes > 0
          ? Math.round(item.sizeBytes)
          : undefined;
      const contentType =
        typeof item.contentType === "string" ? item.contentType.trim() : undefined;
      return { imageUrl, storagePath, caption, driveFileId, sizeBytes, contentType };
    });

    if (sanitizedItems.some((item) => !item.imageUrl || !item.storagePath)) {
      return NextResponse.json(
        { error: "Each photo must have a valid imageUrl and Firebase Storage storagePath." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const albumRef = db.collection(GALLERY_ALBUMS_COLLECTION).doc(albumId);

    // Check existing storagePaths and driveFileIds in this album to prevent duplicates
    const existingPhotosSnap = await db
      .collection(GALLERY_PHOTOS_COLLECTION)
      .where("albumId", "==", albumId)
      .get();

    const existingStoragePaths = new Set(
      existingPhotosSnap.docs.map((d) => String(d.data()?.storagePath || ""))
    );
    const existingDriveIds = new Set(
      existingPhotosSnap.docs
        .map((d) => String(d.data()?.driveFileId || ""))
        .filter(Boolean)
    );
    const maxOrder = existingPhotosSnap.docs.reduce((max, d) => {
      const ord = typeof d.data()?.order === "number" ? d.data().order : 0;
      return Math.max(max, ord);
    }, -1);

    const uniqueItems = sanitizedItems.filter(
      (item, idx, arr) =>
        !existingStoragePaths.has(item.storagePath) &&
        (!item.driveFileId || !existingDriveIds.has(item.driveFileId)) &&
        arr.findIndex((other) => other.storagePath === item.storagePath) === idx
    );

    if (uniqueItems.length === 0) {
      return NextResponse.json(
        { error: "All provided photos already exist in this album." },
        { status: 409 }
      );
    }

    const createdRefs: FirebaseFirestore.DocumentReference[] = [];
    let albumSlug = albumId;
    let linkedEventId = "";
    let updatedPhotoCount = existingPhotosSnap.size + uniqueItems.length;

    await db.runTransaction(async (tx) => {
      const albumSnap = await tx.get(albumRef);
      if (!albumSnap.exists) {
        throw new Error("ALBUM_NOT_FOUND");
      }
      const albumData = albumSnap.data() || {};
      albumSlug = typeof albumData.slug === "string" ? albumData.slug : albumId;
      linkedEventId = typeof albumData.eventId === "string" ? albumData.eventId.trim() : "";
      const isPublished = Boolean(albumData.published);
      const currentCount = existingPhotosSnap.size;
      updatedPhotoCount = currentCount + uniqueItems.length;
      const hasCover = typeof albumData.coverImage === "string" && albumData.coverImage.trim().length > 0;

      uniqueItems.forEach((item, idx) => {
        const photoRef = db.collection(GALLERY_PHOTOS_COLLECTION).doc();
        createdRefs.push(photoRef);
        tx.set(photoRef, {
          albumId,
          imageUrl: item.imageUrl,
          storagePath: item.storagePath,
          caption: item.caption,
          order: maxOrder + 1 + idx,
          published: isPublished,
          ...(item.driveFileId ? { driveFileId: item.driveFileId } : {}),
          ...(item.sizeBytes !== undefined ? { sizeBytes: item.sizeBytes } : {}),
          ...(item.contentType !== undefined ? { contentType: item.contentType } : {}),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });

      const albumUpdate: Record<string, unknown> = {
        photoCount: updatedPhotoCount,
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (!hasCover && uniqueItems[0]?.imageUrl) {
        albumUpdate.coverImage = uniqueItems[0].imageUrl;
      }

      tx.update(albumRef, albumUpdate);
    });

    const createdDocs = await Promise.all(createdRefs.map((ref) => ref.get()));
    const photos = createdDocs.map((d) =>
      normalizePhotoDoc(d.id, (d.data() || {}) as Record<string, unknown>)
    );

    await logAuditEvent(db, {
      actorUid: caller.uid,
      actorEmail: caller.email,
      action: "gallery.photos.add",
      targetType: "gallery_album",
      targetId: albumId,
      meta: { addedCount: photos.length },
    });

    revalidatePath("/gallery");
    revalidatePath(`/gallery/${albumSlug}`);
    if (linkedEventId) revalidatePath(`/events/${linkedEventId}`);

    return NextResponse.json(
      {
        success: true,
        addedCount: photos.length,
        photoCount: updatedPhotoCount,
        photos,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "ALBUM_NOT_FOUND") {
      return NextResponse.json({ error: "Album not found." }, { status: 404 });
    }
    console.error("[Admin Gallery Photos API] Error saving photos:", error);
    return NextResponse.json(
      { error: "Failed to save album photos." },
      { status: 500 }
    );
  }
}
