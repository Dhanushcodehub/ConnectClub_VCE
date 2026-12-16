import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  getPublishedAlbumBySlug,
  getPublishedAlbumPhotos,
} from "@/lib/firebase/gallery";
import AlbumGalleryClient from "./AlbumGalleryClient";

export const dynamic = "force-dynamic";

const INITIAL_PAGE_SIZE = 24;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const album = await getPublishedAlbumBySlug(slug);

  if (!album || !album.published) {
    return {
      title: "Album Not Found",
    };
  }

  const description =
    album.description?.slice(0, 160) ||
    `Explore ${album.photoCount} photos from ${album.title} hosted by Connect Club VCE.`;

  return {
    title: album.title,
    description,
    alternates: {
      canonical: `/gallery/${slug}`,
    },
    openGraph: {
      title: `${album.title} | Gallery | Connect Club VCE`,
      description,
      url: `/gallery/${slug}`,
      type: "article",
      images: album.coverImage
        ? [
            {
              url: album.coverImage,
              width: 1200,
              height: 630,
              alt: album.title,
            },
          ]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: `${album.title} | Gallery | Connect Club VCE`,
      description,
      images: album.coverImage ? [album.coverImage] : undefined,
    },
  };
}

export default async function EventGalleryDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const album = await getPublishedAlbumBySlug(slug);

  if (!album || !album.published) {
    notFound();
  }

  const { photos, nextCursor, hasMore } = await getPublishedAlbumPhotos(album.id, {
    limit: INITIAL_PAGE_SIZE,
  });

  return (
    <AlbumGalleryClient
      album={album}
      initialPhotos={photos}
      initialNextCursor={nextCursor}
      initialHasMore={hasMore}
    />
  );
}
