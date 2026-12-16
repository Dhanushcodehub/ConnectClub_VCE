"use client";

import { FormEvent, useState } from "react";
import { Search, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

interface LookupResponse {
  certificate: {
    id: string;
  } | null;
}

export default function CertificateLookup() {
  const router = useRouter();
  const [rollNumber, setRollNumber] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  const findCertificate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = rollNumber.trim();

    if (!value) {
      setError("Please enter your student roll number.");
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
        setError("No certificate was found for this roll number.");
        return;
      }

      router.push(`/certificates/battleground/${encodeURIComponent(data.certificate.id)}`);
    } catch {
      setError("We could not search for your certificate. Please try again.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <form onSubmit={findCertificate} className="w-full p-1 sm:p-0">
      <label htmlFor="roll-number" className="mb-2 block text-left text-sm font-semibold text-white/70">
        Student roll number
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id="roll-number"
          value={rollNumber}
          onChange={(event) => {
            setRollNumber(event.target.value);
            if (error) setError("");
          }}
          placeholder="Enter your roll number"
          autoComplete="off"
          className="h-14 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-4 text-base text-white outline-none placeholder:text-white/30 focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
        />
        <button
          type="submit"
          disabled={searching}
          className="btn-glow inline-flex h-14 items-center justify-center gap-2 rounded-xl px-6 font-bold text-white disabled:cursor-wait disabled:opacity-70"
        >
          {searching ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
          {searching ? "Searching..." : "Find certificate"}
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-red-300" role="alert">{error}</p>}
    </form>
  );
}

