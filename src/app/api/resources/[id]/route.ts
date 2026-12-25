import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resourceSchema } from "@/lib/validations";
import { Prisma } from "@/generated/prisma/client";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";
import { syncUserTags } from "@/lib/tags";
import { canAttachFile } from "@/lib/file-access";
import { linksData } from "@/lib/resource-links-db";
import { deleteFilesIfUnused } from "@/lib/file-cleanup";

const resourceInclude = {
  category: true,
  tags: { include: { tag: true } },
  collections: {
    include: { collection: true },
    orderBy: { order: "asc" },
  },
} satisfies Prisma.ResourceInclude;

type RouteContext = {
  params: Promise<{ id: string }>;
};

async function ownedResource(userId: string, id: string) {
  return prisma.resource.findFirst({ where: { id, userId }, select: { id: true, filePath: true } });
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;

  const resource = await prisma.resource.findFirst({
    where: { id, userId: user.id },
    include: resourceInclude,
  });

  if (!resource) {
    return NextResponse.json({ error: "Ressource introuvable" }, { status: 404 });
  }

  await prisma.resource.update({
    where: { id },
    data: { lastViewedAt: new Date() },
  });

  return NextResponse.json(resource);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  const previous = await ownedResource(user.id, id);
  if (!previous) return notFound("Ressource introuvable");

  const parsed = resourceSchema.partial().safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides" },
      { status: 400 }
    );
  }
  const data = parsed.data;

  if (data.categoryId) {
    const folder = await prisma.category.findFirst({
      where: { id: data.categoryId, userId: user.id },
      select: { id: true },
    });
    if (!folder) return notFound("Dossier introuvable");
  }

  // Nouveau fichier envoyé depuis le formulaire de modification
  if (data.filePath && !(await canAttachFile(user.id, data.filePath))) {
    return NextResponse.json({ error: "Fichier non autorisé" }, { status: 403 });
  }

  const tags = data.tagNames ? await syncUserTags(user.id, data.tagNames) : null;

  const update = prisma.resource.update({
    where: { id },
    data: {
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.description !== undefined ? { description: data.description || null } : {}),
      ...(data.type !== undefined ? { type: data.type } : {}),
      ...(data.url !== undefined ? { url: data.url || null } : {}),
      ...linksData(data.links),
      ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
      ...(data.isFavorite !== undefined ? { isFavorite: data.isFavorite } : {}),
      ...(data.categoryId !== undefined ? { categoryId: data.categoryId || null } : {}),
      ...(data.filePath
        ? {
            filePath: data.filePath,
            fileName: data.fileName || null,
            fileSize: data.fileSize || null,
            mimeType: data.mimeType || null,
          }
        : {}),
    },
    include: resourceInclude,
  });

  // Tags remplacés dans la même transaction que la mise à jour
  const resource = tags
    ? (
        await prisma.$transaction([
          prisma.resourceTag.deleteMany({ where: { resourceId: id } }),
          prisma.resourceTag.createMany({
            data: tags.map((tag) => ({ resourceId: id, tagId: tag.id })),
          }),
          update,
        ])
      )[2]
    : await update;

  // L'ancien fichier, remplacé par un nouveau, n'est plus utilisé
  if (previous.filePath && previous.filePath !== resource.filePath) {
    await deleteFilesIfUnused([previous.filePath]);
  }

  return NextResponse.json(resource);
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  const owned = await ownedResource(user.id, id);
  if (!owned) return notFound("Ressource introuvable");

  await prisma.resource.delete({ where: { id } });
  await deleteFilesIfUnused([owned.filePath]);
  return NextResponse.json({ success: true });
}
