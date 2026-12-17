import type { Metadata } from "next";
import CertificateWorkspace from "@/components/certificates/CertificateWorkspace";

export const metadata: Metadata = {
  metadataBase: new URL("https://connectclubvce.tech"),
  title: "Battleground Certificates | Connect Club",
  description: "Find, view, and download your Connect Club Battlegrounds certificate using your student roll number.",
  alternates: {
    canonical: "/certificates/battleground",
  },
  openGraph: {
    type: "website",
    url: "/certificates/battleground",
    siteName: "Connect Club VCE",
    title: "Download Your Battlegrounds Certificate | Connect Club",
    description: "Enter your student roll number to view and download your Connect Club Battlegrounds certificate.",
    images: [
      {
        url: "/certificates/battleground/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Connect Club Battlegrounds certificate lookup",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Download Your Battlegrounds Certificate | Connect Club",
    description: "Find your Connect Club Battlegrounds certificate using your student roll number.",
    images: ["/certificates/battleground/opengraph-image"],
  },
};

export default function BattlegroundCertificatesPage() {
  return <CertificateWorkspace />;
}

