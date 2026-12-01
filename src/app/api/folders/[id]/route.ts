import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const updateFolderSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  parentId: z.string().nullable().optional(),
});

/** Ids du dossier et de tous ses sous-dossiers (dans les dossiers de l'utilisateur). */
async function getDescendantIds(userId: string, rootId: string) {
  const all = await prisma.category.findMany({
    where: { userId },
    select: { id: true, parentId: true },
  });
  const childrenOf = new Map<string, string[]>();
  for (const folder of all) {
    if (!folder.parentId) continue;
    const list = childrenOf.get(folder.parentId) ?? [];
    list.push(folder.id);
    childrenOf.set(folder.parentId, list);
  }

  const result: string[] = [];
  const stack = [rootId];
  const seen = new Set<string>();
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    stack.push(...(childrenOf.get(id) ?? []));
  }
  return result;
}

async function ownedFolder(userId: string, id: string) {
  return prisma.category.findFirst({ where: { id, userId }, select: { id: true } });
}

/** Renommer et/ou déplacer un dossier. */
export async function PATCH(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await ownedFolder(user.id, id))) return notFound("Dossier introuvable");

  try {
    const data = updateFolderSchema.parse(await request.json());

    if (data.parentId) {
      if (!(await ownedFolder(user.id, data.parentId))) return notFound("Dossier cible introuvable");
      // Interdit de déplacer un dossier dans lui-même ou un de ses sous-dossiers
      const descendants = await getDescendantIds(user.id, id);
      if (descendants.includes(data.parentId)) {
        return NextResponse.json(
          { error: "Impossible de déplacer un dossier dans lui-même ou un sous-dossier." },
          { status: 400 }
        );
      }
    }

    const folder = await prisma.category.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.parentId !== undefined ? { parentId: data.parentId || null } : {}),
      },
    });

    return NextResponse.json(folder);
  } catch {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
}

/** Supprime le dossier, ses sous-dossiers et toutes les ressources qu'ils contiennent. */
export async function DELETE(_request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await ownedFolder(user.id, id))) return notFound("Dossier introuvable");

  const ids = await getDescendantIds(user.id, id);

  const [deletedResources] = await prisma.$transaction([
    prisma.resource.deleteMany({ where: { categoryId: { in: ids }, userId: user.id } }),
    // Détacher d'abord la hiérarchie pour éviter les cascades sur la même table
    prisma.category.updateMany({ where: { id: { in: ids }, userId: user.id }, data: { parentId: null } }),
    prisma.category.deleteMany({ where: { id: { in: ids }, userId: user.id } }),
  ]);

  return NextResponse.json({
    success: true,
    deletedFolders: ids.length,
    deletedResources: deletedResources.count,
  });
}
