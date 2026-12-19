import {
  collection,
  getDocs,
  limit as fsLimit,
  orderBy,
  query,
  startAfter,
  where,
  doc as fsDoc,
  getDoc,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase/config";
import { getAdminDb } from "@/lib/firebase/admin";
import { getSafeMediaUrl } from "@/lib/security/sanitizeUrl";
import {
  GalleryAlbum,
  GalleryPhoto,
  ShowcaseGalleryPhoto,
  buildDriveImageProxyUrl,
  normalizeGalleryMimeType,
  parseEventDateMs,
} from "@/lib/types/gallery";

export const GALLERY_ALBUMS_COLLECTION = "gallery_albums";
export const GALLERY_PHOTOS_COLLECTION = "gallery_photos";

function toIsoString(val: unknown): string {
  if (!val) return "";
  try {
    if (typeof val === "string") return val;
    if (typeof val === "object" && val !== null) {
      const maybeTs = val as { toDate?: () => Date; seconds?: number };
      if (typeof maybeTs.toDate === "function") {
        const dt = maybeTs.toDate();
        return dt instanceof Date && !Number.isNaN(dt.getTime())
          ? dt.toISOString()
          : "";
      }
      if (typeof maybeTs.seconds === "number" && Number.isFinite(maybeTs.seconds)) {
        const dt = new Date(maybeTs.seconds * 1000);
        return !Number.isNaN(dt.getTime()) ? dt.toISOString() : "";
      }
    }
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      return val.toISOString();
    }
  } catch {
    return "";
  }
  return "";
}

function safeTimestampMs(iso: string): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function safeNormalizeAlbum(id: string, raw: unknown): GalleryAlbum | null {
  try {
    if (!raw || typeof raw !== "object") return null;
    return normalizeAlbumDoc(id, raw as Record<string, unknown>);
  } catch (err) {
    console.error(`[Gallery] Skipping malformed album document "${id}":`, err);
    return null;
  }
}

function safeNormalizePhoto(id: string, raw: unknown): GalleryPhoto | null {
  try {
    if (!raw || typeof raw !== "object") return null;
    return normalizePhotoDoc(id, raw as Record<string, unknown>);
  } catch (err) {
    console.error(`[Gallery] Skipping malformed photo document "${id}":`, err);
    return null;
  }
}

