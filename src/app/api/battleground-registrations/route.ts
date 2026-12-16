import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { getBattlegroundAdminDb } from "@/lib/firebase/admin";
import { authErrorResponse, requireStaffRequest } from "@/lib/firebase/requestAuth";
import { normalizeBattlegroundRegistration } from "@/lib/battlegroundRegistrations";

export const dynamic = "force-dynamic";

const MAX_REGISTRATIONS = 2000;

export async function GET(request: Request) {
  try {
    await requireStaffRequest(request);
    const snapshot = await getBattlegroundAdminDb()
      .collection("registrations")
      .limit(MAX_REGISTRATIONS)
      .get();

    const data = snapshot.docs
      .map((document) => normalizeBattlegroundRegistration(document.id, document.data()))
      .sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""));

    return NextResponse.json({ success: true, count: data.length, data });
  } catch (error: unknown) {
    const authError = authErrorResponse(error);
    if (authError) return authError;
    console.error("Error fetching Battleground registrations:", error);
    return NextResponse.json({ error: "Failed to fetch Battleground registrations." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    await requireStaffRequest(request);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const status = typeof body?.status === "string" ? body.status.trim().toLowerCase() : "";

    if (!id || id.includes("/") || !["pending", "verified", "rejected"].includes(status)) {
      return NextResponse.json({ error: "Invalid registration id or status." }, { status: 400 });
    }

    const registrationRef = getBattlegroundAdminDb().collection("registrations").doc(id);
    const registration = await registrationRef.get();
    if (!registration.exists) {
      return NextResponse.json({ error: "Battleground registration not found." }, { status: 404 });
    }

    await registrationRef.update({
      status,
      paymentStatus: status,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, id, status });
  } catch (error: unknown) {
    const authError = authErrorResponse(error);
    if (authError) return authError;
    console.error("Error updating Battleground registration:", error);
    return NextResponse.json({ error: "Failed to update Battleground registration." }, { status: 500 });
  }
}

