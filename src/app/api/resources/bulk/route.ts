import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";
import { syncUserTags } from "@/lib/tags";
import { deleteFilesIfUnused } from "@/lib/file-cleanup";

const bulkSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
  action: z.enum([
    "favorite",
    "unfavorite",
    "delete",
    "setCategory",
    "addTags",
  ]),
  categoryId: z.string().nullable().optional(),
  tagNames: z.array(z.string()).optional(),
});

export async function PATCH(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  try {
    const body = bulkSchema.parse(await request.json());
    const { action } = body;

    // Ne garde que les ressources de l'utilisateur
    const owned = await prisma.resource.findMany({
      where: { id: { in: body.ids }, userId: user.id },
      select: { id: true, filePath: true },
    });
    const ids = owned.map((resource) => resource.id);
    if (!ids.length) return NextResponse.json({ success: true, count: 0 });

    if (action === "setCategory" && body.categoryId) {
      const folder = await prisma.category.findFirst({
        where: { id: body.categoryId, userId: user.id },
        select: { id: true },
      });
      if (!folder) return notFound("Dossier introuvable");
    }

    if (action === "favorite") {
      await prisma.resource.updateMany({
        where: { id: { in: ids } },
        data: { isFavorite: true },
      });
    }

    if (action === "unfavorite") {
      await prisma.resource.updateMany({
        where: { id: { in: ids } },
        data: { isFavorite: false },
      });
    }

    if (action === "delete") {
      await prisma.resource.deleteMany({ where: { id: { in: ids } } });
      await deleteFilesIfUnused(owned.map((resource) => resource.filePath));
    }

    if (action === "setCategory") {
      await prisma.resource.updateMany({
        where: { id: { in: ids } },
        data: { categoryId: body.categoryId || null },
      });
    }

    if (action === "addTags") {
      const tags = await syncUserTags(user.id, body.tagNames ?? []);

      for (const resourceId of ids) {
        for (const tag of tags) {
          await prisma.resourceTag.upsert({
            where: {
              resourceId_tagId: { resourceId, tagId: tag.id },
            },
            update: {},
            create: { resourceId, tagId: tag.id },
          });
        }
      }
    }

    return NextResponse.json({ success: true, count: ids.length });
  } catch {
    return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  }
}
