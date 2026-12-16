import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  GALLERY_ALBUMS_COLLECTION,
  GALLERY_PHOTOS_COLLECTION,
} from "@/lib/firebase/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest) {
  try {
    await requireAdminRequest(req);
  } catch (error) {
    return authErrorResponse(error) ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const albumId = typeof body?.albumId === "string" ? body.albumId.trim() : "";
    const orderedPhotoIds = Array.isArray(body?.orderedPhotoIds)
      ? body.orderedPhotoIds.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      : [];

    if (!albumId || orderedPhotoIds.length === 0) {
      return NextResponse.json(
        { error: "albumId and orderedPhotoIds are required." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const albumSnap = await db.collection(GALLERY_ALBUMS_COLLECTION).doc(albumId).get();
    if (!albumSnap.exists) {
      return NextResponse.json({ error: "Album not found." }, { status: 404 });
    }

    const photosSnap = await db
      .collection(GALLERY_PHOTOS_COLLECTION)
      .where("albumId", "==", albumId)
      .get();

    const validIds = new Set(photosSnap.docs.map((d) => d.id));
    const filteredIds = orderedPhotoIds.filter((id) => validIds.has(id));

    const CHUNK_SIZE = 400;
    for (let i = 0; i < filteredIds.length; i += CHUNK_SIZE) {
      const batch = db.batch();
      filteredIds.slice(i, i + CHUNK_SIZE).forEach((photoId, localIdx) => {
        const ref = db.collection(GALLERY_PHOTOS_COLLECTION).doc(photoId);
        batch.update(ref, {
          order: i + localIdx,
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
    }

    const slug = String(albumSnap.data()?.slug || albumId);
    revalidatePath(`/gallery/${slug}`);
    revalidatePath("/gallery");

    return NextResponse.json({ success: true, updatedCount: filteredIds.length });
  } catch (error) {
    console.error("[Admin Gallery Reorder API] Error:", error);
    return NextResponse.json(
      { error: "Failed to reorder gallery photos." },
      { status: 500 }
    );
  }
}
