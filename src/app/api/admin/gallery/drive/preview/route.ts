import { NextRequest, NextResponse } from "next/server";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { DRIVE_FILE_ID_PATTERN } from "@/lib/types/gallery";
import {
  DriveApiError,
  downloadDriveImageBuffer,
  getGoogleDriveApiKey,
} from "@/lib/google/driveGallery";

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
    const fileId = (searchParams.get("fileId") || "").trim();
    const mode = searchParams.get("mode") || "thumb";
    if (!DRIVE_FILE_ID_PATTERN.test(fileId)) {
      return NextResponse.json({ error: "Invalid fileId." }, { status: 400 });
    }

    const apiKey = getGoogleDriveApiKey();

    if (mode !== "full") {
      const metaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        fileId
      )}?fields=thumbnailLink,mimeType&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;

      const metaRes = await fetch(metaUrl, { cache: "no-store" });
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as { thumbnailLink?: string };
        if (meta.thumbnailLink && meta.thumbnailLink.startsWith("https://")) {
          const thumbRes = await fetch(meta.thumbnailLink, { cache: "no-store" });
          const thumbType = (thumbRes.headers.get("content-type") || "").toLowerCase();
          if (thumbRes.ok && thumbRes.body && thumbType.startsWith("image/")) {
            return new NextResponse(thumbRes.body, {
              status: 200,
              headers: {
                "Content-Type": thumbType,
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "private, max-age=300",
              },
            });
          }
        }
      }
    }

    // Fallback to validated full image retrieval from Drive API v3 for draft admin previews
    const { buffer, contentType } = await downloadDriveImageBuffer({ fileId });
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.length),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (error) {
    if (error instanceof DriveApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("[Admin Drive Preview API] Error:", error);
    return NextResponse.json(
      { error: "Failed to load preview." },
      { status: 500 }
    );
  }
}
