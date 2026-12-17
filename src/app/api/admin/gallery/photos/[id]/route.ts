import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { logAuditEvent } from "@/lib/firebase/auditLog";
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
    return (
      authErrorResponse(error) ??
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );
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
    if (typeof body.published === "boolean") {
      updatePayload.published = body.published;
    }

    await photoRef.update(updatePayload);

    let linkedEventId = "";
    let slug = albumId;
    if (albumId) {
      const albumSnap = await db.collection(GALLERY_ALBUMS_COLLECTION).doc(albumId).get();
      if (albumSnap.exists) {
        const albumData = albumSnap.data() || {};
        slug = String(albumData.slug || albumId);
        linkedEventId =
          typeof albumData.eventId === "string" ? albumData.eventId.trim() : "";
      }
      revalidatePath(`/gallery/${slug}`);
      revalidatePath("/gallery");
      if (linkedEventId) revalidatePath(`/events/${linkedEventId}`);
    }

    await logAuditEvent(db, {
      actorUid: caller.uid,
      actorEmail: caller.email,
      action: "gallery.photo.update",
      targetType: "gallery_photo",
      targetId: id,
      meta: { albumId, updatedFields: Object.keys(updatePayload) },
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
    return (
      authErrorResponse(error) ??
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );
  }

  try {
    const { id } = await context.params;
    const db = getAdminDb();
    const photoRef = db.collection(GALLERY_PHOTOS_COLLECTION).doc(id);

    let albumId = "";
    let albumSlug = "";
    let linkedEventId = "";
    let deletedImageUrl = "";
    let remainingCount = 0;

    await db.runTransaction(async (tx) => {
      const photoSnap = await tx.get(photoRef);
      if (!photoSnap.exists) {
        throw new Error("PHOTO_NOT_FOUND");
      }
      const pData = photoSnap.data() || {};
      albumId = typeof pData.albumId === "string" ? pData.albumId : "";
      deletedImageUrl = typeof pData.imageUrl === "string" ? pData.imageUrl : "";

      if (albumId) {
        const albumRef = db.collection(GALLERY_ALBUMS_COLLECTION).doc(albumId);
        const albumSnap = await tx.get(albumRef);
        const siblingSnap = await tx.get(
          db.collection(GALLERY_PHOTOS_COLLECTION).where("albumId", "==", albumId)
        );
        const remainingDocs = siblingSnap.docs.filter((d) => d.id !== id);
        remainingCount = remainingDocs.length;
        if (albumSnap.exists) {
          const albumData = albumSnap.data() || {};
          albumSlug = typeof albumData.slug === "string" ? albumData.slug : albumId;
          linkedEventId =
            typeof albumData.eventId === "string" ? albumData.eventId.trim() : "";
          const albumUpdate: Record<string, unknown> = {
            photoCount: remainingDocs.length,
            updatedAt: FieldValue.serverTimestamp(),
          };
          if (albumData.coverImage === deletedImageUrl) {
            const firstRemaining = remainingDocs
              .sort((a, b) => Number(a.data()?.order || 0) - Number(b.data()?.order || 0))[0]
              ?.data();
            const nextFileId =
              typeof firstRemaining?.driveFileId === "string"
                ? firstRemaining.driveFileId.trim()
                : "";
            const nextUrl =
              nextFileId
                ? `/api/gallery/drive-image/${encodeURIComponent(nextFileId)}`
                : typeof firstRemaining?.imageUrl === "string"
                  ? firstRemaining.imageUrl
                  : "";
            albumUpdate.coverImage = nextUrl;
          }
          tx.update(albumRef, albumUpdate);
        }
      }

      tx.delete(photoRef);
    });

    await logAuditEvent(db, {
      actorUid: caller.uid,
      actorEmail: caller.email,
      action: "gallery.photo.delete",
      targetType: "gallery_photo",
      targetId: id,
      meta: { albumId, remainingCount },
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
      photoCount: remainingCount,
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
