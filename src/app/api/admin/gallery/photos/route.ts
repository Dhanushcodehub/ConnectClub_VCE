import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { logAuditEvent } from "@/lib/firebase/auditLog";
import { getSafeMediaUrl } from "@/lib/security/sanitizeUrl";
import { sanitizeStoragePath } from "@/lib/security/galleryValidation";
import {
  buildDriveImageProxyUrl,
  DRIVE_FILE_ID_PATTERN,
} from "@/lib/types/gallery";
import {
  GALLERY_ALBUMS_COLLECTION,
  GALLERY_PHOTOS_COLLECTION,
  normalizeAlbumDoc,
  normalizePhotoDoc,
} from "@/lib/firebase/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdminRequest(req);
  } catch (error) {
    return (
      authErrorResponse(error) ??
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const albumIdFilter = (searchParams.get("albumId") || "").trim();
    const statusFilter = (searchParams.get("status") || "published").trim().toLowerCase();

    const db = getAdminDb();
    const [albumsSnap, photosSnap] = await Promise.all([
      db.collection(GALLERY_ALBUMS_COLLECTION).get(),
      albumIdFilter
        ? db
            .collection(GALLERY_PHOTOS_COLLECTION)
            .where("albumId", "==", albumIdFilter)
            .get()
        : db.collection(GALLERY_PHOTOS_COLLECTION).limit(400).get(),
    ]);

    const albumMap = new Map(
      albumsSnap.docs.map((d) => {
        const alb = normalizeAlbumDoc(d.id, (d.data() || {}) as Record<string, unknown>);
        return [d.id, alb] as const;
      })
    );

    const photos = photosSnap.docs
      .map((d) => normalizePhotoDoc(d.id, (d.data() || {}) as Record<string, unknown>))
      .map((p) => {
        const alb = albumMap.get(p.albumId);
        return {
          ...p,
          albumTitle: alb?.title || "Unknown Album",
          albumSlug: alb?.slug || "",
          albumPublished: Boolean(alb?.published),
          albumCoverImage: alb?.coverImage || "",
        };
      })
      .filter((p) => {
        if (statusFilter === "published") {
          return p.published && p.albumPublished;
        }
        if (statusFilter === "draft") {
          return !p.published || !p.albumPublished;
        }
        return true;
      })
      .sort((a, b) => {
        if (albumIdFilter) return a.order - b.order;
        const tB = Date.parse(b.createdAt) || 0;
        const tA = Date.parse(a.createdAt) || 0;
        if (tB !== tA) return tB - tA;
        return a.order - b.order;
      });

    return NextResponse.json({
      success: true,
      count: photos.length,
      photos,
    });
  } catch (error) {
    console.error("[Admin Gallery Photos GET] Error:", error);
    return NextResponse.json(
      { error: "Failed to load gallery photos." },
      { status: 500 }
    );
  }
}

interface IncomingPhotoItem {
  imageUrl?: unknown;
  storagePath?: unknown;
  caption?: unknown;
  driveFileId?: unknown;
  fileName?: unknown;
  mimeType?: unknown;
  sizeBytes?: unknown;
  contentType?: unknown;
}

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
      const driveFileId =
        typeof item.driveFileId === "string" &&
        DRIVE_FILE_ID_PATTERN.test(item.driveFileId.trim())
          ? item.driveFileId.trim()
          : null;
      const imageUrl = driveFileId
        ? buildDriveImageProxyUrl(driveFileId)
        : getSafeMediaUrl(item.imageUrl, "");
      const storagePath = sanitizeStoragePath(item.storagePath);
      const caption =
        typeof item.caption === "string" ? item.caption.trim().slice(0, 500) : "";
      const fileName =
        typeof item.fileName === "string" ? item.fileName.trim().slice(0, 300) : "";
      const mimeType =
        typeof item.mimeType === "string"
          ? item.mimeType.trim()
          : typeof item.contentType === "string"
            ? item.contentType.trim()
            : undefined;
      const sizeBytes =
        typeof item.sizeBytes === "number" && item.sizeBytes > 0
          ? Math.round(item.sizeBytes)
          : undefined;
      return {
        imageUrl,
        storagePath,
        caption,
        driveFileId,
        fileName,
        mimeType,
        sizeBytes,
      };
    });

    if (sanitizedItems.some((item) => !item.imageUrl || (!item.driveFileId && !item.storagePath))) {
      return NextResponse.json(
        { error: "Each photo must reference a valid Google Drive file ID or safe image path." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const albumRef = db.collection(GALLERY_ALBUMS_COLLECTION).doc(albumId);

    const existingPhotosSnap = await db
      .collection(GALLERY_PHOTOS_COLLECTION)
      .where("albumId", "==", albumId)
      .get();

    const existingStoragePaths = new Set(
      existingPhotosSnap.docs
        .map((d) => String(d.data()?.storagePath || ""))
        .filter(Boolean)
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
        (!item.storagePath || !existingStoragePaths.has(item.storagePath)) &&
        (!item.driveFileId || !existingDriveIds.has(item.driveFileId)) &&
        arr.findIndex((other) =>
          item.driveFileId
            ? other.driveFileId === item.driveFileId
            : other.storagePath === item.storagePath
        ) === idx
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
      const hasCover =
        typeof albumData.coverImage === "string" && albumData.coverImage.trim().length > 0;

      uniqueItems.forEach((item, idx) => {
        const photoRef = db.collection(GALLERY_PHOTOS_COLLECTION).doc();
        createdRefs.push(photoRef);
        tx.set(photoRef, {
          albumId,
          imageUrl: item.imageUrl,
          storagePath: item.storagePath || "",
          caption: item.caption,
          order: maxOrder + 1 + idx,
          published: isPublished,
          source: item.driveFileId ? "google-drive" : "storage",
          ...(item.driveFileId ? { driveFileId: item.driveFileId } : {}),
          ...(item.fileName ? { fileName: item.fileName } : {}),
          ...(item.sizeBytes !== undefined ? { sizeBytes: item.sizeBytes } : {}),
          ...(item.mimeType !== undefined
            ? { mimeType: item.mimeType, contentType: item.mimeType }
            : {}),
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
