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
import { canvasToPdfBlob } from "@/lib/createCertificatePdf";

interface StaticCertificate {
  id: string;
  fileName: string;
  extension: string;
  url: string;
}

interface CertificateParticipant {
  name: string;
  rollNo?: string;
}

interface CertificateTemplate {
  imageUrl: string;
  fontFamily?: string;
  name: { x: number; y: number; size: number; color: string; visible: boolean };
}

function isImage(certificate: StaticCertificate) {
  return [".png", ".jpg", ".jpeg", ".webp"].includes(certificate.extension);
}

export default function StaticCertificateLibrary({
  template,
  participants = [],
}: {
  template?: CertificateTemplate;
  participants?: CertificateParticipant[];
}) {
  const [certificates, setCertificates] = useState<StaticCertificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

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

  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  const canGenerateCertificates = Boolean(template?.imageUrl && participants.length > 0);
  const canDownload = canGenerateCertificates || certificates.length > 0;

  const loadTemplateImage = (url: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not load the certificate template"));
      image.src = url;
    });

  const generatedFileName = (participant: CertificateParticipant, index: number) => {
    const id = participant.rollNo?.trim() || `participant-${String(index + 1).padStart(3, "0")}`;
    return rollNumberFileName({ id, extension: ".pdf" });
  };

  const addGeneratedCertificates = async (zip: JSZip) => {
    if (!template?.imageUrl || participants.length === 0) return;

    const image = await loadTemplateImage(template.imageUrl);
    await document.fonts.ready;

    for (const [index, participant] of participants.entries()) {
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth || image.width;
      canvas.height = image.naturalHeight || image.height;

      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not create certificate canvas");

      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      if (template.name.visible && participant.name) {
        const fontFamily = template.fontFamily || "Cormorant Garamond";
        const fontStyle = fontFamily === "Montserrat" ? "600" : "italic 600";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.font = `${fontStyle} ${template.name.size}px '${fontFamily}', sans-serif`;
        context.fillStyle = template.name.color;
        context.fillText(
          participant.name,
          template.name.x * canvas.width,
          template.name.y * canvas.height,
        );
      }

      zip.file(generatedFileName(participant, index), await canvasToPdfBlob(canvas));
    }
  };

  const downloadZip = async () => {
    if (!canDownload) return;

    setDownloading(true);
    try {
      const zip = new JSZip();

      if (canGenerateCertificates) {
        await addGeneratedCertificates(zip);
      } else {
        await Promise.all(
          certificates.map(async (certificate) => {
            const response = await fetch(certificate.url);
            if (!response.ok) throw new Error(`Could not download ${certificate.fileName}`);
            zip.file(rollNumberFileName(certificate), await response.blob());
          }),
        );
      }

      // STORE keeps every original PDF/image byte unchanged and avoids needless
      // client CPU work for already-compressed certificate assets.
      const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
      const objectUrl = URL.createObjectURL(blob);
      setDownloadUrl((previousUrl) => {
        if (previousUrl) URL.revokeObjectURL(previousUrl);
        return objectUrl;
      });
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
            {canGenerateCertificates
              ? `Generate ${participants.length} certificates from the current template, named by roll number.`
              : <>Files are read directly from <code className="text-orange-300/80">public/certificates/battleground</code>.</>}
          </p>
        </div>
        <button
          type="button"
          onClick={downloadZip}
          disabled={downloading || !canDownload}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-500 text-black font-bold text-sm hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
        >
          {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />}
          {downloading ? "Creating ZIP..." : "Download All (.zip)"}
        </button>
        {downloadUrl && !downloading && (
          <a
            href={downloadUrl}
            download="battleground-certificates.zip"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-orange-400/40 px-4 py-2.5 text-sm font-bold text-orange-300 transition-colors hover:bg-orange-500/10"
          >
            <Download className="h-4 w-4" /> Download ZIP link
          </a>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-white/50 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-orange-400" /> Loading published files...
        </div>
      ) : certificates.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 px-5 py-8 text-center">
          <FileText className="w-8 h-8 mx-auto mb-2 text-white/20" />
          <p className="text-sm text-white/60">No certificate files found yet.</p>
          <p className="text-xs text-white/35 mt-1">
            {canGenerateCertificates
              ? "Upload the generated PDF files to public/certificates/battleground before deploying."
              : "Add PNG, JPG, WebP, or PDF files to the public folder above."}
          </p>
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

