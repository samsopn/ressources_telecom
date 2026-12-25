import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseResourceLinks } from "@/lib/resource-links";
import { getCurrentUser, unauthorized } from "@/lib/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const mine = { userId: user.id };

  const [rawCategories, rawTags, resources, collections] = await Promise.all([
    prisma.category.findMany({ where: mine, orderBy: { name: "asc" } }),
    prisma.tag.findMany({ where: mine, orderBy: { name: "asc" } }),
    prisma.resource.findMany({
      where: mine,
      include: {
        tags: { include: { tag: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.collection.findMany({
      where: mine,
      include: {
        resources: {
          select: { resourceId: true, order: true },
          orderBy: { order: "asc" },
        },
      },
      orderBy: { name: "asc" },
    }),
  ]);

  // userId n'a pas de sens hors de ce compte : on ne l'exporte pas
  const categories = rawCategories.map(({ userId: _u, ...category }) => (void _u, category));
  const tags = rawTags.map(({ userId: _u, ...tag }) => (void _u, tag));

  const exportData = {
    version: 1,
    exportedAt: new Date().toISOString(),
    categories,
    tags,
    resources: resources.map((resource) => ({
      title: resource.title,
      description: resource.description,
      type: resource.type,
      url: resource.url,
      links: parseResourceLinks(resource.links),
      filePath: resource.filePath,
      fileName: resource.fileName,
      fileSize: resource.fileSize,
      mimeType: resource.mimeType,
      notes: resource.notes,
      isFavorite: resource.isFavorite,
      categoryId: resource.categoryId,
      tagNames: resource.tags.map(({ tag }) => tag.name),
      createdAt: resource.createdAt,
      updatedAt: resource.updatedAt,
    })),
    collections: collections.map((collection) => ({
      name: collection.name,
      slug: collection.slug,
      description: collection.description,
      color: collection.color,
      icon: collection.icon,
      resourceTitles: collection.resources.map((item) => {
        const resource = resources.find((r) => r.id === item.resourceId);
        return resource?.title ?? null;
      }).filter(Boolean),
    })),
  };

  return new NextResponse(JSON.stringify(exportData, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="ressources-telecom-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
