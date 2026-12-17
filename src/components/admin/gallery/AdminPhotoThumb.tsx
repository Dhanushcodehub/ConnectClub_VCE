"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/contexts/AuthContext";
import { SafeGalleryImage } from "@/components/gallery/SafeGalleryImage";

interface AdminPhotoThumbProps {
  src?: string | null;
  driveFileId?: string | null;
  published: boolean;
  alt: string;
  sizes?: string;
  className?: string;
}

/**
 * Displays published gallery images via the public proxy and loads draft Drive
 * previews through the admin-authenticated preview endpoint.
 */
export function AdminPhotoThumb({
  src,
  driveFileId,
  published,
  alt,
  sizes,
  className,
}: AdminPhotoThumbProps) {
  const { user } = useAuth();
  const [draftBlob, setDraftBlob] = useState<{
    fileId: string;
    url: string;
  } | null>(null);

  const needsAdminPreview = !published && Boolean(driveFileId);

  useEffect(() => {
    if (!needsAdminPreview || !driveFileId || !user) return;
    let cancelled = false;
    let objectUrl = "";

    user
      .getIdToken()
      .then((token) =>
        fetch(`/api/admin/gallery/drive/preview?fileId=${encodeURIComponent(driveFileId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
      )
      .then(async (res) => {
        if (!res.ok) return;
        const blob = await res.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setDraftBlob({ fileId: driveFileId, url: objectUrl });
      })
      .catch(() => {
        // Fallback to unavailable state handled cleanly by SafeGalleryImage
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [needsAdminPreview, driveFileId, user]);

  const resolvedSrc = needsAdminPreview
    ? draftBlob && draftBlob.fileId === driveFileId
      ? draftBlob.url
      : ""
    : src || "";

  return (
    <SafeGalleryImage
      src={resolvedSrc}
      alt={alt}
      sizes={sizes}
      className={className}
    />
  );
}
