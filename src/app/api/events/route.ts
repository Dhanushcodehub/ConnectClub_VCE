import { NextRequest, NextResponse } from "next/server";
import { getEvents } from "@/lib/firebase/api";
import { requireStaffRequest } from "@/lib/firebase/requestAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedIncludeHidden = searchParams.get("includeHidden") === "true";

    let includeHidden = false;
    if (requestedIncludeHidden) {
      try {
        await requireStaffRequest(req);
        includeHidden = true;
      } catch {
        // Unauthorized to view hidden events - enforce public filtering
        includeHidden = false;
      }
    }

    const events = await getEvents({ includeHidden });

    return NextResponse.json({
      success: true,
      count: events.length,
      events,
    }, {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=30",
      },
    });
  } catch (error) {
    console.error("Error in public events API:", error);
    return NextResponse.json({ error: "Failed to fetch events." }, { status: 500 });
  }
}
