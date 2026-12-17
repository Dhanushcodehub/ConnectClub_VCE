import { NextRequest, NextResponse } from "next/server";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getGoogleDriveApiKey } from "@/lib/google/driveGallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdminRequest(req);
  } catch (error) {
    return authErrorResponse(error) ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const fileId = (searchParams.get("fileId") || "").trim();
    if (!/^[A-Za-z0-9_-]{8,}$/.test(fileId)) {
      return NextResponse.json({ error: "Invalid fileId." }, { status: 400 });
    }

    const apiKey = getGoogleDriveApiKey();
    const metaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?fields=thumbnailLink,mimeType&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;

    const metaRes = await fetch(metaUrl, { cache: "no-store" });
    if (!metaRes.ok) {
      return NextResponse.json({ error: "Preview unavailable." }, { status: metaRes.status });
    }
    const meta = (await metaRes.json()) as { thumbnailLink?: string };
    if (meta.thumbnailLink && meta.thumbnailLink.startsWith("https://")) {
      const thumbRes = await fetch(meta.thumbnailLink, { cache: "force-cache" });
      if (thumbRes.ok && thumbRes.body) {
        return new NextResponse(thumbRes.body, {
          status: 200,
          headers: {
            "Content-Type": thumbRes.headers.get("content-type") || "image/jpeg",
            "Cache-Control": "private, max-age=300",
          },
        });
      }
    }

    return NextResponse.json({ error: "No thumbnail available." }, { status: 404 });
  } catch (error) {
    console.error("[Admin Drive Preview API] Error:", error);
    return NextResponse.json({ error: "Failed to load preview." }, { status: 500 });
  }
}