export function normalizeAlbumDoc(id: string, data: Record<string, unknown>): GalleryAlbum {
  const eventDate = typeof data.eventDate === "string" ? data.eventDate : "";
  const rawMs = typeof data.eventDateMs === "number" ? data.eventDateMs : parseEventDateMs(eventDate);
  const coverRaw = typeof data.coverImage === "string" ? data.coverImage : "";
  return {
    id,
    title: typeof data.title === "string" ? data.title : "Untitled Album",
    slug: typeof data.slug === "string" ? data.slug : id,
    description: typeof data.description === "string" ? data.description : "",
    category: typeof data.category === "string" ? data.category : "Workshops",
    eventDate,
    eventDateMs: rawMs,
    eventId: typeof data.eventId === "string" ? data.eventId : null,
    coverImage: coverRaw ? getSafeMediaUrl(coverRaw, "") : "",
    coverStoragePath:
      typeof data.coverStoragePath === "string" ? data.coverStoragePath : undefined,
    googleDriveUrl:
      typeof data.googleDriveUrl === "string" && data.googleDriveUrl.trim()
        ? data.googleDriveUrl.trim()
        : null,
    published: Boolean(data.published),
    photoCount: typeof data.photoCount === "number" && data.photoCount >= 0 ? data.photoCount : 0,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function normalizePhotoDoc(id: string, data: Record<string, unknown>): GalleryPhoto {
  const driveFileId =
    typeof data.driveFileId === "string" && data.driveFileId.trim()
      ? data.driveFileId.trim()
      : null;
  const source =
    typeof data.source === "string" && data.source.trim()
      ? data.source.trim()
      : driveFileId
        ? "google-drive"
        : "storage";
  const imgRaw = typeof data.imageUrl === "string" ? data.imageUrl : "";
  const safeImg = imgRaw ? getSafeMediaUrl(imgRaw, "") : "";

  // Canonicalize Drive-backed photos to the internal proxy endpoint and never trust ephemeral Drive thumbnails
  const resolvedImageUrl =
    driveFileId &&
    (source === "google-drive" ||
      !safeImg ||
      safeImg.includes("googleusercontent.com") ||
      safeImg.includes("drive.google.com"))
      ? buildDriveImageProxyUrl(driveFileId)
      : safeImg;

  const rawMime =
    typeof data.mimeType === "string" && data.mimeType.trim()
      ? data.mimeType
      : typeof data.contentType === "string"
        ? data.contentType
        : "";
  const mimeType = rawMime ? normalizeGalleryMimeType(rawMime) : undefined;

  return {
    id,
    albumId: typeof data.albumId === "string" ? data.albumId : "",
    imageUrl: resolvedImageUrl,
    storagePath: typeof data.storagePath === "string" ? data.storagePath : "",
    caption: typeof data.caption === "string" ? data.caption : "",
    order: typeof data.order === "number" ? data.order : 0,
    published: Boolean(data.published),
    driveFileId,
    fileName: typeof data.fileName === "string" ? data.fileName : undefined,
    mimeType,
    source,
    sizeBytes: typeof data.sizeBytes === "number" ? data.sizeBytes : undefined,
    contentType: mimeType,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function tryGetAdminDb() {
  try {
    return getAdminDb();
  } catch {
    return null;
  }
}

export async function getPublishedGalleryAlbums(options?: {
  category?: string;
  search?: string;
  sort?: "latest" | "oldest";
}): Promise<GalleryAlbum[]> {
  let albums: GalleryAlbum[] = [];

  const adminDb = tryGetAdminDb();
  if (adminDb) {
    try {
      const snap = await adminDb
        .collection(GALLERY_ALBUMS_COLLECTION)
        .where("published", "==", true)
        .get();
      albums = snap.docs
        .map((d) => safeNormalizeAlbum(d.id, d.data()))
        .filter((a): a is GalleryAlbum => a !== null);
    } catch (error) {
      console.error("[Gallery] Admin SDK error loading published albums:", error);
      albums = [];
    }
  } else if (isFirebaseConfigured && db) {
    try {
      const q = query(
        collection(db, GALLERY_ALBUMS_COLLECTION),
        where("published", "==", true)
      );
      const snap = await getDocs(q);
      albums = snap.docs
        .map((d) => safeNormalizeAlbum(d.id, d.data()))
        .filter((a): a is GalleryAlbum => a !== null);
    } catch (error) {
      console.error("[Gallery] Client SDK error loading published albums:", error);
      albums = [];
    }
  }

  // Filter strictly published in memory as a defense-in-depth check
  albums = albums.filter((a) => a.published === true);

  if (options?.category && options.category !== "All") {
    const targetCat = options.category.trim().toLowerCase();
    albums = albums.filter((a) => a.category.toLowerCase() === targetCat);
  }

  if (options?.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase();
    albums = albums.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }

  const sortOrder = options?.sort === "oldest" ? "oldest" : "latest";
  albums.sort((a, b) => {
    const msA = a.eventDateMs || safeTimestampMs(a.createdAt);
    const msB = b.eventDateMs || safeTimestampMs(b.createdAt);
    return sortOrder === "oldest" ? msA - msB : msB - msA;
  });

  return albums;
}

export async function getPublishedAlbumBySlug(slug: string): Promise<GalleryAlbum | null> {
  if (!slug || typeof slug !== "string") return null;
  const cleanSlug = slug.trim().toLowerCase();

  const adminDb = tryGetAdminDb();
  if (adminDb) {
    try {
      const snap = await adminDb
        .collection(GALLERY_ALBUMS_COLLECTION)
        .where("slug", "==", cleanSlug)
        .where("published", "==", true)
        .limit(1)
        .get();
      if (snap.empty) return null;
      const album = normalizeAlbumDoc(
        snap.docs[0].id,
        snap.docs[0].data() as Record<string, unknown>
      );
      return album.published ? album : null;
    } catch (error) {
      console.error("[Gallery] Error fetching album by slug via Admin SDK:", error);
      return null;
    }
  }

  if (isFirebaseConfigured && db) {
    try {
      const q = query(
        collection(db, GALLERY_ALBUMS_COLLECTION),
        where("slug", "==", cleanSlug),
        where("published", "==", true),
        fsLimit(1)
      );
      const snap = await getDocs(q);
      if (snap.empty) return null;
      const album = normalizeAlbumDoc(
        snap.docs[0].id,
        snap.docs[0].data() as Record<string, unknown>
      );
      return album.published ? album : null;
    } catch (error) {
      console.error("[Gallery] Error fetching album by slug via Client SDK:", error);
      return null;
    }
  }

  return null;
}

export async function getPublishedAlbumPhotos(
  albumId: string,
  options?: { limit?: number; cursorId?: string | null }
): Promise<{ photos: GalleryPhoto[]; nextCursor: string | null; hasMore: boolean }> {
  const pageSize = Math.min(Math.max(options?.limit ?? 24, 1), 60);
  const cursorId = options?.cursorId?.trim() || null;

  const adminDb = tryGetAdminDb();
  if (adminDb) {
    try {
      // Verify album is still published before querying photos
      const albumSnap = await adminDb.collection(GALLERY_ALBUMS_COLLECTION).doc(albumId).get();
      if (!albumSnap.exists || !albumSnap.data()?.published) {
        return { photos: [], nextCursor: null, hasMore: false };
      }

      let q = adminDb
        .collection(GALLERY_PHOTOS_COLLECTION)
        .where("albumId", "==", albumId)
        .where("published", "==", true)
        .orderBy("order", "asc")
        .limit(pageSize + 1);

      if (cursorId) {
        const cursorSnap = await adminDb.collection(GALLERY_PHOTOS_COLLECTION).doc(cursorId).get();
        if (cursorSnap.exists && cursorSnap.data()?.albumId === albumId) {
          q = q.startAfter(cursorSnap);
        }
      }

      const snap = await q.get();
      const hasMore = snap.docs.length > pageSize;
      const sliceDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
      const photos = sliceDocs
        .map((d) => normalizePhotoDoc(d.id, d.data() as Record<string, unknown>))
        .filter((p) => p.imageUrl);
      const nextCursor = hasMore ? sliceDocs[sliceDocs.length - 1]?.id ?? null : null;

      return { photos, nextCursor, hasMore };
    } catch (error) {
      console.error("[Gallery] Error loading album photos via Admin SDK:", error);
      // Fallback query without composite index if index not yet deployed in dev
      try {
        const allSnap = await adminDb
          .collection(GALLERY_PHOTOS_COLLECTION)
          .where("albumId", "==", albumId)
          .get();
        const all = allSnap.docs
          .map((d) => normalizePhotoDoc(d.id, d.data() as Record<string, unknown>))
          .filter((p) => p.published && p.imageUrl)
          .sort((a, b) => a.order - b.order);
        const startIdx = cursorId ? Math.max(0, all.findIndex((p) => p.id === cursorId) + 1) : 0;
        const page = all.slice(startIdx, startIdx + pageSize);
        const hasMore = startIdx + pageSize < all.length;
        return {
          photos: page,
          nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
          hasMore,
        };
      } catch {
        return { photos: [], nextCursor: null, hasMore: false };
      }
    }
  }

  if (isFirebaseConfigured && db) {
    try {
      const albumSnap = await getDoc(fsDoc(db, GALLERY_ALBUMS_COLLECTION, albumId));
      if (!albumSnap.exists() || !albumSnap.data()?.published) {
        return { photos: [], nextCursor: null, hasMore: false };
      }

      const constraints = [
        where("albumId", "==", albumId),
        where("published", "==", true),
        orderBy("order", "asc"),
      ];

      let q = query(collection(db, GALLERY_PHOTOS_COLLECTION), ...constraints, fsLimit(pageSize + 1));

      if (cursorId) {
        const cursorSnap = await getDoc(fsDoc(db, GALLERY_PHOTOS_COLLECTION, cursorId));
        if (cursorSnap.exists()) {
          q = query(
            collection(db, GALLERY_PHOTOS_COLLECTION),
            ...constraints,
            startAfter(cursorSnap),
            fsLimit(pageSize + 1)
          );
        }
      }

      const snap = await getDocs(q);
      const hasMore = snap.docs.length > pageSize;
      const sliceDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
      const photos = sliceDocs
        .map((d) => normalizePhotoDoc(d.id, d.data() as Record<string, unknown>))
        .filter((p) => p.imageUrl);
      const nextCursor = hasMore ? sliceDocs[sliceDocs.length - 1]?.id ?? null : null;
      return { photos, nextCursor, hasMore };
    } catch (error) {
      console.error("[Gallery] Client SDK fallback error loading photos:", error);
      return { photos: [], nextCursor: null, hasMore: false };
    }
  }

  return { photos: [], nextCursor: null, hasMore: false };
}

export interface PublishedEventGalleryResult {
  album: GalleryAlbum | null;
  photos: GalleryPhoto[];
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Resolves the published gallery album & photos belonging exclusively to `event.id`.
 * Never returns unpublished albums/photos or albums bound to a different event.
 */
export async function getPublishedEventGallery(event: {
  id: string;
  galleryAlbumId?: string | null;
}): Promise<PublishedEventGalleryResult> {
  if (!event?.id) {
    return { album: null, photos: [], nextCursor: null, hasMore: false };
  }

  let matchedAlbum: GalleryAlbum | null = null;
  const preferredAlbumId =
    typeof event.galleryAlbumId === "string" ? event.galleryAlbumId.trim() : "";

  const adminDb = tryGetAdminDb();
  if (adminDb) {
    try {
      if (preferredAlbumId) {
        const albumSnap = await adminDb
          .collection(GALLERY_ALBUMS_COLLECTION)
          .doc(preferredAlbumId)
          .get();
        if (albumSnap.exists) {
          const candidate = normalizeAlbumDoc(
            albumSnap.id,
            (albumSnap.data() || {}) as Record<string, unknown>
          );
          if (
            candidate.published &&
            (!candidate.eventId || candidate.eventId === event.id)
          ) {
            matchedAlbum = candidate;
          }
        }
      }

      if (!matchedAlbum) {
        const byEventSnap = await adminDb
          .collection(GALLERY_ALBUMS_COLLECTION)
          .where("eventId", "==", event.id)
          .where("published", "==", true)
          .limit(1)
          .get();
        if (!byEventSnap.empty) {
          const docSnap = byEventSnap.docs[0];
          const candidate = normalizeAlbumDoc(
            docSnap.id,
            (docSnap.data() || {}) as Record<string, unknown>
          );
          if (candidate.published && candidate.eventId === event.id) {
            matchedAlbum = candidate;
          }
        }
      }
    } catch (error) {
      console.error("[Gallery] Admin SDK error loading event gallery:", error);
    }
  } else if (isFirebaseConfigured && db) {
    try {
      if (preferredAlbumId) {
        const albumSnap = await getDoc(
          fsDoc(db, GALLERY_ALBUMS_COLLECTION, preferredAlbumId)
        );
        if (albumSnap.exists()) {
          const candidate = normalizeAlbumDoc(
            albumSnap.id,
            (albumSnap.data() || {}) as Record<string, unknown>
          );
          if (
            candidate.published &&
            (!candidate.eventId || candidate.eventId === event.id)
          ) {
            matchedAlbum = candidate;
          }
        }
      }

      if (!matchedAlbum) {
        const q = query(
          collection(db, GALLERY_ALBUMS_COLLECTION),
          where("eventId", "==", event.id),
          where("published", "==", true),
          fsLimit(1)
        );
        const byEventSnap = await getDocs(q);
        if (!byEventSnap.empty) {
          const docSnap = byEventSnap.docs[0];
          const candidate = normalizeAlbumDoc(
            docSnap.id,
            (docSnap.data() || {}) as Record<string, unknown>
          );
          if (candidate.published && candidate.eventId === event.id) {
            matchedAlbum = candidate;
          }
        }
      }
    } catch (error) {
      console.error("[Gallery] Client SDK error loading event gallery:", error);
    }
  }

  if (!matchedAlbum || !matchedAlbum.published) {
    return { album: null, photos: [], nextCursor: null, hasMore: false };
  }

  const { photos, nextCursor, hasMore } = await getPublishedAlbumPhotos(
    matchedAlbum.id,
    { limit: 24 }
  );

  return {
    album: matchedAlbum,
    photos,
    nextCursor,
    hasMore,
  };
}

/**
 * Loads published photos across all published gallery albums for the public `/gallery` showcase.
 * Guarantees unpublished albums and unpublished photos are strictly excluded.
 */
export async function getPublishedShowcasePhotos(options?: {
  totalLimit?: number;
}): Promise<{ albums: GalleryAlbum[]; photos: ShowcaseGalleryPhoto[] }> {
  const maxTotal = Math.min(Math.max(options?.totalLimit ?? 150, 1), 300);
  const adminDb = tryGetAdminDb();

  let albums: GalleryAlbum[] = [];
  let rawPhotos: GalleryPhoto[] = [];

  if (adminDb) {
    try {
      const [albumsSnap, photosSnap] = await Promise.all([
        adminDb
          .collection(GALLERY_ALBUMS_COLLECTION)
          .where("published", "==", true)
          .get(),
        adminDb
          .collection(GALLERY_PHOTOS_COLLECTION)
          .where("published", "==", true)
          .get(),
      ]);

      albums = albumsSnap.docs
        .map((d) => safeNormalizeAlbum(d.id, d.data()))
        .filter((a): a is GalleryAlbum => a !== null && a.published === true);

      rawPhotos = photosSnap.docs
        .map((d) => safeNormalizePhoto(d.id, d.data()))
        .filter((p): p is GalleryPhoto => p !== null);
    } catch (error) {
      console.error("[Gallery] Admin SDK error loading showcase:", error);
      albums = [];
      rawPhotos = [];
    }
  } else if (isFirebaseConfigured && db) {
    try {
      const [albumsSnap, photosSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, GALLERY_ALBUMS_COLLECTION),
            where("published", "==", true)
          )
        ),
        getDocs(
          query(
            collection(db, GALLERY_PHOTOS_COLLECTION),
            where("published", "==", true)
          )
        ),
      ]);

      albums = albumsSnap.docs
        .map((d) => safeNormalizeAlbum(d.id, d.data()))
        .filter((a): a is GalleryAlbum => a !== null && a.published === true);

      rawPhotos = photosSnap.docs
        .map((d) => safeNormalizePhoto(d.id, d.data()))
        .filter((p): p is GalleryPhoto => p !== null);
    } catch (error) {
      console.error("[Gallery] Client SDK error loading showcase:", error);
      albums = [];
      rawPhotos = [];
    }
  }

  albums.sort((a, b) => {
    const msA = a.eventDateMs || safeTimestampMs(a.createdAt);
    const msB = b.eventDateMs || safeTimestampMs(b.createdAt);
    return msB - msA;
  });

  if (albums.length === 0) {
    return { albums: [], photos: [] };
  }

  const albumMap = new Map<string, GalleryAlbum>();
  for (const alb of albums) {
    if (alb.published) albumMap.set(alb.id, alb);
  }

  const showcase: ShowcaseGalleryPhoto[] = [];
  for (const photo of rawPhotos) {
    if (!photo.published || !photo.imageUrl) continue;
    const parentAlbum = albumMap.get(photo.albumId);
    if (!parentAlbum || !parentAlbum.published) continue;
    showcase.push({
      ...photo,
      albumTitle: parentAlbum.title,
      albumSlug: parentAlbum.slug,
      albumCategory: parentAlbum.category,
      googleDriveUrl: parentAlbum.googleDriveUrl ?? null,
    });
  }

  // Group nicely by album recency and photo order
  showcase.sort((a, b) => {
    const albA = albumMap.get(a.albumId);
    const albB = albumMap.get(b.albumId);
    const msA = albA?.eventDateMs || safeTimestampMs(albA?.createdAt || "");
    const msB = albB?.eventDateMs || safeTimestampMs(albB?.createdAt || "");
    if (msB !== msA) return msB - msA;
    if (a.albumId !== b.albumId) return a.albumId.localeCompare(b.albumId);
    return a.order - b.order;
  });

  // Fallback cover cards for published albums that have a cover image but 0 imported photos yet
  const representedAlbums = new Set(showcase.map((p) => p.albumId));
  for (const alb of albums) {
    if (!representedAlbums.has(alb.id) && alb.coverImage) {
      showcase.push({
        id: `cover-${alb.id}`,
        albumId: alb.id,
        imageUrl: alb.coverImage,
        storagePath: "",
        caption: alb.title,
        order: 0,
        published: true,
        albumTitle: alb.title,
        albumSlug: alb.slug,
        albumCategory: alb.category,
        googleDriveUrl: alb.googleDriveUrl ?? null,
        createdAt: alb.createdAt,
      });
    }
  }

  return {
    albums,
    photos: showcase.slice(0, maxTotal),
  };
}

/**
 * Verifies server-side that `fileId` belongs to a published photo inside a published album
 * OR is used as the published `coverImage` of a published album.
 */
export async function getPublishedDriveAssetByFileId(
  fileId: string
): Promise<{
  driveFileId: string;
  mimeType?: string;
  album: GalleryAlbum;
  photo: GalleryPhoto | null;
} | null> {
  const cleanId = fileId.trim();
  if (!cleanId) return null;

  const adminDb = tryGetAdminDb();
  if (!adminDb) return null;

  try {
    const photosSnap = await adminDb
      .collection(GALLERY_PHOTOS_COLLECTION)
      .where("driveFileId", "==", cleanId)
      .get();

    for (const docSnap of photosSnap.docs) {
      const photo = normalizePhotoDoc(
        docSnap.id,
        (docSnap.data() || {}) as Record<string, unknown>
      );
      if (!photo.published || !photo.albumId) continue;

      const albumSnap = await adminDb
        .collection(GALLERY_ALBUMS_COLLECTION)
        .doc(photo.albumId)
        .get();
      if (!albumSnap.exists) continue;
      const album = normalizeAlbumDoc(
        albumSnap.id,
        (albumSnap.data() || {}) as Record<string, unknown>
      );
      if (!album.published) continue;

      return {
        driveFileId: cleanId,
        mimeType: photo.mimeType || photo.contentType,
        album,
        photo,
      };
    }

    // Also allow published album cover image referencing `/api/gallery/drive-image/<fileId>`
    const expectedCoverUrl = buildDriveImageProxyUrl(cleanId);
    const coverAlbumsSnap = await adminDb
      .collection(GALLERY_ALBUMS_COLLECTION)
      .where("published", "==", true)
      .where("coverImage", "==", expectedCoverUrl)
      .limit(1)
      .get();

    if (!coverAlbumsSnap.empty) {
      const d = coverAlbumsSnap.docs[0];
      const album = normalizeAlbumDoc(d.id, (d.data() || {}) as Record<string, unknown>);
      if (album.published) {
        return {
          driveFileId: cleanId,
          album,
          photo: null,
        };
      }
    }

    return null;
  } catch (error) {
    console.error("[Gallery] Error verifying published Drive file:", error);
    return null;
  }
}
