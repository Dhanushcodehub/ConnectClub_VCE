import { notFound } from "next/navigation";
import Link from "next/link";
import { CheckCircle, Download } from "lucide-react";
import { findBattlegroundCertificate, rollNumberFileName } from "@/lib/staticCertificates";
import ShareCertificateButton from "./ShareCertificateButton";
import CertificatePdfViewer from "@/components/certificates/CertificatePdfViewer";

export const dynamic = "force-dynamic";

export default async function BattlegroundCertificatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: rawId } = await params;
  const id = decodeURIComponent(rawId);
  const certificate = await findBattlegroundCertificate(id);

  if (!certificate) notFound();

  const downloadName = rollNumberFileName(certificate);

  return (
    <main className="relative min-h-screen overflow-hidden bg-background px-4 py-10 md:px-12 md:py-16">
      <div className="pointer-events-none absolute -left-32 top-32 h-80 w-80 rounded-full bg-primary/20 blur-[120px]" />
      <div className="relative mx-auto flex max-w-6xl flex-col items-center">
        <div className="mb-8 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary">
            <CheckCircle className="h-4 w-4" /> Published Certificate
          </div>
          <h1 className="text-2xl md:text-4xl font-display font-bold text-white">Battlegrounds 2026 Certificate</h1>
          <p className="mt-2 text-sm text-white/50">{downloadName}</p>
        </div>

        <div className="glass-card w-full overflow-hidden rounded-2xl bg-white p-2 shadow-2xl sm:p-3">
          {certificate.extension === ".pdf" ? (
            <CertificatePdfViewer url={certificate.url} title={certificate.fileName} className="h-[75vh] w-full" />
          ) : (
            <img src={certificate.url} alt="Battleground certificate" className="block h-auto w-full" />
          )}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <a
            href={certificate.url}
            download={downloadName}
            className="btn-glow inline-flex items-center gap-2 rounded-xl px-5 py-3 font-bold text-white"
          >
            <Download className="h-4 w-4" /> Download Certificate
          </a>
          <ShareCertificateButton />
          <Link href="/certificates/battleground" className="rounded-xl px-5 py-3 font-semibold text-white/60 transition-colors hover:text-white">
            Search another roll number
          </Link>
        </div>
      </div>
    </main>
  );
}

