import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { eventsData } from "@/lib/data/events";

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
    const body = await req.json();
    const { id, hidden } = body;

    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Missing or invalid 'id' parameter." }, { status: 400 });
    }

    if (typeof hidden !== "boolean") {
      return NextResponse.json({ error: "Missing or invalid 'hidden' boolean parameter." }, { status: 400 });
    }

    const db = getAdminDb();
    const eventRef = db.collection("events").doc(id);
    const existingSnap = await eventRef.get();

    if (existingSnap.exists) {
      await eventRef.update({ hidden });
    } else {
      // If doc not in firestore yet, find fallback data from eventsData and save
      const fallbackEvent = eventsData.find(e => e.id === id);
      if (fallbackEvent) {
        await eventRef.set({ ...fallbackEvent, hidden }, { merge: true });
      } else {
        await eventRef.set({ id, hidden }, { merge: true });
      }
    }

    // Instantly purge public Next.js caches
    revalidatePath("/events");
    revalidatePath("/");
    revalidatePath(`/events/${id}`);

    return NextResponse.json({
      success: true,
      id,
      hidden,
      updatedBy: caller.email,
    });
  } catch (error) {
    console.error("Error updating event visibility:", error);
    return NextResponse.json({ error: "Failed to update event visibility." }, { status: 500 });
  }
}
