import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser, unauthorized } from "@/lib/session";
import { syncUserTags } from "@/lib/tags";
import { canAttachFile } from "@/lib/file-access";
import { parseResourceLinks } from "@/lib/resource-links";
import { linksData } from "@/lib/resource-links-db";
import { isHttpUrl } from "@/lib/validations";

const importSchema = z.object({
  version: z.number().optional(),
  categories: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string(),
        slug: z.string(),
        icon: z.string().nullable().optional(),
        color: z.string().nullable().optional(),
        description: z.string().nullable().optional(),
        parentId: z.string().nullable().optional(),
      })
    )
    .optional(),
  resources: z
    .array(
      z.object({
        title: z.string(),
        description: z.string().nullable().optional(),
        type: z.enum(["LINK", "FILE"]),
        url: z.string().nullable().optional(),
        // Liens supplémentaires : lus sans faire échouer l'import (liens non web ignorés)
        links: z.unknown().optional(),
        filePath: z.string().nullable().optional(),
        fileName: z.string().nullable().optional(),
        fileSize: z.number().nullable().optional(),
        mimeType: z.string().nullable().optional(),
        notes: z.string().nullable().optional(),
        isFavorite: z.boolean().optional(),
        categoryId: z.string().nullable().optional(),
        tagNames: z.array(z.string()).optional(),
      })
    )
    .optional(),
  collections: z
    .array(
      z.object({
        name: z.string(),
        slug: z.string(),
        description: z.string().nullable().optional(),
        color: z.string().nullable().optional(),
        icon: z.string().nullable().optional(),
        resourceTitles: z.array(z.string()).optional(),
      })
    )
    .optional(),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  try {
    const body = await request.json();
    const data = importSchema.parse(body);

    let importedCategories = 0;
    let importedResources = 0;
    let importedCollections = 0;
    let linkedResources = 0;

    const categoryIdMap = new Map<string, string>();
    const resourcesByTitle = new Map<string, string>();

    if (data.categories) {
      for (const category of data.categories) {
        const saved = await prisma.category.upsert({
          where: { userId_slug: { userId: user.id, slug: category.slug } },
          update: {
            name: category.name,
            icon: category.icon,
            color: category.color,
            description: category.description,
          },
          create: {
            name: category.name,
            slug: category.slug,
            icon: category.icon,
            color: category.color,
            description: category.description,
            userId: user.id,
          },
        });

        if (category.id) {
          categoryIdMap.set(category.id, saved.id);
        }
        importedCategories++;
      }

      // 2e passe : restaure l'arborescence des dossiers (parentId → nouvel id)
      for (const category of data.categories) {
        if (!category.id || !category.parentId) continue;
        const childId = categoryIdMap.get(category.id);
        const parentId = categoryIdMap.get(category.parentId);
        if (childId && parentId && childId !== parentId) {
          await prisma.category.update({ where: { id: childId }, data: { parentId } });
        }
      }
    }

    if (data.resources) {
      for (const resource of data.resources) {
        const tags = await syncUserTags(user.id, resource.tagNames ?? []);

        // Seuls les dossiers importés (ou déjà à l'utilisateur) sont acceptés
        let mappedCategoryId = resource.categoryId
          ? (categoryIdMap.get(resource.categoryId) ?? null)
          : null;
        if (resource.categoryId && !mappedCategoryId) {
          const existing = await prisma.category.findFirst({
            where: { id: resource.categoryId, userId: user.id },
            select: { id: true },
          });
          mappedCategoryId = existing?.id ?? null;
        }

        const filePath =
          resource.filePath && (await canAttachFile(user.id, resource.filePath))
            ? resource.filePath
            : null;

        const created = await prisma.resource.create({
          data: {
            title: resource.title,
            description: resource.description,
            type: resource.type,
            // Seuls les liens web sont gardés (pas de javascript:, data:…)
            url: resource.url && isHttpUrl(resource.url) ? resource.url : null,
            ...linksData(parseResourceLinks(resource.links)),
            filePath,
            fileName: resource.fileName,
            fileSize: resource.fileSize,
            mimeType: resource.mimeType,
            notes: resource.notes,
            isFavorite: resource.isFavorite ?? false,
            categoryId: mappedCategoryId,
            userId: user.id,
            tags: {
              create: tags.map((tag) => ({ tagId: tag.id })),
            },
          },
        });

        resourcesByTitle.set(resource.title, created.id);
        importedResources++;
      }
    }

    if (data.collections) {
      for (const collection of data.collections) {
        const saved = await prisma.collection.upsert({
          where: { userId_slug: { userId: user.id, slug: collection.slug } },
          update: {
            name: collection.name,
            description: collection.description,
            color: collection.color,
            icon: collection.icon,
          },
          create: {
            name: collection.name,
            slug: collection.slug,
            description: collection.description,
            color: collection.color,
            icon: collection.icon,
            userId: user.id,
          },
        });
        importedCollections++;

        const titles = collection.resourceTitles ?? [];
        for (let order = 0; order < titles.length; order++) {
          const title = titles[order];
          let resourceId = resourcesByTitle.get(title);

          if (!resourceId) {
            const existing = await prisma.resource.findFirst({
              where: { title, userId: user.id },
              select: { id: true },
            });
            resourceId = existing?.id;
          }

          if (!resourceId) continue;

          await prisma.collectionResource.upsert({
            where: {
              collectionId_resourceId: {
                collectionId: saved.id,
                resourceId,
              },
            },
            update: { order },
            create: {
              collectionId: saved.id,
              resourceId,
              order,
            },
          });
          linkedResources++;
        }
      }
    }

    return NextResponse.json({
      success: true,
      importedCategories,
      importedResources,
      importedCollections,
      linkedResources,
    });
  } catch {
    return NextResponse.json({ error: "Fichier JSON invalide" }, { status: 400 });
  }
}
