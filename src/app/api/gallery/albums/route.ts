import { NextRequest, NextResponse } from "next/server";
import { getPublishedGalleryAlbums } from "@/lib/firebase/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category") || undefined;
    const search = searchParams.get("search") || undefined;
    const sortParam = searchParams.get("sort");
    const sort = sortParam === "oldest" ? "oldest" : "latest";

    const albums = await getPublishedGalleryAlbums({
      category,
      search,
      sort,
    });

    return NextResponse.json(
      {
        success: true,
        count: albums.length,
        albums,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=30",
        },
      }
    );
  } catch (error) {
    console.error("[Public Gallery API] Error fetching albums:", error);
    return NextResponse.json(
      { error: "Failed to load gallery albums." },
      { status: 500 }
    );
  }
}
