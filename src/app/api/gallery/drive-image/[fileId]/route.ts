import { NextRequest, NextResponse } from "next/server";
import { DRIVE_FILE_ID_PATTERN } from "@/lib/types/gallery";
import { getPublishedDriveAssetByFileId } from "@/lib/firebase/gallery";
import {
  DriveApiError,
  downloadDriveImageBuffer,
} from "@/lib/google/driveGallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  try {
    const { fileId: rawFileId } = await context.params;
    let fileId = "";
    try {
      fileId = decodeURIComponent(rawFileId || "").trim();
    } catch {
      return NextResponse.json(
        { error: "Malformed Google Drive file ID." },
        { status: 400 }
      );
    }

    if (!DRIVE_FILE_ID_PATTERN.test(fileId)) {
      return NextResponse.json(
        { error: "Invalid Google Drive file ID." },
        { status: 400 }
      );
    }

    // Strict publication check: never serve unpublished photos or photos from draft albums
    const verified = await getPublishedDriveAssetByFileId(fileId);
    if (!verified || !verified.album.published) {
      return NextResponse.json(
        { error: "Image not found or unpublished." },
        { status: 404 }
      );
    }

    const { buffer, contentType } = await downloadDriveImageBuffer({
      fileId,
      declaredMimeType: verified.mimeType,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.length),
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control":
          "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    if (error instanceof DriveApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("[Public Drive Image Proxy] Error:", error);
    return NextResponse.json(
      { error: "Failed to load image from Google Drive." },
      { status: 502 }
    );
  }
}
