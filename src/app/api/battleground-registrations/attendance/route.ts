import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { getBattlegroundAdminDb } from "@/lib/firebase/admin";
import { authErrorResponse, requireStaffRequest } from "@/lib/firebase/requestAuth";
import {
  getRegistrationRollNumbers,
  normalizeBattlegroundRegistration,
} from "@/lib/battlegroundRegistrations";
import { normalizeRollNo } from "@/lib/registrations/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await requireStaffRequest(request);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const registrationId = typeof body?.registrationId === "string" ? body.registrationId.trim() : "";
    const session = body?.session;
    const status = body?.status;
    const rollNo = typeof body?.rollNo === "string" ? normalizeRollNo(body.rollNo) : "";
    const markAll = body?.markAll === true;

    if (!registrationId || registrationId.includes("/") || (session !== "morning" && session !== "afternoon") || typeof status !== "boolean") {
      return NextResponse.json({ error: "Missing or invalid attendance fields." }, { status: 400 });
    }
    if (!markAll && !rollNo) {
      return NextResponse.json({ error: "A participant roll number is required." }, { status: 400 });
    }

    const registrationRef = getBattlegroundAdminDb().collection("registrations").doc(registrationId);
    const snapshot = await registrationRef.get();
    if (!snapshot.exists) {
      return NextResponse.json({ error: "Battleground registration not found." }, { status: 404 });
    }

    const raw = snapshot.data() ?? {};
    const normalized = normalizeBattlegroundRegistration(registrationId, raw);
    const validRollNumbers = getRegistrationRollNumbers(raw);
    if (!markAll && !validRollNumbers.includes(rollNo)) {
      return NextResponse.json({ error: "Participant does not belong to this team." }, { status: 400 });
    }

    const attendanceKey = session === "morning" ? "morningPresent" : "afternoonPresent";
    const current = session === "morning" ? normalized.morningPresent : normalized.afternoonPresent;
    let next = [...current];

    if (markAll) {
      next = status ? validRollNumbers : [];
    } else if (status) {
      if (!next.includes(rollNo)) next.push(rollNo);
    } else {
      next = next.filter((value) => value !== rollNo);
    }

    const other = session === "morning" ? normalized.afternoonPresent : normalized.morningPresent;
    const morningAttendance = session === "morning" ? next.length > 0 : normalized.morningAttendance;
    const afternoonAttendance = session === "afternoon" ? next.length > 0 : normalized.afternoonAttendance;

    await registrationRef.update({
      [attendanceKey]: next,
      morningAttendance,
      afternoonAttendance,
      attendance: next.length > 0 || other.length > 0,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      session,
      status,
      rollNo: rollNo || null,
      attendance: next.length > 0 || other.length > 0,
    });
  } catch (error: unknown) {
    const authError = authErrorResponse(error);
    if (authError) return authError;
    console.error("Error updating Battleground attendance:", error);
    return NextResponse.json({ error: "Failed to update Battleground attendance." }, { status: 500 });
  }
}

