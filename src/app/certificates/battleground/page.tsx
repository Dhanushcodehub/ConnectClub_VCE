import { Award, Search } from "lucide-react";
import CertificateLookup from "@/components/certificates/CertificateLookup";

export const metadata = {
  title: "Battleground Certificates | Connect Club",
  description: "View and download published Battleground certificates.",
};

export default function BattlegroundCertificatesPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-8 text-white sm:px-8">
      <div className="pointer-events-none absolute -left-32 top-1/3 h-72 w-72 rounded-full bg-primary/15 blur-[120px]" />
      <div className="pointer-events-none absolute -right-32 bottom-1/4 h-80 w-80 rounded-full bg-fuchsia-500/10 blur-[130px]" />
      <div className="relative w-full max-w-xl">
        <div className="mb-8 flex items-center justify-center gap-3 text-xs font-bold uppercase tracking-[0.22em] text-primary">
          <Award className="h-4 w-4" /> Connect Club · Certificates
        </div>
        <div className="glass-card p-5 sm:p-7">
          <div className="mb-6 flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Search className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-white sm:text-2xl">Certificate lookup</h1>
              <p className="mt-1 text-sm text-white/45">Search using your student roll number.</p>
            </div>
          </div>
          <CertificateLookup />
        </div>
      </div>
    </main>
  );
}

