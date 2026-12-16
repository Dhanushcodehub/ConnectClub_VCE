import { readdir } from "node:fs/promises";
import path from "node:path";

export { rollNumberFileName } from "@/lib/certificateFileName";

export const BATTLEGROUND_CERTIFICATE_DIRECTORY = path.join(
  process.cwd(),
  "public",
  "certificates",
  "battleground",
);

const SUPPORTED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".pdf"]);
const DIRECTORY_CACHE_TTL_MS = 30_000;

let directoryCache: {
  expiresAt: number;
  certificates: StaticCertificateFile[];
} | null = null;

export interface StaticCertificateFile {
  id: string;
  fileName: string;
  extension: string;
  url: string;
}

function toPublicUrl(fileName: string) {
  return `/certificates/battleground/${encodeURIComponent(fileName)}`;
}

export async function listBattlegroundCertificates(): Promise<StaticCertificateFile[]> {
  if (directoryCache && directoryCache.expiresAt > Date.now()) {
    return directoryCache.certificates;
  }

  let entries;

  try {
    entries = await readdir(BATTLEGROUND_CERTIFICATE_DIRECTORY, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      directoryCache = { expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS, certificates: [] };
      return [];
    }
    throw error;
  }

  const certificates = entries
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const extension = path.extname(entry.name).toLowerCase();
      return {
        id: path.basename(entry.name, extension),
        fileName: entry.name,
        extension,
        url: toPublicUrl(entry.name),
      };
    })
    .filter((file) => SUPPORTED_EXTENSIONS.has(file.extension))
    .sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }));

  directoryCache = {
    expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS,
    certificates,
  };

  return certificates;
}

export async function findBattlegroundCertificate(id: string) {
  const certificates = await listBattlegroundCertificates();
  const normalizedId = id.trim().toUpperCase();
  return certificates.find((certificate) => certificate.id.trim().toUpperCase() === normalizedId) ?? null;
}

