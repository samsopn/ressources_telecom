import { NextRequest, NextResponse } from "next/server";
import { getPrivateBlob, isPrivateBlobUrl } from "@/lib/storage";
import { userCanAccessFile } from "@/lib/file-access";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const url = request.nextUrl.searchParams.get("url");
  let host = "";
  try {
    host = url ? new URL(url).hostname : "";
  } catch {
    host = "";
  }

  // Vérifie le vrai nom d'hôte (et pas une simple sous-chaîne de l'URL)
  if (!url || !host.endsWith(".private.blob.vercel-storage.com") || !isPrivateBlobUrl(url)) {
    return NextResponse.json({ error: "URL invalide" }, { status: 400 });
  }
  if (!(await userCanAccessFile(user.id, url))) return notFound("Fichier introuvable");

  try {
    const result = await getPrivateBlob(url);

    if (!result || result.statusCode !== 200 || !result.stream) {
      return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });
    }

    return new NextResponse(result.stream, {
      headers: {
        "Content-Type": result.blob.contentType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(
          result.blob.pathname.split("/").pop() || "file"
        )}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Impossible de lire le fichier";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
