import { listBattlegroundCertificates } from "@/lib/staticCertificates";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const certificates = await listBattlegroundCertificates();

  const rollNumber = new URL(request.url).searchParams.get("roll")?.trim();
  if (rollNumber) {
    const normalizedRollNumber = rollNumber.toUpperCase();
    const certificate = certificates.find(
      (item) => item.id.trim().toUpperCase() === normalizedRollNumber,
    );

    return Response.json({ certificate: certificate ?? null });
  }

  return Response.json({ certificates });
}

