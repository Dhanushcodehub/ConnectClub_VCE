import { NextRequest, NextResponse } from "next/server";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { getAdminDb } from "@/lib/firebase/admin";
import { extractGoogleDriveFolderId } from "@/lib/security/galleryValidation";
import {
  DriveApiError,
  listPublicDriveFolderImages,
} from "@/lib/google/driveGallery";
import { GALLERY_PHOTOS_COLLECTION } from "@/lib/firebase/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await requireAdminRequest(req);
  } catch (error) {
    return (
      authErrorResponse(error) ??
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );
  }

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const driveUrl = typeof body?.driveUrl === "string" ? body.driveUrl.trim() : "";
    const albumId = typeof body?.albumId === "string" ? body.albumId.trim() : "";
    const includeSubfolders =
      typeof body?.includeSubfolders === "boolean" ? body.includeSubfolders : true;

    const folderId = extractGoogleDriveFolderId(driveUrl);
    if (!folderId) {
      return NextResponse.json(
        {
          error:
            "Invalid Google Drive folder URL. Paste a valid https://drive.google.com/drive/folders/... link.",
          code: "INVALID_FOLDER_URL",
        },
        { status: 400 }
      );
    }

    const result = await listPublicDriveFolderImages(folderId, { includeSubfolders });

    // Detect duplicate files already imported into the target album
    let existingDriveIds = new Set<string>();
    if (albumId) {
      try {
        const snap = await getAdminDb()
          .collection(GALLERY_PHOTOS_COLLECTION)
          .where("albumId", "==", albumId)
          .get();
        existingDriveIds = new Set(
          snap.docs
            .map((d) => String(d.data()?.driveFileId || "").trim())
            .filter(Boolean)
        );
      } catch {
        // Non-fatal if album lookup fails
      }
    }

    const images = result.images.map((img) => ({
      ...img,
      alreadyImported: existingDriveIds.has(img.id),
    }));

    return NextResponse.json({
      success: true,
      folderId: result.folderId,
      folderName: result.folderName,
      totalFound: images.length,
      subfoldersScanned: result.subfoldersScanned,
      images,
      skippedCount: result.skipped.length,
      skipped: result.skipped.slice(0, 50),
    });
  } catch (error) {
    if (error instanceof DriveApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("[Admin Drive List API] Error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Failed to fetch photos from Google Drive.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
