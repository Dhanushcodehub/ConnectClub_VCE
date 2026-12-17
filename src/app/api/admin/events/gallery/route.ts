import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { logAuditEvent } from "@/lib/firebase/auditLog";
import { eventsData } from "@/lib/data/events";
import { GALLERY_ALBUMS_COLLECTION } from "@/lib/firebase/gallery";
import {
  isValidGoogleDriveUrl,
  sanitizeGoogleDriveUrl,
} from "@/lib/security/galleryValidation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

    const eventId = typeof body.eventId === "string" ? body.eventId.trim() : "";
    if (!eventId || eventId.length > 160 || eventId.includes("/")) {
      return NextResponse.json({ error: "Valid eventId is required." }, { status: 400 });
    }

    const rawAlbumId =
      typeof body.galleryAlbumId === "string" ? body.galleryAlbumId.trim() : "";
    const galleryAlbumId = rawAlbumId || null;

    if (!isValidGoogleDriveUrl(body.googleDriveUrl)) {
      return NextResponse.json(
        {
          error:
            "Google Drive URL must be a valid https://drive.google.com/ sharing link.",
        },
        { status: 400 }
      );
    }
    const googleDriveUrl = sanitizeGoogleDriveUrl(body.googleDriveUrl);

    const db = getAdminDb();

    // Verify requested gallery album exists & does not belong to a different event
    if (galleryAlbumId) {
      const albumSnap = await db
        .collection(GALLERY_ALBUMS_COLLECTION)
        .doc(galleryAlbumId)
        .get();
      if (!albumSnap.exists) {
        return NextResponse.json(
          { error: "Selected gallery album does not exist." },
          { status: 404 }
        );
      }
      const existingOwnerEvent = albumSnap.data()?.eventId;
      if (
        typeof existingOwnerEvent === "string" &&
        existingOwnerEvent.trim() &&
        existingOwnerEvent !== eventId
      ) {
        return NextResponse.json(
          {
            error: `Selected album is already assigned to event "${existingOwnerEvent}".`,
          },
          { status: 409 }
        );
      }
    }

    // Update or create event doc with gallery settings
    const eventRef = db.collection("events").doc(eventId);
    const eventSnap = await eventRef.get();
    const galleryFields = {
      galleryAlbumId,
      googleDriveUrl: googleDriveUrl ?? null,
    };

    if (eventSnap.exists) {
      await eventRef.update(galleryFields);
    } else {
      const fallback = eventsData.find((e) => e.id === eventId);
      if (fallback) {
        await eventRef.set({ ...fallback, ...galleryFields }, { merge: true });
      } else {
        await eventRef.set({ id: eventId, ...galleryFields }, { merge: true });
      }
    }

    // Keep gallery_albums.eventId synchronized 1-to-1 with this event
    const previouslyLinkedSnap = await db
      .collection(GALLERY_ALBUMS_COLLECTION)
      .where("eventId", "==", eventId)
      .get();

    const batch = db.batch();
    let hasBatchOps = false;
    for (const prevDoc of previouslyLinkedSnap.docs) {
      if (prevDoc.id !== galleryAlbumId) {
        batch.update(prevDoc.ref, {
          eventId: null,
          updatedAt: FieldValue.serverTimestamp(),
        });
        hasBatchOps = true;
      }
    }
    if (galleryAlbumId) {
      const targetAlbumRef = db
        .collection(GALLERY_ALBUMS_COLLECTION)
        .doc(galleryAlbumId);
      batch.update(targetAlbumRef, {
        eventId,
        updatedAt: FieldValue.serverTimestamp(),
      });
      hasBatchOps = true;
    }
    if (hasBatchOps) {
      await batch.commit();
    }

    await logAuditEvent(db, {
      actorUid: caller.uid,
      actorEmail: caller.email,
      action: "event.gallery.update",
      targetType: "event",
      targetId: eventId,
      meta: {
        galleryAlbumId,
        hasGoogleDriveUrl: Boolean(googleDriveUrl),
      },
    });

    revalidatePath("/events");
    revalidatePath(`/events/${eventId}`);
    revalidatePath("/gallery");

    return NextResponse.json({
      success: true,
      eventId,
      galleryAlbumId,
      googleDriveUrl,
    });
  } catch (error) {
    console.error("[Admin Event Gallery API] Error:", error);
    return NextResponse.json(
      { error: "Failed to save event gallery settings." },
      { status: 500 }
    );
  }
}
