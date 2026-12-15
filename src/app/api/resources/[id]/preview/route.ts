import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";
import { userCanAccessFile } from "@/lib/file-access";
import { loadDocumentPreview } from "@/lib/document-preview";

type RouteContext = {
  params: Promise<{ id: string }>;
};

/** Aperçu d'un document Word ou d'un fichier texte, lu sur le serveur. */
export async function GET(_request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;

  const resource = await prisma.resource.findFirst({
    where: { id, userId: user.id },
    select: { type: true, filePath: true, mimeType: true },
  });
  if (!resource) return notFound("Ressource introuvable");

  if (resource.type !== "FILE" || !resource.filePath || !(await userCanAccessFile(user.id, resource.filePath))) {
    return NextResponse.json({ status: "none" });
  }

  return NextResponse.json(await loadDocumentPreview(resource.filePath, resource.mimeType), {
    headers: { "Cache-Control": "private, max-age=300" },
  });
}
