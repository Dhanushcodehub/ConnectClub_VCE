import { Metadata } from "next";
import { getPublishedShowcasePhotos } from "@/lib/firebase/gallery";
import GalleryClient from "./GalleryClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Gallery | Connect Club VCE",
  description:
    "Explore photos and memories from Connect Club events, workshops, and community activities at Vardhaman College of Engineering.",
  openGraph: {
    title: "Gallery | Connect Club VCE",
    description:
      "Explore photos and memories from Connect Club events, workshops, and community activities at Vardhaman College of Engineering.",
    url: "https://connectclub-vce.vercel.app/gallery",
    siteName: "Connect Club VCE",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Gallery | Connect Club VCE",
    description:
      "Explore photos and memories from Connect Club events, workshops, and community activities at Vardhaman College of Engineering.",
  },
};

export default async function GalleryPage() {
  let showcase: Awaited<ReturnType<typeof getPublishedShowcasePhotos>>;
  try {
    showcase = await getPublishedShowcasePhotos({ totalLimit: 180 });
  } catch (error) {
    console.error("[GalleryPage] Failed to load gallery showcase:", {
      name: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }

  // Avoid duplicating inline cover images in the RSC payload when showcase photos are present
  const fallbackAlbums = showcase.photos.length > 0 ? [] : showcase.albums;
  return (
    <GalleryClient
      initialAlbums={fallbackAlbums}
      initialPhotos={showcase.photos}
    />
  );
}
