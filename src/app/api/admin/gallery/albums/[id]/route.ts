import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { logAuditEvent } from "@/lib/firebase/auditLog";
import {
  GALLERY_ALBUMS_COLLECTION,
  GALLERY_PHOTOS_COLLECTION,
  normalizeAlbumDoc,
  normalizePhotoDoc,
} from "@/lib/firebase/gallery";
import {
  sanitizeAlbumInput,
  sanitizeStoragePath,
} from "@/lib/security/galleryValidation";
import { deleteGalleryFileFromStorage } from "@/lib/firebase/galleryStorage";
import { parseEventDateMs } from "@/lib/types/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdminRequest(req);
  } catch (error) {
    return authErrorResponse(error) ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const db = getAdminDb();
    const albumSnap = await db.collection(GALLERY_ALBUMS_COLLECTION).doc(id).get();
    if (!albumSnap.exists) {
      return NextResponse.json({ error: "Album not found." }, { status: 404 });
    }

    const album = normalizeAlbumDoc(
      albumSnap.id,
      (albumSnap.data() || {}) as Record<string, unknown>
    );

    const photosSnap = await db
      .collection(GALLERY_PHOTOS_COLLECTION)
      .where("albumId", "==", id)
      .get();

    const photos = photosSnap.docs
      .map((d) => normalizePhotoDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.order - b.order);

    return NextResponse.json({
      success: true,
      album,
      photos,
    });
  } catch (error) {
    console.error("[Admin Gallery API] Error loading album detail:", error);
    return NextResponse.json(
      { error: "Failed to load album details." },
      { status: 500 }
    );
  }
}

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
    const albumRef = db.collection(GALLERY_ALBUMS_COLLECTION).doc(id);
    const existingSnap = await albumRef.get();
    if (!existingSnap.exists) {
      return NextResponse.json({ error: "Album not found." }, { status: 404 });
    }

    const existingData = (existingSnap.data() || {}) as Record<string, unknown>;
    const oldSlug = typeof existingData.slug === "string" ? existingData.slug : id;
    const oldCoverStoragePath = sanitizeStoragePath(existingData.coverStoragePath);

    const parsed = sanitizeAlbumInput(body, false);
    if (!parsed.valid) {
      return NextResponse.json(
        { error: parsed.errors[0] || "Invalid album update.", errors: parsed.errors },
        { status: 400 }
      );
    }

    const updatePayload: Record<string, unknown> = {
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (body.title !== undefined) updatePayload.title = parsed.data.title;
    if (body.description !== undefined) updatePayload.description = parsed.data.description;
    if (body.category !== undefined) updatePayload.category = parsed.data.category;
    if (body.eventDate !== undefined) {
      updatePayload.eventDate = parsed.data.eventDate;
      updatePayload.eventDateMs = parseEventDateMs(parsed.data.eventDate) || Date.now();
    }
    if (body.eventId !== undefined) updatePayload.eventId = parsed.data.eventId;
    if (body.coverImage !== undefined) updatePayload.coverImage = parsed.data.coverImage;
    if (body.coverStoragePath !== undefined) {
      updatePayload.coverStoragePath = parsed.data.coverStoragePath;
    }
    if (body.googleDriveUrl !== undefined) {
      updatePayload.googleDriveUrl = parsed.data.googleDriveUrl ?? null;
    }

    let newSlug = oldSlug;
    if (body.slug !== undefined && parsed.data.slug !== oldSlug) {
      const slugConflict = await db
        .collection(GALLERY_ALBUMS_COLLECTION)
        .where("slug", "==", parsed.data.slug)
        .limit(1)
        .get();
      if (!slugConflict.empty && slugConflict.docs[0].id !== id) {
        return NextResponse.json(
          { error: `Another album already uses slug "${parsed.data.slug}".` },
          { status: 409 }
        );
      }
      newSlug = parsed.data.slug;
      updatePayload.slug = newSlug;
    }

    const publishedChanged =
      body.published !== undefined &&
      Boolean(body.published) !== Boolean(existingData.published);

    if (body.published !== undefined) {
      updatePayload.published = Boolean(body.published);
    }

    await albumRef.update(updatePayload);

    // Sync `published` flag onto all child photos so Firestore rules can enforce photo visibility
    if (publishedChanged) {
      const newPublished = Boolean(body.published);
      const photosSnap = await db
        .collection(GALLERY_PHOTOS_COLLECTION)
        .where("albumId", "==", id)
        .get();

      const CHUNK_SIZE = 400;
      for (let i = 0; i < photosSnap.docs.length; i += CHUNK_SIZE) {
        const batch = db.batch();
        for (const photoDoc of photosSnap.docs.slice(i, i + CHUNK_SIZE)) {
          batch.update(photoDoc.ref, { published: newPublished });
        }
        await batch.commit();
      }
    }

    // Clean up replaced cover file in Storage only if it was in gallery/covers/
    if (
      body.coverStoragePath !== undefined &&
      oldCoverStoragePath &&
      oldCoverStoragePath !== parsed.data.coverStoragePath &&
      oldCoverStoragePath.startsWith("gallery/covers/")
    ) {
      await deleteGalleryFileFromStorage(oldCoverStoragePath);
    }

    await logAuditEvent(db, {
      actorUid: caller.uid,
      actorEmail: caller.email,
      action: "gallery.album.update",
      targetType: "gallery_album",
      targetId: id,
      meta: { updatedFields: Object.keys(updatePayload) },
    });

    const updatedSnap = await albumRef.get();
    const album = normalizeAlbumDoc(
      updatedSnap.id,
      (updatedSnap.data() || {}) as Record<string, unknown>
    );

    revalidatePath("/gallery");
    revalidatePath(`/gallery/${oldSlug}`);
    if (newSlug !== oldSlug) {
      revalidatePath(`/gallery/${newSlug}`);
    }
    const oldEventId = typeof existingData.eventId === "string" ? existingData.eventId.trim() : "";
    if (oldEventId) revalidatePath(`/events/${oldEventId}`);
    if (album.eventId && album.eventId !== oldEventId) {
      revalidatePath(`/events/${album.eventId}`);
    }
    revalidatePath("/sitemap.xml");

    return NextResponse.json({ success: true, album });
  } catch (error) {
    console.error("[Admin Gallery API] Error updating album:", error);
    return NextResponse.json(
      { error: "Failed to update gallery album." },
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
    const albumRef = db.collection(GALLERY_ALBUMS_COLLECTION).doc(id);
    const albumSnap = await albumRef.get();

    if (!albumSnap.exists) {
      return NextResponse.json({ error: "Album not found." }, { status: 404 });
    }

    const albumData = (albumSnap.data() || {}) as Record<string, unknown>;
    const slug = typeof albumData.slug === "string" ? albumData.slug : id;
    const coverStoragePath = sanitizeStoragePath(albumData.coverStoragePath);

    const photosSnap = await db
      .collection(GALLERY_PHOTOS_COLLECTION)
      .where("albumId", "==", id)
      .get();

    const storagePaths = new Set<string>();
    if (coverStoragePath) {
      storagePaths.add(coverStoragePath);
    }
    for (const pDoc of photosSnap.docs) {
      const pPath = sanitizeStoragePath(pDoc.data()?.storagePath);
      if (pPath) storagePaths.add(pPath);
    }

    // Delete Storage files in bounded parallel batches
    const pathsArray = Array.from(storagePaths);
    for (let i = 0; i < pathsArray.length; i += 10) {
      await Promise.all(
        pathsArray.slice(i, i + 10).map((p) => deleteGalleryFileFromStorage(p))
      );
    }

    // Delete all photo docs in batches + delete album doc
    const CHUNK_SIZE = 400;
    for (let i = 0; i < photosSnap.docs.length; i += CHUNK_SIZE) {
      const batch = db.batch();
      for (const pDoc of photosSnap.docs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(pDoc.ref);
      }
      await batch.commit();
    }
    await albumRef.delete();

    await logAuditEvent(db, {
      actorUid: caller.uid,
      actorEmail: caller.email,
      action: "gallery.album.delete",
      targetType: "gallery_album",
      targetId: id,
      meta: {
        title: albumData.title,
        deletedPhotosCount: photosSnap.docs.length,
        deletedStorageObjects: pathsArray.length,
      },
    });

    revalidatePath("/gallery");
    revalidatePath(`/gallery/${slug}`);
    const deletedEventId = typeof albumData.eventId === "string" ? albumData.eventId.trim() : "";
    if (deletedEventId) revalidatePath(`/events/${deletedEventId}`);
    revalidatePath("/sitemap.xml");

    return NextResponse.json({
      success: true,
      deletedAlbumId: id,
      deletedPhotosCount: photosSnap.docs.length,
    });
  } catch (error) {
    console.error("[Admin Gallery API] Error deleting album:", error);
    return NextResponse.json(
      { error: "Failed to delete gallery album." },
      { status: 500 }
    );
  }
}
