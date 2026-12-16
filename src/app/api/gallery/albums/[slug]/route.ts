import { NextRequest, NextResponse } from "next/server";
import {
  getPublishedAlbumBySlug,
  getPublishedAlbumPhotos,
} from "@/lib/firebase/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    if (!slug) {
      return NextResponse.json({ error: "Album slug is required." }, { status: 400 });
    }

    const album = await getPublishedAlbumBySlug(slug);
    if (!album || !album.published) {
      return NextResponse.json({ error: "Album not found." }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const limitParam = Number(searchParams.get("limit") || "24");
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 60) : 24;
    const cursorId = searchParams.get("cursor") || null;

    const { photos, nextCursor, hasMore } = await getPublishedAlbumPhotos(album.id, {
      limit,
      cursorId,
    });

    return NextResponse.json(
      {
        success: true,
        album,
        photos,
        nextCursor,
        hasMore,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=30",
        },
      }
    );
  } catch (error) {
    console.error("[Public Gallery API] Error fetching album detail:", error);
    return NextResponse.json(
      { error: "Failed to load gallery album." },
      { status: 500 }
    );
  }
}
