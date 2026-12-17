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
  parseEventDateMs,
} from "@/lib/types/gallery";

export const GALLERY_ALBUMS_COLLECTION = "gallery_albums";
export const GALLERY_PHOTOS_COLLECTION = "gallery_photos";

function toIsoString(val: unknown): string {
  if (!val) return "";
  if (typeof val === "string") return val;
  if (typeof val === "object" && val !== null) {
    const maybeTs = val as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === "function") {
      return maybeTs.toDate().toISOString();
    }
    if (typeof maybeTs.seconds === "number") {
      return new Date(maybeTs.seconds * 1000).toISOString();
    }
  }
  if (val instanceof Date) return val.toISOString();
  return "";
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
  const imgRaw = typeof data.imageUrl === "string" ? data.imageUrl : "";
  return {
    id,
    albumId: typeof data.albumId === "string" ? data.albumId : "",
    imageUrl: imgRaw ? getSafeMediaUrl(imgRaw, "") : "",
    storagePath: typeof data.storagePath === "string" ? data.storagePath : "",
    caption: typeof data.caption === "string" ? data.caption : "",
    order: typeof data.order === "number" ? data.order : 0,
    published: Boolean(data.published),
    driveFileId:
      typeof data.driveFileId === "string" && data.driveFileId.trim()
        ? data.driveFileId.trim()
        : null,
    sizeBytes: typeof data.sizeBytes === "number" ? data.sizeBytes : undefined,
    contentType: typeof data.contentType === "string" ? data.contentType : undefined,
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
      albums = snap.docs.map((d) =>
        normalizeAlbumDoc(d.id, d.data() as Record<string, unknown>)
      );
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
      albums = snap.docs.map((d) =>
        normalizeAlbumDoc(d.id, d.data() as Record<string, unknown>)
      );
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
    const msA = a.eventDateMs || Date.parse(a.createdAt) || 0;
    const msB = b.eventDateMs || Date.parse(b.createdAt) || 0;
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
