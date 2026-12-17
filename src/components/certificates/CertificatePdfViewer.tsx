"use client";

import { useEffect, useState } from "react";
import { FileText, Loader2 } from "lucide-react";

export default function CertificatePdfViewer({
  url,
  title,
  className,
}: {
  url: string;
  title: string;
  className?: string;
}) {
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    setSource(null);
    setFailed(false);

    fetch(url, { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load certificate PDF");
        return response.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);

  if (failed) {
    return (
      <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 px-6 text-center text-white/50">
        <FileText className="h-8 w-8 text-white/30" />
        <p className="text-sm">The PDF preview could not be loaded.</p>
        <a href={url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-violet-300 hover:text-violet-200">
          Open PDF in a new tab
        </a>
      </div>
    );
  }

  if (!source) {
    return (
      <div className="flex min-h-[360px] items-center justify-center gap-2 text-sm text-white/45">
        <Loader2 className="h-4 w-4 animate-spin text-violet-300" /> Loading certificate...
      </div>
    );
  }

  return <iframe src={source} title={title} className={className} />;
}
