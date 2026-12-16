"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";

export default function ShareCertificateButton() {
  const [shared, setShared] = useState(false);

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: "Battleground Certificate",
          text: "View my Battleground certificate.",
          url: window.location.href,
        });
      } else {
        await navigator.clipboard.writeText(window.location.href);
        setShared(true);
        window.setTimeout(() => setShared(false), 1800);
      }
    } catch {
      // Sharing can be cancelled by the user; no error state is needed.
    }
  };

  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-3 font-bold text-white transition-colors hover:bg-white/15"
    >
      <ExternalLink className="h-4 w-4" /> {shared ? "Link copied" : "Share this page"}
    </button>
  );
}

