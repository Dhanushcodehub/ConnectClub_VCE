"use client";

import { useEffect, useState } from "react";
import JSZip from "jszip";
import Link from "next/link";
import {
  Archive,
  Award,
  Download,
  ExternalLink,
  FileText,
  Loader2,
} from "lucide-react";
import { rollNumberFileName } from "@/lib/certificateFileName";

interface StaticCertificate {
  id: string;
  fileName: string;
  extension: string;
  url: string;
}

function isImage(certificate: StaticCertificate) {
  return [".png", ".jpg", ".jpeg", ".webp"].includes(certificate.extension);
}

export default function StaticCertificateLibrary() {
  const [certificates, setCertificates] = useState<StaticCertificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;

    fetch("/api/battleground-certificates", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load published certificates");
        return response.json() as Promise<{ certificates: StaticCertificate[] }>;
      })
      .then((data) => {
        if (active) setCertificates(Array.isArray(data.certificates) ? data.certificates : []);
      })
      .catch((error) => console.error(error))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const downloadZip = async () => {
    if (certificates.length === 0) return;

    setDownloading(true);
    try {
      const zip = new JSZip();

      await Promise.all(
        certificates.map(async (certificate) => {
          const response = await fetch(certificate.url);
          if (!response.ok) throw new Error(`Could not download ${certificate.fileName}`);
          zip.file(rollNumberFileName(certificate), await response.blob());
        }),
      );

      // STORE keeps every original PDF/image byte unchanged and avoids needless
      // client CPU work for already-compressed certificate assets.
      const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "battleground-certificates.zip";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      console.error(error);
      window.alert("Some certificates could not be added to the ZIP file.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section className="bg-[#111114] border border-white/5 rounded-2xl p-5 md:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-orange-500">
            <Award className="w-5 h-5" />
            <h2 className="text-lg font-bold text-white">Published Certificates</h2>
          </div>
          <p className="text-sm text-white/50 mt-1">
            Files are read directly from <code className="text-orange-300/80">public/certificates/battleground</code>.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadZip}
          disabled={downloading || certificates.length === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-500 text-black font-bold text-sm hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
        >
          {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />}
          {downloading ? "Creating ZIP..." : "Download All (.zip)"}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-white/50 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-orange-400" /> Loading published files...
        </div>
      ) : certificates.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 px-5 py-8 text-center">
          <FileText className="w-8 h-8 mx-auto mb-2 text-white/20" />
          <p className="text-sm text-white/60">No certificate files found yet.</p>
          <p className="text-xs text-white/35 mt-1">Add PNG, JPG, WebP, or PDF files to the public folder above.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {certificates.map((certificate) => (
            <div key={certificate.fileName} className="overflow-hidden rounded-xl border border-white/10 bg-black/20">
              <div className="aspect-[4/3] bg-white/5 flex items-center justify-center overflow-hidden">
                {isImage(certificate) ? (
                  <img src={certificate.url} alt={certificate.fileName} className="w-full h-full object-cover" loading="lazy" />
                ) : (
                  <FileText className="w-10 h-10 text-orange-400" />
                )}
              </div>
              <div className="p-3">
                <p className="text-xs text-white font-medium truncate" title={rollNumberFileName(certificate)}>{rollNumberFileName(certificate)}</p>
                <div className="flex items-center gap-2 mt-3">
                  <Link
                    href={`/certificates/battleground/${encodeURIComponent(certificate.id)}`}
                    target="_blank"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-semibold py-2 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> View
                  </Link>
                  <a
                    href={certificate.url}
                    download={rollNumberFileName(certificate)}
                    className="inline-flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 text-white/70 hover:text-white p-2 transition-colors"
                    aria-label={`Download ${certificate.fileName}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

