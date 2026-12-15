import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";
import { checkFolderParent, findOwnedFolder, getDescendantFolderIds } from "@/lib/folder-tree";
import { deleteFilesIfUnused } from "@/lib/file-cleanup";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const updateFolderSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  parentId: z.string().nullable().optional(),
});

/** Renommer et/ou déplacer un dossier. */
export async function PATCH(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await findOwnedFolder(user.id, id))) return notFound("Dossier introuvable");

  const parsed = updateFolderSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  const data = parsed.data;

  if (data.parentId) {
    const problem = await checkFolderParent(user.id, id, data.parentId);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  }

  const folder = await prisma.category.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.parentId !== undefined ? { parentId: data.parentId || null } : {}),
    },
  });

  return NextResponse.json(folder);
}

/** Supprime le dossier, ses sous-dossiers et toutes les ressources qu'ils contiennent. */
export async function DELETE(_request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await findOwnedFolder(user.id, id))) return notFound("Dossier introuvable");

  const ids = await getDescendantFolderIds(user.id, id);
  const files = await prisma.resource.findMany({
    where: { categoryId: { in: ids }, userId: user.id, filePath: { not: null } },
    select: { filePath: true },
  });

  const [deletedResources] = await prisma.$transaction([
    prisma.resource.deleteMany({ where: { categoryId: { in: ids }, userId: user.id } }),
    // Détacher d'abord la hiérarchie pour éviter les cascades sur la même table
    prisma.category.updateMany({ where: { id: { in: ids }, userId: user.id }, data: { parentId: null } }),
    prisma.category.deleteMany({ where: { id: { in: ids }, userId: user.id } }),
  ]);
  await deleteFilesIfUnused(files.map((resource) => resource.filePath));

  return NextResponse.json({
    success: true,
    deletedFolders: ids.length,
    deletedResources: deletedResources.count,
  });
}
