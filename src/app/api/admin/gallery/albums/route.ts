import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { logAuditEvent } from "@/lib/firebase/auditLog";
import {
  GALLERY_ALBUMS_COLLECTION,
  normalizeAlbumDoc,
} from "@/lib/firebase/gallery";
import { sanitizeAlbumInput } from "@/lib/security/galleryValidation";
import { parseEventDateMs } from "@/lib/types/gallery";
import { eventsData } from "@/lib/data/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdminRequest(req);
  } catch (error) {
    return authErrorResponse(error) ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    const [albumsSnap, eventsSnap, legacySnap] = await Promise.all([
      db.collection(GALLERY_ALBUMS_COLLECTION).get(),
      db.collection("events").get().catch(() => null),
      db.collection("gallery_media").count().get().catch(() => null),
    ]);

    const albums = albumsSnap.docs
      .map((d) => normalizeAlbumDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        const msA = a.eventDateMs || Date.parse(a.createdAt) || 0;
        const msB = b.eventDateMs || Date.parse(b.createdAt) || 0;
        return msB - msA;
      });

    // Build available events list from Firestore `events` merged with static `eventsData`
    const eventsMap = new Map<
      string,
      { id: string; title: string; date: string; description: string; banner: string }
    >();
    for (const ev of eventsData) {
      eventsMap.set(ev.id, {
        id: ev.id,
        title: ev.title,
        date: ev.date,
        description: ev.description,
        banner: ev.banner,
      });
    }
    if (eventsSnap) {
      for (const docSnap of eventsSnap.docs) {
        const d = docSnap.data();
        eventsMap.set(docSnap.id, {
          id: docSnap.id,
          title: typeof d.title === "string" ? d.title : docSnap.id,
          date: typeof d.date === "string" ? d.date : "",
          description: typeof d.description === "string" ? d.description : "",
          banner: typeof d.banner === "string" ? d.banner : "",
        });
      }
    }

    const legacyCount = legacySnap?.data()?.count || 0;

    return NextResponse.json({
      success: true,
      albums,
      events: Array.from(eventsMap.values()),
      legacyMediaCount: legacyCount,
    });
  } catch (error) {
    console.error("[Admin Gallery API] Error listing albums:", error);
    return NextResponse.json(
      { error: "Failed to load gallery albums." },
      { status: 500 }
    );
  }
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

    const parsed = sanitizeAlbumInput(body, true);
    if (!parsed.valid) {
      return NextResponse.json(
        { error: parsed.errors[0] || "Invalid album input.", errors: parsed.errors },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const { data } = parsed;

    // Ensure unique slug
    const existingSlug = await db
      .collection(GALLERY_ALBUMS_COLLECTION)
      .where("slug", "==", data.slug)
      .limit(1)
      .get();

    if (!existingSlug.empty) {
      return NextResponse.json(
        { error: `An album with slug "${data.slug}" already exists.` },
        { status: 409 }
      );
    }

    const albumRef = db.collection(GALLERY_ALBUMS_COLLECTION).doc();
    const eventDateMs = parseEventDateMs(data.eventDate) || Date.now();

    const docPayload = {
      title: data.title,
      slug: data.slug,
      description: data.description,
      category: data.category,
      eventDate: data.eventDate,
      eventDateMs,
      eventId: data.eventId,
      coverImage: data.coverImage,
      coverStoragePath: data.coverStoragePath || "",
      googleDriveUrl: data.googleDriveUrl ?? null,
      published: data.published,
      photoCount: 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await albumRef.set(docPayload);

    await logAuditEvent(db, {
      actorUid: caller.uid,
      actorEmail: caller.email,
      action: "gallery.album.create",
      targetType: "gallery_album",
      targetId: albumRef.id,
      meta: { title: data.title, slug: data.slug, published: data.published },
    });

    revalidatePath("/gallery");
    revalidatePath(`/gallery/${data.slug}`);
    revalidatePath("/sitemap.xml");

    const createdSnap = await albumRef.get();
    const album = normalizeAlbumDoc(
      createdSnap.id,
      (createdSnap.data() || {}) as Record<string, unknown>
    );

    return NextResponse.json({ success: true, album }, { status: 201 });
  } catch (error) {
    console.error("[Admin Gallery API] Error creating album:", error);
    return NextResponse.json(
      { error: "Failed to create gallery album." },
      { status: 500 }
    );
  }
}
