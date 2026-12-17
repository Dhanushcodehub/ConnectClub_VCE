import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { logAuditEvent } from "@/lib/firebase/auditLog";
import { getSafeMediaUrl } from "@/lib/security/sanitizeUrl";
import { sanitizeStoragePath } from "@/lib/security/galleryValidation";
import { deleteGalleryFileFromStorage } from "@/lib/firebase/galleryStorage";
import {
  GALLERY_ALBUMS_COLLECTION,
  GALLERY_PHOTOS_COLLECTION,
  normalizePhotoDoc,
} from "@/lib/firebase/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  let caller;
  try {
    caller = await requireAdminRequest(req);
  } catch (error) {
    return authErrorResponse(error) ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const db = getAdminDb();
    const photoRef = db.collection(GALLERY_PHOTOS_COLLECTION).doc(id);
    const existingSnap = await photoRef.get();
    if (!existingSnap.exists) {
      return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }

    const existing = existingSnap.data() || {};
    const oldStoragePath = sanitizeStoragePath(existing.storagePath);
    const oldImageUrl = typeof existing.imageUrl === "string" ? existing.imageUrl : "";
    const albumId = typeof existing.albumId === "string" ? existing.albumId : "";

    const updatePayload: Record<string, unknown> = {
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (typeof body.caption === "string") {
      updatePayload.caption = body.caption.trim().slice(0, 500);
    }
    if (typeof body.order === "number" && Number.isFinite(body.order) && body.order >= 0) {
      updatePayload.order = Math.round(body.order);
    }

    let replacedStorage = false;
    if (body.imageUrl !== undefined || body.storagePath !== undefined) {
      const nextUrl = getSafeMediaUrl(body.imageUrl, "");
      const nextStoragePath = sanitizeStoragePath(body.storagePath);
      if (!nextUrl || !nextStoragePath) {
        return NextResponse.json(
          { error: "Replacement image requires both a valid imageUrl and storagePath." },
          { status: 400 }
        );
      }
      updatePayload.imageUrl = nextUrl;
      updatePayload.storagePath = nextStoragePath;
      if (typeof body.sizeBytes === "number" && body.sizeBytes > 0) {
        updatePayload.sizeBytes = Math.round(body.sizeBytes);
      }
      if (typeof body.contentType === "string") {
        updatePayload.contentType = body.contentType.trim();
      }
      replacedStorage = Boolean(oldStoragePath && oldStoragePath !== nextStoragePath);
    }

    await photoRef.update(updatePayload);

    // If photo was replaced and the album cover used the old URL, keep album cover synced
    if (albumId) {
      const albumRef = db.collection(GALLERY_ALBUMS_COLLECTION).doc(albumId);
      const albumSnap = await albumRef.get();
      if (albumSnap.exists) {
        const albumData = albumSnap.data() || {};
        if (replacedStorage && albumData.coverImage === oldImageUrl && typeof updatePayload.imageUrl === "string") {
          await albumRef.update({
            coverImage: updatePayload.imageUrl,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        const slug = String(albumData.slug || albumId);
        revalidatePath(`/gallery/${slug}`);
        revalidatePath("/gallery");
      }
    }

    if (replacedStorage && oldStoragePath) {
      await deleteGalleryFileFromStorage(oldStoragePath);
    }

    await logAuditEvent(db, {
      actorUid: caller.uid,
      actorEmail: caller.email,
      action: replacedStorage ? "gallery.photo.replace" : "gallery.photo.update",
      targetType: "gallery_photo",
      targetId: id,
      meta: { albumId },
    });

    const updatedSnap = await photoRef.get();
    const photo = normalizePhotoDoc(
      updatedSnap.id,
      (updatedSnap.data() || {}) as Record<string, unknown>
    );

    return NextResponse.json({ success: true, photo });
  } catch (error) {
    console.error("[Admin Gallery Photo PATCH] Error:", error);
    return NextResponse.json(
      { error: "Failed to update photo." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  let caller;
  try {
    caller = await requireAdminRequest(req);
  } catch (error) {
    return authErrorResponse(error) ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const db = getAdminDb();
    const photoRef = db.collection(GALLERY_PHOTOS_COLLECTION).doc(id);

    let storagePathToDelete = "";
    let albumId = "";
    let albumSlug = "";
    let linkedEventId = "";
    let deletedImageUrl = "";

    await db.runTransaction(async (tx) => {
      const photoSnap = await tx.get(photoRef);
      if (!photoSnap.exists) {
        throw new Error("PHOTO_NOT_FOUND");
      }
      const pData = photoSnap.data() || {};
      storagePathToDelete = sanitizeStoragePath(pData.storagePath);
      albumId = typeof pData.albumId === "string" ? pData.albumId : "";
      deletedImageUrl = typeof pData.imageUrl === "string" ? pData.imageUrl : "";

      if (albumId) {
        const albumRef = db.collection(GALLERY_ALBUMS_COLLECTION).doc(albumId);
        const albumSnap = await tx.get(albumRef);
        const siblingSnap = await tx.get(
          db.collection(GALLERY_PHOTOS_COLLECTION).where("albumId", "==", albumId)
        );
        const remainingDocs = siblingSnap.docs.filter((d) => d.id !== id);
        if (albumSnap.exists) {
          const albumData = albumSnap.data() || {};
          albumSlug = typeof albumData.slug === "string" ? albumData.slug : albumId;
          linkedEventId = typeof albumData.eventId === "string" ? albumData.eventId.trim() : "";
          const albumUpdate: Record<string, unknown> = {
            photoCount: remainingDocs.length,
            updatedAt: FieldValue.serverTimestamp(),
          };
          if (albumData.coverImage === deletedImageUrl) {
            const nextCover = remainingDocs
              .sort((a, b) => Number(a.data()?.order || 0) - Number(b.data()?.order || 0))[0]
              ?.data()?.imageUrl;
            albumUpdate.coverImage = typeof nextCover === "string" ? nextCover : "";
          }
          tx.update(albumRef, albumUpdate);
        }
      }

      tx.delete(photoRef);
    });

    const storageResult = await deleteGalleryFileFromStorage(storagePathToDelete);

    await logAuditEvent(db, {
      actorUid: caller.uid,
      actorEmail: caller.email,
      action: "gallery.photo.delete",
      targetType: "gallery_photo",
      targetId: id,
      meta: {
        albumId,
        storagePath: storagePathToDelete,
        storageDeleted: storageResult.deleted,
      },
    });

    revalidatePath("/gallery");
    if (albumSlug) {
      revalidatePath(`/gallery/${albumSlug}`);
    }
    if (linkedEventId) {
      revalidatePath(`/events/${linkedEventId}`);
    }

    return NextResponse.json({
      success: true,
      deletedPhotoId: id,
      storageDeleted: storageResult.deleted,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "PHOTO_NOT_FOUND") {
      return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }
    console.error("[Admin Gallery Photo DELETE] Error:", error);
    return NextResponse.json(
      { error: "Failed to delete photo." },
      { status: 500 }
    );
  }
}
