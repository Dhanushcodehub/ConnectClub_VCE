"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import {
  Award,
  CheckCircle2,
  Download,
  FileCheck2,
  Loader2,
  MessageCircle,
  RotateCcw,
  Search,
  Share2,
  MessageCircleQuestion,
} from "lucide-react";
import ShareCertificateButton from "@/app/certificates/battleground/[id]/ShareCertificateButton";
import CertificatePdfViewer from "@/components/certificates/CertificatePdfViewer";

interface CertificateData {
  id: string;
  fileName: string;
  extension: string;
  url: string;
}

interface LookupResponse {
  certificate: CertificateData | null;
}

const CERTIFICATE_PAGE_URL = "https://connectclubvce.tech/certificates/battleground";
const WHATSAPP_MESSAGE = `🎓 Connect Club Battlegrounds Certificate\n\nYou can view and download your certificate here:\n${CERTIFICATE_PAGE_URL}\n\nEnter your student roll number to find it.\n\nFor queries: https://connectclubvce.tech/contact`;

export default function CertificateWorkspace() {
  const [rollNumber, setRollNumber] = useState("");
  const [certificate, setCertificate] = useState<CertificateData | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  const findCertificate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = rollNumber.trim();

    if (!value) {
      setError("Please enter your student roll number.");
      setCertificate(null);
      return;
    }

    setSearching(true);
    setError("");

    try {
      const response = await fetch(`/api/battleground-certificates?roll=${encodeURIComponent(value)}`, {
        cache: "no-store",
      });
      const data = (await response.json()) as LookupResponse;

      if (!response.ok || !data.certificate) {
        setCertificate(null);
        setError("No certificate was found for this roll number.");
        return;
      }

      setCertificate(data.certificate);
    } catch {
      setCertificate(null);
      setError("We could not search for your certificate. Please try again.");
    } finally {
      setSearching(false);
    }
  };

  const resetSearch = () => {
    setCertificate(null);
    setError("");
    setRollNumber("");
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#08090f] px-3 py-3 text-white sm:px-6 sm:py-5">
      <div className="pointer-events-none absolute -left-40 top-24 h-96 w-96 rounded-full bg-violet-600/10 blur-[120px]" />
      <div className="pointer-events-none absolute -right-48 bottom-0 h-[28rem] w-[28rem] rounded-full bg-fuchsia-600/10 blur-[140px]" />

      <div className="relative mx-auto flex min-h-[calc(100vh-1.5rem)] w-full max-w-6xl flex-col gap-3 sm:min-h-[calc(100vh-2.5rem)] sm:gap-5">
        <header className="sticky top-3 z-20 rounded-2xl border border-white/10 bg-[#101119]/90 p-3 shadow-2xl shadow-black/20 backdrop-blur-xl sm:top-5 sm:p-4">
          <div className="mb-3 flex items-center justify-between gap-3 sm:mb-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                <Award className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-bold uppercase tracking-[0.18em] text-violet-300">Connect Club</p>
                <p className="truncate text-sm font-semibold text-white/85">Certificate verification</p>
              </div>
            </div>
            {certificate && (
              <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 sm:inline-flex">
                <CheckCircle2 className="h-3.5 w-3.5" /> Verified file
              </span>
            )}
          </div>

          <form onSubmit={findCertificate} className="w-full">
            <label htmlFor="certificate-roll-number" className="sr-only">Student roll number</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
                <input
                  id="certificate-roll-number"
                  value={rollNumber}
                  onChange={(event) => {
                    setRollNumber(event.target.value);
                    if (error) setError("");
                  }}
                  placeholder="Enter student roll number"
                  autoComplete="off"
                  className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-white/30 focus:border-violet-400/70 focus:bg-white/[0.06] focus:ring-2 focus:ring-violet-500/15 sm:h-13"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 text-sm font-bold text-white shadow-lg shadow-violet-900/30 transition hover:bg-violet-500 disabled:cursor-wait disabled:opacity-70 sm:h-13 sm:min-w-44"
              >
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                {searching ? "Searching..." : "Find certificate"}
              </button>
            </div>
            {error && <p className="mt-2 px-1 text-xs text-red-300" role="alert">{error}</p>}
            <div className="mt-3 flex justify-center sm:justify-end">
              <Link
                href="/contact"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/45 transition-colors hover:text-violet-300"
              >
                <MessageCircleQuestion className="h-3.5 w-3.5" /> Have a query? Contact us
              </Link>
            </div>
            <div className="mt-3 flex flex-col gap-3 rounded-xl border border-[#25D366]/20 bg-[#25D366]/[0.06] p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#25D366]" />
                <div>
                  <p className="text-xs font-bold text-white/80">Share the certificate page on WhatsApp</p>
                  <p className="mt-0.5 text-[11px] text-white/40">Help students find their certificate quickly.</p>
                </div>
              </div>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-xs font-bold text-[#062b13] transition hover:bg-[#42e57c]"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Share on WhatsApp
              </a>
            </div>
          </form>
        </header>

        <section className="flex flex-1 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.025] p-3 sm:p-6 lg:p-8">
          {certificate ? (
            <div className="flex w-full max-w-5xl flex-col items-center gap-4 sm:gap-5">
              <div className="flex w-full items-center justify-between gap-3 px-1">
                <div className="flex min-w-0 items-center gap-2">
                  <FileCheck2 className="h-4 w-4 shrink-0 text-emerald-300" />
                  <p className="truncate text-xs font-semibold text-white/65 sm:text-sm">{certificate.fileName}</p>
                </div>
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-white/35 sm:text-xs">Battlegrounds 2026</span>
              </div>

              <div className="flex min-h-[48vh] w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white p-1.5 shadow-2xl shadow-black/30 sm:min-h-[58vh] sm:p-2">
                {certificate.extension === ".pdf" ? (
                  <CertificatePdfViewer
                    url={certificate.url}
                    title={certificate.fileName}
                    className="h-[58vh] min-h-[360px] w-full rounded-lg sm:h-[68vh]"
                  />
                ) : (
                  <img
                    src={certificate.url}
                    alt={`Certificate for ${certificate.id}`}
                    className="max-h-[68vh] w-full object-contain"
                  />
                )}
              </div>

              <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:justify-center">
                <a
                  href={certificate.url}
                  download={certificate.fileName}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 text-sm font-bold text-white transition hover:bg-violet-500"
                >
                  <Download className="h-4 w-4" /> Download certificate
                </a>
                <ShareCertificateButton />
                <button
                  type="button"
                  onClick={resetSearch}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-5 text-sm font-semibold text-white/70 transition hover:bg-white/[0.08] hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" /> Search another
                </button>
              </div>
            </div>
          ) : (
            <div className="flex w-full max-w-md flex-col items-center justify-center py-16 text-center sm:py-24">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-violet-400/20 bg-violet-500/10 text-violet-300">
                <Search className="h-7 w-7" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Your certificate will appear here</h1>
              <p className="mt-2 text-sm leading-6 text-white/45">Enter your student roll number above to view and download your certificate.</p>
              <div className="mt-6 flex items-center gap-2 text-xs text-white/30">
                <Share2 className="h-3.5 w-3.5" /> Secure public certificate viewer
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
