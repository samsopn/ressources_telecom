import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { getCurrentUser, unauthorized } from "@/lib/session";

const resourceInclude = {
  category: true,
  tags: { include: { tag: true } },
} satisfies Prisma.ResourceInclude;

async function getSubtreeIds(userId: string, rootId: string) {
  const all = await prisma.category.findMany({
    where: { userId },
    select: { id: true, parentId: true },
  });
  const result: string[] = [];
  const stack = [rootId];
  const seen = new Set<string>();
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    for (const folder of all) if (folder.parentId === id) stack.push(folder.id);
  }
  return result;
}

/**
 * Contenu d'un dossier de l'explorateur.
 * - ?folder=<id>        ressources directement dans ce dossier (absent = racine)
 * - ?q=texte            recherche dans le dossier courant ET ses sous-dossiers
 * - ?view=favorites|recent  vues « Accès rapide »
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { searchParams } = request.nextUrl;
  const folderId = searchParams.get("folder") || null;
  const view = searchParams.get("view");
  const q = searchParams.get("q")?.trim();

  const textFilter: Prisma.ResourceWhereInput | undefined = q
    ? {
        OR: [
          { title: { contains: q } },
          { description: { contains: q } },
          { notes: { contains: q } },
          { url: { contains: q } },
          { fileName: { contains: q } },
        ],
      }
    : undefined;

  if (view === "favorites" || view === "recent") {
    const resources = await prisma.resource.findMany({
      where: {
        userId: user.id,
        ...(view === "favorites" ? { isFavorite: true } : { lastViewedAt: { not: null } }),
        ...textFilter,
      },
      include: resourceInclude,
      orderBy: view === "recent" ? { lastViewedAt: "desc" } : { title: "asc" },
      take: view === "recent" ? 50 : 500,
    });
    return NextResponse.json({ resources });
  }

  let where: Prisma.ResourceWhereInput;
  if (q) {
    where = folderId
      ? { userId: user.id, categoryId: { in: await getSubtreeIds(user.id, folderId) }, ...textFilter }
      : { userId: user.id, ...textFilter };
  } else {
    where = { userId: user.id, categoryId: folderId };
  }

  const resources = await prisma.resource.findMany({
    where,
    include: resourceInclude,
    orderBy: { title: "asc" },
    take: 1000,
  });

  return NextResponse.json({ resources });
}
