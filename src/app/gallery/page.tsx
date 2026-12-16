import type { Metadata } from "next";
import { getPublishedGalleryAlbums } from "@/lib/firebase/gallery";
import GalleryClient from "./GalleryClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Gallery | Connect Club VCE",
  description:
    "Browse event-wise photo albums from Connect Club VCE workshops, hackathons, guest talks, competitions, and community moments.",
  alternates: {
    canonical: "/gallery",
  },
  openGraph: {
    title: "Gallery | Connect Club VCE",
    description:
      "Browse event-wise photo albums from Connect Club workshops, hackathons, guest talks, and community moments.",
    url: "/gallery",
    siteName: "Connect Club VCE",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Gallery | Connect Club VCE",
    description:
      "Browse event-wise photo albums from Connect Club workshops, hackathons, guest talks, and community moments.",
  },
};

export default async function GalleryPage() {
  const initialAlbums = await getPublishedGalleryAlbums({ sort: "latest" });
  return <GalleryClient initialAlbums={initialAlbums} />;
}
