import { NextResponse } from "next/server";
import { requireAdminRequest, authErrorResponse } from "@/lib/firebase/requestAuth";
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/security/rateLimit";
import { validateUploadBuffer } from "@/lib/security/galleryValidation";
import { uploadGalleryBufferToStorage } from "@/lib/firebase/galleryStorage";
import { getAdminDb } from "@/lib/firebase/admin";
import { GALLERY_ALBUMS_COLLECTION } from "@/lib/firebase/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let caller;
  try {
    caller = await requireAdminRequest(request);
  } catch (error) {
    return authErrorResponse(error) ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = await checkRateLimit({
    namespace: "gallery:admin-upload",
    identifier: `${caller.uid}:${getClientIp(request)}`,
    limit: 60,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl);
  }

  try {
    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json({ error: "Invalid multipart form data." }, { status: 400 });
    }

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      return NextResponse.json({ error: "No image file provided." }, { status: 400 });
    }

    const kindRaw = formData.get("kind");
    const folder = kindRaw === "cover" ? "covers" : "albums";
    const albumIdRaw = formData.get("albumId");
    const albumId = typeof albumIdRaw === "string" ? albumIdRaw.trim() : "";

    if (folder === "albums") {
      if (!albumId) {
        return NextResponse.json({ error: "albumId is required for album photos." }, { status: 400 });
      }
      const albumSnap = await getAdminDb()
        .collection(GALLERY_ALBUMS_COLLECTION)
        .doc(albumId)
        .get();
      if (!albumSnap.exists) {
        return NextResponse.json({ error: "Target album does not exist." }, { status: 404 });
      }
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const validation = validateUploadBuffer(buffer, fileEntry.type);
    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error || "Invalid image file." },
        { status: validation.status || 400 }
      );
    }

    const uploaded = await uploadGalleryBufferToStorage({
      buffer,
      contentType: fileEntry.type,
      folder,
      albumId: albumId || "general",
    });

    return NextResponse.json({
      success: true,
      ...uploaded,
    });
  } catch (error) {
    console.error("[Admin Gallery Upload API] Upload failed:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error && error.message.includes("bucket")
            ? error.message
            : "Failed to upload image to Firebase Storage.",
      },
      { status: 500 }
    );
  }
}
