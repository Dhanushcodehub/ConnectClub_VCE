export function rollNumberFileName(certificate: { id: string; extension: string }) {
  const rollNumber = certificate.id.trim().replace(/\s+/g, "").toUpperCase();
  return `${rollNumber}${certificate.extension}`;
}
